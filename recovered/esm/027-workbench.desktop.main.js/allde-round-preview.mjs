// Late registration keeps chat rendering dependencies out of editor tab initialization.
let services;
const bindings = new WeakMap();
export function registerRoundPreview(Widget, sessions, hover) {
  services = { Widget, sessions, hover };
}

const labels = {
  running: '进行中', waiting_plan: '规划中', awaiting_user: '待回复',
  completed: '已完成', blocked: '受阻', interrupted: '已中断', cancelled: '已取消',
  canceled: '已取消', awaiting_sync: '已停滞', cleared: '已结束', failed: '失败'
};
const requestIdsOf = task => Array.isArray(task?.chatRequestIds) ? task.chatRequestIds.filter(id => typeof id === 'string' && id) : [];
const requestOf = (task, order) => {
  const ids = requestIdsOf(task);
  if (order?.size) {
    let bestId, bestRank = -1;
    for (const id of ids) {
      const rank = order.get(id);
      if (rank !== undefined && rank >= bestRank) { bestRank = rank; bestId = id; }
    }
    if (bestId !== undefined) return bestId;
  }
  return ids.at(-1);
};
const updated = task => Number(task.updatedAt) || Date.parse(task.updatedAt) || 0;

export function selectHoverTasks(tasks, resource, model, partition, options = {}) {
  if (!Array.isArray(tasks) || !tasks.length) return [];
  const allowArchived = options.allowArchived === true;
  const key = String(resource);
  const order = new Map((model?.getRequests() ?? []).map((request, index) => [request.id, index]));
  const valid = tasks.filter(task => {
    if (!task?.id || String(task.id).startsWith('live:')) return false;
    if (!allowArchived && (task.displayDeleted || task.supersededAt || task.supersededBy)) return false;
    if (!Array.isArray(task.todos) || !task.todos.length) return false;
    // Handoffs leave old request IDs behind. Never override an explicit session key.
    if (task.chatSessionKey) return task.chatSessionKey === key;
    const reqId = requestOf(task, order);
    return !!reqId && order.has(reqId);
  });
  if (!valid.length) return [];
  const { slots } = allowArchived ? { slots: [] } : partition(valid);
  const candidates = slots.length ? slots : valid;
  // A later ordinary question need not have a task. Rank only requests with eligible cards.
  const rank = task => order.get(requestOf(task, order)) ?? -1;
  const latest = candidates.reduce((a, b) => {
    const diff = rank(b) - rank(a);
    return (diff || updated(b) - updated(a)) > 0 ? b : a;
  });
  const id = requestOf(latest, order);
  const round = id ? candidates.filter(task => requestOf(task, order) === id) : [latest];
  return round.map(task => {
    const live = !allowArchived && ['running', 'waiting_plan', 'awaiting_user'].includes(task.state);
    const unverified = live && task.executionUnverified;
    const awaiting = !allowArchived && (task.state === 'awaiting_user' || (live && Array.isArray(task.questions) && task.questions.some(q => q?.status === 'pending')));
    const done = task.state === 'completed' || (live && !awaiting && task.todos.every(step => step?.status === 'completed'));
    const hoverStopped = !slots.length || !live || !!unverified || done;
    const hoverLabel = unverified ? '待核实' : awaiting ? labels.awaiting_user : done ? labels.completed : labels[task.state] ?? '状态未知';
    const hoverTone = unverified ? 'stopped' : awaiting ? 'awaiting' : done ? 'done' : hoverStopped ? 'stopped' : 'running';
    return { ...task, hoverLabel, hoverStopped, hoverTone };
  });
}

