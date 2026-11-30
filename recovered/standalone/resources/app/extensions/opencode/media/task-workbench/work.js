(() => {
'use strict';
const vscode = acquireVsCodeApi(), $ = id => document.getElementById(id), pending = new Map();
let sequence = 0, revealSelected = false, data = null, selectedId = null, creating = false, createStatus = 'todo', drawer = 'item', editingProject = null, draftDirty = false, escArmed = 0, draggingId = null;
const collapsedGroups = new Set();
const saved = vscode.getState() || {};
let projectFilter = saved.projectFilter || '', assigneeFilter = saved.assigneeFilter || '', showClosed = !!saved.showClosed, viewMode = saved.viewMode === 'board' ? 'board' : 'list';

const STATUS_ORDER = ['in_progress', 'in_review', 'blocked', 'todo', 'backlog', 'done', 'cancelled'];
const BOARD_ORDER = ['backlog', 'todo', 'in_progress', 'in_review', 'blocked', 'done', 'cancelled'];
const STATUS_ICON = { backlog: 'circle-large-outline', todo: 'record', in_progress: 'play-circle', in_review: 'eye', blocked: 'warning', done: 'pass-filled', cancelled: 'circle-slash' };
const CREATE_STATUSES = ['backlog', 'todo', 'in_progress'];
const PRIORITY = { none: '无', low: '低', medium: '中', high: '高', urgent: '紧急' };
const PRIORITY_RANK = ['urgent', 'high', 'medium', 'low', 'none'];
const KIND = { user: '用户', session: '对话', agent: 'Bridge 代理', automation: '自动化' };
const ACTOR_ICON = { user: 'person', session: 'terminal', agent: 'robot', automation: 'clock', none: 'person' };
const PRIO_ICON = { urgent: 'prio-urgent', high: 'prio-high', medium: 'prio-medium', low: 'prio-low', none: 'prio-none' };

const SVG = {
  work: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M5.2 8.2l2 2 3.8-4"/>',
  add: '<path d="M8 3.2v9.6M3.2 8h9.6"/>',
  search: '<circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2l3 3"/>',
  refresh: '<path d="M13 8a5 5 0 1 1-1.4-3.5M13 2.8v2.8h-2.8"/>',
  close: '<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/>',
  back: '<path d="M10 3.8L5.8 8 10 12.2"/>',
  trash: '<path d="M3.2 4.5h9.6M6 4.5V3h4v1.5M4.6 4.5l.6 8.8h5.6l.6-8.8"/>',
  history: '<path d="M3.2 8a4.8 4.8 0 1 0 1.4-3.4M3.2 2.8v2.6h2.6M8 5.4v2.8l2 1.2"/>',
  folder: '<path d="M2.2 4.2h4l1.4 1.6h6.2v6.6H2.2z"/>',
  'folder-opened': '<path d="M2.2 4.2h3.8l1.3 1.5h6.2v2M2.2 12.5l1.6-4.8h10l-1.6 4.8z"/>',
  diff: '<path d="M5 3.5v5M2.5 6h5M9 11.5h4.5M9 6h4.5"/>',
  comment: '<path d="M2.5 3.2h11v7.6H6.2L3.2 13.2v-2.4H2.5z"/>',
  'comment-discussion': '<path d="M2.2 3h8.8v6H5.2L2.8 11V9H2.2zM6.8 10.8h4.2l2.2 1.8v-1.8h.6V6h-1.6"/>',
  check: '<path d="M3.2 8.3l3.1 3.1 6.5-6.6"/>',
  warning: '<path d="M8 2.6l5.8 10.4H2.2zM8 6.6v3M8 11.4h.01"/>',
  'chevron-right': '<path d="M6 3.8L10.2 8 6 12.2"/>',
  'pass-filled': '<circle cx="8" cy="8" r="5.5"/><path d="M5.4 8.1l1.8 1.8 3.5-3.6"/>',
  pass: '<circle cx="8" cy="8" r="5.5"/><path d="M5.4 8.1l1.8 1.8 3.5-3.6"/>',
  'circle-slash': '<circle cx="8" cy="8" r="5.5"/><path d="M4.2 11.8l7.6-7.6"/>',
  person: '<circle cx="8" cy="5.3" r="2.3"/><path d="M3.5 13.2c.6-2.3 2.3-3.5 4.5-3.5s3.9 1.2 4.5 3.5"/>',
  terminal: '<rect x="2.3" y="3" width="11.4" height="10" rx="1.2"/><path d="M4.8 6.2l2.1 1.8-2.1 1.8M8.2 10h3"/>',
  robot: '<rect x="3" y="4.8" width="10" height="7.8" rx="1.5"/><path d="M8 2.4v2.4M5.8 8.2h.01M10.2 8.2h.01M6 10.6h4"/>',
  clock: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.2l2.2 1.3"/>',
  eye: '<path d="M1.8 8s2.3-4 6.2-4 6.2 4 6.2 4-2.3 4-6.2 4-6.2-4-6.2-4z"/><circle cx="8" cy="8" r="1.8"/>',
  'circle-large-outline': '<circle cx="8" cy="8" r="5.2" stroke-dasharray="2.2 2"/>',
  'play-circle': '<circle cx="8" cy="8" r="5.5"/><path d="M6.6 5.6l4 2.4-4 2.4z"/>',
  'git-pull-request': '<circle cx="4.5" cy="4.2" r="1.5"/><circle cx="4.5" cy="11.8" r="1.5"/><circle cx="11.5" cy="11.8" r="1.5"/><path d="M4.5 5.7v4.6M7.5 4.2h2.5a1.5 1.5 0 0 1 1.5 1.5v4.6"/>',
  'circle-filled': '<circle cx="8" cy="8" r="3"/>',
  'server-process': '<rect x="2.5" y="3" width="11" height="4" rx="1"/><rect x="2.5" y="9" width="11" height="4" rx="1"/><path d="M5 5h.01M5 11h.01"/>',
  record: '<circle cx="8" cy="8" r="5.2"/>',
  'prio-urgent': '<path d="M4.2 7.5L8 3.7l3.8 3.8M4.2 11.8L8 8l3.8 3.8"/>',
  'prio-high': '<path d="M4.2 10.2L8 6.2l3.8 4"/>',
  'prio-medium': '<path d="M4 6.5h8M4 9.5h8"/>',
  'prio-low': '<path d="M4.2 5.8L8 9.8l3.8-4"/>',
  'prio-none': '<path d="M5 8h6"/>'
};

function el(tag, text, className) {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = text;
  if (className) n.className = className;
  return n;
}
function icon(name, extra = '') {
  const wrap = el('span', undefined, 'wk-vi' + (extra ? ' ' + extra : ''));
  wrap.setAttribute('aria-hidden', 'true');
  wrap.innerHTML = '<svg viewBox="0 0 16 16">' + (SVG[name] || SVG['circle-filled']) + '</svg>';
  return wrap;
}
function opt(value, text, selected) {
  const o = el('option', text);
  o.value = value;
  if (selected) o.selected = true;
  return o;
}
function button(label, { cls = 'wk-btn', ic, title, onClick } = {}) {
  const b = el('button', undefined, cls);
  b.type = 'button';
  if (ic) b.append(icon(ic));
  if (label) b.append(el('span', label));
  if (title) { b.title = title; if (!label) b.setAttribute('aria-label', title); }
  if (onClick) b.addEventListener('click', onClick);
  return b;
}
function iconButton(ic, title, onClick, cls = 'wk-icon-btn') {
  return button('', { cls, ic, title, onClick });
}

function __ocArenaToast(el,msg,forceErr){if(!el)return;const s=String(msg??"").trim();if(!s){clearTimeout(el.__atT);el.classList.remove("show","is-wrap");el.replaceChildren();el.hidden=true;el.classList.add("hidden");return;}const neg=/(?:无|零|没有|未发现|0\s*个?)\s*(?:错误|异常|失败|告警|警告)|\b(?:no|zero|0|without)\s+(?:errors?|failures?|exceptions?|warnings?)\b/gi;const cl=s.replace(neg," ");let k="info";if(forceErr)k="error";else if(!/成功|失败|已完成|错误|超时|出错|无法|未能|已取消|已停止|已结束|已保存|已复制|已删除|已恢复/.test(cl)&&(/^(?:正在|等待|请稍候|稍候|准备)/.test(s)||/加载中|下载中|处理中|登录中|验证中|同步中|扫描中|测试中|重试中|限流中|请稍候/.test(s)||/(?:\.\.\.|…)$/.test(s)))k="spinner";else if(/失败|错误|无法|不能|异常|出错|超时|被拒|无效|损坏|\b(?:failed|failure|error|exception|invalid|denied|timeout)\b/i.test(cl))k="error";else if(/成功|已完成|完成|已保存|已复制|已更新|已应用|已连接|已创建|已删除|已导出|已导入|已同步|已添加|已移除|已启用|已禁用|已开启|已关闭|已恢复|已发送|已清理|\b(?:saved|copied|completed|succeeded|updated|created|deleted|done)\b/i.test(s))k="success";else if(/注意|警告|限流|受限|跳过|未找到|未配置|缺少|先填|\b(?:warning|warn|skipped|deprecated|missing)\b/i.test(cl))k="warning";const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 16 16");const mk=(t,a)=>{const n=document.createElementNS(ns,t);for(const[x,y]of Object.entries(a))n.setAttribute(x,String(y));svg.appendChild(n);};if(k==="spinner"){svg.classList.add("is-spin");mk("circle",{cx:8,cy:8,r:6.5,fill:"none",stroke:"#40424a","stroke-width":2});mk("circle",{cx:8,cy:8,r:6.5,fill:"none",stroke:"#60aaff","stroke-width":2,"stroke-linecap":"round","stroke-dasharray":"10.2 40.84"});}else{mk("circle",{cx:8,cy:8,r:8,fill:k==="success"?"#54d686":k==="error"?"#ff636e":k==="warning"?"#ffbe3c":"#60aaff"});if(k==="success")mk("path",{d:"M4.5 8.3L7 10.85L11.65 5.45",fill:"none",stroke:"#242529","stroke-width":1.85,"stroke-linecap":"round","stroke-linejoin":"round"});else if(k==="error")mk("path",{d:"M5.35 5.35L10.65 10.65M10.65 5.35L5.35 10.65",fill:"none",stroke:"#242529","stroke-width":1.85,"stroke-linecap":"round"});else if(k==="warning"){mk("path",{d:"M8 4.35L8 8.75",fill:"none",stroke:"#242529","stroke-width":1.9,"stroke-linecap":"round"});mk("circle",{cx:8,cy:11.55,r:1.08,fill:"#242529"});}else{mk("circle",{cx:8,cy:4.65,r:1.08,fill:"#242529"});mk("path",{d:"M8 7.45L8 11.65",fill:"none",stroke:"#242529","stroke-width":1.85,"stroke-linecap":"round"});}}const ic=document.createElement("span");ic.className="oc-at-ic";ic.setAttribute("aria-hidden","true");ic.appendChild(svg);const tx=document.createElement("span");tx.className="oc-at-tx";tx.textContent=s;el.replaceChildren(ic,tx);el.classList.add("oc-at-pill");el.classList.remove("hidden","error","err","tc-out","is-wrap");el.hidden=false;void el.offsetWidth;el.classList.add("show");requestAnimationFrame(()=>{const ov=tx.scrollWidth>tx.clientWidth+1;tx.classList.toggle("is-faded",ov);el.classList.toggle("is-wrap",tx.scrollWidth>Math.max(120,window.innerWidth-76));});const life=k==="error"?6500:k==="warning"?5500:k==="spinner"?8000:3800;const hide=()=>{clearTimeout(el.__atT);el.classList.remove("show");el.__atT=setTimeout(()=>{if(!el.classList.contains("show")){el.replaceChildren();el.hidden=true;el.classList.add("hidden");}},180);};const arm=(ms)=>{clearTimeout(el.__atT);el.__atRem=ms;el.__atAt=Date.now();el.__atT=setTimeout(()=>{if(!el.__atHov)hide();},ms);};if(!el.__atBound){el.__atBound=true;el.addEventListener("mouseenter",()=>{el.__atHov=true;if(el.__atT){el.__atRem=Math.max(1200,(el.__atRem||1200)-(Date.now()-(el.__atAt||Date.now())));clearTimeout(el.__atT);}});el.addEventListener("mouseleave",()=>{el.__atHov=false;if(el.classList.contains("show"))arm(1200);});el.addEventListener("click",hide);}if(!el.__atHov)arm(life);}
function notice(text, error = false) { __ocArenaToast($('feedback'), text, !!error); }
function api(action, input = {}) { return new Promise((resolve, reject) => { const id = 'wk_' + (++sequence); pending.set(id, { resolve, reject }); vscode.postMessage({ type: 'action', id, action, input }); }); }
async function act(action, input, buttonEl, ok = '已保存') {
  if (buttonEl) buttonEl.disabled = true;
  try { const v = await api(action, input); if (ok) notice(ok); return v; }
  catch (e) { notice(e.message, true); throw e; }
  finally { if (buttonEl) buttonEl.disabled = false; }
}

const fmt = iso => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString('zh-CN', { hour12: false }); };
function rel(iso) {
  if (!iso) return '';
  const diff = Date.now() - Date.parse(iso), s = Math.round(diff / 1000);
  if (!(s >= 0)) return fmt(iso);
  return s < 60 ? '刚刚' : s < 3600 ? Math.round(s / 60) + 'm' : s < 86400 ? Math.round(s / 3600) + 'h' : Math.round(s / 86400) + 'd';
}
function timeEl(iso, cls = 'wk-time') { const t = el('time', rel(iso), cls); if (iso) { t.dateTime = iso; t.title = fmt(iso); } return t; }
const statusName = id => data?.statuses.find(s => s.id === id)?.name || id;
const projectName = id => data?.projects.find(p => p.id === id)?.name || '无项目';
function persist() { vscode.setState({ projectFilter, assigneeFilter, showClosed, viewMode }); }
const shortName = name => String(name || '').replace(/^(对话|Bridge 代理|自动化)\s*·\s*/, '').replace(/（用户）$/, '');

function prioGlyph(priority) {
  const p = priority || 'none';
  const wrap = el('span', undefined, 'wk-prio-ic ' + p);
  wrap.title = '优先级：' + (PRIORITY[p] || p);
  wrap.append(icon(PRIO_ICON[p] || 'prio-none', 'sm'));
  return wrap;
}
function actorIcon(who) {
  const kind = who?.kind || 'none';
  const wrap = el('span', undefined, 'wk-actor-ic');
  wrap.append(icon(ACTOR_ICON[kind] || 'person', 'sm'));
  return wrap;
}
function assigneeChip(a) {
  const c = el('span', undefined, 'wk-chip' + (a ? '' : ' muted'));
  if (a) {
    c.append(actorIcon(a), el('span', shortName(a.name), 'wk-ellipsis'));
    c.title = '负责人：' + a.name + '（' + (KIND[a.kind] || a.kind) + '）';
  } else {
    c.append(icon('person', 'sm'), el('span', '未指派'));
    c.title = '未指派';
  }
  return c;
}
function parseDiffStat(s) {
  const m = /(\d+) files? changed(?:, (\d+) insertions?\(\+\))?(?:, (\d+) deletions?\(-\))?/.exec(s || '');
  return m ? { files: +m[1], add: +(m[2] || 0), del: +(m[3] || 0) } : null;
}
function diffStatEl(s) {
  const d = parseDiffStat(s), box = el('div', undefined, 'wk-diffstat');
  if (!d) { box.append(el('span', s, 'wk-muted')); return box; }
  box.append(icon('diff', 'sm'), el('span', d.files + ' 个文件'), el('span', '+' + d.add, 'add'), el('span', '−' + d.del, 'del'));
  const bar = el('span', undefined, 'wk-diffbar'), total = d.add + d.del, a = total ? Math.round(5 * d.add / total) : 0, r = total ? Math.min(5 - a, Math.round(5 * d.del / total)) : 0;
  for (let i = 0; i < 5; i++) bar.append(el('i', undefined, i < a ? 'a' : i < a + r ? 'd' : ''));
  bar.setAttribute('aria-hidden', 'true');
  box.append(bar);
  box.title = s;
  return box;
}
function emptyState(ic, title, sub, actionBtn) {
  const e = el('div', undefined, 'wk-empty wk-flex1');
  const box = el('span', undefined, 'wk-empty-ic');
  box.append(icon(ic, 'lg'));
  e.append(box, el('strong', title));
  if (sub) e.append(el('span', sub));
  if (actionBtn) e.append(actionBtn);
  return e;
}

function syncViewButtons() {
  for (const b of $('view-mode').querySelectorAll('button[data-view]')) {
    const on = b.dataset.view === viewMode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
  $('new-project')?.setAttribute('aria-pressed', String(drawer === 'projects'));
}
function renderFilters() {
  $('project-filter').replaceChildren(opt('', '全部项目', !projectFilter), ...data.projects.map(p => opt(p.id, p.name, p.id === projectFilter)), opt('__none', '无项目', projectFilter === '__none'));
  const seen = new Map();
  for (const a of data.assignees) seen.set(a.kind + '|' + a.id, a);
  for (const i of data.items) if (i.assignee) { const k = i.assignee.kind + '|' + i.assignee.id; if (!seen.has(k)) seen.set(k, i.assignee); }
  const others = [...seen.entries()].filter(([k]) => k !== 'user|user');
  if (assigneeFilter && !['__me', '__none'].includes(assigneeFilter) && !seen.has(assigneeFilter)) assigneeFilter = '';
  $('assignee-filter').replaceChildren(opt('', '全部负责人', !assigneeFilter), opt('__me', '我', assigneeFilter === '__me'), opt('__none', '未指派', assigneeFilter === '__none'), ...others.map(([k, a]) => opt(k, shortName(a.name), k === assigneeFilter)));
  $('show-closed').setAttribute('aria-pressed', String(showClosed));
  syncViewButtons();
}
function visibleItems() {
  const q = $('search').value.trim().toLowerCase();
  return data.items.filter(i => (!projectFilter || (projectFilter === '__none' ? !i.projectId : i.projectId === projectFilter))
    && (showClosed || !['done', 'cancelled'].includes(i.status))
    && (!assigneeFilter || (assigneeFilter === '__none' ? !i.assignee : assigneeFilter === '__me' ? i.assignee?.kind === 'user' : i.assignee && (i.assignee.kind + '|' + i.assignee.id) === assigneeFilter))
    && (!q || (i.title + '\n' + i.description + '\n#' + i.number).toLowerCase().includes(q)));
}

async function dropToStatus(itemId, targetStatus) {
  const item = data?.items.find(i => i.id === itemId);
  if (!item || item.status === targetStatus) return;
  if (targetStatus === 'done') { await act('markDone', { id: item.id, expected_revision: item.revision }, null, '已标记完成'); return; }
  if (targetStatus === 'blocked' && !item.blockedReason) {
    openItem(item.id);
    const st = $('d-status'), bl = $('d-blocked');
    if (st) { st.value = 'blocked'; st.dispatchEvent(new Event('change')); }
    if (bl) bl.focus();
    notice('请填写受阻原因后保存');
    return;
  }
  await act('updateItem', { id: item.id, patch: { expected_revision: item.revision, status: targetStatus } }, null, '已移至「' + statusName(targetStatus) + '」');
}

function bindDragSource(node, item) {
  node.draggable = true;
  node.addEventListener('dragstart', e => {
    draggingId = item.id;
    node.classList.add('is-dragging');
    if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', item.id); }
  });
  node.addEventListener('dragend', () => {
    draggingId = null;
    node.classList.remove('is-dragging');
    document.querySelectorAll('.is-drop').forEach(n => n.classList.remove('is-drop'));
  });
}
function bindDropZone(zone, status) {
  zone.addEventListener('dragover', e => { if (!draggingId) return; e.preventDefault(); zone.classList.add('is-drop'); });
  zone.addEventListener('dragleave', e => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('is-drop'); });
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('is-drop');
    const id = draggingId || e.dataTransfer?.getData('text/plain');
    if (id) void dropToStatus(id, status);
  });
}

