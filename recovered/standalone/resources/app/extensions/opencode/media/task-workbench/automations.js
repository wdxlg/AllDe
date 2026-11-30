(() => {
'use strict';
const vscode = acquireVsCodeApi(), $ = id => document.getElementById(id), pending = new Map();
let sequence = 0, data = null, editing = null, editorOpen = false, previewTimer = 0, runsFilter = '', runsStatus = '', scheduleKind = 'daily', menu = null, tab = 'list', editorDirty = false, escArmed = 0;
const saved = vscode.getState() || {};
if (['list', 'runs', 'sched'].includes(saved.tab)) tab = saved.tab;

const STATUS = { ok: '成功', failed: '失败', skipped: '跳过', running: '运行中' };
const STATUS_ICON = { ok: 'pass-filled', failed: 'error', skipped: 'circle-slash', running: 'sync' };
const REASON = {
  missed_older: '错过多次，仅补跑最近一次',
  missed: '错过计划时间（按策略跳过）',
  install_moved: '安装目录已移动',
  interrupted: 'OpenCode 中途关闭',
  timeout: '超时',
  turn_budget: '超出轮次上限',
  no_model: '没有可用模型',
  model_unavailable: '指定模型不可用',
  folder_missing: '目标文件夹不存在',
  agent_blocked: '模型报告受阻',
  workflow_failed: '工作流失败',
  error: '错误'
};
const TRIGGER = { scheduled: '定时', scheduled_while_closed: '后台拉起', manual: '手动', manual_tool: 'Bridge 工具' };
const MODE_SHORT = { create_work_item: '建工作项', run_only: '仅运行', run_workflow: '工作流' };
const DAYS = ['日', '一', '二', '三', '四', '五', '六'];

const SVG = {
  work: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M5.2 8.2l2 2 3.8-4"/>',
  automations: '<circle cx="8" cy="8" r="5.5"/><path d="M8 4.8v3.4l2.3 1.4"/>',
  add: '<path d="M8 3.2v9.6M3.2 8h9.6"/>',
  search: '<circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2l3 3"/>',
  refresh: '<path d="M13 8a5 5 0 1 1-1.4-3.5M13 2.8v2.8h-2.8"/>',
  close: '<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/>',
  ellipsis: '<circle cx="3.5" cy="8" r=".9" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r=".9" fill="currentColor" stroke="none"/><circle cx="12.5" cy="8" r=".9" fill="currentColor" stroke="none"/>',
  play: '<path d="M5.2 3.6l7.2 4.4-7.2 4.4z"/>',
  edit: '<path d="M11.3 2.7l2 2-7.6 7.6H3.7v-2zM2.5 13.8h11"/>',
  trash: '<path d="M3.2 4.5h9.6M6 4.5V3h4v1.5M4.6 4.5l.6 8.8h5.6l.6-8.8"/>',
  history: '<path d="M3.2 8a4.8 4.8 0 1 0 1.4-3.4M3.2 2.8v2.6h2.6M8 5.4v2.8l2 1.2"/>',
  folder: '<path d="M2.2 4.2h4l1.4 1.6h6.2v6.6H2.2z"/>',
  'folder-opened': '<path d="M2.2 4.2h3.8l1.3 1.5h6.2v2M2.2 12.5l1.6-4.8h10l-1.6 4.8z"/>',
  check: '<path d="M3.2 8.3l3.1 3.1 6.5-6.6"/>',
  warning: '<path d="M8 2.6l5.8 10.4H2.2zM8 6.6v3M8 11.4h.01"/>',
  error: '<circle cx="8" cy="8" r="5.5"/><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"/>',
  'chevron-right': '<path d="M6 3.8L10.2 8 6 12.2"/>',
  calendar: '<rect x="2.5" y="3.5" width="11" height="10" rx="1.2"/><path d="M5.2 2.2v2.4M10.8 2.2v2.4M2.5 6.6h11"/>',
  'pass-filled': '<circle cx="8" cy="8" r="5.5"/><path d="M5.4 8.1l1.8 1.8 3.5-3.6"/>',
  pass: '<circle cx="8" cy="8" r="5.5"/><path d="M5.4 8.1l1.8 1.8 3.5-3.6"/>',
  'circle-slash': '<circle cx="8" cy="8" r="5.5"/><path d="M4.2 11.8l7.6-7.6"/>',
  sync: '<path d="M12.8 7.5a4.8 4.8 0 0 0-8.4-2.8M3.8 2.8v2.5h2.5M3.2 8.5a4.8 4.8 0 0 0 8.4 2.8M12.2 13.2v-2.5H9.7"/>',
  'debug-stop': '<rect x="4.3" y="4.3" width="7.4" height="7.4" rx=".8"/>',
  checklist: '<path d="M3 4.5l1.4 1.4 2.4-2.4M8.5 4.8h4.5M3 9.8l1.4 1.4 2.4-2.4M8.5 10.1h4.5"/>',
  'link-external': '<path d="M9.2 3h3.8v3.8M13 3L7.5 8.5M6.8 4H3.5v8.5H12V9.2"/>',
  output: '<rect x="2.5" y="3" width="11" height="10" rx="1.2"/><path d="M5 6.2l2 1.8-2 1.8M8.2 10h2.8"/>',
  'settings-gear': '<circle cx="8" cy="8" r="2.1"/><path d="M8 2.3v1.5M8 12.2v1.5M2.3 8h1.5M12.2 8h1.5M4 4l1.1 1.1M10.9 10.9L12 12M12 4l-1.1 1.1M5.1 10.9L4 12"/>',
  robot: '<rect x="3" y="4.8" width="10" height="7.8" rx="1.5"/><path d="M8 2.4v2.4M5.8 8.2h.01M10.2 8.2h.01M6 10.6h4"/>',
  'play-circle': '<circle cx="8" cy="8" r="5.5"/><path d="M6.6 5.6l4 2.4-4 2.4z"/>',
  info: '<circle cx="8" cy="8" r="5.5"/><path d="M8 7.2v3.6M8 5.1h.01"/>',
  loading: '<path d="M8 2.5a5.5 5.5 0 1 1-4.8 2.8"/>',
  'circle-filled': '<circle cx="8" cy="8" r="3"/>',
  clock: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.2l2.2 1.3"/>',
  milestone: '<path d="M3 3.5h8.5l2 2.2-2 2.3H3zM4.5 2.2v11.6"/>',
  'debug-pause': '<path d="M5.8 4v8M10.2 4v8"/>',
  pulse: '<path d="M2 8h2.8l1.6-3.8 3.2 7.6 1.6-3.8H14"/>'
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
function emptyState(ic, title, sub, actionBtn) {
  const e = el('div', undefined, 'wk-empty');
  const box = el('span', undefined, 'wk-empty-ic');
  box.append(icon(ic, 'lg'));
  e.append(box, el('strong', title));
  if (sub) e.append(el('span', sub));
  if (actionBtn) e.append(actionBtn);
  return e;
}

function __ocArenaToast(el,msg,forceErr){if(!el)return;const s=String(msg??"").trim();if(!s){clearTimeout(el.__atT);el.classList.remove("show","is-wrap");el.replaceChildren();el.hidden=true;el.classList.add("hidden");return;}const neg=/(?:无|零|没有|未发现|0\s*个?)\s*(?:错误|异常|失败|告警|警告)|\b(?:no|zero|0|without)\s+(?:errors?|failures?|exceptions?|warnings?)\b/gi;const cl=s.replace(neg," ");let k="info";if(forceErr)k="error";else if(!/成功|失败|已完成|错误|超时|出错|无法|未能|已取消|已停止|已结束|已保存|已复制|已删除|已恢复/.test(cl)&&(/^(?:正在|等待|请稍候|稍候|准备)/.test(s)||/加载中|下载中|处理中|登录中|验证中|同步中|扫描中|测试中|重试中|限流中|请稍候/.test(s)||/(?:\.\.\.|…)$/.test(s)))k="spinner";else if(/失败|错误|无法|不能|异常|出错|超时|被拒|无效|损坏|\b(?:failed|failure|error|exception|invalid|denied|timeout)\b/i.test(cl))k="error";else if(/成功|已完成|完成|已保存|已复制|已更新|已应用|已连接|已创建|已删除|已导出|已导入|已同步|已添加|已移除|已启用|已禁用|已开启|已关闭|已恢复|已发送|已清理|\b(?:saved|copied|completed|succeeded|updated|created|deleted|done)\b/i.test(s))k="success";else if(/注意|警告|限流|受限|跳过|未找到|未配置|缺少|先填|\b(?:warning|warn|skipped|deprecated|missing)\b/i.test(cl))k="warning";const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 16 16");const mk=(t,a)=>{const n=document.createElementNS(ns,t);for(const[x,y]of Object.entries(a))n.setAttribute(x,String(y));svg.appendChild(n);};if(k==="spinner"){svg.classList.add("is-spin");mk("circle",{cx:8,cy:8,r:6.5,fill:"none",stroke:"#40424a","stroke-width":2});mk("circle",{cx:8,cy:8,r:6.5,fill:"none",stroke:"#60aaff","stroke-width":2,"stroke-linecap":"round","stroke-dasharray":"10.2 40.84"});}else{mk("circle",{cx:8,cy:8,r:8,fill:k==="success"?"#54d686":k==="error"?"#ff636e":k==="warning"?"#ffbe3c":"#60aaff"});if(k==="success")mk("path",{d:"M4.5 8.3L7 10.85L11.65 5.45",fill:"none",stroke:"#242529","stroke-width":1.85,"stroke-linecap":"round","stroke-linejoin":"round"});else if(k==="error")mk("path",{d:"M5.35 5.35L10.65 10.65M10.65 5.35L5.35 10.65",fill:"none",stroke:"#242529","stroke-width":1.85,"stroke-linecap":"round"});else if(k==="warning"){mk("path",{d:"M8 4.35L8 8.75",fill:"none",stroke:"#242529","stroke-width":1.9,"stroke-linecap":"round"});mk("circle",{cx:8,cy:11.55,r:1.08,fill:"#242529"});}else{mk("circle",{cx:8,cy:4.65,r:1.08,fill:"#242529"});mk("path",{d:"M8 7.45L8 11.65",fill:"none",stroke:"#242529","stroke-width":1.85,"stroke-linecap":"round"});}}const ic=document.createElement("span");ic.className="oc-at-ic";ic.setAttribute("aria-hidden","true");ic.appendChild(svg);const tx=document.createElement("span");tx.className="oc-at-tx";tx.textContent=s;el.replaceChildren(ic,tx);el.classList.add("oc-at-pill");el.classList.remove("hidden","error","err","tc-out","is-wrap");el.hidden=false;void el.offsetWidth;el.classList.add("show");requestAnimationFrame(()=>{const ov=tx.scrollWidth>tx.clientWidth+1;tx.classList.toggle("is-faded",ov);el.classList.toggle("is-wrap",tx.scrollWidth>Math.min(780,window.innerWidth-76));});const life=k==="error"?6500:k==="warning"?5500:k==="spinner"?8000:3800;const hide=()=>{clearTimeout(el.__atT);el.classList.remove("show");el.__atT=setTimeout(()=>{if(!el.classList.contains("show")){el.replaceChildren();el.hidden=true;el.classList.add("hidden");}},180);};const arm=(ms)=>{clearTimeout(el.__atT);el.__atRem=ms;el.__atAt=Date.now();el.__atT=setTimeout(()=>{if(!el.__atHov)hide();},ms);};if(!el.__atBound){el.__atBound=true;el.addEventListener("mouseenter",()=>{el.__atHov=true;if(el.__atT){el.__atRem=Math.max(1200,(el.__atRem||1200)-(Date.now()-(el.__atAt||Date.now())));clearTimeout(el.__atT);}});el.addEventListener("mouseleave",()=>{el.__atHov=false;if(el.classList.contains("show"))arm(1200);});el.addEventListener("click",hide);}if(!el.__atHov)arm(life);}
function notice(text, error = false) { __ocArenaToast($('feedback'), text, !!error); }
function api(action, input = {}) { return new Promise((resolve, reject) => { const id = 'auto_' + (++sequence); pending.set(id, { resolve, reject }); vscode.postMessage({ type: 'action', id, action, input }); }); }
async function act(action, input, buttonEl, ok = '已保存') {
  if (buttonEl) buttonEl.disabled = true;
  try { const v = await api(action, input); if (ok) notice(ok); return v; }
  catch (e) { notice(e.message, true); throw e; }
  finally { if (buttonEl) buttonEl.disabled = false; }
}

const fmt = iso => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString('zh-CN', { hour12: false }); };
const p2 = n => String(n).padStart(2, '0');
function rel(ms) {
  if (ms === null || ms === undefined || isNaN(ms)) return '';
  const diff = ms - Date.now(), a = Math.abs(diff), min = 60000, hour = 60 * min, day = 24 * hour;
  const v = a < min ? null : a < hour ? Math.round(a / min) + ' 分钟' : a < day ? Math.round(a / hour) + ' 小时' : Math.round(a / day) + ' 天';
  if (!v) return diff >= 0 ? '即将触发' : '刚刚';
  return diff >= 0 ? v + '后' : v + '前';
}
const relIso = iso => iso ? rel(Date.parse(iso)) : '';
function timeEl(iso, cls = '') { const t = el('time', relIso(iso), cls); if (iso) { t.dateTime = iso; t.title = fmt(iso); } return t; }
function duration(a, b) { const s = Math.round((Date.parse(b) - Date.parse(a)) / 1000); if (!(s >= 0)) return ''; return s < 60 ? s + 's' : s < 3600 ? Math.round(s / 60) + 'm' : (s / 3600).toFixed(1) + 'h'; }
function badge(status) {
  const b = el('span', undefined, 'wk-badge ' + status);
  b.append(icon(STATUS_ICON[status] || 'circle-filled', status === 'running' ? 'spin' : ''), el('span', STATUS[status] || status));
  return b;
}
function compactFolder(fp) {
  const s = String(fp || '').trim();
  if (!s) return '未指定目录';
  const parts = s.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts.length > 2 ? parts.slice(-2).join('/') : s;
}
function parseShanghai(text) {
  const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/.exec(text || '');
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  return { ms: Date.UTC(y, mo - 1, d, h - 8, mi), weekday: new Date(Date.UTC(y, mo - 1, d)).getUTCDay(), label: mo + '月' + d + '日', time: p2(h) + ':' + p2(mi) };
}
function persist() { vscode.setState({ tab }); }

function setTab(next, focus = false) {
  tab = next; persist(); closeMenu();
  for (const [t, panel] of [['list', 'panel-list'], ['runs', 'panel-runs'], ['sched', 'panel-sched']]) {
    const b = $('tab-' + t), on = t === tab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
    $(panel).hidden = !on;
    if (on && focus) b.focus();
  }
  $('search-wrap')?.classList.toggle('wk-hidden', tab !== 'list');
}
for (const t of ['list', 'runs', 'sched']) $('tab-' + t).addEventListener('click', () => setTab(t));
$('tab-list').parentElement.addEventListener('keydown', e => {
  const order = ['list', 'runs', 'sched'], i = order.indexOf(tab);
  if (e.key === 'ArrowRight') { e.preventDefault(); setTab(order[(i + 1) % 3], true); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); setTab(order[(i + 2) % 3], true); }
});

/* CSP 安全下拉菜单：挂载在相对定位的 .ap-actions 容器内，零内联样式 */
function closeMenu(focusBack = false) {
  if (!menu) return;
  const { node, anchor, wrap } = menu;
  menu = null;
  node.remove();
  wrap?.classList.remove('has-menu');
  anchor.setAttribute('aria-expanded', 'false');
  if (focusBack) anchor.focus();
}
function openMenu(anchor, items) {
  if (menu && menu.anchor === anchor) { closeMenu(); return; }
  closeMenu();
  const wrap = anchor.parentElement;
  const node = el('div', undefined, 'wk-menu');
  node.setAttribute('role', 'menu');
  for (const it of items) {
    if (it === '-') { node.append(el('hr')); continue; }
    const b = button(it.label, { cls: it.danger ? 'danger' : '', ic: it.icon });
    b.setAttribute('role', 'menuitem');
    b.disabled = !!it.disabled;
    b.tabIndex = -1;
    b.addEventListener('click', e => { e.stopPropagation(); closeMenu(); it.run(anchor); });
    node.append(b);
  }
  const r = anchor.getBoundingClientRect();
  if (r.bottom + 180 > window.innerHeight && r.top > 180) node.classList.add('is-up');
  wrap.classList.add('has-menu');
  wrap.append(node);
  anchor.setAttribute('aria-expanded', 'true');
  menu = { node, anchor, wrap };
  const buttons = () => [...node.querySelectorAll('button:not(:disabled)')];
  buttons()[0]?.focus();
  node.addEventListener('keydown', e => {
    const list = buttons(), i = list.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); list[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); list[list.length - 1]?.focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
  });
}
document.addEventListener('mousedown', e => { if (menu && !menu.node.contains(e.target) && !menu.anchor.contains(e.target)) closeMenu(); });
window.addEventListener('blur', () => closeMenu());
window.addEventListener('resize', () => closeMenu());

function showHistory(id) { runsFilter = id; setTab('runs'); renderRuns(); }
function removeAutomation(a, anchor) { act('remove', { id: a.id }, anchor, null).then(r => { if (r) { notice('已删除'); if (editing === a.id) closeEditor(true); } }); }
function runNow(a, b) { act('runNow', { id: a.id }, b, '已排队立即运行；进展见「运行记录」。'); }

function renderStrip() {
  const strip = $('ap-strip'), foot = $('ap-foot');
  if (!strip || !foot) return;
  if (!data?.automations?.length) {
    strip.classList.add('wk-hidden');
    foot.classList.add('wk-hidden');
    return;
  }
  strip.classList.remove('wk-hidden');
  foot.classList.remove('wk-hidden');
  strip.replaceChildren();
  const enabled = data.automations.filter(a => a.enabled);
  const s1 = el('span', undefined, 'ap-strip-item');
  s1.append(icon('automations', 'sm'), el('span', '启用 '), el('strong', enabled.length + ' / ' + data.automations.length));
  strip.append(s1);

  const upcoming = enabled.map(a => a.next ? Date.parse(a.next) : Infinity).filter(Number.isFinite).sort((a, b) => a - b)[0];
  if (upcoming !== undefined) {
    strip.append(el('span', '·', 'ap-strip-sep'));
    const s2 = el('span', undefined, 'ap-strip-item');
    s2.append(icon('clock', 'sm'), el('span', '最近触发 '), el('strong', upcoming <= Date.now() ? '即将执行' : rel(upcoming)));
    strip.append(s2);
  }
  if (data.scheduler) {
    strip.append(el('span', '·', 'ap-strip-sep'));
    const s3 = el('span', undefined, 'ap-strip-item');
    s3.append(icon('pulse', 'sm'), el('span', data.scheduler.holder ? '当前窗口托管调度' : data.scheduler.lock ? '其他窗口托管调度' : '按需计划任务托管'));
    strip.append(s3);
  }
}

function renderList() {
  const box = $('list'); box.replaceChildren();
  const q = $('search').value.trim().toLowerCase();
  const list = data.automations.filter(a => !q || (a.name + '\n' + a.prompt + '\n' + a.folder).toLowerCase().includes(q));
  const enabled = data.automations.filter(a => a.enabled).length;
  $('summary').textContent = data.automations.length ? enabled + ' 启用' : '';
  $('count-list').textContent = String(data.automations.length);
  renderStrip();

  if (!data.automations.length) {
    box.append(emptyState('automations', '暂无自动化计划', '设置定时触发的提示词或工作流，例如每日 09:00 自动汇总提交记录与待办进展。', button('新建自动化', { cls: 'wk-btn primary', ic: 'add', onClick: () => openEditor(null) })));
    return;
  }
  if (!list.length) {
    box.append(emptyState('search', '无匹配的自动化', '未找到包含「' + q + '」的名称、提示词或目录'));
    return;
  }

  const table = el('div', undefined, 'ap-table');
  table.setAttribute('role', 'table');
  table.setAttribute('aria-label', '自动化列表');
  const head = el('div', undefined, 'ap-row ap-head');
  head.setAttribute('role', 'row');
  for (const h of ['状态', '名称与目标目录', '触发规则', '下次执行', '最近结果', '']) {
    const c = el('span', h);
    c.setAttribute('role', 'columnheader');
    head.append(c);
  }
  table.append(head);

  for (const a of list) {
    const row = el('div', undefined, 'ap-row' + (a.enabled ? '' : ' is-disabled') + (editorOpen && editing === a.id ? ' is-selected' : ''));
    row.setAttribute('role', 'row');
    row.dataset.id = a.id;

    const toggle = el('button', undefined, 'wk-switch');
    toggle.type = 'button';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-checked', String(a.enabled));
    toggle.setAttribute('aria-label', '启用「' + a.name + '」');
    toggle.title = a.enabled ? '已启用，点击停用' : '已停用，点击启用';
    toggle.addEventListener('click', e => { e.stopPropagation(); void act('toggle', { id: a.id, enabled: !a.enabled }, toggle, a.enabled ? '已停用' : '已启用'); });

    const name = el('div', undefined, 'ap-name');
    name.setAttribute('role', 'cell');
    const strong = el('strong');
    strong.append(el('span', a.name));
    strong.title = a.name;
    name.append(strong);

    const meta = el('div', undefined, 'ap-name-meta');
    const mode = el('span', undefined, 'wk-chip');
    mode.append(icon(a.mode === 'run_only' ? 'play' : a.mode === 'run_workflow' ? 'milestone' : 'checklist'), el('span', MODE_SHORT[a.mode] || data.modes[a.mode] || a.mode));
    mode.title = data.modes[a.mode] || a.mode;
    const folder = el('span', compactFolder(a.folder), 'wk-ellipsis wk-mono');
    folder.title = a.folder || '';
    meta.append(mode, el('span', '·', 'wk-faint'), folder);
    name.append(meta);

    if (a.state?.pausedReason && !a.enabled) {
      const pr = el('div', undefined, 'ap-paused');
      pr.append(icon('warning', 'sm'), el('span', a.state.pausedReason));
      name.append(pr);
    }
    name.addEventListener('click', () => openEditor(a));

    const sched = el('div', undefined, 'ap-sched');
    sched.setAttribute('role', 'cell');
    const st = el('span');
    st.append(icon('calendar'), el('span', a.scheduleText));
    sched.append(st);
    if (a.endAt) sched.append(el('span', '截止 ' + fmt(a.endAt), 'wk-xs wk-muted wk-tabular'));

    const next = el('div', undefined, 'ap-next');
    next.setAttribute('role', 'cell');
    if (!a.enabled) next.append(el('span', '已停用', 'wk-muted wk-xs'));
    else if (!a.next) next.append(el('span', '已过截止期', 'wk-muted wk-xs'));
    else {
      const due = Date.parse(a.next) <= Date.now(), n1 = el('span');
      n1.append(icon('clock'), el('span', due ? '等待调度' : rel(Date.parse(a.next)), 'wk-tabular'));
      next.append(n1, el('span', a.nextText || fmt(a.next), 'wk-xs wk-muted wk-tabular'));
    }

    const last = el('div', undefined, 'ap-last');
    last.setAttribute('role', 'cell');
    if (a.running) last.append(badge('running'));
    else if (a.lastRun) {
      const b = badge(a.lastRun.status);
      if (a.lastRun.reason) b.title = REASON[a.lastRun.reason] || a.lastRun.reason;
      last.append(b, timeEl(a.lastRun.endedAt || a.lastRun.startedAt || a.lastRun.plannedAt, 'wk-xs wk-muted wk-tabular'));
    } else last.append(el('span', '尚未执行', 'wk-xs wk-faint'));

    const ops = el('div', undefined, 'ap-actions');
    ops.setAttribute('role', 'cell');
    const run = button('', { cls: 'wk-icon-btn' + (a.running ? ' is-running' : ''), ic: a.running ? 'loading' : 'play', title: a.running ? '运行中…' : '立即运行' });
    if (a.running) run.firstChild.classList.add('spin');
    run.disabled = a.running;
    run.addEventListener('click', e => { e.stopPropagation(); runNow(a, run); });

    const ed = button('', { cls: 'wk-icon-btn', ic: 'edit', title: '编辑配置' });
    ed.addEventListener('click', e => { e.stopPropagation(); openEditor(a); });

    const more = button('', { cls: 'wk-icon-btn', ic: 'ellipsis', title: '更多操作' });
    more.setAttribute('aria-haspopup', 'menu');
    more.setAttribute('aria-expanded', 'false');
    more.addEventListener('click', e => {
      e.stopPropagation();
      openMenu(more, [
        { label: '编辑配置', icon: 'edit', run: () => openEditor(a) },
        { label: '立即运行', icon: 'play', disabled: a.running, run: () => runNow(a, run) },
        { label: '查看运行记录', icon: 'history', run: () => showHistory(a.id) },
        { label: a.enabled ? '停用计划' : '启用计划', icon: a.enabled ? 'debug-pause' : 'play-circle', run: () => act('toggle', { id: a.id, enabled: !a.enabled }, null, a.enabled ? '已停用' : '已启用') },
        '-',
        { label: '删除自动化', icon: 'trash', danger: true, run: anchor => removeAutomation(a, anchor) }
      ]);
    });
    ops.append(run, ed, more);
    row.append(toggle, name, sched, next, last, ops);
    table.append(row);
  }
  box.append(table);
}

function renderRuns() {
  const sel = $('runs-filter'), cur = runsFilter;
  if (cur && !data.automations.some(a => a.id === cur) && !data.runs.some(r => r.automationId === cur)) runsFilter = '';
  sel.replaceChildren(opt('', '全部自动化', !runsFilter), ...data.automations.map(a => opt(a.id, a.name, a.id === runsFilter)));
  $('runs-status').value = runsStatus;
  const running = data.runs.filter(r => r.status === 'running').length;
  $('count-running').textContent = String(running);
  $('count-running').classList.toggle('wk-hidden', !running);
  $('count-running').title = running + ' 个正在运行';

  const runs = data.runs.filter(r => (!runsFilter || r.automationId === runsFilter) && (!runsStatus || r.status === runsStatus)).slice(0, 100);
  $('runs-count').textContent = runs.length ? runs.length + ' 条记录' : '';
  const box = $('runs'); box.replaceChildren();
  if (!runs.length) {
    box.append(emptyState('history', data.runs.length ? '无匹配的运行记录' : '暂无运行记录', data.runs.length ? '切换上方筛选条件查看其他自动化历史' : '定时触发或手动执行后在此展示完整日志'));
    return;
  }

  const table = el('div', undefined, 'ap-table');
  table.setAttribute('role', 'table');
  table.setAttribute('aria-label', '运行记录');
  const head = el('div', undefined, 'ap-run ap-head');
  head.setAttribute('role', 'row');
  for (const h of ['状态', '自动化与触发时刻', '执行摘要', '关联项', '']) {
    const c = el('span', h);
    c.setAttribute('role', 'columnheader');
    head.append(c);
  }
  table.append(head);

  const nameOf = id => data.automations.find(a => a.id === id)?.name || id;
  for (const r of runs) {
    const row = el('div', undefined, 'ap-run');
    row.setAttribute('role', 'row');
    const st = el('div'); st.setAttribute('role', 'cell'); st.append(badge(r.status));
    const who = el('div'); who.setAttribute('role', 'cell');
    who.append(el('strong', nameOf(r.automationId), 'wk-ellipsis'));
    const when = el('span', undefined, 'wk-xs wk-muted wk-tabular');
    when.append(document.createTextNode((TRIGGER[r.trigger] || r.trigger || '') + ' · '), timeEl(r.plannedAt));
    const dur = r.startedAt && r.endedAt ? duration(r.startedAt, r.endedAt) : '';
    if (dur) when.append(document.createTextNode(' · ' + dur));
    who.append(when);

    const why = el('div', undefined, 'ap-col-detail');
    why.setAttribute('role', 'cell');
    if (r.reason) why.append(el('span', REASON[r.reason] || r.reason, 'ap-why' + (r.status === 'failed' ? ' err' : '')));
    if (r.detail) why.append(el('span', r.detail, 'ap-text wk-muted'));
    if (r.summary) why.append(el('span', r.summary, 'ap-text'));
    if (!r.reason && !r.detail && !r.summary) why.append(el('span', r.status === 'running' ? '正在执行…' : '—', 'wk-faint wk-xs'));

    const wi = el('div', undefined, 'ap-col-wi');
    wi.setAttribute('role', 'cell');
    wi.append(r.workItemNumber ? el('span', '#' + r.workItemNumber, 'wk-num') : el('span', '—', 'wk-faint wk-xs'));

    const ops = el('div', undefined, 'ap-ops ap-col-ops');
    ops.setAttribute('role', 'cell');
    if (r.status === 'running') ops.append(button('停止', { cls: 'wk-btn sm danger', ic: 'debug-stop', onClick: e => act('cancelRun', { runId: r.id }, e.currentTarget, '已发送停止请求') }));
    else if (r.status !== 'skipped') ops.append(button('过程', { cls: 'wk-btn sm ghost', ic: 'output', title: '查看运行交互过程记录', onClick: e => showTranscript(r, e.currentTarget) }));

    row.append(st, who, why, wi, ops);
    table.append(row);
  }
  box.append(table);
}

async function showTranscript(r, anchor) {
  const v = await act('transcript', { runId: r.id }, anchor, null);
  closeEditor(true);
  const box = $('transcript'); box.replaceChildren();
  const name = data.automations.find(a => a.id === r.automationId)?.name || r.automationId;
  $('transcript-title').textContent = '运行过程 · ' + name;
  const meta = el('dl', undefined, 'wk-facts');
  const fact = (k, val) => { const dd = el('dd'); if (val instanceof Node) dd.append(val); else dd.textContent = val; meta.append(el('dt', k), dd); };
  fact('状态', badge(r.status));
  fact('计划时间', fmt(r.plannedAt));
  if (r.startedAt) fact('开始时间', fmt(r.startedAt));
  if (r.endedAt) fact('结束时间', fmt(r.endedAt));
  fact('执行模型', v?.model || '—');
  box.append(meta);
  if (!v) box.append(emptyState('output', '无过程记录', '该次运行未产生可回放的模型或工具日志'));
  else for (const e of v.entries) {
    const n = el('div', undefined, 'ap-entry' + (e.isError ? ' err' : '')), h = el('div', undefined, 'ap-entry-head');
    if (e.role === 'tool') {
      h.append(icon('settings-gear', 'sm'), el('strong', e.tool + (e.isError ? ' · 失败' : '')), el('span', fmt(e.at)));
      n.append(h, el('div', '输入参数', 'wk-xs wk-muted'), el('pre', e.input), el('div', '返回结果', 'wk-xs wk-muted wk-mt2'), el('pre', e.result));
    } else {
      h.append(icon(e.role === 'assistant' ? 'robot' : 'info', 'sm'), el('strong', e.role === 'assistant' ? '模型输出' : '系统事件'), el('span', fmt(e.at)));
      n.append(h, el('pre', e.text));
    }
    box.append(n);
  }
  $('transcript-drawer').hidden = false;
  $('transcript-close').focus();
}
function closeTranscript() { $('transcript-drawer').hidden = true; }

function renderScheduler() {
  const s = data.scheduler, box = $('sched'); box.replaceChildren();
  const line = (ic, k, v, cls) => {
    const dt = el('dt'); dt.append(icon(ic, 'sm'), el('span', k));
    const dd = el('dd', undefined, cls);
    if (v instanceof Node) dd.append(v); else dd.textContent = v;
    box.append(dt, dd);
  };
  if (data.platform !== 'win32') line('info', '运行平台', '非 Windows 环境：仅在应用打开期间由内置调度器执行。');
  const holder = el('span');
  const b = badge(s.holder ? 'ok' : s.lock ? 'skipped' : 'failed');
  b.lastChild.textContent = s.holder ? '当前窗口持有调度锁' : s.lock ? '其他窗口负责调度' : '未持有调度锁';
  holder.append(b);
  if (!s.holder && s.lock) holder.append(el('span', '  PID ' + s.lock.pid + ' · 心跳 ' + fmt(s.lock.heartbeatAt), 'wk-muted wk-xs wk-tabular'));
  line('pulse', '应用内调度', holder);
  line('calendar', 'Windows 计划任务', s.registered ? s.registered.taskName + ' · 下次触发 ' + fmt(s.registered.at) : '未登记（当前无启用项）');
  if (s.lastEnsureError) line('error', '最近登记异常', s.lastEnsureError, 'ap-why err');
  line('link-external', '应用可执行指针', s.pointer ? s.pointer.exe + '（' + fmt(s.pointer.updatedAt) + '）' : '未写入', 'wk-mono');
  line('folder', '独立启动器目录', s.launcherDir, 'wk-mono');
  line('folder', '持久化数据目录', s.dataDir, 'wk-mono');
}

function scheduleFromForm() {
  const kind = scheduleKind, tz = $('s-tz').value.trim() || data.timezone;
  if (kind === 'interval') return { kind: 'interval', everyMinutes: Number($('s-interval').value), timezone: tz };
  if (kind === 'cron') return { kind: 'cron', cron: $('s-cron').value.trim(), timezone: tz };
  const [h, m] = ($('s-time').value || '09:00').split(':').map(Number);
  if (kind === 'weekly') {
    const days = [...document.querySelectorAll('#s-days-wrap button[aria-pressed="true"]')].map(i => i.dataset.day);
    return { kind: 'cron', cron: m + ' ' + h + ' * * ' + (days.length ? days.join(',') : '1'), timezone: tz };
  }
  return { kind: 'cron', cron: m + ' ' + h + ' * * *', timezone: tz };
}
function setKind(k) {
  scheduleKind = k;
  for (const b of $('s-kind').querySelectorAll('button')) {
    const on = b.dataset.kind === k;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  $('s-time-wrap').classList.toggle('wk-hidden', !['daily', 'weekly'].includes(k));
  $('s-days-wrap').classList.toggle('wk-hidden', k !== 'weekly');
  $('s-interval-wrap').classList.toggle('wk-hidden', k !== 'interval');
  $('s-cron-wrap').classList.toggle('wk-hidden', k !== 'cron');
  schedulePreview();
}
function renderPreview(v) {
  const box = $('s-preview'); box.replaceChildren(); box.classList.toggle('err', !!v.error);
  const head = el('div', undefined, 'ap-preview-head');
  if (v.error) { head.append(icon('error'), el('span', '计划无效：' + v.error)); box.append(head); return; }
  head.append(icon('calendar'), el('span', v.text), el('span', '· 未来 5 次触发', 'wk-muted wk-xs'));
  box.append(head);
  if (!v.times.length) { box.append(el('div', '无后续触发时间（可能已超过截止时间）。', 'wk-muted wk-xs')); return; }
  const ol = el('ol');
  v.times.forEach((t, i) => {
    const p = parseShanghai(t), li = el('li');
    li.append(el('span', String(i + 1), 'n'), el('span', p ? p.label + ' 周' + DAYS[p.weekday] + ' ' + p.time : t), el('span', p ? rel(p.ms) : '', 'rel'));
    ol.append(li);
  });
  box.append(ol);
}
function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(async () => {
    try {
      const v = await api('preview', { schedule: scheduleFromForm(), endAt: $('f-end').value ? new Date($('f-end').value).toISOString() : null });
      renderPreview(v);
    } catch (e) { renderPreview({ error: e.message }); }
  }, 200);
}
function loadSchedule(s) {
  const m = /^(\d+) (\d+) \* \* (\*|[0-7](?:,[0-7])*)$/.exec(s?.kind === 'cron' ? s.cron : '');
  $('s-tz').value = s?.timezone || data.timezone;
  for (const b of document.querySelectorAll('#s-days-wrap button')) b.setAttribute('aria-pressed', 'false');
  $('s-cron').value = ''; $('s-interval').value = 60;
  let kind = 'daily';
  if (!s) { $('s-time').value = '09:00'; }
  else if (s.kind === 'interval') { kind = 'interval'; $('s-interval').value = s.everyMinutes; }
  else if (m) {
    $('s-time').value = m[2].padStart(2, '0') + ':' + m[1].padStart(2, '0');
    if (m[3] !== '*') {
      kind = 'weekly';
      for (const d of m[3].split(',')) document.querySelector('#s-days-wrap button[data-day="' + (Number(d) % 7) + '"]')?.setAttribute('aria-pressed', 'true');
    }
  } else { kind = 'cron'; $('s-cron').value = s.cron; }
  setKind(kind);
}
function toLocalInput(iso) { if (!iso) return ''; const d = new Date(iso); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
function workflowInputHint() {
  const w = (data?.workflows || []).find(x => x.id === $('f-workflow').value);
  const list = w?.inputs || [];
  if (!w) return '先选择工作流；需要传入参数时按「名称=值」每行一项填写。';
  if (!list.length) return '该工作流无输入参数，可留空。';
  return list.map(i => i.name + '=' + (i.default || '') + (i.required ? '    ← 必填' : '') + (i.label && i.label !== i.name ? '（' + i.label + '）' : '')).join('\n');
}
let fieldMode = null, promptText = '', inputsText = '';
function inputsToText(a) {
  const v = a?.workflowInputs;
  if (v && typeof v === 'object') return Object.entries(v).map(([k, x]) => k + '=' + x).join('\n');
  return a?.mode === 'run_workflow' && (v === undefined || v === null) ? (a?.prompt || '') : '';
}
function stashField() { if (fieldMode === 'run_workflow') inputsText = $('f-prompt').value; else if (fieldMode) promptText = $('f-prompt').value; }
function syncMode() {
  const mode = $('f-mode').value; stashField();
  if (fieldMode !== mode) { $('f-prompt').value = mode === 'run_workflow' ? inputsText : promptText; fieldMode = mode; }
  $('f-project-wrap').classList.toggle('wk-hidden', mode !== 'create_work_item');
  $('f-workflow-wrap').classList.toggle('wk-hidden', mode !== 'run_workflow');
  const ta = $('f-prompt'), field = ta.closest('.wk-field'); field.classList.remove('wk-hidden');
  const lab = field.querySelector('label');
  if (lab) { if (lab.dataset.orig === undefined) lab.dataset.orig = lab.textContent; lab.textContent = mode === 'run_workflow' ? '工作流输入参数（每行「名称=值」）' : lab.dataset.orig; }
  if (ta.dataset.orig === undefined) ta.dataset.orig = ta.placeholder || '';
  ta.placeholder = mode === 'run_workflow' ? workflowInputHint() : ta.dataset.orig;
}
function setEnabled(on) { $('f-enabled').setAttribute('aria-checked', String(on)); }
function openEditor(a) {
  closeMenu(); closeTranscript();
  editing = a ? a.id : null; editorOpen = true; editorDirty = false;
  $('editor').hidden = false;
  $('editor-title').textContent = a ? '编辑 · ' + a.name : '新建自动化';
  $('editor-hint').textContent = a ? 'rev ' + (a.revision ?? '') : '';
  $('f-name').value = a?.name || '';
  fieldMode = null;
  inputsText = inputsToText(a);
  promptText = a?.mode === 'run_workflow' && (a?.workflowInputs === undefined || a?.workflowInputs === null) ? '' : (a?.prompt || '');
  $('f-prompt').value = '';
  $('f-folder').value = a?.folder || '';
  $('f-mode').replaceChildren(...Object.entries(data.modes).map(([k, v]) => opt(k, v, (a?.mode || 'create_work_item') === k)));
  $('f-policy').replaceChildren(...Object.entries(data.policies).map(([k, v]) => opt(k, v, (a?.missedPolicy || 'run_latest') === k)));
  $('f-project').replaceChildren(opt('', '「自动化」默认项目（自动创建）', !a?.projectId), ...data.projects.map(p => opt(p.id, p.name, p.id === a?.projectId)));
  const flowList = data.workflows || [];
  $('f-workflow').replaceChildren(opt('', flowList.length ? '选择工作流…' : '暂无工作流', !a?.workflowId), ...flowList.map(w => opt(w.id, w.name, w.id === a?.workflowId)));
  if (a?.workflowId && !flowList.some(w => w.id === a.workflowId)) $('f-workflow').append(opt(a.workflowId, '（工作流已删除）', true));
  const models = data.models || [];
  $('f-model').replaceChildren(opt('', models.length ? '默认（' + models[0].name + '）' : '默认（无可用模型）', !a?.model), ...models.map(m => opt(m.vendor + '|' + m.id, m.name + '（' + m.vendor + '/' + m.id + '）', a?.model?.id === m.id && a?.model?.vendor === m.vendor)));
  if (a?.model && !models.some(m => m.id === a.model.id)) $('f-model').append(opt(a.model.vendor + '|' + a.model.id, (a.model.name || a.model.id) + '（不可用）', true));
  $('f-end').value = toLocalInput(a?.endAt);
  $('f-timeout').value = a?.timeoutMinutes || 20;
  setEnabled(a ? a.enabled : true);
  loadSchedule(a?.schedule);
  syncMode();
  $('editor-body').scrollTop = 0;
  renderList();
  $('f-name').focus();
}
function closeEditor(silent = false) {
  if (!editorOpen) return;
  if (editorDirty && !silent) notice('已放弃未保存的修改。');
  editing = null; editorOpen = false; editorDirty = false; $('editor').hidden = true; renderList();
}
function render() {
  if (!data) return;
  renderList(); renderRuns(); renderScheduler();
  if (editorOpen && editing && !data.automations.some(a => a.id === editing)) closeEditor(true);
}

const days = $('s-days-wrap');
for (const d of [1, 2, 3, 4, 5, 6, 0]) {
  const b = el('button', DAYS[d]); b.type = 'button'; b.dataset.day = String(d); b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', '周' + DAYS[d]);
  b.addEventListener('click', () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); editorDirty = true; schedulePreview(); });
  days.append(b);
}
for (const b of $('s-kind').querySelectorAll('button')) b.addEventListener('click', () => { editorDirty = true; setKind(b.dataset.kind); });
$('s-kind').addEventListener('keydown', e => {
  const order = ['daily', 'weekly', 'interval', 'cron'], i = order.indexOf(scheduleKind);
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); setKind(order[(i + 1) % 4]); $('s-kind').querySelector('[aria-checked="true"]').focus(); editorDirty = true; }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); setKind(order[(i + 3) % 4]); $('s-kind').querySelector('[aria-checked="true"]').focus(); editorDirty = true; }
});
for (const id of ['s-time', 's-interval', 's-cron', 's-tz', 'f-end']) $(id).addEventListener('input', schedulePreview);
for (const id of ['f-name', 'f-prompt', 'f-folder', 'f-mode', 'f-workflow', 'f-project', 'f-model', 'f-end', 'f-timeout', 'f-policy', 's-time', 's-interval', 's-cron', 's-tz']) $(id).addEventListener('input', () => { editorDirty = true; });
$('f-mode').addEventListener('change', syncMode);
$('f-workflow').addEventListener('change', syncMode);
$('f-enabled').addEventListener('click', () => { setEnabled($('f-enabled').getAttribute('aria-checked') !== 'true'); editorDirty = true; });
$('new-automation').addEventListener('click', () => openEditor(null));
$('cancel').addEventListener('click', () => closeEditor());
$('editor-close').addEventListener('click', () => closeEditor());
$('transcript-close').addEventListener('click', closeTranscript);
$('f-pick').addEventListener('click', async () => { const p = await act('pickFolder', { title: '选择自动化目标工作区' }, $('f-pick'), null); if (p) { $('f-folder').value = p; editorDirty = true; } });
$('save').addEventListener('click', async () => {
  const cur = editing ? data.automations.find(a => a.id === editing) : null;
  const mv = $('f-model').value;
  const [vendor, ...rest] = mv ? mv.split('|') : [];
  const model = mv ? { vendor, id: rest.join('|'), name: (data.models.find(m => m.vendor === vendor && m.id === rest.join('|'))?.name) || rest.join('|') } : null;
  stashField();
  const input = {
    id: editing || undefined,
    expected_revision: cur?.revision,
    name: $('f-name').value,
    prompt: promptText,
    workflowInputs: $('f-mode').value === 'run_workflow' ? inputsText : null,
    folder: $('f-folder').value.trim(),
    mode: $('f-mode').value,
    workflowId: $('f-workflow').value || null,
    projectId: $('f-project').value || null,
    model,
    schedule: scheduleFromForm(),
    endAt: $('f-end').value ? new Date($('f-end').value).toISOString() : null,
    missedPolicy: $('f-policy').value,
    timeoutMinutes: Number($('f-timeout').value),
    enabled: $('f-enabled').getAttribute('aria-checked') === 'true'
  };
  const res = await act('save', input, $('save'), '已保存；后台计划任务已同步。');
  if (res) closeEditor(true);
});
$('search').addEventListener('input', renderList);
$('runs-filter').addEventListener('change', e => { runsFilter = e.target.value; renderRuns(); });
$('runs-status').addEventListener('change', e => { runsStatus = e.target.value; renderRuns(); });
$('refresh').addEventListener('click', () => act('refresh', {}, $('refresh'), '已刷新'));
$('reregister').addEventListener('click', async () => {
  const r = await act('reregister', {}, $('reregister'), null);
  notice(r ? (r.action === 'registered' ? (r.registered ? '已重新同步计划任务。' : '同步失败：' + (r.detail || r.reason)) : r.action === 'removed' || r.action === 'none' ? '无已启用的自动化，计划任务已清理。' : '计划任务状态最新，无需变更。') : '当前平台不使用 Windows 计划任务。');
});
document.addEventListener('keydown', e => {
  if (e.defaultPrevented) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  if (e.key === '/' && !typing) { e.preventDefault(); setTab('list'); $('search').focus(); return; }
  if (e.key === 'Escape') {
    if (document.activeElement === $('search') && $('search').value) { $('search').value = ''; renderList(); return; }
    if (menu) { closeMenu(true); return; }
    if (!$('transcript-drawer').hidden) { closeTranscript(); return; }
    if (editorOpen) {
      if (editorDirty && Date.now() - escArmed > 2000) { escArmed = Date.now(); notice('有未保存的修改，再按一次 Esc 放弃并关闭。'); return; }
      closeEditor();
    }
  }
  if (e.key === 's' && (e.ctrlKey || e.metaKey) && editorOpen) { e.preventDefault(); $('save').click(); }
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
setTab(tab);
vscode.postMessage({ type: 'ready' });
})();
