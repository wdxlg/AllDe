// node-graph-core.mjs — 团队协作与蓝图共用的节点底层模型、接口/提供节点状态机、连线与分组拓扑、生效上下文合成。
// 纯函数模块（不依赖 vscode），同时服务于：
//   1. 团队协作（automation-workbench.mjs）
//   2. 蓝图（blueprint.mjs + module-0177.mjs）
import crypto from 'node:crypto';
import path from 'node:path';
import {
  PORTS,
  PORT_ORDER,
  PROVIDER_TYPES,
  NOTE_COLORS,
  NOTE_DEFAULT_W,
  NOTE_DEFAULT_H,
  MEMBER_OUTPUTS,
  EVENT_KINDS,
  cleanVia,
  loadPortsState,
  normalizeProviderConfig,
  checkFeed,
  effectiveMember,
  boardWrites,
  boardAppend,
  pushEvent,
  claimFiles,
  releaseFiles,
  portsSnapshot,
  isProviderId
} from './collab-ports.mjs';
import {
  MEMBER_CUSTOM_KEYS,
  MEMBER_TOOL_CATEGORIES,
  MEMBER_CONFIRM_KINDS,
  MEMBER_REASONING_EFFORTS,
  memberCustomInput,
  publicMemberCustom,
  memberPromptLayer,
  memberAllowsTool,
  memberWriteViolation,
  memberConfirmKind,
  memberRequestOptions
} from './member-custom.mjs';

export {
  PORTS,
  PORT_ORDER,
  PROVIDER_TYPES,
  NOTE_COLORS,
  NOTE_DEFAULT_W,
  NOTE_DEFAULT_H,
  MEMBER_OUTPUTS,
  EVENT_KINDS,
  MEMBER_CUSTOM_KEYS,
  MEMBER_TOOL_CATEGORIES,
  MEMBER_CONFIRM_KINDS,
  MEMBER_REASONING_EFFORTS,
  cleanVia,
  loadPortsState,
  normalizeProviderConfig,
  checkFeed,
  effectiveMember,
  boardWrites,
  boardAppend,
  pushEvent,
  claimFiles,
  releaseFiles,
  portsSnapshot,
  isProviderId,
  memberCustomInput,
  publicMemberCustom,
  memberPromptLayer,
  memberAllowsTool,
  memberWriteViolation,
  memberConfirmKind,
  memberRequestOptions
};

export const GRAPH_NODE_W = 224;
export const GRAPH_NODE_H = 148;
export const GRAPH_TITLE_H = 28;
export const GRAPH_COL_GAP = 120;
export const GRAPH_ROW_GAP = 36;
export const GRAPH_GROUP_COLORS = [
  '#8a8a8a', '#c0504d', '#d08a35', '#c4ab35',
  '#4e9a5b', '#3a9a9a', '#4a7fc4', '#8a62c0'
];

const clampInt = (v, min, max, fallback) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
};

const clipText = (v, max = 4000) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '');

