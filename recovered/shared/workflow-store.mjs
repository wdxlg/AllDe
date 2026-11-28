// 工作流（Workflows）：把一个固定流程拆成有序步骤，让 OpenCode 按顺序执行（AI 步骤 / 命令 / Bridge 工具 / 人工确认 / 条件跳转）。
// 设计参考 Dify / n8n / LangGraph 的「节点 + 上下文变量 + 检查点」语义，代码为 OpenCode 自行实现。
//
// 本模块是纯 Node 数据层与执行引擎，不依赖 vscode：
//   - WorkflowStore：工作流定义（revision 乐观并发、原子写、跨进程锁）、运行状态快照（每步结束落盘，可从失败步骤续跑）、运行历史 JSONL。
//   - runWorkflow()：按步骤执行，执行器（ai / command / tool / approval）由调用方注入，便于在扩展宿主里接 vscode.lm + Bridge 调度器，也便于测试。
//   - 变量：{{inputs.名称}}、{{steps.步骤ID.output}}、{{steps.步骤ID.exitCode}}、{{steps.步骤ID.status}}、{{workflow.folder}}、{{run.id}}。
//   - 条件：先替换变量，再按「左值 运算符 右值」比较；运算符 == != > < >= <= contains not_contains matches empty not_empty。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { sharedAutomationRoot, writeJsonAtomic, readJson, withFileLock } from './work-store.mjs';

export const STEP_TYPES = {
  ai: 'AI 步骤（模型 + Bridge 工具完成一段提示词）',
  command: '命令（Bash，在工作区内执行）',
  tool: '调用 Bridge 工具（参数为 JSON）',
  approval: '人工确认（暂停，等你通过或打回）',
  condition: '条件跳转（根据前面步骤的结果走不同分支）'
};
export const ON_ERROR = { stop: '停止整个工作流', continue: '记录失败，继续下一步' };
export const RUN_STATUS = { running: '运行中', waiting: '等待确认', ok: '成功', failed: '失败', cancelled: '已取消' };
const MAX_STEPS = 50, MAX_EXECUTIONS = 200, OUTPUT_KEEP = 200000;

export class WorkflowError extends Error { constructor(code, message, details) { super(`${code}: ${message}`); this.reason = message; this.code = code; if (details) this.details = details; } }
const fail = (code, message, details) => { throw new WorkflowError(code, message, details); };
const nowIso = (ms = Date.now()) => new Date(ms).toISOString();
const newId = prefix => `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`;
const text = (value, max) => { if (value === undefined || value === null) return ''; const s = String(value).replace(/\r\n/g, '\n').trim(); return s.length > max ? s.slice(0, max) : s; };
const safeName = id => String(id).replace(/[^a-zA-Z0-9_-]/g, '_');
const STEP_ID = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
const INPUT_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;

