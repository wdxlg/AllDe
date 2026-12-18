// The host owns execution and approvals. Only completed replies use the
// shared Markdown renderer; streams and tool output stay plain text.
window.mountBlueprint = function (api) {
  'use strict';
  const { $, el, svg, icon, call, toast, openFile, copy, dur, showCanvas, selectTab, zoomControls, taskProgress, markdown, pickHistory } = api;
  const ui = id => $('bp-' + id);
  const canvas = ui('canvas'), scene = ui('scene'), cards = ui('cards'), links = ui('links');
  const status = { ready: '待执行', running: '执行中', stopping: '暂停中', done: '已完成', paused: '已暂停', error: '失败', wait: '等待依赖', ask: '待处理', skipped: '已跳过' };
  const followChat = { key: 'follow', label: '跟随 Chat', description: '创建时使用 Chat 最近一次请求的模型' };
  let state, project, selected, mode = 'plan', tab = 'chat', creating = false, sending = false;
  let graphKey, fitFrame, drag, modalAction, lastRequest, lastLog, modelRef, picking = false;
  const layout = new Map(), drafts = new Map();
  const camera = { x: 0, y: 0, z: 1, manual: false };
  // Match the collaboration canvas: 28px title, 22px grid and first socket at 43px.
  const W = 224, H = 146, GRID = 22, TITLE = 28;
  const selection = new Set(), collapsed = new Set(), undo = [], redo = [];
  const groupLayer = el('div', 'bp-groups'); scene.prepend(groupLayer);
  let groups = [], clip, cursor;
  const popup = ui('context'), marquee = ui('marquee'), mini = ui('mini');
  let edge, spaceDown = false, lastClick, miniView, renameInput;
  scene.style.setProperty('--node-width', `${W}px`);
  scene.style.setProperty('--node-height', `${H}px`);
  const nodes = () => project?.nodes || [];
  const find = id => nodes().find(n => n.id === id);
  const busy = n => ['running', 'stopping'].includes(n.state);
  const running = () => nodes().some(busy);
  const pending = n => state.pending.find(q => q.channel === n.id);
  const ready = n => n.deps.every(id => find(id)?.skipped ? ready(find(id)) : find(id)?.state === 'done');
  const readOnly = n => state.permission === 'readonly' || project.readOnly || n.readOnly;
  const visual = n => n.skipped ? 'skipped' : pending(n) ? 'ask' : n.state === 'ready' && !ready(n) ? 'wait' : n.state;
  const button = (label, fn, cls = 'wk-btn') => { const b = el('button', cls, label); b.type = 'button'; b.onclick = fn; return b; };
  const set = (id, value) => { if (ui(id).textContent !== value) ui(id).textContent = value; };
  const pressed = (b, yes) => b.setAttribute('aria-pressed', String(yes));
  const fmt = s => String(s || '').replace(/\s+/g, ' ').trim();
  const hotkey = e => {
    if (!e.isComposing && (e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); e.target.form?.requestSubmit(); }
  };
  const menu = ui('menu'), goalBox = ui('goal'), uploads = [];
  let options, directory, personaId, manualRead = false;
  let recording = false, dictating = false, loadingFiles = false, menuButton, voiceGeneration = 0;
  const locked = () => directory?.readOnly || manualRead;
  const personaName = id => options?.personas.library.find(p => p.id === id)?.name;
  function updateCreate() {
    const busy = sending || picking || loadingFiles;
    ui('begin').disabled = !state || !directory || running() || busy || recording || dictating || !goalBox.value.trim();
    ui('model').disabled = sending;
    ui('attach').disabled = busy;
    ui('voice').disabled = busy || dictating;
    ui('back').disabled = recording || dictating || sending;
    ui('recent').disabled = recording || dictating || sending || running();
    for (const b of ui('settings').querySelectorAll('button')) b.disabled = busy || !options;
  }
  // Forced read-only is a floor, not a second source of user preferences.
  function syncReadOnly() {
    const input = ui('ro');
    const reason = state.permission === 'readonly' ? '当前目录只读' : project?.readOnly ? '蓝图已设为只读' : '';
    input.disabled = !!reason;
    if (reason) input.checked = true;
    input.parentElement.title = reason || '仅此节点只读';
    input.setAttribute('aria-description', input.parentElement.title);
  }
  function paintSettings() {
    set('folder', directory?.label || '选择目录');
    ui('directory').title = directory?.root || '选择蓝图目录';
    set('access', locked() ? '只读' : '权限');
    ui('permission').title = locked() ? '只读：不写入、不运行命令' : '写入和命令需确认';
    set('persona-name', personaName(personaId) || '人设');
    ui('persona').title = `人设：${personaName(personaId) || '无'}`;
    updateCreate();
  }
  async function loadSettings() {
    options = await call('blueprint', { op: 'options' });
    directory = directory ? options.directories.find(d => d.root === directory.root) : options.directories[0];
    personaId ??= options.personas.defaultId;
    if (personaId && !personaName(personaId)) personaId = '';
    paintSettings();
  }
  function choose(trigger, title, rows) {
    menu.hidePopover(); menu.replaceChildren(); menu.setAttribute('aria-label', title);
    menuButton = trigger; trigger.setAttribute('aria-expanded', 'true');
    for (const { label, description, selected, disabled, run } of rows) {
      const item = button('', async () => {
        menu.hidePopover(); trigger.focus();
        try { await run(); paintSettings(); } catch (err) { toast(err.message, true); }
      }, 'wk-btn ghost');
      item.disabled = !!disabled; item.append(el('span', '', label));
      if (selected) { item.append(icon('check')); item.setAttribute('aria-current', 'true'); }
      if (description) item.append(el('span', 'wk-muted', description));
      menu.append(item);
    }
    menu.showPopover();
    const r = trigger.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, r.bottom + menu.offsetHeight + 10 <= innerHeight ? r.bottom + 4 : r.top - menu.offsetHeight - 4) + 'px';
    (menu.querySelector('[aria-current]:enabled') || menu.querySelector(':enabled'))?.focus({ preventScroll: true });
  }
  menu.onbeforetoggle = e => { if (e.newState === 'closed') menuButton?.setAttribute('aria-expanded', 'false'); };
  menu.onkeydown = e => {
    if (e.key === 'Escape') { menu.hidePopover(); menuButton.focus(); return; }
    if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault(); const items = [...menu.querySelectorAll('button:enabled')];
    items[(items.indexOf(document.activeElement) + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length]?.focus();
  };
  window.addEventListener('resize', () => menu.hidePopover());
  ui('directory').onclick = () => choose(ui('directory'), '蓝图目录', [
    ...options.directories.map(d => ({ label: d.label, description: d.root, selected: d.root === directory?.root, run: () => { directory = d; } })),
    { label: '选择其他文件夹…', run: async () => {
      picking = true; updateCreate();
      try {
        const d = await call('blueprint', { op: 'pickRoot' });
        if (d) { directory = d; if (!options.directories.some(x => x.root === d.root)) options.directories.push(d); }
      } finally { picking = false; updateCreate(); }
    } }
  ]);
  ui('permission').onclick = () => choose(ui('permission'), '蓝图权限', [
    { label: '每次询问', description: directory?.readOnly ? '当前目录或全局权限限制为只读' : '写入文件和运行命令前需要确认', disabled: directory?.readOnly, selected: !locked(), run: () => { manualRead = false; } },
    { label: '只读', description: '仅查看和分析，不写入或运行命令', selected: locked(), run: () => { manualRead = true; } }
  ]);
  ui('persona').onclick = () => choose(ui('persona'), '选择人设', [{ id: '', name: '无人设' }, ...options.personas.library].map(p => ({
    label: p.name, selected: p.id === personaId, description: p.id && p.id === options.personas.defaultId ? 'Chat 默认' : '', run: () => { personaId = p.id; }
  })));

  function drawAttachments() {
    const tray = ui('attachments'); tray.hidden = !uploads.length; tray.replaceChildren();
    for (const file of uploads) {
      const chip = el('span', 'bp-attachment'); chip.title = file.name;
      if (file.preview) { const img = el('img'); img.alt = ''; img.src = file.preview; chip.append(img); }
      const remove = button('', () => {
        if (sending) return;
        uploads.splice(uploads.indexOf(file), 1); drawAttachments(); goalBox.focus();
      }, 'wk-icon-btn sm');
      remove.setAttribute('aria-label', `移除 ${file.name}`); remove.append(icon('close'));
      chip.append(el('span', 'wk-ellipsis', file.name), remove); tray.append(chip);
    }
  }
  async function attach(files) {
    if (loadingFiles || sending || !files.length) return;
    if (uploads.length + files.length > 8 || [...uploads, ...files].reduce((total, f) => total + f.size, 0) > 16 * 1024 * 1024) return toast('最多 8 个附件，合计不超过 16 MB。', true);
    loadingFiles = true; updateCreate();
    try {
      const additions = await Promise.all(files.map(async file => {
        const image = /\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name);
        if (!file.size || (!image && file.size > 128 * 1024)) throw Error(`${file.name}：请添加图片或不超过 128 KB 的非空文本。`);
        const url = await new Promise((resolve, reject) => {
          const reader = new FileReader(); reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(Error(`无法读取 ${file.name}`)); reader.readAsDataURL(file);
        });
        return { name: file.name, size: file.size, preview: image ? url : null, base64: url.slice(url.indexOf(',') + 1) };
      }));
      uploads.push(...additions); drawAttachments();
    } catch (err) { toast(err.message, true); }
    finally { loadingFiles = false; updateCreate(); }
  }
  ui('attach').onclick = () => ui('files').click();
  ui('files').onchange = e => { void attach([...e.target.files]); e.target.value = ''; };
  goalBox.onpaste = e => { if (e.clipboardData?.files.length) { e.preventDefault(); void attach([...e.clipboardData.files]); } };
  const composer = goalBox.parentElement;
  composer.ondragover = e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); composer.classList.add('dragging'); } };
  composer.ondragleave = () => composer.classList.remove('dragging');
  composer.ondrop = e => { composer.classList.remove('dragging'); if (e.dataTransfer.files.length) { e.preventDefault(); void attach([...e.dataTransfer.files]); } };

  async function dictate(action) {
    if (dictating) return;
    const generation = voiceGeneration;
    dictating = true; updateCreate();
    try {
      const result = await call('blueprint', { op: 'voice', action });
      recording = !!result?.recording;
      if (generation !== voiceGeneration && recording) {
        recording = false;
        await call('blueprint', { op: 'voice', action: 'cancel' });
        return;
      }
      if (result?.text) {
        const room = goalBox.maxLength - goalBox.value.length + goalBox.selectionEnd - goalBox.selectionStart;
        goalBox.setRangeText(result.text.slice(0, room), goalBox.selectionStart, goalBox.selectionEnd, 'end');
        if (generation === voiceGeneration) goalBox.focus();
        if (room < result.text.length) toast('听写内容超出输入长度，已截断。', true);
      }
    } catch (err) { recording = false; toast(err.message, true); }
    finally {
      dictating = false; pressed(ui('voice'), recording);
      ui('voice').title = recording ? '正在听写，点击结束或按 Esc 取消' : '语音输入（右键设置识别语言）'; updateCreate();
    }
  }
  ui('voice').onclick = () => dictate(recording ? 'stop' : 'start');
  ui('voice').oncontextmenu = e => {
    e.preventDefault(); e.stopPropagation();
    call('blueprint', { op: 'voice', action: 'menu', x: e.clientX, y: e.clientY }).catch(err => toast(err.message, true));
  };
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && recording && !e.isComposing) void dictate('cancel'); });
  async function send(op, data = {}) {
    if (sending) return false;
    sending = true; updateCreate();
    try {
      const value = await call('blueprint', { op, id: project?.id || '', ...data });
      receive(value);
      if (op === 'create' || op === 'select') { creating = false; showCanvas(); }
      return true;
    } catch (err) { toast(err.message, true); return false; }
    finally { sending = false; updateCreate(); }
  }
  function chooseModel(ref) {
    modelRef = ref;
    const label = ref ? ref.name || ref.id : followChat.label;
    set('model-label', label);
    ui('model').title = ref ? `${label} · ${ref.vendor} / ${ref.id}（Delete 恢复跟随）` : followChat.description;
    ui('model').setAttribute('aria-label', `蓝图模型：${label}`);
  }
  chooseModel(null);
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
  ui('model').onclick = () => pickModel(ui('model'), modelRef, '蓝图模型', followChat, chooseModel);
  function pickNodeModel(id, anchor) {
    const owner = project.id, n = find(id);
    if (!n || running() || n.state === 'done') return;
    const fallback = { key: 'blueprint', label: '跟随蓝图', description: project.model.name || project.model.id };
    return pickModel(anchor, n.model, '节点模型', fallback, ref => {
      if (owner !== project?.id || !find(id) || !anchor.isConnected || ui('app').hidden || creating) return;
      return send('model', { nodeId: id, model: ref && { vendor: ref.vendor, id: ref.id } });
    });
  }
  ui('model').onkeydown = e => { if (e.key === 'Delete' && !picking) chooseModel(null); };
  const modes = ui('modes').querySelectorAll('button');
  for (const b of modes) b.onclick = () => {
    mode = b.dataset.mode;
    for (const item of modes) pressed(item, item === b);
    const label = { think: '开始梳理', plan: '生成分工', direct: '立即执行' }[mode];
    ui('begin').setAttribute('aria-label', label); ui('begin').title = label + ' (Ctrl / ⌘ + Enter)';
  };
  ui('goal').oninput = updateCreate;
  ui('goal').onkeydown = ui('note').onkeydown = hotkey;
  ui('create').onsubmit = async e => {
    e.preventDefault();
    if (ui('begin').disabled) return;
    const model = modelRef && { vendor: modelRef.vendor, id: modelRef.id };
    const goal = ui('goal').value;
    const attachments = uploads.map(({ name, base64 }) => ({ name, base64 }));
    if (await send('create', { goal, model, mode, root: directory.root, readOnly: locked(), personaId, attachments })) {
      uploads.length = 0; drawAttachments();
      if (ui('goal').value === goal) ui('goal').value = '';
      updateCreate();
    }
  };
  ui('new').onclick = () => { clearGesture(); creating = true; showCanvas(); void refresh(); ui('goal').focus(); };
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
    for (const n of nodes()) {
      const p = layout.get(n.id), s = visual(n), model = modelOf(n);
      p.card.dataset.state = s; p.card.classList.toggle('folded', collapsed.has(n.id));
      p.card.classList.toggle('chosen', selection.has(n.id));
      p.card.setAttribute('aria-label', `${n.name}，${status[s]}，${n.task}`);
      p.card.title = `${n.name} · ${status[s]}\n${n.task}\n双击编辑 · 右键更多操作`;
      p.name.textContent = n.name; p.avatar.textContent = [...n.name][0]; p.tag.textContent = status[s];
      p.taskText.textContent = fmt(n.error || n.task); p.desc.title = n.error || n.task;
      p.modelText.textContent = model.name || model.id; p.model.title = (n.model ? '节点模型：' : '跟随蓝图：') + p.modelText.textContent;
      p.model.disabled = running() || n.state === 'done';
      p.meta.textContent = [readOnly(n) ? '只读' : '写入需确认', n.files.length && `${n.files.length} 个文件`, busy(n) ? n.tools.at(-1)?.name : n.elapsed && dur(n.elapsed)].filter(Boolean).join(' · ');
      p.input.hidden = n === nodes()[0]; p.output.hidden = n.kind === 'integrate';
      p.input.disabled = !editable(n); p.output.disabled = running() || (n.kind === 'plan' && n.state !== 'done');
      p.input.classList.toggle('linked', !!n.deps.length);
      p.output.classList.toggle('linked', nodes().some(x => x.deps.includes(n.id)));
    }
    selectionBar();
  }
  function snapshot() {
    return { camera: { ...camera }, folded: [...collapsed], groups, pos: Object.fromEntries([...layout].map(([id, p]) => [id, { x: p.x, y: p.y }])) };
  }
  function remember() {
    if (!project || !layout.size) return;
    api.canvasViews[project.id] = snapshot();
    for (const id of Object.keys(api.canvasViews)) if (!state.recent.some(r => r.id === id)) delete api.canvasViews[id];
    api.persist();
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
  function arrange(switched) {
    const saved = switched ? api.canvasViews[project.id] : snapshot();
    const keep = saved && Object.keys(saved.pos).length > 1;
    // Reordering dependencies does not invalidate positions or wire history.
    if (switched || layout.size !== nodes().length || nodes().some(n => !layout.has(n.id))) undo.length = redo.length = 0;
    groups = (saved?.groups || []).map(ids => ids.filter(id => find(id))).filter(ids => ids.length > 1);
    collapsed.clear(); selection.clear(); edge = null; lastClick = null;
    cancelAnimationFrame(fitFrame); popup.hidePopover(); layout.clear(); cards.replaceChildren(); links.replaceChildren();
    for (const n of nodes()) {
      if (saved?.folded.includes(n.id)) collapsed.add(n.id);
      const depth = Math.max(0, ...n.deps.map(id => (layout.get(id)?.depth || 0) + 1));
      layout.set(n.id, { depth, ...makeCard(n.id) });
    }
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
    transform(); if (!camera.manual) fitSoon();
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
  function drawLinks() {
    drawGroups();
    const tree = document.createDocumentFragment();
    for (const n of nodes()) {
      const b = layout.get(n.id); if (!b) continue;
      b.card.style.transform = `translate(${b.x}px, ${b.y}px)`;
      for (const dep of n.deps) {
        const a = layout.get(dep); if (!a) continue;
        if (drag?.moved && drag.lift === dep && drag.id === n.id) continue;
        const x = a.x + W, y = socketY(dep), end = socketY(n.id);
        const active = edge?.from === dep && edge.to === n.id;
        const cls = active ? 'chosen' : busy(n) ? 'live' : selection.has(n.id) || selection.has(dep) ? 'focus' : find(dep)?.state === 'done' ? 'passed' : '';
        const group = svg('g', { class: cls, 'data-from': dep, 'data-to': n.id });
        let d = curve(x, y, b.x, end);
        if (b.depth > a.depth + 1 || b.x <= x) {
          const lane = Math.max(...[...layout.values()].map(p => p.y)) + H + 18 + a.depth * 7;
          d = `M${x} ${y} Q${x + 30} ${y} ${x + 30} ${y + 28} V${lane - 18} Q${x + 30} ${lane} ${x + 48} ${lane} H${b.x - 46} Q${b.x - 28} ${lane} ${b.x - 28} ${lane - 18} V${end + 28} Q${b.x - 28} ${end} ${b.x} ${end}`;
        }
        const hit = svg('path', { d, class: 'bp-hit' });
        const title = svg('title'); title.textContent = `${find(dep).name} → ${n.name}`; hit.append(title);
        group.append(svg('path', { d }), hit, svg('path', { d: `M${b.x - 13} ${end - 4}l6 4-6 4` })); tree.append(group);
      }
    }
    for (const d of drag?.paths || []) tree.append(svg('path', { d, class: 'bp-wire' }));
    links.replaceChildren(tree); drawMini();
  }
  function transform() {
    const { x, y, z } = camera;
    scene.style.transform = `translate(${x}px,${y}px) scale(${z})`;
    canvas.style.backgroundSize = `${GRID * z}px ${GRID * z}px`;
    canvas.style.backgroundPosition = `${x - GRID * z / 2}px ${y - GRID * z / 2}px`;
    updateScale(z); drawMini();
  }
  function fit() {
    const all = [...layout.values()]; if (!all.length || !canvas.clientWidth) return;
    const left = Math.min(...all.map(p => p.x)), top = Math.min(...all.map(p => p.y)) - (groups.length ? 32 : 0);
    const w = Math.max(...all.map(p => p.x)) + W - left, h = Math.max(...[...layout].map(([id, p]) => p.y + height(id))) - top + 38;
    const cw = canvas.clientWidth, ch = canvas.clientHeight - 48;
    const z = Math.max(.1, Math.min(1, (cw - 64) / w, (ch - 32) / h));
    Object.assign(camera, { z, x: (cw - w * z) / 2 - left * z, y: (ch - h * z) / 2 - top * z, manual: false }); transform(); remember();
  }
  function fitSoon() { cancelAnimationFrame(fitFrame); fitFrame = requestAnimationFrame(fit); }
  function zoom(value, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
    cancelAnimationFrame(fitFrame);
    const z = Math.min(3, Math.max(.1, value)), factor = z / camera.z;
    camera.x = x - (x - camera.x) * factor; camera.y = y - (y - camera.y) * factor; camera.z = z; camera.manual = true; transform(); remember();
  }
  const updateScale = zoomControls(ui('zoom'), () => camera.z, zoom, fit);
  ui('arrange').onclick = () => { const before = snapshot(); autoLayout(); drawLinks(); fit(); record(before); };
  function drawMini() {
    const list = [...layout.values()]; mini.hidden = list.length < 2;
    if (mini.hidden || !canvas.clientWidth) return;
    const x0 = Math.min(...list.map(p => p.x)), y0 = Math.min(...list.map(p => p.y));
    const w = Math.max(...list.map(p => p.x)) + W - x0, h = Math.max(...list.map(p => p.y)) + H - y0;
    const k = Math.min(152 / w, 88 / h), x = 84 - (x0 + w / 2) * k, y = 52 - (y0 + h / 2) * k;
    miniView = { k, x, y };
    const tree = document.createDocumentFragment();
    for (const [id, p] of layout) {
      const r = svg('rect', { x: x + p.x * k, y: y + p.y * k, width: W * k, height: height(id) * k, rx: 2, class: 'n' });
      r.style.fill = selection.has(id) ? 'var(--wk-focus)' : 'var(--wk-muted)'; tree.append(r);
    }
    tree.append(svg('rect', { x: x - camera.x / camera.z * k, y: y - camera.y / camera.z * k, width: canvas.clientWidth / camera.z * k, height: canvas.clientHeight / camera.z * k, class: 'vw' }));
    mini.firstElementChild.replaceChildren(tree);
  }
  function miniGo(e) {
    if (!miniView) return;
    const r = mini.firstElementChild.getBoundingClientRect(), { k, x, y } = miniView;
    camera.x = canvas.clientWidth / 2 - ((e.clientX - r.left) * 168 / r.width - x) / k * camera.z;
    camera.y = canvas.clientHeight / 2 - ((e.clientY - r.top) * 104 / r.height - y) / k * camera.z;
    camera.manual = true; transform(); remember();
  }
  mini.onpointerdown = e => { if (!e.button) { mini.setPointerCapture(e.pointerId); miniGo(e); } };
  mini.onpointermove = e => { if (mini.hasPointerCapture(e.pointerId)) miniGo(e); };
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
    spaceDown = false; lastClick = null; endDrag(true); popup.hidePopover();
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
    const rect = canvas.getBoundingClientRect(), dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    if (e.shiftKey && !e.ctrlKey && !e.metaKey) { camera.x -= dy || e.deltaX; camera.manual = true; transform(); remember(); return; }
    zoom(camera.z * Math.exp(-dy * (e.ctrlKey && Math.abs(dy) < 40 ? .01 : .0015)), e.clientX - rect.left, e.clientY - rect.top);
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
  canvas.onpointermove = e => {
    cursor = { clientX: e.clientX, clientY: e.clientY };
    if (!drag || drag.pointer !== e.pointerId) return;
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
      const hits = [...layout].filter(([, p]) => {
        const b = p.card.getBoundingClientRect(); return b.right >= x && b.bottom >= y && b.left <= x + w && b.top <= y + h;
      });
      select([...drag.prior, ...hits.map(([key]) => key)]); return;
    }
    camera.manual = true; cancelAnimationFrame(fitFrame);
    if (!id) { camera.x = before.camera.x + dx; camera.y = before.camera.y + dy; transform(); return; }
    if (!selection.has(id)) select([id]);
    const snap = e.shiftKey ? v => Math.round(v / GRID) * GRID : Math.round;
    for (const key of drag.ids) {
      const p = layout.get(key), orig = before.pos[key]; p.x = snap(orig.x + dx / camera.z); p.y = snap(orig.y + dy / camera.z);
    }
    drawLinks();
  };
  function endDrag(cancel) {
    const d = drag; if (!d) return; drag = null; marquee.hidden = true;
    if (canvas.hasPointerCapture(d.pointer)) canvas.releasePointerCapture(d.pointer);
    if (cancel && d.moved && !d.side && !d.box) {
      Object.assign(camera, d.before.camera); for (const [id, p] of layout) Object.assign(p, d.before.pos[id]); transform();
    }
    for (const p of layout.values()) p.card.classList.remove('target');
    drawLinks(); return d;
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
  new ResizeObserver(() => { if (!camera.manual) fitSoon(); else drawMini(); }).observe(canvas);

  function inspect(id, page = 'chat') {
    if (selected !== id) { selected = id; tab = 'chat'; lastLog = null; ui('note').value = drafts.get(id) || ''; }
    tab = page; select(id ? [id] : []); detail();
    if (id && matchMedia('(max-width: 780px)').matches) ui('close').focus({ preventScroll: true });
  }
  for (const b of ui('detail').querySelectorAll('[data-tab]')) b.onclick = () => { tab = b.dataset.tab; detail(); };
  // Keep rendered history (including expanded code blocks) in place when a
  // stream or an unrelated node changes. Only the live tail needs replacing.
  let historyKey;
  function chatHistory(n) {
    const history = el('div', 'bp-history-log');
    history.append(el('p', 'bp-text', n.kind === 'expert' || n.kind === 'integrate' ? n.task : project.goal));
    for (const id of n.deps) {
      const parent = button(find(id).name, () => inspect(id), 'wk-btn ghost sm bp-parent');
      parent.prepend(icon('arrow-left')); parent.title = '前置节点：' + find(id).name; history.append(parent);
    }
    for (const m of n.messages) {
      const bubble = el('div', 'bp-message'), head = el('div', 'wk-row');
      const copyButton = button('', () => copy(m.content), 'wk-icon-btn sm');
      copyButton.title = '复制'; copyButton.setAttribute('aria-label', '复制'); copyButton.append(icon('copy'));
      head.append(el('span', 'wk-ellipsis wk-flex1 wk-muted wk-small', m.role === 'user' ? '你' : m.role === 'partial' ? '中断前' : n.name), copyButton);
      bubble.append(head, m.role === 'assistant' ? markdown(m.content) : el('p', 'bp-text', m.content));
      history.append(bubble);
    }
    return history;
  }
  function detail() {
    const n = find(selected); ui('detail').hidden = !n;
    if (!n) return;
    set('name', `${n.name} · ${status[visual(n)]}`);
    ui('watch-node').onclick = () => api.showReplay(project.id, n.id);
    const activeTab = ui(tab + '-tab'); selectTab(activeTab);
    ui('file-count').hidden = !n.files.length; set('file-count', String(n.files.length));
    const log = ui('log'), key = n.id + tab;
    log.setAttribute('aria-labelledby', activeTab.id);
    const follow = key !== lastLog || log.scrollHeight - log.scrollTop - log.clientHeight < 30;
    const content = document.createDocumentFragment();
    if (tab === 'chat') {
      const signature = JSON.stringify([n.name, n.task, n.deps.map(id => find(id)?.name), n.messages]);
      if (key !== lastLog || signature !== historyKey) {
        log.replaceChildren(chatHistory(n)); historyKey = signature;
      }
      if (n.stream && n.kind !== 'plan') content.append(el('p', 'bp-text bp-stream', n.stream));
      else if (busy(n) && !pending(n)) content.append(el('p', 'bp-stream wk-muted', n.tools.at(-1)?.name || (n.kind === 'plan' ? '正在规划…' : '等待回复…')));
      if (n.error) content.append(el('p', 'bp-text bp-error', n.error));
    } else if (tab === 'files') {
      for (const f of n.files) {
        const file = button('', () => openFile(f.path), 'fr'); file.title = f.path;
        file.append(icon('file'), el('span', 'wk-ellipsis wk-flex1', f.relPath), el('span', 'wk-muted wk-xs', f.action)); content.append(file);
      }
      if (!n.files.length) content.append(el('p', 'wk-muted', '暂无文件'));
    } else {
      content.append(el('span', 'wk-muted wk-small', `${modelOf(n).name || modelOf(n).id} · ${readOnly(n) ? '只读' : '写入需确认'}`));
      if (n.usage) content.append(el('p', '', `输入 ${n.usage.input ?? '—'} · 输出 ${n.usage.output ?? '—'} tokens`));
      for (const t of n.tools) content.append(el('p', t.error ? 'bp-error' : 'bp-tool', `${t.error ? '异常' : t.running ? '执行中' : '已返回'} · ${t.name}  ${dur(t.ms)}`));
      if (n.card) {
        content.append(el('b', '', n.card.title || '任务进度'));
        if (n.card.todos?.length) content.append(taskProgress(n.card.todos).box);
      }
      if (!n.tools.length && !n.card) content.append(el('p', 'wk-muted', '暂无活动'));
    }
    const scroll = log.scrollTop;
    if (tab === 'chat') {
      while (log.childElementCount > 1) log.lastElementChild.remove();
      log.append(content);
    } else log.replaceChildren(content);
    log.scrollTop = follow && tab === 'chat' ? log.scrollHeight : lastLog === key ? scroll : 0;
    lastLog = key;
    renderRequest(pending(n));
    const reviewing = project.review && n.kind !== 'plan';
    ui('reset').disabled = running() || reviewing; ui('edit').hidden = n.kind !== 'expert' || n.state === 'done'; ui('edit').disabled = running();
    ui('note').hidden = busy(n) || reviewing || !!n.skipped;
    ui('send').disabled = !!n.skipped || n.state === 'stopping' || (!busy(n) && (running() || !ready(n) || reviewing || !state.rootAvailable));
    set('send', n.skipped ? '已跳过' : busy(n) ? '暂停节点' : reviewing ? '待确认分工' : !ready(n) ? '等待依赖' : n.state === 'error' ? '重试' : n.state === 'done' ? '发送' : '执行节点');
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
  ui('note').oninput = () => drafts.set(selected, ui('note').value);
  ui('steer').onsubmit = e => {
    e.preventDefault(); const n = find(selected); if (!n || ui('send').disabled) return;
    if (busy(n)) return void send('pause', { nodeId: n.id });
    const note = ui('note').value.trim();
    if (n.state === 'done' && !note) return ui('note').focus();
    const submit = async () => {
      if (await send('start', { nodeId: n.id, note })) { drafts.delete(n.id); if (selected === n.id) ui('note').value = ''; }
    };
    if (n.kind === 'plan' && nodes().length > 1) dialog('重新规划？', '现有分工和下游节点记录将被替换，不会撤销文件。', submit);
    else void submit();
  };

  function show() {
    const home = !project || creating;
    ui('home').hidden = !home; ui('project').hidden = home; ui('new').hidden = home; ui('back').hidden = !project;
    const label = home ? '最近的蓝图' : fmt(project.goal);
    set('recent-label', label); ui('recent').title = label;
    ui('recent').setAttribute('aria-label', home ? label : `切换蓝图：${label}`);
    if (!home && !camera.manual) fitSoon();
  }
  function receive(data) {
    if (!data || (state && data.revision < state.revision)) return;
    const key = JSON.stringify(data.current?.nodes.map(n => [n.id, n.deps]));
    if (project?.id !== data.current?.id || clip?.some(id => !data.current?.nodes.some(n => n.id === id))) clip = cursor = null;
    if (graphKey !== key) {
      clearGesture(); const input = renameInput; renameInput = null; input?.remove();
      for (const id of drafts.keys()) if (!data.current?.nodes.some(n => n.id === id)) drafts.delete(id);
    }
    state = data;
    const switched = project?.id !== data.current?.id; project = data.current;
    api.onProjectChange();
    if (switched) { ui('dialog').close(); creating = false; drafts.clear(); selected = null; tab = 'chat'; lastLog = null; ui('note').value = ''; }
    ui('recent').hidden = !project; ui('recent').disabled = ui('new').disabled = running();
    ui('alert').hidden = !data.pending.length; set('alert', `待处理 ${data.pending.length}`);
    syncReadOnly();
    updateCreate();
    if (switched || !project) show();
    if (!project) return;
    if (key !== graphKey) {
      graphKey = key; arrange(switched);
      if (!find(selected)) { selected = null; tab = 'chat'; ui('note').value = ''; }
    }
    if (data.pending.length && !selected && !creating && data.pending[0].id !== lastRequest) {
      selected = data.pending[0].channel; tab = 'chat'; ui('note').value = drafts.get(selected) || '';
    }
    const done = nodes().filter(n => n.state === 'done').length, skipped = nodes().filter(n => n.skipped).length;
    set('title', fmt(project.goal)); ui('title').title = project.goal;
    set('info', `${done}/${nodes().length - skipped} 完成${skipped ? ` · 跳过 ${skipped}` : ''} · ${project.model.name || project.model.id} · ${project.root}`);
    ui('info').title = [project.root, personaName(project.personaId), ...(project.attachments || []).map(a => a.name)].filter(Boolean).join('\n');
    const blocked = nodes().find(n => n.state === 'error');
    const hint = data.storageError || (!data.rootAvailable ? '请切回原目录后继续。' : project.review ? '请核对任务和读写权限。' : blocked ? `${blocked.name} 失败，请打开节点重试。` : nodes().some(n => n.state === 'paused') ? '已暂停。继续会重新请求模型，保留已有改动。' : '');
    set('hint', hint); ui('hint').hidden = !hint;
    ui('add').disabled = running() || nodes().length >= 8 || (nodes()[0].kind === 'plan' && nodes()[0].state !== 'done');
    const complete = done + skipped === nodes().length;
    ui('run').disabled = !running() && (complete || !!blocked || !data.rootAvailable);
    ui('run').hidden = complete;
    set('run', running() ? '暂停全部' : project.review ? '确认分工并执行' : '继续执行');
    paintCards(); drawLinks(); detail();
  }
  async function refresh() {
    try { await loadSettings(); }
    catch (err) { set('folder', err.message); toast(err.message, true); }
    try { receive(await call('blueprint', { op: 'state' })); }
    catch (err) { toast(err.message, true); }
  }
  function hide() {
    clearGesture();
    menu.hidePopover();
    popup.hidePopover();
    voiceGeneration++;
    if (recording && !dictating) void dictate('cancel');
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); else void refresh(); });
  updateCreate();
  void refresh();
  ui('watch').onclick = () => api.showReplay(project.id);
  function returnToNode(projectId, id) {
    if (project?.id !== projectId || !find(id)) return;
    creating = false; showCanvas(); inspect(id);
  }
  return { show, hide, receive, returnToNode, replayState: () => state, activeProject: () => !creating && project?.id };
};
