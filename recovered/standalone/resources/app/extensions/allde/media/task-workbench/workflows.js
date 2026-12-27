(() => {
'use strict';
// rungraph-20261127 v3.3：AI 的完整内容——思考、回复（markdown 全文）、提问和附件、进度消息、引用、编辑正文都画出来，不再截成几行。
// v3.2：每种工具都有专门画法（找文件目录树、搜索高亮、读文件代码预览、补丁带行号差异、终端窗口+退出码、诊断、LSP 符号、待办进度、子代理、浏览器、工作流、JSON 表格、markdown、图片），结束卡片汇总这一轮做出的东西。
// 过程回放：时间线先显示摘要，按需复用关系图的详细内容。
// 只画对话 / 协作 AI 实际做过的步骤，不编造。每个节点就是一张内容卡片，高度随内容：
//   · 网页搜索：搜索词 + 结果卡片（网站图标、标题、域名、摘要，点开在浏览器打开）；打开网页：站点卡片 + 正文摘录；
//   · 代码搜索：匹配按文件分组带行号；读 / 改文件：文件类型标 + 文件名（点开文件）；改文件带差异着色；
//   · 命令：终端样式的命令和最后几行输出；沟通 / 等消息：群聊私聊消息气泡；思考、回复：正文；
//   · 内容多时卡片里有「展开」，在画布上原地展开；顶部有统计、按类型筛选、查找、全部展开、跟随最新。
// 画布操作和原来一样：滚轮缩放（以光标为中心）、Shift+滚轮横移、拖空白处平移（中键 / 空格+拖也行）、拖节点挪位置、「.」适应画布、右下角缩放条和小地图、Esc 关详情。
const vscode = acquireVsCodeApi(), $ = (id) => document.getElementById(id), pending = new Map();
const bpBoot = (typeof window !== 'undefined' && window.__ALLDE_BOOT_BP__) || {};
const bpStandalone = bpBoot.standalone && typeof bpBoot.standalone === 'object' ? bpBoot.standalone : null;
const isStandaloneBpProject = bpStandalone?.mode === 'project' && Boolean(bpStandalone.projectId);
const saved = vscode.getState() || {};
let opening = true, queuedPage, queuedBoard, queuedOpenNode;
let seq = 0, src = saved.src && saved.src.key ? saved.src : null, lastFocusAt = saved.lastFocusAt || 0;
let graph = null, graphSig = '', L = null, view = null, userMoved = false, spaceDown = false, gTimer = 0, busy = false;
let moved = {}; // 节点手动挪过的位置（本次打开有效）
let selId = null, hidden = new Set(saved.hidden || []), query = '', follow = saved.follow !== false, allOpen = saved.allOpen === true;
const expanded = new Set(saved.expanded || []); // 展开 / 收起过的卡片（allOpen 时记的是收起的）
const canvasViews = saved.canvasViews || {};
let reading = saved.reading !== false;
const persist = () => vscode.setState({ src, lastFocusAt, hidden: [...hidden], follow, allOpen, expanded: [...expanded].slice(-300), canvasViews, reading, replay: !$('rg-replay').hidden });

const TYPES = {
  user: { label: '提问', icon: 'comment', c: '#3794ff' }, think: { label: '思考', icon: 'sparkle', c: '#8b5cf6' },
  read: { label: '读取', icon: 'book', c: '#3b82f6' }, search: { label: '代码搜索', icon: 'search', c: '#06b6d4' },
  websearch: { label: '网页搜索', icon: 'globe', c: '#0ea5e9' }, webpage: { label: '打开网页', icon: 'link-external', c: '#38bdf8' },
  edit: { label: '修改文件', icon: 'edit', c: '#10b981' }, command: { label: '命令', icon: 'terminal', c: '#f59e0b' },
  web: { label: '网页', icon: 'globe', c: '#0ea5e9' }, mcp: { label: 'MCP 工具', icon: 'tools', c: '#f97316' },
  tool: { label: '工具', icon: 'tools', c: '#fb923c' }, plan: { label: '任务卡', icon: 'list-tree', c: '#94a3b8' },
  talk: { label: '沟通', icon: 'discussion', c: '#ec4899' }, wait: { label: '等待消息', icon: 'debug-pause', c: '#a78bfa' },
  agent: { label: '子代理', icon: 'type-hierarchy', c: '#a855f7' }, approval: { label: '待确认', icon: 'lock', c: '#e68214' },
  reply: { label: '回复', icon: 'symbol-text', c: '#22c55e' }, progress: { label: '进度', icon: 'list-tree', c: '#64748b' }, warn: { label: '出错', icon: 'error', c: '#ef4444' },
  end: { label: '结束', icon: 'pass-filled', c: '#22c55e' }
};
const FILTERS = Object.keys(TYPES).filter(type => !['user', 'end'].includes(type));
const AGG = new Set(['read', 'search', 'plan', 'talk', 'wait', 'web', 'websearch', 'webpage', 'mcp', 'tool', 'edit']);
const STATUS = { ok: '完成', error: '失败', running: '进行中', waiting: '等你确认', cancelled: '已取消', paused: '已暂停', skipped: '已跳过', ready: '待执行' };
const WIDE = 560; // 思考、回复、提问用宽卡片，正文完整显示
const NW = 340, NH = 56, TW = 220, GX = 46, LANE_GAP = 44, ROW_GAP = 56, HEAD_H = 26, PAD = 40;

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; return n; };
const svg = (tag, a) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a || {}) n.setAttribute(k, a[k]); return n; };
const icon = (name) => { const s = el('span', 'codicon codicon-' + name); s.setAttribute('aria-hidden', 'true'); return s; };
const dur = (ms) => { if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return ''; if (ms < 1000) return Math.round(ms) + 'ms'; const s = ms / 1000; if (s < 60) return (s < 10 ? s.toFixed(1) : Math.round(s)) + 's'; const m = Math.floor(s / 60), r = Math.round(s % 60); return m < 60 ? m + 'm' + (r ? r + 's' : '') : Math.floor(m / 60) + 'h' + (m % 60) + 'm'; };
const hm = (t) => t ? new Date(t).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '';
const hms = (t) => t ? new Date(t).toLocaleTimeString('zh-CN', { hour12: false }) : '';
const base = (p) => { const s = String(p || '').replace(/[\\/]+$/, ''); return s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1); };
const dirOf = (p) => { const s = String(p || ''); const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')); return i > 0 ? s.slice(0, i) : ''; };
const one = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
const unclip = (s) => String(s || '').replace(/…（共 \d+ 字）$/, '');

function call(action, input = {}) {
  return new Promise((resolve, reject) => {
    const id = 'rg_' + (++seq);
    // The native picker owns its lifetime, including dismissal via Escape.
    const nativePicker = action === 'pickModel' || action === 'pickHistory' || (action === 'modelConfig' && input?.mode === 'pick');
    const timer = nativePicker ? undefined : setTimeout(() => {
      if (pending.delete(id)) reject(new Error('超时'));
    }, 30000);
    pending.set(id, { resolve, reject, timer });
    vscode.postMessage({ type: 'action', id, action, input });
  });
}
window.addEventListener('message', (ev) => {
  const m = ev.data; if (!m || typeof m !== 'object') return;
  if (m.type === 'result') { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); clearTimeout(p.timer); if (m.error) p.reject(new Error(m.error)); else p.resolve(m.value); return; }
  if (m.type === 'state') {
    if (opening) queuedPage = m.value;
    else applyPage(m.value);
  }
  if (m.type === 'blueprint') {
    if (opening) queuedBoard = m.value;
    else board?.receive(m.value);
  }
  if (m.type === 'panelVisibility') {
    if (m.visible) board?.onPanelVisible?.();
    else board?.hide?.();
    return;
  }
  if (m.type === 'openBlueprintNode' && m.projectId && m.nodeId) {
    if (opening) {
      if (m.board) queuedBoard = m.board;
      queuedOpenNode = { projectId: m.projectId, nodeId: m.nodeId };
    } else {
      if (m.board) board?.receive(m.board);
      if ($('bp-app').hidden) switchPage(false);
      board?.returnToNode(m.projectId, m.nodeId);
    }
  }
});

function applyPage(page, initial = false) {
  renderApprovals(bpStandalone ? [] : page?.approvals);
  const f = page?.focus, fresh = f && f.at > lastFocusAt;
  if (!initial && !fresh) return;
  if (fresh) lastFocusAt = f.at;
  // Always open Blueprint canvas unless an explicit non-blueprint runGraph focus was requested.
  if (!window.__ALLDE_BOOT_BP__?.standalone && fresh && f.kind !== 'blueprint') switchPage(true, f.key ? f : null);
  else if ($('bp-app').hidden) switchPage(false);
  else persist();
}

async function openBlueprint() {
  opening = true;
  try {
    const { board: initial, page, openNode } = await call('blueprintOpen');
    applyPage(queuedPage?.focus?.at > page?.focus?.at ? queuedPage : page, true);
    if (openNode && !queuedOpenNode) queuedOpenNode = openNode;
    return queuedBoard && queuedBoard.revision >= initial.revision ? queuedBoard : initial;
  } finally {
    const targetNode = queuedOpenNode;
    opening = false;
    queuedBoard = queuedPage = queuedOpenNode = undefined;
    document.body.removeAttribute('data-bp-opening');
    if (targetNode?.projectId && targetNode?.nodeId) {
      requestAnimationFrame(() => {
        if ($('bp-app').hidden) switchPage(false);
        board?.returnToNode(targetNode.projectId, targetNode.nodeId);
      });
    }
  }
}

// hark-approval-r3-20261129: 等待人工确认的工作流——页面顶部的审批条（批准 / 拒绝 / 取消运行），通知关掉后也能在这里处理。
function renderApprovals(list) {
  let box = $('wf-approvals');
  if (!Array.isArray(list) || !list.length) { if (box) box.remove(); return; }
  if (!box) {
    box = el('section', 'wf-approvals'); box.id = 'wf-approvals'; box.setAttribute('aria-label', '工作流审批');
    document.querySelector('.bp-bar').after(box);
  }
  box.textContent = '';
  for (const a of list) {
    const card = el('div', 'wk-row wf-approval');
    const text = el('div', 'wk-grow wk-wrap-any');
    const title = el('h3', '', a.workflowName + ' · ' + a.stepName);
    const msg = el('div', 'bp-text', a.message || '');
    const due = el('div', 'wk-field-hint', (a.deadline ? '截止 ' + new Date(a.deadline).toLocaleString('zh-CN', { hour12: false }) + '，' : '') + '超时自动拒绝');
    text.append(title, msg, due); card.appendChild(text);
    const btn = (label, decision, primary) => { const b = el('button', primary ? 'wk-btn primary' : 'wk-btn', label);
      b.addEventListener('click', async () => { for (const x of card.querySelectorAll('button')) x.disabled = true; try { await call(decision === 'cancel' ? 'cancelFlow' : 'approvalDecide', { runId: a.runId, decision }); card.remove(); } catch (e) { for (const x of card.querySelectorAll('button')) x.disabled = false; due.textContent = String(e.message || e); } });
      return b; };
    card.append(btn('批准', 'approve', true), btn('拒绝', 'reject'), btn('取消运行', 'cancel'));
    box.appendChild(card);
  }
}

let graphRequest = 0;
async function load(force) {
  if ($('rg-replay').hidden || !src || (busy && !force)) return;
  busy = true; const want = src, request = ++graphRequest;
  try {
    if (want.kind === 'blueprint') {
      // The canvas owns the live project. Opening another record must not switch it.
      const live = board?.replayState();
      const data = live?.current?.id === want.key ? live : await call('blueprint', { op: 'replay', id: want.key });
      if (request !== graphRequest || src !== want) return;
      const latest = board?.replayState();
      renderProject(latest?.current?.id === want.key ? latest : data);
      return;
    }
    const g = await call('graph', { kind: want.kind, key: want.key, sig: force ? '' : graphSig });
    if (request !== graphRequest || src !== want) return;
    if (!g) { graph = null; graphSig = ''; render('这条记录暂时不可用'); }
    else if (!g.same && (force || g.sig !== graphSig)) { graph = g; graphSig = g.sig; render(); }
  } catch (e) {
    if (request === graphRequest && src === want) { graph = null; graphSig = ''; render(String(e.message || e)); }
  } finally {
    if (request === graphRequest) {
      busy = false; clearTimeout(gTimer);
      if (want.kind !== 'blueprint' && !$('rg-replay').hidden && !document.hidden) gTimer = setTimeout(() => load(false), graph && graph.active ? 1200 : 6000);
    }
  }
}

