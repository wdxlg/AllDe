// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: extensions/allde/src/model-provider.ts
import { __toESM, init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";
import { normalizeOpenAIBaseUrl } from "./module-0172.mjs";
import { desktopModelClient } from "./full-web-models.mjs";
import { geminiToolSchema, isGeminiStyleTarget, isToolSchemaRejection, restoreGeminiArguments } from "./gemini-schema.mjs";
import { arenaCategoryLabel, recognizeProvider } from "./provider-catalog.mjs";
import { recordAllDeModelUsage, recordAllDeRateLimits } from "./provider-insights.mjs";
import { DEFAULT_REASONING_EFFORTS, REASONING_EFFORTS, THINKING_MODES, codexReasoningEfforts, codexReasoningFallback, genericReasoningPickerValues, resolveGenericReasoningOverride } from "./module-0176.mjs";
import { DEEPSEEK_CONTEXT_WINDOW_TOKENS, DEEPSEEK_DEFAULT_REASONING_EFFORT, DEEPSEEK_MAX_OUTPUT_TOKENS, DEEPSEEK_REASONING_EFFORTS, isOfficialDeepSeekApiBaseUrl, normalizeOfficialDeepSeekApiBaseUrl, resolveDeepSeekThinkingEffort } from "./module-0173.mjs";
import { getAllDeModelConfig, ocTriggerProviderAutoRefresh, ocNormalizeRateBadge, ocExtractRateFromDescription, ocResolveModelRate } from "./module-0161.mjs";
import { ocDeepMerge, ocNormalizeParamGroups, ocParamGroupSchemaProps, ocParamRunFields, ocResolveParamRequest, ocWithParamQuery } from "./model-param-config.mjs";
import { DEFAULT_API_CONTEXT_WINDOW, DEFAULT_API_MAX_OUTPUT_TOKENS, DEFAULT_CODEX_CONTEXT_WINDOW, DSH_FALLBACK_CONTEXT_WINDOW, dshDefaultContextWindow, dshCatalogMaxContextWindow, dshCatalogMaxOutputTokens } from "./module-0174.mjs";
import { MODEL_ID_SEPARATOR, deleteRuntimeModelsForNamespace, encodedModelId, normalizeProviderModelId } from "./module-0175.mjs";


// extensions/allde/src/model-provider.ts
init_define_ALLDE_BUILD_INFO();

var import_node_crypto24 = require("node:crypto");

// media-out-20261213: 模型直接返回的图片/音频（images 字段、内容数组里的图片、Responses 的 image_generation_call）存成本地文件，转成 markdown 放进正文，不再丢掉
function ocLmMediaText(part) {
  try {
    if (typeof part === "string") return part;
    if (!part || typeof part !== "object") return "";
    if ((part.type === "text" || part.type === "output_text") && typeof part.text === "string") return part.text;
    let url = part.image_url ?? part.imageUrl; if (url && typeof url === "object") url = url.url;
    let b64 = "", mime = "";
    if (typeof url === "string") { const m = url.match(/^data:([^;,]+)?(?:;[^,]*)?;base64,(.*)$/s); if (m) { b64 = m[2]; mime = m[1] || ""; } else if (/^https?:\/\//i.test(url)) return "\n\n![image](" + url + ")\n\n"; }
    else if (typeof part.b64_json === "string") { b64 = part.b64_json; mime = "image/png"; }
    else if ((part.inline_data ?? part.inlineData)?.data) { const d = part.inline_data ?? part.inlineData; b64 = d.data; mime = d.mime_type ?? d.mimeType ?? ""; }
    else if (part.source?.type === "base64" && part.source.data) { b64 = part.source.data; mime = part.source.media_type ?? ""; }
    if (!b64) return "";
    const buf = Buffer.from(String(b64).replace(/\s+/g, ""), "base64"); if (buf.length < 16) return "";
    const ext = /png/.test(mime) || buf[0] === 137 && buf[1] === 80 ? "png" : /jpe?g/.test(mime) || buf[0] === 255 && buf[1] === 216 ? "jpg" : /webp/.test(mime) ? "webp" : /gif/.test(mime) ? "gif" : /wav/.test(mime) ? "wav" : /mpeg|mp3/.test(mime) ? "mp3" : /mp4/.test(mime) ? "mp4" : "png";
    const path = require("node:path"), fsm = require("node:fs");
    const dir = process.env.ALLDE_MEDIA_DIR || path.join(require("node:os").homedir(), ".allde", "media"); fsm.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "model-" + new Date().toISOString().replace(/[:.]/g, "-") + "-" + Math.random().toString(36).slice(2, 6) + "." + ext); fsm.writeFileSync(file, buf);
    const href = require("node:url").pathToFileURL(file).href;
    return ["png", "jpg", "webp", "gif"].includes(ext) ? "\n\n![image](" + href + ")\n\n" : "\n\n[" + (ext === "mp4" ? "\u{1F3AC} \u89C6\u9891" : "\u{1F50A} \u97F3\u9891") + "\uFF08\u70B9\u51FB\u6253\u5F00\uFF09](" + href + ")\n\n";
  } catch { return ""; }
}

var vscode16 = __toESM(require("vscode"));


// extensions/allde/src/model-provider.ts
function normalizeChatCompletionsUrl(baseUrl, preserveUnversioned = false) {
  return `${normalizeOpenAIBaseUrl(baseUrl, preserveUnversioned)}/chat/completions`;
}

function normalizeResponsesUrl(baseUrl, preserveUnversioned = false) {
  return `${normalizeOpenAIBaseUrl(baseUrl, preserveUnversioned)}/responses`;
}

function normalizeAnthropicMessagesUrl(baseUrl) {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (!trimmed) throw new Error("AllDe provider Base URL is empty.");
  if (trimmed.endsWith("/messages")) return trimmed;
  if (trimmed.endsWith("/v1")) return `${trimmed}/messages`;
  return `${trimmed}/v1/messages`;
}

function normalizeAnthropicModelsUrl(baseUrl) {
  let normalized = baseUrl.trim().replace(/\/+$/, "");
  if (normalized.endsWith("/v1/messages")) {
    normalized = normalized.slice(0, -"/v1/messages".length).replace(/\/+$/, "");
  } else if (normalized.endsWith("/messages")) {
    normalized = normalized.slice(0, -"/messages".length).replace(/\/+$/, "");
  }
  return normalized.endsWith("/v1") ? `${normalized}/models` : `${normalized}/v1/models`;
}

var ANTHROPIC_API_VERSION = "2023-06-01";

var ANTHROPIC_EFFORT_THINKING_BUDGETS = {
  low: 2048,
  medium: 8192,
  high: 16384,
  xhigh: 24576,
  max: 32768,
  ultra: 32768
};

var DEFAULT_TIMEOUT_MS2 = 18e4;

var DEFAULT_FIRST_TOKEN_TIMEOUT_MS = 18e4;

var DEFAULT_IDLE_TIMEOUT_MS = 12e4;

var DEFAULT_TOTAL_TIMEOUT_MS = 9e5;
// unlimit-2: no upper bound on user-provided output/tool-call values; Anthropic (max_tokens is mandatory)
// uses the model's own limit when known (discovered / dsh catalog), otherwise this large value.
var OC_NO_UPPER_LIMIT = Number.MAX_SAFE_INTEGER;
var ANTHROPIC_UNKNOWN_MODEL_MAX_OUTPUT_TOKENS = 128e3;

// AllDe context-default-dsh: 与 dsh pi-ai 适配器回退值一致（原 128K）
var DEFAULT_CONTEXT_WINDOW = DSH_FALLBACK_CONTEXT_WINDOW;

var MODEL_DISCOVERY_TIMEOUT_MS = 3e4;

var PROVIDER_FINGERPRINT_SALT_SECRET = "allde.providerFingerprintSalt";

function stringValue(value) {
  return typeof value === "string" ? value.trim() : "";
}

function integerValue(value, fallback, min, max) {
  return Number.isInteger(value) ? Math.max(min, Math.min(max, Number(value))) : fallback;
}

function optionalInteger(value, min, max) {
  if (value === void 0 || value === null || value === "") return void 0;
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isInteger(numeric) && numeric >= min && numeric <= max ? numeric : void 0;
}

function optionalNumber(value, min, max) {
  if (value === void 0 || value === null || value === "") return void 0;
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) && numeric >= min && numeric <= max ? numeric : void 0;
}

function optionalBoolean(value) {
  return typeof value === "boolean" ? value : void 0;
}

function enumValue(value, allowed) {
  const normalized = stringValue(value);
  return allowed.includes(normalized) ? normalized : void 0;
}

function reasoningEffortValues(value, fallback = REASONING_EFFORTS) {
  const values = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[\n,;]+/) : [];
  const normalized = [...new Set(values.map((item) => typeof item === "string" ? item.trim() : "").filter((item) => REASONING_EFFORTS.includes(item)))];
  return normalized.length ? normalized : [...fallback];
}

function reasoningEffortOptions(value, defaultEffort, fallback = REASONING_EFFORTS) {
  const options = reasoningEffortValues(value, fallback);
  if (defaultEffort && !options.includes(defaultEffort)) {
    options.push(defaultEffort);
  }
  return options;
}

function reasoningEffortLabel(value) {
  switch (value) {
    case "none":
      return "None";
    case "minimal":
      return "Minimal";
    case "low":
      return "Low";
    case "medium":
      return "Medium";
    case "high":
      return "High";
    case "xhigh":
      return "Extra High";
    case "max":
      return "Max";
    case "ultra":
      return "Ultra";
    default:
      return String(value ?? "");
  }
}

function reasoningEffortDescription(value) {
  switch (value) {
    case "none":
      return "No reasoning where supported.";
    case "minimal":
      return "Minimal reasoning for compatible models.";
    case "low":
      return "Low reasoning effort for faster responses.";
    case "medium":
      return "Balanced reasoning effort.";
    case "high":
      return "High reasoning effort.";
    case "xhigh":
      return "Extra-high reasoning effort.";
    case "max":
      return "Maximum reasoning effort for models that support it.";
    case "ultra":
      return "Maximum reasoning with automatic task delegation where supported.";
    default:
      return value ? `API reasoning effort: ${value}` : "";
  }
}

function objectValue(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? { ...value } : void 0;
}

function stringRecordValue(value) {
  const record4 = objectValue(value);
  if (!record4) return void 0;
  const entries = Object.entries(record4).filter((entry) => typeof entry[1] === "string");
  return entries.length ? Object.fromEntries(entries) : void 0;
}

function stringArrayValue(value, maxItems) {
  if (typeof value === "string") return value.trim() ? [value.trim()] : void 0;
  if (!Array.isArray(value)) return void 0;
  const values = value.map((item) => typeof item === "string" ? item.trim() : "").filter(Boolean).slice(0, maxItems);
  return values.length ? values : void 0;
}

function normalizeApiBaseUrl(baseUrl) {
  let normalized = baseUrl.trim().replace(/\/+$/, "");
  if (!normalized) throw new Error("AllDe provider Base URL is empty.");
  if (normalized.endsWith("/chat/completions")) {
    normalized = normalized.slice(0, -"/chat/completions".length).replace(/\/+$/, "");
  } else if (normalized.endsWith("/responses")) {
    normalized = normalized.slice(0, -"/responses".length).replace(/\/+$/, "");
  } else if (normalized.endsWith("/v1/messages")) {
    normalized = normalized.slice(0, -"/v1/messages".length).replace(/\/+$/, "");
  } else if (normalized.endsWith("/messages")) {
    normalized = normalized.slice(0, -"/messages".length).replace(/\/+$/, "");
  }
  return normalizeOfficialDeepSeekApiBaseUrl(normalized);
}

function normalizeModelsUrl(baseUrl, clientVersion, preserveUnversioned = false) {
  const url2 = new URL(`${clientVersion ? normalizeApiBaseUrl(baseUrl) : normalizeOpenAIBaseUrl(baseUrl, preserveUnversioned)}/models`);
  if (clientVersion) url2.searchParams.set("client_version", clientVersion);
  return url2.toString();
}

function parseManualModelIds(value) {
  const text2 = stringValue(value);
  if (!text2) return [];
  return [...new Set(text2.split(/[\n,;]+/).map((item) => item.trim()).filter(Boolean))];
}

function providerFingerprint(config2, salt) {
  return (0, import_node_crypto24.createHmac)("sha256", salt).update(JSON.stringify([
    config2.protocol,
    normalizeApiBaseUrl(config2.baseUrl),
    config2.apiKey ?? ""
  ])).digest("hex").slice(0, 16);
}

// AllDe context-default-dsh: /models 发现与 dsh 一致（dsh-llm-pi-ai readListing/capacity）：
// 窗口取 context_window / max_context_window / contextWindow / context_length / max_input_tokens / limit.context 中第一个正整数，
// 输出上限取 max_output_tokens / maxOutputTokens / maxTokens / max_tokens / limit.output / top_provider.max_completion_tokens；
// "models" 也可以是以模型 id 为键的对象。
function ocDshCapacity(...candidates) {
  for (const candidate of candidates) if (typeof candidate === "number" && Number.isInteger(candidate) && candidate > 0) return candidate;
  return void 0;
}
function ocDshListingMap(models) {
  return Object.entries(models).filter(([, raw]) => raw !== null && typeof raw === "object" && !Array.isArray(raw)).map(([key, raw]) => ({ ...raw, id: key || raw.id }));
}
function parseDiscoveredModels(payload, codex = false) {
  const source = Array.isArray(payload) ? payload : Array.isArray(payload?.data) ? payload.data : Array.isArray(payload?.models) ? payload.models : payload?.models && typeof payload.models === "object" ? ocDshListingMap(payload.models) : Array.isArray(payload?.results) ? payload.results : [];
  const models = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of source) {
    if (typeof item === "string") {
      const id2 = item.trim();
      if (id2 && !seen.has(id2)) {
        seen.add(id2);
        models.push({ id: id2, name: id2 });
      }
      continue;
    }
    if (!item || typeof item !== "object") continue;
    if (codex && item.supported_in_api === false) continue;
    if (codex && typeof item.visibility === "string" && item.visibility !== "list") continue;
    if (codex && Array.isArray(item.output_modalities) && !item.output_modalities.includes("text")) continue;
    const id = stringValue(item.slug) || stringValue(item.id) || stringValue(item.name) || stringValue(item.model);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const permittedReasoning = codex ? DEFAULT_REASONING_EFFORTS : REASONING_EFFORTS;
    const rBlock = item.reasoning && typeof item.reasoning === "object" && !Array.isArray(item.reasoning) ? item.reasoning : null;
    const rBlockList = Array.isArray(rBlock?.supported_efforts) ? rBlock.supported_efforts : Array.isArray(rBlock?.efforts) ? rBlock.efforts : Array.isArray(rBlock?.levels) ? rBlock.levels : Array.isArray(rBlock?.supported_levels) ? rBlock.supported_levels : null;
    const optEfforts = Array.isArray(item.reasoning_options) ? item.reasoning_options.flatMap((o) => o && typeof o === "object" && o.type === "effort" && Array.isArray(o.values) ? o.values : []) : [];
    const rawReasoningList = Array.isArray(item.supported_reasoning_levels) ? item.supported_reasoning_levels : Array.isArray(item.supported_reasoning_efforts) ? item.supported_reasoning_efforts : Array.isArray(item.reasoning_efforts) ? item.reasoning_efforts : rBlockList?.length ? rBlockList : Array.isArray(item.arena_efforts) ? item.arena_efforts : item.capabilities?.effort?.supported === true ? REASONING_EFFORTS.filter((e) => item.capabilities.effort[e]?.supported === true) : optEfforts;
    const supportedReasoning = [...new Set(rawReasoningList.map((level) => typeof level === "string" ? level.trim().toLowerCase() : level && typeof level === "object" ? stringValue(level.effort ?? level.level ?? level.value ?? level.id).toLowerCase() : "").filter((level) => codex ? permittedReasoning.includes(level) : (permittedReasoning.includes(level) || /^[a-z0-9._:+-]{1,64}$/.test(level))))];
    const rawDefaultEffort = stringValue(item.default_reasoning_level ?? item.default_reasoning_effort ?? rBlock?.default_effort ?? rBlock?.default_level ?? item.arena_default_effort).toLowerCase();
    const defaultReasoningEffort = rawDefaultEffort && (codex ? permittedReasoning.includes(rawDefaultEffort) : (permittedReasoning.includes(rawDefaultEffort) || supportedReasoning.includes(rawDefaultEffort))) ? rawDefaultEffort : void 0;
    if (defaultReasoningEffort && !supportedReasoning.includes(defaultReasoningEffort)) supportedReasoning.push(defaultReasoningEffort);
    const rawModalities = Array.isArray(item.input_modalities) ? item.input_modalities : Array.isArray(item.architecture?.input_modalities) ? item.architecture.input_modalities : Array.isArray(item.modalities?.input) ? item.modalities.input : void 0;
    const inputModalities = rawModalities ? rawModalities.map((modality) => stringValue(modality).toLowerCase()).filter(Boolean) : void 0;
    const pricingObj = item.pricing && typeof item.pricing === "object" ? item.pricing : null;
    let pricing;
    if (pricingObj) {
      const perTok = pricingObj.prompt !== void 0 && pricingObj.input === void 0;
      const inCost = Number(perTok ? Number(pricingObj.prompt) * 1e6 : pricingObj.input);
      const outCost = Number(perTok ? Number(pricingObj.completion) * 1e6 : pricingObj.output);
      if (Number.isFinite(inCost) || Number.isFinite(outCost)) {
        pricing = {
          inputPerM: Number.isFinite(inCost) ? Math.round(inCost * 10000) / 10000 : void 0,
          outputPerM: Number.isFinite(outCost) ? Math.round(outCost * 10000) / 10000 : void 0,
          isFree: (Number.isFinite(inCost) ? inCost === 0 : false) && (Number.isFinite(outCost) ? outCost === 0 : false)
        };
      }
    } else if (/:free$/i.test(id)) {
      pricing = { inputPerM: 0, outputPerM: 0, isFree: true };
    }
    const serviceTiers = [];
    let serviceTierMetadataPresent = false;
    if (codex && Array.isArray(item.service_tiers)) {
      serviceTierMetadataPresent = true;
      for (const tier of item.service_tiers) {
        if (!tier || typeof tier !== "object") continue;
        const id2 = enumValue(tier.id, ["priority", "fast"]);
        const name = stringValue(tier.name);
        if (!id2 || name && name.toLowerCase() !== "fast") continue;
        serviceTiers.push({
          id: id2,
          name: name || "Fast",
          description: stringValue(tier.description) || void 0
        });
      }
    }
    if (codex && Array.isArray(item.additional_speed_tiers)) {
      serviceTierMetadataPresent = true;
      if (serviceTiers.length === 0 && item.additional_speed_tiers.some((tier) => {
        const value = typeof tier === "string" ? tier : tier && typeof tier === "object" ? tier.id ?? tier.name : void 0;
        return stringValue(value).toLowerCase() === "fast";
      })) {
        serviceTiers.push({ id: "priority", name: "Fast", description: "Faster responses with increased usage." });
      }
    }
    const defaultServiceTier = serviceTiers.length ? enumValue(item.default_service_tier, ["default", ...serviceTiers.map((tier) => tier.id)]) ?? "default" : void 0;
    const cardRate = ocNormalizeRateBadge(item.credits ?? item.credit_multiplier ?? item.rate_multiplier ?? item.RateMultiplier ?? item.multiplier ?? item.arena_multiplier ?? item.arena_credits ?? pricingObj?.multiplier ?? pricingObj?.credits) || ocExtractRateFromDescription(stringValue(item.arena_description) || stringValue(item.description));
    models.push({
      id,
      name: stringValue(item.display_name) || id,
      description: stringValue(item.arena_description) || stringValue(item.description) || void 0,
      contextWindow: optionalInteger(ocDshCapacity(item.context_window, item.max_context_window, item.contextWindow, item.context_length, item.max_input_tokens, item.limit?.context) ?? item.context_window ?? item.max_context_window, 1024, 1e7),
      maxContextWindow: optionalInteger(ocDshCapacity(item.max_context_window, item.maxContextWindow, item.context_window, item.contextWindow, item.context_length, item.max_input_tokens, item.limit?.context), 1024, 1e7),
      maxOutputTokens: optionalInteger(ocDshCapacity(item.max_output_tokens, item.maxOutputTokens, item.maxTokens, item.max_tokens, item.limit?.output, item.top_provider?.max_completion_tokens) ?? item.max_output_tokens, 1, OC_NO_UPPER_LIMIT),
      imageInput: inputModalities ? inputModalities.includes("image") : void 0,
      reasoningEfforts: supportedReasoning.length ? supportedReasoning : void 0,
      defaultReasoningEffort,
      serviceTiers: serviceTierMetadataPresent ? serviceTiers : void 0,
      defaultServiceTier,
      arenaKind: stringValue(item.arena_kind) || void 0,
      arenaReady: typeof item.arena_ready === "boolean" ? item.arena_ready : void 0,
      upstreamModel: stringValue(item.upstream_model) || void 0,
      upstreamProtocol: stringValue(item.upstream_protocol) || void 0,
      rateBadge: cardRate?.badge,
      rateFree: cardRate?.free,
      pricing
    });
  }
  return models;
}

function isUnsupportedRouteError(error2) {
  const status = error2?.status;
  if (![404, 405, 501].includes(status)) return false;
  const code = String(error2?.code ?? "");
  const message2 = error2 instanceof Error ? error2.message : "";
  return !/(model[_ -]?(?:not[_ -]?found|invalid)|invalid[_ -]?model|authentication|api[_ -]?key|quota|rate[_ -]?limit)/i.test(`${code} ${message2}`);
}

function isTransientStatus(status) {
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
}

// dsh-gap-fixes: provider-aware retry — exhausted quota/billing 429s fail fast, Retry-After is honoured (capped),
// and backoff is exponential with jitter so parallel requests do not retry in lockstep.
var RETRY_AFTER_CAP_MS = 2e4;
function isQuotaExhausted(error2) {
  const text2 = `${String(error2?.code ?? "")} ${error2 instanceof Error ? error2.message : String(error2 ?? "")}`;
  return /insufficient[_ -]?quota|quota[_ -]?exceeded|exceeded your (?:current )?quota|billing|余额不足|额度(?:已)?用(?:完|尽)|欠费/i.test(text2);
}
function retryAfterMsFrom(response) {
  try {
    const raw = response?.headers?.get?.("retry-after-ms") ?? response?.headers?.get?.("retry-after");
    if (!raw) return void 0;
    const asNumber = Number(raw);
    if (Number.isFinite(asNumber)) return Math.max(0, response.headers.get("retry-after-ms") ? asNumber : asNumber * 1e3);
    const at = Date.parse(raw);
    return Number.isFinite(at) ? Math.max(0, at - Date.now()) : void 0;
  } catch {
    return void 0;
  }
}
async function delayForRetry(attempt, token, error2) {
  if (token.isCancellationRequested) throw new vscode16.CancellationError();
  const backoff = Math.min(8e3, 500 * 2 ** attempt);
  const jittered = Math.round(backoff / 2 + Math.random() * backoff / 2);
  const hinted = typeof error2?.retryAfterMs === "number" ? Math.min(RETRY_AFTER_CAP_MS, error2.retryAfterMs) : 0;
  await new Promise((resolve) => setTimeout(resolve, Math.max(jittered, hinted)));
  if (token.isCancellationRequested) throw new vscode16.CancellationError();
}

async function fetchJsonWithRetries(url2, init, token, timeoutMs, retries, label) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (token.isCancellationRequested) throw new vscode16.CancellationError();
    const controller = new AbortController();
    const cancellation = token.onCancellationRequested(() => controller.abort());
    const timeout = timeoutMs > 0 && Number.isFinite(timeoutMs) ? setTimeout(() => controller.abort(), timeoutMs) : void 0; // unlimit-2: 0 = no client timeout
    try {
      const response = await fetch(url2, { ...init, signal: controller.signal });
      recordAllDeRateLimits(url2, response.headers);
      const raw = await response.text();
      let payload;
      try {
        payload = raw ? JSON.parse(raw) : {};
      } catch {
        throw Object.assign(new Error(`${label} returned non-JSON (${response.status}). Check the API Base URL and protocol in provider settings; the response body was not displayed.`), { status: response.status });
      }
      if (!response.ok) {
        const message2 = payload?.error?.message ?? payload?.message ?? `${label} failed with HTTP ${response.status}`;
        const error2 = Object.assign(new Error(String(message2)), { status: response.status, code: payload?.error?.code ?? payload?.code, retryAfterMs: retryAfterMsFrom(response) });
        if (attempt < retries && isTransientStatus(response.status) && !isQuotaExhausted(error2)) {
          lastError = error2;
        } else {
          throw error2;
        }
      } else {
        return payload;
      }
    } catch (error2) {
      if (token.isCancellationRequested) throw new vscode16.CancellationError();
      const status = error2?.status;
      if (typeof status === "number" && (!isTransientStatus(status) || isQuotaExhausted(error2))) throw error2;
      lastError = error2;
      if (attempt >= retries) throw error2;
    } finally {
      clearTimeout(timeout);
      cancellation.dispose();
    }
    await delayForRetry(attempt, token, lastError);
  }
  throw lastError instanceof Error ? lastError : new Error(`${label} failed.`);
}

// Response cache (on by default).
// Settings: "allde.responseCache.enabled" (boolean, default false since it only hits byte-identical requests; set true to enable),
//           "allde.responseCache.ttlSeconds" (number, default 3600),
//           "allde.responseCache.maxEntries" (number, default 200).
// Env overrides: ALLDE_RESPONSE_CACHE=1|0, ALLDE_RESPONSE_CACHE_TTL_SECONDS.
// Key = sha256(url + hashed auth headers + exact JSON body), so model, tools, messages,
// temperature and reasoning settings must all match byte-for-byte. In-memory only:
// cleared when the extension host restarts. Only text answers to non-tool-result turns are cached.
// Streaming paths (Chat Completions, Codex) record the reported text/thinking parts and replay them on a hit.
var responseCache = /* @__PURE__ */ new Map();

function responseCacheSettings() {
  let enabled = false;
  let ttlSeconds = 3600;
  let maxEntries = 200;
  try {
    const section = vscode16.workspace.getConfiguration("allde.responseCache");
    enabled = section.get("enabled", false) === true;
    ttlSeconds = Number(section.get("ttlSeconds", 3600));
    maxEntries = Number(section.get("maxEntries", 200));
  } catch {
  }
  const envEnabled = process.env.ALLDE_RESPONSE_CACHE;
  if (envEnabled === "1" || envEnabled === "true") enabled = true;
  if (envEnabled === "0" || envEnabled === "false") enabled = false;
  const envTtl = Number(process.env.ALLDE_RESPONSE_CACHE_TTL_SECONDS);
  if (Number.isFinite(envTtl) && envTtl > 0) ttlSeconds = envTtl;
  return {
    enabled,
    ttlMs: Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? ttlSeconds * 1e3 : 36e5,
    maxEntries: Number.isFinite(maxEntries) && maxEntries >= 1 ? Math.min(Math.floor(maxEntries), 5e3) : 200
  };
}

