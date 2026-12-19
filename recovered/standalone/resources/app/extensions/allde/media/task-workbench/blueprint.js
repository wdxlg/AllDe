// The host owns execution and approvals. Only completed replies use the
// shared Markdown renderer; streams and tool output stay plain text.
window.mountBlueprint = function (api) {
  'use strict';
  const { $, el, svg, icon, call, toast, openFile, copy, dur, showCanvas, selectTab, zoomControls, taskProgress, markdown, pickHistory } = api;
  const ui = id => $('bp-' + id);
  const canvas = ui('canvas'), grid = ui('grid'), scene = ui('scene'), cards = ui('cards'), links = ui('links');
  const status = {
    ready: '待执行', running: '进行中', stopping: '暂停中', done: '已完成', paused: '已暂停', error: '失败',
    wait: '等待依赖', ask: '待回答', confirm: '待审批', review: '待确认分工', skipped: '已跳过',
    storage: '存储异常', unavailable: '目录不可用'
  };
  const tabTint = { running: 'yellow', stopping: 'yellow', done: 'green', error: 'red', unavailable: 'red', storage: 'red', ask: 'amber', confirm: 'amber', review: 'amber' };
  const summaryState = el('span', 'bp-run-state'), summaryInfo = el('span');
  summaryState.setAttribute('role', 'status');
  ui('info').replaceChildren(summaryState, summaryInfo);
  let state, project, selected, mode = 'plan', tab = 'chat', creating = false, sending = false;
  let graphKey, fitFrame, drag, modalAction, lastRequest, lastLog, picking = false;
  const layout = new Map();
  const camera = { x: 0, y: 0, z: 1, manual: false };
  // Match the collaboration canvas: 28px title, 22px grid and first socket at 43px.
  const W = 224, H = 146, GRID = 22, TITLE = 28;
  const selection = new Set(), collapsed = new Set(), undo = [], redo = [];
  const groupLayer = el('div', 'bp-groups'); scene.prepend(groupLayer);
  let groups = [], clip, cursor;
  const popup = ui('context'), marquee = ui('marquee'), mini = ui('mini');
  let edge, spaceDown = false, lastClick, miniView, renameInput;
  let canvasW = 0, canvasH = 0, gridStep = 0;
  let persistTimer, dragFrame, dragEvent, wheelFrame, wheelState, miniFrame, miniEvent;
  const miniRects = new Map();
  let miniViewport;
  let nodeMap = new Map();
  scene.style.setProperty('--node-width', `${W}px`);
  scene.style.setProperty('--node-height', `${H}px`);
  const nodes = () => project?.nodes || [];
  const find = id => nodeMap.get(id);
  const busy = n => ['running', 'stopping'].includes(n.state);
  const running = () => nodes().some(busy);
  const pending = n => state.pending.find(q => q.channel === n.id);
  const ready = n => n.deps.every(id => find(id)?.skipped ? ready(find(id)) : find(id)?.state === 'done');
  const readOnly = n => state.permission === 'readonly' || project.readOnly || n.readOnly || n.permission === 'readonly';
  const permissionLabel = n => readOnly(n) ? '只读' : ({ auto: '自动允许', fullAuto: '全自动', ask: '每次询问' })[n.permission || state.permission];
  function visual(n) {
    if (n.skipped) return 'skipped';
    const request = pending(n);
    if (request) return request.kind === 'confirm' ? 'confirm' : 'ask';
    if (project.review && n.kind === 'plan' && n.state === 'done') return 'review';
    return n.state === 'ready' && !ready(n) ? 'wait' : n.state;
  }
  // Pending questions coexist with a running job. Dependency waits need no user action.
  function projectState() {
    if (state.pending.length) return state.pending.some(q => q.kind === 'question') ? 'ask' : 'confirm';
    if (state.storageError) return 'storage';
    if (!state.rootAvailable) return 'unavailable';
    const phases = new Set(nodes().map(visual));
    for (const phase of ['error', 'review', 'running', 'stopping', 'paused', 'ready', 'wait', 'done']) {
      if (phases.has(phase)) return phase;
    }
    return 'skipped';
  }
  function updateTab(phase) {
    const button = ui('tab');
    if (button.dataset.state === phase) return;
    button.dataset.state = phase;
    button.title = phase ? `画布 · ${status[phase]}` : '画布';
    api.reportTint?.(tabTint[phase] || '');
  }
  const button = (label, fn, cls = 'wk-btn') => { const b = el('button', cls, label); b.type = 'button'; b.onclick = fn; return b; };
  const set = (id, value) => { if (ui(id).textContent !== value) ui(id).textContent = value; };
  const pressed = (b, yes) => b.setAttribute('aria-pressed', String(yes));
  const fmt = s => String(s || '').replace(/\s+/g, ' ').trim();
  // The iframe only owns layout and the graph target. All input, including
  // clipboard data and drag/drop, stays in the workbench ChatWidget.
  let inputFrame, lastInput, focusInput = false, refreshing = false;
  let retryTimer, retryKey, retries = 0;
  function finishInput(slot, ok, reason) {
    slot.removeAttribute('aria-busy');
    slot.replaceChildren();
    if (!ok) {
      const retry = el('button', 'wk-btn ghost', '输入框未就绪，点击重试');
      retry.type = 'button'; retry.title = reason || '';
      slot.append(retry);
    }
    if (slot === ui('goal-slot')) ui('app').removeAttribute('aria-busy');
  }
  function syncInput(immediate) {
    if (!state || document.hidden || ui('app').hidden || (immediate !== true && inputFrame != null)) return;
    cancelAnimationFrame(inputFrame);
    const measure = () => {
      inputFrame = undefined;
      const home = !project || creating;
      const slot = ui(home ? 'goal-slot' : 'note-slot');
      const n = home ? null : find(selected);
      const r = slot.getBoundingClientRect();
      const pane = ui(home ? 'home' : 'detail').getBoundingClientRect();
      const visible = state && !document.hidden && !ui('app').hidden && !ui('dialog').open &&
        !document.querySelector(':popover-open') && !running() && innerWidth && innerHeight &&
        pane.width && pane.height && r.width && r.height &&
        (home || (n && !ui('send').disabled && tab === 'chat'));
      const data = visible ? { id: project?.id || '', nodeId: n?.id, mode,
        box: { left: r.left / innerWidth, top: r.top / innerHeight, width: r.width / innerWidth, height: r.height / innerHeight,
          clipTop: Math.max(0, pane.top - r.top) / r.height, clipBottom: Math.max(0, r.bottom - pane.bottom) / r.height } } : {};
      const key = JSON.stringify([data, n && visible ? [n.id, n.inputRevision || 0, n.model?.vendor || '', n.model?.id || '', n.permission || '', project?.model?.vendor || '', project?.model?.id || ''] : null]);
      if (!visible && lastInput === undefined) return;
      if (lastInput === key && !focusInput && retryKey !== key) return;
      clearTimeout(retryTimer);
      retryKey = undefined;
      if (lastInput !== key || focusInput) retries = 0;
      lastInput = key;
      call('blueprint', { op: 'input', ...data, focus: focusInput }).then(ok => {
        if (lastInput !== key || !visible) return;
        // The first measurement may precede registration of the editor pane.
        // Retry only that pending home layout, never submit or request focus.
        if (!ok && home && retries < 3) {
          retryTimer = setTimeout(() => {
            if (lastInput !== key || document.hidden || ui('app').hidden) return;
            retryKey = key;
            syncInput();
          }, 100 * 2 ** retries++);
          return;
        }
        finishInput(slot, ok);
      }).catch(err => {
        if (lastInput !== key || !visible) return;
        finishInput(slot, false, err.message);
      });
      focusInput = false;
    };
    if (immediate === true) measure();
    else inputFrame = requestAnimationFrame(measure);
  }
  const slots = new ResizeObserver(syncInput);
  // A wrapped mode row or a late font can move the slot without resizing it.
  for (const id of ['goal-slot', 'note-slot', 'steer', 'app', 'detail', 'home', 'create', 'modes']) slots.observe(ui(id));
  document.fonts.ready.then(() => syncInput());
  document.fonts.addEventListener('loadingdone', () => syncInput());
  for (const id of ['goal-slot', 'note-slot']) ui(id).onclick = () => {
    if (!state) {
      const retry = ui('goal-slot').querySelector('button');
      if (retry) { retry.disabled = true; retry.textContent = '正在重试…'; }
      void refresh(); return;
    }
    focusInput = true; syncInput();
  };
  for (const id of ['home', 'detail']) ui(id).addEventListener('scroll', syncInput, { passive: true });
  document.addEventListener('toggle', syncInput, true);
  new MutationObserver(syncInput).observe(ui('dialog'), { attributes: true, attributeFilter: ['open'] });
  window.addEventListener('resize', syncInput);
  function updateCreate() {
    ui('back').disabled = sending;
    ui('recent').disabled = sending || running();
    syncInput();
  }
  // Forced read-only is a floor, not a second source of user preferences.
  function syncReadOnly() {
    const input = ui('ro');
    const reason = project?.readOnly ? '蓝图已设为只读' : state.permission === 'readonly' ? '当前目录只读' : '';
    input.disabled = !!reason;
    if (reason) input.checked = true;
    input.parentElement.title = reason || '仅此节点只读';
    input.setAttribute('aria-description', input.parentElement.title);
  }
  async function send(op, data = {}) {
    if (sending) return false;
    sending = true; updateCreate();
    try {
      const value = await call('blueprint', { op, id: project?.id || '', ...data });
      receive(value);
      if (op === 'select') { creating = false; showCanvas(); }
      return true;
    } catch (err) { toast(err.message, true); return false; }
    finally { sending = false; updateCreate(); }
  }
  async function pickModel(anchor, current, title, fallback, apply) {
    if (picking || sending) return;
    picking = true; anchor.setAttribute('aria-expanded', 'true'); updateCreate();
    try {
      // The workbench maps these viewport fractions to the active webview.
      const { left, right, top, bottom } = anchor.getBoundingClientRect();
      const ref = await call('pickModel', {
        webviewAnchor: { left: left / innerWidth, right: right / innerWidth, top: top / innerHeight, bottom: bottom / innerHeight },
        current: current || undefined, title, extras: [fallback], extraSelected: current ? undefined : fallback.key
      });
      if (ref?.extra === fallback.key) await apply(null);
      else if (ref?.vendor && ref.id) await apply(ref);
    } catch (err) { toast(err.message, true); }
    finally { picking = false; anchor.setAttribute('aria-expanded', 'false'); updateCreate(); }
  }
  function pickNodeModel(id, anchor) {
    const owner = project.id, n = find(id);
    if (!n || running() || n.state === 'done') return;
    const fallback = { key: 'blueprint', label: '跟随蓝图', description: project.model.name || project.model.id };
    return pickModel(anchor, n.model, '节点模型', fallback, ref => {
      if (owner !== project?.id || !find(id) || !anchor.isConnected || ui('app').hidden || creating) return;
      return send('model', { nodeId: id, model: ref && { vendor: ref.vendor, id: ref.id } });
    });
  }
  const modes = ui('modes').querySelectorAll('button');
  for (const b of modes) b.onclick = () => {
    mode = b.dataset.mode;
    for (const item of modes) pressed(item, item === b);
    syncInput();
  };
  ui('create').onsubmit = e => e.preventDefault();
  ui('new').onclick = () => { clearGesture(); creating = true; focusInput = true; showCanvas(); void refresh(); };
  ui('back').onclick = () => { creating = false; show(); };
  ui('recent').onclick = async () => {
    if (running() || sending || !project) return;
    const before = project.id;
    const target = await pickHistory(ui('recent'), 'recent', creating ? null : before);
    if (!target || !project || project.id !== before || running() || sending || ui('app').hidden) return;
    if (target === before) { creating = false; show(); }
    else await send('select', { target });
  };
  ui('alert').onclick = () => { creating = false; showCanvas(); inspect(state.pending[0]?.channel); };
  ui('run').onclick = () => running() ? send('pause') : send('run', { confirm: project.review });
  ui('close').onclick = () => {
    const card = layout.get(selected)?.card;
    inspect(null); (card || canvas).focus({ preventScroll: true });
  };
  ui('detail').onkeydown = e => { if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) ui('close').click(); };

  // The drawer and canvas selection are independent. Selecting or moving a
  // node should not resize the viewport or discard an unfinished answer.
  const editable = n => n?.kind === 'expert' && n.state !== 'done' && !running();
  const modelOf = n => n.model || project.model;
  const height = id => collapsed.has(id) ? TITLE : H;
  const socketY = id => layout.get(id).y + (collapsed.has(id) ? TITLE / 2 : 43);
  const palette = ['#4f8cff','#22b8a6','#d9902a','#e0607e','#9b7bf2','#4cbb5e','#e07a3c','#3fa7d6'];
  function action(name, label, run, cls = 'bp-action') {
    const b = button('', run, cls); b.title = label; b.setAttribute('aria-label', label);
    b.append(icon(name)); return b;
  }
  function makeCard(id) {
    const card = el('div', 'bp-card'); card.tabIndex = 0; card.dataset.id = id;
    card.setAttribute('role', 'group');
    const head = el('div', 'bp-head'), avatar = el('span', 'bp-avatar'), name = el('b', 'wk-ellipsis wk-flex1'), tag = el('span', 'bp-state');
    let hash = 0; for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
    avatar.style.backgroundColor = palette[hash % palette.length];
    const more = action('chevron-down', '节点操作', e => nodeMenu(id, e.currentTarget));
    head.append(el('i', 'bp-dot'), avatar, name, tag, more);
    const slots = el('div', 'bp-slots');
    const input = button('前置', e => parents(id, e.currentTarget), 'bp-port in'); input.dataset.side = 'in';
    const output = button('后续', () => addNode(id), 'bp-port out'); output.dataset.side = 'out';
    input.title = '单击管理前置依赖；拖动已有连线改接，拖到空白断开'; output.title = '拖到工作节点建立依赖，支持多选；单击添加下游';
    slots.append(input, output);
    const desc = button('', () => editNode(id), 'bp-field'), model = button('', e => pickNodeModel(id, e.currentTarget), 'bp-field');
    const taskText = el('span', 'wk-ellipsis'), modelText = el('span', 'wk-ellipsis');
    desc.append(el('span', '', '任务'), taskText, icon('edit'));
    model.append(el('span', '', '模型'), modelText, icon('chevron-down'));
    const foot = el('div', 'bp-foot'), meta = el('span', 'wk-ellipsis wk-flex1');
    foot.append(meta, action('go-to-file', '查看文件', () => inspect(id, 'files')), action('comment', '节点对话', () => inspect(id)));
    card.append(head, slots, desc, model, foot); cards.append(card);
    return { card, name, avatar, tag, desc, taskText, model, modelText, meta, input, output };
  }
  function paintCards() {
    const all = nodes(), first = all[0], isRunning = running();
    const outLinked = new Set();
    for (const n of all) for (const dep of n.deps) outLinked.add(dep);
    for (const n of all) {
      const p = layout.get(n.id), s = visual(n), model = modelOf(n);
      if (p.card.dataset.state !== s) {
        if (p.card.dataset.state) api.enterMotion?.(p.tag, 0, 1);
        p.card.dataset.state = s;
      }
      p.card.classList.toggle('folded', collapsed.has(n.id));
      p.card.classList.toggle('chosen', selection.has(n.id));
      const ariaLabel = `${n.name}，${status[s]}，${n.task}`;
      if (p.card.getAttribute('aria-label') !== ariaLabel) p.card.setAttribute('aria-label', ariaLabel);
      const cardTitle = `${n.name} · ${status[s]}\n${n.task}\n双击编辑 · 右键更多操作`;
      if (p.card.title !== cardTitle) p.card.title = cardTitle;
      if (p.name.textContent !== n.name) p.name.textContent = n.name;
      const initial = [...n.name][0] || '';
      if (p.avatar.textContent !== initial) p.avatar.textContent = initial;
      if (p.tag.textContent !== status[s]) p.tag.textContent = status[s];
      const taskSummary = fmt(n.error || n.task);
      if (p.taskText.textContent !== taskSummary) p.taskText.textContent = taskSummary;
      const descTitle = n.error || n.task;
      if (p.desc.title !== descTitle) p.desc.title = descTitle;
      const modelName = model.name || model.id;
      if (p.modelText.textContent !== modelName) p.modelText.textContent = modelName;
      const modelTitle = (n.model ? '节点模型：' : '跟随蓝图：') + modelName;
      if (p.model.title !== modelTitle) p.model.title = modelTitle;
      const modelDisabled = isRunning || n.state === 'done';
      if (p.model.disabled !== modelDisabled) p.model.disabled = modelDisabled;
      const metaText = [permissionLabel(n), n.files.length && `${n.files.length} 个文件`, busy(n) ? n.tools.at(-1)?.name : n.elapsed && dur(n.elapsed)].filter(Boolean).join(' · ');
      if (p.meta.textContent !== metaText) p.meta.textContent = metaText;
      const inHidden = n === first, outHidden = n.kind === 'integrate';
      if (p.input.hidden !== inHidden) p.input.hidden = inHidden;
      if (p.output.hidden !== outHidden) p.output.hidden = outHidden;
      const inDisabled = !editable(n), outDisabled = isRunning || (n.kind === 'plan' && n.state !== 'done');
      if (p.input.disabled !== inDisabled) p.input.disabled = inDisabled;
      if (p.output.disabled !== outDisabled) p.output.disabled = outDisabled;
      p.input.classList.toggle('linked', !!n.deps.length);
      p.output.classList.toggle('linked', outLinked.has(n.id));
    }
    selectionBar();
  }
  function snapshot() {
    return { camera: { ...camera }, folded: [...collapsed], groups, pos: Object.fromEntries([...layout].map(([id, p]) => [id, { x: p.x, y: p.y }])) };
  }
  function flushRemember() {
    clearTimeout(persistTimer); persistTimer = undefined;
    if (!project || !layout.size) return;
    api.canvasViews[project.id] = snapshot();
    for (const id of Object.keys(api.canvasViews)) if (!state.recent.some(r => r.id === id)) delete api.canvasViews[id];
    api.persist();
  }
  function remember(immediate = true) {
    if (!project || !layout.size) return;
    if (immediate) { flushRemember(); return; }
    if (!persistTimer) persistTimer = setTimeout(flushRemember, 250);
  }
  function record(before) {
    undo.push(before); if (undo.length > 40) undo.shift(); redo.length = 0; remember();
  }
  async function restore(from, to) {
    if (!from.length || sending || drag) return;
    const view = from.at(-1), inverse = snapshot();
    if (view.deps) {
      const ids = Object.keys(view.deps);
      inverse.deps = depsOf(ids);
      if (!await send('dependencies', { ids, deps: view.deps }) || from.at(-1) !== view) return;
    }
    to.push(inverse); from.pop(); cancelAnimationFrame(fitFrame);
    groups = view.groups;
    collapsed.clear(); view.folded.forEach(id => collapsed.add(id)); Object.assign(camera, view.camera);
    for (const [id, p] of layout) Object.assign(p, view.pos[id]);
    paintCards(); drawLinks(); transform(); remember();
  }
  function fold(ids) {
    const before = snapshot(), open = ids.every(id => collapsed.has(id));
    for (const id of ids) open ? collapsed.delete(id) : collapsed.add(id);
    paintCards(); drawLinks(); record(before);
  }
  function autoLayout() {
    const columns = [];
    for (const n of nodes()) {
      const p = layout.get(n.id); (columns[p.depth] ||= []).push(n.id);
    }
    const sizes = columns.map(ids => ids.reduce((sum, id) => sum + height(id) + 36, -36));
    columns.forEach((ids, col) => {
      let y = (Math.max(...sizes) - sizes[col]) / 2;
      for (const id of ids) { Object.assign(layout.get(id), { x: col * (W + 120), y }); y += height(id) + 36; }
    });
  }
  function arrange(switched, animateNew) {
    const saved = switched ? api.canvasViews[project.id] : snapshot();
    const keep = saved && Object.keys(saved.pos).length > 1;
    // Reordering dependencies does not invalidate positions or wire history.
    if (switched || layout.size !== nodes().length || nodes().some(n => !layout.has(n.id))) undo.length = redo.length = 0;
    groups = (saved?.groups || []).map(ids => ids.filter(id => find(id))).filter(ids => ids.length > 1);
    collapsed.clear(); selection.clear(); edge = null; lastClick = null;
    cancelAnimationFrame(fitFrame); popup.hidePopover();
    // Keep live cards mounted: adding a branch must not restart its siblings' animations.
    const previous = new Map(layout); layout.clear();
    if (switched) { previous.clear(); cards.replaceChildren(); links.replaceChildren(); wireGroups.clear(); }
    let arrival = 0;
    for (const n of nodes()) {
      if (saved?.folded.includes(n.id)) collapsed.add(n.id);
      const depth = Math.max(0, ...n.deps.map(id => (layout.get(id)?.depth || 0) + 1));
      const old = previous.get(n.id);
      const item = old || makeCard(n.id);
      item.depth = depth; layout.set(n.id, item);
      if (!old && animateNew) api.enterMotion?.(item.card, arrival++);
      previous.delete(n.id);
    }
    for (const item of previous.values()) item.card.remove();
    autoLayout();
    if (keep || (switched && saved && nodes().length === 1)) {
      Object.assign(camera, saved.camera);
      const placed = [];
      for (const [id, p] of layout) if (saved.pos[id]) { Object.assign(p, saved.pos[id]); placed.push(p); }
      for (const [id, p] of layout) if (!saved.pos[id]) {
        while (placed.some(q => Math.abs(q.x - p.x) < W + 12 && Math.abs(q.y - p.y) < H + 12)) p.y += H + 36;
        placed.push(p);
      }
    } else camera.manual = false;
    // Do not paint the origin (or the previous project's transform) first.
    if (camera.manual) transform(); else fit();
  }
  function curve(x, y, endX, endY) {
    const bend = Math.max(36, Math.min(220, Math.hypot(endX - x, endY - y) * .5));
    return `M${x} ${y}C${x + bend} ${y} ${endX - bend} ${endY} ${endX} ${endY}`;
  }
  function groupSelection(ids) {
    if (ids.length < 2) return;
    const before = snapshot();
    groups = groups.map(g => g.filter(id => !ids.includes(id))).filter(g => g.length > 1);
    groups.push(ids); drawGroups(); record(before);
  }
  function drawGroups() {
    while (groupLayer.childElementCount > groups.length) groupLayer.lastElementChild.remove();
    groups.forEach((ids, i) => {
      let box = groupLayer.children[i];
      if (!box) {
        box = el('div', 'bp-group'); box.dataset.group = String(i);
        box.append(el('span', '', `分组 ${i + 1}`)); groupLayer.append(box);
      }
      const x = Math.min(...ids.map(id => layout.get(id).x)) - 16, y = Math.min(...ids.map(id => layout.get(id).y)) - 32;
      const right = Math.max(...ids.map(id => layout.get(id).x + W)) + 16;
      const bottom = Math.max(...ids.map(id => layout.get(id).y + height(id))) + 12;
      Object.assign(box.style, { left: x + 'px', top: y + 'px', width: right - x + 'px', height: bottom - y + 'px' });
    });
  }
  const wireGroups = new Map();
  function drawLinks(animateNew = false) {
    drawGroups();
    const stale = new Set(wireGroups.keys());
    for (const preview of links.querySelectorAll('.bp-wire')) preview.remove();
    let maxY = null;
    for (const n of nodes()) {
      const b = layout.get(n.id); if (!b) continue;
      if (b.tx !== b.x || b.ty !== b.y) {
        b.tx = b.x; b.ty = b.y;
        b.card.style.transform = `translate3d(${b.x}px,${b.y}px,0)`;
      }
      for (const dep of n.deps) {
        const a = layout.get(dep); if (!a) continue;
        if (drag?.moved && drag.lift === dep && drag.id === n.id) continue;
        const x = a.x + W, y = socketY(dep), end = socketY(n.id);
        const active = edge?.from === dep && edge.to === n.id;
        const s = visual(n), key = `${dep}\0${n.id}`;
        const depNode = find(dep);
        const cls = active ? 'chosen' : s === 'running' ? 'live' : selection.has(n.id) || selection.has(dep) ? 'focus' : depNode?.state === 'done' ? 'passed' : '';
        stale.delete(key);
        let group = wireGroups.get(key);
        if (!group) {
          group = svg('g', { 'data-from': dep, 'data-to': n.id });
          const hit = svg('path', { class: 'bp-hit' }); hit.append(svg('title'));
          group.append(svg('path'), hit, svg('path')); links.append(group); wireGroups.set(key, group);
          if (animateNew) api.enterMotion?.(group, 0, 0);
        }
        if (group.getAttribute('class') !== cls) group.setAttribute('class', cls);
        if (group.dataset.state !== s) group.dataset.state = s;
        let d = curve(x, y, b.x, end);
        if (b.depth > a.depth + 1 || b.x <= x) {
          if (maxY === null) {
            maxY = -Infinity;
            for (const p of layout.values()) if (p.y > maxY) maxY = p.y;
          }
          const lane = maxY + H + 18 + a.depth * 7;
          d = `M${x} ${y} Q${x + 30} ${y} ${x + 30} ${y + 28} V${lane - 18} Q${x + 30} ${lane} ${x + 48} ${lane} H${b.x - 46} Q${b.x - 28} ${lane} ${b.x - 28} ${lane - 18} V${end + 28} Q${b.x - 28} ${end} ${b.x} ${end}`;
        }
        const [line, hit, arrow] = group.children;
        if (line.getAttribute('d') !== d) {
          line.setAttribute('d', d); hit.setAttribute('d', d);
          arrow.setAttribute('d', `M${b.x - 13} ${end - 4}l6 4-6 4`);
        }
        const label = `${depNode.name} → ${n.name}`;
        if (hit.firstElementChild.textContent !== label) hit.firstElementChild.textContent = label;
      }
    }
    for (const key of stale) { wireGroups.get(key).remove(); wireGroups.delete(key); }
    for (const d of drag?.paths || []) links.append(svg('path', { d, class: 'bp-wire' }));
    drawMini();
  }
  function syncCanvasSize() {
    canvasW = canvas.clientWidth; canvasH = canvas.clientHeight;
    return canvasW > 0 && canvasH > 0;
  }
  function transform() {
    const { x, y, z } = camera;
    scene.style.transform = `translate3d(${x}px,${y}px,0) scale(${z})`;
    if (grid) {
      let step = GRID * z;
      while (step < 14) step *= 2;
      while (step > 44) step /= 2;
      const rounded = Math.round(step * 4) / 4;
      if (rounded !== gridStep) {
        gridStep = rounded;
        grid.style.backgroundSize = `${rounded}px ${rounded}px`;
      }
      const ox = ((x - rounded / 2) % rounded + rounded) % rounded;
      const oy = ((y - rounded / 2) % rounded + rounded) % rounded;
      grid.style.transform = `translate3d(${ox}px,${oy}px,0)`;
    }
    updateScale(z); updateMiniViewport();
  }
  function fit() {
    const all = [...layout.values()]; if (!all.length || !syncCanvasSize()) return;
    const left = Math.min(...all.map(p => p.x)), top = Math.min(...all.map(p => p.y)) - (groups.length ? 32 : 0);
    const w = Math.max(...all.map(p => p.x)) + W - left, h = Math.max(...[...layout].map(([id, p]) => p.y + height(id))) - top + 38;
    const cw = canvasW, ch = canvasH - 48;
    const z = Math.max(.1, Math.min(1, (cw - 64) / w, (ch - 32) / h));
    Object.assign(camera, { z, x: (cw - w * z) / 2 - left * z, y: (ch - h * z) / 2 - top * z, manual: false }); transform(); drawMini(); remember(false);
  }
  function fitSoon() { cancelAnimationFrame(fitFrame); fitFrame = requestAnimationFrame(fit); }
  function zoom(value, x = (canvasW || canvas.clientWidth) / 2, y = (canvasH || canvas.clientHeight) / 2, immediate = false) {
    cancelAnimationFrame(fitFrame);
    const z = Math.min(3, Math.max(.1, value)), factor = z / camera.z;
    camera.x = x - (x - camera.x) * factor; camera.y = y - (y - camera.y) * factor; camera.z = z; camera.manual = true; transform(); remember(immediate);
  }
  const updateScale = zoomControls(ui('zoom'), () => camera.z, z => zoom(z, undefined, undefined, true), fit);
  ui('arrange').onclick = () => { const before = snapshot(); autoLayout(); drawLinks(); fit(); record(before); };
  function updateMiniViewport() {
    if (mini.hidden) return;
    if (!miniView || !miniViewport) { drawMini(); return; }
    if (!canvasW && !syncCanvasSize()) return;
    const { k, x, y } = miniView;
    miniViewport.setAttribute('x', x - camera.x / camera.z * k);
    miniViewport.setAttribute('y', y - camera.y / camera.z * k);
    miniViewport.setAttribute('width', canvasW / camera.z * k);
    miniViewport.setAttribute('height', canvasH / camera.z * k);
  }
  function drawMini() {
    const list = [...layout.values()]; mini.hidden = list.length < 2;
    if (mini.hidden || (!canvasW && !syncCanvasSize())) return;
    const svgRoot = mini.firstElementChild;
    const x0 = Math.min(...list.map(p => p.x)), y0 = Math.min(...list.map(p => p.y));
    const w = Math.max(...list.map(p => p.x)) + W - x0, h = Math.max(...list.map(p => p.y)) + H - y0;
    const k = Math.min(152 / w, 88 / h), x = 84 - (x0 + w / 2) * k, y = 52 - (y0 + h / 2) * k;
    miniView = { k, x, y };
    if (!miniViewport) {
      miniViewport = svg('rect', { class: 'vw' });
      svgRoot.append(miniViewport);
    }
    const stale = new Set(miniRects.keys());
    for (const [id, p] of layout) {
      stale.delete(id);
      let r = miniRects.get(id);
      if (!r) {
        r = svg('rect', { rx: 2, class: 'n' });
        svgRoot.insertBefore(r, miniViewport);
        miniRects.set(id, r);
      }
      r.setAttribute('x', x + p.x * k);
      r.setAttribute('y', y + p.y * k);
      r.setAttribute('width', W * k);
      r.setAttribute('height', height(id) * k);
      const st = p.card.dataset.state || 'ready';
      if (r.dataset.state !== st) r.dataset.state = st;
      r.classList.toggle('sel', selection.has(id));
    }
    for (const id of stale) { miniRects.get(id).remove(); miniRects.delete(id); }
    updateMiniViewport();
  }
  function miniGo(e) {
    if (!miniView) return;
    const r = mini.firstElementChild.getBoundingClientRect(), { k, x, y } = miniView;
    const cw = canvasW || canvas.clientWidth, ch = canvasH || canvas.clientHeight;
    camera.x = cw / 2 - ((e.clientX - r.left) * 168 / r.width - x) / k * camera.z;
    camera.y = ch / 2 - ((e.clientY - r.top) * 104 / r.height - y) / k * camera.z;
    camera.manual = true; transform(); remember(false);
  }
  mini.onpointerdown = e => { if (!e.button) { mini.setPointerCapture(e.pointerId); miniGo(e); } };
  mini.onpointermove = e => {
    if (!mini.hasPointerCapture(e.pointerId)) return;
    miniEvent = { clientX: e.clientX, clientY: e.clientY };
    if (miniFrame != null) return;
    miniFrame = requestAnimationFrame(() => { miniFrame = undefined; if (miniEvent) { miniGo(miniEvent); miniEvent = null; } });
  };
  mini.onpointerup = mini.onlostpointercapture = () => {
    if (miniFrame != null) { cancelAnimationFrame(miniFrame); miniFrame = undefined; }
    if (miniEvent) { miniGo(miniEvent); miniEvent = null; }
    flushRemember();
  };
  const worldPoint = e => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - camera.x) / camera.z, y: (e.clientY - r.top - camera.y) / camera.z };
  };
  function select(ids, wire = null) {
    selection.clear(); for (const id of ids) if (find(id)) selection.add(id);
    edge = wire; paintCards(); drawLinks();
  }
  function rename(id) {
    const n = find(id); if (!n || running() || sending) return;
    const input = el('input', 'wk-input'); input.value = n.name; input.maxLength = 36;
    input.setAttribute('aria-label', '节点名称'); renameInput = input;
    const finish = save => {
      if (renameInput !== input) return;
      renameInput = null; input.remove(); const name = input.value.trim();
      if (save && name && name !== n.name) void send('rename', { nodeId: id, name });
    };
    input.onblur = () => finish(true);
    input.onkeydown = e => {
      e.stopPropagation(); if (e.isComposing || !['Escape', 'Enter'].includes(e.key)) return;
      e.preventDefault(); finish(e.key === 'Enter'); canvas.focus({ preventScroll: true });
    };
    layout.get(id).name.parentElement.append(input); input.focus({ preventScroll: true }); input.select();
  }
  function contextMenu(anchor, title, items, searchable = false) {
    const rect = anchor.getBoundingClientRect?.(), x = rect?.left ?? anchor.clientX, y = rect?.bottom ?? anchor.clientY;
    popup.hidePopover(); popup.replaceChildren(el('div', 'bp-caption wk-ellipsis', title));
    popup.setAttribute('aria-label', title);
    for (const [glyph, label, run, key, disabled] of items) {
      const item = action(glyph, label, () => {
        popup.hidePopover(); canvas.focus({ preventScroll: true }); run();
      }, 'wk-btn ghost');
      item.disabled = !!disabled; item.append(el('span', 'wk-ellipsis', label));
      if (key) item.append(el('kbd', '', key));
      popup.append(item);
    }
    if (searchable) {
      const input = el('input', 'wk-input'); input.type = 'search'; input.placeholder = '搜索名称、任务或模型…';
      input.setAttribute('aria-label', input.placeholder); popup.firstElementChild.after(input);
      const rows = [...popup.querySelectorAll('button')];
      const empty = el('div', 'bp-caption', '没有匹配的节点'); empty.hidden = true; popup.append(empty);
      input.oninput = () => {
        const q = input.value.trim().toLowerCase();
        for (const b of rows) b.hidden = !b.textContent.toLowerCase().includes(q) && !b.title.toLowerCase().includes(q);
        empty.hidden = rows.some(b => !b.hidden);
      };
    }
    popup.showPopover();
    popup.style.left = Math.max(8, Math.min(x, innerWidth - popup.offsetWidth - 8)) + 'px';
    popup.style.top = Math.max(8, Math.min(y + 3, innerHeight - popup.offsetHeight - 8)) + 'px';
    popup.querySelector('input,button:enabled')?.focus({ preventScroll: true });
  }
  popup.onkeydown = e => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Escape') { popup.hidePopover(); canvas.focus({ preventScroll: true }); return; }
    const list = [...popup.querySelectorAll('button:enabled:not([hidden])')];
    if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); list[0]?.click(); return; }
    if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault(); if (!list.length) return;
    if (e.target.matches('input')) return (e.key === 'ArrowUp' ? list.at(-1) : list[0]).focus();
    list[(list.indexOf(e.target) + (e.key === 'ArrowUp' ? -1 : 1) + list.length) % list.length]?.focus();
  };
  window.addEventListener('resize', () => popup.hidePopover());

  // Only editable dependencies go into the undo stack. Execution results,
  // permissions and approvals always stay with the host.
  const depsOf = ids => Object.fromEntries(ids.map(id => [id, [...find(id).deps]]));
  async function dependencies(deps) {
    const ids = Object.keys(deps).filter(id => JSON.stringify(deps[id]) !== JSON.stringify(find(id)?.deps));
    if (!ids.length || sending) return;
    if (ids.some(id => !editable(find(id)))) return toast('只能修改未完成的工作节点的前置依赖。', true);
    const before = snapshot(); before.deps = depsOf(ids);
    if (await send('dependencies', { ids, deps })) record(before);
  }
  function connect(from, to) {
    return dependencies({ [to]: [...new Set([...find(to).deps, from])] });
  }
  function wireTargets(d, target) {
    if (!target || target === d.id || target === d.lift) return [];
    if (d.lift || !selection.has(target)) return [target];
    return [...selection].filter(id => id !== d.id);
  }
  function dropWire(d, target, e) {
    const { id, side, lift } = d, targets = wireTargets(d, target);
    if (target && !targets.length) return;
    if (lift) {
      const deps = { [id]: find(id).deps.filter(x => x !== lift) };
      if (target) deps[target] = [...new Set([...find(target).deps, lift])];
      return dependencies(deps);
    }
    if (!target) return nodePicker(e, d);
    if (side === 'in') return dependencies({ [id]: targets });
    const deps = depsOf(targets);
    for (const list of Object.values(deps)) if (!list.includes(id)) list.push(id);
    return dependencies(deps);
  }
  function disconnect({ from, to }) { return dependencies({ [to]: find(to).deps.filter(d => d !== from) }); }
  function nodePicker(anchor, wire) {
    const at = worldPoint(anchor);
    const choices = nodes().filter(n => !wire || (n.id !== wire.id && (wire.side === 'in' ? n.kind !== 'integrate' : editable(n))));
    const items = choices.map(n => ['type-hierarchy', n.name, () => {
      if (wire) return dropWire(wire, n.id, anchor);
      const p = layout.get(n.id); if (!p) return;
      cancelAnimationFrame(fitFrame); camera.manual = true;
      camera.x = canvas.clientWidth / 2 - (p.x + W / 2) * camera.z;
      camera.y = canvas.clientHeight / 2 - (p.y + height(n.id) / 2) * camera.z;
      select([n.id]); transform(); remember();
    }, status[visual(n)]]);
    if (wire?.side !== 'in') items.push(['add', wire ? '新建下游节点' : '添加工作节点', () => addNode(wire?.id, at), '', ui('add').disabled]);
    contextMenu(anchor, wire ? '选择连接目标' : '定位或添加节点', items, true);
    const rows = popup.querySelectorAll('button');
    choices.forEach((n, i) => { rows[i].title = `${n.name} · ${modelOf(n).name || modelOf(n).id}\n${n.task}`; });
  }
  function searchCanvas() {
    const r = canvas.getBoundingClientRect();
    nodePicker({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
  }
  ui('arrange').before(action('search', '搜索节点 (Ctrl+F)', searchCanvas, 'wk-icon-btn'));
  function parents(id, anchor) {
    const n = find(id); if (!editable(n)) return;
    contextMenu(anchor, '前置节点 · 点击切换', nodes().filter(x => x.id !== id && x.kind !== 'integrate').map(x => {
      const linked = n.deps.includes(x.id);
      return [linked ? 'check' : 'add', x.name, () => linked ? disconnect({ from: x.id, to: id }) : connect(x.id, id)];
    }));
  }
  function edgeMenu(wire, anchor) {
    const { from, to } = wire, a = find(from), b = find(to); select([], wire);
    contextMenu(anchor, `${a.name} → ${b.name}`, [
      ['comment', '查看上游', () => inspect(from)], ['comment', '查看下游', () => inspect(to)],
      ['refresh', '反转依赖', () => dependencies({ [from]: [...a.deps, to], [to]: b.deps.filter(d => d !== from) }), '', !editable(a) || !editable(b)],
      ['remove', '断开连线', () => disconnect(wire), 'Del', !editable(b)]
    ]);
  }
  const workOnly = ids => ids.length > 0 && ids.every(id => find(id)?.kind === 'expert');
  const canCopy = ids => !running() && workOnly(ids) && nodes().length + ids.length <= 8;
  const canToggle = ids => !running() && ids.length > 0 && ids.every(id => editable(find(id)) && !find(id).started);
  const canRemove = ids => canToggle(ids) && (!nodes().some(n => n.kind === 'integrate') || nodes().some(n => n.kind === 'expert' && !ids.includes(n.id)));
  function removeNodes(ids) {
    if (!canRemove(ids)) return;
    dialog('移出画布？', `将删除 ${ids.length} 个未执行的工作节点及相关连线，不会删除文件。`, () => send('remove', { ids }));
  }
  // Keep the clipboard local to this blueprint. Only the host can clone the
  // definition, never the execution result, conversation or pending approvals.
  function copySelection(ids) {
    if (!workOnly(ids)) return toast('请选择工作节点进行复制。');
    clip = [...ids]; toast(`已复制 ${ids.length} 个工作节点`);
  }
  async function duplicate(ids, at, detached = false) {
    if (!canCopy(ids)) return;
    const existing = new Set(layout.keys()), originals = nodes().filter(n => ids.includes(n.id)).map(n => layout.get(n.id));
    const dx = at ? at.x - Math.min(...originals.map(p => p.x)) : 24;
    const dy = at ? at.y - Math.min(...originals.map(p => p.y)) : 24;
    if (!await send('duplicate', { ids, detached })) return;
    const copies = nodes().filter(n => !existing.has(n.id));
    if (copies.length !== originals.length) return;
    cancelAnimationFrame(fitFrame); camera.manual = true;
    copies.forEach((n, i) => {
      const p = layout.get(n.id); p.x = Math.round(originals[i].x + dx); p.y = Math.round(originals[i].y + dy);
    });
    select(copies.map(n => n.id)); remember();
  }
  function toggleSkip(ids) {
    if (canToggle(ids)) return send('skip', { ids, skipped: !ids.every(id => find(id).skipped) });
  }
  function nodeMenu(id, anchor) {
    if (!selection.has(id)) select([id]);
    const ids = [...selection], n = find(id), items = [];
    if (ids.length === 1) {
      items.push(['comment', '节点对话', () => inspect(id)], ['go-to-file', '查看文件', () => inspect(id, 'files')],
        ['history', '回放此节点', () => api.showReplay(project.id, id)],
        ['tools', '查看活动', () => inspect(id, 'tools')], ['edit', '重命名', () => rename(id), 'F2', running()],
        ['list-tree', '编辑分工', () => editNode(id), '双击', !editable(n)],
        ['sparkle', '选择模型', () => pickNodeModel(id, layout.get(id).card), '', running() || n.state === 'done'],
        ['add', '添加下游节点', () => addNode(id), '', ui('add').disabled || n.kind === 'integrate'],
        ['type-hierarchy', '管理前置依赖', () => parents(id, layout.get(id).card), '', !editable(n)]);
    }
    if (ids.length > 1) {
      const internal = ids.filter(key => editable(find(key)) && find(key).deps.some(dep => selection.has(dep)));
      items.push(['remove', '断开所选节点之间的连线', () => dependencies(Object.fromEntries(internal.map(key => [key, find(key).deps.filter(dep => !ids.includes(dep))]))), '', !internal.length],
        ['organization', '为所选节点建分组', () => groupSelection(ids), 'Ctrl+G']);
    }
    items.push(['list-tree', ids.every(key => collapsed.has(key)) ? '展开' : '折叠', () => fold(ids), 'Alt+C'],
      ['circle-slash', ids.every(key => find(key).skipped) ? '恢复执行' : '跳过', () => toggleSkip(ids), 'Ctrl+B', !canToggle(ids)],
      ['copy', '复制', () => copySelection(ids), 'Ctrl+C', !workOnly(ids)],
      ['copy', '创建副本', () => duplicate(ids), 'Ctrl+D', !canCopy(ids)],
      ['remove', '移出画布', () => removeNodes(ids), 'Del', !canRemove(ids)]);
    contextMenu(anchor, ids.length === 1 ? n.name : `已选 ${ids.length} 个节点`, items);
  }
  function canvasMenu(e) {
    const at = worldPoint(e);
    contextMenu(e, '画布', [
      ['add', '添加节点', () => addNode(null, at), '', ui('add').disabled],
      ['search', '搜索或添加节点', () => nodePicker(e), '双击'],
      ...(clip ? [
        ['copy', '粘贴节点', () => duplicate(clip, at, true), 'Ctrl+V', !canCopy(clip)],
        ['copy', '粘贴（含连线）', () => duplicate(clip, at), 'Ctrl+Shift+V', !canCopy(clip)]
      ] : []),
      ['list-tree', '自动排列', () => ui('arrange').click()], ['screen-full', '适应画布', fit, '.'],
      ['check', '全选', () => select(layout.keys()), 'Ctrl+A'],
      ['arrow-left', '撤销画布操作', () => restore(undo, redo), 'Ctrl+Z', !undo.length],
      ['arrow-right', '重做画布操作', () => restore(redo, undo), 'Ctrl+Y', !redo.length]
    ]);
  }
  canvas.oncontextmenu = e => {
    if (e.target.closest('input,.rg-float,#bp-context')) return;
    e.preventDefault(); e.stopPropagation(); if (drag) return;
    const group = e.target.closest('.bp-group');
    if (group) {
      const ids = groups[Number(group.dataset.group)]; select(ids);
      return contextMenu(e, '分组', [
        ['list-tree', '折叠 / 展开分组节点', () => fold(ids), 'Alt+C'],
        ['remove', '解散分组，保留节点', () => { const before = snapshot(); groups = groups.filter(g => g !== ids); drawGroups(); record(before); }]
      ]);
    }
    const id = e.target.closest('.bp-card')?.dataset.id, wire = edgeOf(e.target);
    if (id) nodeMenu(id, e); else if (wire) edgeMenu(wire, e); else canvasMenu(e);
  };
  function selectionBar() {
    const bar = ui('selection'), ids = [...selection], id = ids[0];
    bar.hidden = !edge && !id; if (bar.hidden) { bar.dataset.key = ''; return; }
    const key = JSON.stringify([ids, edge, running(), find(id)?.name, find(id)?.state, collapsed.has(id)]);
    if (bar.dataset.key === key) return;
    bar.dataset.key = key; bar.replaceChildren();
    const tool = (glyph, label, run) => bar.append(action(glyph, label, run, 'wk-icon-btn sm'));
    if (edge) {
      bar.append(el('span', 'wk-ellipsis', `${find(edge.from).name} → ${find(edge.to).name}`));
      if (editable(find(edge.to))) tool('remove', '断开连线', () => disconnect(edge));
    } else {
      bar.append(el('span', 'wk-ellipsis', ids.length === 1 ? find(id).name : `已选 ${ids.length} 个节点`));
      if (ids.length === 1) {
        tool('comment', '节点对话', () => inspect(id));
        if (editable(find(id))) tool('edit', '编辑分工', () => editNode(id));
      }
      tool('chevron-down', '节点操作', e => nodeMenu(id, e.currentTarget));
    }
    tool('close', '取消选择', () => select([]));
  }
  function clearGesture() {
    spaceDown = false; lastClick = null;
    if (wheelFrame != null) { cancelAnimationFrame(wheelFrame); wheelFrame = undefined; wheelState = null; }
    if (miniFrame != null) { cancelAnimationFrame(miniFrame); miniFrame = undefined; miniEvent = null; }
    endDrag(true); popup.hidePopover();
  }
  canvas.onkeydown = e => {
    if (e.isComposing || e.defaultPrevented || e.target.closest('input,textarea,[contenteditable=true]')) return;
    const ctrl = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), ids = [...selection];
    const id = e.target.closest('.bp-card')?.dataset.id || (ids.length === 1 && ids[0]);
    if (key === 'escape') { if (drag) endDrag(true); else if (ids.length || edge) select([]); else inspect(null); }
    else if (drag) return;
    else if (e.code === 'Space' && !e.target.closest('button')) spaceDown = true;
    else if (key === '.' && !ctrl) fit();
    else if (ctrl && key === 'a') select(layout.keys());
    else if (ctrl && key === 'f') searchCanvas();
    else if (ctrl && key === 'c' && ids.length) copySelection(ids);
    else if (ctrl && key === 'v' && clip) { if (!e.repeat) void duplicate(clip, cursor && worldPoint(cursor), !e.shiftKey); }
    else if (ctrl && key === 'g' && ids.length > 1) { if (!e.repeat) groupSelection(ids); }
    else if (ctrl && key === 'z' && !e.shiftKey) restore(undo, redo);
    else if (ctrl && (key === 'y' || (key === 'z' && e.shiftKey))) restore(redo, undo);
    else if (ctrl && key === 'd' && ids.length) { if (!e.repeat) void duplicate(ids); }
    else if (ctrl && key === 'b' && ids.length) { if (!e.repeat) void toggleSkip(ids); }
    else if (e.altKey && key === 'c' && ids.length) { if (!e.repeat) fold(ids); }
    else if (key === 'f2' && id) rename(id);
    else if (key === 'enter' && id && !e.target.closest('button')) editNode(id);
    else if (key === 'delete' || key === 'backspace') {
      if (!e.repeat) { if (edge && editable(find(edge.to))) void disconnect(edge); else if (!edge) removeNodes(ids); }
    } else return;
    e.preventDefault(); e.stopPropagation();
  };
  window.addEventListener('keyup', e => { if (e.code === 'Space') spaceDown = false; });
  window.addEventListener('blur', clearGesture);
  const edgeOf = target => {
    const g = target.closest('g[data-from]'); return g && { from: g.dataset.from, to: g.dataset.to };
  };
  canvas.onwheel = e => {
    if (popup.contains(e.target)) return;
    e.preventDefault(); if (drag) return;
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    const pan = e.shiftKey && !e.ctrlKey && !e.metaKey;
    if (wheelState && wheelState.pan === pan) {
      wheelState.dy += dy; wheelState.dx += e.deltaX;
      wheelState.clientX = e.clientX; wheelState.clientY = e.clientY;
      wheelState.ctrl = wheelState.ctrl || e.ctrlKey;
    } else {
      wheelState = { pan, dy, dx: e.deltaX, clientX: e.clientX, clientY: e.clientY, ctrl: e.ctrlKey };
    }
    if (wheelFrame != null) return;
    wheelFrame = requestAnimationFrame(() => {
      wheelFrame = undefined;
      const w = wheelState; wheelState = null;
      if (!w || drag) return;
      if (w.pan) { camera.x -= w.dy || w.dx; camera.manual = true; transform(); remember(false); return; }
      const rect = canvas.getBoundingClientRect();
      zoom(camera.z * Math.exp(-w.dy * (w.ctrl && Math.abs(w.dy) < 40 ? .01 : .0015)), w.clientX - rect.left, w.clientY - rect.top, false);
    });
  };
  canvas.onpointerdown = e => {
    if (drag || e.button > 1 || e.target.closest('.rg-float,#bp-context,input')) return;
    const pan = spaceDown || e.button === 1, card = e.target.closest('.bp-card');
    const side = !pan && e.target.closest('.bp-port')?.dataset.side;
    if (!pan && !side && e.target.closest('button')) return;
    if (side && (running() || e.target.closest('button').disabled)) return;
    e.preventDefault(); canvas.focus({ preventScroll: true });
    const group = !pan && e.target.closest('.bp-group');
    const members = group && groups[Number(group.dataset.group)];
    if (members) select(members);
    const id = !pan && (members?.[0] || card?.dataset.id), line = !pan && edgeOf(e.target);
    if (line) { select([], line); return; }
    const multi = e.ctrlKey || e.metaKey, box = !pan && !id && (multi || e.shiftKey);
    const lift = side === 'in' && (edge?.to === id ? edge.from : find(id).deps.at(-1));
    drag = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, before: snapshot(), side, box, multi, pan, lift, group,
      title: !!e.target.closest('.bp-head'), ids: selection.has(id) ? [...selection] : [id], prior: e.shiftKey ? [...selection] : [] };
    canvas.setPointerCapture(e.pointerId);
  };
  function applyDragMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true; lastClick = null;
    const { id, side, before } = drag;
    if (side) {
      const p = worldPoint(e), anchor = drag.lift || id, a = layout.get(anchor), y = socketY(anchor);
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.bp-card')?.dataset.id;
      const targets = wireTargets(drag, target);
      drag.paths = (targets.length ? targets : [null]).map(key => {
        const b = layout.get(key), end = b ? socketY(key) : p.y;
        return side === 'out' || drag.lift ? curve(a.x + W, y, b ? b.x : p.x, end) : curve(b ? b.x + W : p.x, end, a.x, y);
      });
      for (const [key, item] of layout) item.card.classList.toggle('target', targets.includes(key));
      drawLinks(); return;
    }
    if (drag.box) {
      const r = canvas.getBoundingClientRect(), x = Math.min(drag.x, e.clientX), y = Math.min(drag.y, e.clientY);
      const w = Math.abs(dx), h = Math.abs(dy); marquee.hidden = false;
      Object.assign(marquee.style, { left: x - r.left + 'px', top: y - r.top + 'px', width: w + 'px', height: h + 'px' });
      const hits = new Set(drag.prior);
      for (const [key, p] of layout) {
        const b = p.card.getBoundingClientRect();
        if (b.right >= x && b.bottom >= y && b.left <= x + w && b.top <= y + h) hits.add(key);
      }
      if (hits.size !== selection.size || [...hits].some(k => !selection.has(k))) select([...hits]);
      return;
    }
    camera.manual = true; cancelAnimationFrame(fitFrame);
    if (!id) { camera.x = before.camera.x + dx; camera.y = before.camera.y + dy; transform(); return; }
    if (!selection.has(id)) select([id]);
    const snap = e.shiftKey ? v => Math.round(v / GRID) * GRID : Math.round;
    for (const key of drag.ids) {
      const p = layout.get(key), orig = before.pos[key]; p.x = snap(orig.x + dx / camera.z); p.y = snap(orig.y + dy / camera.z);
    }
    drawLinks();
  }
  canvas.onpointermove = e => {
    cursor = { clientX: e.clientX, clientY: e.clientY };
    if (!drag || drag.pointer !== e.pointerId) return;
    dragEvent = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey };
    if (dragFrame != null) return;
    dragFrame = requestAnimationFrame(() => {
      dragFrame = undefined;
      const ev = dragEvent; dragEvent = null;
      if (ev) applyDragMove(ev);
    });
  };
  function endDrag(cancel) {
    if (dragFrame != null) { cancelAnimationFrame(dragFrame); dragFrame = undefined; }
    if (!cancel && dragEvent) { const ev = dragEvent; dragEvent = null; applyDragMove(ev); }
    else dragEvent = null;
    const d = drag; if (!d) return; drag = null; marquee.hidden = true;
    if (canvas.hasPointerCapture(d.pointer)) canvas.releasePointerCapture(d.pointer);
    if (cancel && d.moved && !d.side && !d.box) {
      Object.assign(camera, d.before.camera); for (const [id, p] of layout) Object.assign(p, d.before.pos[id]); transform();
    }
    for (const p of layout.values()) p.card.classList.remove('target');
    if (d.moved && (d.id || d.side || cancel)) drawLinks();
    return d;
  }
  canvas.onpointerup = e => {
    if (drag?.pointer !== e.pointerId) return;
    const d = endDrag(false), { id, side } = d;
    if (side) {
      const p = layout.get(id);
      if (!d.moved) return side === 'out' ? addNode(id) : parents(id, p.input);
      const target = document.elementFromPoint(e.clientX, e.clientY);
      if (!canvas.contains(target) || target.closest('.rg-float')) return;
      const other = target.closest('.bp-card')?.dataset.id;
      void dropWire(d, other, e);
      return;
    }
    if (d.moved) { if (id) record(d.before); else if (!d.box) remember(); return; }
    if (d.pan || d.group) return;
    const now = performance.now();
    if (!d.multi && lastClick && lastClick.id === id && lastClick.title === d.title && now - lastClick.at < 450 && Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) < 7) {
      lastClick = null; if (!id) nodePicker(e); else if (d.title) rename(id); else editNode(id); return;
    }
    lastClick = { id, title: d.title, at: now, x: e.clientX, y: e.clientY };
    if (!id) { select([]); return; }
    if (d.multi) select(selection.has(id) ? [...selection].filter(k => k !== id) : [...selection, id]);
    else select(selection.has(id) && selection.size === 1 ? [] : [id]);
  };
  canvas.onlostpointercapture = e => { if (drag?.pointer === e.pointerId) endDrag(true); };
  canvas.onpointercancel = canvas.onlostpointercapture;
  canvas.onmousedown = e => { if (e.button === 1) e.preventDefault(); };
  new ResizeObserver(() => {
    syncCanvasSize();
    if (camera.manual) { updateMiniViewport(); return; }
    cancelAnimationFrame(fitFrame);
    fit();
  }).observe(canvas);

  function inspect(id, page = 'chat') {
    if (selected !== id) { selected = id; tab = 'chat'; lastLog = null; }
    tab = page; select(id ? [id] : []); detail();
    if (id && matchMedia('(max-width: 780px)').matches) ui('close').focus({ preventScroll: true });
  }
  for (const b of ui('detail').querySelectorAll('[data-tab]')) b.onclick = () => { tab = b.dataset.tab; detail(); };
  // Keep rendered history (including expanded code blocks) in place when a
  // stream or an unrelated node changes. Only the live tail needs replacing.
  const detailLog = ui('log');
  let historyKey, followChat = true;
  // Keep the user's scroll intent across viewport changes (input, questions)
  // and late Markdown reflow. Never scroll the surrounding canvas or page.
  detailLog.addEventListener('scroll', () => {
    if (tab !== 'chat' || !detailLog.clientHeight) return;
    followChat = detailLog.scrollHeight - detailLog.clientHeight - detailLog.scrollTop <= 8;
  }, { passive: true });
  function followLatest() {
    if (tab === 'chat' && followChat && detailLog.clientHeight) detailLog.scrollTop = detailLog.scrollHeight;
  }
  const chatSize = new ResizeObserver(followLatest);
  chatSize.observe(detailLog);
  function historySignature(n) {
    const deps = n.deps.map(id => find(id)?.name || '').join('\x1f');
    const msgs = n.messages.map(m => `${m.role}:${m.content.length}:${m.content.slice(0, 24)}:${m.content.slice(-24)}`).join('\x1e');
    return `${n.name}\x1d${n.task}\x1d${deps}\x1d${n.messages.length}\x1d${msgs}`;
  }
  function chatHistory(n) {
    const history = el('div', 'bp-history-log');
    const brief = el('div', 'bp-task-brief');
    brief.append(el('span', 'bp-task-label', n.kind === 'expert' || n.kind === 'integrate' ? '节点任务' : '蓝图目标'));
    brief.append(el('p', 'bp-text', n.kind === 'expert' || n.kind === 'integrate' ? n.task : project.goal));
    if (n.deps.length) {
      const deps = el('div', 'bp-deps');
      for (const id of n.deps) {
        const dep = find(id); if (!dep) continue;
        const parent = button(dep.name, () => inspect(id), 'wk-btn ghost sm bp-parent');
        parent.prepend(icon('arrow-left')); parent.title = '前置节点：' + dep.name; deps.append(parent);
      }
      if (deps.childElementCount) brief.append(deps);
    }
    history.append(brief);
    for (const m of n.messages) {
      const roleClass = m.role === 'user' ? ' is-user' : m.role === 'partial' ? ' is-partial' : ' is-assistant';
      const bubble = el('div', 'bp-message' + roleClass), head = el('div', 'wk-row');
      const copyButton = button('', () => copy(m.content), 'wk-icon-btn sm');
      copyButton.title = '复制'; copyButton.setAttribute('aria-label', '复制'); copyButton.append(icon('copy'));
      head.append(el('span', 'bp-msg-role wk-ellipsis wk-flex1', m.role === 'user' ? '你' : m.role === 'partial' ? '中断前' : n.name), copyButton);
      bubble.append(head, m.role === 'assistant' ? markdown(m.content) : el('p', 'bp-text', m.content));
      history.append(bubble);
    }
    return history;
  }
  function detail() {
    const n = find(selected); ui('detail').hidden = !n;
    if (!n) { syncInput(); return; }
    ui('name').dataset.state = visual(n);
    set('name', `${n.name} · ${status[visual(n)]}`);
    ui('watch-node').onclick = () => api.showReplay(project.id, n.id);
    const activeTab = ui(tab + '-tab'); selectTab(activeTab);
    ui('file-count').hidden = !n.files.length; set('file-count', String(n.files.length));
    const log = detailLog, key = n.id + tab;
    const scroll = key === lastLog ? log.scrollTop : 0;
    if (key !== lastLog) followChat = true;
    log.setAttribute('aria-labelledby', activeTab.id);
    if (tab === 'chat') {
      const signature = historySignature(n);
      if (key !== lastLog || signature !== historyKey) {
        const before = key === lastLog ? log.querySelectorAll('.bp-history-log > .bp-message').length : n.messages.length;
        const history = chatHistory(n);
        if (log.firstElementChild) chatSize.unobserve(log.firstElementChild);
        log.replaceChildren(history); historyKey = signature;
        chatSize.observe(history);
        if (followChat && n.messages.length > before) api.enterMotion?.(history.lastElementChild, 0, 3);
      }
      // Update live stream / error tail in place without rebuilding the DOM on every chunk.
      const streamText = n.stream && n.kind !== 'plan' ? n.stream : (busy(n) && !pending(n) ? (n.tools.at(-1)?.name || (n.kind === 'plan' ? '正在规划…' : '等待回复…')) : '');
      const streamCls = n.stream && n.kind !== 'plan' ? 'bp-text bp-stream' : 'bp-stream wk-muted';
      let errEl = log.querySelector(':scope > .bp-error');
      let streamEl = log.querySelector(':scope > .bp-stream');
      if (streamText) {
        if (!streamEl) { streamEl = el('p', streamCls, streamText); if (errEl) errEl.before(streamEl); else log.append(streamEl); }
        else {
          if (streamEl.className !== streamCls) streamEl.className = streamCls;
          if (streamEl.textContent !== streamText) streamEl.textContent = streamText;
        }
      } else if (streamEl) streamEl.remove();
      if (n.error) {
        if (!errEl) { errEl = el('p', 'bp-text bp-error', n.error); log.append(errEl); }
        else if (errEl.textContent !== n.error) errEl.textContent = n.error;
      } else if (errEl) errEl.remove();
    } else {
      const content = document.createDocumentFragment();
      if (tab === 'files') {
        for (const f of n.files) {
          const file = button('', () => openFile(f.path), 'fr'); file.title = f.path;
          file.append(icon('file'), el('span', 'wk-ellipsis wk-flex1', f.relPath), el('span', 'wk-muted wk-xs', f.action)); content.append(file);
        }
        if (!n.files.length) content.append(el('p', 'wk-muted', '暂无文件'));
      } else {
        content.append(el('span', 'wk-muted wk-small', `${modelOf(n).name || modelOf(n).id} · ${permissionLabel(n)}`));
        if (n.usage) content.append(el('p', '', `输入 ${n.usage.input ?? '—'} · 输出 ${n.usage.output ?? '—'} tokens`));
        for (const t of n.tools) content.append(el('p', t.error ? 'bp-error' : 'bp-tool', `${t.error ? '异常' : t.running ? '执行中' : '已返回'} · ${t.name}  ${dur(t.ms)}`));
        if (n.card) {
          content.append(el('b', '', n.card.title || '任务进度'));
          if (n.card.todos?.length) content.append(taskProgress(n.card.todos).box);
        }
        if (!n.tools.length && !n.card) content.append(el('p', 'wk-muted', '暂无活动'));
      }
      if (log.firstElementChild) chatSize.unobserve(log.firstElementChild);
      log.replaceChildren(content);
    }
    lastLog = key;
    renderRequest(pending(n));
    const reviewing = project.review && n.kind !== 'plan';
    ui('reset').disabled = running() || reviewing; ui('edit').hidden = n.kind !== 'expert' || n.state === 'done'; ui('edit').disabled = running();
    ui('send').disabled = !!n.skipped || n.state === 'stopping' || (!busy(n) && (running() || !ready(n) || reviewing || !state.rootAvailable));
    ui('note-slot').hidden = tab !== 'chat' || busy(n) || ui('send').disabled;
    ui('send').hidden = n.state === 'done' && !ui('send').disabled;
    ui('steer-actions').hidden = ui('send').hidden;
    ui('steer').hidden = ui('note-slot').hidden && ui('steer-actions').hidden;
    set('send', n.skipped ? '已跳过' : busy(n) ? '暂停节点' : reviewing ? '待确认分工' : !ready(n) ? '等待依赖' : n.state === 'error' ? '重试' : n.state === 'done' ? '发送' : '执行节点');
    syncInput();
    // Measure only after the composer and any pending request occupy their final space.
    if (tab === 'chat' && followChat) followLatest();
    else log.scrollTop = scroll;
  }
  // One optional choice plus free text, as expected by the blueprint broker.
  function questionField(item) {
    const field = el('div', 'wk-field'), list = el('div', 'wk-list');
    field.setAttribute('role', 'group'); field.setAttribute('aria-label', item.question);
    field.append(el('b', '', item.question));
    if (item.recommendation) field.append(el('span', 'wk-field-hint', item.recommendation));
    let choice = '';
    for (const opt of item.options) {
      const row = button('', () => {
        choice = choice === opt.id ? '' : opt.id;
        for (const child of list.children) pressed(child, child === row && choice !== '');
      }, 'wk-list-item');
      pressed(row, false);
      const text = el('span', 'wk-grow');
      text.append(el('span', '', opt.label));
      if (opt.description) text.append(el('span', 'wk-field-hint', opt.description));
      row.append(icon('check'), text);
      if (opt.recommended || item.recommended_option_id === opt.id) row.append(el('span', 'wk-badge', '推荐'));
      list.append(row);
    }
    if (list.childElementCount) field.append(list);
    const answer = el('textarea', 'wk-textarea'); answer.placeholder = '自定义回复'; answer.maxLength = 2000;
    answer.setAttribute('aria-label', item.question + ' · 自定义回复');
    if (item.allow_custom) field.append(answer);
    ui('interact').append(field);
    return () => ({ choice, custom: answer.value });
  }
  // Never rebuild a question while another node streams: preserve typed replies.
  function renderRequest(q) {
    const box = ui('interact'); box.hidden = !q;
    if (lastRequest === q?.id) return;
    lastRequest = q?.id; box.replaceChildren(); if (!q) return;
    const respond = data => send('respond', { request: q.id, ...data });
    const actions = el('div', 'wk-row');
    if (q.kind === 'confirm') {
      box.append(el('b', '', q.title), el('p', '', q.detail));
      if (q.dangerReason) box.append(el('p', 'bp-error', q.dangerReason));
      actions.append(button('拒绝', () => respond({ decision: 'deny' })), button('仅允许本次', () => respond({ decision: 'allow_once' }), 'wk-btn primary'));
    } else {
      const inputs = q.questions.map(questionField);
      actions.append(button('提交回答', () => respond({ answers: inputs.map(get => get()) }), 'wk-btn primary'));
    }
    box.append(actions);
  }
  function dialog(title, description, action, edit) {
    set('heading', title); set('desc', description); modalAction = action;
    ui('fields').hidden = !edit; ui('role').value = edit?.name || ''; ui('task').value = edit?.task || '';
    ui('ro').checked = edit?.readOnly !== false; syncReadOnly();
    for (const id of ['role', 'task']) ui(id).removeAttribute('aria-invalid');
    ui('desc').classList.remove('bp-error');
    ui('dialog').showModal();
    ui(edit ? 'role' : 'dismiss').focus();
  }
  ui('form').onsubmit = async e => {
    e.preventDefault();
    if (!ui('fields').hidden) {
      const missing = ['role', 'task'].map(ui).filter(input => !input.value.trim());
      if (missing.length) {
        for (const input of missing) input.setAttribute('aria-invalid', 'true');
        set('desc', '请填写岗位名称和任务。'); ui('desc').classList.add('bp-error'); missing[0].focus(); return;
      }
    }
    ui('dialog').close(); await modalAction({ name: ui('role').value, task: ui('task').value, readOnly: ui('ro').checked });
  };
  ui('fields').oninput = e => e.target.removeAttribute('aria-invalid');
  ui('dialog-close').onclick = ui('dismiss').onclick = () => ui('dialog').close();
  function addNode(parent, at) {
    if (ui('add').disabled || sending) return;
    const n = find(parent) || nodes()[0], existing = new Set(layout.keys());
    dialog('添加节点', n.kind === 'integrate' ? '作为独立分支加入集成。' : `在「${n.name}」完成后执行。`, async fields => {
      if (!await send('add', { ...fields, nodeId: n.id })) return;
      const added = nodes().find(x => !existing.has(x.id)); if (!added) return;
      const p = layout.get(added.id);
      if (at) {
        cancelAnimationFrame(fitFrame); camera.manual = true;
        p.x = Math.round(at.x - W / 2); p.y = Math.round(at.y - TITLE / 2);
      }
      select([added.id]); remember();
    }, {});
  }
  ui('add').onclick = () => addNode(selection.size === 1 ? [...selection][0] : null);
  function editNode(id) {
    const n = find(id); if (!editable(n)) return inspect(id);
    dialog('编辑分工', '', fields => send('edit', { ...fields, nodeId: id }), n);
  }
  ui('edit').onclick = () => editNode(selected);
  ui('reset').onclick = () => dialog('重置节点？', find(selected).kind === 'plan' ? '将清除本次分工和后续节点记录，不撤销文件。' : '将清空当前节点记录，下游需要重新执行。已改动的文件不会被撤销。', () => send('reset', { nodeId: selected }));
  ui('steer').onsubmit = e => {
    e.preventDefault(); const n = find(selected); if (!n || ui('send').disabled) return;
    if (busy(n)) return void send('pause', { nodeId: n.id });
    if (n.state === 'done') return;
    if (tab !== 'chat') return inspect(n.id);
    void call('blueprint', { op: 'submitNode', id: project.id, nodeId: n.id }).catch(err => toast(err.message, true));
  };

  function show() {
    const home = !project || creating;
    if (state) updateTab(home ? '' : projectState());
    ui('home').hidden = !home; ui('project').hidden = home; ui('new').hidden = home; ui('back').hidden = !project;
    const label = home ? '最近的蓝图' : fmt(project.goal);
    set('recent-label', label); ui('recent').title = label;
    ui('recent').setAttribute('aria-label', home ? label : `切换蓝图：${label}`);
    syncInput();
    if (!home && !camera.manual) fitSoon();
  }
  function receive(data) {
    if (!data || (state && data.revision < state.revision)) return;
    const initial = !state;
    if (initial) {
      ui('goal-slot').replaceChildren();
      ui('goal-slot').setAttribute('aria-busy', 'true');
    }
    const key = JSON.stringify(data.current?.nodes.map(n => [n.id, n.deps]));
    if (project?.id !== data.current?.id || clip?.some(id => !data.current?.nodes.some(n => n.id === id))) clip = cursor = null;
    if (graphKey !== key) {
      clearGesture(); const input = renameInput; renameInput = null; input?.remove();
    }
    const switched = project?.id !== data.current?.id;
    // A freshly submitted first node is new too; never animate restored projects.
    const firstRun = switched && !initial && data.current?.nodes.some(busy) && !state.recent.some(r => r.id === data.current.id);
    state = data; project = data.current;
    nodeMap = new Map((project?.nodes || []).map(n => [n.id, n]));
    api.onProjectChange();
    if (switched) { ui('dialog').close(); creating = false; selected = null; tab = 'chat'; lastLog = null; }
    ui('recent').hidden = !project; ui('recent').disabled = ui('new').disabled = running();
    const phase = project ? projectState() : '';
    updateTab(creating ? '' : phase);
    ui('alert').hidden = !data.pending.length;
    if (data.pending.length) set('alert', `${data.pending.every(q => q.kind === 'confirm') ? '待审批' : data.pending.every(q => q.kind === 'question') ? '待回答' : '待处理'} ${data.pending.length}`);
    syncReadOnly();
    updateCreate();
    if (switched || !project) show();
    if (!project) {
      if (initial) syncInput(true);
      return;
    }
    const expandedGraph = (firstRun || (!switched && key !== graphKey)) && !creating && !ui('app').hidden;
    if (switched || key !== graphKey) {
      graphKey = key; arrange(switched, expandedGraph);
      if (!find(selected)) { selected = null; tab = 'chat'; }
    }
    if (data.pending.length && !selected && !creating && data.pending[0].id !== lastRequest) {
      selected = data.pending[0].channel; tab = 'chat';
    }
    const done = nodes().filter(n => n.state === 'done').length, skipped = nodes().filter(n => n.skipped).length;
    set('title', fmt(project.goal)); ui('title').title = project.goal;
    if (summaryState.dataset.state !== phase) {
      summaryState.dataset.state = phase; summaryState.textContent = status[phase];
    }
    const info = ` · ${done}/${nodes().length - skipped} 完成${skipped ? ` · 跳过 ${skipped}` : ''} · ${project.model.name || project.model.id} · ${project.root}`;
    if (summaryInfo.textContent !== info) summaryInfo.textContent = info;
    ui('info').title = [project.root, project.personaName, ...(project.attachments || []).map(a => a.name)].filter(Boolean).join('\n');
    const blocked = nodes().find(n => n.state === 'error');
    const hint = data.storageError || (!data.rootAvailable ? '请切回原目录后继续。' : project.review ? '请核对任务和读写权限。' : blocked ? `${blocked.name} 失败，请打开节点重试。` : nodes().some(n => n.state === 'paused') ? '已暂停。继续会重新请求模型，保留已有改动。' : '');
    set('hint', hint); ui('hint').hidden = !hint;
    ui('add').disabled = running() || nodes().length >= 8 || (nodes()[0].kind === 'plan' && nodes()[0].state !== 'done');
    const complete = done + skipped === nodes().length;
    ui('run').disabled = !running() && (complete || !!blocked || !data.rootAvailable);
    ui('run').hidden = complete;
    set('run', running() ? '暂停全部' : project.review ? '确认分工并执行' : '继续执行');
    paintCards(); drawLinks(expandedGraph); detail();
    // An existing graph has no home editor to wait for.
    ui('app').removeAttribute('aria-busy');
  }
  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      const data = state ? await call('blueprint', { op: 'state' }) : await api.openBlueprint();
      if (!data) throw new Error('未能读取蓝图');
      receive(data);
    } catch (err) {
      if (!state) {
        ui('app').removeAttribute('aria-busy');
        ui('goal-slot').removeAttribute('aria-busy');
        const retry = el('button', 'wk-btn ghost', '未能加载蓝图，点击重试');
        retry.type = 'button';
        ui('goal-slot').replaceChildren(retry);
      }
      toast(err.message, true);
    } finally { refreshing = false; }
  }
  function hide() {
    if (persistTimer) flushRemember();
    clearGesture();
    popup.hidePopover();
    clearTimeout(retryTimer);
    retryKey = undefined;
    cancelAnimationFrame(inputFrame); inputFrame = undefined;
    if (lastInput !== undefined) {
      lastInput = undefined;
      void call('blueprint', { op: 'input' }).catch(() => {});
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hide();
    else { syncInput(true); void refresh(); }
  });
  void refresh();
  updateCreate();
  ui('watch').onclick = () => api.showReplay(project.id);
  function returnToNode(projectId, id) {
    if (project?.id !== projectId || !find(id)) return;
    creating = false; showCanvas(); inspect(id);
  }
  return { show, hide, receive, returnToNode, replayState: () => state, activeProject: () => !creating && project?.id };
};