function card(item) {
  const c = el('button', undefined, 'wk-card p-' + (item.priority || 'none'));
  c.type = 'button';
  c.dataset.id = item.id;
  if (item.id === selectedId && !creating && drawer === 'item') c.setAttribute('aria-current', 'true');
  c.setAttribute('aria-label', '#' + item.number + ' ' + item.title + '，' + statusName(item.status) + '，优先级' + PRIORITY[item.priority]);

  const top = el('div', undefined, 'wk-card-top');
  top.append(prioGlyph(item.priority), el('span', '#' + item.number, 'wk-num'), timeEl(item.updatedAt));
  c.append(top, el('div', item.title, 'wk-card-title'));

  const meta = el('div', undefined, 'wk-card-meta');
  meta.append(assigneeChip(item.assignee));
  if (!projectFilter && item.projectId) {
    const p = el('span', undefined, 'wk-chip');
    p.append(icon('folder', 'sm'), el('span', projectName(item.projectId), 'wk-ellipsis'));
    p.title = '项目：' + projectName(item.projectId);
    meta.append(p);
  }
  if (item.comments?.length) {
    const n = el('span', undefined, 'wk-chip muted');
    n.append(icon('comment', 'sm'), el('span', String(item.comments.length)));
    n.title = item.comments.length + ' 条评论';
    meta.append(n);
  }
  c.append(meta);

  if (item.status === 'blocked' && item.blockedReason) {
    const b = el('div', undefined, 'wk-blocked');
    b.append(icon('warning', 'sm'), el('span', item.blockedReason));
    c.append(b);
  }
  c.addEventListener('click', () => openItem(item.id));
  bindDragSource(c, item);
  return c;
}

