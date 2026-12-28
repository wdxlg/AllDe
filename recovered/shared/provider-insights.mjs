// AllDe provider-insights-20261130:
// 1. 识别并直连官方/兼容接口查询剩余余额、赠送免费额度、代金券与套餐配额（DeepSeek / 硅基流动 / OpenRouter / Kimi / NewAPI·OneAPI / Codex）
// 2. 深度适配 Arena 模型助手：自动发现运行端口与版本、只读聚合账号池剩余额度/免费积分（WorkBuddy / Qoder / 灵犀 / 豆包 / 官方反代 / 反重力 / 调用方预算）及 14 天 gateway-stats 图表
// 3. AllDe 本地调用账本与 HTTP 速率限制响应头（x-ratelimit-* / anthropic-ratelimit-*）实时采集

import fs from "node:fs";
import { createInterface } from "node:readline";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { ensureNativeHelper } from "./native-helper.mjs";
import {
  OC_ARENA_CATEGORY_META,
  OC_QUICK_PROVIDER_PRESETS,
  arenaCategoryLabel,
  arenaScopeBaseKind,
  detectArenaModelPrefixKind,
  isArenaLegacyWholeKind,
  parseUrlParts,
  recognizeProvider
} from "./provider-catalog.mjs";

const QUOTA_CACHE = new Map();
const QUOTA_TTL_MS = 60 * 1000;
const ARENA_CACHE = { at: 0, data: null, pending: null };
const ARENA_TTL_MS = 12 * 1000;

// 与 GatewayTrace.QuotaInstance 同口径。单轮用于计费，会话用于路由，内部索引不进入提供商面板 JSON。
const quotaTurns = Symbol("quotaTurns");
const quotaMember = Symbol("quotaMember");
const quotaRouteFile = Symbol("quotaRouteFile");
const quotaModelLimits = Symbol("quotaModelLimits");
const quotaTpDir = Symbol("quotaTpDir");
const sessionPicks = new Map();
const quotaDigest = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex").slice(0, 32);
function quotaTurnKey(requestId, model) {
  return requestId ? quotaDigest(`allde-turn-v1|${requestId}|${String(model || "").trim()}`) : "";
}
function memberDigest(kind, id) {
  const value = String(id ?? "").trim();
  return value ? quotaDigest(`allde-quota-v1|${kind}|${value}`) : "";
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function localDayKey(ts = Date.now()) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function localHourKey(ts = Date.now()) {
  const d = new Date(ts);
  return `${localDayKey(ts)}T${pad2(d.getHours())}`;
}

function lastNDaysKeys(days = 14, now = Date.now()) {
  const out = [];
  const base = new Date(now);
  base.setHours(12, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base.getTime() - i * 86400 * 1000);
    out.push(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`);
  }
  return out;
}

function last24HoursKeys(now = Date.now()) {
  const out = [];
  const base = new Date(now);
  base.setMinutes(0, 0, 0);
  for (let i = 23; i >= 0; i--) {
    const d = new Date(base.getTime() - i * 3600 * 1000);
    out.push({ key: `${localDayKey(d.getTime())}T${pad2(d.getHours())}`, label: `${pad2(d.getHours())}:00` });
  }
  return out;
}

function usageLedgerFilePath() {
  const portable = String(process.env.VSCODE_PORTABLE || "").trim();
  if (portable) {
    return path.join(portable, "allde-usage", "provider-usage-v1.json");
  }
  const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), ".allde");
  return path.join(localApp, "AllDe", "usage", "provider-usage-v1.json");
}

function urlSignature(baseUrl) {
  const p = parseUrlParts(baseUrl);
  if (!p) return String(baseUrl || "").trim().toLowerCase().replace(/\/+$/, "");
  return `${p.hostname}:${p.port}${p.pathname.replace(/\/v1$/i, "")}`;
}

let ledgerMem = null;
let ledgerLoadedAt = 0;
let saveTimer = null;

function emptyLedger() {
  return { version: 1, updatedAt: 0, providers: {}, byUrl: {} };
}

function loadUsageLedger(forceDisk = false) {
  if (ledgerMem && saveTimer) return ledgerMem;
  if (!forceDisk && ledgerMem && Date.now() - ledgerLoadedAt < 5000) return ledgerMem;
  const file = usageLedgerFilePath();
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (parsed && typeof parsed === "object" && parsed.version === 1) {
        ledgerMem = {
          version: 1,
          updatedAt: Number(parsed.updatedAt) || 0,
          providers: parsed.providers && typeof parsed.providers === "object" ? parsed.providers : {},
          byUrl: parsed.byUrl && typeof parsed.byUrl === "object" ? parsed.byUrl : {}
        };
        ledgerLoadedAt = Date.now();
        return ledgerMem;
      }
    }
  } catch {
  }
  if (!ledgerMem) ledgerMem = emptyLedger();
  ledgerLoadedAt = Date.now();
  return ledgerMem;
}

function flushUsageLedgerSync() {
  if (!ledgerMem) return;
  const file = usageLedgerFilePath();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(ledgerMem), "utf8");
    fs.renameSync(tmp, file);
  } catch {
    try {
      fs.writeFileSync(file, JSON.stringify(ledgerMem), "utf8");
    } catch {
    }
  }
}

function scheduleSaveLedger() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushUsageLedgerSync();
  }, 800);
  saveTimer.unref?.();
}

function pruneBucket(bucket) {
  if (!bucket || typeof bucket !== "object") return;
  const keepDays = new Set(lastNDaysKeys(30));
  for (const k of Object.keys(bucket.daily || {})) {
    if (!keepDays.has(k)) delete bucket.daily[k];
  }
  const keepHours = new Set(last24HoursKeys().map((h) => h.key));
  for (const k of Object.keys(bucket.hourly || {})) {
    if (!keepHours.has(k)) delete bucket.hourly[k];
  }
  const modelEntries = Object.entries(bucket.models || {});
  if (modelEntries.length > 40) {
    modelEntries.sort((a, b) => (b[1]?.tokens || 0) - (a[1]?.tokens || 0) || (b[1]?.requests || 0) - (a[1]?.requests || 0));
    bucket.models = Object.fromEntries(modelEntries.slice(0, 40));
  }
}

function parseHeaderInt(headers, names) {
  if (!headers || typeof headers.get !== "function") return void 0;
  for (const name of names) {
    const raw = headers.get(name);
    if (raw === null || raw === void 0 || raw === "") continue;
    const n = Number(String(raw).trim());
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return void 0;
}

function parseHeaderStr(headers, names) {
  if (!headers || typeof headers.get !== "function") return void 0;
  for (const name of names) {
    const raw = headers.get(name);
    if (typeof raw === "string" && raw.trim()) return raw.trim().slice(0, 64);
  }
  return void 0;
}

function extractRateLimitHeaders(headers) {
  if (!headers || typeof headers.get !== "function") return null;
  const reqLimit = parseHeaderInt(headers, [
    "x-ratelimit-limit-requests",
    "anthropic-ratelimit-requests-limit",
    "x-ratelimit-limit-requests-day",
    "ratelimit-limit"
  ]);
  const reqRemaining = parseHeaderInt(headers, [
    "x-ratelimit-remaining-requests",
    "anthropic-ratelimit-requests-remaining",
    "x-ratelimit-remaining-requests-day",
    "ratelimit-remaining"
  ]);
  const reqReset = parseHeaderStr(headers, [
    "x-ratelimit-reset-requests",
    "anthropic-ratelimit-requests-reset",
    "ratelimit-reset"
  ]);
  const tokLimit = parseHeaderInt(headers, [
    "x-ratelimit-limit-tokens",
    "anthropic-ratelimit-tokens-limit",
    "x-ratelimit-limit-tokens-minute"
  ]);
  const tokRemaining = parseHeaderInt(headers, [
    "x-ratelimit-remaining-tokens",
    "anthropic-ratelimit-tokens-remaining",
    "x-ratelimit-remaining-tokens-minute"
  ]);
  const tokReset = parseHeaderStr(headers, [
    "x-ratelimit-reset-tokens",
    "anthropic-ratelimit-tokens-reset"
  ]);
  // hark-quota-chip-20261214: Codex / ChatGPT 套餐限额按百分比回报（x-codex-primary-* 短周期、x-codex-secondary-* 长周期）
  const now = Date.now();
  const codex = {};
  for (const slot of ["primary", "secondary"]) {
    const used = parseHeaderInt(headers, [`x-codex-${slot}-used-percent`]);
    const left = parseHeaderInt(headers, [`x-codex-${slot}-remaining-tokens`]);
    const cap = parseHeaderInt(headers, [`x-codex-${slot}-limit-tokens`]);
    if (used === void 0 && left === void 0) continue;
    if (used !== void 0) codex[`${slot}UsedPct`] = Math.min(100, used);
    if (left !== void 0) codex[`${slot}RemainingTokens`] = left;
    if (cap > 0) codex[`${slot}LimitTokens`] = cap;
    const win = parseHeaderInt(headers, [`x-codex-${slot}-window-minutes`]);
    if (win !== void 0) codex[`${slot}WindowMin`] = win;
    const after = parseHeaderInt(headers, [`x-codex-${slot}-reset-after-seconds`]);
    const at = parseHeaderInt(headers, [`x-codex-${slot}-reset-at`]);
    if (after !== void 0) codex[`${slot}ResetAt`] = now + after * 1000;
    else if (at !== void 0) codex[`${slot}ResetAt`] = at > 1e11 ? at : at * 1000;
  }
  const hasCodex = Object.keys(codex).length > 0;
  if (reqLimit === void 0 && reqRemaining === void 0 && tokLimit === void 0 && tokRemaining === void 0 && !hasCodex) {
    return null;
  }
  return {
    at: now,
    reqLimit,
    reqRemaining,
    reqReset,
    tokLimit,
    tokRemaining,
    tokReset,
    ...codex
  };
}

// quota-sync-20261214: 每次请求后让该提供商的余额缓存过期（距上次查询至少 15 秒，避免连续请求时反复查），8 秒后通知界面重新读取
let expireNotifyTimer = null;
function expireQuotaAfterRequest(sig) {
  if (!sig) return;
  let hit = false;
  for (const v of QUOTA_CACHE.values()) {
    if (v && v.sig === sig && Date.now() - v.at > 15e3) { v.at = 0; hit = true; }
  }
  if (!hit || expireNotifyTimer) return;
  expireNotifyTimer = setTimeout(() => { expireNotifyTimer = null; emitProviderQuotaChanged("after-request"); }, 8e3);
  try { expireNotifyTimer.unref?.(); } catch {}
}

// hark-quota-chip-20261214: 额度/速率数据更新时通知订阅方（对话输入框右下角的额度指示）
const QUOTA_LISTENERS = new Set();
function onProviderQuotaChanged(listener) {
  if (typeof listener !== "function") return () => {};
  QUOTA_LISTENERS.add(listener);
  return () => QUOTA_LISTENERS.delete(listener);
}
function emitProviderQuotaChanged(reason) {
  for (const fn of [...QUOTA_LISTENERS]) {
    try { fn(reason); } catch {}
  }
}

// 请求地址（…/v1/chat/completions、…/codex/responses）归到提供商的接口地址，和用量账本、面板查询用同一个签名
function rateLimitSignature(requestUrl) {
  try {
    const u = new URL(String(requestUrl || ""));
    const pathname = u.pathname.replace(/\/+$/, "").replace(/\/(?:chat\/completions|completions|responses(?:\/[^/]+)?|messages|embeddings|models|images\/generations)$/i, "");
    return urlSignature(u.origin + pathname);
  } catch {
    return urlSignature(requestUrl);
  }
}

function recordAllDeModelUsage(event = {}) {
  try {
    const ledger = loadUsageLedger(false);
    const sig = urlSignature(event.baseUrl || (event.codex ? "https://chatgpt.com/backend-api/codex" : ""));
    if (!sig) return;
    const bucket = ledger.byUrl[sig] ??= {
      baseUrl: String(event.baseUrl || "").slice(0, 240),
      requests: 0,
      errors: 0,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      totalLatencyMs: 0,
      latencySamples: 0,
      lastAt: 0,
      rateLimits: null,
      daily: {},
      hourly: {},
      models: {}
    };
    const now = Date.now();
    const dKey = localDayKey(now);
    const hKey = localHourKey(now);
    const inTok = Math.max(0, Math.floor(Number(event.inputTokens) || 0));
    const outTok = Math.max(0, Math.floor(Number(event.outputTokens) || 0));
    const cacheTok = Math.max(0, Math.floor(Number(event.cachedTokens) || 0));
    const split = inTok + outTok + cacheTok;
    const totalTok = Math.max(split, Math.floor(toFiniteNum(event.totalTokens) || 0));
    // 保存单报总量的差额，兼容旧账本，不编造输入/输出分项。
    const unclassified = totalTok - split;
    const isErr = event.ok === false;

    bucket.requests += 1;
    if (isErr) bucket.errors += 1;
    expireQuotaAfterRequest(sig);
    bucket.inputTokens += inTok;
    bucket.outputTokens += outTok;
    bucket.cachedTokens += cacheTok;
    if (unclassified) bucket.unclassified = (bucket.unclassified || 0) + unclassified;
    const writes = Math.max(0,Math.floor(Number(event.cacheWriteTokens)||0));
    bucket.cacheWriteTokens = (bucket.cacheWriteTokens || 0) + writes;
    if (Number(event.latencyMs) > 0) {
      bucket.totalLatencyMs += Math.round(Number(event.latencyMs));
      bucket.latencySamples += 1;
    }
    bucket.lastAt = now;
    if (event.rateLimits && typeof event.rateLimits === "object") {
      bucket.rateLimits = { ...event.rateLimits, at: now };
      emitProviderQuotaChanged("usage");
    }

    const day = bucket.daily[dKey] ??= { requests: 0, errors: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
    day.requests += 1;
    if (isErr) day.errors += 1;
    day.inputTokens += inTok;
    day.outputTokens += outTok;
    day.cachedTokens += cacheTok;
    if (unclassified) day.unclassified = (day.unclassified || 0) + unclassified;
    day.cacheWriteTokens = (day.cacheWriteTokens || 0) + writes;

    const hr = bucket.hourly[hKey] ??= { requests: 0, tokens: 0 };
    hr.requests += 1;
    hr.tokens += totalTok;
    if (isErr) hr.errors=(hr.errors||0)+1;

    const modelName = String(event.model || "").trim().slice(0, 120);
    if (modelName) {
      if (!Object.hasOwn(bucket.models,modelName)) Object.defineProperty(bucket.models,modelName,{value:undefined,enumerable:true,writable:true,configurable:true});
      const m = bucket.models[modelName] ??= { requests: 0, errors: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, tokens: 0, lastAt: 0 };
      m.requests += 1;
      if (isErr) m.errors += 1;
      m.inputTokens += inTok;
      m.outputTokens += outTok;
      m.cachedTokens += cacheTok;
      m.cacheWriteTokens = (m.cacheWriteTokens || 0) + writes;
      m.tokens += totalTok;
      m.lastAt = now;
    }

    pruneBucket(bucket);
    ledger.updatedAt = now;
    scheduleSaveLedger();
  } catch {
  }
}

function recordAllDeRateLimits(baseUrl, headers) {
  try {
    const rl = extractRateLimitHeaders(headers);
    if (!rl) return;
    const ledger = loadUsageLedger(false);
    const sig = rateLimitSignature(baseUrl);
    if (!sig) return;
    const bucket = ledger.byUrl[sig] ??= {
      baseUrl: String(baseUrl || "").slice(0, 240),
      requests: 0,
      errors: 0,
      inputTokens: 0,
      outputTokens: 0,
      cachedTokens: 0,
      totalLatencyMs: 0,
      latencySamples: 0,
      lastAt: Date.now(),
      rateLimits: null,
      daily: {},
      hourly: {},
      models: {}
    };
    bucket.rateLimits = rl;
    ledger.updatedAt = Date.now();
    scheduleSaveLedger();
    emitProviderQuotaChanged("ratelimit");
  } catch {
  }
}

function buildUsageViewForSignature(baseUrl) {
  const ledger = loadUsageLedger(true);
  const sig = urlSignature(baseUrl);
  const b = sig ? ledger.byUrl[sig] : null;
  const days = lastNDaysKeys(30);
  const hours = last24HoursKeys();
  const daily = days.map((date) => {
    const row = b?.daily?.[date];
    return {
      date,
      requests: row?.requests || 0,
      errors: row?.errors || 0,
      inputTokens: row?.inputTokens || 0,
      outputTokens: row?.outputTokens || 0,
      cachedTokens: row?.cachedTokens || 0,
      cacheWriteTokens: row?.cacheWriteTokens || 0,
      totalTokens: (row?.inputTokens || 0) + (row?.outputTokens || 0) + (row?.cachedTokens || 0) + (row?.unclassified || 0)
    };
  });
  const hourly = hours.map(({ key, label }) => ({
    hour: label,
    requests: b?.hourly?.[key]?.requests || 0,
    errors: b?.hourly?.[key]?.errors || 0,
    tokens: b?.hourly?.[key]?.tokens || 0
  }));
  const topModels = Object.entries(b?.models || {})
    .map(([model, v]) => ({
      model,
      requests: v.requests || 0,
      errors: v.errors || 0,
      inputTokens: v.inputTokens || 0,
      outputTokens: v.outputTokens || 0,
      cachedTokens: v.cachedTokens || 0,
      cacheWriteTokens: v.cacheWriteTokens || 0,
      tokens: v.tokens || ((v.inputTokens || 0) + (v.outputTokens || 0) + (v.cachedTokens || 0))
    }))
    .sort((x, y) => y.tokens - x.tokens || y.requests - x.requests);
  const todayRow = daily[daily.length - 1] || { requests: 0, totalTokens: 0, errors: 0 };
  const sum7 = daily.slice(-7).reduce((acc, r) => ({
    requests: acc.requests + r.requests,
    tokens: acc.tokens + r.totalTokens,
    errors: acc.errors + r.errors,
    cachedTokens: acc.cachedTokens + r.cachedTokens,
    inputTokens: acc.inputTokens + r.inputTokens,
    outputTokens: acc.outputTokens + r.outputTokens
  }), { requests: 0, tokens: 0, errors: 0, cachedTokens: 0, inputTokens: 0, outputTokens: 0 });
  return {
    ledgerId: sig ? crypto.createHash("sha256").update(sig).digest("hex").slice(0,20) : "",
    totalRequests: b?.requests || 0,
    totalErrors: b?.errors || 0,
    totalTokens: (b?.inputTokens || 0) + (b?.outputTokens || 0) + (b?.cachedTokens || 0) + (b?.unclassified || 0),
    inputTokens: b?.inputTokens || 0,
    outputTokens: b?.outputTokens || 0,
    cachedTokens: b?.cachedTokens || 0,
    cacheWriteTokens: b?.cacheWriteTokens || 0,
    avgLatencyMs: b?.latencySamples > 0 ? Math.round(b.totalLatencyMs / b.latencySamples) : 0,
    todayRequests: todayRow.requests,
    todayTokens: todayRow.totalTokens,
    week: sum7,
    rateLimits: b?.rateLimits || null,
    daily:daily.slice(-14),
    monthDaily:daily,
    hourly,
    topModels,
    lastAt: b?.lastAt || 0
  };
}

function safeReadJson(file) {
  try {
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function linuxArenaDataRootCandidates() {
  const home = os.homedir();
  let ptr = "";
  try {
    const f = path.join(home, ".local", "share", "Arena模型助手-配置", "data-root.txt");
    if (fs.existsSync(f)) ptr = fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "").trim();
  } catch {}
  return [process.env.ARENA_DATA_ROOT, ptr, "/opt/arena-cloud/data", path.join(home, ".local", "share", "ArenaCompanion"), path.join(home, "arena-cloud", "data")].filter(Boolean);
}

function locateArenaDataRoot() {
  const la = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const ptr = path.join(la, "Arena模型助手-配置", "data-root.txt");
  try {
    if (fs.existsSync(ptr)) {
      const root = fs.readFileSync(ptr, "utf8").replace(/^\uFEFF/, "").trim();
      if (root && fs.existsSync(root)) return root;
    }
  } catch {}
  if (process.platform !== "win32") {
    for (const cand of linuxArenaDataRootCandidates()) {
      if (fs.existsSync(cand)) return cand;
    }
  }
  return "";
}

// multi-assistant-import-20261207: 所有模型助手构建（Arena 模型助手、Dia助手等品牌版）的数据目录：%LOCALAPPDATA%\*-配置\data-root.txt
function locateAssistantDataRoots() {
  const la = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  let dirs = [];
  try { dirs = fs.readdirSync(la, { withFileTypes: true }).filter((d) => d.isDirectory() && /-配置$/.test(d.name)).map((d) => d.name); } catch {}
  dirs.sort((x, y) => x === "Arena模型助手-配置" ? -1 : y === "Arena模型助手-配置" ? 1 : x.localeCompare(y));
  const out = [], seen = new Set();
  const tryAdd = (rootPath, raw) => {
    const root = String(rootPath || "").trim();
    if (!root || !fs.existsSync(root)) return;
    const resolved = path.resolve(root);
    const key = process.platform === "win32" ? resolved.toLowerCase() : resolved;
    if (seen.has(key)) return;
    const tp = arenaThirdPartyDir(resolved);
    if (!tp || !fs.existsSync(path.join(tp, "global-api.json"))) return;
    seen.add(key);
    out.push({ root: resolved, raw, brand: raw === "Arena模型助手" ? "Arena 模型助手" : raw });
  };
  for (const d of dirs) {
    let root = "";
    try { root = fs.readFileSync(path.join(la, d, "data-root.txt"), "utf8").replace(/^\uFEFF/, "").trim(); } catch {}
    const raw = d.replace(/-配置$/, "");
    tryAdd(root, raw);
  }
  if (process.platform !== "win32") {
    for (const cand of linuxArenaDataRootCandidates()) {
      tryAdd(cand, "Arena模型助手");
    }
  }
  return out;
}

function arenaThirdPartyDir(dataRoot) {
  if (!dataRoot) return "";
  for (const sub of [path.join(dataRoot, "数据", "第三方"), path.join(dataRoot, "第三方")]) {
    if (fs.existsSync(sub)) return sub;
  }
  return "";
}

// hark-quota-apiswitch-20261214：模型助手 v1717 起每个账号有独立的「API 开关」（数据\第三方\API开关\<模式>.json = 开着的账号键，小写），
// 网关选号只用「启用 + API 开」的账号。号池额度原来按缓存里所有账号相加（含 API 关的、已删除账号的残留缓存），会把用不到的额度算进来。
// 只读：<模式>.json 里有 = 开；没有但从没见过且本模式「新实例默认开」= 开（网关第一次见到时会自动打开）；其余 = 关。
// 没有 API开关 目录（v1717 之前的老版本）时不过滤。
function arenaApiSwitchReader(tpDir) {
  const dir = tpDir ? path.join(tpDir, "API开关") : "";
  if (!dir || !fs.existsSync(dir)) return null;
  const defaults = safeReadJson(path.join(dir, "新实例默认.json")) || {};
  const cache = new Map();
  const load = (mode) => {
    if (!cache.has(mode)) {
      const on = safeReadJson(path.join(dir, mode + ".json"));
      const known = safeReadJson(path.join(dir, mode + ".known.json"));
      const norm = (arr) => new Set((Array.isArray(arr) ? arr : []).map((k) => String(k || "").trim().toLowerCase()).filter(Boolean));
      cache.set(mode, { on: norm(on), known: norm(known), knownBroken: known != null && !Array.isArray(known), def: defaults?.[mode] === true });
    }
    return cache.get(mode);
  };
  return (mode, key) => {
    const k = String(key || "").trim().toLowerCase();
    if (!k) return false;
    const e = load(mode);
    if (e.on.has(k)) return true;
    return e.def && !e.knownBroken && !e.known.has(k);
  };
}

// quota-sync-all-20261214: 额度快照的更新时间（秒或毫秒）超过 30 分钟时给一句「最早 MM-dd HH:mm 更新」，让看的人知道这个数可能是旧的
function arenaStaleText(oldestSecOrMs, minutes = 30) {
  const t = Number(oldestSecOrMs) || 0;
  if (t <= 0) return "";
  const ms = t > 1e11 ? t : t * 1000;
  return Date.now() - ms > minutes * 60 * 1000 ? `最早 ${quotaFmtTime(ms)} 更新` : "";
}

// 与模型助手 IsLegacyGxFixture 使用相同的复合标识。只隔离已知旧回归样本，不能按域名或未同步过滤。
function isLegacyGxFixture(a) {
  return String(a.user_id || "").trim() === "acct-router-gx" &&
    String(a.email || "").trim().toLowerCase() === "router@example.com" &&
    String(a.source_type || a.type || "").trim().toLowerCase() === "codex";
}

// 刷新错误可能带有请求地址、账号等信息；只向界面传递固定的分类文案。
function gptRefreshIssue(a) {
  const raw = String(a.last_refresh_error || a.last_token_refresh_error || "").trim();
  if (!raw) return "";
  if (/401|invalid_grant|token_invalidated|token_revoked|登录失效/i.test(raw)) return "登录失效";
  if (/429|rate_limit|限流/i.test(raw)) return "刷新受限";
  if (/超时|timed?\s*out/i.test(raw)) return "刷新超时";
  if (/节点|代理|网络|连接|failed to fetch|network|proxy/i.test(raw)) return "网络刷新失败";
  return "账号刷新失败";
}

// 与模型助手 AccountApiSwitch.GptKey 一致：邮箱 → uid: → tok:
function arenaGptSwitchKey(a) {
  const e = String(a?.email || "").trim().toLowerCase();
  if (e) return e;
  const u = String(a?.user_id || "").trim().toLowerCase();
  if (u) return "uid:" + u;
  const t = String(a?.access_token || "").trim();
  return t ? "tok:" + t : "";
}

// 按 API 开关筛掉号池额度缓存里的账号；返回 { map, off }
function filterQuotaMapByApi(obj, apiOn, mode) {
  if (!apiOn || !obj || typeof obj !== "object" || Array.isArray(obj)) return { map: obj, off: 0 };
  const map = {}; let off = 0;
  for (const [k, v] of Object.entries(obj)) { if (apiOn(mode, k)) map[k] = v; else off += 1; }
  return { map, off };
}

function parseArenaQuotaCacheMap(obj, label) {
  if (!obj || typeof obj !== "object") return null;
  const entries = Array.isArray(obj) ? obj : Object.values(obj);
  if (!entries.length) return null;
  let remain = 0, used = 0, total = 0, accounts = 0, healthy = 0, updatedAt = 0;
  for (const item of entries) {
    if (!item || typeof item !== "object") continue;
    const r = Number(item.remain ?? item.remaining ?? item.balance ?? item.credit_balance);
    const u = Number(item.used ?? item.usage ?? 0);
    const s = Number(item.size ?? item.total ?? item.limit ?? item.credit_total);
    if (!Number.isFinite(r) && !Number.isFinite(s)) continue;
    accounts += 1;
    const remVal = Number.isFinite(r) ? Math.max(0, r) : 0;
    const totVal = Number.isFinite(s) && s > 0 ? s : (remVal + (Number.isFinite(u) ? Math.max(0, u) : 0));
    const useVal = Number.isFinite(u) && u >= 0 ? u : Math.max(0, totVal - remVal);
    remain += remVal;
    used += useVal;
    total += totVal;
    if (remVal > 0 && !item.error) healthy += 1;
    const ts = Number(item.updatedAt || item.updated_at || 0);
    if (ts > updatedAt) updatedAt = ts;
  }
  if (!accounts) return null;
  return {
    id: label.toLowerCase(),
    label,
    unit: "额度",
    isFreePool: true,
    remain: Math.round(remain * 100) / 100,
    used: Math.round(used * 100) / 100,
    total: Math.round(total * 100) / 100,
    ratio: total > 0 ? Math.max(0, Math.min(1, remain / total)) : null,
    accounts,
    healthyAccounts: healthy,
    updatedAt: updatedAt > 1e11 ? updatedAt : updatedAt > 0 ? updatedAt * 1000 : 0
  };
}

// hark-quota-ui-20261214: 每个号池带 type（meter 有总额→进度条；accounts 按账号→分段方块；count 只计数），界面按类型画，不再一律绿条
function readArenaAccountPools(tpDir, dataRoot) {
  const pools = [];
  if (!tpDir) return pools;
  const apiOn = arenaApiSwitchReader(tpDir); // hark-quota-apiswitch-20261214

  // quota-sync-20261214: WorkBuddy 只算账号目录里仍存在且启用的账号（与模型助手「总剩余」同口径）；已删除账号的旧缓存、停用账号不再计入
  const wb = readWorkBuddyPool(tpDir);
  if (wb) pools.push(wb);

  const qdF = filterQuotaMapByApi(normalizeQoderQuotaCache(safeReadJson(path.join(tpDir, "qoder", "quota_cache.json")) || safeReadJson(path.join(tpDir, "qoder", "quota-cache.json"))), apiOn, "qd");
  const qd = parseArenaQuotaCacheMap(qdF.map, "Qoder") || (qdF.off ? { id: "qoder", label: "Qoder", unit: "额度", isFreePool: true, remain: 0, used: 0, total: 0, ratio: 0, accounts: 0, healthyAccounts: 0, updatedAt: 0 } : null);
  if (qd) {
    qd.kind = "qoder";
    qd.type = "meter";
    qd.apiOffAccounts = qdF.off;
    qd.badge = !qd.accounts && qdF.off ? `API 全关（${qdF.off} 号）` : `${qd.healthyAccounts}/${qd.accounts} 号可用${qdF.off ? ` · ${qdF.off} 号 API 关` : ""}`;
    pools.push(qd);
  }

  const lxJson = safeReadJson(path.join(tpDir, "lingxi", "accounts.json"));
  const lxAccounts = Array.isArray(lxJson?.accounts) ? lxJson.accounts : Array.isArray(lxJson) ? lxJson : [];
  if (lxAccounts.length) {
    let remain = 0, total = 0, enabled = 0, apiOff = 0, calls = 0, success = 0, nearestExpire = "", lxOldest = 0, lxLimited = 0;
    const lxMembers = []; // hark-quota-serving-20261214
    for (const acc of lxAccounts) {
      if (!acc || typeof acc !== "object") continue;
      if (acc.enabled === false) continue;
      if (apiOn && !apiOn("lx", acc.id)) { apiOff += 1; continue; }
      enabled += 1;
      {
        const limitedUntil = servingTsMs(acc.limit_until);
        const bal = Math.max(0, Number(acc.credit_balance) || 0);
        lxMembers.push({
          [quotaMember]: memberDigest("lingxi", acc.id), known: toFiniteNum(acc.credit_balance) !== null,
          name: arenaTraceMask(acc.label || `账号 ${lxMembers.length + 1}`),
          remain: bal, total: Math.max(0, Number(acc.credit_total) || 0), unit: "积分",
          lastUsedAt: servingTsMs(acc.last_used), updatedAt: servingTsMs(acc.credit_at),
          limitedUntil: limitedUntil > Date.now() ? limitedUntil : 0, limitKind: String(acc.limit_kind || ""),
          usable: !(limitedUntil > Date.now()) && bal > 0,
          note: typeof acc.credit_expire === "string" && acc.credit_expire ? `有效至 ${acc.credit_expire.slice(0, 10)}` : ""
        });
      }
      const lxAt = Number(acc.credit_at) || 0;
      if (lxAt > 0 && (!lxOldest || lxAt < lxOldest)) lxOldest = lxAt;
      if (/^(额度用完|限流)/.test(String(acc.last_error || ""))) lxLimited += 1;
      const bal = Number(acc.credit_balance ?? 0);
      const tot = Number(acc.credit_total ?? bal);
      if (Number.isFinite(bal)) remain += Math.max(0, bal);
      if (Number.isFinite(tot)) total += Math.max(0, tot);
      calls += Number(acc.calls || 0);
      success += Number(acc.success || 0);
      if (typeof acc.credit_expire === "string" && acc.credit_expire && (!nearestExpire || acc.credit_expire < nearestExpire)) {
        nearestExpire = acc.credit_expire;
      }
    }
    pools.push({
      id: "lingxi",
      kind: "lingxi",
      type: "meter",
      label: "灵犀免费积分",
      unit: "积分",
      isFreePool: true,
      remain: Math.round(remain * 100) / 100,
      used: Math.max(0, Math.round((total - remain) * 100) / 100),
      total: Math.round(total * 100) / 100,
      ratio: total > 0 ? Math.max(0, Math.min(1, remain / total)) : (enabled ? null : 0),
      accounts: lxAccounts.length,
      healthyAccounts: enabled,
      apiOffAccounts: apiOff,
      badge: !enabled && apiOff ? `API 全关（${apiOff} 号）` : `${enabled}/${lxAccounts.length} 可用${apiOff ? ` · ${apiOff} 号 API 关` : ""}${nearestExpire ? ` · 有效至 ${nearestExpire.slice(0, 10)}` : ""}${lxLimited ? ` · ${lxLimited} 号额度用完 / 限流` : ""}${arenaStaleText(lxOldest) ? ` · ${arenaStaleText(lxOldest)}` : ""}`,
      updatedAt: lxOldest * 1000,
      calls,
      success,
      members: lxMembers
    });
  }

  const dbJson = safeReadJson(path.join(tpDir, "doubao", "accounts.json"));
  const dbAccounts = Array.isArray(dbJson) ? dbJson : Array.isArray(dbJson?.accounts) ? dbJson.accounts : [];
  if (dbAccounts.length) {
    const now = Date.now();
    let enabled = 0, ready = 0, cooling = 0, dbApiOff = 0, dbBad = 0, dbQuota = 0;
    for (const a of dbAccounts) {
      if (!a || typeof a !== "object") continue;
      if (a.Enabled === false || a.enabled === false) continue;
      if (apiOn && !apiOn("db", a.Id ?? a.id)) { dbApiOff += 1; continue; }
      enabled += 1;
      // quota-sync-all-20261214: 与模型助手账号列表同口径——Status ok / captcha（待验证）/ limited（限流，LimitedUntil 是秒）/ expired（登录失效）；
      //   QuotaUntil 是「功能 → 恢复时间（秒）」，有未到期的项算部分额度用完（仍可用）。旧代码把这两个字段当日期字符串解析，永远判不出冷却。
      const st = String(a.Status ?? a.status ?? "ok").trim().toLowerCase();
      const toMs = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? (n > 1e11 ? n : n * 1000) : (v ? Date.parse(String(v)) || 0 : 0); };
      const limitedUntil = toMs(a.LimitedUntil);
      const qu = a.QuotaUntil && typeof a.QuotaUntil === "object" ? Object.values(a.QuotaUntil).map(toMs).filter((t) => t > now) : [];
      if (st === "expired") dbBad += 1;
      else if (st === "captcha" || (st === "limited" && (!limitedUntil || limitedUntil > now))) cooling += 1;
      else { ready += 1; if (qu.length) dbQuota += 1; }
    }
    pools.push({
      id: "doubao",
      kind: "doubao",
      type: "accounts",
      segments: { ok: ready, warn: cooling, err: dbBad, off: Math.max(0, dbAccounts.length - enabled) },
      apiOffAccounts: dbApiOff,
      label: "豆包账号池",
      unit: "账号",
      isFreePool: true,
      remain: ready,
      used: cooling,
      total: enabled,
      ratio: enabled > 0 ? ready / enabled : 0,
      accounts: dbAccounts.length,
      healthyAccounts: ready,
      badge: `${ready} 就绪${dbQuota ? ` · ${dbQuota} 号部分功能额度用完` : ""}${cooling ? ` · ${cooling} 限流 / 待验证` : ""}${dbBad ? ` · ${dbBad} 登录失效` : ""}${dbApiOff ? ` · ${dbApiOff} 号 API 关` : ""}`
    });
  }

  const offVer = safeReadJson(path.join(tpDir, "official", "verified_models.json"));
  const offRl = safeReadJson(path.join(tpDir, "official", "rate-limit.json"));
  if (offVer && typeof offVer === "object") {
    const count = Number(offVer.count) || (Array.isArray(offVer.models) ? offVer.models.length : 0);
    let cooling = 0;
    if (offRl && typeof offRl === "object") {
      const now = Date.now();
      for (const v of Object.values(offRl)) {
        const until = typeof v === "number" ? v : Number(v?.until || v?.resetAt || 0);
        if (until > now) cooling += 1;
      }
    }
    if (count > 0) {
      pools.push({
        id: "official",
        kind: "official",
        type: "count",
        label: "Arena 官方反代",
        unit: "已验模型",
        isFreePool: true,
        remain: Math.max(0, count - cooling),
        used: cooling,
        total: count,
        ratio: count > 0 ? Math.max(0, (count - cooling) / count) : null,
        accounts: count,
        healthyAccounts: Math.max(0, count - cooling),
        badge: `${count} 个已验证模型${cooling ? ` · ${cooling} 冷却` : ""}`
      });
    }
  }

  const agSync = safeReadJson(path.join(tpDir, "antigravity", "data", "synced_models.json"));
  const agList = Array.isArray(agSync) ? agSync : Array.isArray(agSync?.models) ? agSync.models : [];
  // quota-sync-all-20261214: 模型助手 v1900 起写 antigravity/data/quota-summary.json（账号库加密读不到）：按模型族给有额度账号数 / 平均剩余 / 最早重置
  const agSum = safeReadJson(path.join(tpDir, "antigravity", "data", "quota-summary.json"));
  const agFams = Array.isArray(agSum?.families) ? agSum.families.filter((f) => f && Number(f.accounts) > 0) : [];
  if (agSum && Number(agSum.accounts) > 0) {
    const ready = Number(agSum.apiOn ?? agSum.ready) || 0;
    const famOk = agFams.filter((f) => Number(f.withQuota) > 0).length;
    const nextReset = agFams.map((f) => Number(f.nextResetAt) || 0).filter((t) => t > 0 && agFams.some((x) => Number(x.withQuota) === 0)).sort((a, b) => a - b)[0] || 0;
    const stale = arenaStaleText(agSum.oldestRefreshAt, 30);
    pools.push({
      id: "antigravity", kind: "antigravity", type: agFams.length ? "meter" : "count", label: "反重力账号池", unit: agFams.length ? "族有额度" : "号",
      isFreePool: true,
      remain: agFams.length ? famOk : ready, used: agFams.length ? agFams.length - famOk : 0, total: agFams.length || Number(agSum.accounts) || 0,
      ratio: agFams.length ? (agFams.reduce((s, f) => s + (Number(f.avgPercent) || 0), 0) / agFams.length) / 100 : null, // allde-ag-real-quota-20261216: 没有额度族数据时不给比例（原来按「有可用号」写 100%）
      accounts: Number(agSum.accounts) || 0, healthyAccounts: ready,
      features: agFams.map((f) => ({ key: f.family, label: f.label || f.family, value: `${f.avgPercent}% · ${f.withQuota}/${f.accounts}` })),
      badge: [`${ready}/${agSum.accounts} 号可用`, nextReset ? `${quotaFmtTime(nextReset * 1000)} 重置` : "", stale].filter(Boolean).join(" · "),
      updatedAt: (Number(agSum.oldestRefreshAt) || 0) * 1000
    });
  } else if (agList.length) {
    pools.push({
      id: "antigravity",
      kind: "antigravity",
      type: "count",
      label: "反重力账号池",
      unit: "同步模型",
      isFreePool: true,
      remain: agList.length,
      used: 0,
      total: agList.length,
      ratio: null, // allde-ag-real-quota-20261216: 只有同步模型、没有任何额度数据，不再写 100%
      accounts: agList.length,
      healthyAccounts: agList.length,
      badge: `${agList.length} 个模型已同步`
    });
  }

  // GPT2API（chatgpt2api）：账号按状态分段；套餐类型、各功能剩余次数（只算正常账号）；codex 来源账号单独计，选 codex/* 模型时只看它们
  {
    const roots = [];
    if (dataRoot) roots.push(path.join(dataRoot, "第三方", "chatgpt2api", "data", "accounts.json"));
    roots.push(path.join(tpDir, "chatgpt2api", "data", "accounts.json"));
    let list = null;
    for (const f of roots) {
      const j = safeReadJson(f);
      const arr = Array.isArray(j) ? j : Array.isArray(j?.items) ? j.items : Array.isArray(j?.accounts) ? j.accounts : null;
      // 当前号池清空后不能再从旧路径读出已移除的账号。
      if (arr) { list = arr; break; }
    }
    if (list) {
      const now = Date.now();
      const members = [];
      let gptApiOff = 0;
      for (const a of list) {
        if (!a || typeof a !== "object" || isLegacyGxFixture(a)) continue;
        if (apiOn && !apiOn("gpt", arenaGptSwitchKey(a))) { gptApiOff += 1; continue; }
        const st = String(a.status || "").trim();
        const restore = servingTsMs(a.restore_at);
        const bad = /异常|invalid|封|禁|失效|error/i.test(st);
        const limited = /限|cool|rate/i.test(st) && !bad;
        const features = {};
        const featureResets = {}; // hark-quota-adapt-20261215: limits_progress 每项 reset_after（该功能额度重置时间）
        for (const lp of Array.isArray(a.limits_progress) ? a.limits_progress : []) {
          const k = String(lp?.feature_name || "");
          const r = toFiniteNum(lp?.remaining);
          const ra = k ? servingTsMs(lp?.reset_after) : 0;
          if (ra > 0) featureResets[k] = ra;
          if (k && Number.isFinite(r) && (!ra || ra > now)) features[k] = r;
        }
        // hark-quota-adapt-20261215: 网页 / 生图通道限制（ChatGpt2ApiRuntime.IsChannelLimited：limit_web_* / limit_image_*）与 Codex 额外积分（codex_credits）
        const chanUntil = (ch) => { const t = servingTsMs(a[`limit_${ch}_until`]); return t > now ? t : 0; };
        const cc = a.codex_credits && typeof a.codex_credits === "object" ? a.codex_credits : null;
        // hark-quota-serving-20261214: 与模型助手选号同口径的字段（ChatGpt2ApiRuntime / ChatGpt2ApiDotClient.SelectDotAccessToken）：
        //   有效套餐 account_type → type；status 禁用 / 异常不选；status=限流 且 restore_at 未到 = 冷却；limit_codex_until 未到 = Codex 通道额度用完 / 限流
        const effPlan = String(a.account_type || a.type || a.plan || "").trim().toLowerCase() || "free";
        const codexUntil = chanUntil("codex");
        members.push({
          [quotaMember]: memberDigest("chatgpt2api", String(a.email || "").trim().toLowerCase() || (a.user_id ? `uid:${String(a.user_id).trim()}` : "")),
          plan: String(a.type || a.plan || "").toLowerCase() || "free",
          effPlan,
          rank: gptPlanRank(effPlan),
          source: String(a.source_type || "").toLowerCase(),
          tone: bad ? "err" : limited ? "warn" : "ok",
          restoreAt: Number.isFinite(restore) && restore > now ? restore : 0,
          blocked: bad || !String(a.access_token || "").trim(),
          status: bad ? (st === "禁用" ? "已停用" : "账号异常") : "",
          cooling: st === "限流" && !(Number.isFinite(restore) && restore > 0 && restore <= now),
          codexLimitedUntil: Number.isFinite(codexUntil) && codexUntil > now ? codexUntil : 0,
          codexLimitKind: String(a.limit_codex_kind || ""),
          codexResetKnown: a.limit_codex_reset_known === true,
          hasRefresh: !!a.refresh_token,
          lastUsedAt: servingTsMs(a.last_used_at),
          name: arenaTraceMask(a.email || a.name || `账号 ${members.length + 1}`),
          features,
          featureResets,
          webLimitedUntil: chanUntil("web"), webLimitKind: String(a.limit_web_kind || ""),
          imageLimitedUntil: chanUntil("image"), imageLimitKind: String(a.limit_image_kind || ""),
          codexCredits: cc && (cc.unlimited === true || Number(cc.balance) > 0) ? { unlimited: cc.unlimited === true, balance: Math.max(0, Number(cc.balance) || 0) } : null,
          codexReadError: !!String(a.codex_rate_limits_error || "").trim(),
          refreshIssue: gptRefreshIssue(a),
          profileAt: servingTsMs(a.last_refresh_at),
          ...gptCodexWindows(a, members.length) // hark-turn-cost-20261214
        });
      }
      if (members.length || gptApiOff) {
        const p = summarizeGptMembers(members, "GPT2API 号池");
        p.apiOffAccounts = gptApiOff;
        if (gptApiOff) { p.segments.off = gptApiOff; p.badge = members.length ? `${p.badge} · ${gptApiOff} 号 API 关` : `API 全关（${gptApiOff} 号）`; }
        pools.push(p);
      }
    }
  }

  // infinall：按账号积分（credit_total 即剩余，含免费 credit_free）
  {
    const j = safeReadJson(path.join(tpDir, "infinall", "accounts.json"));
    const arr = Array.isArray(j?.accounts) ? j.accounts : Array.isArray(j) ? j : [];
    if (arr.length) {
      let ok = 0, bad = 0, off = 0, infApiOff = 0, credits = 0, free = 0, pro = 0, infOldest = 0;
      const infMembers = []; // hark-quota-serving-20261214
      for (const a of arr) {
        if (!a || typeof a !== "object") continue;
        if (a.enabled === false) { off += 1; continue; }
        if (a.invalid) { bad += 1; continue; }
        if (apiOn && !apiOn("if", a.id)) { off += 1; infApiOff += 1; continue; }
        ok += 1;
        {
          const bal = Math.max(0, Number(a.credit_total) || 0);
          infMembers.push({
            [quotaMember]: memberDigest("infinall", a.id), known: toFiniteNum(a.credit_total) !== null,
            name: arenaTraceMask(a.label || a.email || `账号 ${infMembers.length + 1}`), remain: Math.round(bal * 100) / 100, total: 0, unit: "积分",
            lastUsedAt: servingTsMs(a.last_used), updatedAt: servingTsMs(a.credit_at), limitedUntil: 0, usable: true,
            note: [a.plan ? String(a.plan) : "", Number(a.credit_free) > 0 && Number(a.credit_free) < bal ? `其中免费 ${Math.round(Number(a.credit_free))}` : ""].filter(Boolean).join(" · ")
          });
        }
        { const at = Number(a.credit_at) || 0; if (at > 0 && (!infOldest || at < infOldest)) infOldest = at; }
        credits += Math.max(0, Number(a.credit_total) || 0);
        free += Math.max(0, Number(a.credit_free) || 0);
        pro += Math.max(0, Number(a.credit_pro) || 0);
      }
      pools.push({
        id: "infinall", kind: "infinall", type: "accounts", label: "infinall 账号池", unit: "号", isFreePool: true,
        remain: ok, used: bad, total: arr.length, ratio: arr.length ? ok / arr.length : null,
        accounts: arr.length, healthyAccounts: ok,
        segments: { ok, warn: 0, err: bad, off },
        apiOffAccounts: infApiOff,
        // quota-sync-all-20261214: 站点开着免费不限量活动时（模型助手 v1900 写 infinall/promo.json）与模型助手一样显示「无限」
        amount: (() => { const pr = safeReadJson(path.join(tpDir, "infinall", "promo.json")); return pr?.unlimited ? `无限（${pr.tag ? pr.tag + " " : ""}活动，消耗 0 积分）` : `${Math.round(credits)} 积分`; })(),
        updatedAt: infOldest * 1000,
        members: infMembers,
        promoUnlimited: !!safeReadJson(path.join(tpDir, "infinall", "promo.json"))?.unlimited,
        badge: [!ok && infApiOff ? `API 全关（${infApiOff} 号）` : infApiOff ? `${infApiOff} 号 API 关` : "", pro ? `免费 ${Math.round(free)} · Pro ${Math.round(pro)}` : free && free < credits ? `其中免费 ${Math.round(free)}` : "", arenaStaleText(infOldest)].filter(Boolean).join(" · ")
      });
    }
  }

  // quota-sync-all-20261214: Kiro（模型助手 v1900 起写 kiro/quota-summary.json；账号库加密读不到）：只算启用且 API 开的账号的 Credits
  {
    const ks = safeReadJson(path.join(tpDir, "kiro", "quota-summary.json"));
    const rows = Array.isArray(ks?.accounts) ? ks.accounts : [];
    if (rows.length) {
      let used = 0, limit = 0, ok = 0, exhausted = 0, cooling = 0, off = 0, apiOff = 0, unknown = 0, oldest = 0, nextReset = 0;
      for (const r of rows) {
        if (!r || typeof r !== "object") continue;
        if (r.disabled) { off += 1; continue; }
        if (r.apiOn === false) { off += 1; apiOff += 1; continue; }
        if (!r.known) unknown += 1;
        else { used += Math.max(0, Number(r.used) || 0); limit += Math.max(0, Number(r.limit) || 0); }
        const up = Number(r.updatedAt) || 0; if (up > 0 && (!oldest || up < oldest)) oldest = up;
        if (r.exhausted) { exhausted += 1; const rs = Number(r.resetAt) || 0; if (rs > 0 && (!nextReset || rs < nextReset)) nextReset = rs; }
        else if (r.cooldownKind) cooling += 1;
        else ok += 1;
      }
      const remain = Math.max(0, limit - used);
      pools.push({
        id: "kiro", kind: "kiro", type: limit > 0 ? "meter" : "accounts", label: "Kiro 账号池", unit: limit > 0 ? "Credits" : "号", isFreePool: false,
        remain: limit > 0 ? Math.round(remain * 100) / 100 : ok, used: limit > 0 ? Math.round(used * 100) / 100 : exhausted + cooling,
        total: limit > 0 ? Math.round(limit * 100) / 100 : rows.length, ratio: limit > 0 ? remain / limit : (rows.length ? ok / rows.length : 0),
        accounts: rows.length, healthyAccounts: ok, apiOffAccounts: apiOff,
        segments: { ok, warn: exhausted + cooling, err: 0, off },
        badge: [!ok && !exhausted && !cooling && apiOff ? `API 全关（${apiOff} 号）` : `${ok}/${rows.length} 号可用`, exhausted ? `${exhausted} 号额度用完${nextReset ? `（${quotaFmtTime(nextReset * 1000)} 重置）` : ""}` : "", cooling ? `${cooling} 号冷却` : "", apiOff && (ok || exhausted || cooling) ? `${apiOff} 号 API 关` : "", unknown ? `${unknown} 号未查用量` : "", arenaStaleText(oldest)].filter(Boolean).join(" · "),
        updatedAt: oldest * 1000
      });
    }
  }

  // Gemini（与反重力共用活动账号池，不再读废弃的 gemini-web2api/accounts.json）
  {
    const gemSet = readGeminiAccountSet(tpDir);
    if (gemSet && gemSet.members.length) {
      let ok = 0, warn = 0, off = 0, apiOff = 0;
      for (const m of gemSet.members) {
        if (m.disabled) { off += 1; continue; }
        if (m.apiOn === false) { off += 1; apiOff += 1; continue; }
        if (m.exhausted || !m.usable) warn += 1; else ok += 1;
      }
      pools.push({
        id: "gemini", kind: "gemini", type: "accounts", label: "Gemini 账号池", unit: "号", isFreePool: true,
        remain: ok, used: warn, total: gemSet.members.length, ratio: gemSet.members.length ? ok / gemSet.members.length : null,
        accounts: gemSet.members.length, healthyAccounts: ok, apiOffAccounts: apiOff,
        segments: { ok, warn, err: 0, off },
        badge: [!ok && apiOff ? `API 全关（${apiOff} 号）` : `${ok}/${gemSet.members.length} 号可用`, warn ? `${warn} 号用完` : "", apiOff && ok ? `${apiOff} 号 API 关` : ""].filter(Boolean).join(" · ")
      });
    }
  }

  // Cursor（cursor/accounts.json + API开关/cr.json）：套餐账期额度或已用百分比
  {
    const curSet = readCursorAccountSet(tpDir);
    if (curSet && curSet.members.length) {
      let ok = 0, warn = 0, err = 0, off = 0, apiOff = 0;
      for (const m of curSet.members) {
        if (m.disabled) { off += 1; continue; }
        if (m.apiOn === false) { off += 1; apiOff += 1; continue; }
        if (m.invalid) err += 1;
        else if (m.exhausted || !m.usable) warn += 1;
        else ok += 1;
      }
      pools.push({
        id: "cursor", kind: "cursor", type: "accounts", label: "Cursor 账号池", unit: "号", isFreePool: false,
        remain: ok, used: warn + err, total: curSet.members.length, ratio: curSet.members.length ? ok / curSet.members.length : null,
        accounts: curSet.members.length, healthyAccounts: ok, apiOffAccounts: apiOff,
        segments: { ok, warn, err, off },
        badge: [!ok && apiOff ? `API 全关（${apiOff} 号）` : `${ok}/${curSet.members.length} 号可用`, warn ? `${warn} 号冷却 / 用完` : "", err ? `${err} 号失效` : "", apiOff && ok ? `${apiOff} 号 API 关` : ""].filter(Boolean).join(" · "),
        members: curSet.members
      });
    }
  }

  // Devin（devin/accounts.json + API开关/dv.json）：每日 / 每周剩余百分比
  {
    const dvSet = readDevinAccountSet(tpDir);
    if (dvSet && dvSet.members.length) {
      let ok = 0, warn = 0, err = 0, off = 0, apiOff = 0;
      for (const m of dvSet.members) {
        if (m.disabled) { off += 1; continue; }
        if (m.apiOn === false) { off += 1; apiOff += 1; continue; }
        if (m.blocked) err += 1;
        else if (m.exhausted || !m.usable) warn += 1;
        else ok += 1;
      }
      pools.push({
        id: "devin", kind: "devin", type: "accounts", label: "Devin 账号池", unit: "号", isFreePool: false,
        remain: ok, used: warn + err, total: dvSet.members.length, ratio: dvSet.members.length ? ok / dvSet.members.length : null,
        accounts: dvSet.members.length, healthyAccounts: ok, apiOffAccounts: apiOff,
        segments: { ok, warn, err, off },
        badge: [!ok && apiOff ? `API 全关（${apiOff} 号）` : `${ok}/${dvSet.members.length} 号可用`, warn ? `${warn} 号冷却 / 用完` : "", err ? `${err} 号受限` : "", apiOff && ok ? `${apiOff} 号 API 关` : ""].filter(Boolean).join(" · "),
        members: dvSet.members
      });
    }
  }

  // 新增 11 模式（Augment / SerpentAI / Abacus / Poe / Zed / Factory / Mira / Trae / Amp / Perplexity / GitHub）统一汇总为号池卡片
  for (const [kind, label, fn, isFree] of [
    ["augment", "Augment 账号池", () => readAugmentAccountSet(tpDir), false],
    ["serpentai", "SerpentAI 账号池", () => readSerpentAiAccountSet(tpDir), true],
    ["abacus", "Abacus 账号池", () => readAbacusAccountSet(tpDir), false],
    ["poe", "Poe 账号池", () => readPoeAccountSet(tpDir), false],
    ["zed", "Zed 账号池", () => readZedAccountSet(tpDir), false],
    ["factory", "Factory 账号池", () => readFactoryAccountSet(tpDir), false],
    ["mira", "Mira 账号池", () => readMiraAccountSet(tpDir), false],
    ["trae", "Trae 账号池", () => readTraeAccountSet(tpDir), false],
    ["amp", "Amp 账号池", () => readAmpAccountSet(tpDir), false],
    ["perplexity", "Perplexity 账号池", () => readPerplexityAccountSet(tpDir), false],
    ["github", "GitHub 账号池", () => readGithubAccountSet(tpDir), false]
  ]) {
    let set = null;
    try { set = fn(); } catch {}
    if (!set || !set.members.length) continue;
    let ok = 0, warn = 0, err = 0, off = 0, apiOff = 0;
    for (const m of set.members) {
      if (m.disabled) { off += 1; continue; }
      if (m.apiOn === false) { off += 1; apiOff += 1; continue; }
      if (m.invalid || m.blocked) err += 1;
      else if (m.exhausted || !m.usable) warn += 1;
      else ok += 1;
    }
    pools.push({
      id: kind, kind, type: "accounts", label, unit: "号", isFreePool: isFree,
      remain: ok, used: warn + err, total: set.members.length, ratio: set.members.length ? ok / set.members.length : null,
      accounts: set.members.length, healthyAccounts: ok, apiOffAccounts: apiOff,
      segments: { ok, warn, err, off },
      badge: [!ok && apiOff ? `API 全关（${apiOff} 号）` : `${ok}/${set.members.length} 号可用`, warn ? `${warn} 号冷却 / 用完` : "", err ? `${err} 号失效` : "", apiOff && ok ? `${apiOff} 号 API 关` : ""].filter(Boolean).join(" · "),
      members: set.members
    });
  }

  return pools;
}

// hark-quota-accounts-20261214: 号池模式（反重力 / Kiro / AWS / Hark / Qoder / 豆包 / Gemini）的单号额度与服务账号。
// 数据都来自模型助手自己存的账号库（只读，不调用上游接口、不改账号）：
//   反重力 antigravity/data/accounts.dpapi、Kiro kiro/accounts.dpapi 是 DPAPI（当前 Windows 用户 + 固定 entropy）加密的，
//   用一个短 PowerShell 进程解开，进程内只取额度字段（邮箱按网关追踪同款打码），令牌不出 PowerShell；
//   文件（修改时间 + 大小）变了才重读，同一文件至少隔 60 秒，失败后 5 分钟再试。
//   AWS aws/accounts/*.json 的 quota 段、Hark 分类实例\*\instance-balance.json、Qoder quota_cache.json、豆包 / Gemini accounts.json 是明文。
// 选号规则照模型助手源码（见各 pick 函数）；说不出下一个号（轮询）时每号一行。号池状态栏（buildArenaPoolView）不受影响。
const ARENA_DPAPI = new Map();
const ARENA_DPAPI_SCRIPT = String.raw`$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
function M([string]$e){ $e=("$e").Trim(); if(!$e){return ''}; $at=$e.IndexOf('@'); if($at -gt 2){return $e.Substring(0,2)+'***'+$e.Substring($at)}; if($e.Length -gt 10){return $e.Substring(0,4)+[char]0x2026+$e.Substring($e.Length-3)}; return $e }
function T($d){ if($d -is [DateTime]){ if($d.Year -lt 1971){return 0}; $u=if($d.Kind -eq 'Unspecified'){[DateTime]::SpecifyKind($d,'Utc')}else{$d.ToUniversalTime()}; return [int64](([DateTimeOffset]$u).ToUnixTimeMilliseconds()) }; return ("$d") }
$clear=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($env:ALLDE_DPAPI_FILE),[Text.Encoding]::UTF8.GetBytes($env:ALLDE_DPAPI_ENTROPY),[Security.Cryptography.DataProtectionScope]::CurrentUser)
try { $doc=[Text.Encoding]::UTF8.GetString($clear) | ConvertFrom-Json } finally { [Array]::Clear($clear,0,$clear.Length) }
function N($o,$x,$y){ if($o -eq $null){return 0.0}; $v=$o.$x; if($v -eq $null){$v=$o.$y}; if($v -eq $null){return 0.0}; try{return [double]$v}catch{return 0.0} }
$out=@()
if($env:ALLDE_DPAPI_KIND -eq 'antigravity'){
  foreach($a in @($doc)){
    if($a -eq $null){continue}
    $mods=@{}
    if($a.Models){ foreach($p in $a.Models.PSObject.Properties){ $q=$p.Value; if($q -eq $null){continue}; $mods[[string]$p.Name]=@([int]$q.RemainingPercent,[bool]$q.HasQuotaInfo,[string]$q.ResetTime) } }
    $lims=@{}
    if($a.FamilyLimits){ foreach($p in $a.FamilyLimits.PSObject.Properties){ $l=$p.Value; if($l -eq $null){continue}; $lims[[string]$p.Name]=@{ k=[string]$l.Kind; u=[string]$l.UntilUtc; rk=[bool]$l.ResetKnown } } }
    $grps=@(foreach($g in @($a.Groups)){ if($g -eq $null){continue}; @{ n=[string]$g.DisplayName; ids=@(@($g.ModelIds) | % { [string]$_ }); b=@(foreach($b in @($g.Buckets)){ if($b -eq $null -or $null -eq $b.RemainingFraction){continue}; @{ w=[string]$b.Window; f=[double]$b.RemainingFraction; k=($b.Known -ne $false); r=[string]$b.ResetTime } }) } })
    $out+=@{ id=[string]$a.Id; name=(M $a.Email); tier=[string]$a.Tier; dis=[bool]$a.Disabled; vb=[bool]$a.ValidationBlocked; agy=$a.AgyLoggedIn; lu=(T $a.LastUsedUtc); lq=(T $a.LastQuotaRefreshUtc); cd=(T $a.CooldownUntilUtc); lim=$lims; grp=$grps; mod=$mods }
  }
  $res=@{ ok=1; accounts=$out }
} elseif($env:ALLDE_DPAPI_KIND -like 'agent2api*'){
  foreach($a in @($doc.accounts)){
    if($a -eq $null){continue}
    $nm=[string]$a.label; if(!$nm){$nm=[string]$a.name}; if(!$nm){$nm=[string]$a.email}; if(!$nm){$nm=[string]$a.id}
    $out+=@{ id=[string]$a.id; prov=[string]$a.provider; en=($a.enabled -ne $false); name=(M $nm) }
  }
  $res=@{ ok=1; accounts=$out }
} else {
  $cfg=$doc.Config
  foreach($a in @($doc.Accounts)){
    if($a -eq $null){continue}
    $u=$a.Usage; $row=$null
    if($u -and $u.usageBreakdownList){ foreach($r in @($u.usageBreakdownList)){ if($r -eq $null){continue}; $rt=[string]$r.resourceType; if(!$rt){$rt=[string]$r.type}; if($rt -ieq 'CREDIT' -or [string]$r.displayName -ieq 'Credits'){$row=$r;break}; if($row -eq $null){$row=$r} } }
    $used=0.0; $lim=0.0; $ovc=0.0; $ovcap=0.0; $ove=$false

    if($row){
      $used=N $row 'currentUsageWithPrecision' 'currentUsage'; $lim=N $row 'usageLimitWithPrecision' 'usageLimit'
      $ft=$row.freeTrialInfo; if($ft -eq $null){$ft=$row.freeTrialUsage}
      if($ft -and ([string]$ft.freeTrialStatus -ieq 'ACTIVE')){ $used+=N $ft 'currentUsageWithPrecision' 'currentUsage'; $lim+=N $ft 'usageLimitWithPrecision' 'usageLimit' }
      foreach($b in @($row.bonuses)){ if($b -eq $null){continue}; $st=[string]$b.status; if($st -and $st -ine 'ACTIVE'){continue}; $used+=N $b 'currentUsageWithPrecision' 'currentUsage'; $lim+=N $b 'usageLimitWithPrecision' 'usageLimit' }
      $ovc=N $row 'currentOveragesWithPrecision' 'currentOverages'; $ovcap=N $row 'overageCapWithPrecision' 'overageCap'
      foreach($o in @($u,$row)){ foreach($k in 'overageConfiguration','overageSettings'){ if($o.$k -and ([string]$o.$k.overageStatus -ieq 'ENABLED')){$ove=$true} } }
    }
    $sub=''; if($u -and $u.subscriptionInfo){ $sub=[string]$u.subscriptionInfo.subscriptionTitle }
    $out+=@{ id=[string]$a.Id; name=(M $a.Email); dis=[bool]$a.Disabled; ak=[bool]$a.ApiKey; grp=[string]$a.Group; cd=(T $a.CooldownUtc); cdk=[string]$a.CooldownKind; ua=(T $a.LastUsageRefreshUtc); err=[bool]([string]$a.LastError); has=[bool]$row; used=$used; lim=$lim; ovc=$ovc; ovcap=$ovcap; ove=$ove; ndr=$(if($u){[string]$u.nextDateReset}else{''}); sub=$sub }
  }
  $res=@{ ok=1; routing=[string]$cfg.RoutingMode; group=[string]$cfg.Group; sel=@(@($cfg.SelectedIds) | % { [string]$_ }); accounts=$out }
}
$json=$res | ConvertTo-Json -Depth 8 -Compress
[Console]::Out.Write([regex]::Replace($json,'[^\x00-\x7F]',{ param($m) '\u{0:x4}' -f [int][char]$m.Value }))`;
const ARENA_DPAPI_SPECS = {
  antigravity: { rel: ["antigravity", "data", "accounts.dpapi"], entropy: "ArenaCompanion.Antigravity.Accounts.v1" },
  kiro: { rel: ["kiro", "accounts.dpapi"], entropy: "Arena.Kiro.v1" },
  // hark-chat-quota-20261215: Agent2Api 插件账号（A2aStore accounts.dat，DPAPI + 固定 entropy）：只取 id / 提供商 / 启用 / 掩码名
  "agent2api-web": { rel: ["plugins", "agent2api-data", "agent2api-web-providers", "accounts.dat"], entropy: "ArenaCompanion.agent2api.accounts.v1" },
  "agent2api": { rel: ["plugins", "agent2api-data", "agent2api-providers", "accounts.dat"], entropy: "ArenaCompanion.agent2api.accounts.v1" }
};
let ARENA_DPAPI_B64 = "";
async function arenaDpapiRunNativeHelper(kind, file, entropy) {
  try {
    const helper = await ensureNativeHelper();
    if (!helper) return null;
    const raw = await fs.promises.readFile(file);
    if (!raw || !raw.length) return null;
    const input = raw.toString("base64") + "|" + String(entropy || "") + "\n";
    const out = await new Promise((resolve) => {
      const child = execFile(helper, ["dpapi-unprotect"], {
        windowsHide: true, timeout: 15000, maxBuffer: 16 * 1024 * 1024, encoding: "utf8"
      }, (err, stdout) => {
        if (err) return resolve("");
        resolve(String(stdout || ""));
      });
      try { child.stdin?.end(input); } catch {}
    });
    const line = out.split(/\r?\n/).find((l) => l.startsWith("#"));
    if (!line || line.length <= 1) return null;
    const clear = Buffer.from(line.slice(1).trim(), "base64").toString("utf8").replace(/^\uFEFF/, "");
    if (!clear) return null;
    const doc = JSON.parse(clear);
    return parseArenaDpapiDoc(kind, doc);
  } catch {
    return null;
  }
}
function arenaDpapiRun(kind, file, entropy) {
  return (async () => {
    const fast = await arenaDpapiRunNativeHelper(kind, file, entropy);
    if (fast) return fast;
    return await new Promise((resolve) => {
      if (!ARENA_DPAPI_B64) ARENA_DPAPI_B64 = Buffer.from("$ProgressPreference='SilentlyContinue';\n" + ARENA_DPAPI_SCRIPT, "utf16le").toString("base64");
      try {
        execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", ARENA_DPAPI_B64], {
          windowsHide: true, timeout: 20000, maxBuffer: 8 * 1024 * 1024, encoding: "utf8",
          env: { ...process.env, ALLDE_DPAPI_KIND: kind, ALLDE_DPAPI_FILE: file, ALLDE_DPAPI_ENTROPY: entropy }
        }, (err, stdout) => {
          if (err) return resolve(null);
          try { const j = JSON.parse(String(stdout || "").trim()); resolve(j && j.ok ? j : null); } catch { resolve(null); }
        });
      } catch { resolve(null); }
    });
  })();
}
function arenaLdpFindMasterKey(tpDir) {
  const envHex = String(process.env.ARENA_MASTER_KEY_HEX || "").trim();
  if (/^[0-9a-f]{64}$/i.test(envHex)) return Buffer.from(envHex, "hex");
  const cands = [path.dirname(tpDir), path.dirname(path.dirname(tpDir))];
  for (const dir of cands) {
    try {
      const f = path.join(dir, ".arena-master.key");
      if (!fs.existsSync(f)) continue;
      const hex = fs.readFileSync(f, "ascii").trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) return Buffer.from(hex, "hex");
    } catch {}
  }
  return null;
}
function arenaLdpUnprotectBuf(buf, entropy, masterKey) {
  if (!buf || !masterKey || buf.length < 74) return null;
  if (buf.subarray(0, 10).toString("ascii") !== "ARENA_LDP1") return null;
  const salt = buf.subarray(10, 26);
  const iv = buf.subarray(26, 42);
  const tag = buf.subarray(42, 74);
  const cipher = buf.subarray(74);
  const aad = entropy ? Buffer.from(String(entropy), "utf8") : Buffer.alloc(0);
  const encKey = crypto.createHmac("sha256", masterKey).update(Buffer.concat([Buffer.from([0x45, 0x4e, 0x43, 1]), salt, aad])).digest();
  const macKey = crypto.createHmac("sha256", masterKey).update(Buffer.concat([Buffer.from([0x4d, 0x41, 0x43, 2]), salt, aad])).digest();
  const expectedTag = crypto.createHmac("sha256", macKey).update(buf.subarray(0, 42)).update(cipher).digest();
  if (!crypto.timingSafeEqual(tag, expectedTag)) return null;
  const dec = crypto.createDecipheriv("aes-256-cbc", encKey, iv);
  return Buffer.concat([dec.update(cipher), dec.final()]);
}
function arenaMaskEmailJs(e) {
  const s = String(e || "").trim();
  if (!s) return "";
  const at = s.indexOf("@");
  if (at > 2) return s.slice(0, 2) + "***" + s.slice(at);
  if (s.length > 10) return s.slice(0, 4) + "\u2026" + s.slice(-3);
  return s;
}
function arenaTsJs(v) {
  if (!v) return 0;
  if (typeof v === "number") return v;
  const ms = Date.parse(String(v));
  if (Number.isFinite(ms) && new Date(ms).getUTCFullYear() >= 1971) return ms;
  return String(v);
}
function arenaNumJs(o, x, y) {
  if (!o) return 0;
  const v = o[x] !== undefined && o[x] !== null ? o[x] : o[y];
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
function parseArenaDpapiDoc(kind, doc) {
  try {
    const out = [];
    if (kind === "antigravity") {
      for (const a of Array.isArray(doc) ? doc : []) {
        if (!a) continue;
        const mods = {};
        if (a.Models && typeof a.Models === "object") {
          for (const [k, q] of Object.entries(a.Models)) {
            if (!q) continue;
            mods[k] = [Math.trunc(Number(q.RemainingPercent) || 0), Boolean(q.HasQuotaInfo), String(q.ResetTime || "")];
          }
        }
        const lims = {};
        if (a.FamilyLimits && typeof a.FamilyLimits === "object") {
          for (const [k, l] of Object.entries(a.FamilyLimits)) {
            if (!l) continue;
            lims[k] = { k: String(l.Kind || ""), u: String(l.UntilUtc || ""), rk: Boolean(l.ResetKnown) };
          }
        }
        const grps = (Array.isArray(a.Groups) ? a.Groups : []).filter(Boolean).map((g) => ({
          n: String(g.DisplayName || ""),
          ids: (Array.isArray(g.ModelIds) ? g.ModelIds : []).map((x) => String(x || "")),
          b: (Array.isArray(g.Buckets) ? g.Buckets : []).filter((b) => b && b.RemainingFraction !== null && b.RemainingFraction !== undefined).map((b) => ({
            w: String(b.Window || ""),
            f: Number(b.RemainingFraction) || 0,
            k: b.Known !== false,
            r: String(b.ResetTime || "")
          }))
        }));
        out.push({ id: String(a.Id || ""), name: arenaMaskEmailJs(a.Email), tier: String(a.Tier || ""), dis: Boolean(a.Disabled), vb: Boolean(a.ValidationBlocked), agy: a.AgyLoggedIn, lu: arenaTsJs(a.LastUsedUtc), lq: arenaTsJs(a.LastQuotaRefreshUtc), cd: arenaTsJs(a.CooldownUntilUtc), lim: lims, grp: grps, mod: mods });
      }
      return { ok: 1, accounts: out };
    }
    if (kind.startsWith("agent2api")) {
      for (const a of Array.isArray(doc?.accounts) ? doc.accounts : []) {
        if (!a) continue;
        const nm = String(a.label || a.name || a.email || a.id || "");
        out.push({ id: String(a.id || ""), prov: String(a.provider || ""), en: a.enabled !== false, name: arenaMaskEmailJs(nm) });
      }
      return { ok: 1, accounts: out };
    }
    const cfg = doc?.Config || {};
    for (const a of Array.isArray(doc?.Accounts) ? doc.Accounts : []) {
      if (!a) continue;
      const u = a.Usage || null;
      let row = null;
      if (u && Array.isArray(u.usageBreakdownList)) {
        for (const r of u.usageBreakdownList) {
          if (!r) continue;
          const rt = String(r.resourceType || r.type || "");
          if (/^CREDIT$/i.test(rt) || /^Credits$/i.test(String(r.displayName || ""))) { row = r; break; }
          if (!row) row = r;
        }
      }
      let used = 0, lim = 0, ovc = 0, ovcap = 0, ove = false;
      if (row) {
        used = arenaNumJs(row, "currentUsageWithPrecision", "currentUsage");
        lim = arenaNumJs(row, "usageLimitWithPrecision", "usageLimit");
        const ft = row.freeTrialInfo || row.freeTrialUsage;
        if (ft && /^ACTIVE$/i.test(String(ft.freeTrialStatus || ""))) {
          used += arenaNumJs(ft, "currentUsageWithPrecision", "currentUsage");
          lim += arenaNumJs(ft, "usageLimitWithPrecision", "usageLimit");
        }
        for (const b of Array.isArray(row.bonuses) ? row.bonuses : []) {
          if (!b) continue;
          const st = String(b.status || "");
          if (st && !/^ACTIVE$/i.test(st)) continue;
          used += arenaNumJs(b, "currentUsageWithPrecision", "currentUsage");
          lim += arenaNumJs(b, "usageLimitWithPrecision", "usageLimit");
        }
        ovc = arenaNumJs(row, "currentOveragesWithPrecision", "currentOverages");
        ovcap = arenaNumJs(row, "overageCapWithPrecision", "overageCap");
        for (const o of [u, row]) {
          if (!o) continue;
          for (const k of ["overageConfiguration", "overageSettings"]) {
            if (o[k] && /^ENABLED$/i.test(String(o[k].overageStatus || ""))) ove = true;
          }
        }
      }
      const sub = u && u.subscriptionInfo ? String(u.subscriptionInfo.subscriptionTitle || "") : "";
      out.push({ id: String(a.Id || ""), name: arenaMaskEmailJs(a.Email), dis: Boolean(a.Disabled), ak: Boolean(a.ApiKey), grp: String(a.Group || ""), cd: arenaTsJs(a.CooldownUtc), cdk: String(a.CooldownKind || ""), ua: arenaTsJs(a.LastUsageRefreshUtc), err: Boolean(String(a.LastError || "")), has: Boolean(row), used, lim, ovc, ovcap, ove, ndr: u ? String(u.nextDateReset || "") : "", sub });
    }
    return { ok: 1, routing: String(cfg.RoutingMode || ""), group: String(cfg.Group || ""), sel: (Array.isArray(cfg.SelectedIds) ? cfg.SelectedIds : []).map((x) => String(x || "")), accounts: out };
  } catch { return null; }
}
function arenaLdpReadLinuxSync(kind, file, entropy, tpDir) {
  try {
    const mk = arenaLdpFindMasterKey(tpDir);
    if (!mk) return null;
    const raw = fs.readFileSync(file);
    const clear = arenaLdpUnprotectBuf(raw, entropy, mk);
    if (!clear) return null;
    const doc = JSON.parse(clear.toString("utf8").replace(/^\uFEFF/, ""));
    return parseArenaDpapiDoc(kind, doc);
  } catch { return null; }
}
// 同步取缓存；需要时在后台重读，读完通知界面。返回 { data, pending }
// allde-quota-patch-20261215: opts.force 跳过「同一文件至少隔 60 秒」的节流（只给本轮消耗的最终读数用，文件没变时照样不重读）
function arenaDpapiRead(kind, tpDir, opts = {}) {
  const spec = ARENA_DPAPI_SPECS[kind];
  if (!spec || !tpDir) return { data: null, pending: null };
  const file = path.join(tpDir, ...spec.rel);
  let st = null;
  try { st = fs.statSync(file); } catch {}
  let e = ARENA_DPAPI.get(file);
  if (!e) { e = { sig: "", data: null, pending: null, spawnAt: 0, failAt: 0 }; ARENA_DPAPI.set(file, e); }
  if (!st) { e.sig = "-"; e.data = null; return { data: null, pending: null }; }
  const sig = `${st.mtimeMs}:${st.size}`;
  const now = Date.now();
  if (e.sig !== sig && !e.pending && now - e.spawnAt >= (opts.force ? 0 : 10e3) && now - e.failAt >= 60e3) {
    e.spawnAt = now;
    if (process.platform !== "win32") {
      const j = arenaLdpReadLinuxSync(kind, file, spec.entropy, tpDir);
      if (j) { e.sig = sig; e.data = j; arenaDpapiChanged(); } else e.failAt = Date.now();
    } else {
      e.pending = arenaDpapiRun(kind, file, spec.entropy).then((j) => {
        e.pending = null;
        if (j) { e.sig = sig; e.data = j; arenaDpapiChanged(); } else e.failAt = Date.now();
        return j;
      });
    }
  }
  return { data: e.data, pending: e.pending };
}
async function arenaDpapiPrime(tpDir) {
  const waits = Object.keys(ARENA_DPAPI_SPECS).map((k) => arenaDpapiRead(k, tpDir).pending).filter(Boolean);
  if (waits.length) await Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, 20000))]);
}
// allde-quota-patch-20261215: 本轮消耗的最终读数前调用——反重力账号库（accounts.dpapi）在磁盘上变了就立刻解开重读（不等 60 秒节流），
//   等它读完（最多 maxWaitMs）后让号池轮询把新的账号额度装进概览。文件没变就什么都不做。返回是否重读过。
async function refreshArenaAgQuotaNow(maxWaitMs = 8000) {
  const data = ARENA_CACHE.data;
  if (!data) return false;
  const list = (Array.isArray(data.assistants) && data.assistants.length ? data.assistants : [data]).filter((ov) => ov && ov._tpDir);
  const waits = [];
  for (const ov of list) {
    try { const r = arenaDpapiRead("antigravity", ov._tpDir, { force: true }); if (r.pending) waits.push(r.pending); } catch {}
  }
  if (!waits.length) return false;
  await Promise.race([Promise.all(waits), new Promise((r) => { const t = setTimeout(r, maxWaitMs); try { t.unref?.(); } catch {} })]);
  for (const ov of list) ov._poolSig = "";
  try { await pollArenaPoolChangesAsync({ force: true }); } catch {}
  return true;
}
let arenaDpapiTimer = null;
function arenaDpapiChanged() {
  if (arenaDpapiTimer) return;
  arenaDpapiTimer = setTimeout(() => {
    arenaDpapiTimer = null;
    const data = ARENA_CACHE.data;
    if (!data) return;
    for (const ov of (Array.isArray(data.assistants) && data.assistants.length ? data.assistants : [data])) if (ov) ov._poolSig = "";
    void pollArenaPoolChangesAsync({ force: true }).catch(() => {});
  }, 50);
}

// 反重力 / 模型助手写的时间：ISO（2026-12-06T19:20:43Z）、agy 的「Mon 2026-12-07 3:20 AM CST (UTC+08:00)」、秒 / 毫秒
function arenaParseResetMs(v) {
  if (v === null || v === void 0 || v === "") return 0;
  if (typeof v === "number") return v <= 0 ? 0 : v > 1e11 ? v : v * 1000;
  const s = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return arenaParseResetMs(Number(s));
  const m = /(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?.*?\(UTC([+-])(\d{2}):(\d{2})\)/i.exec(s);
  if (m) {
    let h = Number(m[4]) % 12;
    if (!m[7]) h = Number(m[4]); else if (/pm/i.test(m[7])) h += 12;
    const off = (m[8] === "-" ? -1 : 1) * (Number(m[9]) * 60 + Number(m[10]));
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), h, Number(m[5]), Number(m[6] || 0)) - off * 60e3;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) && t > 0 ? t : 0;
}
// 已过重置时间的百分比 / 用量按「已重置」看（与模型助手 ProjectModel / ProjectedUsage 同向的简化：到点回满，下次重置未知）
function arenaRollPct(pct, resetAt) {
  const now = Date.now();
  if (pct >= 0 && pct < 100 && resetAt > 0 && resetAt <= now) return { pct: 100, resetAt: 0 };
  return { pct, resetAt: resetAt > now ? resetAt : 0 };
}

// 反重力：模型族（AntigravityModelCatalog.QuotaFamilyForModel）
function agQuotaFamily(model) {
  const m = String(model || "").toLowerCase();
  if (m.includes("argon")) return "argon";
  if (m.includes("claude") || m.includes("gpt-oss")) return "claude";
  if (m.includes("image")) return "image";
  return "gemini";
}
const AG_FAMILY_LABEL = { claude: "Claude", argon: "Gemini Argon", image: "生图", gemini: "Gemini" };
// StripModelPrefix + NormalizeClaudeAndSuffix
function agCleanModel(model) {
  let m = String(model || "").trim();
  for (let i = 0; i < 4; i++) { const s = m.replace(/^(?:反重力\s*(?:gemini)?\s*[：:]|antigravity(?:-gemini)?\/|gemini-web\/|gemini\s*[：:]|gemini\/|models\/)\s*/i, "").trim(); if (s === m) break; m = s; }
  m = m.replace(/(\s*\[1m\]|-1m)$/i, "").trim();
  if (/^claude-/i.test(m)) m = m.replace(/(\d)\.(\d)/g, "$1-$2").replace(/^(claude-[a-z0-9-]+)-\d{8}$/i, "$1");
  return m.toLowerCase();
}
function readAgAccountSet(tpDir) {
  const { data } = arenaDpapiRead("antigravity", tpDir);
  if (!data || !Array.isArray(data.accounts)) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const members = data.accounts.filter((a) => a && a.id).map((a) => {
    const models = {};
    for (const [k, v] of Object.entries(a.mod || {})) if (Array.isArray(v)) models[String(k).toLowerCase()] = { pct: Number(v[0]), has: !!v[1], resetAt: arenaParseResetMs(v[2]) };
    const limits = {};
    for (const [k, v] of Object.entries(a.lim || {})) { const u = arenaParseResetMs(v?.u); if (u > Date.now()) limits[String(k).toLowerCase()] = { kind: String(v?.k || ""), until: u, resetKnown: !!v?.rk }; }
    const groups = (Array.isArray(a.grp) ? a.grp : []).map((g) => ({ name: String(g?.n || ""), ids: Array.isArray(g?.ids) ? g.ids.map((x) => String(x)) : [], buckets: (Array.isArray(g?.b) ? g.b : []).map((b) => ({ win: String(b?.w || ""), frac: Number(b?.f), known: b?.k !== false, resetAt: arenaParseResetMs(b?.r) })) }));
    return {
      id: String(a.id), name: String(a.name || "（未命名账号）"), tier: String(a.tier || ""),
      disabled: !!a.dis, blocked: !!a.vb, agy: a.agy === true ? true : a.agy === false ? false : null,
      apiOn: !apiOn || apiOn("ag", a.id), lastUsedAt: arenaParseResetMs(a.lu), quotaAt: arenaParseResetMs(a.lq),
      limits, groups, models
    };
  });
  return { kind: "antigravity", label: "反重力", members };
}
// AntigravityRuntime.Quota：精确模型，否则「模型-」前缀里最高的一档
function agModelQuota(m, clean) {
  const pick = (q) => (q && q.pct >= 0 ? { ...q, ...arenaRollPct(q.pct, q.resetAt) } : null);
  let best = pick(m.models[clean]);
  if (best) return best;
  for (const [k, q] of Object.entries(m.models)) {
    if (!k.startsWith(clean + "-")) continue;
    const p = pick(q);
    if (p && (!best || p.pct > best.pct)) best = p;
  }
  return best;
}
// allde-quota-patch-20261215: 该模型族所在分组（有用量窗口的那组：Gemini Models / Claude and GPT models…），额度指示与本轮消耗共用
function agFamilyGroup(m, clean, fam) {
  const famRe = fam === "claude" ? /claude|gpt/i : fam === "argon" ? /argon/i : fam === "image" ? /image|图/i : /gemini/i;
  return m.groups.find((g) => (g.buckets.length && g.name && famRe.test(g.name) && !(fam === "gemini" && /argon/i.test(g.name))) || g.buckets.length && Array.isArray(g.ids) && g.ids.some((id) => clean === String(id).toLowerCase() || clean.startsWith(String(id).toLowerCase() + "-"))) || null;
}
function agWindowLabel(win) {
  return /week/i.test(win) ? "每周" : /^(\d+)h$/i.test(win) ? `${/^(\d+)h$/i.exec(win)[1]} 小时` : /day|daily/i.test(win) ? "每日" : /month/i.test(win) ? "每月" : (win || "窗口");
}
function agWindowMinutes(win) {
  const h = /^(\d+)h$/i.exec(String(win || ""));
  return h ? Number(h[1]) * 60 : /week/i.test(win) ? 10080 : /day|daily/i.test(win) ? 1440 : /month/i.test(win) ? 43200 : 0;
}
// allde-quota-patch-20261215: 网关追踪里最近一次「[反重力] 选中 X」（按追踪的模式名记，不会被同分类下 Gemini 网页版的「选中」盖掉）
function agLastPickFrom(lastPicks, model = "", members = null) {
  if (!lastPicks || typeof lastPicks !== "object") return null;
  const pickBy = (re) => {
    let best = null;
    for (const [k, v] of Object.entries(lastPicks)) {
      if (!k.startsWith("mode:") || !v || !re.test(String(v.mode || ""))) continue;
      if (!best || Number(v.at) > Number(best.at)) best = v;
    }
    return best;
  };
  if (model && arenaGeminiWebModel(model)) {
    const gp = pickBy(/gemini/i);
    if (gp) {
      if (!Array.isArray(members) || !members.length) return gp;
      const low = String(gp.name || "").trim().toLowerCase();
      if (low && members.some((m) => String(m?.name || "").trim().toLowerCase() === low || String(m?.id || "").trim().toLowerCase() === low)) return gp;
    }
  }
  return pickBy(/反重力|antigravity/i);
}
// Gemini 前缀模型（Gemini：/ Gemini: / gemini/ / gemini-web/ / 反重力Gemini：/ antigravity-gemini/）；
// 读取真实 Gemini 网页端（gemini.google.com/usage）5 小时 / 每周额度，独立于反重力 CLI（agy usage）额度
function arenaGeminiWebModel(model) {
  const s = String(model || "").trim();
  if (!s) return false;
  return /^(?:gemini\s*[：:]|gemini\/|gemini-web\/|antigravity-gemini\/|反重力\s*gemini\s*[：:])/i.test(s) || detectArenaModelPrefixKind(s) === "gemini";
}
// 已过重置时间的窗口不展示，不能把预测的回满当成实测值。
// allde-ag-real-quota-20261216: agy usage 剩余比例精度到万分之一；整数四舍五入会把 0.9967 显示成「100%」（像没用过），
//   所以 99.5%–100% 之间与 1% 以下保留两位小数（向下取，不把用过的显示成 100%）
function agPctText(ratio) {
  const p = Math.max(0, Math.min(1, Number(ratio) || 0)) * 100;
  if (p >= 99.995) return "100%";
  if (p >= 99.5 || (p > 0 && p < 1)) return `${Math.floor(p * 100) / 100}%`;
  return `${Math.round(p)}%`;
}
function agBucketRows(m, clean, fam) {
  const rows = [];
  const grp = m && clean ? agFamilyGroup(m, clean, fam) : null;
  if (!grp) return rows;
  for (const b of grp.buckets) {
    if (!b.known || !Number.isFinite(b.frac)) continue;
    if (b.resetAt && b.resetAt <= Date.now()) continue;
    const r = quotaClamp01(b.frac);
    rows.push({ label: agWindowLabel(b.win), windowMin: agWindowMinutes(b.win), value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: b.resetAt ? `${quotaFmtTime(b.resetAt)} 重置` : "" });
  }
  return rows;
}
// AntigravityRuntime.SelectCandidateAccountsLocked(api: true)：启用 + 未要求安全验证 + API 开 + 该模型族未限额 + 额度快照未用完；
//   排序：agy 未登录的放后 → 该模型剩余多的优先 → 最久没用的优先；同一对话 30 分钟粘在上次的号（网关追踪最近一次「选中」对上就用它）。
function agServingView(set, ctx) {
  const clean = agCleanModel(ctx.model);
  const fam = agQuotaFamily(clean);
  const list = set.members.map((m) => {
    const q = clean ? agModelQuota(m, clean) : null;
    const lim = m.limits[fam] || null;
    const exhausted = !!(q && q.has && q.pct <= 0);
    // hark-quota-adapt-20261215: 模型族限额 kind=quota 也是额度用完（FamilyLimits）；重置时间取限额到期 / 该模型快照重置时间里晚的那个
    const exQuota = exhausted || !!(lim && /quota/i.test(lim.kind || ""));
    const exUntil = Math.max(lim && /quota/i.test(lim.kind || "") ? lim.until : 0, exhausted && q ? q.resetAt || 0 : 0);
    return { m, q, lim, exhausted: exQuota, exUntil, exKnown: !(lim && /quota/i.test(lim.kind || "") && lim.resetKnown === false && !(exhausted && q && q.resetAt)), eligible: !m.disabled && !m.blocked && m.apiOn && !lim && !exhausted };
  });
  if (!list.length) return null;
  const eligible = list.filter((x) => x.eligible).sort((a, b) =>
    ((a.m.agy === false ? 1 : 0) - (b.m.agy === false ? 1 : 0)) || ((b.q ? b.q.pct : 50) - (a.q ? a.q.pct : 50)) || ((a.m.lastUsedAt || 0) - (b.m.lastUsedAt || 0)));
  const status = (x) => [x.m.disabled ? "已停用" : "", x.m.blocked ? "需安全验证" : "", !x.m.disabled && !x.m.apiOn ? "API 关" : "", x.lim && !x.exhausted ? quotaRateText(x.lim.until) : "", x.m.agy === false ? "agy 未登录" : ""].filter(Boolean).join(" · ");
  // allde-ag-real-quota-20261216: 账号行只写 agy usage 真实给出的窗口（5 小时 / 每周…），不再写「Gemini xx%」——
  //   那个数是模型助手按分组窗口取最小值推出来的模型级百分比（AntigravityRuntime.QuotaForModel），不是上游单独给的额度项
  const shortRow = (x) => {
    if (x.exhausted) return quotaExhaustedRow(x.m.name, x.exUntil, x.exKnown, status(x));
    const br = agBucketRows(x.m, clean, fam);
    const w = primaryQuotaRow(br) || br[0] || null;
    const r = w ? w.ratio : null;
    return { label: x.m.name, value: br.length ? br.map((b) => `${b.label} ${agPctText(b.ratio)}`).join(" · ") : "—", ratio: r, tone: x.eligible ? (r !== null ? quotaToneByRatio(r) : "") : "err", sub: [w && w.sub ? w.sub : "", status(x)].filter(Boolean).join(" · ") };
  };
  const titlePrefix = String(ctx?.kindLabel || "").trim() || "反重力";
  if (!eligible.length) return arenaNoneView(titlePrefix, list.slice(0, 6).map(shortRow));
  const lp = ctx.lastPick;
  let pick = lp && lp.name && Number(lp.at) > Date.now() - 30 * 60e3 ? eligible.find((x) => x.m.name === lp.name) : null;
  if (!pick) pick = eligible[0];
  // allde-ag-real-quota-20261216: 只显示该模型族所在分组里 agy usage 真实给出剩余比例的窗口（每周 / 5 小时…）；
  //   原来第一行「Gemini 剩余 x%」是模型助手由这些窗口取最小值推出的模型级百分比（不是上游单独的额度项），去掉。没读到任何窗口就不显示。
  const rows = agBucketRows(pick.m, clean, fam);
  if (rows.length && pick.m.agy === false) rows[rows.length - 1].sub = [rows[rows.length - 1].sub, "agy 未登录"].filter(Boolean).join(" · ");
  if (!rows.length) return null; // 该账号没有这个模型的额度数据
  const worst = primaryQuotaRow(rows) || rows[0];
  return { kind: "limit", ratio: worst.ratio, tone: worst.tone, label: agPctText(worst.ratio), title: `${titlePrefix} · ${pick.m.name}`, rows, account: { name: pick.m.name, plan: pick.m.tier } };
}

// hark-quota-adapt-20261215: 全部额度用完时标签写「额度用完」（不再笼统「无可用号」）
function arenaNoneView(name, rows) {
  const allEx = rows.length > 0 && rows.every((r) => /^额度用完/.test(String(r.value || "")));
  return { kind: "limit", ratio: 0, tone: "err", label: allEx ? "额度用完" : "无可用号", headline: allEx ? "额度用完" : "无可用账号", title: `${name} · ${allEx ? "额度用完" : "无可用账号"}`, rows };
}
// hark-quota-adapt-20261215: 轮换时主数字是这些可用号的平均剩余（有百分比时），不再是「轮换 N 号」账号数
function arenaRotateView(name, rows) {
  const rs = rows.map((r) => r.ratio).filter((r) => r !== null && r !== void 0 && Number.isFinite(r));
  const avg = rs.length ? quotaClamp01(rs.reduce((a, b) => a + b, 0) / rs.length) : null;
  if (avg !== null) return { kind: "limit", ratio: avg, tone: quotaToneByRatio(avg), label: quotaPct(avg), title: `${name} · ${rows.length} 号轮换`, rows };
  const w = primaryQuotaRow(rows);
  return { kind: "accounts", ratio: null, tone: w && w.tone === "err" ? "warn" : "", label: `${rows.length} 号有额度`, title: `${name} · ${rows.length} 号轮换`, rows };
}
function arenaAmountRow(label, remain, total, unit, resetAt) {
  const r = total > 0 ? quotaClamp01(remain / total) : null;
  return { label, remain, total, unit: unit || "额度", resetAt, value: `剩余 ${quotaFmtAmt(remain)}${total > 0 ? ` / ${quotaFmtAmt(total)}` : ""}${unit ? " " + unit : ""}`, ratio: r, tone: r !== null ? quotaToneByRatio(r) : (remain > 0 ? "" : "err"), sub: resetAt > Date.now() ? `${quotaFmtTime(resetAt)} 重置` : "" };
}
// 单号视图：rows 是该账号的额度行；没有额度行返回 null（隐藏）
function arenaSingleView(name, m, rows) {
  if (!rows.length) return null;
  const worst = primaryQuotaRow(rows) || rows[0];
  return { kind: worst.ratio !== null && worst.ratio !== void 0 ? "limit" : "balance", ratio: worst.ratio ?? null, tone: worst.tone || "", label: worst.ratio !== null && worst.ratio !== void 0 ? quotaPct(worst.ratio) : String(worst.value || "").replace(/^剩余 /, ""), title: `${name} · ${m.name}`, rows, account: { name: m.name } };
}
// 通用：最近一次网关「选中」（30 分钟粘性内）→ 唯一可用号 → 规则 pick → 轮询时每号一行
function arenaPickServing(name, members, ctx, rowsOf, rulePick) {
  if (!members.length) return null;
  const usable = members.filter((m) => m.usable);
  const shortRow = (m) => {
    if (m.exhausted) return quotaExhaustedRow(m.name, m.exUntil, m.exKnown !== false, m.status || ""); // hark-quota-adapt-20261215
    const rows = rowsOf(m);
    const w = primaryQuotaRow(rows) || rows[0] || null;
    return { label: m.name, value: rows.length ? rows.map((x) => `${x.label} ${x.ratio !== null && x.ratio !== void 0 ? quotaPct(x.ratio) : String(x.value || "").replace(/^剩余 /, "")}`).join(" · ") : "—", ratio: w ? w.ratio ?? null : null, tone: m.usable ? (w?.tone || "") : "err", sub: [w && w.sub ? w.sub : "", m.status || ""].filter(Boolean).join(" · ") };
  };
  if (!usable.length) return arenaNoneView(name, members.slice(0, 6).map(shortRow));
  const lp = ctx.lastPick;
  let m = lp && lp.name && Number(lp.at) > Date.now() - 30 * 60e3 ? usable.find((x) => x.name === lp.name) : null;
  if (!m && usable.length === 1) m = usable[0];
  if (!m && rulePick) m = rulePick(usable) || null;
  if (m) return arenaSingleView(name, m, rowsOf(m));
  const rows = usable.slice(0, 6).map(shortRow);
  return rows.some((r) => r.value !== "—") ? arenaRotateView(name, rows) : null;
}

// Kiro：KiroRuntime.EligibleIdentities（启用 + 非 API Key + API 开 + 分组 / 选中范围）且未额度用完、未冷却；
//   路由 fillFirst → 第一个；leastUsed → 剩余最多；roundRobin / random → 说不出下一个（每号一行）。同会话粘性靠网关追踪「选中」。
function readKiroAccountSet(tpDir) {
  const { data } = arenaDpapiRead("kiro", tpDir);
  if (!data || !Array.isArray(data.accounts)) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const sel = new Set((Array.isArray(data.sel) ? data.sel : []).map((x) => String(x)));
  const group = String(data.group || "");
  const now = Date.now();
  const members = data.accounts.filter((a) => a && a.id && !a.ak).map((a) => {
    let used = Math.max(0, Number(a.used) || 0);
    const limit = Math.max(0, Number(a.lim) || 0);
    let resetAt = arenaParseResetMs(a.ndr);
    const expired = resetAt > 0 && resetAt <= now;
    const overage = !!a.ove || (Number(a.ovcap) > 0 && Number(a.ovc) < Number(a.ovcap));
    const exhausted = !expired && !!a.has && limit > 0 && used + 1e-6 >= limit && !overage;
    const cdUntil = arenaParseResetMs(a.cd);
    const on = !apiOn || apiOn("kiro", a.id);
    const inScope = (!group || String(a.grp || "") === group) && (!sel.size || sel.has(String(a.id)));
    const cooling = cdUntil > now;
    // hark-quota-adapt-20261215: 冷却原因是额度（CooldownKind 含 quota / limit）也按额度用完显示，重置时间取冷却到期或月度重置
    const cdQuota = cooling && /quota|limit|exhaust/i.test(String(a.cdk || ""));
    const ex = exhausted || cdQuota;
    return {
      id: String(a.id), name: String(a.name || "（未命名账号）"), known: !!a.has && limit > 0 && !expired, used, limit, resetAt, plan: String(a.sub || ""), inScope,
      usable: !a.dis && on && inScope && !exhausted && !cooling,
      exhausted: ex && !a.dis && on, exUntil: Math.max(cdQuota ? cdUntil : 0, exhausted ? resetAt : 0),
      status: [a.dis ? "已停用" : "", !a.dis && !on ? "API 关" : "", cooling && !cdQuota ? quotaRateText(cdUntil) : "", !a.has && a.err ? "用量读取失败" : expired ? "重置待刷新" : ""].filter(Boolean).join(" · ")
    };
  });
  return { kind: "kiro", label: "Kiro", routing: String(data.routing || "roundRobin"), members };
}
function kiroRows(m) { return m.known ? [arenaAmountRow("Credits", Math.max(0, m.limit - m.used), m.limit, "", m.resetAt)] : []; }
function kiroServingView(set, ctx) {
  const rule = set.routing === "fillFirst" ? (u) => u[0] : set.routing === "leastUsed" ? (u) => [...u].sort((a, b) => (b.limit - b.used) - (a.limit - a.used))[0] : null;
  return arenaPickServing("Kiro", set.members, ctx, kiroRows, rule);
}

// AWS（AWS Quick）：aws/accounts/*.json 明文（令牌字段本身是 dpapi1: 密文，这里不读）；quota.monthly / session / overage_monthly 是官方 profile/usage 的快照。
//   选号（AwsPool）：启用 + API 开 + 不需重新登录 + 未冷却；会话粘性记在 aws/gateway-sessions.json（sticky_account_id，30 分钟内的最近一条）。
function readAwsAccountSet(tpDir) {
  const dir = path.join(tpDir, "aws", "accounts");
  let names = [];
  try { names = fs.readdirSync(dir).filter((f) => /\.json$/i.test(f)); } catch { return null; }
  if (!names.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const cds = safeReadJson(path.join(tpDir, "aws", "quota-cooldowns.json")) || {};
  const now = Date.now();
  const bucket = (b) => {
    if (!b || typeof b !== "object") return null;
    const lim = toFiniteNum(b.limit), used = toFiniteNum(b.used), rem = toFiniteNum(b.remaining) ?? (lim !== null && used !== null ? lim - used : null);
    if (!Number.isFinite(rem)) return null;
    let resetAt = arenaParseResetMs(b.resets_at);
    let remain = Number.isFinite(rem) ? Math.max(0, rem) : 0;
    if (resetAt && resetAt <= now) return null;
    return { remain, limit: Number.isFinite(lim) ? Math.max(0, lim) : 0, resetAt };
  };
  const members = [];
  for (const f of names) {
    const a = safeReadJson(path.join(dir, f));
    if (!a || typeof a !== "object" || !a.id) continue;
    const q = a.quota && typeof a.quota === "object" ? a.quota : {};
    const cd = cds[a.id] && typeof cds[a.id] === "object" ? cds[a.id] : null;
    const cdUntil = cd ? arenaParseResetMs(cd.until) : 0;
    const on = !apiOn || apiOn("aw", a.id);
    const cooling = cdUntil > now;
    // hark-quota-adapt-20261215: 每月额度剩 0 且没有可用超额 = 额度用完（之前仍算可用）；冷却原因 quota 同样算额度用完
    const mo = bucket(q.monthly), se = bucket(q.session), ov = bucket(q.overage_monthly);
    const moEmpty = !!mo && mo.limit > 0 && mo.remain <= 0 && !(ov && ov.limit > 0 && ov.remain > 0);
    const cdQuota = cooling && String(cd?.reason || "") === "quota";
    const ex = moEmpty || cdQuota;
    members.push({
      id: String(a.id), name: arenaTraceMask(a.email || a.display_name || a.id), lastUsedAt: servingTsMs(a.last_used_at),
      monthly: mo, session: se, overage: ov, unit: "分钟",
      usable: !a.disabled && on && !a.needs_relogin && !cooling && !moEmpty,
      exhausted: ex && !a.disabled && on, exUntil: Math.max(cdQuota ? cdUntil : 0, moEmpty ? mo.resetAt || 0 : 0),
      status: [a.disabled ? "已停用" : "", !a.disabled && !on ? "API 关" : "", a.needs_relogin ? "需重新登录" : "", cooling && !cdQuota ? quotaRateText(cdUntil) : ""].filter(Boolean).join(" · ")
    });
  }
  let sticky = "";
  const gs = safeReadJson(path.join(tpDir, "aws", "gateway-sessions.json"));
  if (Array.isArray(gs?.sessions)) {
    // last_used 是 .NET ticks（100ns，自 0001-01-01）
    const tickMs = (t) => { const n = Number(t); return n > 6e17 ? (n - 621355968000000000) / 1e4 : servingTsMs(t); };
    const s = gs.sessions.filter((x) => x && x.sticky_account_id).sort((a, b) => tickMs(b.last_used) - tickMs(a.last_used))[0];
    if (s && tickMs(s.last_used) > now - 30 * 60e3) sticky = String(s.sticky_account_id);
  }
  return { kind: "aws", label: "AWS", sticky, members };
}
function awsRows(m) {
  const rows = [];
  if (m.monthly) rows.push(arenaAmountRow("每月", m.monthly.remain, m.monthly.limit, m.unit, m.monthly.resetAt));
  if (m.session && (m.session.limit > 0 || m.session.remain > 0)) rows.push(arenaAmountRow("会话", m.session.remain, m.session.limit, m.unit, m.session.resetAt));
  if (m.overage && m.overage.limit > 0) rows.push(arenaAmountRow("超额", m.overage.remain, m.overage.limit, m.unit, m.overage.resetAt));
  return rows;
}
function awsServingView(set, ctx) {
  return arenaPickServing("AWS", set.members, ctx, awsRows, (u) => (set.sticky ? u.find((m) => m.id === set.sticky) : null) || null);
}

// Hark：账号池选中的实例（第三方\hark\config.json accountPoolEnabledIds = 实例目录 SHA256(大写全路径) 标识），
//   每个实例的 instance-balance.json 记了官网 /api/billing/summary 的日 / 月两档（HarkDaily / HarkMonth）。网关优先用上次成功的实例（进程内记录），外面只能靠追踪「选中」。
function readHarkAccountSet(tpDir, dataRoot) {
  const cfg = safeReadJson(path.join(tpDir, "hark", "config.json"));
  const ids = new Set((Array.isArray(cfg?.accountPoolEnabledIds) ? cfg.accountPoolEnabledIds : []).map((x) => String(x).toLowerCase()));
  if (!ids.size) return null;
  const roots = [];
  if (dataRoot) roots.push(path.join(dataRoot, "数据", "分类实例-Hark"), path.join(dataRoot, "分类实例-Hark"));
  const members = [];
  for (const root of roots) {
    let dirs = [];
    try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { continue; }
    for (const d of dirs) {
      const full = path.resolve(root, d).replace(/\\+$/, "");
      const id = crypto.createHash("sha256").update(full.toUpperCase(), "utf8").digest("hex");
      if (!ids.has(id)) continue;
      const b = safeReadJson(path.join(full, "instance-balance.json"));
      const meter = (x) => {
        if (!x || typeof x !== "object") return null;
        const lim = toFiniteNum(x.Limit ?? x.limit), used = toFiniteNum(x.Used ?? x.used);
        const rem = toFiniteNum(x.Remaining ?? x.remaining) ?? (lim > 0 && used !== null ? lim - used : null);
        const pct = toFiniteNum(x.Percent ?? x.percent);
        if (rem === null && pct === null) return null;
        const resetAt = arenaParseResetMs(x.ResetsAt ?? x.resetsAt);
        if (resetAt && resetAt <= Date.now()) return null;
        return rem !== null ? { remain: Math.max(0, rem), limit: lim, resetAt } : { remain: Math.max(0, Math.min(100, pct)), limit: 100, unit: "%", resetAt };
      };
      // hark-quota-adapt-20261215: 日 / 月额度剩 0 = 额度用完（之前一律算可用），重置时间取用完那档里最晚的
      const dm = meter(b?.HarkDaily ?? b?.harkDaily), mm = meter(b?.HarkMonth ?? b?.harkMonth);
      const exD = dm?.remain === 0, exM = mm?.remain === 0;
      members.push({ id, name: d, daily: dm, month: mm, quotaAt: servingTsMs(b?.CheckedUtc ?? b?.checkedUtc ?? b?.CheckedAt ?? b?.checkedAt), usable: !exD && !exM, exhausted: exD || exM, exUntil: Math.max(exD ? dm.resetAt || 0 : 0, exM ? mm.resetAt || 0 : 0), status: "" });
    }
    if (members.length) break;
  }
  if (!members.length) return null;
  return { kind: "hark", label: "Hark", members };
}
function harkRows(m) {
  const rows = [];
  if (m.daily) rows.push(arenaAmountRow("每日", m.daily.remain, m.daily.limit, m.daily.unit || "tok", m.daily.resetAt));
  if (m.month) rows.push(arenaAmountRow("每月", m.month.remain, m.month.limit, m.month.unit || "tok", m.month.resetAt));
  return rows;
}

// Qoder：quota_cache.json 每号 user / addon 两档（used / total / remaining）；账号 API 开关 qd
function readQoderAccountSet(tpDir) {
  const raw = safeReadJson(path.join(tpDir, "qoder", "quota_cache.json")) || safeReadJson(path.join(tpDir, "qoder", "quota-cache.json"));
  const apiOn = arenaApiSwitchReader(tpDir);
  // allde-catalog-region-20261215: 账号区域读 qoder\accounts\<id>.json 的 region（与 QoderStore.NormalizeRegion 一致：cn 以外都算 global）
  const accounts = new Map();
  try {
    const adir = path.join(tpDir, "qoder", "accounts");
    for (const f of fs.readdirSync(adir)) {
      if (!/\.json$/i.test(f)) continue;
      const a = safeReadJson(path.join(adir, f));
      if (!a || typeof a !== "object" || a.enabled === false || a.needs_reauth) continue;
      const rg = String(a.region || "").trim().toLowerCase() === "cn" ? "cn" : "global";
      const id = String(a.id || f.replace(/\.json$/i, ""));
      const file = id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
      if (!file || !fs.existsSync(path.join(tpDir, "qoder", "secrets", file + ".token"))) continue;
      accounts.set(id, { region: rg, name: arenaTraceMask(a.email || a.name || id) });
    }
  } catch {}
  const members = [];
  for (const [id, account] of accounts) {
    const v = raw?.[id] || {};
    const meter = (x) => {
      const total = toFiniteNum(x?.total), used = toFiniteNum(x?.used);
      const remain = toFiniteNum(x?.remaining) ?? (total !== null && used !== null ? total - used : null);
      return remain === null ? null : { remain: Math.max(0, remain), limit: Math.max(0, total || 0) };
    };
    const user = meter(v.user) || meter({ remaining: v.remain, total: v.size ?? v.total });
    const addon = meter(v.addon);
    const on = !apiOn || apiOn("qd", id);
    const empty = (user ? user.remain : 0) + (addon ? addon.remain : 0) <= 0 && !!(user || addon);
    members.push({ id, ...account, updatedAt: servingTsMs(v.updated_at ?? v.updatedAt), user, addon, usable: on && (!empty || !!v.error), exhausted: empty && on && !v.error, exUntil: 0, status: [!on ? "API 关" : "", v.error ? "查询失败" : ""].filter(Boolean).join(" · ") });
  }
  return members.length ? { kind: "qoder", label: "Qoder", members } : null;
}
function qoderRows(m) {
  const rows = [];
  if (m.user) rows.push(arenaAmountRow("额度", m.user.remain, m.user.limit, "", 0));
  if (m.addon && (m.addon.limit > 0 || m.addon.remain > 0)) rows.push(arenaAmountRow("加量包", m.addon.remain, m.addon.limit, "", 0));
  return rows;
}

// 豆包：没有数值额度，只有功能级「额度用完到 X 恢复」（QuotaUntil）与限流（LimitedUntil）；没有生效的限制就没有可显示的额度
const DOUBAO_FEATURE_LABEL = (k) => /expert/i.test(k) ? "专家模式" : /image|pic/i.test(k) ? "生图" : /video/i.test(k) ? "视频" : /search/i.test(k) ? "搜索" : k;
function readDoubaoAccountSet(tpDir) {
  const j = safeReadJson(path.join(tpDir, "doubao", "accounts.json"));
  const arr = Array.isArray(j) ? j : Array.isArray(j?.accounts) ? j.accounts : [];
  if (!arr.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const now = Date.now();
  const members = arr.filter((a) => a && typeof a === "object").map((a, i) => {
    const id = String(a.Id ?? a.id ?? "");
    const st = String(a.Status ?? a.status ?? "ok").toLowerCase();
    const enabled = !(a.Enabled === false || a.enabled === false);
    const on = !apiOn || apiOn("db", id);
    const lim = arenaParseResetMs(a.LimitedUntil);
    const limits = [];
    for (const [k, v] of Object.entries(a.QuotaUntil && typeof a.QuotaUntil === "object" ? a.QuotaUntil : {})) { const t = arenaParseResetMs(v); if (t > now) limits.push({ label: DOUBAO_FEATURE_LABEL(k), until: t }); }
    const limited = st === "captcha" || (st === "limited" && (!lim || lim > now));
    return {
      id, name: arenaTraceMask(a.Name || a.name || `豆包账号 ${i + 1}`), limits, limitedUntil: limited && lim > now ? lim : 0,
      usable: enabled && on && st !== "expired" && !limited,
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", st === "expired" ? "登录失效" : "", st === "captcha" ? "待验证" : "", limited && lim > now ? `${quotaFmtTime(lim)} 恢复` : ""].filter(Boolean).join(" · ")
    };
  });
  return { kind: "doubao", label: "豆包", members };
}
function doubaoRows(m) {
  return m.limits.map((l) => quotaExhaustedRow(l.label, l.until, true)); // hark-quota-adapt-20261215
}

// Gemini 网页端：账号列表以反重力活动号池为准（GeminiWebRuntime 共用反重力号池，不再读废弃的 gemini-web2api/accounts.json），
// 额度仅读取真实 Gemini 网页端缓存（gemini-web2api/quota-cache.json v2+，5 小时 / 每日 / 每周窗口），绝不混用反重力 CLI（agy usage）额度。
function readGeminiAccountSet(tpDir) {
  const dir = path.join(tpDir, "gemini-web2api");
  const qc = safeReadJson(path.join(dir, "quota-cache.json"));
  // v1 缓存曾把 GraphQL 0..1 小数误按 0..100 写入（40% 已用写成 99.6% 剩余），仅采信 version >= 2
  const qMap = qc && Number(qc.version) >= 2 && qc.accounts && typeof qc.accounts === "object" ? qc.accounts : {};
  const now = Date.now();
  const readWin = (w) => {
    if (!w || typeof w !== "object") return null;
    const rem0 = toFiniteNum(w.remainingPct);
    const used0 = toFiniteNum(w.usedPct);
    if (rem0 === null && used0 === null) return null;
    const remain = Math.max(0, Math.min(100, rem0 !== null ? rem0 : 100 - used0));
    const used = Math.max(0, Math.min(100, used0 !== null ? used0 : 100 - remain));
    const resetAt = servingTsMs(w.resetAtUtc ?? w.resetAt);
    if (resetAt > 0 && resetAt <= now) return null;
    return { remain, used, limit: 100, resetAt };
  };
  const qById = new Map(), qByEmail = new Map(), qByMasked = new Map();
  for (const [k, v] of Object.entries(qMap)) {
    if (!v || typeof v !== "object") continue;
    const email = String(v.email || k || "").trim();
    const accId = String(v.accountId || "").trim().toLowerCase();
    if (accId) qById.set(accId, v);
    if (email) {
      qByEmail.set(email.toLowerCase(), v);
      const masked = arenaTraceMask(email).toLowerCase();
      if (masked && !qByMasked.has(masked)) qByMasked.set(masked, v);
    }
  }
  const buildMember = ({ id, rawDisplay, masked, disabled, apiOff, quota }) => {
    const q = quota || null;
    const fiveHour = readWin(q?.fiveHour);
    const daily = readWin(q?.daily);
    const weekly = readWin(q?.weekly);
    const quotaAt = servingTsMs(q?.updatedAtUtc ?? q?.updatedAt);
    const ex5 = fiveHour && fiveHour.remain <= 0;
    const exD = daily && daily.remain <= 0;
    const exW = weekly && weekly.remain <= 0;
    const exhausted = !!(ex5 || exD || exW);
    const exUntil = Math.max(ex5 ? (fiveHour.resetAt || 0) : 0, exD ? (daily.resetAt || 0) : 0, exW ? (weekly.resetAt || 0) : 0);
    return {
      id, [quotaMember]: memberDigest("gemini", id),
      name: masked, rawName: masked, rawDisplay,
      disabled, apiOn: !apiOff,
      fiveHour, daily, weekly, quotaAt, updatedAt: quotaAt,
      quotaError: String(q?.error || "").trim(),
      usable: !disabled && !apiOff && !exhausted,
      exhausted: !disabled && !apiOff && exhausted,
      exUntil,
      status: [disabled ? "已停用" : "", !disabled && apiOff ? "API 关" : ""].filter(Boolean).join(" · ")
    };
  };
  const agSet = readAgAccountSet(tpDir);
  const members = [];
  if (agSet && Array.isArray(agSet.members) && agSet.members.length) {
    for (const m of agSet.members) {
      const idLow = String(m.id || "").trim().toLowerCase();
      const nameLow = String(m.name || "").trim().toLowerCase();
      const q = qById.get(idLow) || qByEmail.get(nameLow) || qByMasked.get(nameLow) || null;
      const disabled = !!(m.disabled || m.blocked);
      const apiOff = m.apiOn === false || m.agy === false;
      members.push(buildMember({ id: m.id, rawDisplay: String(q?.email || m.name || m.id), masked: m.name, disabled, apiOff, quota: q }));
    }
  } else {
    for (const [k, v] of Object.entries(qMap)) {
      if (!v || typeof v !== "object") continue;
      const email = String(v.email || k || "").trim();
      if (!email) continue;
      const id = String(v.accountId || email);
      members.push(buildMember({ id, rawDisplay: email, masked: arenaTraceMask(email), disabled: false, apiOff: false, quota: v }));
    }
  }
  return members.length ? { kind: "gemini", label: "Gemini", members } : null;
}
function geminiRows(m) {
  const rows = [];
  const now = Date.now();
  if (m.fiveHour && (!m.fiveHour.resetAt || m.fiveHour.resetAt > now)) {
    const r = quotaClamp01(m.fiveHour.remain / 100);
    rows.push({ label: "5 小时", windowMin: 300, remain: m.fiveHour.remain, total: 100, unit: "%", resetAt: m.fiveHour.resetAt, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.fiveHour.resetAt > now ? `${quotaFmtTime(m.fiveHour.resetAt)} 重置` : "" });
  }
  if (m.daily && (!m.daily.resetAt || m.daily.resetAt > now)) {
    const r = quotaClamp01(m.daily.remain / 100);
    rows.push({ label: "每日", windowMin: 1440, remain: m.daily.remain, total: 100, unit: "%", resetAt: m.daily.resetAt, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.daily.resetAt > now ? `${quotaFmtTime(m.daily.resetAt)} 重置` : "" });
  }
  if (m.weekly && (!m.weekly.resetAt || m.weekly.resetAt > now)) {
    const r = quotaClamp01(m.weekly.remain / 100);
    rows.push({ label: "每周", windowMin: 10080, remain: m.weekly.remain, total: 100, unit: "%", resetAt: m.weekly.resetAt, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.weekly.resetAt > now ? `${quotaFmtTime(m.weekly.resetAt)} 重置` : "" });
  }
  return rows;
}

// hark-chat-quota-20261215: Agent2Api（插件：agent2api/<提供商>/<模型>）。模型助手没有落盘的额度数字：
//   usage.query 只在插件进程里实时调用（账号管理「查额度」，结果不落盘）；落盘的只有 A2aStore 的 cooldown.json
//   （账号 id → { 模型或 *: 到期毫秒, "rate:<键>": 同值 = 短时限流, "unknown:<键>": 同值 = 额度用完但重置时间未知 }）。
//   所以这里只显示真实的限制状态（额度用完 · 重置时间 / 限流 · 剩 N）；没有限制时隐藏，不显示账号数。
const A2A_PACKS = [["agent2api-web-providers", "agent2api-web"], ["agent2api-providers", "agent2api"]];
function readAgent2ApiAccountSet(tpDir) {
  const members = [];
  for (const [dir, spec] of A2A_PACKS) {
    const base = path.join(tpDir, "plugins", "agent2api-data", dir);
    if (!fs.existsSync(base)) continue;
    const cd = safeReadJson(path.join(base, "cooldown.json")) || {};
    const acc = arenaDpapiRead(spec, tpDir).data;
    const list = acc && Array.isArray(acc.accounts) ? acc.accounts : null;
    if (list) for (const a of list) members.push({ id: String(a.id || ""), prov: String(a.prov || "").toLowerCase(), enabled: a.en !== false, name: String(a.name || a.id || ""), cd: cd[a.id] || null, pack: dir });
    else for (const [id, v] of Object.entries(cd)) members.push({ id, prov: "", enabled: true, name: id, cd: v, pack: dir, provUnknown: true });
  }
  return members.length ? { members } : null;
}
function a2aParseModel(model) {
  const m = /(?:^|[：:\/])agent2api\/([^\/]+)\/(.+)$/i.exec(String(model || "").trim());
  return m ? { prov: m[1].toLowerCase(), model: m[2].trim() } : { prov: "", model: "" };
}
function a2aLimitState(cd, model) {
  if (!cd || typeof cd !== "object") return null;
  const now = Date.now();
  const star = Number(cd["*"]) || 0, mm = model ? Number(cd[model]) || 0 : 0;
  const t = Math.max(star, mm);
  if (!(t > now)) return null;
  const key = mm >= star && model ? model : "*";
  if (Number(cd["rate:" + key]) === t) return { kind: "rate", until: t };
  return { kind: "quota", until: t, known: Number(cd["unknown:" + key]) !== t };
}
function agent2apiServingView(set, ctx) {
  const pm = a2aParseModel(ctx.model);
  const members = set.members.filter((m) => m.enabled && (m.provUnknown || !pm.prov || m.prov === pm.prov));
  if (!members.length) return null;
  const items = members.map((m) => ({ m, st: a2aLimitState(m.cd, pm.model) }));
  const lim = items.filter((x) => x.st);
  if (!lim.length) return null; // 没有限制状态：模型助手没有可显示的额度数字，隐藏
  const name = `Agent2Api${pm.prov ? " · " + pm.prov : ""}`;
  const rows = lim.slice(0, 8).map((x) => x.st.kind === "rate"
    ? { label: x.m.name, value: quotaRateText(x.st.until), ratio: null, tone: "warn", sub: "" }
    : quotaExhaustedRow(x.m.name, x.st.until, x.st.known));
  const provKnown = !items.some((x) => x.m.provUnknown);
  if (provKnown && lim.length < items.length) return { kind: "limit", ratio: null, tone: "warn", label: "部分受限", title: name, rows };
  const rate = lim.filter((x) => x.st.kind === "rate").sort((a, b) => a.st.until - b.st.until)[0];
  if (rate) return { kind: "limit", ratio: null, tone: "warn", label: quotaRateText(rate.st.until), title: name, rows };
  const known = lim.filter((x) => x.st.known).sort((a, b) => a.st.until - b.st.until)[0];
  return { kind: "limit", ratio: 0, tone: "err", label: "额度用完", title: `${name} · ${known ? quotaExhaustedText(known.st.until, true) : "额度用完 · 重置时间未知"}`, rows };
}
// 无计量的 Dia 账号也有零占位字段，只接受明确上限。不要传递原始账号对象。
function readDiaAccountSet(tpDir) {
  const data = safeReadJson(path.join(tpDir, "dia", "DiaConsole", "accounts.json"));
  const cache = safeReadJson(path.join(tpDir, "dia", "list-cache.json"));
  const rawList = Array.isArray(data?.accounts) && data.accounts.length
    ? data.accounts
    : Array.isArray(cache?.cloud?.items) && cache.cloud.items.length
      ? cache.cloud.items
      : Array.isArray(cache?.local?.accounts) ? cache.local.accounts : null;
  if (!rawList || !rawList.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const members = [];
  for (let i = 0; i < rawList.length; i++) {
    const a = rawList[i];
    if (!a || a.enabled === false) continue;
    const rawId = String(a.id || a.email || a.name || a.accountName || `dia-${i + 1}`).trim();
    const on = !apiOn || !a.name || apiOn("di", a.name) || apiOn("di", rawId);
    const q = a.quota || a;
    const limit = toFiniteNum(q?.limitUnits ?? q?.limit);
    const remain = toFiniteNum(q?.remainingUnits ?? q?.remaining);
    const unit = q?.isCurrencyMinor ? `${String(q.currency || "").slice(0, 6)} 最小单位` : String(q?.unit || "单位");
    const balance = limit > 0 && remain !== null && remain >= 0 ? { limit, remain, resetAt: servingTsMs(q.periodEndsAt ?? q.resetAt), unit } : null;
    const label = arenaTraceMask(a.email || a.label || a.name || `Dia #${members.length + 1}`);
    const coolUntil = servingTsMs(a.cooldownUntil);
    const blocked = q?.decision === "block" || coolUntil > Date.now();
    members.push({
      id: rawId, [quotaMember]: memberDigest("dia", rawId),
      name: label, rawName: label, apiOn: on,
      balance, quotaAt: servingTsMs(a.lastCheckedAt ?? a.updatedAt),
      blocked, usable: on && !blocked,
      status: [!on ? "API 关" : "", coolUntil > Date.now() ? quotaRateText(coolUntil) : blocked ? "额度受限" : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "dia", label: "Dia", members } : null;
}

function readCursorAccountSet(tpDir) {
  const j = safeReadJson(path.join(tpDir, "cursor", "accounts.json"));
  const arr = Array.isArray(j?.accounts) ? j.accounts : Array.isArray(j) ? j : [];
  if (!arr.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const now = Date.now();
  const members = [];
  for (let i = 0; i < arr.length; i++) {
    const a = arr[i];
    if (!a || typeof a !== "object" || !a.id) continue;
    const id = String(a.id);
    const enabled = a.enabled !== false;
    const invalid = !!a.invalid;
    const on = !apiOn || apiOn("cr", id);
    const limitUntil = servingTsMs(a.limit_until);
    const cooling = limitUntil > now;
    const cycleEnd = servingTsMs(a.cycle_end);
    const quotaAt = servingTsMs(a.quota_at) || servingTsMs(a.usage_at);
    const rawPct10 = toFiniteNum(a.plan_pct10);
    const planPct = quotaAt > 0 && rawPct10 !== null && rawPct10 >= 0 && (!cycleEnd || cycleEnd > now) ? Math.max(0, Math.min(100, rawPct10 / 10)) : null;
    const rawUsed = toFiniteNum(a.plan_used), rawLim = toFiniteNum(a.plan_limit);
    const planUsd = quotaAt > 0 && rawLim > 0 && rawUsed !== null && rawUsed >= 0 && (!cycleEnd || cycleEnd > now)
      ? { remain: Math.max(0, Math.round((rawLim - rawUsed)) / 100), limit: Math.round(rawLim) / 100, resetAt: cycleEnd }
      : null;
    const autoPct = quotaAt > 0 && toFiniteNum(a.auto_pct10) !== null && Number(a.auto_pct10) >= 0 ? Math.round(Number(a.auto_pct10)) / 10 : null;
    const apiPct = quotaAt > 0 && toFiniteNum(a.api_pct10) !== null && Number(a.api_pct10) >= 0 ? Math.round(Number(a.api_pct10)) / 10 : null;
    const pctEmpty = planPct !== null && planPct >= 99.95;
    const usdEmpty = !!planUsd && planUsd.remain <= 0;
    const reason = String(a.limit_reason || a.last_error || "");
    const cdQuota = cooling && /额度|exhaust|quota|plan|limit/i.test(reason);
    const ex = pctEmpty || usdEmpty || cdQuota;
    const rawDisplay = String(a.label || a.email || (a.sub ? `Cursor-${String(a.sub).slice(-6)}` : id));
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("cursor", id),
      name: masked, rawName: masked, rawDisplay,
      plan: String(a.membership || "").trim(),
      disabled: !enabled, invalid, apiOn: on,
      planUsd, planPct, autoPct, apiPct, cycleEnd,
      usageText: String(a.usage_text || "").trim(),
      quotaAt, updatedAt: quotaAt,
      lastUsedAt: servingTsMs(a.last_used),
      calls: Number(a.calls) || 0, success: Number(a.success) || 0,
      limitedUntil: cooling ? limitUntil : 0,
      usable: enabled && !invalid && on && !cooling && !pctEmpty && !usdEmpty,
      exhausted: enabled && !invalid && on && ex,
      exUntil: Math.max(cdQuota ? limitUntil : 0, (pctEmpty || usdEmpty) ? cycleEnd : 0),
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", invalid ? "登录失效" : "", cooling && !cdQuota ? quotaRateText(limitUntil) : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "cursor", label: "Cursor", members } : null;
}
function cursorRows(m) {
  const rows = [];
  if (m.planUsd) rows.push(arenaAmountRow("套餐额度", m.planUsd.remain, m.planUsd.limit, "USD", m.planUsd.resetAt));
  else if (m.planPct !== null) {
    const rem = Math.max(0, 100 - m.planPct);
    rows.push({ label: "本账期", remain: rem, total: 100, unit: "%", resetAt: m.cycleEnd, value: `剩余 ${quotaPct(rem / 100)}`, ratio: rem / 100, tone: quotaToneByRatio(rem / 100), sub: m.cycleEnd > Date.now() ? `${quotaFmtTime(m.cycleEnd)} 重置` : "" });
  }
  if (m.autoPct !== null) rows.push({ label: "Auto 用量", value: `已用 ${m.autoPct}%`, ratio: quotaClamp01(1 - m.autoPct / 100), tone: quotaToneByRatio(quotaClamp01(1 - m.autoPct / 100)) });
  if (m.apiPct !== null) rows.push({ label: "API 用量", value: `已用 ${m.apiPct}%`, ratio: quotaClamp01(1 - m.apiPct / 100), tone: quotaToneByRatio(quotaClamp01(1 - m.apiPct / 100)) });
  return rows;
}

function readDevinAccountSet(tpDir) {
  const j = safeReadJson(path.join(tpDir, "devin", "accounts.json"));
  const arr = Array.isArray(j?.accounts) ? j.accounts : Array.isArray(j) ? j : [];
  if (!arr.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const now = Date.now();
  const members = [];
  for (let i = 0; i < arr.length; i++) {
    const a = arr[i];
    if (!a || typeof a !== "object" || !a.id) continue;
    const id = String(a.id);
    const enabled = a.enabled !== false;
    const blocked = !!String(a.blocked_reason || "").trim();
    const on = !apiOn || apiOn("dv", id);
    const dRem = toFiniteNum(a.daily_remaining), wRem = toFiniteNum(a.weekly_remaining);
    const dReset = servingTsMs(a.daily_reset), wReset = servingTsMs(a.weekly_reset);
    const daily = dRem !== null && dRem >= 0 && (!dReset || dReset > now) ? { remain: Math.max(0, Math.min(100, dRem)), limit: 100, resetAt: dReset } : null;
    const weekly = wRem !== null && wRem >= 0 && (!wReset || wReset > now) ? { remain: Math.max(0, Math.min(100, wRem)), limit: 100, resetAt: wReset } : null;
    const exUntil0 = servingTsMs(a.exhausted_until);
    const exD = daily?.remain === 0, exW = weekly?.remain === 0;
    const ex = (exUntil0 > now) || exD || exW;
    const quotaAt = servingTsMs(a.quota_at);
    const rawDisplay = String(a.label || a.email || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("devin", id),
      name: masked, rawName: masked, rawDisplay,
      plan: String(a.plan || "").trim(),
      disabled: !enabled, blocked, apiOn: on,
      daily, weekly, quotaUnsupported: a.quota_unsupported === true,
      quotaAt, updatedAt: quotaAt,
      lastUsedAt: servingTsMs(a.last_used),
      calls: Number(a.calls) || 0, success: Number(a.success) || 0,
      usable: enabled && !blocked && on && !ex,
      exhausted: enabled && !blocked && on && ex,
      exUntil: Math.max(exUntil0 > now ? exUntil0 : 0, exD ? dReset : 0, exW ? wReset : 0),
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", blocked ? "账号受限" : "", a.quota_error ? "查询失败" : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "devin", label: "Devin", members } : null;
}
function devinRows(m) {
  const rows = [];
  if (m.daily) rows.push({ label: "每日", windowMin: 1440, remain: m.daily.remain, total: 100, unit: "%", resetAt: m.daily.resetAt, value: `剩余 ${agPctText(m.daily.remain / 100)}`, ratio: m.daily.remain / 100, tone: quotaToneByRatio(m.daily.remain / 100), sub: m.daily.resetAt > Date.now() ? `${quotaFmtTime(m.daily.resetAt)} 重置` : "" });
  if (m.weekly) rows.push({ label: "每周", windowMin: 10080, remain: m.weekly.remain, total: 100, unit: "%", resetAt: m.weekly.resetAt, value: `剩余 ${agPctText(m.weekly.remain / 100)}`, ratio: m.weekly.remain / 100, tone: quotaToneByRatio(m.weekly.remain / 100), sub: m.weekly.resetAt > Date.now() ? `${quotaFmtTime(m.weekly.resetAt)} 重置` : "" });
  return rows;
}

function readOfficialAccountSet(tpDir, dataRoot) {
  const cfg = safeReadJson(path.join(tpDir, "official", "config.json"));
  const ids = new Set((Array.isArray(cfg?.accountPoolEnabledIds) ? cfg.accountPoolEnabledIds : []).map((x) => String(x).toLowerCase()));
  if (!ids.size || !dataRoot) return null;
  const candidateParents = [path.join(dataRoot, "数据"), dataRoot];
  const instDirs = [];
  for (const parent of candidateParents) {
    let entries = [];
    try { entries = fs.readdirSync(parent, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      if (ent.name === "实例" || ent.name.startsWith("分类实例")) {
        const subRoot = path.join(parent, ent.name);
        try {
          for (const sub of fs.readdirSync(subRoot, { withFileTypes: true })) {
            if (sub.isDirectory()) instDirs.push({ name: sub.name, full: path.resolve(subRoot, sub.name).replace(/\\+$/, "") });
          }
        } catch {}
      }
    }
    if (instDirs.length) break;
  }
  const members = [];
  for (const d of instDirs) {
    const id = crypto.createHash("sha256").update(d.full.toUpperCase(), "utf8").digest("hex");
    if (!ids.has(id)) continue;
    const b = safeReadJson(path.join(d.full, "instance-balance.json"));
    const unit = String(b?.unit || "").toLowerCase();
    const pulsePct = (unit === "pulse" || unit === "percent") ? toFiniteNum(b?.pulsePercent ?? b?.creditsRemaining) : null;
    const pulseReset = pulsePct !== null ? arenaParseResetMs(b?.refreshedAt) : 0;
    const pulse = pulsePct !== null && pulsePct >= 0 && pulsePct <= 100 && (!pulseReset || pulseReset > Date.now())
      ? { remain: pulsePct, limit: 100, resetAt: pulseReset }
      : null;
    const usdRem = toFiniteNum(b?.accountUsdRemaining), usdLim = toFiniteNum(b?.accountUsdAllowance);
    const usd = usdRem !== null && usdRem >= 0 ? { remain: usdRem, limit: usdLim > 0 ? usdLim : 0, resetAt: 0 } : null;
    const quotaAt = servingTsMs(b?.checkedAt ?? b?.accountUsdAt);
    const ex = pulse?.remain === 0 || (usd && usd.limit > 0 && usd.remain <= 0);
    members.push({
      id, [quotaMember]: memberDigest("official", id),
      name: d.name, rawName: d.name,
      pulse, usd, quotaAt, updatedAt: quotaAt,
      usable: !ex, exhausted: !!ex, exUntil: pulse?.remain === 0 ? pulseReset : 0,
      status: !pulse && !usd ? "未提供额度" : ""
    });
  }
  return members.length ? { kind: "official", label: "官方", members } : null;
}
function officialRows(m) {
  const rows = [];
  if (m.pulse) rows.push({ label: "每日额度", windowMin: 1440, remain: m.pulse.remain, total: 100, unit: "%", resetAt: m.pulse.resetAt, value: `剩余 ${agPctText(m.pulse.remain / 100)}`, ratio: m.pulse.remain / 100, tone: quotaToneByRatio(m.pulse.remain / 100), sub: m.pulse.resetAt > Date.now() ? `${quotaFmtTime(m.pulse.resetAt)} 重置` : "" });
  if (m.usd) rows.push(arenaAmountRow("账户余额", m.usd.remain, m.usd.limit, "USD", 0));
  return rows;
}

function readDirJsonFiles(dir) {
  const out = [];
  let names;
  try { names = fs.readdirSync(dir); } catch { return out; }
  for (const name of names.sort()) {
    if (!name.toLowerCase().endsWith(".json")) continue;
    const doc = safeReadJson(path.join(dir, name));
    if (doc && typeof doc === "object") out.push({ name: name.slice(0, -5), doc });
  }
  return out;
}

function readAugmentAccountSet(tpDir) {
  const files = readDirJsonFiles(path.join(tpDir, "augment", "accounts"));
  if (!files.length) return null;
  const qArr = safeReadJson(path.join(tpDir, "augment", "quota_cache.json"));
  const qMap = new Map();
  for (const q of Array.isArray(qArr) ? qArr : []) {
    if (q && q.AccountId) qMap.set(String(q.AccountId).toLowerCase(), q);
  }
  const apiOn = arenaApiSwitchReader(tpDir);
  const members = [];
  for (const { name: fname, doc: a } of files) {
    const id = String(a.id || fname).trim();
    if (!id) continue;
    const enabled = a.enabled !== false;
    const invalid = !!(a.loginLost || a.suspended);
    const on = !apiOn || apiOn("au", id);
    const q = qMap.get(id.toLowerCase()) || null;
    const rem = toFiniteNum(q?.Remaining);
    const tot = toFiniteNum(q?.Total);
    const resetAt = servingTsMs(q?.CycleEnd);
    const quotaAt = servingTsMs(q?.UpdatedAt);
    const credits = rem !== null && rem >= 0 ? { remain: Math.max(0, rem), limit: tot > 0 ? tot : 0, resetAt } : null;
    const ex = !!(credits && credits.remain <= 0 && !q?.Error);
    const rawDisplay = String(a.email || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("augment", id),
      name: masked, rawName: masked, rawDisplay, plan: String(a.tier || "").trim(),
      disabled: !enabled, invalid, apiOn: on, credits, quotaAt, updatedAt: quotaAt,
      usable: enabled && !invalid && on && !ex, exhausted: enabled && !invalid && on && ex, exUntil: ex ? resetAt : 0,
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", a.suspended ? "账号停用" : a.loginLost ? "登录失效" : "", q?.Error ? "查询失败" : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "augment", label: "Augment", members } : null;
}
function augmentRows(m) {
  return m.credits ? [arenaAmountRow("可用额度", m.credits.remain, m.credits.limit, "额度", m.credits.resetAt)] : [];
}

function readSerpentAiAccountSet(tpDir) {
  const files = readDirJsonFiles(path.join(tpDir, "serpentai", "accounts"));
  if (!files.length) return null;
  const qDoc = safeReadJson(path.join(tpDir, "serpentai", "quota_cache.json")) || {};
  const qMap = new Map();
  for (const [k, v] of Object.entries(qDoc)) if (v && typeof v === "object") qMap.set(k.toLowerCase(), v);
  const apiOn = arenaApiSwitchReader(tpDir);
  const now = Date.now();
  const members = [];
  for (const { name: fname, doc: a } of files) {
    const id = String(a.id || fname).trim();
    if (!id) continue;
    const enabled = a.enabled !== false;
    const invalid = !!a.loginLost;
    const on = !apiOn || apiOn("sa", id);
    const q = qMap.get(id.toLowerCase()) || null;
    const sPct = toFiniteNum(q?.sessionPercentLeft);
    const wPct = toFiniteNum(q?.weekPercentLeft);
    const sReset = servingTsMs(q?.sessionResetAt);
    const wReset = servingTsMs(q?.weekResetAt);
    const gLeft = toFiniteNum(q?.guestAnswersLeft);
    const gLim = toFiniteNum(q?.guestAnswersLimit);
    const session = sPct !== null && sPct >= 0 && (!sReset || sReset > now) ? { remain: Math.max(0, Math.min(100, sPct)), limit: 100, resetAt: sReset } : null;
    const week = wPct !== null && wPct >= 0 && (!wReset || wReset > now) ? { remain: Math.max(0, Math.min(100, wPct)), limit: 100, resetAt: wReset } : null;
    const guest = gLim > 0 && gLeft !== null && gLeft >= 0 ? { remain: gLeft, limit: gLim, resetAt: 0 } : null;
    const creditsTotal = toFiniteNum(q?.creditsTotal);
    const ex = (guest && guest.remain <= 0) || session?.remain === 0 || week?.remain === 0;
    const quotaAt = servingTsMs(q?.updatedAt);
    const rawDisplay = String(a.nickname || a.email || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("serpentai", id),
      name: masked, rawName: masked, rawDisplay, plan: String(q?.plan || a.plan || "").trim(),
      disabled: !enabled, invalid, apiOn: on, session, week, guest, creditsTotal: creditsTotal > 0 ? creditsTotal : 0,
      quotaAt, updatedAt: quotaAt,
      usable: enabled && !invalid && on && !ex, exhausted: enabled && !invalid && on && ex,
      exUntil: Math.max(session?.remain === 0 ? sReset : 0, week?.remain === 0 ? wReset : 0),
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", invalid ? "登录失效" : "", q?.error ? "查询失败" : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "serpentai", label: "SerpentAI", members } : null;
}
function serpentAiRows(m) {
  const rows = [];
  const now = Date.now();
  if (m.guest) rows.push(arenaAmountRow("试用次数", m.guest.remain, m.guest.limit, "次", 0));
  if (m.session) rows.push({ label: "会话窗口", remain: m.session.remain, total: 100, unit: "%", resetAt: m.session.resetAt, value: `剩余 ${agPctText(m.session.remain / 100)}`, ratio: m.session.remain / 100, tone: quotaToneByRatio(m.session.remain / 100), sub: m.session.resetAt > now ? `${quotaFmtTime(m.session.resetAt)} 重置` : "" });
  if (m.week) rows.push({ label: "每周窗口", windowMin: 10080, remain: m.week.remain, total: 100, unit: "%", resetAt: m.week.resetAt, value: `剩余 ${agPctText(m.week.remain / 100)}`, ratio: m.week.remain / 100, tone: quotaToneByRatio(m.week.remain / 100), sub: m.week.resetAt > now ? `${quotaFmtTime(m.week.resetAt)} 重置` : "" });
  if (!rows.length && m.creditsTotal > 0) rows.push(arenaAmountRow("积分", m.creditsTotal, 0, "积分", 0));
  return rows;
}

function readAbacusAccountSet(tpDir) {
  const files = readDirJsonFiles(path.join(tpDir, "abacus", "accounts"));
  if (!files.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const now = Date.now();
  const members = [];
  for (const { name: fname, doc: a } of files) {
    const id = String(a.id || fname).trim();
    if (!id) continue;
    const enabled = a.enabled !== false;
    const invalid = !!a.invalid;
    const on = !apiOn || apiOn("ab", id);
    const rem = toFiniteNum(a.remainingCredits);
    const tot = toFiniteNum(a.totalCredits);
    const resetAt = servingTsMs(a.nextBillingDate);
    const limitUntil = servingTsMs(a.limitUntil);
    const cooling = limitUntil > now;
    const credits = rem !== null && rem >= 0 ? { remain: Math.max(0, rem), limit: tot > 0 ? tot : 0, resetAt } : null;
    const ex = !!(credits && credits.remain <= 0);
    const quotaAt = servingTsMs(a.quotaUpdatedAt);
    const rawDisplay = String(a.label || a.email || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("abacus", id),
      name: masked, rawName: masked, rawDisplay, plan: String(a.tier || "").trim(),
      disabled: !enabled, invalid, apiOn: on, credits, quotaAt, updatedAt: quotaAt,
      lastUsedAt: servingTsMs(a.lastUsedAt), calls: Number(a.calls) || 0,
      limitedUntil: cooling ? limitUntil : 0,
      usable: enabled && !invalid && on && !cooling && !ex, exhausted: enabled && !invalid && on && ex, exUntil: ex ? resetAt : 0,
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", invalid ? "登录失效" : "", cooling ? quotaRateText(limitUntil) : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "abacus", label: "Abacus", members } : null;
}
function abacusRows(m) {
  return m.credits ? [arenaAmountRow("可用积分", m.credits.remain, m.credits.limit, "积分", m.credits.resetAt)] : [];
}

function readPoeAccountSet(tpDir) {
  const j = safeReadJson(path.join(tpDir, "poe", "accounts.json"));
  const arr = Array.isArray(j?.accounts) ? j.accounts : Array.isArray(j) ? j : [];
  if (!arr.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const members = [];
  for (const a of arr) {
    if (!a || typeof a !== "object" || !a.id) continue;
    const id = String(a.id);
    const enabled = a.enabled !== false;
    const invalid = !!a.invalid;
    const on = !apiOn || apiOn("pe", id);
    const pts = toFiniteNum(a.points);
    const tot = toFiniteNum(a.points_total);
    const resetAt = servingTsMs(a.points_reset);
    const quotaAt = servingTsMs(a.quota_at);
    const points = pts !== null && pts >= 0 ? { remain: pts, limit: tot > 0 ? tot : 0, resetAt } : null;
    const ex = !!(quotaAt > 0 && pts === 0);
    const rawDisplay = String(a.label || a.handle || a.email || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("poe", id),
      name: masked, rawName: masked, rawDisplay, plan: String(a.plan || (a.subscribed ? "订阅" : "")).trim(),
      disabled: !enabled, invalid, apiOn: on, points, quotaAt, updatedAt: quotaAt,
      lastUsedAt: servingTsMs(a.last_used), calls: Number(a.calls) || 0, success: Number(a.success) || 0,
      usable: enabled && !invalid && on && !ex, exhausted: enabled && !invalid && on && ex, exUntil: ex ? resetAt : 0,
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", invalid ? "登录失效" : "", a.quota_error ? "查询失败" : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "poe", label: "Poe", members } : null;
}
function poeRows(m) {
  return m.points ? [arenaAmountRow("消息积分", m.points.remain, m.points.limit, "积分", m.points.resetAt)] : [];
}

function readZedAccountSet(tpDir) {
  const j = safeReadJson(path.join(tpDir, "zed", "accounts.json"));
  const arr = Array.isArray(j?.accounts) ? j.accounts : Array.isArray(j) ? j : [];
  if (!arr.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const now = Date.now();
  const members = [];
  for (const a of arr) {
    if (!a || typeof a !== "object" || !a.id) continue;
    const id = String(a.id);
    const enabled = a.enabled !== false;
    const invalid = !!a.invalid;
    const on = !apiOn || apiOn("zd", id);
    const limitUntil = servingTsMs(a.limit_until);
    const cooling = limitUntil > now;
    const modelAccess = toFiniteNum(a.model_access);
    const noAccess = modelAccess === 0 || !!a.overdue;
    const cdQuota = cooling && String(a.limit_kind || "") === "quota";
    const ex = noAccess || cdQuota;
    const periodEnd = servingTsMs(a.period_end);
    const editUsed = toFiniteNum(a.edit_used);
    const editLimit = toFiniteNum(a.edit_limit);
    const edit = editLimit > 0 && editUsed !== null && editUsed >= 0 ? { remain: Math.max(0, editLimit - editUsed), limit: editLimit, resetAt: periodEnd } : null;
    const quotaAt = servingTsMs(a.quota_at);
    const rawDisplay = String(a.label || a.login || a.name || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("zed", id),
      name: masked, rawName: masked, rawDisplay, plan: String(a.plan || "").trim(),
      disabled: !enabled, invalid, apiOn: on, edit, periodEnd, modelAccess, quotaAt, updatedAt: quotaAt,
      lastUsedAt: servingTsMs(a.last_used), calls: Number(a.calls) || 0, success: Number(a.success) || 0,
      limitedUntil: cooling && !cdQuota ? limitUntil : 0,
      usable: enabled && !invalid && on && !cooling && !noAccess, exhausted: enabled && !invalid && on && ex,
      exUntil: Math.max(cdQuota ? limitUntil : 0, noAccess ? periodEnd : 0),
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", invalid ? "登录失效" : "", a.overdue ? "账单逾期" : modelAccess === 0 ? "套餐不含托管模型" : "", cooling && !cdQuota ? quotaRateText(limitUntil) : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "zed", label: "Zed", members } : null;
}
function zedRows(m) {
  const rows = [];
  if (m.edit) rows.push(arenaAmountRow("编辑预测", m.edit.remain, m.edit.limit, "次", m.edit.resetAt));
  return rows;
}

function readFactoryAccountSet(tpDir) {
  const j = safeReadJson(path.join(tpDir, "factory", "accounts.json"));
  const arr = Array.isArray(j?.accounts) ? j.accounts : Array.isArray(j) ? j : [];
  if (!arr.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const now = Date.now();
  const members = [];
  for (const a of arr) {
    if (!a || typeof a !== "object" || !a.id) continue;
    const id = String(a.id);
    const enabled = a.enabled !== false;
    const invalid = !!String(a.auth_failed || "").trim();
    const on = !apiOn || apiOn("fa", id);
    const limits = (Array.isArray(a.limits) ? a.limits : []).map((l) => ({
      pool: String(l?.pool || ""), window: String(l?.window || ""),
      used: Math.max(0, Math.min(100, Number(l?.used) || 0)),
      resetAt: servingTsMs(l?.reset)
    })).filter((l) => !l.resetAt || l.resetAt > now);
    const coolMap = a.cool && typeof a.cool === "object" ? Object.values(a.cool).map(servingTsMs).filter((t) => t > now) : [];
    const coolUntil = coolMap.length ? Math.max(...coolMap) : 0;
    const exLim = !a.no_token_billing ? limits.filter((l) => l.used >= 100 && l.resetAt > now) : [];
    const ex = coolUntil > now || exLim.length > 0;
    const extraCents = toFiniteNum(a.extra_cents);
    const quotaAt = servingTsMs(a.quota_at);
    const rawDisplay = String(a.label || a.email || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("factory", id),
      name: masked, rawName: masked, rawDisplay, plan: String(a.region || "").trim(),
      disabled: !enabled, invalid, apiOn: on, limits, noTokenBilling: a.no_token_billing === true,
      extraUsd: extraCents !== null && extraCents > 0 ? Math.round(extraCents) / 100 : 0,
      quotaAt, updatedAt: quotaAt, lastUsedAt: servingTsMs(a.last_used), calls: Number(a.calls) || 0, success: Number(a.success) || 0,
      usable: enabled && !invalid && on && !ex, exhausted: enabled && !invalid && on && ex,
      exUntil: Math.max(coolUntil, ...exLim.map((l) => l.resetAt)),
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", invalid ? "登录失效" : "", a.quota_error ? "查询失败" : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "factory", label: "Factory", members } : null;
}
function factoryRows(m) {
  const rows = [];
  const now = Date.now();
  const winLabel = (w) => w === "5h" ? "5 小时" : w === "weekly" ? "每周" : w === "monthly" ? "每月" : w || "窗口";
  const multiPool = new Set((m.limits || []).map((l) => l.pool).filter(Boolean)).size > 1;
  for (const l of m.limits || []) {
    const rem = Math.max(0, 100 - l.used);
    const lbl = multiPool && l.pool ? `${winLabel(l.window)} (${l.pool})` : winLabel(l.window);
    rows.push({ label: lbl, windowMin: l.window === "5h" ? 300 : l.window === "weekly" ? 10080 : undefined, remain: rem, total: 100, unit: "%", resetAt: l.resetAt, value: `剩余 ${agPctText(rem / 100)}`, ratio: rem / 100, tone: quotaToneByRatio(rem / 100), sub: l.resetAt > now ? `${quotaFmtTime(l.resetAt)} 重置` : "" });
  }
  if (m.extraUsd > 0) rows.push(arenaAmountRow("额外余额", m.extraUsd, 0, "USD", 0));
  else if (!rows.length && m.noTokenBilling) rows.push({ label: "计费模式", value: "不限额度窗口", ratio: null });
  return rows;
}

function readMiraAccountSet(tpDir) {
  const j = safeReadJson(path.join(tpDir, "mira", "accounts.json"));
  const arr = Array.isArray(j?.accounts) ? j.accounts : Array.isArray(j) ? j : [];
  if (!arr.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const now = Date.now();
  const members = [];
  for (const a of arr) {
    if (!a || typeof a !== "object" || !a.id) continue;
    const id = String(a.id);
    const enabled = a.enabled !== false;
    const invalid = !!String(a.auth_failed || "").trim() || !!a.suspended;
    const on = !apiOn || apiOn("mi", id);
    const windows = (Array.isArray(a.windows) ? a.windows : []).map((w) => {
      const used = Number(w?.used) || 0, budget = Number(w?.budget) || 0;
      const resetAt = servingTsMs(w?.reset);
      const remPct = budget > 0 ? Math.max(0, Math.min(100, (1 - used / budget) * 100)) : null;
      return { name: String(w?.name || "窗口"), used, budget, remPct, modelScoped: w?.model_scoped === true, resetAt };
    }).filter((w) => w.budget > 0 && (!w.resetAt || w.resetAt > now));
    const coolMap = a.cool && typeof a.cool === "object" ? Object.values(a.cool).map(servingTsMs).filter((t) => t > now) : [];
    const coolUntil = coolMap.length ? Math.max(...coolMap) : 0;
    const exWin = windows.filter((w) => w.used >= w.budget);
    const ex = coolUntil > now || exWin.length > 0;
    const quotaAt = servingTsMs(a.quota_at);
    const rawDisplay = String(a.label || a.email || a.name || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("mira", id),
      name: masked, rawName: masked, rawDisplay, plan: String(a.plan || "").trim(),
      disabled: !enabled, invalid, apiOn: on, windows, quotaAt, updatedAt: quotaAt,
      lastUsedAt: servingTsMs(a.last_used), calls: Number(a.calls) || 0, success: Number(a.success) || 0,
      usable: enabled && !invalid && on && !ex, exhausted: enabled && !invalid && on && ex,
      exUntil: Math.max(coolUntil, ...exWin.map((w) => w.resetAt || 0)),
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", a.suspended ? "已封禁" : invalid ? "登录失效" : "", a.quota_error ? "查询失败" : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "mira", label: "Mira", members } : null;
}
function miraRows(m) {
  const rows = [];
  const now = Date.now();
  for (const w of m.windows || []) {
    if (w.remPct === null) continue;
    const r = quotaClamp01(w.remPct / 100);
    rows.push({ label: w.name, windowMin: w.name === "5h" ? 300 : w.name.startsWith("7d") ? 10080 : undefined, remain: w.remPct, total: 100, unit: "%", resetAt: w.resetAt, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: w.resetAt > now ? `${quotaFmtTime(w.resetAt)} 重置` : "" });
  }
  return rows;
}

function readTraeAccountSet(tpDir) {
  const j = safeReadJson(path.join(tpDir, "trae", "accounts.json"));
  const arr = Array.isArray(j?.accounts) ? j.accounts : Array.isArray(j) ? j : [];
  if (!arr.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const now = Date.now();
  const members = [];
  for (const a of arr) {
    if (!a || typeof a !== "object" || !a.id) continue;
    const id = String(a.id);
    const realm = String(a.realm || "cn").toLowerCase() === "intl" ? "intl" : "cn";
    const enabled = a.enabled !== false;
    const invalid = !!String(a.auth_error || "").trim();
    const on = !apiOn || apiOn("tr", id);
    const coolUntil = servingTsMs(a.cooldown_until);
    const cooling = coolUntil > now;
    const rem = toFiniteNum(a.quota_remain);
    const lim = toFiniteNum(a.quota_limit);
    const exUntil = servingTsMs(a.quota_exhausted_until);
    const quotaAt = servingTsMs(a.quota_at);
    const rawUnit = String(a.quota_unit || "额度").trim();
    const normUnit = /^usd$/i.test(rawUnit) ? "USD" : (rawUnit || "额度");
    const quota = rem !== null && rem >= 0 ? { remain: Math.max(0, rem), limit: lim > 0 ? lim : 0, unit: normUnit, resetAt: exUntil > now ? exUntil : 0 } : null;
    const ex = (exUntil > now) || (rem === 0 && lim > 0);
    const rawDisplay = String(a.name || a.email || a.uid || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("trae", id), region: realm, realm,
      name: masked, rawName: masked, rawDisplay, plan: String(a.plan || "").trim(),
      disabled: !enabled, invalid, apiOn: on, quota, quotaAt, updatedAt: quotaAt,
      lastUsedAt: servingTsMs(a.last_used), calls: Number(a.calls) || 0, success: Number(a.success) || 0,
      limitedUntil: cooling ? coolUntil : 0,
      usable: enabled && !invalid && on && !cooling && !ex, exhausted: enabled && !invalid && on && ex, exUntil: ex ? exUntil : 0,
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", invalid ? "登录失效" : "", cooling ? quotaRateText(coolUntil) : "", a.quota_error ? "查询失败" : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "trae", label: "Trae", members } : null;
}
function traeRows(m) {
  return m.quota ? [arenaAmountRow("可用额度", m.quota.remain, m.quota.limit, m.quota.unit || "额度", m.quota.resetAt)] : [];
}

function readAmpAccountSet(tpDir) {
  const j = safeReadJson(path.join(tpDir, "amp", "accounts.json"));
  const arr = Array.isArray(j?.accounts) ? j.accounts : Array.isArray(j) ? j : [];
  if (!arr.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const now = Date.now();
  const members = [];
  for (const a of arr) {
    if (!a || typeof a !== "object" || !a.id) continue;
    const id = String(a.id);
    const enabled = a.enabled !== false;
    const invalid = !!String(a.auth_error || "").trim();
    const on = !apiOn || apiOn("am", id);
    const coolUntil = servingTsMs(a.cooldown_until);
    const cooling = coolUntil > now;
    const exUntil = servingTsMs(a.quota_exhausted_until);
    const freeRem = toFiniteNum(a.free_remain), freeTot = toFiniteNum(a.free_total), freePct = toFiniteNum(a.free_pct);
    const credits = toFiniteNum(a.credits), ws = toFiniteNum(a.workspace), tierRem = toFiniteNum(a.tier_remain), tierTot = toFiniteNum(a.tier_total);
    const free = freeRem !== null && freeRem >= 0 && freeTot > 0 ? { remain: freeRem, limit: freeTot, resetAt: 0 } : null;
    const hasPaid = (credits !== null && credits >= 0) || (ws !== null && ws >= 0) || (tierRem !== null && tierRem >= 0);
    const paidLeft = hasPaid ? Math.max(0, credits || 0) + Math.max(0, ws || 0) + Math.max(0, tierRem || 0) : -1;
    const ex = exUntil > now;
    const quotaAt = servingTsMs(a.quota_at);
    const rawDisplay = String(a.email || a.name || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("amp", id),
      name: masked, rawName: masked, rawDisplay, plan: String(a.plan || "").trim(),
      disabled: !enabled, invalid, apiOn: on, free, freePct: freePct !== null && freePct >= 0 ? freePct : null,
      paidLeft, tierTotal: tierTot > 0 ? tierTot : 0, quotaText: String(a.quota_text || "").trim(),
      quotaAt, updatedAt: quotaAt, lastUsedAt: servingTsMs(a.last_used), calls: Number(a.calls) || 0, success: Number(a.success) || 0,
      limitedUntil: cooling ? coolUntil : 0,
      usable: enabled && !invalid && on && !cooling && !ex, exhausted: enabled && !invalid && on && ex, exUntil: ex ? exUntil : 0,
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", invalid ? "登录失效" : "", cooling ? quotaRateText(coolUntil) : "", a.quota_error ? "查询失败" : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "amp", label: "Amp", members } : null;
}
function ampRows(m) {
  const rows = [];
  if (m.free) rows.push(arenaAmountRow("免费额度", m.free.remain, m.free.limit, "USD", 0));
  else if (m.freePct !== null) {
    const r = quotaClamp01(m.freePct / 100);
    rows.push({ label: "免费额度", remain: m.freePct, total: 100, unit: "%", resetAt: 0, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r) });
  }
  if (m.paidLeft >= 0) rows.push(arenaAmountRow("付费余额", m.paidLeft, m.tierTotal, "USD", 0));
  return rows;
}

function readPerplexityAccountSet(tpDir) {
  const j = safeReadJson(path.join(tpDir, "perplexity", "accounts.json"));
  const arr = Array.isArray(j?.accounts) ? j.accounts : Array.isArray(j) ? j : [];
  if (!arr.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const members = [];
  for (const a of arr) {
    if (!a || typeof a !== "object" || !a.id) continue;
    const id = String(a.id);
    const enabled = a.enabled !== false;
    const st = String(a.state || "unknown").toLowerCase();
    const invalid = st === "offline";
    const on = !apiOn || apiOn("px", id);
    const remPro = toFiniteNum(a.remaining_pro);
    const quotaAt = servingTsMs(a.quota_at);
    const ex = remPro === 0;
    const rawDisplay = String(a.label || a.email || a.user_id || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("perplexity", id),
      name: masked, rawName: masked, rawDisplay, plan: String(a.tier && a.tier !== "unknown" ? a.tier : "").trim(),
      disabled: !enabled, invalid, apiOn: on, remainingPro: remPro !== null && remPro >= 0 ? remPro : null,
      quotaText: String(a.quota_text || "").trim(), quotaAt, updatedAt: quotaAt,
      lastUsedAt: servingTsMs(a.last_used), calls: Number(a.calls) || 0, success: Number(a.success) || 0,
      usable: enabled && !invalid && on && !ex, exhausted: enabled && !invalid && on && ex, exUntil: 0,
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", invalid ? "离线 / 失效" : st === "downgrade" ? "降级" : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "perplexity", label: "Perplexity", members } : null;
}
function perplexityRows(m) {
  const rows = [];
  if (m.remainingPro !== null) rows.push(arenaAmountRow("Pro 次数", m.remainingPro, 0, "次", 0));
  return rows;
}

function readGithubAccountSet(tpDir) {
  const j = safeReadJson(path.join(tpDir, "github", "accounts.json"));
  const arr = Array.isArray(j?.accounts) ? j.accounts : Array.isArray(j) ? j : [];
  if (!arr.length) return null;
  const apiOn = arenaApiSwitchReader(tpDir);
  const now = Date.now();
  const members = [];
  for (const a of arr) {
    if (!a || typeof a !== "object" || !a.id) continue;
    const id = String(a.id);
    const enabled = a.enabled !== false;
    const invalid = !!a.invalid;
    const on = !apiOn || apiOn("gh", id);
    const coolUntil = servingTsMs(a.cooldownUntil);
    const cooling = coolUntil > now;
    const resetAt = servingTsMs(a.quotaResetDate);
    const pRem = toFiniteNum(a.premiumRemaining), pEnt = toFiniteNum(a.premiumEntitlement), pPct = toFiniteNum(a.premiumPct);
    const cPct = toFiniteNum(a.chatPct);
    const premium = !a.premiumUnlimited && pRem !== null && pRem >= 0 && pEnt > 0 ? { remain: pRem, limit: pEnt, resetAt } : null;
    const ex = !a.premiumUnlimited && !a.premiumOverage && ((premium && premium.remain <= 0) || (pPct !== null && pPct >= 0 && pPct <= 0));
    const quotaAt = servingTsMs(a.quotaAt);
    const rawDisplay = String(a.login || a.name || id);
    const masked = arenaTraceMask(rawDisplay);
    members.push({
      id, [quotaMember]: memberDigest("github", id),
      name: masked, rawName: masked, rawDisplay, plan: String(a.plan || "").trim(),
      disabled: !enabled, invalid, apiOn: on, premium, premiumUnlimited: !!a.premiumUnlimited,
      premiumPct: !a.premiumUnlimited && pPct !== null && pPct >= 0 ? pPct : null,
      chatPct: !a.chatUnlimited && cPct !== null && cPct >= 0 ? cPct : null,
      resetAt, quotaAt, updatedAt: quotaAt, lastUsedAt: servingTsMs(a.lastUsedAt), calls: Number(a.calls) || 0, success: Number(a.success) || 0,
      limitedUntil: cooling ? coolUntil : 0,
      usable: enabled && !invalid && on && !cooling && !ex, exhausted: enabled && !invalid && on && ex, exUntil: ex ? resetAt : 0,
      status: [!enabled ? "已停用" : "", enabled && !on ? "API 关" : "", invalid ? "登录失效" : "", cooling ? quotaRateText(coolUntil) : ""].filter(Boolean).join(" · ")
    });
  }
  return members.length ? { kind: "github", label: "GitHub", members } : null;
}
function githubRows(m) {
  const rows = [];
  const now = Date.now();
  if (m.premiumUnlimited) rows.push({ label: "Premium", value: "不限额", ratio: null });
  else if (m.premium) rows.push(arenaAmountRow("Premium", m.premium.remain, m.premium.limit, "次", m.premium.resetAt));
  else if (m.premiumPct !== null) {
    const r = quotaClamp01(m.premiumPct / 100);
    rows.push({ label: "Premium", remain: m.premiumPct, total: 100, unit: "%", resetAt: m.resetAt, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.resetAt > now ? `${quotaFmtTime(m.resetAt)} 重置` : "" });
  }
  if (m.chatPct !== null) {
    const r = quotaClamp01(m.chatPct / 100);
    rows.push({ label: "Chat", remain: m.chatPct, total: 100, unit: "%", resetAt: m.resetAt, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.resetAt > now ? `${quotaFmtTime(m.resetAt)} 重置` : "" });
  }
  return rows;
}

function readArenaAccountSets(tpDir, dataRoot, onlyKind = "") {
  const sets = {};
  if (!tpDir) return sets;
  if (!onlyKind || onlyKind === "dia") { const dia = readDiaAccountSet(tpDir); if (dia) sets.dia = dia; }
  for (const [k, fn] of [
    ["antigravity", () => readAgAccountSet(tpDir)],
    ["kiro", () => readKiroAccountSet(tpDir)],
    ["aws", () => readAwsAccountSet(tpDir)],
    ["hark", () => readHarkAccountSet(tpDir, dataRoot)],
    ["qoder", () => readQoderAccountSet(tpDir)],
    ["doubao", () => readDoubaoAccountSet(tpDir)],
    ["gemini", () => readGeminiAccountSet(tpDir)],
    ["plugin", () => readAgent2ApiAccountSet(tpDir)],
    ["cursor", () => readCursorAccountSet(tpDir)],
    ["devin", () => readDevinAccountSet(tpDir)],
    ["augment", () => readAugmentAccountSet(tpDir)],
    ["serpentai", () => readSerpentAiAccountSet(tpDir)],
    ["abacus", () => readAbacusAccountSet(tpDir)],
    ["poe", () => readPoeAccountSet(tpDir)],
    ["zed", () => readZedAccountSet(tpDir)],
    ["factory", () => readFactoryAccountSet(tpDir)],
    ["mira", () => readMiraAccountSet(tpDir)],
    ["trae", () => readTraeAccountSet(tpDir)],
    ["amp", () => readAmpAccountSet(tpDir)],
    ["perplexity", () => readPerplexityAccountSet(tpDir)],
    ["github", () => readGithubAccountSet(tpDir)],
    ["official", () => readOfficialAccountSet(tpDir, dataRoot)]
  ]) {
    if (onlyKind && k !== onlyKind) continue;
    try { const s = fn(); if (s) sets[k] = s; } catch {}
  }
  return sets;
}
// 这些模式只看单号额度（不再退回号池数字）；没有可显示的实际额度就隐藏
const ARENA_ACCOUNT_KINDS = new Set(["antigravity", "kiro", "aws", "hark", "qoder", "trae", "doubao", "gemini", "official", "dia", "duck", "sesame", "sesamelite", "plugin", "cursor", "devin", "augment", "serpentai", "abacus", "poe", "zed", "factory", "mira", "amp", "perplexity", "github", "runninghub"]);
function buildArenaAccountView(kind, set, ctx) {
  if (!set || !Array.isArray(set.members) || !set.members.length) return null;
  if (kind === "antigravity") return agServingView(set, ctx);
  if (kind === "kiro") return kiroServingView(set, ctx);
  if (kind === "aws") return awsServingView(set, ctx);
  if (kind === "hark") return arenaPickServing("Hark", set.members, ctx, harkRows, null);
  if (kind === "qoder") {
    // allde-catalog-region-20261215: 只看所选区域（国内 / 国外）的号；该区域没有号就隐藏，不退回整体
    const rg = String(ctx.region || "");
    const ms = rg ? set.members.filter((m) => m.region === rg) : set.members;
    return ms.length ? arenaPickServing(ctx.kindLabel || "Qoder", ms, ctx, qoderRows, null) : null;
  }
  if (kind === "trae") {
    const rg = String(ctx.region || "");
    const ms = rg ? set.members.filter((m) => m.region === rg) : set.members;
    return ms.length ? arenaPickServing(ctx.kindLabel || "Trae", ms, ctx, traeRows, (u) => [...u].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))[0]) : null;
  }
  if (kind === "doubao") return arenaPickServing("豆包", set.members, ctx, doubaoRows, null);
  if (kind === "cursor") return arenaPickServing("Cursor", set.members, ctx, cursorRows, (u) => [...u].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))[0]);
  if (kind === "devin") return arenaPickServing("Devin", set.members, ctx, devinRows, (u) => [...u].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))[0]);
  if (kind === "augment") return arenaPickServing("Augment", set.members, ctx, augmentRows, null);
  if (kind === "serpentai") return arenaPickServing("SerpentAI", set.members, ctx, serpentAiRows, null);
  if (kind === "abacus") return arenaPickServing("Abacus", set.members, ctx, abacusRows, (u) => [...u].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))[0]);
  if (kind === "poe") return arenaPickServing("Poe", set.members, ctx, poeRows, (u) => [...u].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))[0]);
  if (kind === "zed") return arenaPickServing("Zed", set.members, ctx, zedRows, (u) => [...u].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))[0]);
  if (kind === "factory") return arenaPickServing("Factory", set.members, ctx, factoryRows, (u) => [...u].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))[0]);
  if (kind === "mira") return arenaPickServing("Mira", set.members, ctx, miraRows, (u) => [...u].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))[0]);
  if (kind === "amp") return arenaPickServing("Amp", set.members, ctx, ampRows, (u) => [...u].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))[0]);
  if (kind === "perplexity") return arenaPickServing("Perplexity", set.members, ctx, perplexityRows, (u) => [...u].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))[0]);
  if (kind === "github") return arenaPickServing("GitHub", set.members, ctx, githubRows, (u) => [...u].sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))[0]);
  if (kind === "dia") return arenaPickServing("Dia", set.members, ctx, (m) => m.balance ? [arenaAmountRow("可用额度", m.balance.remain, m.balance.limit, m.balance.unit, m.balance.resetAt)] : [], null);
  if (kind === "official") return arenaPickServing("官方", set.members, ctx, officialRows, null);
  if (kind === "plugin") return agent2apiServingView(set, ctx); // hark-chat-quota-20261215
  if (kind === "gemini") {
    if (set.members.some((m) => geminiRows(m).length > 0)) return arenaPickServing("Gemini", set.members, ctx, geminiRows, null);
    return set.members.some((m) => m.usable) ? null : arenaNoneView("Gemini", set.members.slice(0, 6).map((m) => ({ label: m.name, value: "—", ratio: null, tone: "err", sub: m.status })));
  }
  return null;
}

// hark-quota-serving-20261214: 额度指示要显示「实际服务这个模型的账号」的额度，而不是号池账号数。以下是读取 / 推断服务账号用的小工具。
// 与模型助手 GlobalApiService.Gateway.Mask 相同：邮箱留前 2 位 + 域名，长于 10 个字留首 4 尾 3，其余原样；网关追踪「选中 X」里的 X 就是这个形式
function arenaTraceMask(account) {
  const s = String(account ?? "").trim();
  if (!s) return "（未命名账号）";
  const at = s.indexOf("@");
  if (at > 2) return s.slice(0, 2) + "***" + s.slice(at);
  return s.length > 10 ? s.slice(0, 4) + "…" + s.slice(-3) : s;
}
// 秒 / 毫秒 / 本地时间字符串（模型助手写 "yyyy-MM-dd HH:mm:ss"）→ 毫秒
function servingTsMs(v) {
  if (v === null || v === void 0 || v === "") return 0;
  const n = Number(v);
  if (Number.isFinite(n)) return n <= 0 ? 0 : n > 1e11 ? n : n * 1000;
  const t = Date.parse(String(v).trim().replace(" ", "T"));
  return Number.isFinite(t) ? t : 0;
}
// 与 ChatGpt2ApiDotClient.PlanTierRank 相同
function gptPlanRank(plan) {
  const tp = String(plan || "").toLowerCase();
  if (tp === "pro") return 5;
  if (tp === "enterprise" || tp === "team") return 4;
  if (tp === "plus") return 3;
  if (tp === "go") return 2;
  return 1;
}

// hark-turn-cost-20261214: 模型助手 GPT2API 账号里记录的 Codex 用量窗口（codex_rate_limits：已用百分比、窗口分钟、重置时间）；
// id 是账号标识的不可逆短指纹，只用来前后对比，不带账号信息
function gptCodexWindows(a, index) {
  const raw = a?.codex_rate_limits ?? a?.codexRateLimits;
  const arr = Array.isArray(raw) ? raw : ["primary", "secondary"].flatMap((kind) => {
    const win = raw?.[kind] ?? raw?.[`${kind}_window`];
    return win && typeof win === "object" ? [{ ...win, kind }] : [];
  });
  if (!arr.length) return {};
  const wins = [];
  for (const w of arr) {
    if (!w || typeof w !== "object") continue;
    const remaining = toFiniteNum(w.remaining_percent ?? w.remainingPercent);
    const amount = quotaWindowAmount({ ...w, used_amount: w.used_amount ?? w.usedAmount ?? w.used });
    const used = toFiniteNum(w.used_percent ?? w.usedPercent ?? w.percent_used ?? w.percentUsed) ?? (remaining === null ? null : 100 - remaining);
    if (used === null && !amount) continue;
    const resetAt = servingTsMs(w.resets_at ?? w.resetsAt ?? w.reset_at ?? w.resetAt);
    wins.push({ kind: String(w.kind || "").slice(0, 40), label: String(w.label || "").slice(0, 40), ...amount, at: servingTsMs(w.observed_at), used: used === null ? null : Math.max(0, Math.min(100, used)), windowMin: Number(w.window_minutes ?? w.windowDurationMins ?? w.windowMinutes) || Number(w.limit_window_seconds) / 60 || 0, resetAt });
  }
  if (!wins.length) return { invalidCodexWindows: true };
  const at = servingTsMs(a.codex_rate_limits_at ?? a.codexRateLimitsAt);
  const id = crypto.createHash("sha256").update(String(a.user_id || a.name || a.id || `#${index}`)).digest("hex").slice(0, 10);
  return { codexWin: { id, at: Number.isFinite(at) ? at : 0, wins } };
}

const GPT_FEATURE_LABELS = { reason: "推理", image_gen: "生图", deep_research: "深度研究", file_upload: "上传", paste_text_to_file: "长文本" };
function summarizeGptMembers(members, label) {
  let ok = 0, warn = 0, err = 0, nextRestore = 0;
  const plans = new Map(), feats = new Map();
  for (const m of members) {
    if (m.tone === "ok") ok += 1; else if (m.tone === "warn") warn += 1; else err += 1;
    plans.set(m.plan, (plans.get(m.plan) || 0) + 1);
    if (m.restoreAt && (!nextRestore || m.restoreAt < nextRestore)) nextRestore = m.restoreAt;
    if (m.tone !== "ok") continue;
    for (const [k, v] of Object.entries(m.features || {})) feats.set(k, (feats.get(k) || 0) + Math.max(0, Number(v) || 0));
  }
  const order = ["reason", "image_gen", "deep_research", "file_upload", "paste_text_to_file"];
  const features = [...feats.entries()]
    .sort((a, b) => (order.indexOf(a[0]) + 99) % 99 - (order.indexOf(b[0]) + 99) % 99)
    .map(([k, v]) => ({ key: k, label: GPT_FEATURE_LABELS[k] || k, value: v }));
  const total = members.length;
  return {
    id: "chatgpt2api", kind: "chatgpt2api", type: "accounts", label, unit: "号", isFreePool: true,
    remain: ok, used: warn + err, total, ratio: total ? ok / total : null,
    accounts: total, healthyAccounts: ok,
    segments: { ok, warn, err, off: 0 },
    badge: [...plans.entries()].sort((a, b) => a[0] === "free" ? 1 : b[0] === "free" ? -1 : 0).map(([p, n]) => `${p} ${n}`).join(" · "),
    features,
    nextRestoreAt: nextRestore,
    members
  };
}

// quota-sync-20261214: Qoder 的 quota_cache.json 是 { id: { user: {used,total,remaining}, addon: {...}, updated_at } }，换成通用 remain/used/size
function normalizeQoderQuotaCache(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!v || typeof v !== "object") continue;
    if (v.remain !== void 0 || v.remaining !== void 0 || v.balance !== void 0) { out[k] = v; continue; }
    const u = v.user || null, a = v.addon || null;
    if (!u && !a) continue;
    const n = (x, f) => Math.max(0, Number(x?.[f]) || 0);
    out[k] = { remain: n(u, "remaining") + n(a, "remaining"), used: n(u, "used") + n(a, "used"), size: n(u, "total") + n(a, "total"), updatedAt: v.updated_at || v.updatedAt || 0, error: v.error || "" };
  }
  return out;
}

function workBuddyModelId(model) {
  return String(model || "").trim().toLowerCase().replace(/^workbuddy[：:/]\s*/, "")
    .replace(/^(?:gx[/:\-]\s*)+/, "").replace(/@(cn|intl|国内|国外|global)$/, "").trim();
}

function readWorkBuddyAccountsMeta(dir) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return null; }
  const map = new Map();
  for (const f of names) {
    if (!/\.json$/i.test(f) || /^(active_realm|model|settings)\.json$/i.test(f)) continue;
    const j = safeReadJson(path.join(dir, f));
    if (!j || typeof j !== "object" || !j.uid) continue;
    // 只检查凭据存在性；access 过期但能续期的账号仍可用。
    const saved = (v) => typeof v === "string" && v.trim() && !v.trim().startsWith('{"$wbEncrypted"');
    const api = j.isApiKey || /^apikey-/i.test(j.uid) || /^(ck_|pt_)/.test(j.accessToken);
    const exp = servingTsMs(j.expiresAt);
    const lost = !saved(j.accessToken) || (!api && exp > 0 && exp <= Date.now() && !saved(j.refreshToken));
    map.set(String(j.uid), { enabled: j.enabled !== false, lost, realm: api || j.realm === "cn" ? "cn" : "intl", display: String(j.nickname || "").trim() || String(j.uid).slice(0, 8) });
  }
  return map;
}

function readWorkBuddyPool(tpDir) {
  const dir = path.join(tpDir, "workbuddy");
  const cache = safeReadJson(path.join(dir, "quota-cache.json"));
  const accounts = readWorkBuddyAccountsMeta(path.join(dir, "accounts"));
  if ((!cache || typeof cache !== "object") && !(accounts && accounts.size)) return null;
  let remain = 0, used = 0, total = 0, extraRemain = 0, known = 0, healthy = 0, enabled = 0, disabled = 0, failed = 0, oldest = 0, apiOffN = 0;
  const apiOn = arenaApiSwitchReader(tpDir); // hark-quota-apiswitch-20261214：API 开关关着的号网关用不到，不算额度
  const off = (u) => !!apiOn && !apiOn("wb", u);
  if (accounts) for (const [u, a] of accounts) { if (!a.enabled) disabled++; else if (off(u)) apiOffN++; else enabled++; }
  const seen = new Set();
  // hark-quota-serving-20261214: 每个可被网关选用的账号（启用 + API 开）的积分与限额状态；name 是网关追踪里的同款打码名，用来对上「选中 X」
  const limits = safeReadJson(path.join(dir, "limit-cache.json")) || {};
  const members = [];
  const nowMs = Date.now();
  const perModel = new Map();
  for (const row of Object.values(limits.__model_limits || {})) {
    if (!row?.uid || !row.model || !(row.until_ms > nowMs)) continue;
    const uid = String(row.uid);
    if (!perModel.has(uid)) perModel.set(uid, new Map());
    perModel.get(uid).set(workBuddyModelId(row.model), Number(row.until_ms));
  }
  const availability = (uid, meta) => {
    const lim = limits[uid], until = Number(lim?.until_ms) || 0;
    const limited = until > nowMs || (lim?.reset_known === false && until <= 0);
    return { [quotaMember]: memberDigest("workbuddy", uid), [quotaModelLimits]: perModel.get(uid),
      blocked: !meta || meta.lost, status: !meta ? "账号信息不可用" : meta.lost ? "登录不可用" : "", usable: !!meta && !meta.lost && !limited,
      limitedUntil: limited ? until : 0, limitKind: limited ? String(lim.kind || "rate") : "" };
  };
  for (const [uid, e] of Object.entries(cache && typeof cache === "object" ? cache : {})) {
    if (uid.startsWith("__") || !e || typeof e !== "object") continue;
    const meta = accounts ? accounts.get(uid) : null;
    if (accounts && (!meta || !meta.enabled)) continue; // 已删除 / 停用
    if (!accounts && e.enabled === false) continue;
    if (off(uid)) { if (!accounts) apiOffN++; continue; }
    if (!accounts) enabled++;
    seen.add(uid);
    {
      const known0 = Number(e.updatedAt) > 0 && toFiniteNum(e.remain) !== null && !e.error;
      const rem = Math.max(0, Number(e.remain) || 0), sz = Math.max(0, Number(e.size) || 0);
      members.push({
        ...availability(uid, meta),
        name: arenaTraceMask(meta?.display || String(uid).slice(0, 8)),
        realm: String(meta?.realm || e.realm || ""),
        remain: rem, total: sz, unit: "积分",
        baseRemain: toFiniteNum(e.baseRemain), baseSize: toFiniteNum(e.baseSize),
        extraRemain: toFiniteNum(e.extraRemain), extraSize: toFiniteNum(e.extraSize),
        known: known0, updatedAt: servingTsMs(e.updatedAt), resetAt: Number(e.resetAtMs) || 0,
        exhausted: Number(e.updatedAt) > 0 && sz > 0 && toFiniteNum(e.remain) !== null && rem <= 0 && !(e.resetAtMs > 0 && e.resetAtMs <= nowMs),
        note: [e.error ? "查询失败" : "", Number(e.extraRemain) > 0 ? `含额外 ${Math.round(Number(e.extraRemain) * 100) / 100}` : "", e.earliestExpireAt ? `最早 ${String(e.earliestExpireAt).slice(0, 10)} 过期` : ""].filter(Boolean).join(" · ")
      });
    }
    const upd = Number(e.updatedAt) || 0;
    if (upd <= 0 || toFiniteNum(e.remain) === null || e.error) { if (e.error) failed++; continue; }
    known++;
    const r = Math.max(0, Number(e.remain) || 0), sz = Math.max(0, Number(e.size) || 0);
    remain += r; total += sz; used += Math.max(0, Number(e.used) || Math.max(0, sz - r));
    extraRemain += Math.max(0, Number(e.extraRemain) || 0);
    if (r > 0 && !e.error) healthy++;
    if (e.error) failed++;
    const ms = upd > 1e11 ? upd : upd * 1000;
    if (!oldest || ms < oldest) oldest = ms;
  }
  const pendingList = accounts ? [...accounts.entries()].filter(([u, a]) => a.enabled && !off(u) && !seen.has(u)) : [];
  const pending = pendingList.length;
  for (const [u, a] of pendingList) members.push({ ...availability(u, a), name: arenaTraceMask(a.display || String(u).slice(0, 8)), realm: a.realm, remain: 0, total: 0, unit: "积分", known: false, updatedAt: 0, resetAt: 0, note: "积分未查询" });
  if (!known && !enabled && !apiOffN) return null;
  const r2 = (v) => Math.round(v * 100) / 100;
  const parts = [!enabled && apiOffN ? `API 全关（${apiOffN} 号）` : `${healthy}/${enabled} 号可用`];
  if (enabled && apiOffN) parts.push(`${apiOffN} 号 API 关`);
  if (extraRemain > 0) parts.push(`含额外 ${r2(extraRemain)}`);
  if (disabled) parts.push(`${disabled} 停用`);
  if (pending) parts.push(`${pending} 未查询`);
  if (failed) parts.push(`${failed} 查询失败`);
  if (oldest && Date.now() - oldest > 10 * 60 * 1000) parts.push(`最早 ${quotaFmtTime(oldest)} 更新`);
  return {
    id: "workbuddy", kind: "workbuddy", type: "meter", label: "WorkBuddy", unit: "积分", isFreePool: true,
    remain: r2(remain), used: r2(used), total: r2(total),
    ratio: total > 0 ? Math.max(0, Math.min(1, remain / total)) : (enabled ? null : 0),
    accounts: enabled, healthyAccounts: healthy, apiOffAccounts: apiOffN,
    badge: parts.join(" · "),
    updatedAt: oldest,
    members
  };
}

// quota-sync-20261214: 号池数据文件的修改时间签名——模型助手写入新额度后，下一次轮询（10 秒）就重读号池并通知界面
function arenaPoolBaseFiles(tpDir, dataRoot) {
  if (!tpDir) return [];
  const f = [
    path.join(tpDir, "workbuddy", "quota-cache.json"), path.join(tpDir, "workbuddy", "accounts"), path.join(tpDir, "workbuddy", "limit-cache.json"),
    path.join(tpDir, "qoder", "quota-cache.json"), path.join(tpDir, "qoder", "accounts"), path.join(tpDir, "qoder", "secrets"),
    path.join(tpDir, "allde-session-routes.json"),
    path.join(tpDir, "qoder", "quota_cache.json"), path.join(tpDir, "lingxi", "accounts.json"),
    path.join(tpDir, "doubao", "accounts.json"), path.join(tpDir, "official", "verified_models.json"),
    path.join(tpDir, "official", "rate-limit.json"), path.join(tpDir, "antigravity", "data", "synced_models.json"),
    path.join(tpDir, "chatgpt2api", "data", "accounts.json"), path.join(tpDir, "infinall", "accounts.json"),
    path.join(tpDir, "gemini-web2api", "quota-cache.json"), path.join(tpDir, "dia", "DiaConsole", "accounts.json"), path.join(tpDir, "dia", "list-cache.json"),
    path.join(tpDir, "cursor", "accounts.json"), path.join(tpDir, "devin", "accounts.json"), path.join(tpDir, "official", "config.json"),
    path.join(tpDir, "infinall", "promo.json"), path.join(tpDir, "antigravity", "data", "quota-summary.json"), path.join(tpDir, "kiro", "quota-summary.json"),
    path.join(tpDir, "augment", "accounts"), path.join(tpDir, "augment", "quota_cache.json"),
    path.join(tpDir, "serpentai", "accounts"), path.join(tpDir, "serpentai", "quota_cache.json"),
    path.join(tpDir, "abacus", "accounts"), path.join(tpDir, "poe", "accounts.json"),
    path.join(tpDir, "zed", "accounts.json"), path.join(tpDir, "factory", "accounts.json"),
    path.join(tpDir, "mira", "accounts.json"), path.join(tpDir, "trae", "accounts.json"),
    path.join(tpDir, "amp", "accounts.json"), path.join(tpDir, "perplexity", "accounts.json"),
    path.join(tpDir, "github", "accounts.json"),
    // hark-quota-accounts-20261214: 单号额度的数据文件
    path.join(tpDir, "antigravity", "data", "accounts.dpapi"), path.join(tpDir, "kiro", "accounts.dpapi"), path.join(tpDir, "aws", "accounts"),
    path.join(tpDir, "aws", "quota-cooldowns.json"), path.join(tpDir, "aws", "gateway-sessions.json"), path.join(tpDir, "hark", "config.json"),
    ...["wb", "qd", "lx", "db", "if", "gpt", "ag", "kiro", "aw", "cr", "dv", "di", "ss", "rh", "au", "sa", "ab", "pe", "zd", "fa", "mi", "tr", "am", "px", "gh", "新实例默认"].map((m) => path.join(tpDir, "API开关", m + ".json"))
  ];
  if (dataRoot) f.push(path.join(dataRoot, "第三方", "chatgpt2api", "data", "accounts.json"));
  return f;
}
function arenaPoolFiles(tpDir, dataRoot) {
  const f = arenaPoolBaseFiles(tpDir, dataRoot);
  if (tpDir) {
    // 一号一文件存储（abacus / augment / serpentai）：NTFS 目录 mtime 不一定随子文件内容修改而变化，需直接追踪 *.json。
    for (const sub of ["abacus", "augment", "serpentai"]) {
      const dir = path.join(tpDir, sub, "accounts");
      try {
        for (const d of fs.readdirSync(dir, { withFileTypes: true })) if (d.isFile() && d.name.endsWith(".json")) f.push(path.join(dir, d.name));
      } catch {}
    }
  }
  if (tpDir && dataRoot) {
    // Hark 的余额文件独立于账号配置更新。
    for (const root of [path.join(dataRoot, "数据", "分类实例-Hark"), path.join(dataRoot, "分类实例-Hark")]) {
      try {
        for (const d of fs.readdirSync(root, { withFileTypes: true })) if (d.isDirectory()) f.push(path.join(root, d.name, "instance-balance.json"));
      } catch {}
    }
  }
  return f;
}
async function arenaPoolFilesAsync(tpDir, dataRoot) {
  const f = arenaPoolBaseFiles(tpDir, dataRoot);
  if (tpDir) {
    for (const sub of ["abacus", "augment", "serpentai"]) {
      const dir = path.join(tpDir, sub, "accounts");
      try {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });
        for (const d of entries) if (d.isFile() && d.name.endsWith(".json")) f.push(path.join(dir, d.name));
      } catch {}
    }
  }
  if (tpDir && dataRoot) {
    for (const root of [path.join(dataRoot, "数据", "分类实例-Hark"), path.join(dataRoot, "分类实例-Hark")]) {
      try {
        const entries = await fs.promises.readdir(root, { withFileTypes: true });
        for (const d of entries) if (d.isDirectory()) f.push(path.join(root, d.name, "instance-balance.json"));
      } catch {}
    }
  }
  return f;
}
function arenaPoolSignature(tpDir, dataRoot) {
  let sig = "";
  for (const f of arenaPoolFiles(tpDir, dataRoot)) {
    try { const st = fs.statSync(f); sig += `${st.mtimeMs}:${st.size}|`; } catch { sig += "-|"; }
  }
  return sig;
}
async function arenaPoolSignatureAsync(tpDir, dataRoot) {
  const files = await arenaPoolFilesAsync(tpDir, dataRoot);
  const parts = await Promise.all(files.map(async (f) => {
    try { const st = await fs.promises.stat(f); return `${st.mtimeMs}:${st.size}|`; } catch { return "-|"; }
  }));
  return parts.join("");
}
let _lastSyncPoolPollAt = 0;
let _asyncPoolPollInFlight = null;
// 轻量轮询：只 stat 号池文件；有变化就重读号池（不重算网关统计），清掉模型助手的额度缓存并发出变更通知。返回是否有变化。
function pollArenaPoolChanges(options = {}) {
  const data = ARENA_CACHE.data;
  if (!data) return false;
  const list = Array.isArray(data.assistants) && data.assistants.length ? data.assistants : [data];
  const hasInvalidated = list.some((ov) => ov && ov._tpDir && !ov._poolSig);
  const now = Date.now();
  if (!options?.force && !hasInvalidated && now - _lastSyncPoolPollAt < 3000) return false;
  _lastSyncPoolPollAt = now;
  let changed = false;
  for (const ov of list) {
    if (!ov || !ov._tpDir) continue;
    const sig = arenaPoolSignature(ov._tpDir, ov._dataRoot);
    if (sig === ov._poolSig) continue;
    ov._poolSig = sig;
    try { ov.pools = readArenaAccountPools(ov._tpDir, ov._dataRoot); ov.fetchedAt = Date.now(); changed = true; } catch {}
    try { ov._accountSets = readArenaAccountSets(ov._tpDir, ov._dataRoot); changed = true; } catch {} // hark-quota-accounts-20261214
  }
  if (changed) {
    for (const [k, v] of QUOTA_CACHE) if (v && v.arena) QUOTA_CACHE.delete(k);
    emitProviderQuotaChanged("arena-pools");
  }
  return changed;
}
async function pollArenaPoolChangesAsync(options = {}) {
  if (_asyncPoolPollInFlight) return _asyncPoolPollInFlight;
  const data = ARENA_CACHE.data;
  if (!data) return false;
  const list = Array.isArray(data.assistants) && data.assistants.length ? data.assistants : [data];
  const hasInvalidated = list.some((ov) => ov && ov._tpDir && !ov._poolSig);
  const now = Date.now();
  if (!options?.force && !hasInvalidated && now - _lastSyncPoolPollAt < 3000) return false;
  _lastSyncPoolPollAt = now;
  _asyncPoolPollInFlight = (async () => {
    let changed = false;
    for (const ov of list) {
      if (!ov || !ov._tpDir) continue;
      const sig = await arenaPoolSignatureAsync(ov._tpDir, ov._dataRoot);
      if (sig === ov._poolSig) continue;
      ov._poolSig = sig;
      await new Promise((r) => setImmediate(r));
      try { ov.pools = readArenaAccountPools(ov._tpDir, ov._dataRoot); ov.fetchedAt = Date.now(); changed = true; } catch {}
      await new Promise((r) => setImmediate(r));
      try { ov._accountSets = readArenaAccountSets(ov._tpDir, ov._dataRoot); changed = true; } catch {}
    }
    _lastSyncPoolPollAt = Date.now();
    if (changed) {
      for (const [k, v] of QUOTA_CACHE) if (v && v.arena) QUOTA_CACHE.delete(k);
      emitProviderQuotaChanged("arena-pools");
    }
    return changed;
  })().finally(() => { _asyncPoolPollInFlight = null; });
  return _asyncPoolPollInFlight;
}

// Keep the actual route (mode) separate from the permission scope and requested alias.
function gatewayBreakdown(dates, nested = false) {
  const children = new Map(), recent = [];
  const series = new Map();
  const hourly = dates.length === 1;
  const keys = hourly ? Array.from({length:24}, (_,h)=>pad2(h)+":00") : dates;
  const groups = { mode:new Map(), kind:new Map(), transport:new Map(), outcome:new Map(), model:new Map(), requested:new Map(), group:new Map(), protocol:new Map(), scope:new Map(), status:new Map() };
  function bucket(map,key,label) {
    if (!map.has(key)) map.set(key,{key,label,requests:0,errors:0,input:0,output:0,read:0,write:0,retries:0,stream:0,
      missingUsage:0,priced:0,cost:0,first:[],duration:[]});
    return map.get(key);
  }
  if (!nested) for (const [k,v] of Object.entries(OC_ARENA_CATEGORY_META)) {
    if (!v.baseKind && !["all","caller","route-group","sesamelite"].includes(k)) bucket(groups.mode,k,v.label);
  }
  for (const k of keys) bucket(series,k,k);
  const overall = bucket(new Map(),"summary","汇总");
  const text = v => String(v || "").trim().slice(0,180) || "未记录";
  function add(rec,fail,input,output,read,cost,date) {
    const mode = text(rec.mode || (rec.scope !== "all" ? rec.scope : "")).toLowerCase();
    const scope = text(rec.scope).toLowerCase();
    const model = text(rec.model || rec.requestedModel);
    if (!nested) {
      if (!children.has(mode)) children.set(mode,gatewayBreakdown(dates,true));
      children.get(mode).add(rec,fail,input,output,read,cost,date);
    }
    const stamp = String(rec.time || "").match(/[ T](\d\d):(\d\d):(\d\d)/);
    const bin = hourly ? (stamp ? stamp[1]+":00" : "") : date;
    const request = text(rec.requestedModel);
    const status = Number(rec.status) || 0;
    const transport = rec.stream ? "流式" : "非流式";
    const outcome = !fail ? "成功" : status===429 ? "限流" : status===408 || status===504 ? "超时"
      : status>=500 ? "服务端错误" : status>=400 ? "客户端错误" : "其他失败";
    const prefix = (model+" "+request).match(/(?:^|[\s：:])(?:\/)?(text|chat|image|video|audio|music|tts|speech|voice|embedding|rerank|vision|code)\//i)?.[1]?.toLowerCase();
    const kind = ({text:"文本",chat:"文本",image:"图片",video:"视频",audio:"音频",music:"音乐",tts:"语音",speech:"语音",voice:"语音",embedding:"向量",rerank:"重排",vision:"视觉",code:"代码"})[prefix] || "未标注类型";
    // Explicit allow-list. No request bodies, caller identifiers, error text or traces.
    if (!nested) {
      recent.push({time:date+(stamp?" "+stamp[1]+":"+stamp[2]+":"+stamp[3]:""),mode,model,request,fail,status,
        tokens:rec.reportedTotal > 0 ? rec.reportedTotal : input+output,ms:Number.isFinite(rec.totalMs)&&rec.totalMs>0?rec.totalMs:null,
        first:Number.isFinite(rec.ttfbMs)&&rec.ttfbMs>=0?rec.ttfbMs:null,
        stream:!!rec.stream,attempts:Math.max(1,Number(rec.attempts)||1)});
      if (recent.length>100) recent.shift();
    }
    const rows = [overall,bucket(groups.mode,mode,arenaCategoryLabel(mode)),
      bucket(groups.kind,kind,kind),bucket(groups.transport,transport,transport),bucket(groups.outcome,outcome,outcome),bucket(groups.model,model,model),
      bucket(groups.requested,text(rec.requestedModel),text(rec.requestedModel)),
      bucket(groups.group,text(rec.group),rec.group ? text(rec.group) : "未分组"),
      bucket(groups.protocol,text(rec.protocol),text(rec.protocol)),bucket(groups.scope,scope,arenaCategoryLabel(scope)),
      bucket(groups.status,text(rec.status),text(rec.status))];
    if (series.has(bin)) rows.push(series.get(bin));
    for (const r of rows) {
      r.requests++; if (fail) r.errors++;
      r.input+=input; r.output+=output; r.read+=read;
      r.write+=Math.max(0,Number(rec.cacheWriteTokens)||0);
      r.retries+=Math.max(0,(Number(rec.attempts)||1)-1);
      if (rec.stream) r.stream++;
      if (!input && !output && !(rec.reportedTotal > 0)) r.missingUsage++;
      if (Number.isFinite(rec.costUsd)) { r.priced++; r.cost+=cost; }
      if (Number.isFinite(rec.ttfbMs) && rec.ttfbMs>=0) r.first.push(rec.ttfbMs);
      if (Number.isFinite(rec.totalMs) && rec.totalMs>0) r.duration.push(rec.totalMs);
    }
  }
  function stats({first,duration,...row}) {
    const fSorted = first.length ? Float64Array.from(first).sort() : null;
    const dSorted = duration.length ? Float64Array.from(duration).sort() : null;
    const rank = (fa,p) => fa && fa.length ? fa[Math.ceil(fa.length*p)-1] : null;
    return {...row,p50:rank(fSorted,.5),p95:rank(fSorted,.95),elapsed:rank(dSorted,.95)};
  }
  function finish() {
    const result={summary:stats(overall),series:[...series.values()].map(stats)};
    if (!nested) {
      result.byMode = Object.fromEntries([...children].map(([key,g])=>[key,g.finish()]));
      result.recent = recent.reverse();
    }
    for (const [key,map] of Object.entries(groups)) {
      result[key]=[...map.values()].sort((a,b)=>b.requests-a.requests||b.input-a.input).map(stats);
    }
    return result;
  }
  return {add,finish};
}

var ARENA_GATEWAY_STATS_CACHE = new Map();

async function readArenaGatewayStats(tpDir) {
  const days = lastNDaysKeys(14);
  const hours = last24HoursKeys();
  const dailyMap = new Map(days.map((d) => [d, { date: d, requests: 0, errors: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, costUsd: 0, byScope: Object.create(null) }]));
  const hourMap = new Map(hours.map((h) => [h.key, { hour: h.label, requests: 0, tokens: 0, byScope: Object.create(null) }]));
  const scopes = Object.create(null);
  const models = Object.create(null);
  const callerUsage = Object.create(null);
  const turns = new Map();
  const lastPicks = Object.create(null); // hark-quota-serving-20261214: 每个分类最近一次网关追踪「选中 X」（打码账号名）
  const monthDays = lastNDaysKeys(30);
  const monthWindow = new Set(monthDays);
  const periods = Object.fromEntries([1,7,14,30].map(n=>[n,gatewayBreakdown(monthDays.slice(-n))]));
  let skipped = 0;
  const reports = () => Object.fromEntries(Object.entries(periods).map(([key,g])=>[key,g.finish()]));
  let totalRequests = 0, totalErrors = 0, totalInput = 0, totalOutput = 0, totalTokens = 0, totalCached = 0, totalCostUsd = 0, ttfbSum = 0, ttfbN = 0;

  if (!tpDir) {
    return { totalRequests: 0, totalErrors: 0, totalTokens: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalCostUsd: 0, avgTtfbMs: 0, daily: [...dailyMap.values()], hourly: [...hourMap.values()], scopes: [], topModels: [], reports: reports(), skipped, callerUsage, lastPicks };
  }

  const statsDir = path.join(tpDir, "gateway-stats");
  if (!fs.existsSync(statsDir)) {
    return { totalRequests: 0, totalErrors: 0, totalTokens: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalCostUsd: 0, avgTtfbMs: 0, daily: [...dailyMap.values()], hourly: [...hourMap.values()], scopes: [], topModels: [], reports: reports(), skipped, callerUsage, lastPicks };
  }

  const now = Date.now();
  const todayStr = days[days.length - 1];
  const weekSet = new Set(days.slice(-7));
  const callerWeek = new Set(days.slice(-(new Date(now).getDay() || 7))); // 调用方预算本地周一重置，图表保留滚动七日
  const monthPrefix = todayStr.slice(0, 7);

  let files = [];
  try {
    files = fs.readdirSync(statsDir).filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/i.test(f)).sort().slice(-31);
  } catch {
    files = [];
  }

  let statsSig = `${todayStr}|${localHourKey(now)}`;
  for (const fn of files) {
    try {
      const st = fs.statSync(path.join(statsDir, fn));
      statsSig += `|${fn}:${st.size}:${Math.trunc(st.mtimeMs)}`;
    } catch {
      statsSig += `|${fn}:missing`;
    }
  }
  const cachedStats = ARENA_GATEWAY_STATS_CACHE.get(tpDir);
  if (cachedStats && cachedStats.sig === statsSig) {
    return {
      ...cachedStats.value,
      daily: cachedStats.value.daily.map((d) => ({ ...d })),
      hourly: cachedStats.value.hourly.map((h) => ({ ...h })),
      scopes: cachedStats.value.scopes.slice(),
      topModels: cachedStats.value.topModels.slice()
    };
  }

  let lastYieldAt = Date.now();
  let lineCounter = 0;
  for (const fn of files) {
    const dayDate = fn.slice(0, 10);
    const in14 = dailyMap.has(dayDate);
    const inMonth = dayDate.startsWith(monthPrefix) && dayDate <= todayStr;
    if (!monthWindow.has(dayDate) && !inMonth) continue;
    const fp = path.join(statsDir, fn);
    // Read the whole day without loading a large file into memory or dropping its first requests.
    try {
      const source = createInterface({input:fs.createReadStream(fp,{encoding:"utf8"}),crlfDelay:Infinity});
      for await (const raw of source) {
        if ((++lineCounter & 1023) === 0 && Date.now() - lastYieldAt > 12) {
          await new Promise((r) => setImmediate(r));
          lastYieldAt = Date.now();
        }
        const line = raw.trim();
        if (!line) continue;
        let rec;
        try { rec = JSON.parse(line); } catch { skipped++; continue; }
        if (!rec || typeof rec !== "object" || Array.isArray(rec)) { skipped++; continue; }
        // 预算以网关计数器为准；统计只取实报项。无来源字段的旧日志保持原口径。
        const legacy = !rec.usageSource || rec.usageSource === "unknown";
        const rawIn = Math.max(0, toFiniteNum(rec.inputTokens) ?? 0), rawOut = Math.max(0, toFiniteNum(rec.outputTokens) ?? 0);
        const inTok = legacy || rec.inputSource === "official" ? rawIn : 0;
        const outTok = legacy || rec.outputSource === "official" ? rawOut : 0;
        const cacheTok = Math.min(inTok, Math.max(0, toFiniteNum(rec.cachedTokens) ?? 0));
        const total = Math.max(0, toFiniteNum(rec.reportedTotal) ?? 0);
        const tok = total || inTok + outTok;
        const budgetTokens = total || rawIn + rawOut;
        if (!legacy) {
          rec.cacheWriteTokens = Math.min(inTok - cacheTok, Math.max(0, toFiniteNum(rec.cacheWriteTokens) ?? 0));
          rec.costUsd = rec.costSource === "official" ? toFiniteNum(rec.reportedCostUsd) : null;
        }
        const cost = Math.max(0, toFiniteNum(rec.costUsd) ?? 0);
        const status = Number(rec.status) || 0;
        const isErr = status < 200 || status >= 400 || !!rec.error;
        const scope = arenaScopeBaseKind(rec.mode || rec.scope || "all") || "all";
        const callerId = typeof rec.callerId === "string" && rec.callerId ? rec.callerId : "";

        if (!isErr && /^[a-f0-9]{32}$/.test(rec.quotaTurn || "")) {
          const turn = turns.get(rec.quotaTurn) || {
            at: 0, firstAt: 0, current: "", instances: new Set(), pickedNames: new Set(), calls: 0,
            officialSteps: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, total: 0,
            estInput: 0, estOutput: 0, estCacheRead: 0, estCacheWrite: 0, estReasoning: 0, estTotal: 0, hasEstimatedTokens: false,
            credits: 0, creditSteps: 0, costUsd: 0, costSteps: 0, ttfbMsTotal: 0, ttfbCount: 0, llmMs: 0, models: [],
            quotaPending: 0, quotaMeasured: 0, quotaFree: 0, quotaSaved: 0, quotaApprox: false, quotaUnits: {}, quotaSteps: []
          };
          const startAt = servingTsMs(rec.time);
          const durMs = Math.max(0, Number(rec.totalMs) || 0);
          const at = startAt + durMs;
          const instance = /^[a-f0-9]{32}$/.test(rec.quotaInstance || "") ? rec.quotaInstance : "";
          if (!turn.firstAt || (startAt > 0 && startAt < turn.firstAt)) turn.firstAt = startAt;
          if (at >= turn.at) { turn.at = at; if (instance) turn.current = instance; }
          if (instance && turn.instances.size < 128) turn.instances.add(instance);
          if (Array.isArray(rec.trace)) {
            for (let ti = rec.trace.length - 1; ti >= 0; ti--) {
              const tm = /\[([^\]]+)\]\s*选中\s+(.+?)(?:：(.*))?$/.exec(String(rec.trace[ti] || "").trim());
              if (tm && tm[2] && turn.pickedNames.size < 64) { turn.pickedNames.add(tm[2].trim()); break; }
            }
          }
          turn.calls++;
          turn.llmMs += durMs;
          if (Number(rec.ttfbMs) >= 0) { turn.ttfbMsTotal += Number(rec.ttfbMs); turn.ttfbCount += 1; }
          const mName = String(rec.model || rec.requestedModel || "").trim();
          if (mName && !turn.models.includes(mName) && turn.models.length < 8) turn.models.push(mName);
          if (tok > 0) {
            turn.officialSteps += 1;
            const uncachedIn = Math.max(0, inTok - cacheTok - (Number(rec.cacheWriteTokens) || 0));
            turn.input += uncachedIn;
            turn.cacheRead += cacheTok;
            turn.cacheWrite += Math.max(0, Number(rec.cacheWriteTokens) || 0);
            turn.output += outTok;
            turn.reasoning += Math.max(0, toFiniteNum(rec.reasoningTokens) ?? 0);
            turn.total += tok;
          }
          if (budgetTokens > 0) {
            const rawCache = Math.min(rawIn, Math.max(0, toFiniteNum(rec.cachedTokens) ?? 0));
            const rawWrite = Math.min(Math.max(0, rawIn - rawCache), Math.max(0, toFiniteNum(rec.cacheWriteTokens) ?? 0));
            turn.estInput += Math.max(0, rawIn - rawCache - rawWrite);
            turn.estCacheRead += rawCache;
            turn.estCacheWrite += rawWrite;
            turn.estOutput += rawOut;
            turn.estReasoning += Math.max(0, toFiniteNum(rec.reasoningTokens) ?? 0);
            turn.estTotal += budgetTokens;
            if (tok <= 0 || /estimat/i.test(String(rec.usageSource || ""))) turn.hasEstimatedTokens = true;
          }
          const cr = toFiniteNum(rec.creditsUsed);
          if (cr !== null && cr >= 0) { turn.credits += cr; turn.creditSteps += 1; }
          const repUsd = rec.costSource === "official" ? toFiniteNum(rec.reportedCostUsd) : null;
          if (repUsd !== null && repUsd >= 0) { turn.costUsd += repUsd; turn.costSteps += 1; }
          accumulateTurnQuota(turn, rec);
          turns.delete(rec.quotaTurn);
          turns.set(rec.quotaTurn, turn);
          if (turns.size > 2048) turns.delete(turns.keys().next().value);
        }

        if (callerId) {
          const cu = callerUsage[callerId] ??= { daily: 0, weekly: 0, monthly: 0, requests: 0 };
          if (dayDate === todayStr) cu.daily += budgetTokens;
          if (callerWeek.has(dayDate)) cu.weekly += budgetTokens;
          if (inMonth) cu.monthly += budgetTokens;
          cu.requests += 1;
        }

        if (Array.isArray(rec.trace) && rec.trace.length && !isErr) {
          for (let ti = rec.trace.length - 1; ti >= 0; ti--) {
            const tm = /\[([^\]]+)\]\s*选中\s+(.+?)(?:：(.*))?$/.exec(String(rec.trace[ti] || "").trim());
            if (!tm) continue;
            const pick = { mode: tm[1], name: tm[2].trim(), detail: String(tm[3] || "").trim().slice(0, 80), at: Date.parse(String(rec.time || "").replace(" ", "T")) || 0, model: String(rec.model || rec.requestedModel || "").slice(0, 120) };
            lastPicks[String(rec.scope || rec.mode || "all")] = pick;
            lastPicks[scope] = pick;
            lastPicks["mode:" + pick.mode] = pick; // allde-quota-patch-20261215: 按追踪模式名再记一份（反重力 / Gemini 共用一个分类）
            break;
          }
        }
        const accumulate = g => g.add(rec,isErr,inTok,outTok,cacheTok,cost,dayDate);
        if (monthWindow.has(dayDate)) accumulate(periods[30]);
        if (!in14) continue;
        accumulate(periods[14]);
        if (weekSet.has(dayDate)) accumulate(periods[7]);
        if (dayDate === todayStr) accumulate(periods[1]);
        totalRequests += 1;
        if (isErr) totalErrors += 1;
        totalInput += inTok;
        totalOutput += outTok;
        totalTokens += tok;
        totalCached += cacheTok;
        totalCostUsd += cost;
        if (Number(rec.ttfbMs) > 0) {
          ttfbSum += Number(rec.ttfbMs);
          ttfbN += 1;
        }

        const dRow = dailyMap.get(dayDate);
        if (dRow) {
          dRow.requests += 1;
          if (isErr) dRow.errors += 1;
          dRow.inputTokens += inTok;
          dRow.outputTokens += outTok;
          dRow.cachedTokens += cacheTok;
          dRow.totalTokens += tok;
          dRow.costUsd += cost;
          const sb = dRow.byScope[scope] ??= { requests: 0, errors: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, costUsd: 0 };
          sb.requests += 1;
          if (isErr) sb.errors += 1;
          sb.inputTokens += inTok;
          sb.outputTokens += outTok;
          sb.cachedTokens += cacheTok;
          sb.totalTokens += tok;
          sb.costUsd += cost;
        }

        if (rec.time) {
          const ts = Date.parse(String(rec.time));
          if (Number.isFinite(ts) && now - ts <= 25 * 3600 * 1000) {
            const hk = localHourKey(ts);
            const hRow = hourMap.get(hk);
            if (hRow) {
              hRow.requests += 1;
              hRow.tokens += tok;
              const sh = hRow.byScope[scope] ??= { requests: 0, tokens: 0 };
              sh.requests += 1;
              sh.tokens += tok;
            }
          }
        }

        const sc = scopes[scope] ??= { scope, label: arenaCategoryLabel(scope), requests: 0, errors: 0, tokens: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, costUsd: 0 };
        sc.requests += 1;
        if (isErr) sc.errors += 1;
        sc.tokens += tok;
        sc.inputTokens += inTok;
        sc.outputTokens += outTok;
        sc.cachedTokens += cacheTok;
        sc.costUsd += cost;

        const modName = String(rec.model || rec.requestedModel || "").trim();
        if (modName) {
          const mc = models[JSON.stringify([scope,modName])] ??= { model: modName, scope, requests: 0, errors: 0, tokens: 0, cachedTokens: 0, costUsd: 0, ttfbSum: 0, ttfbN: 0 };
          mc.requests += 1;
          if (isErr) mc.errors += 1;
          mc.tokens += tok;
          mc.cachedTokens += cacheTok;
          mc.costUsd += cost;
          if (Number(rec.ttfbMs) > 0) {
            mc.ttfbSum += Number(rec.ttfbMs);
            mc.ttfbN += 1;
          }
        }
      }
    } catch { skipped++; }
  }

  const dailyList = [...dailyMap.values()].map((d) => ({ ...d, costUsd: Math.round(d.costUsd * 10000) / 10000 }));
  const scopeList = Object.values(scopes).sort((a, b) => b.tokens - a.tokens || b.requests - a.requests);
  const modelList = Object.values(models)
    .map((m) => ({
      model: m.model,
      scope: m.scope,
      requests: m.requests,
      errors: m.errors,
      tokens: m.tokens,
      cachedTokens: m.cachedTokens,
      costUsd: Math.round(m.costUsd * 10000) / 10000,
      avgTtfbMs: m.ttfbN > 0 ? Math.round(m.ttfbSum / m.ttfbN) : 0
    }))
    .sort((a, b) => b.tokens - a.tokens || b.requests - a.requests);

  const builtReports = {};
  for (const [key, g] of Object.entries(periods)) {
    if (Date.now() - lastYieldAt > 12) {
      await new Promise((r) => setImmediate(r));
      lastYieldAt = Date.now();
    }
    builtReports[key] = g.finish();
  }

  const computed = {
    totalRequests,
    totalErrors,
    totalTokens,
    inputTokens: totalInput,
    outputTokens: totalOutput,
    cachedTokens: totalCached,
    totalCostUsd: Math.round(totalCostUsd * 10000) / 10000,
    avgTtfbMs: ttfbN > 0 ? Math.round(ttfbSum / ttfbN) : 0,
    daily: dailyList,
    hourly: [...hourMap.values()],
    scopes: scopeList,
    topModels: modelList,
    reports: builtReports, skipped,
    callerUsage,
    [quotaTurns]: turns,
    lastPicks
  };
  ARENA_GATEWAY_STATS_CACHE.set(tpDir, { sig: statsSig, value: computed });
  if (ARENA_GATEWAY_STATS_CACHE.size > 8) {
    ARENA_GATEWAY_STATS_CACHE.delete(ARENA_GATEWAY_STATS_CACHE.keys().next().value);
  }
  return computed;
}

// arena-turn-isolation-20261221: 直接读取今日（及跨零点昨日）gateway-stats 尾部（<=512KB），毫秒级拿到本轮精确回执与并发实例检测，不受 12 秒概览缓存或节流影响。
function readFileTailLines(filePath, maxBytes = 524288) {
  let fd = -1;
  try {
    const st = fs.statSync(filePath);
    if (!st.size) return [];
    const len = Math.min(st.size, maxBytes);
    const offset = st.size - len;
    const buf = Buffer.allocUnsafe(len);
    fd = fs.openSync(filePath, "r");
    const read = fs.readSync(fd, buf, 0, len, offset);
    let text = buf.subarray(0, read).toString("utf8");
    if (offset > 0) {
      const nl = text.indexOf("\n");
      text = nl >= 0 ? text.slice(nl + 1) : "";
    }
    return text.split(/\r?\n/);
  } catch {
    return [];
  } finally {
    if (fd >= 0) { try { fs.closeSync(fd); } catch {} }
  }
}

function readCursorLogPicksAfter(tpDir, sinceMs) {
  const out = [];
  if (!tpDir) return out;
  const now = Date.now();
  const days = [...new Set([localDayKey(sinceMs || now).replace(/-/g, ""), localDayKey(now).replace(/-/g, "")])];
  for (const d of days) {
    const lines = readFileTailLines(path.join(tpDir, "cursor", "logs", `cursor-${d}.log`), 131072);
    const dayIso = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    for (const line of lines) {
      const m = /^(\d{2}:\d{2}:\d{2})\s+\[ok\]\s+网关\s+\S+\s+模型\s+(.+?)\s+→\s+(.+?)\s+·\s+200\s+·\s+(\d+)ms\s+·\s+账号\s+(.+?)\s+·\s+尝试/.exec(line.trim());
      if (!m) continue;
      const endMs = Date.parse(`${dayIso}T${m[1]}`) || 0;
      const durMs = Number(m[4]) || 0;
      if (sinceMs && endMs > 0 && endMs < sinceMs - 2000) continue;
      out.push({ at: endMs, startAt: Math.max(0, endMs - durMs), requestedModel: m[2].trim(), model: m[3].trim(), account: m[5].trim() });
    }
  }
  return out;
}

function accumulateTurnQuota(turn, rec) {
  const st = String(rec.quotaState || "").trim();
  if (!st || st === "none") return;
  const amt = toFiniteNum(rec.quotaAmount);
  const unit = String(rec.quotaUnit || "").trim();
  const text = String(rec.quotaText || "").trim();
  const detail = String(rec.quotaDetail || "").trim();
  const account = String(rec.servedAccount || "").trim();
  const model = String(rec.model || rec.requestedModel || "").trim();
  const approx = !!rec.quotaApprox;
  const saved = !!rec.quotaSaved;
  if (st === "pending") turn.quotaPending += 1;
  else if (st === "measured") {
    turn.quotaMeasured += 1;
    if (unit && unit !== "free") {
      const prev = turn.quotaUnits[unit] || 0;
      turn.quotaUnits[unit] = prev + (amt !== null && amt > 0 ? amt : 0);
    }
  } else if (st === "free") {
    turn.quotaFree += 1;
  }
  if (saved) turn.quotaSaved += 1;
  if (approx) turn.quotaApprox = true;
  if (turn.quotaSteps.length < 32) {
    turn.quotaSteps.push({ state: st, text, detail, unit, amount: amt, approx, saved, account, model });
  }
}

function summarizeTurnQuota(turn) {
  if (!turn) return null;
  const pending = turn.quotaPending || 0;
  const measured = turn.quotaMeasured || 0;
  const free = turn.quotaFree || 0;
  if (!(pending > 0 || measured > 0 || free > 0)) return null;
  return {
    pending,
    measured,
    free,
    saved: turn.quotaSaved || 0,
    approx: !!turn.quotaApprox,
    units: { ...(turn.quotaUnits || {}) },
    steps: Array.isArray(turn.quotaSteps) ? turn.quotaSteps.slice(0, 32) : []
  };
}

function arenaGatewayQuotaView(turnQuota, providerName = "", opts = {}) {
  if (!turnQuota || typeof turnQuota !== "object") return null;
  const pending = Number(turnQuota.pending) || 0;
  const measured = Number(turnQuota.measured) || 0;
  const free = Number(turnQuota.free) || 0;
  const saved = Number(turnQuota.saved) || 0;
  if (!(pending > 0 || measured > 0 || free > 0)) return null;
  const units = turnQuota.units && typeof turnQuota.units === "object" ? turnQuota.units : {};
  const steps = Array.isArray(turnQuota.steps) ? turnQuota.steps : [];
  const unitRank = (u) => {
    const k = String(u || "").toLowerCase();
    if (k === "%") return 1;
    if (k === "智点") return 2;
    if (k === "积分") return 3;
    if (k === "cr") return 4;
    if (k === "额度") return 5;
    if (k === "usd") return 6;
    if (k === "次") return 7;
    return 10;
  };
  const fmtUnit = (v, u) => u === "%" ? costFmtPct(v) : u === "USD" ? costFmtMoney(v, "$") : u ? `${costFmtUnits(v)} ${u}` : costFmtUnits(v);
  const nonZero = Object.entries(units).filter(([, v]) => Number(v) > 1e-9).sort((a, b) => unitRank(a[0]) - unitRank(b[0]));
  const allUnits = Object.keys(units).sort((a, b) => unitRank(a) - unitRank(b));
  const primaryUnit = nonZero[0]?.[0] || allUnits[0] || steps.find((s) => s?.unit)?.unit || "";
  const singleMeasured = pending === 0 && measured === 1 && free === 0 ? steps.find((s) => s?.state === "measured") : null;
  const singleFree = pending === 0 && measured === 0 && free === 1 ? steps.find((s) => s?.state === "free") : null;
  let text = "";
  if (nonZero.length > 0) {
    if (singleMeasured && singleMeasured.text && !/待复核|测算中/.test(singleMeasured.text)) {
      text = singleMeasured.text.replace(/^≈/, "");
    } else {
      const parts = nonZero.slice(0, 2).map(([u, v]) => fmtUnit(Number(v), u));
      if (nonZero.length > 2) parts.push(`+${nonZero.length - 2}项`);
      text = parts.join(" · ");
    }
    if (pending > 0) text += " · 待复核";
  } else if (pending > 0) {
    const hasRecheck = steps.some((s) => s?.state === "pending" && /待复核/.test(s.text || ""));
    text = hasRecheck ? "待复核…" : "测算中…";
  } else if (saved > 0) {
    if (singleMeasured?.text && !/待复核|测算中/.test(singleMeasured.text)) text = singleMeasured.text;
    else if (singleFree?.text) text = singleFree.text;
    else text = `${primaryUnit === "%" ? "0%" : primaryUnit ? `0 ${primaryUnit}` : "0"} · 省额`;
  } else if (measured > 0) {
    text = primaryUnit === "%" ? "0%" : primaryUnit ? `0 ${primaryUnit}` : "0";
  } else if (free > 0) {
    text = singleFree?.text || "免额度";
  }
  if (!text) return null;
  const rows = [];
  if (steps.length <= 6) {
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      if (!s) continue;
      const lbl = steps.length > 1 ? `第 ${i + 1} 步${s.account ? ` · ${s.account}` : ""}` : (s.account || "实测结果");
      const val = s.text || (s.state === "pending" ? "测算中…" : s.state === "free" ? "免额度" : fmtUnit(Number(s.amount) || 0, s.unit));
      let extra = s.detail || "";
      if (extra.length > 140) extra = extra.slice(0, 140) + "…";
      rows.push([lbl, val, extra && extra !== val ? extra : ""]);
    }
  } else {
    for (const [u, v] of nonZero) rows.push([`合计（${u}）`, fmtUnit(Number(v), u), `共 ${measured} 步已确认`]);
    if (saved > 0) rows.push(["省额/复用免扣", `${saved} 步`, ""]);
    if (pending > 0) rows.push(["待复核确认", `${pending} 步`, "正在等待上游异步结算"]);
  }
  const kind = primaryUnit === "%" ? "pct" : primaryUnit === "USD" ? "money" : "units";
  return {
    kind,
    text,
    title: pending > 0 ? "消耗测算中" : "实际消耗",
    provider: providerName || "",
    source: "模型助手网关实测",
    rows,
    metric: "arena:gateway",
    shared: !!turnQuota.approx,
    pending: pending > 0,
    confirmed: pending === 0,
    savedZero: pending === 0 && nonZero.length === 0 && saved > 0
  };
}

function readArenaTurnReceipt(tpDir, turnKey, opts = {}) {
  if (!tpDir || !/^[a-f0-9]{32}$/.test(turnKey || "")) return null;
  const statsDir = path.join(tpDir, "gateway-stats");
  const now = Date.now();
  const startedAt = Number(opts.startedAt) || 0;
  const dayKeys = [...new Set([
    ...(startedAt > 0 ? [localDayKey(startedAt - 600e3)] : [localDayKey(now - 900e3)]),
    localDayKey(now)
  ])];
  const turn = {
    at: 0, firstAt: 0, current: "", instances: new Set(), pickedNames: new Set(), calls: 0,
    officialSteps: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, total: 0,
    estInput: 0, estOutput: 0, estCacheRead: 0, estCacheWrite: 0, estReasoning: 0, estTotal: 0, hasEstimatedTokens: false,
    credits: 0, creditSteps: 0, costUsd: 0, costSteps: 0, ttfbMsTotal: 0, ttfbCount: 0, llmMs: 0, models: [],
    quotaPending: 0, quotaMeasured: 0, quotaFree: 0, quotaSaved: 0, quotaApprox: false, quotaUnits: {}, quotaSteps: [],
    otherRecords: [], verifiedTail: true
  };
  const candidates = [];
  for (const dk of dayKeys) {
    const fp = path.join(statsDir, `${dk}.jsonl`);
    const lines = readFileTailLines(fp, 524288);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      let rec;
      try { rec = JSON.parse(line); } catch { continue; }
      if (!rec || typeof rec !== "object" || Array.isArray(rec)) continue;
      const status = Number(rec.status) || 0;
      if (status < 200 || status >= 400 || !!rec.error) continue;
      const startMs = servingTsMs(rec.time);
      const durMs = Math.max(0, Number(rec.totalMs) || 0);
      const endMs = startMs + durMs;
      if (rec.quotaTurn === turnKey) {
        const legacy = !rec.usageSource || rec.usageSource === "unknown";
        const rawIn = Math.max(0, toFiniteNum(rec.inputTokens) ?? 0), rawOut = Math.max(0, toFiniteNum(rec.outputTokens) ?? 0);
        const inTok = legacy || rec.inputSource === "official" ? rawIn : 0;
        const outTok = legacy || rec.outputSource === "official" ? rawOut : 0;
        const cacheTok = Math.min(inTok, Math.max(0, toFiniteNum(rec.cachedTokens) ?? 0));
        const writeTok = Math.min(Math.max(0, inTok - cacheTok), Math.max(0, toFiniteNum(rec.cacheWriteTokens) ?? 0));
        const repTotal = Math.max(0, toFiniteNum(rec.reportedTotal) ?? 0);
        const tok = repTotal || inTok + outTok;
        const budgetTokens = repTotal || rawIn + rawOut;
        const instance = /^[a-f0-9]{32}$/.test(rec.quotaInstance || "") ? rec.quotaInstance : "";
        if (!turn.firstAt || (startMs > 0 && startMs < turn.firstAt)) turn.firstAt = startMs;
        if (endMs >= turn.at) { turn.at = endMs; if (instance) turn.current = instance; }
        if (instance && turn.instances.size < 128) turn.instances.add(instance);
        if (Array.isArray(rec.trace)) {
          for (let ti = rec.trace.length - 1; ti >= 0; ti--) {
            const tm = /\[([^\]]+)\]\s*选中\s+(.+?)(?:：(.*))?$/.exec(String(rec.trace[ti] || "").trim());
            if (tm && tm[2] && turn.pickedNames.size < 64) { turn.pickedNames.add(tm[2].trim()); break; }
          }
        }
        turn.calls += 1;
        turn.llmMs += durMs;
        if (Number(rec.ttfbMs) >= 0) { turn.ttfbMsTotal += Number(rec.ttfbMs); turn.ttfbCount += 1; }
        const mName = String(rec.model || rec.requestedModel || "").trim();
        if (mName && !turn.models.includes(mName) && turn.models.length < 8) turn.models.push(mName);
        if (tok > 0) {
          turn.officialSteps += 1;
          turn.input += Math.max(0, inTok - cacheTok - writeTok);
          turn.cacheRead += cacheTok;
          turn.cacheWrite += writeTok;
          turn.output += outTok;
          turn.reasoning += Math.max(0, toFiniteNum(rec.reasoningTokens) ?? 0);
          turn.total += tok;
        }
        if (budgetTokens > 0) {
          const rawCache = Math.min(rawIn, Math.max(0, toFiniteNum(rec.cachedTokens) ?? 0));
          const rawWrite = Math.min(Math.max(0, rawIn - rawCache), Math.max(0, toFiniteNum(rec.cacheWriteTokens) ?? 0));
          turn.estInput += Math.max(0, rawIn - rawCache - rawWrite);
          turn.estCacheRead += rawCache;
          turn.estCacheWrite += rawWrite;
          turn.estOutput += rawOut;
          turn.estReasoning += Math.max(0, toFiniteNum(rec.reasoningTokens) ?? 0);
          turn.estTotal += budgetTokens;
          if (tok <= 0 || /estimat/i.test(String(rec.usageSource || ""))) turn.hasEstimatedTokens = true;
        }
        const cr = toFiniteNum(rec.creditsUsed);
        if (cr !== null && cr >= 0) { turn.credits += cr; turn.creditSteps += 1; }
        const repUsd = rec.costSource === "official" ? toFiniteNum(rec.reportedCostUsd) : null;
        if (repUsd !== null && repUsd >= 0) { turn.costUsd += repUsd; turn.costSteps += 1; }
        accumulateTurnQuota(turn, rec);
      } else if (!startedAt || endMs >= startedAt - 5000) {
        let pickedName = "";
        if (Array.isArray(rec.trace)) {
          for (let ti = rec.trace.length - 1; ti >= 0; ti--) {
            const tm = /\[([^\]]+)\]\s*选中\s+(.+?)(?:：(.*))?$/.exec(String(rec.trace[ti] || "").trim());
            if (tm && tm[2]) { pickedName = tm[2].trim(); break; }
          }
        }
        const rawIn = Math.max(0, toFiniteNum(rec.inputTokens) ?? 0), rawOut = Math.max(0, toFiniteNum(rec.outputTokens) ?? 0);
        const repTotal = Math.max(0, toFiniteNum(rec.reportedTotal) ?? 0);
        candidates.push({
          startMs, endMs,
          quotaTurn: /^[a-f0-9]{32}$/.test(rec.quotaTurn || "") ? rec.quotaTurn : "",
          quotaInstance: /^[a-f0-9]{32}$/.test(rec.quotaInstance || "") ? rec.quotaInstance : "",
          pickedName,
          mode: arenaScopeBaseKind(rec.mode || rec.scope || ""),
          tokens: repTotal || rawIn + rawOut
        });
      }
    }
  }
  if (!turn.calls) return null;
  const winStart = (startedAt > 0 ? Math.min(startedAt, turn.firstAt || startedAt) : turn.firstAt) - 1500;
  for (const c of candidates) {
    if (c.endMs >= winStart && turn.otherRecords.length < 256) turn.otherRecords.push(c);
  }
  turn.turnQuota = summarizeTurnQuota(turn);
  return turn;
}

function findArenaTpDirForRuntime(runtime) {
  const p = parseUrlParts(runtime?.baseUrl);
  if (!p || (!p.isLoopback && !p.isPrivateLan) || runtime?.providerKey === "oc-duty") return null;
  const cached = ARENA_CACHE.data;
  const rec = recognizeProvider({
    id: String(runtime?.providerKey || "").replace(/^managed-/, ""),
    name: runtime?.providerName,
    baseUrl: runtime?.baseUrl,
    apiKey: runtime?.apiKey,
    models: runtime?.model ? [runtime.model] : [],
    arenaPorts: cached?.allPorts
  });
  if (!rec.isArena) return null;
  const ov = pickArenaOverview(cached, runtime.baseUrl);
  if (ov?._tpDir && (ov.port === p.port || ov.configuredPorts?.includes(p.port))) return { tpDir: ov._tpDir, dataRoot: ov._dataRoot, rec, matched: ov, port: p.port };
  for (const target of locateAssistantDataRoots()) {
    const dir = arenaThirdPartyDir(target.root), cfg = safeReadJson(path.join(dir, "global-api.json"));
    if (![Number(cfg?.port || (target.raw === "Arena模型助手" ? 18426 : 0)), Number(cfg?.webLanPort)].includes(p.port)) continue;
    return { tpDir: dir, dataRoot: target.root, rec, matched: null, port: p.port };
  }
  return null;
}

function readArenaTurnSummary(runtime, requestId, opts = {}) {
  if (!runtime || !requestId) return null;
  const found = findArenaTpDirForRuntime(runtime);
  if (!found?.tpDir) return null;
  const models = [...new Set([opts.effectiveModel, runtime.model].map((m) => String(m || "").trim()).filter(Boolean))];
  for (const m of models) {
    const key = quotaTurnKey(requestId, m);
    const receipt = readArenaTurnReceipt(found.tpDir, key, opts);
    if (receipt && receipt.calls > 0) return { turnKey: key, ...receipt };
  }
  return null;
}

function resolveArenaCallerBudget(tpDir, apiKey, callerUsageMap) {
  const key = String(apiKey || "").trim();
  if (!tpDir || !key.toLowerCase().startsWith("sk-arena-u-")) return null;
  const gw = safeReadJson(path.join(tpDir, "gateway.json"));
  const callers = Array.isArray(gw?.CallerKeys) ? gw.CallerKeys : Array.isArray(gw?.callerKeys) ? gw.callerKeys : [];
  if (!callers.length) return null;
  const hash = crypto.createHash("sha256").update(Buffer.from(key, "utf8")).digest("hex").toLowerCase();
  const hit = callers.find((c) => String(c?.KeyHash || c?.keyHash || "").toLowerCase() === hash);
  if (!hit) return null;
  const id = String(hit.Id || hit.id || "");
  const usage = callerUsageMap?.[id] || { daily: 0, weekly: 0, monthly: 0, requests: 0 };
  return {
    id,
    name: String(hit.Name || hit.name || "调用方密钥"),
    scope: String(hit.Scope || hit.scope || "all"),
    scopeLabel: arenaCategoryLabel(hit.Scope || hit.scope || "all"),
    disabled: !!(hit.Disabled ?? hit.disabled),
    dailyLimit: Number(hit.DailyTokens ?? hit.dailyTokens) || 0,
    weeklyLimit: Number(hit.WeeklyTokens ?? hit.weeklyTokens) || 0,
    monthlyLimit: Number(hit.MonthlyTokens ?? hit.monthlyTokens) || 0,
    dailyUsed: usage.daily || 0,
    weeklyUsed: usage.weekly || 0,
    monthlyUsed: usage.monthly || 0
  };
}

async function buildArenaOverview(target) {
  const dataRoot = target ? target.root : locateArenaDataRoot();
  const tpDir = arenaThirdPartyDir(dataRoot);
  const gApi = tpDir ? safeReadJson(path.join(tpDir, "global-api.json")) : null;
  const candidatePorts = [...new Set([gApi?.port, gApi?.webLanPort, (!target || target.raw === "Arena模型助手") ? 18426 : 0].map((p) => Number(p) || 0).filter((p) => p > 0 && p < 65536))];
  let online = false, livePort = gApi?.port || ((!target || target.raw === "Arena模型助手") ? 18426 : 0), version = "";
  for (const p of candidatePorts) {
    try {
      const res = await fetch(`http://127.0.0.1:${p}/health`, { signal: AbortSignal.timeout(1500) });
      if (res.ok) {
        const j = await res.json().catch(() => null);
        if ((j?.service === "arena-companion-global-api" || /-global-api$/i.test(String(j?.service || "")) || j?.ok === true) && ((!j?.name && (!target || target.raw === "Arena模型助手")) || !target || String(j.name).replace(/\s+/g, "").toLowerCase() === target.raw.replace(/\s+/g, "").toLowerCase())) {
          online = true;
          livePort = p;
          version = String(j?.version || "");
          break;
        }
      }
    } catch {
    }
  }
  const pools = readArenaAccountPools(tpDir, dataRoot);
  await arenaDpapiPrime(tpDir); // hark-quota-accounts-20261214: 反重力 / Kiro 加密账号库第一次读完再出概览
  const accountSets = readArenaAccountSets(tpDir, dataRoot);
  const gateway = await readArenaGatewayStats(tpDir);
  const today = gateway.daily[gateway.daily.length - 1] || { requests: 0, totalTokens: 0, costUsd: 0, errors: 0 };
  const result = {
    installed: !!(dataRoot || online),
    online,
    port: livePort,
    configuredPorts: candidatePorts,
    baseUrl: `http://127.0.0.1:${livePort}/v1`,
    version,
    pools,
    today: {
      requests: today.requests || 0,
      tokens: today.totalTokens || 0,
      costUsd: Math.round((today.costUsd || 0) * 10000) / 10000,
      errors: today.errors || 0
    },
    gateway: {
      totalRequests: gateway.totalRequests,
      totalErrors: gateway.totalErrors,
      totalTokens: gateway.totalTokens,
      inputTokens: gateway.inputTokens,
      outputTokens: gateway.outputTokens,
      cachedTokens: gateway.cachedTokens,
      totalCostUsd: gateway.totalCostUsd,
      avgTtfbMs: gateway.avgTtfbMs,
      daily: gateway.daily.map(({ byScope: _bs, ...rest }) => rest),
      hourly: gateway.hourly.map(({ byScope: _bh, ...rest }) => rest),
      reports: gateway.reports, skipped: gateway.skipped,
      scopes: gateway.scopes,
      topModels: gateway.topModels.slice(0,12)
    },
    _rawModels: gateway.topModels,
    _rawDaily: gateway.daily,
    _rawHourly: gateway.hourly,
    _callerUsage: gateway.callerUsage,
    _lastPicks: gateway.lastPicks || {},
    [quotaTurns]: gateway[quotaTurns],
    _accountSets: accountSets,
    _tpDir: tpDir,
    _dataRoot: dataRoot,
    _poolSig: arenaPoolSignature(tpDir, dataRoot),
    brand: target ? target.brand : "Arena 模型助手",
    fetchedAt: Date.now()
  };
  return result;
}

async function fetchArenaOverview(forceRefresh = false) {
  if (!forceRefresh && ARENA_CACHE.data && Date.now() - ARENA_CACHE.at < ARENA_TTL_MS) {
    return ARENA_CACHE.data;
  }
  if (ARENA_CACHE.pending) return ARENA_CACHE.pending;
  ARENA_CACHE.pending = (async () => {
    const roots = locateAssistantDataRoots();
    const list = roots.length ? await Promise.all(roots.map((r) => buildArenaOverview(r).catch(() => null))) : [await buildArenaOverview(null)];
    const all = list.filter(Boolean);
    // 主概览：优先在线的，其次 Arena 模型助手；其余助手放在 assistants 里，按端口给各自的提供商用
    const result = all.find((x) => x.online) || all[0] || await buildArenaOverview(null);
    result.assistants = all;
    result.allPorts = [...new Set(all.flatMap((x) => x.configuredPorts || []))];
    ARENA_CACHE.data = result;
    ARENA_CACHE.at = Date.now();
    return result;
  })().finally(() => { ARENA_CACHE.pending = null; });
  return ARENA_CACHE.pending;
}

// 按提供商地址的端口选出对应助手的概览
function pickArenaOverview(ov, baseUrl) {
  if (!ov || !Array.isArray(ov.assistants) || ov.assistants.length < 2) return ov;
  const p = parseUrlParts(baseUrl);
  const port = p && p.explicitPort;
  if (!port) return ov;
  return ov.assistants.find((x) => x.port === port) || ov.assistants.find((x) => (x.configuredPorts || []).includes(port)) || ov;
}

function toFiniteNum(v) {
  if (typeof v !== "number" && (typeof v !== "string" || !v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function fetchDeepSeekBalance(apiKey) {
  if (!apiKey) return { supported: true, ok: false, error: "未配置 API Key" };
  const res = await fetch("https://api.deepseek.com/user/balance", {
    headers: { Accept: "application/json", Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return { supported: true, ok: false, error: `HTTP ${res.status}` };
  const j = await res.json().catch(() => null);
  const infos = Array.isArray(j?.balance_infos) ? j.balance_infos : [];
  if (!infos.length) return { supported: true, ok: false, error: "未返回余额明细" };
  const parsed = infos.map((b) => ({
    currency: String(b?.currency || "CNY").toUpperCase(),
    total: toFiniteNum(b?.total_balance),
    free: toFiniteNum(b?.granted_balance) ?? 0,
    paid: toFiniteNum(b?.topped_up_balance) ?? 0
  })).filter((b) => b.total !== null);
  if (!parsed.length) return { supported: true, ok: false, error: "未返回有效余额" };
  const primary = parsed.find((b) => b.total > 0) || parsed.find((b) => b.currency === "CNY") || parsed[0];
  const sym = primary.currency === "USD" ? "$" : "¥";
  return {
    supported: true,
    ok: true,
    source: "DeepSeek 官方 /user/balance",
    available: j?.is_available !== false && primary.total > 0,
    currency: primary.currency,
    symbol: sym,
    remaining: primary.total,
    freeRemaining: primary.free,
    paidRemaining: primary.paid,
    currencies: parsed,
    fetchedAt: Date.now()
  };
}

async function fetchSiliconFlowBalance(baseUrl, apiKey) {
  if (!apiKey) return { supported: true, ok: false, error: "未配置 API Key" };
  const p = parseUrlParts(baseUrl);
  const origin = p ? p.origin : "https://api.siliconflow.cn";
  const res = await fetch(`${origin}/v1/user/info`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return { supported: true, ok: false, error: `HTTP ${res.status}` };
  const j = await res.json().catch(() => null);
  const d = j?.data;
  if (!d || typeof d !== "object") return { supported: true, ok: false, error: "未返回账户信息" };
  if ([d.balance, d.chargeBalance, d.totalBalance].every((v) => toFiniteNum(v) === null)) return { supported: true, ok: false, error: "未返回有效余额" };
  const free = toFiniteNum(d.balance) ?? 0;
  const paid = toFiniteNum(d.chargeBalance) ?? 0;
  const total = toFiniteNum(d.totalBalance) ?? (free + paid);
  return {
    supported: true,
    ok: true,
    source: "硅基流动 /v1/user/info",
    available: d.status !== "blocked" && total >= 0,
    currency: "CNY",
    symbol: "¥",
    remaining: total,
    freeRemaining: free,
    paidRemaining: paid,
    accountName: String(d.name || d.email || ""),
    fetchedAt: Date.now()
  };
}

async function fetchMoonshotBalance(baseUrl, apiKey) {
  if (!apiKey) return { supported: true, ok: false, error: "未配置 API Key" };
  const p = parseUrlParts(baseUrl);
  const origin = p ? p.origin : "https://api.moonshot.cn";
  const urls = [`${origin}/v1/users/me/balance`];
  if (p?.hostname === "api.kimi.com") urls.push("https://api.moonshot.cn/v1/users/me/balance");
  let lastStatus = 0;
  for (const u of urls) {
    try {
      const res = await fetch(u, {
        headers: { Accept: "application/json", Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8000)
      });
      lastStatus = res.status;
      if (!res.ok) continue;
      const j = await res.json().catch(() => null);
      const d = j?.data;
      if (!d || typeof d !== "object") continue;
      const total = toFiniteNum(d.available_balance);
      const voucher = toFiniteNum(d.voucher_balance) ?? 0;
      const cash = toFiniteNum(d.cash_balance) ?? (total !== null ? Math.max(0, total - voucher) : 0);
      if (total === null) continue;
      const isUsd = p?.hostname === "api.moonshot.ai";
      return {
        supported: true,
        ok: true,
        source: "Kimi 官方 /v1/users/me/balance",
        available: total > 0,
        currency: isUsd ? "USD" : "CNY",
        symbol: isUsd ? "$" : "¥",
        remaining: total,
        freeRemaining: Math.max(0, voucher),
        paidRemaining: Math.max(0, cash),
        fetchedAt: Date.now()
      };
    } catch {
    }
  }
  return { supported: true, ok: false, error: lastStatus ? `HTTP ${lastStatus}` : "余额接口不可达" };
}

async function fetchOpenRouterBalance(apiKey) {
  if (!apiKey) return { supported: true, ok: false, error: "未配置 API Key" };
  const headers = { Accept: "application/json", Authorization: `Bearer ${apiKey}` };
  const [keyRes, credRes] = await Promise.all([
    fetch("https://openrouter.ai/api/v1/key", { headers, signal: AbortSignal.timeout(8000) }).catch(() => null),
    fetch("https://openrouter.ai/api/v1/credits", { headers, signal: AbortSignal.timeout(8000) }).catch(() => null)
  ]);
  const keyJson = keyRes?.ok ? await keyRes.json().catch(() => null) : null;
  const credJson = credRes?.ok ? await credRes.json().catch(() => null) : null;
  const kd = keyJson?.data;
  const cd = credJson?.data;
  if (!kd && !cd) {
    return { supported: true, ok: false, error: `HTTP ${keyRes?.status || credRes?.status || "请求失败"}` };
  }
  const totalCredits = toFiniteNum(cd?.total_credits);
  const totalUsage = toFiniteNum(cd?.total_usage);
  const keyLimit = toFiniteNum(kd?.limit);
  const keyLimitRem = toFiniteNum(kd?.limit_remaining);
  const creditsRem = totalCredits !== null && totalUsage !== null ? Math.max(0, totalCredits - totalUsage) : null;
  const remaining = creditsRem !== null ? (keyLimitRem !== null ? Math.min(creditsRem, keyLimitRem) : creditsRem) : keyLimitRem;
  const total = keyLimitRem !== null && remaining === keyLimitRem ? keyLimit : null;
  const isFreeTier = kd?.is_free_tier === true;
  return {
    supported: true,
    ok: true,
    source: "OpenRouter /api/v1/key & /credits",
    available: remaining === null ? true : remaining > 0 || isFreeTier,
    currency: "USD",
    symbol: "$",
    remaining: remaining !== null ? Math.round(remaining * 10000) / 10000 : null,
    total: total !== null ? Math.round(total * 10000) / 10000 : null,
    used: totalUsage ?? toFiniteNum(kd?.usage),
    accountBalance: creditsRem,
    keyUnlimited: kd?.limit === null,
    isFreeTier,
    freeQuotaLabel: isFreeTier ? "Free Tier 免费账户层" : "Paid 已充值账户层",
    usageDaily: toFiniteNum(kd?.usage_daily),
    usageWeekly: toFiniteNum(kd?.usage_weekly),
    usageMonthly: toFiniteNum(kd?.usage_monthly),
    keyLimit,
    keyLimitRemaining: keyLimitRem,
    fetchedAt: Date.now()
  };
}

const RELAY_STATUS_CACHE = new Map();
async function fetchRelayStatusMeta(origin) {
  const hit = RELAY_STATUS_CACHE.get(origin);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.meta;
  let meta = null;
  try {
    const res = await fetch(`${origin}/api/status`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4000)
    });
    if (res.ok) {
      const j = await res.json().catch(() => null);
      const d = j?.data || j;
      if (d && typeof d === "object") {
        const quotaPerUnit = toFiniteNum(d.quota_per_unit);
        const displayType = String(d.quota_display_type || "").toUpperCase();
        const customSym = String(d.custom_currency_symbol || "").trim();
        const currency = displayType === "CNY" ? "CNY"
          : displayType === "USD" ? "USD"
          : displayType === "CUSTOM" ? customSym
          : d.display_in_currency === true ? "USD" : "";
        const symbol = displayType === "CNY" ? "¥"
          : displayType === "USD" ? "$"
          : displayType === "CUSTOM" && customSym ? customSym
          : currency === "USD" ? "$" : "";
        meta = {
          quotaPerUnit: quotaPerUnit > 0 ? quotaPerUnit : null,
          currency,
          symbol
        };
      }
    }
  } catch {
  }
  RELAY_STATUS_CACHE.set(origin, { at: Date.now(), meta });
  return meta;
}

// One API / New API / One Hub 等中转站在令牌设为「无限额度」时，
// /v1/dashboard/billing/subscription 会硬编码返回 hard_limit_usd = 100000000 (1e8) 哨兵值，并非账户真实余额。
function isRelayUnlimitedSentinelLimit(limit) {
  const n = toFiniteNum(limit);
  return n !== null && n >= 1e7;
}

async function fetchCompatibleRelayBilling(baseUrl, apiKey) {
  if (!apiKey) return { supported: false, ok: false, error: "未配置密钥" };
  const p = parseUrlParts(baseUrl);
  if (!p) return { supported: false, ok: false };
  const headers = { Accept: "application/json", Authorization: `Bearer ${apiKey}` };
  let subUnlimitedFallback = null;
  try {
    const subRes = await fetch(`${p.origin}/v1/dashboard/billing/subscription`, { headers, signal: AbortSignal.timeout(5000) });
    if (subRes.ok) {
      const sub = await subRes.json().catch(() => null);
      const limit = toFiniteNum(sub?.hard_limit_usd ?? sub?.system_hard_limit_usd ?? sub?.soft_limit_usd);
      const subIsUnlimited = sub?.unlimited === true || sub?.unlimited_quota === true || isRelayUnlimitedSentinelLimit(limit);
      if (subIsUnlimited || (limit !== null && limit > 0)) {
        const end = new Date();
        const start = new Date(end.getTime() - 90 * 86400 * 1000);
        const fmt = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
        let used = null;
        try {
          const uRes = await fetch(`${p.origin}/v1/dashboard/billing/usage?start_date=${fmt(start)}&end_date=${fmt(new Date(end.getTime() + 86400 * 1000))}`, { headers, signal: AbortSignal.timeout(5000) });
          if (uRes.ok) {
            const uj = await uRes.json().catch(() => null);
            if (toFiniteNum(uj?.total_usage) !== null) used = Number(uj.total_usage) / 100;
          }
        } catch {
        }
        if (subIsUnlimited) {
          // 命中令牌无上限/1e8 哨兵：不直接显示 $100000000，先继续探测 /api/usage/token 核实真实令牌限额与已用。
          subUnlimitedFallback = { used: used !== null ? Math.round(used * 10000) / 10000 : null };
        } else {
          if (used === null) throw new Error("未返回账单用量");
          const rem = Math.max(0, limit - used);
          return {
            supported: true,
            ok: true,
            source: `${p.hostname} /v1/dashboard/billing`,
            available: rem > 0,
            currency: "USD",
            symbol: "$",
            remaining: Math.round(rem * 1000) / 1000,
            total: Math.round(limit * 1000) / 1000,
            used: Math.round(used * 1000) / 1000,
            unlimited: false,
            fetchedAt: Date.now()
          };
        }
      }
    }
  } catch {
  }
  try {
    const tokRes = await fetch(`${p.origin}/api/usage/token/`, { headers, signal: AbortSignal.timeout(4500) });
    if (tokRes.ok) {
      const tj = await tokRes.json().catch(() => null);
      const d = tj?.data || tj;
      const availRaw = toFiniteNum(d?.total_available);
      const usedRaw = toFiniteNum(d?.total_used);
      const grantRaw = toFiniteNum(d?.total_granted);
      if (d?.unlimited_quota === true || availRaw !== null || (grantRaw !== null && usedRaw !== null)) {
        // 优先使用接口声明的 quota_per_unit；缺失时读取同站公开 /api/status 的官方换算率，不按数字大小猜单位。
        let perDollar = toFiniteNum(d?.quota_per_unit);
        let statusMeta = null;
        if (!(perDollar > 0)) {
          statusMeta = await fetchRelayStatusMeta(p.origin);
          if (statusMeta?.quotaPerUnit > 0) perDollar = statusMeta.quotaPerUnit;
        }
        const scale = perDollar > 0 ? perDollar : 1;
        const rawCurr = String(d?.currency || "").toUpperCase();
        const currency = rawCurr || statusMeta?.currency || (perDollar > 0 ? "USD" : "");
        const symbol = rawCurr === "USD" ? "$"
          : rawCurr === "CNY" ? "¥"
          : statusMeta?.symbol || (currency === "USD" ? "$" : currency === "CNY" ? "¥" : currency ? `${currency} ` : "额度 ");
        const used = usedRaw !== null ? usedRaw / scale : null;
        const rem = availRaw !== null ? availRaw / scale : grantRaw !== null && usedRaw !== null ? Math.max(0, grantRaw - usedRaw) / scale : null;
        const tot = grantRaw !== null ? grantRaw / scale : rem !== null && used !== null ? rem + used : null;
        const keyUnlimited = d?.unlimited_quota === true || d?.unlimited === true || isRelayUnlimitedSentinelLimit(rem) || isRelayUnlimitedSentinelLimit(tot);
        if (keyUnlimited) {
          const finalUsed = used !== null ? Math.round(used * 10000) / 10000 : (subUnlimitedFallback?.used ?? null);
          return {
            supported: true,
            ok: true,
            source: `${p.hostname} /api/usage/token`,
            available: true,
            currency: currency || "USD",
            symbol: symbol || "$",
            remaining: null,
            total: null,
            used: finalUsed,
            keyUnlimited: true,
            fetchedAt: Date.now()
          };
        }
        return {
          supported: true,
          ok: true,
          source: `${p.hostname} /api/usage/token`,
          available: rem > 0,
          currency: currency || "QUOTA",
          symbol,
          remaining: rem !== null ? Math.round(rem * 10000) / 10000 : null,
          total: tot !== null ? Math.round(tot * 10000) / 10000 : null,
          used: used !== null ? Math.round(used * 10000) / 10000 : null,
          unlimited: false,
          fetchedAt: Date.now()
        };
      }
    }
  } catch {
  }
  if (subUnlimitedFallback) {
    return {
      supported: true,
      ok: true,
      source: `${p.hostname} /v1/dashboard/billing`,
      available: true,
      currency: "USD",
      symbol: "$",
      remaining: null,
      total: null,
      used: subUnlimitedFallback.used,
      keyUnlimited: true,
      fetchedAt: Date.now()
    };
  }
  return { supported: false, ok: false };
}

async function fetchArenaProviderQuota(provider, apiKey, arenaOverview) {
  const ov = pickArenaOverview(arenaOverview || await fetchArenaOverview(false), provider.baseUrl);
  const p = parseUrlParts(provider.baseUrl);
  let online = ov.online;
  let version = ov.version;
  if (p && p.explicitPort && p.explicitPort !== ov.port) {
    try {
      const hr = await fetch(`${p.origin}/health`, { signal: AbortSignal.timeout(1500) });
      if (hr.ok) {
        const hj = await hr.json().catch(() => null);
        if (hj?.service === "arena-companion-global-api" || hj?.ok === true) {
          online = true;
          version = String(hj?.version || version);
        }
      }
    } catch {
    }
  }
  const rec = recognizeProvider({
    id: provider.id, // allde-nosuffix-dot-20261215: builtin-workbuddy-cn / -intl、builtin-qoder-cn / -global 按 ID 定区域
    baseUrl: provider.baseUrl,
    apiKey,
    name: provider.name,
    models: provider.models,
    arenaPorts: ov.configuredPorts,
    arenaConfirmed: true
  });
  const baseKind = rec.arenaBaseKind || "all";
  const scopedPool = baseKind && baseKind !== "all" ? ov.pools.find((x) => x.kind === baseKind) : null;
  const callerBudget = resolveArenaCallerBudget(ov._tpDir, apiKey, ov._callerUsage);

  let scopedGateway = null;
  if (baseKind && baseKind !== "all" && baseKind !== "caller" && Array.isArray(ov._rawDaily)) {
    const daily = ov._rawDaily.map((d) => {
      const s = d.byScope?.[baseKind];
      return {
        date: d.date,
        requests: s?.requests || 0,
        errors: s?.errors || 0,
        inputTokens: s?.inputTokens || 0,
        outputTokens: s?.outputTokens || 0,
        cachedTokens: s?.cachedTokens || 0,
        totalTokens: s?.totalTokens || 0,
        costUsd: Math.round((s?.costUsd || 0) * 10000) / 10000
      };
    });
    const sum = ov.gateway.scopes.find((s) => s.scope === baseKind);
    scopedGateway = {
      scope: baseKind,
      label: arenaCategoryLabel(rec.arenaKind),
      requests: sum?.requests || 0,
      errors: sum?.errors || 0,
      tokens: sum?.tokens || 0,
      inputTokens: sum?.inputTokens || 0, outputTokens: sum?.outputTokens || 0, cachedTokens: sum?.cachedTokens || 0,
      hourly: ov._rawHourly.map(h=>({hour:h.hour,requests:h.byScope?.[baseKind]?.requests||0,tokens:h.byScope?.[baseKind]?.tokens||0})),
      topModels: ov._rawModels.filter(m=>m.scope===baseKind).slice(0,12),
      costUsd: Math.round((sum?.costUsd || 0) * 10000) / 10000,
      daily
    };
  }

  return {
    supported: true,
    ok: true,
    mode: "arena",
    source: `Arena 模型助手${version ? " " + version : ""}`,
    online,
    port: p?.explicitPort || ov.port,
    version,
    arenaKind: rec.arenaKind,
    arenaKindLabel: rec.arenaKindLabel,
    scopedPool: scopedPool || null,
    pools: ov.pools,
    lastPicks: ov._lastPicks || {},
    [quotaTurns]: ov[quotaTurns],
    [quotaTpDir]: ov._tpDir || "",
    [quotaRouteFile]: p?.isLoopback && ov._tpDir && (p.port === ov.port || ov.configuredPorts?.includes(p.port)) ? path.join(ov._tpDir, "allde-session-routes.json") : "",
    accountSets: ov._accountSets || {}, // hark-quota-accounts-20261214
    arenaBaseKind: baseKind,
    region: String(OC_ARENA_CATEGORY_META[rec.arenaKind]?.region || ""),
    callerBudget,
    scopedGateway,
    today: scopedGateway ? {
      requests: scopedGateway.daily.at(-1)?.requests || 0,
      tokens: scopedGateway.daily.at(-1)?.totalTokens || 0
    } : ov.today,
    fetchedAt: Date.now()
  };
}

async function fetchProviderQuota(provider, apiKey, options = {}) {
  const arenaOv = options.arenaOverview || await fetchArenaOverview(false);
  const rec = recognizeProvider({
    id: provider?.id,
    baseUrl: provider?.baseUrl,
    apiKey,
    name: provider?.name,
    source: provider?.source,
    models: provider?.models,
    arenaPorts: arenaOv.allPorts || arenaOv.configuredPorts
  });
  const cacheKey = quotaCacheKey(provider, rec, apiKey);
  if (!options.force && QUOTA_CACHE.has(cacheKey)) {
    const hit = QUOTA_CACHE.get(cacheKey);
    if (Date.now() - hit.at < (rec.isArena ? 4000 : QUOTA_TTL_MS)) return { recognition: rec, quota: hit.quota };
  }

  let quota = null;
  if (rec.isArena) {
    quota = await fetchArenaProviderQuota(provider, apiKey, arenaOv);
  } else if (options.allowNetwork !== false) {
    try {
      if (rec.quotaMode === "deepseek") {
        quota = await fetchDeepSeekBalance(apiKey);
      } else if (rec.quotaMode === "siliconflow") {
        quota = await fetchSiliconFlowBalance(provider.baseUrl, apiKey);
      } else if (rec.quotaMode === "moonshot") {
        quota = await fetchMoonshotBalance(provider.baseUrl, apiKey);
      } else if (rec.quotaMode === "openrouter") {
        quota = await fetchOpenRouterBalance(apiKey);
      } else if (rec.quotaMode === "openai-billing" && (rec.id === "aihubmix" || options.probeRelay === true)) {
        quota = await fetchCompatibleRelayBilling(provider.baseUrl, apiKey);
      }
    } catch (err) {
      quota = { supported: true, ok: false, error: String(err?.message || err).slice(0, 120) };
    }
  }

  if (quota) {
    QUOTA_CACHE.set(cacheKey, { at: Date.now(), quota, arena: !!rec.isArena, sig: urlSignature(provider?.baseUrl || "") });
    emitProviderQuotaChanged("quota");
  }
  return { recognition: rec, quota };
}

function quotaCacheKey(provider, rec, apiKey) {
  return quotaDigest(JSON.stringify([provider?.id, provider?.baseUrl, rec.id, rec.arenaKind, apiKey || ""]));
}

function getCachedProviderInsight(provider, apiKey, arenaOverview) {
  const rec = recognizeProvider({
    id: provider?.id,
    baseUrl: provider?.baseUrl,
    apiKey,
    name: provider?.name,
    source: provider?.source,
    models: provider?.models,
    arenaPorts: arenaOverview?.allPorts || arenaOverview?.configuredPorts
  });
  const cacheKey = quotaCacheKey(provider, rec, apiKey);
  const hit = QUOTA_CACHE.get(cacheKey);
  const usage = buildUsageViewForSignature(provider?.baseUrl);
  return {
    recognition: rec,
    quota: hit ? hit.quota : null,
    usage
  };
}

function sanitizeArenaOverviewForUi(ov) {
  if (!ov || typeof ov !== "object") return null;
  const { _rawModels: _models, _rawDaily: _a, _rawHourly: _b, _callerUsage: _c, _tpDir: _d, _lastPicks: _lp, _accountSets: _as, assistants, ...clean } = ov;
  if (Array.isArray(assistants)) clean.assistants = assistants.map((x) => { const { _rawModels: _models, _rawDaily: _e, _rawHourly: _f, _callerUsage: _g, _tpDir: _h, _lastPicks: _lp2, _accountSets: _as2, assistants: _i, ...c } = x; return c; });
  return clean;
}

function clearAllDeUsageLedger(baseUrl) {
  const ledger = loadUsageLedger(true);
  if (baseUrl) {
    const sig = urlSignature(baseUrl);
    if (sig && ledger.byUrl[sig]) delete ledger.byUrl[sig];
  } else {
    ledger.byUrl = {};
    ledger.providers = {};
  }
  ledger.updatedAt = Date.now();
  flushUsageLedgerSync();
}

// hark-quota-chip-20261214: 对话输入框右下角「额度」指示用的精简视图（纯数据，不含 HTML）。
// 形式按提供商类型选：有限额（Codex 百分比窗口 / 模型助手分类号池 / 调用方预算 / 有总额的中转）→ limit 进度条；
// 纯充值（DeepSeek、硅基流动、Kimi）→ balance 余额（含赠金）；模型助手未分类 → pool 号池；不限额/免费层 → free；没有额度信息 → null（不显示）。
// 颜色阈值与 provider-insights-ui 的 ocToneByRatio 相同：≤10% err，≤25% warn，其余 ok。
function quotaToneByRatio(r) {
  if (r === null || r === void 0 || !Number.isFinite(r)) return "";
  if (r <= 0.1) return "err";
  if (r <= 0.25) return "warn";
  return "ok";
}
function quotaClamp01(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : null;
}
function quotaPct(r) {
  return r === null || r === void 0 ? "—" : agPctText(r);
}
function quotaFmtNum(n) {
  const v = Number(n) || 0;
  if (v >= 1e9) return (v / 1e9).toFixed(2).replace(/\.00$/, "") + "B";
  if (v >= 1e6) return (v / 1e6).toFixed(2).replace(/\.00$/, "") + "M";
  if (v >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return String(Math.round(v));
}
function quotaFmtMoney(v, sym) {
  if (v === null || v === void 0 || !Number.isFinite(Number(v))) return "—";
  const n = Number(v), s = sym || "¥";
  if (n > 0 && n < 0.0001) return `<${s}0.0001`;
  const dec = Math.abs(n) > 0 && Math.abs(n) < 0.1 ? 4 : 2;
  return s + n.toFixed(dec);
}
function quotaWindowLabel(min) {
  const m = Number(min) || 0;
  if (!m) return "";
  if (m % 10080 === 0) return m === 10080 ? "每周" : `${m / 10080} 周`;
  if (m % 1440 === 0) return m === 1440 ? "每日" : `${m / 1440} 天`;
  if (m % 60 === 0) return `${m / 60} 小时`;
  return `${m} 分钟`;
}
function quotaFmtTime(ts) {
  const t = Number(ts);
  if (!Number.isFinite(t) || t <= 0) return "";
  const d = new Date(t), now = new Date();
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return d.toDateString() === now.toDateString() ? hm : `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hm}`;
}

function quotaFmtAmt(n) {
  const v = Number(n) || 0;
  if (v > 0 && v < 0.01) return v < 0.0001 ? "<0.0001" : String(+v.toFixed(4));
  if (Math.abs(v) >= 1e5) return quotaFmtNum(v);
  return String(Math.round(v * 100) / 100);
}
// 只认明确的数量或上限减去已用量。百分比的基数随套餐、周期而变，不反推数量。
function quotaWindowAmount(w) {
  const tokens = toFiniteNum(w.remaining_tokens ?? w.remainingTokens);
  const cap = toFiniteNum(w.limit_tokens ?? w.limitTokens);
  const tokenUnit = tokens !== null || cap !== null;
  const total = tokenUnit ? cap : toFiniteNum(w.limit ?? w.total ?? w.limit_amount);
  const used = tokenUnit ? toFiniteNum(w.used_tokens ?? w.usedTokens) : toFiniteNum(w.used_amount ?? w.usedAmount);
  const left = tokenUnit ? tokens : toFiniteNum(w.remain ?? w.remaining ?? w.remaining_amount ?? w.remainingAmount);
  const remain = left ?? (total > 0 && used !== null && used >= 0 ? Math.max(0, total - used) : null);
  const unit = tokenUnit ? "tok" : String(w.unit || "额度").trim().slice(0, 16);
  return remain !== null && remain >= 0 && !/^(%|percent|percentage|比例|百分比)$/i.test(unit) ? { remain, total, unit } : null;
}
function codexWinRow(w) {
  const windowMin = Number(w.windowMin) || 0;
  const label = quotaWindowLabel(windowMin) || w.label || ({ primary: "短周期", secondary: "长周期" })[w.kind] || "用量";
  const amount = quotaWindowAmount(w);
  const used = toFiniteNum(w.used);
  const r = amount?.total > 0 ? quotaClamp01(amount.remain / amount.total) : used !== null ? quotaClamp01(1 - used / 100) : null;
  const row = amount ? arenaAmountRow(label, amount.remain, amount.total, amount.unit, w.resetAt) : null;
  const value = row ? row.value + (r === null ? "" : ` · ${quotaPct(r)}`) : `剩余 ${quotaPct(r)}`;
  return { ...row, label, windowMin, value, ratio: r, tone: quotaToneByRatio(r), sub: w.resetAt > Date.now() ? `${quotaFmtTime(w.resetAt)} 重置` : "" };
}
function codexWindowRows(rl) {
  const wins = [];
  if (!rl) return wins;
  for (const [slot, fallback] of [["primary", "短周期"], ["secondary", "长周期"]]) {
    const raw = rl[`${slot}UsedPct`];
    if (rl[`${slot}ResetAt`] > 0 && rl[`${slot}ResetAt`] <= Date.now()) continue;
    const remainingTokens = rl[`${slot}RemainingTokens`];
    if (toFiniteNum(raw) === null && toFiniteNum(remainingTokens) === null) continue;
    wins.push(codexWinRow({ windowMin: rl[`${slot}WindowMin`], label: fallback, used: raw, resetAt: rl[`${slot}ResetAt`], remainingTokens, limitTokens: rl[`${slot}LimitTokens`] }));
  }
  return wins;
}

// 号池一行：按类型给不同的可视化——meter 进度条、accounts 分段方块、count 只有数字；GPT2API 附各功能剩余次数
function poolRow(p) {
  const type = p.type || (quotaClamp01(p.ratio) !== null ? "meter" : "count");
  const row = { label: String(p.label || p.kind || "号池"), kind: String(p.kind || ""), type, tone: "", sub: String(p.badge || "") };
  if (type === "accounts") {
    const seg = p.segments || { ok: Number(p.remain) || 0, warn: 0, err: Math.max(0, (Number(p.total) || 0) - (Number(p.remain) || 0)), off: 0 };
    row.value = `${p.remain}/${p.total} 可用`;
    row.tone = p.remain > 0 ? (seg.err || seg.warn ? "warn" : "ok") : "err";
    if ((Number(p.total) || 0) <= 40) row.segments = { ok: seg.ok || 0, warn: seg.warn || 0, err: seg.err || 0, off: seg.off || 0 };
    else { row.ratio = quotaClamp01(p.ratio); }
    if (p.amount) row.value = `${p.amount} · ${row.value}`;
    if (Array.isArray(p.features) && p.features.length) row.chips = p.features.slice(0, 6).map((f) => ({ label: f.label, value: String(f.value) }));
    if (p.nextRestoreAt) row.sub = [row.sub, `${quotaFmtTime(p.nextRestoreAt)} 刷新`].filter(Boolean).join(" · ");
  } else if (type === "count") {
    row.value = `${p.remain}${p.total && p.total !== p.remain ? ` / ${p.total}` : ""} ${p.unit || ""}`.trim();
    row.tone = p.remain > 0 ? (p.used ? "warn" : "ok") : "err";
  } else {
    const r = quotaClamp01(p.ratio);
    row.value = `${quotaFmtAmt(p.remain)} / ${quotaFmtAmt(p.total)} ${p.unit || ""}`.trim();
    row.ratio = r;
    row.tone = quotaToneByRatio(r);
  }
  if (!row.chips && Array.isArray(p.features) && p.features.length) row.chips = p.features.slice(0, 6).map((f) => ({ label: f.label, value: String(f.value) }));
  return row;
}

// 整体号池（模型助手所有分类）：对话外状态栏、以及当前模型没有实际额度时的对话内指示
function buildArenaPoolSummary(pools) {
  const list = Array.isArray(pools) ? pools : [];
  const live = list.filter((p) => Number(p.remain) > 0).length;
  return {
    kind: "pool", ratio: null, tone: list.length && !live ? "err" : "",
    label: `号池 ${live}/${list.length}`, headline: `${live} / ${list.length}`, caption: "个号池可用",
    title: "模型助手号池", rows: list.map(poolRow)
  };
}
function buildArenaPoolView(ov) {
  if (!ov || !Array.isArray(ov.pools) || !ov.pools.length) return null;
  const today = ov.today || {};
  return {
    ...buildArenaPoolSummary(ov.pools),
    providerName: String(ov.brand || "Arena 模型助手"),
    source: `${ov.brand || "Arena 模型助手"}${ov.version ? " " + ov.version : ""}`,
    status: ov.online ? `网关在线 :${ov.port}` : "网关离线",
    footer: `今日 ${today.requests || 0} 次 · ${quotaFmtNum(today.tokens || 0)} tok`,
    online: !!ov.online,
    fetchedAt: ov.fetchedAt || Date.now()
  };
}

// hark-quota-serving-20261214: 「服务账号」视图——额度指示显示实际会服务所选模型的那个账号 / 密钥的额度。
// 推断依据（都是模型助手自己的规则或记录，不猜）：
//   GPT2API · Codex 模型：ChatGpt2ApiDotClient.SelectDotAccessToken——非免费模型先选「启用 + API 开 + 未冷却 + Codex 通道未限额」里套餐最高的（同级 codex 来源优先，其次有 refresh_token），
//     没有付费号才轮询全部可用号；同一对话 30 分钟内粘在上次的账号（cache-affinity）。显示该账号记录的 Codex 用量窗口（5 小时 / 每周…已用百分比、重置时间）。
//   WorkBuddy：网关追踪 gateway-stats 里最近一次「[WorkBuddy] 选中 X」对上的账号（同一对话 30 分钟粘性，其余轮换）；只剩一个可用号时就是它。
//   灵犀 / infinall：只剩一个可用号时就是它；多个时取最近使用（last_used）的账号，并写明是「最近使用」。
//   hark-quota-accounts-20261214: 反重力 / Kiro / AWS / Hark / Qoder / 豆包 / Gemini 读模型助手账号库里的单号额度（buildArenaAccountView），不再显示号池数字；
//     官方反代 / Dia / Duck / Sesame 没有账号额度数据，隐藏。
// hark-quota-lean-20261214: 视图只带实际额度——title（账号）+ rows（各窗口 / 积分 / 余额）；不再生成依据说明、号池参考行、备用号、粘性提示、网关状态 / 版本 / 今日次数页脚。
//   有 rows 时详情不再另画大号数字（避免同一窗口显示两次）；只有 headline 没有 rows 的（无限 / Free / 无可用账号）才画大号数字。对上号池却没有实际额度数据时返回 null（隐藏）。
// allde-gx-quota-20261215: gx/ 前缀模型（模型助手 GPT 模式，HasExplicitGxPrefix：gx/、gx:、gx-；这里另认全角 gx：）属于 GPT2API 号池
const ARENA_EXTRA_MODEL_PREFIXES = [["gpt：", "chatgpt2api"], ["gpt:", "chatgpt2api"], ["gx/", "chatgpt2api"], ["gx:", "chatgpt2api"], ["gx：", "chatgpt2api"]];
function arenaPoolKindForModel(model) {
  const k = detectArenaModelPrefixKind(model);
  if (k) {
    const base = arenaScopeBaseKind(k);
    return base === "gemini" ? "antigravity" : base;
  }
  const low = String(model || "").trim().toLowerCase();
  if (/^(?:gemini\s*[：:]|gemini\/|gemini-web\/|antigravity-gemini\/|反重力\s*gemini\s*[：:])/i.test(low)) return "antigravity";
  for (const [p, kind] of ARENA_EXTRA_MODEL_PREFIXES) if (low.startsWith(p)) return kind;
  return "";
}
function isCodexModelId(model) {
  return /(^|[/:：\s])codex\//i.test(String(model || ""));
}
// hark-quota-adapt-20261215: 按所选模型分通道（与模型助手 ChatGpt2ApiStore 的前缀剥离 / 路由一致）：
//   dot/（ChatGPT Dot：）→ dot；codex/（Codex：、codex-aeon/）→ codex；名字带 image 的 → image（生图）；其余网页模型 → web。
//   之前只认 codex/，dot/ 模型落到「号池」视图，显示的是账号数 + 网页功能次数（用户截图「可用账号 2/2 · 生图 240 …」）。
function gptModelChannel(model) {
  let m = String(model || "").trim();
  for (let i = 0; i < 3; i++) { const t = m.replace(/^(?:(?:gpt|chatgpt|gpt2api)\s*[：:]|(?:chatgpt2api|gpt2api)\/)\s*/i, "").trim(); if (t === m) break; m = t; }
  const low = m.toLowerCase();
  // allde-gx-quota-20261215: gx/<id>（gx/、gx:、gx：、gx-，大小写不限）在模型助手里由 NormalizeGxModelRoute 改写成 codex/<id> 或 dot/<id>，
  //   走同一个 GPT2API 号池、同一份 Codex 用量窗口（codex_rate_limits）→ 按 Codex 显示额度 / 求本轮消耗。gx 的 Dot 归属看模型助手的上游目录，这里不猜，按 codex 口径（不按 Dot 套餐过滤）
  let r = /^gx\s*(?:\/|[：:]|-)\s*/i.exec(low);
  if (r) return { ch: "codex", id: low.slice(r[0].length).trim(), gx: true };
  r = /^(chatgpt dot\s*[：:]|dot\/|dot:)\s*/i.exec(low);
  if (r) return { ch: "dot", id: low.slice(r[0].length).trim() };
  r = /^(codex-aeon\/|codex\s*[：:]|codex\/)\s*/i.exec(low);
  if (r) return { ch: "codex", id: low.slice(r[0].length).trim() };
  if (isCodexModelId(low)) return { ch: "codex", id: low.replace(/^.*?codex\//i, "").trim() };
  if (/image|dall-?e/i.test(low)) return { ch: "image", id: low };
  return { ch: "web", id: low };
}
// ChatGpt2ApiDotClient.IsFreeTierDotModel
function gptIsFreeTierModel(id) {
  return /^(gpt-6-luna|gpt-5\.6-luna)$/.test(String(id || "").trim().toLowerCase());
}
function gptCodexSourceRank(m) {
  return m.source === "codex" ? 2 : m.hasRefresh ? 1 : 0;
}
// 固定格式「MM-dd HH:mm」（额度用完的重置时间总带日期，避免跨天看错）
function quotaFmtFull(ts) {
  const t = Number(ts);
  if (!Number.isFinite(t) || t <= 0) return "";
  const d = new Date(t);
  return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
// 「额度用完 · MM-dd HH:mm 重置」；重置时间未知（模型助手 reset_known=false / 没给时间）时写明
function quotaExhaustedText(resetAt, known = true) {
  return Number(resetAt) > Date.now() && known !== false ? `额度用完 · ${quotaFmtFull(resetAt)} 重置` : "额度用完 · 重置时间未知";
}
// hark-chat-quota-20261215: 真正的短时限流统一「限流 · 剩 N 秒 / 分 / 小时」（同模型助手 QuotaExhaustRules.RateText 的口径），不写成冷却
function quotaSpanText(ms) {
  const sec = Math.max(1, Math.ceil(Number(ms) / 1000));
  if (sec < 60) return `${sec} 秒`;
  const min = Math.ceil(sec / 60);
  if (min < 60) return `${min} 分`;
  const h = Math.floor(min / 60), mm = min % 60;
  return h < 48 ? (mm ? `${h} 小时 ${mm} 分` : `${h} 小时`) : `${Math.round(h / 24)} 天`;
}
function quotaRateText(until) {
  const left = Number(until) - Date.now();
  return left > 0 ? `限流 · 剩 ${quotaSpanText(left)}` : "限流";
}
function quotaExhaustedRow(label, resetAt, known = true, sub = "") {
  return { label, value: quotaExhaustedText(resetAt, known), ratio: 0, tone: "err", sub };
}
// 一个 GPT 账号的 Codex 用量状态（Dot 与 Codex 同一份额度，ChatGpt2ApiRuntime.Quota dot-shared-quota）：
//   过期窗口等待新快照，不能将旧值改写成满额。
//   额度用完 = 某窗口已用 ≥ 99.95% 且未到重置（ExhaustedUntilUtc：取这些窗口里最晚的重置），或 Codex 通道被记为额度用完（limit_codex_kind=quota）；
//   Codex 通道其它限制（上游限流）/ 整号「限流」冷却 = 暂时不可用（只挡 codex/，dot-any-quota 起 Dot 不看）。
function gptCodexState(m, ch) {
  const now = Date.now();
  const all = m?.codexWin?.wins || [];
  const wins = all.filter((w) => !w.resetAt || w.resetAt > now);
  const expired = wins.length < all.length;
  let exUntil = 0;
  for (const w of wins) if (w.used >= 99.95 && w.resetAt > now) exUntil = Math.max(exUntil, w.resetAt);
  let known = true;
  const channelUntil = m.codexLimitedUntil > now ? m.codexLimitedUntil : 0;
  const chanQuota = channelUntil && /quota/i.test(m.codexLimitKind || "");
  if (chanQuota) { if (m.codexLimitedUntil > exUntil) { exUntil = m.codexLimitedUntil; known = m.codexResetKnown !== false; } }
  const exhausted = exUntil > 0 || wins.some((w) => (quotaWindowAmount(w)?.remain ?? (100 - w.used)) <= 0);
  // allde-nosuffix-dot-20261215: dot/ 与 codex/ 是同一通道（Codex 用量），状态一律按 Codex 口径，不再给 Dot 单独一套
  const accountCooling = m.cooling && (!m.restoreAt || m.restoreAt > now);
  const coolUntil = !exhausted ? (channelUntil || (accountCooling ? (m.restoreAt || 0) : 0)) : 0;
  const cooling = !exhausted && (!!channelUntil || !!accountCooling);
  const main = primaryQuotaRow(wins.map(codexWinRow));
  const missing = m.codexReadError ? "用量读取失败" : m.refreshIssue || (expired ? "重置待刷新" : m.invalidCodexWindows ? "窗口无效" : m.codexCredits ? "仅有额外积分" : m.profileAt ? "未返回窗口" : "用量未同步");
  return { wins, expired, missing, exhausted, exUntil, known, cooling, coolUntil, remain: exhausted ? 0 : main?.ratio ?? null };
}
function quotaPeriodMinutes(row) {
  if (!row) return Infinity;
  if (row.windowMin > 0) return row.windowMin;
  const label = String(row.label || "");
  const m = /([\d.]+)\s*(小时|分钟|天|周|h|m|d|w)/i.exec(label);
  if (m) return +m[1] * (/小时|h/i.test(m[2]) ? 60 : /天|d/i.test(m[2]) ? 1440 : /周|w/i.test(m[2]) ? 10080 : 1);
  return /短周期|会话/.test(label) ? 1 : /每日|daily/i.test(label) ? 1440 : /每周|weekly/i.test(label) ? 10080 : /每月|monthly/i.test(label) ? 43200 : Infinity;
}
function primaryQuotaRow(rows) {
  const valid = rows.filter((r) => Number.isFinite(r.remain) || Number.isFinite(r.ratio));
  if (!valid.length) return null;
  // 全组同单位才可比较；混合组不能两两使用不同的排序规则。相等时选短窗口。
  const comparable = valid.every((r) => Number.isFinite(r.remain) && r.unit && r.unit !== "%" && r.unit === valid[0].unit && !r.projected);
  return valid.reduce((a, b) => comparable && a.remain !== b.remain ? (a.remain < b.remain ? a : b) : quotaPeriodMinutes(b) < quotaPeriodMinutes(a) ? b : a);
}
function quotaRowText(row) {
  return Number.isFinite(row?.remain) && row.unit !== "%" ? `${quotaFmtAmt(row.remain)} ${row.unit}` : quotaPct(row?.ratio);
}
function gptCreditsText(m) {
  const c = m.codexCredits;
  if (!c) return "";
  return c.unlimited ? "额外积分 无限" : `额外积分 ${quotaFmtAmt(c.balance)}`;
}
function gptCodexAccountRow(m, st) {
  const label = `${m.effPlan} · ${m.name}`;
  // allde-nosuffix-dot-20261215: 额度用完的号也列出 5 小时 / 每周窗口（小字），与有额度的号同一行式
  const rows = st.wins.map(codexWinRow);
  if (st.exhausted) return quotaExhaustedRow(label, st.exUntil, st.known, [rows.map((r) => `${r.label} ${quotaRowText(r)}`).join(" · "), gptCreditsText(m)].filter(Boolean).join(" · "));
  const worst = primaryQuotaRow(rows);
  const parts = [];
  if (st.cooling) parts.push(st.coolUntil ? quotaRateText(st.coolUntil) : "限流");
  if (worst && worst.sub) parts.push(`${worst.label} ${worst.sub}`);
  const cr = gptCreditsText(m); if (cr) parts.push(cr);
  return {
    label, value: rows.length ? rows.map((x) => `${x.label} ${quotaRowText(x)}`).join(" · ") : st.missing,
    ratio: worst ? worst.ratio : null, tone: st.cooling ? "warn" : worst ? worst.tone : "", sub: parts.join(" · ")
  };
}
// Dot / Codex 模型：显示 Codex 用量窗口（5 小时 / 每周，免费号 30 天）的剩余与重置时间，以及额外积分。
//   候选账号同模型助手选号的硬条件：禁用 / 异常不用（API 关的号读取时已排除）；Dot 非免费模型要 Go 及以上套餐（IsDotPlanSuitable），codex/ 不限套餐（无付费号时 GetTextAccessToken 兜底）。
//   主数字 = 这些候选账号「还剩的额度」：各号卡脖子窗口的剩余百分比取平均，额度用完的号按 0 计——
//   模型助手在号之间自动换，单看某一个号的百分比会在换号时跳变，平均剩余只有全部用完才到 0。dot/ 与 codex/ 同一显示（allde-nosuffix-dot-20261215）。
//   标题写「有额度 x/y 号」；额度用完的号显示「额度用完 · MM-dd HH:mm 重置」，不算进有额度的号。
function gptCodexPoolView(sp, ctx, chInfo) {
  const members = Array.isArray(sp.members) ? sp.members : [];
  if (!members.length) return null;
  // allde-nosuffix-dot-20261215: dot/ 与 codex/ 走同一个 Codex 显示（同一标题、同样的 5 小时 / 每周窗口、同样的账号行）；
  //   两者只在数据层按模型找到 Codex 通道 + GPT2API 号池，显示不再分 Dot / Codex
  const ch = "codex";
  const chName = "Codex";
  // 数据层（不是显示）：哪些号能服务这个模型——同模型助手选号的硬条件，dot/ 非免费模型要 Go 及以上套餐（IsDotPlanSuitable），codex/ 不限套餐
  const eligible = (m) => chInfo.ch !== "dot" || gptIsFreeTierModel(chInfo.id) || (m.rank || 1) >= 2;
  const pool = members.filter((m) => !m.blocked && eligible(m));
  if (!pool.length) {
    return {
      kind: "limit", ratio: 0, tone: "err", label: "无可用号", headline: "无可用账号", title: `${chName} · 无可用账号`,
      rows: members.slice(0, 6).map((m) => ({ label: `${m.effPlan} · ${m.name}`, value: m.blocked ? "禁用 / 异常" : "套餐不支持该模型", ratio: null, tone: "err", sub: "" }))
    };
  }
  const items = pool.map((m) => ({ m, st: gptCodexState(m, ch) }));
  // 显示顺序：有额度的先，限流、额度用完的排后；同组套餐高 + codex 来源优先（dot/、codex/ 同一顺序）
  const order = (x) => (x.st.exhausted ? 2 : x.st.cooling ? 1 : 0);
  items.sort((a, b) => (order(a) - order(b)) || ((b.m.rank || 1) - (a.m.rank || 1)) || (gptCodexSourceRank(b.m) - gptCodexSourceRank(a.m)));
  const withData = items.filter((x) => x.st.exhausted || x.st.remain !== null);
  const okN = items.filter((x) => !x.st.exhausted && !x.st.cooling && x.st.remain > 0).length;
  const exN = items.filter((x) => x.st.exhausted).length;
  if (!withData.length && !items.some((x) => x.st.wins.length)) {
    // 没有任何号读到用量窗口：有经网关转发的 x-codex-* 响应头就用它，否则只列账号状态（不冒充额度）
    if (ctx.codexRows && ctx.codexRows.length) {
      const worst = primaryQuotaRow(ctx.codexRows) || ctx.codexRows[0];
      return { kind: "limit", ratio: worst.ratio, tone: worst.tone, label: quotaRowText(worst), title: chName, rows: ctx.codexRows };
    }
    return { kind: "accounts", ratio: null, tone: "", label: "用量未同步", title: `${chName} · 用量未同步`, rows: items.slice(0, 6).map((x) => gptCodexAccountRow(x.m, x.st)) };
  }
  if (exN === items.length) {
    // 全部额度用完：最早什么时候有号恢复
    const soon = items.filter((x) => x.st.exhausted && x.st.exUntil > Date.now() && x.st.known).sort((a, b) => a.st.exUntil - b.st.exUntil)[0];
    return {
      kind: "limit", ratio: 0, tone: "err", label: "额度用完", headline: "额度用完",
      title: `${chName} · 额度用完${soon ? ` · 最早 ${quotaFmtFull(soon.st.exUntil)} 重置` : ""}`,
      rows: items.slice(0, 6).map((x) => gptCodexAccountRow(x.m, x.st))
    };
  }
  const ratio = withData.length ? quotaClamp01(withData.reduce((n, x) => n + (x.st.exhausted ? 0 : x.st.remain), 0) / withData.length) : null;
  if (items.length === 1) {
    // 只有一个号：逐窗口一行 + 额外积分
    const { m, st } = items[0];
    let rows = st.wins.map(codexWinRow);
    if (ctx.codexRows && ctx.codexRows.length && Number(ctx.rl?.at) > (Number(m.codexWin?.at) || 0)) rows = ctx.codexRows; // 网关转发的响应头更新
    if (st.cooling) rows.unshift({ label: "状态", value: st.coolUntil ? quotaRateText(st.coolUntil) : "限流", ratio: null, tone: "warn", sub: "" });
    if (m.codexCredits) rows.push({ label: "额外积分", value: m.codexCredits.unlimited ? "无限" : `剩余 ${quotaFmtAmt(m.codexCredits.balance)}`, ratio: null, tone: "", sub: "" });
    const worst = primaryQuotaRow(rows);
    const r1 = worst ? worst.ratio : ratio;
    return { kind: "limit", ratio: r1, tone: quotaToneByRatio(r1), label: worst ? quotaRowText(worst) : quotaPct(r1), title: `${chName} · ${m.effPlan} · ${m.name}`, rows, account: { name: m.name, plan: m.effPlan } };
  }
  return {
    kind: "limit", ratio, tone: okN ? quotaToneByRatio(ratio) : "err", label: quotaPct(ratio),
    title: `${chName} · 有额度 ${okN}/${items.length} 号`,
    rows: items.slice(0, 8).map((x) => gptCodexAccountRow(x.m, x.st))
  };
}
// 网页模型 / 生图：网页各功能额度（limits_progress 剩余次数），只算这个通道现在能用的号；
//   网页通道 limit_web_*、生图通道 limit_image_* 记为额度用完（kind=quota），或该功能剩余 0 → 「额度用完 · MM-dd HH:mm 重置」，不算有额度；
//   整号「限流」/ 通道上游限流 → 冷却。主数字：生图 = 有额度号的生图剩余次数合计；网页对话没有次数额度 = 有额度的号 / 总号数。
function gptWebPoolView(sp, ctx, chInfo) {
  const members = Array.isArray(sp.members) ? sp.members : [];
  if (!members.length) return null;
  const ch = chInfo.ch;
  const featKey = ch === "image" ? "image_gen" : /research/i.test(chInfo.id) ? "deep_research" : "";
  const now = Date.now();
  const items = members.filter((m) => !m.blocked).map((m) => {
    const lim = ch === "image" ? m.imageLimitedUntil : m.webLimitedUntil;
    const limKind = ch === "image" ? m.imageLimitKind : m.webLimitKind;
    let exUntil = 0, exhausted = false;
    if (lim && /quota/i.test(limKind || "")) { exhausted = true; exUntil = lim; }
    if (featKey && m.features && m.features[featKey] !== void 0 && Number(m.features[featKey]) <= 0) { exhausted = true; exUntil = Math.max(exUntil, (m.featureResets || {})[featKey] || 0); }
    const cooling = !exhausted && (!!m.cooling || !!lim);
    const coolUntil = cooling ? (lim || m.restoreAt || 0) : 0;
    return { m, exhausted, exUntil: exUntil > now ? exUntil : 0, cooling, coolUntil };
  });
  if (!items.length) return { kind: "limit", ratio: 0, tone: "err", label: "无可用号", headline: "无可用账号", title: "GPT · 无可用账号", rows: [] };
  const ok = items.filter((x) => !x.exhausted && !x.cooling);
  const feats = new Map();
  for (const x of ok) for (const [k, v] of Object.entries(x.m.features || {})) feats.set(k, (feats.get(k) || 0) + Math.max(0, Number(v) || 0));
  const fOrder = ["image_gen", "deep_research", "file_upload", "paste_text_to_file", "reason"];
  const chips = [...feats.entries()].sort((a, b) => ((fOrder.indexOf(a[0]) + 99) % 99) - ((fOrder.indexOf(b[0]) + 99) % 99)).slice(0, 6).map(([k, v]) => ({ label: GPT_FEATURE_LABELS[k] || k, value: String(v) }));
  const r = quotaClamp01(ok.length / items.length);
  // hark-chat-quota-20261215: 不再显示「有额度账号 x/y」（账号数不是额度）；首行是可用号的网页功能剩余次数
  const head = { label: featKey ? (GPT_FEATURE_LABELS[featKey] || "剩余") : "功能剩余", value: featKey ? String(feats.get(featKey) || 0) : (chips.length ? "" : "—"), ratio: null, tone: ok.length ? "" : "err", sub: "", chips: chips.length ? chips : void 0 };
  if (!head.chips) delete head.chips;
  const rows = [head];
  for (const x of items) {
    if (rows.length >= 8) break;
    const label = `${x.m.effPlan} · ${x.m.name}`;
    if (x.exhausted) rows.push(quotaExhaustedRow(label, x.exUntil, true));
    else if (x.cooling) rows.push({ label, value: x.coolUntil ? quotaRateText(x.coolUntil) : "限流", ratio: null, tone: "warn", sub: "" });
  }
  const title = ch === "image" ? "GPT 生图" : "GPT 网页";
  if (!ok.length) {
    const soon = items.filter((x) => x.exhausted && x.exUntil).sort((a, b) => a.exUntil - b.exUntil)[0];
    const allEx = items.every((x) => x.exhausted);
    const rate = items.filter((x) => x.cooling && x.coolUntil).sort((a, b) => a.coolUntil - b.coolUntil)[0];
    if (!allEx && rate) return { kind: "limit", ratio: 0, tone: "warn", label: quotaRateText(rate.coolUntil), title: `${title} · ${quotaRateText(rate.coolUntil)}`, rows: rows.slice(1) };
    return { kind: "limit", ratio: 0, tone: "err", label: allEx ? "额度用完" : "无可用号", headline: allEx ? "额度用完" : "无可用账号", title: `${title} · ${allEx ? (soon ? quotaExhaustedText(soon.exUntil, true) : "额度用完 · 重置时间未知") : "无可用账号"}`, rows: rows.slice(1) };
  }
  const tone = ok.length < items.length ? "warn" : "ok";
  // allde-nosuffix-dot-20261215: 与其它模式同一种仪表（kind=limit + 细进度条），不再用 count 的 { } 图标、没有仪表条；
  //   仪表 = 这个通道现在还有额度的号占比（额度用完 / 限流的号不算），文字仍是功能剩余次数 / 「可用」，不显示账号数
  if (featKey) {
    const n = feats.get(featKey) || 0;
    return { kind: "limit", ratio: n > 0 ? r : 0, tone: n > 0 ? tone : "err", label: `${GPT_FEATURE_LABELS[featKey] || "剩余"} ${n}`, title, rows };
  }
  return { kind: "limit", ratio: r, tone, label: "可用", headline: "可用", title, rows };
}
function creditMemberRow(m, label) {
  // hark-quota-adapt-20261215: 额度用完（积分剩 0，或网关记的限制 kind=quota）→「额度用完 · MM-dd HH:mm 重置」；其它限制 →「限流 · 恢复时间」
  const exQuota = m.usable === false && ((m.known !== false && m.total > 0 && m.remain <= 0) || /quota/i.test(m.limitKind || ""));
  if (exQuota) return quotaExhaustedRow(label || m.name, m.limitedUntil || m.resetAt || 0, true, m.note || "");
  const r = m.known !== false && m.total > 0 ? quotaClamp01(m.remain / m.total) : null;
  const value = m.known === false ? "—" : m.total > 0 ? `${quotaFmtAmt(m.remain)} / ${quotaFmtAmt(m.total)}` : quotaFmtAmt(m.remain);
  const sub = [m.limitedUntil ? quotaRateText(m.limitedUntil) : "", m.note || ""].filter(Boolean).join(" · ");
  return { label: label || m.name, value, ratio: r, tone: m.usable === false ? "err" : r !== null ? quotaToneByRatio(r) : "", sub };
}
function creditServingView(sp, ctx) {
  const all = Array.isArray(sp.members) ? sp.members : [];
  const members = ctx.region ? all.filter((m) => m.realm === ctx.region) : all; // allde-catalog-region-20261215: 只算该区域的号
  if (!members.length) return null;
  const usable = members.filter((m) => m.usable);
  const name = ctx.kindLabel || sp.label;
  const unit = sp.unit || "积分";
  let m = null;
  const lp = ctx.lastPick;
  if (lp && lp.name) {
    const hit = members.find((x) => x.name === lp.name);
    if (hit && hit.usable) m = hit;
  }
  if (!m && usable.length === 1) m = usable[0];
  if (!m && usable.length > 1 && ctx.useRecent) m = [...usable].filter((x) => x.lastUsedAt > 0).sort((a, b) => b.lastUsedAt - a.lastUsedAt)[0] || null;
  if (m) {
    if (m.known === false) return null; // 该账号积分还没查到：没有实际额度可显示
    const row = creditMemberRow(m, unit);
    const r = m.total > 0 ? quotaClamp01(m.remain / m.total) : null;
    return {
      kind: r !== null ? "limit" : "balance", ratio: r, tone: r !== null ? quotaToneByRatio(r) : (m.remain > 0 ? "" : "err"),
      label: `${quotaFmtAmt(m.remain)} ${unit}`, title: `${name} · ${m.name}`, rows: [row], account: { name: m.name }
    };
  }
  if (!usable.length) {
    return arenaNoneView(name, members.slice(0, 6).map((x) => creditMemberRow(x))); // hark-quota-adapt-20261215
  }
  // 多个号轮换且说不出下一个是谁：每个可用号一行
  const known = usable.filter((x) => x.known !== false);
  const rem = known.reduce((n, x) => n + x.remain, 0), tot = known.reduce((n, x) => n + x.total, 0);
  const r = tot > 0 ? quotaClamp01(rem / tot) : null;
  return {
    kind: r !== null ? "limit" : "balance", ratio: r, tone: r !== null ? quotaToneByRatio(r) : "", label: `合计 ${quotaFmtAmt(rem)}`,
    title: `${name} · ${usable.length} 号轮换`, rows: usable.slice(0, 6).map((x) => creditMemberRow(x))
  };
}
// 只有号池数据（没有单号额度）：一行号池数字，不加说明、不加账号状态徽标
function poolRowLean(p, label) {
  const row = poolRow(p);
  row.label = label || row.label;
  row.sub = p.nextRestoreAt ? `${quotaFmtTime(p.nextRestoreAt)} 刷新` : "";
  if (row.type === "accounts") row.value = String(row.value || "").replace(/ 可用$/, "");
  return row;
}
function poolOnlyView(sp, name) {
  const unitLabel = sp.type === "accounts" ? "可用账号" : sp.type === "count" ? (sp.unit || "可用") : (sp.unit || "额度");
  const rows = [poolRowLean(sp, unitLabel)];
  if (sp.type === "accounts") {
    const r = quotaClamp01(sp.ratio), tone = sp.remain > 0 ? quotaToneByRatio(r) : "err";
    return { kind: "accounts", ratio: r, tone, label: `${sp.remain}/${sp.total} 号`, title: name, rows };
  }
  if (sp.type === "count") {
    return { kind: "count", ratio: null, tone: sp.remain > 0 ? "" : "err", label: `${sp.remain} ${sp.unit === "已验模型" ? "模型" : sp.unit || ""}`.trim(), title: name, rows };
  }
  const r = quotaClamp01(sp.ratio);
  if (r === null) return null;
  return { kind: "limit", ratio: r, tone: quotaToneByRatio(r), label: `${quotaFmtAmt(sp.remain)} ${sp.unit || ""}`.trim(), title: name, rows };
}
function buildArenaServingView(sp, ctx) {
  const name = ctx.kindLabel || sp.label;
  if (sp.kind === "chatgpt2api") {
    // hark-quota-adapt-20261215: 按所选模型的通道显示真实额度（Dot / Codex → Codex 用量窗口；网页 / 生图 → 网页功能额度），不再显示号池账号数
    const chInfo = gptModelChannel(ctx.model);
    if (chInfo.ch === "codex" || chInfo.ch === "dot") return gptCodexPoolView(sp, ctx, chInfo);
    return gptWebPoolView(sp, ctx, chInfo);
  }
  if (sp.kind === "workbuddy") return creditServingView(sp, { ...ctx, useRecent: false });
  if (sp.kind === "lingxi") return creditServingView(sp, { ...ctx, region: "", useRecent: true });
  if (sp.kind === "infinall") {
    if (sp.promoUnlimited) return { kind: "free", ratio: null, tone: "ok", label: "无限", headline: "无限", title: name, rows: [] };
    return creditServingView(sp, { ...ctx, region: "", useRecent: true });
  }
  return poolOnlyView(sp, name);
}

// 首次打开对话不等待健康探测、历史统计或远端余额。只读与本机端口匹配的数据目录。
const routedKinds = new Set(["workbuddy", "qoder", "trae", "kiro", "chatgpt2api", "antigravity", "gemini", "aws", "hark", "lingxi", "infinall", "doubao", "plugin", "cursor", "devin", "augment", "serpentai", "abacus", "poe", "zed", "factory", "mira", "amp", "perplexity", "github", "dia", "official"]);
function localArenaInsight(runtime, force = false) {
  const found = findArenaTpDirForRuntime(runtime);
  if (!found?.tpDir) return null;
  const { tpDir: tp, dataRoot: root, rec, matched, port } = found;
  const kind = arenaGeminiWebModel(runtime.model) ? "gemini" : (["all", "category", "caller"].includes(rec.arenaBaseKind) ? arenaPoolKindForModel(runtime.model) || arenaScopeBaseKind(runtime.arenaKind) : rec.arenaBaseKind);
  if (!routedKinds.has(kind) && !runtime.allowUnrouted) return null;
  if (matched) void pollArenaPoolChangesAsync().catch(() => {});
  const fresh = force || !matched || Date.now() - matched.fetchedAt > ARENA_TTL_MS;
  const needsPool = ["workbuddy", "chatgpt2api", "lingxi", "infinall", "cursor", "devin", "augment", "serpentai", "abacus", "poe", "zed", "factory", "mira", "trae", "amp", "perplexity", "github"].includes(kind);
  const pools = !routedKinds.has(kind) ? [] : !fresh ? matched.pools : kind === "workbuddy" ? [readWorkBuddyPool(tp)].filter(Boolean) : needsPool ? readArenaAccountPools(tp, root) : [];
  const accountSets = !routedKinds.has(kind) ? {} : fresh ? readArenaAccountSets(tp, root, kind) : matched._accountSets;
  return { recognition: rec, quota: { mode: "arena", port, pools, accountSets,
    arenaKind: rec.arenaKind, arenaBaseKind: kind, arenaKindLabel: rec.arenaKindLabel, region: rec.arenaRegion,
    scopedPool: pools.find((x) => x.kind === kind), [quotaTurns]: matched?.[quotaTurns], [quotaTpDir]: tp,
    [quotaRouteFile]: path.join(tp, "allde-session-routes.json"),
    callerBudget: matched ? resolveArenaCallerBudget(tp, runtime.apiKey, matched._callerUsage) : null } };
}

function arenaSessionRoute(runtime, requestId, sessionResource) {
  if (!sessionResource || !requestId) return;
  try {
    const insight = localArenaInsight(runtime);
    if (!insight) return;
    const scope = arenaScopeSnapshot(insight.quota, { model: runtime.model, providerKey: runtime.providerKey, requestId, sessionResource });
    if (scope.slot) return `${scope.slot}:${scope.pick?.routeKey || ""}:${scope.lastSeen}`;
  } catch { /* 本机数据暂时不可读时由网关按原策略选号 */ }
}

// 同一会话、同一模型只在当前号失效时重选。新回执优先于预选；旧回执不能把刚切出的号再抢回来。
function selectSessionMember(ctx, items, receipt) {
  const { slot, turn, codex, ch } = ctx;
  const lastSeen = /^[a-f0-9]{32}$/.test(receipt?.member || "") ? receipt.member : "";
  const prior = sessionPicks.get(slot);
  const eligible = items.filter((x) => x.routeKey && x.eligible);
  const confirmed = eligible.find((x) => lastSeen ? x.routeKey === lastSeen : x.key && x.key === turn?.current);
  const retained = eligible.find((x) => x.routeKey === prior?.member);
  let pick = (lastSeen && prior?.seen !== lastSeen ? confirmed : retained) || confirmed;
  if (!pick) {
    // 首选有有效读数的号；读数缺失不等于用完。稳定散列避免列表重排、余额刷新触发轮换。
    const score = (x) => (codex && !gptIsFreeTierModel(ch.id) && x.m.rank >= 2 ? 2 : 0) + Number(x.state === "known");
    pick = eligible.sort((a, b) => score(b) - score(a) || a.order.localeCompare(b.order))[0];
  }
  if (pick) {
    sessionPicks.delete(slot);
    sessionPicks.set(slot, { member: pick.routeKey, seen: lastSeen || prior?.seen || "" });
    if (sessionPicks.size > 2048) sessionPicks.delete(sessionPicks.keys().next().value);
  }
  return { pick, lastSeen, confirmed: !!pick && pick === confirmed };
}

// 空 requestId 表示空对话。成员过滤和可比较数值同时供浮层、请求与回复消耗使用。
function arenaScopeSnapshot(q, meta) {
  const model = String(meta.model || "");
  const isGeminiModel = arenaGeminiWebModel(model);
  const kind = isGeminiModel ? "gemini" : routedKinds.has(q.arenaBaseKind) ? q.arenaBaseKind : costArenaPoolKind(q, model) || q.arenaBaseKind || "";
  const pool = q.scopedPool?.kind === kind ? q.scopedPool : q.pools?.find((p) => p.kind === kind);
  const set = q.accountSets?.[kind] || pool;
  const ch = gptModelChannel(model);
  const codex = kind === "chatgpt2api" && ["codex", "dot"].includes(ch.ch);
  const regional = kind === "workbuddy" || kind === "qoder" || kind === "trae";
  const label = isGeminiModel ? "Gemini" : codex ? "Codex" : kind === "chatgpt2api" ? (ch.ch === "image" ? "GPT 生图" : "GPT 网页") :
    (regional && q.region && q.arenaKindLabel) || set?.label || OC_ARENA_CATEGORY_META[kind]?.label || q.arenaKindLabel || "模型助手";
  const turnKey = quotaTurnKey(meta.requestId, model);
  const tpDir = q[quotaTpDir] || "";
  const directTurn = turnKey && tpDir ? readArenaTurnReceipt(tpDir, turnKey, { startedAt: meta.startedAt }) : null;
  const turn = directTurn || (turnKey ? q[quotaTurns]?.get(turnKey) : null);
  const session = turnKey && meta.sessionResource && q[quotaRouteFile] && routedKinds.has(kind) && (!regional || q.region)
    ? quotaDigest(JSON.stringify(["allde-session-v1", meta.sessionResource, meta.providerKey || "", q.port, kind, q.region || ""])) : "";
  const slot = session ? quotaDigest(`${session}|${kind === "workbuddy" ? workBuddyModelId(model) : model.trim()}`) : "";
  const receipt = slot ? safeReadJson(q[quotaRouteFile])?.[slot] : null;
  const selected = a2aParseModel(model);
  const members = (set?.members || []).filter((m) => {
    if (!m || m.enabled === false || m.disabled || m.apiOn === false || m.inScope === false || /API 关|已停用/.test(m.status || "")) return false;
    if (regional && (!q.region || (m.region || m.realm) !== q.region)) return false;
    if (kind === "plugin" && selected.prov && m.prov !== selected.prov) return false;
    if (kind === "chatgpt2api" && ch.ch === "dot" && !gptIsFreeTierModel(ch.id) && (m.rank || 1) < 2) return false;
    return true;
  });
  const ctx = { kind, label, ch, codex, pool, model, turn, turnKey, regional, region: q.region, slot };
  const items = members.map((m) => {
    const id = m[quotaMember] || memberDigest(kind, m.id);
    const key = id && turnKey ? quotaDigest(`${turnKey}|${id}`) : "";
    const routeKey = id && slot ? quotaDigest(`${slot}|${id}`) : "";
    const order = routeKey ? quotaDigest(`${session}|${id}`) : "";
    return { memberId: id, key, routeKey, order, m, ...arenaMemberReading(ctx, m) };
  });
  if (turn && turn.calls > 0) {
    const resolved = new Set(turn.instances || []);
    let cur = turn.current || "";
    if (turn.pickedNames?.size) {
      for (const pn of turn.pickedNames) {
        const hit = items.find((x) => x.key && (x.m.rawName === pn || x.m.name === pn || x.m.rawDisplay === pn));
        if (hit) { resolved.add(hit.key); cur ||= hit.key; }
      }
    }
    if (!resolved.size && kind === "cursor" && tpDir) {
      const picks = readCursorLogPicksAfter(tpDir, turn.firstAt || meta.startedAt || (Date.now() - 60e3));
      for (const p0 of picks) {
        const hit = items.find((x) => x.key && (x.m.rawDisplay === p0.account || x.m.rawName === arenaTraceMask(p0.account) || x.m.name === arenaTraceMask(p0.account)));
        if (hit) { resolved.add(hit.key); cur = hit.key; }
      }
    }
    if (!resolved.size && ["cursor", "devin", "poe", "zed", "factory", "mira", "trae", "amp", "perplexity", "github", "abacus", "augment", "serpentai"].includes(kind) && (turn.firstAt || meta.startedAt)) {
      const since = (turn.firstAt || meta.startedAt) - 1000;
      const recent = items.filter((x) => x.key && (x.m.lastUsedAt || 0) >= since);
      if (recent.length === 1) { resolved.add(recent[0].key); cur = recent[0].key; }
    }
    if (resolved.size !== (turn.instances?.size || 0) || cur !== (turn.current || "")) {
      ctx.turn = { ...turn, current: cur, instances: resolved };
    }
  }
  // 用于计费的是本轮成功回执，不是预选；保留统计里已知的其他成功实例。
  if (slot && receipt?.turn === turnKey) {
    const actual = items.find((x) => x.routeKey && x.routeKey === receipt.member);
    if (actual) ctx.turn = { ...ctx.turn, current: actual.key, instances: new Set([...(ctx.turn?.instances || []), actual.key]) };
  }
  return { ...ctx, items, ...(slot && !meta.metricsOnly ? selectSessionMember(ctx, items, receipt) : {}) };
}

function arenaMemberReading(ctx, m) {
  const { kind, pool, model, ch, codex } = ctx;
  const now = Date.now(), rows = [];
  let status = m.status || "", limited = m.usable === false || !!m.blocked, exhausted = !!m.exhausted;
  let updatedAt = m.quotaAt || m.updatedAt || 0;
  let resetAt = m.exUntil || m.limitedUntil || m.resetAt || 0, resetKnown = true;
  let issue = "", note = "";
  const unlimited = pool?.promoUnlimited === true;
  const add = (row, remain, unit, total, resetAt = 0) => {
    if (!Number.isFinite(remain)) return;
    if (resetAt > 0 && resetAt <= now) { issue = "重置待刷新"; return; }
    rows.push({ ...row, remain, unit, total, resetAt });
  };
  const amount = (label, b, unit) => {
    if (!b || !Number.isFinite(b.remain)) return;
    add(arenaAmountRow(label, b.remain, b.limit, unit, b.resetAt), b.remain, unit || "额度", b.limit, b.resetAt);
  };
  if (unlimited) rows.push({ label: "使用限制", value: "不限额", ratio: null });
  else if (codex) {
    const state = gptCodexState(m, "codex");
    const { wins } = state;
    updatedAt = m.codexWin?.at || 0;
    exhausted = state.exhausted;
    resetAt = state.exUntil;
    resetKnown = state.known;
    limited ||= state.cooling;
    if (state.cooling) status = quotaRateText(state.coolUntil);
    if (!wins.length) issue = state.missing;
    else if (m.codexReadError) note = "最近读取失败，显示上次有效读数";
    else if (state.expired) note = "部分窗口已重置，等待读取新用量";
    for (const w of wins) {
      const row = codexWinRow(w);
      if (w.at) row.observedAt = w.at;
      if (Number.isFinite(row.remain)) add(row, row.remain, row.unit, row.total, w.resetAt);
      else if (row.ratio !== null) add(row, 100 - w.used, "%", 100, w.resetAt);
    }
    if (m.codexCredits) rows.push({ label: "额外积分", value: m.codexCredits.unlimited ? "不限额" : quotaFmtAmt(m.codexCredits.balance), ratio: null });
  } else if (kind === "chatgpt2api") {
    const image = ch.ch === "image", feature = image ? "image_gen" : /research/i.test(ch.id) ? "deep_research" : /reason|thinking/i.test(ch.id) ? "reason" : "";
    const channelUntil = image ? m.imageLimitedUntil : m.webLimitedUntil;
    const until = channelUntil > now ? channelUntil : 0;
    resetAt = until || m.featureResets?.[feature] || 0;
    updatedAt = m.profileAt || 0;
    exhausted = !!until && /quota/i.test((image ? m.imageLimitKind : m.webLimitKind) || "");
    if (!exhausted && (until || (m.cooling && (!m.restoreAt || m.restoreAt > now)))) { limited = true; status = quotaRateText(until || m.restoreAt); }
    const n = m.features?.[feature];
    if (!feature) {
      issue = "未提供对话额度";
      for (const [key, left] of Object.entries(m.features || {})) {
        const at = m.featureResets?.[key];
        if (Number.isFinite(left) && (!at || at > now)) rows.push({ label: GPT_FEATURE_LABELS[key] || key, value: `剩余 ${left} 次`, sub: at ? `${quotaFmtTime(at)} 重置` : "" });
      }
    }
    else if (m.featureResets?.[feature] > 0 && m.featureResets[feature] <= now) issue = "重置待刷新";
    else if (!Number.isFinite(n)) issue = m.refreshIssue || "未提供额度";
    else {
      amount(GPT_FEATURE_LABELS[feature] || feature, { remain: n, resetAt: m.featureResets?.[feature] }, "次");
      if (n <= 0) exhausted = true;
    }
  } else if (kind === "antigravity") {
    const clean = agCleanModel(model), fam = agQuotaFamily(clean), lim = m.limits?.[fam];
    if (m.agy === false || m.blocked) { limited = true; status = "登录不可用"; }
    if (lim && (!lim.until || lim.until > now)) {
      if (/quota/i.test(lim.kind)) { exhausted = true; resetAt = lim.until; resetKnown = lim.resetKnown; }
      else { limited = true; status = quotaRateText(lim.until); }
    }
    for (const b of agFamilyGroup(m, clean, fam)?.buckets || []) {
      if (!b.known || !Number.isFinite(b.frac)) continue;
      if (b.resetAt && b.resetAt <= now) { issue = "重置待刷新"; continue; }
      const r = quotaClamp01(b.frac);
      add({ label: agWindowLabel(b.win), windowMin: agWindowMinutes(b.win), value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: b.resetAt ? `${quotaFmtTime(b.resetAt)} 重置` : "" }, r * 100, "%", 100, b.resetAt);
      if (!r) exhausted = true;
    }
  } else if (kind === "gemini") {
    if (m.fiveHour) {
      const r = quotaClamp01(m.fiveHour.remain / 100);
      add({ label: "5 小时", windowMin: 300, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.fiveHour.resetAt > now ? `${quotaFmtTime(m.fiveHour.resetAt)} 重置` : "" }, m.fiveHour.remain, "%", 100, m.fiveHour.resetAt);
      if (m.fiveHour.remain <= 0) exhausted = true;
    }
    if (m.weekly) {
      const r = quotaClamp01(m.weekly.remain / 100);
      add({ label: "每周", windowMin: 10080, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.weekly.resetAt > now ? `${quotaFmtTime(m.weekly.resetAt)} 重置` : "" }, m.weekly.remain, "%", 100, m.weekly.resetAt);
      if (m.weekly.remain <= 0) exhausted = true;
    }
  } else if (kind === "aws") {
    amount("每月", m.monthly, m.unit);
    if (m.session?.limit || m.session?.remain) amount("会话", m.session, m.unit);
    if (m.overage?.limit) amount("超额", m.overage, m.unit);
  } else if (kind === "hark") {
    amount("每日", m.daily, m.daily?.unit || "tok"); amount("每月", m.month, m.month?.unit || "tok");
  } else if (kind === "dia") {
    amount("可用额度", m.balance, m.balance?.unit);
  } else if (kind === "kiro" && m.known) {
    amount("可用积分", { remain: Math.max(0, m.limit - m.used), limit: m.limit, resetAt: m.resetAt }, "Credits");
  } else if (kind === "qoder" && !status) {
    amount("基础额度", m.user);
    if (m.addon?.limit || m.addon?.remain) amount("加量包", m.addon);
  } else if (["workbuddy", "lingxi", "infinall"].includes(kind)) {
    if (kind === "workbuddy") {
      const until = m[quotaModelLimits]?.get(workBuddyModelId(model)) || 0;
      limited = !!m.blocked || until > now;
      if (until > now) status = `当前模型受限 · ${quotaFmtFull(until)} 恢复`;
      if (m.resetAt > 0 && m.resetAt <= now) exhausted = false;
    }
    if (m.known !== false) amount("可用积分", { remain: m.remain, limit: m.total, resetAt: m.resetAt }, m.unit || "积分");
    if (m.limitedUntil > now || (!m.limitedUntil && m.limitKind)) {
      limited = true;
      if (/quota/i.test(m.limitKind)) exhausted = true;
      else status = quotaRateText(m.limitedUntil);
    }
    if (rows.length && m.remain <= 0 && (kind !== "workbuddy" || m.total > 0)) exhausted = true;
    if (m.note && rows.length) rows[0].sub = [rows[0].sub, m.note].filter(Boolean).join(" · ");
    else if (!rows.length && m.note) status ||= m.note;
    if (kind === "workbuddy" && rows.length && (m.extraSize > 0 || m.extraRemain > 0)) {
      // 明细已含在总额内，不能作为独立扣费再相加。
      rows[0].chips = [["基础", m.baseRemain, m.baseSize], ["额外", m.extraRemain, m.extraSize]]
        .filter(([, n]) => n != null).map(([label, n, total]) => ({ label, value: `${quotaFmtAmt(n)}${total > 0 ? ` / ${quotaFmtAmt(total)}` : ""}` }));
    }
  } else if (kind === "plugin") {
    const st = a2aLimitState(m.cd, a2aParseModel(model).model);
    if (st?.kind === "rate") { limited = true; status = quotaRateText(st.until); }
    else if (st) { exhausted = true; resetAt = st.until; resetKnown = st.known; }
  } else if (kind === "cursor") {
    if (m.invalid) { limited = true; status = "登录失效"; }
    if (m.planUsd) amount("套餐额度", m.planUsd, "USD");
    else if (m.planPct !== null && Number.isFinite(m.planPct)) {
      const rem = Math.max(0, 100 - m.planPct);
      add({ label: "本账期", value: `剩余 ${quotaPct(rem / 100)}`, ratio: rem / 100, tone: quotaToneByRatio(rem / 100), sub: m.cycleEnd > now ? `${quotaFmtTime(m.cycleEnd)} 重置` : "" }, rem, "%", 100, m.cycleEnd);
    }
    if (m.autoPct !== null) rows.push({ label: "Auto 用量", value: `已用 ${m.autoPct}%` });
    if (m.apiPct !== null) rows.push({ label: "API 用量", value: `已用 ${m.apiPct}%` });
    if (!rows.length && m.usageText) note = m.usageText;
  } else if (kind === "devin") {
    if (m.quotaUnsupported) issue = "未提供额度";
    if (m.daily) {
      const r = quotaClamp01(m.daily.remain / 100);
      add({ label: "每日", windowMin: 1440, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.daily.resetAt > now ? `${quotaFmtTime(m.daily.resetAt)} 重置` : "" }, m.daily.remain, "%", 100, m.daily.resetAt);
    }
    if (m.weekly) {
      const r = quotaClamp01(m.weekly.remain / 100);
      add({ label: "每周", windowMin: 10080, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.weekly.resetAt > now ? `${quotaFmtTime(m.weekly.resetAt)} 重置` : "" }, m.weekly.remain, "%", 100, m.weekly.resetAt);
    }
  } else if (kind === "official") {
    if (m.pulse) {
      const r = quotaClamp01(m.pulse.remain / 100);
      add({ label: "每日额度", windowMin: 1440, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.pulse.resetAt > now ? `${quotaFmtTime(m.pulse.resetAt)} 重置` : "" }, m.pulse.remain, "%", 100, m.pulse.resetAt);
    }
    if (m.usd) amount("账户余额", m.usd, "USD");
  } else if (kind === "augment") {
    if (m.credits) amount("可用额度", m.credits, "额度");
  } else if (kind === "serpentai") {
    if (m.guest) amount("试用次数", m.guest, "次");
    if (m.session) { const r = quotaClamp01(m.session.remain / 100); add({ label: "会话窗口", value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.session.resetAt > now ? `${quotaFmtTime(m.session.resetAt)} 重置` : "" }, m.session.remain, "%", 100, m.session.resetAt); }
    if (m.week) { const r = quotaClamp01(m.week.remain / 100); add({ label: "每周窗口", windowMin: 10080, value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r), sub: m.week.resetAt > now ? `${quotaFmtTime(m.week.resetAt)} 重置` : "" }, m.week.remain, "%", 100, m.week.resetAt); }
    if (!rows.length && m.creditsTotal > 0) amount("积分", { remain: m.creditsTotal, limit: 0, resetAt: 0 }, "积分");
  } else if (kind === "abacus") {
    if (m.credits) amount("可用积分", m.credits, "积分");
  } else if (kind === "poe") {
    if (m.points) amount("消息积分", m.points, "积分");
  } else if (kind === "zed") {
    if (m.edit) amount("编辑预测", m.edit, "次");
  } else if (kind === "factory") {
    for (const r of factoryRows(m)) {
      if (Number.isFinite(r.remain)) add(r, r.remain, r.unit, r.total, r.resetAt);
      else rows.push(r);
    }
  } else if (kind === "mira") {
    for (const r of miraRows(m)) add(r, r.remain, r.unit, r.total, r.resetAt);
  } else if (kind === "trae") {
    if (m.quota) amount("可用额度", m.quota, m.quota.unit || "额度");
  } else if (kind === "amp") {
    if (m.free) amount("免费额度", m.free, "USD");
    else if (m.freePct !== null) { const r = quotaClamp01(m.freePct / 100); add({ label: "免费额度", value: `剩余 ${agPctText(r)}`, ratio: r, tone: quotaToneByRatio(r) }, m.freePct, "%", 100, 0); }
    if (m.paidLeft >= 0) amount("付费余额", { remain: m.paidLeft, limit: m.tierTotal, resetAt: 0 }, "USD");
    if (!rows.length && m.quotaText) note = m.quotaText;
  } else if (kind === "perplexity") {
    if (m.remainingPro !== null) amount("Pro 次数", { remain: m.remainingPro, limit: 0, resetAt: 0 }, "次");
    if (!rows.length && m.quotaText) note = m.quotaText;
  } else if (kind === "github") {
    for (const r of githubRows(m)) {
      if (Number.isFinite(r.remain)) add(r, r.remain, r.unit, r.total, r.resetAt);
      else rows.push(r);
    }
  } else if (kind === "doubao") rows.push(...doubaoRows(m));
  if (exhausted) status = quotaExhaustedText(resetAt || Math.max(0, ...rows.filter((r) => r.remain === 0).map((r) => r.resetAt || 0)), resetKnown);
  else if (limited) status ||= "暂不可用";
  const known = unlimited || rows.some((r) => Number.isFinite(r.remain));
  if (!known && !limited && !exhausted) status = issue || status || (["gemini", "plugin", "doubao", "official", "dia"].includes(kind) ? "未提供额度" : "用量未同步");
  const failed = !known && /失败|超时|失效|窗口无效|刷新受限/.test(status);
  const state = exhausted ? "empty" : failed ? "failed" : limited ? "limited" : known ? "known" : status === "重置待刷新" ? "expired" : /未提供|仅有额外|未返回/.test(status) ? "absent" : "unknown";
  const main = kind === "qoder" ? rows.find((r) => r.remain > 0) || rows[0] : primaryQuotaRow(rows.filter((r) => r.label !== "超额")) || primaryQuotaRow(rows);
  const name = [m.effPlan || m.tier || m.plan, m.name].filter(Boolean).join(" · ") || "未命名实例";
  return { name, state, status, rows, main, updatedAt, unlimited, note, eligible: !limited && !exhausted };
}

function arenaScopedChip(q, meta) {
  const { label, items, turn, turnKey, regional, region, pool, kind, pick, confirmed, slot } = arenaScopeSnapshot(q, meta);
  const title = `${label} · ${turnKey ? "当前实例" : "号池"}`;
  const info = (text, sub) => ({ title, kind: turnKey ? "accounts" : "pool", label: text, ratio: null, rows: [{ label: "状态", value: text, sub }] });
  if (regional && !region) return null;
  if (!routedKinds.has(kind) && !items.length) {
    if (!regional && pool && !pool.members && (pool.type === "accounts" || pool.type === "count")) return { ...poolOnlyView(pool, label), title, ratio: null, kind: "pool" };
    return null;
  }
  if ((kind === "antigravity" || kind === "gemini") && items.length && items.every((x) => !x.rows.length && x.state !== "empty" && x.state !== "limited")) return null;
  if (["plugin", "doubao", "official", "dia"].includes(kind) && items.length && items.every((x) => x.state === "absent")) return null;
  if (turnKey) {
    const x = slot ? pick : items.find((item) => item.key && item.key === turn?.current) || (items.length === 1 && items[0].eligible ? items[0] : null);
    if (!x) {
      if (!slot) {
        if (!items.length) return null;
        const overview = arenaScopedChip(q, { ...meta, requestId: "" });
        return overview ? { ...overview, rows: [...info("由网关分配", "该通道未提供本机会话绑定，不用其他会话的实例代替。").rows, ...overview.rows] } : null;
      }
      if (!items.length) return null;
      const v = info("暂无可用实例", "当前模型的实例均不可用，恢复后自动重选。");
      v.rows.push(...items.map((item) => ({ label: item.name, value: item.status || "暂不可用", tone: "warn" })));
      return v;
    }
    if (x.state !== "known" && x.state !== "empty" && x.state !== "limited") return null;
    const row = x.main;
    const rows = [{ label: slot && !confirmed ? "预选实例" : "实例", value: x.name, sub: [x.updatedAt ? `用量更新于 ${quotaFmtTime(x.updatedAt)}` : "", turn?.instances?.size > 1 ? `本轮使用 ${turn.instances.size} 个实例` : ""].filter(Boolean).join(" · ") }];
    if (x.status || x.note || !row) rows.push({ label: "状态", value: x.status || x.note || "未提供用量", tone: x.state === "empty" ? "err" : "", sub: x.status && x.note || "" });
    rows.push(...x.rows);
    const ratio = x.state === "known" ? row?.ratio ?? null : null;
    const text = x.state === "empty" ? "额度用完" : x.state === "limited" ? "暂不可用" : x.state !== "known" ? x.status :
      x.unlimited ? "不限额" : row?.unit === "%" ? quotaPct(ratio) : `${quotaFmtAmt(row.remain)} ${row.unit}`;
    const period = x.state === "known" && Number.isFinite(quotaPeriodMinutes(row)) && x.rows.length > 1 ? row.label : "";
    return { title, kind: x.unlimited ? "free" : ratio !== null ? "limit" : "accounts", account: { name: x.name }, label: period ? `${period} ${text}` : text, ratio, tone: x.state === "empty" ? "err" : x.state === "limited" ? "warn" : quotaToneByRatio(ratio), rows };
  }
  if (!items.length) {
    if (!regional && pool && !pool.members && (pool.type === "accounts" || pool.type === "count")) return { ...poolOnlyView(pool, label), title, ratio: null, kind: "pool" };
    return null;
  }
  const counts = { known: 0, unknown: 0, limited: 0, empty: 0, failed: 0, expired: 0, absent: 0 };
  for (const x of items) counts[x.state]++;
  if (counts.known === 0 && counts.empty === 0 && counts.limited === 0) return null;
  const summary = [[pool?.promoUnlimited ? "不限额" : "有额度", counts.known], ["用完", counts.empty], ["受限", counts.limited], ["读取失败", counts.failed], ["重置待刷新", counts.expired], ["未提供额度", counts.absent], ["未同步", counts.unknown]].filter(([, n]) => n).map(([s, n]) => `${s} ${n}`).join(" · ");
  const rows = items.map((x) => {
    const value = x.status || (x.unlimited ? "不限额" : x.main?.unit === "%" ? `剩余 ${quotaPct(x.main.ratio)}` : x.main ? `剩余 ${quotaFmtAmt(x.main.remain)} ${x.main.unit}` : "未同步");
    const detail = x.rows.length > 1 || x.main?.unit === "%" || x.status ? x.rows.map((r) => `${r.label} ${r.value.replace(/^剩余 /, "")}`).join(" · ") : x.main?.sub;
    const tone = x.state === "empty" ? "err" : ["limited", "failed"].includes(x.state) ? "warn" : x.main?.tone || "";
    return { label: x.name, value, tone, ratio: x.state === "known" ? x.main?.ratio ?? null : null, sub: [detail, x.note].filter(Boolean).join(" · ") };
  });
  const knownItems = items.filter((x) => x.eligible && x.state === "known" && x.main);
  if (items.length === 1 && knownItems.length === 1) {
    const single = knownItems[0], row = single.main, ratio = row?.ratio ?? null;
    const text = single.unlimited ? "不限额" : row?.unit === "%" ? ((kind === "antigravity" || kind === "gemini") ? agPctText(ratio) : quotaPct(ratio)) : `${quotaFmtAmt(row.remain)} ${row.unit}`;
    return { title: `${label} · ${single.name}`, kind: single.unlimited ? "free" : ratio !== null ? "limit" : "accounts", account: { name: single.name }, label: text, ratio, tone: quotaToneByRatio(ratio), summary, rows: single.rows };
  }
  const ratios = knownItems.map((x) => x.main?.ratio).filter((r) => r !== null && r !== void 0 && Number.isFinite(r));
  const avgRatio = ratios.length ? quotaClamp01(ratios.reduce((a, b) => a + b, 0) / ratios.length) : null;
  const chipLabel = avgRatio !== null ? `${quotaPct(avgRatio)} · ${knownItems.length}/${items.length} 号` : knownItems.length ? `${knownItems.length}/${items.length} 号有额度` : `号池 ${items.length}`;
  return { title, kind: avgRatio !== null ? "limit" : "pool", label: chipLabel, ratio: avgRatio, tone: counts.empty + counts.limited === items.length ? "err" : counts.failed ? "warn" : avgRatio !== null ? quotaToneByRatio(avgRatio) : "", summary, rows };
}

function buildQuotaChipView(insight, meta = {}) {
  const rec = insight?.recognition || {};
  const q = insight?.quota || null;
  const u = insight?.usage || {};
  const rl = u.rateLimits || null;
  const base = {
    providerName: String(meta.providerName || rec.label || rec.badge || "").trim().slice(0, 80),
    model: String(meta.model || "").slice(0, 120)
  };
  const done = (v) => ({ ...base, ...v });

  if (q?.mode === "arena" && typeof meta.requestId === "string") {
    const view = arenaScopedChip(q, meta);
    if (q.callerBudget) {
      const cb = q.callerBudget;
      const budgets = [];
      for (const [k, label] of [["daily", "每日"], ["weekly", "每周"], ["monthly", "每月"]]) {
        const total = toFiniteNum(cb[k + "Limit"]), used = toFiniteNum(cb[k + "Used"]);
        if (total > 0 && used !== null) budgets.push(arenaAmountRow(`调用方 · ${label}`, Math.max(0, total - used), total, "tok", 0));
      }
      const budget = primaryQuotaRow(budgets);
      if (budgets.length) {
        if (!view) return done({ kind: "limit", title: `${cb.name || "调用方"}${cb.disabled ? " · 已停用" : ""}`, label: `预算 ${quotaFmtNum(budget.remain)} tok`, ratio: budget.ratio, tone: budget.tone, rows: budgets });
        if (view.ratio == null && !view.tone && !view.rows.some((r) => Number.isFinite(r.remain))) {
          Object.assign(view, { kind: "limit", label: `预算 ${quotaFmtNum(budget.remain)} tok`, ratio: budget.ratio, tone: budget.tone });
        }
        view.rows.push(...budgets);
      }
    }
    return view ? done(view) : null;
  }
  if (rec.isArena && !q) return null;

  // 1) Arena 模型助手：调用方预算 → 实际服务所选模型的账号 → 号池
  if (q && q.mode === "arena") {
    const pools = Array.isArray(q.pools) ? q.pools : [];
    const codexRows = codexWindowRows(rl);
    if (q.callerBudget) {
      const cb = q.callerBudget;
      const wins = [["dailyLimit", "dailyUsed", "每日"], ["weeklyLimit", "weeklyUsed", "每周"], ["monthlyLimit", "monthlyUsed", "每月"]]
        .filter(([l]) => Number(cb[l]) > 0)
        .map(([l, us, name]) => {
          const lim = Number(cb[l]), used = Number(cb[us]) || 0, r = quotaClamp01((lim - used) / lim);
          return { label: name, remain: Math.max(0, lim - used), unit: "tok", value: `${quotaFmtNum(Math.max(0, lim - used))} / ${quotaFmtNum(lim)} tok`, ratio: r, tone: quotaToneByRatio(r), sub: "" };
        });
      if (wins.length) {
        const worst = primaryQuotaRow(wins) || wins[0];
        return done({
          kind: "limit", ratio: worst.ratio, tone: worst.tone, label: quotaPct(worst.ratio),
          title: `${cb.name || "调用方"}${cb.disabled ? " · 已停用" : ""}`, rows: wins
        });
      }
    }
    // hark-quota-serving-20261214: 分类密钥按密钥找号池；总密钥 / 调用方密钥按模型前缀（WorkBuddy：、GPT：…）找号池。
    // hark-quota-accounts-20261214: 分类密钥但该分类没有号池（Kiro / AWS / Hark…）时按密钥的分类
    // allde-catalog-region-20261215 / allde-nosuffix-dot-20261215: WorkBuddy / Qoder 按区域分号池——区域只由提供商定（密钥 workbuddy-cn / -intl、qoder-cn / -global，
    //   或内置提供商 ID、提供商名称；模型名两区相同，不看模型名）；只算该区域的号，该区域没有号就隐藏；
    //   旧整体密钥 / 看不出区域的提供商不显示额度，不退回合并两区的整体数字
    const region = String(q.region || "");
    if (isArenaLegacyWholeKind(q.arenaKind)) return null;
    const regionLabel = region ? String(q.arenaKindLabel || "") : "";
    const keyKind0 = q.arenaBaseKind ? arenaScopeBaseKind(q.arenaBaseKind) : "";
    const keyKind = keyKind0 && ARENA_ACCOUNT_KINDS.has(keyKind0) ? keyKind0 : "";
    const isGeminiModel = arenaGeminiWebModel(base.model);
    const poolKind = isGeminiModel
      ? "gemini"
      : (q.scopedPool ? q.scopedPool.kind : (keyKind || arenaPoolKindForModel(base.model)));
    const sp = q.scopedPool || (poolKind ? pools.find((x) => x.kind === poolKind) : null) || null;
    // 网关追踪的最近一次「选中」：只认同一号池、24 小时内的记录
    const lpRaw = q.lastPicks ? (((poolKind === "antigravity" || poolKind === "gemini") && agLastPickFrom(q.lastPicks, base.model, q.accountSets?.[poolKind]?.members)) || (arenaScopeBaseKind(q.arenaKind) === poolKind && q.lastPicks[q.arenaKind]) || q.lastPicks[poolKind] || null) : null;
    const lastPick = lpRaw && Number(lpRaw.at) > Date.now() - 24 * 3600e3 ? lpRaw : null;
    const kindLabel = isGeminiModel ? "Gemini" : (poolKind === "workbuddy" || poolKind === "qoder") && regionLabel ? regionLabel : q.scopedPool ? (q.arenaKindLabel || sp?.label) : (sp?.label || q.arenaKindLabel);
    if ((poolKind === "workbuddy" || poolKind === "qoder") && !region) return null;
    // hark-quota-accounts-20261214: 号池模式只显示服务账号的实际额度；没有就隐藏（不退回号池数字）
    if (ARENA_ACCOUNT_KINDS.has(poolKind)) {
      const av = buildArenaAccountView(poolKind, q.accountSets ? q.accountSets[poolKind] : null, { model: base.model, lastPick, region, kindLabel });
      return av ? done(av) : null;
    }
    if (sp) {
      const served = buildArenaServingView(sp, { model: base.model, lastPick, region, rl, codexRows, kindLabel });
      return served ? done(served) : null; // 对上了号池但没有实际额度数据：隐藏
    }
    if (codexRows.length) {
      const worst = primaryQuotaRow(codexRows) || codexRows[0];
      return done({ kind: "limit", ratio: worst.ratio, tone: worst.tone, label: quotaRowText(worst), title: "Codex", rows: codexRows });
    }
    // 认不出服务账号（总密钥 + 不带分类前缀的模型）：只列各号池的数字
    // hark-chat-quota-20261215: 各号池按同一套规则取实际额度（与选中对应模式的模型时额度指示一致），不再列账号数 / 已验模型数；没有实际额度的号池不列
    if (pools.length) {
      const rows = [];
      for (const p of pools) {
        // allde-catalog-region-20261215: WorkBuddy / Qoder 按区域各一行（没有该区域账号的那行不列）
        const regs = p.kind === "workbuddy" ? [["cn", "workbuddy-cn"], ["intl", "workbuddy-intl"]] : p.kind === "qoder" ? [["cn", "qoder-cn"], ["global", "qoder-global"]] : [["", ""]];
        for (const [rg, rk] of regs) {
          const lbl = rk ? OC_ARENA_CATEGORY_META[rk].label : String(p.label || p.kind);
          let v = null;
          try {
            v = ARENA_ACCOUNT_KINDS.has(p.kind)
              ? buildArenaAccountView(p.kind, q.accountSets ? q.accountSets[p.kind] : null, { model: "", lastPick: null, region: rg, kindLabel: lbl })
              : buildArenaServingView(p, { model: "", lastPick: null, region: rg, rl, codexRows: [], kindLabel: lbl });
          } catch { v = null; }
          if (v) rows.push({ label: lbl, value: String(v.label || ""), ratio: v.ratio ?? null, tone: v.tone || "", sub: "" });
        }
      }
      if (!rows.length) return null;
      const live = rows.filter((x) => x.tone !== "err").length;
      return done({ kind: "pool", ratio: null, tone: !live ? "err" : "", label: `号池 有额度 ${live}/${rows.length}`, title: "模型助手号池 · 实际额度", rows });
    }
    return null;
  }

  // 2) Codex 百分比限额窗口（响应头 x-codex-*）
  {
    const wins = codexWindowRows(rl);
    if (wins.length && !q?.ok) {
      const worst = primaryQuotaRow(wins) || wins[0];
      return done({ kind: "limit", ratio: worst.ratio, tone: worst.tone, label: quotaRowText(worst), title: base.providerName || "Codex", rows: wins });
    }
  }

  // 3) 官方/中转余额接口
  if (q && q.ok) {
    const sym = q.symbol || (q.currency === "USD" ? "$" : "¥");
    const title = [base.providerName, q.accountName && arenaTraceMask(q.accountName)].filter(Boolean).join(" · ") || "余额";
    const others = codexWindowRows(rl);
    if (q.keyUnlimited && q.accountBalance != null) {
      others.push({ label: "密钥限额", value: "不限额" });
    }
    if (q.accountBalance != null && q.keyLimitRemaining != null) {
      const keyBinds = q.keyLimitRemaining <= q.accountBalance;
      others.push({ label: keyBinds ? "账户余额" : "密钥剩余", value: quotaFmtMoney(keyBinds ? q.accountBalance : q.keyLimitRemaining, sym) });
    }
    for (const [key, label] of [["usageDaily", "今日花费"], ["usageWeekly", "本周花费"], ["usageMonthly", "本月花费"]]) {
      if (toFiniteNum(q[key]) !== null) others.push({ label, value: quotaFmtMoney(q[key], sym) });
    }
    if (Array.isArray(q.currencies) && q.currencies.length > 1) {
      for (const c of q.currencies) if (c && c.currency !== q.currency) others.push({ label: `${c.currency} 余额`, value: quotaFmtMoney(c.total, c.currency === "USD" ? "$" : "¥"), ratio: null, tone: "", sub: Number(c.free) > 0 ? `赠金 ${quotaFmtMoney(c.free, c.currency === "USD" ? "$" : "¥")}` : "" });
    }
    const split = Number(q.freeRemaining) > 0 && Number(q.paidRemaining) > 0 ? `赠金 ${quotaFmtMoney(q.freeRemaining, sym)} · 充值 ${quotaFmtMoney(q.paidRemaining, sym)}` : "";
    if (q.unlimited) return done({ kind: "free", ratio: null, tone: "", label: "不限额", title, rows: [{ label: "额度上限", value: "不限额", sub: q.used != null ? `已用 ${quotaFmtMoney(q.used, sym)}` : "" }, ...others] });
    if (Number(q.total) > 0 && q.remaining !== null && q.remaining !== void 0) {
      const r = quotaClamp01(q.remaining / q.total), tone = quotaToneByRatio(r);
      return done({ kind: "limit", ratio: r, tone, label: quotaFmtMoney(q.remaining, sym), title, rows: [{ label: "额度", value: `${quotaFmtMoney(q.remaining, sym)} / ${quotaFmtMoney(q.total, sym)}`, ratio: r, tone, sub: split }, ...others] });
    }
    if (q.remaining !== null && q.remaining !== void 0) {
      const empty = q.available === false || Number(q.remaining) <= 0;
      return done({ kind: "balance", ratio: null, tone: empty ? "err" : "", label: quotaFmtMoney(q.remaining, sym), title, rows: [{ label: "余额", value: quotaFmtMoney(q.remaining, sym), ratio: null, tone: empty ? "err" : "", sub: split }, ...others] });
    }
    if (q.isFreeTier || others.length) return done({ kind: "balance", ratio: null, label: q.isFreeTier ? "免费层" : "用量", title, rows: others });
  }

  // 4) 通用速率限制响应头（x-ratelimit-* / anthropic-ratelimit-*）
  if (rl) {
    const rows = [];
    if (Number(rl.reqLimit) > 0 && rl.reqRemaining !== void 0 && rl.reqRemaining !== null) {
      const r = quotaClamp01(rl.reqRemaining / rl.reqLimit);
      rows.push({ label: "请求数", value: `${rl.reqRemaining} / ${rl.reqLimit}`, ratio: r, tone: quotaToneByRatio(r), sub: rl.reqReset ? `${rl.reqReset} 重置` : "" });
    }
    if (Number(rl.tokLimit) > 0 && rl.tokRemaining !== void 0 && rl.tokRemaining !== null) {
      const r = quotaClamp01(rl.tokRemaining / rl.tokLimit);
      rows.push({ label: "Token", value: `${quotaFmtNum(rl.tokRemaining)} / ${quotaFmtNum(rl.tokLimit)}`, ratio: r, tone: quotaToneByRatio(r), sub: rl.tokReset ? `${rl.tokReset} 重置` : "" });
    }
    if (rows.length) {
      const worst = rows.reduce((a, b) => b.ratio < a.ratio ? b : a);
      return done({ kind: "limit", ratio: worst.ratio, tone: worst.tone, label: `速率 ${quotaPct(worst.ratio)}`, title: `${base.providerName || "API"} · 速率剩余`, rows });
    }
  }
  // 无法获取实际余额 / 额度 / 号池数据时不显示右下角指示
  return null;
}

// hark-turn-cost-20261214: 对话「运行中 / 回复完成」那一行 token 后面的「实际消耗」。
// buildCostMetrics 把一次额度读取压成可比较的读数（都按“越用越大”的方向），diffCostMetrics 用开始时与现在的两次读数求差。
// 只用真实读到的数：Codex 响应头 x-codex-*-used-percent、模型助手号池剩余（积分 / 额度）、调用方预算已用、官方 / 中转余额接口。
// 读不到、没变化或数据不可比（窗口已重置、余额被充值）时返回 null，界面不显示。绝不按价格表估算。
function costCodexMetrics(rl, sourceLabel) {
  const out = [];
  if (!rl) return out;
  for (const slot of ["primary", "secondary"]) {
    const used = Number(rl[`${slot}UsedPct`]);
    if (rl[`${slot}UsedPct`] === void 0 || rl[`${slot}UsedPct`] === null || !Number.isFinite(used)) continue;
    out.push({
      id: `codex:${slot}`, kind: "pct", value: used, display: used, group: `hdr:${slot}`, windowMin: Number(rl[`${slot}WindowMin`]) || 0, live: true,
      label: `${quotaWindowLabel(rl[`${slot}WindowMin`]) || (slot === "primary" ? "短周期" : "长周期")}窗口`,
      resetAt: Number(rl[`${slot}ResetAt`]) || 0, at: Number(rl.at) || 0,
      source: sourceLabel || "响应头 x-codex-*-used-percent"
    });
  }
  return out;
}
// allde-quota-patch-20261215: 与 buildQuotaChipView 同口径的号池类别（Gemini 网页版在调用处先判掉）
function costArenaPoolKind(q, model) {
  if (!q) return "";
  if (arenaGeminiWebModel(model)) return "gemini";
  if (q.scopedPool && q.scopedPool.kind) return q.scopedPool.kind;
  const k0 = q.arenaBaseKind ? arenaScopeBaseKind(q.arenaBaseKind) : "";
  if (k0 && ARENA_ACCOUNT_KINDS.has(k0)) return k0;
  return arenaPoolKindForModel(model);
}
const AG_COST_SOURCE = "模型助手反重力账号库（agy usage）里该号的 5 小时 / 每周窗口";
function costAgMetrics(q, model, providerName) {
  const set = q.accountSets ? q.accountSets.antigravity : null;
  const clean = agCleanModel(model);
  const fam = agQuotaFamily(clean);
  const metrics = [];
  const accounts = [];
  for (const m of (set && Array.isArray(set.members) ? set.members : [])) {
    accounts.push({ id: m.id, name: m.name, quotaAt: Number(m.quotaAt) || 0, lastUsedAt: Number(m.lastUsedAt) || 0 });
    const grp = clean ? agFamilyGroup(m, clean, fam) : null;
    if (!grp) continue;
    for (const b of grp.buckets) {
      if (!b.known || !Number.isFinite(b.frac)) continue;
      const used = (1 - Math.max(0, Math.min(1, b.frac))) * 100;
      metrics.push({ id: `ag:${m.id}:${b.win}`, kind: "agpct", acct: m.id, account: m.name, win: b.win, group: grp.name, value: used, display: used, windowMin: agWindowMinutes(b.win), label: `${agWindowLabel(b.win)}窗口`, resetAt: Number(b.resetAt) || 0, at: Number(m.quotaAt) || 0, source: AG_COST_SOURCE });
    }
  }
  const lp = agLastPickFrom(q.lastPicks, model, set?.members);
  return { providerName: providerName || (arenaGeminiWebModel(model) ? "Gemini" : String(q.arenaKindLabel || "反重力")), metrics, ag: { model: clean, pick: lp ? { name: String(lp.name || ""), at: Number(lp.at) || 0 } : null, accounts } };
}
// allde-quota-patch-20261215: 反重力本轮消耗。返回 { resolved, view }：
//   resolved=false 时 view 是「未知」视图（原因写在悬停行里）；只在 opts.final（最后一次读取）时才把它交给界面，之前不显示。
//   确定账号：网关「[反重力] 选中 X」且时间不早于本轮开始；找不到时退到账号库里本轮内唯一用过的号（LastUsedUtc）。
//   读数可用：开始时该号的读数要在它上次使用之后刷新过（否则差值会把上一轮算进来）；结束后要在本轮最后一次使用之后刷新过。
//   窗口重置时间变了（窗口已重置）不可比；刷新后读数没变也算未知——不估算。
function agDiffCost(base, now, opts = {}) {
  const startedAt = Number(opts.startedAt) || 0;
  const provider = now.providerName || base.providerName || "";
  const ag = now.ag || {};
  const accounts = Array.isArray(ag.accounts) ? ag.accounts : [];
  const unknown = (reason, rows = []) => ({ resolved: false, view: { kind: "unknown", text: "额度消耗未知", title: "实际额度消耗", provider, source: AG_COST_SOURCE, rows: [["原因", reason], ...rows], metric: "ag:unknown" } });
  let acct = null, pickSrc = "";
  if (ag.pick && ag.pick.name && ag.pick.at >= startedAt - 5e3) { acct = accounts.find((a) => a.name === ag.pick.name) || null; pickSrc = "网关统计「[反重力] 选中」"; }
  if (!acct) {
    const usedNow = accounts.filter((a) => a.lastUsedAt >= startedAt);
    if (usedNow.length === 1) { acct = usedNow[0]; pickSrc = "账号库：本轮内唯一用过的号"; }
  }
  if (!acct) return unknown("没找到这一轮实际使用的反重力账号（网关统计里还没有本轮的「[反重力] 选中」）");
  const who = [["账号", `${acct.name}（${pickSrc}）`]];
  const nowM = now.metrics.filter((m) => m.kind === "agpct" && m.acct === acct.id);
  const baseM = Array.isArray(base.metrics) ? base.metrics.filter((m) => m.kind === "agpct" && m.acct === acct.id) : [];
  if (!nowM.length || !baseM.length) return unknown("该账号没有这个模型的 5 小时 / 每周窗口读数", who);
  const bAcct = (base.ag && Array.isArray(base.ag.accounts) ? base.ag.accounts : []).find((a) => a.id === acct.id) || null;
  if (bAcct && bAcct.lastUsedAt > bAcct.quotaAt + 2e3) return unknown("开始时该号的额度读数还没刷新（上一轮的用量还没计入），无法求差", who);
  const refreshed = acct.quotaAt > 0 && acct.quotaAt >= acct.lastUsedAt && acct.quotaAt > (bAcct ? bAcct.quotaAt : 0) && acct.quotaAt >= startedAt;
  if (!refreshed) return unknown("本轮结束后该号的额度读数还没刷新", who);
  // allde-ag-real-quota-20261216: 开始时窗口还没用过（已用 0%）也可比——未使用的窗口重置时间随读取时间滚动 / 首次使用时才定下，
  //   这时结束读数的已用百分比全部来自本轮（同号别的使用见悬停说明）
  const comparable = (b, m) => !b.resetAt || !m.resetAt || Math.abs(b.resetAt - m.resetAt) <= 3 * 60e3 || b.value <= 0.005;
  const pairs = nowM.map((m) => [baseM.find((b) => b.id === m.id), m]).filter(([b]) => b);
  if (!pairs.length) return unknown("开始与结束的窗口对不上", who);
  const rows = [...who, ...pairs.map(([b, m]) => [m.label, comparable(b, m) ? `已用 ${costFmtPct(b.value)} → ${costFmtPct(m.value)}` : `已重置（${costFmtPct(b.value)} → ${costFmtPct(m.value)}，不可比）`, m.resetAt > Date.now() ? `${quotaFmtTime(m.resetAt)} 重置` : ""])];
  const moved = pairs.filter(([b, m]) => comparable(b, m) && m.value - b.value > 0).sort((x, y) => (x[1].windowMin || Infinity) - (y[1].windowMin || Infinity));
  if (!moved.length) return unknown("刷新后读数没有变化", rows.slice(1));
  const [b, m] = moved[0];
  const d = m.value - b.value;
  // allde-ag-real-quota-20261216: agy usage 的剩余比例精度到万分之一，单轮常见 0.01%–0.1%，小于 0.1% 时保留两位小数
  const txt = d >= 0.095 ? costFmtPct(d) : Math.round(d * 100) / 100 > 0 ? `${Math.round(d * 100) / 100}%` : "<0.01%";
  // allde-ag-real-quota-20261216: 显示为「额度 -x%（5 小时）」：取有变化的最短窗口，其它窗口在悬停行里
  return { resolved: true, view: { kind: "pct", text: `额度 -${txt}（${agWindowLabel(m.win)}）`, title: "实际额度消耗", provider, source: m.source, window: m.label, rows, metric: m.id, shared: true } };
}
// allde-quota-patch-20261215: 本轮消耗还在等反重力额度刷新（模型助手 v1974 每轮结束后刷新 agy usage，同一号 60 秒节流、窗口末尾补刷）
function costAwaitsQuotaRefresh(base, now, opts = {}) {
  if (now?.turnQuota) {
    if (now.turnQuota.pending > 0) return (opts.retry || 0) < 12;
    if (now.turnQuota.measured > 0 || now.turnQuota.free > 0) return false;
  }
  if (now?.arenaTurn && base?.arenaTurn === now.arenaTurn) {
    if (!base.metrics.length) return (opts.retry || 0) < 3;
    const diff = arenaTurnDiff(base, now, opts);
    if (diff && !diff.pending) return false;
    // 未取得归属只短暂等网关落盘；异步结算与反重力额度可能延迟 45-60 秒以上。
    return (opts.retry || 0) < (now.instances.length ? (now.arenaKind === "antigravity" ? 6 : 5) : 3);
  }
  if (!base || !now || !now.ag || !Array.isArray(now.metrics)) return false;
  try { return !agDiffCost(base, now, opts).resolved; } catch { return false; }
}

// 开始时尚不知道谁会服务本轮，保留候选的数值快照。结束只比较网关确认过的实例；
// 不把未选中号的变动、跨周期读数、套餐变更或重名账号当成本轮扣费。
function arenaTurnMetrics(q, meta, providerName) {
  const { turnKey, turn, items, label, kind } = arenaScopeSnapshot(q, { ...meta, metricsOnly: true });
  const seen = new Set(), duplicates = new Set(), metrics = [], concurrency = {};
  for (const x of items) {
    if (!x.key || x.unlimited) continue;
    if (turn?.verifiedTail && Array.isArray(turn.otherRecords)) {
      let otherCalls = 0, otherTokens = 0;
      for (const o of turn.otherRecords) {
        const hitDigest = x.memberId && o.quotaTurn && o.quotaInstance && quotaDigest(`${o.quotaTurn}|${x.memberId}`) === o.quotaInstance;
        const hitName = !hitDigest && o.pickedName && (o.pickedName === x.m.rawName || o.pickedName === x.m.name || o.pickedName === x.m.rawDisplay);
        if (hitDigest || hitName) {
          otherCalls += 1;
          otherTokens += Math.max(0, Number(o.tokens) || 0);
        }
      }
      concurrency[x.key] = {
        otherCalls,
        otherTokens,
        turnCalls: turn.calls || 0,
        turnTokens: turn.estTotal || turn.total || 0
      };
    }
    for (const row of x.rows) {
      if (!Number.isFinite(row.remain)) continue;
      const id = `${x.key}:${row.label}:${row.unit}`;
      if (seen.has(id)) { duplicates.add(id); continue; }
      seen.add(id);
      metrics.push({
        id, instance: x.key, account: x.name, label: row.label, unit: row.unit, remain: row.remain, windowMin: row.windowMin,
        limit: row.total, resetAt: row.resetAt, at: row.observedAt || x.updatedAt,
        lastUsedAt: x.m.lastUsedAt || 0,
        successCount: typeof x.m.success === "number" ? x.m.success : void 0
      });
    }
  }
  return {
    arenaTurn: turnKey, arenaKind: kind, providerName: providerName || label,
    calls: turn?.calls || 0, current: turn?.current || "", instances: [...(turn?.instances || [])],
    verifiedTail: !!turn?.verifiedTail,
    concurrency: turn?.verifiedTail ? concurrency : void 0,
    turnCredits: turn?.creditSteps > 0 ? turn.credits : void 0,
    turnCreditSteps: turn?.creditSteps || 0,
    turnCostUsd: turn?.costSteps > 0 ? turn.costUsd : void 0,
    turnCostSteps: turn?.costSteps || 0,
    turnQuota: turn?.turnQuota || summarizeTurnQuota(turn),
    metrics: metrics.filter((m) => !duplicates.has(m.id))
  };
}

function arenaTurnDiff(base, now, opts = {}) {
  if (!now.arenaTurn || base.arenaTurn !== now.arenaTurn) return null;
  const gwView = arenaGatewayQuotaView(now.turnQuota, now.providerName, opts);
  if (gwView) return gwView;
  if (base.arenaKind !== now.arenaKind) return null;
  const before = new Map(base.metrics.map((m) => [m.id, m]));
  const selected = new Set(now.instances || []);
  // 在网关未写 quotaInstance 时，靠本轮 calls > 0 + 账号成功计数唯一定位实际服务账号
  if (!selected.size && now.calls > 0 && ["cursor", "devin", "poe", "zed", "factory", "mira", "trae", "amp", "perplexity", "github", "abacus", "augment", "serpentai"].includes(now.arenaKind)) {
    const movedInstances = new Set();
    for (const m of now.metrics) {
      const b = before.get(m.id);
      if (b && typeof m.successCount === "number" && typeof b.successCount === "number" && m.successCount > b.successCount) {
        movedInstances.add(m.instance);
      }
    }
    if (movedInstances.size === 1 || (movedInstances.size > 0 && movedInstances.size <= now.calls)) {
      for (const inst of movedInstances) selected.add(inst);
    }
  }
  const rows = [], changed = [];
  let anyConcurrentShare = false;
  for (const m of now.metrics) {
    if (!selected.has(m.instance)) continue;
    const b = before.get(m.id);
    if (!b || b.limit !== m.limit || b.remain <= m.remain) continue;
    if (m.at && (m.at < (opts.startedAt || 0) - 1000 || m.at < b.at)) continue;
    if (b.resetAt && b.resetAt <= Date.now()) continue;
    if (b.resetAt && m.resetAt && Math.abs(b.resetAt - m.resetAt) > 180000 && b.remain !== b.limit) continue;
    if (now.arenaKind === "antigravity" && (b.lastUsedAt > b.at + 2000 || m.at <= b.at || m.at < m.lastUsedAt)) continue;
    const rawDelta = b.remain - m.remain;
    let delta = rawDelta;
    const conc = now.concurrency?.[m.instance];
    const extraSuccess = (typeof m.successCount === "number" && typeof b.successCount === "number" && now.calls > 0)
      ? Math.max(0, (m.successCount - b.successCount) - now.calls)
      : 0;
    const otherCalls = Math.max(conc?.otherCalls || 0, extraSuccess);
    const fmt = (n) => m.unit === "%" ? costFmtPct(n) : m.unit === "USD" ? costFmtMoney(n, "$") : `${costFmtUnits(n)} ${m.unit}`;
    if (otherCalls > 0) {
      anyConcurrentShare = true;
      const useTok = (conc?.turnTokens || 0) > 0 && (conc?.otherTokens || 0) > 0 && (conc?.otherCalls || 0) >= otherCalls;
      const turnW = useTok ? conc.turnTokens : Math.max(1, conc?.turnCalls || now.calls || 1);
      const totalW = useTok ? conc.turnTokens + conc.otherTokens : turnW + otherCalls;
      const share = Math.max(0.01, Math.min(1, turnW / totalW));
      delta = rawDelta * share;
      rows.push([`${m.account} · ${m.label}`, `${fmt(b.remain)} → ${fmt(m.remain)}`, `本轮按占比折算 ${fmt(delta)}（同实例并发 ${Math.max(1, conc?.turnCalls || now.calls || 1)}/${Math.max(1, conc?.turnCalls || now.calls || 1) + otherCalls} 次）`]);
    } else {
      rows.push([`${m.account} · ${m.label}`, `${fmt(b.remain)} → ${fmt(m.remain)}`, `减少 ${fmt(delta)}`]);
    }
    changed.push({ ...m, delta });
  }
  if (!changed.length) return null;
  const first = primaryQuotaRow(changed);
  // 周/月并行窗口不可相加。只有同一类、可累加的数值额度跨号才合计。
  const additive = first.unit !== "%" && changed.every((m) => m.unit === first.unit && m.label === first.label);
  const sumVal = changed.reduce((n, x) => n + x.delta, 0);
  const fmtUnit = (v, u) => u === "USD" ? costFmtMoney(v, "$") : `${costFmtUnits(v)} ${u}`;
  const text = additive ? fmtUnit(sumVal, first.unit) :
    new Set(changed.map((x) => x.instance)).size > 1 ? "多实例消耗" : first.unit === "%" ? `额度 -${costFmtPct(first.delta)}（${first.label}）` : `${first.label} -${fmtUnit(first.delta, first.unit)}`;
  const shared = now.verifiedTail ? anyConcurrentShare : true;
  return { kind: first.unit === "%" ? "pct" : first.unit === "USD" ? "money" : "units", text, title: "本轮额度变化", provider: now.providerName,
    source: "模型助手 · 本轮服务实例的前后读数", rows, metric: "arena:instance", shared };
}

function buildCostMetrics(insight, meta = {}) {
  const rec = insight?.recognition || {};
  const q = insight?.quota || null;
  const rl = insight?.usage?.rateLimits || null;
  const metrics = [];
  const providerName = String(meta.providerName || rec.label || rec.badge || "").trim().slice(0, 80);
  if (q?.mode === "arena" && typeof meta.requestId === "string") {
    const tm = arenaTurnMetrics(q, meta, providerName);
    if (!tm.metrics.length && !q.accountSets && rl) {
      return { providerName: tm.providerName, metrics: costCodexMetrics(rl, "响应头 x-codex-*-used-percent（经模型助手转发）") };
    }
    return tm;
  }
  if (rec.isArena && !q) return { providerName, metrics: costCodexMetrics(rl, "响应头 x-codex-*-used-percent（经模型助手转发）") };
  if (q && q.mode === "arena") {
    // allde-quota-patch-20261215: 反重力——读模型助手账号库里每个号该模型族分组的 5 小时 / 每周窗口（agy usage 的 RemainingFraction），
    //   换成「已用百分比」；求差时只看网关「[反重力] 选中」的那个号（见 agDiffCost）。不混入 x-codex-* 响应头和号池数字。
    if (costArenaPoolKind(q, meta.model) === "antigravity") return costAgMetrics(q, meta.model, providerName);
    metrics.push(...costCodexMetrics(rl, "响应头 x-codex-*-used-percent（经模型助手转发）"));
    // arena-turn-isolation-20261221: 严禁把整个号池所有开启 API 实例的总余额（pool:*）或跨会话调用方累计（budget:*）当作单轮对话消耗。
    // 无 requestId 时仅在单账号 Codex 场景保留单号窗口读数（供离线契约测试）。
    let sp = q.scopedPool || (() => { const k = arenaPoolKindForModel(meta.model); return k && Array.isArray(q.pools) ? q.pools.find((x) => x.kind === k) || null : null; })();
    if (sp && sp.kind === "chatgpt2api" && Array.isArray(sp.members) && /^(codex|dot)$/.test(gptModelChannel(meta.model).ch)) {
      const cm = sp.members.filter((m) => m.source === "codex" || (m.rank || 1) >= 2);
      if (cm.length) sp = { ...summarizeGptMembers(cm, "GPT2API · Codex 账号"), features: [] };
    }
    if (sp && sp.kind === "chatgpt2api" && Array.isArray(sp.members) && /^(codex|dot)$/.test(gptModelChannel(meta.model).ch)) {
      const winMembers = sp.members.filter((m) => m && m.codexWin);
      if (winMembers.length === 1) {
        const m = winMembers[0];
        for (const w of m.codexWin.wins) {
          if (!Number.isFinite(w.used)) continue;
          metrics.push({ id: `gpt:${m.codexWin.id}:${w.kind || w.windowMin}`, kind: "pct", value: w.used, display: w.used, group: `w${w.windowMin || w.kind}`, windowMin: w.windowMin, label: `${quotaWindowLabel(w.windowMin) || w.label || "用量"}窗口`, account: "", resetAt: w.resetAt, at: m.codexWin.at, source: "模型助手 GPT2API 账号记录的 Codex 已用百分比", shared: true });
        }
      }
    }
    return { providerName: providerName || String(q.arenaKindLabel || "模型助手"), metrics };
  }
  metrics.push(...costCodexMetrics(rl));
  if (q && q.ok && q.remaining !== null && q.remaining !== void 0 && Number.isFinite(Number(q.remaining)) && !q.unlimited) {
    metrics.push({ id: `bal:${q.currency || q.symbol || ""}`, kind: "money", value: -Number(q.remaining), display: Number(q.remaining), symbol: q.symbol || (q.currency === "USD" ? "$" : "¥"), currency: q.currency || "", label: "余额", at: Number(q.fetchedAt) || 0, source: `余额差（${q.source || "余额接口"}）`, shared: true });
  }
  return { providerName, metrics };
}
function costFmtPct(v) {
  const n = Math.max(0, Number(v) || 0);
  return n > 0 && n < 0.01 ? "<0.01%" : `${Math.round(n * 100) / 100}%`;
}
function costFmtUnits(v) {
  const n = Math.max(0, Number(v) || 0);
  return n > 0 && n < 0.0001 ? "<0.0001" : String(+n.toFixed(4));
}
function costFmtMoney(v, sym) {
  const n = Math.max(0, Number(v) || 0);
  const s = sym || "¥";
  if (n === 0) return `${s}0`;
  if (n < 0.0001) return n < 0.000001 ? `<${s}0.000001` : `${s}${+n.toFixed(6)}`;
  if (n < 0.1) return `${s}${n.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}`;
  if (n < 1) return `${s}${n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")}`;
  return `${s}${n.toFixed(2)}`;
}
// base / now：buildCostMetrics 的结果；opts.startedAt：本轮开始时间（毫秒）。返回 { text, title, source, rows, metric } 或 null
function diffCostMetrics(base, now, opts = {}) {
  if (!base || !now || !Array.isArray(base.metrics) || !Array.isArray(now.metrics)) return null;
  if (base.accountKey && now.accountKey && base.accountKey !== now.accountKey) return null;
  if (base.arenaTurn || now.arenaTurn) return arenaTurnDiff(base, now, opts);
  // allde-quota-patch-20261215: Gemini 网页版不显示本轮消耗；反重力只按所选号的窗口求差，读不到就在最后一次读取时显示「未知」
  if (now.gemini || base.gemini) return null;
  if (now.ag || base.ag) {
    if (!now.ag) return null;
    const r = agDiffCost(base, now, opts);
    // allde-ag-real-quota-20261216: 读不到 / 没刷新 / 读数没变都不显示（原来最后一次读取显示「额度消耗未知」）
    return r.resolved ? r.view : null;
  }
  const startedAt = Number(opts.startedAt) || 0;
  const pairs = [];
  for (const m of now.metrics) {
    const b = base.metrics.find((x) => x.id === m.id);
    if (!b) continue;
    pairs.push([b, m]);
  }
  const provider = now.providerName || base.providerName || "";
  // 1) Codex 百分比窗口：重置时间一致（同一账号、同一窗口）才可比；先看最短的窗口，没动再看更长的；号池里多个账号动了就合计
  const pct = pairs.filter(([, m]) => m.kind === "pct");
  if (pct.length) {
    const comparable = ([b, m]) => (!m.live || (m.at >= startedAt && (b.at < startedAt ? m.at > b.at : m.at >= b.at) && m.windowMin === b.windowMin)) && (!b.resetAt || b.resetAt > Date.now()) && (!b.resetAt || !m.resetAt || Math.abs(b.resetAt - m.resetAt) <= 3 * 60e3);
    const groups = new Map();
    for (const pr of pct) {
      const g = pr[1].group || pr[1].id;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(pr);
    }
    const ordered = [...groups.values()].sort((x, y) => (x[0][1].windowMin || Infinity) - (y[0][1].windowMin || Infinity));
    let chosen = null;
    for (const list of ordered) {
      const moved = list.filter((pr) => comparable(pr) && pr[1].value - pr[0].value > 0);
      // 严禁在无单轮归属时将多个同时变动的账号相加
      if (moved.length === 1) { chosen = { moved, sum: moved[0][1].value - moved[0][0].value, pick: moved[0][1] }; break; }
    }
    if (chosen) {
      const m = chosen.pick;
      const rows = pct.map(([bb, mm]) => [
        `${mm.account ? `${mm.account} · ` : ""}${mm.label}`,
        comparable([bb, mm]) ? `已用 ${costFmtPct(bb.value)} → ${costFmtPct(mm.value)}` : `已重置（${costFmtPct(bb.value)} → ${costFmtPct(mm.value)}，不可比）`,
        mm.resetAt > Date.now() ? `${quotaFmtTime(mm.resetAt)} 重置` : ""
      ]);
      if (chosen.moved.length > 1) rows.unshift(["合计", `${chosen.moved.length} 个账号`]);
      return { kind: "pct", text: `${costFmtPct(chosen.sum)} 额度`, title: "本轮额度变化", provider, source: m.source, window: m.label, rows, metric: m.id, shared: true };
    }
  }
  // 2) 号池积分 / 额度
  for (const [b, m] of pairs.filter(([, x]) => x.kind === "units")) {
    const d = m.value - b.value;
    if (!(d > 0)) continue;
    return { kind: "units", text: `${costFmtUnits(d)} ${m.unit}`, title: "实际消耗", provider, source: m.source, rows: [[m.label, `${costFmtUnits(b.display)} → ${costFmtUnits(m.display)} ${m.unit}`]], metric: m.id, shared: true };
  }
  // 3) 调用方预算：取变化最大的那个窗口，按占预算百分比显示
  const budgets = pairs.filter(([b, m]) => m.kind === "budget" && m.value - b.value > 0).sort((x, y) => (y[1].value - y[0].value) - (x[1].value - x[0].value));
  if (budgets.length) {
    const [b, m] = budgets[0];
    return { kind: "budget", text: `${costFmtPct(m.value - b.value)} ${m.label.replace(/^调用方/, "")}`, title: "实际预算消耗", provider, source: m.source, rows: budgets.map(([bb, mm]) => [mm.label, `已用 ${quotaFmtNum(bb.display)} → ${quotaFmtNum(mm.display)} / ${quotaFmtNum(mm.limit)} tok`]), metric: m.id, shared: true };
  }
  // 4) 余额差（充值 / 赠金到账会让余额变大，这种情况不可比，不显示）
  for (const [b, m] of pairs.filter(([, x]) => x.kind === "money")) {
    const d = m.value - b.value;
    if (!(d > 0) || !(m.at > startedAt)) continue;
    return { kind: "money", text: costFmtMoney(d, m.symbol), title: "实际花费", provider, source: m.source, rows: [["余额", `${costFmtMoney(b.display, m.symbol)} → ${costFmtMoney(m.display, m.symbol)}`]], metric: m.id, shared: true };
  }
  return null;
}
// 提供商在响应用量里直接回报的花费（OpenRouter usage.cost 等，按美元）或积分：逐步累加，最准，优先于差值
function reportedCostView(stats, providerName = "") {
  if (!stats) return null;
  const rows = [], parts = [];
  const steps = stats.steps || stats.reportedSteps;
  const record = (label, value, count) => {
    parts.push(value);
    rows.push([label, value, `回报 ${count} / ${steps || count} 步`]);
  };
  if (stats.costSteps > 0 && Number.isFinite(stats.costUsd)) record("费用", costFmtMoney(stats.costUsd, "$"), stats.costSteps);
  if (stats.creditSteps > 0 && Number.isFinite(stats.credits)) record("积分", `${costFmtUnits(stats.credits)} 积分`, stats.creditSteps);
  if (!parts.length) return null;
  const partial = [stats.costSteps, stats.creditSteps].some((n) => n > 0 && n < steps);
  return { kind: "reported", text: (partial ? "已报 " : "") + parts.join(" · "), title: partial ? "已回报的消耗" : "本轮消耗", provider: providerName, source: "提供商响应 usage", rows, metric: stats.costSteps ? "usage:cost" : "usage:credits" };
}

export {
  OC_ARENA_CATEGORY_META,
  OC_QUICK_PROVIDER_PRESETS,
  extractRateLimitHeaders,
  recordAllDeModelUsage,
  recordAllDeRateLimits,
  buildUsageViewForSignature,
  readArenaGatewayStats,
  readArenaTurnReceipt,
  readArenaTurnSummary,
  fetchArenaOverview,
  sanitizeArenaOverviewForUi,
  fetchProviderQuota,
  getCachedProviderInsight,
  clearAllDeUsageLedger,
  recognizeProvider,
  buildQuotaChipView,
  quotaTurnKey,
  arenaSessionRoute,
  localArenaInsight,
  buildArenaPoolView,
  pollArenaPoolChanges,
  pollArenaPoolChangesAsync,
  onProviderQuotaChanged,
  buildCostMetrics,
  diffCostMetrics,
  reportedCostView,
  arenaGatewayQuotaView,
  findArenaTpDirForRuntime,
  refreshArenaAgQuotaNow,
  costAwaitsQuotaRefresh
};