/** 统一清理分组（兼容旧蓝图 string[] 分组迁移为带坐标/标题/颜色的 ComfyUI 分组）。 */
export function cleanGraphGroups(rawGroups, nodePositions = null) {
  if (!Array.isArray(rawGroups)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < rawGroups.length && out.length < 60; i++) {
    const g = rawGroups[i];
    if (Array.isArray(g)) {
      if (!nodePositions) continue;
      const boxes = g.map(id => nodePositions[id]).filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y));
      if (boxes.length < 2) continue;
      const x1 = Math.min(...boxes.map(b => b.x));
      const y1 = Math.min(...boxes.map(b => b.y));
      const x2 = Math.max(...boxes.map(b => b.x + GRAPH_NODE_W));
      const y2 = Math.max(...boxes.map(b => b.y + GRAPH_NODE_H));
      const id = `g_mig_${i + 1}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        title: `分组 ${i + 1}`,
        color: GRAPH_GROUP_COLORS[6],
        x: Math.round(x1 - 24),
        y: Math.round(y1 - 54),
        w: Math.max(160, Math.round(x2 - x1 + 48)),
        h: Math.max(90, Math.round(y2 - y1 + 78))
      });
      continue;
    }
    if (!g || typeof g !== 'object') continue;
    const id = typeof g.id === 'string' && /^g_[A-Za-z0-9_-]{2,40}$/.test(g.id)
      ? g.id
      : ('g_' + crypto.randomUUID().replace(/-/g, '').slice(0, 10));
    if (seen.has(id)) continue;
    seen.add(id);
    const color = typeof g.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(g.color) ? g.color : GRAPH_GROUP_COLORS[6];
    out.push({
      id,
      title: clipText(g.title, 60) || '分组',
      color,
      x: clampInt(g.x, -100000, 100000, 0),
      y: clampInt(g.y, -100000, 100000, 0),
      w: clampInt(g.w, 160, 20000, 400),
      h: clampInt(g.h, 90, 20000, 260)
    });
  }
  return out;
}

/** 统一清理折叠节点 ID 列表。 */
export function cleanCollapsedIds(list, max = 500) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map(x => String(x || '').trim()).filter(Boolean))].slice(0, max);
}

/** 统一清理节点位置字典。 */
export function cleanNodePositions(raw, validIds = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!k || (validIds && !validIds.has(k))) continue;
    if (v && Number.isFinite(Number(v.x)) && Number.isFinite(Number(v.y))) {
      out[k] = { x: Math.round(Number(v.x)), y: Math.round(Number(v.y)) };
    }
  }
  return out;
}

/** 统一清理双向「协作（peer）」连线（去自环、去重）。 */
export function cleanPeerEdges(edges, validIds = null) {
  if (!Array.isArray(edges)) return [];
  const out = [];
  const seen = new Set();
  for (const e of edges) {
    if (!e || typeof e !== 'object') continue;
    const from = String(e.from || '').trim();
    const to = String(e.to || '').trim();
    if (!from || !to || from === to) continue;
    if (validIds && (!validIds.has(from) || !validIds.has(to))) continue;
    const pair = from < to ? `${from}|${to}` : `${to}|${from}`;
    if (seen.has(pair)) continue;
    seen.add(pair);
    out.push({ from, to, type: 'peer' });
  }
  return out;
}

/** 检测从 startId 出发沿 manage 有向边能否到达 targetId（用于防止上下级/依赖成环）。 */
export function canReachManageTarget(edges, startId, targetId) {
  const adj = new Map();
  for (const e of edges || []) {
    if (!e || (e.type && e.type !== 'manage')) continue;
    const f = e.fromNode || e.from;
    const t = e.toNode || e.to;
    if (!f || !t) continue;
    let list = adj.get(f);
    if (!list) { list = []; adj.set(f, list); }
    list.push(t);
  }
  const visited = new Set([startId]);
  const queue = [startId];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === targetId) return true;
    for (const nx of adj.get(cur) || []) {
      if (!visited.has(nx)) {
        visited.add(nx);
        queue.push(nx);
      }
    }
  }
  return false;
}

/** 统一拓扑分列自动排布（协作与蓝图共用同一套列宽、行距与居中规则）。 */
export function autoLayoutGraphNodes(nodeIds, manageEdges, {
  heightOf = () => GRAPH_NODE_H,
  padX = 40,
  padY = 84,
  colGap = GRAPH_COL_GAP,
  rowGap = GRAPH_ROW_GAP
} = {}) {
  const ids = [...new Set((nodeIds || []).map(x => (x && typeof x === 'object' ? x.id : x)).filter(Boolean))];
  if (!ids.length) return {};
  const idSet = new Set(ids);
  const children = new Map();
  const hasParent = new Set();
  for (const e of manageEdges || []) {
    if (!e || (e.type && e.type !== 'manage')) continue;
    if (!idSet.has(e.from) || !idSet.has(e.to) || e.from === e.to) continue;
    let list = children.get(e.from);
    if (!list) { list = []; children.set(e.from, list); }
    if (!list.includes(e.to)) list.push(e.to);
    hasParent.add(e.to);
  }
  const level = new Map();
  const visit = (id, depth, stack = new Set()) => {
    if (stack.has(id)) return;
    if ((level.get(id) ?? -1) >= depth) return;
    level.set(id, depth);
    stack.add(id);
    for (const ch of children.get(id) || []) visit(ch, depth + 1, stack);
    stack.delete(id);
  };
  const roots = ids.filter(id => !hasParent.has(id));
  for (const r of (roots.length ? roots : [ids[0]])) visit(r, 0);
  let maxDepth = Math.max(-1, ...level.values());
  for (const id of ids) {
    if (!level.has(id)) level.set(id, ++maxDepth);
  }
  const cols = new Map();
  for (const id of ids) {
    const d = level.get(id) || 0;
    let list = cols.get(d);
    if (!list) { list = []; cols.set(d, list); }
    list.push(id);
  }
  const sortedLevels = [...cols.keys()].sort((a, b) => a - b);
  const colHeight = d => {
    const list = cols.get(d) || [];
    return list.reduce((sum, id) => sum + (Number(heightOf(id)) || GRAPH_NODE_H), 0) + Math.max(0, list.length - 1) * rowGap;
  };
  const tallest = Math.max(0, ...sortedLevels.map(colHeight));
  const pos = {};
  sortedLevels.forEach((d, ci) => {
    let y = padY + (tallest - colHeight(d)) / 2;
    for (const id of cols.get(d) || []) {
      const h = Number(heightOf(id)) || GRAPH_NODE_H;
      pos[id] = { x: Math.round(padX + ci * (GRAPH_NODE_W + colGap)), y: Math.round(y) };
      y += h + rowGap;
    }
  });
  return pos;
}

/** 统一构建给画布前端的成员/节点自定义目录（工具分类、确认项、推理强度、MCP 服务器）。 */
export function buildMemberCatalog(mcpServers = []) {
  return {
    tools: MEMBER_TOOL_CATEGORIES,
    mcpServers: Array.isArray(mcpServers) ? mcpServers : [],
    confirm: MEMBER_CONFIRM_KINDS,
    efforts: MEMBER_REASONING_EFFORTS
  };
}

/**
 * 统一的接口节点与连线（Provider / Feed / Via / Board）状态变更器。
 * 团队协作与蓝图共用完全相同的校验和读写规则。
 */
export function mutateGraphPorts(portsState, { validMemberIds, nodeExists } = {}, action, input = {}) {
  if (!portsState || typeof portsState !== 'object') {
    throw new Error('接口状态未初始化。');
  }
  portsState.providers ||= {};
  portsState.feeds ||= [];
  portsState.board ||= {};
  portsState.events ||= [];
  const memberSet = validMemberIds instanceof Set ? validMemberIds : new Set(validMemberIds || []);
  const existsOnCanvas = typeof nodeExists === 'function' ? nodeExists : (id => memberSet.has(String(id).split('~')[0]));

  switch (action) {
    case 'portProvider': {
      const type = String(input.type || '');
      let pid = input.id ? String(input.id) : null;
      if (pid && !portsState.providers[pid]) throw new Error('节点不存在。');
      if (!pid) {
        if (!PROVIDER_TYPES[type]) throw new Error('未知的节点类型。');
        if (Object.keys(portsState.providers).length >= 80) throw new Error('画布上的接口节点最多 80 个。');
        pid = 'p_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
        portsState.providers[pid] = {
          type,
          name: PROVIDER_TYPES[type].label,
          x: 0,
          y: 0,
          config: normalizeProviderConfig(type, {})
        };
      }
      const p = portsState.providers[pid];
      if (input.name != null) p.name = String(input.name).trim().slice(0, 40) || PROVIDER_TYPES[p.type].label;
      if (Number.isFinite(input.x)) p.x = Math.round(input.x);
      if (Number.isFinite(input.y)) p.y = Math.round(input.y);
      if (input.config && typeof input.config === 'object') {
        p.config = normalizeProviderConfig(p.type, { ...p.config, ...input.config });
      }
      return { ok: true, id: pid, provider: p };
    }
    case 'portProviderFlags': {
      const ids = [].concat(input.ids || []).map(String);
      for (const k of ids) {
        const p = portsState.providers[k];
        if (!p || !PROVIDER_TYPES[p.type]?.port) continue;
        if ('bypass' in input) {
          if (input.bypass) p.bypass = true;
          else delete p.bypass;
        }
      }
      return { ok: true };
    }
    case 'portProviderMove': {
      for (const [k, p] of Object.entries(input.nodes || {})) {
        if (portsState.providers[k] && Number.isFinite(p?.x) && Number.isFinite(p?.y)) {
          portsState.providers[k].x = Math.round(p.x);
          portsState.providers[k].y = Math.round(p.y);
        }
      }
      return { ok: true };
    }
    case 'portProviderDelete': {
      const pid = String(input.id || '');
      if (!portsState.providers[pid]) throw new Error('节点不存在。');
      const removed = {
        provider: portsState.providers[pid],
        feeds: portsState.feeds.filter(f => f.from === pid),
        board: portsState.board[pid] || null
      };
      delete portsState.providers[pid];
      delete portsState.board[pid];
      portsState.feeds = portsState.feeds.filter(f => f.from !== pid);
      return { ok: true, removed };
    }
    case 'portFeed': {
      const feed = {
        id: 'f_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
        from: String(input.from || ''),
        to: String(input.to || ''),
        port: String(input.port || ''),
        ...(input.out ? { out: String(input.out) } : {}),
        at: new Date().toISOString()
      };
      if (!isProviderId(feed.from) && !existsOnCanvas(feed.from)) throw new Error('来源节点不在画布上。');
      if (!existsOnCanvas(feed.to)) throw new Error('目标节点不在画布上。');
      const r = checkFeed(portsState, memberSet, feed, { replace: input.replace !== false });
      if (!r.ok) throw new Error(r.reason);
      const replaced = portsState.feeds.filter(f => r.replace.includes(f.id));
      portsState.feeds = portsState.feeds.filter(f => !r.replace.includes(f.id));
      if (input.mode === 'override') feed.mode = 'override';
      else if (['tools', 'knowledge', 'rules'].includes(feed.port)) feed.mode = 'merge';
      portsState.feeds.push(feed);
      return { ok: true, feed, replaced };
    }
    case 'portUnfeed': {
      const list = [].concat(input.id || []).map(String);
      const gone = portsState.feeds.filter(f => list.includes(f.id));
      portsState.feeds = portsState.feeds.filter(f => !list.includes(f.id));
      return { ok: true, removed: gone };
    }
    case 'portFeedMode': {
      const f = portsState.feeds.find(x => x.id === input.id);
      if (!f) throw new Error('连线不存在。');
      if (!['tools', 'knowledge', 'rules'].includes(f.port)) throw new Error('这个接口只能接一根线，没有合并方式。');
      f.mode = input.mode === 'override' ? 'override' : 'merge';
      return { ok: true };
    }
    case 'portFeedVia': {
      const f = portsState.feeds.find(x => x.id === input.id);
      if (!f) throw new Error('连线不存在。');
      const via = cleanVia(input.via);
      if (via.length) f.via = via;
      else delete f.via;
      return { ok: true, via };
    }
    case 'portBoardClear': {
      if (!portsState.providers[input.id]) throw new Error('看板不存在。');
      portsState.board[input.id] = [];
      return { ok: true };
    }
    default:
      throw new Error('未知接口操作：' + action);
  }
}

/** 提取某个节点最新的结论文本（兼容协作 chat 与蓝图 messages/lastAnswer）。 */
export function extractNodeConclusion(src, chat = null) {
  if (!src) return '';
  if (Array.isArray(chat) && chat.length) {
    const last = [...chat].reverse().find(m => m.from === src.id && m.kind === 'chat' && !m.fold && m.text);
    if (last?.text) return String(last.text).trim();
  }
  if (typeof src.lastAnswer === 'string' && src.lastAnswer.trim()) return src.lastAnswer.trim();
  if (Array.isArray(src.messages)) {
    const lastMsg = [...src.messages].reverse().find(m => m && m.role === 'assistant' && typeof m.content === 'string' && m.content.trim());
    if (lastMsg) return lastMsg.content.trim();
  }
  return '';
}

/** 提取某个节点最新的产物摘要（兼容协作 tasks 与蓝图 files + lastAnswer）。 */
export function extractNodeArtifact(src, tasks = null) {
  if (!src) return '';
  if (Array.isArray(tasks) && tasks.length) {
    const done = tasks
      .filter(t => t.assigneeMemberId === src.id && ['completed', 'review'].includes(t.status) && t.output)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0];
    if (done) return `任务「${done.title}」：${String(done.output).trim()}`;
  }
  const parts = [];
  if (Array.isArray(src.files) && src.files.length) {
    parts.push('变更文件：' + src.files.map(f => `${f.relPath || f.path}${f.action ? `（${f.action}）` : ''}`).join('、'));
  }
  const ans = extractNodeConclusion(src);
  if (ans) parts.push(ans);
  return parts.join('\n');
}

/**
 * 计算节点的最终生效配置与协作上下文层（叠加「更多设置」自定义字段 + 接口节点 Provider/Feed + 同级协作 Peer 连线）。
 */
export function resolveEffectiveGraphNode(node, portsState, {
  members = [],
  peers = [],
  chat = null,
  tasks = null,
  root = '',
  resolveConclusion: customConclusion = null,
  resolveArtifact: customArtifact = null
} = {}) {
  if (!node) return { node: null, promptLayer: '', effectiveRoot: root };
  // Blueprint nodes carry `allowedTools` (so `node.tools` stays the runtime tool trace array); Collaboration members use `node.tools` directly.
  const normalizedNode = {
    ...node,
    tools: 'allowedTools' in node
      ? (Array.isArray(node.allowedTools) ? node.allowedTools : null)
      : (Array.isArray(node.tools) ? node.tools : null)
  };
  const effective = portsState
    ? effectiveMember(normalizedNode, portsState, {
        members,
        chat,
        tasks,
        resolveConclusion: customConclusion || (src => extractNodeConclusion(src, chat)),
        resolveArtifact: customArtifact || (src => extractNodeArtifact(src, tasks))
      })
    : normalizedNode;

  const peerIds = new Set();
  for (const e of peers || []) {
    if (!e || (e.type && e.type !== 'peer')) continue;
    if (e.from === node.id) peerIds.add(e.to);
    else if (e.to === node.id) peerIds.add(e.from);
  }
  const peerBlocks = [];
  for (const pid of peerIds) {
    const mate = members.find(m => m.id === pid);
    if (!mate || mate.skipped || mate.enabled === false) continue;
    const conclusion = extractNodeConclusion(mate, chat).slice(-2000);
    const files = Array.isArray(mate.files) && mate.files.length ? mate.files.map(f => f.relPath || f.path).join('、') : '';
    const duty = mate.roleName || mate.task || '';
    peerBlocks.push(
      `- 协作伙伴「${mate.name}」${duty ? `（职责：${String(duty).slice(0, 200)}）` : ''}` +
      (files ? `\n  涉及文件：${files}` : '') +
      (conclusion ? `\n  最新进展/结论：${conclusion}` : '')
    );
  }

  let promptLayer = memberPromptLayer(effective);
  if (peerBlocks.length) {
    promptLayer += `\n\n## 画布同级协作伙伴（双向协作连线）\n${peerBlocks.join('\n')}`;
  }

  const effectiveRoot = root && effective.workDir && effective.workDir !== '.'
    ? path.resolve(root, effective.workDir)
    : root;

  return {
    node: effective,
    promptLayer,
    effectiveRoot
  };
}

/**
 * 节点完成一轮回复后，统一把 `#看板 ...` 写入共享看板并记录协作事件。
 */
export function applyReplyBoardAndEvents(portsState, effectiveNode, replyText, { fromId, deliverToIds = [] } = {}) {
  if (!portsState || !effectiveNode) return { boardCount: 0 };
  const actorId = fromId || effectiveNode.id;
  let boardCount = 0;
  if (effectiveNode.board?.id && replyText) {
    const entries = boardWrites(replyText);
    if (entries.length) {
      boardCount = boardAppend(portsState, effectiveNode.board.id, actorId, entries);
      if (boardCount > 0) {
        pushEvent(portsState, {
          kind: 'board',
          from: actorId,
          to: effectiveNode.board.id,
          text: entries[0]
        });
      }
    }
  }
  if (replyText && Array.isArray(deliverToIds)) {
    for (const toId of deliverToIds) {
      pushEvent(portsState, {
        kind: 'deliver',
        from: actorId,
        to: toId,
        text: String(replyText).replace(/\s+/g, ' ').trim().slice(0, 160)
      });
    }
  }
  return { boardCount };
}
