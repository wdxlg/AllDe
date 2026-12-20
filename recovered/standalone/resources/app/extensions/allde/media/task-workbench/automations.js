(() => {
'use strict';
const vscode = acquireVsCodeApi(), $ = id => document.getElementById(id), pending = new Map();
let sequence = 0, data = null, editing = null, loadedFormKey = '', previewTimer = 0, runsFilter = '', runsStatus = '', selectedRunId = null, loadedRunKey = '', scheduleKind = 'daily', tab = 'list', editorDirty = false, escArmed = 0;
const saved = vscode.getState() || {};
if (['list', 'runs', 'sched'].includes(saved.tab)) tab = saved.tab;

const STATUS = { ok: '成功', failed: '失败', skipped: '跳过', running: '运行中' };
const STATUS_ICON = { ok: 'pass-filled', failed: 'error', skipped: 'circle-slash', running: 'sync' };
const REASON = {
  missed_older: '错过多次，仅补跑最近一次',
  missed: '错过计划时间（按策略跳过）',
  install_moved: '安装目录已移动',
  interrupted: 'AllDe 中途关闭',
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
  automations: '<circle cx="8" cy="8" r="5.5"/><path d="M8 4.8v3.4l2.3 1.4"/>',
  add: '<path d="M8 3.2v9.6M3.2 8h9.6"/>',
  search: '<circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2l3 3"/>',
  refresh: '<path d="M13 8a5 5 0 1 1-1.4-3.5M13 2.8v2.8h-2.8"/>',
  close: '<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/>',
  play: '<path d="M5.2 3.6l7.2 4.4-7.2 4.4z"/>',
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
  'circle-slash': '<circle cx="8" cy="8" r="5.5"/><path d="M4.2 11.8l7.6-7.6"/>',
  sync: '<path d="M12.8 7.5a4.8 4.8 0 0 0-8.4-2.8M3.8 2.8v2.5h2.5M3.2 8.5a4.8 4.8 0 0 0 8.4 2.8M12.2 13.2v-2.5H9.7"/>',
  'debug-stop': '<rect x="4.3" y="4.3" width="7.4" height="7.4" rx=".8"/>',
  checklist: '<path d="M3 4.5l1.4 1.4 2.4-2.4M8.5 4.8h4.5M3 9.8l1.4 1.4 2.4-2.4M8.5 10.1h4.5"/>',
  'link-external': '<path d="M9.2 3h3.8v3.8M13 3L7.5 8.5M6.8 4H3.5v8.5H12V9.2"/>',
  output: '<rect x="2.5" y="3" width="11" height="10" rx="1.2"/><path d="M5 6.2l2 1.8-2 1.8M8.2 10h2.8"/>',
  'settings-gear': '<circle cx="8" cy="8" r="2.1"/><path d="M8 2.3v1.5M8 12.2v1.5M2.3 8h1.5M12.2 8h1.5M4 4l1.1 1.1M10.9 10.9L12 12M12 4l-1.1 1.1M5.1 10.9L4 12"/>',
  robot: '<rect x="3" y="4.8" width="10" height="7.8" rx="1.5"/><path d="M8 2.4v2.4M5.8 8.2h.01M10.2 8.2h.01M6 10.6h4"/>',
  info: '<circle cx="8" cy="8" r="5.5"/><path d="M8 7.2v3.6M8 5.1h.01"/>',
  loading: '<path d="M8 2.5a5.5 5.5 0 1 1-4.8 2.8"/>',
  'circle-filled': '<circle cx="8" cy="8" r="3"/>',
  clock: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.2l2.2 1.3"/>',
  milestone: '<path d="M3 3.5h8.5l2 2.2-2 2.3H3zM4.5 2.2v11.6"/>',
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
function fillEmpty(container, ic, title, sub, actionBtn) {
  container.replaceChildren();
  const box = el('span', undefined, 'wk-empty-ic');
  box.append(icon(ic, 'lg'));
  container.append(box, el('strong', title));
  if (sub) container.append(el('span', sub));
  if (actionBtn) container.append(actionBtn);
}
function emptyState(ic, title, sub, actionBtn) {
  const e = el('div', undefined, 'wk-empty');
  fillEmpty(e, ic, title, sub, actionBtn);
  return e;
}

function __ocArenaToast(el,msg,forceErr){
  const text=String(msg??"").trim();
  if(text)vscode.postMessage({type:"allde.notice",text,error:!!forceErr});
}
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
  const v = a < min ? null : a < hour ? Math.round(a / min) + 'm' : a < day ? Math.round(a / hour) + 'h' : Math.round(a / day) + 'd';
  if (!v) return diff >= 0 ? '即将' : '刚刚';
  return diff >= 0 ? v + ' 后' : v + ' 前';
}
const relIso = iso => iso ? rel(Date.parse(iso)) : '';
function timeEl(iso, cls = '') { const t = el('time', relIso(iso), cls); if (iso) { t.dateTime = iso; t.title = fmt(iso); } return t; }
function duration(a, b) { const s = Math.round((Date.parse(b) - Date.parse(a)) / 1000); if (!(s >= 0)) return ''; return s < 60 ? s + 's' : s < 3600 ? Math.round(s / 60) + 'm' : (s / 3600).toFixed(1) + 'h'; }
function badge(status) {
  const b = el('span', undefined, 'wk-badge ' + status);
  b.append(icon(STATUS_ICON[status] || 'circle-filled', status === 'running' ? 'spin' : ''), el('span', STATUS[status] || status));
  return b;
}
function modeIcon(mode) { return mode === 'run_only' ? 'play' : mode === 'run_workflow' ? 'milestone' : 'checklist'; }
function parseShanghai(text) {
  const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/.exec(text || '');
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  return { ms: Date.UTC(y, mo - 1, d, h - 8, mi), weekday: new Date(Date.UTC(y, mo - 1, d)).getUTCDay(), label: mo + '月' + d + '日', time: p2(h) + ':' + p2(mi) };
}
function persist() { vscode.setState({ tab }); }
function markDirty() {
  editorDirty = true;
  $('editor-hint').textContent = '未保存';
}

function setTab(next, focus = false) {
  tab = next; persist();
  for (const [t, panel] of [['list', 'panel-list'], ['runs', 'panel-runs'], ['sched', 'panel-sched']]) {
    const b = $('tab-' + t), on = t === tab;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
    $(panel).hidden = !on;
    if (on && focus) b.focus();
  }
  $('search-wrap')?.classList.toggle('wk-hidden', tab !== 'list');
  if (tab === 'runs' && data) renderRuns();
}
for (const t of ['list', 'runs', 'sched']) $('tab-' + t).addEventListener('click', () => setTab(t));
$('tab-list').parentElement.addEventListener('keydown', e => {
  const order = ['list', 'runs', 'sched'], i = order.indexOf(tab);
  if (e.key === 'ArrowRight') { e.preventDefault(); setTab(order[(i + 1) % 3], true); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); setTab(order[(i + 2) % 3], true); }
});

function showHistory(id) {
  runsFilter = id;
  selectedRunId = null;
  loadedRunKey = '';
  setTab('runs');
}
function removeAutomation(a, anchor) {
  act('remove', { id: a.id }, anchor, null).then(r => {
    if (r) {
      notice('已删除');
      if (editing === a.id) { editing = null; editorDirty = false; loadedFormKey = ''; delete $('editor').dataset.mobileOpen; render(); }
    }
  });
}
function runNow(a, b) { act('runNow', { id: a.id }, b, '已排队立即运行；进展见「运行记录」。'); }

function renderStrip() {
  const strip = $('ap-strip'), foot = $('ap-foot');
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
  s1.append(icon('automations', 'sm'), el('span', '启用 '), el('strong', enabled.length + '/' + data.automations.length));
  strip.append(s1);

  const upcoming = enabled.map(a => a.next ? Date.parse(a.next) : Infinity).filter(Number.isFinite).sort((a, b) => a - b)[0];
  if (upcoming !== undefined) {
    strip.append(el('span', '·', 'ap-strip-sep'));
    const s2 = el('span', undefined, 'ap-strip-item');
    s2.append(icon('clock', 'sm'), el('span', '下次 '), el('strong', upcoming <= Date.now() ? '即将执行' : rel(upcoming)));
    strip.append(s2);
  }
}

function selectAutomation(id, focusName = false) {
  if (editorDirty && id !== editing) notice('已放弃未保存的修改。');
  editing = id;
  editorDirty = false;
  loadedFormKey = '';
  $('editor').dataset.mobileOpen = 'true';
  renderList();
  renderEditor(focusName);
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
    box.append(emptyState('automations', '暂无自动化计划', '在右侧配置区或点击下方按钮创建定时执行的提示词与工作流。', button('新建自动化', { cls: 'wk-btn primary', ic: 'add', onClick: () => selectAutomation('__new__', true) })));
    return;
  }
  if (!list.length) {
    box.append(emptyState('search', '无匹配的自动化', '未找到包含「' + q + '」的名称或目录'));
    return;
  }

  for (const a of list) {
    const row = el('div', undefined, 'ap-item' + (a.enabled ? '' : ' is-disabled') + (editing === a.id ? ' is-selected' : ''));
    row.dataset.id = a.id;
    row.tabIndex = 0;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(editing === a.id));

    const top = el('div', undefined, 'ap-item-top');
    const mi = icon(modeIcon(a.mode));
    mi.title = data.modes[a.mode] || a.mode;
    const title = el('span', a.name, 'ap-item-title');
    title.title = a.name + (a.folder ? '\n' + a.folder : '');

    const ctrl = el('div', undefined, 'ap-item-ctrl');
    const run = button('', { cls: 'wk-icon-btn sm', ic: a.running ? 'loading' : 'play', title: a.running ? '运行中…' : '立即运行' });
    if (a.running) run.firstChild.classList.add('spin');
    run.disabled = a.running;
    run.addEventListener('click', e => { e.stopPropagation(); runNow(a, run); });

    const toggle = el('button', undefined, 'wk-switch');
    toggle.type = 'button';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-checked', String(a.enabled));
    toggle.setAttribute('aria-label', '启用「' + a.name + '」');
    toggle.title = a.enabled ? '已启用，点击停用' : '已停用，点击启用';
    toggle.addEventListener('click', e => { e.stopPropagation(); void act('toggle', { id: a.id, enabled: !a.enabled }, toggle, a.enabled ? '已停用' : '已启用'); });

    ctrl.append(run, toggle);
    top.append(mi, title, ctrl);
    row.append(top);

    const sub = el('div', undefined, 'ap-item-sub');
    sub.append(el('span', MODE_SHORT[a.mode] || a.mode), el('span', '·', 'wk-faint'), el('span', a.scheduleText, 'ap-sub-sched'));
    if (a.enabled && a.next) {
      const due = Date.parse(a.next) <= Date.now();
      sub.append(el('span', '·', 'wk-faint'), el('span', due ? '待调度' : rel(Date.parse(a.next)), 'wk-tabular'));
    } else if (!a.enabled) {
      sub.append(el('span', '·', 'wk-faint'), el('span', '已停用'));
    }

    const stWrap = el('span', undefined, 'ap-sub-status');
    if (a.running) stWrap.append(badge('running'));
    else if (a.lastRun) {
      const b = badge(a.lastRun.status);
      if (a.lastRun.reason) b.title = REASON[a.lastRun.reason] || a.lastRun.reason;
      stWrap.append(b);
    }
    sub.append(stWrap);
    row.append(sub);

    if (a.state?.pausedReason && !a.enabled) {
      const pr = el('div', undefined, 'ap-paused');
      pr.append(icon('warning', 'sm'), el('span', a.state.pausedReason, 'wk-ellipsis'));
      row.append(pr);
    }

    row.addEventListener('click', () => selectAutomation(a.id, false));
    row.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectAutomation(a.id, false); } });
    box.append(row);
  }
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

