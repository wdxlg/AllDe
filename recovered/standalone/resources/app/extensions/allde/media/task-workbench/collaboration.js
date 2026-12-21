(() => {
  'use strict';
  // 团队协作：统一画布（AllDeUnifiedCanvas.createGraphStage）+ 同屏对话工作台 + 成员库滑出抽屉 + 活动时间线。
  const vscode = acquireVsCodeApi();
  const $ = id => document.getElementById(id);
  const pending = new Map();
  const SVG = 'http://www.w3.org/2000/svg';
  window.__ocVs = vscode;
  document.body.classList.add('oc-rd');

  // 共享富媒体渲染器（图片 / 音视频 / PDF / HTML / 网页）
  const RX = window.AllDeRich || null;
  const rxHost = RX ? RX.canvasHost(vscode, 'rxc_') : null;
  const RX_MEDIA = new Set(['video', 'audio', 'pdf', 'html']);
  function rxMessage(text, atts, arts) {
    if (!RX) return null;
    const items = [];
    for (const a of [...(atts || []), ...(arts || [])]) {
      const d = RX.detect({ path: a.path, name: a.title || a.name, mime: a.mimeType });
      if (d && RX_MEDIA.has(d.kind)) items.push(d);
    }
    const skip = new Set([...(atts || []), ...(arts || [])].map(a => String(a.path || '').toLowerCase()).filter(Boolean));
    const box = RX.previews(String(text || ''), rxHost, { items, skip, max: 6, webMax: 3, compact: true, width: 520, webHeight: 360 });
    if (box) box.classList.add('tc-rich');
    return box;
  }

  const CUSTOM_KEYS = ['personaId', 'goal', 'backstory', 'tools', 'writeScope', 'confirm', 'reasoningEffort', 'temperature', 'maxOutputTokens', 'fallbackModel', 'maxParallel', 'modelConfig', 'modelConfigSummary'];
  const stateLabels = { queued: '待开始', running: '进行中', blocked: '受阻', review: '待验收', completed: '已完成', cancelled: '已取消' };
  const subLabels = { queued: '排队', running: '工作中', idle: '空闲', error: '出错' };
  const PALETTE = ['#4f8cff', '#22b8a6', '#f0a030', '#e0607e', '#9b7bf2', '#4cbb5e', '#e07a3c', '#3fa7d6'];
  const EFFORT_LABEL = { minimal: '极低', low: '低', medium: '中', high: '高', xhigh: '很高', max: '最高', disabled: '关闭思考' };
  const EV_COLORS = { dispatch: '#4f8cff', deliver: '#4cbb5e', review: '#9b7bf2', approve: '#4cbb5e', reject: '#e0607e', escalate: '#f0a030', message: '#8a94a6', adhoc: '#f0a030', board: '#3fa7d6', conflict: '#e0607e' };
  const EV_LABELS = { dispatch: '派活', deliver: '交付', review: '审查', approve: '通过', reject: '打回', escalate: '上报', message: '点名', adhoc: '临时协作', board: '写看板', conflict: '抢文件' };
  const FOLLOW_CHAT = { vendor: 'allde-follow-chat', id: 'follow-chat', name: '跟随 Chat 当前模型' };

  const saved = vscode.getState() || {};
  let sequence = 0;
  let data = null;
  let placeAfterSave = false;
  let pendingPlaceCtx = null;
  let editing = null;
  let deleteArmed = false;
  let lastChatKey = '';
  let lastConvKey = '';
  let membersOpen = false;
  let memberFilter = '';
  let memberScopeFilter = 'all';
  let editorClosedByUser = false;
  let wEdits = {};
  let wPop = null;
  let teamPop = null;
  let evSeen = null;
  let evReplay = null;
  let views = saved.views && typeof saved.views === 'object' ? saved.views : {};
  let page = saved.page === 'activity' ? 'activity' : 'workbench';
  let layoutMode = ['split', 'canvas', 'chat'].includes(saved.layoutMode) ? saved.layoutMode : 'split';
  let chatPct = Number.isFinite(saved.chatPct) ? Math.min(68, Math.max(24, Number(saved.chatPct))) : 44;
  let channel = typeof saved.channel === 'string' ? saved.channel : 'group';
  let needFitWs = null;
  let lastStageSig = '';
  let lastStateSig = '';

  const remember = () => {
    const v = stage?.getView?.();
    if (data?.workspaceId && v) views[data.workspaceId] = { x: Math.round(v.x), y: Math.round(v.y), k: +v.k.toFixed(3) };
    vscode.setState({ page, layoutMode, chatPct, channel, views });
  };

  function notice(message, error = false) {
    if (!error || !message) return;
    const text = String(message ?? '').trim();
    if (text) vscode.postMessage({ type: 'allde.notice', text, error: true });
  }
  function dutyHandoff(ref) {
    const id = String(ref?.id || ref || '');
    if (!id.startsWith('oc-duty:')) return;
    vscode.postMessage({ type: 'canvas', id: 'ho_' + Date.now(), action: 'dutyHandoff', input: { ai: 'ai:' + id.slice(8).toLowerCase() } });
  }
  function api(action, input = {}) {
    return new Promise((resolve, reject) => {
      const id = 'ui_' + (++sequence);
      pending.set(id, { resolve, reject });
      vscode.postMessage({ type: 'action', id, action, input });
    });
  }
  function pickModelAt(anchor, options) {
    const b = anchor?.getBoundingClientRect?.();
    const webviewAnchor = b && { left: b.left / innerWidth, right: b.right / innerWidth, top: b.top / innerHeight, bottom: b.bottom / innerHeight };
    return api('pickModelShared', { ...options, webviewAnchor });
  }
  function modelConfigAt(anchor, model, config, mode = 'inspect') {
    const b = anchor?.getBoundingClientRect?.();
    const webviewAnchor = b && { left: b.left / innerWidth, right: b.right / innerWidth, top: b.top / innerHeight, bottom: b.bottom / innerHeight };
    return api('modelConfigShared', { model, config: config || {}, mode, webviewAnchor });
  }
  async function act(action, input = {}, button) {
    if (button) button.disabled = true;
    try { return await api(action, input); }
    catch (error) { notice(error.message, true); throw error; }
    finally { if (button) button.disabled = false; }
  }
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function svg(tag, attrs = {}) {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  }
  function option(value, text) {
    const node = el('option', text);
    node.value = value;
    return node;
  }
  const ENTER_MS = 150;
  function motionOK() {
    return !document.documentElement.classList.contains('oc-notrans') && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function makeEnter(cls = 'tc-enter') {
    let seen = null;
    const at = new Map();
    return pairs => {
      const now = performance.now(), ok = motionOK(), next = new Set();
      let n = 0;
      for (const [k, node] of pairs) {
        if (!node) continue;
        next.add(k);
        if (!seen) continue;
        let t = at.get(k);
        if (t === undefined && !seen.has(k) && ok) { t = now + Math.min(n++, 10) * 16; at.set(k, t); }
        if (t === undefined) continue;
        const rest = t + ENTER_MS - now;
        if (rest <= 0 || !ok) { at.delete(k); continue; }
        node.classList.add(cls);
        node.style.animationDelay = Math.round(t - now) + 'ms';
        clearTimeout(node._enterT);
        node._enterT = setTimeout(() => { node.classList.remove(cls); node.style.animationDelay = ''; }, rest + 30);
      }
      seen = next;
      for (const k of [...at.keys()]) if (!next.has(k)) at.delete(k);
    };
  }

  // ---------- 数据访问 ----------
  const modelValue = model => model ? JSON.stringify({ vendor: model.vendor, id: model.id }) : '';
  const members = () => (data?.staff?.employees || []).filter(member => !member.temporary);
  const team = () => data?.team || { nodes: {}, edges: [], chat: [], settings: {}, subagents: [] };
  const pstate = () => team().ports || { providers: {}, feeds: [], board: {}, events: [], ports: {}, catalog: { ports: {}, order: [], providers: {}, outputs: {} } };
  const subs = () => team().subagents || [];
  const subsOf = id => subs().filter(s => s.parentId === baseOf(id));
  const isSubCh = ch => String(ch || '').startsWith('sub:');
  const subOfCh = ch => subs().find(s => 'sub:' + s.id === ch);
  const subFull = new Map();
  let subFetching = '';
  const isSubagent = m => !!m && (m.subagent === true || m.isSubagent === true || !!m.parentId || !!m.parentID || !!m.parentSessionId || m.kind === 'subagent' || /^sub:/.test(String(m.id)));
  const agents = () => data?.team?.agents || [];
  const agentOf = id => agents().find(a => a.id === id) || null;
  const dmMembers = () => {
    const ok = members().filter(m => !isSubagent(m) && !m.temporary);
    const ids = new Set(ok.map(m => m.id));
    const list = agents().filter(a => ids.has(a.memberId));
    if (!list.length) return ok;
    return list.map(a => ({ ...ok.find(m => m.id === a.memberId), id: a.id, memberId: a.memberId, name: a.name, baseName: ok.find(m => m.id === a.memberId)?.name }));
  };
  const roleName = id => data?.roles?.find(r => r.id === id)?.name || '未设岗位';
  const baseOf = k => {
    k = String(k || '');
    const n = data?.team?.nodes?.[k];
    return n && typeof n.memberId === 'string' && n.memberId ? n.memberId : k.split('~')[0];
  };
  const parallelCap = mid => {
    const l = data?.team?.limits;
    if (l && Object.prototype.hasOwnProperty.call(l, mid)) return Number.isInteger(l[mid]) && l[mid] >= 1 ? l[mid] : Infinity;
    const v = members().find(m => m.id === mid)?.maxParallel;
    return Number.isInteger(v) && v >= 1 ? v : Infinity;
  };
  const capText = c => c === Infinity ? '不限' : String(c);
  const nodeKeys = () => Object.keys(team().nodes || {});
  const nodeExists = k => !!team().nodes?.[k];
  const keyOrder = id => (a, b) => a === id ? -1 : b === id ? 1 : a < b ? -1 : a > b ? 1 : 0;
  const nodeKeysOf = id => nodeKeys().filter(k => baseOf(k) === id).sort(keyOrder(id));
  const nodeCount = mid => nodeKeysOf(mid).length;
  const onCanvas = id => nodeExists(id) || nodeKeysOf(id).length > 0;
  const canvasMembers = () => members().filter(m => onCanvas(m.id));
  function canvasNodes() {
    const by = {}, out = [];
    for (const k of nodeKeys()) (by[baseOf(k)] ??= []).push(k);
    for (const m of members()) {
      for (const k of (by[m.id] || []).sort(keyOrder(m.id))) {
        out.push({ ...m, id: k, memberId: m.id, name: agentOf(k)?.name || m.name, baseName: m.name });
      }
    }
    return out;
  }
  const newNodeKey = id => baseOf(id) + '~' + Math.random().toString(36).slice(2, 8);
  function nodeEdges() {
    return (team().edges || []).map(e => {
      const f = e.fromNode && nodeExists(e.fromNode) ? e.fromNode : e.from;
      const t = e.toNode && nodeExists(e.toNode) ? e.toNode : e.to;
      return f === e.from && t === e.to ? e : { ...e, from: f, to: t, memberFrom: e.from, memberTo: e.to };
    });
  }
  const dmFor = mid => { const a = agents().find(a => a.memberId === mid); return 'dm:' + (a ? a.id : mid); };
  const busyIs = (b, m) => !!b && !b.subId && (b.nodeId ? b.nodeId === m.id : b.memberId === (m.memberId || m.id));
  const memberName = id => id === 'user' ? '我' : id === 'system' ? '系统' : agentOf(id)?.name || members().find(m => m.id === baseOf(id))?.name || '已删除成员';
  const avatarUrl = id => { const u = data?.team?.avatars?.[baseOf(id)]; return typeof u === 'string' && u.startsWith('data:image/') ? u : ''; };
  function speakerName(from) {
    if (String(from).startsWith('ai:')) return String(from).slice(3);
    if (String(from).startsWith('sub:')) { const s = subs().find(x => 'sub:' + x.id === from); return s ? s.name : '已删除子代理'; }
    return memberName(from);
  }
  function colorOf(id) { let h = 0; for (const c of baseOf(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; }
  const initial = name => [...String(name || '?').trim()][0] || '?';
  const cut = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const catalogModels = () => data?.routingCatalog?.models || [];
  const findModel = ref => ref ? catalogModels().find(x => x.vendor === ref.vendor && x.id === ref.id) : null;
  const modelGroup = x => x.group || '其他';
  const modelName = ref => { if (ref?.vendor === FOLLOW_CHAT.vendor) return FOLLOW_CHAT.name; const x = findModel(ref); return x?.name || ref?.id || ''; };
  const shortModel = m => m.kind === 'mcp' ? (m.temporary ? '临时 · 外部 MCP' : '外部 MCP') : m.model ? cut(modelName(m.model), 22) : '未选模型';
  const customOf = m => Object.fromEntries(CUSTOM_KEYS.map(k => [k, m?.[k] ?? null]));
  const mcat = () => data?.memberCatalog || { tools: [{ id: 'read', label: '读取文件' }, { id: 'write', label: '写入文件' }, { id: 'command', label: '运行命令' }, { id: 'browser', label: '浏览器 / 屏幕查看' }], mcpServers: [], confirm: [{ id: 'command', label: '运行命令' }, { id: 'delete', label: '删除文件' }, { id: 'write', label: '任何文件写入' }, { id: 'mcp', label: '调用 MCP 工具' }], efforts: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'disabled'] };
  function isMemberReadOnly(m) { return Array.isArray(m?.tools) && !m.tools.includes('write') && !m.tools.includes('command'); }
  function memberModelInfo(m) {
    if (m.kind === 'mcp') return { text: m.temporary ? '临时 · 外部 MCP' : '外部 MCP', warn: false };
    if (!m.model) return { text: '未选模型', warn: true };
    const hit = m.model.vendor === FOLLOW_CHAT.vendor ? FOLLOW_CHAT : findModel(m.model);
    if (hit) return { text: hit.name || hit.id, warn: false };
    return { text: '不可用 · ' + String(m.model.name || m.model.id || ''), warn: true };
  }
  function chatTaskOwner(taskId) { return team().chat.find(m => m.kind === 'task' && m.taskId === taskId)?.assignee || null; }
  function taskOwnedBy(taskId, m) {
    const x = team().chat.find(c => c.kind === 'task' && c.taskId === taskId);
    if (!x || !m) return false;
    return m.memberId ? (x.assigneeNode || x.assignee) === m.id : x.assignee === m.id;
  }

  // ---------- 工作台布局切换 & 分割条 ----------
  function applyLayoutUi() {
    const wb = $('tc-workbench');
    if (wb) {
      wb.hidden = page !== 'workbench';
      wb.dataset.layout = layoutMode;
      wb.style.setProperty('--tc-chat-w', chatPct.toFixed(1) + '%');
    }
    const actPage = $('page-activity');
    if (actPage) actPage.hidden = page !== 'activity';
    $('tab-canvas')?.setAttribute('aria-selected', String(page === 'workbench'));
    $('tab-activity')?.setAttribute('aria-selected', String(page === 'activity'));
    const seg = $('tc-layout-seg');
    if (seg) {
      seg.hidden = page !== 'workbench';
      for (const b of seg.querySelectorAll('button[data-layout]')) {
        b.setAttribute('aria-pressed', String(b.dataset.layout === layoutMode));
      }
    }
    syncChatNarrow();
    updateTabDot();
  }
  function syncChatNarrow() {
    const chatPage = $('page-chat');
    if (!chatPage) return;
    const w = chatPage.clientWidth || 0;
    chatPage.classList.toggle('is-narrow', layoutMode === 'split' && w > 0 && w < 580);
  }
  function showPage(next) {
    page = next === 'activity' ? 'activity' : 'workbench';
    if (page !== 'workbench') stage?.closeOverlays?.();
    remember();
    applyLayoutUi();
    if (page === 'workbench') {
      if (layoutMode !== 'chat') drawCanvas();
      if (layoutMode !== 'canvas') { lastChatKey = ''; drawChatPage(); }
    }
  }
  function setLayoutMode(next) {
    if (!['split', 'canvas', 'chat'].includes(next)) return;
    layoutMode = next;
    if (page !== 'workbench') page = 'workbench';
    remember();
    applyLayoutUi();
    if (layoutMode !== 'chat') requestAnimationFrame(() => { drawCanvas(); if (needFitWs && needFitWs === data?.workspaceId) { needFitWs = null; stage?.fitView(); } });
    if (layoutMode !== 'canvas') { lastChatKey = ''; drawChatPage(); $('tc-input')?.focus(); }
  }
  $('tab-canvas')?.addEventListener('click', () => showPage('workbench'));
  $('tab-activity')?.addEventListener('click', () => showPage('activity'));
  for (const b of document.querySelectorAll('#tc-layout-seg button[data-layout]')) {
    b.addEventListener('click', () => setLayoutMode(b.dataset.layout));
  }
  function updateTabDot() {
    const dot = $('tc-tab-dot');
    if (dot) dot.hidden = !(data?.team?.busy && (page !== 'workbench' || layoutMode === 'canvas'));
  }
  function openChat(next) {
    channel = next;
    if (page !== 'workbench') page = 'workbench';
    if (layoutMode === 'canvas') layoutMode = 'split';
    remember();
    lastChatKey = '';
    lastConvKey = '';
    applyLayoutUi();
    drawChatPage();
    $('tc-input')?.focus();
  }
  function openSub(id) { openChat('sub:' + id); }

  // 拖拽分割条
  {
    const sash = $('tc-split-sash');
    const wb = $('tc-workbench');
    if (sash && wb) {
      let resizing = false, raf = 0, lastX = 0;
      const applyAt = cx => {
        const r = wb.getBoundingClientRect();
        if (r.width <= 0) return;
        const pct = ((r.right - cx) / r.width) * 100;
        chatPct = Math.min(68, Math.max(24, pct));
        wb.style.setProperty('--tc-chat-w', chatPct.toFixed(1) + '%');
        syncChatNarrow();
      };
      sash.addEventListener('pointerdown', ev => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        resizing = true;
        sash.classList.add('dragging');
        document.body.classList.add('tc-resizing');
        try { sash.setPointerCapture(ev.pointerId); } catch {}
      });
      sash.addEventListener('pointermove', ev => {
        if (!resizing) return;
        lastX = ev.clientX;
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; applyAt(lastX); });
      });
      const stop = () => {
        if (!resizing) return;
        resizing = false;
        if (raf) { cancelAnimationFrame(raf); raf = 0; applyAt(lastX); }
        sash.classList.remove('dragging');
        document.body.classList.remove('tc-resizing');
        remember();
      };
      sash.addEventListener('pointerup', stop);
      sash.addEventListener('pointercancel', stop);
      sash.addEventListener('dblclick', () => {
        chatPct = 44;
        wb.style.setProperty('--tc-chat-w', '44%');
        syncChatNarrow();
        remember();
      });
      if (typeof ResizeObserver === 'function') {
        new ResizeObserver(() => syncChatNarrow()).observe(wb);
      }
    }
  }

  // ---------- 成员库滑出抽屉 ----------
  function openMembersSheet(member = null, place = false, ctx = null) {
    if (member && member.memberId) member = members().find(x => x.id === member.memberId) || member;
    if (member?.temporary) { notice('临时成员是正在连接的 MCP 对话，断开后自动消失，不能编辑或删除。'); return; }
    membersOpen = true;
    placeAfterSave = !member && !!place;
    pendingPlaceCtx = ctx || null;
    $('tc-members-backdrop').hidden = false;
    $('page-members').hidden = false;
    $('tc-open-members')?.setAttribute('aria-expanded', 'true');
    if (member) openEditor(member);
    else if (!place && !editing && members().length && window.innerWidth > 780) openEditor(members()[0], { focus: false });
    else openEditor(null);
    drawMembers();
  }
  function closeMembersSheet() {
    if (!membersOpen) return;
    membersOpen = false;
    placeAfterSave = false;
    pendingPlaceCtx = null;
    $('tc-members-backdrop').hidden = true;
    $('page-members').hidden = true;
    $('tc-open-members')?.setAttribute('aria-expanded', 'false');
    closeEditor(false);
  }
  $('tc-open-members')?.addEventListener('click', () => membersOpen ? closeMembersSheet() : openMembersSheet(null, false));
  $('tc-members-close')?.addEventListener('click', closeMembersSheet);
  $('tc-members-backdrop')?.addEventListener('click', closeMembersSheet);

  // ---------- 乐观成员写入 ----------
  function applyEdits() {
    for (const [id, e] of Object.entries(wEdits)) {
      const m = members().find(x => x.id === id);
      if (!m) { delete wEdits[id]; continue; }
      const same = Object.keys(e.patch).every(k => JSON.stringify(m[k]) === JSON.stringify(e.patch[k]));
      if (same && (m.version || 0) >= (e.version || 0) || Date.now() - e.at > 15000) { delete wEdits[id]; continue; }
      Object.assign(m, e.patch);
      if ((e.version || 0) > (m.version || 0)) m.version = e.version;
    }
  }
  async function putMember(id, patch) {
    id = baseOf(id);
    const m = members().find(x => x.id === id);
    if (!m) throw Error('成员不存在。');
    const next = { ...m, ...patch };
    const body = {
      id, expected_version: m.version, name: String(next.name || '').trim(), kind: next.kind, roleId: next.roleId,
      model: next.kind === 'api' ? next.model || null : null,
      allowedPaths: Array.isArray(next.allowedPaths) && next.allowedPaths.length ? next.allowedPaths : ['.'],
      allowShell: next.allowShell === true, canManage: next.canManage === true, enabled: next.enabled !== false,
      ...customOf(next)
    };
    if (!body.name) throw Error('名字不能为空。');
    const before = Object.fromEntries(Object.keys(patch).map(k => [k, m[k]]));
    Object.assign(m, patch);
    wEdits[id] = { patch: { ...(wEdits[id]?.patch || {}), ...patch }, at: Date.now(), version: 0 };
    drawCanvas(true);
    drawMembers();
    try {
      const savedM = await act('saveEmployee', body);
      const v = savedM?.version || ((m.version || 0) + 1);
      if (wEdits[id]) wEdits[id].version = v;
      m.version = Math.max(m.version || 0, v);
      return before;
    } catch (error) {
      if (wEdits[id]) {
        for (const k of Object.keys(patch)) delete wEdits[id].patch[k];
        if (!Object.keys(wEdits[id].patch).length) delete wEdits[id];
      }
      Object.assign(m, before);
      lastStageSig = '';
      drawCanvas(true);
      drawMembers();
      throw error;
    }
  }
  async function putSub(id, allow) {
    id = baseOf(id);
    const st = team().settings?.[id] || {};
    const nextOpts = normalizeSubOptsFront({ ...(st.subagentOptions || {}), enabled: allow }, allow);
    await act('teamMemberSettings', { memberId: id, allowSubagents: allow, maxSubagents: nextOpts.maxActive, subagentOptions: nextOpts });
    if (data.team) {
      data.team.settings = { ...(data.team.settings || {}), [id]: { ...st, allowSubagents: allow, maxSubagents: nextOpts.maxActive, subagentOptions: nextOpts } };
    }
    if (editing?.id === id) { editorSubOpts = nextOpts; paintEditorSubBtn(); }
    drawCanvas(true);
    drawMembers();
  }

  // ---------- 画布操作 ----------
  function freeSpot() {
    const UC = window.AllDeUnifiedCanvas;
    const NW = UC?.NODE_W || 224, NH = UC?.NODE_H || 146;
    const pos = team().nodes || {};
    const placed = Object.values(pos).filter(Boolean).map(p => ({ x: p.x, y: p.y, w: NW, h: NH }));
    const v = stage?.getView?.() || { x: 0, y: 0, k: 1 };
    const sc = $('tc-scroll');
    const x0 = Math.round(-v.x / v.k) + 48;
    const y0 = Math.round(-v.y / v.k) + 80;
    const width = Math.max(NW + 80, (sc?.clientWidth || 800) / v.k);
    for (let y = y0; y < y0 + 30 * (NH + 60); y += NH + 60) {
      for (let x = x0; x + NW <= x0 + width - 48 || x === x0; x += NW + 44) {
        if (!placed.some(p => x < p.x + p.w + 16 && x + NW + 16 > p.x && y < p.y + p.h + 16 && y + NH + 16 > p.y)) return { x, y };
      }
    }
    return { x: x0, y: y0 };
  }
  async function addToCanvas(id, at, wire = null) {
    id = baseOf(id);
    const key = nodeExists(id) ? newNodeKey(id) : id;
    const UC = window.AllDeUnifiedCanvas;
    const NW = UC?.NODE_W || 224, SLOT1 = UC?.SLOT1 || 43, SLOT2 = UC?.SLOT2 || 65;
    let p = at ? { x: Math.round(at.x), y: Math.round(at.y) } : freeSpot();
    if (at && wire) {
      if (wire.type === 'manage') p = { x: Math.round(at.x), y: Math.round(at.y - SLOT1) };
      else if (wire.type === 'manage-up') p = { x: Math.round(at.x - NW), y: Math.round(at.y - SLOT1) };
      else p = wire.side === 'right' ? { x: Math.round(at.x), y: Math.round(at.y - SLOT2) } : { x: Math.round(at.x - NW), y: Math.round(at.y - SLOT2) };
    }
    try {
      await act('teamLayout', { nodes: { [key]: p } });
      if (data?.team) data.team.nodes = { ...(data.team.nodes || {}), [key]: p };
      if (wire) {
        if (wire.type === 'manage') await api('teamEdges', { from: wire.id, to: [key], type: 'manage' });
        else if (wire.type === 'manage-up') await api('teamEdges', { from: key, to: [wire.id], type: 'manage' });
        else await api('teamEdges', { from: wire.id, to: [key], type: 'peer' });
      }
      stage?.setSelection([key]);
      drawCanvas(true);
      drawMembers();
      return key;
    } catch { return null; }
  }
  async function removeFromCanvas(ids) {
    ids = [].concat(ids).filter(Boolean);
    if (!ids.length) return;
    try {
      await act('teamLayout', { nodes: Object.fromEntries(ids.map(id => [id, null])) });
      if (data?.team) {
        for (const id of ids) delete data.team.nodes?.[id];
        data.team.edges = (data.team.edges || []).filter(e => !ids.includes(e.fromNode || e.from) && !ids.includes(e.toNode || e.to));
      }
      stage?.setSelection([]);
      drawCanvas(true);
      drawMembers();
    } catch {}
  }
  async function connectEdge(from, to, type) {
    if (!from || !to || from === to) return false;
    const r = await act('teamEdges', { from, to: [to], type });
    if (!r?.added?.length && r?.skipped?.length) notice(r.skipped[0].reason, true);
    return (r?.added?.length || 0) > 0;
  }
  async function duplicateNodes(ids) {
    const pos = team().nodes || {};
    const valid = [...new Set(ids)].filter(k => pos[k]);
    if (!valid.length) return;
    const map = {};
    const layoutPatch = {};
    for (const src of valid) {
      const nk = newNodeKey(src);
      map[src] = nk;
      layoutPatch[nk] = { x: Math.round(pos[src].x + 28), y: Math.round(pos[src].y + 28) };
    }
    try {
      await act('teamLayout', { nodes: layoutPatch });
      for (const e of nodeEdges()) {
        if (map[e.from] && map[e.to]) await api('teamEdges', { from: map[e.from], to: [map[e.to]], type: e.type }).catch(() => {});
      }
      stage?.setSelection(Object.values(map));
      drawCanvas(true);
      drawMembers();
    } catch {}
  }
  function closeWidgetPop() { if (wPop) { wPop.box.remove(); wPop = null; } }
  function openRolePop(id, anchor) {
    if (wPop && wPop.id === id) { closeWidgetPop(); return; }
    closeWidgetPop();
    const m = members().find(x => x.id === baseOf(id));
    if (!m) return;
    const box = el('div', null, 'tc-wpop tc-wedit');
    box.setAttribute('role', 'listbox');
    for (const t of ['pointerdown', 'mousedown', 'dblclick', 'click', 'contextmenu', 'wheel']) box.addEventListener(t, ev => ev.stopPropagation());
    const list = el('div', null, 'tc-wpop-list');
    for (const r of data?.roles || []) {
      if (r.id === 'observer') continue;
      const sel = r.id === m.roleId;
      const row = el('div', null, 'tc-wpop-row' + (sel ? ' selected' : ''));
      row.append(el('span', sel ? '✓' : '', 'tc-wpop-check'), el('span', r.name, 'tc-wpop-name'));
      row.onclick = () => { closeWidgetPop(); putMember(id, { roleId: r.id }).catch(() => {}); };
      list.append(row);
    }
    box.append(el('div', '岗位', 'tc-wpop-head'), list);
    document.body.append(box);
    wPop = { id, box };
    const b = anchor.getBoundingClientRect();
    box.style.minWidth = Math.max(180, b.width) + 'px';
    const h = box.offsetHeight;
    box.style.left = Math.max(6, Math.min(b.left, innerWidth - box.offsetWidth - 6)) + 'px';
    box.style.top = (b.bottom + 4 + h <= innerHeight - 6 ? b.bottom + 4 : Math.max(6, b.top - 4 - h)) + 'px';
  }
  document.addEventListener('pointerdown', ev => { if (wPop && !wPop.box.contains(ev.target)) closeWidgetPop(); }, true);

  // ---------- 挂载 UnifiedCanvas ----------
  const UC = window.AllDeUnifiedCanvas;
  const stage = UC ? UC.createGraphStage({
    stageEl: $('tc-scroll'),
    ariaLabel: '团队协作画布',
    searchPlaceholder: '找成员或任务  /',
    primaryCategoryLabel: '成员',
    primaryWidgetLabel: '岗位',
    newNodeLabel: '＋ 新建成员…',
    addNodeMenuLabel: '新建成员…',
    showReadOnlyInMore: true,
    showMaxParallelInMore: true,
    keepSelectedOnClick: true,
    primaryToolbarButton: {
      label: '＋ 成员',
      title: '打开成员库抽屉添加或管理成员',
      onClick: () => openMembersSheet(null, true)
    },
    getNodes() {
      const busy = data?.team?.busy;
      return canvasNodes().map(m => {
        const speaking = busyIs(busy, m);
        const working = (data?.tasks || []).some(t => t.status === 'running' && taskOwnedBy(t.id, m));
        const editable = !m.temporary;
        const allow = team().settings?.[m.memberId]?.allowSubagents === true;
        const modelText = m.kind === 'mcp' ? (m.temporary ? '临时 · 外部 MCP' : '外部 MCP') : m.model ? (modelName(m.model) + (m.modelConfigSummary ? ' · ' + m.modelConfigSummary : '')) : '未选模型';
        const nInst = nodeCount(m.memberId);
        return {
          id: m.id,
          baseId: m.memberId,
          name: m.name,
          color: colorOf(m.id),
          avatarUrl: avatarUrl(m.memberId),
          enabled: m.enabled !== false,
          canToggleEnabled: editable,
          enabledTip: m.enabled ? '已启用：点击停用（停用后不接群聊、不派工）' : '已停用：点击启用',
          onToggleEnabled: () => putMember(m.id, { enabled: !m.enabled }).catch(() => {}),
          allowSubagents: allow,
          showSubagentToggle: editable && m.kind === 'api',
          canToggleSubagents: editable && m.kind === 'api',
          subagentTip: allow ? '允许创建子代理：点击关闭' : '未开启子代理：点击允许',
          onToggleSubagents: () => putSub(m.id, !allow).catch(() => {}),
          tone: !m.enabled ? 'idle' : speaking ? 'done' : working ? 'running' : 'idle',
          statusText: m.enabled && (speaking || working) ? (speaking ? '发言中' : '执行任务') : '',
          statusTip: speaking ? '正在发言' : working ? '正在执行任务' : m.enabled ? '空闲' : '已停用',
          cardTip: `${m.name}\n${roleName(m.roleId)} · ${modelText}` + (nInst > 1 ? `\n画布上有 ${nInst} 个节点，各自独立连线` : ''),
          primaryValue: roleName(m.roleId),
          primaryEditable: editable,
          primaryTitle: editable ? '点击切换岗位' : roleName(m.roleId),
          onPrimaryClick: anchor => openRolePop(m.id, anchor),
          modelValue: modelText,
          modelEditable: editable && m.kind === 'api',
          modelTitle: editable && m.kind === 'api' ? '点击切换模型' : modelText,
          onModelClick: anchor => pickModelAt(anchor, { current: m.model?.id ? m.model : undefined, title: '换模型 · ' + m.name }).then(r => {
            if (r?.vendor && r?.id) return putMember(m.id, { model: JSON.parse(modelValue(findModel(r) || r)) });
          }).catch(err => notice(String(err?.message || err), true)),
          raw: { ...m, readOnly: isMemberReadOnly(m) }
        };
      });
    },
    getEdges: () => nodeEdges(),
    getPositions: () => team().nodes || {},
    getPorts: () => pstate(),
    getGroups: () => team().groups || [],
    getCollapsed: () => team().collapsed || [],
    getNodeSubagents: id => subsOf(id).map(s => ({
      id: s.id, name: s.name, status: s.status, task: s.task, active: data?.team?.busy?.subId === s.id,
      onOpen: () => openSub(s.id),
      onDelete: () => act('teamDeleteSubagent', { subId: s.id }).catch(() => {})
    })),
    getMemberCatalog: () => mcat(),
    getPersonaLibrary: () => data?.personaLibrary || [],
    pickModelAt,
    modelConfigAt,
    portAction: (action, input) => act(action, input),
    getPlaceableEntries() {
      return members().map(m => ({
        key: m.id,
        name: m.name,
        color: colorOf(m.id),
        roleText: roleName(m.roleId),
        modelText: shortModel(m),
        sub: `${roleName(m.roleId)} · ${shortModel(m)}${onCanvas(m.id) ? ' · 已在画布，再放一个' : ''}`,
        tag: onCanvas(m.id) ? '成员×' + nodeCount(m.id) : '成员',
        onPick: (at, wire) => addToCanvas(m.id, at, wire)
      }));
    },
    canAddNode: () => true,
    onAddNode: (_wireId, at, wire) => openMembersSheet(null, true, { at, wire }),
    onSavePositions: async nodes => {
      if (data?.team) {
        data.team.nodes = { ...(data.team.nodes || {}) };
        for (const [k, v] of Object.entries(nodes)) { if (v) data.team.nodes[k] = v; else delete data.team.nodes[k]; }
      }
      await api('teamLayout', { nodes });
    },
    onConnectManage: async (froms, tos) => {
      for (const f of froms) for (const t of tos) await connectEdge(f, t, 'manage');
    },
    onConnectPeers: async (from, tos) => {
      for (const t of tos) await connectEdge(from, t, 'peer');
    },
    onReconnectManage: async (from, oldTo, newTo) => {
      if (await connectEdge(from, newTo, 'manage')) await api('teamEdge', { from, to: oldTo, type: 'none' });
    },
    onDisconnectEdge: async edge => {
      await act('teamEdge', { from: edge.from, to: edge.to, type: 'none' });
    },
    onRenameNode: (id, name) => putMember(id, { name }).catch(() => {}),
    onToggleNodesEnabled: async ids => {
      const mids = [...new Set(ids.map(baseOf))];
      const list = mids.map(k => members().find(m => m.id === k)).filter(Boolean);
      const anyOn = list.some(m => m.enabled);
      for (const m of list) if (!!m.enabled === anyOn) await putMember(m.id, { enabled: !anyOn }).catch(() => {});
    },
    onSaveNodeCustom: async (id, patch) => {
      const next = { ...patch };
      if (typeof next.readOnly === 'boolean') {
        const cur = members().find(m => m.id === baseOf(id));
        next.tools = next.readOnly ? ['read', 'browser'] : (cur && !isMemberReadOnly(cur) ? (cur.tools ?? null) : null);
        delete next.readOnly;
      }
      await putMember(id, next);
    },
    onDuplicateNodes: ids => duplicateNodes(ids),
    onDeleteNodes: ids => removeFromCanvas(ids),
    onSetCollapsed: async (ids, collapsed) => { await act('teamCollapse', { ids, collapsed }); },
    onSaveGroups: async groups => { await act('teamGroups', { groups }); },
    onNodeDoubleClick: id => {
      const m = members().find(x => x.id === baseOf(id));
      if (m) openMembersSheet(m);
    },
    onNodeContextMenu: (id, sel, ev) => {
      if (sel.length > 1) {
        stage.showMenu(ev.clientX, ev.clientY, [
          { head: `已选 ${sel.length} 位成员` },
          { label: '断开它们之间的连线', run: async () => { for (const e of nodeEdges().filter(x => sel.includes(x.from) && sel.includes(x.to))) await api('teamEdge', { from: e.from, to: e.to, type: 'none' }); } },
          { label: '为它们建分组', key: 'Ctrl+G', run: () => stage.createGroup() },
          { label: '折叠 / 展开', key: 'Alt+C', run: () => stage.toggleCollapse(sel) },
          { label: '跳过 / 恢复', key: 'Ctrl+B', run: () => stage.toggleBypass(sel) },
          { label: '复制节点', key: 'Ctrl+D', run: () => duplicateNodes(sel) },
          { label: '移出画布', key: 'Del', danger: true, run: () => removeFromCanvas(sel) }
        ]);
        return;
      }
      const m = canvasNodes().find(x => x.id === id);
      if (!m) return;
      const mine = nodeEdges().filter(e => e.from === m.id || e.to === m.id);
      const hasAv = !!avatarUrl(m.memberId);
      stage.showMenu(ev.clientX, ev.clientY, [
        { head: m.name },
        ...(m.kind === 'api' ? [{ label: '私聊', run: () => openChat('dm:' + m.id) }] : []),
        { label: '编辑成员详情', key: '双击', disabled: !!m.temporary, run: () => openMembersSheet(m) },
        { label: '再放一个这个成员', key: `${nodeCount(m.memberId)}/${capText(parallelCap(m.memberId))}`, disabled: nodeCount(m.memberId) >= parallelCap(m.memberId), run: () => { const p = team().nodes?.[m.id]; addToCanvas(m.memberId, p ? { x: p.x + 36, y: p.y + 36 } : null); } },
        { label: '复制节点', key: 'Ctrl+D', run: () => duplicateNodes([m.id]) },
        ...(m.temporary ? [] : [{ label: hasAv ? '更换头像…' : '上传头像…', run: () => pickAvatar(m.memberId) }, ...(hasAv ? [{ label: '去掉头像', run: () => saveAvatar(m.memberId, null) }] : [])]),
        '-',
        { label: '断开所有连线', disabled: !mine.length, run: async () => { for (const e of mine) await api('teamEdge', { from: e.from, to: e.to, type: 'none' }); } },
        { label: (team().collapsed || []).includes(m.id) ? '展开' : '折叠', key: 'Alt+C', run: () => stage.toggleCollapse([m.id]) },
        { label: m.enabled ? '跳过（停用）' : '恢复（启用）', key: 'Ctrl+B', disabled: !!m.temporary, run: () => putMember(m.id, { enabled: !m.enabled }).catch(() => {}) },
        { label: nodeKeysOf(m.memberId).length > 1 ? '删除这个节点' : '移出画布', key: 'Del', danger: true, run: () => removeFromCanvas([m.id]) }
      ]);
    },
    onEdgeContextMenu: (edge, ev, clearSel) => {
      const items = [{ head: edge.type === 'manage' ? `${memberName(edge.from)} → ${memberName(edge.to)}（管理）` : `${memberName(edge.from)} ⇄ ${memberName(edge.to)}（协作）` }];
      if (edge.type === 'manage') {
        items.push({ label: '反转上下级', run: async () => { await act('teamEdge', { from: edge.from, to: edge.to, type: 'none' }); if (!(await connectEdge(edge.to, edge.from, 'manage'))) await api('teamEdges', { from: edge.from, to: [edge.to], type: 'manage' }); clearSel?.(); } });
      }
      items.push({ label: '删除连线', key: 'Del', danger: true, run: async () => { await act('teamEdge', { from: edge.from, to: edge.to, type: 'none' }); clearSel?.(); } });
      stage.showMenu(ev.clientX, ev.clientY, items);
    },
    onViewChange: v => {
      if (data?.workspaceId && v) views[data.workspaceId] = { x: Math.round(v.x), y: Math.round(v.y), k: +v.k.toFixed(3) };
      clearTimeout(window.__tcViewSaveT);
      window.__tcViewSaveT = setTimeout(remember, 300);
    },
    toast: (msg, isErr) => notice(msg, !!isErr)
  }) : null;

  function stageSig() {
    const busy = data?.team?.busy;
    const p = pstate();
    return JSON.stringify([
      data?.workspaceId,
      canvasNodes().map(m => [m.id, m.name, m.enabled, m.roleId, m.model, m.modelConfigSummary, avatarUrl(m.memberId).length]),
      team().nodes, team().edges, team().settings, team().groups, team().collapsed,
      subs().map(s => [s.id, s.parentId, s.name, s.status, s.task]),
      busy ? [busy.memberId, busy.nodeId, busy.subId] : null,
      (data?.tasks || []).filter(t => t.status === 'running').map(t => [t.id, chatTaskOwner(t.id)]),
      (data?.roles || []).map(r => [r.id, r.name]),
      p.providers, p.feeds, Object.fromEntries(Object.entries(p.board || {}).map(([k, v]) => [k, v.length]))
    ]);
  }
  function drawCanvas(force = false) {
    if (!stage || !data || page !== 'workbench' || layoutMode === 'chat') return;
    const sig = stageSig();
    if (!force && sig === lastStageSig) return;
    lastStageSig = sig;
    stage.draw(force);
    eventsTick();
  }

  // ---------- 协作事件日志（供「活动 › 协作」读取） ----------
  const collabSubs = new Set();
  const collabNotify = () => { for (const f of collabSubs) { try { f(); } catch {} } };
  function evText(e) { const who = x => x === 'user' ? '你' : pstate().providers?.[x]?.name || memberName(x); return `${who(e.from)} → ${who(e.to)}`; }
  function shortTime(iso) { const d = new Date(iso); if (isNaN(d)) return ''; const p = n => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}`; }
  function eventsTick() {
    const list = pstate().events || [], ws = data?.workspaceId || '';
    if (!evSeen || evSeen.ws !== ws) { evSeen = { ws, ids: new Set(list.map(e => e.id)) }; return; }
    const fresh = list.filter(e => !evSeen.ids.has(e.id));
    for (const e of list) evSeen.ids.add(e.id);
    if (fresh.length) setTimeout(collabNotify, 0);
  }
  window.__ocCanvas = {
    closeMenus: () => stage?.closeOverlays?.(),
    selectMember: id => { if (!onCanvas(id)) return false; stage?.setSelection([id]); stage?.centerSelection(); return true; },
    collab: {
      events: () => (pstate().events || []).slice(-200),
      label: k => EV_LABELS[k] || k,
      color: k => EV_COLORS[k] || '#888',
      who: e => evText(e),
      time: iso => shortTime(iso),
      play: e => { const id = e.to && !pstate().providers?.[e.to] && e.to !== 'user' ? e.to : e.from; if (id && onCanvas(id)) window.__ocCanvas.selectMember(id); },
      toggleReplay: () => { evReplay = null; collabNotify(); },
      replaying: () => null,
      seek: () => {},
      subscribe: f => { collabSubs.add(f); return () => collabSubs.delete(f); }
    }
  };

  // ---------- 主 Chat 同款子代理配置模型与下拉菜单（成员详情 & 协作会话栏共用） ----------
  const SUB_DEPTH_CHOICES = [1, 2, 3, 4, 5], SUB_MAX_CHOICES = [1, 2, 3, 4, 5, 6, 8, 10, 16];
  const SUB_MODE_SET = new Set(['follow', 'custom_only', 'custom_and_follow', 'auto']);
  const SUB_MODE_LABELS = { follow: '跟随', custom_only: '仅自定义', custom_and_follow: '自定义和跟随', auto: '自选' };
  let subProfilesCache = [];
  function normalizeSubOptsFront(raw, fallbackEnabled = true) {
    const obj = raw && typeof raw === 'object' ? raw : {};
    const modeKey = SUB_MODE_SET.has(obj.modelMode) ? obj.modelMode : (!obj.modelMode && !obj.model?.id && obj.allowModelChoice === true ? 'auto' : '');
    const fixed = !modeKey && obj.model?.id;
    const modelConfig = fixed && obj.modelConfig && typeof obj.modelConfig === 'object' && !Array.isArray(obj.modelConfig) ? { ...obj.modelConfig } : {};
    const modelConfigSummary = fixed && typeof obj.modelConfigSummary === 'string' ? obj.modelConfigSummary.trim() : '';
    return {
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : fallbackEnabled,
      maxDepth: Number.isSafeInteger(obj.maxDepth) && obj.maxDepth >= 1 ? Math.min(16, obj.maxDepth) : 1,
      maxActive: Number.isSafeInteger(obj.maxActive) && obj.maxActive >= 0 ? Math.min(64, obj.maxActive) : 0,
      modelMode: modeKey || (fixed ? 'fixed' : 'follow'),
      model: fixed ? { vendor: String(obj.model.vendor || 'allde'), id: String(obj.model.id), name: String(obj.model.name || obj.model.id) } : null,
      modelConfig,
      modelConfigSummary,
      toolRoutes: obj.toolRoutes && typeof obj.toolRoutes === 'object' && !Array.isArray(obj.toolRoutes) ? { ...obj.toolRoutes } : {},
      profileEnabled: obj.profileEnabled && typeof obj.profileEnabled === 'object' && !Array.isArray(obj.profileEnabled) ? { ...obj.profileEnabled } : {},
      allowedModels: Array.isArray(obj.allowedModels) ? obj.allowedModels : []
    };
  }
  const subProfileOn = (p, overrides) => overrides && Object.prototype.hasOwnProperty.call(overrides, p.id) ? !!overrides[p.id] : p.enabled !== false;
  const subDepthLabel = n => n === 1 ? '1（仅允许主 Agent 创建子代理）' : String(n);
  function subSelectionLabel(o) {
    if (o.modelMode === 'fixed' && o.model) { const hit = findModel(o.model); return hit ? (hit.name || hit.id) : (o.model.name || o.model.id) + '（当前不可用）'; }
    return SUB_MODE_LABELS[o.modelMode] || '跟随';
  }
  function subTooltipText(o, who = 'Agent') {
    return o.enabled ? [
      `子代理：允许${who}使用子代理`,
      `最大递归深度：${subDepthLabel(o.maxDepth)}`,
      `同时运行上限：${o.maxActive ? o.maxActive + ' 个' : '不限'}`,
      `子代理模型：${subSelectionLabel(o)}${o.model && o.modelConfigSummary ? ' · ' + o.modelConfigSummary : ''}`
    ].join('\n') : `子代理：已关闭（不向${who}提供子代理工具）`;
  }
  function subHintSummary(o) {
    if (!o.enabled) return '';
    const parts = [];
    if (o.modelMode !== 'follow') parts.push(subSelectionLabel(o));
    if (o.maxDepth > 1) parts.push('深度 ' + o.maxDepth);
    if (o.maxActive > 0) parts.push('上限 ' + o.maxActive);
    return parts.join(' · ');
  }
  function askNumberModal({ title, desc, value, min = 0, max = 64, emptyValue = 0 }) {
    return new Promise(resolve => {
      const host = $('tc-tools-modal'); if (!host) { resolve(undefined); return; }
      host.hidden = false; host.replaceChildren();
      const card = el('div', null, 'tc-modal-card tc-num-modal');
      const head = el('div', null, 'tc-modal-head'); head.append(el('strong', title));
      const dEl = el('div', desc, 'tc-num-modal-desc');
      const inp = el('input'); inp.type = 'number'; inp.min = String(min); inp.max = String(max); inp.value = value === 0 || value == null ? '' : String(value); inp.placeholder = emptyValue === 0 ? '留空或 0 表示不限' : String(emptyValue);
      const err = el('div', '', 'tc-morepanel-err');
      const acts = el('div', null, 'tc-num-modal-acts'), cancel = el('button', '取消', 'tc-ghost'), ok = el('button', '确定', 'tc-primary'); cancel.type = 'button'; ok.type = 'button';
      acts.append(cancel, ok); card.append(head, dEl, inp, err, acts); host.append(card);
      const finish = v => { host.hidden = true; host.replaceChildren(); host.onclick = null; resolve(v); };
      const submit = () => { const raw = inp.value.trim(); if (!raw) { finish(emptyValue); return; } const n = Number(raw); if (!Number.isSafeInteger(n) || n < min || n > max) { err.textContent = `请输入 ${min}–${max} 之间的整数`; return; } finish(n); };
      cancel.onclick = () => finish(undefined); ok.onclick = submit;
      host.onclick = e => { if (e.target === host) finish(undefined); };
      inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); submit(); } else if (e.key === 'Escape') { e.preventDefault(); finish(undefined); } };
      setTimeout(() => { inp.focus(); inp.select(); }, 0);
    });
  }
  async function openSubagentMenu(anchor, { scopeLabel, getOptions, setOptions }) {
    let profiles = subProfilesCache;
    try { const r = await api('teamMoreCmd', { cmd: 'listSubagentProfiles' }); if (Array.isArray(r?.profiles)) { profiles = r.profiles; subProfilesCache = profiles; } } catch {}
    if (!anchor?.isConnected) return;
    const initOpts = getOptions();
    let hasFixedCfg = false;
    if (initOpts.modelMode === 'fixed' && initOpts.model?.vendor && initOpts.model?.id) {
      try { const info = await modelConfigAt(null, initOpts.model, initOpts.modelConfig, 'inspect'); hasFixedCfg = !!info?.visible; if (hasFixedCfg && !initOpts.modelConfigSummary && info.summary) setOptions({ modelConfigSummary: String(info.summary) }); } catch {}
    }
    if (!anchor.isConnected) return;
    const buildItems = () => {
      const o = getOptions();
      const depthItems = SUB_DEPTH_CHOICES.map(n => ({ label: subDepthLabel(n), title: '限制 Agent 创建子代理的递归层级。', checked: o.maxDepth === n, run: () => setOptions({ maxDepth: n }) }));
      if (!SUB_DEPTH_CHOICES.includes(o.maxDepth)) depthItems.push({ label: String(o.maxDepth), checked: true, run: () => {} });
      depthItems.push('-', { label: '自定义…', run: async () => { const n = await askNumberModal({ title: '最大递归深度', desc: '限制 Agent 创建子代理的递归层级（1 = 仅主 Agent 创建；留空恢复 1）。', value: getOptions().maxDepth, min: 1, max: 16, emptyValue: 1 }); if (n !== undefined) setOptions({ maxDepth: n || 1 }); } });
      const maxItems = [{ label: '不限', title: '同一主 Agent 下同时存活的子代理总数不设上限。', checked: !o.maxActive, run: () => setOptions({ maxActive: 0 }) }, ...SUB_MAX_CHOICES.map(n => ({ label: `${n} 个`, title: '同一主 Agent 下所有递归层级同时存活的子代理总数。', checked: o.maxActive === n, run: () => setOptions({ maxActive: n }) }))];
      if (o.maxActive && !SUB_MAX_CHOICES.includes(o.maxActive)) maxItems.push({ label: `${o.maxActive} 个`, checked: true, run: () => {} });
      maxItems.push('-', { label: '自定义…', run: async () => { const n = await askNumberModal({ title: '同时运行上限', desc: '同一主 Agent 下同时存活的子代理总数；留空或填 0 表示不限。', value: getOptions().maxActive, min: 0, max: 64, emptyValue: 0 }); if (n !== undefined) setOptions({ maxActive: n }); } });
      const modelLabel = subSelectionLabel(o);
      const modelRow = {
        label: '子代理模型', hint: modelLabel, title: `${modelLabel}\n跟随 / 仅自定义 / 自定义和跟随 / 自选（含全部可用模型），或直接指定某一个模型`,
        run: async () => {
          const cur = getOptions();
          const hasAgents = profiles.some(p => p.kind === 'agent' && subProfileOn(p, cur.profileEnabled));
          try {
            const picked = await pickModelAt(anchor, {
              current: cur.model || undefined, title: '子代理模型',
              extras: [
                { key: 'follow', label: '跟随', badge: '当前模型', description: '仅使用通用子代理，模型跟随当前发起任务的模型' },
                { key: 'custom_only', label: '仅自定义', badge: hasAgents ? '仅限已配置' : '暂无配置', description: '仅允许调用「子代理」窗口中已启用的自定义子代理，按各自配置的模型运行' },
                { key: 'custom_and_follow', label: '自定义和跟随', badge: hasAgents ? '自定义 + 跟随' : '跟随当前', description: '既可调用自定义子代理（用其配置的模型），也可创建跟随当前模型的通用子代理' },
                { key: 'auto', label: '自选', badge: '全部模型可选', description: '包含自定义子代理与跟随子代理，并允许主模型从所有可用模型中自选子代理模型' }
              ],
              extraSelected: cur.model ? undefined : cur.modelMode
            });
            if (!picked || !anchor.isConnected) return;
            if (SUB_MODE_SET.has(picked.extra)) { setOptions({ modelMode: picked.extra, model: null, modelConfig: {}, modelConfigSummary: '' }); }
            else if (picked.vendor && picked.id) {
              const ref = { vendor: picked.vendor, id: picked.id, name: findModel(picked)?.name || picked.name || picked.id };
              const prev = cur.model, same = prev && prev.vendor === ref.vendor && prev.id === ref.id;
              let nextCfg = same ? cur.modelConfig : {}, nextSum = same ? cur.modelConfigSummary : '';
              try { const info = await modelConfigAt(null, ref, nextCfg, 'inspect'); if (info?.visible) { nextCfg = info.config || {}; nextSum = String(info.summary || info.label || ''); } } catch {}
              setOptions({ modelMode: 'fixed', model: ref, modelConfig: nextCfg, modelConfigSummary: nextSum });
            }
          } catch (err) { notice(String(err?.message || err), true); }
        }
      };
      const modelCfgRow = o.modelMode === 'fixed' && o.model && hasFixedCfg ? {
        label: '子代理模型配置', hint: o.modelConfigSummary || '默认', title: '与对话输入栏相同：设置该子代理模型的思考强度与额外配置',
        run: async () => {
          const cur = getOptions(); if (!cur.model) return;
          try { const info = await modelConfigAt(anchor, cur.model, cur.modelConfig, 'pick'); if (info && typeof info === 'object') setOptions({ modelConfig: info.config || {}, modelConfigSummary: info.visible ? String(info.summary || info.label || '') : '' }); } catch (err) { notice(String(err?.message || err), true); }
        }
      } : null;
      const toolGroups = new Map();
      for (const p of profiles) { if (p.kind !== 'tool' || !p.toolKey || !subProfileOn(p, o.profileEnabled)) continue; if (!toolGroups.has(p.toolKey)) toolGroups.set(p.toolKey, []); toolGroups.get(p.toolKey).push(p); }
      const toolRows = [];
      for (const [tKey, list] of toolGroups) {
        const route = o.toolRoutes[tKey];
        const sel = list.find(p => route === `profile:${p.id}` || (route?.vendor && p.model?.vendor === route.vendor && p.model?.id === route.id)) || list[0];
        const selKey = route === 'none' ? 'none' : `profile:${sel.id}`;
        const tName = sel.displayName || sel.name;
        const label = sel.toolKind === 'custom' ? tName : (sel.toolLabel || tName);
        const hint = route === 'none' ? '无' : (sel.toolKind === 'custom' ? '已选用' : tName);
        toolRows.push({
          label, hint, title: route === 'none' ? `${label}：使用当前模型自身的能力` : [`工具：${tName}`, `模型：${sel.modelName || '跟随对话'}`, sel.description].filter(Boolean).join('\n'),
          sub: [...list.map(p => ({ label: p.displayName || p.name, hint: p.modelName || '跟随对话', checked: selKey === `profile:${p.id}`, run: () => setOptions({ toolRoutes: { ...getOptions().toolRoutes, [tKey]: `profile:${p.id}` } }) })), '-', { label: '无（使用当前模型自身能力）', checked: selKey === 'none', run: () => setOptions({ toolRoutes: { ...getOptions().toolRoutes, [tKey]: 'none' } }) }]
        });
      }
      const profileSub = profiles.length ? profiles.map(p => {
        const globalOn = p.enabled !== false;
        const kText = p.kind === 'tool' ? (p.toolLabel || '工具') : '子代理';
        return {
          label: `${p.displayName || p.name}（${kText}）`, switch: true, checked: subProfileOn(p, o.profileEnabled),
          title: [scopeLabel, `全局：${globalOn ? '开启' : '关闭'}`, p.description, `模型：${p.modelName || '跟随对话'}`].filter(Boolean).join('\n'),
          onToggle: (next, { parentHint }) => {
            const map = { ...getOptions().profileEnabled }; if (next === globalOn) delete map[p.id]; else map[p.id] = next;
            setOptions({ profileEnabled: map });
            if (parentHint) { const latest = getOptions(); parentHint.textContent = `${profiles.filter(x => subProfileOn(x, latest.profileEnabled)).length}/${profiles.length}`; }
          }
        };
      }) : [];
      return [
        { label: scopeLabel, disabled: true },
        { label: '允许使用子代理', switch: true, checked: o.enabled, title: '关闭后不再向 Agent 提供创建子代理的工具（已配置的模型工具不受影响）', onToggle: next => setOptions({ enabled: next }) },
        { label: '最大递归深度', hint: String(o.maxDepth), sub: depthItems },
        { label: '同时运行上限', hint: o.maxActive ? `${o.maxActive} 个` : '不限', sub: maxItems },
        modelRow,
        ...(modelCfgRow ? [modelCfgRow] : []),
        '-',
        ...(toolRows.length ? [{ label: '模型工具', disabled: true }, ...toolRows, '-'] : []),
        ...(profileSub.length ? [{ label: '配置', hint: `${profiles.filter(x => subProfileOn(x, o.profileEnabled)).length}/${profiles.length}`, sub: profileSub }] : []),
        { label: '管理子代理…', run: () => act('teamMoreCmd', { cmd: 'manageSubagents' }).catch(() => {}) }
      ];
    };
    tcMenu(anchor, buildItems(), { above: anchor.id === 'tc-chip-sub' });
  }

  // ---------- 成员编辑（成员库抽屉右侧详情区） ----------
  let editorModelCfg = {}, editorModelCfgSummary = '', editorCfgSeq = 0;
  let editorSubOpts = normalizeSubOptsFront({}, true);
  function fillRoles(value) {
    const select = $('tc-role');
    select.replaceChildren();
    for (const r of data.roles || []) if (r.id !== 'observer') select.append(option(r.id, r.name));
    select.append(option('__new', '＋ 新建岗位…'));
    select.value = value && [...select.options].some(o => o.value === value) ? value : (select.options[0]?.value || '__new');
    $('tc-new-role').hidden = select.value !== '__new';
  }
  function syncEditorModelCfg(ref) {
    const btn = $('tc-model-cfg'), lbl = $('tc-model-cfg-label'), seq = ++editorCfgSeq;
    if (!btn || !lbl) return;
    const duty = String(ref?.id || '').startsWith('oc-duty:');
    if (!ref || !ref.vendor || !ref.id || String(ref.vendor) === 'allde-follow-chat' || duty) { btn.hidden = true; return; }
    lbl.textContent = editorModelCfgSummary || (editorModelCfg.reasoningEffort ? (EFFORT_LABEL[editorModelCfg.reasoningEffort] || editorModelCfg.reasoningEffort) : '默认');
    modelConfigAt(null, ref, editorModelCfg, 'inspect').then(info => {
      if (seq !== editorCfgSeq || !btn.isConnected) return;
      if (!info?.visible) { btn.hidden = true; return; }
      btn.hidden = false;
      if (info.config && typeof info.config === 'object') editorModelCfg = { ...info.config };
      const hasVal = Object.values(editorModelCfg).some(v => v !== '' && v != null);
      if (hasVal && info.summary) editorModelCfgSummary = String(info.summary);
      lbl.textContent = String(info.summary || info.label || '默认');
      btn.title = info.ariaLabel ? `${info.ariaLabel}（与 Chat 相同：点击设置思考强度与额外配置）` : '与 Chat 输入框一致：设置思考强度与额外配置';
    }).catch(() => { btn.hidden = true; });
  }
  function fillModels(value, resetCfg = false) {
    const prev = $('tc-model').value;
    $('tc-model').value = value || '';
    if (resetCfg && (prev || '') !== (value || '')) { editorModelCfg = {}; editorModelCfgSummary = ''; }
    const list = catalogModels();
    let ref = null; try { ref = value ? JSON.parse(value) : null; } catch {}
    const hit = ref?.vendor === FOLLOW_CHAT.vendor ? FOLLOW_CHAT : findModel(ref);
    $('tc-model-label').textContent = hit ? hit.name || hit.id : ref ? '当前不可用：' + ref.id : list.length ? '选择模型' : '没有可用模型，请先配置供应商';
    $('tc-model-group').textContent = hit && hit !== FOLLOW_CHAT ? modelGroup(hit) : '';
    $('tc-model-btn').classList.toggle('placeholder', !hit && !ref);
    $('tc-model-btn').classList.toggle('is-missing', !!(ref && !hit));
    const ho = $('tc-editor-handoff');
    if (ho) { const dutyActive = String(ref?.id || '').startsWith('oc-duty:') && list.some(x => x.id === ref.id); ho.hidden = !dutyActive; ho.onclick = dutyActive ? () => dutyHandoff(ref) : null; }
    syncEditorModelCfg(ref);
  }
  function openModelPop() {
    let cur = null; try { cur = $('tc-model').value ? JSON.parse($('tc-model').value) : null; } catch {}
    $('tc-model-btn').setAttribute('aria-expanded', 'true');
    pickModelAt($('tc-model-btn'), { current: cur || undefined, title: '成员模型' }).then(m => { if (m && m.vendor && m.id) pickModel(modelValue(findModel(m) || m)); }).catch(err => notice(String(err?.message || err), true)).finally(() => $('tc-model-btn').setAttribute('aria-expanded', 'false'));
  }
  function pickModel(v) { fillModels(v, true); $('tc-model-btn').focus(); }
  $('tc-model-btn').onclick = openModelPop;
  $('tc-model-cfg')?.addEventListener('click', async e => {
    e.preventDefault();
    let ref = null; try { ref = $('tc-model').value ? JSON.parse($('tc-model').value) : null; } catch {}
    if (!ref || !ref.vendor || !ref.id || String(ref.vendor) === 'allde-follow-chat' || String(ref.id || '').startsWith('oc-duty:')) return;
    try {
      const info = await modelConfigAt($('tc-model-cfg'), ref, editorModelCfg, 'pick');
      if (!info) return;
      editorModelCfg = info.config && typeof info.config === 'object' ? { ...info.config } : {};
      const hasVal = Object.values(editorModelCfg).some(v => v !== '' && v != null);
      editorModelCfgSummary = hasVal ? String(info.summary || info.label || '') : '';
      if ($('tc-model-cfg-label')) $('tc-model-cfg-label').textContent = String(info.summary || info.label || '默认');
    } catch (err) { notice(String(err?.message || err), true); }
  });
  function paintEditorSubBtn() {
    const btn = $('tc-sub-btn'), lbl = $('tc-sub-label'), hintEl = $('tc-sub-hint'); if (!btn || !lbl) return;
    lbl.textContent = editorSubOpts.enabled ? '子代理' : '子代理 关';
    btn.classList.toggle('is-off', !editorSubOpts.enabled);
    btn.title = subTooltipText(editorSubOpts, '该成员');
    btn.setAttribute('aria-label', lbl.textContent);
    if (hintEl) { const h = subHintSummary(editorSubOpts); hintEl.hidden = !h; hintEl.textContent = h; }
  }
  $('tc-sub-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    const btn = $('tc-sub-btn'); if (!btn) return;
    if (tcMenuRoot && btn.classList.contains('open')) { tcMenuClose(); return; }
    openSubagentMenu(btn, {
      scopeLabel: '当前成员子代理设置',
      getOptions: () => editorSubOpts,
      setOptions: patch => { editorSubOpts = normalizeSubOptsFront({ ...editorSubOpts, ...patch }, editorSubOpts.enabled); paintEditorSubBtn(); }
    });
  });
  function paintEditorPersona(val) {
    const inp = $('tc-persona'), btn = $('tc-persona-btn'), lbl = $('tc-persona-label'); if (!inp || !btn || !lbl) return;
    const lib = data?.personaLibrary || [];
    const clean = val === '__none__' ? '__none__' : lib.some(p => p.id === val) ? val : '';
    inp.value = clean;
    const name = clean === '__none__' ? '无' : clean ? (lib.find(p => p.id === clean)?.name || '已指定') : '跟随默认';
    lbl.textContent = '人设：' + name;
    btn.classList.toggle('is-custom', !!clean);
    btn.title = clean === '__none__' ? '成员独立人设：无（不叠加额外人设）' : clean ? `成员独立人设：${name}` : '成员人设：跟随协作默认人设';
  }
  $('tc-persona-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    const btn = $('tc-persona-btn'); if (!btn) return;
    if (tcMenuRoot && btn.classList.contains('open')) { tcMenuClose(); return; }
    const cur = $('tc-persona')?.value || '', lib = data?.personaLibrary || [];
    tcMenu(btn, [
      { label: '成员独立人设', disabled: true },
      '-',
      { label: '跟随协作默认', checked: !cur, run: () => paintEditorPersona('') },
      { label: '无（不加人设）', checked: cur === '__none__', run: () => paintEditorPersona('__none__') },
      ...lib.map(p => ({ label: p.name, checked: cur === p.id, run: () => paintEditorPersona(p.id) })),
      '-',
      { label: '管理人设…', run: () => act('teamChatPersona', { channel, manage: true, id: cur === '__none__' ? '' : cur }).catch(() => {}) }
    ], { above: false });
  });
  function syncKind() { $('tc-model-row').hidden = $('tc-kind').value !== 'api'; }
  function drawSubList() {
    const box = $('tc-sub-list'); if (!box) return; box.replaceChildren();
    if (!editing) { box.hidden = true; return; }
    const list = subsOf(editing.id);
    if (!list.length) { box.hidden = true; return; }
    box.hidden = false;
    for (const s of list) {
      const row = el('div', null, 'tc-sub-row');
      row.append(el('span', s.name, 'tc-sub-name'), el('span', subLabels[s.status] || s.status, 'tc-pill'));
      const op = el('button', '查看对话', 'tc-ghost'); op.type = 'button'; op.onclick = () => { closeMembersSheet(); openSub(s.id); }; row.append(op);
      const del = el('button', '删除', 'tc-danger-link'); del.type = 'button'; del.onclick = () => act('teamDeleteSubagent', { subId: s.id }, del).catch(() => {}); row.append(del);
      box.append(row);
    }
    if (list.length > 1) {
      const all = el('button', '清空全部子代理', 'tc-danger-link'); all.type = 'button';
      all.onclick = () => act('teamDeleteSubagent', { parentId: editing.id }, all).catch(() => {});
      box.append(all);
    }
  }
  function syncEditorHeader() {
    const member = editing, open = !$('tc-form').hidden;
    $('tc-editor')?.setAttribute('data-mobile-open', String(open));
    $('tc-editor-title').textContent = member ? '编辑成员' : '新建成员';
    const saveBtn = $('tc-save'); if (saveBtn) saveBtn.textContent = member ? '保存更改' : '创建成员';
    const bdg = $('tc-editor-badge');
    if (bdg) {
      if (member) { const on = onCanvas(member.id), nn = nodeKeysOf(member.id).length; bdg.hidden = false; bdg.textContent = on ? (nn > 1 ? `已在画布 ×${nn}` : '已在画布') : '未上画布'; bdg.className = 'tc-pill ' + (on ? 's-canvas' : 'tc-pill-off'); }
      else { bdg.hidden = false; bdg.textContent = '新建'; bdg.className = 'tc-pill s-new'; }
    }
    const bypassBanner = $('tc-bypass-banner');
    if (bypassBanner) bypassBanner.hidden = !(member && member.enabled === false);
    const cvBtn = $('tc-editor-canvas');
    if (cvBtn) { cvBtn.hidden = !member; if (member) cvBtn.textContent = onCanvas(member.id) ? '移出画布' : '加到画布'; }
    $('tc-delete').hidden = !member;
    $('tc-dm').hidden = !member || member.kind !== 'api';
  }
  function openEditor(member, opts = {}) {
    editorClosedByUser = false; editing = member || null; deleteArmed = false;
    $('tc-delete').textContent = '删除成员'; $('tc-delete').classList.remove('armed');
    $('tc-form').hidden = false; $('tc-editor-empty').hidden = true;
    $('tc-name').value = member?.name || '';
    fillRoles(member?.roleId);
    $('tc-kind').value = member?.kind === 'mcp' ? 'mcp' : 'api';
    editorModelCfg = { ...(member?.modelConfig || (member?.reasoningEffort ? { reasoningEffort: member.reasoningEffort } : {})) };
    editorModelCfgSummary = typeof member?.modelConfigSummary === 'string' ? member.modelConfigSummary : '';
    fillModels(modelValue(member?.model), false);
    $('tc-role-name').value = ''; $('tc-role-duty').value = '';
    const hasSaved = !!(member && team().settings && Object.prototype.hasOwnProperty.call(team().settings, member.id));
    const st = member ? team().settings?.[member.id] || {} : {};
    const rawSub = st.subagentOptions || (hasSaved ? { maxActive: Number.isSafeInteger(st.maxSubagents) && st.maxSubagents >= 0 ? st.maxSubagents : 0 } : (team().draft?.subagents || {}));
    const initSubEnabled = member ? (hasSaved ? st.allowSubagents === true : rawSub.enabled !== false) : (rawSub.enabled !== false);
    editorSubOpts = normalizeSubOptsFront({ ...rawSub, enabled: initSubEnabled }, initSubEnabled);
    paintEditorSubBtn();
    paintEditorPersona(member?.personaId || '');
    $('tc-prompt').value = [member?.goal, member?.backstory].map(s => String(s || '').trim()).filter(Boolean).join('\n\n');
    $('tc-readonly').checked = isMemberReadOnly(member);
    syncKind(); drawSubList(); pendingAvatar = undefined; syncEditorAvatar(); syncEditorHeader();
    const bodyEl = $('tc-form')?.querySelector('.tc-form-body'); if (bodyEl) bodyEl.scrollTop = 0;
    if (opts.focus !== false) setTimeout(() => $('tc-name').focus(), 0);
  }
  function closeEditor(byUser = true) {
    if (byUser) editorClosedByUser = true;
    editing = null; deleteArmed = false;
    $('tc-delete').classList.remove('armed');
    $('tc-form').hidden = true; $('tc-editor-empty').hidden = false;
    $('tc-editor')?.setAttribute('data-mobile-open', 'false');
    if (membersOpen) drawMembers();
  }
  $('tc-add').onclick = () => { openEditor(null); drawMembers(); };
  $('tc-empty-add')?.addEventListener('click', () => { openEditor(null); drawMembers(); });
  $('tc-mobile-back')?.addEventListener('click', () => closeEditor(true));
  $('tc-cancel-foot')?.addEventListener('click', () => closeEditor(true));
  $('tc-cancel').onclick = () => closeEditor(true);
  $('tc-dm').onclick = () => { if (!editing) return; const id = editing.id; closeMembersSheet(); openChat(dmFor(id)); };
  $('tc-editor-canvas')?.addEventListener('click', async () => { if (!editing) return; if (onCanvas(editing.id)) await removeFromCanvas(nodeKeysOf(editing.id)); else await addToCanvas(editing.id); syncEditorHeader(); });
  $('tc-bypass-resume')?.addEventListener('click', async () => { if (!editing) return; await putMember(editing.id, { enabled: true }).catch(() => {}); syncEditorHeader(); drawMembers(); });
  $('tc-form').addEventListener('keydown', ev => { if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); $('tc-form').requestSubmit?.() || $('tc-save').click(); } });
  $('tc-role').onchange = () => { $('tc-new-role').hidden = $('tc-role').value !== '__new'; if (!$('tc-new-role').hidden) $('tc-role-name').focus(); };
  $('tc-kind').onchange = syncKind;
  $('tc-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('tc-save'); button.disabled = true;
    try {
      let roleId = $('tc-role').value;
      if (roleId === '__new') {
        const name = $('tc-role-name').value.trim(); if (!name) throw Error('请填写新岗位名称。');
        const base = (data.roles || []).find(r => r.id === 'developer') || (data.roles || []).find(r => !r.readOnly && r.id !== 'observer');
        const role = await api('saveRole', { name, instructions: $('tc-role-duty').value.trim(), allowedTools: base?.allowedTools || ['read_files', 'find_files', 'search_files'], readOnly: false });
        roleId = role.id;
      }
      const kind = $('tc-kind').value;
      const model = kind === 'api' && $('tc-model').value ? JSON.parse($('tc-model').value) : null;
      if (kind === 'api' && !model) throw Error('请选择模型。');
      const ro = $('tc-readonly').checked;
      const tools = ro ? ['read', 'browser'] : (editing && !isMemberReadOnly(editing) ? (editing.tools ?? null) : null);
      const allowedPaths = ro ? ['.'] : (editing?.allowedPaths?.length ? editing.allowedPaths : ['.']);
      const allowShell = ro ? false : (editing ? editing.allowShell === true : false);
      const mc = editorModelCfg && typeof editorModelCfg === 'object' ? Object.fromEntries(Object.entries(editorModelCfg).filter(([k, v]) => k && v !== '' && v != null)) : {};
      const hasMc = kind === 'api' && Object.keys(mc).length > 0;
      const promptVal = $('tc-prompt').value.trim();
      const savedMember = await api('saveEmployee', {
        id: editing?.id, expected_version: editing?.version, name: $('tc-name').value.trim(), kind, roleId, model,
        allowedPaths, allowShell, canManage: false, enabled: editing ? editing.enabled !== false : true,
        personaId: $('tc-persona').value || null, goal: null, backstory: promptVal || null, tools,
        writeScope: ro ? null : (editing?.writeScope ?? null), confirm: ro ? null : (editing?.confirm ?? null),
        reasoningEffort: null, temperature: null, maxOutputTokens: null,
        fallbackModel: editing?.fallbackModel ?? null, maxParallel: editing?.maxParallel ?? null,
        modelConfig: hasMc ? mc : null, modelConfigSummary: hasMc ? (editorModelCfgSummary || null) : null
      });
      const memberId = savedMember?.id || editing?.id;
      const place = placeAfterSave && !editing && memberId;
      const pCtx = pendingPlaceCtx;
      if (memberId) {
        const cleanSub = normalizeSubOptsFront(editorSubOpts, editorSubOpts.enabled);
        await api('teamMemberSettings', { memberId, allowSubagents: kind === 'api' && cleanSub.enabled, maxSubagents: cleanSub.maxActive, subagentOptions: kind === 'api' ? cleanSub : undefined });
      }
      if (memberId && !editing && pendingAvatar) { try { await api('teamMemberAvatar', { memberId, avatar: pendingAvatar }); } catch (error) { notice(error.message, true); } }
      pendingAvatar = undefined;
      await api('refresh');
      if (place) {
        closeMembersSheet();
        await addToCanvas(memberId, pCtx?.at || null, pCtx?.wire || null);
        if (page !== 'workbench' || layoutMode === 'chat') setLayoutMode('split');
      } else {
        const refreshed = members().find(x => x.id === memberId);
        if (refreshed && window.innerWidth > 780) { openEditor(refreshed, { focus: false }); drawMembers(); }
        else closeEditor(false);
      }
    } catch (error) { notice(error.message, true); }
    finally { button.disabled = false; }
  });
  $('tc-delete').onclick = async () => {
    if (!editing) return;
    if (!deleteArmed) { deleteArmed = true; $('tc-delete').textContent = '再点一次确认删除'; $('tc-delete').classList.add('armed'); return; }
    try {
      await act('teamDeleteMember', { employeeId: editing.id }, $('tc-delete'));
      if (channel === 'dm:' + editing.id || agents().some(a => a.memberId === editing.id && channel === 'dm:' + a.id)) channel = 'group';
      closeEditor(false);
      drawMembers();
      drawCanvas(true);
    } catch { deleteArmed = false; $('tc-delete').textContent = '删除成员'; $('tc-delete').classList.remove('armed'); }
  };

  // ---------- 成员头像裁剪 ----------
  var pendingAvatar;
  function setAvatarLocal(id, url) {
    if (!data?.team) return;
    const a = { ...(data.team.avatars || {}) };
    if (url) a[id] = url; else delete a[id];
    data.team.avatars = a;
    lastChatKey = ''; lastConvKey = '';
    drawCanvas(true); drawMembers(); syncEditorAvatar();
  }
  async function saveAvatar(id, url) { id = baseOf(id); try { await act('teamMemberAvatar', { memberId: id, avatar: url }); setAvatarLocal(id, url); } catch {} }
  function pickAvatar(id) { const input = $('tc-avatar-file'); if (!input) return; input.dataset.target = id ? baseOf(id) : ''; input.value = ''; input.click(); }
  function syncEditorAvatar() {
    const box = $('tc-avatar-preview'); if (!box) return;
    const url = editing ? avatarUrl(editing.id) : (pendingAvatar || '');
    box.classList.toggle('has-img', !!url);
    if (url) { box.textContent = ''; box.style.background = `center / cover no-repeat url("${url}")`; }
    else { box.textContent = initial($('tc-name')?.value || editing?.name || '?'); box.style.background = editing ? colorOf(editing.id) : 'var(--oc-muted)'; }
    const clr = $('tc-avatar-clear'); if (clr) { clr.hidden = !url; clr.textContent = '恢复默认'; }
  }
  function cropAvatar(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onerror = () => reject(Error('读取图片失败。'));
      fr.onload = () => { const img = new Image(); img.onerror = () => reject(Error('无法识别这张图片。')); img.onload = () => resolve(openCrop(img)); img.src = String(fr.result); };
      fr.readAsDataURL(file);
    });
  }
  function openCrop(img) {
    return new Promise(resolve => {
      const S = 260, OUT = 128, iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      if (!iw || !ih) { resolve(null); return; }
      const base = S / Math.min(iw, ih); let z = 1, ox = (S - iw * base) / 2, oy = (S - ih * base) / 2, dragAt = null;
      const wrap = el('div', null, 'tc-crop'); wrap.id = 'tc-crop'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true');
      const card = el('div', null, 'tc-crop-card'); card.append(el('div', '裁剪头像', 'tc-crop-title'), el('div', '拖动图片选区域，滚轮或滑块缩放；圆圈里的部分就是头像', 'tc-crop-tip'));
      const stageBox = el('div', null, 'tc-crop-stage'); stageBox.style.width = stageBox.style.height = S + 'px';
      const cv = document.createElement('canvas'), dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      cv.width = cv.height = Math.round(S * dpr); cv.style.width = cv.style.height = S + 'px'; stageBox.append(cv, el('div', null, 'tc-crop-ring'));
      const zoom = el('input'); zoom.type = 'range'; zoom.min = '1'; zoom.max = '4'; zoom.step = '0.01'; zoom.value = '1'; zoom.className = 'tc-crop-zoom';
      const row = el('div', null, 'tc-crop-actions'), cancel = el('button', '取消', 'tc-ghost'), ok = el('button', '确定', 'tc-primary'); cancel.type = 'button'; ok.type = 'button'; row.append(cancel, ok);
      card.append(stageBox, zoom, row); wrap.append(card); const ctx = cv.getContext('2d');
      const clamp = () => { const w = iw * base * z, h = ih * base * z; ox = Math.min(0, Math.max(S - w, ox)); oy = Math.min(0, Math.max(S - h, oy)); };
      const draw = () => { clamp(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, S, S); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, ox, oy, iw * base * z, ih * base * z); };
      const setZoom = (nz, cx = S / 2, cy = S / 2) => { nz = Math.min(4, Math.max(1, nz)); const k = nz / z; ox = cx - (cx - ox) * k; oy = cy - (cy - oy) * k; z = nz; zoom.value = String(z); draw(); };
      let cropRaf = 0;
      stageBox.addEventListener('pointerdown', e => { if (e.button !== 0) return; e.preventDefault(); dragAt = { x: e.clientX, y: e.clientY, ox, oy }; try { stageBox.setPointerCapture(e.pointerId); } catch {} });
      stageBox.addEventListener('pointermove', e => { if (!dragAt) return; ox = dragAt.ox + e.clientX - dragAt.x; oy = dragAt.oy + e.clientY - dragAt.y; if (!cropRaf) cropRaf = requestAnimationFrame(() => { cropRaf = 0; draw(); }); });
      const up = () => { if (cropRaf) { cancelAnimationFrame(cropRaf); cropRaf = 0; draw(); } dragAt = null; };
      stageBox.addEventListener('pointerup', up); stageBox.addEventListener('pointercancel', up);
      stageBox.addEventListener('wheel', e => { e.preventDefault(); const r = stageBox.getBoundingClientRect(); setZoom(z * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
      zoom.addEventListener('input', () => setZoom(Number(zoom.value)));
      const result = () => { const out = document.createElement('canvas'); out.width = out.height = OUT; const o = out.getContext('2d'), sc = base * z; o.imageSmoothingQuality = 'high'; o.drawImage(img, -ox / sc, -oy / sc, S / sc, S / sc, 0, 0, OUT, OUT); let u = out.toDataURL('image/webp', 0.9); if (!/^data:image\/webp;base64,/.test(u)) u = out.toDataURL('image/png'); return u; };
      const done = v => { wrap.remove(); document.removeEventListener('keydown', keys, true); resolve(v); };
      const keys = e => { if (!wrap.isConnected) return; e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Escape') { e.preventDefault(); done(null); } else if (e.key === 'Enter') { e.preventDefault(); done(result()); } };
      cancel.onclick = () => done(null); ok.onclick = () => done(result());
      wrap.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.target === wrap) done(null); });
      document.addEventListener('keydown', keys, true);
      document.body.append(wrap); draw(); ok.focus();
    });
  }
  {
    const file = $('tc-avatar-file');
    if (file) file.addEventListener('change', async e => {
      const f = e.target.files?.[0], target = e.target.dataset.target || ''; e.target.value = '';
      if (!f) return;
      if (!/^image\//.test(f.type || '')) { notice('请选择图片文件（PNG / JPG / WebP / GIF）。', true); return; }
      if (f.size > 20 * 1024 * 1024) { notice('图片太大（超过 20MB）。', true); return; }
      let url; try { url = await cropAvatar(f); } catch (error) { notice(error.message, true); return; }
      if (!url) return;
      if (target) await saveAvatar(target, url); else { pendingAvatar = url; syncEditorAvatar(); }
    });
    const pv = $('tc-avatar-preview'); if (pv) { pv.onclick = () => pickAvatar(editing?.id || ''); }
    const clr = $('tc-avatar-clear'); if (clr) clr.onclick = () => { if (editing) saveAvatar(editing.id, null); else { pendingAvatar = undefined; syncEditorAvatar(); } };
    $('tc-name').addEventListener('input', () => { if (!(editing ? avatarUrl(editing.id) : pendingAvatar)) syncEditorAvatar(); });
  }

  // ---------- 成员列表渲染 ----------
  function managerOf(id) { return (team().edges || []).filter(e => e.type === 'manage' && e.to === id).map(e => memberName(e.from)); }
  function reportsOf(id) { return (team().edges || []).filter(e => e.type === 'manage' && e.from === id).length; }
  let lastMembersSig = '';
  const enterMembers = makeEnter();
  function drawMembers() {
    const all = members();
    const hm = $('tc-head-mcount');
    if (hm) { hm.textContent = all.length ? String(all.length) : ''; hm.hidden = !all.length; }
    if (!data || !membersOpen) return;
    const busy = data.team?.busy;
    const sig = JSON.stringify([all.map(m => [m.id, m.name, m.enabled, m.kind, m.roleId, m.model, onCanvas(m.id), nodeKeysOf(m.id).length, avatarUrl(m.id).length]), memberFilter, memberScopeFilter, editing?.id || null, $('tc-form')?.hidden, busy ? [busy.memberId, busy.subId] : null, team().edges, team().settings, subs().map(s => [s.id, s.parentId, s.status])]);
    if (sig === lastMembersSig && $('tc-mlist').childNodes.length) return;
    lastMembersSig = sig;
    const q = memberFilter.trim().toLowerCase(), box = $('tc-mlist');
    const enabledCount = all.filter(m => m.enabled).length, canvasCount = all.filter(m => onCanvas(m.id)).length, disabledCount = all.length - enabledCount;
    if (memberScopeFilter === 'disabled' && !disabledCount) memberScopeFilter = 'all';
    $('tc-mcount').textContent = all.length ? String(all.length) : '';
    const chipsBox = $('tc-mchips');
    if (chipsBox) {
      chipsBox.replaceChildren();
      chipsBox.hidden = all.length <= 1 && !disabledCount;
      if (!chipsBox.hidden) {
        const mkChip = (key, label, cnt) => {
          if (key === 'disabled' && !cnt && memberScopeFilter !== 'disabled') return;
          const b = el('button', null, 'tc-mchip' + (memberScopeFilter === key ? ' on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(memberScopeFilter === key));
          b.append(el('span', label), el('span', String(cnt), 'tc-mchip-n'));
          b.onclick = () => { memberScopeFilter = memberScopeFilter === key && key !== 'all' ? 'all' : key; drawMembers(); };
          chipsBox.append(b);
        };
        mkChip('all', '全部', all.length);
        mkChip('canvas', '已在画布', canvasCount);
        mkChip('disabled', '已停用', disabledCount);
      }
    }
    const scoped = all.filter(m => memberScopeFilter === 'canvas' ? onCanvas(m.id) : memberScopeFilter === 'disabled' ? !m.enabled : true);
    const list = q ? scoped.filter(m => [m.name, roleName(m.roleId), memberModelInfo(m).text, m.model?.id].some(s => String(s || '').toLowerCase().includes(q))) : scoped;
    box.replaceChildren();
    if (!all.length) {
      const e = el('div', null, 'tc-mempty');
      e.append(el('div', '还没有团队成员', 'tc-chat-empty-title'), el('div', '先创建一位「经理」或「规划」成员，再添加前端、后端等岗位到画布协同。', 'tc-note'));
      const ab = el('button', '＋ 创建第一位成员', 'tc-primary'); ab.type = 'button'; ab.onclick = () => { openEditor(null); drawMembers(); }; e.append(ab); box.append(e); return;
    }
    if (!list.length) {
      const e = el('div', null, 'tc-mnone'); e.append(el('div', '没有匹配的成员', 'tc-mnone-title'), el('div', '尝试清空搜索词或切换上方筛选条件', 'tc-note')); box.append(e); return;
    }
    const mRows = [];
    for (const m of list) {
      const stInfo = memberState(m), st = team().settings?.[m.id] || {}, nsub = subsOf(m.id).length;
      const isSel = editing?.id === m.id && !$('tc-form').hidden;
      const row = el('div', null, 'tc-mrow' + (isSel ? ' active' : '') + (m.enabled ? '' : ' disabled')); row.setAttribute('role', 'listitem'); row.tabIndex = 0;
      const avWrap = el('span', null, 'tc-mrow-av'); avWrap.append(avatar(m.id));
      const dot = el('i', null, 'tc-mrow-dot s-' + stInfo.k); dot.title = stInfo.t; avWrap.append(dot); row.append(avWrap);
      const main = el('div', null, 'tc-mrow-main'), top = el('div', null, 'tc-mrow-top'); top.append(el('strong', m.name, 'tc-mrow-name'));
      if (!m.enabled) top.append(el('span', '已停用', 'tc-pill s-off'));
      else if (stInfo.k === 'speaking' || stInfo.k === 'working') top.append(el('span', stInfo.k === 'speaking' ? '发言中' : stInfo.t === '子代理工作中' ? '子代理中' : '工作中', 'tc-pill s-running'));
      else if (stInfo.k === 'blocked') top.append(el('span', '待处理', 'tc-pill s-blocked'));
      if (isMemberReadOnly(m)) top.append(el('span', '只读', 'tc-pill tc-pill-off'));
      if (!onCanvas(m.id)) top.append(el('span', '未上画布', 'tc-pill tc-pill-off'));
      else { const nn = nodeKeysOf(m.id).length; const pill = el('span', nn > 1 ? `画布 ×${nn}` : '已在画布', 'tc-pill s-canvas'); pill.title = `已在画布（${nn} 个节点，并行上限 ${capText(parallelCap(m.id))}）`; top.append(pill); }
      main.append(top);
      const meta = el('div', null, 'tc-mrow-meta');
      const mi = memberModelInfo(m), modelSpan = el('span', mi.text, 'tc-mrow-model' + (mi.warn ? ' is-warn' : '')); modelSpan.title = mi.text;
      meta.append(el('span', roleName(m.roleId), 'tc-mrow-role'), modelSpan); main.append(meta);
      const subParts = [];
      const mg = managerOf(m.id); if (mg.length) subParts.push('上级：' + mg.join('、'));
      const nr = reportsOf(m.id); if (nr) subParts.push(`管理 ${nr} 人`);
      if (nsub) subParts.push(`运行子代理 ${nsub}`);
      else if (m.kind === 'api' && st.allowSubagents === false) subParts.push('子代理已关闭');
      if (subParts.length) { const subRow = el('div', null, 'tc-mrow-sub'); for (const txt of subParts) subRow.append(el('span', txt)); main.append(subRow); }
      row.append(main);
      const acts = el('div', null, 'tc-mrow-acts');
      if (m.kind === 'api') { const b = el('button', '私聊', 'tc-ghost'); b.type = 'button'; b.onclick = ev => { ev.stopPropagation(); closeMembersSheet(); openChat(dmFor(m.id)); }; acts.append(b); }
      const cv = el('button', onCanvas(m.id) ? '移出' : '上画布', 'tc-ghost'); cv.type = 'button';
      cv.onclick = ev => { ev.stopPropagation(); if (onCanvas(m.id)) removeFromCanvas(nodeKeysOf(m.id)); else addToCanvas(m.id); };
      acts.append(cv);
      if (String(m.model?.id || '').startsWith('oc-duty:') && catalogModels().some(x => x.id === m.model.id)) {
        const hb = el('button', '接班', 'tc-ghost'); hb.type = 'button'; hb.onclick = ev => { ev.stopPropagation(); dutyHandoff(m.model); }; acts.append(hb);
      }
      row.append(acts);
      row.onclick = () => { openEditor(m, { focus: false }); drawMembers(); };
      row.onkeydown = ev => { if (ev.key === 'Enter' && ev.target === row) { openEditor(m); drawMembers(); } };
      box.append(row); mRows.push([m.id, row]);
    }
    enterMembers(mRows);
  }
  $('tc-msearch').addEventListener('input', () => { memberFilter = $('tc-msearch').value; drawMembers(); });

  // ---------- 全局 Escape ----------
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    if (teamPop) { closeTeamPop(); ev.stopPropagation(); return; }
    if (tcMenuRoot) { tcMenuClose(); ev.stopPropagation(); return; }
    if (wPop) { closeWidgetPop(); ev.stopPropagation(); return; }
    if (membersOpen) { closeMembersSheet(); ev.stopPropagation(); return; }
  });

  // ---------- 聊天 ----------
  const inChannel = (m, ch) => (m.channel || 'group') === ch;
  const isGroupCh = ch => ch === 'group' || /^t:[a-z0-9]{6,24}$/.test(String(ch || ''));
  const threads = () => team().threads || [];
  const threadOf = ch => threads().find(t => 't:' + t.id === ch);
  const convTitle = ch => ch === 'group' ? (team().groupTitle || '默认对话') : (threadOf(ch)?.title || '新对话');
  const convRoot = ch => team().chatRoots?.[ch] || team().rootDefault || '';
  const convStarted = ch => { if (isSubCh(ch)) return true; return (team().startedChannels || []).includes(ch) || (team().chat || []).some(m => (m.channel || 'group') === ch); };
  const sandboxOf = ch => { const m = team().chatSandbox || {}; if (convStarted(ch)) { if (typeof m[ch] === 'boolean') return m[ch]; if (isSubCh(ch)) { const s = subOfCh(ch); if (s?.channel && typeof m[s.channel] === 'boolean') return m[s.channel]; } } return !!team().draft?.sandbox; };
  const personaOf = ch => { const lib = team().personas?.library || []; let id; const m = team().chatPersona || {}; if (convStarted(ch)) { id = m[ch]; if (typeof id !== 'string' && isSubCh(ch)) { const s = subOfCh(ch); if (s?.channel) id = m[s.channel]; } } if (typeof id !== 'string') id = team().personas?.draft || ''; if (id === '__none__') id = ''; const hit = id ? lib.find(x => x.id === id) : null; return { id: hit ? id : '', name: hit ? hit.name : '无' }; };
  const baseName = p => { const parts = String(p || '').split(/[\\/]/).filter(Boolean); return parts.length ? parts[parts.length - 1] : String(p || ''); };
  let convEdit = null, dmOpen = null, freshCh = null;
  function avatar(id, small) {
    const isAi = String(id).startsWith('ai:'), sub = String(id).startsWith('sub:'), s = sub ? subs().find(x => 'sub:' + x.id === id) : null;
    const node = el('span', id === 'user' ? '我' : id === 'group' ? '#' : isAi ? 'AI' : initial(sub ? (s?.name || '?') : memberName(id)), 'tc-avatar-chip' + (sub ? ' sub' : '') + (isAi ? ' ai-peer' : '') + (small ? ' small' : ''));
    node.style.background = id === 'user' ? 'var(--vscode-button-background)' : id === 'group' ? 'var(--oc-muted)' : isAi ? 'color-mix(in srgb, var(--vscode-textLink-foreground, #3794ff) 18%, transparent)' : sub ? 'transparent' : colorOf(id);
    if (isAi) node.style.color = 'var(--vscode-textLink-foreground, #3794ff)';
    if (sub) node.style.borderColor = s ? colorOf(s.parentId) : 'var(--oc-muted)';
    if (sub && s) node.style.color = colorOf(s.parentId);
    const av = !sub && !isAi && id !== 'user' && id !== 'group' ? avatarUrl(id) : '';
    if (av) { node.textContent = ''; node.classList.add('has-img'); node.style.background = `center / cover no-repeat url("${av}")`; }
    return node;
  }
  const convNodes = new Map();
  let convSep = null;
  function drawConvs() {
    const list = $('tc-conv-list'), chat = team().chat, busy = data.team?.busy, dms = dmMembers();
    const key = subs().map(x => x.id + x.status + x.turns + x.name).join(',') + ':' + chat.length + ':' + (chat.at(-1)?.id || '') + ':' + channel + ':' + (busy?.memberId || '') + ':' + (busy?.channel || '') + ':' + canvasMembers().filter(m => m.enabled).length + ':' + dms.map(m => { const st = memberState(m); return m.id + m.name + m.enabled + m.kind + m.roleId + st.k + st.t; }).join(',') + ':' + JSON.stringify([threads(), team().groupTitle || '', !!team().groupHidden, team().chatRoots || {}, team().rootDefault || '', convEdit, dmOpen]);
    if (key === lastConvKey) return; lastConvKey = key;
    const want = [];
    const lastOf = ch => { for (let i = chat.length - 1; i >= 0; i--) if (inChannel(chat[i], ch)) return chat[i]; return null; };
    const item = (ch, title, sub, av, disabled, opt = {}) => {
      const b = convNodes.get(ch) || el('div'); convNodes.set(ch, b); want.push(b);
      b.className = 'tc-conv tc-conv-compact' + (channel === ch ? ' active' : '') + (disabled ? ' disabled' : '') + (opt.thread ? ' tc-conv-thread' : '') + (opt.noAv ? ' tc-conv-noav' : '');
      b.setAttribute('role', 'button'); b.tabIndex = 0; b.title = opt.tip || title; b.replaceChildren(withDot(av, ch));
      const txt = el('div', null, 'tc-conv-text'), top = el('div', null, 'tc-conv-top');
      if (convEdit === ch) {
        const inp = el('input', null, 'tc-conv-rename'); inp.value = title === '新对话' && !threadOf(ch)?.title ? '' : title; inp.placeholder = '对话名称'; inp.maxLength = 80;
        let done = false; const commit = save => { if (done) return; done = true; convEdit = null; lastConvKey = ''; const v = inp.value.trim(); if (save && v !== title) act('teamThreadRename', { channel: ch, title: v }).catch(() => {}); else drawConvs(); };
        inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); commit(true); } else if (e.key === 'Escape') { e.preventDefault(); commit(false); } };
        inp.onblur = () => commit(true); inp.onclick = e => e.stopPropagation(); top.append(inp); setTimeout(() => { inp.focus(); inp.select(); }, 0);
      } else {
        top.append(el('span', title, 'tc-conv-title'));
        if (busy && busy.channel === ch && !opt.noTyping) top.append(el('span', null, 'tc-conv-busy'));
      }
      txt.append(top); b.append(txt);
      if (opt.actions && convEdit !== ch) {
        const acts = el('span', null, 'tc-conv-acts');
        const mk = (label, cls, fn) => { const x = el('button', null, 'tc-conv-act ' + cls); x.type = 'button'; x.title = label; x.setAttribute('aria-label', label); x.onclick = e => { e.stopPropagation(); fn(x); }; acts.append(x); };
        mk('重命名', 'ren', () => { convEdit = ch; lastConvKey = ''; drawConvs(); });
        if (opt.thread) mk('删除对话', 'del', x => { act('teamThreadDelete', { channel: ch }, x).then(r => { if (r && !r.cancelled && channel === ch) { channel = r.next || 'group'; remember(); lastChatKey = ''; drawChatPage(); } }).catch(() => {}); });
        b.append(acts);
      }
      const go = () => { if (disabled) { notice('外部 MCP 成员不能直接聊天，只能领任务。', true); return; } if (convEdit) return; channel = ch; remember(); lastChatKey = ''; drawChatPage(); $('tc-input').focus(); };
      b.onclick = go;
      b.onkeydown = e => { if (e.target !== b) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } else if (e.key === 'F2' && opt.actions) { convEdit = ch; lastConvKey = ''; drawConvs(); } };
      b.ondblclick = e => { if (opt.actions) { e.preventDefault(); convEdit = ch; lastConvKey = ''; drawConvs(); } };
    };
    const convs = [...(team().groupHidden ? [] : [{ ch: 'group', at: Date.parse(lastOf('group')?.time || '') || 0 }]), ...threads().map(t => ({ ch: 't:' + t.id, at: Date.parse(lastOf('t:' + t.id)?.time || '') || Date.parse(t.createdAt) || 0 }))].sort((a, b) => b.at - a.at);
    for (const c of convs) { const root = convRoot(c.ch); item(c.ch, convTitle(c.ch), '还没有消息' + (root ? ' · ' + baseName(root) : ''), avatar('group'), false, { actions: true, thread: true, noAv: true, tip: convTitle(c.ch) + (root ? '\n工作区：' + root : '') + '\n双击或 F2 重命名' }); }
    const anyDm = dms.some(m => lastOf('dm:' + m.id)) || String(channel).startsWith('dm:') || isSubCh(channel);
    const open = dmOpen === null ? anyDm : dmOpen;
    if (dms.length) {
      const sep = convSep || (convSep = el('button', null, 'tc-conv-sep')); sep.type = 'button';
      sep.className = 'tc-conv-sep tc-conv-fold' + (open ? ' open' : '');
      sep.replaceChildren(el('span', null, 'tc-fold-caret'), el('span', '私聊 · ' + dms.length));
      sep.title = open ? '收起私聊' : '展开私聊'; sep.onclick = () => { dmOpen = !open; lastConvKey = ''; drawConvs(); }; want.push(sep);
    }
    if (open) for (const m of dms) {
      item('dm:' + m.id, m.name, m.kind === 'api' ? roleName(m.roleId) : '外部 MCP · 不能私聊', avatar(m.id), m.kind !== 'api');
      convNodes.get('dm:' + m.id)?.classList.remove('tc-conv-sub');
      for (const sa of subsOf(m.id)) {
        const ch = 'sub:' + sa.id; item(ch, sa.name, (subLabels[sa.status] || sa.status), avatar(ch), false);
        const b = convNodes.get(ch); b.classList.add('tc-conv-sub');
        b.title = `${m.name} 的子代理「${sa.name}」· ${subLabels[sa.status] || sa.status}\n任务：${String(sa.task || '').slice(0, 300)}`;
      }
    }
    for (const [ch, b] of convNodes) if (!want.includes(b)) convNodes.delete(ch);
    want.forEach((n, i) => { if (list.children[i] !== n) list.insertBefore(n, list.children[i] || null); });
    while (list.children.length > want.length) list.lastElementChild.remove();
  }
  async function newConv(btn) {
    try { const r = await act('teamThreadNew', {}, btn); if (r?.channel) { freshCh = r.channel; channel = r.channel; remember(); lastChatKey = ''; lastConvKey = ''; drawChatPage(); $('tc-input').focus(); } } catch {}
  }
  function handback(r) {
    const grid = el('div', null, 'tc-report'), row = (k, list, cls) => { list = (list || []).filter(Boolean); if (!list.length) return; grid.append(el('span', k, 'tc-report-k' + (cls ? ' ' + cls : '')), el('span', list.join('；'), 'tc-report-v' + (cls ? ' ' + cls : ''))); }, CK = { passed: '通过', failed: '失败', not_run: '未运行' };
    row('做了', [r.summary]); row('验证', (r.checks || []).map(c => c.name + '（' + (CK[c.status] || c.status) + '）')); row('未验证', r.unverified); row('需要你', r.needs_user, 'need'); return grid;
  }
  function taskCard(message) {
    const task = (data.tasks || []).find(t => t.id === message.taskId), box = el('div', null, 'tc-task'), head = el('div', null, 'tc-task-head');
    head.append(el('span', null, 'tc-task-icon'), el('span', task?.title || '任务', 'tc-task-title'), el('span', task ? stateLabels[task.status] || task.status : '不在当前项目', 'tc-pill' + (task ? ' s-' + task.status : ''))); box.append(head);
    if (message.assignee || message.assigneeNode) { const who = message.assigneeNode || message.assignee, meta = el('div', null, 'tc-task-meta'); meta.append(el('span', '执行人', 'tc-task-metak'), avatar(who, true), el('span', memberName(who), 'tc-task-who')); box.append(meta); }
    if (task) { const lv = el('div', null, 'tc-task-live'); lv.dataset.taskId = task.id; renderTaskLive(lv); if (!lv.childNodes.length) lv.hidden = true; box.append(lv); }
    if (task?.result) box.append(handback(task.result));
    if (task) {
      const actions = el('div', null, 'tc-task-actions'), btn = (label, action, input, cls = 'tc-ghost') => { const b = el('button', label, cls); b.onclick = () => act(action, input, b).catch(() => {}); actions.append(b); };
      if (task.status === 'queued' && !task.ownerAgentId) btn('开始执行', 'startNative', { taskId: task.id }, 'tc-primary small');
      { const a = (task.attempts || []).find(x => x.id === task.activeAttemptId); if (task.status === 'blocked' && a?.kind === 'native' && a.checkpointAvailable) btn('继续', 'resumeNative', { taskId: task.id }, 'tc-primary small'); }
      if (task.activeAttemptId && ['completed', 'review', 'blocked'].includes(task.status)) btn('查看改动', 'openTaskDiff', { taskId: task.id, attemptId: task.activeAttemptId });
      if (task.status === 'review') btn('验收通过', 'confirmTask', { taskId: task.id, expected_revision: task.revision }, 'tc-primary small');
      if (['queued', 'blocked', 'review'].includes(task.status)) btn('取消', 'cancelTask', { taskId: task.id, expected_revision: task.revision });
      if (actions.childNodes.length) box.append(actions);
    }
    return box;
  }
  function drawChatHead() {
    if (isSubCh(channel)) {
      const sa = subOfCh(channel);
      if (!sa) { channel = 'group'; remember(); }
      else { const pn = memberName(sa.parentId); $('tc-chat-avatar').replaceChildren(avatar(channel)); $('tc-chat-name').textContent = sa.name; $('tc-chat-sub').textContent = `${pn} 的子代理 · ${subLabels[sa.status] || sa.status}`; $('tc-input').placeholder = `发给子代理 ${sa.name}…`; paintChips(); return; }
    }
    if (channel.startsWith('t:') && !threadOf(channel) && channel !== freshCh) { channel = 'group'; remember(); }
    const dmId = channel.startsWith('dm:') ? channel.slice(3) : null, m = dmId ? members().find(x => x.id === dmId) : null;
    if (dmId && !m) { channel = 'group'; remember(); }
    $('tc-chat-avatar').replaceChildren(avatar(m ? m.id : 'group'));
    $('tc-chat-name').textContent = m ? m.name : convTitle(channel);
    $('tc-chat-sub').textContent = m ? `私聊 · ${roleName(m.roleId)} · ${shortModel(m)}` : `${canvasMembers().filter(x => x.enabled).length} 位成员`;
    $('tc-chat-sub').title = m ? '其他成员看不到这里的对话' : '不带 @ 按协作模式回复；@ 谁，谁看到';
    $('tc-input').placeholder = m ? `发给 ${m.name}…（输入 / 斜杠命令，@ 引用文件/上下文，可粘贴图片）` : '发给团队…（输入 / 斜杠命令，@ 成员或引用文件/上下文，可粘贴图片）';
    paintChips();
  }

  // ---------- VS Code 风格弹出菜单 ----------
  const PERM_MODES = [
    { id: 'ask', label: '每次询问', icon: 'shield', detail: '终端命令、文件修改和 MCP 工具调用前都需要确认' },
    { id: 'auto', label: '自动允许', icon: 'unlock', detail: '工具调用不再弹出确认' },
    { id: 'fullAuto', label: '全自动', icon: 'rocket', detail: '同「自动允许」，并且 AI 的提问不再等待，直接采用推荐项' },
    { id: 'readonly', label: '只读', icon: 'eye', detail: '只允许读取类工具，禁止修改文件和运行命令' }
  ];
  let tcMenuRoot = null;
  function tcMenuClose() { if (!tcMenuRoot) return; const r = tcMenuRoot; tcMenuRoot = null; r.close(); }
  function tcMenu(anchor, items, opts = {}) {
    tcMenuClose(); const layers = [];
    const close = () => { for (const l of layers) l.remove(); layers.length = 0; document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', onKey, true); window.removeEventListener('blur', close); window.removeEventListener('resize', close); anchor?.classList.remove('open'); anchor?.setAttribute('aria-expanded', 'false'); if (tcMenuRoot === handle) tcMenuRoot = null; };
    const handle = { close }; tcMenuRoot = handle;
    const outside = e => { if (!layers.some(l => l.contains(e.target)) && !anchor?.contains(e.target)) close(); };
    const build = (list, x, y, depth, parentRow) => {
      while (layers.length > depth) layers.pop().remove();
      const m = el('div', null, 'tc-menu'); m.setAttribute('role', 'menu'); m.tabIndex = -1; m._rows = []; m._focus = -1;
      for (const it of list) {
        if (it === '-') { m.append(el('div', null, 'tc-menu-sep')); continue; }
        const r = el('div', null, 'tc-menu-item' + (it.disabled ? ' disabled' : '') + (it.sub ? ' has-sub' : '') + (it.switch ? ' is-switch' : ''));
        r.setAttribute('role', (it.checked !== undefined || it.switch) ? 'menuitemcheckbox' : 'menuitem');
        if (it.checked !== undefined) r.setAttribute('aria-checked', String(!!it.checked));
        const ck = el('span', null, 'tc-menu-check' + (!it.switch && it.checked ? ' on' : ''));
        const lb = el('span', it.label, 'tc-menu-label'); r.append(ck, lb);
        if (it.hint) r.append(el('span', it.hint, 'tc-menu-hint'));
        const swNode = it.switch ? el('span', null, 'tc-menu-switch' + (it.checked ? ' on' : '')) : null;
        if (swNode) { swNode.append(el('i', null, 'tc-menu-switch-thumb')); r.append(swNode); }
        if (it.sub) r.append(el('span', null, 'tc-menu-sub'));
        if (it.actions?.length) {
          const box = el('span', null, 'tc-menu-acts');
          for (const a of it.actions) {
            const b = el('button', null, 'tc-menu-act' + (a.danger ? ' danger' : '')); b.type = 'button'; b.title = a.title || ''; b.setAttribute('aria-label', a.title || ''); b.disabled = !!a.disabled; b.style.setProperty('--ci', `var(--ci-${a.icon})`);
            b.onmousedown = e => { e.preventDefault(); e.stopPropagation(); };
            b.onclick = e => { e.stopPropagation(); e.preventDefault(); if (b.disabled) return; try { a.run?.({ row: r, label: lb, button: b, close }); } catch {} };
            box.append(b);
          }
          r.append(box);
        }
        if (it.title) r.title = it.title;
        if (!it.disabled) {
          m._rows.push(r);
          const openSub = () => { const b = r.getBoundingClientRect(); m.querySelectorAll('.tc-menu-item.open').forEach(o => o.classList.remove('open')); r.classList.add('open'); build(it.sub, b.right + 2, b.top - 5, depth + 1, r); };
          r.onmouseenter = () => { focusRow(m, m._rows.indexOf(r)); if (it.sub) openSub(); else { m.querySelectorAll('.tc-menu-item.open').forEach(o => o.classList.remove('open')); while (layers.length > depth + 1) layers.pop().remove(); } };
          r.onmousedown = e => e.preventDefault();
          r.onclick = e => { e.stopPropagation(); if (it.sub) { openSub(); return; } if (it.switch) { const next = !it.checked; it.checked = next; r.setAttribute('aria-checked', String(next)); swNode?.classList.toggle('on', next); try { it.onToggle?.(next, { row: r, parentHint: parentRow?.querySelector?.('.tc-menu-hint') || null, close }); } catch {} return; } close(); try { it.run?.(); } catch {} };
          r._it = it; r._open = it.sub ? openSub : null;
        }
        m.append(r);
      }
      document.body.append(m); layers.push(m);
      const w = m.offsetWidth, h = m.offsetHeight, W = innerWidth, H = innerHeight; let left = x, top = y;
      if (depth === 0 && opts.above !== false) { const b = anchor.getBoundingClientRect(); left = b.left; top = b.top - h - 4; if (top < 4) top = b.bottom + 4; }
      if (left + w > W - 4) left = parentRow ? Math.max(4, parentRow.closest('.tc-menu').getBoundingClientRect().left - w - 2) : Math.max(4, W - w - 4);
      if (top + h > H - 4) top = Math.max(4, H - h - 4);
      m.style.left = Math.round(left) + 'px'; m.style.top = Math.round(top) + 'px';
      if (depth > 0) focusRow(m, 0); return m;
    };
    const focusRow = (m, i) => { if (!m._rows.length) return; m._focus = Math.max(0, Math.min(m._rows.length - 1, i)); m._rows.forEach((r, j) => r.classList.toggle('focused', j === m._focus)); };
    const onKey = e => {
      const m = layers.at(-1); if (!m) return; if (e.target?.tagName === 'INPUT' && layers.some(l => l.contains(e.target))) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (layers.length > 1) { layers.pop().remove(); layers.at(-1).querySelectorAll('.tc-menu-item.open').forEach(o => o.classList.remove('open')); } else { close(); anchor?.focus?.(); } }
      else if (e.key === 'ArrowDown') { e.preventDefault(); focusRow(m, m._focus + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); focusRow(m, m._focus < 0 ? m._rows.length - 1 : m._focus - 1); }
      else if (e.key === 'ArrowRight') { const r = m._rows[m._focus]; if (r?._open) { e.preventDefault(); r._open(); } }
      else if (e.key === 'ArrowLeft') { if (layers.length > 1) { e.preventDefault(); layers.pop().remove(); } }
      else if (e.key === 'Enter' || e.key === ' ') { const r = m._rows[m._focus]; if (r) { e.preventDefault(); r.click(); } }
    };
    document.addEventListener('mousedown', outside, true); document.addEventListener('keydown', onKey, true); window.addEventListener('blur', close); window.addEventListener('resize', close);
    anchor?.classList.add('open'); anchor?.setAttribute('aria-expanded', 'true');
    const b = anchor.getBoundingClientRect(); build(items, opts.x ?? b.left, opts.y ?? b.bottom + 4, 0, null); if (opts.focusFirst) focusRow(layers[0], 0); return handle;
  }
  globalThis.__tcMenu = tcMenu;

  const permOf = ch => { const p = team().chatPerms || {}; if (convStarted(ch)) { if (p[ch]) return { mode: p[ch], custom: true }; if (isSubCh(ch)) { const s = subOfCh(ch); if (s?.channel && p[s.channel]) return { mode: p[s.channel], custom: false }; } } const d = team().draft || {}; return { mode: d.permEffective || data?.team?.permGlobal || 'ask', custom: !!d.perm, draft: !convStarted(ch) }; };
  const liveUsageMap = new Map();
  function usageOfCh(ch) { return liveUsageMap.get(ch) || (team().chatUsage || {})[ch] || null; }
  function fmtTok(n) { const v = Number(n) || 0; return v >= 1000000 ? (v / 1000000).toFixed(1) + 'M' : v >= 1000 ? (v / 1000).toFixed(1) + 'k' : String(v); }
  function paintUsagePill() {
    const pill = $('tc-usage-pill'); if (!pill) return;
    const u = usageOfCh(channel);
    if (!u || (!u.used && !u.input && !u.output)) { pill.hidden = true; return; }
    const used = u.used || (u.input + u.output), pct = u.window > 0 ? Math.min(100, Math.round(used / u.window * 100)) : 0;
    pill.hidden = false;
    pill.className = 'tc-usage-pill' + (pct >= 85 ? ' is-high' : pct >= 65 ? ' is-mid' : '');
    pill.textContent = u.window > 0 ? `上下文 ${fmtTok(used)} / ${fmtTok(u.window)} (${pct}%)` : `Tokens ${fmtTok(used)}`;
    pill.title = `当前对话上下文用量：${used.toLocaleString()} tokens${u.window ? ` / 窗口 ${u.window.toLocaleString()} (${pct}%)` : ''}\n点击立即压缩当前对话上下文 (/compact)`;
    pill.onclick = () => act('teamMoreCmd', { cmd: 'compactNow', channel }, pill).catch(() => {});
  }
  function convSubagentsOf(ch) {
    const map = team().chatSubagents || {};
    if (convStarted(ch)) {
      if (map[ch]) return normalizeSubOptsFront(map[ch], true);
      if (isSubCh(ch)) { const s = subOfCh(ch); if (s?.channel && map[s.channel]) return normalizeSubOptsFront(map[s.channel], true); }
    }
    return normalizeSubOptsFront(team().draft?.subagents || {}, true);
  }
  function chipsHost() {
    let h = $('tc-sess-chips'); if (h) return h;
    const bar = document.querySelector('#page-chat .tc-composer-bar'); if (!bar) return null;
    h = el('span', null, 'tc-sess-chips'); h.id = 'tc-sess-chips';
    const grow = bar.querySelector(':scope > .tc-grow');
    if (grow) bar.insertBefore(h, grow); else bar.insertBefore(h, $('tc-send-group') || $('tc-send') || null);
    const ws = el('button', null, 'tc-chip tc-chip-ws'); ws.id = 'tc-chip-ws'; ws.type = 'button'; ws.setAttribute('aria-haspopup', 'menu'); ws.onclick = e => { e.stopPropagation(); if (tcMenuRoot) { tcMenuClose(); return; } wsMenu(ws); };
    const pm = el('button', null, 'tc-chip tc-chip-perm'); pm.id = 'tc-chip-perm'; pm.type = 'button'; pm.setAttribute('aria-haspopup', 'menu'); pm.onclick = e => { e.stopPropagation(); if (tcMenuRoot) { tcMenuClose(); return; } permMenu(pm); };
    const sb = el('button', null, 'tc-chip tc-chip-sub'); sb.id = 'tc-chip-sub'; sb.type = 'button'; sb.setAttribute('aria-haspopup', 'menu'); sb.onclick = e => { e.stopPropagation(); if (tcMenuRoot && sb.classList.contains('open')) { tcMenuClose(); return; } const ch = channel; openSubagentMenu(sb, { scopeLabel: convStarted(ch) ? '仅当前对话' : '新对话默认设置', getOptions: () => convSubagentsOf(ch), setOptions: patch => { const next = normalizeSubOptsFront({ ...convSubagentsOf(ch), ...patch }, true); act('teamChatSubagents', { channel: ch, options: next }).then(() => paintChips()).catch(() => {}); } }); };
    const pe = el('button', null, 'tc-chip tc-chip-persona'); pe.id = 'tc-chip-persona'; pe.type = 'button'; pe.setAttribute('aria-haspopup', 'menu'); pe.onclick = e => { e.stopPropagation(); if (tcMenuRoot) { tcMenuClose(); return; } personaMenu(pe); };
    h.append(ws, pm, sb, pe); return h;
  }
  function paintChips() {
    paintUsagePill(); if (!chipsHost()) return; const ch = channel;
    const started = convStarted(ch), ws = $('tc-chip-ws'), root = convRoot(ch), custom = !!(team().chatRoots || {})[ch] || !started && !!team().draft?.root;
    ws.replaceChildren(el('span', null, 'tc-chip-ico ci-folder'), el('span', (root ? baseName(root) : '未选择工作区') + (custom || !root ? '' : '（默认）'), 'tc-chip-label'), el('span', null, 'tc-chip-ico ci-chevron-down sm'));
    ws.title = `${started ? '当前对话的工作区' : '新对话的工作区'}：${root || '未选择'}`;
    const pm = $('tc-chip-perm'), p = permOf(ch), meta = PERM_MODES.find(x => x.id === p.mode) || PERM_MODES[0], sb = sandboxOf(ch);
    pm.replaceChildren(el('span', null, 'tc-chip-ico ci-' + meta.icon), el('span', meta.label, 'tc-chip-label'), ...(sb ? [el('span', null, 'tc-chip-ico ci-shield sm badge')] : []), el('span', null, 'tc-chip-ico ci-chevron-down sm'));
    pm.className = 'tc-chip tc-chip-perm perm-' + p.mode.toLowerCase();
    const subBtn = $('tc-chip-sub');
    if (subBtn) { subBtn.hidden = isSubCh(ch); if (!subBtn.hidden) { const so = convSubagentsOf(ch); subBtn.classList.toggle('is-off', !so.enabled); subBtn.replaceChildren(el('span', null, 'tc-chip-ico ci-subagent'), el('span', so.enabled ? '子代理' : '子代理 关', 'tc-chip-label'), el('span', null, 'tc-chip-ico ci-chevron-down sm')); subBtn.title = subTooltipText(so, 'Agent'); } }
    const pe = $('tc-chip-persona');
    if (pe) { const ps = personaOf(ch); pe.replaceChildren(el('span', null, 'tc-chip-ico ci-account'), el('span', ps.id ? ps.name : '人设', 'tc-chip-label'), el('span', null, 'tc-chip-ico ci-chevron-down sm')); pe.title = `${started ? '这个对话的人设' : '新对话的人设'}：${ps.name}`; }
  }
  function wsMenu(anchor) {
    const ch = channel, started = convStarted(ch), root = convRoot(ch), custom = !!(team().chatRoots || {})[ch] || !started && !!team().draft?.root, cur = (root || '').toLowerCase();
    const recent = data?.team?.recentRoots || [];
    const items = [{ label: root ? `当前：${baseName(root)}` : '当前对话未选择工作区', disabled: true }];
    if (recent.length) { items.push('-', { label: '最近使用', disabled: true }); for (const r of recent) items.push({ label: r.name, checked: r.path.toLowerCase() === cur, title: r.path, run: () => act('teamChatRoot', { channel: ch, root: r.path }).then(() => { lastConvKey = ''; }).catch(() => {}) }); }
    items.push('-', { label: '打开文件夹…', run: () => act('teamChatRoot', { channel: ch, pick: true }).then(() => { lastConvKey = ''; }).catch(() => {}) });
    if (!started) items.push({ label: '默认（AllDe 当前打开的文件夹）', checked: !custom, run: () => act('teamChatRoot', { channel: ch, root: null }).then(() => { lastConvKey = ''; }).catch(() => {}) });
    if (root) items.push('-', { label: '当前工作区', sub: [{ label: '在文件资源管理器中显示', run: () => act('teamRevealRoot', { path: root }).catch(() => {}) }, { label: '复制路径', run: () => { try { navigator.clipboard.writeText(root); } catch {} } }] });
    tcMenu(anchor, items);
  }
  function permMenu(anchor) {
    const ch = channel, started = convStarted(ch), p = permOf(ch), g = PERM_MODES.find(x => x.id === (data?.team?.permGlobal || 'ask')) || PERM_MODES[0], sb = sandboxOf(ch), rules = (team().chatPermRules || {})[ch] || {};
    const catSub = (catKey, catLabel) => { const cur = rules[catKey] || ''; const opts = [['', '跟随当前权限模式'], ['allow', '自动允许'], ['ask', '每次询问'], ['deny', '禁止调用']]; return { label: catLabel, hint: cur ? ({ allow: '允许', ask: '询问', deny: '禁止' }[cur]) : '跟随', sub: opts.map(([v, lb]) => ({ label: lb, checked: cur === v, run: () => act('teamChatPermRule', { channel: ch, key: catKey, rule: v }).catch(() => {}) })) }; };
    const items = [{ label: started ? '只改这个对话' : '新对话配置：不影响已有对话', disabled: true }, '-', ...PERM_MODES.map(m => ({ label: m.label, title: m.detail, checked: (started || p.custom) && p.mode === m.id, run: () => act('teamChatPerm', { channel: ch, mode: m.id }).catch(() => {}) }))];
    if (!started) items.push({ label: `跟随 Chat（${g.label}）`, checked: !p.custom, run: () => act('teamChatPerm', { channel: ch, mode: null }).catch(() => {}) });
    items.push('-', { label: '分类精细权限（本对话）', disabled: true }, catSub('write', '文件写入与补丁'), catSub('command', '运行终端命令'), catSub('desktop', '桌面与键鼠控制'), catSub('other', 'MCP 与自定义工具'));
    const fsMap = team().chatFileScope || {}, fsSub = isSubCh(ch) ? subOfCh(ch) : null;
    const fs0 = (started ? (fsMap[ch] || (fsSub?.channel ? fsMap[fsSub.channel] : '')) : '') || team().permScope || 'device';
    const fsOpts = [['device', '整机', '读写本机任意路径'], ['workspace', '工作区', '只能修改可写工作区里的文件'], ['readonly', '只读', '不能修改任何文件']];
    items.push('-', { label: '文件访问范围', hint: (fsOpts.find(o => o[0] === fs0) || fsOpts[0])[1], sub: fsOpts.map(([v, lb, dt]) => ({ label: lb, title: dt, checked: fs0 === v, run: () => act('teamPermScope', { channel: ch, scope: v }).catch(() => {}) })) });
    items.push('-', { label: '隔离沙箱', checked: sb, run: () => act('teamSandbox', { channel: ch }).catch(() => {}) }, { label: '命令审批规则 (.allde/approvals.json)…', run: () => act('teamChatPermRule', { manage: true }).catch(() => {}) });
    tcMenu(anchor, items);
  }
  function personaMenu(anchor) {
    const ch = channel, started = convStarted(ch), cur = personaOf(ch), lib = team().personas?.library || [];
    tcMenu(anchor, [{ label: started ? '只改这个对话' : '新对话配置', disabled: true }, '-', { label: '无（不加人设）', checked: !cur.id, run: () => act('teamChatPersona', { channel: ch, id: '' }).catch(() => {}) }, ...lib.map(x => ({ label: x.name, checked: cur.id === x.id, run: () => act('teamChatPersona', { channel: ch, id: x.id }).catch(() => {}) })), '-', { label: '管理人设…', run: () => act('teamChatPersona', { channel: ch, manage: true, id: cur.id }).catch(() => {}) }]);
  }
  async function openToolsModal() {
    const host = $('tc-tools-modal'); if (!host) return;
    host.hidden = false; host.replaceChildren();
    const card = el('div', null, 'tc-modal-card'), head = el('div', null, 'tc-modal-head');
    head.append(el('strong', '对话可用工具管理'), el('span', null, 'tc-grow'));
    const closeBtn = el('button', '✕', 'tc-icon-btn'); closeBtn.type = 'button'; closeBtn.onclick = () => { host.hidden = true; host.replaceChildren(); };
    head.append(closeBtn);
    const searchRow = el('div', null, 'tc-modal-search'), sInp = el('input'); sInp.type = 'search'; sInp.placeholder = '搜索工具名称或描述…'; searchRow.append(sInp);
    const body = el('div', null, 'tc-modal-body'); body.append(el('div', '正在读取可用工具…', 'tc-sys'));
    card.append(head, searchRow, body); host.append(card);
    host.onclick = e => { if (e.target === host) closeBtn.click(); };
    let groups = [];
    const paint = () => {
      const q = sInp.value.trim().toLowerCase(); body.replaceChildren(); let shown = 0;
      for (const g of groups) {
        const list = (g.tools || []).filter(t => !q || t.name.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q));
        if (!list.length) continue; shown += list.length;
        const sec = el('div', null, 'tc-tgroup'), gHead = el('label', null, 'tc-tgroup-head'), gChk = el('input'); gChk.type = 'checkbox';
        const onCnt = list.filter(t => t.enabled).length;
        gChk.checked = onCnt === list.length; gChk.indeterminate = onCnt > 0 && onCnt < list.length;
        gChk.onchange = async () => { const res = await act('teamToolsSet', { channel, names: list.map(t => t.name), enabled: gChk.checked }); if (res?.groups) { groups = res.groups; paint(); } };
        gHead.append(gChk, el('strong', g.label), el('span', `${onCnt}/${list.length}`, 'tc-tgroup-cnt')); sec.append(gHead);
        for (const t of list) {
          const row = el('label', null, 'tc-titem'), c = el('input'); c.type = 'checkbox'; c.checked = !!t.enabled;
          c.onchange = async () => { const res = await act('teamToolsSet', { channel, names: [t.name], enabled: c.checked }); if (res?.groups) { groups = res.groups; paint(); } };
          const info = el('div', null, 'tc-titem-info'); info.append(el('code', toolShort(t.name), 'tc-titem-name'), el('span', t.description || '', 'tc-titem-desc'));
          row.append(c, info); sec.append(row);
        }
        body.append(sec);
      }
      if (!shown) body.append(el('div', '没有匹配的工具。', 'tc-sys'));
    };
    sInp.oninput = paint;
    try { const r = await act('teamTools', { channel }); groups = r?.groups || []; paint(); } catch (err) { body.replaceChildren(el('div', '读取工具失败：' + err.message, 'tc-sys')); }
    sInp.focus();
  }

  // 页头团队下拉 menus
  {
    const sel = $('workspace');
    if (sel) {
      sel.addEventListener('mousedown', e => {
        if (e.button !== 0) return; e.preventDefault(); sel.focus();
        if (tcMenuRoot) { tcMenuClose(); return; }
        const items = [...sel.options].filter(o => o.value !== '__tc_set').map(o => {
          if (o.disabled) return '-';
          const isTeam = !o.value.startsWith('__');
          const it = { label: o.textContent.replace(/^[＋⚙]\s*/, ''), checked: isTeam ? o.value === sel.value : undefined, title: o.title || '', run: () => { sel.value = o.value; sel.dispatchEvent(new Event('change')); } };
          if (isTeam) {
            const t = teamList().find(x => x.id === o.value), only = teamList().length < 2;
            it.actions = [
              { icon: 'edit', title: '重命名', run: ({ row, label }) => { if (row.querySelector('input')) return; const inp = el('input', null, 'tc-menu-rename'); inp.maxLength = 60; inp.value = t?.name || label.textContent; label.replaceWith(inp); row.classList.add('renaming'); let done = false; const finish = save => { if (done) return; done = true; const v = inp.value.trim(); if (save && v && v !== (t?.name || '')) { label.textContent = v; act('teamRename', { teamId: o.value, name: v }).catch(() => {}); } inp.replaceWith(label); row.classList.remove('renaming'); }; inp.onmousedown = e => e.stopPropagation(); inp.onclick = e => e.stopPropagation(); inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } }; inp.onblur = () => finish(true); setTimeout(() => { inp.focus(); inp.select(); }, 0); } },
              { icon: 'trash', title: only ? '至少要留一个团队' : '删除团队', danger: true, disabled: only, run: ({ button, close }) => { if (!button.classList.contains('armed')) { button.classList.add('armed'); button.title = '再点一次确认删除「' + (t?.name || '') + '」'; clearTimeout(button._t); button._t = setTimeout(() => { button.classList.remove('armed'); button.title = '删除团队'; }, 3000); return; } close(); act('teamRemove', { teamId: o.value }).catch(() => {}); } }
            ];
          }
          return it;
        });
        tcMenu(sel, items, { above: false });
      });
    }
  }

  // ---------- 成员状态 ----------
  function memberState(m) {
    const busy = data?.team?.busy;
    if (!m.enabled) return { k: 'off', t: '已停用' };
    if (m.kind !== 'api') return { k: 'ext', t: '外部成员' };
    if (busy && !busy.subId && (busy.memberId === m.id || !busy.nodeId && busy.templateId === m.id)) return { k: 'speaking', t: busy.channel === channel ? '正在回复' : '在别处回复' };
    if (busy && busy.memberId === m.id && busy.subId) return { k: 'working', t: '子代理工作中' };
    const task = (data.tasks || []).find(t => t.status === 'running' && taskOwnedBy(t.id, m));
    if (task) return { k: 'working', t: '执行：' + (task.title || '任务') };
    if (subsOf(m.id).some(x => x.status === 'running' || x.status === 'queued')) return { k: 'working', t: '子代理工作中' };
    if ((data.tasks || []).some(t => t.status === 'blocked' && taskOwnedBy(t.id, m))) return { k: 'blocked', t: '受阻，等你处理' };
    if (busy && !busy.memberId && busy.channel === channel && (team().chat || []).length) return { k: 'waiting', t: '等待合成' };
    return { k: 'idle', t: '空闲' };
  }
  function withDot(av, ch) {
    const w = el('span', null, 'tc-av-wrap'); w.append(av);
    if (ch.startsWith('dm:')) { const m = dmMembers().find(x => 'dm:' + x.id === ch) || members().find(x => 'dm:' + x.id === ch); if (m) { const st = memberState(m), d = el('i', null, 'tc-sdot s-' + st.k); d.title = st.t; w.append(d); } }
    else { const b = data?.team?.busy; if (b && !b.subId && b.channel === ch) w.append(el('i', null, 'tc-sdot s-speaking')); }
    return w;
  }
  let lastStatusKey = '';
  function drawStatus() {
    let bar = $('tc-status');
    if (!bar) { bar = el('div', null, 'tc-status'); bar.id = 'tc-status'; const head = document.querySelector('#page-chat .tc-chat-head'); if (head) head.insertBefore(bar, $('tc-busy')); }
    const dm = channel.startsWith('dm:'), list = dm ? dmMembers().filter(m => 'dm:' + m.id === channel) : agents().filter(a => a.nodeId).map(a => ({ ...members().find(m => m.id === a.memberId), id: a.id, memberId: a.memberId, name: a.name })).filter(m => m.kind);
    const key = channel + '#' + list.map(m => { const st = memberState(m); return m.id + m.name + st.k + st.t; }).join('|');
    if (key === lastStatusKey) return; lastStatusKey = key; bar.replaceChildren(); bar.hidden = !list.length;
    for (const m of list) {
      const st = memberState(m), chip = el('div', null, 'tc-schip s-' + st.k); chip.title = m.name + '：' + st.t;
      const w = el('span', null, 'tc-av-wrap'); w.append(avatar(m.id), el('i', null, 'tc-sdot s-' + st.k));
      chip.append(w, el('span', m.name, 'tc-schip-name'), el('span', st.t, 'tc-schip-state'));
      if (!dm) chip.onclick = () => openChat('dm:' + m.id);
      bar.append(chip);
    }
  }

  // ---------- 聊天消息与回复元信息 ----------
  const seenMsgs = new Map();
  let lastChatLen = '';
  const rtOpen = new Set();
  function aiTaskOf(from) {
    if (!String(from).startsWith('ai:')) return null;
    const name = String(from).slice(3), a = (window.__ocCvSnap?.ais || []).find(x => x && x.name === name), c = a?.card;
    if (!c || !Array.isArray(c.todos) || !c.todos.length) return null;
    const active = c.state === 'running' || c.state === 'awaiting_user' || !!c.question || c.todos.some(t => t.status === 'in_progress' || t.status === 'blocked');
    return active ? c : null;
  }
  function aiTaskSig(chat) {
    return [...new Set(chat.map(m => m.from).filter(f => String(f).startsWith('ai:')))].map(f => { const c = aiTaskOf(f); return c ? f + '=' + c.id + '/' + (c.revision || 0) + '/' + c.state + '/' + (c.question || '') + '/' + c.todos.map(t => t.status + t.title).join('|') : f + '=-'; }).join(';');
  }
  function replyTaskCard(c) {
    const todos = c.todos, done = todos.filter(t => t.status === 'completed').length, total = todos.length, awaiting = c.state === 'awaiting_user' || !!c.question, allDone = done === total && !awaiting;
    const step = todos.find(t => t.status === 'in_progress') || todos.find(t => t.status === 'blocked') || todos.find(t => t.status === 'pending') || todos.at(-1);
    const head = awaiting && c.question ? '等待回复：' + c.question : String(step?.title || c.title || '正在执行任务');
    const box = el('div', null, 'tc-rt' + (awaiting ? ' is-awaiting' : allDone ? ' is-done' : ' is-running') + (rtOpen.has(c.id) ? ' open' : '')), h = el('div', null, 'tc-rt-head');
    h.setAttribute('role', 'button'); h.tabIndex = 0; h.setAttribute('aria-expanded', String(rtOpen.has(c.id)));
    const cur = el('span', head, 'tc-rt-cur'); cur.title = head;
    const tr = el('span', null, 'tc-rt-track'), fi = el('span', null, 'tc-rt-fill'); fi.style.width = (total ? Math.round(done / total * 100) : 0) + '%'; tr.append(fi);
    const chev = svg('svg', { viewBox: '0 0 16 16', class: 'tc-rt-chev', 'aria-hidden': 'true' }); chev.append(svg('path', { d: 'M3.5 6l4.5 4.5L12.5 6', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5' }));
    h.append(el('span', null, 'tc-rt-dot'), el('span', awaiting ? '待回复' : allDone ? '已完成' : '进行中', 'tc-rt-tag'), cur, tr, el('span', done + '/' + total, 'tc-rt-count'), chev);
    const body = el('div', null, 'tc-rt-body'); if (c.title) { const t = el('div', null, 'tc-rt-title'); t.append(el('span', String(c.title)), el('span', done + '/' + total)); body.append(t); }
    todos.forEach((t, i) => { const it = el('div', null, 'tc-rt-item s-' + (t.status || 'pending')); it.append(el('span', null, 'tc-rt-ic'), el('span', (i + 1) + '. ' + String(t.title || t.id || ''), 'tc-rt-label')); body.append(it); });
    const toggle = e => { e.preventDefault(); e.stopPropagation(); const open = !box.classList.contains('open'); box.classList.toggle('open', open); h.setAttribute('aria-expanded', String(open)); if (open) rtOpen.add(c.id); else rtOpen.delete(c.id); };
    h.addEventListener('click', toggle); h.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') toggle(e); }); box.append(h, body); return box;
  }

  const imgUrlCache = new Map(), imgLoading = new Map();
  function loadCollabImageInto(imgEl, filePath) {
    const key = String(filePath || '').trim(); if (!key) return;
    if (key.startsWith('data:image/') || key.startsWith('blob:')) { imgEl.src = key; return; }
    if (imgUrlCache.has(key)) { imgEl.src = imgUrlCache.get(key); return; }
    let p = imgLoading.get(key);
    if (!p) {
      p = api('teamReadImage', { path: key, channel }).then(r => { if (r?.dataUrl) { if (imgUrlCache.size > 80) imgUrlCache.delete(imgUrlCache.keys().next().value); imgUrlCache.set(key, r.dataUrl); return r.dataUrl; } return ''; }).catch(() => '').finally(() => imgLoading.delete(key));
      imgLoading.set(key, p);
    }
    p.then(url => { if (url && imgEl.isConnected) imgEl.src = url; });
  }
  function imageGroup(items) {
    const group = [], seen = new Set();
    for (const a of items || []) { const src = a.dataUrl || a.path; if (!src || seen.has(src) || !(a.kind === 'image' || ocIsImg(a.path || a.name) || /^image\//i.test(a.mimeType || ''))) continue; seen.add(src); group.push({ src, title: a.title || a.name || ocBaseName(a.path) }); }
    return group;
  }
  function openLightbox(srcOrPath, title, group = []) {
    const host = $('tc-img-lightbox'); if (!host) return; host.hidden = false; host.replaceChildren();
    let zoom = 1, panX = 0, panY = 0, draggingImg = null;
    const stageLb = el('div', null, 'tc-lb-stage'), img = document.createElement('img'); img.className = 'tc-lb-img'; img.alt = title || '预览图片';
    const applyTf = () => { img.style.transform = `translate(${panX}px,${panY}px) scale(${zoom})`; };
    loadCollabImageInto(img, srcOrPath); stageLb.append(img);
    const bar = el('div', null, 'tc-lb-bar'), index = group.findIndex(item => item.src === srcOrPath);
    const jump = delta => { const next = index >= 0 ? group[index + delta] : null; if (next) openLightbox(next.src, next.title, group); };
    const mk = (lbl, fn) => { const b = el('button', lbl, 'tc-ghost'); b.type = 'button'; b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
    bar.append(...(index > 0 ? [mk('‹ 上一个', () => jump(-1))] : []), el('span', title || ocBaseName(srcOrPath), 'tc-lb-title'), ...(index >= 0 && index + 1 < group.length ? [mk('下一个 ›', () => jump(1))] : []), el('span', null, 'tc-grow'), mk('－', () => { zoom = Math.max(0.25, +(zoom * 0.8).toFixed(2)); applyTf(); }), mk('1:1', () => { zoom = 1; panX = 0; panY = 0; applyTf(); }), mk('＋', () => { zoom = Math.min(8, +(zoom * 1.25).toFixed(2)); applyTf(); }), ...(srcOrPath && !String(srcOrPath).startsWith('data:') ? [mk('复制路径', () => navigator.clipboard?.writeText(ocDecodePath(srcOrPath))), mk('在编辑器打开', () => vscode.postMessage({ type: 'canvas', id: 'lb_' + Date.now(), action: 'openFile', input: { path: ocDecodePath(srcOrPath) } }))] : []), mk('✕ 关闭', () => { host.hidden = true; host.replaceChildren(); }));
    stageLb.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.min(8, Math.max(0.25, +(zoom * (e.deltaY < 0 ? 1.15 : 0.87)).toFixed(2))); applyTf(); }, { passive: false });
    img.addEventListener('pointerdown', e => { e.preventDefault(); draggingImg = { x: e.clientX - panX, y: e.clientY - panY }; img.setPointerCapture?.(e.pointerId); });
    img.addEventListener('pointermove', e => { if (!draggingImg) return; panX = e.clientX - draggingImg.x; panY = e.clientY - draggingImg.y; applyTf(); });
    img.addEventListener('pointerup', () => { draggingImg = null; });
    host.onclick = e => { if (e.target === host || e.target === stageLb) { host.hidden = true; host.replaceChildren(); } };
    host.append(bar, stageLb); host.tabIndex = -1; host.focus({ preventScroll: true });
    host.onkeydown = e => { if (e.altKey || e.metaKey || e.ctrlKey) return; if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); jump(e.key === 'ArrowLeft' ? -1 : 1); } else if (e.key === 'Escape') { e.stopPropagation(); host.hidden = true; host.replaceChildren(); } };
  }
  function renderMsgAttachments(atts) {
    if (!Array.isArray(atts) || !atts.length) return null;
    const wrap = el('div', null, 'tc-msg-atts'); wrap.dataset.previewGroup = 'attachments';
    for (const a of atts) {
      const isImg = a.kind === 'image' || ocIsImg(a.path || a.name) || /^image\//i.test(a.mimeType || '');
      if (isImg && (a.path || a.dataUrl)) {
        const card = el('div', null, 'tc-msg-imgcard'), img = document.createElement('img'); img.alt = a.name || '图片'; img.loading = 'lazy';
        loadCollabImageInto(img, a.dataUrl || a.path); card.append(img, el('span', a.name || ocBaseName(a.path), 'tc-msg-imgcap'));
        card.onclick = () => openLightbox(a.dataUrl || a.path, a.name || ocBaseName(a.path), imageGroup(atts)); wrap.append(card);
      } else {
        const chip = ocFileChip(a.path || a.name, a.name || ocBaseName(a.path));
        if (!a.path) { chip.removeAttribute('href'); chip.classList.remove('tc-md-link'); }
        wrap.append(chip);
      }
    }
    return wrap;
  }
  function renderArtifacts(arts) {
    if (!Array.isArray(arts) || !arts.length) return null;
    const wrap = el('div', null, 'tc-artifacts');
    for (const a of arts) {
      const isImg = a.kind === 'image' || ocIsImg(a.path), card = el('div', null, 'tc-artifact-card' + (isImg ? ' is-img' : ''));
      if (isImg) { const img = document.createElement('img'); img.className = 'tc-artifact-thumb'; img.alt = a.title || a.name || '图片'; loadCollabImageInto(img, a.path); card.append(img); }
      const meta = el('div', null, 'tc-artifact-meta'); meta.append(ocFileIcon(a.path), el('span', a.title || a.name || ocBaseName(a.path), 'tc-artifact-name'), el('span', '交付文件', 'tc-artifact-badge')); card.append(meta);
      card.title = (a.path || '') + '\n点击预览 · 中键在编辑器打开';
      card.onclick = e => { e.stopPropagation(); if (isImg) openLightbox(a.path, a.title || a.name, imageGroup(arts)); else vscode.postMessage({ type: 'canvas', id: 'pv_' + Date.now(), action: 'previewFile', input: { path: a.path, list: arts.map(x => x.path).filter(Boolean) } }); };
      card.onauxclick = e => { if (e.button === 1) { e.preventDefault(); vscode.postMessage({ type: 'canvas', id: 'op_' + Date.now(), action: 'openFile', input: { path: a.path } }); } };
      wrap.append(card);
    }
    return wrap;
  }
  const changedOpenSet = new Set();
  function renderChangedFiles(msg) {
    const files = msg?.changedFiles; if (!Array.isArray(files) || !files.length) return null;
    const totalAdd = files.reduce((s, f) => s + (Number(f.added) || 0), 0), totalDel = files.reduce((s, f) => s + (Number(f.removed) || 0), 0), key = 'chg:' + (msg.id || msg.time);
    const det = el('details', null, 'tc-changed-bar'); det.open = changedOpenSet.has(key); det.addEventListener('toggle', () => { if (det.open) changedOpenSet.add(key); else changedOpenSet.delete(key); });
    const sum = el('summary', null, 'tc-changed-sum'); sum.append(el('span', '📝', 'tc-changed-ico'), el('strong', `${files.length} 个文件已更改`, 'tc-changed-title'), el('span', `+${totalAdd}`, 'tc-diff-add'), el('span', `-${totalDel}`, 'tc-diff-del'));
    const body = el('div', null, 'tc-changed-list');
    for (const f of files) {
      const row = el('div', null, 'tc-changed-row'), nm = el('span', f.relPath || ocBaseName(f.path), 'tc-changed-path'); nm.title = f.path || '';
      const diffBtn = el('button', '查看 Diff', 'tc-ghost small'); diffBtn.type = 'button'; diffBtn.onclick = e => { e.stopPropagation(); act('teamOpenDiff', { messageId: msg.id, path: f.path, channel }, diffBtn).catch(() => {}); };
      row.append(el('span', f.status === 'added' ? 'A' : f.status === 'deleted' ? 'D' : 'M', 'tc-changed-st st-' + (f.status || 'modified')), nm, el('span', `+${f.added || 0}`, 'tc-diff-add'), el('span', `-${f.removed || 0}`, 'tc-diff-del'), diffBtn);
      row.onclick = () => act('teamOpenDiff', { messageId: msg.id, path: f.path, channel }).catch(() => {}); body.append(row);
    }
    det.append(sum, body); return det;
  }
  function renderInterruptedBar(msg) {
    if (!msg?.interrupted) return null;
    const bar = el('div', null, 'tc-interrupted-bar'); bar.append(el('span', '⏸ 本轮回复已中断，可从断点继续完成剩余操作', 'tc-interrupted-txt'));
    const btn = el('button', '▶ 继续执行', 'tc-primary small'); btn.type = 'button'; btn.onclick = () => act('teamContinueTurn', { channel, messageId: msg.id }, btn).catch(() => {}); bar.append(btn); return bar;
  }
  let editingMsgId = null;
  function renderMsgActions(msg, isLastTurn) {
    if (!msg?.id || msg.kind === 'task' || msg.from === 'system') return null;
    const bar = el('div', null, 'tc-msg-actions');
    const mk = (lbl, title, fn) => { const b = el('button', lbl, 'tc-msg-act'); b.type = 'button'; b.title = title; b.onclick = e => { e.stopPropagation(); fn(b); }; return b; };
    bar.append(mk('复制', '复制消息内容', b => { navigator.clipboard?.writeText(String(msg.text || '')); b.textContent = '已复制'; setTimeout(() => { b.textContent = '复制'; }, 1000); }));
    if (msg.from === 'user') bar.append(mk('编辑', '编辑此消息并重新发送', () => { editingMsgId = msg.id; lastChatKey = ''; drawChat(); }));
    else if (isLastTurn) bar.append(mk('重试', '重新生成本轮回复', b => act('teamMsgAction', { op: 'regen', channel, messageId: msg.id }, b).catch(() => {})));
    bar.append(mk('删除', '删除这条消息', b => act('teamMsgAction', { op: 'delete', channel, messageId: msg.id }, b).catch(() => {})));
    return bar;
  }

  // 行内审批 & 问答卡片
  const dockCards = new Map();
  function drawInlineDock() {
    const dock = $('tc-inline-dock'); if (!dock) return;
    const all = Array.isArray(team().pendingInteractions) ? team().pendingInteractions : [];
    const items = all.filter(it => it.channel === channel || (isSubCh(channel) && it.channel === subOfCh(channel)?.channel));
    const keep = new Set(items.map(x => x.id));
    for (const [id, node] of dockCards) if (!keep.has(id)) { node.remove(); dockCards.delete(id); }
    dock.hidden = !items.length;
    for (const it of items) {
      if (dockCards.has(it.id)) continue;
      const card = it.kind === 'confirm' ? buildConfirmCard(it) : buildAskUserCard(it);
      dockCards.set(it.id, card); dock.append(card);
    }
  }
  function buildConfirmCard(it) {
    const card = el('div', null, 'tc-inline-card tc-inline-confirm'), head = el('div', null, 'tc-inline-head');
    head.append(el('span', '🛡', 'tc-inline-ico'), el('strong', `${it.memberName || '成员'} 请求${it.what || '执行操作'}`), el('code', toolShort(it.toolName || ''), 'tc-inline-tool')); card.append(head);
    if (it.brief || it.detail) { const det = el('details', null, 'tc-inline-detail'); det.open = true; det.append(el('summary', it.brief || '查看调用参数'), el('pre', it.detail || it.brief, 'tc-trace-pre')); card.append(det); }
    const reasonInp = el('input', null, 'tc-inline-reason'); reasonInp.placeholder = '拒绝原因或补充指示（可选）';
    const acts = el('div', null, 'tc-inline-acts'), sendAct = (decision, btn) => act('teamInteractionRespond', { id: it.id, payload: { decision, reason: reasonInp.value.trim() } }, btn).catch(() => {});
    const bAllow = el('button', '允许一次', 'tc-primary small'); bAllow.type = 'button'; bAllow.onclick = () => sendAct('allow', bAllow);
    const bSess = el('button', '始终允许', 'tc-primary small'); bSess.type = 'button'; bSess.onclick = () => sendAct('allow-session', bSess);
    acts.append(bAllow, bSess);
    if (it.category === 'command') { const bProj = el('button', '写入项目审批规则', 'tc-ghost'); bProj.type = 'button'; bProj.onclick = () => sendAct('allow-project', bProj); acts.append(bProj); }
    const bDeny = el('button', '拒绝', 'tc-ghost tc-danger'); bDeny.type = 'button'; bDeny.onclick = () => sendAct('deny', bDeny);
    acts.append(el('span', null, 'tc-grow'), bDeny); card.append(reasonInp, acts); return card;
  }
  function buildAskUserCard(it) {
    const card = el('div', null, 'tc-inline-card tc-inline-ask'), head = el('div', null, 'tc-inline-head');
    head.append(el('span', '❓', 'tc-inline-ico'), el('strong', `${it.memberName || '成员'} 向你提问`)); card.append(head);
    const qs = Array.isArray(it.questions) && it.questions.length ? it.questions : [{ id: 'q_1', question: it.title || '请确认下一步做法', options: [], allow_custom: true }];
    const state = qs.map(q => { const rec = q.options?.find(o => o.recommended || o.id === q.recommended_option_id); return { selected: new Set(rec ? [rec.id] : (q.options?.[0] ? [q.options[0].id] : [])), custom: '' }; });
    const qWrap = el('div', null, 'tc-ask-list');
    qs.forEach((q, qi) => {
      const box = el('div', null, 'tc-ask-q'); box.append(el('div', (qs.length > 1 ? `${qi + 1}. ` : '') + q.question, 'tc-ask-qtitle'));
      const optBox = el('div', null, 'tc-ask-opts');
      const refreshOpts = () => [...optBox.children].forEach(ch => ch.classList.toggle('selected', state[qi].selected.has(ch.dataset.oid)));
      for (const opt of q.options || []) {
        const oRow = el('button', null, 'tc-ask-opt' + (state[qi].selected.has(opt.id) ? ' selected' : '')); oRow.type = 'button'; oRow.dataset.oid = opt.id;
        const top = el('div', null, 'tc-ask-opt-top'); top.append(el('span', q.multi_select ? '☐' : '○', 'tc-ask-bullet'), el('strong', opt.label));
        if (opt.recommended || opt.id === q.recommended_option_id) top.append(el('span', '推荐', 'tc-ask-badge'));
        oRow.append(top); if (opt.description) oRow.append(el('div', opt.description, 'tc-ask-opt-desc'));
        oRow.onclick = () => { if (q.multi_select) { if (state[qi].selected.has(opt.id)) state[qi].selected.delete(opt.id); else state[qi].selected.add(opt.id); } else { state[qi].selected.clear(); state[qi].selected.add(opt.id); } refreshOpts(); };
        optBox.append(oRow);
      }
      box.append(optBox);
      if (q.allow_custom !== false) { const cInp = el('input', null, 'tc-ask-custom'); cInp.placeholder = '自定义说明…'; cInp.oninput = () => { state[qi].custom = cInp.value; }; box.append(cInp); }
      qWrap.append(box);
    });
    card.append(qWrap);
    const acts = el('div', null, 'tc-inline-acts');
    const submit = (useRec, btn) => {
      const answers = qs.map((q, qi) => {
        if (useRec) { const rec = q.options?.find(o => o.recommended || o.id === q.recommended_option_id) || q.options?.[0]; return { question_id: q.id, question: q.question, selected_option_ids: rec ? [rec.id] : [], selected_labels: rec ? [rec.label] : [], answer: rec ? rec.label : '同意推荐方案' }; }
        const ids = [...state[qi].selected], labels = ids.map(id => q.options?.find(o => o.id === id)?.label || id), cust = state[qi].custom.trim();
        return { question_id: q.id, question: q.question, selected_option_ids: ids, selected_labels: labels, custom_text: cust || undefined, answer: [...labels, cust].filter(Boolean).join('；') || '已确认' };
      });
      act('teamInteractionRespond', { id: it.id, payload: { answers } }, btn).catch(() => {});
    };
    const bSub = el('button', '提交回答', 'tc-primary small'); bSub.type = 'button'; bSub.onclick = () => submit(false, bSub); acts.append(bSub);
    if (qs.some(q => q.options?.some(o => o.recommended || o.id === q.recommended_option_id))) { const bRec = el('button', '采纳推荐项', 'tc-ghost'); bRec.type = 'button'; bRec.onclick = () => submit(true, bRec); acts.append(bRec); }
    const bCancel = el('button', '取消', 'tc-ghost'); bCancel.type = 'button'; bCancel.onclick = () => act('teamInteractionRespond', { id: it.id, payload: { cancelled: true } }, bCancel).catch(() => {});
    acts.append(el('span', null, 'tc-grow'), bCancel); card.append(acts); return card;
  }

  window.__ocCollabRedrawChat = () => { try { if (page === 'workbench' && layoutMode !== 'canvas' && !isSubCh(channel)) drawChat(); } catch {} };
  function drawChat() {
    drawStatus(); drawInlineDock(); paintUsagePill();
    if (isSubCh(channel)) { drawSubChat(); return; }
    const list = $('tc-messages'), chat = team().chat.filter(m => inChannel(m, channel) && !streamHolds(m)), busy = data.team?.busy;
    const key = channel + (busy && busy.channel === channel ? ':live' : ':idle') + ':' + chat.length + ':' + (chat.at(-1)?.id || '') + ':' + (editingMsgId || '') + ':' + chat.filter(m => m.kind === 'task').map(m => { const t = (data.tasks || []).find(x => x.id === m.taskId); return m.taskId + (t ? t.status + (t.ownerAgentId || '') + (t.activeAttemptId || '') + (t.revision || '') : '-'); }).join(',') + ':' + members().filter(m => !m.temporary && !isSubagent(m)).map(m => m.id + m.name).join(',') + ':' + [...new Set(chat.map(m => m.from))].map(f => { const s = String(f).startsWith('sub:') ? subs().find(x => 'sub:' + x.id === f) : null, mm = members().find(x => x.id === f); return f + speakerName(f) + (s ? s.parentId + memberName(s.parentId) : '') + (mm ? roleName(mm.roleId) : ''); }).join(',') + ':' + aiTaskSig(chat);
    const here = busy && busy.channel === channel;
    $('tc-busy').textContent = here ? `${busy.name} 正在输入…` : busy ? `${busy.name} 正在别的会话回复…` : '';
    $('tc-busy').hidden = !busy; $('tc-stop').hidden = !(here && composerHasContent()); syncSendBtn();
    { const ms = $('tc-mode'); if (ms && document.activeElement !== ms) ms.value = ['leader', 'best', 'all'].includes(team().mode) ? team().mode : 'leader'; }
    if (key === lastChatKey) return; lastChatKey = key;
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60, keepTop = list.scrollTop, lenKey = channel + ':' + chat.length, grew = lenKey !== lastChatLen; lastChatLen = lenKey; list.replaceChildren();
    if (!chat.length) {
      const empty = el('div', null, 'tc-chat-empty'), dm = channel.startsWith('dm:');
      empty.append(el('div', '💬', 'tc-chat-empty-icon'), el('div', dm ? '开始私聊' : '说说要团队做什么', 'tc-chat-empty-title'), el('div', dm ? '支持直接读写代码、运行命令、粘贴图片、输入 / 调用斜杠命令、输入 @ 引用文件与代码库。' : '支持成员直接调用工具改代码跑命令，也兼容 #任务 派单；输入 / 打开斜杠命令，输入 @ 选择成员或引用文件。'));
      list.append(empty);
    }
    const rtLast = new Map(); for (const x of chat) if (String(x.from).startsWith('ai:') && x.kind !== 'task') rtLast.set(x.from, x);
    let lastMemberMsgId = null; for (let i = chat.length - 1; i >= 0; i--) { if (chat[i].from !== 'user' && chat[i].from !== 'system' && chat[i].kind !== 'task') { lastMemberMsgId = chat[i].id; break; } }
    let prev = null, lastTgt = list; const folds = new Map(), plan = new Map();
    {
      let seg = [];
      const flush = live => {
        if (!seg.length) return;
        let fin = -1; if (!live) { for (let k = seg.length - 1; k >= 0; k--) { const x = seg[k]; if (x.from !== 'system' && x.kind !== 'task') { fin = k; break; } } }
        const rest = seg.filter((_, k) => k !== fin);
        if (rest.length && (live || fin >= 0)) { const st = { key: 'turn:' + (seg[0].id || seg[0].time), live, disc: 0, cmds: 0, tasks: 0, sys: 0 }; for (const x of rest) { if (x.kind === 'task') st.tasks++; else if (x.from === 'system') st.sys++; else { st.disc++; st.cmds += splitCmds(x.text).cmds.length; } } for (const x of rest) plan.set(x, st); }
        seg = [];
      };
      for (const x of chat) { if (x.from === 'user' || x.aiPeerIncoming) { flush(false); continue; } seg.push(x); }
      flush(!!(busy && busy.channel === channel));
    }
    const tgtOf = m => { const st = plan.get(m); if (!st) return list; let g = folds.get(st.key); if (!g) { const parts = []; if (st.disc) parts.push(st.disc + ' 条讨论'); if (st.cmds) parts.push('执行了 ' + st.cmds + ' 条命令'); if (st.tasks) parts.push(st.tasks + ' 个任务'); if (st.sys) parts.push(st.sys + ' 条记录'); g = foldBox((st.live ? '正在协作' : '协作过程') + (parts.length ? ' · ' + parts.join(' · ') : ''), st.key, st.live); folds.set(st.key, g); list.append(g.el); } return g.body; };
    const seen = seenMsgs.get(channel) || { ready: false, ids: new Set() }; seenMsgs.set(channel, seen);
    const fresh = m => { const k = m.id || (m.time + m.from); const n = seen.ready && !seen.ids.has(k); seen.ids.add(k); return n; };
    for (const m of chat) {
      const tgt = tgtOf(m); if (tgt !== lastTgt) { prev = null; lastTgt = tgt; }
      if (m.from === 'system') { const line = el('div', m.text, 'tc-sys' + (fresh(m) ? ' tc-new' : '')); if (m.to?.length) line.prepend(el('span', '🔒 ', 'tc-lock')); tgt.append(line); prev = null; continue; }
      const mine = m.from === 'user', isSub = String(m.from).startsWith('sub:'), isAiPeer = !!m.aiPeerIncoming || String(m.from).startsWith('ai:');
      const row = el('div', null, 'tc-msg ' + (mine ? 'mine' : 'member') + (isSub ? ' sub' : '') + (isAiPeer ? ' ai-peer' : '')), privKey = (m.to || []).join(',');
      const grouped = prev && prev.from === m.from && !!prev.aiPeerIncoming === !!m.aiPeerIncoming && (prev.to || []).join(',') === privKey && new Date(m.time) - new Date(prev.time) < 120000;
      if (grouped) row.classList.add('grouped'); if (fresh(m) && ![...streams.values()].some(x => x.done && x.memberId === m.from && x.channel === channel)) row.classList.add('tc-new');
      const side = el('div', null, 'tc-msg-side'); if (!grouped) side.append(avatar(m.from)); row.append(side);
      const col = el('div', null, 'tc-msg-col');
      if (!grouped) {
        const head = el('div', null, 'tc-msg-head'), nm = el('strong', isAiPeer ? (m.aiSender?.name || speakerName(m.from)) : speakerName(m.from));
        if (isSub) { const sid = String(m.from).slice(4); if (subs().some(x => x.id === sid)) { nm.className = 'tc-sub-link'; nm.title = '查看这个子代理的完整对话'; nm.onclick = () => openSub(sid); } }
        if (isAiPeer && m.aiSender?.sessionId) { nm.className = 'tc-sub-link'; nm.onclick = () => act('teamOpenPeerSession', { target: m.aiSender }).catch(() => {}); }
        head.append(nm);
        if (isAiPeer) { const rChip = el('button', `AI · ${m.aiSender?.surfaceLabel || '跨会话'} ↗`, 'tc-msg-role ai-peer'); rChip.type = 'button'; rChip.onclick = () => act('teamOpenPeerSession', { target: m.aiSender || m.from }).catch(() => {}); head.append(rChip); }
        else if (isSub) { const s = subs().find(x => 'sub:' + x.id === m.from); head.append(el('span', `${s ? memberName(s.parentId) : ''} 的子代理`, 'tc-msg-role sub')); }
        else { const member = members().find(x => x.id === m.from); if (member) head.append(el('span', roleName(member.roleId), 'tc-msg-role')); }
        if (m.to?.length) { const names = m.to.filter(x => x !== 'user').map(memberName); head.append(el('span', names.length ? `🔒 仅 ${names.join('、')} 可见` : '🔒 仅你可见', 'tc-priv')); }
        if (m.interject) head.append(el('span', '插话', 'tc-priv'));
        head.append(...tcReplyMeta(m,false));
        col.append(head);
      }
      if (m.taskCard && Array.isArray(m.taskCard.todos) && m.taskCard.todos.length) col.append(replyTaskCard(m.taskCard));
      else if (rtLast.get(m.from) === m) { const rc = aiTaskOf(m.from); if (rc) col.append(replyTaskCard(rc)); }
      if (editingMsgId === m.id && mine) {
        const edBox = el('div', null, 'tc-msg-editbox'), ta = el('textarea', null, 'tc-msg-editta'); ta.rows = 3; ta.value = String(m.text || '');
        const edActs = el('div', null, 'tc-msg-editacts'), bCancel = el('button', '取消', 'tc-ghost small'); bCancel.type = 'button'; bCancel.onclick = () => { editingMsgId = null; lastChatKey = ''; drawChat(); };
        const bSave = el('button', '重新发送', 'tc-primary small'); bSave.type = 'button'; bSave.onclick = async () => { const v = ta.value.trim(); if (!v) return; editingMsgId = null; await act('teamMsgAction', { op: 'edit', channel, messageId: m.id, text: v }, bSave).catch(() => {}); };
        edActs.append(bCancel, bSave); edBox.append(ta, edActs); col.append(edBox); setTimeout(() => ta.focus(), 0);
      } else if (m.kind === 'task') {
        const tRun = (data.tasks || []).find(t => t.id === m.taskId)?.status === 'running', card = taskCard(m); if (tRun) card.classList.add('is-running'); col.append(card);
      } else {
        const msgAtts = renderMsgAttachments(m.attachments); if (msgAtts) col.append(msgAtts);
        if (Array.isArray(m.trace) && m.trace.length) col.append(...traceWithExchanges(m.trace, 'tr:' + (m.id || m.time), false));
        const sp = splitCmds(m.text);
        if (sp.body.trim()) {
          if (isAiPeer && m.aiSender) {
            const surf = String(m.aiSender.surfaceLabel || 'AI').trim(), sn = String(m.aiSender.name || speakerName(m.from)).trim(), who = sn.startsWith(surf) ? sn : `${surf} · ${sn}`;
            const qc = el('div', null, 'tc-ai-quote-card'), qb = el('button', null, 'tc-ai-quote-btn'); qb.type = 'button'; qb.append(el('span', '来自 AI', 'tc-aiq-tag'), el('span', who, 'tc-aiq-who'), el('span', '↗', 'tc-aiq-arr'));
            qb.onclick = () => act('teamOpenPeerSession', { target: m.aiSender }).catch(() => {}); qc.append(qb); col.append(qc);
          }
          const b = bubble(sp.body); if (m.to?.length) b.classList.add('private'); col.append(b);
        }
        if (sp.cmds.length) { const fb = foldBox('执行了 ' + sp.cmds.length + ' 条命令', 'cmd:' + (m.id || m.time), false); for (const c of sp.cmds) { const r = el('div', null, 'tc-cmdline'); r.append(el('span', c.kind, 'tc-cmd'), el('span', c.rest, 'tc-cmdline-text')); fb.body.append(r); } col.append(fb.el); }
        const arts = renderArtifacts(m.artifacts); if (arts) col.append(arts);
        const rich = rxMessage(sp.body, m.attachments, m.artifacts); if (rich) col.append(rich);
        const chg = renderChangedFiles(m); if (chg) col.append(chg);
        const intr = renderInterruptedBar(m); if (intr) col.append(intr);
      }
      if (grouped && tcReplyMs(m) !== null) col.append(...tcReplyMeta(m,true));
      const actBar = renderMsgActions(m, m.id === lastMemberMsgId); if (actBar) col.append(actBar);
      row.append(col); tgt.append(row); prev = m;
    }
    drawStreams(); seen.ready = true;
    if (atBottom || (grew && chat.at(-1)?.from === 'user')) list.scrollTop = list.scrollHeight; else list.scrollTop = keepTop;
  }
  function drawSubChat() {
    const list = $('tc-messages'), sa = subOfCh(channel); if (!sa) return;
    const running = sa.status === 'running' || sa.status === 'queued';
    $('tc-busy').textContent = sa.status === 'running' ? `${sa.name} 正在工作…` : sa.status === 'queued' ? `${sa.name} 排队中…` : '';
    $('tc-busy').hidden = !running; $('tc-stop').hidden = !(running && composerHasContent()); syncSendBtn();
    const want = sa.id + ':' + sa.turns + ':' + sa.status, have = subFull.get(sa.id);
    if ((!have || have.key !== want) && subFetching !== want) { subFetching = want; api('teamSubView', { subId: sa.id }).then(r => { subFull.set(sa.id, { key: want, sub: r.sub }); }).catch(() => { subFull.set(sa.id, { key: want, sub: { ...sa, history: [] } }); }).finally(() => { subFetching = ''; lastChatKey = ''; if (channel === 'sub:' + sa.id) drawChat(); }); }
    const full = subFull.get(sa.id)?.sub, hist = full?.history || [], lv = sa.live;
    const key = 'sub:' + sa.id + ':' + (full ? subFull.get(sa.id).key : '-') + ':' + (lv ? lv.text.length + ':' + JSON.stringify(lv.trace.map(x => [x.k, x.running, x.done, (x.text || '').length, (x.output || '').length])) : '') + ':' + memberName(sa.parentId);
    if (key === lastChatKey) return; lastChatKey = key;
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60, keepTop = list.scrollTop; list.replaceChildren();
    list.append(el('div', `${memberName(sa.parentId)} 在 ${new Date(sa.createdAt || Date.now()).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })} 创建了子代理「${sa.name}」`, 'tc-sys'));
    if (!full) { list.append(el('div', '载入中…', 'tc-sys')); return; }
    const row = (from, mine, name, tag, parts, time) => {
      const r = el('div', null, 'tc-msg ' + (mine ? 'mine' : 'member') + (String(from).startsWith('sub:') ? ' sub' : '')), side = el('div', null, 'tc-msg-side'); side.append(avatar(from)); r.append(side);
      const col = el('div', null, 'tc-msg-col'), head = el('div', null, 'tc-msg-head'); head.append(el('strong', name));
      if (tag) head.append(el('span', tag, 'tc-msg-role' + (String(from).startsWith('sub:') ? ' sub' : '')));
      if (time) head.append(el('span', new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), 'tc-msg-time'));
      col.append(head, ...parts); r.append(col); list.append(r);
    };
    hist.forEach((h, i) => {
      if (h.role === 'sub') { const parts = []; if (Array.isArray(h.trace) && h.trace.length) parts.push(traceView(h.trace, 'subtr:' + sa.id + ':' + i, false)); parts.push(bubble(String(h.text || '（没有输出）'))); row('sub:' + sa.id, false, sa.name, '子代理', parts, h.at); }
      else if (h.role === 'user') { const parts = []; const ma = renderMsgAttachments(h.attachments); if (ma) parts.push(ma); parts.push(bubble(String(h.text || ''))); row('user', true, '我', '直接对子代理说', parts, h.at); }
      else row(sa.parentId, false, memberName(sa.parentId), i === 0 ? '交代任务' : '继续交代', [bubble(String(h.text || ''))], h.at);
    });
    if (lv) { const parts = []; if (lv.trace?.length) parts.push(traceView(lv.trace, 'sublive:' + sa.id + ':' + hist.length, true)); if (lv.text) parts.push(bubble(lv.text)); if (!parts.length) { const wait = el('div', '正在思考', 'tc-sys'); if (lv.at > 0) wait.append(' ', liveTime(lv.at, thinkSeconds)); parts.push(wait); } row('sub:' + sa.id, false, sa.name, '工作中', parts, lv.at); }
    else if (sa.status === 'queued') list.append(el('div', '排队中，等同时运行的子代理有空位…', 'tc-sys'));
    if (atBottom) list.scrollTop = list.scrollHeight; else list.scrollTop = keepTop;
  }

  // ---------- Markdown / 时长 / 折叠 / 流式输出 ----------
  function mdInline(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) {
      if (n.parentElement?.closest('code,pre,.tc-cmd')) continue;
      const t = n.nodeValue; if (!/[`*#\-\[!]|^\s*\d+\.|附件 /m.test(t)) continue;
      const frag = document.createDocumentFragment();
      const re = /(!\[([^\]]*)\]\(([^)\s]+)\))|(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\[[^\]\n]+\]\(((?:https?|file):[^)\s]+|[A-Za-z]:[\\/][^)\s]+)\))|(^|\n)(#{1,4}) ([^\n]*)|(^|\n)(\s*)([-*]|\d+\.) |(附件 )(file:\/\/\/[^\s：（]+|[a-zA-Z]:[\\/][^：（\n]+)(?=[：（])/g;
      let last = 0, m;
      while ((m = re.exec(t))) {
        frag.append(t.slice(last, m.index));
        if (m[1]) { const rawSrc = ocDecodePath(m[3]), imgWrap = el('span', null, 'tc-md-imgwrap'), img = document.createElement('img'); img.className = 'tc-md-img'; img.alt = m[2] || '图片'; if (/^https?:\/\//i.test(rawSrc)) img.src = rawSrc; else loadCollabImageInto(img, rawSrc); img.onclick = e => { e.stopPropagation(); openLightbox(rawSrc, m[2] || ocBaseName(rawSrc)); }; imgWrap.append(img); frag.append(imgWrap); }
        else if (m[4]) frag.append(el('code', m[4].slice(1, -1), 'tc-md-code'));
        else if (m[5]) frag.append(el('strong', m[5].slice(2, -2)));
        else if (m[6] && (/^file:/i.test(m[7]) || /^[A-Za-z]:[\\/]/.test(m[7]))) frag.append(ocFileChip(m[7], m[6].slice(1, m[6].indexOf(']'))));
        else if (m[6]) { const l = el('a', m[6].slice(1, m[6].indexOf(']')), 'tc-md-link'); l.href = m[7]; l.title = m[7]; l.target = '_blank'; l.rel = 'noopener noreferrer'; frag.append(l); }
        else if (m[15]) { frag.append(m[14]); frag.append(ocFileChip(m[15])); }
        else if (m[9]) { frag.append(m[8] || ''); frag.append(el('span', m[10], 'tc-md-h tc-md-h' + m[9].length)); }
        else { frag.append((m[11] || '') + (m[12] || '')); frag.append(el('span', /\d/.test(m[13]) ? m[13] + ' ' : '•  ', 'tc-md-li')); }
        last = re.lastIndex;
      }
      frag.append(t.slice(last)); n.replaceWith(frag);
    }
  }
  const openFolds = new Set(), shutFolds = new Set();
  function foldBox(label, key, running) {
    const turn = String(key).startsWith('turn:'), d = el('details', null, 'tc-fold' + (turn ? ' tc-fold-turn' : '') + (running ? ' running' : ''));
    d.open = turn ? !shutFolds.has(key) : (openFolds.has(key) || (!!running && !shutFolds.has(key)));
    d.addEventListener('toggle', () => { if (d.open) { openFolds.add(key); shutFolds.delete(key); } else { openFolds.delete(key); shutFolds.add(key); } });
    const sum = el('summary', null, 'tc-fold-sum'), chev = el('span', null, 'tc-fold-chev');
    chev.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4l4 4-4 4"/></svg>';
    const cnt = el('span', '', 'tc-fold-count'); sum.append(chev, el('span', label, 'tc-fold-label'), cnt); if (running) sum.append(el('span', '进行中', 'tc-fold-live'));
    const body = el('div', null, 'tc-fold-body'); d.append(sum, body); return { el: d, body, count: n => { cnt.textContent = n ? String(n) : ''; } };
  }
  const traceOpen = new Set(), traceShut = new Set();
  const toolShort = n => String(n || '').replace(/^ext__[^_]+__|^mcp_[^_]+_|^custom__/, '');
  const dshDur=ms=>{const total=Math.max(0,Math.floor((Number(ms)||0)/1000)),h=Math.floor(total/3600),m=Math.floor(total/60)%60,s=total%60;return (h>0?h+'小时':'')+(total>=60?m+'分':'')+s+'秒';};
  const secs=ms=>{const n=Math.max(0,Number(ms)||0);return n<1000?Math.round(n)+'毫秒':dshDur(n);};
  const turnDur=ms=>dshDur(Math.max(1000,Number(ms)||0));
  const tcFullTime=t=>{if(t===null||t===undefined||t===''||t===0)return '';const d=new Date(t);if(isNaN(d.getTime())||d.getTime()<=0)return '';const z=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+' '+z(d.getHours())+':'+z(d.getMinutes())+':'+z(d.getSeconds());};
  const tcReplyMs=m=>m&&typeof m.replyMs==='number'&&Number.isFinite(m.replyMs)&&m.replyMs>=0?m.replyMs:null;
  function tcReplyMeta(m,foot){const ms=tcReplyMs(m),full=tcFullTime(m&&m.time);if(ms===null){if(foot||!full)return [];const t=el('span',new Date(m.time).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),'tc-msg-time');t.title=full;return [t];}const d=el(foot?'div':'span','用时 '+turnDur(ms),foot?'tc-msg-dur tc-msg-foot':'tc-msg-dur tc-msg-dur-solo');if(full)d.title='完成于 '+full;if(!foot)d.style.marginLeft='auto';return [d];}
  const liveDur = ms => { const d = Math.max(0, Math.floor((Number(ms) || 0) / 100)), total = Math.floor(d / 10), h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60; return (h > 0 ? h + '小时' : '') + (total >= 60 ? m + '分' : '') + (total % 60) + '.' + (d % 10) + '秒'; };
  const thinkSeconds = ms => Math.max(0, Math.floor(ms / 1000)) + '秒';
  const liveEls = new Map(); let liveRaf = 0, liveLast = -1;
  function liveFrame(now) { liveRaf = 0; if (liveLast < 0 || now - liveLast >= 50) { liveLast = now; const t = Date.now(); for (const [e, format] of liveEls) { if (!e.isConnected) { liveEls.delete(e); continue; } const v = format(t - Number(e.dataset.liveStart)); if (e.textContent !== v) e.textContent = v; } } if (liveEls.size) liveRaf = requestAnimationFrame(liveFrame); }
  function liveTime(start, format = liveDur) { const e = el('span', format(Date.now() - start), 'tc-live-time'); e.dataset.liveStart = String(start); liveEls.set(e, format); if (!liveRaf) liveRaf = requestAnimationFrame(liveFrame); return e; }
  function liveTail(tail, state, items, start) {
    const thinking = state === '正在思考', last = items?.at(-1), since = thinking && last?.k === 'think' ? last.start : start, key = thinking + ':' + since;
    if (tail.dataset.clock === key) return; tail.dataset.clock = key;
    if (thinking) { tail.replaceChildren(); if (since > 0) tail.append(' ', liveTime(since, thinkSeconds)); }
    else tail.replaceChildren('，用时 ', liveTime(start), ' ···');
  }
  const phase = (e, period) => { e.style.setProperty('--tc-phase', (-(performance.now() % period)).toFixed(0) + 'ms'); return e; };
  function traceWithExchanges(trace, base, live) {
    const out = []; let grp = [], gi = 0;
    const flush = () => { if (grp.length) { out.push(traceView(grp, base + ':g' + (gi++), live)); grp = []; } };
    for (const it of trace || []) { if (it && it.k === 'ai_exchange' && it.markdown) { flush(); const b = bubble(it.markdown); b.classList.add('tc-ax-top-host'); out.push(b); } else grp.push(it); }
    flush(); return out;
  }
  function traceView(trace, base, live) {
    const wrap = el('div', null, 'tc-trace-list');
    trace.forEach((it, i) => {
      const key = base + '#' + i, running = live && (it.k === 'think' ? (it.live || (!it.done && i === trace.length - 1)) : it.running);
      const kindCls = it.k === 'subagent' ? 'subagent' : it.k === 'tool' ? 'tool' : 'think';
      const d = el('details', null, 'tc-trace ' + kindCls + (running ? ' running' : '') + (it.error || it.status === 'error' ? ' error' : ''));
      d.open = traceOpen.has(key) || (running && it.k === 'think' && !traceShut.has(key));
      d.addEventListener('toggle', () => { if (d.open) { traceOpen.add(key); traceShut.delete(key); } else { traceOpen.delete(key); traceShut.add(key); } });
      const sum = el('summary', null, 'tc-trace-sum'), chev = el('span', null, 'tc-trace-chev');
      chev.innerHTML = '<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4l4 4-4 4"/></svg>';
      const label = el('span', null, 'tc-trace-label');
      if (it.k === 'think') { if (running) { label.append('正在思考'); if (it.start > 0) label.append(' ', liveTime(it.start, thinkSeconds)); } else label.append(Number.isFinite(it.ms) ? '已思考 ' + thinkSeconds(it.ms) : '思考过程'); }
      else if (it.k === 'subagent') { label.append((running ? '正在并行探索 ' : it.status === 'error' ? '子代理失败 ' : '子代理已完成 ') + (it.name || '子代理')); if (running && it.start) label.append(' · ', liveTime(it.start)); else if (typeof it.ms === 'number') label.append(' · ' + secs(it.ms)); }
      else { label.append((running ? '正在调用 ' : it.error ? '调用出错 ' : '已调用 ') + toolShort(it.name)); if (running) { if (it.start) label.append(' · ', liveTime(it.start)); } else if (typeof it.ms === 'number') label.append(' · ' + secs(it.ms)); }
      if (running) phase(label, 1500);
      sum.append(chev, el('span', it.k === 'subagent' ? '⑂' : it.k === 'tool' ? '🔧' : '💭', 'tc-trace-ico'), label);
      const body = el('div', null, 'tc-trace-body');
      if (it.k === 'think') body.append(el('div', String(it.text || '').trim() || '…', 'tc-trace-text'));
      else if (it.k === 'subagent') { if (it.description) body.append(el('div', '任务：' + it.description, 'tc-trace-k')); body.append(el('pre', String(it.output || (running ? '正在运行…' : '（无输出）')), 'tc-trace-pre')); }
      else { body.append(el('div', '输入', 'tc-trace-k'), el('pre', it.input || '{}', 'tc-trace-pre')); if (!running) { body.append(el('div', it.error ? '错误' : '结果', 'tc-trace-k'), el('pre', String(it.output || '（无输出）'), 'tc-trace-pre')); } }
      d.append(sum, body); wrap.append(d);
    });
    return wrap;
  }

  const streams = new Map(), streamRows = new Map();
  const revealed = x => (x.shown || 0) >= String(x.text || '').length;
  function streamHolds(m) { for (const x of streams.values()) if (x.done && !revealed(x) && x.memberId === m.from && x.channel === (m.channel || 'group') && Date.parse(m.time) >= x.startedAt - 2000) return true; return false; }
  let revealRaf = 0;
  function revealTick(now) {
    revealRaf = 0; let more = false, changed = false, released = false;
    for (const x of streams.values()) {
      const len = String(x.text || '').length; if ((x.shown || 0) >= len) { x.tick = now; continue; }
      const dt = Math.min(100, Math.max(0, now - (x.tick || now))); x.tick = now; const back = len - (x.shown || 0);
      let rate = Math.max(40, back / 1.2); if (x.done) rate = Math.max(rate, back / 0.4);
      let n = Math.min(len, (x.shown || 0) + Math.max(dt ? rate * dt / 1000 : 0, 0));
      const code = String(x.text).charCodeAt(Math.floor(n) - 1); if (code >= 0xD800 && code <= 0xDBFF) n = Math.min(len, Math.floor(n) + 1);
      x.shown = n; changed = true; if (n < len) more = true; else if (x.done) released = true;
    }
    if (changed) drawStreamsSoon(); if (released) { lastChatKey = ''; drawChat(); } if (more) revealRaf = requestAnimationFrame(revealTick);
  }
  const revealSoon = () => { if (!revealRaf) revealRaf = requestAnimationFrame(revealTick); };
  function streamState(x) { const tr = x.trace || []; if (!tr.length && !String(x.text || '').length) return '正在思考'; for (let i = tr.length - 1; i >= 0; i--) { const t = tr[i]; if (t.k === 'subagent' && t.running) return '子代理探索中'; if (t.k === 'tool' && t.running) return '正在调用 ' + toolShort(t.name); } const last = tr.at(-1); if (last && last.k === 'think' && (last.live || !last.done) && !x.text) return '正在思考'; return '正在回复'; }
  function drawStreams() {
    const list = $('tc-messages'); if (!list) return; let box = list.querySelector(':scope > .tc-streams');
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80, chatNow = team().chat || [], now = Date.now();
    for (const [k, x] of streams) { if (!x.done) continue; const landed = chatNow.some(m => m.from === x.memberId && (m.channel || 'group') === x.channel && Date.parse(m.time) >= x.startedAt - 2000); if ((landed && revealed(x)) || now - x.doneAt > 8000) streams.delete(k); }
    const items = [...streams.entries()].filter(([, x]) => x.channel === channel);
    for (const [k, r] of streamRows) if (!items.some(([key]) => key === k)) { r.row.remove(); streamRows.delete(k); }
    if (!items.length) { box?.remove(); return; }
    if (!box) box = el('div', null, 'tc-streams'); if (list.lastElementChild !== box) list.append(box);
    for (const [k, x] of items) {
      let r = streamRows.get(k);
      if (!r || r.start !== x.startedAt) {
        r?.row.remove(); const row = el('div', null, 'tc-msg member tc-streaming tc-new'), side = el('div', null, 'tc-msg-side'); side.append(avatar(x.memberId));
        const col = el('div', null, 'tc-msg-col'), head = el('div', null, 'tc-msg-head'); head.append(el('strong', speakerName(x.memberId)));
        const status = el('div', null, 'tc-live-status'), stEl = el('span', '', 'tc-live-state'), tail = el('span', null, 'tc-live-tail'); status.append(stEl, tail); phase(status, 1500);
        const body = el('div', null, 'tc-stream-body'); col.append(head, status, body); row.append(side, col);
        r = { row, status, state: stEl, tail, body, start: x.startedAt, done: false }; streamRows.set(k, r);
      }
      if (x.done && !r.done && revealed(x)) { r.done = true; r.row.classList.add('tc-stream-done'); r.state.textContent = '已完成'; r.tail.replaceChildren('，用时 ' + turnDur(x.doneAt - x.startedAt)); const full = tcFullTime(x.doneAt); if (full) r.tail.title = '完成于 ' + full; }
      else if (!x.done) { const st = streamState(x); if (r.state.textContent !== st) r.state.textContent = st; liveTail(r.tail, st, x.trace, x.startedAt); }
      if (!x.done || !r.done) { const vis = String(x.text || '').slice(0, Math.floor(x.shown || 0)), sp = splitCmds(vis), parts = []; if (x.taskCard?.todos?.length) parts.push(replyTaskCard(x.taskCard)); if (x.trace?.length) parts.push(...traceWithExchanges(x.trace, 'st:' + x.memberId + '|' + x.channel, true)); if (sp.body.trim()) parts.push(phase(bubble(sp.body), 1000)); if (sp.cmds.length) parts.push(el('div', '执行了 ' + sp.cmds.length + ' 条命令', 'tc-stream-cmds')); r.body.replaceChildren(...parts); }
      if (r.row.parentNode !== box) box.append(r.row);
    }
    if (atBottom) list.scrollTop = list.scrollHeight;
  }
  let streamRaf = 0; const drawStreamsSoon = () => { if (streamRaf) return; streamRaf = requestAnimationFrame(() => { streamRaf = 0; drawStreams(); }); };
  const taskLives = new Map();
  function liveOfTask(tid) { const a = taskLives.get(tid), b = data?.team?.taskLive?.[tid]; if (!a) return b || null; if (!b) return a; return (b.at || 0) > (a.at || 0) ? b : a; }
  function taskLiveState(lv) { const it = lv.items || []; for (let i = it.length - 1; i >= 0; i--) if (it[i].k === 'tool' && it[i].running) return '正在调用 ' + toolShort(it[i].name); const last = it.at(-1); if (last && last.k === 'think' && !last.done) return '正在思考'; if (last && last.k === 'text') return '正在输出'; return it.length ? '正在执行' : '正在思考'; }
  function taskLiveBody(lv, tid, running) { const out = [], items = lv.items || []; let grp = [], gi = 0; const flush = () => { if (grp.length) out.push(traceView(grp, 'tl:' + tid + ':' + gi, running)); grp = []; }; items.forEach((x, i) => { if (x.k === 'text') { flush(); const sp = splitCmds(x.text); if (sp.body.trim()) out.push(running && i === items.length - 1 ? phase(bubble(sp.body), 1000) : bubble(sp.body)); if (sp.cmds.length) out.push(el('div', '执行了 ' + sp.cmds.length + ' 条命令', 'tc-stream-cmds')); } else { if (!grp.length) gi = i; grp.push(x); } }); flush(); return out; }
  function renderTaskLive(box) {
    const tid = box.dataset.taskId, lv = liveOfTask(tid), task = (data.tasks || []).find(t => t.id === tid); if (!lv) { box.replaceChildren(); box.hidden = true; return; }
    const running = !lv.done && (!task || task.status === 'running'); box.hidden = false; box.style.marginTop = '6px'; box.classList.toggle('running', running);
    if (running) { const status = el('div', null, 'tc-live-status'), tail = el('span', null, 'tc-live-tail'), st = taskLiveState(lv); liveTail(tail, st, lv.items, lv.startedAt || Date.now()); status.append(el('span', st, 'tc-live-state'), tail); phase(status, 1500); const body = el('div', null, 'tc-stream-body'); body.append(...taskLiveBody(lv, tid, true)); box.replaceChildren(status, body); return; }
    const n = (lv.items || []).filter(x => x.k === 'tool').length, dur = lv.doneAt && lv.startedAt ? turnDur(lv.doneAt - lv.startedAt) : '';
    const fb = foldBox('执行过程' + (n ? ' · ' + n + ' 次工具调用' : '') + (dur ? ' · 用时 ' + dur : '') + (lv.done && !lv.ok && lv.note ? ' · 未完成' : ''), 'tlive:' + tid, false);
    fb.body.append(...taskLiveBody(lv, tid, false)); if (lv.done && !lv.ok && lv.note) fb.body.append(el('div', lv.note, 'tc-sys')); box.replaceChildren(fb.el);
  }
  let taskLiveRaf = 0; const taskLiveDirty = new Set();
  function drawTaskLivesSoon(tid) { taskLiveDirty.add(tid); if (taskLiveRaf) return; taskLiveRaf = requestAnimationFrame(() => { taskLiveRaf = 0; const ids = [...taskLiveDirty]; taskLiveDirty.clear(); const list = $('tc-messages'), atBottom = list ? list.scrollHeight - list.scrollTop - list.clientHeight < 80 : false; for (const id of ids) for (const b of document.querySelectorAll('.tc-task-live[data-task-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]')) renderTaskLive(b); if (list && atBottom) list.scrollTop = list.scrollHeight; }); }

  function splitCmds(text) {
    const cmds = [], keep = [];
    for (const line of String(text ?? '').split(/\r?\n/)) { const m = line.match(/^\s*(#任务|#子代理|#结束|#跳过)\s*(.*)$/); if (m) cmds.push({ kind: m[1], rest: m[2] }); else keep.push(line); }
    return { body: keep.join('\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, ''), cmds };
  }
  function renderMdBlocks(seg, out) {
    const lines = String(seg ?? '').replace(/^\n+|\n+$/g, '').split('\n'); if (!lines.length || (lines.length === 1 && !lines[0])) return;
    let i = 0, plainBuf = [];
    const flushPlain = () => { if (!plainBuf.length) return; const txt = plainBuf.join('\n').replace(/^\n+|\n+$/g, ''); plainBuf = []; if (!txt) return; const b = bubblePlain(txt); mdInline(b); out.append(...b.childNodes); };
    const isTableSep = s => /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(s || '');
    const splitRow = s => { let r = String(s || '').trim(); if (r.startsWith('|')) r = r.slice(1); if (r.endsWith('|')) r = r.slice(0, -1); return r.split('|').map(c => c.trim()); };
    while (i < lines.length) {
      const ln = lines[i];
      if (/^\s*(?:---+|===+|\*\*\*+)\s*$/.test(ln)) { flushPlain(); out.append(el('hr', null, 'tc-md-hr')); i++; continue; }
      if (ln.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        flushPlain(); const tblWrap = el('div', null, 'tc-md-tablewrap'), tbl = el('table', null, 'tc-md-table'), thead = el('thead'), tbody = el('tbody');
        const heads = splitRow(ln), aligns = splitRow(lines[i + 1]).map(a => a.startsWith(':') && a.endsWith(':') ? 'center' : a.endsWith(':') ? 'right' : 'left'), htr = el('tr');
        heads.forEach((h, ci) => { const th = el('th'); th.dataset.align = aligns[ci] || 'left'; const tmp = bubblePlain(h); mdInline(tmp); th.append(...tmp.childNodes); htr.append(th); }); thead.append(htr); i += 2;
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { const cells = splitRow(lines[i]), tr = el('tr'); heads.forEach((_, ci) => { const td = el('td'); td.dataset.align = aligns[ci] || 'left'; const tmp = bubblePlain(cells[ci] || ''); mdInline(tmp); td.append(...tmp.childNodes); tr.append(td); }); tbody.append(tr); i++; }
        tbl.append(thead, tbody); tblWrap.append(tbl); out.append(tblWrap); continue;
      }
      if (/^\s*>\s?/.test(ln)) { flushPlain(); const qLines = []; while (i < lines.length && /^\s*>\s?/.test(lines[i])) { qLines.push(lines[i].replace(/^\s*>\s?/, '')); i++; } const bq = el('blockquote', null, 'tc-md-quote'), tmp = bubblePlain(qLines.join('\n')); mdInline(tmp); bq.append(...tmp.childNodes); out.append(bq); continue; }
      if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(ln)) { flushPlain(); const ul = el('div', null, 'tc-md-tasks'); while (i < lines.length && /^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])) { const m = lines[i].match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/), done = m[1].toLowerCase() === 'x', row = el('div', null, 'tc-md-task' + (done ? ' done' : '')), sp = el('span', null, 'tc-md-task-txt'), tmp = bubblePlain(m[2]); mdInline(tmp); sp.append(...tmp.childNodes); row.append(el('span', done ? '☑' : '☐', 'tc-md-task-box'), sp); ul.append(row); i++; } out.append(ul); continue; }
      plainBuf.push(ln); i++;
    }
    flushPlain();
  }
  function bubble(text) {
    const src = String(text ?? ''); if (!src.includes('```') && !/[`*#\-\[|>!]|^\s*\d+\./m.test(src)) return bubblePlain(src);
    const out = el('div', null, 'tc-bubble tc-md'), fence = /^```([^\n]*)\n([\s\S]*?)(?:^```[ \t]*$|(?![\s\S]))/gm; let last = 0, f;
    while ((f = fence.exec(src))) {
      renderMdBlocks(src.slice(last, f.index), out); const lang = f[1].trim(), code = f[2].replace(/\n$/, '');
      const box = el('div', null, 'tc-md-pre'), head = el('div', null, 'tc-md-pre-head'); head.append(el('span', lang || 'code'));
      const cp = el('button', '复制', 'tc-md-copy'); cp.type = 'button'; cp.onclick = () => { navigator.clipboard?.writeText(code); cp.textContent = '已复制'; setTimeout(() => cp.textContent = '复制', 1200); };
      head.append(cp); const pre = el('pre'); pre.append(el('code', code)); box.append(head, pre);
      if (/附件 [^\n]*[：:]\s*$/.test(src.slice(last, f.index))) { const det = el('details', null, 'tc-att-body'); det.append(el('summary', '文件内容 · ' + code.split('\n').length + ' 行'), box); out.append(det); } else out.append(box);
      last = fence.lastIndex; if (f[0] === '') fence.lastIndex++;
    }
    renderMdBlocks(src.slice(last), out); hydrateTcAiExchanges(out); return out;
  }
  function hydrateTcAiExchanges(mdRoot) {
    const JUMP_PRE = 'https://allde-ai-bus.local/jump', END_HREF = 'https://allde-ai-bus.local/end';
    for (const a of [...mdRoot.querySelectorAll('a')]) if (String(a.getAttribute('href') || '').startsWith(END_HREF) && !a.closest('blockquote')) { const p = a.parentElement; if (p && p.textContent.replace(/\u200b/g, '').trim() === '') p.dataset.tcAxEnd = '1'; }
    for (const bq of [...mdRoot.querySelectorAll(':scope > blockquote')]) {
      const firstA = bq.querySelector('a'), href = firstA ? String(firstA.getAttribute('href') || '') : ''; if (!href.startsWith(JUMP_PRE)) continue;
      let exId = '', phaseMode = 'full', target = '', surface = 'AI', name = '目标会话', isNew = false, waited = true, qFallback = '';
      try { const u = new URL(href); exId = u.searchParams.get('id') || ''; phaseMode = u.searchParams.get('phase') || 'full'; target = u.searchParams.get('target') || ''; surface = u.searchParams.get('surface') || 'AI'; name = u.searchParams.get('name') || target; isNew = u.searchParams.get('new') === '1'; waited = u.searchParams.get('waited') !== '0'; qFallback = u.searchParams.get('q') || ''; } catch { continue; }
      if (!target) continue;
      const clone = bq.cloneNode(true); clone.querySelector('a')?.remove(); const sentText = String(clone.textContent || '').trim() || qFallback;
      const replyNodes = []; let cur = bq.nextSibling;
      while (cur) { const nxt = cur.nextSibling; if (cur.nodeType === 1) { if (cur.dataset?.tcAxEnd === '1') { cur.remove(); break; } if (cur.tagName === 'BLOCKQUOTE' && String(cur.querySelector('a')?.getAttribute('href') || '').startsWith(JUMP_PRE)) break; const endIn = [...cur.querySelectorAll('a')].find(x => String(x.getAttribute('href') || '').startsWith(END_HREF)); if (endIn) { endIn.remove(); if (cur.textContent.replace(/\u200b/g, '').trim()) replyNodes.push(cur); else cur.remove(); break; } } replyNodes.push(cur); cur = nxt; }
      const who = name.startsWith(surface) ? name : `${surface} · ${name}`;
      const mkQuote = showWait => { const qWrap = el('div', null, 'tc-ai-exchange-quote'), qBtn = el('button', null, 'tc-ax-quote-btn'); qBtn.type = 'button'; const qTop = el('div', null, 'tc-ax-top'); qTop.append(el('span', '发往 AI', 'tc-aiq-tag'), el('span', who, 'tc-aiq-who')); if (isNew) qTop.append(el('span', '新建', 'tc-aiq-new')); qTop.append(el('span', '查看对话 ↗', 'tc-ax-hint')); qBtn.append(qTop); if (sentText) qBtn.append(el('div', sentText, 'tc-ax-sent')); if (showWait) qBtn.append(el('div', `正在等待「${name}」回复…`, 'tc-ax-wait')); qBtn.onclick = () => act('teamOpenPeerSession', { target }).catch(() => {}); qWrap.append(qBtn); return qWrap; };
      const mkReply = () => { const rWrap = el('div', null, 'tc-ai-exchange-reply'), spk = el('button', null, 'tc-ax-speaker'); spk.type = 'button'; spk.append(el('strong', name), el('span', `· ${surface}`, 'tc-ax-surf'), el('span', '↗', 'tc-aiq-arr')); spk.onclick = () => act('teamOpenPeerSession', { target }).catch(() => {}); const rBody = el('div', null, 'tc-ax-body'); for (const n of replyNodes) rBody.append(n); rWrap.append(spk, rBody); return rWrap; };
      if (phaseMode === 'sent') { const card = el('div', null, 'tc-ai-exchange-card ' + (waited ? 'is-sending' : 'is-settled')); if (exId) card.dataset.exchangeId = exId; card.append(mkQuote(waited)); bq.replaceWith(card); continue; }
      if (phaseMode === 'reply') { let prevEl = bq.previousElementSibling; while (prevEl && !prevEl.textContent.replace(/\u200b/g, '').trim()) { const rm = prevEl; prevEl = prevEl.previousElementSibling; rm.remove(); } if (exId && prevEl?.classList?.contains('tc-ai-exchange-card') && prevEl.dataset.exchangeId === exId && !prevEl.querySelector('.tc-ai-exchange-reply')) { prevEl.classList.remove('is-sending', 'is-settled'); prevEl.querySelector('.tc-ax-wait')?.remove(); prevEl.append(mkReply()); bq.remove(); continue; } }
      const card = el('div', null, 'tc-ai-exchange-card'); if (exId) card.dataset.exchangeId = exId; card.append(mkQuote(false), mkReply()); bq.replaceWith(card);
    }
    for (const left of [...mdRoot.querySelectorAll('[data-tc-ax-end="1"]')]) left.remove();
  }
  function bubblePlain(text) {
    const body = el('div', null, 'tc-bubble'), names = [...new Set([...agents().map(a => a.name), ...members().map(m => m.name)])].sort((a, b) => b.length - a.length);
    let rest = String(text).replace(/^(\s*)(#任务|#子代理)/gm, '$1\u0000$2');
    rest.split('\u0000').forEach((part, pi) => {
      let seg = part; if (pi > 0) { const m = seg.match(/^(#任务|#子代理)/); if (m) { body.append(el('span', m[1], 'tc-cmd')); seg = seg.slice(m[1].length); } }
      while (seg) { let idx = -1, hit = null; for (const n of names) { const i = seg.indexOf('@' + n); if (i >= 0 && (idx < 0 || i < idx)) { idx = i; hit = n; } } if (idx < 0) { body.append(seg); break; } body.append(seg.slice(0, idx), el('span', '@' + hit, 'tc-at')); seg = seg.slice(idx + hit.length + 1); }
    });
    return body;
  }

  function drawChatPage() {
    if (!data || page !== 'workbench' || layoutMode === 'canvas') return;
    if (channel === 'group' && team().groupHidden && threads().length) { channel = 't:' + threads()[0].id; remember(); lastChatKey = ''; }
    if (channel.startsWith('t:') && !threadOf(channel) && channel !== freshCh && team().groupHidden && threads().length) { channel = 't:' + threads()[0].id; remember(); lastChatKey = ''; }
    mirror(); drawConvs(); drawChatHead(); drawChat();
  }
  function autoGrow() { const input = $('tc-input'); input.style.height = 'auto'; input.style.height = Math.min(160, input.scrollHeight + 2) + 'px'; mirror(); }
  function mirror() {
    const input = $('tc-input'), box = $('tc-input-mirror'); if (!box) return; box.replaceChildren();
    const names = [...new Set([...agents().map(a => a.name), ...members().map(m => m.name), 'codebase', 'git', 'problems'])].sort((a, b) => b.length - a.length);
    let seg = input.value; const slashM = seg.match(/^(\/[a-zA-Z0-9_-]+)/); if (slashM) { box.append(el('span', slashM[1], 'tc-at-input')); seg = seg.slice(slashM[1].length); }
    while (seg) {
      let idx = -1, hit = null;
      for (const n of names) { const i = seg.indexOf('@' + n); if (i >= 0 && (idx < 0 || i < idx)) { idx = i; hit = '@' + n; } }
      const fm = seg.match(/(?:^|\s)(@[A-Za-z0-9_./\\-]+\.[A-Za-z0-9]{1,8})/); if (fm) { const fi = fm.index + (fm[0].length - fm[1].length); if (idx < 0 || fi < idx) { idx = fi; hit = fm[1]; } }
      if (idx < 0) { box.append(seg); break; }
      box.append(seg.slice(0, idx), el('span', hit, 'tc-at-input')); seg = seg.slice(idx + hit.length);
    }
    box.append('\u200b'); box.scrollTop = input.scrollTop;
  }

  let steerPref = 'steer', attachments = [];
  async function send(overrideSteer) {
    const input = $('tc-input'), rawText = input.value.trim(); if (!rawText && !attachments.length) return;
    if (/^\/tools\s*$/i.test(rawText) && !attachments.length) { input.value = ''; autoGrow(); syncSendBtn(); openToolsModal(); return; }
    const sendAtts = attachments.map(a => ({ id: a.id, name: a.name, path: a.path || '', mimeType: a.mimeType || '', kind: a.kind || (ocIsImg(a.path || a.name) || /^image\//i.test(a.mimeType || '') ? 'image' : a.binary ? 'binary' : 'text'), size: a.size || 0, binary: !!a.binary, text: a.text || '', dataUrl: a.dataUrl || '' }));
    let text = rawText;
    const textOnlyAtts = attachments.filter(a => !a.dataUrl && a.kind !== 'image');
    if (textOnlyAtts.length && !/^\/\w/.test(rawText)) {
      text = (text || '请看附件。') + '\n\n' + textOnlyAtts.map(a => { const head = a.path ? '附件 [' + ocBaseName(a.path).replace(/[\[\]]/g, '') + '](' + encodeURI('file:///' + a.path.replace(/\\/g, '/').replace(/^\/+/, '')).replace(/\(/g, '%28').replace(/\)/g, '%29') + ')' : '附件 ' + a.name; return a.binary || !a.text ? head + '（文件路径：' + (a.path || a.name) + '）' : head + '：\n```\n' + a.text + '\n```'; }).join('\n\n');
    }
    try {
      const modeNow = overrideSteer || steerPref;
      if (isSubCh(channel)) { const sa = subOfCh(channel); if (!sa) throw Error('子代理已删除'); await act('teamSubSend', { subId: sa.id, text: text || '请查看我发送的图片附件。', attachments: sendAtts }, $('tc-send')); }
      else await act('teamSend', { text, channel, attachments: sendAtts, steerMode: modeNow }, $('tc-send'));
      input.value = ''; attachments = []; drawAttach(); autoGrow(); syncSendBtn();
    } catch {}
  }

  // ---------- 文件附件胶囊 ----------
  const ocDecodePath = h => { h = String(h || '').trim(); if (/^file:\/\//i.test(h)) { h = h.replace(/^file:\/\/\/?/i, ''); try { h = decodeURIComponent(h); } catch {} if (/^[a-zA-Z]:/.test(h)) h = h[0].toUpperCase() + h.slice(1); } return h; };
  const ocBaseName = p => { const s = ocDecodePath(p).replace(/[\\/]+$/, ''); return s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1).replace(/:\d+(-\d+)?$/, '') || s; };
  const ocIsImg = p => /\.(png|jpe?g|gif|webp|bmp|ico|svg|avif)$/i.test(String(p || ''));
  const ocFileVectorSvg = p => {
    const s = String(p || '').toLowerCase();
    if (ocIsImg(s)) return '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="12" height="10" rx="1.5"/><circle cx="5.8" cy="6.4" r="1.1"/><path d="M2.5 12l3.4-3.4 2.4 2.4 2-2 3.2 3"/></svg>';
    if (/\.(csv|tsv|xlsx|xls)$/.test(s)) return '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><line x1="2" y1="6.2" x2="14" y2="6.2"/><line x1="2" y1="9.8" x2="14" y2="9.8"/><line x1="6.3" y1="2.5" x2="6.3" y2="13.5"/></svg>';
    if (/\.(js|mjs|cjs|ts|tsx|jsx|py|rs|go|java|c|h|cpp|cs|css|json|jsonc|yaml|yml|toml|sql|sh|ps1|vue|svelte)$/.test(s)) return '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><polyline points="5.2 4.5 2 8 5.2 11.5"/><polyline points="10.8 4.5 14 8 10.8 11.5"/><line x1="9.1" y1="3.2" x2="6.9" y2="12.8"/></svg>';
    return '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 2h6.2L13 5.3V13a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><polyline points="9.5 2 9.5 5.5 13 5.5"/></svg>';
  };
  const ocFileIcon = p => { const i = document.createElement('span'); i.className = 'tc-file-ic' + (ocIsImg(p) ? ' img' : ''); i.innerHTML = ocFileVectorSvg(p); return i; };
  const ocFileChip = (ref, label) => { const p = ocDecodePath(ref), a = document.createElement('a'); a.className = 'tc-md-link tc-file-chip'; a.setAttribute('href', p); a.title = p + '\n左键预览 · 中键在编辑器打开'; a.append(ocFileIcon(p)); const n = document.createElement('span'); n.className = 'tc-file-name'; n.textContent = label || ocBaseName(p); a.append(n); return a; };
  window.__ocDecodePath = ocDecodePath;
  const ocAttOf = it => { const ref = it?.path || it?.uri || (/^(file:\/\/|[a-zA-Z]:[\\/]|\/)/.test(String(it?.name || '')) ? it.name : ''); const p = ref ? ocDecodePath(ref) : ''; const isImg = it?.kind === 'image' || ocIsImg(p || it?.name) || /^image\//i.test(it?.mimeType || ''); return { name: String(it?.name || '上下文'), text: typeof it?.text === 'string' ? it.text : '', path: p, mimeType: it?.mimeType || '', kind: isImg ? 'image' : (it?.binary ? 'binary' : 'text'), binary: !!it?.binary || isImg, dataUrl: it?.dataUrl || '' }; };

  function composerHasContent() { return !!($('tc-input').value.trim() || attachments.length); }
  function stopReply() { act('teamStop', {}, $('tc-send')).catch(() => {}); }
  const ICON_SEND = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V3.5M3.8 7.5 8 3.3l4.2 4.2"/></svg>';
  const ICON_STOP = '<svg viewBox="0 0 16 16" width="16" height="16"><rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor"/></svg>';
  let sendMode = '';
  function syncSendBtn() {
    const b = $('tc-send'), sb = $('tc-steer-btn'), stopB = $('tc-stop'); if (!b) return;
    const busyHere = isSubCh(channel) ? ['running', 'queued'].includes(subOfCh(channel)?.status) : !!(data?.team?.busy && data.team.busy.channel === channel);
    const busyAny = isSubCh(channel) ? busyHere : !!data?.team?.busy;
    const has = composerHasContent(), mode = busyAny && !has ? 'stop' : 'send';
    if (sb) sb.hidden = !(busyHere && has);
    if (stopB) stopB.hidden = !(busyHere && has);
    b.classList.toggle('is-empty', !has && !busyAny); b.disabled = !has && !busyAny;
    const label = mode === 'stop' ? '停止回复' : (busyHere ? (steerPref === 'queue' ? '排队发送 (Enter)' : '插话发送 (Enter)') : '发送 (Enter)');
    b.title = label; b.setAttribute('aria-label', mode === 'stop' ? '停止' : '发送');
    if (mode === sendMode) return; sendMode = mode; b.innerHTML = mode === 'stop' ? ICON_STOP : ICON_SEND; b.classList.toggle('is-stop', mode === 'stop');
  }
  function steerMenu(anchor) {
    tcMenu(anchor, [
      { label: '成员回复期间发送方式', disabled: true },
      { label: '插话发送（下一工具步立即注入）', hint: 'steer', checked: steerPref === 'steer', run: () => { steerPref = 'steer'; syncSendBtn(); if (composerHasContent()) send('steer'); } },
      { label: '排队发送（本轮回复结束后继续）', hint: 'queue', checked: steerPref === 'queue', run: () => { steerPref = 'queue'; syncSendBtn(); if (composerHasContent()) send('queue'); } },
      '-',
      { label: '立即停止当前回复', run: () => stopReply() }
    ]);
  }
  function drawAttach() {
    const box = $('tc-attach-list'); if (!box) return; box.replaceChildren();
    attachments.forEach((a, i) => {
      const isImg = a.kind === 'image' || ocIsImg(a.path || a.name) || /^image\//i.test(a.mimeType || ''), image = !!(isImg && (a.dataUrl || a.path));
      const label = a.isPasted ? '粘贴的图像' : a.name || ocBaseName(a.path);
      const c = ocFileChip(a.path || a.fileName || (image && !ocIsImg(a.name) ? 'image.png' : a.name), label);
      c.classList.add('tc-attach-chip'); if (a.isPasted) c.classList.add('is-pasted');
      if (image) { c.removeAttribute('href'); c.classList.remove('tc-md-link'); c.tabIndex = 0; c.setAttribute('role', 'button'); const open = () => openLightbox(a.dataUrl || a.path, label, imageGroup(attachments)); c.onclick = e => { if (!e.target.closest('.tc-attach-x')) open(); }; }
      else if (!a.path) { c.removeAttribute('href'); c.classList.remove('tc-md-link'); }
      const x = el('button', null, 'tc-attach-x'); x.type = 'button'; x.title = '移除';
      x.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
      x.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); attachments.splice(i, 1); drawAttach(); syncSendBtn(); });
      c.prepend(x); box.append(c);
    });
  }
  const readAsDataUrl = file => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result || '')); fr.onerror = () => rej(fr.error || Error('读取失败')); fr.readAsDataURL(file); });
  async function addFiles(files, fromClipboard = false) {
    for (const f of files) {
      if (!f) continue;
      if (/^image\//i.test(f.type || '') || ocIsImg(f.name || '')) {
        if (f.size > 12 * 1024 * 1024) { notice((f.name || '图片') + ' 超过 12 MB', true); continue; }
        try { const dataUrl = await readAsDataUrl(f); const pasted = fromClipboard && (!f.name || /^image\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name)); attachments.push({ name: pasted ? '粘贴的图像' : f.name || '图像', isPasted: pasted, fileName: f.name || 'image.png', mimeType: f.type || 'image/png', kind: 'image', binary: true, size: f.size, dataUrl }); } catch { notice((f.name || '图片') + ' 读取失败', true); }
        continue;
      }
      if (f.size > 2 * 1024 * 1024) { notice(f.name + ' 超过 2 MB，建议用 @文件名', true); continue; }
      try { const t = await f.text(); if (/\u0000/.test(t.slice(0, 2000))) attachments.push({ name: f.name, mimeType: f.type || 'application/octet-stream', kind: 'binary', binary: true, size: f.size, dataUrl: await readAsDataUrl(f) }); else attachments.push({ name: f.name, mimeType: f.type || 'text/plain', kind: 'text', size: f.size, text: t }); } catch { notice(f.name + ' 读取失败', true); }
    }
    drawAttach(); syncSendBtn(); $('tc-input').focus();
  }
  setTimeout(() => {
    $('tc-attach')?.addEventListener('click', async e => {
      if (e.shiftKey) { $('tc-file').click(); return; }
      if (globalThis.__tcCtxOpen) { globalThis.__tcCtxOpen((a, i) => act(a, i), items => { for (const it of items || []) if (it && (typeof it.text === 'string' || it.path || it.dataUrl) && !attachments.some(a => a.name === it.name && a.path === (it.path || ''))) attachments.push(ocAttOf(it)); drawAttach(); syncSendBtn(); $('tc-input').focus(); }); return; }
      try { const r = await act('teamAttachContext', {}, e.currentTarget); for (const it of r?.items || []) if (it && (typeof it.text === 'string' || it.path || it.dataUrl) && !attachments.some(a => a.name === it.name && a.path === (it.path || ''))) attachments.push(ocAttOf(it)); drawAttach(); syncSendBtn(); $('tc-input').focus(); } catch {}
    });
    $('tc-file')?.addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
    $('tc-steer-btn')?.addEventListener('click', e => { e.stopPropagation(); steerMenu(e.currentTarget); });
    const inp = $('tc-input'); inp.addEventListener('input', syncSendBtn);
    inp.addEventListener('paste', e => { const fs = [...(e.clipboardData?.files || [])]; const files = fs.length ? fs : [...(e.clipboardData?.items || [])].filter(it => it.kind === 'file').map(it => it.getAsFile()).filter(Boolean); if (files.length) { e.preventDefault(); addFiles(files, true); } });
    const wrap = inp.closest('.tc-composer');
    wrap?.addEventListener('dragover', e => { e.preventDefault(); wrap.classList.add('drag'); });
    wrap?.addEventListener('dragleave', () => wrap.classList.remove('drag'));
    wrap?.addEventListener('drop', e => { e.preventDefault(); wrap.classList.remove('drag'); addFiles([...(e.dataTransfer?.files || [])]); });
    syncSendBtn();
  }, 0);

  // ---------- / 斜杠命令与 @ 提及补全 ----------
  let at = null, ctxSearchTimer = 0, ctxCachedFiles = [], ctxCachedQuery = '';
  const BUILTIN_SLASH = [
    { id: 'slash:compact', kind: 'slash', insert: '/compact ', name: '/compact', desc: '整理压缩当前会话早期上下文' },
    { id: 'slash:goal', kind: 'slash', insert: '/goal ', name: '/goal', desc: '查看或设定本会话固定目标' },
    { id: 'slash:tools', kind: 'slash', insert: '/tools', name: '/tools', desc: '打开本对话可用工具开关面板', runNow: () => openToolsModal() },
    { id: 'slash:clear', kind: 'slash', insert: '/clear', name: '/clear', desc: '清空当前对话记录', runNow: () => act('teamClearChat', { channel }).catch(() => {}) },
    { id: 'slash:commands', kind: 'slash', insert: '/commands', name: '/commands', desc: '查看项目自定义命令 (.allde/commands)', runNow: () => act('teamMoreCmd', { op: 'commands', channel }).catch(() => {}) },
    { id: 'slash:skills', kind: 'slash', insert: '/skills', name: '/skills', desc: '查看已加载技能 (SKILL.md)', runNow: () => act('teamMoreCmd', { op: 'skills', channel }).catch(() => {}) },
    { id: 'slash:memory', kind: 'slash', insert: '/memory', name: '/memory', desc: '打开项目记忆与说明文件', runNow: () => act('teamMoreCmd', { op: 'memory', channel }).catch(() => {}) }
  ];
  const BUILTIN_AT_CTX = [
    { id: 'ctx:codebase', kind: 'ctx', insert: '@codebase ', name: '@codebase', desc: '自动检索工作区相关代码片段' },
    { id: 'ctx:git', kind: 'ctx', insert: '@git ', name: '@git', desc: '附带当前 Git 分支、状态与最近提交' },
    { id: 'ctx:problems', kind: 'ctx', insert: '@problems ', name: '@problems', desc: '附带当前诊断报错与警告' }
  ];
  function popQuery() {
    const input = $('tc-input'), pos = input.selectionStart ?? 0, before = input.value.slice(0, pos);
    if (/^\/[a-zA-Z0-9_-]*$/.test(before)) return { mode: 'slash', start: 0, end: pos, q: before.slice(1).toLowerCase() };
    const i = before.lastIndexOf('@'); if (i < 0) return null;
    const q = before.slice(i + 1); if (/[\s@]/.test(q) || q.length > 48) return null;
    if (i > 0 && /[A-Za-z0-9_.]/.test(before[i - 1])) return null;
    return { mode: 'at', start: i, end: pos, q };
  }
  function closeAt() { at = null; clearTimeout(ctxSearchTimer); const p = $('tc-at-pop'); if (p) p.hidden = true; }
  function updateAt() {
    const hit = popQuery(); if (!hit) { closeAt(); return; }
    const q = hit.q.toLowerCase(); let list = [];
    if (hit.mode === 'slash') {
      const custom = (team().slashCommands || []).map(c => ({ id: 'slash:' + c.name, kind: 'slash', insert: '/' + c.name + ' ', name: '/' + c.name, desc: c.description || '自定义命令' }));
      const seen = new Set();
      for (const it of [...BUILTIN_SLASH, ...custom]) { if (seen.has(it.name)) continue; seen.add(it.name); if (!q || it.name.slice(1).toLowerCase().includes(q) || it.desc.toLowerCase().includes(q)) list.push(it); }
    } else {
      if (isGroupCh(channel)) for (const m of canvasMembers().filter(x => x.enabled)) if (!q || m.name.toLowerCase().includes(q) || roleName(m.roleId).toLowerCase().includes(q)) list.push({ id: 'mem:' + m.id, kind: 'member', memberId: m.id, insert: '@' + m.name + ' ', name: m.name, desc: m.kind === 'api' ? roleName(m.roleId) : '外部 MCP' });
      for (const c of BUILTIN_AT_CTX) if (!q || c.name.slice(1).includes(q) || c.desc.toLowerCase().includes(q)) list.push(c);
      for (const f of ctxCachedFiles) if (!q || f.relPath.toLowerCase().includes(q) || f.name.toLowerCase().includes(q)) list.push({ id: 'file:' + f.relPath, kind: 'file', insert: '@' + f.relPath + ' ', name: f.name, desc: f.relPath, path: f.path });
      if (q !== ctxCachedQuery) { clearTimeout(ctxSearchTimer); ctxSearchTimer = setTimeout(() => { ctxCachedQuery = q; api('teamCtxSearch', { query: q, channel }).then(r => { if (Array.isArray(r?.files)) { ctxCachedFiles = r.files; if (at && at.mode === 'at') updateAt(); } }).catch(() => {}); }, 120); }
    }
    if (!list.length) { closeAt(); return; }
    const prevId = at?.list?.[at.index]?.id, keep = Math.max(0, list.findIndex(x => x.id === prevId));
    at = { ...hit, list: list.slice(0, 24), index: keep }; drawAt();
  }
  function drawAt() {
    const pop = $('tc-at-pop'); pop.replaceChildren();
    pop.append(el('div', at.mode === 'slash' ? '斜杠命令（↑↓ 选择，Enter 执行/补全）' : (isGroupCh(channel) ? '选择 @ 成员 或 引用上下文 / 文件' : '引用上下文或工作区文件'), 'tc-at-head'));
    at.list.forEach((it, i) => {
      const row = el('div', null, 'tc-at-item' + (i === at.index ? ' active' : '')); row.setAttribute('role', 'option');
      if (it.kind === 'member') row.append(avatar(it.memberId, true));
      else if (it.kind === 'file') row.append(ocFileIcon(it.path || it.name));
      else row.append(el('span', it.kind === 'slash' ? '⌘' : '#', 'tc-at-ic'));
      row.append(el('span', it.name, 'tc-at-name'), el('span', it.desc || '', 'tc-at-role'));
      row.addEventListener('mousedown', e => { e.preventDefault(); pickAt(i); });
      row.addEventListener('mouseenter', () => { if (!at) return; at.index = i; [...pop.querySelectorAll('.tc-at-item')].forEach((r, k) => r.classList.toggle('active', k === i)); });
      pop.append(row);
    });
    pop.hidden = false; pop.querySelector('.tc-at-item.active')?.scrollIntoView({ block: 'nearest' });
  }
  function pickAt(i) {
    if (!at) return; const it = at.list[i]; if (!it) return; const input = $('tc-input');
    if (it.runNow) { input.value = input.value.slice(0, at.start) + input.value.slice(at.end); closeAt(); autoGrow(); syncSendBtn(); it.runNow(); return; }
    const text = it.insert || ((it.kind === 'slash' ? '' : '@') + it.name + ' ');
    input.value = input.value.slice(0, at.start) + text + input.value.slice(at.end);
    const pos = at.start + text.length; closeAt(); input.focus(); input.selectionStart = input.selectionEnd = pos; autoGrow(); syncSendBtn();
  }
  $('tc-send').onclick = () => { if (composerHasContent()) send(); else if (data?.team?.busy || isSubCh(channel)) stopReply(); };
  $('tc-input').addEventListener('input', () => { autoGrow(); updateAt(); });
  $('tc-input').addEventListener('click', updateAt);
  $('tc-input').addEventListener('scroll', () => { $('tc-input-mirror').scrollTop = $('tc-input').scrollTop; });
  $('tc-input').addEventListener('blur', () => setTimeout(closeAt, 120));
  $('tc-input').addEventListener('keydown', event => {
    if (at && !event.isComposing) {
      if (event.key === 'ArrowDown') { event.preventDefault(); at.index = (at.index + 1) % at.list.length; drawAt(); return; }
      if (event.key === 'ArrowUp') { event.preventDefault(); at.index = (at.index - 1 + at.list.length) % at.list.length; drawAt(); return; }
      if ((event.key === 'Enter' && !event.ctrlKey && !event.metaKey) || event.key === 'Tab') { event.preventDefault(); pickAt(at.index); return; }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeAt(); return; }
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) { event.preventDefault(); closeAt(); if (composerHasContent()) send(); else if (data?.team?.busy) stopReply(); }
  });
  $('tc-stop').onclick = stopReply;
  $('tc-rules').onclick = () => { const box = $('tc-rules-box'); box.hidden = !box.hidden; if (!box.hidden) { $('tc-rules-text').value = team().rules || ''; $('tc-rules-text').focus(); } };
  $('tc-rules-cancel').onclick = () => { $('tc-rules-box').hidden = true; };
  $('tc-rules-save').onclick = () => act('teamRules', { rules: $('tc-rules-text').value }, $('tc-rules-save')).then(() => { $('tc-rules-box').hidden = true; }).catch(() => {});

  // 协作模式精简为 3 种（默认：组长协调）
  (() => {
    const anchor = $('tc-rules'); if (!anchor || $('tc-mode')) return;
    const sel = document.createElement('select'); sel.id = 'tc-mode'; sel.title = '群聊里不 @ 人时谁来回复'; sel.className = (anchor.className || '') + ' tc-mode-sel';
    for (const [v, t] of [['leader', '组长协调'], ['best', '多员竞优'], ['all', '全员发言']]) { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.append(o); }
    sel.value = 'leader';
    sel.onchange = () => act('teamMode', { mode: sel.value }, sel).catch(() => { sel.value = ['leader', 'best', 'all'].includes(team().mode) ? team().mode : 'leader'; });
    anchor.parentNode.insertBefore(sel, anchor);
  })();
  (() => {
    const anchor = $('tc-rules'); if (!anchor || $('tc-review-req')) return;
    const lab = document.createElement('label'); lab.className = 'tc-check tc-review-sw'; lab.title = '开启：后台协作任务做完先进「待验收」，你点验收通过才算完成。';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = 'tc-review-req';
    const sp = document.createElement('span'); sp.textContent = '完成先验收'; lab.append(cb, sp);
    cb.checked = data?.nativeTaskReviewRequired === true;
    cb.onchange = () => { const want = cb.checked; act('setNativeTaskReviewRequired', { required: want, expected_version: Number(data?.nativeTaskReviewVersion) || 0 }, cb).catch(() => { cb.checked = data?.nativeTaskReviewRequired === true; }); };
    anchor.parentNode.insertBefore(lab, anchor);
  })();

  // ---------- 团队切换、新建与团队设置 ----------
  const teamList = () => data?.teams || [];
  const curTeam = () => teamList().find(t => t.id === data?.workspaceId);
  function drawTeamPick() {
    const ws = $('workspace'); if (!ws) return;
    const list = teamList(), sig = JSON.stringify([list.map(t => [t.id, t.name]), data.workspaceId]);
    if (ws.dataset.sig !== sig || !ws.options.length) {
      ws.replaceChildren(...list.map(t => option(t.id, t.name)), (() => { const s = option('', '──────────'); s.disabled = true; return s; })(), option('__tc_new', '＋ 新建团队…'));
      ws.dataset.sig = sig;
    }
    if (ws.value !== data.workspaceId) ws.value = data.workspaceId;
    ws.title = '切换团队（当前：' + (curTeam()?.name || '') + '）';
    if (teamPop) drawTeamPop();
  }
  function closeTeamPop() { if (teamPop) { teamPop.remove(); teamPop = null; } $('tc-team-gear')?.setAttribute('aria-expanded', 'false'); }
  function drawTeamPop() {
    const cur = curTeam(); if (!cur) { closeTeamPop(); return; }
    const old = teamPop?.querySelector('input'), keep = old && document.activeElement === old ? old.value : null;
    const pop = teamPop || el('div', null, 'tc-teampop'); pop.replaceChildren(); pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '团队设置');
    pop.append(el('div', '团队设置', 'tc-teampop-head'));
    const nameRow = el('label', null, 'tc-teampop-row'); nameRow.append(el('span', '名称', 'tc-teampop-lbl'));
    const inp = el('input'); inp.maxLength = 60; inp.value = keep ?? cur.name; inp.placeholder = '团队名称';
    let sent = cur.name; const saveName = () => { const v = inp.value.trim(); if (!v) { inp.value = cur.name; return; } if (v !== sent) { sent = v; act('teamRename', { teamId: cur.id, name: v }).catch(() => {}); } };
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); saveName(); inp.blur(); } if (e.key === 'Escape') { inp.value = cur.name; inp.blur(); } };
    inp.onblur = saveName; nameRow.append(inp); pop.append(nameRow);
    pop.append(el('div', '工作区在每个对话的输入框下方单独选。', 'tc-teampop-note'));
    const foot = el('div', null, 'tc-teampop-foot');
    const del = el('button', teamList().length < 2 ? '删除团队（至少留一个）' : '删除团队', 'tc-ghost tc-danger'); del.type = 'button'; del.disabled = teamList().length < 2;
    del.onclick = () => { closeTeamPop(); act('teamRemove', { teamId: cur.id }).catch(() => {}); };
    const nb = el('button', '＋ 新建团队', 'tc-ghost'); nb.type = 'button'; nb.onclick = () => { closeTeamPop(); act('teamCreate', {}, nb).catch(() => {}); };
    foot.append(nb, el('span', null, 'tc-grow'), del); pop.append(foot);
    if (!teamPop) {
      teamPop = pop; document.body.append(pop);
      const g = ($('tc-team-gear') || $('workspace')).getBoundingClientRect();
      pop.style.top = Math.round(g.bottom + 6) + 'px';
      pop.style.left = Math.max(8, Math.round(Math.min(g.left - 8, window.innerWidth - pop.offsetWidth - 8))) + 'px';
    }
    if (keep !== null) inp.focus();
  }
  $('workspace').onchange = () => {
    const v = $('workspace').value;
    if (v === '__tc_new') { $('workspace').value = data.workspaceId; closeTeamPop(); act('teamCreate', {}, $('workspace')).catch(() => {}); return; }
    if (v && v !== data.workspaceId) { closeTeamPop(); act('selectWorkspace', { workspaceId: v }).catch(() => { $('workspace').value = data.workspaceId; }); }
  };
  $('add-workspace')?.addEventListener('click', () => { closeTeamPop(); act('teamCreate', {}, $('add-workspace')).catch(() => {}); });
  $('tc-team-gear')?.addEventListener('click', e => {
    e.stopPropagation();
    if (teamPop) { closeTeamPop(); return; }
    drawTeamPop(); $('tc-team-gear').setAttribute('aria-expanded', 'true'); teamPop?.querySelector('input')?.focus();
  });
  document.addEventListener('pointerdown', e => { if (teamPop && !e.target.closest('.tc-teampop,#tc-team-gear')) closeTeamPop(); }, true);

  {
    const head = document.querySelector('#page-chat .tc-convs-head');
    if (head && !$('tc-conv-new')) {
      head.replaceChildren(el('span', '对话', 'tc-convs-title'));
      const nb = el('button', null, 'tc-conv-newbtn'); nb.id = 'tc-conv-new'; nb.type = 'button'; nb.title = '新对话';
      nb.append(el('span', null, 'tc-conv-newico'), el('span', '新对话')); nb.onclick = () => newConv(nb); head.append(nb);
    }
  }
  $('refresh').onclick = () => act('refresh', {}, $('refresh')).catch(() => {});

  // ---------- 渲染主入口 ----------
  function render(value) {
    const previous = data;
    data = value;
    if (previous && previous.workspaceId !== data.workspaceId) {
      wEdits = {}; closeWidgetPop(); lastChatKey = ''; lastConvKey = ''; lastStageSig = ''; channel = 'group'; closeEditor(false);
    }
    applyEdits();
    if (!previous || previous.workspaceId !== data.workspaceId) {
      const v = views[data.workspaceId];
      if (v && Number.isFinite(v.k) && Number.isFinite(v.x) && Number.isFinite(v.y)) { stage?.setView(v); needFitWs = null; }
      else needFitWs = data.workspaceId;
      remember();
    }
    $('collaboration-content').hidden = false;
    { const rv = $('tc-review-req'); if (rv && document.activeElement !== rv) rv.checked = data.nativeTaskReviewRequired === true; }
    drawTeamPick();
    if (data.staff?.error) notice(data.staff.error, true);
    applyLayoutUi();
    drawCanvas();
    if (needFitWs && needFitWs === data.workspaceId && page === 'workbench' && layoutMode !== 'chat' && $('tc-scroll')?.clientWidth > 0) {
      needFitWs = null;
      stage?.fitView();
    }
    if (editing && !$('tc-form').hidden) {
      const found = members().find(m => m.id === editing.id);
      if (found) { editing = found; syncEditorHeader(); drawSubList(); } else closeEditor(false);
    }
    drawMembers();
    drawChatPage();
    updateTabDot();
  }

  // ---------- 消息接收 ----------
  window.addEventListener('message', event => {
    const message = event.data; if (!message || typeof message !== 'object') return;
    if (message.type === 'selectChannel' && message.channel) { openChat(String(message.channel)); return; }
    if (message.type === 'state') { const sig = JSON.stringify(message.value); if (sig === lastStateSig) return; lastStateSig = sig; render(message.value); return; }
    if (message.type === 'usage' && message.channel && message.usage) { liveUsageMap.set(message.channel, message.usage); if (message.channel === channel) paintUsagePill(); return; }
    if (message.type === 'stream') {
      const k = message.memberId + '|' + message.channel, prev = streams.get(k);
      if (message.done) { if (prev && !prev.done) { prev.done = true; prev.doneAt = Date.now(); setTimeout(drawStreams, 4100); } }
      else { const startedAt = Number(message.startedAt) || (prev && !prev.done ? prev.startedAt : Date.now()); const same = prev && !prev.done && prev.startedAt === startedAt; streams.set(k, { memberId: message.memberId, channel: message.channel, text: message.text || '', trace: Array.isArray(message.trace) ? message.trace : [], taskCard: message.taskCard || prev?.taskCard || null, startedAt, shown: same ? Math.min(prev.shown || 0, String(message.text || '').length) : 0, tick: same ? prev.tick : 0 }); }
      revealSoon(); drawStreamsSoon(); return;
    }
    if (message.type === 'taskLive' && message.taskId && message.live) { taskLives.set(message.taskId, message.live); if (taskLives.size > 120) taskLives.delete(taskLives.keys().next().value); drawTaskLivesSoon(message.taskId); return; }
    if (message.type === 'error') { notice(message.message, true); return; }
    if (message.type === 'result') { const entry = pending.get(message.id); if (!entry) return; pending.delete(message.id); if (message.error) entry.reject(Error(message.error)); else entry.resolve(message.value); }
  });

  // 语音听写 & 在 Chat 打开
  (() => {
    const ocCap = (id, ok, tip) => { const b = $(id); if (!b) return; if (b.dataset.ocTitle === undefined) b.dataset.ocTitle = b.title || ''; b.classList.toggle('oc-unavailable', !ok); b.setAttribute('aria-disabled', String(!ok)); b.title = ok ? b.dataset.ocTitle : (tip || '不可用'); };
    if (window.__ALLDE_BOOT__?.state?.teamCaps) { const c = window.__ALLDE_BOOT__.state.teamCaps; ocCap('tc-voice', c.voice !== false, c.voiceTip); }
    window.addEventListener('message', event => { const m = event.data; if (m?.type === 'state' && m.value?.teamCaps) ocCap('tc-voice', m.value.teamCaps.voice !== false, m.value.teamCaps.voiceTip); });
    const vb = $('tc-voice'); let vRec = false, vBusy = false;
    const vPaint = st => { if (!vb) return; vb.classList.toggle('on', st === 'rec'); vb.classList.toggle('busy', st === 'busy'); vb.setAttribute('aria-pressed', String(st === 'rec')); vb.title = st === 'rec' ? '正在听… 再点一次结束并转成文字' : st === 'busy' ? '正在识别…' : '语音输入（右键：麦克风 / 识别语言）'; vb.dataset.ocTitle = vb.title; };
    vPaint('idle');
    const vInsert = t => { const ta = $('tc-input'); if (!ta || !t) return; const a0 = ta.selectionStart ?? ta.value.length, b0 = ta.selectionEnd ?? a0, pre = ta.value.slice(0, a0), post = ta.value.slice(b0), sep = pre && !/\s$/.test(pre) && /[A-Za-z0-9]$/.test(pre) && /^[A-Za-z0-9]/.test(t) ? ' ' : ''; ta.value = pre + sep + t + post; const p = (pre + sep + t).length; ta.focus(); try { ta.setSelectionRange(p, p); } catch {} ta.dispatchEvent(new Event('input', { bubbles: true })); };
    vb?.addEventListener('click', async e => { e.preventDefault(); e.stopPropagation(); if (vBusy) return; vBusy = true; try { if (!vRec) { const r = await act('teamVoice', { op: 'start' }); vRec = !!r?.recording; vPaint(vRec ? 'rec' : 'idle'); } else { vPaint('busy'); const r = await act('teamVoice', { op: 'stop' }); vRec = false; vPaint('idle'); if (r?.text) vInsert(r.text); } } catch { vRec = false; vPaint('idle'); } finally { vBusy = false; } });
    vb?.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); act('teamVoiceMenu', { x: e.clientX, y: e.clientY }).catch(() => {}); });
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && vRec && !vBusy) { vRec = false; vPaint('idle'); act('teamVoice', { op: 'cancel' }).catch(() => {}); } });
    $('tc-popout')?.addEventListener('click', e => { act('teamOpenChat', { text: $('tc-input')?.value || '' }, e.currentTarget).catch(() => {}); });
  })();

  if (window.__ALLDE_BOOT__?.state) { try { lastStateSig = JSON.stringify(window.__ALLDE_BOOT__.state); render(window.__ALLDE_BOOT__.state); } catch {} }
  vscode.postMessage({ type: 'ready' });
})();

/* ---------- 活动页（顶栏「活动」）：事件驱动接收 canvasState，仅在浏览网页标签截图时按需轮询 ---------- */
(() => {
  'use strict';
  const vs = window.__ocVs; if (!vs) return;
  const $ = id => document.getElementById(id);
  const CV = window.__ocCanvas; if (!CV) return;
  const PALETTE = ['#4f8cff', '#22b8a6', '#f0a030', '#e0607e', '#9b7bf2', '#4cbb5e', '#e07a3c', '#3fa7d6'];
  const TOOL_CN = { duty_wait: '值守', duty_report: '交任务', duty_leave: '下班', apply_patch: '改文件', write_file: '写文件', edit_file: '改文件', read_files: '读文件', read_file: '读文件', run_command: '跑命令', get_command_output: '看命令输出', search_files: '搜索', codebase_search: '代码检索', find_files: '找文件', list_directory: '看目录', set_todos: '任务卡', update_plan: '任务卡', report_progress: '报告进度', bridge_ask_user: '向你提问', browser_open: '打开网页', browser_close: '关闭标签', browser_list: '查看内置浏览器', browser_screenshot: '网页截图', see_now: '看屏幕' };
  const saved = (() => { try { return JSON.parse(localStorage.getItem('oc.cv.ui') || '{}') || {}; } catch { return {}; } })();
  let snap = null, seq = 0, browserPoll = null;
  let rtab = saved.rtab === 'changes' ? 'changes' : 'timeline', afilter = ['fail', 'running'].includes(saved.afilter) ? saved.afilter : null, aiFilter = null, asearch = '', collabSub = null;
  const pending = new Map();
  const persistUi = () => { try { localStorage.setItem('oc.cv.ui', JSON.stringify({ rtab: rtab.startsWith('br:') ? 'timeline' : rtab, afilter })); } catch {} };

  const ocFileHref = a => { const h = String(a?.getAttribute?.('href') || '').trim(); if (!h) return ''; if (/^file:\/\//i.test(h) || /^[a-zA-Z]:[\\/]/.test(h) || /^\\\\/.test(h)) return h; if (/^\/[^/]/.test(h) && !/^\/\//.test(h)) return h; return ''; };
  document.addEventListener('click', ev => { if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return; if (ev.target.closest?.('.tc-attach-x')) return; const a = ev.target.closest?.('a.tc-md-link'); const h = ocFileHref(a); if (!h) return; ev.preventDefault(); ev.stopPropagation(); const decode = window.__ocDecodePath || (x => x); const section = a.closest('[data-preview-group],.tc-bubble,#tc-attach-list,.tc-md'); const list = section ? Array.from(section.querySelectorAll('a.tc-md-link'), node => ocFileHref(node)).filter(Boolean).map(decode) : [decode(h)]; call('previewFile', { path: decode(h), list }).catch(() => {}); }, true);
  document.addEventListener('mousedown', ev => { if (ev.button === 1 && ocFileHref(ev.target.closest?.('a.tc-md-link'))) ev.preventDefault(); }, true);
  document.addEventListener('auxclick', ev => { if (ev.button !== 1) return; if (ev.target.closest?.('.tc-attach-x')) return; const h = ocFileHref(ev.target.closest?.('a.tc-md-link')); if (!h) return; ev.preventDefault(); ev.stopPropagation(); call('openFile', { path: (window.__ocDecodePath || (x => x))(h) }).catch(() => {}); }, true);
  function call(action, input = {}) { return new Promise((resolve, reject) => { const id = 'cv_' + (++seq); pending.set(id, { resolve, reject }); vs.postMessage({ type: 'canvas', id, action, input }); setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout')); } }, 60000); }); }
  window.addEventListener('message', event => {
    const m = event.data; if (!m || typeof m !== 'object') return;
    if (m.type === 'canvasResult') { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); if (m.error) p.reject(new Error(m.error)); else p.resolve(m.value); return; }
    if (m.type === 'canvasState' && m.value) { applySnap(m.value); }
  });
  function applySnap(v) {
    if (!v) return;
    snap = v; window.__ocCvSnap = v;
    renderHeader(); renderActBadge(); renderRight();
    try { window.__ocCollabRedrawChat?.(); } catch {}
  }
  function syncBrowserPoll() {
    const need = !$('page-activity')?.hidden && rtab.startsWith('br:') && document.visibilityState === 'visible';
    if (need && !browserPoll) {
      browserPoll = setInterval(() => {
        if ($('page-activity')?.hidden || !rtab.startsWith('br:') || document.visibilityState !== 'visible') { syncBrowserPoll(); return; }
        call('snapshot', { wantBrowser: true }).then(applySnap).catch(() => {});
      }, 3000);
    } else if (!need && browserPoll) {
      clearInterval(browserPoll); browserPoll = null;
    }
  }

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; return n; };
  const colorOf = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; };
  const initial = n => ([...String(n || '?').replace(/^[^\p{L}\p{N}]+/u, '')][0] || '?');
  const av = (ai, lg) => { const a = el('span', 'cv-av' + (lg ? ' lg' : ''), initial(ai?.name)); a.style.background = colorOf(ai?.key || ai?.name); a.title = ai?.name || ''; return a; };
  const hms = t => { try { return new Date(t).toLocaleTimeString('zh-CN', { hour12: false }); } catch { return ''; } };
  const ago = t => { if (!t) return ''; const s = Math.max(0, Math.round(((snap?.now || Date.now()) - t) / 1000)); return s < 60 ? s + ' 秒前' : s < 3600 ? Math.round(s / 60) + ' 分钟前' : s < 86400 ? Math.round(s / 3600) + ' 小时前' : Math.round(s / 86400) + ' 天前'; };
  const isSubAi = a => !!a && (a.subagent === true || a.isSubagent === true || !!a.parentId || !!a.parentID || !!a.parent || !!a.parentSessionId || a.kind === 'subagent');
  const ais = () => (snap?.ais || []).filter(a => !isSubAi(a) && !a.duty);
  const aiByKey = k => ais().find(a => a.key === k);
  const projName = id => snap?.projects?.find(p => p.id === id)?.name || '没在项目里';

  function renderHeader() {
    const all = ais(), online = all.filter(a => a.status !== 'offline'), box = $('cv-online'); if (!box) return;
    const osig = JSON.stringify([all.length, online.map(a => [a.key, a.name])]);
    if (box.dataset.sig === osig) return; box.dataset.sig = osig; box.replaceChildren();
    box.append(el('i', 'cv-dot-on'), el('span', '', `${online.length} / ${all.length} 个 AI 在线`));
    const avs = el('span', 'cv-avs'); for (const a of online.slice(0, 5)) avs.append(av(a)); box.append(avs);
  }
  function renderActBadge() {
    const b = $('tc-act-badge'); if (!b) return;
    const n = (snap?.activity || []).filter(e => e.status === 'error').length, t = n > 99 ? '99+' : String(n);
    if (b.textContent !== t) b.textContent = t;
    b.hidden = !n; b.title = n ? n + ' 次失败的工具调用' : '';
    $('tab-activity')?.setAttribute('aria-label', n ? `活动（${n} 次失败）` : '活动');
  }

  const LIFE_CN = { completed: '完成', done: '完成', running: '进行中', in_progress: '进行中', active: '进行中', pending: '待开始', queued: '待开始', blocked: '受阻', cancelled: '已取消', canceled: '已取消', failed: '失败', awaiting_user: '等你回复', awaiting_sync: '等待同步', paused: '暂停' };
  const FILE_VERB = { create_file: '新建', delete_file: '删除', move_file: '移动', write_file: '写入' };
  const DAY_MS = 86400000, actOpen = new Set(), actNodes = new Map();
  let actBuilt = false, actDirty = true;
  const shortPath = p => { const s = String(p || '').replace(/\\/g, '/'), parts = s.split('/').filter(Boolean); return parts.length > 3 ? '…/' + parts.slice(-3).join('/') : s; };
  const dur = ms => { const n = Math.max(0, Number(ms) || 0); if (n < 1000) return Math.round(n) + '毫秒'; const t = Math.floor(n / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return (h > 0 ? h + '小时' : '') + (t >= 60 ? m + '分' : '') + s + '秒'; };
  const absTime = t => { try { return new Date(t).toLocaleString('zh-CN', { hour12: false }); } catch { return ''; } };
  const rel = t => { if (!t) return ''; const s = Math.max(0, Math.round(((snap?.now || Date.now()) - t) / 1000)); return s < 10 ? '刚刚' : ago(t); };
  const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  const dayLabel = t => { const d = new Date(t), now = new Date(snap?.now || Date.now()), start = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), diff = Math.round((start(now) - start(d)) / DAY_MS); if (diff === 0) return '今天'; if (diff === 1) return '昨天'; return (d.getFullYear() !== now.getFullYear() ? d.getFullYear() + '年' : '') + (d.getMonth() + 1) + '月' + d.getDate() + '日'; };
  const statusIcon = st => { const i = el('span', 'ca-st ' + st); if (st === 'running') i.append(el('i', 'cv-spin')); else i.textContent = st === 'error' ? '✗' : st === 'ok' ? '✓' : '?'; return i; };
  const afterColon = s => { const t = String(s || ''), i = t.indexOf('：'); return i >= 0 ? t.slice(i + 1) : t; };
  function sentence(e, who) {
    const t = e.tool || '', d = e.detail || '', st = e.status, P = [['w', who]], add = (k, s) => { if (s !== undefined && s !== null && s !== '') P.push([k, String(s)]); };
    if (e.collab) { add('t', ' ' + e.label); if (e.text) { add('t', '：'); add('q', e.text); } return P; }
    if (e.kind === 'file') { const verb = FILE_VERB[t] || '修改', ps = e.paths || []; add('t', st === 'running' ? ' 正在' + verb + ' ' : st === 'error' ? ' ' + verb + ' ' : ' ' + verb + '了 '); if (ps.length) { add('c', shortPath(ps[0])); if (ps.length > 1) add('t', ` 等 ${ps.length} 个文件`); } else add('t', '文件'); if (st === 'error') add('t', ' 失败'); return P; }
    if (t === 'set_todos' || t === 'update_plan') { const life = e.lifecycle || (/^任务卡 → (\S+)$/.exec(d) || [])[1] || '', title = e.card?.title || e.taskTitle || ''; if (life) { add('t', ' 把任务卡'); if (title) add('q', title); add('t', '标记为' + (LIFE_CN[life] || life)); } else { add('t', ' 更新了任务卡'); if (title) add('q', title); } return P; }
    if (e.collapsed || e.kind === 'wait') { if (e.collapsed) add('t', e.ongoing ? ' 正在等新消息' : ' 等新消息，没有收到'); else add('t', e.got > 0 ? ` 收到 ${e.got} 条新消息` : st === 'error' ? ' 等消息失败' : ' 等消息结束'); return P; }
    switch (t) {
      case '群聊发言': case 'chat_send': case 'bridge_send_message': add('t', ' 在群聊里说：'); add('q', d); return P;
      case '派任务': add('t', ' 派了任务：'); add('q', d); return P;
      case 'run_command': add('t', st === 'running' ? ' 正在运行 ' : ' 运行了 '); add('c', afterColon(d)); return P;
      case 'read_files': case 'read_file': add('t', ' 读了 '); add('c', afterColon(d) || '文件'); return P;
      case 'search_files': case 'codebase_search': add('t', ' 搜索 '); add('c', afterColon(d)); return P;
      case 'find_files': add('t', ' 查找文件 '); add('c', afterColon(d)); return P;
      case 'browser_open': add('t', ' 打开网页 '); add('c', d.replace(/^打开 /, '')); return P;
      default: add('t', ' 调用 '); add('c', t || '工具'); if (d) { add('t', '：'); add('q', d); } return P;
    }
  }
  const sentenceText = P => P.map(p => p[1]).join('');
  function paint(P, box) { for (const [k, s] of P) { if (k === 'w') box.append(el('b', 'ca-who', s)); else if (k === 'c') box.append(el('code', 'ca-code', s)); else if (k === 'q') box.append(el('span', 'ca-q', /^「/.test(s) ? s : '「' + s + '」')); else box.append(document.createTextNode(s)); } return box; }
  function events() {
    const out = [];
    for (const e of snap?.activity || []) { const a = aiByKey(e.ai) || { key: e.ai, name: e.name || e.ai }; const st = e.status === 'error' ? 'error' : e.status === 'running' ? 'running' : e.status === 'unknown' ? 'unknown' : 'ok'; const task = e.card?.id ? String(e.card.id).toLowerCase() : e.task || ''; out.push({ key: 'e:' + e.id, at: e.collapsed ? e.lastAt : e.at, ai: a, aiKey: e.ai, st, raw: e, task, taskTitle: e.card?.title || e.taskTitle || '', err: st === 'error' ? (e.error || e.detail || '') : '', P: sentence(e, a.name), paths: e.paths || [], project: e.project }); }
    const C = CV.collab;
    if (C) for (const c of C.events()) { const at = Date.parse(c.at) || 0; if (!at) continue; const k = c.from && c.from !== 'user' ? 'member:' + c.from : ''; const a = (k && aiByKey(k)) || { key: k || 'user', name: '' }; out.push({ key: 'k:' + c.id, at, ai: a, aiKey: k, st: 'ok', raw: c, collab: c, color: C.color(c.kind), task: '', taskTitle: '', err: '', P: sentence({ collab: true, label: C.label(c.kind), text: c.text || '' }, C.who(c)), paths: [], project: null }); }
    out.sort((x, y) => y.at - x.at); return out;
  }
  const isRunningWork = v => v.st === 'running' && v.raw?.kind !== 'wait' && !v.raw?.collapsed;
  const counts = list => ({ changes: (snap?.changes || []).filter(c => !aiFilter || c.ais.includes(aiFilter)).length, fail: list.filter(v => v.st === 'error').length, running: list.filter(isRunningWork).length });
  const matchQ = (v, q) => !q || [sentenceText(v.P), v.err, v.taskTitle, v.raw?.tool, TOOL_CN[v.raw?.tool], ...(v.paths || [])].some(x => String(x || '').toLowerCase().includes(q));

  function buildActivity() {
    if (actBuilt) return; actBuilt = true;
    const p = $('page-activity'); p.replaceChildren();
    const top = el('div', 'ca-top'), segs = el('div', 'ca-segs'); segs.setAttribute('role', 'tablist'); segs.id = 'cv-rtabs';
    const brs = el('div', 'ca-brs'); brs.setAttribute('role', 'tablist'); brs.id = 'ca-brs'; top.append(segs, brs);
    const bar = el('div', 'ca-bar'), sum = el('div', 'ca-sum'); sum.setAttribute('role', 'group'); sum.id = 'ca-sum';
    const tools = el('div', 'ca-tools'), sel = el('select', 'ca-aisel'); sel.id = 'ca-aisel'; sel.onchange = () => { aiFilter = sel.value || null; persistUi(); renderRight(); };
    const s = el('input', 'cv-asearch ca-search'); s.id = 'cv-asearch'; s.type = 'search'; s.placeholder = '搜索  /'; s.value = asearch;
    s.oninput = () => { asearch = s.value.trim(); renderRight(); };
    s.onkeydown = ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); s.value = ''; asearch = ''; renderRight(); s.blur(); } };
    tools.append(sel, s); bar.append(sum, tools);
    const body = el('div', 'cv-rbody ca-body'); body.id = 'cv-rbody';
    const list = el('div', 'cv-alist ca-list'); list.id = 'ca-list'; list.setAttribute('role', 'list'); body.append(list);
    p.append(top, bar, body);
    list.addEventListener('click', ev => {
      const t = ev.target.closest('[data-act]'); if (!t || !list.contains(t)) return;
      const k = t.dataset.k, act = t.dataset.act;
      if (act === 'toggle' || act === 'err') { ev.stopPropagation(); if (actOpen.has(k)) actOpen.delete(k); else actOpen.add(k); renderRight(); }
      else if (act === 'open') { ev.stopPropagation(); call('previewFile', { path: t.dataset.path, project: t.dataset.project || undefined }).catch(() => {}); }
      else if (act === 'collab') { const c = (CV.collab?.events() || []).find(x => 'k:' + x.id === k); if (c) { $('tab-canvas')?.click(); setTimeout(() => CV.collab.play(c), 60); } }
    });
    if (!collabSub && CV.collab) collabSub = CV.collab.subscribe(() => { if (!$('page-activity').hidden) renderRight(); else actDirty = true; });
  }
  function renderTop(list, n) {
    const browsers = snap?.browser?.tabs || [];
    if (rtab.startsWith('br:') && !browsers.some(t => 'br:' + t.id === rtab)) rtab = 'timeline';
    const segs = $('cv-rtabs'), brs = $('ca-brs'), sig = JSON.stringify([rtab, n.changes, browsers.map(t => [t.id, t.title, t.url])]);
    if (segs._sig !== sig) {
      segs._sig = sig; segs.replaceChildren(); brs.replaceChildren();
      const tab = (box, id, label, title, cls) => { const b = el('button', 'ca-seg' + (cls ? ' ' + cls : '')); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(rtab === id)); b.append(el('span', '', label)); if (title) b.title = title; b.onclick = () => { rtab = id; if (id !== 'timeline' && afilter) afilter = null; persistUi(); syncBrowserPoll(); if (id.startsWith('br:')) call('snapshot', { wantBrowser: true }).then(applySnap).catch(() => {}); renderRight(); }; box.append(b); };
      tab(segs, 'timeline', '时间线', 'AI 做了什么，按时间');
      tab(segs, 'changes', n.changes ? '变更 ' + n.changes : '变更', 'AI 改过的文件');
      for (const t of browsers) tab(brs, 'br:' + t.id, t.title || t.url || '网页', '网页预览：' + (t.url || ''), 'ca-br');
      brs.hidden = !browsers.length;
    }
    const sum = $('ca-sum'), csig = JSON.stringify([n, rtab, afilter]);
    if (sum._sig !== csig) {
      sum._sig = csig; sum.replaceChildren();
      const card = (id, label, count, cls, on) => { const b = el('button', 'ca-card' + (cls ? ' ' + cls : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.append(el('span', 'ca-card-n', String(count)), el('span', 'ca-card-l', label)); b.onclick = () => { if (id === 'changes') rtab = rtab === 'changes' ? 'timeline' : 'changes'; else { afilter = afilter === id ? null : id; rtab = 'timeline'; } persistUi(); syncBrowserPoll(); renderRight(); }; sum.append(b); };
      card('changes', '改动文件', n.changes, '', rtab === 'changes');
      card('fail', '失败', n.fail, n.fail ? 'bad' : '', rtab === 'timeline' && afilter === 'fail');
      card('running', '进行中', n.running, n.running ? 'live' : '', rtab === 'timeline' && afilter === 'running');
    }
    const sel = $('ca-aisel'), keys = new Set([...list.map(v => v.aiKey).filter(Boolean), ...(snap?.changes || []).flatMap(c => c.ais)]);
    const opts = ais().filter(a => keys.has(a.key)).map(a => [a.key, a.name]);
    if (aiFilter && !opts.some(o => o[0] === aiFilter)) opts.push([aiFilter, aiByKey(aiFilter)?.name || aiFilter]);
    const osig = JSON.stringify([opts, aiFilter]);
    if (sel._sig !== osig) { sel._sig = osig; sel.replaceChildren(); const o0 = el('option', '', '所有 AI'); o0.value = ''; sel.append(o0); for (const [k, name] of opts) { const o = el('option', '', name); o.value = k; sel.append(o); } sel.value = aiFilter || ''; }
  }
  function reconcile(box, want) {
    const keep = new Set(want.map(w => w[0]));
    for (const [k, n] of actNodes) if (!keep.has(k)) { n.remove(); actNodes.delete(k); }
    let i = 0;
    for (const [k, sig, make] of want) {
      let n = actNodes.get(k);
      if (!n || n._sig !== sig) { const fresh = make(); fresh._sig = sig; fresh.dataset.key = k; if (n) n.replaceWith(fresh); n = fresh; actNodes.set(k, n); }
      const at = box.children[i]; if (at !== n) box.insertBefore(n, at || null); i++;
    }
    while (box.children.length > i) { const x = box.lastElementChild; actNodes.delete(x.dataset.key); x.remove(); }
  }
  const empty = (k, text) => [k, text, () => el('div', 'ca-empty', text)];
  function eventRow(v, inGroup) {
    const row = el('div', 'ca-ev' + (inGroup ? ' sub' : '') + (v.st === 'error' ? ' fail' : '') + (v.collab ? ' collab' : '')); row.setAttribute('role', 'listitem');
    const line = el('div', 'ca-line'); line.append(statusIcon(v.st));
    if (!inGroup) line.append(av(v.ai.name ? v.ai : { key: v.aiKey || 'x', name: sentenceText([v.P[0]]) }));
    if (v.collab) { const dot = el('i', 'ca-kdot'); dot.style.background = v.color; line.append(dot); }
    const txt = paint(v.P, el('span', 'ca-text')); txt.title = sentenceText(v.P);
    const tm = el('span', 'ca-time', rel(v.at)); tm.title = absTime(v.at) + (v.raw?.durationMs !== undefined && !v.raw?.collapsed && v.st !== 'running' ? ' · 用时 ' + dur(v.raw.durationMs) : '');
    line.append(txt, tm); row.append(line);
    if (v.err) { const open = actOpen.has('x:' + v.key); const er = el('div', 'ca-err' + (open ? ' open' : ''), v.err); er.dataset.act = 'err'; er.dataset.k = 'x:' + v.key; er.tabIndex = 0; row.append(er); }
    if (v.collab) { row.dataset.act = 'collab'; row.dataset.k = v.key; row.tabIndex = 0; }
    return row;
  }
  const evSig = (v, inGroup) => JSON.stringify([inGroup, v.st, sentenceText(v.P), v.err, actOpen.has('x:' + v.key), rel(v.at), v.ai.name]);
  function groupHead(g, open) {
    const last = g.items[0], fails = g.items.filter(v => v.st === 'error').length, running = g.items.some(v => v.st === 'running');
    const h = el('div', 'ca-ev ca-group' + (open ? ' open' : '') + (fails ? ' fail' : '')), line = el('div', 'ca-line');
    line.dataset.act = 'toggle'; line.dataset.k = g.key; line.tabIndex = 0; line.setAttribute('role', 'button'); line.setAttribute('aria-expanded', String(open));
    line.append(statusIcon(running ? 'running' : last.st), av(last.ai));
    const t = el('span', 'ca-text'); if (g.title) { t.append(el('b', 'ca-gtitle', g.title), el('span', 'ca-gwho', last.ai.name)); } else t.append(el('b', 'ca-who', last.ai.name));
    line.append(t, el('span', 'ca-steps', g.items.length + ' 步')); if (fails) line.append(el('span', 'ca-failn', fails + ' 失败'));
    line.append(el('span', 'ca-time', rel(last.at)), el('span', 'ca-chev', '›')); h.append(line);
    if (!open) h.append(paint(last.P.slice(1), el('div', 'ca-peek')));
    return h;
  }
  function renderTimeline(box, list) {
    const q = asearch.toLowerCase(), items = list.filter(v => (!aiFilter || v.aiKey === aiFilter) && (afilter !== 'fail' || v.st === 'error') && (afilter !== 'running' || isRunningWork(v)) && matchQ(v, q)).slice(0, 300);
    if (!items.length) { reconcile(box, [empty('empty', '还没有活动记录。')]); return; }
    const groups = [];
    for (const v of items) { const g = groups.at(-1), day = dayKey(v.at); if (g && !v.collab && !g.collab && g.day === day && g.aiKey === v.aiKey && g.task === v.task) { g.items.push(v); if (!g.title && v.taskTitle) g.title = v.taskTitle; continue; } groups.push({ day, aiKey: v.aiKey, task: v.task, title: v.taskTitle, collab: !!v.collab, items: [v] }); }
    const want = []; let lastDay = '';
    for (const g of groups) {
      if (g.day !== lastDay) { lastDay = g.day; const label = dayLabel(g.items[0].at); want.push(['d:' + g.day, label, () => el('div', 'ca-day', label)]); }
      if (g.items.length === 1) { const v = g.items[0]; want.push([v.key, evSig(v, false), () => eventRow(v, false)]); continue; }
      g.key = 'g:' + g.items.at(-1).key; const open = actOpen.has(g.key);
      want.push([g.key, JSON.stringify([open, g.title, g.items.length, g.items[0].st, rel(g.items[0].at)]), () => groupHead(g, open)]);
      if (open) for (const v of g.items) want.push([v.key, evSig(v, true), () => eventRow(v, true)]);
    }
    reconcile(box, want);
  }
  function renderChangeList(box) {
    const q = asearch.toLowerCase(), list = (snap?.changes || []).filter(c => (!aiFilter || c.ais.includes(aiFilter)) && (!q || [c.path, ...c.ais.map(k => aiByKey(k)?.name || k)].some(x => String(x || '').toLowerCase().includes(q))));
    if (!list.length) { reconcile(box, [empty('empty', '还没有改动文件。')]); return; }
    reconcile(box, list.map(c => ['f:' + c.path, JSON.stringify([c.path, c.count, rel(c.at)]), () => {
      const p = String(c.path).replace(/\\/g, '/'), i = p.lastIndexOf('/'), row = el('div', 'ca-ev ca-filerow'); row.dataset.act = 'open'; row.dataset.path = c.path; if (c.project) row.dataset.project = c.project; row.tabIndex = 0;
      const line = el('div', 'ca-line'), name = el('span', 'ca-fpath'); if (i >= 0) name.append(el('span', 'ca-fdir', p.slice(0, i + 1))); name.append(el('b', 'ca-fname', i >= 0 ? p.slice(i + 1) : p));
      line.append(name, el('span', 'ca-steps', c.count + ' 次'), el('span', 'ca-time', rel(c.at))); row.append(line); return row;
    }]));
  }

  // 内置浏览器标签预览（实时接管 AI 正在用的同一个标签）
  const RXV = window.AllDeRich || null, rxvHost = RXV ? RXV.canvasHost(vs, 'rxv_') : null, brLive = new Set();
  function renderBrowserPane(box, t) {
    const who = t?.ai ? aiByKey(t.ai) : null, live = !!(t && RXV && brLive.has(t.id) && /^https?:/i.test(t.url || ''));
    reconcile(box, [['br:' + (t?.id || ''), JSON.stringify([t?.url, who?.name, live ? 0 : t?.shotAt, t?.shotError, !!t?.shot, live]), () => {
      const v = el('div', 'cv-bview ca-bview'); if (!t) return v;
      v.append(el('div', 'cv-burl', `${t.url || ''}${who ? ' · 打开者：' + who.name : ''}${!live && t.shotAt ? ' · 截图 ' + hms(t.shotAt) : ''}`));
      if (RXV && /^https?:/i.test(t.url || '')) {
        const bar = el('div', 'rx-tb'), mk = (label, fn, title) => { const b = el('button', 'rx-btn', label); b.type = 'button'; if (title) b.title = title; b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
        const takeOver = beside => rxvHost.rich('browserTab', { id: t.id, url: t.url, beside: !!beside }).catch(() => { try { rxvHost.browser(t.url); } catch {} });
        bar.append(mk('在内置浏览器中操作', () => takeOver(false), '切到 AI 正在用的同一个浏览器标签'), mk('实时预览（可操作）', () => takeOver(true), '在旁边的编辑组显示同一个浏览器标签'), mk(live ? '看截图' : '嵌入副本', () => { if (brLive.has(t.id)) brLive.delete(t.id); else brLive.add(t.id); renderBrowserPane(box, t); }), mk('外部浏览器', () => rxvHost.external(t.url)));
        v.append(bar);
      }
      if (live) { const wv = RXV.webView(t.url, rxvHost, { height: 520 }); v.append(wv.el); return v; }
      if (t.shot) { const img = el('img'); img.src = t.shot; img.alt = t.title || ''; v.append(img); } else v.append(el('div', 'ca-empty', t.shotError ? '预览不可用：' + t.shotError : '还没有截图。'));
      return v;
    }]]);
  }
  function renderRight() {
    if (!snap) return;
    if ($('page-activity')?.hidden) { actDirty = true; return; }
    buildActivity(); actDirty = false;
    const list = events(), n = counts(list.filter(v => !aiFilter || v.aiKey === aiFilter));
    renderTop(list, n);
    const box = $('ca-list');
    if (box.dataset.view !== rtab) { box.dataset.view = rtab; for (const k of [...actNodes.keys()]) { actNodes.get(k).remove(); actNodes.delete(k); } box.scrollTop = 0; }
    if (rtab === 'changes') renderChangeList(box);
    else if (rtab.startsWith('br:')) renderBrowserPane(box, (snap?.browser?.tabs || []).find(t => 'br:' + t.id === rtab));
    else renderTimeline(box, list);
  }
  document.addEventListener('visibilitychange', syncBrowserPoll);
  new MutationObserver(() => {
    if (!$('page-activity')?.hidden) { if (actDirty || !actBuilt) renderRight(); call('snapshot', { wantBrowser: rtab.startsWith('br:') }).then(applySnap).catch(() => {}); }
    syncBrowserPoll();
  }).observe($('page-activity'), { attributes: true, attributeFilter: ['hidden'] });
  if (window.__ALLDE_BOOT__?.canvas) { try { applySnap(window.__ALLDE_BOOT__.canvas); } catch {} }
})();

/* ---------- 添加上下文弹窗（复用 collaboration-native.css 中的 .tcx 样式） ---------- */
;(() => {
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const P = { file: 'M4 1.5h5l3 3v10H4z M9 1.5v3h3', folder: 'M1.5 3.5h4.5l1.5 1.5h7.5v8.5h-13.5z', root: 'M1.5 3.5h4.5l1.5 1.5h7.5v8.5h-13.5z M5 9.5h6', files: 'M5 1.5h5l3 3v8h-8z M10 1.5v3h3 M3 4v10.5h7', sel: 'M2.5 3.5h11 M2.5 6.5h7 M2.5 9.5h11 M2.5 12.5h5', search: 'M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z M10.3 10.3l3.7 3.7', error: 'M8 1.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z M5.8 5.8l4.4 4.4 M10.2 5.8l-4.4 4.4', warning: 'M8 1.8l6.7 12H1.3z M8 6.5v3.5 M8 11.8v.4', terminal: 'M1.5 2.5h13v11h-13z M4 6l2.5 2L4 10 M8 10.5h4', check: 'M3.5 8.5l3 3 6-7', newFile: 'M4 1.5h5l3 3v10H4z M9 1.5v3h3 M8 8v4 M6 10h4', openFolder: 'M1.5 13.5V3.5h4.5l1.5 1.5h6v2 M1.5 13.5l2-6h11.5l-2 6z', symbol: 'M3 5l5-3 5 3v6l-5 3-5-3z M3 5l5 3 5-3 M8 8v6' };
  const ic = (k, c) => '<svg class="ci' + (c ? ' ' + c : '') + '" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"><path d="' + P[k] + '"/></svg>';
  let box = null, S = { current: null, selection: null, tabs: [], roots: [], diags: [], terminals: null }, R = { files: [], folders: [], symbols: [] }, seq = 0, rseq = 0, sel = new Map(), rows = [], actIdx = -1, qt, done = null, apiFn = null;
  const q = () => box?.querySelector('input').value.trim() || '';
  const has = (t, lq) => !lq || String(t || '').toLowerCase().includes(lq);
  function build() {
    const lq = q().toLowerCase(), G = [], seen = new Set(), F = []; const addF = it => { if (seen.has(it.key)) return; seen.add(it.key); F.push(it); };
    if (S.current && has(S.current.name + ' ' + S.current.path, lq)) addF({ key: 'f:' + S.current.uri, icon: 'file', name: S.current.name, desc: S.current.path, tag: '当前文件', item: { type: 'file', uri: S.current.uri } });
    if (S.selection && has(S.selection.name + ' ' + S.selection.path, lq)) { const r = S.selection.range; addF({ key: 's:' + S.selection.uri + '#' + r.join(','), icon: 'sel', name: S.selection.name + ':' + r[0] + (r[2] !== r[0] ? '-' + r[2] : ''), desc: S.selection.path, tag: '当前选区', item: { type: 'file', uri: S.selection.uri, range: r } }); }
    for (const t of S.tabs) if (has(t.name + ' ' + t.path, lq)) addF({ key: 'f:' + t.uri, icon: 'file', name: t.name, desc: t.path, tag: '已打开', item: { type: 'file', uri: t.uri } });
    if (lq) for (const t of R.files) addF({ key: 'f:' + t.uri, icon: 'file', name: t.name, desc: t.path, item: { type: 'file', uri: t.uri } });
    for (const t of S.roots) if (has(t.name, lq)) addF({ key: 'd:' + t.uri, icon: 'root', name: t.name, desc: '工作区文件夹', item: { type: 'folder', uri: t.uri } });
    if (lq) for (const t of R.folders) addF({ key: 'd:' + t.uri, icon: 'folder', name: t.name, desc: t.path, item: { type: 'folder', uri: t.uri } });
    F.push({ key: 'a:files', icon: 'newFile', name: '选择文件…', action: 'files' }, { key: 'a:folder', icon: 'openFolder', name: '选择文件夹…', action: 'folder' });
    G.push({ title: '文件', icon: 'files', rows: F });
    if (lq.length >= 2) { const Y = R.symbols.filter(s => s.range).map(s => ({ key: 'y:' + s.uri + '#' + s.range.join(','), icon: 'symbol', name: s.name, desc: s.path + ':' + s.line, item: { type: 'file', uri: s.uri, range: s.range, name: s.name } })); G.push({ title: '符号', icon: 'symbol', rows: Y, hint: Y.length ? '' : (rseq < seq ? '正在搜索…' : '没有匹配的符号') }); }
    const Pp = S.diags.filter(d => has(d.msg + ' ' + d.path, lq)).slice(0, 100).map(d => ({ key: 'p:' + d.uri + '#' + d.range.join(',') + d.msg, icon: d.err ? 'error' : 'warning', icls: d.err ? 'err' : 'wrn', name: d.msg, desc: d.path + ':' + d.line, item: { type: 'file', uri: d.uri, range: d.range, name: (d.err ? '错误: ' : '警告: ') + d.msg } }));
    if (Pp.length || !lq) G.push({ title: '问题', icon: 'warning', rows: Pp, count: S.diags.length, hint: Pp.length ? '' : '没有错误或警告' });
    if (S.terminals) { const T = S.terminals.filter(t => has(t.title, lq)).map(t => ({ key: 't:' + t.id, icon: 'terminal', name: t.title || ('终端 ' + t.id), desc: t.lastCommand || '', item: { type: 'terminal', id: t.id, name: t.title } })); if (T.length || !lq) G.push({ title: '终端', icon: 'terminal', rows: T, hint: T.length ? '' : '没有打开的终端' }); }
    return G;
  }
  function renderCtx(keep) {
    if (!box) return; const G = build(), L = box.querySelector('.list'); rows = []; let h = '';
    for (const g of G) {
      if (!g.rows.length && !g.hint) continue;
      h += '<div class="gh">' + ic(g.icon) + '<span>' + esc(g.title) + '</span><span class="cnt">' + (g.count ?? g.rows.filter(r => !r.action).length) + '</span></div>';
      for (const r of g.rows) { const i = rows.length; rows.push(r); h += '<div class="row' + (sel.has(r.key) ? ' on' : '') + '" data-i="' + i + '">' + (r.action ? '<span class="ck none"></span>' : '<span class="ck">' + ic('check') + '</span>') + ic(r.icon, r.icls) + '<span class="nm">' + esc(r.name) + '</span><span class="ds">' + esc(r.desc || '') + '</span>' + (r.tag ? '<span class="tg">' + esc(r.tag) + '</span>' : '') + '</div>'; }
      if (g.hint) h += '<div class="hint">' + esc(g.hint) + '</div>';
    }
    L.innerHTML = h || '<div class="empty">没有匹配的内容</div>';
    if (!keep || actIdx >= rows.length) actIdx = rows.length ? 0 : -1; mark(); foot();
  }
  function mark(scroll) { box.querySelectorAll('.row.act').forEach(e => e.classList.remove('act')); const e = box.querySelector('.row[data-i="' + actIdx + '"]'); if (e) { e.classList.add('act'); if (scroll) e.scrollIntoView({ block: 'nearest' }); } }
  function foot() { const n = sel.size, b = box.querySelector('.add'); box.querySelector('.c').textContent = n ? '已选 ' + n + ' 项' : '未选择（Enter 添加当前行）'; b.textContent = n ? '添加 (' + n + ')' : '添加'; }
  async function addItems(items) { if (!items.length) return; const b = box?.querySelector('.add'); if (b) b.disabled = true; try { const r = await apiFn('teamCtxRead', { items }); done?.(r?.items || []); close(); } catch { if (b) b.disabled = false; } }
  async function pick(kind) { try { const r = await apiFn('teamCtxPick', { kind }); if (r?.items?.length) await addItems(r.items); else box?.querySelector('input').focus(); } catch {} }
  function toggle(i) { const r = rows[i]; if (!r) return; if (r.action) { pick(r.action); return; } if (sel.has(r.key)) sel.delete(r.key); else sel.set(r.key, r.item); box.querySelector('.row[data-i="' + i + '"]')?.classList.toggle('on', sel.has(r.key)); foot(); }
  function addSel() { if (sel.size) return addItems([...sel.values()]); const r = rows[actIdx]; if (!r) return; if (r.action) pick(r.action); else addItems([r.item]); }
  function move(d) { if (!rows.length) return; actIdx = actIdx < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, actIdx + d)); mark(true); }
  function query() { clearTimeout(qt); renderCtx(); const v = q(), s = ++seq; if (!v) { R = { files: [], folders: [], symbols: [] }; rseq = s; renderCtx(); return; } qt = setTimeout(async () => { try { const r = await apiFn('teamCtxSearch', { q: v }); if (s === seq && box) { R = r || R; rseq = s; renderCtx(true); } } catch {} }, 150); }
  function close() { if (!box) return; box.remove(); box = null; document.removeEventListener('mousedown', outside, true); sel = new Map(); R = { files: [], folders: [], symbols: [] }; }
  function outside(e) { if (box && !box.contains(e.target) && !e.target.closest?.('#tc-attach')) close(); }
  globalThis.__tcCtxOpen = async (fn, onAdd) => {
    if (box) { close(); return; } apiFn = fn; done = onAdd;
    const host = document.querySelector('.tc-composer'); if (!host) return; if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    box = document.createElement('div'); box.className = 'tcx';
    box.innerHTML = '<div class="top"><label class="sb">' + ic('search') + '<input type="text" spellcheck="false" autocomplete="off" placeholder="搜索文件、符号、问题、终端"></label></div><div class="list" tabindex="0" role="listbox" aria-multiselectable="true"></div><div class="ft"><span class="c">未选择</span><button type="button" class="add">添加</button></div>';
    host.append(box); const inp = box.querySelector('input'), list = box.querySelector('.list');
    inp.addEventListener('input', query);
    box.addEventListener('keydown', e => { const inQ = document.activeElement === inp; e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); document.getElementById('tc-input')?.focus(); } else if (e.key === 'ArrowDown') { e.preventDefault(); move(1); if (inQ && rows.length) list.focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); if (!inQ && actIdx <= 0) inp.focus(); else move(-1); } else if (e.key === 'Enter') { if (document.activeElement?.tagName === 'BUTTON') return; e.preventDefault(); addSel(); } else if (e.key === ' ' && !inQ) { e.preventDefault(); toggle(actIdx); } });
    list.addEventListener('click', e => { const r = e.target.closest('.row'); if (!r) return; actIdx = Number(r.dataset.i); mark(); toggle(actIdx); });
    list.addEventListener('dblclick', e => { const r = e.target.closest('.row'); if (!r) return; const it = rows[Number(r.dataset.i)]; if (it && !it.action) { sel.delete(it.key); addItems([...sel.values(), it.item]); } });
    box.querySelector('.add').onclick = addSel; setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    renderCtx(); inp.focus(); try { const st = await apiFn('teamCtxState', {}); if (box && st) { S = Object.assign(S, st); renderCtx(true); } } catch {}
  };
})();
