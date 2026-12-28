// 蓝图（Blueprint）— 空间化分叉对话工作台。
// 每个节点就是一个干净的原生 ChatWidget 会话，画布渲染与「团队协作」共用 AllDeUnifiedCanvas 底层组件，
// 并直接与「主对话（分叉转入）」「团队协作（绑定成员）」「工作看板（事项拆解与交付）」「Skill（一键沉淀）」联动。
const vscode = require('vscode');
import path from 'node:path';
import fs from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { patchTargets } from './member-custom.mjs';
import { createCollabAttachmentStore, ocResolveFollowChatModel } from './collab-chat-parity.mjs';
import {
  cleanGraphGroups,
  cleanCollapsedIds,
  cleanNodePositions
} from './node-graph-core.mjs';

const STORE = 'allde.blueprint.projects.v1';
const PROJECT_LIMIT = 24;
const LIMIT = 48;
const MAX_NODE_MESSAGES = 60;
const MAX_NOTE_CHARS = 2000;
const MAX_VERSIONS_PER_NODE = 12;

// Match ChatSessionStatus in allde-chat-taskbar-badge.mjs (0 Failed, 1 Completed, 2 InProgress, 3 NeedsInput).
export const BLUEPRINT_STATUS_FAILED = 0;
export const BLUEPRINT_STATUS_COMPLETED = 1;
export const BLUEPRINT_STATUS_IN_PROGRESS = 2;
export const BLUEPRINT_STATUS_NEEDS_INPUT = 3;

const OS_TMP_PREFIX = (() => {
  try {
    const t = path.resolve(tmpdir()).replace(/\\/g, '/').replace(/\/+$/, '');
    return process.platform === 'win32' ? t.toLowerCase() : t;
  } catch {
    return '';
  }
})();
const TEMP_SCRATCH_PATH_RE = /(?:^|\/)(?:appdata\/local\/temp|\.allde\/tmp|\.blueprint|node_modules|\.git|\.cache|__pycache__|tmp|temp)(?:\/|$)/i;
const TEST_HARNESS_DIR_RE = /(?:^|\/)(?:tools|__tests__|tests|test|spec|e2e|bench|benchmark|fixtures|test-results|playwright-report)(?:\/|$)/i;
const TEST_HARNESS_NAME_RE = /(?:^|[-_.])(?:harness|probe|perf\d*|bench|benchmark|debug|verify|mock|fixture|test|spec|shot|screenshot)(?:[-_.\d]|$)/i;

function isTempOrScratchPath(absPath, relPath = '') {
  const normAbs = String(absPath || '').replace(/\\/g, '/');
  const cmpAbs = process.platform === 'win32' ? normAbs.toLowerCase() : normAbs;
  if (OS_TMP_PREFIX && (cmpAbs === OS_TMP_PREFIX || cmpAbs.startsWith(OS_TMP_PREFIX + '/'))) return true;
  const normRel = String(relPath || '').replace(/\\/g, '/');
  if (TEMP_SCRATCH_PATH_RE.test(normRel) || TEMP_SCRATCH_PATH_RE.test(normAbs)) return true;
  return false;
}

function isTestHarnessVisualPath(relOrAbs = '') {
  const norm = String(relOrAbs || '').replace(/\\/g, '/');
  if (!norm) return false;
  if (TEST_HARNESS_DIR_RE.test(norm)) return true;
  const base = norm.slice(norm.lastIndexOf('/') + 1);
  const stem = base.replace(/\.[^.]+$/, '');
  return TEST_HARNESS_NAME_RE.test(stem);
}

export const PROPOSE_NODES_TOOL_NAME = 'propose_nodes';
export const PASS_NOTE_TOOL_NAME = 'pass_note';