function renderEditor(focusName = false) {
  const emptyBox = $('editor-empty'), formWrap = $('editor-form');
  if (!editing) {
    formWrap.classList.add('wk-hidden');
    emptyBox.classList.remove('wk-hidden');
    fillEmpty(emptyBox, 'automations', '选择或新建自动化配置', '在左侧选择已有计划，或点击右上角「新建」配置定时执行的提示词与工作流。', button('新建自动化', { cls: 'wk-btn primary', ic: 'add', onClick: () => selectAutomation('__new__', true) }));
    return;
  }
  emptyBox.classList.add('wk-hidden');
  formWrap.classList.remove('wk-hidden');

  const isNew = editing === '__new__';
  const a = isNew ? null : data.automations.find(x => x.id === editing);
  if (!isNew && !a) { editing = data.automations[0]?.id || null; loadedFormKey = ''; renderEditor(false); return; }

  $('editor-title').textContent = isNew ? '新建自动化' : a.name;
  $('editor-rev').textContent = isNew ? '' : 'rev ' + (a.revision ?? '');
  $('ed-run').classList.toggle('wk-hidden', isNew);
  $('ed-history').classList.toggle('wk-hidden', isNew);
  $('ed-delete').classList.toggle('wk-hidden', isNew);
  if (a) {
    $('ed-run').disabled = !!a.running;
    $('ed-run').lastChild.textContent = a.running ? '运行中…' : '立即运行';
  }
  $('cancel').textContent = isNew ? '取消' : '重置';

  const nextKey = isNew ? '__new__' : (a.id + ':' + a.revision + ':' + (data.models?.length || 0) + ':' + (data.projects?.length || 0) + ':' + (data.workflows?.length || 0));
  if (editorDirty && loadedFormKey && loadedFormKey.split(':')[0] === (isNew ? '__new__' : a.id)) return;
  if (loadedFormKey === nextKey) {
    if (focusName) $('f-name').focus();
    return;
  }
  loadedFormKey = nextKey;
  editorDirty = false;
  $('editor-hint').textContent = '';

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
  formModelConfig = a?.modelConfig && typeof a.modelConfig === 'object' ? { ...a.modelConfig } : {};
  formModelConfigSummary = typeof a?.modelConfigSummary === 'string' ? a.modelConfigSummary : '';
  setModelValue(a?.model ? a.model.vendor + '|' + a.model.id : '', a?.model?.name, false, false);
  $('f-end').value = toLocalInput(a?.endAt);
  $('f-timeout').value = a?.timeoutMinutes || 20;
  setEnabled(a ? a.enabled : true);
  loadSchedule(a?.schedule);
  syncMode();
  if (focusName) { $('editor-body').scrollTop = 0; $('f-name').focus(); }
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
  $('runs-count').textContent = runs.length ? String(runs.length) : '';
  const box = $('runs'); box.replaceChildren();

  if (!runs.length) {
    selectedRunId = null;
    loadedRunKey = '';
    box.append(emptyState('history', data.runs.length ? '无匹配的运行记录' : '暂无运行记录', data.runs.length ? '切换上方筛选条件查看其他自动化历史' : '定时触发或手动执行后在此展示记录'));
    renderRunInspector(null);
    return;
  }

  if (!selectedRunId || !runs.some(r => r.id === selectedRunId)) {
    selectedRunId = runs[0].id;
    loadedRunKey = '';
  }

  const nameOf = id => data.automations.find(a => a.id === id)?.name || id;
  for (const r of runs) {
    const row = el('button', undefined, 'ap-run-item' + (r.id === selectedRunId ? ' is-selected' : ''));
    row.type = 'button';
    row.dataset.id = r.id;

    const top = el('div', undefined, 'ap-run-top');
    top.append(icon(STATUS_ICON[r.status] || 'circle-filled', r.status === 'running' ? 'spin' : ''), el('strong', nameOf(r.automationId)));
    const dur = r.startedAt && r.endedAt ? duration(r.startedAt, r.endedAt) : '';
    if (dur) top.append(el('span', dur, 'wk-xs wk-muted wk-tabular'));
    row.append(top);

    const meta = el('div', undefined, 'ap-run-meta');
    meta.append(badge(r.status), el('span', '·', 'wk-faint'), el('span', TRIGGER[r.trigger] || r.trigger || ''), el('span', '·', 'wk-faint'), timeEl(r.plannedAt, 'wk-tabular'));
    if (r.workItemNumber) meta.append(el('span', '#' + r.workItemNumber, 'wk-num'));
    row.append(meta);

    const snippet = r.reason ? (REASON[r.reason] || r.reason) : (r.summary || r.detail || '');
    if (snippet) row.append(el('div', snippet, 'ap-run-snippet' + (r.status === 'failed' ? ' err' : '')));

    row.addEventListener('click', () => {
      selectedRunId = r.id;
      loadedRunKey = '';
      $('transcript-drawer').dataset.mobileOpen = 'true';
      renderRuns();
    });
    box.append(row);
  }

  const activeRun = runs.find(r => r.id === selectedRunId) || null;
  renderRunInspector(activeRun);
}

