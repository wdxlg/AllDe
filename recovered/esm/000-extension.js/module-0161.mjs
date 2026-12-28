// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: extensions/allde/src/config.ts
import { __toESM, init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";
// AllDe context-default-dsh: 提供商编辑器里“未填窗口按多少计算”的提示与运行时用同一份 dsh 目录
import { DSH_CONTEXT_CATALOG_JSON, DSH_OUTPUT_CATALOG_JSON } from "./module-0174.mjs";
import { OC_QUICK_PROVIDER_PRESETS, arenaCategoryLabel, detectArenaKeyKind, recognizeProvider } from "./provider-catalog.mjs";
import { buildQuotaChipView, buildCostMetrics, localArenaInsight, refreshArenaAgQuotaNow, pollArenaPoolChangesAsync as ocPollArenaPoolsForCostAsync, clearAllDeUsageLedger, fetchArenaOverview, fetchProviderQuota, getCachedProviderInsight, sanitizeArenaOverviewForUi } from "./provider-insights.mjs";
import { OC_INSIGHTS_CSS, OC_INSIGHTS_JS } from "./provider-insights-ui.mjs";
import { listAiSkills, skillSources, setAiSkillsEnabled, setAiSkillEnabled, createAiSkill, importAiSkillFolder, deleteAiSkill, listAiPlugins, readAiPluginState, pluginsDirectory, setAiPluginEnabled, addAiPluginSource, installMarketplacePlugin, listMarketplace, removeMarketplace, updateAiPlugin, uninstallAiPlugin, searchOnlineSkills, installOnlineSkill, searchOnlinePlugins, installOnlinePlugin, searchMcpServers, installMcpServer, installedMcpNames, searchOpenVsx } from "./ai-plugins.mjs";


// extensions/allde/src/config.ts
init_define_ALLDE_BUILD_INFO();
// AllDe memory-step01: 记忆库窗口用到的记忆与接班提示词工具
import { getMemoryDir, ensureMemoryDir, brief, searchMemory, appendNote, appendPin, appendRequirement, appendDecision, appendLog, updateRequirementStatus, forget, promoteMemory, withMemoryLock, listTaskMemories, searchMemorySources } from "./project-memory.mjs";
import { buildTaskHandoffPrompt, buildMcpConnectionPrompt, isLegacyTaskMcpPrompt } from "./task-handoff-prompts.mjs";
import { ensureNativeHelper, ensureNativeHelperSync } from "./native-helper.mjs";
import { OC_PARAM_WEBVIEW_CSS, OC_PARAM_WEBVIEW_JS, ocNormalizeParamGroups, ocParamItemsFromDeclared } from "./model-param-config.mjs";
import { getSharedSoftwareManager, DEFAULT_REMOTE_MANIFEST_URLS } from "./software-manager.mjs";

var vscode10 = __toESM(require("vscode"));

var API_KEY_SECRET = "allde.apiKey";

async function getAllDeModelConfig(context) {
  const config2 = vscode10.workspace.getConfiguration("allde");
  return {
    baseUrl: config2.get("model.baseUrl", "https://api.openai.com/v1").trim(),
    model: config2.get("model.name", "gpt-5.4").trim(),
    apiKey: await context.secrets.get(API_KEY_SECRET)
  };
}

async function configureAllDeModel(context) {
  const current = await getAllDeModelConfig(context);
  const baseUrl = await vscode10.window.showInputBox({
    title: "AllDe Model \xB7 Base URL",
    prompt: "OpenAI Chat Completions-compatible base URL.",
    value: current.baseUrl,
    ignoreFocusOut: true
  });
  if (baseUrl === void 0) return false;
  const model = await vscode10.window.showInputBox({
    title: "AllDe Model \xB7 Model",
    prompt: "Model identifier sent to the configured endpoint.",
    value: current.model,
    ignoreFocusOut: true
  });
  if (model === void 0) return false;
  const apiKey = await vscode10.window.showInputBox({
    title: "AllDe Model \xB7 API Key",
    prompt: "Stored in SecretStorage. Leave blank to keep the existing key; enter CLEAR to delete it.",
    password: true,
    ignoreFocusOut: true
  });
  if (apiKey === void 0) return false;
  const config2 = vscode10.workspace.getConfiguration("allde");
  await Promise.all([
    config2.update("model.baseUrl", baseUrl.trim(), vscode10.ConfigurationTarget.Global),
    config2.update("model.name", model.trim(), vscode10.ConfigurationTarget.Global)
  ]);
  if (apiKey.trim().toUpperCase() === "CLEAR") {
    await context.secrets.delete(API_KEY_SECRET);
  } else if (apiKey.trim()) {
    await context.secrets.store(API_KEY_SECRET, apiKey.trim());
  }
  return true;
}

async function setAllDeApiKey(context) {
  const value = await vscode10.window.showInputBox({
    title: "AllDe API Key",
    password: true,
    ignoreFocusOut: true,
    prompt: "Stored securely in VS Code SecretStorage. Submit an empty value to clear it."
  });
  if (value === void 0) return;
  if (value.trim()) await context.secrets.store(API_KEY_SECRET, value.trim());
  else await context.secrets.delete(API_KEY_SECRET);
  await vscode10.window.showInformationMessage(value.trim() ? "AllDe API key saved." : "AllDe API key cleared.");
}
// AllDe: 多提供商管理（「配置自定义智能体」入口）。提供商列表存 globalState，密钥存 SecretStorage；
// 「设为当前」把所选提供商与模型写入原有 model.baseUrl / model.name / allde.apiKey，沿用现有单提供商链路。
var PROVIDERS_STATE_KEY = "allde.providers.v1";
var providerSecretKey = (id) => "allde.provider." + id + ".apiKey";
var ocFs = require("fs");
var ocPath = require("path");
var ocOs = require("os");
function ocLoadProviders(context) {
  const list = context.globalState.get(PROVIDERS_STATE_KEY, []);
  return Array.isArray(list) ? list : [];
}
async function ocSaveProviders(context, list) {
  await context.globalState.update(PROVIDERS_STATE_KEY, list);
  vscode10.commands.executeCommand("allde.providers.refreshModels").then(void 0, () => void 0); // AllDe: 同步到模型选择器
}
function ocNormalizeBaseUrl(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}
// AllDe model-tiers: 官方能力探测——只认真实官方接口地址（按主机名判断，不按模型名猜）返回的能力字段
// Anthropic: api.anthropic.com GET /v1/models → capabilities.effort / capabilities.thinking.types（文档未提供 fast 字段）
// OpenRouter: openrouter.ai GET /api/v1/models → reasoning.supported_efforts / default_effort / mandatory（不提供 fast 字段）
var OC_EFFORT_ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];
function ocOfficialHost(baseUrl) {
  try {
    const u = new URL(ocNormalizeBaseUrl(baseUrl));
    if (u.protocol !== "https:") return "";
    const h = u.hostname.toLowerCase();
    if (h === "api.anthropic.com") return "anthropic";
    if (h === "openrouter.ai") return "openrouter";
  } catch {}
  return "";
}
// AllDe fast-probe: Fast 能力用官方 /v1/messages 极小请求实测（speed:"fast"，max_tokens:1）。
// 官方文档：不支持的模型直接报错；成功时 usage.speed==="fast" 才算支持（Opus 4.6 带 beta 头会降成 standard，算不支持）。
var OC_FAST_CACHE = new Map();
async function ocProbeAnthropicFast(apiKey, id) {
  const k = String(apiKey).slice(-8) + "|" + id, hit = OC_FAST_CACHE.get(k);
  if (hit && Date.now() - hit.at < 6 * 3600e3) return hit.v;
  let v = null;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "anthropic-beta": "fast-mode-2026-02-01", "content-type": "application/json" }, body: JSON.stringify({ model: id, max_tokens: 1, speed: "fast", messages: [{ role: "user", content: "1" }] }), signal: AbortSignal.timeout(20e3) });
    if (res.ok) {
      const j = await res.json().catch(() => null);
      v = j?.usage?.speed === "fast" ? true : j?.usage?.speed === "standard" ? false : null;
    } else if (res.status !== 429 && res.status < 500) {
      const t = await res.text().catch(() => "");
      if (/speed|fast/i.test(t)) v = false;
    }
  } catch {}
  if (v !== null) OC_FAST_CACHE.set(k, { v, at: Date.now() });
  return v;
}
async function ocProbeAnthropicFastAll(apiKey, caps) {
  const ids = Object.keys(caps);
  for (let i = 0; i < ids.length; i += 4) await Promise.all(ids.slice(i, i + 4).map(async (id) => { caps[id].fast = await ocProbeAnthropicFast(apiKey, id); if (caps[id].fast !== null) caps[id].source = "Anthropic 官方 /v1/models + /v1/messages 实测 Fast"; }));
}
async function ocFetchAnthropicCaps(apiKey) {
  const models = [], caps = {};
  let after = "";
  for (let page = 0; page < 10; page++) {
    const res = await fetch("https://api.anthropic.com/v1/models?limit=1000" + (after ? "&after_id=" + encodeURIComponent(after) : ""), { headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }, signal: AbortSignal.timeout(15e3) });
    if (!res.ok) throw new Error("Anthropic /v1/models HTTP " + res.status);
    const json = await res.json();
    for (const m of Array.isArray(json?.data) ? json.data : []) {
      const id = String(m?.id || "");
      if (!id) continue;
      models.push(id);
      const c = m.capabilities;
      if (!c || typeof c !== "object") continue;
      const effort = c.effort && typeof c.effort === "object" ? c.effort : {};
      const efforts = effort.supported === true ? OC_EFFORT_ORDER.filter((e) => effort[e] && effort[e].supported === true) : [];
      const thinkingOn = c.thinking?.supported === true;
      const offOk = c.thinking?.types?.disabled?.supported === true;
      const effList = efforts.length ? efforts : (thinkingOn ? ["low", "medium", "high"] : []);
      const tiers = [];
      if (thinkingOn && offOk) tiers.push({ label: "off", value: "" });
      for (const e of effList) tiers.push({ label: e, value: e });
      caps[id] = { source: "Anthropic 官方 /v1/models", reasoning: thinkingOn || effList.length > 0, tiers, off: offOk, effortsInferred: thinkingOn && !efforts.length, fast: null };
    }
    if (json?.has_more && json?.last_id) after = String(json.last_id); else break;
  }
  await ocProbeAnthropicFastAll(apiKey, caps);
  return { models, caps };
}
async function ocFetchOpenRouterCaps(apiKey) {
  const res = await fetch("https://openrouter.ai/api/v1/models", { headers: apiKey ? { Authorization: "Bearer " + apiKey } : {}, signal: AbortSignal.timeout(15e3) });
  if (!res.ok) throw new Error("OpenRouter /api/v1/models HTTP " + res.status);
  const json = await res.json();
  const models = [], caps = {};
  for (const m of Array.isArray(json?.data) ? json.data : []) {
    const id = String(m?.id || "");
    if (!id) continue;
    models.push(id);
    const c = ocCapFromCard(m, "OpenRouter 官方 /api/v1/models");
    if (c) caps[id] = c;
  }
  return { models, caps };
}
async function ocFetchModelsInfo(baseUrl, apiKey) {
  const host = ocOfficialHost(baseUrl);
  if (host) {
    try {
      const r = host === "anthropic" ? await ocFetchAnthropicCaps(apiKey) : await ocFetchOpenRouterCaps(apiKey);
      return { models: r.models, caps: r.caps, official: host };
    } catch (error) {
      return { models: await ocFetchModels(baseUrl, apiKey), caps: {}, official: host, officialError: error instanceof Error ? error.message : String(error) };
    }
  }
  // AllDe caps-generic: 其他端点也读 /models 里真实返回的能力字段（不按模型名猜）
  const raw = await ocFetchModelsRaw(baseUrl, apiKey);
  if (!raw.ids.length) return { models: [], caps: {}, official: "", error: raw.error }; // hark-fetch-models-fast-20261127: 失败立刻返回，不再去查能力目录
  return { models: raw.ids, caps: await ocCapsFor(baseUrl, apiKey, raw), official: "" };
}
// AllDe caps-generic2: 端点字段 > Google 官方 /v1beta/models（仅 Gemini 官方地址）> models.dev（仅当提供商地址与目录里的 api 地址一致，且模型 ID 完全相同）
async function ocCapsFor(baseUrl, apiKey, raw) {
  const caps = ocParseGenericCaps(raw.data, baseUrl);
  const ids = raw.ids || [];
  const pick = (src, id) => src[id] || src[String(id).replace(/^models\//, "")];
  try {
    const g = await ocFetchGeminiNativeCaps(baseUrl, apiKey);
    if (g) for (const id of ids) { const c = pick(g, id); if (c) caps[id] = ocMergeCap(caps[id], c); }
  } catch {}
  try {
    const d = await ocModelsDevCaps(baseUrl);
    if (d) for (const id of ids) { const c = pick(d, id); if (c) caps[id] = ocMergeCap(caps[id], c); }
  } catch {}
  return caps;
}
function ocMergeCap(base, extra) {
  if (!base) return extra;
  if (!extra) return base;
  const out = { ...base };
  let used = false;
  if (!out.contextWindow && extra.contextWindow) { out.contextWindow = extra.contextWindow; used = true; }
  if (!out.maxTokens && extra.maxTokens) { out.maxTokens = extra.maxTokens; used = true; }
  if ((out.fast === null || out.fast === void 0) && (extra.fast === true || extra.fast === false)) { out.fast = extra.fast; used = true; }
  const realTiers = (c) => (c.tiers || []).some((t) => t.value && t.value !== "none");
  if (extra.reasoning !== void 0 && (out.reasoning === void 0 || (out.reasoning === true && (!realTiers(out) || out.effortsInferred === true) && realTiers(extra) && !extra.effortsInferred))) {
    out.reasoning = extra.reasoning; out.tiers = (extra.tiers || []).map((x) => ({ ...x })); out.off = extra.off; out.mandatory = extra.mandatory;
    delete out.effortsInferred;
    if (extra.defaultTier) out.defaultTier = extra.defaultTier; else delete out.defaultTier;
    used = true;
  }
  if (used && extra.source && !String(out.source || "").includes(extra.source)) out.source = (out.source ? out.source + " + " : "") + extra.source;
  return out;
}
// Google 官方：generativelanguage.googleapis.com GET /v1beta/models → thinking、inputTokenLimit、outputTokenLimit
async function ocFetchGeminiNativeCaps(baseUrl, apiKey) {
  let u;
  try { u = new URL(ocNormalizeBaseUrl(baseUrl)); } catch { return null; }
  if (u.protocol !== "https:" || u.hostname.toLowerCase() !== "generativelanguage.googleapis.com" || !apiKey) return null;
  const caps = {};
  let token = "";
  for (let page = 0; page < 10; page++) {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000" + (token ? "&pageToken=" + encodeURIComponent(token) : ""), { headers: { "x-goog-api-key": apiKey }, signal: AbortSignal.timeout(15e3) });
    if (!res.ok) break;
    const json = await res.json();
    for (const m of Array.isArray(json?.models) ? json.models : []) {
      const id = String(m?.name || "").replace(/^models\//, "");
      if (!id) continue;
      const c = ocCapFromCard({ inputTokenLimit: m.inputTokenLimit, outputTokenLimit: m.outputTokenLimit, thinking: m.thinking }, "Google 官方 /v1beta/models");
      if (c) caps[id] = c;
    }
    if (json?.nextPageToken) token = String(json.nextPageToken); else break;
  }
  return caps;
}
// models.dev：只在提供商地址与目录里该提供商的 api 地址一致时使用（模型名一样不算），模型 ID 必须完全相同
var OC_MODELS_DEV = { at: 0, data: null, pending: null };
var OC_MODELS_DEV_HOSTS = { openai: "api.openai.com", anthropic: "api.anthropic.com", google: "generativelanguage.googleapis.com", xai: "api.x.ai", mistral: "api.mistral.ai", groq: "api.groq.com", cerebras: "api.cerebras.ai", perplexity: "api.perplexity.ai", togetherai: "api.together.xyz", deepinfra: "api.deepinfra.com", venice: "api.venice.ai", cohere: "api.cohere.ai", deepseek: "api.deepseek.com", moonshotai: "api.moonshot.ai", "moonshotai-cn": "api.moonshot.cn", "kimi-for-coding": "api.kimi.com", zai: "api.z.ai", "zai-coding-plan": "open.bigmodel.cn", alibaba: "dashscope.aliyuncs.com", "alibaba-cn": "dashscope.aliyuncs.com", siliconflow: "api.siliconflow.cn", "siliconflow-cn": "api.siliconflow.cn", minimax: "api.minimax.io", "minimax-cn": "api.minimaxi.com", stepfun: "api.stepfun.com", fireworks: "api.fireworks.ai", nvidia: "integrate.api.nvidia.com", "github-models": "models.github.ai" };
async function ocModelsDevData() {
  if (OC_MODELS_DEV.data && Date.now() - OC_MODELS_DEV.at < 24 * 3600e3) return OC_MODELS_DEV.data;
  if (!OC_MODELS_DEV.pending) OC_MODELS_DEV.pending = (async () => {
    try {
      const res = await fetch("https://models.dev/api.json", { signal: AbortSignal.timeout(20e3) });
      if (res.ok) { const j = await res.json(); if (j && typeof j === "object") { OC_MODELS_DEV.data = j; OC_MODELS_DEV.at = Date.now(); } }
    } catch {}
    OC_MODELS_DEV.pending = null;
    return OC_MODELS_DEV.data;
  })();
  return OC_MODELS_DEV.pending;
}
function ocModelsDevProvider(data, baseUrl) {
  let u;
  try { u = new URL(ocNormalizeBaseUrl(baseUrl)); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || /^(127\.|10\.|192\.168\.|0\.0\.0\.0)/.test(host) || ocOfficialHost(baseUrl) === "openrouter") return null;
  const norm = (x) => { try { const v = new URL(String(x).trim()); return v.hostname.toLowerCase() + v.pathname.replace(/\/+$/, "").toLowerCase(); } catch { return ""; } };
  const want = norm(u.href);
  const exact = [], byHost = [];
  for (const [pid, p] of Object.entries(data || {})) {
    if (!p || typeof p !== "object" || !p.models) continue;
    const api = typeof p.api === "string" && p.api ? p.api : OC_MODELS_DEV_HOSTS[pid] ? "https://" + OC_MODELS_DEV_HOSTS[pid] : "";
    if (!api) continue;
    const n = norm(api);
    if (!n) continue;
    if (n === want) exact.push([pid, p]);
    else if (n.split("/")[0] === host) byHost.push([pid, p]);
  }
  const hit = exact.length === 1 ? exact[0] : !exact.length && byHost.length === 1 ? byHost[0] : null;
  return hit;
}
async function ocModelsDevCaps(baseUrl) {
  const data = await ocModelsDevData();
  const hit = data && ocModelsDevProvider(data, baseUrl);
  if (!hit) return null;
  const [pid, p] = hit, caps = {}, label = "models.dev · " + (p.name || pid) + "（按地址匹配）";
  for (const [mid, m] of Object.entries(p.models || {})) {
    try { const c = ocCapFromCard({ ...m, id: mid, context_window: void 0, max_output_tokens: void 0 }, label); if (c) caps[String(m?.id || mid)] = caps[mid] = c; } catch {}
  }
  return caps;
}
async function ocFetchModelsRaw(baseUrl, apiKey) {
  try {
    const normUrl = ocNormalizeBaseUrl(baseUrl);
    const headers = apiKey ? { Authorization: "Bearer " + apiKey } : {};
    if (apiKey && (/\/anthropic(?:\/|$)|api\.anthropic\.com/i.test(normUrl) || /^sk-ant-/i.test(apiKey))) {
      headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = "2023-06-01";
    }
    const res = await fetch(normUrl + "/models", { headers, signal: AbortSignal.timeout(8e3) });
    if (!res.ok) { let body = ""; try { body = (await res.text()).replace(/\s+/g, " ").trim().slice(0, 200); } catch {} return { ids: [], data: [], error: `HTTP ${res.status}${res.statusText ? " " + res.statusText : ""}${body ? "：" + body : ""}` }; } // hark-fetch-models-err-20261127
    const json = await res.json();
    const data = (Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : []).filter((m) => m && typeof m === "object");
    return { ids: data.map((m) => String(m?.id || "")).filter(Boolean), data };
  } catch (error) { // hark-fetch-models-err-20261127
    const e = error || {}; const code = e.cause?.code || e.code || "";
    const why = e.name === "TimeoutError" || e.name === "AbortError" ? "\u8FDE\u63A5\u8D85\u65F6\uFF088 \u79D2\u6CA1\u6709\u54CD\u5E94\uFF09" : code === "ECONNREFUSED" ? "\u8FDE\u63A5\u88AB\u62D2\u7EDD\uFF08\u5730\u5740\u6216\u7AEF\u53E3\u4E0A\u6CA1\u6709\u670D\u52A1\uFF09" : code === "ENOTFOUND" ? "\u627E\u4E0D\u5230\u8FD9\u4E2A\u57DF\u540D" : e instanceof SyntaxError ? "\u8FD4\u56DE\u7684\u4E0D\u662F JSON\uFF08\u5730\u5740\u53EF\u80FD\u4E0D\u5BF9\uFF09" : String(e.message || e) + (code ? " (" + code + ")" : "");
    return { ids: [], data: [], error: why };
  }
}
async function ocFetchModels(baseUrl, apiKey) {
  return (await ocFetchModelsRaw(baseUrl, apiKey)).ids;
}
// AllDe caps-generic: 只认端点明确返回的字段——
//   reasoning: { supported, supported_efforts, default_effort, mandatory }（OpenRouter 风格；Arena 模型助手也输出）
//   arena_efforts / arena_default_effort（旧版 Arena 模型助手）
//   capabilities.effort / capabilities.thinking（Anthropic 风格）
//   context_window|context_length、max_output_tokens|top_provider.max_completion_tokens
//   fast: true|false 或 capabilities.fast.supported（明确给出才算）
// 关闭思考档只在端点明确支持时给出（efforts 含 none、mandatory:false、或 thinking.types.disabled）。
function ocCapsSourceLabel(data, baseUrl) {
  if ((data || []).some((m) => m && (m.arena_kind !== void 0 || m.arena_efforts !== void 0))) return "Arena 模型助手 /v1/models";
  let host = "";
  try { host = new URL(ocNormalizeBaseUrl(baseUrl)).host; } catch {}
  return (host || "端点") + " /models";
}
function ocCapFromCard(m, source) {
  const pos = (v) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : void 0; };
  const order = (list) => { const l = [...new Set(list.map((e) => String(e || "").trim().toLowerCase()).filter((e) => e && e !== "unknown" && /^[a-z0-9._:+-]{1,64}$/.test(e)))]; return [...OC_EFFORT_ORDER.filter((e) => l.includes(e)), ...l.filter((e) => !OC_EFFORT_ORDER.includes(e))]; };
  const cap = { source, fast: null };
  let has = false;
  const lim = m.limit && typeof m.limit === "object" ? m.limit : {};
  const cw = pos(m.context_window ?? m.context_length ?? m.contextWindow ?? lim.context ?? m.inputTokenLimit);
  const mcw = pos(m.max_context_window ?? m.maxContextWindow ?? cw);
  const mt = pos(m.max_output_tokens ?? m.top_provider?.max_completion_tokens ?? m.maxOutputTokens ?? lim.output ?? m.outputTokenLimit);
  if (cw) { cap.contextWindow = cw; has = true; }
  if (mcw) { cap.maxContextWindow = Math.max(mcw, cw || 0); has = true; }
  if (mt) { cap.maxTokens = mt; has = true; }
  if (m.fast === true || m.fast === false) { cap.fast = m.fast; has = true; }
  else if (typeof m.capabilities?.fast === "boolean") { cap.fast = m.capabilities.fast; has = true; }
  else if (m.capabilities?.fast && typeof m.capabilities.fast === "object" && typeof m.capabilities.fast.supported === "boolean") { cap.fast = m.capabilities.fast.supported; has = true; }
  const rawMods = Array.isArray(m.input_modalities) ? m.input_modalities : Array.isArray(m.architecture?.input_modalities) ? m.architecture.input_modalities : Array.isArray(m.modalities?.input) ? m.modalities.input : null;
  if (rawMods) { cap.image = rawMods.some((x) => String(x || "").toLowerCase() === "image"); has = true; }
  else if (typeof m.capabilities?.images === "boolean") { cap.image = m.capabilities.images; has = true; }
  if (typeof m.capabilities?.tool_calls === "boolean") { cap.toolCalls = m.capabilities.tool_calls; has = true; }
  if (typeof m.arena_kind === "string" && m.arena_kind) { cap.arenaKind = m.arena_kind.slice(0, 40); has = true; }
  if (typeof m.arena_ready === "boolean") { cap.arenaReady = m.arena_ready; has = true; }
  if (typeof m.arena_description === "string" && m.arena_description) { cap.arenaDesc = m.arena_description.slice(0, 160); has = true; }
  if (typeof m.upstream_model === "string" && m.upstream_model) { cap.upstreamModel = m.upstream_model.slice(0, 120); has = true; }
  const cardRate = (typeof ocNormalizeRateBadge === "function" ? ocNormalizeRateBadge(m.credits ?? m.credit_multiplier ?? m.rate_multiplier ?? m.RateMultiplier ?? m.multiplier ?? m.arena_multiplier ?? m.arena_credits ?? m.pricing?.multiplier ?? m.pricing?.credits) : null) || (typeof ocExtractRateFromDescription === "function" ? ocExtractRateFromDescription(m.arena_description || m.description) : null);
  if (cardRate) { cap.rateBadge = cardRate.badge; cap.rateFree = cardRate.free; has = true; }
  // AllDe model-param-config-20261208: 端点声明的参数（arena_params / parameters 数组或 JSON Schema / OpenRouter supported_parameters）自动生成配置项
  const ocDeclared = ocParamItemsFromDeclared(m);
  if (ocDeclared.length) { cap.params = ocDeclared; has = true; }
  if (m.pricing && typeof m.pricing === "object") {
    const perTok = m.pricing.prompt !== void 0 && m.pricing.input === void 0;
    const inP = Number(perTok ? Number(m.pricing.prompt) * 1e6 : m.pricing.input);
    const outP = Number(perTok ? Number(m.pricing.completion) * 1e6 : m.pricing.output);
    if (Number.isFinite(inP) || Number.isFinite(outP)) {
      cap.pricing = {
        inputPerM: Number.isFinite(inP) ? Math.round(inP * 10000) / 10000 : void 0,
        outputPerM: Number.isFinite(outP) ? Math.round(outP * 10000) / 10000 : void 0,
        isFree: (Number.isFinite(inP) ? inP === 0 : false) && (Number.isFinite(outP) ? outP === 0 : false)
      };
      has = true;
    }
  } else if (typeof m.id === "string" && /:free$/i.test(m.id)) {
    cap.pricing = { inputPerM: 0, outputPerM: 0, isFree: true };
    has = true;
  }
  const r = m.reasoning && typeof m.reasoning === "object" && !Array.isArray(m.reasoning) ? m.reasoning : null;
  const c = m.capabilities && typeof m.capabilities === "object" ? m.capabilities : null;
  const extractEfforts = (rawList) => order((Array.isArray(rawList) ? rawList : []).map((x) => typeof x === "string" ? x : x && typeof x === "object" ? (x.effort ?? x.level ?? x.value ?? x.id ?? "") : ""));
  let efforts = [], def = "", mandatory, supported, offValue;
  if (r) {
    const rList = Array.isArray(r.supported_efforts) ? r.supported_efforts : Array.isArray(r.efforts) ? r.efforts : Array.isArray(r.levels) ? r.levels : Array.isArray(r.supported_levels) ? r.supported_levels : Array.isArray(r.values) ? r.values : [];
    efforts = extractEfforts(rList);
    if (typeof r.default_effort === "string") def = r.default_effort.trim().toLowerCase();
    else if (typeof r.default_level === "string") def = r.default_level.trim().toLowerCase();
    if (typeof r.mandatory === "boolean") mandatory = r.mandatory;
    supported = typeof r.supported === "boolean" ? r.supported : efforts.length ? true : void 0;
  }
  const directList = Array.isArray(m.supported_reasoning_levels) ? m.supported_reasoning_levels
    : Array.isArray(m.supported_reasoning_efforts) ? m.supported_reasoning_efforts
    : Array.isArray(m.reasoning_efforts) ? m.reasoning_efforts
    : Array.isArray(m.arena_efforts) ? m.arena_efforts
    : Array.isArray(m.efforts) ? m.efforts : null;
  if (!efforts.length && directList && directList.length) {
    efforts = extractEfforts(directList);
    if (supported === void 0) supported = true;
  }
  if (!def) {
    const rawDef = m.default_reasoning_level ?? m.default_reasoning_effort ?? m.default_effort ?? m.arena_default_effort;
    if (typeof rawDef === "string") def = rawDef.trim().toLowerCase();
  }
  if (c && (c.effort || c.thinking)) {
    const ef = c.effort && typeof c.effort === "object" ? c.effort : {};
    if (!efforts.length && ef.supported === true) {
      efforts = OC_EFFORT_ORDER.filter((e) => ef[e] && ef[e].supported === true);
    }
    const thinkingOn = c.thinking?.supported === true;
    if (supported === void 0) {
      if (thinkingOn || efforts.length) supported = true;
      else if (c.thinking?.supported === false && ef.supported !== true) supported = false;
    }
    if (offValue === void 0 && c.thinking?.types?.disabled?.supported === true) offValue = "";
    else if (supported && mandatory === void 0 && offValue === void 0) mandatory = true;
  }
  if (Array.isArray(m.reasoning_options) && m.reasoning_options.length) {
    // models.dev 写法：[{type:"effort",values:[...]},{type:"toggle"},{type:"budget_tokens",min,max}]
    const opts = m.reasoning_options.filter((o) => o && typeof o === "object");
    if (!efforts.length) {
      for (const o of opts) if (o.type === "effort" && Array.isArray(o.values)) efforts = order([...efforts, ...o.values]);
    }
    if (mandatory === void 0 && opts.some((o) => o.type === "toggle")) mandatory = false;
    if (supported === void 0) supported = true;
  }
  if (supported === void 0 && (m.reasoning === true || m.thinking === true)) supported = true;
  if (supported === void 0 && Array.isArray(m.supported_parameters) && m.supported_parameters.some((x) => x === "reasoning" || x === "reasoning_effort")) supported = true;
  if (supported === void 0 && (m.reasoning === false || m.thinking === false)) supported = false;
  if (supported === void 0 && m.supports_reasoning === false) supported = false;
  if (supported === false) { cap.reasoning = false; cap.tiers = []; cap.off = false; return cap; }
  if (supported === true) {
    has = true;
    if (offValue === void 0 && (efforts.includes("none") || mandatory === false)) offValue = "none";
    const nonNoneEfforts = efforts.filter((e) => e !== "none");
    const inferred = !nonNoneEfforts.length;
    const tiers = [];
    if (inferred) {
      if (offValue !== void 0) {
        tiers.push({ label: "off", value: offValue });
        tiers.push({ label: "high", value: "high" });
      } else {
        cap.thinkingOnly = true;
      }
    } else {
      if (offValue !== void 0) tiers.push({ label: "off", value: offValue });
      for (const e of nonNoneEfforts) tiers.push({ label: e, value: e });
    }
    cap.reasoning = true;
    cap.tiers = tiers;
    cap.off = offValue !== void 0;
    cap.mandatory = offValue === void 0; // 没有明确的关闭方式就不补「off」档
    if (inferred && !cap.thinkingOnly) cap.effortsInferred = true;
    if (def === "none" && offValue !== void 0) cap.defaultTier = "off";
    else if (def && def !== "none" && nonNoneEfforts.includes(def)) cap.defaultTier = def;
  }
  return has ? cap : null;
}
function ocParseGenericCaps(data, baseUrl) {
  const caps = {}, source = ocCapsSourceLabel(data, baseUrl);
  for (const m of data || []) {
    const id = String(m?.id || "");
    if (!id) continue;
    try { const c = ocCapFromCard(m, source); if (c) caps[id] = c; } catch {}
  }
  return caps;
}
// AllDe caps-generic: 后端版 pClearAuto + pApplyCaps（导入和自动同步用），手动改过的（auto===false）只更新能力快照
function ocFastOption(protocol) {
  return { label: "Fast", body: protocol === "anthropic-messages" ? { speed: "fast" } : { service_tier: "priority" } };
}
function ocCapSnap(c) {
  return { params: Array.isArray(c.params) && c.params.length ? c.params.map((x) => ({ ...x, ...(Array.isArray(x.options) ? { options: [...x.options] } : {}) })) : void 0, source: c.source, tiers: (c.tiers || []).map((x) => ({ label: x.label, value: x.value })), off: !!c.off, reasoning: c.reasoning === true ? true : c.reasoning === false ? false : void 0, mandatory: c.mandatory === true, thinkingOnly: c.thinkingOnly === true ? true : void 0, defaultTier: c.defaultTier || void 0, contextWindow: c.contextWindow || void 0, maxContextWindow: c.maxContextWindow || void 0, maxTokens: c.maxTokens || void 0, image: typeof c.image === "boolean" ? c.image : void 0, toolCalls: typeof c.toolCalls === "boolean" ? c.toolCalls : void 0, arenaKind: c.arenaKind || void 0, arenaReady: typeof c.arenaReady === "boolean" ? c.arenaReady : void 0, arenaDesc: c.arenaDesc || void 0, upstreamModel: c.upstreamModel || void 0, rateBadge: typeof c.rateBadge === "string" && c.rateBadge ? c.rateBadge.slice(0, 24) : void 0, rateFree: c.rateFree === true ? true : void 0, pricing: c.pricing || void 0, fast: c.fast === true ? true : c.fast === false ? false : null, at: Date.now() };
}
function ocApplyCapsMeta(meta, c, protocol) {
  const m = JSON.parse(JSON.stringify(meta || {}));
  // 保留既有 paramGroups 的稳定 id，避免自动能力同步把用户已保存的 ocp:<id> 选择重置回默认值
  const prevParamGroups = Array.isArray(m.paramGroups) ? m.paramGroups : [];
  const prevGroupId = typeof prevParamGroups[0]?.id === "string" ? prevParamGroups[0].id : "g1";
  const prevItemIdByTarget = new Map();
  const prevItemIdByLabel = new Map();
  for (const g of prevParamGroups) {
    for (const it of Array.isArray(g?.items) ? g.items : []) {
      if (!it || typeof it !== "object" || !it.id) continue;
      const where = it.target?.in || "body";
      const path = String(it.target?.path ?? it.key ?? "").trim();
      if (path && !prevItemIdByTarget.has(`${where}:${path}`)) prevItemIdByTarget.set(`${where}:${path}`, String(it.id));
      const label = String(it.label ?? "").trim();
      if (label && !prevItemIdByLabel.has(label)) prevItemIdByLabel.set(label, String(it.id));
    }
  }
  m.official = ocCapSnap(c);
  if (m.auto === false) return m;
  m.auto = true;
  m.reasoning = false; m.tiers = []; m.efforts = []; delete m.defaultTier; m.extras = false; m.extraOptions = [];
  const capTiers = Array.isArray(c.tiers) ? c.tiers.map((x) => ({ label: x.label, value: x.value })) : [];
  if (c.reasoning === true && c.thinkingOnly !== true && !capTiers.some((x) => x.value && x.value !== "none")) {
    if (c.mandatory === false || c.off) {
      if (!capTiers.some((x) => !x.value || x.value === "none" || x.label === "off")) capTiers.unshift({ label: "off", value: "none" });
      capTiers.push({ label: "high", value: "high" });
    }
  }
  if (capTiers.length) {
    m.reasoning = true;
    m.tiers = capTiers;
    if (!m.tiers.some((x) => !x.value || x.label === "off") && c.mandatory !== true) m.tiers.unshift({ label: "off", value: "" });
    if (c.defaultTier && m.tiers.some((x) => x.label === c.defaultTier)) m.defaultTier = c.defaultTier;
    m.efforts = [...new Set(m.tiers.map((x) => x.value).filter((v) => OC_MODEL_EFFORTS.includes(v) && v !== "none"))];
  }
  if (c.fast === true) { m.extras = true; m.extraOptions = [ocFastOption(protocol)]; }
  m.params = false; m.paramOptions = []; m.paramGroups = [];
  if (Array.isArray(c.params) && c.params.length) {
    const itemsWithStableId = c.params.map((x) => {
      const where = x?.target?.in || "body";
      const path = String(x?.target?.path ?? x?.key ?? "").trim();
      const label = String(x?.label ?? "").trim();
      const preserved = (path && prevItemIdByTarget.get(`${where}:${path}`)) || (label && prevItemIdByLabel.get(label));
      return preserved ? { ...x, id: preserved } : x;
    });
    m.params = true;
    m.paramGroups = ocNormalizeParamGroups({ paramGroups: [{ id: prevGroupId, name: "\u63a5\u53e3\u53c2\u6570", items: itemsWithStableId }] });
  } // model-param-config-20261208
  if (c.contextWindow) m.contextWindow = c.contextWindow;
  if (c.maxTokens) m.maxTokens = c.maxTokens;
  if (typeof c.image === "boolean") m.image = c.image;
  return m;
}
function ocMetaSame(a, b) {
  const strip = (x) => JSON.stringify(x || {}, (k, v) => k === "at" ? void 0 : v);
  return strip(a) === strip(b);
}
function ocMergeCapsIntoMeta(modelMeta, models, caps, protocol) {
  const out = { ...(modelMeta || {}) };
  let changed = 0;
  for (const id of models) {
    const c = caps[id];
    if (!c) continue;
    const prev = out[id] || {};
    const next = ocCleanModelMeta({ [id]: ocApplyCapsMeta(prev, c, protocol) }, [id])[id] || {};
    if (ocMetaSame(prev, next)) continue;
    out[id] = next;
    changed++;
  }
  return { meta: out, changed };
}
var ocCapsSyncing = false;
async function ocAutoSyncProviderCaps(context) {
  if (ocCapsSyncing) return 0;
  ocCapsSyncing = true;
  let total = 0;
  try {
    const updates = [];
    for (const p of ocLoadProviders(context)) {
      if (!p || !String(p.baseUrl || "").trim() || ocOfficialHost(p.baseUrl)) continue; // 官方地址在编辑窗口里获取（含 Fast 实测请求）
      const key = await context.secrets.get(providerSecretKey(p.id)) || "";
      const isArena = ocArenaIsArenaProvider(p, key);
      const prevModels = Array.isArray(p.models) ? p.models.map((m) => String(m || "").trim()).filter(Boolean) : [];
      if (!isArena && !prevModels.length) continue;
      const raw = await ocFetchModelsRaw(p.baseUrl, key);
      if (!raw.ids.length) continue;
      const liveModels = [...new Set(raw.ids.map((m) => String(m || "").trim()).filter(Boolean))];
      // model-config-fix-20261224: Arena 提供商只保留用户自己选的模型（去掉助手已不再提供的），不再把全部实时模型自动选上
      const liveSet = new Set(liveModels);
      const keptModels = prevModels.filter((m) => liveSet.has(m));
      const arenaModels = prevModels.length ? (keptModels.length ? keptModels : prevModels) : liveModels;
      const targetModels = isArena ? arenaModels : prevModels;
      const modelsChanged = isArena && JSON.stringify(prevModels) !== JSON.stringify(arenaModels);
      const caps = await ocCapsFor(p.baseUrl, key, raw);
      const r = ocMergeCapsIntoMeta(p.modelMeta, targetModels, caps, p.protocol);
      if (modelsChanged || r.changed) {
        updates.push({ id: p.id, beforeModels: prevModels, afterModels: modelsChanged ? arenaModels : null, before: p.modelMeta || {}, after: r.meta });
      }
    }
    if (updates.length) {
      // 拉取期间用户可能保存过：只写回仍与拉取前一致的模型与列表
      const fresh = ocLoadProviders(context);
      for (const u of updates) {
        const f = fresh.find((x) => x.id === u.id);
        if (!f) continue;
        const curModels = Array.isArray(f.models) ? f.models.map((m) => String(m || "").trim()).filter(Boolean) : [];
        let listUpdated = false;
        if (u.afterModels && JSON.stringify(curModels) === JSON.stringify(u.beforeModels)) {
          f.models = u.afterModels;
          listUpdated = true;
          total++;
        }
        const meta = { ...(f.modelMeta || {}) };
        let metaChanged = false;
        for (const id of f.models || []) {
          if (!u.after[id] || ocMetaSame(u.before[id], u.after[id]) || !ocMetaSame(meta[id], u.before[id])) continue;
          meta[id] = u.after[id];
          metaChanged = true;
          total++;
        }
        if (listUpdated || metaChanged) f.modelMeta = ocCleanModelMeta(meta, f.models || []);
      }
      if (total) await ocSaveProviders(context, fresh);
    }
  } catch {} finally { ocCapsSyncing = false; }
  return total;
}
// AllDe auto-refresh: 每次使用/打开模型列表时（带节流防抖）或固定周期后台刷新实时模型与能力
var ocAutoRefreshRunning = false;
var ocLastAutoRefreshAt = 0;
var ocLastArenaDiscoveryAt = 0;
async function ocTriggerProviderAutoRefresh(context, opts = {}) {
  if (!context || ocAutoRefreshRunning) return 0;
  const now = Date.now();
  const minIntervalMs = Number.isFinite(opts.minIntervalMs) ? Math.max(5e3, opts.minIntervalMs) : 30e3;
  if (!opts.force && now - ocLastAutoRefreshAt < minIntervalMs) return 0;
  ocAutoRefreshRunning = true;
  ocLastAutoRefreshAt = now;
  let total = 0;
  try {
    total += await ocAutoSyncProviderCaps(context).catch(() => 0);
    const shouldDiscover = opts.includeDiscovery === true || (now - ocLastArenaDiscoveryAt >= 180e3);
    if (shouldDiscover) {
      ocLastArenaDiscoveryAt = now;
      const n = await ocArenaAutoSync(context).catch(() => 0);
      if (n > 0) {
        total += n;
        total += await ocAutoSyncProviderCaps(context).catch(() => 0);
      }
    }
  } catch {} finally { ocAutoRefreshRunning = false; }
  // rate-refresh-20261224: 模型助手刷新了倍率目录（WorkBuddy / 灵犀 / Kiro / Devin / infinall 活动）就重建模型列表，倍率标签跟着更新
  try {
    const rateSig = ocArenaRateFilesSig();
    if (OC_RATE_FILES_SIG && rateSig !== OC_RATE_FILES_SIG) {
      OC_ARENA_RATE_CACHE.at = 0;
      vscode10.commands.executeCommand("allde.providers.refreshModels").then(void 0, () => void 0);
    }
    OC_RATE_FILES_SIG = rateSig;
  } catch {}
  return total;
}
// AllDe: 提供商协议与逐个模型的设置（显示名、上下文窗口、最大输出、图片输入、推理等级），参考 DSH 的模型目录
var OC_PROVIDER_PROTOCOLS = ["openai-chat-completions", "openai-responses", "anthropic-messages", "auto"];
var OC_MODEL_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];
function ocCleanOfficialTiers(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 16).map((t) => ({ label: String(t?.label ?? "").slice(0, 40), value: String(t?.value ?? "").slice(0, 64) })).filter((t) => t.label);
}
function ocCleanModelMeta(raw, models) {
  const out = {};
  const src = raw && typeof raw === "object" ? raw : {};
  const num = (v, lo, hi) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= lo && n <= hi ? n : void 0;
  };
  for (const id of models) {
    const m = src[id];
    if (!m || typeof m !== "object") continue;
    const efforts = Array.isArray(m.efforts) ? [...new Set(m.efforts.filter((e) => OC_MODEL_EFFORTS.includes(e)))] : [];
    const meta = {};
    const name = String(m.name || "").trim().slice(0, 120);
    if (name && name !== id) meta.name = name;
    const cw = num(m.contextWindow, 1024, 1e7);
    if (cw) meta.contextWindow = cw;
    const mt = num(m.maxTokens, 1, Number.MAX_SAFE_INTEGER); // unlimit-2: no upper bound
    if (mt) meta.maxTokens = mt;
    if (m.image === false) meta.image = false;
    if (m.reasoning === true) {
      meta.reasoning = true;
      if (efforts.length) meta.efforts = OC_MODEL_EFFORTS.filter((e) => efforts.includes(e));
      if (OC_MODEL_EFFORTS.includes(m.defaultEffort) && (!meta.efforts || meta.efforts.includes(m.defaultEffort))) meta.defaultEffort = m.defaultEffort;
    }
    // AllDe model-tiers: 自定义档位（显示名 + API 参数值）、默认档位、额外配置（Fast 等）、官方能力快照
    const tiers = [], seenT = /* @__PURE__ */ new Set();
    for (const t of Array.isArray(m.tiers) ? m.tiers : []) {
      const label = String(t?.label ?? "").trim().slice(0, 40);
      if (!label || seenT.has(label) || tiers.length >= 16) continue;
      seenT.add(label);
      tiers.push({ label, value: String(t?.value ?? "").trim().slice(0, 64) });
    }
    if (tiers.length) {
      meta.tiers = tiers;
      if (seenT.has(String(m.defaultTier ?? ""))) meta.defaultTier = String(m.defaultTier);
    }
    const extras = [], seenX = /* @__PURE__ */ new Set();
    for (const o of Array.isArray(m.extraOptions) ? m.extraOptions : []) {
      const label = String(o?.label ?? "").trim().slice(0, 40);
      let body = o?.body;
      if (typeof body === "string") { try { body = body.trim() ? JSON.parse(body) : {}; } catch { body = void 0; } }
      if (!label || seenX.has(label) || !body || typeof body !== "object" || Array.isArray(body) || JSON.stringify(body).length > 8192 || extras.length >= 8) continue;
      seenX.add(label);
      extras.push({ label, body });
    }
    if (extras.length) meta.extraOptions = extras;
    if (m.extras === true && extras.length) {
      meta.extras = true;
    }
    // AllDe model-param-config-20261208: 参数配置（分组 + 配置项）；旧的 paramOptions 自动转成一个分组
    const paramGroups = ocNormalizeParamGroups(m);
    if (paramGroups.length) { meta.paramGroups = paramGroups; if (paramGroups.some((g) => g.items.length)) meta.params = true; }
    if (m.auto === true || m.auto === false) meta.auto = m.auto; // AllDe tier-follow
    if (m.official && typeof m.official === "object" && typeof m.official.source === "string") {
      const oNum = (v) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : void 0; };
      const pr = m.official.pricing && typeof m.official.pricing === "object" ? { inputPerM: Number.isFinite(Number(m.official.pricing.inputPerM)) ? Number(m.official.pricing.inputPerM) : void 0, outputPerM: Number.isFinite(Number(m.official.pricing.outputPerM)) ? Number(m.official.pricing.outputPerM) : void 0, isFree: m.official.pricing.isFree === true } : void 0;
      meta.official = { source: m.official.source.slice(0, 80), tiers: ocCleanOfficialTiers(m.official.tiers), off: m.official.off === true, reasoning: m.official.reasoning === true ? true : m.official.reasoning === false ? false : void 0, mandatory: m.official.mandatory === true, defaultTier: typeof m.official.defaultTier === "string" ? m.official.defaultTier.slice(0, 40) : void 0, contextWindow: oNum(m.official.contextWindow), maxContextWindow: oNum(m.official.maxContextWindow), maxTokens: oNum(m.official.maxTokens), image: typeof m.official.image === "boolean" ? m.official.image : void 0, arenaKind: typeof m.official.arenaKind === "string" ? m.official.arenaKind.slice(0, 40) : void 0, arenaReady: typeof m.official.arenaReady === "boolean" ? m.official.arenaReady : void 0, arenaDesc: typeof m.official.arenaDesc === "string" ? m.official.arenaDesc.slice(0, 160) : void 0, upstreamModel: typeof m.official.upstreamModel === "string" ? m.official.upstreamModel.slice(0, 120) : void 0, rateBadge: typeof m.official.rateBadge === "string" && m.official.rateBadge ? m.official.rateBadge.slice(0, 24) : void 0, rateFree: m.official.rateFree === true ? true : void 0, pricing: pr, fast: m.official.fast === true ? true : m.official.fast === false ? false : null, at: Number(m.official.at) || void 0 };
      if (Array.isArray(m.official.params)) meta.official.params = m.official.params.filter((x) => x && typeof x === "object" && x.key && x.label).slice(0, 16); // AllDe model-params
    }
    if (Object.keys(meta).length) out[id] = meta;
  }
  return out;
}
async function ocUpsertProvider(context, entry, apiKey) {
  const list = ocLoadProviders(context);
  const id = entry.id || ("p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  const prev = list.find((p) => p.id === id);
  const models = [...new Set((entry.models || []).map((m) => String(m || "").trim()).filter(Boolean))];
  const protocol = OC_PROVIDER_PROTOCOLS.includes(entry.protocol) ? entry.protocol : OC_PROVIDER_PROTOCOLS.includes(prev?.protocol) ? prev.protocol : "openai-chat-completions";
  const modelMeta = ocCleanModelMeta(entry.modelMeta !== void 0 ? entry.modelMeta : prev?.modelMeta, models);
  const next = { id, name: entry.name, baseUrl: ocNormalizeBaseUrl(entry.baseUrl), protocol, models, modelMeta, source: entry.source || "manual" };
  const idx = list.findIndex((p) => p.id === id);
  if (idx >= 0) list[idx] = next; else list.push(next);
  await ocSaveProviders(context, list);
  if (apiKey !== void 0 && apiKey !== null) {
    if (String(apiKey).trim()) await context.secrets.store(providerSecretKey(id), String(apiKey).trim());
  }
  return next;
}
async function ocActivateProvider(context, provider, model) {
  const config2 = vscode10.workspace.getConfiguration("allde");
  await Promise.all([
    config2.update("model.baseUrl", provider.baseUrl, vscode10.ConfigurationTarget.Global),
    config2.update("model.name", model, vscode10.ConfigurationTarget.Global)
  ]);
  const key = await context.secrets.get(providerSecretKey(provider.id));
  if (key) await context.secrets.store(API_KEY_SECRET, key);
  else await context.secrets.delete(API_KEY_SECRET);
  await context.globalState.update("allde.providers.active", provider.id);
}
async function ocEditProvider(context, existing) {
  const name = await vscode10.window.showInputBox({ title: "提供商 · 名称", value: existing?.name || "", ignoreFocusOut: true, validateInput: (v) => v.trim() ? void 0 : "名称不能为空" });
  if (name === void 0) return void 0;
  const baseUrl = await vscode10.window.showInputBox({ title: "提供商 · Base URL", prompt: "OpenAI Chat Completions 兼容地址，例如 https://api.deepseek.com/v1", value: existing?.baseUrl || "", ignoreFocusOut: true, validateInput: (v) => /^https?:\/\//i.test(v.trim()) ? void 0 : "请输入 http(s) 地址" });
  if (baseUrl === void 0) return void 0;
  const apiKey = await vscode10.window.showInputBox({ title: "提供商 · API Key", prompt: existing ? "留空保持原密钥" : "可留空（本地或免密端点）", password: true, ignoreFocusOut: true });
  if (apiKey === void 0) return void 0;
  const keyForFetch = apiKey.trim() || (existing ? await context.secrets.get(providerSecretKey(existing.id)) : "");
  const fetched = await vscode10.window.withProgress({ location: vscode10.ProgressLocation.Notification, title: "正在获取模型列表…" }, () => ocFetchModels(baseUrl, keyForFetch));
  const modelsText = await vscode10.window.showInputBox({ title: "提供商 · 模型", prompt: fetched.length ? `已从 /models 获取 ${fetched.length} 个，可删减；逗号分隔` : "未能自动获取，请手动填写模型 ID，逗号分隔", value: (existing?.models?.length ? existing.models : fetched).join(", "), ignoreFocusOut: true });
  if (modelsText === void 0) return void 0;
  const models = modelsText.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean);
  return ocUpsertProvider(context, { id: existing?.id, name: name.trim(), baseUrl, models, source: existing?.source }, apiKey);
}
function ocReadJson(file) {
  try { return JSON.parse(ocFs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")); } catch { return void 0; }
}
function ocReadText(file) {
  try { return ocFs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""); } catch { return void 0; }
}
// AllDe arena-rate-badge-20261224: 统一解析官方积分倍率与免费标识（WorkBuddy / 灵犀 / Kiro / /v1/models 通用字段）
function ocNormalizeRateBadge(raw) {
  if (raw === null || raw === void 0 || raw === "") return null;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) return null;
    if (raw === 0) return { badge: "\u514D\u8D39", free: true, numeric: 0 };
    const n = Math.round(raw * 1000) / 1000;
    return { badge: "x" + String(n), free: false, numeric: n };
  }
  const s = String(raw).trim();
  if (!s) return null;
  if (/^(?:free|\u514D\u8D39(?:\u6A21\u578B)?|0+(?:\.0+)?\s*x|x\s*0+(?:\.0+)?)$/i.test(s.replace(/\s*(?:credits?|credit|\u79EF\u5206|\u70B9\u6570|\u500D\u7387)\s*$/i, ""))) {
    return { badge: "\u514D\u8D39", free: true, numeric: 0 };
  }
  const cleaned = s.replace(/\s*(?:credits?|credit|\u79EF\u5206|\u70B9\u6570|\u500D\u7387)\s*$/i, "").trim();
  const m = /^([~～≈])?\s*(?:[xX×]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*[xX×]|(\d+(?:\.\d+)?))$/.exec(cleaned);
  if (!m) return null;
  const approx = m[1] ? "~" : "";
  const numStr = m[2] || m[3] || m[4] || "";
  const n = Number(numStr);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n === 0) return { badge: "\u514D\u8D39", free: true, numeric: 0 };
  const pretty = /^\d+\.0+$/.test(numStr) ? String(Math.round(n)) : numStr;
  return { badge: approx + "x" + pretty, free: false, numeric: n };
}
function ocExtractRateFromDescription(desc) {
  if (typeof desc !== "string" || !desc.trim()) return null;
  const m = /(?:\u500D\u7387|multiplier|credits?)\s*[:：]?\s*([~～≈]?\s*(?:[xX×]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*[xX×]|\u514D\u8D39|free))/i.exec(desc);
  return m ? ocNormalizeRateBadge(m[1]) : null;
}
function ocParseClockMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!m) return -1;
  const h = Number(m[1]), min = Number(m[2]);
  return Number.isFinite(h) && Number.isFinite(min) && h >= 0 && h <= 24 && min >= 0 && min < 60 ? h * 60 + min : -1;
}
function ocCurrentMinutesInTz(now, tz) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz || "Asia/Shanghai", hour12: false, hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(now));
    const h = Number(parts.find((p) => p.type === "hour")?.value);
    const m = Number(parts.find((p) => p.type === "minute")?.value);
    if (Number.isFinite(h) && Number.isFinite(m)) return (h % 24) * 60 + m;
  } catch {}
  const d = new Date(now + 8 * 3600e3);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
function ocIsWorkBuddyPromoActive(promo, now) {
  if (!promo || typeof promo !== "object" || promo.enabled === false || promo.kind !== "discount" || !promo.discount) return false;
  const sched = promo.schedule && typeof promo.schedule === "object" ? promo.schedule : null;
  if (sched) {
    if (sched.validFrom) {
      const from = Date.parse(sched.validFrom);
      if (Number.isFinite(from) && now < from) return false;
    }
    if (sched.validUntil) {
      const until = Date.parse(sched.validUntil);
      if (Number.isFinite(until) && now > until) return false;
    }
    if (Array.isArray(sched.daily) && sched.daily.length) {
      const cur = ocCurrentMinutesInTz(now, sched.timezone || "Asia/Shanghai");
      const hit = sched.daily.some((win) => {
        const s = ocParseClockMinutes(win?.start), e = ocParseClockMinutes(win?.end);
        if (s < 0 || e < 0) return false;
        return s <= e ? (cur >= s && cur <= e) : (cur >= s || cur <= e);
      });
      if (!hit) return false;
    }
  }
  return true;
}
function ocLoadArenaRateCatalogFromDir(rootDir) {
  const catalog = { wbIntl: { models: new Map(), promotions: [] }, wbCn: { models: new Map(), promotions: [] }, lingxi: new Map(), kiro: new Map(), devin: new Map(), serpentai: new Map(), github: new Map(), infinallFree: false };
  if (!rootDir) return catalog;
  const pickJson = (...rels) => {
    for (const rel of rels) {
      for (const prefix of [ocPath.join(rootDir, "\u6570\u636E", "\u7B2C\u4E09\u65B9"), ocPath.join(rootDir, "\u7B2C\u4E09\u65B9")]) {
        const j = ocReadJson(ocPath.join(prefix, ...rel));
        if (j !== void 0) return j;
      }
    }
    return void 0;
  };
  const ingestWb = (json, target) => {
    const models = Array.isArray(json?.data?.models) ? json.data.models : Array.isArray(json?.models) ? json.models : [];
    for (const m of models) {
      const id = String(m?.id || m?.Id || "").trim().toLowerCase();
      if (!id) continue;
      const rate = ocNormalizeRateBadge(m?.credits ?? m?.Credits);
      if (rate && !target.models.has(id)) target.models.set(id, rate);
    }
    const promos = Array.isArray(json?.data?.modelPromotions) ? json.data.modelPromotions : Array.isArray(json?.modelPromotions) ? json.modelPromotions : [];
    for (const p of promos) if (p && typeof p === "object") target.promotions.push(p);
  };
  // rate-badges-20261224: 模型助手 v2238 起实时目录缓存（models-cache-{intl,cn}.json）带 Credits，比内置快照新，先读
  const ingestWbCache = (arr, target) => {
    for (const m of Array.isArray(arr) ? arr : []) {
      const id = String(m?.Id || m?.id || "").trim().toLowerCase();
      if (!id) continue;
      const rate = ocNormalizeRateBadge(m?.Credits ?? m?.credits);
      if (rate && !target.models.has(id)) target.models.set(id, rate);
    }
  };
  ingestWbCache(pickJson(["workbuddy", "models-cache-intl.json"]), catalog.wbIntl);
  ingestWbCache(pickJson(["workbuddy", "models-cache-cn.json"]), catalog.wbCn);
  ingestWb(pickJson(["workbuddy", "catalog", "product-config-intl.json"]), catalog.wbIntl);
  ingestWb(pickJson(["workbuddy", "catalog", "product-config-cn.json"]), catalog.wbCn);
  const lx = pickJson(["lingxi", "models-cache.json"]);
  for (const m of Array.isArray(lx?.models) ? lx.models : Array.isArray(lx) ? lx : []) {
    const id = String(m?.key || m?.id || "").trim().toLowerCase();
    if (!id) continue;
    const rate = ocNormalizeRateBadge(m?.multiplier);
    if (rate && !catalog.lingxi.has(id)) catalog.lingxi.set(id, rate);
  }
  const kiro = pickJson(["kiro", "models-cache.json"]);
  for (const m of Array.isArray(kiro) ? kiro : Array.isArray(kiro?.models) ? kiro.models : []) {
    const id = String(m?.Id || m?.id || "").trim().toLowerCase();
    if (!id) continue;
    const rate = ocNormalizeRateBadge(m?.RateMultiplier ?? m?.rateMultiplier ?? m?.rate_multiplier);
    if (rate && !catalog.kiro.has(id)) catalog.kiro.set(id, rate);
  }
  // rate-official-only-20261224: infinall 限时活动（promo.json unlimited=true，如年终不限量）期间所有官方模型标「免费」；3 天没刷新视为过期
  const ip = pickJson(["infinall", "promo.json"]);
  if (ip && ip.unlimited === true) {
    const at = Number(ip.checkedAt) || 0;
    catalog.infinallFree = !at || Date.now() / 1e3 - at < 3 * 86400;
  }
  // rate-badges-20261224: Devin（Windsurf）上游 credit_multiplier，模型助手 v2238 起写入 devin/models-cache.json
  const dv = pickJson(["devin", "models-cache.json"]);
  for (const m of Array.isArray(dv?.models) ? dv.models : []) {
    const id = String(m?.uid || m?.id || "").trim().toLowerCase();
    if (!id || m?.creditMultiplier === null || m?.creditMultiplier === void 0 || m?.creditMultiplier === "") continue;
    const rate = ocNormalizeRateBadge(Number(m.creditMultiplier));
    if (rate && !catalog.devin.has(id)) catalog.devin.set(id, rate);
  }
  // rate-badges-20261227: SerpentAI（cost_x / CostX）与 GitHub Copilot（billing.multiplier）上游倍率兜底读取
  const sa = pickJson(["serpentai", "catalog_cache.json"]);
  for (const m of Array.isArray(sa?.models) ? sa.models : Array.isArray(sa) ? sa : []) {
    const id = String(m?.Id || m?.id || "").trim().toLowerCase();
    const cx = m?.CostX ?? m?.cost_x ?? m?.costX;
    if (!id || cx === null || cx === void 0 || cx === "") continue;
    const rate = ocNormalizeRateBadge(Number(cx));
    if (rate && !catalog.serpentai.has(id)) catalog.serpentai.set(id, rate);
  }
  const gh = pickJson(["github", "models-cache.json"]);
  for (const m of Array.isArray(gh?.models) ? gh.models : Array.isArray(gh) ? gh : []) {
    const id = String(m?.id || m?.Id || "").trim().toLowerCase();
    const mul = m?.multiplier ?? m?.Multiplier;
    if (!id || mul === null || mul === void 0 || mul === "" || Number(mul) < 0) continue;
    const rate = ocNormalizeRateBadge(Number(mul));
    if (rate && !catalog.github.has(id)) catalog.github.set(id, rate);
  }
  return catalog;
}
var OC_ARENA_RATE_CACHE = { at: 0, sig: "", catalog: null };
var OC_RATE_FILES_SIG = "";
function ocArenaRateFilesSig() {
  const parts = [];
  try {
    for (const r of ocArenaRoots()) {
      for (const rel of [["workbuddy", "models-cache-intl.json"], ["workbuddy", "models-cache-cn.json"], ["workbuddy", "catalog", "product-config-intl.json"], ["workbuddy", "catalog", "product-config-cn.json"], ["lingxi", "models-cache.json"], ["kiro", "models-cache.json"], ["devin", "models-cache.json"], ["serpentai", "catalog_cache.json"], ["github", "models-cache.json"], ["infinall", "promo.json"]]) {
        for (const pre of [ocPath.join(r.root, "\u6570\u636E", "\u7B2C\u4E09\u65B9"), ocPath.join(r.root, "\u7B2C\u4E09\u65B9")]) {
          try { const st = ocFs.statSync(ocPath.join(pre, ...rel)); parts.push(rel.join("/") + ":" + st.size + ":" + st.mtimeMs); } catch {}
        }
      }
    }
  } catch {}
  return parts.join("|");
}
function ocGetArenaRateCatalog(now = Date.now()) {
  if (OC_ARENA_RATE_CACHE.catalog && now - OC_ARENA_RATE_CACHE.at < 15e3) return OC_ARENA_RATE_CACHE.catalog;
  const merged = { wbIntl: { models: new Map(), promotions: [] }, wbCn: { models: new Map(), promotions: [] }, lingxi: new Map(), kiro: new Map(), devin: new Map(), serpentai: new Map(), github: new Map(), infinallFree: false };
  try {
    for (const r of ocArenaRoots()) {
      const c = ocLoadArenaRateCatalogFromDir(r.root);
      for (const [k, v] of c.wbIntl.models) if (!merged.wbIntl.models.has(k)) merged.wbIntl.models.set(k, v);
      merged.wbIntl.promotions.push(...c.wbIntl.promotions);
      for (const [k, v] of c.wbCn.models) if (!merged.wbCn.models.has(k)) merged.wbCn.models.set(k, v);
      merged.wbCn.promotions.push(...c.wbCn.promotions);
      for (const [k, v] of c.lingxi) if (!merged.lingxi.has(k)) merged.lingxi.set(k, v);
      for (const [k, v] of c.kiro) if (!merged.kiro.has(k)) merged.kiro.set(k, v);
      for (const [k, v] of c.devin || []) if (!merged.devin.has(k)) merged.devin.set(k, v);
      for (const [k, v] of c.serpentai || []) if (!merged.serpentai.has(k)) merged.serpentai.set(k, v);
      for (const [k, v] of c.github || []) if (!merged.github.has(k)) merged.github.set(k, v);
      if (c.infinallFree) merged.infinallFree = true;
    }
  } catch {}
  OC_ARENA_RATE_CACHE = { at: now, sig: "", catalog: merged };
  return merged;
}
function ocLookupWorkBuddyRealmRate(realmBucket, modelKey, now) {
  if (!realmBucket || !modelKey) return null;
  const base = realmBucket.models.get(modelKey) || null;
  const promos = (realmBucket.promotions || [])
    .filter((p) => Array.isArray(p?.modelIds) && p.modelIds.some((x) => String(x || "").trim().toLowerCase() === modelKey) && ocIsWorkBuddyPromoActive(p, now))
    .sort((a, b) => (Number(b?.priority) || 0) - (Number(a?.priority) || 0));
  for (const promo of promos) {
    const disc = promo.discount;
    if (disc?.factor === 0) return { badge: "\u514D\u8D39", free: true, numeric: 0, promo: true };
    if (disc?.discountedCredits !== void 0) {
      const r = ocNormalizeRateBadge(disc.discountedCredits);
      if (r) return { ...r, promo: true };
    }
    if (Number.isFinite(Number(disc?.factor)) && base && Number.isFinite(base.numeric)) {
      const r = ocNormalizeRateBadge(Math.round(base.numeric * Number(disc.factor) * 100) / 100);
      if (r) return { ...r, promo: true };
    }
  }
  return base;
}
function ocResolveModelRate(opts = {}) {
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const modelId = String(opts.modelId || "").trim();
  const upstreamModel = String(opts.upstreamModel || "").trim();
  const arenaKind = String(opts.arenaKind || "").trim().toLowerCase();
  const provHint = String(opts.providerName || "") + " " + String(opts.providerId || "");
  const official = opts.official && typeof opts.official === "object" ? opts.official : null;
  const pricing = opts.pricing || official?.pricing || null;
  // rate-official-only-20261224: 只给官方模型显示倍率；gx/、cowork/、codex/ 等带变体前缀的不显示
  if (/^[a-z0-9._-]{1,24}\//i.test(modelId.replace(/^[^：:/]{1,32}[：:]\s*/, ""))) return null;
  if (official?.rateBadge) {
    const direct = ocNormalizeRateBadge(official.rateBadge);
    if (direct) return direct;
  }
  const cat = opts.catalog || ocGetArenaRateCatalog(now);
  const stripVariant = (raw, prefixRe) => String(raw || "").trim().replace(prefixRe, "").replace(/^(?:gx|cowork)\//i, "").trim().toLowerCase();
  const isWorkBuddy = arenaKind.startsWith("workbuddy") || /^workbuddy[：:]/i.test(modelId) || /workbuddy/i.test(provHint);
  if (isWorkBuddy) {
    const candidates = [...new Set([stripVariant(modelId, /^workbuddy[：:]\s*/i), upstreamModel ? stripVariant(upstreamModel, /^workbuddy[：:]\s*/i) : ""].filter(Boolean))];
    const isCn = arenaKind === "workbuddy-cn" || /(?:国内|workbuddy[-_ ]?cn)/i.test(provHint);
    const isIntl = arenaKind === "workbuddy-intl" || /(?:国外|国际|海外|workbuddy[-_ ]?intl)/i.test(provHint);
    const buckets = isCn && !isIntl ? [cat.wbCn] : isIntl && !isCn ? [cat.wbIntl] : [cat.wbIntl, cat.wbCn];
    for (const key of candidates) {
      for (const bucket of buckets) {
        const hit = ocLookupWorkBuddyRealmRate(bucket, key, now);
        if (hit) return hit;
      }
      if (/-free$/i.test(key)) return { badge: "\u514D\u8D39", free: true, numeric: 0 };
    }
  }
  const isLingxi = arenaKind === "lingxi" || /^(?:\u7075\u7280|lingxi)[：:]/i.test(modelId) || /(?:\u7075\u7280|lingxi)/i.test(provHint);
  if (isLingxi) {
    const candidates = [...new Set([stripVariant(modelId, /^(?:\u7075\u7280|lingxi)[：:]\s*/i), upstreamModel ? stripVariant(upstreamModel, /^(?:\u7075\u7280|lingxi)[：:]\s*/i) : ""].filter(Boolean))];
    for (const key of candidates) {
      const hit = cat.lingxi?.get(key);
      if (hit) return hit;
    }
  }
  const isKiro = arenaKind === "kiro" || /^kiro[：:]/i.test(modelId) || /\bkiro\b/i.test(provHint);
  if (isKiro) {
    const candidates = [...new Set([stripVariant(modelId, /^kiro[：:]\s*/i), upstreamModel ? stripVariant(upstreamModel, /^kiro[：:]\s*/i) : ""].filter(Boolean))];
    for (const key of candidates) {
      const hit = cat.kiro?.get(key);
      if (hit) return hit;
    }
  }
  const isDevin = arenaKind === "devin" || /^devin[：:]/i.test(modelId) || /\bdevin\b/i.test(provHint);
  if (isDevin && cat.devin?.size) {
    const candidates = [...new Set([stripVariant(modelId, /^devin[：:]\s*/i), upstreamModel ? stripVariant(upstreamModel, /^devin[：:]\s*/i) : ""].filter(Boolean))];
    for (const key of candidates) {
      const hit = cat.devin.get(key);
      if (hit) return hit;
      // 网关把思考档位变体（-low/-high…）合成一个模型时：各档位倍率一致才显示
      const fam = [...cat.devin].filter(([k]) => k.startsWith(key + "-")).map(([, v]) => v);
      if (fam.length && fam.every((v) => v.badge === fam[0].badge)) return fam[0];
    }
  }
  const isSerpentAi = arenaKind === "serpentai" || /^serpentai[：:/]/i.test(modelId) || /\bserpentai\b/i.test(provHint);
  if (isSerpentAi && cat.serpentai?.size) {
    const candidates = [...new Set([stripVariant(modelId, /^serpentai[：:/]\s*/i), upstreamModel ? stripVariant(upstreamModel, /^serpentai[：:/]\s*/i) : ""].filter(Boolean))];
    for (const key of candidates) {
      const hit = cat.serpentai.get(key) || cat.serpentai.get(key.replace(/\//g, ":"));
      if (hit) return hit;
    }
  }
  const isGithub = arenaKind === "github" || /^github[：:/]/i.test(modelId) || /\bgithub\b/i.test(provHint);
  if (isGithub && cat.github?.size) {
    const candidates = [...new Set([stripVariant(modelId, /^github[：:/]\s*/i), upstreamModel ? stripVariant(upstreamModel, /^github[：:/]\s*/i) : ""].filter(Boolean))];
    for (const key of candidates) {
      const hit = cat.github.get(key);
      if (hit) return hit;
    }
  }
  const isInfinall = arenaKind === "infinall" || /^infinall[：:]/i.test(modelId) || /infinall/i.test(provHint);
  if (isInfinall && cat.infinallFree) return { badge: "\u514D\u8D39", free: true, numeric: 0, promo: true };
  const fromDesc = ocExtractRateFromDescription(opts.description || official?.arenaDesc || "");
  if (fromDesc) return fromDesc;
  if (pricing?.isFree === true || /:free$/i.test(modelId)) return { badge: "\u514D\u8D39", free: true, numeric: 0 };
  return null;
}
function ocReadCcSwitchDb(file) {
  // CC-Switch 3.x 把提供商存在 SQLite（providers 表：app_type, name, settings_config JSON）
  if (!ocFs.existsSync(file)) return [];
  const sql = "SELECT app_type, name, settings_config FROM providers";
  try {
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(file, { readOnly: true });
    try { return db.prepare(sql).all(); } finally { db.close(); }
  } catch {}
  try {
    const py = "import sqlite3,json,sys;c=sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True);print(json.dumps([dict(app_type=a,name=n,settings_config=s) for a,n,s in c.execute(sys.argv[2])]))";
    for (const exe of ["python", "py", "python3"]) {
      try {
        const out = require("child_process").execFileSync(exe, ["-c", py, file, sql], { encoding: "utf8", timeout: 8e3, windowsHide: true });
        return JSON.parse(out);
      } catch {}
    }
  } catch {}
  return void 0;
}
function ocDetectImports() {
  const home = ocOs.homedir();
  const found = [];
  const codexToml = ocReadText(ocPath.join(home, ".codex", "config.toml"));
  if (codexToml) {
    const auth = ocReadJson(ocPath.join(home, ".codex", "auth.json")) || {};
    const topModel = (codexToml.match(/^\s*model\s*=\s*"([^"]+)"/m) || [])[1];
    const re = /\[model_providers\.([^\]]+)\]([\s\S]*?)(?=\n\s*\[|$)/g;
    let m;
    while (m = re.exec(codexToml)) {
      const body = m[2];
      const baseUrl = (body.match(/base_url\s*=\s*"([^"]+)"/) || [])[1];
      if (!baseUrl) continue;
      const envKey = (body.match(/env_key\s*=\s*"([^"]+)"/) || [])[1];
      const apiKey = (envKey && process.env[envKey]) || auth.OPENAI_API_KEY || "";
      found.push({ source: "Codex", name: "Codex · " + ((body.match(/name\s*=\s*"([^"]+)"/) || [])[1] || m[1]), baseUrl, models: topModel ? [topModel] : [], apiKey });
    }
  }
  const claude = ocReadJson(ocPath.join(home, ".claude", "settings.json"));
  const env = claude?.env || {};
  if (env.ANTHROPIC_BASE_URL) {
    const base = ocNormalizeBaseUrl(env.ANTHROPIC_BASE_URL);
    found.push({ source: "Claude Code", name: "Claude Code · " + base.replace(/^https?:\/\//, ""), baseUrl: /\/v1$/.test(base) ? base : base + "/v1", models: [env.ANTHROPIC_MODEL].filter(Boolean), apiKey: env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_API_KEY || "", note: "需该端点同时提供 OpenAI 兼容接口" });
  }
  for (const file of [ocPath.join(home, ".config", "opencode", "opencode.json"), ocPath.join(home, ".config", "opencode", "config.json")]) {
    const oc = ocReadJson(file);
    for (const [pid, p] of Object.entries(oc?.provider || {})) {
      const baseUrl = p?.options?.baseURL || p?.options?.baseUrl;
      if (!baseUrl) continue;
      found.push({ source: "OpenCode CLI", name: "OpenCode CLI · " + (p.name || pid), baseUrl, models: Object.keys(p.models || {}), apiKey: p?.options?.apiKey || "" });
    }
  }
  const ccs = ocReadJson(ocPath.join(home, ".cc-switch", "config.json"));
  const ccsApps = ccs?.apps || (ccs?.providers ? { claude: ccs } : {});
  const ccsRows = ocReadCcSwitchDb(ocPath.join(home, ".cc-switch", "cc-switch.db"));
  if (ccsRows === void 0) found.push({ source: "CC-Switch", unreadable: true });
  for (const row of ccsRows || []) {
    let cfg = {};
    try { cfg = JSON.parse(row.settings_config || "{}"); } catch {}
    (ccsApps[row.app_type] ||= { providers: {} }).providers ||= {};
    ccsApps[row.app_type].providers["db:" + row.name] = { name: row.name, settingsConfig: cfg };
  }
  for (const [app, block] of Object.entries(ccsApps)) {
    for (const p of Object.values(block?.providers || {})) {
      const cfg = p?.settingsConfig || {};
      const e = cfg.env || {};
      let baseUrl = e.ANTHROPIC_BASE_URL || e.OPENAI_BASE_URL || (String(cfg.config || "").match(/base_url\s*=\s*"([^"]+)"/) || [])[1];
      if (!baseUrl) continue;
      baseUrl = ocNormalizeBaseUrl(baseUrl);
      if (e.ANTHROPIC_BASE_URL && !/\/v1$/.test(baseUrl)) baseUrl += "/v1";
      found.push({ source: "CC-Switch", name: "CC-Switch · " + (p.name || app), baseUrl, models: [e.ANTHROPIC_MODEL].filter(Boolean), apiKey: e.ANTHROPIC_AUTH_TOKEN || e.ANTHROPIC_API_KEY || e.OPENAI_API_KEY || cfg.auth?.OPENAI_API_KEY || "" });
    }
  }
  return found;
}
// AllDe: 扩展导入来源（国内服务商环境变量、Arena 模型助手、各类 CLI/桌面客户端）
var OC_APPS = {
  arena: ["Arena 模型助手", "A"], dsh: ["DeepSeek Harness (DSH)", "D"], lmstudio: ["LM Studio", "LM"], ollama: ["Ollama", "O"], jan: ["Jan", "J"], aider: ["Aider", "Ai"], openclaw: ["OpenClaw", "OC"], deepchat: ["DeepChat", "DC"], witsy: ["Witsy", "W"], factory: ["Factory Droid", "F"], grok: ["Grok CLI", "G"], openhands: ["OpenHands", "OH"], kilocli: ["Kilo Code CLI", "K"], pot: ["Pot 划词翻译", "P"], zed: ["Zed", "Z"], aichat: ["AIChat", "AC"], mods: ["Mods", "M"], openinterpreter: ["Open Interpreter", "OI"], goose: ["Goose", "Gs"], llmcli: ["llm (CLI)", "L"], sgpt: ["Shell GPT", "SG"], anythingllm: ["AnythingLLM", "AL"], gpt4all: ["GPT4All", "G4"], codex: ["Codex", "Cx"], claude: ["Claude Code", "C"], ccswitch: ["CC-Switch", "CS"], allde: ["OpenCode CLI", "OC"],
  cherry: ["Cherry Studio", "🍒"], chatbox: ["Chatbox", "Cb"], qwen: ["Qwen Code", "Q"], iflow: ["iFlow CLI", "iF"], kimi: ["Kimi CLI", "K"], gemini: ["Gemini CLI", "G"],
  continue: ["Continue", "Co"], crush: ["Crush", "Cr"], codebuddy: ["CodeBuddy", "CB"],
  deepseek: ["DeepSeek", "D"], dashscope: ["阿里云百炼 / 通义千问", "通"], moonshot: ["Kimi 开放平台", "月"], zhipu: ["智谱 GLM", "智"], ark: ["火山方舟 / 豆包", "豆"],
  siliconflow: ["硅基流动", "硅"], minimax: ["MiniMax", "M"], hunyuan: ["腾讯混元", "混"], qianfan: ["百度千帆", "千"], stepfun: ["阶跃星辰", "阶"], baichuan: ["百川", "百"],
  openrouter: ["OpenRouter", "OR"], googleai: ["Google AI Studio", "G"], openai: ["OpenAI", "AI"]
};
var OC_APP_ICON_DATA = {"ark": "data:image/png;base64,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", "baichuan": "data:image/png;base64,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", "ccswitch": "data:image/png;base64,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", "chatbox": "data:image/png;base64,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", "cherry": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAMTElEQVR42uWaa2wd5ZnHf8/7zsw59rGPndRxSUtoEkhKXRWSsikNq8YJH8oK+iFbyURdmjSNkKJmW2lRkdIooq5RRaSKLBfR7gqpSoOSqpG3LIt2V0AFgdIUSDeiGyqXQpuQllwwCXaOL+cyM++zH2bOxU6cY4f00450ZB35nZn/c/s/tyNcxqUg9PcLQ0PClboGB52A8te6FET7+qz29dm/2jv6+4329VmFWStmVge1r8/K4GBc+75lSzvOLUY1Rxyby0YsolgrhGEJzzsme/eONr5zNlaRZhqRgQEHoF/9ag7f/3sXx+uNyApgMSJXxBpOVQ2cRPV/EfkPMpl/l8cfPzsdw5wEaNS6bt68FfgnfP96AOI4+VzJyxiwqT6i6BSqDzM5+YgMDlame0BTAao36Ne+thhjHsPz7khBx4CiahC5nAAWLnQJSZ+piGgqjMX3cWH4inFum+zd+9uZhJAZwW/a9DmsfRLP+zjlcgQYRMyHClIRUG0eeKoKxASBRxSdx7k75YknnruYEOYCnx8cjHXjxpV43jOIJOBFvA8DPgZC57QyMaFhFKmrYZwxuAURjzCMEenA2v/WjRt7ZXAw1v5+c1ELKAiqsGnTfIz5DZ63hDBMwM9Fw8aAKprGiBMhDEONnUMXLxZ3+rQGpRKZbHZ2GlF1WGtQ/QCRVbJnz7HGwK4/o79fRESd6kNkMnMCn9gbrRSLOnn2rBbPn9dIREPQKIo0Kpcl2L5d2nbtonVgQKJcTqIoUp1NGIkY4jjG9+fj3L9Mt4Cp+f3AgNPNm28xmcxGyuV4rpqvTE4SLlokdutWYc0aKZ49K2XnpFgoSMu3vkWwYgUSRfif+AT09OAmJmC2PCBiqVQiguCLnDhxhwwMuGpCTUD29GhqrntqTDAH8C4MNWxrk9bt2/G6ugCYvOoqJn74Q1q/8Q283l4IQ/B94uFhdGgI09oKzs2NwZxTVO9V1f9ExAF4VX/Sr399Kc7dQRTJ9OBu4qOoKsbzMB0dtfzQumED/rJl+CtWJECtRSsVJn7wA7zRUTX5POicdGWIIhD5Aps33yjwW+3rs4YXX0zAOrca329BNWYOtQiABAHm3DktPfZYkoyshTjG/+xna0GNMRQeeQTzhz+ol88jzs01kQgQ4/uC6joAhocbiED1b1L30dkErQOcMThjUMDm84QvvKCFBx5AwzARIooSi1hL8ac/xR08mLiYc2h6rxPBzU0IgF4AurvVo7tbU66+3qpKM+2nL9SoVELL5TQ5J6WA6eiQ6Ne/ZmxggLYdOzC5HAClQ4eY3LePTHc3rlLBlcu4MFQBjOchmQw2CLBwaWpVFZwDkWurSc1rSH6tzZJjZIxGxSJRqYQsWAA33ihm0SKIIsLjx3EnTqBBQHjkCOfvu4+OgQHc2bNMPvwwNp8nGhmBfF7k2muxixahvk948iScOoWcPateNqteSwueczJjpZLEjWXePAPUBRBmtqRLwYejo0RXXSXZDRvwV62qabh2rlCg/KtfUfr5z4mPHqXQ3w/lMpRKuFyObF8fmdtuwy5YMPW+sTHCI0ekeOAA7swZ1Y4O9VTFzCJKmnK9UyUS0XB0FHfDDdJ+772Y9vb0n67OJMZg8nlabr+dYNUqCrt24f74R/A8ZMEC2nbswF+2rK7F6n0imPZ2MmvX4t90E8VHH5XK4cMq8+crzjUVwjQNVmM0mpggWr5c2nbuTMDHcY1ZaqyTFmpEEXbBAvI7d0IuB5kM+YGBBHwUTQFeS2TOoZUKprWV1h070BtukLBQwBmjzbm1id+7OCYUkdw3v4kEQY1VEJmaiJLgAs+DOMZ+5COY7m6yX/4yNo0TPG+q5VQhDNH0OVouI87Rsm0bYRBIHIZNGco0FoAXCGCtRoUC5vOfx1u0qA6+6gZVjq82JM4lZ0RQ5zALF9Jy++3JGc+rg7Y2OS8CQZBk6WrxNzGBt3Ah3tq1hOPjTa3gTS3Bp7qPqhIDmdWrp2ZNVRCh9MILlAYHIQho2bCBzC231I6UDhxAWlqQXK5unTQjh8eOMfnjH8PoKJn168neeitufLxWxWqxiF25kvDZZxP3Up2xf/Iu2TrFMZLJIN3ddZ9NwYfvvMPY7t14mQw4x+SDDxKtXo355CeJjh2j9NRT5L797brWU4u5YpHx3btxx44hbW2MP/ggZv58vE99Cp2YSIQolbBdXYS5nMRxrNba5haYLqHWgxjJZOqBlwoQnzqFxDGmsxOrSjQ+TvHZZzHPP59oLAiQfH5qxSmCGxnBnTmTZGRj0IkJ4rffTgQolxFrk/utRTIZpVhErZ0xu87oQlJtjKIoMW+D6+AcQU8P5uqrid99l0gEb/Ficlu2YOfNIz53jsmf/AT33ntTWUcV+9GPYnt6iF5/HdvRgbS3Y3t60JERiKLE6kGAGxvDFYtirFW5nDyggBgDYUj8zjtw/fVTgJjOTjoeeIDK00+j1uKvW4f4Pq5QwFu4kJbNm4nfemsqXQJiLfl77qGwfTvxyZO0bt2K7e5Gx8bA9xO2ymaJ3n0XmZxU6ey8ZNU6IwulNbV4nkfl4MELRyDOYbu7abn7blruugsJAnR8HJzDnTuHt2QJ7tw54vffn+J6xDFm/nxy27ahQYC97jri0VE0zQUahkkf/corGJGmZbGZyYUARBWvrQ35/e8pvfxyAjyK6kLEMTo+jisUQCTJE9ZW/Zf4z39m4mc/qzNQlXrjGH/lSvybbko0L5KAL5WQ1lbCoSF44w312tqQJo2naVa7WpBMe7uWfvQjwrfeqiWqxmwsnpdY0FrEGKStjeiNN2BsjPD556m8+mrC/VUlpX/9nh7Kv/wldt68hO06O3Hnz1PZvx8vk8Ezpmnj37TzElWs75NR1Yn776d0+HC9fDCmnpBSgOL74BzFJ59EfB+TyTD+0EOJK1UTX6pTb/lyyr/4BeN79hC9+SaVl1+m9OijBIWCBtmsmFl0bI00KjONaKyqkM0iYaiVXbsIb75ZgnXr8JcvR7LZ5KC1SEsLprOTaGgIRkex8+ahIsQffEB84kRShTaAMtksXkcH5rXXiA8fVlElk81iW1sxzs1q+Oc1mGJkpilBKgTi+2LyeQ0PH9bia6/JuO/Tft99BJ/+dOLjaa1jly6Fri7CU6dIOye8666raz8VIi4UkEqFTFeXinMYERFV5BKZN8UYMzKSNPUMD0vqlyca8tfFhQCMiJiODjwRLZ45I/Hbb8NnPjOlzDD5PPn776e4bx8qQsudd2KqdNhQBManT+MZo0aVtBtMWGdm8IoxAH+SwcFY+/qs10CNv2EWLaUANi0NgrY2rbz6qmTXr6/flGrYu/pq2r/znQvqpwYtEh86hPV9zMwefLH0BKov1Zv6tWtdKsArhOFkOvPX2bCTl8vB0JCWp1Ns1U2cq3+qAKMIrKV86BDud79Tv1rszQ68JQwVkYPVpl4alwi6adPTBMGXCMN4Vt0aUAlDLVsrue9/H++aa2rldGrqqf1CWkpHf/kLEzt3EsSxBr4/2y1JjO8bKpVD7N27JrWZS95SXdZZu3s2bjSNYsUvlXTye98jPHq0Tq/TW8e0e6u8+SYT3/0uQbGofhDMZcWj6dT6YRFR+vpk6nS6boX9ZDL/UBurN3PItGeOSyUq5bLY227DX7MGf9myJCcAGkVEx49TOXiQ+LnnCDxPbTaLpzpb34/xfesqlZfMkiW3AlSn0xeO17ds6UL1daz9eDqfb64kVWIRIuc0GhsjBvjYx4TOzsR7RkYww8Nq45igvR1jjJhLUeV08MYYVEeIopvZt+9P9PfLBQJMs8Ln8LxngHlE0ZzG7C4Z0eNKpdqOQKzFZDKIMZhZTBqmgbeIEJXLX/L37/+v6VsaucR+7G8x5ims7aJSmdOKSRuoUqsvmWVmnbJi8n0P584Tx3fLE0/828VWTJde8n3lK8vIZh/H99emc844fYFJAV6pTb2mecI1LvkIw6M4t0X27j0y6yXfBUL09nrx0qXbrOo/4vvLa1ye0KK7IvBFDMbUJhcuik4bkX9lfPyfZXBwXHt7PXnppejDLbrvuiuPtXdizN85575gRBbgeVfGAsnA6z2M+R+ce2bM2gP5PXve/1CL7kZ2erG3165r0MBoX9/8jtbWJaheg0jrXLc6064QY44zNnZMBgc/mOtPDf5//NjjYsLQ12cYHpbqfuGyr+ozLlPb/wflKXlTtJKXWQAAAABJRU5ErkJggg==", "claude": "data:image/png;base64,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", "codebuddy": "data:image/png;base64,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", "codex": "data:image/png;base64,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", "continue": "data:image/png;base64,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", "crush": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAANo0lEQVR42tWa249lV3HGf1Vr7X3O6dOX6Z6eiz3jwcaDwcZJwCLGtgAjZNlBCSAISV4iJXnIWx7yT+QxT3nOU14IipAgSl4cBQzK1YAZhiG+MLaxx3PxeG7d57b3XqsqD2t3T88wExtjETjSUi+p99ldteqrr76q1fIXX3Tn1/ij/Jp/fu0diO/VizxcR6LsBaXK9Wf2oHXvXvc+7/r/48ANzqggtzD0VzoCNwNzx+zA9Qjk7L9aDpgaIoKI4JZ394KQFUwykhVVwR1MneCKOtje9/Q+ioC64/0Swi8vAiKCioAIpkBwEMiaQYshmgEDT8Va300Tx82K0bLHJOeX6wAi5RQrhyCESgkqZIGUE6ENkCjRKP4VmImXZBeBBDu/8ffMAbEb2GPHWFWl32Iq5bSjECqQYaKrBsyXE9Ez1STiUkhGg6NZiAaanVqEephxg4U7iwwNwkB5WzjFnx/3sgsXD16slx4yQdAa8qhlPoa7P3KFTzz2KpfPrPDMM8fxK4bOBFkIsYPgmaHAKHX89iPOudcDL7+iqAKdInsI4HZw+vkhpILT41x7HAh4AK2VMEg0Y+Xg/cYTv/ccHxxeZXgkMh/Bv//zcaJmFCWKEIFBEDaHyiNPzXnlx8r5M2MkC5aF1t4eTrd1wOTGcu0quAjqBQa+C2DHo6CVE2roloRwJPLwkyfYP9pmnh3xxFMPvsqFMxu8+L01NqxDPDKOxrHDLY99MrJyJPOhlczkWsuPnoU33qrJjZAMTGQvin9+KSEiiAqiQAAJ/c9KdpcNDVuCZkW552NnOXrwNULK1DonWyLKeT7z6En0iLBYUnI15a4PTPjslzvufXRB65l6NfLYlxo+8dmWldEM35vpv5AWkh6NAhIdIkgFEmV3H0dKWoaN++c8/OArrOeWAUAWKg3kruL96xf49EOvMVt18lrFa2fX+Mbfj/ifbw2oqZldyjz9d5F//QZsN7EclL9LBxRD1CGAKWR1LGSIPd4rkJEhY0PGLTbu6A4IH3/4Fe5eeosRgWFoiBJwSagKmPPo/ac5dHzGfKlmUjWcnTrPfLPi2rnMS99XnvvPJS5Nl5imSCtaWMsyHnx3vbMI9LBBe30VgCjkAciyI8sZHWR0rHRrwuLggMcff4mHjp5m3MHIE1XeIRBHxPDkrA/O84VHf8zSEePaODAfBc4m41vfGnLyh0tMAsxVyRp/MSmhfaUUAQ8G0dE6kEeGD5UuKLYUCBsdm/dO+cSHT/ORO84Suy1CiLgLhvQYKD891FgyPrh+mi8/lfmnf3uYM69GxtLxXy8vUSUjjzLdQsidX2egd+rADdpGIGMgoGrkEeRhwvYpS4ca1o/MOXTsMh86dJEPHrxC1KuYCRIEI1MyXgr/7ehrT5gEclIe2HeWI7/zDM+98CF++OoKF89D92bNIDmSrcgND1gneAiIOGKC5Bsdkr0t5V4HSnUFjeADSCNj/0OXeOyRt7j7yDYby2dZUcO9IXmgdSVIKmJstyEowk5EyLm8e+dERaD2GoIzt4pXLx/mxQsHOPn9TZofLpOmhiwEOsEzuHHdAX8HEPKewTRAInPnJvzm717g7oPPs+7C0BOzBKoOOAFH3RF3XBToAKHrIqnrWBqPMOt2adlyIOUG8xqVOQ+sv8RvbZ7h4bs2+dvZQ9ipMUGdrIXJbuySbpPEASn63Zwk5axazxysM38yVO66POLbPuZUGnDOlpmFis4jhawMcEwN94xlpZIVXv7JBf78j/+GtmlQAcuJNR3w13/1Vb72D99hLSzhpnSsMs8tWs2QeoRXiVqMzaWO/csTht6iYogkXEqhNblNBMSdIUYrgY2U+dKqcqwTDjx7J8/fcZUX1i4y65z9RFbVWCMxyoKKEtwxIKkykDlXti9w4sQ5ks2pfQgGgcCpk69glaLSgLdkbUBWeeal41w6a6xZYDxqeOLJxOqq849fSZy7XONR8O42EdjJexVnEZVBTnxxv/DAEBbSMbww4pPfez+Sl7kQ4Q2vuCiBbYStAHOFTiJIZJAzevo+9sudfPgD6wwZYgF86BjG0fdvcmxzBfvpPcTpGjMJnNg6yInvHqWeREiwNDDuuXfG8fucjX2OUmQFt0ziPiQBJ6sxMPj8PuHTB8sftEGJV1wPPPupN/jOgy+zkudsaMMR7xgLjD1RA7UuiJMN4tceg8dO0d75ClQ1fqllMK3gaGAWMsPLq+jTH0Uff54LR7f46jc/zulvH2Z5KoTtjM7g3mMdSyqcPAUea5qskG+RxOJO5U4OinXO46vO4xvQJkViQLOTKvBt46PPHuHlI5d5c33Cwiu2PKDSUIsSgM6G5PFlBp//D9rxFrlSAhWDk0I43TH/U6MKHbZp5C98Dx/Pee6N47x68jADy+QuYgksBJ5/3dAOZFDTtYaY43sEku7sHVgEw9vEp8aZJzcV2oC6Iqa4BzQpjSjpqvGxE+8j5H3MXJhKYibQoUXFihHykGbfJRbR8FxT2RXCZyqaP1vC6o5oS7hM8eUtLtuY507dh20l4qLCOidlwXPGqGglMM9ORnBulhJmuEKOQnB4oG753MHICLBYGnLtJwpdAsnQBGHfa6scujQm0yIekayId7hb3y842WuiVQSMzpeYS0uqGypfIgm4VVSuvPHmHVx8fZlBC3SOJEFMEQtYB97p7hRAbsoBdQQVp7OOo5L4ozsiywhGaRcBMt4vIXdG6pxuIey/uIZopPsZySu4OCZOlowpWIiltpjQieH9WYpELl5do70mhC4WlnKIO53eTsd0W8kTQJPxvpT5g0OB/bE3SK5/bccBwzFXzMFbGF7bh1BReUaRn9EsAqCKAdmNLE6S8h7vgWsIV+c1moxgGcnW15UdGfh2Yi45MTq/v1lzvFayQdDSLSaF5GAo7pAMUpWZi2MZclvMjChoCz4gkzHJBAJmxUCjyPGAIOYoQicQXHAy7TwirQKJSozaE0Ql5Eij4OK4Xe8U5QYHQuZL48D9YyMhBBHwUr0zZSUpq+sTtcFwgdQDM6IEFwJKwMGNJKUF7bwkdsYRUUSMKErwXFrFPnJiULtjE3jwN+YMR0O++23HtMbU6TK3hFL8w2XnkXUn5974XdhcX52WaHQCrQidFKO6ntCiC0H7wUQ/80EDSTKNaYmCSJkFCVQIAwmYy67gJsPQI8cfTDzxuY7hQIiN8t8/gGkTdh39GQc+ua/GzEvHxHWNwZ78iUAnThucBbAAtkW4psJ4p3tDwIVkQg41np1ZjGwHZ0akyy0QidTUKozJ7MuZEALaKCEZJom7jxsbhwMhGnfdN+DUC7C1cNDCRGVGdP2gY/Yd0Vtgs+NAYg9sBOYizIGFwAJnJtCokCm6W2RIh9NGZSFwRVsupsP8dL7GwhpWBw1xMGNIx0gyA6vYFucwHdNpQFqn6eDpryuxC4yWhnz9K8K8q7CUS+huEYO4F1U7Ki8rdF4MT1JOfN470eDMRUokDJSASqTVCUkGTBjw8tZ+Xjx/jEuXh2xNKmbiDEbC8sqCOw9c4s6N86xVc3JV0TpcuxagMZocyBJ45l8ioxqmKdPmBixyuzlvRPsTl/KMA7mfHncCDdAKNOrMg9MITBFmBos3l6jnK1wcnUXTfs5tHeD0mQNcPLfGbK50GbILrjC5BtfeGvD6T5cZrR7mwKG3OLpvhj0/ZvLiMiE5i7lSG5yfBmJ2sihuXtrabLesCNL9pfsu7mUnUaERaAI0Cq3CpHImEWbibNcwHQizQWL+gW3yvparWyOuvLXGonMsGK052YXOyqgdBXMvtCxKVzlrV5xjP1IGC8NnmdRqIWXzsrKW2ejN0NlzixN3jLde5LVSDG4UGnEW6rSqNCLl9BUm4mxhtB6ZvbjBtao8S51QjLaNGAEUhF4GZ6hdCNLQhcj6m86RHwmDeUtOFbGtEIeQ2R0IuJe9uyB669FcDDu475vApjc+CSwUZqK0YkwRJggTFeYCncEiCYuBk6KTROg80BKxvpEvQt3RXOgVBKkD61cCGyeF6qphoXB0l8HMEdtV93g/vyz5e+sJUOz2wKYUqp0oOIvgLFSYqbAdYFthojATYaZ9cpvQdlKKHeUWZifovrdjcmgqGE0rNk4kVi4rnTie+0s+u23b+39LiV3De+Zp1enEe/w7C3EmAbaDMAkFQrMAM4UulO9az3AufcixXQciCu7kACuNs3kiUV0KNCIkFepUWEPe5Z1vzF6Mb0ovX5inx/9chVkQZgHm0ZlHZ6bKIkAbhFa81AuHrtc8JcfK1V4ExIwuZCqrWD2RGLzhhKA0DiEVttNe6Pi7uWbdC5suOLN+zbXgfTs4UykwmqrT6nWopZ5VOm6tU3BIktBYsXpywfKZ0hyZgpoj7+wa7B04IAU2c4V5KHy/pcIkFuhMKdCZq+zJFysyW/pTvIWUzuJ4rFj/SWblxYDmCo/gycqdw3vwrwKx4FhKDkhmAUxFmQZnKrAQYR4KtSYRFmKlQitkCQX/Wpy64fDN0JEwfD0z/gGoV3Ta31SiyNuP/t+ZA7OdZFVnqsIkCJNQHCiwgUUolNpon+y9OvUd8XfTybtkJDrjs4Hl7wdGnWC1o/ZemHyTA/Pg1x0IyjQI00CfwGXWs9C+KouVJqePgPhN6rUfSZoq1SyzeqJjOK1oBo74e288wP8CSB1lmXoLElYAAAAASUVORK5CYII=", "dashscope": "data:image/png;base64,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", "deepseek": "data:image/png;base64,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", "gemini": "data:image/png;base64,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", "googleai": "data:image/png;base64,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", "hunyuan": "data:image/png;base64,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", "iflow": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAMBklEQVR42rWaaZAd1XXHf+d291tmnoTQSEgzRHiQxCLJDNhCsRJQHJAJy4BjMCEGnMROlVOVDw7YDg75kspSTmywzZJUxS47pogTp5LgxOVAbLOE1VEQAZRCEptGi7V4RswMo1nfe933nnzo22/6zbxZJOBWdU336zu3/2c/95wrnORQVQMgIi732weAjcBm4P1AN9ABLPNTRoAh4CCwG3gBeFVEduXWkHTZ6XUXM+QkwQciYv39KuB3gCuADwLLT5IXQ8BLwOPA34tI/8xvvGtDVYPc/TpV/StVHdDmkfjLqqrT2cP5d9m8/BhV1XtV9bxW33xXwKuqqOqdqnoo9+EMUCvACw2XIzgb/ap6h6oW3zERHrDx9z2q+ljuQ3ETaKdqraqzCyB26Rzn5iQmG8+o6sbM5rx9nDLnP6qqIzk1aYJpbWugSaya1NPLJi3mtCbE5tYfVNXrFpKEtOI8YETEqurngK/7Vw4w2TznwPgndXDkgKX/oDJwwPJ2v6M2Bq4OYSCUy8KSDqHjTMPKbuGMbsPSlZL7JkgzEgsEQALcISL3eiKciOhCBAQe/B8A93ngZODzH6vXlZeeTnhlZ8Kxg5bqCaUQCmEghAYCEQLAIIiC2HSRZasNXecbNn44oPMc02CCmCYozuMT4HYRua+Vh5KZPl5EnKr2Av8GRPl5ea6/tCPh0R9UOX5YMQ5KJSEKIVAQDzw0ggGMemIEAgNaF2wMYRHWbg64+NdDTu8U0Fks1dz3rxORhzOMswjIgd8I7ACW5tUmAz8+pnz/u1WefzYmFCgWPTgFQYgMiIKLBRcrBSMEgRCKl4RLdSOMhDCEpAZtpwtbbwzZsK2lqmdgx4FLReSVvCQkp/cAJeC/gK2twPf3W7513xT730xYUhEMglEwkgLHCklNKUTQuSZgxSrD8g5D+2mpdMQJUyeU8WHH+CAMH1WSGpggZfXm3pAP3RCCeGDSRIQBngG2e1tweQIyvb8DuCtnRA2dP3bUcs9XJ+g/alnSZhCX/nMgKXfjKrRVhM1bIz6wNWL1WYbK0rm9X20Cho46Du5yvLkjYXwYbAKbrwu45BNR+t1mIjJMd4rIVzLMklk3sB54FliZGW0GfmxM+csvjXFwv6W9LOByBipgq3Dh5pDem8qs6Z62RHUpA5r02q+ZN9jxYeXlHyXsfcpSnVAuvSVi87XhTMO2fqUB4FeAPvxr9a7ps8AqbzhGddqK/u6BSfa+kVAsQ2wVB1hVLFCtw1XXF/nMF9pY021QTVVONV3dBKn6Na4g/V11msDKcmHbrRG/9vsRp60UdjyU8LPdrjHPj8DD6QR+N3OnkkvM9gHtmXFn3H/muTp33TtGpSyITnM9MkJcVX7z5jZ6P1acy58vMmp6OwvgrQPKw/fUKZTgxj8tUiw3uZuMnEHg/SJyPBPQJ4GKn9AAPzml/ONDk0gAVsGRch+B0QnHZVcU6f1YscHJUwLv1zNBKpGVZwu9t0eMvuXY9ZNkplvNnlb6TBijqgXg6rzLcp7OR5+q0nc4IYwgUU+EKJNVWLs25KZPlBs6fsrg8+hMKokz1hp+9dMFdj+RMDU2KzZYz+irVDUwwLnARZmeqaYqUq0pT+6oe86nOu8A61IiPn5jifaK4Nx0OjB3XjV9LTSMSSVx/raArvMMe55OGg4hlxGIx7zJABf43ZPNq8++Qwmv9sUUShBr+tKJMlVXNm0K+cUtBVQhCLxXmUcC2ftFS8nP/eC1IUOHHM42ScF4rMuBCwywpVXsHh1TRidST+BUURQnUEuU7ZcXQVKO/vyI4/U9MYcPWKydzXmA4QHHgVctR/ocSbwI/B7sqrMNHd2GoZ85RJqkkEG9OPR72IaBZISu6QpY0WE4Maq0l9KcZmJK6eoMuHBTmiIliXLv3eOMDDqWthtu++MKv3C2aUTuDMgPH6yx72VLW0X4jc+WOKcnWNDosxjQtd5Qr7bMoiVToe48Acb73jWdAbde34ZTGBl3jIw5wghuvanM6adPR5dq3ceDRIkTnSVKVUgSSFCSRLHx4g0aoGONobJcGnFlhjfqDr3+zxKhKtx8bRvrzwp5bmedKIDtlxTZcG7UxD0R77Xm0XGV1AE4Ac1HyEXYRLENgnDO1x1hrvQhrfRwS0+BLT2FlpsP8Ticpl5Kae1mXOaCF1EHyacfxitKWJC5NmLLwoU44HTaePJ6nTHRAmpgrl2rkL5zolhkbleaSdHMSJ0WsJXQF52W54WqQBwrhUhSLgRzgRPiGCaqjsCYVnjStRKoVsEYh87jOm2i7HouYeCAY9kKQ8+2kMoyaUVEtvxI6AtMTUWpWk3ZfyRh47poXg6EEdzyW2UGj1uWnmZY1RU0+f3sfy+7psD6jSHFMpx1TtCkBJlE6lXln/+2xms7EwoGAoTdP034+O1FOlabuWxmSFT1UV9da2xgpmrK4zuqXHVJiTCSRgr8XozMXe58Kuaf/qbKstPShDEwQu2EsuWKAr2fKcxMrTOsjxlgjxeJZjpfLgqjk47n99RhgRTAuelrvlRirjkZqBd+GmOKadSPHVinUBCOH7XEdWam1tndbgP8b/PeOP17VmfIw09XF0wB8rn+fJG11ZzMOfS9Ztn3eoKJIHGK9alLbB3FJUIQzmnMLxjgFWDYm6ozXncv3lDg4LGEJ55PibDuPVAfBWfhJ49Umayp91Rp0Is13Xice2HQCK457gfedl/JVGhX5tKzwFQuCVdsLfHl74wxNOIwZn41OdmRbWB27qzz4osJUSlVncRnvfVEqawQNnwobEg6l07jMb9hfHnix16NAvyOC+Dmq9uoW+XPvnGikd+8G0Tkqxzf++4UjpTzWcrujDJVVbZcFtG+ZFbsyEj5kYjUs4cHgbcakd9Loa0k3PmpJfz7k1P8xTdPYK1iDLOyzpMZ1qbgh4cd998/wfFBh4kgdtpI2SemlM5uwy9/JJoJPnOm48A/ZDsyIyLHgW/7l42IrwpXX1rmlmva+OZDE/zhPSMMDFmCoNkDLbSZyXugIIAjRy1funuMV99MCIspeOd1P3FpfLn+1hJtFWlKa3LlxgdEZEBVTZgrbH0H+JSvTFiRdHemwJ2fXsqBIwnff3yKfYcsv3djO9dsKxPkvEpiW3iJ3IYHv5v78RNVvvcvk4yMKJWSkKgSIIhnbqxKoSis7DQzSzIuV1b560ZLakZh64+AL7cqbPUdTrjtrrfZuz9mSbuh55wCN1xWpuf8iLVnhnO7WoUDxxL2vJbwyONVXn8zoRAI5ShNkkLSCochjb6hgK3BzZ8sc+V1RZxNjT2H6YsicnejsDWjeWeAJ3zhaFZp8eCxhDu+PsL/vVGnEAn1GLrOCFh/ZsjqlQGdKwIqbemS45PK8UHH8UHLoWMJA/1KuQBtBSEUwWha7I2MoJa0zhoKhUCojSkXbY743BcrWUrijMEA/wNcDlR9o1GlRVn9AuA5X2ZhJhFvjypfeeAEP3x6iihIK9G1upLYVF1MLsdxSVozbSsaSlHK4cBXqkOT1krrVaVjWUCgMDqiqUQCqLQZ/uTPl/C+7sCpYkQYBX5JRPbmK9RzldevBf5jRo2+qbz+n89W+ca/jrPvcIySeqzACKraMOqszC6aqkjo66hJHWwMlbKw/ZISN/SWQIWhIUt/v+OtQUffawlXXlnQD19eAoiBG0TkkTnL6y0k8Xnga/M1OCaryg+enOTR/66yuy9m+IQjCoUwAONFIaTldhxokvYM1p4ZcvGmAr3bS1xwftTa3SY466BQwAC3icj9CzY4WrSYvgB8dWaLSX0ek0nDWtjdF7N3f8zevphDP08YfNtRrSthCO0lQ9eKgHPfF9KzrsB560K6zgjIrzWDOZnOA3xeRO6Zq8W0YEfeN/kGWzTh0q5fiyafdar12Gm15rRWdxonLbp5czf5Ev9+RFU/esrt1hlt1o2+9ZlvarumrqRt3bGc1b20KYEt2qxx7vkxVe15R23WFu3Wom9C97+Hje5Dvpku70m33t+f548FjL6LRw0G/PGFdSd71OCdHPZYDfw28BF/2KPjJPky7A97PAY8KCIDp3LYQ05BGvmuTvbbRcAGX2ddzHGbF4G9IvLyfMd4FjP+H3PPFyu5AnypAAAAAElFTkSuQmCC", "kimi": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAORUlEQVR42tWZ3W8dd5nHP7/fb149x2dOzpt9zrFj40Ru2pAQ+hYBdRtVAi1IiIi9gmpXu1XLf7Baod5wsy1SL5BYesEFBXZR2YsqWSqhvUDiotqqpKGKWiraJjjGDXacOrbj2MfnzOuzF84MTihQmkrtjjSa4/G8/J7n+X6/z8uobrcrOzs7KKX4OG8iAoBSCqUUeZ7j+z7WYDDg2rVrpQHFhR+3rVhfsfjCEEsphda6XPzHPRJAuV6tNdbehX9cvX9rFADyPN81gv/n20dsgLqx7/1bQ+npW///pxGxPsqlC/YNH0YoBI0FBtAZIiC5QXJQZKUdIoLWGqUUtm1/dAbIrgVAjtI3JFIy3CxnkEGOA8QoDSp3QGXFDaX3R0ZGPjoD/hiJDKVAtCJNFWpkkum7/p5IbC4v/Df51gKOCshkG1F5uXgRwfO8j8gAVRwEjUYkA1Ho0Sl6//AswcRDBJJRWznBW8/9K/naRXKyMgfYto3jOGxvb39wEheJ5IPkDYVC6d17jdJo4yCpQ3v6OGb/Q7yd5VzIFXS+wMTs35HJDkr/MQdYloVt2+R5/sENEJFyf78ZdG/ClEzIJSGXDHILCAhGxrCHA3x9DYsdbLEgq5DveU6WZYgIeZ4zGAz+dghZlrUrXzeOWmviOCaO4z9rQOG1KIpwHKf0npEcoxSpckh3MpSfQt0mjHxqSQyL/8vlt/8HSynyLAel2LdvH3EckyQJtVrtbzNAa02WZRw+fJjnnnsOrTWO4/DrX/+ar3/96zcR7Fajoyji+PHj/Pt3v0ulWiUVQaURjXqdf3vqaZ555hnWF84QnvoX8kSxFg94d/5Vks23cRSkuWC0Jk1T0jTFtm2yLIN6vS5KKdFayw2d+rN7cc29994re7dXX321vEYpddPvIAgEkBMnTsjq6mp5z+DG8fnn/0tq4ahYjiUoS8yuwu6+z0K0VmIrJQrEtm3RWosxRnzfl263Kx9IhdI0JYoitNYYYxgOh+9ZbFmWRb/f54EHHuDUqVPs27ePJEnIc8FzHX74nz/hsX/6RxBBG4VSoEwFrRLEJCCC5EIm+k9EI0mS3aR2OxXh3v3Wut3zPOI4Zm5ujlOnTlGr1UjTlCzLcF2Hn/zHczz+z4+ilAVKk6aC5JAKZKLJU8gz2c3IgLEMSZKU73Bdd7eg+yAQOnbsmMRxLGmaiojIyy+/fNN1juMIIHNzc7KxsSEiIlEUSRzHIiLyw2d/KLayxLE8sSxfwBLQglZiKcQGsW7sBi1KabEsS9rtthhjBBBjjPR6PfnQirkivEEQlJ4/ffp06fkiAf3oRz/isccfI1UZaZ6QpkMgA/JdKFkWWAbRGmVZKKOA3e7L8zzGxsZ2OzHLur088F6bbdv0+33m5uZ44YUXaDQa5eI9z+PZZ5/l0UcfxbZtEMjzbE/gdg9JmpHmgtIaY1lkeY7I7rOXl5exLIuJiYkyK39oBjiOQxzHPPjggyXm4zgmTVMcx+HHP/4xjz32GJZl/cXWVUSQPCfPsjK3FJXn7OwsWZaRJAnD4ZA0TW+PA0mSiIjImTNnBJAHH3ywxHySJJLnuYiI/OAHPxCtd3H8ft6jlCrXVPy2bVvq9bq4riuu64pSSprN5u1xoJC0fr/Pww8/zAsvvFBivqjZn3nmGR5//HGMMe+r9HgvtQuCgMnJyfKdnuehlNp9z+0akGUZR48e5fnnn2d0dJQkScoyQ0S4dOkSeZ7fNEn4WzZjDFEUEQTBTfKptabX692eAUUOaDQahGFIlmWlZwo8f/vb3+b06dN0u92yBLBt+33PgNI0pVKpEEVRqWRBEKCUIkmSD4fEe6FhWVYpcQBxHHPy5ElefPFFTp48SRRFiEgZpT8XkaLiLAxZW1sjTVOMMYRhSLVaZWRk5MMxQClFHMfYts1LL73E9773PYwxJQ+GwyHT09OcPn2ap59+GmNMGY29Wfy9nmuMwfM8siyj1WrRarXQWnPo0CGOHj36/lSoUIIiCxYqlOe5ZFlWqtHLL78s4+PjAsjXvvY1uXz5soiIxHEsURSVmfull16Su+66S7hRoDmOI1rrP1lDoT5hGEq9XpcTJ07I5z//edm/f7888MAD8qlPfer2M3Ge51iWxSuvvMLJkydZWVnBdV1++tOfMjc3xy9+8YubMB/HMZ/97Gd58cUX+cY3voGIEMfxTQ3Prc8voLm4uMjy8vIuebXG9/3bg1ChBgsLC3zlK1/hypUrOI5DmqZ4nsfvfvc7vvSlL/HUU09h2zbGmJKY+/bt4/vf/z5nzpzhySefZHJysjSi4EVhUJZlDAYDjDGMjY1h2zZRFFGv19Fa67+qz3tV4dYRn9aapaUlVlZW0FrfKJdzhsNhWW4/8cQTfPnLX2ZxcRHbtknTFBEhTVPuvvtuvvnNb/LpT3+aJEnwfZ8gCHBdF9d1CcNwd/5jWWVmX19fZ3l5mTiOPxwSF4pShPvWKXKtVuPnP/85c3Nz/OxnP8PzvDKxRVFEmqaEYUilUsFxHDqdDpVKhSAI8H0fgNHRUa5evcri4iLb29uMjY3drEIfZLqwN3K3Hou+WWvNYDDA8zwuXbrEV7/6VZ544gmuX7+Obdu4rlte5/s+YRgShiHtdhvP8wiCgOPHjzMyMkK9XieKItbX12k0GrzzzjvoYjK9l0R7u5+9Wl0srsD+3sZ+ryMKw7IsK3E/HA5LHjz55JPcc889fOc73+Hs2bMMBgPiOGZ6ehrHcVhZWWFra6uMSlGaaK2pVqvcf//9JEmCbduoRqMhm5ubWJZVdkx/SZdFhCAIuP/++0vjNjc3OXv27HvWSY7jkOd52U0VBhfvmZqaYmpqijvuuIPXXnuNP/zhDwRBAMChQ4fwfZ+FhQVEhPPnzzMzM8M999zDxYsXSdMUq16v0+/3SZIEYwx5nt9E6FunDMYYtre3+eUvf/m+++dbIVo4wRjD1tYWm5ubXLt2jfX19bId/cQnPkG73eb69evUajXm5+dpNBqMj4+XUFtZWfnjWMXzPLTWJRELGBQeK85nWVaqS3G+8OZeHuyF217FKp7nOA4AY2NjHDx4kPn5ea5evUqv16PT6VCtVnnrrbeI45hOp0MYhoyPjzM5Ocnm5iZRFNFoNNCe53HgwAFGR0ep1+tYloXneTiOg+u6iAiO45QFVIHjW2sVY0xJxr9UehtjypZwZGQE13VZW1tjOBzi+z7NZpPR0VHOnj1Lv98nCAJef/31Uu201iwuLjI+Pr57TinFxsYGxhiuXr2K67pla5jnOY7jlFj3PK8kZ5E/9krmX/swp7WmVqsRBAFhGOI4DoPBgPX19bL1XF1dxfd9tre3CYKA69evU61WGRsbo1KpsLy8zP79+8myjCNHjqCLr5RjY2M0Gg2MMWW4a7UanU6H7EZ7Z9s2Sil836dSqSAiGGNK7uwlaVGoFdEaGxuj1+sxNTVFvV7H933W1tYYHR1FKcWdd97JzMwMxhhc12VkZIQ8z1lZWaFarZaIqFar7Ozs4Ps+1Wp1lwNaa9544w1mZ2cxxrCxscG+fftwHIder0eapmX93el0SlgVC9zZ2UFEymamUqmUymOModvt0mg0yLKMarXKhQsXSJKELMtI07Qk68bGBo7jcP36dXzfx/d9er0eYRgSRRHnzp1jfHycZrPJwYMHOXLkCNZnPvMZFhYWWFpaIssyHMfh4MGD3Hvvvbz++uv8/ve/p1arlQTe3t6mWq1SqVRwXZfV1VU2NzdptVpkWVbidnR0lK2tLSYnJ9m/fz/nzp1jYmKCJEm4du0atm3TaDSo1WqICNvb2/T7/XI0Y4yh1WrheR47OzvkeU6lUsH3faanp+l0OrtfaCYnJ7n77ruZn5/nV7/6FZZl0Ww2uXDhAocPH0YpxeHDh3nzzTdpt9s4jsPbb79dtolZlnHs2DGiKKLdbrO2tobjOHzuc59jMBiwtLRErVaj1+tRqVRYWVkhjuPS4Hq9ziuvvEIcx1QqFTY2NlhdXaVer9NqtRgMBkRRxNjYGEmS0Gq1qNfrnDt3jnfeeQerIM2BAwfY2Nig0+mws7NTYv6+++5jfn6eY8eOsbq6yszMDMPhkI2NDRqNBp7nEYYhnucxMTHB1NRUSdggCKhWqyVvVlZWOHv2LFNTU7RaLV577TVWV1dvjBtdPM/D8zyuXr1Ku91ma2uLS5culWS/cuUKFy5cwBhDu91mYmIC8/DDD3/rzTffZHR0tAyxiDA+Pl5WhJ1OB2MMS0tLZVNdJJPp6WmUUhw5coTp6Wl838e2bXq9Hv1+n5GREZaXl2k2m5w/f75MRhcvXixhYts2nudRr9e57777mJmZKfnRbDY5d+4cy8vLzMzMlCJx6NAhpqamsLTW3HHHHWxtbZX1/MTEBJubm+R5zv79+1lZWeH8+fN88pOfLKvL4XCIZVm4rsudd95Js9lkZGSkXFQQBGRZVjYg7777Lo888gi//e1vWV1dJc/zEsf9fp9Op0O32y2d5LpuCZV6vU61WuX8+fN0u1263S6e59HtdjGzs7PfWl9fp9Vq0e12iaKIgwcP8sYbb9Dv9/E8j2azyfr6OoPBgAMHDrC9vU2SJBw/fpwwDHFdl/HxcdbW1mi322UGL2BTr9cJw5AgCFhaWmJhYYG1tTUuX76M1pooioiiiN/85jfMzs4yMTHB9vY2Ozs7NJvN8quO67oopeh2u8zOzlKpVDCPPPLItxqNBleuXGF6erqs/Hq9HqurqxhjCIKAZrPJYDBARAjDkC9+8Yu02202NjbKUQfAYDAgCAK2trbY2dmhXq+X9dDS0hLLy8tcuXKFNE13W0KtCcOQ4XDI0aNHabfbRFFUDnNrtRozMzOEYUir1eKhhx4qG3sR4f8Acuxq+N5+LskAAAAASUVORK5CYII=", "minimax": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAANiUlEQVR42pWa249cx3HGf1/1mdkLN+JFvEikTFJXJrYsi5Il24gjGY6BGMhDEAQIAiRAgDzoLY95DAj/E3kzgiCJk9gOkjzYsGELDmVHguhEsiSTokRdKJvUSiTFJbm3mTmnq/LQZ27cWZIecJdzzp7urqqu+uqr6iPaTxCCryRxsinXJ6rlo82hqhocdeWDJi26uZk5kCE5lsJlbhkwZSdlEoBBbW7JHANIGQxSKmNNeCJDKs9CDQmyyphOipws1mpnudPMn+fatWWdbOV69tmKkyezIAA0FF4oAOKhv577qL/wEMZnQzyslO+V+Z5QdE2glEEB5ig5qJXBilIQ7f3AzFH7LApsOBZHKcpAOWYZBLJorz0EfSVfCcWyyc9l+S+7y/6uTp7sAUQgiRATn3cOnNg/3934opn+UKZnAn9wrlKnk4qaCJQctQINlVErLBbESHCHFGj4XUVhKdqxZQ4URfHhd8ugYhgsU0dTm8U7QfwMr79XLcaL+vufXW5FloJvJ/Gn+fKxvznYX01/JuNPSHzWLJbMQmko9HDhoVUnFWnvDy0ti5HlxwoESu19OaraeYjxdw3ncNSu63IIj0zesOS/wPhucr6rfz554ScnqASwfODE/qZq/hh4rpN4opNEpqFW4yaCCQWGbhGtcFhgIzfxsZKte4wUMMbKy1HKrZIxdZ92TrW7JEEnkajAI0eQX0H5m8nzv+ufXrpUxZG/nL/Y8y8Q9hey+JyBb+Y6K3kCCcKm/EzlRxOX47+pLCxagWi/q92pcl3Gq4wV7UPD5zQeh4Cg9nBlbyypAxyX2Z83kX4dzz33w+pCc+hxjGcr9IUKS3XUIVGpCD8l9xixRnpAlGuLGP9FYnLsaNDEZCEF7b9W1/Eiwc3rWgSdcCdVZuBPk/wr+FtXKuXO11zxxLx1On0G7kQYSlsEGAnSBtu04csvK5YeAVxqr0dzTSgXTgkwtZNG2QLN0KKgrSI8E4iudajzE3hzrfLQMygOD8LdhQEemrDwTVafUGMke7Eo0GREHiNKeMH61I5yh+ygBqUQUdAmqmm33LI4I7cThJGzQxz2iGcq5McEOzPZYiI3bP+ZtlAUA4YRUjiRDBY6ETiq+1IrJAoiIjBQtyvmDOoamn5BQ1MB9wi03e6reKocQ9oHmqsI9gKdTGDElCFmiT3lNUBI4EGISIf2kx57QOnovaCMv/0B/su38GsrqGNocYF07Cjp0YfRjkVieZk4exZfvgh1H7rG7YwXrZKIRYi5KmABWle9je23RqSQ57IPS4uRnv4M3d9/EtsxL+Y7+P33UUeDn3odzEkPHlH1zBdJjx6DCGL1AWLfHuL552H54pBX3NHqBgmRTNII0WLs1duafgQ7ogRtnVFKpMP7VR0/Jha6DH74Is2Lb2B7d5GeepR0YA/qdkmPfwb71EH8zXPUP/wxsbaBPXkcO/wp6HaQOziE2fS62uK8Iwvadu4S28GQDdGmdbZcFLDdd2E7dxBXrlG/+FrU/3s6YrOPHdgLu5aKgAf2QQT5jTM0/3MK/3AZduxAO38Lqgp8AhpkjBPH7I9DVGI2bA01vTkmIgdSbvdRY6VSIvo1cWOdWN8k1jaI9Y0CpSmBFVvF5iZx4wasb8D6OmxujoSOiBLvOUO05DCNTR/TeTQKvEaU6J/Ax5hAtWihqeB8+0D2Nh+I0ARmSMiE2s8WnxbIDEllE82KYjGZkW1s38KUIgppuhmdZKDqNoCpVr1gUCO5WKxQp0LewKCBut2NaG1kViye0kTSmpKp/Xs12pXRajlDbmDHPJpbhGgKOnkDndTu+KRzi4rbAhfCI5jvkg7eRXrkHtLuRWLlBv7+Mvn8h63vFj4QUfA+YkZOaclJ+8x0OnSHlNDu3dj9R9C+vdD04MNfKT66ALnf7vq0fNWWrDf53QyaAZKr89A9zP3B5+g8eZS0dyf5ygr55+fofe8l/MoKeC4uNOR0Nt5CTVljMtFOUMKmQbt2Yb/3ZdLjx+Huu4tR3jpNnHqBePcMMVhH813GWx5jJx3h0lDLCShTN9E5fj/dzz9IrKwz+L9zxHqf6qlHqB47WgI14nbJbwuWR4sw0caT9u/HnngKFhaIs2fg0iU4dAQ99gQsLUHdRIiYnNiIGQAUhdcwaIpgC13S0f1ooUv/R79g/e++z+Cnp9HORdLh/aiqhr4xBoK4heCTS0bLmaoEO3eiPXcTH7yP/+d38Od/QGxuwn1HYcdSee6meSymjVEmLkUQ5Bi7UicR4cRaj7i2Aev9lqzZtK01m0HHjN2ZrilaBMoZ6probeJrN6AeTAS9pECTsTAVAxJEdrRYUR3cDZ7xlRsl+pshk2xxX5Tr7DNdR78RJWmf94CmKfeTjYN7co2YZq42iqvhXHVD2rXI3LPH6P7uQ6Q9O8rEdS47MfqZyJa38/WZ92Prroxir83Ao3W0Xa4dwqgIvPzfONq5SOfz9xO9HvnsRXy9V+4TyAsb3M7Hhxk8bhfH22k2DKUoUmmbrY1pBSYeyAEmbPci5C66ax4lg26ChW5BnO2Z0u3h5w7cTL/BnNVIn7bwxkSs9sgffEI6vJvOUw+QDtxFOrgLX+uR13olTuzWyU/bFNO6kxgZtttiSyW4nQLDBYQ6FfnaBoNT7zK351Hmv/4Y1A2x3qd++R38/JWgcZRSW+HFmMeMUm3rBx4jMvKbfIYjLEJyL2gXt4yB8aLqVMTmgMHL7xPu+PHDaD7hH1xicOoc+fJ11LHxZDFbAKoKLcwJtRg/zBFTQyaohE0AwpBWVwnm52FujpuaJCPSX00JEdFmVScvX8d/dJr6pbdRV9Dv46vrSI4W52ZYdaKtYkZs9PBLn5Qd2OxNZfZRLT0kcznDYFCIHECyoko9gBvXoNcp9fOE25YKUlQjXJ0gFWqLlejVeL9fOmSJgkCp9HFGOksRw+5VFDaqTpIvX6b52auEOXn5Mra0UBKSD3dighy7FyWG7pLaHbtyGX/lZehUxOr1KBk/JuvHdgc0I1gqK5VmtOpW1logj54viSdD3ZSfprTRSYlYXcfPXySSw+o67NwxXR42DaxvoFRhv32s9ImOHIHuHPR6xGAAG31463QpanobUHVGMTc0QzVVkLXBGC3eF1SytiqKUVNrVDt3EqraxNapoNuBXEN2tLSIHbm39P1XV6eKIFDJ8uc/wC9eREeOUB08SEj4x8vE+fPFpaKBtdXSR6pMxU18dhBPVmS6uYUVDj7mwpEzUTdgQjuXlA7txQ7tw3bMEyvXYHOA3buX9OXjqDLi6gpxdaV1n1JTB+Bvno1mcY70xGOyA/vh8iX8jVcjzp5pu0A2VaVpAqTV5qLqzrEtxmjRa/ALn9Ccv0R65BALf/V1bO9Ootenfv0d4voa6eFD2D17i18LWN9srVpiIZQirq2g02fg+gq++y5Yu0FcPI/WbkDHCLPA1JYZmZjRNKnY6kEzMoemEIa6xj/4mPonr9H98u+QDu+DzQH1K28zOPUmsb5ZYGa9B3MVzHVgaREWh4FclFJVwfqG/PRpiAZVQl0TVRpDo7eHHzbRTWZMVKpxiypmsfWZO6FOIlY3qV94HX/nAtq9CIM+cWWF+OhqcfHNTeL6OumR+6g+/TC+Zxe6Zx+s3oC1DcyzRlQyVSFACZUW5FSXfaqaI0S4QqlEYjXTU26VvIftFHf86ip+dbWcd9FgHSuHF3MdYvky+Y23sQO7qZ7+HL62gdzJZ98llj8ujeBOpwWJDlhqD0jylkDl1lQiskaZYPse0RYlkqDbbTOCS6mFWQlSEJ9cp3n1TbQ0T3rsYZDIP3+NfOoV4srVcdnq5WQnaE9uLLZl6BNuLohMhFcSn0DsSNKOklw80PTh30THX+PKZ8x1QhGlUmoDNgop9Csr1D9+keaV11ESceN6sL5WXMNEhEdJnEOZtW0JN5TBhg2D0Aby1SpC7wdx3xy20ODWcgRtZZfj1smUWxqELMqBn6Y7Gp7xKyvo8uVyhJoCzSXoVq2rbHXgqXOHGecSBV6V3eM60oUK4qUgvlRhhwJR3wGdn5q0FB6a7tm0qJUS6i4U4XGUXMJHxfn4OOb2dFWlYVJqd1kiuIill61R+oGRXu+TCcILfZyecNSdm6XatsA1dLO2pvXW5eJWQg5Z2IzjlHIE4YCXrK43vK6+bxvJfy7007435wyzrqoKaKL0JWbaXzcV45pygNi+FbF9Vbn1REtTLN+BJiWrAMtNPmfwQqW7TtmjF75xtVfFS8ns2/3c/BqIJHUqkmkqeaOZEmnijOwORI3bqBQzWH/HZMnUQYqc41cp8a/M+Yv6h/+6ZgCvXjjzfsr2rZC+VZPfqzC6SjdXgxNupNG9SX/TrGIx2qbTRIDH7CiLYTtfbV6N9uCStvjLHu8F8W8k+xdWDp0HqIITJr6R46N488Khv/1mJr/XD/+qOZ8N+X0olgyZt8sOy9Sth4jB9gfDW0lJzKzVNfXNI9wj1mi4EOavh/ETrzv/Xf3j8+ckIk6csGH5bG1FHB9/+sQ9g7Xe18z8j6T4kiwOWKJyeTmbLq8IaPx+xPBdiTziLFPvR1j7ZopueqUgTb9nUd5UGc0TZiFXzib/GOkls/iPXtM8v/Sdkx8FiBNI38D/HzZ8LOiks/b/AAAAAElFTkSuQmCC", "moonshot": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAATEElEQVR42n2aa3Mb53XHf8+zuwABQryAokiQIiGLd4GSrLiya9mpHKdOxknrJDNNM8mk0zfJZDrtF+hMZ9pvkmmdpJ248TR90XFcTyaWrZttyRZJiaJIiQQgEhQpXkHcd5/TF7sAAcrpzmD2Auzuuf7P/5wHiqbtzJkzoVQq5b3zzjsewAsvfDWBZX3FVeqSKC4ZZBTPi4sxIRGxRQQRQYwBDPVzYw6PxQiIQaR+DURM62/EIMZgjBQVJiuYNc+Vu1jy3o7j/J7Hj0uBiBaggVpdZnVkLwAXLv35gMZMeJ45p5R6zggjIjIqmD4xpt0YsQRjiS9NoMCh4MYIgi+4aSjgC4sIJhC4RWEjiJiqiNlGZMcYWTNK5nC9OQ9vPuo4SxsbG0+OyquOKGGmX3+9L1wyP/BQf4XIV9Da8TyjMEYjRhsxyphDy0HdgoHgdatiAgUMYmhSwGDE/05Mq8cAjDEiYrxAWSOeWzHITaX0f4Zt/dvNzc31wAsGUNbly5ftdDptALl4+Y3nceXHCD9USr1kO6EQSllKsESMFmPUodtbLUqzkPjXAT+EwPdUXXAxYFqfc3ifUSAaQSuw0CosYp4znpeoVWudTnt0p1YurwdGt+0TJ04I/LO+ePnTE65b+q4S9bcodUqMSLVc8QxGxBgLY5QAIqIaAjZeTuO87hHjeY0caBKuoTQtgnPoSTES5JV4RjxBFH6+/YkIx5VrpL29fb1QKGwCYt1LpfTF3pUTVbf2HVzzI631lFIKz3iIiBIxWsQo/1iUHzYcJqURBNBKobXCsjRaqWYn+NdtjaUtlAoi1gS5UE/iIHcQUWIaYaoE/zx4aZd4XtwYqYRCTtZ13X2Le/ekb/D0WfHcv9faekHEaM8Yz49FsUREiRHVMBSHL2xcEaFarXBwcMBBfp9isUi1WkPE4Hku5XKZ/P4++fwBlUoZ13V9uFAcGsOYQCkJcsY3mq+QuCLiiTEKkeNGTAdubcYTydpvvPHj9o399Wml5EXLsdqqlZpnjNEioqUF6uSI8L4CSoFWwXeBVKGQQ6w9RizWjtKKQj7P1tY2JVOmjhpK+/c2G0GOoJMchqUtxpggvGwRueApdT4SiSzZT0u5ryplzgMdRgyeGIMRqznO64IrJajgZeVyhULxgGqlSqStjWRyiHPTKUZHTtPb20s0EsFxbGq1Gnu7e2xv77Czu8vGxgaPlpdZXllmff0JRgzRtgghx0FrhWkCg4bR8FFNfA20iMSMyKhUq9O253nfRmRSoCau62D8sAHTuLUBf8bgeX4OOI5NvKsLpTWdxzq4cO4s3/7WN3npxYv09fU1klTrQ6QulcrcX1jg6tVrfHT1Kl/cucPW1hae6+K53pGEfsbrqhHSIjUxJumJvKLOvnT59wj9It6YQtmeMeInTYDRImAMllZUqlXK5Qq2bXP6uSSvXHqJsdERMFCt1YhGI4RCIcQYisUisVg7E+PjnJ1ONRd88vt5Hq0sMzd3l6vXrvHx1avcn1+gVqkQamsjHA7h1moYYxrK+LXCSKCAJyIPEFm3Tgwm/1EZ6QJiQdIEUEnwAH/veh7VqktbW5iJsRG++cbrfO+tv+AbX/8a42NjhEMhdnZ3yGQes5JOk05n2Hz6lGKhwM7ODvv5PPv7+xSKRUIhh1PJJOempxkZHeXYsWOUSyX283mq1YpfW5qFr+cGBhEUIkqBrZQ6ZouRYRSW8Yz2i5KoZoqgtULEUCqVaWsLkzozyVvffpM3v/EGPcd7AEU0GmFqaoLk8BDlcpmaW6NQKJLfz7P59Cnz9++TzmRx3Ro98TiJ/n5GR0cYHx9ncmKc504lSfT18W9vv83Vq9fY29sl5IRQWmGM8aOgybCAUkq1K6XCNkhEjDxTRes0wfP8ytnWFuZsaoof//Cv+eYbX6fjWEdLWLSFw7SFwy3XjDGkMxlAcD2PSqVCR+wYjm1z//4Cn3z6GQOJfvpO9OF5LsNDJ7nf00PhII/BoIxqoJMK6g+HGlhKKW3//1AJtVoVy7IYTPTx0sUXuPzVV58R/o9tWmtOJZMMnTzJN4JwRGB5eZn/+u1/8/Yvf8GjpUXix3uZTqWIRqNEIm20RSKUy2U8zz2kIa3C1xXAFn9ThwSsroD/tmrVJRKx6O3tIRwO8+mntyhXKogYurq6ODk4SP+JPrq6O79UCaUUtm23XLt+8wa/+c273J2dAWA1m2F7a4v+RD+VSgWtNbZtUTMGz/Ma1bzOOJVSfrUPFFAN07SQKwMotNZ0dXUxOT5OT7ybhQeL7O3vE41G6O7uplAssrO9Q09PD/F4F1prtGXh2DbhcPgZ4be2t1ldWwMFp54bwXM9qrUqhcIB6XQa47pHTdBq+UMPgFKoifMvSgN3g1KuEGq1GkopotE2Xrhwgb/50Q84MzVFoVCgWqtiWzYHhSK5XI7Hjx+z9fQp1VoNESHe3c3ExDhnz04zdPLkM15ZWloik8myubnB+pMNHj16xOzsLPfvz5NbW3smDJVSQU3RqIB3Ke2Xcpt6M9LongSlFdVqFaUVE4MjvHrpTzl/7iwnentbHl6ruUTawlQqZUqlIrW9fVy3Rv4gTy63juM4bG9tE4lEsB0brTWx9nZGR0cZHR0NOJ3w4MEis7MzzM/P83BxiezqKo+zGXK5HMVi0W/FLMvPy0BwtPZlHZ9+wY9+c0h1bdtme3sbFHzvO2/xDz/7CanUmYY1DvkL1Go1qtUKruthjI8029s7bGxusr6+Ti63zvbONtVqlXA4zODAAKkzU6RSKeLxeONZlUql8dnc3OQPf/gDb7/9Njdu3AAgGo3ium4jfLTWfkPgJ2+9i6qTNMHzXJTSdHZ0MDQ0hGVZX5KgEAo5hEJOy/VEIkF8PUdnRwfRaJSl95d4773fYWnFyaEhBvr7GRhIMDQ8zIneEwwODnLq1DBDQ8MA9Pb2Mjk5yeLiYkMBy7LwPK81/gHbNPerTWVbKYXjOBjjsZ/f59ixWPAADQiWZT3jkTqrVErR39dPoj/B1NQkjx494lfb/87ezharq6vUqjVcr0Y0GiXRn2BycpILF55nejrF8HCSCxcuYFkWsVisNR+aha8rIHX+HVjeGI+aMTi2QzQSoVKpMDs3x+3Pv2B5eYVazaWnp5upiQnGRkc50XfiGdhs3hcLRWKxGKOjI9y/X6GQP2j8tlgo8PDhEuvrOR48WOCDD3ro6OxkbHSU3t5ebty82TBS3ah1BXTwfLveYRHsjWdQgKU10WiE9kgEMcLe3h5PNjaoVqqUKyUc26ZQKNAdj9Pd1Y3jWFiWRSgU4tixY0QiEd/1ts35c+f46U9+wr35ezzOPiadTrO3t0e5VOLg4IDd3R0WFxdZXFwE4P3f/Q7HcbBs2/d0gEI0W7+hgKlb/jCElFZ4xkVrxeDgAK9cepma6/Jnr74KSlEoFshkMtydnyeXWwcRQmGH9vYYp04lOZtKMXL6NJFolK6uTl588SLT0yn29/fJ5/Ok0xmyj7M8fPiQudk5ZmbukMlkGkXLR7garusSDocbwta9cSSJD1lfvaAppanWqhSLRcLh8CFaNEVLrL0d4xlCTohKpYLt2ITDISzLIp1Ok8lmQYT29nbi8TgDAwP09/fT39/P2NgYAGu5HPPz93iw8IBcLsfO9ja5XI79/X12dndZXV1le3sbESEUCjXTiEZ5sxvTMtM6DqlWa+zt7bGzu9MQulqtNh6UTCYZOjnU4E1K+bVjd2+PO3fu8P77/8utzz7D8zySySTnzp9jamqK8bExxsfHsW2bgUSC/r4+Xrv8GsYYKpUK2WyWtbU15ubmePfdd7l69SoiQjQabUGhlhCqT9HqcKoA43kUSyV2d3YplcpEIm0N4euIoG0rmPYRdGl+4pdKJd577z3u3rvHzvYWs3NzzMzOkkj003u8l2RymMHBQZ577hRDQ0mGhk4Sj8dxHIepqSmmpqY4deoUt2/f5sqVKw0YrSdyC89q6Tvroz7Pw9IaAR4/XuXTz26ROjOJZVk4oRCO/Sz2iwie52HbNqMjI5w7e5bJyXHu3p0nn89z7+4c9+7ONX4fj8dJpc4wPj7pK3LyJKdHRkgmk7S3t7O1tUW1WkVr3fBwC8IFH+tYV/xfBFqmAPX+QGtFrVYhk83y+Rd3mL+/QH4/T8h26OrsaCRS/aHN5/l8Hs/10Frj1vxwbN5KpVKDRy0sLHD79m0+uXmTGzdvcv36da5fu8bc7Cy7e3vYARo1v6eR0IPJEZGg+ThUgsBdhkq1Sk93nFcuXeL558/R1dlJTzxOf6KfY7EYKIXnujiOQ1dXFz09PYRCIUqlEumVFeYXFlh88IDl5WUymQxbW1sUCgVKpRLb29vs7u62zJgAOjo6cGwbE3i1Tp9VQOIae8BuwKdprcj1bX9vn57uOF977c/41ptvsrz8iPn791lOr/jcpVTmoHBAR0cHqVSKc2fPcfr0KSKRCJNTU4yNj1MqlahUKmxsbJDNZshksqTT6Qb2Ly8vs7NzCBau62KMabV0E4w+U4lbxhgNblTvBxSu65LLrVMul5ienqYtEmFtbY1isYjxDIViAdd12d3Z4aOPPuLKlQ+JxWL09vaSTCZJJpPEYjF6enqYmprym5jVVTKZDOl0midPnrCzs0Mmm2V2ZoZsNku54jf3zbB5lAcpENU3eEoaUzEOm3m/8kGlXMaxHZLDw3z3e9/hZz/9KYlE/zPEbmNjg9nZWT7//HPu3Jnh4cMl2traOH/+PM8//zxjY2OcPn2a7u7uhiWbm51isciHH37Iz3/+c65everTaPE5lzpSgXVTQlvRWMc/BSM4XZ8e+/N7EGOwtEXNrbGxscne3h7t7e0MDw3T3t7eokAkEiEajdLf30dnZydXrlzh5s2bpNNpHj58yCeffMK1a9e4fv06d+7cYXV1Fc/zOH78OFprdnd3uRbMiFaz2aCttFtwv1mBelNji5gqiC2IJSYQHAETJHKALK5XY2FhgV/+6lfUajW++9ZbHO89TltbW6PMJxIJEokEExOTfPDBB8zNzbG2tsbakS4rkUgwNjZGKpXi/PnzdHZ28vDhQ65cucLi4iKVSoVoNIpqgtDmlrJeVwHPisZifxdU4zZjRAmHTb6pL0YEriyXy2w82SCXW+Pg4IDOzk4GBhLPUGrPc1lZWWFrawtjDIVCoRVCi0X29/ZYXl7m1q1bfPzxx9y+dYtsNkutWm3ApmqydHAsSimltTYo9VRrvWG1xY79ZTBCjyNoqQ+Q6utdIigB27b9oW6xwObmJhsbT9h6usXG5gaFgp/E0WgU27axbZvh4WEmJiZ4+eWXee2117h48SKjwRSuUi6zu7fH7u4uW1tbbG5usr29jTGGkOPgOM6XEzi/BiillKeUWtVa56xQODYmQkghI4AlYiRYWTyc0InguW7DEyLC060tvvjiDjdv3GBpaYlSqUQ4HKa7u5tQKERHRwdjY2OcO3eOS5cu8corrzAwMEChUCCdybC7u0s4HCYajRIOh/2+2bbRRwpWk/CitBbLshTgKaXmLKXmbTHysdKmUwQHJSLGeCJiUZ8VBQhlxKCCMYuIUKtWAka5xt7+Ho8fP+bGjRskEgm6u7o4ceIEXd3dqKDQFUslVlZWmJmZoVAoEAr5zNVxnMbwpLmgfUnyCuBprZUY4wDzYsz/2LaqztY8PaGUHICKBfP3gJi2rmP5Ky5+aNm24wOxCMVikZmZGWZmZg65Tnc3xzo7Ma5LPp/3qYUxWJZFW1ubL7gIbjC+Ofqpc51G8+0nsFZKKVEqLzBTcd0rVqlUKjrhSFgpMyVGBgMFjBgxBqMbi9WmeWoXTI+FIwt1TYlaLlM4OOAgn6dUKvkDWvxcchynpapqrVspQrDXh5jvaq1F+2SrqrS+JiK/Xltbe2QDnrF5YHnyjmdMl4KzIFrqOCoCRpRprBmYlpVJpRWW4+DU278Ado3nNRb/LNvGahpQ1afNTejyx0JGAgUtS2uFUiByT0R+Ayx///vftyzAckulg86OjpVKtRJDeM6IdAXJ6/nLOkYJjfUrVeclzTylPo32PM/X+4hHDhfAWxllc6LWBW8o4KMN2rK08i+uCPy6WCz+IpfLbaRSKVXvSLxCoVAIOc6OJ6aKMTFgQHxYteqrhfVBZWPAqtUfrZRWMCOth4duLkbBuTo6JqnDpNZKW5aybduyLUsrUIh8gVL/Afx2bW1tCZDe3l7LaqKeularrXuue9+2naIRiRgxvUFRa7A75VeSZwT2Vx71M1zlyxRsVoCjymstwd8IvOBTVkp9AvxSlUr/urK29jD4qwHpdFq+9M8e7bT3VWxv1CjvjBgzLZ6ZBkkopbqVUnGldUgdxeom6zbCSim/ogbHLZW1qbMK7vGUj+8FpdQTYElr/VBrvSwiM8aYhWw2u3ZUXrtZcMABTIHCE1yeJBKJzzc2Nl73ECu4SSulOhSEmls8mhRonju29K/NreCR8wY1VsrVShUUrAMzwDVjzO1MJpNr+ruNFfAgAP4PkFvAAc6l7ZcAAAAASUVORK5CYII=", "openai": "data:image/png;base64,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", "allde": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAB70lEQVR42u2Z306DMBTGv9PRJkQGiot7E02WeGd8MuNDGb3wcWb2j6k3QDlezJrFKFtnu43YJiRcFOiP852Pcwqdn54yOjwEOj4CQAD47wCR7QVE5HVBzOwXoKoqv280ivwBEIA8z0FEYGa4igV/RpaZ8bpcgl0DEBHqusZJkuDp+RlnWQbdNM7kxMzoCYF5UeB6NML72xuiKNpKTtYSGgwG6CeJF/n0pPSfxFVVgZlXEnIYASLaKb92ciGz8HUAW/f4Dr9+X68Ah7JXrwBN06Aoiq2jQETIsgxCiMMCGO0uFgvc3tzgZTyGUgrcND8vXAiUZYmL4RAPj4/I89xaen4kxIzFfI7pdLoC+GVRRISyLKGUApiPR0IAIKX8OtoAmBlyB7v0DmCs1Ryb5gUAHxJSSm3MATP3qACEELi8ukJRFK01jKmpXFmo0wiYt78JQAixcqGQA6EnDgABIAB0cl9oU6fW1thsM+dgAFpr1HX9VXG2fYm11scHEMcxaq0R9XrtAFojjuPjADBSSLMMd/f3Vtcmn1szbRHbazGXpmm3k/iv2yp7A9imYLMFNue73NMaQErp3Ar/0uhYA0wmE+iq8ra5aw1v85uVAPTTtHvb6+sPms1mfl3F5w8O1w25CzeLfD8gVKMBIAAEgNbxASEBCu+A3SyHAAAAAElFTkSuQmCC", "openrouter": "data:image/png;base64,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", "qianfan": "data:image/png;base64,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", "qwen": "data:image/png;base64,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", "siliconflow": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAA6klEQVR42u3Xuw3CMBSF4XOBgkfjEWiBhlFgg2wQmCBig0gMgNgANkkHZUZIEylC4EuTAiEkENgmoPOVLmz/UWQnABERERHRt4jPyRejcmYFG6gYF/MpsFwf+untWMtngBUkrjZfP+3kfsxrgDjcfM0EDQiBAQxocoCKGt8BnYfn9+Q0hVzeX/xijUJiVYQPiMflxtpz1MT7UUSzpwGqEjlfGMgssG23bPHRROVg99Ir5OFCm6+PvfxXT6E89bR5HqMMYECAABEtwgaorpx+TgD74L+Ui6EadKvPPwOqbpHmUoCIiIiI6C9dAZrYOohDA+oeAAAAAElFTkSuQmCC", "stepfun": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAACrElEQVR42u1ZPW7yQBB9+4MdRaKCzp3TIVlcASmKuAS3QEqRm0BDgaDIMZBoOEEKlIgUaZIuorC96/maby0D/oHEWEF4pRXGjNf7lpl5b3YZEREuuHFceKsB1ACuHYAsczAiQhRFYIxl/s45B2Msts1d3f+2eY1dehqVZa08YwxfX194fX2FEAL768IYg9Yaruui3W5js9ng4+MDQojMMTudDprNZuHLf92UUkRENJ1OCQAJIQjATuecEwCazWZERPT4+Jhpa/pqtSIiIq115rtLDeIifzV+nfzcfyb5/ZjxZNk+yRiLe9r9IttjJn1WAEQU97T7x9rWRHaVRMYYg5QSQogDX+ac75Ac5xxSSkgpD8YwLlR5EPu+D6UUlFK5NgCw3W4LbcMwrAaAWSnP8zAcDmHb9oFMYIwhDEN4ngcA6Pf7uLm5gW3b0FofjBVFERzHKfwnaimRlBLr9RqLxQJSylQpoZRCr9eD67rQWhemy7RYOquUmEwmmbLA9Pl8vvPMb1upQWxZFoQQEELs+HUyC1mW9bfrATPxfQBG/5cdcjUT1wD+mpQwQZxV354qlysFEAQBtNYHAZwM6iAIyq0/ipg4mVmKVv4UIjPkd3YAFxsDURSBc47393eMRqO4hk3iFULA9308PDzg/v4eq9UKz8/PuWJuMBig2+3G45dBPrnyYLlcFsqDp6cnIiIaj8eFtmZXojIp0Wg04qIjWWwAgJQSSinc3t4CAGzbjguaLClh23a1WYiI4qJjHwAAKKVidzG2aYFvANRS4iqZ2OTrn25WZdlWBiDpt/vXp2xWnYNy+CmTL7I5xrboTKB0Jv7+/sbLyws455lb5o7jwHEcfH5+4u3tLXd7/e7uDq1Wq5YSJ/FAHsa0Y6Njjpgqc6GaB2oANYAawFnbPwHzOzMO35HhAAAAAElFTkSuQmCC", "zhipu": "data:image/png;base64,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", "arena": "data:image/png;base64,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"};
Object.assign(OC_APP_ICON_DATA, {"aider":"data:image/png;base64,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","jan":"data:image/png;base64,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","lmstudio":"data:image/png;base64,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","lobechat":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAQYUlEQVR42u2aeZCkZX3HP8/xXt093XPszM4Fe8zuciywrICbLKAEKAQNKkHLg5SxQJKIWh7RIhFjrEpF/xCjQa2UJpYH5YWoUeKBgogSBHRhcVmyJ7vszu7cPdM9fbzX8zz5owcVmZVdIZWyKs9f3e/b9TzP93d9f0cLwPEHvCR/4Esf/08F4BAIEA7nOk9+9VYIhPi1PKxz4Bzg/ldVLI7HhIQQ4DRC5ljrQAikVEjnkAKcgCw3z5SO0gjAWoN9ap+l5Zxb9vPzroGnzhQSrJWUwiJ57hOrOZTQpEkODtYPjLJu9TrKpQqtrM3uJ/ex59ATvyEngXP2aXsrpXDOPScAx6EBgZQS6yx95bVcvupGiDPuGr+ZqdYB1g6u4a0vfyObzzgfXwXkrQwpJNZLefzQTu6479vsPLiPxSTBwyBcx6QWGnUSky8JST4NnEDgROdawonfaYTH5wNCgTX0dg0yFJxFohKamWTrWWfzj9feTBYO8ujhBerTCyzON4iTJpXAsm5kDe955Y00XZ3FTJAoRZblgKCezvH4/u3cec93GJ85jPI6QtLSx6YGKw1aepALcgzOmefgAxKU8lD4rO66GBGmbFknuO7Kd3MoKzMzn1LMU4STJIlhvhEzPjNHK03p1wlBbxequ4TtDnBkWGfwPZ8VBY/IJXz88x9gx55H0MrHGUfQ5+Hh0ZhrYn2DSjWGfFlNPDsAIfClR2oypPLZetZZvPrcq9gw9GKOTs7R61uG+gXlwEfqgMRC2oY9s212zTaYWGjQ8kPkQEB3mKFkDiLBpSlWBAwOjlGyC/zTP19LdXGR069cx9l/sw7nBI9+cg87b9uDVIrcZsveVAEfWO7eailqSK3I84zTVp/KO//8Ji4776+ZyVbxi18+ylpvlrPGQrw8xbRa5HELT0BUVgwNlCgrSckYhrwcT7SQeQuzME88O4/IMlSXz0LuMzwwgmpNsGP/Di79t7NJ6zFp2mD1pWMc/Pph2u24E75PxAeEUgCYLGfrpgt5y9Uf5MBCwF176tSrE5yRTbKxb5S5J57AZYYg0ASFIsI0EalElEI2nDzIaNRFc2KeJNHM25BYFsgiwWSzztRUhhyrMDVv2HLua5HFIboK44wvHqLkDHFrDiPVU8GWYwl6WQ0IT2ON4ZST1/K2136Q+w9IjkxXyYzCtqZ5xdoIL57DZgk9ZU1UFoRFRVjykKFCkqLSNl4lILMxttXC5e2OPwU+a4Z6Wd1dwiaOzAU0myEq38DcUU1pc52BgTHMHavZfuc94CusOUEAUnYAXPuS61mM17J7fJ6oENBIc84oVvmjUk6Wtil3a8KiodClCAoBuuARBOBpUNIgZULkp3j5OHF9gtlalanZecbnZunSgpVhyL46HFnMOHpkmoXtBbJ71zJxxxCn+i8kULPsHd+NkmpZvvgdYTQj8DSDfRvYe7iG5wzkGt8mnDrYjY3HCYohQcERlTz8UoCKPEQgUAKsAWPAGoOVDm9FgEstwliEcUzllkNTM5QTh5KjpKmHcCk6auMyyLOE/QcOs+mMi7l7+w8w1pyYD1gr8cIArCWLa2R5Rpz4hIWI7m4PuyAIQp+gCGGXwCtHqKJGBgLtBHlmMZlDppABTnukaUilnVNtZhRTqBNhFxsExTqLi4BZwNLCkqMCS725gJZD9Pb1Mz090UkLfksL+ljsq4VHs9lipnaU/t515NMztE2bpivSFZTxgjJe5FCRRAYOGXl4BYvwFFIIdGoQKsf5PsoaXKgpZBXidpvyguaX6zcy292Pd/AIrmppJYvIZAolFhEYjInBdYNZQRI3l1j5ma6sj8VuwnaI477H7uTTWyGYeZhUj3BLdj5TSS9DvYM4W0f4AhGAChzKB7RAoJBLYTjLBMIJhFToik9lRrBr1SDbRs6m7QWUuntZee8OVNrCxXVENA8OknabVWNjHKntplavo5SHMdnx1QMOh1t6U2xP0bXvEaanWxQmHuOKfB/b2yuQAwNYL0T4RaQXIWQRRIRzAU5qnHTgSVAWFQj8wEd73WTlEpUkYyRbYKCUUZmfZ8XKFYyuX4vf1YXLLcp5nDZ2Jj39Id+773aEVMek22P6gJMdBNr3KHZHeEcbIDQ9YoqFyf0c6BK84OQ1ZM0GmWnjGYHNJVYIJAbhKtjMYUUbVWwgVYJtSpAepXaDrY8+SM2vsKF7BU+KI9hkmtHhlRhTRvuaeuMIX//Gp5itTiOExLjsxHIhJSVOOEJP8cGLLuJlUT97Zg/znp272bfYQGjFTa9/C3/xopfTZQK8Qgvh5wjPIFOBwmLVLsTgDEYq/Hgl8ZzPzG7D1N4a4wsKhk/h7sm7+NdvfBQMaF2gUCxgc0ujWUUASiuMscesG5YHIDoEIYUks53vJ/d3U2snFFzCQLFMSQvKYc6fnrOVK859KaXCKBbwCin+cBOvsoM02UdprAdjA8zhVTT3rGHiUImpuTZeCONHfsptD3yDxKTMWk212WCq3ibOIcf+KhP2hCO3dllJLwtAAFoFZMawZaTCpUM9nFZwjPQHrOyKKEhF6LUIhSIhR6s2qqcPp0Po0nRdMYLUjmxmETXQhyxo3NEFGg/FZDMxeA5XqyLqE2ivgE19miiyzGM2yTjaaLOrKrh/ss2dB6oIacjyHGPtcQIQ4FC8etMon7hkDFFvYl1MpmJ8V8MvaLLVL8DvHcGTOWLhSfLph5BpAzfQT3jxBegoIq8vorujzoa1Ns2H9uAd3E1bClTPGP6KDbT0CmR9EnF4O8lChlEFlOsikwVUWOQLO6vc9IP/JpcGm+fP7sQdRJKiErzr0hEGRvuYne1D5gmq2UCtuwj/0tfgD6wniDzQEVlrEXvwJzTv+iz6yD7c/hQbOkQOzMaoHERmiKdbtPQY/mVvQW94MaIyQuQgTxq42hz6Z/9Bc9sDRLKPzNcEOuX6F/bzlUcOsW2qihSi0yz4nQAEOGcZ6a2weqSH2Fd4K3xcu47eeiGFi25AO4HyJEltjun5I/T391DZfBXR2AUs3vYxaj+8FxlWMCLrsLLVhHYBBs8kvO4DdK05k3xxnoUnxwkjSWlgkMSPkK98K0Mnn03zni+jhI92g5SClPUjFbZNVTv1uXu2MLpE15Vyge7ePmw7x/Oa+P0jmAveiMnaKAI+/ckv8rUv3cn89DTDw0WuueYyrnrzdXT/2V/B4jjyyH5yv4AROV3ZInkUEb7qBkqrNvDg977CbZ/7KAd2TGBcic0vvpC33/huunr7cJu34mZ24e14GOeVkdpnZe8K4MCyFn/MxlaoVIeRQx8rBfkpFyG9LgphxC0fuZUb3/sx9uyao1Wz7Ht8L+9/z9/zpZs/jKqchP/Cl2ICQ+jn+IUM/ARv4x9TXL+VB+76Fn/3vmv5+SPbaGXzzM1P8LlPfYZ3/OXbMEmGMYrixvOJ/YhUGJAST4gT6MwtAcyNwUmF8hwyCmHlBjxlqU5W+eJn/5PBwjDlQoDzFVGpTF9vH1/7/K1MPrGHYMMW/J5uXOTwtAfFEG/NFmin3P7Vj2PylO5yhJMQBpI1K0d48O5f8MBPfkxY8HCVYcLKMCrrZKBpkp94a3GmkdFwPtLToAKUCEBHzMxVabdb+J5GOAsoTKaQMqI6v8jk+Dh+oYwql3FRiAgCVCEk6ummUVtgenoa3xdYkyGEQWAQyiBVysTRKZAaISWe9hDOkhnHxGLzmFWZXC4PAjgyV+fQXBsVegjPYGyCy9oMDg/T091LkmT4gUZKjVARLtOUil2sHBqCzGCjAFUsEZQi8DWJMxQr3fT19GCMQ2uJkEvJn8zxAli77lScyTF5Tm5yPKVoGsOTs9UlJj4ODTgHWkI7S3n4cA1R9MmVQCweJhchlaEyN7zz9bTjGgvzbUxqaWU547UJrnzD61i5/kyS6hECEeD7RUTYje+XMLWjyEKFq6++FuOglqc4UmTaZGFqlle86mWcc+FGEmLE/BzZwhxhQbOnWmPXTO3XLcLjKSmfireR9rn6RWeByVHNSdToJjIZsnnLZk4+ZZTJyVkQlv7hCte94xre9K53IJzFPPFjVGsGGRbJgxAhBWQxrDiDNWdsYWx0lOnJeZzw6Rsa5eVveitv+4f3kfkRYSxoPnA7wUyDsBDwhW17+e6OfWitn8EBz8LEgt5iiQf/5Q2Mrekmiet4AxuxJ5+Hbc4SKEuWpcy1CvQOrcfvGyZPFnETP0fu/CHGuU5b0DVwaFQaE590Ht7GqwgKfbA4xczBbehsip6gQDOzyO5VuMMHsA/9BKFCDAGXfeJrPHRwHC0FuX1mH3XZdNo5CLyAamORz/xwNx96+8W4tIGY2YOo70dJj3Zu8LRmZehhDz5GvLAJJS3uwP1k2sNhEc6ALWBtTq49vEM/wLp54oEzMU/8iMLsQfxWizjOwRYQokJuPJz0KHs+39x5gIcOHkZKj8zkx8o7l38aSE2Ooiv0+NHHbmDzhogkrqM1SB2C9nFIhACTZuQmQyqN70fYyIc0QaYJWEHmUkQgyKsLqFYN41rIpAHSIkUR144wqY/LC7ScppRLEgpccstX2fbkBJ60pMYue9VjtlVAoJWjGcfsOlLjmkvORxIjpAHrOj6lJBiBsAlK1dn7/Qf5rzum6Nr6GtTIuSTDLyDr34Qrnc5MrcKPb/4u1X2HWHvOGJagE/MyBZmHMQHWBKhcUCgN8b7v3M/tv9hOoAOsTbEn2pkzzmAykEpx78OP8be3fJ+PvPclmPo4xjmkjJcmMgIjE1R7klBWOXD3Xibvez0njRTo7u9CWsnc/DyTEw0a1YCTXuWRinms7kPLNnksUUTgfIQxlCrD3Hr/Xm6566dIKUjz9pLcT7Cx9Ss9OEcQBPz08d0kdcGl529CkpCmKUJocBZrm9jUZ8XKhCirMRKHnF4p0u/a9CvDQOAYCBxdq5qc99pNEKxBuBbCpGCLtE2IslCsnMRXHjjIm2/9Mm0LOPusrfPj6k4HgYczgjRLuPbyrXz07VdSLmWkzRpSCYTMIGthkei5gzR/lqLiVYiSh3AZNDLi2n6iPwlw685EpZY8qZInCSIuU9R9JKrMLd/bwfu//C1iQEmHyc3zMyN7ihukVuRZztljJ/Gh6y/n8gtOgTwmNQ1sOovDorTGTWvsLwNEEqONJa5b7NomxXN6SfMWztYgkwT0oWTEY3tb3PTNB/n2z7ejlMJae9xjp+MGgBAoIdBKk2QpQghed8l5XH/l+bzojCFkYCGdxaQNnLC4oz3YlsZZj9zUkStniAKDIASvCzLFzqkqt37nCf79nkeZa9bQvsLlrlM6LtOFe04AhBAdRhUSJTq2mWcWpRUXnr6BK7acyoWbRzltqIfusuqMdYSF1HYuYmMWazEHqoYHd01y18O7ufvRJ5lrtBFaEAhIc4fD4JzrzOWWqYF/fw08fQTXiQCexlhwS8M6JSRrRwdY1ddNpRQRhh6CnLhtaTYzpuuL7B6fppFmgAE0nnYYY3Cuw/4nep3fA8AzN5BSIoQit/lxqV0riXMO6xzuOU7BnzOA33RyJwVCiA65yKWdhQA6ZuSMwALWLnVqn4dB9/MG4LeN7NfbPv0I97yf9f//Vvm/Xf8DvcTkDP6JOSgAAAAASUVORK5CYII=","ollama":"data:image/png;base64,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","dsh":"data:image/png;base64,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"});
Object.assign(OC_APP_ICON_DATA, {"aichat": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAABqElEQVR42u1Zy2rDMBCcdYyDC4WE/kOhn9Jbv7S3/EoP+QpDoXYbRdtDEvBLsSSvWht2wRc5aD3s7MxKoaqqGCuODCuPvL9AE5gYNukHheYfADDcgMEgxwYbKgDn2/kRmj9vIzdc46N+x5kbB7sIL+UbymwPCyMKJDb/aAUM145SEoC0PR+af7QHbs/4BkjeAyH5V69CCmBxPhDGURLnfnIAhhucuAYLyyiQXeUzKQDGsTmAQOJiehFIxpl/gioRVYH/HCVEekBVSAEogBUbmZ8g3pfiBQMgPJev2NJuxOguRnVsDjDciKmZeAW2tMND9gSLUwcAYQPDX+IjuTgAhoHFaXBiI9jr2ip6oP3011WFVEajzgux834EAJrgK0eeF3znfQp6R927Uca3/XRcLPnp+IaK0fNCe96P85FLFNljJ3fe36DM9qP3L746PnVemKKRy0duYWE735YPf2Acif10fC7PXT7iolHuz8E0Ou7vI+oDCmApRkYJ+yF8Twr7j+yeT8hEX+eFK+D2Cano67w4hVLM9HNolP8FT1WFFIACUAAKQAGkil/bDbVwcpCsSgAAAABJRU5ErkJggg==", "anythingllm": "data:image/png;base64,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", "deepchat": "data:image/png;base64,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", "factory": "data:image/png;base64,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", "gpt4all": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAADJUlEQVR42u1ZPUtrQRA9s7sJokGIoI1YCH4gpBOsRAloLwYsrFJoY6E/wB9ho1hYCZaiYKOlCikFtRVBtEhhISrExOzuWO3l3WeSd/O80Vy8A1sEJps9O2dmzmyImRkRNoGIWwwgBhADiAHEAL5kKoxNjDGo1w+FEBBCfMm/kVHUO3EoEdjZ2UGxWISUEtZa7ya11piamkI2m4W11rvZev7GGGQyGczPz4OZQUT//nEOwYaGhhhAzTU7O8vMzFrrQP65XO6TfyMLJQLpdBpKKQghvBslIjAzbm5uUCqV0NnZ6d1qLX8pJYwx6O7u/v4qZIyB1tq3qtUqrLW4u7vD8fGx51fP3y3n0xZl1HF4c3PT9zkyfcAYAyklTk9Psbe359EkUo3MWgsiwurqKm5vbyGlhNY6OgBc4j49PSGXy+Hx8RGpVKq9+kCQKAghcHV1hZmZGTw/P3vgfhQAM8NaG+ggDsT19bXv+z9GIWMMiAhSSiQSiaYiEWY1Uv9LBycDzs/PUSwWQUSBDuYa148ksTEGQggwM3Z3dzE+Po5sNouHhwcws1c221LMMTOklLi4uMDa2hoKhYInwpgZAwMDAID7+3svEt8hdEVQ2hAR9vf3MTk5iUKhACmlx2dmxvT0NC4vL7GysgJmBjM3petbCsDd5NHREcrlMpLJJIwxPj6XSiWk02lsbW3h8PAQPT09PgndFiNlKpUCEdVMREelSqWCubk5nJ2dYXBwENbaluaFaLYCNeI1EUEphWq1ikwmg5OTE/T393vJH5mhPpFIQGuNkZERHBwcoKOjI3pqVCkFrTUmJiawvb3dsnxoaYY5EPl8HouLiy3pEy2vcy65NzY20NvbG3xYbycA1lr09fVhfX09dCqJZg+jlKq5GlHDgVhaWsLo6CiICMlksul9vgzg9fUVWmuUy2VvCK9UKtBaexq/Xnm11qKrqwvLy8vQWuP9/d03zLt9Xl5ewtdCLuQLCwsYHh6u+SA1Njbm8/3bpJRgZuTzeby9vX3qJ38+bDXa53c/LVpr6+r5oI+yTnY3ivavetyN/+CIAcQAYgAxgN8N4AOvYFaQn50loAAAAABJRU5ErkJggg==", "grok": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAFnklEQVR42u1ZT0hUXRQ/985rTDKlhRZCCxeWglGYoAS50UASw0UFqYgDUgtFqoURQasgqKBWESWBC/8SIgwyWegQ6WJcqDUggkogBVmSDdJoM933a2HvfvfNvOc8J4XP75sLbzGXd8/9/c75nXPvO8MAgHbx4LTLR4pAisD/nYC2W4EDIF3Xie22MqrrOum6Tpq24ftdQcDwNuecGGNERLS+vk5jY2P/XgIGaCIil8sl54PBIHV3d9Pg4CDNzs6aCaiLEg3GGHHOdwS4EEJKhIjoy5cv5PV6qbOzkwKBAEUikY0E1jQi/MX49esXtmsIIUz2hBB48+YNPB4PDh48CCICEYExBrfb/c/vP+8TY4wWFhbI5/PR/v37yeVykRAivu5yTkIIOnbsGJ08eZIAEICkoyGEMEXz69ev9OLFC3r27BlNTU3J99xuNwkhJKbi4mK6cuXKRgR0XYcQAqFQCDdu3JDsNnvcbjfu378vPRaNRrccPV3X5e+ZmRm0t7dbeptzLufKy8sxODgIIcSG562Mj42NoaCgQALVNA0ul8v0GAZramqwuLhoCcoJ8Ldv36KhoQF79+6VNjVNw549e0zAa2tr4ff742yRna6Xl5dx6dIlaUAFbXjHmMvNzcXAwMCmuREL3OfzoaqqymTTcI4K/Ny5cxgfH5frdF032aJEyfn48WPs27dPeiZWSiqxa9euIRwOxyWnEW4A8Hq9qKioiHME59xkq7KyEq9fv7ZNcmPYViEjLwBgYmICx48fl4AZYyYS6ualpaUYGRlBNBpFJBKR9vx+P86ePRu3Ro0kEaGoqAi9vb22DnBMIDY5Q6EQmpubLT3PGDNFp66uTm76/v17XLhwwZIs51zK5cCBA3jw4AF+/PhhkkqiQVut98+fP0dmZqZJs6r3vF4vAOD79+9ob29Henp6XM7EOqC+vh7z8/NJnS+ODzLVI8FgEKdOnZIA0tLScPPmTayvrwMA+vv7kZ+fbwmWcy4lePToUUnYiHaiKpY0gVhJra2toa2tDadPn0YgEAAALC0t4eLFiybgar6oRNra2rCysiI9vpnOt5WAkVixo7e3F4cOHYrTdqx8CgsLMTw8vG3XkaTvQkYkvn37Bo/HY3teqL8bGxuxvLyc9Om9LQRU7/v9fql1VdvqiUpEyMzMxNOnT+W6vr4+jI6OxpXrHSdghFsIgTt37kjvxh5wqmSKi4vx7t07AEA4HMb169flmnv37v21lGirkllcXMSZM2ckUFXrsZHweDyyMk1OTqK0tDROVrW1tfj48ePOVSE1xMPDw8jNzU14rXC5XHj06BEA4OfPn+jo6EBWVpZpnRqlw4cP4+XLl0lJipzq/e7du7aJqgLLzs6WtV0IgenpaXnTVD9ErGzdunVLRsBpglMiva+urqK+vt5WMir4I0eOSL1Ho1HpgGAwiLKyMttkV+cqKysxNzfn+Hq+6W30w4cPUreapsVtrIIvLy/H58+f47xnkAiHw7h69aqjKObk5KCnp8dRgpNdsgYCAeTl5dnqXZ0/f/48VldXbTdTpdjf34+cnBxH1/PW1lZ5PbeTFFmB9/l8yMjIsPWUunlTU5OpvDq5S83Pz8uPGStZqnMlJSWYmpqS9mMlReoGADAwMICMjAxwzuF2u+M+JTVNk+AvX7685cqhkr19+7aUpdVna1pamrxqP3nyxD4CQghEIhE8fPjQ0Qc9EaGlpcXWK05Oc2PNq1evpFQTPdXV1VhYWICu63I903UdjDFaWVmhrq4u0jSNOOcbjdM/bbzY3mRWVhbV1dXJRpTVe1tpYH369ImGhobIqklotGwYYxQKhejEiRNUUVEhm2tJtxaTBW7VF1Jbh1sdJgJCCHLChzH2V5vaRYMxZru/4azYluaua6+n/mJKEUgRSBFIEUgR+E8R+A1sCjClasYeRAAAAABJRU5ErkJggg==", "kilocli": "data:image/png;base64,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", "llmcli": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAHJUlEQVR42u2ayW8kVx3HP2+ppRe73W0zHobJTLNoRMSEA4pghMQFoRwSoogbtyiH8F/BJeLAMWI5coAL6xyYsRJCDhMYJePJ2E67l+queguHalcv7nZXO52YSDzJfShX1Xu/9fv9vlfipZ/81PMFHnr+ghACIQQAHhArXjB9j/ce72f9oZRCCHHu+jpDjH+c8zjnLjbAWYvzbupRX+L1+T1SSISUhSOccwyHQ5xzhVMuM/z4R2uFVmpmRXp+Mc47rDGAQIiSy5/MgEJOJvaeNM2wziKnorqu970Hj0eICK312YQTA3JvWZzzfGn/Bnv7X8Z7h7WrPee9RymJEJJnhx/x7PAjlFYkwyGtZpOXfvRDdlst+v0BUsq1ve+cIwgCtFL84+CABw8PUEoRBAHOuWkDHNYa9vZvcPc738XajDTNUFIu9ZoArHOEYYBSAQ/v/4XDDx/nBiRD6jdrvPbjl7nTfo6PP+mitEYsKyw/Sfbpf2cmo1arEQeSn7/1K/769/vEUUQYhhenkLUGZy14h3N+QfAFUgqc81gjwIup2plNoQwYjVJEZmbCv6iBKCnzoh9fM8agdYrwIdZamMuIhUWcZSnWGtI0RWtNGEVIqfDjBQohcc6SjkYYYwCfdwhrZxbjvWc4HNLtDUnTlMbODoHWOGcLT/ux+6VUGGPodnsYY1BK4r3HmPyd1hiyLDsXvIVtVEqJ9zIvGKDb+WSmk3jvkVISxRW01kgpkWPPzQ8pJXEY4Lzn8ePHGGOQUs1FNK/BQAdsN7aJ4whrbfE+rXUxz0ocOEtH5xxhFNPtnPDgb3+ic3JEpVoDIBn0aTR3eeHFe2w1mpgsRarFb3LOEQeS006HX7z1Sx49+je7u02ssUXaK604Ojqh3b7Fz954nXb7NsfHJ0il1geyee855+icHHP08SG1+jYA/d7p2GtuZWfx3iOFIDOGR48+4J1332P/+jVsZiYGBJrDJ0/HRWvQWpcGPr1qciEElWqV2tY21XEEEFCpVtdCWKUUu7strl/fZ29vF2umDNAagWB3t4VS6hzaXuhkvuDjwgiceTgZDOh3T4u66/dOieNqEaEyw1rL0dExT54c4vELU6i5s4O1di3A06tQUEpJo9kCfFHEcaVCo9kqamSVE5z3BFrTbt8GxMIibu00abdvEWiNMaa0Y/QyhJVSko6GRHGFF168t7SNpqMhWuslrDVvycPMsd1o8OYbr5dqo91uL2/Lm4iA1pqtRhMpJwWbUw+PydIxkF0cAevyCDx38yZanxXpPJBJrLEMkmQGAzZSAyZLL+xSKxmlyJ0xSJKVXl2Xepdqo1oHCCkKGiMEeOcxJivVRr0HKQRxHOd83rlZQudBSIm1lmGSYNcwQl+0+CAMSYdDPnj/nyTJgCDIGWCWpVQqVW7c+iphHF9ohHOOKJD0BgN+/4c/cnx8QrVaxTtXFLGQksFgQKvV5Pv3vsduq1mafi+lEt57wjCid9rh/XcecvzskFp9a9xGu7T29tm7foPa1jbpaLiEcudUIlSSXq/H27/+Le++9y/2r13Dmgw3BiKlAw6fPuWbd+7w7bvf4uZXbtDt9gp196lTSCmF0hqp8tuV1mtrXSEEYRgQhRFhGGClmEHis+vrSk9dRtQFYUQUVQijqKC2QRiVkPyTiEopqddqNBrbbG1t4aaohNSa0SilXquVwpY1DfBk6YjRKEGN6fVolJClo9IKV4xrodfv0+mcEkXhOS7U6ZzS6/dLEcS126i1FmsMzpoiAtbatajEmTobpaNc6E/XgPPF9XW3X5YisRCCLEsJw4hvPH+XJPnauS4UhhFZluZ7SRcgcWod9Xqd1159hR+s6EL1ep0kST49EgshSNOUIAz5+vN3EULOILH3DpNlZGlaCOxlmmKUOerVKq++8nIpHBgMktJpVDqFBG4q5wUevx4Sj/XxSiReIy1LFjHYLFuwJ0GpPl0gsZRUK5XPlwsViy2Zj0s3vmQuKf9TUtQHWpc2QvOZjisW9Rsx4SpF/SbH/0X9VUfgSkT9JsaViPoNLv9qRf2mInAm6tvt2/nutD1PJaSSM7vTG6ESmzMip9PHxyerzweU+t+qgflWivfnDinO+MZlDgL1IuBxzhV/Zc6w8q0QtxB8rLUYYzBTRbvOMCZ/Xi1RaucMkEoRBGERxlXhzA/hQpTSM9B/xlTjOKZWi+n3K2PAWtcAQ7VaJQ5DgiA4Ryr1PHeRQubSUXis06hV+SgcSqvcACEXCvkA8oNAHayNnFIKoigkCuQkBecNONvrhIBnhx/y8P6fL33MqsZRqFRiev0+b//mdxs7Zn1wcEAcRSilJuJq9lsJgbXZpQ+68+0WPWmf1pIkw40ddMdRRBRFM7W2MIXQevrxMlPk4V6SQs6pjXxqsDSF5otYCV08eNmPPaaL+HP92GP+ixNf1kMXkLjPcvwXT1J+jjDBwCsAAAAASUVORK5CYII=", "mods": "data:image/png;base64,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", "openclaw": "data:image/png;base64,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", "openhands": "data:image/png;base64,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", "openinterpreter": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAE9UlEQVR42u1azU7qbBB+oF/cyI9aXBU3JgaPPwVMjFfhz0JXxgvw59yB6MJ4D0ajO4+JLtRgjInxEpTYGBOCie5FLdJqtLbPtzhpIwgognD8zjc7oJ2Z552ZduYZXCSJbyxufHP59gD+qaYykrAsC8Wy0uVywe12w+VyVc2mq9IasJ0GAEEQPnSPaZq/w18FMJ8GYDv+2un7+3skEgkkEgmk02noug4A8Hg8EEURkUgE0WgUfr8/B0wlQD4FwDRNx/FMJoNfv35ha2sL5+fnaG5uRmNjIzo6OhxHVVXFxcUFdF3Hzc0Nenp6MDo6ivHxceea1zrLPcmy5OXlhSSp6zrn5uYoSRJlWebCwgJPTk749PRU9N6npycmEgkuLCxQlmVKksRYLEZd13N0lyMfBmBZFk3TJEnu7Oywra2NAwMDPDg4KAjy5eWFhmHQMAznc74cHBxwYGCAbW1t3N7eJkmapknLsqoL4LXzP3/+pM/n48rKSs7vhmG8a9zWYxhGznXLy8v0er2cnp4uGwTKcX5kZITt7e1MpVKOoc+E/XWkbN2pVIrt7e0cGhoqCwTec94wDJLk0NAQZVnmw8MDSTrfV0NsXY+Pj5Rl2QGRH6myAdinOzMzQ0mSqGnap4vtow8HTdMoSRJnZmY+ZAvvKdzb26MgCLy8vPwy5/NtXl5eUhAE7u3tvWsTpfJe0zSKosi1tbWqp8176bS6usqWlhZqmlayHlDqJGKxGCORSM2czwcRiUQYi8VKRgGFTp8kM5kMW1paeHh4SMuyvjR1Ch2gZVk8PDykKIrMZDI5vpUEYKNfWlpiZ2en80irtdg2Ozs7ubS0VDQL3swDbvfvrzY2NjAxMQEATrdZS7FtTkxMYGNjI8e3or2QHSJVVRkIBKgoSt0joCgKA4EAVVUtmEbu/BYZAI6PjyGKIkKhkDOI1Fpsm6FQCKIo4uTkJMfHgiOlHTZFUeDxeNDQ0ADTNOsGwDRNNDQ0wOPx4PT0tGA6F5yJ0+m0c/p/gnR0dCCdTn98qM9ms86gUU/Wxbbd3NyMbDb7F9EqXq8Xd3d3dSvg/EK+u7uD1+v9OIBAIIBUKvXHnHIqlUIgEHgfgP2iCIfD0DQNz8/PEAShLnVAEoIg4Pn5GdlsFuFwuODLzF0oZH19fbi5uUEymaxbIds2k8kkbm9v0dfXVzCl3wCwLAt+vx/d3d2Ix+M5xFWtWwmSiMfj6O7uht/vh2VZb2uyVDPX1dVVtAusVSvx48ePks1cyXZaFEUeHR3VrZ0+Ojoqv51+PTzMzs4yGo3WdaCZnZ0tb6D5U0bKtbU1iqL4uZHyNeLd3V0KgsCrq6uaDfVXV1cUBIHxePxzQ32+wsnJSQaDwYo4zHI4V0mSODU1VRmtkk9sDQ4OMhwOfzmxFQ6HOTg4WB1iK59aHB4e/nJqcWRkpHrUYiEQ09PTVSd3V1ZW6PP5HDauquRuMXo9GAyyv7+f+/v7FdPrwWCQOzs7X0evFyu2+fl5SpLE3t5eLi4uUlGUkrVhGAYVReHi4iJlWWYwGOT8/HxFD4eKV0z39/dYX1/H5uYmzs7O0NraisbGRoRCIWeqy2QySCaT0HUd19fX6OnpwdjYWFVWTFVd8qmqikQigdPTU6TTaaiqCgDw+XxobW11lnxNTU31XfIVAmLvgMvpNOu6Zv3PLLr//6/E3w7gX+ZDgvLOUbsjAAAAAElFTkSuQmCC", "pot": "data:image/png;base64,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", "zed": "data:image/png;base64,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"});
var OC_SOURCE_APP = { "Codex": "codex", "Claude Code": "claude", "OpenCode CLI": "allde", "CC-Switch": "ccswitch" };
var OC_ENV_PROVIDERS = [
  ["deepseek", ["DEEPSEEK_API_KEY"], "https://api.deepseek.com/v1"],
  ["dashscope", ["DASHSCOPE_API_KEY", "BAILIAN_API_KEY", "QWEN_API_KEY"], "https://dashscope.aliyuncs.com/compatible-mode/v1"],
  ["moonshot", ["MOONSHOT_API_KEY", "KIMI_API_KEY"], "https://api.moonshot.cn/v1"],
  ["zhipu", ["ZHIPUAI_API_KEY", "ZHIPU_API_KEY", "GLM_API_KEY", "BIGMODEL_API_KEY"], "https://open.bigmodel.cn/api/paas/v4"],
  ["ark", ["ARK_API_KEY", "VOLCENGINE_API_KEY", "DOUBAO_API_KEY"], "https://ark.cn-beijing.volces.com/api/v3"],
  ["siliconflow", ["SILICONFLOW_API_KEY", "SILICON_API_KEY"], "https://api.siliconflow.cn/v1"],
  ["minimax", ["MINIMAX_API_KEY"], "https://api.minimaxi.com/v1"],
  ["hunyuan", ["HUNYUAN_API_KEY"], "https://api.hunyuan.cloud.tencent.com/v1"],
  ["qianfan", ["QIANFAN_API_KEY"], "https://qianfan.baidubce.com/v2"],
  ["stepfun", ["STEPFUN_API_KEY", "STEP_API_KEY"], "https://api.stepfun.com/v1"],
  ["baichuan", ["BAICHUAN_API_KEY"], "https://api.baichuan-ai.com/v1"],
  ["openrouter", ["OPENROUTER_API_KEY"], "https://openrouter.ai/api/v1"],
  ["googleai", ["GEMINI_API_KEY", "GOOGLE_API_KEY"], "https://generativelanguage.googleapis.com/v1beta/openai"],
  ["openai", ["OPENAI_API_KEY"], ""]
];
function ocParseEnvFile(file) {
  const out = {};
  for (const line of (ocReadText(file) || "").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}
function ocFixBase(url) {
  let u = ocNormalizeBaseUrl(url);
  try { const p = new URL(u); if (!p.pathname || p.pathname === "/") u += "/v1"; } catch {}
  return u;
}
function ocModelsOf(o) {
  const out = [];
  const add = (v) => { if (typeof v === "string" && v.trim()) out.push(v.trim()); else if (v && typeof v === "object") add(v.id || v.model || v.name || v.modelId || v.ModelId); };
  if (Array.isArray(o.models)) o.models.forEach(add); else if (o.models && typeof o.models === "object") Object.keys(o.models).forEach(add);
  add(o.model || o.modelName || o.model_name || o.defaultModel);
  return [...new Set(out)];
}
function ocWalkJson(obj, cb, key = "", depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 9) return;
  if (!Array.isArray(obj)) {
    const base = obj.baseUrl || obj.baseURL || obj.base_url || obj.apiBase || obj.api_base || obj.apiHost || obj.api_host || obj.BaseUrl || obj.endpoint;
    const apiKey = obj.apiKey ?? obj.api_key ?? obj.apikey ?? obj.ApiKey ?? obj.token;
    if (typeof base === "string" && /^https?:\/\//i.test(base) && (typeof apiKey === "string" || obj.models || obj.ProtectedApiKey)) cb(obj, base, typeof apiKey === "string" ? apiKey : "", key);
  }
  for (const [k, v] of Object.entries(obj)) if (v && typeof v === "object") ocWalkJson(v, cb, Array.isArray(obj) ? key : k, depth + 1);
}
function ocDpapi(items) {
  const idx = items.map((x, i) => x?.c ? i : -1).filter((i) => i >= 0);
  const res = items.map(() => "");
  if (idx.length) { const part = ocDpapiBatch(idx.map((i) => items[i])); idx.forEach((i, k) => { res[i] = part[k] || ""; }); }
  return res;
}
function ocDpapiBatch(items) {
  if (!items.length || process.platform !== "win32") return items.map(() => "");
  const ps = "Add-Type -AssemblyName System.Security;foreach($l in ([Console]::In.ReadToEnd() -split \"\\n\")){$l=$l.Trim();if(!$l){continue};$p=$l.Split('|');$r='';try{$e=$null;if($p.Length -gt 1 -and $p[1]){$e=[Text.Encoding]::UTF8.GetBytes($p[1])};$r=[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($p[0]),$e,'CurrentUser'))}catch{$r=''};[Console]::Out.WriteLine('#'+$r)}";
  try {
    const input = items.map((x) => String(x.c).replace(/[|\s]/g, "") + "|" + (x.e || "")).join("\n") + "\n";
    // AllDe: native helper (same DPAPI call) instead of hidden PowerShell; PowerShell only as the fallback.
    const helper = ensureNativeHelperSync();
    let out;
    if (helper) {
      try { out = require("child_process").execFileSync(helper, ["dpapi-unprotect"], { input, encoding: "utf8", timeout: 2e4, windowsHide: true }); } catch { out = void 0; }
    }
    if (out === void 0) out = require("child_process").execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { input, encoding: "utf8", timeout: 2e4, windowsHide: true });
    const lines = out.split(/\r?\n/).filter((l) => l.startsWith("#")).map((l) => l.slice(1));
    return items.map((_, i) => lines[i] ? Buffer.from(lines[i], "base64").toString("utf8") : "");
  } catch { return items.map(() => ""); }
}
async function ocDpapiAsync(items) {
  const idx = items.map((x, i) => x?.c ? i : -1).filter((i) => i >= 0);
  const res = items.map(() => "");
  if (idx.length) { const part = await ocDpapiBatchAsync(idx.map((i) => items[i])); idx.forEach((i, k) => { res[i] = part[k] || ""; }); }
  return res;
}
async function ocDpapiBatchAsync(items) {
  if (!items.length || process.platform !== "win32") return items.map(() => "");
  const ps = "Add-Type -AssemblyName System.Security;foreach($l in ([Console]::In.ReadToEnd() -split \"\\n\")){$l=$l.Trim();if(!$l){continue};$p=$l.Split('|');$r='';try{$e=$null;if($p.Length -gt 1 -and $p[1]){$e=[Text.Encoding]::UTF8.GetBytes($p[1])};$r=[Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($p[0]),$e,'CurrentUser'))}catch{$r=''};[Console]::Out.WriteLine('#'+$r)}";
  const runAsync = (exe, args, input) => new Promise((resolve) => {
    try {
      const child = require("child_process").execFile(exe, args, { encoding: "utf8", timeout: 2e4, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
        resolve(err ? void 0 : String(stdout || ""));
      });
      try { child.stdin?.end(input); } catch {}
    } catch { resolve(void 0); }
  });
  try {
    const input = items.map((x) => String(x.c).replace(/[|\s]/g, "") + "|" + (x.e || "")).join("\n") + "\n";
    const helper = await ensureNativeHelper().catch(() => null);
    let out;
    if (helper) out = await runAsync(helper, ["dpapi-unprotect"], input);
    if (out === void 0) out = await runAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], input);
    if (out === void 0) return items.map(() => "");
    const lines = out.split(/\r?\n/).filter((l) => l.startsWith("#")).map((l) => l.slice(1));
    return items.map((_, i) => lines[i] ? Buffer.from(lines[i], "base64").toString("utf8") : "");
  } catch { return items.map(() => ""); }
}
// Fix 38: Arena 模型助手导入只镜像助手当前显示的内容——设置 → API 里的分类密钥卡片（按分类 API 分开，不含全局 API / 地区整体旧密钥）+ 设置 → 模型里启用的第三方提供商；
// 模型列表取运行中助手的 /v1/models（按各分类密钥，限并发防排队超时），助手未运行时才用它保存的列表；不再把旧路径 / 内置镜像 / 空分类都列出来。
var OC_ARENA_KINDS = ["conversation", "pool", "external", "chatgpt2api", "antigravity", "gemini", "infinall", "official", "kiro", "workbuddy-cn", "workbuddy-intl", "qoder-cn", "qoder-global", "trae-cn", "trae-intl", "doubao", "duck", "aws", "lingxi", "cursor", "devin", "augment", "serpentai", "abacus", "poe", "zed", "factory", "mira", "amp", "perplexity", "github", "sesame", "sesamelite", "hark", "runninghub", "runninghub-cn", "runninghub-intl", "dia", "plugin"];
var OC_ARENA_LABELS = { conversation: "对话", pool: "模型池", external: "导入的模型", chatgpt2api: "GPT2API", antigravity: "反重力", gemini: "Gemini", infinall: "infinall", official: "官方", kiro: "Kiro", "workbuddy-cn": "WorkBuddy 国内版", "workbuddy-intl": "WorkBuddy 国外", "qoder-cn": "Qoder 国内版", "qoder-global": "Qoder 国外", "trae-cn": "Trae 国内版", "trae-intl": "Trae 国际版", doubao: "豆包", duck: "Duck", aws: "AWS", lingxi: "灵犀", cursor: "Cursor", devin: "Devin", augment: "Augment", serpentai: "SerpentAI", abacus: "Abacus", poe: "Poe", zed: "Zed", factory: "Factory", mira: "Mira", amp: "Amp", perplexity: "Perplexity", github: "GitHub", sesame: "Sesame", sesamelite: "Sesame Lite", hark: "Hark", runninghub: "RunningHub", "runninghub-cn": "RunningHub 国内版", "runninghub-intl": "RunningHub 国际版", plugin: "插件", dia: "Dia" /* arena-autodetect-20261206-label */ };
var OC_ARENA_LEGACY_SKIP = /* @__PURE__ */ new Set(["all", "client", "gemini", "workbuddy", "qoder", "trae"]);
function ocArenaEnabledModels(p) {
  return [...new Set((Array.isArray(p?.Models) ? p.Models : []).filter((m) => m && m.Enabled !== false).map((m) => String(m.ModelId || m.Id || "").trim()).filter(Boolean))];
}
function ocArenaIsLoopback(url, ports) {
  try { const u = new URL(url); return /^(127\.0\.0\.1|localhost|\[::1\])$/i.test(u.hostname) && ports.includes(+(u.port || 80)); } catch { return false; }
}
function ocArenaIsAnyLoopback(url) {
  try { const u = new URL(url); return /^(127\.0\.0\.1|localhost|\[::1\])$/i.test(u.hostname); } catch { return false; }
}
function ocArenaIsBuiltinProvider(p) {
  if (!p || typeof p !== "object") return false;
  const id = String(p.Id || p.id || "").trim().toLowerCase();
  if (id.startsWith("builtin-")) return true;
  const preset = String(p.PresetId || p.presetId || "").trim().toLowerCase();
  if (preset && (OC_ARENA_KINDS.includes(preset) || OC_ARENA_LEGACY_SKIP.has(preset) || preset === "arena")) return true;
  return false;
}
// multi-assistant-import-20261207: 不只认 Arena 模型助手——任何按同一约定构建的模型助手（品牌版如 Dia助手、其他改名版本）都识别：
// 扫描 %LOCALAPPDATA%\*-配置\data-root.txt，数据目录里有全局 API 配置或第三方模型文件就算；按各自的数据目录分组，互不混淆。
function ocArenaBrandKey(name) { return String(name || "").replace(/\s+/g, "").toLowerCase(); }
function ocArenaLdpMasterKey(dataRoot) {
  const envHex = String(process.env.ARENA_MASTER_KEY_HEX || "").trim();
  if (/^[0-9a-f]{64}$/i.test(envHex)) return Buffer.from(envHex, "hex");
  if (!dataRoot) return null;
  try {
    const hex = String(ocFs.readFileSync(ocPath.join(dataRoot, ".arena-master.key"), "ascii") || "").trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) return Buffer.from(hex, "hex");
  } catch {}
  return null;
}
function ocArenaLdpUnprotect(b64, entropy, masterKey) {
  if (!b64 || !masterKey) return "";
  try {
    const crypto = require("node:crypto");
    const buf = Buffer.from(String(b64).trim(), "base64");
    if (buf.length < 74 || buf.subarray(0, 10).toString("ascii") !== "ARENA_LDP1") return "";
    const salt = buf.subarray(10, 26);
    const iv = buf.subarray(26, 42);
    const tag = buf.subarray(42, 74);
    const cipher = buf.subarray(74);
    const aad = entropy ? Buffer.from(String(entropy), "utf8") : Buffer.alloc(0);
    const encKey = crypto.createHmac("sha256", masterKey).update(Buffer.concat([Buffer.from([0x45, 0x4e, 0x43, 1]), salt, aad])).digest();
    const macKey = crypto.createHmac("sha256", masterKey).update(Buffer.concat([Buffer.from([0x4d, 0x41, 0x43, 2]), salt, aad])).digest();
    const expectedTag = crypto.createHmac("sha256", macKey).update(buf.subarray(0, 42)).update(cipher).digest();
    if (!crypto.timingSafeEqual(tag, expectedTag)) return "";
    const dec = crypto.createDecipheriv("aes-256-cbc", encKey, iv);
    return Buffer.concat([dec.update(cipher), dec.final()]).toString("utf8");
  } catch { return ""; }
}
function ocArenaRoots() {
  const la = process.env.LOCALAPPDATA || ocPath.join(ocOs.homedir(), "AppData", "Local");
  let dirs = [];
  try { dirs = ocFs.readdirSync(la, { withFileTypes: true }).filter((d) => d.isDirectory() && /-配置$/.test(d.name)).map((d) => d.name); } catch {}
  dirs.sort((x, y) => x === "Arena模型助手-配置" ? -1 : y === "Arena模型助手-配置" ? 1 : x.localeCompare(y));
  const out = [], seen = new Set();
  const tryAdd = (rootPath, raw) => {
    const root = String(rootPath || "").trim();
    if (!root) return;
    const resolved = ocPath.resolve(root);
    const key = process.platform === "win32" ? resolved.toLowerCase() : resolved;
    if (seen.has(key)) return;
    let g;
    for (const f of [ocPath.join(resolved, "数据", "第三方", "global-api.json"), ocPath.join(resolved, "第三方", "global-api.json")]) if (g = ocReadJson(f)) break;
    let ext;
    for (const f of [ocPath.join(resolved, "第三方", "external-models.json"), ocPath.join(resolved, "数据", "第三方", "external-models.json")]) if (ext = ocReadJson(f)) break;
    if (!g && !ext) return;
    seen.add(key);
    out.push({ root: key, dataRoot: resolved, raw, brand: raw === "Arena模型助手" ? "Arena 模型助手" : raw, g, ext });
  };
  for (const d of dirs) {
    const root = (ocReadText(ocPath.join(la, d, "data-root.txt")) || "").trim();
    const raw = d.replace(/-配置$/, "");
    tryAdd(root, raw);
  }
  if (process.platform !== "win32") {
    const home = ocOs.homedir();
    const ptr = (ocReadText(ocPath.join(home, ".local", "share", "Arena模型助手-配置", "data-root.txt")) || "").trim();
    for (const cand of [process.env.ARENA_DATA_ROOT, ptr, "/opt/arena-cloud/data", ocPath.join(home, ".local", "share", "ArenaCompanion"), ocPath.join(home, "arena-cloud", "data")]) {
      tryAdd(cand, "Arena模型助手");
    }
  }
  return out;
}
function ocDetectArena(found) {
  for (const r of ocArenaRoots()) { try { ocDetectArenaRoot(found, r); } catch {} }
}
async function ocDetectArenaAsync(found) {
  for (const r of ocArenaRoots()) { try { await ocDetectArenaRootAsync(found, r); } catch {} }
}
function ocPrepareArenaRoot(r) {
  const { g, ext, brand } = r;
  const source = brand === "Arena 模型助手" ? brand : brand + " · 模型助手";
  const extProviders = Array.isArray(ext?.Providers) ? ext.Providers : [];
  const ports = [g?.port, g && (g.webLanEnabled || g.webSiteEnabled) ? g.webLanPort : 0].map((p) => +p || 0).filter((p) => p > 0 && p < 65536);
  const jobs = [], targets = [];
  if (g?.port && g.enabled !== false) {
    const baseUrl = "http://127.0.0.1:" + g.port + "/v1";
    const ciphers = { ...(g.encryptedRegionApiKeys || {}), ...(g.encryptedCategoryApiKeys || {}) };
    // arena-autodetect-20261206-kinds: 除内置分类外，助手新增的分类密钥也自动识别（无需更新 AllDe）
    // allde-catalog-region-20261215: workbuddy / qoder 整体密钥（合并国内 / 国外）已被模型助手停用（403、模型列表为空），不再导入
    // allde-arena-split-api-20261217: 不再导入合并的「全局 API」（all），按各分类 API 分开导入
    const ocKinds = [...new Set([...OC_ARENA_KINDS, ...Object.keys(ciphers).filter((k) => /^[a-z0-9][a-z0-9_-]{0,40}$/i.test(k))])].filter((k) => !OC_ARENA_LEGACY_SKIP.has(k));
    for (const kind of ocKinds) {
      const c = ciphers[kind];
      const cipher = typeof c === "string" ? c : c?.encryptedApiKey || c?.cipher || "";
      if (!cipher) continue;
      const snap = extProviders.find((p) => (String(p?.PresetId || "").toLowerCase() === kind || String(p?.Id || "").toLowerCase() === "builtin-" + kind) && p.Enabled !== false);
      targets.push({ name: brand + " · " + (OC_ARENA_LABELS[kind] || kind), baseUrl, arenaKind: kind, arenaLabelGuess: !OC_ARENA_LABELS[kind], saved: snap ? ocArenaEnabledModels(snap) : [] }); jobs.push({ c: cipher, e: "" });
    }
  }
  for (const p of extProviders) {
    const base = String(p?.BaseUrl || p?.baseUrl || "");
    if (!p || p.Enabled === false || !/^https?:\/\//i.test(base)) continue;
    if (ocArenaIsBuiltinProvider(p) || ocArenaIsLoopback(base, ports)) continue;
    const models = ocArenaEnabledModels(p);
    if (!models.length) continue;
    targets.push({ name: brand + " · " + (p.Name || p.ProviderName || "第三方模型"), baseUrl: ocFixBase(base), models, note: "设置 → 模型" });
    jobs.push({ c: p.ProtectedApiKey || p.protectedApiKey || "", e: "ArenaCompanion.ExternalModels.v1" });
  }
  return { source, brand, ports, jobs, targets };
}
function ocEmitArenaTargets(found, r, prepared, keys) {
  const { source, brand, ports, targets } = prepared;
  targets.forEach((t, i) => {
    const apiKey = keys[i] || "";
    if (!t.arenaKind && ocArenaIsAnyLoopback(t.baseUrl) && /^sk-arena-/i.test(apiKey)) return;
    found.push({ source, app: "arena", name: t.name, baseUrl: t.baseUrl, models: t.models || [], apiKey, note: t.note || "", arenaKind: t.arenaKind, arenaLabelGuess: !!t.arenaLabelGuess, arenaSaved: t.saved, arenaPorts: ports, arenaRoot: r.root, arenaBrand: brand, arenaBrandRaw: r.raw });
  });
}
function ocDetectArenaRoot(found, r) {
  const prepared = ocPrepareArenaRoot(r);
  let keys;
  if (process.platform === "win32") {
    keys = ocDpapi(prepared.jobs.map((j) => j.c ? j : { c: "", e: "" }));
  } else {
    const mk = ocArenaLdpMasterKey(r.dataRoot || r.root);
    keys = prepared.jobs.map((j) => j.c ? ocArenaLdpUnprotect(j.c, j.e || "", mk) : "");
  }
  ocEmitArenaTargets(found, r, prepared, keys);
}
async function ocDetectArenaRootAsync(found, r) {
  const prepared = ocPrepareArenaRoot(r);
  let keys;
  if (process.platform === "win32") {
    keys = await ocDpapiAsync(prepared.jobs.map((j) => j.c ? j : { c: "", e: "" }));
  } else {
    const mk = ocArenaLdpMasterKey(r.dataRoot || r.root);
    keys = prepared.jobs.map((j) => j.c ? ocArenaLdpUnprotect(j.c, j.e || "", mk) : "");
  }
  ocEmitArenaTargets(found, r, prepared, keys);
}
async function ocArenaGetJson(url, apiKey, ms) {
  const res = await fetch(url, { headers: apiKey ? { Authorization: "Bearer " + apiKey } : {}, signal: AbortSignal.timeout(ms) });
  return { ok: res.ok, status: res.status, json: await res.json().catch(() => null) };
}
// 扫描后异步补齐：找到真正在应答的助手端口（配置端口被旧进程占住时用网页/局域网端口），按各分类密钥限并发取实际模型，空分类不列
// allde-arena-split-api-20261217: 限制同时请求数为 4、单次超时 20 秒并重试一次，避免 20+ 分类同时打满助手导致排在后面的分类（如 Hark）超时被静默丢弃
async function ocArenaRunPool(items, limit, fn) {
  let next = 0;
  const n = Math.min(Math.max(1, limit || 1), items.length);
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) {
      const i = next++;
      await fn(items[i], i);
    }
  }));
}
async function ocArenaResolveLive(all) {
  const items = all.filter((f) => f && f.app === "arena" && f.arenaKind);
  if (!items.length) return;
  const groups = new Map();
  for (const f of items) { const k = f.arenaRoot || ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
  const drop = new Set();
  for (const group of groups.values()) {
    const ports = group[0].arenaPorts || [];
    const brand = group[0].arenaBrand || "Arena 模型助手";
    const want = ocArenaBrandKey(group[0].arenaBrandRaw || "");
    let live = 0;
    for (const p of ports) {
      try {
        const r = await ocArenaGetJson("http://127.0.0.1:" + p + "/health", "", 1500);
        const svc = String(r.json?.service || "");
        // 同一约定的助手都返回 *-global-api；新版还带 name，用它区分同端口上的不同助手
        if ((svc === "arena-companion-global-api" || /-global-api$/i.test(svc)) && ((!r.json?.name && (!want || want === "arena模型助手")) || !want || ocArenaBrandKey(r.json.name) === want)) { live = p; break; }
      } catch {}
    }
    if (live) {
      const baseUrl = "http://127.0.0.1:" + live + "/v1";
      const moved = live !== ports[0] ? "配置端口 " + ports[0] + " 无响应，改用助手正在应答的端口 " + live : "";
      await ocArenaRunPool(group, 4, async (f) => {
        f.baseUrl = baseUrl;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const r = await ocArenaGetJson(baseUrl + "/models", f.apiKey, 2e4);
            const data = r.ok && Array.isArray(r.json?.data) ? r.json.data : null;
            const ids = data ? data.map((m) => String(m?.id || "")).filter(Boolean) : null;
            if (ids && f.arenaLabelGuess && ids.length) { const pm = /^([^：:/]{1,24})[：:/]/.exec(ids[0]); if (pm && ids.every((x) => x.startsWith(pm[1]))) f.name = brand + " · " + pm[1]; }
            if (ids) {
              f.models = [...new Set(ids)];
              f.arenaCaps = data.length ? ocParseGenericCaps(data, baseUrl) : {};
              if (!f.models.length) drop.add(f);
              f.note = "助手实时模型" + (moved ? " · " + moved : "");
              return;
            }
            if (r.status >= 400 && r.status < 500) break;
          } catch {}
        }
        f.models = f.arenaSaved || []; f.note = "实时获取失败，模型为助手保存的列表";
        if (!f.models.length) drop.add(f);
      });
    } else {
      for (const f of group) {
        f.models = f.arenaSaved || []; f.note = brand + "未运行，模型为其保存的列表";
        if (!f.models.length) drop.add(f);
      }
    }
  }
  for (let i = all.length - 1; i >= 0; i--) if (drop.has(all[i])) all.splice(i, 1);
}
function ocDetectCherry(found) {
  const dir = ocPath.join(process.env.APPDATA || ocPath.join(ocOs.homedir(), "AppData", "Roaming"), "CherryStudio", "Local Storage", "leveldb");
  let files = [];
  try { files = ocFs.readdirSync(dir).filter((f) => /\.(log|ldb)$/.test(f)); } catch { return; }
  const q = '\\\\*"';
  const re = new RegExp("\\{" + q + "id" + q + ":" + q + "([^\"\\\\]{1,80})" + q + "," + q + "type" + q + ":" + q + "([^\"\\\\]{1,40})" + q + "," + q + "name" + q + ":" + q + "([^\"\\\\]{1,80})" + q + "," + q + "apiKey" + q + ":" + q + "([^\"\\\\]+)" + q + "," + q + "apiHost" + q + ":" + q + "([^\"\\\\]+)" + q, "g");
  const seen = new Set();
  for (const f of files) {
    let buf; try { buf = ocFs.readFileSync(ocPath.join(dir, f)); } catch { continue; }
    for (const text of [buf.toString("latin1"), buf.toString("utf16le")]) {
      let m; re.lastIndex = 0;
      while (m = re.exec(text)) {
        const k = m[5] + "|" + m[4];
        if (seen.has(k) || !/^https?:\/\//.test(m[5]) || m[2] === "anthropic") continue;
        seen.add(k);
        found.push({ source: "Cherry Studio", app: "cherry", name: "Cherry Studio · " + m[3], baseUrl: ocFixBase(m[5]), models: [], apiKey: m[4].split(",")[0].trim(), note: "" });
      }
    }
  }
}
// AllDe: 简易 YAML 解析（块状映射/列表/标量），用于读取 DSH、Aider 等 YAML 配置
function ocYaml(text) {
  const L = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    if (!raw.trim() || /^\s*#/.test(raw)) continue;
    const ind = raw.match(/^ */)[0].length;
    L.push({ ind, s: raw.slice(ind).replace(/\s+#(?![^'"]*['"]\s*$).*$/, "").trimEnd() });
  }
  let i = 0;
  const scal = (v) => { v = String(v).trim(); return /^(['"]).*\1$/.test(v) ? v.slice(1, -1) : v; };
  const isItem = (s) => s === "-" || s.startsWith("- ");
  function block(ind) {
    if (i >= L.length || L[i].ind < ind) return null;
    return isItem(L[i].s) ? list(L[i].ind) : map(L[i].ind);
  }
  function list(ind) {
    const out = [];
    while (i < L.length && L[i].ind === ind && isItem(L[i].s)) {
      const rest = L[i].s.slice(1).trim();
      if (!rest) { i++; out.push(block(ind + 1)); continue; }
      if (/^[^'"{\[][^:]*:(\s|$)/.test(rest)) { L[i] = { ind: ind + 2, s: rest }; out.push(map(ind + 2)); }
      else { i++; out.push(scal(rest)); }
    }
    return out;
  }
  function map(ind) {
    const out = {};
    while (i < L.length && L[i].ind === ind && !isItem(L[i].s)) {
      const m = /^("[^"]*"|'[^']*'|[^:]+?):(?:\s+(.*))?$/.exec(L[i].s);
      i++;
      if (!m) continue;
      const k = scal(m[1]), v = m[2];
      if (v === void 0 || v === "") out[k] = i < L.length && (L[i].ind > ind || (L[i].ind === ind && isItem(L[i].s))) ? block(L[i].ind) : null;
      else if (/^[|>][-+]?$/.test(v)) { const parts = []; while (i < L.length && L[i].ind > ind) parts.push(L[i++].s); out[k] = parts.join("\n"); }
      else out[k] = scal(v);
    }
    return out;
  }
  try { return block(0); } catch { return null; }
}
function ocDshProtocol(api) {
  const v = String(api || "").toLowerCase();
  if (v.includes("anthropic")) return "anthropic-messages";
  if (v.includes("responses")) return "openai-responses";
  return "openai-chat-completions";
}
function ocDshModelMeta(p) {
  const meta = {};
  for (const m of Array.isArray(p?.models) ? p.models : []) {
    const id = String(m?.id || m?.model || "").trim();
    if (!id) continue;
    const e = {};
    if (m.name && m.name !== id) e.name = String(m.name);
    const cw = Number(m.contextWindow ?? p.defaultContextWindow);
    if (cw > 0) e.contextWindow = cw;
    const mt = Number(m.maxTokens ?? p.defaultMaxTokens);
    if (mt > 0) e.maxTokens = mt;
    if (Array.isArray(m.input)) e.image = m.input.includes("image");
    const re = m.reasoningEfforts;
    if (re && typeof re === "object") {
      const keys = Object.entries(re).filter(([k, v]) => k !== "off" && v !== null && v !== false).map(([k]) => k);
      if (keys.length) {
        e.reasoning = true;
        e.efforts = keys;
        // AllDe model-tiers: 和 DSH 一样按「档位 → API 参数值」导入，off 档位 = 关闭思考
        e.tiers = Object.entries(re).filter(([, v]) => v !== false && v !== void 0).map(([k, v]) => ({ label: k, value: k === "off" || v === null ? "" : String(v === true ? k : v) }));
        if (typeof m.defaultReasoningEffort === "string" && e.tiers.some((t) => t.label === m.defaultReasoningEffort)) e.defaultTier = m.defaultReasoningEffort;
      }
    }
    meta[id] = e;
  }
  return meta;
}
function ocDetectDsh(found) {
  const root = ocPath.join(ocOs.homedir(), ".dsh");
  if (!ocFs.existsSync(root)) return;
  const refs = ocYaml(ocReadText(ocPath.join(root, ".credentials.yaml")))?.refs || {};
  let profiles = [];
  try { profiles = ocFs.readdirSync(ocPath.join(root, "profiles")).filter((d) => !/backup|test/i.test(d)); } catch {}
  profiles.sort((a, b) => (a === "desktop" ? -1 : b === "desktop" ? 1 : a.localeCompare(b)));
  const seen = new Set();
  for (const prof of profiles) {
    const doc = ocYaml(ocReadText(ocPath.join(root, "profiles", prof, "cordis.patch.yml")));
    for (const item of Array.isArray(doc) ? doc : [doc]) {
      const providers = item?.config?.providers;
      if (!providers || typeof providers !== "object") continue;
      for (const [pid, p] of Object.entries(providers)) {
        const base = p?.baseURL || p?.baseUrl || p?.base_url;
        if (!base || seen.has(pid)) continue;
        seen.add(pid);
        const auth = String(p?.headers?.Authorization || p?.headers?.authorization || "").replace(/^Bearer\s+/i, "");
        const apiKey = (p.apiKeyEnv && (refs[p.apiKeyEnv] || process.env[p.apiKeyEnv])) || p.apiKey || auth || "";
        found.push({ source: "DeepSeek Harness", app: "dsh", name: "DSH · " + (p.displayName || pid), baseUrl: ocFixBase(base), models: ocModelsOf(p), protocol: ocDshProtocol(p.api), modelMeta: ocDshModelMeta(p), apiKey: String(apiKey), note: prof === "desktop" ? "" : "配置 " + prof });
      }
    }
  }
}
function ocDetectLocalServers(found) {
  const home = ocOs.homedir(), appData = process.env.APPDATA || ocPath.join(home, "AppData", "Roaming");
  const local = [
    ["lmstudio", [ocPath.join(home, ".lmstudio"), ocPath.join(home, ".cache", "lm-studio")], "http://127.0.0.1:1234/v1"],
    ["ollama", [ocPath.join(home, ".ollama")], "http://127.0.0.1:11434/v1"],
    ["jan", [ocPath.join(appData, "Jan"), ocPath.join(home, "jan")], "http://127.0.0.1:1337/v1"]
  ];
  for (const [app, dirs, base] of local) if (dirs.some((d) => ocFs.existsSync(d))) found.push({ source: OC_APPS[app][0], app, name: OC_APPS[app][0] + " · 本地服务", baseUrl: base, models: [], apiKey: "", local: true, note: "本地服务，需软件运行中" });
  const aider = ocYaml(ocReadText(ocPath.join(home, ".aider.conf.yml"))) || {};
  if (aider["openai-api-base"]) found.push({ source: "Aider", app: "aider", name: "Aider · " + aider["openai-api-base"].replace(/^https?:\/\//, ""), baseUrl: ocFixBase(aider["openai-api-base"]), models: [aider.model].filter(Boolean), apiKey: aider["openai-api-key"] || "", note: "" });
}
// AllDe: 更多常用软件的配置来源（只读）
function ocStripJsonc(t) {
  let out = "", i = 0, q = null;
  t = String(t || "");
  while (i < t.length) {
    const c = t[i], n = t[i + 1];
    if (q) { out += c; if (c === "\\") { out += n || ""; i += 2; continue; } if (c === q) q = null; i++; continue; }
    if (c === '"') { q = c; out += c; i++; continue; }
    if (c === "/" && n === "/") { while (i < t.length && t[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { i = t.indexOf("*/", i + 2); i = i < 0 ? t.length : i + 2; continue; }
    out += c; i++;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}
function ocReadAny(file, fmt) {
  const t = ocReadText(file);
  if (!t) return null;
  try {
    if (fmt === "yaml") return ocYaml(t);
    return JSON.parse(ocStripJsonc(t.replace(/^\uFEFF/, "")));
  } catch { return null; }
}
function ocModels2(o) {
  const out = new Set(ocModelsOf(o));
  for (const arr of [o.available_models, o.models, o.custom_models]) if (Array.isArray(arr)) for (const m of arr) { const v = typeof m === "string" ? m : m?.name || m?.id || m?.model || m?.model_id; if (typeof v === "string" && v) out.add(v); }
  if (o.models && typeof o.models === "object" && !Array.isArray(o.models)) for (const k of Object.keys(o.models)) out.add(k);
  for (const v of [o.model, o.llm_model, o.defaultModel, o.default_model]) if (typeof v === "string" && v) out.add(v);
  return [...out].slice(0, 300);
}
function ocWalk2(obj, cb, key = "", depth = 0) {
  if (!obj || typeof obj !== "object" || depth > 9) return;
  if (!Array.isArray(obj)) {
    const base = obj.baseUrl || obj.baseURL || obj.base_url || obj.apiBase || obj.api_base || obj.apiHost || obj.api_host || obj.api_url || obj.apiUrl || obj.requestPath || obj["base-url"] || obj.openAiBaseUrl || obj.llm_base_url || obj.endpoint;
    const apiKey = obj.apiKey ?? obj.api_key ?? obj.apikey ?? obj["api-key"] ?? obj.openAiApiKey ?? obj.llm_api_key ?? obj.token;
    if (typeof base === "string" && /^https?:\/\//i.test(base) && (typeof apiKey === "string" || obj.models || obj.available_models || obj.model)) cb(obj, base, typeof apiKey === "string" ? apiKey : "", key);
  }
  for (const [k, v] of Object.entries(obj)) if (v && typeof v === "object") ocWalk2(v, cb, Array.isArray(obj) ? key : k, depth + 1);
}
function ocDetectCommon(found) {
  const home = ocOs.homedir(), ad = process.env.APPDATA || ocPath.join(home, "AppData", "Roaming"), la = process.env.LOCALAPPDATA || ocPath.join(home, "AppData", "Local"), cfg = ocPath.join(home, ".config");
  const J = ocPath.join;
  const sources = [
    ["openclaw", "json", [J(home, ".openclaw", "openclaw.json"), J(home, ".clawdbot", "clawdbot.json"), J(home, ".moltbot", "moltbot.json")]],
    ["deepchat", "json", [J(ad, "DeepChat", "app-settings.json"), J(ad, "deepchat", "app-settings.json")]],
    ["witsy", "json", [J(ad, "Witsy", "settings.json")]],
    ["factory", "json", [J(home, ".factory", "config.json"), J(home, ".factory", "settings.json")]],
    ["grok", "json", [J(home, ".grok", "user-settings.json"), J(home, ".grok", "settings.json")]],
    ["openhands", "json", [J(home, ".openhands", "settings.json")]],
    ["kilocli", "json", [J(home, ".kilocode", "cli", "config.json")]],
    ["pot", "json", [J(ad, "com.pot-app.desktop", "config.json")]],
    ["zed", "json", [J(ad, "Zed", "settings.json"), J(cfg, "zed", "settings.json")]],
    ["aichat", "yaml", [J(ad, "aichat", "config.yaml"), J(cfg, "aichat", "config.yaml")]],
    ["mods", "yaml", [J(ad, "mods", "mods.yml"), J(la, "mods", "mods.yml"), J(cfg, "mods", "mods.yml")]],
    ["openinterpreter", "yaml", [J(ad, "open-interpreter", "profiles", "default.yaml"), J(cfg, "open-interpreter", "profiles", "default.yaml")]]
  ];
  for (const [app, fmt, files] of sources) for (const f of files) {
    ocWalk2(ocReadAny(f, fmt), (o, base, apiKey, key) => {
      if (/anthropic\.com/.test(base)) return;
      const label = o.name || o.title || o.displayName || o.provider || o.id || key || base.replace(/^https?:\/\//, "");
      found.push({ source: OC_APPS[app][0], app, name: OC_APPS[app][0] + " · " + label, baseUrl: ocFixBase(base), models: ocModels2(o), apiKey, note: apiKey ? "" : app === "zed" ? "密钥在系统凭据里，导入后需补填" : "" });
    });
  }
  // Goose
  for (const dir of [J(ad, "Block", "goose", "config"), J(cfg, "goose")]) {
    const c = ocReadAny(J(dir, "config.yaml"), "yaml"), s = ocReadAny(J(dir, "secrets.yaml"), "yaml") || {};
    if (!c) continue;
    const host = c.OPENAI_HOST || (c.GOOSE_PROVIDER === "openai" ? "https://api.openai.com" : "");
    if (host) found.push({ source: "Goose", app: "goose", name: "Goose · " + host.replace(/^https?:\/\//, ""), baseUrl: ocFixBase(host + (/\/v\d/.test(host) ? "" : "/v1")), models: [c.GOOSE_MODEL].filter(Boolean), apiKey: s.OPENAI_API_KEY || process.env.OPENAI_API_KEY || "", note: "" });
  }
  // llm (simonw)
  for (const dir of [J(ad, "io.datasette.llm"), J(home, "Library", "Application Support", "io.datasette.llm")]) {
    const list = ocReadAny(J(dir, "extra-openai-models.yaml"), "yaml"), keys = ocReadJson(J(dir, "keys.json")) || {};
    if (!Array.isArray(list)) continue;
    const by = {};
    for (const m of list) if (m?.api_base) (by[m.api_base] = by[m.api_base] || { models: [], key: keys[m.api_key_name] || "" }).models.push(m.model_name || m.model_id);
    for (const [base, v] of Object.entries(by)) found.push({ source: "llm (CLI)", app: "llmcli", name: "llm · " + base.replace(/^https?:\/\//, ""), baseUrl: ocFixBase(base), models: v.models.filter(Boolean), apiKey: v.key, note: "" });
  }
  // shell-gpt
  const sg = ocParseEnvFile(J(cfg, "shell_gpt", ".sgptrc"));
  if (sg.API_BASE_URL && sg.API_BASE_URL !== "default") found.push({ source: "Shell GPT", app: "sgpt", name: "Shell GPT · " + sg.API_BASE_URL.replace(/^https?:\/\//, ""), baseUrl: ocFixBase(sg.API_BASE_URL), models: [sg.DEFAULT_MODEL].filter(Boolean), apiKey: sg.OPENAI_API_KEY || "", note: "" });
  // AnythingLLM
  const an = ocParseEnvFile(J(ad, "anythingllm-desktop", "storage", ".env"));
  if (an.GENERIC_OPEN_AI_BASE_PATH) found.push({ source: "AnythingLLM", app: "anythingllm", name: "AnythingLLM · " + an.GENERIC_OPEN_AI_BASE_PATH.replace(/^https?:\/\//, ""), baseUrl: ocFixBase(an.GENERIC_OPEN_AI_BASE_PATH), models: [an.GENERIC_OPEN_AI_MODEL_PREF].filter(Boolean), apiKey: an.GENERIC_OPEN_AI_API_KEY || "", note: "" });
  if (an.OPEN_AI_KEY) found.push({ source: "AnythingLLM", app: "anythingllm", name: "AnythingLLM · OpenAI", baseUrl: "https://api.openai.com/v1", models: [an.OPEN_MODEL_PREF].filter(Boolean), apiKey: an.OPEN_AI_KEY, note: "" });
  if (an.DEEPSEEK_API_KEY) found.push({ source: "AnythingLLM", app: "anythingllm", name: "AnythingLLM · DeepSeek", baseUrl: "https://api.deepseek.com/v1", models: [an.DEEPSEEK_MODEL_PREF].filter(Boolean), apiKey: an.DEEPSEEK_API_KEY, note: "" });
  // GPT4All 本地服务
  if (ocFs.existsSync(J(la, "nomic.ai")) || ocFs.existsSync(J(ad, "nomic.ai"))) found.push({ source: "GPT4All", app: "gpt4all", name: "GPT4All · 本地服务", baseUrl: "http://127.0.0.1:4891/v1", models: [], apiKey: "", local: true, note: "本地服务，需开启 API Server" });
}
function ocDetectMore() {
  const home = ocOs.homedir();
  const appData = process.env.APPDATA || ocPath.join(home, "AppData", "Roaming");
  const localData = process.env.LOCALAPPDATA || ocPath.join(home, "AppData", "Local");
  const found = [];
  try { ocDetectArena(found); } catch {}
  try { ocDetectCherry(found); } catch {}
  try { ocDetectDsh(found); } catch {}
  try { ocDetectLocalServers(found); } catch {}
  try { ocDetectCommon(found); } catch {}
  const jsonSources = [
    ["chatbox", [ocPath.join(appData, "xyz.chatboxapp.app", "config.json"), ocPath.join(appData, "xyz.chatboxapp.ce", "config.json"), ocPath.join(appData, "chatbox", "config.json")]],
    ["qwen", [ocPath.join(home, ".qwen", "settings.json")]],
    ["iflow", [ocPath.join(home, ".iflow", "settings.json")]],
    ["kimi", [ocPath.join(home, ".kimi", "config.json"), ocPath.join(home, ".kimi", "agent-gw.json")]],
    ["gemini", [ocPath.join(home, ".gemini", "settings.json")]],
    ["continue", [ocPath.join(home, ".continue", "config.json")]],
    ["crush", [ocPath.join(home, ".config", "crush", "crush.json"), ocPath.join(localData, "crush", "crush.json")]],
    ["codebuddy", [ocPath.join(home, ".codebuddy", "models.json"), ocPath.join(home, ".codebuddy", "settings.json")]]
  ];
  for (const [app, files] of jsonSources) for (const f of files) {
    ocWalkJson(ocReadJson(f), (o, base, apiKey, key) => {
      if (/anthropic\.com/.test(base)) return;
      found.push({ source: OC_APPS[app][0], app, name: OC_APPS[app][0] + " · " + (o.name || o.title || o.provider || o.id || key || base.replace(/^https?:\/\//, "")), baseUrl: ocFixBase(base), models: ocModelsOf(o), apiKey: apiKey || "", note: "" });
    });
  }
  const qenv = ocParseEnvFile(ocPath.join(home, ".qwen", ".env"));
  if (qenv.OPENAI_BASE_URL) found.push({ source: "Qwen Code", app: "qwen", name: "Qwen Code · " + qenv.OPENAI_BASE_URL.replace(/^https?:\/\//, ""), baseUrl: ocFixBase(qenv.OPENAI_BASE_URL), models: [qenv.OPENAI_MODEL].filter(Boolean), apiKey: qenv.OPENAI_API_KEY || "", note: "" });
  const env = { ...ocParseEnvFile(ocPath.join(home, ".gemini", ".env")), ...ocParseEnvFile(ocPath.join(home, ".env")), ...process.env };
  for (const [app, keys, base] of OC_ENV_PROVIDERS) {
    const k = keys.find((n) => env[n]);
    if (!k) continue;
    const baseUrl = base || ocFixBase(env.OPENAI_BASE_URL || "https://api.openai.com/v1");
    found.push({ source: OC_APPS[app][0], app, name: OC_APPS[app][0], baseUrl, models: [], apiKey: env[k], note: "来自环境变量 " + k });
  }
  return found;
}
function ocDetectAll() {
  const all = [...ocDetectImports(), ...ocDetectMore()];
  for (const f of all) { f.app ||= OC_SOURCE_APP[f.source] || "other"; f.appName = OC_APPS[f.app]?.[0] || f.source; }
  return all;
}
async function ocMarkDuplicates(context, items) {
  // AllDe: 只把已导入过的配置（同名同地址）标为「已导入」；不同软件的相同地址不再标「已存在」
  const list = ocLoadProviders(context);
  for (const f of items) {
    if (f.unreadable) continue;
    const base = ocNormalizeBaseUrl(f.baseUrl);
    if (list.some((p) => p.name === f.name && p.baseUrl === base)) f.done = true;
  }
}

async function ocImportProviders(context) {
  const detected = ocDetectImports();
  const found = detected.filter((f) => !f.unreadable);
  if (detected.some((f) => f.unreadable)) void vscode10.window.showWarningMessage("检测到 CC-Switch 数据库，但当前环境无法读取 SQLite（缺少 node:sqlite 与 Python）。");
  if (!found.length) {
    await vscode10.window.showInformationMessage("未在本机找到 Codex、Claude Code、AllDe CLI 或 CC-Switch 的提供商配置。");
    return 0;
  }
  const existing = ocLoadProviders(context);
  const picks = await vscode10.window.showQuickPick(found.map((f) => {
    const dup = existing.some((p) => p.baseUrl === ocNormalizeBaseUrl(f.baseUrl));
    return { label: f.name, description: f.baseUrl, detail: [f.source, f.apiKey ? "含密钥" : "无密钥", f.models.length ? f.models.join(", ") : "模型待获取", dup ? "已存在同地址，将新增一条" : "", f.note || ""].filter(Boolean).join(" · "), picked: !dup, item: f };
  }), { title: "从其他软件导入提供商", canPickMany: true, ignoreFocusOut: true });
  if (!picks?.length) return 0;
  for (const { item } of picks) {
    let models = item.models;
    const info = await ocFetchModelsInfo(item.baseUrl, item.apiKey);
    if (info.models.length) models = [...new Set([...models, ...info.models])];
    const merged = ocMergeCapsIntoMeta(item.modelMeta || {}, models, info.caps || {}, item.protocol); // AllDe caps-generic
    await ocUpsertProvider(context, { name: item.name, baseUrl: item.baseUrl, models, protocol: item.protocol, modelMeta: merged.meta, source: item.source }, item.apiKey);
  }
  await vscode10.window.showInformationMessage(`已导入 ${picks.length} 个提供商。`);
  return picks.length;
}
var ocProvidersPanel;
function ocNonce() {
  return Array.from({ length: 24 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 62)]).join("");
}
// AllDe: 模型分组（globalState allde.modelGroups.v1）。预设厂商与模型名只是可选的显示名，也可以自己填写
var OC_MODEL_GROUPS_STATE_KEY = "allde.modelGroups.v1";
var OC_GROUP_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];
var OC_MODEL_PRESETS = {"openai": ["gpt-6.1-terra-pro", "gpt-6.1-terra", "gpt-6.1-sol-pro", "gpt-6.1-sol", "gpt-6-luna-pro", "gpt-6-luna", "gpt-6-sol-pro", "gpt-6-sol", "gpt-6-astra", "gpt-6-astra-pro"], "anthropic": ["claude-fable-5.2", "claude-haiku-5.5", "claude-sonnet-5.5", "claude-opus-5.5", "claude-fable-5.1", "claude-opus-5", "claude-sonnet-5", "claude-fable-5", "claude-opus-4.8", "claude-opus-4.7"], "google": ["gemini-4-carbon", "gemini-omni-1.2-flash", "gemini-omni-1.1-flash", "gemini-4-argon", "gemini-nano-banana-2.1", "gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.5-flash"], "deepseek": ["deepseek-v4.1-flash-1017", "deepseek-v4.1-flash", "deepseek-v4-flash-vision-exp", "deepseek-v4-pro-0813", "deepseek-v4-flash-0731", "deepseek-v4-pro", "deepseek-v4-flash", "deepseek-v3.2", "deepseek-v3.2-exp", "deepseek-v3.1-terminus"], "qwen": ["qwen3.8-max-prime", "qwen3.8-omni-flash", "qwen3.8-max-0902", "qwen3.8-flash", "qwen3.8-27b", "qwen3.8-2.4t-a95b", "qwen3.7-flash", "qwen3.7-plus", "qwen3.7-max", "qwen3.5-plus-20260420"], "moonshotai": ["kimi-k3.1-pro", "kimi-k3", "kimi-k2.7-code", "kimi-k2.6", "kimi-k2.5", "kimi-k2-thinking", "kimi-k2-0905", "kimi-k2"], "z-ai": ["glm-5.3-flashx-legal", "glm-5.3-prime", "glm-5.3-flashx", "glm-5.3-flash", "glm-5.3", "glm-5.2", "glm-5.1", "glm-5v-turbo", "glm-5-turbo", "glm-5"], "x-ai": ["grok-4.7", "grok-4.6", "grok-4.5", "grok-build-0.1", "grok-4.3", "grok-4.20-multi-agent", "grok-4.20"], "minimax": ["minimax-m3.1-flash", "minimax-m3", "minimax-m2.7", "minimax-m2.5"], "mistralai": ["mistral-large-4-0", "mistral-medium-3-5", "mistral-small-2603", "devstral-2512", "ministral-14b-2512", "ministral-8b-2512", "ministral-3b-2512", "mistral-large-2512", "voxtral-small-24b-2507", "mistral-medium-3.1"], "meta-llama": ["llama-4-maverick", "llama-4-scout", "llama-3.3-70b-instruct", "llama-3.2-1b-instruct", "llama-3.2-3b-instruct", "llama-3.1-70b-instruct", "llama-3.1-8b-instruct"]}; // AllDe 内置预设组名（2026-11 取自 OpenRouter 模型目录）
function ocLoadModelGroupsUi(context) {
  const list = context.globalState.get(OC_MODEL_GROUPS_STATE_KEY, []);
  return (Array.isArray(list) ? list : []).filter((g) => g && typeof g.id === "string" && Array.isArray(g.members));
}
function ocCleanModelGroup(raw) {
  const g = raw && typeof raw === "object" ? raw : {};
  const id = String(g.id || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  if (!id) throw new Error("分组缺少 id");
  // model-group-v2：分组参数（上下文 / 输出 / 图片）、成员单独设置（overrides）、强度与额外配置的分组选项；旧分组没有这些字段，照常可用
  const num = (v, lo, hi) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= lo && n <= hi ? n : void 0;
  };
  const level = (v) => {
    const s = String(v ?? "").trim().toLowerCase();
    return s && /^[a-z0-9._:+-]{1,64}$/.test(s) ? s : "";
  };
  const params = (p) => {
    const src = p && typeof p === "object" ? p : {};
    const out = {};
    const cw = num(src.contextWindow, 1024, 1e7);
    if (cw) out.contextWindow = cw;
    const mt = num(src.maxTokens, 1, Number.MAX_SAFE_INTEGER);
    if (mt) out.maxTokens = mt;
    if (src.image === true || src.image === false) out.image = src.image;
    return out;
  };
  const labels = (list, max) => [...new Set((Array.isArray(list) ? list : []).map((x) => String(x ?? "").trim().slice(0, 40)).filter(Boolean))].slice(0, max);
  const seen = new Set();
  // model-group-ui2（fmt 2）：成员自己的推理等级（reasoning + tiers）与额外配置（useExtras + extraOptions），和单个模型的设置同一格式；
  // 旧分组（没有 fmt）原样保留 effort / noPin / overrides.efforts / overrides.extras，由界面与运行时按同一规则换算
  const v2 = g.fmt === 2;
  const tiers = (list) => {
    const out2 = [];
    const seenT = new Set();
    for (const t of Array.isArray(list) ? list : []) {
      const label = String(t?.label ?? "").trim().slice(0, 40);
      const value = String(t?.value ?? "").trim();
      if (!label || seenT.has(label) || !/^[A-Za-z0-9._:+-]{0,64}$/.test(value)) continue;
      seenT.add(label);
      out2.push({ label, value: value.toLowerCase() === "off" ? "" : value });
      if (out2.length >= 16) break;
    }
    return out2;
  };
  const extraOptions = (list) => {
    const out2 = [];
    const seenX = new Set();
    for (const o of Array.isArray(list) ? list : []) {
      const label = String(o?.label ?? "").trim().slice(0, 40);
      let body = o?.body;
      if (typeof body === "string") { try { body = body.trim() ? JSON.parse(body) : {}; } catch { body = void 0; } }
      if (!label || seenX.has(label) || !body || typeof body !== "object" || Array.isArray(body) || JSON.stringify(body).length > 8192) continue;
      seenX.add(label);
      out2.push({ label, body });
      if (out2.length >= 8) break;
    }
    return out2;
  };
  const members = (Array.isArray(g.members) ? g.members : []).map((m) => {
    const out = { providerId: String(m?.providerId || ""), model: String(m?.model || "").trim() };
    const ov = params(m?.overrides);
    if (v2) {
      if (typeof m?.overrides?.reasoning === "boolean") {
        ov.reasoning = m.overrides.reasoning;
        ov.tiers = tiers(m.overrides.tiers);
      }
      if (typeof m?.overrides?.useExtras === "boolean") {
        ov.useExtras = m.overrides.useExtras;
        ov.extraOptions = extraOptions(m.overrides.extraOptions);
      }
    } else {
      if (OC_GROUP_EFFORTS.includes(m?.effort)) out.effort = m.effort;
      else if (m?.noPin === true) out.noPin = true;
      if (Array.isArray(m?.overrides?.efforts)) ov.efforts = [...new Set(m.overrides.efforts.map(level).filter(Boolean))].slice(0, 16);
      if (Array.isArray(m?.overrides?.extras)) ov.extras = labels(m.overrides.extras, 8);
    }
    if (Object.keys(ov).length) out.overrides = ov;
    return out;
  }).filter((m) => m.providerId && m.model && !seen.has(m.providerId + "|" + m.model) && seen.add(m.providerId + "|" + m.model)).slice(0, 50);
  const out = { id, name: String(g.name || "").trim().slice(0, 60) || "模型分组", alias: String(g.alias || "").trim().slice(0, 80), vendor: String(g.vendor || "").trim().slice(0, 40), members };
  if (v2) out.fmt = 2;
  const p = params(g.params);
  if (Object.keys(p).length) out.params = p;
  const noEffortAs = String(g.noEffortAs ?? "").trim().toLowerCase();
  if (noEffortAs === "any" || (level(noEffortAs) && noEffortAs !== "off")) out.noEffortAs = noEffortAs;
  const extrasOn = labels(g.extrasOn, 8);
  if (extrasOn.length) out.extrasOn = extrasOn;
  return out;
}
async function ocPanelState(context, opts = {}) {
  const list = ocLoadProviders(context);
  const current = await getAllDeModelConfig(context);
  const activeId = context.globalState.get("allde.providers.active");
  const arenaOv = opts.fast ? null : await Promise.race([fetchArenaOverview(false).catch(() => null), new Promise((r) => setTimeout(() => r(null), 350))]);
  const providers = [];
  for (const p of list) {
    const key = await context.secrets.get(providerSecretKey(p.id)) || "";
    const insight = getCachedProviderInsight(p, key, arenaOv);
    providers.push({ ...p, hasKey: !!key, active: p.id === activeId, insight });
  }
  const now = Date.now();
  const health = {};
  for (const [key, value] of globalThis.__alldeModelGroupHealth ?? []) if (value?.until > now) health[key] = { until: value.until, kind: value.kind || "", reason: String(value.reason || "").slice(0, 200) };
  return { providers, activeModel: current.model, activeBaseUrl: current.baseUrl, groups: ocLoadModelGroupsUi(context), presets: OC_MODEL_PRESETS, quickPresets: OC_QUICK_PROVIDER_PRESETS, arenaOverview: sanitizeArenaOverviewForUi(arenaOv), health };
}

async function ocRefreshAllQuotas(context, opts = {}) {
  const list = ocLoadProviders(context);
  const arenaOv = await fetchArenaOverview(!!opts.force).catch(() => null);
  await Promise.all(list.map(async (p) => {
    const key = await context.secrets.get(providerSecretKey(p.id)) || "";
    await fetchProviderQuota(p, key, { force: !!opts.force, probeRelay: !!opts.probeRelay, arenaOverview: arenaOv }).catch(() => null);
  }));
  return arenaOv;
}

async function getAllDeProvidersInsightsSummary(context, force = false) {
  const arenaOv = await ocRefreshAllQuotas(context, { force: !!force, probeRelay: !!force });
  const list = ocLoadProviders(context);
  const providers = [];
  for (const p of list) {
    const key = await context.secrets.get(providerSecretKey(p.id)) || "";
    const ins = getCachedProviderInsight(p, key, arenaOv);
    providers.push({
      id: p.id,
      name: p.name,
      baseUrl: p.baseUrl,
      modelCount: Array.isArray(p.models) ? p.models.length : 0,
      recognition: ins.recognition,
      quota: ins.quota,
      todayRequests: ins.usage?.todayRequests || 0,
      todayTokens: ins.usage?.todayTokens || 0,
      totalRequests: ins.usage?.totalRequests || 0,
      totalTokens: ins.usage?.totalTokens || 0,
      rateLimits: ins.usage?.rateLimits || null
    });
  }
  return {
    arena: sanitizeArenaOverviewForUi(arenaOv),
    quickPresets: OC_QUICK_PROVIDER_PRESETS,
    providers
  };
}

// hark-quota-chip-20261214: 对话输入框右下角额度指示——按所选模型的运行配置找到提供商（提供商管理里的 managed-<id>，否则默认/内置配置），
// 走与提供商面板相同的 fetchProviderQuota（60 秒 QUOTA_CACHE），再用 buildQuotaChipView 压成精简视图；没有额度信息返回 null。
async function getAllDeModelQuotaChip(context, runtime, opts = {}) {
  if (!runtime || typeof runtime !== "object") return null;
  const meta = { model: String(runtime.model || ""), providerKey: runtime.providerKey, requestId: opts.requestId || "", sessionResource: opts.sessionResource || "" };
  try {
    const local = localArenaInsight(runtime, !!opts.force);
    const q = local?.quota;
    if (q && (q.scopedPool?.members || q.accountSets?.[q.arenaBaseKind])) {
      return buildQuotaChipView(local, { ...meta, providerName: runtime.providerName || "" });
    }
  } catch { /* 加密号池首次加载等场景走完整概览 */ }
  const baseUrl = String(runtime.baseUrl || "").trim() || (runtime.codex ? "https://chatgpt.com/backend-api/codex" : "");
  if (!baseUrl) return null;
  const pk = String(runtime.providerKey || "");
  let provider = null;
  let key = "";
  if (pk.startsWith("managed-")) {
    provider = ocLoadProviders(context).find((p) => "managed-" + String(p.id).replace(/[^A-Za-z0-9_-]/g, "-") === pk) || null;
    if (provider) key = await context.secrets.get(providerSecretKey(provider.id)) || "";
  }
  if (!provider) {
    provider = { id: pk || baseUrl, name: String(runtime.providerName || (runtime.codex ? "Codex" : "")), baseUrl, models: runtime.model ? [String(runtime.model)] : [] };
    key = String(runtime.apiKey || "");
  }
  const arenaOv = await fetchArenaOverview(!!opts.force).catch(() => null);
  await Promise.race([
    fetchProviderQuota(provider, key, { force: !!opts.force, probeRelay: !!opts.force, arenaOverview: arenaOv || void 0 }).catch(() => null),
    new Promise((resolve) => setTimeout(resolve, 9e3))
  ]);
  const insight = getCachedProviderInsight(provider, key, arenaOv);
  return buildQuotaChipView(insight, { ...meta, providerName: provider.name || "" });
}

// hark-turn-cost-20261214: 对话 token 后面「实际消耗」用的额度读数。提供商解析与 getAllDeModelQuotaChip 相同；
// force 时绕过 60 秒余额缓存重新查询，但同一账号 10 秒内只强制查一次（多个对话同时开始 / 结束时不连续打提供商接口）。
// 返回 { accountKey, providerName, metrics }：accountKey 是地址 + 密钥的不可逆短指纹，只用来判断两轮是不是同一账号，不含密钥。
const ocCostForceAt = new Map();
function ocCostAccountKey(baseUrl, key) {
  let h = 0x811c9dc5;
  const s = `${String(baseUrl || "").trim().replace(/\/+$/, "").toLowerCase()}|${String(key || "")}`;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
async function getAllDeModelCostProbe(context, runtime, opts = {}) {
  if (!runtime || typeof runtime !== "object") return null;
  const baseUrl = String(runtime.baseUrl || "").trim() || (runtime.codex ? "https://chatgpt.com/backend-api/codex" : "");
  if (!baseUrl) return null;
  const pk = String(runtime.providerKey || "");
  if (pk === "oc-duty") return null;
  let provider = null;
  let key = "";
  if (pk.startsWith("managed-")) {
    provider = ocLoadProviders(context).find((p) => "managed-" + String(p.id).replace(/[^A-Za-z0-9_-]/g, "-") === pk) || null;
    if (provider) key = await context.secrets.get(providerSecretKey(provider.id)) || "";
  }
  if (!provider) {
    provider = { id: pk || baseUrl, name: String(runtime.providerName || (runtime.codex ? "Codex" : "")), baseUrl, models: runtime.model ? [String(runtime.model)] : [] };
    key = String(runtime.apiKey || "");
  }
  const accountKey = ocCostAccountKey(provider.baseUrl || baseUrl, key);
  const arena = recognizeProvider({ ...provider, apiKey: key }).isArena;
  const meta = { providerName: provider.name || "", model: String(runtime.model || ""), providerKey: runtime.providerKey, requestId: opts.requestId || "", sessionResource: opts.sessionResource || "", startedAt: opts.startedAt || 0 };
  // 短回复可能在月报统计或账号解密完成前就已扣费。先保存能直接读取的本机基线（不占用远端节流配额）；
  // 结束仍需读取网关回执，不能把预选号当作本轮实际服务的实例。
  if (arena && opts.force && !opts.final) {
    try {
      const local = localArenaInsight({ ...runtime, apiKey: key, providerName: meta.providerName, allowUnrouted: true }, true);
      if (local) {
        const view = buildCostMetrics(local, meta);
        if (view.metrics?.length || view.arenaTurn) return { ...view, accountKey, providerName: view.providerName || meta.providerName, at: Date.now() };
      }
    } catch { /* 本地快照不可用时走完整查询 */ }
  }
  let force = !!opts.force;
  if (force && !arena) {
    const last = ocCostForceAt.get(accountKey) || 0;
    if (Date.now() - last < (opts.final ? 2500 : 10e3)) force = false;
    else ocCostForceAt.set(accountKey, Date.now());
    if (ocCostForceAt.size > 100) ocCostForceAt.delete(ocCostForceAt.keys().next().value);
  } else if (force && arena) {
    const last = ocCostForceAt.get(accountKey) || 0;
    if (!opts.final && Date.now() - last < 8e3) force = false;
    else ocCostForceAt.set(accountKey, Date.now());
    if (ocCostForceAt.size > 100) ocCostForceAt.delete(ocCostForceAt.keys().next().value);
  }
  if (arena && (force || opts.final)) { try { await refreshArenaAgQuotaNow(8e3); } catch {} }
  try { await ocPollArenaPoolsForCostAsync(); } catch {}
  const arenaOv = await fetchArenaOverview(arena && (force || !!opts.final)).catch(() => null);
  await Promise.race([
    fetchProviderQuota(provider, key, { force: force || (arena && !!opts.final), arenaOverview: arenaOv || void 0 }).catch(() => null),
    new Promise((resolve) => setTimeout(resolve, 9e3))
  ]);
  const insight = getCachedProviderInsight(provider, key, arenaOv);
  const view = buildCostMetrics(insight, meta);
  return { ...view, accountKey, providerName: view.providerName || String(provider.name || ""), at: Date.now() };
}

async function ocArenaQuickConnect(context, target = {}) {
  const found = [];
  await ocDetectArenaAsync(found);
  if (!found.length) throw new Error("未检测到模型助手配置目录（Arena 模型助手、Dia助手等），请先启动一次助手");
  await ocArenaResolveLive(found).catch(() => {});
  let arenaItems = found.filter((f) => f && f.app === "arena" && f.arenaKind && f.arenaKind !== "all" && f.baseUrl && f.apiKey && Array.isArray(f.models) && f.models.length);
  const wantPort = Number(target?.port) || 0;
  const wantBrand = ocArenaBrandKey(target?.brand || "");
  if (wantPort || wantBrand) {
    const picked = arenaItems.filter((f) => (wantPort && (f.arenaPorts || []).includes(wantPort) || wantPort && f.baseUrl === "http://127.0.0.1:" + wantPort + "/v1") && (!wantBrand || ocArenaBrandKey(f.arenaBrand || f.arenaBrandRaw || "") === wantBrand));
    if (picked.length) arenaItems = picked;
    else if (wantBrand) {
      const byBrand = arenaItems.filter((f) => ocArenaBrandKey(f.arenaBrand || f.arenaBrandRaw || "") === wantBrand);
      if (byBrand.length) arenaItems = byBrand;
    }
  }
  const liveOnly = arenaItems.filter((f) => String(f.note || "").startsWith("助手实时模型"));
  if (liveOnly.length) arenaItems = liveOnly;
  if (!arenaItems.length) throw new Error("模型助手暂未返回可用分类模型，请确认助手已启动并启用了 API 服务");
  const list0 = ocLoadProviders(context);
  const keyOf = new Map();
  for (const p of list0) keyOf.set(p.id, (await context.secrets.get(providerSecretKey(p.id))) || "");
  // allde-arena-split-api-20261217: 移除旧合并的「全局 API」条目，改按各分类 API 分开接入
  const syncedBases = new Set(arenaItems.map((f) => ocNormalizeBaseUrl(f.baseUrl)));
  const legacyAll = list0.filter((p) => {
    const k = keyOf.get(p.id) || "";
    const rec = recognizeProvider({ baseUrl: p.baseUrl, name: p.name, source: p.source, apiKey: k, models: p.models });
    const isGlobalKey = detectArenaKeyKind(k) === "all";
    const isGlobalName = /·\s*全局\s*API$/i.test(String(p.name || "").trim());
    return rec.isArena && rec.arenaKind === "all" && (isGlobalKey || isGlobalName) && (!syncedBases.size || syncedBases.has(ocNormalizeBaseUrl(p.baseUrl)));
  });
  let removedLegacyAll = 0;
  if (legacyAll.length) {
    const dropIds = new Set(legacyAll.map((p) => p.id));
    await ocSaveProviders(context, list0.filter((p) => !dropIds.has(p.id)));
    const activeId = context.globalState.get("allde.providers.active");
    if (activeId && dropIds.has(activeId)) await context.globalState.update("allde.providers.active", void 0);
    for (const p of legacyAll) {
      await context.secrets.delete(providerSecretKey(p.id)).catch(() => void 0);
      keyOf.delete(p.id);
    }
    removedLegacyAll = legacyAll.length;
  }
  const skip = new Set(context.globalState.get(OC_ARENA_SKIP_KEY) || []);
  let skipChanged = false;
  const savedList = [];
  let totalModels = 0;
  for (const item of arenaItems) {
    const models = [...new Set(item.models || [])];
    if (!models.length) continue;
    const caps = item.arenaCaps || (await ocFetchModelsInfo(item.baseUrl, item.apiKey).catch(() => ({ caps: {} }))).caps || {};
    const fresh = ocLoadProviders(context);
    const existing = fresh.find((p) => keyOf.get(p.id) === item.apiKey && ocArenaIsArenaProvider(p, item.apiKey))
      || fresh.find((p) => {
        const k = keyOf.get(p.id) || "";
        const rec = recognizeProvider({ baseUrl: p.baseUrl, name: p.name, source: p.source, apiKey: k, models: p.models });
        return rec.isArena && rec.arenaKind === item.arenaKind && (p.name === item.name || ocNormalizeBaseUrl(p.baseUrl) === ocNormalizeBaseUrl(item.baseUrl));
      });
    const proto = existing?.protocol || "openai-chat-completions";
    const merged = ocMergeCapsIntoMeta(existing?.modelMeta || {}, models, caps, proto);
    const saved = await ocUpsertProvider(context, {
      id: existing?.id,
      name: existing?.name || item.name,
      baseUrl: item.baseUrl,
      models,
      protocol: proto,
      modelMeta: merged.meta,
      source: existing?.source || item.source || "Arena 模型助手"
    }, item.apiKey || void 0);
    keyOf.set(saved.id, item.apiKey);
    if (skip.delete(ocArenaKeySig(item.apiKey))) skipChanged = true;
    savedList.push(saved);
    totalModels += models.length;
  }
  if (skipChanged) await context.globalState.update(OC_ARENA_SKIP_KEY, [...skip]);
  if (!savedList.length) throw new Error("模型助手当前没有已启用的分类模型");
  const firstKey = keyOf.get(savedList[0].id) || (await context.secrets.get(providerSecretKey(savedList[0].id)) || "");
  await fetchProviderQuota(savedList[0], firstKey, { force: true }).catch(() => null);
  return { saved: savedList, providers: savedList.length, count: totalModels, removedLegacyAll };
}
// arena-autodetect-20261206-sync: 接入过 Arena 模型助手后，仅同步用户已接入分类的端口/地址与模型能力元数据（不再自动新增模型助手里新出现的 API 分类）
var OC_ARENA_SKIP_KEY = "allde.arena.autosync.skip.v1";
var ocArenaSyncing = false;
function ocArenaKeySig(key) {
  return require("crypto").createHash("sha256").update(String(key || ""), "utf8").digest("hex").slice(0, 32);
}
function ocArenaIsArenaProvider(p, key) {
  if (!p) return false;
  if (p.source === "Arena 模型助手") return true;
  try { return !!recognizeProvider({ baseUrl: p.baseUrl, name: p.name, source: p.source, apiKey: key || "" }).isArena; } catch { return false; }
}
async function ocArenaAutoSync(context) {
  if (ocArenaSyncing) return 0;
  ocArenaSyncing = true;
  let n = 0;
  try {
    const list0 = ocLoadProviders(context);
    const keyOf = new Map();
    for (const p of list0) keyOf.set(p.id, (await context.secrets.get(providerSecretKey(p.id))) || "");
    if (!list0.some((p) => ocArenaIsArenaProvider(p, keyOf.get(p.id)))) return 0;
    const found = [];
    await ocDetectArenaAsync(found);
    if (!found.some((f) => f && f.app === "arena" && f.arenaKind && f.arenaKind !== "all")) return 0;
    await ocArenaResolveLive(found);
    const live = found.filter((f) => f && f.app === "arena" && f.arenaKind && f.arenaKind !== "all" && f.apiKey && String(f.note || "").startsWith("助手实时模型") && Array.isArray(f.models) && f.models.length);
    if (!live.length) return 0;
    for (const f of live) {
      const models = [...new Set(f.models)];
      const fresh = ocLoadProviders(context);
      const hit = fresh.find((p) => keyOf.has(p.id) && keyOf.get(p.id) === f.apiKey && ocArenaIsArenaProvider(p, f.apiKey));
      if (!hit) continue;
      // model-config-fix-20261224: 已接入的分类保留用户选的模型，不再自动补成全部实时模型；未接入的新分类不再自动加入 AllDe
      const hitModels = Array.isArray(hit.models) ? hit.models : [];
      const liveSet = new Set(models);
      const kept = hitModels.filter((m) => liveSet.has(m));
      const targetModels = hitModels.length ? (kept.length ? kept : hitModels) : models;
      const sameModels = JSON.stringify(targetModels) === JSON.stringify(hitModels);
      const merged = f.arenaCaps ? ocMergeCapsIntoMeta(hit.modelMeta || {}, targetModels, f.arenaCaps, hit.protocol || "openai-chat-completions") : { meta: hit.modelMeta, changed: 0 };
      if (sameModels && hit.baseUrl === ocNormalizeBaseUrl(f.baseUrl) && !merged.changed) continue;
      await ocUpsertProvider(context, { id: hit.id, name: hit.name, baseUrl: f.baseUrl, models: targetModels, protocol: hit.protocol, modelMeta: merged.meta, source: hit.source || f.source || "Arena 模型助手" });
      n++;
    }
  } catch {} finally { ocArenaSyncing = false; }
  return n;
}
var OC_IMPORT_JS = "let IMP=[],IMPM={},IMPSEL={},IMPMISS=[],IMPIC={},OPG=new Set(),OPI=new Set();\n// AllDe: 模型搜索——IMPQ 为搜索词；搜索时用独立的折叠集合（FCG/FCI），清空搜索即恢复原展开状态（OPG/OPI 不被改动）\nlet IMPQ=\"\",FCG=new Set(),FCI=new Set(),IMPAF=new Set(),IMPQT=0,IMPCOMP=false;\nfunction ocIc(app){const v=IMPIC[app];if(v&&v[2])return '<img class=\"appic img\" alt=\"\" src=\"'+v[2]+'\">';return '<span class=\"appic ic-'+esc(app||\"other\")+'\">'+esc(v?v[1]:\"?\")+'</span>';}\nfunction ocImpGroups(){const groups={},order=[];IMP.forEach((f,i)=>{if(!groups[f.app]){groups[f.app]={name:f.appName,items:[]};order.push(f.app);}groups[f.app].items.push(i);});return {groups,order};}\nfunction ocImpQ(){return IMPQ.trim().toLowerCase();}\nfunction ocImpMs(i){const M=IMPM[i];return Array.isArray(M)?M:(IMP[i].models||[]);}\nfunction ocImpMatch(i){const q=ocImpQ();const ms=ocImpMs(i);return q?ms.filter(m=>String(m).toLowerCase().includes(q)):ms;}\nfunction ocImpOff(i){return !!(IMP[i].dup||IMP[i].done);}\n// 搜索时导入只取「已选且匹配」的模型\nfunction ocImpPicked(i){const s=IMPSEL[i]||(IMPSEL[i]=new Set(ocImpMs(i)));return ocImpMatch(i).filter(m=>s.has(m));}\nfunction ocImpVisible(){const q=ocImpQ();if(!q)return null;const {groups,order}=ocImpGroups();const out=[];order.forEach(app=>{const rows=groups[app].items.filter(i=>ocImpMatch(i).length);if(rows.length)out.push({app,rows});});return out;}\nfunction ocImpHl(m){const s=String(m),q=ocImpQ();if(!q)return esc(s);const k=s.toLowerCase().indexOf(q);if(k<0)return esc(s);return esc(s.slice(0,k))+'<mark>'+esc(s.slice(k,k+q.length))+'</mark>'+esc(s.slice(k+q.length));}\nfunction ocImpScrollSave(){const L=$(\"impList\");const s={a:[],c:{}};if(!L)return s;for(let el=L.parentElement;el;el=el.parentElement)if(el.scrollTop)s.a.push([el,el.scrollTop]);const se=document.scrollingElement;if(se&&se.scrollTop)s.a.push([se,se.scrollTop]);L.querySelectorAll(\".chips\").forEach(c=>{const k=c.querySelector(\"[data-mc]\");if(k&&c.scrollTop)s.c[k.dataset.mc]=c.scrollTop;});return s;}\nfunction ocImpScrollRestore(s){s.a.forEach(([el,t])=>{el.scrollTop=t;});const L=$(\"impList\");if(L)L.querySelectorAll(\".chips\").forEach(c=>{const k=c.querySelector(\"[data-mc]\");if(k&&s.c[k.dataset.mc])c.scrollTop=s.c[k.dataset.mc];});}\nfunction ocImpRender(){const B=$(\"impBody\");const {groups,order}=ocImpGroups();const q=ocImpQ();\nlet I=$(\"impQ\");const had=!!I&&B.contains(I);const foc=had&&document.activeElement===I,ss=foc?I.selectionStart:0,se=foc?I.selectionEnd:0;\nif(!had){B.innerHTML='<div id=\"impHead\"></div><div class=\"imp-search\"><input id=\"impQ\" type=\"text\" placeholder=\"搜索模型\" autocomplete=\"off\" spellcheck=\"false\"><button class=\"ghost sm\" id=\"impQClear\" title=\"清空搜索\">✕</button></div><div id=\"impList\"></div>';I=$(\"impQ\");I.value=IMPQ;}\nB.querySelector(\".imp-search\").classList.toggle(\"hidden\",!IMP.length);$(\"impQClear\").classList.toggle(\"hidden\",!IMPQ);\nconst vis=ocImpVisible();\nlet left,allTxt;\nif(vis){left=0;vis.forEach(v=>v.rows.forEach(i=>{if(!ocImpOff(i)&&ocImpPicked(i).length)left++;}));allTxt='导入匹配';}\nelse{left=IMP.filter(f=>!f.dup&&!f.done).length;allTxt='全部导入';}\nlet hd='<div class=\"imp-hd\"><div class=\"grow\"><div class=\"name\">从其他软件导入</div><div class=\"muted\">'+(IMP.length?'找到 '+IMP.length+' 个配置，来自 '+order.length+' 个软件。点软件展开配置，点配置展开模型。':'没有找到可导入的配置')+'</div></div><button id=\"impAll\" class=\"primary\"'+(left?'':' disabled')+'>'+allTxt+(left?' ('+left+')':'')+'</button><button id=\"impClose\">关闭</button></div>';\n$(\"impHead\").innerHTML=hd;\nlet h='';\nif(vis){const loading=Object.keys(IMPM).filter(k=>IMPM[k]===\"loading\").length;\nlet n=0;vis.forEach(v=>v.rows.forEach(i=>{n+=ocImpMatch(i).length;}));\nh+='<div class=\"imp-qinfo muted\">'+(n?'匹配 '+n+' 个模型':'没有匹配「'+esc(IMPQ.trim())+'」的模型')+(loading?'（正在获取 '+loading+' 个配置的模型…）':'')+'</div>';\nh+=vis.map(v=>{const app=v.app,g=groups[app],open=!FCG.has(app);const gl=v.rows.filter(i=>!ocImpOff(i)&&ocImpPicked(i).length).length;\nreturn '<div class=\"imp-grp'+(open?' open':'')+'\"><div class=\"imp-gh\" data-g=\"'+esc(app)+'\"><span class=\"chev\"></span>'+ocIc(app)+'<span class=\"name grow\">'+esc(g.name)+'</span><span class=\"muted\">'+v.rows.length+' / '+g.items.length+' 个配置匹配</span><button class=\"sm'+(gl?' primary':'')+'\" data-gi=\"'+esc(app)+'\"'+(gl?'':' disabled')+'>'+(gl?'导入匹配 ('+gl+')':'无可导入')+'</button></div>'+(open?'<div class=\"imp-items\">'+v.rows.map(ocImpRow).join(\"\")+'</div>':'')+'</div>';}).join(\"\");}\nelse h+=order.map(app=>{const g=groups[app],open=OPG.has(app),gl=g.items.filter(i=>!IMP[i].dup&&!IMP[i].done).length;\nreturn '<div class=\"imp-grp'+(open?' open':'')+'\"><div class=\"imp-gh\" data-g=\"'+esc(app)+'\"><span class=\"chev\"></span>'+ocIc(app)+'<span class=\"name grow\">'+esc(g.name)+'</span><span class=\"muted\">'+g.items.length+' 个配置</span><button class=\"sm'+(gl?' primary':'')+'\" data-gi=\"'+esc(app)+'\"'+(gl?'':' disabled')+'>'+(gl?'导入全部 ('+gl+')':'已全部导入')+'</button></div>'+(open?'<div class=\"imp-items\">'+g.items.map(ocImpRow).join(\"\")+'</div>':'')+'</div>';}).join(\"\");\n{const KS=ocImpScrollSave();$(\"impList\").innerHTML=h;ocImpScrollRestore(KS);}\nif(foc){I.focus();try{I.setSelectionRange(ss,se);}catch{}}}\nfunction ocImpVP(ms){const ord=[\"\"];ms.forEach(m=>{const p=pkVar(m);if(!ord.includes(p))ord.push(p);});if(ord.length<2)return ms;const out=[];ord.forEach(p=>{const g=ms.filter(m=>pkVar(m)===p);if(!g.length)return;out.push(...g);});return out;}\nfunction ocImpRow(i){const f=IMP[i],M=IMPM[i],off=!!(f.dup||f.done),q=ocImpQ(),open=q?!FCI.has(i):OPI.has(i);const all=Array.isArray(M)?M:f.models;const ms=q?ocImpMatch(i):all;\nconst st=f.done?'<span class=\"tag ok\">已导入</span>':f.dup?'<span class=\"tag\">'+esc(f.dup)+'</span>':'';\nconst key=f.hasKey||f.local?'':'<span class=\"tag warn\">无密钥</span>';\nconst cnt=all.length?(q?ms.length+' / '+all.length+' 个模型匹配':all.length+' 个模型'):'';\nlet r='<div class=\"imp-row'+(off?' off':'')+(open?' open':'')+'\"><div class=\"imp-main\" data-r=\"'+i+'\"><span class=\"chev\"></span><div class=\"grow\"><div class=\"imp-t\"><span class=\"name\">'+esc(f.name)+'</span>'+st+key+'</div><div class=\"muted\">'+esc(f.baseUrl)+(cnt?' · '+cnt:'')+(f.note?' · '+esc(f.note):'')+'</div></div><button class=\"sm'+(off?'':' primary')+'\" data-ii=\"'+i+'\"'+(off?' disabled':'')+'>导入</button></div>';\nif(open){const sel=IMPSEL[i]||(IMPSEL[i]=new Set(all));const ns=q?ms.filter(m=>sel.has(m)).length:sel.size;r+='<div class=\"imp-models\">';\nr+='<div class=\"row\"><span class=\"muted grow\">'+(M===\"loading\"?'正在获取模型…':ms.length?'已选 '+ns+' / '+ms.length+(q?'（仅匹配项）':''):'没有获取到模型（服务未运行或密钥无效），仍可直接导入')+'</span><button class=\"ghost sm\" data-fm=\"'+i+'\"'+(M===\"loading\"?' disabled':'')+'>获取</button>'+(ms.length?'<button class=\"ghost sm\" data-sa=\"'+i+'\">全选</button><button class=\"ghost sm\" data-sn=\"'+i+'\">全不选</button><button class=\"primary sm\" data-im=\"'+i+'\"'+(ns&&!off?'':' disabled')+'>导入所选</button>':'')+'</div>';\nif(ms.length)r+='<div class=\"chips\">'+ocImpVP(ms).map(m=>typeof m===\"object\"?'<span class=\"muted imp-pgh\" style=\"flex-basis:100%;font-size:11px;margin:4px 0 0\">'+esc(m.h)+'</span>':'<label class=\"chip'+(sel.has(m)?' on':'')+'\"><input type=\"checkbox\" data-mc=\"'+i+'\" value=\"'+esc(m)+'\"'+(sel.has(m)?' checked':'')+'>'+ocImpHl(m)+'</label>').join(\"\")+'</div>';\nr+='</div>';}\nreturn r+'</div>';}\nfunction ocImpFetch(i){IMPM[i]=\"loading\";vs.postMessage({type:\"importModels\",i:+i});}\n// 搜索时对还不知道模型列表的配置各自动获取一次，以便能搜到其模型\nfunction ocImpAutoFetch(){if(!ocImpQ())return;IMP.forEach((f,i)=>{if(IMPAF.has(i)||IMPM[i]!==undefined||(f.models||[]).length||f.dup||f.done)return;IMPAF.add(i);ocImpFetch(i);});}\nfunction ocImpSetQ(v){if(v===IMPQ)return;IMPQ=v;FCG=new Set();FCI=new Set();clearTimeout(IMPQT);IMPQT=setTimeout(ocImpAutoFetch,300);ocImpRender();}\nfunction ocImpShow(d){IMP=d.items;IMPMISS=d.missing||[];IMPIC=d.icons||{};IMPM={};IMPSEL={};OPI=new Set();FCG=new Set();FCI=new Set();IMPAF=new Set();const {order}=ocImpGroups();OPG=new Set(order.length===1?order:[]);ocOnly(\"imports\");ocImpRender();if(ocImpQ())ocImpAutoFetch();}\nfunction ocImpModels(d){IMPM[d.i]=d.models;IMPSEL[d.i]=new Set(d.models);ocImpRender();}\nfunction ocImpDone(d){IMPBUSY=Math.max(0,IMPBUSY-1);(d.done||[]).forEach(i=>{if(IMP[i])IMP[i].done=true;});ocImpRender();}\n$(\"scan\").addEventListener(\"click\",()=>{ocOnly(\"imports\");$(\"impBody\").innerHTML='<div class=\"empty\">正在扫描本机软件…</div>';});\n$(\"impBody\").addEventListener(\"input\",e=>{if(e.target.id!==\"impQ\"||IMPCOMP||e.isComposing)return;ocImpSetQ(e.target.value);});\n$(\"impBody\").addEventListener(\"compositionstart\",e=>{if(e.target.id===\"impQ\")IMPCOMP=true;});\n$(\"impBody\").addEventListener(\"compositionend\",e=>{if(e.target.id!==\"impQ\")return;IMPCOMP=false;ocImpSetQ(e.target.value);});\n$(\"impBody\").addEventListener(\"keydown\",e=>{if(e.target.id===\"impQ\"&&e.key===\"Escape\"&&IMPQ){e.preventDefault();e.stopPropagation();e.target.value=\"\";ocImpSetQ(\"\");}});\n$(\"impBody\").addEventListener(\"click\",e=>{const t=e.target.closest(\"button\");const q=ocImpQ();\nif(t){const d=t.dataset;e.stopPropagation();\nif(t.id===\"impQClear\"){const I=$(\"impQ\");if(I){I.value=\"\";I.focus();}return ocImpSetQ(\"\");}\nif(t.id===\"impClose\")return $(\"imports\").classList.add(\"hidden\");\nif(t.id===\"impAll\"){t.disabled=true;t.textContent=\"导入中…\";if(q){const items=[];(ocImpVisible()||[]).forEach(v=>v.rows.forEach(i=>{const p=ocImpPicked(i);if(!ocImpOff(i)&&p.length)items.push({i,models:p});}));return ocImpBusyPost({type:\"import\",items});}return ocImpBusyPost({type:\"importAll\"});}\nif(d.gi!==undefined){const {groups}=ocImpGroups();let items;if(q){items=groups[d.gi].items.filter(i=>!ocImpOff(i)&&ocImpPicked(i).length).map(i=>({i,models:ocImpPicked(i)}));}else items=groups[d.gi].items.filter(i=>!IMP[i].dup&&!IMP[i].done).map(i=>({i}));t.disabled=true;t.textContent=\"导入中…\";return ocImpBusyPost({type:\"import\",items});}\nif(d.fm!==undefined){ocImpFetch(d.fm);return ocImpRender();}\nif(d.ii!==undefined){const i=+d.ii;if(q){const p=ocImpPicked(i);if(!p.length)return;t.disabled=true;t.textContent=\"导入中…\";return ocImpBusyPost({type:\"import\",items:[{i,models:p}]});}t.disabled=true;t.textContent=\"导入中…\";const s=IMPSEL[d.ii];return ocImpBusyPost({type:\"import\",items:[{i,models:OPI.has(i)&&s&&s.size?[...s]:undefined}]});}\nif(d.sa!==undefined){const M=IMPM[d.sa];if(q){const s=IMPSEL[d.sa]||(IMPSEL[d.sa]=new Set());ocImpMatch(+d.sa).forEach(m=>s.add(m));return ocImpRender();}IMPSEL[d.sa]=new Set(Array.isArray(M)?M:IMP[d.sa].models);return ocImpRender();}\nif(d.sn!==undefined){if(q){const s=IMPSEL[d.sn]||(IMPSEL[d.sn]=new Set(ocImpMs(+d.sn)));ocImpMatch(+d.sn).forEach(m=>s.delete(m));return ocImpRender();}IMPSEL[d.sn]=new Set();return ocImpRender();}\nif(d.im!==undefined){const i=+d.im;const models=q?ocImpPicked(i):[...IMPSEL[d.im]];if(!models.length)return;t.disabled=true;t.textContent=\"导入中…\";return ocImpBusyPost({type:\"import\",items:[{i,models}]});}\nreturn;}\nif(e.target.closest(\"label.chip\")||e.target.closest(\".imp-search\"))return;\nconst g=e.target.closest(\"[data-g]\");if(g){const a=g.dataset.g;const S=q?FCG:OPG;S.has(a)?S.delete(a):S.add(a);return ocImpRender();}\nconst r=e.target.closest(\"[data-r]\");if(r){const i=+r.dataset.r;if(q){FCI.has(i)?FCI.delete(i):FCI.add(i);return ocImpRender();}if(OPI.has(i))OPI.delete(i);else{OPI.add(i);if(IMPM[i]===undefined)ocImpFetch(i);}return ocImpRender();}});\n$(\"impBody\").addEventListener(\"change\",e=>{const i=e.target.dataset.mc;if(i===undefined)return;const s=IMPSEL[i]||(IMPSEL[i]=new Set());e.target.checked?s.add(e.target.value):s.delete(e.target.value);ocImpRender();});\n\n// import-fix-20261126: 导入进行中（含排队）时所有导入按钮保持「导入中…」不可点，重绘也不会把按钮放出来；结果回来（成功或失败）才恢复\nlet IMPBUSY=0;\nfunction ocImpBusyApply(){if(IMPBUSY<=0)return;document.querySelectorAll('#impAll,[data-gi],[data-ii],[data-im]').forEach(b=>{b.disabled=true;});const a=document.getElementById('impAll');if(a)a.textContent='导入中…';}\nfunction ocImpBusyPost(m){IMPBUSY++;ocImpBusyApply();vs.postMessage(m);}\n{const r0=ocImpRender;ocImpRender=function(){const v=r0.apply(this,arguments);ocImpBusyApply();return v;};}\n";
var OC_IMPORT_CSS = "#imports{padding:0;overflow:hidden}.imp-hd{display:flex;gap:8px;align-items:center;padding:14px 16px 6px}.imp-tip{padding:0 16px 12px}\n.imp-grp{border-top:1px solid var(--bd)}.imp-gh{display:flex;align-items:center;gap:10px;padding:10px 16px;background:color-mix(in srgb,var(--vscode-foreground) 3%,transparent)}\n.imp-row{border-top:1px solid color-mix(in srgb,var(--vscode-foreground) 6%,transparent)}.imp-row:hover{background:var(--hv)}.imp-row.off .name{opacity:.6}\n.imp-main{display:flex;align-items:center;gap:8px}.imp-t{display:flex;align-items:center;gap:6px;flex-wrap:wrap}\n.imp-models{margin-top:10px;padding:10px 12px;border:1px solid var(--bd);border-radius:6px;background:var(--vscode-editor-background)}\n.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;max-height:220px;overflow:auto}\n.chip{display:inline-flex;align-items:center;gap:5px;margin:0;padding:3px 10px;border:1px solid var(--bd);border-radius:999px;font-size:12px;color:var(--vscode-foreground);cursor:pointer}.chip input{display:none}\n.chip.on{background:color-mix(in srgb,var(--vscode-button-background) 22%,transparent);border-color:var(--vscode-button-background)}\n.imp-miss{padding:12px 16px;border-top:1px solid var(--bd)}\n.tag.ok{background:color-mix(in srgb,var(--vscode-testing-iconPassed,#3fb950) 25%,transparent);color:var(--vscode-foreground)}.tag.warn{background:color-mix(in srgb,var(--vscode-editorWarning-foreground,#d29922) 28%,transparent);color:var(--vscode-foreground)}\nimg.appic.img{background:none!important;box-shadow:none;object-fit:contain;border-radius:6px}.appic{width:28px;height:28px;border-radius:6px;display:inline-grid;place-items:center;flex:none;font-size:12px;font-weight:700;color:#fff;background:#6b7280;letter-spacing:-.3px;box-shadow:0 1px 2px var(--vscode-widget-shadow,rgba(0,0,0,.25))}\n.ic-arena{background:linear-gradient(135deg,#7c3aed,#ec4899)}.ic-codex{background:#0f0f0f}.ic-claude{background:#d97757}.ic-ccswitch{background:linear-gradient(135deg,#2563eb,#06b6d4)}.ic-allde{background:#1f2937}\n.ic-cherry{background:#ffe4e6}.ic-chatbox{background:#4f46e5}.ic-qwen{background:linear-gradient(135deg,#615ced,#8b5cf6)}.ic-iflow{background:#0ea5e9}.ic-kimi,.ic-moonshot{background:#111}.ic-gemini,.ic-googleai{background:linear-gradient(135deg,#4285f4,#9b72cb,#d96570)}\n.ic-continue{background:#475569}.ic-crush{background:#db2777}.ic-codebuddy{background:#2563eb}.ic-deepseek{background:#4d6bfe}.ic-dashscope{background:#615ced}.ic-zhipu{background:#3859ff}.ic-ark{background:linear-gradient(135deg,#1e6fff,#00c2ff)}\n.ic-siliconflow{background:#7c3aed}.ic-minimax{background:#f23f5d}.ic-hunyuan{background:#0052d9}.ic-qianfan{background:#2468f2}.ic-stepfun{background:#0b0b0b}.ic-baichuan{background:#ff6a00}.ic-openrouter{background:#6467f2}.ic-openai{background:#10a37f}\n.imp-gh,.imp-main{cursor:pointer;user-select:none}.imp-gh:hover{background:var(--hv)}\n.chev{width:0;height:0;flex:none;border-left:5px solid currentColor;border-top:4px solid transparent;border-bottom:4px solid transparent;opacity:.55;transition:transform .15s;margin:0 2px}\n.imp-grp.open>.imp-gh .chev,.imp-row.open>.imp-main .chev{transform:rotate(90deg)}\n.imp-grp.open>.imp-gh{border-bottom:1px solid var(--bd)}.imp-row{padding:9px 16px 9px 34px}\n.imp-search{display:flex;gap:6px;align-items:center;padding:0 16px 10px}.imp-search input{flex:1;min-width:0;height:30px}.imp-qinfo{padding:0 16px 8px;font-size:12px}\n.chip mark{background:color-mix(in srgb,var(--vscode-editor-findMatchHighlightBackground,#ea5c0055) 80%,transparent);color:inherit;border-radius:2px;padding:0 1px}\n";
var OC_GROUP_JS = "// AllDe: 模型分组（创建只创建；「匹配模型」单独按钮，按关键词包含匹配；拖动排名）\n// model-group-v2：分组参数（上下文 / 输出 / 输入类型）成员默认跟随，可逐项单独设置并恢复跟随；思考强度与额外配置由成员推导\n// 添加提供商 / 软件导入 / 新建分组 三个面板同时只显示一个\nfunction ocOnly(w){if(w===\"group\"&&OC_VTAB!==\"groups\")window.ocSetViewTab(\"groups\");$(\"form\").classList.toggle(\"hidden\",w!==\"form\");$(\"imports\").classList.toggle(\"hidden\",w!==\"imports\");const gc=w===\"group\";if(typeof GCREATE!==\"undefined\"&&GCREATE!==gc){GCREATE=gc;renderGroups();}}\nconst G_EFF=[[\"xhigh\",[\"xhigh\",\"extrahigh\"]],[\"minimal\",[\"minimal\"]],[\"medium\",[\"medium\",\"med\",\"mid\"]],[\"ultra\",[\"ultra\"]],[\"high\",[\"high\"]],[\"low\",[\"low\"]],[\"max\",[\"max\"]],[\"none\",[\"none\",\"nothink\",\"nothinking\"]]];\nconst G_EFF_LABEL={none:\"None\",minimal:\"Minimal\",low:\"Low\",medium:\"Medium\",high:\"High\",xhigh:\"Extra High\",max:\"Max\",ultra:\"Ultra\"};\nconst G_LEVELS=[\"off\",\"minimal\",\"low\",\"medium\",\"high\",\"xhigh\",\"max\",\"ultra\"];\nlet GOPEN=new Set(),GMOPEN=new Set(),GDRAG=null,GCREATE=false;\nfunction gAll(){const r=[];(state.providers||[]).forEach(p=>(p.models||[]).forEach(m=>r.push({providerId:p.id,providerName:p.name,model:m})));return r;}\nfunction gCut(s,a,b){for(let i=s.indexOf(a);i>=0;i=s.indexOf(a)){const j=s.indexOf(b,i+1);if(j<0)break;s=s.slice(0,i)+s.slice(j+1);}return s;}\nfunction gNorm(n){let s=String(n||\"\").toLowerCase().trim();s=gCut(gCut(gCut(gCut(s,\"[\",\"]\"),\"(\",\")\"),\"【\",\"】\"),\"（\",\"）\");s=s.slice(s.lastIndexOf(\"/\")+1);\nfor(const c of [\":\",\"@\"]){const k=s.indexOf(c);if(k>0)s=s.slice(0,k);}\ns=s.replace(/[ _.]+/g,\"-\").replace(/-+/g,\"-\").replace(/^-|-$/g,\"\");s=s.replace(/-latest$/,\"\").replace(/-?20[0-9]{2}-?[01][0-9]-?[0-3][0-9]$/,\"\");return s.replace(/[^a-z0-9]+/g,\"\");}\nfunction gMatches(name,g){const k=gNorm(name);if(!k)return [];return gAll().filter(x=>gNorm(x.model).includes(k)&&!(g&&g.members.some(m=>m.providerId===x.providerId&&m.model===x.model)));}\nfunction gEffort(groupName,model){const k=gNorm(groupName),n=gNorm(model);const i=k?n.indexOf(k):-1;if(i<0)return \"\";const rest=n.slice(0,i)+n.slice(i+k.length);if(!rest)return \"\";for(const [e,al] of G_EFF)for(const a of al)if(rest.endsWith(a))return e;return \"\";}\nfunction gMember(name,x){return {providerId:x.providerId,model:x.model};}\nfunction gNames(){const by=new Map();gAll().forEach(x=>{const k=gNorm(x.model);if(!k)return;const e=by.get(k)||{name:x.model,n:0};e.n++;by.set(k,e);});return [...by.values()].sort((a,b)=>b.n-a.n||a.name.localeCompare(b.name));}\nfunction gProv(m){return (state.providers||[]).find(x=>x.id===m.providerId);}\nfunction gLabel(m){const p=gProv(m);return (p?p.name:\"已移除的提供商\")+\" · \"+m.model;}\nfunction gAlive(m){const p=gProv(m);return !!(p&&(p.models||[]).includes(m.model));}\nfunction gSave(g){g.alias=\"\";g.vendor=\"\";g.fmt=2;delete g.defaultEffort;const L=state.groups||(state.groups=[]);const i=L.findIndex(x=>x.id===g.id);if(i>=0)L[i]=JSON.parse(JSON.stringify(g));vs.postMessage({type:\"groupSave\",group:g});}\nfunction gFind(id){const g=(state.groups||[]).find(x=>x.id===id);return g?gConv(JSON.parse(JSON.stringify(g))):null;}\nfunction gDl(){const P=state.presets||{};return '<datalist id=\"gdlAll\">'+Object.keys(P).map(v=>(Array.isArray(P[v])?P[v]:[]).map(n=>'<option value=\"'+esc(n)+'\" label=\"'+esc(v)+'\">').join('')).join('')+'</datalist>';}\n// —— 与运行时一致的推导：强度档 off = 关闭思考（none / 参数值留空的档位）\nfunction gLvl(v){const s=String(v==null?\"\":v).trim().toLowerCase();return !s||s===\"off\"||s===\"none\"||s===\"disabled\"?\"off\":s;}\nfunction gLvlLabel(l,labels){if(l===\"any\")return \"自动\";if(l===\"off\")return \"关闭思考\";if(labels&&labels[l])return labels[l];return G_EFF_LABEL[l]||l;}\nfunction gSortLv(a){return [...G_LEVELS.filter(l=>a.includes(l)),...a.filter(l=>!G_LEVELS.includes(l))];}\nfunction gMeta(m){const p=gProv(m);return (p&&p.modelMeta&&p.modelMeta[m.model])||{};}\n// model-group-ui2：成员 = 完整的单模型编辑（推理等级 / 额外配置可开关、可增删改），改动存成员 overrides，不改提供商里的模型\nfunction gCopy(v){return JSON.parse(JSON.stringify(v));}\nfunction gTiers(a){return (a||[]).map(x=>({label:String(x.label==null?\"\":x.label),value:String(x.value==null?\"\":x.value)}));}\nfunction gOpts(a){return (a||[]).map(x=>({label:String(x.label==null?\"\":x.label),body:pBodyStr(x.body)}));}\nfunction gBase(m){const mm=gCopy(gMeta(m));const t=mm.tiers&&mm.tiers.length?mm.tiers:mm.reasoning?(mm.efforts||[]).map(e=>({label:e,value:e})):[];return {id:m.model,official:mm.official,reasoning:!!mm.reasoning,tiers:gTiers(t),extras:!!mm.extras,extraOptions:gOpts(mm.extraOptions)};}\nfunction gHasR(m){return !!(m.overrides&&typeof m.overrides.reasoning===\"boolean\");}\nfunction gHasX(m){return !!(m.overrides&&typeof m.overrides.useExtras===\"boolean\");}\nfunction gEff(m){const mm=gBase(m);const ov=m.overrides||{};if(gHasR(m)){mm.reasoning=ov.reasoning;mm.tiers=gTiers(ov.tiers);}if(gHasX(m)){mm.extras=ov.useExtras;mm.extraOptions=gOpts(ov.extraOptions);}return mm;}\n// 旧分组（固定强度 / 参与勾选）转成成员自己的推理等级与额外配置；保存时写成 fmt 2\nfunction gConv(g){if(g.fmt===2)return g;const name=g.alias||g.name;\ng.members=(g.members||[]).map(m=>{const x={providerId:m.providerId,model:m.model};const ov=Object.assign({},m.overrides||{});const oe=ov.efforts,ox=ov.extras;delete ov.efforts;delete ov.extras;\nconst pin=m.effort||(m.noPin?\"\":gEffort(name,m.model));const b=gBase(m);\nif(pin){const L=gLvl(pin);const t=b.reasoning?b.tiers.filter(y=>gLvl(y.value)===L):[];ov.reasoning=true;ov.tiers=t.length?t:[{label:L,value:L===\"off\"?\"\":L}];}\nelse if(Array.isArray(oe)&&b.reasoning&&b.tiers.length){const keep=oe.map(gLvl);const t=b.tiers.filter(y=>keep.includes(gLvl(y.value)));if(t.length!==b.tiers.length){ov.reasoning=t.length>0;ov.tiers=t;}}\nif(Array.isArray(ox)&&b.extras&&b.extraOptions.length){const o=b.extraOptions.filter(y=>ox.includes(y.label));if(o.length!==b.extraOptions.length){ov.useExtras=o.length>0;ov.extraOptions=o;}}\nif(Object.keys(ov).length)x.overrides=ov;return x;});\ndelete g.defaultEffort;g.fmt=2;return g;}\n// 与运行时一致：成员的强度档 = 它（单独设置后）的推理档位；参数值留空 = off\nfunction gProfile(g,m){const mm=gEff(m);const lv=[],labels={};\nif(mm.reasoning)mm.tiers.slice().sort((a,b)=>(a.value.trim()?1:0)-(b.value.trim()?1:0)).forEach(x=>{const l=gLvl(x.value);if(lv.includes(l))return;lv.push(l);if(l!==\"off\"&&!G_EFF_LABEL[l])labels[l]=x.label;});\nconst extras=mm.extras?mm.extraOptions.map(x=>x.label.trim()).filter(Boolean):[];\nreturn {levels:gSortLv(lv),labels,extras,hasEfforts:lv.length>0,mm};}\nfunction gNoEff(g){const v=String(g.noEffortAs||\"off\").toLowerCase();return v===\"any\"?\"any\":gLvl(v);}\nfunction gDerive(g){const ms=g.members.filter(gAlive);const seen=[],labels={};let none=false;const prof=ms.map(m=>({m,pr:gProfile(g,m)}));\nprof.forEach(({pr})=>{if(!pr.hasEfforts){none=true;return;}pr.levels.forEach(l=>{if(!seen.includes(l))seen.push(l);});Object.keys(pr.labels).forEach(k=>{if(!labels[k])labels[k]=pr.labels[k];});});\nconst as=gNoEff(g);if(none&&as!==\"any\"&&!seen.includes(as))seen.push(as);\nconst levels=seen.length===1&&seen[0]===\"off\"&&prof.every(x=>!x.pr.hasEfforts)?[]:gSortLv(seen);\nconst extras=[];prof.forEach(({pr})=>pr.extras.forEach(l=>{if(!extras.includes(l))extras.push(l);}));\nreturn {levels,labels,extras,prof};}\nfunction gTok(n){return n?pTokText(n):\"\";}\n// 分组参数：成员单独设置 > 分组设置 > 成员模型自己的设置\nfunction gOwn(m,f){return !!m.overrides&&m.overrides[f]!==undefined&&m.overrides[f]!==null;}\nfunction gGroupVal(g,f){return g.params&&g.params[f]!==undefined&&g.params[f]!==null?g.params[f]:undefined;}\nfunction gInh(g,m,f){const gv=gGroupVal(g,f);if(gv!==undefined)return gv;const meta=gMeta(m);return f===\"image\"?meta.image!==false:meta[f];}\nfunction gDisp(l,labels){if(l===\"any\")return \"自动\";if(l===\"off\")return \"off\";return (labels&&labels[l])||l;}\nfunction gHealth(m){const h=state.health&&state.health[m.providerId+\"|\"+m.model];if(!h)return \"\";const p2=n=>String(n).padStart(2,\"0\");const t=h.until?new Date(h.until):null;const left=h.until?h.until-Date.now():0;const span=left<=0?\"\":left<6e4?Math.ceil(left/1e3)+\" 秒\":left<36e5?Math.ceil(left/6e4)+\" 分\":Math.floor(left/36e5)+\" 小时\";const hm=t?p2(t.getHours())+\":\"+p2(t.getMinutes()):\"\";const kind=h.kind===\"quota\"?(h.resetKnown&&t&&left>0?\"额度用完 · \"+p2(t.getMonth()+1)+\"-\"+p2(t.getDate())+\" \"+hm+\" 重置\":\"额度用完 · 重置时间未知\"):h.kind===\"rate\"?\"限流\"+(span?\" · 剩 \"+span:\"\"):(h.kind===\"auth\"?\"鉴权失败\":\"暂不可用\")+(hm?\" · \"+hm+\" 重试\":\"\");return '<span class=\"tag gwarn\" title=\"'+esc(h.reason||\"\")+'\">'+esc(kind)+'</span><button class=\"oca\" data-greset=\"'+esc(m.providerId+\"|\"+m.model)+'\">重置</button>';}\nfunction gRe(attr,f){return '<button class=\"oca gre\" '+attr+'=\"'+f+'\">恢复</button>';}\n// 与 pRow 同一结构：.msec 段标题 + .sw 开关\nfunction gSec(label,attr,on,re){return '<div class=\"row msec\"><span class=\"grow\">'+label+(re||'')+'</span><label class=\"sw\"><input type=\"checkbox\" '+(attr||'disabled')+(on?' checked':'')+'><span></span></label></div>';}\nfunction gTierTable(levels,labels){let h='<div class=\"ocg gro\"><div class=\"ocr och\"><span>显示名</span><span>参数值</span><span></span></div>';\nlevels.forEach(l=>{h+='<div class=\"ocr\"><input readonly tabindex=\"-1\" value=\"'+esc(gDisp(l,labels))+'\"><input readonly tabindex=\"-1\" placeholder=\"off\" value=\"'+esc(l===\"off\"?\"\":l)+'\"><span></span></div>';});return h+'</div>';}\nfunction gExtraTable(rows,ck){let h='<div class=\"ocg ocx3 gro\"><div class=\"ocr och\"><span>显示名</span><span>请求参数</span><span></span></div>';\nrows.forEach(x=>{h+='<div class=\"ocr\"><input readonly tabindex=\"-1\" value=\"'+esc(x.label)+'\"><input readonly tabindex=\"-1\" placeholder=\"{}\" value=\"'+esc(x.body)+'\">'+ck(x.label)+'</div>';});return h+'</div>';}\nfunction gImgRow(attr,on,re){return '<label>输入类型'+(re||'')+'</label><div class=\"row chks\"><label class=\"chk\"><input type=\"checkbox\" checked disabled>文本</label><label class=\"chk\"><input type=\"checkbox\" '+attr+(on?' checked':'')+'>图片</label></div>';}\nfunction gTokRow(a,b){return '<div class=\"row\"><div class=\"grow\"><label>上下文窗口'+(a.re||'')+'</label><input '+a.attr+' placeholder=\"'+esc(a.ph||\"\")+'\" value=\"'+esc(a.v||\"\")+'\"></div><div class=\"grow\"><label>最大输出 token 数'+(b.re||'')+'</label><input '+b.attr+' placeholder=\"'+esc(b.ph||\"\")+'\" value=\"'+esc(b.v||\"\")+'\"></div></div>';}\nfunction gSel(attr,opts,cur){return '<allde-select '+attr+'>'+opts.map(o=>'<option value=\"'+esc(o[0])+'\"'+(cur===o[0]?' selected':'')+'>'+esc(o[1])+'</option>').join('')+'</allde-select>';}\nfunction gGroupForm(g){const p=g.params||{};const d=gDerive(g);const name=g.alias||g.name;\nlet h='<div class=\"mrow\"><div class=\"mdet gmain\"><label>名称</label><input data-gf=\"name\" list=\"gdlAll\" autocomplete=\"off\" value=\"'+esc(name)+'\">';\nh+=gTokRow({attr:'data-gp=\"contextWindow\"',v:gTok(p.contextWindow)},{attr:'data-gp=\"maxTokens\"',v:gTok(p.maxTokens)});\nh+=gImgRow('data-gp=\"image\"',p.image!==false,p.image!==undefined?gRe(\"data-gpclear\",\"image\"):\"\");\nh+=gSec(\"推理等级\",null,d.levels.length>0);\nif(d.levels.length)h+=gTierTable(d.levels,d.labels);\nconst as=gNoEff(g);const allLv=gSortLv([...new Set([...G_LEVELS,...d.levels])]);\nh+='<div class=\"row\"><div class=\"grow\"><label>无强度视为</label>'+gSel('data-gf=\"noEffortAs\"',[[\"off\",\"off\"],[\"any\",\"任意\"],...allLv.filter(l=>l!==\"off\").map(l=>[l,gDisp(l,d.labels)])],as)+'</div><div class=\"grow\"></div></div>';\nh+=gSec(\"额外配置\",null,d.extras.length>0);\nif(d.extras.length){const on=g.extrasOn||[];h+=gExtraTable(d.extras.map(x=>{const own=d.prof.find(y=>y.pr.extras.includes(x));const o=own?own.pr.mm.extraOptions.find(y=>y.label.trim()===x):null;return {label:x,body:o?o.body:\"\"};}),x=>'<input type=\"checkbox\" class=\"ck\" title=\"默认开启\" data-gxon=\"'+esc(x)+'\"'+(on.includes(x)?' checked':'')+'>');}\nreturn h+'</div></div>';}\nfunction gMemberForm(g,m,i){const ov=m.overrides||{};const mm=gEff(m);\nlet h='<div class=\"mdet\" data-gmi=\"'+i+'\">';\nconst tk=f=>({attr:'data-gmo=\"'+f+'\"',ph:gTok(gInh(g,m,f)),v:gOwn(m,f)?gTok(ov[f]):\"\",re:gOwn(m,f)?gRe(\"data-gfollow\",f):\"\"});\nh+=gTokRow(tk(\"contextWindow\"),tk(\"maxTokens\"));\nh+=gImgRow('data-gmo=\"image\"',gOwn(m,\"image\")?ov.image!==false:gInh(g,m,\"image\")!==false,gOwn(m,\"image\")?gRe(\"data-gfollow\",\"image\"):\"\");\nh+=gSec(\"推理等级\",'data-gmr',mm.reasoning,gHasR(m)?gRe(\"data-gfollow\",\"reasoning\"):\"\");\nif(mm.reasoning)h+=pTierEditor(mm,i);\nh+=gSec(\"额外配置\",'data-gmxs',mm.extras,gHasX(m)?gRe(\"data-gfollow\",\"useExtras\"):\"\");\nif(mm.extras)h+=pExtraEditor(mm,i);\nreturn h+'</div>';}\nfunction gMemberRow(g,m,i){const open=GMOPEN.has(g.id+\"|\"+i);const alive=gAlive(m);\nreturn '<div class=\"mrow gmw'+(open?' open':'')+(alive?'':' off')+'\" data-gw=\"'+i+'\"><div class=\"row gm\" draggable=\"true\" data-gi=\"'+i+'\"><span class=\"grip\">⠿</span><span class=\"grow gmn\"'+(alive?'':' title=\"已失效\"')+'>'+esc(gLabel(m))+'</span>'+gHealth(m)\n+'<button class=\"ib\" data-gmset=\"'+i+'\">'+(open?'收起':'设置')+'</button><button class=\"ib danger\" data-grm=\"'+i+'\">移出</button></div>'+(open?gMemberForm(g,m,i):'')+'</div>';}\n// 鼠标按下期间不重绘（文本框失焦保存后紧接的点击不会落空）\nlet GMD=false,GPEND=false;\nfunction renderGroups(){if(GMD){GPEND=true;return;}const G=$(\"groups\");const allGs=(state.groups||[]).map(x=>gConv(gCopy(x)));const gq=(window.OC_FILTER_Q||\"\").trim().toLowerCase();const gs=gq?allGs.filter(g=>[g.alias,g.name,...(g.members||[]).map(m=>m.model+\" \"+(m.providerId||\"\"))].some(v=>String(v||\"\").toLowerCase().includes(gq))):allGs;if($(\"cntGrp\"))$(\"cntGrp\").textContent=String(allGs.length);if($(\"grpSecCnt\"))$(\"grpSecCnt\").textContent=gq&&gs.length!==allGs.length?(gs.length+\" / \"+allGs.length):String(allGs.length);\nlet h=gDl()+(GCREATE?'<div class=\"card vs-gcreate\"><div class=\"name\">新建模型分组</div><div class=\"row gnew\"><input id=\"gName\" class=\"grow\" list=\"gdlAll\" placeholder=\"输入分组名称（例如 claude-sonnet-4-5 或主力编码组）\" autocomplete=\"off\"><button class=\"primary\" id=\"gCreate\">创建</button><button id=\"gCancel\">取消</button></div></div>':'');\nif(!gs.length&&!GCREATE)h+='<div class=\"vs-empty-bar\"><span class=\"vs-empty-bar-ic\"><svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.25\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><polygon points=\"8 2 14 5.2 8 8.4 2 5.2\"/><path d=\"M2 8.4L8 11.6l6-3.2M2 11.4L8 14.6l6-3.2\"/></svg></span><span class=\"grow\">'+(allGs.length?'没有匹配的模型分组':'暂未创建模型分组 · 可将多个提供商模型聚合轮询与自动故障切换')+'</span>'+(allGs.length?'':'<button type=\"button\" class=\"ghost sm\" data-gnew-inline=\"1\">＋ 新建分组</button>')+'</div>';\nh+=gs.map(g=>{const open=GOPEN.has(g.id);const name=g.alias||g.name;const more=gMatches(name,g).length;\nlet c='<div class=\"card gcard'+(open?' form':'')+'\" data-gid=\"'+esc(g.id)+'\"><div class=\"row\"><div class=\"grow\"><span class=\"name\">'+esc(name)+'</span> <span class=\"tag\">分组</span></div>'\n+'<button data-gmatch'+(more?' class=\"primary\"':'')+'>匹配模型'+(more?'（'+more+'）':'')+'</button>'+'<button data-gtoggle>'+(open?'收起':'编辑')+'</button><button class=\"danger\" data-gdel>删除</button></div>';\nif(open){c+='<div class=\"gform\">'+gGroupForm(g)\n+'<div class=\"row mhd\"><span class=\"name\">成员</span><span class=\"grow\"></span><button data-gpick>添加模型</button></div><div class=\"gml\">'\n+(g.members.length?g.members.map((m,i)=>gMemberRow(g,m,i)).join(''):'<div class=\"muted gempty\">还没有成员</div>')\n+'</div></div>';}\nreturn c+'</div>';}).join('');\nG.innerHTML=h;}\nfunction gFlush(){if(!GMD)return;GMD=false;if(GPEND){GPEND=false;setTimeout(renderGroups,0);}}\n$(\"groups\").addEventListener(\"mousedown\",()=>{GMD=true;},true);\ndocument.addEventListener(\"mouseup\",gFlush,true);document.addEventListener(\"dragend\",gFlush,true);window.addEventListener(\"blur\",gFlush);\nfunction gMove(g,from,to){if(to<0||to>=g.members.length||to===from)return false;const [m]=g.members.splice(from,1);g.members.splice(to,0,m);const a=g.id+\"|\"+from,b=g.id+\"|\"+to;const oa=GMOPEN.has(a),ob=GMOPEN.has(b);GMOPEN.delete(a);GMOPEN.delete(b);if(oa)GMOPEN.add(b);if(ob)GMOPEN.add(a);return true;}\nfunction gSetOv(m,f,v){m.overrides=m.overrides||{};if(v===undefined)delete m.overrides[f];else m.overrides[f]=v;if(!Object.keys(m.overrides).length)delete m.overrides;}\nfunction gTierKey(a){return JSON.stringify(gTiers(a).map(x=>[x.label.trim(),x.value.trim()]));}\nfunction gOptKey(a){return JSON.stringify(gOpts(a).map(x=>[x.label.trim(),JSON.stringify(pBodyObj(x.body))]));}\n// 成员的推理等级 / 额外配置写回 overrides；和提供商里的模型一样时不存（继续跟随）\nfunction gPutR(g,m,mm){if(mm.reasoning&&!mm.tiers.length)mm.reasoning=false;const err=pCheckModel({reasoning:mm.reasoning,tiers:mm.tiers});if(err){toast(err);return renderGroups();}\nconst b=gBase(m);m.overrides=m.overrides||{};if(b.reasoning===mm.reasoning&&gTierKey(b.tiers)===gTierKey(mm.tiers)){delete m.overrides.reasoning;delete m.overrides.tiers;}else{m.overrides.reasoning=mm.reasoning;m.overrides.tiers=gTiers(mm.tiers).map(x=>({label:x.label.trim(),value:x.value.trim()}));}\nif(!Object.keys(m.overrides).length)delete m.overrides;gSave(g);}\nfunction gPutX(g,m,mm){if(mm.extras&&!mm.extraOptions.length)mm.extras=false;const err=pCheckModel({extras:mm.extras,extraOptions:mm.extraOptions});if(err){toast(err);return renderGroups();}\nconst b=gBase(m);m.overrides=m.overrides||{};if(b.extras===mm.extras&&gOptKey(b.extraOptions)===gOptKey(mm.extraOptions)){delete m.overrides.useExtras;delete m.overrides.extraOptions;}else{m.overrides.useExtras=mm.extras;m.overrides.extraOptions=gOpts(mm.extraOptions).map(x=>({label:x.label.trim(),body:pBodyObj(x.body)}));}\nif(!Object.keys(m.overrides).length)delete m.overrides;gSave(g);}\nfunction gFast(m){const p=gProv(m);return {label:\"Fast\",body:p&&p.protocol===\"anthropic-messages\"?'{\"speed\":\"fast\"}':'{\"service_tier\":\"priority\"}'};}\n$(\"gNew\").onclick=()=>{if(GCREATE)return ocOnly(null);ocOnly(\"group\");const i=$(\"gName\");if(i){i.scrollIntoView({block:\"center\"});i.focus();}};\n$(\"groups\").addEventListener(\"keydown\",e=>{if(e.target.id===\"gName\"&&e.key===\"Enter\")$(\"gCreate\").click();});\n$(\"groups\").addEventListener(\"click\",e=>{const t0=e.target;\nconst tb=t0.closest&&t0.closest(\"[data-gmi] [data-tadd],[data-gmi] [data-tdel],[data-gmi] [data-xadd],[data-gmi] [data-xdel],[data-gmi] [data-tmenu],[data-gmi] [data-tset]\");\nif(tb){const card=tb.closest(\"[data-gid]\");const g=card&&gFind(card.dataset.gid);if(!g)return;const m=g.members[+tb.closest(\"[data-gmi]\").dataset.gmi];if(!m)return;const mm=gEff(m);\nif(tb.dataset.tmenu!==undefined){if(tb.parentElement.querySelector(\".ocmenu\"))return pCloseMenu();return pTierMenu(tb,mm);}\nif(tb.dataset.tset!==undefined){mm.tiers[+tb.dataset.tk]=pTierFromStd(tb.dataset.tset);pCloseMenu();return gPutR(g,m,mm);}\nif(tb.dataset.tadd!==undefined){mm.tiers.push(pNextTier(mm));return gPutR(g,m,mm);}\nif(tb.dataset.tdel!==undefined){mm.tiers.splice(+tb.dataset.tdel,1);return gPutR(g,m,mm);}\nif(tb.dataset.xadd!==undefined){mm.extraOptions.push({label:pNewLabel(mm.extraOptions,\"自定义\"),body:\"{}\"});return gPutX(g,m,mm);}\nif(tb.dataset.xdel!==undefined){mm.extraOptions.splice(+tb.dataset.xdel,1);return gPutX(g,m,mm);}\nreturn;}\nconst t=(t0.closest&&t0.closest(\"button\"))||t0;\nif(t.id===\"gCancel\"){GCREATE=false;return renderGroups();}\nif(t.id===\"gCreate\"){GCREATE=false;const name=$(\"gName\").value.trim();if(!name){GCREATE=true;return toast(\"请输入组名\");}if((state.groups||[]).some(g=>(g.alias||g.name)===name)){GCREATE=true;return toast(\"已经有同名分组了\");}const id=\"g\"+Date.now().toString(36);GOPEN.add(id);gSave({id,name,members:[]});return toast(\"已创建\");}\nif(t.dataset.greset!==undefined){vs.postMessage({type:\"groupResetCooling\",key:t.dataset.greset});return toast(\"已重置冷却\");}\nconst card=t.closest(\"[data-gid]\");if(!card)return;const g=gFind(card.dataset.gid);if(!g)return;\nif(t.dataset.gtoggle!==undefined){GOPEN.has(g.id)?GOPEN.delete(g.id):GOPEN.add(g.id);return renderGroups();}\nif(t.dataset.gdel!==undefined)return vs.postMessage({type:\"groupRemove\",id:g.id});\nif(t.dataset.gmset!==undefined){const k=g.id+\"|\"+t.dataset.gmset;GMOPEN.has(k)?GMOPEN.delete(k):GMOPEN.add(k);return renderGroups();}\nif(t.dataset.gfollow!==undefined){const row=t.closest(\"[data-gmi]\");if(!row)return;const m=g.members[+row.dataset.gmi];if(!m)return;const f=t.dataset.gfollow;\nif(f===\"reasoning\"){gSetOv(m,\"reasoning\",undefined);gSetOv(m,\"tiers\",undefined);}else if(f===\"useExtras\"){gSetOv(m,\"useExtras\",undefined);gSetOv(m,\"extraOptions\",undefined);}else gSetOv(m,f,undefined);return gSave(g);}\nif(t.dataset.gpclear!==undefined){if(g.params){delete g.params[t.dataset.gpclear];if(!Object.keys(g.params).length)delete g.params;}return gSave(g);}\nif(t.dataset.gmatch!==undefined){const nm=g.alias||g.name;const add=gMatches(nm,g);if(!add.length)return toast(gAll().length?\"没有新的、名字含「\"+nm+\"」的模型\":\"还没有任何提供商模型，请先添加提供商\");add.forEach(x=>g.members.push(gMember(nm,x)));toast(\"加入了 \"+add.length+\" 个模型\");return gSave(g);}\nif(t.dataset.grm!==undefined){const i=+t.dataset.grm;g.members.splice(i,1);GMOPEN.forEach(k=>{if(k.startsWith(g.id+\"|\"))GMOPEN.delete(k);});return gSave(g);}\nif(t.dataset.gpick!==undefined){const all=gAll();if(!all.length)return toast(\"还没有任何提供商模型，请先添加提供商\");const nm=g.alias||g.name;const hit=new Set(gMatches(nm).map(x=>x.providerId+\"|\"+x.model));const key=x=>x.providerId+\"|\"+x.model;\nconst items=all.map(x=>({key:key(x),label:x.model,sub:x.providerName,title:x.providerName+\" · \"+x.model,have:g.members.some(m=>m.providerId===x.providerId&&m.model===x.model),hit:hit.has(key(x))})).sort((a,b)=>(b.hit-a.hit));\nreturn pkOpen({title:\"添加到分组「\"+nm+\"」\",items,onAdd:keys=>{const cur=gFind(g.id);if(!cur)return;keys.forEach(k=>{const x=all.find(y=>key(y)===k);if(x&&!cur.members.some(m=>m.providerId===x.providerId&&m.model===x.model))cur.members.push(gMember(nm,x));});gSave(cur);toast(\"加入了 \"+keys.length+\" 个模型\");}});}});\n$(\"groups\").addEventListener(\"change\",e=>{const t=e.target;const card=t.closest(\"[data-gid]\");if(!card)return;const g=gFind(card.dataset.gid);if(!g)return;\nif(t.dataset.gf===\"name\"){const v=t.value.trim();if(!v)return toast(\"组名不能为空\");g.name=v;return gSave(g);}\nif(t.dataset.gf===\"noEffortAs\"){if(t.value&&t.value!==\"off\")g.noEffortAs=t.value;else delete g.noEffortAs;return gSave(g);}\nif(t.dataset.gxon!==undefined){const s=new Set(g.extrasOn||[]);t.checked?s.add(t.dataset.gxon):s.delete(t.dataset.gxon);g.extrasOn=[...s];if(!g.extrasOn.length)delete g.extrasOn;return gSave(g);}\nif(t.dataset.gp!==undefined){const f=t.dataset.gp;g.params=g.params||{};if(f===\"image\"){g.params.image=t.checked;}else{const v=pTok(t.value);if(Number.isNaN(v))return toast(\"格式不对，例如 256K、32K 或 32768\");if(v)g.params[f]=v;else delete g.params[f];}if(!Object.keys(g.params).length)delete g.params;return gSave(g);}\nconst row=t.closest(\"[data-gmi]\");if(!row)return;const m=g.members[+row.dataset.gmi];if(!m)return;\nif(t.dataset.gmo===\"image\"){gSetOv(m,\"image\",t.checked===(gInh(g,m,\"image\")!==false)?undefined:t.checked);return gSave(g);}\nif(t.dataset.gmo===\"contextWindow\"||t.dataset.gmo===\"maxTokens\"){const v=pTok(t.value);if(Number.isNaN(v))return toast(\"格式不对，例如 256K、32K 或 32768\");gSetOv(m,t.dataset.gmo,v||undefined);return gSave(g);}\nconst mm=gEff(m);\nif(t.dataset.gmr!==undefined){mm.reasoning=t.checked;if(mm.reasoning&&!mm.tiers.length)mm.tiers=gTiers(pDefaultTiers(mm));return gPutR(g,m,mm);}\nif(t.dataset.gmxs!==undefined){mm.extras=t.checked;if(mm.extras&&!mm.extraOptions.length)mm.extraOptions=[gFast(m)];return gPutX(g,m,mm);}\nif(t.dataset.tl!==undefined){mm.tiers[+t.dataset.tl].label=t.value;return gPutR(g,m,mm);}\nif(t.dataset.tv!==undefined){mm.tiers[+t.dataset.tv].value=t.value;return gPutR(g,m,mm);}\nif(t.dataset.xl!==undefined){mm.extraOptions[+t.dataset.xl].label=t.value;return gPutX(g,m,mm);}\nif(t.dataset.xb!==undefined){mm.extraOptions[+t.dataset.xb].body=t.value;return gPutX(g,m,mm);}});\n$(\"groups\").addEventListener(\"dragstart\",e=>{const r=e.target.closest&&e.target.closest(\".gm\");if(!r)return;GDRAG={gid:r.closest(\"[data-gid]\").dataset.gid,i:+r.dataset.gi};r.closest(\".gmw\").classList.add(\"dragging\");e.dataTransfer.effectAllowed=\"move\";try{e.dataTransfer.setData(\"text/plain\",String(GDRAG.i));}catch(_){}});\n$(\"groups\").addEventListener(\"dragend\",e=>{document.querySelectorAll(\".gmw.dragging,.gmw.over-top,.gmw.over-bot\").forEach(x=>x.classList.remove(\"dragging\",\"over-top\",\"over-bot\"));GDRAG=null;});\n$(\"groups\").addEventListener(\"dragover\",e=>{const r=e.target.closest&&e.target.closest(\".gm\");if(!r||!GDRAG||r.closest(\"[data-gid]\").dataset.gid!==GDRAG.gid)return;e.preventDefault();const w=r.closest(\".gmw\"),b=w.getBoundingClientRect();const top=e.clientY<b.top+b.height/2;document.querySelectorAll(\".gmw.over-top,.gmw.over-bot\").forEach(x=>x.classList.remove(\"over-top\",\"over-bot\"));w.classList.add(top?\"over-top\":\"over-bot\");});\n$(\"groups\").addEventListener(\"drop\",e=>{const r=e.target.closest&&e.target.closest(\".gm\");if(!r||!GDRAG)return;e.preventDefault();const g=gFind(GDRAG.gid);if(!g||r.closest(\"[data-gid]\").dataset.gid!==g.id)return;const b=r.closest(\".gmw\").getBoundingClientRect();let to=+r.dataset.gi+(e.clientY<b.top+b.height/2?0:1);const from=GDRAG.i;if(to>from)to--;GDRAG=null;if(gMove(g,from,to))gSave(g);else renderGroups();});\n";
var OC_GROUP_CSS = "#groups{margin-bottom:6px}#gName{min-width:0}.sect{margin:14px 2px 8px;font-weight:600}.gnew{margin-top:10px}.gform{margin-top:12px}.gmain{margin-top:0}.gmain>label:first-child{margin-top:0}.gform .mdet allde-select{width:100%;box-sizing:border-box;height:29px;padding:0 6px}.gform .gro input[readonly]{background:transparent;cursor:default}.gform .ocr .ck{justify-self:center;margin:0}.gre{margin-left:8px}.gml{margin-top:8px;display:flex;flex-direction:column;gap:6px}.gempty{padding:6px 2px}.gmw .gm{flex-wrap:nowrap;cursor:grab;min-height:32px}.gm .grip{cursor:grab;opacity:.6;user-select:none}.gm .gmn{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gmw.off .gmn{opacity:.55}.gmw.dragging{opacity:.4}.gmw.over-top{box-shadow:0 -2px 0 var(--vscode-focusBorder)}.gmw.over-bot{box-shadow:0 2px 0 var(--vscode-focusBorder)}.gm .oca,.gm .tag,.gm .ib{flex:none}.tag.gwarn{color:var(--vscode-errorForeground);background:color-mix(in srgb,var(--vscode-errorForeground) 12%,transparent)}";
var OC_PROV_JS = "// AllDe: 提供商列表与编辑（协议；模型目录逐个展开编辑，参考 DSH）\nconst P_PROTOS=[[\"openai-chat-completions\",\"OpenAI Chat Completions\"],[\"openai-responses\",\"OpenAI Responses\"],[\"anthropic-messages\",\"Anthropic Messages\"],[\"auto\",\"自动检测\"]];\nconst P_EFFS=[\"minimal\",\"low\",\"medium\",\"high\",\"xhigh\",\"max\"];\nconst P_EFF_LABEL={none:\"None\",minimal:\"Minimal\",low:\"Low\",medium:\"Medium\",high:\"High\",xhigh:\"Extra High\",max:\"Max\",ultra:\"Ultra\"};\nlet PE=[];\n// 可搜索的模型选择器（参考 DSH：搜索不清除隐藏项的勾选；全选只加当前可见项，取消全选清空全部；点「添加所选」才写入）\nlet PK=null;\nfunction pkVar(k){const m=/^(?:[^：:/]{1,32}[：:]\\s*)?([a-z0-9._-]{1,24})\\//i.exec(String(k||\"\"));return m&&!/^(?:text|image|video|audio|voice|speech|music|embedding|rerank|chat|vision|code|tts|stt|search|multimodal)$/i.test(m[1])?m[1]:\"\";}\nfunction pkVP(v){const ord=[\"\"];v.forEach(x=>{const p=pkVar(x.key);if(!ord.includes(p))ord.push(p);});if(ord.length<2)return v;const out=[];ord.forEach(p=>{v.filter(x=>pkVar(x.key)===p).forEach(x=>out.push(x));});return out;}\nfunction pkOpen(o){PK=Object.assign({},o,{items:o.items.slice(),sel:new Set(o.toggle?o.items.filter(x=>x.have).map(x=>x.key):[]),q:\"\"});let el=$(\"pk\");if(!el){el=document.createElement(\"div\");el.id=\"pk\";el.className=\"pk\";document.body.appendChild(el);}\nel.innerHTML='<div class=\"pk-box\" role=\"dialog\"><div class=\"row\"><span class=\"name grow\">'+esc(o.title)+'</span><button class=\"ib\" data-pkx title=\"关闭\">✕</button></div><input id=\"pkq\" placeholder=\"'+(o.allowCustom?'搜索，或输入列表里没有的模型 ID':'搜索模型')+'\" autocomplete=\"off\"><div class=\"row pk-bar\"><span class=\"muted grow\" id=\"pkc\"></span><button class=\"sm ghost\" data-pkall>全选</button><button class=\"sm ghost\" data-pknone>取消全选</button></div><div class=\"pk-list\" id=\"pkl\"></div><div class=\"row\"><span class=\"grow\"></span><button data-pkx>取消</button><button class=\"primary\" id=\"pkok\" data-pkok>'+(o.toggle?'确定':'添加所选')+'</button></div></div>';\nel.classList.remove(\"hidden\");pkRender();const qi=$(\"pkq\");const qf=()=>{if(PK&&PK.q!==qi.value){PK.q=qi.value;pkRender();}};qi.addEventListener(\"input\",qf);qi.addEventListener(\"keyup\",qf);qi.addEventListener(\"compositionend\",qf);qi.focus();}\nfunction pkVis(){const q=PK.q.trim().toLowerCase();return PK.items.filter(x=>!q||x.key.toLowerCase().includes(q)||String(x.label||\"\").toLowerCase().includes(q)||String(x.sub||\"\").toLowerCase().includes(q));}\nfunction pkRender(){const v=pkVis(),q=PK.q.trim();let h=pkVP(v).map(x=>(x._gh?'<div class=\"muted pk-gh\" style=\"padding:6px 10px 2px;font-size:11px\">'+esc(x._gh)+'</div>':'')+'<label class=\"pk-it'+(x.have&&!PK.toggle?' have':'')+'\" title=\"'+esc(x.title||x.label||x.key)+'\"><input type=\"checkbox\" class=\"ck\" data-pk=\"'+esc(x.key)+'\"'+(PK.toggle?(PK.sel.has(x.key)?' checked':''):(x.have||PK.sel.has(x.key)?' checked':'')+(x.have?' disabled':''))+'><span class=\"pk-main\"><span class=\"pk-id\">'+esc(x.label||x.key)+'</span>'+(x.sub?'<span class=\"muted pk-sub\" title=\"'+esc(x.sub)+'\">'+esc(x.sub)+'</span>':'')+'</span>'+(x.have?'<span class=\"tag\">'+(PK.toggle?'已配置':'已添加')+'</span>':'')+'</label>').join('');\nif(PK.allowCustom&&q&&!PK.items.some(x=>x.key===q))h+='<button class=\"ghost pk-cus\" data-pkcus>＋ 加入「'+esc(q)+'」</button>';\nconst PKL=$(\"pkl\"),PKST=PKL.scrollTop;PKL.innerHTML=h||'<div class=\"muted pk-empty\">'+(PK.items.length?'没有匹配的模型':(PK.allowCustom?'没有获取到模型列表，在上面输入模型 ID 加入':'没有可选的模型'))+'</div>';\nPKL.scrollTop=PKST;$(\"pkc\").textContent=\"已选 \"+PK.sel.size+(v.length!==PK.items.length?\" · 显示 \"+v.length+\" / \"+PK.items.length:\" · 共 \"+PK.items.length);$(\"pkok\").disabled=!PK.toggle&&!PK.sel.size;}\nfunction pkClose(){PK=null;const el=$(\"pk\");if(el)el.classList.add(\"hidden\");}\nfunction pkCustom(){const q=PK.q.trim();if(!q)return;if(!PK.items.some(x=>x.key===q))PK.items.unshift({key:q});PK.sel.add(q);PK.q=\"\";$(\"pkq\").value=\"\";pkRender();}\ndocument.addEventListener(\"input\",e=>{if(PK&&e.target.id===\"pkq\"){PK.q=e.target.value;pkRender();}});\ndocument.addEventListener(\"change\",e=>{const t=e.target;if(PK&&t.dataset&&t.dataset.pk!==undefined){t.checked?PK.sel.add(t.dataset.pk):PK.sel.delete(t.dataset.pk);pkRender();}});\ndocument.addEventListener(\"click\",e=>{if(!PK)return;if(e.target.id===\"pk\")return pkClose();const t=e.target.closest&&e.target.closest(\"[data-pkx],[data-pkall],[data-pknone],[data-pkok],[data-pkcus]\");if(!t)return;\nif(t.dataset.pkx!==undefined)return pkClose();\nif(t.dataset.pkall!==undefined){pkVis().forEach(x=>{if(PK.toggle||!x.have)PK.sel.add(x.key);});return pkRender();}\nif(t.dataset.pknone!==undefined){if(PK.q.trim())pkVis().forEach(x=>PK.sel.delete(x.key));else PK.sel.clear();return pkRender();}\nif(t.dataset.pkcus!==undefined)return pkCustom();\nif(t.dataset.pkok!==undefined){const keys=PK.items.filter(x=>PK.sel.has(x.key)).map(x=>x.key);const done=PK.onAdd;pkClose();done(keys);}});\ndocument.addEventListener(\"keydown\",e=>{if(!PK)return;if(e.key===\"Escape\"){e.preventDefault();pkClose();}else if(e.key===\"Enter\"&&e.target.id===\"pkq\"&&!e.isComposing){e.preventDefault();const v=pkVis();if(PK.allowCustom&&PK.q.trim()&&!v.some(x=>x.key===PK.q.trim()))pkCustom();else if(PK.sel.size)$(\"pkok\").click();}});\n\nfunction pProtoName(v){const x=P_PROTOS.find(p=>p[0]===v);return x?x[1]:\"OpenAI Chat Completions\";}\nfunction pTok(v){const t=String(v??\"\").trim().toLowerCase().replace(/,/g,\"\");if(!t)return undefined;const m=t.match(/^([0-9]+(?:\\.[0-9]+)?)\\s*([km]?)$/);if(!m)return NaN;const n=parseFloat(m[1])*(m[2]===\"k\"?1024:m[2]===\"m\"?1048576:1);return Math.round(n);}\nfunction pTokText(n){if(!n)return \"\";if(n%1048576===0)return n/1048576+\"M\";if(n%1024===0)return n/1024+\"K\";return String(n);}\nfunction ocProvVec(p){const anth=String(p.protocol||\"\").includes(\"anthropic\");const arena=/:18426(?:\\b|\\/|$)|arena/i.test(String(p.baseUrl||\"\")+\" \"+String(p.name||\"\")+\" \"+String(p.source||\"\"));if(arena)return '<svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.25\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><polygon points=\"8 1.8 13.6 5 13.6 11 8 14.2 2.4 11 2.4 5\"/><path d=\"M2.4 5L8 8.2 13.6 5M8 8.2v6\"/></svg>';if(anth)return '<svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.25\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6.2 3L2.5 13M9.8 3l3.7 10M4 9.5h4.4\"/></svg>';return '<svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.25\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"2\" y=\"2.5\" width=\"12\" height=\"4.5\" rx=\"1\"/><rect x=\"2\" y=\"9\" width=\"12\" height=\"4.5\" rx=\"1\"/><circle cx=\"4.5\" cy=\"4.75\" r=\".7\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"4.5\" cy=\"11.25\" r=\".7\" fill=\"currentColor\" stroke=\"none\"/></svg>';}\nfunction render(){/* vs-minimal-vec */const L=$(\"list\");const all=Array.isArray(state.providers)?state.providers:[];const q=(window.OC_FILTER_Q||\"\").trim().toLowerCase();const list=q?all.filter(p=>[p.name,p.baseUrl,p.protocol,p.source,...(p.models||[])].some(v=>String(v||\"\").toLowerCase().includes(q))):all;if($(\"cntProv\"))$(\"cntProv\").textContent=String(all.length);if($(\"provSecCnt\"))$(\"provSecCnt\").textContent=q&&list.length!==all.length?(list.length+\" / \"+all.length):String(all.length);if(!list.length){L.innerHTML=all.length?'<div class=\"vs-empty\"><span class=\"vs-empty-ic\"><svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.25\"><circle cx=\"7\" cy=\"7\" r=\"4.5\"/><path d=\"M10.5 10.5L14 14\" stroke-linecap=\"round\"/></svg></span><div class=\"vs-empty-t\">没有匹配的提供商或模型</div><div class=\"vs-empty-s\">请更换搜索关键词，或清空筛选条件</div></div>':'<div class=\"vs-empty\"><span class=\"vs-empty-ic\"><svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"2\" y=\"2.5\" width=\"12\" height=\"4.5\" rx=\"1\"/><rect x=\"2\" y=\"9\" width=\"12\" height=\"4.5\" rx=\"1\"/><path d=\"M7.5 4.75h4M7.5 11.25h4\"/></svg></span><div class=\"vs-empty-t\">尚未配置模型提供商</div><div class=\"vs-empty-s\">支持 OpenAI / Anthropic 兼容接口，也可扫描导入本机已配置的客户端</div><div class=\"vs-empty-acts\"><button type=\"button\" class=\"primary sm\" data-empty-add=\"1\">＋ 添加提供商</button><button type=\"button\" class=\"sm\" data-empty-scan=\"1\">从其他软件导入</button></div></div>';return;}\nL.innerHTML=list.map(p=>{const models=p.models||[];const meta=p.modelMeta||{};const nm=m=>(meta[m]&&meta[m].name)||m;const categories=[...new Set(models.map(modelKind))];\nreturn '<div class=\"mu-row'+(p.active?' active':'')+'\" data-edit=\"'+esc(p.id)+'\" title=\"编辑提供商与模型\"><div class=\"mu-ic\">'+ocProvVec(p)+'</div><div class=\"mu-main\"><div class=\"mu-t\"><span class=\"name\">'+esc(p.name)+'</span><span class=\"mu-badge '+(p.hasKey?'key-ok':'warn')+'\">'+(p.hasKey?'已设密钥':'未设密钥')+'</span></div><div class=\"mu-url\">'+esc(p.baseUrl)+'</div></div><div class=\"mu-summary\"><strong>'+models.length+' 个模型</strong><small title=\"'+esc(categories.join(' · '))+'\">'+esc(categories.slice(0,4).join(' · ')||pProtoName(p.protocol))+'</small></div>'\n+'<div class=\"mu-acts2\"><button class=\"mu-ib\" data-edit=\"'+esc(p.id)+'\" title=\"编辑\"><svg viewBox=\"0 0 16 16\"><path d=\"M11.3 2.3l2.4 2.4-8.2 8.2-3.1.7.7-3.1z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.25\" stroke-linejoin=\"round\"/></svg></button><button class=\"mu-ib danger\" data-del=\"'+esc(p.id)+'\" title=\"移除\"><svg viewBox=\"0 0 16 16\"><path d=\"M2.5 4.5h11M6 4.5V2.8h4v1.7M4 4.5l.7 8.7h6.6l.7-8.7M6.7 7v4M9.3 7v4\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.25\" stroke-linejoin=\"round\"/></svg></button></div></div>';}).join('');}\n// AllDe model-tiers: 推理档位（显示名 + API 参数值，可增删、可设默认）与额外配置（Fast 等）编辑；官方能力只来自官方接口地址\nlet PCAPS={};\nconst P_TIER_RE=/^[A-Za-z0-9._:+-]{0,64}$/;\nconst P_STD_TIERS=[\"off\",\"minimal\",\"low\",\"medium\",\"high\",\"xhigh\",\"max\"];\nfunction pStdOpts(m){const c=PCAPS[m.id]||m.official;const out=P_STD_TIERS.slice();((c&&c.tiers)||[]).forEach(x=>{const v=String(x.value||\"\");if(v&&!out.includes(v))out.push(v);});return out;}\nfunction pTierFromStd(v){return {label:v,value:v===\"off\"?\"\":v};}\nfunction pDefTierLabel(m){const t=m.tiers||[];if(!t.length)return \"\";const d=t.find(x=>!String(x.value||\"\").trim())||t[0];return d.label;}\nfunction pNewLabel(list,base){const have=new Set((list||[]).map(x=>x.label));if(!have.has(base))return base;for(let k=2;;k++)if(!have.has(base+\" \"+k))return base+\" \"+k;}\nfunction pDefaultTiers(m){const c=PCAPS[m.id]||m.official;if(c&&c.tiers&&c.tiers.length)return c.tiers.map(x=>({label:x.label,value:x.value}));return [{label:\"off\",value:\"\"},{label:\"medium\",value:\"medium\"},{label:\"high\",value:\"high\"}];}\nfunction pDefaultFast(){const anth=$(\"fProto\").value===\"anthropic-messages\";return {label:\"Fast\",body:anth?'{\"speed\":\"fast\"}':'{\"service_tier\":\"priority\"}'};}\nfunction pBodyStr(b){return typeof b===\"string\"?b:JSON.stringify(b||{});}\nfunction pBodyObj(b){if(b&&typeof b===\"object\")return b;try{const v=JSON.parse(String(b||\"\").trim()||\"{}\");return v&&typeof v===\"object\"&&!Array.isArray(v)?v:null;}catch{return null;}}\nfunction pMigrate(m){if(m.reasoning&&!(m.tiers&&m.tiers.length)&&(m.efforts||[]).length){m.tiers=[{label:\"off\",value:\"\"},...m.efforts.map(e=>({label:e,value:e}))];}\npgMigrate(m);if(m.extraOptions)m.extraOptions=m.extraOptions.map(x=>({label:x.label,body:pBodyStr(x.body)}));delete m.defaultExtra;return m;}\nfunction pLegacyEfforts(tiers,m){const s=tiers.map(x=>x.value).filter(v=>P_EFF_LABEL[v]);return m.reasoning?[...new Set(s)]:[];}\nfunction pCheckModel(m){if(m.reasoning){const t=m.tiers||[];if(!t.length)return \"打开了推理等级，但没有任何档位\";const seen=new Set();for(const x of t){const l=String(x.label||\"\").trim(),v=String(x.value||\"\").trim();if(!l)return \"有档位没填显示名\";if(seen.has(l))return \"档位显示名「\"+l+\"」重复\";seen.add(l);if(!P_TIER_RE.test(v))return \"档位「\"+l+\"」的 API 参数值只能是字母、数字和 . _ : + -（留空 = 关闭思考）\";}}\nif(m.extras){const o=m.extraOptions||[];if(!o.length)return \"打开了额外配置，但没有任何选项\";const seen=new Set();for(const x of o){const l=String(x.label||\"\").trim();if(!l)return \"有额外配置没填显示名\";if(seen.has(l))return \"额外配置「\"+l+\"」重复\";seen.add(l);if(!pBodyObj(x.body))return \"额外配置「\"+l+\"」的参数不是 JSON 对象，例如 {\\\"service_tier\\\":\\\"priority\\\"}\";}}\n{const pge=pgCheck(m);if(pge)return pge;}\nreturn \"\";}\nfunction pCapText(c){const t=(c.tiers||[]).map(x=>x.label);return (c.reasoning===false?\"不支持推理\":t.length?t.join(\" / \")+(c.defaultTier?\"（默认 \"+c.defaultTier+\"）\":\"\"):c.mandatory===true?\"始终思考（无档位）\":c.reasoning===true?\"支持思考（未返回档位）\":\"未返回档位\")+(c.contextWindow?\" · 上下文 \"+pTokText(c.contextWindow):\"\")+(c.maxTokens?\" · 输出 \"+pTokText(c.maxTokens):\"\")+(c.fast===true?\" · 支持 Fast\":c.fast===false?\" · 不支持 Fast\":\"\")+(c.params&&c.params.length?\" · 参数 \"+c.params.map(x=>x.label).join(\" / \"):\"\");}\nfunction pOfficialSnap(c){return {source:c.source,tiers:(c.tiers||[]).map(x=>({label:x.label,value:x.value})),off:!!c.off,reasoning:c.reasoning===true?true:c.reasoning===false?false:undefined,mandatory:c.mandatory===true,thinkingOnly:c.thinkingOnly===true?true:undefined,defaultTier:c.defaultTier||undefined,contextWindow:c.contextWindow||undefined,maxContextWindow:c.maxContextWindow||undefined,maxTokens:c.maxTokens||undefined,image:typeof c.image===\"boolean\"?c.image:undefined,toolCalls:typeof c.toolCalls===\"boolean\"?c.toolCalls:undefined,arenaKind:c.arenaKind||undefined,arenaReady:typeof c.arenaReady===\"boolean\"?c.arenaReady:undefined,arenaDesc:c.arenaDesc||undefined,upstreamModel:c.upstreamModel||undefined,rateBadge:typeof c.rateBadge===\"string\"&&c.rateBadge?c.rateBadge.slice(0,24):undefined,rateFree:c.rateFree===true?true:undefined,pricing:c.pricing||undefined,fast:c.fast===true?true:c.fast===false?false:null,params:c.params&&c.params.length?c.params.map(x=>Object.assign({},x,{options:(x.options||[]).slice()})):undefined,at:Date.now()};}\n// AllDe tier-follow: 思考强度/额外配置跟着模型走，拿到官方能力就自动配置\nfunction pHostAny(){try{const u=new URL(String($(\"fUrl\").value||\"\").trim());return u.protocol===\"https:\"||u.protocol===\"http:\";}catch{return false;}}\nfunction pHostOfficial(){try{const u=new URL(String($(\"fUrl\").value||\"\").trim());if(u.protocol!==\"https:\")return false;const h=u.hostname.toLowerCase();return h===\"api.anthropic.com\"||h===\"openrouter.ai\";}catch{return false;}}\nlet PSILENT=false;\nfunction pSilentCaps(){if(PSILENT||!pHostAny())return;PSILENT=true;vs.postMessage({type:\"fetchModels\",baseUrl:$(\"fUrl\").value,apiKey:$(\"fKey\").value,id:editing&&editing.id,silent:true});}\nfunction pClearAuto(m){m.reasoning=false;m.tiers=[];m.extras=false;m.extraOptions=[];m.params=false;m.paramOptions=[];m.paramGroups=[];delete m.official;}\nfunction pFollow(m,force){const c=PCAPS[String(m.id||\"\").trim()];if(c){if(force||m.auto!==false){pClearAuto(m);pApplyCaps(m,c);return true;}m.official=pOfficialSnap(c);return false;}if(force&&m.auto===true){pClearAuto(m);return true;}if(force)delete m.official;return false;}\nfunction pIsOfficialSrc(c){return /官方/.test(String((c&&c.source)||\"\"));}\nfunction pApplyCaps(m,c){m.official=pOfficialSnap(c);m.auto=true;if(c.contextWindow)m.contextWindow=c.contextWindow;if(c.maxTokens)m.maxTokens=c.maxTokens;if(typeof c.image===\"boolean\")m.image=c.image;const ct=(c.tiers||[]).map(x=>({label:x.label,value:x.value}));if(c.reasoning===true&&c.thinkingOnly!==true&&!ct.some(x=>x.value&&x.value!==\"none\")&&(c.mandatory===false||c.off)){if(!ct.some(x=>!x.value||x.value===\"none\"||x.label===\"off\"))ct.unshift({label:\"off\",value:\"none\"});ct.push({label:\"high\",value:\"high\"});}if(ct.length){m.reasoning=true;m.tiers=ct;if(!m.tiers.some(x=>!x.value||x.label===\"off\")&&c.mandatory!==true)m.tiers.unshift({label:\"off\",value:\"\"});if(c.defaultTier&&m.tiers.some(x=>x.label===c.defaultTier))m.defaultTier=c.defaultTier;else delete m.defaultTier;}else if(c.reasoning===false){m.reasoning=false;delete m.defaultTier;}\nif(c.fast===true&&!m.extras){m.extras=true;m.extraOptions=[pDefaultFast()];}\nif(c.params&&c.params.length){m.params=true;m.paramGroups=pgFromCap(c.params);}}\nfunction pTierMenu(btn,m){pCloseMenu();const k=+btn.dataset.tmenu,cur=m.tiers[k]||{},curV=String(cur.value||\"\")||\"off\";const have=new Set(m.tiers.map((x,j)=>j===k?\"\":String(x.value||\"\")||\"off\"));\nconst el=document.createElement(\"div\");el.className=\"ocmenu\";el.innerHTML=pStdOpts(m).filter(v=>!have.has(v)).map(v=>'<div class=\"ocmi'+(v===curV?' cur':'')+'\" data-tset=\"'+esc(v)+'\" data-tk=\"'+k+'\">'+esc(v)+'</div>').join('');btn.parentElement.appendChild(el);}\nfunction pCloseMenu(){document.querySelectorAll(\".ocmenu\").forEach(x=>x.remove());}\ndocument.addEventListener(\"mousedown\",e=>{if(!(e.target.closest&&e.target.closest(\".ocmenu,[data-tmenu]\")))pCloseMenu();});document.addEventListener(\"keydown\",e=>{if(e.key===\"Escape\")pCloseMenu();});\nfunction pNextTier(m){const have=new Set((m.tiers||[]).map(x=>String(x.value||\"\")||\"off\"));const v=pStdOpts(m).find(x=>!have.has(x));return v?pTierFromStd(v):{label:pNewLabel(m.tiers,\"自定义\"),value:\"custom\"};}\nfunction pTierEditor(m,i){const t=m.tiers||[];const opts=pStdOpts(m);let h='<div class=\"ocg\"><div class=\"ocr och\"><span>显示名</span><span>参数值</span><span></span></div>';\nt.forEach((x,k)=>{h+='<div class=\"ocr\"><div class=\"ocpw\"><input data-tl=\"'+k+'\" placeholder=\"名称\" value=\"'+esc(x.label)+'\"><button class=\"ocpb\" data-tmenu=\"'+k+'\" title=\"选择思考强度\" tabindex=\"-1\"></button></div><input data-tv=\"'+k+'\" placeholder=\"off\" value=\"'+esc(x.value)+'\"><button class=\"ocx\" data-tdel=\"'+k+'\" title=\"删除\">✕</button></div>';});\nreturn h+'<div class=\"ocf\"><button class=\"oca\" data-tadd>＋ 添加</button></div></div>';}\nfunction pExtraEditor(m,i){let h='<div class=\"ocg ocx3\"><div class=\"ocr och\"><span>显示名</span><span>请求参数</span><span></span></div>';\n(m.extraOptions||[]).forEach((x,k)=>{h+='<div class=\"ocr\"><input data-xl=\"'+k+'\" placeholder=\"名称\" value=\"'+esc(x.label)+'\"><input data-xb=\"'+k+'\" placeholder=\"{}\" value=\"'+esc(pBodyStr(x.body))+'\"><button class=\"ocx\" data-xdel=\"'+k+'\" title=\"删除\">✕</button></div>';});\nreturn h+'<div class=\"ocf\"><button class=\"oca\" data-xadd>＋ 添加</button></div></div>';}\n// AllDe model-params: 增加配置——底部「＋ 添加配置」每点一次多一个与推理等级 / 额外配置并列的配置段：段名可改、可删，模式（下拉选择 / 自己输入）、发送类型、请求参数名；\n// 下拉选择的选项和推理档位一样是「显示名 + 参数值」两列，可增删；导入时按接口能力（arena_params）自动配好。推理等级、额外配置和这些段都能点标题展开 / 收起。\nconst P_FOLD_SVG='<svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 6l4 4 4-4\"/></svg>';\nfunction pItems(x){const raw=Array.isArray(x.items)&&x.items.length?x.items:Array.isArray(x.options)?x.options:String(x.options||\"\").split(/[,，\\n]/);const out=[];const seen=new Set();raw.forEach(v=>{const o=v&&typeof v===\"object\"?{label:String(v.label??v.value??\"\").trim(),value:String(v.value??v.label??\"\").trim()}:{label:String(v??\"\").trim(),value:String(v??\"\").trim()};if(!o.label&&!o.value)return;if(!o.label)o.label=o.value;if(seen.has(o.label))return;seen.add(o.label);out.push(o);});return out;}\nfunction pParamOpts(x){return pItems(x).map(o=>o.value);}\nfunction pParamFromCap(x){return {label:String(x.label||x.key||\"\"),key:String(x.key||\"\"),mode:x.mode===\"input\"?\"input\":\"select\",type:[\"number\",\"boolean\"].includes(x.type)?x.type:\"string\",items:pItems(x),default:x.default===undefined||x.default===null?\"\":String(x.default),min:x.min===undefined||x.min===null?\"\":String(x.min),max:x.max===undefined||x.max===null?\"\":String(x.max)};}\nfunction pFold(m,k){m._fold=m._fold||{};return !!m._fold[k];}\nfunction pSecHead(title,fk,m,rest){const c=pFold(m,fk);return '<div class=\"row msec ochd\" data-fold=\"'+fk+'\" title=\"点击'+(c?'展开':'收起')+'\"><span class=\"ocfd'+(c?' c':'')+'\">'+P_FOLD_SVG+'</span>'+title+(rest||'')+'</div>';}\nfunction pParamSec(m,k){const x=m.paramOptions[k],inp=x.mode===\"input\",fk=\"p\"+k,c=pFold(m,fk);\nlet h='<div class=\"row msec ochd\" data-fold=\"'+fk+'\"><span class=\"ocfd'+(c?' c':'')+'\">'+P_FOLD_SVG+'</span><input class=\"ocsn\" data-pl=\"'+k+'\" placeholder=\"配置名\" value=\"'+esc(x.label)+'\" title=\"配置名（可改）\">'\n+'<span class=\"grow\"></span><span class=\"ocpb2\"><allde-select data-pm=\"'+k+'\" title=\"模式\"><option value=\"select\"'+(inp?'':' selected')+'>下拉选择</option><option value=\"input\"'+(inp?' selected':'')+'>自己输入</option></allde-select>'\n+'<allde-select data-pt=\"'+k+'\" title=\"请求里发送的类型\"><option value=\"string\"'+(x.type!==\"number\"&&x.type!==\"boolean\"?' selected':'')+'>文本</option><option value=\"number\"'+(x.type===\"number\"?' selected':'')+'>数字</option><option value=\"boolean\"'+(x.type===\"boolean\"?' selected':'')+'>布尔</option></allde-select>'\n+'<input class=\"ock\" data-pk=\"'+k+'\" placeholder=\"请求参数名，如 duration\" value=\"'+esc(x.key)+'\" title=\"请求体里的字段名（可写 a.b 嵌套）\"></span><button class=\"ocsx\" data-pdel=\"'+k+'\" title=\"删除这个配置\">✕</button></div>';\nif(c)return h;\nif(inp){const r=(x.min!==\"\"&&x.min!==undefined)||(x.max!==\"\"&&x.max!==undefined)?String(x.min??\"\")+\"-\"+String(x.max??\"\"):\"\";\nreturn h+'<div class=\"ocg\"><div class=\"ocr och\"><span>默认值</span><span>范围</span><span></span></div><div class=\"ocin\"><input data-pd=\"'+k+'\" placeholder=\"留空 = 不发送\" value=\"'+esc(x.default||\"\")+'\"><input data-pr=\"'+k+'\" placeholder=\"例如 1-180（可留空）\" value=\"'+esc(r)+'\"><span></span></div><div class=\"ocf\"><span class=\"ocdef\">在模型选择器里点这一项就能输入</span></div></div>';}\nconst it=x.items||[];h+='<div class=\"ocg\"><div class=\"ocr och\"><span>显示名</span><span>参数值</span><span></span></div>';\nit.forEach((o,j)=>{h+='<div class=\"ocr\"><input data-qil=\"'+k+':'+j+'\" placeholder=\"名称\" value=\"'+esc(o.label)+'\"><input data-qiv=\"'+k+':'+j+'\" placeholder=\"参数值\" value=\"'+esc(o.value)+'\"><button class=\"ocx\" data-qidel=\"'+k+':'+j+'\" title=\"删除\">✕</button></div>';});\nreturn h+'<div class=\"ocf\"><button class=\"oca\" data-qiadd=\"'+k+'\">＋ 添加</button><span class=\"ocdef\">默认<allde-select data-pd=\"'+k+'\"><option value=\"\">第一个</option>'+it.map(o=>'<option value=\"'+esc(o.value)+'\"'+(String(x.default||\"\")===o.value&&o.value?' selected':'')+'>'+esc(o.label)+'</option>').join('')+'</allde-select></span></div></div>';}\nfunction pParamEditor(m){let h='';(m.paramOptions||[]).forEach((x,k)=>{h+=pParamSec(m,k);});return h+'<div class=\"ocaddc\"><button class=\"oca\" data-padd>＋ 添加配置</button></div>';}\nfunction pOfficialBox(m){const c=PCAPS[m.id]||m.official;if(!c)return \"\";return '<div class=\"ocoff\"><span>'+(pIsOfficialSrc(c)?\"官方\":\"接口能力\")+'（'+esc(c.source||\"\")+'）：'+esc(pCapText(c))+'</span><button class=\"oca\" data-ofill>套用</button></div>';}\nfunction pRow(m,i){const r=!!m.reasoning;const effs=m.efforts||[];\nlet h='<div class=\"mrow\" data-mi=\"'+i+'\"><div class=\"row\"><span class=\"mp-kind\">'+esc(modelKind(m.id))+'</span><input class=\"grow\" data-mf=\"id\" placeholder=\"模型 ID（请求里发送的名字）\" value=\"'+esc(m.id)+'\"><input class=\"grow\" data-mf=\"name\" placeholder=\"显示名称（可选）\" value=\"'+esc(m.name||\"\")+'\"><button class=\"ib\" data-mexp title=\"'+(m.open?'收起':'展开设置')+'\">'+(m.open?'▴':'▾')+'</button><button class=\"ib danger\" data-mdel title=\"删除\">✕</button></div>';\nif(!m.open){const sum=[m.contextWindow?'上下文 '+pTokText(m.contextWindow):'',m.maxTokens?'输出 '+pTokText(m.maxTokens):'',m.image===false?'仅文本':'',r?'推理 '+(m.tiers&&m.tiers.length?m.tiers.map(x=>x.label).join(\" / \"):effs.length?effs.map(e=>P_EFF_LABEL[e]||e).join(\" / \"):'默认'):'',m.extras&&(m.extraOptions||[]).length?'额外 '+m.extraOptions.map(x=>x.label).join(\" / \"):'',pgSummary(m),m.official?(m.auto!==false?(pIsOfficialSrc(m.official)?'已按官方能力自动配置':'已按接口能力自动配置'):(pIsOfficialSrc(m.official)?'官方能力已获取（档位手动改过）':'接口能力已获取（档位手动改过）')):''].filter(Boolean).join(' · ');return h+(sum?'<div class=\"muted msum\">'+esc(sum)+'</div>':'')+'</div>';}\nh+='<div class=\"mdet\"><div class=\"row\"><div class=\"grow\"><label>上下文窗口</label><input data-mf=\"contextWindow\" placeholder=\"'+esc(pDefCw(m.id).replace(/（.*$/,''))+'\" value=\"'+esc(pTokText(m.contextWindow))+'\"></div><div class=\"grow\"><label>最大输出 token 数</label><input data-mf=\"maxTokens\" placeholder=\"'+esc(pDefMax(m.id))+'\" value=\"'+esc(pTokText(m.maxTokens))+'\"></div></div>'\n+'<label>输入类型</label><div class=\"row chks\"><label class=\"chk\"><input type=\"checkbox\" checked disabled>文本</label><label class=\"chk\"><input type=\"checkbox\" data-mf=\"image\"'+(m.image===false?'':' checked')+'>图片</label></div>'\n+pSecHead('<span class=\"grow\">推理等级</span>','r',m,'<label class=\"sw\" data-nofold><input type=\"checkbox\" data-mf=\"reasoning\"'+(r?' checked':'')+'><span></span></label>');\nif(r&&!pFold(m,'r'))h+=pTierEditor(m,i);\nh+=pSecHead('<span class=\"grow\">额外配置</span>','x',m,'<label class=\"sw\" data-nofold><input type=\"checkbox\" data-mf=\"extras\"'+(m.extras?' checked':'')+'><span></span></label>');\nif(m.extras&&!pFold(m,'x'))h+=pExtraEditor(m,i);\nh+=pgEditor(m,i);\nh+=pOfficialBox(m);\nreturn h+'</div></div>';}\nconst P_DSH_OUT=" + DSH_OUTPUT_CATALOG_JSON + ";\nfunction pDefMax(id){const f=n=>n%1e3===0?n/1e3+'K':n%1024===0?n/1024+'K':String(n);try{let h='';try{h=new URL(String($('fUrl').value||'').trim()).host.toLowerCase();}catch{}if(h==='api.deepseek.com')return '256K';const c=P_DSH_OUT[h],k=String(id||'').trim();if(c&&Object.prototype.hasOwnProperty.call(c,k))return f(c[k]);return '32K';}catch{return '32K';}}\nconst P_DSH_CW=" + DSH_CONTEXT_CATALOG_JSON + ";\nfunction pDefCw(id){const f=n=>n%1048576===0?n/1048576+\"M\":n%1e6===0?n/1e6+\"M\":n%1024===0?n/1024+\"K\":n%1e3===0?n/1e3+\"K\":String(n);try{let h=\"\";try{h=new URL(String($(\"fUrl\").value||\"\").trim()).host.toLowerCase();}catch{}const c=P_DSH_CW[h],k=String(id||\"\").trim();if(c&&Object.prototype.hasOwnProperty.call(c,k))return f(c[k])+'（dsh 目录）';return h===\"api.deepseek.com\"?'1M（DeepSeek 官方）':'256K';}catch{return '256K';}}\nfunction modelKind(id){\n  const prefix=String(id||\"\").match(/^(?:[^：:]+[：:]\\s*)?(text|chat|image|video|audio|speech|voice|music|vision|code|embedding|rerank|tts|stt|search|multimodal)\\//i)?.[1]?.toLowerCase();\n  return ({text:\"文本\",search:\"搜索\",chat:\"文本\",image:\"图片\",video:\"视频\",audio:\"音频\",speech:\"语音\",voice:\"语音\",music:\"音乐\",vision:\"视觉\",code:\"代码\",embedding:\"向量\",rerank:\"重排\",tts:\"语音合成\",stt:\"语音识别\",multimodal:\"多模态\"})[prefix]||String(id||\"\").match(/^([^：:/]{1,32})[：:/]/)?.[1]||\"通用\";\n}\nfunction renderModels(){\n  const type=$(\"catalogType\"),q=$(\"catalogSearch\").value.trim().toLowerCase(),prev=type.value;\n  const types=[...new Set(PE.map(m=>modelKind(m.id)))];\n  type.innerHTML='<option value=\"\">不限类型</option>'+types.map(t=>'<option>'+esc(t)+'</option>').join(\"\");\n  type.value=types.includes(prev)?prev:\"\";type.classList.toggle(\"hidden\",types.length<2);\n  const rows=[];\n  const pick=[];PE.forEach((m,i)=>{if((!type.value||modelKind(m.id)===type.value)&&(!q||[m.id,m.name].some(v=>String(v||\"\").toLowerCase().includes(q))))pick.push(i);});\n  const ord=[\"\"];pick.forEach(i=>{const p=pkVar(PE[i].id);if(!ord.includes(p))ord.push(p);});ord.forEach(p=>{const g=pick.filter(i=>pkVar(PE[i].id)===p);if(!g.length)return;g.forEach(i=>rows.push(pRow(PE[i],i)));});\n  $(\"fModelList\").innerHTML=rows.join(\"\")||'<div class=\"vs-empty\">'+(PE.length?\"没有匹配的模型\":\"还没有模型\")+'</div>';\n  $(\"fModelCount\").textContent=pick.length+\" / \"+PE.length;\n}\n$(\"catalogSearch\").oninput=renderModels;$(\"catalogType\").onchange=renderModels;\nfunction openForm(p){$(\"catalogSearch\").value=$(\"catalogType\").value=\"\";ocOnly(\"form\");editing=p||null;$(\"formTitle\").textContent=p?\"编辑提供商\":\"添加提供商\";$(\"fName\").value=p?.name||\"\";$(\"fUrl\").value=p?.baseUrl||\"\";$(\"fKey\").value=\"\";$(\"fKey\").placeholder=p?\"留空保持原密钥\":\"可留空（本地或免密端点）\";\n$(\"fProto\").innerHTML=P_PROTOS.map(x=>'<option value=\"'+x[0]+'\"'+(((p&&p.protocol)||\"openai-chat-completions\")===x[0]?' selected':'')+'>'+x[1]+'</option>').join('');\nconst meta=(p&&p.modelMeta)||{};PCAPS={};PE=(p?.models||[]).map(id=>pMigrate(Object.assign({id},JSON.parse(JSON.stringify(meta[id]||{})),{open:false})));renderModels();$(\"form\").classList.remove(\"hidden\");$(\"fName\").focus();PSILENT=false;if(p)pSilentCaps();}\nfunction pModelsFetched(ids,d){$(\"fFetch\").disabled=false;$(\"fFetch\").textContent=\"配置模型\";ids=ids||[];d=d||{};clearTimeout(window.__ocFetchT);{const c=$(\"fModelCount\");c.style.color=\"\";}if(d.error){PSILENT=false;if(!d.silent){const c=$(\"fModelCount\");c.textContent=\"获取失败：\"+d.error;c.title=d.error;c.style.color=\"var(--vscode-errorForeground,#f14c4c)\";}return;}if(!d.silent&&!ids.length){const c=$(\"fModelCount\");c.textContent=\"端点没有返回任何模型\";c.style.color=\"var(--vscode-editorWarning-foreground,#cca700)\";}const caps=d.caps||{};Object.assign(PCAPS,caps);const have=new Set(PE.map(m=>String(m.id||\"\").trim()));\nlet upd=0;let auto=0;PE.forEach(m=>{const c=caps[String(m.id||\"\").trim()];if(c){if(pFollow(m,!!m.follow))auto++;upd++;}delete m.follow;});if(upd)renderModels();if(d.silent){PSILENT=false;if(d.official&&d.officialError)toast(\"官方能力获取失败：\"+d.officialError);else if(auto)toast(\"已按\"+(d.official?\"官方\":\"接口\")+\"能力自动配置 \"+auto+\" 个模型\");return;}\nif(d.official&&d.officialError)toast(\"官方能力获取失败：\"+d.officialError);\npkOpen({title:(ids.length?\"配置模型（端点返回 \"+ids.length+\" 个）\":\"配置模型\")+(d.official&&!d.officialError?\" · 已读取官方能力\":Object.keys(caps).length?\" · 已读取接口能力（\"+Object.keys(caps).length+\" 个）\":\"\"),allowCustom:true,toggle:true,items:ids.concat([...have].filter(id=>id&&!ids.includes(id))).map(id=>({key:id,have:have.has(id),sub:caps[id]?pCapText(caps[id]):\"\"})),onAdd:keys=>{const ks=new Set(keys);let rm=0;for(let k=PE.length-1;k>=0;k--){const id=String(PE[k].id||\"\").trim();if(id&&!ks.has(id)){PE.splice(k,1);rm++;}}let n=0;keys.forEach(id=>{if(!PE.some(m=>m.id===id)){const m={id,open:false};if(caps[id])pApplyCaps(m,caps[id]);PE.push(m);n++;}});renderModels();if(n||rm)toast(\"已更新模型：\"+(n?\"新增 \"+n+\" 个\":\"\")+(n&&rm?\"，\":\"\")+(rm?\"移除 \"+rm+\" 个\":\"\"));}});}\n$(\"add\").onclick=()=>{if(!$(\"form\").classList.contains(\"hidden\")&&!editing)return ocOnly(null);openForm();};\n$(\"fCancel\").onclick=()=>$(\"form\").classList.add(\"hidden\");\n$(\"fFetch\").onclick=()=>{if(!/^https?:\\/\\//i.test($(\"fUrl\").value.trim()))return toast(\"请先填写 http(s) API 地址\");$(\"fFetch\").disabled=true;$(\"fFetch\").innerHTML='<span class=\"oc-spin\"></span>获取中…';{const c=$(\"fModelCount\");c.style.color=\"\";c.textContent=\"正在从 \"+$(\"fUrl\").value.trim()+\" 获取模型…\";}clearTimeout(window.__ocFetchT);window.__ocFetchT=setTimeout(()=>{if($(\"fFetch\").disabled){$(\"fFetch\").disabled=false;$(\"fFetch\").textContent=\"配置模型\";toast(\"获取模型超时，请检查 API 地址和密钥\");}},30000);vs.postMessage({type:\"fetchModels\",baseUrl:$(\"fUrl\").value,apiKey:$(\"fKey\").value,id:editing?.id});};\n$(\"fModelList\").addEventListener(\"input\",e=>{const t=e.target,row=t.closest(\"[data-mi]\");if(!row)return;const m=PE[+row.dataset.mi];const f=t.dataset.mf;if(t.dataset.tl!==undefined||t.dataset.tv!==undefined||t.dataset.xl!==undefined||t.dataset.xb!==undefined||t.dataset.pl!==undefined||t.dataset.pk!==undefined||t.dataset.qil!==undefined||t.dataset.qiv!==undefined||t.dataset.pd!==undefined||t.dataset.pr!==undefined)m.auto=false;if(f===\"id\"||f===\"name\")m[f]=t.value;else if(f===\"contextWindow\"||f===\"maxTokens\")m[f]=pTok(t.value);\nelse if(t.dataset.tl!==undefined){m.tiers[+t.dataset.tl].label=t.value;}\nelse if(t.dataset.tv!==undefined){m.tiers[+t.dataset.tv].value=t.value;}\nelse if(t.dataset.xl!==undefined){m.extraOptions[+t.dataset.xl].label=t.value;}\nelse if(t.dataset.xb!==undefined){m.extraOptions[+t.dataset.xb].body=t.value;}\nelse if(t.dataset.pl!==undefined){m.paramOptions[+t.dataset.pl].label=t.value;}\nelse if(t.dataset.pk!==undefined){m.paramOptions[+t.dataset.pk].key=t.value;}\nelse if(t.dataset.qil!==undefined||t.dataset.qiv!==undefined){const a=String(t.dataset.qil??t.dataset.qiv).split(\":\");const o=m.paramOptions[+a[0]].items[+a[1]];if(t.dataset.qil!==undefined)o.label=t.value;else o.value=t.value;}\nelse if(t.dataset.pd!==undefined){m.paramOptions[+t.dataset.pd].default=t.value;}\nelse if(t.dataset.pr!==undefined){const x=m.paramOptions[+t.dataset.pr];const mm=String(t.value||\"\").trim().match(/^(-?[0-9.]*)\\s*[-~到至]\\s*(-?[0-9.]*)$/);x.min=mm?mm[1]:\"\";x.max=mm?mm[2]:\"\";}});\n$(\"fModelList\").addEventListener(\"change\",e=>{const t=e.target,row=t.closest(\"[data-mi]\");if(!row)return;const m=PE[+row.dataset.mi];const f=t.dataset.mf;\nif(f===\"id\"){const had=!!PCAPS[String(m.id||\"\").trim()];pFollow(m,true);if(!had&&pHostAny()){m.follow=true;pSilentCaps();}return renderModels();}\nif(f===\"image\"){m.image=t.checked;return;}if(f===\"reasoning\"){m.auto=false;m.reasoning=t.checked;if(m.reasoning&&!(m.tiers&&m.tiers.length))m.tiers=pDefaultTiers(m);return renderModels();}\nif(f===\"extras\"){m.auto=false;m.extras=t.checked;if(m.extras&&!(m.extraOptions&&m.extraOptions.length))m.extraOptions=[pDefaultFast()];return renderModels();}\nif(t.dataset.pm!==undefined){m.auto=false;const x=m.paramOptions[+t.dataset.pm];x.mode=t.value===\"input\"?\"input\":\"select\";if(x.mode===\"select\"&&!(x.items&&x.items.length))x.items=[{label:\"选项 1\",value:\"\"}];return renderModels();}\nif(t.dataset.pt!==undefined){m.auto=false;m.paramOptions[+t.dataset.pt].type=t.value;return;}\nif(t.dataset.pd!==undefined&&t.tagName===\"SELECT\"){m.auto=false;m.paramOptions[+t.dataset.pd].default=t.value;return;}\nif(t.dataset.me){const s=new Set(m.efforts||[]);t.checked?s.add(t.dataset.me):s.delete(t.dataset.me);m.efforts=P_EFFS.filter(x=>s.has(x));}});\n$(\"fModelList\").addEventListener(\"click\",e=>{const t=e.target,row=t.closest(\"[data-mi]\");if(!row)return;const i=+row.dataset.mi;\nif(t.closest(\"[data-mexp]\")){PE[i].open=!PE[i].open;return renderModels();}\nconst m=PE[i];const tb=(t.closest&&t.closest(\"[data-tadd],[data-tdel],[data-xadd],[data-xdel],[data-padd],[data-pdel],[data-qiadd],[data-qidel],[data-ofill],[data-tmenu],[data-tset]\"))||t;\n{const fh=t.closest&&t.closest(\"[data-fold]\");if(fh&&tb===t&&!t.closest(\"input,select,allde-select,label,[data-nofold],button\")){m._fold=m._fold||{};m._fold[fh.dataset.fold]=!m._fold[fh.dataset.fold];return renderModels();}}\nif(tb.dataset.tset!==undefined||tb.dataset.tadd!==undefined||tb.dataset.tdel!==undefined||tb.dataset.xadd!==undefined||tb.dataset.xdel!==undefined)m.auto=false;\nif(tb.dataset.tset!==undefined){m.tiers[+tb.dataset.tk]=pTierFromStd(tb.dataset.tset);pCloseMenu();return renderModels();}\nif(tb.dataset.tmenu!==undefined){if(tb.parentElement.querySelector(\".ocmenu\"))return pCloseMenu();return pTierMenu(tb,m);}\nif(tb.dataset.tadd!==undefined){m.tiers=m.tiers||[];m.tiers.push(pNextTier(m));return renderModels();}\nif(tb.dataset.tdel!==undefined){m.tiers.splice(+tb.dataset.tdel,1);return renderModels();}\nif(tb.dataset.xadd!==undefined){m.extraOptions=m.extraOptions||[];m.extraOptions.push({label:pNewLabel(m.extraOptions,\"自定义\"),body:\"{}\"});return renderModels();}\nif(tb.dataset.xdel!==undefined){m.extraOptions.splice(+tb.dataset.xdel,1);return renderModels();}\nif(tb.dataset.padd!==undefined){m.auto=false;m.paramOptions=m.paramOptions||[];m.paramOptions.push({label:pNewLabel(m.paramOptions,\"新配置\"),key:\"\",mode:\"select\",type:\"string\",items:[{label:\"选项 1\",value:\"\"}],default:\"\",min:\"\",max:\"\"});return renderModels();}\nif(tb.dataset.qiadd!==undefined){m.auto=false;const x=m.paramOptions[+tb.dataset.qiadd];x.items=x.items||[];x.items.push({label:pNewLabel(x.items,\"选项 \"+(x.items.length+1)),value:\"\"});return renderModels();}\nif(tb.dataset.qidel!==undefined){m.auto=false;const a=tb.dataset.qidel.split(\":\");m.paramOptions[+a[0]].items.splice(+a[1],1);return renderModels();}\nif(tb.dataset.pdel!==undefined){m.auto=false;m.paramOptions.splice(+tb.dataset.pdel,1);return renderModels();}\nif(tb.dataset.ofill!==undefined){const c=PCAPS[m.id]||m.official;if(c){pClearAuto(m);pApplyCaps(m,c);toast(\"已按官方能力填充「\"+m.id+\"」\");}return renderModels();}if(t.closest(\"[data-mdel]\")){PE.splice(i,1);return renderModels();}});\n$(\"fSave\").onclick=()=>{const name=$(\"fName\").value.trim(),baseUrl=$(\"fUrl\").value.trim();if(!name)return toast(\"名称不能为空\");if(!/^https?:\\/\\//i.test(baseUrl))return toast(\"请输入 http(s) 地址\");\nconst seen=new Set(),models=[],modelMeta={};for(const m of PE){const id=String(m.id||\"\").trim();if(!id||seen.has(id))continue;\nif(Number.isNaN(m.contextWindow)||Number.isNaN(m.maxTokens))return toast(\"「\"+id+\"」的上下文窗口或最大输出格式不对，例如 256K、32K 或 32768\");\nconst chk=pCheckModel(m);if(chk)return toast(\"「\"+id+\"」\"+chk);\nseen.add(id);models.push(id);const tiers=(m.tiers||[]).map(x=>({label:String(x.label||\"\").trim(),value:String(x.value||\"\").trim()}));\nconst extraOptions=(m.extraOptions||[]).map(x=>({label:String(x.label||\"\").trim(),body:pBodyObj(x.body)}));\nconst paramGroups=pgExport(m);\nmodelMeta[id]={name:String(m.name||\"\").trim(),contextWindow:m.contextWindow,maxTokens:m.maxTokens,image:m.image!==false,reasoning:!!m.reasoning,efforts:pLegacyEfforts(tiers,m),tiers,defaultTier:m.defaultTier,extras:!!m.extras,extraOptions,params:paramGroups.some(g=>g.items.length),paramGroups,official:m.official,auto:m.auto};}\nvs.postMessage({type:\"save\",id:editing?.id,name,baseUrl,protocol:$(\"fProto\").value,apiKey:$(\"fKey\").value,models,modelMeta});};\n$(\"list\").onclick=e=>{if(e.target.closest&&e.target.closest(\"[data-empty-add]\"))return openForm();if(e.target.closest&&e.target.closest(\"[data-empty-scan]\")){ocOnly(\"imports\");return vs.postMessage({type:\"scan\"});}const t=e.target.closest&&e.target.closest(\"[data-del],[data-edit]\");if(!t)return;if(t.dataset.del)return vs.postMessage({type:\"remove\",id:t.dataset.del});if(t.dataset.edit)openForm(state.providers.find(p=>p.id===t.dataset.edit));};/* hark-modelui */\n";
var OC_PROV_CSS = ".ocg{margin-top:6px;display:flex;flex-direction:column;gap:4px}.ocr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 26px;gap:6px;align-items:center}.ocx3 .ocr{grid-template-columns:minmax(0,1fr) minmax(0,1.6fr) 26px}.ochd{display:flex;align-items:center;gap:8px;cursor:pointer;user-select:none}.ochd .grow{min-width:0}.ocfd{flex:none;width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;color:var(--vscode-descriptionForeground);transition:transform .15s ease}.ocfd svg{width:10px;height:10px}.ocfd.c{transform:rotate(-90deg)}.ocsn{flex:0 1 220px;min-width:60px;font-weight:600;background:transparent!important;border:1px solid transparent!important;padding:2px 6px!important;margin:0 0 0 -6px!important;color:inherit;font-size:13px}.ocsn:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.18))!important}.ocsn:focus{border-color:var(--ad-line-hover,rgba(255,255,255,.18))!important;background:var(--vscode-input-background)!important}.ocpb2{display:flex;align-items:center;gap:6px;flex:none}.ocpb2 allde-select{width:auto!important;min-width:0;height:24px;padding:0 6px!important;margin:0!important;font-size:12px}.ocpb2 .ock{width:150px!important;height:24px;margin:0!important;font-family:var(--vscode-editor-font-family,monospace);font-size:12px;padding:0 6px!important}.ocsx{flex:none;background:transparent;border:0;color:var(--vscode-descriptionForeground);cursor:pointer;width:22px;height:22px;border-radius:var(--ad-radius-s,6px)}.ocsx:hover{background:color-mix(in srgb,var(--vscode-errorForeground) 15%,transparent);color:var(--vscode-errorForeground)}.ocin{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 26px;gap:6px;align-items:center}.ocin input{width:100%;min-width:0;box-sizing:border-box;margin:0}.ocdef{font-size:11px;color:var(--vscode-descriptionForeground);display:flex;align-items:center;gap:6px}.ocdef allde-select{width:auto!important;height:22px;padding:0 4px!important;margin:0!important;font-size:12px}.ocaddc{margin-top:12px;padding-top:10px;border-top:1px dashed var(--bd);display:flex}.ocpw{position:relative;min-width:0}.ocpw input{padding-right:24px!important}.ocpb{position:absolute;top:0;right:0;bottom:0;width:26px;padding:0;margin:0;border:0;background:transparent;cursor:pointer}.ocpb:after{content:\"\";position:absolute;left:9px;top:50%;margin-top:-2px;border:4px solid transparent;border-top-color:var(--vscode-descriptionForeground)}.ocpb:hover:after{border-top-color:var(--vscode-foreground)}.ocmenu{position:absolute;left:0;right:0;top:calc(100% + 2px);z-index:3010;max-height:220px;overflow:auto;padding:4px;box-sizing:border-box;background:var(--vscode-menu-background,var(--vscode-dropdown-background,#252526));color:var(--vscode-menu-foreground,var(--vscode-foreground));border:1px solid var(--vscode-menu-border,var(--vscode-widget-border,rgba(127,127,127,.3)));border-radius:6px;box-shadow:0 4px 16px rgba(0,0,0,.35)}.ocmi{padding:4px 10px;border-radius:4px;cursor:pointer;line-height:20px;font-size:13px}.ocmi:hover{background:var(--vscode-list-hoverBackground,rgba(127,127,127,.18))}.ocmi.cur{background:var(--vscode-list-activeSelectionBackground,#04395e);color:var(--vscode-list-activeSelectionForeground,#fff)}.ocmi.used:not(.cur){opacity:.45}.ocr input:not([type=checkbox]){width:100%;min-width:0;box-sizing:border-box;margin:0}.och{font-size:11px;color:var(--vscode-descriptionForeground)}.ocx{width:26px;height:26px;padding:0;display:inline-flex;align-items:center;justify-content:center;background:transparent;border:0;color:var(--vscode-descriptionForeground);cursor:pointer;border-radius:4px}.ocx:hover{color:var(--vscode-errorForeground);background:var(--hv,rgba(127,127,127,.12))}.ocf{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px}.oca{background:transparent;border:0;padding:2px 0;color:var(--vscode-textLink-foreground);cursor:pointer;font-size:12px}.oca:hover{text-decoration:underline}.ocd{display:inline-flex!important;align-items:center;gap:6px;margin:0!important;font-size:12px;color:var(--vscode-descriptionForeground)}.ocd allde-select{min-width:90px}.ocoff{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px;color:var(--vscode-descriptionForeground)}.ocoff span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mhd{margin-top:14px;align-items:flex-end}#fModelList{margin-top:8px;display:flex;flex-direction:column;gap:6px}.mrow{border:1px solid var(--bd);border-radius:var(--r);padding:8px;background:var(--bg2)}.mrow .row{gap:6px}.mrow input{min-width:0}.mrow .ib{padding:4px 9px}.msum{margin-top:4px;padding-left:2px}.mdet{margin-top:6px}.mdet label{display:block;margin:8px 0 4px;color:var(--vscode-descriptionForeground)}.mdet .row>.grow{min-width:0}.mdet .msec{margin-top:14px;padding-top:12px;border-top:1px solid var(--bd)}.chk{display:inline-flex!important;align-items:center;gap:5px;margin:4px 12px 4px 0!important;color:var(--vscode-foreground)!important}.mdet label.sw{display:inline-block;margin:0}.chks{gap:4px 16px;flex-wrap:wrap}.form .chk input,.pk input[type=checkbox]{width:auto;flex:none;margin:0}.chk{white-space:nowrap}.mrow .msum{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pk{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;padding:24px}.pk-box{width:min(720px,96vw);max-height:min(82vh,760px);display:flex;flex-direction:column;gap:8px;background:var(--vscode-editorWidget-background,var(--vscode-editor-background));border:1px solid var(--ad-line-hover,var(--bd));border-radius:var(--ad-radius-l,12px);padding:14px;box-shadow:0 8px 32px var(--vscode-widget-shadow,rgba(0,0,0,.4))}#pkq{width:100%}.pk-bar{gap:2px}.pk-list{flex:1;min-height:120px;overflow-y:auto;overflow-x:hidden;border:1px solid var(--bd);border-radius:6px}.pk-it{display:flex!important;align-items:flex-start;gap:8px;margin:0!important;padding:6px 10px;cursor:pointer;color:var(--vscode-foreground)!important;font-size:13px;border-bottom:1px solid rgba(128,128,128,.08)}.pk-it:last-child{border-bottom:none}.pk-it:hover{background:var(--hv)}.pk-it.have{opacity:.55;cursor:default}.pk-it .ck{margin-top:3px;flex:none}.pk-main{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}.pk-id{font-family:var(--vscode-editor-font-family,monospace);font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.pk-sub{font-size:11px;line-height:1.35;opacity:.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.pk-it .tag{flex:none}.pk-cus{margin:6px}.pk-empty{padding:18px;text-align:center}.mhd{align-items:center}#fModelList{gap:4px}.mrow{padding:6px}.mrow input:not([type=checkbox]){padding:4px 8px}.mrow .msum{margin-top:3px}";
var OC_VEC_JS = "/* oc-unified-ui-v2: 矢量图标——把界面里的符号字符换成 codicon 风格的线性 SVG（不碰输入框与代码） */\n(()=>{const P={add:'<path d=\"M8 3v10M3 8h10\"/>',close:'<path d=\"M4 4l8 8M12 4l-8 8\"/>',down:'<path d=\"M4.5 6.5L8 10l3.5-3.5\"/>',up:'<path d=\"M4.5 9.5L8 6l3.5 3.5\"/>',right:'<path d=\"M6.5 4.5L10 8l-3.5 3.5\"/>',check:'<path d=\"M3 8.5l3 3 7-7\"/>',refresh:'<path d=\"M13.5 8a5.5 5.5 0 1 1-1.5-3.8\"/><path d=\"M13.5 2.4v2.4h-2.4\"/>',star:'<path d=\"M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3 4.3 13.3l.8-4.1L2 6.3l4.2-.5z\"/>',search:'<circle cx=\"7\" cy=\"7\" r=\"4.5\"/><path d=\"M10.5 10.5l3 3\"/>',ext:'<path d=\"M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5\"/>'};\nconst MAP={'＋':'add','✕':'close','▾':'down','▴':'up','▸':'right','✓':'check','★':'star','⌕':'search','↗':'ext','↻':'refresh'};const RE=/(＋|✕|▾|▴|▸|✓|★|⌕|↗|↻)/u;\nconst SKIP='textarea,input,select,allde-select,option,script,style,svg,pre,code,.no-vec';\nconst icon=n=>{const s=document.createElement('span');s.className='oc-vi oc-vi-'+n;s.setAttribute('aria-hidden','true');s.innerHTML='<svg viewBox=\"0 0 16 16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.3\" stroke-linecap=\"round\" stroke-linejoin=\"round\">'+P[n]+'</svg>';return s};\nconst fixText=node=>{if(!node||node.nodeType!==3||!node.isConnected||!RE.test(node.nodeValue))return;if(node.parentElement&&node.parentElement.closest(SKIP))return;let t=node.nodeValue;const f=document.createDocumentFragment();let m;while((m=t.match(RE))){const b=t.slice(0,m.index).replace(/\\s+$/,'');if(b)f.append(b+' ');f.append(icon(MAP[m[1]]));t=t.slice(m.index+m[0].length).replace(/^\\s+/,'');if(t)t=' '+t}if(t)f.append(t);node.replaceWith(f)};\nconst fix=root=>{if(!root||!root.isConnected)return;if(root.nodeType===3){fixText(root);return;}if(root.nodeType!==1)return;if(root.closest&&root.closest(SKIP))return;const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>RE.test(n.nodeValue)&&!(n.parentElement&&n.parentElement.closest(SKIP))?1:2});const ns=[];while(w.nextNode())ns.push(w.currentNode);for(const node of ns)fixText(node)};\nconst dirty=new Set();let q=false;const flush=()=>{q=false;const batch=[];for(const n of dirty){if(!n||!n.isConnected)continue;let cov=false;for(let p=n.parentElement;p;p=p.parentElement){if(dirty.has(p)){cov=true;break;}}if(!cov)batch.push(n);}dirty.clear();for(const n of batch)fix(n);};\nconst queue=n=>{if(!n||(n.nodeType!==1&&n.nodeType!==3))return;dirty.add(n);if(!q){q=true;requestAnimationFrame(flush);}};\nconst start=()=>{fix(document.body);new MutationObserver(recs=>{for(const m of recs){if(m.type==='characterData'){queue(m.target);}else if(m.type==='childList'){for(const a of m.addedNodes)queue(a);}}}).observe(document.body,{childList:true,subtree:true,characterData:true})};\nif(document.body)start();else document.addEventListener('DOMContentLoaded',start)})();";
OC_VEC_JS += "\n" + "(function defineAlldeSelect(){if(typeof customElements===\"undefined\"||customElements.get(\"allde-select\"))return;const NS=\"http://www.w3.org/2000/svg\";const getNonce=()=>{const el=document.querySelector(\"style[nonce],script[nonce]\");return el?(el.nonce||el.getAttribute(\"nonce\")||\"\"):\"\";};const mkStyle=css=>{const st=document.createElement(\"style\");const n=getNonce();if(n)st.setAttribute(\"nonce\",n);st.textContent=css;return st;};const mkSvg=(vb,d,cls,sw)=>{const s=document.createElementNS(NS,\"svg\");s.setAttribute(\"viewBox\",vb);s.setAttribute(\"fill\",\"none\");s.setAttribute(\"aria-hidden\",\"true\");if(cls)s.setAttribute(\"class\",cls);const p=document.createElementNS(NS,\"path\");p.setAttribute(\"d\",d);p.setAttribute(\"stroke\",\"currentColor\");p.setAttribute(\"stroke-width\",sw||\"1.4\");p.setAttribute(\"stroke-linecap\",\"round\");p.setAttribute(\"stroke-linejoin\",\"round\");s.appendChild(p);return s;};const ensureStyle=()=>{if(document.getElementById(\"oc-themed-select-global-style\"))return;const st=mkStyle(\".oc-themed-select-menu{position:fixed;z-index:2147483000;box-sizing:border-box;padding:4px;border-radius:8px;font-size:12px;line-height:1.4;max-height:300px;overflow-y:auto;overflow-x:hidden;background:var(--vscode-dropdown-background,var(--vscode-editorWidget-background,#252526));color:var(--vscode-dropdown-foreground,var(--vscode-foreground,#cccccc));border:1px solid var(--vscode-dropdown-border,var(--vscode-widget-border,rgba(128,128,128,.35)));font-family:var(--vscode-font-family,system-ui,sans-serif);box-shadow:0 8px 24px var(--vscode-widget-shadow,rgba(0,0,0,.38));outline:none;user-select:none}.oc-themed-select-item{display:flex;align-items:center;gap:6px;min-height:26px;padding:3px 10px 3px 6px;border-radius:5px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background 80ms ease}.oc-themed-select-item:hover,.oc-themed-select-item.active{background:var(--vscode-list-hoverBackground,rgba(255,255,255,.08))}.oc-themed-select-item.selected{color:var(--vscode-textLink-foreground,#4f8cff);font-weight:500}.oc-themed-select-item.disabled{opacity:.45;cursor:default;pointer-events:none}.oc-themed-select-check{flex:none;width:12px;height:12px;display:inline-flex;align-items:center;justify-content:center;opacity:0}.oc-themed-select-item.selected .oc-themed-select-check{opacity:1}.oc-themed-select-label{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}.oc-themed-select-group{padding:6px 8px 2px;font-size:11px;font-weight:600;color:var(--vscode-descriptionForeground,#8c959f);pointer-events:none}\");st.id=\"oc-themed-select-global-style\";(document.head||document.documentElement).appendChild(st);};let activeMenu=null,activeOwner=null,cleanup=null;const closeMenu=()=>{if(cleanup){const f=cleanup;cleanup=null;f();}if(activeMenu){activeMenu.remove();activeMenu=null;}if(activeOwner){activeOwner.classList.remove(\"oc-ts-open\");activeOwner._btn?.setAttribute(\"aria-expanded\",\"false\");activeOwner=null;}};class AlldeSelect extends HTMLElement{static formAssociated=true;static get observedAttributes(){return[\"disabled\",\"aria-label\"];}constructor(){super();this._hasValue=false;this._value=\"\";const root=this.attachShadow({mode:\"open\"});const st=mkStyle(\":host{display:inline-flex;align-items:center;position:relative;box-sizing:border-box;cursor:pointer;user-select:none;min-width:0;vertical-align:middle}:host([hidden]){display:none!important}:host([disabled]){opacity:.5;pointer-events:none}.btn{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;height:100%;min-width:0;color:inherit;font:inherit;line-height:inherit;cursor:inherit;text-align:left}.lbl{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.caret{flex:none;width:12px;height:12px;opacity:.72;transition:transform .12s ease}:host(.oc-ts-open) .caret{transform:rotate(180deg)}slot{display:none!important}\");const btn=document.createElement(\"button\");btn.type=\"button\";btn.className=\"btn\";btn.setAttribute(\"aria-haspopup\",\"listbox\");btn.setAttribute(\"aria-expanded\",\"false\");const lbl=document.createElement(\"span\");lbl.className=\"lbl\";const caret=mkSvg(\"0 0 12 12\",\"M3 4.5L6 7.5L9 4.5\",\"caret\",\"1.35\");btn.append(lbl,caret);const slot=document.createElement(\"slot\");root.append(st,btn,slot);this._btn=btn;this._lbl=lbl;this._mo=new MutationObserver(()=>this._sync());slot.addEventListener(\"slotchange\",()=>this._sync());btn.addEventListener(\"click\",ev=>{ev.preventDefault();ev.stopPropagation();if(!this.disabled){if(activeOwner===this)closeMenu();else this._open();}});btn.addEventListener(\"keydown\",ev=>{if(!this.disabled&&(ev.key===\"Enter\"||ev.key===\" \"||ev.key===\"ArrowDown\"||ev.key===\"ArrowUp\")){ev.preventDefault();ev.stopPropagation();if(activeOwner!==this)this._open();}});}connectedCallback(){for(const p of[\"value\",\"selectedIndex\",\"disabled\"]){if(Object.prototype.hasOwnProperty.call(this,p)){const v=this[p];delete this[p];this[p]=v;}}this._mo.observe(this,{childList:true,subtree:true,characterData:true,attributes:true});this._syncAttrs();this._sync();}disconnectedCallback(){this._mo.disconnect();if(activeOwner===this)closeMenu();}attributeChangedCallback(){this._syncAttrs();}_syncAttrs(){this._btn.disabled=this.hasAttribute(\"disabled\");const al=this.getAttribute(\"aria-label\");if(al!=null)this._btn.setAttribute(\"aria-label\",al);}_opts(){return Array.from(this.querySelectorAll(\"option\"));}_oval(o){return o.hasAttribute(\"value\")?(o.getAttribute(\"value\")??\"\"):(o.textContent||\"\").trim();}_sync(){const opts=this._opts();if(!opts.length){this._lbl.textContent=\"\";return;}let cur=this._hasValue?opts.find(o=>this._oval(o)===this._value):null;if(!cur){cur=opts.find(o=>o.hasAttribute(\"selected\"))||opts.find(o=>!o.hasAttribute(\"disabled\"))||opts[0];if(cur)this._value=this._oval(cur);}this._lbl.textContent=cur?(cur.textContent||\"\").trim():\"\";}get options(){return this._opts();}get length(){return this._opts().length;}get value(){if(!this._hasValue&&this._opts().length)this._sync();return this._value;}set value(v){this._value=v==null?\"\":String(v);this._hasValue=true;this._sync();}get selectedIndex(){const opts=this._opts();const v=this.value;return opts.findIndex(o=>this._oval(o)===v);}set selectedIndex(i){const opts=this._opts();if(i>=0&&i<opts.length)this.value=this._oval(opts[i]);}get disabled(){return this.hasAttribute(\"disabled\");}set disabled(v){if(v)this.setAttribute(\"disabled\",\"\");else this.removeAttribute(\"disabled\");}focus(o){this._btn.focus(o);}_pick(opt){closeMenu();if(!opt||opt.hasAttribute(\"disabled\"))return;const nv=this._oval(opt),ch=this.value!==nv;this.value=nv;if(ch){this.dispatchEvent(new Event(\"input\",{bubbles:true}));this.dispatchEvent(new Event(\"change\",{bubbles:true}));}this._btn.focus();}_open(){closeMenu();ensureStyle();const opts=this._opts();if(!opts.length)return;const menu=document.createElement(\"div\");menu.className=\"oc-themed-select-menu\";menu.setAttribute(\"role\",\"listbox\");const items=[];let idx=-1;const curVal=this.value;const setAct=n=>{if(!items.length)return;let i=((n%items.length)+items.length)%items.length;for(let s=0;s<items.length;s++){if(!items[i].disabled)break;i=(i+1)%items.length;}if(idx>=0&&items[idx])items[idx].el.classList.remove(\"active\");idx=i;items[idx]?.el.classList.add(\"active\");items[idx]?.el.scrollIntoView({block:\"nearest\"});};const addOpt=opt=>{const isSel=this._oval(opt)===curVal,isDis=opt.hasAttribute(\"disabled\");const row=document.createElement(\"div\");row.className=\"oc-themed-select-item\"+(isSel?\" selected\":\"\")+(isDis?\" disabled\":\"\");row.setAttribute(\"role\",\"option\");row.setAttribute(\"aria-selected\",isSel?\"true\":\"false\");const chk=document.createElement(\"span\");chk.className=\"oc-themed-select-check\";chk.appendChild(mkSvg(\"0 0 12 12\",\"M2.5 6.2L5 8.7L9.5 3.5\",\"\",\"1.6\"));const lbl=document.createElement(\"span\");lbl.className=\"oc-themed-select-label\";lbl.textContent=(opt.textContent||\"\").trim();row.append(chk,lbl);const myIdx=items.length;items.push({el:row,opt,disabled:isDis});if(isSel)idx=myIdx;row.addEventListener(\"mouseenter\",()=>{if(!isDis)setAct(myIdx);});row.addEventListener(\"mousedown\",ev=>{ev.preventDefault();ev.stopPropagation();if(!isDis)this._pick(opt);});menu.appendChild(row);};for(const ch of Array.from(this.children)){if(ch.tagName===\"OPTGROUP\"){const g=document.createElement(\"div\");g.className=\"oc-themed-select-group\";g.textContent=ch.getAttribute(\"label\")||\"\";menu.appendChild(g);for(const o of Array.from(ch.children))if(o.tagName===\"OPTION\")addOpt(o);}else if(ch.tagName===\"OPTION\")addOpt(ch);}const rect=this.getBoundingClientRect(),vw=window.innerWidth||800,vh=window.innerHeight||600;menu.style.minWidth=Math.max(Math.round(rect.width),120)+\"px\";menu.style.maxWidth=Math.min(440,Math.max(220,vw-16))+\"px\";document.body.appendChild(menu);const mw=menu.offsetWidth,mh=menu.offsetHeight;menu.style.left=Math.max(6,Math.min(rect.left,vw-mw-6))+\"px\";menu.style.top=(rect.bottom+4+mh>vh&&rect.top-4-mh>6)?(rect.top-4-mh)+\"px\":Math.min(rect.bottom+4,Math.max(6,vh-mh-6))+\"px\";activeMenu=menu;activeOwner=this;this.classList.add(\"oc-ts-open\");this._btn.setAttribute(\"aria-expanded\",\"true\");setAct(idx>=0?idx:0);const onDown=ev=>{const p=ev.composedPath?ev.composedPath():[ev.target];if(!p.includes(menu)&&!p.includes(this))closeMenu();};const onKey=ev=>{if(ev.key===\"Escape\"){ev.preventDefault();ev.stopPropagation();closeMenu();this._btn.focus();}else if(ev.key===\"ArrowDown\"){ev.preventDefault();ev.stopPropagation();setAct(idx+1);}else if(ev.key===\"ArrowUp\"){ev.preventDefault();ev.stopPropagation();setAct(idx-1);}else if(ev.key===\"Enter\"||ev.key===\" \"){ev.preventDefault();ev.stopPropagation();if(idx>=0&&items[idx]&&!items[idx].disabled)this._pick(items[idx].opt);}else if(ev.key===\"Tab\")closeMenu();};const onScroll=ev=>{if(ev.target&&menu.contains(ev.target))return;closeMenu();};document.addEventListener(\"mousedown\",onDown,true);document.addEventListener(\"keydown\",onKey,true);document.addEventListener(\"scroll\",onScroll,true);window.addEventListener(\"blur\",closeMenu);window.addEventListener(\"resize\",closeMenu);cleanup=()=>{document.removeEventListener(\"mousedown\",onDown,true);document.removeEventListener(\"keydown\",onKey,true);document.removeEventListener(\"scroll\",onScroll,true);window.removeEventListener(\"blur\",closeMenu);window.removeEventListener(\"resize\",closeMenu);};}}customElements.define(\"allde-select\",AlldeSelect);})();";
var OC_MODELUI_CSS = /* vs-minimalist-vector-20261130 + allde-ui-unify-20261220 */ `
:root{--r:var(--ad-radius-l,12px);--bd:var(--ad-line-subtle,color-mix(in srgb,var(--vscode-foreground) 7%,transparent));--bg2:var(--ad-bg-1,color-mix(in srgb,var(--vscode-foreground) 3.8%,var(--vscode-editor-background)));--hv:var(--ad-bg-hover,color-mix(in srgb,var(--vscode-foreground) 6.5%,transparent))}
body{padding:14px 20px 30px;max-width:1180px;margin:0 auto}
button{border-radius:var(--ad-radius-s,6px);padding:0 12px;height:30px;font-size:12.5px;line-height:1;gap:5px}
button.sm{height:24px;padding:0 9px;font-size:11.5px;border-radius:var(--ad-radius-s,6px)}
select,allde-select,input[type=text],input[type=password],input[type=number],input:not([type]),textarea{border-radius:var(--ad-radius-s,6px);padding:0 10px;height:32px;font-size:12.5px}
textarea{height:auto;padding:7px 10px}
.tag,.pill,.chip{border-radius:var(--ad-radius-s,6px)!important}
.card{border-radius:var(--ad-radius-l,12px);padding:14px 16px;box-shadow:none}
#toast{border-radius:var(--ad-radius-m,8px)}

.vs-topbar{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:8px;min-height:38px;padding:0 14px;margin:0;border-bottom:1px solid var(--bd);background:color-mix(in srgb,var(--vscode-editor-background) 92%,transparent);backdrop-filter:blur(14px);flex-wrap:wrap}
.vs-tabs{display:inline-flex;align-items:stretch;gap:2px;padding:0;border:0;border-radius:0;background:transparent;height:38px}
.vs-tab{position:relative;height:38px!important;min-height:38px!important;padding:0 10px!important;border:0!important;border-radius:0!important;background:transparent!important;color:var(--vscode-descriptionForeground);font-size:12.5px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;gap:6px;transition:color var(--ad-ease,80ms ease-out)}
.vs-tab:after{content:"";position:absolute;left:8px;right:8px;bottom:0;height:2px;border-radius:2px;background:var(--ad-accent,var(--vscode-button-background,var(--vscode-focusBorder)));transform:scaleX(0);transition:transform .16s cubic-bezier(.2,0,0,1)}
.vs-tab:hover{color:var(--vscode-foreground);background:transparent!important}
.vs-tab.on{background:transparent!important;color:var(--vscode-foreground)!important;font-weight:600;box-shadow:none}
.vs-tab.on:after{transform:scaleX(1)}
.vs-cnt{font-size:11px;line-height:16px;padding:0 6px;border-radius:999px;background:color-mix(in srgb,var(--vscode-foreground) 8%,transparent);color:var(--vscode-descriptionForeground);font-variant-numeric:tabular-nums}
.vs-tab.on .vs-cnt{background:color-mix(in srgb,var(--ad-accent,var(--vscode-button-background)) 16%,transparent);color:var(--vscode-foreground)}

.vs-search{position:relative;display:inline-flex;align-items:center;flex:0 1 230px;max-width:260px;min-width:130px;margin:0 0 0 auto}
.vs-search>svg{position:absolute;left:8px;width:13px;height:13px;color:var(--vscode-descriptionForeground);pointer-events:none}
.vs-search>input{width:100%;height:26px!important;min-height:26px!important;padding:0 24px 0 26px;font-size:12px;border-radius:var(--ad-radius-s,6px)}
.vs-clear{position:absolute;right:3px;width:18px;height:18px;min-height:18px!important;padding:0!important;border:0!important;background:transparent!important;color:var(--vscode-descriptionForeground);border-radius:var(--ad-radius-s,6px)}
.vs-clear:hover{color:var(--vscode-foreground);background:var(--hv)!important}

.vs-acts{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
body:not([data-page="groups"]):not([data-page="providers"]) .vs-acts{margin-left:auto}
.vs-btn{height:26px!important;min-height:26px!important;padding:0 10px;border-radius:var(--ad-radius-s,6px);display:inline-flex;align-items:center;gap:5px;font-size:12px;white-space:nowrap}
.vs-btn svg{width:13.5px;height:13.5px;flex:none}

.vs-sec{margin-bottom:16px}
.vs-sec-hd{display:flex;align-items:center;gap:6px;margin:0 0 8px;padding:0 2px;min-height:22px}
.vs-sec-ic{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;color:var(--vscode-descriptionForeground)}
.vs-sec-ic svg{width:14px;height:14px}
.vs-sec-t{font-size:12.5px;font-weight:600;color:var(--vscode-foreground);letter-spacing:.01em}
.vs-sec-cnt{font-size:11px;line-height:16px;padding:0 6px;border-radius:999px;background:color-mix(in srgb,var(--vscode-foreground) 8%,transparent);color:var(--vscode-descriptionForeground);font-variant-numeric:tabular-nums}

#list{border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-l,12px);overflow:hidden;background:var(--bg2);transition:border-color var(--ad-ease,80ms ease-out)}
#list:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.18))}
.mu-row{display:flex;align-items:flex-start;gap:10px;padding:11px 14px;cursor:pointer;border-top:1px solid var(--bd);transition:background-color var(--ad-ease,80ms ease-out)}
.mu-row:first-child{border-top:0}
.mu-row:hover{background:var(--hv)}
.mu-row.active{background:var(--ad-bg-selected,var(--hv));box-shadow:inset 2.5px 0 0 var(--ad-accent,var(--vscode-focusBorder))}
.mu-ic{width:30px;height:30px;border-radius:var(--ad-radius-m,8px);border:1px solid transparent;background:var(--ad-bg-2,var(--vscode-editor-background));color:var(--vscode-icon-foreground,var(--vscode-foreground));display:grid;place-items:center;flex:none;margin-top:1px}
.mu-ic svg{width:15px;height:15px;opacity:.88}
.mu-main{flex:1;min-width:0}
.mu-t{display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap}
.mu-t .name{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mu-badge{font-size:11px;line-height:17px;padding:0 6px;border-radius:var(--ad-radius-s,6px);border:1px solid transparent;background:color-mix(in srgb,var(--vscode-foreground) 6.5%,transparent);color:var(--vscode-descriptionForeground);white-space:nowrap;flex:none}
.mu-badge.key-ok{border-color:transparent;color:var(--vscode-testing-iconPassed,#73c991);background:color-mix(in srgb,var(--vscode-testing-iconPassed,#73c991) 12%,transparent)}
.mu-badge.warn{background:color-mix(in srgb,var(--vscode-editorWarning-foreground,#cca700) 12%,transparent);color:var(--vscode-editorWarning-foreground,#cca700);border-color:transparent}
.mu-url{font-family:var(--vscode-editor-font-family);font-size:11.5px;color:var(--vscode-descriptionForeground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
.mu-models{display:flex;align-items:center;gap:5px;margin-top:6px;overflow:hidden;flex-wrap:wrap}
.mu-cnt{font-size:11.5px;color:var(--vscode-descriptionForeground);margin-right:2px;flex:none}
.mu-chip{font-family:var(--vscode-editor-font-family);font-size:11px;line-height:18px;padding:0 7px;border-radius:var(--ad-radius-s,6px);background:var(--ad-bg-canvas,var(--vscode-editor-background));border:1px solid transparent;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px;flex:none}
.mu-more{color:var(--vscode-descriptionForeground);flex:none;font-size:11px;padding:0 3px}
.mu-acts2{display:flex;gap:3px;opacity:.72;transition:opacity var(--ad-ease,80ms ease-out);flex:none;align-self:center}
.mu-row:hover .mu-acts2,.mu-row:focus-within .mu-acts2{opacity:1}
.mu-ib{width:28px;height:28px;min-width:0!important;padding:0!important;display:grid!important;place-items:center;background:transparent!important;border:1px solid transparent!important;border-radius:var(--ad-radius-s,6px)!important;color:var(--vscode-icon-foreground,var(--vscode-foreground))!important;transition:background-color var(--ad-ease,80ms ease-out),border-color var(--ad-ease,80ms ease-out)!important}
.mu-ib:hover{background:var(--hv)!important;border-color:var(--ad-line-hover,rgba(255,255,255,.18))!important}
.mu-ib.danger:hover{color:var(--vscode-errorForeground,#f14c4c)!important}
.mu-ib svg{width:15px;height:15px;pointer-events:none}

.vs-empty{padding:28px 16px;text-align:center;color:var(--vscode-descriptionForeground);display:flex;flex-direction:column;align-items:center;gap:5px}
.vs-empty-ic{width:34px;height:34px;border-radius:var(--ad-radius-m,8px);border:1px solid transparent;background:var(--ad-bg-2,var(--vscode-editor-background));display:grid;place-items:center;margin-bottom:4px;color:var(--vscode-descriptionForeground)}
.vs-empty-ic svg{width:17px;height:17px}
.vs-empty-t{font-size:13px;font-weight:600;color:var(--vscode-foreground)}
.vs-empty-s{font-size:12px;color:var(--vscode-descriptionForeground);max-width:420px}
.vs-empty-acts{display:flex;gap:8px;margin-top:8px}
.vs-empty-bar{display:flex;align-items:center;gap:8px;padding:10px 14px;border:1px solid transparent;border-radius:var(--ad-radius-m,8px);background:var(--bg2);font-size:12px;color:var(--vscode-descriptionForeground)}
.vs-empty-bar-ic{display:inline-flex;width:15px;height:15px;color:var(--vscode-descriptionForeground);flex:none}
.vs-empty-bar-ic svg{width:15px;height:15px}
`;
var OC_MODELUI2_CSS = `/* vs-form-grid-fix-20261130 + allde-ui-unify */
#form{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:14px;row-gap:8px;padding:13px 15px!important;border-radius:var(--ad-radius-l,12px)!important;margin-bottom:14px}
#form.hidden{display:none!important}
#form>.f-hd{grid-column:1 / -1;display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1px solid var(--bd);margin-bottom:2px}
#form>#formTitle,#form .f-hd #formTitle{font-size:13px;font-weight:600;margin:0}
#form>.f-cell{display:flex;flex-direction:column;gap:4px;min-width:0}
#form>.f-cell>label{font-size:11.5px;color:var(--vscode-descriptionForeground);margin:0!important}
#form>.f-cell>input,#form>.f-cell>allde-select{width:100%!important}
#fUrl{font-family:var(--vscode-editor-font-family)}
#form>.mhd{grid-column:1 / -1;margin:8px 0 2px!important;align-items:center;padding:0;gap:8px}
#form>.mhd .name{font-size:12px;font-weight:600;color:var(--vscode-foreground)}
#form>#fModelList{grid-column:1 / -1;border:1px solid var(--bd);border-radius:var(--ad-radius-m,8px);overflow:hidden;background:var(--vscode-editor-background)}
#form>.f-foot{grid-column:1 / -1;position:sticky;bottom:0;margin-top:6px!important;padding-top:10px;border-top:1px solid var(--bd);background:inherit;justify-content:flex-end;gap:8px}
#fFetch{background:var(--ad-bg-2,var(--vscode-editor-background))!important;border:1px solid transparent!important;color:var(--vscode-foreground)!important;padding:0 10px!important;height:30px}#fFetch:hover{background:var(--hv)!important;border-color:var(--ad-line-hover,rgba(255,255,255,.18))!important}
#fModelList>.mrow{border:0!important;border-top:1px solid var(--bd)!important;border-radius:0!important;margin:0!important;padding:4px 6px 4px 8px!important;background:transparent!important;box-shadow:none!important}
#fModelList>.mrow:first-child{border-top:0!important}#fModelList>.mrow:hover{background:var(--hv)!important}
#fModelList>.mrow>.row{gap:6px!important;align-items:center}
#fModelList>.mrow>.row>input{background:transparent!important;border-color:transparent!important;height:25px}
#fModelList>.mrow>.row>input:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.18))!important}#fModelList>.mrow>.row>input:focus{background:var(--vscode-input-background)!important;border-color:var(--ad-line-hover,rgba(255,255,255,.18))!important}
#fModelList>.mrow>.row>input[data-mf="id"]{font-family:var(--vscode-editor-font-family);font-size:12px}
#fModelList>.mrow>.row>input[data-mf="name"]{color:var(--vscode-descriptionForeground)}
#fModelList .ib{width:24px!important;height:24px!important;min-width:0!important;padding:0!important;background:transparent!important;border:0!important;border-radius:var(--ad-radius-s,6px)!important;color:var(--vscode-icon-foreground,var(--vscode-foreground))!important;opacity:.75}
#fModelList .ib:hover{opacity:1;background:var(--vscode-toolbar-hoverBackground,var(--hv))!important}#fModelList .ib.danger:hover{color:var(--vscode-errorForeground,#f14c4c)!important}
#fModelList .msum{font-size:11px;padding:0 8px 3px!important;margin:0!important}
#fModelList .mdet{margin:6px 0 4px!important;padding:10px 12px!important;border-radius:var(--ad-radius-m,8px);background:color-mix(in srgb,var(--vscode-foreground) 3.5%,transparent);border:1px solid var(--bd)!important}
#fModelList .mdet label{font-size:11.5px;color:var(--vscode-descriptionForeground)}
#fModelList .msec{margin-top:10px!important;padding-top:8px!important;border-top:1px solid var(--bd)!important}
#groups>.card{border-radius:var(--ad-radius-l,12px)!important;padding:11px 14px!important;margin-bottom:8px!important}
#groups .gnew input{height:30px}
.vs-topbar{gap:8px;padding:0 14px}.vs-tabs{border:0;padding:0;background:transparent;flex-wrap:wrap;gap:2px}
.vs-tabs .vs-tab{height:38px!important;padding:0 10px!important;border-radius:0!important}
.vs-tabs .vs-tab.on{box-shadow:none;background:none!important;color:var(--vscode-foreground)!important}
body:not([data-page="groups"]) #gNew,body:not([data-page="providers"]) :is(#add,#scan),
body:not([data-page="groups"]):not([data-page="providers"]) .vs-search,
body:not([data-page="providers"]) :is(#form,#imports),body[data-page="providers"]:has(#form:not(.hidden),#imports:not(.hidden)) :is(#provSec,#arenaBanner),
body:not([data-page="providers"]):not([data-page="insights"]) #arenaBanner,.vs-sec-hd{display:none!important}
#list .mu-row{display:flex;align-items:center;gap:14px;padding:14px 16px}
#list .mu-main{flex:1;min-width:0}.mu-summary{display:grid;gap:4px;flex:0 1 25%;min-width:0;font-size:12px}
.mu-summary small,.agent-line small{font-size:12px;color:var(--vscode-descriptionForeground);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#list .mu-acts2{opacity:1}.mu-url{margin:4px 0 0}.catalog-bar{grid-column:1/-1;display:flex;gap:8px}.catalog-bar input{flex:1;min-width:0}.catalog-bar allde-select{max-width:40%}
.agent-summary{color:var(--vscode-descriptionForeground);padding:0 0 12px}
.agent-line strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agent-line{display:grid!important;justify-content:stretch;grid-template-columns:minmax(0,1fr) auto auto;text-align:left;gap:6px 14px;width:100%;height:auto;padding:14px;background:var(--bg2)!important;border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-l,12px);margin-bottom:8px;transition:background-color 80ms ease-out,border-color 80ms ease-out}
.agent-line small{grid-column:1/3}.agent-line b{grid-row:1/3;grid-column:3;color:var(--vscode-textLink-foreground)}.agent-line:hover{background:var(--hv)!important;border-color:var(--ad-line-hover,rgba(255,255,255,.18))}
@media (max-width:680px){#form{grid-template-columns:1fr}#list .mu-row{gap:8px;padding:10px}#list .mu-ic,.mu-summary small{display:none}.mu-summary{flex-basis:auto}.vs-topbar{gap:6px}.vs-tabs{width:100%}.vs-tabs .vs-tab{padding:0 6px!important}}
`;
var OC_MODELUI3_CSS = `/* vs-duty-and-details-20261130 + allde-ui-unify */
#fModelList>.muted{padding:16px 12px!important;text-align:center;font-size:12px;color:var(--vscode-descriptionForeground)}
#duty>.card{border-radius:var(--ad-radius-l,12px)!important;padding:10px 14px!important;margin-bottom:8px!important;transition:background-color 80ms ease-out,border-color 80ms ease-out}
#duty>.card.duty-in-use{border-color:color-mix(in srgb,var(--vscode-editorWarning-foreground,#cca700) 45%,var(--bd))!important;background:var(--bg2)!important;box-shadow:inset 2px 0 0 var(--vscode-editorWarning-foreground,#cca700)}
#duty .duty-row{display:flex;align-items:center;gap:10px;flex-wrap:nowrap;min-width:0}
#duty .duty-row>.name{flex:none;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#duty .duty-info{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:7px;overflow:hidden;white-space:nowrap;font-size:12px;color:var(--vscode-descriptionForeground)}
#duty .duty-badge{flex:none;display:inline-flex;align-items:center;gap:5px;padding:0 7px;border-radius:var(--ad-radius-s,6px);border:1px solid var(--bd);font-size:11px;line-height:17px;background:var(--vscode-editor-background);color:var(--vscode-descriptionForeground)}
#duty .card.duty-in-use .duty-badge{border-color:color-mix(in srgb,var(--vscode-editorWarning-foreground,#cca700) 45%,transparent);color:var(--vscode-editorWarning-foreground,#cca700);font-weight:600}
#duty .duty-dot{width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}
#duty .duty-where{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--vscode-foreground);opacity:.92}
#duty .duty-extra{flex:none;font-size:11px;color:var(--vscode-descriptionForeground)}
#duty .duty-acts{flex:none;display:inline-flex;align-items:center;gap:6px}
`;
var OC_UI_CSS = "/* allde-ui-unify-20261221: single canonical modal stylesheet */\n.oc-spin{display:inline-block;width:11px;height:11px;margin-right:6px;vertical-align:-1px;border:1.6px solid currentColor;border-right-color:transparent;border-radius:50%;animation:oc-spin .75s linear infinite;box-sizing:border-box}@keyframes oc-spin{to{transform:rotate(360deg)}}:root{--r:var(--ad-radius-l,12px);--bd:var(--ad-line-subtle,color-mix(in srgb,var(--vscode-foreground) 7%,transparent));--stroke:var(--ad-surface-stroke,color-mix(in srgb,var(--vscode-foreground) 5.5%,transparent));--bg2:var(--ad-bg-1,color-mix(in srgb,var(--vscode-foreground) 3.8%,var(--vscode-editor-background)));--hv:var(--ad-bg-hover,color-mix(in srgb,var(--vscode-foreground) 6.5%,transparent));--ease:cubic-bezier(.2,0,0,1);--flyout:cubic-bezier(.16,1,.3,1);--fast:140ms;--mid:.18s}\n*{box-sizing:border-box}body{font-family:var(--vscode-font-family,\"Segoe UI Variable Text\",\"Segoe UI\",\"HarmonyOS Sans SC\",\"Microsoft YaHei UI\",system-ui,sans-serif);font-size:var(--vscode-font-size,13px);line-height:1.5;color:var(--vscode-foreground);background:var(--vscode-editor-background);margin:0;padding:20px 28px 48px;-webkit-font-smoothing:antialiased}\nsvg{width:16px;height:16px;flex:none}\n.hd{display:flex;gap:14px;align-items:center;margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid var(--bd)}.hd-ic{width:40px;height:40px;border-radius:var(--ad-radius-m,8px);border:1px solid var(--stroke);display:grid;place-items:center;background:var(--bg2);color:var(--vscode-foreground)}.hd-ic svg{width:20px;height:20px}\nh1{font-size:19px;font-weight:600;margin:0;letter-spacing:0}.sub{color:var(--vscode-descriptionForeground);margin:2px 0 0;font-size:12px}\nbody>h1{margin-bottom:2px}body>.sub{margin-bottom:14px}\n.bar,.toolbar,.sec{display:flex;gap:8px;align-items:center;margin-bottom:12px;flex-wrap:wrap}.sec{margin:16px 0 8px}.sec-t{font-weight:600}\nbutton{font:inherit;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid transparent;border-radius:var(--ad-radius-s,6px);padding:0 12px;min-height:28px;line-height:16px;cursor:pointer;background:var(--ad-bg-2,color-mix(in srgb,var(--vscode-foreground) 7.5%,var(--vscode-editor-background)));color:var(--vscode-foreground);transition:background-color var(--fast) var(--ease),border-color var(--fast) var(--ease),color var(--fast) var(--ease),opacity var(--mid) var(--ease),transform 115ms var(--ease)}\nbutton:hover{background:color-mix(in srgb,var(--vscode-foreground) 11%,var(--vscode-editor-background));border-color:var(--ad-line-hover,rgba(255,255,255,.15))}button:not(:disabled):not(.vs-tab):not(.tile):active{transform:scale(.984)}button:focus{outline:none}button:focus-visible{outline:1px solid var(--ad-line-hover,rgba(255,255,255,.15));outline-offset:1px}\nbutton.primary{background:var(--vscode-button-background);color:var(--vscode-button-foreground);border-color:transparent}button.primary:hover{background:var(--vscode-button-hoverBackground);border-color:transparent}\nbutton.ghost{background:transparent;border-color:transparent;color:var(--vscode-descriptionForeground);opacity:1}button.ghost:hover{background:var(--hv);border-color:var(--ad-line-hover,rgba(255,255,255,.15));color:var(--vscode-foreground)}button.ghost.link{color:var(--vscode-textLink-foreground)}button.sm{min-height:25px;padding:0 9px;font-size:12px}button.icon{padding:3px;min-height:26px;width:26px;justify-content:center}\nbutton.danger{color:var(--vscode-errorForeground)}button.danger:hover{background:color-mix(in srgb,var(--vscode-errorForeground) 12%,transparent);border-color:color-mix(in srgb,var(--vscode-errorForeground) 32%,transparent)}button:disabled{opacity:.45;cursor:default;pointer-events:none}\n.card{border:1px solid var(--stroke);border-radius:var(--r);padding:14px 16px;margin-bottom:10px;background:var(--bg2);transition:border-color var(--fast) var(--ease),background-color var(--fast) var(--ease)}.card:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.15))}.card.active{background:var(--ad-bg-selected,var(--bg2));box-shadow:inset 2.5px 0 0 var(--ad-accent,var(--vscode-focusBorder))}\n.card.list{padding:4px;overflow:hidden;background:var(--bg2)}\n.row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.grow{flex:1;min-width:0}\n.name{font-weight:600}.muted{color:var(--vscode-descriptionForeground);font-size:12px;word-break:break-all}.clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}\n.tag,.pill{font-size:11.5px;line-height:18px;padding:1px 8px;border-radius:var(--ad-radius-s,6px);background:color-mix(in srgb,var(--vscode-foreground) 7.5%,transparent);color:var(--vscode-descriptionForeground);white-space:nowrap}\nselect,allde-select,input[type=text],input[type=password],input[type=number],input:not([type]),textarea{font:inherit;font-size:12.5px;color:var(--vscode-input-foreground,var(--vscode-foreground));background:var(--ad-bg-input,color-mix(in srgb,var(--vscode-foreground) 4.5%,var(--vscode-editor-background)));border:1px solid var(--stroke);border-radius:var(--ad-radius-s,6px);padding:4px 10px;min-height:30px;transition:border-color var(--fast) var(--ease),background-color var(--fast) var(--ease)}\n.card :is(input:not([type=checkbox],[type=radio]),allde-select,textarea){background:var(--ad-bg-canvas,var(--vscode-editor-background))}\nselect:hover,allde-select:hover,input[type=text]:hover,input[type=password]:hover,input[type=number]:hover,input:not([type]):hover,textarea:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.15))}\nselect:focus,allde-select:focus,allde-select:focus-within,allde-select.oc-ts-open,input:focus,textarea:focus{outline:none;border-color:var(--ad-line-hover,rgba(255,255,255,.15));background:var(--ad-bg-input-focus,color-mix(in srgb,var(--vscode-foreground) 6.5%,var(--vscode-editor-background)))}input::placeholder,textarea::placeholder{color:var(--vscode-input-placeholderForeground)}\nlabel{display:block;margin:10px 0 5px;color:var(--vscode-descriptionForeground);font-size:12px;font-weight:500}\n.form input,.form textarea{width:100%}.form textarea{min-height:76px;resize:vertical;padding:8px 10px}\n.hidden{display:none!important}.empty{padding:26px;text-align:center;color:var(--vscode-descriptionForeground);border:1px solid var(--stroke);background:var(--bg2);border-radius:var(--r)}\n.imp{display:flex;gap:10px;align-items:flex-start;padding:9px 2px;border-bottom:1px solid var(--bd);margin:0;color:inherit;font-size:13px}\n.search{position:relative;flex:1;margin:0;min-width:200px;color:var(--vscode-descriptionForeground)}.search svg{position:absolute;left:9px;top:50%;transform:translateY(-50%);width:14px;height:14px}.search input{width:100%;padding-left:30px;height:30px}\n.grp{border:1px solid var(--stroke);border-radius:var(--r);margin-bottom:10px;background:var(--bg2);overflow:hidden;transition:border-color var(--fast) var(--ease)}.grp:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.15))}\n.grp-hd{display:flex;align-items:center;gap:8px;padding:10px 14px;cursor:pointer;user-select:none;transition:background-color var(--fast) var(--ease)}.grp-hd:hover{background:var(--hv)}.grp-t{font-weight:600}\n.chev{display:inline-block;transition:transform var(--mid) var(--ease);transform:rotate(90deg);opacity:.7;width:10px}.grp.closed .chev{transform:none}.grp.closed .grp-bd{display:none}\n.grp-bd{border-top:1px solid var(--bd);animation:oc-open .16s var(--flyout) both}\n.item{display:flex;align-items:center;gap:12px;padding:10px 12px;margin:0;color:inherit;font-size:13px;cursor:pointer;border-radius:var(--ad-radius-s,6px);transition:background-color var(--fast) var(--ease)}.grp-bd .item{border-radius:0}.item:hover{background:var(--hv)}.item.off .name{opacity:.55}.item.sel{background:var(--ad-bg-selected,var(--hv));color:inherit}.item:focus-within{outline:none}\n.item+.item{border-top:1px solid color-mix(in srgb,var(--vscode-foreground) 5%,transparent)}.item .acts{opacity:.92;transition:opacity var(--mid) var(--ease)}.item:hover .acts{opacity:1}\n.anim>.sk{animation:oc-fade .16s var(--ease) both}\n.sw{position:relative;display:inline-block;width:28px;height:16px;margin:0;flex:none;cursor:pointer}.sw input{opacity:0;position:absolute;inset:0;margin:0;cursor:pointer}\n.sw i,.sw span{position:absolute;inset:0;border-radius:999px;background:color-mix(in srgb,var(--vscode-foreground) 22%,transparent);transition:background-color var(--mid) var(--ease);pointer-events:none}\n.sw i:after,.sw span:after{content:\"\";position:absolute;width:12px;height:12px;left:2px;top:2px;border-radius:50%;background:#fff;transition:transform .16s var(--flyout)}\n.sw input:checked+i,.sw input:checked+span{background:var(--vscode-button-background)}.sw input:checked+i:after,.sw input:checked+span:after{transform:translateX(12px)}.sw input:focus-visible+i,.sw input:focus-visible+span{outline:1px solid var(--ad-line-hover,rgba(255,255,255,.15));outline-offset:2px}\nbody:has(>.oc-topbar),body:has(>.vs-topbar){padding:0!important;margin:0!important;max-width:none!important}\n.oc-topbar{position:sticky;top:0;z-index:20;box-sizing:border-box;width:100%;overflow:hidden;display:flex;align-items:center;gap:7px;height:38px;min-height:38px;padding:0 14px;border-bottom:1px solid var(--bd);background:color-mix(in srgb,var(--vscode-editor-background) 92%,transparent);backdrop-filter:blur(14px);flex-wrap:nowrap}\n.oc-brand{display:inline-flex;align-items:center;gap:7px;height:38px;font-size:13px;font-weight:600;color:var(--vscode-foreground);white-space:nowrap;flex:none}\n.oc-brand svg{width:15px;height:15px;color:var(--vscode-icon-foreground,var(--vscode-foreground));opacity:.9}\n.oc-vsep{width:1px;height:14px;background:color-mix(in srgb,var(--vscode-foreground) 14%,transparent);flex:none}\n.oc-topbar>.pill,.oc-topbar>.muted{flex:0 1 auto;min-width:0;max-width:136px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.oc-top-acts{margin-left:auto;display:flex;align-items:center;justify-content:flex-end;gap:6px;flex:1 1 auto;min-width:0;flex-wrap:nowrap}\n.oc-topbar .tabs{display:inline-flex;align-items:stretch;gap:2px;border:0;margin:0;padding:0;height:38px;flex:0 1 auto;min-width:0;overflow-x:auto;scrollbar-width:none}\n.oc-topbar .tabs .tab{height:38px;min-height:38px;padding:0 10px;border:0;border-radius:0;background:transparent;display:inline-flex;align-items:center;gap:5px;font-size:12.5px;flex:none;white-space:nowrap}\n.oc-topbar .tabs .tab:hover{background:transparent;color:var(--vscode-foreground)}\n.oc-topbar .tabs .tab:after{left:8px;right:8px;bottom:0}\n.oc-topbar .search{flex:0 1 180px;min-width:72px;max-width:220px;margin:0}\n.oc-topbar .search svg{left:8px;width:13px;height:13px}\n.oc-topbar .search input{height:26px!important;min-height:26px!important;padding:0 10px 0 26px;font-size:12px;border-radius:var(--ad-radius-s,6px)}\n.oc-topbar button:not(.tab),.oc-topbar allde-select{height:26px!important;min-height:26px!important;padding:0 9px;font-size:12px;border-radius:var(--ad-radius-s,6px);flex:none;white-space:nowrap}\n.oc-topbar allde-select{flex:0 1 auto;max-width:140px}\n.oc-topbar button.icon,.oc-topbar button:not(.tab):has(>svg:only-child){width:26px!important;min-width:26px!important;padding:0!important;justify-content:center}\n.oc-topbar button:not(.tab) svg{width:13.5px;height:13.5px}\n@media(max-width:680px){.oc-topbar{height:auto;flex-wrap:wrap;padding:4px 12px}.oc-top-acts{flex-wrap:wrap}}\n.oc-sw-inline{display:inline-flex;align-items:center;gap:6px;margin:0;font-size:12px;color:var(--vscode-descriptionForeground);cursor:pointer;white-space:nowrap}\n.oc-subbar{display:flex;align-items:center;gap:8px;min-height:34px;padding:5px 14px;margin:0!important;border-bottom:1px solid var(--bd);background:color-mix(in srgb,var(--vscode-foreground) 1.8%,var(--vscode-editor-background));flex-wrap:wrap}\n.oc-subbar .xv{margin:0}\n.oc-main{max-width:1040px;width:100%;margin:0 auto;padding:14px 20px 36px}\n.pill:empty{display:none}\n.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}\n.tile{flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:4px;padding:14px;border-radius:var(--r);border-color:var(--stroke);text-align:left;min-height:86px;transition:background-color var(--fast) var(--ease),border-color var(--fast) var(--ease)}.tile:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.15));transform:none}.tile svg{width:18px;height:18px;color:var(--vscode-foreground);margin-bottom:4px}.tile b{font-weight:600}.tile span{color:var(--vscode-descriptionForeground);font-size:12px;word-break:break-all}\n.fi{color:var(--vscode-descriptionForeground);display:flex}.ck{margin:0;accent-color:var(--vscode-button-background)}\n.oc-vi{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;vertical-align:-2px;flex:none}.oc-vi svg{width:100%;height:100%;display:block}p,.hint,code{overflow-wrap:anywhere}\n#toast{position:fixed;left:auto;right:16px;bottom:16px;transform:translateY(10px) scale(.99);padding:9px 14px;max-width:min(460px,80vw);border-radius:var(--ad-radius-m,8px);background:var(--vscode-notifications-background);color:var(--vscode-notifications-foreground);border:1px solid var(--ad-line-hover,rgba(255,255,255,.15));box-shadow:var(--ad-shadow-menu,0 12px 32px rgba(0,0,0,.4));opacity:0;pointer-events:none;transition:opacity .17s var(--flyout),transform .17s var(--flyout);display:block!important;z-index:99}\n#toast.show{opacity:1;transform:none}\nbody.busy:before{content:\"\";position:fixed;left:0;top:0;height:2px;width:100%;z-index:100;background:linear-gradient(90deg,transparent 0,var(--vscode-progressBar-background,#0e70c0) 35%,var(--vscode-progressBar-background,#0e70c0) 65%,transparent 100%);background-size:40% 100%;background-repeat:no-repeat;animation:oc-progress 1.1s linear infinite}\n.status:not(:empty){animation:oc-fade .18s var(--ease) both}.sk{display:flex;gap:12px;align-items:center;padding:12px}.sk+.sk{border-top:1px solid color-mix(in srgb,var(--vscode-foreground) 5%,transparent)}.sk i{display:block;border-radius:4px;background:linear-gradient(90deg,color-mix(in srgb,var(--vscode-foreground) 6%,transparent) 0,color-mix(in srgb,var(--vscode-foreground) 13%,transparent) 50%,color-mix(in srgb,var(--vscode-foreground) 6%,transparent) 100%);background-size:200% 100%;animation:oc-shimmer 1.2s ease-in-out infinite}.sk .a{width:38px;height:38px;flex:none}.sk .b{height:11px;width:40%;margin-bottom:8px}.sk .c{height:9px;width:75%}\n.mem-cm,.oc-menu{animation:oc-pop .15s var(--flyout) both;transform-origin:top right;border-radius:var(--ad-radius-m,8px);box-shadow:var(--ad-shadow-menu,0 12px 32px rgba(0,0,0,.4))}\n@keyframes oc-fade{from{opacity:0}to{opacity:1}}@keyframes oc-rise{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}@keyframes oc-open{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}@keyframes oc-pop{from{opacity:0;transform:translateY(-3px) scale(.985)}to{opacity:1;transform:none}}@keyframes oc-progress{from{background-position:-40% 0}to{background-position:140% 0}}@keyframes oc-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}\n@media (prefers-reduced-motion:reduce){*,*:before,*:after{animation-duration:.001s!important;animation-delay:0s!important;transition-duration:.001s!important}}\nbody.vscode-high-contrast .item:hover,body.vscode-high-contrast button:hover{outline:1px dashed var(--vscode-contrastActiveBorder,var(--vscode-focusBorder));outline-offset:-1px}\n";
function ocSafeBootJson(v) {
  return JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, (c) => ({ "<": "\\u003c", ">": "\\u003e", "&": "\\u0026", "\u2028": "\\u2028", "\u2029": "\\u2029" })[c]);
}
// Inner editors hand off transient notices. They never mount a second toast stack.
var OC_ARENA_TOAST_JS = `function toast(value,error){
  const text=String(value??"").trim();
  if(text)vs.postMessage({type:"allde.notice",text,error:!!error});
}`;
function ocPanelNotice(msg) {
  if (msg?.type !== "allde.notice") return false;
  const text = typeof msg.text === "string" ? msg.text.trim().slice(0, 3000) : "";
  if (text) void (msg.error ? vscode10.window.showErrorMessage(text) : vscode10.window.showInformationMessage(text));
  return true;
}
function ocPanelHtml(webview, bootState = null) {
  const n = ocNonce();
  const bootJson = bootState ? ocSafeBootJson(bootState) : "null";
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; style-src 'nonce-${n}'; script-src 'nonce-${n}';">
<style nonce="${n}">${OC_UI_CSS}${OC_IMPORT_CSS}${OC_GROUP_CSS}${OC_PROV_CSS}${OC_PARAM_WEBVIEW_CSS}${OC_MODELUI_CSS}${OC_MODELUI2_CSS}${OC_MODELUI3_CSS}${OC_INSIGHTS_CSS}</style></head><body data-page="providers">
<header class="vs-topbar">
  <span class="oc-brand"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.8M8 12.4v1.8M1.8 8h1.8M12.4 8h1.8M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M12.4 3.6l-1.3 1.3M4.9 11.1l-1.3 1.3"/></svg><span>模型配置</span></span>
  <span class="oc-vsep"></span>
  <nav class="vs-tabs" id="vsTabs" role="tablist" aria-label="视图筛选">
    <button type="button" class="vs-tab on" data-vtab="providers"><svg aria-hidden="true" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round" fill="none"><rect x="2" y="2.5" width="12" height="4" rx=".8"/><rect x="2" y="9.5" width="12" height="4" rx=".8"/><path d="M4.2 4.5h1M4.2 11.5h1"/></svg>提供商<span class="vs-cnt" id="cntProv">0</span></button>
    <button type="button" class="vs-tab" data-vtab="agents"><svg aria-hidden="true" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round" fill="none"><circle cx="6" cy="5" r="2.5"/><path d="M1.5 13.5v-1a4.5 3.8 0 0 1 9 0v1M10.6 2.5a2.5 2.5 0 0 1 0 5M12 9a4 4 0 0 1 2.5 4"/></svg>子代理<span class="vs-cnt" id="cntAgents">0</span></button>
    <button type="button" class="vs-tab" data-vtab="duty"><svg aria-hidden="true" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round" fill="none"><circle cx="8" cy="6.5" r="1.2"/><path d="M5 3.5a4 4 0 0 0 0 6M11 3.5a4 4 0 0 1 0 6M3 1.5a7 7 0 0 0 0 10M13 1.5a7 7 0 0 1 0 10M8 8l-2.5 6M8 8l2.5 6M6.6 12h2.8"/></svg>值守<span class="vs-cnt" id="cntDuty">0</span></button>
    <button type="button" class="vs-tab" data-vtab="groups"><svg aria-hidden="true" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="M1.5 5L8 1.8 14.5 5 8 8.2 1.5 5ZM1.5 8.2L8 11.4l6.5-3.2M1.5 11.2L8 14.4l6.5-3.2"/></svg>模型分组<span class="vs-cnt" id="cntGrp">0</span></button>
    <button type="button" class="vs-tab" data-vtab="insights"><svg aria-hidden="true" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="M1.5 14h13M3.5 11V7M8 11V2.5M12.5 11V5"/></svg>统计</button>
  </nav>
  <label class="vs-search" aria-label="搜索当前分类">
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/></svg>
    <input id="vsSearch" type="text" placeholder="搜索名称或模型…" autocomplete="off" spellcheck="false">
    <button type="button" id="vsSearchClear" class="vs-clear hidden" title="清空">✕</button>
  </label>
  <div class="vs-acts">
    <button type="button" class="vs-btn" id="scan" title="扫描并导入本机其他软件已配置的模型与密钥"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.5v7.5M5.2 7.2L8 10l2.8-2.8"/><path d="M2.5 10.5v2.2a.8.8 0 0 0 .8.8h9.4a.8.8 0 0 0 .8-.8v-2.2"/></svg><span>导入</span></button>
    <button type="button" class="vs-btn primary" id="gNew" title="创建多提供商负载均衡与故障切换分组"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v10M3 8h10"/></svg><span>新建分组</span></button>
    <button type="button" class="vs-btn primary" id="add"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M8 3v10M3 8h10"/></svg><span>添加提供商</span></button>
  </div>
</header>
<main class="oc-main">
<div id="arenaBanner" class="ins-banner hidden"></div>
<div id="form" class="card form hidden">
  <div class="f-hd"><div class="name" id="formTitle">添加提供商</div><button type="button" class="mu-ib" id="fCloseTop" title="关闭"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>
  <div class="f-cell"><label for="fName">名称</label><input id="fName" placeholder="例如 DeepSeek / OpenAI"></div>
  <div class="f-cell"><label for="fUrl">API 地址</label><input id="fUrl" placeholder="https://api.deepseek.com/v1"></div>
  <div class="f-cell"><label for="fKey">API Key</label><input id="fKey" type="password" placeholder="留空保持原密钥"></div>
  <div class="f-cell"><label for="fProto">API 协议</label><allde-select id="fProto"></allde-select></div>
  <div class="row mhd"><span class="name">模型目录</span><span class="muted grow" id="fModelCount"></span><div class="catalog-bar"><input type="text" id="catalogSearch" placeholder="搜索模型 ID 或别名" aria-label="搜索模型目录"><allde-select id="catalogType" aria-label="模型类型"></allde-select></div><button type="button" id="fFetch">配置模型</button></div>
  <div id="fModelList"></div>
  <div class="row f-foot"><span class="grow"></span><button type="button" id="fCancel">取消</button><button type="button" class="primary" id="fSave">保存</button></div>
</div>
<div id="imports" class="card hidden"><div id="impBody"></div></div>
<section id="agentWrap" class="vs-sec hidden"></section>
<section id="dutyWrap" class="vs-sec hidden">
  <div class="vs-sec-hd"><span class="vs-sec-ic"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M1.8 8h2.6l1.6-3.8 2.8 7.6 1.8-3.8h3.6"/></svg></span><span class="vs-sec-t">值守模型</span><span class="vs-sec-cnt" id="dutySecCnt">0</span></div>
  <div id="duty"></div>
</section>
<section id="provSec" class="vs-sec">
  <div class="vs-sec-hd"><span class="vs-sec-ic"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="4.5" rx="1"/><rect x="2" y="9" width="12" height="4.5" rx="1"/><circle cx="4.5" cy="4.75" r=".7" fill="currentColor" stroke="none"/><circle cx="4.5" cy="11.25" r=".7" fill="currentColor" stroke="none"/></svg></span><span class="vs-sec-t">提供商</span><span class="vs-sec-cnt" id="provSecCnt">0</span></div>
  <div id="list"></div>
</section>
<section id="grpSec" class="vs-sec hidden">
  <div class="vs-sec-hd"><span class="vs-sec-ic"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="8 2 14 5.2 8 8.4 2 5.2"/><path d="M2 8.4L8 11.6l6-3.2M2 11.4L8 14.6l6-3.2"/></svg></span><span class="vs-sec-t">模型分组</span><span class="vs-sec-cnt" id="grpSecCnt">0</span></div>
  <div id="groups"></div>
</section>
<div id="insightsWrap" class="ins-wrap hidden"></div>
</main>

<script nonce="${n}">
const vs=acquireVsCodeApi();const $=id=>document.getElementById(id);let state={providers:[],groups:[]},editing=null,detected=[],OC_VTAB="providers";window.OC_FILTER_Q="";
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
${OC_ARENA_TOAST_JS}
function ocApplyViewTab(){
  document.body.dataset.page=OC_VTAB;
  for(const [id,page] of Object.entries({provSec:"providers",grpSec:"groups",agentWrap:"agents",dutyWrap:"duty",insightsWrap:"insights"}))
    $(id).classList.toggle("hidden",OC_VTAB!==page);
  $("cntDuty").textContent=String(state.duty?.length||0);
  for(const b of document.querySelectorAll("#vsTabs [data-vtab]")){
    b.classList.toggle("on",b.dataset.vtab===OC_VTAB);
    b.setAttribute("role","tab");b.setAttribute("aria-selected",String(b.dataset.vtab===OC_VTAB));
  }
  ocRenderArenaBanner();
  if(OC_VTAB==="insights")ocRenderInsightsPanel();
  if(OC_VTAB==="agents")vs.postMessage({type:"listAgents"});
}
function showAgents(list){
  const active=list.filter(a=>a.running).length;
  $("cntAgents").textContent=active+"/"+list.length;
  $("cntAgents").title="运行中 / 会话总数";
  if($("agentWrap").dataset.rev===JSON.stringify(list))return;
  $("agentWrap").dataset.rev=JSON.stringify(list);
  $("agentWrap").innerHTML=(list.length?'<div class="agent-summary">运行中 '+active+'　共 '+list.length+' 个会话</div>':"")+(list.map(a=>'<button class="agent-line" data-agent="'+esc(a.id)+'"><strong>'+esc(a.name)+'</strong><span>'+esc(a.status)+'</span><small>'+esc([a.source,a.model,a.tool,a.task].filter(Boolean).join(" · "))+'</small><b>对话 ›</b></button>').join("")||'<div class="vs-empty">主对话或协作成员派出子任务后，可在这里查看进度和单独对话。</div>');
}
$("agentWrap").onclick=e=>{const b=e.target.closest("[data-agent]");if(b)vs.postMessage({type:"openAgent",id:b.dataset.agent});};
setInterval(()=>{if(!document.hidden)vs.postMessage({type:"listAgents"});},1500);
window.ocSetViewTab=function(v){
  if(OC_VTAB!==v){
    window.OC_FILTER_Q=$("vsSearch").value="";
    $("vsSearchClear").classList.add("hidden");
    OC_VTAB=v||"providers";render();renderGroups();
  }
  ocApplyViewTab();
};
$("vsTabs")?.addEventListener("click",e=>{const b=e.target.closest("[data-vtab]");if(!b)return;window.ocSetViewTab(b.dataset.vtab);});
$("vsSearch")?.addEventListener("compositionend",e=>{try{if(!$("imports").classList.contains("hidden")&&typeof ocImpSetQ==="function"){const I=$("impQ");if(I)I.value=e.target.value;ocImpSetQ(e.target.value);}}catch(_){}});
$("vsSearch")?.addEventListener("input",e=>{/* model-config-fix-20261224: 导入面板打开时顶部搜索也搜导入列表 */try{if(!$("imports").classList.contains("hidden")&&typeof ocImpSetQ==="function"&&!e.isComposing){const I=$("impQ");if(I)I.value=e.target.value;ocImpSetQ(e.target.value);}}catch(_){}window.OC_FILTER_Q=e.target.value||"";$("vsSearchClear")?.classList.toggle("hidden",!window.OC_FILTER_Q);try{render();}catch(_){}try{renderGroups();}catch(_){}});
$("vsSearchClear")?.addEventListener("click",()=>{const inp=$("vsSearch");if(inp)inp.value="";try{if(typeof ocImpSetQ==="function"){const I=$("impQ");if(I)I.value="";ocImpSetQ("");}}catch(_){}window.OC_FILTER_Q="";$("vsSearchClear")?.classList.add("hidden");try{render();}catch(_){}try{renderGroups();}catch(_){}inp?.focus();});
$("fCloseTop")?.addEventListener("click",()=>$("form")?.classList.add("hidden"));
$("groups")?.addEventListener("click",e=>{if(e.target?.closest?.("[data-gnew-inline]")){ocOnly("group");setTimeout(()=>$("gName")?.focus(),0);}});
$("scan").onclick=()=>{ocOnly("imports");vs.postMessage({type:"scan"});};
let ocLastPanelSig="";
function ocApplyPanelState(next){
  const sig=JSON.stringify(next||{});
  if(sig===ocLastPanelSig)return;
  ocLastPanelSig=sig;
  state=next||{providers:[],groups:[]};
  try{render();}catch(e){console.error(e);}
  try{renderGroups();}catch(e){console.error(e);}
  try{renderDuty();}catch(e){console.error(e);}
  showAgents(state.agents||[]);
  ocApplyViewTab();
}
window.addEventListener("message",({data:d})=>{
  if(d.type==="agentList")showAgents(d.list||[]);
  if(d.type==="state")ocApplyPanelState(d.state);
  if(d.type==="saved"){$("form").classList.add("hidden");toast("已保存");}
  if(d.type==="models")pModelsFetched(d.models,d);
  if(d.type==="detected")ocImpShow(d);if(d.type==="importModels")ocImpModels(d);if(d.type==="importDone")ocImpDone(d);if(d.type==="toast")toast(d.text);
});
/* duty-takeover-20261128: 正在值守的模型，可以接班（修复 \\n 转义避免破坏 Webview 脚本） */
function clipText(s,n){const a=Array.from(String(s??"").trim());return a.length>n?a.slice(0,n).join("")+"...":a.join("");}
function renderDuty(){const d=Array.isArray(state.duty)?state.duty:[];if($("dutySecCnt"))$("dutySecCnt").textContent=String(d.length);$("dutyWrap").classList.toggle("hidden",OC_VTAB!=="duty");$("duty").innerHTML=!d.length?'<div class="vs-empty">当前没有值守中的 AI</div>':d.map(m=>{const inUse=!!m.inUse,away=!!m.away,st=inUse?(away?"值守 AI · 断线 · 使用中":"值守 AI · 使用中"):(away?"值守 AI · 断线等待中":"值守 AI · 值守中"),where=String(m.usingWhere||"").trim(),whereShort=where?clipText(where,36):"",extra=m.extraCount>0?"+"+m.extraCount:(m.queued>0?"排队 "+m.queued:""),usages=Array.isArray(m.usages)&&m.usages.length?m.usages.join("；"):where,tip=[m.name+"（"+st+"）",inUse&&usages?"使用处："+usages:"",m.queued>0?"排队请求："+m.queued:""].filter(Boolean).join("\\n");return '<div class="card'+(inUse?" duty-in-use":"")+'" title="'+esc(tip)+'"><div class="duty-row"><span class="name">'+esc(m.name)+'</span><div class="duty-info"><span class="duty-badge"><span class="duty-dot"></span>'+esc(st)+'</span>'+(inUse&&whereShort?'<span class="duty-where">'+esc(whereShort)+'</span>':'')+(inUse&&extra?'<span class="duty-extra">（'+esc(extra)+'）</span>':'')+'</div><div class="duty-acts"><button class="sm" data-duty="'+esc(m.name)+'" title="复制接班提示，发给新的 AI 后由它接替这个值守座位">接班</button><button class="sm danger" data-stop="'+esc(m.name)+'" title="断开这个值守 AI">断开</button></div></div></div>';}).join("");for(const b of $("duty").querySelectorAll("button[data-duty]"))b.onclick=()=>vs.postMessage({type:"dutyHandoff",name:b.dataset.duty});for(const b of $("duty").querySelectorAll("button[data-stop]"))b.onclick=()=>vs.postMessage({type:"dutyStop",name:b.dataset.stop});}
${OC_PROV_JS}
${OC_PARAM_WEBVIEW_JS}
${OC_IMPORT_JS}
${OC_GROUP_JS}
${OC_INSIGHTS_JS}
const __OC_BOOT__=${bootJson};
if(__OC_BOOT__){ocApplyPanelState(__OC_BOOT__);}else{try{if(typeof render==="function")render();if(typeof renderGroups==="function")renderGroups();}catch(_){}}
vs.postMessage({type:"ready"});
</script><script nonce="${n}">${OC_VEC_JS}</script></body></html>`;
}
async function manageAllDeProviders(context, onChanged) {
  if (ocProvidersPanel) {
    ocProvidersPanel.reveal();
    return false;
  }
  const dutyList = () => { try { return (globalThis.__ocDuty?.models?.() || []).map((m) => ({ name: String(m.name || ""), away: !!m.away, inUse: !!m.inUse, queued: Number(m.queued) || 0, extraCount: Number(m.extraCount) || 0, statusLabel: String(m.statusLabel || ""), usingWhere: String(m.usingWhere || ""), usages: Array.isArray(m.usages) ? m.usages.map((x) => String(x || "")).filter(Boolean) : [] })).filter((m) => m.name); } catch { return []; } };
  const listAgents = async () => await vscode10.commands.executeCommand("allde.subagents.list").then(x => x || [], () => []);
  function ocSafePost(p, m) {
    if (!p) return Promise.resolve(false);
    try { return Promise.resolve(p.webview.postMessage(m)).catch(() => false); } catch { return Promise.resolve(false); }
  }
  const initState = { ...await ocPanelState(context, { fast: true }), duty: dutyList(), agents: await listAgents() };
  if (ocProvidersPanel) {
    ocProvidersPanel.reveal();
    return false;
  }
  const panel = vscode10.window.createWebviewPanel("allde.providers", "模型配置", vscode10.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  ocProvidersPanel = panel;
  let detected = [];
  const post = (m) => ocSafePost(panel, m);
  const push = async (fast = false) => post({ type: "state", state: { ...await ocPanelState(context, { fast }), duty: dutyList(), agents: await listAgents() } });
  { let dutySig = JSON.stringify(dutyList()); const checkDuty = () => { const s = JSON.stringify(dutyList()); if (s !== dutySig) { dutySig = s; void push(); } }; const offDuty = globalThis.__ocDuty?.onChange?.(checkDuty); const dutyTimer = setInterval(checkDuty, 1500); panel.onDidDispose(() => { clearInterval(dutyTimer); try { offDuty?.(); } catch {} }); }
  const changed = () => { try { onChanged?.(); } catch {} };
  panel.onDidDispose(() => { ocProvidersPanel = void 0; });
  panel.webview.onDidReceiveMessage(async (msg) => {
    if (ocPanelNotice(msg)) return;
    try {
      if (msg.type === "listAgents") return post({type:"agentList",list:await listAgents()});
      if (msg.type === "openAgent") {
        const opened = await vscode10.commands.executeCommand("allde.subagents.open",msg.id);
        if (opened) panel.dispose();
        return;
      }
      const activeId = context.globalState.get("allde.providers.active");
      if (msg.type === "ready") {
        await push(true);
        void push(false).catch(() => void 0);
        void ocAutoSyncProviderCaps(context).then((n) => { if (n) { changed(); post({ type: "toast", text: "已按接口能力自动配置 " + n + " 个模型" }); return push(); } }, () => void 0);
        void ocRefreshAllQuotas(context, { force: false }).then(() => push(), () => void 0);
        return;
      }
      if (msg.type === "queryQuota") {
        const p = ocLoadProviders(context).find((x) => x.id === msg.id);
        if (p) {
          const key = await context.secrets.get(providerSecretKey(p.id)) || "";
          await fetchProviderQuota(p, key, { force: !!msg.force, probeRelay: !!msg.probeRelay });
        }
        return push();
      }
      if (msg.type === "queryAllQuotas") {
        await ocRefreshAllQuotas(context, { force: !!msg.force, probeRelay: !!msg.probeRelay });
        post({ type: "toast", text: "已刷新全部提供商余额与配额状态" });
        return push();
      }
      if (msg.type === "arenaQuickConnect") {
        const res = await ocArenaQuickConnect(context, { brand: msg.brand, port: msg.port });
        changed();
        post({ type: "toast", text: `已按分类同步模型助手（${res.providers} 个分类 API，共 ${res.count} 个模型）` });
        return push();
      }
      if (msg.type === "clearUsageStats") {
        clearAllDeUsageLedger(msg.baseUrl ? String(msg.baseUrl) : void 0);
        post({ type: "toast", text: "已清空本地调用统计" });
        return push();
      }
      if (msg.type === "dutyHandoff") { await vscode10.commands.executeCommand("allde.duty.handoff", String(msg.name || "")); return; } // duty-takeover-20261128
      if (msg.type === "dutyStop") { const stopped = await vscode10.commands.executeCommand("allde.duty.stop", String(msg.name || "")); if (stopped) return push(); return; } // duty-stop-20261130
      if (msg.type === "groupSave") {
        const group = ocCleanModelGroup(msg.group);
        const list = ocLoadModelGroupsUi(context);
        const index = list.findIndex((g) => g.id === group.id);
        if (index >= 0) list[index] = group;
        else list.push(group);
        await context.globalState.update(OC_MODEL_GROUPS_STATE_KEY, list);
        changed();
        return push();
      }
      if (msg.type === "groupResetCooling") {
        // model-group-v2：手动清除成员的额度冷却（充值后立即恢复使用）
        const key = String(msg.key || "");
        if (globalThis.__alldeModelGroupMark?.reset) globalThis.__alldeModelGroupMark.reset(key || void 0);
        else globalThis.__alldeModelGroupHealth?.delete?.(key);
        return push();
      }
      if (msg.type === "groupRemove") {
        const group = ocLoadModelGroupsUi(context).find((g) => g.id === msg.id);
        if (!group) return;
        const ok = await vscode10.window.showWarningMessage(`删除模型分组「${group.name}」？分组里的模型和提供商不受影响。`, { modal: true }, "删除");
        if (ok !== "删除") return;
        await context.globalState.update(OC_MODEL_GROUPS_STATE_KEY, ocLoadModelGroupsUi(context).filter((g) => g.id !== group.id));
        changed();
        return push();
      }
      // model-param-config-20261208: 参数配置里「图片或文件」的选择文件
      if (msg.type === "pgPickFile") {
        const acc = String(msg.accept || "");
        const exts = /image/.test(acc) ? ["png", "jpg", "jpeg", "webp", "gif", "bmp"] : /video/.test(acc) ? ["mp4", "webm", "mov"] : /audio/.test(acc) ? ["mp3", "wav", "ogg", "m4a", "flac"] : void 0;
        const picked = await vscode10.window.showOpenDialog({ canSelectFiles: true, canSelectFolders: false, canSelectMany: false, openLabel: "\u9009\u62e9", ...exts ? { filters: { [acc]: exts } } : {} });
        post({ type: "pgFile", token: msg.token, path: picked?.[0]?.fsPath || "" });
        return;
      }
      if (msg.type === "fetchModels") {
        const key = String(msg.apiKey || "").trim() || (msg.id ? await context.secrets.get(providerSecretKey(msg.id)) : "");
        // hark-fetch-models-fb-20261127: 出错或超时也要回消息，否则页面一直停在「获取中」且没有任何提示
        let info;
        try {
          info = await Promise.race([ocFetchModelsInfo(msg.baseUrl, key), new Promise((_, reject) => setTimeout(() => reject(new Error("\u8BF7\u6C42\u8D85\u65F6\uFF0850 \u79D2\uFF09")), 5e4))]);
        } catch (error) {
          const why = (error instanceof Error ? error.message : String(error)).slice(0, 300);
          if (!msg.silent) void vscode10.window.showErrorMessage("\u83B7\u53D6\u6A21\u578B\u5931\u8D25\uFF1A" + why); // hark-fetch-models-fast-20261127
          return post({ type: "models", models: [], caps: {}, error: why, silent: !!msg.silent });
        }
        if (!msg.silent && info.error) void vscode10.window.showErrorMessage("\u83B7\u53D6\u6A21\u578B\u5931\u8D25\uFF1A" + info.error); // hark-fetch-models-fast-20261127
        else if (!msg.silent && !(info.models || []).length) void vscode10.window.showWarningMessage("\u7AEF\u70B9\u6CA1\u6709\u8FD4\u56DE\u4EFB\u4F55\u6A21\u578B\uFF0C\u53EF\u4EE5\u624B\u52A8\u6DFB\u52A0\u3002");
        return post({ type: "models", models: info.models || [], caps: info.caps || {}, official: info.official, officialError: info.officialError, error: info.error, silent: !!msg.silent });
      }
      if (msg.type === "save") {
        const existing = ocLoadProviders(context).find((p) => p.id === msg.id);
        const saved = await ocUpsertProvider(context, { id: msg.id, name: msg.name, baseUrl: msg.baseUrl, models: msg.models, protocol: msg.protocol, modelMeta: msg.modelMeta || {}, source: existing?.source }, msg.apiKey);
        const savedKey = String(msg.apiKey || "").trim() || (await context.secrets.get(providerSecretKey(saved.id)) || "");
        void fetchProviderQuota(saved, savedKey, { force: true, probeRelay: true }).then(() => push(), () => void 0);
        if (saved.id === activeId) {
          const cur = await getAllDeModelConfig(context);
          await ocActivateProvider(context, saved, saved.models.includes(cur.model) ? cur.model : (saved.models[0] || cur.model));
          changed();
        }
        post({ type: "saved" });
        return push();
      }
      if (msg.type === "use") {
        const p = ocLoadProviders(context).find((x) => x.id === msg.id);
        if (!p) return;
        await ocActivateProvider(context, p, msg.model);
        changed();
        post({ type: "toast", text: `已切换到 ${p.name} · ${msg.model}` });
        return push();
      }
      if (msg.type === "remove") {
        const p = ocLoadProviders(context).find((x) => x.id === msg.id);
        if (!p) return;
        const ok = await vscode10.window.showWarningMessage(`移除提供商「${p.name}」？`, { modal: true }, "移除");
        if (ok !== "移除") return;
        await ocSaveProviders(context, ocLoadProviders(context).filter((x) => x.id !== p.id));
        try { /* arena-autodetect-20261206-skip: 用户手动移除的助手分类不再被自动同步加回 */ const rk = await context.secrets.get(providerSecretKey(p.id)); if (rk && ocArenaIsArenaProvider(p, rk)) await context.globalState.update(OC_ARENA_SKIP_KEY, [...new Set([...(context.globalState.get(OC_ARENA_SKIP_KEY) || []), ocArenaKeySig(rk)])]); } catch {}
        await context.secrets.delete(providerSecretKey(p.id));
        if (p.id === activeId) await context.globalState.update("allde.providers.active", void 0);
        return push();
      }
      if (msg.type === "scan") {
        const all = ocDetectAll();
        try { await ocArenaResolveLive(all); } catch {}
        detected = all.filter((f) => !f.unreadable && f.baseUrl);
        await ocMarkDuplicates(context, detected);
        const foundApps = new Set(detected.map((f) => f.app));
        const icons = {};
        for (const [k, v] of Object.entries(OC_APPS)) icons[k] = [v[0], v[1], OC_APP_ICON_DATA[k] || ""];
        const missing = ["arena", "dsh", "codex", "claude", "ccswitch", "allde", "cherry", "chatbox", "qwen", "iflow", "kimi", "gemini", "continue", "crush", "codebuddy", "openclaw", "deepchat", "witsy", "factory", "grok", "openhands", "kilocli", "zed", "aider", "goose", "aichat", "mods", "openinterpreter", "llmcli", "sgpt", "anythingllm", "pot", "lmstudio", "ollama", "jan", "gpt4all"].filter((a) => !foundApps.has(a)).map((a) => OC_APPS[a][0]);
        if (all.some((f) => f.unreadable)) missing.push("CC-Switch 数据库（无法读取）");
        return post({ type: "detected", icons, missing, items: detected.map((f) => ({ name: f.name, source: f.source, app: f.app, appName: f.appName, baseUrl: f.baseUrl, models: f.models || [], note: f.note || "", hasKey: !!f.apiKey, local: !!f.local, done: !!f.done, dup: "" })) });
      }
      if (msg.type === "importModels") {
        const item = detected[msg.i];
        if (!item) return;
        const fetched = await ocImportTimeout(ocFetchModels(item.baseUrl, item.apiKey), 20000).catch(() => []);
        return post({ type: "importModels", i: msg.i, models: fetched.length ? [...new Set(fetched)] : (item.models || []) });
      }
      if (msg.type === "import" || msg.type === "importAll") {
        // import-fix-20261126: 导入排队一个一个来（同时点多次不会各自判重后重复写入）；无论成败都回 importDone 让按钮恢复
        const ocPrevImport = ocImportLock;
        let ocReleaseImport;
        ocImportLock = new Promise((r) => ocReleaseImport = r);
        let ocImportPosted = false;
        try {
        await ocPrevImport;
        const reqs = msg.type === "importAll" ? detected.map((_, i) => ({ i })) : msg.items || [];
        const done = [];
        let skipped = 0;
        // AllDe: 只按模型去重——与已导入（同地址同密钥）重复的模型忽略，没有新模型的配置整条忽略
        const ocSig = (base, key) => ocNormalizeBaseUrl(base) + "|" + (key || "");
        const have = new Map();
        const haveP = new Map();
        for (const p of ocLoadProviders(context)) {
          const k = await context.secrets.get(providerSecretKey(p.id)) || "";
          const sg = ocSig(p.baseUrl, k);
          if (!have.has(sg)) have.set(sg, new Set());
          (p.models || []).forEach((m) => have.get(sg).add(m));
          if (!haveP.has(sg)) haveP.set(sg, p);
        }
        const keep = reqs.filter((r) => detected[r.i] && !detected[r.i].done && !detected[r.i].unreadable);
        await ocArenaRunPool(keep, 4, async (r) => {
          const item = detected[r.i];
          // allde-arena-split-api-20261217: 扫描时已实时获取的助手分类直接复用模型与能力，避免批量导入再次并发打满助手
          if (item.app === "arena" && item.arenaKind && item.arenaCaps && Array.isArray(item.models) && item.models.length) {
            item.fetchedCaps = item.arenaCaps;
            item.fetchedModels = Array.isArray(r.models) && r.models.length ? r.models : item.models;
            return;
          }
          // AllDe caps-generic: 导入时同时读取端点返回的能力，自动配置思考强度 / 额外配置
          const info = await ocImportTimeout(ocFetchModelsInfo(item.baseUrl, item.apiKey), 20000).catch(() => ({ models: [], caps: {} }));
          item.fetchedCaps = info.caps || {};
          if (Array.isArray(r.models) && r.models.length) { item.fetchedModels = r.models; return; }
          item.fetchedModels = info.models.length ? info.models : (item.models || []);
        });
        const arenaSkip = new Set(context.globalState.get(OC_ARENA_SKIP_KEY) || []);
        let arenaSkipChanged = false;
        for (const r of keep.sort((x, y) => x.i - y.i)) {
          const item = detected[r.i], sg = ocSig(item.baseUrl, item.apiKey);
          let models = [...new Set(item.fetchedModels || [])];
          if (have.has(sg)) {
            const fresh = models.filter((m) => !have.get(sg).has(m));
            if (!fresh.length) { skipped++; item.done = true; done.push(r.i); continue; }
            models = fresh;
          }
          const merged = ocMergeCapsIntoMeta(item.modelMeta || {}, models, item.fetchedCaps || {}, item.protocol);
          const prevP = haveP.get(sg);
          if (prevP) {
            // import-fix-20261126: 同地址同密钥已经有提供商了，新模型并进去，不再新建一个同名提供商
            const saved = await ocUpsertProvider(context, { id: prevP.id, name: prevP.name, baseUrl: prevP.baseUrl, models: [...(prevP.models || []), ...models], protocol: prevP.protocol, modelMeta: { ...(prevP.modelMeta || {}), ...(merged.meta || {}) }, source: prevP.source }, void 0);
            haveP.set(sg, saved);
          } else {
            const saved = await ocUpsertProvider(context, { name: item.name, baseUrl: item.baseUrl, models, protocol: item.protocol, modelMeta: merged.meta, source: item.source }, item.apiKey);
            haveP.set(sg, saved);
          }
          if (item.app === "arena" && item.apiKey && arenaSkip.delete(ocArenaKeySig(item.apiKey))) arenaSkipChanged = true;
          if (!have.has(sg)) have.set(sg, new Set());
          models.forEach((m) => have.get(sg).add(m));
          item.done = true;
          done.push(r.i);
        }
        if (arenaSkipChanged) await context.globalState.update(OC_ARENA_SKIP_KEY, [...arenaSkip]);
        post({ type: "toast", text: "已导入 " + (done.length - skipped) + " 个提供商" + (skipped ? "，忽略 " + skipped + " 个模型已全部导入过的配置" : "") });
        post({ type: "importDone", done });
        ocImportPosted = true;
        } finally {
          if (!ocImportPosted) post({ type: "importDone", done: [] });
          ocReleaseImport();
        }
        return push();
      }
    } catch (err) {
      post({ type: "toast", text: "操作失败：" + (err?.message || err) });
    }
  });
  panel.webview.html = ocPanelHtml(panel.webview, initState);
  return false;
}

// import-fix-20261126: 导入队列锁 + 端点请求超时（端点不回应时最多等 20 秒，退回到配置里已有的模型列表）
var ocImportLock = Promise.resolve();
function ocImportTimeout(p, ms) {
  let t;
  return Promise.race([Promise.resolve(p).finally(() => clearTimeout(t)), new Promise((_, rej) => { t = setTimeout(() => rej(new Error("timeout")), ms); })]);
}
// AllDe: 工具窗口与添加上下文窗口（独立 WebviewPanel，以模态窗口显示，替代顶部快速选择框）
var OC_TOOLS_KEY = "allde.tools.disabled.v1";
function initAllDeToolFilter(context) {
  globalThis.__ocDisabledTools = new Set(context.globalState.get(OC_TOOLS_KEY) ?? []);
  globalThis.__ocSetToolsEnabled = async (names, on) => {
    const off = new Set(globalThis.__ocDisabledTools ?? []);
    for (const n of Array.isArray(names) ? names : []) {
      if (!n) continue;
      if (on) { off.delete(n); off.delete("allde_" + n); } else off.add(n);
    }
    globalThis.__ocDisabledTools = off;
    await context.globalState.update(OC_TOOLS_KEY, [...off]);
  };
  // AllDe auto-refresh: 启动 6 秒后以及每 2 分钟定时刷新一次模型列表（含 Arena 模型助手各分类实时模型、端点能力与 Codex）
  const ocPeriodicTick = () => { void ocTriggerProviderAutoRefresh(context, { force: true, includeDiscovery: true }).catch(() => void 0); };
  const ocStartupTimer = setTimeout(ocPeriodicTick, 6e3);
  const ocPeriodicTimer = setInterval(ocPeriodicTick, 120e3);
  context.subscriptions?.push({ dispose: () => { clearTimeout(ocStartupTimer); clearInterval(ocPeriodicTimer); } });
}
var OC_ICONS = {
  tools: '<svg viewBox="0 0 16 16"><path d="M14.7 3.6l-2.3 2.3-1.9-.4-.4-1.9 2.3-2.3a4 4 0 0 0-5.1 5.2L1.6 12.2a1.4 1.4 0 0 0 2 2l5.7-5.7a4 4 0 0 0 5.4-4.9z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
  attach: '<svg viewBox="0 0 16 16"><path d="M11.5 7.5l-4.6 4.6a2.6 2.6 0 0 1-3.7-3.7l5.3-5.3a1.7 1.7 0 0 1 2.4 2.4L5.7 10.7a.8.8 0 0 1-1.1-1.1l4.6-4.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  file: '<svg viewBox="0 0 16 16"><path d="M4 1.5h5l3 3v10H4z M9 1.5v3h3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
  files: '<svg viewBox="0 0 16 16"><path d="M5.5 3.5h4l2.5 2.5v8h-6.5z M9.5 3.5V6H12 M3.5 12V1.5h4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
  folder: '<svg viewBox="0 0 16 16"><path d="M1.5 3.5h4.5l1.5 1.5h7v8.5h-13z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
  search: '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M10.4 10.4l3.6 3.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  plug: '<svg viewBox="0 0 16 16"><path d="M6 1.5v3 M10 1.5v3 M4 4.5h8v3a4 4 0 0 1-8 0z M8 11.5v3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>'
};
function ocWinHtml(title, body, script, pageCss = "", bootMessages = null) {
  const n = ocNonce();
  const bootList = Array.isArray(bootMessages) ? bootMessages.filter(Boolean) : (bootMessages ? [bootMessages] : []);
  const bootCode = bootList.length ? `;(()=>{const ms=${ocSafeBootJson(bootList)};for(const m of ms)for(const fn of __ocMsgLs){try{fn({data:m});}catch(e){console.error(e);}}})();` : "";
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; style-src 'nonce-${n}'; script-src 'nonce-${n}';"><style nonce="${n}">${OC_UI_CSS}${OC_IMPORT_CSS}${pageCss}</style><title>${title}</title></head><body>${body}<script nonce="${n}">const vs=acquireVsCodeApi();const $=s=>document.querySelector(s);const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[c]);const IC=${JSON.stringify(OC_ICONS)};const __ocMsgLs=[];(()=>{let __ocStateSig="";const _add=window.addEventListener.bind(window);window.addEventListener=function(t,fn,o){if(t==="message"&&typeof fn==="function"){const w=e=>{const d=e?.data;if(d&&d.type==="state"){const s=JSON.stringify(d);if(s===__ocStateSig)return;__ocStateSig=s;}return fn.call(window,e);};__ocMsgLs.push(w);return _add(t,w,o);}return _add(t,fn,o);};})();${OC_ARENA_TOAST_JS}${script}${bootCode}</script><script nonce="${n}">${OC_VEC_JS}</script></body></html>`;
}
function ocHeader(icon, title, sub) {
  return `<header class="hd"><div class="hd-ic">${OC_ICONS[icon]}</div><div><h1>${title}</h1><p class="sub">${sub}</p></div></header>`;
}
var ocToolsPanel;
function ocToolGroup(name) {
  const m = /^mcp_([^_]+)_/.exec(name);
  return m ? "MCP · " + m[1] : "内置与扩展工具";
}
// AllDe: 可视化编辑自定义工具（.allde/tools/<名字>.json）。编辑时保留表单没有的字段（result、defaults 等）。
OC_UI_CSS += ".prow{margin:4px 0}.prow code{min-width:90px}.form allde-select{min-width:120px}";
function ocToolDirs() {
  const root = (globalThis.__ocActiveFolder?.() ?? vscode10.workspace.workspaceFolders?.[0])?.uri.fsPath;
  return { root, user: oc_cmd_path.default.join(oc_cmd_os.default.homedir(), ".allde", "tools"), workspace: root ? oc_cmd_path.default.join(root, ".allde", "tools") : void 0 };
}
function ocCustomToolFiles() {
  const cat = typeof globalThis.__ocCustomToolCatalog === "function" ? globalThis.__ocCustomToolCatalog(ocToolDirs().root) : { tools: [] };
  return cat.tools.map((t) => ({ file: oc_cmd_path.default.resolve(t.file), scope: t.scope }));
}
function ocIsToolFile(file) {
  if (!file || !/\.json$/i.test(String(file))) return false;
  const r = oc_cmd_path.default.resolve(String(file)).toLowerCase();
  const d = ocToolDirs();
  return ocCustomToolFiles().some((t) => t.file.toLowerCase() === r) || [d.user, d.workspace].filter(Boolean).some((dir) => oc_cmd_path.default.dirname(r) === oc_cmd_path.default.resolve(dir).toLowerCase() && oc_cmd_fs.default.existsSync(file));
}
function ocToolScope(file) {
  const r = oc_cmd_path.default.resolve(String(file)).toLowerCase();
  return ocCustomToolFiles().find((t) => t.file.toLowerCase() === r)?.scope ?? "user";
}
function ocSaveTool(msg) {
  const d = ocToolDirs();
  const name = String(msg.name ?? "").trim();
  if (!OC_CMD_NAME_RE.test(name)) throw new Error("工具名只能用字母、数字、- 和 _，以字母或数字开头，最长 48 个字符");
  const description = String(msg.description ?? "").replace(/\s+/g, " ").trim();
  if (!description) throw new Error("请写一句「什么时候用」，AI 靠它决定要不要调用");
  const oldFile = msg.oldFile && ocIsToolFile(msg.oldFile) ? oc_cmd_path.default.resolve(msg.oldFile) : "";
  if (msg.oldFile && !oldFile) throw new Error("原文件不在工具目录里");
  let spec = {};
  if (oldFile) { try { spec = JSON.parse(oc_cmd_fs.default.readFileSync(oldFile, "utf8").replace(/^\uFEFF/, "")) ?? {}; } catch { spec = {}; } }
  const prevRun = spec.run && typeof spec.run === "object" ? spec.run : {};
  let run;
  if (msg.kind === "http") {
    const url = String(msg.url ?? "").trim();
    if (!/^https?:\/\//i.test(url) && !/^\$\{/.test(url)) throw new Error("网址要以 http:// 或 https:// 开头");
    const headers = {};
    for (const line of String(msg.headers ?? "").split(/\r?\n/)) {
      if (!line.trim()) continue;
      const i = line.indexOf(":");
      if (i <= 0) throw new Error("请求头格式不对：" + line.trim() + "（应为 名字: 值）");
      headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    let body;
    const rawBody = String(msg.body ?? "").trim();
    if (rawBody) { try { body = JSON.parse(rawBody); } catch (e) { throw new Error("请求体不是有效的 JSON：" + (e?.message ?? e)); } }
    const method = ["GET", "POST", "PUT", "DELETE", "PATCH"].includes(String(msg.method).toUpperCase()) ? String(msg.method).toUpperCase() : "GET";
    if (body !== void 0 && !Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) headers["Content-Type"] = "application/json";
    run = { ...(prevRun.type === "http" ? prevRun : {}), type: "http", method, url };
    if (Object.keys(headers).length) run.headers = headers; else delete run.headers;
    if (body !== void 0) run.body = body; else delete run.body;
  } else {
    const command = String(msg.command ?? "").trim();
    if (!command) throw new Error("请填写要运行的命令");
    run = { ...(prevRun.type === "command" ? prevRun : {}), type: "command", command };
  }
  const prevProps = spec.parameters?.properties ?? {};
  const properties = {};
  for (const p of Array.isArray(msg.params) ? msg.params : []) {
    const key = String(p?.name ?? "");
    if (!/^[A-Za-z_]\w*$/.test(key)) continue;
    properties[key] = { ...(prevProps[key] ?? { type: "string" }), description: String(p.description ?? "").trim() || key };
  }
  const defaults = run.defaults ?? {};
  const required = Object.keys(properties).filter((k) => defaults[k] === void 0);
  spec = { ...spec, name, description, parameters: { type: "object", properties, ...(required.length ? { required } : {}) }, run, confirm: ["always", "first", "never"].includes(msg.confirm) ? msg.confirm : "first", timeoutSec: Math.min(600, Math.max(5, Math.round(Number(msg.timeoutSec) || 120))) };
  const dir = oldFile ? oc_cmd_path.default.dirname(oldFile) : msg.scope === "workspace" ? d.workspace : d.user;
  if (!dir) throw new Error("没有打开工作区，只能保存为用户级工具");
  const file = oc_cmd_path.default.join(dir, name + ".json");
  const same = oldFile && oldFile.toLowerCase() === file.toLowerCase();
  if (!same && oc_cmd_fs.default.existsSync(file)) throw new Error("已存在同名工具：" + file);
  oc_cmd_fs.default.mkdirSync(dir, { recursive: true });
  oc_cmd_fs.default.writeFileSync(file, JSON.stringify(spec, null, 2) + "\n", "utf8");
  if (oldFile && !same) { try { oc_cmd_fs.default.unlinkSync(oldFile); } catch {} }
  return file;
}
function manageAllDeTools(context) {
  if (ocToolsPanel) return ocToolsPanel.reveal();
  const panel = vscode10.window.createWebviewPanel("allde.tools", "工具", vscode10.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  ocToolsPanel = panel;
  const state = () => {
    const off = globalThis.__ocDisabledTools ?? new Set();
    // AllDe: 只列出原生对话真正会发送给模型的工具——AllDe 内置工具（与 native-chat 同源目录）+ MCP 工具。
    // VS Code 核心工具与 allde_* 扩展工具别名不会发给 API 模型，列出来只会造成“勾选≠实际发送”。
    const native = typeof globalThis.__ocNativeToolCatalog === "function" ? globalThis.__ocNativeToolCatalog() : [];
    const seen = new Set(native.map((t) => t.name));
    // AllDe: 自定义工具（.allde/tools/*.json）也列在这里，关闭后不会发送给模型
    const customCatalog = typeof globalThis.__ocCustomToolCatalog === "function" ? globalThis.__ocCustomToolCatalog((globalThis.__ocActiveFolder?.() ?? vscode10.workspace.workspaceFolders?.[0])?.uri.fsPath) : { tools: [] };
    const custom = customCatalog.tools.filter((t) => !seen.has(t.name));
    for (const t of custom) seen.add(t.name);
    const tools = [
      ...native.map((t) => ({ name: t.name, desc: t.description ?? "", group: t.group, on: !off.has(t.name) && !off.has("allde_" + t.name) })),
      ...custom.map((t) => ({ name: t.name, desc: (t.description ?? "") + "（" + (t.scope === "workspace" ? "工作区" : t.scope === "user" ? "用户" : "附加目录") + " · " + (t.type === "command" ? "命令行" : "HTTP") + "）", group: "自定义工具", on: !off.has(t.name), file: t.file })),
      ...(vscode10.lm.tools ?? []).filter((t) => typeof t.name === "string" && t.name.startsWith("mcp_") && !seen.has(t.name)).map((t) => ({ name: t.name, desc: t.description ?? "", group: ocToolGroup(t.name), on: !off.has(t.name) }))
    ];
    tools.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
    return { type: "state", tools, errors: customCatalog.errors ?? [], hasWorkspace: !!(globalThis.__ocActiveFolder?.() ?? vscode10.workspace.workspaceFolders?.[0]) };
  };
  const postTool = (m) => { try { return Promise.resolve(panel.webview.postMessage(m)).catch(() => false); } catch { return Promise.resolve(false); } };
  const save = async (off) => {
    globalThis.__ocDisabledTools = new Set(off);
    await context.globalState.update(OC_TOOLS_KEY, [...off]);
    postTool(state());
  };
  const sub = vscode10.lm.onDidChangeTools?.(() => postTool(state()));
  panel.onDidDispose(() => { ocToolsPanel = void 0; sub?.dispose(); });
  panel.webview.onDidReceiveMessage(async (msg) => {
    if (ocPanelNotice(msg)) return;
    try {
      const off = new Set(globalThis.__ocDisabledTools ?? []);
      if (msg.type === "ready" || msg.type === "refresh") return postTool(state());
      if (msg.type === "set") { for (const n of msg.names ?? []) { if (msg.on) { off.delete(n); off.delete("allde_" + n); } else off.add(n); } return save(off); }
      if (msg.type === "mcpJson") return vscode10.commands.executeCommand("workbench.mcp.openUserMcpJson");
      if (msg.type === "loadTool") { if (!ocIsToolFile(msg.file)) throw new Error("文件不在工具目录里"); return postTool({ type: "tool", file: msg.file, spec: JSON.parse(oc_cmd_fs.default.readFileSync(msg.file, "utf8").replace(/^\uFEFF/, "")), scope: ocToolScope(msg.file) }); }
      if (msg.type === "saveTool") { try { const file = ocSaveTool(msg); postTool({ type: "toolSaved", file }); } catch (e) { postTool({ type: "toolError", text: String(e?.message ?? e) }); } return postTool(state()); }
      if (msg.type === "deleteTool") {
        if (!ocIsToolFile(msg.file)) throw new Error("文件不在工具目录里");
        const ok = await vscode10.window.showWarningMessage("删除自定义工具 " + String(msg.name ?? "") + "？", { modal: true, detail: String(msg.file) }, "删除");
        if (ok !== "删除") return;
        oc_cmd_fs.default.unlinkSync(msg.file);
        return postTool(state());
      }
      if (msg.type === "openTool") { if (!ocIsToolFile(msg.file)) throw new Error("文件不在工具目录里"); return vscode10.window.showTextDocument(vscode10.Uri.file(msg.file)); }
    } catch (e) { vscode10.window.showErrorMessage("工具窗口操作失败：" + (e?.message ?? e)); }
  });
  panel.webview.html = ocWinHtml("工具", `<header class="oc-topbar"><span class="oc-brand" title="选择提供给模型的工具。关闭的工具不会发送给模型，设置立即生效。">${OC_ICONS.tools}<span>工具</span></span><span id="cnt" class="pill"></span><div class="oc-top-acts"><label class="search">${OC_ICONS.search}<input id="q" type="text" placeholder="搜索工具名称或说明"></label><button id="all" class="ghost sm">全部开启</button><button id="none" class="ghost sm">全部关闭</button><button id="mcp" class="ghost sm">${OC_ICONS.plug}<span>MCP 配置</span></button><button id="rf" class="ghost sm" title="刷新">${OC_ICONS.refresh}</button><button id="newTool" class="primary">＋ 新建工具</button></div></header><main class="oc-main">
<div id="tform" class="card form hidden">
<div class="row"><div class="grow"><label>工具名（AI 看到的是 custom_名字）</label><input id="tName" type="text" placeholder="例如 weather"></div><div><label>类型</label><allde-select id="tType"><option value="command">运行命令</option><option value="http">调用网址（HTTP）</option></allde-select></div><div><label>保存位置</label><allde-select id="tScope"><option value="user">用户（所有项目）</option><option value="workspace">当前工作区</option></allde-select></div></div>
<label>什么时候用（写给 AI 看，越具体越好）</label><input id="tDesc" type="text" placeholder="例如 查询某个城市的天气。用户问天气时使用。">
<div id="tCmdBox"><label>命令（用 \${参数名} 放参数，会自动加引号）</label><textarea id="tCmd" rows="3" placeholder="例如 python D:/tools/weather.py \${city}"></textarea></div>
<div id="tHttpBox" class="hidden"><div class="row"><div><label>方法</label><allde-select id="tMethod"><option>GET</option><option>POST</option><option>PUT</option><option>DELETE</option></allde-select></div><div class="grow"><label>网址（可写 \${参数名}）</label><input id="tUrl" type="text" placeholder="例如 https://wttr.in/\${city}?format=3"></div></div>
<label>请求头（每行一个「名字: 值」，密钥写 \${secret:名字}，第一次用时会让你输入）</label><textarea id="tHeaders" rows="2" placeholder="Authorization: Bearer \${secret:my_key}"></textarea>
<label>请求体 JSON（可选，值里可写 \${参数名}）</label><textarea id="tBody" rows="3" placeholder='{"q": "\${city}"}'></textarea></div>
<div class="sec"><span class="sec-t">参数</span><span class="muted">从上面的 \${…} 自动识别，填一句说明让 AI 知道该传什么</span></div><div id="tParams"></div>
<div class="row"><div><label>运行前确认</label><allde-select id="tConfirm"><option value="first">第一次确认</option><option value="always">每次确认</option><option value="never">不确认</option></allde-select></div><div><label>超时（秒）</label><input id="tTimeout" type="number" min="5" max="600" value="120"></div></div>
<div class="bar"><button id="tSave" class="primary">保存</button><button id="tCancel">取消</button><button id="tRaw" class="ghost hidden">打开 JSON 文件</button><span class="grow"></span><span id="terr" class="muted"></span></div>
</div>
<div id="list"></div><div id="terrs"></div></main>`,
`let S=[],closed=new Set(),TE=[],tEdit=null,tSpec=null,tWs=false,PD={};
function tParamNames(){const src=$("#tType").value==="command"?$("#tCmd").value:$("#tUrl").value+"\\n"+$("#tHeaders").value+"\\n"+$("#tBody").value;const out=[];for(const m of src.matchAll(/\\$\\{([A-Za-z_]\\w*)\\}/g))if(!out.includes(m[1]))out.push(m[1]);return out;}
function tRenderParams(){document.querySelectorAll("#tParams [data-p]").forEach(i=>PD[i.dataset.p]=i.value);const ps=tParamNames();$("#tParams").innerHTML=ps.length?ps.map(p=>'<div class="row prow"><code>'+esc(p)+'</code><input class="grow" data-p="'+esc(p)+'" type="text" placeholder="这个参数是什么，例如 城市名" value="'+esc(PD[p]||"")+'"></div>').join(""):'<div class="muted">还没有参数。在命令或网址里写 \${名字} 就会出现在这里。</div>';}
function tType(){const h=$("#tType").value==="http";$("#tHttpBox").classList.toggle("hidden",!h);$("#tCmdBox").classList.toggle("hidden",h);tRenderParams();}
function tShow(file,spec,scope){tEdit=file||null;tSpec=spec||null;PD={};const sp=spec||{},run=sp.run||{};$("#tform").classList.remove("hidden");$("#tName").value=sp.name||"";$("#tDesc").value=sp.description||"";$("#tType").value=run.type==="http"?"http":"command";$("#tCmd").value=run.type==="command"?run.command||"":"";$("#tMethod").value=run.method||"GET";$("#tUrl").value=run.url||"";$("#tHeaders").value=Object.entries(run.headers||{}).map(([k,v])=>k+": "+v).join("\\n");$("#tBody").value=run.body===undefined?"":JSON.stringify(run.body,null,2);const props=(sp.parameters&&sp.parameters.properties)||{};for(const k in props)PD[k]=props[k].description||"";$("#tConfirm").value=sp.confirm||"first";$("#tTimeout").value=sp.timeoutSec||120;const so=$("#tScope");so.value=scope==="workspace"?"workspace":"user";so.disabled=!!file||!tWs;$("#tRaw").classList.toggle("hidden",!file);$("#terr").textContent="";tType();$("#tName").focus();}
function tHide(){tEdit=null;tSpec=null;$("#tform").classList.add("hidden");}
$("#newTool").onclick=()=>tShow(null,null,"user");$("#tCancel").onclick=tHide;$("#tType").onchange=tType;["#tCmd","#tUrl","#tHeaders","#tBody"].forEach(s=>$(s).addEventListener("input",tRenderParams));$("#tRaw").onclick=()=>tEdit&&vs.postMessage({type:"openTool",file:tEdit});
$("#tSave").onclick=()=>{document.querySelectorAll("#tParams [data-p]").forEach(i=>PD[i.dataset.p]=i.value);const params=tParamNames().map(p=>({name:p,description:PD[p]||""}));vs.postMessage({type:"saveTool",oldFile:tEdit||"",scope:$("#tScope").value,name:$("#tName").value.trim(),description:$("#tDesc").value.trim(),kind:$("#tType").value,command:$("#tCmd").value,method:$("#tMethod").value,url:$("#tUrl").value.trim(),headers:$("#tHeaders").value,body:$("#tBody").value,params,confirm:$("#tConfirm").value,timeoutSec:Number($("#tTimeout").value)||120});};function r(){const q=$("#q").value.trim().toLowerCase();const v=S.filter(t=>!q||t.name.toLowerCase().includes(q)||t.desc.toLowerCase().includes(q));$("#cnt").textContent=S.filter(t=>t.on).length+" / "+S.length+" 已开启";const g={};v.forEach(t=>(g[t.group]=g[t.group]||[]).push(t));const keys=Object.keys(g);
$("#list").innerHTML=keys.length?keys.map(k=>{const on=g[k].filter(t=>t.on).length,all=on===g[k].length;return '<section class="grp'+(closed.has(k)&&!q?' closed':'')+'"><div class="grp-hd" data-tg="'+esc(k)+'"><span class="chev"></span><span class="grp-t">'+esc(k)+'</span><span class="pill">'+on+' / '+g[k].length+'</span><span class="grow"></span><label class="sw" title="整组开关"><input type="checkbox" data-g="'+esc(k)+'"'+(all?' checked':'')+'><i></i></label></div><div class="grp-bd">'+g[k].map(t=>'<label class="item'+(t.on?'':' off')+'"><div class="grow"><div class="name">'+esc(t.name)+'</div>'+(t.desc?'<div class="muted clamp">'+esc(t.desc)+'</div>':'')+'</div>'+(t.file?'<button class="ghost sm" data-te="'+esc(t.file)+'">编辑</button><button class="ghost sm danger" data-td="'+esc(t.file)+'" data-tn="'+esc(t.name)+'">删除</button>':'')+'<span class="sw"><input type="checkbox" data-n="'+esc(t.name)+'"'+(t.on?' checked':'')+'><i></i></span></label>').join("")+'</div></section>';}).join(""):'<div class="empty">'+(S.length?'没有匹配的工具':'暂无可用工具')+'</div>';}
window.addEventListener("message",e=>{const d=e.data;if(d.type==="state"){S=d.tools;TE=d.errors||[];tWs=!!d.hasWorkspace;r();$("#terrs").innerHTML=TE.length?'<div class="sec"><span class="sec-t">自定义工具加载失败</span></div><div class="card">'+TE.map(x=>'<div class="muted">'+esc(x)+'</div>').join("")+'</div>':"";}if(d.type==="tool")tShow(d.file,d.spec,d.scope);if(d.type==="toolSaved"){toast("已保存，下一轮对话生效");tHide();}if(d.type==="toolError"){$("#terr").textContent=d.text;toast(d.text);}});
$("#q").addEventListener("input",r);$("#rf").onclick=()=>vs.postMessage({type:"refresh"});$("#mcp").onclick=()=>vs.postMessage({type:"mcpJson"});
$("#all").onclick=()=>vs.postMessage({type:"set",on:true,names:S.map(t=>t.name)});$("#none").onclick=()=>vs.postMessage({type:"set",on:false,names:S.map(t=>t.name)});
$("#list").addEventListener("change",e=>{const d=e.target.dataset;if(d.n)vs.postMessage({type:"set",on:e.target.checked,names:[d.n]});if(d.g!==undefined)vs.postMessage({type:"set",on:e.target.checked,names:S.filter(t=>t.group===d.g).map(t=>t.name)});});
$("#list").addEventListener("click",e=>{const te=e.target.closest("[data-te]"),td=e.target.closest("[data-td]");if(te||td){e.preventDefault();if(te)vs.postMessage({type:"loadTool",file:te.dataset.te});else vs.postMessage({type:"deleteTool",file:td.dataset.td,name:td.dataset.tn});return;}if(e.target.closest(".sw"))return;const h=e.target.closest("[data-tg]");if(h){const k=h.dataset.tg;closed.has(k)?closed.delete(k):closed.add(k);r();}});
vs.postMessage({type:"ready"});`, "", [state()]);
}
// AllDe: 「配置指令」窗口（输入框按钮 workbench.action.chat.configureCommands → allde.manageCommands）
// 指令就是 .allde/commands/<名字>.md：正文是发给 AI 的文字，输入 /名字 参数 即发送。用户级 ~/.allde，工作区级 <工作区>/.allde，重名时工作区优先。
var oc_cmd_fs = __toESM(require("node:fs"));
var oc_cmd_path = __toESM(require("node:path"));
var oc_cmd_os = __toESM(require("node:os"));
var OC_CMD_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/;
var ocCommandsPanel;
OC_ICONS.cmd = '<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M9.5 5l-3 6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
function ocCommandDirs() {
  const root = (globalThis.__ocActiveFolder?.() ?? vscode10.workspace.workspaceFolders?.[0])?.uri.fsPath;
  return { root, user: oc_cmd_path.default.join(oc_cmd_os.default.homedir(), ".allde", "commands"), workspace: root ? oc_cmd_path.default.join(root, ".allde", "commands") : void 0 };
}
function ocCommandsState() {
  const dirs = ocCommandDirs();
  const catalog = typeof globalThis.__ocCustomCommandCatalog === "function" ? globalThis.__ocCustomCommandCatalog(dirs.root) : { commands: [], errors: ["自定义指令模块未加载"], reserved: [] };
  return { type: "state", commands: catalog.commands, errors: catalog.errors, reserved: catalog.reserved ?? [], builtins: ocBuiltinCommands(), hasWorkspace: !!dirs.workspace, userDir: dirs.user, workspaceDir: dirs.workspace ?? "" };
}
// AllDe: 内置指令（来自扩展 package.json 的 chatParticipants.commands），在指令窗口里只读列出
function ocBuiltinCommands() {
  try {
    const pkg = vscode10.extensions.getExtension("allde.allde")?.packageJSON ?? vscode10.extensions.all.find((e) => e.packageJSON?.contributes?.chatParticipants?.some((p) => p.id === "allde.agent"))?.packageJSON;
    const out = [];
    for (const p of pkg?.contributes?.chatParticipants ?? []) for (const c of p.commands ?? []) if (c?.name && !out.some((o) => o.name === c.name)) out.push({ name: String(c.name), description: String(c.description ?? "") });
    return out;
  } catch { return []; }
}
function ocCommandOneLine(value, max) {
  return String(value ?? "").replace(/[\r\n]+/g, " ").replace(/\s+#/g, " ").trim().slice(0, max);
}
function ocSaveCommand(msg) {
  const dirs = ocCommandDirs();
  const name = String(msg.name ?? "").trim();
  if (!OC_CMD_NAME_RE.test(name)) throw new Error("指令名只能用字母、数字、- 和 _，以字母或数字开头，最长 48 个字符");
  const reserved = new Set((ocCommandsState().reserved ?? []).map((n) => String(n).toLowerCase()));
  if (reserved.has(name.toLowerCase())) throw new Error("/" + name + " 是内置指令，换一个名字");
  const body = String(msg.body ?? "").replace(/\r\n/g, "\n").trim();
  if (!body) throw new Error("指令内容不能为空");
  const oldPath = typeof msg.oldFile === "string" && msg.oldFile ? msg.oldFile : "";
  const dir = msg.scope === "extra" && oldPath && ocIsCommandFile(oldPath) ? oc_cmd_path.default.dirname(oldPath) : msg.scope === "workspace" ? dirs.workspace : dirs.user;
  if (!dir) throw new Error("没有打开工作区，只能保存为用户级指令");
  const file = oc_cmd_path.default.join(dir, name + ".md");
  const oldFile = typeof msg.oldFile === "string" && msg.oldFile ? msg.oldFile : "";
  const same = oldFile && oc_cmd_path.default.resolve(oldFile).toLowerCase() === file.toLowerCase();
  if (!same && oc_cmd_fs.default.existsSync(file)) throw new Error("已存在同名指令：" + file);
  const fm = [];
  const description = ocCommandOneLine(msg.description, 200);
  const hint = ocCommandOneLine(msg.argumentHint, 120);
  const mode = ["ask", "plan", "code"].includes(msg.mode) ? msg.mode : "";
  const model = ocCommandOneLine(msg.model, 120);
  const tools = Array.isArray(msg.tools) ? msg.tools.map((t) => ocCommandOneLine(t, 80)).filter(Boolean) : [];
  if (description) fm.push("description: " + description);
  if (hint) fm.push("argument-hint: " + hint);
  if (mode) fm.push("mode: " + mode);
  if (model) fm.push("model: " + model);
  if (tools.length) fm.push("tools: [" + tools.join(", ") + "]");
  const content = (fm.length ? "---\n" + fm.join("\n") + "\n---\n" : "") + body + "\n";
  oc_cmd_fs.default.mkdirSync(dir, { recursive: true });
  oc_cmd_fs.default.writeFileSync(file, content, "utf8");
  if (oldFile && !same && ocIsCommandFile(oldFile)) {
    try { oc_cmd_fs.default.unlinkSync(oldFile); } catch {}
  }
  return file;
}
function ocIsCommandFile(file) {
  const resolved = oc_cmd_path.default.resolve(String(file));
  if (!/\.md$/i.test(resolved)) return false;
  const known = ocCommandsState().commands.map((c) => oc_cmd_path.default.resolve(c.file).toLowerCase());
  return known.includes(resolved.toLowerCase());
}
function manageAllDeCommands(context) {
  if (ocCommandsPanel) return ocCommandsPanel.reveal();
  const panel = vscode10.window.createWebviewPanel("allde.commands", "指令", vscode10.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  ocCommandsPanel = panel;
  // AllDe: 指令面板和「工具」面板一样在编辑器页签里打开（不再弹出独立窗口）
  const postCmd = (m) => { try { return Promise.resolve(panel.webview.postMessage(m)).catch(() => false); } catch { return Promise.resolve(false); } };
  const push = () => postCmd(ocCommandsState());
  const watchers = [];
  for (const dir of [ocCommandDirs().user, ocCommandDirs().workspace].filter(Boolean)) {
    try {
      const w = vscode10.workspace.createFileSystemWatcher(new vscode10.RelativePattern(vscode10.Uri.file(dir), "*.md"));
      w.onDidCreate(push); w.onDidChange(push); w.onDidDelete(push);
      watchers.push(w);
    } catch {}
  }
  panel.onDidDispose(() => { ocCommandsPanel = void 0; watchers.forEach((w) => w.dispose()); });
  panel.webview.onDidReceiveMessage(async (msg) => {
    if (ocPanelNotice(msg)) return;
    try {
      if (msg.type === "ready" || msg.type === "refresh") return push();
      if (msg.type === "save") {
        let file;
        try { file = ocSaveCommand(msg); } catch (e) { postCmd({ type: "error", text: String(e?.message ?? e), quick: !!msg.quick }); return; }
        postCmd({ type: "saved", file, quick: !!msg.quick });
        return push();
      }
      if (msg.type === "delete") {
        if (!ocIsCommandFile(msg.file)) throw new Error("只能删除指令目录里的 .md 文件");
        const ok = await vscode10.window.showWarningMessage("删除指令 /" + String(msg.name ?? "") + "？", { modal: true, detail: String(msg.file) }, "删除");
        if (ok !== "删除") return;
        oc_cmd_fs.default.unlinkSync(msg.file);
        postCmd({ type: "deleted" });
        return push();
      }
      if (msg.type === "open") {
        if (!ocIsCommandFile(msg.file)) throw new Error("文件不在指令目录里");
        return vscode10.window.showTextDocument(vscode10.Uri.file(msg.file));
      }
      if (msg.type === "folder") {
        const dirs = ocCommandDirs();
        const dir = msg.scope === "workspace" && dirs.workspace ? dirs.workspace : dirs.user;
        oc_cmd_fs.default.mkdirSync(dir, { recursive: true });
        return vscode10.commands.executeCommand("revealFileInOS", vscode10.Uri.file(dir));
      }
    } catch (e) {
      postCmd({ type: "error", text: String(e?.message ?? e) });
    }
  });
  panel.webview.html = ocWinHtml("指令", `<header class="oc-topbar"><span class="oc-brand" title="自定义指令：在对话里输入 /名字 参数，就把这段文字发给 AI。支持 $ARGUMENTS、$1 $2、@文件路径。">${OC_ICONS.cmd}<span>指令</span></span><span id="cnt" class="pill"></span><div class="oc-top-acts"><label class="search">${OC_ICONS.search}<input id="q" type="text" placeholder="搜索指令名称或内容"></label><button id="fu" class="ghost sm">${OC_ICONS.folder}<span>用户目录</span></button><button id="fw" class="ghost sm">${OC_ICONS.folder}<span>工作区目录</span></button><button id="rf" class="ghost sm" title="刷新">${OC_ICONS.refresh}</button><button id="add" class="primary">＋ 新建指令</button></div></header><main class="oc-main">
<div id="form" class="card form hidden">
<div class="row"><div class="grow"><label>指令名（输入 /名字 使用）</label><input id="fName" type="text" placeholder="例如 draw"></div><div><label>保存位置</label><allde-select id="fScope"><option value="user">用户（所有项目可用）</option><option value="workspace">当前工作区</option></allde-select></div></div>
<label>说明（可选，显示在列表里）</label><input id="fDesc" type="text" placeholder="例如 用画图技能画一张图">
<label>参数提示（可选）</label><input id="fHint" type="text" placeholder="例如 [画什么]">
<label>指令内容（发送给 AI 的文字）</label><textarea id="fBody" rows="8" placeholder="例如：使用一个 skill 去画画：$ARGUMENTS"></textarea>
<div class="bar"><button id="save" class="primary">保存</button><button id="cancel">取消</button><span class="grow"></span><span id="ferr" class="muted"></span></div>
</div>
<div id="list"></div><div id="bi"></div><div id="errs"></div></main>`,
`let S=[],E=[],B=[],edit=null,ws=false;const ICF=IC.file;
function show(c){edit=c||null;$("#form").classList.remove("hidden");$("#fName").value=c?c.name:"";const so=$("#fScope");[...so.options].forEach(o=>{if(o.value==="extra")o.remove();});if(c&&c.scope==="extra"){const o=document.createElement("option");o.value="extra";o.textContent="原附加目录";so.appendChild(o);}so.value=c?(c.scope==="workspace"||c.scope==="extra"?c.scope:"user"):"user";so.disabled=!ws&&!(c&&c.scope==="extra");$("#fDesc").value=c?c.description||"":"";$("#fHint").value=c?c.argumentHint||"":"";$("#fBody").value=c?c.body.trim():"";$("#ferr").textContent="";$("#fName").focus();}
function hide(){edit=null;$("#form").classList.add("hidden");}
function r(){const q=$("#q").value.trim().toLowerCase();const v=S.filter(c=>!q||c.name.toLowerCase().includes(q)||(c.description||"").toLowerCase().includes(q)||c.body.toLowerCase().includes(q));$("#cnt").textContent=S.length+" 个自定义 · "+B.length+" 个内置";
$("#list").innerHTML=v.length?'<div class="card list">'+v.map((c,i)=>'<div class="item" data-i="'+S.indexOf(c)+'"><span class="fi">'+ICF+'</span><div class="grow"><div class="name">/'+esc(c.name)+(c.argumentHint?' <span class="muted">'+esc(c.argumentHint)+'</span>':'')+' <span class="tag">'+(c.scope==="workspace"?"工作区":c.scope==="user"?"用户":"附加目录")+'</span>'+'</div><div class="muted clamp">'+esc(c.description||c.body.trim().slice(0,160))+'</div></div><button class="ghost sm" data-a="edit">编辑</button><button class="ghost sm" data-a="open">打开文件</button><button class="ghost sm danger" data-a="del">删除</button></div>').join("")+'</div>':'<div class="empty">'+(S.length?"没有匹配的指令":"还没有指令。点「新建指令」，写一个名字和要发给 AI 的文字即可。")+'</div>';
$("#bi").innerHTML=B.length&&(!q||B.some(c=>c.name.includes(q)||c.description.toLowerCase().includes(q)))?'<div class="sec"><span class="sec-t">内置指令</span><span class="muted">不能修改，自定义指令不能和它们重名</span></div><div class="card list">'+B.filter(c=>!q||c.name.includes(q)||c.description.toLowerCase().includes(q)).map(c=>'<div class="item"><span class="fi">'+ICF+'</span><div class="grow"><div class="name">/'+esc(c.name)+' <span class="tag">内置</span></div><div class="muted clamp">'+esc(c.description)+'</div></div></div>').join("")+'</div>':"";
$("#errs").innerHTML=E.length?'<div class="sec"><span class="sec-t">加载失败</span></div><div class="card">'+E.map(e=>'<div class="muted">'+esc(e)+'</div>').join("")+'</div>':"";}
window.addEventListener("message",e=>{const d=e.data;if(d.type==="state"){S=d.commands||[];E=d.errors||[];B=d.builtins||[];ws=!!d.hasWorkspace;$("#fw").disabled=!ws;r();}if(d.type==="saved"){toast("已保存");hide();}if(d.type==="deleted"){toast("已删除");}if(d.type==="error"){$("#ferr").textContent=d.text;toast(d.text);}});
$("#q").addEventListener("input",r);$("#add").onclick=()=>show(null);$("#cancel").onclick=hide;$("#rf").onclick=()=>vs.postMessage({type:"refresh"});
$("#fu").onclick=()=>vs.postMessage({type:"folder",scope:"user"});$("#fw").onclick=()=>vs.postMessage({type:"folder",scope:"workspace"});
$("#save").onclick=()=>vs.postMessage({type:"save",name:$("#fName").value.trim(),scope:$("#fScope").value,mode:edit?edit.mode||"":"",description:$("#fDesc").value,argumentHint:$("#fHint").value,body:$("#fBody").value,model:edit?edit.model||"":"",tools:edit&&Array.isArray(edit.tools)?edit.tools:[],oldFile:edit?edit.file:""});
$("#list").addEventListener("click",e=>{const b=e.target.closest("[data-a]");if(!b)return;const c=S[Number(b.closest("[data-i]").dataset.i)];if(!c)return;if(b.dataset.a==="edit")show(c);if(b.dataset.a==="open")vs.postMessage({type:"open",file:c.file});if(b.dataset.a==="del")vs.postMessage({type:"delete",file:c.file,name:c.name});});
vs.postMessage({type:"ready"});`, "", [ocCommandsState()]);
}
var ocAttachPanel;
var ocLastEditorUri;
// AllDe ctxui1808: 记住最后一个编辑器里的非空选区（打开窗口后焦点会离开编辑器）。
var ocLastEditorSel;
// AllDe ctxui1808: 「添加上下文」窗口改成紧凑的 VS Code 原生风格：顶部一个搜索框过滤全部分类，
// 下面按分类（文件 / 符号 / 问题 / 终端）列出紧凑行，可多选，键盘 ↑↓ 移动、空格勾选、Enter 添加、Esc 关闭。
// 只放能真正接到现有功能的分类：
//   文件：当前文件 / 当前选区 / 已打开的编辑器 / 工作区文件搜索（workspace.findFiles）/ 工作区文件夹 / 选择文件… / 选择文件夹…
//   符号：vscode.executeWorkspaceSymbolProvider（以 文件+范围 附加）
//   问题：languages.getDiagnostics 的错误和警告（以 文件+范围 附加，名字里带诊断信息）
//   终端：工作台命令 allde.chat.listChatTerminals / attachContextItems（复用聊天自带的 TerminalContext）
// 网页没有放：AllDe 对话只接收 file / directory / terminalCommand / image 类型的附件，网页附件会被丢掉。
var OC_CTX_CI = { file: 0xea7b, folder: 0xea83, files: 0xeaf0, root: 0xeb46, sel: 0xeb85, search: 0xea6d, error: 0xea87, warning: 0xea6c, terminal: 0xea85, check: 0xeab2, newFile: 0xea7f, openFolder: 0xeaf7, symbol: 0xeb63, code: 0xeae9 };
var OC_CTX_SYM = [0xea7b, 0xea8b, 0xea8b, 0xea8b, 0xeb5b, 0xea8c, 0xeb65, 0xeb5f, 0xea8c, 0xea95, 0xeb61, 0xea8c, 0xea88, 0xeb5d, 0xeb8d, 0xea90, 0xea8f, 0xea8a, 0xea8b, 0xea93, 0xea8f, 0xeb5e, 0xea91, 0xea86, 0xeb64, 0xea92];
function ocCtxRel(uri) {
  try { return vscode10.workspace.asRelativePath(uri, true).replace(/\\/g, "/"); } catch { return uri.fsPath || uri.toString(); }
}
function ocCtxBase(uri) {
  const p = (uri.path || "").replace(/\/+$/, "");
  return p.slice(p.lastIndexOf("/") + 1) || uri.fsPath || uri.toString();
}
function ocCtxGlob(q) {
  // 把查询变成不区分大小写的 glob 片段，去掉 glob 特殊字符。
  return q.replace(/[\\*?\[\]{}!]/g, "").split("").map((c) => {
    const lo = c.toLowerCase(), up = c.toUpperCase();
    return lo !== up ? "[" + lo + up + "]" : c;
  }).join("");
}
function ocCtxRange(r) {
  return [r.start.line + 1, r.start.character + 1, r.end.line + 1, r.end.character + 1];
}
// AllDe ctxdrop1850: 「添加上下文」默认打开工作台里挂在聊天输入栏 "+" 按钮上的下拉框（同「配置模型」下拉）；
// 工作台没有这个命令或下拉打不开（返回值不是 true）时，才退回到下面的独立窗口。
function allDeAttachContext(context) {
  return Promise.resolve(vscode10.commands.executeCommand("allde.chat.openAttachContextDropdown")).then(
    (opened) => opened === true ? void 0 : allDeAttachContextWindow(context),
    () => allDeAttachContextWindow(context)
  );
}
var ocCachedChatTerminals = null;
function allDeAttachContextWindow(context) {
  if (vscode10.window.activeTextEditor) ocLastEditorUri = vscode10.window.activeTextEditor.document.uri;
  {
    const ed = vscode10.window.activeTextEditor;
    if (ed && !ed.selection.isEmpty) ocLastEditorSel = { uri: ed.document.uri, range: ed.selection };
  }
  if (ocAttachPanel) {
    ocAttachPanel.reveal();
    try { void Promise.resolve(ocAttachPanel.webview.postMessage({ type: "focus" })).catch(() => {}); } catch {}
    return;
  }
  const mediaDir = oc_cmd_path.default.join(vscode10.env.appRoot, "out", "media");
  const codiconFile = oc_cmd_path.default.join(mediaDir, "codicon.ttf");
  const panel = vscode10.window.createWebviewPanel("allde.attachContext", "添加上下文", vscode10.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode10.Uri.file(mediaDir)] });
  ocAttachPanel = panel;
  const fileLike = (u) => u && (u.scheme === "file" || u.scheme === "vscode-remote" || u.scheme === "untitled");
  const tabs = () => {
    const seen = new Set(), out = [];
    for (const g of vscode10.window.tabGroups.all) for (const t of g.tabs) {
      const u = t.input?.uri;
      if (u && (u.scheme === "file" || u.scheme === "vscode-remote") && !seen.has(u.toString())) { seen.add(u.toString()); out.push({ uri: u.toString(), name: t.label, path: ocCtxRel(u) }); }
    }
    return out;
  };
  const diags = () => {
    const out = [];
    for (const [uri, list] of vscode10.languages.getDiagnostics()) {
      if (!fileLike(uri)) continue;
      for (const d of list) {
        if (d.severity !== vscode10.DiagnosticSeverity.Error && d.severity !== vscode10.DiagnosticSeverity.Warning) continue;
        out.push({ uri: uri.toString(), path: ocCtxRel(uri), line: d.range.start.line + 1, range: ocCtxRange(d.range), err: d.severity === vscode10.DiagnosticSeverity.Error, msg: String(d.message || "").split(/\r?\n/)[0].slice(0, 240), src: d.source ? String(d.source) : "" });
      }
    }
    out.sort((a, b) => (a.err === b.err ? 0 : a.err ? -1 : 1) || a.path.localeCompare(b.path) || a.line - b.line);
    return out.slice(0, 300);
  };
  const terminals = async () => {
    try {
      const r = await vscode10.commands.executeCommand("allde.chat.listChatTerminals");
      if (Array.isArray(r)) { ocCachedChatTerminals = r; return r; }
      return [];
    } catch { return null; }
  };
  const syncState = () => {
    const cur = ocLastEditorUri && fileLike(ocLastEditorUri) ? { uri: ocLastEditorUri.toString(), name: ocCtxBase(ocLastEditorUri), path: ocCtxRel(ocLastEditorUri) } : null;
    const sel = ocLastEditorSel && fileLike(ocLastEditorSel.uri) ? { uri: ocLastEditorSel.uri.toString(), name: ocCtxBase(ocLastEditorSel.uri), path: ocCtxRel(ocLastEditorSel.uri), range: ocCtxRange(ocLastEditorSel.range) } : null;
    const roots = (vscode10.workspace.workspaceFolders ?? []).map((f) => ({ uri: f.uri.toString(), name: f.name, path: f.uri.fsPath }));
    return { current: cur, selection: sel, tabs: tabs(), roots, diags: diags(), terminals: ocCachedChatTerminals };
  };
  const postAttach = (m) => { try { return Promise.resolve(panel.webview.postMessage(m)).catch(() => false); } catch { return Promise.resolve(false); } };
  const state = async () => {
    const base = syncState();
    const terms = await terminals();
    if (ocAttachPanel === panel) postAttach({ type: "state", ...base, terminals: terms });
  };
  let stateTimer;
  const stateSoon = () => { clearTimeout(stateTimer); stateTimer = setTimeout(() => { if (ocAttachPanel === panel) state(); }, 250); };
  let searchCts;
  const search = async (q, seq) => {
    searchCts?.cancel();
    const cts = searchCts = new vscode10.CancellationTokenSource();
    const query = String(q || "").trim();
    const res = { type: "results", seq, files: [], folders: [], symbols: [] };
    if (query && vscode10.workspace.workspaceFolders?.length) {
      const g = ocCtxGlob(query);
      const [files, symbols] = await Promise.all([
        g ? Promise.resolve(vscode10.workspace.findFiles("**/*" + g + "*", "**/{node_modules,.git}/**", 60, cts.token)).catch(() => []) : Promise.resolve([]),
        query.length >= 2 ? Promise.resolve(vscode10.commands.executeCommand("vscode.executeWorkspaceSymbolProvider", query)).catch(() => []) : Promise.resolve([])
      ]);
      if (cts.token.isCancellationRequested) return;
      const lq = query.toLowerCase(), dirs = new Map();
      for (const u of files ?? []) {
        res.files.push({ uri: u.toString(), name: ocCtxBase(u), path: ocCtxRel(u) });
        let d = vscode10.Uri.joinPath(u, "..");
        for (let i = 0; i < 6 && d && !dirs.has(d.toString()); i++) {
          if (!vscode10.workspace.getWorkspaceFolder(d) || vscode10.workspace.workspaceFolders.some((f) => f.uri.toString() === d.toString())) break;
          if (ocCtxBase(d).toLowerCase().includes(lq)) dirs.set(d.toString(), { uri: d.toString(), name: ocCtxBase(d), path: ocCtxRel(d) });
          d = vscode10.Uri.joinPath(d, "..");
        }
      }
      res.folders = [...dirs.values()].slice(0, 10);
      for (const s of (symbols ?? []).slice(0, 40)) {
        const loc = s.location;
        if (!loc?.uri || !fileLike(loc.uri)) continue;
        res.symbols.push({ uri: loc.uri.toString(), name: String(s.name), kind: Number(s.kind) || 0, container: s.containerName ? String(s.containerName) : "", path: ocCtxRel(loc.uri), line: loc.range ? loc.range.start.line + 1 : 1, range: loc.range ? ocCtxRange(loc.range) : null });
      }
    }
    if (ocAttachPanel === panel) postAttach(res);
  };
  const subs = [
    vscode10.window.onDidChangeActiveTextEditor((e) => { if (e) { ocLastEditorUri = e.document.uri; ocLastEditorSel = e.selection.isEmpty ? void 0 : { uri: e.document.uri, range: e.selection }; stateSoon(); } }),
    vscode10.window.onDidChangeTextEditorSelection((e) => { if (e.textEditor === vscode10.window.activeTextEditor) { const s = e.selections[0]; ocLastEditorSel = s && !s.isEmpty ? { uri: e.textEditor.document.uri, range: s } : void 0; stateSoon(); } }),
    vscode10.window.tabGroups.onDidChangeTabs(() => stateSoon()),
    vscode10.languages.onDidChangeDiagnostics(() => stateSoon()),
    vscode10.window.onDidOpenTerminal(() => stateSoon()),
    vscode10.window.onDidCloseTerminal(() => stateSoon()),
    panel.onDidChangeViewState((e) => { if (e.webviewPanel.active) { state(); postAttach({ type: "focus" }); } })
  ];
  panel.onDidDispose(() => { ocAttachPanel = void 0; clearTimeout(stateTimer); searchCts?.cancel(); subs.forEach((s) => s.dispose()); });
  // items: {type:"file",uri,range?,name?} | {type:"folder",uri} | {type:"terminal",id}
  const attachItems = async (items) => {
    if (!items?.length) return 0;
    try {
      const r = await vscode10.commands.executeCommand("allde.chat.attachContextItems", items);
      if (r && typeof r.added === "number") {
        if (r.failed) vscode10.window.showWarningMessage("有 " + r.failed + " 项没能添加到对话。");
        return r.added;
      }
    } catch {}
    // 工作台还没有 allde.chat.attachContextItems 时：文件/文件夹退回到自带的 attachFile / attachFolder（整份文件，不带范围）。
    const files = items.filter((i) => i.type === "file").map((i) => vscode10.Uri.parse(i.uri));
    const folders = items.filter((i) => i.type === "folder").map((i) => vscode10.Uri.parse(i.uri));
    if (files.length) await vscode10.commands.executeCommand("workbench.action.chat.attachFile", files[0], files);
    if (folders.length) await vscode10.commands.executeCommand("workbench.action.chat.attachFolder", folders[0], folders);
    const skipped = items.length - files.length - folders.length;
    if (skipped) vscode10.window.showWarningMessage("当前版本还不能附加 " + skipped + " 项终端内容。");
    return files.length + folders.length;
  };
  panel.webview.onDidReceiveMessage(async (msg) => {
    if (ocPanelNotice(msg)) return;
    try {
      if (msg.type === "ready") return state();
      if (msg.type === "query") return search(msg.q, msg.seq);
      if (msg.type === "close") return panel.dispose();
      if (msg.type === "add") {
        const n = await attachItems(msg.items ?? []);
        if (n) panel.dispose();
        return;
      }
      if (msg.type === "pick") {
        const folder = msg.kind === "folder";
        const picked = await vscode10.window.showOpenDialog({ canSelectMany: true, canSelectFiles: !folder, canSelectFolders: folder, defaultUri: (globalThis.__ocActiveFolder?.() ?? vscode10.workspace.workspaceFolders?.[0])?.uri, openLabel: "添加到对话" });
        if (!picked?.length) return postAttach({ type: "focus" });
        const n = await attachItems(picked.map((u) => ({ type: folder ? "folder" : "file", uri: u.toString() })));
        if (n) panel.dispose();
      }
    } catch (e) { vscode10.window.showErrorMessage("添加上下文失败：" + (e?.message ?? e)); }
  });
  const n = ocNonce();
  const fontUrl = ocFs.existsSync(codiconFile) ? panel.webview.asWebviewUri(vscode10.Uri.file(codiconFile)).toString() : "";
  const css = (fontUrl ? "@font-face{font-family:oc-codicon;font-display:block;src:url(\"" + fontUrl + "\") format(\"truetype\")}" : "") +
    "*{box-sizing:border-box}html,body{margin:0;padding:0;height:100%}" +
    "body{font-family:var(--vscode-font-family,\"Segoe UI Variable Text\",\"Segoe UI\",system-ui,sans-serif);font-size:13px;color:var(--vscode-foreground);background:var(--ad-bg-canvas,var(--vscode-editor-background));overflow:hidden;-webkit-font-smoothing:antialiased}" +
    ".ci{font-family:oc-codicon;font-style:normal;font-size:15px;line-height:15px;width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;flex:none;-webkit-font-smoothing:antialiased}" +
    ".wrap{width:100%;height:100vh;display:flex;flex-direction:column;background:var(--ad-bg-canvas,var(--vscode-editor-background))}" +
    ".hdr{flex:none;display:flex;align-items:center;gap:8px;min-height:38px;padding:0 14px;border-bottom:1px solid var(--ad-line-subtle,color-mix(in srgb,var(--vscode-foreground) 7%,transparent));background:color-mix(in srgb,var(--vscode-editor-background) 92%,transparent)}" +
    ".hdr-t{display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:600;color:var(--vscode-foreground);white-space:nowrap}.hdr-t .ci{opacity:.88}" +
    ".hdr-sub{font-size:11.5px;color:var(--vscode-descriptionForeground);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".top{padding:8px 14px 6px;flex:none}" +
    ".sb{display:flex;align-items:center;gap:6px;height:30px;padding:0 10px;background:var(--ad-bg-input,var(--vscode-input-background));color:var(--vscode-input-foreground,var(--vscode-foreground));border:1px solid var(--ad-surface-stroke,color-mix(in srgb,var(--vscode-foreground) 6%,transparent));border-radius:var(--ad-radius-s,6px);transition:border-color 80ms ease-out,background-color 80ms ease-out}" +
    ".sb:hover,.sb:focus-within{border-color:var(--ad-line-hover,rgba(255,255,255,.16));background:var(--ad-bg-input-focus,var(--vscode-input-background));outline:none}" +
    ".sb .ci{opacity:.7}.sb input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:inherit;font:inherit;font-size:12.5px;padding:0}" +
    ".sb input::placeholder{color:var(--vscode-input-placeholderForeground)}" +
    ".list{flex:1 1 auto;min-height:0;overflow-y:auto;padding:0 10px 6px;outline:none}" +
    ".gh{display:flex;align-items:center;gap:6px;height:26px;padding:0 8px;margin-top:6px;color:var(--vscode-descriptionForeground);font-size:11px;font-weight:600;letter-spacing:.02em;border-top:1px solid var(--ad-line-subtle,color-mix(in srgb,var(--vscode-foreground) 6%,transparent))}" +
    ".gh:first-child{border-top:0;margin-top:2px}.gh .ci{font-size:13.5px;opacity:.8}.gh .cnt{font-weight:500;font-size:10.5px;padding:0 6px;line-height:15px;border-radius:999px;background:color-mix(in srgb,var(--vscode-foreground) 7.5%,transparent)}" +
    ".row{display:flex;align-items:center;gap:7px;height:28px;padding:0 10px 0 8px;margin:1px 0;cursor:pointer;white-space:nowrap;border:1px solid transparent;border-radius:var(--ad-radius-s,6px);transition:background-color 80ms ease-out}" +
    ".row:hover{background:var(--ad-bg-hover,var(--vscode-list-hoverBackground))}" +
    ".row.act{background:var(--ad-bg-selected,var(--vscode-list-activeSelectionBackground));color:var(--vscode-foreground);box-shadow:inset 2.5px 0 0 var(--ad-accent,var(--vscode-button-background,var(--vscode-focusBorder)))}" +
    ".list:focus .row.act{outline:none}" +
    ".row .nm{overflow:hidden;text-overflow:ellipsis;flex:0 1 auto;min-width:0;font-weight:500}.row .ds{overflow:hidden;text-overflow:ellipsis;flex:1 1 0;min-width:0;opacity:.68;font-size:12px}" +
    ".row.act .ds{opacity:.85}.row .tg{flex:none;font-size:11px;line-height:17px;padding:0 6px;border-radius:var(--ad-radius-s,6px);background:color-mix(in srgb,var(--vscode-foreground) 7%,transparent);color:var(--vscode-descriptionForeground)}" +
    ".ck{width:15px;height:15px;flex:none;border-radius:4px;border:1px solid var(--ad-line-hover,rgba(128,128,128,.45));background:var(--vscode-checkbox-background,transparent);color:var(--vscode-button-foreground,#fff);display:inline-flex;align-items:center;justify-content:center;transition:background-color 80ms ease-out,border-color 80ms ease-out}" +
    ".ck .ci{font-size:12px;visibility:hidden}.row.on .ck{background:var(--vscode-button-background);border-color:var(--vscode-button-background)}.row.on .ck .ci{visibility:visible}" +
    ".ck.none{border-color:transparent;background:transparent}" +
    ".err{color:var(--vscode-problemsErrorIcon-foreground,var(--vscode-editorError-foreground))}.wrn{color:var(--vscode-problemsWarningIcon-foreground,var(--vscode-editorWarning-foreground))}" +
    ".row.act .err,.row.act .wrn{color:inherit}" +
    ".hint{padding:3px 10px 5px 31px;font-size:12px;opacity:.6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".empty{padding:24px 10px;opacity:.7;text-align:center}" +
    ".ft{flex:none;display:flex;align-items:center;gap:8px;padding:8px 14px;border-top:1px solid var(--ad-line-subtle,color-mix(in srgb,var(--vscode-foreground) 7%,transparent));background:color-mix(in srgb,var(--vscode-foreground) 1.8%,var(--vscode-editor-background));font-size:12px}" +
    ".ft .k{opacity:.65;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}.ft .c{flex:none;font-weight:500}" +
    "kbd{font:inherit;font-size:11px;padding:0 5px;border-radius:4px;border:1px solid var(--ad-line-subtle,rgba(128,128,128,.32));background:var(--ad-bg-1,transparent);color:var(--vscode-keybindingLabel-foreground,inherit)}" +
    "button{font:inherit;font-size:12px;height:26px;padding:0 12px;border-radius:var(--ad-radius-s,6px);cursor:pointer;border:1px solid transparent;transition:background-color 80ms ease-out,border-color 80ms ease-out}" +
    "button.p{background:var(--vscode-button-background);color:var(--vscode-button-foreground)}button.p:hover{background:var(--vscode-button-hoverBackground)}" +
    "button.s{background:var(--ad-bg-2,var(--vscode-button-secondaryBackground));color:var(--vscode-foreground)}button.s:hover{background:var(--ad-bg-hover,var(--vscode-button-secondaryHoverBackground));border-color:var(--ad-line-hover,rgba(255,255,255,.16))}" +
    "button:disabled{opacity:.5;cursor:default}button:focus-visible{outline:1px solid var(--ad-line-hover,rgba(255,255,255,.16));outline-offset:1px}";
  const script = "const vs=acquireVsCodeApi();const $=s=>document.querySelector(s);" +
    "const esc=s=>String(s??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'})[c]);" +
    "const CI=" + JSON.stringify(OC_CTX_CI) + ",SYM=" + JSON.stringify(OC_CTX_SYM) + ";" +
    "const ic=(c,cls)=>'<i class=\"ci'+(cls?' '+cls:'')+'\">'+String.fromCharCode(c)+'</i>';" +
    "let S=" + ocSafeBootJson(syncState()) + ",__lastSig=JSON.stringify(S),R={files:[],folders:[],symbols:[]},seq=0,rseq=0,sel=new Map(),rows=[],act=-1,qt;" +
    "const q=()=>$('#q').value.trim();const has=(t,lq)=>!lq||String(t||'').toLowerCase().includes(lq);" +
    "function build(){const lq=q().toLowerCase(),G=[],seen=new Set();" +
    "const F=[];const addF=(it)=>{if(seen.has(it.key))return;seen.add(it.key);F.push(it);};" +
    "if(S.current&&has(S.current.name+' '+S.current.path,lq))addF({key:'f:'+S.current.uri,icon:CI.file,name:S.current.name,desc:S.current.path,tag:'当前文件',item:{type:'file',uri:S.current.uri}});" +
    "if(S.selection&&has(S.selection.name+' '+S.selection.path,lq)){const r=S.selection.range;addF({key:'s:'+S.selection.uri+'#'+r.join(','),icon:CI.sel,name:S.selection.name+':'+r[0]+(r[2]!==r[0]?'-'+r[2]:''),desc:S.selection.path,tag:'当前选区',item:{type:'file',uri:S.selection.uri,range:r}});}" +
    "for(const t of S.tabs)if(has(t.name+' '+t.path,lq))addF({key:'f:'+t.uri,icon:CI.file,name:t.name,desc:t.path,tag:'已打开',item:{type:'file',uri:t.uri}});" +
    "if(lq)for(const t of R.files)addF({key:'f:'+t.uri,icon:CI.file,name:t.name,desc:t.path,item:{type:'file',uri:t.uri}});" +
    "for(const t of S.roots)if(has(t.name,lq))addF({key:'d:'+t.uri,icon:CI.root,name:t.name,desc:'工作区文件夹',item:{type:'folder',uri:t.uri}});" +
    "if(lq)for(const t of R.folders)addF({key:'d:'+t.uri,icon:CI.folder,name:t.name,desc:t.path,item:{type:'folder',uri:t.uri}});" +
    "F.push({key:'a:files',icon:CI.newFile,name:'选择文件…',desc:'从磁盘选择，可多选',action:'files'});F.push({key:'a:folder',icon:CI.openFolder,name:'选择文件夹…',desc:'附加整个文件夹',action:'folder'});" +
    "G.push({title:'文件',icon:CI.files,rows:F});" +
    "if(lq.length>=2){const Y=R.symbols.filter(s=>s.range).map(s=>({key:'y:'+s.uri+'#'+s.range.join(','),icon:SYM[s.kind]||CI.symbol,name:s.name,desc:(s.container?s.container+' · ':'')+s.path+':'+s.line,item:{type:'file',uri:s.uri,range:s.range,name:s.name}}));G.push({title:'符号',icon:CI.symbol,rows:Y,hint:Y.length?'':(rseq<seq?'正在搜索…':'没有匹配的符号')});}" +
    "else G.push({title:'符号',icon:CI.symbol,rows:[],hint:'输入至少 2 个字符搜索工作区符号'});" +
    "const P=S.diags.filter(d=>has(d.msg+' '+d.path+' '+d.src,lq)).slice(0,100).map(d=>({key:'p:'+d.uri+'#'+d.range.join(',')+d.msg,icon:d.err?CI.error:CI.warning,icls:d.err?'err':'wrn',name:d.msg,desc:d.path+':'+d.line+(d.src?' · '+d.src:''),item:{type:'file',uri:d.uri,range:d.range,name:(d.err?'错误: ':'警告: ')+d.msg}}));" +
    "if(P.length||!lq)G.push({title:'问题',icon:CI.warning,rows:P,count:S.diags.length,hint:P.length?'':'没有错误或警告'});" +
    "if(S.terminals){const T=S.terminals.filter(t=>has(t.title+' '+t.lastCommand,lq)).map(t=>({key:'t:'+t.id,icon:CI.terminal,name:t.title||('终端 '+t.id),desc:t.hasSelection?'附加选中的文本':(t.lastCommand?'最近命令：'+t.lastCommand:'附加最近的输出'),item:{type:'terminal',id:t.id}}));if(T.length||!lq)G.push({title:'终端',icon:CI.terminal,rows:T,hint:T.length?'':'没有打开的终端'});}" +
    "return G;}" +
    "function render(keep){const G=build(),L=$('#list');rows=[];let h='';for(const g of G){if(!g.rows.length&&!g.hint)continue;h+='<div class=\"gh\">'+ic(g.icon)+'<span>'+esc(g.title)+'</span>'+(g.rows.length?'<span class=\"cnt\">'+(g.count&&g.count>g.rows.length?g.rows.length+'/'+g.count:g.rows.length)+'</span>':'')+'</div>';" +
    "for(const r of g.rows){const i=rows.length;rows.push(r);const on=sel.has(r.key);h+='<div class=\"row'+(on?' on':'')+'\" data-i=\"'+i+'\" title=\"'+esc(r.desc?r.name+' — '+r.desc:r.name)+'\">'+(r.action?'<span class=\"ck none\"></span>':'<span class=\"ck\">'+ic(CI.check)+'</span>')+ic(r.icon,r.icls)+'<span class=\"nm\">'+esc(r.name)+'</span><span class=\"ds\">'+esc(r.desc||'')+'</span>'+(r.tag?'<span class=\"tg\">'+esc(r.tag)+'</span>':'')+'</div>';}" +
    "if(g.hint)h+='<div class=\"hint\">'+esc(g.hint)+'</div>';}" +
    "L.innerHTML=h||'<div class=\"empty\">没有匹配的内容</div>';if(!keep||act>=rows.length)act=rows.length?0:-1;mark();foot();}" +
    "function mark(scroll){document.querySelectorAll('.row.act').forEach(e=>e.classList.remove('act'));const e=document.querySelector('.row[data-i=\"'+act+'\"]');if(e){e.classList.add('act');if(scroll)e.scrollIntoView({block:'nearest'});}}" +
    "function foot(){const n=sel.size;$('#cnt').textContent=n?'已选 '+n+' 项':'未选择';$('#add').disabled=!n;$('#add').textContent=n?'添加 ('+n+')':'添加';}" +
    "function toggle(i){const r=rows[i];if(!r)return;if(r.action){vs.postMessage({type:'pick',kind:r.action});return;}if(sel.has(r.key))sel.delete(r.key);else sel.set(r.key,r.item);const e=document.querySelector('.row[data-i=\"'+i+'\"]');if(e)e.classList.toggle('on',sel.has(r.key));foot();}" +
    "function addSel(){if(sel.size){vs.postMessage({type:'add',items:[...sel.values()]});return;}const r=rows[act];if(!r)return;if(r.action)vs.postMessage({type:'pick',kind:r.action});else vs.postMessage({type:'add',items:[r.item]});}" +
    "function move(d){if(!rows.length)return;act=act<0?0:Math.max(0,Math.min(rows.length-1,act+d));mark(true);}" +
    "function query(){clearTimeout(qt);render();const v=q();seq++;const s=seq;if(!v){R={files:[],folders:[],symbols:[]};rseq=s;render();return;}qt=setTimeout(()=>vs.postMessage({type:'query',q:v,seq:s}),150);}" +
    "window.addEventListener('message',e=>{const d=e.data;if(d.type==='state'){const nx={current:d.current,selection:d.selection,tabs:d.tabs,roots:d.roots,diags:d.diags,terminals:d.terminals},sg=JSON.stringify(nx);if(sg===__lastSig)return;__lastSig=sg;S=nx;render(true);}if(d.type==='results'&&d.seq===seq){R=d;rseq=d.seq;render(true);}if(d.type==='focus')$('#q').focus();});" +
    "$('#q').addEventListener('input',query);" +
    "document.addEventListener('keydown',e=>{const inQ=document.activeElement===$('#q');" +
    "if(e.key==='Escape'){e.preventDefault();vs.postMessage({type:'close'});return;}" +
    "if(e.key==='ArrowDown'){e.preventDefault();move(1);if(inQ&&rows.length)$('#list').focus();return;}" +
    "if(e.key==='ArrowUp'){e.preventDefault();if(!inQ&&act<=0){$('#q').focus();return;}move(-1);return;}" +
    "if(e.key==='PageDown'||e.key==='PageUp'){e.preventDefault();move(e.key==='PageDown'?10:-10);return;}" +
    "if(e.key==='Enter'){if(document.activeElement&&document.activeElement.tagName==='BUTTON')return;e.preventDefault();addSel();return;}" +
    "if(e.key===' '&&!inQ){e.preventDefault();toggle(act);return;}" +
    "if(!inQ&&e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){$('#q').focus();}});" +
    "$('#list').addEventListener('click',e=>{const r=e.target.closest('.row');if(!r)return;act=Number(r.dataset.i);mark();toggle(act);});" +
    "$('#list').addEventListener('dblclick',e=>{const r=e.target.closest('.row');if(!r)return;const it=rows[Number(r.dataset.i)];if(it&&!it.action){sel.delete(it.key);vs.postMessage({type:'add',items:[...sel.values(),it.item]});}});" +
    "$('#add').onclick=addSel;$('#cancel').onclick=()=>vs.postMessage({type:'close'});" +
    "render();$('#q').focus();vs.postMessage({type:'ready'});";
  panel.webview.html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; font-src ' + panel.webview.cspSource + "; style-src 'nonce-" + n + "'; script-src 'nonce-" + n + "';\"><style nonce=\"" + n + '">' + css + "</style><title>添加上下文</title></head><body>" +
    '<div class="wrap"><header class="hdr"><span class="hdr-t"><i class="ci">' + String.fromCharCode(OC_CTX_CI.files) + '</i><span>添加上下文</span></span><span class="hdr-sub">选择文件、符号、诊断问题或终端输出附加到当前对话</span></header><div class="top"><label class="sb"><i class="ci">' + String.fromCharCode(OC_CTX_CI.search) + '</i><input id="q" type="text" spellcheck="false" autocomplete="off" placeholder="搜索文件、符号、问题、终端" aria-label="搜索上下文"></label></div>' +
    '<div id="list" class="list" tabindex="0" role="listbox" aria-multiselectable="true"></div>' +
    '<div class="ft"><span id="cnt" class="c">未选择</span><span class="k"><kbd>↑</kbd><kbd>↓</kbd> 移动 · <kbd>空格</kbd> 勾选 · <kbd>Enter</kbd> 添加 · <kbd>Esc</kbd> 关闭</span><button id="cancel" class="s">取消</button><button id="add" class="p" disabled>添加</button></div></div>' +
    '<script nonce="' + n + '">' + script + "</script></body></html>";
}

// AllDe ai-plugins-step01: "Skill" window (allde.manageSkills) and "Plugins" window (allde.managePlugins), same style as the "Tools" window.
// AllDe market-step01: everything downloaded from the internet lives in the "Market" window (allde.openMarket); the Skill / Plugins windows only manage what is installed.
OC_ICONS.skill = '<svg viewBox="0 0 16 16"><path d="M3 2.5h7.5l2.5 2.5v8.5H3z M10.5 2.5V5H13 M5.5 8h5 M5.5 10.5h3.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"/></svg>';
OC_ICONS.market = '<svg viewBox="0 0 16 16"><path d="M2 5.5l1.2-3h9.6L14 5.5v1a2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0z M3 8.3V13.5h10V8.3 M6.5 13.5v-3h3v3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
OC_ICONS.refresh = '<svg viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.5-3.6 M13 2.5v3h-3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
OC_UI_CSS += ".warn{color:var(--vscode-editorWarning-foreground)}.chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}.chip{font-size:11px;line-height:18px;padding:0 7px;border-radius:var(--ad-radius-s,6px);border:1px solid transparent;background:color-mix(in srgb,var(--vscode-foreground) 6.5%,transparent);color:var(--vscode-descriptionForeground);white-space:nowrap}.chip.dim{opacity:.55}.chip.ok{background:color-mix(in srgb,var(--vscode-testing-iconPassed,#73c991) 12%,transparent);color:var(--vscode-testing-iconPassed,#73c991)}.chip.upd{background:color-mix(in srgb,var(--vscode-textLink-foreground) 12%,transparent);color:var(--vscode-textLink-foreground)}.chip.warn{background:color-mix(in srgb,var(--vscode-editorWarning-foreground) 12%,transparent);color:var(--vscode-editorWarning-foreground)}.chip.bad{background:color-mix(in srgb,var(--vscode-errorForeground) 12%,transparent);color:var(--vscode-errorForeground)}.busy .acts button,.busy .tabs{opacity:.6;pointer-events:none}"
  + ".acts{display:flex;gap:6px;align-items:center;flex:none}.item .acts{margin-left:auto}.sep{width:1px;height:18px;background:var(--bd);margin:0 2px}"
  + ".tabs{display:flex;gap:4px;border-bottom:1px solid var(--bd);margin:0 0 14px;overflow-x:auto}.tab{position:relative;border:0;border-radius:var(--ad-radius-s,6px) var(--ad-radius-s,6px) 0 0;background:transparent;padding:7px 12px 8px;font-size:12.5px;font-weight:500;color:var(--vscode-panelTitle-inactiveForeground,var(--vscode-descriptionForeground))}.tab:after{content:\"\";position:absolute;left:10px;right:10px;bottom:-1px;height:2px;border-radius:2px;background:var(--ad-accent,var(--vscode-focusBorder));transform:scaleX(0);transition:transform var(--mid) var(--ease)}.tab:hover{background:var(--hv);border-color:transparent;color:var(--vscode-foreground)}.tab.on{color:var(--vscode-foreground);font-weight:600}.tab.on:after{transform:scaleX(1)}.tab:active{transform:none}.tab .pill{margin-left:4px}"
  + "details.more{border:1px solid var(--ad-line-rest,transparent);border-radius:var(--r);background:var(--bg2);margin:14px 0 10px;transition:border-color var(--fast) ease-out}details.more:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.18))}details.more>summary{cursor:pointer;padding:9px 12px;user-select:none;list-style:none;display:flex;gap:8px;align-items:center}details.more>summary::-webkit-details-marker{display:none}details.more>summary:before{content:'›';display:inline-block;width:10px;opacity:.7;transition:transform var(--mid) var(--ease)}details.more[open]>summary:before{transform:rotate(90deg)}details.more>.in{padding:2px 14px 12px;border-top:1px solid var(--bd)}details.more[open]>.in{animation:oc-open .2s var(--ease) both}"
  + ".status{min-height:18px;margin:-4px 0 10px}.note{margin:12px 2px 0}.sugs{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-top:10px}.item .name .tag{background:transparent;color:var(--vscode-descriptionForeground);padding:0;margin-left:8px;font-weight:400}.item.static{cursor:default}"
  + "#st.mk:empty{display:none}.mk-ico{width:38px;height:38px;border-radius:var(--ad-radius-s,6px);flex:none;object-fit:contain;align-self:flex-start;margin-top:1px}#sort{flex:none;max-width:150px}";
var ocSkillsPanel;
function ocWorkspaceRoot() {
  return (globalThis.__ocActiveFolder?.() ?? vscode10.workspace.workspaceFolders?.[0])?.uri.fsPath;
}
function ocUserMcpJson(context) {
  return oc_cmd_path.default.join(oc_cmd_path.default.dirname(oc_cmd_path.default.dirname(context.globalStorageUri.fsPath)), "mcp.json");
}
function manageAllDeSkills(context) {
  if (ocSkillsPanel) return ocSkillsPanel.reveal();
  const panel = vscode10.window.createWebviewPanel("allde.skills", "Skill", vscode10.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  ocSkillsPanel = panel;
  const state = () => {
    const cat = listAiSkills(ocWorkspaceRoot());
    const roots = [oc_cmd_path.default.join(oc_cmd_os.default.homedir(), ".allde", "skills"), ...(vscode10.workspace.workspaceFolders ?? []).map((f) => oc_cmd_path.default.join(f.uri.fsPath, ".allde", "skills"))].map((d) => oc_cmd_path.default.resolve(d).toLowerCase());
    const skills = cat.skills.map((s) => ({ ...s, deletable: roots.includes(oc_cmd_path.default.dirname(oc_cmd_path.default.dirname(oc_cmd_path.default.resolve(s.file))).toLowerCase()) }));
    return { type: "state", enabled: cat.enabled, skills, sources: cat.sources, hasWorkspace: !!ocWorkspaceRoot() };
  };
  const postSkill = (m) => { try { return Promise.resolve(panel.webview.postMessage(m)).catch(() => false); } catch { return Promise.resolve(false); } };
  const post = () => postSkill(state());
  let watcher;
  try {
    watcher = vscode10.workspace.createFileSystemWatcher("**/{SKILL,skill}.md");
    watcher.onDidChange(post); watcher.onDidCreate(post); watcher.onDidDelete(post);
  } catch {}
  panel.onDidDispose(() => { ocSkillsPanel = void 0; watcher?.dispose(); });
  panel.onDidChangeViewState(() => { if (panel.visible) post(); });
  panel.webview.onDidReceiveMessage(async (msg) => {
    if (ocPanelNotice(msg)) return;
    try {
      if (msg.type === "ready" || msg.type === "refresh") return post();
      if (msg.type === "master") { setAiSkillsEnabled(!!msg.on); return post(); }
      if (msg.type === "set") { setAiSkillEnabled(msg.names ?? [], !!msg.on); return post(); }
      if (msg.type === "open") return vscode10.window.showTextDocument(vscode10.Uri.file(String(msg.file)));
      if (msg.type === "reveal") return vscode10.commands.executeCommand("revealFileInOS", vscode10.Uri.file(String(msg.file)));
      if (msg.type === "market") return vscode10.commands.executeCommand("allde.openMarket", "skill");
      if (msg.type === "openDir") {
        const dir = oc_cmd_path.default.join(oc_cmd_os.default.homedir(), ".allde", "skills");
        oc_cmd_fs.default.mkdirSync(dir, { recursive: true });
        return vscode10.commands.executeCommand("revealFileInOS", vscode10.Uri.file(dir));
      }
      if (msg.type === "create") {
        try {
          const file = createAiSkill(msg.scope, ocWorkspaceRoot(), msg.name, msg.description);
          postSkill({ type: "saved" });
          post();
          return vscode10.window.showTextDocument(vscode10.Uri.file(file));
        } catch (e) { return postSkill({ type: "error", text: String(e?.message ?? e) }); }
      }
      if (msg.type === "import") {
        const pick = await vscode10.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, openLabel: "导入这个 Skill 文件夹" });
        if (!pick?.[0]) return;
        const names = importAiSkillFolder(pick[0].fsPath, msg.scope, ocWorkspaceRoot());
        postSkill({ type: "toast", text: "已导入：" + names.join("、") });
        return post();
      }
      if (msg.type === "delete") {
        const ok = await vscode10.window.showWarningMessage("删除 Skill " + String(msg.name ?? "") + "？整个文件夹都会删除。", { modal: true, detail: oc_cmd_path.default.dirname(String(msg.file)) }, "删除");
        if (ok !== "删除") return;
        deleteAiSkill(msg.file);
        return post();
      }
    } catch (e) { vscode10.window.showErrorMessage("Skill 窗口操作失败：" + (e?.message ?? e)); }
  });
  panel.webview.html = ocWinHtml("Skill", `<header class="oc-topbar"><span class="oc-brand" title="AI 遇到对应的任务时按名字加载 Skill（SKILL.md）。关掉的 Skill 下一轮对话不再生效。">${OC_ICONS.skill}<span>Skill</span></span><span id="cnt" class="pill"></span><label class="oc-sw-inline" title="总开关：关闭后对话完全不使用 Skill"><span class="sw"><input id="master" type="checkbox"><i></i></span><span>启用</span></label><div class="oc-top-acts"><label class="search">${OC_ICONS.search}<input id="q" type="text" placeholder="搜索已安装的 Skill"></label><button id="imp" class="ghost sm">导入文件夹…</button><button id="mkt" class="ghost sm">${OC_ICONS.market}<span>市场</span></button><button id="dir" class="ghost sm icon" title="打开 Skill 目录">${OC_ICONS.folder}</button><button id="rf" class="ghost sm icon" title="刷新">${OC_ICONS.refresh}</button><button id="add" class="primary">＋ 新建 Skill</button></div></header><main class="oc-main">
<div id="form" class="card form hidden">
<div class="row"><div class="grow"><label>名字（字母、数字、- 和 _）</label><input id="fName" type="text" placeholder="例如 pdf-tools"></div><div><label>保存位置</label><allde-select id="fScope"><option value="user">用户（所有项目）</option><option value="workspace">当前工作区</option></allde-select></div></div>
<label>什么时候用（写给 AI 看，越具体越好）</label><input id="fDesc" type="text" placeholder="例如 处理 PDF：提取文字、合并、拆分。用户提到 PDF 时使用。">
<div class="bar" style="margin:12px 0 0"><button id="save" class="primary">创建并打开 SKILL.md</button><button id="cancel">取消</button><span class="grow"></span><span id="ferr" class="muted"></span></div>
</div>
<div class="sec"><span class="sec-t">已安装</span><span class="grow"></span><button id="all" class="ghost sm">全部开启</button><button id="none" class="ghost sm">全部关闭</button></div>
<div id="list"></div><details class="more" id="srcBox"><summary><span class="sec-t">扫描位置</span><span class="muted">按顺序查找，同名时前面的优先</span></summary><div class="in" id="srcs"></div></details></main>`,
`let S=[],SRC=[],ON=true,ws=false,closed=new Set();
function r(){const q=$("#q").value.trim().toLowerCase();const v=S.filter(s=>!q||s.name.toLowerCase().includes(q)||(s.description||"").toLowerCase().includes(q));const act=S.filter(s=>s.enabled&&!s.shadowedBy).length;$("#cnt").textContent=S.length+" 个 · 生效 "+(ON?act:0);$("#master").checked=ON;$("#list").classList.toggle("off",!ON);
const g={};for(const s of v)(g[s.source]=g[s.source]||[]).push(s);const keys=Object.keys(g);
$("#list").innerHTML=keys.length?keys.map(k=>{const on=g[k].filter(t=>t.enabled).length,all=on===g[k].length;return '<section class="grp'+(closed.has(k)&&!q?' closed':'')+'"><div class="grp-hd" data-tg="'+esc(k)+'"><span class="chev"></span><span class="grp-t">'+esc(k)+'</span><span class="pill">'+on+' / '+g[k].length+'</span><span class="grow"></span><label class="sw" title="整组开关"><input type="checkbox" data-g="'+esc(k)+'"'+(all?' checked':'')+'><i></i></label></div><div class="grp-bd">'+g[k].map(t=>{const i=S.indexOf(t);return '<label class="item'+(t.enabled&&!t.shadowedBy?'':' off')+'" data-i="'+i+'"><div class="grow"><div class="name">'+esc(t.name)+'</div>'+(t.description?'<div class="muted clamp">'+esc(t.description)+'</div>':'')+(t.shadowedBy?'<div class="warn">与「'+esc(t.shadowedBy)+'」里的同名 Skill 冲突，这个不生效</div>':'')+(t.error?'<div class="warn">'+esc(t.error)+'</div>':'')+'</div><span class="acts"><button class="ghost sm" data-a="open">打开</button><button class="ghost sm" data-a="reveal">文件夹</button>'+(t.deletable?'<button class="ghost sm danger" data-a="del">删除</button>':'')+'</span><span class="sw"><input type="checkbox" data-n="'+esc(t.name)+'"'+(t.enabled?' checked':'')+'><i></i></span></label>';}).join("")+'</div></section>';}).join(""):'<div class="empty">'+(S.length?'没有匹配的 Skill':'还没有 Skill。点「新建 Skill」自己写一个，或者点「从市场获取」在线搜索安装。')+'</div>';
$("#srcs").innerHTML=SRC.map(s=>'<div class="muted'+(s.exists?'':' dim')+'" style="margin-top:8px">'+esc(s.label)+'：'+esc(s.dir)+(s.exists?'':'（不存在）')+'</div>').join("");}
function show(){$("#form").classList.remove("hidden");$("#fName").value="";$("#fDesc").value="";$("#ferr").textContent="";$("#fScope").value="user";$("#fScope").querySelector('[value=workspace]').disabled=!ws;$("#fName").focus();}
function hide(){$("#form").classList.add("hidden");}
window.addEventListener("message",e=>{const d=e.data;if(d.type==="state"){S=d.skills||[];SRC=d.sources||[];ON=d.enabled!==false;ws=!!d.hasWorkspace;r();}if(d.type==="saved"){toast("已创建，写好正文后下一轮对话生效");hide();}if(d.type==="error"){$("#ferr").textContent=d.text;toast(d.text);}if(d.type==="toast")toast(d.text);});
$("#q").addEventListener("input",r);$("#rf").onclick=()=>vs.postMessage({type:"refresh"});$("#dir").onclick=()=>vs.postMessage({type:"openDir"});$("#mkt").onclick=()=>vs.postMessage({type:"market"});
$("#add").onclick=show;$("#cancel").onclick=hide;$("#save").onclick=()=>vs.postMessage({type:"create",name:$("#fName").value.trim(),scope:$("#fScope").value,description:$("#fDesc").value.trim()});
$("#imp").onclick=()=>vs.postMessage({type:"import",scope:"user"});
$("#master").onchange=e=>vs.postMessage({type:"master",on:e.target.checked});
$("#all").onclick=()=>vs.postMessage({type:"set",on:true,names:S.map(t=>t.name)});$("#none").onclick=()=>vs.postMessage({type:"set",on:false,names:S.map(t=>t.name)});
$("#list").addEventListener("change",e=>{const d=e.target.dataset;if(d.n)vs.postMessage({type:"set",on:e.target.checked,names:[d.n]});if(d.g!==undefined)vs.postMessage({type:"set",on:e.target.checked,names:S.filter(t=>t.source===d.g).map(t=>t.name)});});
$("#list").addEventListener("click",e=>{const b=e.target.closest("[data-a]");if(b){e.preventDefault();const t=S[Number(b.closest("[data-i]").dataset.i)];if(!t)return;if(b.dataset.a==="open")vs.postMessage({type:"open",file:t.file});if(b.dataset.a==="reveal")vs.postMessage({type:"reveal",file:t.file});if(b.dataset.a==="del")vs.postMessage({type:"delete",file:t.file,name:t.name});return;}if(e.target.closest(".sw"))return;const h=e.target.closest("[data-tg]");if(h){const k=h.dataset.tg;closed.has(k)?closed.delete(k):closed.add(k);r();}});
vs.postMessage({type:"ready"});`, "", [state()]);
}
var ocPluginsPanel;
function manageAllDePlugins(context) {
  if (ocPluginsPanel) return ocPluginsPanel.reveal();
  const panel = vscode10.window.createWebviewPanel("allde.plugins", "插件", vscode10.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  ocPluginsPanel = panel;
  const postPlug = (m) => { try { return Promise.resolve(panel.webview.postMessage(m)).catch(() => false); } catch { return Promise.resolve(false); } };
  const post = () => postPlug({ type: "state", plugins: listAiPlugins(), dir: pluginsDirectory() });
  panel.onDidDispose(() => { ocPluginsPanel = void 0; });
  panel.onDidChangeViewState(() => { if (panel.visible) post(); });
  const busy = async (label, fn) => {
    postPlug({ type: "busy", text: label });
    try { return await fn(); }
    catch (e) { postPlug({ type: "error", text: String(e?.message ?? e) }); }
    finally { postPlug({ type: "busy", text: "" }); }
  };
  panel.webview.onDidReceiveMessage(async (msg) => {
    if (ocPanelNotice(msg)) return;
    try {
      if (msg.type === "ready" || msg.type === "refresh") return post();
      if (msg.type === "set") { setAiPluginEnabled(String(msg.name), !!msg.on); return post(); }
      if (msg.type === "addFolder") {
        const pick = await vscode10.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, openLabel: "添加这个插件" });
        if (!pick?.[0]) return;
        return busy("正在读取 " + pick[0].fsPath + " …", async () => {
          const res = await addAiPluginSource(pick[0].fsPath, "");
          post();
          if (res.installed) postPlug({ type: "toast", text: "已添加插件 " + res.installed + "，下一轮对话生效" });
          else postPlug({ type: "error", text: "这是一个插件市场文件夹，请在「市场 › 插件」里添加它，再挑要装的插件" });
        });
      }
      if (msg.type === "update") return busy("正在更新 " + msg.name + " …", async () => { await updateAiPlugin(String(msg.name)); post(); postPlug({ type: "toast", text: "已更新 " + msg.name }); });
      if (msg.type === "reveal") return vscode10.commands.executeCommand("revealFileInOS", vscode10.Uri.file(String(msg.dir)));
      if (msg.type === "openDir") {
        oc_cmd_fs.default.mkdirSync(pluginsDirectory(), { recursive: true });
        return vscode10.commands.executeCommand("revealFileInOS", vscode10.Uri.file(pluginsDirectory()));
      }
      if (msg.type === "openManifest") {
        const dir = String(msg.dir);
        const f = [oc_cmd_path.default.join(dir, ".claude-plugin", "plugin.json"), oc_cmd_path.default.join(dir, "plugin.json")].find((x) => oc_cmd_fs.default.existsSync(x));
        return f ? vscode10.window.showTextDocument(vscode10.Uri.file(f)) : vscode10.commands.executeCommand("revealFileInOS", vscode10.Uri.file(dir));
      }
      if (msg.type === "uninstall") {
        const ok = await vscode10.window.showWarningMessage("卸载插件 " + String(msg.name ?? "") + "？", { modal: true, detail: "会删除 " + String(msg.dir) }, "卸载");
        if (ok !== "卸载") return;
        uninstallAiPlugin(String(msg.name));
        return post();
      }
      if (msg.type === "skills") return vscode10.commands.executeCommand("allde.manageSkills");
      if (msg.type === "market") return vscode10.commands.executeCommand("allde.openMarket", "plugin");
    } catch (e) { vscode10.window.showErrorMessage("插件窗口操作失败：" + (e?.message ?? e)); }
  });
  panel.webview.html = ocWinHtml("插件", `<header class="oc-topbar"><span class="oc-brand" title="Claude Code 格式的 AI 插件，可包含 Skill、指令、子代理、hooks 与 MCP。">${OC_ICONS.plug}<span>插件</span></span><span id="cnt" class="pill"></span><div class="oc-top-acts"><label class="search">${OC_ICONS.search}<input id="q" type="text" placeholder="搜索已安装的插件"></label><button id="addf" class="ghost sm">从本地添加…</button><button id="skills" class="ghost sm">${OC_ICONS.skill}<span>Skill</span></button><button id="dir" class="ghost sm icon" title="打开插件目录">${OC_ICONS.folder}</button><button id="rf" class="ghost sm icon" title="刷新">${OC_ICONS.refresh}</button><button id="mkt" class="primary">${OC_ICONS.market}<span>从市场获取</span></button></div></header><main class="oc-main">
<div id="st" class="muted status"></div>
<div id="list"></div></main>`,
`let P=[];
const CL={skills:"Skill",commands:"指令",agents:"子代理",mcpServers:"MCP"};
function chips(c){const out=[];for(const k of ["skills","commands","agents","mcpServers"]){const n=(c[k]||[]).length;if(n)out.push('<span class="chip'+(k==="agents"||k==="mcpServers"?' dim" title="对话暂时不使用这一项':'" title="'+esc((c[k]||[]).join(", ")))+'">'+CL[k]+' '+n+'</span>');}if(c.hooks)out.push('<span class="chip dim" title="对话暂时不使用这一项">hooks</span>');return out.length?'<div class="chips">'+out.join("")+'</div>':'<div class="warn">插件里没有可用内容</div>';}
function srcLabel(s){if(!s)return "手动放入";return s.type==="marketplace"?"市场 "+(s.marketplace||""):s.type==="git"?"git":"本地文件夹";}
function r(){const q=$("#q").value.trim().toLowerCase();const v=P.filter(p=>!q||p.name.toLowerCase().includes(q)||(p.description||"").toLowerCase().includes(q));$("#cnt").textContent=P.length+" 个 · 启用 "+P.filter(p=>p.enabled).length;
$("#list").innerHTML=v.length?'<div class="card list">'+v.map(p=>{const i=P.indexOf(p);return '<label class="item'+(p.enabled?'':' off')+'" data-i="'+i+'"><div class="grow"><div class="name">'+esc(p.displayName)+(p.version?' <span class="muted">v'+esc(p.version)+'</span>':'')+'<span class="tag">'+esc(srcLabel(p.source))+'</span></div>'+(p.description?'<div class="muted clamp">'+esc(p.description)+'</div>':'')+(p.manifestError?'<div class="warn">'+esc(p.manifestError)+'</div>':'')+chips(p.components)+'</div><span class="acts">'+(p.source?'<button class="ghost sm" data-a="update">更新</button>':'')+'<button class="ghost sm" data-a="manifest">配置</button><button class="ghost sm" data-a="reveal">文件夹</button><button class="ghost sm danger" data-a="del">卸载</button></span><span class="sw"><input type="checkbox" data-n="'+esc(p.name)+'"'+(p.enabled?' checked':'')+'><i></i></span></label>';}).join("")+'</div>':'<div class="empty">'+(P.length?'没有匹配的插件':'还没有插件。点「从市场获取」在线搜索安装，或者添加本地的插件文件夹。')+'</div>';}
window.addEventListener("message",e=>{const d=e.data;if(d.type==="state"){P=d.plugins||[];r();}if(d.type==="busy"){$("#st").textContent=d.text||"";document.body.classList.toggle("busy",!!d.text);}if(d.type==="error"){$("#st").textContent=d.text;toast(d.text);}if(d.type==="toast"){$("#st").textContent="";toast(d.text);}});
$("#q").addEventListener("input",r);$("#rf").onclick=()=>vs.postMessage({type:"refresh"});$("#skills").onclick=()=>vs.postMessage({type:"skills"});$("#mkt").onclick=()=>vs.postMessage({type:"market"});$("#addf").onclick=()=>vs.postMessage({type:"addFolder"});$("#dir").onclick=()=>vs.postMessage({type:"openDir"});
$("#list").addEventListener("change",e=>{const d=e.target.dataset;if(d.n)vs.postMessage({type:"set",on:e.target.checked,name:d.n});});
$("#list").addEventListener("click",e=>{const b=e.target.closest("[data-a]");if(!b)return;e.preventDefault();const p=P[Number(b.closest("[data-i]").dataset.i)];if(!p)return;if(b.dataset.a==="update")vs.postMessage({type:"update",name:p.name});if(b.dataset.a==="manifest")vs.postMessage({type:"openManifest",dir:p.dir});if(b.dataset.a==="reveal")vs.postMessage({type:"reveal",dir:p.dir});if(b.dataset.a==="del")vs.postMessage({type:"uninstall",name:p.name,dir:p.dir});});
vs.postMessage({type:"ready"});`, "", [{ type: "state", plugins: listAiPlugins(), dir: pluginsDirectory() }]);
}
// AllDe market-ext-step01: 市场窗口接管编辑器扩展管理（已安装/更新/推荐/启用禁用/卸载/设置），侧边栏自带的「扩展」按钮已去掉。
OC_ICONS.more = "<svg viewBox=\"0 0 16 16\"><circle cx=\"3.5\" cy=\"8\" r=\"1.1\" fill=\"currentColor\"/><circle cx=\"8\" cy=\"8\" r=\"1.1\" fill=\"currentColor\"/><circle cx=\"12.5\" cy=\"8\" r=\"1.1\" fill=\"currentColor\"/></svg>";
OC_UI_CSS += ".mk-ico.ph{display:grid;place-items:center;font-size:16px;font-weight:600;color:var(--vscode-descriptionForeground);background:color-mix(in srgb,var(--vscode-foreground) 8%,transparent)}.item.off .mk-ico{filter:grayscale(1);opacity:.55}.item .name .ver{margin-left:8px;font-weight:400;font-size:12px;color:var(--vscode-descriptionForeground)}.xv{display:flex;gap:4px;flex-wrap:wrap;margin:-2px 0 12px}.seg{min-height:24px;padding:2px 10px;border-radius:var(--ad-radius-s,6px);font-size:12px;background:transparent;border:1px solid var(--bd);color:var(--vscode-descriptionForeground)}.seg:hover{background:var(--vscode-toolbar-hoverBackground,var(--hv));border-color:var(--ad-line-hover,rgba(255,255,255,.18));color:var(--vscode-foreground)}.seg.on{background:color-mix(in srgb,var(--ad-accent,var(--vscode-button-background)) 14%,var(--bg2));border-color:color-mix(in srgb,var(--ad-accent,var(--vscode-button-background)) 42%,transparent);color:var(--vscode-foreground);font-weight:600}.seg .cnt{margin-left:6px;font-size:11px;line-height:15px;padding:0 5px;border-radius:var(--ad-radius-s,6px);background:color-mix(in srgb,currentColor 16%,transparent)}.seg.hot:not(.on) .cnt{background:var(--vscode-activityBarBadge-background,var(--vscode-badge-background));color:var(--vscode-activityBarBadge-foreground,var(--vscode-badge-foreground))}.xbar{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:0 0 10px;padding:6px 8px;border:1px solid var(--ad-line-rest,transparent);border-radius:var(--r);background:var(--bg2)}.xbar svg{width:14px;height:14px}.xau{display:flex;align-items:center;gap:8px;margin:0;font-size:12px;color:var(--vscode-foreground);cursor:pointer}.banner{display:flex;gap:10px;align-items:center;margin:0 0 10px;padding:7px 10px;border-radius:var(--r);border:1px solid color-mix(in srgb,var(--vscode-editorInfo-foreground,#3794ff) 40%,transparent);background:color-mix(in srgb,var(--vscode-editorInfo-foreground,#3794ff) 10%,transparent);animation:oc-open .2s var(--ease) both}.oc-menu{position:fixed;z-index:60;min-width:190px;padding:4px;background:var(--ad-bg-menu,var(--vscode-menu-background,var(--vscode-editorWidget-background)));color:var(--vscode-menu-foreground,inherit);border:1px solid var(--ad-line-hover,var(--vscode-menu-border,transparent))}.oc-menu button{display:flex;width:100%;border:0;border-radius:var(--ad-radius-s,6px);background:none;min-height:26px;padding:3px 14px;color:inherit;justify-content:flex-start}.oc-menu button:hover,.oc-menu button:focus-visible{background:var(--hv);color:var(--vscode-foreground);outline:none}.oc-menu button.danger{color:var(--vscode-errorForeground)}.oc-menu button.danger:hover{color:var(--vscode-errorForeground)}.oc-menu .msep{height:1px;margin:4px 0;background:var(--vscode-menu-separatorBackground,var(--bd))}.oc-menu button:active{transform:none}";
var OC_MARKET_JS = "const T={skill:{ph:\"搜索 skills.sh 上的 Skill，例如 pdf、frontend\",src:\"skills.sh\"},plugin:{ph:\"搜索 claude-plugins.dev 上的插件\",src:\"claude-plugins.dev\"},mcp:{ph:\"搜索 MCP 官方注册表\",src:\"MCP 官方注册表\"},ext:{ph:\"搜索 Open VSX 上的编辑器扩展\",src:\"Open VSX\"},theme:{ph:\"搜索 Open VSX 上的主题\",src:\"Open VSX\"}};\nconst SL={recent:\"最近\",rating:\"评分最高\",downloads:\"下载量最多\",relevance:\"相关性\",trending:\"近期热门\"};\nconst SUP={skill:[\"downloads\",\"trending\",\"relevance\"],plugin:[\"recent\",\"rating\",\"downloads\",\"relevance\",\"trending\"],mcp:[\"recent\",\"relevance\"],ext:[\"recent\",\"rating\",\"downloads\",\"relevance\",\"trending\"],theme:[\"recent\",\"rating\",\"downloads\",\"relevance\",\"trending\"]};\nconst SH={skill:{downloads:\"总安装量榜\",trending:\"近 24 小时安装量榜\"},plugin:{rating:\"按 GitHub 星标\",trending:\"按日均安装量\"},mcp:{relevance:\"留空时显示常用服务\",recent:\"最近 30 天更新\"},ext:{trending:\"最近更新的扩展里下载最多的\"},theme:{trending:\"最近更新的主题里下载最多的\"}};\n// 编辑器扩展 / 主题的子页面：市场（在线）与本机已装扩展的各种视图\nconst XVS={ext:[[\"market\",\"市场\"],[\"installed\",\"已安装\"],[\"updates\",\"有更新\"],[\"recommended\",\"推荐\"],[\"enabled\",\"已启用\"],[\"disabled\",\"已禁用\"],[\"builtin\",\"内置\"]],theme:[[\"market\",\"市场\"],[\"installed\",\"已安装\"]]};\nconst XPH={installed:\"筛选已安装的扩展\",updates:\"筛选有更新的扩展\",recommended:\"筛选推荐的扩展\",enabled:\"筛选已启用的扩展\",disabled:\"筛选已禁用的扩展\",builtin:\"筛选内置扩展\"};\nlet S={},XV={ext:\"market\",theme:\"market\"},EX=null,RI={},RIQ=false,MENU=null;\nfunction eff(q){const v=S[tab];if(v&&SUP[tab].includes(v))return v;return q?\"relevance\":(tab===\"mcp\"?\"relevance\":\"downloads\");}\nfunction isX(){return tab===\"ext\"||tab===\"theme\";}\nfunction isLocal(){return isX()&&XV[tab]!==\"market\";}\nfunction rs(){const c=R[tab];const cur=c&&c.sort?c.sort:eff($(\"#q\").value.trim());$(\"#sort\").innerHTML=Object.keys(SL).filter(k=>SUP[tab].includes(k)).map(k=>'<option value=\"'+k+'\"'+(k===cur?\" selected\":\"\")+' title=\"'+((SH[tab]||{})[k]||\"\")+'\">'+SL[k]+\"</option>\").join(\"\");$(\"#sort\").title=\"排序方式 · 来自 \"+T[tab].src;}\nlet tab=\"skill\",R={},INS={},MK=[],M=null,ws=false,NOTE=\"\";\nconst fmt=n=>n>=1e6?(n/1e6).toFixed(1)+\"M\":n>=1e4?Math.round(n/1e3)+\"K\":String(n);\nfunction setH(el,h,anim){if(el.__h===h)return;el.__h=h;el.innerHTML=h;if(anim){const l=el.querySelector(\".list\");if(l)l.classList.add(\"anim\");}}\nfunction skel(){let h='<div class=\"card list anim\">';for(let i=0;i<6;i++)h+='<div class=\"sk\"><i class=\"a\"></i><div class=\"grow\"><i class=\"b\"></i><i class=\"c\"></i></div></div>';return h+'</div>';}\nfunction loc(id){if(!EX||!EX.local)return null;const w=String(id||\"\").toLowerCase();return EX.local.find(x=>x.id.toLowerCase()===w)||null;}\nfunction has(it){if(isX())return !!loc(it.id)||(INS[tab]||[]).map(x=>String(x).toLowerCase()).includes(it.id.toLowerCase());const s=new Set((INS[tab]||[]).map(x=>String(x).toLowerCase()));if(tab===\"skill\")return s.has(String(it.skillId||it.name).toLowerCase());if(tab===\"plugin\")return s.has(it.name.toLowerCase());if(tab===\"mcp\")return s.has(String(it.key||\"\").toLowerCase());return false;}\nfunction ico(src){return src?'<img class=\"mk-ico\" src=\"'+esc(src)+'\" alt=\"\" loading=\"lazy\">':'';}\n// 已安装扩展的状态标签\nfunction xchips(x){const c=[];if(x.builtin)c.push(['内置','']);if(x.state===\"installing\")c.push(['正在安装…','upd']);if(x.state===\"uninstalling\")c.push(['正在卸载…','warn']);\nif(x.disabledWorkspace)c.push(['在此工作区已禁用','warn']);else if(!x.enabled)c.push(['已禁用','warn']);else if(!x.builtin)c.push(['已启用','ok']);\nif(x.outdated)c.push(['有更新'+(x.latestVersion?' → v'+x.latestVersion:''),'upd']);if(x.preRelease)c.push(['预发布版','']);if(x.pinned)c.push(['已固定版本','']);\nif(x.gallery&&!x.builtin&&!x.autoUpdate)c.push(['不自动更新','dim']);if(x.runtime)c.push([x.runtime.action===\"reloadWindow\"?'需要重新加载窗口':'需要重启扩展','warn']);if(x.deprecated)c.push(['已弃用','warn']);if(x.malicious)c.push(['存在风险','bad']);if(x.workspaceScoped)c.push(['工作区扩展','']);\nreturn c.map(([t,k])=>'<span class=\"chip'+(k?' '+k:'')+'\">'+esc(t)+'</span>').join(\"\");}\nfunction xacts(x,mk){let h=mk?'<button class=\"ghost sm\" data-d=\"ext\">详情</button>':\"\";if(x.state===\"installing\"||x.state===\"uninstalling\")return '<span class=\"acts\">'+h+'<span class=\"muted\">请稍候…</span></span>';\nif(x.runtime)h+='<button class=\"sm primary\" data-xa=\"'+(x.runtime.action===\"reloadWindow\"?\"reload\":\"restart\")+'\">'+(x.runtime.action===\"reloadWindow\"?\"重新加载\":\"重启扩展\")+'</button>';\nif(x.outdated)h+='<button class=\"sm primary\" data-xa=\"update\">更新</button>';\nif(x.canToggle)h+=x.enabled?'<button class=\"sm\" data-xa=\"disable\">禁用</button>':'<button class=\"sm\" data-xa=\"'+(x.disabledWorkspace?\"enableWorkspace\":\"enable\")+'\">启用</button>';\nif(!x.builtin)h+='<button class=\"sm\" data-xa=\"uninstall\">卸载</button>';\nh+='<button class=\"ghost icon\" data-xm=\"1\" title=\"更多操作\" aria-label=\"更多操作\">'+IC.more+'</button>';\nreturn '<span class=\"acts\">'+h+'</span>';}\nfunction lrow(x,i,mk){return '<div class=\"item static'+(x.enabled?'':' off')+'\" data-id=\"'+esc(x.id)+'\"'+(mk?' data-i=\"'+i+'\"':'')+'>'+ico(x.icon,x.name)+'<div class=\"grow\"><div class=\"name\">'+esc(x.name)+(x.version?'<span class=\"ver\">v'+esc(x.version)+'</span>':'')+'<span class=\"tag\">'+esc(x.publisher||x.id.split(\".\")[0])+'</span></div>'+(x.description?'<div class=\"muted clamp\">'+esc(x.description)+'</div>':'')+'<div class=\"chips\">'+xchips(x)+'</div></div>'+xacts(x,mk)+'</div>';}\n// 推荐但尚未安装的扩展\nfunction rrow(r){const i=RI[r.id.toLowerCase()]||{};return '<div class=\"item static\" data-rid=\"'+esc(r.id)+'\">'+ico(i.icon,i.name||r.id)+'<div class=\"grow\"><div class=\"name\">'+esc(i.name||r.id)+'<span class=\"tag\">'+esc(i.publisher||r.id.split(\".\")[0])+'</span></div>'+((i.description||r.reason)?'<div class=\"muted clamp\">'+esc(i.description||r.reason)+'</div>':'')+'<div class=\"chips\">'+(r.reason?'<span class=\"chip\">'+esc(r.reason)+'</span>':'')+(i.downloads?'<span class=\"chip\">'+fmt(i.downloads)+' 次下载</span>':'')+'</div></div><span class=\"acts\"><button class=\"ghost sm\" data-ra=\"details\">详情</button><button class=\"sm primary\" data-ra=\"install\">安装</button></span></div>';}\nfunction lmatch(x,q){if(!q)return true;q=q.toLowerCase();return [x.name,x.id,x.publisher,x.description].some(v=>String(v||\"\").toLowerCase().includes(q));}\nfunction lview(){const v=XV[tab],q=$(\"#q\").value.trim();if(!EX)return {h:skel(),n:-1};if(EX.error)return {h:'<div class=\"empty\">'+esc(EX.error)+'</div>',n:0};\nlet L=EX.local.slice();if(tab===\"theme\")L=L.filter(x=>(x.categories||[]).some(c=>/theme/i.test(c)));\nif(v===\"installed\")L=L.filter(x=>!x.builtin);else if(v===\"builtin\")L=L.filter(x=>x.builtin);else if(v===\"updates\")L=L.filter(x=>x.outdated);else if(v===\"enabled\")L=L.filter(x=>x.enabled);else if(v===\"disabled\")L=L.filter(x=>!x.enabled);\nif(v===\"recommended\"){const recs=(EX.recommendations||[]).filter(r=>lmatch({id:r.id,name:(RI[r.id.toLowerCase()]||{}).name,description:r.reason},q));const ins=recs.filter(r=>loc(r.id)),not=recs.filter(r=>!loc(r.id));\nif(!RIQ&&not.length){RIQ=true;vs.postMessage({type:\"recInfo\",ids:not.map(r=>r.id)});}\nif(!recs.length)return {h:'<div class=\"empty\">'+(q?'没有匹配「'+esc(q)+'」的推荐':'当前工作区没有推荐的扩展')+'</div>',n:0};\nlet h=\"\";if(not.length)h+='<div class=\"sec\"><span class=\"sec-t\">推荐安装</span><span class=\"pill\">'+not.length+'</span></div><div class=\"card list\">'+not.map(rrow).join(\"\")+'</div>';\nif(ins.length)h+='<div class=\"sec\"><span class=\"sec-t\">已安装的推荐扩展</span><span class=\"pill\">'+ins.length+'</span></div><div class=\"card list\">'+ins.map(r=>lrow(loc(r.id))).join(\"\")+'</div>';return {h,n:recs.length};}\nL=L.filter(x=>lmatch(x,q));L.sort((a,b)=>(Number(!!b.runtime)-Number(!!a.runtime))||(Number(b.outdated)-Number(a.outdated))||String(a.name).localeCompare(String(b.name),\"zh-CN\"));\nif(!L.length)return {h:'<div class=\"empty\">'+(q?'没有匹配「'+esc(q)+'」的扩展':({installed:\"还没有安装扩展，去「市场」里找找\",updates:\"所有扩展都是最新的\",disabled:\"没有被禁用的扩展\",enabled:\"没有已启用的扩展\",builtin:\"没有内置扩展\"}[v]||\"没有扩展\"))+'</div>',n:0};\nreturn {h:'<div class=\"card list\">'+L.map(lrow).join(\"\")+'</div>',n:L.length};}\nfunction cnt(v){if(!EX||!EX.local)return \"\";const L=EX.local.filter(x=>tab!==\"theme\"||(x.categories||[]).some(c=>/theme/i.test(c)));const n={installed:L.filter(x=>!x.builtin).length,updates:L.filter(x=>x.outdated).length,builtin:L.filter(x=>x.builtin).length,enabled:L.filter(x=>x.enabled).length,disabled:L.filter(x=>!x.enabled).length,recommended:(EX.recommendations||[]).length}[v];return n===undefined?\"\":n;}\nfunction rxv(){const el=$(\"#xv\");if(!isX()){el.classList.add(\"hidden\");setH(el,\"\");return;}el.classList.remove(\"hidden\");\nsetH(el,XVS[tab].map(([k,t])=>{const n=cnt(k);return '<button class=\"seg'+(XV[tab]===k?' on':'')+(k===\"updates\"&&n?' hot':'')+'\" data-xv=\"'+k+'\">'+t+(n!==\"\"&&k!==\"market\"?'<span class=\"cnt\">'+n+'</span>':'')+'</button>';}).join(\"\"));}\nfunction rxbar(){const el=$(\"#xbar\");if(!isLocal()||!EX||!EX.local){setH(el,\"\");el.classList.add(\"hidden\");return;}el.classList.remove(\"hidden\");\nconst up=EX.local.filter(x=>x.outdated).length;let h='<div class=\"xbar\"><button class=\"sm\" data-xg=\"checkUpdates\">'+IC.refresh+'检查更新</button>'+(up?'<button class=\"sm primary\" data-xg=\"updateAll\">全部更新（'+up+'）</button>':'')+'<button class=\"sm\" data-xg=\"installVsix\">从 VSIX 安装…</button><span class=\"sep\"></span><button class=\"ghost sm\" data-xg=\"enableAll\">全部启用</button><button class=\"ghost sm\" data-xg=\"disableAll\">全部禁用</button><button class=\"ghost sm\" data-xg=\"runningExtensions\">运行中的扩展</button><span class=\"grow\"></span><label class=\"xau\" title=\"extensions.autoUpdate\"><span>自动更新</span><span class=\"sw\"><input type=\"checkbox\" id=\"xau\"'+(EX.autoUpdateAll!==\"false\"&&EX.autoUpdateAll!==\"off\"?' checked':'')+'><i></i></span></label></div>';\nif(EX.needsReload)h+='<div class=\"banner\"><span class=\"grow\">有扩展需要重新加载窗口才能生效。</span><button class=\"sm primary\" data-xg=\"reload\">重新加载窗口</button></div>';\nelse if(EX.needsRestart)h+='<div class=\"banner\"><span class=\"grow\">有扩展需要重启扩展宿主才能生效。</span><button class=\"sm primary\" data-xg=\"restart\">重启扩展</button></div>';\nsetH(el,h);}\nfunction row(it,i){let name,tag=\"\",desc=it.description||\"\",ch=[],det=\"\";\nif(tab===\"skill\"){name=it.name;tag=it.source;ch.push(it.period===\"24h\"?\"24 小时安装 \"+fmt(it.installs):fmt(it.installs)+\" 次安装\");det=\"url\";}\nelse if(tab===\"plugin\"){name=it.name;tag=it.namespace;if(it.version)ch.push(\"v\"+it.version);ch.push(\"★ \"+fmt(it.stars));ch.push(fmt(it.downloads)+\" 次安装\");if(it.skills&&it.skills.length)ch.push(\"Skill \"+it.skills.length);}\nelse if(tab===\"mcp\"){name=it.title;tag=it.name;if(it.version)ch.push(\"v\"+it.version);ch.push({npm:\"npx 本地运行\",pypi:\"uvx 本地运行\",oci:\"Docker 本地运行\",remote:\"远程服务\"}[it.kind]||it.kind);if(it.needsKey)ch.push(\"需要密钥\");if(it.url)det=\"url\";}\nelse{const x=loc(it.id);if(x)return lrow(x,i,true);name=it.name;tag=it.publisher+(it.verified?\" ✓\":\"\");if(it.version)ch.push(\"v\"+it.version);ch.push(fmt(it.downloads)+\" 次下载\");if(it.rating)ch.push(\"★ \"+it.rating.toFixed(1));det=\"ext\";}\nconst h=has(it);return '<div class=\"item static\" data-i=\"'+i+'\">'+ico(it.icon,name)+'<div class=\"grow\"><div class=\"name\">'+esc(name)+(tag?'<span class=\"tag\">'+esc(tag)+'</span>':'')+'</div>'+(desc?'<div class=\"muted clamp\">'+esc(desc)+'</div>':'')+'<div class=\"chips\">'+(h?'<span class=\"chip ok\">已安装</span>':'')+ch.map(c=>'<span class=\"chip\">'+esc(c)+'</span>').join(\"\")+'</div></div><span class=\"acts\">'+(det?'<button class=\"ghost sm\" data-d=\"'+det+'\">详情</button>':'')+'<button class=\"sm'+(h?'':' primary')+'\" data-in=\"1\">'+(h?'重新安装':'安装')+'</button></span></div>';}\nlet LASTK=\"\";\nfunction rr(){const c=R[tab];const t=T[tab];const key=tab+\"|\"+(isX()?XV[tab]:\"\");const fresh=key!==LASTK;LASTK=key;\ndocument.querySelectorAll(\".tab\").forEach(b=>b.classList.toggle(\"on\",b.dataset.t===tab));$(\"#q\").placeholder=isLocal()?XPH[XV[tab]]||\"筛选\":t.ph;$(\"#scope\").classList.toggle(\"hidden\",tab!==\"skill\");$(\"#scope\").querySelector('[value=workspace]').disabled=!ws;$(\"#sort\").classList.toggle(\"hidden\",isLocal());$(\"#go\").classList.toggle(\"hidden\",isLocal());rs();rxv();rxbar();\nif(isLocal()){const v=lview();setH($(\"#res\"),v.h,fresh);}\nelse if(!c||c.loading){setH($(\"#res\"),skel(),true);}\nelse{setH($(\"#res\"),c.error?'<div class=\"empty\">'+esc(c.error)+'</div>':c.items.length?'<div class=\"card list\">'+c.items.map(row).join(\"\")+'</div>':'<div class=\"empty\">'+(c.q?'没有找到「'+esc(c.q)+'」相关的结果':'没有结果')+'</div>',fresh||!c.shown);c.shown=true;}\nrx();}\nfunction rx(){let h=\"\";\nif(tab===\"skill\")h='<p class=\"muted note\">装好后在 Skill 窗口里管理，下一轮对话生效。<button class=\"ghost sm link\" data-m=\"manage\">打开 Skill 窗口</button></p>';\nif(tab===\"plugin\"){h='<details class=\"more\"'+(M?' open':'')+'><summary><span class=\"sec-t\">从 git 地址或插件市场添加</span><span class=\"muted\">GitHub 的 owner/repo、git 地址或本地文件夹</span></summary><div class=\"in\"><div class=\"row\" style=\"margin-top:10px\"><input id=\"src\" class=\"grow\" type=\"text\" placeholder=\"例如 anthropics/claude-plugins-official\"><input id=\"ref\" type=\"text\" placeholder=\"分支（可选）\" style=\"max-width:130px\"><button id=\"addSrc\" class=\"primary\">添加</button></div>';\nif(M)h+='<div class=\"sec\"><span class=\"sec-t\">插件市场 · '+esc(M.name)+'</span><span class=\"muted\">'+esc(M.input)+'</span><span class=\"grow\"></span><button class=\"ghost sm\" data-m=\"mkClose\">收起</button></div><div class=\"card list\">'+M.plugins.map((p,i)=>{const hv=(INS.plugin||[]).includes(p.name.toLowerCase());return '<div class=\"item static\"><div class=\"grow\"><div class=\"name\">'+esc(p.name)+(p.version?' <span class=\"muted\">v'+esc(p.version)+'</span>':'')+(p.category?'<span class=\"tag\">'+esc(p.category)+'</span>':'')+'</div>'+(p.description?'<div class=\"muted clamp\">'+esc(p.description)+'</div>':'')+'</div><span class=\"acts\"><button class=\"sm'+(hv?'':' primary')+'\" data-mi=\"'+i+'\">'+(hv?'重新安装':'安装')+'</button></span></div>';}).join(\"\")+'</div>';\nif(MK.length)h+='<div class=\"sec\"><span class=\"sec-t\">添加过的插件市场</span></div><div class=\"card list\">'+MK.map((m,i)=>'<div class=\"item static\"><div class=\"grow\"><div class=\"name\">'+esc(m.name||m.input)+'</div><div class=\"muted\">'+esc(m.input)+(m.ref?' · '+esc(m.ref):'')+'</div></div><span class=\"acts\"><button class=\"ghost sm\" data-k=\"browse\" data-ki=\"'+i+'\">浏览</button><button class=\"ghost sm danger\" data-k=\"rm\" data-ki=\"'+i+'\">移除</button></span></div>').join(\"\")+'</div>';\nh+='</div></details><p class=\"muted note\">装好后在插件窗口里管理。<button class=\"ghost sm link\" data-m=\"manage\">打开插件窗口</button></p>';}\nif(tab===\"mcp\")h='<p class=\"muted note\">安装会写进用户的 mcp.json；需要密钥的服务第一次启动时会让你填写。'+esc(NOTE)+'<button class=\"ghost sm link\" data-m=\"mcpJson\">打开 mcp.json</button><button class=\"ghost sm link\" data-m=\"tools\">工具窗口</button></p>';\nif(tab===\"ext\")h='<p class=\"muted note\">编辑器扩展都在这里管理：「市场」从 Open VSX 搜索安装，其余几页管理本机已装的扩展（启用、禁用、更新、卸载、设置）。</p>';\nif(tab===\"theme\")h='<p class=\"muted note\">主题来自 Open VSX。装好后可直接切换。<button class=\"ghost sm link\" data-m=\"selectTheme\">切换颜色主题</button><button class=\"ghost sm link\" data-m=\"selectIconTheme\">切换文件图标主题</button></p>';\nconst ex=$(\"#extra\");if(ex.__h===h)return;ex.__h=h;ex.innerHTML=h;const s=$(\"#src\");if(s){s.addEventListener(\"keydown\",e=>{if(e.key===\"Enter\")$(\"#addSrc\").click();});$(\"#addSrc\").onclick=()=>{const v=s.value.trim();if(!v){toast(\"先填地址\");return;}vs.postMessage({type:\"add\",input:v,ref:$(\"#ref\").value.trim()});};}}\nfunction search(q){if(isLocal()){rr();return;}q=(q??$(\"#q\").value).trim();const sort=eff(q);if(tab===\"skill\"&&sort===\"relevance\"&&q.length===1){toast(\"至少输入 2 个字\");return;}R[tab]={loading:true,q,sort,items:[]};rr();vs.postMessage({type:\"search\",tab,q,sort});}\nfunction go(t,view,q){tab=t;if(view&&isX())XV[tab]=view;closeMenu();if(typeof q===\"string\"){$(\"#q\").value=q;}else $(\"#q\").value=isLocal()?\"\":(R[tab]&&!R[tab].loading?R[tab].q:\"\");$(\"#st\").textContent=\"\";if(isLocal()){rr();return;}if(!R[tab]||typeof q===\"string\")search();else rr();}\n// 「⋯」菜单\nfunction closeMenu(){if(MENU){MENU.remove();MENU=null;}}\nfunction openMenu(btn,x){closeMenu();const it=[[\"details\",\"详情\"]];if(x.hasConfig)it.push([\"settings\",\"扩展设置\"]);if(x.hasKeys)it.push([\"keybindings\",\"键盘快捷方式\"]);it.push([\"-\"]);\nif(x.canToggleWorkspace){if(x.disabledWorkspace)it.push([\"enableWorkspace\",\"在此工作区启用\"]);else if(x.enabled)it.push([\"disableWorkspace\",\"在此工作区禁用\"]);}\nif(x.canToggle){if(x.enabled)it.push([\"disable\",\"禁用\"]);else if(!x.disabledWorkspace)it.push([\"enable\",\"启用\"]);}\nif(x.gallery&&!x.builtin){it.push([\"-\"]);it.push([\"otherVersion\",\"安装其他版本…\"]);if(x.hasPreRelease)it.push([\"preRelease\",x.preRelease?\"切换到正式版\":\"切换到预发布版\",!x.preRelease]);it.push([\"autoUpdate\",(x.autoUpdate?\"✓ \":\"\")+\"自动更新\",!x.autoUpdate]);}\nif(x.outdated)it.push([\"update\",\"更新到 v\"+(x.latestVersion||\"最新\")]);it.push([\"-\"],[\"copyId\",\"复制扩展 ID\"]);if(!x.builtin)it.push([\"uninstall\",\"卸载\"]);\nconst m=document.createElement(\"div\");m.className=\"oc-menu\";m.innerHTML=it.map(a=>a[0]===\"-\"?'<div class=\"msep\"></div>':'<button data-ma=\"'+a[0]+'\" data-marg=\"'+(a[2]?\"1\":\"\")+'\"'+(a[0]===\"uninstall\"?' class=\"danger\"':'')+'>'+esc(a[1])+'</button>').join(\"\").replace(/^(<div class=\"msep\"><\\/div>)+|(<div class=\"msep\"><\\/div>)+$/g,\"\").replace(/(<div class=\"msep\"><\\/div>){2,}/g,'<div class=\"msep\"></div>');\ndocument.body.appendChild(m);const r=btn.getBoundingClientRect();const w=m.offsetWidth,hh=m.offsetHeight;m.style.left=Math.max(6,Math.min(r.right-w,innerWidth-w-6))+\"px\";m.style.top=(r.bottom+4+hh>innerHeight?Math.max(6,r.top-hh-4):r.bottom+4)+\"px\";m.dataset.id=x.id;MENU=m;\nm.addEventListener(\"click\",e=>{const b=e.target.closest(\"[data-ma]\");if(!b)return;const a=b.dataset.ma;closeMenu();xrun(a,x.id,b.dataset.marg===\"1\");});}\nfunction xrun(a,id,arg){vs.postMessage({type:\"extRun\",action:a,id,arg:!!arg});}\ndocument.addEventListener(\"click\",e=>{if(MENU&&!e.target.closest(\".oc-menu\")&&!e.target.closest(\"[data-xm]\"))closeMenu();});\ndocument.addEventListener(\"keydown\",e=>{if(e.key===\"Escape\")closeMenu();});\nwindow.addEventListener(\"blur\",closeMenu);window.addEventListener(\"scroll\",closeMenu,true);\nwindow.addEventListener(\"message\",e=>{const d=e.data;\nif(d.type===\"state\"){INS=d.installed||{};MK=d.marketplaces||[];ws=!!d.hasWorkspace;if(d.market!==undefined)M=d.market||null;if(!isLocal()&&!R[tab])search(\"\");else rr();}\nif(d.type===\"extState\"){EX=d;if(isX())rr();}\nif(d.type===\"recInfo\"){for(const it of d.items||[])RI[String(it.id).toLowerCase()]=it;if(isLocal()&&XV[tab]===\"recommended\")rr();}\nif(d.type===\"tab\")go(d.tab,d.view,d.q);\nif(d.type===\"results\"){if(R[d.tab]&&(R[d.tab].q!==d.q||(R[d.tab].sort||\"\")!==(d.sort||\"\")))return;R[d.tab]={q:d.q,sort:d.sort,items:d.items||[],error:d.error};if(d.tab===tab)rr();}\nif(d.type===\"busy\"){$(\"#st\").textContent=d.text||\"\";document.body.classList.toggle(\"busy\",!!d.text);}\nif(d.type===\"error\"){$(\"#st\").textContent=d.text;toast(d.text);}\nif(d.type===\"toast\"){$(\"#st\").textContent=d.text;toast(d.text);}\nif(d.type===\"note\"){NOTE=\" \"+d.text;$(\"#extra\").__h=null;rx();}});\n$(\"#tabs\").addEventListener(\"click\",e=>{const b=e.target.closest(\"[data-t]\");if(b)go(b.dataset.t);});\n$(\"#xv\").addEventListener(\"click\",e=>{const b=e.target.closest(\"[data-xv]\");if(!b)return;XV[tab]=b.dataset.xv;$(\"#q\").value=isLocal()?\"\":(R[tab]&&!R[tab].loading?R[tab].q:\"\");if(!isLocal()&&!R[tab])search(\"\");else rr();});\n$(\"#xbar\").addEventListener(\"click\",e=>{const b=e.target.closest(\"[data-xg]\");if(b)vs.postMessage({type:\"extRun\",action:b.dataset.xg});});\n$(\"#xbar\").addEventListener(\"change\",e=>{if(e.target.id===\"xau\")vs.postMessage({type:\"extRun\",action:\"autoUpdateAll\",arg:e.target.checked});});\n$(\"#sort\").addEventListener(\"change\",()=>{S[tab]=$(\"#sort\").value;search();});$(\"#go\").onclick=()=>search();$(\"#q\").addEventListener(\"keydown\",e=>{if(e.key===\"Enter\")search();});\n$(\"#q\").addEventListener(\"input\",()=>{if(isLocal())rr();});\n$(\"#res\").addEventListener(\"click\",e=>{const sg=e.target.closest(\"[data-s]\");if(sg){$(\"#q\").value=sg.dataset.s;search(sg.dataset.s);return;}\nconst xm=e.target.closest(\"[data-xm]\");if(xm){const x=loc(xm.closest(\"[data-id]\").dataset.id);if(x){if(MENU&&MENU.dataset.id===x.id)closeMenu();else openMenu(xm,x);}return;}\nconst xa=e.target.closest(\"[data-xa]\");if(xa){xrun(xa.dataset.xa,xa.closest(\"[data-id]\").dataset.id);return;}\nconst ra=e.target.closest(\"[data-ra]\");if(ra){const id=ra.closest(\"[data-rid]\").dataset.rid;if(ra.dataset.ra===\"details\")vs.postMessage({type:\"openExt\",id});else vs.postMessage({type:\"install\",tab:\"ext\",item:{id,name:(RI[id.toLowerCase()]||{}).name||id}});return;}\nconst b=e.target.closest(\"[data-d],[data-in]\");if(!b)return;const it=R[tab]&&R[tab].items[Number(b.closest(\"[data-i]\").dataset.i)];if(!it)return;\nif(b.dataset.d===\"url\")vs.postMessage({type:\"openUrl\",url:it.url});else if(b.dataset.d===\"ext\")vs.postMessage({type:\"openExt\",id:it.id});else{const m=Object.assign({},it);vs.postMessage({type:\"install\",tab,item:m,scope:$(\"#scope\").value});}});\n$(\"#res\").addEventListener(\"dblclick\",e=>{if(e.target.closest(\"button\"))return;const r=e.target.closest(\"[data-id]\");if(r)vs.postMessage({type:\"extRun\",action:\"details\",id:r.dataset.id});});\n$(\"#extra\").addEventListener(\"click\",e=>{const m=e.target.closest(\"[data-m]\");if(m){const k=m.dataset.m;if(k===\"mkClose\"){M=null;$(\"#extra\").__h=null;rx();}else if(k===\"manage\")vs.postMessage({type:\"manage\",tab});else vs.postMessage({type:k});return;}\nconst mi=e.target.closest(\"[data-mi]\");if(mi&&M){vs.postMessage({type:\"installFromMarket\",input:M.input,ref:M.ref||\"\",name:M.plugins[Number(mi.dataset.mi)].name});return;}\nconst k=e.target.closest(\"[data-k]\");if(k){const mk=MK[Number(k.dataset.ki)];if(!mk)return;if(k.dataset.k===\"browse\")vs.postMessage({type:\"browse\",input:mk.input,ref:mk.ref||\"\"});else vs.postMessage({type:\"removeMarket\",input:mk.input});}});\ndocument.addEventListener(\"error\",e=>{const t=e.target;if(t&&t.classList&&t.classList.contains(\"mk-ico\"))t.remove();},true);\nvs.postMessage({type:\"ready\"});\n";
var ocMarketPanel;
var OC_MARKET_TABS = ["skill", "plugin", "mcp", "ext", "theme"];
var OC_MARKET_VIEWS = ["market", "installed", "updates", "recommended", "enabled", "disabled", "builtin"];
// AllDe market-ext-step01: 「扩展」视图的搜索词（@installed、@updates 等）换成市场里对应的页面
function ocMarketParseQuery(q) {
  let text = String(q ?? "").trim(), tab = "ext", view;
  const take = (re) => { const m = re.exec(text); if (m) text = text.replace(m[0], " ").trim(); return m; };
  if (take(/@(installed|local)\b/i)) view = "installed";
  else if (take(/@(outdated|updates)\b/i)) view = "updates";
  else if (take(/@builtin\b(:\S+)?/i)) view = "builtin";
  else if (take(/@disabled\b/i)) view = "disabled";
  else if (take(/@enabled\b/i)) view = "enabled";
  else if (take(/@recommended\b(:\S+)?/i)) view = "recommended";
  const cat = take(/@category:(?:"([^"]+)"|(\S+))/i);
  if (cat && /theme/i.test(cat[1] ?? cat[2] ?? "")) tab = "theme";
  take(/@(popular|sort:\S+|id:|ext:|tag:|mcp|featured|workspaceUnsupported|deprecated|contribute:\S+|source:\S+)/gi);
  text = text.replace(/@id:|@ext:|@tag:/gi, "").replace(/@\S+/g, "").trim();
  return { tab, view: view ?? "market", q: text };
}
var ocExtIconCache = new Map();
function ocExtIconData(file) {
  if (!file) return "";
  try {
    const st = oc_cmd_fs.default.statSync(file);
    const key = file + "|" + st.mtimeMs;
    if (ocExtIconCache.has(key)) return ocExtIconCache.get(key);
    let data = "";
    if (st.size <= 262144) {
      const ext = oc_cmd_path.default.extname(file).toLowerCase();
      const mime = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp" }[ext];
      if (mime) data = "data:" + mime + ";base64," + oc_cmd_fs.default.readFileSync(file).toString("base64");
    }
    ocExtIconCache.set(key, data);
    return data;
  } catch { return ""; }
}
var OC_EXT_ACTION_LABELS = { enable: "已启用", disable: "已禁用", enableWorkspace: "已在此工作区启用", disableWorkspace: "已在此工作区禁用", uninstall: "已卸载", update: "已更新", preRelease: "已切换版本", autoUpdate: "已更改自动更新", autoUpdateAll: "已更改自动更新", checkUpdates: "已检查更新", updateAll: "已开始更新全部扩展", restart: "已重启扩展", copyId: "已复制扩展 ID" };
var OC_EXT_BUSY_LABELS = { enable: "正在启用", disable: "正在禁用", enableWorkspace: "正在启用", disableWorkspace: "正在禁用", uninstall: "正在卸载", update: "正在更新", preRelease: "正在切换版本", checkUpdates: "正在检查更新", updateAll: "正在更新全部扩展", restart: "正在重启扩展" };
var ocCachedMarketExtState = null;
function manageAllDeMarket(context, tab, opts) {
  let want = OC_MARKET_TABS.includes(tab) ? tab : void 0;
  let view = OC_MARKET_VIEWS.includes(opts?.view) ? opts.view : void 0;
  let q = typeof opts?.q === "string" ? opts.q : void 0;
  if (q !== void 0 && (want === "ext" || want === "theme")) {
    const p = ocMarketParseQuery(q);
    want = p.tab; view = view ?? p.view; q = p.q;
  }
  const tabMsg = () => ({ type: "tab", tab: want, view, q });
  if (ocMarketPanel) { ocMarketPanel.reveal(); if (want) { try { void Promise.resolve(ocMarketPanel.webview.postMessage(tabMsg())).catch(() => {}); } catch {} } return; }
  const panel = vscode10.window.createWebviewPanel("allde.market", "市场", vscode10.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  ocMarketPanel = panel;
  panel.iconPath = new vscode10.ThemeIcon("extensions");
  const postMkt = (m) => { try { return Promise.resolve(panel.webview.postMessage(m)).catch(() => false); } catch { return Promise.resolve(false); } };
  const mcpFile = ocUserMcpJson(context);
  const state = () => {
    let skills = [];
    try { skills = listAiSkills(ocWorkspaceRoot()).skills.map((s) => s.name.toLowerCase()); } catch {}
    const plugins = listAiPlugins().flatMap((p) => [p.name.toLowerCase(), String(p.displayName ?? "").toLowerCase()]);
    const exts = vscode10.extensions.all.map((x) => x.id.toLowerCase());
    return { type: "state", installed: { skill: skills, plugin: plugins, mcp: installedMcpNames(mcpFile), ext: exts, theme: exts }, marketplaces: readAiPluginState().marketplaces, hasWorkspace: !!ocWorkspaceRoot() };
  };
  const post = (extra) => postMkt({ ...state(), ...extra ?? {} });
  // 已安装编辑器扩展的完整状态（来自工作台 _allde.extensions.state）；没变化就不重发
  let lastExt = "";
  let extSeq = 0;
  const postExt = async (refresh) => {
    const seq = ++extSeq;
    let msg;
    try {
      const s = await vscode10.commands.executeCommand("_allde.extensions.state", { refresh: !!refresh });
      const local = (s?.local ?? []).map((x) => ({ ...x, icon: x.icon || ocExtIconData(x.iconPath), iconPath: void 0 }));
      msg = { type: "extState", ...s, local };
      ocCachedMarketExtState = msg;
    } catch (e) {
      msg = { type: "extState", local: [], recommendations: [], error: "读不到已安装的扩展：" + String(e?.message ?? e) };
    }
    if (seq !== extSeq || ocMarketPanel !== panel) return;
    const key = JSON.stringify(msg);
    if (key === lastExt) return;
    lastExt = key;
    postMkt(msg);
  };
  const exWatch = vscode10.extensions.onDidChange(() => { post(); postExt(); });
  const timer = setInterval(() => { if (panel.visible) postExt(); }, 4e3);
  panel.onDidDispose(() => { ocMarketPanel = void 0; exWatch.dispose(); clearInterval(timer); });
  panel.onDidChangeViewState(() => { if (panel.visible) { post(); postExt(); } });
  const busy = async (label, fn) => {
    postMkt({ type: "busy", text: label });
    try { return await fn(); }
    catch (e) { postMkt({ type: "error", text: String(e?.message ?? e) }); }
    finally { postMkt({ type: "busy", text: "" }); }
  };
  const done = (text) => { post(); postExt(); postMkt({ type: "toast", text }); };
  let bootTabSent = !!want;
  panel.webview.onDidReceiveMessage(async (msg) => {
    if (ocPanelNotice(msg)) return;
    try {
      if (msg.type === "ready") { post(); postExt(true); if (want && !bootTabSent) postMkt(tabMsg()); bootTabSent = true; return; }
      if (msg.type === "refresh") { post(); return postExt(true); }
      if (msg.type === "search") {
        const q2 = String(msg.q ?? "");
        let items;
        try {
          const sort = String(msg.sort ?? "");
          if (msg.tab === "skill") items = await searchOnlineSkills(q2, 40, sort);
          else if (msg.tab === "plugin") items = await searchOnlinePlugins(q2, 40, sort);
          else if (msg.tab === "mcp") items = await searchMcpServers(q2, 40, sort);
          else items = await searchOpenVsx(q2, msg.tab === "theme" ? "Themes" : "", 40, sort);
          postMkt({ type: "results", tab: msg.tab, q: q2, sort, items });
        } catch (e) { postMkt({ type: "results", tab: msg.tab, q: q2, sort: String(msg.sort ?? ""), items: [], error: "搜索失败：" + (e?.message ?? e) }); }
        return;
      }
      if (msg.type === "extRun") {
        const action = String(msg.action ?? ""), id = msg.id ? String(msg.id) : void 0;
        const name = (() => { try { return JSON.parse(lastExt).local.find((x) => x.id === id)?.name ?? id; } catch { return id; } })();
        if (action === "uninstall") {
          const ok = await vscode10.window.showWarningMessage("卸载扩展「" + name + "」？", { modal: true }, "卸载");
          if (ok !== "卸载") return;
        }
        if (!OC_EXT_BUSY_LABELS[action]) {
          await vscode10.commands.executeCommand("_allde.extensions.run", action, id, msg.arg);
          if (OC_EXT_ACTION_LABELS[action]) done(OC_EXT_ACTION_LABELS[action] + (id ? " " + name : ""));
          else postExt(true);
          return;
        }
        return busy(OC_EXT_BUSY_LABELS[action] + (id ? " " + name : "") + " …", async () => {
          await vscode10.commands.executeCommand("_allde.extensions.run", action, id, msg.arg);
          await postExt(true);
          done(OC_EXT_ACTION_LABELS[action] + (id ? " " + name : ""));
        });
      }
      if (msg.type === "recInfo") {
        const ids = (Array.isArray(msg.ids) ? msg.ids : []).slice(0, 40).map(String).filter((x) => /^[\w.-]+$/.test(x));
        const items = (await Promise.all(ids.map(async (id) => {
          const [ns, ...rest] = id.split(".");
          try {
            const res = await fetch(`https://open-vsx.org/api/${encodeURIComponent(ns)}/${encodeURIComponent(rest.join("."))}`, { signal: AbortSignal.timeout(15e3) });
            if (!res.ok) return void 0;
            const e = await res.json();
            const icon = typeof e?.files?.icon === "string" && /^https:\/\/[^\s"'<>]+$/.test(e.files.icon) ? e.files.icon : "";
            return { id, name: String(e.displayName || e.name || id), publisher: String(e.namespace ?? ns), description: String(e.description ?? ""), downloads: Number(e.downloadCount) || 0, icon };
          } catch { return void 0; }
        }))).filter(Boolean);
        postMkt({ type: "recInfo", items });
        return;
      }
      if (msg.type === "install") {
        const it = msg.item ?? {};
        if (msg.tab === "skill") return busy("正在安装 Skill " + it.name + " …", async () => { const res = await installOnlineSkill(it, msg.scope, ocWorkspaceRoot()); done("已安装 Skill " + res.name + "，下一轮对话生效"); });
        if (msg.tab === "plugin") return busy("正在安装插件 " + it.name + " …（要下载仓库，可能需要一会儿）", async () => { const name = await installOnlinePlugin(it); done("已安装插件 " + name + "，下一轮对话生效"); });
        if (msg.tab === "mcp") {
          const res = installMcpServer(it, mcpFile);
          done("已添加 MCP 服务 " + res.key + (res.needsInput ? "，第一次启动时会让你填密钥" : ""));
          if (res.command === "npx" || res.command === "uvx" || res.command === "docker") postMkt({ type: "note", text: "「" + res.key + "」用 " + res.command + " 启动，电脑上需要装有 " + (res.command === "npx" ? "Node.js" : res.command === "uvx" ? "uv" : "Docker") + "。" });
          return;
        }
        if (msg.tab === "ext" || msg.tab === "theme") return busy("正在安装 " + it.name + " …", async () => {
          await vscode10.commands.executeCommand("workbench.extensions.installExtension", String(it.id));
          await postExt(true);
          done("已安装 " + it.name + (msg.tab === "theme" ? "，可以直接切换主题" : ""));
          if (msg.tab === "theme") vscode10.commands.executeCommand("allde.manageThemes").then(void 0, () => {});
        });
        return;
      }
      if (msg.type === "openUrl" && /^https:\/\//.test(String(msg.url))) return vscode10.env.openExternal(vscode10.Uri.parse(String(msg.url)));
      if (msg.type === "openExt") return vscode10.commands.executeCommand("extension.open", String(msg.id));
      if (msg.type === "selectTheme") return vscode10.commands.executeCommand("allde.manageThemes");
      if (msg.type === "selectIconTheme") return vscode10.commands.executeCommand("allde.manageThemes", "tree");
      if (msg.type === "mcpJson") return vscode10.window.showTextDocument(vscode10.Uri.file(mcpFile)).then(void 0, () => vscode10.commands.executeCommand("workbench.mcp.openUserMcpJson"));
      if (msg.type === "tools") return vscode10.commands.executeCommand("allde.manageTools");
      if (msg.type === "manage") return vscode10.commands.executeCommand(msg.tab === "skill" ? "allde.manageSkills" : "allde.managePlugins");
      if (msg.type === "add") return busy("正在读取 " + msg.input + " …", async () => {
        const res = await addAiPluginSource(String(msg.input), String(msg.ref ?? ""));
        if (res.installed) done("已安装插件 " + res.installed + "，下一轮对话生效");
        else post({ market: res.marketplace });
      });
      if (msg.type === "browse") return busy("正在读取插件市场 …", async () => post({ market: await listMarketplace(String(msg.input), String(msg.ref ?? "")) }));
      if (msg.type === "installFromMarket") return busy("正在安装 " + msg.name + " …", async () => {
        const name = await installMarketplacePlugin(String(msg.input), String(msg.ref ?? ""), String(msg.name));
        post({ market: await listMarketplace(String(msg.input), String(msg.ref ?? "")).catch(() => void 0) });
        postMkt({ type: "toast", text: "已安装插件 " + name + "，下一轮对话生效" });
      });
      if (msg.type === "removeMarket") { removeMarketplace(String(msg.input)); return post(); }
    } catch (e) { postMkt({ type: "error", text: String(e?.message ?? e) }); }
  });
  panel.webview.html = ocWinHtml("市场", `<header class="oc-topbar"><span class="oc-brand" title="在线搜索并安装 Skill、插件、MCP 服务、编辑器扩展和主题，并管理本机已安装扩展。">${OC_ICONS.market}<span>市场</span></span><span class="oc-vsep"></span><div class="tabs" id="tabs" role="tablist"><button class="tab" data-t="skill">Skill</button><button class="tab" data-t="plugin">插件</button><button class="tab" data-t="mcp">MCP 服务</button><button class="tab" data-t="ext">编辑器扩展</button><button class="tab" data-t="theme">主题</button></div><div class="oc-top-acts"><label class="search">${OC_ICONS.search}<input id="q" type="text"></label><allde-select id="scope" title="Skill 装到哪里"><option value="user">装到用户</option><option value="workspace">当前工作区</option></allde-select><allde-select id="sort" title="排序方式"></allde-select><button id="go" class="primary">搜索</button></div></header>
<div class="oc-subbar xv hidden" id="xv"></div>
<main class="oc-main">
<div id="xbar" class="hidden"></div>
<div id="st" class="muted status mk"></div>
<div id="res"></div>
<div id="extra"></div></main>`, OC_MARKET_JS, "", [...(want ? [tabMsg()] : []), state(), ...(ocCachedMarketExtState ? [ocCachedMarketExtState] : [])]);
}

// AllDe memory-step01: 「记忆库」窗口（allde.openMemory）——查看/管理项目长期记忆与每张任务卡的记忆，复制接班提示词。
OC_ICONS.memory = '<svg viewBox="0 0 16 16"><ellipse cx="8" cy="3.5" rx="5.5" ry="2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2.5 3.5v9c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2v-9 M2.5 8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
OC_ICONS.copy = '<svg viewBox="0 0 16 16"><path d="M5.5 5.5h8v8h-8z M10.5 5.5v-3h-8v8h3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
OC_ICONS.memTask = '<svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.2 8.2l2 2 3.8-4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
OC_ICONS.memEdit = '<svg viewBox="0 0 16 16"><path d="M11.5 2.5l2 2-7.5 7.5H4v-2z M2.5 13.5h11" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
OC_ICONS.memTidy = '<svg viewBox="0 0 16 16"><path d="M3 4.5h10 M3 8h7 M3 11.5h5 M11.5 9.5l1.5 1.5 2.2-2.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
OC_ICONS.memFork = '<svg viewBox="0 0 16 16"><circle cx="5" cy="3.5" r="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="11" cy="5.5" r="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="5" cy="12.5" r="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5 5v6 M11 7c0 2-6 1.5-6 4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
OC_ICONS.memUp = '<svg viewBox="0 0 16 16"><path d="M8 12.5V3.5 M4.5 7L8 3.5 11.5 7 M3 13.5h10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
OC_UI_CSS += "/* vs-memory-vector-v4 (allde-ui-unify) */\nbody:has(.mem-shell){padding:0!important;margin:0!important;overflow:hidden!important;height:100vh!important}\n.mem-shell{display:flex;flex-direction:column;height:100vh;width:100%;overflow:hidden;background:var(--vscode-editor-background)}\n.mem-topbar{flex:none;display:flex;align-items:center;gap:8px;height:38px;min-height:38px;padding:0 14px;border-bottom:1px solid var(--bd);background:color-mix(in srgb,var(--vscode-editor-background) 92%,transparent);backdrop-filter:blur(14px);flex-wrap:nowrap;overflow:hidden;box-sizing:border-box}\n.mem-brand{display:inline-flex;align-items:center;gap:7px;height:38px;font-size:13px;font-weight:600;color:var(--vscode-foreground);white-space:nowrap;flex:none}\n.mem-brand svg{width:15px;height:15px;color:var(--vscode-icon-foreground,var(--vscode-foreground));opacity:.9}\n.mem-vsep{width:1px;height:14px;background:color-mix(in srgb,var(--vscode-foreground) 14%,transparent);flex:none}\n.mem-ws{display:inline-flex;align-items:center;gap:5px;min-width:0;max-width:220px;flex:0 1 auto}\n.mem-ws allde-select{height:26px;min-height:26px;padding:0 8px;font-size:12px;border-radius:var(--ad-radius-s,6px)}\n.mem-ws-pill{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border-radius:var(--ad-radius-s,6px);border:1px solid var(--ad-line-rest,transparent);background:var(--bg2);font-size:11.5px;color:var(--vscode-descriptionForeground);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.mem-ws-pill svg{width:13px;height:13px;flex:none;opacity:.8}\n.mem-seg{display:inline-flex;align-items:stretch;align-self:stretch;gap:2px;height:38px;padding:0;border:0;border-radius:0;background:transparent;flex:none}\n.mem-seg button{position:relative;height:38px;min-height:38px;padding:0 10px;border:0!important;border-radius:0;background:transparent!important;color:var(--vscode-descriptionForeground);font-size:12px;cursor:pointer;white-space:nowrap}\n.mem-seg button::after{content:\"\";position:absolute;left:8px;right:8px;bottom:0;height:2px;border-radius:999px;background:var(--ad-accent,var(--vscode-panelTitle-activeBorder,var(--vscode-focusBorder)));opacity:0;transform:scaleX(.75);transition:opacity 140ms ease,transform 150ms cubic-bezier(.16,1,.3,1)}\n.mem-seg button:hover{color:var(--vscode-foreground);background:transparent!important}\n.mem-seg button.on{background:transparent!important;color:var(--vscode-foreground);font-weight:600}\n.mem-seg button.on::after{opacity:1;transform:scaleX(1)}\n.mem-sum{font-size:11.5px;color:var(--vscode-descriptionForeground);font-variant-numeric:tabular-nums;white-space:nowrap}\n.mem-top-acts{margin-left:auto;display:inline-flex;align-items:center;gap:6px}\n.mem-top-acts button{height:26px;min-height:26px;padding:0 9px;font-size:12px;border-radius:var(--ad-radius-s,6px)}\n.mem-top-acts button svg{width:13.5px;height:13.5px}\n\n.mem-cols{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:284px minmax(0,1fr);overflow:hidden}\n.mem-side{min-width:0;min-height:0;display:flex;flex-direction:column;border-right:1px solid var(--bd);background:var(--bg2);overflow:hidden}\n.mem-ph{flex:none;display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid var(--bd)}\n.mem-ph .search{flex:1;min-width:0;position:relative;margin:0}\n.mem-ph .search svg{left:8px;width:13px;height:13px}\n.mem-ph .search input{height:28px;min-height:28px;padding:0 24px 0 26px;font-size:12px;border-radius:var(--ad-radius-s,6px);width:100%}\n.mem-qclr{position:absolute;right:3px;top:50%;transform:translateY(-50%);width:18px;height:18px;min-height:18px!important;padding:0!important;border:0!important;background:transparent!important;color:var(--vscode-descriptionForeground);border-radius:var(--ad-radius-s,6px);justify-content:center;font-size:13px;line-height:1}\n.mem-qclr:hover{color:var(--vscode-foreground);background:var(--hv)!important}\n.mem-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden}\n\n.mem-grp{user-select:none;-webkit-user-select:none;display:flex;align-items:center;gap:6px;padding:9px 10px 4px;font-size:11px;font-weight:600;letter-spacing:.03em;color:var(--vscode-descriptionForeground);white-space:nowrap}\n.mem-grp>span:first-child{overflow:hidden;text-overflow:ellipsis}\n.mem-grp .mem-cnt{font-size:10.5px;line-height:15px;padding:0 6px;border-radius:var(--ad-radius-s,6px);background:color-mix(in srgb,var(--vscode-foreground) 8%,transparent);font-variant-numeric:tabular-nums}\n.mem-grp button{height:22px;min-height:22px;font-size:11px;padding:0 7px;border-radius:var(--ad-radius-s,6px);white-space:nowrap;flex:none}\n\n.mem-row{user-select:none;-webkit-user-select:none;display:flex;align-items:flex-start;gap:8px;padding:7px 10px;cursor:pointer;border-left:2px solid transparent;border-bottom:1px solid color-mix(in srgb,var(--vscode-foreground) 4%,transparent);transition:background-color 80ms ease-out}\n.mem-row:hover{background:var(--hv)}\n.mem-row.pk{background:color-mix(in srgb,var(--vscode-list-inactiveSelectionBackground) 70%,transparent)}\n.mem-row.sel{background:var(--ad-bg-selected,var(--vscode-list-inactiveSelectionBackground));border-left-color:var(--ad-accent,var(--vscode-focusBorder))}\n.mem-slot{width:16px;height:18px;display:inline-flex;align-items:center;justify-content:center;flex:none;margin-top:1px;position:relative}\n.mem-slot svg{width:14px;height:14px;color:var(--vscode-descriptionForeground)}\n.mem-row.sel .mem-slot svg{color:var(--vscode-foreground)}\n.mem-sel{margin:0;cursor:pointer;width:13px;height:13px;accent-color:var(--vscode-button-background)}\n#left:not(.picking) .mem-row:not(.pk) .mem-sel{display:none}\n#left:not(.picking) .mem-row:not(.pk):hover .mem-sel{display:inline-grid}\n#left:not(.picking) .mem-row:not(.pk):hover .mem-slot-ic,#left.picking .mem-slot-ic,.mem-row.pk .mem-slot-ic{display:none}\n.mem-rmain{flex:1;min-width:0}\n.mem-t{font-size:12.5px;font-weight:500;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--vscode-foreground)}\n.mem-row.sel .mem-t{font-weight:600}\n.mem-m{display:flex;align-items:center;gap:6px;margin-top:2px;font-size:11px;line-height:15px;color:var(--vscode-descriptionForeground);white-space:nowrap;overflow:hidden}\n.mem-m .grow{flex:1}\n.mem-dot{width:7px;height:7px;border-radius:50%;flex:none;background:color-mix(in srgb,var(--vscode-foreground) 32%,transparent)}\n.mem-dot.run{background:var(--vscode-charts-blue,#3794ff)}\n.mem-dot.ok{background:var(--vscode-testing-iconPassed,var(--vscode-charts-green,#89d185))}\n.mem-dot.bad{background:var(--vscode-errorForeground,var(--vscode-charts-orange,#d18616))}\n.mem-live{display:inline-flex;align-items:center;padding:0 5px;border-radius:var(--ad-radius-s,6px);font-size:10px;line-height:14px;background:color-mix(in srgb,var(--vscode-textLink-foreground) 12%,transparent);color:var(--vscode-textLink-foreground)}\n.mem-time{font-variant-numeric:tabular-nums;opacity:.85}\n\n.mem-main{min-width:0;min-height:0;display:flex;flex-direction:column;background:var(--vscode-editor-background);overflow:hidden}\n#detail{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;overflow:hidden}\n.mem-dh{flex:none;padding:10px 16px 8px;border-bottom:1px solid var(--bd);background:var(--vscode-editor-background)}\n.mem-dh-top{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}\n.mem-dh-ic{width:24px;height:24px;border-radius:var(--ad-radius-s,6px);border:1px solid var(--ad-line-rest,transparent);background:var(--bg2);display:inline-grid;place-items:center;flex:none;color:var(--vscode-icon-foreground,var(--vscode-foreground))}\n.mem-dh-ic svg{width:13.5px;height:13.5px}\n.mem-dt{font-size:14px;font-weight:600;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:460px;min-width:0}\n.mem-badge{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 7px;border-radius:var(--ad-radius-s,6px);border:1px solid transparent;background:var(--bg2);font-size:11px;color:var(--vscode-descriptionForeground);white-space:nowrap;flex:none}\n.mem-acts{margin-left:auto;display:inline-flex;flex-wrap:wrap;align-items:center;gap:5px}\n.mem-acts button{height:26px;min-height:26px;padding:0 9px;font-size:12px;border-radius:var(--ad-radius-s,6px);white-space:nowrap}\n.mem-acts button svg{width:13px;height:13px}\n.mem-acts button.icon-only{width:26px;padding:0;justify-content:center}\n.mem-subbar{display:flex;align-items:center;gap:8px;margin-top:5px;font-size:11px;color:var(--vscode-descriptionForeground);min-width:0;flex-wrap:wrap}\n.mem-path{font-family:var(--vscode-editor-font-family,monospace);font-size:11px;color:var(--vscode-descriptionForeground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;opacity:.9}\n.mem-next{margin-top:6px;padding:6px 10px;border:1px solid transparent;border-left:2px solid var(--ad-accent,var(--vscode-focusBorder));border-radius:var(--ad-radius-s,6px);background:var(--bg2);font-size:11.5px;color:var(--vscode-foreground);line-height:1.45}\n.mem-next span{color:var(--vscode-descriptionForeground)}\n\n.mem-tabs{flex:none;display:flex;align-items:center;gap:2px;padding:0 12px;border-bottom:1px solid var(--bd);background:var(--bg2)}\n.mem-tabs button{height:30px;min-height:30px;border:0!important;border-bottom:2px solid transparent!important;border-radius:0!important;background:transparent!important;padding:0 10px;font-size:12px;color:var(--vscode-descriptionForeground);display:inline-flex;align-items:center;gap:5px;margin-bottom:-1px}\n.mem-tabs button svg{width:13px;height:13px;opacity:.85}\n.mem-tabs button:hover{color:var(--vscode-foreground);background:transparent!important}\n.mem-tabs button.on{color:var(--vscode-foreground);font-weight:600;border-bottom-color:var(--ad-accent,var(--vscode-focusBorder))!important}\n\n.mem-body{flex:1 1 auto;min-height:0;overflow:auto;padding:12px 16px 20px}\n.mem-files{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-bottom:8px}\n.mem-files button{height:24px;min-height:24px;padding:0 8px;font-size:11.5px;border-radius:var(--ad-radius-s,6px);border:1px solid var(--ad-line-rest,transparent)!important;background:var(--bg2)!important;color:var(--vscode-foreground)!important;font-family:var(--vscode-editor-font-family,monospace)}\n.mem-files button:hover{background:var(--hv)!important;border-color:var(--ad-line-hover,rgba(255,255,255,.18))!important}\n.mem-files button svg{width:12.5px;height:12.5px;opacity:.8}\n.mem-pre{white-space:pre-wrap;word-break:break-word;font-family:var(--vscode-editor-font-family,monospace);font-size:12px;line-height:1.58;margin:0;padding:12px 14px;border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-m,8px);background:var(--bg2)}\n\n.mem-card{border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-l,12px);background:var(--bg2);padding:14px 16px;max-width:720px;transition:border-color 80ms ease-out}.mem-card:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.18))}\n.mem-f .fld{margin-bottom:10px}\n.mem-f label{margin:0 0 4px;font-size:11.5px;font-weight:500;color:var(--vscode-descriptionForeground)}\n.mem-f allde-select,.mem-f input{width:100%;height:30px;border-radius:var(--ad-radius-s,6px)}\n.mem-kinds{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:2px}\n.mem-kinds button{height:26px;min-height:26px;padding:0 10px;font-size:12px;border-radius:var(--ad-radius-s,6px);border:1px solid var(--ad-line-rest,transparent);background:var(--vscode-editor-background);color:var(--vscode-descriptionForeground)}\n.mem-kinds button:hover{color:var(--vscode-foreground);background:var(--hv);border-color:var(--ad-line-hover,rgba(255,255,255,.18))}\n.mem-kinds button.on{border-color:var(--ad-line-hover,rgba(255,255,255,.18));background:var(--ad-bg-selected,var(--hv));color:var(--vscode-foreground);font-weight:600}\n.mem-line{display:flex;align-items:center;gap:8px;flex-wrap:wrap}\n.mem-line input{flex:1;min-width:160px;height:30px;border-radius:var(--ad-radius-s,6px)}\n.mem-line .search{margin:0;flex:1}\n.mem-line .search input{height:30px;border-radius:var(--ad-radius-s,6px)}\n.mem-line button{height:30px;min-height:30px;border-radius:var(--ad-radius-s,6px)}\n.mem-hint{font-size:11.5px;color:var(--vscode-descriptionForeground);margin:0}\n\n.mem-hits-wrap{margin-top:10px}\n.mem-stat{font-size:11.5px;color:var(--vscode-descriptionForeground);margin-bottom:6px}\n.mem-err{color:var(--vscode-errorForeground)}\n.mem-hit-list{border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-m,8px);overflow:hidden;background:var(--bg2)}\n.mem-hit{display:flex;gap:8px;align-items:baseline;padding:7px 10px;border-bottom:1px solid var(--bd);word-break:break-word;cursor:pointer;font-size:12px}\n.mem-hit:last-child{border-bottom:0}\n.mem-hit:hover{background:var(--hv)}\n.mem-hit.off{opacity:.5;text-decoration:line-through}\n.mem-hit .pill{font-family:var(--vscode-editor-font-family,monospace);font-size:11px;border-radius:var(--ad-radius-s,6px);flex:none}\n.mem-hit-txt{flex:1;min-width:0}\n\n.mem-tidy-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;max-width:820px}\n.mem-blk{border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-l,12px);background:var(--bg2);padding:14px 16px;display:flex;flex-direction:column;gap:6px;transition:border-color 80ms ease-out}.mem-blk:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.18))}\n.mem-blk-t{font-size:12.5px;font-weight:600;display:flex;align-items:center;gap:6px}\n.mem-blk-t svg{width:14px;height:14px;color:var(--vscode-descriptionForeground)}\n.mem-blk .mem-line{margin-top:4px}\n\n.mem-blank{padding:36px 20px;text-align:center;color:var(--vscode-descriptionForeground);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;font-size:12px}\n.mem-blank-ic{width:32px;height:32px;border-radius:var(--ad-radius-m,8px);border:1px solid transparent;background:var(--bg2);display:grid;place-items:center;color:var(--vscode-descriptionForeground);margin-bottom:2px}\n.mem-blank-ic svg{width:15px;height:15px;opacity:.8}\n.mem-blank strong{color:var(--vscode-foreground);font-size:12.5px;font-weight:600}\n\n.mem-cm{position:fixed;z-index:3020;min-width:184px;padding:4px;background:var(--ad-bg-menu,var(--vscode-menu-background,var(--vscode-editorWidget-background)));color:var(--vscode-menu-foreground,inherit);border:1px solid var(--ad-line-hover,var(--bd));border-radius:var(--ad-radius-m,8px);box-shadow:0 8px 24px rgba(0,0,0,.4)}\n.mem-cm button{display:flex;align-items:center;justify-content:flex-start;gap:7px;width:100%;height:26px;min-height:26px;text-align:left;background:none!important;border:0!important;padding:0 8px;border-radius:var(--ad-radius-s,6px);color:inherit;font-size:12px;cursor:pointer}\n.mem-cm button svg{width:13.5px;height:13.5px;opacity:.82;flex:none}\n.mem-cm button:hover{background:var(--hv)!important;color:var(--vscode-foreground)!important}\n.mem-cm button.danger{color:var(--vscode-errorForeground)}\n.mem-cm-sep{height:1px;margin:3px 4px;background:var(--vscode-menu-separatorBackground,var(--bd))}\n\n@media (max-width:740px){\n  .mem-cols{grid-template-columns:1fr;grid-template-rows:minmax(180px,36vh) minmax(0,1fr)}\n  .mem-side{border-right:0;border-bottom:1px solid var(--bd)}\n}\n";
var ocMemoryPanel;
var ocCachedMemBridgeStatus = {};
var OC_MEMORY_FILES = ["PINNED.md", "HANDOFF.md", "REQUIREMENTS.md", "DECISIONS.md", "NOTES.md", "WORKLOG.md", "AGENTS.md", "INDEX.md"];
var OC_MEMORY_OWNER = "记忆库窗口";
function ocMemoryRoots() {
  const out = [];
  for (const f of vscode10.workspace.workspaceFolders ?? []) {
    try { out.push({ label: f.name, dir: getMemoryDir(f.uri.fsPath) }); } catch {}
  }
  return out;
}
function manageAllDeMemory(context) {
  if (ocMemoryPanel) return ocMemoryPanel.reveal();
  const panel = vscode10.window.createWebviewPanel("allde.memory", "记忆库", vscode10.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  ocMemoryPanel = panel;
  let rootIdx = 0;
  let lastTasks = [];
  let lastGroups = new Map();
  const P = oc_cmd_path.default, F = oc_cmd_fs.default;
  const currentRoot = () => { const roots = ocMemoryRoots(); return roots[Math.min(rootIdx, Math.max(0, roots.length - 1))]; };
  // 只允许操作当前工作区记忆根之内的目录。
  const checkDir = (dir) => {
    const root = currentRoot();
    if (!root || typeof dir !== "string" || !dir) throw new Error("没有打开工作区，或记忆目录无效。");
    const r = P.resolve(root.dir).toLowerCase(), d = P.resolve(dir).toLowerCase();
    if (d !== r && !d.startsWith(r + P.sep)) throw new Error("只能管理当前工作区记忆根内的目录。");
    return P.resolve(dir);
  };
  const bridgeStatus = async () => { try { const st = (await vscode10.commands.executeCommand("allde.bridge.getStatus")) ?? {}; ocCachedMemBridgeStatus = st; return st; } catch { return ocCachedMemBridgeStatus; } };
  const buildMemState = (status = ocCachedMemBridgeStatus) => {
    const roots = ocMemoryRoots();
    const root = currentRoot();
    const live = new Map((status.tasks ?? []).map((t) => [t.id, t]));
    let all = [];
    try { if (root && F.existsSync(root.dir)) all = listTaskMemories(root.dir, 3000); } catch {}
    lastTasks = all;
    // 一个主人只显示最新一份任务记忆：同一对话（overviewSessionTag）或同一执行者（actorId）的新任务顶掉旧任务。
    const owners = new Map(), groups = new Map();
    const ownerKey = (t) => t.sessionTag ? "tag:" + t.sessionTag : "actor:" + (t.actorId || t.memoryDir);
    for (const t of all) {
      const key = ownerKey(t);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ dir: t.memoryDir, id: t.taskId });
      const hit = owners.get(key);
      if (hit) hit.older++;
      else owners.set(key, { ...t, older: 0 });
    }
    const tasks = [...owners.values()];
    lastGroups = new Map(tasks.map((t) => [P.resolve(t.memoryDir).toLowerCase(), groups.get(ownerKey(t))]));
    return {
      type: "state", roots, rootIdx, root: root?.dir ?? "", rootExists: !!root && F.existsSync(root.dir),
      bridgeRunning: status.state === "running" && !!status.publicUrl,
      tasks: tasks.map((t) => {
        const l = live.get(t.taskId);
        return { id: t.taskId, title: t.title, state: l?.state ?? t.state, updatedAt: t.updatedAt, model: t.model, dir: t.memoryDir,
          done: t.done.length, total: t.done.length + t.inProg.length + t.pending.length, live: !!l, older: t.older,
          next: [...t.inProg, ...t.pending].slice(0, 3).map((s) => s.replace(/^[^:]*:/, "")) };
      })
    };
  };
  const postMem = (m) => { try { return Promise.resolve(panel.webview.postMessage(m)).catch(() => false); } catch { return Promise.resolve(false); } };
  const post = async () => {
    const s = await bridgeStatus();
    if (ocMemoryPanel === panel) postMem(buildMemState(s));
  };
  const buildMemDetail = (dir) => {
    const d = checkDir(dir);
    const files = OC_MEMORY_FILES.map((name) => { try { const st = F.statSync(P.join(d, name)); return { name, size: st.size }; } catch { return null; } }).filter(Boolean);
    let text = "";
    try { text = brief(d, 400); } catch (e) { text = "读取失败：" + (e?.message ?? e); }
    return { type: "detail", dir: d, brief: text, files, isRoot: P.resolve(currentRoot().dir).toLowerCase() === d.toLowerCase() };
  };
  const detail = (dir) => {
    postMem(buildMemDetail(dir));
  };
  const copyPrompt = async (msg) => {
    // hark-memory-ui-v2: 和任务卡走同一条路；不在任务列表里的先从检查点恢复成同一张卡。
    const info = lastTasks.find((t) => t.taskId === msg.taskId);
    await vscode10.commands.executeCommand("allde.bridge.copyTaskPrompt", { taskId: msg.taskId, includeMcp: !!msg.includeMcp, copyMemory: !!msg.copyMemory, ...(info?.checkpointPath ? { checkpointPath: info.checkpointPath } : {}) });
    if (!msg.copyMemory) postMem({ type: "toast", text: "接班提示词已复制" });
    return post();
  };
  const copyPromptOld = async (msg) => {
    const status = await bridgeStatus();
    const live = (status.tasks ?? []).some((t) => t.id === msg.taskId);
    if (live) {
      await vscode10.commands.executeCommand("allde.bridge.copyTaskPrompt", { taskId: msg.taskId, includeMcp: !!msg.includeMcp, copyMemory: !!msg.copyMemory });
      if (!msg.copyMemory) postMem({ type: "toast", text: "接班提示词已复制" });
      return post();
    }
    if (msg.copyMemory) throw new Error("这张卡不在 Bridge 任务列表里，不能复制成新卡；可以直接复制接班提示词。");
    const info = lastTasks.find((t) => t.taskId === msg.taskId);
    if (!info) throw new Error("任务显示已变化，请刷新后重试。");
    const raw = JSON.parse(F.readFileSync(info.checkpointPath, "utf8"));
    const task = raw?.task && typeof raw.task === "object" ? raw.task : raw;
    let text = buildTaskHandoffPrompt(task);
    if (msg.includeMcp) {
      if (status.state !== "running" || !status.publicUrl) throw new Error("Bridge 未运行，无法复制有效连接地址；可复制不含地址的接班提示词。");
      const custom = vscode10.workspace.getConfiguration("allde").get("bridge.copyPromptText", "");
      const trimmedCustom = typeof custom === "string" ? custom.trim() : "";
      text = buildMcpConnectionPrompt(String(status.publicUrl).trim(), trimmedCustom && !isLegacyTaskMcpPrompt(trimmedCustom) ? trimmedCustom : void 0) + "\n\n" + text;
    }
    await vscode10.env.clipboard.writeText(text);
    postMem({ type: "toast", text: "接班提示词已复制" });
  };
  panel.onDidDispose(() => { ocMemoryPanel = void 0; });
  panel.onDidChangeViewState(() => { if (panel.visible) void post(); });
  panel.webview.onDidReceiveMessage(async (msg) => {
    if (ocPanelNotice(msg)) return;
    try {
      if (msg.type === "ready" || msg.type === "refresh") return await post();
      if (msg.type === "root") { rootIdx = Math.max(0, Number(msg.idx) || 0); return await post(); }
      if (msg.type === "detail") return detail(msg.dir);
      if (msg.type === "open") {
        const name = String(msg.file ?? "");
        if (!OC_MEMORY_FILES.includes(name) && name !== "task-checkpoint.json") throw new Error("不支持打开这个文件。");
        return vscode10.window.showTextDocument(vscode10.Uri.file(P.join(checkDir(msg.dir), name)));
      }
      if (msg.type === "reveal") return vscode10.commands.executeCommand("revealFileInOS", vscode10.Uri.file(P.join(checkDir(msg.dir), "STATE.json")));
      if (msg.type === "init") {
        const root = currentRoot();
        if (!root) throw new Error("先打开一个工作区。");
        ensureMemoryDir(root.dir);
        await post();
        return detail(root.dir);
      }
      if (msg.type === "add") {
        const d = checkDir(msg.dir), text = String(msg.text ?? "").trim(), kind = String(msg.kind ?? "note");
        if (!text) throw new Error("内容不能为空。");
        await withMemoryLock(d, async () => {
          if (kind === "pin") appendPin(d, text, OC_MEMORY_OWNER);
          else if (kind === "req") appendRequirement(d, text, "待办", OC_MEMORY_OWNER);
          else if (kind === "decide") appendDecision(d, String(msg.title ?? "").trim() || "决策", text, OC_MEMORY_OWNER);
          else if (kind === "log") appendLog(d, text, OC_MEMORY_OWNER);
          else appendNote(d, text, OC_MEMORY_OWNER);
        });
        postMem({ type: "added" });
        return detail(d);
      }
      if (msg.type === "reqDone") {
        const d = checkDir(msg.dir), kw = String(msg.kw ?? "").trim();
        if (!kw) throw new Error("请输入要标记完成的需求关键词。");
        let res;
        await withMemoryLock(d, async () => { res = updateRequirementStatus(d, kw, "已完成", OC_MEMORY_OWNER); });
        postMem({ type: "toast", text: res?.updated ? "已标记完成 " + res.updated + " 条" : "没有匹配的需求" });
        return detail(d);
      }
      if (msg.type === "search") {
        const d = checkDir(msg.dir), q = String(msg.q ?? "").trim();
        if (!q) return postMem({ type: "hits", dir: d, items: [], q });
        // 任务记忆同时检索项目长期记忆（任务文件夹多数只有模板，内容在长期记忆里）。
        const root = currentRoot();
        const isRoot = P.resolve(root.dir).toLowerCase() === d.toLowerCase();
        const sources = isRoot || !F.existsSync(root.dir) ? [{ dir: d, label: isRoot ? "长期记忆" : "本任务" }] : [{ dir: d, label: "本任务", weight: 1.1 }, { dir: root.dir, label: "长期记忆" }];
        let res;
        try { res = await searchMemorySources(sources, q, 40, { lexicalOnly: true }); } catch (e) { return postMem({ type: "hits", dir: d, q, items: [], error: String(e?.message ?? e) }); }
        // 先做原文包含匹配（单个字、数字、版本号这类分词搜不到的也能找到），再补关键词检索结果。
        const exact = [], seen = new Set(), ql = q.toLowerCase();
        for (const src of sources) {
          const files = [];
          const walk = (dir, depth) => {
            let ents = [];
            try { ents = F.readdirSync(dir, { withFileTypes: true }); } catch { return; }
            for (const e of ents) {
              const p = P.join(dir, e.name);
              if (e.isDirectory()) { if (depth < 3 && e.name !== "actors" && !e.name.startsWith(".")) walk(p, depth + 1); }
              else if (/\.(md|txt|json)$/i.test(e.name) && !/^search\..*\.json$/i.test(e.name)) { try { files.push({ p, m: F.statSync(p).mtimeMs }); } catch {} }
            }
          };
          walk(src.dir, 0);
          files.sort((x, y) => y.m - x.m);
          let n = 0;
          for (const f of files.slice(0, 800)) {
            if (exact.length >= 80) break;
            let text = "";
            try { text = F.readFileSync(f.p, "utf8"); } catch { continue; }
            if (!text.toLowerCase().includes(ql)) continue;
            const lines = text.split(/\r?\n/);
            for (let i = 0; i < lines.length && exact.length < 80; i++) {
              if (!lines[i].toLowerCase().includes(ql)) continue;
              const file = P.relative(src.dir, f.p).replace(/\\/g, "/");
              seen.add(src.label + "|" + file + "|" + (i + 1));
              exact.push({ source: src.label, file, line: i + 1, text: lines[i].trim().slice(0, 300), inactive: false });
              n++;
            }
          }
          src.exact = n;
        }
        const lex = (res?.items ?? []).filter((i) => !seen.has(i.source + "|" + i.file + "|" + i.line));
        const per = sources.map((s) => { const sc = (res?.scope_sources ?? []).find((x) => x.source === s.label); return s.label + " 原文 " + (s.exact ?? 0) + " 条" + (sc ? (sc.error ? "，关键词出错" : "，关键词 " + (sc.count ?? 0) + " 条") : ""); }).join(" · ");
        return postMem({ type: "hits", dir: d, q, per, items: [...exact, ...lex].slice(0, 120).map((i) => ({ source: i.source, base: (sources.find((s) => s.label === i.source) ?? sources[0]).dir, file: i.file, line: i.line, text: i.text, inactive: !!i.inactive })) });
      }
      if (msg.type === "forget") {
        const d = checkDir(msg.dir), kw = String(msg.kw ?? "").trim();
        if (!kw) throw new Error("请输入要作废的关键词。");
        const ok = await vscode10.window.showWarningMessage("作废包含「" + kw + "」的随手记？", { modal: true, detail: "条目会标记为已作废（可在文件里恢复），不会删除文件。" }, "作废");
        if (ok !== "作废") return;
        let res;
        await withMemoryLock(d, async () => { res = forget(d, kw, OC_MEMORY_OWNER); });
        postMem({ type: "toast", text: "已作废 " + (res?.count ?? 0) + " 条" });
        return detail(d);
      }
      if (msg.type === "promote") {
        const d = checkDir(msg.dir), root = currentRoot();
        if (P.resolve(root.dir).toLowerCase() === d.toLowerCase()) throw new Error("这已经是长期记忆。");
        let res;
        await withMemoryLock(root.dir, async () => { res = promoteMemory(d, root.dir, { includeWorklogs: true }, OC_MEMORY_OWNER); });
        postMem({ type: "toast", text: res?.total ? "已转入长期记忆 " + res.total + " 条" : "没有新的条目需要转入" });
        return;
      }
      if (msg.type === "openAt" || msg.type === "revealFile") {
        const base = checkDir(msg.base);
        const file = P.resolve(base, String(msg.file ?? ""));
        if (!file.toLowerCase().startsWith(base.toLowerCase() + P.sep)) throw new Error("文件不在记忆目录里。");
        if (!F.existsSync(file)) throw new Error("原文文件已不存在：" + msg.file);
        if (msg.type === "revealFile") return vscode10.commands.executeCommand("revealFileInOS", vscode10.Uri.file(file));
        const doc = await vscode10.workspace.openTextDocument(vscode10.Uri.file(file));
        const line = Math.max(0, Math.min(doc.lineCount - 1, (Number(msg.line) || 1) - 1));
        const range = new vscode10.Range(line, 0, line, doc.lineAt(line).text.length);
        await vscode10.window.showTextDocument(doc, { selection: range, preview: true, viewColumn: vscode10.ViewColumn.Beside });
        return;
      }
      if (msg.type === "copyText") {
        await vscode10.env.clipboard.writeText(String(msg.text ?? ""));
        return postMem({ type: "toast", text: "已复制" });
      }
      if (msg.type === "delete") {
        // 彻底删除任务记忆：同一主人被顶掉的旧任务一起删；正在运行的任务跳过；项目长期记忆不能在这里删。
        const root = currentRoot();
        const rootDir = P.resolve(root.dir).toLowerCase();
        const status = await bridgeStatus();
        const busy = new Set((status.tasks ?? []).filter((t) => ["running", "awaiting_sync", "waiting_plan"].includes(t.state)).map((t) => t.id));
        const picked = (Array.isArray(msg.dirs) ? msg.dirs : []).map((d) => checkDir(d)).filter((d) => d.toLowerCase() !== rootDir);
        const targets = new Set(), skipped = [];
        for (const d of picked) {
          for (const g of lastGroups.get(d.toLowerCase()) ?? [{ dir: d, id: "" }]) {
            if (busy.has(g.id)) skipped.push(g.id);
            else targets.add(checkDir(g.dir));
          }
        }
        if (!targets.size) throw new Error(skipped.length ? "所选任务正在运行，不能删除。" : "没有可删除的任务记忆。");
        const ok = await vscode10.window.showWarningMessage("彻底删除 " + picked.length + " 个任务的记忆？", { modal: true, detail: "将删除 " + targets.size + " 个任务记忆文件夹（包括被顶掉的旧任务）" + (skipped.length ? "，跳过 " + skipped.length + " 个正在运行的任务" : "") + "。删除后无法恢复；项目长期记忆不受影响。" }, "彻底删除");
        if (ok !== "彻底删除") return;
        let n = 0;
        for (const d of targets) {
          // 只删 actors/<执行者>/tasks/<任务> 这一层目录。
          if (P.basename(P.dirname(d)) !== "tasks" || P.basename(P.dirname(P.dirname(P.dirname(d)))) !== "actors") continue;
          try { F.rmSync(d, { recursive: true, force: true }); n++; } catch {}
          const actorDir = P.dirname(P.dirname(d));
          try { if (!F.readdirSync(P.join(actorDir, "tasks")).length) F.rmSync(actorDir, { recursive: true, force: true }); } catch {}
        }
        postMem({ type: "deleted", dirs: picked });
        postMem({ type: "toast", text: "已删除 " + n + " 个任务记忆" + (skipped.length ? "，跳过 " + skipped.length + " 个运行中的任务" : "") });
        return await post();
      }
      if (msg.type === "hideTask") { await vscode10.commands.executeCommand("allde.bridge.deleteTaskDisplay", { taskId: String(msg.taskId ?? "") }); return await post(); }
      if (msg.type === "copy") return await copyPrompt(msg);
    } catch (e) {
      const text = String(e?.message ?? e);
      postMem({ type: "toast", text });
      vscode10.window.showErrorMessage("记忆库：" + text);
    }
  });
  const initMemState = buildMemState();
  let initMemDetail = null;
  try { if (initMemState.root) initMemDetail = buildMemDetail(initMemState.root); } catch {}
  panel.webview.html = ocWinHtml("记忆库", `<div class="mem-shell"><header class="mem-topbar"><span class="mem-brand">${OC_ICONS.memory}<span>记忆库</span></span><span class="mem-vsep"></span><span class="mem-ws"><allde-select id="root" title="切换工作区"></allde-select><span id="rootName" class="mem-ws-pill">${OC_ICONS.folder}<span id="rootNameTxt"></span></span></span><div class="mem-seg" id="memFilt" role="group" aria-label="状态筛选"><button type="button" data-f="" class="on">全部</button><button type="button" data-f="active">进行中</button><button type="button" data-f="done">已完成</button></div><span id="memSum" class="mem-sum"></span><div class="mem-top-acts"><button id="quickAdd" type="button" class="ghost sm" title="写入一条长期记忆">${OC_ICONS.memEdit}<span>写入</span></button><button id="rf" type="button" class="ghost sm" title="刷新记忆列表">${OC_ICONS.refresh}<span>刷新</span></button></div></header><div class="mem-cols"><aside class="mem-side"><div class="mem-ph"><label class="search">${OC_ICONS.search}<input id="q" type="text" spellcheck="false" placeholder="筛选任务名称或 ID (/)"><button id="qClr" type="button" class="mem-qclr hidden" title="清空筛选">×</button></label></div><div class="mem-scroll" id="left"></div></aside><main class="mem-main"><div id="detail"></div></main></div></div>`, "let S={tasks:[]},SEL=\"\",D=null,TAB=\"ov\",HITS=null,FILT=\"\";const PICK=new Set(),DC=new Map();let LASTCK=\"\";\nconst ACTIVE_ST=new Set([\"running\",\"awaiting_sync\",\"waiting_plan\",\"blocked\"]);\nfunction matchFilt(t){if(!FILT)return true;if(FILT===\"active\")return ACTIVE_ST.has(t.state);if(FILT===\"done\")return t.state===\"completed\";return true;}\nfunction vis(){const q=$(\"#q\").value.trim().toLowerCase();return(S.tasks||[]).filter(t=>matchFilt(t)&&(!q||String(t.title).toLowerCase().includes(q)||String(t.id).toLowerCase().includes(q)));}\nfunction sel(dir){if(!dir)return;SEL=dir;D=DC.get(dir)||null;r();rd();const s=document.querySelector(\"#left .mem-row.sel\");if(s)s.scrollIntoView({block:\"nearest\"});vs.postMessage({type:\"detail\",dir});}\nconst STATE={running:\"进行中\",completed:\"已完成\",cancelled:\"已取消\",cleared:\"已清空\",blocked:\"阻塞\",interrupted:\"中断\",awaiting_sync:\"已停滞\",waiting_plan:\"等待计划\"};\nconst DOT={running:\"run\",awaiting_sync:\"run\",waiting_plan:\"run\",completed:\"ok\",blocked:\"bad\",interrupted:\"bad\"};\nfunction ft(s){if(!s)return\"\";const d=new Date(s);if(isNaN(d))return String(s);const p=n=>String(n).padStart(2,\"0\");return(d.getFullYear()!==new Date().getFullYear()?d.getFullYear()+\"-\":\"\")+p(d.getMonth()+1)+\"-\"+p(d.getDate())+\" \"+p(d.getHours())+\":\"+p(d.getMinutes());}\nfunction cur(){return(S.tasks||[]).find(t=>t.dir===SEL);}\nfunction meta(t){return '<span>'+esc(STATE[t.state]||t.state||\"就绪\")+'</span><span>·</span><span>'+(t.done||0)+'/'+(t.total||0)+' 步</span>'+(t.live?'<span class=\"mem-live\">Bridge</span>':'');}\nfunction blank(ic,title,sub){return '<div class=\"mem-blank\"><span class=\"mem-blank-ic\">'+(IC[ic]||IC.memory)+'</span><strong>'+esc(title)+'</strong>'+(sub?'<span>'+esc(sub)+'</span>':'')+'</div>';}\nfunction r(){const roots=S.roots||[];$(\"#root\").innerHTML=roots.map((x,i)=>'<option value=\"'+i+'\"'+(i===S.rootIdx?' selected':'')+'>'+esc(x.label)+'</option>').join(\"\");$(\"#root\").classList.toggle(\"hidden\",roots.length<2);$(\"#rootNameTxt\").textContent=roots.length?(roots[S.rootIdx||0]||roots[0]).label:\"未打开工作区\";$(\"#rootName\").classList.toggle(\"hidden\",roots.length>1);\nconst qv=$(\"#q\").value;$(\"#qClr\").classList.toggle(\"hidden\",!qv);\nconst all=S.tasks||[],v=vis(),actN=all.filter(t=>ACTIVE_ST.has(t.state)).length;\n$(\"#memSum\").textContent=all.length?(actN?actN+\" 进行中 · \":\"\")+\"共 \"+all.length+\" 项\":\"\";\nlet h=S.root?'<div class=\"mem-grp\"><span>项目记忆</span></div><div class=\"mem-row'+(SEL===S.root?' sel':'')+'\" data-d=\"'+esc(S.root)+'\"><span class=\"mem-slot\">'+IC.memory+'</span><div class=\"mem-rmain\"><div class=\"mem-t\">项目长期记忆</div><div class=\"mem-m\"><span class=\"mem-dot '+(S.rootExists?'ok':'')+'\"></span><span>'+(S.rootExists?'跨任务、跨对话共享':'尚未初始化')+'</span></div></div></div>':blank(\"folder\",\"未打开工作区\",\"打开文件夹后可查看与管理项目记忆\");\nfor(const p of [...PICK])if(!all.some(t=>t.dir===p))PICK.delete(p);\nh+='<div class=\"mem-grp\"><span>任务记忆</span><span class=\"grow\"></span>'+(PICK.size?'<button type=\"button\" class=\"ghost\" data-all=\"1\">'+(PICK.size===v.length&&v.length?'取消':'全选')+'</button><button type=\"button\" class=\"danger\" data-del=\"1\">删除 '+PICK.size+'</button>':'<span class=\"mem-cnt\">'+(v.length===all.length?all.length:v.length+'/'+all.length)+'</span>')+'</div>';\nh+=v.length?v.slice(0,200).map(t=>'<div class=\"mem-row'+(SEL===t.dir?' sel':'')+(PICK.has(t.dir)?' pk':'')+'\" data-d=\"'+esc(t.dir)+'\" title=\"'+esc(t.title||t.id)+'\"><span class=\"mem-slot\"><input type=\"checkbox\" class=\"mem-sel\" data-ck=\"'+esc(t.dir)+'\"'+(PICK.has(t.dir)?' checked':'')+' title=\"多选\"><span class=\"mem-slot-ic\"><span class=\"mem-dot '+(DOT[t.state]||\"\")+'\"></span></span></span><div class=\"mem-rmain\"><div class=\"mem-t\">'+esc(t.title||t.id)+'</div><div class=\"mem-m\">'+meta(t)+'<span class=\"grow\"></span><span class=\"mem-time\">'+esc(ft(t.updatedAt))+'</span></div></div></div>').join(\"\"):blank(\"memTask\",all.length?\"无匹配任务\":\"暂无任务记忆\",all.length?\"尝试清空筛选条件或切换状态标签\":\"任务执行过程中会自动记录需求、决策与交接摘要\");\n$(\"#left\").innerHTML=h;$(\"#left\").classList.toggle(\"picking\",PICK.size>0);}\nconst KINDS=[[\"note\",\"随手记\"],[\"pin\",\"固定必读\"],[\"req\",\"需求\"],[\"decide\",\"决策\"],[\"log\",\"工作日志\"]];\nfunction body(curKind){const k=curKind||\"note\";\nif(TAB===\"add\")return '<div class=\"mem-card mem-f\"><div class=\"fld\"><label>记录类型</label><div class=\"mem-kinds\" id=\"aKinds\">'+KINDS.map(x=>'<button type=\"button\" data-k=\"'+x[0]+'\"'+(k===x[0]?' class=\"on\"':'')+'>'+x[1]+'</button>').join(\"\")+'</div><allde-select id=\"aK\" class=\"hidden\">'+KINDS.map(x=>'<option value=\"'+x[0]+'\"'+(k===x[0]?' selected':'')+'>'+x[1]+'</option>').join(\"\")+'</allde-select></div><div class=\"fld'+(k===\"decide\"?'':' hidden')+'\" id=\"aTw\"><label>决策标题</label><input id=\"aT\" type=\"text\" placeholder=\"简明概括这项技术或产品决策\"></div><div class=\"fld\"><label>内容</label><input id=\"aX\" type=\"text\" placeholder=\"输入要长期保留的事实、约束或上下文，按 Enter 立即写入\"></div><div class=\"mem-line\"><button id=\"aGo\" type=\"button\" class=\"primary\">'+IC.memEdit+'<span>写入记忆</span></button>'+(D.isRoot?'':'<span class=\"mem-hint\">随手记、固定必读、需求与决策会同步沉淀至项目长期记忆</span>')+'</div></div>';\nif(TAB===\"find\"){const hs=HITS&&HITS.dir===D.dir?HITS:null;return '<div class=\"mem-line\"><label class=\"search\">'+IC.search+'<input id=\"sQ\" type=\"text\" spellcheck=\"false\" placeholder=\"输入关键词、文件名或片段，按 Enter 检索\" value=\"'+esc(hs?hs.q:\"\")+'\"></label><button id=\"sGo\" type=\"button\" class=\"primary\">检索</button></div><div class=\"mem-hits-wrap\">'+(hs&&hs.loading?'<div class=\"mem-stat\">正在检索记忆库…</div>':hs&&hs.error?'<div class=\"mem-stat mem-err\">检索出错：'+esc(hs.error)+'</div>':hs&&hs.per?'<div class=\"mem-stat\">'+esc(hs.per)+'</div>':'')+(hs&&!hs.loading&&!hs.error?(hs.items.length?'<div class=\"mem-hit-list\">'+hs.items.map((x,i)=>'<div class=\"mem-hit'+(x.inactive?' off':'')+'\" data-hi=\"'+i+'\" title=\"双击跳转到原文，右键查看更多操作\"><span class=\"pill\">'+esc((x.source?x.source+' · ':'')+x.file)+':'+x.line+'</span><span class=\"mem-hit-txt\">'+esc(x.text)+'</span></div>').join(\"\")+'</div>':blank(\"search\",'未找到「'+hs.q+'」',\"尝试更短的关键词或切换至项目长期记忆检索\")):!hs?blank(\"search\",\"输入关键词检索记忆\",\"支持原文精确包含匹配与分词索引，双击结果直达文件行\"):'')+'</div>';}\nif(TAB===\"tidy\")return '<div class=\"mem-tidy-grid\"><div class=\"mem-blk\"><div class=\"mem-blk-t\">'+IC.memTask+'<span>标记需求完成</span></div><div class=\"mem-hint\">将标题包含指定关键词的需求条目标记为已完成状态。</div><div class=\"mem-line\"><input id=\"kD\" type=\"text\" placeholder=\"输入需求关键词，按 Enter 执行\"><button id=\"kDGo\" type=\"button\">标记完成</button></div></div><div class=\"mem-blk\"><div class=\"mem-blk-t\">'+IC.memTidy+'<span>作废过时随手记</span></div><div class=\"mem-hint\">将包含关键词的随手记标为已作废（保留文件原文，可随时恢复）。</div><div class=\"mem-line\"><input id=\"kF\" type=\"text\" placeholder=\"输入随手记关键词\"><button id=\"kFGo\" type=\"button\" class=\"danger\">标记作废</button></div></div></div>';\nreturn (D.files&&D.files.length?'<div class=\"mem-files\">'+D.files.map(f=>'<button type=\"button\" class=\"ghost sm\" data-o=\"'+esc(f.name)+'\" title=\"在编辑器中打开 '+esc(f.name)+'\">'+IC.file+'<span>'+esc(f.name)+'</span></button>').join(\"\")+'</div>':'')+'<pre class=\"mem-pre\">'+esc(D.brief||\"暂无记忆摘要内容\")+'</pre>';}\nfunction rd(){const el=$(\"#detail\");if(!D){el.innerHTML=blank(\"memory\",SEL?\"正在读取记忆内容…\":\"选择左侧记忆条目\",\"查看项目长期记忆或任意任务卡需求、决策与接班提示词\");return;}\nconst keep={};[\"sQ\",\"aX\",\"aT\",\"kD\",\"kF\",\"aK\"].forEach(id=>{const x=document.getElementById(id);if(x)keep[id]=x.value;});const fid=document.activeElement&&document.activeElement.id;const t=D.isRoot?null:cur();\nlet a='';if(D.isRoot){if(!S.rootExists)a+='<button type=\"button\" class=\"primary\" data-x=\"init\">'+IC.memEdit+'<span>创建长期记忆</span></button>';}else{if(t){a+='<button type=\"button\" class=\"primary\" data-x=\"copy\" title=\"复制任务接班提示词到剪贴板\">'+IC.copy+'<span>复制接班词</span></button>';if(S.bridgeRunning)a+='<button type=\"button\" data-x=\"copyMcp\" title=\"提示词前附上当前 MCP Bridge 连接地址\">含 MCP</button>';a+='<button type=\"button\" data-x=\"fork\" title=\"克隆当前记忆生成新任务卡并复制接班提示词\">'+IC.memFork+'<span>派生接班</span></button>';}a+='<button type=\"button\" data-x=\"promote\" title=\"将需求、随手记、决策与日志去重合并至项目长期记忆\">'+IC.memUp+'<span>并入长期</span></button>';}\na+='<button type=\"button\" class=\"ghost icon-only\" data-x=\"reveal\" title=\"在系统资源管理器中定位文件夹\">'+IC.folder+'</button>';\nif(!D.isRoot)a+='<button type=\"button\" class=\"ghost danger icon-only\" data-x=\"del\" title=\"彻底删除该任务记忆\">'+(IC.trash||IC.close||'×')+'</button>';\nconst title=D.isRoot?'项目长期记忆':(t?t.title:'任务记忆');\nconst badgeHtml=D.isRoot?'<span class=\"mem-badge\"><span class=\"mem-dot '+(S.rootExists?'ok':'')+'\"></span><span>'+(S.rootExists?'已初始化':'未创建')+'</span></span>':(t?'<span class=\"mem-badge\"><span class=\"mem-dot '+(DOT[t.state]||\"\")+'\"></span><span>'+esc(STATE[t.state]||t.state||\"任务\")+' · '+(t.done||0)+'/'+(t.total||0)+'</span></span>':'');\nconst subMeta=t?((t.model?'<span>'+esc(t.model)+'</span><span>·</span>':'')+(t.older?'<span title=\"同一执行者被顶替的历史任务数\">含 '+t.older+' 份旧记录</span><span>·</span>':'')+'<span>'+esc(ft(t.updatedAt))+'</span><span>·</span>'):'';\nconst TABS=[[\"ov\",\"概览\",IC.file],[\"add\",\"写入\",IC.memEdit],[\"find\",\"检索\",IC.search],[\"tidy\",\"整理\",IC.memTidy]];\nel.innerHTML='<div class=\"mem-dh\"><div class=\"mem-dh-top\"><span class=\"mem-dh-ic\">'+(D.isRoot?IC.memory:IC.memTask)+'</span><div class=\"mem-dt\" title=\"'+esc(title)+'\">'+esc(title)+'</div>'+badgeHtml+'<div class=\"mem-acts\">'+a+'</div></div><div class=\"mem-subbar\">'+subMeta+'<span class=\"mem-path\" title=\"'+esc(D.dir)+'\">'+esc(D.dir)+'</span></div>'+(t&&t.next&&t.next.length?'<div class=\"mem-next\"><span>待继续：</span>'+esc(t.next.join(\"；\"))+'</div>':'')+'</div><div class=\"mem-tabs\" role=\"tablist\">'+TABS.map(x=>'<button type=\"button\" role=\"tab\" data-t=\"'+x[0]+'\"'+(TAB===x[0]?' class=\"on\"':'')+'>'+(x[2]||'')+'<span>'+x[1]+'</span></button>').join(\"\")+'</div><div class=\"mem-body\">'+body(keep.aK)+'</div>';\nfor(const id in keep){if(id===\"aK\")continue;const x=document.getElementById(id);if(x)x.value=keep[id];}if(fid&&keep[fid]!==undefined){const x=document.getElementById(fid);if(x)x.focus();}}\n$(\"#detail\").addEventListener(\"click\",e=>{const b=e.target.closest(\"button\");if(!b||!D)return;const t=cur();\nif(b.dataset.k){const ak=$(\"#aK\");if(ak)ak.value=b.dataset.k;document.querySelectorAll(\"#aKinds button\").forEach(n=>n.classList.toggle(\"on\",n.dataset.k===b.dataset.k));const tw=$(\"#aTw\");if(tw)tw.classList.toggle(\"hidden\",b.dataset.k!==\"decide\");const ax=b.dataset.k===\"decide\"?$(\"#aT\"):$(\"#aX\");if(ax)ax.focus();return;}\nif(b.dataset.t){TAB=b.dataset.t;rd();const f=$(\"#aX\")||$(\"#sQ\")||$(\"#kD\");if(f)f.focus();return;}\nif(b.dataset.o)return vs.postMessage({type:\"open\",dir:D.dir,file:b.dataset.o});\nconst x=b.dataset.x;if(x===\"init\")return vs.postMessage({type:\"init\"});if(x===\"reveal\")return vs.postMessage({type:\"reveal\",dir:D.dir});if(x===\"promote\")return vs.postMessage({type:\"promote\",dir:D.dir});\nif(t&&x===\"copy\")return vs.postMessage({type:\"copy\",taskId:t.id,includeMcp:false,copyMemory:false});if(t&&x===\"copyMcp\")return vs.postMessage({type:\"copy\",taskId:t.id,includeMcp:true,copyMemory:false});if(t&&x===\"fork\")return vs.postMessage({type:\"copy\",taskId:t.id,includeMcp:!!S.bridgeRunning,copyMemory:true});\nif(x===\"del\")return vs.postMessage({type:\"delete\",dirs:[D.dir]});\nif(b.id===\"aGo\")return vs.postMessage({type:\"add\",dir:D.dir,kind:$(\"#aK\").value,title:$(\"#aT\").value,text:$(\"#aX\").value});\nif(b.id===\"sGo\"){const q=$(\"#sQ\").value.trim();HITS={dir:D.dir,q,loading:!!q,items:[]};rd();return vs.postMessage({type:\"search\",dir:D.dir,q});}\nif(b.id===\"kDGo\")return vs.postMessage({type:\"reqDone\",dir:D.dir,kw:$(\"#kD\").value});\nif(b.id===\"kFGo\")return vs.postMessage({type:\"forget\",dir:D.dir,kw:$(\"#kF\").value});});\n$(\"#detail\").addEventListener(\"change\",e=>{if(e.target.id===\"aK\")$(\"#aTw\").classList.toggle(\"hidden\",e.target.value!==\"decide\");});\n$(\"#detail\").addEventListener(\"keydown\",e=>{if(e.key!==\"Enter\"||e.isComposing)return;const m={aX:\"#aGo\",aT:\"#aGo\",sQ:\"#sGo\",kD:\"#kDGo\",kF:\"#kFGo\"}[e.target.id];if(m){e.preventDefault();$(m).click();}});\n$(\"#left\").addEventListener(\"click\",e=>{const ck=e.target.closest(\"[data-ck]\");if(ck){if(ck.checked)PICK.add(ck.dataset.ck);else PICK.delete(ck.dataset.ck);r();return;}\nconst bt=e.target.closest(\"button\");if(bt&&bt.dataset.del)return vs.postMessage({type:\"delete\",dirs:[...PICK]});\nif(bt&&bt.dataset.all){const v=vis();if(PICK.size===v.length)PICK.clear();else v.forEach(t=>PICK.add(t.dir));r();return;}\nconst it=e.target.closest(\"[data-d]\");if(!it)return;const dd=it.dataset.d;if(e.shiftKey||e.ctrlKey||e.metaKey){const gs=window.getSelection&&window.getSelection();if(gs)gs.removeAllRanges();}\nif((e.ctrlKey||e.metaKey)&&dd!==S.root){if(PICK.has(dd))PICK.delete(dd);else PICK.add(dd);LASTCK=dd;r();return;}\nif(e.shiftKey&&dd!==S.root){const v=vis().map(t=>t.dir);const a=v.indexOf(LASTCK||SEL),b=v.indexOf(dd);if(b>=0){const [x,y]=a<0?[b,b]:[Math.min(a,b),Math.max(a,b)];for(let k=x;k<=y;k++)PICK.add(v[k]);}r();return;}\nLASTCK=dd;sel(dd);});\nwindow.addEventListener(\"message\",e=>{const d=e.data;if(d.type===\"state\"){S=d;DC.clear();if(D)DC.set(D.dir,D);if(!SEL&&S.root){sel(S.root);return;}r();rd();}if(d.type===\"detail\"){DC.set(d.dir,d);if(SEL&&d.dir!==SEL)return;D=d;SEL=d.dir;r();rd();}if(d.type===\"added\"){const x=document.getElementById(\"aX\");if(x)x.value=\"\";toast(\"已写入记忆\");}if(d.type===\"hits\"&&D){HITS={q:d.q,items:d.items||[],per:d.per||\"\",error:d.error||\"\",dir:d.dir||D.dir};if(TAB===\"find\")rd();}if(d.type===\"deleted\"){(d.dirs||[]).forEach(x=>PICK.delete(x));if(D&&(d.dirs||[]).includes(D.dir)){D=null;SEL=\"\";HITS=null;}r();rd();}if(d.type===\"toast\")toast(d.text);});\n$(\"#root\").onchange=e=>{SEL=\"\";D=null;HITS=null;rd();vs.postMessage({type:\"root\",idx:Number(e.target.value)});};\n$(\"#q\").addEventListener(\"input\",r);\n$(\"#qClr\").onclick=()=>{$(\"#q\").value=\"\";r();$(\"#q\").focus();};\n$(\"#memFilt\").addEventListener(\"click\",e=>{const b=e.target.closest(\"button[data-f]\");if(!b)return;FILT=b.dataset.f||\"\";document.querySelectorAll(\"#memFilt button\").forEach(n=>n.classList.toggle(\"on\",n===b));r();});\n$(\"#quickAdd\").onclick=()=>{TAB=\"add\";if(!SEL&&S.root){sel(S.root);return;}rd();const f=$(\"#aX\");if(f)f.focus();};\n$(\"#rf\").onclick=()=>{vs.postMessage({type:\"refresh\"});if(D)vs.postMessage({type:\"detail\",dir:D.dir});};\n$(\"#left\").addEventListener(\"mousedown\",e=>{if((e.shiftKey||e.ctrlKey||e.metaKey)&&e.target.closest(\"[data-d]\")&&!e.target.closest(\"[data-ck]\"))e.preventDefault();});\nconst CM=document.createElement(\"div\");CM.className=\"mem-cm hidden\";document.body.appendChild(CM);\nfunction hideCm(){CM.classList.add(\"hidden\");}\nfunction showCm(x,y){CM.classList.remove(\"hidden\");const w=CM.offsetWidth,h=CM.offsetHeight;CM.style.left=Math.max(4,Math.min(x,innerWidth-w-4))+\"px\";CM.style.top=Math.max(4,Math.min(y,innerHeight-h-4))+\"px\";}\nfunction hitOf(el){const h=el&&el.closest&&el.closest(\"[data-hi]\");return h&&HITS&&HITS.items?HITS.items[Number(h.dataset.hi)]:null;}\nfunction openHit(x){if(x)vs.postMessage({type:\"openAt\",base:x.base,file:x.file,line:x.line});}\n$(\"#detail\").addEventListener(\"dblclick\",e=>{const x=hitOf(e.target);if(x){e.preventDefault();openHit(x);}});\n$(\"#detail\").addEventListener(\"contextmenu\",e=>{const x=hitOf(e.target);if(!x)return;e.preventDefault();e.stopPropagation();CM._x=x;CM._t=null;CM.innerHTML='<button type=\"button\" data-cm=\"open\">'+IC.file+'<span>跳转到原文</span></button><button type=\"button\" data-cm=\"copy\">'+IC.copy+'<span>复制这一行</span></button><button type=\"button\" data-cm=\"path\">'+IC.copy+'<span>复制文件位置</span></button><div class=\"mem-cm-sep\"></div><button type=\"button\" data-cm=\"reveal\">'+IC.folder+'<span>在文件夹中显示</span></button>';showCm(e.clientX,e.clientY);});\n$(\"#left\").addEventListener(\"contextmenu\",e=>{e.preventDefault();e.stopPropagation();const it=e.target.closest(\"[data-d]\");if(!it){hideCm();return;}const dd=it.dataset.d;if(dd!==SEL)sel(dd);CM._x=null;if(dd===S.root){CM._t={root:true,dir:dd};CM.innerHTML='<button type=\"button\" data-tm=\"reveal\">'+IC.folder+'<span>在文件夹中显示</span></button>';}else{const t=(S.tasks||[]).find(x=>x.dir===dd);if(!t)return;CM._t=t;CM.innerHTML='<button type=\"button\" data-tm=\"mcp\">'+IC.copy+'<span>复制 MCP 提示词</span></button><button type=\"button\" data-tm=\"copy\">'+IC.copy+'<span>复制接班提示词</span></button><button type=\"button\" data-tm=\"forkMcp\">'+IC.memFork+'<span>复制记忆后接班（含 MCP）</span></button><button type=\"button\" data-tm=\"fork\">'+IC.memFork+'<span>复制记忆后接班</span></button><div class=\"mem-cm-sep\"></div>'+(t.live?'<button type=\"button\" data-tm=\"hide\">删除任务显示（保留记忆）</button>':'')+'<button type=\"button\" class=\"danger\" data-tm=\"del\">'+(IC.trash||'')+'<span>删除记忆</span></button>';}showCm(e.clientX,e.clientY);});\nCM.addEventListener(\"click\",e=>{const b=e.target.closest(\"[data-tm]\");const t=CM._t;if(!b||!t)return;hideCm();const k=b.dataset.tm;if(k===\"reveal\")return vs.postMessage({type:\"reveal\",dir:t.dir});if(k===\"mcp\")return vs.postMessage({type:\"copy\",taskId:t.id,includeMcp:true,copyMemory:false});if(k===\"copy\")return vs.postMessage({type:\"copy\",taskId:t.id,includeMcp:false,copyMemory:false});if(k===\"forkMcp\")return vs.postMessage({type:\"copy\",taskId:t.id,includeMcp:true,copyMemory:true});if(k===\"fork\")return vs.postMessage({type:\"copy\",taskId:t.id,includeMcp:false,copyMemory:true});if(k===\"hide\")return vs.postMessage({type:\"hideTask\",taskId:t.id});if(k===\"del\")return vs.postMessage({type:\"delete\",dirs:[t.dir]});});\nCM.addEventListener(\"click\",e=>{const b=e.target.closest(\"[data-cm]\");const x=CM._x;hideCm();if(!b||!x)return;const k=b.dataset.cm;if(k===\"open\")openHit(x);else if(k===\"copy\")vs.postMessage({type:\"copyText\",text:x.text});else if(k===\"path\")vs.postMessage({type:\"copyText\",text:x.file+\":\"+x.line});else if(k===\"reveal\")vs.postMessage({type:\"revealFile\",base:x.base,file:x.file});});\ndocument.addEventListener(\"mousedown\",e=>{if(!CM.contains(e.target))hideCm();});window.addEventListener(\"blur\",hideCm);document.addEventListener(\"scroll\",hideCm,true);\ndocument.addEventListener(\"keydown\",e=>{if(e.key===\"Escape\"){hideCm();if(document.activeElement===$(\"#q\")&&$(\"#q\").value){$(\"#q\").value=\"\";r();return;}if(PICK.size){PICK.clear();r();}return;}\nconst tg=e.target&&e.target.tagName;if(tg===\"INPUT\"||tg===\"TEXTAREA\"||tg===\"SELECT\")return;\nif(e.key===\"/\"){e.preventDefault();$(\"#q\").focus();return;}\nif(e.key===\"ArrowDown\"||e.key===\"ArrowUp\"){const v=[S.root,...vis().slice(0,200).map(t=>t.dir)].filter(Boolean);let i=v.indexOf(SEL);i=e.key===\"ArrowDown\"?Math.min(v.length-1,i+1):Math.max(0,i<0?0:i-1);e.preventDefault();LASTCK=v[i];sel(v[i]);return;}\nif(e.key===\" \"&&SEL&&SEL!==S.root){e.preventDefault();if(PICK.has(SEL))PICK.delete(SEL);else PICK.add(SEL);r();return;}\nif((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()===\"a\"){e.preventDefault();vis().forEach(t=>PICK.add(t.dir));r();return;}\nif(e.key===\"Delete\"){const ds=PICK.size?[...PICK]:(D&&!D.isRoot?[D.dir]:[]);if(ds.length){e.preventDefault();vs.postMessage({type:\"delete\",dirs:ds});}}});\nrd();vs.postMessage({type:\"ready\"});", "", [...(initMemDetail ? [initMemDetail] : []), initMemState]);
}
// AllDe theme-selector-v2: 主题配置独立窗口（allde.manageThemes / allde.themes）
// 无顶部冗余区域、无任何下拉选择弹窗；采用内联 SVG 真实渲染每款主题的顶栏、侧栏（含彩色侧栏）、编辑区、代码语法高亮与色板圆点（完全兼容 Webview CSP）。
OC_ICONS.palette = '<svg viewBox="0 0 16 16"><path d="M8 1.5a6.5 6.5 0 1 0 0 13c.9 0 1.6-.7 1.6-1.5 0-.4-.15-.75-.4-1.05-.24-.28-.38-.62-.38-.98 0-.83.68-1.5 1.52-1.5H11.5a3 3 0 0 0 3-3C14.5 3.85 11.6 1.5 8 1.5z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><circle cx="5.1" cy="6.2" r=".95" fill="currentColor"/><circle cx="7.5" cy="4.4" r=".95" fill="currentColor"/><circle cx="10.3" cy="5.3" r=".95" fill="currentColor"/><circle cx="4.8" cy="9.3" r=".95" fill="currentColor"/></svg>';
OC_UI_CSS += `.thm-hd{display:flex;align-items:center;gap:10px;margin:0 0 12px;flex-wrap:wrap}
.thm-hd h1{font-size:17px;font-weight:600;margin:0}
.thm-hd .sub{font-size:12px;color:var(--vscode-descriptionForeground);margin:0}
.thm-hd-acts{margin-left:auto;display:flex;align-items:center;gap:6px}
.thm-tabs.tabs{overflow-x:auto;flex-wrap:nowrap;scrollbar-width:none}
.thm-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 12px}
.thm-grp{margin:16px 0 8px;display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:var(--vscode-descriptionForeground);letter-spacing:.02em}
.thm-grp:first-child{margin-top:4px}
.thm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(226px,1fr));gap:12px;margin-bottom:10px}
.thm-card{position:relative;display:flex;flex-direction:column;justify-content:flex-start;gap:8px;text-align:left;padding:10px;border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-l,12px);background:var(--bg2);color:var(--vscode-foreground);cursor:pointer;white-space:normal;transition:border-color 80ms ease-out,background-color 80ms ease-out,box-shadow 80ms ease-out}
.thm-card:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.18));background:var(--hv);transform:none}
.thm-card.on{border-color:var(--vscode-button-background,var(--vscode-focusBorder));box-shadow:0 0 0 1px color-mix(in srgb,var(--vscode-button-background,var(--vscode-focusBorder)) 45%,transparent);background:color-mix(in srgb,var(--vscode-button-background,var(--vscode-focusBorder)) 10%,var(--bg2))}
.thm-svg-wrap{width:100%;aspect-ratio:220/92;border-radius:var(--ad-radius-s,6px);overflow:hidden;border:1px solid rgba(128,128,128,.22);flex:none;background:var(--vscode-editor-background)}
.thm-svg{display:block;width:100%;height:100%}
.thm-meta{display:flex;align-items:center;gap:6px;padding-right:22px;min-width:0}
.thm-name{font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.thm-badge{font-size:10.5px;line-height:16px;padding:0 6px;border-radius:999px;background:color-mix(in srgb,var(--vscode-foreground) 9%,transparent);color:var(--vscode-descriptionForeground);flex:none}
.thm-badge.chrome{background:color-mix(in srgb,var(--vscode-button-background,var(--vscode-focusBorder)) 18%,transparent);color:var(--vscode-foreground)}
.thm-desc{font-size:11.5px;color:var(--vscode-descriptionForeground);line-height:1.4;margin-top:-2px;padding-right:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.thm-ck{position:absolute;right:10px;bottom:10px;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:700;background:var(--vscode-button-background,var(--vscode-focusBorder));color:var(--vscode-button-foreground,#fff);opacity:0;transform:scale(.8);transition:opacity .14s,transform .14s}
.thm-card.on .thm-ck{opacity:1;transform:scale(1)}
.thm-sec{border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-l,12px);background:var(--bg2);padding:14px 16px;margin-bottom:12px;display:flex;flex-direction:column;gap:12px;transition:border-color 80ms ease-out}.thm-sec:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.18))}
.thm-sec-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.thm-sec-t{font-weight:600;font-size:13.5px}
.thm-opt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
.thm-opt{display:flex;align-items:center;justify-content:flex-start;gap:10px;padding:9px 12px;border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-m,8px);background:var(--vscode-editor-background);color:var(--vscode-foreground);cursor:pointer;text-align:left;transition:border-color 80ms ease-out,background-color 80ms ease-out,box-shadow 80ms ease-out}
.thm-opt:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.18));background:var(--hv)}
.thm-opt.on{border-color:var(--vscode-button-background,var(--vscode-focusBorder));box-shadow:0 0 0 1px color-mix(in srgb,var(--vscode-button-background,var(--vscode-focusBorder)) 45%,transparent);background:color-mix(in srgb,var(--vscode-button-background,var(--vscode-focusBorder)) 10%,var(--vscode-editor-background))}
.thm-opt-main{min-width:0;flex:1}
.thm-opt-name{font-weight:600;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.thm-opt-desc{font-size:11px;color:var(--vscode-descriptionForeground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
.thm-swatches{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.thm-sw-btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 11px;border-radius:var(--ad-radius-s,6px);border:1px solid var(--ad-line-rest,transparent);background:var(--vscode-editor-background);color:var(--vscode-foreground);font-size:12px;font-weight:500;cursor:pointer;transition:border-color 80ms ease-out,background-color 80ms ease-out,box-shadow 80ms ease-out}
.thm-sw-btn:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.18));background:var(--hv)}
.thm-sw-btn.on{border-color:var(--vscode-button-background,var(--vscode-focusBorder));box-shadow:0 0 0 1px color-mix(in srgb,var(--vscode-button-background,var(--vscode-focusBorder)) 45%,transparent);font-weight:600}
.thm-sw-dot{width:14px;height:14px;display:block;flex:none}
.thm-auto-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.thm-daynight{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;padding-top:10px;border-top:1px solid var(--bd)}
.thm-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.thm-field label{font-size:12px;color:var(--vscode-descriptionForeground);margin:0}
.thm-field allde-select{width:100%;height:30px}
.thm-clr-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.thm-clr-pick{width:36px;height:30px;padding:2px;border:1px solid var(--bd);border-radius:6px;background:var(--vscode-input-background);cursor:pointer}`;

var OC_THEME_PRESETS = {"Arena · 经典浅色":{"slug":"arena-light","order":1,"shortName":"经典浅色（暖米白）","group":"Arena","hasChrome":false,"desc":"清爽暖米白工作区 · 经典皇家蓝强调色"},"Arena · 经典深色":{"slug":"arena-dark","order":2,"shortName":"经典深色（深炭黑）","group":"Arena","hasChrome":false,"desc":"深邃炭黑工作区 · 明亮钴蓝强调色"},"Arena · One Dark Pro":{"slug":"arena-onedark","order":3,"shortName":"One Dark","group":"Arena","hasChrome":false,"desc":"Atom 经典柔和暗色 · 冰蓝与紫罗兰语法高亮"},"Arena · Dracula":{"slug":"arena-dracula","order":4,"shortName":"Dracula","group":"Arena","hasChrome":false,"desc":"高辨识度暗紫底色 · 青绿粉亮色点缀"},"Arena · GitHub Dark":{"slug":"arena-github","order":5,"shortName":"GitHub Dark","group":"Arena","hasChrome":false,"desc":"GitHub 官方夜色 · 高对比清晰层次"},"Arena · Monokai Pro":{"slug":"arena-monokai","order":6,"shortName":"Monokai","group":"Arena","hasChrome":false,"desc":"暖炭灰底 · 经典霓虹青黄粉语法配色"},"Arena · Nord":{"slug":"arena-nord","order":7,"shortName":"Nord","group":"Arena","hasChrome":false,"desc":"北极冰川蓝灰 · 低饱和柔和护眼暗色"},"Arena · Solarized Light（护眼浅色）":{"slug":"arena-solarlight","order":8,"shortName":"Solarized Light","group":"Arena","hasChrome":false,"desc":"经典暖羊皮纸护眼浅色 · 青蓝温和对比"},"Facet · 靛青石板（日间）":{"slug":"facet-day-indigo","order":9,"shortName":"靛青石板（日间）","group":"Facet 日间","hasChrome":false,"desc":"冷调石板灰 · 靛蓝"},"Facet · 墨石单色（日间）":{"slug":"facet-day-mono","order":10,"shortName":"墨石单色（日间）","group":"Facet 日间","hasChrome":false,"desc":"黑白灰 · 克制"},"Facet · 暖岩铜棕（日间）":{"slug":"facet-day-copper","order":11,"shortName":"暖岩铜棕（日间）","group":"Facet 日间","hasChrome":false,"desc":"暖米灰 · 铜棕"},"Facet · 苔绿精修（日间）":{"slug":"facet-day-moss","order":12,"shortName":"苔绿精修（日间）","group":"Facet 日间","hasChrome":false,"desc":"灰绿 · 沉稳"},"Facet · 茄紫（日间）":{"slug":"facet-day-aubergine","order":13,"shortName":"茄紫（日间）","group":"Facet 日间","hasChrome":true,"desc":"深紫侧栏 · 白色工作区"},"Facet · 海军蓝（日间）":{"slug":"facet-day-navy","order":14,"shortName":"海军蓝（日间）","group":"Facet 日间","hasChrome":true,"desc":"藏青侧栏 · 湛蓝"},"Facet · 樱粉（日间）":{"slug":"facet-day-sakura","order":15,"shortName":"樱粉（日间）","group":"Facet 日间","hasChrome":false,"desc":"粉调纸面 · 洋红"},"Facet · 向日葵（日间）":{"slug":"facet-day-sunflower","order":16,"shortName":"向日葵（日间）","group":"Facet 日间","hasChrome":false,"desc":"奶黄纸面 · 明黄按钮"},"Facet · 日光（日间默认）":{"slug":"facet-day-solar","order":17,"shortName":"日光（日间默认）","group":"Facet 日间","hasChrome":false,"desc":"Solarized 暖纸 · 蓝"},"Facet · 森林（日间）":{"slug":"facet-day-forest","order":18,"shortName":"森林（日间）","group":"Facet 日间","hasChrome":true,"desc":"墨绿侧栏 · 白色工作区"},"Facet · 橘子汽水（日间）":{"slug":"facet-day-tangerine","order":19,"shortName":"橘子汽水（日间）","group":"Facet 日间","hasChrome":true,"desc":"橙色侧栏 · 奶白工作区"},"Facet · 钴蓝（日间）":{"slug":"facet-day-cobalt","order":20,"shortName":"钴蓝（日间）","group":"Facet 日间","hasChrome":true,"desc":"钴蓝侧栏 · 柠檬黄点缀"},"Facet · 警示黄（日间）":{"slug":"facet-day-caution","order":21,"shortName":"警示黄（日间）","group":"Facet 日间","hasChrome":true,"desc":"炭黑侧栏 · 工业黄"},"Facet · 孔雀（日间）":{"slug":"facet-day-peacock","order":22,"shortName":"孔雀（日间）","group":"Facet 日间","hasChrome":true,"desc":"孔雀青侧栏 · 青绿"},"Facet · 玫瑰木（日间）":{"slug":"facet-day-rosewood","order":23,"shortName":"玫瑰木（日间）","group":"Facet 日间","hasChrome":true,"desc":"酒红侧栏 · 莓红"},"Facet · 靛青石板（夜间）":{"slug":"facet-night-indigo","order":24,"shortName":"靛青石板（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"深蓝黑 · 靛蓝"},"Facet · 黑金（夜间默认）":{"slug":"facet-night-gold","order":25,"shortName":"黑金（夜间默认）","group":"Facet 夜间","hasChrome":false,"desc":"暖炭黑 · 金色"},"Facet · 墨石单色（夜间）":{"slug":"facet-night-mono","order":26,"shortName":"墨石单色（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"纯黑 · 白色强调"},"Facet · 苔绿精修（夜间）":{"slug":"facet-night-moss","order":27,"shortName":"苔绿精修（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"墨绿黑 · 苔绿"},"Facet · 深海（夜间）":{"slug":"facet-night-abyss","order":28,"shortName":"深海（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"海底蓝黑 · 湖蓝"},"Facet · 霓虹（夜间）":{"slug":"facet-night-neon","order":29,"shortName":"霓虹（夜间）","group":"Facet 夜间","hasChrome":true,"desc":"紫黑底 · 青色 + 洋红侧栏"},"Facet · 德古拉（夜间）":{"slug":"facet-night-dracula","order":30,"shortName":"德古拉（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"经典 Dracula · 紫"},"Facet · 北境（夜间）":{"slug":"facet-night-nord","order":31,"shortName":"北境（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"Nord 冰川灰蓝"},"Facet · 极光（夜间）":{"slug":"facet-night-aurora","order":32,"shortName":"极光（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"青黑底 · 薄荷绿"},"Facet · 暮光（夜间）":{"slug":"facet-night-twilight","order":33,"shortName":"暮光（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"深紫夜 · 紫罗兰"},"Facet · 熔岩（夜间）":{"slug":"facet-night-lava","order":34,"shortName":"熔岩（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"焦黑底 · 熔岩橙"},"Facet · 赛博黄（夜间）":{"slug":"facet-night-cyber","order":35,"shortName":"赛博黄（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"纯黑底 · 电光黄"},"Facet · 合成波（夜间）":{"slug":"facet-night-synthwave","order":36,"shortName":"合成波（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"紫夜 · 落日橙"},"Facet · 抹茶（夜间）":{"slug":"facet-night-matcha","order":37,"shortName":"抹茶（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"苔墨底 · 抹茶绿"},"Facet · 终端（夜间）":{"slug":"facet-night-matrix","order":38,"shortName":"终端（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"纯黑底 · 荧光绿"},"Facet · 电光蓝（夜间）":{"slug":"facet-night-electric","order":39,"shortName":"电光蓝（夜间）","group":"Facet 夜间","hasChrome":false,"desc":"午夜底 · 电光蓝"}};

// AllDe theme settings v3: compact, responsive, CSP-safe controls.
OC_UI_CSS += `.thm-settings{display:flex;flex-direction:column;gap:14px;padding:2px 0 24px}
.thm-settings .thm-sec{margin:0;padding:16px;border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-l,12px);background:var(--bg2)}
.thm-sec-hd{display:flex;align-items:center;gap:10px;margin:0 0 12px}.thm-sec-t{font-size:13px;font-weight:650}.thm-sec-sub{font-size:11px;color:var(--vscode-descriptionForeground);margin-top:2px}.thm-opt-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(245px,1fr));gap:9px}
.thm-opt{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;text-align:left;gap:10px;min-width:0;padding:10px;border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-m,8px);background:var(--bg2);color:var(--vscode-foreground);cursor:pointer;transition:border-color 80ms ease-out,background-color 80ms ease-out}
.thm-opt:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.18));transform:none}.thm-opt.on{border-color:var(--vscode-button-background);box-shadow:0 0 0 1px color-mix(in srgb,var(--vscode-button-background) 28%,transparent)}
.thm-opt-main{display:flex;align-items:flex-start;gap:8px}.thm-opt-copy{flex:1;min-width:0}.thm-opt-name{font-size:12px;font-weight:600}.thm-opt-desc{font-size:11px;color:var(--vscode-descriptionForeground);margin-top:2px}.thm-opt .pill{margin-left:auto;flex:none}
.thm-icon-tree{display:flex;align-items:center;gap:12px;padding:9px 10px;border-radius:6px;background:var(--vscode-sideBar-background,var(--bg2));border:1px solid color-mix(in srgb,var(--vscode-sideBar-foreground) 9%,transparent);min-height:92px}
.thm-file-list{display:flex;flex-direction:column;gap:3px;font:11px/15px var(--vscode-font-family);color:var(--vscode-sideBar-foreground,var(--vscode-foreground));min-width:0;flex:1}.thm-file-row{display:flex;align-items:center;gap:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.thm-file-row.indent{padding-left:16px;position:relative}.thm-file-row.indent:before{content:"";position:absolute;left:6px;top:-4px;bottom:-4px;border-left:1px solid color-mix(in srgb,var(--vscode-sideBar-foreground) 20%,transparent)}.thm-file-ico{width:15px;height:15px;flex:none;display:inline-flex;align-items:center;justify-content:center}.thm-file-ico img{width:15px;height:15px;object-fit:contain}.thm-file-ico svg{width:15px;height:15px;display:block}.thm-lang{width:15px;height:15px;display:grid;place-items:center;border-radius:3px;font:700 8px/1 var(--vscode-font-family);color:#fff;flex:none}.thm-lang.ts{background:#3178c6}.thm-lang.json{background:#d6a21d;color:#202020}.thm-lang.md{background:#718096}.thm-lang.css{background:#563d7c}.thm-lang.py{background:#3776ab}.thm-generic-icon{opacity:.7;font-size:12px}.thm-tree-caption{font-size:10px;color:var(--vscode-descriptionForeground);padding-left:9px;border-left:1px solid var(--bd);min-width:62px}
.thm-product-preview{height:70px;border:1px solid var(--bd);border-radius:6px;overflow:hidden;background:var(--vscode-editor-background);display:flex;flex-direction:column}.thm-product-top{display:flex;align-items:center;gap:0;height:42px;flex:1}.thm-product-rail{width:31px;height:100%;background:var(--vscode-activityBar-background,var(--vscode-sideBar-background));display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;color:var(--vscode-activityBar-foreground,var(--vscode-foreground))}.thm-product-tools{display:flex;align-items:center;gap:9px;padding:0 10px;color:var(--vscode-foreground)}.thm-pi{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;font:13px/1 var(--vscode-font-family);color:inherit;opacity:.82}.thm-pi img{width:14px;height:14px;object-fit:contain}.thm-product-status{height:16px;background:var(--vscode-statusBar-background,var(--vscode-button-background));color:var(--vscode-statusBar-foreground,var(--vscode-button-foreground));display:flex;align-items:center;justify-content:space-between;padding:0 7px;font-size:9px}.thm-product-status span{display:flex;gap:7px;align-items:center}
.thm-color-workbench{display:grid;grid-template-columns:minmax(250px,.95fr) minmax(320px,1.05fr);gap:14px}.thm-color-controls{min-width:0}.thm-role-row{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}.thm-role{font:11px/1.2 var(--vscode-font-family);padding:7px 9px;border:1px solid var(--bd);border-radius:6px;background:var(--bg2);color:var(--vscode-foreground);cursor:pointer}.thm-role.on{border-color:var(--vscode-button-background);background:color-mix(in srgb,var(--vscode-button-background) 13%,var(--bg2))}.thm-color-picker{display:grid;grid-template-columns:minmax(0,1fr) 20px;gap:10px;align-items:stretch}.thm-sv{width:100%;height:176px;border-radius:8px;display:block;touch-action:none;cursor:crosshair;border:1px solid var(--bd);box-shadow:inset 0 0 0 1px rgba(0,0,0,.06)}.thm-hue{width:20px;height:176px;display:block;border-radius:999px;touch-action:none;cursor:ns-resize;border:1px solid var(--bd);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}.thm-hex-row{display:flex;align-items:center;gap:8px;margin:10px 0}.thm-live-chip{width:26px;height:26px;border:1px solid var(--bd);border-radius:6px;overflow:hidden;display:grid;place-items:center}.thm-live-chip svg{width:100%;height:100%}.thm-hex{width:110px;font-family:var(--vscode-editor-font-family)!important;text-transform:uppercase}.thm-hex-note{font-size:10px;color:var(--vscode-descriptionForeground)}.thm-presets{display:grid;grid-template-columns:repeat(10,minmax(18px,1fr));gap:5px;margin-top:8px}.thm-swatch{padding:0;width:100%;aspect-ratio:1/1;border:1px solid color-mix(in srgb,var(--vscode-foreground) 18%,transparent);border-radius:4px;overflow:hidden;cursor:pointer;background:transparent}.thm-swatch svg{width:100%;height:100%;display:block}.thm-swatch:hover,.thm-swatch.on{outline:2px solid var(--vscode-focusBorder);outline-offset:1px}.thm-preview-shell{min-width:0;border:1px solid var(--bd);border-radius:8px;overflow:hidden;background:var(--vscode-editor-background)}.thm-preview-top{font-size:10px;padding:8px 10px;border-bottom:1px solid var(--bd);color:var(--vscode-descriptionForeground);display:flex;justify-content:space-between}.thm-live-preview{height:238px;display:block;width:100%}.thm-work-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:12px}.thm-work-actions .grow{flex:1}.thm-color-hint{font-size:10px;color:var(--vscode-descriptionForeground);margin-top:7px}.thm-empty-icon{font-size:22px;color:var(--vscode-descriptionForeground);opacity:.7}
@media(max-width:720px){.thm-color-workbench{grid-template-columns:1fr}.thm-presets{grid-template-columns:repeat(10,minmax(16px,1fr))}.thm-settings .thm-sec{padding:12px}}
`;

var ocThemesPanel;
var ocThemeColorCache = new Map();
var ocCachedThemesUiState = null;

function ocStripJsonComments(raw) {
  let out = "", i = 0, inStr = false, esc = false;
  while (i < raw.length) {
    const ch = raw[i], nx = raw[i + 1];
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      i++;
      continue;
    }
    if (ch === '"') { inStr = true; out += ch; i++; continue; }
    if (ch === "/" && nx === "/") { while (i < raw.length && raw[i] !== "\n") i++; continue; }
    if (ch === "/" && nx === "*") { i += 2; while (i < raw.length && !(raw[i] === "*" && raw[i + 1] === "/")) i++; i += 2; continue; }
    out += ch;
    i++;
  }
  return out.replace(/,\s*([}\]])/g, "$1");
}

function ocSanitizeHexColor(val, fallback) {
  const s = String(val || "").trim();
  if (/^#[0-9a-fA-F]{3,4}$/.test(s)) {
    return "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
  }
  if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(s)) {
    return s.slice(0, 7);
  }
  return fallback;
}

function ocReadThemeJsonFile(fp, depth = 0) {
  if (depth > 5 || !fp || !oc_cmd_fs.default.existsSync(fp)) return { colors: {}, tokenColors: [] };
  try {
    const raw = oc_cmd_fs.default.readFileSync(fp, "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(ocStripJsonComments(raw)) || {};
    let baseColors = {}, baseTokens = [];
    if (typeof parsed.include === "string" && parsed.include) {
      const inc = ocReadThemeJsonFile(oc_cmd_path.default.resolve(oc_cmd_path.default.dirname(fp), parsed.include), depth + 1);
      baseColors = inc.colors;
      baseTokens = inc.tokenColors;
    }
    return {
      type: parsed.type,
      colors: { ...baseColors, ...(parsed.colors || {}) },
      tokenColors: [...baseTokens, ...(Array.isArray(parsed.tokenColors) ? parsed.tokenColors : [])]
    };
  } catch {
    return { colors: {}, tokenColors: [] };
  }
}

function ocFindTokenColor(tokenColors, patterns) {
  for (const pat of patterns) {
    for (const r of tokenColors) {
      const sc = Array.isArray(r?.scope) ? r.scope.join(",") : String(r?.scope || "");
      if (sc.includes(pat) && typeof r?.settings?.foreground === "string") return r.settings.foreground;
    }
  }
  return "";
}

function ocExtractThemePreview(extPath, relPath, uiTheme) {
  const full = oc_cmd_path.default.resolve(extPath, relPath);
  const key = full.toLowerCase();
  if (ocThemeColorCache.has(key)) return ocThemeColorCache.get(key);
  const data = ocReadThemeJsonFile(full);
  const c = data.colors || {};
  const isLight = uiTheme === "vs" || uiTheme === "hc-light" || data.type === "light";
  const editorBg = ocSanitizeHexColor(c["editor.background"], isLight ? "#ffffff" : "#1e1e1e");
  const sideBg = ocSanitizeHexColor(c["sideBar.background"] || c["activityBar.background"], isLight ? "#f3f4f6" : "#252526");
  const actBg = ocSanitizeHexColor(c["activityBar.background"], sideBg);
  const titleBg = ocSanitizeHexColor(c["titleBar.activeBackground"], sideBg);
  const statusBg = ocSanitizeHexColor(c["statusBar.background"], titleBg);
  const ink = ocSanitizeHexColor(c["editor.foreground"] || c["foreground"], isLight ? "#1f2328" : "#d4d4d4");
  const sideFg = ocSanitizeHexColor(c["sideBar.foreground"] || c["activityBar.foreground"], ink);
  const titleFg = ocSanitizeHexColor(c["titleBar.activeForeground"], sideFg);
  const muted = ocSanitizeHexColor(c["descriptionForeground"] || c["editorLineNumber.foreground"], isLight ? "#656d76" : "#8b949e");
  const accent = ocSanitizeHexColor(c["button.background"] || c["activityBarBadge.background"] || c["textLink.foreground"] || c["focusBorder"], isLight ? "#005fb8" : "#0078d4");
  const onAccent = ocSanitizeHexColor(c["button.foreground"], ocContrastFg(accent));
  const border = ocSanitizeHexColor(c["sideBar.border"] || c["panel.border"] || c["editorGroup.border"], isLight ? "#e5e7eb" : "#30363d");
  const tabBg = ocSanitizeHexColor(c["editorGroupHeader.tabsBackground"] || c["tab.inactiveBackground"], sideBg);
  const ok = ocSanitizeHexColor(c["testing.iconPassed"] || c["terminal.ansiGreen"], isLight ? "#1a7f37" : "#3fb950");
  const warn = ocSanitizeHexColor(c["editorWarning.foreground"] || c["terminal.ansiYellow"], isLight ? "#9a6700" : "#d29922");
  const tc = data.tokenColors || [];
  const kw = ocSanitizeHexColor(ocFindTokenColor(tc, ["keyword", "storage"]), isLight ? "#cf222e" : "#ff7b72");
  const fn = ocSanitizeHexColor(ocFindTokenColor(tc, ["entity.name.function", "support.function", "entity.name.type"]), isLight ? "#8250df" : "#d2a8ff");
  const str = ocSanitizeHexColor(ocFindTokenColor(tc, ["string"]), isLight ? "#0a3069" : "#a5d6ff");
  const num = ocSanitizeHexColor(ocFindTokenColor(tc, ["constant.numeric", "constant.language", "variable"]), accent);
  const prev = {
    editorBg, sideBg, actBg, sideFg, titleBg, titleFg, statusBg, tabBg, border, ink, muted, accent, onAccent, ok, warn, kw, fn, str, num,
    swatches: [sideBg, editorBg, accent, kw, str]
  };
  ocThemeColorCache.set(key, prev);
  return prev;
}


function ocThemeIconData(extRoot, themePath, themeJson, ref) {
  const key = themeJson?.iconDefinitions?.[ref];
  const p = typeof key === "string" ? key : key?.iconPath;
  if (!p) return "";
  try {
    const full = oc_cmd_path.default.resolve(extRoot, oc_cmd_path.default.dirname(themePath), p);
    const buf = oc_cmd_fs.default.readFileSync(full);
    const ext = oc_cmd_path.default.extname(full).toLowerCase();
    if (ext === ".svg") {
      let svg = buf.toString("utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "").replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, "").replace(/(?:href|xlink:href)\s*=\s*(['"])(?!#|data:)[\s\S]*?\1/gi, "");
      return "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
    }
    if (ext === ".png") return "data:image/png;base64," + buf.toString("base64");
  } catch {}
  return "";
}
function ocThemeIconPreview(extRoot, themePath, kind) {
  try {
    const full = oc_cmd_path.default.resolve(extRoot, themePath);
    const j = JSON.parse(oc_cmd_fs.default.readFileSync(full, "utf8").replace(/^\uFEFF/, ""));
    const defs = j.iconDefinitions || {};
    const aliases = {
      folder: j.folder || j.folderNames?.src || j.folderNames?.source || "_folder",
      folderOpen: j.folderExpanded || j.folderNamesExpanded?.src || j.folderNamesExpanded?.source || "_folderOpen",
      file: j.file || "_file",
      typescript: j.fileExtensions?.ts || j.fileNames?.["app.ts"] || "_typescript",
      json: j.fileNames?.["package.json"] || j.fileExtensions?.json || "_json",
      markdown: j.fileNames?.["README.md"] || j.fileExtensions?.md || "_markdown",
      css: j.fileExtensions?.css || "_css",
      python: j.fileExtensions?.py || "_python",
      readme: j.fileNames?.["README.md"] || j.fileExtensions?.md || "_markdown"
    };
    const out = {};
    for (const [name, ref] of Object.entries(aliases)) out[name] = ocThemeIconData(extRoot, themePath, j, ref);
    const product = {};
    if (kind === "product") {
      for (const [k, def] of Object.entries(defs)) {
        const key = k.toLowerCase();
        const slot = key.includes("explorer") ? "explorer" : key.includes("search") ? "search" : key.includes("source") || key.includes("git") ? "source" : key.includes("extension") ? "extensions" : key.includes("debug") || key.includes("run") ? "run" : key.includes("split") ? "split" : key.includes("bell") || key.includes("notification") ? "bell" : key.includes("manage") || key.includes("setting") ? "settings" : "";
        if (slot && !product[slot]) product[slot] = ocThemeIconData(extRoot, themePath, { iconDefinitions: defs }, k);
      }
    }
    return kind === "product" ? product : out;
  } catch { return {}; }
}
function ocCollectThemeIconPreviews(wb) {
  const file = new Map(), product = new Map();
  for (const ext of vscode10.extensions.all) {
    for (const [kind, key, target] of [["file", "iconThemes", file], ["product", "productIconThemes", product]]) {
      const items = ext.packageJSON?.contributes?.[key];
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (!item?.path) continue;
        const preview = ocThemeIconPreview(ext.extensionPath, item.path, kind);
        for (const id of [item.id, item.label, ext.id + "::" + oc_cmd_path.default.basename(item.path)]) if (id) target.set(String(id).toLowerCase(), preview);
      }
    }
  }
  const enrich = (arr, map) => (arr || []).map((x) => {
    const id = String(x.settingsId || x.id || "").toLowerCase();
    const label = String(x.label || "").toLowerCase();
    const preview = map.get(id) || map.get(String(x.id || "").toLowerCase()) || map.get(label) || {};
    return { ...x, iconPreview: preview };
  });
  return { fileIconThemes: enrich(wb?.fileIconThemes, file), productIconThemes: enrich(wb?.productIconThemes, product) };
}

  async function ocBuildThemesUiState() {  let wb = null;
  try { wb = await vscode10.commands.executeCommand("_allde.themes.state"); } catch {}
  const extThemeMap = new Map();
  for (const ext of vscode10.extensions.all) {
    const list = ext.packageJSON?.contributes?.themes;
    if (!Array.isArray(list)) continue;
    const pub = String(ext.packageJSON?.displayName || ext.packageJSON?.name || ext.id);
    for (const t of list) {
      if (!t || typeof t.path !== "string") continue;
      const preview = ocExtractThemePreview(ext.extensionPath, t.path, String(t.uiTheme || ""));
      const isBuiltin = !!ext.packageJSON?.isBuiltin || ext.extensionPath.replace(/\\/g, "/").includes("/resources/app/extensions/");
      const entry = {
        settingsId: String(t.id || t.label || "").trim(),
        label: String(t.label || t.id || "").trim(),
        pathKey: oc_cmd_path.default.basename(t.path).toLowerCase(),
        uiTheme: String(t.uiTheme || ""),
        extId: ext.id,
        extTitle: pub,
        isBuiltin,
        preview
      };
      if (entry.settingsId) extThemeMap.set(entry.settingsId, entry);
      if (entry.label && !extThemeMap.has(entry.label)) extThemeMap.set(entry.label, entry);
      extThemeMap.set(ext.id.toLowerCase() + "::" + entry.pathKey, entry);
    }
  }
  const wbCfg = vscode10.workspace.getConfiguration("workbench");
  const winCfg = vscode10.workspace.getConfiguration("window");
  const activeSettingsId = wb?.activeSettingsId || String(wbCfg.get("colorTheme") || "Dark 2026");
  const autoDetect = wb ? !!wb.autoDetect : !!winCfg.get("autoDetectColorScheme", false);
  const preferredLight = wb?.preferredLight || String(wbCfg.get("preferredLightColorTheme") || "Light 2026");
  const preferredDark = wb?.preferredDark || String(wbCfg.get("preferredDarkColorTheme") || "Dark 2026");
  const rawList = Array.isArray(wb?.colorThemes) && wb.colorThemes.length
    ? wb.colorThemes
    : [...new Set([...extThemeMap.values()])].map((x) => ({
        id: x.settingsId,
        settingsId: x.settingsId,
        label: x.label,
        description: "",
        type: x.uiTheme === "vs" ? "light" : x.uiTheme === "hc-black" ? "hcDark" : x.uiTheme === "hc-light" ? "hcLight" : "dark",
        isBuiltin: x.isBuiltin,
        extensionId: x.extId,
        extensionName: x.extTitle
      }));

  const seen = new Set();
  const themes = [];
  for (const t of rawList) {
    const sid = String(t.settingsId || t.label || t.id || "");
    if (!sid || seen.has(sid)) continue;
    seen.add(sid);
    const meta = OC_THEME_PRESETS[sid] || null;
    // Match by settingsId, label, or fallback by extensionId + last segment of t.id (which ends with theme json filename)
    let extInfo = extThemeMap.get(sid) || extThemeMap.get(t.label);
    if (!extInfo && t.id) {
      const lastPart = String(t.id).split(/[\/\s]+/).pop()?.toLowerCase() || "";
      if (t.extensionId && lastPart) extInfo = extThemeMap.get(String(t.extensionId).toLowerCase() + "::" + lastPart);
    }
    // Built-in Visual Studio Dark / Light localized settingsId fallback
    if (!extInfo && t.extensionName === "theme-defaults") {
      const idStr = String(t.id || "").toLowerCase();
      for (const [k, v] of extThemeMap.entries()) {
        if (k.startsWith("vscode.theme-defaults::") && idStr.includes(v.pathKey.replace(".json", ""))) { extInfo = v; break; }
      }
    }
    const dark = t.type === "dark" || t.type === "hcDark";
    const hc = t.type === "hcDark" || t.type === "hcLight";
    const preview = extInfo?.preview || {
      editorBg: dark ? "#18181b" : "#ffffff",
      sideBg: dark ? "#121215" : "#f4f4f6",
      actBg: dark ? "#121215" : "#f4f4f6",
      sideFg: dark ? "#e4e4e7" : "#18181b",
      titleBg: dark ? "#121215" : "#f4f4f6",
      titleFg: dark ? "#a1a1aa" : "#52525b",
      statusBg: dark ? "#121215" : "#f4f4f6",
      tabBg: dark ? "#121215" : "#f4f4f6",
      border: dark ? "#27272a" : "#e4e4e7",
      ink: dark ? "#e4e4e7" : "#18181b",
      muted: dark ? "#a1a1aa" : "#71717a",
      accent: dark ? "#3b82f6" : "#2563eb",
      onAccent: "#ffffff",
      ok: dark ? "#22c55e" : "#16a34a",
      warn: dark ? "#eab308" : "#ca8a04",
      kw: dark ? "#f472b6" : "#db2777",
      fn: dark ? "#60a5fa" : "#2563eb",
      str: dark ? "#4ade80" : "#16a34a",
      num: dark ? "#f59e0b" : "#d97706",
      swatches: [dark ? "#121215" : "#f4f4f6", dark ? "#18181b" : "#ffffff", dark ? "#3b82f6" : "#2563eb", dark ? "#f472b6" : "#db2777", "#22c55e"]
    };
    let group = "已安装扩展主题";
    let order = 500;
    if (meta) {
      group = meta.group;
      order = meta.order;
    } else if (sid === "Dark 2026" || sid === "Light 2026") {
      group = "AllDe 默认";
      order = sid === "Dark 2026" ? -2 : -1;
    } else if (hc) {
      group = "高对比度主题";
      order = 700;
    } else if (t.isBuiltin || extInfo?.isBuiltin) {
      group = "VS Code 经典内置";
      order = 600;
    }
    themes.push({
      id: t.id || sid,
      settingsId: sid,
      name: meta ? meta.shortName : String(t.label || sid),
      fullLabel: String(t.label || sid),
      desc: meta ? meta.desc : (sid === "Dark 2026" ? "AllDe 默认深色主题" : sid === "Light 2026" ? "AllDe 默认浅色主题" : String(t.description || "")),
      group,
      order,
      dark,
      hc,
      hasChrome: !!meta?.hasChrome,
      isPreset: !!meta,
      isBuiltin: !!(t.isBuiltin || extInfo?.isBuiltin),
      preview
    });
  }
  themes.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "zh-CN"));

  const iconPreviews = ocCollectThemeIconPreviews(wb);
  const customAll = wbCfg.get("colorCustomizations") || {};
  const scoped = customAll["[" + activeSettingsId + "]"] || {};
  const customAccent = String(scoped["button.background"] || customAll["button.background"] || "");

  return {
    type: "state",
    activeSettingsId,
    autoDetect,
    preferredLight,
    preferredDark,
    fileIconSettingsId: wb ? (wb.fileIconSettingsId ?? "") : (wbCfg.get("iconTheme") ?? "vs-seti"),
    productIconSettingsId: wb?.productIconSettingsId ?? wbCfg.get("productIconTheme") ?? "Default",
    fileIconThemes: iconPreviews.fileIconThemes,
    productIconThemes: iconPreviews.productIconThemes,
    customAccent,
    customThemeColors: scoped,
    hasScopedCustom: Object.keys(scoped).length > 0,
    themes
  };
}

function ocContrastFg(hex) {
  const h = String(hex || "").replace(/^#/, "");
  if (h.length < 6) return "#ffffff";
  const r = parseInt(h.slice(0, 2), 16) || 0, g = parseInt(h.slice(2, 4), 16) || 0, b = parseInt(h.slice(4, 6), 16) || 0;
  return (r * 299 + g * 587 + b * 114) > 152000 ? "#111111" : "#ffffff";
}

async function ocApplyAccentOverride(themeSettingsId, hex) {
  const cfg = vscode10.workspace.getConfiguration("workbench");
  const cur = { ...(cfg.get("colorCustomizations") || {}) };
  const key = "[" + themeSettingsId + "]";
  const accentKeys = [
    "focusBorder", "button.background", "button.foreground", "button.hoverBackground",
    "textLink.foreground", "textLink.activeForeground", "progressBar.background",
    "activityBarBadge.background", "activityBarBadge.foreground", "activityBar.activeBorder",
    "activityBarTop.activeBorder", "modernActivityBarBadge.background",
    "tab.activeBorderTop", "panelTitle.activeBorder", "inputOption.activeBorder",
    "checkbox.selectBackground", "checkbox.selectBorder",
    "agentsNewSessionButton.background", "agentsNewSessionButton.foreground", "agentsNewSessionButton.hoverBackground",
    "agentsBadge.background", "agentsBadge.foreground", "agentsUnreadBadge.background",
    "chat.inputWorkingBorderColor1"
  ];
  if (!hex) {
    if (cur[key] && typeof cur[key] === "object") {
      const next = { ...cur[key] };
      for (const k of accentKeys) delete next[k];
      if (Object.keys(next).length) cur[key] = next;
      else delete cur[key];
    }
  } else if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
    const fg = ocContrastFg(hex);
    const next = { ...(cur[key] && typeof cur[key] === "object" ? cur[key] : {}) };
    next["focusBorder"] = hex;
    next["button.background"] = hex;
    next["button.foreground"] = fg;
    next["button.hoverBackground"] = hex;
    next["textLink.foreground"] = hex;
    next["textLink.activeForeground"] = hex;
    next["progressBar.background"] = hex;
    next["activityBarBadge.background"] = hex;
    next["activityBarBadge.foreground"] = fg;
    next["activityBar.activeBorder"] = hex;
    next["activityBarTop.activeBorder"] = hex;
    next["modernActivityBarBadge.background"] = hex;
    next["tab.activeBorderTop"] = hex;
    next["panelTitle.activeBorder"] = hex;
    next["inputOption.activeBorder"] = hex;
    next["checkbox.selectBackground"] = hex;
    next["checkbox.selectBorder"] = hex;
    next["agentsNewSessionButton.background"] = hex;
    next["agentsNewSessionButton.foreground"] = fg;
    next["agentsNewSessionButton.hoverBackground"] = hex;
    next["agentsBadge.background"] = hex;
    next["agentsBadge.foreground"] = fg;
    next["agentsUnreadBadge.background"] = hex;
    next["chat.inputWorkingBorderColor1"] = hex;
    cur[key] = next;
  }
  await cfg.update("colorCustomizations", Object.keys(cur).length ? cur : void 0, vscode10.ConfigurationTarget.Global);
}

const OC_THEME_COLOR_GROUPS={
 accent:["focusBorder","button.background","button.foreground","button.hoverBackground","textLink.foreground","textLink.activeForeground","progressBar.background","activityBarBadge.background","activityBarBadge.foreground","activityBar.activeBorder","activityBarTop.activeBorder","modernActivityBarBadge.background","tab.activeBorderTop","panelTitle.activeBorder","inputOption.activeBorder","checkbox.selectBackground","checkbox.selectBorder","agentsNewSessionButton.background","agentsNewSessionButton.foreground","agentsNewSessionButton.hoverBackground","agentsBadge.background","agentsBadge.foreground","agentsUnreadBadge.background","chat.inputWorkingBorderColor1"],
 editor:["editor.background","agents.background"],
 side:["sideBar.background","activityBar.background","agentsPanel.background"],
 chrome:["titleBar.activeBackground","statusBar.background"],
 surface:["panel.background","editorWidget.background","input.background","agentsChatInput.background","agentsPanel.background"],
 foreground:["foreground","editor.foreground","sideBar.foreground","panel.foreground","input.foreground","agentsPanel.foreground","agentsChatInput.foreground"],
 border:["sideBar.border","panel.border","editorGroup.border","widget.border","input.border","agentsPanel.border","agentsCard.border","agentsBottomPanel.border"]
};
const OC_THEME_COLOR_KEYS=[...new Set(Object.values(OC_THEME_COLOR_GROUPS).flat())];
async function ocApplyThemeColorSlot(themeSettingsId,slot,hex){
 const keys=OC_THEME_COLOR_GROUPS[slot];if(!keys)throw new Error("未知颜色槽");
 const cfg=vscode10.workspace.getConfiguration("workbench"),all={...(cfg.get("colorCustomizations")||{})},scope="["+themeSettingsId+"]",next={...(all[scope]&&typeof all[scope]==="object"?all[scope]:{})};
 if(!/^#[0-9a-fA-F]{6}$/.test(hex||""))throw new Error("颜色格式应为 #RRGGBB");
 for(const k of keys)next[k]=hex.toUpperCase();
 if(slot==="accent"){const fg=ocContrastFg(hex);next["button.foreground"]=fg;next["activityBarBadge.foreground"]=fg;next["agentsNewSessionButton.foreground"]=fg;next["agentsBadge.foreground"]=fg;}
 all[scope]=next;await cfg.update("colorCustomizations",all,vscode10.ConfigurationTarget.Global);
}
async function ocResetThemeColorSlot(themeSettingsId,slot){
 const keys=OC_THEME_COLOR_GROUPS[slot];if(!keys)return;const cfg=vscode10.workspace.getConfiguration("workbench"),all={...(cfg.get("colorCustomizations")||{})},scope="["+themeSettingsId+"]",next={...(all[scope]&&typeof all[scope]==="object"?all[scope]:{})};for(const k of keys)delete next[k];if(Object.keys(next).length)all[scope]=next;else delete all[scope];await cfg.update("colorCustomizations",Object.keys(all).length?all:void 0,vscode10.ConfigurationTarget.Global);
}
async function ocResetAllThemeColors(themeSettingsId){
 const cfg=vscode10.workspace.getConfiguration("workbench"),all={...(cfg.get("colorCustomizations")||{})},scope="["+themeSettingsId+"]",next={...(all[scope]&&typeof all[scope]==="object"?all[scope]:{})};for(const k of OC_THEME_COLOR_KEYS)delete next[k];if(Object.keys(next).length)all[scope]=next;else delete all[scope];await cfg.update("colorCustomizations",Object.keys(all).length?all:void 0,vscode10.ConfigurationTarget.Global);
}

async function manageAllDeThemes(context, initialTab) {
  const safeThemePost = (p, m) => { if (!p) return Promise.resolve(false); try { return Promise.resolve(p.webview.postMessage(m)).catch(() => false); } catch { return Promise.resolve(false); } };
  if (ocThemesPanel) {
    ocThemesPanel.reveal();
    if (initialTab) void safeThemePost(ocThemesPanel, { type: "switchTab", tab: initialTab });
    return;
  }
  let initThemeState = ocCachedThemesUiState;
  if (!initThemeState) {
    try { initThemeState = await ocBuildThemesUiState(); ocCachedThemesUiState = initThemeState; } catch { initThemeState = null; }
  }
  if (ocThemesPanel) {
    ocThemesPanel.reveal();
    if (initialTab) void safeThemePost(ocThemesPanel, { type: "switchTab", tab: initialTab });
    return;
  }
  const panel = vscode10.window.createWebviewPanel("allde.themes", "主题", vscode10.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  ocThemesPanel = panel;
  panel.iconPath = new vscode10.ThemeIcon("symbol-color");

  let pushing = false;
  const post = async () => {
    if (pushing || ocThemesPanel !== panel) return;
    pushing = true;
    try {
      const st = await ocBuildThemesUiState();
      ocCachedThemesUiState = st;
      if (ocThemesPanel === panel) void safeThemePost(panel, st);
    } catch (e) {
      if (ocThemesPanel === panel) void safeThemePost(panel, { type: "error", text: String(e?.message ?? e) });
    } finally {
      pushing = false;
    }
  };

  const subs = [
    vscode10.window.onDidChangeActiveColorTheme(() => { if (panel.visible) void post(); }),
    vscode10.workspace.onDidChangeConfiguration((e) => {
      if (panel.visible && (e.affectsConfiguration("workbench.colorTheme") || e.affectsConfiguration("workbench.iconTheme") || e.affectsConfiguration("workbench.productIconTheme") || e.affectsConfiguration("workbench.colorCustomizations"))) {
        void post();
      }
    }),
    vscode10.extensions.onDidChange(() => { ocThemeColorCache.clear(); ocCachedThemesUiState = null; if (panel.visible) void post(); })
  ];
  panel.onDidDispose(() => { ocThemesPanel = void 0; for (const s of subs) s.dispose(); });
  panel.onDidChangeViewState(() => { if (panel.visible) void post(); });

  let bootThemeTabSent = !!initialTab;
  panel.webview.onDidReceiveMessage(async (msg) => {
    if (ocPanelNotice(msg)) return;
    try {
      if (msg.type === "ready" || msg.type === "refresh") {
        await post();
        if (msg.type === "ready" && initialTab && !bootThemeTabSent) void safeThemePost(panel, { type: "switchTab", tab: initialTab });
        bootThemeTabSent = true;
        return;
      }
      if (msg.type === "applyTheme") {
        const sid = String(msg.settingsId || "");
        if (!sid) return;
        try {
          await vscode10.commands.executeCommand("_allde.themes.apply", { colorTheme: sid, preview: false });
        } catch {
          await vscode10.workspace.getConfiguration("workbench").update("colorTheme", sid, vscode10.ConfigurationTarget.Global);
        }
        await post();
        void safeThemePost(panel, { type: "toast", text: "已切换主题：" + (msg.name || sid) });
        return;
      }
      if (msg.type === "setIconTheme") {
        try {
          await vscode10.commands.executeCommand("_allde.themes.apply", { fileIconTheme: msg.id ?? "" });
        } catch {
          await vscode10.workspace.getConfiguration("workbench").update("iconTheme", msg.id || null, vscode10.ConfigurationTarget.Global);
        }
        await post();
        void safeThemePost(panel, { type: "toast", text: "已切换文件图标主题" });
        return;
      }
      if (msg.type === "setProductIconTheme") {
        try {
          await vscode10.commands.executeCommand("_allde.themes.apply", { productIconTheme: String(msg.id || "Default") });
        } catch {
          await vscode10.workspace.getConfiguration("workbench").update("productIconTheme", String(msg.id || "Default"), vscode10.ConfigurationTarget.Global);
        }
        await post();
        void safeThemePost(panel, { type: "toast", text: "已切换界面图标主题" });
        return;
      }
      if (msg.type === "setAccent") {
        const st = await ocBuildThemesUiState();
        await ocApplyAccentOverride(st.activeSettingsId, String(msg.hex || "").trim());
        await post();
        void safeThemePost(panel, { type: "toast", text: msg.hex ? "已应用自定义强调色 " + msg.hex : "已恢复主题默认强调色" });
        return;
      }
      if (msg.type === "setColorSlot") {
        const st = await ocBuildThemesUiState();
        await ocApplyThemeColorSlot(st.activeSettingsId, String(msg.slot || ""), String(msg.hex || "").trim());
        await post();
        return;
      }
      if (msg.type === "resetColorSlot" || msg.type === "resetAllThemeColors") {
        const st = await ocBuildThemesUiState();
        if (msg.type === "resetAllThemeColors") await ocResetAllThemeColors(st.activeSettingsId);
        else await ocResetThemeColorSlot(st.activeSettingsId, String(msg.slot || ""));
        await post();
        void safeThemePost(panel, { type: "toast", text: msg.type === "resetAllThemeColors" ? "已恢复当前主题全部默认色" : "已恢复此颜色槽默认值" });
        return;
      }
      if (msg.type === "market") return vscode10.commands.executeCommand("allde.openMarket", "theme");
      if (msg.type === "openSettingsJson") return vscode10.commands.executeCommand("workbench.action.openSettingsJson");
    } catch (e) {
      void safeThemePost(panel, { type: "toast", text: "操作失败：" + String(e?.message ?? e) });
    }
  });

  const uiJs = `let S={themes:[]},TAB="themes",MODE="all";
function normalizeTab(t){if(t==="icons"||t==="tree"||t==="custom"||t==="themes")return t;if(t==="settings")return "tree";return "themes";}
const ACCENTS=[["#2563EB","皇家蓝"],["#3B82F6","亮钴蓝"],["#6366F1","靛紫"],["#8B5CF6","紫罗兰"],["#EC4899","樱花粉"],["#EF4444","珊瑚红"],["#F59E0B","琥珀金"],["#10B981","翡翠绿"],["#06B6D4","极光青"],["#64748B","石板灰"]];
const GROUPS=["AllDe 默认","Arena","Facet 日间","Facet 夜间","VS Code 经典内置","已安装扩展主题","高对比度主题"];
const GLABEL={"AllDe 默认":"AllDe 默认主题","Arena":"Arena 经典精选（8 款）","Facet 日间":"Facet 日间主题（15 款 · 含彩色侧栏）","Facet 夜间":"Facet 夜间主题（16 款）","VS Code 经典内置":"内置经典主题","已安装扩展主题":"已安装扩展主题","高对比度主题":"高对比度主题"};

// 用纯 SVG 属性绘制每款主题的真实配色缩略图（完全不受 Webview CSP style-src 拦截！）
function themePreviewSvg(p){
  const sw=(p.swatches||[p.sideBg,p.editorBg,p.accent,p.kw,p.str]).slice(0,5);
  const chips=sw.map((c,i)=>'<rect x="'+(70+i*14)+'" y="71" width="10" height="10" rx="2.5" fill="'+esc(c)+'" stroke="rgba(128,128,128,0.35)" stroke-width="0.7"/>').join("");
  return '<svg class="thm-svg" viewBox="0 0 220 92" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'+
    // 背景底板（编辑器色）
    '<rect width="220" height="92" fill="'+esc(p.editorBg)+'"/>'+
    // 顶部标题栏
    '<rect x="0" y="0" width="220" height="15" fill="'+esc(p.titleBg)+'"/>'+
    '<circle cx="9" cy="7.5" r="2.5" fill="#ff5f57"/>'+
    '<circle cx="17" cy="7.5" r="2.5" fill="#febc2e"/>'+
    '<circle cx="25" cy="7.5" r="2.5" fill="#28c840"/>'+
    '<rect x="84" y="5.5" width="52" height="4" rx="2" fill="'+esc(p.titleFg||p.sideFg)+'" fill-opacity="0.35"/>'+
    // 左侧活动栏 + 侧边栏（彩色侧栏主题会在这里呈现鲜明色彩）
    '<rect x="0" y="15" width="60" height="69" fill="'+esc(p.sideBg)+'"/>'+
    '<rect x="0" y="15" width="13" height="69" fill="'+esc(p.actBg||p.sideBg)+'" fill-opacity="0.92"/>'+
    '<rect x="0" y="21" width="2.2" height="10" fill="'+esc(p.accent)+'"/>'+
    '<circle cx="6.5" cy="26" r="2.6" fill="'+esc(p.accent)+'"/>'+
    '<circle cx="6.5" cy="37" r="2.3" fill="'+esc(p.sideFg)+'" fill-opacity="0.45"/>'+
    '<circle cx="6.5" cy="48" r="2.3" fill="'+esc(p.sideFg)+'" fill-opacity="0.35"/>'+
    // 侧边栏文件树条目与选中高亮条
    '<rect x="17" y="21" width="24" height="3.5" rx="1.7" fill="'+esc(p.sideFg)+'" fill-opacity="0.78"/>'+
    '<rect x="15" y="29" width="41" height="8" rx="2.5" fill="'+esc(p.accent)+'" fill-opacity="0.24"/>'+
    '<rect x="18" y="31.5" width="31" height="3.2" rx="1.6" fill="'+esc(p.sideFg)+'" fill-opacity="0.92"/>'+
    '<rect x="18" y="42" width="34" height="3.2" rx="1.6" fill="'+esc(p.sideFg)+'" fill-opacity="0.55"/>'+
    '<rect x="18" y="50" width="26" height="3.2" rx="1.6" fill="'+esc(p.sideFg)+'" fill-opacity="0.48"/>'+
    '<rect x="18" y="58" width="30" height="3.2" rx="1.6" fill="'+esc(p.sideFg)+'" fill-opacity="0.4"/>'+
    // 编辑区标签栏
    '<rect x="60" y="15" width="160" height="12" fill="'+esc(p.tabBg||p.sideBg)+'"/>'+
    '<rect x="60" y="15" width="54" height="12" fill="'+esc(p.editorBg)+'"/>'+
    '<rect x="60" y="15" width="54" height="2" fill="'+esc(p.accent)+'"/>'+
    '<rect x="67" y="19.5" width="36" height="3.5" rx="1.7" fill="'+esc(p.ink)+'" fill-opacity="0.85"/>'+
    '<rect x="122" y="19.5" width="32" height="3.5" rx="1.7" fill="'+esc(p.muted)+'" fill-opacity="0.55"/>'+
    // 分割线
    '<line x1="60" y1="15" x2="60" y2="84" stroke="'+esc(p.border)+'" stroke-width="1"/>'+
    '<line x1="0" y1="15" x2="220" y2="15" stroke="'+esc(p.border)+'" stroke-width="0.8"/>'+
    // 编辑区真实语法高亮代码行
    '<rect x="68" y="33" width="6" height="3.5" rx="1.5" fill="'+esc(p.muted)+'" fill-opacity="0.4"/>'+
    '<rect x="79" y="33" width="26" height="4" rx="2" fill="'+esc(p.kw)+'"/>'+
    '<rect x="109" y="33" width="42" height="4" rx="2" fill="'+esc(p.fn)+'"/>'+
    '<rect x="155" y="33" width="22" height="4" rx="2" fill="'+esc(p.ink)+'" fill-opacity="0.7"/>'+
    '<rect x="68" y="42" width="6" height="3.5" rx="1.5" fill="'+esc(p.muted)+'" fill-opacity="0.4"/>'+
    '<rect x="86" y="42" width="20" height="4" rx="2" fill="'+esc(p.ink)+'" fill-opacity="0.65"/>'+
    '<rect x="110" y="42" width="64" height="4" rx="2" fill="'+esc(p.str)+'"/>'+
    '<rect x="68" y="51" width="6" height="3.5" rx="1.5" fill="'+esc(p.muted)+'" fill-opacity="0.4"/>'+
    '<rect x="86" y="51" width="34" height="4" rx="2" fill="'+esc(p.fn)+'"/>'+
    '<rect x="124" y="51" width="28" height="4" rx="2" fill="'+esc(p.num||p.accent)+'"/>'+
    '<rect x="156" y="51" width="32" height="4" rx="2" fill="'+esc(p.ok)+'"/>'+
    '<rect x="68" y="60" width="6" height="3.5" rx="1.5" fill="'+esc(p.muted)+'" fill-opacity="0.4"/>'+
    '<rect x="79" y="60" width="18" height="4" rx="2" fill="'+esc(p.kw)+'"/>'+
    '<rect x="101" y="60" width="46" height="4" rx="2" fill="'+esc(p.ink)+'" fill-opacity="0.55"/>'+
    // 色板小方块 + 强调色主按钮
    chips+
    '<rect x="180" y="69" width="32" height="13" rx="3.5" fill="'+esc(p.accent)+'"/>'+
    '<rect x="188" y="74" width="16" height="3" rx="1.5" fill="'+esc(p.onAccent||"#ffffff")+'"/>'+
    // 底部状态栏
    '<rect x="0" y="84" width="220" height="8" fill="'+esc(p.statusBg||p.sideBg)+'"/>'+
    '<rect x="6" y="86.5" width="24" height="3" rx="1.5" fill="'+esc(p.accent)+'"/>'+
  '</svg>';
}

function cardHtml(t){
  const p=t.preview||{},on=t.settingsId===S.activeSettingsId;
  return '<div class="thm-card'+(on?' on':'')+'" role="button" tabindex="0" data-sid="'+esc(t.settingsId)+'" data-name="'+esc(t.name)+'" aria-pressed="'+on+'">'+
    '<div class="thm-svg-wrap">'+themePreviewSvg(p)+'</div>'+
    '<div class="thm-meta"><span class="thm-name" title="'+esc(t.fullLabel)+'">'+esc(t.name)+'</span>'+(t.hasChrome?'<span class="thm-badge chrome" title="独立彩色侧边栏与标题栏">彩色侧栏</span>':'')+'<span class="thm-badge">'+(t.dark?'深色':'浅色')+'</span></div>'+
    (t.desc?'<div class="thm-desc" title="'+esc(t.desc)+'">'+esc(t.desc)+'</div>':'')+
    '<span class="thm-ck">✓</span>'+
  '</div>';
}


const COLOR_ROLES=[
  {id:"accent",label:"强调与按钮色",short:"Accent",keys:["button.background","textLink.foreground"]},
  {id:"editor",label:"编辑区背景",short:"Editor Bg",keys:["editor.background"]},
  {id:"side",label:"侧边栏与活动栏",short:"SideBar / ActivityBar",keys:["sideBar.background","activityBar.background"]},
  {id:"chrome",label:"顶栏与底栏",short:"TitleBar / StatusBar",keys:["titleBar.activeBackground","statusBar.background"]},
  {id:"surface",label:"面板与输入表面",short:"Panel / Input",keys:["panel.background","input.background","editorWidget.background"]},
  {id:"foreground",label:"主文字前景",short:"Foreground",keys:["foreground","editor.foreground","sideBar.foreground"]},
  {id:"border",label:"边框与分割线",short:"Border",keys:["panel.border","sideBar.border","editorGroup.border"]}
];
const COLOR_PRESETS=["#2563EB","#3B82F6","#0EA5E9","#06B6D4","#14B8A6","#10B981","#22C55E","#84CC16","#A3E635","#EAB308","#F59E0B","#F97316","#EF4444","#F43F5E","#EC4899","#D946EF","#A855F7","#8B5CF6","#6366F1","#4F46E5","#0F172A","#1E293B","#334155","#475569","#64748B","#94A3B8","#CBD5E1","#E2E8F0","#F1F5F9","#FFFFFF","#111827","#27272A","#3F3F46","#52525B","#71717A","#A1A1AA","#D4D4D8","#F4F4F5"];
let ACTIVE_SLOT="accent",PICK_HUE=220,PICK_SV=null,PICK_HEX="#3B82F6",PICK_TIMER=0;
function slotValue(role){const o=S.customThemeColors||{};for(const k of role.keys){const v=o[k];if(/^#[0-9a-f]{6}$/i.test(String(v||"")))return String(v).toUpperCase();}const p=(S.themes||[]).find(t=>t.settingsId===S.activeSettingsId)?.preview||{};return ({accent:p.accent||"#3B82F6",editor:p.editorBg||"#202124",side:p.sideBg||"#252526",chrome:p.titleBg||p.sideBg||"#252526",surface:p.sideBg||"#252526",foreground:p.ink||"#E5E7EB",border:p.border||"#454545"})[role.id];}
function safeSvgImg(src,alt){return src?'<img src="'+esc(src)+'" alt="" aria-hidden="true">':'';}
function fileGlyph(kind){const paths={folder:'<path d="M1.5 4.5h5l1.7 1.7h6.3v6.7H1.5z"/><path d="M1.5 4.5V3h4l1.5 1.5"/>',file:'<path d="M4 1.5h5l3 3v10H4z"/><path d="M9 1.5v3h3"/>',tree:'<path d="M2 3v10M2 5h4M2 10h4"/>'};return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round">'+(paths[kind]||paths.file)+'</svg>';}
function fileIco(preview,key,kind,cls){const src=preview?.[key]||(!key.startsWith("folder")?preview?.file:"");if(src)return '<span class="thm-file-ico">'+safeSvgImg(src,"")+'</span>';if(kind==="none")return '<span class="thm-file-ico"></span>';if(cls)return '<span class="thm-lang '+cls+'">'+({ts:"TS",json:"{}",md:"M",css:"#",py:"Py"}[cls]||"•")+'</span>';return '<span class="thm-file-ico">'+fileGlyph(key.startsWith("folder")?"folder":"file")+'</span>';}
function fileTreePreview(x){const id=String(x.id||x.settingsId||"").toLowerCase(),label=String(x.label||"").toLowerCase(),none=!x.id||id==="none";const p=x.iconPreview||{};const seti=/seti/.test(id+label),modern=/modern/.test(id+label);const typed=(k,c)=>fileIco(p,k,none?"none":seti&&!p[k]?"fallback":modern&&!p[k]?"fallback":null,c);return '<div class="thm-icon-tree"><div class="thm-file-list">'+
 '<div class="thm-file-row">'+(none?'<span class="thm-file-ico"></span>':fileIco(p,"folderOpen","folder"))+ '<span>src</span></div>'+
 '<div class="thm-file-row indent">'+(none?'<span class="thm-file-ico"></span>':fileIco(p,"typescript","file",seti&&!p.typescript?"ts":null))+ '<span>app.ts</span></div>'+
 '<div class="thm-file-row">'+(none?'<span class="thm-file-ico">'+fileGlyph("folder")+'</span>':fileIco(p,"folder","folder"))+ '<span>root files</span></div>'+
 '<div class="thm-file-row indent">'+(none?'<span class="thm-file-ico"></span>':fileIco(p,"json","file",seti&&!p.json?"json":null))+ '<span>package.json</span></div>'+
 '<div class="thm-file-row indent">'+(none?'<span class="thm-file-ico"></span>':fileIco(p,"markdown","file",seti&&!p.markdown?"md":null))+ '<span>README.md</span></div>'+
 '<div class="thm-file-row indent">'+(none?'<span class="thm-file-ico"></span>':fileIco(p,"css","file",seti&&!p.css?"css":null))+ '<span>styles.css</span></div>'+
 '<div class="thm-file-row indent">'+(none?'<span class="thm-file-ico"></span>':fileIco(p,"python","file",seti&&!p.python?"py":null))+ '<span>main.py</span></div></div><span class="thm-tree-caption">'+(none?"纯净树形":"文件图标预览")+'</span></div>';}
const PRODUCT_GLYPHS={explorer:'<path d="M2 2.5h5l1.4 1.4H14v9.6H2z"/>',search:'<circle cx="6.8" cy="6.8" r="4.2"/><path d="m10 10 3.5 3.5"/>',source:'<circle cx="4" cy="3" r="1.4"/><circle cx="11.5" cy="5" r="1.4"/><circle cx="4" cy="12.5" r="1.4"/><path d="M4 4.5v6.5M5.3 3.5c3.5 0 5 0 5 1.5"/>',extensions:'<path d="M2 3h4v4H2zM10 3h4v4h-4zM2 10h4v4H2zM10 10h4v4h-4z"/>',run:'<path d="m4 2 9 6-9 6z"/>',split:'<rect x="2" y="2.5" width="12" height="11" rx="1"/><path d="M8 2.5v11"/>',settings:'<circle cx="8" cy="8" r="2.4"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4"/>',bell:'<path d="M3 11.5h10l-1.2-1.7V6.5a3.8 3.8 0 0 0-7.6 0v3.3zM6.5 13.5a1.6 1.6 0 0 0 3 0"/>',check:'<path d="m2.5 8.2 3.4 3.3 7.6-7.3"/>'};
function productIcon(preview,key){if(preview?.[key])return '<span class="thm-pi">'+safeSvgImg(preview[key],"")+'</span>';return '<span class="thm-pi"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">'+(PRODUCT_GLYPHS[key]||PRODUCT_GLYPHS.check)+'</svg></span>';}
function productPreview(x){const p=x.iconPreview||{};return '<div class="thm-product-preview"><div class="thm-product-top"><div class="thm-product-rail">'+productIcon(p,"explorer")+productIcon(p,"search")+productIcon(p,"source")+productIcon(p,"extensions")+'</div><div class="thm-product-tools">'+productIcon(p,"run")+productIcon(p,"split")+productIcon(p,"settings")+'</div><span class="grow"></span>'+productIcon(p,"bell")+'</div><div class="thm-product-status"><span>⎇ main&nbsp;&nbsp;✓ 0</span><span>Ln 12, Col 4&nbsp;&nbsp;'+productIcon(p,"check")+'</span></div></div>';}
function themeById(id){return (S.themes||[]).find(t=>t.settingsId===id);}
function renderFileIcons(){
  const fi=S.fileIconThemes||[];
  $("#fileIconGrid").innerHTML=fi.map(x=>{const on=(x.settingsId||"")===(S.fileIconSettingsId||"");return '<button type="button" class="thm-opt'+(on?' on':'')+'" data-ficon="'+esc(x.id)+'"><div class="thm-opt-main"><div class="thm-opt-copy"><div class="thm-opt-name">'+esc(x.label)+'</div>'+(x.description?'<div class="thm-opt-desc">'+esc(x.description)+'</div>':'')+'</div>'+(on?'<span class="pill">当前</span>':'')+'</div>'+fileTreePreview(x)+'</button>';}).join("");
}
function renderProductIcons(){
  const pi=S.productIconThemes||[];
  $("#prodIconGrid").innerHTML=pi.map(x=>{const on=(x.settingsId||"Default")===(S.productIconSettingsId||"Default");return '<button type="button" class="thm-opt'+(on?' on':'')+'" data-picon="'+esc(x.id)+'"><div class="thm-opt-main"><div class="thm-opt-copy"><div class="thm-opt-name">'+esc(x.label)+'</div>'+(x.description?'<div class="thm-opt-desc">'+esc(x.description)+'</div>':'')+'</div>'+(on?'<span class="pill">当前</span>':'')+'</div>'+productPreview(x)+'</button>';}).join("");
}
function renderCustom(){
  const roles=COLOR_ROLES;
  $("#colorRoles").innerHTML=roles.map(r=>'<button class="thm-role'+(ACTIVE_SLOT===r.id?' on':'')+'" data-role="'+r.id+'">'+r.label+'</button>').join("");
  const role=roles.find(r=>r.id===ACTIVE_SLOT)||roles[0],cur=(slotValue(role)||"#3B82F6").toUpperCase();
  PICK_HEX=cur;
  $("#colorRoleLabel").textContent=role.label;
  $("#colorKeyLabel").textContent=role.short;
  $("#colorHex").value=cur;
  const chip=$(".thm-live-chip rect");if(chip)chip.setAttribute("fill",cur);
  drawColorCanvases(cur);
  $("#colorPresets").innerHTML=COLOR_PRESETS.map(h=>'<button type="button" class="thm-swatch'+(h===cur?' on':'')+'" data-color="'+h+'" title="'+h+'"><svg viewBox="0 0 24 24"><rect width="24" height="24" fill="'+h+'"/></svg></button>').join("");
  const themeCurrent=themeById(S.activeSettingsId),p=Object.assign({},themeCurrent?.preview||{}),co=S.customThemeColors||{};
  const apply=(to,keys)=>{const k=keys.find(q=>co[q]);if(k)p[to]=co[k];};
  apply("accent",["button.background"]);apply("editorBg",["editor.background"]);apply("sideBg",["sideBar.background"]);apply("actBg",["activityBar.background","sideBar.background"]);apply("titleBg",["titleBar.activeBackground"]);apply("statusBg",["statusBar.background"]);apply("ink",["editor.foreground","foreground"]);apply("sideFg",["sideBar.foreground","foreground"]);apply("border",["panel.border","sideBar.border","editorGroup.border"]);
  $("#colorMock").innerHTML=themePreviewSvg(p);
  $("#previewThemeName").textContent=themeCurrent?.name||S.activeSettingsId||"";
  const has=Object.keys(co).some(k=>typeof co[k]==="string"&&/^#[0-9a-f]{6}$/i.test(co[k]));
  $("#resetColors").disabled=!has;
  $("#resetSlot").disabled=!COLOR_ROLES.some(r=>r.id===ACTIVE_SLOT&&r.keys.some(k=>co[k]));
}
function syncCanvasDpr(canvas,fbW,fbH){const dpr=Math.max(1,Math.min(3,window.devicePixelRatio||1)),r=canvas.getBoundingClientRect(),w=Math.max(12,Math.round(r.width||canvas.clientWidth||fbW)),h=Math.max(48,Math.round(r.height||canvas.clientHeight||fbH)),bw=Math.round(w*dpr),bh=Math.round(h*dpr);if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}const ctx=canvas.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);return {ctx,w,h};}
function drawPickerLoupe(ctx,cx,cy,r,fillCss){ctx.save();ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.shadowColor="rgba(0,0,0,0.42)";ctx.shadowBlur=5;ctx.shadowOffsetY=1.5;ctx.fillStyle=fillCss;ctx.fill();ctx.lineWidth=2.35;ctx.strokeStyle="#ffffff";ctx.stroke();ctx.restore();ctx.beginPath();ctx.arc(cx,cy,r+1.35,0,Math.PI*2);ctx.lineWidth=0.9;ctx.strokeStyle="rgba(0,0,0,0.26)";ctx.stroke();ctx.beginPath();ctx.arc(cx,cy,Math.max(1,r-1.35),0,Math.PI*2);ctx.lineWidth=0.75;ctx.strokeStyle="rgba(0,0,0,0.16)";ctx.stroke();}
function drawColorCanvases(hex,keepState){
  const sv=$("#svCanvas"),hc=$("#hueCanvas");if(!sv||!hc)return;
  let c=hexToHsv(hex);
  if(!c)c={h:PICK_HUE,s:0.75,v:0.85};
  if(keepState&&PICK_SV){c.h=PICK_HUE;c.s=PICK_SV.s;c.v=PICK_SV.v;}
  else{if(c.s>0.004&&c.v>0.004)PICK_HUE=c.h;else c.h=PICK_HUE;PICK_SV={s:c.s,v:c.v};}
  const {ctx:hctx,w:hw,h:hh}=syncCanvasDpr(hc,20,176);
  const grad=hctx.createLinearGradient(0,0,0,hh);
  for(let i=0;i<=6;i++)grad.addColorStop(i/6,'hsl('+Math.round(i*60)+' 100% 50%)');
  hctx.fillStyle=grad;hctx.fillRect(0,0,hw,hh);
  const hr=Math.max(5.5,Math.min(7,hw*0.34)),hy=Math.max(hr+2,Math.min(hh-hr-2,(PICK_HUE/360)*hh));
  drawPickerLoupe(hctx,hw/2,hy,hr,'hsl('+Math.round(PICK_HUE)+' 100% 50%)');
  const {ctx,w,h}=syncCanvasDpr(sv,360,176);
  ctx.fillStyle='hsl('+Math.round(PICK_HUE)+' 100% 50%)';ctx.fillRect(0,0,w,h);
  const white=ctx.createLinearGradient(0,0,w,0);white.addColorStop(0,'rgba(255,255,255,1)');white.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=white;ctx.fillRect(0,0,w,h);
  const black=ctx.createLinearGradient(0,0,0,h);black.addColorStop(0,'rgba(0,0,0,0)');black.addColorStop(1,'rgba(0,0,0,1)');ctx.fillStyle=black;ctx.fillRect(0,0,w,h);
  const sr=7.5,pad=sr+2,cx=Math.max(pad,Math.min(w-pad,c.s*w)),cy=Math.max(pad,Math.min(h-pad,(1-c.v)*h));
  drawPickerLoupe(ctx,cx,cy,sr,hsvToHex(PICK_HUE,c.s,c.v));
}
function hexToHsv(hex){const h=String(hex||"").replace("#","");if(!/^[0-9a-f]{6}$/i.test(h))return null;let r=parseInt(h.slice(0,2),16)/255,g=parseInt(h.slice(2,4),16)/255,b=parseInt(h.slice(4,6),16)/255;const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;let H=0;if(d){if(max===r)H=60*(((g-b)/d)%6);else if(max===g)H=60*((b-r)/d+2);else H=60*((r-g)/d+4);}return {h:(H+360)%360,s:max?d/max:0,v:max};}
function hsvToHex(h,s,v){const c=v*s,x=c*(1-Math.abs((h/60)%2-1)),m=v-c;let r=0,g=0,b=0;if(h<60){r=c;g=x}else if(h<120){r=x;g=c}else if(h<180){g=c;b=x}else if(h<240){g=x;b=c}else if(h<300){r=x;b=c}else{r=c;b=x}return '#'+[r,g,b].map(n=>Math.round((n+m)*255).toString(16).padStart(2,'0')).join('').toUpperCase();}
function sendColor(hex,fromDrag){
  if(!/^#[0-9a-f]{6}$/i.test(hex))return;
  PICK_HEX=hex.toUpperCase();
  const role=COLOR_ROLES.find(r=>r.id===ACTIVE_SLOT);if(!role)return;
  S.customThemeColors=S.customThemeColors||{};
  role.keys.forEach(k=>S.customThemeColors[k]=PICK_HEX);
  if(fromDrag){
    $("#colorHex").value=PICK_HEX;
    const chip=$(".thm-live-chip rect");if(chip)chip.setAttribute("fill",PICK_HEX);
    drawColorCanvases(PICK_HEX,true);
    document.querySelectorAll("#colorPresets .thm-swatch").forEach(b=>b.classList.toggle("on",b.dataset.color===PICK_HEX));
    const themeCurrent=themeById(S.activeSettingsId),p=Object.assign({},themeCurrent?.preview||{}),co=S.customThemeColors||{};
    const apply=(to,keys)=>{const k=keys.find(q=>co[q]);if(k)p[to]=co[k];};
    apply("accent",["button.background"]);apply("editorBg",["editor.background"]);apply("sideBg",["sideBar.background"]);apply("actBg",["activityBar.background","sideBar.background"]);apply("titleBg",["titleBar.activeBackground"]);apply("statusBg",["statusBar.background"]);apply("ink",["editor.foreground","foreground"]);apply("sideFg",["sideBar.foreground","foreground"]);apply("border",["panel.border","sideBar.border","editorGroup.border"]);
    $("#colorMock").innerHTML=themePreviewSvg(p);
    $("#resetColors").disabled=false;$("#resetSlot").disabled=false;
  } else renderCustom();
  clearTimeout(PICK_TIMER);PICK_TIMER=setTimeout(()=>vs.postMessage({type:"setColorSlot",slot:ACTIVE_SLOT,hex:PICK_HEX}),120);
}
function canvasPoint(e,canvas){const r=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};}
function bindPaletteCanvas(canvas,kind){let down=false;const apply=e=>{const q=canvasPoint(e,canvas),cur=PICK_SV||hexToHsv(PICK_HEX)||{s:.7,v:.8};if(kind==="hue"){PICK_HUE=Math.min(359.99,Math.max(0,q.y*360));PICK_SV={s:cur.s,v:cur.v};}else{PICK_SV={s:q.x,v:1-q.y};}PICK_HEX=hsvToHex(PICK_HUE,PICK_SV.s,PICK_SV.v);sendColor(PICK_HEX,true);};canvas.addEventListener("pointerdown",e=>{down=true;canvas.setPointerCapture(e.pointerId);apply(e)});canvas.addEventListener("pointermove",e=>{if(down)apply(e)});canvas.addEventListener("pointerup",()=>{down=false;});canvas.addEventListener("pointercancel",()=>{down=false;});}

function render(){
  TAB=normalizeTab(TAB);
  const q=($("#q")?.value||"").trim().toLowerCase();
  const all=S.themes||[];
  const isThemes=TAB==="themes";
  document.querySelectorAll("#tabs .tab").forEach(b=>b.classList.toggle("on",b.dataset.t===TAB));
  document.querySelectorAll("#modeSeg .seg").forEach(b=>b.classList.toggle("on",b.dataset.m===MODE));
  $("#filterBar").classList.toggle("hidden",!isThemes);
  $("#thmSearchWrap")?.classList.toggle("hidden",!isThemes);
  $("#themesPane").classList.toggle("hidden",!isThemes);
  $("#iconsPane").classList.toggle("hidden",TAB!=="icons");
  $("#treePane").classList.toggle("hidden",TAB!=="tree");
  $("#customPane").classList.toggle("hidden",TAB!=="custom");

  const cur=all.find(t=>t.settingsId===S.activeSettingsId);
  $("#curLabel").textContent=cur?("当前："+cur.name):"";

  if(isThemes){
    const filtered=all.filter(t=>{
      if(MODE==="light"&&t.dark)return false;
      if(MODE==="dark"&&!t.dark)return false;
      if(MODE==="chrome"&&!t.hasChrome)return false;
      if(q&&!t.name.toLowerCase().includes(q)&&!t.fullLabel.toLowerCase().includes(q)&&!String(t.desc||"").toLowerCase().includes(q)&&!t.group.toLowerCase().includes(q))return false;
      return true;
    });
    $("#cnt").textContent=filtered.length+" / "+all.length+" 款";
    const byGrp={};
    filtered.forEach(t=>(byGrp[t.group]=byGrp[t.group]||[]).push(t));
    const gKeys=GROUPS.filter(g=>byGrp[g]&&byGrp[g].length);
    $("#gridWrap").innerHTML=gKeys.length?gKeys.map(g=>'<div class="thm-grp"><span>'+esc(GLABEL[g]||g)+'</span><span class="pill">'+byGrp[g].length+'</span></div><div class="thm-grid">'+byGrp[g].map(cardHtml).join("")+'</div>').join(""):'<div class="empty">没有匹配的主题配色，试试切换筛选或清空搜索词。</div>';
  } else if(TAB==="icons"){
    renderProductIcons();
  } else if(TAB==="tree"){
    renderFileIcons();
  } else if(TAB==="custom"){
    renderCustom();
    requestAnimationFrame(()=>{if(TAB==="custom")drawColorCanvases(PICK_HEX,true);});
  }
}

document.addEventListener("click",e=>{
  const card=e.target.closest(".thm-card");
  if(card){vs.postMessage({type:"applyTheme",settingsId:card.dataset.sid,name:card.dataset.name});return;}
  const tb=e.target.closest("#tabs .tab");
  if(tb){TAB=normalizeTab(tb.dataset.t);render();return;}
  const mb=e.target.closest("#modeSeg .seg");
  if(mb){MODE=mb.dataset.m;render();return;}
  const fi=e.target.closest("[data-ficon]");
  if(fi){vs.postMessage({type:"setIconTheme",id:fi.dataset.ficon});return;}
  const pi=e.target.closest("[data-picon]");
  if(pi){vs.postMessage({type:"setProductIconTheme",id:pi.dataset.picon});return;}
  const role=e.target.closest("[data-role]");
  if(role){ACTIVE_SLOT=role.dataset.role;renderCustom();return;}
  const sw=e.target.closest("[data-color]");
  if(sw){sendColor(sw.dataset.color);return;}
  if(e.target.closest("#btnMarket")){vs.postMessage({type:"market"});return;}
  if(e.target.closest("#resetColors")){vs.postMessage({type:"resetAllThemeColors"});return;}
  if(e.target.closest("#resetSlot")){vs.postMessage({type:"resetColorSlot",slot:ACTIVE_SLOT});return;}
  if(e.target.closest("#openJson")){vs.postMessage({type:"openSettingsJson"});return;}
  if(e.target.closest("#rf")){vs.postMessage({type:"refresh"});return;}
});
document.addEventListener("keydown",e=>{
  const card=e.target.closest&&e.target.closest(".thm-card");
  if(card&&(e.key==="Enter"||e.key===" ")){e.preventDefault();card.click();}
});
$("#colorHex").addEventListener("change",e=>{const h=e.target.value.trim();if(/^#[0-9a-f]{6}$/i.test(h)){PICK_SV=null;sendColor(h);}else e.target.value=PICK_HEX;});
bindPaletteCanvas($("#svCanvas"),"sv");bindPaletteCanvas($("#hueCanvas"),"hue");
if(typeof ResizeObserver==="function"){const ro=new ResizeObserver(()=>{if(TAB==="custom")drawColorCanvases(PICK_HEX,true);});if($("#svCanvas"))ro.observe($("#svCanvas"));}
window.addEventListener("resize",()=>{if(TAB==="custom")drawColorCanvases(PICK_HEX,true);});
$("#q").addEventListener("input",render);
window.addEventListener("message",e=>{
  const d=e.data;
  if(d.type==="state"){S=d;render();}
  if(d.type==="switchTab"&&d.tab){TAB=normalizeTab(d.tab);render();}
  if(d.type==="toast")toast(d.text);
  if(d.type==="error")toast(d.text);
});
vs.postMessage({type:"ready"});`;

  panel.webview.html = ocWinHtml("主题", `<header class="oc-topbar"><span class="oc-brand">${OC_ICONS.palette}<span>主题</span></span><span class="oc-vsep"></span><div class="tabs thm-tabs" id="tabs" role="tablist"><button class="tab on" data-t="themes">主题</button><button class="tab" data-t="icons">图标</button><button class="tab" data-t="tree">界面树</button><button class="tab" data-t="custom">自定义</button></div><span id="curLabel" class="pill"></span><div class="oc-top-acts"><label class="search" id="thmSearchWrap">${OC_ICONS.search}<input id="q" type="text" placeholder="搜索主题名称、色系或特点（如 Nord、护眼、樱粉）"></label><button id="btnMarket" class="ghost sm">${OC_ICONS.market}<span>获取更多主题</span></button><button id="rf" class="ghost sm icon" title="刷新">${OC_ICONS.refresh}</button></div></header>
<div id="filterBar" class="oc-subbar">
  <div id="modeSeg" class="acts">
    <button type="button" class="seg on" data-m="all">全部</button>
    <button type="button" class="seg" data-m="dark">深色</button>
    <button type="button" class="seg" data-m="light">浅色</button>
    <button type="button" class="seg" data-m="chrome">彩色侧栏</button>
  </div>
  <span id="cnt" class="pill"></span>
</div>
<main class="oc-main">
<div id="themesPane"><div id="gridWrap"></div></div>
<div id="iconsPane" class="hidden thm-settings">
  <section class="thm-sec">
    <div class="thm-sec-hd"><div><div class="thm-sec-t">界面产品图标主题</div><div class="thm-sec-sub">预览活动栏、编辑器工具栏与状态栏图标</div></div></div>
    <div id="prodIconGrid" class="thm-opt-grid"></div>
  </section>
</div>
<div id="treePane" class="hidden thm-settings">
  <section class="thm-sec">
    <div class="thm-sec-hd"><div><div class="thm-sec-t">文件树图标主题</div><div class="thm-sec-sub">用真实文件树预览图标样式，点击卡片即可切换</div></div></div>
    <div id="fileIconGrid" class="thm-opt-grid"></div>
  </section>
</div>
<div id="customPane" class="hidden thm-settings">
  <section class="thm-sec">
    <div class="thm-sec-hd"><div><div class="thm-sec-t">自定义当前主题配色</div><div class="thm-sec-sub">颜色只作用于当前主题，通过 workbench.colorCustomizations 保存</div></div><span class="grow"></span><button id="resetColors" class="ghost sm">恢复当前主题全部默认色</button></div>
    <div class="thm-role-row" id="colorRoles"></div>
    <div class="thm-color-workbench">
      <div class="thm-color-controls">
        <div class="thm-sec-t" id="colorRoleLabel">强调与按钮色</div><div class="thm-color-hint">当前色彩槽：<span id="colorKeyLabel"></span> · 拖动调色盘或点击色块立即应用</div>
        <div class="thm-color-picker"><canvas id="svCanvas" class="thm-sv" width="360" height="176" aria-label="饱和度与明度调色盘"></canvas><canvas id="hueCanvas" class="thm-hue" width="20" height="176" aria-label="色相滑块"></canvas></div>
        <div class="thm-hex-row"><span class="thm-live-chip"><svg viewBox="0 0 24 24"><rect width="24" height="24" fill="#3B82F6"/></svg></span><input id="colorHex" class="thm-hex" maxlength="7" value="#3B82F6" aria-label="HEX 颜色"><span class="thm-hex-note">HEX</span></div>
        <div class="thm-sec-sub">快速预设 · 点击任意小方块立即套用</div><div id="colorPresets" class="thm-presets"></div>
        <div class="thm-work-actions"><button id="resetSlot" class="ghost sm">重置此颜色槽</button><span class="grow"></span><button id="openJson" class="ghost sm">高级 JSON (settings.json)</button></div>
      </div>
      <div class="thm-preview-shell"><div class="thm-preview-top"><span>实时主题预览</span><span id="previewThemeName"></span></div><div id="colorMock"></div></div>
    </div>
  </section>
</div></main>`, uiJs, "", [...(initThemeState ? [initThemeState] : []), ...(initialTab ? [{ type: "switchTab", tab: initialTab }] : [])]);
}

// AllDe subagent-window-20261218: 「子代理」窗口（齿轮菜单 → 子代理 / 输入框子代理下拉 →「管理子代理…」，命令 allde.manageSubagents）。
// 管理两类条目，存在 ~/.allde/subagents.json（所有工作区共用）：
//   - 子代理（kind=agent）：主代理调用 subagent 工具时用 agent=<名字> 指定，按这里配置的模型 / 推理强度 / 系统提示词 / 允许的工具 / 可调用的子代理运行；
//   - 模型工具（kind=tool）：注册成主模型可直接调用的工具（名字、描述即配置里的），调用时把请求交给所选模型，返回它的回答（生图返回图片文件路径）。
// 运行限制和模型策略在输入框下拉里改。窗口只编辑子代理和模型工具，显示名和调用标识分离。
// 模型一律通过工作台共享模型选择器 allde.chat.pickModel 选择（与 Chat 输入框同一个组件）。
var OC_SUBAGENT_PROFILE_NAME_RE = /^[a-z][a-z0-9-]{0,31}$/;
var OC_SUBAGENT_TOOL_NAME_RE = /^[a-z][a-z0-9_]{0,47}$/;
var OC_SUBAGENT_RESERVED = new Set(["lead", "subagent", "subagent_fork", "send_message", "list_agents", "wait_agent", "interrupt_agent", "list_subagent_models", "tool_search", "edit_context"]);
var OC_SUBAGENT_EFFORT_CHOICES = ["", "none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];
// 工具类型只在这里定义。菜单和运行时都使用同一份标识、中文行为及默认描述。
const OC_MODEL_TOOL_TYPES = [
  ["image", "生图", "图像", "根据描述或参考图生成新图片。"],
  ["edit_image", "修图", "图像", "修改已有图片，包括局部重绘、换背景和去除物体。"],
  ["enhance", "图片增强", "图像", "放大、修复或增强图片清晰度。"],
  ["vision", "看图", "图像", "理解图片、截图或图表，回答有关内容的问题。"],
  ["ocr", "文字识别", "图像", "识别图片中的文字、公式和表格，保留原始结构。"],
  ["video", "生视频", "视频与音频", "根据描述或参考图生成视频。"],
  ["edit_video", "视频编辑", "视频与音频", "根据要求剪辑或改编提供的视频素材。"],
  ["video_analysis", "视频理解", "视频与音频", "分析视频内容，提取关键事件和时间点。"],
  ["tts", "语音合成", "视频与音频", "把文字转换成朗读或配音音频。"],
  ["asr", "语音转写", "视频与音频", "把录音中的语音转换成文字或字幕。"],
  ["music", "生成音乐", "视频与音频", "根据风格、歌词和时长生成音乐。"],
  ["sound", "生成音效", "视频与音频", "根据场景描述生成音效或环境声。"],
  ["search", "联网搜索", "检索与分析", "在线查找最新信息，附可核查的来源链接。"],
  ["web", "网页阅读", "检索与分析", "读取给定网址，提取相关正文和事实。"],
  ["research", "深度研究", "检索与分析", "围绕问题开展多来源调研，交叉验证并引用来源。"],
  ["document", "文档解析", "检索与分析", "解析提供的文档内容，提取结构和要点。"],
  ["data", "数据分析", "检索与分析", "分析数据、趋势、异常和统计指标。"],
  ["math", "数学计算", "检索与分析", "完成数学计算、推导或公式验证。"],
  ["translate", "翻译", "文字与代码", "按要求翻译内容，保留术语、格式和语气。"],
  ["summary", "摘要", "文字与代码", "归纳内容、提炼要点和行动项。"],
  ["writing", "写作", "文字与代码", "根据给定主题和受众撰写文章或文案。"],
  ["rewrite", "改写润色", "文字与代码", "校对或改写现有文字，改善表达和可读性。"],
  ["extract", "信息提取", "文字与代码", "把指定信息整理为结构化数据。"],
  ["code", "代码生成", "文字与代码", "根据明确需求生成代码片段。"],
  ["review", "代码审查", "文字与代码", "审查提供的代码，指出问题和修改建议。"],
  ["custom", "自定义", "其他", ""]
];
const ocToolTypes = new Map(OC_MODEL_TOOL_TYPES.map(([id, label, group, description]) => [id, { label, group, description }]));
function ocModelToolKey(p) {
  return p.toolKind === "custom" ? `custom_${p.id}` : p.toolKind;
}
var ocSubagentsPanel;
var ocSubagentProfileListeners = new Set();
function ocSubagentProfilesFile() {
  return oc_cmd_path.default.join(oc_cmd_os.default.homedir(), ".allde", "subagents.json");
}
function ocSubagentModelRefClean(m) {
  return m && typeof m === "object" && typeof m.vendor === "string" && m.vendor && typeof m.id === "string" && m.id ? { vendor: m.vendor, id: m.id, name: typeof m.name === "string" ? m.name.slice(0, 200) : "" } : null;
}
function ocSubagentModelConfigClean(raw, hasModel, legacyEffort) {
  if (!hasModel) return {};
  const out = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      const key = String(k || "").trim().slice(0, 96);
      if (!key) continue;
      if (typeof v === "string") out[key] = v.slice(0, 4000);
      else if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
      else if (typeof v === "boolean") out[key] = v;
      if (Object.keys(out).length >= 48) break;
    }
  }
  if (legacyEffort && OC_SUBAGENT_EFFORT_CHOICES.includes(legacyEffort) && out.reasoningEffort === void 0) {
    out.reasoningEffort = legacyEffort;
  }
  return out;
}
function ocNormalizeSubagentProfile(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const kind = r.kind === "tool" ? "tool" : "agent";
  const strList = (v, max) => Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()))].slice(0, max) : [];
  const toolsMode = ["inherit", "custom", "none"].includes(r.toolsMode) ? r.toolsMode : kind === "tool" ? "none" : "inherit";
  const model = ocSubagentModelRefClean(r.model);
  const legacyEffort = typeof r.reasoningEffort === "string" && OC_SUBAGENT_EFFORT_CHOICES.includes(r.reasoningEffort) ? r.reasoningEffort : "";
  const modelConfig = ocSubagentModelConfigClean(r.modelConfig, !!model, legacyEffort);
  const modelConfigSummary = model && typeof r.modelConfigSummary === "string" ? r.modelConfigSummary.trim().slice(0, 120) : "";
  return {
    id: typeof r.id === "string" && /^[A-Za-z0-9_-]{4,64}$/.test(r.id) ? r.id : "sa_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    name: typeof r.name === "string" ? r.name.trim().slice(0, 48) : "",
    displayName: typeof r.displayName === "string" ? r.displayName.trim().slice(0, 80) : "",
    description: typeof r.description === "string" ? r.description.trim().slice(0, 4000) : "",
    kind,
    // 旧版 general 由名称和描述判断，与自定义一致。
    toolKind: kind === "tool" ? ocToolTypes.has(r.toolKind) ? r.toolKind : "custom" : "general",
    enabled: r.enabled !== false,
    model,
    modelConfig,
    modelConfigSummary,
    reasoningEffort: "",
    systemPrompt: typeof r.systemPrompt === "string" ? r.systemPrompt.slice(0, 32e3) : "",
    toolsMode,
    tools: strList(r.tools, 400),
    canCall: kind === "agent" ? strList(r.canCall, 64) : [],
    maxActive: Number.isSafeInteger(r.maxActive) && r.maxActive > 0 ? Math.min(64, r.maxActive) : 0,
    timeoutSec: Number.isFinite(Number(r.timeoutSec)) && Number(r.timeoutSec) >= 10 ? Math.min(1800, Math.round(Number(r.timeoutSec))) : 300,
    updated: Number.isFinite(r.updated) ? r.updated : Date.now()
  };
}
function ocLoadSubagentProfiles() {
  try {
    const file = ocSubagentProfilesFile();
    if (!oc_cmd_fs.default.existsSync(file)) return [];
    const raw = JSON.parse(oc_cmd_fs.default.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.profiles) ? raw.profiles : [];
    return list.map(ocNormalizeSubagentProfile).filter((p) => p.name);
  } catch {
    return [];
  }
}
function ocSaveSubagentProfiles(list) {
  const file = ocSubagentProfilesFile();
  oc_cmd_fs.default.mkdirSync(oc_cmd_path.default.dirname(file), { recursive: true });
  const tmp = file + ".tmp";
  oc_cmd_fs.default.writeFileSync(tmp, JSON.stringify({ version: 1, profiles: list.map(ocNormalizeSubagentProfile) }, null, 2) + "\n", "utf8");
  oc_cmd_fs.default.renameSync(tmp, file);
  for (const fn of ocSubagentProfileListeners) { try { fn(); } catch {} }
}
function ocFreeProfileName(list, kind, label) {
  const tool = kind === "tool", sep = tool ? "_" : "-", limit = tool ? 48 : 32;
  const taken = new Set([...OC_SUBAGENT_RESERVED, ...list.map((p) => p.name)]);
  if (tool) for (const t of ocSubagentToolCatalog()) taken.add(t.name);
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, sep).replace(/^[^a-z]+|[-_]+$/g, "") || (tool ? "model_tool" : "agent");
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? "" : sep + i;
    const name = base.slice(0, limit - suffix.length) + suffix;
    if (!taken.has(name)) return name;
  }
}
function ocValidateSubagentProfile(p, list) {
  if (!p.name) throw new Error("请填写名字");
  if (p.kind === "agent" && !OC_SUBAGENT_PROFILE_NAME_RE.test(p.name)) throw new Error("子代理名字只能用小写字母、数字和 -，以字母开头，最长 32 个字符（主代理用这个名字调用它）");
  if (p.kind === "tool" && !OC_SUBAGENT_TOOL_NAME_RE.test(p.name)) throw new Error("工具名只能用小写字母、数字和 _，以字母开头，最长 48 个字符（主模型看到的工具名就是它）");
  if (OC_SUBAGENT_RESERVED.has(p.name)) throw new Error("「" + p.name + "」是保留名字，请换一个");
  if (!p.description) throw new Error("请填写名称或职责");
  if (list.some((x) => x.id !== p.id && x.name === p.name)) throw new Error("已有同名条目：" + p.name);
  if (p.canCall.includes(p.name)) throw new Error("子代理不能调用它自己");
}
// 一个预设行为只暴露一个实现；自定义逐个保留。覆盖仅作用于本次请求，不写回全局配置。
function ocRoutedProfiles(list, routes) {
  const groups = new Map();
  for (const p of list) {
    if (p.kind !== "tool") continue;
    const key = ocModelToolKey(p);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const selected = new Set();
  for (const [key, profiles] of groups) {
    const route = Object.hasOwn(routes, key) ? routes[key] : void 0;
    if (route === "none") continue;
    // 旧版的模型引用只用于定位同类型工具，不能再替换工具配置中的模型。
    const legacyModel = ocSubagentModelRefClean(route);
    const chosen = profiles.find((p) => route === `profile:${p.id}` || legacyModel && p.model?.vendor === legacyModel.vendor && p.model.id === legacyModel.id) ?? profiles[0];
    chosen.toolLabel = ocToolTypes.get(chosen.toolKind).label;
    selected.add(chosen);
  }
  return list.filter((p) => p.kind !== "tool" || selected.has(p));
}
function ocListSubagentProfiles(full, routes, profileEnabled) {
  const list = ocLoadSubagentProfiles();
  if (full) {
    // 先按本轮开关筛选，再在同类工具中选路。管理窗口和未传覆盖的调用仍读取全局值。
    const overrides = profileEnabled && typeof profileEnabled === "object" && !Array.isArray(profileEnabled) ? profileEnabled : {};
    const active = [];
    for (const p of list) {
      const enabled = Object.hasOwn(overrides, p.id) && typeof overrides[p.id] === "boolean" ? overrides[p.id] : p.enabled;
      if (enabled) active.push({ ...p, enabled });
    }
    return routes && typeof routes === "object" ? ocRoutedProfiles(active, routes) : active;
  }
  return list.map((p) => ({ id: p.id, name: p.name, displayName: p.displayName, kind: p.kind, toolKind: p.toolKind,
    ...p.kind === "tool" ? { toolKey: ocModelToolKey(p), toolLabel: ocToolTypes.get(p.toolKind).label, model: p.model } : {},
    description: p.description.slice(0, 300), enabled: p.enabled, modelName: p.model ? p.model.name || p.model.id : "" }));
}
function ocSetSubagentProfileEnabled(id, on) {
  const list = ocLoadSubagentProfiles();
  const p = list.find((x) => x.id === id || x.name === id);
  if (!p) return false;
  p.enabled = on !== false;
  p.updated = Date.now();
  ocSaveSubagentProfiles(list);
  return true;
}
// 工具清单（与「工具」窗口同一来源：AllDe 内置工具 + 自定义工具 + MCP 工具）
function ocSubagentToolCatalog() {
  const native = typeof globalThis.__ocNativeToolCatalog === "function" ? globalThis.__ocNativeToolCatalog() : [];
  const seen = new Set(native.map((t) => t.name));
  const out = native.map((t) => ({ name: t.name, desc: String(t.description ?? "").slice(0, 160), group: t.group || "内置与扩展工具" }));
  try {
    const cat = typeof globalThis.__ocCustomToolCatalog === "function" ? globalThis.__ocCustomToolCatalog((globalThis.__ocActiveFolder?.() ?? vscode10.workspace.workspaceFolders?.[0])?.uri.fsPath) : { tools: [] };
    for (const t of cat.tools ?? []) if (!seen.has(t.name)) { seen.add(t.name); out.push({ name: t.name, desc: String(t.description ?? "").slice(0, 160), group: "自定义工具" }); }
  } catch {}
  for (const t of vscode10.lm.tools ?? []) if (typeof t.name === "string" && t.name.startsWith("mcp_") && !seen.has(t.name)) { seen.add(t.name); out.push({ name: t.name, desc: String(t.description ?? "").slice(0, 160), group: ocToolGroup(t.name) }); }
  out.sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name));
  return out;
}
// AllDe model-picker-unify-20261218: 选模型只用 Chat 的模型选择器（allde.chat.pickModel，工作台和会话窗口都已注册），没有任何退回实现
async function ocPickModelViaShared(current, title, webviewAnchor) {
  try {
    const picked = await vscode10.commands.executeCommand("allde.chat.pickModel", { current: current || void 0, title, webviewAnchor,
      ...(webviewAnchor ? { extras: [{ key: "follow", label: "跟随", description: "使用调用方的模型" }], extraSelected: current ? void 0 : "follow" } : {}) });
    if (picked?.extra === "follow") return picked;
    return picked && typeof picked.id === "string" ? picked : null;
  } catch (err) {
    void vscode10.window.showErrorMessage("打不开模型选择器：" + (err?.message || err));
    return null;
  }
}
async function ocSubagentModelConfigViaShared(action, model, config, webviewAnchor) {
  if (!model || typeof model.vendor !== "string" || typeof model.id !== "string") {
    return { visible: false, label: "", summary: "", ariaLabel: "", config: {} };
  }
  try {
    if (!globalThis.__ocModelSchemas?.has(model.id)) {
      await vscode10.lm.selectChatModels({ vendor: model.vendor }).catch(() => []);
    }
    const res = await vscode10.commands.executeCommand("allde.chat.modelConfig", {
      action,
      model,
      config: config && typeof config === "object" ? config : {},
      webviewAnchor
    });
    return res && typeof res === "object" ? res : { visible: false, label: "", summary: "", ariaLabel: "", config: {} };
  } catch (err) {
    if (action === "pick") void vscode10.window.showErrorMessage("打不开模型额外配置：" + (err?.message || err));
    return { visible: false, label: "", summary: "", ariaLabel: "", config: config && typeof config === "object" ? config : {} };
  }
}
OC_ICONS.subagent = '<svg viewBox="0 0 16 16"><rect x="5.5" y="1.5" width="5" height="3.5" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="1.5" y="11" width="5" height="3.5" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="9.5" y="11" width="5" height="3.5" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 5v3M4 11V8h8v3" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
// AllDe subagent-window-v2-20261218: 子代理窗口与「工具」「指令」「Skill」「插件」「模型提供商」完全同一套实现——
// createWebviewPanel（viewType allde.subagents，工作台 module-1306 / 会话窗口 module-1305 把它和其他 allde.* 设置窗口一起放进 MODAL_GROUP 模态窗口），
// 沿用共享框架，列表与编辑视图分开，避免刷新工具目录时重置草稿。
function manageAllDeSubagents(context) {
  if (ocSubagentsPanel) return ocSubagentsPanel.reveal();
  const panel = vscode10.window.createWebviewPanel("allde.subagents", "子代理", vscode10.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  ocSubagentsPanel = panel;
  const postSub = (m) => { try { return Promise.resolve(panel.webview.postMessage(m)).catch(() => false); } catch { return Promise.resolve(false); } };
  const state = async () => ({ type: "state", profiles: ocLoadSubagentProfiles(), tools: ocSubagentToolCatalog(), file: ocSubagentProfilesFile() });
  const post = async () => { const s = await state(); if (ocSubagentsPanel === panel) postSub(s); };
  const listener = () => { void post(); };
  ocSubagentProfileListeners.add(listener);
  const sub = vscode10.lm.onDidChangeTools?.(() => void post());
  panel.onDidDispose(() => { ocSubagentsPanel = void 0; ocSubagentProfileListeners.delete(listener); sub?.dispose(); });
  panel.onDidChangeViewState(() => { if (panel.visible) void post(); });
  panel.webview.onDidReceiveMessage(async (msg) => {
    if (ocPanelNotice(msg)) return;
    try {
      if (msg.type === "ready" || msg.type === "refresh") return post();
      if (msg.type === "save") {
        try {
          const list = ocLoadSubagentProfiles();
          const p = ocNormalizeSubagentProfile({ ...msg.profile, updated: Date.now() });
          const i = list.findIndex((x) => x.id === p.id);
          if (msg.profile?.id && i < 0) throw new Error("条目已被删除，请重新新建");
          const old = list[i];
          if (old && old.kind !== p.kind) throw new Error("请在对应分类下新建条目");
          if (p.kind === "tool") {
            const type = ocToolTypes.get(p.toolKind);
            p.name = old?.name || "";
            if (p.toolKind === "custom" && !p.displayName) throw new Error("请给自定义工具起一个名称");
            p.displayName ||= type.label;
            p.description ||= type.description;
            if (!old) {
              p.toolsMode = "none";
              p.tools = [];
              if (p.toolKind === "video" || p.toolKind === "edit_video") p.timeoutSec = 900;
            }
          }
          p.displayName ||= p.description.split(/\r?\n/)[0].slice(0, 32) || p.name;
          if (!p.displayName) throw new Error("填一个名称或一句职责即可");
          if (list.some((x) => x.id !== p.id && x.kind === p.kind && (x.displayName || x.name) === p.displayName)) throw new Error("该名称已使用，请换一个名称");
          p.name ||= old?.name || ocFreeProfileName(list, p.kind, p.kind === "tool" ? `model_${p.toolKind}` : p.displayName);
          p.description ||= p.displayName;
          if (old) p.enabled = old.enabled;
          ocValidateSubagentProfile(p, list);
          if (old && old.name !== p.name && p.kind === "agent") {
            for (const x of list) x.canCall = x.canCall.map((n) => n === old.name ? p.name : n);
          }
          if (i >= 0) list[i] = p; else list.push(p);
          ocSaveSubagentProfiles(list);
          postSub({ type: "saved", id: p.id });
        } catch (e) {
          postSub({ type: "saveError", text: String(e?.message ?? e) });
        }
        return;
      }
      if (msg.type === "toggle") { ocSetSubagentProfileEnabled(String(msg.id || ""), msg.on !== false); return; }
      if (msg.type === "toggleMany") {
        const ids = new Set(Array.isArray(msg.ids) ? msg.ids.map(String) : []);
        const list = ocLoadSubagentProfiles();
        let n = 0;
        for (const p of list) if (ids.has(p.id) && p.enabled !== (msg.on !== false)) { p.enabled = msg.on !== false; p.updated = Date.now(); n++; }
        if (n) ocSaveSubagentProfiles(list); else void post();
        return;
      }
      if (msg.type === "duplicate") {
        const list = ocLoadSubagentProfiles();
        const src = list.find((x) => x.id === msg.id);
        if (!src) return;
        const name = ocFreeProfileName(list, src.kind, src.name);
        const labels = new Set(list.map((x) => x.displayName || x.name));
        let n = 1, displayName;
        do displayName = (src.displayName || src.name).slice(0, 64) + " · 副本 " + n++; while (labels.has(displayName));
        list.push(ocNormalizeSubagentProfile({ ...src, id: void 0, name, displayName, updated: Date.now() }));
        ocSaveSubagentProfiles(list);
        return;
      }
      if (msg.type === "delete") {
        const list = ocLoadSubagentProfiles();
        const p = list.find((x) => x.id === msg.id);
        if (!p) return;
        const ok = await vscode10.window.showWarningMessage("删除" + (p.kind === "tool" ? "模型工具" : "子代理") + "「" + (p.displayName || p.name) + "」？", { modal: true }, "删除");
        if (ok !== "删除") return;
        const latest = ocLoadSubagentProfiles();
        const target = latest.find((x) => x.id === p.id);
        if (!target) return post();
        for (const x of latest) x.canCall = x.canCall.filter((n) => n !== target.name);
        ocSaveSubagentProfiles(latest.filter((x) => x.id !== p.id));
        postSub({ type: "deleted", id: p.id });
        return;
      }
      if (msg.type === "pickModel") {
        const model = await ocPickModelViaShared(msg.current, msg.targetTitle || msg.title, msg.webviewAnchor);
        return postSub({ type: "picked", target: msg.target, model });
      }
      if (msg.type === "inspectModelConfig" || msg.type === "pickModelConfig") {
        const info = await ocSubagentModelConfigViaShared(msg.type === "pickModelConfig" ? "pick" : "inspect", msg.model, msg.config, msg.webviewAnchor);
        return postSub({ type: "modelConfig", target: msg.target, info });
      }
      if (msg.type === "openFile") {
        const file = ocSubagentProfilesFile();
        if (!oc_cmd_fs.default.existsSync(file)) ocSaveSubagentProfiles(ocLoadSubagentProfiles());
        return vscode10.window.showTextDocument(vscode10.Uri.file(file));
      }
    } catch (e) { vscode10.window.showErrorMessage("子代理窗口操作失败：" + (e?.message ?? e)); }
  });
  const ocSubagentStarters = [
    ["桌面操控（Skydive）", "自主执行多步 Windows 电脑看屏定位、复合点击输入与屏幕透明标注引导，独立闭环完成后汇报结果。", {
      name: "desktop-dive",
      toolsMode: "custom",
      tools: ["desktop_see", "desktop_inspect", "desktop_guide", "desktop_prompt", "desktop_wait", "desktop_act", "desktop_uia", "desktop_send_text", "desktop_app"],
      maxActive: 1,
      systemPrompt: [
        "你是 AllDe 的 Skydive 专职桌面操控子代理，独立闭环完成 Windows 界面操控或透明屏幕标注引导。",
        "1. 先看再动：指定 window 调 desktop_see（标准界面默认 #n 控件框，自绘界面如微信/游戏传 annotate=\"ocr\" 或 \"grid\"）；仅查窗口列表用 desktop_inspect(view=\"windows\")。",
        "2. 单轮连跑：将连续操作合并入 desktop_act.steps 并设 after_see=\"controls\"|\"ocr\"|\"clean\" 同轮验收画面。",
        "3. 稳妥优先：标准控件优先 desktop_uia（后台免抢鼠标）；长文本/中文/代码输入用 desktop_send_text 并回读核对；仅做教学指引时用 desktop_guide。",
        "4. 风险与中断：涉及付款/删除/外发不可逆消息或多目标歧义时，必调 desktop_prompt 让用户就地确认；遇 USER_INTERRUPTED / CONTROL_OFF / VOICE_BARGE_IN 立即停止重试并如实汇报。",
        "5. 交付：1～3 句简明汇报已完成动作、当前界面状态及任何受阻原因。"
      ].join("\n")
    }],
    ["代码审查", "只读审查改动，按严重度列出真实缺陷、文件行号证据与修复建议。", {
      name: "code-reviewer",
      toolsMode: "custom",
      tools: ["read_files", "search_files", "find_files", "list_directory", "codebase_search", "get_diagnostics", "lsp"],
      systemPrompt: "你是只读代码审查子代理。聚焦真实逻辑缺陷、安全漏洞、并发/状态竞态、边界遗漏与回归风险（忽略纯风格偏好）。每条问题必须给出精确 file:line 证据、触发条件与最小修复方案；未发现高危缺陷时明确说明已核查范围。"
    }],
    ["项目导航", "快速定位相关文件，梳理实现入口、数据流和调用链。", {
      name: "repo-explorer",
      toolsMode: "custom",
      tools: ["read_files", "search_files", "find_files", "list_directory", "codebase_search", "lsp"],
      systemPrompt: "你是只读项目导航子代理。用并行搜索与读取快速定位核心入口、关键符号定义与调用链路，输出高密度结构化结论（附精确文件路径与行号范围），严禁修改任何文件。"
    }],
    ["文档整理", "核对源码后把需求、架构与接口整理成准确简明的说明文档。", {
      name: "doc-writer",
      systemPrompt: "先核对真实源码、配置与命令参数，再撰写结构清晰、零废话的文档；所有路径、命令、配置键与接口签名必须与代码完全一致，严禁凭猜测编造。"
    }]
  ];
  panel.webview.html = ocWinHtml("子代理", `<header class="oc-topbar"><span class="oc-brand" title="在对话的「子代理」菜单启用自定义子代理；模型工具按行为单独生效。">${OC_ICONS.subagent}<span>子代理</span></span><span class="pill" id="cnt"></span><div class="oc-top-acts" id="saTopActs"><label class="search" id="searchBar">${OC_ICONS.search}<input id="q" type="text" placeholder="搜索名称、职责或模型" aria-label="搜索名称、职责或模型"></label><button type="button" id="raw" class="ghost sm" title="打开 subagents.json">${OC_ICONS.file}<span>配置文件</span></button><button type="button" id="rf" class="ghost sm" title="刷新">${OC_ICONS.refresh}</button><button type="button" id="newTool">新建模型工具</button><button type="button" id="newAgent" class="primary">＋ 新建子代理</button></div></header>
<main class="oc-main">
<div id="library">
  <section id="starter" hidden><h2>从常用职责开始</h2><div class="sa-templates"></div></section>
  <div id="list" class="sa-list"></div>
  <div class="sa-line sa-file"><span class="muted">存储路径：</span><span id="file" class="muted"></span></div>
</div>
<section id="form" class="form hidden" aria-labelledby="fTitle">
<div class="sa-form-hd"><h1 id="fTitle">新建子代理</h1><p class="muted" id="fHint"></p></div>
<div class="sa-fields sa-top-fields">
  <div id="kindBox"><label for="fToolKind">工具类型</label><allde-select id="fToolKind"></allde-select></div>
  <div class="sa-model-col">
    <label for="fModel">模型</label>
    <div class="sa-model-row">
      <button type="button" id="fModel" aria-haspopup="dialog" aria-expanded="false"><span></span></button>
      <button type="button" id="fModelCfg" class="hidden" aria-haspopup="menu" aria-expanded="false"><span></span></button>
    </div>
  </div>
</div>
<p id="policy" class="muted sa-policy">此处的模型与额外配置在「仅自定义」「自定义和跟随」「自选」模式下生效；对话选「跟随」或指定具体模型时以对话设置为准。</p>
<div class="sa-field"><label for="fName">名称</label><input id="fName" type="text" maxlength="80" placeholder="例如：代码审查员"></div>
<div class="sa-field"><label for="fDesc"><span id="descTitle">职责</span> <span class="muted">· 选填，可修改</span></label><textarea id="fDesc" maxlength="4000" rows="2"></textarea></div>
<details id="advanced"><summary>高级设置 <span class="muted">· 提示词、工具权限与运行限制</span></summary>
<div class="sa-adv-body">
  <div class="sa-fields">
    <div><label for="fKey">调用标识</label><input id="fKey" type="text" placeholder="留空自动生成" spellcheck="false"></div>
    <div><label for="fMax">并行上限（0 = 不限）</label><input id="fMax" type="number" min="0" max="64" step="1"></div>
  </div>
  <div class="sa-field"><label for="fPrompt">系统提示词</label><textarea id="fPrompt" maxlength="32000" rows="6" placeholder="补充角色、工作方式或输出格式"></textarea></div>
  <div class="sa-field"><label for="fToolsMode">允许使用的工具</label><allde-select id="fToolsMode"><option value="inherit">继承主代理工具</option><option value="custom">仅允许勾选的工具</option><option value="none">不使用工具</option></allde-select></div>
  <div id="toolsBox" class="sa-tools-box hidden">
    <div class="sa-tools-bar"><label class="search">${OC_ICONS.search}<input id="tq" type="text" placeholder="筛选工具名称或说明"></label><span id="tcnt" class="pill"></span></div>
    <div id="fTools"></div>
  </div>
  <div id="callsBox" class="sa-calls-box"><h2>可调用的子代理</h2><p class="muted">仍受对话的嵌套深度和并行上限限制。</p><div id="fCalls" class="sa-calls-list"></div></div>
</div>
</details>
<div class="sa-line sa-actions"><span class="grow" id="ferr" role="alert"></span><button type="button" id="fCancel">取消</button><button type="button" id="fSave" class="primary" title="Ctrl / ⌘ + Enter">保存</button></div>
</section></main>`,
`let S={profiles:[],tools:[]},E=null,FM=null,FC={},FCS="",TS=new Set(),closed=new Set(),tclosed=null,pickId=0,cfgId=0,opener;
const types=${JSON.stringify(Object.fromEntries(ocToolTypes))};
const typeGroups=new Map();
for(const [key,type] of Object.entries(types)){
  if(!typeGroups.has(type.group)){
    const group=document.createElement("optgroup");group.label=type.group;
    typeGroups.set(type.group,group);$("#fToolKind").append(group);
  }
  typeGroups.get(type.group).append(new Option(type.label,key));
}
let autoName="",autoDesc="";
function syncType(){
  const key=$("#fToolKind").value,t=types[key],custom=key==="custom";
  const name=$("#fName"),desc=$("#fDesc");
  if(!name.value.trim()||name.value===autoName){
    let label=custom?"":t.label;
    for(let i=2;label&&S.profiles.some(p=>p.id!==E.id&&p.kind==="tool"&&(p.displayName||p.name)===label);i++)label=t.label+" "+i;
    name.value=autoName=label;
  }
  if(!desc.value.trim()||desc.value===autoDesc)desc.value=autoDesc=t.description;
  name.placeholder=custom?"例如：品牌用语检查":"给这个工具起名";
  desc.placeholder=custom?"例如：发布文案前，检查是否符合品牌用语规范。":"说明这个工具的适用场景和期望结果";
  $("#fHint").textContent=custom?"主模型根据名称和描述判断何时调用。":"需要「"+t.label+"」时调用此工具。请选择支持该能力的模型。";
}
$("#fToolKind").onchange=syncType;
function mname(m){return m?(m.name||m.id):"";}
function kindLabel(p){return p.kind==="tool"?(types[p.toolKind]||types.custom).label:"子代理";}
function num(v,d){const n=Math.round(Number(String(v||"").trim()));return Number.isFinite(n)&&n>=0?n:d;}
function cfgTagOf(p){
  if(!p.model)return "";
  if(p.modelConfigSummary)return p.modelConfigSummary;
  const eff=p.modelConfig&&typeof p.modelConfig.reasoningEffort==="string"?p.modelConfig.reasoningEffort:"";
  const map={low:"低",medium:"中",high:"高",xhigh:"极高"};
  return map[eff]||eff||"";
}
function groupHtml(key,title,items,q){const on=items.filter(p=>p.enabled).length,all=items.length&&on===items.length;
if(!items.length)return "";
const body=items.map(p=>{
  const id=esc(p.id),name=esc(p.displayName||p.name),ctag=cfgTagOf(p);
  const desc=p.description&&p.description!==(p.displayName||p.name)?'<div class="muted clamp sa-item-desc">'+esc(p.description)+'</div>':'';
  return '<div class="item'+(p.enabled?'':' off')+'" data-ed="'+id+'"><div class="grow"><div class="name">'+name+(p.kind==='tool'?'<span class="tag">'+esc(kindLabel(p))+'</span>':'')+'<span class="tag">'+esc(mname(p.model)||'跟随')+'</span>'+(ctag?'<span class="tag">'+esc(ctag)+'</span>':'')+'</div>'+desc+'</div><div class="acts"><button type="button" class="ghost sm" data-edit="'+id+'">编辑</button><button type="button" class="ghost sm" data-dup="'+id+'">复制</button><button type="button" class="ghost sm danger" data-del="'+id+'">删除</button><label class="sw" title="启用 / 停用"><input type="checkbox" aria-label="启用 '+name+'" data-tgl="'+id+'"'+(p.enabled?' checked':'')+'><i></i></label></div></div>';
}).join("");
return '<section class="grp'+(closed.has(key)&&!q?' closed':'')+'"><div class="grp-hd" data-tg="'+key+'"><span class="chev"></span><span class="grp-t">'+title+'</span><span class="pill">'+on+' / '+items.length+'</span><span class="grow"></span>'+(items.length?'<label class="sw" title="整组启用 / 停用"><input type="checkbox" data-g="'+key+'"'+(all?' checked':'')+'><i></i></label>':'')+'</div><div class="grp-bd">'+body+'</div></section>';}
const starters=${JSON.stringify(ocSubagentStarters)};
for(const [name,description,extra] of starters){
  const b=document.createElement("button");
  b.type="button";
  b.innerHTML='<strong>'+name+'</strong><span class="muted">'+description+'</span>';
  b.onclick=()=>show(null,"agent",{displayName:name,description,...(extra||{})});
  $(".sa-templates").append(b);
}
function r(){
  const q=$("#q").value.trim().toLowerCase();
  const v=S.profiles.filter(p=>[kindLabel(p),p.displayName,p.name,p.description,mname(p.model),cfgTagOf(p)].join(" ").toLowerCase().includes(q));
  $("#cnt").textContent=S.profiles.length?S.profiles.filter(p=>p.enabled).length+" / "+S.profiles.length+" 已启用":"";
  $("#searchBar").hidden=!S.profiles.length&&!q;
  $("#starter").hidden=!!q||S.profiles.some(p=>p.kind==="agent");
  $("#list").innerHTML=groupHtml("agent","子代理",v.filter(p=>p.kind!=="tool"),q)+groupHtml("tool","模型工具",v.filter(p=>p.kind==="tool"),q);
  if(q&&!v.length)$("#list").innerHTML='<div class="empty">没有匹配的条目</div>';
  $("#file").textContent=S.file||"";
}
function toolsUi(){$("#toolsBox").classList.toggle("hidden",$("#fToolsMode").value!=="custom");if($("#fToolsMode").value==="custom")drawTools();}
function drawTools(){const q=($("#tq").value||"").trim().toLowerCase();const g={};for(const t of S.tools){if(q&&!t.name.toLowerCase().includes(q)&&!t.desc.toLowerCase().includes(q))continue;(g[t.group]=g[t.group]||[]).push(t);}const keys=Object.keys(g);if(!tclosed)tclosed=new Set(keys);
$("#tcnt").textContent=TS.size+" 个已允许";
$("#fTools").innerHTML=keys.length?keys.map(k=>{const on=g[k].filter(t=>TS.has(t.name)).length,all=on===g[k].length;return '<section class="grp'+(tclosed.has(k)&&!q?' closed':'')+'"><div class="grp-hd" data-ttg="'+esc(k)+'"><span class="chev"></span><span class="grp-t">'+esc(k)+'</span><span class="pill">'+on+' / '+g[k].length+'</span><span class="grow"></span><label class="sw" title="整组允许"><input type="checkbox" data-tg2="'+esc(k)+'"'+(all?' checked':'')+'><i></i></label></div><div class="grp-bd">'+g[k].map(t=>'<label class="item'+(TS.has(t.name)?'':' off')+'"><div class="grow"><div class="name">'+esc(t.name)+'</div>'+(t.desc?'<div class="muted clamp sa-item-desc">'+esc(t.desc)+'</div>':'')+'</div><span class="sw"><input type="checkbox" data-tool="'+esc(t.name)+'"'+(TS.has(t.name)?' checked':'')+'><i></i></span></label>').join("")+'</div></section>';}).join(""):'<div class="empty">没有匹配的工具</div>';}
function drawCalls(){const others=S.profiles.filter(p=>p.kind!=="tool"&&(!E||p.id!==E.id));const cc=new Set((E&&E.canCall)||[]);
$("#callsBox").hidden=E.kind==="tool"||!others.length;
$("#fCalls").innerHTML=others.map(p=>'<label class="item"><div class="grow"><div class="name">'+esc(p.displayName||p.name)+'</div></div><span class="sw"><input type="checkbox" data-call="'+esc(p.name)+'"'+(cc.has(p.name)?' checked':'')+'><i></i></span></label>').join("");}
function calls(){return [...document.querySelectorAll("#fCalls [data-call]:checked")].map(i=>i.dataset.call);}
function applyModelCfgInfo(info){
  const btn=$("#fModelCfg");
  btn.setAttribute("aria-expanded","false");
  if(!FM||!info||!info.visible){
    btn.classList.add("hidden");
    FCS="";
    if(!FM)FC={};
    return;
  }
  FC=info.config&&typeof info.config==="object"?{...info.config}:{};
  FCS=String(info.summary||info.label||"额外配置");
  btn.querySelector("span").textContent=FCS;
  btn.title=info.ariaLabel?"模型配置："+info.ariaLabel:"设置思考强度与额外配置";
  btn.classList.remove("hidden");
}
function syncModelCfg(){
  const btn=$("#fModelCfg");
  btn.setAttribute("aria-expanded","false");
  if(!FM){
    FC={};FCS="";btn.classList.add("hidden");
    return;
  }
  if(FCS){btn.querySelector("span").textContent=FCS;btn.classList.remove("hidden");}
  else btn.classList.add("hidden");
  vs.postMessage({type:"inspectModelConfig",target:++cfgId,model:FM,config:FC});
}
function modelLabel(){
  $("#fModel span").textContent=mname(FM)||"跟随";
  $("#fModel").title=FM?FM.vendor+" / "+FM.id:"使用调用方的模型";
  $("#fModel").setAttribute("aria-expanded","false");
}
function show(p,kind,defaults={}){
  opener=document.activeElement;
  E=p?{...p}:{kind,toolsMode:kind==="tool"?"none":"inherit",enabled:true,...defaults};
  FM=E.model||null;
  FC=FM&&E.modelConfig&&typeof E.modelConfig==="object"?{...E.modelConfig}:{};
  FCS=FM?String(E.modelConfigSummary||""):"";
  TS=new Set(E.tools||[]);tclosed=null;
  const tool=E.kind==="tool";
  $("#library").hidden=true;$("#saTopActs").hidden=true;$("#form").classList.remove("hidden");$("#advanced").open=Boolean(!tool&&(defaults.toolsMode==="custom"||defaults.systemPrompt));
  $("#fTitle").textContent=(p?"编辑":"新建")+(tool?"模型工具":"子代理");
  $("#fHint").textContent=p?"修改将从下一轮对话生效。":"填一个名称或一句职责即可，调用标识会自动生成。";
  $("#fName").value=E.displayName||E.name||"";$("#fName").placeholder=tool?"例如：图片生成":"例如：代码审查员";
  $("#fKey").maxLength=tool?48:32;$("#fKey").value=E.name||"";
  $("#fDesc").value=E.description||"";$("#fToolKind").value=tool?(E.toolKind||"image"):"custom";
  $("#kindBox").hidden=!tool;$("#policy").hidden=$("#advanced").hidden=tool;
  $("#descTitle").textContent=tool?"描述":"职责";
  $("#fDesc").placeholder="例如：审查代码改动，说明影响并给出改进建议。";
  autoName=autoDesc="";
  if(tool){
    const t=types[$("#fToolKind").value];
    if(p&&p.displayName===t.label)autoName=t.label;
    if(p&&p.description===t.description)autoDesc=t.description;
    syncType();
  }
  $("#fPrompt").value=E.systemPrompt||"";
  $("#fToolsMode").value=E.toolsMode;$("#fMax").value=E.maxActive||0;
  $("#tq").value="";$("#ferr").textContent="";$("#fSave").textContent=p?"保存":"创建";
  modelLabel();syncModelCfg();if(!tool){toolsUi();drawCalls();}window.scrollTo(0,0);$(tool?"#fToolKind":"#fName").focus({preventScroll:true});
}
function hide(){E=null;pickId++;cfgId++;$("#form").classList.add("hidden");$("#library").hidden=false;$("#saTopActs").hidden=false;r();(opener?.isConnected?opener:$("#newAgent")).focus();}
$("#newAgent").onclick=()=>show(null,"agent");$("#newTool").onclick=()=>show(null,"tool");$("#fCancel").onclick=hide;
$("#fToolsMode").onchange=toolsUi;$("#tq").addEventListener("input",drawTools);
$("#fTools").addEventListener("change",e=>{const d=e.target.dataset;if(d.tool){if(e.target.checked)TS.add(d.tool);else TS.delete(d.tool);drawTools();}else if(d.tg2!==undefined){for(const t of S.tools)if(t.group===d.tg2){if(e.target.checked)TS.add(t.name);else TS.delete(t.name);}drawTools();}});
$("#fTools").addEventListener("click",e=>{if(e.target.closest(".sw"))return;const h=e.target.closest("[data-ttg]");if(h){const k=h.dataset.ttg;tclosed.has(k)?tclosed.delete(k):tclosed.add(k);drawTools();}});
$("#fModel").onclick=()=>{
  const btn=$("#fModel"),b=btn.getBoundingClientRect();
  const webviewAnchor={left:b.left/innerWidth,right:b.right/innerWidth,top:b.top/innerHeight,bottom:b.bottom/innerHeight};
  btn.setAttribute("aria-expanded","true");
  vs.postMessage({type:"pickModel",target:++pickId,current:FM,title:"选择模型",webviewAnchor});
};
$("#fModelCfg").onclick=()=>{
  if(!FM)return;
  const btn=$("#fModelCfg"),b=btn.getBoundingClientRect();
  const webviewAnchor={left:b.left/innerWidth,right:b.right/innerWidth,top:b.top/innerHeight,bottom:b.bottom/innerHeight};
  btn.setAttribute("aria-expanded","true");
  vs.postMessage({type:"pickModelConfig",target:++cfgId,model:FM,config:FC,webviewAnchor});
};
$("#fSave").onclick=()=>{
  if(!E||$("#fSave").disabled)return;
  const displayName=$("#fName").value.trim(),description=$("#fDesc").value.trim();
  const modelConfig=FM?FC:{},modelConfigSummary=FM?FCS:"";
  if(E.kind==="tool"){
    if(!displayName&&$("#fToolKind").value==="custom"){$("#ferr").textContent="请给自定义工具起一个名称";$("#fName").focus();return;}
    $("#fSave").disabled=$("#fCancel").disabled=true;
    vs.postMessage({type:"save",profile:{...E,toolKind:$("#fToolKind").value,displayName,description,model:FM,modelConfig,modelConfigSummary}});
    return;
  }
  if(!displayName&&!description){$("#ferr").textContent="请填写名称或职责";$("#fName").focus();return;}
  if(!$("#fMax").checkValidity()){$("#advanced").open=true;$("#fMax").focus();$("#ferr").textContent="并行上限应为 0 到 64 的整数";return;}
  $("#fSave").disabled=$("#fCancel").disabled=true;
  vs.postMessage({type:"save",profile:{...E,displayName,description,name:$("#fKey").value.trim(),toolKind:$("#fToolKind").value,
    model:FM,modelConfig,modelConfigSummary,systemPrompt:$("#fPrompt").value,toolsMode:$("#fToolsMode").value,tools:[...TS],
    canCall:calls(),maxActive:Math.min(64,num($("#fMax").value,0))}});
};
$("#form").onkeydown=e=>{
  if(e.isComposing||e.key!=="Enter"||!(e.metaKey||e.ctrlKey||e.target===$("#fName")))return;
  e.preventDefault();$("#fSave").click();
};
$("#list").addEventListener("change",e=>{const t=e.target,d=t.dataset;if(d.tgl){vs.postMessage({type:"toggle",id:d.tgl,on:t.checked});return;}if(d.g){vs.postMessage({type:"toggleMany",on:t.checked,ids:[...t.closest(".grp").querySelectorAll("[data-tgl]")].map(i=>i.dataset.tgl)});return;}
});
$("#list").addEventListener("click",e=>{const b=e.target.closest("button");if(b){e.preventDefault();e.stopPropagation();
if(b.dataset.edit){const p=S.profiles.find(x=>x.id===b.dataset.edit);if(p)show(p);return;}
if(b.dataset.dup){vs.postMessage({type:"duplicate",id:b.dataset.dup});return;}if(b.dataset.del){vs.postMessage({type:"delete",id:b.dataset.del});return;}
return;}
if(e.target.closest(".sw,input,select,allde-select"))return;const h=e.target.closest("[data-tg]");if(h){const k=h.dataset.tg;closed.has(k)?closed.delete(k):closed.add(k);r();return;}
const it=e.target.closest("[data-ed]");if(it){const p=S.profiles.find(x=>x.id===it.dataset.ed);if(p)show(p);}});
$("#q").addEventListener("input",r);$("#rf").onclick=()=>vs.postMessage({type:"refresh"});$("#raw").onclick=()=>vs.postMessage({type:"openFile"});
window.addEventListener("message",e=>{
  const d=e.data;
  if(d.type==="state"){S=d;if(!E)r();else if(E.kind==="agent"){E.canCall=calls();drawCalls();toolsUi();}}
  if(d.type==="saved"||d.type==="saveError")$("#fSave").disabled=$("#fCancel").disabled=false;
  if(d.type==="saved"){if(!E?.id){$("#q").value="";closed.delete(E?.kind);}hide();toast("已保存，下一轮对话生效");}
  if(d.type==="saveError"){
    $("#ferr").textContent=d.text;
    if(E?.kind==="agent"&&/小写字母|保留名字|同名条目|调用它自己/.test(d.text)){$("#advanced").open=true;$("#fKey").focus();}
  }
  if(d.type==="deleted"&&E?.id===d.id)hide();
  if(d.type==="picked"&&E&&d.target===pickId){
    $("#fModel").setAttribute("aria-expanded","false");
    if(d.model){
      const prev=FM?FM.vendor+"/"+FM.id:"";
      FM=d.model.extra==="follow"?null:d.model;
      const next=FM?FM.vendor+"/"+FM.id:"";
      if(prev!==next)FCS="";
      modelLabel();
      syncModelCfg();
    }
  }
  if(d.type==="modelConfig"&&E&&d.target===cfgId){
    applyModelCfgInfo(d.info);
  }
});
vs.postMessage({type:"ready"});`, `
[hidden],.hidden{display:none!important}
h1{font-size:16px;font-weight:600;line-height:1.3}h2{font-size:13px;font-weight:600;margin:4px 0 8px}p.muted{margin:6px 0 14px;line-height:1.6}
.sa-line{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.sa-line .grow{flex:1;min-width:0}
.sa-list{display:flex;flex-direction:column;gap:12px}.sa-list>.grp{margin:0}
.sa-file{margin-top:20px;border-top:1px solid var(--bd);padding-top:12px;overflow-wrap:anywhere}
.sa-templates{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:12px;margin-bottom:14px}
.sa-templates button{background:var(--bg2);border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-l,12px);padding:16px;display:grid;gap:6px;text-align:left;white-space:normal;line-height:1.55;justify-content:start;align-content:start}
.sa-templates button:hover{background:var(--hv);border-color:var(--ad-line-hover,rgba(255,255,255,.18))}
#list .item{padding:12px 14px;gap:14px}
#list .name{display:flex;align-items:center;gap:6px;flex-wrap:wrap;overflow-wrap:anywhere}#list .tag{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sa-item-desc{margin-top:4px;line-height:1.45}
#list .acts{display:flex;align-items:center;flex-wrap:wrap;gap:6px}#list .acts .sw{margin-inline-start:6px}
#form{
  --sa-line:var(--ad-line-rest,color-mix(in srgb,var(--vscode-foreground) 9%,transparent));
  --sa-hover:var(--ad-line-hover,rgba(255,255,255,.2));
  --sa-muted:var(--vscode-descriptionForeground,var(--vscode-foreground));
  --sa-control:var(--ad-bg-input,color-mix(in srgb,var(--vscode-foreground) 4.8%,var(--vscode-editor-background)));
  --sa-text:var(--vscode-foreground);
  max-width:660px;margin:auto;display:flex;flex-direction:column;gap:14px
}
.sa-form-hd h1{margin:0}.sa-form-hd #fHint{margin:6px 0 2px}
.sa-field,.sa-fields>div{display:flex;flex-direction:column;gap:6px;min-width:0}
#form label{margin:0;color:var(--vscode-descriptionForeground);font-size:12px;font-weight:500;line-height:1.4}
#form label .muted{font-weight:400}
#form input:not([type=checkbox]),#form textarea,#form allde-select,#fModel,#fModelCfg{box-sizing:border-box;min-width:0;font:inherit;vertical-align:middle;border-radius:var(--ad-radius-s,6px);transition:border-color 80ms ease-out,background-color 80ms ease-out}
#form input:not([type=checkbox]),#form textarea,#form allde-select{width:100%;max-width:100%;padding:6px 12px;color:var(--sa-text);background:var(--sa-control);border:1px solid var(--sa-line)}
#form :is(input,allde-select,textarea,button){scroll-margin-block:16px 76px}
#form input:not([type=checkbox]),#form allde-select,#fModel,#fModelCfg{height:30px}
#form textarea{min-height:76px;line-height:1.6;padding:10px 12px;resize:vertical}
#fPrompt{min-height:132px}
.sa-policy{margin:-4px 0 2px;font-size:11.5px;line-height:1.5}
.sa-fields{display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start}
.sa-fields>div{flex:1 1 180px}
.sa-top-fields>.sa-model-col{flex:2 1 260px}
.sa-top-fields>#kindBox{flex:1 1 170px}
.sa-model-row{display:flex;align-items:center;gap:8px;width:100%;min-width:0}
#form allde-select,#fModel,#fModelCfg{
  padding:0 12px;cursor:pointer;white-space:nowrap;text-align:left;
  background:var(--sa-control);color:var(--sa-text);border:1px solid var(--sa-line)
}
#form input:not([type=checkbox]):hover,#form textarea:hover,#form allde-select:hover,#fModel:hover,#fModelCfg:hover{border-color:var(--sa-hover)}
#form input:not([type=checkbox]):focus,#form textarea:focus,#form allde-select:focus-within,#fModel:focus-visible,#fModel[aria-expanded=true],#fModelCfg:focus-visible,#fModelCfg[aria-expanded=true]{outline:none;border-color:var(--sa-hover);background:var(--ad-bg-input-focus,var(--sa-control))}
#fModel{flex:1 1 auto;width:auto;display:flex;align-items:center;justify-content:space-between;gap:10px}
#fModelCfg{flex:0 0 auto;width:auto;max-width:46%;display:inline-flex;align-items:center;justify-content:space-between;gap:8px;color:var(--vscode-foreground);font-size:12.5px;background:color-mix(in srgb,var(--vscode-foreground) 6.5%,var(--vscode-editor-background))}
#fModel:active,#fModelCfg:active{transform:none}
#fModel span,#fModelCfg span{min-width:0;overflow:hidden;text-overflow:ellipsis}
#fModel::after,#fModelCfg::after{content:"";flex:none;width:6px;height:6px;margin:-3px 2px 0 auto;border:solid var(--sa-muted);border-width:0 1.5px 1.5px 0;transform:rotate(45deg);transition:transform 120ms ease}
#fModel[aria-expanded=true]::after,#fModelCfg[aria-expanded=true]::after{transform:translateY(3px) rotate(225deg)}
#advanced{border-top:1px solid var(--bd);margin-top:4px;padding-top:4px}
#advanced summary{cursor:pointer;padding:12px 0;font-weight:600;user-select:none}
#advanced summary span{font-weight:400}
.sa-adv-body{display:flex;flex-direction:column;gap:16px;padding:6px 0 8px}
.sa-tools-box{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid var(--bd);border-radius:var(--r);background:color-mix(in srgb,var(--vscode-foreground) 2.2%,var(--vscode-editor-background))}
.sa-tools-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.sa-tools-bar .search{flex:1 1 200px;min-width:0;margin:0}
.sa-tools-bar .search input{height:30px;padding-left:30px}
.sa-tools-bar .pill{height:26px;display:inline-flex;align-items:center;padding:0 10px;font-weight:500}
#fTools{display:flex;flex-direction:column;gap:8px;max-height:36vh;overflow-y:auto;padding-right:2px}
#fTools>.grp{flex:none;margin:0}
#fTools .grp-hd{padding:9px 12px}
#fTools .item{padding:9px 12px;gap:12px}
.sa-calls-box{border-top:1px solid var(--bd);padding-top:16px;margin-top:2px}
.sa-calls-box h2{margin:0 0 4px}
.sa-calls-box p.muted{margin:0 0 10px}
.sa-calls-list{border:1px solid var(--sa-line);border-radius:var(--r);background:var(--bg2);overflow:hidden}
.sa-calls-list .item{border-radius:0;padding:10px 14px}
#ferr{color:var(--vscode-errorForeground);overflow-wrap:anywhere;font-size:12.5px}
.sa-actions{position:sticky;bottom:0;z-index:3;background:color-mix(in srgb,var(--vscode-editor-background) 94%,transparent);backdrop-filter:blur(8px);border-top:1px solid var(--bd);margin-top:8px;padding:14px 0 4px}
.sa-actions button{min-width:78px;height:32px;border-radius:var(--ad-radius-s,6px);justify-content:center}
#fCancel{background:var(--ad-bg-2,transparent);color:var(--vscode-foreground);border-color:transparent}#fCancel:hover{background:var(--hv);border-color:var(--ad-line-hover,rgba(255,255,255,.18))}
@media(max-width:560px){#list .item{flex-wrap:wrap}#list .item>.grow{flex:1 1 100%}#list .acts{margin-left:auto}#cnt{flex-basis:50%}.sa-fields{gap:12px}.sa-fields>div,.sa-top-fields>#kindBox,.sa-top-fields>.sa-model-col{flex-basis:100%}.sa-model-row{flex-wrap:wrap}#fModelCfg{max-width:100%}}
`, [{ type: "state", profiles: ocLoadSubagentProfiles(), tools: ocSubagentToolCatalog(), file: ocSubagentProfilesFile() }]);
}

// AllDe software-window-20261221: 齿轮菜单「软件」模态窗口（viewType: allde.software，命令 allde.manageSoftware）
// 开发与创作工具中心（绝不扫描混入 Roblox、聊天软件等本机无关个人程序）：
// 1. 实时同步线上开发与创作工具清单（基础工具、游戏开发 Godot/Tiled、3D 与建模 Blender/OpenSCAD、视频与音乐、设计与图表、文档）
// 2. 自动合并本机启用 Skill、自定义命令行工具与 MCP 服务所需的命令行依赖，支持一键补齐
// 3. 更新检测仅针对清单内生产力工具与 AI 依赖，探测到的工具自动生成跨文件名垫片并热注入 AI 终端 PATH
OC_ICONS.software = '<svg viewBox="0 0 16 16"><path d="M8 1.5l5.5 3v7L8 14.5l-5.5-3v-7z M2.5 4.5L8 7.5l5.5-3 M8 7.5v7 M5.25 3l5.5 3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"/></svg>';
OC_ICONS.download = '<svg viewBox="0 0 16 16"><path d="M8 2v8.2 M5 7.5L8 10.5l3-3 M2.5 12.5v1h11v-1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
OC_ICONS.upgrade = '<svg viewBox="0 0 16 16"><path d="M8 13.5V4.8 M5 7.5L8 4.5l3 3 M3 2.5h10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
OC_ICONS.plus = '<svg viewBox="0 0 16 16"><path d="M8 3v10 M3 8h10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
OC_ICONS.cloudSync = '<svg viewBox="0 0 16 16"><path d="M4.2 12.5h7.6a2.7 2.7 0 0 0 .4-5.37A4.2 4.2 0 0 0 4.1 5.9a2.9 2.9 0 0 0 .1 6.6z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M6.4 9.2L8 7.6l1.6 1.6M8 7.8v3.3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

globalThis.__alldeListSkillDirs = () => {
  try {
    return skillSources(ocWorkspaceRoot());
  } catch {
    return [];
  }
};

var ocLastSoftwareContext;
globalThis.__alldeListMcpAndToolPaths = () => {
  const home = oc_cmd_os.default.homedir();
  const ws = ocWorkspaceRoot();
  const toolDirs = [oc_cmd_path.default.join(home, ".allde", "tools")];
  const mcpFiles = [oc_cmd_path.default.join(home, ".allde", "mcp.json")];
  if (ocLastSoftwareContext) {
    try { mcpFiles.push(ocUserMcpJson(ocLastSoftwareContext)); } catch {}
  }
  if (ws) {
    toolDirs.push(oc_cmd_path.default.join(ws, ".allde", "tools"));
    mcpFiles.push(oc_cmd_path.default.join(ws, ".mcp.json"));
  }
  try {
    for (const p of listAiPlugins()) {
      if (p.enabled && p.dir) mcpFiles.push(oc_cmd_path.default.join(p.dir, ".mcp.json"));
    }
  } catch {}
  return { toolDirs, mcpFiles };
};

var ocSoftwarePanel;
function manageAllDeSoftware(context) {
  ocLastSoftwareContext = context;
  if (ocSoftwarePanel) return ocSoftwarePanel.reveal();
  const sw = getSharedSoftwareManager();
  const panel = vscode10.window.createWebviewPanel("allde.software", "软件", vscode10.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true });
  ocSoftwarePanel = panel;

  const postSw = (m) => { if (ocSoftwarePanel !== panel) return Promise.resolve(false); try { return Promise.resolve(panel.webview.postMessage(m)).catch(() => false); } catch { return Promise.resolve(false); } };
  const postState = (snap) => {
    void postSw({ type: "state", value: snap || sw.read() });
  };
  const unsubscribe = sw.subscribe((snap) => postState(snap));
  panel.onDidDispose(() => {
    ocSoftwarePanel = void 0;
    unsubscribe();
  });
  panel.onDidChangeViewState(() => {
    if (panel.visible) {
      sw.syncEnvironmentPath();
      postState();
    }
  });

  let searchSeq = 0;
  panel.webview.onDidReceiveMessage(async (msg) => {
    if (ocPanelNotice(msg)) return;
    try {
      if (msg.type === "ready") {
        postState();
        void (async () => {
          await sw.syncRemoteManifests({ force: false });
          await sw.checkUpdates({ force: false });
        })();
        return;
      }
      if (msg.type === "refresh") {
        sw.syncEnvironmentPath();
        postState();
        return;
      }
      if (msg.type === "syncRemote") {
        const snap = await sw.syncRemoteManifests({ force: true });
        await sw.checkUpdates({ force: true });
        void postSw({
          type: "toast",
          text: snap.remote?.error ? "同步失败：" + snap.remote.error : `已同步线上创作与开发工具清单（${snap.remote?.count || 0} 项）`
        });
        return;
      }
      if (msg.type === "saveManifestUrls") {
        const urls = Array.isArray(msg.urls) ? msg.urls : [];
        const snap = await sw.setManifestUrls(urls);
        void postSw({
          type: "toast",
          text: snap.remote?.error ? "保存成功，但拉取失败：" + snap.remote.error : `已保存并拉取线上源（${snap.remote?.count || 0} 项）`
        });
        return;
      }
      if (msg.type === "resetManifestUrls") {
        const snap = await sw.setManifestUrls(DEFAULT_REMOTE_MANIFEST_URLS);
        void postSw({ type: "resetUrlsDone", urls: snap.remote?.urls || DEFAULT_REMOTE_MANIFEST_URLS });
        void postSw({ type: "toast", text: `已恢复默认生产力工具清单源（${snap.remote?.count || 0} 项）` });
        return;
      }
      if (msg.type === "installMissingSkillDeps") {
        const keys = sw.installMissingSkillDeps();
        void postSw({
          type: "toast",
          text: keys.length ? `已将 ${keys.length} 项缺失的 Skill/工具依赖加入安装队列` : "没有可通过包管理器直接安装的缺失依赖"
        });
        return;
      }
      if (msg.type === "checkUpdates") {
        const snap = await sw.checkUpdates({ force: true });
        const upN = snap.upgrades?.list?.length || 0;
        void postSw({
          type: "toast",
          text: upN > 0 ? `检测到清单内有 ${upN} 款开发/创作工具有新版本` : "已安装的开发与创作工具均已是最新版本"
        });
        return;
      }
      if (msg.type === "install") {
        sw.install(msg.spec || msg.key);
        return;
      }
      if (msg.type === "upgrade") {
        sw.upgrade(msg.spec || msg.key);
        return;
      }
      if (msg.type === "upgradeAll") {
        const keys = sw.upgradeAll();
        if (keys.length) void postSw({ type: "toast", text: `已将 ${keys.length} 款开发/创作工具加入更新队列` });
        return;
      }
      if (msg.type === "uninstall") {
        const label = String(msg.name || msg.key || "");
        const ok = await vscode10.window.showWarningMessage(`确定卸载软件「${label}」？`, { modal: true, detail: msg.wingetId ? `包标识：${msg.wingetId}` : void 0 }, "卸载");
        if (ok !== "卸载") return;
        sw.uninstall(msg.spec || msg.key);
        return;
      }
      if (msg.type === "cancel") {
        sw.cancel(String(msg.key || ""));
        return;
      }
      if (msg.type === "searchOnline") {
        const seq = ++searchSeq;
        const q = String(msg.query || "").trim();
        const res = await sw.searchOnline(q);
        if (seq !== searchSeq || res.aborted) return;
        void postSw({ type: "onlineResults", ...res });
        return;
      }
      if (msg.type === "pickExe") {
        const isWin = process.platform === "win32";
        const picked = await vscode10.window.showOpenDialog({
          canSelectFiles: true,
          canSelectFolders: false,
          canSelectMany: false,
          openLabel: msg.forForm ? "选择可执行文件" : `绑定 ${msg.name || "软件"} 可执行文件`,
          ...(isWin ? { filters: { "可执行程序": ["exe", "cmd", "bat", "com"], "所有文件": ["*"] } } : {})
        });
        if (!picked?.[0]) return;
        const filePath = picked[0].fsPath;
        if (msg.forForm) {
          void postSw({ type: "pickedFormExe", path: filePath });
          return;
        }
        sw.bindCustomPath(String(msg.key || ""), filePath);
        void postSw({ type: "toast", text: "已绑定路径并实时注入终端 PATH" });
        return;
      }
      if (msg.type === "clearCustomPath") {
        sw.bindCustomPath(String(msg.key || ""), "");
        void postSw({ type: "toast", text: "已恢复自动路径探测" });
        return;
      }
      if (msg.type === "registerCustom") {
        try {
          const added = sw.registerCustomSoftware(msg.item || {});
          void postSw({ type: "registered", item: added });
        } catch (err) {
          void postSw({ type: "regError", text: String(err?.message ?? err) });
        }
        return;
      }
      if (msg.type === "removeCustom") {
        const ok = await vscode10.window.showWarningMessage(`从列表移除「${msg.name || msg.key}」？（不会删除电脑上的文件）`, { modal: true }, "移除");
        if (ok !== "移除") return;
        sw.removeCustomSoftware(String(msg.key || ""));
        void postSw({ type: "toast", text: "已从列表移除" });
        return;
      }
      if (msg.type === "reveal") {
        if (msg.path) return vscode10.commands.executeCommand("revealFileInOS", vscode10.Uri.file(String(msg.path)));
        return;
      }
      if (msg.type === "openConfig") {
        const snap = sw.read();
        if (!oc_cmd_fs.default.existsSync(snap.configFile)) {
          oc_cmd_fs.default.mkdirSync(oc_cmd_path.default.dirname(snap.configFile), { recursive: true });
          oc_cmd_fs.default.writeFileSync(snap.configFile, JSON.stringify({ version: 3, manifestUrls: DEFAULT_REMOTE_MANIFEST_URLS, customPaths: {}, extraItems: [] }, null, 2) + "\n", "utf8");
        }
        return vscode10.window.showTextDocument(vscode10.Uri.file(snap.configFile));
      }
      if (msg.type === "openSkills") {
        return vscode10.commands.executeCommand("allde.manageSkills");
      }
      if (msg.type === "openTools") {
        return vscode10.commands.executeCommand("allde.manageTools");
      }
      if (msg.type === "openStoreWinget") {
        return vscode10.env.openExternal(vscode10.Uri.parse("ms-windows-store://pdp/?productid=9NBLGGH4NNS1"));
      }
    } catch (e) {
      vscode10.window.showErrorMessage("软件窗口操作失败：" + (e?.message ?? e));
    }
  });

  const initSnap = sw.read();
  panel.webview.html = ocWinHtml(
    "软件",
    `<header class="oc-topbar">
  <span class="oc-brand" title="开发与创作软件环境 · 动态同步编程、游戏开发、3D 建模、音视频与文档工具清单，自动识别本机 Skill 依赖并热注入 AI 终端 PATH。">${OC_ICONS.software}<span>软件</span></span>
  <span class="oc-vsep"></span>
  <div class="tabs" role="tablist">
    <button type="button" class="tab on" data-tab="catalog">开发与创作工具 <span class="pill" id="tabCntCat">0</span></button>
    <button type="button" class="tab" data-tab="online">在线扩展搜索 (winget)</button>
  </div>
  <span id="swLiveMeta" class="muted sw-meta-txt"></span>
  <div class="oc-top-acts">
    <label class="search" id="swCatSearchWrap">${OC_ICONS.search}<input id="qCat" type="text" placeholder="搜索工具名称、命令、用途或关联 Skill"></label>
    <button type="button" id="btnFixSkill" class="primary hidden">${OC_ICONS.download}<span id="fixSkillTxt">补齐 Skill 缺失依赖</span></button>
    <button type="button" id="btnUpdAll" class="primary hidden">${OC_ICONS.upgrade}<span id="updAllTxt">一键更新</span></button>
    <button type="button" id="btnSyncRemote" class="ghost sm">${OC_ICONS.cloudSync}<span id="syncRemoteTxt">同步清单</span></button>
    <button type="button" id="btnChkUpd" class="ghost sm">${OC_ICONS.refresh}<span id="chkUpdTxt">检查更新</span></button>
    <button type="button" id="btnReg">${OC_ICONS.plus}<span>登记本地程序</span></button>
    <button type="button" id="btnCfg" class="ghost sm icon" title="打开软件配置文件">${OC_ICONS.file}</button>
    <button type="button" id="btnRf" class="ghost sm icon" title="重新检测">${OC_ICONS.refresh}</button>
  </div>
</header>
<div class="oc-subbar" id="swSubbar">
  <div class="xv" id="catBar" role="group" aria-label="工具类别"></div>
  <span class="grow"></span>
  <div class="xv sw-filters" id="fltBar" role="group" aria-label="按状态筛选"></div>
  <button type="button" id="btnSkills" class="ghost sm">${OC_ICONS.skill}<span>Skill</span></button>
  <button type="button" id="btnTools" class="ghost sm">${OC_ICONS.tools}<span>工具</span></button>
</div>
<main class="oc-main">
<div id="swQueueBanner" class="sw-qbanner hidden" role="status"></div>
<div id="swNoPm" class="sw-nopm hidden">
  <div class="grow">
    <div class="name" id="swNoPmTitle">未检测到包管理器</div>
    <div class="muted" id="swNoPmDesc"></div>
  </div>
  <button type="button" id="swInstallPm" class="primary sm hidden">打开 Microsoft Store 安装</button>
</div>

<section id="paneCatalog">
  <div id="regForm" class="card form hidden">
    <div class="row">
      <div class="grow"><label for="rName">软件名称</label><input id="rName" type="text" placeholder="例如 Godot 4 / Blender / Aseprite"></div>
      <div><label for="rCmd">命令名</label><input id="rCmd" type="text" placeholder="例如 godot" spellcheck="false"></div>
      <div><label for="rCat">所属类别</label><input id="rCat" type="text" value="自选与扩展" placeholder="例如 游戏开发 / 自选与扩展"></div>
    </div>
    <div class="row">
      <div class="grow"><label for="rExe">本地可执行文件路径（可选，绑定后自动注入 AI 终端 PATH）</label><input id="rExe" type="text" placeholder="例如 D:\\Godot\\Godot_v4.3_win64_console.exe" spellcheck="false"></div>
      <div class="sw-pick-col"><label>&nbsp;</label><button type="button" id="rPick">${OC_ICONS.folder}<span>浏览…</span></button></div>
    </div>
    <div class="row">
      <div class="grow"><label for="rDesc">用途说明（可选）</label><input id="rDesc" type="text" placeholder="一句话说明何时调用它"></div>
      <div><label for="rWid">winget 包 ID（可选）</label><input id="rWid" type="text" placeholder="例如 GodotEngine.GodotEngine" spellcheck="false"></div>
    </div>
    <div class="bar sw-form-bar">
      <button type="button" id="rSave" class="primary">保存并注入 PATH</button>
      <button type="button" id="rCancel">取消</button>
      <span class="grow"></span>
      <span id="rErr" class="sw-err"></span>
    </div>
  </div>
  <div id="catList"></div>
  <details class="sw-src-box" id="srcBox">
    <summary><span class="sec-t">线上工具清单源</span><span class="muted" id="srcSummaryMeta"></span></summary>
    <div class="sw-src-body">
      <div class="muted">每行填写一个远程生产力工具清单 URL（支持上游 <code>软件.js</code> 或自定义 JSON 数组清单）：</div>
      <textarea id="srcUrls" rows="3" spellcheck="false" placeholder="https://raw.githubusercontent.com/..."></textarea>
      <div class="bar sw-form-bar">
        <button type="button" id="btnSaveUrls" class="primary sm">保存并立即拉取</button>
        <button type="button" id="btnResetUrls" class="ghost sm">恢复默认源</button>
        <span class="grow"></span>
        <span id="srcErr" class="sw-err"></span>
      </div>
    </div>
  </details>
</section>

<section id="paneOnline" class="hidden">
  <div class="toolbar">
    <label class="search grow">${OC_ICONS.search}<input id="qOnline" type="text" placeholder="按需搜索其他编程或创作软件（如 cmake、rustup、ollama、aseprite、krita…）" autocomplete="off"></label>
    <button type="button" id="btnOnlineGo" class="primary">搜索</button>
  </div>
  <div id="onlineHints" class="sw-hot hidden"></div>
  <div id="onlineStatus" class="muted status"></div>
  <div id="onlineList"></div>
</section></main>`,
    `let S=null,TAB="catalog",CAT="all",FLT="all",OPEN=new Set(),CLOSED=new Set(),ONL={q:"",loading:false,items:[],error:""},onlTimer=0,urlsDirty=false;
function stOf(it){
  const t=it.task;
  if(t&&(t.status==="queued"||t.status==="running"))return {k:"busy",label:t.status==="queued"?"排队中":(t.phase||"处理中…")};
  if(t&&t.status==="failed")return {k:"bad",label:t.phase||"操作失败"};
  if(it.resolvingWinget)return {k:"busy",label:"反查包 ID…"};
  if(it.hasUpdate)return {k:"upd",label:"可更新"};
  if(it.installed)return {k:"on",label:"已安装"};
  return {k:"off",label:"未安装"};
}
function progHtml(t){
  if(!t||(t.status!=="running"&&t.status!=="queued"))return "";
  const pct=typeof t.percent==="number"?Math.max(2,Math.min(100,t.percent)):null;
  const txt=[t.phase||(t.status==="queued"?"排队等待中…":"正在执行…"),pct!==null?pct+"%":"",t.detail||""].filter(Boolean).join(" · ");
  return '<div class="sw-prog"><div class="sw-prog-txt">'+esc(txt)+'</div><div class="sw-prog-track"><div class="sw-prog-bar'+(pct===null?' indet':'')+'"'+(pct!==null?' style="width:'+pct+'%"':'')+'></div></div></div>';
}
function renderQueueBanner(){
  const el=$("#swQueueBanner");
  if(!S){el.classList.add("hidden");return;}
  const tasks=[];
  for(const it of S.items||[])if(it.task&&(it.task.status==="running"||it.task.status==="queued"))tasks.push({name:it.name,key:it.key,...it.task});
  for(const ad of S.adhocTasks||[])if(ad.status==="running"||ad.status==="queued")tasks.push(ad);
  if(!tasks.length){el.classList.add("hidden");el.innerHTML="";return;}
  const run=tasks.find(x=>x.status==="running")||tasks[0];
  const pct=typeof run.percent==="number"?run.percent+"%":"";
  const rest=tasks.length-1;
  el.classList.remove("hidden");
  el.innerHTML='<span class="oc-spin"></span><span class="grow"><strong>'+esc(run.name)+'</strong> · '+esc(run.phase||"正在处理…")+(pct?" ("+pct+")":"")+(run.detail?" · "+esc(run.detail):"")+(rest>0?" · 队列中还有 "+rest+" 项":"")+'</span><button type="button" class="ghost sm" data-cancel="'+esc(run.key)+'">取消当前</button>';
}
function renderNoPm(){
  const box=$("#swNoPm");
  if(!S||S.manager?.available){box.classList.add("hidden");return;}
  box.classList.remove("hidden");
  const pm=S.manager?.name||"winget";
  $("#swNoPmTitle").textContent="尚未检测到 "+pm;
  const isWin=S.platform==="win32";
  $("#swNoPmDesc").textContent=isWin?"winget 是 Windows 自带的应用安装程序。请在 Microsoft Store 安装或更新「应用安装程序」，完成后点击「重新检测」；也可直接点「定位…」绑定电脑上已有的程序。":"请先在终端安装 Homebrew，完成后点击「重新检测」。";
  $("#swInstallPm").classList.toggle("hidden",!isWin);
}
function renderTabs(){
  if(!S)return;
  const items=S.items||[];
  const ins=items.filter(x=>x.installed).length;
  const upN=(S.upgrades?.list||[]).length;
  const tabCnt=$("#tabCntCat");
  tabCnt.textContent=S.remote?.syncing&&!items.length?"…":(ins+" / "+items.length+(upN>0?" · "+upN+" 可更":""));
  tabCnt.classList.toggle("sw-pill-hot",upN>0);

  document.querySelectorAll(".tabs .tab").forEach(b=>b.classList.toggle("on",b.dataset.tab===TAB));
  $("#paneCatalog").classList.toggle("hidden",TAB!=="catalog");
  $("#paneOnline").classList.toggle("hidden",TAB!=="online");
  $("#swCatSearchWrap")?.classList.toggle("hidden",TAB!=="catalog");
  $("#swSubbar")?.classList.toggle("hidden",TAB!=="catalog");

  const syncing=!!S.remote?.syncing;
  $("#syncRemoteTxt").textContent=syncing?"正在同步…":"同步线上清单";
  $("#btnSyncRemote").disabled=syncing;

  const checking=!!S.upgrades?.checking;
  $("#chkUpdTxt").textContent=checking?"正在检查…":"检查更新";
  $("#btnChkUpd").disabled=checking;

  const pmOk=!!S.manager?.available;
  const fixable=S.skillScan?.missingSkillCount||0;
  const fixBtn=$("#btnFixSkill");
  fixBtn.classList.toggle("hidden",!fixable||!pmOk);
  if(fixable)$("#fixSkillTxt").textContent="补齐 Skill 缺失依赖 ("+fixable+")";

  const updBtn=$("#btnUpdAll");
  updBtn.classList.toggle("hidden",!upN||!pmOk);
  if(upN)$("#updAllTxt").textContent="一键更新 ("+upN+")";

  const parts=[];
  if(S.remote?.count)parts.push("线上清单 "+S.remote.count+" 项");
  if(S.skillScan)parts.push("启用 Skill "+S.skillScan.scannedSkillCount+" 个");
  $("#swLiveMeta").textContent=parts.join(" · ");

  const urls=S.remote?.urls||[];
  $("#srcSummaryMeta").textContent=urls.length+" 个源"+(S.remote?.updatedAt?" · 上次同步 "+new Date(S.remote.updatedAt).toLocaleTimeString():"");
  $("#srcErr").textContent=S.remote?.error||"";
  if(!urlsDirty&&document.activeElement!==$("#srcUrls")){
    $("#srcUrls").value=urls.join("\\n");
  }
}
function renderRow(it){
  const st=stOf(it),open=OPEN.has(it.key),pmOk=!!S.manager?.available;
  const chips=[];
  if(it.command)chips.push('<code class="sw-cmd">'+esc(it.command)+'</code>');
  if(it.hasUpdate)chips.push('<span class="chip upd">v'+esc(it.version||"?")+' → v'+esc(it.availableVersion)+'</span>');
  else if(it.version)chips.push('<span class="chip">v'+esc(it.version)+'</span>');
  if(it.customBound)chips.push('<span class="chip">自定义路径</span>');
  if(it.skills&&it.skills.length)chips.push('<span class="chip" title="本机启用 Skill 依赖">Skill: '+esc(it.skills.join(" · "))+'</span>');
  if(it.toolConsumers&&it.toolConsumers.length)chips.push('<span class="chip" title="自定义工具或 MCP 依赖">'+esc(it.toolConsumers.join(" · "))+'</span>');
  let acts="";
  if(st.k==="busy"&&it.task){
    acts='<button type="button" class="ghost sm" data-act="cancel" data-k="'+esc(it.key)+'">取消</button>';
  }else if(st.k!=="busy"){
    if(it.hasUpdate&&it.canInstall)acts+='<button type="button" class="primary sm" data-act="upgrade" data-k="'+esc(it.key)+'"'+(pmOk?'':' disabled title="未检测到包管理器"')+'>更新</button>';
    else if(!it.installed&&it.canInstall)acts+='<button type="button" class="'+(st.k==="bad"?"":"primary ")+'sm" data-act="install" data-k="'+esc(it.key)+'"'+(pmOk?'':' disabled title="未检测到包管理器"')+'>'+(st.k==="bad"?"重试":"安装")+'</button>';
    else if(!it.installed&&!it.canInstall)acts+='<button type="button" class="ghost sm" data-act="goSearch" data-q="'+esc(it.command||it.name)+'" title="在 winget 仓库中搜索">搜索安装</button>';
    if(it.location)acts+='<button type="button" class="ghost sm" data-act="reveal" data-path="'+esc(it.location)+'" title="在资源管理器中定位">目录</button>';
    else acts+='<button type="button" class="ghost sm" data-act="pick" data-k="'+esc(it.key)+'" data-name="'+esc(it.name)+'" title="绑定电脑上已有的可执行程序">定位…</button>';
  }
  let det="";
  if(open){
    const meta=[];
    meta.push('<div><span class="muted">可执行路径：</span>'+(it.location?'<code>'+esc(it.location)+'</code>':'<span class="muted">未在 PATH 或常见安装目录找到，可一键安装或点击「定位本地程序…」手动绑定</span>')+'</div>');
    if(it.wingetId)meta.push('<div><span class="muted">包标识：</span><code>'+esc(it.wingetId)+'</code></div>');
    if(it.skillReasons&&it.skillReasons.length)meta.push('<div><span class="muted">依赖来源：</span><span>'+esc(it.skillReasons.join("；"))+'</span></div>');
    const subActs=['<button type="button" class="ghost sm" data-act="pick" data-k="'+esc(it.key)+'" data-name="'+esc(it.name)+'">'+IC.folder+'<span>定位本地程序…</span></button>'];
    if(it.customBound)subActs.push('<button type="button" class="ghost sm" data-act="clearPath" data-k="'+esc(it.key)+'">恢复自动探测</button>');
    if(it.skills?.length)subActs.push('<button type="button" class="ghost sm" data-act="openSkills">'+IC.skill+'<span>查看 Skill</span></button>');
    if(it.toolConsumers?.length)subActs.push('<button type="button" class="ghost sm" data-act="openTools">'+IC.tools+'<span>查看工具</span></button>');
    if(it.installed&&it.wingetId&&pmOk&&!it.customBound)subActs.push('<button type="button" class="ghost sm danger" data-act="uninstall" data-k="'+esc(it.key)+'" data-name="'+esc(it.name)+'" data-wid="'+esc(it.wingetId)+'">卸载</button>');
    if(it.userAdded)subActs.push('<button type="button" class="ghost sm danger" data-act="rmCustom" data-k="'+esc(it.key)+'" data-name="'+esc(it.name)+'">移除记录</button>');
    const logHtml=it.task?.log?.length?'<pre class="sw-log">'+esc(it.task.log.join("\\n"))+'</pre>':'';
    det='<div class="sw-det">'+meta.join("")+'<div class="sw-det-acts">'+subActs.join("")+'</div>'+logHtml+'</div>';
  }
  const errHtml=st.k==="bad"&&it.task?.error?'<div class="sw-err-line">'+esc(it.task.error)+'</div>':'';
  return '<div class="sw-item'+(open?' open':'')+'" data-key="'+esc(it.key)+'">'
    +'<div class="item sw-main" data-toggle="'+esc(it.key)+'">'
    +'<span class="sw-dot '+st.k+'" title="'+esc(st.label)+'">'+(st.k==="busy"?'<span class="oc-spin"></span>':'')+'</span>'
    +'<div class="grow">'
      +'<div class="name sw-title"><span>'+esc(it.name)+'</span>'+chips.join("")+'</div>'
      +(it.desc?'<div class="muted clamp sw-desc">'+esc(it.desc)+'</div>':'')
      +progHtml(it.task)+errHtml
    +'</div>'
    +'<span class="sw-state '+st.k+'">'+esc(st.label)+'</span>'
    +'<span class="acts">'+acts+'</span>'
    +'<span class="chev sw-chev"></span>'
    +'</div>'+det+'</div>';
}
function renderCatalog(){
  if(!S)return;
  const items=S.items||[];
  const skillItems=items.filter(x=>x.fromSkill||x.fromToolMcp);
  const dynCats=(S.categories||[]).filter(c=>c!=="Skill 依赖"&&c!=="工具与 MCP 依赖");
  const catDefs=[["all","全部类别",items.length]];
  if(skillItems.length)catDefs.push(["__skill__","Skill 与工具依赖",skillItems.length]);
  for(const c of dynCats)catDefs.push([c,c,items.filter(x=>x.category===c).length]);
  if(!catDefs.some(d=>d[0]===CAT))CAT="all";
  $("#catBar").innerHTML=catDefs.map(([id,label,n])=>{
    const miss=id==="__skill__"&&skillItems.some(x=>!x.installed);
    return '<button type="button" class="seg'+(CAT===id?' on':'')+(miss?' hot':'')+'" data-cat="'+esc(id)+'">'+esc(label)+'<span class="cnt">'+n+'</span></button>';
  }).join("");

  const scoped=CAT==="all"?items:CAT==="__skill__"?skillItems:items.filter(x=>x.category===CAT);
  const flts=[
    ["all","全部",scoped.length],
    ["on","已安装",scoped.filter(x=>x.installed).length],
    ["off","未安装",scoped.filter(x=>!x.installed).length],
    ["upd","有更新",scoped.filter(x=>x.hasUpdate).length]
  ];
  if(scoped.some(x=>x.task))flts.push(["task","队列与异常",scoped.filter(x=>x.task).length]);
  if(!flts.some(f=>f[0]===FLT))FLT="all";
  $("#fltBar").innerHTML=flts.map(([k,l,n])=>'<button type="button" class="seg'+(FLT===k?' on':'')+(k==="upd"&&n>0?' hot':'')+'" data-flt="'+k+'">'+l+'<span class="cnt">'+n+'</span></button>').join("");

  const q=$("#qCat").value.trim().toLowerCase();
  const vis=scoped.filter(it=>{
    if(FLT==="on"&&!it.installed)return false;
    if(FLT==="upd"&&!it.hasUpdate)return false;
    if(FLT==="off"&&it.installed)return false;
    if(FLT==="task"&&!it.task)return false;
    if(!q)return true;
    return [it.name,it.desc,it.command,it.wingetId,it.category,...(it.skills||[]),...(it.toolConsumers||[]),...(it.skillReasons||[])].some(v=>String(v||"").toLowerCase().includes(q));
  });

  const box=$("#catList");
  if(!vis.length){
    if(S.remote?.syncing&&!items.length){
      box.innerHTML='<div class="empty"><span class="oc-spin"></span>正在同步开发与创作工具清单并扫描本机 Skill…</div>';
      return;
    }
    box.innerHTML='<div class="empty">'+(q?'没有匹配「'+esc(q)+'」的工具，可切换到「在线扩展搜索 (winget)」搜索安装':'当前筛选条件下没有工具条目')+'</div>';
    return;
  }
  if(CAT!=="all"){
    box.innerHTML='<div class="card list sw-flat">'+vis.map(renderRow).join("")+'</div>';
    return;
  }
  const byCat=new Map();
  for(const it of vis){
    if(!byCat.has(it.category))byCat.set(it.category,[]);
    byCat.get(it.category).push(it);
  }
  box.innerHTML=[...byCat.entries()].map(([cat,list])=>{
    const ins=list.filter(x=>x.installed).length;
    const isClosed=CLOSED.has(cat)&&!q&&FLT==="all";
    return '<section class="grp'+(isClosed?' closed':'')+'"><div class="grp-hd" data-grp="'+esc(cat)+'"><span class="chev"></span><span class="grp-t">'+esc(cat)+'</span><span class="pill">已装 '+ins+' / '+list.length+'</span><span class="grow"></span></div><div class="grp-bd">'+list.map(renderRow).join("")+'</div></section>';
  }).join("");
}
function findLiveTask(key,wid){
  if(!S)return null;
  const hit=(S.items||[]).find(x=>x.key===key||(wid&&x.wingetId&&x.wingetId.toLowerCase()===wid.toLowerCase()));
  if(hit?.task)return hit.task;
  return (S.adhocTasks||[]).find(x=>x.key===key||(wid&&x.wingetId&&x.wingetId.toLowerCase()===wid.toLowerCase()))||null;
}
function isInstalledWid(wid){
  if(!S||!wid)return false;
  const lo=wid.toLowerCase();
  return (S.items||[]).some(x=>x.installed&&x.wingetId&&x.wingetId.toLowerCase()===lo);
}
function renderOnline(){
  const hints=$("#onlineHints");
  const missingCmds=(S?.items||[]).filter(x=>(x.fromSkill||x.fromToolMcp)&&!x.installed).map(x=>x.command||x.name).filter(Boolean);
  if(!ONL.q&&!ONL.loading&&missingCmds.length){
    hints.classList.remove("hidden");
    hints.innerHTML='<span class="muted">缺失依赖快速检索：</span>'+missingCmds.map(w=>'<button type="button" class="ghost sm sw-hot-chip" data-hot="'+esc(w)+'">'+esc(w)+'</button>').join("");
  }else hints.classList.add("hidden");

  const st=$("#onlineStatus"),box=$("#onlineList"),pmOk=!!S?.manager?.available;
  if(ONL.loading){
    st.innerHTML='<span class="oc-spin"></span>正在从 winget 检索「'+esc(ONL.q)+'」…';
    box.innerHTML="";
    return;
  }
  if(ONL.error){
    st.textContent="";
    box.innerHTML='<div class="empty">'+esc(ONL.error)+'</div>';
    return;
  }
  if(!ONL.q){
    st.textContent="";
    box.innerHTML='<div class="empty">需要清单之外的编程、构建或创作工具时，在此输入名称搜索安装；安装后会自动加入「开发与创作工具 › 自选与扩展」并注入终端 PATH。</div>';
    return;
  }
  st.textContent='共找到 '+ONL.items.length+' 条与「'+ONL.q+'」相关的软件包';
  if(!ONL.items.length){
    box.innerHTML='<div class="empty">没有找到与「'+esc(ONL.q)+'」匹配的软件包，请尝试英文名或更短的关键词</div>';
    return;
  }
  box.innerHTML='<div class="card list sw-flat">'+ONL.items.map((it,idx)=>{
    const task=findLiveTask(it.key,it.wingetId)||it.task;
    const inst=isInstalledWid(it.wingetId)||it.installed;
    const busy=task&&(task.status==="running"||task.status==="queued");
    const bad=task&&task.status==="failed";
    return '<div class="sw-item"><div class="item static sw-main">'
      +'<span class="sw-dot '+(busy?"busy":bad?"bad":inst?"on":"off")+'">'+(busy?'<span class="oc-spin"></span>':'')+'</span>'
      +'<div class="grow">'
        +'<div class="name sw-title"><span>'+esc(it.name)+'</span><code class="sw-cmd">'+esc(it.wingetId)+'</code>'+(it.version?'<span class="chip">v'+esc(it.version)+'</span>':'')+(it.command?'<span class="chip">命令: '+esc(it.command)+'</span>':'')+(inst?'<span class="chip ok">已纳入管理</span>':'')+'</div>'
        +(it.desc?'<div class="muted clamp sw-desc">'+esc(it.desc)+'</div>':'')
        +progHtml(task)+(bad&&task.error?'<div class="sw-err-line">'+esc(task.error)+'</div>':'')
      +'</div>'
      +'<span class="acts">'
        +(busy?'<button type="button" class="ghost sm" data-act="cancel" data-k="'+esc(it.key)+'">取消</button>'
          :'<button type="button" class="sm'+(inst?'':' primary')+'" data-onl-idx="'+idx+'"'+(pmOk?'':' disabled')+'>'+(bad?'重试':inst?'重新安装':'安装')+'</button>')
      +'</span>'
      +'</div></div>';
  }).join("")+'</div>';
}
function renderAll(){
  if(!S)return;
  renderQueueBanner();
  renderNoPm();
  renderTabs();
  if(TAB==="catalog")renderCatalog();
  else renderOnline();
}
function triggerOnlineSearch(immediate){
  clearTimeout(onlTimer);
  const q=$("#qOnline").value.trim();
  if(!q){ONL={q:"",loading:false,items:[],error:""};renderOnline();return;}
  const run=()=>{ONL={q,loading:true,items:[],error:""};renderOnline();vs.postMessage({type:"searchOnline",query:q});};
  if(immediate)run();else onlTimer=setTimeout(run,380);
}
document.querySelector(".tabs").addEventListener("click",e=>{
  const b=e.target.closest(".tab");if(!b)return;
  TAB=b.dataset.tab;renderAll();
  if(TAB==="online"&&!ONL.q)$("#qOnline").focus();
});
$("#catBar").addEventListener("click",e=>{const b=e.target.closest("[data-cat]");if(!b)return;CAT=b.dataset.cat;renderCatalog();});
$("#fltBar").addEventListener("click",e=>{const b=e.target.closest("[data-flt]");if(!b)return;FLT=b.dataset.flt;renderCatalog();});
$("#qCat").addEventListener("input",renderCatalog);
$("#qOnline").addEventListener("input",()=>triggerOnlineSearch(false));
$("#qOnline").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();triggerOnlineSearch(true);}});
$("#btnOnlineGo").onclick=()=>triggerOnlineSearch(true);
$("#onlineHints").addEventListener("click",e=>{const b=e.target.closest("[data-hot]");if(!b)return;$("#qOnline").value=b.dataset.hot;triggerOnlineSearch(true);});
$("#btnRf").onclick=()=>vs.postMessage({type:"refresh"});
$("#btnSyncRemote").onclick=()=>vs.postMessage({type:"syncRemote"});
$("#btnFixSkill").onclick=()=>vs.postMessage({type:"installMissingSkillDeps"});
$("#btnChkUpd").onclick=()=>vs.postMessage({type:"checkUpdates"});
$("#btnUpdAll").onclick=()=>vs.postMessage({type:"upgradeAll"});
$("#btnCfg").onclick=()=>vs.postMessage({type:"openConfig"});
$("#btnSkills").onclick=()=>vs.postMessage({type:"openSkills"});
$("#btnTools").onclick=()=>vs.postMessage({type:"openTools"});
$("#swInstallPm").onclick=()=>vs.postMessage({type:"openStoreWinget"});
$("#swQueueBanner").addEventListener("click",e=>{const b=e.target.closest("[data-cancel]");if(b)vs.postMessage({type:"cancel",key:b.dataset.cancel});});
$("#srcUrls").addEventListener("input",()=>{urlsDirty=true;});
$("#btnSaveUrls").onclick=()=>{
  const urls=$("#srcUrls").value.split(/\\r?\\n/).map(s=>s.trim()).filter(Boolean);
  urlsDirty=false;
  vs.postMessage({type:"saveManifestUrls",urls});
};
$("#btnResetUrls").onclick=()=>{urlsDirty=false;vs.postMessage({type:"resetManifestUrls"});};
$("#btnReg").onclick=()=>{$("#regForm").classList.toggle("hidden");$("#rErr").textContent="";if(!$("#regForm").classList.contains("hidden"))$("#rName").focus();};
$("#rCancel").onclick=()=>$("#regForm").classList.add("hidden");
$("#rPick").onclick=()=>vs.postMessage({type:"pickExe",forForm:true});
$("#rSave").onclick=()=>{
  const name=$("#rName").value.trim(),command=$("#rCmd").value.trim(),exePath=$("#rExe").value.trim(),wingetId=$("#rWid").value.trim();
  if(!name){$("#rErr").textContent="请填写软件名称";$("#rName").focus();return;}
  if(!command&&!exePath&&!wingetId){$("#rErr").textContent="请至少填写命令名、可执行文件路径或 winget 包 ID";$("#rCmd").focus();return;}
  $("#rErr").textContent="";
  vs.postMessage({type:"registerCustom",item:{name,command,exePath,wingetId,category:$("#rCat").value.trim()||"自选与扩展",desc:$("#rDesc").value.trim()}});
};
function onListAction(e){
  const actBtn=e.target.closest("[data-act]");
  if(actBtn){
    e.preventDefault();e.stopPropagation();
    const a=actBtn.dataset.act,k=actBtn.dataset.k;
    if(a==="install")vs.postMessage({type:"install",key:k});
    else if(a==="upgrade")vs.postMessage({type:"upgrade",key:k});
    else if(a==="cancel")vs.postMessage({type:"cancel",key:k});
    else if(a==="reveal")vs.postMessage({type:"reveal",path:actBtn.dataset.path});
    else if(a==="pick")vs.postMessage({type:"pickExe",key:k,name:actBtn.dataset.name});
    else if(a==="clearPath")vs.postMessage({type:"clearCustomPath",key:k});
    else if(a==="openSkills")vs.postMessage({type:"openSkills"});
    else if(a==="openTools")vs.postMessage({type:"openTools"});
    else if(a==="goSearch"){TAB="online";$("#qOnline").value=actBtn.dataset.q||"";renderAll();triggerOnlineSearch(true);}
    else if(a==="uninstall")vs.postMessage({type:"uninstall",key:k,name:actBtn.dataset.name,wingetId:actBtn.dataset.wid});
    else if(a==="rmCustom")vs.postMessage({type:"removeCustom",key:k,name:actBtn.dataset.name});
    return;
  }
  const onlBtn=e.target.closest("[data-onl-idx]");
  if(onlBtn){
    e.preventDefault();e.stopPropagation();
    const it=ONL.items[Number(onlBtn.dataset.onlIdx)];
    if(it)vs.postMessage({type:"install",spec:{wingetId:it.wingetId,name:it.name,command:it.command,desc:it.desc}});
    return;
  }
  const grp=e.target.closest("[data-grp]");
  if(grp){const c=grp.dataset.grp;CLOSED.has(c)?CLOSED.delete(c):CLOSED.add(c);renderCatalog();return;}
  const row=e.target.closest("[data-toggle]");
  if(row){const k=row.dataset.toggle;OPEN.has(k)?OPEN.delete(k):OPEN.add(k);renderCatalog();}
}
$("#catList").addEventListener("click",onListAction);
$("#onlineList").addEventListener("click",onListAction);

window.addEventListener("message",e=>{
  const d=e.data;
  if(!d)return;
  if(d.type==="state"){S=d.value;renderAll();}
  else if(d.type==="onlineResults"){ONL={q:d.query,loading:false,items:d.items||[],error:d.error||""};if(TAB==="online")renderOnline();}
  else if(d.type==="resetUrlsDone"){urlsDirty=false;$("#srcUrls").value=(d.urls||[]).join("\\n");}
  else if(d.type==="pickedFormExe"){
    $("#rExe").value=d.path||"";
    if(d.path&&!$("#rCmd").value.trim()){
      const base=d.path.split(/[\\\\/]/).pop()||"";
      $("#rCmd").value=base.replace(/\\.[a-z0-9]+$/i,"");
    }
    if(d.path&&!$("#rName").value.trim())$("#rName").value=$("#rCmd").value;
  }
  else if(d.type==="registered"){
    $("#regForm").classList.add("hidden");
    $("#rName").value=$("#rCmd").value=$("#rExe").value=$("#rDesc").value=$("#rWid").value="";
    toast("已登记并注入 AI 终端 PATH");
  }
  else if(d.type==="regError"){$("#rErr").textContent=d.text||"保存失败";}
  else if(d.type==="toast"&&d.text)toast(d.text);
});
vs.postMessage({type:"ready"});`,
    `
.hidden{display:none!important}
.sw-qbanner,.sw-nopm{display:flex;align-items:center;gap:10px;padding:9px 14px;margin-bottom:14px;border-radius:var(--r);background:var(--bg2);border:1px solid var(--bd)}
.sw-qbanner{border-color:color-mix(in srgb,var(--ad-accent,var(--vscode-button-background)) 42%,transparent);background:color-mix(in srgb,var(--ad-accent,var(--vscode-button-background)) 8%,var(--vscode-editor-background))}
.sw-pill-hot{background:color-mix(in srgb,var(--vscode-textLink-foreground) 18%,transparent);color:var(--vscode-textLink-foreground);font-weight:600}
.sw-filters{margin:0}
.sw-meta-txt{font-size:12px}
.sw-pick-col{display:flex;flex-direction:column;justify-content:flex-end}
.sw-form-bar{margin:10px 0 0}
.sw-err,.sw-err-line{color:var(--vscode-errorForeground);font-size:12px;line-height:1.45}
.sw-err-line{margin-top:5px;white-space:pre-wrap}
.sw-flat{padding:2px 4px}
.sw-item{border-bottom:1px solid var(--bd)}
.sw-item:last-child{border-bottom:0}
.sw-main{padding:10px 12px;gap:11px;align-items:center}
.sw-title{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.sw-cmd{font-family:var(--vscode-editor-font-family,monospace);font-size:11.5px;padding:0 6px;line-height:18px;border-radius:var(--ad-radius-s,6px);background:color-mix(in srgb,var(--vscode-foreground) 6.5%,transparent);color:var(--vscode-descriptionForeground)}
.sw-desc{margin-top:2px;line-height:1.45}
.sw-dot{width:14px;height:14px;flex:none;display:inline-grid;place-items:center}
.sw-dot::before{content:"";width:7px;height:7px;border-radius:999px;background:transparent;border:1.4px solid color-mix(in srgb,var(--vscode-foreground) 34%,transparent);box-sizing:border-box}
.sw-dot.on::before{background:var(--vscode-testing-iconPassed,#73c991);border-color:transparent}
.sw-dot.upd::before{background:var(--vscode-textLink-foreground);border-color:transparent}
.sw-dot.bad::before{background:var(--vscode-errorForeground);border-color:transparent}
.sw-dot.busy::before{display:none}
.sw-dot .oc-spin{margin:0;width:11px;height:11px}
.sw-state{font-size:12px;color:var(--vscode-descriptionForeground);white-space:nowrap;flex:none}
.sw-state.on{color:var(--vscode-testing-iconPassed,#73c991)}
.sw-state.upd{color:var(--vscode-textLink-foreground)}
.sw-state.bad{color:var(--vscode-errorForeground)}
.sw-chev{margin-left:2px}
.sw-item.open .sw-chev{transform:rotate(90deg)}
.sw-det{padding:8px 14px 12px 37px;border-top:1px solid var(--bd);background:color-mix(in srgb,var(--vscode-foreground) 2%,transparent);display:flex;flex-direction:column;gap:6px;font-size:12px}
.sw-det code{font-family:var(--vscode-editor-font-family,monospace);font-size:11.5px;word-break:break-all;color:var(--vscode-foreground)}
.sw-det-acts{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px}
.sw-prog{margin-top:6px;display:flex;flex-direction:column;gap:4px}
.sw-prog-txt{font-size:11.5px;color:var(--vscode-textLink-foreground)}
.sw-prog-track{height:3px;width:100%;max-width:360px;border-radius:999px;overflow:hidden;background:color-mix(in srgb,var(--vscode-foreground) 10%,transparent)}
.sw-prog-bar{height:100%;border-radius:999px;background:var(--ad-accent,var(--vscode-button-background));transition:width .18s ease}
.sw-prog-bar.indet{width:36%;animation:sw-indet 1.15s ease-in-out infinite}
@keyframes sw-indet{0%{transform:translateX(-100%)}100%{transform:translateX(290%)}}
.sw-log{margin:6px 0 0;padding:8px 10px;border-radius:var(--ad-radius-s,6px);background:var(--vscode-editor-background);border:1px solid var(--bd);font-family:var(--vscode-editor-font-family,monospace);font-size:11.5px;line-height:1.45;max-height:150px;overflow:auto;white-space:pre-wrap;word-break:break-all;color:var(--vscode-descriptionForeground)}
.sw-hot{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:-2px 0 12px}
.sw-hot-chip{border:1px solid var(--bd)}
.sw-src-box{margin-top:16px;border:1px solid var(--bd);border-radius:var(--r);background:var(--bg2);padding:0 14px}
.sw-src-box summary{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:11px 0;cursor:pointer;user-select:none}
.sw-src-body{padding:4px 0 14px;border-top:1px solid var(--bd);display:flex;flex-direction:column;gap:8px}
.sw-src-body textarea{width:100%;font-family:var(--vscode-editor-font-family,monospace);font-size:12px}
@media(max-width:600px){.sw-main{flex-wrap:wrap}.sw-main>.grow{flex:1 1 calc(100% - 28px)}.sw-det{padding-left:14px}}
`,
    [{ type: "state", value: initSnap }]
  );
}

export { getAllDeModelConfig, configureAllDeModel, setAllDeApiKey, manageAllDeProviders, getAllDeProvidersInsightsSummary, getAllDeModelQuotaChip, getAllDeModelCostProbe, manageAllDeTools, manageAllDeCommands, manageAllDeSkills, manageAllDePlugins, manageAllDeThemes, manageAllDeMarket, manageAllDeMemory, manageAllDeSubagents, manageAllDeSoftware, ocListSubagentProfiles, ocSetSubagentProfileEnabled, ocPickModelViaShared, allDeAttachContext, initAllDeToolFilter, ocTriggerProviderAutoRefresh, ocNormalizeRateBadge, ocExtractRateFromDescription, ocLoadArenaRateCatalogFromDir, ocResolveModelRate, vscode10, API_KEY_SECRET };