function responseCacheKey(url2, headers, body) {
  const accountId = headers?.["ChatGPT-Account-ID"];
  const authMaterial = !headers ? "" : accountId ? JSON.stringify(["account", accountId]) : JSON.stringify([headers.authorization ?? "", headers["x-api-key"] ?? ""]);
  const authHash = (0, import_node_crypto24.createHash)("sha256").update(authMaterial).digest("hex");
  return (0, import_node_crypto24.createHash)("sha256").update(url2).update("\n").update(authHash).update("\n").update(body).digest("hex");
}

function cloneCachedPayload(payload) {
  return typeof structuredClone === "function" ? structuredClone(payload) : JSON.parse(JSON.stringify(payload));
}

function responseCacheGet(key) {
  const hit = responseCache.get(key);
  if (!hit) return void 0;
  responseCache.delete(key);
  if (hit.expiresAt <= Date.now()) return void 0;
  responseCache.set(key, hit);
  return hit;
}

function responseCacheSet(key, entry, settings) {
  responseCache.set(key, { ...entry, expiresAt: Date.now() + settings.ttlMs });
  while (responseCache.size > settings.maxEntries) {
    responseCache.delete(responseCache.keys().next().value);
  }
}

function isChatCompletionsRequestCacheable(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return false;
  const last = messages[messages.length - 1];
  return last?.role !== "tool" && !(Array.isArray(last?.tool_calls) && last.tool_calls.length);
}

function createRecordingProgress(progress) {
  const parts = [];
  let cacheable = true;
  const TextPart = vscode16.LanguageModelTextPart;
  const ThinkingPart = vscode16.LanguageModelThinkingPart;
  return {
    parts,
    isCacheable: () => cacheable && parts.some((part) => part.kind === "text" && part.value.length > 0),
    progress: {
      // AllDe p29: 输出被截断时不写入响应缓存
      ocNoCache() {
        cacheable = false;
      },
      report(part) {
        try {
          if (typeof TextPart === "function" && part instanceof TextPart && typeof part.value === "string") {
            parts.push({ kind: "text", value: part.value });
          } else if (typeof ThinkingPart === "function" && part instanceof ThinkingPart) {
            parts.push({ kind: "thinking", value: cloneCachedPayload(part.value), id: part.id, metadata: part.metadata === void 0 ? void 0 : cloneCachedPayload(part.metadata) });
          } else {
            cacheable = false;
          }
        } catch {
          cacheable = false;
        }
        progress.report(part);
      }
    }
  };
}

function replayCachedParts(parts, progress) {
  for (const part of parts) {
    if (part.kind === "text") {
      progress.report(new vscode16.LanguageModelTextPart(part.value));
    } else if (part.kind === "thinking" && typeof vscode16.LanguageModelThinkingPart === "function") {
      progress.report(new vscode16.LanguageModelThinkingPart(cloneCachedPayload(part.value), part.id, part.metadata === void 0 ? void 0 : cloneCachedPayload(part.metadata)));
    }
  }
}

async function runStreamWithResponseCache(cacheInput, progress, token, run) {
  const settings = responseCacheSettings();
  if (!settings.enabled || !cacheInput?.requestCacheable || typeof cacheInput.body !== "string") {
    return run(progress);
  }
  const key = `stream:${responseCacheKey(cacheInput.url, cacheInput.headers, cacheInput.body)}`;
  const hit = responseCacheGet(key);
  if (hit && Array.isArray(hit.parts)) {
    if (token?.isCancellationRequested) throw new vscode16.CancellationError();
    replayCachedParts(hit.parts, progress);
    return;
  }
  const recorder = createRecordingProgress(progress);
  await run(recorder.progress);
  try {
    if (!token?.isCancellationRequested && recorder.isCacheable()) {
      responseCacheSet(key, { parts: recorder.parts }, settings);
    }
  } catch {
  }
}

function isResponsesRequestCacheable(input) {
  if (!Array.isArray(input) || input.length === 0) return false;
  const last = input[input.length - 1];
  return last?.type !== "function_call_output" && last?.type !== "function_call";
}

function isResponsesPayloadCacheable(payload) {
  if (!payload || payload.status === "failed" || payload.status === "incomplete" || payload.error) return false;
  const output = Array.isArray(payload.output) ? payload.output : [];
  if (output.some((item) => item?.type === "function_call")) return false;
  return output.some((item) => item?.type === "message") || typeof payload.output_text === "string" && payload.output_text.length > 0;
}

function isAnthropicRequestCacheable(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return false;
  const last = messages[messages.length - 1];
  const content = Array.isArray(last?.content) ? last.content : [];
  return !content.some((block) => block?.type === "tool_result");
}

function isAnthropicPayloadCacheable(payload) {
  if (!payload || payload.type === "error" || payload.error) return false;
  if (payload.stop_reason === "max_tokens") return false;
  const content = Array.isArray(payload.content) ? payload.content : [];
  if (content.some((block) => block?.type === "tool_use")) return false;
  return content.some((block) => block?.type === "text" && typeof block.text === "string" && block.text.length > 0);
}

async function fetchJsonWithResponseCache(url2, init, token, timeoutMs, retries, label, cacheOptions) {
  const settings = responseCacheSettings();
  const body = typeof init?.body === "string" ? init.body : void 0;
  if (!settings.enabled || !cacheOptions?.requestCacheable || body === void 0) {
    return fetchJsonWithRetries(url2, init, token, timeoutMs, retries, label);
  }
  const key = responseCacheKey(url2, init.headers, body);
  const hit = responseCacheGet(key);
  if (hit && hit.payload !== void 0) return cloneCachedPayload(hit.payload);
  const payload = await fetchJsonWithRetries(url2, init, token, timeoutMs, retries, label);
  try {
    if (cacheOptions.isPayloadCacheable(payload)) {
      responseCacheSet(key, { payload: cloneCachedPayload(payload) }, settings);
    }
  } catch {
  }
  return payload;
}

async function fetchStreamWithRetries(url2, init, token, timeoutMs, retries, label) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (token.isCancellationRequested) throw new vscode16.CancellationError();
    const controller = new AbortController();
    const cancellation = token.onCancellationRequested(() => controller.abort());
    const timeout = timeoutMs > 0 && Number.isFinite(timeoutMs) ? setTimeout(() => controller.abort(), timeoutMs) : void 0; // unlimit-2: 0 = no client timeout
    try {
      const response = await fetch(url2, { ...init, signal: controller.signal });
      recordAllDeRateLimits(url2, response.headers);
      if (response.ok) return response;
      const raw = await response.text();
      let payload;
      try {
        payload = raw ? JSON.parse(raw) : {};
      } catch {
        payload = void 0;
      }
      const message2 = payload?.error?.message ?? payload?.message ?? `${label} failed with HTTP ${response.status}`;
      const error2 = Object.assign(new Error(String(message2)), { status: response.status, code: payload?.error?.code ?? payload?.code, retryAfterMs: retryAfterMsFrom(response) });
      if (!isTransientStatus(response.status) || isQuotaExhausted(error2) || attempt >= retries) throw error2;
      lastError = error2;
    } catch (error2) {
      if (token.isCancellationRequested) throw new vscode16.CancellationError();
      const status = typeof error2 === "object" && error2 !== null && "status" in error2 ? Number(error2.status) : void 0;
      if (status !== void 0 && Number.isFinite(status) && (!isTransientStatus(status) || isQuotaExhausted(error2))) throw error2;
      lastError = error2;
      if (attempt >= retries) throw error2;
    } finally {
      clearTimeout(timeout);
      cancellation.dispose();
    }
    await delayForRetry(attempt, token, lastError);
  }
  throw lastError instanceof Error ? lastError : new Error(`${label} failed.`);
}

// AllDe: 很多模型（DeepSeek-R1、QwQ、MiniMax、GLM 等经部分端点）把思考写在正文的 <think>…</think> 里，
// 这里把它拆成思考块显示（流式分片时标签可能被切开，残缺前缀先暂存）。
function ocCreateThinkSplitter(progress) {
  const OPEN = "<think>", CLOSE = "</think>";
  let inThink = false;
  let pending = "";
  const emit = (text, thinking) => {
    if (!text) return;
    progress.report(thinking ? new vscode16.LanguageModelThinkingPart(text) : new vscode16.LanguageModelTextPart(text));
  };
  const partialTail = (s, tag) => {
    for (let n = Math.min(tag.length - 1, s.length); n > 0; n--) if (tag.startsWith(s.slice(s.length - n))) return n;
    return 0;
  };
  return {
    push(text) {
      let s = pending + text;
      pending = "";
      while (s) {
        const tag = inThink ? CLOSE : OPEN;
        const idx = s.indexOf(tag);
        if (idx >= 0) {
          emit(s.slice(0, idx), inThink);
          s = s.slice(idx + tag.length);
          if (!inThink) s = s.replace(/^\r?\n/, "");
          inThink = !inThink;
          continue;
        }
        const keep = partialTail(s, tag);
        emit(s.slice(0, s.length - keep), inThink);
        pending = s.slice(s.length - keep);
        break;
      }
    },
    flush() {
      emit(pending, inThink);
      pending = "";
    }
  };
}
// reply-stuck: 流式正文读取。以前响应头一到就清掉了超时，正文阶段没有任何超时：连接卡住（不断开也不再来数据）时
// 调用方（协作成员回复等）会永远「回复中」。现在：首个数据块前按 firstTokenTimeoutMs、之后按 idleTimeoutMs 计
// 「多久没收到任何数据」，超时就断开并报出真实错误；只看有没有新数据，不限总时长、不限输出长度。
// 另外 finish_reason / response.completed 已到而中转站不发 [DONE] 也不关连接时，只再等 OC_STREAM_FINISH_GRACE_MS 的真实数据。
var OC_STREAM_FINISH_GRACE_MS = 3e3;
var OC_STREAM_TIMED_OUT = Symbol("oc-stream-timed-out");
function ocReadWithin(reader, ms) {
  if (!(typeof ms === "number" && Number.isFinite(ms) && ms > 0)) return reader.read();
  let timer;
  const read = reader.read();
  read.catch(() => void 0);
  return Promise.race([
    read,
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(OC_STREAM_TIMED_OUT), ms);
    })
  ]).finally(() => clearTimeout(timer));
}
function ocStreamIdleError(ms, label, gotData) {
  return Object.assign(new Error(`${label}：${Math.round(ms / 1e3)} 秒没有收到任何数据（${gotData ? "输出中途" : "等待第一段输出"}），连接可能已卡住或断开，已停止等待。可以重试；需要更长等待时在模型设置里调大 ${gotData ? "idleTimeoutMs" : "firstTokenTimeoutMs"}。`), { code: "MODEL_STREAM_TIMEOUT", timeoutMs: ms });
}
function ocStreamWaitMs(timing, gotData) {
  const value = gotData ? timing?.idleMs : timing?.firstMs ?? timing?.idleMs;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}
// AllDe p29: 输出达到长度上限（finish_reason=length / stop_reason=max_tokens / incomplete: max_output_tokens）的标记，沿 __ocOuter 传到最外层的续写包装
var OC_TRUNCATION_NOTICE = "\uff08\u8f93\u51fa\u8fbe\u5230\u957f\u5ea6\u4e0a\u9650\uff0c\u5df2\u622a\u65ad\uff09";
function ocMarkTruncated(progress, reason) {
  for (let p = progress, i = 0; p && typeof p === "object" && i < 8; p = p.__ocOuter, i += 1) p.__ocTruncated = reason || "length";
}
// collab-stream: 思考增量的各种字段（DeepSeek reasoning_content、OpenRouter/vLLM reasoning、reasoning_details[]、
// 部分中转站的 reasoning_text / thinking）。只取一个来源，避免同一段思考重复显示。
function ocReasoningDeltaText(delta) {
  if (!delta || typeof delta !== "object") return void 0;
  for (const key of ["reasoning_content", "reasoning", "reasoning_text", "thinking"]) {
    if (typeof delta[key] === "string" && delta[key]) return delta[key];
  }
  if (Array.isArray(delta.reasoning_details)) {
    const text2 = delta.reasoning_details.map((d) => typeof d?.text === "string" ? d.text : typeof d?.summary === "string" ? d.summary : "").join("");
    if (text2) return text2;
  }
  return void 0;
}
function emitChatCompletionMessage(message2, progress) {
  if (!message2) return;
  const reasoningText = ocReasoningDeltaText(message2);
  if (reasoningText) progress.report(new vscode16.LanguageModelThinkingPart(reasoningText));
  if (typeof message2.content === "string" && message2.content) {
    const ocThink = ocCreateThinkSplitter(progress);
    ocThink.push(message2.content);
    ocThink.flush();
  }
  for (const call of Array.isArray(message2.tool_calls) ? message2.tool_calls : []) {
    const name = call?.function?.name;
    if (!name) continue;
    let input = {};
    try {
      input = JSON.parse(call?.function?.arguments ?? "{}");
    } catch {
      input = {};
    }
    progress.report(new vscode16.LanguageModelToolCallPart(call.id ?? `tool-${Date.now()}`, name, input));
  }
}

async function emitChatCompletionStream(response, progress, token, timing) {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("text/event-stream")) {
    const raw = await response.text();
    let payload;
    try {
      payload = raw ? JSON.parse(raw) : {};
    } catch {
      throw new Error(`Chat Completions endpoint returned non-JSON (${response.status}). Check the API Base URL and protocol in provider settings; the response body was not displayed.`);
    }
    if (payload?.error) throw new Error(String(payload.error?.message ?? payload.error));
    emitChatCompletionMessage(payload?.choices?.[0]?.message, progress);
    // AllDe p29: 返回截断原因
    return payload?.choices?.[0]?.finish_reason === "length" ? "length" : void 0;
  }
  if (!response.body) throw new Error("Chat Completions endpoint returned an empty stream.");
  const reader = response.body.getReader();
  const cancellation = token.onCancellationRequested(() => {
    void reader.cancel();
  });
  const decoder = new TextDecoder();
  let buffer = "";
  const toolCalls = /* @__PURE__ */ new Map();
  const ocThink = ocCreateThinkSplitter(progress);
  let ocFinishReason; // AllDe p29: 记录 finish_reason
  let ocDataEvents = 0;
  const processEvent = (event) => {
    const data = event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n").trim();
    if (!data) return false;
    ocDataEvents += 1;
    if (data === "[DONE]") { ocThink.flush(); return true; }
    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      throw new Error(`Chat Completions stream returned invalid JSON: ${data.slice(0, 1e3)}`);
    }
    if (payload?.error) throw new Error(String(payload.error?.message ?? payload.error));
    for (const choice of Array.isArray(payload?.choices) ? payload.choices : []) {
      const delta = choice?.delta ?? choice?.message;
      if (!delta) continue;
      const reasoningText = ocReasoningDeltaText(delta);
      if (reasoningText) progress.report(new vscode16.LanguageModelThinkingPart(reasoningText));
      if (typeof delta.content === "string" && delta.content) {
        ocThink.push(delta.content);
      }
      for (const part of [...Array.isArray(delta.content) ? delta.content : [], ...Array.isArray(delta.images) ? delta.images : []]) { const t = ocLmMediaText(part); if (t) ocThink.push(t); } // media-out-20261213
      if (choice?.finish_reason) {
        ocThink.flush();
        ocFinishReason = choice.finish_reason;
      }
      for (const [fallbackIndex, call] of (Array.isArray(delta.tool_calls) ? delta.tool_calls : []).entries()) {
        const index = Number.isInteger(call?.index) ? call.index : fallbackIndex;
        const current = toolCalls.get(index) ?? { arguments: "" };
        if (typeof call?.id === "string" && call.id) current.id = call.id;
        if (typeof call?.function?.name === "string" && call.function.name) current.name = call.function.name;
        if (typeof call?.function?.arguments === "string") current.arguments += call.function.arguments;
        toolCalls.set(index, current);
      }
    }
    return false;
  };
  try {
    let done = false;
    let ocGotData = false;
    let ocGraceUntil = 0;
    let ocGraceExpired = false;
    while (!done) {
      if (token.isCancellationRequested) {
        await reader.cancel();
        throw new vscode16.CancellationError();
      }
      let chunk;
      if (ocFinishReason) {
        const left = ocGraceUntil - Date.now();
        chunk = left > 0 ? await ocReadWithin(reader, left) : OC_STREAM_TIMED_OUT;
        if (chunk === OC_STREAM_TIMED_OUT) {
          ocGraceExpired = true;
          await reader.cancel().catch(() => void 0);
          break;
        }
      } else {
        const waitMs = ocStreamWaitMs(timing, ocGotData);
        chunk = await ocReadWithin(reader, waitMs);
        if (chunk === OC_STREAM_TIMED_OUT) {
          await reader.cancel().catch(() => void 0);
          if (token.isCancellationRequested) throw new vscode16.CancellationError();
          throw ocStreamIdleError(waitMs, "Chat Completions \u6D41", ocGotData);
        }
      }
      if (chunk.done) break;
      ocGotData = true;
      const ocSeen = ocDataEvents;
      buffer += decoder.decode(chunk.value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? "";
      for (const event of events) {
        if (processEvent(event)) {
          done = true;
          break;
        }
      }
      if (ocFinishReason && ocDataEvents !== ocSeen) ocGraceUntil = Date.now() + OC_STREAM_FINISH_GRACE_MS;
    }
    if (token.isCancellationRequested) throw new vscode16.CancellationError();
    if (ocGraceExpired) ocThink.flush();
    else {
      buffer += decoder.decode();
      if (buffer.trim()) processEvent(buffer);
    }
  } finally {
    cancellation.dispose();
    reader.releaseLock();
  }
  for (const [index, call] of [...toolCalls.entries()].sort((a, b) => a[0] - b[0])) {
    if (!call.name) continue;
    let input = {};
    try {
      input = JSON.parse(call.arguments || "{}");
    } catch {
      input = {};
    }
    progress.report(new vscode16.LanguageModelToolCallPart(call.id ?? `tool-${Date.now()}-${index}`, call.name, input));
  }
  return ocFinishReason === "length" ? "length" : void 0; // AllDe p29
}

function textFromPart(part) {
  if (!part) return void 0;
  if (typeof part === "string") return part;
  if (typeof part.value === "string") return part.value;
  if (part.value && typeof part.value.value === "string") return part.value.value;
  return void 0;
}

function thinkingTextFromPart(part) {
  if (!(part instanceof vscode16.LanguageModelThinkingPart)) return void 0;
  if (typeof part.value === "string") return part.value;
  return Array.isArray(part.value) ? part.value.filter((value) => typeof value === "string").join("") : void 0;
}

function estimatedTokens(value) {
  const text2 = typeof value === "string" ? value : JSON.stringify(value ?? "");
  let estimate = 0;
  for (const character of text2) estimate += (character.codePointAt(0) ?? 0) <= 127 ? 0.25 : 1;
  return Math.max(1, Math.ceil(estimate));
}

function imageFromPart(part) {
  if (!part || typeof part.mimeType !== "string" || !part.mimeType.startsWith("image/") || !part.data) return void 0;
  const bytes = part.data instanceof Uint8Array ? part.data : new Uint8Array(part.data);
  if (bytes.byteLength === 0) return void 0;
  return {
    type: "image_url",
    image_url: { url: `data:${part.mimeType};base64,${Buffer.from(bytes).toString("base64")}` }
  };
}

function responsesImageFromPart(part) {
  const image = imageFromPart(part);
  return image ? { type: "input_image", image_url: image.image_url.url } : void 0;
}

function toOpenAIMessages(messages2, options) {
  const result = [];
  for (const message2 of messages2) {
    const isAssistant = message2.role === vscode16.LanguageModelChatMessageRole.Assistant;
    const texts = [];
    const userContent = [];
    const toolCalls = [];
    const toolResults = [];
    const reasoningTexts = [];
    for (const part of message2.content ?? []) {
      if (part instanceof vscode16.LanguageModelToolCallPart || part && typeof part.callId === "string" && typeof part.name === "string" && part.input !== void 0) {
        toolCalls.push({
          id: part.callId,
          type: "function",
          function: { name: part.name, arguments: JSON.stringify(part.input ?? {}) }
        });
        continue;
      }
      if (part instanceof vscode16.LanguageModelToolResultPart || part && typeof part.callId === "string" && Array.isArray(part.content)) {
        const content = (part.content ?? []).map((value) => textFromPart(value) ?? JSON.stringify(value)).join("\n");
        toolResults.push({ role: "tool", tool_call_id: part.callId, content });
        continue;
      }
      const thinkingText = thinkingTextFromPart(part);
      if (thinkingText !== void 0 && isAssistant) {
        if (options.preserveReasoningContent) reasoningTexts.push(thinkingText);
        else if (thinkingText) texts.push(thinkingText);
        continue;
      }
      const image = imageFromPart(part);
      if (image) {
        userContent.push(image);
        continue;
      }
      const text2 = textFromPart(part);
      if (text2) {
        texts.push(text2);
        userContent.push({ type: "text", text: text2 });
      }
    }
    if (isAssistant) {
      result.push({
        role: "assistant",
        content: texts.join("\n") || (options.preserveReasoningContent && toolCalls.length ? "" : null),
        ...options.preserveReasoningContent && (reasoningTexts.length || toolCalls.length) ? { reasoning_content: reasoningTexts.join("") } : {},
        ...toolCalls.length ? { tool_calls: toolCalls } : {}
      });
    } else {
      if (userContent.length) {
        const hasImage = userContent.some((part) => part.type === "image_url");
        result.push({ role: "user", content: hasImage ? userContent : texts.join("\n") });
      }
      result.push(...toolResults);
    }
  }
  return result;
}