async function renderRunInspector(r) {
  const box = $('transcript'), actBox = $('run-detail-actions');
  actBox.replaceChildren();
  if (!r) {
    $('transcript-title').textContent = '运行详情';
    box.replaceChildren(emptyState('output', '选择一条运行记录', '在左侧点击任意运行记录，即可在此常驻查看执行参数、摘要与模型工具交互日志。'));
    return;
  }
  const name = data.automations.find(a => a.id === r.automationId)?.name || r.automationId;
  $('transcript-title').textContent = name;
  if (r.status === 'running') {
    actBox.append(button('停止运行', { cls: 'wk-btn sm danger', ic: 'debug-stop', onClick: e => act('cancelRun', { runId: r.id }, e.currentTarget, '已发送停止请求') }));
  }

  const rk = r.id + ':' + r.status + ':' + (r.endedAt || '') + ':' + (r.summary || '');
  if (loadedRunKey === rk) return;
  loadedRunKey = rk;

  box.replaceChildren();
  const meta = el('dl', undefined, 'wk-facts');
  const fact = (k, val) => { const dd = el('dd'); if (val instanceof Node) dd.append(val); else dd.textContent = val; meta.append(el('dt', k), dd); };
  fact('运行状态', badge(r.status));
  fact('触发来源', TRIGGER[r.trigger] || r.trigger || '—');
  fact('计划时间', fmt(r.plannedAt));
  if (r.startedAt) fact('开始时间', fmt(r.startedAt));
  if (r.endedAt) fact('结束时间', fmt(r.endedAt) + (r.startedAt ? '（用时 ' + duration(r.startedAt, r.endedAt) + '）' : ''));
  if (r.workItemNumber) fact('关联工作项', el('code', '#' + r.workItemNumber));
  if (r.reason) fact('状态原因', REASON[r.reason] || r.reason);
  if (r.summary) fact('执行摘要', r.summary);
  if (r.detail) fact('补充说明', r.detail);
  const modelDd = el('dd', '读取中…');
  meta.append(el('dt', '执行模型'), modelDd);
  box.append(meta);

  if (r.status === 'skipped') {
    modelDd.textContent = '—（已跳过）';
    return;
  }

  const logWrap = el('div', undefined, 'ap-transcript');
  box.append(logWrap);
  try {
    const v = await api('transcript', { runId: r.id });
    if (selectedRunId !== r.id) return;
    modelDd.textContent = v?.model || '—';
    if (!v || !v.entries?.length) {
      logWrap.append(emptyState('output', r.status === 'running' ? '正在执行中…' : '无详细过程日志', r.status === 'running' ? '模型与工具输出将在完成后完整归档' : '该次运行未记录工具或模型过程条目'));
      return;
    }
    for (const e of v.entries) {
      const n = el('div', undefined, 'ap-entry' + (e.isError ? ' err' : '')), h = el('div', undefined, 'ap-entry-head');
      if (e.role === 'tool') {
        h.append(icon('settings-gear', 'sm'), el('strong', e.tool + (e.isError ? ' · 失败' : '')), el('span', fmt(e.at)));
        n.append(h, el('div', '输入参数', 'wk-xs wk-muted'), el('pre', e.input), el('div', '返回结果', 'wk-xs wk-muted wk-mt2'), el('pre', e.result));
      } else {
        h.append(icon(e.role === 'assistant' ? 'robot' : 'info', 'sm'), el('strong', e.role === 'assistant' ? '模型输出' : '系统事件'), el('span', fmt(e.at)));
        n.append(h, el('pre', e.text));
      }
      logWrap.append(n);
    }
  } catch (e) {
    modelDd.textContent = '—';
    logWrap.append(el('div', '读取过程日志失败：' + e.message, 'wk-xs wk-muted'));
  }
}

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
  if (s.lastEnsureError) line('error', '最近登记异常', s.lastEnsureError, 'ap-run-snippet err');
  line('link-external', '应用可执行指针', s.pointer ? s.pointer.exe + '（' + fmt(s.pointer.updatedAt) + '）' : '未写入', 'wk-mono');
  line('folder', '独立启动器目录', s.launcherDir, 'wk-mono');
  line('folder', '持久化数据目录', s.dataDir, 'wk-mono');
}