// ======================= 变量与条件 =======================
function lookup(ctx, dotted) {
  let cur = ctx;
  for (const key of dotted.split('.')) { if (cur === null || cur === undefined) return undefined; cur = cur[key]; }
  return cur;
}
/** 替换 {{a.b.c}}；未知变量替换为空串。对象值序列化为 JSON。 */
export function interpolate(template, ctx) {
  return String(template ?? '').replace(/\{\{\s*([A-Za-z_][\w-]*(?:\.[\w-]+)*)\s*\}\}/g, (_, key) => {
    const v = lookup(ctx, key);
    if (v === undefined || v === null) return '';
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  });
}
/** 用于 JSON 参数：变量值按 JSON 字符串转义（Windows 路径的反斜杠、引号、换行都安全），变量应写在 JSON 字符串里。 */
export function interpolateJson(template, ctx) {
  return String(template ?? '').replace(/\{\{\s*([A-Za-z_][\w-]*(?:\.[\w-]+)*)\s*\}\}/g, (_, key) => {
    const v = lookup(ctx, key);
    if (v === undefined || v === null) return '';
    return JSON.stringify(typeof v === 'object' ? JSON.stringify(v) : String(v)).slice(1, -1);
  });
}
const OPS = ['not_contains', 'not_empty', 'contains', 'matches', 'empty', '==', '!=', '>=', '<=', '>', '<'];
const unquote = s => { const t = s.trim(); return /^(["']).*\1$/s.test(t) ? t.slice(1, -1) : t; };
/** 条件表达式：变量替换后求值。支持 || 和 &&（&& 优先），不支持括号。 */
export function evaluateCondition(expr, ctx) {
  const source = String(expr ?? '').trim();
  if (!source) fail('WORKFLOW_CONDITION_EMPTY', '条件表达式为空。');
  return source.split(/\s+\|\|\s+/).some(orPart => orPart.split(/\s+&&\s+/).every(part => compare(part, ctx)));
}
function compare(part, ctx) {
  // 先在原表达式里找运算符（运算符两侧需要空白），再分别替换左右两侧的变量，避免变量内容里的符号被当成运算符。
  for (const op of OPS) {
    const unary = op === 'empty' || op === 'not_empty';
    const re = unary ? new RegExp(`^(.*?)\\s+${op}\\s*$`, 's') : new RegExp(`^(.*?)\\s+${op.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(.*)$`, 's');
    const m = re.exec(part.trim());
    if (!m) continue;
    const left = unquote(interpolate(m[1], ctx)), right = unary ? '' : unquote(interpolate(m[2], ctx));
    const ln = Number(left), rn = Number(right), numeric = left !== '' && right !== '' && Number.isFinite(ln) && Number.isFinite(rn);
    switch (op) {
      case '==': return numeric ? ln === rn : left === right;
      case '!=': return numeric ? ln !== rn : left !== right;
      case '>': return numeric ? ln > rn : left > right;
      case '<': return numeric ? ln < rn : left < right;
      case '>=': return numeric ? ln >= rn : left >= right;
      case '<=': return numeric ? ln <= rn : left <= right;
      case 'contains': return left.includes(right);
      case 'not_contains': return !left.includes(right);
      case 'matches': { let re2; try { re2 = new RegExp(right, 'm'); } catch { fail('WORKFLOW_CONDITION_REGEX', `正则无效：${right}`); } return re2.test(left); }
      case 'empty': return left.trim() === '';
      case 'not_empty': return left.trim() !== '';
    }
  }
  const v = unquote(interpolate(part, ctx)).trim().toLowerCase();
  return !(v === '' || v === 'false' || v === '0' || v === 'no' || v === 'null' || v === 'undefined');
}

// ======================= 定义校验 =======================
export function uniqueCopyName(base, taken, max = 120) {
  const has = n => taken.has(n);
  for (let i = 1; i < 10000; i++) {
    const suffix = i === 1 ? ' 副本' : ` 副本 ${i}`;
    const name = String(base || '').trim().slice(0, Math.max(1, max - suffix.length)).trim() + suffix;
    if (!has(name)) return name;
  }
  return (String(base || '').slice(0, max - 14) + ' 副本 ' + Date.now()).slice(0, max);
}
function normalizeTarget(value, ids, label) {
  const t = text(value, 40);
  if (!t || t === 'next') return 'next';
  if (t === 'end' || t === 'fail') return t;
  if (!ids.has(t)) fail('WORKFLOW_TARGET_UNKNOWN', `${label} 指向不存在的步骤：${t}`);
  return t;
}
export function normalizeWorkflow(input = {}) {
  const name = text(input.name, 120); if (!name) fail('WORKFLOW_NAME_REQUIRED', '工作流名称不能为空。');
  const folder = text(input.folder, 1000); if (!folder || !path.isAbsolute(folder)) fail('WORKFLOW_FOLDER_REQUIRED', '目标工作区文件夹必须是绝对路径。');
  const rawInputs = Array.isArray(input.inputs) ? input.inputs : [];
  const inputs = [], inputNames = new Set();
  for (const i of rawInputs.slice(0, 30)) {
    const n = text(i?.name, 40); if (!n) continue;
    if (!INPUT_NAME.test(n)) fail('WORKFLOW_INPUT_INVALID', `输入名只能用字母、数字、下划线，且不能以数字开头：${n}`);
    if (inputNames.has(n)) fail('WORKFLOW_INPUT_DUPLICATE', `输入名重复：${n}`);
    inputNames.add(n); inputs.push({ name: n, label: text(i.label, 120) || n, default: text(i.default, 4000), required: i.required === true });
  }
  const rawSteps = Array.isArray(input.steps) ? input.steps : [];
  if (!rawSteps.length) fail('WORKFLOW_STEPS_REQUIRED', '至少需要一个步骤。');
  if (rawSteps.length > MAX_STEPS) fail('WORKFLOW_TOO_MANY_STEPS', `步骤不能超过 ${MAX_STEPS} 个。`);
  const ids = new Set();
  rawSteps.forEach((s, index) => {
    const id = text(s?.id, 40) || `step${index + 1}`;
    if (!STEP_ID.test(id)) fail('WORKFLOW_STEP_ID_INVALID', `步骤 ID 只能用字母、数字、_、-，且以字母开头：${id}`);
    if (ids.has(id)) fail('WORKFLOW_STEP_ID_DUPLICATE', `步骤 ID 重复：${id}`);
    ids.add(id);
  });
  const idList = [...ids];
  const steps = rawSteps.map((s, index) => {
    const id = idList[index], type = s?.type;
    if (!STEP_TYPES[type]) fail('WORKFLOW_STEP_TYPE_INVALID', `步骤 ${id} 的类型无效：${type}`);
    const step = { id, name: text(s.name, 120) || id, type, onError: ON_ERROR[s.onError] ? s.onError : 'stop', retries: Math.min(5, Math.max(0, Math.round(Number(s.retries) || 0))), timeoutMinutes: Math.min(180, Math.max(1, Math.round(Number(s.timeoutMinutes) || (type === 'ai' ? 20 : 10)))) };
    if (type === 'ai') { step.prompt = text(s.prompt, 32000); if (!step.prompt) fail('WORKFLOW_STEP_PROMPT_REQUIRED', `AI 步骤 ${id} 需要提示词。`); }
    if (type === 'command') { step.command = text(s.command, 16000); if (!step.command) fail('WORKFLOW_STEP_COMMAND_REQUIRED', `命令步骤 ${id} 需要命令。`); step.cwd = text(s.cwd, 1000); step.okExitCodes = text(s.okExitCodes, 100) || '0'; }
    if (type === 'tool') {
      step.tool = text(s.tool, 120); if (!step.tool) fail('WORKFLOW_STEP_TOOL_REQUIRED', `工具步骤 ${id} 需要工具名。`);
      step.args = typeof s.args === 'object' && s.args !== null ? JSON.stringify(s.args) : text(s.args, 32000) || '{}';
      // 允许 {{变量}} 出现在 JSON 字符串里；保存时只检查替换成占位文本后仍是 JSON 对象。
      let probe; try { probe = JSON.parse(step.args.replace(/\{\{[^}]*\}\}/g, 'x')); } catch { fail('WORKFLOW_STEP_ARGS_INVALID', `工具步骤 ${id} 的参数不是有效 JSON。`); }
      if (!probe || typeof probe !== 'object' || Array.isArray(probe)) fail('WORKFLOW_STEP_ARGS_INVALID', `工具步骤 ${id} 的参数必须是 JSON 对象。`);
    }
    if (type === 'approval') { step.message = text(s.message, 4000) || '请确认是否继续。'; /* hark-approval-r3-20261129: 等待确认的时长（小时），超时自动拒绝 */ const h = Number(s.approvalTimeoutHours); step.approvalTimeoutHours = Number.isFinite(h) && h > 0 ? Math.min(720, Math.max(0.05, h)) : 24; }
    if (type === 'condition') {
      step.expr = text(s.expr, 2000); if (!step.expr) fail('WORKFLOW_STEP_EXPR_REQUIRED', `条件步骤 ${id} 需要条件表达式。`);
      step.then = normalizeTarget(s.then, ids, `条件 ${id} 的「成立时」`);
      step.else = normalizeTarget(s.else, ids, `条件 ${id} 的「不成立时」`);
    } else step.next = normalizeTarget(s.next, ids, `步骤 ${id} 的「之后」`);
    return step;
  });
  const model = input.model && typeof input.model === 'object' && input.model.id ? { vendor: text(input.model.vendor, 80) || 'opencode', id: text(input.model.id, 200), name: text(input.model.name, 200) } : null;
  return { name, description: text(input.description, 4000), folder, inputs, steps, model };
}

// ======================= 存储 =======================
export class WorkflowStore {
  constructor({ directory = sharedAutomationRoot(), now = () => Date.now() } = {}) {
    this.root = directory;
    this.directory = path.join(directory, 'workflows');
    this.file = path.join(this.directory, 'workflows.v1.json');
    this.runsFile = path.join(this.directory, 'runs.jsonl');
    this.stateDir = path.join(this.directory, 'runs');
    this.mutexDir = path.join(this.directory, '.workflows.lock');
    this.now = now;
    this.listeners = new Set();
  }
  onDidChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of [...this.listeners]) { try { fn(); } catch {} } }
  read() {
    const exists = fs.existsSync(this.file);
    const raw = exists ? readJson(this.file, null) : null;
    if (exists && !raw) fail('WORKFLOW_DATA_UNREADABLE', `工作流数据无法解析：${this.file}。原文件不会被覆盖。`);
    return raw && Array.isArray(raw.workflows) ? raw : { version: 1, revision: 0, workflows: [] };
  }
  mutate(fn) {
    fs.mkdirSync(this.directory, { recursive: true });
    const out = withFileLock(this.mutexDir, () => { const state = structuredClone(this.read()); const r = fn(state); state.revision = (state.revision || 0) + 1; writeJsonAtomic(this.file, state); return r; });
    this.emit(); return out;
  }
  list() { return this.read().workflows; }
  get(id) { const w = this.list().find(x => x.id === id || x.name === id); if (!w) fail('WORKFLOW_UNKNOWN', `工作流 ${id} 不存在。`); return w; }
  save(input = {}) {
    return this.mutate(state => {
      const at = nowIso(this.now());
      let w = input.id ? state.workflows.find(x => x.id === input.id) : null;
      if (input.id && !w) fail('WORKFLOW_UNKNOWN', '工作流不存在。');
      if (w && Number.isSafeInteger(input.expected_revision) && input.expected_revision !== w.revision) fail('WORKFLOW_REVISION_CONFLICT', `工作流已被修改（revision=${w.revision}），请刷新后再改。`);
      const fields = normalizeWorkflow(input);
      if (state.workflows.some(x => x.name === fields.name && x.id !== w?.id)) fail('WORKFLOW_NAME_DUPLICATE', `已有同名工作流：${fields.name}`);
      if (!w) { w = { id: newId('wf'), ...fields, createdAt: at, updatedAt: at, revision: 1 }; state.workflows.push(w); }
      else Object.assign(w, fields, { updatedAt: at, revision: w.revision + 1 });
      return structuredClone(w);
    });
  }
  /* hark-r5-dup-name-20261129: 名称最长 120 字；长名字直接拼「 副本」会被截回原名而报重名。先截短原名再拼后缀，保证结果不超长且不重名。 */
  duplicate(id) { const w = this.get(id); const names = new Set(this.list().map(x => x.name)); return this.save({ ...w, id: undefined, expected_revision: undefined, name: uniqueCopyName(w.name, names, 120) }); }
  remove(id) { return this.mutate(state => { if (!state.workflows.some(x => x.id === id)) fail('WORKFLOW_UNKNOWN', '工作流不存在。'); state.workflows = state.workflows.filter(x => x.id !== id); return { deleted: true, id }; }); }

  // ---------- 运行：快照（可续跑）+ 历史（JSONL，同一 run id 以最后一条为准） ----------
  saveRunState(run) { fs.mkdirSync(this.stateDir, { recursive: true }); writeJsonAtomic(path.join(this.stateDir, safeName(run.id) + '.json'), run); this.emit(); return run; }
  readRunState(runId) { return readJson(path.join(this.stateDir, safeName(runId) + '.json'), null); }
  appendRun(record) {
    fs.mkdirSync(this.directory, { recursive: true });
    const line = JSON.stringify({ ...record, recordedAt: nowIso(this.now()) }) + '\n';
    // hark-r5-runs-lock-20261129: append and compaction under one lock (no line lost to a concurrent compaction)
    withFileLock(this.runsLockDir, () => { try { if (fs.statSync(this.runsFile).size > 4 * 1024 * 1024) this.compactRunsLocked(); } catch {} fs.appendFileSync(this.runsFile, line); });
    this.emit(); return record;
  }
  runs({ workflowId, limit = 200 } = {}) {
    let content = ''; try { content = fs.readFileSync(this.runsFile, 'utf8'); } catch { return []; }
    const byId = new Map();
    for (const line of content.split('\n')) { const t = line.replace(/^\uFEFF/, '').trim(); if (!t) continue; try { const r = JSON.parse(t); if (r?.id) byId.set(r.id, { ...(byId.get(r.id) || {}), ...r }); } catch {} }
    let list = [...byId.values()];
    if (workflowId) list = list.filter(r => r.workflowId === workflowId);
    return list.sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || ''))).slice(0, limit);
  }
  get runsLockDir() { return this.mutexDir + '-runs'; }
  compactRuns(keep = 2000) { fs.mkdirSync(this.directory, { recursive: true }); return withFileLock(this.runsLockDir, () => this.compactRunsLocked(keep)); }
  compactRunsLocked(keep = 2000) {
    const list = this.runs({ limit: keep }).reverse();
    const tmp = this.runsFile + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, list.map(r => JSON.stringify(r)).join('\n') + '\n'); fs.renameSync(tmp, this.runsFile);
    try {
      const kept = new Set(list.map(r => safeName(r.id) + '.json')), cutoff = this.now() - 3600000;
      for (const f of fs.readdirSync(this.stateDir)) {
        if (!f.endsWith('.json') || kept.has(f)) continue;
        const p = path.join(this.stateDir, f);
        if (fs.statSync(p).mtimeMs > cutoff) continue;
        const st = readJson(p, null);
        if (st && ['running', 'waiting'].includes(st.status)) continue;
        fs.rmSync(p, { force: true });
      }
    } catch {}
  }
  /** 关闭或崩溃留下的 running / waiting 运行记为失败：interrupted（可从中断的步骤续跑）。 */
  recoverInterrupted(isAlive = () => false) {
    let recovered = 0;
    for (const r of this.runs({ limit: 500 })) {
      if (!['running', 'waiting'].includes(r.status) || isAlive(r)) continue;
      const state = this.readRunState(r.id);
      if (state && ['running', 'waiting'].includes(state.status)) {
        for (const s of Object.values(state.steps || {})) if (['running', 'waiting'].includes(s.status)) Object.assign(s, { status: 'failed', error: 'OpenCode 在步骤结束前关闭或崩溃。', endedAt: nowIso(this.now()) });
        Object.assign(state, { status: 'failed', reason: 'interrupted', detail: 'OpenCode 在运行结束前关闭或崩溃；可从中断的步骤续跑（命令「OpenCode: 续跑工作流」，或 workflow_run 传 resume_run_id），已执行的副作用不会自动回滚。', endedAt: nowIso(this.now()) });
        this.saveRunState(state);
      }
      this.appendRun({ id: r.id, workflowId: r.workflowId, status: 'failed', reason: 'interrupted', endedAt: nowIso(this.now()) });
      recovered++;
    }
    return recovered;
  }
  /** 新运行（或从某一步续跑的运行）的初始快照。 */
  createRun(workflow, { inputs = {}, trigger = 'manual', resumeFrom = null } = {}) {
    const prev = resumeFrom ? this.readRunState(resumeFrom.runId) : null;
    if (resumeFrom && !prev) fail('WORKFLOW_RUN_UNKNOWN', `运行 ${resumeFrom.runId} 不存在。`);
    if (prev && prev.workflowId !== workflow.id) fail('WORKFLOW_RUN_MISMATCH', '只能续跑同一个工作流的运行。');
    if (prev) inputs = { ...(prev.inputs || {}), ...(inputs || {}) };
    const values = {};
    for (const i of workflow.inputs || []) {
      const v = inputs[i.name] !== undefined && inputs[i.name] !== null && String(inputs[i.name]) !== '' ? String(inputs[i.name]) : i.default;
      if (i.required && !String(v ?? '').trim()) fail('WORKFLOW_INPUT_REQUIRED', `缺少必填输入：${i.label || i.name}`);
      values[i.name] = v ?? '';
    }
    let extraCount = 0;
    for (const [k, v] of Object.entries(inputs || {})) {
      if (!(k in values) && INPUT_NAME.test(k) && v !== undefined && v !== null) {
        if (++extraCount > 64) break;
        values[k] = String(v).slice(0, 8000);
      }
    }
    let steps = {}, cursor = workflow.steps[0].id, resumedFrom = null;
    if (prev) {
      const from = resumeFrom.stepId || prev.cursor; if (!from || !workflow.steps.some(s => s.id === from)) fail('WORKFLOW_STEP_UNKNOWN', `步骤 ${from} 不存在（工作流可能已修改）。`);
      const order = workflow.steps.map(s => s.id), at = order.indexOf(from);
      for (const id of order.slice(0, at)) if (prev.steps?.[id]) steps[id] = { ...prev.steps[id], reused: true };
      cursor = from; resumedFrom = { runId: prev.id, stepId: from };
    }
    return { id: newId('wfrun'), workflowId: workflow.id, workflowName: workflow.name, workflowRevision: workflow.revision, folder: workflow.folder, status: 'running', trigger, inputs: values, steps, cursor, executions: 0, startedAt: nowIso(this.now()), resumedFrom, log: [] };
  }
}

