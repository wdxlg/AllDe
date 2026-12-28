// 「工作」看板与「自动化」：扩展侧集成（webview 面板、Bridge 工具接线、应用内调度器、无界面运行器）。
// 设计借鉴 Multica（Work / Autopilot 的语义），代码与界面为 AllDe 自行实现。
//
// 运行器选择（详见 docs/work-and-automations.md）：模型密钥保存在 VS Code SecretStorage（Electron safeStorage 加密），
// 只有扩展宿主能读取；ELECTRON_RUN_AS_NODE 的独立 node 进程拿不到密钥，也拿不到 Bridge 工具。因此「关闭时运行」
// 采用：计划任务 → 启动器以 ALLDE_AUTOMATION_RUN=1 启动 AllDe.exe → 本模块在扩展宿主中用 vscode.lm
// （与协作原生执行器相同的模型通道）+ Bridge 调度器执行提示词 → 写运行记录 → 自行退出。每次运行只有用户设定的超时，不限轮次。
const vscode = require('vscode');
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { WorkStore, handleWorkTool, actorForOwner, WORK_TOOL_NAMES, WORK_STATUS_LABELS } from './work-store.mjs';
import { AutopilotStore, automationWorkflowInputs, WindowsTaskScheduler, previewSchedule, describeSchedule, runKey, nextPlanned, pidAlive, AUTOPILOT_TOOL_NAMES, MISSED_POLICIES, RUN_MODES, DEFAULT_TIMEZONE } from './autopilot-store.mjs';
import { nativeMcpResultParts } from './external-mcp-content.mjs';
import { skillGraph, stepOutline } from './skill-graph.mjs';
import { createBlueprint } from './blueprint.mjs';
import { richAction, richLocalRoots, richCsp, richInjectAssets, pdfjsDir, registerWebPreview } from './rich-media.mjs';
import { WorkflowStore, runWorkflow, WORKFLOW_TOOL_NAMES, STEP_TYPES, ON_ERROR, RUN_STATUS, summarizeWorkflow, summarizeRun } from './workflow-store.mjs';

