import { redactTeamSecrets } from "./factory-policy.mjs";

export function sanitizeFreeAiPayload(value) {
  if (typeof value === "string") return redactTeamSecrets(value);
  if (Array.isArray(value)) return value.map(sanitizeFreeAiPayload);
  if (value && typeof value === "object") {
    const output = {};
    for (const [key, child] of Object.entries(value)) output[key] = sanitizeFreeAiPayload(child);
    return output;
  }
  return value;
}

export const FREE_AI_CATALOG_SOURCE = Object.freeze({
  repository: "surendranb/free-inference",
  path: "data/providers.json",
  url: "https://raw.githubusercontent.com/surendranb/free-inference/main/data/providers.json",
  maxAgeDays: 14
});

export const FREE_AI_ANONYMOUS_ADAPTERS = Object.freeze({
  kilo_anonymous: Object.freeze({
    label: "Kilo AI Gateway · anonymous free models",
    modelsUrl: "https://ai-gateway.kilo.ai/api/v1/models",
    chatUrl: "https://ai-gateway.kilo.ai/api/v1/chat/completions",
    rpm: 20,
    requestsPerHourPerIp: 200,
    keyRequired: false,
    toolCallingRequired: true
  }),
  ovh_anonymous: Object.freeze({
    label: "OVHcloud AI Endpoints · anonymous",
    modelsUrl: null,
    chatUrl: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions",
    rpm: 2,
    requestsPerHourPerIp: 120,
    keyRequired: false,
    toolCallingRequired: true
  })
});

const PROVIDER_IDS = Object.freeze({
  "Google AI Studio (Gemini API)": "gemini",
  "Groq": "groq",
  "OpenRouter": "openrouter",
  "Cerebras": "cerebras",
  "Mistral La Plateforme": "mistral"
});

const CHAT_MODALITIES = new Set(["chat", "code", "reasoning", "text"]);

function finiteDate(value) {
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : null;
}

export function isZeroCostModel(value) {
  const cost = String(value ?? "").trim().toLowerCase();
  if (!cost) return false;
  return /^(?:\$\s*)?0(?:\.0+)?(?:\s|$|\/)/.test(cost) || cost === "free" || cost.startsWith("$0 ");
}

export function parseFreeAiCatalog(input, options = {}) {
  const data = typeof input === "string" ? JSON.parse(input) : input;
  if (!data || !Array.isArray(data.providers)) throw new Error("FREE_AI_CATALOG_INVALID");
  const nowMs = Number(options.nowMs || Date.now());
  const maxAgeMs = Math.max(1, Math.min(30, Number(options.maxAgeDays || FREE_AI_CATALOG_SOURCE.maxAgeDays))) * 86400000;
  const sourceVerified = finiteDate(data.verified);
  if (!sourceVerified || sourceVerified > nowMs + 86400000 || nowMs - sourceVerified > maxAgeMs) {
    throw new Error("FREE_AI_CATALOG_STALE");
  }

  const providers = [];
  for (const provider of data.providers.slice(0, 200)) {
    if (!provider || provider.status !== "active") continue;
    const verifiedAt = finiteDate(provider.verified);
    if (!verifiedAt || verifiedAt > nowMs + 86400000 || nowMs - verifiedAt > maxAgeMs) continue;
    if (/trial|promo/i.test(String(provider.free_type || ""))) continue;
    const providerId = PROVIDER_IDS[String(provider.name || "")];
    const models = (Array.isArray(provider.models) ? provider.models : [])
      .filter(model => model && isZeroCostModel(model.cost) &&
        CHAT_MODALITIES.has(String(model.modality || "").toLowerCase()) &&
        finiteDate(model.verified) && nowMs - finiteDate(model.verified) <= maxAgeMs)
      .map(model => ({
        id: String(model.name || "").trim().slice(0, 160),
        cost: String(model.cost || "").slice(0, 40),
        modality: String(model.modality || "chat").slice(0, 24),
        verified: String(model.verified || "").slice(0, 24),
        contextTokens: Number.isFinite(Number(model.context_tokens)) ? Number(model.context_tokens) : null
      }))
      .filter(model => model.id)
      .slice(0, 100);
    if (!models.length) continue;
    providers.push({
      name: String(provider.name || "").slice(0, 100),
      providerId: providerId || null,
      accessMethod: String(provider.access_method || "unknown").slice(0, 24),
      freeType: String(provider.free_type || "").slice(0, 80),
      docsUrl: /^https:\/\//i.test(String(provider.docs_url || "")) ? String(provider.docs_url).slice(0, 500) : null,
      baseUrl: /^https:\/\//i.test(String(provider.base_url || "")) ? String(provider.base_url).slice(0, 500) : null,
      verified: String(provider.verified || "").slice(0, 24),
      models
    });
  }
  return {
    source: FREE_AI_CATALOG_SOURCE.repository,
    verified: String(data.verified),
    providerCount: providers.length,
    modelCount: providers.reduce((sum, item) => sum + item.models.length, 0),
    providers
  };
}