function render() {
  if (!data) return;
  if (editing && editing !== '__new__' && !data.automations.some(a => a.id === editing)) {
    editing = data.automations[0]?.id || null;
    editorDirty = false;
    loadedFormKey = '';
  }
  if (!editing && data.automations.length > 0) {
    editing = data.automations[0].id;
  }
  renderList();
  renderEditor(false);
  renderRuns();
  renderScheduler();
}

const days = $('s-days-wrap');
for (const d of [1, 2, 3, 4, 5, 6, 0]) {
  const b = el('button', DAYS[d]); b.type = 'button'; b.dataset.day = String(d); b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', '周' + DAYS[d]);
  b.addEventListener('click', () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); markDirty(); schedulePreview(); });
  days.append(b);
}
for (const b of $('s-kind').querySelectorAll('button')) b.addEventListener('click', () => { markDirty(); setKind(b.dataset.kind); });
$('s-kind').addEventListener('keydown', e => {
  const order = ['daily', 'weekly', 'interval', 'cron'], i = order.indexOf(scheduleKind);
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); setKind(order[(i + 1) % 4]); $('s-kind').querySelector('[aria-checked="true"]').focus(); markDirty(); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); setKind(order[(i + 3) % 4]); $('s-kind').querySelector('[aria-checked="true"]').focus(); markDirty(); }
});
for (const id of ['s-time', 's-interval', 's-cron', 's-tz', 'f-end']) $(id).addEventListener('input', schedulePreview);
// model-picker-unify-20261218: 执行模型只用 Chat 的模型选择器（扩展执行 allde.chat.pickModel），页面不再有模型下拉
let formModelConfig = {}, formModelConfigSummary = '', modelCfgSeq = 0;
function currentModelRef() {
  const mv = $('f-model').value;
  if (!mv) {
    const first = (data?.models || [])[0];
    return first ? { vendor: first.vendor || 'allde', id: first.id } : null;
  }
  const [vendor, ...rest] = mv.split('|');
  const id = rest.join('|');
  return id ? { vendor: vendor || 'allde', id } : null;
}
function refreshModelConfigBtn() {
  const btn = $('f-model-cfg');
  if (!btn) return;
  const mv = $('f-model').value;
  const seq = ++modelCfgSeq;
  if (!mv) { btn.classList.add('wk-hidden'); return; }
  const ref = currentModelRef();
  if (!ref) { btn.classList.add('wk-hidden'); return; }
  btn.textContent = formModelConfigSummary || '思考/配置';
  api('modelConfig', { model: ref, config: formModelConfig, mode: 'inspect' }).then(info => {
    if (seq !== modelCfgSeq) return;
    if (!info || !info.visible) { btn.classList.add('wk-hidden'); return; }
    btn.classList.remove('wk-hidden');
    if (info.config && typeof info.config === 'object') formModelConfig = { ...info.config };
    if (Object.keys(formModelConfig).length && info.summary) formModelConfigSummary = String(info.summary);
    btn.textContent = String(info.summary || info.label || '思考/配置');
    btn.title = info.ariaLabel ? `${info.ariaLabel}（点击打开与 Chat 相同的配置下拉框）` : '与 Chat 输入框相同：设置思考强度与额外配置';
  }).catch(() => { if (seq === modelCfgSeq) btn.classList.add('wk-hidden'); });
}
function setModelValue(value, name, dirty, resetConfig = true) {
  const prev = $('f-model').value;
  $('f-model').value = value || '';
  if (resetConfig && prev !== (value || '')) { formModelConfig = {}; formModelConfigSummary = ''; }
  const models = data?.models || [];
  const [vendor, ...rest] = value ? value.split('|') : [];
  const id = rest.join('|'), hit = value ? models.find(m => m.vendor === vendor && m.id === id) : null;
  $('f-model-label').value = !value ? (models.length ? '默认（' + models[0].name + '）' : '默认（无可用模型）') : hit ? hit.name + '（' + vendor + '/' + id + '）' : (name || id) + '（不可用）';
  refreshModelConfigBtn();
  if (dirty) markDirty();
}
async function pickModelConfigShared() {
  const btn = $('f-model-cfg'), ref = currentModelRef();
  if (!btn || !ref || !$('f-model').value) return;
  try {
    const b = btn.getBoundingClientRect();
    const webviewAnchor = { left: b.left / innerWidth, right: b.right / innerWidth, top: b.top / innerHeight, bottom: b.bottom / innerHeight };
    const info = await api('modelConfig', { model: ref, config: formModelConfig, mode: 'pick', webviewAnchor });
    if (!info) return;
    formModelConfig = info.config && typeof info.config === 'object' ? { ...info.config } : {};
    formModelConfigSummary = Object.keys(formModelConfig).length ? String(info.summary || info.label || '') : '';
    if (info.visible) {
      btn.classList.remove('wk-hidden');
      btn.textContent = String(info.summary || info.label || '思考/配置');
    }
    markDirty();
  } catch (e) { notice(String(e?.message || e), true); }
}
async function pickModelShared() {
  const mv = $('f-model').value, [vendor, ...rest] = mv ? mv.split('|') : [];
  try {
    const models = data?.models || [];
    const b = $('f-model-label').getBoundingClientRect();
    const webviewAnchor = { left: b.left / innerWidth, right: b.right / innerWidth, top: b.top / innerHeight, bottom: b.bottom / innerHeight };
    const ref = await api('pickModel', { webviewAnchor, current: mv ? { vendor, id: rest.join('|') } : undefined, title: '执行模型', extras: [{ key: 'default', label: '默认', description: models.length ? '不指定模型，执行时用 ' + models[0].name : '不指定模型' }], extraSelected: mv ? undefined : 'default' });
    if (ref?.extra === 'default') setModelValue('', '', true);
    else if (ref && typeof ref.id === 'string') setModelValue(ref.vendor + '|' + ref.id, ref.name, true);
  } catch (e) { notice(String(e?.message || e), true); }
}
$('f-model-pick').addEventListener('click', () => void pickModelShared());
$('f-model-cfg')?.addEventListener('click', () => void pickModelConfigShared());
$('f-model-label').addEventListener('click', () => void pickModelShared());
$('f-model-label').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void pickModelShared(); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); setModelValue('', '', true); } });
for (const id of ['f-name', 'f-prompt', 'f-folder', 'f-mode', 'f-workflow', 'f-project', 'f-end', 'f-timeout', 'f-policy', 's-time', 's-interval', 's-cron', 's-tz']) {
  $(id).addEventListener('input', markDirty);
  $(id).addEventListener('change', markDirty);
}
$('f-mode').addEventListener('change', syncMode);
$('f-workflow').addEventListener('change', syncMode);
$('f-enabled').addEventListener('click', () => { setEnabled($('f-enabled').getAttribute('aria-checked') !== 'true'); markDirty(); });

