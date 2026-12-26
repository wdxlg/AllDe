// member-custom.mjs — per-member (员工/API 成员) customization for 团队协作.
// All fields are optional; a member without them behaves exactly as before.
//   goal / backstory        personal prompt, layered ON TOP of the shared role instructions
//   tools                   allow-list over tool categories (null = unchanged)
//   writeScope              project-relative write paths/globs (null = unchanged)
//   confirm                 actions that need the user's approval before they run
//   reasoningEffort / temperature / maxOutputTokens   passed as the request `configuration`
//                           (the existing VS Code LM -> AllDe provider path: options.configuration
//                           is merged over the per-model settings and read as modelConfiguration)
//   fallbackModel           {vendor,id}; on a provider error / rate limit before any output, retry once with it
//   maxParallel             collab-instances: how many canvas nodes (independent instances) this member may have.
//                           Unset/null = 无限 (unlimited, the default). A finite limit only comes from the user (explicit integer >= 1)
//                           or is LEARNED at runtime when the provider really rejects concurrency (see 'detected limits' below);
//                           the effective limit is min(explicit, detected).
// Pure helpers only (node:path); the extension wires them into the chat turns and the native worker loop.
import path from 'node:path';
import { fail, modelReference } from './collaboration-contracts.mjs';

export const MEMBER_CUSTOM_KEYS = ['personaId', 'goal', 'backstory', 'tools', 'writeScope', 'confirm', 'reasoningEffort', 'temperature', 'maxOutputTokens', 'fallbackModel', 'maxParallel', 'modelConfig', 'modelConfigSummary', 'longTermMemory'];
export const MEMBER_TOOL_CATEGORIES = [
  { id: 'read', label: '读取文件', hint: 'read_files、search_files、find_files、list_directory、lsp、诊断' },
  { id: 'write', label: '写入文件', hint: 'apply_patch（新增 / 修改 / 删除 / 移动文件）' },
  { id: 'command', label: '运行命令', hint: 'run_command、send_command_input 及其输出 / 取消' },
  { id: 'browser', label: '浏览器 / 屏幕查看', hint: 'see_now 和名字含 browser 的内置工具' },
  // hark-winctl
  { id: 'desktop', label: '桌面控制（Skydive 操控 / 窗口）', hint: 'desktop_see、desktop_act、desktop_guide、desktop_prompt、desktop_uia 等 desktop_* 工具' }
];
export const MEMBER_CONFIRM_KINDS = [
  { id: 'command', label: '运行命令' },
  { id: 'delete', label: '删除文件' },
  { id: 'write', label: '任何文件写入' },
  { id: 'mcp', label: '调用 MCP 工具' }
];
export const MEMBER_REASONING_EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'disabled'];
const READ = new Set(['read_files', 'read_image', 'find_files', 'search_files', 'list_directory', 'get_diagnostics', 'lsp', 'codebase_search', 'bridge_search_sessions', 'search_sessions']);
const WRITE = new Set(['apply_patch']);
const COMMAND = new Set(['run_command', 'send_command_input', 'get_command_output', 'cancel_command']);
const COMMAND_RUN = new Set(['run_command', 'send_command_input']);

const text = (value, max) => { if (value == null) return null; const s = String(value).replace(/\r\n/g, '\n').trim().slice(0, max); return s || null; };
const has = (input, key) => input && Object.prototype.hasOwnProperty.call(input, key) && input[key] !== undefined;

export function mcpServerOf(name) { const m = /^ext__([a-z0-9_-]+?)__/i.exec(String(name || '')); return m ? m[1] : null; }
/** read | write | command | browser | mcp:<server> | control (always allowed: task/bridge/plan tools). */
export function toolCategory(name) {
  const n = String(name || '');
  const server = mcpServerOf(n); if (server) return 'mcp:' + server;
  if (WRITE.has(n)) return 'write';
  if (COMMAND.has(n)) return 'command';
  if (/^desktop_/.test(n)) return 'desktop'; // hark-winctl
  if (n === 'see_now' || /browser/i.test(n)) return 'browser';
  if (READ.has(n)) return 'read';
  return 'control';
}