// ---------- 读懂每一步：参数、网页链接、文件、补丁 ----------
function parseJSON(v) { if (v && typeof v === 'object') return v; const t = unclip(v).trim(); if (!t || (t[0] !== '{' && t[0] !== '[')) return null; try { return JSON.parse(t); } catch { return null; } }
function argOf(input, keys) {
  const j = parseJSON(input);
  if (j && typeof j === 'object' && !Array.isArray(j)) for (const k of keys) { const v = j[k]; if (typeof v === 'string' && v.trim()) return v; if (Array.isArray(v) && v.length && typeof v[0] === 'string') return v.join(' '); }
  const s = String(input || '');
  for (const k of keys) { const m = s.match(new RegExp('"' + k + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"')); if (m) { try { return JSON.parse('"' + m[1] + '"'); } catch { return m[1]; } } }
  return '';
}
function typeOf(s) {
  const t = String(s.tool || '').toLowerCase(), l = String(s.label || '').toLowerCase(), both = t + ' ' + l;
  if (s.type === 'web') return /search|搜索|query|serp|tavily|exa|bing|google|brave|duckduck/.test(both) && !/fetch|open|打开/.test(t) ? 'websearch' : 'webpage';
  if (s.type === 'search' && /web|tavily|exa_|serp|bing|google|brave|duckduck|internet|网页/.test(both)) return 'websearch';
  if ((s.type === 'tool' || s.type === 'mcp') && /web_?search|search_?web|websearch/.test(t)) return 'websearch';
  if ((s.type === 'tool' || s.type === 'mcp') && /fetch|browser|webpage|url/.test(t)) return 'webpage';
  if ((s.type === 'tool' || s.type === 'mcp' || s.type === 'talk') && /^(chat_send|chat_read|chat_wait|chat_join|bridge_send_message)$/.test(t.split('__').pop())) return 'talk';
  return s.type;
}
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
function linksOf(s) {
  if (s._links) return s._links;
  const out = [], seen = new Set();
  const add = (url, title, snip) => {
    url = String(url || '').trim().replace(/[)\].,;:'"，。]+$/, '');
    if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(url) || seen.has(url) || out.length >= 24) return;
    seen.add(url); out.push({ url, title: one(title || '', 140), snip: one(snip || '', 260) });
  };
  const walk = (v, d) => {
    if (!v || d > 7 || out.length >= 24) return;
    if (Array.isArray(v)) { for (const x of v) walk(x, d + 1); return; }
    if (typeof v === 'object') {
      const u = v.url || v.link || v.href || v.uri || v.source;
      if (typeof u === 'string') add(u, v.title || v.name || v.headline || v.site_name, v.snippet || v.description || v.content || v.text || v.summary || v.excerpt);
      for (const k in v) if (v[k] && typeof v[k] === 'object') walk(v[k], d + 1);
    }
  };
  if (s.type === 'webpage') add(argOf(s.input, ['url', 'uri', 'href', 'link']), '');
  for (const x of [s.output, s.input]) { const j = parseJSON(x); if (j) walk(j, 0); }
  const text = unclip(s.output);
  for (const m of text.matchAll(/\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)/g)) add(m[2], m[1]);
  const lines = text.split(/\r?\n/);
  lines.forEach((ln, i) => {
    for (const m of ln.matchAll(/https?:\/\/[^\s<>"'`)\]，。]+/g)) {
      let title = ln.replace(m[0], '').replace(/[\[\]()]/g, ' ').replace(/^[\s\-*\d.#:|>]+/, '').replace(/(URL|Url|url|Link|link|链接|来源|Source|source)\s*[:：]?\s*$/, '').trim();
      if (title.length < 3 && i > 0) title = lines[i - 1].replace(/^[\s\-*\d.#>]+/, '').replace(/^(Title|标题)\s*[:：]\s*/i, '').trim();
      const nx = lines[i + 1] || '';
      add(m[0], title, /https?:\/\//.test(nx) ? '' : nx.replace(/^(Snippet|摘要|Description|Content)\s*[:：]\s*/i, ''));
    }
  });
  for (const m of String(s.label || '').matchAll(/https?:\/\/[^\s，。]+/g)) add(m[0], '');
  return (s._links = out);
}
function queryOf(s) {
  const q = argOf(s.input, ['query', 'q', 'search_term', 'searchQuery', 'search_query', 'keywords', 'pattern', 'regex', 'text', 'patterns', 'glob']);
  if (q) return q;
  const m = String(s.label || '').match(/(?:搜索|找文件|Searched(?: for)?|Searching(?: for)?|search(?:ed)?(?: for)?)\s*[:：]?\s*[`"“']?([^`"”']+)[`"”']?/i);
  return m ? m[1].trim() : '';
}
function pathsOf(s) {
  const out = [...(s.paths || [])];
  const add = (p) => { p = String(p || '').trim(); if (p && !out.includes(p) && out.length < 40) out.push(p); };
  const j = parseJSON(s.input);
  if (j && typeof j === 'object') {
    for (const k of ['path', 'filePath', 'file_path', 'file', 'target_file']) if (typeof j[k] === 'string') add(j[k]);
    for (const k of ['files', 'paths', 'filePaths']) if (Array.isArray(j[k])) for (const f of j[k]) add(typeof f === 'string' ? f : f && f.path);
  }
  for (const m of unclip(s.input).matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)) add(m[1]);
  return out;
}
function patchOf(s) {
  const raw = argOf(s.input, ['patch', 'diff', 'input']) || (/^\*\*\* Begin Patch/m.test(unclip(s.input)) ? unclip(s.input) : '');
  if (raw && /^(\*\*\* |@@|[-+] )/m.test(raw)) return raw;
  const ns = argOf(s.input, ['new_string', 'newText', 'replacement', 'content']), os = argOf(s.input, ['old_string', 'oldText']);
  if (ns || os) return (os ? os.split('\n').map((l) => '-' + l).join('\n') + '\n' : '') + (ns ? ns.split('\n').map((l) => '+' + l).join('\n') : '');
  return '';
}
function diffStat(p) { let a = 0, d = 0; for (const l of String(p || '').split('\n')) { if (/^\+(?!\+\+)/.test(l)) a++; else if (/^-(?!--)/.test(l)) d++; } return { a, d }; }
function chatMsgs(s) {
  const out = [];
  const j = parseJSON(s.output);
  const arr = j && (Array.isArray(j) ? j : Array.isArray(j.messages) ? j.messages : Array.isArray(j.structuredContent?.messages) ? j.structuredContent.messages : null);
  if (arr) for (const m of arr.slice(-30)) if (m && typeof m === 'object') { const t = m.text ?? m.body ?? m.content ?? m.message; if (typeof t === 'string' && t.trim()) out.push({ who: String(m.from ?? m.name ?? m.sender ?? m.author ?? m.ai ?? '成员'), text: t, at: m.at || m.time || m.ts || null, me: false }); }
  const sent = argOf(s.input, ['text', 'body', 'message']);
  if ((sent && /send|bridge_send/.test(String(s.tool || ''))) || (sent && !out.length && s.type === 'talk')) out.push({ who: '我', text: sent, me: true });
  return out;
}
function cmdOf(s) { return argOf(s.input, ['command', 'commandLine', 'cmd', 'script']) || (s.type === 'command' ? unclip(s.input) : '') || String(s.label || '').replace(/^命令[:：]\s*/, ''); }

// 文件类型小标（颜色只用来区分）
const EXT = { ts: '#3178c6', tsx: '#3178c6', js: '#e5c100', mjs: '#e5c100', cjs: '#e5c100', jsx: '#e5c100', json: '#cbcb41', md: '#519aba', py: '#3572a5', css: '#a86ed4', html: '#e44d26', go: '#00add8', rs: '#dea584', java: '#b07219', cs: '#178600', cpp: '#f34b7d', c: '#555', h: '#a074c4', sh: '#89e051', ps1: '#4a7bbd', cmd: '#c1f12e', bat: '#c1f12e', yml: '#cb171e', yaml: '#cb171e', toml: '#9c4221', txt: '#8a8a8a', log: '#8a8a8a', svg: '#ffb13b', png: '#a074c4', jpg: '#a074c4', vue: '#41b883', sql: '#e38c00' };
function fileBadge(p) { const e = (base(p).split('.').pop() || '').toLowerCase(); const b = el('span', 'fb', e && e !== base(p).toLowerCase() ? e.slice(0, 4) : '·'); b.style.setProperty('--fc', EXT[e] || '#7a7a7a'); return b; }
const hue = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `hsl(${h % 360} 55% 42%)`; };
const favCache = new Map(); // host → 'ok:url' | 'bad'
function fav(url, size) {
  const h = host(url), w = el('span', 'fav'); w.style.width = w.style.height = (size || 16) + 'px';
  const letter = el('span', 'fl', (h.replace(/^[^a-z0-9]+/i, '')[0] || '?').toUpperCase()); letter.style.background = hue(h); w.append(letter);
  if (!h) return w;
  const c = favCache.get(h);
  if (c === 'bad') return w;
  const srcs = c ? [c.slice(3)] : ['https://www.google.com/s2/favicons?sz=64&domain=' + encodeURIComponent(h), 'https://icons.duckduckgo.com/ip3/' + encodeURIComponent(h) + '.ico'];
  const tryNext = (i) => {
    if (i >= srcs.length) { favCache.set(h, 'bad'); return; }
    const img = new Image(); img.alt = ''; img.referrerPolicy = 'no-referrer'; img.decoding = 'async';
    img.onload = () => { if (img.naturalWidth > 1) { favCache.set(h, 'ok:' + srcs[i]); w.replaceChildren(img); } else tryNext(i + 1); };
    img.onerror = () => tryNext(i + 1);
    img.src = srcs[i];
  };
  tryNext(0);
  return w;
}
function favStack(links, n) { const d = el('span', 'favs'); const hs = []; for (const l of links) { const h = host(l.url); if (h && !hs.includes(h)) hs.push(h); if (hs.length >= n) break; } for (const h of hs) d.append(fav('https://' + h, 14)); return d; }
const openUrl = (u) => call('openUrl', { url: u }).catch(() => {});
function __ocArenaToast(el,msg,forceErr){
  const text=String(msg??"").trim();
  if(text)vscode.postMessage({type:"allde.notice",text,error:!!forceErr});
}
const openFile = (p) => call('openFile', { path: p }).catch((e) => toast(e.message, true));
const copy = (t) => call('copy', { text: t }).then(() => toast('已复制')).catch(() => {});
// allde-media-20261210：节点里的图片、音视频、PDF、HTML、文档和网页用共享渲染器 rich-content.js 画出来（不再只有文字）。
// 本地文件经扩展宿主解析成 webview 地址；内容异步加载完后按新高度重新排版。
const RX = window.AllDeRich || null, rxHost = RX ? RX.actionHost(vscode, 'rxa_') : null;
const RICH_TYPES = new Set(['reply', 'command', 'tool', 'mcp', 'read', 'agent', 'web', 'progress', 'talk']);
let rxRaf = 0;
function rxResize() { if (rxRaf || reading) return; rxRaf = requestAnimationFrame(() => { rxRaf = 0; if (!L || reading) return; let changed = false; for (const n of L.nodes) { if (!n.el || !n.el.isConnected) continue; const h = Math.max(NH, Math.ceil(n.el.offsetHeight)); if (h !== n.h) { n.h = h; changed = true; } } if (changed) { place(); paint(); dimNodes(); } }); }
const rxOpts = (n, extra) => ({ onResize: rxResize, open: isOpen(n), width: Math.max(220, (n.w || WIDE) - 36), webHeight: 380, ...extra });
function richBox(n, texts, extra = {}) {
  if (!RX) return null;
  const t = texts.filter(Boolean).map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join('\n').slice(0, 400000);
  const skip = new Set(); for (const m of t.matchAll(IMG_RE)) if (extra.skipImg) skip.add(m[0].toLowerCase());
  return RX.previews(t, rxHost, rxOpts(n, { web: false, max: isOpen(n) ? 12 : 4, skip, ...extra }));
}
function richWeb(n, url, title, snip) { if (!RX || !url) return null; const d = RX.detect({ src: url, title }); if (!d) return null; if (d.kind === 'web') d.snip = snip || ''; return RX.render(d, rxHost, rxOpts(n)); }
function toast(t, isErr) { __ocArenaToast($('toast'), t, !!isErr); }

// ---------- 布局：一轮一行，子代理各占一条泳道；卡片高度按内容量出来 ----------
function stepsOf(turn) {
  const out = [];
  for (const raw of turn.steps || []) {
    const s0 = { ...raw }; s0.type = typeOf(s0);
    const s = { ...s0, members: [s0] }, last = out[out.length - 1];
    if (last && !s.board && last.status === s.status && (last.lane || '') === (s.lane || '') && last.type === s.type && AGG.has(s.type) && toolKey(s) === toolKey(last.members[0])) {
      last.members.push(s0);
      if (s0.status === 'error') last.status = 'error'; else if (s0.status === 'running' && last.status !== 'error') last.status = 'running';
      if (typeof s0.durationMs === 'number') last.durationMs = (last.durationMs || 0) + s0.durationMs;
      continue;
    }
    out.push(s);
  }
  for (const x of out) if (x.members.length > 1) { x.agg = true; x.id = 'agg:' + x.members[0].id; x.label = (TYPES[x.type] || TYPES.tool).label + ' ×' + x.members.length; }
  return out;
}
// 第一步：只决定节点、连线和所在行 / 泳道；第二步量完卡片高度再定坐标
function plan() {
  const nodes = [], edges = [], rows = [];
  (graph.turns || []).forEach((t, ti) => {
    const steps = stepsOf(t), laneIds = [];
    for (const s of steps) if (s.lane && !laneIds.includes(s.lane)) laneIds.push(s.lane);
    const row = { ti, t, steps, laneIds, laneNames: {}, main: [], lanes: new Map() };
    rows.push(row);
    const turnKey = graph.kind === 'blueprint' ? t.id : graph.kind === 'ai' ? 'ai:' + (t.id ?? ti) : 't' + ti;
    const start = { id: turnKey + ':s', kind: 'user', type: 'user', w: String(t.user || '').length > 120 || (t.attachments || []).length ? WIDE : TW, label: graph.kind === 'chat' ? '提问' : (t.title || '开始'), status: 'ok', turn: t, row, lane: '' };
    nodes.push(start); row.main.push(start);
    let prev = start; const ls = new Map();
    for (const s of steps) {
      // Live member replies can reuse an archived turn's local step IDs.
      const id = graph.kind === 'ai' ? `${turnKey}:${s.id}` : s.id;
      const n = { id, kind: 'step', type: s.type, w: s.type === 'think' || s.type === 'reply' ? WIDE : NW, s, status: s.status, turn: t, row, lane: s.lane || '' };
      nodes.push(n);
      if (!s.lane) {
        edges.push({ a: prev, b: n, live: s.status === 'running' });
        for (const st of ls.values()) if (!st.joined && st.prev && st.done) { edges.push({ a: st.prev, b: n, fork: true }); st.joined = true; }
        prev = n; row.main.push(n);
      } else {
        let st = ls.get(s.lane);
        if (!st) { st = { prev: null, from: prev }; ls.set(s.lane, st); row.laneNames[s.lane] = s.laneName || '子代理 ' + (laneIds.indexOf(s.lane) + 1); }
        edges.push({ a: st.prev || st.from, b: n, fork: !st.prev, live: s.status === 'running' });
        st.prev = n; st.done = s.status !== 'running';
        if (!row.lanes.has(s.lane)) row.lanes.set(s.lane, []); row.lanes.get(s.lane).push(n);
      }
    }
    const end = { id: turnKey + ':e', kind: 'end', type: t.state === 'error' ? 'warn' : 'end', w: NW - 40, label: STATUS[t.state] || '结束', status: t.state, turn: t, row, lane: '' };
    nodes.push(end); edges.push({ a: prev, b: end, live: t.state === 'running' }); row.main.push(end); row.end = end;
    for (const st of ls.values()) if (!st.joined && st.prev) edges.push({ a: st.prev, b: end, fork: true });
  });
  return { nodes, edges, rows, lanes: [] };
}
const SUMMARY_HEIGHT = 112;
// 让长记录的总宽高接近视口；用偶数列减少执行中反复换行。缩放不改变拓扑。
function replayColumns() {
  const ratio = vp.clientHeight ? vp.clientWidth / vp.clientHeight : 1.8;
  const aspect = Math.max(1.4, Math.min(2.5, ratio));
  const area = L.nodes.length * (SUMMARY_HEIGHT + HEAD_H + ROW_GAP) / (NW + GX);
  return Math.max(4, 2 * Math.ceil(Math.sqrt(area * aspect) / 2));
}

// plan 按目标节点顺序产生边。取所有前驱的最右列，保证分支在分叉后、汇合在分支后。
function replayBands(limit) {
  const bands = [];
  for (const n of L.nodes) n.rank = 0;
  for (const { a, b } of L.edges) b.rank = Math.max(b.rank, a.rank + 1);
  for (const row of L.rows) {
    const columns = [];
    const add = n => (columns[n.rank] ||= []).push(n);
    row.main.forEach(add);
    for (const lane of row.lanes.values()) lane.forEach(add);
    // 短轮次可并排，但不在两轮之间虚构连线。长轮次独立起行，避免尾部孤卡。
    let band = bands[bands.length - 1];
    for (let i = 0; i < columns.length;) {
      if (!band || i || band.columns.length + columns.length > limit) {
        band = { columns: [], sections: [], index: bands.length };
        bands.push(band);
      }
      const count = columns.length - i === limit + 1 ? limit - 1 : Math.min(limit, columns.length - i);
      band.sections.push({ row, first: columns[i][0], offset: i, count, total: columns.length });
      band.columns.push(...columns.slice(i, i + count));
      i += count;
    }
  }
  return bands;
}

function place() {
  L.columns = replayColumns();
  L.lanes = []; L.sections = []; L.right = PAD;
  let y = PAD;
  for (const band of replayBands(L.columns)) {
    const main = [], tracks = new Map();
    let x = PAD;
    band.top = y;
    for (const column of band.columns) {
      const width = column.reduce((w, n) => Math.max(w, n.w), 0);
      for (const n of column) {
        n.x = x; n.outX = x + width + GX / 2; n.band = band;
        if (!n.lane) main.push(n);
        else {
          const lane = n.row.lanes.get(n.lane);
          if (!tracks.has(lane)) tracks.set(lane, []);
          tracks.get(lane).push(n);
        }
      }
      x += width + GX;
    }
    L.right = Math.max(L.right, x - GX);
    for (const section of band.sections) L.sections.push({ ...section, x: section.first.x, y });
    y += HEAD_H;
    // 各行只为实际出现的分支留位；展开卡片只撑开所在轨道。
    const stack = nodes => {
      let height = 0;
      for (const n of nodes) { n.y = y; height = Math.max(height, n.h); }
      y += height;
    };
    stack(main);
    for (const nodes of tracks.values()) {
      const first = nodes[0];
      y += LANE_GAP;
      L.lanes.push({ x: first.x, y: y - 21, text: first.row.laneNames[first.lane] });
      stack(nodes);
    }
    band.bottom = y;
    y += ROW_GAP;
  }
  for (const n of L.nodes) { const m = moved[n.id]; if (m) { n.x = m.x; n.y = m.y; } }
}
function bounds() {
  let x0 = PAD - GX / 2, y0 = PAD - ROW_GAP / 2, x1 = L.right + 34, y1 = PAD;
  for (const n of L.nodes) {
    x0 = Math.min(x0, n.x - GX / 2); y0 = Math.min(y0, n.y - HEAD_H);
    x1 = Math.max(x1, n.x + n.w + GX / 2); y1 = Math.max(y1, n.y + n.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---------- 顶栏：标题、统计、筛选、查找 ----------
function renderTop() {
  const top = $('top');
  if (!graph) { top.hidden = true; top.replaceChildren(); return; }
  // Leave the live search field connected while polling, including during IME composition.
  const controls = top.querySelector('.rg-right');
  for (const child of [...top.children]) if (child !== controls) child.remove();
  top.hidden = false;
  const t = el('div', 'rg-title');
  t.title = graph.title || '过程回放';
  t.append(icon(graph.kind === 'chat' ? 'comment' : graph.kind === 'blueprint' ? 'type-hierarchy' : 'organization'), el('b', '', one(t.title, 100)));
  if (graph.client) t.append(el('span', 'tag', graph.client));
  if (graph.active) { const r = el('span', 'tag live'); r.append(el('i', 'dot'), document.createTextNode('运行中')); t.append(r); }
  top.insertBefore(t, controls);
  const cnt = {}; let all = 0, ms = 0; const sites = new Set(), files = new Set(); let errs = 0;
  for (const tr of graph.turns || []) {
    if (typeof tr.durationMs === 'number') ms += tr.durationMs;
    for (const raw of tr.steps || []) {
      const ty = typeOf(raw); cnt[ty] = (cnt[ty] || 0) + 1; all++; if (raw.status === 'error') errs++;
      if (!reading && (ty === 'websearch' || ty === 'webpage')) for (const l of linksOf({ ...raw, type: ty })) sites.add(host(l.url));
      if (!reading && ty === 'edit') for (const p of pathsOf(raw)) files.add(p);
    }
  }
  const st = el('div', 'rg-stats');
  st.append(el('span', '', (graph.turns || []).length + (graph.kind === 'blueprint' ? ' 个节点 · ' : ' 轮 · ') + all + ' 步'));
  if (ms && graph.kind !== 'blueprint') st.append(el('span', '', dur(ms)));
  if (sites.size) st.append(el('span', '', sites.size + ' 个网站'));
  if (files.size) st.append(el('span', '', '改 ' + files.size + ' 个文件'));
  if (errs) st.append(el('span', 'bad', errs + ' 处失败'));
  top.insertBefore(st, controls);
  if (reading) { if (!controls && L) top.append(readerControls()); return; }
  const chips = el('div', 'rg-chips');
  for (const ty of FILTERS) {
    if (!cnt[ty]) continue; const T = TYPES[ty];
    const b = el('button', 'wk-btn ghost sm'); b.type = 'button'; b.setAttribute('aria-pressed', String(!hidden.has(ty))); b.title = (hidden.has(ty) ? '显示' : '淡化') + '「' + T.label + '」';
    b.style.setProperty('--tone', T.c);
    b.append(icon(T.icon), el('span', '', T.label), el('span', 'wk-count', String(cnt[ty])));
    b.onclick = () => {
      if (hidden.has(ty)) hidden.delete(ty); else hidden.add(ty);
      b.setAttribute('aria-pressed', String(!hidden.has(ty)));
      b.title = (hidden.has(ty) ? '显示' : '淡化') + '「' + T.label + '」';
      persist(); dimNodes();
    };
    chips.append(b);
  }
  top.insertBefore(chips, controls);
  if (controls) {
    controls.querySelector('.rg-expand-label').textContent = allOpen ? '全部收起' : '全部展开';
    return;
  }
  const right = el('div', 'rg-right');
  right.append(viewSwitch());
  const search = el('label', 'wk-search rg-q');
  const q = el('input', 'wk-input'); q.type = 'search'; q.placeholder = '查找步骤…'; q.value = query;
  q.setAttribute('aria-label', '查找步骤'); search.append(icon('search'), q);
  q.oninput = () => { query = q.value.trim().toLowerCase(); dimNodes(); };
  q.title = 'Enter 下一项，Shift + Enter 上一项';
  q.onkeydown = e => {
    e.stopPropagation(); if (e.isComposing || e.key !== 'Enter' || !L) return;
    const found = L.nodes.filter(n => n.kind === 'step' && !hidden.has(n.type) && matchQ(n));
    if (!found.length) return;
    const i = found.findIndex(n => n.id === selId), step = e.shiftKey ? -1 : 1;
    select(found[((i < 0 && e.shiftKey ? 0 : i) + step + found.length) % found.length], true);
  };
  const ex = el('button', 'wk-btn ghost'); ex.type = 'button'; ex.title = '展开 / 收起所有卡片'; ex.append(icon('list-tree'), el('span', 'rg-expand-label', allOpen ? '全部收起' : '全部展开'));
  ex.onclick = () => { allOpen = !allOpen; expanded.clear(); persist(); render(); };
  const fl = el('button', 'wk-btn ghost'); fl.type = 'button'; fl.title = '有新步骤时自动跟到最新'; fl.setAttribute('aria-pressed', String(follow)); fl.append(icon('pin'), el('span', '', '跟随最新'));
  fl.onclick = () => { follow = !follow; persist(); fl.setAttribute('aria-pressed', String(follow)); if (follow) { userMoved = false; last(); } };
  ex.setAttribute('aria-label', ex.title); fl.setAttribute('aria-label', fl.title);
  right.append(search, ex, fl);
  if (graph.kind === 'chat') { const oc = el('button', 'wk-btn ghost'); oc.type = 'button'; oc.title = '打开这个对话'; oc.append(icon('comment'), el('span', '', '打开对话')); oc.onclick = () => call('openChat', { key: graph.key }).catch((e) => toast(e.message)); right.append(oc); }
  top.append(right);
}
function textOfStep(s) {
  const todos = Array.isArray(s.todos) ? s.todos.map(x => typeof x === 'string' ? x : x?.title || x?.step || x?.text || x?.content) : [];
  return [s.label, s.detail, s.tool, s.laneName, s.error, s.input, s.output, ...(s.paths || []), ...todos].join('\n').toLowerCase();
}
function matchQ(n) { if (!query) return true; if (n.kind !== 'step') return true; const s = n.s; return (s.members || [s]).some((m) => textOfStep(m).includes(query)); }
function dimNodes() { if (!L) return; for (const n of L.nodes) if (n.el) n.el.classList.toggle('dim', n.kind === 'step' && (hidden.has(n.type) || !matchQ(n))); }

// ---------- 每种工具专门的可视化（按工具名；认不出的走通用输出渲染） ----------
// 原生工具的输出格式见 extensions/allde/src/tool-presentation.ts：key: value 头 + 分段标记。
const toolKey = (s) => String(s.tool || '').split('__').pop().replace(/^(allde|bridge|mcp)_/, '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
const fld = (t, k) => { const m = String(t || '').match(new RegExp('^' + k + ':\\s*(.+)$', 'm')); return m ? m[1].trim().replace(/^"(.*)"$/, '$1') : ''; };
const num = (t, k) => { const v = parseInt(fld(t, k), 10); return isFinite(v) ? v : null; };
const between = (t, a, b) => { t = String(t || ''); const i = t.indexOf(a); if (i < 0) return ''; const j = t.indexOf(b, i + a.length); return t.slice(i + a.length, j >= 0 ? j : undefined).replace(/^\r?\n/, '').replace(/\r?\n$/, ''); };
const stripAnsi = (s) => String(s || '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '');
const IMG_RE = /(https?:\/\/[^\s"'<>)]+\.(?:png|jpe?g|gif|webp|svg)(?:\?[^\s"'<>)]*)?|data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]{40,})/gi;

function metrics(pairs) { const m = el('div', 'mets'); for (const [k, v, cls] of pairs) { if (v === null || v === undefined || v === '') continue; const c = el('span', 'met' + (cls ? ' ' + cls : '')); c.append(el('b', '', String(v)), document.createTextNode(k)); m.append(c); } return m.childNodes.length ? m : null; }
function chips(list, cls) { const d = el('div', 'chips2'); for (const x of list) { if (!x) continue; d.append(el('span', 'c2' + (cls ? ' ' + cls : ''), x)); } return d.childNodes.length ? d : null; }
function scopeLine(label, pattern, scope) { const q = el('div', 'qbox mono'); q.append(icon(label === 'find' ? 'file-submodule' : 'search'), el('span', 'qt', pattern || '（全部）')); if (scope && scope !== '.') q.append(el('span', 'scope', '在 ' + scope)); return q; }
// 路径列表画成目录树
function tree(paths, n, cap, dirs) {
  const open = isOpen(n), show = open ? paths.slice(0, 300) : paths.slice(0, cap), box = el('div', 'tree');
  const groups = new Map(); for (const p of show) { const d = dirOf(p.path || p) || '.'; if (!groups.has(d)) groups.set(d, []); groups.get(d).push(p); }
  for (const [d, list] of groups) {
    if (groups.size > 1 || d !== '.') { const h = el('div', 'tdir'); h.append(icon('folder'), el('span', '', d.replace(/\\/g, '/'))); box.append(h); }
    for (const it of list) {
      const p = it.path || it, isDir = dirs && dirs.has(p), r = el('button', 'tfile' + (groups.size > 1 || d !== '.' ? ' in' : '')); r.type = 'button'; r.title = p;
      r.append(isDir ? icon('folder') : fileBadge(p), el('span', 'fn', base(p) + (isDir ? '/' : '')));
      if (it.note) r.append(el('span', 'fd', it.note));
      if (it.bad) r.classList.add('bad');
      r.onclick = () => openFile(p); box.append(r);
    }
  }
  return { box, rest: paths.length - show.length };
}
// unified diff → 带行号的差异块
function udiff(diff, n, cap) {
  const files = []; let f = null, h = null, ol = 0, nl = 0;
  for (const line of String(diff || '').split(/\r?\n/)) {
    if (line.startsWith('--- ')) { f = { path: '', hunks: [] }; files.push(f); f.path = line.slice(4).replace(/^[ab]\//, ''); continue; }
    if (line.startsWith('+++ ') && f) { const p = line.slice(4).replace(/^[ab]\//, ''); if (p !== '/dev/null') f.path = p; continue; }
    const m = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
    if (m) { if (!f) { f = { path: '', hunks: [] }; files.push(f); } ol = +m[1]; nl = +m[2]; h = { head: m[3].trim(), lines: [] }; f.hunks.push(h); continue; }
    if (!h) continue; const k = line[0];
    if (k === '+') h.lines.push({ k: 'a', n: nl++, t: line.slice(1) }); else if (k === '-') h.lines.push({ k: 'd', n: ol++, t: line.slice(1) }); else if (k === ' ') { h.lines.push({ k: '', n: nl, t: line.slice(1) }); ol++; nl++; }
  }
  if (!files.length) return null;
  const open = isOpen(n), box = el('div', 'udiff'); let used = 0, total = 0;
  for (const fl of files) for (const hk of fl.hunks) total += hk.lines.length;
  for (const fl of files) {
    if (files.length > 1 && fl.path) { const fh = el('button', 'udf'); fh.type = 'button'; fh.append(fileBadge(fl.path), el('span', 'fn', base(fl.path))); fh.onclick = () => openFile(fl.path); box.append(fh); }
    for (const hk of fl.hunks) {
      if (!open && used >= cap) break;
      if (hk.head) box.append(el('div', 'uh', '@@ ' + hk.head));
      for (const l of hk.lines) { if (!open && used >= cap) break; if (open && used >= 600) break; const r = el('div', 'ul ' + l.k); r.append(el('span', 'un', String(l.n)), el('span', 'um', l.k === 'a' ? '+' : l.k === 'd' ? '−' : ' '), el('span', 'ut', l.t || ' ')); box.append(r); used++; }
    }
  }
  return { box, rest: total - used };
}
// 迷你 markdown：标题、列表、任务框、代码块、表格、引用、粗体 / 行内代码 / 链接
function md(text, n, capLines) {
  const lines = unclip(text).replace(/\r/g, '').split('\n'), open = isOpen(n), box = el('div', 'md');
  const lim = open ? 20000 : capLines; let i = 0, used = 0;
  const inline = (s, into) => { const re = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g; let last = 0; for (const m of s.matchAll(re)) { if (m.index > last) into.append(document.createTextNode(s.slice(last, m.index))); const t = m[0]; if (t[0] === '`') into.append(el('code', '', t.slice(1, -1))); else if (t[0] === '*') into.append(el('b', '', t.slice(2, -2))); else { const mm = t.match(/^\[([^\]]+)\]\((.+)\)$/); const a = el('a', 'mdl'); a.href = '#'; a.append(fav(mm[2], 12), document.createTextNode(' ' + mm[1])); a.title = mm[2]; a.onclick = (e) => { e.preventDefault(); openUrl(mm[2]); }; into.append(a); } last = m.index + t.length; } if (last < s.length) into.append(document.createTextNode(s.slice(last))); return into; };
  while (i < lines.length && used < lim) {
    const l = lines[i];
    if (/^```/.test(l)) { const lang = l.slice(3).trim(); const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; const pre = el('div', 'code mdc'); if (lang) pre.append(el('span', 'lang', lang)); const cb = open ? 5000 : Math.max(10, capLines > 100 ? 60 : 10); pre.append(document.createTextNode(buf.slice(0, cb).join('\n') + (buf.length > cb ? '\n…' : ''))); box.append(pre); used += Math.min(buf.length, 10) + 1; continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || '')) { const rows = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())); i++; } rows.splice(1, 1); const tb = el('table', 'mdt'); rows.slice(0, open ? 60 : 6).forEach((r, ri) => { const tr = el('tr'); for (const c of r.slice(0, 6)) tr.append(inline(c, el(ri ? 'td' : 'th'))); tb.append(tr); }); box.append(tb); used += Math.min(rows.length, 6); continue; }
    let m;
    if ((m = l.match(/^(#{1,4})\s+(.*)$/))) box.append(inline(m[2], el('div', 'mh h' + m[1].length)));
    else if ((m = l.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/))) { const r = el('div', 'mli task' + (m[1] !== ' ' ? ' done' : '')); r.append(icon(m[1] !== ' ' ? 'pass-filled' : 'circle-large-outline')); r.append(inline(m[2], el('span'))); box.append(r); }
    else if ((m = l.match(/^(\s*)([-*•]|\d+[.)])\s+(.*)$/))) { const r = el('div', 'mli'); r.style.paddingLeft = (Math.min(m[1].length, 8) * 5 + 12) + 'px'; r.append(el('span', 'bul', /\d/.test(m[2]) ? m[2] : '•')); r.append(inline(m[3], el('span'))); box.append(r); }
    else if ((m = l.match(/^>\s?(.*)$/))) box.append(inline(m[1], el('div', 'mq')));
    else if (l.trim()) box.append(inline(l, el('div', 'mp')));
    else if (box.lastChild && !box.lastChild.classList.contains('gap')) box.append(el('div', 'gap'));
    i++; used++;
  }
  let rest = 0; for (let k = i; k < lines.length; k++) if (lines[k].trim()) rest++;
  return { box, rest };
}
// JSON 结果：对象数组 → 表格；对象 → 键值（两层）；其他 → 代码
function jsonView(v, n) {
  const open = isOpen(n);
  if (Array.isArray(v) && v.length && v.every((x) => x && typeof x === 'object' && !Array.isArray(x))) {
    const keys = []; for (const x of v.slice(0, 20)) for (const k of Object.keys(x)) if (!keys.includes(k) && typeof x[k] !== 'object') keys.push(k);
    const cols = keys.slice(0, open ? 8 : 4), rows = v.slice(0, open ? 100 : 5);
    if (cols.length) { const t = el('table', 'mdt'); const hr = el('tr'); for (const c of cols) hr.append(el('th', '', c)); t.append(hr); for (const r of rows) { const tr = el('tr'); for (const c of cols) { const val = r[c]; const td = el('td'); if (typeof val === 'string' && /^https?:\/\//.test(val)) { const a = el('a', 'mdl'); a.href = '#'; a.append(fav(val, 12), document.createTextNode(' ' + host(val))); a.onclick = (e) => { e.preventDefault(); openUrl(val); }; td.append(a); } else td.textContent = one(val === undefined ? '' : String(val), 60); tr.append(td); } t.append(tr); } return { box: t, rest: v.length - rows.length, word: '行' }; }
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const box = el('div', 'kv'); const ents = Object.entries(v); const show = open ? ents.slice(0, 80) : ents.slice(0, 6);
    for (const [k, val] of show) {
      box.append(el('span', 'k', k));
      if (val && typeof val === 'object') { const inner = Array.isArray(val) ? (val.length + ' 项' + (val.length && typeof val[0] !== 'object' ? '：' + one(val.slice(0, 6).join('、'), 100) : '')) : one(Object.entries(val).slice(0, 4).map(([a, b]) => a + ': ' + (typeof b === 'object' ? '…' : b)).join(' · '), 120); box.append(el('span', 'v sub', inner)); }
      else if (typeof val === 'boolean') { const b = el('span', 'v'); b.append(el('span', 'pill ' + (val ? 'ok' : 'no'), val ? '是' : '否')); box.append(b); }
      else if (typeof val === 'string' && /^https?:\/\//.test(val)) { const b = el('span', 'v'); const a = el('a', 'mdl'); a.href = '#'; a.append(fav(val, 12), document.createTextNode(' ' + one(val, 60))); a.onclick = (e) => { e.preventDefault(); openUrl(val); }; b.append(a); box.append(b); }
      else box.append(el('span', 'v', one(String(val), open ? 2000 : 140)));
    }
    return { box, rest: ents.length - show.length, word: '个字段' };
  }
  return null;
}
// 输出里出现的图片：缩略图
function images(text) { const urls = []; for (const m of String(text || '').matchAll(IMG_RE)) if (!urls.includes(m[0]) && urls.length < 6) urls.push(m[0]); if (!urls.length) return null; const g = el('div', 'imgs'); for (const u of urls) { const b = el('button', 'thumb'); b.type = 'button'; b.title = u.startsWith('data:') ? '图片' : u; const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = u; im.alt = ''; im.onerror = () => { b.replaceChildren(icon('file-media'), el('span', '', u.startsWith('data:') ? '图片' : base(u.split('?')[0]))); b.classList.add('broken'); }; b.append(im); if (!u.startsWith('data:')) b.onclick = () => openUrl(u); g.append(b); } return g; }
// 通用输出：JSON → 表格 / 键值；markdown；图片；链接卡片；否则代码
function smartOut(out, n, capLines) {
  const parts = []; let rest = 0, word = '行'; const t = unclip(out).trim(); if (!t) return { parts, rest, word };
  let j = parseJSON(t);
  if (j && typeof j === 'object' && !Array.isArray(j)) { const sc = j.structuredContent || null; const c = Array.isArray(j.content) ? j.content : null; if (sc && typeof sc === 'object') j = sc; else if (c && c.every((x) => x && x.type)) { const txt = c.filter((x) => x.type === 'text').map((x) => x.text).join('\n'); const imgs = c.filter((x) => x.type === 'image' && x.data); if (imgs.length) { const g = el('div', 'imgs'); for (const im of imgs.slice(0, 4)) { const b = el('div', 'thumb'); const i2 = new Image(); i2.src = 'data:' + (im.mimeType || 'image/png') + ';base64,' + im.data; b.append(i2); g.append(b); } parts.push(g); } const r = smartOut(txt, n, capLines); return { parts: parts.concat(r.parts), rest: r.rest, word: r.word }; } }
  if (j) { const v = jsonView(j, n); if (v) { parts.push(v.box); return { parts, rest: v.rest, word: v.word }; } }
  const im = images(t); if (im) parts.push(im);
  if (/^#{1,4}\s|^\s*[-*]\s|\n#{1,4}\s|\n\s*[-*]\s|```|\|.*\|\n\s*\|?\s*:?-{2,}/.test(t)) { const r = md(t, n, capLines); parts.push(r.box); return { parts, rest: r.rest, word: '行' }; }
  const c = clampText(t, isOpen(n) ? 200 : capLines); parts.push(el('div', 'code', c.shown)); rest = c.rest;
  return { parts, rest, word };
}
// 待办 / 计划
const TODO_IC = { completed: ['pass-filled', 'ok'], done: ['pass-filled', 'ok'], in_progress: ['loading', 'run'], running: ['loading', 'run'], active: ['loading', 'run'], blocked: ['warning', 'warn'], cancelled: ['circle-slash', 'off'], skipped: ['circle-slash', 'off'], failed: ['error', 'bad'] };
function todos(s, n) {
  const j = parseJSON(s.input) || {}; let list = j.todos || j.plan || j.steps || j.items || (Array.isArray(j) ? j : null);
  if (!Array.isArray(list)) { const o = parseJSON(s.output) || {}; list = o.todos || o.plan || o.steps || null; }
  if (!Array.isArray(list) || !list.length) return null;
  const result = taskProgress(list, isOpen(n));
  const note = j.explanation || j.message || j.note; if (note) result.box.append(el('div', 'muted', one(note, 200)));
  return result;
}
function taskProgress(list, open = true) {
  const items = list.map((x) => typeof x === 'string' ? { t: x, st: 'pending' } : { t: x.title || x.content || x.step || x.text || x.name || '', st: String(x.status || x.state || 'pending').toLowerCase() });
  const done = items.filter((x) => /complet|done/.test(x.st)).length, show = open ? items : items.slice(0, 8);
  const wrap = el('div', 'todos');
  const bar = el('div', 'pbar'); const fill = el('i'); fill.style.width = Math.round(done / items.length * 100) + '%'; bar.append(fill); const hd = el('div', 'phd'); hd.append(el('span', '', done + ' / ' + items.length + ' 完成'), bar); wrap.append(hd);
  for (const it of show) { const [ic, cls] = TODO_IC[it.st] || ['circle-large-outline', '']; const r = el('div', 'td ' + cls); r.append(icon(ic), el('span', '', it.t)); wrap.append(r); }
  return { box: wrap, rest: items.length - show.length };
}
const SEV = { error: ['error', 'bad'], warning: ['warning', 'warn'], warn: ['warning', 'warn'], information: ['info', 'info'], info: ['info', 'info'], hint: ['lightbulb', 'info'] };
const SYM = { function: 'symbol-method', method: 'symbol-method', class: 'symbol-class', interface: 'symbol-interface', variable: 'symbol-variable', constant: 'symbol-constant', property: 'symbol-property', field: 'symbol-field', module: 'symbol-namespace', enum: 'symbol-enum', type: 'symbol-structure', constructor: 'symbol-method' };

const TOOL_META = {
  find_files: ['找文件', 'file-submodule'], search_files: ['代码搜索', 'search'], read_files: ['读文件', 'book'], read_image: ['看图片', 'file-media'], list_directory: ['列目录', 'folder-opened'],
  apply_patch: ['改文件', 'edit'], run_command: ['运行命令', 'terminal'], get_command_output: ['读命令输出', 'output'], send_command_input: ['向终端输入', 'keyboard'], cancel_command: ['取消命令', 'debug-stop'],
  get_diagnostics: ['诊断', 'warning'], lsp: ['符号查询', 'symbol-class'], wait: ['等待', 'watch'], confirm: ['等你确认', 'question'], github: ['GitHub', 'github'],
  set_todos: ['待办', 'checklist'], update_plan: ['计划', 'checklist'], report_progress: ['进度', 'checklist'], subagent: ['子代理', 'type-hierarchy'], run_subagent: ['子代理', 'type-hierarchy'], list_agents: ['成员列表', 'organization'],
  browser_open: ['打开浏览器', 'browser'], browser_list: ['浏览器页面', 'browser'], browser_close: ['关闭浏览器', 'browser'], configure_mcp: ['配置 MCP', 'plug'], list_skills: ['技能列表', 'library'],
  workflow_run: ['运行工作流', 'run-all'], workflow_status: ['工作流状态', 'pulse'], workflow_list: ['工作流列表', 'list-unordered'], workflow_get: ['查看工作流', 'symbol-event'], workflow_save: ['保存工作流', 'save'], workflow_delete: ['删除工作流', 'trash'],
  automation_list: ['自动化列表', 'clock'], automation_run_now: ['立即运行自动化', 'clock'], chat_send: ['发消息', 'send'], chat_read: ['读消息', 'comment-discussion'], chat_wait: ['等消息', 'bell'], chat_join: ['加入群聊', 'person-add'],
  duty_report: ['值班汇报', 'report'], duty_wait: ['值班等待', 'bell'], duty_leave: ['下班', 'sign-out'], send_message: ['发消息', 'send'], search_sessions: ['搜索会话', 'history'], checkpoints: ['检查点', 'git-commit'], spec: ['规格', 'file-code'],
  web_search: ['网页搜索', 'globe'], fetch_webpage: ['打开网页', 'link-external'], web_fetch: ['打开网页', 'link-external'], fetch_url: ['打开网页', 'link-external']
};
function refsBox(list, title) {
  const box = el('div', 'refs'); box.append(el('div', 'lbl', title || '引用'));
  const row = el('div', 'sites');
  for (const x of list.slice(0, 40)) { const p = String(x.path || ''); const b = el('button', 'site'); b.type = 'button'; b.title = p || x.name; if (/^https?:/.test(p)) { b.append(fav(p, 14), el('span', '', x.name || host(p))); b.onclick = () => openUrl(p); } else { b.append(x.kind === 'image' ? icon('file-media') : fileBadge(p || x.name), el('span', '', x.name || base(p))); if (p) b.onclick = () => openFile(p); } row.append(b); }
  box.append(row); return box;
}
// 返回 null 表示这个工具没有专门的画法
const VIZ = {
  find_files(s, n) {
    const o = unclip(s.output), sec = o.includes('--- FILES ---') ? o.split('--- FILES ---')[1] : '';
    const paths = sec.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^===|^NOTE:|^\(no matching/.test(l));
    const parts = [scopeLine('find', fld(o, 'patterns') || argOf(s.input, ['patterns', 'pattern', 'glob']), fld(o, 'scope') || argOf(s.input, ['scope', 'path']))];
    const m = metrics([[' 个文件', num(o, 'returned_files') ?? (paths.length || null)]]); if (m) parts.push(m);
    if (!paths.length) { if (s.output) parts.push(el('div', 'muted', '没有匹配的文件')); return { parts, rest: 0 }; }
    const t = tree(paths, n, 8); parts.push(t.box); return { parts, rest: t.rest, word: '个文件' };
  },
  search_files(s, n) {
    const o = unclip(s.output); const parts = [scopeLine('search', fld(o, 'pattern') || queryOf(s), fld(o, 'scope') || argOf(s.input, ['scope', 'path']))];
    const m = metrics([[' 处匹配', num(o, 'returned_matches')], [' 个文件', num(o, 'files_with_matches')]]); if (m) parts.push(m);
    // 匹配行：path:line:col 后面跟着代码行（或 path:line:text）
    const hits = []; const ls = o.split(/\r?\n/);
    for (let i = 0; i < ls.length && hits.length < 400; i++) { let mm = ls[i].match(/^(.+?):(\d+):(\d+)$/); if (mm) { const nx = ls[i + 1] || ''; const code = /^(.+?):(\d+):(\d+)$|^---|^===/.test(nx) ? '' : nx; hits.push({ f: mm[1], ln: mm[2], t: code.replace(/^\s*\d+[:|]\s?/, '') }); continue; } mm = ls[i].match(/^(.+?\.[A-Za-z0-9]{1,8}):(\d+)[:\-](.*)$/); if (mm) hits.push({ f: mm[1], ln: mm[2], t: mm[3] }); }
    if (!hits.length) { const g = grepBox(o, n, 8); if (g) { parts.push(g.box); return { parts, rest: g.rest, word: '处匹配' }; } if (s.output) parts.push(el('div', 'muted', '没有匹配')); return { parts, rest: 0 }; }
    const q = (fld(o, 'pattern') || queryOf(s) || '').replace(/^"|"$/g, ''); let re = null; try { re = q ? new RegExp(q, 'gi') : null; } catch { re = null; }
    const open = isOpen(n), show = open ? hits : hits.slice(0, 8), box = el('div', 'grep'); let cur = '';
    for (const h of show) {
      if (h.f !== cur) { cur = h.f; const g = el('button', 'gf'); g.type = 'button'; g.title = h.f; g.append(fileBadge(h.f), el('span', 'fn', base(h.f)), el('span', 'fd', dirOf(h.f))); g.onclick = () => openFile(h.f); box.append(g); }
      const r = el('div', 'gl'); r.append(el('span', 'ln', h.ln)); const gt = el('span', 'gt');
      if (h.t && re) { let last = 0; const tt = h.t.trim(); for (const mm of tt.matchAll(re)) { if (!mm[0]) break; gt.append(document.createTextNode(tt.slice(last, mm.index)), el('mark', '', mm[0])); last = mm.index + mm[0].length; } gt.append(document.createTextNode(tt.slice(last))); } else gt.textContent = h.t ? h.t.trim() : '';
      r.append(gt); box.append(r);
    }
    parts.push(box); return { parts, rest: hits.length - show.length, word: '处匹配' };
  },
  read_files(s, n) {
    const o = unclip(s.output), blocks = o.split('=== FILE BEGIN ===').slice(1), parts = [];
    if (!blocks.length) return null;
    const m = metrics([[' 个文件', num(o, 'succeeded') ?? blocks.length], [' 失败', num(o, 'failed') || null, 'bad'], [' 截断', num(o, 'truncated') || null, 'warn']]); if (m) parts.push(m);
    const open = isOpen(n), show = open ? blocks : blocks.slice(0, 4); let rest = blocks.length - show.length;
    for (const b of show) {
      const p = fld(b, 'path'), st = fld(b, 'status') || 'success', lines = fld(b, 'lines');
      const card = el('div', 'rf' + (st !== 'success' ? ' bad' : '')); const hd = el('button', 'rfh'); hd.type = 'button'; hd.title = p; hd.append(fileBadge(p), el('span', 'fn', base(p)), el('span', 'fd', st === 'success' ? (lines ? '第 ' + lines + ' 行' : '') : st)); hd.onclick = () => openFile(p); card.append(hd);
      // 正文：去掉头部 key: value 行，取前几行
      const body = b.split(/\r?\n/); let k = 0; while (k < body.length && (/^[a-z_]+:\s/.test(body[k]) || !body[k].trim() || /^---/.test(body[k]))) k++;
      const content = body.slice(k).filter((l) => !/^=== FILE END ===/.test(l));
      if (content.length && st === 'success') { const pre = el('div', 'code src'); const startN = parseInt(lines, 10) || 1; content.slice(0, open ? 120 : 4).forEach((l, i) => { const r = el('div'); const mm = l.match(/^\s*(\d+)[|:→\t]\s?(.*)$/); r.append(el('span', 'un', mm ? mm[1] : String(startN + i)), el('span', 'ut', mm ? mm[2] : l)); pre.append(r); }); card.append(pre); }
      parts.push(card);
    }
    return { parts, rest, word: '个文件' };
  },
  read_image(s, n) { const p = argOf(s.input, ['path', 'file', 'filePath']); const parts = []; if (p) { const t = tree([p], n, 1); parts.push(t.box); } const im = images(s.output); if (im) parts.push(im); else parts.push(chips(['已查看图片'], 'info')); return { parts, rest: 0 }; },
  list_directory(s, n) {
    const o = unclip(s.output), items = [...o.matchAll(/^\[(DIR|FILE|LINK|OTHER)\]\s+(.+)$/gm)].map((m) => ({ path: m[2].trim(), dir: m[1] === 'DIR' }));
    if (!items.length) return null;
    const target = argOf(s.input, ['path', 'dir', 'directory']) || '工作区';
    const parts = [chips([target]), metrics([[' 个文件夹', items.filter((x) => x.dir).length || null], [' 个文件', items.filter((x) => !x.dir).length || null]])].filter(Boolean);
    const dirs = new Set(items.filter((x) => x.dir).map((x) => x.path)); const t = tree(items.map((x) => x.path), n, 10, dirs); parts.push(t.box); return { parts, rest: t.rest, word: '项' };
  },
  apply_patch(s, n) {
    const o = unclip(s.output), parts = [];
    const fc = num(o, 'files_changed'), add = num(o, 'additions'), del = num(o, 'deletions');
    const files = o.split('--- FILE ---').slice(1).map((b) => ({ path: fld(b, 'destination_path') || fld(b, 'path'), act: fld(b, 'action') || 'update', a: num(b, 'additions'), d: num(b, 'deletions') })).filter((x) => x.path);
    if (fc !== null || add !== null) { const m = metrics([[' 个文件', fc], ['', add !== null ? '+' + add : null, 'add'], ['', del !== null ? '−' + del : null, 'del']]); if (m) parts.push(m); }
    const list = files.length ? files : pathsOf(s).map((p) => ({ path: p, act: (unclip(s.input).match(new RegExp('^\\*\\*\\* (Add|Delete|Update) File: ' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'm')) || [])[1] || 'update' }));
    const ACT = { add: ['新建', 'ok'], added: ['新建', 'ok'], create: ['新建', 'ok'], delete: ['删除', 'bad'], deleted: ['删除', 'bad'], move: ['移动', 'info'], moved: ['移动', 'info'], rename: ['改名', 'info'], update: ['修改', ''], updated: ['修改', ''] };
    const fl = el('div', 'files');
    for (const f of list.slice(0, isOpen(n) ? 60 : 6)) { const r = el('button', 'fr'); r.type = 'button'; r.title = f.path; const [an, ac] = ACT[String(f.act).toLowerCase()] || [f.act, '']; r.append(fileBadge(f.path), el('span', 'fn', base(f.path)), el('span', 'act ' + ac, an)); const st = el('span', 'fd'); if (f.a !== null && f.a !== undefined) st.append(el('span', 'add', '+' + f.a), document.createTextNode(' '), el('span', 'del', '−' + (f.d || 0))); else st.textContent = dirOf(f.path); r.append(st); r.onclick = () => openFile(f.path); fl.append(r); }
    if (list.length) parts.push(fl);
    const diff = between(o, '--- CANONICAL APPLIED DIFF ---', '=== APPLY_PATCH END ===').replace(/\r?\nNOTE: Diff display was truncated;[\s\S]*$/, '');
    let rest = Math.max(0, list.length - (isOpen(n) ? 60 : 6));
    const u = diff ? udiff(diff, n, 14) : null;
    if (u) { parts.push(u.box); rest += u.rest; }
    else { const p = patchOf(s); if (p) { const d = diffBox(p, n, 14); parts.push(d.box); rest += d.rest; } }
    return { parts, rest, word: '行' };
  },
  run_command(s, n) {
    const o = unclip(s.output), cmd = cmdOf(s), status = fld(o, 'status'), code = fld(o, 'exit_code'), tn = fld(o, 'terminal_name');
    let out = between(o, '--- OUTPUT BEGIN ---', '--- OUTPUT END ---'); if (!out && o && !/^[a-z_]+:\s/m.test(o)) out = o;
    const t = el('div', 'term-w'); const bar = el('div', 'term-bar'); bar.append(el('i', 'r'), el('i', 'y'), el('i', 'g'), el('span', '', tn || '终端'));
    if (code && code !== 'null') bar.append(el('span', 'pill ' + (code === '0' ? 'ok' : 'no'), 'exit ' + code)); else if (status && status !== 'completed') bar.append(el('span', 'pill run', status));
    t.append(bar);
    const input = argOf(s.input, ['input', 'text', 'keys']);
    if (toolKey(s) === 'send_command_input') t.append(el('div', 'term-c', '⌨ ' + (input || '')));
    else if (toolKey(s) === 'get_command_output') t.append(el('div', 'term-c dim', '读取输出' + (fld(o, 'terminal_id') ? ' · ' + fld(o, 'terminal_id') : '')));
    else if (toolKey(s) === 'cancel_command') t.append(el('div', 'term-c', '^C 取消命令'));
    else t.append(el('div', 'term-c', '$ ' + cmd));
    let rest = 0;
    if (out) { const all = stripAnsi(out).replace(/\r/g, '').split('\n'); while (all.length && !all[all.length - 1].trim()) all.pop(); const show = isOpen(n) ? all.slice(-400) : all.slice(-10); const ob = el('div', 'term-o'); for (const l of show) ob.append(el('div', /error|fail|exception|✗|ERR!/i.test(l) ? 'e' : /warn/i.test(l) ? 'w' : /success|passed|done|✓|ok\b/i.test(l) ? 's' : '', l || ' ')); t.append(ob); rest = all.length - show.length; }
    return { parts: [t], rest, word: '行输出' };
  },
  get_diagnostics(s, n) {
    const o = unclip(s.output), blocks = o.split(/--- DIAGNOSTIC \d+ ---/).slice(1), parts = [];
    const total = num(o, 'returned') ?? num(o, 'total_matching') ?? blocks.length;
    if (!blocks.length) { parts.push(chips([total === 0 || !o ? '没有问题' : total + ' 个问题'], total ? 'warn' : 'ok')); return { parts, rest: 0 }; }
    const items = blocks.map((b) => { const ls = b.trim().split(/\r?\n/); const loc = (ls[0] || '').match(/^(.+):(\d+):(\d+)$/); const ci = ls.findIndex((l) => l.startsWith('code:')); return { f: loc ? loc[1] : '', ln: loc ? loc[2] : '', sev: (fld(b, 'severity') || 'error').toLowerCase(), msg: ci >= 0 ? ls.slice(ci + 1).join(' ').trim() : ls.slice(1).join(' '), code: fld(b, 'code') }; });
    const cnt = {}; for (const it of items) cnt[it.sev] = (cnt[it.sev] || 0) + 1;
    parts.push(metrics([[' 错误', cnt.error || null, 'bad'], [' 警告', (cnt.warning || 0) + (cnt.warn || 0) || null, 'warn'], [' 提示', (cnt.information || 0) + (cnt.info || 0) + (cnt.hint || 0) || null]]));
    const box = el('div', 'diags'); const show = isOpen(n) ? items : items.slice(0, 6);
    for (const it of show) { const [ic, cls] = SEV[it.sev] || SEV.error; const r = el('button', 'dg ' + cls); r.type = 'button'; r.title = it.f + ':' + it.ln; r.append(icon(ic)); const tx = el('span', 'dgt'); tx.append(el('span', 'dm', it.msg || it.code), el('span', 'dl', base(it.f) + ':' + it.ln + (it.code ? ' · ' + it.code : ''))); r.append(tx); r.onclick = () => openFile(it.f); box.append(r); }
    parts.push(box); return { parts: parts.filter(Boolean), rest: items.length - show.length, word: '个问题' };
  },
  lsp(s, n) {
    const o = unclip(s.output), op = argOf(s.input, ['operation', 'op', 'action']) || 'LSP', blocks = o.split(/--- RESULT \d+ ---/).slice(1), parts = [];
    const tgt = argOf(s.input, ['symbol', 'query', 'name']) || base(argOf(s.input, ['path', 'file', 'uri']));
    parts.push(chips([op.replace(/_/g, ' '), tgt, fld(o, 'provider_state') ? '提供方 ' + fld(o, 'provider_state') : ''].filter(Boolean)));
    if (!blocks.length) { if (o) { const r = smartOut(o, n, 4); parts.push(...r.parts); return { parts, rest: r.rest }; } return { parts, rest: 0 }; }
    const box = el('div', 'syms'); const show = isOpen(n) ? blocks : blocks.slice(0, 6);
    for (const b of show) { const p = fld(b, 'path'), name = fld(b, 'name') || base(p), kind = (fld(b, 'kind') || '').toLowerCase(), rg = fld(b, 'selection_range') || fld(b, 'range'); const ln = (rg.match(/^(\d+)/) || [])[1]; const r = el('button', 'sym'); r.type = 'button'; r.title = p + (ln ? ':' + ln : ''); r.append(icon(SYM[kind] || 'symbol-misc'), el('span', 'fn', name)); const d = el('span', 'fd', [fld(b, 'container'), base(p) + (ln ? ':' + ln : '')].filter(Boolean).join(' · ')); r.append(d); r.onclick = () => openFile(p); box.append(r); }
    parts.push(box); return { parts, rest: blocks.length - show.length, word: '个结果' };
  },
  wait(s) { const ms = Number(argOf(s.input, ['ms', 'milliseconds', 'durationMs'])) || (Number(argOf(s.input, ['seconds', 'secs'])) * 1000) || 0; const why = argOf(s.input, ['reason', 'why', 'message']); const box = el('div', 'waitv'); box.append(icon('watch'), el('b', '', ms ? dur(ms) : dur(s.durationMs) || '等待'), el('span', 'muted', why || '')); return { parts: [box], rest: 0 }; },
  confirm(s) { const q = argOf(s.input, ['question', 'message', 'prompt', 'title']); const a = unclip(s.output); const box = el('div', 'conf'); box.append(el('div', 'cq', q || s.label || '请确认')); if (a) { const yes = /yes|true|approve|confirm|允许|同意|确认/i.test(a); box.append(el('span', 'pill ' + (yes ? 'ok' : 'no'), one(a, 60))); } else if (s.status === 'running') box.append(el('span', 'pill run', '等你回答')); return { parts: [box], rest: 0 }; },
  set_todos(s, n) { const t = todos(s, n); return t ? { parts: [t.box], rest: t.rest, word: '项' } : null; },
  subagent(s, n) {
    const name = argOf(s.input, ['agent', 'agentName', 'subagent_type', 'name', 'role']) || '子代理', task = argOf(s.input, ['prompt', 'task', 'description', 'instructions', 'message']);
    const box = el('div', 'agentv'); const hd = el('div', 'agh'); const av = el('span', 'av', name.slice(0, 1).toUpperCase()); av.style.background = hue(name); hd.append(av, el('b', '', name)); if (s.status === 'running') hd.append(el('span', 'pill run', '工作中')); box.append(hd);
    const parts = [box]; let rest = 0;
    if (task) { const c = clampText(task, isOpen(n) ? 80 : 3); box.append(el('div', 'agt', c.shown)); rest += c.rest; }
    if (s.output) { parts.push(el('div', 'lbl', '交回的结果')); const r = smartOut(s.output, n, 6); parts.push(...r.parts); rest += r.rest; }
    return { parts, rest, word: '行' };
  },
  browser_open(s) { const u = argOf(s.input, ['url', 'href']); const o = parseJSON(s.output) || {}; const box = el('div', 'browser'); const bar = el('div', 'bbar'); bar.append(el('i', 'r'), el('i', 'y'), el('i', 'g')); const addr = el('button', 'addr'); addr.type = 'button'; addr.append(fav(u, 12), el('span', '', u || '新窗口')); addr.onclick = () => u && openUrl(u); bar.append(addr); box.append(bar); const title = o.title || o.pageTitle || ''; box.append(el('div', 'bview', title || host(u) || '浏览器')); return { parts: [box, /^https?:/i.test(u) ? richWeb(n, u, title) : null], rest: 0 }; },
  browser_list(s, n) { const o = parseJSON(s.output); const arr = Array.isArray(o) ? o : o && (o.pages || o.tabs || o.browsers); if (!Array.isArray(arr)) return null; const ls = arr.map((x) => ({ url: x.url || '', title: x.title || x.name || x.id || '' })).filter((x) => x.url); return ls.length ? { parts: [linkCards(ls.slice(0, isOpen(n) ? 30 : 5), true)], rest: Math.max(0, ls.length - (isOpen(n) ? 30 : 5)), word: '个页面' } : null; },
  browser_close(s) { return { parts: [chips(['关闭浏览器' + (argOf(s.input, ['id', 'pageId']) ? ' · ' + argOf(s.input, ['id', 'pageId']) : '')], 'off')], rest: 0 }; },
  workflow_run(s, n) { const name = argOf(s.input, ['name', 'workflow', 'id']); const parts = [chips([name || '工作流', s.status === 'running' ? '运行中' : ''].filter(Boolean), 'info')]; if (s.output) { const r = smartOut(s.output, n, 5); parts.push(...r.parts); return { parts, rest: r.rest, word: r.word }; } return { parts, rest: 0 }; },
  configure_mcp(s, n) { const j = parseJSON(s.input) || {}; const parts = [chips([j.action, j.name || j.server, j.url || j.command].filter(Boolean), 'info')].filter(Boolean); if (s.output) { const r = smartOut(s.output, n, 4); parts.push(...r.parts); return { parts, rest: r.rest, word: r.word }; } return { parts, rest: 0 }; },
  github(s, n) { const j = parseJSON(s.input) || {}; const parts = [chips([j.action || j.operation || j.method, j.repo || j.repository || (j.owner && j.repo ? j.owner + '/' + j.repo : ''), j.number ? '#' + j.number : '', j.path].filter(Boolean), 'info')].filter(Boolean); if (s.output) { const r = smartOut(s.output, n, 5); parts.push(...r.parts); return { parts, rest: r.rest, word: r.word }; } return { parts, rest: 0 }; }
};
for (const [a, b] of [['get_command_output', 'run_command'], ['send_command_input', 'run_command'], ['cancel_command', 'run_command'], ['update_plan', 'set_todos'], ['report_progress', 'set_todos'], ['todo_write', 'set_todos'], ['todowrite', 'set_todos'], ['manage_todo_list', 'set_todos'], ['run_subagent', 'subagent'], ['task', 'subagent'], ['delegate', 'subagent'], ['workflow_status', 'workflow_run'], ['workflow_get', 'workflow_run'], ['workflow_list', 'workflow_run'], ['workflow_save', 'workflow_run'], ['automation_run_now', 'workflow_run'], ['automation_list', 'workflow_run'], ['grep_search', 'search_files'], ['file_search', 'find_files'], ['list_dir', 'list_directory'], ['run_in_terminal', 'run_command'], ['get_errors', 'get_diagnostics']]) VIZ[a] = VIZ[b];
function vizFor(s, type, n) {
  const k = toolKey(s); let f = VIZ[k];
  if (!f && type === 'plan') f = VIZ.set_todos;
  if (!f && type === 'agent') f = VIZ.subagent;
  if (!f && type === 'command' && /OUTPUT BEGIN|exit_code:/.test(s.output || '')) f = VIZ.run_command;
  if (!f) return null;
  try { const r = f(s, n); if (r && r.parts) { r.parts = r.parts.filter(Boolean); if (s.status === 'error' && s.error) r.parts.unshift(el('div', 'errbox', one(s.error, 300))); return r; } } catch (e) { console.warn('[蓝图] 可视化失败', k, e); }
  return null;
}
// 一轮的产出：改了哪些文件、去过哪些网站、跑了几条命令、出了几处错
function turnOutputs(t) {
  const files = new Map(), sites = new Map(); let cmds = 0, fails = 0, cmdFail = 0, searches = 0;
  for (const raw of t.steps || []) {
    const s = { ...raw, type: typeOf(raw) }; if (s.status === 'error') fails++;
    if (s.type === 'edit') { const o = unclip(s.output); const fs = o.split('--- FILE ---').slice(1).map((b) => ({ p: fld(b, 'destination_path') || fld(b, 'path'), a: num(b, 'additions') || 0, d: num(b, 'deletions') || 0, act: fld(b, 'action') })); if (fs.length) for (const f of fs) { const e = files.get(f.p) || { a: 0, d: 0, act: f.act }; e.a += f.a; e.d += f.d; files.set(f.p, e); } else { const st = diffStat(patchOf(s)); for (const p of pathsOf(s)) { const e = files.get(p) || { a: 0, d: 0 }; e.a += st.a; e.d += st.d; files.set(p, e); } } }
    if (s.type === 'websearch' || s.type === 'webpage') { if (s.type === 'websearch') searches++; for (const l of linksOf(s)) { const h = host(l.url); if (h && !sites.has(h)) sites.set(h, l.url); } }
    if (s.type === 'command') { cmds++; const c = fld(s.output, 'exit_code'); if (c && c !== '0' && c !== 'null') cmdFail++; }
  }
  return { files, sites, cmds, cmdFail, fails, searches };
}
function outputsBox(t, n) {
  const r = turnOutputs(t), parts = [];
  if (!r.files.size && !r.sites.size && !r.cmds) return parts;
  parts.push(el('div', 'lbl', '这一轮做出的东西'));
  if (r.files.size) { const box = el('div', 'files'); const ents = [...r.files].slice(0, isOpen(n) ? 80 : 6); for (const [p, e] of ents) { const b = el('button', 'fr'); b.type = 'button'; b.title = p; const st = el('span', 'fd'); st.append(el('span', 'add', '+' + e.a), document.createTextNode(' '), el('span', 'del', '−' + e.d)); b.append(fileBadge(p), el('span', 'fn', base(p))); if (/add|create/i.test(e.act || '')) b.append(el('span', 'act ok', '新建')); else if (/delete/i.test(e.act || '')) b.append(el('span', 'act bad', '删除')); b.append(st); b.onclick = () => openFile(p); box.append(b); } if (r.files.size > ents.length) box.append(el('div', 'muted', '还有 ' + (r.files.size - ents.length) + ' 个文件')); parts.push(box); }
  if (r.sites.size) { const row = el('div', 'sites'); for (const [h, u] of [...r.sites].slice(0, 12)) { const b = el('button', 'site'); b.type = 'button'; b.title = h; b.append(fav(u, 14), el('span', '', h)); b.onclick = () => openUrl(u); row.append(b); } parts.push(row); }
  const m = metrics([[' 次搜索', r.searches || null], [' 条命令', r.cmds || null], [' 条失败', r.cmdFail || null, 'bad'], [' 步出错', r.fails || null, 'bad']]); if (m) parts.push(m);
  return parts;
}

// ---------- 卡片内容：直接画在画布上 ----------
// big = 展开后；每块内容都有收起时的上限，超出给「展开」
// The timeline mounts only one detail; don't make the reader expand it twice.
const isOpen = (n) => reading || (allOpen ? !expanded.has(n.id) : expanded.has(n.id));
function more(n, hiddenCount, word) {
  const b = el('button', 'more', isOpen(n) ? '收起' : '展开' + (hiddenCount ? '另外 ' + hiddenCount + ' ' + (word || '项') : '全部'));
  b.type = 'button';
  b.onclick = () => {
    if (expanded.has(n.id)) expanded.delete(n.id); else expanded.add(n.id);
    relayout(n);
  };
  return b;
}
function clampText(text, lines) { const all = unclip(text).replace(/\r/g, '').split('\n'); return { shown: all.slice(0, lines).join('\n'), rest: Math.max(0, all.length - lines) }; }
function linkCards(links, compact) {
  const box = el('div', 'links' + (compact ? ' compact' : ''));
  for (const l of links) {
    const a = el('button', 'lk'); a.type = 'button'; a.title = l.url + '\n点击在浏览器打开'; a.onclick = () => openUrl(l.url);
    const top = el('div', 'lk-top'); top.append(fav(l.url, 14), el('span', 'dom', host(l.url)), icon('link-external'));
    a.append(top, el('div', 'lk-t', l.title || l.url));
    if (l.snip && !compact) a.append(el('div', 'lk-s', l.snip));
    box.append(a);
  }
  return box;
}
function fileRows(paths, n, cap) {
  const box = el('div', 'files'); const open = isOpen(n), show = open ? paths : paths.slice(0, cap);
  for (const p of show) { const r = el('button', 'fr'); r.type = 'button'; r.title = p + '\n点击打开文件'; r.append(fileBadge(p), el('span', 'fn', base(p)), el('span', 'fd', dirOf(p))); r.onclick = () => openFile(p); box.append(r); }
  return { box, rest: paths.length - show.length };
}
function diffBox(p, n, cap) {
  const lines = unclip(p).split('\n').filter((l) => !/^\*\*\* (Begin|End) Patch/.test(l)); const open = isOpen(n), show = open ? lines.slice(0, 400) : lines.slice(0, cap);
  const pre = el('div', 'code diff');
  for (const l of show) pre.append(el('div', /^\*\*\*|^@@/.test(l) ? 'h' : /^\+/.test(l) ? 'a' : /^-/.test(l) ? 'd' : '', l || ' '));
  return { box: pre, rest: lines.length - show.length };
}
function grepBox(out, n, cap) {
  const hits = [];
  for (const l of unclip(out).split(/\r?\n/)) { const m = l.match(/^(.+?\.[A-Za-z0-9]{1,8}):(\d+)[:\-](.*)$/); if (m) hits.push({ f: m[1], ln: m[2], t: m[3] }); if (hits.length > 400) break; }
  if (!hits.length) return null;
  const open = isOpen(n), show = open ? hits : hits.slice(0, cap), box = el('div', 'grep'); let cur = '';
  for (const h of show) { if (h.f !== cur) { cur = h.f; const g = el('button', 'gf'); g.type = 'button'; g.title = h.f; g.append(fileBadge(h.f), el('span', 'fn', base(h.f)), el('span', 'fd', dirOf(h.f))); g.onclick = () => openFile(h.f); box.append(g); } const r = el('div', 'gl'); r.append(el('span', 'ln', h.ln), el('span', 'gt', h.t.trim())); box.append(r); }
  return { box, rest: hits.length - show.length };
}
function bubbles(msgs) { const box = el('div', 'chat'); for (const m of msgs) { const b = el('div', 'bb' + (m.me ? ' me' : '')); const av = el('span', 'av', (m.who || '?').slice(0, 1)); av.style.background = m.me ? 'var(--rg-accent)' : hue(m.who); const body = el('div', 'bd'); body.append(el('div', 'who', m.who + (m.at ? ' · ' + hm(m.at) : '')), el('div', 'msg', m.text)); b.append(av, body); box.append(b); } return box; }
function kvBox(input) {
  const j = parseJSON(input); const box = el('div', 'kv');
  if (j && typeof j === 'object' && !Array.isArray(j)) { let i = 0; for (const [k, v] of Object.entries(j)) { if (i++ >= 6) break; box.append(el('span', 'k', k), el('span', 'v', one(typeof v === 'string' ? v : JSON.stringify(v), 120))); } return i ? box : null; }
  return input ? el('div', 'code', one(input, 300)) : null;
}
// 一步（或合并节点里的一员）的主体；返回 { parts, rest }，rest 表示收起时藏了多少
function body(s, type, n, many) {
  const parts = []; let rest = 0, word = '项'; const open = isOpen(n);
  const push = (x) => { if (x) parts.push(x); };
  const v = vizFor(s, type, n); if (v) return { parts: v.parts, rest: v.rest || 0, word: v.word || '项' };
  if (s.status === 'error' && s.error) push(el('div', 'errbox', one(s.error, open ? 2000 : 200)));
  if (type === 'websearch') {
    const q = queryOf(s), links = linksOf(s), cap = many ? 3 : 5;
    if (q) { const qb = el('div', 'qbox'); qb.append(icon('search'), el('span', '', q)); push(qb); }
    if (links.length) { const show = open ? links : links.slice(0, cap); if (open && RX) { const lb = el('div', 'rx-list'); for (const l of show.slice(0, 24)) { const c = richWeb(n, l.url, l.title, l.snip); if (c) lb.append(c); } push(lb); } else push(linkCards(show, !open && many)); rest += links.length - show.length; word = '个结果'; }
    else if (s.status === 'running') push(el('div', 'muted', '正在搜索…'));
    else if (s.output) { const c = clampText(s.output, open ? 60 : 4); push(el('div', 'code', c.shown)); rest += c.rest; word = '行'; }
  } else if (type === 'webpage') {
    const links = linksOf(s);
    if (links.length) push(richWeb(n, links[0].url, links[0].title, links[0].snip) || linkCards(links.slice(0, 1)));
    if (s.output) { const im = images(s.output); if (im) push(im); const r = md(s.output.replace(/\n{3,}/g, '\n\n'), n, 6); r.box.classList.add('excerpt'); push(r.box); rest += r.rest; word = '行'; }
    if (open && links.length > 1) { push(el('div', 'lbl', '页面里的链接')); push(linkCards(links.slice(1, 16), true)); }
  } else if (type === 'read') {
    const ps = pathsOf(s); if (ps.length) { const f = fileRows(ps, n, many ? 3 : 6); push(f.box); rest += f.rest; word = '个文件'; }
    else push(el('div', 'muted', one(s.label, 120)));
  } else if (type === 'edit') {
    const ps = pathsOf(s); if (ps.length) { const f = fileRows(ps, n, 4); push(f.box); rest += f.rest; }
    const p = patchOf(s) || (/^@@ /m.test(unclip(s.output)) ? unclip(s.output) : ''); if (p) { const st = diffStat(p); const h = el('div', 'lbl'); h.append(el('span', 'add', '+' + st.a), document.createTextNode(' '), el('span', 'del', '−' + st.d)); push(h); const d = diffBox(p, n, many ? 6 : 12); push(d.box); rest += d.rest; word = '行'; }
  } else if (type === 'search') {
    const q = queryOf(s); if (q) { const qb = el('div', 'qbox mono'); qb.append(icon('search'), el('span', '', q)); push(qb); }
    const g = grepBox(s.output, n, many ? 4 : 8); if (g) { push(g.box); rest += g.rest; word = '处匹配'; }
    else { const ps = pathsOf(s); if (ps.length) { const f = fileRows(ps, n, 5); push(f.box); rest += f.rest; } else if (s.output) { const c = clampText(s.output, open ? 60 : 5); push(el('div', 'code', c.shown)); rest += c.rest; word = '行'; } }
  } else if (type === 'command') {
    const t = el('div', 'term-w'); t.append(el('div', 'term-c', '$ ' + cmdOf(s)));
    if (s.output) { const all = unclip(s.output).replace(/\r/g, '').split('\n'); const show = open ? all.slice(-300) : all.slice(-8); t.append(el('div', 'term-o', show.join('\n'))); rest += all.length - show.length; word = '行输出'; }
    push(t);
  } else if (type === 'talk' || type === 'wait') {
    const msgs = chatMsgs(s); if (msgs.length) { const show = open ? msgs : msgs.slice(-3); push(bubbles(show)); rest += msgs.length - show.length; word = '条消息'; }
    else push(el('div', 'muted', one(s.detail || s.label, 160)));
  } else if (type === 'reply') {
    const r = md(s.output || s.detail || s.label, n, 400); push(r.box); rest += r.rest; word = '行';
    if (Array.isArray(s.refs) && s.refs.length) push(refsBox(s.refs));
  } else if (type === 'think') {
    const r = md(s.output || s.detail || s.label, n, 120); r.box.classList.add('think'); push(r.box); rest += r.rest; word = '行';
  } else if (type === 'progress') {
    const box = el('div', 'prog'); for (const l of (s.lines || [s.output || s.label]).slice(isOpen(n) ? 0 : -8)) { const r = el('div', 'pl'); r.append(icon('circle-small-filled'), el('span', '', l)); box.append(r); } push(box); rest += Math.max(0, (s.lines || []).length - 8) * (isOpen(n) ? 0 : 1); word = '条';
  } else if (type === 'approval' || type === 'warn') {
    push(el('div', 'prose', unclip(s.detail || s.error || s.label)));
  } else {
    push(kvBox(s.input));
    if (s.output) { const r = smartOut(s.output, n, 5); parts.push(...r.parts); rest += r.rest; word = r.word; }
    const ps = pathsOf(s); if (ps.length) { const f = fileRows(ps, n, 3); push(f.box); rest += f.rest; }
  }
  return { parts, rest, word };
}
function nodeEl(n) {
  const T = TYPES[n.type] || TYPES.tool;
  const compact = !isOpen(n);
  if (!reading) {
    n.detailWidth ??= Math.max(NW, n.w);
    n.w = compact ? NW : n.detailWidth;
  }
  const d = el('div', 'rg-node' + (n.kind !== 'step' ? ' term' : '') + (n.status === 'error' ? ' error' : n.status === 'running' ? ' running' : n.status === 'waiting' ? ' waiting' : '') + (n.id === selId ? ' sel' : ''));
  d.classList.toggle('rg-complete', n.kind === 'end' && n.status === 'ok');
  d.style.setProperty('--tone', T.c); d.style.width = n.w + 'px'; n.el = d;
  const head = el('div', 'hd');
  const ic = el('span', 'ic'); ic.append(icon(n.kind === 'end' ? (n.status === 'error' ? 'error' : n.status === 'running' ? 'play' : n.status === 'cancelled' ? 'circle-slash' : 'pass-filled') : n.kind === 'user' ? 'comment' : T.icon));
  head.append(ic);
  const bd = el('div', 'bdy');
  if (compact) {
    // 概览复用时间线摘要，不挂载终端、网页或大图；展开才创建完整内容。
    const s = n.s;
    const toolIcon = s && TOOL_META[toolKey(s)]?.[1];
    if (toolIcon) ic.replaceChildren(icon(toolIcon));
    const title = el('span', 'ty wk-ellipsis', stepTitle(n));
    title.title = title.textContent;
    head.append(title);
    if (n.status && n.status !== 'ok') head.append(el('span', 'st ' + n.status, STATUS[n.status] || n.status));
    head.append(el('span', 'du', s ? stepDuration(s) : n.kind === 'user' ? hm(n.turn.time) : dur(n.turn.durationMs)));
    const text = one(preview(n) || s?.label || n.label || '暂无详情', 180);
    const summary = el('div', '', text); summary.title = text;
    Object.assign(summary.style, { display: '-webkit-box', webkitBoxOrient: 'vertical', webkitLineClamp: '3', lineHeight: '18px', maxHeight: '54px', overflow: 'hidden', overflowWrap: 'anywhere' });
    bd.append(summary);
    d.style.height = SUMMARY_HEIGHT + 'px';
  } else if (graph.kind === 'blueprint') {
    const s = n.s;
    if (n.kind === 'end') ic.replaceChildren(icon(flagIcons[n.status] || 'info'));
    if (s?.tool) ic.replaceChildren(icon(TOOL_META[toolKey(s)]?.[1] || T.icon));
    head.append(el('span', 'ty', s?.label || n.label), el('span', 'du', dur(s?.durationMs ?? n.turn.durationMs)));
    if (s?.files) for (const f of s.files) {
      const link = el('button', 'fr', `${f.action || '文件'} · ${f.relPath || f.path}`);
      link.title = f.path; link.onclick = () => openFile(f.path); bd.append(link);
    }
    else if (s?.todos?.length) bd.append(taskProgress(s.todos).box);
    else if (s?.formatted) bd.append(RX?.markdown(s.output, { host: rxHost, inlineImages: false }) || el('p', 'bp-text', s.output));
    else bd.append(el('div', 'bp-text', s ? s.output || s.detail || s.label : n.kind === 'user' ? n.turn.user : [n.turn.model, STATUS[n.status]].filter(Boolean).join(' · ')));
  } else if (n.kind === 'step') {
    const s = n.s, ms = s.members || [s];
    const tm = TOOL_META[toolKey(s)]; if (tm) { ic.replaceChildren(icon(tm[1])); }
    const title = s.agg ? (tm ? tm[0] : T.label) + ' ×' + ms.length : tm ? tm[0] : T.label;
    head.append(el('span', 'ty', title));
    if (s.status === 'running') head.append(el('span', 'st running', '进行中'));
    else if (s.status === 'error') head.append(el('span', 'st error', '失败'));
    else if (s.status === 'waiting' || s.status === 'cancelled') head.append(el('span', 'st ' + s.status, STATUS[s.status]));
    head.append(el('span', 'du', stepDuration(s)));
    const hasViz = !!VIZ[toolKey(s)] || n.type === 'plan' || n.type === 'agent';
    if (!s.agg && !hasViz && !['websearch', 'webpage', 'think', 'reply'].includes(n.type)) { const lb = one(s.label, 120); if (lb && lb !== T.label && lb !== (tm && tm[0])) bd.append(el('div', 'ttl', lb)); }
    let rest = 0, word = '项';
    if (ms.length > 1) {
      ms.forEach((m, i) => { const blk = el('div', 'mem'); const r = body(m, n.type, n, true); if (!['websearch', 'think', 'reply'].includes(n.type) && !hasViz) { const lb = one(m.label, 120); if (lb) blk.append(el('div', 'ttl sm', (i + 1) + '. ' + lb)); } else blk.append(el('div', 'idx', String(i + 1))); blk.append(...r.parts); rest += r.rest; word = r.word; bd.append(blk); });
    } else { const r = body(ms[0], n.type, n, false); bd.append(...r.parts); rest = r.rest; word = r.word; }
    if (RX && (RICH_TYPES.has(n.type) || toolKey(s) === 'read_image')) { const rb = richBox(n, ms.flatMap((m) => [m.input, m.output, n.type === 'reply' ? '' : m.detail]), { skipImg: true }); if (rb) bd.append(rb); }
    if (!reading && (rest > 0 || isOpen(n))) bd.append(more(n, isOpen(n) ? 0 : rest, word));
  } else if (n.kind === 'user') {
    const t = n.turn; head.append(el('span', 'ty', n.label), el('span', 'du', hm(t.time)));
    if (t.user) { const r = md(t.user, n, 200); bd.append(r.box); if (!reading && (r.rest || isOpen(n))) bd.append(more(n, isOpen(n) ? 0 : r.rest, '行')); }
    if (Array.isArray(t.attachments) && t.attachments.length) { bd.append(refsBox(t.attachments, '附带')); if (RX) { const items = t.attachments.map((a) => RX.detect({ path: a.path, name: a.name, kind: a.kind === 'image' ? 'image' : undefined })).filter((d) => d && RX.AUTO_KINDS.has(d.kind)); const rb = items.length ? RX.previews('', rxHost, rxOpts(n, { items, max: isOpen(n) ? 12 : 4 })) : null; if (rb) bd.append(rb); } if (t.user && RX) { const rb = richBox(n, [t.user]); if (rb) bd.append(rb); } }
    else if (t.user && RX) { const rb = richBox(n, [t.user]); if (rb) bd.append(rb); }
    if (t.model) bd.append(el('div', 'muted', t.model));
  } else {
    const t = n.turn; head.append(el('span', 'ty', n.label));
    const g = el('div', 'kv'); if (t.durationMs) g.append(el('span', 'k', '用时'), el('span', 'v', dur(t.durationMs)));
    const u = t.usage || {}; for (const [k, lb] of [['input', '输入'], ['output', '输出'], ['cacheRead', '缓存'], ['total', '合计 tok'], ['steps', '步数']]) if (typeof u[k] === 'number') g.append(el('span', 'k', lb), el('span', 'v', u[k] >= 10000 ? (u[k] / 1000).toFixed(1) + 'k' : String(u[k])));
    if (g.childNodes.length) bd.append(g);
    const op = outputsBox(t, n); if (op.length) { bd.append(...op); if (!reading && (isOpen(n) || op.some((x) => x.classList && x.classList.contains('files') && x.querySelector('.muted')))) bd.append(more(n, 0)); }
  }
  if (!bd.childElementCount) bd.append(el('span', 'muted', n.status === 'running' ? '等待返回…' : '暂无详情'));
  if (!reading) {
    const toggle = more(n);
    toggle.className = 'wk-btn ghost';
    toggle.title = compact ? '展开详情' : '收起详情';
    toggle.setAttribute('aria-label', toggle.title);
    toggle.setAttribute('aria-expanded', String(!compact));
    toggle.replaceChildren(icon(compact ? 'chevron-down' : 'chevron-up'));
    head.append(toggle);
  }
  d.append(head, bd);
  if (!reading) d.addEventListener('pointerdown', (ev) => nodeDown(ev, n));
  return d;
}

// ---------- 时间线：一轮一个摘要，只渲染正在阅读的详情 ----------
const reader = $('rg-reader'), timeline = $('rg-timeline'), searchBox = $('rg-query');
let filter = 'all', term = '', openTurn, openItem, locateTurn, followTail = true, timelineRows = [], matches = [];
const keyTypes = new Set(['user', 'reply', 'end', 'edit', 'plan', 'agent', 'warn', 'approval']);
const isIssue = n => n.status === 'error' || n.status === 'waiting' || n.type === 'warn';
const flagIcons = { ok: 'check', running: 'play', error: 'error', waiting: 'lock', paused: 'debug-pause', cancelled: 'circle-slash', skipped: 'circle-slash', ready: 'history' };
function flag(state) {
  const tag = el('span', 'rg-flag ' + state); tag.append(icon(flagIcons[state] || 'info'), document.createTextNode(STATUS[state] || state)); return tag;
}
function viewSwitch() {
  const bar = el('div', 'wk-seg'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '回放视图');
  for (const [mode, label] of [[true, '时间线'], [false, '关系图']]) {
    const b = el('button', '', label); b.setAttribute('aria-pressed', String(reading === mode));
    b.onclick = () => {
      if (mode === reading) return;
      const target = mode ? selId : openItem || timelineRows.find(row => row.token === openTurn)?.items[0]?.id;
      reading = mode; $('top').replaceChildren(); persist(); render();
      const n = target && L?.nodes.find(n => n.id === target);
      if (n && mode) {
        const item = n.row.items.includes(n) ? n : n.row.items[0];
        if (!accepts(item)) { searchBox.value = ''; setFilter('all'); }
        folded.delete(n.row.token); reveal(item);
      } else if (n) select(n, true);
      $('top').querySelector('.rg-right .wk-seg [aria-pressed=true]')?.focus({ preventScroll: true });
    };
    bar.append(b);
  }
  return bar;
}
function readerControls() {
  const right = el('div', 'rg-right'); right.append(viewSwitch());
  if (graph.kind === 'chat') {
    const b = el('button', 'wk-btn ghost'); b.title = '打开原对话'; b.setAttribute('aria-label', b.title);
    b.append(icon('comment'), el('span', '', '原对话')); b.onclick = () => call('openChat', { key: graph.key }).catch(e => toast(e.message, true)); right.append(b);
  }
  return right;
}
function stepTitle(n) {
  if (n.kind === 'user') return graph.kind === 'blueprint' ? '分工' : '提问';
  if (n.kind === 'end') return '本轮小结';
  const s = n.s, title = s.board ? s.label : TOOL_META[toolKey(s)]?.[0] || TYPES[n.type]?.label || s.label || '工具';
  return title + (s.agg ? ` ×${s.members.length}` : '');
}
function preview(n) {
  if (n.kind === 'user') return n.turn.user || n.turn.title || '附件';
  if (n.kind === 'end') return [n.turn.model, STATUS[n.status]].filter(Boolean).join(' · ');
  const s = n.s, first = s.members[0];
  if (typeof first.error === 'string' && first.error) return first.error;
  if (s.board) return first.output || first.detail || STATUS[n.status];
  if (n.type === 'command') return cmdOf(first) || first.label;
  if (n.type === 'search' || n.type === 'websearch') return queryOf(first) || first.label;
  if (n.type === 'edit' || n.type === 'read') {
    const paths = first.paths || [];
    if (paths.length) return paths.slice(0, 4).map(base).join('、');
  }
  return first.detail || (first.label !== stepTitle(n) && first.label) || first.output || first.tool || first.input || STATUS[n.status];
}
function accepts(n) {
  if (filter === 'issues' && !isIssue(n)) return false;
  if (filter === 'key' && !keyTypes.has(n.type) && !isIssue(n) && n.status !== 'running') return false;
  if (!term) return true;
  if (n.kind !== 'step') return [stepTitle(n), n.turn.title, preview(n), n.turn.model, ...(n.turn.attachments || []).map(a => a.name || a.path)].join(' ').toLowerCase().includes(term);
  return stepTitle(n).toLowerCase().includes(term) || n.s.members.some(s => textOfStep(s).includes(term));
}
function detailCard(n, container) {
  container.replaceChildren(nodeEl({ ...n, w: Math.max(220, timeline.clientWidth - 92) }));
}
function stepDuration(step) {
  return step.type === 'think' && Number.isFinite(step.durationMs)
    ? Math.max(0, Math.floor(step.durationMs / 1000)) + '秒' : dur(step.durationMs);
}
function appendStep(section, n) {
  const b = el('button', 'rg-line'); b.dataset.item = n.id;
  const type = TYPES[n.type] || TYPES.tool, title = stepTitle(n), desc = one(preview(n), 180);
  b.style.setProperty('--tone', isIssue(n) ? 'var(--rg-warn)' : type.c);
  const bullet = el('span', 'rg-bullet'); bullet.append(icon(n.s ? TOOL_META[toolKey(n.s)]?.[1] || type.icon : n.kind === 'end' ? flagIcons[n.status] || 'info' : type.icon));
  b.append(bullet, el('span', 'rg-line-label wk-ellipsis', title), el('span', 'rg-summary rg-caption wk-ellipsis', desc));
  if (n.lane) b.append(el('span', 'rg-lane-name wk-ellipsis', n.row.laneNames[n.lane]));
  if (n.status && n.status !== 'ok') b.append(flag(n.status));
  if (n.s?.durationMs != null) b.append(el('span', 'rg-time', stepDuration(n.s)));
  const open = openItem === n.id;
  b.title = `${title} · ${desc}`; b.setAttribute('aria-expanded', String(open)); b.append(icon(open ? 'chevron-down' : 'chevron-right'));
  b.onclick = () => {
    if (open) { openItem = null; drawTimeline(); focusRow('item', n.id); }
    else { reveal(n); focusRow('item', n.id, false); }
  };
  section.append(b);
  if (open) { const content = el('div', 'rg-t-detail'); detailCard(n, content); section.append(content); }
}
function focusRow(field, id, scroll = true) {
  const row = [...timeline.querySelectorAll('button')].find(b => b.dataset[field] === String(id));
  if (row) { row.focus({ preventScroll: true }); if (scroll) row.scrollIntoView({ block: 'nearest' }); }
}
function reveal(n) {
  openTurn = n.row.token; openItem = n.id; followTail = false; drawTimeline();
  const b = timeline.querySelector('.rg-line[aria-expanded=true]');
  if (b) timeline.scrollTop += b.getBoundingClientRect().top - timeline.getBoundingClientRect().top - 6;
}
function drawTimeline() {
  const scroll = timeline.scrollTop, active = timeline.contains(document.activeElement) && document.activeElement.dataset;
  const page = document.createDocumentFragment(); matches = [];
  const filtered = !!term || filter !== 'all';
  for (const row of timelineRows) {
    const { t, ti, token } = row, items = row.items.filter(accepts);
    if (!items.length) continue;
    matches.push(...items);
    const section = el('section', 'rg-turn'), b = el('button', 'rg-turn-title');
    const open = filtered ? !folded.has(token) : openTurn === token;
    const title = one(t.user || t.title, 160) || '对话', summary = el('span', 'rg-summary');
    const failures = (t.steps || []).filter(s => s.status === 'error');
    const outcome = t.state === 'error' ? failures.at(-1) : t.steps?.findLast(s => s.type === 'reply');
    const meta = [t.time && new Date(t.time).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }), `${t.steps?.length || 0} 步`, dur(t.durationMs), failures.length && `${failures.length} 步失败`, !open && outcome && one(outcome.detail || outcome.output || outcome.label, 100)].filter(Boolean);
    const heading = graph.kind === 'blueprint' && t.title && t.title !== title ? `${t.title} · ${title}` : title;
    summary.append(el('b', 'wk-ellipsis', heading), el('span', 'rg-caption wk-ellipsis', meta.join('  ·  ')));
    b.dataset.turn = token; b.title = heading; b.setAttribute('aria-expanded', String(open));
    b.append(icon(open ? 'chevron-down' : 'chevron-right'), el('span', 'rg-index', `#${ti + 1}`), summary, flag(t.state || 'ok'));
    b.onclick = () => {
      followTail = false; openItem = null;
      if (filtered) { if (open) folded.add(token); else folded.delete(token); }
      else openTurn = open ? null : token;
      drawTimeline(); focusRow('turn', token);
    };
    const head = el('div', 'rg-turn-head'); head.append(b);
    if (graph.kind === 'blueprint' && graph.key === board?.replayState()?.current?.id) {
      const locate = el('button', 'wk-icon-btn'); locate.title = '返回画布查看此节点';
      locate.setAttribute('aria-label', `${locate.title}：${t.title}`); locate.append(icon('go-to-file'));
      const key = graph.key; locate.onclick = () => board.returnToNode(key, t.id); head.append(locate);
    }
    section.append(head); if (open) for (const n of items) appendStep(section, n);
    page.append(section);
  }
  if (!matches.length) {
    const box = el('div', 'rg-no-match'), reset = el('button', 'wk-btn ghost', '显示全部');
    reset.onclick = () => { searchBox.value = ''; setFilter('all'); };
    box.append(icon('search'), el('span', '', term ? '没有匹配的步骤' : '暂无异常或待确认事项'), reset); page.append(box);
  }
  $('rg-count').textContent = filtered ? `${matches.length} 项` : '';
  $('rg-latest').setAttribute('aria-pressed', String(followTail && graph.active));
  timeline.replaceChildren(page); timeline.scrollTop = scroll;
  if (active?.item) focusRow('item', active.item, false); else if (active?.turn) focusRow('turn', active.turn, false);
}
const folded = new Set();
function setFilter(next) {
  filter = next; term = searchBox.value.trim().toLowerCase(); folded.clear(); openItem = null;
  for (const b of $('rg-filter').children) b.setAttribute('aria-pressed', String(b.dataset.filter === next));
  if (L && reading) { drawTimeline(); timeline.scrollTop = 0; }
}
for (const b of $('rg-filter').children) b.onclick = () => setFilter(b.dataset.filter);
searchBox.oninput = e => { if (!e.isComposing) setFilter(filter); };
searchBox.oncompositionend = () => setFilter(filter);
searchBox.onkeydown = e => {
  if (e.isComposing || e.key !== 'Enter' || !matches.length) return;
  e.preventDefault(); const i = matches.findIndex(n => n.id === openItem);
  const next = matches[((i < 0 && e.shiftKey ? 0 : i) + (e.shiftKey ? -1 : 1) + matches.length) % matches.length];
  folded.delete(next.row.token); reveal(next);
};
function latestTurn() {
  return timelineRows.findLast(row => ['running','waiting'].includes(row.t.state)) || timelineRows.findLast(row => row.t.time || row.t.steps?.length) || timelineRows.at(-1);
}
function showTimeline() {
  timelineRows = L.rows;
  for (const row of timelineRows) { row.token = String(row.t.id ?? row.ti); row.items = []; }
  for (const n of L.nodes) if (graph.kind !== 'blueprint' || n.kind !== 'end') n.row.items.push(n);
  const first = openTurn === undefined, live = graph.active && followTail && !term && filter === 'all';
  const locate = locateTurn; locateTurn = null;
  if (locate || first || live || (openTurn && !timelineRows.some(row => row.token === openTurn))) {
    openTurn = timelineRows.find(row => row.token === locate)?.token || latestTurn()?.token;
  }
  drawTimeline();
  if ((locate || first || live) && !term && filter === 'all') {
    const b = timeline.querySelector('.rg-turn-title[aria-expanded=true]');
    if (b) timeline.scrollTop += b.getBoundingClientRect().top - timeline.getBoundingClientRect().top - 10;
    if (live) b?.closest('.rg-turn').lastElementChild.scrollIntoView({ block: 'nearest' });
  }
}
$('rg-latest').onclick = () => {
  followTail = true; openTurn = undefined; searchBox.value = ''; setFilter('all'); showTimeline();
  timeline.querySelector('.rg-turn-title[aria-expanded=true]')?.closest('.rg-turn').lastElementChild.scrollIntoView({ block: 'nearest' });
};
function pauseFollow() { followTail = false; $('rg-latest').setAttribute('aria-pressed', 'false'); }
timeline.addEventListener('wheel', pauseFollow, { passive: true });
timeline.addEventListener('pointerdown', pauseFollow);
timeline.addEventListener('keydown', pauseFollow);

// ---------- 绘制 ----------
const vp = $('vp'), world = $('world'), edgeSvg = $('edges'), hint = $('hint'), mini = $('mini'), msv = $('mini-svg');
// 更新、改变列数及批量展开时，保持用户当前阅读位置，而不是只保留旧的像素偏移。
function viewAnchor() {
  if (!view || reading || !L?.nodes[0]?.el || !vp.clientWidth) return;
  const cx = (vp.clientWidth / 2 - view.x) / view.z, cy = (vp.clientHeight / 2 - view.y) / view.z;
  let best, distance = Infinity;
  for (const n of L.nodes) {
    const d = Math.abs(n.x + n.w / 2 - cx) + Math.abs(n.y + n.h / 2 - cy);
    if (d < distance) { best = n; distance = d; }
  }
  if (best) return { id: best.id, x: best.x, y: best.y };
}
function restoreAnchor(anchor) {
  const n = anchor && L.nodes.find(item => item.id === anchor.id);
  if (!n) return;
  view.x += (anchor.x - n.x) * view.z;
  view.y += (anchor.y - n.y) * view.z;
}
// Individual translate leaves the canvas positioning transform and hit geometry intact at rest.
const motionAllowed = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
function enterMotion(element, index = 0, rise = 5) {
  if (!motionAllowed.matches || document.hidden || document.body.classList.contains('vscode-reduce-motion') || !element?.animate) return;
  element.animate([{ opacity: .18, translate: `0 ${rise}px` }, {}], {
    duration: rise > 1 ? 180 : 130, delay: Math.min(index, 5) * 22,
    easing: 'cubic-bezier(.2,0,0,1)', fill: 'backwards'
  });
}
function render(error) {
  // A repaint also runs for search, resizing and streaming text; only new IDs enter.
  const previousIds = L && vp.hidden === reading && !$('rg-replay').hidden ? new Set(L.nodes.map(n => String(n.id))) : null;
  const anchor = viewAnchor();
  for (const n of [...world.children]) if (n !== edgeSvg) n.remove();
  edgeSvg.replaceChildren(); L = null; miniVw = null;
  const show = (t) => {
    reader.hidden = true; timeline.replaceChildren(); vp.hidden = false; hint.hidden = false; hint.textContent = t;
    mini.hidden = true; $('zoom').hidden = true; renderTop();
    if (src && (error || graph)) {
      const pick = el('button', 'wk-btn', '切换记录'); pick.onclick = () => sourceButton.click(); hint.append(pick);
    }
  };
  if (!src) {
    show('选择一条记录查看执行过程');
    const pick = el('button', 'wk-btn', '浏览最近记录'); pick.onclick = () => sourceButton.click();
    hint.prepend(icon('history')); hint.append(pick); return;
  }
  if (error) return show(error);
  if (!graph) return show('正在读取…');
  if (!(graph.turns || []).length) return show('暂无记录');
  hint.hidden = true; vp.hidden = reading; reader.hidden = !reading; mini.hidden = reading; $('zoom').hidden = reading;
  L = plan();
  if (reading) {
    renderTop(); showTimeline();
    if (previousIds) {
      let index = 0;
      for (const row of timeline.querySelectorAll('.rg-line[data-item]')) {
        if (!previousIds.has(row.dataset.item) && index < 12) enterMotion(row, index++, 3);
      }
    }
    return;
  }
  timeline.replaceChildren();
  for (const n of L.nodes) { const e = nodeEl(n); e.style.left = '0px'; e.style.top = '0px'; world.append(e); }
  for (const n of L.nodes) n.h = Math.max(NH, Math.ceil(n.el.offsetHeight));
  place(); paint();
  dimNodes(); renderTop();
  if (previousIds) {
    let index = 0;
    for (const n of L.nodes) if (!previousIds.has(String(n.id)) && index < 12) enterMotion(n.el, index++);
  }
  if (selId && !L.nodes.some((n) => n.id === selId)) selId = null;
  if (!view) { view = { x: 0, y: 0, z: 1 }; requestAnimationFrame(() => {
    if (reading || !L || !view || !vp.clientWidth || userMoved) return;
    if (graph.active && follow) return last();
    fit();
    // Large histories should open at a readable first turn, not as a thumbnail.
    if (view.z < .72) { Object.assign(view, { x: 0, y: 0, z: .9 }); apply(); }
  }); }
  else if (follow && !userMoved && graph.active && !selId) last();
  else restoreAnchor(anchor);
  apply();
}
function paint() {
  for (const e of world.querySelectorAll('.rg-row,.rg-lane')) e.remove();
  for (const { row: r, x, y, offset, count, total } of L.sections) {
    const h = el('div', 'rg-row'); h.append(el('b', '', '#' + (r.ti + 1)), document.createTextNode(hm(r.t.time)));
    if (count < total) h.append(el('span', '', `第 ${offset + 1}–${offset + count} 列 / ${total}`));
    if (r.t.state === 'error' || r.t.state === 'running') h.append(el('span', 'st ' + r.t.state, STATUS[r.t.state]));
    h.style.left = x + 'px'; h.style.top = y + 'px'; world.append(h);
  }
  for (const l of L.lanes) {
    const n = el('div', 'rg-lane wk-ellipsis'); n.title = l.text;
    n.append(icon('type-hierarchy'), document.createTextNode(' ' + l.text));
    Object.assign(n.style, { left: l.x + 'px', top: l.y + 'px', maxWidth: NW + 'px' }); world.append(n);
  }
  for (const n of L.nodes) { n.el.style.left = n.x + 'px'; n.el.style.top = n.y + 'px'; }
  drawEdges();
  miniVw = null;
}
// 卡片展开 / 收起：只重画这张卡片，再按新高度重新排版
function relayout(n) {
  if (!L) return;
  if (reading) { const content = n.el.closest('.rg-t-detail'); if (content) detailCard(n, content); persist(); return; }
  const old = n.el, fresh = nodeEl(n); world.replaceChild(fresh, old);
  fresh.style.left = n.x + 'px'; fresh.style.top = n.y + 'px';
  n.h = Math.max(NH, Math.ceil(fresh.offsetHeight));
  const keep = { x: n.x, y: n.y }; place(); paint(); dimNodes();
  if (view) { view.x += (keep.x - n.x) * view.z; view.y += (keep.y - n.y) * view.z; userMoved = true; } // 让刚点的卡片停在原地
  apply(); persist();
  if (old.contains(document.activeElement) || document.activeElement === document.body) fresh.querySelector('.hd [aria-expanded]')?.focus({ preventScroll: true });
}
const anchorY = (n) => n.y + 22;
// 只沿列缝和行间走线；长分支跨越多行时从最右侧绕过中间的卡片。
function replayPath(a, b) {
  const ax = a.x + a.w, ay = anchorY(a), bx = b.x - 3, by = anchorY(b);
  const start = `M${ax},${ay}`;
  if (ay === by && bx > ax) return `${start} H${bx}`;
  if (moved[a.id] || moved[b.id]) {
    const dx = Math.max(32, Math.abs(bx - ax) / 2);
    if (bx > ax) return `${start} C${ax + dx},${ay} ${bx - dx},${by} ${bx},${by}`;
    return `${start} h18 V${b.y - 14} H${bx - 18} V${by} H${bx}`;
  }
  const out = a.outX, into = b.x - GX / 2;
  if (a.band === b.band && b.rank === a.rank + 1) {
    const bend = Math.sign(by - ay) * 9;
    return `${start} H${out - 9} q9,0 9,${bend} V${by - bend} q0,${bend} 9,${bend} H${bx}`;
  }
  const rail = b.band.top - (a.lane ? 16 : 28);
  let path = `${start} H${out}`;
  if (b.band.index > a.band.index + 1) path += ` V${a.band.bottom + 15} H${L.right + 34}`;
  return `${path} V${rail} H${into} V${by} H${bx}`;
}
function drawEdges() {
  edgeSvg.replaceChildren();
  const defs = svg('defs'); const mk = svg('marker', { id: 'arr', viewBox: '0 0 8 8', refX: '7', refY: '4', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' }); mk.append(svg('path', { d: 'M0,0 L8,4 L0,8 z', class: 'rg-arrow' })); defs.append(mk); edgeSvg.append(defs);
  for (const e of L.edges) {
    const d = replayPath(e.a, e.b);
    edgeSvg.append(svg('path', { d, class: 'rg-edge' + (e.fork ? ' fork' : '') + (e.live ? ' live' : ''), 'marker-end': 'url(#arr)' }));
  }
}
function select(n, center) {
  selId = n ? n.id : null;
  if (L) for (const x of L.nodes) if (x.el) x.el.classList.toggle('sel', x.id === selId);
  if (n && center && view) { view.x = vp.clientWidth / 2 - (n.x + n.w / 2) * view.z; view.y = Math.max(20, (vp.clientHeight - Math.min(n.h, 300) * view.z) / 2) - n.y * view.z; userMoved = true; apply(); }
  else drawMini();
}

// ---------- 视图：和原来的工作流画布一样 ----------
let vpW = 0, vpH = 0, miniVw = null, vpMoveFrame = 0, vpMoveEv = null, vpWheelFrame = 0, vpWheelState = null, rgMiniFrame = 0, rgMiniEv = null;
function syncVpSize() { vpW = vp.clientWidth; vpH = vp.clientHeight; return vpW > 0 && vpH > 0; }
function updateMiniViewport() {
  if (reading || !L || !view) return;
  if (!miniVw || !mini.k) { drawMini(); return; }
  if (!vpW && !syncVpSize()) return;
  miniVw.setAttribute('x', mini.ox + (-view.x / view.z) * mini.k);
  miniVw.setAttribute('y', mini.oy + (-view.y / view.z) * mini.k);
  miniVw.setAttribute('width', vpW / view.z * mini.k);
  miniVw.setAttribute('height', vpH / view.z * mini.k);
}
function apply() { if (!view) return; world.style.transform = `translate3d(${view.x}px,${view.y}px,0) scale(${view.z})`; replayScale(view.z); updateMiniViewport(); }
function zoomAt(z, cx, cy) { if (!view) return; z = Math.max(0.1, Math.min(3, z)); view.x = cx - (cx - view.x) * (z / view.z); view.y = cy - (cy - view.y) * (z / view.z); view.z = z; userMoved = true; apply(); }
// The toolbar occupies its own flex row; the viewport starts below it.
const topH = () => 0;
function fit(mark) { if (!L || !view || !syncVpSize()) return; const b = bounds(), W = vpW, th = topH(), H = vpH - th; const z = Math.max(0.1, Math.min(1, (W - 80) / b.w, (H - 80) / b.h)); view.z = z; view.x = (W - b.w * z) / 2 - b.x * z; view.y = th + (H - b.h * z) / 2 - b.y * z; if (mark) userMoved = true; apply(); }
function last() {
  if (reading || !L || !view || !L.nodes.length || !syncVpSize()) return;
  const n = L.nodes[L.nodes.length - 1];
  if (view.z < 0.4) view.z = 1;
  const foot = Math.min(vpH / 3, mini.offsetHeight + 65);
  view.x = Math.min(0, vpW - 40 - (n.x + n.w) * view.z);
  view.y = Math.min(0, Math.max(16 - n.y * view.z, vpH - foot - (n.y + Math.min(n.h || NH, 400)) * view.z));
  apply();
}
const center = () => { const r = vp.getBoundingClientRect(); return [r.width / 2, r.height / 2]; };
let pan = null, drag = null;
function nodeDown(ev, n) {
  if (ev.target.closest('.bdy') && ev.button === 0 && !spaceDown) { ev.stopPropagation(); return; }
  if (ev.button !== 0 || spaceDown) return; if (ev.target.closest('button,a,input,summary,video,audio,iframe,.rx-noz')) { ev.stopPropagation(); return; } ev.stopPropagation(); ev.preventDefault();
  drag = { n, x: ev.clientX, y: ev.clientY, nx: n.x, ny: n.y, moved: false }; vp.setPointerCapture?.(ev.pointerId);
}
vp.addEventListener('pointerdown', (ev) => {
  if (ev.target.closest('.rg-float,.rg-hint button')) return;
  if (ev.button === 1 || (ev.button === 0 && spaceDown)) { ev.preventDefault(); pan = { x: ev.clientX, y: ev.clientY, vx: view?.x || 0, vy: view?.y || 0, moved: true }; vp.classList.add('panning'); vp.setPointerCapture?.(ev.pointerId); return; }
  if (ev.button !== 0) return; vp.focus({ preventScroll: true });
  pan = { x: ev.clientX, y: ev.clientY, vx: view?.x || 0, vy: view?.y || 0, moved: false }; vp.setPointerCapture?.(ev.pointerId);
});
function flushVpMove() {
  vpMoveFrame = 0;
  const ev = vpMoveEv; vpMoveEv = null;
  if (!ev) return;
  if (drag && view) { const dx = (ev.clientX - drag.x) / view.z, dy = (ev.clientY - drag.y) / view.z; if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return; drag.moved = true; const n = drag.n; n.x = Math.round(drag.nx + dx); n.y = Math.round(drag.ny + dy); moved[n.id] = { x: n.x, y: n.y }; n.el.style.left = n.x + 'px'; n.el.style.top = n.y + 'px'; drawEdges(); drawMini(); return; }
  if (pan && view) { if (!pan.moved && Math.abs(ev.clientX - pan.x) + Math.abs(ev.clientY - pan.y) < 4) return; pan.moved = true; vp.classList.add('panning'); view.x = pan.vx + ev.clientX - pan.x; view.y = pan.vy + ev.clientY - pan.y; userMoved = true; apply(); }
}
vp.addEventListener('pointermove', (ev) => {
  if (!drag && !pan) return;
  vpMoveEv = { clientX: ev.clientX, clientY: ev.clientY };
  if (!vpMoveFrame) vpMoveFrame = requestAnimationFrame(flushVpMove);
});
const up = () => {
  if (vpMoveFrame) { cancelAnimationFrame(vpMoveFrame); vpMoveFrame = 0; flushVpMove(); }
  if (drag && !drag.moved) select(drag.n.id === selId ? null : drag.n); else if (pan && !pan.moved && selId) select(null); drag = null; pan = null; vp.classList.remove('panning');
};
vp.addEventListener('pointerup', up); vp.addEventListener('pointercancel', () => { if (vpMoveFrame) { cancelAnimationFrame(vpMoveFrame); vpMoveFrame = 0; vpMoveEv = null; } drag = null; pan = null; vp.classList.remove('panning'); });
vp.addEventListener('mousedown', (ev) => { if (ev.button === 1) ev.preventDefault(); });
vp.addEventListener('wheel', (ev) => {
  if (ev.target.closest('.rg-mini') || !view) return;
  { const sc = !ev.ctrlKey && ev.target.closest && ev.target.closest('.rx-noz'); if (sc) { for (let e = ev.target; e && e !== vp; e = e.parentElement) { if (e.scrollHeight > e.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(e).overflowY) && (ev.deltaY < 0 ? e.scrollTop > 0 : e.scrollTop + e.clientHeight < e.scrollHeight - 1)) return; } } }
  ev.preventDefault();
  const dy = ev.deltaY * (ev.deltaMode === 1 ? 16 : 1);
  const shiftPan = ev.shiftKey && !ev.ctrlKey && !ev.metaKey;
  if (vpWheelState && vpWheelState.shiftPan === shiftPan) {
    vpWheelState.dy += dy; vpWheelState.dx += ev.deltaX;
    vpWheelState.clientX = ev.clientX; vpWheelState.clientY = ev.clientY;
    vpWheelState.ctrl = vpWheelState.ctrl || ev.ctrlKey;
  } else {
    vpWheelState = { shiftPan, dy, dx: ev.deltaX, clientX: ev.clientX, clientY: ev.clientY, ctrl: ev.ctrlKey };
  }
  if (vpWheelFrame) return;
  vpWheelFrame = requestAnimationFrame(() => {
    vpWheelFrame = 0;
    const w = vpWheelState; vpWheelState = null;
    if (!w || !view) return;
    if (w.shiftPan) { view.x -= w.dy || w.dx; userMoved = true; apply(); return; }
    const r = vp.getBoundingClientRect(); zoomAt(view.z * Math.exp(-w.dy * (w.ctrl && Math.abs(w.dy) < 40 ? 0.01 : 0.0015)), w.clientX - r.left, w.clientY - r.top);
  });
}, { passive: false });
// Live and replay views share controls, but keep independent cameras.
function zoomControls(bar, scale, zoom, fitView) {
  function control(name, title, run) {
    const button = el('button', name ? 'wk-icon-btn' : 'wk-btn ghost pct');
    button.type = 'button'; button.title = title; button.onclick = run;
    if (name) { button.setAttribute('aria-label', title); button.append(icon(name)); }
    bar.append(button); return button;
  }
  control('remove', '缩小', () => zoom(scale() / 1.2));
  const pct = control(null, '回到 100%', () => zoom(1));
  control('add', '放大', () => zoom(scale() * 1.2));
  control('screen-full', '适应画布（.）', fitView);
  const update = z => { pct.textContent = Math.round(z * 100) + '%'; };
  update(scale()); return update;
}
const replayScale = zoomControls($('zoom'), () => view?.z || 1, z => zoomAt(z, ...center()), () => fit(true));
document.addEventListener('keydown', (e) => {
  if ($('rg-replay').hidden) return;
  if (picker.matches(':popover-open')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && L) {
    e.preventDefault(); const q = reading ? searchBox : $('top').querySelector('input'); q?.focus(); q?.select(); return;
  }
  if (reading) return;
  if (e.target && (e.target.isContentEditable || e.target.closest?.('input, textarea, select, button, summary, a, [role="button"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"], [contenteditable="true"]'))) return;
  if (e.code === 'Space' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (!spaceDown) { spaceDown = true; vp.classList.add('pan-ready'); } return; }
  if (e.key === '.') { e.preventDefault(); fit(true); }
  if (e.key === 'Escape' && selId) select(null);
  if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && selId && L) { const st = L.nodes.filter((x) => x.kind === 'step'); const i = st.findIndex((x) => x.id === selId); const nx = st[i + (e.key === 'ArrowRight' ? 1 : -1)]; if (nx) { e.preventDefault(); select(nx, true); } }
});
document.addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceDown = false; vp.classList.remove('pan-ready'); } });
window.addEventListener('blur', () => { spaceDown = false; vp.classList.remove('pan-ready'); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(false); });

// 小地图
function drawMini() {
  msv.replaceChildren(); miniVw = null; if (reading || !L || !view) return;
  if (!vpW && !syncVpSize()) return;
  const b0 = bounds(), b = { x: b0.x - 40, y: b0.y - 20, w: b0.w + 80, h: b0.h + 40 }, W = 168, H = 104, pad = 8;
  const k = Math.min((W - pad * 2) / Math.max(1, b.w), (H - pad * 2) / Math.max(1, b.h)), ox = pad + ((W - pad * 2) - b.w * k) / 2 - b.x * k, oy = pad + ((H - pad * 2) - b.h * k) / 2 - b.y * k;
  msv.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const frag = document.createDocumentFragment();
  for (const n of L.nodes) { const r = svg('rect', { x: ox + n.x * k, y: oy + n.y * k, width: Math.max(2, n.w * k), height: Math.max(2, (n.h || NH) * k), rx: 2, class: 'n' + (n.id === selId ? ' sel' : '') }); r.style.fill = n.status === 'error' ? 'var(--wk-err)' : n.id === selId || n.status === 'running' ? 'var(--wk-info)' : (TYPES[n.type] || TYPES.tool).c; frag.append(r); }
  miniVw = svg('rect', { class: 'vw', x: ox + (-view.x / view.z) * k, y: oy + (-view.y / view.z) * k, width: vpW / view.z * k, height: vpH / view.z * k });
  frag.append(miniVw);
  msv.append(frag);
  mini.k = k; mini.ox = ox; mini.oy = oy;
}
const miniGo = (ev) => { if (!view || !mini.k) return; const r = msv.getBoundingClientRect(), sx = 168 / r.width, wx = ((ev.clientX - r.left) * sx - mini.ox) / mini.k, wy = ((ev.clientY - r.top) * sx - mini.oy) / mini.k; view.x = (vpW || vp.clientWidth) / 2 - wx * view.z; view.y = (vpH || vp.clientHeight) / 2 - wy * view.z; userMoved = true; apply(); };
let miniDrag = false;
mini.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); miniDrag = true; mini.setPointerCapture?.(ev.pointerId); miniGo(ev); });
mini.addEventListener('pointermove', (ev) => {
  if (!miniDrag) return;
  rgMiniEv = { clientX: ev.clientX, clientY: ev.clientY };
  if (!rgMiniFrame) rgMiniFrame = requestAnimationFrame(() => { rgMiniFrame = 0; if (rgMiniEv) { miniGo(rgMiniEv); rgMiniEv = null; } });
});
mini.addEventListener('pointerup', () => { if (rgMiniFrame) { cancelAnimationFrame(rgMiniFrame); rgMiniFrame = 0; if (rgMiniEv) { miniGo(rgMiniEv); rgMiniEv = null; } } miniDrag = false; });
mini.addEventListener('wheel', (ev) => { ev.preventDefault(); ev.stopPropagation(); if (view) zoomAt(view.z * Math.exp(-ev.deltaY * 0.0015), ...center()); }, { passive: false });
new ResizeObserver(() => {
  if (reading || !L || !view || !syncVpSize()) return;
  if (L.columns !== replayColumns() && !drag) {
    const anchor = viewAnchor();
    place(); paint(); restoreAnchor(anchor);
  }
  if (follow && !userMoved && graph.active && !selId) last();
  else apply();
}).observe(vp);
vp.addEventListener('scroll', () => { vp.scrollLeft = 0; vp.scrollTop = 0; });

// Both views share one VS Code API instance. Only load a replay when requested.
async function pickHistory(trigger, scope, current) {
  if (trigger.getAttribute('aria-expanded') === 'true') return null;
  trigger.setAttribute('aria-expanded', 'true');
  try { return await call('pickHistory', { scope, current }); }
  catch (err) { toast(err.message, true); return null; }
  finally { trigger.setAttribute('aria-expanded', 'false'); }
}
const sourceButton = $('bp-source');
const picker = $('rg-picker'), records = $('rg-records'), sourceQuery = $('rg-source-query');
let catalog, category = 'all', catalogError = '', projectFrame;
const same = (a, b) => !!a && !!b && a.kind === b.kind && a.key === b.key;
function currentChat() {
  if (!catalog?.current) return null;
  const row = catalog.chats.find(r => r.key === catalog.current);
  return { ...row, kind: 'chat', key: catalog.current, title: row?.title || '当前对话' };
}
function sourceLabel(title) {
  const label = src ? '切换记录' : '最近记录';
  $('bp-source-label').textContent = label;
  sourceButton.title = label + (title ? ` · ${title}` : ''); sourceButton.setAttribute('aria-label', label);
  $('rg-current').hidden = !currentChat() || same(src, currentChat());
}
function pickSource(next, nodeId) {
  if (next && (!same(src, next) || nodeId)) {
    clearTimeout(gTimer); ++graphRequest; busy = false; pan = drag = null;
    src = { kind: next.kind, key: next.key };
    sourceLabel(next.title);
    graph = null; graphSig = ''; moved = {}; view = null; userMoved = false; selId = null; query = '';
    locateTurn = nodeId; openTurn = undefined; openItem = null; timelineRows = []; matches = []; followTail = !nodeId;
    L = null; expanded.clear(); searchBox.value = ''; setFilter('all'); $('top').replaceChildren(); persist();
  }
  render(); if (src) load(true);
}
// Blueprints store recent messages and the latest tool summary per node, not
// a timestamp per event. Group by node rather than inventing a tool chronology.
function projectTurn(n, snapshot) {
  const steps = [], model = n.model || snapshot.current.model || {};
  const step = (id, type, label, output, extra) => steps.push({ id: `${n.id}:${id}`, board: true, type, label, output, status: 'ok', ...extra });
  const waiting = snapshot.pending.find(p => p.channel === n.id);
  const review = snapshot.current.review && n.kind === 'plan' && n.state === 'done';
  const state = n.skipped ? 'skipped' : waiting || review ? 'waiting' : ({ done: 'ok', stopping: 'running' }[n.state] || n.state);
  if (n.card?.todos?.length) step('plan', 'plan', '任务进度', n.card.title, { todos: n.card.todos });
  const liveStatus = waiting ? 'waiting' : 'running';
  (n.tools || []).forEach((t, i) => step(`tool${i}`, 'tool', TOOL_META[toolKey({ tool: t.name })]?.[0] || '工具', t.name, { tool: t.name, status: t.error ? 'error' : t.running ? liveStatus : 'ok', durationMs: t.ms }));
  if (n.files?.length) step('files', 'edit', '相关文件', n.files.map(f => f.relPath || f.path).join('、'), { files: n.files, paths: n.files.map(f => f.path) });
  (n.messages || []).forEach((m, i) => step(`msg${i}`, m.role === 'user' || m.role === 'qa' ? 'talk' : 'reply', m.role === 'user' ? '补充要求' : m.role === 'qa' ? '提问回答' : m.role === 'partial' ? '中断前' : '节点回复', m.content, { formatted: m.role === 'assistant' || m.role === 'partial' }));
  if (n.stream && n.kind !== 'plan') step('stream', 'reply', waiting ? '当前回复' : '正在回复', n.stream, { status: liveStatus });
  if (waiting) step('ask', 'approval', waiting.kind === 'confirm' ? '待审批' : '待回答', '返回画布处理此节点的请求', { status: 'waiting' });
  if (n.error) step('error', 'warn', state === 'paused' ? '执行中断' : '执行失败', n.error, { status: state === 'paused' ? 'paused' : 'error' });
  return { id: n.id, title: n.name, user: n.task, time: n.started, durationMs: state === 'running' ? null : n.elapsed, state, steps, model: model.name || model.id };
}
function renderProject(snapshot) {
  const p = snapshot.current;
  if (!p || src.key !== p.id) return;
  const sig = p.id + ':' + snapshot.revision + (p.id === board?.replayState()?.current?.id ? ':live' : ':history');
  if (sig === graphSig) return;
  const turns = p.nodes.map(n => projectTurn(n, snapshot)).sort((a,b) => (a.time || Infinity) - (b.time || Infinity));
  graphSig = sig;
  graph = { kind: 'blueprint', key: p.id, title: p.goal, client: '按节点汇总', turns, active: turns.some(t => t.state === 'running') };
  sourceLabel(p.goal); render();
}
function onProjectChange() {
  if ($('rg-replay').hidden || projectFrame) return;
  projectFrame = setTimeout(() => {
    projectFrame = 0; if ($('rg-replay').hidden) return;
    const data = board?.replayState();
    if (src?.kind === 'blueprint' && src.key === data?.current?.id) renderProject(data);
    if (picker.matches(':popover-open') && !records.contains(document.activeElement)) listRecords(true);
  }, 240);
}
function listRecords(keepScroll = false) {
  const scroll = keepScroll ? records.scrollTop : 0;
  const q = sourceQuery.value.trim().toLowerCase(), p = board?.replayState()?.current;
  const chats = (catalog?.chats || []).map(r => ({ ...r, kind: 'chat' }));
  const ais = (catalog?.ais || []).map(r => ({ ...r, kind: 'ai' }));
  const quick = [p && { kind: 'blueprint', key: p.id, title: p.goal, at: p.updated, workspace: base(p.root), sub: '当前蓝图' }, currentChat()].filter(Boolean);
  const history = (board?.replayState()?.recent || []).map(x => ({ kind: 'blueprint', key: x.id, title: x.goal, at: x.updated, workspace: base(x.root), sub: '蓝图' }));
  const recent = [...history, ...chats, ...ais].filter(r => !quick.some(x => same(x, r))).sort((a,b) => (b.at || 0) - (a.at || 0));
  const page = document.createDocumentFragment(); let total = 0;
  for (const [title, rows] of [['快速打开', quick], ['运行中', recent.filter(r => r.running)], ['最近使用', recent.filter(r => !r.running)]]) {
    const visible = rows.filter(r => (category === 'all' || category === r.kind) && (!q || [r.title,r.workspace,r.client,r.sub].join(' ').toLowerCase().includes(q)));
    if (!visible.length) continue;
    total += visible.length; page.append(el('h3', '', title));
    for (const r of visible) {
      const b = el('button', 'rg-record'), text = el('span'); b.type = 'button'; b.title = r.title;
      const kind = r.sub || (r.kind === 'ai' ? '协作成员' : r.key === catalog?.current ? '当前对话' : '对话');
      const when = r.at ? new Date(r.at).toLocaleString('zh-CN', { month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false }) : '';
      text.append(el('span', 'wk-ellipsis', one(r.title, 120) || kind), el('small', 'wk-ellipsis', [kind, r.workspace || r.client, when].filter(Boolean).join(' · ')));
      b.append(icon(r.kind === 'blueprint' ? 'type-hierarchy' : r.kind === 'ai' ? 'organization' : 'comment'), text);
      if (r.running) b.append(el('i', 'dot'));
      if (same(src, r)) { b.setAttribute('aria-current', 'true'); b.append(icon('check')); }
      b.onclick = () => { picker.hidePopover(); pickSource(r); sourceButton.focus(); }; page.append(b);
    }
  }
  if (!total) page.append(el('div','rg-no-match', catalogError || (!catalog ? '正在读取记录…' : q ? '没有匹配的记录' : '暂无记录')));
  records.replaceChildren(page); records.scrollTop = scroll; $('rg-record-count').textContent = catalogError || `${total} 条记录`;
}
function showRecords() {
  if (picker.matches(':popover-open')) return;
  sourceQuery.value = ''; category = 'all';
  for (const b of $('rg-categories').children) b.setAttribute('aria-pressed', String(b.dataset.kind === category));
  listRecords(); picker.showPopover(); sourceButton.setAttribute('aria-expanded','true');
  const r = sourceButton.getBoundingClientRect(); picker.style.right = Math.max(8, Math.min(innerWidth - r.right, innerWidth - picker.offsetWidth - 8)) + 'px';
  picker.style.top = Math.min(r.bottom + 5, innerHeight - 100) + 'px'; picker.style.maxHeight = `min(530px, calc(100vh - ${r.bottom + 14}px))`;
  sourceQuery.focus();
}
picker.ontoggle = () => sourceButton.setAttribute('aria-expanded', String(picker.matches(':popover-open')));
sourceQuery.oninput = () => listRecords();
for (const b of $('rg-categories').children) b.onclick = () => {
  category = b.dataset.kind; for (const tab of b.parentElement.children) tab.setAttribute('aria-pressed', String(tab === b)); listRecords(); sourceQuery.focus();
};
picker.onkeydown = e => {
  e.stopPropagation(); if (e.isComposing) return;
  if (e.key === 'Escape') { e.preventDefault(); picker.hidePopover(); sourceButton.focus(); return; }
  if (e.key === 'Enter' && e.target === sourceQuery) { e.preventDefault(); records.querySelector('button')?.click(); return; }
  if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
  e.preventDefault(); const rows = [sourceQuery, ...records.querySelectorAll('button')];
  rows[(Math.max(0,rows.indexOf(e.target)) + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length].focus();
};
let sourceSeq = 0;
async function sources(auto = false) {
  const request = ++sourceSeq;
  try {
    const data = await call('sources'); if (request !== sourceSeq || $('rg-replay').hidden) return;
    catalog = data; catalogError = '';
    if (auto && !src && data.current) pickSource(currentChat());
    const rows = src?.kind === 'ai' ? data.ais : data.chats;
    sourceLabel(rows.find(r => r.key === src?.key)?.title || graph?.title);
    if (picker.matches(':popover-open')) { if (!records.contains(document.activeElement)) listRecords(true); }
    else if (auto && !src) showRecords();
  } catch (e) { if (request !== sourceSeq) return; catalogError = '记录加载失败，请刷新'; if (picker.matches(':popover-open')) listRecords(); else toast(e.message, true); }
}
sourceButton.onclick = () => { showRecords(); void sources(); };
$('rg-current').onclick = () => pickSource(currentChat());
$('rg-native').onclick = async () => {
  picker.hidePopover();
  const request = sourceSeq;
  const next = await pickHistory($('rg-native'), 'source', src);
  if (!next || request !== sourceSeq || $('rg-replay').hidden) return;
  ++sourceSeq;
  pickSource(next); sourceLabel(next.title);
};
$('bp-refresh').onclick = () => { if (src) void load(true); if (!isStandaloneBpProject) void sources(); };
function selectTab(active) {
  for (const button of active.parentElement.querySelectorAll('[role="tab"]')) {
    button.setAttribute('aria-selected', String(button === active));
    button.tabIndex = button === active ? 0 : -1;
  }
}
for (const list of document.querySelectorAll('[role="tablist"]')) {
  list.onkeydown = e => {
    const tabs = [...list.querySelectorAll('[role="tab"]')], index = tabs.indexOf(e.target);
    if (index < 0) return;
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next == null) return;
    e.preventDefault(); const target = tabs[(next + tabs.length) % tabs.length]; target.focus(); target.click();
  };
}
function switchPage(replay, focus) {
  picker.hidePopover(); ++sourceSeq;
  if (isStandaloneBpProject && replay) {
    focus = { kind: 'blueprint', key: bpStandalone.projectId, nodeId: focus?.nodeId };
  }
  $('bp-app').hidden = replay; $('rg-replay').hidden = !replay;
  $('bp-actions').hidden = replay; $('bp-history').hidden = !replay;
  selectTab($(replay ? 'bp-replay' : 'bp-tab'));
  persist();
  clearTimeout(gTimer); graphRequest++; busy = false;
  if (replay) { board?.hide(); pickSource(focus, focus?.nodeId); if (!isStandaloneBpProject) void sources(true); }
  else board?.show();
}
$('bp-tab').onclick = () => switchPage(false);
if ($('bp-back-canvas')) $('bp-back-canvas').onclick = () => switchPage(false);
$('bp-replay').onclick = () => {
  if (isStandaloneBpProject) {
    if ($('rg-replay').hidden) switchPage(true, { kind: 'blueprint', key: bpStandalone.projectId });
    return;
  }
  if (!$('rg-replay').hidden) { sourceButton.click(); return; }
  const key = board?.activeProject(); switchPage(true, key ? { kind: 'blueprint', key } : null);
};
const board = window.mountBlueprint?.({
  openBlueprint, enterMotion,
  boot: window.__ALLDE_BOOT_BP__ || {},
  postMessage: msg => vscode.postMessage(msg),
  $, el, svg, icon, call, toast, openFile, copy, dur, selectTab, zoomControls, taskProgress, pickHistory, canvasViews, persist,
  // Reading a reply must not fetch model-supplied image URLs or local files.
  markdown: text => RX?.markdown(text, { host: rxHost, inlineImages: false }) || el('p', 'bp-text', text),
  showCanvas: () => switchPage(false), onProjectChange,
  showReplay: (key, nodeId) => {
    reading = true; $('top').replaceChildren();
    if (!nodeId) { openItem = null; openTurn = undefined; followTail = true; searchBox.value = ''; L = null; setFilter('all'); }
    switchPage(true, { kind: 'blueprint', key, nodeId });
  }
});
if (!board) {
  // A missing script isn't a request to replay the last conversation.
  document.body.removeAttribute('data-bp-opening');
  $('bp-app').removeAttribute('aria-busy');
  const retry = el('button', 'wk-btn ghost', '蓝图未能初始化，重新加载');
  retry.type = 'button'; retry.onclick = () => location.reload();
  $('bp-create').replaceChildren(retry);
}
})();
