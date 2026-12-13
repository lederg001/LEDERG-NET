import test from "node:test";
import assert from "node:assert/strict";
import {
  FREE_AI_ANONYMOUS_ADAPTERS,
  buildFreeAiToolProbe,
  hasSuccessfulToolProbe,
  isZeroCostModel,
  parseFreeAiCatalog,
  probeFreeChatEndpoint,
  selectFreeModelsForConfiguredProviders,
  selectKiloFreeModels,
  sanitizeFreeAiPayload
} from "../workers/free-ai-discovery.mjs";

const NOW = Date.parse("2026-12-13T00:00:00Z");
const baseCatalog = {
  verified: "2026-12-12",
  providers: [
    {
      name: "Groq",
      status: "active",
      verified: "2026-12-12",
      free_type: "Rate-limited free",
      access_method: "api_key",
      base_url: "https://api.groq.com/openai/v1",
      models: [
        { name: "openai/gpt-oss-20b", cost: "$0", modality: "chat", verified: "2026-12-12", context_tokens: 131072 },
        { name: "paid-model", cost: "$0.10 / 1M", modality: "chat", verified: "2026-12-12" },
        { name: "free-whisper", cost: "$0", modality: "stt", verified: "2026-12-12" }
      ]
    },
    {
      name: "OpenRouter",
      status: "active",
      verified: "2026-12-12",
      free_type: "Rate-limited free",
      models: [{ name: "meta/test:free", cost: "$0", modality: "chat", verified: "2026-12-12" }]
    },
    {
      name: "Cerebras",
      status: "active",
      verified: "2026-12-12",
      free_type: "Trial credits",
      models: [{ name: "temporary-model", cost: "$0", modality: "chat", verified: "2026-12-12" }]
    }
  ]
};

test("zero-cost detector rejects paid and unknown prices", () => {
  assert.equal(isZeroCostModel("$0"), true);
  assert.equal(isZeroCostModel("$0 (free tier)"), true);
  assert.equal(isZeroCostModel("0"), true);
  assert.equal(isZeroCostModel("$0.10 / 1M"), false);
  assert.equal(isZeroCostModel(""), false);
});

test("catalog parser keeps the full recently verified zero-cost inventory including non-chat modalities and trial labels", () => {
  const catalog = parseFreeAiCatalog(baseCatalog, { nowMs: NOW, maxAgeDays: 14 });
  const groq = catalog.providers.find(item => item.providerId === "groq");
  assert.ok(groq);
  assert.deepEqual(groq.models.map(item => item.id), ["openai/gpt-oss-20b", "free-whisper"]);
  assert.equal(catalog.providerCount, 3);
  assert.equal(catalog.modelCount, 4);
  assert.equal(groq.keyRequired, true);
  assert.equal(groq.accessMethod, "api_key");
  assert.equal(groq.models[1].modality, "stt");
  assert.equal(groq.models[1].agentCompatible, false);
  assert.equal(catalog.providers.find(item => item.name === "Cerebras").freeType, "Trial credits");
});

test("catalog parser rejects stale upstream data", () => {
  const stale = { ...baseCatalog, verified: "2026-10-01" };
  assert.throws(() => parseFreeAiCatalog(stale, { nowMs: NOW, maxAgeDays: 14 }), /FREE_AI_CATALOG_STALE/);
});

test("configured provider keys are mapped only to free models from the verified catalog", () => {
  const catalog = parseFreeAiCatalog(baseCatalog, { nowMs: NOW });
  const configs = [
    { provider: "groq", encrypted: { iv: "iv", cipher: "cipher" } },
    { provider: "openrouter", encrypted: { iv: "iv", cipher: "cipher" } },
    { provider: "cerebras", encrypted: { iv: "iv", cipher: "cipher" } },
    { provider: "mistral", encrypted: { iv: "iv", cipher: "cipher" } }
  ];
  const chosen = selectFreeModelsForConfiguredProviders(catalog, configs);
  assert.deepEqual(chosen.map(item => [item.provider, item.model]), [
    ["groq", "openai/gpt-oss-20b"],
    ["openrouter", "meta/test:free"]
  ]);
});