export function normalizeScope(value) {
  if (value == null || value === '') return null;
  const source = Array.isArray(value) ? value : String(value).split(/\r?\n/);
  const out = [];
  for (const raw of source) {
    let item = String(raw ?? '').trim().replaceAll('\\', '/'); if (!item) continue;
    while (item.startsWith('./')) item = item.slice(2);
    item = item.replace(/\/+$/, '') || '.';
    if (item.startsWith('/') || /^[a-z]:/i.test(item) || item.split('/').some(part => part === '..' || part === '.git')) fail('MEMBER_SCOPE_INVALID', '写入范围必须是项目内的相对路径或通配符，不接受绝对路径、.. 或 .git：' + item);
    if (item.length > 512) fail('MEMBER_SCOPE_INVALID', '写入范围单项过长。');
    if (!out.includes(item)) out.push(item);
  }
  if (out.length > 30) fail('MEMBER_SCOPE_INVALID', '写入范围最多 30 项。');
  return out.length ? out : null;
}

/** Only the keys present in `input` are returned, so a partial save keeps the stored values. */
export function memberCustomInput(input = {}) {
  const out = {};
  if (has(input, 'personaId')) out.personaId = text(input.personaId, 200);
  if (has(input, 'goal')) out.goal = text(input.goal, Infinity);
  if (has(input, 'backstory')) out.backstory = text(input.backstory, Infinity);
  if (has(input, 'tools')) {
    if (input.tools === null) out.tools = null;
    else if (!Array.isArray(input.tools)) fail('MEMBER_TOOLS_INVALID', '工具清单必须是数组或 null。');
    else { const list = [...new Set(input.tools.map(String))]; const bad = list.filter(t => !/^(read|write|command|browser|desktop|mcp:[a-z0-9_-]{1,64})$/i.test(t)); if (bad.length) fail('MEMBER_TOOLS_INVALID', '未知的工具类别：' + bad.join('、')); if (list.length > 40) fail('MEMBER_TOOLS_INVALID', '工具类别过多。'); out.tools = list; }
  }
  if (has(input, 'writeScope')) out.writeScope = normalizeScope(input.writeScope);
  if (has(input, 'confirm')) {
    if (input.confirm === null) out.confirm = null;
    else { if (!Array.isArray(input.confirm)) fail('MEMBER_CONFIRM_INVALID', '确认项必须是数组。'); const ids = MEMBER_CONFIRM_KINDS.map(k => k.id), list = [...new Set(input.confirm.map(String))]; const bad = list.filter(k => !ids.includes(k)); if (bad.length) fail('MEMBER_CONFIRM_INVALID', '未知的确认项：' + bad.join('、')); out.confirm = list.length ? list : null; }
  }
  if (has(input, 'reasoningEffort')) { const v = input.reasoningEffort === null || input.reasoningEffort === '' ? null : String(input.reasoningEffort); if (v !== null && !MEMBER_REASONING_EFFORTS.includes(v)) fail('MEMBER_PARAM_INVALID', '推理强度只能是 ' + MEMBER_REASONING_EFFORTS.join('/') + '。'); out.reasoningEffort = v; }
  if (has(input, 'temperature')) { const v = input.temperature === null || input.temperature === '' ? null : Number(input.temperature); if (v !== null && !(Number.isFinite(v) && v >= 0 && v <= 2)) fail('MEMBER_PARAM_INVALID', '温度必须在 0–2 之间。'); out.temperature = v; }
  if (has(input, 'maxOutputTokens')) { const v = input.maxOutputTokens === null || input.maxOutputTokens === '' ? null : Number(input.maxOutputTokens); if (v !== null && !(Number.isSafeInteger(v) && v >= 1)) fail('MEMBER_PARAM_INVALID', '最大输出 token 必须是正整数。'); out.maxOutputTokens = v; }
  if (has(input, 'maxParallel')) { const v = input.maxParallel === null || input.maxParallel === '' ? null : Number(input.maxParallel); if (v !== null && !(Number.isSafeInteger(v) && v >= 1)) fail('MEMBER_PARAM_INVALID', '并行上限必须是 ≥1 的整数；留空表示不限。'); out.maxParallel = v; }
  /* collab-modelcfg-20261126: 模型参数只保留模型自己的强度 / 额外配置开关（键名同模型的 configurationSchema），null = 全按模型自己的设置 */
  if (has(input, 'modelConfig')) { const v = input.modelConfig; if (v === null || v === '') out.modelConfig = null; else { if (typeof v !== 'object' || Array.isArray(v)) fail('MEMBER_PARAM_INVALID', '模型参数格式不对。'); const o = {}; for (const [k, x] of Object.entries(v).slice(0, 40)) { const key = String(k).slice(0, 80), val = typeof x === 'number' || typeof x === 'boolean' ? x : String(x ?? '').slice(0, 4000); if (key && val !== '') o[key] = val; } out.modelConfig = Object.keys(o).length ? o : null; } }
  if (has(input, 'modelConfigSummary')) out.modelConfigSummary = text(input.modelConfigSummary, 160);
  if (has(input, 'fallbackModel')) out.fallbackModel = input.fallbackModel ? modelReference(input.fallbackModel) : null;
  if (has(input, 'longTermMemory')) out.longTermMemory = input.longTermMemory === true;
  return out;
}
/** null = 无限 (unlimited). Kept for old callers; never a number again. */
export const MEMBER_PARALLEL_DEFAULT = null;
/** The user's own value, or null when unset (= unlimited). No upper cap. */
export function memberExplicitParallel(member) { const raw = member?.maxParallel; if (raw === null || raw === undefined || raw === '') return null; const v = Number(raw); return Number.isSafeInteger(v) && v >= 1 ? v : null; }
/** Effective node / concurrency limit: min(explicit, detected for its model); null = unlimited. JSON-safe (never Infinity). */
export function memberEffectiveParallel(member) { if (String(member?.model?.id || "").startsWith("oc-duty:")) return 1; /* hark-duty-plain-20261127: 值守 AI 一次只做一个 */ const e = memberExplicitParallel(member), d = detectedMemberLimit(memberLimitKey(member))?.limit ?? null; if (e == null) return d; if (d == null) return e; return Math.min(e, d); }
/** collab-instances: 这位成员最多能有几个节点（同时独立工作的实例）。Infinity = 不限。 */
export function memberMaxParallel(member) { const v = memberEffectiveParallel(member); return v == null ? Infinity : v; }
/** For UI / snapshots: { explicit, detected, detectedAt, model, effective } — all JSON-safe (null = none / unlimited). */
export function memberParallelInfo(member) { const key = memberLimitKey(member), d = detectedMemberLimit(key); return { explicit: memberExplicitParallel(member), detected: d?.limit ?? null, detectedAt: d?.detectedAt ?? null, model: key, effective: memberEffectiveParallel(member) }; }