export function selectFreeModelsForConfiguredProviders(catalog, configs) {
  const byId = new Map((catalog?.providers || []).filter(item => item.providerId).map(item => [item.providerId, item]));
  const output = [];
  for (const config of Array.isArray(configs) ? configs : []) {
    if (!config || config.disabledAt || !config.encrypted || !config.provider) continue;
    const provider = byId.get(String(config.provider));
    if (!provider) continue;
    const ranked = [...provider.models].sort((a, b) => {
      const score = item => (/gpt-oss|qwen|llama|glm|codestral/i.test(item.id) ? 0 : 1);
      return score(a) - score(b) || (b.contextTokens || 0) - (a.contextTokens || 0);
    });
    if (ranked.length) output.push({
      provider: String(config.provider),
      model: ranked[0].id,
      free: true,
      source: catalog.source,
      verified: ranked[0].verified
    });
  }
  return output;
}

export function selectKiloFreeModels(payload, options = {}) {
  const records = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload?.models) ? payload.models : [];
  const limit = Math.max(1, Math.min(4, Number(options.limit || 3)));
  const free = records.filter(item => {
    const id = String(item?.id || "").trim();
    if (!id || id.length > 180) return false;
    const prompt = item?.pricing?.prompt ?? item?.pricing?.input;
    const completion = item?.pricing?.completion ?? item?.pricing?.output;
    const hasZeroPricing = prompt != null && completion != null &&
      Number(prompt) === 0 && Number(completion) === 0;
    const freeTag = /:free$/i.test(id);
    if (!hasZeroPricing && !freeTag) return false;
    const supported = Array.isArray(item?.supported_parameters) ? item.supported_parameters : null;
    if (supported && !supported.includes("tools") && !supported.includes("tool_choice")) return false;
    return true;
  });
  const priority = id => /scaledown\/toolcall/i.test(id) ? 0 :
    /nemotron.*lightning/i.test(id) ? 1 :
    /glm|qwen|llama|gpt-oss/i.test(id) ? 2 : 3;
  return free.sort((a, b) => priority(a.id) - priority(b.id))
    .slice(0, limit)
    .map(item => ({
      id: String(item.id),
      contextTokens: Number.isFinite(Number(item.context_length)) ? Number(item.context_length) : null,
      supportedParameters: Array.isArray(item.supported_parameters) ? item.supported_parameters.slice(0, 40) : []
    }));
}

export function buildFreeAiToolProbe(model) {
  return {
    model: String(model || "").slice(0, 180),
    messages: [{ role: "user", content: 'Call the test_probe tool exactly once with {"ok":true}. Do not answer in prose.' }],
    tools: [{
      type: "function",
      function: {
        name: "test_probe",
        description: "Connectivity check. Call this tool exactly once.",
        parameters: {
          type: "object",
          properties: { ok: { type: "boolean" } },
          required: ["ok"],
          additionalProperties: false
        }
      }
    }],
    tool_choice: "required",
    max_tokens: 96,
    temperature: 0
  };
}

export function hasSuccessfulToolProbe(payload) {
  const message = payload?.choices?.[0]?.message;
  return Boolean(message && Array.isArray(message.tool_calls) &&
    message.tool_calls.some(call => String(call?.function?.name || "") === "test_probe"));
}

export async function probeFreeChatEndpoint(options = {}) {
  const fetcher = options.fetcher || fetch;
  const url = String(options.url || "");
  const model = String(options.model || "");
  if (!/^https:\/\//i.test(url) || !model) throw new Error("FREE_AI_PROBE_ARGUMENTS");
  const headers = { "Content-Type": "application/json", "Accept": "application/json" };
  if (options.apiKey) headers.Authorization = "Bearer " + options.apiKey;
  const response = await fetcher(url, {
    method: "POST",
    headers,
    body: JSON.stringify(buildFreeAiToolProbe(model)),
    redirect: "error",
    signal: AbortSignal.timeout(Math.max(2000, Math.min(20000, Number(options.timeoutMs || 12000))))
  });
  const raw = await response.text();
  let payload = {};
  try { payload = raw ? JSON.parse(raw) : {}; } catch {}
  if (!response.ok) {
    const detail = String(payload?.error?.message || payload?.message || raw || "Provider rejected test").slice(0, 220);
    return { ok: false, status: response.status, error: detail };
  }
  if (!hasSuccessfulToolProbe(payload)) {
    return { ok: false, status: response.status, error: "Модель ответила, но не подтвердила function calling." };
  }
  return { ok: true, status: response.status, toolCalling: true };
}