function anthropicSourceFromImageUrl(url2) {
  const trimmed = url2.trim();
  const dataUrl = /^data:([^;,]+);base64,(.*)$/s.exec(trimmed);
  if (dataUrl) return { type: "base64", media_type: dataUrl[1], data: dataUrl[2] };
  if (/^https?:\/\//i.test(trimmed)) return { type: "url", url: trimmed };
  return void 0;
}

function toAnthropicChatMessages(messages2) {
  const output2 = [];
  const pushUserBlocks = (blocks) => {
    if (!blocks.length) return;
    const previous = output2[output2.length - 1];
    if (previous && previous.role === "user") {
      previous.content = [...previous.content, ...blocks];
      return;
    }
    output2.push({ role: "user", content: blocks });
  };
  for (const message2 of messages2) {
    const isAssistant = message2.role === vscode16.LanguageModelChatMessageRole.Assistant;
    const blocks = [];
    const toolResults = [];
    for (const part of message2.content ?? []) {
      if (part instanceof vscode16.LanguageModelToolCallPart || part && typeof part.callId === "string" && typeof part.name === "string" && part.input !== void 0) {
        blocks.push({ type: "tool_use", id: part.callId, name: part.name, input: part.input ?? {} });
        continue;
      }
      if (part instanceof vscode16.LanguageModelToolResultPart || part && typeof part.callId === "string" && Array.isArray(part.content)) {
        const content = (part.content ?? []).map((value) => textFromPart(value) ?? JSON.stringify(value)).join("\n");
        toolResults.push({ type: "tool_result", tool_use_id: part.callId, content });
        continue;
      }
      const image = imageFromPart(part);
      if (image) {
        const source = anthropicSourceFromImageUrl(image.image_url?.url ?? "");
        if (source) blocks.push({ type: "image", source });
        continue;
      }
      const text2 = textFromPart(part);
      if (text2) blocks.push({ type: "text", text: text2 });
    }
    if (isAssistant) {
      if (blocks.length) output2.push({ role: "assistant", content: blocks });
      continue;
    }
    if (toolResults.length) {
      pushUserBlocks(toolResults);
      pushUserBlocks(blocks);
      continue;
    }
    pushUserBlocks(blocks);
  }
  return { messages: output2 };
}

function toResponsesInput(messages2) {
  const result = [];
  for (const message2 of messages2) {
    const isAssistant = message2.role === vscode16.LanguageModelChatMessageRole.Assistant;
    const content = [];
    const toolCalls = [];
    const toolResults = [];
    for (const part of message2.content ?? []) {
      if (part instanceof vscode16.LanguageModelToolCallPart || part && typeof part.callId === "string" && typeof part.name === "string" && part.input !== void 0) {
        toolCalls.push({
          type: "function_call",
          call_id: part.callId,
          name: part.name,
          arguments: JSON.stringify(part.input ?? {})
        });
        continue;
      }
      if (part instanceof vscode16.LanguageModelToolResultPart || part && typeof part.callId === "string" && Array.isArray(part.content)) {
        const output2 = (part.content ?? []).map((value) => textFromPart(value) ?? JSON.stringify(value)).join("\n");
        toolResults.push({ type: "function_call_output", call_id: part.callId, output: output2 });
        continue;
      }
      const image = responsesImageFromPart(part);
      if (image) {
        if (!isAssistant) content.push(image);
        continue;
      }
      const text2 = textFromPart(part);
      if (text2) content.push({ type: isAssistant ? "output_text" : "input_text", text: text2 });
    }
    if (content.length) {
      result.push({ role: isAssistant ? "assistant" : "user", content });
    }
    result.push(...toolCalls, ...toolResults);
  }
  return result;
}

function toCodexResponsesInput(messages2) {
  return toResponsesInput(messages2).map((message2) => {
    if (message2.type === "function_call" || message2.type === "function_call_output") return message2;
    const content = typeof message2.content === "string" ? [{ type: message2.role === "assistant" ? "output_text" : "input_text", text: message2.content }] : Array.isArray(message2.content) ? message2.content : [];
    return { type: "message", role: message2.role, content };
  });
}

function codexReasoningEffort(effort) {
  if (effort === "ultra") throw new Error("Codex does not support Ultra reasoning; choose a supported effort or Account Default.");
  if (!effort || effort === "none") return void 0;
  return effort;
}

function extractResponsesOutputText(response) {
  const texts = [];
  for (const item of Array.isArray(response?.output) ? response.output : []) {
    if (item?.type !== "message") continue;
    for (const content of Array.isArray(item.content) ? item.content : []) {
      if (content?.type === "output_text" && typeof content.text === "string") texts.push(content.text);
      if (content?.type === "refusal" && typeof content.refusal === "string") texts.push(content.refusal);
    }
  }
  return texts.join("");
}

// collab-stream: 非流式 Responses 结果（端点不支持 stream 时返回 JSON）按顺序交给 progress
function ocEmitResponsesPayload(payload, progress) {
  if (payload?.status === "failed") {
    throw new Error(payload?.error?.message ?? "AllDe Responses API request failed.");
  }
  if (payload?.status === "incomplete" && /max_output_tokens|max_tokens/.test(String(payload?.incomplete_details?.reason ?? ""))) ocMarkTruncated(progress, "max_output_tokens");
  let emittedText = false;
  for (const item of Array.isArray(payload?.output) ? payload.output : []) {
    if (item?.type === "reasoning") {
      const summaries = (Array.isArray(item.summary) ? item.summary : []).map((entry) => typeof entry?.text === "string" ? entry.text : "").filter(Boolean);
      if (summaries.length) {
        progress.report(new vscode16.LanguageModelThinkingPart(summaries, item.id, {
          context: payload?.reasoning?.context,
          mode: payload?.reasoning?.mode
        }));
      }
      continue;
    }
    if (item?.type === "message") {
      for (const content of Array.isArray(item.content) ? item.content : []) {
        const text2 = content?.type === "output_text" && typeof content.text === "string" ? content.text : content?.type === "refusal" && typeof content.refusal === "string" ? content.refusal : void 0;
        if (text2) {
          emittedText = true;
          progress.report(new vscode16.LanguageModelTextPart(text2));
        }
      }
      continue;
    }
    if (item?.type === "function_call" && typeof item.name === "string") {
      let input = {};
      try {
        input = JSON.parse(typeof item.arguments === "string" ? item.arguments : "{}");
      } catch {
        input = {};
      }
      progress.report(new vscode16.LanguageModelToolCallPart(item.call_id ?? item.id ?? `tool-${Date.now()}`, item.name, input));
    }
  }
  if (!emittedText && typeof payload?.output_text === "string" && payload.output_text) {
    progress.report(new vscode16.LanguageModelTextPart(payload.output_text));
  }
  return payload?.status === "incomplete" && /max_output_tokens|max_tokens/.test(String(payload?.incomplete_details?.reason ?? "")) ? "max_output_tokens" : void 0;
}

async function emitResponsesStream(response, progress, token, timing) {
  const ocContentType = response.headers?.get?.("content-type")?.toLowerCase() ?? "";
  if (ocContentType && !ocContentType.includes("text/event-stream")) {
    // collab-stream: 端点忽略了 stream:true，直接返回了完整 JSON
    const raw = await response.text();
    let payload;
    try {
      payload = raw ? JSON.parse(raw) : {};
    } catch {
      throw new Error(`Responses endpoint returned non-JSON (${response.status}). Check the API Base URL and protocol in provider settings; the response body was not displayed.`);
    }
    if (payload?.error) throw new Error(String(payload.error?.message ?? payload.error));
    return ocEmitResponsesPayload(payload?.response ?? payload, progress);
  }
  if (!response.body) throw new Error("Codex Responses endpoint returned an empty stream.");
  const reader = response.body.getReader();
  const cancellation = token.onCancellationRequested(() => {
    void reader.cancel();
  });
  const decoder = new TextDecoder();
  let buffer = "";
  let emittedText = false;
  let ocReasoningStreamed = false;
  let completed = false;
  let ocTruncated = false; // AllDe p29
  const callArguments = /* @__PURE__ */ new Map();
  const emittedCalls = /* @__PURE__ */ new Set();
  const emitCall = (key) => {
    const call = callArguments.get(key);
    if (!call || !call.name || emittedCalls.has(key)) return;
    emittedCalls.add(key);
    let input = {};
    try {
      input = JSON.parse(call.arguments || "{}");
    } catch {
      input = {};
    }
    progress.report(new vscode16.LanguageModelToolCallPart(call.callId ?? key, call.name, input));
  };
  const handleEvent = (payload) => {
    const type = typeof payload?.type === "string" ? payload.type : "";
    switch (type) {
      case "response.output_text.delta": {
        if (typeof payload.delta === "string" && payload.delta) {
          emittedText = true;
          progress.report(new vscode16.LanguageModelTextPart(payload.delta));
        }
        break;
      }
      case "response.reasoning_summary_text.delta":
      case "response.reasoning_text.delta": {
        if (typeof payload.delta === "string" && payload.delta) {
          ocReasoningStreamed = true;
          progress.report(new vscode16.LanguageModelThinkingPart(payload.delta));
        }
        break;
      }
      case "response.refusal.delta": {
        if (typeof payload.delta === "string" && payload.delta) {
          emittedText = true;
          progress.report(new vscode16.LanguageModelTextPart(payload.delta));
        }
        break;
      }
      case "response.function_call_arguments.delta": {
        const key = typeof payload.item_id === "string" ? payload.item_id : `fc-${payload.output_index ?? 0}`;
        const current = callArguments.get(key) ?? { arguments: "" };
        if (typeof payload.delta === "string") current.arguments += payload.delta;
        callArguments.set(key, current);
        break;
      }
      case "response.output_item.done": {
        const item = payload?.item;
        if (item?.type === "image_generation_call" && typeof item.result === "string" && item.result) { const t = ocLmMediaText({ b64_json: item.result }); if (t) progress.report(new vscode16.LanguageModelTextPart(t)); } // media-out-20261213
        // collab-stream: 只在结束时给出思考摘要（没有增量）的端点，也把思考交出来
        if (item?.type === "reasoning" && !ocReasoningStreamed) {
          const summaries = (Array.isArray(item.summary) ? item.summary : []).map((entry) => typeof entry?.text === "string" ? entry.text : "").filter(Boolean);
          if (summaries.length) progress.report(new vscode16.LanguageModelThinkingPart(summaries.join("\n")));
        }
        if (item?.type === "function_call" && typeof item.name === "string") {
          const key = typeof item.id === "string" ? item.id : typeof item.call_id === "string" ? item.call_id : `fc-${callArguments.size}`;
          const current = callArguments.get(key) ?? { arguments: "" };
          current.name = item.name;
          current.callId = typeof item.call_id === "string" ? item.call_id : current.callId;
          if (typeof item.arguments === "string") current.arguments = item.arguments;
          callArguments.set(key, current);
        }
        break;
      }
      case "response.completed": {
        if (payload?.response?.status && payload.response.status !== "completed") {
          throw new Error(`Codex Responses ended with status ${payload.response.status}.`);
        }
        completed = true;
        if (!emittedText) {
          const snapshotText = extractResponsesOutputText(payload?.response ?? payload);
          if (snapshotText) {
            emittedText = true;
            progress.report(new vscode16.LanguageModelTextPart(snapshotText));
          }
        }
        break;
      }
      case "response.failed": {
        throw new Error(String(payload?.response?.error?.message ?? "Codex Responses request failed."));
      }
      case "response.incomplete": {
        const reason = payload?.response?.incomplete_details?.reason;
        // AllDe p29: 达到输出上限不再报错，保留已输出内容并交给续写
        if (reason === "max_output_tokens" || reason === "max_tokens") {
          completed = true;
          ocTruncated = true;
          if (!emittedText) {
            const snapshotText = extractResponsesOutputText(payload?.response ?? payload);
            if (snapshotText) {
              emittedText = true;
              progress.report(new vscode16.LanguageModelTextPart(snapshotText));
            }
          }
          break;
        }
        throw new Error(`Codex Responses request incomplete${typeof reason === "string" ? `: ${reason}` : "."}`);
      }
      case "error": {
        throw new Error(String(payload?.message ?? payload?.error?.message ?? "Codex Responses stream error."));
      }
    }
  };
  const processEvent = (event) => {
    const data = event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n").trim();
    if (!data || data === "[DONE]") return;
    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      throw new Error(`Codex Responses stream returned invalid JSON: ${data.slice(0, 1e3)}`);
    }
    handleEvent(payload);
  };
  try {
    let ocGotData = false;
    let ocGraceUntil = 0;
    let ocGraceExpired = false;
    while (true) {
      if (token.isCancellationRequested) {
        await reader.cancel();
        throw new vscode16.CancellationError();
      }
      // reply-stuck: response.completed 之后不再等连接关闭（宽限内仍收尾随数据）；正文阶段按首个数据 / 空闲超时报错
      let chunk;
      if (completed) {
        const left = ocGraceUntil - Date.now();
        chunk = left > 0 ? await ocReadWithin(reader, left) : OC_STREAM_TIMED_OUT;
        if (chunk === OC_STREAM_TIMED_OUT) {
          ocGraceExpired = true;
          await reader.cancel().catch(() => void 0);
          break;
        }
      } else {
        const waitMs = ocStreamWaitMs(timing, ocGotData);
        chunk = await ocReadWithin(reader, waitMs);
        if (chunk === OC_STREAM_TIMED_OUT) {
          await reader.cancel().catch(() => void 0);
          if (token.isCancellationRequested) throw new vscode16.CancellationError();
          throw ocStreamIdleError(waitMs, "Responses \u6D41", ocGotData);
        }
      }
      if (chunk.done) break;
      ocGotData = true;
      buffer += decoder.decode(chunk.value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? "";
      const ocWasCompleted = completed;
      let ocData = false;
      for (const event of events) {
        if (/(^|\n)data:/.test(event)) ocData = true;
        processEvent(event);
      }
      if (completed && (ocData || !ocWasCompleted)) ocGraceUntil = Date.now() + OC_STREAM_FINISH_GRACE_MS;
    }
    if (token.isCancellationRequested) throw new vscode16.CancellationError();
    if (!ocGraceExpired) {
      buffer += decoder.decode();
      if (buffer.trim()) processEvent(buffer);
    }
  } finally {
    cancellation.dispose();
    reader.releaseLock();
  }
  if (!completed) throw new Error("Codex Responses stream closed before response.completed.");
  for (const [key, call] of callArguments) emitCall(key);
  return ocTruncated ? "max_output_tokens" : void 0; // AllDe p29
}

// collab-stream: Anthropic Messages 流式（stream:true）。思考 thinking_delta、正文 text_delta、工具参数 input_json_delta
// 逐段交给 progress；message_stop 之后同样只再等 OC_STREAM_FINISH_GRACE_MS；首个数据 / 空闲超时同 Chat Completions。
// 端点忽略 stream 返回完整 JSON 时按原来的整块方式交出。
function ocEmitAnthropicPayload(payload, progress) {
  if (payload?.type === "error" || payload?.error) {
    throw new Error(String(payload?.error?.message ?? "AllDe Anthropic Messages request failed."));
  }
  if (payload?.stop_reason === "max_tokens") ocMarkTruncated(progress, "max_tokens");
  for (const block of Array.isArray(payload?.content) ? payload.content : []) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "thinking" && typeof block.thinking === "string" && block.thinking) {
      progress.report(new vscode16.LanguageModelThinkingPart(block.thinking, block.id));
      continue;
    }
    if (block.type === "text" && typeof block.text === "string" && block.text) {
      progress.report(new vscode16.LanguageModelTextPart(block.text));
      continue;
    }
    if (block.type === "tool_use" && typeof block.name === "string") {
      progress.report(new vscode16.LanguageModelToolCallPart(
        typeof block.id === "string" && block.id ? block.id : `tool-${Date.now()}`,
        block.name,
        block.input && typeof block.input === "object" ? block.input : {}
      ));
    }
  }
  return payload?.stop_reason === "max_tokens" ? "max_tokens" : void 0;
}

async function emitAnthropicMessagesStream(response, progress, token, timing) {
  const contentType = response.headers?.get?.("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("text/event-stream")) {
    const raw = await response.text();
    let payload;
    try {
      payload = raw ? JSON.parse(raw) : {};
    } catch {
      throw new Error(`Anthropic Messages endpoint returned non-JSON (${response.status}). Check the API Base URL and protocol in provider settings; the response body was not displayed.`);
    }
    return ocEmitAnthropicPayload(payload, progress);
  }
  if (!response.body) throw new Error("Anthropic Messages endpoint returned an empty stream.");
  const reader = response.body.getReader();
  const cancellation = token.onCancellationRequested(() => {
    void reader.cancel();
  });
  const decoder = new TextDecoder();
  let buffer = "";
  const blocks = /* @__PURE__ */ new Map();
  let stopReason;
  let stopped = false;
  const ocThink = ocCreateThinkSplitter(progress);
  const handle = (payload) => {
    const type = typeof payload?.type === "string" ? payload.type : "";
    switch (type) {
      case "content_block_start": {
        const block = payload.content_block ?? {};
        const index = Number.isInteger(payload.index) ? payload.index : blocks.size;
        blocks.set(index, { type: block.type, id: block.id, name: block.name, json: "", input: block.input });
        if (block.type === "thinking" && typeof block.thinking === "string" && block.thinking) progress.report(new vscode16.LanguageModelThinkingPart(block.thinking));
        if (block.type === "text" && typeof block.text === "string" && block.text) ocThink.push(block.text);
        break;
      }
      case "content_block_delta": {
        const delta = payload.delta ?? {};
        const current = blocks.get(payload.index);
        if (delta.type === "text_delta" && typeof delta.text === "string" && delta.text) ocThink.push(delta.text);
        else if (delta.type === "thinking_delta" && typeof delta.thinking === "string" && delta.thinking) progress.report(new vscode16.LanguageModelThinkingPart(delta.thinking));
        else if (delta.type === "input_json_delta" && current && typeof delta.partial_json === "string") current.json += delta.partial_json;
        break;
      }
      case "content_block_stop": {
        const current = blocks.get(payload.index);
        if (current?.type === "text") ocThink.flush();
        if (current?.type === "tool_use" && typeof current.name === "string" && !current.emitted) {
          current.emitted = true;
          let input = current.input && typeof current.input === "object" ? current.input : {};
          if (current.json) {
            try {
              input = JSON.parse(current.json);
            } catch {
              input = {};
            }
          }
          progress.report(new vscode16.LanguageModelToolCallPart(typeof current.id === "string" && current.id ? current.id : `tool-${Date.now()}-${payload.index}`, current.name, input));
        }
        break;
      }
      case "message_delta": {
        if (payload.delta?.stop_reason) stopReason = payload.delta.stop_reason;
        break;
      }
      case "message_stop": {
        stopped = true;
        break;
      }
      case "error": {
        throw new Error(String(payload?.error?.message ?? payload?.message ?? "Anthropic Messages stream error."));
      }
    }
  };
  const processEvent = (event) => {
    const data = event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n").trim();
    if (!data || data === "[DONE]") return false;
    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      throw new Error(`Anthropic Messages stream returned invalid JSON: ${data.slice(0, 1e3)}`);
    }
    handle(payload);
    return true;
  };
  try {
    let ocGotData = false;
    let ocGraceUntil = 0;
    while (true) {
      if (token.isCancellationRequested) {
        await reader.cancel();
        throw new vscode16.CancellationError();
      }
      let chunk;
      if (stopped) {
        const left = ocGraceUntil - Date.now();
        chunk = left > 0 ? await ocReadWithin(reader, left) : OC_STREAM_TIMED_OUT;
        if (chunk === OC_STREAM_TIMED_OUT) {
          await reader.cancel().catch(() => void 0);
          break;
        }
      } else {
        const waitMs = ocStreamWaitMs(timing, ocGotData);
        chunk = await ocReadWithin(reader, waitMs);
        if (chunk === OC_STREAM_TIMED_OUT) {
          await reader.cancel().catch(() => void 0);
          if (token.isCancellationRequested) throw new vscode16.CancellationError();
          throw ocStreamIdleError(waitMs, "Anthropic Messages \u6D41", ocGotData);
        }
      }
      if (chunk.done) break;
      ocGotData = true;
      const wasStopped = stopped;
      let sawData = false;
      buffer += decoder.decode(chunk.value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? "";
      for (const event of events) {
        if (processEvent(event)) sawData = true;
      }
      if (stopped && (sawData || !wasStopped)) ocGraceUntil = Date.now() + OC_STREAM_FINISH_GRACE_MS;
    }
    if (token.isCancellationRequested) throw new vscode16.CancellationError();
    buffer += decoder.decode();
    if (buffer.trim()) processEvent(buffer);
  } finally {
    cancellation.dispose();
    reader.releaseLock();
  }
  ocThink.flush();
  for (const [index, current] of blocks) {
    if (current?.type !== "tool_use" || current.emitted || typeof current.name !== "string") continue;
    current.emitted = true;
    let input = current.input && typeof current.input === "object" ? current.input : {};
    if (current.json) {
      try {
        input = JSON.parse(current.json);
      } catch {
        input = {};
      }
    }
    progress.report(new vscode16.LanguageModelToolCallPart(typeof current.id === "string" && current.id ? current.id : `tool-${Date.now()}-${index}`, current.name, input));
  }
  if (stopReason === "max_tokens") ocMarkTruncated(progress, "max_tokens");
  return stopReason === "max_tokens" ? "max_tokens" : void 0;
}

