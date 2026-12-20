// 蓝图 owns the dependency graph while delegating every node's actual conversation
// and execution turn to AllDe's native Chat (ChatWidget + IChatService + handleTurn).
const vscode = require('vscode');
import path from 'node:path';
import fs from 'node:fs';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { patchTargets } from './member-custom.mjs';
import { createCollabAttachmentStore, ocResolveFollowChatModel } from './collab-chat-parity.mjs';
import {
  MEMBER_CUSTOM_KEYS,
  loadPortsState,
  portsSnapshot,
  cleanGraphGroups,
  cleanCollapsedIds,
  cleanNodePositions,
  cleanPeerEdges,
  canReachManageTarget,
  buildMemberCatalog,
  mutateGraphPorts,
  extractNodeConclusion,
  extractNodeArtifact,
  resolveEffectiveGraphNode,
  applyReplyBoardAndEvents,
  claimFiles,
  releaseFiles,
  pushEvent,
  memberCustomInput,
  publicMemberCustom,
  memberAllowsTool,
  memberConfirmKind,
  memberWriteViolation,
  memberRequestOptions
} from './node-graph-core.mjs';

const STORE = 'allde.blueprint.projects.v1';
const LIMIT = 24;
const MAX_NODE_MESSAGES = 60;
// Match ChatSessionStatus in allde-chat-taskbar-badge.mjs (0 Failed, 1 Completed, 2 InProgress, 3 NeedsInput).
export const BLUEPRINT_STATUS_FAILED = 0;
export const BLUEPRINT_STATUS_COMPLETED = 1;
export const BLUEPRINT_STATUS_IN_PROGRESS = 2;
export const BLUEPRINT_STATUS_NEEDS_INPUT = 3;

const text = (s, max = 4000) => typeof s === 'string' ? s.trim().slice(0, max) : '';
const must = (condition, reason) => { if (!condition) throw new Error(reason); };

const ROLES = {
  think: ['需求设计', '通过提问厘清目标、限制和验收条件，最终输出可交接的设计文档。只读，不实施。'],
  plan: ['架构规划', '分析目标并给出可独立交付的分工与依赖，等待用户确认。'],
  direct: ['通用助手', '按用户的目标直接完成工作，说明实际产物和未完成项。'],
  integrate: ['集成交付', '核对各节点交付与目标，处理必要的衔接，汇总实际产物、依据与遗留风险。']
};

const PLAN_PROTOCOL = `如果需求仍有关键分歧需要用户拍板，请先调用 bridge_ask_user 提问确认；当信息明确、可以给出分工方案时，只做规划不执行代码，最终回复仅返回一个 JSON 对象（不要代码围栏）：
{"summary":"总体方案及验收标准","tasks":[{"name":"岗位名","task":"具体任务、文件边界和交付物","after":[],"readOnly":false}]}
给出 1 至 6 个真实工作节点。after 是所依赖的前序工作节点编号数组，从 1 起算；并行任务用 []。调研、审阅节点 readOnly 为 true，编码实施节点 readOnly 为 false。不要添加规划者和集成者，蓝图会自动补上。`;

function newMsgId() {
  return 'm_' + randomUUID();
}

function normalizeMessage(m) {
  if (!m || typeof m !== 'object') return null;
  return {
    id: typeof m.id === 'string' && m.id ? m.id : newMsgId(),
    role: ['user', 'assistant', 'partial', 'qa'].includes(m.role) ? m.role : 'assistant',
    content: typeof m.content === 'string' ? m.content : '',
    at: typeof m.at === 'number' ? m.at : 0,
    ...(m.fromAi && typeof m.fromAi === 'object' ? { fromAi: m.fromAi } : {})
  };
}

function node(kind, name, task, deps = [], readOnly = false) {
  const { tools: _unusedCustomTools, ...emptyCustom } = publicMemberCustom({});
  return {
    id: randomUUID(),
    kind,
    name,
    task,
    deps,
    readOnly,
    enabled: true,
    skipped: false,
    allowSubagents: false,
    maxSubagents: 3,
    state: 'ready',
    requestCount: 0,
    messages: [],
    files: [],
    tools: [],
    allowedTools: null,
    ...emptyCustom
  };
}

function planFrom(answer) {
  const start = answer.indexOf('{'), end = answer.lastIndexOf('}');
  must(start >= 0 && end > start, '规划未返回有效的 JSON 分工结构。');
  let obj;
  try { obj = JSON.parse(answer.slice(start, end + 1)); } catch {}
  must(Array.isArray(obj?.tasks) && obj.tasks.length >= 1 && obj.tasks.length <= 6, '规划未返回 1–6 项有效分工。可补充要求后重试。');
  const work = [];
  for (const item of obj.tasks) {
    const name = text(item?.name, 36), task = text(item?.task, 2000), after = item?.after ?? [];
    must(name && task && Array.isArray(after) && after.every(i => Number.isInteger(i) && i > 0 && i <= work.length), '分工缺少任务或存在无效依赖，请重新规划。');
    work.push(node('expert', name, task, [...new Set(after)].map(i => work[i - 1].id), item.readOnly === true));
  }
  return { summary: text(obj.summary, 4000), work };
}

function formatPlanMarkdown(summary, work) {
  const lines = [];
  if (summary) lines.push(summary);
  else lines.push('已根据目标拟定蓝图节点分工：');
  lines.push('', '### 节点分工');
  work.forEach((w, idx) => {
    const modeTag = w.readOnly ? '只读' : '读写';
    lines.push(`${idx + 1}. **${w.name}**（${modeTag}）：${w.task}`);
  });
  lines.push('', '> 请在左侧画布核对各节点职责与依赖连线，确认无误后点击右上角 **「确认分工并执行」**；如需调整，可直接在下方继续对话修改规划。');
  return lines.join('\n');
}

const inside = (dir, file) => {
  const rel = path.relative(dir, file);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
};

function directoryPolicy(root) {
  const c = vscode.workspace.getConfiguration('allde');
  const folders = globalThis.__ocBridgeWs?.summary?.()?.list || (vscode.workspace.workspaceFolders || []).map(f => ({ path: f.uri.fsPath }));
  const parents = folders.filter(f => inside(f.path, root));
  const workspace = parents.some(f => {
    try { return !f.readOnly && inside(fs.realpathSync(f.path), fs.realpathSync(root)); }
    catch { return false; }
  });
  const scopes = [c.get('chat.fileScope', 'workspace'), c.get('collab.fileScope', 'device')];
  const locked = !vscode.workspace.isTrusted || c.get('chat.permissionMode') === 'readonly' || scopes.includes('readonly') || parents.some(f => f.readOnly);
  const scope = locked || !workspace ? 'readonly' : 'workspace';
  return { scope, workspace, readOnly: scope === 'readonly' };
}

function personaOptions(service) {
  const settings = service.read();
  const library = (settings.personaLibrary || []).map(({ id, name }) => ({ id, name }));
  const active = library.find(p => p.id === settings.personaSelection?.chat);
  return { library, defaultId: active?.id || '' };
}

function saveChatContext(store, id, payload, nodeId, messageId) {
  if (!payload || (!payload.images?.length && !payload.promptBlock)) return [];
  const attId = randomUUID();
  const file = path.join(store.teamAttDir(id), attId + '.chat.json');
  fs.writeFileSync(file, JSON.stringify(payload), { flag: 'wx', mode: 0o600 });
  return [{ id: attId, kind: 'chat', path: file, name: payload.names?.join('、') || 'Chat 上下文', nodeId, messageId }];
}

// Skipping an unstarted task forwards its prerequisites, not a fabricated result.
function prerequisites(p, n) {
  const ids = new Set(n.deps);
  for (const id of ids) {
    const parent = p.nodes.find(x => x.id === id);
    if (parent?.skipped) for (const dep of parent.deps) ids.add(dep);
  }
  return p.nodes.filter(x => !x.skipped && ids.has(x.id));
}

function buildNodeInstructions(p, n, { readOnly, expectPlanJson, promptLayer = '', effectiveRoot = '' }) {
  const upstream = prerequisites(p, n).map(x => ({
    role: x.name,
    status: x.state,
    result: (x.lastAnswer || x.messages?.filter(m => m.role === 'assistant').at(-1)?.content || '').slice(-4000),
    files: (x.files || []).map(f => f.relPath)
  }));
  const safeTask = String(n.task || '').replaceAll('@', '＠');
  const safeGoal = String(p.goal || '').replaceAll('@', '＠');
  const rootDir = effectiveRoot || p.root;
  const lines = [
    '<blueprint_node_context>',
    '你正在 AllDe「蓝图」的节点对话中直接与用户协作。界面使用无过程干扰的纯净对话视图（工具调用与步骤不会刷屏显示，请确保最终回复清晰完整地交代结论、产物或后续建议）。',
    `- 蓝图总目标：${safeGoal}`,
    `- 当前节点岗位：${n.name}`,
    `- 当前节点职责：${safeTask}`,
    `- 绑定项目目录：${rootDir}（所有文件读写与终端命令均以此目录为根，不要修改目录外的无关文件）`
  ];
  if (readOnly) {
    lines.push('- 权限边界：当前节点为只读节点，只允许读取分析、提问确认或输出方案文档，禁止修改文件或运行写操作命令。');
  }
  if (upstream.length) {
    lines.push(`- 上游前置节点交付参考：\n${JSON.stringify(upstream).replaceAll('@', '＠')}`);
  }
  if (promptLayer && promptLayer.trim()) {
    lines.push(String(promptLayer).trim().replaceAll('@', '＠'));
  }
  if (expectPlanJson) {
    lines.push(`<blueprint_plan_protocol>\n${PLAN_PROTOCOL}\n</blueprint_plan_protocol>`);
  }
  lines.push('</blueprint_node_context>');
  return lines.join('\n');
}