$('new-automation').addEventListener('click', () => { setTab('list'); selectAutomation('__new__', true); });
$('ed-run').addEventListener('click', () => {
  const a = data?.automations.find(x => x.id === editing);
  if (a) runNow(a, $('ed-run'));
});
$('ed-history').addEventListener('click', () => { if (editing && editing !== '__new__') showHistory(editing); });
$('ed-delete').addEventListener('click', () => {
  const a = data?.automations.find(x => x.id === editing);
  if (a) removeAutomation(a, $('ed-delete'));
});
$('cancel').addEventListener('click', () => {
  if (editing === '__new__') {
    editing = data?.automations[0]?.id || null;
    editorDirty = false;
    loadedFormKey = '';
    delete $('editor').dataset.mobileOpen;
    renderList();
    renderEditor(false);
    return;
  }
  editorDirty = false;
  loadedFormKey = '';
  renderEditor(false);
  notice('已重置为已保存配置');
});
$('editor-close').addEventListener('click', () => { delete $('editor').dataset.mobileOpen; });
$('transcript-close').addEventListener('click', () => { delete $('transcript-drawer').dataset.mobileOpen; });
$('f-pick').addEventListener('click', async () => { const p = await act('pickFolder', { title: '选择自动化目标工作区' }, $('f-pick'), null); if (p) { $('f-folder').value = p; markDirty(); } });