function renderGroupedList(board, items) {
  board.classList.add('is-list');
  if (!items.length) {
    board.append(emptyState('search', '没有匹配的工作项', '清空筛选关键词或切换上方项目 / 负责人过滤条件'));
    return;
  }
  for (const status of STATUS_ORDER) {
    if (!showClosed && ['done', 'cancelled'].includes(status)) continue;
    const list = items.filter(i => i.status === status).sort((a, b) => PRIORITY_RANK.indexOf(a.priority) - PRIORITY_RANK.indexOf(b.priority) || b.updatedAt.localeCompare(a.updatedAt));
    if (!list.length) continue;

    const grp = el('details', undefined, 'wk-group s-' + status);
    grp.open = !collapsedGroups.has(status);
    grp.addEventListener('toggle', () => { if (grp.open) collapsedGroups.delete(status); else collapsedGroups.add(status); });
    bindDropZone(grp, status);

    const sum = el('summary');
    sum.append(
      icon('chevron-right', 'sm wk-chev'),
      icon(STATUS_ICON[status] || 'record', 'sm wk-group-tone'),
      el('span', statusName(status)),
      el('span', String(list.length), 'wk-count')
    );
    if (CREATE_STATUSES.includes(status)) {
      const addBtn = iconButton('add', '在「' + statusName(status) + '」中新建', e => { e.preventDefault(); e.stopPropagation(); startCreate(status); }, 'wk-icon-btn sm wk-group-add');
      sum.append(addBtn);
    }
    grp.append(sum);

    const rows = el('div', undefined, 'wk-list-rows');
    rows.setAttribute('role', 'list');
    for (const item of list) {
      const row = el('button', undefined, 'wk-trow' + (['done', 'cancelled'].includes(item.status) ? ' is-closed' : ''));
      row.type = 'button';
      row.dataset.id = item.id;
      row.setAttribute('role', 'listitem');
      if (item.id === selectedId && !creating && drawer === 'item') row.setAttribute('aria-current', 'true');

      const titleCell = el('div', undefined, 'wk-tcell-title');
      titleCell.append(el('span', item.title, 'wk-ellipsis'));
      if (item.status === 'blocked' && item.blockedReason) {
        const br = el('span', item.blockedReason, 'wk-xs wk-ellipsis');
        br.classList.add('wk-badge', 'failed');
        titleCell.append(br);
      }

      const tagsCell = el('div', undefined, 'wk-tcell-tags wk-hide-md');
      if (!projectFilter && item.projectId) {
        const pj = el('span', undefined, 'wk-chip tag');
        pj.append(icon('folder', 'sm'), el('span', projectName(item.projectId), 'wk-ellipsis'));
        tagsCell.append(pj);
      }
      if (item.comments?.length) {
        const cm = el('span', undefined, 'wk-chip muted');
        cm.append(icon('comment', 'sm'), el('span', String(item.comments.length)));
        tagsCell.append(cm);
      }
      if (item.delivery) {
        const dl = el('span', undefined, 'wk-chip muted');
        dl.append(icon('git-pull-request', 'sm'));
        dl.title = '已附交付摘要';
        tagsCell.append(dl);
      }

      row.append(
        prioGlyph(item.priority),
        el('span', '#' + item.number, 'wk-num'),
        titleCell,
        tagsCell,
        assigneeChip(item.assignee),
        timeEl(item.updatedAt, 'wk-tcell-time')
      );
      row.addEventListener('click', () => openItem(item.id));
      bindDragSource(row, item);
      rows.append(row);
    }
    grp.append(rows);
    board.append(grp);
  }
}