// AllDe context-compaction-dsh PART A: 输出上限与压缩预留 O 与 dsh 一致（Codex 不走这里）。
// 输出上限：用户填写 > /models 发现（官方 DeepSeek 取 min(256000, 发现值)）> dsh 目录（端点 + 模型 id）> 32768；官方 DeepSeek 未发现时 256000。
// 预留 O：用户填写或发现的值；官方 DeepSeek 默认 256000；其他 0（dsh 通用适配器只在配置了 maxTokens 时报告默认输出）。
function ocDshOutputFields(base, rawModelId, discovered) {
  if (base.maxOutputTokensExplicit === true && base.maxOutputTokens !== void 0) return { maxOutputTokens: base.maxOutputTokens, maxOutputTokensExplicit: true, outputReserveTokens: base.maxOutputTokens };
  if (discovered !== void 0) {
    const value = base.deepSeek ? Math.min(DEEPSEEK_MAX_OUTPUT_TOKENS, discovered) : discovered;
    return { maxOutputTokens: value, maxOutputTokensExplicit: true, outputReserveTokens: value, modelMaxOutputTokens: value };
  }
  if (base.deepSeek) return { maxOutputTokens: DEEPSEEK_MAX_OUTPUT_TOKENS, maxOutputTokensExplicit: false, outputReserveTokens: DEEPSEEK_MAX_OUTPUT_TOKENS, modelMaxOutputTokens: DEEPSEEK_MAX_OUTPUT_TOKENS };
  const catalog = dshCatalogMaxOutputTokens(rawModelId, base.baseUrl);
  return { maxOutputTokens: catalog ?? DEFAULT_API_MAX_OUTPUT_TOKENS, maxOutputTokensExplicit: false, outputReserveTokens: 0, modelMaxOutputTokens: catalog };
}
// unlimit-2: the output field is only sent when the user set maxOutputTokens (provider settings, per-model
// settings or the provider window). Official DeepSeek keeps sending its model maximum (bounded by the window),
// because its server default is much smaller than the model limit.
function ocUserMaxOutputTokens(config2) {
  return config2.maxOutputTokensUserSet === true ? config2.maxOutputTokens : void 0;
}
// unlimit-2: Anthropic requires max_tokens. User value > model's own limit (discovered / catalog) > 128000.
function ocAnthropicMaxOutputTokens(config2) {
  return ocUserMaxOutputTokens(config2) ?? config2.modelMaxOutputTokens ?? ANTHROPIC_UNKNOWN_MODEL_MAX_OUTPUT_TOKENS;
}
// unlimit-2: when the endpoint rejects max_tokens with the real limit in the message, retry once with that limit.
function ocAnthropicLimitFromError(error2, sent) {
  const text2 = String(error2?.message ?? error2 ?? "");
  if (!/max_tokens|output tokens|context/i.test(text2)) return void 0;
  let m = /max_tokens[`'"]?\s*:?\s*(\d+)\s*>\s*(\d+)/i.exec(text2);
  if (m && Number(m[2]) < sent) return Number(m[2]);
  m = /(\d+)\s*\+\s*(\d+)\s*>\s*(\d+)/.exec(text2);
  if (m) {
    const allowed = Number(m[3]) - Number(m[1]);
    if (allowed >= 1 && allowed < sent) return allowed;
  }
  return void 0;
}
// AllDe context-compaction-dsh PART A: 与 dsh pi-ai 一致，请求的输出上限不超过「窗口 − 输入估算 − 4096」；Codex、官方 DeepSeek（已有自己的预留逻辑）不变。
// 估算偏粗（图片会被高估），所以下限取 min(上限, 4096)，避免把输出压到个位数。
function ocDshOutputCap(config2, maxTokens, payload) {
  if (maxTokens === void 0 || config2.codex || config2.deepSeek || !(config2.contextWindow > 0)) return maxTokens;
  return Math.min(maxTokens, Math.max(Math.min(maxTokens, 4096), config2.contextWindow - estimatedTokens(payload) - 4096));
}

// AllDe: 提供商窗口里逐个模型的设置。没打开「推理等级」的模型不发送任何推理/思考参数（与 DSH 一致；部分端点收到 reasoning_effort 会返回 400）
function ocApplyManagedModelMeta(config2, meta) {
  const m = meta && typeof meta === "object" ? meta : {};
  const next = { ...config2 };
  const hardCeiling = Number(m.official?.maxContextWindow) > 0 ? Math.floor(Number(m.official.maxContextWindow)) : Number(next.maxContextWindow) > 0 ? Math.floor(Number(next.maxContextWindow)) : void 0;
  if (hardCeiling) next.maxContextWindow = hardCeiling;
  if (Number(m.contextWindow) > 0) next.contextWindow = Math.floor(Number(m.contextWindow));
  if (hardCeiling && Number(next.contextWindow) > hardCeiling) {
    next.contextWindowClampedFrom = next.contextWindow;
    next.contextWindow = hardCeiling;
  }
  if (Number(m.maxTokens) > 0) {
    next.maxOutputTokens = Math.floor(Number(m.maxTokens));
    // AllDe context-compaction-dsh: 提供商窗口里填写/发现的输出上限，压缩时预留
    next.maxOutputTokensExplicit = true;
    next.maxOutputTokensUserSet = true;
    next.outputReserveTokens = next.maxOutputTokens;
  }
  if (m.image === false) next.imageInput = false;
  if (typeof m.official?.arenaKind === "string" && m.official.arenaKind) next.arenaKind = m.official.arenaKind;
  if (typeof m.official?.upstreamModel === "string" && m.official.upstreamModel) next.upstreamModel = m.official.upstreamModel;
  if (next.codex) return next;
  // AllDe model-tiers: 额外配置（Fast 等）——开关打开后在模型选择器里和思考强度一起显示
  const extraOptions = m.extras === true ? ocCleanExtraOptions(m.extraOptions, m.defaultExtra) : [];
  if (extraOptions.length) next.extraOptions = extraOptions;
  // AllDe model-params: 增加配置（时长 / 比例等），每项是一个请求参数：select = 下拉选一个，input = 自己输入
  // model-param-config-20261208: 参数配置（分组 + 配置项；旧格式自动转换）
  const ocParamGroups = ocNormalizeParamGroups(m).filter((g) => g.items.length);
  if (ocParamGroups.length) next.ocParamGroups = ocParamGroups;
  // AllDe model-tiers: 自定义推理档位（显示名 + API 参数值；参数值留空 = 关闭思考），可设默认档位
  let tiers = m.reasoning === true ? ocCleanTiers(m.tiers) : [];
  if (m.auto !== false && m.official?.reasoning === true && !tiers.some((t) => t.value && t.value !== "none")) {
    const inferred = [...tiers];
    if (!inferred.some((t) => !t.value || t.value === "none" || t.label.toLowerCase() === "off") && m.official.mandatory !== true) {
      inferred.unshift({ label: "off", value: m.official.off ? "none" : "" });
    }
    for (const e of ["low", "medium", "high"]) {
      if (!inferred.some((t) => t.label === e || t.value === e)) inferred.push({ label: e, value: e });
    }
    tiers = inferred;
  }
  if (tiers.length) {
    const wantDef = stringValue(m.defaultTier) || stringValue(m.official?.defaultTier);
    const def = (wantDef ? tiers.find((t) => t.label === wantDef || t.value === wantDef) : void 0) ?? tiers.find((t) => !t.value) ?? tiers[0];
    next.reasoningTiers = tiers;
    next.reasoningDefaultTier = def.label;
    next.reasoningEfforts = [...new Set(tiers.filter((t) => t.value).map((t) => t.value))];
    next.exactReasoningEfforts = true;
    next.thinking = def.value ? "enabled" : "disabled";
    next.reasoningEffort = def.value || void 0;
    return next;
  }
  if (next.deepSeek) return next;
  if (m.reasoning === true) {
    const efforts = Array.isArray(m.efforts) ? m.efforts.filter((e) => REASONING_EFFORTS.includes(e)) : [];
    if (efforts.length) {
      next.reasoningEfforts = efforts;
      next.exactReasoningEfforts = true;
      next.reasoningEffort = efforts.includes(m.defaultEffort) ? m.defaultEffort : efforts.includes(next.reasoningEffort) ? next.reasoningEffort : efforts[0];
    }
    next.thinking = "enabled";
    return next;
  }
  next.reasoningOff = true;
  next.thinking = "disabled";
  next.reasoningEffort = void 0;
  next.reasoningEfforts = [];
  return next;
}
var OC_TIER_PREFIX = "t:";
var OC_EXTRA_PREFIX = "x:";
var OC_EXTRA_KEY_PREFIX = "ocx:";
function ocCleanTiers(raw) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const t of Array.isArray(raw) ? raw : []) {
    if (!t || typeof t !== "object") continue;
    const label = String(t.label ?? "").trim().slice(0, 40);
    if (!label || seen.has(label)) continue;
    const v = String(t.value ?? "").trim();
    seen.add(label);
    out.push({ label, value: v.toLowerCase() === "off" ? "" : v.slice(0, 64) });
    if (out.length >= 16) break;
  }
  return out;
}
function ocParseExtraBody(body) {
  let v = body;
  if (typeof v === "string") {
    if (!v.trim()) return {};
    try { v = JSON.parse(v); } catch { return void 0; }
  }
  return v && typeof v === "object" && !Array.isArray(v) ? v : void 0;
}
function ocCleanExtraOptions(raw, legacyDefault) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const o of Array.isArray(raw) ? raw : []) {
    if (!o || typeof o !== "object") continue;
    const label = String(o.label ?? "").trim().slice(0, 40);
    const body = ocParseExtraBody(o.body);
    if (!label || seen.has(label) || !body || JSON.stringify(body).length > 8192) continue;
    seen.add(label);
    out.push({ label, body, on: o.on === true || (!!legacyDefault && legacyDefault === label) });
    if (out.length >= 8) break;
  }
  return out;
}
function ocTierSchema(config2) {
  const tiers = config2.reasoningTiers;
  return {
    type: "string",
    title: "Thinking Effort",
    group: "navigation",
    enum: tiers.map((t) => OC_TIER_PREFIX + t.label),
    enumItemLabels: tiers.map((t) => t.label),
    ocTierValues: tiers.map((t) => t.value), // model-param-config-20261208: 显示条件按档位参数值匹配
    enumDescriptions: tiers.map((t) => t.value ? `API 参数值：${t.value}` : "关闭思考（不发送推理参数）"),
    default: OC_TIER_PREFIX + (config2.reasoningDefaultTier ?? tiers[0].label)
  };
}
// AllDe model-params: 增加配置。key 是请求体字段（可写 a.b 嵌套），type 决定发出去时转成数字 / 布尔 / 字符串
var OC_PARAM_KEY_PREFIX = "ocp:";
function ocCleanParamOptions(raw) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const o of Array.isArray(raw) ? raw : []) {
    if (!o || typeof o !== "object") continue;
    const label = String(o.label ?? "").trim().slice(0, 40);
    const key = String(o.key ?? "").trim().slice(0, 80);
    if (!label || !key || seen.has(label) || !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) continue;
    const mode = o.mode === "input" ? "input" : "select";
    const type = ["number", "boolean"].includes(o.type) ? o.type : "string";
    const items = [], seenI = /* @__PURE__ */ new Set();
    for (const x of Array.isArray(o.options) ? o.options : String(o.options ?? "").split(/[,，\n]/)) {
      const it = x && typeof x === "object" ? { label: String(x.label ?? x.value ?? "").trim(), value: String(x.value ?? x.label ?? "").trim() } : { label: String(x ?? "").trim(), value: String(x ?? "").trim() };
      if (!it.label) it.label = it.value;
      if (!it.label || seenI.has(it.label) || items.length >= 40) continue;
      seenI.add(it.label); items.push({ label: it.label.slice(0, 40), value: it.value.slice(0, 200) });
    }
    const options = items;
    if (mode === "select" && !options.length) continue;
    let def = String(o.default ?? "").trim().slice(0, 200);
    if (mode === "select" && def && !options.some((x) => x.value === def)) def = "";
    const min = Number.isFinite(Number(o.min)) && o.min !== "" && o.min !== null && o.min !== void 0 ? Number(o.min) : void 0;
    const max = Number.isFinite(Number(o.max)) && o.max !== "" && o.max !== null && o.max !== void 0 ? Number(o.max) : void 0;
    seen.add(label);
    out.push({ label, key, mode, type, options, default: def, min, max });
    if (out.length >= 16) break;
  }
  return out;
}
function ocParamSchemaProps(config2) {
  // model-param-config-20261208
  if (!config2.ocParamGroups?.length || config2.codex) return {};
  return ocParamGroupSchemaProps(config2.ocParamGroups);
}
function ocParamValue(p, raw) {
  const v = String(raw ?? "").trim();
  if (!v) return void 0;
  if (p.type === "number") {
    let n = Number(v);
    if (!Number.isFinite(n)) return void 0;
    if (p.min !== void 0) n = Math.max(p.min, n);
    if (p.max !== void 0) n = Math.min(p.max, n);
    return n;
  }
  if (p.type === "boolean") return /^(true|1|on|yes|是|开)$/i.test(v);
  return v;
}
function ocApplyParamSelection(base, modelConfiguration, resolved) {
  // model-param-config-20261208: 按当前选择算出请求体 / 请求头 / URL 参数；必填没填、值不对时记下来，发送前报错
  // service_tier 在 PROTECTED_REQUEST_KEYS 里会被 safeExtraBody / ocWithModelExtras 过滤，需同步提到 serviceTier / ocExtraServiceTier
  const groups = base.ocParamGroups;
  if (!groups?.length || base.codex) return resolved;
  const r = ocResolveParamRequest(groups, modelConfiguration ?? {}, { reasoning: { label: resolved.reasoningTierLabel ?? stringValue(modelConfiguration?.reasoningEffort), value: resolved.reasoningEffort } });
  const paramBody = { ...r.body };
  let hasParamServiceTier = false;
  let paramServiceTier;
  if (Object.prototype.hasOwnProperty.call(paramBody, "service_tier")) {
    hasParamServiceTier = true;
    const rawTier = stringValue(paramBody.service_tier);
    paramServiceTier = rawTier && rawTier !== "default" ? rawTier : void 0;
    delete paramBody.service_tier;
  }
  return {
    ...resolved,
    ...Object.keys(paramBody).length ? { extraBody: ocDeepMerge(resolved.extraBody ?? {}, paramBody) } : {},
    ...hasParamServiceTier ? { serviceTier: paramServiceTier, ocExtraServiceTier: paramServiceTier } : {},
    ocParamBody: paramBody,
    ocParamHeaders: r.headers,
    ocParamQuery: r.query,
    ocParamMissing: r.missing,
    ocParamErrors: r.errors,
    ocParamLabel: r.labels.join(" \u00b7 ") || void 0
  };
}
// AllDe model-tiers: 每个额外配置是一个独立开关（模型选择器里渲染成滑块），可同时开多个
function ocExtraSchemaProps(config2) {
  const opts = config2.extraOptions;
  if (!opts?.length || config2.codex) return {};
  const props = {};
  for (const o of opts) props[OC_EXTRA_KEY_PREFIX + o.label] = {
    type: "string",
    title: o.label,
    group: "ocToggle",
    enum: ["on", "off"],
    description: `请求附加 ${JSON.stringify(o.body)}`,
    default: o.on ? "on" : "off"
  };
  return props;
}
function modelConfigurationSchema(config2) {
  const schema = config2.reasoningTiers?.length ? { properties: { reasoningEffort: ocTierSchema(config2) } } : ocModelConfigurationSchemaBase(config2);
  const extra = { ...ocExtraSchemaProps(config2), ...ocParamSchemaProps(config2) };
  return Object.keys(extra).length ? { ...schema, properties: { ...schema.properties ?? {}, ...extra } } : schema;
}
function ocApplyTierSelection(base, modelConfiguration, resolved) {
  const tiers = base.reasoningTiers;
  if (!tiers?.length) return resolved;
  const sel = stringValue(modelConfiguration?.reasoningEffort);
  let tier = sel ? tiers.find((t) => OC_TIER_PREFIX + t.label === sel) : void 0;
  if (!tier && sel) {
    const bare = sel.startsWith(OC_TIER_PREFIX) ? sel.slice(OC_TIER_PREFIX.length) : sel;
    const lower = bare.toLowerCase();
    tier = tiers.find((t) => t.label === bare || t.value === bare)
      ?? tiers.find((t) => t.label.toLowerCase() === lower || t.value.toLowerCase() === lower);
    if (!tier && (lower === "disabled" || lower === "off" || lower === "none")) {
      tier = tiers.find((t) => !t.value || t.value.toLowerCase() === "none" || t.label.toLowerCase() === "off");
      if (!tier && lower === "disabled") {
        return { ...resolved, thinking: "disabled", reasoningEffort: void 0, reasoningTierLabel: "off" };
      }
    }
  }
  tier ??= tiers.find((t) => t.label === base.reasoningDefaultTier) ?? tiers[0];
  return { ...resolved, thinking: tier.value ? "enabled" : "disabled", reasoningEffort: tier.value || void 0, reasoningTierLabel: tier.label };
}
function ocApplyExtraSelection(base, modelConfiguration, resolved) {
  const opts = base.extraOptions;
  if (!opts?.length) return resolved;
  const on = opts.filter((o) => (stringValue(modelConfiguration?.[OC_EXTRA_KEY_PREFIX + o.label]) || (o.on ? "on" : "off")) === "on");
  if (!on.length) return { ...resolved, ocExtraBody: void 0, ocExtraServiceTier: void 0, ocExtraLabel: void 0 };
  const full = Object.assign({}, ...on.map((o) => o.body));
  const body = { ...full };
  let tier;
  if (Object.prototype.hasOwnProperty.call(body, "service_tier")) {
    tier = stringValue(body.service_tier) || void 0;
    delete body.service_tier;
  }
  return {
    ...resolved,
    extraBody: { ...resolved.extraBody ?? {}, ...body },
    ...tier ? { serviceTier: tier } : {},
    ocExtraBody: full,
    ocExtraServiceTier: tier,
    ocExtraLabel: on.map((o) => o.label).join(" + ")
  };
}
function ocAnthropicThinkingBudget(effort) {
  if (/^\d+$/.test(String(effort))) return Number(effort);
  return ANTHROPIC_EFFORT_THINKING_BUDGETS[effort] ?? 8192;
}
function ocModelConfigurationSchemaBase(config2) {
  if (config2.reasoningOff) return { properties: {} };
  const reasoningOptions = config2.deepSeek || config2.codex || config2.exactReasoningEfforts ? [...config2.reasoningEfforts] : [.../* @__PURE__ */ new Set([...DEFAULT_REASONING_EFFORTS, ...config2.reasoningEfforts])];
  if (config2.deepSeek) {
    const defaultEffort = config2.thinking === "disabled" ? "disabled" : config2.reasoningEffort ?? DEEPSEEK_DEFAULT_REASONING_EFFORT;
    return {
      properties: {
        reasoningEffort: {
          type: "string",
          title: "Thinking Effort",
          group: "navigation",
          enum: ["disabled", ...reasoningOptions],
          enumItemLabels: ["Disabled", ...reasoningOptions.map(reasoningEffortLabel)],
          enumDescriptions: ["Disable thinking mode.", ...reasoningOptions.map(reasoningEffortDescription)],
          default: defaultEffort
        }
      }
    };
  }
  if (config2.codex) {
    const properties2 = {
      reasoningEffort: {
        type: "string",
        title: "Thinking Effort",
        group: "navigation",
        enum: ["inherit", ...reasoningOptions],
        enumItemLabels: ["Account Default", ...reasoningOptions.map(reasoningEffortLabel)],
        enumDescriptions: ["Use the default thinking effort for this Codex model.", ...reasoningOptions.map(reasoningEffortDescription)],
        default: "inherit"
      }
    };
    if (config2.serviceTiers?.length) {
      properties2.serviceTier = {
        type: "string",
        title: "Speed",
        group: "speed",
        enum: ["default", ...config2.serviceTiers.map((tier) => tier.id)],
        enumItemLabels: ["Standard", ...config2.serviceTiers.map((tier) => tier.name)],
        enumDescriptions: ["Use standard Codex processing.", ...config2.serviceTiers.map((tier) => tier.description ?? "Use the faster Codex service tier with increased usage.")],
        default: config2.serviceTier ?? "default"
      };
    }
    return {
      properties: properties2
    };
  }
  const genericReasoningValues = genericReasoningPickerValues(reasoningOptions);
  const properties = {
    reasoningEffort: {
      type: "string",
      title: "Thinking Effort",
      group: "navigation",
      enum: genericReasoningValues,
      enumItemLabels: ["Provider Default", "Enabled", "Disabled", ...reasoningOptions.map(reasoningEffortLabel)],
      enumDescriptions: [
        "Use the provider's configured thinking mode and effort.",
        "Enable thinking while keeping the provider's configured effort.",
        "Disable reasoning parameters for this request.",
        ...reasoningOptions.map(reasoningEffortDescription)
      ],
      default: "inherit"
    }
  };
  return { properties };
}

function inheritedEnum(value, allowed, fallback) {
  const normalized = stringValue(value);
  if (!normalized || normalized === "inherit") return fallback;
  return enumValue(normalized, allowed) ?? fallback;
}

function resolveRequestConfig(base, modelConfiguration) {
  let resolved;
  if (base.reasoningOff) {
    resolved = { ...ocResolveRequestConfigInner(base, modelConfiguration), thinking: "disabled", reasoningEffort: void 0, reasoningEfforts: [] };
  } else {
    resolved = ocApplyTierSelection(base, modelConfiguration, ocResolveRequestConfigInner(base, modelConfiguration));
  }
  return ocApplyParamSelection(base, modelConfiguration, ocApplyExtraSelection(base, modelConfiguration, resolved));
}
function ocResolveRequestConfigInner(base, modelConfiguration) {
  const allowedReasoningEfforts = base.codex ? codexReasoningEfforts(base.reasoningEfforts) : base.reasoningEfforts;
  const fallbackEffort = base.codex ? codexReasoningFallback(base.reasoningEffort, allowedReasoningEfforts) : base.reasoningEffort;
  if (!modelConfiguration) return base.codex ? { ...base, reasoningEffort: fallbackEffort, reasoningEfforts: [...allowedReasoningEfforts] } : base;
  const deepSeekSelection = base.deepSeek ? resolveDeepSeekThinkingEffort(modelConfiguration.reasoningEffort) : void 0;
  const genericSelection = !base.deepSeek && !base.codex ? resolveGenericReasoningOverride(modelConfiguration.reasoningEffort, allowedReasoningEfforts, base.reasoningEffort) : void 0;
  let resolvedThinking;
  let reasoningEffort;
  if (deepSeekSelection) {
    resolvedThinking = deepSeekSelection.thinking;
    reasoningEffort = deepSeekSelection.reasoningEffort;
  } else if (genericSelection) {
    resolvedThinking = genericSelection.thinking;
    reasoningEffort = genericSelection.reasoningEffort;
  } else {
    resolvedThinking = inheritedEnum(modelConfiguration.thinking, THINKING_MODES, base.thinking);
    reasoningEffort = inheritedEnum(modelConfiguration.reasoningEffort, allowedReasoningEfforts, fallbackEffort);
  }
  if (!base.deepSeek && resolvedThinking === "enabled" && !reasoningEffort) {
    reasoningEffort = "medium";
  }
  const allowedServiceTiers = base.codex && base.serviceTiers?.length ? ["default", ...base.serviceTiers.map((tier) => tier.id)] : ["auto", "default", "flex", "scale", "priority", "fast"];
  const rawConfigContextWindow = optionalInteger(modelConfiguration.contextSize ?? modelConfiguration.contextWindow, 1024, 1e7) ?? base.contextWindow;
  const maxContextCeiling = Number(base.maxContextWindow) >= 1024 ? Math.floor(Number(base.maxContextWindow)) : void 0;
  const effectiveContextWindow = maxContextCeiling && rawConfigContextWindow > maxContextCeiling ? maxContextCeiling : rawConfigContextWindow;
  return {
    ...base,
    thinking: resolvedThinking,
    contextWindow: effectiveContextWindow,
    ...(maxContextCeiling && rawConfigContextWindow > maxContextCeiling ? { contextWindowClampedFrom: rawConfigContextWindow } : {}),
    maxOutputTokens: optionalInteger(modelConfiguration.maxOutputTokens, 1, OC_NO_UPPER_LIMIT) ?? base.maxOutputTokens,
    maxOutputTokensExplicit: optionalInteger(modelConfiguration.maxOutputTokens, 1, OC_NO_UPPER_LIMIT) !== void 0 || base.maxOutputTokensExplicit === true,
    maxOutputTokensUserSet: optionalInteger(modelConfiguration.maxOutputTokens, 1, OC_NO_UPPER_LIMIT) !== void 0 || base.maxOutputTokensUserSet === true,
    // AllDe context-compaction-dsh PART A: 按模型填写的输出上限同时作为压缩预留 O
    outputReserveTokens: optionalInteger(modelConfiguration.maxOutputTokens, 1, OC_NO_UPPER_LIMIT) ?? base.outputReserveTokens,
    firstTokenTimeoutMs: optionalInteger(modelConfiguration.firstTokenTimeoutMs, 1e3, 18e5) ?? base.firstTokenTimeoutMs,
    idleTimeoutMs: optionalInteger(modelConfiguration.idleTimeoutMs, 1e3, 18e5) ?? base.idleTimeoutMs,
    totalTimeoutMs: optionalInteger(modelConfiguration.totalTimeoutMs, 1e3, 18e5) ?? base.totalTimeoutMs,
    reasoningEffort,
    reasoningEfforts: base.codex ? [...allowedReasoningEfforts] : reasoningEffortOptions(modelConfiguration.reasoningEfforts, reasoningEffort, allowedReasoningEfforts),
    reasoningSummary: inheritedEnum(modelConfiguration.reasoningSummary, ["auto", "concise", "detailed"], base.reasoningSummary),
    reasoningContext: inheritedEnum(modelConfiguration.reasoningContext, ["auto", "current_turn", "all_turns"], base.reasoningContext),
    reasoningMode: inheritedEnum(modelConfiguration.reasoningMode, ["standard", "pro"], base.reasoningMode),
    verbosity: inheritedEnum(modelConfiguration.verbosity, ["low", "medium", "high"], base.verbosity),
    temperature: optionalNumber(modelConfiguration.temperature, 0, 2) ?? base.temperature,
    topP: optionalNumber(modelConfiguration.topP, 0, 1) ?? base.topP,
    parallelToolCalls: optionalBoolean(modelConfiguration.parallelToolCalls) ?? base.parallelToolCalls,
    maxToolCalls: optionalInteger(modelConfiguration.maxToolCalls, 1, OC_NO_UPPER_LIMIT) ?? base.maxToolCalls,
    serviceTier: inheritedEnum(modelConfiguration.serviceTier, allowedServiceTiers, base.serviceTier),
    store: optionalBoolean(modelConfiguration.store) ?? base.store,
    truncation: inheritedEnum(modelConfiguration.truncation, ["auto", "disabled"], base.truncation),
    promptCacheKey: stringValue(modelConfiguration.promptCacheKey) || base.promptCacheKey,
    promptCacheMode: inheritedEnum(modelConfiguration.promptCacheMode, ["implicit", "explicit"], base.promptCacheMode),
    promptCacheTtl: inheritedEnum(modelConfiguration.promptCacheTtl, ["30m"], base.promptCacheTtl),
    promptCacheRetention: inheritedEnum(modelConfiguration.promptCacheRetention, ["in_memory", "24h"], base.promptCacheRetention),
    safetyIdentifier: stringValue(modelConfiguration.safetyIdentifier) || base.safetyIdentifier,
    seed: optionalInteger(modelConfiguration.seed, -2147483648, 2147483647) ?? base.seed,
    presencePenalty: optionalNumber(modelConfiguration.presencePenalty, -2, 2) ?? base.presencePenalty,
    frequencyPenalty: optionalNumber(modelConfiguration.frequencyPenalty, -2, 2) ?? base.frequencyPenalty,
    stop: stringArrayValue(modelConfiguration.stop, 4) ?? base.stop,
    responseFormat: objectValue(modelConfiguration.responseFormat) ?? base.responseFormat,
    requestMetadata: stringRecordValue(modelConfiguration.requestMetadata) ?? base.requestMetadata,
    extraBody: { ...base.extraBody ?? {}, ...objectValue(modelConfiguration.extraBody) ?? {} }
  };
}

var PROTECTED_REQUEST_KEYS = /* @__PURE__ */ new Set(["model", "messages", "input", "instructions", "tools", "tool_choice", "stream", "background", "service_tier"]);

function safeExtraBody(value) {
  if (!value) return {};
  return Object.fromEntries(Object.entries(value).filter(([key]) => !PROTECTED_REQUEST_KEYS.has(key)));
}

// AllDe: 模型分组——分组在模型选择器里是一个独立模型。model-group-v2：
// · 分组自身有上下文 / 输出 token / 输入类型参数，成员默认跟随分组，单个字段可在成员上单独设置（overrides）；
// · 思考强度、额外配置由成员推导：分组可选强度 = 成员强度的并集，选某个强度（+ 额外配置开关）后，候选 = 支持它的成员按排名；
//   model-group-ui2（fmt 2）：成员的推理等级 / 额外配置就是它自己的（提供商里的模型设置，或成员 overrides 里单独设置的整套），没有默认思考强度；
// · 只有「额度 / 限流 / 余额 / 鉴权额度」类错误才换下一个候选，并把该成员冷却一段时间；普通请求错误直接报出。
var OC_MODEL_GROUPS_KEY = "allde.modelGroups.v1";
var OC_GROUP_FAIL_COOLDOWN_MS = 5 * 60 * 1e3;
var OC_GROUP_RATE_COOLDOWN_MS = 60 * 1e3;
var OC_GROUP_RATE_COOLDOWN_CAP_MS = 15 * 60 * 1e3;
var OC_GROUP_QUOTA_COOLDOWN_MS = 30 * 60 * 1e3;
var OC_GROUP_QUOTA_COOLDOWN_CAP_MS = 2 * 60 * 60 * 1e3;
function ocGroupHealth() {
  return globalThis.__alldeModelGroupHealth ??= /* @__PURE__ */ new Map();
}
function ocGroupMemberKey(providerId, model) {
  return `${providerId}|${model}`;
}
function ocLoadModelGroups(context) {
  const list = context?.globalState?.get(OC_MODEL_GROUPS_KEY, []);
  return (Array.isArray(list) ? list : []).filter((g) => g && typeof g.id === "string" && Array.isArray(g.members));
}
function ocModelGroupDisplayName(group) {
  return String(group.alias || group.name || "模型分组").trim();
}
// AllDe: 旧分组成员的固定强度（只用于换算旧分组）——成员保存了 effort 就用它；否则看模型名去掉组名关键词后的结尾（gpt-6-astra-low → low）；noPin = 不按名字识别
var OC_GROUP_EFFORT_ALIASES = [["xhigh", ["xhigh", "extrahigh"]], ["minimal", ["minimal"]], ["medium", ["medium", "med", "mid"]], ["ultra", ["ultra"]], ["high", ["high"]], ["low", ["low"]], ["max", ["max"]], ["none", ["none", "nothink", "nothinking"]]];
var OC_GROUP_EFFORT_ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];
var OC_GROUP_EFFORT_ANY = "any";
// 分组强度档：off = 关闭思考（含 none / 参数值留空的档位），其余按常见顺序，自定义参数值排在最后
var OC_GROUP_LEVEL_ORDER = ["off", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];
var OC_GROUP_EXTRA_KEY_PREFIX = "ocx:";
function ocGroupNormName(value) {
  let s = String(value || "").toLowerCase().trim();
  for (const [a, b] of [["[", "]"], ["(", ")"], ["【", "】"], ["（", "）"]]) {
    for (let i = s.indexOf(a); i >= 0; i = s.indexOf(a)) {
      const j = s.indexOf(b, i + 1);
      if (j < 0) break;
      s = s.slice(0, i) + s.slice(j + 1);
    }
  }
  s = s.slice(s.lastIndexOf("/") + 1);
  for (const c of [":", "@"]) {
    const k = s.indexOf(c);
    if (k > 0) s = s.slice(0, k);
  }
  s = s.replace(/[ _.]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  s = s.replace(/-latest$/, "").replace(/-?20[0-9]{2}-?[01][0-9]-?[0-3][0-9]$/, "");
  return s.replace(/[^a-z0-9]+/g, "");
}
function ocGroupMemberEffort(group, member) {
  if (OC_GROUP_EFFORT_ORDER.includes(member?.effort)) return member.effort;
  if (member?.noPin === true) return "";
  const key = ocGroupNormName(ocModelGroupDisplayName(group));
  const name = ocGroupNormName(member?.model);
  const at = key ? name.indexOf(key) : -1;
  if (at < 0) return "";
  const rest = name.slice(0, at) + name.slice(at + key.length);
  if (!rest) return "";
  for (const [effort, aliases] of OC_GROUP_EFFORT_ALIASES) for (const alias of aliases) if (rest.endsWith(alias)) return effort;
  return "";
}
function ocGroupLevelOf(value) {
  const v = String(value ?? "").trim().toLowerCase();
  return !v || v === "off" || v === "none" || v === "disabled" ? "off" : v;
}
function ocGroupLevelLabel(level, labels) {
  if (level === "off") return "关闭思考";
  if (labels?.has?.(level)) return labels.get(level);
  return OC_GROUP_EFFORT_ORDER.includes(level) ? reasoningEffortLabel(level) : level;
}
function ocGroupSortLevels(levels) {
  const known = OC_GROUP_LEVEL_ORDER.filter((l) => levels.includes(l));
  return [...known, ...levels.filter((l) => !OC_GROUP_LEVEL_ORDER.includes(l))];
}
// 成员自己的推理档位（换算旧分组用）
function ocGroupBaseTiers(config2) {
  if (!config2 || config2.reasoningOff) return [];
  if (config2.codex) return codexReasoningEfforts(config2.reasoningEfforts ?? []).map((e) => ({ label: e, value: e }));
  if (config2.reasoningTiers?.length) return config2.reasoningTiers.map((t) => ({ label: t.label, value: t.value }));
  if (config2.deepSeek) return [...(config2.reasoningEfforts ?? []).map((e) => ({ label: e, value: e })), { label: "off", value: "" }];
  if (config2.exactReasoningEfforts && config2.reasoningEfforts?.length) return config2.reasoningEfforts.map((e) => ({ label: e, value: e }));
  return [];
}
// 成员的单独设置（fmt 2 格式）。旧分组：固定强度 → 只有该档；参与勾选 → 只保留勾选的档位 / 额外配置（与设置界面的换算一致）
function ocGroupMemberOverrides(group, member, config2) {
  const src = member?.overrides && typeof member.overrides === "object" ? member.overrides : {};
  const ov = {};
  for (const f of ["contextWindow", "maxTokens", "image"]) if (src[f] !== void 0 && src[f] !== null) ov[f] = src[f];
  if (group?.fmt === 2) {
    if (typeof src.reasoning === "boolean") {
      ov.reasoning = src.reasoning;
      ov.tiers = Array.isArray(src.tiers) ? src.tiers : [];
    }
    if (typeof src.useExtras === "boolean") {
      ov.useExtras = src.useExtras;
      ov.extraOptions = Array.isArray(src.extraOptions) ? src.extraOptions : [];
    }
    return ov;
  }
  const base = ocGroupBaseTiers(config2);
  const pin = ocGroupMemberEffort(group, member);
  if (pin) {
    const level = ocGroupLevelOf(pin);
    const hit = base.filter((t) => ocGroupLevelOf(t.value) === level);
    ov.reasoning = true;
    ov.tiers = hit.length ? hit : [{ label: level, value: level === "off" ? "" : level }];
  } else if (Array.isArray(src.efforts) && base.length) {
    const keep = src.efforts.map(ocGroupLevelOf);
    const hit = base.filter((t) => keep.includes(ocGroupLevelOf(t.value)));
    if (hit.length !== base.length) {
      ov.reasoning = hit.length > 0;
      ov.tiers = hit;
    }
  }
  const opts = config2?.extraOptions ?? [];
  if (Array.isArray(src.extras) && opts.length) {
    const keep = src.extras.map(String);
    const hit = opts.filter((o) => keep.includes(o.label));
    if (hit.length !== opts.length) {
      ov.useExtras = hit.length > 0;
      ov.extraOptions = hit;
    }
  }
  return ov;
}
// 成员单独设置的推理等级 / 额外配置套到成员模型配置上（与提供商里单个模型的设置同一规则，不改提供商）
function ocGroupMemberConfig(config2, group, member) {
  if (!config2 || config2.codex) return config2;
  const ov = ocGroupMemberOverrides(group, member, config2);
  const hasR = typeof ov.reasoning === "boolean";
  const hasX = typeof ov.useExtras === "boolean";
  if (!hasR && !hasX) return config2;
  const next = { ...config2 };
  if (hasX) {
    delete next.extraOptions;
    const extraOptions = ov.useExtras ? ocCleanExtraOptions(ov.extraOptions).map((o) => ({ ...o, on: false })) : [];
    if (extraOptions.length) next.extraOptions = extraOptions;
  }
  if (hasR) {
    delete next.reasoningTiers;
    delete next.reasoningDefaultTier;
    delete next.reasoningOff;
    const tiers = ov.reasoning ? ocCleanTiers(ov.tiers) : [];
    if (tiers.length) {
      const def = tiers.find((t) => !t.value) ?? tiers[0];
      next.reasoningTiers = tiers;
      next.reasoningDefaultTier = def.label;
      next.reasoningEfforts = [...new Set(tiers.filter((t) => t.value).map((t) => t.value))];
      next.exactReasoningEfforts = true;
      next.thinking = def.value ? "enabled" : "disabled";
      next.reasoningEffort = def.value || void 0;
    } else {
      next.reasoningOff = true;
      next.thinking = "disabled";
      next.reasoningEffort = void 0;
      next.reasoningEfforts = [];
      next.exactReasoningEfforts = false;
    }
  }
  return next;
}
// 成员在每个强度档上怎么发请求：{ effort: <模型配置里的 reasoningEffort 值> }；config2 已套上成员的单独设置
function ocGroupMemberProfile(group, member, config2) {
  const levels = /* @__PURE__ */ new Map();
  const labels = /* @__PURE__ */ new Map();
  if (config2 && !config2.reasoningOff) {
    if (config2.codex) {
      for (const e of codexReasoningEfforts(config2.reasoningEfforts ?? [])) {
        if (!levels.has(ocGroupLevelOf(e))) levels.set(ocGroupLevelOf(e), { effort: e });
      }
    } else if (config2.reasoningTiers?.length) {
      // 参数值留空的档位优先作为「关闭思考」
      const tiers = [...config2.reasoningTiers].sort((a, b) => (a.value ? 1 : 0) - (b.value ? 1 : 0));
      for (const t of tiers) {
        const level = ocGroupLevelOf(t.value);
        if (levels.has(level)) continue;
        levels.set(level, { effort: OC_TIER_PREFIX + t.label });
        if (level !== "off" && !OC_GROUP_EFFORT_ORDER.includes(level)) labels.set(level, t.label);
      }
    } else if (config2.deepSeek) {
      for (const e of config2.reasoningEfforts ?? []) if (!levels.has(ocGroupLevelOf(e))) levels.set(ocGroupLevelOf(e), { effort: e });
      levels.set("off", { effort: "disabled" });
    } else if (config2.exactReasoningEfforts && config2.reasoningEfforts?.length) {
      for (const e of config2.reasoningEfforts) if (!levels.has(ocGroupLevelOf(e))) levels.set(ocGroupLevelOf(e), { effort: e });
    }
  }
  const hasEfforts = levels.size > 0;
  const extras = (config2?.extraOptions ?? []).map((o) => o.label);
  return { levels, labels, extras, hasEfforts };
}
function ocGroupNoEffortAs(group) {
  const v = String(group?.noEffortAs ?? "off").trim().toLowerCase();
  return v === OC_GROUP_EFFORT_ANY ? OC_GROUP_EFFORT_ANY : ocGroupLevelOf(v);
}
// 成员在 level 档的请求方式；不适用返回 null。level = any：不按强度挑选，成员用自己的默认强度
function ocGroupMemberAt(group, profile, level) {
  if (!level || level === OC_GROUP_EFFORT_ANY) return { drop: true };
  if (profile.hasEfforts) return profile.levels.get(level) ?? null;
  const as = ocGroupNoEffortAs(group);
  return as === OC_GROUP_EFFORT_ANY || as === level ? { drop: true } : null;
}
// 分组的可选强度 = 成员强度的并集（无强度的成员按「视为」加入对应档）
function ocGroupDerive(group, infos) {
  const seen = [];
  const labels = /* @__PURE__ */ new Map();
  let noEffort = false;
  for (const info of infos) {
    if (!info.profile.hasEfforts) { noEffort = true; continue; }
    for (const level of info.profile.levels.keys()) if (!seen.includes(level)) seen.push(level);
    for (const [k, v] of info.profile.labels) if (!labels.has(k)) labels.set(k, v);
  }
  const as = ocGroupNoEffortAs(group);
  if (noEffort && as !== OC_GROUP_EFFORT_ANY && !seen.includes(as)) seen.push(as);
  // 没有任何成员声明强度时不显示强度选择
  const levels = seen.length === 1 && seen[0] === "off" && infos.every((i) => !i.profile.hasEfforts) ? [] : ocGroupSortLevels(seen);
  const extras = [];
  for (const info of infos) for (const l of info.profile.extras) if (!extras.includes(l)) extras.push(l);
  return { levels, labels, extras };
}
// 按（强度, 额外配置开关）筛出候选，保持排名顺序
function ocGroupCandidates(group, infos, requested) {
  const derived = ocGroupDerive(group, infos);
  const cfg = requested && typeof requested === "object" ? requested : {};
  const asked = stringValue(cfg.reasoningEffort);
  const level = derived.levels.includes(asked) ? asked : OC_GROUP_EFFORT_ANY;
  const defaultsOn = Array.isArray(group?.extrasOn) ? group.extrasOn.map(String) : [];
  const extrasOn = derived.extras.filter((l) => {
    const v = stringValue(cfg[OC_GROUP_EXTRA_KEY_PREFIX + l]);
    return v ? v === "on" : defaultsOn.includes(l);
  });
  const candidates = [];
  for (const info of infos) {
    const at = ocGroupMemberAt(group, info.profile, derived.levels.length ? level : OC_GROUP_EFFORT_ANY);
    if (!at) continue;
    if (!extrasOn.every((l) => info.profile.extras.includes(l))) continue;
    const memberConfiguration = { ...cfg };
    delete memberConfiguration.reasoningEffort;
    for (const key of Object.keys(memberConfiguration)) if (key.startsWith(OC_GROUP_EXTRA_KEY_PREFIX)) delete memberConfiguration[key];
    if (at.effort) memberConfiguration.reasoningEffort = at.effort;
    for (const l of info.config2?.extraOptions?.map((o) => o.label) ?? []) memberConfiguration[OC_GROUP_EXTRA_KEY_PREFIX + l] = extrasOn.includes(l) ? "on" : "off";
    candidates.push({ ...info, memberConfiguration });
  }
  return { derived, level: derived.levels.length ? level : OC_GROUP_EFFORT_ANY, extrasOn, candidates };
}
// 分组参数：上下文 / 输出 token / 图片输入——成员单独设置 > 分组设置 > 成员模型自己的设置
function ocGroupParam(group, member, field) {
  const own = member?.overrides && Object.prototype.hasOwnProperty.call(member.overrides, field) ? member.overrides[field] : void 0;
  if (own !== void 0 && own !== null) return own;
  const shared = group?.params && Object.prototype.hasOwnProperty.call(group.params, field) ? group.params[field] : void 0;
  return shared !== void 0 && shared !== null ? shared : void 0;
}
function ocGroupApplyParams(config2, group, member) {
  const next = { ...config2 };
  const cw = Number(ocGroupParam(group, member, "contextWindow"));
  if (cw > 0) next.contextWindow = Math.floor(cw);
  const mt = Number(ocGroupParam(group, member, "maxTokens"));
  if (mt > 0) {
    next.maxOutputTokens = Math.floor(mt);
    next.maxOutputTokensExplicit = true;
    next.maxOutputTokensUserSet = true;
    next.outputReserveTokens = next.maxOutputTokens;
  }
  const image = ocGroupParam(group, member, "image");
  if (image === true || image === false) next.imageInput = image;
  return next;
}
function ocGroupSchema(group, derived, infos) {
  const properties = {};
  const names = (level) => infos.filter((i) => ocGroupMemberAt(group, i.profile, level)).map((i) => i.member.model);
  const listText = (arr) => arr.length ? arr.slice(0, 6).join(" → ") + (arr.length > 6 ? ` 等 ${arr.length} 个` : "") : "没有成员";
  if (derived.levels.length) {
    properties.reasoningEffort = {
      type: "string",
      title: "Thinking Effort",
      group: "navigation",
      enum: [OC_GROUP_EFFORT_ANY, ...derived.levels],
      enumItemLabels: ["自动", ...derived.levels.map((l) => ocGroupLevelLabel(l, derived.labels))],
      enumDescriptions: ["不按强度挑选：按排名使用第一个可用的模型（各自用默认强度）。", ...derived.levels.map((l) => `候选（按排名）：${listText(names(l))}`)],
      default: OC_GROUP_EFFORT_ANY
    };
  }
  const defaultsOn = Array.isArray(group?.extrasOn) ? group.extrasOn.map(String) : [];
  for (const label of derived.extras) {
    const have = infos.filter((i) => i.profile.extras.includes(label)).map((i) => i.member.model);
    properties[OC_GROUP_EXTRA_KEY_PREFIX + label] = {
      type: "string",
      title: label,
      group: "ocToggle",
      enum: ["on", "off"],
      description: `打开后只使用支持「${label}」的成员：${listText(have)}`,
      default: defaultsOn.includes(label) ? "on" : "off"
    };
  }
  return { properties };
}
// 「额度用尽」判定：429 / 402 / 401 / 403 / 529，或错误里有额度、余额、限流等字样；上下文过长、参数错误等普通请求错误不算
var OC_GROUP_PROMPT_ERROR_RE = /context[_ ]?(?:length|window)|maximum context|too many tokens|prompt is too long|input is too long|max_tokens|invalid[_ ]request|content[_ ]?(?:filter|policy)|unsupported|not supported|invalid (?:parameter|argument|schema)/i;
var OC_GROUP_QUOTA_RE = /insufficient[_ -]?(?:quota|balance|credit|funds)|quota|billing|payment required|余额|额度|欠费|账户已?停用|credit balance|out of credits?|usage limit|limit reached|resource[_ ]?exhausted|exceeded your|arrearage/i;
var OC_GROUP_RATE_RE = /rate[_ -]?limit|too many requests|throttl|限流|请求过于频繁|请求过多|频率|overloaded|over capacity|capacity exceeded/i;
var OC_GROUP_AUTH_RE = /invalid[_ ]?api[_ ]?key|incorrect api key|api key (?:is )?(?:expired|invalid|revoked|disabled)|key (?:has )?expired|unauthori[sz]ed|authentication|forbidden|permission denied|令牌|密钥(?:无效|过期)|鉴权|认证失败/i;
function ocGroupErrorStatus(error2) {
  const direct = Number(error2?.status ?? error2?.statusCode ?? error2?.response?.status);
  if (Number.isInteger(direct) && direct >= 100 && direct < 600) return direct;
  const text2 = error2 instanceof Error ? error2.message : String(error2 ?? "");
  const m = /(?:HTTP|error|status|code)[^0-9a-z]{0,3}([1-5][0-9]{2})\b/i.exec(text2) || /\(([1-5][0-9]{2})\)/.exec(text2);
  return m ? Number(m[1]) : void 0;
}
function ocGroupExhaustion(error2) {
  if (!error2 || error2?.name === "Canceled" || error2?.name === "CancellationError") return null;
  const status = ocGroupErrorStatus(error2);
  const text2 = `${String(error2?.code ?? "")} ${String(error2?.type ?? "")} ${error2 instanceof Error ? error2.message : String(error2 ?? "")}`;
  const retryAfterMs = typeof error2?.retryAfterMs === "number" && error2.retryAfterMs > 0 ? error2.retryAfterMs : void 0;
  if (status === 402) return { kind: "quota", status, retryAfterMs };
  if (status === 429) return { kind: OC_GROUP_QUOTA_RE.test(text2) ? "quota" : "rate", status, retryAfterMs };
  if (status === 529) return { kind: "rate", status, retryAfterMs };
  if (status === 401 || status === 403) return { kind: OC_GROUP_QUOTA_RE.test(text2) ? "quota" : "auth", status, retryAfterMs };
  if (OC_GROUP_PROMPT_ERROR_RE.test(text2) && !/quota|余额|额度|rate[_ -]?limit/i.test(text2)) return null;
  if (OC_GROUP_QUOTA_RE.test(text2)) return { kind: "quota", status, retryAfterMs };
  if (OC_GROUP_RATE_RE.test(text2)) return { kind: "rate", status, retryAfterMs };
  if (status === void 0 && OC_GROUP_AUTH_RE.test(text2)) return { kind: "auth", status, retryAfterMs };
  return null;
}
var OC_GROUP_KIND_TEXT = { quota: "额度用完", rate: "限流", auth: "密钥或额度鉴权失败" };
// hark-chat-quota-20261215: 成员状态文字与额度指示同一口径——额度用完写重置时间（上游没给时间写「重置时间未知」）；限流写「限流 · 剩 N」；不叫冷却
function ocGroupSpanText(ms) {
  const sec = Math.max(1, Math.ceil(ms / 1e3));
  if (sec < 60) return `${sec} 秒`;
  const min = Math.ceil(sec / 60);
  return min < 60 ? `${min} 分` : `${Math.floor(min / 60)} 小时${min % 60 ? ` ${min % 60} 分` : ""}`;
}
function ocGroupStateText(h, now = Date.now()) {
  if (!h || !(h.until > now)) return "";
  if (h.kind === "quota") {
    if (!h.resetKnown) return "额度用完 · 重置时间未知";
    const d = new Date(h.until), p = (n) => String(n).padStart(2, "0");
    return `额度用完 · ${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())} 重置`;
  }
  if (h.kind === "rate") return `限流 · 剩 ${ocGroupSpanText(h.until - now)}`;
  if (h.kind === "auth") return `${OC_GROUP_KIND_TEXT.auth}，约 ${ocGroupTimeText(h.until)} 重试`;
  return `暂不可用，约 ${ocGroupTimeText(h.until)} 重试`;
}
function ocGroupCooldownMs(kind, failures, retryAfterMs) {
  if (kind === "rate") return Math.min(OC_GROUP_RATE_COOLDOWN_CAP_MS, Math.max(retryAfterMs ?? 0, OC_GROUP_RATE_COOLDOWN_MS * 2 ** Math.max(0, failures - 1)));
  return Math.min(OC_GROUP_QUOTA_COOLDOWN_CAP_MS, Math.max(retryAfterMs ?? 0, OC_GROUP_QUOTA_COOLDOWN_MS * failures));
}
function ocGroupTimeText(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function ocGroupExhaustedMessage(group, picked, now = Date.now()) {
  const health = ocGroupHealth();
  const rows = picked.candidates.map((c) => {
    const h = health.get(c.key);
    return `${c.member.model}${h && h.until > now ? `（${ocGroupStateText(h, now)}）` : ""}`;
  });
  const cond = [picked.level && picked.level !== OC_GROUP_EFFORT_ANY ? `思考强度「${ocGroupLevelLabel(picked.level, picked.derived.labels)}」` : "", picked.extrasOn.length ? `额外配置「${picked.extrasOn.join(" + ")}」` : ""].filter(Boolean).join("、");
  return `模型分组「${ocModelGroupDisplayName(group)}」里${cond ? `符合${cond}的` : ""} ${rows.length} 个模型都暂不可用（额度用完或限流）：${rows.join("；")}。可以换一个思考强度 / 额外配置，等额度重置 / 限流结束，或在「模型提供商 → 模型分组」里重置状态。`;
}
// 供原生对话与其他入口共用：记录成员失败 / 成功。failed 第三个参数是原始错误：只有额度类错误才冷却（不传错误时按旧规则冷却 5 分钟起）
globalThis.__alldeModelGroupMark = {
  failed(key, reason, error2) {
    if (!key) return null;
    const kind = error2 === void 0 ? { kind: "other" } : ocGroupExhaustion(error2);
    if (!kind) return null;
    const prev = ocGroupHealth().get(key);
    const failures = (prev?.failures ?? 0) + 1;
    const ms = kind.kind === "other" ? Math.min(OC_GROUP_FAIL_COOLDOWN_MS * failures, 30 * 60 * 1e3) : ocGroupCooldownMs(kind.kind, failures, kind.retryAfterMs);
    const entry = { until: Date.now() + ms, failures, kind: kind.kind, status: kind.status, reason: String(reason ?? "").slice(0, 200), at: Date.now(), resetKnown: kind.kind === "quota" ? !!kind.retryAfterMs : void 0 }; // hark-chat-quota-20261215: 额度用完只有上游给了时间才算已知重置
    ocGroupHealth().set(key, entry);
    return entry;
  },
  succeeded(key) {
    if (key) ocGroupHealth().delete(key);
  },
  reset(key) {
    if (key) ocGroupHealth().delete(key);
    else ocGroupHealth().clear();
  },
  isExhaustion(error2) {
    return !!ocGroupExhaustion(error2);
  }
};

var AllDeLanguageModelProvider = class {
  constructor(context, providerMode = "api") {
    this.context = context;
    this.providerMode = providerMode;
    if (providerMode === "api" && vscode16.env.remoteName && process.env.ALLDE_FULL_WEB_MODEL_HOME) {
      this.desktopModels = desktopModelClient(process.env.ALLDE_FULL_WEB_MODEL_HOME, () => this.refresh());
    }
  }
  context;
  providerMode;
  changeEmitter = new vscode16.EventEmitter();
  runtimeModels = /* @__PURE__ */ new Map();
  /**
   * Last successful model discovery per provider fingerprint. A failed or empty
   * re-discovery falls back to this list so a transient network/auth failure can
   * never wipe the model picker (VS Code clears the vendor's cached models when
   * the provider rejects or returns nothing).
   */
  discoveredModelCache = /* @__PURE__ */ new Map();
  /** Unsupported Responses routes are cached per provider fingerprint and model for five minutes. */
  unsupportedResponsesRoutes = /* @__PURE__ */ new Map();
  onDidChangeLanguageModelChatInformation = this.changeEmitter.event;
  refresh() {
    this.changeEmitter.fire();
  }
  async getProviderFingerprintSalt() {
    const existing = await this.context.secrets.get(PROVIDER_FINGERPRINT_SALT_SECRET);
    if (existing?.trim()) return existing;
    const generated = (0, import_node_crypto24.randomBytes)(32).toString("hex");
    await this.context.secrets.store(PROVIDER_FINGERPRINT_SALT_SECRET, generated);
    return generated;
  }
  async legacyRuntimeModel(modelOverride) {
    const legacy = await getAllDeModelConfig(this.context);
    const baseUrl = normalizeApiBaseUrl(legacy.baseUrl);
    const deepSeek = isOfficialDeepSeekApiBaseUrl(baseUrl);
    return {
      protocol: "openai-chat-completions",
      baseUrl,
      apiKey: legacy.apiKey,
      model: modelOverride || legacy.model,
      timeoutMs: DEFAULT_TIMEOUT_MS2,
      firstTokenTimeoutMs: DEFAULT_FIRST_TOKEN_TIMEOUT_MS,
      idleTimeoutMs: DEFAULT_IDLE_TIMEOUT_MS,
      totalTimeoutMs: DEFAULT_TOTAL_TIMEOUT_MS,
      retries: 0,
      // AllDe context-default-dsh: dsh 目录（按端点 + 模型 id）> 回退（官方 DeepSeek 1e6，其他 262144）
      contextWindow: dshDefaultContextWindow(modelOverride || legacy.model, baseUrl),
      // AllDe context-compaction-dsh PART A: 官方 DeepSeek 256000（预留同值）；其他按 dsh 目录 ?? 32768，预留 0
      maxOutputTokens: deepSeek ? DEEPSEEK_MAX_OUTPUT_TOKENS : dshCatalogMaxOutputTokens(modelOverride || legacy.model, baseUrl) ?? DEFAULT_API_MAX_OUTPUT_TOKENS,
      outputReserveTokens: deepSeek ? DEEPSEEK_MAX_OUTPUT_TOKENS : 0,
      thinking: "enabled",
      reasoningEffort: deepSeek ? DEEPSEEK_DEFAULT_REASONING_EFFORT : "medium",
      reasoningEfforts: deepSeek ? [...DEEPSEEK_REASONING_EFFORTS] : [...DEFAULT_REASONING_EFFORTS],
      deepSeek,
      codex: false,
      imageInput: true,
      providerKey: "legacy",
      legacy: true
    };
  }
  configuredRuntimeBase(configuration) {
    const protocol = enumValue(configuration.protocol, ["openai-chat-completions", "openai-responses", "auto", "anthropic-messages"]) ?? "openai-chat-completions";
    const baseUrl = normalizeApiBaseUrl(stringValue(configuration.baseUrl));
    const deepSeek = protocol === "openai-chat-completions" && isOfficialDeepSeekApiBaseUrl(baseUrl);
    const defaultReasoningEfforts = deepSeek ? DEEPSEEK_REASONING_EFFORTS : DEFAULT_REASONING_EFFORTS;
    const configuredReasoningEfforts = reasoningEffortValues(configuration.reasoningEfforts, defaultReasoningEfforts);
    const reasoningEffort = enumValue(configuration.reasoningEffort, configuredReasoningEfforts) ?? (deepSeek ? DEEPSEEK_DEFAULT_REASONING_EFFORT : "medium");
    const legacyTimeoutMs = integerValue(configuration.timeoutMs, DEFAULT_TIMEOUT_MS2, 1e3, 3e5);
    return {
      protocol,
      baseUrl,
      apiKey: stringValue(configuration.apiKey) || void 0,
      timeoutMs: legacyTimeoutMs,
      firstTokenTimeoutMs: integerValue(configuration.firstTokenTimeoutMs, Math.min(DEFAULT_FIRST_TOKEN_TIMEOUT_MS, legacyTimeoutMs), 1e3, 18e5),
      idleTimeoutMs: integerValue(configuration.idleTimeoutMs, Math.min(DEFAULT_IDLE_TIMEOUT_MS, legacyTimeoutMs), 1e3, 18e5),
      totalTimeoutMs: integerValue(configuration.totalTimeoutMs, Math.max(DEFAULT_TOTAL_TIMEOUT_MS, legacyTimeoutMs), 1e3, 18e5),
      retries: integerValue(configuration.retries, 2, 0, 5),
      // AllDe context-default-dsh: 用户在配置里填的窗口优先；否则官方 DeepSeek 1e6、其他 262144（与 dsh 回退一致），具体模型再按 dsh 目录细化（见 dshDefaultContextWindow 的调用处）
      contextWindow: integerValue(configuration.contextWindow, deepSeek ? DEEPSEEK_CONTEXT_WINDOW_TOKENS : DEFAULT_API_CONTEXT_WINDOW, 1024, 1e7),
      // AllDe context-compaction-dsh PART A: 用户填写 > 官方 DeepSeek 256000 > 32768（具体模型再按 dsh 目录细化，见 ocDshOutputFields）
      maxOutputTokens: optionalInteger(configuration.maxOutputTokens, 1, OC_NO_UPPER_LIMIT) ?? (deepSeek ? DEEPSEEK_MAX_OUTPUT_TOKENS : DEFAULT_API_MAX_OUTPUT_TOKENS),
      // AllDe context-compaction-dsh: 只有手动填写的输出上限才算「已知」，压缩时预留；默认 32K 不预留（与 dsh 一致）
      maxOutputTokensExplicit: optionalInteger(configuration.maxOutputTokens, 1, OC_NO_UPPER_LIMIT) !== void 0,
      // unlimit-2: only a value the user typed is sent as the output field (see ocUserMaxOutputTokens)
      maxOutputTokensUserSet: optionalInteger(configuration.maxOutputTokens, 1, OC_NO_UPPER_LIMIT) !== void 0,
      // 压缩预留 O：用户填写值；官方 DeepSeek 默认 256000；其他 0
      outputReserveTokens: optionalInteger(configuration.maxOutputTokens, 1, OC_NO_UPPER_LIMIT) ?? (deepSeek ? DEEPSEEK_MAX_OUTPUT_TOKENS : 0),
      description: stringValue(configuration.description) || void 0,
      thinking: enumValue(configuration.thinking, THINKING_MODES) ?? "enabled",
      reasoningEffort,
      reasoningEfforts: reasoningEffortOptions(configuredReasoningEfforts, reasoningEffort, defaultReasoningEfforts),
      deepSeek,
      codex: false,
      imageInput: true
    };
  }
  async discoverModels(base, token, manualModelIds = []) {
    if (manualModelIds.length > 0) {
      return manualModelIds.map((id) => ({ id, name: id }));
    }
    const headers = { accept: "application/json" };
    if (base.apiKey?.trim()) headers.authorization = `Bearer ${base.apiKey.trim()}`;
    if (base.protocol === "anthropic-messages") {
      if (base.apiKey?.trim()) headers["x-api-key"] = base.apiKey.trim();
      headers["anthropic-version"] = ANTHROPIC_API_VERSION;
    }
    const payload = await fetchJsonWithRetries(
      base.protocol === "anthropic-messages" ? normalizeAnthropicModelsUrl(base.baseUrl) : normalizeModelsUrl(base.baseUrl, void 0, base.protocol === "auto"),
      { method: "GET", headers },
      token,
      Math.min(base.timeoutMs, MODEL_DISCOVERY_TIMEOUT_MS),
      base.retries,
      "Model discovery"
    );
    const models = parseDiscoveredModels(payload);
    if (models.length === 0) {
      throw new Error("Model discovery succeeded but returned no model IDs. Enter Model IDs manually for endpoints that do not expose GET /models.");
    }
    return models;
  }
  // AllDe: 模型分组 id → 分组 id（由 provideManagedProviderModels 填充）
  modelGroupIds = /* @__PURE__ */ new Map();
  groupMemberRuntimeId(member) {
    return encodedModelId("managed-" + String(member.providerId).replace(/[^A-Za-z0-9_-]/g, "-"), String(member.model));
  }
  lookupModelGroupId(modelId) {
    return this.modelGroupIds.get(modelId) ?? this.modelGroupIds.get(normalizeProviderModelId(modelId, "allde"));
  }
  // 分组成员（按排名）及其强度 / 额外配置画像；成员模型已不在提供商里的跳过
  groupMemberInfos(group) {
    const infos = [];
    group.members.forEach((member, rank) => {
      const base = this.runtimeModels.get(this.groupMemberRuntimeId(member));
      if (!base) return;
      const config2 = ocGroupMemberConfig(base, group, member);
      infos.push({ member, rank, key: ocGroupMemberKey(member.providerId, member.model), config2, profile: ocGroupMemberProfile(group, member, config2) });
    });
    return infos;
  }
  // 按（思考强度, 额外配置）筛出候选，按排名返回第一个可用（不在冷却中、本轮没试过）的成员。
  // 全部冷却时仍返回最早恢复的那个，但带 groupAllCooling / groupExhaustedMessage，由调用方决定报错还是硬试。
  async resolveModelGroup(modelId, modelConfiguration, options) {
    this.lastModelGroupError = void 0;
    let groupId = this.lookupModelGroupId(modelId);
    if (!groupId) {
      if (!/(^|\/)group-[^/]*::/.test(modelId)) return void 0;
      await this.provideManagedProviderModels();
      groupId = this.lookupModelGroupId(modelId);
      if (!groupId) return null;
    }
    const group = this.desktopGroups?.get(groupId) ?? ocLoadModelGroups(this.context).find((g) => g.id === groupId);
    if (!group) return null;
    if (group.members.some((m) => !this.runtimeModels.has(this.groupMemberRuntimeId(m)))) await this.provideManagedProviderModels();
    const now = Date.now();
    const exclude = options?.exclude instanceof Set ? options.exclude : /* @__PURE__ */ new Set();
    const picked = ocGroupCandidates(group, this.groupMemberInfos(group), objectValue(modelConfiguration));
    const candidates = picked.candidates.map((c) => {
      const health = ocGroupHealth().get(c.key);
      return { ...c, cooling: health && health.until > now ? health.until : 0 };
    });
    if (!candidates.length) {
      this.lastModelGroupError = `模型分组「${ocModelGroupDisplayName(group)}」里没有支持当前思考强度 / 额外配置的模型。请换一个选项，或在「模型提供商 → 模型分组」里检查成员。`;
      return null;
    }
    const fresh = candidates.filter((c) => !exclude.has(c.key));
    const pick = fresh.find((c) => !c.cooling) ?? [...(fresh.length ? fresh : candidates)].sort((a, b) => a.cooling - b.cooling)[0];
    const allCooling = !fresh.some((c) => !c.cooling);
    const memberConfig = ocGroupApplyParams(pick.config2, group, pick.member);
    return {
      ...resolveRequestConfig(memberConfig, pick.memberConfiguration),
      groupId: group.id,
      groupName: String(group.name || ""),
      groupDisplayName: ocModelGroupDisplayName(group),
      groupMemberKey: pick.key,
      groupMemberRank: pick.rank + 1,
      groupMemberCount: candidates.length,
      groupCandidateKeys: candidates.map((c) => c.key),
      groupEffort: picked.level !== OC_GROUP_EFFORT_ANY ? picked.level : void 0,
      groupEffortLabel: picked.level !== OC_GROUP_EFFORT_ANY ? ocGroupLevelLabel(picked.level, picked.derived.labels) : void 0,
      groupExtras: picked.extrasOn,
      groupEffortMode: true,
      groupMemberConfiguration: pick.memberConfiguration,
      groupAllCooling: allCooling,
      groupExhaustedMessage: allCooling ? ocGroupExhaustedMessage(group, { ...picked, candidates }, now) : void 0
    };
  }
  async resolveRuntimeModel(modelId, modelConfiguration, options) {
    // Restored chats can send before the workbench asks us for the picker list.
    if (this.desktopModels && (!this.desktopIds || this.desktopRevision !== this.desktopModels.revision || this.pendingDesktopList)) {
      await this.provideManagedProviderModels();
    }
    if (!modelId && this.desktopDefault) modelId = this.desktopDefault;
    const explicitDuty = this.providerMode === "api" && typeof modelId === "string" && /^(?:allde\/)?oc-duty:(.+)$/.exec(modelId);
    if (explicitDuty) {
      // The picker cache is advisory. Never resolve a retained duty seat through the legacy API provider.
      const name = explicitDuty[1];
      if (!(globalThis.__ocDuty?.models?.() || []).some((d) => d.name === name)) return void 0;
      const port = await ocDutyEnsureServer();
      if (!port || !(globalThis.__ocDuty?.models?.() || []).some((d) => d.name === name)) return void 0;
      return resolveRequestConfig(ocDutyRuntimeConfig(this, name, port), modelConfiguration);
    }
    if (modelId && this.providerMode === "api") {
      const grouped = await this.resolveModelGroup(modelId, modelConfiguration, options);
      if (grouped !== void 0) return grouped ?? void 0;
    }
    let resolved;
    if (modelId) {
      const normalizedId = normalizeProviderModelId(modelId, "allde");
      resolved = this.runtimeModels.get(normalizedId);
      if (!resolved && normalizedId !== modelId) {
        resolved = this.runtimeModels.get(modelId);
      }
      if (!resolved) {
        // AllDe keep-gone-model: 显式指定的模型已下线或被移除时绝不跨提供商自动改绑，也不回退到其它模型
        if (normalizedId.includes(MODEL_ID_SEPARATOR) || this.runtimeModels.size > 0) return void 0;
        resolved = await this.legacyRuntimeModel(normalizedId);
      }
    } else if (this.providerMode === "api") {
      resolved = await this.legacyRuntimeModel();
    } else {
      return void 0;
    }
    return resolveRequestConfig({ ...resolved }, modelConfiguration);
  }
  // AllDe: 把提供商管理（globalState allde.providers.v1 + SecretStorage 密钥）中的模型按供应商列出
  async provideManagedProviderModels() {
    if (!this.desktopModels) return this.localManagedModels();
    if (this.pendingDesktopList) return this.pendingDesktopList;
    this.pendingDesktopList = this.mergeDesktopModels().finally(() => { this.pendingDesktopList = undefined; });
    return this.pendingDesktopList;
  }
  async mergeDesktopModels() {
    const catalog = await this.desktopModels.read();
    // Keep Web-only providers. Never persist desktop rows in the web profile:
    // the web extension has its own SecretStorage and cannot refresh those keys.
    // Do not let a malformed Web-only provider erase the authenticated catalog.
    let local;
    try { local = await this.localManagedModels(); }
    catch (error) {
      if (!catalog) throw error;
      local = [];
      this.modelGroupIds.clear();
    }
    const localIds = new Set(local.map(item => item.id));
    for (const id of this.desktopIds || []) if (!localIds.has(id)) this.runtimeModels.delete(id);
    this.desktopIds = new Set();
    this.desktopGroups = new Map();
    this.desktopDefault = undefined;
    this.desktopRevision = catalog?.revision;
    if (!catalog) return local;
    const remote = [];
    for (const { info, runtime, group } of catalog.models) {
      if (group) {
        this.desktopGroups.set(group.id, group);
        this.modelGroupIds.set(info.id, group.id);
      } else {
        this.runtimeModels.set(info.id, runtime);
      }
      this.desktopIds.add(info.id);
      if (info.isDefault) this.desktopDefault = info.id;
      // Only the picker metadata crosses the extension-host RPC boundary.
      remote.push(info);
    }
    for (const item of local) if (!this.desktopIds.has(item.id)) {
      if (this.desktopDefault) item.isDefault = false;
      remote.push(item);
    }
    return remote;
  }
  async desktopModelCatalog() {
    const entries = await this.localManagedModels();
    const groups = new Map(ocLoadModelGroups(this.context).map(group => [group.id, group]));
    const rows = [];
    for (const { _alldeRuntimeConfig: runtime, ...info } of entries) {
      if (!runtime) {
        const group = groups.get(this.modelGroupIds.get(info.id));
        if (group) rows.push({ info, group });
        continue;
      }
      try {
        const route = {};
        if (runtime.protocol === "anthropic-messages") route.messages = normalizeAnthropicMessagesUrl(runtime.baseUrl);
        if (runtime.protocol === "openai-responses" || runtime.protocol === "auto") route.responses = normalizeResponsesUrl(runtime.baseUrl);
        if (runtime.protocol === "openai-chat-completions" || runtime.protocol === "auto") route["chat/completions"] = normalizeChatCompletionsUrl(runtime.baseUrl);
        rows.push({ info, runtime, route });
      } catch { /* One malformed endpoint must not suppress other providers. */ }
    }
    return rows;
  }
  async localManagedModels() {
    // 每次打开/查询模型列表时在后台按 30 秒节流触发一次实时模型同步，不阻塞界面渲染
    void ocTriggerProviderAutoRefresh(this.context, { minIntervalMs: 30e3, includeDiscovery: false }).catch(() => void 0);
    const list = this.context.globalState.get("allde.providers.v1", []);
    const providers = (Array.isArray(list) ? list : []).filter((p) => p && p.id && stringValue(p.baseUrl) && Array.isArray(p.models) && p.models.length);
    const cfg = vscode16.workspace.getConfiguration("allde");
    const curBase = String(cfg.get("model.baseUrl", "") || "").trim().replace(/\/+$/, "");
    const curModel = String(cfg.get("model.name", "") || "").trim();
    const out = [];
    let defaultIndex = -1;
    // allde-catalog-region-20261215 / allde-nosuffix-dot-20261215: 已有区域提供商（国内 / 国外密钥、内置区域提供商 ID 或名称带国内 / 国外）时，
    //   旧整体密钥（合并国内 / 国外，调用 403）的提供商不再列出；区域只看提供商，不看模型名
    const ocKeys = new Map(), ocRecs = new Map();
    for (const p of providers) {
      let apiKey = "";
      try { apiKey = await this.context.secrets.get(`allde.provider.${p.id}.apiKey`) || ""; } catch {}
      ocKeys.set(p, apiKey);
      ocRecs.set(p, recognizeProvider({ id: p.id, baseUrl: p.baseUrl, apiKey, name: p.name, source: p.source, models: p.models }));
    }
    const ocHasRegionProviders = [...ocRecs.values()].some((r) => !!r.arenaRegion);
    for (const p of providers) {
      const namespace = "managed-" + String(p.id).replace(/[^A-Za-z0-9_-]/g, "-");
      deleteRuntimeModelsForNamespace(this.runtimeModels, namespace);
      const apiKey = ocKeys.get(p) || "";
      let base;
      try { base = this.configuredRuntimeBase({ baseUrl: p.baseUrl, apiKey, protocol: p.protocol }); }
      catch { continue; }
      const rec = ocRecs.get(p);
      if (rec.arenaLegacyWhole && ocHasRegionProviders) continue;
      const groupName = String(p.name || p.baseUrl).trim();
      const sameBase = String(p.baseUrl).trim().replace(/\/+$/, "") === curBase;
      const metaMap = p.modelMeta && typeof p.modelMeta === "object" ? p.modelMeta : {};
      for (const rawModelId of [...new Set(p.models.map((m) => String(m || "").trim()).filter(Boolean))]) {
        const id = encodedModelId(namespace, rawModelId);
        const mMeta = metaMap[rawModelId];
        const mOff = mMeta?.official && typeof mMeta.official === "object" ? mMeta.official : null;
        // AllDe context-default-dsh: 未在模型设置里填窗口时按 dsh 目录（端点 + 模型 id）取值，查不到用 dsh 回退值；用户填写的值（metaMap）仍优先，但不超过模型物理硬上限 maxContextWindow
        const config2 = ocApplyManagedModelMeta({ ...base, model: rawModelId, providerKey: namespace, providerName: groupName, arenaKind: mOff?.arenaKind || rec.arenaKind, upstreamModel: mOff?.upstreamModel, imageInput: true, contextWindow: dshDefaultContextWindow(rawModelId, base.baseUrl), maxContextWindow: mOff?.maxContextWindow ?? dshCatalogMaxContextWindow(rawModelId, base.baseUrl), ...ocDshOutputFields(base, rawModelId) }, mMeta);
        this.runtimeModels.set(id, config2);
        if (defaultIndex < 0 && sameBase && rawModelId === curModel) defaultIndex = out.length;
        const rate = ocResolveModelRate({ modelId: rawModelId, upstreamModel: mOff?.upstreamModel, arenaKind: mOff?.arenaKind || rec.arenaKind, providerName: groupName, providerId: p.id, official: mOff, pricing: mOff?.pricing, description: mOff?.arenaDesc });
        const tipParts = [`${rawModelId} \xB7 ${groupName}`];
        if (rec.badge) tipParts.push(rec.badge);
        if (mOff?.arenaKind) tipParts.push(`来源分类：${arenaCategoryLabel(mOff.arenaKind)}${mOff.arenaReady === false ? "（未就绪）" : ""}`);
        if (mOff?.upstreamModel && mOff.upstreamModel !== rawModelId) tipParts.push(`上游模型：${mOff.upstreamModel}`);
        if (rate) tipParts.push(rate.free ? "计费：免费" : `倍率：${rate.badge}`);
        if (mOff?.pricing) {
          if (!mOff.pricing.isFree) tipParts.push(`计费：输入 $${mOff.pricing.inputPerM ?? "?"}/M · 输出 $${mOff.pricing.outputPerM ?? "?"}/M`);
          else if (!rate) tipParts.push("计费：免费模型 ($0)");
        } else if (/:free$/i.test(rawModelId) && !rate) {
          tipParts.push("计费：免费模型 (:free)");
        }
        out.push({
          id,
          name: String(metaMap[rawModelId]?.name || "").trim() || rawModelId,
          family: rawModelId,
          version: "configured",
          tooltip: tipParts.join(" | "),
          detail: groupName,
          ...(rate ? { infoText: { rateBadge: rate.badge, rateFree: rate.free }, ...(Number.isFinite(rate.numeric) ? { multiplierNumeric: rate.numeric } : {}) } : {}),
          maxInputTokens: config2.contextWindow,
          maxOutputTokens: config2.maxOutputTokens ?? Math.max(4096, Math.floor(config2.contextWindow / 4)),
          capabilities: { toolCalling: true, imageInput: config2.imageInput !== false },
          configurationSchema: modelConfigurationSchema(config2),
          isBYOK: true,
          isDefault: false,
          isUserSelectable: true,
          _alldeRuntimeConfig: config2,
          _alldeProviderOrder: out.length,
          _alldeProviderGroup: groupName
        });
      }
    }
    if (out.length) out[defaultIndex < 0 ? 0 : defaultIndex].isDefault = true;
    // AllDe: 模型分组作为独立模型列在最前面；上下文 / 输出 / 图片取分组设置，没设置时取成员里最保守的值
    this.modelGroupIds = /* @__PURE__ */ new Map();
    const groupEntries = [];
    for (const group of ocLoadModelGroups(this.context)) {
      const infos = this.groupMemberInfos(group);
      if (!infos.length) continue;
      const display = ocModelGroupDisplayName(group);
      const id = encodedModelId("group-" + String(group.id).replace(/[^A-Za-z0-9_-]/g, "-"), display);
      const effective = infos.map((i) => ocGroupApplyParams(i.config2, group, i.member));
      const cw = Number(group.params?.contextWindow) > 0 ? Math.floor(Number(group.params.contextWindow)) : Math.min(...effective.map((c) => c.contextWindow || DSH_FALLBACK_CONTEXT_WINDOW));
      const outs = effective.map((c) => c.maxOutputTokens ?? Math.max(4096, Math.floor((c.contextWindow || DSH_FALLBACK_CONTEXT_WINDOW) / 4)));
      const maxOut = Number(group.params?.maxTokens) > 0 ? Math.floor(Number(group.params.maxTokens)) : Math.min(...outs);
      const image = group.params?.image === true || group.params?.image === false ? group.params.image : effective.some((c) => c.imageInput !== false);
      const derived = ocGroupDerive(group, infos);
      this.modelGroupIds.set(id, group.id);
      groupEntries.push({
        id,
        name: display,
        family: display,
        version: "group",
        tooltip: `${display} \xB7 分组「${group.name || display}」\xB7 ${infos.length} 个模型，额度用尽或限流时按排名自动换下一个`,
        detail: `分组${group.vendor ? ` \xB7 ${group.vendor}` : ""} \xB7 ${infos.length} 个模型`,
        maxInputTokens: cw,
        maxOutputTokens: maxOut,
        capabilities: { toolCalling: true, imageInput: image },
        configurationSchema: ocGroupSchema(group, derived, infos),
        isBYOK: true,
        isDefault: false,
        isUserSelectable: true,
        _alldeProviderOrder: -1,
        _alldeProviderGroup: "模型分组"
      });
    }
    out.unshift(...groupEntries);
    return out;
  }
  async provideLanguageModelChatInformation(options, token) {
    // AllDe: 记录每个模型所属供应商（与对话框模型下拉的分组一致），团队协作的模型选择按它分组
    const list = await this._ocProvideLanguageModelChatInformation(options, token);
    try { const reg = globalThis.__ocModelGroups ??= new Map(); for (const m of list || []) reg.set(m.id, String(m._alldeProviderGroup || m.detail || "")); } catch {}
    try { const sch = globalThis.__ocModelSchemas ??= new Map(); for (const m of list || []) sch.set(m.id, m.configurationSchema || null); } catch {} // collab-modelcfg-20261126: 团队协作成员编辑器读模型自己的强度 / 额外配置
    return list;
  }
  async _ocProvideLanguageModelChatInformation(options, token) {
    const configuration = options?.configuration;
    if (this.providerMode === "api" && (!configuration || !stringValue(configuration.baseUrl))) {
      return this.provideManagedProviderModels(); // AllDe: 提供商管理窗口中的供应商与模型
    }
    const base = this.configuredRuntimeBase(configuration);
    const providerKey = providerFingerprint(base, await this.getProviderFingerprintSalt());
    const modelNamespace = providerKey;
    const manualModelIds = parseManualModelIds(configuration?.modelIds);
    let discoveredModels;
    try {
      discoveredModels = await this.discoverModels(base, token, manualModelIds);
    } catch (error2) {
      const cached2 = this.discoveredModelCache.get(modelNamespace);
      if (!cached2) throw error2;
      discoveredModels = cached2;
    }
    if (discoveredModels.length === 0) {
      const cached2 = this.discoveredModelCache.get(modelNamespace);
      if (!cached2?.length) return [];
      discoveredModels = cached2;
    } else {
      this.discoveredModelCache.set(modelNamespace, discoveredModels);
      if (this.discoveredModelCache.size > 64) {
        const oldestKey = this.discoveredModelCache.keys().next().value;
        if (oldestKey !== void 0) {
          this.discoveredModelCache.delete(oldestKey);
        }
      }
    }
    deleteRuntimeModelsForNamespace(this.runtimeModels, modelNamespace);
    return discoveredModels.map((discoveredModel, index) => {
      const rawModelId = discoveredModel.id;
      let id = encodedModelId(modelNamespace, rawModelId);
      let suffix = 2;
      while (this.runtimeModels.has(id)) {
        id = encodedModelId(`${modelNamespace}-${suffix}`, rawModelId);
        suffix += 1;
      }
      const discoveredReasoningEfforts = discoveredModel.reasoningEfforts?.length ? [...discoveredModel.reasoningEfforts] : [...base.reasoningEfforts];
      const reasoningEfforts = base.codex ? codexReasoningEfforts(discoveredReasoningEfforts) : discoveredReasoningEfforts;
      if (base.codex && !reasoningEfforts.length) reasoningEfforts.push(...codexReasoningEfforts(base.reasoningEfforts));
      const reasoningEffort = base.codex ? codexReasoningFallback(discoveredModel.defaultReasoningEffort ?? base.reasoningEffort, reasoningEfforts) : discoveredModel.defaultReasoningEffort ?? (base.reasoningEffort && reasoningEfforts.includes(base.reasoningEffort) ? base.reasoningEffort : reasoningEfforts[0]);
      const serviceTiers = discoveredModel.serviceTiers !== void 0 ? discoveredModel.serviceTiers : base.serviceTiers;
      const config2 = {
        ...base,
        model: rawModelId,
        providerKey,
        arenaKind: discoveredModel.arenaKind,
        upstreamModel: discoveredModel.upstreamModel,
        // AllDe context-default-dsh: 发现值 > 用户在配置里填的窗口 > dsh 目录（端点 + 模型 id）> dsh 回退值
        contextWindow: discoveredModel.contextWindow ?? (!base.codex && optionalInteger(configuration?.contextWindow, 1024, 1e7) !== void 0 ? base.contextWindow : dshDefaultContextWindow(rawModelId, base.baseUrl)),
        maxContextWindow: discoveredModel.maxContextWindow ?? dshCatalogMaxContextWindow(rawModelId, base.baseUrl),
        // AllDe context-compaction-dsh PART A: Codex 不变；其他见 ocDshOutputFields（用户 > 发现 > dsh 目录 > 32768）
        ...base.codex ? { maxOutputTokens: discoveredModel.maxOutputTokens ?? base.maxOutputTokens, maxOutputTokensExplicit: discoveredModel.maxOutputTokens !== void 0 || base.maxOutputTokensExplicit === true } : ocDshOutputFields(base, rawModelId, discoveredModel.maxOutputTokens),
        reasoningEffort,
        reasoningEfforts,
        serviceTier: serviceTiers?.length ? discoveredModel.defaultServiceTier ?? "default" : void 0,
        serviceTiers,
        imageInput: discoveredModel.imageInput !== false,
        description: discoveredModel.description ?? base.description
      };
      this.runtimeModels.set(id, config2);
      const visibleText = (text2) => (text2 ?? "").replace(/(?:https?:\/\/|data:)[^\s<>）)]+/gi, "").replace(/\s*·\s*·/g, " \xB7 ").replace(/^[\s·,;：:-]+|[\s·,;：:-]+$/g, "").trim().slice(0, 160);
      const visibleName = visibleText(discoveredModel.name) || "API \u6A21\u578B";
      const sourceLabel = base.codex ? "Codex" : "API \u6A21\u578B";
      const rate = ocResolveModelRate({ modelId: rawModelId, upstreamModel: discoveredModel.upstreamModel, arenaKind: discoveredModel.arenaKind, providerName: sourceLabel, official: discoveredModel.rateBadge ? { rateBadge: discoveredModel.rateBadge, rateFree: discoveredModel.rateFree } : null, pricing: discoveredModel.pricing, description: discoveredModel.description });
      const rateNote = rate ? (rate.free ? " \xB7 \u514D\u8D39" : ` \xB7 \u500D\u7387 ${rate.badge}`) : "";
      const priceNote = discoveredModel.pricing ? (discoveredModel.pricing.isFree ? (rate ? "" : " \xB7 \u514D\u8D39") : ` \xB7 $${discoveredModel.pricing.inputPerM ?? "?"}/$${discoveredModel.pricing.outputPerM ?? "?"}`) : "";
      return {
        id,
        name: visibleName,
        family: rawModelId,
        version: "configured",
        tooltip: (visibleText(discoveredModel.description) || visibleText(base.description) || `${visibleText(rawModelId) || "API \u6A21\u578B"} \xB7 ${sourceLabel}`) + rateNote + priceNote,
        detail: sourceLabel,
        ...(rate ? { infoText: { rateBadge: rate.badge, rateFree: rate.free }, ...(Number.isFinite(rate.numeric) ? { multiplierNumeric: rate.numeric } : {}) } : {}),
        maxInputTokens: config2.contextWindow,
        // Generic API providers always carry an explicit output budget from
        // DEFAULT_API_MAX_OUTPUT_TOKENS; this fallback only covers Codex models.
        maxOutputTokens: config2.maxOutputTokens ?? Math.max(4096, Math.floor(config2.contextWindow / 4)),
        capabilities: { toolCalling: true, imageInput: config2.imageInput },
        configurationSchema: modelConfigurationSchema(config2),
        isBYOK: true,
        isDefault: false,
        isUserSelectable: true,
        _alldeRuntimeConfig: config2,
        _alldeProviderOrder: index
      };
    });
  }
  async provideTokenCount(_model, input, token) {
    if (token.isCancellationRequested) throw new vscode16.CancellationError();
    const text2 = typeof input === "string" ? input : Array.isArray(input?.content) ? input.content.map((part) => textFromPart(part) ?? JSON.stringify(part)).join("\n") : String(input ?? "");
    return Math.max(1, Math.ceil(text2.length / 4));
  }
  async provideLanguageModelChatResponse(model, messages2, options, progress, token) {
    const ocOff = globalThis.__ocDisabledTools;
    if (ocOff?.size && Array.isArray(options?.tools)) options = { ...options, tools: options.tools.filter((t) => !ocOff.has(t?.name)) }; // AllDe: 工具窗口中禁用的工具不发给模型
    const baseConfig = model?._alldeRuntimeConfig ?? await this.resolveRuntimeModel(typeof model?.id === "string" ? model.id : void 0);
    if (!baseConfig) {
      throw new Error("The selected AllDe API provider is no longer available. Refresh the provider or select another model.");
    }
    const config2 = resolveRequestConfig(baseConfig, objectValue(options?.modelConfiguration));
    if (!options?.ocUsageTracked) {
      // 每次实际调用模型时后台按节流刷新一次模型目录与能力，不阻塞当前对话请求
      if (this.providerMode === "api") {
        void ocTriggerProviderAutoRefresh(this.context, { minIntervalMs: 30e3, includeDiscovery: false }).catch(() => void 0);
      }
      const ocStartedAt = Date.now();
      const ocInEst = Math.max(1, estimatedTokens(messages2));
      let ocOutChars = 0;
      const ocBaseProgress = progress;
      const ocCountProgress = new Proxy({}, {
        get: (_, prop) => prop === "report" ? (part) => {
          try {
            if (part && typeof part.value === "string") ocOutChars += part.value.length;
            else if (part instanceof vscode16.LanguageModelToolCallPart) ocOutChars += JSON.stringify(part.input ?? {}).length + (part.name?.length || 0);
          } catch {}
          return ocBaseProgress.report(part);
        } : typeof ocBaseProgress[prop] === "function" ? ocBaseProgress[prop].bind(ocBaseProgress) : ocBaseProgress[prop],
        has: (_, prop) => prop in ocBaseProgress
      });
      try {
        const res = await this.provideLanguageModelChatResponse(model, messages2, { ...options, ocUsageTracked: true }, ocCountProgress, token);
        recordAllDeModelUsage({
          baseUrl: config2.baseUrl,
          codex: !!config2.codex,
          model: config2.model,
          ok: true,
          latencyMs: Date.now() - ocStartedAt,
          inputTokens: ocInEst,
          outputTokens: Math.max(1, Math.ceil(ocOutChars / 3.6))
        });
        return res;
      } catch (err) {
        if (!token?.isCancellationRequested) {
          recordAllDeModelUsage({
            baseUrl: config2.baseUrl,
            codex: !!config2.codex,
            model: config2.model,
            ok: false,
            latencyMs: Date.now() - ocStartedAt,
            inputTokens: ocInEst,
            outputTokens: Math.ceil(ocOutChars / 3.6)
          });
        }
        throw err;
      }
    }
    // gemini-schema-20261125: Gemini 系目标（含 反重力/Antigravity 代理）只收 OpenAPI 子集的工具 schema。识别得出的目标直接改写；
    // 识别不出时先按原样发，上游以 schema 理由拒收（且还没有任何输出）时改写后重试一次，并按「提供商:模型」记住。
    if (Array.isArray(options?.tools) && options.tools.length && !options.ocGeminiSchemas) {
      const ocGeminiKey = `${config2.providerKey}:${config2.model}`;
      this.ocGeminiSchemaRoutes ??= /* @__PURE__ */ new Set();
      let ocGemini = this.ocGeminiSchemaRoutes.has(ocGeminiKey) || isGeminiStyleTarget({ model: config2.model, upstreamModel: config2.upstreamModel, arenaKind: config2.arenaKind, baseUrl: config2.baseUrl, providerName: config2.providerName ?? config2.name ?? config2.label });
      if (!ocGemini) {
        let ocReported = false;
        const ocTrackBase = progress;
        const tracking = new Proxy({}, { get: (_, prop) => prop === "report" ? (part) => { ocReported = true; return ocTrackBase.report(part); } : typeof ocTrackBase[prop] === "function" ? ocTrackBase[prop].bind(ocTrackBase) : ocTrackBase[prop], has: (_, prop) => prop in ocTrackBase });
        try {
          return await this.provideLanguageModelChatResponse(model, messages2, { ...options, ocGeminiSchemas: "original" }, tracking, token);
        } catch (error) {
          if (ocReported || token.isCancellationRequested || !isToolSchemaRejection(error)) throw error;
          if (this.ocGeminiSchemaRoutes.size >= 64) this.ocGeminiSchemaRoutes.delete(this.ocGeminiSchemaRoutes.values().next().value);
          this.ocGeminiSchemaRoutes.add(ocGeminiKey);
          console.warn(`[allde] ${config2.model} rejected tool schemas (${String(error?.message ?? error).slice(0, 200)}); retrying with Gemini-compatible schemas`);
          ocGemini = true;
        }
      }
      const ocOriginalSchemas = new Map(options.tools.map((tool) => [tool?.name, tool?.inputSchema]));
      options = { ...options, ocGeminiSchemas: "gemini", tools: options.tools.map((tool) => ({ ...tool, name: tool.name, description: tool.description, inputSchema: geminiToolSchema(tool.inputSchema) })) };
      const ocInner = progress;
      progress = new Proxy({}, { get: (_, prop) => prop === "report" ? (part) => {
        if (part instanceof vscode16.LanguageModelToolCallPart && ocOriginalSchemas.has(part.name)) {
          const input = restoreGeminiArguments(ocOriginalSchemas.get(part.name), part.input);
          if (input !== part.input) part = new vscode16.LanguageModelToolCallPart(part.callId, part.name, input);
        }
        return ocInner.report(part);
      } : typeof ocInner[prop] === "function" ? ocInner[prop].bind(ocInner) : ocInner[prop], has: (_, prop) => prop in ocInner });
    }
    const headers = { "content-type": "application/json", accept: "text/event-stream" };
    if (config2.apiKey?.trim()) headers.authorization = `Bearer ${config2.apiKey.trim()}`;
    ocParamRunFields(config2); // model-param-config-20261208: 必填没填 / 值不对时不发送
    if (config2.ocParamHeaders) for (const [k, v] of Object.entries(config2.ocParamHeaders)) headers[k] = String(v);
    const rawTools = Array.isArray(options?.tools) ? options.tools : [];
    const toolChoice = rawTools.length ? options?.toolMode === vscode16.LanguageModelChatToolMode.Required ? "required" : "auto" : void 0;
    const autoKey = `${config2.providerKey}:${config2.model}`;
    const autoProtocol = config2.protocol === "auto";
    const blockedUntil = this.unsupportedResponsesRoutes.get(autoKey);
    if (blockedUntil !== void 0 && blockedUntil <= Date.now()) this.unsupportedResponsesRoutes.delete(autoKey);
    if (config2.protocol === "openai-responses" || autoProtocol && !(blockedUntil && blockedUntil > Date.now())) {
      try {
        const reasoning = config2.thinking === "disabled" ? {} : {
          ...config2.reasoningEffort ? { effort: config2.reasoningEffort } : {},
          ...config2.reasoningSummary ? { summary: config2.reasoningSummary } : {},
          ...config2.reasoningContext ? { context: config2.reasoningContext } : {},
          ...config2.reasoningMode ? { mode: config2.reasoningMode } : {}
        };
        const promptCacheOptions = {
          ...config2.promptCacheMode ? { mode: config2.promptCacheMode } : {},
          ...config2.promptCacheTtl ? { ttl: config2.promptCacheTtl } : {}
        };
        const responseTools = rawTools.map((tool) => ({
          type: "function",
          name: tool.name,
          description: tool.description ?? "",
          parameters: tool.inputSchema ?? { type: "object", properties: {} },
          strict: false
        }));
        const extra2 = safeExtraBody(config2.extraBody);
        const extraText = objectValue(extra2.text);
        delete extra2.text;
        const body2 = {
          ...extra2,
          model: config2.model,
          input: toResponsesInput(messages2),
          ...ocUserMaxOutputTokens(config2) !== void 0 ? { max_output_tokens: ocDshOutputCap(config2, ocUserMaxOutputTokens(config2), { input: toResponsesInput(messages2), tools: responseTools }) } : {},
          ...Object.keys(reasoning).length ? { reasoning } : {},
          ...config2.verbosity || extraText ? { text: { ...extraText ?? {}, ...config2.verbosity ? { verbosity: config2.verbosity } : {} } } : {},
          ...config2.temperature !== void 0 ? { temperature: config2.temperature } : {},
          ...config2.topP !== void 0 ? { top_p: config2.topP } : {},
          ...config2.parallelToolCalls !== void 0 ? { parallel_tool_calls: config2.parallelToolCalls } : {},
          ...config2.maxToolCalls !== void 0 ? { max_tool_calls: config2.maxToolCalls } : {},
          ...config2.serviceTier && config2.serviceTier !== "default" ? { service_tier: config2.serviceTier } : {},
          ...config2.store !== void 0 ? { store: config2.store } : {},
          ...config2.truncation ? { truncation: config2.truncation } : {},
          ...config2.promptCacheKey ? { prompt_cache_key: config2.promptCacheKey } : {},
          ...Object.keys(promptCacheOptions).length ? { prompt_cache_options: promptCacheOptions } : {},
          ...config2.promptCacheRetention ? { prompt_cache_retention: config2.promptCacheRetention } : {},
          ...config2.safetyIdentifier ? { safety_identifier: config2.safetyIdentifier } : {},
          ...config2.requestMetadata ? { metadata: config2.requestMetadata } : {},
          ...responseTools.length ? { tools: responseTools, tool_choice: toolChoice } : {},
          stream: true
        };
        // collab-stream: 以前这里是非流式请求（等整段回复生成完才一次性交出，思考计时为 0），现在与 Codex 一样走流式
        const responsesUrl = ocWithParamQuery(normalizeResponsesUrl(config2.baseUrl), config2.ocParamQuery);
        const responsesBody = JSON.stringify(body2);
        await runStreamWithResponseCache(
          { url: responsesUrl, headers, body: responsesBody, requestCacheable: isResponsesRequestCacheable(body2.input) },
          progress,
          token,
          async (targetProgress) => {
            const response = await fetchStreamWithRetries(responsesUrl, { method: "POST", headers, body: responsesBody }, token, config2.timeoutMs, config2.retries, "Responses endpoint");
            const ocFinish = await emitResponsesStream(response, targetProgress, token, { firstMs: config2.firstTokenTimeoutMs, idleMs: config2.idleTimeoutMs });
            if (ocFinish) {
              targetProgress.ocNoCache?.();
              ocMarkTruncated(progress, ocFinish);
            }
          }
        );
        if (autoProtocol) this.unsupportedResponsesRoutes.delete(autoKey);
        return;
      } catch (error2) {
        if (!autoProtocol || !isUnsupportedRouteError(error2) || token.isCancellationRequested) throw error2;
        if (this.unsupportedResponsesRoutes.size >= 64) this.unsupportedResponsesRoutes.delete(this.unsupportedResponsesRoutes.keys().next().value);
        this.unsupportedResponsesRoutes.set(autoKey, Date.now() + 5 * 6e4);
      }
    }
    if (config2.protocol === "anthropic-messages") {
      if (config2.apiKey?.trim()) headers["x-api-key"] = config2.apiKey.trim();
      headers["anthropic-version"] = ANTHROPIC_API_VERSION;
      if (safeExtraBody(config2.extraBody)?.speed === "fast") headers["anthropic-beta"] = "fast-mode-2026-02-01"; // AllDe fast-probe
      const anthropicTools = rawTools.map((tool) => ({
        name: tool.name,
        description: tool.description ?? "",
        input_schema: tool.inputSchema ?? { type: "object", properties: {} }
      }));
      const effort = config2.thinking !== "disabled" && config2.reasoningEffort && config2.reasoningEffort !== "none" && config2.reasoningEffort !== "minimal" ? config2.reasoningEffort : void 0;
      const extra2 = safeExtraBody(config2.extraBody);
      // unlimit-2: max_tokens = user value > model's own limit > 128000; thinking budget stays below max_tokens
      const anthropicBody = (maxOutputTokens2) => {
        const thinkingBudget = effort ? Math.max(1024, Math.min(ocAnthropicThinkingBudget(effort), maxOutputTokens2 - 1024)) : 0;
        return {
          ...extra2,
          ...config2.ocExtraServiceTier ? { service_tier: config2.ocExtraServiceTier } : {},
          model: config2.model,
          messages: toAnthropicChatMessages(messages2).messages,
          max_tokens: maxOutputTokens2,
          ...thinkingBudget >= 1024 && thinkingBudget < maxOutputTokens2 ? { thinking: { type: "enabled", budget_tokens: thinkingBudget } } : {},
          ...anthropicTools.length ? { tools: anthropicTools, tool_choice: { type: toolChoice === "required" ? "any" : "auto" } } : {},
          stream: true
        };
      };
      // collab-stream: 以前这里是非流式请求（整段生成完才交出），现在 stream:true 逐段交出思考 / 正文 / 工具调用
      const anthropicUrl = ocWithParamQuery(normalizeAnthropicMessagesUrl(config2.baseUrl), config2.ocParamQuery);
      const sendAnthropic = (body3) => fetchStreamWithRetries(
        anthropicUrl,
        { method: "POST", headers, body: JSON.stringify(body3) },
        token,
        0, // unlimit-2: no client timeout, long outputs are not cut off (cancellation still aborts)
        config2.retries,
        "Anthropic Messages endpoint"
      );
      const maxOutputTokens = ocDshOutputCap(config2, ocAnthropicMaxOutputTokens(config2), { messages: toAnthropicChatMessages(messages2).messages, tools: anthropicTools });
      const firstBody = anthropicBody(maxOutputTokens);
      await runStreamWithResponseCache(
        { url: anthropicUrl, headers, body: JSON.stringify(firstBody), requestCacheable: isAnthropicRequestCacheable(firstBody.messages) },
        progress,
        token,
        async (targetProgress) => {
          let response;
          try {
            response = await sendAnthropic(firstBody);
          } catch (error2) {
            const limit = token.isCancellationRequested ? void 0 : ocAnthropicLimitFromError(error2, maxOutputTokens);
            if (limit === void 0) throw error2;
            response = await sendAnthropic(anthropicBody(limit));
          }
          const ocFinish = await emitAnthropicMessagesStream(response, targetProgress, token, { firstMs: config2.firstTokenTimeoutMs, idleMs: config2.idleTimeoutMs });
          if (ocFinish) {
            targetProgress.ocNoCache?.();
            ocMarkTruncated(progress, ocFinish);
          }
        }
      );
      return;
    }
    const chatTools = rawTools.map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description ?? "",
        parameters: tool.inputSchema ?? { type: "object", properties: {} }
      }
    }));
    const deepSeekThinking = config2.deepSeek && config2.thinking !== "disabled";
    const extra = safeExtraBody(config2.extraBody);
    const chatMessages = toOpenAIMessages(messages2, { preserveReasoningContent: deepSeekThinking });
    const availableOutputTokens = config2.deepSeek ? config2.contextWindow - estimatedTokens({ messages: chatMessages, tools: chatTools }) - 1024 : void 0;
    if (availableOutputTokens !== void 0 && availableOutputTokens < 1) {
      throw new Error("The DeepSeek request exceeds the configured context window after reserving response space.");
    }
    // unlimit-2: generic endpoints get max_tokens only when the user set it; official DeepSeek keeps its model maximum bounded by the window
    const chatMaxOutputTokens = config2.deepSeek ? config2.maxOutputTokens : ocUserMaxOutputTokens(config2);
    const requestMaxOutputTokens = chatMaxOutputTokens !== void 0 ? availableOutputTokens === void 0 ? ocDshOutputCap(config2, chatMaxOutputTokens, { messages: chatMessages, tools: chatTools }) : Math.min(chatMaxOutputTokens, availableOutputTokens) : void 0;
    const body = {
      ...extra,
      ...config2.ocExtraServiceTier ? { service_tier: config2.ocExtraServiceTier } : {},
      model: config2.model,
      messages: chatMessages,
      ...requestMaxOutputTokens !== void 0 ? { max_tokens: requestMaxOutputTokens } : {},
      ...config2.deepSeek && config2.thinking ? { thinking: { type: config2.thinking } } : {},
      ...config2.reasoningEffort && (config2.deepSeek ? deepSeekThinking : config2.thinking !== "disabled") ? { reasoning_effort: config2.reasoningEffort } : {},
      ...!deepSeekThinking && config2.temperature !== void 0 ? { temperature: config2.temperature } : {},
      ...!deepSeekThinking && config2.topP !== void 0 ? { top_p: config2.topP } : {},
      ...config2.responseFormat ? { response_format: config2.responseFormat } : {},
      ...config2.stop ? { stop: config2.stop } : {},
      ...config2.seed !== void 0 ? { seed: config2.seed } : {},
      ...!deepSeekThinking && config2.presencePenalty !== void 0 ? { presence_penalty: config2.presencePenalty } : {},
      ...!deepSeekThinking && config2.frequencyPenalty !== void 0 ? { frequency_penalty: config2.frequencyPenalty } : {},
      ...chatTools.length ? { tools: chatTools, ...!deepSeekThinking ? { tool_choice: toolChoice } : {} } : {},
      stream: true
    };
    const chatUrl = ocWithParamQuery(normalizeChatCompletionsUrl(config2.baseUrl), config2.ocParamQuery);
    const chatBody = JSON.stringify(body);
    await runStreamWithResponseCache(
      { url: chatUrl, headers, body: chatBody, requestCacheable: isChatCompletionsRequestCacheable(body.messages) },
      progress,
      token,
      async (targetProgress) => {
        // max-tokens-fallback: 服务端声明的输出上限小于 max_tokens 时去掉 max_tokens 重试一次
        const sendChat = (b) => fetchStreamWithRetries(chatUrl, { method: "POST", headers, body: b }, token, config2.timeoutMs, config2.retries, "Chat Completions endpoint");
        let response;
        try {
          response = await sendChat(chatBody);
        } catch (error) {
          if (body.max_tokens === void 0 || !/max_tokens|max_output_tokens|output limit/i.test(String(error?.message ?? error))) throw error;
          const { max_tokens: _dropped, ...rest } = body;
          response = await sendChat(JSON.stringify(rest));
        }
        // AllDe p29: finish_reason=length 时标记截断（且不缓存）
        const ocFinish = await emitChatCompletionStream(response, targetProgress, token, { firstMs: config2.firstTokenTimeoutMs, idleMs: config2.idleTimeoutMs });
        if (ocFinish) {
          targetProgress.ocNoCache?.();
          ocMarkTruncated(progress, ocFinish);
        }
      }
    );
  }
  dispose() {
    this.desktopModels?.dispose();
    this.changeEmitter.dispose();
  }
};
// AllDe: 通过 VS Code 语言模型接口使用分组时，成员在输出前因额度 / 限流失败就换排名下一个候选；普通错误直接报出
var ocProvideChatResponseOriginal = AllDeLanguageModelProvider.prototype.provideLanguageModelChatResponse;
AllDeLanguageModelProvider.prototype.provideLanguageModelChatResponse = async function(model, messages2, options, progress, token) {
  const modelId = typeof model?.id === "string" ? model.id : "";
  if (!modelId || this.providerMode !== "api" || model?._alldeRuntimeConfig || !(this.lookupModelGroupId(modelId) || /(^|\/)group-[^/]*::/.test(modelId))) {
    return ocProvideChatResponseOriginal.call(this, model, messages2, options, progress, token);
  }
  const tried = /* @__PURE__ */ new Set();
  const requestedConfiguration = objectValue(options?.modelConfiguration);
  let lastError;
  for (; ; ) {
    const config2 = await this.resolveRuntimeModel(modelId, requestedConfiguration, { exclude: tried });
    if (!config2) throw new Error(this.lastModelGroupError || "模型分组里没有可用的模型。请在「模型提供商」里检查分组成员。");
    if (config2.groupAllCooling) throw Object.assign(new Error(config2.groupExhaustedMessage), lastError ? { cause: lastError } : {});
    if (tried.has(config2.groupMemberKey)) throw lastError ?? new Error("模型分组里的模型都失败了。");
    tried.add(config2.groupMemberKey);
    // 成员按自己的强度 / 额外配置发请求（分组的选项已换算成该成员的选项）
    const memberOptions = { ...options, modelConfiguration: config2.groupMemberConfiguration ?? {} };
    let emitted = false;
    const watched = { __ocOuter: progress, report: (part) => { // AllDe p29: __ocOuter 传递截断标记
      emitted = true;
      progress.report(part);
    } };
    try {
      await ocProvideChatResponseOriginal.call(this, { ...model, _alldeRuntimeConfig: config2 }, messages2, memberOptions, watched, token);
      globalThis.__alldeModelGroupMark.succeeded(config2.groupMemberKey);
      return;
    } catch (error2) {
      if (token?.isCancellationRequested) throw error2;
      const marked = globalThis.__alldeModelGroupMark.failed(config2.groupMemberKey, error2 instanceof Error ? error2.message : String(error2), error2);
      if (!marked || emitted) throw error2;
      lastError = error2;
    }
  }
};
// AllDe p29: 输出达到长度上限时自动续写（不限次数，直到模型自然结束）：把已输出的正文作为 assistant 消息，再请模型从断点继续；
// 仍被截断、已产生工具调用或没有正文可续时，在输出末尾显示「（输出达到长度上限，已截断）」
var OC_CONTINUE_PROMPT = "Your previous reply was cut off because it hit the output length limit. Continue exactly where it stopped: do not repeat anything already written, do not restart, and do not add any preamble or commentary. If you stopped inside a code block, continue inside that code block.";
var ocProvideChatResponseGrouped = AllDeLanguageModelProvider.prototype.provideLanguageModelChatResponse;
AllDeLanguageModelProvider.prototype.provideLanguageModelChatResponse = async function(model, messages2, options, progress, token) {
  let partialText = "";
  for (let round = 0; ; round += 1) {
    let roundText = "";
    let sawToolCall = false;
    const tracker = {
      report: (part) => {
        if (part instanceof vscode16.LanguageModelTextPart && typeof part.value === "string") roundText += part.value;
        else if (part instanceof vscode16.LanguageModelToolCallPart) sawToolCall = true;
        progress.report(part);
      }
    };
    const history = round === 0 ? messages2 : [...messages2, vscode16.LanguageModelChatMessage.Assistant(partialText), vscode16.LanguageModelChatMessage.User(OC_CONTINUE_PROMPT)];
    await ocProvideChatResponseGrouped.call(this, model, history, options, tracker, token);
    if (!tracker.__ocTruncated) return;
    partialText += roundText;
    if (sawToolCall || !roundText.trim() || token?.isCancellationRequested) {
      if (!token?.isCancellationRequested) progress.report(new vscode16.LanguageModelTextPart(`\n\n${OC_TRUNCATION_NOTICE}`));
      return;
    }
  }
};
// hark-duty-asmodel-20261127: 正在值守的 AI 就是一个普通模型：本机起一个 OpenAI 兼容接口（/v1/chat/completions），请求排队交给那个 AI，
// 它 duty_report(done) 交付的文字就是模型回复。Chat、团队成员都走各自原本的流程，显示与普通模型完全一样。并行 1。
import * as ocDutyHttp from "node:http";
import { randomBytes as ocDutyRandom } from "node:crypto";
var ocDutySecret = ocDutyRandom(24).toString("hex");
var ocDutyServerReady = null;
function ocDutyCleanDesc(desc, max = 160) {
  const clean = String(desc || "").replace(/Task Planning Priority:[\s\S]*?(?:before concluding\.|acknowledged revisions for later updates\.)\s*/gi, "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const m = clean.slice(0, max + 1).match(/^.+?(?:[。！？!?]|\.(?=\s|$))/);
  return m && m[0].length >= 24 ? m[0].trim() : clean.slice(0, max - 1).trim() + "…";
}
function ocDutyParamSummary(schema) {
  if (!schema || typeof schema !== "object") return "（无）";
  const props = schema.properties && typeof schema.properties === "object" ? schema.properties : {};
  const req = new Set(Array.isArray(schema.required) ? schema.required : []);
  const keys = Object.keys(props);
  if (!keys.length) return "（无）";
  const fmtProp = (k, p, isReq, depth) => {
    let t = Array.isArray(p?.type) ? p.type.join("|") : (p?.type || (p?.enum ? "enum" : p?.anyOf || p?.oneOf ? "any" : ""));
    if (Array.isArray(p?.enum) && p.enum.length <= 6) t = p.enum.map((v) => JSON.stringify(v)).join("|");
    else if (t === "array" && p?.items) {
      if (depth < 1 && p.items.properties && typeof p.items.properties === "object") {
        const ir = new Set(Array.isArray(p.items.required) ? p.items.required : []);
        const sub = Object.keys(p.items.properties).slice(0, 8).map((sk) => fmtProp(sk, p.items.properties[sk], ir.has(sk), depth + 1)).join(", ");
        t = `{${sub}}[]`;
      } else if (p.items.type) t = `${p.items.type}[]`;
    } else if (depth < 1 && t === "object" && p?.properties && typeof p.properties === "object") {
      const ir = new Set(Array.isArray(p.required) ? p.required : []);
      t = `{${Object.keys(p.properties).slice(0, 8).map((sk) => fmtProp(sk, p.properties[sk], ir.has(sk), depth + 1)).join(", ")}}`;
    }
    return k + (isReq ? "*" : "") + (t ? ":" + t : "");
  };
  return keys.map((k) => fmtProp(k, props[k] || {}, req.has(k), 0)).join(", ").slice(0, 500);
}
const OC_DUTY_MCP_OVERLAP_RE = /^(?:list_directory|find_files|search_files|read_files|read_image|apply_patch|write_files?|present_files|run_command|get_command_output|send_command_input|cancel_command|list_commands|wait|wait_result|get_diagnostics|lsp|set_todos|report_progress|send_notification|list_skills|configure_mcp|see_now|desktop_\w+|handoff|start|duty\w*|chat_\w+|allde_control|allde_ai_chat|tool_(?:search|describe|call)|bridge_\w+|claim_files|spec_mode|list_workspace_tasks|work_\w+|workflow_\w+|automation_\w+)$/;
function ocDutyToolsText(tools) { // hark-duty-tools-20261127 + duty-slim-20261129 + cache-all-20261214: 避免把 MCP tools/list 已有的工具完整重复塞进值守任务文本
  const list = (Array.isArray(tools) ? tools : []).map((t) => t?.function || t).filter((f) => f && typeof f.name === "string");
  if (!list.length) return "";
  const extra = list.filter((f) => !OC_DUTY_MCP_OVERLAP_RE.test(f.name));
  const overlapCount = list.length - extra.length;
  if (!extra.length) return overlapCount > 0 ? `\n\n（${overlapCount} 个标准 AllDe Bridge 工具已在 MCP tools/list 提供，可直接调用或通过 tool_calls 委托。）` : "";
  const lines = extra.map((f) => "- " + f.name + "\uFF1A" + ocDutyCleanDesc(f.description) + "\n  \u53C2\u6570\uFF1A" + ocDutyParamSummary(f.parameters || f.inputSchema));
  if (overlapCount > 0) lines.push(`\uFF08\u53E6\u6709 ${overlapCount} \u4E2A\u6807\u51C6 AllDe Bridge \u5DE5\u5177\u5DF2\u5728 MCP tools/list \u4E2D\u63D0\u4F9B\uFF0C\u53EF\u76F4\u63A5 MCP \u8C03\u7528\u6216\u901A\u8FC7 tool_calls \u59D4\u6258\uFF0C\u4E0D\u518D\u91CD\u590D\u5217\u51FA\u3002\uFF09`);
  return "\n\n[AllDe \u53EF\u7528\u5DE5\u5177]\uFF08\u8981\u8C03\u7528\u5C31\u5728 duty_report \u91CC\u586B tool_calls=[{name, arguments}]\uFF1B\u5E26 * \u4E3A\u5FC5\u586B\u53C2\u6570\uFF09\n" + lines.join("\n");
}
function ocDutyNormalizeAskArgs(raw) {
  const a = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {};
  const normOpt = (o, idx) => {
    if (!o || typeof o !== "object") return { id: "opt_" + (idx + 1), label: String(o ?? "选项 " + (idx + 1)) };
    const label = String(o.label ?? o.title ?? o.id ?? "选项 " + (idx + 1)).trim();
    const id = String(o.id ?? ("opt_" + (idx + 1))).trim().slice(0, 40);
    return { id, label, ...(o.description ? { description: String(o.description) } : {}), ...(o.recommended === true ? { recommended: true } : {}) };
  };
  const normQ = (q) => {
    const opts = Array.isArray(q?.options) ? q.options.map(normOpt) : [];
    const allowCustom = q?.allow_custom !== undefined ? Boolean(q.allow_custom) : q?.allowCustomResponse !== undefined ? Boolean(q.allowCustomResponse) : q?.allowFreeformInput !== undefined ? Boolean(q.allowFreeformInput) : true;
    const rec = opts.find((x) => x.recommended) || opts[0];
    if (rec && !opts.some((x) => x.recommended) && !q?.recommended_option_id) rec.recommended = true;
    return {
      question: String(q?.question || q?.header || "").trim(),
      ...(opts.length >= 2 ? { options: opts } : {}),
      ...(q?.recommendation || q?.recommendedAnswer ? { recommendation: String(q.recommendation || q.recommendedAnswer) } : {}),
      ...(q?.recommended_option_id ? { recommended_option_id: String(q.recommended_option_id) } : {}),
      allow_custom: allowCustom
    };
  };
  if (Array.isArray(a.questions) && a.questions.length === 1) return { ...(a.task_id ? { task_id: a.task_id } : {}), ...normQ(a.questions[0]) };
  if (Array.isArray(a.questions) && a.questions.length >= 2) return { ...(a.task_id ? { task_id: a.task_id } : {}), questions: a.questions.slice(0, 8).map(normQ) };
  if (typeof a.question === "string") return { ...(a.task_id ? { task_id: a.task_id } : {}), ...normQ(a) };
  return a;
}
function ocDutyCalls(list) {
  const askAliases = new Set(["ask_user", "vscode_askQuestions", "AskUserQuestion", "request_user_input"]);
  return (Array.isArray(list) ? list : []).map((c) => {
    const rawName = String(c.name || "").trim();
    const isAsk = askAliases.has(rawName) || rawName === "bridge_ask_user";
    const fnName = askAliases.has(rawName) ? "bridge_ask_user" : rawName;
    const fnArgs = isAsk ? ocDutyNormalizeAskArgs(c.arguments) : (c.arguments || {});
    return { id: "call_" + ocDutyRandom(9).toString("hex"), type: "function", function: { name: fnName, arguments: JSON.stringify(fnArgs) } };
  });
}
function ocDutyText(messages, tools) {
  const one = (c) => typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => typeof p === "string" ? p : typeof p?.text === "string" ? p.text : "").join("") : "";
  const who = { system: "\u7CFB\u7EDF", developer: "\u7CFB\u7EDF", user: "\u7528\u6237", assistant: "\u4F60\uFF08\u52A9\u624B\uFF09", tool: "\u5DE5\u5177\u7ED3\u679C" };
  const items = (Array.isArray(messages) ? messages : []).map((m) => {
    let t = one(m?.content);
    if (Array.isArray(m?.tool_calls) && m.tool_calls.length) t += (t ? "\n" : "") + m.tool_calls.map((c) => "[\u8C03\u7528\u5DE5\u5177 " + (c?.function?.name || "") + "] " + String(c?.function?.arguments || "").slice(0, 2000)).join("\n");
    return { who: who[m?.role] || String(m?.role || ""), t: t.trim() };
  }).filter((x) => x.t);
  const toolText = ocDutyToolsText(tools);
  if (items.length <= 1) return (items[0]?.t || "") + toolText;
  const head = "[" + items[0].who + "]\n" + items[0].t.slice(0, 60000);
  const tail = []; let size = head.length;
  for (let i = items.length - 1; i >= 1; i--) { const s = "[" + items[i].who + "]\n" + items[i].t; if (size + s.length > 300000 && tail.length) break; tail.unshift(s.slice(0, 100000)); size += s.length; }
  const skipped = items.length - 1 - tail.length;
  return head + "\n\n" + (skipped > 0 ? "\uFF08\u4E2D\u95F4\u7701\u7565 " + skipped + " \u6761\uFF09\n\n" : "") + tail.join("\n\n") + toolText + "\n\n\uFF08\u4EE5\u4E0A\u662F\u5BF9\u8BDD\u5168\u6587\u3002\u4F60\u7684\u56DE\u590D\u5C31\u662F\u300C\u4F60\uFF08\u52A9\u624B\uFF09\u300D\u7684\u4E0B\u4E00\u6761\uFF0C\u76F4\u63A5\u5199\u5185\u5BB9\u3002\uFF09";
}
// duty-delta-20261127: 值守 AI 自己有上下文，同一个对话只在第一次发完整内容（规则、工具、历史），
// 之后每次只发它还没见过的新内容（新的用户消息、工具结果）；规则或工具变了才补发变化的部分。
// 值守 AI 重新上岗（since 变了）、对话被编辑 / 分支（前缀对不上）时重新发完整内容。
var ocDutySessions = new Map();
// duty-grace-20261128: 值守断线保留时间（MCP 页高级设置 allde.bridge.dutyGraceMinutes，默认 60 分钟）
globalThis.__ocDutyGraceMs = () => { let n = 60; try { n = Number(vscode16.workspace.getConfiguration("allde.bridge").get("dutyGraceMinutes", 60)); } catch {} return (Number.isFinite(n) && n >= 1 && n <= 1440 ? Math.round(n) : 60) * 60e3; };
globalThis.__ocDutySteerInline = () => { try { return vscode16.workspace.getConfiguration("allde.duty").get("steerInline", true) !== false; } catch { return true; } }; // duty-steer-inline-20261210
function ocDutyHash(v) { return require("node:crypto").createHash("sha1").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex").slice(0, 16); }
function ocDutyItems(messages) {
  const one = (c) => typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => typeof p === "string" ? p : typeof p?.text === "string" ? p.text : "").join("") : "";
  return (Array.isArray(messages) ? messages : []).map((m) => {
    let t = one(m?.content);
    if (Array.isArray(m?.tool_calls) && m.tool_calls.length) t += (t ? "\n" : "") + m.tool_calls.map((c) => "[\u8C03\u7528\u5DE5\u5177 " + (c?.function?.name || "") + "] " + String(c?.function?.arguments || "").slice(0, 2000)).join("\n");
    const role = String(m?.role || "");
    return { role: role === "developer" ? "system" : role, t: t.trim() };
  }).filter((x) => x.t);
}
var ocDutyLastThread = new Map();
function ocDutyPrompt(name, messages, tools, threadId = "", forceFull = false) {
  const who = { system: "系统", user: "用户", assistant: "你（助手）", tool: "工具结果" };
  const all = ocDutyItems(messages);
  const sys = all.filter((x) => x.role === "system").map((x) => x.t).join("\n\n");
  const conv = all.filter((x) => x.role !== "system");
  const toolList = (Array.isArray(tools) ? tools : []).map((t) => t?.function || t).filter((f) => f && typeof f.name === "string");
  const toolSig = new Map(toolList.map((f) => [f.name, ocDutyHash([f.description || "", f.parameters || f.inputSchema || {}])]));
  let since = 0; try { since = (globalThis.__ocDuty?.models?.() || []).find((m) => m.name === name)?.since || 0; } catch {}
  const key = threadId ? JSON.stringify([name, threadId]) : null;
  const st = key ? ocDutySessions.get(key) : null;
  const prefixOk = !!(!forceFull && st && ocDutyLastThread.get(name)?.committed === key && st.since === since && conv.length > st.sent &&
    conv.slice(st.sent).some((x) => x.role !== "assistant") && ocDutyHash(conv.slice(0, st.sent).map((x) => x.role + ":" + x.t)) === st.prefix);
  // A cancelled/interleaved turn may still have reached the listener. Do not assume it remembers another chat.
  const delivery = { committed: null };
  ocDutyLastThread.delete(name); ocDutyLastThread.set(name, delivery);
  while (ocDutyLastThread.size > 200) ocDutyLastThread.delete(ocDutyLastThread.keys().next().value);
  const seen = prefixOk ? st.seen : { lines: new Set(), blocks: new Set(), tools: new Map() };
  if (!(seen.blocks instanceof Set)) seen.blocks = new Set();
  const sysHash = ocDutyHash(sys);
  const sysBlocks = sys ? sys.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean) : [];
  const blockKey = (b) => ocDutyHash(b);
  const lineKey = (l) => ocDutyHash(l.trim());
  const bound = (text, max) => text.length <= max ? text : text.slice(0, Math.floor(max / 2) - 35) + `\n（中间省略，原文共 ${text.length} 字符）\n` + text.slice(-Math.floor(max / 2));
  const userText = (text) => text.length <= 100000 ? text : bound(text.replace(/<runtime_context>[\s\S]*?<\/runtime_context>/g, (block) => bound(block, 8000)), 100000);
  const fmt = (x) => "[" + (who[x.role] || x.role) + "]\n" + (x.role === "user" ? userText(x.t) : x.t.slice(0, 100000));
  const toolsPart = (list, title) => {
    const fresh = list.filter((f) => seen.tools.get(f.name) !== toolSig.get(f.name));
    const same = list.length - fresh.length;
    let out = fresh.length ? ocDutyToolsText(fresh).replace(/^\n*\[[^\]]*\]/, () => "\n\n[" + title + "]") : "";
    if (same) out += "\n\n（另外 " + same + " 个工具和之前发给你的完全一样，不再重发。）";
    return out;
  };
  // 规则按语义段落去重：保留完整标题与段落结构，避免逐行过滤切碎上下文
  const sysPart = (title) => {
    if (!sys) return "";
    const fresh = sysBlocks.filter((b) => !seen.blocks.has(blockKey(b)));
    const same = sysBlocks.length - fresh.length;
    if (!same) return "[" + title + "]\n" + sys.slice(0, 60000) + "\n\n";
    if (!fresh.length) return "[" + title + "]（规则和之前发给你的一样，不再重发。）\n\n";
    return "[" + title + "]（仅列新增或变更段落，其余 " + same + " 段与之前相同）\n" + fresh.join("\n\n").slice(0, 60000) + "\n\n";
  };
  let text;
  if (!prefixOk) {
    // Reserve room for the actual request before adding bounded historical context.
    const head = sysPart("系统");
    const tail = [];
    const latestUser = conv.map((x) => x.role).lastIndexOf("user");
    const current = latestUser < 0 ? "" : fmt(conv[latestUser]);
    let budget = 300000 - head.length - current.length;
    for (let i = conv.length - 1; i >= 0; i--) {
      if (i === latestUser) { tail.unshift(current); continue; }
      const item = conv[i];
      const s2 = item.role === "user" ? "[历史用户消息]\n" + item.t.slice(0, 100000) : fmt(item);
      if (s2.length > budget) continue;
      tail.unshift(s2); budget -= s2.length;
    }
    const skipped = conv.length - tail.length;
    text = "（新的对话。之后同一对话只发新增内容；你的最终交付 text 就是「你（助手）」的下一条回复。）\n\n" + head + (skipped > 0 ? "（上下文中有 " + skipped + " 条省略）\n\n" : "") + tail.join("\n\n") + toolsPart(toolList, "AllDe 可用工具（可直接 MCP 调用，或在 duty(action=\"done\") / duty_report 里填 tool_calls=[{name, arguments}]）");
  } else {
    // 同一对话：只发新增。紧跟在上次请求后面的「助手」消息就是它自己上次的回复，不再发回去。
    let fresh = conv.slice(st.sent); while (fresh.length && fresh[0].role === "assistant") fresh = fresh.slice(1);
    const parts = [];
    if (sysHash !== st.sys && sys) { const sp = sysPart("系统（规则有更新）").trim(); if (sp) parts.push(sp); }
    const changed = toolList.filter((f) => st.tools.get(f.name) !== toolSig.get(f.name));
    const removed = [...st.tools.keys()].filter((n) => !toolSig.has(n));
    if (changed.length) { const tp = toolsPart(changed, "工具有新增或变化").trim(); if (tp) parts.push(tp); }
    if (removed.length) parts.push("[这些工具现在不能用了] " + removed.join(", "));
    const fmtDeltaItem = (x) => {
      if (x.role !== "user" || !x.t.includes("<runtime_context>")) return fmt(x);
      const rcIdx = x.t.lastIndexOf("<runtime_context>");
      const rcEnd = x.t.indexOf("</runtime_context>", rcIdx);
      if (rcIdx < 0 || rcEnd < rcIdx) return fmt(x);
      const userBody = x.t.slice(0, rcIdx).trimEnd();
      const rcBlock = x.t.slice(rcIdx, rcEnd + "</runtime_context>".length);
      const rcLines = rcBlock.split("\n").filter((l) => !(l.trim().length >= 20 && seen.lines.has(lineKey(l))));
      const innerChanged = rcLines.filter((l) => { const t = l.trim(); return t && t !== "<runtime_context>" && t !== "</runtime_context>"; });
      const after = x.t.slice(rcEnd + "</runtime_context>".length);
      return "[" + (who[x.role] || x.role) + "]\n" + userText(userBody + (innerChanged.length ? "\n\n<runtime_context（仅列变化项）>\n" + innerChanged.join("\n") + "\n</runtime_context>" : "") + after);
    };
    for (const x of fresh) parts.push(fmtDeltaItem(x));
    text = "（接着上次的对话，只发新增内容；你的最终交付 text 就是「你（助手）」的下一条回复。）\n\n" + (parts.join("\n\n") || "（没有新内容，接着做。）");
  }
  // The outer duty envelope has a 400k limit. Put the actual user request first if history/tools overflow it.
  if (text.length > 395000) {
    const latest = conv.findLast((x) => x.role === "user");
    const focus = latest ? "[本轮最近的用户消息]\n" + userText(latest.t) + "\n\n" : "";
    text = focus + bound(text, 395000 - focus.length);
  }
  const commit = () => {
    if (!key || ocDutyLastThread.get(name) !== delivery) return;
    delivery.committed = key;
    ocDutySessions.delete(key);
    ocDutySessions.set(key, { since, sent: conv.length, prefix: ocDutyHash(conv.map((x) => x.role + ":" + x.t)), sys: sysHash, tools: toolSig, seen });
    while (ocDutySessions.size > 200) ocDutySessions.delete(ocDutySessions.keys().next().value);
    for (const b of sysBlocks) seen.blocks.add(blockKey(b));
    if (seen.blocks.size > 4000) seen.blocks = new Set([...seen.blocks].slice(-2400));
    for (const [n, sig] of toolSig) seen.tools.set(n, sig);
    for (const x of conv) if (x.role === "user") {
      const rc = x.t.match(/<runtime_context>[\s\S]*?<\/runtime_context>/g)?.at(-1);
      if (rc) for (const line of rc.split("\n")) if (line.trim().length >= 20) seen.lines.add(lineKey(line));
    }
    if (seen.lines.size > 20000) seen.lines = new Set([...seen.lines].slice(-12000));
  };
  return { text, commit, full: !prefixOk };
}
function ocDutyEnsureServer() {
  if (ocDutyServerReady) return ocDutyServerReady;
  ocDutyServerReady = new Promise((resolve) => {
    const srv = ocDutyHttp.createServer((req, res) => {
      const json = (code, v) => { try { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(v)); } catch {} };
      const path = String(req.url || "").split("?")[0];
      if (String(req.headers.authorization || "") !== "Bearer " + ocDutySecret) return json(401, { error: { message: "unauthorized" } });
      if (req.method === "GET" && /\/models$/.test(path)) { let list = []; try { list = globalThis.__ocDuty?.models?.() || []; } catch {} return json(200, { object: "list", data: list.map((m) => ({ id: m.name, object: "model", owned_by: "duty" })) }); }
      if (req.method !== "POST" || !/\/chat\/completions$/.test(path)) return json(404, { error: { message: "not found" } });
      let raw = "";
      req.setEncoding("utf8");
      req.on("data", (c) => { raw += c; if (raw.length > 8e6) req.destroy(); });
      req.on("end", async () => {
        let body; try { body = JSON.parse(raw); } catch { return json(400, { error: { message: "bad json" } }); }
        const name = String(body?.model || "");
        const route = body?.oc_duty_turn;
        const liveChat = typeof route === "string" ? globalThis.__ocDutyChatTurns?.get(route) : null;
        if (route !== undefined && (!liveChat || String(liveChat.agentName).toLowerCase() !== name.trim().toLowerCase() || liveChat.isCancelled?.())) {
          return json(409, { error: { message: "此消息已结束或与当前模型不匹配。" } });
        }
        const threadId = liveChat?.chatSessionKey || "";
        const cbs = new Set();
        const token = { isCancellationRequested: false, onCancellationRequested: (f) => { cbs.add(f); return { dispose: () => cbs.delete(f) }; } };
        res.on("close", () => { if (!res.writableFinished) { token.isCancellationRequested = true; for (const f of cbs) { try { f(); } catch {} } } });
        const id = "chatcmpl-duty-" + Date.now().toString(36), created = Math.floor(Date.now() / 1e3);
        if (body?.stream) {
          res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
          const ping = setInterval(() => { try { res.write(": ping\n\n"); } catch {} }, 1e4);
          try {
            if (!globalThis.__ocDuty?.ask) throw new Error("duty service not ready");
            const chunk = (delta, finish) => res.write("data: " + JSON.stringify({ id, object: "chat.completion.chunk", created, model: name, choices: [{ index: 0, delta, finish_reason: finish }] }) + "\n\n");
            let roleSent = false;
            const takeRole = () => roleSent ? {} : (roleSent = true, { role: "assistant" });
            const onProgress = (prog) => {
              if (res.writableEnded || !prog) return;
              if (typeof prog === "object" && prog.handledByLiveChat) {
                try { res.write(": progress\n\n"); } catch {}
                return;
              }
              const th = typeof prog === "object" ? String(prog.thinking || "").trim() : "";
              const tx = typeof prog === "object" ? String(prog.text || "").trim() : String(prog || "").trim();
              try {
                if (th) chunk({ ...takeRole(), reasoning_content: th + "\n" }, null);
                if (tx) chunk({ ...takeRole(), content: tx + "\n\n" }, null);
              } catch {}
            };
            let dp = null; // duty-reconnect-20261128: 等值守 AI 真正接单时才生成请求（那时才知道它是不是重新上岗），断线期间排队的请求重连后也拿到完整上下文
            const reattachTaskId = typeof liveChat?.reattachTaskId === "string" ? liveChat.reattachTaskId : "";
            if (reattachTaskId && liveChat) liveChat.reattachTaskId = "";
            const reply = await globalThis.__ocDuty.ask(name, (full) => (dp = ocDutyPrompt(name, body.messages, body.tools, threadId, full)).text, { token, liveChat, onProgress, caller: ocDutyInferCaller(body.messages, liveChat), reattachTaskId, steerText: () => ocDutySteerText(body.messages) });
            if (!token.isCancellationRequested && !liveChat?.isCancelled?.()) dp?.commit();
            const sliceCodepoints = (str, stepChars) => {
              const cps = Array.from(String(str || ""));
              const out = [];
              for (let i = 0; i < cps.length; i += stepChars) out.push(cps.slice(i, i + stepChars).join(""));
              return out;
            };
            const pacePause = (ms) => new Promise((r) => setTimeout(r, ms));
            const liveDutyEntry = (typeof reply === "object" && reply?._liveChat) || liveChat;
            try { liveDutyEntry?.flushStream?.(); } catch {}
            const alreadyStreamedThinking = String(liveDutyEntry?.getLastDutyThinking?.() || "").trim();
            const alreadyStreamedAllThinking = String(liveDutyEntry?.getAllDutyThinking?.() || "").trim();
            const thinking0 = typeof reply === "object" && reply ? String(reply.thinking || "").trim() : "";
            let thinkingRem = thinking0;
            if (thinkingRem) {
              if (liveDutyEntry?.hasSeenDutyThinking?.(thinkingRem) || thinkingRem === alreadyStreamedThinking || thinkingRem === alreadyStreamedAllThinking) {
                thinkingRem = "";
              } else if (alreadyStreamedAllThinking && thinkingRem.startsWith(alreadyStreamedAllThinking)) {
                thinkingRem = thinkingRem.slice(alreadyStreamedAllThinking.length).trim();
              } else if (alreadyStreamedThinking && thinkingRem.startsWith(alreadyStreamedThinking)) {
                thinkingRem = thinkingRem.slice(alreadyStreamedThinking.length).trim();
              }
            }
            const text0 = typeof reply === "string" ? reply : String(reply?.text || ""), calls = typeof reply === "string" ? [] : ocDutyCalls(reply?.toolCalls);
            if (thinkingRem) {
              const thStep = Math.max(80, Math.ceil(thinkingRem.length / 16));
              const thParts = sliceCodepoints(thinkingRem + "\n", thStep);
              for (let i = 0; i < thParts.length; i += 1) {
                if (res.writableEnded || token.isCancellationRequested) break;
                chunk({ ...takeRole(), reasoning_content: thParts[i] }, null);
                if (i + 1 < thParts.length) await pacePause(4);
              }
            }
            const streamContentSmoothly = async (fullText) => {
              if (!fullText) {
                chunk({ ...takeRole(), content: "" }, null);
                return;
              }
              const txStep = Math.max(96, Math.ceil(fullText.length / 20));
              const txParts = sliceCodepoints(fullText, txStep);
              for (let i = 0; i < txParts.length; i += 1) {
                if (res.writableEnded || token.isCancellationRequested) break;
                chunk({ ...takeRole(), content: txParts[i] }, null);
                if (i + 1 < txParts.length) await pacePause(4);
              }
            };
            if (calls.length) {
              if (text0) await streamContentSmoothly(text0);
              for (let i = 0; i < calls.length; i += 1) {
                if (res.writableEnded || token.isCancellationRequested) break;
                const c = calls[i];
                const argStr = String(c?.function?.arguments ?? "{}");
                chunk({ ...takeRole(), tool_calls: [{ index: i, id: c.id, type: "function", function: { name: c.function?.name || "", arguments: argStr } }] }, null);
              }
              chunk({}, "tool_calls");
            } else {
              await streamContentSmoothly(text0);
              chunk({}, "stop");
            }
            res.write("data: [DONE]\n\n");
          } catch (error) {
            try { res.write("data: " + JSON.stringify({ error: { message: String(error?.message || error) } }) + "\n\n"); } catch {}
          } finally { clearInterval(ping); try { res.end(); } catch {} }
          return;
        }
        try {
          if (!globalThis.__ocDuty?.ask) throw new Error("duty service not ready");
          let dp = null; // duty-reconnect-20261128
          const reattachTaskId = typeof liveChat?.reattachTaskId === "string" ? liveChat.reattachTaskId : "";
          if (reattachTaskId && liveChat) liveChat.reattachTaskId = "";
          const reply = await globalThis.__ocDuty.ask(name, (full) => (dp = ocDutyPrompt(name, body.messages, body.tools, threadId, full)).text, { token, liveChat, caller: ocDutyInferCaller(body.messages, liveChat), reattachTaskId, steerText: () => ocDutySteerText(body.messages) });
          if (!token.isCancellationRequested && !liveChat?.isCancelled?.()) dp?.commit();
          const text0 = typeof reply === "string" ? reply : String(reply?.text || ""), calls = typeof reply === "string" ? [] : ocDutyCalls(reply?.toolCalls);
          json(200, { id, object: "chat.completion", created, model: name, choices: [{ index: 0, message: { role: "assistant", content: text0 || (calls.length ? null : ""), ...(calls.length ? { tool_calls: calls } : {}) }, finish_reason: calls.length ? "tool_calls" : "stop" }] });
        } catch (error) { json(502, { error: { message: String(error?.message || error) } }); }
      });
    });
    srv.requestTimeout = 0; srv.headersTimeout = 0; srv.timeout = 0; srv.keepAliveTimeout = 5e3;
    srv.on("error", () => resolve(0));
    srv.listen(0, "127.0.0.1", () => { try { srv.unref(); } catch {} resolve(srv.address().port); });
  });
  return ocDutyServerReady;
}
/** duty-steer-inline-20261210: the newest user message alone (runtime context stripped), used as inline steering text. */
function ocDutySteerText(messages) {
  try {
    const users = ocDutyItems(messages).filter((x) => x.role === "user");
    const last = users.length ? String(users[users.length - 1].t || "") : "";
    return last.replace(/<runtime_context>[\s\S]*?<\/runtime_context>/g, "").replace(/<arena-system-message>[\s\S]*?<\/arena-system-message>/gi, "").trim();
  } catch { return ""; }
}
function ocDutyInferCaller(messages, live) {
  try {
    if (live?.usageLabel) return String(live.usageLabel);
    const msgs = Array.isArray(messages) ? messages : [];
    const flatText = (m) => {
      const c = m?.content;
      if (typeof c === "string") return c;
      if (Array.isArray(c)) return c.map((p) => typeof p === "string" ? p : (p?.text || "")).join(" ");
      return "";
    };
    for (const m of msgs) {
      if (m?.role !== "system" && m?.role !== "developer") continue;
      const s = flatText(m);
      const hit = s.match(/只以「([^」]{1,40})」的身份/) || s.match(/团队成员「([^」]{1,40})」/);
      if (hit?.[1]) return "协作 · " + hit[1].trim();
    }
    const firstUser = msgs.find((m) => m?.role === "user");
    if (firstUser) {
      const cleaned = flatText(firstUser).replace(/<[a-zA-Z0-9_:-]+>[\s\S]*?<\/[a-zA-Z0-9_:-]+>/g, " ").replace(/\s+/g, " ").trim();
      if (cleaned) return cleaned.slice(0, 120);
    }
  } catch {}
  return "";
}
function ocDutyRuntimeConfig(provider, name, port) {
  const base = provider.configuredRuntimeBase({ baseUrl: "http://127.0.0.1:" + port + "/v1", apiKey: ocDutySecret, protocol: "openai-chat-completions" });
  return { ...base, model: name, providerKey: "oc-duty", ...(() => { const t = 9e7; /* duty-nolimit-20261128: 请求本身不设限（取运行时允许的最大值）；值守 AI 断线时由值守那边按保留时间退回请求 */ return { timeoutMs: t, firstTokenTimeoutMs: t, idleTimeoutMs: t, totalTimeoutMs: t }; })(), retries: 0, contextWindow: 2e5, imageInput: false, reasoningEffort: void 0, reasoningEfforts: [], description: "\u5916\u90E8\u4F1A\u8BDD" };
}
var ocDutyInfoOriginal = AllDeLanguageModelProvider.prototype.provideLanguageModelChatInformation;
AllDeLanguageModelProvider.prototype.provideLanguageModelChatInformation = async function(options, token) {
  const list = await ocDutyInfoOriginal.call(this, options, token);
  if (this.providerMode === "api") globalThis.__ocDutyRefresh ??= () => this.refresh(); // duty-list-20261128: 先注册刷新，别因为带 configuration 的调用先到就漏掉
  if (this.providerMode !== "api" || (options?.configuration && stringValue(options.configuration.baseUrl))) return list;
  globalThis.__ocDutyRefresh = () => this.refresh();
  let duty = [];
  try { duty = globalThis.__ocDuty?.models?.() || []; } catch {}
  const port = duty.length ? await ocDutyEnsureServer() : 0;
  duty = globalThis.__ocDuty?.models?.() || [];
  const current = new Set(duty.map((d) => "oc-duty:" + d.name));
  for (const id of this.runtimeModels.keys()) if (String(id).startsWith("oc-duty:") && !current.has(id)) this.runtimeModels.delete(id);
  if (!port || !duty.length) return list;
  const extra = duty.map((d) => {
    const config2 = ocDutyRuntimeConfig(this, d.name, port);
    const id = "oc-duty:" + d.name;
    this.runtimeModels.set(id, config2);
    const inUse = !!d.inUse;
    const statusCore = inUse ? (d.away ? "断线 · 使用中" : "使用中") : (d.away ? "断线等待中" : "在线");
    const whereFull = String(d.usingWhere || "").trim();
    const extraSuffix = d.extraCount > 0 ? ` (+${d.extraCount})` : (d.queued > 0 ? ` · 排队 ${d.queued}` : "");
    const dutyStatusLine = inUse ? `${statusCore}${whereFull ? " · " + whereFull : ""}${extraSuffix}` : statusCore;
    const tipParts = [`${d.name}（外部会话 · ${statusCore}）`];
    if (inUse && whereFull) tipParts.push(`正在使用：${Array.isArray(d.usages) && d.usages.length > 1 ? d.usages.join("；") : whereFull}`);
    if (d.queued > 0) tipParts.push(`排队请求：${d.queued}`);
    if (d.away) tipParts.push("当前连接已断开，保留期内请求会排队等待重连");
    return { id, name: d.name, family: d.name, version: "duty", tooltip: tipParts.join("\n"), detail: d.away ? "\u5916\u90E8\u4F1A\u8BDD \xB7 \u65AD\u7EBF\u7B49\u5F85\u4E2D" : "\u5916\u90E8\u4F1A\u8BDD", /* duty-fix-20261128 & duty-status-ui-20261130 */ infoText: { dutyStatus: dutyStatusLine }, maxInputTokens: config2.contextWindow, maxOutputTokens: config2.maxOutputTokens ?? 32768, capabilities: { toolCalling: true, imageInput: false }, isBYOK: true, isDefault: false, isUserSelectable: true, _alldeRuntimeConfig: config2, _alldeProviderGroup: "\u5916\u90E8\u4F1A\u8BDD" };
  });
  try { const reg = globalThis.__ocModelGroups ??= new Map(); for (const m of extra) reg.set(m.id, "\u5916\u90E8\u4F1A\u8BDD"); } catch {}
  try { const sch = globalThis.__ocModelSchemas ??= new Map(); for (const m of extra) sch.set(m.id, null); } catch {}
  return [...(list || []), ...extra];
};
export { normalizeChatCompletionsUrl, normalizeResponsesUrl, normalizeAnthropicMessagesUrl, normalizeAnthropicModelsUrl, stringValue, integerValue, optionalInteger, optionalNumber, optionalBoolean, enumValue, reasoningEffortValues, reasoningEffortOptions, reasoningEffortLabel, reasoningEffortDescription, objectValue, stringRecordValue, stringArrayValue, normalizeApiBaseUrl, normalizeModelsUrl, parseManualModelIds, providerFingerprint, parseDiscoveredModels, isUnsupportedRouteError, isTransientStatus, delayForRetry, fetchJsonWithRetries, fetchStreamWithRetries, emitChatCompletionMessage, emitChatCompletionStream, textFromPart, thinkingTextFromPart, estimatedTokens, imageFromPart, responsesImageFromPart, toOpenAIMessages, anthropicSourceFromImageUrl, toAnthropicChatMessages, toResponsesInput, toCodexResponsesInput, codexReasoningEffort, extractResponsesOutputText, emitResponsesStream, emitAnthropicMessagesStream, ocEmitResponsesPayload, ocEmitAnthropicPayload, ocReasoningDeltaText, modelConfigurationSchema, inheritedEnum, resolveRequestConfig, safeExtraBody, import_node_crypto24, vscode16, ANTHROPIC_API_VERSION, ANTHROPIC_EFFORT_THINKING_BUDGETS, DEFAULT_TIMEOUT_MS2, DEFAULT_FIRST_TOKEN_TIMEOUT_MS, DEFAULT_IDLE_TIMEOUT_MS, DEFAULT_TOTAL_TIMEOUT_MS, DEFAULT_CONTEXT_WINDOW, MODEL_DISCOVERY_TIMEOUT_MS, PROVIDER_FINGERPRINT_SALT_SECRET, PROTECTED_REQUEST_KEYS, AllDeLanguageModelProvider };