test("Kilo live model discovery filters to zero-price tool-capable or free-tagged models", () => {
  const models = selectKiloFreeModels({ data: [
    { id: "nvidia/nemotron-3.5-lightning:free", pricing: { prompt: "0", completion: "0" }, supported_parameters: ["tools"] },
    { id: "scaledown/toolcall:free", supported_parameters: ["tools", "tool_choice"] },
    { id: "paid/model", pricing: { prompt: "0.001", completion: "0.002" }, supported_parameters: ["tools"] },
    { id: "no-tools:free", supported_parameters: ["temperature"] }
  ] });
  assert.deepEqual(models.map(item => item.id), ["scaledown/toolcall:free", "nvidia/nemotron-3.5-lightning:free"]);
});

test("anonymous provider adapters never require user API keys", () => {
  assert.equal(FREE_AI_ANONYMOUS_ADAPTERS.kilo_anonymous.keyRequired, false);
  assert.equal(FREE_AI_ANONYMOUS_ADAPTERS.ovh_anonymous.keyRequired, false);
  assert.equal(FREE_AI_ANONYMOUS_ADAPTERS.kilo_anonymous.chatUrl.startsWith("https://"), true);
});

test("tool probe requires a real function-call response", () => {
  const probe = buildFreeAiToolProbe("model-x");
  assert.equal(probe.model, "model-x");
  assert.equal(probe.tool_choice, "required");
  assert.equal(hasSuccessfulToolProbe({ choices: [{ message: { tool_calls: [{ function: { name: "test_probe" } }] } }] }), true);
  assert.equal(hasSuccessfulToolProbe({ choices: [{ message: { content: "ok" } }] }), false);
  assert.equal(hasSuccessfulToolProbe({ choices: [{ message: { tool_calls: [{ function: { name: "other_tool" } }] } }] }), false);
});