const TICK_MS = 30000, INSTANCE_FRESH_MS = 90000, HEADLESS_SIBLING_WINDOW_MS = 120000;
const MAX_FAILURES_BEFORE_PAUSE = 3;
const BLOCKED_TOOLS = new Set(['bridge_ask_user', 'desktop_prompt', 'configure_mcp']);
const AUTOMATION_TOOLS_ALLOWED = new Set(['start', 'bridge_get_effective_rules', 'bridge_acknowledge_rules', 'bridge_get_tool_gates']);
const nowIso = (ms = Date.now()) => new Date(ms).toISOString();
const newId = prefix => `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`;
// unlimit-2: transcripts, summaries and failure details are kept whole (the old clip() helper is gone).
const str = s => String(s ?? '');
const safeBootJson = v => JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, ch => ({ '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029' })[ch]);
const shanghai = ms => new Intl.DateTimeFormat('zh-CN', { timeZone: DEFAULT_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
class RunError extends Error { constructor(code, message) { super(message); this.code = code; } }

function installInfo() {
  try {
    const installDir = path.resolve(vscode.env.appRoot, '..', '..');
    let exe = path.join(installDir, 'AllDe.exe');
    if (!fs.existsSync(exe)) { const name = fs.readdirSync(installDir).find(n => /\.exe$/i.test(n) && !/unins|update|helper/i.test(n)); exe = name ? path.join(installDir, name) : null; }
    return exe ? { exe, installDir } : null;
  } catch { return null; }
}

function codiconDirectory() {
  try { const dir = path.join(vscode.env.appRoot, 'out', 'media'); return fs.existsSync(path.join(dir, 'codicon.ttf')) ? vscode.Uri.file(dir) : null; } catch { return null; }
}

export function registerWorkAndAutomations(context, bridge, output) {
  const service = bridge.automation;
  const root = service?.directory;
  if (!root) { output.appendLine('[work] 共享存储根不可用，工作与自动化未启用。'); return; }
  const log = message => output.appendLine('[work] ' + message);
  const work = new WorkStore({ directory: root });
  const store = new AutopilotStore({ directory: root });
  const flows = new WorkflowStore({ directory: root });
  const activeFlows = new Map(); // workflow runId → { controller, workflowId }
  const approvals = new Map();   // workflow runId → { stepId, resolve, reject, message }
  const scheduler = new WindowsTaskScheduler(store);
  const instanceId = crypto.randomUUID();
  const headless = process.env.ALLDE_AUTOMATION_RUN === '1';
  const startedAt = Date.now();
  const runnerOwners = new Map(); // native-chat owner → { automation, runId }
  const activeRuns = new Map();   // runId → { cts, automationId }
  const panels = new Map();
  // AI 保存或运行工作流时，让「工作流」页打开并跟随到对应的工作流 / 运行。
  let flowFocus = null;
  function revealFlow(workflowId, runId, kind) { flowFocus = { workflowId, runId: runId || null, kind, at: Date.now() }; /* rungraph-20261126：工作流页已换成运行图，AI 保存 / 运行工作流不再自动弹出页面 */ void headless; }
  // ---------------- Skill 可视化（Skill 即工作流）----------------
  // 每个 Skill 都按 skill-graph 画成节点图；AI 用 skill 工具加载某个 Skill 时开始一次「Skill 运行」，
  // 它按步骤用 skill({name, step, status, note}) 汇报进度，期间的每次工具调用（命令、读写文件……）记到当前步骤下。
  const skillRuns = new Map(); // runId → run（只保存在内存里，最近 40 次）
  const skillGraphs = new Map(); // file → { mtime, graph }
  const SKILL_IDLE_MS = 30 * 60000;
  const workspaceRootPath = () => { try { return (globalThis.__ocActiveFolder?.() ?? vscode.workspace.workspaceFolders?.[0])?.uri.fsPath || ''; } catch { return ''; } };
  function skillCatalog() {
    const api = globalThis.__ocSkillApi; if (!api?.list) return [];
    try { const cat = api.list(workspaceRootPath()); return (cat?.skills || []).filter(s => !s.shadowedBy); } catch { return []; }
  }
  function graphOf(file) {
    let st; try { st = fs.statSync(file); } catch { return null; }
    const hit = skillGraphs.get(file); if (hit && hit.mtime === st.mtimeMs) return { ...hit.graph, mtime: st.mtimeMs };
    let graph; try { graph = skillGraph(fs.readFileSync(file, 'utf8')); } catch (e) { graph = { steps: [{ id: 's1', type: 'ai', name: '按 Skill 说明执行', prompt: '读取失败：' + (e?.message || e), next: 'next' }], notes: [], explicit: false }; }
    skillGraphs.set(file, { mtime: st.mtimeMs, graph }); return { ...graph, mtime: st.mtimeMs };
  }
  const skillFlowId = name => 'skill:' + name;
  // 画布上的节点位置：用户拖动后按工作流 / Skill 的 id 存一份（不改工作流定义，不涨版本号）
  const layoutsFile = () => path.join(flows.directory, 'layouts.v1.json');
  function readLayouts() { try { const v = JSON.parse(fs.readFileSync(layoutsFile(), 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } }
  function saveLayout(input = {}) {
    const id = str(input.id).slice(0, 200); if (!id) fail2('LAYOUT_ID_REQUIRED', '缺少工作流 ID。');
    const all = readLayouts(), clean = {};
    if (input.nodes && typeof input.nodes === 'object') for (const [k, v] of Object.entries(input.nodes).slice(0, 300)) {
      if (!/^[\w:-]{1,60}$/.test(k) || !v) continue; const x = Math.round(Number(v.x)), y = Math.round(Number(v.y));
      if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 100000 && Math.abs(y) <= 100000) clean[k] = { x, y };
    }
    const nodes = input.merge === true ? { ...(all[id] || {}), ...clean } : clean;
    if (Object.keys(nodes).length) all[id] = nodes; else delete all[id];
    const keys = Object.keys(all); for (const k of keys.slice(0, Math.max(0, keys.length - 500))) delete all[k];
    fs.mkdirSync(path.dirname(layoutsFile()), { recursive: true }); const tmp = layoutsFile() + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(all)); fs.renameSync(tmp, layoutsFile()); postFlows(); return { ok: true };
  }
  // 在画布上改 Skill 的节点图：写回 SKILL.md 里的 ```flow 代码块（没有就在末尾加一个，原有正文不动）
  const FLOW_KEYS = ['id', 'type', 'name', 'prompt', 'command', 'cwd', 'tool', 'args', 'message', 'expr', 'next', 'then', 'else', 'options', 'optionOf'];
  function cleanFlowSteps(list) {
    if (!Array.isArray(list) || !list.length) fail2('SKILL_FLOW_EMPTY', '至少需要一个节点。');
    if (list.length > 30) fail2('SKILL_FLOW_TOO_MANY', 'Skill 的节点图最多 30 个节点。');
    return list.map((s, i) => { const o = {}; for (const k of FLOW_KEYS) { const v = s?.[k]; if (v === undefined || v === null || v === '') continue; o[k] = k === 'options' ? (Array.isArray(v) ? v.map(x => str(x).slice(0, 40)) : []) : str(typeof v === 'object' ? JSON.stringify(v) : v).slice(0, 4000); } o.id = /^[\w-]{1,40}$/.test(o.id || '') ? o.id : 's' + (i + 1); o.name = o.name || o.id; return o; });
  }
  async function saveSkillFlow(input = {}) {
    const sk = skillCatalog().find(x => x.name === str(input.name)); if (!sk) fail2('SKILL_UNKNOWN', '找不到这个 Skill。');
    const file = sk.file;
    if (/[\\/]resources[\\/]app[\\/]/i.test(file)) fail2('SKILL_READONLY', '内置 Skill 不能直接修改，请先复制到你自己的 Skill 目录。');
    try { fs.accessSync(file, fs.constants.W_OK); } catch { fail2('SKILL_READONLY', '这个 SKILL.md 不可写。'); }
    const steps = cleanFlowSteps(input.steps), md = fs.readFileSync(file, 'utf8'), re = /```(?:flow|workflow)[^\n]*\n[\s\S]*?```/i;
    const block = '```flow\n' + JSON.stringify({ steps }, null, 2) + '\n```';
    let next;
    if (re.test(md)) next = md.replace(re, () => block);
    else {
      const ok = await vscode.window.showWarningMessage(`把节点图写进 Skill「${sk.name}」的 SKILL.md？`, { modal: true, detail: '会在文件末尾加一个 flow 代码块，原有正文不动。之后这个 Skill 按节点图显示，AI 用它时也按这些步骤汇报进度。' }, '写入');
      if (ok !== '写入') return null;
      next = md.replace(/\s*$/, '') + '\n\n## 节点图\n\n' + block + '\n';
    }
    fs.writeFileSync(file, next); skillGraphs.delete(file); postFlows(); return { ok: true };
  }
  function sweepSkillRuns() {
    const now = Date.now();
    for (const r of skillRuns.values()) if ((r.status === 'running' || r.status === 'waiting') && now - r.touchedAt > SKILL_IDLE_MS) { r.status = 'cancelled'; r.reason = 'interrupted'; r.endedAt = nowIso(r.touchedAt); for (const s of Object.values(r.steps)) if (s.status === 'running') { s.status = 'cancelled'; s.endedAt = r.endedAt; } }
    const all = [...skillRuns.values()].sort((a, b) => b.touchedAt - a.touchedAt);
    for (const r of all.slice(40)) skillRuns.delete(r.id);
  }
  function skillFlows() {
    sweepSkillRuns();
    return skillCatalog().map(s => {
      const g = graphOf(s.file) || { steps: [], notes: [], explicit: false, mtime: 0 };
      const runs = [...skillRuns.values()].filter(r => r.skill === s.name).sort((a, b) => b.touchedAt - a.touchedAt);
      return { id: skillFlowId(s.name), kind: 'skill', name: s.name, description: s.description || '', folder: s.dir, file: s.file, source: s.source || s.scope || '', enabled: s.enabled !== false, steps: g.steps, notes: g.notes, explicit: g.explicit, inputs: [], revision: Math.round(g.mtime || 0), updatedAt: g.mtime ? nowIso(g.mtime) : null, lastRun: runs[0] ? skillRunSummary(runs[0]) : null, running: runs.some(r => r.status === 'running' || r.status === 'waiting') };
    });
  }
  function skillRunSummary(r) { return { id: r.id, workflowId: r.workflowId, workflowName: r.skill, kind: 'skill', status: r.status, reason: r.reason || '', trigger: 'tool', startedAt: r.startedAt, endedAt: r.endedAt || null, cursor: r.cursor, active: r.status === 'running' || r.status === 'waiting', approval: null, summary: r.summary || '' }; }
  const activeSkillRun = () => [...skillRuns.values()].filter(r => r.status === 'running' || r.status === 'waiting').sort((a, b) => b.touchedAt - a.touchedAt)[0] || null;
  const touch = r => { r.touchedAt = Date.now(); postFlows(); };
  globalThis.__ocSkillFlow = {
    hasActive(name) {
      const target = str(name).trim().toLowerCase();
      if (!target) return false;
      for (const r of skillRuns.values()) {
        if (r.skill.toLowerCase() === target && (r.status === 'running' || r.status === 'waiting')) return true;
      }
      return false;
    },
    // skill 工具加载某个 Skill 时调用：返回追加给 AI 的步骤清单与汇报方式
    loaded(skill) {
      if (headless || !skill?.file) return null;
      const g = graphOf(skill.file); if (!g || !g.steps.length) return null;
      for (const r of skillRuns.values()) if (r.skill === skill.name && (r.status === 'running' || r.status === 'waiting')) { r.status = 'cancelled'; r.reason = 'reloaded'; r.endedAt = nowIso(); }
      const run = { id: newId('srun'), skill: skill.name, workflowId: skillFlowId(skill.name), status: 'running', startedAt: nowIso(), touchedAt: Date.now(), cursor: g.steps[0].id, steps: {}, log: [], summary: '' };
      run.steps[g.steps[0].id] = { id: g.steps[0].id, status: 'running', startedAt: run.startedAt, events: [] };
      skillRuns.set(run.id, run); revealFlow(run.workflowId, run.id, 'skill'); postFlows();
      return { runId: run.id, text: [
        `【可视化节点图】运行 ${run.id} 已在「工作流」页实时追踪。每步开始/结束调 skill({"name":"${skill.name}","step":"<步骤ID>","status":"start"|"done"|"failed"|"skip","note":"一句话结果"})（轻量不重载）；分支仅汇报所选子步骤；全部完成调 status="finish"（受阻调 "failed"）。`,
        '步骤：', stepOutline(g.steps)
      ].join('\n') };
    },
    // skill 工具带 step / status 调用时：更新进度
    step(args) {
      const name = str(args?.name).trim();
      let status = str(args?.status).trim().toLowerCase();
      let stepId = str(args?.step).trim();
      const note = str(args?.note).slice(0, 2000);
      let run = [...skillRuns.values()].filter(r => r.skill.toLowerCase() === name.toLowerCase()).sort((a, b) => b.touchedAt - a.touchedAt)[0];
      if (!run || (run.status !== 'running' && run.status !== 'waiting')) {
        const s = skillCatalog().find(x => x.name.toLowerCase() === name.toLowerCase());
        if (!s) return { text: `没有名为 ${name} 的 Skill。`, isError: true };
        const started = globalThis.__ocSkillFlow.loaded(s); run = started ? skillRuns.get(started.runId) : null;
        if (!run) return { text: '已记录。' };
      }
      const g = graphOf(skillCatalog().find(x => x.name === run.skill)?.file || '') || { steps: [] };
      const now = nowIso();
      const closeRunning = (except, to = 'ok') => { for (const s of Object.values(run.steps)) if (s.status === 'running' && s.id !== except) { s.status = to; s.endedAt = now; } };
      if (status === 'finish' || status === 'end' || status === 'completed' || status === 'complete' || (!stepId && (status === 'done' || status === 'ok'))) {
        closeRunning(null); run.status = 'ok'; run.endedAt = now; run.summary = note; run.cursor = null; touch(run);
        return { text: '已记录：这个 Skill 运行完成。' };
      }
      if (!stepId) {
        if (status === 'failed' || status === 'fail' || status === 'error') { closeRunning(null, 'failed'); run.status = 'failed'; run.reason = 'step_failed'; run.endedAt = now; run.summary = note; touch(run); return { text: '已记录：运行失败。' }; }
        stepId = run.cursor || g.steps[0]?.id || '';
        if (!stepId) return { text: '已记录。' };
      }
      if (!status) status = note && run.steps[stepId]?.status === 'running' ? 'done' : 'start';
      if (!g.steps.length) return { text: '已记录。' };
      const stepLower = stepId.toLowerCase();
      const def = g.steps.find(s => s.id === stepId)
        || g.steps.find(s => s.id.toLowerCase() === stepLower)
        || g.steps.find(s => str(s.name).trim().toLowerCase() === stepLower)
        || (/^\d+$/.test(stepId) ? g.steps[Number(stepId) - 1] : null);
      if (!def) return { text: `没有步骤 ${stepId}。可用：${g.steps.map(s => s.id).join(', ')}`, isError: true };
      const resolvedId = def.id;
      const st = run.steps[resolvedId] || (run.steps[resolvedId] = { id: resolvedId, status: 'pending', events: [] });
      if (status === 'start' || status === 'running') {
        closeRunning(resolvedId); st.status = def.type === 'approval' ? 'waiting' : 'running'; st.startedAt = st.startedAt || now; run.cursor = resolvedId; run.status = st.status === 'waiting' ? 'waiting' : 'running';
        if (def.optionOf) { const parent = run.steps[def.optionOf] || (run.steps[def.optionOf] = { id: def.optionOf, events: [] }); parent.status = 'ok'; parent.branch = resolvedId; parent.endedAt = parent.endedAt || now; }
      } else if (status === 'done' || status === 'ok') { st.status = 'ok'; st.endedAt = now; st.startedAt = st.startedAt || now; if (run.status === 'waiting') run.status = 'running'; if (def.optionOf) { const parent = run.steps[def.optionOf] || (run.steps[def.optionOf] = { id: def.optionOf, events: [] }); parent.status = 'ok'; parent.branch = resolvedId; } }
      else if (status === 'failed' || status === 'fail' || status === 'error') { st.status = 'failed'; st.endedAt = now; run.cursor = resolvedId; }
      else if (status === 'skip' || status === 'skipped') { st.status = 'skipped'; st.endedAt = now; }
      else return { text: 'status 只能是 start / done / failed / skip / finish。', isError: true };
      if (note) { st.output = note; st.events.push({ at: now, kind: 'note', text: note }); }
      touch(run);
      return { text: `已记录：${def.name} → ${st.status}` };
    },
    // 每个工具调用 / 结果（来自对话执行流）：挂到当前运行的当前步骤下
    trace(item) {
      if (item?.type !== 'tool_call' && item?.type !== 'tool_result') return;
      const run = activeSkillRun(); if (!run) return;
      const d = item.data && typeof item.data === 'object' ? item.data : {}, name = str(d.name);
      if (!name || name === 'skill') return;
      const st = run.cursor ? (run.steps[run.cursor] || (run.steps[run.cursor] = { id: run.cursor, status: 'running', events: [] })) : null; if (!st) return;
      if (item.type === 'tool_call') {
        const a = d.arguments && typeof d.arguments === 'object' ? d.arguments : {};
        const brief = str(a.command ?? a.cmd ?? a.path ?? a.paths ?? a.query ?? a.url ?? (Object.keys(a).length ? JSON.stringify(a) : '')).slice(0, 400);
        st.events.push({ at: nowIso(), kind: 'call', id: str(d.id), tool: name, text: brief });
      } else {
        const ev = [...st.events].reverse().find(e => e.kind === 'call' && e.id === str(d.id));
        const out = str(d.text).replace(/^=== RUN_COMMAND BEGIN ===[\s\S]*?--- OUTPUT BEGIN ---\n?/, '').replace(/\n?--- OUTPUT END ---[\s\S]*$/, '').trim().slice(-1200);
        if (ev) { ev.result = out; ev.isError = !!d.isError; ev.ms = typeof d.duration_ms === 'number' ? d.duration_ms : undefined; }
        else st.events.push({ at: nowIso(), kind: 'result', tool: name, text: out, isError: !!d.isError });
      }
      if (st.events.length > 60) st.events.splice(0, st.events.length - 60);
      touch(run);
    }
  };
  let holder = false, disposed = false, queue = Promise.resolve(), lastEnsure = null, lastEnsureError = null;
  const instancesDir = path.join(store.directory, 'instances');

  // ---------------- identities ----------------
  const automationActor = a => ({ kind: 'automation', id: a.id, name: '自动化 · ' + a.name });
  const userActor = { kind: 'user', id: 'user', name: '我' };
  const taskStore = () => bridge.dispatcher?.taskStore;
  const taskIdFor = owner => { try { return taskStore()?.currentByOwner?.get(owner) || null; } catch { return null; } };
  const actorFor = owner => { const r = runnerOwners.get(owner); if (r) return automationActor(r.automation); let name; try { name = service.connections?.get(owner)?.name; } catch {} if (!name) { try { const t = taskStore()?.tasks?.get(taskIdFor(owner) || ''); if (t?.title) name = t.title.slice(0, 40); } catch {} } return actorForOwner(owner, name); };
  const baselineFor = item => { try { return item.taskId ? service.taskGitBaselines?.get(item.taskId) || null : null; } catch { return null; } };
  const assigneeOptions = () => {
    const out = [{ kind: 'user', id: 'user', name: '我（用户）' }];
    const activeStates = new Set(['running', 'awaiting_user', 'awaiting_sync']);
    try { for (const t of [...(taskStore()?.tasks?.values() || [])].slice(-40).reverse()) if (t?.owner && !t.displayDeleted && activeStates.has(t.state)) out.push({ kind: String(t.owner).startsWith('native-chat:') ? 'session' : 'agent', id: t.owner, name: str(t.title || t.owner).slice(0, 40) + (String(t.owner).startsWith('native-chat:') ? '（对话）' : '（Bridge）') }); } catch {}
    for (const a of store.list()) out.push({ kind: 'automation', id: a.id, name: '自动化 · ' + a.name });
    const seen = new Set(); return out.filter(o => { const k = o.kind + o.id; if (seen.has(k)) return false; seen.add(k); return true; });
  };

  // ---------------- Bridge tools (routed from AutomationService.handleTool) ----------------
  service.workBoard = {
    handleTool: async (name, args, owner) => {
      if (WORK_TOOL_NAMES.has(name)) return handleWorkTool(work, name, args, { actor: actorFor(owner), taskIdFor: () => taskIdFor(owner), baselineFor });
      if (name === 'automation_list') return { automations: store.list().map(a => ({ id: a.id, name: a.name, enabled: a.enabled, schedule: describeSchedule(a.schedule), mode: a.mode, folder: a.folder, next: (() => { const n = store.nextRunFor(a, Date.now()); return n ? nowIso(n) : null; })(), last_status: a.state?.lastStatus || null })) };
      if (WORKFLOW_TOOL_NAMES.has(name)) return handleWorkflowTool(name, args);
      if (name === 'automation_run_now') { const a = store.get(args.id); enqueue(() => executeRun(a, Date.now(), { trigger: 'manual_tool' })); return { queued: true, id: a.id, note: '已排队在本窗口执行；结果见「自动化」页的运行历史。' }; }
      throw Object.assign(new Error('未知工具：' + name), { code: 'TOOL_UNKNOWN' });
    }
  };

  // ---------------- runner ----------------
  async function pickModel(a) {
    const groups = await Promise.allSettled(['allde'].map(vendor => vscode.lm.selectChatModels({ vendor })));
    const models = groups.flatMap(g => g.status === 'fulfilled' ? g.value : []);
    if (a.model?.id) { const hit = models.find(m => m.id === a.model.id && (!a.model.vendor || m.vendor === a.model.vendor)); if (hit) return hit; throw new RunError('model_unavailable', `指定模型不可用：${a.model.vendor}/${a.model.id}`); }
    if (!models.length) throw new RunError('no_model', '没有可用的 AllDe 模型（未配置提供商或密钥）。');
    return models[0];
  }
  function toolAllowed(name) {
    const raw = String(name || '');
    if (!raw || BLOCKED_TOOLS.has(raw) || raw.startsWith('ext__')) return false;
    const tail = raw.split('__').pop();
    const mcpStripped = tail.startsWith('mcp_') ? tail.replace(/^mcp_[^_]+_/, '') : tail;
    for (const cand of [tail, mcpStripped]) {
      if (BLOCKED_TOOLS.has(cand) || AUTOPILOT_TOOL_NAMES.has(cand)) return false;
      if (service.hasTool?.(cand) && !(AUTOMATION_TOOLS_ALLOWED.has(cand) || cand.startsWith('bridge_memory_') || WORK_TOOL_NAMES.has(cand))) return false;
    }
    return true;
  }
  /* hark-batch-filter-r3-20261129: 过滤要看穿 bridge_batch——批量调用里的每个内层调用（可再嵌套 bridge_batch）都按同一规则检查，
     自动化 / 工作流运行工具一律拒绝，否则模型能用 bridge_batch 包一层 automation_run_now / workflow_run 让自己触发自己。返回拒绝原因或 null。 */
  function toolCallBlocked(name, args, depth = 0) {
    const n = String(name || ''), seg = n.split('__').pop(), mcpTail = seg.startsWith('mcp_') ? seg.replace(/^mcp_[^_]+_/, '') : seg;
    const bare = (AUTOPILOT_TOOL_NAMES.has(mcpTail) || WORKFLOW_TOOL_NAMES.has(mcpTail) || mcpTail === 'bridge_batch' || !toolAllowed(mcpTail)) ? mcpTail : seg;
    if (!n) return '缺少工具名';
    if (depth > 4) return 'bridge_batch 嵌套层数过多';
    if (AUTOPILOT_TOOL_NAMES.has(n) || AUTOPILOT_TOOL_NAMES.has(bare)) return `不能调用自动化工具 ${n}（避免自己触发自己）`;
    if (WORKFLOW_TOOL_NAMES.has(n) || WORKFLOW_TOOL_NAMES.has(bare)) { if (bare === 'workflow_run' || bare === 'workflow_save' || bare === 'workflow_delete' || depth > 0 || !toolAllowed(n) || !toolAllowed(bare)) return `不能调用工作流工具 ${n}（避免递归触发）`; }
    if (!toolAllowed(n) || !toolAllowed(bare)) return `运行中不可用的工具：${n}`;
    if (bare === 'bridge_batch') {
      const calls = Array.isArray(args?.calls) ? args.calls : [];
      for (const c of calls) { const why = toolCallBlocked(c?.tool ?? c?.name, c?.arguments ?? c?.args ?? c?.input ?? {}, depth + 1); if (why) return 'bridge_batch 内的调用被拒绝：' + why; }
    }
    return null;
  }
  async function agentLoop({ model, modelConfig, owner, prompt, token, signal, transcript, chatTask, usageLabel }) {
    const definitions = await bridge.nativeWorkerToolDefinitions();
    const tools = definitions.filter(t => toolAllowed(t.name)).map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }));
    const allowed = new Set(tools.map(t => t.name));
    const messages = [vscode.LanguageModelChatMessage.User(prompt)];
    let calls = 0;
    const isDutyModel = model?.vendor === 'oc-duty' || String(model?.id || '').startsWith('oc-duty:');
    const dutyUse = isDutyModel ? globalThis.__ocDuty?.beginUse?.(String(model.id || model.name || '').replace(/^oc-duty:/i, ''), { kind: 'automation', label: usageLabel || '自动化任务' }) : null;
    try {
    for (let turn = 1; ; turn++) {
      if (signal.aborted) throw new RunError('timeout', '超过时间预算，已停止模型循环（已发出的命令不一定已停止）。');
      const reqOpts = { tools, toolMode: vscode.LanguageModelChatToolMode.Auto };
      if (modelConfig && typeof modelConfig === 'object' && Object.keys(modelConfig).length) reqOpts.configuration = modelConfig;
      const response = await model.sendRequest(messages, reqOpts, token);
      let text = ''; const pending = [];
      for await (const part of response.stream) {
        if (signal.aborted) throw new RunError('timeout', '超过时间预算，模型输出被中止。');
        if (part instanceof vscode.LanguageModelTextPart) text += part.value;
        else if (part instanceof vscode.LanguageModelToolCallPart) pending.push(part);
      }
      if (text) transcript.push({ at: nowIso(), role: 'assistant', text });
      messages.push(vscode.LanguageModelChatMessage.Assistant([...(text ? [new vscode.LanguageModelTextPart(text)] : []), ...pending]));
      if (!pending.length) return { text: text.trim(), turns: turn, calls };
      const results = [];
      for (const call of pending) {
        calls++;
        let result;
        const blocked = allowed.has(call.name) ? toolCallBlocked(call.name, call.input || {}) : `自动化运行中不可用的工具：${call.name}`;
        if (blocked) result = { content: [{ type: 'text', text: blocked }], isError: true };
        else {
          try { result = await bridge.dispatcher.dispatch(call.name, call.input || {}, { signal, commandOwnerId: owner, taskOwnerId: owner }); }
          catch (error) { result = { content: [{ type: 'text', text: '工具调用失败：' + (error?.message || error) }], isError: true }; }
        }
        if (!result?.isError && ['set_todos', 'update_plan'].includes(call.name) && result?.structuredContent?.task_id === chatTask.id && Number.isSafeInteger(result.structuredContent.task_revision)) chatTask.revision = result.structuredContent.task_revision;
        const resultText = (result?.content || []).filter(c => c?.type === 'text').map(c => c.text).join('\n');
        transcript.push({ at: nowIso(), role: 'tool', tool: call.name, input: JSON.stringify(call.input || {}), isError: !!result?.isError, result: str(resultText) });
        results.push(new vscode.LanguageModelToolResultPart(call.callId, nativeMcpResultParts(vscode, result)));
      }
      messages.push(vscode.LanguageModelChatMessage.User(results));
    }
    } finally {
      try { dutyUse?.dispose?.(); } catch {}
    }
  }
  function buildPrompt(a, run, rules, chatTask, item) {
    return [
      '【AllDe 自动化运行（无人值守）】',
      `自动化：${a.name}（${a.id}）｜计划：${shanghai(Date.parse(run.plannedAt))}（${DEFAULT_TIMEZONE}）｜触发：${run.trigger}｜工作区：${a.folder}`,
      rules?.instructions ? '\n' + rules.instructions + '\n' : '',
      `任务卡：${chatTask.id}（修订 ${chatTask.revision}），用 set_todos 随进度维护并在结束前如实闭合。`,
      item ? `关联工作项 #${item.number}（${item.id}）已置 in_progress，系统将按最终答复自动转交 in_review（勿设 done；补充记录用 work_update.comment）。` : '',
      `硬约束：无人值守禁止提问；遇需授权/歧义/缺前置条件时立即停止，最终答复必须以「受阻：」开头写明原因；严禁启动常驻后台进程；预算 ${a.timeoutMinutes} 分钟。`,
      '\n任务：\n' + a.prompt,
      '\n最后用简体中文输出精简摘要：已完成内容、产物路径、验证结果、遗留问题。'
    ].filter(Boolean).join('\n');
  }
  async function executeRun(automation, plannedMs, { trigger = 'scheduled' } = {}) {
    const manual = trigger.startsWith('manual');
    const a = store.list().find(x => x.id === automation.id) || automation;
    const key = manual ? `${a.id}@manual-${nowIso()}` : runKey(a.id, plannedMs);
    if (!store.claim(key, instanceId)) { log(`跳过已被其他实例领取的运行 ${key}`); return null; }
    const run = { id: newId('run'), automationId: a.id, name: a.name, key, plannedAt: nowIso(plannedMs), trigger: headless && !manual ? 'scheduled_while_closed' : trigger, status: 'running', startedAt: nowIso(), pid: process.pid, instanceId, timeoutMinutes: a.timeoutMinutes, mode: a.mode };
    store.appendRun(run); postAll();
    const transcript = [{ at: nowIso(), role: 'system', text: `运行 ${run.id} 开始` }];
    const owner = 'native-chat:' + crypto.randomUUID();
    const cts = new vscode.CancellationTokenSource(), controller = new AbortController();
    const timer = setTimeout(() => { controller.abort(); cts.cancel(); }, a.timeoutMinutes * 60000);
    activeRuns.set(run.id, { cts, controller, automationId: a.id });
    let item = null, chatTask = null, status = 'ok', reason = null, detail = null, summary = '', model = null, stats = {};
    try {
      if (!fs.existsSync(a.folder)) throw new RunError('folder_missing', `目标文件夹不存在：${a.folder}`);
      if (a.mode === 'create_work_item') {
        let projectId = a.projectId && work.projects().some(p => p.id === a.projectId) ? a.projectId : null;
        item = work.create({ title: `${a.name} · ${shanghai(plannedMs)}`, description: a.prompt, projectId, projectName: projectId ? undefined : '自动化', status: 'in_progress', assignee: automationActor(a), automationId: a.id, runId: run.id, folder: a.folder }, automationActor(a));
      }
      if (a.mode === 'run_workflow') {
        const wf = flows.get(a.workflowId);
        transcript.push({ at: nowIso(), role: 'system', text: `运行工作流「${wf.name}」` });
        const wfInputs = automationWorkflowInputs(a), missingInputs = missingWorkflowInputs(wf, wfInputs);
        if (missingInputs.length) throw new RunError('workflow_inputs_missing', `工作流「${wf.name}」缺少必填输入：${missingInputs.map(i => i.label || i.name).join('、')}。请在自动化的「工作流输入」里按「名称=值」每行一个填写。`);
        const wr = await startWorkflow(wf, { inputs: wfInputs, trigger: 'automation', signal: controller.signal }).done;
        stats = { workflowRunId: wr.id };
        summary = `工作流「${wf.name}」${RUN_STATUS[wr.status] || wr.status}` + (wr.detail ? `：${wr.detail}` : '') + '\n' + Object.values(wr.steps || {}).map(s => `- ${s.name}：${RUN_STATUS[s.status] || s.status}`).join('\n');
        transcript.push({ at: nowIso(), role: 'assistant', text: summary });
        if (wr.status !== 'ok') { status = 'failed'; reason = controller.signal.aborted ? 'timeout' : 'workflow_failed'; detail = wr.detail || wr.reason || wr.status; }
      } else {
      model = await pickModel(a);
      runnerOwners.set(owner, { automation: a, runId: run.id });
      const rules = await service.prepareNative(owner, a.folder, 'code');
      chatTask = bridge.dispatcher.ensureNativeChatTask(owner, model.id, '自动化：' + a.name);
      if (item) item = work.update(item.id, { expected_revision: item.revision, taskId: chatTask.id }, automationActor(a));
      const result = await agentLoop({ model, modelConfig: a.modelConfig, owner, prompt: buildPrompt(a, run, rules, chatTask, item), token: cts.token, signal: controller.signal, transcript, chatTask, usageLabel: '自动化 · ' + a.name });
      summary = result.text || '（模型没有给出文字答复）'; stats = { turns: result.turns, toolCalls: result.calls };
      if (/^\s*受阻[:：]/.test(summary)) { status = 'failed'; reason = 'agent_blocked'; detail = summary.replace(/^\s*受阻[:：]\s*/, ''); }
      }
    } catch (error) {
      status = 'failed'; reason = error?.code && typeof error.code === 'string' ? error.code : (controller.signal.aborted ? 'timeout' : 'error'); detail = str(error?.message || error);
      transcript.push({ at: nowIso(), role: 'system', text: '失败：' + detail });
    } finally {
      clearTimeout(timer); activeRuns.delete(run.id); runnerOwners.delete(owner);
      try { if (chatTask) bridge.finishNativeChatTask(owner, chatTask.id, chatTask.revision, status === 'ok'); } catch {}
      try { service.disconnect?.(owner); service.nativeAssignments?.delete(owner); service.connections?.delete(owner); } catch {}
      cts.dispose();
    }
    if (item) {
      try {
        const cur = work.get(item.id);
        /* hark-keep-done-20261129: 运行期间用户已把事项标为完成/取消，就不再改回 in_review / blocked，只把结果记成评论 */
        if (['done', 'cancelled'].includes(cur.status)) work.update(item.id, { expected_revision: cur.revision, comment: (status === 'ok' ? '自动化运行已结束（事项已由你关闭，状态保持不变）：\n' + str(summary) : `自动化运行失败（事项已由你关闭，状态保持不变）：${reason}：${str(detail)}`).slice(0, 8000) }, automationActor(a));
        else if (status === 'ok') work.update(item.id, { expected_revision: cur.revision, status: 'in_review', summary: str(summary) }, automationActor(a), { baselineFor });
        else work.update(item.id, { expected_revision: cur.revision, status: 'blocked', blockedReason: `${reason}：${str(detail)}` }, automationActor(a));
      } catch (error) { log('工作项状态未能更新：' + error.message); }
    }
    store.saveTranscript(run.id, { runId: run.id, automationId: a.id, model: model ? `${model.vendor}/${model.id}` : null, entries: transcript });
    store.appendRun({ id: run.id, automationId: a.id, key, plannedAt: run.plannedAt, status, reason, detail, summary: str(summary), endedAt: nowIso(), workItemId: item?.id || null, workItemNumber: item?.number || null, chatTaskId: chatTask?.id || null, model: model ? `${model.vendor}/${model.id}` : null, ...stats });
    const failures = status === 'ok' ? 0 : (a.state?.consecutiveFailures || 0) + 1;
    try {
      store.patchState(a.id, { lastRunId: run.id, lastStatus: status, lastRunAt: nowIso(), consecutiveFailures: failures });
      if (!manual && failures >= MAX_FAILURES_BEFORE_PAUSE) {
        const latest = store.get(a.id);
        if (latest.enabled) { store.save({ ...latest, enabled: false, expected_revision: latest.revision }); store.patchState(a.id, { pausedReason: `连续 ${failures} 次失败，已自动停用；修复后重新启用。` }); void vscode.window.showWarningMessage(`自动化「${a.name}」连续 ${failures} 次失败，已自动停用。`); }
      }
    } catch (error) { log('自动化状态未能更新：' + error.message); }
    log(`运行 ${run.id}（${a.name}）结束：${status}${reason ? ' / ' + reason : ''}`);
    postAll();
    void ensureTask();
    return { runId: run.id, status };
  }
  // ---------------- workflows ----------------
  const sleep = (ms, signal) => new Promise(resolve => { const t = setTimeout(resolve, ms); signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true }); });
  const resultText = result => (result?.content || []).filter(c => c?.type === 'text').map(c => c.text).join('\n');
  function parseCommand(result, defaultStatus) {
    const sc = result?.structuredContent || {}, t = resultText(result);
    const pick = (key, re) => sc[key] !== undefined && sc[key] !== null ? sc[key] : (re.exec(t)?.[1] ?? null);
    const status = String(pick('status', /^status: (\w+)/m) || (result?.isError ? 'failed' : (defaultStatus || 'completed')));
    const exitRaw = pick('exit_code', /^exit_code: (-?\d+)/m), commandId = pick('command_id', /^command_id: (cmd_[A-Za-z0-9]+)/m);
    const start = Number(pick('output_start_offset', /^output_start_offset: (\d+)/m) || 0);
    const body = typeof sc.output === 'string' ? sc.output : (/--- OUTPUT BEGIN ---\n?([\s\S]*?)\n?--- OUTPUT END ---/.exec(t)?.[1] ?? t);
    const nextRaw = pick('next_offset', /^next_offset: (\d+)/m), moreRaw = pick('has_more', /^has_more: (true|false)/m);
    return { status, exitCode: exitRaw === null || exitRaw === 'null' ? null : Number(exitRaw), commandId, start, body, nextOffset: nextRaw === null ? null : Number(nextRaw), hasMore: moreRaw === true || moreRaw === 'true', isError: !!result?.isError && !commandId, text: t };
  }
  function workflowRunPrompt(w, step, prompt, rules, chatTask, run) {
    return [
      '【AllDe 工作流步骤】',
      `工作流：${w.name}（${w.id}）｜运行：${run.id}｜步骤：${step.name}（${step.id}）｜工作区：${w.folder}`,
      rules?.instructions ? '\n' + rules.instructions + '\n' : '',
      `任务卡：${chatTask.id}（修订 ${chatTask.revision}），用 set_todos 维护。`,
      `硬约束：自动执行禁止提问；遇需授权/歧义/缺条件立即停止，最终答复以「受阻：」开头说明原因；严禁启动常驻后台进程；预算 ${step.timeoutMinutes} 分钟。`,
      '\n本步任务：\n' + prompt,
      '\n最终答复将原样作为 {{steps.' + step.id + '.output}} 传给下游步骤，请用简体中文只输出下游所需结果。'
    ].filter(Boolean).join('\n');
  }
  /** 准备一次工作流运行并立即开始执行；返回 { run, done }。 */
  /** hark-approval-r3-20261129: 处理一个等待中的人工确认：approve / reject（可带意见）/ cancel（取消整次运行）。 */
  function decideApproval(runId, decision, comment = '') {
    const entry = approvals.get(String(runId || ''));
    if (decision === 'cancel') { const flow = activeFlows.get(String(runId || '')); if (!flow) return { ok: false, error: '这次运行已经结束。' }; flow.controller.abort(); log(`工作流运行 ${runId} 已由用户取消。`); return { ok: true, cancelled: true }; }
    if (!entry) return { ok: false, error: '这个确认已经处理过或运行已结束。' };
    entry.resolve({ approved: decision === 'approve', comment: str(comment).slice(0, 2000) });
    return { ok: true, approved: decision === 'approve' };
  }
  function approvalList() { return [...approvals.values()].map(a => ({ runId: a.runId, workflowId: a.workflowId, workflowName: a.workflowName, stepId: a.stepId, stepName: a.stepName, message: a.message, since: nowIso(a.since), deadline: nowIso(a.deadline), timeoutHours: a.timeoutHours })); }
  let statusApprove = null;
  function updateApprovalStatus() {
    try {
      if (!statusApprove) { statusApprove = vscode.window.createStatusBarItem('allde.workflows.approvals', vscode.StatusBarAlignment.Left, 41); statusApprove.name = 'AllDe 工作流待确认'; statusApprove.command = 'allde.workflows.approvals'; context.subscriptions.push(statusApprove); }
      const n = approvals.size;
      if (!n) { statusApprove.hide(); return; }
      statusApprove.text = `$(bell-dot) 工作流待确认 ${n}`; statusApprove.tooltip = '点这里批准、拒绝或取消等待中的工作流';
      statusApprove.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground'); statusApprove.show();
    } catch {}
  }
  async function pickApproval() {
    const list = approvalList(); if (!list.length) { void vscode.window.showInformationMessage('没有等待确认的工作流。'); return; }
    const item = list.length === 1 ? list[0] : (await vscode.window.showQuickPick(list.map(a => ({ label: a.workflowName, description: a.stepName, detail: a.message, a })), { title: '等待确认的工作流' }))?.a;
    if (!item) return;
    const choice = await vscode.window.showQuickPick([{ label: '$(check) 批准', d: 'approve' }, { label: '$(close) 拒绝', d: 'reject' }, { label: '$(comment) 拒绝并填写意见', d: 'reject-comment' }, { label: '$(debug-stop) 取消整次运行', d: 'cancel' }], { title: `「${item.workflowName}」· ${item.stepName}`, placeHolder: `${item.message}（截止 ${shanghai(Date.parse(item.deadline))}，超时自动拒绝）` });
    if (!choice) return;
    let comment = '';
    if (choice.d === 'reject-comment') { comment = await vscode.window.showInputBox({ title: '打回意见', prompt: '会写进运行记录' }) ?? null; if (comment === null) return; }
    const r = decideApproval(item.runId, choice.d === 'reject-comment' ? 'reject' : choice.d, comment || '');
    if (!r.ok) void vscode.window.showWarningMessage(r.error);
  }
  function startWorkflow(w, { inputs = {}, trigger = 'manual', resumeFrom = null, signal: outer = null } = {}) {
    const run = flows.createRun(w, { inputs, trigger, resumeFrom });
    if (!fs.existsSync(w.folder)) fail2('WORKFLOW_FOLDER_MISSING', `目标文件夹不存在：${w.folder}`);
    const controller = new AbortController();
    if (outer) { if (outer.aborted) controller.abort(); else outer.addEventListener('abort', () => controller.abort(), { once: true }); }
    activeFlows.set(run.id, { controller, workflowId: w.id });
    flows.saveRunState(run);
    flows.appendRun({ id: run.id, workflowId: w.id, workflowName: w.name, status: 'running', trigger, startedAt: run.startedAt, pid: process.pid, instanceId, resumedFrom: run.resumedFrom });
    const owner = 'native-chat:' + crypto.randomUUID();
    let session = null, model = null;
    const ensureSession = async () => {
      if (session) return session;
      runnerOwners.set(owner, { automation: { id: w.id, name: '工作流 ' + w.name }, runId: run.id });
      const rules = await service.prepareNative(owner, w.folder, 'code');
      const chatTask = bridge.dispatcher.ensureNativeChatTask(owner, model?.id || 'workflow', '工作流：' + w.name);
      run.chatTaskId = chatTask.id;
      return (session = { rules, chatTask });
    };
    const dispatch = (name, args, signal) => bridge.dispatcher.dispatch(name, args, { signal, commandOwnerId: owner, taskOwnerId: owner });
    const executors = {
      ai: async (step, prompt, ctx, { signal }) => {
        if (!model) model = await pickModel(w);
        const { rules, chatTask } = await ensureSession();
        const cts = new vscode.CancellationTokenSource(); const onAbort = () => cts.cancel(); signal.addEventListener('abort', onAbort, { once: true });
        const transcript = [];
        try {
          const result = await agentLoop({ model, owner, prompt: workflowRunPrompt(w, step, prompt, rules, chatTask, run), token: cts.token, signal, transcript, chatTask, usageLabel: '工作流 · ' + w.name + (step?.name ? ' · ' + step.name : '') });
          const text = result.text || '';
          if (/^\s*受阻[:：]/.test(text)) throw Object.assign(new Error(text.replace(/^\s*受阻[:：]\s*/, '')), { outcome: { output: text, meta: { turns: result.turns, toolCalls: result.calls, model: `${model.vendor}/${model.id}` } } });
          return { output: text, meta: { turns: result.turns, toolCalls: result.calls, model: `${model.vendor}/${model.id}`, transcript } };
        } finally { signal.removeEventListener('abort', onAbort); cts.dispose(); }
      },
      command: async (step, command, cwd, { signal }) => {
        await ensureSession();
        const deadline = Date.now() + step.timeoutMinutes * 60000;
        /* hark-r5-cancel-20261129: 取消工作流时正在跑的命令要停。run_command 不带 signal 且只等很短（kill_on_timeout=false：超时转后台继续跑），
           保证一定拿到 command_id；之后不论是取消、超时还是读取出错退出，只要命令还在跑就发 cancel_command，并立即停止轮询。 */
        if (signal.aborted) throw new Error('已取消，命令未启动');
        let r = parseCommand(await dispatch('run_command', { command, cwd, timeout_ms: Math.min(10000, Math.max(1000, deadline - Date.now())), kill_on_timeout: false }, undefined));
        if (r.isError) throw new Error(r.text || '命令无法启动');
        /* hark-cmd-output-20261129: run_command 的内联输出是压缩过的头尾摘要，get_command_output 不带 offset 时每次都从 0 读 32 KB。
           这里按 next_offset 逐段读完整输出（每段最多 128 KB，has_more 时接着读），超长时保留开头和结尾，结尾的报错不会丢。 */
        if (!r.commandId) return { output: r.body, exitCode: r.exitCode ?? (r.status === 'completed' ? 0 : 1), meta: { status: r.status } };
        const commandId = r.commandId, HEAD = 64 * 1024, TAIL = 256 * 1024;
        let stopSent = false;
        const stopCommand = async () => { if (stopSent) return; stopSent = true; try { await dispatch('cancel_command', { command_id: commandId }, undefined); } catch {} };
        let head = '', tail = '', omitted = 0, offset = 0, gotAny = false, lost = false;
        const add = text => {
          if (!text) return;
          if (head.length < HEAD) { const take = text.slice(0, HEAD - head.length); head += take; text = text.slice(take.length); }
          if (!text) return;
          tail += text; if (tail.length > TAIL) { omitted += tail.length - TAIL; tail = tail.slice(-TAIL); }
        };
        const readMore = async () => {
          for (let page = 0; page < 4096; page++) {
            let next;
            try { next = parseCommand(await dispatch('get_command_output', { command_id: commandId, offset, max_bytes: 131072 }, signal), 'running'); } catch (error) { if (signal.aborted) throw error; return; }
            if (!next.commandId && next.isError) return;
            if (next.start > offset) lost = true;
            add(next.body); gotAny = true;
            const advanced = Number.isFinite(next.nextOffset) ? next.nextOffset : next.start + Buffer.byteLength(next.body || '');
            r = { ...next, commandId };
            if (advanced <= offset && !next.body) { offset = Math.max(offset, advanced); return; }
            offset = Math.max(offset, advanced);
            if (!next.hasMore) return;
          }
        };
        try {
          if (!signal.aborted) await readMore();
          while (r.status === 'running') {
            if (signal.aborted || Date.now() > deadline) { await stopCommand(); throw new Error(signal.aborted ? '已取消或超时，命令已请求停止' : `超过步骤超时（${step.timeoutMinutes} 分钟），命令已请求停止`); }
            await sleep(2000, signal);
            if (signal.aborted) continue; // 取消后不再读输出：回到循环顶部发 cancel_command
            await readMore();
          }
          await readMore();
        } catch (error) { if (r.status === 'running') await stopCommand(); throw error; }
        const output = gotAny ? (lost ? '[… 较早的输出已被终端缓冲丢弃 …]\n' : '') + head + (omitted ? `\n\n[… 中间省略 ${omitted} 字符 …]\n\n` : '') + tail : r.body;
        return { output, exitCode: r.exitCode ?? (r.status === 'completed' ? 0 : 1), meta: { commandId, status: r.status } };
      },
      tool: async (step, name, args, { signal }) => {
        const bareName = String(name || '').split('__').pop().replace(/^mcp_[^_]+_/, '');
        if (name === 'bridge_ask_user' || bareName === 'bridge_ask_user') throw new Error('工作流中不能使用 bridge_ask_user；请改用「人工确认」步骤。');
        if (WORKFLOW_TOOL_NAMES.has(name) || WORKFLOW_TOOL_NAMES.has(bareName)) throw new Error('工作流步骤不能再调用工作流工具（避免递归）。');
        /* hark-tool-filter-20261129: 工具步骤和 AI 步骤走同一套过滤；自动化工具（如 automation_run_now）会让工作流自己触发自己，无限循环 */
        if (AUTOPILOT_TOOL_NAMES.has(name) || AUTOPILOT_TOOL_NAMES.has(bareName)) throw new Error('工作流步骤不能调用自动化工具（避免自己触发自己）。');
        if (!toolAllowed(name)) throw new Error(`工作流运行中不可用的工具：${name}`);
        { const why = toolCallBlocked(name, args); if (why) throw new Error('工作流步骤：' + why); }
        await ensureSession();
        const result = await dispatch(name, args, signal);
        return { output: resultText(result), result: result?.structuredContent, isError: !!result?.isError };
      },
      approval: (step, message, ctx, { signal }) => new Promise((resolve, reject) => {
        if (headless) { resolve({ approved: false, comment: '无人值守运行（AllDe 关闭时由计划任务启动）不能人工确认。' }); return; }
        /* hark-approval-r3-20261129: 正式的审批流程——一次通知（批准 / 拒绝 / 取消运行 / 查看）+ 状态栏「工作流待确认」入口 + 「工作流」页顶部的审批条；
           通知关掉后仍可从状态栏或页面处理（取代之前反复弹窗的做法）；超过步骤设置的等待时长（默认 24 小时）自动拒绝并写明原因。 */
        const hours = Number.isFinite(Number(step.approvalTimeoutHours)) && Number(step.approvalTimeoutHours) > 0 ? Number(step.approvalTimeoutHours) : 24;
        const deadline = Date.now() + hours * 3600e3;
        let timer = null;
        const done = value => { if (approvals.get(run.id)?.resolve !== done) return; approvals.delete(run.id); if (timer) clearTimeout(timer); signal.removeEventListener('abort', onAbort); updateApprovalStatus(); postAll(); resolve(value); };
        const onAbort = () => { if (approvals.get(run.id)?.resolve === done) approvals.delete(run.id); if (timer) clearTimeout(timer); updateApprovalStatus(); postAll(); reject(new Error('已取消')); };
        signal.addEventListener('abort', onAbort, { once: true });
        approvals.set(run.id, { runId: run.id, stepId: step.id, stepName: step.name, message, workflowName: w.name, workflowId: w.id, deadline, timeoutHours: hours, since: Date.now(), resolve: done });
        const fire = () => { if (approvals.get(run.id)?.resolve !== done) return; const left = deadline - Date.now(); if (left > 0) { timer = setTimeout(fire, Math.min(left, 2 ** 31 - 1)); timer.unref?.(); return; } log(`工作流「${w.name}」的确认步骤「${step.name}」等待超过 ${hours} 小时，已自动拒绝。`); done({ approved: false, timedOut: true, comment: `等待确认超时（${hours} 小时），已自动拒绝` }); };
        timer = setTimeout(fire, Math.min(deadline - Date.now(), 2 ** 31 - 1)); timer.unref?.();
        updateApprovalStatus(); postAll();
        void vscode.window.showInformationMessage(`工作流「${w.name}」等待确认：${message}（${hours} 小时内未处理将自动拒绝）`, '批准', '拒绝', '取消运行', '查看').then(choice => {
          if (choice === '批准') decideApproval(run.id, 'approve');
          else if (choice === '拒绝') decideApproval(run.id, 'reject');
          else if (choice === '取消运行') decideApproval(run.id, 'cancel');
          else if (choice === '查看') void open('workflows');
        }, () => {});
      })
    };
    const done = (async () => {
      try {
        await runWorkflow({ workflow: w, run, executors, signal: controller.signal, onUpdate: r => { try { flows.saveRunState(r); } catch (error) { log('工作流运行状态未能保存：' + error.message); } } });
      } catch (error) {
        Object.assign(run, { status: 'failed', reason: 'error', detail: str(error?.message || error), endedAt: nowIso() }); flows.saveRunState(run);
      } finally {
        activeFlows.delete(run.id); if (approvals.delete(run.id)) updateApprovalStatus(); runnerOwners.delete(owner);
        try { if (session) bridge.finishNativeChatTask(owner, session.chatTask.id, session.chatTask.revision, run.status === 'ok'); } catch {}
        try { service.disconnect?.(owner); service.nativeAssignments?.delete(owner); service.connections?.delete(owner); } catch {}
      }
      flows.appendRun({ id: run.id, workflowId: w.id, workflowName: w.name, status: run.status, reason: run.reason || null, detail: run.detail || null, endedAt: run.endedAt || nowIso(), chatTaskId: run.chatTaskId || null, currentStep: run.status === 'ok' ? null : run.cursor });
      log(`工作流运行 ${run.id}（${w.name}）结束：${run.status}${run.reason ? ' / ' + run.reason : ''}`);
      if (run.status === 'failed' && trigger !== 'automation' && !headless) void vscode.window.showWarningMessage(`工作流「${w.name}」失败：${str(run.detail).slice(0, 200)}`, '查看').then(c => { if (c) void open('workflows'); });
      postAll();
      return run;
    })();
    return { run, done };
  }
  /* hark-r5-resume-20261129: 续跑入口。createRun 早就支持 resumeFrom，但没有任何调用方传它——中断/失败后的「可从中断的步骤续跑」无处可点。
     现在：workflow_run 的 resume_run_id / from_step，命令「AllDe: 续跑工作流」（allde.workflows.resume），启动时发现中断的运行会提示。 */
  function resumeTarget(runId, stepId) {
    if (!runId) return null;
    const prev = flows.readRunState(String(runId)); if (!prev) fail2('WORKFLOW_RUN_UNKNOWN', `运行 ${runId} 不存在。`);
    if (activeFlows.has(prev.id) || ['running', 'waiting'].includes(prev.status)) fail2('WORKFLOW_RUN_ACTIVE', '这次运行还没结束，不能续跑。');
    if (prev.status === 'ok' && !stepId) fail2('WORKFLOW_RUN_FINISHED', '这次运行已成功完成；要重跑某一步请传 from_step。');
    return { runId: prev.id, stepId: stepId ? String(stepId) : null };
  }
  async function pickResume(onlyInterrupted = false) {
    const list = flows.runs({ limit: 300 }).filter(r => (r.status === 'failed' || r.status === 'cancelled') && (!onlyInterrupted || r.reason === 'interrupted')).slice(0, 40);
    if (!list.length) { void vscode.window.showInformationMessage('没有可以续跑的工作流运行（失败、取消或中断的）。'); return null; }
    const pick = await vscode.window.showQuickPick(list.map(r => ({ label: r.workflowName || r.workflowId, description: `${RUN_STATUS[r.status] || r.status}${r.reason ? ' · ' + r.reason : ''}`, detail: `${r.id}${r.startedAt ? ' · ' + shanghai(Date.parse(r.startedAt)) : ''}`, r })), { title: '续跑工作流：从中断或失败的步骤继续', placeHolder: '已成功的步骤结果沿用；已执行的副作用不会回滚' });
    if (!pick) return null;
    try {
      const w = flows.get(pick.r.workflowId);
      const { run } = startWorkflow(w, { trigger: 'manual', resumeFrom: resumeTarget(pick.r.id, null) });
      revealFlow(w.id, run.id, 'run'); return run.id;
    } catch (error) { void vscode.window.showErrorMessage('续跑失败：' + (error?.message || error)); return null; }
  }
  function fail2(code, message) { throw Object.assign(new Error(message), { code }); }
  async function handleWorkflowTool(name, args) {
    if (name === 'workflow_list') { const runs = flows.runs({ limit: 300 }); return { workflows: flows.list().map(w => ({ ...summarizeWorkflow(w), last_run: (() => { const r = runs.find(x => x.workflowId === w.id); return r ? { run_id: r.id, status: r.status, started_at: r.startedAt } : null; })() })) }; }
    if (name === 'workflow_get') return flows.get(String(args.id || ''));
    if (name === 'workflow_save') { const { expected_revision, ...rest } = args; const existing = args.id ? flows.get(String(args.id)) : null; /* hark-wfsave-20261129: AI 改已有工作流时工具参数里没有模型（也常省略说明/输入），沿用原值，不清空 */ const keep = existing ? { model: existing.model || null, ...(rest.description === undefined ? { description: existing.description } : {}), ...(rest.inputs === undefined ? { inputs: existing.inputs } : {}) } : {}; const saved = flows.save({ ...rest, ...keep, id: existing ? existing.id : undefined, expected_revision }); revealFlow(saved.id, null, 'saved'); return { saved: true, id: saved.id, name: saved.name, revision: saved.revision, steps: saved.steps.length, note: '已保存，用户可在「工作流」页以节点图查看；以后同类任务用 workflow_run 复用。' }; }
    if (name === 'workflow_delete') { const w = flows.get(String(args.id || '')); flows.remove(w.id); return { deleted: true, id: w.id, name: w.name }; }
    if (name === 'workflow_run') { const w = flows.get(String(args.id || '')); const resumeFrom = resumeTarget(args.resume_run_id, args.from_step); const { run } = startWorkflow(w, { inputs: args.inputs && typeof args.inputs === 'object' ? args.inputs : {}, trigger: 'tool', resumeFrom }); revealFlow(w.id, run.id, 'run'); return { queued: true, run_id: run.id, workflow: w.name, note: '已在本窗口开始执行，并已在「工作流」页以节点图实时显示进度；用 workflow_status 查看结果，人工确认步骤需要用户在页面上处理。' }; }
    if (name === 'workflow_status') {
      if (args.run_id) { const r = flows.readRunState(String(args.run_id)); if (!r) fail2('WORKFLOW_RUN_UNKNOWN', `运行 ${args.run_id} 不存在。`); return summarizeRun(r); }
      return { runs: flows.runs({ limit: 10 }).map(r => ({ run_id: r.id, workflow: r.workflowName, status: r.status, reason: r.reason || null, started_at: r.startedAt, ended_at: r.endedAt || null })) };
    }
    fail2('TOOL_UNKNOWN', '未知工具：' + name);
  }

  /* hark-queued-20261129: 已排队但还没开始的定时运行。关窗时把游标退回到它之前，下次启动按错过策略重新计划，不再无声丢失 */
  const pendingScheduled = new Map();
  /* hark-wf-inputs-20261129: 「运行一个工作流」的自动化没有地方填工作流输入，有必填输入的工作流每次都失败。
     复用提示词框：每行一个「名称=值」（或一个 JSON 对象），运行时作为工作流输入传入；保存时检查必填项。 */
  /* hark-r5-wf-inputs-20261129: 工作流输入改存在自动化的 workflowInputs 字段（与提示词分开）；见 autopilot-store automationWorkflowInputs */
  function missingWorkflowInputs(wf, values) { return (wf?.inputs || []).filter(i => i.required && !String(values[i.name] !== undefined && values[i.name] !== '' ? values[i.name] : (i.default ?? '')).trim()); }
  function enqueue(fn) { const next = queue.then(fn, fn).catch(error => log('运行队列错误：' + (error?.message || error))); queue = next; return next; }

  // ---------------- scheduling ----------------
  async function ensureTask(force = false) {
    if (process.platform !== 'win32') return null;
    try { lastEnsure = await scheduler.ensure({ force }); lastEnsureError = lastEnsure?.registered === false && lastEnsure.reason !== 'not_windows' ? (lastEnsure.detail || lastEnsure.reason) : null; }
    catch (error) { lastEnsureError = error.message; log('计划任务登记失败：' + error.message); }
    return lastEnsure;
  }
  function heartbeatInstance() {
    try { fs.mkdirSync(instancesDir, { recursive: true }); fs.writeFileSync(path.join(instancesDir, instanceId + '.json'), JSON.stringify({ instanceId, pid: process.pid, startedAt: nowIso(startedAt), heartbeatAt: nowIso(), headless })); } catch {}
  }
  function otherUserInstances() {
    const out = [];
    try { for (const f of fs.readdirSync(instancesDir)) { const v = JSON.parse(fs.readFileSync(path.join(instancesDir, f), 'utf8')); if (v.instanceId === instanceId) continue; if (Date.now() - Date.parse(v.heartbeatAt) > INSTANCE_FRESH_MS || !pidAlive(v.pid)) { fs.rmSync(path.join(instancesDir, f), { force: true }); continue; } const sibling = v.headless && Math.abs(Date.parse(v.startedAt) - startedAt) < HEADLESS_SIBLING_WINDOW_MS; if (!sibling) out.push(v); } } catch {}
    return out;
  }
  /** Plan due slots: record skipped ones, advance cursors, queue the one run per automation. Only the lock holder does this. */
  async function processDue() {
    const plans = store.plan(Date.now());
    const jobs = [];
    for (const p of plans) {
      for (const t of p.skip.slice(-20)) if (store.claim(runKey(p.automation.id, t), instanceId)) store.appendRun({ id: newId('run'), automationId: p.automation.id, name: p.automation.name, key: runKey(p.automation.id, t), plannedAt: nowIso(t), status: 'skipped', reason: p.automation.missedPolicy === 'skip_missed' ? 'missed' : 'missed_older', detail: p.automation.missedPolicy === 'skip_missed' ? '错过计划时间，按策略跳过。' : '错过多次，按策略只补跑最近一次。', endedAt: nowIso() });
      if (p.skip.length > 20) log(`自动化「${p.automation.name}」另有 ${p.skip.length - 20} 次更早的错过运行未逐条记录。`);
      /* hark-r5-queue-first-20261129: 先把要跑的这次写进持久队列，成功后才推进游标。原来先推游标再写队列，两步之间崩溃这次运行就丢了；
         写队列失败时游标不动、这次不入队，下一轮重新计划（claim 幂等键保证同一时段不会执行两次）。 */
      let pk = null;
      if (p.run !== null) { pk = runKey(p.automation.id, p.run); try { store.queuePut({ key: pk, automationId: p.automation.id, plannedMs: p.run, instanceId, pid: process.pid }); } catch (error) { log(`自动化「${p.automation.name}」排队记录写入失败，下一轮重试：` + error.message); continue; } }
      try { store.patchState(p.automation.id, { cursor: nowIso(p.cursor) }); } catch (error) { log(`自动化「${p.automation.name}」游标推进失败（已排队的这次照常运行，重复计划由 claim 去重）：` + error.message); }
      if (pk) jobs.push(enqueueScheduled(pk, p.automation.id, p.run));
    }
    await Promise.all(jobs);
    return jobs.length;
  }
  /* hark-durable-queue-r3-20261129: 排队的定时运行先落盘（queued），开始执行时标记 started，结束后删除；
     崩溃/强关后启动时把仍是 queued、且所属实例已不在的条目重新排队（claim 幂等键保证不会执行两次）；
     已 started 的不重放（副作用未知），只记录并移除——运行记录由 recoverInterrupted 标成 interrupted。 */
  function enqueueScheduled(pk, automationId, plannedMs) {
    pendingScheduled.set(pk, { id: automationId, plannedMs });
    return enqueue(async () => {
      if (disposed) return null;
      pendingScheduled.delete(pk);
      const a = store.list().find(x => x.id === automationId);
      if (!a) { try { store.queueRemove(pk); } catch {} return null; }
      try { store.queueMark(pk, { state: 'started', startedAt: nowIso(), instanceId, pid: process.pid }); } catch {}
      try { return await executeRun(a, plannedMs, { trigger: 'scheduled' }); }
      finally { try { store.queueRemove(pk); } catch {} }
    });
  }
  function instanceStillAlive(instId, pid, stampIso) {
    if (!pid || pid === process.pid || !pidAlive(pid)) return false;
    if (!instId) return true;
    try {
      const rec = JSON.parse(fs.readFileSync(path.join(instancesDir, instId + '.json'), 'utf8'));
      return rec.pid === pid && Date.now() - Date.parse(rec.heartbeatAt) <= INSTANCE_FRESH_MS;
    } catch {
      const ts = stampIso ? Date.parse(stampIso) : NaN;
      return Number.isFinite(ts) ? Date.now() - ts <= INSTANCE_FRESH_MS : false;
    }
  }
  function recoverQueued() {
    let items = []; try { items = store.queueList(); } catch (error) { log('读取排队记录失败：' + error.message); return 0; }
    let n = 0;
    for (const q of items) {
      if (pendingScheduled.has(q.key)) continue;
      if (q.instanceId === instanceId) continue; // ours: still waiting in this window's queue or running right now
      if (instanceStillAlive(q.instanceId, q.pid, q.recoveredAt || q.queuedAt)) continue; // another live window still owns it (verified via instance heartbeat against PID reuse)
      if (q.state === 'started') { log(`上次关闭/崩溃时正在执行的定时运行 ${q.key} 不会自动重放（副作用未知）。`); try { store.queueRemove(q.key); } catch {} continue; }
      const a = store.list().find(x => x.id === q.automationId);
      if (!a || !Number.isFinite(q.plannedMs)) { try { store.queueRemove(q.key); } catch {} continue; }
      log(`恢复上次未开始的定时运行：${a.name}（计划 ${shanghai(q.plannedMs)}）。`);
      try { store.queueMark(q.key, { instanceId, pid: process.pid, recoveredAt: nowIso() }); } catch {}
      void enqueueScheduled(q.key, q.automationId, q.plannedMs); n++;
    }
    return n;
  }
  let processing = null;
  async function tick() {
    if (disposed) return;
    heartbeatInstance();
    try {
      holder = store.acquireLock(instanceId, { headless, version: vscode.version }); // also refreshes the heartbeat during long runs
      if (!holder || processing) return;
      recoverQueued();
      processing = processDue().catch(error => log('调度出错：' + (error?.message || error))).finally(() => { processing = null; });
      await ensureTask();
    } catch (error) { log('调度出错：' + (error?.message || error)); }
  }
  let updateResumedFlowIds = new Set();
  let latestBlueprintView = null;
  async function startup() {
    const info = installInfo();
    if (info && process.platform === 'win32') { try { scheduler.writePointer(info); } catch (error) { log('pointer.json 写入失败：' + error.message); } }
    heartbeatInstance();
    try {
      const n = flows.recoverInterrupted(r => activeFlows.has(r.id) || instanceStillAlive(r.instanceId, r.pid, r.startedAt));
      const remainingManual = Math.max(0, n - updateResumedFlowIds.size);
      if (remainingManual > 0 && !headless) void vscode.window.showInformationMessage(`有 ${remainingManual} 个工作流运行因 AllDe 关闭而中断，可以从中断的步骤续跑。`, '续跑…').then(a => { if (a) void pickResume(true); });
    } catch (error) { log('工作流中断恢复失败：' + error.message); }
    holder = store.acquireLock(instanceId, { headless, version: vscode.version });
    if (holder) {
      store.recoverInterrupted(r => activeRuns.has(r.id) || (instanceStillAlive(r.instanceId, r.pid, r.startedAt) && Date.now() - Date.parse(r.startedAt) < ((r.timeoutMinutes || 20) + 10) * 60000));
      store.pruneClaims();
      recoverQueued();
    }
    if (headless) return runHeadless();
    await ensureTask(true); await tick();
  }
  async function waitForModels(ms) { const end = Date.now() + ms; while (Date.now() < end) { try { const m = await vscode.lm.selectChatModels({ vendor: 'allde' }); if (m.length) return true; } catch {} await new Promise(r => setTimeout(r, 2000)); } return false; }
  async function runHeadless() {
    log('以自动化模式启动（ALLDE_AUTOMATION_RUN=1）：执行到期运行后自动退出。');
    const plansPreview = store.plan(Date.now()).filter(p => p.run !== null);
    const budgetMs = plansPreview.reduce((s, p) => s + p.automation.timeoutMinutes * 60000, 0) + 10 * 60000; // unlimit-2: no 3-hour ceiling
    const watchdog = setTimeout(() => { log('自动化模式总时长超限，强制结束。'); for (const r of activeRuns.values()) { r.controller.abort(); r.cts.cancel(); } void quitIfAlone(true); }, budgetMs);
    void vscode.window.setStatusBarMessage(`$(allde-automations) AllDe 正在执行 ${plansPreview.length} 个到期自动化，完成后自动退出`, budgetMs);
    try {
      await waitForModels(60000);
      for (let i = 0; i < 20 && !holder; i++) { await new Promise(r => setTimeout(r, 3000)); holder = store.acquireLock(instanceId, { headless, version: vscode.version }); }
      if (holder) await (processing = processDue()); else log('另一个 AllDe 实例持有调度锁，本实例不执行。');
      await queue;
      await ensureTask();
    } catch (error) { log('自动化模式出错：' + (error?.message || error)); }
    finally { clearTimeout(watchdog); }
    await quitIfAlone(false);
  }
  async function quitIfAlone(force) {
    const others = otherUserInstances();
    if (others.length && !force) { log(`有 ${others.length} 个用户打开的窗口，自动化完成后不退出。`); void vscode.window.showInformationMessage('AllDe 自动化已完成；检测到你打开了其他窗口，所以没有自动退出。'); return; }
    store.releaseLock(instanceId); holder = false;
    log('自动化模式完成，退出 AllDe。');
    setTimeout(() => { void vscode.commands.executeCommand('workbench.action.quit'); }, 1500);
  }

  // ---------------- 蓝图 · 过程回放 ----------------
  // 只读、自动生成：对话 = 共享对话记录（allde.workspaceHub.readChat，和网页端 / 悬浮球同一份）里每一轮的工具调用；
  // 协作 AI = canvasConsole 记下的真实 Bridge 工具调用。没有记录就不显示，不编造。
  let rgFocus = null; // { kind: 'chat' | 'ai', key, at }
  const rgChatCache = new Map();
  const RG_KEY_RE = /^[a-f0-9]{64}$/;
  const rgClip = (s, n) => { const t = str(s); return t.length > n ? t.slice(0, n) + `…（共 ${t.length} 字）` : t; };
  const rgText = v => typeof v === 'string' ? v : v && typeof v === 'object' ? (typeof v.value === 'string' ? v.value : typeof v.text === 'string' ? v.text : '') : '';
  const rgExec = (cmd, ...args) => Promise.resolve(vscode.commands.executeCommand(cmd, ...args));
  function rgToolKind(tool, title) {
    const t = str(tool).toLowerCase().split('__').pop(), s = t + ' ' + str(title).toLowerCase();
    if (/subagent|runsubagent|^task$|delegate|agent_/.test(t)) return 'agent';
    if (/apply_patch|write_file|edit|create_file|delete_file|move_file|replace|insert|notebook/.test(t)) return 'edit';
    if (/run_command|terminal|runinterminal|shell|exec|get_command_output|send_command_input|cancel_command|task_run|runtask/.test(t)) return 'command';
    if (/web_?search|search_?web|websearch|fetch_?web|webpage|fetch_?url|browser|tavily|exa_|serp|bing|google|brave|duckduck/.test(t)) return 'web'; // rungraph v3：网页搜索 / 打开网页先于代码搜索
    if (/search|grep|find|codebase|list_dir|list_directory|glob|usages/.test(t)) return 'search';
    if (/read|fetch_?file|get_file|open_file|view/.test(t)) return 'read';
    if (/web|fetch|browser|http/.test(t)) return 'web';
    if (/todo|plan|set_todos|update_plan|report_progress|memory|handoff|checkpoint/.test(t)) return 'plan';
    if (/chat_|message|wait|team|ask_user/.test(t)) return 'talk';
    if (/mcp|__/.test(str(tool)) || /mcp/.test(s)) return 'mcp';
    return 'tool';
  }
  function rgAttach(r) { const out = []; for (const v of Array.isArray(r?.variableData?.variables) ? r.variableData.variables : []) { if (!v || typeof v !== 'object') continue; const val = v.value; const fp = val?.fsPath || val?.path || val?.uri?.fsPath || val?.uri?.path || ''; out.push({ name: str(v.name || v.fullName || (fp ? path.basename(fp) : '附件')), path: str(fp), kind: str(v.kind || (v.isImage ? 'image' : '')) }); if (out.length >= 30) break; } return out; }
  function rgEditText(edits) { const lines = []; for (const group of Array.isArray(edits) ? edits : []) for (const e of Array.isArray(group) ? group : [group]) { const t = typeof e?.text === 'string' ? e.text : ''; if (!t) continue; const ln = e.range?.startLineNumber ?? (typeof e.range?.start?.line === 'number' ? e.range.start.line + 1 : null); lines.push('@@ -' + (ln || 1) + ' +' + (ln || 1) + ' @@'); for (const l of t.replace(/\r/g, '').split('\n')) lines.push('+' + l); if (lines.length > 3000) break; } return lines.join('\n'); }
  function rgChatTurns(record) {
    const data = record?.data && typeof record.data === 'object' ? record.data : {};
    const requests = Array.isArray(data.requests) ? data.requests : [];
    const turns = [];
    for (const r of requests) {
      if (!r || typeof r !== 'object') continue;
      const steps = [];
      let md = ''; const refs = [];
      const push = (s) => { s.id = `${turns.length}.${steps.length}`; steps.push(s); };
      const flush = () => { const t = md.trim(); if (t) push({ type: 'reply', label: '回复', detail: rgClip(t.replace(/\s+/g, ' '), 140), output: rgClip(t, 200000), status: 'ok', refs: refs.splice(0) }); md = ''; }; // rungraph v3.3：回复 / 思考完整保留
      for (const p of Array.isArray(r.response) ? r.response : []) {
        if (!p || typeof p !== 'object') continue;
        const kind = p.kind;
        if (!kind || kind === 'markdownContent' || kind === 'markdownVuln') { md += kind ? rgText(p.content) : rgText(p); continue; }
        if (kind === 'progressMessage' || kind === 'progressTask' || kind === 'progressTaskSerialized') { const t = rgText(p.content).trim(); if (!t) continue; flush(); const last = steps.at(-1); if (last && last.type === 'progress') { if (!last.lines.includes(t)) last.lines.push(t); last.output = last.lines.join('\n'); last.detail = t; continue; } push({ type: 'progress', label: '进度', detail: t, output: t, lines: [t], status: 'ok' }); continue; }
        if (kind === 'reference' || kind === 'references' || kind === 'contentReference' || kind === 'codeCitation') { for (const x of [].concat(p.references || p.reference || p.value || p)) { const ref = x?.reference || x; const u = typeof ref === 'string' ? ref : ref?.uri?.fsPath || ref?.uri?.path || ref?.fsPath || ref?.path || ref?.external || ''; if (u && refs.length < 40) refs.push({ name: str(x?.title || x?.name || ''), path: str(u) }); } if (p.url) refs.push({ name: str(p.license || ''), path: str(p.url) }); continue; }
        if (kind === 'codeblockUri' || kind === 'undoStop' || kind === 'command' || kind === 'prepareToolInvocation') continue;
        if (kind === 'inlineReference') { const ref = p.inlineReference; md += '`' + str(p.name || ref?.name || ref?.path?.split?.('/').pop() || ref?.uri?.path?.split?.('/').pop() || '引用') + '`'; continue; }
        if (kind === 'thinking') {
          const t = rgText(p.value) || (Array.isArray(p.value) ? p.value.map(rgText).join('') : '');
          if (!t.trim()) continue;
          flush();
          const last = steps.at(-1);
          if (last && last.type === 'think') { last.output = rgClip(last.output + '\n' + t, 200000); last.detail = rgClip(last.output.replace(/\s+/g, ' '), 140); }
          else push({ type: 'think', label: '思考', detail: rgClip(t.replace(/\s+/g, ' '), 140), output: rgClip(t, 200000), status: 'ok' });
          if (Number.isFinite(p.reasoningDurationMs)) {
            const thought = steps.at(-1);
            thought.durationMs = (thought.durationMs ?? 0) + Math.max(0, p.reasoningDurationMs);
          }
          continue;
        }
        if (kind === 'toolInvocationSerialized' || kind === 'toolInvocation') {
          flush();
          const sd = p.toolSpecificData && typeof p.toolSpecificData === 'object' ? p.toolSpecificData : {};
          let input = '', out = '';
          if (sd.kind === 'terminal') { input = rgText(sd.commandLine?.toolEdited) || rgText(sd.commandLine?.original) || rgText(sd.commandLine); out = rgText(sd.terminalCommandOutput?.text) || rgText(sd.output); }
          else { input = typeof sd.input === 'string' ? sd.input : sd.input !== undefined ? JSON.stringify(sd.input, null, 2) : ''; out = typeof sd.output === 'string' ? sd.output : sd.output !== undefined ? JSON.stringify(sd.output, null, 2) : ''; }
          const done = p.isComplete === true, failed = p.isConfirmed?.type === 0 || p.resultDetails?.isError === true;
          const title = rgText(done ? p.pastTenseMessage || p.invocationMessage : p.invocationMessage) || str(p.toolId || '工具');
          const tool = str(p.toolId || '');
          const paths = [];
          for (const u of [...(Array.isArray(p.resultDetails?.input?.uris) ? p.resultDetails.input.uris : []), ...(Array.isArray(p.resultDetails) ? p.resultDetails : [])]) { const fp = u?.fsPath || u?.path || (typeof u === 'string' ? u : ''); if (fp && paths.length < 20) paths.push(str(fp).replace(/^\/([a-zA-Z]:)/, '$1')); }
          push({ type: sd.kind === 'terminal' ? 'command' : rgToolKind(tool, title), tool, label: rgClip(title.replace(/\s+/g, ' '), 120), status: failed ? 'error' : done ? 'ok' : 'running', input: rgClip(input, 40000), output: rgClip(out, 60000), paths, lane: typeof p.subAgentInvocationId === 'string' && p.subAgentInvocationId ? p.subAgentInvocationId : '' });
          continue;
        }
        if (kind === 'textEditGroup' || kind === 'notebookEditGroup') {
          flush();
          const fp = typeof p.uri?.fsPath === 'string' ? p.uri.fsPath : typeof p.uri?.path === 'string' ? decodeURIComponent(p.uri.path).replace(/^\/([a-zA-Z]:)/, '$1') : '';
          if (!fp) continue;
          const last = steps.at(-1);
          if (last && last.type === 'edit' && last.tool === '' && !last.paths.includes(fp)) { last.paths.push(fp); last.label = `改了 ${last.paths.length} 个文件`; continue; }
          if (last && last.type === 'edit' && last.paths?.includes(fp)) continue;
          push({ type: 'edit', tool: '', label: '改文件 ' + path.basename(fp), status: 'ok', paths: [fp], output: rgEditText(p.edits) });
          continue;
        }
        if (kind === 'confirmation' || kind === 'elicitation') { flush(); push({ type: 'approval', label: rgClip(rgText(p.title) || '等你确认', 80), detail: rgClip(rgText(p.message), 300), status: p.isUsed ? 'ok' : 'waiting' }); continue; }
        if (kind === 'warning') { flush(); const t = rgText(p.content); if (t.trim()) push({ type: 'warn', label: '警告', detail: rgClip(t, 300), status: 'error' }); continue; }
      }
      flush();
      const ms = r.modelState && typeof r.modelState === 'object' ? r.modelState.value : undefined;
      const err = r.result?.errorDetails?.message;
      const state = ms === 0 ? 'running' : ms === 2 ? 'cancelled' : ms === 3 || err ? 'error' : ms === 4 ? 'waiting' : 'ok';
      const u = r.result?.metadata?.alldeTurnUsage;
      const hasTok = !!(u && typeof u === 'object' && !u.duty && u.reportedSteps > 0 && u.total > 0);
      const usageEntries = u && typeof u === 'object' ? (hasTok ? ['input', 'output', 'cacheRead', 'reasoning', 'total', 'llmMs', 'toolMs', 'steps'] : ['llmMs', 'toolMs', 'steps']).filter(k => typeof u[k] === 'number' && Number.isFinite(u[k]) && u[k] > 0).map(k => [k, u[k]]) : [];
      const usage = usageEntries.length ? Object.fromEntries(usageEntries) : null;
      if (err) steps.push({ id: `${turns.length}.${steps.length}`, type: 'warn', label: '出错', detail: rgClip(err, 400), status: 'error' });
      turns.push({ id: str(r.requestId || turns.length), user: rgClip(rgText(r.message), 40000), attachments: rgAttach(r), time: typeof r.timestamp === 'number' ? r.timestamp : null, durationMs: typeof r.elapsedMs === 'number' && (r.elapsedMs > 0 || !(typeof r.timeSpentWaiting === 'number' && r.timeSpentWaiting >= 31536e6)) ? r.elapsedMs : typeof r.result?.metadata?.alldeTurnUsage?.durationMs === 'number' ? r.result.metadata.alldeTurnUsage.durationMs : typeof r.result?.metadata?.durationMs === 'number' ? r.result.metadata.durationMs : typeof r.result?.timings?.totalElapsed === 'number' ? r.result.timings.totalElapsed : null, model: typeof r.modelId === 'string' ? r.modelId : '', state, usage, steps });
    }
    const last = turns.at(-1);
    if (record?.active === true && last && last.state === 'cancelled') last.state = 'running';
    return turns;
  }
  async function rgChatGraph(key) {
    if (!RG_KEY_RE.test(str(key))) fail2('RUNGRAPH_BAD_KEY', '不是有效的对话。');
    const rec = await rgExec('allde.workspaceHub.readChat', key);
    if (!rec || rec.deleted) fail2('RUNGRAPH_CHAT_GONE', '这个对话已经不存在。');
    const sig = str(rec.revision) + ':' + str(rec.lastMessageAt) + ':' + (rec.active ? 1 : 0);
    const hit = rgChatCache.get(key);
    if (hit && hit.sig === sig) return hit.value;
    const turns = rgChatTurns(rec);
    const value = { kind: 'chat', key, title: str(rec.title || '新对话'), workspace: str(rec.workspace?.name || ''), active: rec.active === true || turns.at(-1)?.state === 'running', sig, turns };
    rgChatCache.set(key, { sig, value });
    while (rgChatCache.size > 8) rgChatCache.delete(rgChatCache.keys().next().value);
    return value;
  }
  function rgCanvas() { try { return globalThis.__ocCanvasConsole || null; } catch { return null; } }
  // 协作页的 API 成员：工具调用不走 Bridge 分发器，过程记在团队聊天消息的 trace 里（automation-workbench 提供读取）
  function rgMemberGraph(k, m) {
    const turns = [];
    for (const msg of Array.isArray(m.messages) ? m.messages : []) {
      const steps = [];
      const push = (x) => { x.id = `${turns.length}.${steps.length}`; steps.push(x); };
      for (const it of Array.isArray(msg.trace) ? msg.trace : []) {
        if (!it || typeof it !== 'object') continue;
        if (it.k === 'think') { const t = str(it.text); if (t.trim()) push({ type: 'think', label: '思考', detail: rgClip(t.replace(/\s+/g, ' '), 140), output: rgClip(t, 200000), status: it.live ? 'running' : 'ok', at: Number(it.start) || null, durationMs: Number.isFinite(it.ms) ? it.ms : null }); continue; }
        if (it.k === 'tool') push({ type: rgToolKind(it.name, ''), tool: str(it.name), label: str(it.name), status: it.error ? 'error' : it.running && !it.ms ? 'running' : 'ok', input: rgClip(it.input, 40000), output: rgClip(it.output, 60000), at: Number(it.start) || null, durationMs: Number.isFinite(it.ms) ? it.ms : null, paths: [] });
      }
      const text = str(msg.text).trim();
      if (text) push({ type: 'reply', label: '回复', detail: rgClip(text.replace(/\s+/g, ' '), 140), output: rgClip(text, 200000), status: 'ok' });
      turns.push({ id: str(msg.id || turns.length), user: rgClip(str(msg.prompt || ''), 40000), title: (msg.channel && msg.channel !== 'group' ? '私聊' : '群聊') + '回复', time: Number(msg.time) || null, durationMs: Number(msg.replyMs) || null, state: steps.some(x => x.status === 'error') ? 'error' : 'ok', steps });
    }
    if (m.live && (m.live.text || (Array.isArray(m.live.trace) && m.live.trace.length))) {
      const r = rgMemberGraph(k, { messages: [{ id: 'live', time: m.live.at, text: m.live.text, trace: m.live.trace, prompt: m.live.prompt || '', channel: m.live.channel }] }).turns[0];
      if (r) { r.state = 'running'; r.title = '正在回复'; r.steps.forEach(x => { if (x.type === 'reply') x.status = 'running'; }); turns.push(r); }
    }
    return { kind: 'ai', key: k, title: str(m.title || k), client: str(m.client || ''), active: !!m.live, sig: 'm:' + turns.length + ':' + str(turns.at(-1)?.id) + ':' + (m.live ? str(m.live.text).length + ':' + (m.live.trace || []).length : ''), turns: turns.slice(-60) };
  }
  function rgAiGraph(key) {
    const cc = rgCanvas(); if (!cc) fail2('RUNGRAPH_NO_CANVAS', '协作记录还没有加载。');
    const k = str(key), idn = cc.ids?.get?.(k);
    if (k.startsWith('member:') && typeof globalThis.__ocRunGraphMember === 'function') { let m = null; try { m = globalThis.__ocRunGraphMember(k); } catch {} if (m) return rgMemberGraph(k, m); }
    const kids = new Map(); // 子代理 key → 名字
    for (const i of cc.ids?.values?.() || []) { try { if (i.key !== k && cc.parentKeyOf?.(i) === k) kids.set(i.key, i.name); } catch {} }
    const entries = (cc.log || []).filter(e => e && (e.ai === k || kids.has(e.ai)));
    if (!idn && !entries.length) fail2('RUNGRAPH_AI_GONE', '没有这个 AI 的工具调用记录。');
    const turns = [];
    let cur = null;
    for (const e of entries) {
      const group = e.task ? 'task:' + e.task : null;
      const gap = cur && e.at - cur.endAt > 10 * 60e3;
      if (!cur || (group && cur.group !== group && !kids.has(e.ai)) || (!group && cur.group && !kids.has(e.ai)) || gap) {
        cur = { id: 'g' + e.id, group, title: e.taskTitle || '', time: e.at, endAt: e.at, state: 'ok', steps: [] };
        turns.push(cur);
      }
      if (e.taskTitle) cur.title = e.taskTitle;
      if (e.kind === 'wait' && (e.got === 0 || e.status === 'running')) {
        const last = cur.steps.at(-1);
        if (last && last.type === 'wait' && last.lane === (kids.has(e.ai) ? e.ai : '')) { last.count = (last.count || 1) + 1; last.label = `等消息 ×${last.count}`; last.durationMs = (e.at + (e.durationMs || 0)) - last.at; last.status = e.status === 'running' ? 'running' : 'ok'; cur.endAt = Math.max(cur.endAt, e.at + (e.durationMs || 0)); continue; }
      }
      const status = e.status === 'error' ? 'error' : e.status === 'running' ? 'running' : e.status === 'unknown' ? 'cancelled' : 'ok';
      const io = cc.io?.get?.(e.id) || null; // rungraph v3：最近调用的输入 / 输出（只在内存）
      cur.steps.push({ input: io ? str(io.input) : '', output: io ? str(io.output) : '', id: String(e.id), type: e.kind === 'wait' ? 'wait' : rgToolKind(e.tool, e.detail), tool: str(e.tool), label: rgClip(str(e.detail || e.tool).replace(/\s+/g, ' '), 120), status, at: e.at, durationMs: typeof e.durationMs === 'number' ? e.durationMs : status === 'running' ? Date.now() - e.at : null, error: e.error ? rgClip(e.error, 400) : '', paths: Array.isArray(e.paths) ? e.paths.slice(0, 20) : [], lane: kids.has(e.ai) ? e.ai : '', laneName: kids.get(e.ai) || '', project: e.project || null });
      cur.endAt = Math.max(cur.endAt, e.at + (e.durationMs || 0));
    }
    for (const t of turns) {
      t.durationMs = Math.max(0, t.endAt - t.time);
      t.state = t.steps.some(s => s.status === 'running') ? 'running' : t.steps.some(s => s.status === 'error') ? 'error' : 'ok';
      if (!t.title) t.title = new Date(t.time).toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' 起';
      delete t.endAt;
    }
    const running = entries.some(e => e.status === 'running');
    return { kind: 'ai', key: k, title: str(idn?.name || k), client: str(idn?.client || ''), active: running, sig: (cc.revision ?? 0) + ':' + entries.length + ':' + (entries.at(-1)?.status || ''), turns: turns.slice(-60) };
  }
  async function rgSources() {
    let snap = null;
    try { snap = await rgExec('allde.workspaceHub.snapshot'); } catch {}
    const own = snap?.workspaceId;
    const chats = (Array.isArray(snap?.chats) ? snap.chats : []).filter(c => c && !c.deleted && RG_KEY_RE.test(str(c.key)))
      .map(c => ({ key: c.key, title: rgClip(str(c.title || '新对话'), 120), running: c.status === 'running', at: Number(c.lastMessageAt || c.updatedAt) || 0, own: !!own && c.workspace?.id === own, workspace: str(c.workspace?.name || '') }))
      .sort((a, b) => (b.running - a.running) || (b.own - a.own) || b.at - a.at).slice(0, 300);
    let ais = [];
    const cc = rgCanvas();
    if (cc) {
      const now = Date.now(), busy = new Set([...(cc.inflight?.values?.() || [])].map(e => e.ai));
      const logAiKeys = new Set((cc.log || []).map(e => e.ai).filter(Boolean));
      for (const i of cc.ids?.values?.() || []) {
        if (!i || i.key === 'local' || !i.calls) continue;
        if (!i.explicit && !i.subagent && !String(i.key).startsWith('local:')) continue; // hark-duty-20261127: 只连了 MCP 的不列
        if (!busy.has(i.key) && !logAiKeys.has(i.key)) continue;
        let parent = null; try { parent = cc.parentKeyOf?.(i) || null; } catch {}
        if (parent) continue; // 子代理画在父 AI 的图里
        ais.push({ key: i.key, title: str(i.name || i.key), client: str(i.client || ''), running: busy.has(i.key), at: i.lastAt || 0, calls: i.calls || 0, recent: now - (i.lastAt || 0) < 15 * 60e3 });
      }
      ais.sort((a, b) => (b.running - a.running) || b.at - a.at); ais = ais.slice(0, 200);
    }
    try { for (const m of (typeof globalThis.__ocRunGraphMembers === 'function' ? globalThis.__ocRunGraphMembers() : []) || []) if (m && m.key && !ais.some(x => x.key === m.key)) ais.push({ key: str(m.key), title: str(m.title || m.key), client: str(m.client || ''), running: !!m.running, at: Number(m.at) || 0, calls: Number(m.count) || 0, member: true }); } catch {}
    ais.sort((a, b) => (b.running - a.running) || b.at - a.at);
    let current = null;
    try { current = await rgCurrentChatKey(); } catch {}
    return { chats, ais, current };
  }
  async function rgCurrentChatKey() {
    const st = await rgExec('allde.chat.webChatControl', { action: 'state' });
    const res = str(st?.branch?.sessionResource);
    if (!res) return null;
    const k = await rgExec('allde.workspaceHub.chatKey', res);
    return typeof k === 'string' && RG_KEY_RE.test(k) ? k : null;
  }
  async function rgOpen(target, replay = false) {
    let t = target && typeof target === 'object' ? target : null;
    // A Chat title action can carry an incidental session. Only replay resolves it.
    if (replay && t?.sessionResource && !t.key) { try { const k = await rgExec('allde.workspaceHub.chatKey', str(t.sessionResource)); if (typeof k === 'string' && RG_KEY_RE.test(k)) t = { kind: 'chat', key: k }; } catch {} }
    if (replay && !t?.key) { const k = await rgCurrentChatKey().catch(() => null); t = k ? { kind: 'chat', key: k } : null; }
    rgFocus = t?.key ? { kind: t.kind === 'ai' ? 'ai' : 'chat', key: str(t.key), at: Date.now() }
      : { kind: replay ? 'replay' : 'blueprint', at: Date.now() };
    await open('workflows');
  }

  // ---------------- webview panels ----------------
  const screens = {
    work: { viewType: 'allde.work', title: '工作', html: 'work.html', script: 'work.js' },
    automations: { viewType: 'allde.automations', title: '自动化', html: 'automations.html', script: 'automations.js' },
    workflows: { viewType: 'allde.workflows', title: '蓝图', html: 'workflows.html', script: 'workflows.js' }
  };
  // Opening the canvas is passive. Only explicit actions can start a turn.
  let blueprint;
  const standaloneWorkflowPanels = new Map();
  function resolveBlueprintStandaloneTitle(mode, projectId, nodeId, fallback = '') {
    try {
      const snap = blueprintHost().snapshotFor(projectId);
      const proj = snap?.current;
      if (!proj) return String(fallback || '蓝图').trim() || '蓝图';
      if (mode === 'node') {
        const n = (proj.nodes || []).find(x => x.id === nodeId);
        if (n) return (n.number ? `${n.number} · ${n.name}` : n.name) || String(fallback || '节点对话');
      }
      return String(proj.title || proj.goal || fallback || '蓝图').trim() || '蓝图';
    } catch {
      return String(fallback || '蓝图').trim() || '蓝图';
    }
  }
  function pushBlueprintStatus(payload) {
    Promise.resolve(vscode.commands.executeCommand('allde.blueprint.syncStatus', payload)).catch(() => {});
  }
  function safePost(p, m) { if (!p) return false; try { void Promise.resolve(p.webview.postMessage(m)).catch(() => {}); return true; } catch { return false; } }
  function blueprintHost() {
    if (!blueprint) {
      blueprint = createBlueprint({
        context, bridge, service, workStore: work, output, workspaceRootPath, modelOptions,
        panelOpen: panels.has('workflows') || standaloneWorkflowPanels.size > 0,
        getStandalonePanels: () => [...standaloneWorkflowPanels.values()],
        notify: value => {
          safePost(panels.get('workflows'), { type: 'blueprint', value });
          for (const entry of standaloneWorkflowPanels.values()) {
            try {
              const snap = blueprint.snapshotFor(entry.projectId);
              const nextTitle = resolveBlueprintStandaloneTitle(entry.mode, entry.projectId, entry.nodeId, entry.title);
              if (nextTitle && entry.panel.title !== nextTitle) {
                entry.title = nextTitle;
                entry.panel.title = nextTitle;
              }
              safePost(entry.panel, { type: 'blueprint', value: snap });
            } catch {}
          }
        },
        onStatusChange: pushBlueprintStatus
      });
      context.subscriptions.push(blueprint);
    }
    return blueprint;
  }
  let toolCache = [];
  async function toolOptions() { try { return (await Promise.race([bridge.nativeWorkerToolDefinitions(), new Promise((_, reject) => { const t = setTimeout(() => reject(new Error('timeout')), 8000); t.unref?.(); })])).filter(t => toolAllowed(t.name) && !WORKFLOW_TOOL_NAMES.has(t.name)).map(t => ({ name: t.name, description: str(t.description).slice(0, 200) })).sort((x, y) => x.name.localeCompare(y.name)); } catch { return []; } }
  async function modelOptions() { try { const groups = await Promise.allSettled(['allde'].map(vendor => vscode.lm.selectChatModels({ vendor }))); return groups.flatMap(g => g.status === 'fulfilled' ? g.value : []).map(m => ({ vendor: m.vendor, id: m.id, name: m.name })); } catch { return []; } }
  let modelCache = [];
  function snapshot(page) {
    if (page === 'work') return { ...work.snapshot(), assignees: assigneeOptions(), automations: store.list().map(a => ({ id: a.id, name: a.name })) };
    if (page === 'workflows') return { runGraph: 1, focus: rgFocus, approvals: approvalList(), flowRuns: [...activeFlows.keys()] };
    const now = Date.now(), runs = store.runs({ limit: 150 });
    const automations = store.list().map(a => { const next = store.nextRunFor(a, now); return { ...a, scheduleText: describeSchedule(a.schedule), next: next ? nowIso(next) : null, nextText: next ? shanghai(next) : null, lastRun: runs.find(r => r.automationId === a.id) || null, running: [...activeRuns.values()].some(r => r.automationId === a.id) }; });
    const pointer = scheduler.readPointer(), lock = store.readLock(), sched = store.readSchedule();
    return { automations, workflows: flows.list().map(w => ({ id: w.id, name: w.name, inputs: (w.inputs || []).map(i => ({ name: i.name, label: i.label, default: i.default, required: i.required === true })) })), runs, models: modelCache, projects: work.projects().map(p => ({ id: p.id, name: p.name })), policies: MISSED_POLICIES, modes: RUN_MODES, timezone: DEFAULT_TIMEZONE, platform: process.platform,
      scheduler: { holder, instanceId, lock: lock ? { pid: lock.pid, heartbeatAt: lock.heartbeatAt, mine: lock.instanceId === instanceId } : null, registered: sched.registered, lastEnsure, lastEnsureError, taskName: scheduler.taskName, pointer: pointer ? { exe: pointer.exe, updatedAt: pointer.updatedAt } : null, launcherDir: scheduler.launcherDir, dataDir: store.directory } };
  }
  function post(page) { const panel = panels.get(page); if (!panel) return; try { safePost(panel, { type: 'state', value: snapshot(page) }); } catch (error) { safePost(panel, { type: 'error', message: error.message }); } }
  function postAll() { for (const page of panels.keys()) post(page); }
  async function pickFolder(title) { const choice = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, title }); return choice?.[0]?.fsPath || null; }
  async function handle(page, action, input, ctx = {}) {
    if (action === 'refresh') { if (page === 'automations') modelCache = await modelOptions(); return null; }
    if (action === 'pickFolder') return pickFolder(input.title || '选择文件夹');
    // model-picker-unify-20261218: 页面里选模型一律打开 Chat 的模型选择器
    if (action === 'pickModel') return (await vscode.commands.executeCommand('allde.chat.pickModel', {
      current: input.current && typeof input.current === 'object' ? input.current : undefined,
      title: typeof input.title === 'string' ? input.title.slice(0, 80) : '',
      extras: Array.isArray(input.extras) ? input.extras : undefined,
      extraSelected: typeof input.extraSelected === 'string' ? input.extraSelected : undefined,
      webviewAnchor: input.webviewAnchor
    })) ?? null;
    if (action === 'modelConfig') {
      const m = input.model && typeof input.model === 'object' ? input.model : null;
      if (!m || typeof m.vendor !== 'string' || typeof m.id !== 'string') return { visible: false, label: '', summary: '', ariaLabel: '', config: {} };
      try { if (!globalThis.__ocModelSchemas?.has(m.id)) await vscode.lm.selectChatModels({ vendor: m.vendor }).catch(() => []); } catch {}
      return (await vscode.commands.executeCommand('allde.chat.modelConfig', {
        action: input.mode === 'pick' ? 'pick' : 'inspect',
        model: m,
        config: input.config && typeof input.config === 'object' && !Array.isArray(input.config) ? input.config : {},
        webviewAnchor: input.webviewAnchor
      })) ?? { visible: false, label: '', summary: '', ariaLabel: '', config: {} };
    }
    if (action === 'openPage') { if (screens[input.page]) void open(input.page); return null; }
    if (page === 'work') switch (action) {
      case 'saveProject': return work.saveProject(input);
      case 'deleteProject': { const ok = await vscode.window.showWarningMessage('删除这个项目？其中已结束的工作项会保留为「无项目」。', { modal: true }, '删除'); return ok === '删除' ? work.deleteProject(input.id) : null; }
      case 'createItem': return work.create(input, userActor);
      case 'updateItem': return work.update(input.id, input.patch || {}, userActor, { baselineFor });
      case 'markDone': { const cur = work.get(input.id); return work.update(input.id, { expected_revision: input.expected_revision ?? cur.revision, status: 'done', ...(input.comment ? { comment: input.comment } : {}) }, userActor); }
      case 'deleteItem': { const ok = await vscode.window.showWarningMessage('永久删除这个工作项及其评论？', { modal: true }, '删除'); return ok === '删除' ? work.remove(input.id) : null; }
      case 'openTask': { try { await vscode.commands.executeCommand('allde.bridge.getStatus'); } catch {} return null; }
      case 'openInBlueprint': {
        const cur = work.get(input.id);
        const projFolder = cur.projectId ? (work.projects().find(p => p.id === cur.projectId)?.folder || '') : '';
        const folder = cur.folder || projFolder || workspaceRootPath();
        const res = await blueprintHost().handle({
          op: 'fromWorkItem',
          workItem: { id: cur.id, number: cur.number, title: cur.title, description: cur.description, folder }
        });
        const patch = { expected_revision: cur.revision, blueprintId: res.targetProjectId };
        if (cur.status === 'backlog' || cur.status === 'todo') patch.status = 'in_progress';
        try { work.update(cur.id, patch, { kind: 'agent', id: 'blueprint', name: '蓝图' }, { baselineFor }); } catch {}
        await focusBlueprintNodeInUi(res.targetProjectId, res.targetNodeId, res);
        return { ok: true, blueprintId: res.targetProjectId };
      }
    }
    if (page === 'automations') switch (action) {
      case 'save': { if (input?.mode === 'run_workflow' && input.workflowId) { let wf = null; try { wf = flows.get(String(input.workflowId)); } catch {} const missing = wf ? missingWorkflowInputs(wf, automationWorkflowInputs(input)) : []; if (missing.length) fail2('AUTOMATION_WORKFLOW_INPUTS_REQUIRED', `工作流「${wf.name}」有必填输入：${missing.map(i => i.label || i.name).join('、')}。在「工作流输入」里按「名称=值」每行一个填写后再保存。`); } const saved = store.save(input); await ensureTask(); return saved; }
      case 'toggle': { const saved = store.setEnabled(input.id, input.enabled === true); await ensureTask(); return saved; }
      case 'remove': { const ok = await vscode.window.showWarningMessage('删除这个自动化？运行历史会保留。', { modal: true }, '删除'); if (ok !== '删除') return null; const r = store.remove(input.id); await ensureTask(); return r; }
      case 'runNow': { const a = store.get(input.id); void enqueue(() => executeRun(a, Date.now(), { trigger: 'manual' })); return { queued: true }; }
      case 'cancelRun': { const r = activeRuns.get(input.runId); if (r) { r.controller.abort(); r.cts.cancel(); } return { cancelled: !!r }; }
      case 'preview': { try { return { times: previewSchedule({ schedule: input.schedule, createdAt: nowIso(), startAt: null, endAt: input.endAt || null }, Date.now(), 5).map(t => shanghai(Date.parse(t))), text: describeSchedule(input.schedule) }; } catch (error) { return { error: error.message }; } }
      case 'transcript': return store.readTranscript(input.runId);
      case 'reregister': return ensureTask(true);
    }
    if (page === 'workflows') switch (action) {
      case 'blueprintOpen': {
        if (ctx.standalone) {
          const { mode, projectId, nodeId } = ctx.standalone;
          return {
            board: blueprintHost().snapshotFor(projectId),
            page: { runGraph: 1, focus: { kind: 'blueprint', at: 0 }, approvals: [], flowRuns: [] },
            openNode: mode === 'node' && projectId && nodeId ? { projectId, nodeId } : null
          };
        }
        const openNode = pendingBlueprintNodeOpen && (Date.now() - pendingBlueprintNodeOpen.at < 15000) ? pendingBlueprintNodeOpen : null;
        pendingBlueprintNodeOpen = null;
        return { board: await blueprintHost().handle({ op: 'state' }), page: snapshot(page), openNode };
      }
      case 'blueprintOpenStandalone': {
        const mode = input?.mode === 'node' ? 'node' : 'project';
        const projectId = str(input?.projectId || '');
        const nodeId = str(input?.nodeId || '');
        if (!projectId) fail2('BLUEPRINT_NO_PROJECT', '缺少蓝图项目 ID。');
        if (mode === 'node' && !nodeId) fail2('BLUEPRINT_NO_NODE', '缺少蓝图节点 ID。');
        return openStandaloneBlueprint({ mode, projectId, nodeId, title: str(input?.title || '') });
      }
      case 'blueprintOpenSession': {
        if (input?.target) await vscode.commands.executeCommand('allde.aiBus.openSession', input.target);
        return { ok: true };
      }
      case 'blueprint': {
        const payload = ctx.standalone
          ? { ...input, standaloneProjectId: ctx.standalone.projectId, panelKey: ctx.panelKey || input?.panelKey }
          : { ...input, panelKey: ctx.panelKey || input?.panelKey || 'allde.workflows' };
        const res = await blueprintHost().handle(payload);
        if (input?.op === 'exportSkill' && res?.exportedSkill?.file) {
          try { await vscode.window.showTextDocument(vscode.Uri.file(res.exportedSkill.file), { preview: true, viewColumn: vscode.ViewColumn.Beside }); } catch {}
        }
        return res;
      }
      case 'openWorkItem': {
        await open('work');
        if (input?.id) {
          setTimeout(() => { safePost(panels.get('work'), { type: 'selectWorkItem', id: String(input.id) }); }, 80);
        }
        return { ok: true };
      }
      case 'pickHistory': {
        // Resolve the records here: a Webview can choose a scope, not inject picker items.
        const recent = input.scope === 'recent';
        const items = [];
        const title = value => str(value).replace(/\s+/g, ' ').trim().replace(/\$\(/g, '\\$(');
        if (recent) {
          const snapshot = await blueprintHost().handle({ op: 'state' });
          for (const p of snapshot.recent) items.push({
            label: title(p.goal) || '未命名蓝图', description: title(p.root),
            detail: input.current === p.id ? '当前蓝图' : undefined, value: p.id
          });
        } else {
          const { chats, ais } = await rgSources();
          for (const [kind, label, rows] of [['chat', '对话', chats], ['ai', '协作成员', ais]]) {
            if (!rows.length) continue;
            items.push({ kind: vscode.QuickPickItemKind.Separator, label });
            for (const row of rows) {
              const current = input.current?.kind === kind && input.current.key === row.key;
              items.push({ label: title(row.title) || label,
                description: [current && '当前', row.running && '运行中', title(row.workspace || row.client)].filter(Boolean).join(' · '),
                value: { kind, key: row.key, title: row.title } });
            }
          }
        }
        if (!items.length) throw new Error(recent ? '暂无蓝图' : '暂无可回放的对话或协作成员');
        const selected = await vscode.window.showQuickPick(items, {
          title: recent ? '最近的蓝图' : '回放来源', matchOnDescription: true,
          placeHolder: recent ? '搜索蓝图或工作区' : '搜索对话或协作成员'
        });
        return selected?.value ?? null;
      }
      case 'sources': return rgSources();
      case 'openCollab': { await rgExec('allde.collaboration.open'); return { ok: true }; }
      case 'rich': { const pnl = ctx.panel || panels.get('workflows'); if (!pnl) fail2('RUNGRAPH_GONE', '蓝图已关闭。'); return richAction(context, pnl.webview, input); }
      case 'approvalDecide': { const r = decideApproval(str(input.runId), ['approve', 'reject', 'cancel'].includes(input.decision) ? input.decision : 'reject', str(input.comment || '')); if (!r.ok) fail2('WORKFLOW_APPROVAL_GONE', r.error); return r; }
      case 'cancelFlow': { const r = decideApproval(str(input.runId), 'cancel'); if (!r.ok) fail2('WORKFLOW_RUN_GONE', r.error); return r; }
      case 'graph': { const g = input.kind === 'ai' ? rgAiGraph(input.key) : await rgChatGraph(str(input.key)); if (input.sig && g?.sig === input.sig) return { sig: g.sig, same: true }; return g; }
      case 'current': return { key: await rgCurrentChatKey().catch(() => null) };
      case 'openChat': { if (!RG_KEY_RE.test(str(input.key))) fail2('RUNGRAPH_BAD_KEY', '不是有效的对话。'); await rgExec('allde.chat.openSharedSession', str(input.key)); return { ok: true }; }
      case 'openFile': { const fp = str(input.path); if (!fp || !path.isAbsolute(fp)) fail2('RUNGRAPH_BAD_PATH', '只能打开绝对路径的文件。'); if (!fs.existsSync(fp)) fail2('RUNGRAPH_NO_FILE', '文件不存在：' + fp); await vscode.window.showTextDocument(vscode.Uri.file(fp), { preview: true, viewColumn: vscode.ViewColumn.Beside }); return { ok: true }; }
      case 'copy': { await vscode.env.clipboard.writeText(str(input.text)); return { ok: true }; }
      case 'openUrl': { const u = str(input.url); if (!/^https?:\/\/[^\s]+$/i.test(u)) fail2('RUNGRAPH_BAD_URL', '只能打开 http(s) 链接。'); await vscode.env.openExternal(vscode.Uri.parse(u)); return { ok: true }; }
    }
    throw new Error('此页面不支持该操作。');
  }
  function openStandaloneBlueprint(spec = {}) {
    const { mode, projectId, nodeId, title } = spec;
    const key = mode === 'node' ? `node:${projectId}:${nodeId}` : `project:${projectId}`;
    const existing = standaloneWorkflowPanels.get(key);
    if (existing?.panel) {
      existing.panel.reveal();
      try { safePost(existing.panel, { type: 'blueprint', value: blueprintHost().snapshotFor(projectId) }); } catch {}
      return { ok: true, reused: true };
    }
    const directory = vscode.Uri.joinPath(context.extensionUri, 'media', 'task-workbench');
    const codicons = codiconDirectory();
    const panelKey = 'allde.workflows.conv.' + crypto.randomBytes(6).toString('hex');
    const tabTitle = resolveBlueprintStandaloneTitle(mode, projectId, nodeId, title);
    const colOpt = Number.isInteger(spec?.viewColumn) ? spec.viewColumn : vscode.ViewColumn.Active;
    const panel = vscode.window.createWebviewPanel(
      panelKey,
      tabTitle,
      spec?.preserveFocus ? { viewColumn: colOpt, preserveFocus: true } : colOpt,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [directory, ...(codicons ? [codicons] : []), pdfjsDir(context), ...richLocalRoots(context)] }
    );
    panel.iconPath = new vscode.ThemeIcon(mode === 'node' ? 'comment-discussion' : 'allde-workflows');
    const entry = { key, mode, projectId, nodeId, panelKey, title: tabTitle, panel };
    standaloneWorkflowPanels.set(key, entry);
    blueprintHost().setPanelOpen(true);
    blueprintHost().syncStatus?.();
    mountWorkbenchPanel(panel, 'workflows', {
      panelKey,
      standalone: { mode, projectId, nodeId },
      onDispose() {
        if (standaloneWorkflowPanels.get(key) === entry) standaloneWorkflowPanels.delete(key);
        void Promise.resolve(vscode.commands.executeCommand('allde.chat.blueprintInput', { panelKey })).catch(() => {});
        if (!panels.has('workflows') && standaloneWorkflowPanels.size === 0) {
          blueprint?.setPanelOpen(false);
        } else {
          blueprint?.syncStatus?.();
        }
      }
    });
    return { ok: true, reused: false };
  }
  async function open(page, opts = {}) {
    const screen = screens[page]; if (!screen) return;
    const existing = panels.get(page); if (existing) { if (opts.beside || opts.preserveFocus) existing.reveal(opts.viewColumn, true); else existing.reveal(opts.viewColumn); if (page === 'workflows') blueprint?.setPanelOpen(true); post(page); return; }
    const directory = vscode.Uri.joinPath(context.extensionUri, 'media', 'task-workbench');
    const codicons = codiconDirectory();
    const showCol = opts.beside ? { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }
      : Number.isInteger(opts.viewColumn) ? { viewColumn: opts.viewColumn, preserveFocus: opts.preserveFocus === true }
        : opts.preserveFocus ? { viewColumn: vscode.ViewColumn.Active, preserveFocus: true }
          : vscode.ViewColumn.Active;
    const panel = vscode.window.createWebviewPanel(screen.viewType, screen.title, showCol, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [directory, ...(codicons ? [codicons] : []), ...(page === 'workflows' ? [pdfjsDir(context), ...richLocalRoots(context)] : [])] });
    panel.iconPath = page === 'workflows'
      ? new vscode.ThemeIcon('allde-workflows')
      : { light: vscode.Uri.joinPath(directory, 'icons', page + '-light.svg'), dark: vscode.Uri.joinPath(directory, 'icons', page + '-dark.svg') };
    panels.set(page, panel);
    if (page === 'workflows') {
      blueprintHost().setPanelOpen(true);
      blueprintHost().syncStatus?.();
    }
    mountWorkbenchPanel(panel, page, {
      panelKey: page === 'workflows' ? 'allde.workflows' : undefined,
      ...(page === 'workflows' && opts.initialBlueprintView ? { initialBlueprintView: opts.initialBlueprintView } : {}),
      onDispose() {
        if (panels.get(page) !== panel) return;
        panels.delete(page);
        if (page === 'workflows') {
          void Promise.resolve(vscode.commands.executeCommand('allde.chat.blueprintInput', { panelKey: 'allde.workflows' })).catch(() => {});
          if (standaloneWorkflowPanels.size === 0) {
            blueprint?.setPanelOpen(false);
            if (!globalThis.__ocUpdatingShutdown && !globalThis.__ocSourceUpdateDraining) {
              blueprint?.pause();
            }
          }
        }
      }
    });
  }
  function mountWorkbenchPanel(panel, page, opts = {}) {
    const screen = screens[page];
    const directory = vscode.Uri.joinPath(context.extensionUri, 'media', 'task-workbench');
    const readAsset = name => fs.readFileSync(path.join(directory.fsPath, name), 'utf8');
    let html = readAsset(screen.html);
    // Ship the first layout in the initial document for all task-workbench pages,
    // including work.css's nested controls.css import. The CSP nonce is applied to all style tags below.
    const workCss = readAsset('work.css').replace('@import url("./controls.css");', () => readAsset('controls.css'));
    html = html.replace('<link rel="stylesheet" href="work.css">', () => `<style>${workCss}</style>`);
    if (page === 'workflows') {
      html = html
        .replace('<link rel="stylesheet" href="unified-canvas.css">', () => `<style>${readAsset('unified-canvas.css')}</style>`)
        .replace('<link rel="stylesheet" href="blueprint.css">', () => `<style>${readAsset('blueprint.css')}</style>`)
        .replace('<link rel="stylesheet" href="rich-content.css">', () => `<style>${readAsset('rich-content.css')}</style>`);
    }
    // 界面图标使用 VS Code 自带的 codicon 字体（应用目录 out/media/codicon.ttf），不复制进扩展；找不到时页面退回纯文字按钮。
    const codicons = codiconDirectory();
    const nonce = crypto.randomBytes(18).toString('base64');
    const style = panel.webview.asWebviewUri(vscode.Uri.joinPath(directory, 'automation.css')), own = panel.webview.asWebviewUri(vscode.Uri.joinPath(directory, 'work.css')), script = panel.webview.asWebviewUri(vscode.Uri.joinPath(directory, screen.script)), alldeSelect = panel.webview.asWebviewUri(vscode.Uri.joinPath(directory, 'allde-select.js'));
    const font = codicons ? panel.webview.asWebviewUri(vscode.Uri.joinPath(codicons, 'codicon.ttf')) : null;
    // allde-media-20261210：运行图要显示本地 / 网络图片、音视频、PDF（pdf.js 以 blob 模块运行）和网页实时预览（iframe）
    const rc = richCsp(panel.webview);
    const csp = page === 'workflows'
      ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${rc.img}; ${rc.media}; style-src ${panel.webview.cspSource} 'nonce-${nonce}'; font-src ${panel.webview.cspSource}; script-src 'nonce-${nonce}' ${rc.script}; ${rc.worker}; ${rc.frame}; ${rc.connect}; object-src 'none'; base-uri 'none'">`
      : `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${panel.webview.cspSource} data:; style-src ${panel.webview.cspSource} 'nonce-${nonce}'; font-src ${panel.webview.cspSource}; script-src 'nonce-${nonce}'; connect-src 'none'; object-src 'none'; base-uri 'none'">`;
    const fontFace = font ? `<style nonce="${nonce}">@font-face{font-family:"codicon";font-display:block;src:url("${font}") format("truetype")}</style>` : '';
    const bpBootPayload = page === 'workflows' ? { panelKey: opts.panelKey || 'allde.workflows', ...(opts.standalone ? { standalone: opts.standalone } : {}), ...(opts.initialBlueprintView ? { initialView: opts.initialBlueprintView } : {}) } : null;
    const bootScript = (page === 'work' || page === 'automations')
      ? `<script nonce="${nonce}">window.__ALLDE_BOOT__=${safeBootJson(snapshot(page))};</script>`
      : bpBootPayload
        ? `<script nonce="${nonce}">window.__ALLDE_BOOT_BP__=${safeBootJson(bpBootPayload)};</script>`
        : '';
    // 防止外部文件/图片/链接拖入 webview 时触发 Chromium 默认导航导致页面报错置空
    const dropGuardScript = `<script nonce="${nonce}">(function(){if(window.__ALLDE_DROP_GUARD__)return;window.__ALLDE_DROP_GUARD__=1;var isFileDrag=function(dt){if(!dt)return false;var t=dt.types;if(t&&typeof t.includes==="function"&&(t.includes("Files")||t.includes("text/uri-list")))return true;if(t&&t.length){for(var i=0;i<t.length;i++){if(t[i]==="Files"||t[i]==="text/uri-list")return true;}}return !!(dt.files&&dt.files.length);};var isEditable=function(el){return !!(el&&el.closest&&el.closest("input,textarea,[contenteditable=true],[contenteditable=\\"\\"]"));};var canvasAccepts=function(e){var h=window.__ALLDE_ACTIVE_CANVAS_DROP__;return !!(h&&h.canAccept&&isFileDrag(e.dataTransfer)&&h.canAccept(e));};window.addEventListener("dragenter",function(e){if(e.defaultPrevented||canvasAccepts(e))return;if(isFileDrag(e.dataTransfer)||!isEditable(e.target)){e.preventDefault();}},false);window.addEventListener("dragover",function(e){if(e.defaultPrevented||canvasAccepts(e))return;if(isFileDrag(e.dataTransfer)||!isEditable(e.target)){e.preventDefault();try{if(e.dataTransfer)e.dataTransfer.dropEffect="none";}catch(_){}}},false);window.addEventListener("drop",function(e){if(e.defaultPrevented||canvasAccepts(e))return;if(isFileDrag(e.dataTransfer)||!isEditable(e.target)){e.preventDefault();}},false);})();</script>`;
    if (page === 'workflows') {
      const resource = name => panel.webview.asWebviewUri(vscode.Uri.joinPath(directory, name));
      html = richInjectAssets(html, panel.webview, directory, nonce)
        .replace('src="unified-canvas.js"', () => `nonce="${nonce}" src="${resource('unified-canvas.js')}"`)
        .replace('src="blueprint.js"', () => `nonce="${nonce}" src="${resource('blueprint.js')}"`);
      panel.onDidChangeViewState(e => {
        const isVis = !!e.webviewPanel.visible;
        safePost(panel, { type: 'panelVisibility', visible: isVis });
        blueprint?.syncStatus?.();
        if (!isVis) {
          void Promise.resolve(vscode.commands.executeCommand('allde.chat.blueprintInput', { panelKey: opts.panelKey || 'allde.workflows' })).catch(() => {});
        }
      });
    }
    panel.onDidDispose(() => { opts.onDispose?.(); });
    panel.webview.onDidReceiveMessage(async message => {
      if (!message || typeof message !== 'object') return;
      if (message.type === 'blueprintViewState' && page === 'workflows' && !opts.standalone) {
        latestBlueprintView = {
          projectId: typeof message.projectId === 'string' ? message.projectId : '',
          nodeId: typeof message.nodeId === 'string' ? message.nodeId : '',
          mode: typeof message.mode === 'string' ? message.mode : 'plan',
          tab: typeof message.tab === 'string' ? message.tab : 'chat',
          creating: Boolean(message.creating)
        };
        return;
      }
      if (message.type === 'ready') {
        // 先把页面数据发过去，模型和工具列表（外部 MCP 可能较慢）随后补上，避免页面一直空白。
        if (!opts.standalone) post(page);
        if (page === 'automations') void (async () => { try { modelCache = await modelOptions(); } catch {} post(page); })();
        return;
      }
      if (message.type !== 'action' || typeof message.action !== 'string' || typeof message.id !== 'string') return;
      try { const value = await handle(page, message.action, message.input && typeof message.input === 'object' ? message.input : {}, { panel, panelKey: opts.panelKey, standalone: opts.standalone }); safePost(panel, { type: 'result', id: message.id, value: value ?? null }); }
      catch (error) { safePost(panel, { type: 'result', id: message.id, error: String(error?.reason || error?.message || error).replace(/^[A-Z][A-Z0-9_]+: /, ''), code: error?.code, details: error?.details }); }
      if (!opts.standalone && message.action !== 'rich' && message.action !== 'blueprint' && message.action !== 'blueprintOpen' && message.action !== 'blueprintOpenStandalone') post(page);
    });
    panel.webview.html = html.replace(/<style>/g, '<style nonce="' + nonce + '">').replace('<head>', () => '<head>' + csp + fontFace + bootScript + dropGuardScript).replace('href="automation.css"', () => 'href="' + style + '"').replace('href="work.css"', () => 'href="' + own + '"').replace('src="allde-select.js"', () => 'nonce="' + nonce + '" src="' + alldeSelect + '"').replace('src="' + screen.script + '"', () => 'nonce="' + nonce + '" src="' + script + '"').replace('<body class="wk-app', font ? '<body class="oc-codicons wk-app' : '<body class="wk-app');
  }

  // ---------------- status bar entries ----------------
  // 让「工作」「自动化」不依赖对话视图也能找到；右键状态栏可单独隐藏。
  const statusWork = vscode.window.createStatusBarItem('allde.work.status', vscode.StatusBarAlignment.Left, 40);
  statusWork.name = 'AllDe 工作'; statusWork.command = 'allde.work.open';
  const statusAuto = vscode.window.createStatusBarItem('allde.automations.status', vscode.StatusBarAlignment.Left, 39);
  statusAuto.name = 'AllDe 自动化'; statusAuto.command = 'allde.automations.open';
  let statusRunning = -1;
  function updateWorkStatus() {
    try {
      const items = work.snapshot().items, review = items.filter(i => i.status === 'in_review').length, blocked = items.filter(i => i.status === 'blocked').length, open = items.filter(i => !['done', 'cancelled'].includes(i.status)).length;
      statusWork.text = '$(allde-work) 工作' + (review ? ' ' + review : '');
      statusWork.tooltip = `打开「工作」看板 · ${open} 项未结束${review ? `，${review} 项待验收` : ''}${blocked ? `，${blocked} 项受阻` : ''}`;
    } catch { statusWork.text = '$(allde-work) 工作'; statusWork.tooltip = '打开「工作」看板'; }
    // 左下角不再显示：入口只留在对话视图右上角（view/title）。
  }
  function updateAutoStatus(force = false) {
    const running = activeRuns.size;
    if (!force && running === statusRunning) return;
    statusRunning = running;
    statusAuto.text = running ? '$(sync~spin) 自动化' : '$(allde-automations) 自动化';
    try { const enabled = store.list().filter(a => a.enabled).length; statusAuto.tooltip = running ? `${running} 个自动化正在运行 · 打开「自动化」` : `打开「自动化」 · ${enabled} 个已启用`; } catch { statusAuto.tooltip = '打开「自动化」'; }
    // 同上：不在状态栏显示「自动化」。
  }
  updateWorkStatus(); updateAutoStatus(true);
  const statusTimer = setInterval(() => updateAutoStatus(), 5000); statusTimer.unref?.();

  // ---------------- lifecycle ----------------
  let flowPostTimer = null;
  const postFlows = () => { if (flowPostTimer) return; flowPostTimer = setTimeout(() => { flowPostTimer = null; post('workflows'); }, 250); };
  const unsubscribe = [work.onDidChange(() => { post('work'); updateWorkStatus(); }), store.onDidChange(() => { post('automations'); updateAutoStatus(true); }), flows.onDidChange(postFlows)];
  const timer = setInterval(() => { void tick(); }, TICK_MS); timer.unref?.();
  const uiTimer = setInterval(() => { if (panels.size) postAll(); }, 15000); uiTimer.unref?.();
  setTimeout(() => { void startup().catch(error => log('启动失败：' + (error?.message || error))); }, headless ? 4000 : 8000);
  setTimeout(() => { void modelOptions().then(m => { modelCache = m; }).catch(() => {}); }, 2500).unref?.();
  // allde-media-20261210：编辑区网页预览（allde.webPreview.open），运行图 / 协作 / 对话里的网页链接共用
  try { registerWebPreview(context); } catch (error) { log('网页预览注册失败：' + (error?.message || error)); }

  let pendingBlueprintNodeOpen = null;
  const focusBlueprintNodeInUi = async (projectId, nodeId, boardSnap) => {
    rgFocus = { kind: 'blueprint', at: Date.now() };
    pendingBlueprintNodeOpen = projectId && nodeId ? { projectId, nodeId, at: Date.now() } : null;
    try { await open('workflows'); } catch {}
    if (projectId && nodeId) {
      const sendFocus = () => {
        try { panels.get('workflows')?.webview?.postMessage({ type: 'openBlueprintNode', projectId, nodeId, board: boardSnap }); } catch {}
      };
      sendFocus();
      setTimeout(sendFocus, 220)?.unref?.();
    }
  };
  const blueprintBusProxy = {
    inspect: () => blueprintHost().busApi.inspect(),
    describeNode: (key) => blueprintHost().busApi.describeNode(key),
    resolveNode: (projectId, ref) => blueprintHost().busApi.resolveNode(projectId, ref),
    listConversations: () => blueprintHost().busApi.listConversations(),
    readConversation: (key, limit) => blueprintHost().busApi.readConversation(key, limit),
    async openConversation(key) {
      const res = await blueprintHost().busApi.openConversation(key);
      await focusBlueprintNodeInUi(res.projectId, res.nodeId, res.board);
      return res;
    },
    async createConversation(opts = {}) {
      const res = await blueprintHost().busApi.createConversation(opts);
      if (opts.openInUi) {
        const nodeId = String(res.nodeKey || '').split(':')[1] || '';
        await focusBlueprintNodeInUi(res.projectId, nodeId);
      }
      return res;
    },
    async sendToNode(opts = {}) {
      if (opts.openInUi && opts.nodeKey) {
        const [pId, nId] = String(opts.nodeKey).split(':');
        await focusBlueprintNodeInUi(pId, nId);
      } else if (opts.openInUi) {
        rgFocus = { kind: 'blueprint', at: Date.now() };
        try { await open('workflows'); } catch {}
      }
      const res = await blueprintHost().busApi.sendToNode(opts);
      if (opts.openInUi && res?.nodeKey) {
        const [pId, nId] = String(res.nodeKey).split(':');
        await focusBlueprintNodeInUi(pId, nId);
      }
      return res;
    },
    mutate: (action, args) => blueprintHost().busApi.mutate(action, args)
  };
  globalThis.__ocBlueprintBusApi = blueprintBusProxy;

  const workAutoControlApi = {
    inspect(domain, _args = {}) {
      if (domain === 'work') return work.snapshot();
      if (domain === 'automations') return { automations: store.list(), runs: store.runs({ limit: 30 }) };
      if (domain === 'workflows') return { workflows: flows.list(), runs: flows.runs?.({ limit: 30 }) || [] };
      return {};
    },
    describeBefore(domain, args = {}) {
      try {
        if (domain === 'work' && args.id) return JSON.stringify(work.get(args.id), null, 2);
        if (domain === 'automations' && args.id) return JSON.stringify(store.get(args.id), null, 2);
        if (domain === 'workflows' && args.id) return JSON.stringify(flows.get(args.id), null, 2);
      } catch {}
      return '（新增或批量变更）';
    },
    async mutate(domain, action, args = {}) {
      const payload = args.patch && typeof args.patch === 'object' ? { ...args, ...args.patch } : args;
      if (domain === 'work') {
        if (action === 'delete' || action === 'remove') return work.remove(payload.id);
        if (action === 'save_project') return work.saveProject(payload);
        if (payload.id && action !== 'create') {
          const cur = work.get(payload.id);
          return work.update(payload.id, { expected_revision: payload.expected_revision ?? cur.revision, ...(args.patch || payload) }, { kind: 'ai', id: 'allde_control', name: 'AllDe AI' });
        }
        return work.create(payload, { kind: 'ai', id: 'allde_control', name: 'AllDe AI' });
      }
      if (domain === 'automations') {
        if (action === 'delete' || action === 'remove') { const r = store.remove(payload.id); await ensureTask(); return r; }
        if (action === 'toggle') { const r = store.setEnabled(payload.id, payload.enabled !== false); await ensureTask(); return r; }
        if (action === 'run_now') { const a = store.get(payload.id); void enqueue(() => executeRun(a, Date.now(), { trigger: 'manual' })); return { queued: true, id: a.id }; }
        const saved = store.save(payload);
        await ensureTask();
        return saved;
      }
      if (domain === 'workflows') {
        if (action === 'delete' || action === 'remove') return flows.remove(payload.id);
        return flows.save(payload);
      }
      throw new Error(`未知工作/自动化子域：${domain}`);
    }
  };
  const workAutoUpdateState = {
    async ensureBlueprintSession(bpNodeKey) {
      try {
        return await blueprintHost().ensureNodeSession?.(bpNodeKey) || null;
      } catch {
        return null;
      }
    },
    capture() {
      const openPages = [];
      for (const [page, p] of panels.entries()) {
        openPages.push({ page, viewType: screens[page]?.viewType || "", viewColumn: p?.viewColumn, active: p?.active === true, visible: p?.visible === true });
      }
      const standalone = [];
      for (const entry of standaloneWorkflowPanels.values()) {
        standalone.push({
          mode: entry.mode, projectId: entry.projectId, nodeId: entry.nodeId, title: entry.title,
          viewColumn: entry.panel?.viewColumn, active: entry.panel?.active === true, visible: entry.panel?.visible === true
        });
      }
      const activeFlowRuns = [];
      for (const [runId, r] of activeFlows.entries()) {
        if (runId) activeFlowRuns.push({ runId, workflowId: String(r?.workflowId || r?.run?.workflowId || '') });
      }
      const activeAutoRuns = [];
      for (const [runId, r] of activeRuns.entries()) {
        if (runId && r?.automationId) activeAutoRuns.push({ runId, automationId: String(r.automationId) });
      }
      let blueprintState = null;
      try { blueprintState = blueprint?.captureUpdateState?.() || null; } catch {}
      return {
        openPages,
        standalone,
        rgFocus: rgFocus ? { ...rgFocus } : null,
        blueprintView: latestBlueprintView ? { ...latestBlueprintView } : null,
        blueprintState,
        activeFlowRuns,
        activeAutoRuns
      };
    },
    async restore(saved) {
      if (!saved || typeof saved !== "object") return;
      if (saved.rgFocus && typeof saved.rgFocus === 'object') {
        rgFocus = { ...saved.rgFocus, at: Date.now() };
      }
      if (saved.blueprintView && typeof saved.blueprintView === 'object') {
        latestBlueprintView = { ...saved.blueprintView };
      }
      if (saved.blueprintState && typeof saved.blueprintState === 'object') {
        try { blueprintHost().restoreUpdateState?.(saved.blueprintState); } catch {}
      }
      for (const item of Array.isArray(saved.openPages) ? saved.openPages : []) {
        if (item?.page && screens[item.page]) {
          try {
            await open(item.page, {
              viewColumn: item.viewColumn,
              preserveFocus: !item.active,
              ...(item.page === 'workflows' && saved.blueprintView ? { initialBlueprintView: saved.blueprintView } : {})
            });
          } catch {}
        }
      }
      for (const item of Array.isArray(saved.standalone) ? saved.standalone : []) {
        if (item?.projectId) {
          try { openStandaloneBlueprint({ mode: item.mode, projectId: item.projectId, nodeId: item.nodeId, title: item.title, viewColumn: item.viewColumn, preserveFocus: !item.active }); } catch {}
        }
      }
      const savedFlows = Array.isArray(saved.activeFlowRuns) ? saved.activeFlowRuns.filter(x => x?.runId) : [];
      if (savedFlows.length) {
        for (const item of savedFlows) updateResumedFlowIds.add(item.runId);
        setTimeout(() => {
          void (async () => {
            await waitForModels(15000);
            try { flows.recoverInterrupted(r => activeFlows.has(r.id) || instanceStillAlive(r.instanceId, r.pid, r.startedAt)); } catch {}
            for (const item of savedFlows) {
              try {
                const prev = flows.readRunState(String(item.runId));
                if (!prev || prev.status === 'ok' || activeFlows.has(prev.id)) continue;
                const wfId = item.workflowId || prev.workflowId;
                if (!wfId) continue;
                const w = flows.get(wfId);
                startWorkflow(w, { trigger: 'manual', resumeFrom: resumeTarget(prev.id, null) });
                log(`更新后已自动续跑工作流「${w.name}」（原运行 ${prev.id}）。`);
              } catch (err) {
                log('更新后自动续跑工作流失败：' + (err?.message || err));
              }
            }
          })();
        }, 2500).unref?.();
      }
      const savedAutos = Array.isArray(saved.activeAutoRuns) ? saved.activeAutoRuns.filter(x => x?.automationId) : [];
      if (savedAutos.length) {
        setTimeout(() => {
          void (async () => {
            await waitForModels(15000);
            for (const item of savedAutos) {
              try {
                const a = store.get(String(item.automationId));
                if (!a) continue;
                void enqueue(() => executeRun(a, Date.now(), { trigger: 'update_resume' }));
                log(`更新后已自动续接自动化「${a.name}」。`);
              } catch (err) {
                log('更新后自动续接自动化失败：' + (err?.message || err));
              }
            }
          })();
        }, 3000).unref?.();
      }
    }
  };
  globalThis.__ocWorkAutomationUpdateState = workAutoUpdateState;
  globalThis.__ocWorkAutoControlApi = workAutoControlApi;
  context.subscriptions.push(
    vscode.commands.registerCommand('allde.work.open', () => open('work')),
    vscode.commands.registerCommand('allde.automations.open', () => open('automations')),
    vscode.commands.registerCommand('allde.workflows.open', (arg) => rgOpen(arg)),
    vscode.commands.registerCommand('allde.runGraph.open', (arg) => rgOpen(arg, true)),
    vscode.commands.registerCommand('allde.blueprint.forkFromChat', async (payload = {}) => {
      const res = await blueprintHost().handle({ op: 'forkFromChat', ...(payload && typeof payload === 'object' ? payload : {}) });
      await focusBlueprintNodeInUi(res.forkedProjectId, res.forkedNodeId, res);
      return { ok: true, projectId: res.forkedProjectId, nodeId: res.forkedNodeId };
    }),
    vscode.commands.registerCommand('allde.workflows.approvals', () => pickApproval()),
    vscode.commands.registerCommand('allde.workflows.resume', () => pickResume(false)),
    vscode.commands.registerCommand('allde.blueprint.getStatus', () => blueprint ? blueprint.getStatusSnapshot() : { panelOpen: false, session: null, sessions: [], bindings: {} }),
    vscode.commands.registerCommand('allde.extension.markSurfaceSeen', payload => {
      const items = Array.isArray(payload?.items) ? payload.items : [];
      if (!items.length) return { ok: true };
      try { blueprint?.markSeen?.(items); } catch {}
      try { globalThis.__ocMarkCollabSurfaceSeen?.(items); } catch {}
      return { ok: true };
    }),
    statusWork, statusAuto,
    { dispose() { disposed = true; clearInterval(timer); clearInterval(uiTimer); clearInterval(statusTimer); for (const u of unsubscribe) u(); for (const r of activeRuns.values()) { r.controller.abort(); r.cts.cancel(); } for (const r of activeFlows.values()) r.controller.abort(); if (pendingScheduled.size) log(`窗口关闭：${pendingScheduled.size} 个排队中的定时运行未开始，已保留在排队记录里，下次启动（或其他窗口接手调度时）继续执行。`); pendingScheduled.clear(); store.releaseLock(instanceId); try { fs.rmSync(path.join(instancesDir, instanceId + '.json'), { force: true }); } catch {} for (const p of panels.values()) p.dispose(); panels.clear(); for (const entry of standaloneWorkflowPanels.values()) entry.panel.dispose(); standaloneWorkflowPanels.clear(); if (service.workBoard) service.workBoard = null; if (globalThis.__ocBlueprintBusApi === blueprintBusProxy) delete globalThis.__ocBlueprintBusApi; if (globalThis.__ocWorkAutoControlApi === workAutoControlApi) delete globalThis.__ocWorkAutoControlApi; if (globalThis.__ocWorkAutomationUpdateState === workAutoUpdateState) delete globalThis.__ocWorkAutomationUpdateState; } }
  );
  return { work, store, flows, scheduler, open };
}
