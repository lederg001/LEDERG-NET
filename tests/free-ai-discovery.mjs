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

test("catalog parser keeps only recently verified active free chat models", () => {
  const catalog = parseFreeAiCatalog(baseCatalog, { nowMs: NOW, maxAgeDays: 14 });
  const groq = catalog.providers.find(item => item.providerId === "groq");
  assert.ok(groq);
  assert.deepEqual(groq.models.map(item => item.id), ["openai/gpt-oss-20b"]);
  assert.equal(catalog.providerCount, 2);
  assert.equal(catalog.modelCount, 2);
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
