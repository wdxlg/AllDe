// Live canvas. The host owns all execution and approval state. Model and tool
// output is inserted as text; it never becomes a DOM selector or an action.
window.mountBlueprint = function (api) {
  'use strict';
  const { $, el, svg, call, toast, openFile, copy, dur, showCanvas } = api;
  const ui = id => $('bp-' + id);
  const canvas = ui('canvas'), scene = ui('scene'), cards = ui('cards'), links = ui('links');
  const samples = {
    website: '制作一个响应式个人作品集网站，含简介、作品筛选、项目详情和联系方式。使用本地示例内容，给出预览说明。',
    game: '做一个原创的 3D 星球探索小游戏，支持键盘和触屏控制，带收集目标、计分和重新开始。',
    review: '只读梳理当前项目的入口、主要模块、构建过程和维护风险。请按优先级列建议，并给出文件依据。'
  };
  const status = { ready: '待执行', running: '执行中', stopping: '暂停中', done: '已回复', paused: '已暂停', error: '需处理', wait: '等前置', ask: '等你回复' };
  const labels = { think: '需求', plan: '规划', expert: '执行', integrate: '集成', direct: '通用' };
  const colors = { think: '#9d85ef', plan: '#669bff', expert: '#32b4b1', integrate: '#b98aea', direct: '#669bff' };
  let state, project, selected, mode = 'plan', tab = 'chat', creating = false, sending = false;
  let graphKey, fitFrame, drag, modalAction, lastRequest, lastLog, lastRecent, initialized = false;
  const layout = new Map(), drafts = new Map();
  const camera = { x: 0, y: 0, z: 1, manual: false };
  const W = 242, H = 148;
  const nodes = () => project?.nodes || [];
  const find = id => nodes().find(n => n.id === id);
  const busy = n => ['running', 'stopping'].includes(n.state);
  const running = () => nodes().some(busy);
  const pending = n => state.pending.find(q => q.channel === n.id);
  const ready = n => n.deps.every(id => find(id)?.state === 'done');
  const readOnly = n => state.permission === 'readonly' || project.readOnly || n.readOnly;
  const visual = n => pending(n) ? 'ask' : n.state === 'ready' && !ready(n) ? 'wait' : n.state;
  const button = (label, fn, cls = '') => { const b = el('button', cls, label); b.type = 'button'; b.onclick = fn; return b; };
  const set = (id, value) => { if (ui(id).textContent !== value) ui(id).textContent = value; };
  const pressed = (b, yes) => b.setAttribute('aria-pressed', String(yes));
  const fmt = s => String(s || '').replace(/\s+/g, ' ').trim();
  const hotkey = e => {
    if (!e.isComposing && (e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); e.target.form?.requestSubmit(); }
  };
  async function send(op, data = {}) {
    if (sending) return false;
    sending = true;
    try {
      const value = await call('blueprint', { op, id: project?.id || '', ...data });
      receive(value);
      if (op === 'create' || op === 'select') { creating = false; showCanvas(); }
      return true;
    } catch (err) { toast(err.message, true); return false; }
    finally { sending = false; }
  }
  function chooseMode(kind) {
    mode = kind;
    for (const b of ui('modes').querySelectorAll('button')) pressed(b, b.dataset.mode === kind);
    set('begin', { think: '开始梳理 ↗', plan: '生成分工 ↗', direct: '直接执行 ↗' }[kind]);
  }
  for (const b of ui('modes').querySelectorAll('button')) b.onclick = () => chooseMode(b.dataset.mode);
  for (const b of document.querySelectorAll('[data-example]')) b.onclick = () => {
    ui('goal').value = samples[b.dataset.example]; ui('goal').focus();
    if (!ui('read').disabled) ui('read').checked = b.dataset.example === 'review';
  };
  ui('goal').onkeydown = ui('note').onkeydown = hotkey;
  ui('create').onsubmit = async e => {
    e.preventDefault();
    if (!initialized || running() || !ui('goal').value.trim()) return;
    if (await send('create', { goal: ui('goal').value, model: ui('model').value, mode, root: state.root, readOnly: ui('read').checked })) ui('goal').value = '';
  };
  ui('new').onclick = () => { creating = true; showCanvas(); void refresh(true); ui('goal').focus(); };
  ui('back').onclick = () => { creating = false; show(); };
  ui('recent').onchange = async () => {
    const target = ui('recent').value;
    if (!target || !(await send('select', { target }))) ui('recent').value = creating ? '' : project?.id || '';
  };
  ui('alert').onclick = () => { creating = false; showCanvas(); inspect(state.pending[0]?.channel); };
  ui('run').onclick = () => running() ? send('pause') : send('run', { confirm: project.review });
  ui('close').onclick = () => inspect(null);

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
      card.dataset.id = n.id; card.style.setProperty('--role', colors[n.kind]);
      const head = el('span', 'bp-row'), badge = el('span', 'bp-badge', labels[n.kind]);
      const name = el('b'), tag = el('span', 'bp-tag'), desc = el('span', 'bp-desc'), meta = el('span', 'bp-cardmeta');
      head.append(badge, name, tag); card.append(head, desc, meta); cards.append(card);
      Object.assign(layout.get(n.id), { x: col * (W + 82), y: (row + (rows - group.length) / 2) * (H + 26), card, name, tag, desc, meta });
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
      name.textContent = n.name; tag.textContent = status[s]; desc.textContent = fmt(n.error || n.stream || n.task);
      const info = [readOnly(n) ? '只读' : '按权限执行', n.files.length && `${n.files.length} 个文件`,
        busy(n) ? n.tools.at(-1)?.name : n.elapsed && dur(n.elapsed)].filter(Boolean);
      meta.textContent = info.join('   ·   ');
    }
  }
  function transform() {
    const { x, y, z } = camera;
    scene.style.transform = `translate(${x}px,${y}px) scale(${z})`;
    canvas.style.backgroundPosition = `${x}px ${y}px`; canvas.style.backgroundSize = `${24 * z}px ${24 * z}px`;
    set('scale', Math.round(z * 100) + '%');
  }
  function fit() {
    const all = [...layout.values()]; if (!all.length || !canvas.clientWidth) return;
    const left = Math.min(...all.map(p => p.x)), top = Math.min(...all.map(p => p.y));
    const w = Math.max(...all.map(p => p.x)) + W - left, h = Math.max(...all.map(p => p.y)) + H - top + 38;
    const cw = canvas.clientWidth, ch = canvas.clientHeight - 48;
    const z = Math.max(.18, Math.min(1.1, (cw - 42) / w, (ch - 32) / h));
    Object.assign(camera, { z, x: (cw - w * z) / 2 - left * z, y: (ch - h * z) / 2 - top * z, manual: false }); transform();
  }
  function fitSoon() { cancelAnimationFrame(fitFrame); fitFrame = requestAnimationFrame(fit); }
  function zoom(value, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
    const z = Math.min(2.2, Math.max(.15, value)), factor = z / camera.z;
    camera.x = x - (x - camera.x) * factor; camera.y = y - (y - camera.y) * factor; camera.z = z; camera.manual = true; transform();
  }
  ui('fit').onclick = fit; ui('arrange').onclick = arrange; ui('scale').onclick = () => zoom(1);
  ui('minus').onclick = () => zoom(camera.z / 1.2); ui('plus').onclick = () => zoom(camera.z * 1.2);
  canvas.onwheel = e => {
    e.preventDefault(); const rect = canvas.getBoundingClientRect();
    zoom(camera.z * Math.exp(-e.deltaY * .0014), e.clientX - rect.left, e.clientY - rect.top);
  };
  canvas.onpointerdown = e => {
    if (e.button !== 0 || e.target.closest('.bp-controls')) return;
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
  }
  for (const b of ui('detail').querySelectorAll('[data-tab]')) b.onclick = () => { tab = b.dataset.tab; detail(); };
  function detail() {
    const n = find(selected); ui('detail').hidden = !n;
    if (!n) return;
    set('name', `${n.name} · ${status[visual(n)]}`);
    for (const b of ui('detail').querySelectorAll('[data-tab]')) pressed(b, b.dataset.tab === tab);
    const log = ui('log'), key = n.id + tab;
    const follow = key !== lastLog || log.scrollHeight - log.scrollTop - log.clientHeight < 30;
    const content = document.createDocumentFragment();
    if (tab === 'chat') {
      content.append(el('small', '', '任务范围'), el('p', 'bp-task', n.task));
      for (const id of n.deps) content.append(button('↳ ' + find(id).name, () => inspect(id), 'bp-parent'));
      for (const m of n.messages) {
        const bubble = el('div', 'bp-message ' + m.role);
        bubble.append(el('small', '', m.role === 'user' ? '你' : m.role === 'partial' ? '中断前的回复' : n.name),
          button('复制', () => copy(m.content)), el('p', '', m.content)); content.append(bubble);
      }
      if (n.stream) content.append(el('p', 'bp-stream', n.stream));
      else if (busy(n)) content.append(el('p', 'bp-stream', n.tools.at(-1)?.name || '正在等待模型回复…'));
      if (n.error) content.append(el('p', 'bp-error', n.error));
    } else if (tab === 'files') {
      for (const f of n.files) content.append(button(f.action + ' · ' + f.relPath, () => openFile(f.path), 'bp-file'));
      if (!n.files.length) content.append(el('p', '', '暂无文件回执。节点完成后在这里查看变更和交付。'));
    } else {
      content.append(el('small', '', `${project.model.name || project.model.id} · ${readOnly(n) ? '只读' : '按权限执行'}`));
      if (n.usage) content.append(el('p', '', `输入 ${n.usage.input ?? '—'} · 输出 ${n.usage.output ?? '—'} tokens`));
      for (const t of n.tools) content.append(el('p', t.error ? 'bp-error' : 'bp-tool', `${t.error ? '异常' : t.running ? '执行中' : '已返回'} · ${t.name}  ${dur(t.ms)}`));
      if (n.card) {
        content.append(el('b', '', n.card.title || '任务进度'));
        for (const step of n.card.todos || []) content.append(el('p', '', `${step.status === 'completed' ? '✓' : step.status === 'in_progress' ? '●' : '○'} ${step.content}`));
      }
      if (!n.tools.length && !n.card) content.append(el('p', '', '暂无工具活动。'));
    }
    const scroll = log.scrollTop; log.replaceChildren(content); log.scrollTop = follow && tab === 'chat' ? log.scrollHeight : lastLog === key ? scroll : 0; lastLog = key;
    renderRequest(pending(n));
    ui('reset').disabled = running(); ui('edit').hidden = n.kind !== 'expert' || n.state === 'done'; ui('edit').disabled = running();
    ui('note').hidden = busy(n); ui('send').disabled = n.state === 'stopping' || (!busy(n) && (running() || !ready(n) || (project.review && n.kind !== 'plan')));
    set('send', busy(n) ? '暂停节点' : !ready(n) ? '等待前置' : n.state === 'error' ? '重试' : n.state === 'done' ? '发送' : '执行节点');
  }
  // Never rebuild a question while another node streams: preserve typed replies.
  function renderRequest(q) {
    const box = ui('interact'); box.hidden = !q;
    if (lastRequest === q?.id) return;
    lastRequest = q?.id; box.replaceChildren(); if (!q) return;
    const respond = data => send('respond', { request: q.id, ...data });
    if (q.kind === 'confirm') {
      box.append(el('b', '', q.title), el('p', '', q.detail), el('p', 'bp-error', q.dangerReason),
        button('拒绝', () => respond({ decision: 'deny' })), button('仅允许本次', () => respond({ decision: 'allow_once' }), 'bp-primary'));
    } else {
      const inputs = q.questions.map(item => {
        box.append(el('b', '', item.question));
        if (item.recommendation) box.append(el('p', '', item.recommendation));
        const select = el('select'); select.append(new Option('请选择', '')); select.setAttribute('aria-label', item.question);
        for (const opt of item.options) {
          const option = new Option(opt.label + (opt.recommended ? '（推荐）' : ''), opt.id); option.title = opt.description; select.append(option);
        }
        if (item.options.length) box.append(select);
        const answer = el('textarea'); answer.placeholder = '自定义回复'; answer.maxLength = 2000;
        if (item.allow_custom) box.append(answer);
        return () => ({ choice: select.value, custom: answer.value });
      });
      box.append(button('提交回答', () => respond({ answers: inputs.map(get => get()) }), 'bp-primary'));
    }
  }
  function dialog(title, description, action, edit) {
    set('heading', title); set('desc', description); modalAction = action;
    ui('fields').hidden = !edit; ui('role').value = edit?.name || ''; ui('task').value = edit?.task || '';
    ui('ro').disabled = project.readOnly || state.permission === 'readonly'; ui('ro').checked = ui('ro').disabled || edit?.readOnly !== false;
    ui('dialog').showModal();
  }
  ui('form').onsubmit = async e => {
    e.preventDefault();
    if (!ui('fields').hidden && (!ui('role').value.trim() || !ui('task').value.trim())) { set('desc', '请填写岗位名称和任务。'); return; }
    ui('dialog').close(); await modalAction({ name: ui('role').value, task: ui('task').value, readOnly: ui('ro').checked });
  };
  ui('dismiss').onclick = () => ui('dialog').close();
  ui('add').onclick = () => {
    const n = find(selected) || nodes()[0];
    dialog('添加节点', n.kind === 'integrate' ? '作为独立分支加入集成。' : `在「${n.name}」完成后执行。`, fields => send('add', { ...fields, nodeId: n.id }), {});
  };
  ui('edit').onclick = () => dialog('编辑分工', '修改岗位、职责和访问模式。', fields => send('edit', { ...fields, nodeId: selected }), find(selected));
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
    ui('recent').value = creating ? '' : project?.id || '';
    if (!home && !camera.manual) fitSoon();
  }
  function receive(data) {
    if (!data) return;
    if (data.models) {
      const model = ui('model'), saved = model.value;
      model.replaceChildren(new Option('跟随 Chat 当前模型', ''));
      for (const m of data.models) model.append(new Option(m.name || m.id, m.id));
      if (data.models.some(m => m.id === saved)) model.value = saved;
      initialized = true;
    }
    if (state && data.revision < state.revision) return;
    state = data;
    const switched = project?.id !== data.current?.id; project = data.current;
    if (switched) { creating = false; drafts.clear(); selected = null; lastLog = null; ui('note').value = ''; }
    const recentKey = data.recent.map(p => p.id).join();
    if (lastRecent !== recentKey) {
      lastRecent = recentKey; ui('recent').replaceChildren(new Option('最近的蓝图', ''));
      for (const r of data.recent) ui('recent').append(new Option(fmt(r.goal), r.id));
    }
    ui('recent').hidden = !project; ui('recent').disabled = ui('new').disabled = running();
    ui('alert').hidden = !data.pending.length; set('alert', `待处理 ${data.pending.length}`);
    ui('read').disabled = data.permission === 'readonly'; if (ui('read').disabled) ui('read').checked = true;
    ui('begin').disabled = !initialized || !data.root || running();
    set('folder', data.root ? `工作目录 · ${data.root}` : '请先打开一个本地项目文件夹。');
    if (switched || !project) show();
    if (!project) return;
    const key = nodes().map(n => n.id).join();
    if (key !== graphKey) {
      graphKey = key; arrange();
      if (project.review || !find(selected)) selected = nodes().length === 1 || canvas.clientWidth >= 850 ? nodes()[0].id : null;
    }
    if (data.pending.length && !selected && !creating && data.pending[0].id !== lastRequest) selected = data.pending[0].channel;
    const done = nodes().filter(n => n.state === 'done').length;
    set('title', fmt(project.goal)); ui('title').title = project.goal;
    set('info', `${done}/${nodes().length} 已回复 · ${project.model.name || project.model.id} · ${project.root}`);
    ui('info').title = project.root;
    const blocked = nodes().find(n => n.state === 'error');
    const hint = data.storageError || (project.root !== data.root ? '执行目录已变化。切回原目录才可继续。' : project.review ? '分工已生成。点击岗位检查任务和读写权限，确认后才会执行。' : blocked ? `${blocked.name} 需要处理，点击该节点查看原因或重试。` : nodes().some(n => n.state === 'paused') ? '已暂停。继续执行会重新请求模型，不会撤销已有改动。' : '');
    set('hint', hint); ui('hint').hidden = !hint;
    ui('add').disabled = running() || nodes().length >= 8 || (nodes()[0].kind === 'plan' && nodes()[0].state !== 'done');
    const complete = done === nodes().length;
    ui('run').disabled = !running() && (complete || !!blocked || project.root !== data.root);
    set('run', running() ? '暂停全部' : complete ? '全部已回复' : project.review ? '确认分工并执行' : '继续执行');
    paintCards(); drawLinks(); detail();
  }
  async function refresh(models) {
    try { receive(await call('blueprint', { op: models ? 'open' : 'state' })); }
    catch (err) { set('folder', err.message); toast(err.message, true); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(!initialized); });
  void refresh(true);
  return { show, receive };
};