// ======================= 执行引擎 =======================
const clip = s => { const t = String(s ?? ''); return t.length > OUTPUT_KEEP ? t.slice(0, OUTPUT_KEEP / 2) + `\n…（中间省略 ${t.length - OUTPUT_KEEP} 字）…\n` + t.slice(-OUTPUT_KEEP / 2) : t; };
export function contextFor(workflow, run) {
  const steps = {};
  for (const [id, s] of Object.entries(run.steps || {})) steps[id] = { output: s.output ?? '', exitCode: s.exitCode ?? '', status: s.status ?? '', approved: s.approved ?? '', comment: s.comment ?? '', result: s.result ?? '' };
  return { inputs: run.inputs || {}, steps, workflow: { id: workflow.id, name: workflow.name, folder: workflow.folder }, run: { id: run.id, trigger: run.trigger } };
}
function exitAllowed(spec, code) {
  for (const part of String(spec || '0').split(',')) { const p = part.trim(); if (!p) continue; if (p === '*') return true; const [a, b] = p.split('-').map(Number); if (b === undefined ? code === a : code >= a && code <= b) return true; }
  return false;
}
/**
 * 执行一次运行。executors: { ai(step, prompt, ctx, opts), command(step, command, cwd, opts), tool(step, name, args, opts), approval(step, message, ctx, opts) }。
 * 每个执行器返回 { output, exitCode?, result?, approved?, comment? }；抛错即该次尝试失败。opts = { signal, run, attempt }。
 * onUpdate(run) 在每次状态变化后调用（调用方负责落盘与刷新界面）。
 */
