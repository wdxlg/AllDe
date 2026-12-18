// Shared by the workbench and sessions bundles. Registration avoids pulling the
// chat renderer and all its dependencies into editor tab initialization.
let services;
export function registerRoundPreview(Widget, sessions, chat, widgets) {
  services = { Widget, sessions, chat, widgets };
}

const names = ['失败', '已完成', '运行中', '待确认', '已取消'];
const colors = ['#e87272', '#41bf87', '#479dec', '#e9a23c', 'var(--vscode-descriptionForeground)'];
const history = new Map(), markers = new Map(), subscribers = new Set(), readers = new Set();
const tracked = new WeakMap(), bindings = new WeakMap(), cards = new WeakMap();
const last = model => model?.lastRequest ?? model?.getRequests?.().at(-1);
const clean = (s, n = 130) => String(typeof s === 'string' ? s : s?.value ?? '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`#]+/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
function remember(map, key, value, limit) {
  map.delete(key);
  map.set(key, value);
  if (map.size > limit) map.delete(map.keys().next().value);
}
function listen(fn) {
  subscribers.add(fn);
  return { dispose: () => subscribers.delete(fn) };
}
function notify(key) {
  for (const fn of subscribers) fn(key);
}

// Per-window bounded records. Do not persist prompts, raw terminal output or
// conversation bodies in browser storage. The native model owns read dates.
let channel;
function bus() {
  if (channel !== undefined) return channel;
  try {
    channel = new BroadcastChannel('allde.chat.round.v1');
    channel.onmessage = ({ data }) => {
      if (typeof data?.key !== 'string') return;
      if (data.type === 'lookup') {
        const row = history.get(data.key)?.[0];
        if (row) channel.postMessage({ type: 'round', key: data.key, row });
        const mark = markers.get(data.key);
        if (mark?.type === 'read' && mark.id === row?.id) channel.postMessage(mark);
      } else if (data.type === 'read' && typeof data.read === 'boolean') {
        const known = history.get(data.key)?.[0];
        if (known && data.id && known.id !== data.id && known.start > data.time) return;
        if (markers.get(data.key)?.at >= data.at) return;
        remember(markers, data.key, data, 500);
        notify(data.key);
        globalThis.__ocRefreshSessionStateColors?.();
      } else if (data.type === 'round' && data.row?.id && ['steps', 'verified', 'tools', 'files'].every(k => Array.isArray(data.row[k]))) {
        cache(data.key, data.row, false);
      }
    };
  } catch { channel = null; }
  return channel;
}
function cache(key, row, publish) {
  const rows = history.get(key) ?? [], prev = rows[0];
  if (prev?.id === row.id) {
    if (prev.complete && !row.complete) return;
    if (!row.steps.length && prev.steps.length) {
      row.steps = prev.steps;
      row.progress = prev.progress;
    }
    if (!row.verified.length) row.verified = prev.verified;
    if (JSON.stringify(prev) === JSON.stringify(row)) return;
    if (!prev.complete && row.complete && row.status < 2 && markers.get(key)?.id !== row.id) {
      remember(markers, key, { id: row.id, time: row.start, read: false }, 500);
    }
  } else if (prev && prev.start > row.start) return;
  remember(history, key, [row, ...rows.filter(r => r.id !== row.id).slice(0, 3)], 160);
  if (publish) bus()?.postMessage({ type: 'round', key, row });
  notify(key);
}
function current(session) {
  const row = history.get(String(session.resource))?.[0];
  if (!row) return;
  const timing = session.timing;
  if (row.start && timing?.lastRequestStarted > row.start + 1000) return;
  if (!row.complete && timing?.lastRequestEnded >= row.start && session.status < 2) return;
  return row;
}
function token(session) {
  return session.timing?.lastRequestStarted ?? session.timing?.lastRequestEnded ?? session.timing?.created;
}
export function syncedRoundRead(session) {
  if (!session?.resource) return;
  const mark = markers.get(String(session.resource));
  if (!mark) return;
  const id = current(session)?.id;
  if (id && mark.id ? id === mark.id : mark.time && mark.time === token(session)) return mark.read;
}
export function publishRoundRead(session, read) {
  const key = String(session.resource), time = token(session), id = current(session)?.id;
  if (!time && !id) return;
  const prev = markers.get(key);
  if (prev && prev.id === id && prev.time === time && prev.read === read) return;
  const data = { type: 'read', key, id, time, read, at: Date.now() };
  remember(markers, key, data, 500);
  bus()?.postMessage(data);
  queueMicrotask(() => notify(key));
}

// Do not infer success from a tool title, a queued job, a batch result, or the
// assistant's text. Only recognize an individual, finished command receipt.
function evidence(part, state) {
  const result = state?.resultDetails ?? part.resultDetails ?? state?.result;
  if (!result || part.isError || state?.isError || result.isError) return;
  let command = result.command, output = result.stdout ?? result.output;
  if (result.exitCode !== 0 || (result.status && result.status !== 'completed')) {
    const items = Array.isArray(result) ? result : result.content ?? (Array.isArray(output) ? output : [output ?? result]);
    if (!Array.isArray(items)) return;
    const text = items.map(x => x?.text ?? x?.value ?? (typeof x === 'string' ? x : '')).join('\n').trim();
    const match = text.match(/^=== RUN_COMMAND BEGIN ===\r?\n([\s\S]*?)\n--- OUTPUT BEGIN ---\r?\n([\s\S]*?)\n--- OUTPUT END ---/);
    if (!match || !/^status: completed\s*$/m.test(match[1]) || !/^exit_code: 0\s*$/m.test(match[1])) return;
    try { command = JSON.parse(match[1].match(/^command: (.+)$/m)?.[1]); } catch { return; }
    output = match[2];
  }
  if (typeof command !== 'string' || /[;&|\n`<>]/.test(command)) return;
  const cmd = command.trim();
  const git = /^git commit\b/.test(cmd) && String(output).match(/^\[[^\]\n]+?\s([0-9a-f]{7,40})\]/m);
  if (git) return '已提交 ' + git[1];
  if (/^node (?:\.\/)?scripts\/update\.cjs$/.test(cmd)) return '已打包';
  if (/^(node --test|(?:npm|pnpm|yarn) (?:run )?test|pytest|cargo test)$/.test(cmd)) return '测试通过';
  if (/^node --check [\w./-]+$/.test(cmd)) return '语法检查通过';
}
function tasksFor(key, id) {
  const tasks = globalThis.__ocBridgeStatusSnapshot?.tasks;
  if (!Array.isArray(tasks)) return [];
  return tasks.filter(t => t?.id && !String(t.id).startsWith('live:') && !t.displayDeleted && !t.supersededAt && !t.supersededBy &&
    (!t.chatSessionKey || t.chatSessionKey === key) && Array.isArray(t.chatRequestIds) && t.chatRequestIds.at(-1) === id)
    .slice(-12);
}
const delivery = /提交|打包|构建|发布|(?:检查|验证|测试).{0,8}(?:成功|通过|完成)|(?:通过|完成).{0,8}(?:检查|验证|测试)|tests? passed|build succeeded|committed/i;
function summarize(model, req) {
  const response = req.response, complete = !!(response?.isComplete || response?.isCanceled);
  const error = response?.result?.errorDetails, pending = model.requestNeedsInput?.get?.();
  const cards = tasksFor(String(model.sessionResource), req.id);
  const steps = cards.flatMap(t => Array.isArray(t.todos) ? t.todos : []).filter(t => t?.title)
    .map(t => ({ label: clean(t.title, 90), status: t.status })).slice(0, 30);
  const waiting = cards.find(t => !['completed', 'blocked', 'cancelled', 'interrupted'].includes(t.state) &&
    (Array.isArray(t.questions) ? t.questions.some(q => q?.status === 'pending') : t.state === 'awaiting_user'));
  const prompt = waiting?.questions?.find?.(q => q?.status === 'pending');
  const active = steps.find(t => t.status === 'in_progress');
  const done = steps.filter(t => t.status === 'completed');
  const tools = [], files = new Set(), verified = new Set();
  let question = clean(prompt?.question || prompt?.text || pending?.detail?.message || pending?.detail);
  let tail = '';
  for (const part of response?.response?.value ?? []) {
    if (complete && part.kind === 'markdownContent') tail += part.content?.value ?? '';
    if (['textEditGroup', 'notebookEditGroup'].includes(part.kind) && part.uri?.path) files.add(part.uri.path);
    if (part.kind === 'confirmation' && !part.isUsed) question = clean(part.title || part.message);
    if (!['toolInvocation', 'toolInvocationSerialized'].includes(part.kind)) continue;
    tail = '';
    const state = part.state?.get?.() ?? part.state;
    if (state?.type === 'waitingForConfirmation') question = clean(state.confirmationMessages?.title ?? part.invocationMessage);
    const label = clean(part.pastTenseMessage || part.invocationMessage || part.toolId, 86);
    if (label) tools.push(label);
    const proof = evidence(part, state);
    if (proof) verified.add(proof);
  }
  const status = response?.isCanceled ? 4 : error ? 0 : complete ? 1 : question || pending || waiting ? 3 : 2;
  const markdown = complete ? tail.trim() || response?.response?.getMarkdown?.() || '' : '';
  const lines = String(markdown?.value ?? markdown).replace(/```[\s\S]*?```/g, '').split(/[\r\n]+|(?<=。)/).map(x => clean(x)).filter(Boolean);
  const issue = lines.find(s => /未(?:测试|验证|实测|启动|完成|运行)|仍需|遗留|待处理|尚未|not (?:tested|verified)/i.test(s));
  const candidates = lines.flatMap(s => s.split(/[，；]/)).map(s => s.trim()).filter(s => s.length > 3 && !delivery.test(s) && !issue?.includes(s));
  const answer = candidates.find(s => /修复|改为|新增|增加|支持|实现|优化|解决|调整|完成了|统一/.test(s)) ?? candidates[0];
  const progress = steps.length ? `${done.length}/${steps.length}` : '';
  const finished = done.filter(t => !delivery.test(t.label)).at(-1)?.label;
  const summary = status === 3 ? question || active?.label || '需要你确认后继续' :
    status === 0 ? clean(error?.message) || '请求失败，请查看最近回复' :
    status === 2 ? active?.label || tools.at(-1) || '正在生成回复…' :
    status === 4 ? '本轮已取消' : answer || finished || [...verified].join(' · ') || issue || '回复已完成';
  return { id: req.id, start: Number(req.timestamp) || 0, status, complete, summary, progress, steps,
    issue: issue !== summary ? issue : undefined, partial: status === 0 ? finished : undefined,
    tools: tools.slice(-24), files: [...files].slice(0, 40), verified: [...verified] };
}

// Follow the model, not the editor: a request can finish after a tab switch.
// Neither the row renderer nor a mouseenter acquires a cold chat model.
function track(model) {
  if (!model?.sessionResource || !model.onDidChange) return;
  if (tracked.has(model)) return tracked.get(model);
  let response, responseListener, timer, disposed = false;
  const key = String(model.sessionResource);
  function update() {
    timer = undefined;
    if (disposed) return;
    const req = last(model);
    if (response !== req?.response) {
      responseListener?.dispose();
      response = req?.response;
      responseListener = response?.onDidChange?.(schedule);
    }
    if (req?.id) cache(key, summarize(model, req), true);
    else if (history.delete(key)) notify(key);
  }
  function schedule() { if (!disposed) timer ??= setTimeout(update, 160); }
  const changes = model.onDidChange(schedule);
  model.onDidDispose?.(() => {
    disposed = true; clearTimeout(timer); changes.dispose(); responseListener?.dispose(); tracked.delete(model);
  });
  tracked.set(model, schedule);
  schedule();
  return schedule;
}
export function roundVisible(resource) {
  const key = String(resource);
  for (const reader of readers) if (reader.key === key && reader.ready && reader.visible()) return true;
  return false;
}
export function watchRoundWidget(widget, model) {
  const doc = widget.domNode.ownerDocument, win = doc.defaultView;
  const key = String(model.sessionResource);
  let intersecting = false;
  const visible = () => {
    if (!intersecting || !widget.visible || widget.viewModel?.model !== model || !widget.domNode.isConnected ||
      doc.visibilityState !== 'visible' || !doc.hasFocus() || !widget.domNode.getClientRects().length ||
      !widget.listWidget?.renderHeight || !widget.listWidget.isScrolledToBottom) return false;
    const req = last(model), item = widget.listWidget.lastVisibleItem;
    return !!(req?.response?.isComplete && item && (item.model === req.response || (item.requestId === req.id && item.isComplete)));
  };
  const reader = { key, visible, ready: false };
  readers.add(reader); bus();
  const schedule = track(model);
  const tasks = globalThis.__ocBridgeTasksListeners ??= new Set();
  const tasksChanged = () => schedule?.();
  tasks.add(tasksChanged);
  let timer;
  const check = () => {
    clearTimeout(timer); reader.ready = false;
    const id = last(model)?.id;
    // Completion can precede rendering of the final response VM.
    if (!id || !intersecting || !last(model)?.response?.isComplete) return;
    timer = setTimeout(() => {
      if (!readers.has(reader) || id !== last(model)?.id || !visible()) return;
      reader.ready = true;
      const session = widget.agentSessionsService.getSession(model.sessionResource);
      if (session && !session.isRead()) session.setRead(true);
      if (session) publishRoundRead(session, true);
      globalThis.__ocRefreshSessionStateColors?.();
    }, 350);
  };
  const scroll = widget.listWidget?.onDidScroll(check), change = model.onDidChange(check);
  const viewChange = widget.viewModel?.onDidChange?.(check);
  const observer = new win.IntersectionObserver(entries => {
    intersecting = entries.at(-1)?.isIntersecting === true;
    check();
  });
  observer.observe(widget.domNode);
  win.addEventListener('focus', check); win.addEventListener('blur', check);
  doc.addEventListener('visibilitychange', check); check();
  return { dispose() {
    clearTimeout(timer); readers.delete(reader); tasks.delete(tasksChanged); observer.disconnect();
    win.removeEventListener('focus', check); win.removeEventListener('blur', check);
    doc.removeEventListener('visibilitychange', check); change.dispose(); scroll?.dispose(); viewChange?.dispose();
  } };
}

function info(session) {
  const row = current(session);
  const status = row?.status === 2 && session.status === 3 ? 3 : row?.status ?? session.status ?? 1;
  const unread = status < 2 && session.isRead?.() === false;
  return { row, status, unread, pending: status === 3 || status === 0 };
}
const style = `
.ar-card,.ar-filter{font:12px/1.5 var(--vscode-font-family,sans-serif);color:var(--vscode-foreground)}
.ar-card{position:fixed;z-index:2600;box-sizing:border-box;width:min(504px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;overscroll-behavior:contain;user-select:text;-webkit-user-select:text;background:var(--vscode-editorHoverWidget-background);border:1px solid var(--vscode-editorHoverWidget-border,var(--vscode-widget-border));box-shadow:0 6px 24px var(--vscode-widget-shadow);border-radius:8px;overflow-wrap:anywhere}
.ar-card .agent-session-hover{width:100%!important;max-width:100%;margin:0;box-sizing:border-box;flex:none}
.ar-head,.ar-actions,.ar-filter{display:flex;align-items:center;gap:4px}
.ar-head,.ar-actions{padding:7px 10px;position:sticky;z-index:3;background:var(--vscode-editorHoverWidget-background)}
.ar-head{top:0;border-bottom:1px solid var(--vscode-editorHoverWidget-border)}
.ar-head strong{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-left:5px}
.ar-actions{bottom:0;border-top:1px solid var(--vscode-editorHoverWidget-border)}
.ar-card .ar-button,.ar-filter button{cursor:pointer;color:inherit;background:transparent;font:inherit;white-space:nowrap;border:0;border-radius:4px;padding:3px 6px}
.ar-card .ar-button:hover,.ar-filter button:hover{background:var(--vscode-toolbar-hoverBackground)}
.ar-filter button[aria-pressed=true],.ar-actions button:first-child{color:var(--vscode-button-foreground);background:var(--vscode-button-background)}
.ar-filter{height:30px;overflow:auto;scrollbar-width:none;gap:1px;padding:0 4px;box-sizing:border-box;flex:none;font-size:11px}
.ar-filter button{padding:3px 4px}
.ar-summary{padding:9px 13px 6px;border-left:3px solid var(--ar-color);line-height:1.55}
.ar-summary p{margin:0 0 4px}.ar-verified{color:var(--vscode-testing-iconPassed,#48c88b)}
.ar-muted,.ar-section{color:var(--vscode-descriptionForeground)}.ar-warn{color:var(--vscode-editorWarning-foreground)}
.ar-section{padding:4px 13px;line-height:1.65}.ar-section summary{cursor:pointer;color:var(--vscode-foreground)}
.ar-section[open] div{padding:2px 6px;white-space:pre-wrap}
.ar-mark{display:inline-block;width:8px;height:8px;flex:none;margin:0 4px;border-radius:50%;background:var(--ar-color);pointer-events:none;vertical-align:middle;box-sizing:border-box}
.ar-mark[hidden]{display:none}.ar-mark[data-state="2"]{background:none;border:1.5px solid var(--ar-color);border-right-color:transparent;width:11px;height:11px;animation:ar-busy .95s linear infinite}
@keyframes ar-busy{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.ar-mark{animation:none!important}}
.ar-second{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1 1 auto}
`;
function styles(doc) {
  if (doc.getElementById('allde-round-css')) return;
  const node = doc.createElement('style'); node.id = 'allde-round-css'; node.textContent = style; doc.head.append(node);
}
function add(parent, tag, text, cls) {
  const el = parent.ownerDocument.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  parent.append(el);
  return el;
}
function button(parent, text, click) {
  const b = add(parent, 'button', text, 'ar-button'); b.type = 'button'; b.onclick = click; return b;
}
export function roundFilters(container, model, baseFilter, source, refresh) {
  styles(container.ownerDocument); bus();
  const bar = add(container, 'div', '', 'ar-filter'); container.prepend(bar);
  bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '按对话状态筛选');
  let selected = 0, timer, lastKeys = '';
  const tests = [() => true, i => i.status === 2, i => i.unread, i => i.pending];
  source.roundIncludes = session => !selected || tests[selected](info(session));
  const labels = ['全部', '运行中', '未读', '待处理'];
  const buttons = labels.map((label, i) => button(bar, label, () => { selected = i; render(); refresh(); }));
  function render() {
    const sessions = model.sessions.filter(s => !baseFilter.exclude(s));
    const rows = sessions.map(info);
    buttons.forEach((b, i) => {
      b.textContent = `${labels[i]} ${rows.filter(tests[i]).length}`;
      b.setAttribute('aria-pressed', String(i === selected));
    });
    const keys = selected ? sessions.filter(source.roundIncludes).map(s => String(s.resource)).join('\n') : '';
    const changed = keys !== lastKeys; lastKeys = keys;
    return changed;
  }
  const queue = () => { timer ??= setTimeout(() => { timer = undefined; if (render() && selected) refresh(); }, 120); };
  const listeners = [model.onDidChangeSessions(queue), baseFilter.onDidChange(queue), listen(queue)];
  render();
  return { dispose() { clearTimeout(timer); listeners.forEach(l => l.dispose()); bar.remove(); delete source.roundIncludes; } };
}

function resolve(inst) {
  if (!services) return;
  return inst.invokeFunction(a => ({ sessions: a.get(services.sessions).model, chat: a.get(services.chat), widgets: a.get(services.widgets) }));
}
function show(anchor, inst, api, session, options) {
  const doc = anchor.ownerDocument, win = doc.defaultView;
  const previous = cards.get(doc);
  if (previous?.pinned) return;
  previous?.close();
  const key = String(session.resource);
  const root = anchor.closest('.monaco-workbench') ?? doc.body;
  const card = add(root, 'section', '', 'ar-card');
  card.setAttribute('aria-label', '对话预览'); card.setAttribute('role', 'dialog');
  const head = add(card, 'div', '', 'ar-head');
  const badge = add(head, 'span'); add(head, 'strong', session.label || '对话');
  const controls = { anchor, pinned: false, close, leave, stay };
  cards.set(doc, controls);
  const pin = button(head, '固定', () => {
    controls.pinned = !controls.pinned; pin.textContent = controls.pinned ? '取消固定' : '固定';
    pin.setAttribute('aria-pressed', String(controls.pinned));
  });
  button(head, '关闭', close);
  const summary = add(card, 'div', '', 'ar-summary');
  const sections = add(card, 'div');
  const recent = add(card, 'div');
  const actions = add(card, 'div', '', 'ar-actions');
  const pause = options.pause?.();
  let widget, timeout, closed = false, renderedId;
  const expanded = new Set(), panels = new Map();
  function section(name, label, rows) {
    if (!rows.length) return;
    const details = add(sections, 'details', '', 'ar-section');
    panels.set(name, details); details.open = expanded.has(name);
    details.ontoggle = () => { if (details.isConnected) details.open ? expanded.add(name) : expanded.delete(name); };
    add(details, 'summary', label + ' · ' + rows.length);
    for (const row of rows) add(details, 'div', row);
  }
  function render() {
    const live = api.sessions.getSession(session.resource) ?? session;
    const { row, status, unread } = info(live);
    if (renderedId !== row?.id) expanded.clear();
    renderedId = row?.id;
    badge.textContent = names[status] + (unread ? ' · 未读' : '');
    badge.style.color = colors[status]; card.style.setProperty('--ar-color', colors[status]);
    summary.replaceChildren(); sections.replaceChildren(); panels.clear();
    add(summary, 'p', [row?.progress, row?.summary || clean(live.description) || names[status]].filter(Boolean).join('  '));
    if (row?.verified.length) add(summary, 'p', row.verified.join(' · '), 'ar-verified');
    if (row?.issue) add(summary, 'p', row.issue, 'ar-warn');
    if (row?.partial) add(summary, 'p', '已完成：' + row.partial, 'ar-muted');
    if (row?.tools.length && status === 2) add(summary, 'p', '最近：' + row.tools.at(-1), 'ar-muted');
    if (row?.steps.length) section('tasks', '本轮任务 ' + row.progress, row.steps.map(s => (s.status === 'completed' ? '✓ ' : s.status === 'in_progress' ? '▶ ' : '○ ') + s.label));
    const changes = Array.isArray(live.changes) ? live.changes.map(c => c.uri?.path ?? c.modifiedUri?.path ?? c.originalUri?.path).filter(Boolean) : [];
    if (!Array.isArray(live.changes) && live.changes?.files > 0) {
      add(summary, 'p', `会话累计 ${live.changes.files} 个文件 · +${live.changes.insertions ?? 0} −${live.changes.deletions ?? 0}`, 'ar-muted');
    }
    section('files', row?.files.length ? '本轮涉及文件' : '会话修改文件', row?.files.length ? row.files : changes);
    section('tools', '过程回放 · 最近工具', row?.tools.map((s, i) => `${i + 1}. ${s}`) ?? []);
    section('history', '前几轮', (history.get(key) ?? []).filter(r => r.id !== row?.id).map(r => names[r.status] + ' · ' + r.summary));
    filesButton.hidden = !panels.has('files'); toolsButton.hidden = !panels.has('tools');
  }
  function position() {
    if (closed) return;
    const r = anchor.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    const bound = (x, max) => Math.max(8, Math.min(x, max - 8));
    const side = options.side?.() ?? 2;
    let x = r.left, y = r.bottom + 5;
    if (side === 0 || side === 1) {
      const left = r.left - w - 5, right = r.right + 5;
      x = side === 0 ? left >= 8 ? left : right : right + w <= win.innerWidth - 8 ? right : left;
      y = r.top - 8;
    } else if (y + h > win.innerHeight && r.top > win.innerHeight - r.bottom) y = r.top - h - 5;
    card.style.left = bound(x, win.innerWidth - w) + 'px';
    card.style.top = bound(y, win.innerHeight - h) + 'px';
  }
  function stay() { clearTimeout(timeout); }
  function leave() { stay(); if (!controls.pinned) timeout = setTimeout(close, 240); }
  function outside(e) { if (!card.contains(e.target) && !anchor.contains(e.target)) close(); }
  function escape(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
  function close() {
    if (closed) return;
    closed = true; stay(); cards.delete(doc);
    win.removeEventListener('resize', position); observer.disconnect();
    doc.removeEventListener('pointerdown', outside, true); doc.removeEventListener('keydown', escape, true);
    listener.dispose(); changes.dispose(); widget?.onHidden(); widget?.dispose(); card.remove(); pause?.dispose();
  }
  card.onmouseenter = stay; card.onmouseleave = leave;
  doc.addEventListener('pointerdown', outside, true); doc.addEventListener('keydown', escape, true);
  const listener = listen(k => { if (k === key) render(); });
  const changes = api.sessions.onDidChangeSessions(render);
  const observer = new win.ResizeObserver(position); observer.observe(card); win.addEventListener('resize', position);
  button(actions, '查看回复', async () => {
    close(); const target = await api.widgets.openSession(session.resource);
    if (String(target?.viewModel?.sessionResource) === key) target.listWidget?.scrollToEnd?.();
  });
  function reveal(name) {
    const panel = panels.get(name);
    if (panel) { panel.open = true; panel.scrollIntoView({ block: 'nearest' }); }
  }
  const filesButton = button(actions, '查看修改', () => reveal('files'));
  const toolsButton = button(actions, '过程回放', () => reveal('tools'));
  function mount() {
    if (closed || widget) return;
    recent.replaceChildren();
    widget = inst.createInstance(services.Widget, session);
    recent.append(widget.domNode); widget.onRendered();
    Promise.resolve(widget.modelRef).then(model => { if (!closed && model) track(model); }).catch(() => {
      if (!closed) recent.textContent = '最近对话暂时不可用';
    });
  }
  render(); position();
  if (api.chat.getSession(session.resource)) mount();
  else button(recent, '载入最近对话', mount);
}

export function bindRound(anchor, inst, resource, options = {}) {
  const doc = anchor.ownerDocument, key = String(resource);
  styles(doc); bus();
  let timer, mark, changes, disposed = false, api;
  const original = options.description ? [...options.description.childNodes] : [];
  const fallback = options.session ?? { resource, label: options.label, timing: {}, status: 1 };
  const session = () => api?.sessions.getSession(resource) ?? fallback;
  function paint() {
    if (disposed) return;
    const { row, unread, status } = info(session());
    if (options.description) {
      const el = options.description;
      if (row) {
        el.classList.add('ar-second');
        el.textContent = [row.progress, row.summary].filter(Boolean).join('  ');
      } else if (el.classList.contains('ar-second')) {
        el.classList.remove('ar-second');
        el.replaceChildren(...original);
      }
      return;
    }
    const parent = options.title ? anchor.querySelector('.chat-view-title-label-container') : anchor;
    if (!parent) return;
    if (!mark || mark.parentElement !== parent) { mark?.remove(); mark = add(parent, 'span', '', 'ar-mark'); }
    mark.hidden = status !== 2 && status !== 3 && !unread;
    mark.dataset.state = String(status); mark.setAttribute('aria-label', names[status]);
    mark.style.setProperty('--ar-color', colors[status]);
  }
  const listener = listen(k => { if (k === key) paint(); });
  function connect() {
    if (disposed || api) return;
    api = resolve(inst);
    if (!api) return;
    if (!options.description) changes = api.sessions.onDidChangeSessions(paint);
    const model = api.chat.getSession(resource);
    if (model) track(model);
    else if (!history.has(key)) bus()?.postMessage({ type: 'lookup', key });
    paint();
  }
  function over(e) {
    if ((options.title && !e.target.closest?.('.chat-view-title-label-container')) || e.target.closest?.('.tab-actions')) {
      out(); return;
    }
    if (!options.description) e.stopPropagation();
    const active = cards.get(doc);
    if (active?.anchor === anchor) { active.stay(); return; }
    if (timer || active?.pinned) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!anchor.isConnected || disposed) return;
      connect(); if (api) show(anchor, inst, api, session(), options);
    }, active ? 100 : 300);
  }
  function out() {
    clearTimeout(timer); timer = undefined;
    const active = cards.get(doc);
    if (active?.anchor === anchor) active.leave();
  }
  const event = options.description ? 'mouseenter' : 'mouseover';
  anchor.addEventListener(event, over, true); anchor.addEventListener('mouseleave', out);
  paint(); queueMicrotask(connect);
  return { dispose() {
    disposed = true; clearTimeout(timer); changes?.dispose(); listener.dispose(); mark?.remove();
    options.description?.classList.remove('ar-second');
    anchor.removeEventListener(event, over, true); anchor.removeEventListener('mouseleave', out);
    const active = cards.get(doc); if (active?.anchor === anchor) active.close();
  } };
}
export function releaseRoundTab(tab) {
  bindings.get(tab)?.binding.dispose(); bindings.delete(tab);
}
export function redrawRoundTab(tab, inst, editor) {
  const resource = editor.typeId === 'workbench.input.chatSession' && editor.sessionResource;
  if (resource && bindings.get(tab)?.key === String(resource)) return true;
  releaseRoundTab(tab);
  if (!resource) return false;
  bindings.set(tab, { key: String(resource), binding: bindRound(tab, inst, resource, { label: editor.getName() }) });
  return true;
}