// ---------------------------------------------------------------- detected limits (member-parallel-unlimited-20261124)
// Nothing is limited until a provider REALLY rejects concurrency (HTTP 429, "too many (concurrent) requests",
// "rate limit", RESOURCE_EXHAUSTED, throttling, 并发/限流 …). Then, per model (vendor/id: provider limits are per key/model,
// shared by every member on it), we record limit = the calls of that model still in flight and succeeding at that moment
// (min 1), source 'detected' + timestamp, persisted through configureMemberLimitStore(). Model calls made through
// withFallbackModel wait in a queue while the model is at its detected limit, and a rejected call (no output yet) is
// re-queued with backoff instead of being lost. The detected value never replaces the member's explicit maxParallel:
// effective = min(explicit, detected). Relaxation: after MEMBER_LIMIT_RELAX_STREAK successful calls and at least
// MEMBER_LIMIT_RELAX_MS since the last change, the detected limit grows by 1 (a new rejection lowers it again).
export const MEMBER_LIMIT_RELAX_STREAK = 20;
export const MEMBER_LIMIT_RELAX_MS = 30 * 60e3;
export const MEMBER_LIMIT_RETRIES = 6;
const limitState = { models: Object.create(null) };
const limitGates = new Map();
let limitStore = null;
const nowMs = () => Date.now();
/** Limit key: the model a call uses (vendor/id), else the member's model, else the member itself. */
export function memberLimitKey(member, model) {
  const m = model && (model.vendor || model.id) ? model : member?.model;
  if (m && (m.vendor || m.id)) return String(m.vendor || '') + '/' + String(m.id || '');
  const id = member?.memberId || member?.id; return id ? 'member:' + id : null;
}
function cleanEntry(v) { const limit = Number(v?.limit); if (!Number.isSafeInteger(limit) || limit < 1) return null; const at = typeof v?.detectedAt === 'string' && v.detectedAt ? v.detectedAt : null, changedAt = typeof v?.changedAt === 'string' && v.changedAt ? v.changedAt : at; const changedMs = Number.isFinite(v?.changedMs) ? v.changedMs : (Date.parse(changedAt) || 0); return { limit, source: 'detected', detectedAt: at, changedAt, changedMs, streak: 0, ...(v?.relaxedAt ? { relaxedAt: v.relaxedAt } : {}) }; }
/** store = { load(): {version, models} | null, save(value), onDetect?(info) }. Loads persisted detected limits. */
export function configureMemberLimitStore(store) {
  limitStore = store || null; limitState.models = Object.create(null);
  try { const v = store?.load?.(); for (const [k, e] of Object.entries(v?.models || {})) { const c = cleanEntry(e); if (c) limitState.models[k] = c; } } catch {}
}
function persistLimits() { try { const models = {}; for (const [k, e] of Object.entries(limitState.models)) models[k] = { limit: e.limit, source: 'detected', detectedAt: e.detectedAt, changedAt: e.changedAt, changedMs: e.changedMs || 0, ...(e.relaxedAt ? { relaxedAt: e.relaxedAt } : {}) }; limitStore?.save?.({ version: 1, models }); } catch {} }
export function detectedMemberLimit(key) { const e = key ? limitState.models[key] : null; return e ? { limit: e.limit, source: 'detected', detectedAt: e.detectedAt, changedAt: e.changedAt } : null; }
export function memberDetectedLimits() { const out = {}; for (const k of Object.keys(limitState.models)) out[k] = detectedMemberLimit(k); return out; }
export function clearDetectedMemberLimit(key) { if (!key || !limitState.models[key]) return false; delete limitState.models[key]; persistLimits(); wakeGate(key); return true; }
const LIMIT_CODES = /^(429|rate[_-]?limit(ed|_exceeded)?|too[_-]?many[_-]?requests|concurrency[_-]?limit(_exceeded)?|concurrent[_-]?requests?[_-]?limit|throttl(ed|ing)(exception)?|resource[_-]?exhausted|RateLimitError|request_limit_exceeded)$/i;
const LIMIT_TEXT = /(^|[^\d])429([^\d]|$)|too many (concurrent )?requests|rate[ _-]?limit|concurren(t|cy)[^\n]{0,40}(limit|exceed|too many|maximum)|(limit|maximum|max)[^\n]{0,24}concurren|RESOURCE_EXHAUSTED|throttl|并发|限流|请求过多|请求太多|请求过于频繁|频率限制|速率限制/i;
/** Is this a real provider concurrency / rate-limit rejection (not a cancellation or a generic failure)? */
export function isConcurrencyLimitError(error, depth = 0) {
  if (!error || depth > 4) return false;
  if (typeof error !== 'object') return LIMIT_TEXT.test(String(error));
  if (cancelled(error)) return false;
  for (const k of ['status', 'statusCode', 'httpStatus']) if (Number(error[k]) === 429 || Number(error.response?.[k]) === 429) return true;
  for (const c of [error.code, error.type, error.error?.code, error.error?.type, error.name]) if (c != null && LIMIT_CODES.test(String(c))) return true;
  if (LIMIT_TEXT.test(String(error.message || '')) || LIMIT_TEXT.test(String(error.error?.message || ''))) return true;
  return isConcurrencyLimitError(error.cause, depth + 1);
}
function retryAfterMs(error) { const m = /retry[- ]?after\D{0,6}(\d+(?:\.\d+)?)\s*(ms|s|sec|seconds)?/i.exec(String(error?.message || '')); const h = Number(error?.retryAfter ?? error?.headers?.['retry-after'] ?? error?.response?.headers?.['retry-after']); if (Number.isFinite(h) && h > 0) return Math.min(60e3, h * 1000); if (!m) return null; const n = Number(m[1]); return Math.min(60e3, m[2] === 'ms' ? n : n * 1000); }
/** Record a real rejection: limit = calls still succeeding at that moment (min 1); keeps the lower of old/new. */
export function recordConcurrencyLimit(key, okInFlight, now = nowMs()) {
  if (!key) return null; const limit = Math.max(1, Math.floor(Number(okInFlight) || 0)), at = new Date(now).toISOString(), old = limitState.models[key];
  if (old && old.limit <= limit) { old.streak = 0; return { key, ...detectedMemberLimit(key), changed: false }; }
  limitState.models[key] = { limit, source: 'detected', detectedAt: at, changedAt: at, changedMs: now, streak: 0 }; persistLimits();
  const info = { key, ...detectedMemberLimit(key), changed: true }; try { limitStore?.onDetect?.(info); } catch {} return info;
}
/** A call on `key` succeeded: count it toward relaxing the detected limit by 1. */
export function noteMemberCallSuccess(key, now = nowMs()) {
  const e = key ? limitState.models[key] : null; if (!e) return null; e.streak = (e.streak || 0) + 1;
  if (e.streak < MEMBER_LIMIT_RELAX_STREAK || now - (e.changedMs || 0) < MEMBER_LIMIT_RELAX_MS) return null;
  e.limit += 1; e.streak = 0; e.changedMs = now; e.changedAt = e.relaxedAt = new Date(now).toISOString(); persistLimits(); wakeGate(key);
  const info = { key, ...detectedMemberLimit(key), relaxed: true }; try { limitStore?.onDetect?.(info); } catch {} return info;
}
function gateOf(key) { let g = limitGates.get(key); if (!g) { g = { inFlight: 0, queue: [] }; limitGates.set(key, g); } return g; }
function wakeGate(key) { const g = limitGates.get(key); if (!g) return; const lim = limitState.models[key]?.limit ?? Infinity; while (g.queue.length && g.inFlight < lim) { const w = g.queue.shift(); w(); if (Number.isFinite(lim)) break; } }
/** Live view for tests / status: { inFlight, waiting, limit } (limit null = unlimited). */
export function memberGateStatus(key) { const g = limitGates.get(key); return { inFlight: g?.inFlight || 0, waiting: g?.queue.length || 0, limit: limitState.models[key]?.limit ?? null }; }
function cancelError() { const e = new Error('Canceled: 排队等待模型并发名额时已取消'); e.name = 'Canceled'; return e; }
/** Wait for a slot on `key` (no wait while the model has no detected limit). Returns release(). */
export async function acquireMemberSlot(key, isCancelled) {
  const g = gateOf(key);
  for (;;) {
    if (isCancelled?.()) throw cancelError();
    const lim = limitState.models[key]?.limit ?? Infinity;
    if (g.inFlight < lim) { g.inFlight++; let done = false; return () => { if (done) return; done = true; g.inFlight = Math.max(0, g.inFlight - 1); wakeGate(key); }; }
    await new Promise(resolve => { let t = null; const w = () => { clearTimeout(t); resolve(); }; t = setTimeout(() => { const i = g.queue.indexOf(w); if (i >= 0) g.queue.splice(i, 1); resolve(); }, 1000); g.queue.push(w); });
  }
}
const sleepUnless = (ms, isCancelled) => new Promise(resolve => { const end = nowMs() + ms; const tick = () => { if (isCancelled?.() || nowMs() >= end) resolve(); else setTimeout(tick, Math.min(250, Math.max(1, end - nowMs()))); }; tick(); });
/**
 * run(model, mark) under the model's detected-limit gate. A real concurrency rejection records/lowers the detected
 * limit; when nothing was output yet the call is re-queued (backoff, honours Retry-After) up to MEMBER_LIMIT_RETRIES times.
 */