// Compact previews lack the reply card ancestor that normally scopes these colors.
export const taskColors = {
  running: '#e2b93d', awaiting: '#e68214', done: '#3fb950', stopped: 'var(--vscode-descriptionForeground, #9d9d9d)'
};
export function styleHoverTask(tag, task, fill) {
  const color = taskColors[task.hoverTone] ?? taskColors.stopped;
  tag.style.color = color;
  tag.style.backgroundColor = `color-mix(in srgb, ${color} ${task.hoverTone === 'awaiting' ? 16 : 14}%, transparent)`;
  if (fill) fill.style.backgroundColor = color;
}
export function hoverTaskKey(tasks) {
  return JSON.stringify(tasks.map(t => [t.id, t.title, t.revision, t.updatedAt, t.hoverLabel, t.hoverTone, t.hoverStopped, t.todos.map(step => [step?.status, step?.title])]));
}

// Only idle widgets live here. Keep native models and in-flight reads local to
// their window; never serialize a transcript or lend one DOM tree to two hovers.
const idleByWindow = new WeakMap();
const idleLimit = 3, idleLifetime = 20000;
function takePreview(anchor, inst, session) {
  const doc = anchor.ownerDocument ?? inst;
  let idle = idleByWindow.get(doc);
  if (!idle) idleByWindow.set(doc, idle = new Map());
  const key = String(session.resource);
  const t = session.timing ?? {};
  const stamp = JSON.stringify([session.label, session.providerType, session.status, typeof session.isArchived === 'function' && session.isArchived(),
    t.created, t.lastRequestStarted, t.lastRequestEnded, t.updated]);
  const old = idle.get(key);
  let widget;
  if (old) {
    clearTimeout(old.timer);
    idle.delete(key);
    if (old.stamp === stamp && old.widget.body.reusable) widget = old.widget;
    else old.widget.dispose();
  }
  widget ??= inst.createInstance(services.Widget, session);
  function release() {
    if (!widget.body.reusable || idle.has(key)) return widget.dispose();
    if (idle.size >= idleLimit) idle.values().next().value.evict();
    const entry = { widget, stamp, evict() {
      if (idle.get(key) !== entry) return;
      idle.delete(key);
      clearTimeout(entry.timer);
      widget.dispose();
    } };
    entry.timer = setTimeout(entry.evict, idleLifetime);
    idle.set(key, entry);
  }
  return { widget, release };
}