function renderBoard() {
  const items = visibleItems(), board = $('board'), scroll = board.scrollLeft, prevListTop = board.scrollTop;
  const colScroll = new Map([...board.querySelectorAll('.wk-col')].map(c => [c.dataset.status, c.querySelector('.wk-col-body')?.scrollTop || 0]));
  board.replaceChildren();
  board.classList.remove('is-list');

  const open = data.items.filter(i => !['done', 'cancelled'].includes(i.status)).length;
  $('summary').textContent = open + ' 进行中' + (items.length !== data.items.length ? ' · ' + items.length + ' 显示' : '');

  if (!data.items.length) {
    board.append(emptyState('work', '暂无工作项', '点击右侧或下方「新建工作项」，或由对话中的代理通过 work_create 创建并同步进展。', button('新建工作项', { cls: 'wk-btn primary', ic: 'add', onClick: () => startCreate('todo') })));
    return;
  }
  if (viewMode === 'list') {
    renderGroupedList(board, items);
    board.scrollTop = prevListTop;
    return;
  }

  for (const status of BOARD_ORDER) {
    if (!showClosed && ['done', 'cancelled'].includes(status)) continue;
    const list = items.filter(i => i.status === status).sort((a, b) => PRIORITY_RANK.indexOf(a.priority) - PRIORITY_RANK.indexOf(b.priority) || b.updatedAt.localeCompare(a.updatedAt));
    const col = el('section', undefined, 'wk-col s-' + status + (list.length ? '' : ' is-empty'));
    col.dataset.status = status;
    col.setAttribute('aria-label', statusName(status) + '，' + list.length + ' 项');

    const head = el('header', undefined, 'wk-col-head'), h = el('h2');
    h.append(icon(STATUS_ICON[status] || 'circle-large-outline'), el('span', statusName(status), 'wk-ellipsis'), el('span', String(list.length), 'wk-count'));
    head.append(h);
    if (CREATE_STATUSES.includes(status)) head.append(iconButton('add', '在「' + statusName(status) + '」中新建', () => startCreate(status), 'wk-icon-btn sm'));

    const body = el('div', undefined, 'wk-col-body');
    body.setAttribute('role', 'list');
    for (const item of list) {
      const li = el('div');
      li.setAttribute('role', 'listitem');
      li.append(card(item));
      body.append(li);
    }
    if (!list.length) body.append(el('div', status === 'in_review' ? '暂无待验收' : status === 'blocked' ? '无受阻项' : '暂无条目', 'wk-col-empty'));

    bindDropZone(col, status);
    col.append(head, body);
    board.append(col);
    body.scrollTop = colScroll.get(status) || 0;
  }
  board.scrollLeft = scroll;
}