$('save').addEventListener('click', async () => {
  const isNew = editing === '__new__';
  const cur = !isNew && editing ? data.automations.find(a => a.id === editing) : null;
  const mv = $('f-model').value;
  const [vendor, ...rest] = mv ? mv.split('|') : [];
  const model = mv ? { vendor, id: rest.join('|'), name: (data.models.find(m => m.vendor === vendor && m.id === rest.join('|'))?.name) || rest.join('|') } : null;
  stashField();
  const input = {
    id: isNew ? undefined : (editing || undefined),
    expected_revision: cur?.revision,
    name: $('f-name').value,
    prompt: promptText,
    workflowInputs: $('f-mode').value === 'run_workflow' ? inputsText : null,
    folder: $('f-folder').value.trim(),
    mode: $('f-mode').value,
    workflowId: $('f-workflow').value || null,
    projectId: $('f-project').value || null,
    model,
    modelConfig: model && Object.keys(formModelConfig).length ? formModelConfig : null,
    modelConfigSummary: model && Object.keys(formModelConfig).length ? (formModelConfigSummary || null) : null,
    schedule: scheduleFromForm(),
    endAt: $('f-end').value ? new Date($('f-end').value).toISOString() : null,
    missedPolicy: $('f-policy').value,
    timeoutMinutes: Number($('f-timeout').value),
    enabled: $('f-enabled').getAttribute('aria-checked') === 'true'
  };
  const res = await act('save', input, $('save'), '已保存；后台计划任务已同步。');
  if (res) {
    editing = res.id || editing;
    editorDirty = false;
    loadedFormKey = '';
    $('editor-hint').textContent = '';
    render();
  }
});