// The preview has its own lifetime: hiding stops UI work but a short return
// can join the same read. A status stays in place until the native tree paints.
export class RoundPreviewBody {
  constructor(root, session, load, createList) {
    this.root = root;
    this.load = load;
    this.createList = createList;
    // The theme starts this element at opacity:0. A detached/reused hover or
    // reduced motion must never depend on the fade animation completing.
    root.style.cssText = 'position:relative;flex:1 1 auto;min-height:0;overflow:hidden;opacity:1;animation:none';
    this.notice = root.appendChild(root.ownerDocument.createElement('div'));
    this.notice.className = 'agent-session-preview-status';
    this.notice.setAttribute('role', 'status');
    this.notice.style.cssText = 'position:absolute;inset:0;z-index:1;overflow:auto;padding:12px;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--vscode-descriptionForeground);background:var(--vscode-editorHoverWidget-background,var(--vscode-editor-background))';
    const text = v => typeof v === 'string' ? v : v?.value;
    this.summary = [text(session.description), text(session.tooltip)].find(v => typeof v === 'string' && v.trim())?.trim().slice(0, 600);
    this.status('正在读取对话…');
    this.resize = new ResizeObserver(() => this.layout());
    this.rows = new MutationObserver(() => this.checkRows());
  }
  get reusable() {
    return this.started && !this.disposed && !this.failed && !this.slow && !this.empty;
  }
  status(message) {
    const text = this.summary ? `${this.summary}\n\n${message}` : message;
    if (this.notice.textContent !== text) this.notice.textContent = text;
    this.notice.hidden = false;
  }
  show() {
    this.visible = true;
    this.resize.observe(this.root);
    if (this.list) {
      this.observeRows();
      this.layout();
      if (this.dirty) this.refresh();
    } else if (!this.started) {
      this.started = true;
      this.deadline = setTimeout(() => {
        this.slow = true;
        this.status('读取时间较长，可打开对话查看。');
      }, 5000);
      this.start();
    } else this.layout();
  }
  async start() {
    try {
      this.model = await this.load();
      if (this.disposed) return;
      this.slow = false;
      if (this.model) this.layout();
      else this.fail();
    } catch { this.fail(); }
    finally { clearTimeout(this.deadline); }
  }
  layout() {
    if (!this.visible || !this.model || !this.root.isConnected || this.failed) return;
    const { clientWidth: width, clientHeight: height } = this.root;
    if (!width || !height) return; // ResizeObserver retries after mount.
    try {
      if (this.list) {
        this.list.layout(height, width);
        this.checkRows();
        return;
      }
      const { listWidget, viewModel, container } = this.createList(this.model);
      this.list = listWidget;
      this.container = container;
      this.observeRows();
      listWidget.layout(height, width);
      listWidget.setScrollLock(true);
      listWidget.setViewModel(viewModel);
      this.changes = viewModel.onDidChange(() => {
        this.dirty = true;
        if (this.visible && !this.update) this.update = setTimeout(() => this.refresh(), 160);
      });
      this.refresh();
    } catch { this.fail(); }
  }
  observeRows() {
    if (this._observingRows || !this.container) return;
    this._observingRows = true;
    this.rows.observe(this.container, { childList: true, subtree: true });
  }
  checkRows() {
    if (!this.visible || this.failed || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      if (!this.visible || this.failed || !this.root.isConnected) return;
      const bounds = this.root.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const painted = Array.from(this.container.querySelectorAll('.monaco-list-row')).some(row => {
        if (!(row.offsetHeight > 0)) return false;
        const box = row.getBoundingClientRect();
        return box.height && box.bottom > bounds.top && box.top < bounds.bottom &&
          (row.textContent?.trim() || row.querySelector('img,video,canvas,.monaco-editor'));
      });
      this.empty = !painted;
      if (painted) {
        this.notice.hidden = true;
        if (this._observingRows) {
          this.rows.disconnect();
          this._observingRows = false;
        }
      } else {
        this.status('暂无可预览的消息，可打开对话查看。');
      }
    });
  }
  refresh() {
    this.update = undefined;
    if (!this.visible || this.failed || !this.list) return;
    this.dirty = false;
    try {
      if (this.empty) this.observeRows();
      this.list.refresh();
      this.checkRows();
    } catch { this.fail(); }
  }
  fail() {
    if (this.disposed) return;
    this.failed = true;
    if (this.container) this.container.style.visibility = 'hidden';
    this.status('暂时无法预览，可打开对话查看。');
  }
  hide() {
    this.visible = false;
    this._observingRows = false;
    this.rows.disconnect();
    this.resize.disconnect();
    clearTimeout(this.update);
    cancelAnimationFrame(this.frame);
    this.update = this.frame = undefined;
  }
  dispose() {
    this.disposed = true;
    this.hide();
    clearTimeout(this.deadline);
    this.changes?.dispose();
  }
}

// Track active visible hovers and the single pending delayed hover per window.
// HoverService binds mouseover (which bubbles from child elements inside a row/tab)
// and deduplicates by hover id when a hover is already visible; never tear down an
// active hover from the factory or from a list row re-render dispose.
const activeByWindow = new WeakMap();
const pendingByWindow = new WeakMap();
function windowActive(doc) {
  let map = activeByWindow.get(doc);
  if (!map) activeByWindow.set(doc, map = new Map());
  return map;
}