function confirmDiscard() { if (draftDirty) notice('已放弃未保存的修改。'); draftDirty = false; }
function openItem(id) {
  if (id !== selectedId || creating || drawer !== 'item') confirmDiscard();
  selectedId = id;
  creating = false;
  drawer = 'item';
  revealSelected = true;
  $('detail').dataset.mobileOpen = 'true';
  render(true);
}
function startCreate(status = 'todo') {
  confirmDiscard();
  creating = true;
  createStatus = status;
  drawer = 'item';
  $('detail').dataset.mobileOpen = 'true';
  render(true);
  $('d-title')?.focus();
}
function leaveSpecialMode() {
  confirmDiscard();
  delete $('detail').dataset.mobileOpen;
  creating = false;
  drawer = 'item';
  if (!selectedId || !data?.items.some(i => i.id === selectedId)) {
    selectedId = visibleItems()[0]?.id || data?.items[0]?.id || null;
  }
  render(true);
}
function paneHead(titleNodes, actions = []) {
  const head = el('header', undefined, 'wk-pane-head');
  const mobileBack = iconButton('back', '返回列表', () => { delete $('detail').dataset.mobileOpen; }, 'wk-icon-btn wk-mobile-only');
  const g = el('div', undefined, 'wk-grow');
  g.append(...titleNodes);
  head.append(mobileBack, g, ...actions);
  return head;
}
function field(label, control, hint) {
  const w = el('div', undefined, 'wk-field'), l = el('label', label);
  if (control.id) l.htmlFor = control.id;
  w.append(l, control);
  if (hint) w.append(el('div', hint, 'wk-field-hint'));
  return w;
}
function prop(grid, label, control) {
  const l = el('label', label);
  if (control.id) l.htmlFor = control.id;
  grid.append(l, control);
  return [l, control];
}
function assigneeSelect(current) {
  const s = el('select', undefined, 'wk-select'); s.id = 'd-assignee';
  s.append(opt('', '未指派', !current));
  let found = false;
  for (const a of data.assignees) {
    const v = a.kind + '|' + a.id;
    const sel = !!current && current.kind === a.kind && current.id === a.id;
    if (sel) found = true;
    s.append(opt(v, String(a.name), sel));
  }
  if (current && !found) s.append(opt(current.kind + '|' + current.id, current.name + '（' + (KIND[current.kind] || current.kind) + '）', true));
  return s;
}
function readAssignee(select) {
  if (!select.value) return null;
  const [kind, ...rest] = select.value.split('|');
  const id = rest.join('|');
  const hit = data.assignees.find(a => a.kind === kind && a.id === id) || (data.items.find(i => i.id === selectedId)?.assignee);
  return { kind, id, name: hit?.name || id };
}
function section(title, ...children) {
  const s = el('section', undefined, 'wk-section');
  const h = el('h3', undefined, 'wk-section-title');
  if (Array.isArray(title)) h.append(...title); else h.textContent = title;
  s.append(h, ...children);
  return s;
}