export function computeBlueprintSessionState({ current, pending = [], storageError = '', rootAvailable = true, liveReviewIds = null } = {}) {
  if (!current?.id || !Array.isArray(current.nodes)) return null;
  const activeNodes = current.nodes.filter(n => !n.skipped);
  const planReview = Boolean(current.review && current.nodes.some(n => !n.skipped && n.kind === 'plan' && n.state === 'done'));
  let phase;
  let status;
  if (pending.length) {
    phase = pending.some(q => q?.kind === 'question') ? 'ask' : 'confirm';
    status = BLUEPRINT_STATUS_NEEDS_INPUT;
  } else if (planReview) {
    phase = 'review';
    status = liveReviewIds?.has?.(current.id) ? BLUEPRINT_STATUS_NEEDS_INPUT : undefined;
  } else if (activeNodes.some(n => n.state === 'running')) {
    phase = 'running';
    status = BLUEPRINT_STATUS_IN_PROGRESS;
  } else if (activeNodes.some(n => n.state === 'stopping')) {
    phase = 'stopping';
    status = BLUEPRINT_STATUS_IN_PROGRESS;
  } else if (storageError) {
    phase = 'storage';
    status = BLUEPRINT_STATUS_FAILED;
  } else if (!rootAvailable) {
    phase = 'unavailable';
    status = BLUEPRINT_STATUS_FAILED;
  } else if (activeNodes.some(n => n.state === 'error')) {
    phase = 'error';
    status = BLUEPRINT_STATUS_FAILED;
  } else if (activeNodes.length && activeNodes.every(n => n.state === 'done')) {
    phase = 'done';
    status = BLUEPRINT_STATUS_COMPLETED;
  } else {
    if (activeNodes.some(n => n.state === 'paused')) phase = 'paused';
    else if (activeNodes.some(n => n.state === 'ready')) phase = 'ready';
    else phase = 'skipped';
    if (phase === 'ready' && current.lastOutcome === 'done' && Number(current.lastRequestEnded) > 0) {
      status = BLUEPRINT_STATUS_COMPLETED;
    }
  }
  const runSeq = Number(current.runSeq) || 0;
  return {
    resource: `allde-blueprint://project/${current.id}`,
    id: current.id,
    label: text(current.goal, 80) || '蓝图',
    phase,
    status,
    timing: {
      created: Number(current.created) || 0,
      lastRequestStarted: Number(current.lastRequestStarted) || 0,
      lastRequestEnded: Number(current.lastRequestEnded) || 0
    },
    lastRequestId: `${current.id}:${runSeq}:${phase}:${status ?? ''}`
  };
}