// The list, title and Chat tabs share the native widget and its cold-session loader.
export function bindRound(anchor, inst, resource, options = {}) {
  if (!services) return;
  const hover = inst.invokeFunction(a => a.get(services.hover));
  const doc = anchor.ownerDocument ?? inst;
  const key = String(resource);
  const id = `agent.session.hover.${key}`;
  let localPending;
  const buildOptions = (content, extra = {}) => ({
    id, content, style: 1,
    appearance: { maxHeightRatio: 0.85 },
    ...(options.side ? { position: { hoverPosition: options.side() } } : {}),
    ...extra
  });
  const binding = hover.setupDelayedHover(anchor, () => {
    const active = windowActive(doc);
    const live = active.get(key);
    if (live && !live.disposed && live.visible && live.widget.domNode.isConnected) {
      const liveHover = live.widget.domNode.closest?.('.monaco-hover');
      const hovers = liveHover ? doc.querySelectorAll?.('.monaco-hover.workbench-hover') : null;
      if (!liveHover || !hovers?.length || hovers[hovers.length - 1] === liveHover) {
        return buildOptions(live.widget.domNode);
      }
    }
    if (live && !live.widget.domNode.isConnected) live.hide();
    const prevPending = pendingByWindow.get(doc);
    if (prevPending && !prevPending.visible) prevPending.hide();
    if (localPending && !localPending.visible) localPending.hide();
    const session = inst.invokeFunction(a => a.get(services.sessions).model.getSession(resource)) ?? options.session
      ?? { resource, label: options.label ?? '', timing: {}, status: 1, isArchived: () => false };
    const { widget, release } = takePreview(anchor, inst, session);
    const entry = {
      widget,
      visible: false,
      disposed: false,
      pause: undefined,
      hide() {
        if (entry.disposed) return;
        entry.disposed = true;
        if (localPending === entry) localPending = undefined;
        if (pendingByWindow.get(doc) === entry) pendingByWindow.delete(doc);
        if (active.get(key) === entry) active.delete(key);
        try { if (entry.visible) widget.onHidden(); }
        finally { try { entry.pause?.dispose(); } finally { release(); } }
      }
    };
    localPending = entry;
    pendingByWindow.set(doc, entry);
    return buildOptions(widget.domNode, {
      onDidShow() {
        if (entry.disposed || entry.visible) return;
        entry.visible = true;
        if (localPending === entry) localPending = undefined;
        if (pendingByWindow.get(doc) === entry) pendingByWindow.delete(doc);
        const prev = active.get(key);
        if (prev && prev !== entry) prev.hide();
        active.set(key, entry);
        entry.pause = options.pause?.();
        widget.onRendered();
      },
      onDidHide: entry.hide
    });
  }, { groupId: 'agent.sessions', reducedDelay: options.session?.status === 3 });
  return { dispose() { binding.dispose(); if (localPending && !localPending.visible) localPending.hide(); } };
}

export function releaseRoundTab(tab) {
  bindings.get(tab)?.binding.dispose();
  bindings.delete(tab);
}
export function redrawRoundTab(tab, inst, editor) {
  const resource = editor.typeId === 'workbench.input.chatSession' && editor.sessionResource;
  if (resource && bindings.get(tab)?.key === String(resource)) return true;
  releaseRoundTab(tab);
  if (!resource || !services) return false;
  bindings.set(tab, { key: String(resource), binding: bindRound(tab, inst, resource, { label: editor.getName() }) });
  return true;
}

// Synchronize read markers only. Never cache or broadcast conversation content.
const markers = new Map(), readers = new Set();
const token = session => session.timing?.lastRequestStarted ?? session.timing?.lastRequestEnded ?? session.timing?.created;
let channel;
function remember(mark) {
  markers.delete(mark.key);
  markers.set(mark.key, mark);
  if (markers.size > 500) markers.delete(markers.keys().next().value);
}
function bus() {
  if (channel !== undefined) return channel;
  try {
    channel = new BroadcastChannel('allde.chat.round.v1');
    channel.onmessage = ({ data }) => {
      if (typeof data?.key !== 'string') return;
      const prev = markers.get(data.key);
      if (data.type === 'lookup' && prev) channel.postMessage(prev);
      if (data.type !== 'read' || typeof data.read !== 'boolean' || !data.time || prev?.at >= data.at) return;
      remember(data);
      globalThis.__ocRefreshSessionStateColors?.();
    };
  } catch { channel = null; }
  return channel;
}
export function syncedRoundRead(session) {
  if (!session?.resource) return;
  bus();
  const mark = markers.get(String(session.resource));
  if (mark && mark.time === token(session)) return mark.read;
}
export function publishRoundRead(session, read) {
  const key = String(session.resource), time = token(session);
  if (!time) return;
  const prev = markers.get(key);
  if (prev?.time === time && prev.read === read) return;
  const data = { type: 'read', key, time, read, at: Date.now() };
  remember(data);
  bus()?.postMessage(data);
}