function renderItemDrawer(box) {
  const item = creating ? null : data.items.find(i => i.id === selectedId);
  if (!creating && !item) {
    box.append(emptyState('work', '常驻详情与编辑区', '左侧选中任意工作项可在此查看与修改详情，或直接新建第一条工作项。', button('新建工作项', { cls: 'wk-btn primary', ic: 'add', onClick: () => startCreate('todo') })));
    return;
  }

  const markDirty = () => { draftDirty = true; const d = $('d-dirty'); if (d) d.textContent = '未保存'; };
  const titleNodes = [];
  if (creating) titleNodes.push(icon('add'), el('h2', '新建工作项'));
  else {
    const chip = el('span', undefined, 'wk-status-chip s-' + item.status);
    chip.append(icon(STATUS_ICON[item.status], 'sm'), el('span', statusName(item.status)));
    titleNodes.push(el('span', '#' + item.number, 'wk-num'), chip);
  }
  const headActions = [];
  if (creating) {
    headActions.push(button('取消', { cls: 'wk-btn sm ghost', onClick: leaveSpecialMode }));
  } else {
    headActions.push(iconButton('trash', '删除工作项', async e => {
      const r = await act('deleteItem', { id: item.id }, e.currentTarget, null);
      if (r) { selectedId = null; draftDirty = false; delete $('detail').dataset.mobileOpen; notice('已删除'); render(true); }
    }, 'wk-icon-btn danger'));
  }
  box.append(paneHead(titleNodes, headActions));

  const body = el('div', undefined, 'wk-pane-body'); body.id = 'd-body';
  const title = el('input', undefined, 'wk-title-input');
  title.id = 'd-title'; title.maxLength = 300; title.value = item?.title || ''; title.placeholder = '输入简明的工作项标题…'; title.setAttribute('aria-label', '标题');

  const props = el('div', undefined, 'wk-props');
  const status = el('select', undefined, 'wk-select'); status.id = 'd-status';
  for (const s of data.statuses) if (!creating || CREATE_STATUSES.includes(s.id)) status.append(opt(s.id, s.name, (item?.status || createStatus) === s.id));
  const blocked = el('input', undefined, 'wk-input'); blocked.id = 'd-blocked'; blocked.placeholder = '选择「受阻」时必填原因'; blocked.value = item?.blockedReason || '';
  const priority = el('select', undefined, 'wk-select'); priority.id = 'd-priority';
  for (const p of data.priorities) priority.append(opt(p, PRIORITY[p], (item?.priority || 'none') === p));
  const assignee = assigneeSelect(item?.assignee);
  const project = el('select', undefined, 'wk-select'); project.id = 'd-project';
  project.append(opt('', '无项目', !(item?.projectId || (creating && projectFilter && projectFilter !== '__none'))), ...data.projects.map(p => opt(p.id, p.name, item ? p.id === item.projectId : p.id === projectFilter)));

  prop(props, '状态', status);
  const blockedRow = prop(props, '受阻原因', blocked);
  prop(props, '优先级', priority);
  prop(props, '负责人', assignee);
  prop(props, '归属项目', project);
  const syncBlocked = () => { for (const n of blockedRow) n.classList.toggle('wk-hidden', status.value !== 'blocked'); };
  syncBlocked();
  status.addEventListener('change', syncBlocked);

  const desc = el('textarea', undefined, 'wk-textarea');
  desc.id = 'd-desc'; desc.value = item?.description || ''; desc.placeholder = '记录目标、上下文与验收标准…'; desc.rows = 5;
  for (const c of [title, desc, project, status, priority, assignee, blocked]) { c.addEventListener('input', markDirty); c.addEventListener('change', markDirty); }
  body.append(title, props, field('描述与验收标准', desc));

  if (!creating) {
    if (item.delivery) {
      const d = el('div', undefined, 'wk-delivery');
      const who = el('div', undefined, 'wk-row wk-xs');
      who.append(icon('git-pull-request', 'sm'), el('strong', item.delivery.by), el('span', '交付于', 'wk-muted'), timeEl(item.delivery.at, 'wk-muted'));
      d.append(who);
      if (item.delivery.summary) d.append(el('div', item.delivery.summary, 'wk-delivery-text'));
      if (item.delivery.diffStat) d.append(diffStatEl(item.delivery.diffStat));
      body.append(section([icon('git-pull-request', 'sm'), el('span', '交付摘要')], d));
    }
    const facts = el('dl', undefined, 'wk-facts');
    const fact = (k, v) => { const dd = el('dd'); if (v instanceof Node) dd.append(v); else dd.textContent = v; facts.append(el('dt', k), dd); };
    const created = el('span');
    created.append(timeEl(item.createdAt, ''), document.createTextNode(item.createdBy?.name ? ' · ' + item.createdBy.name : ''));
    fact('创建时间', created);
    fact('最近更新', timeEl(item.updatedAt, ''));
    if (item.taskId) fact('关联任务卡', el('code', item.taskId));
    if (item.folder) fact('工作目录', el('span', item.folder, 'wk-mono'));
    if (item.git?.baseline) {
      const g = el('div');
      g.append(el('code', item.git.baseline.slice(0, 12)));
      if (item.git.diffStat && !item.delivery?.diffStat) g.append(diffStatEl(item.git.diffStat));
      fact('Git 基线', g);
    }
    fact('修订版本', 'rev ' + item.revision);
    const det = el('details', undefined, 'wk-collapse');
    const sum = el('summary', undefined, 'wk-section-title');
    sum.append(icon('chevron-right', 'sm wk-chev'), el('span', '元数据与基线'));
    det.append(sum, facts);
    const detSection = el('section', undefined, 'wk-section');
    detSection.append(det);
    body.append(detSection);

    const list = el('div', undefined, 'wk-comments');
    for (const c of item.comments) {
      const n = el('article', undefined, 'wk-comment' + (c.kind === 'delivery' ? ' delivery' : ''));
      const head = el('div', undefined, 'wk-comment-head');
      head.append(actorIcon({ kind: c.authorKind || 'none' }), el('strong', c.author));
      if (c.kind === 'delivery') head.append(el('span', '交付', 'wk-badge running'));
      head.append(timeEl(c.at, ''));
      n.append(head, el('div', c.body, 'wk-comment-body'));
      list.append(n);
    }
    if (!item.comments.length) list.append(el('div', '暂无评论，代理执行进展与交付说明会自动汇总于此。', 'wk-faint wk-xs'));
    const composer = el('div', undefined, 'wk-composer');
    const comment = el('textarea', undefined, 'wk-textarea');
    comment.placeholder = '输入评论或补充说明（Ctrl+Enter 发表）';
    comment.id = 'd-comment';
    comment.setAttribute('aria-label', '评论');
    const send = button('发表评论', { ic: 'comment' });
    const post = async () => {
      if (!comment.value.trim()) return;
      await act('updateItem', { id: item.id, patch: { expected_revision: item.revision, comment: comment.value } }, send, '已发表');
      comment.value = '';
    };
    send.addEventListener('click', post);
    comment.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void post(); } });
    const row = el('div', undefined, 'wk-row'); row.append(send); composer.append(comment, row);
    body.append(section([icon('comment-discussion', 'sm'), el('span', '评论 · ' + item.comments.length)], list, composer));

    const ul = el('ol', undefined, 'wk-timeline');
    for (const a of item.activity.slice().reverse()) {
      const li = el('li');
      li.append(el('b', a.actor), document.createTextNode(' ' + a.action + (a.detail ? '：' + a.detail : '') + ' · '), timeEl(a.at, ''));
      ul.append(li);
    }
    if (!item.activity.length) ul.append(el('li', '暂无变更记录'));
    body.append(section([icon('history', 'sm'), el('span', '变更记录 · ' + item.activity.length)], ul));
  }
  box.append(body);

  const foot = el('footer', undefined, 'wk-pane-foot');
  const save = button(creating ? '创建' : '保存修改', { cls: 'wk-btn primary', ic: creating ? 'add' : 'check' });
  save.id = 'd-save';
  save.addEventListener('click', async () => {
    const input = { title: title.value, description: desc.value, projectId: project.value || null, status: status.value, priority: priority.value, assignee: readAssignee(assignee), blockedReason: blocked.value };
    if (creating) { const created = await act('createItem', input, save, '已创建'); selectedId = created.id; creating = false; draftDirty = false; render(true); return; }
    const patch = { expected_revision: item.revision };
    if (input.title !== item.title) patch.title = input.title;
    if (input.description !== item.description) patch.description = input.description;
    if ((input.projectId || null) !== (item.projectId || null)) patch.projectId = input.projectId;
    if (input.priority !== item.priority) patch.priority = input.priority;
    if (JSON.stringify(input.assignee) !== JSON.stringify(item.assignee)) patch.assignee = input.assignee;
    if (input.status !== item.status) { patch.status = input.status; if (input.status === 'blocked') patch.blockedReason = input.blockedReason; }
    else if (item.status === 'blocked' && input.blockedReason !== item.blockedReason) patch.blockedReason = input.blockedReason;
    try { await act('updateItem', { id: item.id, patch }, save); draftDirty = false; const d = $('d-dirty'); if (d) d.textContent = ''; }
    catch (e) { if (/revision|已被修改/.test(e.message)) { notice('该工作项已被并发更新，已刷新为最新状态，请重新确认修改。', true); draftDirty = false; } }
  });
  foot.append(save);
  if (creating) foot.append(button('取消', { onClick: leaveSpecialMode }));
  else {
    if (!['done', 'cancelled'].includes(item.status)) {
      const done = button('标记完成', { ic: 'pass', title: '确认验收通过并标记为已完成' });
      done.addEventListener('click', async () => { await act('markDone', { id: item.id, expected_revision: item.revision }, done, '已标记完成'); draftDirty = false; });
      foot.append(done);
    }
    foot.append(button('重置', { cls: 'wk-btn ghost', onClick: () => { draftDirty = false; render(true); notice('已恢复为已保存内容'); } }));
  }
  const dirty = el('span', draftDirty ? '未保存' : '', 'wk-dirty'); dirty.id = 'd-dirty'; foot.append(dirty);
  box.append(foot);
}

