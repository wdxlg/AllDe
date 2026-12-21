// 自由蓝图 2.0 (Blueprint 2.0) — flat-peer free tree (N0, N1, N2...), .blueprint/ file info system,
// native propose_nodes & pass_note tools, per-node independent start/stop & version history,
// while delegating every node's real conversation & turn execution to AllDe's native ChatWidget + handleTurn.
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
const PROJECT_LIMIT = 24;
const LIMIT = 48;
const MAX_NODE_MESSAGES = 80;
const MAX_NOTE_CHARS = 2000;
const MAX_NOTE_HOPS = 6;
const MAX_VERSIONS_PER_NODE = 12;

// Match ChatSessionStatus in allde-chat-taskbar-badge.mjs (0 Failed, 1 Completed, 2 InProgress, 3 NeedsInput).
export const BLUEPRINT_STATUS_FAILED = 0;
export const BLUEPRINT_STATUS_COMPLETED = 1;
export const BLUEPRINT_STATUS_IN_PROGRESS = 2;
export const BLUEPRINT_STATUS_NEEDS_INPUT = 3;

export const PROPOSE_NODES_TOOL_NAME = 'propose_nodes';
export const PASS_NOTE_TOOL_NAME = 'pass_note';

export const PROPOSE_NODES_DEFINITION = {
  name: PROPOSE_NODES_TOOL_NAME,
  description:
    '在蓝图画布上摆出待用户确认的灰色节点方案（新增节点、调整已有节点或提议删除节点）。' +
    '新节点会立即获得专属编号（如 N1、N2）并生成 .blueprint/节点/N#.md 草稿，但不会擅自覆盖正在运行的节点，由用户在画布一键「确认」或「确认并启动」。' +
    '当你作为规划（plan）或构思节点确定了分工结构，或实施过程中发现需要增补下游节点时，请直接调用此工具，再在正文中用简洁中文说明分工思路。',
  inputSchema: {
    type: 'object',
    properties: {
      summary: {
        type: 'string',
        description: '一句话概括本套分工方案的目标、模块边界与验收方式。'
      },
      nodes: {
        type: 'array',
        minItems: 1,
        maxItems: 16,
        items: {
          type: 'object',
          properties: {
            key: {
              type: 'string',
              description: '本批新节点的临时键名（如 "api"），供同批其他节点的 after 引用。'
            },
            node: {
              type: 'string',
              description: '要修改或删除的已有节点编号（如 "N1"）；新增节点时不填。'
            },
            delete: {
              type: 'boolean',
              description: '设为 true 表示提议删除 node 指定的已有节点。'
            },
            name: {
              type: 'string',
              description: '节点名称（不超过 36 字，如 "数据模型与接口"、"画布视图实现"）。'
            },
            type: {
              type: 'string',
              enum: ['agent', 'expert'],
              description: 'agent 表示可读写代码的通用实施节点（默认）；expert 表示只读规划/构思/审阅节点。'
            },
            master: {
              type: 'string',
              description: '当 type 为 expert 时可选：plan（规划）、spark（构思）或自定义专家头衔。'
            },
            description: {
              type: 'string',
              description: '显示在画布节点卡片上的简短职责说明（1-2 句话）。'
            },
            brief: {
              type: 'string',
              description: '写入 .blueprint/节点/N#.md 的重点交代（职责范围、涉及目录/文件、接口约定、验收标准）。'
            },
            after: {
              type: 'string',
              description: '挂在哪个节点后面：填已有节点编号（如 "N0"）、同批新节点的 key（如 "api"），或填 "root" 放在顶层根行。不填默认接在当前节点后面。'
            },
            readOnly: {
              type: 'boolean',
              description: '是否只读（不改文件、不跑写操作命令）。默认 agent 为 false，expert 为 true。'
            }
          }
        }
      }
    },
    required: ['nodes']
  }
};

export const PASS_NOTE_DEFINITION = {
  name: PASS_NOTE_TOOL_NAME,
  description:
    '向同一张蓝图里的另一个节点（按编号如 N0、N1 或节点名）递一张纸条（最多 2000 字）。' +
    '若对方当前空闲或已停下，会立即唤醒它读纸条处理；若对方正忙，纸条会排队并在它本轮结束后立刻送达。' +
    '需要对方回答或协同时将 reply 设为 true（对方本轮结束后会自动把回话递回给你并唤醒你）；单向交接或知会时将 reply 设为 false，避免来回空转。',
  inputSchema: {
    type: 'object',
    properties: {
      to: {
        type: 'string',
        description: '目标节点编号（如 "N1"）或节点名称。'
      },
      text: {
        type: 'string',
        description: '纸条正文（最多 2000 字，简洁说清结论、问题、涉及文件路径或接口契约）。'
      },
      reply: {
        type: 'boolean',
        description: '是否需要对方回话：提问/对齐接口时设为 true，单向通知/交付完成时设为 false。'
      }
    },
    required: ['to', 'text']
  }
};

const text = (s, max = 4000) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
const must = (condition, reason) => { if (!condition) throw new Error(reason); };

const ROLES = {
  think: {
    kind: 'think',
    type: 'expert',
    master: 'spark',
    name: '想清楚',
    task: '围绕目标厘清核心问题、边界约束与设计取舍，输出清晰方案。默认只读。',
    readOnly: true
  },
  spark: {
    kind: 'think',
    type: 'expert',
    master: 'spark',
    name: '想清楚',
    task: '围绕目标厘清核心问题、边界约束与设计取舍，输出清晰方案。默认只读。',
    readOnly: true
  },
  plan: {
    kind: 'plan',
    type: 'expert',
    master: 'plan',
    name: '规划分工',
    task: '阅读理解项目现状，如有关键歧义先向用户确认，明确后调用 propose_nodes 摆出清晰的分工节点方案。',
    readOnly: true
  },
  direct: {
    kind: 'direct',
    type: 'agent',
    master: '',
    name: '通用执行',
    task: '围绕目标直接阅读、编码实施、验证并交代实际产物。',
    readOnly: false
  },
  agent: {
    kind: 'expert',
    type: 'agent',
    master: '',
    name: '通用节点',
    task: '按节点职责独立完成分析、实现与自检交付。',
    readOnly: false
  }
};

const TEMPLATES = {
  blank: {
    title: '空白蓝图',
    nodes: []
  },
  webapp: {
    title: 'Web 应用全栈开发',
    nodes: [
      { key: 'n0', type: 'expert', master: 'plan', name: '架构与接口规划', task: '梳理技术栈、目录结构与前后端数据契约，需要细化时调用 propose_nodes', readOnly: true, after: 'root' },
      { key: 'n1', type: 'agent', master: '', name: '后端与数据层', task: '实现核心服务逻辑、存储与接口并自测', readOnly: false, after: 'n0' },
      { key: 'n2', type: 'agent', master: '', name: '前端界面与交互', task: '实现页面视图、状态管理与样式细节', readOnly: false, after: 'n0' },
      { key: 'n3', type: 'agent', master: '', name: '联调与回归验收', task: '核对前后端衔接、运行构建与测试并汇总交付物', readOnly: false, after: 'n1' }
    ]
  },
  refactor: {
    title: '模块重构与验证',
    nodes: [
      { key: 'n0', type: 'expert', master: 'spark', name: '现状调研与边界', task: '摸清现有调用链、风险点与不变量边界，输出重构清单', readOnly: true, after: 'root' },
      { key: 'n1', type: 'agent', master: '', name: '核心重构实施', task: '按边界清单完成代码重构并保持对外契约兼容', readOnly: false, after: 'n0' },
      { key: 'n2', type: 'agent', master: '', name: '测试与回归验证', task: '补充并运行自动化测试，核查边缘场景与构建结果', readOnly: false, after: 'n1' }
    ]
  }
};

function newMsgId() {
  return 'm_' + randomUUID();
}