test("anonymous API probe sends no Authorization header and accepts only tool-capable responses", async () => {
  let request;
  const result = await probeFreeChatEndpoint({
    url: FREE_AI_ANONYMOUS_ADAPTERS.kilo_anonymous.chatUrl,
    model: "test:model:free",
    fetcher: async (url, init) => {
      request = { url, init };
      return new Response(JSON.stringify({
        choices: [{ message: { tool_calls: [{ function: { name: "test_probe", arguments: '{"ok":true}' } }] } }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
  });
  assert.equal(result.ok, true);
  assert.equal(request.init.headers.Authorization, undefined);
  assert.equal(request.init.method, "POST");
});

test("anonymous-provider payloads redact credential values recursively", () => {
  const cleaned = sanitizeFreeAiPayload({
    role: "user",
    content: "api_key=abcdefghijklmno Google key AIza12345678901234567890123456789012",
    tool_calls: [{ function: { arguments: '{"token":"secret_token_1234567890"}' } }]
  });
  const serialized = JSON.stringify(cleaned);
  assert.doesNotMatch(serialized, /AIza123456/);
  assert.doesNotMatch(serialized, /abcdefghijklmno/);
  assert.doesNotMatch(serialized, /secret_token_1234567890/);
  assert.match(serialized, /REDACTED/);
});


test("provider catalog exposes the full free-source inventory, not only directly wired adapters", () => {
  const full = {
    verified: "2026-12-12",
    providers: [
      {
        name: "Synap by Linkrra", status: "active", verified: "2026-12-12",
        free_type: "Rate-limited free", access_method: "api_key",
        base_url: "https://synap402.com/v1", docs_url: "https://synap402.com/api",
        card_required: false, notes: "Free code model allowance.",
        models: [{ name: "qwen3-coder-30b", cost: "$0 (100,000 tokens/day account allowance)", modality: "code", context_tokens: 98300, context: "98.3K", rpm: "10", rpd: "50", verified: "2026-12-12" }]
      },
      {
        name: "OpenCode Zen", status: "active", verified: "2026-12-12",
        free_type: "Promo free (limited time)", access_method: "api_key",
        base_url: "https://opencode.ai/inference/openai/v1", card_required: false,
        models: [{ name: "Tidepool Alpha Free", cost: "$0", modality: "vision", verified: "2026-12-12" }]
      },
      {
        name: "Cerebras", status: "active", verified: "2026-12-12",
        free_type: "Trial credits", access_method: "api_key",
        base_url: "https://api.cerebras.ai/v1", card_required: true,
        models: [{ name: "trial-model", cost: "$0 (trial credits)", modality: "chat", verified: "2026-12-12" }]
      },
      {
        name: "GitHub Copilot (Free)", status: "active", verified: "2026-12-12",
        free_type: "Rate-limited free", access_method: "login", card_required: false,
        models: [{ name: "copilot-auto", cost: "$0", modality: "code", verified: "2026-12-12" }]
      }
    ]
  };
  const catalog = parseFreeAiCatalog(full, { nowMs: NOW, maxAgeDays: 14 });
  assert.equal(catalog.providerCount, 4);
  assert.equal(catalog.modelCount, 4);
  const synap = catalog.providers.find(item => item.name === "Synap by Linkrra");
  assert.equal(synap.providerId, "synap");
  assert.equal(synap.keyRequired, true);
  assert.equal(synap.accessMethod, "api_key");
  assert.equal(synap.models[0].modality, "code");
  assert.equal(synap.models[0].rpm, "10");
  const opencode = catalog.providers.find(item => item.name === "OpenCode Zen");
  assert.equal(opencode.freeType, "Promo free (limited time)");
  assert.equal(opencode.models[0].modality, "vision");
  const cerebras = catalog.providers.find(item => item.name === "Cerebras");
  assert.equal(cerebras.cardRequired, true);
  const copilot = catalog.providers.find(item => item.name === "GitHub Copilot (Free)");
  assert.equal(copilot.keyRequired, false);
  assert.equal(copilot.accessMethod, "login");

  const ovh = parseFreeAiCatalog({
    verified: "2026-12-12",
    providers: [{
      name: "OVHcloud AI Endpoints", status: "active", verified: "2026-12-12",
      free_type: "Rate-limited free", access_method: "api_key",
      models: [{ name: "Qwen3", cost: "$0", modality: "chat", verified: "2026-12-12" }]
    }]
  }, { nowMs: NOW });
  assert.equal(ovh.providers[0].accessMethod, "anonymous");
  assert.equal(ovh.providers[0].keyRequired, false);
});

test("free model selector returns several zero-cost models per configured provider and excludes card/trial tiers", () => {
  const catalog = {
    source: "free-inference",
    providers: [
      {
        name: "Groq", providerId: "groq", status: "active",
        freeType: "Rate-limited free", cardRequired: false,
        models: [
          { id: "openai/gpt-oss-20b", cost: "$0", modality: "chat", verified: "2026-12-12", contextTokens: 131072 },
          { id: "qwen/qwen3-coder", cost: "$0", modality: "code", verified: "2026-12-12", contextTokens: 65536 }
        ]
      },
      {
        name: "Cerebras", providerId: "cerebras", status: "active",
        freeType: "Trial credits", cardRequired: true,
        models: [{ id: "trial-model", cost: "$0 (trial credits)", modality: "chat", verified: "2026-12-12" }]
      }
    ]
  };
  const configs = [
    { provider: "groq", encrypted: { iv: "iv", cipher: "cipher" } },
    { provider: "cerebras", encrypted: { iv: "iv", cipher: "cipher" } }
  ];
  const chosen = selectFreeModelsForConfiguredProviders(catalog, configs, { perProvider: 4, limit: 8 });
  assert.deepEqual(chosen.map(item => [item.provider, item.model]), [
    ["groq", "qwen/qwen3-coder"],
    ["groq", "openai/gpt-oss-20b"]
  ]);
});

test("Kilo free-model selector can inventory a larger pool for multi-model routing", () => {
  const records = Array.from({ length: 8 }, (_, index) => ({
    id: "provider/model-" + index + ":free",
    supported_parameters: ["tools", "tool_choice"]
  }));
  const models = selectKiloFreeModels({ data: records }, { limit: 6 });
  assert.equal(models.length, 6);
  assert.equal(new Set(models.map(item => item.id)).size, 6);
});