function renderProjectsDrawer(box) {
  box.append(paneHead([icon('folder'), el('h2', '项目与关联目录')], [button('返回详情', { cls: 'wk-btn sm ghost', onClick: leaveSpecialMode })]));
  const body = el('div', undefined, 'wk-pane-body');
  const list = el('div', undefined, 'wk-list'); list.id = 'project-list';
  for (const p of data.projects) {
    const b = el('button', undefined, 'wk-list-item'); b.type = 'button';
    if (editingProject === p.id) b.setAttribute('aria-current', 'true');
    const g = el('span', undefined, 'wk-grow');
    g.append(el('span', p.name, 'wk-ellipsis'), el('span', p.folder || '未绑定本地文件夹', 'wk-xs wk-muted wk-ellipsis wk-mono'));
    const count = data.items.filter(i => i.projectId === p.id && !['done', 'cancelled'].includes(i.status)).length;
    b.append(icon('folder'), g, el('span', String(count), 'wk-count'));
    b.title = p.name + (p.folder ? '\n' + p.folder : '') + '\n' + count + ' 项进行中';
    b.addEventListener('click', () => { editingProject = p.id; render(true); $('project-name')?.focus(); });
    list.append(b);
  }
  if (!data.projects.length) list.replaceChildren(emptyState('folder', '暂无项目', '创建项目以按仓库组织工作项并自动记录 Git 基线'));
  const cur = data.projects.find(p => p.id === editingProject);
  const name = el('input', undefined, 'wk-input'); name.id = 'project-name'; name.placeholder = '项目名称'; name.value = cur?.name || '';
  const folder = el('input', undefined, 'wk-input wk-grow wk-mono'); folder.id = 'project-folder'; folder.placeholder = '本地仓库绝对路径（可选）'; folder.value = cur?.folder || '';
  const pick = button('浏览…', { ic: 'folder-opened' }); pick.id = 'pick-project-folder';
  pick.addEventListener('click', async () => { const p = await act('pickFolder', { title: '选择项目文件夹' }, pick, null); if (p) folder.value = p; });
  const folderRow = el('div', undefined, 'wk-row'); folderRow.append(folder, pick);
  const fl = el('div', undefined, 'wk-field'); const fll = el('label', '关联文件夹'); fll.htmlFor = 'project-folder';
  fl.append(fll, folderRow, el('div', '开工时自动记录 Git HEAD 基线，交付待验收时附上 git diff --shortstat。', 'wk-field-hint'));
  const actions = el('div', undefined, 'wk-row');
  const saveP = button(cur ? '保存项目' : '创建项目', { cls: 'wk-btn primary', ic: 'check' }); saveP.id = 'save-project';
  saveP.addEventListener('click', async () => { const r = await act('saveProject', { id: editingProject || undefined, name: name.value, folder: folder.value }, saveP); if (r?.id) editingProject = r.id; });
  const clear = button('新建', { ic: 'add' }); clear.id = 'clear-project'; clear.title = '清空表单以创建新项目';
  clear.addEventListener('click', () => { editingProject = null; render(true); $('project-name')?.focus(); });
  const del = button('删除', { cls: 'wk-btn danger', ic: 'trash' }); del.id = 'delete-project'; del.disabled = !editingProject;
  del.addEventListener('click', async () => { if (!editingProject) return; const r = await act('deleteProject', { id: editingProject }, del, null); if (r) { notice('已删除项目'); editingProject = null; } });
  actions.append(saveP, clear, el('span', undefined, 'wk-spacer'), del);
  const form = section(cur ? '编辑 · ' + cur.name : '新建项目', field('项目名称', name), fl, actions);
  const storage = el('code', data.file, 'wk-wrap-any'); storage.id = 'storage-file';
  body.append(
    section([icon('folder', 'sm'), el('span', '项目列表 · ' + data.projects.length)], list),
    form,
    section([icon('server-process', 'sm'), el('span', '存储位置')], storage, el('div', '与规则中心、记忆库共享持久化目录，更新版本不会丢失。', 'wk-field-hint'))
  );
  box.append(body);
}