$('search').addEventListener('input', renderList);
$('runs-filter').addEventListener('change', e => { runsFilter = e.target.value; selectedRunId = null; loadedRunKey = ''; renderRuns(); });
$('runs-status').addEventListener('change', e => { runsStatus = e.target.value; selectedRunId = null; loadedRunKey = ''; renderRuns(); });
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
    if ($('transcript-drawer').dataset.mobileOpen) { delete $('transcript-drawer').dataset.mobileOpen; return; }
    if ($('editor').dataset.mobileOpen && window.innerWidth <= 780) { delete $('editor').dataset.mobileOpen; return; }
    if (editing === '__new__') {
      if (editorDirty && Date.now() - escArmed > 2000) { escArmed = Date.now(); notice('有未保存的新建内容，再按一次 Esc 放弃。'); return; }
      $('cancel').click();
    }
  }
  if (e.key === 's' && (e.ctrlKey || e.metaKey) && tab === 'list' && editing) { e.preventDefault(); $('save').click(); }
});
let lastStateSig = '';
function applyState(next) {
  const sig = JSON.stringify(next);
  if (sig === lastStateSig) return;
  lastStateSig = sig;
  data = next;
  render();
}
window.addEventListener('message', event => {
  const m = event.data; if (!m || typeof m !== 'object') return;
  if (m.type === 'state') applyState(m.value);
  else if (m.type === 'error') notice(m.message, true);
  else if (m.type === 'result') {
    const r = pending.get(m.id); if (!r) return; pending.delete(m.id);
    if (m.error) r.reject(Object.assign(new Error(m.error), { code: m.code })); else r.resolve(m.value);
  }
});
setTab(tab);
if (window.__ALLDE_BOOT__) { try { applyState(window.__ALLDE_BOOT__); } catch {} }
vscode.postMessage({ type: 'ready' });
})();