function extractSummaryText(md, maxLen = 110) {
  if (typeof md !== 'string' || !md.trim()) return '';
  const lines = md
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/\r?\n/)
    .map(l => l.replace(/^[#>*\-\d.)\s]+/, '').replace(/[*_`~]/g, '').trim())
    .filter(Boolean);
  const first = lines[0] || '';
  return first.length > maxLen ? first.slice(0, maxLen) + '…' : first;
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

function normalizeNote(item) {
  if (!item || typeof item !== 'object') return null;
  return {
    id: typeof item.id === 'string' && item.id ? item.id : ('nt_' + randomUUID()),
    at: Number(item.at) || Date.now(),
    direction: ['in', 'out', 'reply'].includes(item.direction) ? item.direction : 'in',
    peerId: String(item.peerId || ''),
    peerNumber: String(item.peerNumber || ''),
    peerName: String(item.peerName || ''),
    text: text(item.text, MAX_NOTE_CHARS),
    replyWanted: Boolean(item.replyWanted)
  };
}

function parseNumberSeq(numStr) {
  const m = /^N(\d+)$/i.exec(String(numStr || '').trim());
  return m ? Number(m[1]) : -1;
}

function allocateNodeNumber(p) {
  if (!Number.isInteger(p.nextSeq) || p.nextSeq < 0) {
    let maxSeq = -1;
    for (const item of p.nodes || []) {
      const s = parseNumberSeq(item.number);
      if (s > maxSeq) maxSeq = s;
    }
    for (const prop of p.proposals || []) {
      for (const item of prop.nodes || []) {
        const s = parseNumberSeq(item.number);
        if (s > maxSeq) maxSeq = s;
      }
    }
    p.nextSeq = maxSeq + 1;
  }
  return 'N' + (p.nextSeq++);
}

function deriveKindTypeMaster({ kind, type, master, readOnly }) {
  const cleanMaster = text(master, 24);
  if (cleanMaster === 'plan' || kind === 'plan') {
    return { kind: 'plan', type: 'expert', master: 'plan', readOnly: readOnly !== false };
  }
  if (cleanMaster === 'spark' || kind === 'think') {
    return { kind: 'think', type: 'expert', master: 'spark', readOnly: readOnly !== false };
  }
  if (type === 'expert' || (kind === 'expert' && cleanMaster)) {
    return { kind: 'expert', type: 'expert', master: cleanMaster || 'expert', readOnly: readOnly !== false };
  }
  if (kind === 'direct') {
    return { kind: 'direct', type: 'agent', master: '', readOnly: Boolean(readOnly) };
  }
  if (kind === 'integrate') {
    return { kind: 'integrate', type: 'agent', master: '', readOnly: Boolean(readOnly) };
  }
  return { kind: 'expert', type: 'agent', master: '', readOnly: Boolean(readOnly) };
}

function makeNode(p, opts = {}) {
  const { tools: _unusedCustomTools, ...emptyCustom } = publicMemberCustom({});
  const meta = deriveKindTypeMaster(opts);
  const number = typeof opts.number === 'string' && /^N\d+$/i.test(opts.number)
    ? opts.number.toUpperCase()
    : allocateNodeNumber(p);
  const seq = parseNumberSeq(number);
  if (seq >= (Number(p.nextSeq) || 0)) p.nextSeq = seq + 1;
  const parent = opts.parent ? String(opts.parent) : null;
  const deps = Array.isArray(opts.deps)
    ? [...new Set(opts.deps.filter(Boolean).map(String))]
    : (parent ? [parent] : []);
  const taskStr = text(opts.task ?? opts.description ?? '', 2000);
  const briefStr = text(opts.brief ?? taskStr, 8000);
  return {
    id: typeof opts.id === 'string' && opts.id ? opts.id : randomUUID(),
    number,
    kind: meta.kind,
    type: meta.type,
    master: meta.master,
    name: text(opts.name, 36) || (meta.master === 'plan' ? '规划分工' : meta.master === 'spark' ? '想清楚' : '通用节点'),
    task: taskStr,
    brief: briefStr,
    parent: parent || (deps[0] || null),
    order: Number.isFinite(Number(opts.order)) ? Number(opts.order) : 0,
    deps,
    mark: ['yellow', 'red'].includes(opts.mark) ? opts.mark : '',
    summary: text(opts.summary || '', 140),
    readOnly: meta.readOnly,
    enabled: true,
    skipped: false,
    allowSubagents: Boolean(opts.allowSubagents),
    maxSubagents: 3,
    state: 'ready',
    requestCount: 0,
    currentVersion: 1,
    versions: [],
    notes: [],
    seenStructSeq: 0,
    messages: [],
    files: [],
    tools: [],
    allowedTools: null,
    ...emptyCustom
  };
}

function normalizeProjectTree(p) {
  if (!p || !Array.isArray(p.nodes)) return;
  let maxSeq = Number.isInteger(p.nextSeq) ? p.nextSeq - 1 : -1;
  for (const n of p.nodes) {
    const s = parseNumberSeq(n.number);
    if (s > maxSeq) maxSeq = s;
  }
  p.nextSeq = maxSeq + 1;

  const byId = new Map();
  for (const n of p.nodes) {
    if (!n.id) n.id = randomUUID();
    if (!n.number || !/^N\d+$/i.test(n.number)) {
      n.number = allocateNodeNumber(p);
    } else {
      n.number = n.number.toUpperCase();
    }
    const meta = deriveKindTypeMaster({
      kind: n.kind,
      type: n.type,
      master: n.master,
      readOnly: n.readOnly
    });
    n.kind = n.kind || meta.kind;
    n.type = n.type === 'expert' || n.type === 'agent' ? n.type : meta.type;
    n.master = typeof n.master === 'string' ? n.master : meta.master;
    n.brief = text(n.brief || n.task || '', 8000);
    n.mark = ['yellow', 'red'].includes(n.mark) ? n.mark : '';
    n.summary = text(n.summary || extractSummaryText(n.lastAnswer || ''), 140);
    n.currentVersion = Math.max(1, Number(n.currentVersion) || 1);
    n.versions = Array.isArray(n.versions) ? n.versions.slice(-MAX_VERSIONS_PER_NODE) : [];
    n.notes = Array.isArray(n.notes) ? n.notes.map(normalizeNote).filter(Boolean).slice(-60) : [];
    n.seenStructSeq = Number(n.seenStructSeq) || 0;
    byId.set(n.id, n);
  }

  // Ensure valid tree parent without cycles
  for (const n of p.nodes) {
    let cand = n.parent !== undefined ? n.parent : (Array.isArray(n.deps) && n.deps[0]) || null;
    if (cand && (!byId.has(cand) || cand === n.id)) cand = null;
    if (cand) {
      const seen = new Set([n.id]);
      let cur = cand;
      while (cur) {
        if (seen.has(cur)) { cand = null; break; }
        seen.add(cur);
        const pNode = byId.get(cur);
        cur = pNode ? (pNode.parent ?? pNode.deps?.[0] ?? null) : null;
      }
    }
    n.parent = cand || null;
    if (!Array.isArray(n.deps)) {
      n.deps = n.parent ? [n.parent] : [];
    } else {
      n.deps = [...new Set(n.deps.filter(id => id !== n.id && byId.has(id)))];
      if (n.parent && !n.deps.includes(n.parent)) n.deps.unshift(n.parent);
    }
  }

  // Group children by parent and normalize sibling order
  const childrenMap = new Map();
  p.nodes.forEach((n, idx) => {
    const k = n.parent || '__root__';
    if (!childrenMap.has(k)) childrenMap.set(k, []);
    childrenMap.get(k).push({ n, idx });
  });
  for (const list of childrenMap.values()) {
    list.sort((a, b) => {
      const oa = Number.isFinite(Number(a.n.order)) ? Number(a.n.order) : a.idx;
      const ob = Number.isFinite(Number(b.n.order)) ? Number(b.n.order) : b.idx;
      return oa !== ob ? oa - ob : a.idx - b.idx;
    });
    list.forEach((entry, i) => { entry.n.order = i; });
  }

  // Topological pre-order traversal so p.nodes stays deterministic and parent-before-child
  const ordered = [];
  const visited = new Set();
  const visit = (parentKey) => {
    for (const { n } of (childrenMap.get(parentKey) || [])) {
      if (visited.has(n.id)) continue;
      visited.add(n.id);
      ordered.push(n);
      visit(n.id);
    }
  };
  visit('__root__');
  for (const n of p.nodes) {
    if (!visited.has(n.id)) {
      n.parent = null;
      ordered.push(n);
    }
  }
  p.nodes = ordered;
  p.direction = p.direction === 'horizontal' ? 'horizontal' : 'vertical';
  p.structSeq = Math.max(1, Number(p.structSeq) || 1);
  p.nextProposalSeq = Math.max(1, Number(p.nextProposalSeq) || 1);
  p.proposals = Array.isArray(p.proposals) ? p.proposals : [];
  p.inbox = Array.isArray(p.inbox) ? p.inbox : [];
  p.title = text(p.title || p.goal || '未命名蓝图', 80) || '未命名蓝图';
}

function legacyPlanFrom(p, parentNode, answer) {
  const start = answer.indexOf('{'), end = answer.lastIndexOf('}');
  must(start >= 0 && end > start, '规划未返回有效的 JSON 分工结构。');
  let obj;
  try { obj = JSON.parse(answer.slice(start, end + 1)); } catch {}
  must(Array.isArray(obj?.tasks) && obj.tasks.length >= 1 && obj.tasks.length <= 16, '规划未返回有效的分工列表。');
  const work = [];
  for (let idx = 0; idx < obj.tasks.length; idx++) {
    const item = obj.tasks[idx];
    const name = text(item?.name, 36), task = text(item?.task || item?.description, 2000), after = item?.after ?? [];
    must(name && task && Array.isArray(after) && after.every(i => Number.isInteger(i) && i > 0 && i <= work.length), '分工缺少任务或存在无效依赖，请重新规划。');
    const depIds = [...new Set(after)].map(i => work[i - 1].id);
    const primaryParent = depIds[0] || parentNode?.id || null;
    const ro = item.readOnly === true;
    work.push(makeNode(p, {
      kind: 'expert',
      type: ro ? 'expert' : 'agent',
      master: ro ? (item.master || '') : '',
      name,
      task,
      brief: text(item?.brief || task, 8000),
      parent: primaryParent,
      deps: depIds.length ? depIds : (primaryParent ? [primaryParent] : []),
      order: idx,
      readOnly: ro
    }));
  }
  return { summary: text(obj.summary, 4000), work };
}

function formatPlanMarkdown(summary, items) {
  const lines = [];
  if (summary) lines.push(summary);
  else lines.push('已拟定蓝图节点分工方案：');
  lines.push('', '### 节点分工');
  items.forEach((w) => {
    const modeTag = w.readOnly ? '只读' : '读写';
    const numTag = w.number ? `${w.number} · ` : '';
    lines.push(`- **${numTag}${w.name}**（${modeTag}）：${w.task || w.description || ''}`);
  });
  lines.push('', '> 请在左侧画布核对节点结构，点击 **「确认」** 或 **「确认并启动」** 即可生效；如需调整也可继续在对话中提出。');
  return lines.join('\n');
}

const inside = (dir, file) => {
  const rel = path.relative(dir, file);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
};

function directoryPolicy(root) {
  const folders = globalThis.__ocBridgeWs?.summary?.()?.list || (vscode.workspace.workspaceFolders || []).map(f => ({ path: f.uri.fsPath }));
  const parents = folders.filter(f => inside(f.path, root));
  const parentReadOnly = parents.some(f => f.readOnly);
  const workspace = parents.length === 0 ? Boolean(root && path.isAbsolute(root)) : parents.some(f => {
    try { return !f.readOnly && inside(fs.realpathSync(f.path), fs.realpathSync(root)); }
    catch { return !f.readOnly; }
  });
  const locked = !vscode.workspace.isTrusted || parentReadOnly;
  const scope = locked || !workspace ? 'readonly' : 'workspace';
  return { scope, workspace, readOnly: scope === 'readonly' };
}

function personaOptions(service) {
  const settings = service.read();
  const library = (settings.personaLibrary || []).map(({ id, name, text: pText, prompt }) => ({ id, name, text: String(pText || prompt || '') }));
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

function prerequisites(p, n) {
  const ids = new Set(n.deps || (n.parent ? [n.parent] : []));
  for (const id of ids) {
    const parent = p.nodes.find(x => x.id === id);
    if (parent?.skipped) for (const dep of (parent.deps || [])) ids.add(dep);
  }
  return p.nodes.filter(x => !x.skipped && ids.has(x.id));
}

function nodeTypeDisplay(n) {
  if (n.master === 'plan' || n.kind === 'plan') return 'plan（规划）';
  if (n.master === 'spark' || n.kind === 'think') return 'spark（构思）';
  if (n.type === 'expert' && n.master) return `expert:${n.master}`;
  return 'agent（通用）';
}

function nodeStateCn(n) {
  if (n.skipped) return '已跳过';
  if (n.needsInput) return '等你回答';
  if (n.state === 'running' || n.state === 'stopping') return '在做';
  if (n.state === 'done') return '已交';
  if (n.state === 'paused') return '已暂停';
  if (n.state === 'error') return '出错';
  return '未开始';
}

function buildDivisionMarkdown(p) {
  const byId = new Map((p.nodes || []).map(x => [x.id, x]));
  const lines = [
    `# 蓝图分工表 · ${p.title || text(p.goal, 60) || '蓝图'}`,
    '',
    `- **总目标**：${p.goal || p.title || '（自由蓝图）'}`,
    `- **项目目录**：\`${p.root || ''}\``,
    `- **结构修订**：v${p.structSeq || 1}`,
    '',
    '## 当前画布节点',
    ''
  ];
  if (!p.nodes?.length) {
    lines.push('（当前画布尚无节点）');
  } else {
    lines.push('| 编号 | 名称 | 类型 | 树位置 | 状态 | 职责简述 |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const x of p.nodes) {
      const parent = x.parent ? byId.get(x.parent) : null;
      const posText = parent ? `接在 ${parent.number}「${parent.name}」后` : '顶层根节点';
      const cleanTask = String(x.task || '').replace(/\|/g, '｜').replace(/\r?\n/g, ' ').slice(0, 120);
      lines.push(`| ${x.number} | ${x.name} | ${nodeTypeDisplay(x)} | ${posText} | ${nodeStateCn(x)} | ${cleanTask || '—'} |`);
    }
  }
  if (Array.isArray(p.proposals) && p.proposals.length > 0) {
    lines.push('', '## 待用户确认的灰节点方案');
    for (const prop of p.proposals) {
      lines.push(`- 方案 ${prop.id}（由 ${prop.fromNumber || 'AI'} 提出）：${prop.summary || ''}`);
      for (const item of prop.nodes || []) {
        if (item.delete) lines.push(`  - [待删除] ${item.targetNumber || item.node}`);
        else lines.push(`  - [待确认] ${item.number}「${item.name}」（${item.type === 'expert' ? (item.master || 'expert') : 'agent'}）：${item.task || ''}`);
      }
    }
  }
  lines.push('');
  return lines.join('\n');
}

function buildNodeBriefMarkdown(p, n) {
  const parent = n.parent ? p.nodes.find(x => x.id === n.parent) : null;
  const children = p.nodes.filter(x => x.parent === n.id);
  const lines = [
    `# ${n.number} · ${n.name}`,
    '',
    `- **类型**：${nodeTypeDisplay(n)}${n.readOnly ? '（只读）' : '（可读写）'}`,
    `- **上一层**：${parent ? `${parent.number}「${parent.name}」` : '无（顶层根节点）'}`,
    `- **下游节点**：${children.length ? children.map(c => `${c.number}「${c.name}」`).join('、') : '暂无'}`,
    '',
    '## 重点交代',
    '',
    n.brief || n.task || p.goal || '围绕当前节点目标开展工作。'
  ];
  if (n.files?.length) {
    lines.push('', '## 相关产物文件', '');
    for (const f of n.files) lines.push(`- \`${f.relPath || f.path}\`（${f.action || '更新'}）`);
  }
  if (n.lastAnswer) {
    lines.push('', '## 最新结论摘要', '', String(n.lastAnswer).slice(0, 1500));
  }
  lines.push('');
  return lines.join('\n');
}

function resolveBlueprintInfoDir(p, attachmentStore) {
  if (p?.root && path.isAbsolute(p.root) && !directoryPolicy(p.root).readOnly) {
    try {
      if (fs.existsSync(p.root) && fs.statSync(p.root).isDirectory()) {
        return path.join(p.root, '.blueprint');
      }
    } catch {}
  }
  return path.join(attachmentStore.teamAttDir(p.id), '.blueprint');
}

function syncBlueprintDiskFiles(p, attachmentStore) {
  if (!p?.id) return '';
  try {
    const bpDir = resolveBlueprintInfoDir(p, attachmentStore);
    const nodesDir = path.join(bpDir, '节点');
    fs.mkdirSync(nodesDir, { recursive: true });
    fs.writeFileSync(path.join(bpDir, '分工表.md'), buildDivisionMarkdown(p), 'utf8');
    const activeFiles = new Set();
    for (const n of p.nodes || []) {
      const fn = `${n.number}.md`;
      activeFiles.add(fn);
      fs.writeFileSync(path.join(nodesDir, fn), buildNodeBriefMarkdown(p, n), 'utf8');
    }
    for (const prop of p.proposals || []) {
      for (const item of prop.nodes || []) {
        if (item.delete || !item.number) continue;
        const fn = `${item.number}.md`;
        if (activeFiles.has(fn)) continue;
        activeFiles.add(fn);
        const draftLines = [
          `# ${item.number} · ${item.name}（待确认方案草稿）`,
          '',
          `- **类型**：${item.type === 'expert' ? (item.master || 'expert') : 'agent'}`,
          '',
          '## 重点交代',
          '',
          item.brief || item.task || ''
        ];
        fs.writeFileSync(path.join(nodesDir, fn), draftLines.join('\n') + '\n', 'utf8');
      }
    }
    return bpDir;
  } catch {
    return '';
  }
}

function buildNodeInstructions(p, n, { readOnly, promptLayer = '', effectiveRoot = '', bpInfoDir = '', structChanged = false }) {
  const upstream = prerequisites(p, n).map(x => ({
    number: x.number,
    role: x.name,
    status: x.state,
    result: (x.lastAnswer || x.messages?.filter(m => m.role === 'assistant').at(-1)?.content || '').slice(-3500),
    files: (x.files || []).map(f => f.relPath)
  }));
  const children = p.nodes.filter(x => !x.skipped && x.parent === n.id);
  const safeBrief = String(n.brief || n.task || '').replaceAll('@', '＠');
  const safeGoal = String(p.goal || p.title || '').replaceAll('@', '＠');
  const rootDir = effectiveRoot || p.root;
  const relBpDir = bpInfoDir && inside(rootDir, bpInfoDir) ? '.blueprint' : bpInfoDir;

  const peerIds = new Set(
    (p.peers || [])
      .map(e => (e.from === n.id ? e.to : e.to === n.id ? e.from : ''))
      .filter(Boolean)
  );
  const peerRows = p.nodes.map(x => {
    const pNode = x.parent ? p.nodes.find(k => k.id === x.parent) : null;
    const here = x.id === n.id ? ' 👈 当前是你' : (peerIds.has(x.id) ? ' ⇄ 同级协作连线' : '');
    return `  - ${x.number}「${x.name}」[${nodeTypeDisplay(x)} | ${nodeStateCn(x)} | ${pNode ? `接在 ${pNode.number} 后` : '顶层节点'}]：${text(x.task, 90) || '—'}${here}`;
  });

  const lines = [
    '<blueprint_node_context>',
    `【蓝图身份】你是自由蓝图中的节点 ${n.number}「${n.name}」（类型：${nodeTypeDisplay(n)}）。你拥有独立真实的对话上下文，用户随时可能点进你的对话插话，其他节点也可能给你递纸条。`,
    `- 蓝图总目标：${safeGoal}`,
    `- 绑定项目目录：${rootDir}（所有文件读写与命令执行以此目录为准，切勿改动目录外的无关文件）`,
    `- 本节点重点交代（${relBpDir ? `${relBpDir}/节点/${n.number}.md` : n.number}）：\n${safeBrief || '围绕蓝图目标推进本节点工作。'}`,
    `- 你接在谁后面：${upstream.length ? upstream.map(u => `${u.number}「${u.role}」（${u.status}）`).join('、') : '无（顶层根节点）'}`,
    `- 谁接在你后面：${children.length ? children.map(c => `${c.number}「${c.name}」`).join('、') : '暂无'}`
  ];

  if (structChanged) {
    lines.push('【结构变了】蓝图分工树刚刚发生调整，请以下方最新分工表为准：');
  }
  lines.push(`- 全图实时分工表（同步保存在 ${relBpDir ? `${relBpDir}/分工表.md` : '分工表.md'}）：\n${peerRows.join('\n')}`);

  if (readOnly) {
    lines.push('- 权限边界：当前节点为只读模式，允许阅读代码、向用户提问（bridge_ask_user）、提议节点方案（propose_nodes）和给其他节点递纸条（pass_note），禁止直接修改业务文件或执行写命令。');
  }

  lines.push(
    '- 蓝图原生协作工具说明：',
    '  1. `propose_nodes`：需要拆分工作、新增下游/并排节点或调整未完成节点时，直接调用 `propose_nodes` 把灰节点摆上画布（系统会自动分配 N# 编号并等待用户一键确认），然后在回复里简明解释方案，不要在正文里硬塞裸 JSON。' +
      (n.master === 'plan' || n.kind === 'plan'
        ? '你当前是规划节点（plan）：若需求仍有重大分歧先向用户提问确认；目标清晰后请务必调用 `propose_nodes` 提交精炼合理的分工节点（能一个节点做完的事不要强拆，每个节点职责边界清晰）。'
        : ''),
    '  2. `pass_note`：需要跟其他节点（如 N0、N1…）对齐接口、询问结论或交接产物时，调用 `pass_note({ to: "N#", text: "...", reply: true/false })`。提问协调设 `reply: true`（对方答复后会自动把【纸条回话】送回唤醒你），单向通知设 `reply: false`。'
  );

  if (upstream.some(u => u.result || u.files.length)) {
    lines.push(`- 上游节点最新交付参考：\n${JSON.stringify(upstream).replaceAll('@', '＠')}`);
  }
  if (promptLayer && promptLayer.trim()) {
    lines.push(String(promptLayer).trim().replaceAll('@', '＠'));
  }
  lines.push('</blueprint_node_context>');
  return lines.join('\n');
}

export function computeBlueprintSessionState({ current, pending = [], storageError = '', rootAvailable = true, liveReviewIds = null } = {}) {
  if (!current?.id || !Array.isArray(current.nodes)) return null;
  const activeNodes = current.nodes.filter(n => !n.skipped);
  const hasProposals = Array.isArray(current.proposals) && current.proposals.length > 0;
  const planReview = Boolean(hasProposals || (current.review && current.nodes.some(n => !n.skipped && n.kind === 'plan' && n.state === 'done')));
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
    label: text(current.title || current.goal, 80) || '蓝图',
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
  const queuedNotesByNodeKey = new Map();
  const liveReviewIds = new Set();
  const attachmentStore = createCollabAttachmentStore(path.join((context.storageUri || context.globalStorageUri).fsPath, 'blueprint'));
  const picked = new Set(projects.map(p => p.root).filter(Boolean));
  let current = projects[0] || null, auto = false, revision = 0, timer, disposed = false, storageError = '';
  let panelOpen = initialPanelOpen !== false, lastStatusSig = '';

  // Normalize & migrate saved Blueprint projects without re-running interrupted turns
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
    normalizeProjectTree(p);
  }

  const nodeKey = (p, n) => `${p.id}:${n.id}`;

  function sessionFilePath(projectId, nId, versionNum = 0) {
    const suffix = versionNum > 0 ? `.v${versionNum}` : '';
    return path.join(attachmentStore.teamAttDir(projectId), `node-${nId}${suffix}.chat-session.json`);
  }

  function synthesizeSessionDataFromMessages(p, n) {
    const msgs = Array.isArray(n?.messages) ? n.messages.filter(m => m && typeof m.content === 'string' && m.content.trim()) : [];
    const fallbackReply = text(n?.lastAnswer || '', 24000);
    if (!msgs.length && !fallbackReply) return undefined;
    const isFirstNode = p?.nodes?.[0]?.id === n?.id;
    const defaultPrompt = text(isFirstNode ? (p?.goal || n?.task) : (n?.task || n?.brief || p?.goal), 8000) || '执行当前节点任务';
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

  async function removeNodeSessionData(projectId, nId, versions = []) {
    const key = `${projectId}:${nId}`;
    queuedNotesByNodeKey.delete(key);
    pendingPeerByNodeKey.delete(key);
    try { await bridge.blueprintChat?.nodeSession?.({ op: 'dispose', key }); } catch {}
    try { await fs.promises.unlink(sessionFilePath(projectId, nId)); } catch {}
    for (const v of versions || []) {
      if (v?.version) {
        try { await fs.promises.unlink(sessionFilePath(projectId, nId, v.version)); } catch {}
      }
    }
  }

  function upsertInboxItem(p, item) {
    if (!p || !item?.id) return;
    p.inbox ||= [];
    const idx = p.inbox.findIndex(x => x.id === item.id);
    const entry = {
      id: String(item.id),
      nodeId: String(item.nodeId || ''),
      number: String(item.number || ''),
      nodeName: String(item.nodeName || ''),
      kind: item.kind || 'ask',
      proposalId: item.proposalId || '',
      text: text(item.text || '', 180),
      createdAt: Number(item.createdAt) || Date.now()
    };
    if (idx >= 0) p.inbox[idx] = entry;
    else p.inbox.unshift(entry);
    p.inbox = p.inbox.slice(0, 32);
  }

  function clearInboxForNodeSpeech(p, nodeId) {
    if (!p?.inbox?.length) return;
    p.inbox = p.inbox.filter(x => !(x.nodeId === nodeId && x.kind !== 'proposal'));
  }

  function pendingForProject(p) {
    if (!p) return [];
    const out = [];
    for (const n of p.nodes) {
      if (!n.skipped && n.needsInput) {
        out.push({
          id: `chat:${n.id}`,
          channel: n.id,
          number: n.number,
          kind: n.pendingKind === 'confirm' ? 'confirm' : 'question',
          title: `${n.number} ${n.name} 等待确认`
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
  const roots = () => new Set([
    rootNow(),
    ...(vscode.workspace.workspaceFolders || []).map(f => f.uri.fsPath),
    homedir(),
    ...picked,
    ...projects.map(p => p.root)
  ].filter(Boolean).map(normRootKey));

  function hasRoot(root) {
    try {
      return Boolean(root) && path.isAbsolute(root) && roots().has(normRootKey(root)) && fs.statSync(root).isDirectory();
    } catch {
      return false;
    }
  }
  function checkRoot(root) {
    must(vscode.workspace.isTrusted, '请先信任当前工作区。');
    if (root && path.isAbsolute(root)) picked.add(root);
    must(hasRoot(root), '这张蓝图绑定的本地目录不存在或无法访问。');
    service.requireCollaboration();
  }

  const findIn = (p, idOrNum) => {
    if (!p || !idOrNum) return undefined;
    const raw = String(idOrNum).trim();
    const upper = raw.toUpperCase();
    return p.nodes.find(n => n.id === raw || n.number === upper || n.name === raw);
  };
  const find = id => findIn(current, id);
  const readyIn = (p, n) => !n.skipped && n.enabled !== false && (n.deps || []).every(id => findIn(p, id)) && prerequisites(p, n).every(x => x.state === 'done');
  const effectiveIn = (p, n) => resolveEffectiveGraphNode(n, p?.ports, { members: p?.nodes || [], peers: p?.peers || [], root: p?.root || '' });
  const readsIn = (p, n) => {
    const eff = effectiveIn(p, n).node || n;
    const toolsReadOnly = Array.isArray(eff.tools) && !eff.tools.includes('write') && !eff.tools.includes('command');
    return Boolean(n.readOnly || p.readOnly || toolsReadOnly || (n.chat || p.chat)?.permissions?.mode === 'readonly' || directoryPolicy(p.root).readOnly);
  };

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
    if (!hasHistory) {
      return text(n.brief || n.task || (p.nodes.length === 1 ? p.goal : '') || `开始执行节点 ${n.number}「${n.name}」`, 8000);
    }
    return '';
  }

  function canStartEmptyForNode(p, n) {
    if (!p || !n || active.has(n.id) || n.skipped) return false;
    const prompt = emptyPromptForNode(p, n);
    if (!prompt) return false;
    if (n.state === 'paused' || n.state === 'error') return true;
    return n.state === 'ready';
  }

  function composerPlaceholder(p, n) {
    if (!n) return '描述你想做的事，AI 会先陪你想清楚或摆出蓝图分工…';
    if (active.has(n.id)) return `正在运行 ${n.number}「${n.name}」——可直接输入插话引导、排队或点停止…`;
    if (n.state === 'paused') return `输入补充消息继续，或直接点发送恢复 ${n.number}…`;
    if (!((Number(n.requestCount) || 0) > 0 || n.messages?.length)) {
      return `直接点发送启动 ${n.number}「${n.name}」，或输入你的交代与 @文件…`;
    }
    return `和 ${n.number}「${n.name}」对话、@引用文件或调整方向…`;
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

  function subtreeIdsOf(p, rootId) {
    const out = [];
    const visit = (id) => {
      out.push(id);
      for (const child of p.nodes) {
        if (child.parent === id && !out.includes(child.id)) visit(child.id);
      }
    };
    visit(rootId);
    return out;
  }

  const displayNodeFor = p => ({ chat, lastAnswer, pendingKind, versions, ...item }) => {
    const resolved = effectiveIn(p, item);
    return {
      ...item,
      summary: item.summary || extractSummaryText(lastAnswer || ''),
      enabled: !item.skipped && item.enabled !== false,
      permission: chat?.permissions?.mode,
      effectiveModel: resolved.node?.model || item.model || p.model,
      effectiveRoot: resolved.effectiveRoot || p.root,
      versions: (versions || []).map(({ version, label, createdAt, msgCount }) => ({ version, label, createdAt, msgCount: msgCount || 0 }))
    };
  };

  const displayProject = ({ chat, ports, ...item }) => ({
    ...item,
    title: item.title || text(item.goal, 80) || '蓝图',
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
    positions: item.positions || {},
    proposals: item.proposals || [],
    inbox: item.inbox || []
  });

  function summarizeRecentProject(p) {
    const pPending = pendingForProject(p);
    const st = computeBlueprintSessionState({
      current: p,
      pending: pPending,
      rootAvailable: hasRoot(p.root),
      liveReviewIds
    });
    const runningCount = (p.nodes || []).filter(n => !n.skipped && (n.state === 'running' || n.state === 'stopping')).length;
    const inboxCount = (p.inbox?.length || 0) + pPending.filter(q => !p.inbox?.some(i => i.nodeId === q.channel)).length;
    return {
      id: p.id,
      title: text(p.title || p.goal, 60) || '未命名蓝图',
      goal: text(p.goal || p.title, 80),
      root: p.root,
      updated: p.updated || p.created || 0,
      phase: st?.phase || 'ready',
      nodeCount: (p.nodes || []).length,
      runningCount,
      inboxCount
    };
  }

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
    recent: projects.map(summarizeRecentProject)
  });

  function publish(save = false) {
    if (disposed) return;
    revision++;
    if (save && current) {
      current.updated = Date.now();
      syncBlueprintDiskFiles(current, attachmentStore);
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
    }, 60);
  }

  function bumpStruct(p) {
    if (!p) return;
    p.structSeq = (Number(p.structSeq) || 1) + 1;
    normalizeProjectTree(p);
  }

  function invalidateDownstreamFor(p, n) {
    const dirty = new Set([n.id]);
    for (const x of p.nodes) if ((x.deps || []).some(d => dirty.has(d))) {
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
      modelConfig: modelConfig || eff.modelConfig || n.modelConfig || n.chat?.modelConfig || (sameAsProject ? p.modelConfig || p.chat?.modelConfig : undefined),
      prompt: sendPrompt,
      fromGoalResource,
      serializedData,
      peerMeta,
      waitForReply: Boolean(waitForReply)
    });
  }

  function deliverOrQueueNote(p, { fromNode, toNode, text: noteBody, wantReply = false, hopDepth = 1, isReplyBack = false }) {
    if (disposed || !p || !fromNode || !toNode) return;
    const k = nodeKey(p, toNode);
    const header = isReplyBack
      ? `【纸条回话】\n${fromNode.number}「${fromNode.name}」回了你的纸条：\n\n${noteBody}`
      : `【纸条】\n${fromNode.number}「${fromNode.name}」递来一张纸条：\n\n${noteBody}` +
        (wantReply
          ? `\n\n【纸条要回】\n这是一张需要回话的纸条。请在本轮完成核查或处理后直接给出清晰答复，你的最终回复会自动递回给 ${fromNode.number}「${fromNode.name}」。`
          : '');
    const peerMeta = {
      surface: 'blueprint',
      surfaceLabel: isReplyBack ? '纸条回话' : '蓝图纸条',
      id: fromNode.id,
      number: fromNode.number,
      name: `${fromNode.number} ${fromNode.name}`,
      hopDepth,
      replyToNodeId: wantReply && !isReplyBack ? fromNode.id : ''
    };
    const dispatchNow = () => {
      if (disposed) return;
      void startNodeViaChat(p, toNode, { prompt: header, peerMeta }).catch(err => {
        toNode.state = 'error';
        toNode.error = text(String(err?.message || err), 1400);
        publish(true);
      });
    };
    if (active.has(toNode.id)) {
      const q = queuedNotesByNodeKey.get(k) || [];
      q.push({ dispatchNow });
      queuedNotesByNodeKey.set(k, q);
    } else {
      dispatchNow();
    }
  }

  function drainQueuedNotes(p, n) {
    if (disposed || active.has(n.id)) return false;
    const k = nodeKey(p, n);
    const q = queuedNotesByNodeKey.get(k);
    if (!q?.length) return false;
    const next = q.shift();
    if (!q.length) queuedNotesByNodeKey.delete(k);
    next.dispatchNow();
    return true;
  }

  function scheduleAutoNodes(targetProj = current) {
    if (!auto || disposed || !targetProj) return;
    let launched = false;
    for (const n of targetProj.nodes) {
      if (!auto || active.has(n.id) || n.skipped || n.state !== 'ready' || !readyIn(targetProj, n)) continue;
      // Do not auto-start pure spark/plan root nodes unless they are unstarted root tasks
      launched = true;
      void startNodeViaChat(targetProj, n, { prompt: emptyPromptForNode(targetProj, n) || n.task || n.brief }).catch(err => {
        n.state = 'error';
        n.error = text(String(err?.message || err), 1400);
        publish(true);
      });
    }
    const projBusy = [...active.values()].some(v => v.projectId === targetProj.id);
    if (!launched && !projBusy) {
      auto = false;
      publish();
    }
  }

  function buildBlueprintCustomTools(p, n, { currentHop = 0, onProposalCreated }) {
    const executeProposeNodes = async (args = {}, ctx = {}) => {
      try {
        const rawList = Array.isArray(args?.nodes) ? args.nodes : [];
        if (!rawList.length || rawList.length > 16) {
          return { text: 'propose_nodes 参数错误：nodes 必须包含 1 到 16 项。', isError: true };
        }
        const summary = text(args?.summary || '', 400);
        // Replace previous unconfirmed proposal from this same node if refining
        const existingIdx = (p.proposals || []).findIndex(pr => pr.fromNodeId === n.id);
        const propId = existingIdx >= 0 ? p.proposals[existingIdx].id : ('F' + (p.nextProposalSeq++));

        const keyToAssignedNum = new Map();
        const items = [];
        let addedCount = 0;

        for (let i = 0; i < rawList.length; i++) {
          const raw = rawList[i] || {};
          if (raw.delete === true) {
            const target = findIn(p, raw.node);
            if (!target) return { text: `propose_nodes 找不到要删除的节点：${raw.node}`, isError: true };
            if (target.id === n.id) return { text: '节点不能提议删除自己。', isError: true };
            items.push({
              delete: true,
              targetId: target.id,
              targetNumber: target.number,
              name: target.name
            });
            continue;
          }

          if (raw.node) {
            const target = findIn(p, raw.node);
            if (!target) return { text: `propose_nodes 找不到要修改的节点：${raw.node}`, isError: true };
            const meta = deriveKindTypeMaster({
              type: raw.type || target.type,
              master: raw.master ?? target.master,
              readOnly: raw.readOnly ?? target.readOnly
            });
            items.push({
              key: text(raw.key, 32) || target.number,
              editId: target.id,
              number: target.number,
              name: text(raw.name || target.name, 36),
              type: meta.type,
              master: meta.master,
              kind: meta.kind,
              task: text(raw.description || raw.task || target.task, 2000),
              brief: text(raw.brief || raw.description || raw.task || target.brief, 8000),
              afterRaw: typeof raw.after === 'string' ? raw.after.trim() : '',
              readOnly: meta.readOnly
            });
            if (raw.key) keyToAssignedNum.set(String(raw.key).trim(), target.number);
            continue;
          }

          addedCount++;
          if (p.nodes.length + addedCount > LIMIT) {
            return { text: `超出单张蓝图节点上限（最多 ${LIMIT} 个节点）。`, isError: true };
          }
          const assignedNumber = allocateNodeNumber(p);
          const itemKey = text(raw.key, 32) || assignedNumber;
          keyToAssignedNum.set(itemKey, assignedNumber);
          const meta = deriveKindTypeMaster({
            type: raw.type || 'agent',
            master: raw.master || '',
            readOnly: raw.readOnly
          });
          const name = text(raw.name, 36);
          const taskDesc = text(raw.description || raw.task || raw.brief, 2000);
          if (!name || !taskDesc) {
            return { text: `第 ${i + 1} 个新节点缺少 name 或 description。`, isError: true };
          }
          items.push({
            key: itemKey,
            number: assignedNumber,
            name,
            type: meta.type,
            master: meta.master,
            kind: meta.kind,
            task: taskDesc,
            brief: text(raw.brief || taskDesc, 8000),
            afterRaw: typeof raw.after === 'string' ? raw.after.trim() : n.number,
            readOnly: meta.readOnly
          });
        }

        // Resolve parent references (root, existing N#, or batch key)
        for (const it of items) {
          if (it.delete) continue;
          const ar = it.afterRaw;
          if (!ar) {
            it.afterNumber = it.editId ? '' : n.number;
          } else if (/^(root|none|null|顶层|根)$/i.test(ar)) {
            it.afterNumber = 'ROOT';
          } else if (keyToAssignedNum.has(ar)) {
            it.afterNumber = keyToAssignedNum.get(ar);
          } else {
            const target = findIn(p, ar);
            if (!target) {
              return { text: `无效的 after 引用「${ar}」：既不是已有节点编号，也不是同批节点的 key。`, isError: true };
            }
            it.afterNumber = target.number;
          }
          if (it.afterNumber === it.number) {
            return { text: `节点 ${it.number} 不能挂在自己后面。`, isError: true };
          }
        }

        const proposal = {
          id: propId,
          fromNodeId: n.id,
          fromNumber: n.number,
          fromName: n.name,
          summary: summary || `${n.number}「${n.name}」提出的分工方案`,
          createdAt: Date.now(),
          nodes: items
        };
        p.proposals ||= [];
        if (existingIdx >= 0) p.proposals[existingIdx] = proposal;
        else p.proposals.push(proposal);
        p.review = true;
        liveReviewIds.add(p.id);
        onProposalCreated?.();

        upsertInboxItem(p, {
          id: 'prop:' + propId,
          nodeId: n.id,
          number: n.number,
          nodeName: n.name,
          kind: 'proposal',
          proposalId: propId,
          text: proposal.summary
        });

        const bpDir = syncBlueprintDiskFiles(p, attachmentStore);
        publish(true);

        const mdCardLines = [
          `\n\n> 📋 **已向画布提交节点方案（${propId}）**${summary ? `：${summary}` : ''}`,
          ...items.map(it => it.delete
            ? `> - 🗑 删除 **${it.targetNumber}「${it.name}」**`
            : `> - **${it.number}「${it.name}」**（${it.type === 'expert' ? (it.master || 'expert') : 'agent'}${it.afterNumber && it.afterNumber !== 'ROOT' ? ` · 接在 ${it.afterNumber} 后` : it.afterNumber === 'ROOT' ? ' · 顶层根行' : ''}）：${it.task}`
          ),
          `> \n> *可在左侧画布核对灰节点，点击底部「确认」或「确认并启动」。*\n\n`
        ];
        try { ctx?.stream?.markdown?.(mdCardLines.join('\n')); } catch {}

        const assignedSummary = items.map(it => it.delete
          ? { action: 'delete', node: it.targetNumber }
          : {
              action: it.editId ? 'update' : 'create',
              number: it.number,
              name: it.name,
              after: it.afterNumber || 'unchanged',
              briefFile: bpDir ? path.join(bpDir, '节点', `${it.number}.md`) : `.blueprint/节点/${it.number}.md`
            }
        );
        return {
          text: `方案 ${propId} 已摆上画布（待用户确认后正式创建/生效）。分配结果：\n${JSON.stringify(assignedSummary, null, 2)}`,
          isError: false
        };
      } catch (err) {
        return { text: `propose_nodes 失败：${err?.message || err}`, isError: true };
      }
    };

    const executePassNote = async (args = {}, ctx = {}) => {
      try {
        const toRaw = text(args?.to, 64);
        const body = text(args?.text, MAX_NOTE_CHARS);
        if (!toRaw || !body) {
          return { text: 'pass_note 参数错误：必须提供目标节点 to 与正文 text。', isError: true };
        }
        const target = findIn(p, toRaw);
        if (!target) {
          const available = p.nodes.filter(x => x.id !== n.id).map(x => `${x.number}「${x.name}」`).join('、') || '无其他节点';
          return { text: `找不到目标节点「${toRaw}」。当前画布可投递节点：${available}`, isError: true };
        }
        if (target.id === n.id) {
          return { text: '不能给自己递纸条。', isError: true };
        }
        let wantReply = Boolean(args?.reply);
        let hopNote = '';
        if (wantReply && currentHop >= MAX_NOTE_HOPS) {
          wantReply = false;
          hopNote = '（已达到自动回话轮数上限，本次已转为单向通知，避免死循环）';
        }
        const now = Date.now();
        n.notes = [...(n.notes || []), {
          id: 'nt_' + randomUUID(),
          at: now,
          direction: 'out',
          peerId: target.id,
          peerNumber: target.number,
          peerName: target.name,
          text: body,
          replyWanted: wantReply
        }].slice(-60);
        target.notes = [...(target.notes || []), {
          id: 'nt_' + randomUUID(),
          at: now,
          direction: 'in',
          peerId: n.id,
          peerNumber: n.number,
          peerName: n.name,
          text: body,
          replyWanted: wantReply
        }].slice(-60);

        const targetBusy = active.has(target.id);
        deliverOrQueueNote(p, {
          fromNode: n,
          toNode: target,
          text: body,
          wantReply,
          hopDepth: currentHop + 1,
          isReplyBack: false
        });
        publish(true);

        const oneLine = body.replace(/\s+/g, ' ').slice(0, 120) + (body.length > 120 ? '…' : '');
        try {
          ctx?.stream?.markdown?.(`\n\n> 📨 **递纸条 → ${target.number}「${target.name}」**${wantReply ? '（需回话）' : ''}：${oneLine}\n\n`);
        } catch {}

        return {
          text: `纸条已${targetBusy ? '放入队列（对方当前忙完即读）' : '送达并唤醒'} ${target.number}「${target.name}」${wantReply ? '；对方本轮答复后会自动把【纸条回话】递回给你' : ''}${hopNote}。`,
          isError: false
        };
      } catch (err) {
        return { text: `pass_note 失败：${err?.message || err}`, isError: true };
      }
    };

    return [
      { definition: PROPOSE_NODES_DEFINITION, execute: executeProposeNodes },
      { definition: PASS_NOTE_DEFINITION, execute: executePassNote }
    ];
  }

  function applyProposalConfirm(p, proposalId, { autoStart = false } = {}) {
    must(p && Array.isArray(p.proposals), '当前没有待确认方案。');
    // Legacy review mode (when transformPlanOutput already materialized nodes directly without proposals[])
    if (!p.proposals.length && p.review) {
      p.review = false;
      liveReviewIds.delete(p.id);
      p.inbox = (p.inbox || []).filter(x => x.kind !== 'proposal');
      if (autoStart) {
        auto = true;
        scheduleAutoNodes(p);
      }
      publish(true);
      return [];
    }
    const targets = proposalId
      ? p.proposals.filter(pr => pr.id === proposalId)
      : [...p.proposals];
    must(targets.length > 0, '未找到对应的待确认方案。');

    const createdIds = [];
    for (const prop of targets) {
      // 1. Apply deletions
      const delIds = new Set();
      for (const it of prop.nodes || []) {
        if (it.delete && it.targetId) {
          for (const subId of subtreeIdsOf(p, it.targetId)) delIds.add(subId);
        }
      }
      if (delIds.size) {
        for (const remId of delIds) {
          const remNode = findIn(p, remId);
          if (active.has(remId)) pause(remId);
          void removeNodeSessionData(p.id, remId, remNode?.versions);
        }
        p.nodes = p.nodes.filter(x => !delIds.has(x.id));
      }

      // 2. Apply updates & creations (two-pass so batch sibling references resolve cleanly)
      const numToNode = new Map(p.nodes.map(x => [x.number, x]));
      for (const it of prop.nodes || []) {
        if (it.delete) continue;
        if (it.editId) {
          const existing = findIn(p, it.editId);
          if (existing && !active.has(existing.id)) {
            existing.name = text(it.name || existing.name, 36);
            existing.type = it.type || existing.type;
            existing.master = it.master ?? existing.master;
            existing.kind = it.kind || existing.kind;
            existing.task = text(it.task || existing.task, 2000);
            existing.brief = text(it.brief || it.task || existing.brief, 8000);
            existing.readOnly = Boolean(it.readOnly);
            numToNode.set(existing.number, existing);
          }
          continue;
        }
        const created = makeNode(p, {
          number: it.number,
          kind: it.kind || 'expert',
          type: it.type || 'agent',
          master: it.master || '',
          name: it.name,
          task: it.task,
          brief: it.brief || it.task,
          parent: null,
          readOnly: it.readOnly
        });
        p.nodes.push(created);
        numToNode.set(created.number, created);
        createdIds.push(created.id);
      }

      // 3. Wire parent links
      for (const it of prop.nodes || []) {
        if (it.delete || !it.afterNumber) continue;
        const targetNode = numToNode.get(it.number);
        if (!targetNode) continue;
        if (it.afterNumber === 'ROOT') {
          targetNode.parent = null;
          targetNode.deps = [];
        } else {
          const parentNode = numToNode.get(it.afterNumber) || findIn(p, prop.fromNodeId);
          if (parentNode && parentNode.id !== targetNode.id) {
            targetNode.parent = parentNode.id;
            targetNode.deps = [parentNode.id];
          }
        }
      }

      p.proposals = p.proposals.filter(pr => pr.id !== prop.id);
      p.inbox = (p.inbox || []).filter(x => x.proposalId !== prop.id);
    }

    if (!p.proposals.length) {
      p.review = false;
      liveReviewIds.delete(p.id);
    }
    bumpStruct(p);
    syncBlueprintDiskFiles(p, attachmentStore);

    if (autoStart) {
      auto = true;
      for (const cid of createdIds) {
        const cn = findIn(p, cid);
        if (cn && !active.has(cn.id) && cn.state === 'ready' && readyIn(p, cn)) {
          void startNodeViaChat(p, cn, { prompt: emptyPromptForNode(p, cn) }).catch(err => {
            cn.state = 'error';
            cn.error = text(String(err?.message || err), 1400);
            publish(true);
          });
        }
      }
      scheduleAutoNodes(p);
    }
    publish(true);
    return createdIds;
  }

  function beginNodeTurn(key, { request }) {
    must(!disposed, '蓝图已关闭。');
    const found = findByNodeKey(key);
    must(found, '未找到对应的蓝图节点。');
    const { p, n } = found;
    checkRoot(p.root);
    if (n.skipped) { n.skipped = false; n.enabled = true; }
    if (p.review && !p.proposals?.length && n.kind !== 'plan') {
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
    const peerFromPending = pendingPeerByNodeKey.get(key) || null;
    if (peerFromPending) pendingPeerByNodeKey.delete(key);

    // Blueprint 2.0: user speaking directly to a node clears its pending inbox item ("你开口即消")
    if (!peerFromPending) {
      clearInboxForNodeSpeech(p, n.id);
    }

    active.set(n.id, { projectId: p.id, readOnly, started: now, peerMeta: peerFromPending });
    p.runSeq = (Number(p.runSeq) || 0) + 1;
    p.lastRequestStarted = now;
    p.lastOutcome = 'running';
    if (!p.proposals?.length) liveReviewIds.delete(p.id);

    n.state = 'running';
    n.started = now;
    n.error = '';
    n.stream = '';
    n.tools = [];
    n.usage = null;
    n.pendingKind = '';
    n.requestCount = (Number(n.requestCount) || 0) + 1;

    const structChanged = Number(n.seenStructSeq) > 0 && Number(p.structSeq) > Number(n.seenStructSeq);
    n.seenStructSeq = Number(p.structSeq) || 1;

    const userText = text(request?.prompt, 4000);
    if (userText) {
      n.messages = [...(n.messages || []), {
        id: newMsgId(),
        role: 'user',
        content: userText,
        at: now,
        ...(peerFromPending ? { fromAi: peerFromPending } : {})
      }].slice(-MAX_NODE_MESSAGES);
    }

    const bpInfoDir = syncBlueprintDiskFiles(p, attachmentStore);
    publish(true);

    // Stream live in Blueprint 2.0! Keep transformPlanOutput for fallback if model emits raw JSON {"tasks":[...]}
    const expectPlanJson = false;
    const liveTools = new Map();
    const roundFiles = new Map();
    let proposalCreatedInTurn = false;

    const recordFile = (absOrRel, action = '更新', added, removed) => {
      if (typeof absOrRel !== 'string' || !absOrRel.trim()) return;
      const abs = path.isAbsolute(absOrRel) ? absOrRel : path.resolve(p.root, absOrRel);
      const rel = path.relative(p.root, abs);
      if (!rel || rel === '..' || path.isAbsolute(rel) || rel.startsWith('..' + path.sep)) return;
      if (rel.startsWith('.blueprint' + path.sep) || rel.startsWith('.blueprint/')) return;
      roundFiles.set(abs, { path: abs, relPath: rel.replace(/\\/g, '/'), action, added, removed });
    };

    const resolvedPersonaId = effNode?.personaId === '__none__' ? '' : (effNode?.personaId || p.personaId || '');
    const personaOverride = effNode?.personaId === '__none__'
      ? ''
      : (effNode?.personaId ? (personaOptions(service).library.find(item => item.id === effNode.personaId)?.text || '') : undefined);
    const resolvedModelConfig = effNode?.modelConfig || memberRequestOptions(effNode) || undefined;
    const currentHop = Number(peerFromPending?.hopDepth) || 0;
    const customTools = buildBlueprintCustomTools(p, n, {
      currentHop,
      onProposalCreated: () => { proposalCreatedInTurn = true; }
    });

    return {
      nodeKey: key,
      projectId: p.id,
      nodeId: n.id,
      root: p.root,
      effectiveRoot: safeEffRoot,
      readOnly,
      expectPlanJson,
      customTools,
      personaId: resolvedPersonaId,
      personaOverride,
      effectiveModel: effNode?.model || n.model || p.model,
      modelConfig: resolvedModelConfig,
      subagentOpts: !readOnly && effNode?.allowSubagents === true
        ? { enabled: true, maxActive: Number(effNode.maxSubagents) || 3 }
        : (effNode?.allowSubagents === false ? { enabled: false } : undefined),
      allowTool: Array.isArray(effNode?.tools)
        ? (name => name === PROPOSE_NODES_TOOL_NAME || name === PASS_NOTE_TOOL_NAME || memberAllowsTool(effNode, name))
        : null,
      confirmKind: Array.isArray(effNode?.confirm) && effNode.confirm.length ? ((name, args) => memberConfirmKind(effNode, name, args)) : null,
      checkWritePatch: effNode?.writeScope?.length ? ((name, args, rootDir) => memberWriteViolation(effNode, name, args, rootDir || safeEffRoot)) : null,
      instructions: buildNodeInstructions(p, n, {
        readOnly,
        promptLayer,
        effectiveRoot: safeEffRoot,
        bpInfoDir,
        structChanged
      }),
      onStreamText(accum) {
        n.stream = text(accum, 12000);
        publish();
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
        if (canceled || hasError || proposalCreatedInTurn) return { markdown: rawMarkdown };
        const trimmed = String(rawMarkdown || '').trim();
        const looksLikePlanJson = trimmed.includes('"tasks"') && trimmed.includes('{') && trimmed.includes('}');
        if (!looksLikePlanJson) return { markdown: rawMarkdown };
        try {
          const { summary, work } = legacyPlanFrom(p, n, trimmed);
          p.nodes = [n, ...work];
          normalizeProjectTree(p);
          p.review = true;
          liveReviewIds.add(p.id);
          auto = false;
          proposalCreatedInTurn = true;
          upsertInboxItem(p, {
            id: 'prop:legacy_' + n.id,
            nodeId: n.id,
            number: n.number,
            nodeName: n.name,
            kind: 'proposal',
            text: summary || `已生成 ${work.length} 个分工节点，待确认`
          });
          return { markdown: formatPlanMarkdown(summary, work) };
        } catch (err) {
          return { error: String(err?.message || err) };
        }
      },
      fallbackSummary() {
        if (proposalCreatedInTurn) {
          return '已向画布提交节点方案，请在左侧画布确认。';
        }
        if (roundFiles.size > 0) {
          return `已完成本轮处理（涉及 ${roundFiles.size} 个文件，可在「文件廊」标签页查看）。`;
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

        let cleanAnswer = text(answer, 12000);
        // Fallback: if a plan node emitted raw {"tasks":[...]} without calling propose_nodes
        if (!canceled && !error && !proposalCreatedInTurn && (n.master === 'plan' || n.kind === 'plan') && cleanAnswer.includes('"tasks"') && cleanAnswer.includes('{')) {
          const fallbackPlan = this.transformPlanOutput(cleanAnswer, { canceled: false, hasError: false });
          if (fallbackPlan?.markdown && fallbackPlan.markdown !== cleanAnswer) {
            cleanAnswer = fallbackPlan.markdown;
          }
        }

        if (cleanAnswer) {
          n.lastAnswer = cleanAnswer;
          n.summary = extractSummaryText(cleanAnswer, 120);
          n.messages = [
            ...(n.messages || []),
            { id: newMsgId(), role: canceled ? 'partial' : 'assistant', content: cleanAnswer, at: Date.now() }
          ].slice(-MAX_NODE_MESSAGES);
        }
        try { releaseFiles(n.id); } catch {}
        if (!canceled && !error && cleanAnswer && p.ports) {
          const downstreamIds = p.nodes.filter(x => (x.deps || []).includes(n.id)).map(x => x.id);
          applyReplyBoardAndEvents(p.ports, effNode, cleanAnswer, { fromId: n.id, deliverToIds: downstreamIds });
        }

        delete n.stream;
        n.needsInput = false;
        n.pendingKind = '';
        p.inbox = (p.inbox || []).filter(x => x.id !== `ask:${n.id}`);
        n.elapsed = Math.max(0, Date.now() - (n.started || Date.now()));
        const finishedJob = active.get(n.id);
        active.delete(n.id);

        if (canceled) {
          auto = false;
          n.state = 'paused';
          n.error = '';
        } else if (error) {
          auto = false;
          n.state = 'error';
          n.error = text(error, 1400);
        } else {
          n.state = 'done';
          n.error = '';
        }

        // Surface conversational questions in Inbox when a node finishes and waits for user reply
        if (!canceled && !error && cleanAnswer && !proposalCreatedInTurn && !finishedJob?.peerMeta?.replyToNodeId) {
          const tail = cleanAnswer.slice(-240).trim();
          if (/[?？]\s*$/.test(tail)) {
            upsertInboxItem(p, {
              id: 'reply:' + n.id,
              nodeId: n.id,
              number: n.number,
              nodeName: n.name,
              kind: 'question',
              text: extractSummaryText(tail, 100) || `${n.number} 提出了一个问题等你拍板`
            });
          }
        }

        // Auto-deliver reply note back to sender when pass_note had reply: true!
        const replyToId = finishedJob?.peerMeta?.replyToNodeId;
        if (!disposed && !canceled && !error && replyToId && cleanAnswer) {
          const sender = findIn(p, replyToId);
          if (sender && sender.id !== n.id) {
            const replyBody = text(cleanAnswer, MAX_NOTE_CHARS);
            const replyNow = Date.now();
            n.notes = [...(n.notes || []), {
              id: 'nt_' + randomUUID(),
              at: replyNow,
              direction: 'reply',
              peerId: sender.id,
              peerNumber: sender.number,
              peerName: sender.name,
              text: replyBody,
              replyWanted: false
            }].slice(-60);
            sender.notes = [...(sender.notes || []), {
              id: 'nt_' + randomUUID(),
              at: replyNow,
              direction: 'reply',
              peerId: n.id,
              peerNumber: n.number,
              peerName: n.name,
              text: replyBody,
              replyWanted: false
            }].slice(-60);
            deliverOrQueueNote(p, {
              fromNode: n,
              toNode: sender,
              text: replyBody,
              wantReply: false,
              hopDepth: (Number(finishedJob.peerMeta.hopDepth) || 1) + 1,
              isReplyBack: true
            });
          }
        }

        if (!active.size) {
          p.lastRequestEnded = Date.now();
          if (p.proposals?.length || (p.review && p.nodes.some(x => !x.skipped && x.kind === 'plan' && x.state === 'done'))) {
            p.lastOutcome = 'review';
          } else if (n.state === 'error' || p.nodes.some(x => !x.skipped && x.state === 'error')) {
            p.lastOutcome = 'error';
          } else if (n.state === 'paused') {
            p.lastOutcome = 'paused';
          } else if (n.state === 'done') {
            p.lastOutcome = 'done';
          }
        }

        syncBlueprintDiskFiles(p, attachmentStore);
        publish(true);
        setTimeout(() => { if (!disposed) void persistNodeSessionData(p, n); }, 40).unref?.();

        if (!disposed && !canceled) {
          const drained = drainQueuedNotes(p, n);
          if (!drained && n.state === 'done' && auto && current?.id === p.id) {
            scheduleAutoNodes(p);
          }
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
      if (nextNeedsInput) {
        if (!n.pendingKind) n.pendingKind = 'confirm';
        upsertInboxItem(p, {
          id: 'ask:' + n.id,
          nodeId: n.id,
          number: n.number,
          nodeName: n.name,
          kind: n.pendingKind === 'confirm' ? 'confirm' : 'ask',
          text: n.pendingKind === 'confirm' ? '等待审批操作权限' : '正在等你回答问题'
        });
      } else {
        p.inbox = (p.inbox || []).filter(x => x.id !== `ask:${n.id}`);
      }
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
      const sameDefault = info.model.vendor === p.model?.vendor && info.model.id === p.model?.id;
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

  function pause(id, projectScopeId = current?.id) {
    if (!id) auto = false;
    for (const [nId, job] of active) {
      if (id && nId !== id) continue;
      if (!id && projectScopeId && job.projectId !== projectScopeId) continue;
      const p = projects.find(x => x.id === job.projectId);
      const target = findIn(p, nId);
      if (target) {
        target.state = 'stopping';
        queuedNotesByNodeKey.delete(`${job.projectId}:${nId}`);
      }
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
    if (!nodeId && !['plan', 'direct', 'think', 'spark', 'agent'].includes(mode)) return input.layout({});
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
      catch {
        const list = await modelOptions();
        if (list?.[0]) return list[0];
        throw new Error('Chat 暂无最近使用的模型，请选择模型。');
      }
    }
    const { vendor, id } = typeof ref === 'string' ? { vendor: 'allde', id: ref } : ref;
    const model = (await modelOptions()).find(m => m.vendor === vendor && m.id === id)
      || (vendor && id ? { vendor, id, name: ref.name || id } : null);
    must(model?.id, '模型不可用，请重新选择。');
    return model;
  }

  function evictOldProjects() {
    const expired = projects.splice(PROJECT_LIMIT);
    for (const old of expired) {
      if (!/^bp_[a-f0-9-]{36}$/.test(old.id)) continue;
      pause(undefined, old.id);
      for (const oldNode of old.nodes || []) {
        void removeNodeSessionData(old.id, oldNode.id, oldNode.versions);
      }
      const dir = attachmentStore.teamAttDir(old.id);
      for (const a of old.attachments || []) if (typeof a.path === 'string' && path.dirname(a.path) === dir) {
        void fs.promises.unlink(a.path).catch(() => {});
      }
    }
  }

  function changeLegacyGraph(op, input) {
    const ids = (Array.isArray(input.ids) ? input.ids : input.nodeId ? [input.nodeId] : []).map(String).filter(Boolean);
    must(ids.length && ids.length <= LIMIT, '请选择要操作的节点。');
    const changed = new Set(ids);
    if (op === 'skip') {
      must(typeof input.skipped === 'boolean', '缺少 skipped 参数。');
      for (const id of ids) {
        const t = find(id);
        if (t && !active.has(t.id)) {
          t.skipped = input.skipped;
          t.enabled = !input.skipped;
        }
      }
      publish(true);
      return;
    }
    if (op === 'duplicate') {
      must(current.nodes.length + ids.length <= LIMIT, `每张蓝图最多 ${LIMIT} 个节点。`);
      const copies = new Map();
      for (const n of [...current.nodes]) {
        if (!changed.has(n.id)) continue;
        const newParent = input.detached === true ? null : (copies.get(n.parent) || n.parent);
        const copy = makeNode(current, {
          kind: n.kind === 'plan' || n.kind === 'think' ? 'expert' : n.kind,
          type: n.type,
          master: n.master,
          name: text(n.name, 30) + ' 副本',
          task: n.task,
          brief: n.brief,
          parent: newParent,
          deps: input.detached === true ? [] : (n.deps || []).map(d => copies.get(d) || d),
          readOnly: n.readOnly
        });
        for (const k of MEMBER_CUSTOM_KEYS) if (k !== 'tools' && n[k] != null) copy[k] = JSON.parse(JSON.stringify(n[k]));
        if (Array.isArray(n.allowedTools)) copy.allowedTools = [...n.allowedTools];
        copy.allowSubagents = n.allowSubagents === true;
        copy.maxSubagents = n.maxSubagents || 3;
        if (n.avatar) copy.avatar = n.avatar;
        if (n.model) copy.model = n.model;
        copies.set(n.id, copy.id);
        current.nodes.push(copy);
      }
      bumpStruct(current);
      return;
    }
    if (op === 'remove') {
      const toDelete = new Set();
      if (input.cascade !== false && ids.length === 1) {
        for (const subId of subtreeIdsOf(current, ids[0])) toDelete.add(subId);
      } else {
        for (const id of ids) toDelete.add(id);
      }
      for (const remId of toDelete) {
        const remNode = find(remId);
        if (active.has(remId)) pause(remId);
        void removeNodeSessionData(current.id, remId, remNode?.versions);
      }
      current.nodes = current.nodes.filter(n => !toDelete.has(n.id));
      for (const n of current.nodes) {
        if (toDelete.has(n.parent)) n.parent = null;
        n.deps = (n.deps || []).filter(d => !toDelete.has(d));
        if (!n.parent && n.deps[0]) n.parent = n.deps[0];
      }
      current.inbox = (current.inbox || []).filter(x => !toDelete.has(x.nodeId));
      if (current.ports?.feeds) current.ports.feeds = current.ports.feeds.filter(f => !toDelete.has(f.from) && !toDelete.has(f.to));
      if (current.peers) current.peers = current.peers.filter(e => !toDelete.has(e.from) && !toDelete.has(e.to));
      if (current.positions) for (const remId of toDelete) delete current.positions[remId];
      bumpStruct(current);
      return;
    }
    if (op === 'dependencies') {
      for (const n of current.nodes) {
        if (!changed.has(n.id)) continue;
        const deps = input.deps?.[n.id];
        must(!active.has(n.id) && Array.isArray(deps) && deps.every(id => id !== n.id && find(id)), '无效的前置依赖。');
        const uniq = [...new Set(deps)];
        n.deps = uniq;
        n.parent = uniq[0] || null;
      }
      bumpStruct(current);
    }
  }

  async function archiveAndResetNode(p, n) {
    if (active.has(n.id)) {
      pause(n.id, p.id);
    }
    await persistNodeSessionData(p, n);
    const hasHistory = (Number(n.requestCount) || 0) > 0 || (n.messages && n.messages.length > 0) || Boolean(n.lastAnswer);
    if (hasHistory) {
      const verNum = Number(n.currentVersion) || ((n.versions?.length || 0) + 1);
      const curSessionFile = sessionFilePath(p.id, n.id);
      const verSessionFile = sessionFilePath(p.id, n.id, verNum);
      const rawSession = readNodeSessionData(p, n);
      if (rawSession) {
        try { fs.writeFileSync(verSessionFile, rawSession, { mode: 0o600 }); } catch {}
      }
      n.versions = [
        ...(n.versions || []).filter(v => v.version !== verNum),
        {
          version: verNum,
          label: `第 ${verNum} 版`,
          createdAt: Date.now(),
          msgCount: (n.messages || []).length,
          summary: n.summary || extractSummaryText(n.lastAnswer || ''),
          messages: [...(n.messages || [])],
          lastAnswer: n.lastAnswer || '',
          files: [...(n.files || [])],
          tools: [...(n.tools || [])],
          state: n.state === 'done' ? 'done' : 'paused'
        }
      ].slice(-MAX_VERSIONS_PER_NODE);
      n.currentVersion = verNum + 1;
      try { await fs.promises.unlink(curSessionFile); } catch {}
    }
    await Promise.resolve(bridge.blueprintChat?.nodeSession?.({
      op: 'reset',
      key: nodeKey(p, n),
      recreate: true,
      root: p.root,
      config: nodeSessionConfig(p, n),
      model: n.model || p.model
    })).catch(() => {});
    invalidateDownstreamFor(p, n);
    clearInboxForNodeSpeech(p, n.id);
    Object.assign(n, {
      state: 'ready',
      requestCount: 0,
      tools: [],
      messages: [],
      files: [],
      usage: null,
      lastAnswer: '',
      summary: '',
      needsInput: false,
      pendingKind: '',
      error: '',
      elapsed: 0
    });
  }

  async function switchNodeVersion(p, n, targetVerNum) {
    must(!active.has(n.id), '节点正在运行，请先停止后再切换版本。');
    const verNum = Number(targetVerNum);
    const targetVer = (n.versions || []).find(v => v.version === verNum);
    must(targetVer, `未找到第 ${verNum} 版记录。`);

    // Save current live state into its currentVersion slot if it has messages
    await persistNodeSessionData(p, n);
    const curVer = Number(n.currentVersion) || 1;
    if (curVer !== verNum && ((n.messages && n.messages.length > 0) || n.lastAnswer)) {
      const rawCur = readNodeSessionData(p, n);
      if (rawCur) {
        try { fs.writeFileSync(sessionFilePath(p.id, n.id, curVer), rawCur, { mode: 0o600 }); } catch {}
      }
      n.versions = [
        ...(n.versions || []).filter(v => v.version !== curVer),
        {
          version: curVer,
          label: `第 ${curVer} 版`,
          createdAt: Date.now(),
          msgCount: (n.messages || []).length,
          summary: n.summary || extractSummaryText(n.lastAnswer || ''),
          messages: [...(n.messages || [])],
          lastAnswer: n.lastAnswer || '',
          files: [...(n.files || [])],
          tools: [...(n.tools || [])],
          state: n.state === 'done' ? 'done' : 'paused'
        }
      ].slice(-MAX_VERSIONS_PER_NODE);
    }

    // Load target version session file
    let verRaw;
    const verFp = sessionFilePath(p.id, n.id, verNum);
    try {
      if (fs.existsSync(verFp)) verRaw = fs.readFileSync(verFp, 'utf8');
    } catch {}
    n.currentVersion = verNum;
    n.messages = [...(targetVer.messages || [])];
    n.lastAnswer = targetVer.lastAnswer || '';
    n.summary = targetVer.summary || extractSummaryText(n.lastAnswer);
    n.files = [...(targetVer.files || [])];
    n.tools = [...(targetVer.tools || [])];
    n.requestCount = Math.max(1, n.messages.filter(m => m.role === 'user').length || 1);
    n.state = targetVer.state || (n.lastAnswer ? 'done' : 'paused');
    n.error = '';

    if (!verRaw) verRaw = synthesizeSessionDataFromMessages(p, n);
    if (verRaw) writeNodeSessionRaw(p, n, verRaw);

    await Promise.resolve(bridge.blueprintChat?.nodeSession?.({
      op: 'reset',
      key: nodeKey(p, n),
      recreate: true,
      root: p.root,
      config: nodeSessionConfig(p, n),
      model: n.model || p.model,
      serializedData: verRaw
    })).catch(() => {});
  }

  async function handle(input, native) {
    const { op, id, nodeId } = input;
    if (op === 'open' || op === 'state') return snapshot();
    if (op === 'replay') {
      const p = projects.find(item => item.id === id);
      must(!disposed && p, '这条蓝图记录已不可用，请选择其他记录。');
      const nodes = p.nodes.map(({ id: nId, number, name, kind, type, master, task, state, skipped, started, elapsed,
        model, messages, tools, files, notes, error }) => ({ id: nId, number, name, kind, type, master, task, state,
        skipped, started, elapsed, model, messages, tools, files, notes, error }));
      return { revision, current: { id: p.id, title: p.title, goal: p.goal, model: p.model, nodes }, pending: pendingForProject(p) };
    }
    if (op === 'input') return layoutInput(input);

    // Project-level management operations that do not require matching current.id upfront
    if (op === 'select') {
      const i = projects.findIndex(p => p.id === input.target);
      must(i >= 0, '蓝图不存在。');
      current = projects.splice(i, 1)[0];
      projects.unshift(current);
      if (current.root) picked.add(current.root);
      publish(true);
      return snapshot();
    }
    if (op === 'renameProject') {
      const targetProj = projects.find(p => p.id === (input.target || id || current?.id));
      must(targetProj, '蓝图不存在。');
      const nextTitle = text(input.title ?? input.name, 80);
      must(nextTitle, '蓝图名称不能为空。');
      targetProj.title = nextTitle;
      if (!targetProj.goal || targetProj.nodes.length === 0) targetProj.goal = nextTitle;
      syncBlueprintDiskFiles(targetProj, attachmentStore);
      publish(true);
      return snapshot();
    }
    if (op === 'deleteProject') {
      const targetId = input.target || id || current?.id;
      const idx = projects.findIndex(p => p.id === targetId);
      must(idx >= 0, '蓝图不存在。');
      const [removed] = projects.splice(idx, 1);
      pause(undefined, removed.id);
      for (const oldNode of removed.nodes || []) {
        void removeNodeSessionData(removed.id, oldNode.id, oldNode.versions);
      }
      if (current?.id === removed.id) {
        current = projects[0] || null;
      }
      publish(true);
      return snapshot();
    }
    if (op === 'createBlank' || op === 'openFolderProject') {
      const folder = input.root && path.isAbsolute(input.root) && fs.existsSync(input.root)
        ? input.root
        : rootNow();
      picked.add(folder);
      checkRoot(folder);
      const chosenModel = await resolveAiModelForBlueprint(input.model);
      const tplKey = TEMPLATES[input.template] ? input.template : 'blank';
      const tpl = TEMPLATES[tplKey];
      const folderBase = path.basename(folder) || '本地目录';
      const projTitle = text(input.title || (tplKey === 'blank' ? `${folderBase} · 蓝图` : `${folderBase} · ${tpl.title}`), 80);
      const projectId = 'bp_' + randomUUID();
      const now = Date.now();
      const proj = {
        id: projectId,
        title: projTitle,
        goal: text(input.goal || projTitle, 4000),
        root: folder,
        pickedRoot: true,
        direction: input.direction === 'horizontal' ? 'horizontal' : 'vertical',
        nextSeq: 0,
        structSeq: 1,
        nextProposalSeq: 1,
        model: chosenModel,
        nodes: [],
        proposals: [],
        inbox: [],
        ports: loadPortsState({}),
        peers: [],
        groups: [],
        collapsed: [],
        positions: {},
        mode: 'direct',
        personaId: '',
        chat: {
          config: { perm: { mode: directoryPolicy(folder).readOnly ? 'readonly' : 'ask', sandbox: false }, persona: '' },
          permissions: { mode: directoryPolicy(folder).readOnly ? 'readonly' : 'ask', categories: {} }
        },
        attachments: [],
        readOnly: directoryPolicy(folder).readOnly,
        review: false,
        created: now,
        updated: now,
        lastRequestStarted: 0,
        lastRequestEnded: 0,
        runSeq: 0,
        lastOutcome: 'idle'
      };
      const keyMap = new Map();
      for (const spec of tpl.nodes) {
        const parentNode = spec.after && spec.after !== 'root' ? keyMap.get(spec.after) : null;
        const created = makeNode(proj, {
          type: spec.type,
          master: spec.master,
          name: spec.name,
          task: spec.task,
          brief: spec.task,
          parent: parentNode?.id || null,
          readOnly: spec.readOnly
        });
        proj.nodes.push(created);
        keyMap.set(spec.key, created);
      }
      normalizeProjectTree(proj);
      syncBlueprintDiskFiles(proj, attachmentStore);
      current = proj;
      projects.unshift(proj);
      evictOldProjects();
      publish(true);
      return snapshot();
    }

    const reqProjectId = typeof input.projectId === 'string' && input.projectId ? input.projectId : id;
    if (op !== 'create') {
      must(!disposed && (current?.id || '') === reqProjectId, '蓝图已切换，请刷新后再操作。');
    }

    if (op === 'submitNode') {
      const n = find(nodeId);
      must(n, '请先选择节点。');
      return bridge.blueprintChat.submitNode(nodeKey(current, n));
    }

    if (op === 'create') {
      must(native, '请从蓝图的 Chat 输入框发送。');
      checkRoot(input.root);
      const goal = text(input.goal, 8000);
      const modeKey = ROLES[input.mode] ? input.mode : 'plan';
      const roleSpec = ROLES[modeKey];
      must(goal, '请填写目标并选择开始方式。');
      const model = input.model;
      const personaId = input.personaId || '';
      const projectId = 'bp_' + randomUUID();
      const attachments = saveChatContext(attachmentStore, projectId, native.payload);
      const now = Date.now();
      const proj = {
        id: projectId,
        title: text(goal, 60) || '新蓝图',
        root: input.root,
        pickedRoot: true,
        goal,
        direction: 'vertical',
        nextSeq: 0,
        structSeq: 1,
        nextProposalSeq: 1,
        model,
        modelConfig: native.chat?.modelConfig,
        nodes: [],
        proposals: [],
        inbox: [],
        ports: loadPortsState({}),
        peers: [],
        groups: [],
        collapsed: [],
        positions: {},
        mode: roleSpec.kind,
        personaId,
        personaName: personaOptions(service).library.find(p => p.id === personaId)?.name,
        chat: native.chat,
        attachments,
        readOnly: native.chat.permissions.mode === 'readonly' || directoryPolicy(input.root).readOnly,
        review: false,
        created: now,
        updated: now,
        lastRequestStarted: now,
        lastRequestEnded: 0,
        runSeq: 1,
        lastOutcome: 'running'
      };
      const first = makeNode(proj, {
        kind: roleSpec.kind,
        type: roleSpec.type,
        master: roleSpec.master,
        name: roleSpec.name,
        task: roleSpec.task,
        brief: goal,
        parent: null,
        readOnly: roleSpec.readOnly
      });
      first.state = 'running';
      first.started = now;
      proj.nodes.push(first);
      normalizeProjectTree(proj);
      syncBlueprintDiskFiles(proj, attachmentStore);

      current = proj;
      projects.unshift(proj);
      evictOldProjects();

      try {
        await startNodeViaChat(proj, first, {
          prompt: goal,
          fromGoalResource: native.goalResource,
          modelConfig: native.chat?.modelConfig
        });
      } catch (err) {
        first.state = 'error';
        first.error = text(String(err?.message || err), 1400);
        proj.lastRequestEnded = Date.now();
        proj.lastOutcome = 'error';
      }
      publish(true);
      return snapshot();
    }

    if (!current) throw new Error('请先创建或选择一张蓝图。');

    if (op === 'pause') {
      pause(nodeId, current.id);
      return snapshot();
    }
    if (op === 'direction') {
      current.direction = input.direction === 'horizontal' ? 'horizontal' : 'vertical';
      publish(true);
      return snapshot();
    }
    if (op === 'projectModel') {
      const model = await creationModel(input.model);
      current.model = model;
      if (input.modelConfig && typeof input.modelConfig === 'object') {
        current.modelConfig = { ...input.modelConfig };
      } else if (input.clearModelConfig) {
        delete current.modelConfig;
      }
      publish(true);
      return snapshot();
    }
    if (op === 'inboxDismiss') {
      if (input.itemId) {
        current.inbox = (current.inbox || []).filter(x => x.id !== input.itemId);
      } else {
        current.inbox = (current.inbox || []).filter(x => x.kind === 'proposal' || x.kind === 'confirm');
      }
      publish(true);
      return snapshot();
    }
    if (op === 'proposalConfirm') {
      checkRoot(current.root);
      applyProposalConfirm(current, input.proposalId, { autoStart: Boolean(input.autoStart) });
      return snapshot();
    }
    if (op === 'proposalReject') {
      const propId = input.proposalId;
      if (propId) {
        current.proposals = (current.proposals || []).filter(pr => pr.id !== propId);
        current.inbox = (current.inbox || []).filter(x => x.proposalId !== propId);
      } else {
        current.proposals = [];
        current.inbox = (current.inbox || []).filter(x => x.kind !== 'proposal');
      }
      if (!current.proposals?.length) {
        current.review = false;
        liveReviewIds.delete(current.id);
      }
      syncBlueprintDiskFiles(current, attachmentStore);
      publish(true);
      return snapshot();
    }
    if (op === 'proposalUpdate') {
      const prop = (current.proposals || []).find(pr => pr.id === input.proposalId) || current.proposals?.[0];
      must(prop, '未找到待确认方案。');
      if (input.action === 'removeItem') {
        prop.nodes = (prop.nodes || []).filter(it => (it.number || it.targetNumber) !== input.itemNumber);
        if (!prop.nodes.length) {
          current.proposals = current.proposals.filter(pr => pr.id !== prop.id);
          current.inbox = (current.inbox || []).filter(x => x.proposalId !== prop.id);
          if (!current.proposals.length) { current.review = false; liveReviewIds.delete(current.id); }
        }
      } else if (input.action === 'editItem') {
        const it = (prop.nodes || []).find(x => x.number === input.itemNumber);
        must(it, '未找到该方案节点。');
        if (input.name) it.name = text(input.name, 36);
        if (input.task !== undefined) it.task = text(input.task, 2000);
        if (input.brief !== undefined) it.brief = text(input.brief, 8000);
        if (input.type) {
          const meta = deriveKindTypeMaster({ type: input.type, master: input.master ?? it.master, readOnly: input.readOnly ?? it.readOnly });
          it.type = meta.type;
          it.master = meta.master;
          it.kind = meta.kind;
          it.readOnly = meta.readOnly;
        } else if (typeof input.readOnly === 'boolean') {
          it.readOnly = input.readOnly;
        }
        if (input.afterNumber) it.afterNumber = input.afterNumber;
      } else if (input.action === 'addItem') {
        const assigned = allocateNodeNumber(current);
        const meta = deriveKindTypeMaster({ type: input.type || 'agent', master: input.master || '', readOnly: input.readOnly });
        prop.nodes.push({
          key: assigned,
          number: assigned,
          name: text(input.name || '新节点', 36),
          type: meta.type,
          master: meta.master,
          kind: meta.kind,
          task: text(input.task || '补充节点工作', 2000),
          brief: text(input.brief || input.task || '补充节点工作', 8000),
          afterNumber: input.afterNumber || prop.fromNumber || 'ROOT',
          readOnly: meta.readOnly
        });
      }
      syncBlueprintDiskFiles(current, attachmentStore);
      publish(true);
      return snapshot();
    }
    if (op === 'startNode') {
      checkRoot(current.root);
      const n = find(nodeId);
      must(n, '请先选择节点。');
      must(!active.has(n.id), `${n.number}「${n.name}」正在运行中。`);
      if (n.skipped) { n.skipped = false; n.enabled = true; }
      const prompt = text(input.prompt || emptyPromptForNode(current, n) || n.brief || n.task || current.goal || `开始执行 ${n.number}「${n.name}」`, 16000);
      await startNodeViaChat(current, n, { prompt });
      publish(true);
      return snapshot();
    }
    if (op === 'openChat') {
      const n = find(nodeId);
      must(n, '请先选择节点。');
      await bridge.blueprintChat?.nodeSession?.({
        op: 'ensure',
        key: nodeKey(current, n),
        root: current.root,
        config: nodeSessionConfig(current, n),
        model: n.model || current.model,
        serializedData: readNodeSessionData(current, n)
      });
      return snapshot();
    }
    if (op === 'run' || op === 'startAll') {
      checkRoot(current.root);
      if (current.proposals?.length > 0) {
        must(input.confirm === true || op === 'startAll', '请先确认画布上的节点方案。');
        applyProposalConfirm(current, undefined, { autoStart: false });
      } else if (current.review) {
        must(input.confirm === true || op === 'startAll', '请先确认分工。');
        current.review = false;
        liveReviewIds.delete(current.id);
        current.inbox = (current.inbox || []).filter(x => x.kind !== 'proposal');
      }
      for (const n of current.nodes) {
        if (n.skipped || active.has(n.id)) continue;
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
      scheduleAutoNodes(current);
      publish(true);
      return snapshot();
    }
    if (op === 'add') {
      must(current.nodes.length < LIMIT, `每张蓝图最多 ${LIMIT} 个节点。`);
      const name = text(input.name, 36);
      const task = text(input.task || input.description || input.brief, 2000);
      const brief = text(input.brief || task, 8000);
      must(name && task, '请填写节点名称与职责说明。');

      const parentRef = input.noParent === true
        ? null
        : (input.parent !== undefined ? (input.parent ? find(input.parent) : null) : (nodeId ? find(nodeId) : null));
      const merge = current.nodes.find(x => x.kind === 'integrate');
      const parentId = parentRef && parentRef.kind !== 'integrate' ? parentRef.id : null;

      let fullBrief = brief;
      if (input.inheritContext && parentRef) {
        const parentSummary = text(parentRef.lastAnswer || parentRef.summary || '', 2500);
        if (parentSummary) {
          fullBrief = `${brief}\n\n---\n### 继承自上一层 ${parentRef.number}「${parentRef.name}」的上下文摘要\n${parentSummary}`;
        }
      }

      const meta = deriveKindTypeMaster({
        kind: input.kind || 'expert',
        type: input.type || 'agent',
        master: input.master || '',
        readOnly: input.readOnly
      });
      const extra = makeNode(current, {
        kind: meta.kind,
        type: meta.type,
        master: meta.master,
        name,
        task,
        brief: fullBrief,
        parent: parentId,
        deps: parentId ? [parentId] : (merge && input.noParent === true && current.nodes[0] ? [current.nodes[0].id] : []),
        readOnly: meta.readOnly
      });
      if (input.model) {
        extra.model = await creationModel(input.model);
      }
      if (input.modelConfig && typeof input.modelConfig === 'object') {
        extra.modelConfig = { ...input.modelConfig };
      }
      if (input.x != null && input.y != null && Number.isFinite(Number(input.x)) && Number.isFinite(Number(input.y))) {
        current.positions ||= {};
        current.positions[extra.id] = { x: Math.round(Number(input.x)), y: Math.round(Number(input.y)) };
      }
      if (merge && extra.id !== merge.id) {
        merge.deps = [...new Set([...(merge.deps || []), extra.id])];
        merge.state = 'ready';
        current.nodes.splice(current.nodes.indexOf(merge), 0, extra);
      } else {
        current.nodes.push(extra);
      }
      if (current.lastOutcome === 'done') current.lastOutcome = 'idle';
      bumpStruct(current);
      publish(true);
      return snapshot();
    }
    if (op === 'move') {
      const n = find(nodeId);
      must(n, '未找到要移动的节点。');
      const newParent = input.parent ? find(input.parent) : null;
      if (newParent) {
        const sub = new Set(subtreeIdsOf(current, n.id));
        must(!sub.has(newParent.id), '不能把节点挪到它自己的下游子节点下面。');
      }
      const nextParentId = newParent ? newParent.id : null;
      n.parent = nextParentId;
      n.deps = nextParentId ? [nextParentId] : [];
      const siblings = current.nodes.filter(x => x.id !== n.id && (x.parent || null) === nextParentId);
      siblings.sort((a, b) => (a.order || 0) - (b.order || 0));
      const targetOrder = Number.isInteger(Number(input.order))
        ? Math.max(0, Math.min(siblings.length, Number(input.order)))
        : siblings.length;
      siblings.splice(targetOrder, 0, n);
      siblings.forEach((item, idx) => { item.order = idx; });
      bumpStruct(current);
      publish(true);
      return snapshot();
    }
    if (['portProvider', 'portProviderMove', 'portProviderDelete', 'portProviderFlags', 'portFeed', 'portUnfeed', 'portFeedMode', 'portFeedVia', 'portBoardClear'].includes(op)) {
      current.ports ||= loadPortsState({});
      const validIds = new Set(current.nodes.map(x => x.id));
      const portInput = typeof input.id === 'string' && input.id.startsWith('bp_')
        ? { ...input, id: input.targetId ?? undefined }
        : input;
      const res = mutateGraphPorts(current.ports, { validMemberIds: validIds, nodeExists: k => validIds.has(k) }, op, portInput);
      publish(true);
      return { ...snapshot(), portResult: res };
    }
    if (op === 'layout') {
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
      return snapshot();
    }
    if (op === 'groups') {
      current.groups = cleanGraphGroups(input.groups, current.positions);
      publish(true);
      return snapshot();
    }
    if (op === 'collapse') {
      const ids = [].concat(input.ids || []).map(String).filter(Boolean);
      const set = new Set(current.collapsed || []);
      for (const k of ids) input.collapsed ? set.add(k) : set.delete(k);
      current.collapsed = [...set].slice(0, 500);
      publish(true);
      return snapshot();
    }
    if (op === 'peerEdge' || op === 'peerEdges') {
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
      return snapshot();
    }
    if (op === 'nodeEnabled') {
      const targetIds = Array.isArray(input.ids) ? input.ids.map(String) : (nodeId ? [String(nodeId)] : []);
      const targets = targetIds.map(find).filter(Boolean);
      must(targets.length > 0, '请先选择节点。');
      must(targets.every(t => !active.has(t.id)), '节点正在执行，请先停止。');
      const enabled = input.enabled === true;
      for (const t of targets) {
        t.enabled = enabled;
        t.skipped = !enabled;
      }
      if (current.lastOutcome === 'done') current.lastOutcome = 'idle';
      publish(true);
      return snapshot();
    }
    if (['dependencies', 'remove', 'duplicate', 'skip'].includes(op)) {
      changeLegacyGraph(op, input);
      if (current.lastOutcome === 'done') current.lastOutcome = 'idle';
      publish(true);
      return snapshot();
    }

    const n = find(nodeId);
    must(n, '请先选择节点。');

    if (op === 'mark') {
      const orderCycle = ['', 'yellow', 'red'];
      n.mark = input.mark !== undefined
        ? (['yellow', 'red'].includes(input.mark) ? input.mark : '')
        : orderCycle[(orderCycle.indexOf(n.mark || '') + 1) % orderCycle.length];
      publish(true);
    } else if (op === 'rename') {
      must(!active.has(n.id), '节点正在执行，请稍后重命名。');
      const name = text(input.name, 36); must(name, '节点名称不能为空。');
      n.name = name;
      bumpStruct(current);
      publish(true);
    } else if (op === 'model') {
      must(!active.has(n.id), '节点正在执行，请先停止后再切换模型。');
      const model = input.model ? await creationModel(input.model) : null;
      must(!active.has(n.id) && find(nodeId) === n, '节点已变化，请重新选择。');
      if (model) n.model = model; else delete n.model;
      if (input.modelConfig && typeof input.modelConfig === 'object') n.modelConfig = { ...input.modelConfig };
      else if (input.clearModelConfig || !model) delete n.modelConfig;
      void bridge.blueprintChat?.nodeSession?.({
        op: 'ensure',
        key: nodeKey(current, n),
        root: current.root,
        config: nodeSessionConfig(current, n),
        model: n.model || current.model,
        serializedData: readNodeSessionData(current, n)
      });
      publish(true);
    } else if (op === 'edit') {
      must(!active.has(n.id), '节点正在执行，请先停止后再编辑。');
      const name = text(input.name ?? n.name, 36);
      const task = text(input.task ?? n.task, 2000);
      const brief = text(input.brief ?? input.task ?? n.brief, 8000);
      must(name && (task || brief), '节点名称和职责说明不能为空。');
      if (input.type || input.master !== undefined) {
        const meta = deriveKindTypeMaster({
          type: input.type || n.type,
          master: input.master ?? n.master,
          readOnly: input.readOnly ?? n.readOnly
        });
        n.type = meta.type;
        n.master = meta.master;
        n.kind = meta.kind;
        n.readOnly = typeof input.readOnly === 'boolean' ? input.readOnly : meta.readOnly;
      } else if (typeof input.readOnly === 'boolean') {
        n.readOnly = input.readOnly;
      }
      n.name = name;
      n.task = task || text(brief, 2000);
      n.brief = brief || task;
      bumpStruct(current);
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
        n.readOnly = Boolean(rawPatch.readOnly);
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
      await archiveAndResetNode(current, n);
      if (current.lastOutcome === 'done') current.lastOutcome = 'idle';
      publish(true);
    } else if (op === 'switchVersion') {
      await switchNodeVersion(current, n, input.version);
      publish(true);
    } else {
      throw new Error('不支持的蓝图操作：' + op);
    }
    return snapshot();
  }

  async function resolveAiModelForBlueprint(rawModel) {
    if (rawModel) {
      return await creationModel(rawModel);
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
        number: n.number,
        nodeName: `${n.number} ${n.name}`,
        kind: n.kind,
        type: n.type,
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
            number: n.number,
            nodeKey: k,
            title: `${text(p.title || p.goal, 32) || '蓝图'} · ${n.number} ${n.name}（${n.state}）`,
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
        number: n.number,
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
        await handle({ op: 'select', target: p.id });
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
      const roleSpec = ROLES[mode] || ROLES.direct;
      const now = Date.now();
      const projectId = 'bp_' + randomUUID();
      const personaId = persona || '';
      const goalText = text(goal || 'AI 协同蓝图', 4000) || 'AI 协同蓝图';
      const proj = {
        id: projectId,
        title: text(goalText, 60),
        root: rootDir,
        pickedRoot: true,
        goal: goalText,
        direction: 'vertical',
        nextSeq: 0,
        structSeq: 1,
        nextProposalSeq: 1,
        model: chosenModel,
        nodes: [],
        proposals: [],
        inbox: [],
        ports: loadPortsState({}),
        peers: [],
        groups: [],
        collapsed: [],
        positions: {},
        mode: roleSpec.kind,
        personaId,
        personaName: personaOptions(service).library.find(p => p.id === personaId)?.name,
        chat: {
          config: { perm: { mode: roleSpec.readOnly ? 'readonly' : 'auto', sandbox: false }, persona: personaId },
          permissions: { mode: roleSpec.readOnly ? 'readonly' : 'auto', categories: {} }
        },
        attachments: [],
        readOnly: roleSpec.readOnly || directoryPolicy(rootDir).readOnly,
        review: false,
        created: now,
        updated: now,
        lastRequestStarted: 0,
        lastRequestEnded: 0,
        runSeq: 0,
        lastOutcome: 'idle'
      };
      const first = makeNode(proj, {
        kind: roleSpec.kind,
        type: roleSpec.type,
        master: roleSpec.master,
        name: roleSpec.name,
        task: roleSpec.task,
        brief: goalText,
        parent: null,
        readOnly: roleSpec.readOnly
      });
      proj.nodes.push(first);
      normalizeProjectTree(proj);
      syncBlueprintDiskFiles(proj, attachmentStore);
      current = proj;
      projects.unshift(proj);
      evictOldProjects();
      publish(true);
      const k = nodeKey(proj, first);
      return {
        projectId,
        nodeId: first.id,
        nodeKey: k,
        title: `${text(proj.title, 36)} · ${first.number} ${first.name}`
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
        throw new Error(`蓝图节点「${n.number} ${n.name}」正在运行，请稍后重试。`);
      }
      if (current !== p) {
        const idx = projects.indexOf(p);
        if (idx > 0) { projects.splice(idx, 1); projects.unshift(p); }
        current = p;
      }
      if (p.root) picked.add(p.root);
      if (model) {
        n.model = await creationModel(model);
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
        targetName: `${text(p.title || p.goal, 32)} · ${n.number} ${n.name}`,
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
        await handle({ op: 'select', target: args.project_id });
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
      queuedNotesByNodeKey.clear();
      pendingPeerByNodeKey.clear();
      clearTimeout(timer);
      bridge.blueprintChat?.setNodeTurnHooks?.({});
      syncStatus(true);
    }
  };
}
