// Blueprint 2.0 (自由蓝图) Frontend — Pure flat-peer tree canvas (竖排/横排), single-click to open node Chat,
// drag-to-reparent/reorder, pending gray proposal cards, Inbox (收件箱), version history, and resizable ChatWidget workspace.
window.mountBlueprint = function (api) {
  'use strict';
  const { $, el, svg, icon, call, toast, openFile, dur, showCanvas, selectTab } = api;
  const ui = id => $('bp-' + id);
  const canvas = ui('canvas');
  const viewport = ui('viewport');
  const world = ui('world');
  const edgesSvg = ui('edges');
  const nodesLayer = ui('nodes');

  const CARD_W = 240;
  const CARD_H = 114;
  const VGAP_X = 32;
  const VGAP_Y = 58;
  const HGAP_X = 68;
  const HGAP_Y = 26;
  const MIN_ZOOM = 0.35;
  const MAX_ZOOM = 1.8;

  const status = {
    ready: '待启动', running: '在做', stopping: '停止中', done: '已交付', paused: '已暂停', error: '出错',
    wait: '等上层', ask: '等你回答', confirm: '待审批', review: '待确认方案', skipped: '已跳过',
    storage: '存储异常', unavailable: '目录不可用'
  };

  let state, project, selected = null, mode = 'plan', tab = 'chat', creating = false, sending = false;
  let modalAction = null, modalModel = null, modalType = 'agent';
  let lastRequest = '', picking = false, inboxCollapsed = false, fileScope = 'node';
  let persistTimer, fitFrame;
  let nodeMap = new Map();
  let layoutBoxes = new Map();
  let cam = { x: 60, y: 48, z: 1 };
  let panState = null, dragNodeState = null, suppressNextCardClick = false;
  let detailWidth = Number(api.canvasViews?.__detailWidth) || 430;

  const nodes = () => project?.nodes || [];
  const find = id => nodeMap.get(id) || nodes().find(n => n.number === id);
  const busy = n => Boolean(n && ['running', 'stopping'].includes(n.state));
  const running = () => nodes().some(busy);
  const runningNodes = () => nodes().filter(busy);
  const pendingFor = n => state?.pending?.find(q => q.channel === n.id);
  const ready = n => (n.deps || []).every(id => find(id)?.skipped ? ready(find(id)) : find(id)?.state === 'done');
  const readOnly = n => state?.permission === 'readonly' || project?.readOnly || n.readOnly || n.permission === 'readonly';
  const fmt = s => String(s || '').replace(/\s+/g, ' ').trim();
  const baseName = p => {
    const s = String(p || '').replace(/[\\/]+$/, '');
    return s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1) || s;
  };

  function roleKeyOf(n) {
    if (!n) return 'agent';
    if (n.master === 'plan' || n.kind === 'plan') return 'plan';
    if (n.master === 'spark' || n.kind === 'think') return 'spark';
    if (n.type === 'expert') return 'expert';
    return 'agent';
  }

  function roleBadgeText(n) {
    const rk = roleKeyOf(n);
    const label = rk === 'plan' ? 'PLAN' : rk === 'spark' ? 'SPARK' : rk === 'expert' ? (n.master || 'EXPERT').toUpperCase() : 'AGENT';
    return `${label} · ${n.number || 'N?'}`;
  }

  function visual(n) {
    if (n.skipped) return 'skipped';
    const req = pendingFor(n);
    if (req) return req.kind === 'confirm' ? 'confirm' : 'ask';
    if ((project?.proposals?.some(pr => pr.fromNodeId === n.id) || (project?.review && n.kind === 'plan')) && n.state === 'done') {
      return 'review';
    }
    return n.state === 'ready' && !ready(n) ? 'wait' : n.state;
  }

  function railClassOf(v) {
    if (v === 'running' || v === 'stopping') return 's-run';
    if (v === 'ask' || v === 'confirm' || v === 'review') return 's-ask';
    if (v === 'done') return 's-done';
    if (v === 'error') return 's-err';
    if (v === 'paused') return 's-stop';
    return 's-idle';
  }

  // Match computeBlueprintSessionState in blueprint.mjs: waiting input > review > active run > error > idle > done.
  function projectState() {
    if (state.pending.length) return state.pending.some(q => q.kind === 'question') ? 'ask' : 'confirm';
    const phases = new Set(nodes().map(visual));
    if (project?.proposals?.length || phases.has('review')) return 'review';
    if (phases.has('running')) return 'running';
    if (phases.has('stopping')) return 'stopping';
    if (state.storageError) return 'storage';
    if (!state.rootAvailable) return 'unavailable';
    for (const phase of ['error', 'paused', 'ready', 'wait', 'done']) {
      if (phases.has(phase)) return phase;
    }
    return 'ready';
  }

  function updateTab(phase) {
    const button = ui('tab');
    const dot = ui('recent-dot');
    if (dot) dot.dataset.state = phase || '';
    if (!button || button.dataset.state === phase) return;
    button.dataset.state = phase;
    button.title = phase ? `画布 · ${status[phase] || ''}` : '画布';
  }

  const button = (label, fn, cls = 'wk-btn') => {
    const b = el('button', cls, label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  };
  const set = (id, value) => {
    const node = ui(id);
    if (node && node.textContent !== value) node.textContent = value;
  };
  const pressed = (b, yes) => b.setAttribute('aria-pressed', String(yes));

  // ---------------- Resizable Detail Sash ----------------
  function applyDetailWidth(w) {
    detailWidth = Math.max(320, Math.min(Math.round(innerWidth * 0.72), Math.round(w)));
    ui('detail').style.setProperty('--bp-detail-w', detailWidth + 'px');
  }
  applyDetailWidth(detailWidth);

  ui('resizer').addEventListener('pointerdown', ev => {
    ev.preventDefault();
    const startX = ev.clientX;
    const startW = ui('detail').getBoundingClientRect().width || detailWidth;
    ui('resizer').classList.add('is-dragging');
    ui('resizer').setPointerCapture?.(ev.pointerId);
    const onMove = me => {
      applyDetailWidth(startW + (startX - me.clientX));
      syncInput();
    };
    const onUp = () => {
      ui('resizer').classList.remove('is-dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      api.canvasViews.__detailWidth = detailWidth;
      api.persist();
      syncInput(true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  // ---------------- Native ChatWidget Slot Sync ----------------
  let inputFrame, lastInput, focusInput = false, refreshing = false;
  let retryTimer, retryKey, retries = 0;

  function finishInput(slot, ok, reason) {
    slot.removeAttribute('aria-busy');
    slot.replaceChildren();
    if (!ok) {
      const retry = el('button', 'wk-btn ghost', '对话组件未就绪，点击重试');
      retry.type = 'button';
      retry.title = reason || '';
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
      const slot = ui(home ? 'goal-slot' : 'chat-slot');
      const n = home ? null : find(selected);
      const r = slot.getBoundingClientRect();
      const pane = ui(home ? 'home' : 'detail').getBoundingClientRect();
      const hasOverlay = Boolean(document.querySelector(':popover-open')) || ui('dialog').open;
      const visible = state && !document.hidden && !ui('app').hidden && !hasOverlay &&
        innerWidth && innerHeight && pane.width && pane.height && r.width && r.height &&
        (home || (n && tab === 'chat'));
      const data = visible ? {
        id: project?.id || '',
        nodeId: n?.id,
        mode,
        box: {
          left: r.left / innerWidth,
          top: r.top / innerHeight,
          width: r.width / innerWidth,
          height: r.height / innerHeight,
          clipTop: Math.max(0, pane.top - r.top) / r.height,
          clipBottom: Math.max(0, r.bottom - pane.bottom) / r.height
        }
      } : {};
      const effModel = n ? (n.effectiveModel || n.model || project?.model) : null;
      const key = JSON.stringify([
        data,
        n && visible ? [
          n.id, n.currentVersion || 1, busy(n), ready(n), n.state, n.requestCount || 0, !!n.skipped,
          effModel?.vendor || '', effModel?.id || '',
          n.permission || '', project?.model?.vendor || '', project?.model?.id || ''
        ] : null
      ]);
      if (!visible && lastInput === undefined) return;
      if (lastInput === key && !focusInput && retryKey !== key) return;
      clearTimeout(retryTimer);
      retryKey = undefined;
      if (lastInput !== key || focusInput) retries = 0;
      lastInput = key;
      call('blueprint', { op: 'input', ...data, focus: focusInput }).then(ok => {
        if (lastInput !== key || !visible) return;
        if (!ok && retries < 3) {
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

  const slotsObserver = new ResizeObserver(() => syncInput());
  for (const id of ['goal-slot', 'chat-slot', 'task-bar', 'app', 'detail', 'home', 'create', 'modes']) {
    if (ui(id)) slotsObserver.observe(ui(id));
  }
  document.fonts.ready.then(() => syncInput());
  document.fonts.addEventListener('loadingdone', () => syncInput());
  for (const id of ['goal-slot', 'chat-slot']) {
    ui(id).onclick = () => {
      if (!state) {
        const retry = ui('goal-slot').querySelector('button');
        if (retry) { retry.disabled = true; retry.textContent = '正在重试…'; }
        void refresh();
        return;
      }
      focusInput = true;
      syncInput(true);
    };
  }
  for (const id of ['home', 'detail']) ui(id).addEventListener('scroll', syncInput, { passive: true });
  document.addEventListener('toggle', () => syncInput(true), true);
  new MutationObserver(() => syncInput(true)).observe(ui('dialog'), { attributes: true, attributeFilter: ['open'] });
  window.addEventListener('resize', () => {
    applyDetailWidth(detailWidth);
    syncInput();
  });

  // ---------------- Backend RPC Helpers ----------------
  async function send(op, data = {}) {
    if (sending && !['pause', 'startNode', 'mark', 'move', 'collapse', 'inboxDismiss'].includes(op)) return false;
    const lockUi = !['mark', 'move', 'collapse', 'inboxDismiss', 'direction'].includes(op);
    if (lockUi) sending = true;
    try {
      const pid = data.projectId || project?.id || '';
      const value = await call('blueprint', { op, id: pid, projectId: pid, ...data });
      receive(value);
      if (op === 'select' || op === 'createBlank' || op === 'openFolderProject') {
        creating = false;
        showCanvas();
      }
      return value;
    } catch (err) {
      toast(err.message, true);
      return false;
    } finally {
      if (lockUi) sending = false;
      syncInput();
    }
  }

  function webviewAnchorOf(anchor) {
    const b = anchor?.getBoundingClientRect?.();
    return b && innerWidth && innerHeight
      ? { left: b.left / innerWidth, right: b.right / innerWidth, top: b.top / innerHeight, bottom: b.bottom / innerHeight }
      : undefined;
  }

  function pickModelAt(anchor, options = {}) {
    return call('pickModel', { ...options, webviewAnchor: webviewAnchorOf(anchor) });
  }

  async function pickProjectModel(anchor) {
    if (!project || picking) return;
    picking = true;
    try {
      const ref = await pickModelAt(anchor, {
        current: project.model || undefined,
        title: `蓝图默认模型 · ${project.title || fmt(project.goal)}`
      });
      if (!ref?.vendor || !ref?.id) return;
      await send('projectModel', { model: { vendor: ref.vendor, id: ref.id, name: ref.name || ref.id } });
    } catch (err) {
      toast(err.message, true);
    } finally {
      picking = false;
    }
  }

  async function pickNodeModel(id, anchor) {
    const n = find(id);
    if (!n || busy(n) || picking) return;
    picking = true;
    try {
      const fallback = { key: 'blueprint', label: '跟随蓝图默认模型', description: project.model?.name || project.model?.id || '' };
      const ref = await pickModelAt(anchor, {
        current: n.model || undefined,
        title: `节点模型 · ${n.number} ${n.name}`,
        extras: [fallback],
        extraSelected: n.model ? undefined : fallback.key
      });
      if (!ref || !find(id)) return;
      if (ref.extra === fallback.key) await send('model', { nodeId: n.id, model: null });
      else if (ref.vendor && ref.id) await send('model', { nodeId: n.id, model: { vendor: ref.vendor, id: ref.id, name: ref.name || ref.id } });
    } catch (err) {
      toast(err.message, true);
    } finally {
      picking = false;
    }
  }

  async function openLocalFolderAsBlueprint() {
    try {
      const folder = await call('pickFolder', { title: '选择本地文件夹打开自由蓝图' });
      if (!folder) return;
      await send('openFolderProject', { root: folder, template: 'blank' });
    } catch (err) {
      toast(err.message, true);
    }
  }

  // ---------------- Popover Positioning Helper ----------------
  function openPopoverBelow(pop, anchor) {
    if (pop.matches(':popover-open')) {
      pop.hidePopover();
      return;
    }
    pop.showPopover();
    const r = anchor.getBoundingClientRect();
    const pw = pop.offsetWidth || 320;
    pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pw - 8)) + 'px';
    pop.style.top = Math.min(r.bottom + 5, innerHeight - 80) + 'px';
  }

  // ---------------- Blueprint Switcher Popover & Home Recent ----------------
  function renderSwitcherList() {
    const q = (ui('switch-q').value || '').trim().toLowerCase();
    const list = (state?.recent || []).filter(r => !q || `${r.title} ${r.goal} ${r.root}`.toLowerCase().includes(q));
    const frag = document.createDocumentFragment();
    if (!list.length) {
      frag.append(el('div', 'bp-pop-empty', q ? '没有匹配的蓝图' : '还没有蓝图，可新建或打开本地文件夹'));
      ui('switch-list').replaceChildren(frag);
      return;
    }
    for (const r of list) {
      const row = el('div', 'bp-pop-row' + (!creating && project?.id === r.id ? ' is-current' : ''));
      const dot = el('span', 'bp-live-dot');
      dot.dataset.state = r.phase || '';
      const main = el('div', 'bp-pop-row-main');
      main.append(
        el('div', 'bp-pop-row-title', r.title || r.goal || '未命名蓝图'),
        el('div', 'bp-pop-row-sub', [
          baseName(r.root),
          `${r.nodeCount || 0} 节点`,
          r.runningCount ? `在做 ${r.runningCount}` : '',
          r.inboxCount ? `等你 ${r.inboxCount}` : ''
        ].filter(Boolean).join(' · '))
      );
      const acts = el('div', 'bp-pop-row-acts');
      const renBtn = el('button', 'wk-icon-btn');
      renBtn.type = 'button';
      renBtn.title = '重命名蓝图';
      renBtn.append(icon('edit'));
      renBtn.onclick = ev => {
        ev.stopPropagation();
        ui('switcher').hidePopover();
        promptRenameProject(r);
      };
      const delBtn = el('button', 'wk-icon-btn');
      delBtn.type = 'button';
      delBtn.title = '删除这张蓝图';
      delBtn.append(icon('trash'));
      delBtn.onclick = ev => {
        ev.stopPropagation();
        ui('switcher').hidePopover();
        confirmDialog('删除蓝图？', `将移除蓝图「${r.title || r.goal}」的画布与对话会话记录，不会删除本地代码文件。`, () => send('deleteProject', { target: r.id }));
      };
      acts.append(renBtn, delBtn);
      row.append(dot, main, acts);
      row.onclick = () => {
        ui('switcher').hidePopover();
        if (project?.id === r.id) {
          creating = false;
          show();
        } else {
          void send('select', { target: r.id });
        }
      };
      frag.append(row);
    }
    ui('switch-list').replaceChildren(frag);
  }

  function promptRenameProject(rec) {
    set('heading', '重命名蓝图');
    set('desc', '修改这张蓝图的显示名称：');
    ui('fields').hidden = false;
    for (const child of ui('fields').children) child.hidden = true;
    const roleField = ui('role').closest('.wk-field');
    roleField.hidden = false;
    roleField.firstChild.textContent = '蓝图名称';
    ui('role').value = rec.title || rec.goal || '';
    ui('role').removeAttribute('aria-invalid');
    modalAction = async () => {
      const val = ui('role').value.trim();
      if (!val) return;
      await send('renameProject', { target: rec.id, title: val });
    };
    ui('dialog').showModal();
    ui('role').focus();
    ui('role').select();
  }

  function restoreDialogFields() {
    for (const child of ui('fields').children) child.hidden = false;
    const roleField = ui('role').closest('.wk-field');
    if (roleField) roleField.firstChild.textContent = '节点名称';
    ui('master-wrap').hidden = modalType !== 'expert';
  }

  function renderHomeRecent() {
    const box = ui('home-recent');
    const rec = state?.recent || [];
    box.hidden = !rec.length;
    if (!rec.length) { box.replaceChildren(); return; }
    const hd = el('div', 'bp-home-recent-hd', `最近的蓝图（${rec.length}）`);
    const grid = el('div', 'bp-home-grid');
    for (const r of rec.slice(0, 6)) {
      const card = el('div', 'bp-recent-card');
      const dot = el('span', 'bp-live-dot');
      dot.dataset.state = r.phase || '';
      const body = el('div', 'bp-recent-card-body');
      body.append(
        el('div', 'bp-recent-card-title', r.title || r.goal || '未命名蓝图'),
        el('div', 'bp-recent-card-meta', [baseName(r.root), `${r.nodeCount || 0} 节点`, r.runningCount ? `在做 ${r.runningCount}` : ''].filter(Boolean).join(' · '))
      );
      card.append(dot, body);
      card.onclick = () => {
        if (project?.id === r.id) { creating = false; show(); }
        else void send('select', { target: r.id });
      };
      grid.append(card);
    }
    box.replaceChildren(hd, grid);
  }

  // ---------------- Camera (Pan / Zoom / Fit) ----------------
  function applyCamera() {
    world.style.transform = `translate(${Math.round(cam.x)}px, ${Math.round(cam.y)}px) scale(${cam.z})`;
    set('zoom-pct', Math.round(cam.z * 100) + '%');
  }

  function rememberView() {
    if (!project) return;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      if (!project) return;
      api.canvasViews[project.id] = { cam: { ...cam } };
      api.persist();
    }, 200);
  }

  function zoomAt(nextZ, cx, cy) {
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZ));
    if (Math.abs(clamped - cam.z) < 0.001) return;
    const wx = (cx - cam.x) / cam.z;
    const wy = (cy - cam.y) / cam.z;
    cam.z = clamped;
    cam.x = cx - wx * cam.z;
    cam.y = cy - wy * cam.z;
    applyCamera();
    rememberView();
  }

  function fitView() {
    const rect = viewport.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (!layoutBoxes.size) {
      cam = { x: Math.round(rect.width / 2 - 110), y: Math.round(rect.height / 2 - 60), z: 1 };
      applyCamera();
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const b of layoutBoxes.values()) {
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w);
      maxY = Math.max(maxY, b.y + b.h);
    }
    const pad = 56;
    const bw = Math.max(180, maxX - minX + pad * 2);
    const bh = Math.max(140, maxY - minY + pad * 2);
    const z = Math.max(0.5, Math.min(1.05, Math.min(rect.width / bw, rect.height / bh)));
    cam.z = z;
    cam.x = Math.round((rect.width - (maxX - minX) * z) / 2 - minX * z);
    cam.y = Math.round(Math.max(40, (rect.height - (maxY - minY) * z) / 2) - minY * z);
    applyCamera();
    rememberView();
  }

  function fitSoon() {
    cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(() => fitView());
  }

  function ensureNodeInView(nodeId) {
    const box = layoutBoxes.get(nodeId);
    const rect = viewport.getBoundingClientRect();
    if (!box || !rect.width || !rect.height) return;
    const sx = box.x * cam.z + cam.x;
    const sy = box.y * cam.z + cam.y;
    const sw = box.w * cam.z;
    const sh = box.h * cam.z;
    if (sx < 20 || sy < 20 || sx + sw > rect.width - 20 || sy + sh > rect.height - 20) {
      cam.x = Math.round(rect.width / 2 - (box.x + box.w / 2) * cam.z);
      cam.y = Math.round(rect.height / 2 - (box.y + box.h / 2) * cam.z);
      applyCamera();
      rememberView();
    }
  }

  viewport.addEventListener('wheel', ev => {
    ev.preventDefault();
    const r = viewport.getBoundingClientRect();
    if (ev.ctrlKey || ev.metaKey || !ev.shiftKey) {
      const factor = Math.exp(-ev.deltaY * 0.0014);
      zoomAt(cam.z * factor, ev.clientX - r.left, ev.clientY - r.top);
    } else {
      cam.x -= ev.deltaX || ev.deltaY;
      applyCamera();
      rememberView();
    }
  }, { passive: false });

  viewport.addEventListener('pointerdown', ev => {
    if (ev.target.closest('.bp-card, .bp-root-add, .bp-empty-add')) return;
    if (ev.button !== 0 && ev.button !== 1) return;
    panState = { id: ev.pointerId, startX: ev.clientX, startY: ev.clientY, origX: cam.x, origY: cam.y, moved: false };
    viewport.classList.add('is-panning');
    viewport.setPointerCapture?.(ev.pointerId);
  });
  viewport.addEventListener('pointermove', ev => {
    if (!panState || ev.pointerId !== panState.id) return;
    const dx = ev.clientX - panState.startX;
    const dy = ev.clientY - panState.startY;
    if (Math.hypot(dx, dy) > 3) panState.moved = true;
    cam.x = panState.origX + dx;
    cam.y = panState.origY + dy;
    applyCamera();
  });
  viewport.addEventListener('pointerup', ev => {
    if (!panState || ev.pointerId !== panState.id) return;
    viewport.classList.remove('is-panning');
    const wasClick = !panState.moved;
    panState = null;
    rememberView();
    if (wasClick && ev.button === 0) {
      // Keep Chat open if user just pans, only focus canvas for keyboard shortcuts
      canvas.focus({ preventScroll: true });
    }
  });

  ui('zoom-in').onclick = () => {
    const r = viewport.getBoundingClientRect();
    zoomAt(cam.z * 1.2, r.width / 2, r.height / 2);
  };
  ui('zoom-out').onclick = () => {
    const r = viewport.getBoundingClientRect();
    zoomAt(cam.z / 1.2, r.width / 2, r.height / 2);
  };
  ui('zoom-pct').onclick = () => {
    const r = viewport.getBoundingClientRect();
    zoomAt(1, r.width / 2, r.height / 2);
  };
  ui('fit').onclick = () => fitView();
  canvas.addEventListener('keydown', ev => {
    if (ev.target !== canvas) return;
    if (ev.key === '.') { ev.preventDefault(); fitView(); }
    else if (ev.key === 'Escape') { inspect(null); }
  });

  // ---------------- Blueprint 2.0 Tree Layout & Rendering (排台树) ----------------
  function computeSubtreeIds(rootId) {
    const out = new Set([rootId]);
    let added = true;
    while (added) {
      added = false;
      for (const n of nodes()) {
        if (n.parent && out.has(n.parent) && !out.has(n.id)) {
          out.add(n.id);
          added = true;
        }
      }
    }
    return out;
  }

  function buildCombinedTree() {
    const collapsedSet = new Set(project?.collapsed || []);
    const deleteIds = new Set();
    const editMap = new Map();
    const propNewItems = [];
    for (const prop of project?.proposals || []) {
      for (const it of prop.nodes || []) {
        if (it.delete && it.targetId) deleteIds.add(it.targetId);
        else if (it.editId) editMap.set(it.editId, { ...it, proposalId: prop.id });
        else propNewItems.push({ ...it, proposalId: prop.id });
      }
    }

    const items = nodes().map(n => ({
      id: n.id,
      number: n.number,
      parent: n.parent || null,
      order: n.order || 0,
      isProposal: false,
      deleteProposed: deleteIds.has(n.id),
      editProposed: editMap.get(n.id) || null,
      raw: n
    }));

    const numToId = new Map(items.map(x => [x.number, x.id]));
    for (const pItem of propNewItems) {
      const pid = 'propnode_' + pItem.number;
      numToId.set(pItem.number, pid);
      items.push({
        id: pid,
        number: pItem.number,
        parent: null,
        afterNumber: pItem.afterNumber,
        order: 999,
        isProposal: true,
        proposalId: pItem.proposalId,
        raw: pItem
      });
    }
    for (const it of items) {
      if (it.isProposal) {
        it.parent = (!it.afterNumber || it.afterNumber === 'ROOT') ? null : (numToId.get(it.afterNumber) || null);
      }
    }

    const childrenMap = new Map();
    for (const it of items) {
      const k = it.parent || '__root__';
      if (!childrenMap.has(k)) childrenMap.set(k, []);
      childrenMap.get(k).push(it);
    }

    const countDescendants = id => {
      let total = 0;
      for (const c of (childrenMap.get(id) || [])) {
        total += 1 + countDescendants(c.id);
      }
      return total;
    };

    const isHoriz = project?.direction === 'horizontal';
    const gapX = isHoriz ? HGAP_X : VGAP_X;
    const gapY = isHoriz ? HGAP_Y : VGAP_Y;

    // Measure span along secondary axis (width in vertical mode, height in horizontal mode)
    const spanMap = new Map();
    const measure = item => {
      const kids = collapsedSet.has(item.id) ? [] : (childrenMap.get(item.id) || []);
      item.visibleKids = kids;
      item.totalChildren = (childrenMap.get(item.id) || []).length;
      item.hiddenCount = collapsedSet.has(item.id) ? countDescendants(item.id) : 0;
      if (!kids.length) {
        const baseSpan = isHoriz ? CARD_H : CARD_W;
        spanMap.set(item.id, baseSpan);
        return baseSpan;
      }
      let sum = 0;
      kids.forEach((k, idx) => {
        if (idx > 0) sum += isHoriz ? gapY : gapX;
        sum += measure(k);
      });
      const own = isHoriz ? CARD_H : CARD_W;
      const s = Math.max(own, sum);
      spanMap.set(item.id, s);
      return s;
    };

    const roots = childrenMap.get('__root__') || [];
    roots.forEach(r => measure(r));

    const boxes = new Map();
    const edges = [];

    const placeNode = (item, depth, startSecondary) => {
      const span = spanMap.get(item.id) || (isHoriz ? CARD_H : CARD_W);
      const x = isHoriz
        ? depth * (CARD_W + gapX)
        : Math.round(startSecondary + (span - CARD_W) / 2);
      const y = isHoriz
        ? Math.round(startSecondary + (span - CARD_H) / 2)
        : depth * (CARD_H + gapY);
      boxes.set(item.id, { x, y, w: CARD_W, h: CARD_H, item });

      let cursor = startSecondary + Math.max(0, (span - item.visibleKids.reduce((acc, k, idx) => acc + (idx ? (isHoriz ? gapY : gapX) : 0) + (spanMap.get(k.id) || 0), 0)) / 2);
      for (const child of item.visibleKids) {
        const cSpan = spanMap.get(child.id) || 0;
        placeNode(child, depth + 1, cursor);
        cursor += cSpan + (isHoriz ? gapY : gapX);
        edges.push({ from: item, to: child });
      }
    };

    let rootCursor = 0;
    for (const r of roots) {
      const rSpan = spanMap.get(r.id) || (isHoriz ? CARD_H : CARD_W);
      placeNode(r, 0, rootCursor);
      rootCursor += rSpan + (isHoriz ? gapY + 12 : gapX + 16);
    }

    return { items, roots, boxes, edges, isHoriz, rootEndCursor: rootCursor };
  }

  function orthogonalPath(a, b, isHoriz) {
    const R = 8;
    if (!isHoriz) {
      const x1 = a.x + a.w / 2;
      const y1 = a.y + a.h;
      const x2 = b.x + b.w / 2;
      const y2 = b.y;
      if (Math.abs(x1 - x2) < 1.5) return `M ${x1} ${y1} L ${x2} ${y2}`;
      const midY = Math.round((y1 + y2) / 2);
      const dirX = x2 > x1 ? 1 : -1;
      const r = Math.min(R, Math.abs(x2 - x1) / 2, Math.abs(midY - y1), Math.abs(y2 - midY));
      return [
        `M ${x1} ${y1}`,
        `L ${x1} ${midY - r}`,
        `Q ${x1} ${midY} ${x1 + dirX * r} ${midY}`,
        `L ${x2 - dirX * r} ${midY}`,
        `Q ${x2} ${midY} ${x2} ${midY + r}`,
        `L ${x2} ${y2}`
      ].join(' ');
    }
    const x1 = a.x + a.w;
    const y1 = a.y + a.h / 2;
    const x2 = b.x;
    const y2 = b.y + b.h / 2;
    if (Math.abs(y1 - y2) < 1.5) return `M ${x1} ${y1} L ${x2} ${y2}`;
    const midX = Math.round((x1 + x2) / 2);
    const dirY = y2 > y1 ? 1 : -1;
    const r = Math.min(R, Math.abs(y2 - y1) / 2, Math.abs(midX - x1), Math.abs(x2 - midX));
    return [
      `M ${x1} ${y1}`,
      `L ${midX - r} ${y1}`,
      `Q ${midX} ${y1} ${midX} ${y1 + dirY * r}`,
      `L ${midX} ${y2 - dirY * r}`,
      `Q ${midX} ${y2} ${midX + r} ${y2}`,
      `L ${x2} ${y2}`
    ].join(' ');
  }

  function buildCardElement(box) {
    const { item } = box;
    const n = item.raw;
    const isHoriz = project?.direction === 'horizontal';
    const vState = item.isProposal ? 'ready' : visual(n);
    const railCls = item.isProposal ? 's-idle' : railClassOf(vState);
    const roleKey = roleKeyOf(n);

    const card = el('article', [
      'bp-card',
      railCls,
      !item.isProposal && selected === n.id ? 'is-selected' : '',
      item.isProposal ? 'is-proposal' : '',
      item.deleteProposed ? 'is-delete-proposal' : '',
      !item.isProposal && n.mark ? `mark-${n.mark}` : '',
      item.totalChildren > 0 ? 'has-children' : ''
    ].filter(Boolean).join(' '));

    card.style.left = box.x + 'px';
    card.style.top = box.y + 'px';
    card.dataset.id = item.id;
    card.dataset.role = roleKey;
    card.dataset.dir = isHoriz ? 'horizontal' : 'vertical';

    // 1. Top Bar: Identity + Edit/Delete Tools
    const topBar = el('div', 'bp-card-top');
    const idLabel = el('span', 'bp-card-id', item.isProposal ? `待定 · ${roleBadgeText(n)}` : roleBadgeText(n));
    const topTools = el('div', 'bp-card-top-tools');

    if (item.isProposal) {
      const editBtn = el('button', 'bp-mini-btn', '✎');
      editBtn.type = 'button';
      editBtn.title = '调整这个方案节点';
      editBtn.onclick = ev => { ev.stopPropagation(); editProposalItem(item); };
      const delBtn = el('button', 'bp-mini-btn danger', '×');
      delBtn.type = 'button';
      delBtn.title = '从方案中去掉此项';
      delBtn.onclick = ev => {
        ev.stopPropagation();
        void send('proposalUpdate', { proposalId: item.proposalId, action: 'removeItem', itemNumber: n.number });
      };
      topTools.append(editBtn, delBtn);
    } else {
      const editBtn = el('button', 'bp-mini-btn', '⇄');
      editBtn.type = 'button';
      editBtn.title = '编辑节点或切换类型';
      editBtn.disabled = busy(n);
      editBtn.onclick = ev => { ev.stopPropagation(); editNode(n.id); };

      const delBtn = el('button', 'bp-mini-btn danger', '🗑');
      delBtn.type = 'button';
      delBtn.title = '删除节点';
      delBtn.onclick = ev => {
        ev.stopPropagation();
        confirmRemoveNode(n);
      };
      topTools.append(editBtn, delBtn);
    }
    topBar.append(idLabel, topTools);

    // 2. Body: Status Rail + Main Info
    const body = el('div', 'bp-card-body');
    const rail = el('div', `bp-rail ${railCls}`);
    if (railCls === 's-run') {
      const dots = el('span', 'bp-rail-dots');
      dots.append(el('i'), el('i'), el('i'));
      rail.append(dots);
    } else if (railCls === 's-done') {
      rail.textContent = '✓';
    } else if (railCls === 's-ask') {
      rail.textContent = '?';
    } else if (railCls === 's-err') {
      rail.textContent = '!';
    } else if (railCls === 's-stop') {
      rail.textContent = '‖';
    }

    const main = el('div', 'bp-card-main');
    const head = el('div', 'bp-card-head');
    const titleEl = el('span', 'bp-card-name', (item.editProposed ? `${n.name} (待改)` : n.name) || '未命名节点');
    head.append(titleEl);

    if (!item.isProposal) {
      const acts = el('div', 'bp-card-acts');
      const flagBtn = el('button', 'bp-mini-btn' + (n.mark ? ` active-${n.mark}` : ''), '⚑');
      flagBtn.type = 'button';
      flagBtn.title = n.mark === 'yellow' ? '已标黄（再点标红）' : n.mark === 'red' ? '已标红（再点取消）' : '标旗关注（黄 / 红）';
      flagBtn.onclick = ev => { ev.stopPropagation(); void send('mark', { nodeId: n.id }); };

      const verBtn = el('button', 'bp-mini-btn', n.versions?.length ? `v${n.currentVersion || 1}` : '↻');
      verBtn.type = 'button';
      verBtn.title = n.versions?.length ? `当前第 ${n.currentVersion || 1} 版 · 点击切换版本或重开` : '归档并重新开始此节点';
      verBtn.onclick = ev => { ev.stopPropagation(); openVersionMenu(n, verBtn); };

      const isBusy = busy(n);
      const playBtn = el('button', `bp-mini-btn ${isBusy ? 'stop-btn' : 'run-btn'}`, isBusy ? '■' : '▶');
      playBtn.type = 'button';
      playBtn.title = isBusy ? `停止 ${n.number}` : `启动 / 继续 ${n.number}`;
      playBtn.onclick = ev => {
        ev.stopPropagation();
        if (isBusy) void send('pause', { nodeId: n.id });
        else {
          inspect(n.id, 'chat');
          void send('startNode', { nodeId: n.id });
        }
      };

      acts.append(flagBtn, verBtn, playBtn);
      head.append(acts);
    }

    const descPreview = item.deleteProposed
      ? '此节点在方案中被标记为待删除'
      : n.error
        ? fmt(n.error)
        : n.stream
          ? fmt(n.stream).slice(-140)
          : (n.summary || fmt(n.task) || fmt(n.brief) || '点击打开对话交代任务…');
    const descEl = el('div', 'bp-card-desc', descPreview);

    const foot = el('div', 'bp-card-foot');
    const stateLabel = item.isProposal
      ? '待确认方案'
      : item.deleteProposed
        ? '待确认删除'
        : (status[vState] || vState);
    const stEl = el('span', 'bp-card-st', stateLabel);
    const badges = el('div', 'bp-card-badges');
    if (!item.isProposal && n.files?.length) {
      badges.append(el('span', 'bp-tiny-pill', `${n.files.length} 文件`));
    }
    if (!item.isProposal && n.notes?.length) {
      badges.append(el('span', 'bp-tiny-pill', `📨 ${n.notes.length}`));
    }
    if (!item.isProposal && n.model) {
      badges.append(el('span', 'bp-tiny-pill', n.model.name || n.model.id));
    }
    foot.append(stEl, badges);

    main.append(head, descEl, foot);
    body.append(rail, main);
    card.append(topBar, body);

    if (!item.isProposal) {
      if (item.totalChildren > 0) {
        const isCollapsed = (project?.collapsed || []).includes(n.id);
        const foldBtn = el('button', 'bp-card-fold', isCollapsed ? `▸ ${item.hiddenCount}` : '▾');
        foldBtn.type = 'button';
        foldBtn.title = isCollapsed ? `展开 ${item.hiddenCount} 个下游节点` : '折叠下游子树';
        foldBtn.onclick = ev => {
          ev.stopPropagation();
          void send('collapse', { ids: [n.id], collapsed: !isCollapsed });
        };
        card.append(foldBtn);
      }

      const addChildBtn = el('button', 'bp-card-add', '+');
      addChildBtn.type = 'button';
      addChildBtn.title = `在 ${n.number}「${n.name}」后面添加下游节点`;
      addChildBtn.onclick = ev => {
        ev.stopPropagation();
        addNode(n.id);
      };
      card.append(addChildBtn);

      // Single-click to open Chat + Drag-and-Drop to reparent/reorder!
      bindCardPointer(card, n);
    } else {
      card.onclick = () => editProposalItem(item);
    }

    return card;
  }

  function bindCardPointer(card, n) {
    card.addEventListener('pointerdown', ev => {
      if (ev.button !== 0) return;
      if (ev.target.closest('button')) return;
      ev.stopPropagation();
      const startX = ev.clientX;
      const startY = ev.clientY;
      let dragging = false;
      let ghost = null;
      let dropLine = null;
      let dropSpec = null;
      const subtree = computeSubtreeIds(n.id);

      const clearHighlights = () => {
        for (const elCard of nodesLayer.querySelectorAll('.bp-card.is-drop-parent')) {
          elCard.classList.remove('is-drop-parent');
        }
        if (dropLine) { dropLine.remove(); dropLine = null; }
      };

      const computeDropTarget = (clientX, clientY) => {
        clearHighlights();
        const r = viewport.getBoundingClientRect();
        const wx = (clientX - r.left - cam.x) / cam.z;
        const wy = (clientY - r.top - cam.y) / cam.z;
        const isHoriz = project?.direction === 'horizontal';

        // 1. Check if pointer is inside another valid node card -> reparent as child of that card
        for (const [tid, tbox] of layoutBoxes) {
          if (tbox.item.isProposal || subtree.has(tid)) continue;
          if (wx >= tbox.x && wx <= tbox.x + tbox.w && wy >= tbox.y && wy <= tbox.y + tbox.h) {
            const margin = isHoriz ? tbox.h * 0.22 : tbox.w * 0.22;
            const inCenter = isHoriz
              ? (wy >= tbox.y + margin && wy <= tbox.y + tbox.h - margin)
              : (wx >= tbox.x + margin && wx <= tbox.x + tbox.w - margin);
            if (inCenter) {
              const targetDom = nodesLayer.querySelector(`.bp-card[data-id="${CSS.escape(tid)}"]`);
              targetDom?.classList.add('is-drop-parent');
              return { parent: tid, order: 999, label: `挂到 ${tbox.item.number} 后面` };
            }
            // Near left/right (or top/bottom) edge of sibling -> insert before/after sibling under same parent!
            const targetParent = tbox.item.parent || null;
            const siblings = nodes().filter(s => s.id !== n.id && (s.parent || null) === targetParent);
            const idxInSibs = siblings.findIndex(s => s.id === tid);
            const before = isHoriz ? (wy < tbox.y + tbox.h / 2) : (wx < tbox.x + tbox.w / 2);
            const insertOrder = before ? Math.max(0, idxInSibs) : idxInSibs + 1;
            dropLine = el('div', 'bp-drop-line');
            if (isHoriz) {
              dropLine.style.left = tbox.x + 'px';
              dropLine.style.top = (before ? tbox.y - 8 : tbox.y + tbox.h + 5) + 'px';
              dropLine.style.width = tbox.w + 'px';
              dropLine.style.height = '3px';
            } else {
              dropLine.style.left = (before ? tbox.x - 10 : tbox.x + tbox.w + 7) + 'px';
              dropLine.style.top = tbox.y + 'px';
              dropLine.style.width = '3px';
              dropLine.style.height = tbox.h + 'px';
            }
            nodesLayer.append(dropLine);
            return { parent: targetParent, order: insertOrder, label: targetParent ? '调整同层顺序' : '排在顶层根行' };
          }
        }

        // 2. Dragged above/left of root row -> promote to root row
        if ((!isHoriz && wy < 40) || (isHoriz && wx < 40)) {
          if (n.parent !== null) {
            return { parent: null, order: 999, label: '移到顶层根行' };
          }
        }
        return null;
      };

      const onMove = me => {
        const dist = Math.hypot(me.clientX - startX, me.clientY - startY);
        if (!dragging && dist >= 6) {
          dragging = true;
          dragNodeState = { id: n.id };
          card.classList.add('is-dragging');
          ghost = el('div', 'bp-drag-ghost', `${n.number} · ${n.name}`);
          document.body.append(ghost);
        }
        if (!dragging) return;
        dropSpec = computeDropTarget(me.clientX, me.clientY);
        ghost.textContent = dropSpec ? `${n.number} · ${dropSpec.label}` : `${n.number} · ${n.name}`;
        ghost.style.left = (me.clientX + 12) + 'px';
        ghost.style.top = (me.clientY + 12) + 'px';
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        clearHighlights();
        if (ghost) ghost.remove();
        card.classList.remove('is-dragging');
        dragNodeState = null;

        if (!dragging) {
          // Crisp single-click -> immediately open node Chat!
          focusInput = true;
          inspect(n.id, 'chat');
          return;
        }
        suppressNextCardClick = true;
        setTimeout(() => { suppressNextCardClick = false; }, 50);
        if (dropSpec) {
          void send('move', { nodeId: n.id, parent: dropSpec.parent, order: dropSpec.order });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    card.addEventListener('click', ev => {
      if (suppressNextCardClick || ev.target.closest('button')) return;
      inspect(n.id, 'chat');
    });
  }

  function renderTreeCanvas() {
    if (!project || dragNodeState) return;
    const { boxes, edges, isHoriz, roots, rootEndCursor } = buildCombinedTree();
    layoutBoxes = boxes;

    // 1. Render Orthogonal SVG Connectors
    const edgeFrag = document.createDocumentFragment();
    for (const e of edges) {
      const a = boxes.get(e.from.id);
      const b = boxes.get(e.to.id);
      if (!a || !b) continue;
      const toRaw = e.to.raw;
      const cls = e.to.isProposal
        ? 'bp-edge is-proposal'
        : busy(toRaw)
          ? 'bp-edge is-live'
          : toRaw.state === 'done'
            ? 'bp-edge is-done'
            : 'bp-edge';
      edgeFrag.append(svg('path', { class: cls, d: orthogonalPath(a, b, isHoriz) }));
    }
    edgesSvg.replaceChildren(edgeFrag);

    // 2. Render Node Cards + Root Add / Empty Add
    const nodeFrag = document.createDocumentFragment();
    for (const box of boxes.values()) {
      nodeFrag.append(buildCardElement(box));
    }

    if (!boxes.size) {
      const emptyBtn = el('button', 'bp-empty-add', '＋ 添加第一个节点');
      emptyBtn.type = 'button';
      emptyBtn.style.left = '0px';
      emptyBtn.style.top = '0px';
      emptyBtn.onclick = () => addNode(null);
      layoutBoxes.set('__empty__', { x: 0, y: 0, w: 220, h: 104 });
      nodeFrag.append(emptyBtn);
    } else if (roots.length > 0) {
      const rootAdd = el('button', 'bp-root-add' + (isHoriz ? ' is-horizontal' : ''), '+');
      rootAdd.type = 'button';
      rootAdd.title = '在顶层并排新增一个根节点';
      if (isHoriz) {
        rootAdd.style.left = '0px';
        rootAdd.style.top = Math.round(rootEndCursor) + 'px';
      } else {
        rootAdd.style.left = Math.round(rootEndCursor) + 'px';
        rootAdd.style.top = '0px';
      }
      rootAdd.onclick = () => addNode(null);
      nodeFrag.append(rootAdd);
    }

    nodesLayer.replaceChildren(nodeFrag);
    applyCamera();
    renderInbox();
    renderProposalBar();
  }

  // ---------------- Inbox (收件箱) & Proposal Bar ----------------
  function collectInboxItems() {
    const out = [];
    const seenNodeKinds = new Set();
    for (const q of state?.pending || []) {
      const n = find(q.channel);
      if (!n) continue;
      const key = `${n.id}:ask`;
      seenNodeKinds.add(key);
      out.push({
        id: q.id,
        nodeId: n.id,
        number: n.number,
        nodeName: n.name,
        tag: q.kind === 'confirm' ? '待审批' : '等你回答',
        text: q.kind === 'confirm' ? '等待批准工具权限' : '节点正在等你回答问题',
        dismissible: false
      });
    }
    for (const item of project?.inbox || []) {
      if (item.kind === 'ask' && seenNodeKinds.has(`${item.nodeId}:ask`)) continue;
      out.push({
        id: item.id,
        nodeId: item.nodeId,
        number: item.number,
        nodeName: item.nodeName,
        tag: item.kind === 'proposal' ? '待确认方案' : item.kind === 'confirm' ? '待审批' : '等你拍板',
        text: item.text || '',
        dismissible: item.kind === 'question'
      });
    }
    return out;
  }

  function renderInbox() {
    const box = ui('inbox');
    const items = collectInboxItems();
    box.hidden = !items.length;
    if (!items.length) { box.replaceChildren(); return; }

    const head = el('div', 'bp-inbox-head');
    head.append(
      el('span', '', `📥 收件箱 · 等你 ${items.length} 件`),
      el('span', 'wk-muted wk-xs', inboxCollapsed ? '展开 ▾' : '收起 ▴')
    );
    head.onclick = () => { inboxCollapsed = !inboxCollapsed; renderInbox(); };

    const frag = document.createDocumentFragment();
    frag.append(head);
    if (!inboxCollapsed) {
      const list = el('div', 'bp-inbox-list');
      for (const it of items) {
        const row = el('div', 'bp-inbox-item');
        const body = el('div', 'bp-inbox-item-body');
        const top = el('div', 'bp-inbox-item-top');
        top.append(el('span', '', `${it.number} ${it.nodeName}`), el('span', 'bp-inbox-tag', it.tag));
        body.append(top, el('div', 'bp-inbox-item-txt', it.text));
        row.append(body);
        if (it.dismissible) {
          const xBtn = el('button', 'bp-mini-btn', '×');
          xBtn.type = 'button';
          xBtn.title = '忽略此条提醒';
          xBtn.onclick = ev => { ev.stopPropagation(); void send('inboxDismiss', { itemId: it.id }); };
          row.append(xBtn);
        }
        row.onclick = () => {
          if (it.nodeId && find(it.nodeId)) {
            ensureNodeInView(it.nodeId);
            focusInput = true;
            inspect(it.nodeId, 'chat');
          }
        };
        list.append(row);
      }
      frag.append(list);
    }
    box.replaceChildren(frag);
  }

  function renderProposalBar() {
    const bar = ui('proposal-bar');
    const props = project?.proposals || [];
    const legacyReview = !props.length && project?.review;
    bar.hidden = !props.length && !legacyReview;
    if (bar.hidden) { bar.replaceChildren(); return; }

    const firstProp = props[0];
    const totalCount = props.reduce((s, p) => s + (p.nodes?.length || 0), 0);
    const label = firstProp
      ? `${firstProp.fromNumber || 'AI'} 提出了 ${totalCount} 项节点方案：${firstProp.summary || ''}`
      : '请核对分工节点，确认后即可启动执行';

    const txt = el('span', 'bp-proposal-bar-text', label);
    txt.title = label;

    const frag = document.createDocumentFragment();
    frag.append(txt);

    if (firstProp) {
      frag.append(
        button('＋ 加一项', () => addProposalItemDialog(firstProp), 'wk-btn ghost sm'),
        button('不要', () => void send('proposalReject', { proposalId: firstProp.id }), 'wk-btn ghost sm'),
        button('确认', () => void send('proposalConfirm', { proposalId: firstProp.id, autoStart: false }), 'wk-btn sm'),
        button('确认并启动', () => void send('proposalConfirm', { proposalId: firstProp.id, autoStart: true }), 'wk-btn primary sm')
      );
    } else {
      frag.append(
        button('确认并启动', () => void send('run', { confirm: true }), 'wk-btn primary sm')
      );
    }
    bar.replaceChildren(frag);
  }

  // ---------------- Version History & Remove Confirmations ----------------
  let verTargetNode = null;
  function openVersionMenu(n, anchor) {
    verTargetNode = n;
    set('ver-title', `${n.number}「${n.name}」· 当前第 ${n.currentVersion || 1} 版`);
    const list = ui('ver-list');
    const frag = document.createDocumentFragment();
    const vers = n.versions || [];
    if (!vers.length) {
      frag.append(el('div', 'bp-pop-empty', '尚无归档旧版。点下方按钮可将当前对话存为第 1 版并开启干净的新会话。'));
    } else {
      for (const v of [...vers].reverse()) {
        const isCur = v.version === n.currentVersion;
        const row = el('div', 'bp-pop-row' + (isCur ? ' is-current' : ''));
        const main = el('div', 'bp-pop-row-main');
        const timeStr = v.createdAt ? new Date(v.createdAt).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '';
        main.append(
          el('div', 'bp-pop-row-title', `${v.label || `第 ${v.version} 版`}${isCur ? '（当前）' : ''}`),
          el('div', 'bp-pop-row-sub', [timeStr, `${v.msgCount || 0} 条消息`].filter(Boolean).join(' · '))
        );
        row.append(main);
        if (!isCur) {
          row.onclick = () => {
            ui('ver-pop').hidePopover();
            void send('switchVersion', { nodeId: n.id, version: v.version });
          };
        }
        frag.append(row);
      }
    }
    list.replaceChildren(frag);
    openPopoverBelow(ui('ver-pop'), anchor);
  }

  ui('ver-reset').onclick = () => {
    ui('ver-pop').hidePopover();
    if (!verTargetNode) return;
    void send('reset', { nodeId: verTargetNode.id });
  };

  function confirmDialog(title, description, onOk) {
    set('heading', title);
    set('desc', description);
    ui('fields').hidden = true;
    ui('desc').classList.remove('bp-error');
    modalAction = onOk;
    ui('dialog').showModal();
    ui('ok').focus();
  }

  function confirmRemoveNode(n) {
    const sub = computeSubtreeIds(n.id);
    const childCount = sub.size - 1;
    const msg = childCount > 0
      ? `将同时删除 ${n.number}「${n.name}」及其下属的 ${childCount} 个子节点（共 ${sub.size} 个节点），不会删除本地代码文件。`
      : `将从画布删除节点 ${n.number}「${n.name}」及其会话记录，不会删除本地代码文件。`;
    confirmDialog('删除节点？', msg, async () => {
      if (selected && sub.has(selected)) selected = null;
      await send('remove', { nodeId: n.id, cascade: true });
    });
  }

  // ---------------- Add / Edit Node Modal ----------------
  function setModalType(t, customMaster = '') {
    modalType = ['agent', 'plan', 'spark', 'expert'].includes(t) ? t : 'agent';
    for (const b of ui('modal-types').querySelectorAll('button')) {
      pressed(b, b.dataset.ntype === modalType);
    }
    ui('master-wrap').hidden = modalType !== 'expert';
    if (modalType === 'expert' && customMaster) ui('master').value = customMaster;
    if (modalType === 'plan' || modalType === 'spark' || modalType === 'expert') {
      ui('ro').checked = true;
    } else if (modalType === 'agent') {
      ui('ro').checked = false;
    }
  }

  for (const b of ui('modal-types').querySelectorAll('button')) {
    b.onclick = () => setModalType(b.dataset.ntype);
  }

  ui('modal-model').onclick = async () => {
    if (picking) return;
    picking = true;
    try {
      const fallback = { key: 'blueprint', label: '跟随蓝图默认模型', description: project?.model?.name || project?.model?.id || '' };
      const ref = await pickModelAt(ui('modal-model'), {
        current: modalModel || undefined,
        title: '选择节点模型',
        extras: [fallback],
        extraSelected: modalModel ? undefined : fallback.key
      });
      if (!ref) return;
      if (ref.extra === fallback.key) modalModel = null;
      else if (ref.vendor && ref.id) modalModel = { vendor: ref.vendor, id: ref.id, name: ref.name || ref.id };
      set('modal-model', `模型：${modalModel ? (modalModel.name || modalModel.id) : '跟随蓝图'}`);
    } catch (err) {
      toast(err.message, true);
    } finally {
      picking = false;
    }
  };

  function addNode(parentId) {
    if (!project) return;
    restoreDialogFields();
    const parentNode = parentId ? find(parentId) : null;
    const nextNum = 'N' + (Number(project.nextSeq) || nodes().length);
    set('heading', `添加节点 · ${nextNum}`);
    set('desc', parentNode ? `挂在 ${parentNode.number}「${parentNode.name}」后面` : '添加到顶层根行');
    ui('fields').hidden = false;
    setModalType('agent');
    ui('role').value = '';
    ui('task').value = '';
    ui('brief').value = '';
    modalModel = null;
    set('modal-model', '模型：跟随蓝图');
    ui('inherit-wrap').hidden = !parentNode;
    ui('inherit').checked = Boolean(parentNode);
    for (const id of ['role', 'task']) ui(id).removeAttribute('aria-invalid');
    ui('desc').classList.remove('bp-error');

    modalAction = async () => {
      const name = ui('role').value.trim();
      const task = ui('task').value.trim() || ui('brief').value.trim().slice(0, 160);
      const brief = ui('brief').value.trim() || task;
      const type = modalType === 'agent' ? 'agent' : 'expert';
      const master = modalType === 'plan' ? 'plan' : modalType === 'spark' ? 'spark' : modalType === 'expert' ? (ui('master').value.trim() || 'expert') : '';
      const existingIds = new Set(nodes().map(x => x.id));
      const ok = await send('add', {
        parent: parentNode ? parentNode.id : null,
        noParent: !parentNode,
        type,
        master,
        name,
        task,
        brief,
        readOnly: ui('ro').checked,
        inheritContext: Boolean(parentNode && ui('inherit').checked),
        ...(modalModel ? { model: modalModel } : {})
      });
      if (!ok) return;
      const created = nodes().find(x => !existingIds.has(x.id));
      if (created) {
        focusInput = true;
        inspect(created.id, 'chat');
      }
    };
    ui('dialog').showModal();
    ui('role').focus();
  }

  function editNode(id) {
    const n = find(id);
    if (!n || busy(n)) return;
    restoreDialogFields();
    set('heading', `编辑节点 · ${n.number}`);
    set('desc', '');
    ui('fields').hidden = false;
    const rk = roleKeyOf(n);
    setModalType(rk, n.master);
    ui('role').value = n.name || '';
    ui('task').value = n.task || '';
    ui('brief').value = n.brief || n.task || '';
    ui('ro').checked = Boolean(n.readOnly);
    modalModel = n.model || null;
    set('modal-model', `模型：${modalModel ? (modalModel.name || modalModel.id) : '跟随蓝图'}`);
    ui('inherit-wrap').hidden = true;
    for (const fId of ['role', 'task']) ui(fId).removeAttribute('aria-invalid');
    ui('desc').classList.remove('bp-error');

    modalAction = async () => {
      const name = ui('role').value.trim();
      const task = ui('task').value.trim() || ui('brief').value.trim().slice(0, 160);
      const brief = ui('brief').value.trim() || task;
      const type = modalType === 'agent' ? 'agent' : 'expert';
      const master = modalType === 'plan' ? 'plan' : modalType === 'spark' ? 'spark' : modalType === 'expert' ? (ui('master').value.trim() || 'expert') : '';
      await send('edit', { nodeId: n.id, type, master, name, task, brief, readOnly: ui('ro').checked });
      if ((modalModel?.id || '') !== (n.model?.id || '')) {
        await send('model', { nodeId: n.id, model: modalModel });
      }
    };
    ui('dialog').showModal();
    ui('role').focus();
  }

  function editProposalItem(item) {
    const pNode = item.raw;
    restoreDialogFields();
    set('heading', `调整待定方案节点 · ${pNode.number}`);
    set('desc', '确认前可自由修改名称、类型或重点交代：');
    ui('fields').hidden = false;
    setModalType(roleKeyOf(pNode), pNode.master);
    ui('role').value = pNode.name || '';
    ui('task').value = pNode.task || '';
    ui('brief').value = pNode.brief || pNode.task || '';
    ui('ro').checked = Boolean(pNode.readOnly);
    ui('inherit-wrap').hidden = true;
    ui('modal-model').hidden = true;
    modalAction = async () => {
      ui('modal-model').hidden = false;
      const type = modalType === 'agent' ? 'agent' : 'expert';
      const master = modalType === 'plan' ? 'plan' : modalType === 'spark' ? 'spark' : modalType === 'expert' ? (ui('master').value.trim() || 'expert') : '';
      await send('proposalUpdate', {
        proposalId: item.proposalId,
        action: 'editItem',
        itemNumber: pNode.number,
        name: ui('role').value.trim(),
        task: ui('task').value.trim(),
        brief: ui('brief').value.trim(),
        type,
        master,
        readOnly: ui('ro').checked
      });
    };
    ui('dialog').showModal();
    ui('role').focus();
  }

  function addProposalItemDialog(prop) {
    restoreDialogFields();
    set('heading', '向方案补充节点');
    set('desc', `补充到方案 ${prop.id} 中：`);
    ui('fields').hidden = false;
    setModalType('agent');
    ui('role').value = '';
    ui('task').value = '';
    ui('brief').value = '';
    ui('inherit-wrap').hidden = true;
    ui('modal-model').hidden = true;
    modalAction = async () => {
      ui('modal-model').hidden = false;
      const type = modalType === 'agent' ? 'agent' : 'expert';
      const master = modalType === 'plan' ? 'plan' : modalType === 'spark' ? 'spark' : modalType === 'expert' ? (ui('master').value.trim() || 'expert') : '';
      await send('proposalUpdate', {
        proposalId: prop.id,
        action: 'addItem',
        name: ui('role').value.trim() || '补充节点',
        task: ui('task').value.trim() || ui('brief').value.trim(),
        brief: ui('brief').value.trim(),
        type,
        master,
        readOnly: ui('ro').checked
      });
    };
    ui('dialog').showModal();
    ui('role').focus();
  }

  ui('form').onsubmit = async e => {
    e.preventDefault();
    if (!ui('fields').hidden) {
      if (!ui('role').value.trim()) {
        ui('role').setAttribute('aria-invalid', 'true');
        set('desc', '请填写名称。');
        ui('desc').classList.add('bp-error');
        ui('role').focus();
        return;
      }
      if (!ui('task').closest('.wk-field').hidden && !ui('task').value.trim() && !ui('brief').value.trim()) {
        ui('task').setAttribute('aria-invalid', 'true');
        set('desc', '请至少填写卡片简述或重点交代。');
        ui('desc').classList.add('bp-error');
        ui('task').focus();
        return;
      }
    }
    ui('modal-model').hidden = false;
    ui('dialog').close();
    if (modalAction) await modalAction();
  };
  ui('fields').oninput = e => e.target.removeAttribute('aria-invalid');
  ui('dialog-close').onclick = ui('dismiss').onclick = () => {
    ui('modal-model').hidden = false;
    ui('dialog').close();
  };

  // ---------------- Right Workspace Detail (4 Tabs: 对话 / 节点信息 / 文件廊 / 轨迹) ----------------
  function inspect(id, page = 'chat') {
    if (selected !== id) {
      selected = id;
      tab = page || 'chat';
    } else if (page) {
      tab = page;
    }
    if (id && find(id)) {
      void call('blueprint', { op: 'openChat', id: project.id, projectId: project.id, nodeId: id }).catch(() => {});
    }
    renderTreeCanvas();
    detail();
  }

  for (const b of ui('detail').querySelectorAll('[data-tab]')) {
    b.onclick = () => {
      tab = b.dataset.tab;
      if (tab === 'chat') focusInput = true;
      detail();
    };
  }

  const detailLog = ui('log');
  const taskBar = ui('task-bar');
  const chatSlot = ui('chat-slot');
  let lastTaskSig = '';

  function renderInfoTab(n) {
    const frag = document.createDocumentFragment();

    // Section 1: Identity & Tree Position
    const secMeta = el('section', 'bp-sec');
    secMeta.append(el('div', 'bp-sec-hd', '节点身份与位置'));
    const kv = el('div', 'bp-kv-grid');
    kv.append(el('span', '', '固定编号'), el('b', '', `${n.number}（删除不复用）`));
    kv.append(el('span', '', '当前状态'), el('span', '', status[visual(n)] || n.state));

    // Parent selector
    const parentSel = el('select', 'wk-select');
    const rootOpt = el('option', '', '无（顶层根节点）');
    rootOpt.value = '';
    parentSel.append(rootOpt);
    const subIds = computeSubtreeIds(n.id);
    for (const cand of nodes()) {
      if (subIds.has(cand.id)) continue;
      const opt = el('option', '', `接在 ${cand.number}「${cand.name}」后面`);
      opt.value = cand.id;
      if (n.parent === cand.id) opt.selected = true;
      parentSel.append(opt);
    }
    parentSel.onchange = () => void send('move', { nodeId: n.id, parent: parentSel.value || null });
    kv.append(el('span', '', '上一层'), parentSel);

    const kids = nodes().filter(x => x.parent === n.id);
    kv.append(el('span', '', '下游节点'), el('span', '', kids.length ? kids.map(k => `${k.number}「${k.name}」`).join('、') : '暂无'));

    const effModel = n.effectiveModel || n.model || project.model;
    const modelRow = el('div', 'wk-row');
    const mBtn = button(
      `${n.model ? '' : '跟随蓝图 · '}${effModel?.name || effModel?.id || '选择模型'}`,
      () => void pickNodeModel(n.id, mBtn),
      'wk-btn ghost sm'
    );
    mBtn.disabled = busy(n);
    modelRow.append(mBtn);
    kv.append(el('span', '', '节点模型'), modelRow);
    secMeta.append(kv);
    frag.append(secMeta);

    // Section 2: Brief & .blueprint/节点/N#.md Editor
    const secBrief = el('section', 'bp-sec');
    const hdBrief = el('div', 'bp-sec-hd');
    hdBrief.append(el('span', '', `重点交代（.blueprint/节点/${n.number}.md）`));
    if (project.root) {
      const openMdBtn = button('打开 .md 文件', () => openFile(`${project.root.replace(/[\\/]+$/, '')}/.blueprint/节点/${n.number}.md`), 'wk-btn ghost sm');
      hdBrief.append(openMdBtn);
    }
    const nameIn = el('input', 'wk-input');
    nameIn.value = n.name || '';
    nameIn.placeholder = '节点名称';
    const taskIn = el('input', 'wk-input');
    taskIn.value = n.task || '';
    taskIn.placeholder = '卡片简述（1-2 句）';
    const briefArea = el('textarea', 'wk-textarea');
    briefArea.rows = 5;
    briefArea.value = n.brief || n.task || '';
    briefArea.placeholder = '详细职责边界、文件范围、接口契约…';

    const roWrap = el('label', 'wk-switch-label');
    const roCheck = el('input', 'wk-switch');
    roCheck.type = 'checkbox';
    roCheck.checked = Boolean(n.readOnly);
    roWrap.append(roCheck, document.createTextNode(' 只读模式（不改文件、不跑写命令）'));

    const saveRow = el('div', 'wk-row');
    const saveBtn = button('保存节点信息', () => {
      void send('edit', {
        nodeId: n.id,
        name: nameIn.value.trim() || n.name,
        task: taskIn.value.trim() || briefArea.value.trim().slice(0, 160),
        brief: briefArea.value.trim(),
        readOnly: roCheck.checked
      });
    }, 'wk-btn primary sm');
    saveBtn.disabled = busy(n);
    saveRow.append(roWrap, el('span', 'wk-spacer'), saveBtn);
    secBrief.append(hdBrief, nameIn, taskIn, briefArea, saveRow);
    frag.append(secBrief);

    // Section 3: Version Switcher
    const secVer = el('section', 'bp-sec');
    const hdVer = el('div', 'bp-sec-hd');
    hdVer.append(
      el('span', '', `会话版本（当前第 ${n.currentVersion || 1} 版）`),
      button('归档并重开新版', () => void send('reset', { nodeId: n.id }), 'wk-btn ghost sm')
    );
    secVer.append(hdVer);
    if (!n.versions?.length) {
      secVer.append(el('div', 'wk-muted wk-small', '每次「重开新版」会自动把旧对话完整保存为一个历史版本，可随时一键切回。'));
    } else {
      for (const v of [...n.versions].reverse()) {
        const isCur = v.version === n.currentVersion;
        const row = el('div', 'wk-row');
        row.append(
          el('b', 'wk-small', v.label || `第 ${v.version} 版`),
          el('span', 'wk-muted wk-xs wk-flex1', `${v.msgCount || 0} 条消息`),
          isCur
            ? el('span', 'wk-muted wk-xs', '当前使用')
            : button('切回此版', () => void send('switchVersion', { nodeId: n.id, version: v.version }), 'wk-btn ghost sm')
        );
        secVer.append(row);
      }
    }
    frag.append(secVer);
    return frag;
  }

  function renderFilesTab(n) {
    const frag = document.createDocumentFragment();
    const topRow = el('div', 'wk-row');
    const seg = el('div', 'wk-seg');
    const bNode = button(`本节点 (${n.files?.length || 0})`, () => { fileScope = 'node'; detail(); }, '');
    const allFiles = [];
    const seen = new Set();
    for (const x of nodes()) {
      for (const f of x.files || []) {
        if (!seen.has(f.path)) { seen.add(f.path); allFiles.push({ ...f, owner: `${x.number} ${x.name}` }); }
      }
    }
    const bAll = button(`全蓝图 (${allFiles.length})`, () => { fileScope = 'all'; detail(); }, '');
    pressed(bNode, fileScope === 'node');
    pressed(bAll, fileScope === 'all');
    seg.append(bNode, bAll);
    topRow.append(seg, el('span', 'wk-spacer'));
    if (project.root) {
      topRow.append(button('分工表.md', () => openFile(`${project.root.replace(/[\\/]+$/, '')}/.blueprint/分工表.md`), 'wk-btn ghost sm'));
    }
    frag.append(topRow);

    const list = fileScope === 'all' ? allFiles : (n.files || []).map(f => ({ ...f, owner: '' }));
    const sec = el('section', 'bp-sec');
    if (!list.length) {
      sec.append(el('div', 'wk-muted wk-small', fileScope === 'all' ? '当前蓝图还没有记录到文件改动。' : '本节点还没有改动或交付文件。'));
    } else {
      for (const f of list) {
        const row = button('', () => openFile(f.path), 'fr');
        row.title = f.path;
        row.append(
          icon('file'),
          el('span', 'wk-ellipsis wk-flex1', f.relPath || f.path),
          el('span', 'wk-muted wk-xs', [f.owner, f.action].filter(Boolean).join(' · '))
        );
        sec.append(row);
      }
    }
    frag.append(sec);
    return frag;
  }

  function renderToolsTab(n) {
    const frag = document.createDocumentFragment();

    // 1. Notes (pass_note log)
    const secNotes = el('section', 'bp-sec');
    secNotes.append(el('div', 'bp-sec-hd', `节点间纸条往来 (${n.notes?.length || 0})`));
    if (!n.notes?.length) {
      secNotes.append(el('div', 'wk-muted wk-small', '暂无纸条记录。节点可通过 pass_note 工具直接向其他 N# 节点递纸条并自动唤醒对方。'));
    } else {
      for (const nt of [...n.notes].reverse()) {
        const card = el('div', `bp-note-card is-${nt.direction}`);
        const meta = el('div', 'bp-note-meta');
        const dirLabel = nt.direction === 'out'
          ? `发出 → ${nt.peerNumber}「${nt.peerName}」${nt.replyWanted ? '（要回话）' : ''}`
          : nt.direction === 'reply'
            ? `纸条回话 ⇄ ${nt.peerNumber}「${nt.peerName}」`
            : `收到 ← ${nt.peerNumber}「${nt.peerName}」${nt.replyWanted ? '（需回话）' : ''}`;
        const peerJump = button(dirLabel, () => {
          const peer = find(nt.peerId) || find(nt.peerNumber);
          if (peer) inspect(peer.id, 'chat');
        }, 'wk-btn ghost sm');
        const timeStr = nt.at ? new Date(nt.at).toLocaleTimeString('zh-CN', { hour12: false }) : '';
        meta.append(peerJump, el('span', '', timeStr));
        card.append(meta, el('div', 'bp-text', nt.text));
        secNotes.append(card);
      }
    }
    frag.append(secNotes);

    // 2. Tools & Token Usage
    const secTools = el('section', 'bp-sec');
    const hdTools = el('div', 'bp-sec-hd');
    hdTools.append(
      el('span', '', '本轮工具与执行轨迹'),
      button('详细过程图', () => api.showReplay(project.id, n.id), 'wk-btn ghost sm')
    );
    secTools.append(hdTools);
    if (n.usage) {
      secTools.append(el('div', 'wk-muted wk-xs', `Token 用量：输入 ${n.usage.input ?? '—'} · 输出 ${n.usage.output ?? '—'}`));
    }
    if (!n.tools?.length) {
      secTools.append(el('div', 'wk-muted wk-small', '暂无工具调用记录。'));
    } else {
      for (const t of n.tools) {
        secTools.append(el('div', t.error ? 'bp-tool bp-error' : 'bp-tool', `${t.error ? '✗ 异常' : t.running ? '⋯ 运行中' : '✓ 完成'} · ${t.name}  ${dur(t.ms)}`));
      }
    }
    frag.append(secTools);
    return frag;
  }

  function detail() {
    const n = find(selected);
    ui('detail').hidden = !n;
    ui('resizer').hidden = !n;
    if (!n) {
      lastTaskSig = '';
      syncInput();
      return;
    }

    const vState = visual(n);
    set('node-badge', roleBadgeText(n));
    ui('name').dataset.state = vState;
    set('name', `${n.name} · ${status[vState] || n.state}`);

    const isBusy = busy(n);
    const toggleBtn = ui('node-toggle');
    toggleBtn.textContent = isBusy ? '■ 停止' : '▶ 启动';
    toggleBtn.onclick = () => isBusy ? void send('pause', { nodeId: n.id }) : void send('startNode', { nodeId: n.id });
    ui('edit').disabled = isBusy;
    ui('edit').onclick = () => editNode(n.id);
    ui('reset').onclick = () => openVersionMenu(n, ui('reset'));

    const activeTab = ui(tab + '-tab') || ui('chat-tab');
    selectTab(activeTab);

    ui('file-count').hidden = !(n.files?.length);
    set('file-count', String(n.files?.length || 0));
    ui('note-count').hidden = !(n.notes?.length);
    set('note-count', String(n.notes?.length || 0));

    const isChatTab = tab === 'chat';
    chatSlot.hidden = !isChatTab;
    detailLog.hidden = isChatTab;

    const briefLine = fmt(n.task || n.brief);
    const showTaskStrip = isChatTab && Boolean(briefLine);
    taskBar.hidden = !showTaskStrip;
    if (showTaskStrip) {
      const sig = `${n.id}:${briefLine}`;
      if (sig !== lastTaskSig) {
        lastTaskSig = sig;
        taskBar.title = `${n.brief || n.task}\n（点击查看或编辑节点重点交代）`;
        taskBar.replaceChildren(
          el('b', '', '交代：'),
          el('span', 'wk-ellipsis wk-flex1', briefLine),
          el('span', 'wk-muted wk-xs', '编辑')
        );
        taskBar.onclick = () => { tab = 'info'; detail(); };
      }
    } else {
      lastTaskSig = '';
    }

    if (!isChatTab) {
      detailLog.setAttribute('aria-labelledby', activeTab.id);
      if (tab === 'info') detailLog.replaceChildren(renderInfoTab(n));
      else if (tab === 'files') detailLog.replaceChildren(renderFilesTab(n));
      else detailLog.replaceChildren(renderToolsTab(n));
    }

    syncInput();
  }

  // ---------------- Top Bar & Home Bindings ----------------
  const modes = ui('modes').querySelectorAll('button');
  for (const b of modes) {
    b.onclick = () => {
      mode = b.dataset.mode;
      for (const item of modes) pressed(item, item === b);
      syncInput();
    };
  }
  ui('create').onsubmit = e => e.preventDefault();

  ui('brand').onclick = () => {
    if (!project) return;
    creating = !creating;
    if (creating) focusInput = true;
    show();
  };
  ui('new').onclick = () => {
    creating = true;
    focusInput = true;
    showCanvas();
    show();
  };
  ui('open-folder').onclick = () => void openLocalFolderAsBlueprint();
  ui('home-folder').onclick = () => void openLocalFolderAsBlueprint();

  for (const b of ui('home-starters').querySelectorAll('[data-tpl]')) {
    b.onclick = () => void send('createBlank', { template: b.dataset.tpl });
  }

  ui('back').onclick = () => { creating = false; show(); };

  ui('recent').onclick = () => {
    ui('switch-q').value = '';
    renderSwitcherList();
    openPopoverBelow(ui('switcher'), ui('recent'));
    ui('switch-q').focus();
  };
  ui('switch-q').oninput = () => renderSwitcherList();
  ui('pop-new').onclick = () => {
    ui('switcher').hidePopover();
    creating = true;
    focusInput = true;
    show();
  };
  ui('pop-blank').onclick = () => {
    ui('switcher').hidePopover();
    void send('createBlank', { template: 'blank' });
  };
  ui('pop-folder').onclick = () => {
    ui('switcher').hidePopover();
    void openLocalFolderAsBlueprint();
  };

  ui('live').onclick = () => {
    const act = runningNodes();
    const frag = document.createDocumentFragment();
    if (!act.length) {
      frag.append(el('div', 'bp-pop-empty', '当前没有正在运行的节点'));
    } else {
      for (const n of act) {
        const row = el('div', 'bp-pop-row');
        const main = el('div', 'bp-pop-row-main');
        main.append(
          el('div', 'bp-pop-row-title', `${n.number} · ${n.name}`),
          el('div', 'bp-pop-row-sub', fmt(n.stream).slice(-60) || '正在执行…')
        );
        const stopBtn = button('停止', ev => {
          ev.stopPropagation();
          void send('pause', { nodeId: n.id });
          ui('live-pop').hidePopover();
        }, 'wk-btn ghost sm');
        row.append(main, stopBtn);
        row.onclick = () => {
          ui('live-pop').hidePopover();
          ensureNodeInView(n.id);
          inspect(n.id, 'chat');
        };
        frag.append(row);
      }
    }
    ui('live-list').replaceChildren(frag);
    openPopoverBelow(ui('live-pop'), ui('live'));
  };

  ui('alert').onclick = () => {
    creating = false;
    showCanvas();
    const items = collectInboxItems();
    if (items[0]?.nodeId && find(items[0].nodeId)) {
      ensureNodeInView(items[0].nodeId);
      focusInput = true;
      inspect(items[0].nodeId, 'chat');
    }
  };

  ui('proj-model').onclick = () => void pickProjectModel(ui('proj-model'));
  ui('dir').onclick = () => {
    if (!project) return;
    const nextDir = project.direction === 'horizontal' ? 'vertical' : 'horizontal';
    void send('direction', { direction: nextDir }).then(() => fitSoon());
  };
  ui('stop-all').onclick = () => void send('pause');
  ui('run').onclick = () => void send('startAll', { confirm: true });
  ui('add').onclick = () => addNode(selected || null);

  ui('close').onclick = () => {
    inspect(null);
    canvas.focus({ preventScroll: true });
  };
  ui('detail').onkeydown = e => {
    if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
      ui('close').click();
    }
  };

  // ---------------- Show / Receive / Lifecycle ----------------
  function show() {
    const home = !project || creating;
    if (state) updateTab(home ? '' : projectState());
    ui('home').hidden = !home;
    ui('project').hidden = home;
    ui('proj-tools').hidden = home;
    ui('back').hidden = !project;
    const label = home ? (state?.recent?.length ? `蓝图 (${state.recent.length})` : '自由蓝图') : (project.title || fmt(project.goal));
    set('recent-label', label);
    ui('recent').title = home ? '查看或切换蓝图' : `${label} · ${project.root}`;
    renderHomeRecent();
    syncInput();
    if (!home) {
      renderTreeCanvas();
      if (!api.canvasViews[project.id]?.cam) fitSoon();
    }
  }

  let prevTreeSig = '';

  function receive(data) {
    if (!data || (state && data.revision < state.revision)) return;
    const initial = !state;
    if (initial) {
      ui('goal-slot').replaceChildren();
      ui('goal-slot').setAttribute('aria-busy', 'true');
    }
    const switched = project?.id !== data.current?.id;
    const justCreated = switched && !initial && data.current?.nodes?.length === 1 && busy(data.current.nodes[0]);

    state = data;
    project = data.current;
    nodeMap = new Map((project?.nodes || []).map(n => [n.id, n]));
    api.onProjectChange();

    if (switched) {
      ui('dialog').close();
      creating = false;
      selected = null;
      tab = 'chat';
      prevTreeSig = '';
    }

    const phase = project ? projectState() : '';
    updateTab(creating ? '' : phase);
    renderHomeRecent();

    if (switched || !project) show();
    if (!project) {
      ui('live').hidden = true;
      ui('alert').hidden = true;
      if (initial) syncInput(true);
      return;
    }

    // Auto-select first node on fresh Blueprint creation or urgent question
    if (!find(selected)) { selected = null; tab = 'chat'; }
    if (justCreated && !selected && !creating) {
      selected = nodes()[0].id;
      tab = 'chat';
    }
    if (data.pending.length && !selected && !creating && data.pending[0].id !== lastRequest) {
      lastRequest = data.pending[0].id;
      selected = data.pending[0].channel;
      tab = 'chat';
    } else if (!data.pending.length) {
      lastRequest = '';
    }

    // Camera restore or auto-fit when tree structure expands
    const treeSig = JSON.stringify([
      project.direction,
      nodes().map(n => [n.id, n.parent, (project.collapsed || []).includes(n.id)]),
      (project.proposals || []).map(p => p.id + ':' + p.nodes?.length)
    ]);
    const treeChanged = prevTreeSig && prevTreeSig !== treeSig;
    prevTreeSig = treeSig;

    renderTreeCanvas();
    if (switched) {
      const savedCam = api.canvasViews[project.id]?.cam;
      if (savedCam && Number.isFinite(savedCam.x) && Number.isFinite(savedCam.z)) {
        cam = { ...savedCam };
        applyCamera();
      } else {
        fitSoon();
      }
    } else if (treeChanged && nodes().length <= 8) {
      fitSoon();
    }

    // Top bar status & controls
    const runCnt = runningNodes().length;
    const inboxItems = collectInboxItems();
    const doneCnt = nodes().filter(n => !n.skipped && n.state === 'done').length;
    const idleCnt = nodes().filter(n => !n.skipped && (n.state === 'ready' || n.state === 'paused')).length;

    ui('live').hidden = runCnt === 0;
    if (runCnt > 0) set('live', `● 运行中 ${runCnt}`);

    ui('alert').hidden = inboxItems.length === 0;
    if (inboxItems.length > 0) set('alert', `等你 ${inboxItems.length} 件`);

    const tallyParts = [];
    if (runCnt) tallyParts.push(`在做 ${runCnt}`);
    if (inboxItems.length) tallyParts.push(`等你 ${inboxItems.length}`);
    if (doneCnt) tallyParts.push(`已交 ${doneCnt}`);
    if (idleCnt) tallyParts.push(`未跑 ${idleCnt}`);
    set('info', tallyParts.join(' · ') || `${nodes().length} 节点`);
    ui('info').title = `${project.title || fmt(project.goal)}\n目录：${project.root}`;

    set('title', project.title || fmt(project.goal));
    set('recent-label', creating ? `蓝图 (${state.recent?.length || 0})` : (project.title || fmt(project.goal)));
    set('proj-model', project.model?.name || project.model?.id || '选择模型');
    set('dir', project.direction === 'horizontal' ? '横排' : '竖排');

    ui('stop-all').hidden = runCnt === 0;
    const hasProposals = (project.proposals?.length || 0) > 0 || project.review;
    set('run-label', hasProposals ? '确认并启动' : '全部启动');
    ui('run').disabled = !data.rootAvailable || (!hasProposals && nodes().length === 0);

    const hint = data.storageError || (!data.rootAvailable ? `蓝图目录不可用：${project.root}` : '');
    set('hint', hint);
    ui('hint').hidden = !hint;

    detail();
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
    } finally {
      refreshing = false;
    }
  }

  function hide() {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = undefined;
      if (project) {
        api.canvasViews[project.id] = { cam: { ...cam } };
        api.persist();
      }
    }
    for (const pop of document.querySelectorAll('.bp-pop:popover-open')) {
      try { pop.hidePopover(); } catch {}
    }
    clearTimeout(retryTimer);
    retryKey = undefined;
    cancelAnimationFrame(inputFrame);
    inputFrame = undefined;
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

  function returnToNode(projectId, id) {
    if (project?.id !== projectId || !find(id)) return;
    creating = false;
    showCanvas();
    ensureNodeInView(id);
    focusInput = true;
    inspect(id, 'chat');
  }

  return {
    show,
    hide,
    receive,
    returnToNode,
    replayState: () => state,
    activeProject: () => !creating && project?.id
  };
};