export async function runWorkflow({ workflow, run, executors, onUpdate = () => {}, signal = new AbortController().signal, now = () => Date.now() }) {
  const order = workflow.steps.map(s => s.id), byId = new Map(workflow.steps.map(s => [s.id, s]));
  const note = (text, level = 'info') => { run.log.push({ at: nowIso(now()), level, text }); };
  const update = () => { try { onUpdate(run); } catch {} };
  const finish = (status, reason = null, detail = null) => { Object.assign(run, { status, reason, detail, endedAt: nowIso(now()) }); if (status === 'ok') run.cursor = null; note(`运行结束：${RUN_STATUS[status] || status}${detail ? '：' + detail : ''}`, status === 'ok' ? 'info' : 'error'); update(); return run; };
  const after = (step, target) => target === 'next' ? (order[order.indexOf(step.id) + 1] ?? 'end') : target;
  note(run.resumedFrom ? `从运行 ${run.resumedFrom.runId} 的步骤 ${run.resumedFrom.stepId} 续跑` : '运行开始');
  update();
  let current = run.cursor;
  while (current && current !== 'end') {
    if (current === 'fail') return finish('failed', 'condition_fail', '条件分支要求失败结束。');
    if (signal.aborted) return finish('cancelled', 'cancelled', '运行已取消。');
    if (++run.executions > MAX_EXECUTIONS) return finish('failed', 'loop_limit', `执行步骤超过 ${MAX_EXECUTIONS} 次，疑似循环，已停止。`);
    const step = byId.get(current); if (!step) return finish('failed', 'step_unknown', `步骤不存在：${current}`);
    run.cursor = step.id;
    const ctx = contextFor(workflow, run);
    const record = { id: step.id, name: step.name, type: step.type, status: 'running', startedAt: nowIso(now()), attempts: 0 };
    run.steps[step.id] = record; note(`开始步骤 ${step.name}（${step.id}）`); update();
    if (step.type === 'condition') {
      let ok;
      try { ok = evaluateCondition(step.expr, ctx); }
      catch (error) { Object.assign(record, { status: 'failed', error: error.reason || error.message, endedAt: nowIso(now()) }); return finish('failed', 'condition_error', error.reason || error.message); }
      const target = ok ? step.then : step.else;
      Object.assign(record, { status: 'ok', output: ok ? 'true' : 'false', branch: target, endedAt: nowIso(now()) });
      note(`条件 ${step.id} ${ok ? '成立' : '不成立'} → ${target === 'next' ? '下一步' : target}`); update();
      current = after(step, target); continue;
    }
    let lastError = null, outcome = null;
    for (let attempt = 1; attempt <= step.retries + 1; attempt++) {
      if (signal.aborted) break;
      record.attempts = attempt;
      const local = new AbortController(), onAbort = () => local.abort();
      signal.addEventListener('abort', onAbort, { once: true });
      const timer = step.type === 'approval' ? null : setTimeout(() => local.abort(), step.timeoutMinutes * 60000);
      timer?.unref?.();
      const opts = { signal: local.signal, run, attempt };
      try {
        if (step.type === 'ai') outcome = await executors.ai(step, interpolate(step.prompt, ctx), ctx, opts);
        else if (step.type === 'command') {
          outcome = await executors.command(step, interpolate(step.command, ctx), interpolate(step.cwd, ctx) || workflow.folder, opts);
          if (!exitAllowed(step.okExitCodes, Number(outcome?.exitCode))) throw Object.assign(new Error(`退出码 ${outcome?.exitCode} 不在允许范围（${step.okExitCodes}）`), { outcome });
        } else if (step.type === 'tool') {
          let args; try { args = JSON.parse(interpolateJson(step.args, ctx)); } catch { throw new Error('变量替换后参数不是有效 JSON（变量需写在 JSON 字符串的引号里，例如 "path": "{{inputs.file}}"）。'); }
          outcome = await executors.tool(step, step.tool, args, opts);
          if (outcome?.isError) throw Object.assign(new Error(String(outcome.output || '工具返回错误').slice(0, 2000)), { outcome });
        } else if (step.type === 'approval') {
          record.status = 'waiting'; run.status = 'waiting'; record.message = interpolate(step.message, ctx); update();
          outcome = await executors.approval(step, record.message, ctx, opts);
          run.status = 'running';
          if (!outcome?.approved) { Object.assign(record, { status: 'failed', approved: false, ...(outcome?.timedOut ? { timedOut: true } : {}), comment: outcome?.comment || '', output: outcome?.comment || '', endedAt: nowIso(now()) }); if (outcome?.timedOut) return finish('failed', 'approval_timeout', `「${step.name}」${outcome.comment || '等待确认超时，已自动拒绝'}`); return finish('failed', 'rejected', `「${step.name}」被打回${outcome?.comment ? '：' + outcome.comment : ''}`); }
        }
        if (local.signal.aborted && !signal.aborted) throw new Error(`超过步骤超时（${step.timeoutMinutes} 分钟）`);
        lastError = null; break;
      } catch (error) {
        lastError = error; if (error?.outcome) outcome = error.outcome;
        const timedOut = local.signal.aborted && !signal.aborted;
        note(`步骤 ${step.id} 第 ${attempt} 次失败：${timedOut ? `超过步骤超时（${step.timeoutMinutes} 分钟）` : error?.message || error}`, 'error');
        if (timedOut) lastError = new Error(`超过步骤超时（${step.timeoutMinutes} 分钟）`);
        update();
      } finally { if (timer) clearTimeout(timer); signal.removeEventListener('abort', onAbort); }
    }
    if (signal.aborted) { Object.assign(record, { status: 'cancelled', endedAt: nowIso(now()) }); return finish('cancelled', 'cancelled', '运行已取消。'); }
    Object.assign(record, { output: clip(outcome?.output ?? ''), ...(outcome?.exitCode !== undefined ? { exitCode: outcome.exitCode } : {}), ...(outcome?.result !== undefined ? { result: outcome.result } : {}), ...(outcome?.approved !== undefined ? { approved: outcome.approved, comment: outcome.comment || '' } : {}), ...(outcome?.meta ? { meta: outcome.meta } : {}), endedAt: nowIso(now()) });
    if (lastError) {
      record.status = 'failed'; record.error = String(lastError?.message || lastError);
      if (step.onError === 'continue') { note(`步骤 ${step.id} 失败，按设置继续`, 'warn'); update(); current = after(step, step.next); continue; }
      return finish('failed', 'step_failed', `步骤「${step.name}」失败：${record.error}`);
    }
    record.status = 'ok'; note(`完成步骤 ${step.name}`); update();
    current = after(step, step.next);
  }
  return finish('ok');
}