const last = model => model?.lastRequest ?? model?.getRequests?.().at(-1);
export function roundVisible(resource) {
  const key = String(resource);
  for (const reader of readers) if (reader.key === key && reader.ready && reader.visible()) return true;
  return false;
}
export function watchRoundWidget(widget, model) {
  const doc = widget.domNode.ownerDocument, win = doc.defaultView;
  const key = String(model.sessionResource);
  let intersecting = false;
  let readyRequestId;
  const visible = () => {
    // Fast O(1) bail during streaming before touching any DOM layout APIs.
    const req = last(model);
    if (!req?.response?.isComplete) return false;
    if (!widget.visible || widget.viewModel?.model !== model || !widget.domNode.isConnected ||
        doc.visibilityState !== 'visible' || !doc.hasFocus()) return false;
    if (intersecting) return true;
    if (!widget.domNode.getClientRects().length) return false;
    const rect = widget.domNode.getBoundingClientRect();
    return rect.width > 8 && rect.height > 8;
  };
  const reader = { key, visible, ready: false };
  readers.add(reader);
  bus()?.postMessage({ type: 'lookup', key });
  let timer, scrollTimer;
  const markReady = (id) => {
    if (!readers.has(reader) || id !== last(model)?.id || !visible()) return;
    reader.ready = true;
    readyRequestId = id;
    const session = widget.agentSessionsService.getSession(model.sessionResource);
    if (session && !session.isRead()) session.setRead(true);
    if (session) publishRoundRead(session, true);
    globalThis.__ocRefreshSessionStateColors?.();
  };
  const check = () => {
    const req = last(model);
    const id = req?.id;
    if (!id || !req?.response?.isComplete) {
      if (timer) { clearTimeout(timer); timer = undefined; }
      reader.ready = false;
      if (!id || id !== readyRequestId) readyRequestId = undefined;
      return;
    }
    if (readyRequestId === id && reader.ready && visible()) return;
    clearTimeout(timer);
    if (!visible()) {
      reader.ready = false;
      return;
    }
    timer = setTimeout(() => markReady(id), 200);
  };
  const onScroll = () => {
    if (scrollTimer) return;
    scrollTimer = setTimeout(() => {
      scrollTimer = undefined;
      check();
    }, 120);
  };
  const onInteract = () => {
    const id = last(model)?.id;
    if (id && visible()) markReady(id);
  };
  const scroll = widget.listWidget?.onDidScroll(onScroll), change = model.onDidChange(check);
  const viewChange = widget.viewModel?.onDidChange?.(check);
  const observer = new win.IntersectionObserver(entries => {
    intersecting = entries.at(-1)?.isIntersecting === true;
    check();
  });
  observer.observe(widget.domNode);
  win.addEventListener('focus', check); win.addEventListener('blur', check);
  widget.domNode.addEventListener('pointerdown', onInteract, true);
  widget.domNode.addEventListener('keydown', onInteract, true);
  doc.addEventListener('visibilitychange', check); check();
  return { dispose() {
    clearTimeout(timer); clearTimeout(scrollTimer); readers.delete(reader); observer.disconnect();
    win.removeEventListener('focus', check); win.removeEventListener('blur', check);
    widget.domNode.removeEventListener('pointerdown', onInteract, true);
    widget.domNode.removeEventListener('keydown', onInteract, true);
    doc.removeEventListener('visibilitychange', check); change.dispose(); scroll?.dispose(); viewChange?.dispose();
  } };
}