export async function runWithMemberLimit(model, member, run, mark = () => {}, { isCancelled, onLimit, retries = MEMBER_LIMIT_RETRIES, backoffMs = 2000 } = {}) {
  const key = memberLimitKey(member, model);
  for (let attempt = 0; ; attempt++) {
    const release = await acquireMemberSlot(key, isCancelled);
    let emitted = false, ok = false, wait = 0;
    try { const result = await run(model, () => { emitted = true; mark(); }); ok = true; return result; }
    catch (error) {
      if (!key || isCancelled?.() || !isConcurrencyLimitError(error)) throw error;
      const info = recordConcurrencyLimit(key, gateOf(key).inFlight - 1);
      try { onLimit?.(info, error, attempt); } catch {}
      if (emitted || attempt >= retries) throw error;
      wait = retryAfterMs(error) ?? Math.min(30e3, backoffMs * 2 ** attempt) + Math.floor(Math.random() * 250);
    } finally { release(); if (ok) noteMemberCallSuccess(key); }
    await sleepUnless(wait, isCancelled);
    if (isCancelled?.()) throw cancelError();
  }
}

export function publicMemberCustom(value = {}) { const out = {}; for (const key of MEMBER_CUSTOM_KEYS) out[key] = key === 'longTermMemory' ? value[key] === true : (value[key] ?? null); return out; }