function renderDrawer(force) {
  const box = $('detail');
  if (draftDirty && !force && drawer === 'item') return;
  const prevScroll = $('d-body')?.scrollTop || box.querySelector('.wk-pane-body')?.scrollTop || 0;
  const keep = {}; for (const id of ['d-comment', 'project-name', 'project-folder']) { const n = $(id); if (n && n.value && !force) keep[id] = n.value; }
  const focusId = document.activeElement?.id;
  box.replaceChildren();
  box.setAttribute('aria-label', drawer === 'projects' ? '项目管理' : creating ? '新建工作项' : '工作项详情');
  if (drawer === 'projects') renderProjectsDrawer(box); else renderItemDrawer(box);
  for (const [id, v] of Object.entries(keep)) { const n = $(id); if (n) n.value = v; }
  const b = box.querySelector('.wk-pane-body'); if (b && !force) b.scrollTop = prevScroll;
  if (focusId && !force) $(focusId)?.focus();
}

function render(force = false) {
  if (!data) return;
  if (projectFilter && projectFilter !== '__none' && !data.projects.some(p => p.id === projectFilter)) projectFilter = '';
  if (editingProject && !data.projects.some(p => p.id === editingProject)) editingProject = null;
  if (drawer !== 'projects' && !creating) {
    if (!selectedId || !data.items.some(i => i.id === selectedId)) {
      selectedId = visibleItems()[0]?.id || data.items[0]?.id || null;
      draftDirty = false;
      force = true;
    }
  }
  renderFilters(); renderBoard(); renderDrawer(force);
  if (revealSelected) { revealSelected = false; $('board').querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}

$('view-mode').addEventListener('click', e => {
  const b = e.target.closest('button[data-view]'); if (!b) return;
  viewMode = b.dataset.view === 'board' ? 'board' : 'list';
  persist(); syncViewButtons(); renderBoard();
});
$('project-filter').addEventListener('change', e => { projectFilter = e.target.value; persist(); render(false); });
$('assignee-filter').addEventListener('change', e => { assigneeFilter = e.target.value; persist(); render(false); });
$('search').addEventListener('input', () => render(false));
$('show-closed').addEventListener('click', () => { showClosed = !showClosed; persist(); render(false); });
$('refresh').addEventListener('click', () => act('refresh', {}, $('refresh'), '已刷新'));
$('new-item').addEventListener('click', () => startCreate('todo'));
$('new-project').addEventListener('click', () => {
  if (drawer === 'projects') { leaveSpecialMode(); return; }
  confirmDiscard();
  drawer = 'projects';
  creating = false;
  $('detail').dataset.mobileOpen = 'true';
  render(true);
  $('project-name')?.focus();
});
document.addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  if (e.key === '/' && !typing) { e.preventDefault(); $('search').focus(); return; }
  if (e.key === 's' && (e.ctrlKey || e.metaKey) && drawer === 'item') { e.preventDefault(); $('d-save')?.click(); return; }
  if (e.key === 'Escape') {
    if (document.activeElement === $('search') && $('search').value) { $('search').value = ''; render(false); return; }
    if ($('detail').dataset.mobileOpen && window.innerWidth <= 780) { delete $('detail').dataset.mobileOpen; return; }
    if (creating || drawer === 'projects') {
      if (draftDirty && Date.now() - escArmed > 2000) { escArmed = Date.now(); notice('有未保存的内容，再按一次 Esc 放弃。'); return; }
      leaveSpecialMode();
    }
  }
});
window.addEventListener('message', event => {
  const m = event.data; if (!m || typeof m !== 'object') return;
  if (m.type === 'state') { data = m.value; render(); }
  else if (m.type === 'error') notice(m.message, true);
  else if (m.type === 'result') {
    const r = pending.get(m.id); if (!r) return; pending.delete(m.id);
    if (m.error) r.reject(Object.assign(new Error(m.error), { code: m.code })); else r.resolve(m.value);
  }
});
vscode.postMessage({ type: 'ready' });
})();