export function createBlueprint({ context, bridge, service, output, workspaceRootPath, modelOptions, notify, onStatusChange, panelOpen: initialPanelOpen = true }) {
  const projects = context.workspaceState.get(STORE, []).filter(p => p?.id && Array.isArray(p.nodes));
  const active = new Map();
  const pendingPeerByNodeKey = new Map();
  const liveReviewIds = new Set();
  const attachmentStore = createCollabAttachmentStore(path.join((context.storageUri || context.globalStorageUri).fsPath, 'blueprint'));
  const picked = new Set(projects.filter(p => p.pickedRoot).map(p => p.root));
  let current = projects[0] || null, auto = false, revision = 0, timer, disposed = false, storageError = '';
  let panelOpen = initialPanelOpen !== false, lastStatusSig = '';

  // Restoring a window is never consent to repeat a turn, particularly a write.
  for (const p of projects) {
    const validIds = new Set((p.nodes || []).map(x => x.id));
    p.ports = loadPortsState(p.ports || {});
    p.peers = cleanPeerEdges(p.peers || [], validIds);
    p.positions = cleanNodePositions(p.positions || {}, validIds);
    p.groups = cleanGraphGroups(p.groups || [], p.positions);
    p.collapsed = cleanCollapsedIds(p.collapsed || []);
    for (const n of p.nodes) {
      n.messages = Array.isArray(n.messages) ? n.messages.map(normalizeMessage).filter(Boolean) : [];
      n.files = Array.isArray(n.files) ? n.files : [];
      if (Array.isArray(n.tools) && n.tools.length && n.tools.every(t => typeof t === 'string')) {
        n.allowedTools = n.tools;
        n.tools = [];
      } else {
        n.tools = Array.isArray(n.tools) ? n.tools.filter(t => t && typeof t === 'object').map(t => ({ ...t, running: false })) : [];
        n.allowedTools = Array.isArray(n.allowedTools) ? n.allowedTools : null;
      }
      n.requestCount = Number(n.requestCount) || n.messages.filter(m => m.role === 'user').length || ((n.messages.length || n.lastAnswer) ? 1 : 0);
      n.skipped = n.skipped === true || n.enabled === false;
      n.enabled = !n.skipped;
      n.allowSubagents = n.allowSubagents === true;
      n.maxSubagents = Number.isInteger(n.maxSubagents) ? Math.max(1, Math.min(16, n.maxSubagents)) : 3;
      for (const k of MEMBER_CUSTOM_KEYS) if (k !== 'tools' && n[k] === undefined) n[k] = null;
      delete n.needsInput;
      delete n.pendingKind;
      delete n.parkedQuestion;
      delete n.queued;
      if (['running', 'stopping'].includes(n.state)) { n.state = 'paused'; n.error = ''; }
    }
  }

  const nodeKey = (p, n) => `${p.id}:${n.id}`;

  function sessionFilePath(projectId, nId) {
    return path.join(attachmentStore.teamAttDir(projectId), `node-${nId}.chat-session.json`);
  }

  function synthesizeSessionDataFromMessages(p, n) {
    const msgs = Array.isArray(n?.messages) ? n.messages.filter(m => m && typeof m.content === 'string' && m.content.trim()) : [];
    const fallbackReply = text(n?.lastAnswer || '', 24000);
    if (!msgs.length && !fallbackReply) return undefined;
    const isFirstNode = p?.nodes?.[0]?.id === n?.id;
    const defaultPrompt = text(isFirstNode ? (p?.goal || n?.task) : (n?.task || p?.goal), 8000) || '执行当前节点任务';
    const baseTime = Number(n?.started) || Number(p?.created) || Date.now();
    const turns = [];
    for (const m of msgs) {
      const content = m.content.trim();
      const at = Number(m.at) > 0 ? Number(m.at) : baseTime;
      if (m.role === 'user') {
        turns.push({
          requestId: typeof m.id === 'string' && m.id ? m.id : ('req_' + randomUUID()),
          message: content,
          fromAi: m.fromAi && typeof m.fromAi === 'object' ? m.fromAi : null,
          timestamp: at,
          replyParts: [],
          completedAt: at,
          isPartial: false
        });
      } else {
        let cur = turns.at(-1);
        if (!cur) {
          cur = {
            requestId: 'req_' + randomUUID(),
            message: defaultPrompt,
            timestamp: baseTime,
            replyParts: [],
            completedAt: at,
            isPartial: false
          };
          turns.push(cur);
        }
        cur.replyParts.push(content);
        if (at > cur.completedAt) cur.completedAt = at;
        if (m.role === 'partial') cur.isPartial = true;
      }
    }
    if (!turns.length && fallbackReply) {
      turns.push({
        requestId: 'req_' + randomUUID(),
        message: defaultPrompt,
        timestamp: baseTime,
        replyParts: [fallbackReply],
        completedAt: baseTime + (Number(n?.elapsed) || 1000),
        isPartial: n?.state === 'paused'
      });
    } else if (turns.length && !turns.at(-1).replyParts.length && fallbackReply) {
      turns.at(-1).replyParts.push(fallbackReply);
    }
    if (!turns.length) return undefined;
    const requests = turns.map((t, idx) => {
      const replyText = t.replyParts.filter(Boolean).join('\n\n');
      const isLast = idx === turns.length - 1;
      const elapsedMs = isLast && Number(n?.elapsed) > 0 ? Number(n.elapsed) : Math.max(0, (t.completedAt || t.timestamp) - t.timestamp);
      const completedAt = Math.max(t.completedAt || t.timestamp, t.timestamp + elapsedMs);
      const responseErrorDetails = isLast && n?.state === 'error' && n?.error ? { message: String(n.error) } : undefined;
      return {
        requestId: t.requestId,
        message: t.message,
        variableData: {
          variables: t.fromAi ? [{
            kind: 'generic',
            id: 'allde-ai-peer:' + t.requestId,
            name: `来自 AI · ${t.fromAi.surfaceLabel || 'AI'} · ${t.fromAi.name || 'AllDe AI'}`,
            value: JSON.stringify(t.fromAi)
          }] : []
        },
        response: replyText ? [{ value: replyText, isTrusted: false }] : [],
        timestamp: t.timestamp,
        responseTimestamp: t.timestamp,
        ...(responseErrorDetails ? { responseErrorDetails } : {}),
        modelState: {
          value: responseErrorDetails ? 3 : (isLast && t.isPartial && n?.state === 'paused' ? 2 : 1),
          completedAt
        }
      };
    });
    return JSON.stringify({
      version: 3,
      sessionId: randomUUID(),
      creationDate: Number(p?.created) || baseTime,
      initialLocation: 'panel',
      responderUsername: 'AllDe',
      requests
    });
  }

  function readNodeSessionData(p, n) {
    if (!p?.id || !n?.id) return undefined;
    try {
      const fp = sessionFilePath(p.id, n.id);
      if (fs.existsSync(fp)) {
        const raw = fs.readFileSync(fp, 'utf8');
        if (raw && raw.trim()) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.requests) && parsed.requests.length > 0) {
            return raw;
          }
        }
      }
    } catch {}
    return synthesizeSessionDataFromMessages(p, n);
  }

  function writeNodeSessionRaw(p, n, raw) {
    if (!p?.id || !n?.id || typeof raw !== 'string' || raw.length <= 2) return;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.requests) || parsed.requests.length === 0) return;
      const fp = sessionFilePath(p.id, n.id);
      fs.writeFileSync(fp, raw, { mode: 0o600 });
    } catch (err) {
      output?.appendLine?.(`[blueprint] write session failed: ${err?.message || err}`);
    }
  }

  async function persistNodeSessionData(p, n) {
    try {
      const raw = await bridge.blueprintChat?.nodeSession?.({ op: 'export', key: nodeKey(p, n) });
      if (typeof raw === 'string' && raw.length > 2) {
        writeNodeSessionRaw(p, n, raw);
      }
    } catch (err) {
      output?.appendLine?.(`[blueprint] persist session failed: ${err?.message || err}`);
    }
  }

  async function removeNodeSessionData(projectId, nId) {
    const key = `${projectId}:${nId}`;
    try { await bridge.blueprintChat?.nodeSession?.({ op: 'dispose', key }); } catch {}
    try { await fs.promises.unlink(sessionFilePath(projectId, nId)); } catch {}
  }

  function pendingForProject(p) {
    if (!p) return [];
    const out = [];
    for (const n of p.nodes) {
      if (!n.skipped && n.needsInput) {
        out.push({
          id: `chat:${n.id}`,
          channel: n.id,
          kind: n.pendingKind === 'confirm' ? 'confirm' : 'question',
          title: `${n.name} 等待确认`
        });
      }
    }
    return out;
  }
  const pending = () => pendingForProject(current);

  const rootNow = () => workspaceRootPath() || homedir();
  const normRootKey = (p) => {
    try {
      const r = path.resolve(String(p || ''));
      return process.platform === 'win32' ? r.toLowerCase() : r;
    } catch {
      return String(p || '');
    }
  };
  const roots = () => new Set([rootNow(), ...(vscode.workspace.workspaceFolders || []).map(f => f.uri.fsPath), homedir(), ...picked].filter(Boolean).map(normRootKey));
  function hasRoot(root) {
    try { return Boolean(root) && roots().has(normRootKey(root)) && path.isAbsolute(root) && fs.statSync(root).isDirectory(); }
    catch { return false; }
  }
  function checkRoot(root) {
    must(vscode.workspace.isTrusted, '请先信任当前工作区。');
    must(hasRoot(root), '请先打开或切回这张蓝图绑定的本地文件夹。');
    service.requireCollaboration();
  }

  const findIn = (p, id) => p?.nodes.find(n => n.id === id);
  const find = id => findIn(current, id);
  const readyIn = (p, n) => !n.skipped && n.enabled !== false && n.deps.every(id => findIn(p, id)) && prerequisites(p, n).every(x => x.state === 'done');
  const ready = n => readyIn(current, n);
  const effectiveIn = (p, n) => resolveEffectiveGraphNode(n, p?.ports, { members: p?.nodes || [], peers: p?.peers || [], root: p?.root || '' });
  const readsIn = (p, n) => {
    const eff = effectiveIn(p, n).node || n;
    const toolsReadOnly = Array.isArray(eff.tools) && !eff.tools.includes('write') && !eff.tools.includes('command');
    return Boolean(n.readOnly || p.readOnly || toolsReadOnly || (n.chat || p.chat)?.permissions?.mode === 'readonly' || directoryPolicy(p.root).readOnly);
  };
  const reads = n => readsIn(current, n);
  const availableIn = (p, n) => !active.size || (readsIn(p, n) && active.size < 2 && [...active.values()].every(v => v.readOnly));

  function mcpServersForCatalog() {
    try {
      return (bridge.externalMcpHealth?.() || [])
        .map(h => ({ id: String(h.id), state: h.state || '' }))
        .filter(h => /^[a-z0-9_-]{1,64}$/i.test(h.id));
    } catch {
      return [];
    }
  }

  function nodeSessionConfig(p, n) {
    const ro = readsIn(p, n);
    const eff = effectiveIn(p, n).node || n;
    const baseCfg = (n.chat || p.chat)?.config;
    const persona = eff.personaId === '__none__'
      ? ''
      : (eff.personaId || baseCfg?.persona || p.personaId || '');
    return {
      perm: {
        mode: ro ? 'readonly' : (baseCfg?.perm?.mode || 'ask'),
        sandbox: baseCfg?.perm?.sandbox
      },
      persona
    };
  }

  function emptyPromptForNode(p, n) {
    if (!p || !n) return '';
    const hasHistory = (Number(n.requestCount) || 0) > 0 || (n.messages && n.messages.length > 0);
    if (n.state === 'paused' && hasHistory) return '继续';
    if (!hasHistory) return p.nodes.length === 1 ? p.goal : n.task;
    return '';
  }

  function canStartEmptyForNode(p, n) {
    if (!p || !n || active.has(n.id) || n.skipped) return false;
    if (p.review && n.kind !== 'plan') return false;
    const prompt = emptyPromptForNode(p, n);
    if (!prompt) return false;
    if (n.state === 'paused' || n.state === 'error') return true;
    return n.state === 'ready' && readyIn(p, n);
  }

  function composerPlaceholder(p, n) {
    if (!n) return '描述蓝图目标，或添加上下文…';
    if (active.has(n.id)) return '输入补充消息（可停止重发、排队或插话引导）…';
    if (p?.review && n.kind !== 'plan') return '确认上方分工后执行，也可直接发消息与节点对话…';
    if (n.state === 'paused') return '输入消息继续，或直接点击发送按钮恢复…';
    if (!((Number(n.requestCount) || 0) > 0 || n.messages?.length)) return '直接点击发送启动本节点，或输入补充要求…';
    return '输入消息、@引用上下文…';
  }

  function getStatusSnapshot() {
    if (disposed) return { panelOpen: false, session: null };
    if (!panelOpen && !active.size) return { panelOpen: false, session: null };
    return {
      panelOpen,
      session: computeBlueprintSessionState({
        current,
        pending: pending(),
        storageError,
        rootAvailable: !current || !!hasRoot(current.root),
        liveReviewIds
      })
    };
  }

  function syncStatus(force = false) {
    if (typeof onStatusChange !== 'function') return;
    const payload = getStatusSnapshot();
    const sig = JSON.stringify(payload);
    if (!force && sig === lastStatusSig) return;
    lastStatusSig = sig;
    Promise.resolve(onStatusChange(payload)).catch(() => {});
  }

  function setPanelOpen(open) {
    const next = open === true;
    if (panelOpen === next) { syncStatus(); return; }
    panelOpen = next;
    syncStatus(true);
  }

  const displayNodeFor = p => ({ chat, lastAnswer, pendingKind, ...item }) => {
    const resolved = effectiveIn(p, item);
    return {
      ...item,
      enabled: !item.skipped && item.enabled !== false,
      permission: chat?.permissions?.mode,
      effectiveModel: resolved.node?.model || item.model || p.model,
      effectiveRoot: resolved.effectiveRoot || p.root
    };
  };
  const displayProject = ({ chat, ports, ...item }) => ({
    ...item,
    permission: chat?.permissions?.mode,
    ports: portsSnapshot(
      ports || loadPortsState({}),
      item.nodes || [],
      null,
      null,
      { resolveConclusion: extractNodeConclusion, resolveArtifact: extractNodeArtifact }
    ),
    peers: item.peers || [],
    groups: item.groups || [],
    collapsed: item.collapsed || [],
    positions: item.positions || {}
  });
  const snapshot = () => ({
    revision,
    current: current && {
      ...displayProject(current),
      nodes: current.nodes.map(displayNodeFor(current)),
      attachments: (current.attachments || []).filter(a => !a.nodeId).map(({ name }) => ({ name }))
    },
    auto,
    pending: pending(),
    permission: directoryPolicy(current?.root || rootNow()).readOnly ? 'readonly' : current?.chat?.permissions?.mode || 'ask',
    root: rootNow(),
    storageError,
    rootAvailable: !current || !!hasRoot(current.root),
    memberCatalog: buildMemberCatalog(mcpServersForCatalog()),
    personaLibrary: (() => { try { return personaOptions(service).library; } catch { return []; } })(),
    recent: projects.map(({ id, goal, root, updated }) => ({ id, goal: goal.slice(0, 60), root, updated }))
  });

  function publish(save = false) {
    if (disposed) return;
    revision++;
    if (save && current) {
      current.updated = Date.now();
      const data = projects.map(p => ({
        ...p,
        nodes: p.nodes.map(({ stream, needsInput, pendingKind, ...n }) => n)
      }));
      Promise.resolve(context.workspaceState.update(STORE, data)).then(() => {
        if (storageError) { storageError = ''; publish(); }
      }, err => {
        storageError = '未能保存蓝图：' + String(err?.message || err);
        if (current) {
          current.runSeq = (Number(current.runSeq) || 0) + 1;
          current.lastRequestEnded = Date.now();
        }
        publish();
      });
    }
    syncStatus();
    if (!timer) timer = setTimeout(() => {
      timer = undefined;
      if (!disposed) Promise.resolve(notify(snapshot())).catch(() => {});
    }, 80);
  }

  function invalidateDownstreamFor(p, n) {
    if (n.kind === 'plan' && p.review) {
      const removed = p.nodes.filter(x => x.id !== n.id);
      p.nodes = [n];
      p.review = false;
      liveReviewIds.delete(p.id);
      for (const rem of removed) void removeNodeSessionData(p.id, rem.id);
      return;
    }
    const dirty = new Set([n.id]);
    for (const x of p.nodes) if (x.deps.some(d => dirty.has(d))) {
      dirty.add(x.id);
      if (!active.has(x.id) && x.state === 'done') {
        x.state = 'ready';
        x.error = '';
      }
    }
  }

  function findByNodeKey(key) {
    const idx = String(key || '').indexOf(':');
    if (idx <= 0) return null;
    const pId = key.slice(0, idx), nId = key.slice(idx + 1);
    const p = projects.find(item => item.id === pId);
    const n = p?.nodes.find(item => item.id === nId);
    return p && n ? { p, n } : null;
  }

  async function startNodeViaChat(p, n, { prompt, fromGoalResource, modelConfig, peerMeta, waitForReply } = {}) {
    checkRoot(p.root);
    bridge.blueprintChat?.setNodeTurnHooks?.({
      beginTurn: beginNodeTurn,
      onStateChange: onNodeSessionState
    });
    const sendPrompt = text(prompt || emptyPromptForNode(p, n), 16000);
    must(sendPrompt, '节点任务内容为空。');
    const serializedData = readNodeSessionData(p, n);
    const eff = effectiveIn(p, n).node || n;
    const targetModel = eff.model || n.model || p.model;
    const sameAsProject = !targetModel || (targetModel.vendor === p.model?.vendor && targetModel.id === p.model?.id);
    const k = nodeKey(p, n);
    if (peerMeta && typeof peerMeta === 'object') {
      pendingPeerByNodeKey.set(k, peerMeta);
    }
    return await bridge.blueprintChat?.nodeSession?.({
      op: 'send',
      key: k,
      root: p.root,
      config: nodeSessionConfig(p, n),
      model: targetModel,
      modelConfig: modelConfig || eff.modelConfig || n.modelConfig || n.chat?.modelConfig || (sameAsProject ? p.chat?.modelConfig : undefined),
      prompt: sendPrompt,
      fromGoalResource,
      serializedData,
      peerMeta,
      waitForReply: Boolean(waitForReply)
    });
  }

  function scheduleAutoNodes() {
    if (!auto || disposed || !current) return;
    let launched = false;
    for (const n of current.nodes) {
      if (!auto || active.has(n.id) || n.state !== 'ready' || !readyIn(current, n) || !availableIn(current, n)) continue;
      launched = true;
      void startNodeViaChat(current, n, { prompt: emptyPromptForNode(current, n) || n.task }).catch(err => {
        auto = false;
        n.state = 'error';
        n.error = text(String(err?.message || err), 1400);
        publish(true);
      });
    }
    if (!launched && !active.size) {
      auto = false;
      publish();
    }
  }

  function beginNodeTurn(key, { request }) {
    must(!disposed, '蓝图已关闭。');
    const found = findByNodeKey(key);
    must(found, '未找到对应的蓝图节点。');
    const { p, n } = found;
    checkRoot(p.root);
    if (n.skipped) { n.skipped = false; n.enabled = true; }
    if (p.review && n.kind !== 'plan') {
      p.review = false;
      liveReviewIds.delete(p.id);
    }
    if (request?.model?.vendor && request?.model?.id) {
      const m = { vendor: request.model.vendor, id: request.model.id, name: request.model.name || request.model.id };
      const prev = n.model || p.model;
      if (prev && (prev.vendor !== m.vendor || prev.id !== m.id)) delete n.modelConfig;
      if (m.vendor !== p.model.vendor || m.id !== p.model.id) n.model = m;
      else delete n.model;
    }
    if (request?.modelConfiguration && typeof request.modelConfiguration === 'object' && !Array.isArray(request.modelConfiguration)) {
      n.modelConfig = { ...request.modelConfiguration };
    }
    invalidateDownstreamFor(p, n);

    const { node: effNode, promptLayer, effectiveRoot } = effectiveIn(p, n);
    const safeEffRoot = effectiveRoot && inside(p.root, effectiveRoot) ? effectiveRoot : p.root;
    const readOnly = readsIn(p, n);
    const now = Date.now();
    active.set(n.id, { projectId: p.id, readOnly, started: now });
    p.runSeq = (Number(p.runSeq) || 0) + 1;
    p.lastRequestStarted = now;
    p.lastOutcome = 'running';
    liveReviewIds.delete(p.id);

    n.state = 'running';
    n.started = now;
    n.error = '';
    n.stream = '';
    n.tools = [];
    n.usage = null;
    n.pendingKind = '';
    n.requestCount = (Number(n.requestCount) || 0) + 1;

    const userText = text(request?.prompt, 4000);
    const peerFromPending = pendingPeerByNodeKey.get(key) || null;
    if (peerFromPending) pendingPeerByNodeKey.delete(key);
    if (userText) {
      n.messages = [...(n.messages || []), {
        id: newMsgId(),
        role: 'user',
        content: userText,
        at: now,
        ...(peerFromPending ? { fromAi: peerFromPending } : {})
      }].slice(-MAX_NODE_MESSAGES);
    }
    publish(true);

    const expectPlanJson = n.kind === 'plan' && (p.nodes.length === 1 || p.review);
    const liveTools = new Map();
    const roundFiles = new Map();
    let planApplied = false;

    const recordFile = (absOrRel, action = '更新', added, removed) => {
      if (typeof absOrRel !== 'string' || !absOrRel.trim()) return;
      const abs = path.isAbsolute(absOrRel) ? absOrRel : path.resolve(p.root, absOrRel);
      const rel = path.relative(p.root, abs);
      if (!rel || rel === '..' || path.isAbsolute(rel) || rel.startsWith('..' + path.sep)) return;
      roundFiles.set(abs, { path: abs, relPath: rel.replace(/\\/g, '/'), action, added, removed });
    };

    const resolvedPersonaId = effNode?.personaId === '__none__' ? '' : (effNode?.personaId || p.personaId || '');
    const personaOverride = effNode?.personaId === '__none__'
      ? ''
      : (effNode?.personaId ? (personaOptions(service).library.find(item => item.id === effNode.personaId)?.prompt || '') : undefined);
    const resolvedModelConfig = effNode?.modelConfig || memberRequestOptions(effNode) || undefined;

    return {
      nodeKey: key,
      projectId: p.id,
      nodeId: n.id,
      root: p.root,
      effectiveRoot: safeEffRoot,
      readOnly,
      expectPlanJson,
      personaId: resolvedPersonaId,
      personaOverride,
      effectiveModel: effNode?.model || n.model || p.model,
      modelConfig: resolvedModelConfig,
      subagentOpts: !readOnly && effNode?.allowSubagents === true
        ? { enabled: true, maxActive: Number(effNode.maxSubagents) || 3 }
        : (effNode?.allowSubagents === false ? { enabled: false } : undefined),
      allowTool: Array.isArray(effNode?.tools) ? (name => memberAllowsTool(effNode, name)) : null,
      confirmKind: Array.isArray(effNode?.confirm) && effNode.confirm.length ? ((name, args) => memberConfirmKind(effNode, name, args)) : null,
      checkWritePatch: effNode?.writeScope?.length ? ((name, args, rootDir) => memberWriteViolation(effNode, name, args, rootDir || safeEffRoot)) : null,
      instructions: buildNodeInstructions(p, n, { readOnly, expectPlanJson, promptLayer, effectiveRoot: safeEffRoot }),
      onStreamText(accum) {
        if (!expectPlanJson) {
          n.stream = text(accum, 12000);
          publish();
        }
      },
      onTrace(item) {
        if (!item || typeof item !== 'object') return;
        const d = item.data && typeof item.data === 'object' ? item.data : item;
        if (item.type === 'usage') {
          n.usage = { input: d.input ?? d.promptTokens, output: d.output ?? d.completionTokens };
          publish();
          return;
        }
        if (item.type === 'tool_call') {
          const id = String(d.id || d.call_id || randomUUID());
          const name = text(d.name, 90) || 'tool';
          if (name === 'bridge_ask_user' || name === 'vscode_askQuestions') {
            n.pendingKind = 'question';
          }
          const args = d.arguments && typeof d.arguments === 'object' ? d.arguments : d.raw_input && typeof d.raw_input === 'object' ? d.raw_input : {};
          if (name === 'apply_patch' && typeof args.patch === 'string') {
            try {
              const conflicts = claimFiles(effNode, args, safeEffRoot);
              if (conflicts?.length && p.ports) {
                pushEvent(p.ports, {
                  kind: 'conflict',
                  from: n.id,
                  to: conflicts[0].memberId || null,
                  text: conflicts.map(c => c.path).join('、')
                });
              }
            } catch {}
            for (const target of patchTargets(args.patch)) recordFile(target.path, target.action || '修改');
          } else if (name === 'present_files' && Array.isArray(args.files)) {
            for (const f of args.files) recordFile(typeof f === 'string' ? f : f?.path, '交付');
          }
          liveTools.set(id, { id, name, running: true, error: false, startedAt: Date.now() });
          n.tools = [...liveTools.values()].slice(-24).map(({ name: nm, running, error, ms }) => ({ name: nm, running, error, ms }));
          publish();
          return;
        }
        if (item.type === 'tool_result') {
          const id = String(d.id || d.call_id || '');
          const prev = liveTools.get(id);
          const isErr = Boolean(d.isError ?? d.is_error);
          const ms = typeof d.duration_ms === 'number' ? d.duration_ms : (prev ? Date.now() - prev.startedAt : undefined);
          if (prev) {
            prev.running = false;
            prev.error = isErr;
            prev.ms = ms;
          } else if (d.name) {
            liveTools.set(id || randomUUID(), { id, name: text(d.name, 90), running: false, error: isErr, ms });
          }
          n.tools = [...liveTools.values()].slice(-24).map(({ name: nm, running, error, ms: durMs }) => ({ name: nm, running, error, ms: durMs }));
          publish();
        }
      },
      noteExtraChanges(items) {
        if (!Array.isArray(items)) return;
        for (const it of items) {
          recordFile(it?.absolutePath || it?.path, it?.action === 'added' ? '新增' : it?.action === 'deleted' ? '删除' : '修改', it?.added, it?.removed);
        }
      },
      transformPlanOutput(rawMarkdown, { canceled, hasError } = {}) {
        if (canceled || hasError) return { markdown: rawMarkdown };
        const trimmed = String(rawMarkdown || '').trim();
        const looksLikePlanJson = trimmed.includes('"tasks"') && trimmed.includes('{') && trimmed.includes('}');
        if (!looksLikePlanJson) {
          return { markdown: rawMarkdown };
        }
        try {
          const { summary, work } = planFrom(trimmed);
          for (const part of work) if (!part.deps.length) part.deps.push(n.id);
          const merge = node('integrate', ...ROLES.integrate, work.map(w => w.id));
          p.nodes = [n, ...work, merge];
          p.review = true;
          liveReviewIds.add(p.id);
          auto = false;
          planApplied = true;
          return { markdown: formatPlanMarkdown(summary, work) };
        } catch (err) {
          return { error: String(err?.message || err) };
        }
      },
      fallbackSummary() {
        if (roundFiles.size > 0) {
          return `已完成本轮处理（涉及 ${roundFiles.size} 个文件，可在上方「文件」标签页查看）。`;
        }
        if (liveTools.size > 0) {
          return '已完成本轮操作。';
        }
        return '';
      },
      async onFinish({ canceled, error, answer, model }) {
        if (model?.vendor && model?.id) {
          if (model.vendor !== p.model.vendor || model.id !== p.model.id) n.model = model;
          else delete n.model;
        }
        for (const t of liveTools.values()) t.running = false;
        n.tools = [...liveTools.values()].slice(-24).map(({ name: nm, running, error: errFlag, ms }) => ({ name: nm, running, error: errFlag, ms }));

        if (roundFiles.size) {
          const mergedFiles = new Map((n.files || []).map(f => [f.path, f]));
          for (const [fp, entry] of roundFiles) mergedFiles.set(fp, entry);
          n.files = [...mergedFiles.values()].slice(-40);
        }

        const cleanAnswer = text(answer, 12000);
        if (cleanAnswer) {
          n.lastAnswer = cleanAnswer;
          n.messages = [
            ...(n.messages || []),
            { id: newMsgId(), role: canceled ? 'partial' : 'assistant', content: cleanAnswer, at: Date.now() }
          ].slice(-MAX_NODE_MESSAGES);
        }
        try { releaseFiles(n.id); } catch {}
        if (!canceled && !error && cleanAnswer && p.ports) {
          const downstreamIds = p.nodes.filter(x => x.deps.includes(n.id)).map(x => x.id);
          applyReplyBoardAndEvents(p.ports, effNode, cleanAnswer, { fromId: n.id, deliverToIds: downstreamIds });
        }

        delete n.stream;
        n.needsInput = false;
        n.pendingKind = '';
        n.elapsed = Math.max(0, Date.now() - (n.started || Date.now()));
        active.delete(n.id);

        if (canceled) {
          auto = false;
          n.state = 'paused';
          n.error = '';
        } else if (error) {
          auto = false;
          n.state = 'error';
          n.error = text(error, 1400);
        } else if (n.kind === 'plan' && expectPlanJson && !planApplied) {
          // Conversational turn on plan node (e.g. Q&A before finalizing plan): keep ready/done without unlocking review prematurely
          n.state = p.nodes.length > 1 ? 'done' : 'paused';
          n.error = '';
        } else {
          n.state = 'done';
          n.error = '';
        }

        if (!active.size) {
          p.lastRequestEnded = Date.now();
          if (p.review && p.nodes.some(x => !x.skipped && x.kind === 'plan' && x.state === 'done')) p.lastOutcome = 'review';
          else if (n.state === 'error' || p.nodes.some(x => !x.skipped && x.state === 'error')) p.lastOutcome = 'error';
          else if (n.state === 'paused') p.lastOutcome = 'paused';
          else if (n.state === 'done') p.lastOutcome = 'done';
        }

        publish(true);
        // Export after ChatService finalizes response.modelState (beyond handleTurn's finally).
        setTimeout(() => { if (!disposed) void persistNodeSessionData(p, n); }, 40).unref?.();

        if (!disposed && !canceled && n.state === 'done' && auto && current?.id === p.id) {
          scheduleAutoNodes();
        }
      }
    };
  }

  function onNodeSessionState(info) {
    if (disposed || !info?.key) return;
    const found = findByNodeKey(info.key);
    if (!found) return;
    const { p, n } = found;
    let changed = false;
    const nextNeedsInput = !!info.needsInput;
    if (!!n.needsInput !== nextNeedsInput) {
      n.needsInput = nextNeedsInput;
      if (nextNeedsInput && !n.pendingKind) n.pendingKind = 'confirm';
      changed = true;
    }
    if (typeof info.requestCount === 'number' && info.requestCount > 0 && info.requestCount !== n.requestCount) {
      n.requestCount = info.requestCount;
      changed = true;
    }
    if (typeof info.serializedData === 'string' && info.serializedData.length > 2) {
      writeNodeSessionRaw(p, n, info.serializedData);
    }
    if (info.model?.vendor && info.model?.id && !active.has(n.id)) {
      const sameDefault = info.model.vendor === p.model.vendor && info.model.id === p.model.id;
      const prevKey = n.model ? `${n.model.vendor}:${n.model.id}` : '';
      const nextKey = sameDefault ? '' : `${info.model.vendor}:${info.model.id}`;
      if (prevKey !== nextKey) {
        if (sameDefault) delete n.model;
        else n.model = info.model;
        changed = true;
      }
    }
    if (changed) publish(false);
  }

  bridge.blueprintChat?.setNodeTurnHooks?.({
    beginTurn: beginNodeTurn,
    onStateChange: onNodeSessionState
  });

  function pause(id) {
    auto = false;
    if (!current) return;
    for (const [nId, job] of active) {
      if (id && nId !== id) continue;
      const target = findIn(projects.find(p => p.id === job.projectId), nId);
      if (target) target.state = 'stopping';
      void bridge.blueprintChat?.nodeSession?.({ op: 'cancel', key: `${job.projectId}:${nId}` });
    }
    publish();
  }

  function layoutInput({ id, nodeId, mode, box, focus }) {
    const input = bridge.blueprintChat;
    must(input, 'Chat 尚未就绪。');
    if (disposed || !box) return input.layout({});
    if (nodeId && (current?.id || '') !== id) return input.layout({});
    const n = nodeId ? find(nodeId) : null;
    if (nodeId && !n) return input.layout({});
    if (!nodeId && !['plan', 'direct', 'think'].includes(mode)) return input.layout({});
    const key = n ? nodeKey(current, n) : 'new:' + (id || 'home');
    const keep = projects.flatMap(p => p.nodes.map(item => nodeKey(p, item)));
    keep.push('new:' + (id || 'home'));
    return input.layout(
      {
        key,
        keep,
        box,
        action: nodeId || mode,
        focus: focus === true,
        root: n ? current.root : undefined,
        config: n ? nodeSessionConfig(current, n) : undefined,
        model: n ? (n.model || current.model) : undefined,
        canStartEmpty: n ? canStartEmptyForNode(current, n) : false,
        emptyPrompt: n ? emptyPromptForNode(current, n) : '',
        serializedData: n ? readNodeSessionData(current, n) : undefined,
        placeholder: composerPlaceholder(current, n)
      },
      async (data, bound) => {
        const valid = () => !disposed && bound() && !n;
        must(valid(), '蓝图输入已切换。');
        must(!active.size, '请先等待当前正在运行的蓝图节点完成或点击暂停。');
        must(data.prompt || data.payload.images.length || data.payload.promptBlock, '请填写蓝图目标或添加上下文。');
        const personaId = data.config.persona;
        must(!personaId || personaOptions(service).library.some(p => p.id === personaId), '所选人设已移除。');
        picked.add(data.root);
        const chat = {
          config: data.config,
          permissions: data.permissions,
          modelConfig: data.modelConfig,
          mcp: data.mcp,
          modeInstructions: data.modeInstructions,
          subagents: data.subagents
        };
        await handle(
          { op: 'create', id, mode, goal: data.prompt || '请分析所附上下文。', root: data.root, model: data.model, personaId },
          { chat, payload: data.payload, goalResource: data.goalResource }
        );
        return true;
      }
    );
  }

  async function creationModel(ref) {
    if (ref == null || ref === '') {
      try { return ocResolveFollowChatModel({ vendor: 'allde-follow-chat' }); }
      catch { throw new Error('Chat 暂无最近使用的模型，请选择模型。'); }
    }
    const { vendor, id } = typeof ref === 'string' ? { vendor: 'allde', id: ref } : ref;
    const model = (await modelOptions()).find(m => m.vendor === vendor && m.id === id);
    must(model?.id, '模型不可用，请重新选择。');
    return model;
  }

  function changeGraph(op, input) {
    const first = current.nodes[0], merge = current.nodes.find(n => n.kind === 'integrate');
    const work = current.nodes.filter(n => n.kind === 'expert');
    must(first.kind !== 'plan' || first.state === 'done', '请先完成规划。');
    const ids = input.ids;
    must(Array.isArray(ids) && ids.length && ids.length <= LIMIT && new Set(ids).size === ids.length && ids.every(id => find(id)?.kind === 'expert'), '请选择工作节点。');
    const changed = new Set(ids);
    let next = work.slice();
    if (op === 'skip') {
      must(typeof input.skipped === 'boolean' && ids.every(id => !find(id).started && find(id).state === 'ready'), '只能跳过或恢复未执行的节点。');
      next = work.map(n => changed.has(n.id) ? { ...n, skipped: input.skipped, enabled: !input.skipped } : n);
    } else if (op === 'duplicate') {
      must(current.nodes.length + ids.length <= LIMIT, `每张蓝图最多 ${LIMIT} 个节点。`);
      const copies = new Map();
      for (const n of work) if (changed.has(n.id)) {
        const deps = input.detached === true ? [] : n.deps.map(d => copies.get(d) || d);
        const copy = node('expert', text(n.name, 32) + ' 副本', n.task, deps, n.readOnly);
        for (const k of MEMBER_CUSTOM_KEYS) if (k !== 'tools' && n[k] != null) copy[k] = JSON.parse(JSON.stringify(n[k]));
        if (Array.isArray(n.allowedTools)) copy.allowedTools = [...n.allowedTools];
        copy.allowSubagents = n.allowSubagents === true;
        copy.maxSubagents = n.maxSubagents || 3;
        if (n.avatar) copy.avatar = n.avatar;
        if (n.model) copy.model = n.model;
        copies.set(n.id, copy.id); next.push(copy);
      }
    } else if (op === 'remove') {
      must(ids.every(id => !find(id).started && find(id).state === 'ready'), '有执行记录的节点不能直接删除。');
      for (const remId of ids) void removeNodeSessionData(current.id, remId);
      next = work.filter(n => !changed.has(n.id));
      must(!merge || next.length, '规划蓝图至少保留一个工作节点。');
      if (current.ports?.feeds) {
        current.ports.feeds = current.ports.feeds.filter(f => !changed.has(f.from) && !changed.has(f.to));
      }
      if (current.peers) {
        current.peers = current.peers.filter(e => !changed.has(e.from) && !changed.has(e.to));
      }
      if (current.positions) {
        for (const remId of ids) delete current.positions[remId];
      }
      next = next.map(n => {
        if (!n.deps.some(id => changed.has(id))) return n;
        must(n.state !== 'done', '已完成的节点仍依赖它。');
        const deps = n.deps.filter(id => !changed.has(id));
        return { ...n, deps: deps.length ? deps : [first.id] };
      });
    } else {
      next = work.map(n => {
        if (!changed.has(n.id)) return n;
        const deps = input.deps?.[n.id];
        must(n.state !== 'done' && Array.isArray(deps) && deps.length < LIMIT && deps.every(id => id !== n.id && find(id) && id !== merge?.id), '无效依赖或节点已完成。');
        return { ...n, deps: [...new Set(deps)] };
      });
    }
    must(!merge || next.some(n => !n.skipped), '请至少保留一个可执行的工作节点。');
    const ordered = [first], placed = new Set([first.id]);
    while (next.length) {
      const i = next.findIndex(n => n.deps.every(id => placed.has(id)));
      must(i >= 0, '不能形成循环依赖。');
      const [n] = next.splice(i, 1); ordered.push(n); placed.add(n.id);
    }
    const affected = new Set(ids);
    if (op !== 'duplicate') for (const n of ordered) if (n.deps.some(id => affected.has(id))) {
      must(n.state !== 'done', '下游已有完成记录，请先重置对应节点。'); affected.add(n.id);
    }
    if (merge) {
      must(merge.state !== 'done', '请先重置集成交付节点。');
      ordered.push({ ...merge, deps: ordered.slice(1).map(n => n.id) });
    }
    current.nodes = ordered;
  }

  async function handle(input, native) {
    const { op, id, nodeId } = input;
    if (op === 'open' || op === 'state') return snapshot();
    if (op === 'replay') {
      const p = projects.find(item => item.id === id);
      must(!disposed && p, '这条蓝图记录已不可用，请选择其他记录。');
      const nodes = p.nodes.map(({ id: nId, name, kind, task, state, skipped, started, elapsed,
        model, messages, tools, files, error }) => ({ id: nId, name, kind, task, state,
        skipped, started, elapsed, model, messages, tools, files, error }));
      return { revision, current: { id: p.id, goal: p.goal, model: p.model, nodes }, pending: pendingForProject(p) };
    }
    if (op === 'input') return layoutInput(input);
    const reqProjectId = typeof input.projectId === 'string' && input.projectId ? input.projectId : id;
    const checkCurrent = () => must(!disposed && (current?.id || '') === reqProjectId, '蓝图已切换，请刷新后再操作。');
    checkCurrent();
    const idle = () => must(!active.size, '先暂停当前蓝图，等待节点结束。');
    if (op === 'submitNode') {
      const n = find(nodeId);
      must(n, '请先选择节点。');
      return bridge.blueprintChat.submitNode(nodeKey(current, n));
    }
    if (op === 'create') {
      must(native, '请从蓝图的 Chat 输入框发送。');
      idle(); checkRoot(input.root);
      const goal = input.goal, kind = input.mode;
      must(goal && ['think', 'plan', 'direct'].includes(kind), '请填写目标并选择开始方式。');
      const model = input.model;
      const personaId = input.personaId || '';
      const projectId = 'bp_' + randomUUID();
      const attachments = saveChatContext(attachmentStore, projectId, native.payload);
      const first = node(kind, ...ROLES[kind], [], kind !== 'direct');
      const now = Date.now();
      current = {
        id: projectId,
        root: input.root,
        pickedRoot: picked.has(input.root),
        goal,
        model,
        nodes: [first],
        ports: loadPortsState({}),
        peers: [],
        groups: [],
        collapsed: [],
        positions: {},
        mode: kind,
        personaId,
        personaName: personaOptions(service).library.find(p => p.id === personaId)?.name,
        chat: native.chat,
        attachments,
        readOnly: native.chat.permissions.mode === 'readonly' || directoryPolicy(input.root).readOnly,
        review: false,
        created: now,
        lastRequestStarted: now,
        lastRequestEnded: 0,
        runSeq: 1,
        lastOutcome: 'running'
      };
      first.state = 'running';
      first.started = now;
      projects.unshift(current);
      const expired = projects.splice(8);
      try {
        await startNodeViaChat(current, first, {
          prompt: goal,
          fromGoalResource: native.goalResource,
          modelConfig: native.chat?.modelConfig
        });
      } catch (err) {
        first.state = 'error';
        first.error = text(String(err?.message || err), 1400);
        current.lastRequestEnded = Date.now();
        current.lastOutcome = 'error';
      }
      publish(true);
      for (const old of expired) {
        if (!/^bp_[a-f0-9-]{36}$/.test(old.id)) continue;
        for (const oldNode of old.nodes || []) {
          void removeNodeSessionData(old.id, oldNode.id);
        }
        const dir = attachmentStore.teamAttDir(old.id);
        for (const a of old.attachments || []) if (typeof a.path === 'string' && path.dirname(a.path) === dir) {
          void fs.promises.unlink(a.path).catch(() => {});
        }
      }
    } else if (op === 'select') {
      idle(); const i = projects.findIndex(p => p.id === input.target);
      must(i >= 0, '蓝图不存在。'); current = projects.splice(i, 1)[0]; projects.unshift(current); publish(true);
    } else if (!current) throw new Error('请先创建蓝图。');
    else if (op === 'pause') pause(nodeId);
    else if (['portProvider', 'portProviderMove', 'portProviderDelete', 'portProviderFlags', 'portFeed', 'portUnfeed', 'portFeedMode', 'portFeedVia', 'portBoardClear'].includes(op)) {
      current.ports ||= loadPortsState({});
      const validIds = new Set(current.nodes.map(x => x.id));
      const portInput = typeof input.id === 'string' && input.id.startsWith('bp_')
        ? { ...input, id: input.targetId ?? undefined }
        : input;
      const res = mutateGraphPorts(current.ports, { validMemberIds: validIds, nodeExists: k => validIds.has(k) }, op, portInput);
      publish(true);
      return { ...snapshot(), portResult: res };
    } else if (op === 'layout') {
      current.positions ||= {};
      if (input.nodes && typeof input.nodes === 'object') {
        const validIds = new Set(current.nodes.map(x => x.id));
        for (const [k, v] of Object.entries(input.nodes)) {
          if (!validIds.has(k)) continue;
          if (v && Number.isFinite(Number(v.x)) && Number.isFinite(Number(v.y))) {
            current.positions[k] = { x: Math.round(Number(v.x)), y: Math.round(Number(v.y)) };
          }
        }
      }
      publish(true);
    } else if (op === 'groups') {
      current.groups = cleanGraphGroups(input.groups, current.positions);
      publish(true);
    } else if (op === 'collapse') {
      const ids = [].concat(input.ids || []).map(String).filter(Boolean);
      const set = new Set(current.collapsed || []);
      for (const k of ids) input.collapsed ? set.add(k) : set.delete(k);
      current.collapsed = [...set].slice(0, 500);
      publish(true);
    } else if (op === 'peerEdge' || op === 'peerEdges') {
      const validIds = new Set(current.nodes.map(x => x.id));
      current.peers = cleanPeerEdges(current.peers || [], validIds);
      const from = String(input.from || '');
      if (op === 'peerEdge' && (input.type === 'none' || input.connected === false)) {
        const to = String(input.to || '');
        current.peers = current.peers.filter(e => !((e.from === from && e.to === to) || (e.from === to && e.to === from)));
      } else {
        const targets = op === 'peerEdges' ? (Array.isArray(input.to) ? input.to : []) : [input.to];
        for (const rawTo of targets) {
          const to = String(rawTo || '');
          if (!validIds.has(from) || !validIds.has(to) || from === to) continue;
          if (!current.peers.some(e => (e.from === from && e.to === to) || (e.from === to && e.to === from))) {
            current.peers.push({ from, to, type: 'peer' });
          }
        }
      }
      publish(true);
    } else if (op === 'nodeEnabled') {
      const targetIds = Array.isArray(input.ids) ? input.ids.map(String) : (nodeId ? [String(nodeId)] : []);
      const targets = targetIds.map(find).filter(Boolean);
      must(targets.length > 0, '请先选择节点。');
      must(targets.every(t => !active.has(t.id)), '节点正在执行，请先暂停。');
      must(targets.every(t => t.state !== 'done'), '已完成的节点无需停用；如需重跑请先重置节点。');
      const enabled = input.enabled === true;
      const merge = current.nodes.find(x => x.kind === 'integrate');
      if (!enabled && merge && targets.some(t => t.kind === 'expert')) {
        const disablingIds = new Set(targets.map(t => t.id));
        const restEnabled = current.nodes.some(x => x.kind === 'expert' && !disablingIds.has(x.id) && !x.skipped);
        must(restEnabled, '规划蓝图请至少保留一个启用的工作节点。');
      }
      for (const t of targets) {
        t.enabled = enabled;
        t.skipped = !enabled;
      }
      if (current.lastOutcome === 'done') current.lastOutcome = 'idle';
      publish(true);
    } else if (['dependencies', 'remove', 'duplicate', 'skip'].includes(op)) {
      idle(); changeGraph(op, input); if (current.lastOutcome === 'done') current.lastOutcome = 'idle'; publish(true);
    } else if (op === 'run') {
      idle(); checkRoot(current.root);
      must(!current.review || input.confirm === true, '请先确认分工。');
      current.review = false; liveReviewIds.delete(current.id);
      for (const n of current.nodes) {
        if (n.state === 'paused' || n.state === 'error') {
          if ((Number(n.requestCount) || 0) > 0 || n.messages?.length) {
            void startNodeViaChat(current, n, { prompt: '继续' }).catch(err => {
              n.state = 'error';
              n.error = text(String(err?.message || err), 1400);
              publish(true);
            });
          } else {
            n.state = 'ready';
          }
        }
      }
      auto = true;
      scheduleAutoNodes();
      publish(true);
    } else {
      const n = find(nodeId);
      must(n, '请先选择节点。');
      if (op === 'rename') {
        must(!active.has(n.id), '节点正在执行，请稍后重命名。');
        const name = text(input.name, 36); must(name, '节点名称不能为空。');
        n.name = name; publish(true);
      } else if (op === 'model') {
        must(!active.has(n.id), '节点正在执行，请先停止后再切换模型。');
        const model = input.model ? await creationModel(input.model) : null;
        checkCurrent(); must(!active.has(n.id) && find(nodeId) === n, '节点已变化，请重新选择。');
        if (model) n.model = model; else delete n.model;
        void bridge.blueprintChat?.nodeSession?.({
          op: 'ensure',
          key: nodeKey(current, n),
          root: current.root,
          config: nodeSessionConfig(current, n),
          model: n.model || current.model,
          serializedData: readNodeSessionData(current, n)
        });
        publish(true);
      } else if (op === 'add') {
        idle(); must(current.nodes.length < LIMIT, `每张蓝图最多 ${LIMIT} 个节点。`);
        must(current.nodes[0].kind !== 'plan' || current.nodes[0].state === 'done', '请先完成规划。');
        const name = text(input.name, 36), task = text(input.task, 2000);
        must(name && task, '请填写岗位和任务。');
        const parent = n.kind === 'integrate' ? [] : (input.noParent === true ? [current.nodes[0].id] : [n.id]);
        const extra = node('expert', name, task, parent, input.readOnly === true);
        if (input.x != null && input.y != null && Number.isFinite(Number(input.x)) && Number.isFinite(Number(input.y))) {
          current.positions ||= {};
          current.positions[extra.id] = { x: Math.round(Number(input.x)), y: Math.round(Number(input.y)) };
        }
        const merge = current.nodes.find(x => x.kind === 'integrate');
        if (merge) { merge.deps.push(extra.id); merge.state = 'ready'; current.nodes.splice(current.nodes.indexOf(merge), 0, extra); }
        else current.nodes.push(extra);
        if (current.lastOutcome === 'done') current.lastOutcome = 'idle';
        publish(true);
      } else if (op === 'edit') {
        must(!active.has(n.id) && n.state !== 'done', '只能编辑尚未完成的节点。');
        const name = text(input.name, 36), task = text(input.task, 2000);
        must(name && task, '岗位和任务不能为空。');
        const forceRo = n.kind === 'think' || (n.kind === 'plan' && (current.nodes.length === 1 || current.review));
        Object.assign(n, { name, task, readOnly: forceRo ? true : (input.readOnly === true) });
        void bridge.blueprintChat?.nodeSession?.({
          op: 'ensure',
          key: nodeKey(current, n),
          root: current.root,
          config: nodeSessionConfig(current, n),
          model: n.model || current.model,
          serializedData: readNodeSessionData(current, n)
        });
        publish(true);
      } else if (op === 'nodeSubagents') {
        n.allowSubagents = input.allowSubagents === true;
        if (Number.isInteger(Number(input.maxSubagents))) {
          n.maxSubagents = Math.max(1, Math.min(16, Number(input.maxSubagents)));
        }
        publish(true);
      } else if (op === 'nodeCustom') {
        must(!active.has(n.id), '节点正在执行，请先停止后再修改设置。');
        const rawPatch = input.patch && typeof input.patch === 'object' ? input.patch : input;
        const { tools: nextAllowedTools, ...customPatch } = memberCustomInput(rawPatch);
        Object.assign(n, customPatch);
        n.allowedTools = nextAllowedTools;
        if ('readOnly' in rawPatch) {
          const forceRo = n.kind === 'think' || (n.kind === 'plan' && (current.nodes.length === 1 || current.review));
          n.readOnly = forceRo ? true : Boolean(rawPatch.readOnly);
        }
        if ('allowSubagents' in rawPatch) n.allowSubagents = Boolean(rawPatch.allowSubagents);
        if (Number.isInteger(Number(rawPatch.maxSubagents))) n.maxSubagents = Math.max(1, Math.min(16, Number(rawPatch.maxSubagents)));
        void bridge.blueprintChat?.nodeSession?.({
          op: 'ensure',
          key: nodeKey(current, n),
          root: current.root,
          config: nodeSessionConfig(current, n),
          model: (effectiveIn(current, n).node || n).model || n.model || current.model,
          serializedData: readNodeSessionData(current, n)
        });
        publish(true);
      } else if (op === 'nodeAvatar') {
        const url = input.avatar == null || input.avatar === '' ? null : String(input.avatar);
        must(url === null || (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url) && url.length <= 200000), '头像必须是 200KB 以内的 PNG/JPEG/WebP 图片。');
        if (url) n.avatar = url;
        else delete n.avatar;
        publish(true);
      } else if (op === 'reset') {
        auto = false;
        active.delete(n.id);
        await Promise.resolve(fs.promises.unlink(sessionFilePath(current.id, n.id))).catch(() => {});
        await Promise.resolve(bridge.blueprintChat?.nodeSession?.({
          op: 'reset',
          key: nodeKey(current, n),
          recreate: true,
          root: current.root,
          config: nodeSessionConfig(current, n),
          model: n.model || current.model
        })).catch(() => {});
        invalidateDownstreamFor(current, n);
        Object.assign(n, {
          state: 'ready',
          requestCount: 0,
          tools: [],
          messages: [],
          files: [],
          usage: null,
          lastAnswer: '',
          needsInput: false,
          pendingKind: '',
          error: '',
          elapsed: 0
        });
        if (current.lastOutcome === 'done') current.lastOutcome = 'idle';
        publish(true);
      } else throw new Error('不支持的蓝图操作。');
    }
    return snapshot();
  }

  async function resolveAiModelForBlueprint(rawModel) {
    if (rawModel) {
      try { return await creationModel(rawModel); } catch {}
    }
    try { return await creationModel(null); } catch {}
    const list = await modelOptions();
    if (list[0]) return list[0];
    throw new Error('暂无可用语言模型，请先配置模型提供商。');
  }

  const busApi = {
    inspect: () => snapshot(),
    describeNode(key) {
      const found = findByNodeKey(key);
      if (!found) return null;
      const { p, n } = found;
      return {
        projectId: p.id,
        projectGoal: p.goal,
        nodeId: n.id,
        nodeName: n.name,
        kind: n.kind,
        state: n.state,
        model: (n.model || p.model)?.id || ''
      };
    },
    listConversations() {
      const out = [];
      for (const p of projects) {
        for (const n of p.nodes || []) {
          if (n.skipped) continue;
          const k = nodeKey(p, n);
          out.push({
            id: `blueprint:${k}`,
            projectId: p.id,
            nodeId: n.id,
            nodeKey: k,
            title: `${text(p.goal, 36) || '蓝图'} · ${n.name}（${n.state}）`,
            busy: active.has(n.id)
          });
        }
      }
      return out;
    },
    async readConversation(key, limit = 20) {
      const found = findByNodeKey(key);
      if (!found) throw new Error(`找不到蓝图节点：${key}`);
      const { p, n } = found;
      const msgs = (n.messages || []).slice(-Math.max(1, Math.min(100, Number(limit) || 20))).map(m => ({
        id: m.id,
        role: m.role,
        senderType: m.fromAi ? 'ai' : m.role,
        fromAi: m.fromAi || null,
        content: m.content,
        at: m.at
      }));
      return {
        projectId: p.id,
        projectGoal: p.goal,
        nodeId: n.id,
        nodeName: n.name,
        state: n.state,
        turns: msgs
      };
    },
    async openConversation(key) {
      const found = findByNodeKey(key);
      if (!found) throw new Error(`找不到蓝图节点：${key}`);
      const { p, n } = found;
      if (current?.id !== p.id) {
        await handle({ op: 'select', id: p.id });
      }
      return {
        ok: true,
        projectId: p.id,
        nodeId: n.id,
        nodeKey: nodeKey(p, n),
        board: await handle({ op: 'state' })
      };
    },
    async createConversation({ goal, mode = 'direct', workspace, persona, model } = {}) {
      const rootDir = workspace && path.isAbsolute(workspace) && fs.existsSync(workspace) ? workspace : rootNow();
      picked.add(rootDir);
      const chosenModel = await resolveAiModelForBlueprint(model);
      const kind = ['think', 'plan', 'direct'].includes(mode) ? mode : 'direct';
      const first = node(kind, ...ROLES[kind], [], kind !== 'direct');
      const now = Date.now();
      const projectId = 'bp_' + randomUUID();
      const personaId = persona || '';
      const proj = {
        id: projectId,
        root: rootDir,
        pickedRoot: true,
        goal: text(goal || 'AI 协同蓝图', 4000) || 'AI 协同蓝图',
        model: chosenModel,
        nodes: [first],
        ports: loadPortsState({}),
        peers: [],
        groups: [],
        collapsed: [],
        positions: {},
        mode: kind,
        personaId,
        personaName: personaOptions(service).library.find(p => p.id === personaId)?.name,
        chat: {
          config: { perm: { mode: kind !== 'direct' ? 'readonly' : 'auto', sandbox: false }, persona: personaId },
          permissions: { mode: kind !== 'direct' ? 'readonly' : 'auto', categories: {} }
        },
        attachments: [],
        readOnly: kind !== 'direct' || directoryPolicy(rootDir).readOnly,
        review: false,
        created: now,
        lastRequestStarted: 0,
        lastRequestEnded: 0,
        runSeq: 0,
        lastOutcome: 'idle'
      };
      current = proj;
      projects.unshift(proj);
      projects.splice(8);
      publish(true);
      const k = nodeKey(proj, first);
      return {
        projectId,
        nodeId: first.id,
        nodeKey: k,
        title: `${text(proj.goal, 36)} · ${first.name}`
      };
    },
    async sendToNode({ createNew = false, nodeKey: targetKey, goal, mode = 'direct', workspace, persona, model, message, peerMeta, waitForReply = true } = {}) {
      let p, n;
      if (createNew || !targetKey) {
        if (!createNew && current?.nodes?.[0]) {
          p = current;
          n = current.nodes[0];
        } else {
          const created = await busApi.createConversation({ goal: goal || message, mode, workspace, persona, model });
          const found = findByNodeKey(created.nodeKey);
          p = found.p;
          n = found.n;
        }
      } else {
        const found = findByNodeKey(targetKey);
        if (!found) throw new Error(`找不到目标蓝图节点：${targetKey}`);
        p = found.p;
        n = found.n;
      }
      if (active.has(n.id)) {
        throw new Error(`蓝图节点「${n.name}」正在运行，请稍后重试。`);
      }
      if (current !== p) {
        const idx = projects.indexOf(p);
        if (idx > 0) { projects.splice(idx, 1); projects.unshift(p); }
        current = p;
      }
      if (p.root) picked.add(p.root);
      if (model) {
        try { n.model = await creationModel(model); } catch {}
      }
      const sendRes = await startNodeViaChat(p, n, {
        prompt: String(message || goal || '').trim(),
        peerMeta,
        waitForReply
      });
      if (waitForReply && active.has(n.id)) {
        const deadline = Date.now() + 10 * 60 * 1000;
        while (active.has(n.id) && Date.now() < deadline) {
          await new Promise(r => setTimeout(r, 120));
        }
      }
      return {
        ok: true,
        projectId: p.id,
        nodeKey: nodeKey(p, n),
        targetName: `${text(p.goal, 32)} · ${n.name}`,
        reply: String(sendRes?.reply || n.lastAnswer || '')
      };
    },
    async mutate(action, args = {}) {
      if (action === 'create') {
        return await busApi.createConversation({
          goal: args.goal || args.title || args.name || '新蓝图',
          mode: args.mode || 'direct',
          workspace: args.workspace,
          persona: args.persona,
          model: args.model
        });
      }
      if (!current && args.project_id) {
        await handle({ op: 'select', id: current?.id || '', target: args.project_id });
      }
      return await handle({
        ...args,
        ...(args.patch && typeof args.patch === 'object' ? args.patch : {}),
        op: action,
        id: args.project_id || current?.id || '',
        nodeId: args.node_id || args.nodeId || current?.nodes?.[0]?.id
      });
    }
  };

  syncStatus(true);
  return {
    handle: input => handle(input),
    pause,
    setPanelOpen,
    getStatusSnapshot,
    busApi,
    dispose() {
      panelOpen = false;
      pause();
      disposed = true;
      clearTimeout(timer);
      bridge.blueprintChat?.setNodeTurnHooks?.({});
      syncStatus(true);
    }
  };
}