// ---------------------------------------------------------------- prompt
/** Text appended after the role instructions. Empty when the member has no personal prompt and no limits. */
export function memberPromptLayer(member) {
  if (!member) return '';
  const lines = [];
  if (member.goal) lines.push('目标与验收标准：\n' + member.goal);
  if (member.backstory) lines.push('专长与风格约束：\n' + member.backstory);
  const limits = [];
  if (Array.isArray(member.tools)) limits.push('可用工具：' + (member.tools.length ? member.tools.map(t => MEMBER_TOOL_CATEGORIES.find(c => c.id === t)?.label || (t.startsWith('mcp:') ? 'MCP ' + t.slice(4) : t)).join('、') : '仅协作/计划类工具'));
  if (member.writeScope?.length) limits.push('写入白名单：' + member.writeScope.join('、') + '（越界自动拒绝）');
  if (member.confirm?.length) limits.push('需用户审批：' + member.confirm.map(k => MEMBER_CONFIRM_KINDS.find(c => c.id === k)?.label || k).join('、'));
  if (limits.length) lines.push('成员权限：\n- ' + limits.join('\n- '));
  if (!lines.length) return member.portLayer || '';
  return (member.portLayer || '') + `\n\n## 成员「${member.name || ''}」个人设定（冲突时以岗位职责、共享规则与授权为准）\n` + lines.join('\n\n');
}