export const PROPOSE_NODES_DEFINITION = {
  name: PROPOSE_NODES_TOOL_NAME,
  description:
    '在蓝图画布上摆出待用户确认的节点方案（新增下游节点、修改未运行节点或提议删除节点），用户确认后生效。' +
    '需要拆分工作时直接调用此工具（禁止在正文输出裸 JSON）；单节点保持单一清晰职责（整图通常 2–6 个节点），并行兄弟节点的改动文件范围须互不重叠以避免写冲突。',
  inputSchema: {
    type: 'object',
    properties: {
      summary: {
        type: 'string',
        description: '一句话说明拆分思路。'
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
              description: '可选临时键名（如 "api"），供同批其他节点的 after 引用。'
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
              description: '节点名称（不超过 36 字）。'
            },
            task: {
              type: 'string',
              description: '该节点的具体事项、独占负责的文件/目录范围与明确验收标准。'
            },
            after: {
              type: 'string',
              description: '前置节点：填已有编号（如 "N0"）、同批 key，或填 "root" 作为顶层节点。省略则默认接在当前节点后面。'
            },
            readOnly: {
              type: 'boolean',
              description: '是否只读（仅调研/规划、不改文件）。默认 false。'
            },
            member: {
              type: 'string',
              description: '可选：指定由「团队协作」中哪个已有成员承接（填成员名称或 ID）。'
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
    '向同一张蓝图里的另一个节点（如 "N0"、"N1"）递纸条协同。对方空闲时立即唤醒处理，忙碌时排队送达；提问设 reply=true（对方答复后自动回传唤醒你），单向知会设 reply=false。',
  inputSchema: {
    type: 'object',
    properties: {
      to: {
        type: 'string',
        description: '目标节点编号（如 "N1"）或名称。'
      },
      text: {
        type: 'string',
        description: '纸条内容（最多 2000 字）。'
      },
      reply: {
        type: 'boolean',
        description: '是否需要对方回话。'
      }
    },
    required: ['to', 'text']
  }
};

const text = (s, max = 4000) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
const must = (condition, reason) => { if (!condition) throw new Error(reason); };

const START_MODES = {
  think: {
    name: '想明白',
    task: '围绕目标只读核实关键现状，厘清核心问题、边界约束与方案取舍，输出结构化结论。',
    readOnly: true
  },
  plan: {
    name: '帮我分工',
    task: '先只读梳理项目现状与目标边界（仅关键歧义向用户确认），明确后调用 propose_nodes 摆出职责正交、并行无写冲突的精炼节点方案（通常 2–6 个节点）。',
    readOnly: true
  },
  direct: {
    name: '直接做',
    task: '围绕目标直接推进只读核查、实现与验证；需要并行或分阶段推进时可调用 propose_nodes 扩展下游节点。',
    readOnly: false
  }
};

function newMsgId() {
  return 'm_' + randomUUID();
}

function extractSummaryText(md, maxLen = 140) {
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

function makeNode(p, opts = {}) {
  const number = typeof opts.number === 'string' && /^N\d+$/i.test(opts.number)
    ? opts.number.toUpperCase()
    : allocateNodeNumber(p);
  const seq = parseNumberSeq(number);
  if (seq >= (Number(p.nextSeq) || 0)) p.nextSeq = seq + 1;
  const parent = opts.parent ? String(opts.parent) : null;
  const deps = Array.isArray(opts.deps)
    ? [...new Set(opts.deps.filter(Boolean).map(String))]
    : (parent ? [parent] : []);
  const taskStr = text(opts.task ?? opts.brief ?? opts.description ?? '', 6000);
  return {
    id: typeof opts.id === 'string' && opts.id ? opts.id : randomUUID(),
    number,
    name: text(opts.name, 36) || '对话节点',
    task: taskStr,
    parent: parent || (deps[0] || null),
    order: Number.isFinite(Number(opts.order)) ? Number(opts.order) : 0,
    deps,
    summary: text(opts.summary || '', 160),
    readOnly: Boolean(opts.readOnly),
    skipped: Boolean(opts.skipped),
    ...(opts.proposed ? { proposed: true, proposalId: text(opts.proposalId || '', 64) } : {}),
    collabMemberId: text(opts.collabMemberId || '', 120),
    workItemId: text(opts.workItemId || '', 120) || null,
    workItemNumber: Number.isInteger(opts.workItemNumber) ? opts.workItemNumber : null,
    state: opts.state || 'ready',
    requestCount: Number(opts.requestCount) || 0,
    currentVersion: 1,
    versions: [],
    notes: [],
    seenStructSeq: 0,
    messages: [],
    files: [],
    tools: []
  };
}

function materializeProposals(p) {
  if (!p || !Array.isArray(p.proposals) || !p.proposals.length) return false;
  let changed = false;
  const numToNode = new Map((p.nodes || []).map(x => [x.number, x]));
  const idToNode = new Map((p.nodes || []).map(x => [x.id, x]));
  for (const prop of p.proposals) {
    if (!prop || !Array.isArray(prop.nodes)) continue;
    const createdNow = [];
    for (const it of prop.nodes) {
      if (!it || it.delete || it.editId) continue;
      const byNum = it.number ? numToNode.get(it.number) : null;
      let node = (it.nodeId && idToNode.get(it.nodeId))
        || (byNum && byNum.proposalId === prop.id ? byNum : null);
      if (!node) {
        node = makeNode(p, {
          id: it.nodeId || undefined,
          number: it.number,
          name: it.name,
          task: it.task,
          parent: null,
          readOnly: it.readOnly,
          collabMemberId: it.collabMemberId || '',
          proposed: true,
          proposalId: prop.id
        });
        p.nodes.push(node);
        idToNode.set(node.id, node);
        numToNode.set(node.number, node);
        it.nodeId = node.id;
        it.number = node.number;
        createdNow.push({ it, node });
        changed = true;
      } else {
        if (!node.proposed || node.proposalId !== prop.id) {
          node.proposed = true;
          node.proposalId = prop.id;
          changed = true;
        }
        if (it.nodeId !== node.id) { it.nodeId = node.id; changed = true; }
      }
    }
    for (const { it, node } of createdNow) {
      if (!it.afterNumber) continue;
      if (it.afterNumber === 'ROOT') {
        node.parent = null;
        node.deps = [];
      } else {
        const parentNode = numToNode.get(it.afterNumber) || idToNode.get(prop.fromNodeId);
        if (parentNode && parentNode.id !== node.id) {
          node.parent = parentNode.id;
          node.deps = [parentNode.id];
        }
      }
    }
  }
  return changed;
}

function normalizeProjectTree(p) {
  if (!p || !Array.isArray(p.nodes)) return;
  p.proposals = Array.isArray(p.proposals) ? p.proposals : [];
  materializeProposals(p);
  const validPropIds = new Set(p.proposals.map(pr => pr?.id).filter(Boolean));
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
    n.name = text(n.name, 36) || '对话节点';
    n.task = text(n.task || n.brief || '', 6000);
    delete n.brief;
    delete n.type;
    delete n.master;
    delete n.mark;
    delete n.allowedTools;
    n.readOnly = Boolean(n.readOnly || n.kind === 'think' || n.kind === 'plan');
    delete n.kind;
    if (n.proposed && (!n.proposalId || !validPropIds.has(n.proposalId))) {
      delete n.proposed;
      delete n.proposalId;
    }
    n.collabMemberId = text(n.collabMemberId || '', 120);
    n.workItemId = text(n.workItemId || '', 120) || null;
    n.workItemNumber = Number.isInteger(n.workItemNumber) ? n.workItemNumber : null;
    n.summary = text(n.summary || extractSummaryText(n.lastAnswer || ''), 160);
    n.currentVersion = Math.max(1, Number(n.currentVersion) || 1);
    n.versions = Array.isArray(n.versions) ? n.versions.slice(-MAX_VERSIONS_PER_NODE) : [];
    n.notes = Array.isArray(n.notes) ? n.notes.map(normalizeNote).filter(Boolean).slice(-60) : [];
    n.seenStructSeq = Number(n.seenStructSeq) || 0;
    byId.set(n.id, n);
  }

  // Ensure valid DAG/tree parent without cycles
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
  p.structSeq = Math.max(1, Number(p.structSeq) || 1);
  p.nextProposalSeq = Math.max(1, Number(p.nextProposalSeq) || 1);
  p.proposals = Array.isArray(p.proposals) ? p.proposals : [];
  p.autoApproveProposals = Boolean(p.autoApproveProposals);
  p.workItemId = text(p.workItemId || '', 120) || null;
  delete p.ports;
  delete p.peers;
  delete p.inbox;
  delete p.direction;
  p.title = text(p.title || p.goal || '未命名蓝图', 80) || '未命名蓝图';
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
  try {
    const settings = service?.read?.() || {};
    const library = (settings.personaLibrary || []).map(({ id, name, text: pText, prompt }) => ({ id, name, text: String(pText || prompt || '') }));
    const active = library.find(p => p.id === settings.personaSelection?.chat);
    return { library, defaultId: active?.id || '' };
  } catch {
    return { library: [], defaultId: '' };
  }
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

function nodeStateCn(n) {
  if (n.skipped) return '已跳过';
  if (n.needsInput) return '待确认';
  if (n.proposed && n.state === 'ready') return '待确认';
  if (n.state === 'running' || n.state === 'stopping') return '进行中';
  if (n.state === 'done') return '已完成';
  if (n.state === 'paused') return '已暂停';
  if (n.state === 'error') return '失败';
  return '待执行';
}

function buildDivisionMarkdown(p, resolveMember) {
  const byId = new Map((p.nodes || []).map(x => [x.id, x]));
  const lines = [
    `# ${p.title || text(p.goal, 60) || '蓝图'}`,
    '',
    `- **目标**：${p.goal || p.title || ''}`,
    `- **目录**：\`${p.root || ''}\``,
    '',
    '## 节点脉络',
    ''
  ];
  if (!p.nodes?.length) {
    lines.push('（尚无节点）');
  } else {
    lines.push('| 编号 | 名称 | 前置 | 状态 | 承接 | 任务摘要 |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const x of p.nodes) {
      const deps = (x.deps || []).map(id => byId.get(id)?.number).filter(Boolean).join(', ') || '—';
      const mem = x.collabMemberId ? (resolveMember?.(x.collabMemberId)?.name || '') : '';
      const cleanTask = String(x.task || '').replace(/\|/g, '｜').replace(/\r?\n/g, ' ').slice(0, 120);
      lines.push(`| ${x.number} | ${x.name} | ${deps} | ${nodeStateCn(x)} | ${mem || '对话 AI'} | ${cleanTask || '—'} |`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

function buildNodeBriefMarkdown(p, n, resolveMember) {
  const deps = prerequisites(p, n);
  const mem = n.collabMemberId ? resolveMember?.(n.collabMemberId) : null;
  const lines = [
    `# ${n.number} · ${n.name}`,
    '',
    `- **权限**：${n.readOnly ? '只读' : '可读写'}${mem ? ` · 协作成员：${mem.name}` : ''}`,
    `- **前置节点**：${deps.length ? deps.map(d => `${d.number}「${d.name}」`).join('、') : '无'}`,
    '',
    '## 任务交代',
    '',
    n.task || p.goal || '围绕当前节点目标开展工作。'
  ];
  if (n.files?.length) {
    lines.push('', '## 改动文件', '');
    for (const f of n.files) lines.push(`- \`${f.relPath || f.path}\`（${f.action || '更新'}）`);
  }
  if (n.lastAnswer) {
    lines.push('', '## 最新结论', '', String(n.lastAnswer).slice(0, 2000));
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

function syncBlueprintDiskFiles(p, attachmentStore, resolveMember) {
  if (!p?.id) return '';
  try {
    const bpDir = resolveBlueprintInfoDir(p, attachmentStore);
    const nodesDir = path.join(bpDir, '节点');
    fs.mkdirSync(nodesDir, { recursive: true });
    fs.writeFileSync(path.join(bpDir, '分工表.md'), buildDivisionMarkdown(p, resolveMember), 'utf8');
    for (const n of p.nodes || []) {
      fs.writeFileSync(path.join(nodesDir, `${n.number}.md`), buildNodeBriefMarkdown(p, n, resolveMember), 'utf8');
    }
    return bpDir;
  } catch {
    return '';
  }
}

// 极简位置感提示词：不塞全图长表、不塞上游原始长 JSON、不说教，需要细节时由 Agent 按需读文件。
function buildNodeInstructions(p, n, { readOnly, collabMember, role, structChanged }) {
  const upstream = prerequisites(p, n);
  const upLines = upstream.map(u => {
    const sum = u.summary || extractSummaryText(u.lastAnswer || '', 220);
    const files = (u.files || []).slice(0, 6).map(f => f.relPath).filter(Boolean);
    return `- ${u.number}「${u.name}」：${sum || nodeStateCn(u)}${files.length ? `（涉及：${files.join('、')}）` : ''}`;
  });
  // 同图节点列表不附实时状态（运行中/已完成），避免其他节点状态跳动导致当前节点 <runtime_context> 缓存失效；实时状态见 .blueprint/分工表.md
  const others = p.nodes
    .filter(x => x.id !== n.id && !x.skipped)
    .map(x => `${x.number}「${x.name}」`)
    .join('、');
  const safeTask = String(n.task || p.goal || '').replaceAll('@', '＠');
  const safeTitle = String(p.title || p.goal || '').replaceAll('@', '＠');

  const lines = [
    '<blueprint_context>',
    `蓝图：${safeTitle}（目录：${p.root}）`,
    `当前节点：${n.number}「${n.name}」${role ? ` · 岗位「${role.name}」` : ''}${collabMember ? ` · 协作成员「${collabMember.name}」` : ''}${readOnly ? ' · 只读规划' : ''}`,
    `本卡任务：${safeTask}`
  ];
  const roleInstr = role?.instructions || collabMember?.roleInstructions || '';
  if (roleInstr) {
    lines.push(`岗位职责：${String(roleInstr).trim().slice(0, 1000).replaceAll('@', '＠')}`);
  }
  if (upLines.length) {
    lines.push(`前置结论：\n${upLines.join('\n')}`);
  }
  if (others) {
    lines.push(`${structChanged ? '【结构已变更】' : ''}同图节点：${others}（实时进展按需读 .blueprint/分工表.md；跨节点协同调 pass_note，增改下游节点调 propose_nodes）`);
  } else {
    lines.push('工具指引：拆分下游任务调 propose_nodes（保持职责正交、文件不重叠、避免过度拆碎）。');
  }
  if (readOnly) {
    lines.push('规划准则：当前为只读节点，禁止写文件或执行写命令。简单咨询/澄清直接答复；需要多步实现时调研现状后调 propose_nodes 给出清晰正交的节点方案。');
    lines.push('产物与验收约束：若任务涉及可运行 HTML/游戏/可视化页面，规划下游实现与验收节点时须明确要求：交付节点调用 present_files 给出入口文件以展示画布预览；任何后台无头浏览器（Edge/Chrome/Chromium/Playwright/Puppeteer）自动化测试必须附带 --mute-audio 参数，禁止后台测试外放声音。');
  } else {
    lines.push('执行准则：严格聚焦本卡任务与文件范围（不越界修改其他进行中节点负责的文件），完成后按风险验证并简明汇报改动与结论。');
    lines.push('预览与静音：产出可运行的 HTML/游戏/可视化文件后，务必用 present_files 交付入口文件以便画布立即展示预览；若需在后台启动无头浏览器（Edge/Chrome/Chromium/Playwright/Puppeteer）做自动化验收，必须始终附带 --mute-audio 参数，禁止后台测试外放声音。');
  }
  lines.push('</blueprint_context>');
  return lines.join('\n');
}

function slugifySkillName(title, fallbackId = '') {
  const ascii = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  if (ascii.length >= 3) return 'bp-' + ascii;
  const tail = String(fallbackId || randomUUID()).replace(/^bp_/, '').replace(/[^a-z0-9]/gi, '').slice(0, 8).toLowerCase();
  return 'blueprint-' + (tail || 'flow');
}

function buildSkillMarkdownFromBlueprint(p, slug) {
  const activeNodes = (p.nodes || []).filter(n => !n.skipped);
  const byId = new Map(activeNodes.map(n => [n.id, n]));
  const childrenMap = new Map();
  for (const n of activeNodes) {
    for (const d of n.deps || []) {
      if (byId.has(d)) {
        const arr = childrenMap.get(d) || [];
        arr.push(n);
        childrenMap.set(d, arr);
      }
    }
  }
  const flowSteps = activeNodes.map((n, idx) => {
    const stepId = n.number.toLowerCase();
    const kids = childrenMap.get(n.id) || [];
    const nextStep = kids[0]
      ? kids[0].number.toLowerCase()
      : (activeNodes[idx + 1] && !(activeNodes[idx + 1].deps || []).length ? activeNodes[idx + 1].number.toLowerCase() : 'end');
    return {
      id: stepId,
      type: 'ai',
      name: `${n.number} · ${n.name}`,
      prompt: n.task || p.goal || n.name,
      ...(nextStep && nextStep !== 'end' ? { next: nextStep } : {})
    };
  });

  const desc = text(p.goal || p.title, 180).replace(/\r?\n/g, ' ') || '由蓝图沉淀的可复用流程';
  const lines = [
    '---',
    `name: ${slug}`,
    `description: ${JSON.stringify(desc)}`,
    '---',
    '',
    `# ${p.title || desc}`,
    '',
    `> 由蓝图沉淀生成，可在对话或自动化中直接按步骤复用。`,
    '',
    '## 执行步骤',
    ''
  ];
  for (const n of activeNodes) {
    const deps = (n.deps || []).map(d => byId.get(d)?.number).filter(Boolean);
    lines.push(`### ${n.number} · ${n.name}${deps.length ? `（前置：${deps.join(', ')}）` : ''}`);
    lines.push('');
    lines.push(n.task || '按目标完成本步。');
    if (n.summary) {
      lines.push('', `- 参考经验摘要：${n.summary}`);
    }
    lines.push('');
  }
  if (flowSteps.length) {
    lines.push('## 节点图', '', '```flow', JSON.stringify({ steps: flowSteps }, null, 2), '```', '');
  }
  return lines.join('\n');
}

export function computeBlueprintSessionState({ current, pending = [], storageError = '', rootAvailable = true, liveReviewIds = null } = {}) {
  if (!current?.id || !Array.isArray(current.nodes)) return null;
  const activeNodes = current.nodes.filter(n => !n.skipped);
  const hasProposals = Array.isArray(current.proposals) && current.proposals.length > 0;
  const planReview = Boolean(hasProposals || current.review);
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

export function computeBlueprintNodeSessionState({ project, node, pending = [], liveReviewIds = null } = {}) {
  if (!project?.id || !node?.id || node.skipped) return null;
  const nodePend = pending.find(q => q?.channel === node.id);
  const nodeProposal = Array.isArray(project.proposals) && project.proposals.some(pr => pr?.fromNodeId === node.id) && node.state === 'done';
  let phase = node.state || 'ready';
  let status;
  if (nodePend) {
    phase = nodePend.kind === 'confirm' ? 'confirm' : 'ask';
    status = BLUEPRINT_STATUS_NEEDS_INPUT;
  } else if (nodeProposal) {
    phase = 'review';
    status = liveReviewIds?.has?.(project.id) ? BLUEPRINT_STATUS_NEEDS_INPUT : undefined;
  } else if (node.state === 'running' || node.state === 'stopping') {
    phase = node.state;
    status = BLUEPRINT_STATUS_IN_PROGRESS;
  } else if (node.state === 'error') {
    phase = 'error';
    status = BLUEPRINT_STATUS_FAILED;
  } else if (node.state === 'done') {
    phase = 'done';
    status = BLUEPRINT_STATUS_COMPLETED;
  }
  const runSeq = Number(node.runSeq) || Number(node.requestCount) || 0;
  return {
    resource: `allde-blueprint://node/${project.id}/${node.id}`,
    id: `${project.id}:${node.id}`,
    label: text(node.number ? `${node.number} · ${node.name}` : node.name, 80) || '节点对话',
    phase,
    status,
    countInTaskbar: false,
    timing: {
      created: Number(project.created) || 0,
      lastRequestStarted: Number(node.lastRequestStarted ?? node.started) || 0,
      lastRequestEnded: Number(node.lastRequestEnded) || 0
    },
    lastRequestId: `${project.id}:${node.id}:${runSeq}:${phase}:${status ?? ''}`
  };
}

export function createBlueprint({
  context,
  bridge,
  service,
  workStore = null,
  output,
  workspaceRootPath,
  modelOptions,
  notify,
  onStatusChange,
  getStandalonePanels = null,
  panelOpen: initialPanelOpen = true
}) {
  const projects = context.workspaceState.get(STORE, []).filter(p => p?.id && Array.isArray(p.nodes));
  const active = new Map();
  const launching = new Set();
  const isNodeBusy = id => active.has(id) || launching.has(id);
  const pendingPeerByNodeKey = new Map();
  const queuedNotesByNodeKey = new Map();
  const liveReviewIds = new Set();
  const launchAt = Date.now();
  const seenByResource = new Map();
  const panelViews = new Map();
  const attachmentStore = createCollabAttachmentStore(path.join((context.storageUri || context.globalStorageUri).fsPath, 'blueprint'));
  const picked = new Set(projects.map(p => p.root).filter(Boolean));
  let current = projects[0] || null, revision = 0, timer, disposed = false, storageError = '';
  const pausedProjects = new Set();
  let panelOpen = initialPanelOpen !== false, lastStatusSig = '';

  // Collaboration member lookup (zero duplicate role/persona config inside Blueprint)
  function listCollabMembers() {
    try {
      const st = service?.read?.() || {};
      const roles = Array.isArray(st.roles) ? st.roles : [];
      const wsId = service?.currentWorkspaceId?.() || 'global';
      const snap = service?.staff?.snapshot?.(wsId) || service?.staff?.store?.read?.() || {};
      const employees = Array.isArray(snap.employees)
        ? snap.employees
        : (Array.isArray(service?.staff?.listMembers?.()) ? service.staff.listMembers() : []);
      return employees
        .filter(e => e && e.id && e.enabled !== false && e.kind !== 'mcp')
        .map(e => {
          const role = roles.find(r => r.id === e.roleId);
          const modelObj = e.model && typeof e.model === 'object' ? e.model : null;
          return {
            id: String(e.id),
            name: String(e.name || e.id),
            roleName: String(role?.name || e.roleId || ''),
            roleInstructions: String(e.prompt || e.goal || role?.instructions || ''),
            personaId: typeof e.personaId === 'string' ? e.personaId : '',
            model: modelObj?.vendor && modelObj?.id ? { vendor: modelObj.vendor, id: modelObj.id, name: modelObj.name || modelObj.id } : null,
            modelName: modelObj ? String(modelObj.name || modelObj.id || '') : '',
            modelConfig: e.modelConfig && typeof e.modelConfig === 'object' ? e.modelConfig : undefined,
            allowSubagents: e.allowSubagents === true,
            readOnly: Array.isArray(e.tools) && !e.tools.includes('write') && !e.tools.includes('command')
          };
        });
    } catch {
      return [];
    }
  }

  function listRoles() {
    try {
      const st = service?.read?.() || {};
      const roles = Array.isArray(st.roles) ? st.roles : [];
      return roles
        .filter(r => r && r.id && r.id !== 'observer' && r.name)
        .map(r => ({
          id: String(r.id),
          name: String(r.name),
          instructions: String(r.instructions || '')
        }));
    } catch {
      return [];
    }
  }

  function resolveRole(roleId) {
    if (!roleId) return null;
    const id = String(roleId).trim();
    if (!id) return null;
    return listRoles().find(r => r.id === id) || null;
  }

  function resolveCollabMember(ref) {
    if (!ref) return null;
    const raw = String(ref).trim();
    if (!raw) return null;
    const list = listCollabMembers();
    return list.find(m => m.id === raw || m.name === raw || m.name.toLowerCase() === raw.toLowerCase()) || null;
  }

  function describeWorkItem(workItemId) {
    if (!workItemId || !workStore?.get) return null;
    try {
      const item = workStore.get(workItemId);
      return item ? { id: item.id, number: item.number, title: item.title, status: item.status } : null;
    } catch {
      return null;
    }
  }

  function syncWorkItemOnBlueprintComplete(p) {
    if (!p?.workItemId || !workStore?.get || !workStore?.update) return;
    try {
      const item = workStore.get(p.workItemId);
      if (!item || ['done', 'cancelled', 'in_review'].includes(item.status)) return;
      const activeNodes = (p.nodes || []).filter(n => !n.skipped);
      if (!activeNodes.length || !activeNodes.every(n => n.state === 'done')) return;
      const summaryLines = [
        `蓝图「${p.title || p.goal}」已完成全部 ${activeNodes.length} 个节点：`,
        ...activeNodes.map(n => `- ${n.number}「${n.name}」：${n.summary || extractSummaryText(n.lastAnswer || '', 120) || '已完成'}`)
      ];
      const allFiles = [...new Set(activeNodes.flatMap(n => (n.files || []).map(f => f.relPath)).filter(Boolean))];
      if (allFiles.length) summaryLines.push(`涉及文件：${allFiles.slice(0, 15).join('、')}`);
      workStore.update(
        item.id,
        {
          expected_revision: item.revision,
          status: 'in_review',
          summary: summaryLines.join('\n')
        },
        { kind: 'agent', id: `blueprint:${p.id}`, name: '蓝图' }
      );
    } catch (err) {
      output?.appendLine?.(`[blueprint] sync work item failed: ${err?.message || err}`);
    }
  }

  function extractProposalRowsFromMarkdown(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) return [];
    const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
    let fm;
    while ((fm = fenceRe.exec(rawText)) !== null) {
      try {
        const parsed = JSON.parse(fm[1].trim());
        const arr = Array.isArray(parsed) ? parsed : (parsed?.nodes ?? parsed?.tasks ?? parsed?.items ?? parsed?.plan);
        if (Array.isArray(arr) && arr.length >= 1 && arr.length <= 16) {
          const rows = arr.map((it, idx) => {
            const name = text(it?.name || it?.title || it?.label || '', 36);
            const task = text(it?.task || it?.brief || it?.description || it?.prompt || '', 6000);
            if (!name || !task) return null;
            return {
              rawNode: typeof it?.node === 'string' ? it.node.trim() : (typeof it?.key === 'string' ? it.key.trim() : `N${idx + 1}`),
              name,
              task,
              afterRaw: typeof it?.after === 'string' ? it.after.trim() : '',
              readOnly: Boolean(it?.readOnly)
            };
          }).filter(Boolean);
          if (rows.length >= 1) return rows;
        }
      } catch {}
    }

    const lines = rawText.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim().startsWith('|')) continue;
      const block = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        block.push(lines[i].trim());
        i++;
      }
      if (block.length < 3) continue;
      const splitRow = row => row.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const header = splitRow(block[0]);
      const isSep = row => /^\s*\|?[\s:-]+(\|[\s:-]+)+\|?\s*$/.test(row);
      const dataStart = isSep(block[1]) ? 2 : 1;
      let numCol = header.findIndex(h => /^(?:节点|编号|node|id|#)$/i.test(h));
      if (numCol < 0) numCol = 0;
      let nameCol = header.findIndex((h, idx) => idx !== numCol && /名称|岗位|标题|name|title|role/i.test(h));
      if (nameCol < 0) nameCol = numCol === 0 ? 1 : 0;
      const roCol = header.findIndex(h => /只读|readonly|权限/i.test(h));
      const afterCol = header.findIndex(h => /前置|依赖|接在|after|deps|parent/i.test(h));
      let taskCol = header.findIndex((h, idx) => idx !== numCol && idx !== nameCol && idx !== roCol && idx !== afterCol && /任务|交代|说明|验收|内容|职责|task|brief|desc/i.test(h));
      if (taskCol < 0) {
        for (let c = header.length - 1; c >= 0; c--) {
          if (c !== numCol && c !== nameCol && c !== roCol && c !== afterCol) { taskCol = c; break; }
        }
      }
      const cleanToken = s => String(s || '').replace(/^[`*\s]+|[`*\s]+$/g, '').trim();
      const rows = [];
      for (let r = dataStart; r < block.length; r++) {
        if (isSep(block[r])) continue;
        const cells = splitRow(block[r]);
        const nodeToken = cleanToken(cells[numCol]);
        if (!/^N[1-9]\d*$/i.test(nodeToken)) continue;
        const name = text(cleanToken(cells[nameCol]), 36);
        const task = text((taskCol >= 0 ? cells[taskCol] : '') || name, 6000);
        if (!name || !task) continue;
        const roRaw = roCol >= 0 ? cleanToken(cells[roCol]) : '';
        const readOnly = /^(?:是|只读|true|yes|y|1)$/i.test(roRaw);
        const afterRaw = afterCol >= 0 ? cleanToken(cells[afterCol]) : '';
        rows.push({ rawNode: nodeToken.toUpperCase(), name, task, afterRaw, readOnly });
      }
      if (rows.length >= 2 && rows.length <= 16) return rows;
    }
    return [];
  }

  function recoverProposalFromNodeMessages(p, n) {
    if (!p || !n || p.nodes.length !== 1 || (p.proposals && p.proposals.length > 0)) return false;
    const candidates = [
      ...[...(n.messages || [])].reverse().filter(m => m?.role === 'assistant' && typeof m.content === 'string').map(m => m.content),
      typeof n.lastAnswer === 'string' ? n.lastAnswer : ''
    ].filter(Boolean);
    let rows = [];
    for (const content of candidates) {
      rows = extractProposalRowsFromMarkdown(content);
      if (rows.length) break;
    }
    if (!rows.length || p.nodes.length + rows.length > LIMIT) return false;

    const aliasToAssigned = new Map();
    const items = rows.map(row => {
      const assignedNumber = allocateNodeNumber(p);
      if (row.rawNode) aliasToAssigned.set(row.rawNode.toUpperCase(), assignedNumber);
      aliasToAssigned.set(assignedNumber.toUpperCase(), assignedNumber);
      return {
        key: row.rawNode || assignedNumber,
        number: assignedNumber,
        name: row.name,
        task: row.task,
        rawAfter: row.afterRaw,
        readOnly: Boolean(row.readOnly),
        collabMemberId: ''
      };
    });

    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      const explicit = it.rawAfter ? /^N\d+\b/i.exec(it.rawAfter)?.[0]?.toUpperCase() || it.rawAfter.toUpperCase() : '';
      let afterNumber = '';
      if (explicit && aliasToAssigned.has(explicit) && aliasToAssigned.get(explicit) !== it.number) {
        afterNumber = aliasToAssigned.get(explicit);
      } else {
        const refs = [...String(it.task || '').matchAll(/\b(N[1-9]\d*)\b/gi)]
          .map(m => aliasToAssigned.get(m[1].toUpperCase()))
          .filter(num => num && num !== it.number && items.slice(0, idx).some(prev => prev.number === num));
        if (refs.length) {
          afterNumber = refs[refs.length - 1];
        } else if (idx > 0 && /校验|验收|测试|联调|审查|review|交付/i.test(it.name)) {
          afterNumber = items[idx - 1].number;
        } else {
          afterNumber = n.number;
        }
      }
      delete it.rawAfter;
      it.afterNumber = afterNumber || n.number;
    }

    p.proposals = [{
      id: 'F' + (p.nextProposalSeq++),
      fromNodeId: n.id,
      fromNumber: n.number,
      fromName: n.name,
      summary: `${n.number}「${n.name}」提出的分工方案`,
      createdAt: Date.now(),
      nodes: items
    }];
    materializeProposals(p);
    normalizeProjectTree(p);
    p.review = true;
    n.tools = (n.tools || []).filter(t => !(t.name === PROPOSE_NODES_TOOL_NAME && t.error && !t.errorMessage));
    return true;
  }

  const DIRECT_EXEC_PROMPT_RE = /^(?:好[的呀吧]?[,，\s]*)?(?:那就|现在|请|麻烦|帮我)?(?:直接|开始|立即|马上)?(?:做吧|动手吧?|开干|开始做|直接做|直接写|开始写|直接实现|开始实现|写代码吧?|直接落盘|落盘吧|改吧|直接改)[\s!！。.,，~～]*$/i;

  function unlockNodeReadOnly(p, n) {
    if (!p || !n || directoryPolicy(p.root).readOnly) return false;
    let unlocked = false;
    if (n.readOnly) { n.readOnly = false; unlocked = true; }
    if (n.chat?.permissions?.mode === 'readonly') { n.chat.permissions.mode = 'ask'; unlocked = true; }
    if (n.chat?.config?.perm?.mode === 'readonly') { n.chat.config.perm.mode = 'ask'; unlocked = true; }
    if (p.nodes.length === 1 && p.nodes[0]?.id === n.id) {
      if (p.readOnly) { p.readOnly = false; unlocked = true; }
      if (p.chat?.permissions?.mode === 'readonly') { p.chat.permissions.mode = 'ask'; unlocked = true; }
      if (p.chat?.config?.perm?.mode === 'readonly') { p.chat.config.perm.mode = 'ask'; unlocked = true; }
    }
    return unlocked;
  }

  // Normalize & migrate saved Blueprint projects without re-running interrupted turns
  let recoveredOnBoot = false;
  for (const p of projects) {
    const validIds = new Set((p.nodes || []).map(x => x.id));
    p.positions = cleanNodePositions(p.positions || {}, validIds);
    p.groups = cleanGraphGroups(p.groups || [], p.positions);
    p.collapsed = cleanCollapsedIds(p.collapsed || []);
    for (const n of p.nodes) {
      n.messages = Array.isArray(n.messages) ? n.messages.map(normalizeMessage).filter(Boolean) : [];
      if (n.readOnly) {
        if (Array.isArray(n.files) && n.files.length) {
          n.files = [];
          recoveredOnBoot = true;
        } else {
          n.files = [];
        }
      } else if (Array.isArray(n.files)) {
        const dedup = new Map();
        const projCreated = Number(p.created) || 0;
        for (const f of n.files) {
          if (!f || typeof f.path !== 'string' || !f.path.trim()) continue;
          const normAbs = path.resolve(f.path);
          const relStr = String(f.relPath || (p.root ? path.relative(p.root, normAbs) : '')).replace(/\\/g, '/');
          if (isTempOrScratchPath(normAbs, relStr)) continue;
          if (f.action === '产物' || f.action === '素材') {
            if (isTestHarnessVisualPath(relStr)) continue;
            try {
              const st = fs.statSync(normAbs);
              if (!st.isFile()) continue;
              if (projCreated > 0 && st.mtimeMs < projCreated - 60000) continue;
            } catch {
              continue;
            }
          }
          const dk = process.platform === 'win32' ? normAbs.toLowerCase() : normAbs;
          dedup.set(dk, { ...f, path: normAbs });
        }
        if (dedup.size !== n.files.length) recoveredOnBoot = true;
        n.files = [...dedup.values()];
      } else {
        n.files = [];
      }
      n.tools = Array.isArray(n.tools) ? n.tools.filter(t => t && typeof t === 'object').map(t => ({ ...t, running: false })) : [];
      n.requestCount = Number(n.requestCount) || n.messages.filter(m => m.role === 'user').length || ((n.messages.length || n.lastAnswer) ? 1 : 0);
      n.skipped = n.skipped === true || n.enabled === false;
      delete n.enabled;
      delete n.needsInput;
      delete n.pendingKind;
      delete n.parkedQuestion;
      delete n.queued;
      if (['running', 'stopping'].includes(n.state)) { n.state = 'paused'; n.error = ''; }
    }
    normalizeProjectTree(p);
    if (p.nodes.length === 1 && !(p.proposals?.length) && p.nodes[0].tools?.some(t => t.name === PROPOSE_NODES_TOOL_NAME && t.error)) {
      if (recoverProposalFromNodeMessages(p, p.nodes[0])) {
        syncBlueprintDiskFiles(p, attachmentStore, resolveCollabMember);
        recoveredOnBoot = true;
      }
    }
  }
  if (recoveredOnBoot) {
    const bootData = projects.map(p => ({
      ...p,
      nodes: p.nodes.map(({ stream, needsInput, pendingKind, ...n }) => n)
    }));
    Promise.resolve(context.workspaceState.update(STORE, bootData)).catch(() => {});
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

  function pendingForProject(p) {
    if (!p) return [];
    const out = [];
    for (const n of p.nodes) {
      if (!n.skipped && n.needsInput) {
        const details = pendingConfirmByNodeId.get(n.id);
        const primary = Array.isArray(details) && details.length ? details[0] : null;
        out.push({
          id: `chat:${n.id}`,
          channel: n.id,
          number: n.number,
          kind: primary?.kind === 'question' ? 'question' : (primary?.kind === 'tool' || primary?.kind === 'elicitation' || n.pendingKind === 'confirm' ? 'confirm' : 'question'),
          rawKind: primary?.kind || (n.pendingKind === 'confirm' ? 'confirm' : 'question'),
          interactionId: primary?.id || '',
          sessionResource: primary?.sessionResource || nodeResourceById.get(n.id) || '',
          title: primary?.title || `${n.number} ${n.name} 等待确认`,
          message: primary?.message || '',
          detail: primary?.detail || '',
          questions: Array.isArray(primary?.questions) ? primary.questions : [],
          customOptions: Boolean(primary?.customOptions),
          options: Array.isArray(primary?.options) ? primary.options : [],
          canAlwaysAllow: Boolean(primary?.canAlwaysAllow)
        });
      }
    }
    return out;
  }
  const pending = () => pendingForProject(current);

  const nodeResourceById = new Map();
  const pendingConfirmByNodeId = new Map();
  function extractFollowUpQuestion(rawText) {
    const s = String(rawText || '').trim();
    if (!s) return '';
    const withoutCode = s.replace(/```[\s\S]*?```/g, '\n');
    const lines = withoutCode.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) return '';
    const tailLines = lines.slice(-8);
    const candidates = [];
    for (const rawLine of tailLines) {
      const line = rawLine.replace(/[`*_#>]+/g, '').replace(/\s+/g, ' ').trim();
      if (!line) continue;
      const parts = line.split(/(?<=[。！？!?])\s*/).map(x => x.trim()).filter(Boolean);
      for (const part of parts) {
        if (/https?:\/\/\S*\?/.test(part) && !/[？]$/.test(part)) continue;
        if (/[?？]["”’'）)\]]*$/.test(part) || /^(?:反问|询问|请问|请确认|需要确认)[:：]/.test(part)) {
          candidates.push(part.replace(/^(?:反问|询问)[:：]\s*/, '').trim() || part);
        }
      }
    }
    if (!candidates.length) return '';
    return candidates[candidates.length - 1].slice(0, 200);
  }
  function resolveNodeResource(p, n, hintResource) {
    if (typeof hintResource === 'string' && hintResource) {
      nodeResourceById.set(n.id, hintResource);
      return hintResource;
    }
    const cached = nodeResourceById.get(n.id);
    if (cached) return cached;
    const map = globalThis.__ocBlueprintNodeResourceMap;
    if (map && typeof map.entries === 'function') {
      const k = nodeKey(p, n);
      for (const [res, nk] of map.entries()) {
        if (nk === k) {
          nodeResourceById.set(n.id, res);
          return res;
        }
      }
    }
    return '';
  }
  function refreshNodePendingConfirmations(p, n, hintResource, attempt = 0) {
    const resStr = resolveNodeResource(p, n, hintResource);
    void Promise.resolve(vscode.commands.executeCommand('allde.chat.pendingConfirmations')).then(resp => {
      if (disposed || !n.needsInput) {
        pendingConfirmByNodeId.delete(n.id);
        return;
      }
      const items = Array.isArray(resp?.items) ? resp.items : [];
      const matched = resStr ? items.filter(it => String(it?.sessionResource || '') === resStr) : [];
      const prevSig = JSON.stringify(pendingConfirmByNodeId.get(n.id) || []);
      const nextSig = JSON.stringify(matched);
      if (matched.length) {
        pendingConfirmByNodeId.set(n.id, matched);
        if (matched[0]?.kind === 'question') n.pendingKind = 'question';
        else if (matched[0]?.kind) n.pendingKind = 'confirm';
      } else {
        pendingConfirmByNodeId.delete(n.id);
        if (attempt < 3) {
          setTimeout(() => {
            if (!disposed && n.needsInput) refreshNodePendingConfirmations(p, n, hintResource, attempt + 1);
          }, 220).unref?.();
        }
      }
      if (prevSig !== nextSig) publish(false);
    }).catch(() => {});
  }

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
    service?.requireCollaboration?.();
  }

  const findIn = (p, idOrNum) => {
    if (!p || !idOrNum) return undefined;
    const raw = String(idOrNum).trim();
    if (!raw) return undefined;
    const upper = raw.toUpperCase();
    const numPrefix = /^N(\d+)\b/i.exec(raw)?.[1] ?? (/^\d+$/.test(raw) ? raw : null);
    const numKey = numPrefix !== null ? `N${numPrefix}` : '';
    return p.nodes.find(n =>
      n.id === raw ||
      n.number === upper ||
      (numKey && n.number === numKey) ||
      n.name === raw
    );
  };
  const find = id => findIn(current, id);
  const readyIn = (p, n) => !n.skipped && (n.deps || []).every(id => findIn(p, id)) && prerequisites(p, n).every(x => x.state === 'done');

  const readsIn = (p, n) => {
    const mem = n.collabMemberId ? resolveCollabMember(n.collabMemberId) : null;
    return Boolean(n.readOnly || p.readOnly || mem?.readOnly || (n.chat || p.chat)?.permissions?.mode === 'readonly' || directoryPolicy(p.root).readOnly);
  };

  function effectiveModelForNode(p, n) {
    const mem = n?.collabMemberId ? resolveCollabMember(n.collabMemberId) : null;
    return n?.model || mem?.model || p?.model;
  }

  function nodeSessionConfig(p, n) {
    const ro = readsIn(p, n);
    const mem = n.collabMemberId ? resolveCollabMember(n.collabMemberId) : null;
    const baseCfg = (n.chat || p.chat)?.config;
    const persona = mem?.personaId || baseCfg?.persona || p.personaId || '';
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
    if (!hasHistory || n.state === 'ready') {
      const base = text(n.task || (p.nodes.length === 1 ? p.goal : '') || `开始执行 ${n.number}「${n.name}」`, 8000);
      const pendingNotes = !hasHistory
        ? (n.notes || []).filter(nt => nt && nt.direction === 'in' && nt.text)
        : [];
      if (pendingNotes.length) {
        const noteBlock = pendingNotes.slice(-8).map(nt => `- 来自 ${nt.peerNumber || ''}「${nt.peerName || ''}」：${nt.text}`).join('\n');
        return text(`${base}\n\n【上游/同图节点留给你的纸条】\n${noteBlock}`, 10000);
      }
      return base;
    }
    return '';
  }

  function canStartEmptyForNode(p, n) {
    if (!p || !n || active.has(n.id) || n.skipped) return false;
    const prompt = emptyPromptForNode(p, n);
    if (!prompt) return false;
    return n.state === 'paused' || n.state === 'error' || n.state === 'ready';
  }

  function composerPlaceholder(p, n) {
    if (!n) return '描述你想做的事，AI 会先陪你想明白或摆出蓝图分工…';
    if (isNodeBusy(n.id)) return `正在运行 ${n.number}「${n.name}」——可直接插话引导或点停止…`;
    if (n.state === 'paused') return `输入补充消息继续，或直接点发送恢复 ${n.number}…`;
    if (n.proposed && !((Number(n.requestCount) || 0) > 0 || n.messages?.length)) {
      return `待确认节点：可直接和 ${n.number}「${n.name}」提前对话，或点右上角「确认分工并执行」…`;
    }
    if (!((Number(n.requestCount) || 0) > 0 || n.messages?.length)) {
      return `直接点发送启动 ${n.number}「${n.name}」，或补充交代与 @文件…`;
    }
    return `和 ${n.number}「${n.name}」对话、@引用文件或调整方向…`;
  }

  function sessionColorLocal(st) {
    if (!st) return '';
    const live = st.status === BLUEPRINT_STATUS_IN_PROGRESS
      || st.status === BLUEPRINT_STATUS_NEEDS_INPUT
      || [st.timing?.created, st.timing?.lastRequestStarted, st.timing?.lastRequestEnded].some(t => typeof t === 'number' && t >= launchAt);
    if (!live) return '';
    if (st.status === BLUEPRINT_STATUS_NEEDS_INPUT) {
      seenByResource.delete(st.resource);
      return 'amber';
    }
    if (st.status === BLUEPRINT_STATUS_IN_PROGRESS) {
      seenByResource.delete(st.resource);
      return 'yellow';
    }
    if (st.status === BLUEPRINT_STATUS_FAILED || st.status === BLUEPRINT_STATUS_COMPLETED) {
      if (seenByResource.get(st.resource) === st.lastRequestId) return '';
      return st.status === BLUEPRINT_STATUS_FAILED ? 'red' : 'green';
    }
    return '';
  }

  function markResourceSeenIfTerminal(st) {
    if (!st || (st.status !== BLUEPRINT_STATUS_FAILED && st.status !== BLUEPRINT_STATUS_COMPLETED)) return false;
    if (seenByResource.get(st.resource) === st.lastRequestId) return false;
    seenByResource.set(st.resource, st.lastRequestId);
    return true;
  }

  function getStatusSnapshot() {
    if (disposed) return { panelOpen: false, session: null, sessions: [], bindings: {} };
    const standaloneEntries = typeof getStandalonePanels === 'function' ? (getStandalonePanels() || []) : [];
    const anyPanelOpen = panelOpen || standaloneEntries.length > 0;
    if (!anyPanelOpen && !active.size) return { panelOpen: false, session: null, sessions: [], bindings: {} };
    const sessions = [];
    const byRes = new Map();
    for (const p of projects) {
      const pPend = pendingForProject(p);
      const pSt = computeBlueprintSessionState({
        current: p,
        pending: pPend,
        storageError: current?.id === p.id ? storageError : '',
        rootAvailable: !!hasRoot(p.root),
        liveReviewIds
      });
      if (pSt) {
        sessions.push(pSt);
        byRes.set(pSt.resource, pSt);
      }
      for (const n of p.nodes || []) {
        const nSt = computeBlueprintNodeSessionState({ project: p, node: n, pending: pPend, liveReviewIds });
        if (nSt) {
          sessions.push(nSt);
          byRes.set(nSt.resource, nSt);
        }
      }
    }
    const primarySession = current ? byRes.get(`allde-blueprint://project/${current.id}`) || null : null;
    const mainView = panelViews.get('allde.workflows');
    const mainProjId = mainView ? (mainView.projectId || '') : (current?.id || '');
    const bindings = {
      'allde.workflows': {
        resources: projects.map(p => `allde-blueprint://project/${p.id}`),
        activeResources: mainProjId ? [
          `allde-blueprint://project/${mainProjId}`,
          ...(mainView?.nodeId ? [`allde-blueprint://node/${mainProjId}/${mainView.nodeId}`] : [])
        ] : []
      }
    };
    for (const entry of standaloneEntries) {
      if (!entry?.panelKey || !entry?.projectId) continue;
      if (entry.mode === 'node' && entry.nodeId) {
        const proj = projects.find(x => x.id === entry.projectId);
        const singleNode = (proj?.nodes || []).filter(x => !x.skipped).length <= 1;
        const nRes = `allde-blueprint://node/${entry.projectId}/${entry.nodeId}`;
        bindings[entry.panelKey] = {
          resources: [nRes],
          activeResources: [nRes, ...(singleNode ? [`allde-blueprint://project/${entry.projectId}`] : [])]
        };
      } else {
        const pRes = `allde-blueprint://project/${entry.projectId}`;
        const v = panelViews.get(entry.panelKey);
        bindings[entry.panelKey] = {
          resources: [pRes],
          activeResources: [pRes, ...(v?.nodeId ? [`allde-blueprint://node/${entry.projectId}/${v.nodeId}`] : [])]
        };
      }
    }
    return {
      panelOpen: anyPanelOpen,
      session: primarySession,
      sessions,
      bindings
    };
  }

  function markSeen(items = []) {
    if (!Array.isArray(items) || !items.length) return false;
    let changed = false;
    for (const it of items) {
      const res = typeof it?.resource === 'string' ? it.resource : '';
      if (!res.startsWith('allde-blueprint://')) continue;
      const reqId = typeof it.lastRequestId === 'string' ? it.lastRequestId : '';
      if (reqId && seenByResource.get(res) !== reqId) {
        seenByResource.set(res, reqId);
        changed = true;
      }
    }
    if (changed) publish();
    return changed;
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
    const mem = item.collabMemberId ? resolveCollabMember(item.collabMemberId) : null;
    const role = item.roleId ? resolveRole(item.roleId) : null;
    return {
      ...item,
      summary: item.summary || extractSummaryText(lastAnswer || ''),
      enabled: !item.skipped,
      permission: chat?.permissions?.mode,
      roleName: role?.name || '',
      collabMemberName: mem?.name || '',
      effectiveModel: effectiveModelForNode(p, item),
      versions: (versions || []).map(({ version, label, createdAt, msgCount }) => ({ version, label, createdAt, msgCount: msgCount || 0 }))
    };
  };

  const displayProject = ({ chat, ...item }) => ({
    ...item,
    title: item.title || text(item.goal, 80) || '蓝图',
    permission: chat?.permissions?.mode,
    workItem: describeWorkItem(item.workItemId),
    groups: item.groups || [],
    collapsed: item.collapsed || [],
    positions: item.positions || {},
    proposals: item.proposals || [],
    autoApproveProposals: Boolean(item.autoApproveProposals)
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
    return {
      id: p.id,
      title: text(p.title || p.goal, 60) || '未命名蓝图',
      goal: text(p.goal || p.title, 80),
      root: p.root,
      updated: p.updated || p.created || 0,
      phase: st?.phase || 'ready',
      stateColor: sessionColorLocal(st),
      nodeCount: (p.nodes || []).length,
      runningCount,
      pendingCount: pPending.length + (p.proposals?.length || 0)
    };
  }

  const snapshotFor = (projectId) => {
    const target = projectId ? projects.find(p => p.id === projectId) || null : current;
    return {
      revision,
      current: target && {
        ...displayProject(target),
        nodes: target.nodes.map(displayNodeFor(target)),
        attachments: (target.attachments || []).filter(a => !a.nodeId).map(({ name }) => ({ name }))
      },
      pending: pendingForProject(target),
      permission: directoryPolicy(target?.root || rootNow()).readOnly ? 'readonly' : target?.chat?.permissions?.mode || 'ask',
      root: rootNow(),
      storageError,
      rootAvailable: !target || !!hasRoot(target.root),
      roles: listRoles().map(({ id, name }) => ({ id, name })),
      collabMembers: listCollabMembers().map(({ id, name, roleName, modelName }) => ({ id, name, roleName, modelName })),
      recent: projectId ? (target ? [summarizeRecentProject(target)] : []) : projects.map(summarizeRecentProject)
    };
  };
  const snapshot = () => snapshotFor(null);

  function publish(save = false) {
    if (disposed) return;
    revision++;
    if (save && projects.length) {
      if (current) {
        current.updated = Date.now();
        syncBlueprintDiskFiles(current, attachmentStore, resolveCollabMember);
      }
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
    if (isNodeBusy(n.id)) return null;
    bridge.blueprintChat?.setNodeTurnHooks?.({
      beginTurn: beginNodeTurn,
      onStateChange: onNodeSessionState
    });
    const sendPrompt = text(prompt || emptyPromptForNode(p, n), 16000);
    must(sendPrompt, '节点任务内容为空。');
    const serializedData = readNodeSessionData(p, n);
    const mem = n.collabMemberId ? resolveCollabMember(n.collabMemberId) : null;
    const targetModel = effectiveModelForNode(p, n);
    const sameAsProject = !targetModel || (targetModel.vendor === p.model?.vendor && targetModel.id === p.model?.id);
    const k = nodeKey(p, n);
    if (peerMeta && typeof peerMeta === 'object') {
      pendingPeerByNodeKey.set(k, peerMeta);
    }
    launching.add(n.id);
    try {
      return await bridge.blueprintChat?.nodeSession?.({
        op: 'send',
        key: k,
        root: p.root,
        config: nodeSessionConfig(p, n),
        model: targetModel,
        modelConfig: modelConfig || n.modelConfig || mem?.modelConfig || n.chat?.modelConfig || (sameAsProject ? p.modelConfig || p.chat?.modelConfig : undefined),
        prompt: sendPrompt,
        fromGoalResource,
        serializedData,
        peerMeta,
        waitForReply: Boolean(waitForReply)
      });
    } finally {
      launching.delete(n.id);
    }
  }

  function deliverOrQueueNote(p, { fromNode, toNode, text: noteBody, wantReply = false, hopDepth = 1, isReplyBack = false }) {
    if (disposed || !p || !fromNode || !toNode) return;
    const k = nodeKey(p, toNode);
    const header = isReplyBack
      ? `【纸条回话】\n${fromNode.number}「${fromNode.name}」回了你的纸条：\n\n${noteBody}`
      : `【纸条】\n${fromNode.number}「${fromNode.name}」递来一张纸条：\n\n${noteBody}` +
        (wantReply
          ? `\n\n【纸条要回】\n请在本轮完成处理后直接给出答复，你的回复会自动递回给 ${fromNode.number}「${fromNode.name}」。`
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
        if (!active.has(toNode.id)) {
          toNode.state = 'error';
          toNode.error = text(String(err?.message || err), 1400);
          publish(true);
        }
      });
    };
    if (!isNodeBusy(toNode.id) && toNode.state === 'ready' && !wantReply && !isReplyBack) {
      // 目标节点尚未启动正式任务且无需回话：纸条已写入 toNode.notes，待其正式启动任务时自动附带，不提前唤醒
      return;
    }
    if (isNodeBusy(toNode.id)) {
      const q = queuedNotesByNodeKey.get(k) || [];
      q.push({ dispatchNow });
      queuedNotesByNodeKey.set(k, q);
    } else {
      dispatchNow();
    }
  }

  function drainQueuedNotes(p, n) {
    if (disposed || isNodeBusy(n.id)) return false;
    const k = nodeKey(p, n);
    const q = queuedNotesByNodeKey.get(k);
    if (!q?.length) return false;
    const next = q.shift();
    if (!q.length) queuedNotesByNodeKey.delete(k);
    next.dispatchNow();
    return true;
  }

  function scheduleAutoNodes(targetProj = current) {
    if (disposed || !targetProj || pausedProjects.has(targetProj.id)) return;
    // 待确认的新方案节点已由下方 n.proposed 拦截；已有确认节点在依赖完成后始终自动向后推进。
    for (const n of targetProj.nodes) {
      if (pausedProjects.has(targetProj.id) || isNodeBusy(n.id) || n.skipped || n.proposed || n.state !== 'ready' || !readyIn(targetProj, n)) continue;
      void startNodeViaChat(targetProj, n, { prompt: emptyPromptForNode(targetProj, n) || n.task }).catch(err => {
        if (!active.has(n.id)) {
          n.state = 'error';
          n.error = text(String(err?.message || err), 1400);
          publish(true);
        }
      });
    }
  }

  function buildBlueprintCustomTools(p, n, { currentHop = 0, onProposalCreated }) {
    const executeProposeNodes = async (args = {}, ctx = {}) => {
      try {
        let parsedArgs = args;
        if (typeof parsedArgs === 'string') {
          try { parsedArgs = JSON.parse(parsedArgs); } catch { parsedArgs = {}; }
        }
        let rawNodes = parsedArgs?.nodes ?? parsedArgs?.tasks ?? parsedArgs?.items ?? parsedArgs?.plan;
        if (typeof rawNodes === 'string') {
          try { rawNodes = JSON.parse(rawNodes); } catch { rawNodes = []; }
        }
        const rawList = Array.isArray(rawNodes) ? rawNodes : [];
        if (!rawList.length || rawList.length > 16) {
          return { text: 'propose_nodes 参数错误：nodes 必须包含 1 到 16 项。', isError: true };
        }
        const summary = text(parsedArgs?.summary || '', 400);
        const existingIdx = (p.proposals || []).findIndex(pr => pr.fromNodeId === n.id);
        const propId = existingIdx >= 0 ? p.proposals[existingIdx].id : ('F' + (p.nextProposalSeq++));

        const keyToAssignedNum = new Map();
        const registerAlias = (alias, assigned) => {
          const clean = String(alias || '').trim();
          if (!clean) return;
          keyToAssignedNum.set(clean, assigned);
          keyToAssignedNum.set(clean.toUpperCase(), assigned);
        };
        const normalizeAfterRaw = val => {
          if (Array.isArray(val)) {
            const first = val.find(v => typeof v === 'string' && v.trim());
            return first ? first.trim() : '';
          }
          if (typeof val === 'number' && Number.isFinite(val)) return `N${val}`;
          return typeof val === 'string' ? val.trim() : '';
        };
        const items = [];
        let addedCount = 0;

        for (let i = 0; i < rawList.length; i++) {
          const raw = rawList[i] || {};
          if (raw.delete === true) {
            const target = findIn(p, raw.node || raw.id || raw.name);
            if (!target) return { text: `propose_nodes 找不到要删除的节点：${raw.node || raw.id || raw.name}`, isError: true };
            if (target.id === n.id) return { text: '节点不能提议删除自己。', isError: true };
            items.push({
              delete: true,
              targetId: target.id,
              targetNumber: target.number,
              name: target.name
            });
            continue;
          }

          const matchedMember = raw.member ? resolveCollabMember(raw.member) : null;
          const existingTarget = raw.node ? findIn(p, raw.node) : undefined;

          if (existingTarget) {
            const nextName = text(raw.name || raw.title || raw.label || existingTarget.name, 36);
            const nextTask = text(raw.task || raw.brief || raw.description || raw.prompt || raw.goal || raw.details || raw.content || raw.instructions || existingTarget.task, 6000);
            items.push({
              key: text(raw.key, 32) || existingTarget.number,
              editId: existingTarget.id,
              number: existingTarget.number,
              name: nextName,
              task: nextTask,
              afterRaw: normalizeAfterRaw(raw.after ?? raw.deps ?? raw.parent),
              readOnly: typeof raw.readOnly === 'boolean' ? raw.readOnly : Boolean(existingTarget.readOnly),
              collabMemberId: matchedMember ? matchedMember.id : (existingTarget.collabMemberId || '')
            });
            registerAlias(raw.key, existingTarget.number);
            registerAlias(existingTarget.number, existingTarget.number);
            registerAlias(nextName, existingTarget.number);
            continue;
          }

          addedCount++;
          if (p.nodes.length + addedCount > LIMIT) {
            return { text: `超出单张蓝图节点上限（最多 ${LIMIT} 个节点）。`, isError: true };
          }
          const assignedNumber = allocateNodeNumber(p);
          const rawNodeAlias = typeof raw.node === 'string' ? raw.node.trim() : '';
          const itemKey = text(raw.key || rawNodeAlias, 32) || assignedNumber;
          const name = text(raw.name || raw.title || raw.label || rawNodeAlias || itemKey, 36);
          const taskDesc = text(raw.task || raw.brief || raw.description || raw.prompt || raw.goal || raw.details || raw.content || raw.instructions || name, 6000);
          if (!name || !taskDesc) {
            return { text: `第 ${i + 1} 个新节点缺少 name 或 task。`, isError: true };
          }
          registerAlias(itemKey, assignedNumber);
          registerAlias(rawNodeAlias, assignedNumber);
          registerAlias(assignedNumber, assignedNumber);
          registerAlias(name, assignedNumber);
          const explicitAfter = normalizeAfterRaw(raw.after ?? raw.deps ?? raw.parent);
          items.push({
            key: itemKey,
            number: assignedNumber,
            name,
            task: taskDesc,
            afterRaw: explicitAfter || n.number,
            readOnly: Boolean(raw.readOnly || raw.type === 'expert'),
            collabMemberId: matchedMember ? matchedMember.id : ''
          });
        }

        for (const it of items) {
          if (it.delete) continue;
          const ar = it.afterRaw;
          const arPrefix = /^N(\d+)\b/i.exec(ar)?.[0]?.toUpperCase() || '';
          if (!ar) {
            it.afterNumber = it.editId ? '' : n.number;
          } else if (/^(root|none|null|顶层|根)$/i.test(ar)) {
            it.afterNumber = 'ROOT';
          } else if (keyToAssignedNum.has(ar)) {
            it.afterNumber = keyToAssignedNum.get(ar);
          } else if (keyToAssignedNum.has(ar.toUpperCase())) {
            it.afterNumber = keyToAssignedNum.get(ar.toUpperCase());
          } else if (arPrefix && keyToAssignedNum.has(arPrefix)) {
            it.afterNumber = keyToAssignedNum.get(arPrefix);
          } else {
            const target = findIn(p, ar);
            it.afterNumber = target ? target.number : (it.editId ? '' : n.number);
          }
          if (it.afterNumber === it.number) {
            it.afterNumber = n.number === it.number ? 'ROOT' : n.number;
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
        if (existingIdx >= 0) {
          const staleIds = new Set(p.nodes.filter(x => x.proposed && x.proposalId === propId).map(x => x.id));
          if (staleIds.size) {
            for (const remId of staleIds) {
              const remNode = findIn(p, remId);
              if (active.has(remId)) pause(remId);
              void removeNodeSessionData(p.id, remId, remNode?.versions);
              if (p.positions) delete p.positions[remId];
            }
            p.nodes = p.nodes.filter(x => !staleIds.has(x.id));
          }
        }
        if (existingIdx >= 0) p.proposals[existingIdx] = proposal;
        else p.proposals.push(proposal);
        materializeProposals(p);
        normalizeProjectTree(p);
        const autoApproved = Boolean(p.autoApproveProposals);
        if (autoApproved) {
          applyProposalConfirm(p, propId, { autoStart: true });
          onProposalCreated?.();
        } else {
          p.review = true;
          liveReviewIds.add(p.id);
          onProposalCreated?.();
          syncBlueprintDiskFiles(p, attachmentStore, resolveCollabMember);
          publish(true);
        }

        const mdCardLines = [
          autoApproved
            ? `\n\n> 📋 **已自动同意并启用节点方案（${propId}）**${summary ? `：${summary}` : ''}`
            : `\n\n> 📋 **已向画布提交节点方案（${propId}）**${summary ? `：${summary}` : ''}`,
          ...items.map(it => {
            if (it.delete) return `> - 🗑 删除 **${it.targetNumber}「${it.name}」**`;
            const mem = it.collabMemberId ? resolveCollabMember(it.collabMemberId) : null;
            const afterLabel = it.afterNumber && it.afterNumber !== 'ROOT' ? ` · 接在 ${it.afterNumber} 后` : '';
            return `> - **${it.number}「${it.name}」**${mem ? `（@${mem.name}）` : ''}${afterLabel}：${text(it.task, 120)}`;
          }),
          autoApproved
            ? `> \n> *已开启「自动推进」，节点已自动落盘并将按依赖自动执行。*\n\n`
            : `> \n> *可在左侧画布调整或点击右上角「确认分工并执行」。*\n\n`
        ];
        try { ctx?.stream?.markdown?.(mdCardLines.join('\n')); } catch {}

        const assignedSummary = items.map(it => it.delete
          ? { action: 'delete', node: it.targetNumber }
          : { action: it.editId ? 'update' : 'create', number: it.number, name: it.name, after: it.afterNumber || 'unchanged' }
        );
        return {
          text: autoApproved
            ? `方案 ${propId} 已自动同意并启用（已开启「自动推进」）。节点列表：\n${JSON.stringify(assignedSummary)}`
            : `方案 ${propId} 已摆上画布（待用户确认）。节点列表：\n${JSON.stringify(assignedSummary)}`,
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
          return { text: `找不到目标节点「${toRaw}」。可投递节点：${available}`, isError: true };
        }
        if (target.id === n.id) {
          return { text: '不能给自己递纸条。', isError: true };
        }
        let wantReply = Boolean(args?.reply);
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
        const deferredUntilStart = !targetBusy && target.state === 'ready' && !wantReply;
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
          text: deferredUntilStart
            ? `纸条已留给 ${target.number}「${target.name}」（对方尚未启动正式任务，启动时会自动附带阅读）。`
            : `纸条已${targetBusy ? '放入队列（对方忙完即读）' : '送达并唤醒'} ${target.number}「${target.name}」${wantReply ? '；对方答复后会自动回传给你' : ''}。`,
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

  function applyProposalConfirm(p, proposalId, { autoStart = true } = {}) {
    must(p && Array.isArray(p.proposals), '当前没有待确认方案。');
    pausedProjects.delete(p.id);
    if (!p.proposals.length && p.review) {
      p.review = false;
      liveReviewIds.delete(p.id);
      if (autoStart) {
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

      const numToNode = new Map(p.nodes.map(x => [x.number, x]));
      for (const it of prop.nodes || []) {
        if (it.delete) continue;
        if (it.editId) {
          const existing = findIn(p, it.editId);
          if (existing && !active.has(existing.id)) {
            existing.name = text(it.name || existing.name, 36);
            existing.task = text(it.task || existing.task, 6000);
            existing.readOnly = Boolean(it.readOnly);
            if (it.collabMemberId !== undefined) existing.collabMemberId = text(it.collabMemberId, 120);
            numToNode.set(existing.number, existing);
          }
          continue;
        }
        const existingProposed = (it.nodeId && findIn(p, it.nodeId))
          || p.nodes.find(x => x.proposalId === prop.id && x.number === it.number);
        if (existingProposed) {
          delete existingProposed.proposed;
          delete existingProposed.proposalId;
          numToNode.set(existingProposed.number, existingProposed);
          createdIds.push(existingProposed.id);
        } else {
          const created = makeNode(p, {
            number: it.number,
            name: it.name,
            task: it.task,
            parent: null,
            readOnly: it.readOnly,
            collabMemberId: it.collabMemberId || ''
          });
          p.nodes.push(created);
          numToNode.set(created.number, created);
          createdIds.push(created.id);
        }
      }

      for (const x of p.nodes) {
        if (x.proposalId === prop.id) { delete x.proposed; delete x.proposalId; }
      }

      for (const it of prop.nodes || []) {
        if (it.delete || !it.afterNumber || it.nodeId) continue;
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
    }

    if (!p.proposals.length) {
      p.review = false;
      liveReviewIds.delete(p.id);
    }
    bumpStruct(p);
    syncBlueprintDiskFiles(p, attachmentStore, resolveCollabMember);

    if (autoStart) {
      scheduleAutoNodes(p);
    }
    publish(true);
    return createdIds;
  }

  function beginNodeTurn(key, { request, updateTicket } = {}) {
    must(!disposed, '蓝图已关闭。');
    const found = findByNodeKey(key);
    must(found, '未找到对应的蓝图节点。');
    const { p, n } = found;
    const isUpdateResume = Boolean(updateTicket && updateTicket.surface === 'blueprint');
    checkRoot(p.root);
    pausedProjects.delete(p.id);
    if (n.skipped) n.skipped = false;
    if (p.review && !p.proposals?.length) {
      p.review = false;
      liveReviewIds.delete(p.id);
    }
    if (request?.model?.vendor && request?.model?.id) {
      const m = { vendor: request.model.vendor, id: request.model.id, name: request.model.name || request.model.id };
      const prev = n.model || p.model;
      if (prev && (prev.vendor !== m.vendor || prev.id !== m.id)) delete n.modelConfig;
      if (m.vendor !== p.model?.vendor || m.id !== p.model?.id) n.model = m;
      else delete n.model;
    }
    if (request?.modelConfiguration && typeof request.modelConfiguration === 'object' && !Array.isArray(request.modelConfiguration)) {
      n.modelConfig = { ...request.modelConfiguration };
    }
    const collabMember = n.collabMemberId ? resolveCollabMember(n.collabMemberId) : null;
    const now = Date.now();
    const peerFromPending = pendingPeerByNodeKey.get(key) || null;
    if (peerFromPending) pendingPeerByNodeKey.delete(key);
    const prevState = n.state;
    const isPeerNoteOnUnstarted = Boolean(peerFromPending && (prevState === 'ready' || prevState === 'paused'));
    if (!isUpdateResume && !isPeerNoteOnUnstarted) invalidateDownstreamFor(p, n);

    const hasPriorTurns = (Number(n.requestCount) || 0) >= 1 || Boolean(n.messages?.length);
    if (!isUpdateResume && !peerFromPending && hasPriorTurns && readsIn(p, n) && DIRECT_EXEC_PROMPT_RE.test(String(request?.prompt || '').trim())) {
      if (unlockNodeReadOnly(p, n)) {
        void bridge.blueprintChat?.nodeSession?.({
          op: 'ensure',
          key,
          root: p.root,
          config: nodeSessionConfig(p, n),
          model: effectiveModelForNode(p, n)
        });
      }
    }
    const readOnly = readsIn(p, n);
    const permissionMode = nodeSessionConfig(p, n).perm?.mode || (readOnly ? 'readonly' : 'ask');

    active.set(n.id, { projectId: p.id, readOnly, started: now, peerMeta: peerFromPending, prevState });
    launching.delete(n.id);
    if (!isUpdateResume) p.runSeq = (Number(p.runSeq) || 0) + 1;
    p.lastRequestStarted = now;
    p.lastOutcome = 'running';
    if (!p.proposals?.length) liveReviewIds.delete(p.id);

    n.state = 'running';
    n.started = now;
    if (!isUpdateResume) n.runSeq = (Number(n.runSeq) || 0) + 1;
    n.lastRequestStarted = now;
    n.lastRequestEnded = 0;
    n.error = '';
    n.stream = '';
    if (!isUpdateResume) n.tools = [];
    n.usage = null;
    n.pendingKind = '';
    if (!isUpdateResume) n.requestCount = (Number(n.requestCount) || 0) + 1;

    const structChanged = Number(n.seenStructSeq) > 0 && Number(p.structSeq) > Number(n.seenStructSeq);
    n.seenStructSeq = Number(p.structSeq) || 1;

    const userText = text(request?.prompt, 4000);
    if (userText && !isUpdateResume) {
      n.messages = [...(n.messages || []), {
        id: newMsgId(),
        role: 'user',
        content: userText,
        at: now,
        ...(peerFromPending ? { fromAi: peerFromPending } : {})
      }].slice(-MAX_NODE_MESSAGES);
    }

    syncBlueprintDiskFiles(p, attachmentStore, resolveCollabMember);
    publish(true);

    const liveTools = new Map();
    const roundFiles = new Map();
    let proposalCreatedInTurn = false;
    const runStartedAt = Date.now();
    const VISUAL_EXT_RE = /\.(?:html?|svg|png|jpe?g|gif|webp|bmp|ico|avif|mp3|wav|ogg|oga|m4a|flac|aac|opus|weba|mp4|webm|mov|m4v|pdf)$/i;
    const MEDIA_ASSET_EXT_RE = /\.(?:svg|png|jpe?g|gif|webp|bmp|ico|avif|mp3|wav|ogg|oga|m4a|flac|aac|opus|weba|mp4|webm|mov|m4v)$/i;
    const VISUAL_FILE_RE = /(?:^|[\s"'`([<：:=])((?:[a-zA-Z]:[\\/]|[^\s"'`<>|*?()（）]+?[\\/])?[^\s"'`<>|*?()（）]+?\.(?:html?|svg|png|jpe?g|gif|webp|bmp|ico|avif|mp3|wav|ogg|oga|m4a|flac|aac|opus|weba|mp4|webm|mov|m4v|pdf))(?=$|[\s"'`),，。；;:）\]>])/gi;
    const CAN_PRODUCE_DISK_FILES_RE = /^(run_command|execute_bash|run_in_terminal|apply_patch|write_files?|create_file|edit_file|replace_file_content|multi_replace_file_content|present_files|generate_image|generate_video|generate_music|text_to_speech|speech_generate)$/i;
    const normFileKey = (fp) => {
      const norm = path.resolve(fp);
      return process.platform === 'win32' ? norm.toLowerCase() : norm;
    };

    const syncLiveFiles = () => {
      if (!roundFiles.size) return;
      const mergedFiles = new Map();
      for (const f of n.files || []) {
        if (f?.path) mergedFiles.set(normFileKey(f.path), f);
      }
      for (const [fk, entry] of roundFiles) mergedFiles.set(fk, entry);
      n.files = [...mergedFiles.values()].slice(-48);
    };

    const recordFile = (absOrRel, action = '更新', added, removed) => {
      if (readOnly) return;
      if (typeof absOrRel !== 'string' || !absOrRel.trim()) return;
      const abs = path.resolve(p.root, absOrRel);
      const rel = path.relative(p.root, abs);
      if (!rel || rel === '..' || path.isAbsolute(rel) || rel.startsWith('..' + path.sep)) return;
      if (rel.startsWith('.blueprint' + path.sep) || rel.startsWith('.blueprint/')) return;
      if (isTempOrScratchPath(abs, rel)) return;
      roundFiles.set(normFileKey(abs), {
        path: abs,
        relPath: rel.replace(/\\/g, '/'),
        action,
        added,
        removed,
        updatedAt: Date.now()
      });
      syncLiveFiles();
    };

    const scanOutputVisualFiles = (rawText) => {
      if (readOnly) return;
      const s = String(rawText || '').replace(/\\\\/g, '\\');
      if (!s || s.length > 60000) return;
      VISUAL_FILE_RE.lastIndex = 0;
      let m;
      let hits = 0;
      while ((m = VISUAL_FILE_RE.exec(s)) && hits < 12) {
        const cand = m[1];
        if (!cand || /^https?:\/\//i.test(cand)) continue;
        try {
          const abs = path.resolve(p.root, cand);
          const rel = path.relative(p.root, abs);
          if (!rel || rel === '..' || path.isAbsolute(rel) || rel.startsWith('..' + path.sep)) continue;
          if (rel.startsWith('.blueprint' + path.sep) || rel.startsWith('.blueprint/')) continue;
          if (isTempOrScratchPath(abs, rel) || isTestHarnessVisualPath(rel)) continue;
          const fk = normFileKey(abs);
          if (roundFiles.has(fk)) continue;
          if (fs.existsSync(abs)) {
            const st = fs.statSync(abs);
            const minMtime = Math.max(runStartedAt - 2000, (Number(p.created) || 0) - 60000);
            if (st.isFile() && st.mtimeMs >= minMtime) {
              recordFile(abs, '产物');
              hits++;
            }
          }
        } catch {}
      }
    };

    const discoverHtmlAndSiblingAssets = () => {
      if (readOnly || !roundFiles.size) return;
      const checkedDirs = new Set();
      let htmlFiles = [...roundFiles.values()].map(e => e.path).filter(fp => /\.html?$/i.test(fp) && !isTestHarnessVisualPath(fp));
      if (!htmlFiles.length) {
        const projCreated = Number(p.created) || 0;
        const alreadyOwned = new Set();
        for (const node of p.nodes || []) {
          for (const f of node.files || []) {
            if (f?.path) alreadyOwned.add(normFileKey(f.path));
          }
        }
        const candDirs = new Set();
        for (const e of roundFiles.values()) {
          const d = path.dirname(e.path);
          candDirs.add(d);
          const base = path.basename(d).toLowerCase();
          if (/^(?:js|src|scripts|styles|css|tools|assets|lib)$/.test(base)) candDirs.add(path.dirname(d));
        }
        for (const d of candDirs) {
          const idxHtml = path.join(d, 'index.html');
          const fk = normFileKey(idxHtml);
          if (alreadyOwned.has(fk) || roundFiles.has(fk)) continue;
          try {
            const st = fs.statSync(idxHtml);
            if (st.isFile() && (projCreated <= 0 || st.mtimeMs >= projCreated - 60000)) {
              recordFile(idxHtml, '产物');
              htmlFiles.push(idxHtml);
            }
          } catch {}
        }
      }
      if (!htmlFiles.length) return;
      const assetRefRe = /(?:src|href)\s*=\s*["']([^"'#?]+)["']|url\(\s*["']?([^"')#?]+)["']?\s*\)|["']([^"'#?]+\.(?:svg|png|jpe?g|gif|webp|bmp|ico|avif|mp3|wav|ogg|m4a|flac|aac|opus|mp4|webm|mov))["']/gi;
      for (const hf of htmlFiles.slice(0, 6)) {
        const dir = path.dirname(hf);
        checkedDirs.add(dir);
        try {
          const st = fs.statSync(hf);
          if (!st.isFile() || st.size > 1024 * 1024) continue;
          const content = fs.readFileSync(hf, 'utf8');
          assetRefRe.lastIndex = 0;
          let m;
          let refCount = 0;
          while ((m = assetRefRe.exec(content)) && refCount < 24) {
            const rawRef = (m[1] || m[2] || m[3] || '').trim();
            if (!rawRef || /^(?:https?:|data:|blob:|mailto:|javascript:|\/\/)/i.test(rawRef)) continue;
            const absRef = path.resolve(dir, rawRef);
            if (VISUAL_EXT_RE.test(absRef) && !roundFiles.has(normFileKey(absRef)) && fs.existsSync(absRef) && fs.statSync(absRef).isFile()) {
              recordFile(absRef, '素材');
              refCount++;
            }
          }
        } catch {}
      }
      const mediaSubdirs = ['', 'assets', 'img', 'images', 'sprites', 'audio', 'sfx', 'sound', 'sounds', 'music', 'media'];
      let added = 0;
      for (const baseDir of checkedDirs) {
        for (const sub of mediaSubdirs) {
          if (added >= 16) break;
          const dir = sub ? path.join(baseDir, sub) : baseDir;
          let entries;
          try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
          for (const ent of entries) {
            if (added >= 16) break;
            if (!ent.isFile() || !MEDIA_ASSET_EXT_RE.test(ent.name)) continue;
            const abs = path.join(dir, ent.name);
            if (roundFiles.has(normFileKey(abs))) continue;
            try {
              const st = fs.statSync(abs);
              if (st.mtimeMs >= runStartedAt - 2000) {
                recordFile(abs, '素材');
                added++;
              }
            } catch {}
          }
        }
      }
    };

    const shortBase = (fp) => {
      const s = String(fp || '').replace(/\\/g, '/').replace(/\/+$/, '');
      return s.slice(s.lastIndexOf('/') + 1) || s;
    };

    const describeToolActivity = (name, args) => {
      const a = args && typeof args === 'object' ? args : {};
      if (name === 'apply_patch' && typeof a.patch === 'string') {
        const ts = patchTargets(a.patch);
        if (ts.length) return `修改 ${shortBase(ts[0].path)}${ts.length > 1 ? ` 等${ts.length}个文件` : ''}`;
        return '修改代码文件';
      }
      if (name === 'write_files' && Array.isArray(a.files) && a.files.length) {
        const first = a.files[0]?.path || a.files[0];
        return `写入 ${shortBase(first)}${a.files.length > 1 ? ` 等${a.files.length}个文件` : ''}`;
      }
      if (/^(write_file|create_file|edit_file|replace_file_content|multi_replace_file_content)$/i.test(name)) {
        const fp = a.path || a.TargetFile || a.file_path || a.filePath;
        return fp ? `写入 ${shortBase(fp)}` : '写入文件';
      }
      if (name === 'present_files' && Array.isArray(a.files) && a.files.length) {
        const first = typeof a.files[0] === 'string' ? a.files[0] : a.files[0]?.path;
        return `交付 ${shortBase(first)}`;
      }
      if (/^(run_command|execute_bash|run_in_terminal)$/i.test(name)) {
        const cmd = text(String(a.command || a.cmd || ''), 42);
        return cmd ? `运行 ${cmd}` : '运行命令';
      }
      if (/^(read_files|read_file|view_file)$/i.test(name)) {
        const fp = Array.isArray(a.files) ? (a.files[0]?.path || a.files[0]) : (a.path || a.AbsolutePath || a.file_path);
        return fp ? `查看 ${shortBase(fp)}` : '查看文件';
      }
      if (/^(search_files|codebase_search|find_files|grep_search)$/i.test(name)) {
        const q = text(String(a.pattern || a.query || (Array.isArray(a.patterns) ? a.patterns[0] : '') || ''), 32);
        return q ? `搜索 ${q}` : '检索代码';
      }
      if (name === PROPOSE_NODES_TOOL_NAME) return '规划蓝图节点分工';
      if (name === PASS_NOTE_TOOL_NAME) return `向 ${a.to || '节点'} 递纸条`;
      return `调用 ${name}`;
    };

    const resolvedPersonaId = collabMember?.personaId || p.personaId || '';
    const personaOverride = resolvedPersonaId
      ? (personaOptions(service).library.find(item => item.id === resolvedPersonaId)?.text || undefined)
      : undefined;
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
      effectiveRoot: p.root,
      readOnly,
      permissionMode,
      expectPlanJson: false,
      customTools,
      personaId: resolvedPersonaId,
      personaOverride,
      effectiveModel: effectiveModelForNode(p, n),
      modelConfig: n.modelConfig || collabMember?.modelConfig || undefined,
      subagentOpts: !readOnly && collabMember?.allowSubagents ? { enabled: true, maxActive: 3 } : undefined,
      allowTool: null,
      confirmKind: null,
      checkWritePatch: null,
      instructions: buildNodeInstructions(p, n, {
        readOnly,
        collabMember,
        role: resolveRole(n.roleId),
        structChanged
      }),
      onStreamText(accum) {
        n.stream = text(accum, 12000);
        const hasRunningTool = [...liveTools.values()].some(t => t.running);
        if (!hasRunningTool) {
          const brief = extractSummaryText(accum, 44);
          n.currentActivity = brief ? `生成中：${brief}` : '思考与生成中…';
        }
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
          const pendingFiles = [];
          if (name === 'apply_patch' && typeof args.patch === 'string') {
            for (const target of patchTargets(args.patch)) pendingFiles.push({ path: target.path, action: target.action || '修改' });
          } else if (name === 'write_files' && Array.isArray(args.files)) {
            for (const f of args.files) pendingFiles.push({ path: typeof f === 'string' ? f : f?.path, action: '写入' });
          } else if (/^(write_file|create_file|edit_file|replace_file_content|multi_replace_file_content)$/i.test(name)) {
            const fp = args.path || args.TargetFile || args.file_path || args.filePath;
            if (fp) pendingFiles.push({ path: fp, action: name === 'create_file' ? '新增' : '写入' });
          } else if (name === 'present_files' && Array.isArray(args.files)) {
            for (const f of args.files) pendingFiles.push({ path: typeof f === 'string' ? f : f?.path, action: '交付' });
          }
          // 仅对磁盘上已存在的文件在 tool_call 阶段提前登记；新建文件等 tool_result 落盘后再登记，避免预览卡过早解析 ENOENT 被永久标为无效
          for (const pf of pendingFiles) {
            if (!pf.path || typeof pf.path !== 'string') continue;
            try {
              if (fs.existsSync(path.resolve(p.root, pf.path))) recordFile(pf.path, pf.action);
            } catch {}
          }
          const detail = describeToolActivity(name, args);
          n.currentActivity = detail;
          liveTools.set(id, { id, name, detail, running: true, error: false, startedAt: Date.now(), pendingFiles });
          n.tools = [...liveTools.values()].slice(-24).map(({ name: nm, detail: dt, running, error, errorMessage, ms }) => ({ name: nm, ...(dt ? { detail: dt } : {}), running, error, ...(errorMessage ? { errorMessage } : {}), ms }));
          publish();
          return;
        }
        if (item.type === 'tool_result') {
          const id = String(d.id || d.call_id || '');
          const prev = liveTools.get(id);
          const isErr = Boolean(d.isError ?? d.is_error);
          const errMsg = isErr ? text(d.error || d.errorMessage || d.text || d.output || '', 200) : '';
          const ms = typeof d.duration_ms === 'number' ? d.duration_ms : (prev ? Date.now() - prev.startedAt : undefined);
          if (prev) {
            prev.running = false;
            prev.error = isErr;
            prev.errorMessage = errMsg;
            prev.ms = ms;
          } else if (d.name) {
            liveTools.set(id || randomUUID(), { id, name: text(d.name, 90), running: false, error: isErr, errorMessage: errMsg, ms });
          }
          const finishedToolName = String(prev?.name || d.name || '').trim();
          if (!isErr && !readOnly) {
            if (Array.isArray(prev?.pendingFiles) && prev.pendingFiles.length) {
              for (const pf of prev.pendingFiles) recordFile(pf.path, pf.action);
            }
            if (CAN_PRODUCE_DISK_FILES_RE.test(finishedToolName)) {
              scanOutputVisualFiles(d.text || d.output || '');
            }
          }
          const activeTool = [...liveTools.values()].reverse().find(t => t.running);
          n.currentActivity = activeTool ? (activeTool.detail || `调用 ${activeTool.name}`) : (prev?.detail ? `刚完成：${prev.detail}` : '');
          n.tools = [...liveTools.values()].slice(-24).map(({ name: nm, detail: dt, running, error, errorMessage, ms: durMs }) => ({ name: nm, ...(dt ? { detail: dt } : {}), running, error, ...(errorMessage ? { errorMessage } : {}), ms: durMs }));
          publish();
        }
      },
      noteExtraChanges(items) {
        if (!Array.isArray(items)) return;
        for (const it of items) {
          recordFile(it?.absolutePath || it?.path, it?.action === 'added' ? '新增' : it?.action === 'deleted' ? '删除' : '修改', it?.added, it?.removed);
        }
      },
      transformPlanOutput(rawMarkdown) {
        return { markdown: rawMarkdown };
      },
      fallbackSummary() {
        if (proposalCreatedInTurn) return '已向画布提交节点方案，请在左侧画布确认。';
        if (roundFiles.size > 0) return `已完成本轮处理（涉及 ${roundFiles.size} 个文件）。`;
        if (liveTools.size > 0) return '已完成本轮操作。';
        return '';
      },
      async onFinish({ canceled, updateSuspended, error, answer, model }) {
        if (updateSuspended) {
          active.delete(n.id);
          n.state = 'running';
          n.error = '';
          p.lastOutcome = 'running';
          syncBlueprintDiskFiles(p, attachmentStore, resolveCollabMember);
          publish(true);
          return;
        }
        if (model?.vendor && model?.id) {
          if (model.vendor !== p.model?.vendor || model.id !== p.model?.id) n.model = model;
          else delete n.model;
        }
        for (const t of liveTools.values()) t.running = false;
        n.tools = [...liveTools.values()].slice(-24).map(({ name: nm, detail: dt, running, error: errFlag, errorMessage, ms }) => ({ name: nm, ...(dt ? { detail: dt } : {}), running, error: errFlag, ...(errorMessage ? { errorMessage } : {}), ms }));
        if (!readOnly) {
          if (typeof answer === 'string' && answer) scanOutputVisualFiles(answer);
          discoverHtmlAndSiblingAssets();
          const finishTs = Date.now();
          for (const entry of roundFiles.values()) {
            try {
              const st = fs.statSync(entry.path);
              if (st.isFile()) entry.updatedAt = Math.max(Number(entry.updatedAt) || 0, Math.floor(st.mtimeMs) || finishTs);
            } catch {}
          }
        }
        syncLiveFiles();
        delete n.currentActivity;

        const cleanAnswer = text(answer, 12000);
        if (cleanAnswer) {
          n.lastAnswer = cleanAnswer;
          n.summary = extractSummaryText(cleanAnswer, 140);
          n.messages = [
            ...(n.messages || []),
            { id: newMsgId(), role: canceled ? 'partial' : 'assistant', content: cleanAnswer, at: Date.now() }
          ].slice(-MAX_NODE_MESSAGES);
        }
        delete n.stream;
        n.needsInput = false;
        n.pendingKind = '';
        pendingConfirmByNodeId.delete(n.id);
        n.elapsed = Math.max(0, Date.now() - (n.started || Date.now()));
        n.lastRequestEnded = Date.now();
        const finishedJob = active.get(n.id);
        active.delete(n.id);

        const wasPeerNoteOnUnstarted = Boolean(finishedJob?.peerMeta && (finishedJob.prevState === 'ready' || finishedJob.prevState === 'paused'));
        if (canceled) {
          n.state = wasPeerNoteOnUnstarted ? finishedJob.prevState : 'paused';
          n.error = '';
        } else if (error) {
          n.state = 'error';
          n.error = text(error, 1400);
        } else if (wasPeerNoteOnUnstarted) {
          n.state = finishedJob.prevState;
          n.error = '';
        } else {
          n.state = 'done';
          n.error = '';
        }

        // Auto-deliver reply note back to sender when pass_note had reply: true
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

        if (!disposed && !canceled && !error && !proposalCreatedInTurn && p.nodes.length === 1 && !(p.proposals?.length) && p.nodes[0]?.id === n.id) {
          const hadFailedPropose = n.tools?.some(t => t.name === PROPOSE_NODES_TOOL_NAME && t.error);
          if ((finishedJob?.readOnly || hadFailedPropose) && recoverProposalFromNodeMessages(p, n)) {
            if (p.autoApproveProposals) {
              applyProposalConfirm(p, p.proposals[0]?.id, { autoStart: true });
            } else {
              liveReviewIds.add(p.id);
            }
          }
        }

        const anyActiveInProj = [...active.values()].some(j => j?.projectId === p.id);
        if (!anyActiveInProj) {
          p.lastRequestEnded = Date.now();
          if (p.proposals?.length || p.review) {
            p.lastOutcome = 'review';
          } else if (n.state === 'error' || p.nodes.some(x => !x.skipped && x.state === 'error')) {
            p.lastOutcome = 'error';
          } else if (n.state === 'paused') {
            p.lastOutcome = 'paused';
          } else if (n.state === 'done') {
            p.lastOutcome = 'done';
          }
        }

        syncBlueprintDiskFiles(p, attachmentStore, resolveCollabMember);
        publish(true);
        setTimeout(() => { if (!disposed) void persistNodeSessionData(p, n); }, 40).unref?.();

        if (!disposed && !canceled) {
          const drained = drainQueuedNotes(p, n);
          if (!drained) {
            if (n.state === 'done') {
              scheduleAutoNodes(p);
              syncWorkItemOnBlueprintComplete(p);
            } else if (wasPeerNoteOnUnstarted && n.state === 'ready' && readyIn(p, n)) {
              scheduleAutoNodes(p);
            }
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
    if (typeof info.resource === 'string' && info.resource) nodeResourceById.set(n.id, info.resource);
    if (!!n.needsInput !== nextNeedsInput) {
      n.needsInput = nextNeedsInput;
      if (nextNeedsInput && !n.pendingKind) n.pendingKind = 'confirm';
      if (!nextNeedsInput) pendingConfirmByNodeId.delete(n.id);
      changed = true;
    }
    if (nextNeedsInput) refreshNodePendingConfirmations(p, n, info.resource);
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
    if (!id && projectScopeId) pausedProjects.add(projectScopeId);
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

  function layoutInput({ id, nodeId, mode, box, focus, panelKey, modalBlocked }) {
    const input = bridge.blueprintChat;
    must(input, 'Chat 尚未就绪。');
    const pk = typeof panelKey === 'string' && panelKey ? panelKey : 'allde.workflows';
    if (disposed || !box) return input.layout({ panelKey: pk });
    const proj = (id && projects.find(p => p.id === id)) || current;
    if (nodeId && (!proj || (id && proj.id !== id))) return input.layout({ panelKey: pk });
    const n = nodeId && proj ? findIn(proj, nodeId) : null;
    if (nodeId && !n) return input.layout({ panelKey: pk });
    if (!nodeId && !['plan', 'direct', 'think', 'spark', 'agent'].includes(mode)) return input.layout({ panelKey: pk });
    const key = n ? nodeKey(proj, n) : 'new:' + (id || 'home');
    const keep = projects.flatMap(p => p.nodes.map(item => nodeKey(p, item)));
    keep.push('new:' + (id || 'home'));
    return input.layout(
      {
        panelKey: pk,
        key,
        keep,
        box,
        modalBlocked: modalBlocked === true,
        action: nodeId || mode,
        focus: focus === true,
        root: n ? proj.root : undefined,
        config: n ? nodeSessionConfig(proj, n) : undefined,
        model: n ? effectiveModelForNode(proj, n) : undefined,
        canStartEmpty: n ? canStartEmptyForNode(proj, n) : false,
        emptyPrompt: n ? emptyPromptForNode(proj, n) : '',
        serializedData: n ? readNodeSessionData(proj, n) : undefined,
        placeholder: composerPlaceholder(proj, n)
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

  async function resolveAiModelForBlueprint(rawModel) {
    if (rawModel) return await creationModel(rawModel);
    try { return await creationModel(null); } catch {}
    const list = await modelOptions();
    if (list?.[0]) return list[0];
    return { vendor: 'allde', id: 'default', name: '默认模型' };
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

  function mutateGraphNodes(op, input) {
    const ids = (Array.isArray(input.ids) ? input.ids : input.nodeId ? [input.nodeId] : []).map(String).filter(Boolean);
    must(ids.length && ids.length <= LIMIT, '请选择要操作的节点。');
    const changed = new Set(ids);
    if (op === 'skip') {
      must(typeof input.skipped === 'boolean', '缺少 skipped 参数。');
      for (const id of ids) {
        const t = find(id);
        if (t && !active.has(t.id)) t.skipped = input.skipped;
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
          name: text(n.name, 30) + ' 副本',
          task: n.task,
          parent: newParent,
          deps: input.detached === true ? [] : (n.deps || []).map(d => copies.get(d) || d),
          readOnly: n.readOnly,
          collabMemberId: n.collabMemberId
        });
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
        if (input.keepSession !== true) {
          void removeNodeSessionData(current.id, remId, remNode?.versions);
        }
      }
      current.nodes = current.nodes.filter(n => !toDelete.has(n.id));
      for (const n of current.nodes) {
        if (toDelete.has(n.parent)) n.parent = null;
        n.deps = (n.deps || []).filter(d => !toDelete.has(d));
        if (!n.parent && n.deps[0]) n.parent = n.deps[0];
      }
      if (current.positions) for (const remId of toDelete) delete current.positions[remId];
      if (Array.isArray(current.proposals) && current.proposals.length) {
        for (const prop of current.proposals) {
          prop.nodes = (prop.nodes || []).filter(it => !toDelete.has(it.nodeId));
        }
        current.proposals = current.proposals.filter(pr => pr.nodes?.length);
        if (!current.proposals.length) {
          current.review = false;
          liveReviewIds.delete(current.id);
        }
      }
      bumpStruct(current);
      return;
    }
    if (op === 'restoreNodes') {
      const list = Array.isArray(input.nodes) ? input.nodes : [];
      const existingIds = new Set(current.nodes.map(n => n.id));
      for (const raw of list) {
        if (!raw || typeof raw !== 'object' || !raw.id || existingIds.has(raw.id)) continue;
        const restored = JSON.parse(JSON.stringify(raw));
        if (restored.state === 'running' || restored.state === 'queued') restored.state = 'idle';
        current.nodes.push(restored);
        existingIds.add(restored.id);
      }
      if (input.positions && typeof input.positions === 'object') {
        current.positions ||= {};
        for (const [pid, pos] of Object.entries(input.positions)) {
          if (pos && Number.isFinite(Number(pos.x)) && Number.isFinite(Number(pos.y))) {
            current.positions[pid] = { x: Math.round(Number(pos.x)), y: Math.round(Number(pos.y)) };
          }
        }
      }
      if (input.depsPatch && typeof input.depsPatch === 'object') {
        for (const [tid, deps] of Object.entries(input.depsPatch)) {
          const target = find(tid);
          if (!target || !Array.isArray(deps)) continue;
          target.deps = [...new Set(deps.filter(d => d !== tid && existingIds.has(d)))];
          target.parent = target.deps[0] || null;
        }
      }
      bumpStruct(current);
      return;
    }
    if (op === 'dependencies') {
      const proposed = new Map(current.nodes.map(n => [n.id, [...(n.deps || [])]]));
      for (const n of current.nodes) {
        if (!changed.has(n.id)) continue;
        const deps = input.deps?.[n.id];
        must(!active.has(n.id) && Array.isArray(deps) && deps.every(id => id !== n.id && find(id)), '无效的前置依赖。');
        proposed.set(n.id, [...new Set(deps)]);
      }
      // DAG 环路检测：出入接口可接无限个，但不能形成循环依赖导致互相死锁
      const color = new Map();
      const hasCycle = id => {
        const st = color.get(id) || 0;
        if (st === 1) return true;
        if (st === 2) return false;
        color.set(id, 1);
        for (const depId of (proposed.get(id) || [])) {
          if (hasCycle(depId)) return true;
        }
        color.set(id, 2);
        return false;
      };
      for (const id of changed) {
        must(!hasCycle(id), '不能形成循环依赖。');
      }
      for (const n of current.nodes) {
        if (!changed.has(n.id)) continue;
        const uniq = proposed.get(n.id) || [];
        n.deps = uniq;
        n.parent = uniq[0] || null;
      }
      bumpStruct(current);
    }
  }

  async function archiveAndResetNode(p, n) {
    if (active.has(n.id)) pause(n.id, p.id);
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
          msgCount: (n.messages || []).length || n.requestCount || 1,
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
      model: effectiveModelForNode(p, n)
    })).catch(() => {});
    invalidateDownstreamFor(p, n);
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
          msgCount: (n.messages || []).length || n.requestCount || 1,
          summary: n.summary || extractSummaryText(n.lastAnswer || ''),
          messages: [...(n.messages || [])],
          lastAnswer: n.lastAnswer || '',
          files: [...(n.files || [])],
          tools: [...(n.tools || [])],
          state: n.state === 'done' ? 'done' : 'paused'
        }
      ].slice(-MAX_VERSIONS_PER_NODE);
    }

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
      model: effectiveModelForNode(p, n),
      serializedData: verRaw
    })).catch(() => {});
  }

  async function handle(input, native) {
    if (input?.op === 'viewState') {
      const pk = typeof input.panelKey === 'string' && input.panelKey ? input.panelKey : 'allde.workflows';
      const pId = typeof input.projectId === 'string' ? input.projectId : '';
      const nId = typeof input.nodeId === 'string' ? input.nodeId : '';
      const vis = Boolean(input.visible);
      const foc = Boolean(input.focused);
      if (!vis) panelViews.set(pk, { projectId: pId, nodeId: nId, visible: false, focused: false });
      else panelViews.set(pk, { projectId: pId, nodeId: nId, visible: true, focused: foc });
      let seenChanged = false;
      if (vis && (foc || vscode.window?.state?.focused) && pId) {
        const proj = projects.find(x => x.id === pId);
        if (proj) {
          const pPend = pendingForProject(proj);
          if (!input.standaloneProjectId || pk === 'allde.workflows' || !nId || (proj.nodes || []).filter(x => !x.skipped).length <= 1) {
            const pSt = computeBlueprintSessionState({ current: proj, pending: pPend, rootAvailable: !!hasRoot(proj.root), liveReviewIds });
            if (markResourceSeenIfTerminal(pSt)) seenChanged = true;
          }
          if (nId) {
            const nd = findIn(proj, nId);
            if (nd) {
              const nSt = computeBlueprintNodeSessionState({ project: proj, node: nd, pending: pPend, liveReviewIds });
              if (markResourceSeenIfTerminal(nSt)) seenChanged = true;
            }
          }
        }
      }
      syncStatus();
      if (seenChanged) publish();
      return { ok: true };
    }
    const spId = typeof input?.standaloneProjectId === 'string' && input.standaloneProjectId ? input.standaloneProjectId : '';
    if (!spId) return handleCore(input, native);
    const { op } = input;
    if (op === 'open' || op === 'state') return snapshotFor(spId);
    if (op === 'input') return layoutInput({ ...input, id: input.id || spId });
    const forced = projects.find(p => p.id === spId);
    if (!forced || ['select', 'create', 'createBlank', 'openFolderProject', 'forkFromChat', 'deleteProject'].includes(op)) {
      return handleCore(input, native);
    }
    const prevCurrent = current;
    current = forced;
    try {
      const res = await handleCore({ ...input, id: spId, projectId: spId }, native);
      if (res && typeof res === 'object' && 'revision' in res) {
        return { ...res, ...snapshotFor(spId) };
      }
      return res;
    } finally {
      if (current === forced) current = prevCurrent;
    }
  }

  async function handleCore(input, native) {
    const { op, id, nodeId } = input;
    if (op === 'open' || op === 'state') return snapshot();
    if (op === 'input') return layoutInput(input);
    /* model-picker-unify: 与团队协作/Chat 共用工作台原生模型选择器 */
    if (op === 'pickModelShared') {
      return (await vscode.commands.executeCommand('allde.chat.pickModel', {
        webviewAnchor: input.webviewAnchor,
        current: input.current && typeof input.current === 'object' ? input.current : undefined,
        title: typeof input.title === 'string' ? input.title.slice(0, 80) : '',
        multi: input.multi === true,
        extras: Array.isArray(input.extras) ? input.extras : undefined,
        extraSelected: typeof input.extraSelected === 'string' ? input.extraSelected : undefined,
        toolItems: Array.isArray(input.toolItems) ? input.toolItems : undefined
      })) ?? null;
    }

    // 1. Cross-module: Fork an active Main Chat session directly into Blueprint as completed root N0
    if (op === 'forkFromChat') {
      const folder = input.root && path.isAbsolute(input.root) && fs.existsSync(input.root) ? input.root : rootNow();
      picked.add(folder);
      const chosenModel = await resolveAiModelForBlueprint(input.model);
      const projTitle = text(input.title || '从主对话转入的蓝图', 80) || '从主对话转入的蓝图';
      const goalText = text(input.goal || projTitle, 4000) || projTitle;
      const projectId = 'bp_' + randomUUID();
      const now = Date.now();
      const proj = {
        id: projectId,
        title: projTitle,
        goal: goalText,
        root: folder,
        pickedRoot: true,
        nextSeq: 0,
        structSeq: 1,
        nextProposalSeq: 1,
        model: chosenModel,
        nodes: [],
        proposals: [],
        groups: [],
        collapsed: [],
        positions: {},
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
        lastRequestStarted: now,
        lastRequestEnded: now,
        runSeq: 1,
        lastOutcome: 'done'
      };
      const lastReply = text(input.lastAnswer || '', 12000);
      const rootNode = makeNode(proj, {
        name: '主对话脉络',
        task: goalText,
        parent: null,
        readOnly: false,
        state: 'done',
        requestCount: Math.max(1, Number(input.requestCount) || 1),
        summary: text(input.summary || extractSummaryText(lastReply), 160)
      });
      if (lastReply) {
        rootNode.lastAnswer = lastReply;
        rootNode.messages = [{ id: newMsgId(), role: 'assistant', content: lastReply, at: now }];
      }
      proj.nodes.push(rootNode);
      normalizeProjectTree(proj);
      if (typeof input.serializedData === 'string' && input.serializedData.length > 2) {
        writeNodeSessionRaw(proj, rootNode, input.serializedData);
      }
      syncBlueprintDiskFiles(proj, attachmentStore, resolveCollabMember);
      current = proj;
      projects.unshift(proj);
      evictOldProjects();
      publish(true);
      return { ...snapshot(), forkedProjectId: proj.id, forkedNodeId: rootNode.id };
    }

    // 2. Cross-module: Open or create a Blueprint linked to a Work item
    if (op === 'fromWorkItem') {
      const rawId = input.workItem?.id || input.workItemId;
      const storeItem = rawId && workStore?.get ? (() => { try { return workStore.get(rawId); } catch { return null; } })() : null;
      const wi = { ...(storeItem || {}), ...(input.workItem || {}) };
      must(wi.id, '缺少工作项 ID。');
      const syncLinkedWork = targetProjId => {
        if (!workStore?.get || !workStore?.update) return;
        try {
          const latest = workStore.get(wi.id);
          if (!latest) return;
          const nextStatus = (latest.status === 'backlog' || latest.status === 'todo') ? 'in_progress' : undefined;
          if (latest.blueprintId !== targetProjId || nextStatus) {
            workStore.update(latest.id, {
              expected_revision: latest.revision,
              blueprintId: targetProjId,
              ...(nextStatus ? { status: nextStatus } : {})
            }, { kind: 'user', id: 'user', name: '我' });
          }
        } catch {}
      };
      const existingIdx = projects.findIndex(p => p.workItemId === wi.id || (wi.blueprintId && p.id === wi.blueprintId));
      if (existingIdx >= 0) {
        current = projects.splice(existingIdx, 1)[0];
        if (!current.workItemId) current.workItemId = String(wi.id);
        projects.unshift(current);
        if (current.root) picked.add(current.root);
        syncLinkedWork(current.id);
        publish(true);
        return { ...snapshot(), targetProjectId: current.id, targetNodeId: current.nodes[0]?.id || '' };
      }
      const folder = wi.folder && path.isAbsolute(wi.folder) && fs.existsSync(wi.folder) ? wi.folder : rootNow();
      picked.add(folder);
      const chosenModel = await resolveAiModelForBlueprint(input.model);
      const projTitle = text(`#${wi.number || ''} ${wi.title || '工作项'}`.trim(), 80);
      const goalText = text([wi.title, wi.description].filter(Boolean).join('\n\n'), 6000) || projTitle;
      const projectId = 'bp_' + randomUUID();
      const now = Date.now();
      const proj = {
        id: projectId,
        title: projTitle,
        goal: goalText,
        workItemId: String(wi.id),
        root: folder,
        pickedRoot: true,
        nextSeq: 0,
        structSeq: 1,
        nextProposalSeq: 1,
        model: chosenModel,
        nodes: [],
        proposals: [],
        groups: [],
        collapsed: [],
        positions: {},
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
      const n0 = makeNode(proj, {
        name: '规划与拆解',
        task: `${goalText}\n\n（请先梳理方案，并调用 propose_nodes 拆解执行节点）`,
        parent: null,
        readOnly: true
      });
      proj.nodes.push(n0);
      normalizeProjectTree(proj);
      syncBlueprintDiskFiles(proj, attachmentStore, resolveCollabMember);
      current = proj;
      projects.unshift(proj);
      evictOldProjects();
      syncLinkedWork(proj.id);
      publish(true);
      return { ...snapshot(), targetProjectId: proj.id, targetNodeId: n0.id };
    }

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
      syncBlueprintDiskFiles(targetProj, attachmentStore, resolveCollabMember);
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
      if (current?.id === removed.id) current = projects[0] || null;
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
      const folderBase = path.basename(folder) || '本地目录';
      const projTitle = text(input.title || `${folderBase} · 蓝图`, 80);
      const projectId = 'bp_' + randomUUID();
      const now = Date.now();
      const proj = {
        id: projectId,
        title: projTitle,
        goal: text(input.goal || projTitle, 4000),
        root: folder,
        pickedRoot: true,
        nextSeq: 0,
        structSeq: 1,
        nextProposalSeq: 1,
        model: chosenModel,
        nodes: [],
        proposals: [],
        groups: [],
        collapsed: [],
        positions: {},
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
      normalizeProjectTree(proj);
      syncBlueprintDiskFiles(proj, attachmentStore, resolveCollabMember);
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
      const modeSpec = START_MODES[input.mode] || START_MODES.plan;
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
        nextSeq: 0,
        structSeq: 1,
        nextProposalSeq: 1,
        model,
        modelConfig: native.chat?.modelConfig,
        nodes: [],
        proposals: [],
        groups: [],
        collapsed: [],
        positions: {},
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
        name: modeSpec.name,
        task: `${goal}\n\n（${modeSpec.task}）`,
        parent: null,
        readOnly: modeSpec.readOnly
      });
      first.state = 'running';
      first.started = now;
      proj.nodes.push(first);
      normalizeProjectTree(proj);
      syncBlueprintDiskFiles(proj, attachmentStore, resolveCollabMember);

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

    // 3. Cross-module: Export current Blueprint graph as a reusable SKILL.md (with ```flow graph)
    if (op === 'exportSkill') {
      const activeNodes = (current.nodes || []).filter(n => !n.skipped);
      must(activeNodes.length > 0, '当前蓝图还没有可导出的节点。');
      const slug = slugifySkillName(input.skillName || input.name || current.title || current.goal, current.id);
      const baseSkillsDir = current.root && path.isAbsolute(current.root) && !directoryPolicy(current.root).readOnly
        ? path.join(current.root, '.agents', 'skills')
        : path.join(homedir(), '.agents', 'skills');
      const targetDir = path.join(baseSkillsDir, slug);
      fs.mkdirSync(targetDir, { recursive: true });
      const skillFile = path.join(targetDir, 'SKILL.md');
      fs.writeFileSync(skillFile, buildSkillMarkdownFromBlueprint(current, slug), 'utf8');
      return { ...snapshot(), exportedSkill: { slug, file: skillFile } };
    }

    if (op === 'pause') {
      pause(nodeId, current.id);
      return snapshot();
    }
    if (op === 'setAutoApprove') {
      current.autoApproveProposals = Boolean(input.enabled);
      if (current.autoApproveProposals && (current.proposals?.length || current.review)) {
        checkRoot(current.root);
        applyProposalConfirm(current, undefined, { autoStart: true });
      } else {
        publish(true);
      }
      return snapshot();
    }
    if (op === 'proposalConfirm') {
      checkRoot(current.root);
      applyProposalConfirm(current, input.proposalId, { autoStart: true });
      return snapshot();
    }
    if (op === 'proposalReject') {
      const propId = input.proposalId;
      const dropIds = new Set(
        (current.nodes || [])
          .filter(x => x.proposed && (!propId || x.proposalId === propId))
          .map(x => x.id)
      );
      for (const remId of dropIds) {
        const remNode = find(remId);
        if (active.has(remId)) pause(remId);
        void removeNodeSessionData(current.id, remId, remNode?.versions);
        if (current.positions) delete current.positions[remId];
      }
      if (dropIds.size) current.nodes = current.nodes.filter(x => !dropIds.has(x.id));
      if (propId) current.proposals = (current.proposals || []).filter(pr => pr.id !== propId);
      else current.proposals = [];
      if (!current.proposals?.length) {
        current.review = false;
        liveReviewIds.delete(current.id);
      }
      bumpStruct(current);
      syncBlueprintDiskFiles(current, attachmentStore, resolveCollabMember);
      publish(true);
      return snapshot();
    }
    if (op === 'proposalUpdate') {
      const prop = (current.proposals || []).find(pr => pr.id === input.proposalId) || current.proposals?.[0];
      must(prop, '未找到待确认方案。');
      if (input.action === 'removeItem') {
        const removedItems = (prop.nodes || []).filter(it => (it.number || it.targetNumber) === input.itemNumber);
        for (const rm of removedItems) {
          const mat = (rm.nodeId && find(rm.nodeId)) || current.nodes.find(x => x.proposed && x.proposalId === prop.id && x.number === rm.number);
          if (mat) {
            if (active.has(mat.id)) pause(mat.id);
            void removeNodeSessionData(current.id, mat.id, mat.versions);
            if (current.positions) delete current.positions[mat.id];
            current.nodes = current.nodes.filter(x => x.id !== mat.id);
          }
        }
        prop.nodes = (prop.nodes || []).filter(it => (it.number || it.targetNumber) !== input.itemNumber);
        if (!prop.nodes.length) {
          current.proposals = current.proposals.filter(pr => pr.id !== prop.id);
          if (!current.proposals.length) { current.review = false; liveReviewIds.delete(current.id); }
        }
      } else if (input.action === 'editItem') {
        const it = (prop.nodes || []).find(x => x.number === input.itemNumber);
        must(it, '未找到该方案节点。');
        if (input.name) it.name = text(input.name, 36);
        if (input.task !== undefined || input.brief !== undefined) it.task = text(input.brief ?? input.task, 6000);
        if (typeof input.readOnly === 'boolean') it.readOnly = input.readOnly;
        if (input.collabMemberId !== undefined) it.collabMemberId = text(input.collabMemberId, 120);
        if (input.afterNumber) it.afterNumber = input.afterNumber;
        const mat = (it.nodeId && find(it.nodeId)) || current.nodes.find(x => x.proposed && x.proposalId === prop.id && x.number === it.number);
        if (mat && !isNodeBusy(mat.id)) {
          mat.name = it.name;
          mat.task = it.task;
          mat.readOnly = Boolean(it.readOnly);
          if (input.collabMemberId !== undefined) mat.collabMemberId = it.collabMemberId;
          if (input.afterNumber) {
            if (input.afterNumber === 'ROOT') {
              mat.parent = null;
              mat.deps = [];
            } else {
              const pNode = find(input.afterNumber);
              if (pNode && pNode.id !== mat.id) {
                mat.parent = pNode.id;
                mat.deps = [pNode.id];
              }
            }
          }
        }
      } else if (input.action === 'addItem') {
        const assigned = allocateNodeNumber(current);
        prop.nodes.push({
          key: assigned,
          number: assigned,
          name: text(input.name || '新节点', 36),
          task: text(input.task || input.brief || '补充节点工作', 6000),
          afterNumber: input.afterNumber || prop.fromNumber || 'ROOT',
          readOnly: Boolean(input.readOnly),
          collabMemberId: text(input.collabMemberId || '', 120)
        });
        materializeProposals(current);
        normalizeProjectTree(current);
      }
      bumpStruct(current);
      syncBlueprintDiskFiles(current, attachmentStore, resolveCollabMember);
      publish(true);
      return snapshot();
    }
    if (op === 'startNode') {
      checkRoot(current.root);
      const n = find(nodeId);
      must(n, '请先选择节点。');
      must(!isNodeBusy(n.id), `${n.number}「${n.name}」正在运行中。`);
      if (n.skipped) n.skipped = false;
      const prompt = text(input.prompt || emptyPromptForNode(current, n) || n.task || current.goal || `开始执行 ${n.number}「${n.name}」`, 16000);
      await startNodeViaChat(current, n, { prompt });
      publish(true);
      return snapshot();
    }
    if (op === 'respondPending') {
      const n = find(nodeId);
      must(n, '节点不存在。');
      const cached = pendingConfirmByNodeId.get(n.id);
      const primary = Array.isArray(cached) && cached.length ? cached[0] : null;
      const sessionResource = String(input.sessionResource || primary?.sessionResource || resolveNodeResource(current, n, '') || '');
      const confirmId = String(input.interactionId || primary?.id || '');
      must(sessionResource && confirmId, '当前等待中的提问或确认已失效，请打开节点对话查看。');
      const ok = await vscode.commands.executeCommand('allde.chat.resolveConfirmation', {
        sessionResource,
        id: confirmId,
        allow: input.allow !== false,
        ...(input.alwaysAllow === true || input.decision === 'allow_always' || input.decision === 'allow_session' ? { alwaysAllow: true } : {}),
        ...(input.answers && typeof input.answers === 'object' ? { answers: input.answers } : {}),
        ...(typeof input.option === 'string' ? { option: input.option } : {})
      });
      if (ok) {
        n.needsInput = false;
        n.pendingKind = '';
        pendingConfirmByNodeId.delete(n.id);
        publish(false);
      }
      return { ...snapshot(), resolved: Boolean(ok) };
    }
    if (op === 'quickReply') {
      checkRoot(current.root);
      const n = find(nodeId);
      must(n, '节点不存在。');
      must(!isNodeBusy(n.id), `${n.number}「${n.name}」正在运行中，请稍候。`);
      const replyText = text(input.text || '', 16000);
      must(replyText, '回答内容不能为空。');
      if (n.skipped) n.skipped = false;
      await startNodeViaChat(current, n, { prompt: replyText });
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
        model: effectiveModelForNode(current, n),
        serializedData: readNodeSessionData(current, n)
      });
      return snapshot();
    }
    if (op === 'resume') {
      checkRoot(current.root);
      for (const n of current.nodes) {
        if (n.skipped || n.proposed || isNodeBusy(n.id)) continue;
        if (n.state === 'paused') {
          if ((Number(n.requestCount) || 0) > 0 || n.messages?.length) {
            void startNodeViaChat(current, n, { prompt: '继续' }).catch(err => {
              if (!active.has(n.id)) {
                n.state = 'error';
                n.error = text(String(err?.message || err), 1400);
                publish(true);
              }
            });
          } else {
            n.state = 'ready';
          }
        }
      }
      pausedProjects.delete(current.id);
      scheduleAutoNodes(current);
      publish(true);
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
      }
      for (const n of current.nodes) {
        if (n.skipped || n.proposed || isNodeBusy(n.id)) continue;
        if (n.state === 'paused' || n.state === 'error') {
          if ((Number(n.requestCount) || 0) > 0 || n.messages?.length) {
            void startNodeViaChat(current, n, { prompt: '继续' }).catch(err => {
              if (!active.has(n.id)) {
                n.state = 'error';
                n.error = text(String(err?.message || err), 1400);
                publish(true);
              }
            });
          } else {
            n.state = 'ready';
          }
        }
      }
      pausedProjects.delete(current.id);
      scheduleAutoNodes(current);
      publish(true);
      return snapshot();
    }
    if (op === 'add') {
      must(current.nodes.length < LIMIT, `每张蓝图最多 ${LIMIT} 个节点。`);
      const name = text(input.name, 36);
      const taskVal = text(input.brief || input.task || input.description, 6000);
      must(name && taskVal, '请填写节点名称与任务说明。');

      const parentRef = input.noParent === true
        ? null
        : (input.parent !== undefined ? (input.parent ? find(input.parent) : null) : (nodeId ? find(nodeId) : null));
      const parentId = parentRef ? parentRef.id : null;

      let fullTask = taskVal;
      if (input.inheritContext && parentRef) {
        const parentSummary = text(parentRef.summary || extractSummaryText(parentRef.lastAnswer || '', 240), 400);
        if (parentSummary) {
          fullTask = `${taskVal}\n\n前置背景（${parentRef.number}「${parentRef.name}」）：${parentSummary}`;
        }
      }

      const extra = makeNode(current, {
        name,
        task: fullTask,
        parent: parentId,
        deps: parentId ? [parentId] : [],
        readOnly: Boolean(input.readOnly),
        collabMemberId: text(input.collabMemberId || '', 120)
      });
      if (input.model) extra.model = await creationModel(input.model);
      if (input.x != null && input.y != null && Number.isFinite(Number(input.x)) && Number.isFinite(Number(input.y))) {
        current.positions ||= {};
        current.positions[extra.id] = { x: Math.round(Number(input.x)), y: Math.round(Number(input.y)) };
      }
      current.nodes.push(extra);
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
    if (op === 'nodeEnabled') {
      const targetIds = Array.isArray(input.ids) ? input.ids.map(String) : (nodeId ? [String(nodeId)] : []);
      const targets = targetIds.map(find).filter(Boolean);
      must(targets.length > 0, '请先选择节点。');
      must(targets.every(t => !active.has(t.id)), '节点正在执行，请先停止。');
      const enabled = input.enabled === true;
      for (const t of targets) t.skipped = !enabled;
      if (current.lastOutcome === 'done') current.lastOutcome = 'idle';
      publish(true);
      return snapshot();
    }
    if (['dependencies', 'remove', 'restoreNodes', 'duplicate', 'skip'].includes(op)) {
      mutateGraphNodes(op, input);
      if (current.lastOutcome === 'done') current.lastOutcome = 'idle';
      publish(true);
      return snapshot();
    }

    const n = find(nodeId);
    must(n, '请先选择节点。');

    // 4. Cross-module: Create a Work item directly from a Blueprint node
    if (op === 'nodeToWorkItem') {
      must(workStore?.create, '工作看板存储尚未就绪。');
      if (n.workItemId) {
        const existing = describeWorkItem(n.workItemId);
        if (existing) return { ...snapshot(), createdWorkItem: existing };
      }
      const created = workStore.create({
        title: `${n.number} · ${n.name}`,
        description: n.task || current.goal || '',
        status: n.state === 'done' ? 'in_review' : (active.has(n.id) ? 'in_progress' : 'todo'),
        folder: current.root,
        blueprintId: current.id
      }, { kind: 'user', id: 'user', name: '我' });
      n.workItemId = created.id;
      n.workItemNumber = created.number;
      publish(true);
      return { ...snapshot(), createdWorkItem: { id: created.id, number: created.number, title: created.title } };
    }

    if (op === 'rename') {
      must(!active.has(n.id), '节点正在执行，请稍后重命名。');
      const name = text(input.name, 36);
      must(name, '节点名称不能为空。');
      n.name = name;
      if (n.proposed && n.proposalId) {
        const prop = (current.proposals || []).find(pr => pr.id === n.proposalId);
        const pItem = prop?.nodes?.find(it => it.nodeId === n.id || it.number === n.number);
        if (pItem) pItem.name = name;
      }
      bumpStruct(current);
      publish(true);
    } else if (op === 'edit') {
      must(!active.has(n.id), '节点正在执行，请先停止后再编辑。');
      const name = text(input.name ?? n.name, 36);
      const taskVal = text(input.brief ?? input.task ?? n.task, 6000);
      must(name && taskVal, '节点名称和任务说明不能为空。');
      n.name = name;
      n.task = taskVal;
      if (typeof input.readOnly === 'boolean') {
        if (input.readOnly === false) unlockNodeReadOnly(current, n);
        else n.readOnly = true;
      }
      if (input.roleId !== undefined) n.roleId = text(input.roleId, 120);
      if (input.collabMemberId !== undefined) n.collabMemberId = text(input.collabMemberId, 120);
      if (input.model === null) {
        delete n.model;
        delete n.modelConfig;
      } else if (input.model && typeof input.model === 'object' && input.model.vendor && input.model.id) {
        const nextModel = {
          vendor: text(input.model.vendor, 80),
          id: text(input.model.id, 160),
          name: text(input.model.name || input.model.id, 160)
        };
        const prevModel = n.model || current.model;
        if (prevModel && (prevModel.vendor !== nextModel.vendor || prevModel.id !== nextModel.id)) {
          delete n.modelConfig;
        }
        if (nextModel.vendor !== current.model?.vendor || nextModel.id !== current.model?.id) {
          n.model = nextModel;
        } else {
          delete n.model;
        }
      }
      if (n.proposed && n.proposalId) {
        const prop = (current.proposals || []).find(pr => pr.id === n.proposalId);
        const pItem = prop?.nodes?.find(it => it.nodeId === n.id || it.number === n.number);
        if (pItem) {
          pItem.name = n.name;
          pItem.task = n.task;
          pItem.readOnly = Boolean(n.readOnly);
          pItem.collabMemberId = n.collabMemberId || '';
        }
      }
      bumpStruct(current);
      void bridge.blueprintChat?.nodeSession?.({
        op: 'ensure',
        key: nodeKey(current, n),
        root: current.root,
        config: nodeSessionConfig(current, n),
        model: effectiveModelForNode(current, n),
        serializedData: readNodeSessionData(current, n)
      });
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
        state: n.state,
        model: effectiveModelForNode(p, n)?.id || ''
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
      const modeSpec = START_MODES[mode] || START_MODES.direct;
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
        nextSeq: 0,
        structSeq: 1,
        nextProposalSeq: 1,
        model: chosenModel,
        nodes: [],
        proposals: [],
        groups: [],
        collapsed: [],
        positions: {},
        personaId,
        personaName: personaOptions(service).library.find(p => p.id === personaId)?.name,
        chat: {
          config: { perm: { mode: modeSpec.readOnly ? 'readonly' : 'auto', sandbox: false }, persona: personaId },
          permissions: { mode: modeSpec.readOnly ? 'readonly' : 'auto', categories: {} }
        },
        attachments: [],
        readOnly: modeSpec.readOnly || directoryPolicy(rootDir).readOnly,
        review: false,
        created: now,
        updated: now,
        lastRequestStarted: 0,
        lastRequestEnded: 0,
        runSeq: 0,
        lastOutcome: 'idle'
      };
      const first = makeNode(proj, {
        name: modeSpec.name,
        task: goalText,
        parent: null,
        readOnly: modeSpec.readOnly
      });
      proj.nodes.push(first);
      normalizeProjectTree(proj);
      syncBlueprintDiskFiles(proj, attachmentStore, resolveCollabMember);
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
      if (model) n.model = await creationModel(model);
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
    resolveNode(projectId, ref) {
      const p = projectId ? projects.find(x => x.id === projectId || x.name === projectId) : current;
      if (!p) return null;
      const raw = String(ref || '').trim();
      if (!raw) return p.nodes?.[0] || null;
      const low = raw.toLowerCase();
      return (p.nodes || []).find(n =>
        n.id === raw ||
        String(n.number || '').toLowerCase() === low ||
        String(n.name || '').toLowerCase() === low
      ) || null;
    },
    async mutate(action, args = {}) {
      const act = String(action || '').trim();
      const aliasMap = {
        create_project: 'create',
        create_blank: 'createBlank',
        select_project: 'select',
        rename_project: 'renameProject',
        delete_project: 'deleteProject',
        add_node: 'add',
        update_node: 'edit',
        edit_node: 'edit',
        rename_node: 'rename',
        delete_node: 'remove',
        remove_node: 'remove',
        duplicate_node: 'duplicate',
        set_dependencies: 'dependencies',
        connect_nodes: 'dependencies',
        disconnect_nodes: 'disconnect_nodes',
        move_node: 'move_node',
        save_group: 'save_group',
        delete_group: 'delete_group',
        save_note: 'save_note',
        save_provider: 'portProvider',
        delete_provider: 'portProviderDelete',
        feed_port: 'portFeed',
        unfeed_port: 'portUnfeed',
        confirm_proposal: 'proposalConfirm',
        reject_proposal: 'proposalReject',
        start_node: 'startNode',
        start_all: 'startAll',
        export_skill: 'exportSkill',
        node_to_work_item: 'nodeToWorkItem',
        toggle_node: 'nodeEnabled'
      };
      const op = aliasMap[act] || act;
      if (op === 'create') {
        return await busApi.createConversation({
          goal: args.goal || args.title || args.name || '新蓝图',
          mode: args.mode || 'direct',
          workspace: args.workspace,
          persona: args.persona,
          model: args.model
        });
      }
      if (op === 'select') {
        const target = args.project_id || args.target || args.id || args.name;
        const found = projects.find(x => x.id === target || x.name === target);
        return await handle({ op: 'select', target: found ? found.id : target });
      }
      if (args.project_id && (!current || current.id !== args.project_id)) {
        const found = projects.find(x => x.id === args.project_id || x.name === args.project_id);
        if (found) await handle({ op: 'select', target: found.id });
      }
      const p = current;
      const resolveId = (ref) => {
        if (!ref || !p) return ref;
        const hit = busApi.resolveNode(p.id, ref);
        return hit ? hit.id : ref;
      };
      const merged = { ...args, ...(args.patch && typeof args.patch === 'object' ? args.patch : {}) };
      const targetNodeId = resolveId(merged.node_id || merged.nodeId || (op !== 'add' && op !== 'renameProject' && op !== 'deleteProject' ? merged.id : '') || '') || current?.nodes?.[0]?.id;

      if (op === 'move_node' && Number.isFinite(Number(merged.x)) && Number.isFinite(Number(merged.y)) && targetNodeId) {
        return await handle({ op: 'layout', id: current?.id || '', nodes: { [targetNodeId]: { x: Math.round(Number(merged.x)), y: Math.round(Number(merged.y)) } } });
      }
      if (op === 'move_node') {
        return await handle({ op: 'move', id: current?.id || '', nodeId: targetNodeId, parent: merged.parent ? resolveId(merged.parent) : null, order: merged.order });
      }
      if (op === 'dependencies' && (merged.from || merged.to) && !Array.isArray(merged.deps)) {
        const toId = resolveId(merged.to || targetNodeId);
        const fromIds = [].concat(merged.from || []).map(resolveId).filter(Boolean);
        const toNode = p?.nodes?.find(x => x.id === toId);
        const existingDeps = Array.isArray(toNode?.deps) ? toNode.deps : [];
        const nextDeps = [...new Set([...existingDeps, ...fromIds])].filter(x => x !== toId);
        return await handle({ op: 'dependencies', id: current?.id || '', nodeId: toId, deps: nextDeps });
      }
      if (op === 'disconnect_nodes') {
        const toId = resolveId(merged.to || targetNodeId);
        const dropIds = new Set([].concat(merged.from || []).map(resolveId).filter(Boolean));
        const toNode = p?.nodes?.find(x => x.id === toId);
        const nextDeps = (Array.isArray(toNode?.deps) ? toNode.deps : []).filter(x => !dropIds.has(x));
        return await handle({ op: 'dependencies', id: current?.id || '', nodeId: toId, deps: nextDeps });
      }
      if (op === 'save_note') {
        return await handle({
          op: 'portProvider',
          id: current?.id || '',
          ...(merged.id ? { providerId: merged.id } : {}),
          type: 'note',
          name: merged.name || merged.title || '便签',
          x: merged.x,
          y: merged.y,
          config: { text: String(merged.text ?? merged.content ?? ''), ...(merged.color ? { color: merged.color } : {}) }
        });
      }
      if (op === 'save_group' || op === 'delete_group') {
        const curGroups = Array.isArray(current?.groups) ? current.groups.map(g => ({ ...g })) : [];
        if (op === 'delete_group') {
          const next = curGroups.filter(g => g.id !== merged.id && g.title !== (merged.title || merged.name));
          return await handle({ op: 'groups', id: current?.id || '', groups: next });
        }
        const gTitle = String(merged.title || merged.name || '分组').trim();
        const idx = curGroups.findIndex(g => (merged.id && g.id === merged.id) || (!merged.id && g.title === gTitle));
        const gObj = {
          id: idx >= 0 ? curGroups[idx].id : (merged.id || 'grp_' + crypto.randomBytes(4).toString('hex')),
          title: gTitle,
          color: merged.color || curGroups[idx]?.color || '#4f8cff',
          x: Number.isFinite(Number(merged.x)) ? Math.round(Number(merged.x)) : (curGroups[idx]?.x ?? 80),
          y: Number.isFinite(Number(merged.y)) ? Math.round(Number(merged.y)) : (curGroups[idx]?.y ?? 80),
          w: Number.isFinite(Number(merged.w ?? merged.width)) ? Math.round(Number(merged.w ?? merged.width)) : (curGroups[idx]?.w ?? 420),
          h: Number.isFinite(Number(merged.h ?? merged.height)) ? Math.round(Number(merged.h ?? merged.height)) : (curGroups[idx]?.h ?? 260)
        };
        if (idx >= 0) curGroups[idx] = gObj; else curGroups.push(gObj);
        return await handle({ op: 'groups', id: current?.id || '', groups: curGroups });
      }
      const nextPayload = {
        ...merged,
        op,
        id: merged.project_id || current?.id || '',
        nodeId: targetNodeId
      };
      if (op === 'add' && merged.parent) nextPayload.parent = resolveId(merged.parent);
      if (op === 'dependencies' && Array.isArray(merged.deps)) nextPayload.deps = merged.deps.map(resolveId);
      return await handle(nextPayload);
    }
  };

  syncStatus(true);
  return {
    handle: input => handle(input),
    snapshotFor,
    pause,
    setPanelOpen,
    syncStatus: () => syncStatus(true),
    markSeen,
    getStatusSnapshot,
    busApi,
    captureUpdateState() {
      const notes = [];
      for (const [k, list] of queuedNotesByNodeKey.entries()) {
        if (Array.isArray(list) && list.length) notes.push([k, list]);
      }
      return {
        currentProjectId: current?.id || '',
        pausedProjectIds: [...pausedProjects],
        queuedNotes: notes
      };
    },
    restoreUpdateState(saved) {
      if (!saved || typeof saved !== 'object') return;
      if (typeof saved.currentProjectId === 'string' && saved.currentProjectId) {
        const hit = projects.find(p => p.id === saved.currentProjectId);
        if (hit) current = hit;
      }
      if (Array.isArray(saved.pausedProjectIds)) {
        for (const pid of saved.pausedProjectIds) {
          if (typeof pid === 'string' && pid) pausedProjects.add(pid);
        }
      }
      if (Array.isArray(saved.queuedNotes)) {
        for (const entry of saved.queuedNotes) {
          if (Array.isArray(entry) && typeof entry[0] === 'string' && Array.isArray(entry[1]) && entry[1].length) {
            queuedNotesByNodeKey.set(entry[0], entry[1]);
          }
        }
      }
      publish(false);
      if (current && !pausedProjects.has(current.id) && current.lastOutcome === 'running') {
        setTimeout(() => {
          if (!disposed && current && !pausedProjects.has(current.id)) scheduleAutoNodes(current);
        }, 800).unref?.();
      }
    },
    async ensureNodeSession(bpNodeKey) {
      const found = findByNodeKey(bpNodeKey);
      if (!found || !bridge.blueprintChat?.nodeSession) return null;
      const { p, n } = found;
      const serializedData = readNodeSessionData(p, n);
      const ensured = await bridge.blueprintChat.nodeSession({
        op: 'ensure',
        key: bpNodeKey,
        root: p.root,
        config: nodeSessionConfig(p, n),
        model: effectiveModelForNode(p, n),
        serializedData
      });
      return ensured?.resource ? { resource: ensured.resource, serializedData, root: p.root } : null;
    },
    dispose() {
      const isUpdateShutdown = globalThis.__ocUpdatingShutdown === true || globalThis.__ocSourceUpdateDraining === true;
      panelOpen = false;
      if (!isUpdateShutdown) pause();
      disposed = true;
      if (!isUpdateShutdown) queuedNotesByNodeKey.clear();
      pendingPeerByNodeKey.clear();
      clearTimeout(timer);
      bridge.blueprintChat?.setNodeTurnHooks?.({});
      syncStatus(true);
    }
  };
}
