// The host owns execution and approvals. Only completed replies use the
// shared Markdown renderer; streams and tool output stay plain text.
window.mountBlueprint = function (api) {
  'use strict';
  const { $, el, svg, icon, call, toast, openFile, copy, dur, showCanvas, selectTab, zoomControls, taskProgress, markdown, pickHistory } = api;
  const ui = id => $('bp-' + id);
  const canvas = ui('canvas'), scene = ui('scene'), cards = ui('cards'), links = ui('links');
  const status = { ready: '待执行', running: '执行中', stopping: '暂停中', done: '已完成', paused: '已暂停', error: '失败', wait: '等待依赖', ask: '待处理' };
  const roles = { think: 'comment', plan: 'list-tree', expert: 'tools', integrate: 'type-hierarchy', direct: 'play' };
  const followChat = { key: 'follow', label: '跟随 Chat', description: '创建时使用 Chat 最近一次请求的模型' };
  let state, project, selected, mode = 'plan', tab = 'chat', creating = false, sending = false;
  let graphKey, fitFrame, drag, modalAction, lastRequest, lastLog, modelRef, picking = false;
  const layout = new Map(), drafts = new Map();
  const camera = { x: 0, y: 0, z: 1, manual: false };
  const W = 224, H = 112;
  scene.style.setProperty('--node-width', `${W}px`);
  scene.style.setProperty('--node-height', `${H}px`);
  const nodes = () => project?.nodes || [];
  const find = id => nodes().find(n => n.id === id);
  const busy = n => ['running', 'stopping'].includes(n.state);
  const running = () => nodes().some(busy);
  const pending = n => state.pending.find(q => q.channel === n.id);
  const ready = n => n.deps.every(id => find(id)?.state === 'done');
  const readOnly = n => state.permission === 'readonly' || project.readOnly || n.readOnly;
  const visual = n => pending(n) ? 'ask' : n.state === 'ready' && !ready(n) ? 'wait' : n.state;
  const button = (label, fn, cls = 'wk-btn') => { const b = el('button', cls, label); b.type = 'button'; b.onclick = fn; return b; };
  const set = (id, value) => { if (ui(id).textContent !== value) ui(id).textContent = value; };
  const pressed = (b, yes) => b.setAttribute('aria-pressed', String(yes));
  const fmt = s => String(s || '').replace(/\s+/g, ' ').trim();
  const hotkey = e => {
    if (!e.isComposing && (e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); e.target.form?.requestSubmit(); }
  };
  const menu = ui('menu'), goalBox = ui('goal'), uploads = [];
  let options, directory, personaId, language = '', manualRead = false;
  let recording = false, dictating = false, loadingFiles = false, menuButton, voiceGeneration = 0;
  const locked = () => directory?.readOnly || manualRead;
  const personaName = id => options?.personas.library.find(p => p.id === id)?.name;
  const languageName = id => options?.languages.find(([code]) => code === id)?.[1];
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
    set('language-name', language ? languageName(language) : '语言');
    ui('language').title = `回复语言：${languageName(language) || '自动'}`;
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
  ui('language').onclick = () => choose(ui('language'), '回复语言', options.languages.map(([id, label]) => ({
    label, selected: id === language, description: id ? '' : '跟随提问语言', run: () => { language = id; }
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
  ui('model').onclick = async () => {
    if (picking || sending) return;
    picking = true; ui('model').setAttribute('aria-expanded', 'true'); updateCreate();
    try {
      // The workbench maps these viewport fractions to the active webview.
      const { left, right, top, bottom } = ui('model').getBoundingClientRect();
      const ref = await call('pickModel', {
        webviewAnchor: { left: left / innerWidth, right: right / innerWidth, top: top / innerHeight, bottom: bottom / innerHeight },
        current: modelRef || undefined, title: '蓝图模型', extras: [followChat],
        extraSelected: modelRef ? undefined : followChat.key
      });
      if (ref?.extra === followChat.key) chooseModel(null);
      else if (ref?.vendor && ref.id) chooseModel(ref);
    } catch (err) { toast(err.message, true); }
    finally { picking = false; ui('model').setAttribute('aria-expanded', 'false'); updateCreate(); }
  };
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
    if (await send('create', { goal, model, mode, root: directory.root, readOnly: locked(), personaId, language, attachments })) {
      uploads.length = 0; drawAttachments();
      if (ui('goal').value === goal) ui('goal').value = '';
      updateCreate();
    }
  };
  ui('new').onclick = () => { creating = true; showCanvas(); void refresh(); ui('goal').focus(); };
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

  // Layout follows dependency depth, not chronological completion order. Task
  // streams update the existing cards and never recenter a manually panned view.
  function arrange() {
    layout.clear(); cards.replaceChildren(); links.replaceChildren();
    const levels = [];
    for (const n of nodes()) {
      const depth = Math.max(0, ...n.deps.map(id => (layout.get(id)?.depth || 0) + 1));
      (levels[depth] ||= []).push(n);
      layout.set(n.id, { depth });
    }
    const rows = Math.max(1, ...levels.map(group => group.length));
    levels.forEach((group, col) => group.forEach((n, row) => {
      const card = button('', e => { if (!e.detail) inspect(n.id); }, 'bp-card');
      card.dataset.id = n.id;
      const head = el('span', 'wk-row'), name = el('b', 'wk-ellipsis wk-flex1'), tag = el('span', 'wk-badge');
      const desc = el('span', 'bp-desc'), meta = el('span', 'wk-ellipsis wk-muted wk-xs');
      head.append(icon(roles[n.kind]), name, tag); card.append(head, desc, meta); cards.append(card);
      Object.assign(layout.get(n.id), { x: col * (W + 64), y: (row + (rows - group.length) / 2) * (H + 20), card, name, tag, desc, meta });
    }));
    camera.manual = false; drawLinks(); fitSoon();
  }
  function drawLinks() {
    const tree = document.createDocumentFragment();
    for (const n of nodes()) {
      const b = layout.get(n.id); if (!b) continue;
      b.card.style.transform = `translate(${b.x}px, ${b.y}px)`;
      for (const dep of n.deps) {
        const a = layout.get(dep); if (!a) continue;
        const x = a.x + W, y = a.y + H / 2, end = b.y + H / 2, bend = Math.max(44, (b.x - x) * .48);
        const cls = busy(n) ? 'live' : n.id === selected || dep === selected ? 'focus' : find(dep)?.state === 'done' ? 'passed' : '';
        const group = svg('g', { class: cls });
        let d = `M${x} ${y}C${x + bend} ${y} ${b.x - bend} ${end} ${b.x} ${end}`;
        if (b.depth > a.depth + 1) {
          const lane = Math.max(...[...layout.values()].map(p => p.y)) + H + 18 + a.depth * 7;
          d = `M${x} ${y} Q${x + 30} ${y} ${x + 30} ${y + 28} V${lane - 18} Q${x + 30} ${lane} ${x + 48} ${lane} H${b.x - 46} Q${b.x - 28} ${lane} ${b.x - 28} ${lane - 18} V${end + 28} Q${b.x - 28} ${end} ${b.x} ${end}`;
        }
        group.append(svg('path', { d }), svg('circle', { cx: x, cy: y, r: 3 }), svg('path', { d: `M${b.x - 8} ${end - 4}l6 4-6 4` })); tree.append(group);
      }
    }
    links.replaceChildren(tree);
  }
  function paintCards() {
    for (const n of nodes()) {
      const { card, name, tag, desc, meta } = layout.get(n.id), s = visual(n);
      card.dataset.state = s; pressed(card, n.id === selected); card.title = n.task;
      name.textContent = n.name; tag.textContent = status[s]; desc.textContent = fmt(n.error || n.task);
      const info = [readOnly(n) ? '只读' : '写入需确认', n.files.length && `${n.files.length} 个文件`,
        busy(n) ? n.tools.at(-1)?.name : n.elapsed && dur(n.elapsed)].filter(Boolean);
      meta.textContent = info.join('   ·   ');
    }
  }
  function transform() {
    const { x, y, z } = camera;
    scene.style.transform = `translate(${x}px,${y}px) scale(${z})`;
    updateScale(z);
  }
  function fit() {
    const all = [...layout.values()]; if (!all.length || !canvas.clientWidth) return;
    const left = Math.min(...all.map(p => p.x)), top = Math.min(...all.map(p => p.y));
    const w = Math.max(...all.map(p => p.x)) + W - left, h = Math.max(...all.map(p => p.y)) + H - top + 38;
    const cw = canvas.clientWidth, ch = canvas.clientHeight - 48;
    const z = Math.max(.15, Math.min(1, (cw - 32) / w, (ch - 24) / h));
    Object.assign(camera, { z, x: (cw - w * z) / 2 - left * z, y: (ch - h * z) / 2 - top * z, manual: false }); transform();
  }
  function fitSoon() { cancelAnimationFrame(fitFrame); fitFrame = requestAnimationFrame(fit); }
  function zoom(value, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
    const z = Math.min(2.2, Math.max(.15, value)), factor = z / camera.z;
    camera.x = x - (x - camera.x) * factor; camera.y = y - (y - camera.y) * factor; camera.z = z; camera.manual = true; transform();
  }
  const updateScale = zoomControls(ui('zoom'), () => camera.z, zoom, fit);
  ui('arrange').onclick = () => { arrange(); paintCards(); };
  canvas.onwheel = e => {
    e.preventDefault(); const rect = canvas.getBoundingClientRect();
    zoom(camera.z * Math.exp(-e.deltaY * .0014), e.clientX - rect.left, e.clientY - rect.top);
  };
  canvas.onpointerdown = e => {
    if (e.button !== 0 || e.target.closest('.rg-float')) return;
    const id = e.target.closest('.bp-card')?.dataset.id;
    drag = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, from: { ...(layout.get(id) || camera) } };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = e => {
    if (!drag || drag.pointer !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = camera.manual = true;
    const target = layout.get(drag.id) || camera, ratio = target === camera ? 1 : camera.z;
    target.x = drag.from.x + dx / ratio; target.y = drag.from.y + dy / ratio;
    if (target === camera) transform(); else drawLinks();
  };
  canvas.onpointerup = e => { if (drag?.pointer === e.pointerId && !drag.moved) inspect(drag.id); drag = null; };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onkeydown = e => { if (e.key === '.') fit(); if (e.key === 'Escape') inspect(null); };
  new ResizeObserver(() => { if (!camera.manual) fitSoon(); }).observe(canvas);

  function inspect(id) {
    if (selected !== id) { selected = id; tab = 'chat'; lastLog = null; ui('note').value = drafts.get(id) || ''; }
    drawLinks(); paintCards(); detail();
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
      content.append(el('span', 'wk-muted wk-small', `${project.model.name || project.model.id} · ${readOnly(n) ? '只读' : '写入需确认'}`));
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
    ui('note').hidden = busy(n) || reviewing;
    ui('send').disabled = n.state === 'stopping' || (!busy(n) && (running() || !ready(n) || reviewing || !state.rootAvailable));
    set('send', busy(n) ? '暂停节点' : reviewing ? '待确认分工' : !ready(n) ? '等待依赖' : n.state === 'error' ? '重试' : n.state === 'done' ? '发送' : '执行节点');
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
  ui('add').onclick = () => {
    const n = find(selected) || nodes()[0];
    dialog('添加节点', n.kind === 'integrate' ? '作为独立分支加入集成。' : `在「${n.name}」完成后执行。`, fields => send('add', { ...fields, nodeId: n.id }), {});
  };
  ui('edit').onclick = () => dialog('编辑分工', '', fields => send('edit', { ...fields, nodeId: selected }), find(selected));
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
    state = data;
    const switched = project?.id !== data.current?.id; project = data.current;
    if (switched) { ui('dialog').close(); creating = false; drafts.clear(); selected = null; tab = 'chat'; lastLog = null; ui('note').value = ''; }
    ui('recent').hidden = !project; ui('recent').disabled = ui('new').disabled = running();
    ui('alert').hidden = !data.pending.length; set('alert', `待处理 ${data.pending.length}`);
    syncReadOnly();
    updateCreate();
    if (switched || !project) show();
    if (!project) return;
    const key = nodes().map(n => n.id).join();
    if (key !== graphKey) {
      graphKey = key; arrange();
      if (!find(selected) || project.review) {
        selected = canvas.clientWidth >= 850 ? nodes()[0].id : null;
        tab = 'chat'; ui('note').value = drafts.get(selected) || '';
      }
    }
    if (data.pending.length && !selected && !creating && data.pending[0].id !== lastRequest) {
      selected = data.pending[0].channel; tab = 'chat'; ui('note').value = drafts.get(selected) || '';
    }
    const done = nodes().filter(n => n.state === 'done').length;
    set('title', fmt(project.goal)); ui('title').title = project.goal;
    set('info', `${done}/${nodes().length} 完成 · ${project.model.name || project.model.id} · ${project.root}`);
    ui('info').title = [project.root, personaName(project.personaId), languageName(project.language), ...(project.attachments || []).map(a => a.name)].filter(Boolean).join('\n');
    const blocked = nodes().find(n => n.state === 'error');
    const hint = data.storageError || (!data.rootAvailable ? '请切回原目录后继续。' : project.review ? '请核对任务和读写权限。' : blocked ? `${blocked.name} 失败，请打开节点重试。` : nodes().some(n => n.state === 'paused') ? '已暂停。继续会重新请求模型，保留已有改动。' : '');
    set('hint', hint); ui('hint').hidden = !hint;
    ui('add').disabled = running() || nodes().length >= 8 || (nodes()[0].kind === 'plan' && nodes()[0].state !== 'done');
    const complete = done === nodes().length;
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
    menu.hidePopover();
    voiceGeneration++;
    if (recording && !dictating) void dictate('cancel');
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); else void refresh(); });
  updateCreate();
  void refresh();
  return { show, hide, receive };
};