// ======================= Bridge 工具 =======================
export const WORKFLOW_TOOL_DEFINITIONS = [
  { name: 'workflow_list', title: '列出工作流', description: '列出用户保存过的「工作流」（可复用的多步流程）：ID、名称、说明、目标文件夹、输入参数、步骤概要与最近一次运行状态（只读）。接到多步任务时先调用它，看有没有现成的工作流可以直接用 workflow_run 复用，或用 workflow_get 读出步骤照着做。', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, outputSchema: { type: 'object', additionalProperties: true }, annotations: { title: '列出工作流', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'workflow_get', title: '读取工作流', description: '读取一个工作流的完整定义（输入参数、每个节点的提示词/命令/工具参数/条件与连线），用于复用或修改前查看（只读）。', inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'workflow_list 返回的 ID 或工作流名称。' } }, required: ['id'], additionalProperties: false }, outputSchema: { type: 'object', additionalProperties: true }, annotations: { title: '读取工作流', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'workflow_save', title: '保存工作流', description: '把一个多步流程保存为可复用的「工作流」，或修改已有工作流（传 id）。只在用户明确要求保存时调用（例如「把刚才的流程存成工作流」「更新这个工作流」），不要自己主动保存。保存前把这次会变的部分（版本号、文件名、目标等）提成 inputs，用 {{inputs.名称}} 引用；步骤里写清楚可以直接重跑的命令或提示词。节点类型：ai（prompt）、command（command，Bash，cwd 可选，okExitCodes 默认 "0"）、tool（tool + args JSON 对象，字符串里可用变量）、approval（message，运行时暂停等用户确认）、condition（expr，then/else 指向节点 ID、"next"、"end" 或 "fail"）。非条件节点用 next 指定下一个（默认 "next" 即顺序下一个，可写节点 ID 实现循环/跳转）。变量：{{inputs.x}}、{{steps.ID.output}}、{{steps.ID.exitCode}}、{{steps.ID.status}}、{{workflow.folder}}、{{run.id}}。条件运算：== != > < >= <= contains not_contains matches empty not_empty，可用 && 和 ||。用户会在「工作流」页以节点图查看。', inputSchema: { type: 'object', properties: {
    id: { type: 'string', description: '修改已有工作流时传它的 ID；新建时省略。' },
    name: { type: 'string', description: '简短名称，例如「Godot 加密导出」。' },
    description: { type: 'string', description: '这个工作流做什么、什么时候用（AI 复用时靠它判断）。' },
    folder: { type: 'string', description: '目标工作区的绝对路径。' },
    inputs: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, label: { type: 'string' }, default: { type: 'string' }, required: { type: 'boolean' } }, required: ['name'], additionalProperties: false } },
    steps: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'object', properties: { id: { type: 'string', description: '字母开头，只含字母数字 _ -。' }, name: { type: 'string' }, type: { type: 'string', enum: ['ai', 'command', 'tool', 'approval', 'condition'] }, prompt: { type: 'string' }, command: { type: 'string' }, cwd: { type: 'string' }, okExitCodes: { type: 'string' }, tool: { type: 'string' }, args: { description: 'JSON 对象（字符串里可用 {{变量}}）' }, message: { type: 'string' }, expr: { type: 'string' }, then: { type: 'string' }, else: { type: 'string' }, next: { type: 'string' }, onError: { type: 'string', enum: ['stop', 'continue'] }, retries: { type: 'integer', minimum: 0, maximum: 5 }, approvalTimeoutHours: { type: 'number', minimum: 0.05, maximum: 720, description: '人工确认步骤：等待多少小时无人处理就自动拒绝（默认 24）。' }, timeoutMinutes: { type: 'integer', minimum: 1, maximum: 180 } }, required: ['id', 'type'], additionalProperties: false } },
    expected_revision: { type: 'integer', description: '修改时可传 workflow_get 返回的 revision，防止覆盖别人的修改。' }
  }, required: ['name', 'folder', 'steps'], additionalProperties: false }, outputSchema: { type: 'object', additionalProperties: true }, annotations: { title: '保存工作流', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
  { name: 'workflow_delete', title: '删除工作流', description: '删除一个工作流（运行历史保留）。只在用户明确要求删除时调用。', inputSchema: { type: 'object', properties: { id: { type: 'string', description: '工作流 ID 或名称。' } }, required: ['id'], additionalProperties: false }, outputSchema: { type: 'object', additionalProperties: true }, annotations: { title: '删除工作流', readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } },
  { name: 'workflow_run', title: '运行工作流', description: '在当前 OpenCode 窗口排队运行一个已保存的工作流（按其步骤执行，包含人工确认步骤时会等待用户在「工作流」页确认）。返回 run_id，用 workflow_status 查看进度。', inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'workflow_list 返回的 ID 或工作流名称。' }, inputs: { type: 'object', description: '输入参数，键为工作流定义的输入名。', additionalProperties: { type: 'string' } }, resume_run_id: { type: 'string', description: '续跑：失败、取消或中断的运行 ID（workflow_status 可查）；从它中断的步骤（或 from_step）继续，之前已成功的步骤结果沿用，输入默认沿用原运行。' }, from_step: { type: 'string', description: '续跑时从哪个步骤 ID 开始；省略为原运行停下的步骤。' } }, required: ['id'], additionalProperties: false }, outputSchema: { type: 'object', additionalProperties: true }, annotations: { title: '运行工作流', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
  { name: 'workflow_status', title: '工作流运行状态', description: '读取一次工作流运行的状态、当前步骤、每一步的结果摘要；省略 run_id 时返回最近 10 次运行（只读）。', inputSchema: { type: 'object', properties: { run_id: { type: 'string', description: 'workflow_run 返回的 run_id。' } }, additionalProperties: false }, outputSchema: { type: 'object', additionalProperties: true }, annotations: { title: '工作流运行状态', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } }
];
export const WORKFLOW_TOOL_NAMES = new Set(WORKFLOW_TOOL_DEFINITIONS.map(t => t.name));
export const summarizeWorkflow = w => ({ id: w.id, name: w.name, description: w.description, folder: w.folder, inputs: w.inputs, steps: w.steps.map(s => ({ id: s.id, name: s.name, type: s.type })), revision: w.revision });
export function summarizeRun(run, outputChars = 1500) {
  if (!run) return null;
  return { run_id: run.id, workflow_id: run.workflowId, workflow: run.workflowName, status: run.status, reason: run.reason || null, detail: run.detail || null, current_step: run.status === 'ok' ? null : run.cursor, started_at: run.startedAt, ended_at: run.endedAt || null, inputs: run.inputs,
    steps: Object.values(run.steps || {}).map(s => ({ id: s.id, name: s.name, type: s.type, status: s.status, attempts: s.attempts, exit_code: s.exitCode ?? null, error: s.error || null, output: String(s.output ?? '').slice(-outputChars) })) };
}