// ---------------------------------------------------------------- tools
/** Is this tool offered to the member? null tools = unchanged behaviour. */
export function memberAllowsTool(member, name) {
  const category = toolCategory(name);
  if (category === 'control') return true;
  if (!Array.isArray(member?.tools)) return !category.startsWith('mcp:') && category !== 'desktop'; // default: MCP tools stay out of native runs, as before; hark-winctl: 桌面控制同样默认不给
  return member.tools.includes(category);
}
export function memberWantsMcp(member, name) { const s = mcpServerOf(name); return !!s && Array.isArray(member?.tools) && member.tools.includes('mcp:' + s); }

export function patchTargets(patch) {
  const out = [];
  for (const line of String(patch || '').split(/\r?\n/)) {
    const m = /^\*\*\*\s+(Add|Update|Delete) File:\s*(.+?)\s*$/.exec(line); if (m) { out.push({ action: m[1].toLowerCase(), path: m[2] }); continue; }
    const mv = /^\*\*\*\s+Move to:\s*(.+?)\s*$/.exec(line); if (mv) out.push({ action: 'move', path: mv[1] });
  }
  return out;
}
function globRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') { if (glob[i + 1] === '*') { i++; if (glob[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*'; } else re += '[^/]*'; }
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$', process.platform === 'win32' ? 'i' : '');
}
export function scopeAllows(scope, relative) {
  if (!Array.isArray(scope) || !scope.length) return true;
  const rel = relative.replaceAll('\\', '/');
  return scope.some(item => {
    if (item === '.' || item === '**') return true;
    if (/[*?]/.test(item)) return globRegex(item).test(rel);
    const a = process.platform === 'win32' ? rel.toLowerCase() : rel, b = process.platform === 'win32' ? item.toLowerCase() : item;
    return a === b || a.startsWith(b + '/');
  });
}
/** Returns {code,message} when a write falls outside the member's writeScope, else null. */
export function memberWriteViolation(member, name, args, root) {
  if (!member?.writeScope?.length || name !== 'apply_patch') return null;
  const bad = [];
  for (const target of patchTargets(args?.patch)) {
    const abs = path.resolve(root || '.', target.path), rel = path.relative(path.resolve(root || '.'), abs).replaceAll('\\', '/');
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !scopeAllows(member.writeScope, rel)) bad.push(target.path);
  }
  if (!bad.length) return null;
  return { code: 'MEMBER_WRITE_SCOPE', message: `MEMBER_WRITE_SCOPE: 成员「${member.name || ''}」的写入范围是 ${member.writeScope.join('、')}；以下路径不在范围内，补丁未执行：${bad.join('、')}。只修改范围内的文件，或请用户调整成员的写入范围。` };
}
/** Which confirm kind (if any) this call needs. */
export function memberConfirmKind(member, name, args) {
  const list = member?.confirm; if (!list?.length) return null;
  const targets = name === 'apply_patch' ? patchTargets(args?.patch) : [];
  if (list.includes('delete') && (targets.some(t => t.action === 'delete') || COMMAND_RUN.has(name) && /(^|[\s;&|(])(rm|rmdir|del|erase|rd|Remove-Item|ri)(\s|$)/i.test(String(args?.command ?? args?.input ?? '')))) return 'delete';
  if (list.includes('command') && COMMAND_RUN.has(name)) return 'command';
  if (list.includes('write') && name === 'apply_patch') return 'write';
  if (list.includes('mcp') && mcpServerOf(name)) return 'mcp';
  return null;
}
export function toolError(code, message) { return { isError: true, content: [{ type: 'text', text: message }], structuredContent: { error: { code, message } }, memberGuard: code }; }

// ---------------------------------------------------------------- model
/** Extra options for model.sendRequest: the per-request `configuration` the provider merges over its own model settings. */
export function memberRequestOptions(member) {
  // collab-modelcfg-20261126: 只传成员单独改过的强度 / 额外配置；温度、最大输出等一律按模型自己的设置
  const configuration = {};
  const mc = member?.modelConfig && typeof member.modelConfig === 'object' ? member.modelConfig : null;
  if (mc) {
    for (const [k, v] of Object.entries(mc)) {
      if ((typeof v === 'string' && v !== '') || typeof v === 'number' || typeof v === 'boolean') configuration[k] = v;
    }
  } else if (typeof member?.reasoningEffort === 'string' && member.reasoningEffort) {
    configuration.reasoningEffort = member.reasoningEffort;
  }
  return Object.keys(configuration).length ? { configuration } : {};
}
const cancelled = error => /cancel|取消|abort/i.test(String(error?.name || '') + ' ' + String(error?.message || error || ''));
/**
 * run(model, markOutput) with one retry on `fallbackModel`: only when the primary failed before any output
 * was produced (so nothing is duplicated) and the failure is not a cancellation.
 * Every attempt runs under runWithMemberLimit: queued while its model is at a detected concurrency limit. A real
 * 429 / concurrency rejection records the detected limit; it then switches to the fallback model when there is one,
 * otherwise the call is re-queued on the same model with backoff (never lost).
 * resolve(ref) -> model | null. retryable(error) can veto host-side errors. onSwitch(fallback, error) is told before the retry.
 * onLimit(info, error, attempt) is told when a real concurrency limit was detected.
 */
export async function withFallbackModel(primary, member, run, { resolve, isCancelled, onSwitch, retryable, onLimit, limitRetries } = {}) {
  let emitted = false;
  const ref = member?.fallbackModel, hasFallback = !!ref && !(primary && ref.vendor === primary.vendor && ref.id === primary.id);
  const limits = { isCancelled, onLimit, ...(limitRetries != null ? { retries: limitRetries } : {}) };
  const mark = () => { emitted = true; };
  // With a fallback model a rejected primary switches to it right away (as before); without one it is re-queued on the primary.
  try { return await runWithMemberLimit(primary, member, run, mark, hasFallback ? { ...limits, retries: 0 } : limits); }
  catch (error) {
    if (!ref || emitted || isCancelled?.() || cancelled(error) || retryable && !retryable(error)) throw error;
    if (!hasFallback) throw error;
    const fallback = await resolve?.(ref);
    if (!fallback) { if (isConcurrencyLimitError(error) && !isCancelled?.()) return runWithMemberLimit(primary, member, run, mark, limits); throw error; }
    onSwitch?.(fallback, error);
    return runWithMemberLimit(fallback, member, run, () => {}, limits);
  }
}
