// Blueprint canvas & detail view — uses AllDeUnifiedCanvas (the exact same node & graph UI/ports/customizer as Team Collaboration)
// while keeping native ChatWidget conversation sessions (#bp-goal-slot / #bp-chat-slot), N# node numbering,
// pass_note inter-node wakeup, propose_nodes pending gray nodes, per-node start/stop, and version history.
window.mountBlueprint = function (api) {
  'use strict';
  const { $, el, icon, call, toast, openFile, dur, showCanvas, selectTab, taskProgress } = api;
  const UC = window.AllDeUnifiedCanvas;
  const ui = id => $('bp-' + id);
  const canvas = ui('canvas');
  const MAX_NODES = 48;
  const status = {
    ready: '待执行', running: '进行中', stopping: '暂停中', done: '已完成', paused: '已暂停', error: '失败',
    wait: '等待依赖', ask: '待回答', confirm: '待审批', review: '待确认分工', skipped: '已跳过',
    storage: '存储异常', unavailable: '目录不可用'
  };
  const summaryState = el('span', 'bp-run-state'), summaryInfo = el('span');
  summaryState.setAttribute('role', 'status');
  ui('info').replaceChildren(summaryState, summaryInfo);

  let state, project, selected = null, mode = 'plan', tab = 'chat', creating = false, sending = false;
  let modalAction = null, lastRequest = '', lastLog = null, picking = false, clip = null;
  let persistTimer, fitFrame;
  let nodeMap = new Map();
  let proposalMap = new Map();
  let detailWidth = Number(api.canvasViews?.__detailWidth) || 0;

  const nodes = () => project?.nodes || [];
  const find = id => nodeMap.get(id);
  const busy = n => Boolean(n && ['running', 'stopping'].includes(n.state));
  const running = () => nodes().some(busy);
  const pending = n => state?.pending?.find(q => q.channel === n.id);
  const ready = n => (n.deps || []).every(id => find(id)?.skipped ? ready(find(id)) : find(id)?.state === 'done');
  const readOnly = n => state?.permission === 'readonly' || project?.readOnly || n.readOnly || n.permission === 'readonly';
  const permissionLabel = n => readOnly(n)
    ? '只读'
    : ({ auto: '自动允许', fullAuto: '全自动', ask: '每次询问' })[n.permission || state?.permission] || '';
  const fmt = s => String(s || '').replace(/\s+/g, ' ').trim();
  const baseName = p => {
    const s = String(p || '').replace(/[\\/]+$/, '');
    return s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1) || s;
  };
  const displayNameOf = n => n?.number ? `${n.number} · ${n.name}` : (n?.name || '');

  function visual(n) {
    if (n.skipped) return 'skipped';
    const request = pending(n);
    if (request) return request.kind === 'confirm' ? 'confirm' : 'ask';
    if ((project?.proposals?.some(pr => pr.fromNodeId === n.id) || (project?.review && n.kind === 'plan')) && n.state === 'done') {
      return 'review';
    }
    return n.state === 'ready' && !ready(n) ? 'wait' : n.state;
  }

  function toneOf(s) {
    if (s === 'running' || s === 'stopping') return 'running';
    if (s === 'ask' || s === 'confirm' || s === 'review') return 'ask';
    if (s === 'done') return 'done';
    if (s === 'error') return 'error';
    return 'idle';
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
    return 'skipped';
  }

  function updateTab(phase) {
    const button = ui('tab');
    if (!button || button.dataset.state === phase) return;
    button.dataset.state = phase;
    button.title = phase ? `画布 · ${status[phase]}` : '画布';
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
    if (!w || !Number.isFinite(w)) return;
    detailWidth = Math.max(320, Math.min(Math.round((innerWidth || 1200) * 0.72), Math.round(w)));
    ui('detail').style.setProperty('--bp-detail-w', detailWidth + 'px');
  }
  if (detailWidth) applyDetailWidth(detailWidth);

  if (ui('resizer')) {
    ui('resizer').addEventListener('pointerdown', ev => {
      ev.preventDefault();
      const startX = ev.clientX;
      const startW = ui('detail').getBoundingClientRect().width || detailWidth || 420;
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
  }

  // ---------------- Native ChatWidget Slot Sync ----------------
  let inputFrame, lastInput, focusInput = false, refreshing = false;
  let retryTimer, retryKey, retries = 0;

  function finishInput(slot, ok, reason) {
    slot.removeAttribute('aria-busy');
    slot.replaceChildren();
    if (!ok) {
      const retry = el('button', 'wk-btn ghost', '输入框未就绪，点击重试');
      retry.type = 'button';
      retry.title = reason || '';
      retry.onclick = ev => {
        ev.stopPropagation();
        lastInput = undefined;
        focusInput = true;
        syncInput(true);
      };
      slot.append(retry);
    }
    if (slot === ui('goal-slot')) ui('app').removeAttribute('aria-busy');
  }

  const round4 = n => Math.round(n * 10000) / 10000;
  function collectOverlayCutouts(slotRect) {
    const out = [];
    if (!slotRect.width || !slotRect.height) return out;
    const overlays = document.querySelectorAll('dialog[open],:popover-open,.tc-morepanel,.tc-nsearch,.tc-cmenu');
    for (const ov of overlays) {
      const b = ov.getBoundingClientRect?.();
      if (!b || !b.width || !b.height) continue;
      const pad = 2;
      const x1 = Math.max(slotRect.left, b.left - pad);
      const y1 = Math.max(slotRect.top, b.top - pad);
      const x2 = Math.min(slotRect.right, b.right + pad);
      const y2 = Math.min(slotRect.bottom, b.bottom + pad);
      if (x2 > x1 && y2 > y1) {
        out.push({
          l: round4((x1 - slotRect.left) / slotRect.width),
          t: round4((y1 - slotRect.top) / slotRect.height),
          r: round4((x2 - slotRect.left) / slotRect.width),
          b: round4((y2 - slotRect.top) / slotRect.height)
        });
      }
    }
    return out;
  }

  function syncInput(immediate) {
    if (!state || ui('app').hidden || (immediate !== true && inputFrame != null)) return;
    cancelAnimationFrame(inputFrame);
    const measure = () => {
      inputFrame = undefined;
      const home = !project || creating;
      const slot = ui(home ? 'goal-slot' : 'chat-slot');
      const n = home ? null : find(selected);
      const r = slot.getBoundingClientRect();
      const pane = ui(home ? 'home' : 'detail').getBoundingClientRect();
      const visible = Boolean(
        state && !ui('app').hidden && innerWidth && innerHeight &&
        pane.width && pane.height && r.width && r.height &&
        (home || (n && tab === 'chat'))
      );
      const cutouts = visible ? collectOverlayCutouts(r) : [];
      const modalBlocked = visible && Boolean(ui('dialog').open);
      const data = visible ? {
        id: project?.id || '',
        nodeId: n?.id,
        mode,
        modalBlocked,
        box: {
          left: round4(r.left / innerWidth),
          top: round4(r.top / innerHeight),
          width: round4(r.width / innerWidth),
          height: round4(r.height / innerHeight),
          clipTop: round4(Math.max(0, pane.top - r.top) / r.height),
          clipBottom: round4(Math.max(0, r.bottom - pane.bottom) / r.height),
          ...(cutouts.length ? { cutouts } : {})
        }
      } : {};
      const effModel = n ? (n.effectiveModel || n.model || project?.model) : null;
      const key = JSON.stringify([
        data,
        n && visible ? [
          n.id, n.currentVersion || 1, busy(n), ready(n), n.state, n.requestCount || 0, !!n.skipped,
          !!project?.review, effModel?.vendor || '', effModel?.id || '',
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
            if (lastInput !== key || ui('app').hidden) return;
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

  const slots = new ResizeObserver(() => syncInput());
  for (const id of ['goal-slot', 'chat-slot', 'task-bar', 'app', 'detail', 'home', 'create', 'modes']) {
    if (ui(id)) slots.observe(ui(id));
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
  new MutationObserver(records => {
    for (const rec of records) {
      for (const nd of [...(rec.addedNodes || []), ...(rec.removedNodes || [])]) {
        if (nd?.matches?.('.tc-morepanel,.tc-nsearch,.tc-cmenu')) {
          syncInput(true);
          return;
        }
      }
    }
  }).observe(document.body, { childList: true });
  window.addEventListener('resize', () => {
    if (detailWidth) applyDetailWidth(detailWidth);
    syncInput();
  });

  function updateCreate() {
    ui('back').disabled = sending;
    ui('recent').disabled = sending;
    syncInput();
  }

  function readOnlyLockedReason(n) {
    if (project?.readOnly) return '蓝图已设为只读';
    if (state?.permission === 'readonly') return '当前目录只读';
    return '';
  }

  function syncReadOnly(n) {
    const input = ui('ro');
    const reason = readOnlyLockedReason(n);
    input.disabled = !!reason;
    if (reason) input.checked = true;
    input.parentElement.title = reason || '仅此节点只读';
    input.setAttribute('aria-description', input.parentElement.title);
  }

  async function send(op, data = {}) {
    if (sending && !['pause', 'startNode'].includes(op)) return false;
    sending = true;
    updateCreate();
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
      sending = false;
      updateCreate();
    }
  }

  // Quiet background mutations (positions, collapse, groups, provider drags, feeds) do not lock UI buttons
  async function sendGraphOp(op, data = {}) {
    const pid = project?.id || '';
    const value = await call('blueprint', { op, id: pid, projectId: pid, ...data });
    receive(value);
    return value;
  }

  function webviewAnchorOf(anchor) {
    const b = anchor?.getBoundingClientRect?.();
    return b && innerWidth && innerHeight
      ? { left: b.left / innerWidth, right: b.right / innerWidth, top: b.top / innerHeight, bottom: b.bottom / innerHeight }
      : undefined;
  }

  function pickModelAt(anchor, options = {}) {
    return call('pickModel', {
      ...options,
      webviewAnchor: webviewAnchorOf(anchor)
    });
  }

  function modelConfigAt(anchor, model, config, cfgMode = 'inspect') {
    return call('modelConfig', {
      model,
      config: config || {},
      mode: cfgMode,
      webviewAnchor: webviewAnchorOf(anchor)
    });
  }

  async function pickProjectModel(anchor) {
    if (!project || picking || sending) return;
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
    const owner = project?.id, n = find(id);
    if (!n || busy(n) || picking || sending) return;
    picking = true;
    anchor?.setAttribute?.('aria-expanded', 'true');
    updateCreate();
    try {
      const fallback = { key: 'blueprint', label: '跟随蓝图', description: project.model?.name || project.model?.id || '' };
      const ref = await pickModelAt(anchor, {
        current: n.model || undefined,
        title: `节点模型 · ${displayNameOf(n)}`,
        extras: [fallback],
        extraSelected: n.model ? undefined : fallback.key
      });
      if (!ref || owner !== project?.id || !find(id) || ui('app').hidden || creating) return;
      if (ref.extra === fallback.key) await send('model', { nodeId: id, model: null });
      else if (ref.vendor && ref.id) await send('model', { nodeId: id, model: { vendor: ref.vendor, id: ref.id, name: ref.name || ref.id } });
    } catch (err) {
      toast(err.message, true);
    } finally {
      picking = false;
      anchor?.setAttribute?.('aria-expanded', 'false');
      updateCreate();
    }
  }

  async function openLocalFolderAsBlueprint() {
    try {
      const folder = await call('pickFolder', { title: '选择本地文件夹打开蓝图' });
      if (!folder) return;
      await send('openFolderProject', { root: folder, template: 'blank' });
    } catch (err) {
      toast(err.message, true);
    }
  }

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

  // ---------------- Graph Helpers ----------------
  const KIND_ROLE_LABEL = {
    think: '需求梳理',
    plan: '规划 / 协调',
    direct: '直接执行',
    integrate: '集成 / 验收'
  };
  const roleDisplayOf = n => {
    const t = fmt(n.summary || n.task || n.brief);
    return t || KIND_ROLE_LABEL[n.kind] || '未设职责';
  };
  const nodeHeaderState = s => {
    if (s === 'running') return '工作中';
    if (s === 'stopping') return '暂停中';
    if (s === 'ask') return '待回答';
    if (s === 'confirm') return '待审批';
    if (s === 'review') return '待确认';
    if (s === 'error') return '失败';
    if (s === 'done') return '已完成';
    return '';
  };

  const editable = n => Boolean(n && !busy(n));
  const canEditTask = n => Boolean(n && !busy(n));
  const modelOf = n => n.effectiveModel || n.model || project.model || {};
  const canCopy = ids => ids.length > 0 && ids.every(id => find(id)) && nodes().length + ids.length <= MAX_NODES;
  const canToggle = ids => ids.length > 0 && ids.every(id => find(id) && !busy(find(id)));
  const canRemove = ids => ids.length > 0 && ids.every(id => find(id));
  const depsOf = ids => Object.fromEntries(ids.map(id => [id, [...(find(id)?.deps || [])]]));

  async function dependencies(deps) {
    const ids = Object.keys(deps).filter(id => find(id) && JSON.stringify(deps[id]) !== JSON.stringify(find(id).deps));
    if (!ids.length || sending) return false;
    if (ids.some(id => busy(find(id)))) {
      toast('请先停止正在运行的节点再调整其前置依赖。', true);
      return false;
    }
    return Boolean(await send('dependencies', { ids, deps }));
  }

  function disconnectManage({ from, to }) {
    const target = find(to);
    if (!target) return false;
    return dependencies({ [to]: (target.deps || []).filter(d => d !== from) });
  }

  function toggleSkip(ids) {
    const valid = ids.filter(id => find(id) && !busy(find(id)));
    if (!valid.length) return;
    const enableNext = valid.every(id => Boolean(find(id).skipped));
    return sendGraphOp('nodeEnabled', { ids: valid, enabled: enableNext }).catch(err => toast(err.message, true));
  }

  function removeNodes(ids) {
    const valid = ids.filter(id => find(id));
    if (!canRemove(valid)) return;
    dialog(
      '移出画布？',
      `将删除选中的 ${valid.length} 个节点及其会话记录，不会删除本地代码文件。`,
      () => {
        if (valid.includes(selected)) selected = null;
        return send('remove', { ids: valid, cascade: false });
      }
    );
  }

  function copySelection(ids) {
    const valid = ids.filter(id => find(id));
    if (!valid.length) return;
    clip = [...valid];
    toast(`已复制 ${valid.length} 个节点`);
  }

  async function duplicate(ids, at, detached = false) {
    const valid = (ids || []).filter(id => find(id));
    if (!canCopy(valid)) return;
    const existing = new Set(nodes().map(n => n.id));
    const curPos = project?.positions || {};
    const origPts = valid.map(id => curPos[id]).filter(Boolean);
    const dx = at && origPts.length ? at.x - Math.min(...origPts.map(p => p.x)) : 28;
    const dy = at && origPts.length ? at.y - Math.min(...origPts.map(p => p.y)) : 28;
    if (!await send('duplicate', { ids: valid, detached })) return;
    const copies = nodes().filter(n => !existing.has(n.id));
    if (!copies.length) return;
    if (origPts.length === copies.length) {
      const posPatch = {};
      copies.forEach((n, idx) => {
        posPatch[n.id] = { x: Math.round(origPts[idx].x + dx), y: Math.round(origPts[idx].y + dy) };
      });
      await sendGraphOp('layout', { nodes: posPatch }).catch(() => {});
    }
    stage.setSelection(copies.map(n => n.id));
  }

  function openParentsMenu(id, anchorOrEv) {
    const n = find(id);
    if (!editable(n)) return;
    const r = anchorOrEv?.getBoundingClientRect?.();
    const cx = r ? r.left : (anchorOrEv?.clientX ?? innerWidth / 2);
    const cy = r ? r.bottom + 4 : (anchorOrEv?.clientY ?? innerHeight / 2);
    const choices = nodes().filter(x => x.id !== id);
    stage.showMenu(cx, cy, [
      { head: `前置依赖 · ${displayNameOf(n)}` },
      ...choices.map(x => {
        const linked = (n.deps || []).includes(x.id);
        return {
          label: `${linked ? '✓ ' : '　'}${displayNameOf(x)}`,
          run: () => linked
            ? void disconnectManage({ from: x.id, to: id })
            : void dependencies({ [id]: [...new Set([...(n.deps || []), x.id])] })
        };
      })
    ]);
  }

  // ---------------- Version Switcher & Reset Popover ----------------
  let verTargetNode = null;
  function openVersionPopover(nodeId, anchor) {
    const n = find(nodeId);
    if (!n) return;
    verTargetNode = n;
    set('ver-title', `${displayNameOf(n)} · 当前第 ${n.currentVersion || 1} 版`);
    const frag = document.createDocumentFragment();
    const vers = n.versions || [];
    if (!vers.length) {
      frag.append(el('div', 'bp-pop-empty', '尚无归档旧版。点下方按钮可将当前会话存为第 1 版并开启干净的新会话。'));
    } else {
      for (const v of [...vers].reverse()) {
        const isCur = v.version === n.currentVersion;
        const row = el('div', 'bp-pop-row' + (isCur ? ' is-current' : ''));
        const main = el('div', 'bp-pop-row-main');
        const when = v.createdAt ? new Date(v.createdAt).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '';
        main.append(
          el('div', 'bp-pop-row-title', `${v.label || `第 ${v.version} 版`}${isCur ? '（当前）' : ''}`),
          el('div', 'bp-pop-row-sub', [when, `${v.msgCount || 0} 条消息`].filter(Boolean).join(' · '))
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
    ui('ver-list').replaceChildren(frag);
    openPopoverBelow(ui('ver-pop'), anchor || ui('reset'));
  }

  ui('ver-reset').onclick = () => {
    ui('ver-pop').hidePopover();
    if (verTargetNode) void send('reset', { nodeId: verTargetNode.id });
  };

  // ---------------- View Persistence per Blueprint ----------------
  function rememberView(v) {
    if (!project) return;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      if (!project) return;
      api.canvasViews[project.id] = { view: v || stage.getView() };
      for (const id of Object.keys(api.canvasViews)) {
        if (id !== '__detailWidth' && id !== project.id && !state?.recent?.some(r => r.id === id)) {
          delete api.canvasViews[id];
        }
      }
      api.persist();
    }, 220);
  }

  function fitSoon() {
    cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(() => stage.fitView());
  }

  // ---------------- Mount Shared Unified Graph Stage (100% Collaboration Parity) ----------------
  const stage = UC.createGraphStage({
    stageEl: canvas,
    ariaLabel: '蓝图节点画布',
    searchPlaceholder: '找 AI 或任务  /',
    primaryCategoryLabel: '蓝图节点',
    primaryWidgetLabel: '岗位',
    runningChipLabel: '工作中',
    defaultPersonaLabel: '跟随蓝图默认人设',
    showReadOnlyInMore: true,
    keepSelectedOnClick: true,
    getReadOnlyLockedReason: rawNode => readOnlyLockedReason(rawNode),
    pickModelAt,
    modelConfigAt,
    toast: (msg, isErr) => toast(msg, isErr),

    getNodes() {
      const out = [];
      proposalMap.clear();
      const projModelLabel = project?.model?.name || project?.model?.id || '';

      for (const n of nodes()) {
        const s = visual(n);
        const effModel = modelOf(n);
        const modelLabel = (effModel?.name || effModel?.id || '') + (n.modelConfigSummary ? ' · ' + n.modelConfigSummary : '');
        const canEditThis = !busy(n);
        const roleVal = roleDisplayOf(n);
        out.push({
          id: n.id,
          baseId: n.id,
          name: displayNameOf(n),
          avatarUrl: typeof n.avatar === 'string' && n.avatar.startsWith('data:image/') ? n.avatar : '',
          enabled: !n.skipped,
          canToggleEnabled: !busy(n),
          enabledTip: n.skipped
            ? '已停用（跳过执行）：点一下启用'
            : '已启用：点一下停用（跳过此节点）',
          onToggleEnabled: () => void toggleSkip([n.id]),
          allowSubagents: Boolean(n.allowSubagents),
          showSubagentToggle: true,
          canToggleSubagents: !busy(n),
          subagentTip: n.allowSubagents ? '可以创建子代理：点一下关闭' : '不能创建子代理：点一下允许',
          onToggleSubagents: () => void sendGraphOp('nodeSubagents', { nodeId: n.id, allowSubagents: !n.allowSubagents }).catch(err => toast(err.message, true)),
          primaryLabel: '岗位',
          primaryValue: roleVal,
          primaryEditable: canEditThis,
          primaryTitle: [n.error, n.task, canEditThis ? '点一下编辑岗位与重点交代' : ''].filter(Boolean).join('\n'),
          onPrimaryClick: () => editNode(n.id),
          modelValue: modelLabel,
          modelEditable: !busy(n),
          modelTitle: `${n.model ? '节点模型：' : '当前生效模型：'}${modelLabel}${busy(n) ? '' : '\n点一下换模型'}`,
          onModelClick: anchor => void pickNodeModel(n.id, anchor),
          tone: toneOf(s),
          statusText: nodeHeaderState(s),
          statusTip: [
            `${displayNameOf(n)} · ${status[s] || ''}`,
            permissionLabel(n),
            n.effectiveRoot && n.effectiveRoot !== project.root ? `工作目录：${n.effectiveRoot}` : ''
          ].filter(Boolean).join(' · '),
          cardTip: `${displayNameOf(n)} · ${status[s] || ''}\n${n.task || ''}\n单击或双击打开节点对话 · 点「岗位」编辑分工 · 右键启动/停止或更多操作`,
          inDisabled: busy(n),
          outDisabled: false,
          peerDisabled: false,
          onPortClick: (side, portEl) => {
            if (side === 'out') addNode(n.id);
            else if (side === 'in') openParentsMenu(n.id, portEl);
          },
          raw: n,
          effectiveModel: effModel
        });
      }

      // Render pending gray proposal nodes (propose_nodes) right on UnifiedCanvas!
      for (const prop of project?.proposals || []) {
        for (const it of prop.nodes || []) {
          if (it.delete || it.editId) continue;
          const pid = 'propnode_' + it.number;
          proposalMap.set(pid, { ...it, proposalId: prop.id });
          out.push({
            id: pid,
            baseId: pid,
            name: `${it.number} · ${it.name}`,
            pending: true,
            enabled: true,
            canToggleEnabled: false,
            onToggleEnabled: false,
            showSubagentToggle: false,
            primaryLabel: '岗位',
            primaryValue: fmt(it.task || it.brief) || '待确认节点',
            primaryEditable: true,
            primaryTitle: `${it.brief || it.task || ''}\n点一下修改这个待确认方案节点`,
            onPrimaryClick: () => editProposalNode(pid),
            modelValue: projModelLabel,
            modelEditable: false,
            tone: 'ask',
            statusText: '待确认',
            cardTip: `待确认方案节点 · ${it.number} ${it.name}\n${it.task || ''}\n点击修改此节点 · 右上角「确认分工并执行」生效`,
            inDisabled: true,
            outDisabled: true,
            peerDisabled: true,
            raw: it
          });
        }
      }

      return out;
    },

    getEdges() {
      const out = [];
      const numToId = new Map();
      for (const n of nodes()) {
        if (n.number) numToId.set(n.number, n.id);
        for (const dep of n.deps || []) out.push({ from: dep, to: n.id, type: 'manage' });
      }
      for (const p of project?.peers || []) {
        out.push({ from: p.from, to: p.to, type: 'peer' });
      }
      for (const prop of project?.proposals || []) {
        for (const it of prop.nodes || []) {
          if (!it.delete && !it.editId && it.number) {
            numToId.set(it.number, 'propnode_' + it.number);
          }
        }
        for (const it of prop.nodes || []) {
          if (it.delete || it.editId || !it.afterNumber || it.afterNumber === 'ROOT') continue;
          const fromId = numToId.get(it.afterNumber);
          if (fromId) out.push({ from: fromId, to: 'propnode_' + it.number, type: 'manage' });
        }
      }
      return out;
    },

    getPorts: () => project?.ports || null,
    getGroups: () => project?.groups || [],
    getCollapsed: () => project?.collapsed || [],
    getPositions: () => project?.positions || {},
    getMemberCatalog: () => state?.memberCatalog || null,
    getPersonaLibrary: () => state?.personaLibrary || [],

    portAction: async (op, payload) => {
      const value = await sendGraphOp(op, payload);
      return value?.portResult || value;
    },
    onSavePositions: nodesMap => sendGraphOp('layout', { nodes: nodesMap }),
    onSaveGroups: nextGroups => sendGraphOp('groups', { groups: nextGroups }),
    onSetCollapsed: (ids, isCol) => sendGraphOp('collapse', { ids, collapsed: isCol }),
    onToggleNodesEnabled: ids => toggleSkip(ids),
    onSaveNodeCustom: (nodeId, patch) => sendGraphOp('nodeCustom', { nodeId, patch }),

    canRenameNode: n => !sending && !n.pending && !busy(n.raw || n),
    onRenameNode: (nodeId, name) => void send('rename', { nodeId, name }),
    canAddNode: () => Boolean(project && !ui('add').disabled && !sending),
    onAddNode: (parentId, at) => addNode(parentId, at),

    async onConnectManage(fromIds, toIds) {
      const deps = depsOf(toIds);
      for (const toId of toIds) {
        if (!deps[toId]) continue;
        for (const fromId of fromIds) {
          if (fromId !== toId && !deps[toId].includes(fromId)) deps[toId].push(fromId);
        }
      }
      await dependencies(deps);
    },

    async onReconnectManage(from, oldTo, newTo) {
      const oldNode = find(oldTo);
      const newNode = find(newTo);
      if (!oldNode || !newNode) return;
      await dependencies({
        [oldTo]: (oldNode.deps || []).filter(x => x !== from),
        [newTo]: [...new Set([...(newNode.deps || []), from])]
      });
    },

    async onConnectPeers(fromId, toIds) {
      await sendGraphOp('peerEdges', { from: fromId, to: toIds });
    },

    async onDisconnectEdge(edge) {
      if (edge.type === 'peer') {
        await sendGraphOp('peerEdge', { from: edge.from, to: edge.to, connected: false });
      } else {
        await disconnectManage(edge);
      }
    },

    onNodeClick(nodeId, selIds) {
      if (proposalMap.has(nodeId)) {
        editProposalNode(nodeId);
        return;
      }
      if (selIds.length === 1 && find(nodeId)) {
        inspect(nodeId, selected ? tab : 'chat');
      }
    },

    onNodeDoubleClick(nodeId) {
      if (proposalMap.has(nodeId)) {
        editProposalNode(nodeId);
        return;
      }
      focusInput = true;
      inspect(nodeId, 'chat');
    },

    onNodeEnter(nodeId) {
      if (proposalMap.has(nodeId)) {
        editProposalNode(nodeId);
        return;
      }
      focusInput = true;
      inspect(nodeId, 'chat');
    },

    onNodeContextMenu(nodeId, selIds, ev) {
      if (proposalMap.has(nodeId)) {
        const pItem = proposalMap.get(nodeId);
        stage.showMenu(ev.clientX, ev.clientY, [
          { head: `待确认方案节点 · ${pItem.number} ${pItem.name}` },
          { label: '修改此方案节点…', run: () => editProposalNode(nodeId) },
          { label: '确认整套方案并启动', run: () => void send('proposalConfirm', { proposalId: pItem.proposalId, autoStart: true }) },
          { label: '仅确认摆上画布', run: () => void send('proposalConfirm', { proposalId: pItem.proposalId, autoStart: false }) },
          '-',
          { label: '从方案中移除此项', danger: true, run: () => void send('proposalUpdate', { proposalId: pItem.proposalId, action: 'removeItem', itemNumber: pItem.number }) }
        ]);
        return;
      }
      const n = find(nodeId);
      if (!n) return;
      const collapsedSet = new Set(project?.collapsed || []);
      const items = [];
      if (selIds.length === 1) {
        const isBusy = busy(n);
        items.push(
          { head: displayNameOf(n) },
          { label: '打开节点对话', key: '单击', run: () => { focusInput = true; inspect(nodeId, 'chat'); } },
          {
            label: isBusy ? '停止此节点' : '单独启动 / 继续此节点',
            run: () => isBusy ? void send('pause', { nodeId }) : void send('startNode', { nodeId })
          },
          { label: '查看文件', key: n.files.length ? String(n.files.length) : '', run: () => inspect(nodeId, 'files') },
          { label: '查看活动与纸条', key: n.notes?.length ? `📨 ${n.notes.length}` : '', run: () => inspect(nodeId, 'tools') },
          '-',
          { label: '重命名', key: 'F2', disabled: isBusy, run: () => stage.startNodeRename(nodeId) },
          { label: '编辑分工…', disabled: !canEditTask(n), run: () => editNode(nodeId) },
          { label: '更多设置（人设 / 权限 / 参数）…', disabled: isBusy, run: () => stage.openNodeMorePanel(nodeId) },
          { label: '选择模型…', disabled: isBusy, run: () => void pickNodeModel(nodeId, canvas) },
          { label: '添加下游节点…', disabled: ui('add').disabled, run: () => addNode(nodeId) },
          { label: '管理前置依赖…', disabled: !editable(n), run: () => openParentsMenu(nodeId, ev) },
          { label: `会话版本与重置（v${n.currentVersion || 1}）…`, run: () => openVersionPopover(nodeId, canvas) }
        );
      } else {
        const internalManage = selIds.filter(k => editable(find(k)) && (find(k)?.deps || []).some(dep => selIds.includes(dep)));
        const internalPeers = (project?.peers || []).filter(p => selIds.includes(p.from) && selIds.includes(p.to));
        items.push(
          { head: `已选 ${selIds.length} 个节点` },
          {
            label: '断开所选节点之间的连线',
            disabled: !internalManage.length && !internalPeers.length,
            run: async () => {
              for (const p of internalPeers) await sendGraphOp('peerEdge', { from: p.from, to: p.to, connected: false });
              if (internalManage.length) {
                await dependencies(Object.fromEntries(internalManage.map(k => [k, (find(k).deps || []).filter(dep => !selIds.includes(dep))])));
              }
            }
          },
          { label: '为所选节点建分组', key: 'Ctrl+G', run: () => stage.createGroup() }
        );
      }
      items.push(
        '-',
        { label: selIds.every(k => collapsedSet.has(k)) ? '展开' : '折叠', key: 'Alt+C', run: () => stage.toggleCollapse(selIds) },
        { label: selIds.every(k => find(k)?.skipped) ? '恢复启用' : '跳过（停用）', key: 'Ctrl+B', disabled: !canToggle(selIds), run: () => void toggleSkip(selIds) },
        { label: '复制', key: 'Ctrl+C', disabled: !selIds.every(k => find(k)), run: () => copySelection(selIds) },
        { label: '创建副本', key: 'Ctrl+D', disabled: !canCopy(selIds), run: () => void duplicate(selIds) },
        { label: '移出画布…', key: 'Del', danger: true, disabled: !canRemove(selIds), run: () => removeNodes(selIds) }
      );
      stage.showMenu(ev.clientX, ev.clientY, items);
    },

    onEdgeContextMenu(edge, ev, clearSel) {
      const a = find(edge.from), b = find(edge.to);
      if (!a || !b) return;
      const items = [
        { head: edge.type === 'manage' ? `${displayNameOf(a)} → ${displayNameOf(b)}（上下级依赖）` : `${displayNameOf(a)} ⇄ ${displayNameOf(b)}（协作）` },
        { label: '查看上游节点对话', run: () => inspect(edge.from, 'chat') },
        { label: '查看下游节点对话', run: () => inspect(edge.to, 'chat') }
      ];
      if (edge.type === 'manage') {
        items.push({
          label: '反转上下级依赖',
          disabled: !editable(a) || !editable(b),
          run: () => void dependencies({ [edge.from]: [...(a.deps || []), edge.to], [edge.to]: (b.deps || []).filter(d => d !== edge.from) })
        });
      }
      items.push(
        '-',
        {
          label: '断开连线',
          key: 'Del',
          danger: true,
          disabled: edge.type === 'manage' ? !editable(b) : false,
          run: () => {
            clearSel?.();
            if (edge.type === 'peer') void sendGraphOp('peerEdge', { from: edge.from, to: edge.to, connected: false });
            else void disconnectManage(edge);
          }
        }
      );
      stage.showMenu(ev.clientX, ev.clientY, items);
    },

    getExtraCanvasMenuItems(at) {
      const extra = [];
      if (project?.proposals?.length) {
        const fp = project.proposals[0];
        extra.push(
          { label: '确认画布上的节点方案并执行', run: () => void send('proposalConfirm', { proposalId: fp.id, autoStart: true }) },
          { label: '放弃待确认方案', danger: true, run: () => void send('proposalReject', { proposalId: fp.id }) },
          '-'
        );
      }
      if (clip?.length) {
        extra.push(
          { label: `粘贴 ${clip.length} 个节点`, key: 'Ctrl+V', disabled: !canCopy(clip), run: () => void duplicate(clip, at, true) },
          { label: '粘贴（含连线）', key: 'Ctrl+Shift+V', disabled: !canCopy(clip), run: () => void duplicate(clip, at, false) }
        );
      }
      return extra;
    },

    onCopyNodes: ids => copySelection(ids),
    onPasteNodes: (at, withLinks) => { if (clip?.length) void duplicate(clip, at, !withLinks); },
    onDuplicateNodes: ids => void duplicate(ids),
    onDeleteNodes: ids => removeNodes(ids),
    onEscapeEmpty: () => inspect(null),
    onViewChange: v => rememberView(v)
  });

  // ---------------- Project Switcher & Inbox Popovers ----------------
  function collectInboxItems() {
    const out = [];
    const seen = new Set();
    for (const q of state?.pending || []) {
      const n = find(q.channel);
      if (!n) continue;
      seen.add(`${n.id}:ask`);
      out.push({
        id: q.id,
        nodeId: n.id,
        title: `${displayNameOf(n)} · ${q.kind === 'confirm' ? '待审批' : '待回答'}`,
        sub: q.kind === 'confirm' ? '等待批准工具或写操作权限' : '节点提出了问题等你确认'
      });
    }
    for (const it of project?.inbox || []) {
      if (it.kind === 'ask' && seen.has(`${it.nodeId}:ask`)) continue;
      out.push({
        id: it.id,
        nodeId: it.nodeId,
        title: `${it.number ? it.number + ' · ' : ''}${it.nodeName} · ${it.kind === 'proposal' ? '待确认方案' : '等你拍板'}`,
        sub: it.text || ''
      });
    }
    return out;
  }

  function renderSwitcherList() {
    const q = (ui('switch-q').value || '').trim().toLowerCase();
    const list = (state?.recent || []).filter(r => !q || `${r.title} ${r.goal} ${r.root}`.toLowerCase().includes(q));
    const frag = document.createDocumentFragment();
    if (!list.length) {
      frag.append(el('div', 'bp-pop-empty', q ? '没有匹配的蓝图' : '暂无蓝图记录'));
      ui('switch-list').replaceChildren(frag);
      return;
    }
    for (const r of list) {
      const row = el('div', 'bp-pop-row' + (!creating && project?.id === r.id ? ' is-current' : ''));
      const main = el('div', 'bp-pop-row-main');
      main.append(
        el('div', 'bp-pop-row-title', r.title || r.goal || '未命名蓝图'),
        el('div', 'bp-pop-row-sub', [
          baseName(r.root),
          `${r.nodeCount || 0} 节点`,
          r.runningCount ? `进行中 ${r.runningCount}` : '',
          r.inboxCount ? `待处理 ${r.inboxCount}` : ''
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
      delBtn.title = '删除蓝图';
      delBtn.append(icon('trash'));
      delBtn.onclick = ev => {
        ev.stopPropagation();
        ui('switcher').hidePopover();
        dialog('删除蓝图？', `将删除蓝图「${r.title || r.goal}」的画布与对话记录，不会删除本地文件。`, () => send('deleteProject', { target: r.id }));
      };
      acts.append(renBtn, delBtn);
      row.append(main, acts);
      row.onclick = () => {
        ui('switcher').hidePopover();
        if (project?.id === r.id) { creating = false; show(); }
        else void send('select', { target: r.id });
      };
      frag.append(row);
    }
    ui('switch-list').replaceChildren(frag);
  }

  function promptRenameProject(rec) {
    set('heading', '重命名蓝图');
    set('desc', '');
    ui('fields').hidden = false;
    set('role-label', '蓝图名称');
    ui('task-wrap').hidden = true;
    ui('switches-wrap').hidden = true;
    ui('role').value = rec.title || rec.goal || '';
    ui('role').removeAttribute('aria-invalid');
    modalAction = () => send('renameProject', { target: rec.id, title: ui('role').value.trim() });
    ui('dialog').showModal();
    ui('role').focus();
    ui('role').select();
  }

  // ---------------- Header & Toolbar Bindings ----------------
  const modes = ui('modes').querySelectorAll('button');
  for (const b of modes) {
    b.onclick = () => {
      mode = b.dataset.mode;
      for (const item of modes) pressed(item, item === b);
      syncInput();
    };
  }
  ui('create').onsubmit = e => e.preventDefault();
  ui('new').onclick = () => {
    stage.closeOverlays();
    creating = true;
    focusInput = true;
    showCanvas();
    show(true);
  };
  ui('open-folder').onclick = () => void openLocalFolderAsBlueprint();
  ui('home-folder').onclick = () => void openLocalFolderAsBlueprint();
  ui('home-blank').onclick = () => void send('createBlank', { template: 'blank' });
  ui('back').onclick = () => { creating = false; show(true); };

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
    show(true);
  };
  ui('pop-blank').onclick = () => {
    ui('switcher').hidePopover();
    void send('createBlank', { template: 'blank' });
  };
  ui('pop-folder').onclick = () => {
    ui('switcher').hidePopover();
    void openLocalFolderAsBlueprint();
  };

  ui('alert').onclick = () => {
    creating = false;
    showCanvas();
    const items = collectInboxItems();
    if (items.length === 1 && items[0].nodeId && find(items[0].nodeId)) {
      focusInput = true;
      inspect(items[0].nodeId, 'chat');
      return;
    }
    const frag = document.createDocumentFragment();
    for (const it of items) {
      const row = el('div', 'bp-pop-row');
      const main = el('div', 'bp-pop-row-main');
      main.append(el('div', 'bp-pop-row-title', it.title), el('div', 'bp-pop-row-sub', it.sub));
      row.append(main);
      row.onclick = () => {
        ui('inbox-pop').hidePopover();
        if (it.nodeId && find(it.nodeId)) {
          focusInput = true;
          inspect(it.nodeId, 'chat');
        }
      };
      frag.append(row);
    }
    ui('inbox-list').replaceChildren(frag);
    openPopoverBelow(ui('inbox-pop'), ui('alert'));
  };

  ui('proj-model').onclick = () => void pickProjectModel(ui('proj-model'));
  ui('prop-reject').onclick = () => {
    const fp = project?.proposals?.[0];
    void send('proposalReject', fp ? { proposalId: fp.id } : {});
  };
  ui('stop-all').onclick = () => void send('pause');
  ui('run').onclick = () => {
    if (project?.proposals?.length) {
      void send('proposalConfirm', { proposalId: project.proposals[0].id, autoStart: true });
    } else {
      void send('startAll', { confirm: true });
    }
  };
  ui('close').onclick = () => {
    inspect(null);
    canvas.focus({ preventScroll: true });
  };
  ui('detail').onkeydown = e => {
    if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
      ui('close').click();
    }
  };

  // ---------------- Detail Drawer & Dialog ----------------
  function inspect(id, page = 'chat') {
    if (selected !== id) { selected = id; tab = page || 'chat'; lastLog = null; }
    else if (page) { tab = page; }
    if (id && project && find(id)) {
      void call('blueprint', { op: 'openChat', id: project.id, projectId: project.id, nodeId: id }).catch(() => {});
    }
    stage.setSelection(id ? [id] : []);
    detail();
    if (id && matchMedia('(max-width: 780px)').matches) ui('close').focus({ preventScroll: true });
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

  function detail() {
    const n = find(selected);
    ui('detail').hidden = !n;
    if (ui('resizer')) ui('resizer').hidden = !n;
    if (!n) { lastTaskSig = ''; syncInput(); return; }

    const vState = visual(n);
    ui('name').dataset.state = vState;
    set('name', `${displayNameOf(n)} · ${status[vState] || n.state}`);

    const isBusy = busy(n);
    const nodeRunBtn = ui('node-run');
    nodeRunBtn.textContent = isBusy ? '停止' : '启动';
    nodeRunBtn.onclick = () => isBusy ? void send('pause', { nodeId: n.id }) : void send('startNode', { nodeId: n.id });

    const activeTab = ui(tab + '-tab') || ui('chat-tab');
    selectTab(activeTab);
    ui('file-count').hidden = !n.files.length;
    set('file-count', String(n.files.length));
    if (ui('note-count')) {
      ui('note-count').hidden = !(n.notes?.length);
      set('note-count', String(n.notes?.length || 0));
    }

    const isChatTab = tab === 'chat';
    chatSlot.hidden = !isChatTab;
    detailLog.hidden = isChatTab;

    const showTaskStrip = isChatTab && Boolean(n.task || n.brief);
    taskBar.hidden = !showTaskStrip;
    if (showTaskStrip) {
      const briefTxt = fmt(n.task || n.brief);
      const sig = `${n.id}:${briefTxt}`;
      if (sig !== lastTaskSig) {
        lastTaskSig = sig;
        taskBar.title = `${n.brief || n.task}\n点击编辑分工与重点交代`;
        taskBar.replaceChildren(el('b', '', '分工：'), el('span', 'wk-ellipsis wk-flex1', briefTxt));
        taskBar.onclick = () => editNode(n.id);
      }
    } else {
      lastTaskSig = '';
    }

    if (!isChatTab) {
      const log = detailLog, key = n.id + tab;
      const scroll = key === lastLog ? log.scrollTop : 0;
      log.setAttribute('aria-labelledby', activeTab.id);
      const content = document.createDocumentFragment();
      if (tab === 'files') {
        if (project.root) {
          const bpBar = el('div', 'wk-row');
          bpBar.append(
            button('打开 分工表.md', () => openFile(`${project.root.replace(/[\\/]+$/, '')}/.blueprint/分工表.md`), 'wk-btn ghost sm'),
            button(`打开 ${n.number || '节点'}.md`, () => openFile(`${project.root.replace(/[\\/]+$/, '')}/.blueprint/节点/${n.number}.md`), 'wk-btn ghost sm')
          );
          content.append(bpBar);
        }
        for (const f of n.files) {
          const file = button('', () => openFile(f.path), 'fr');
          file.title = f.path;
          file.append(icon('file'), el('span', 'wk-ellipsis wk-flex1', f.relPath), el('span', 'wk-muted wk-xs', f.action));
          content.append(file);
        }
        if (!n.files.length) content.append(el('p', 'wk-muted', '暂无改动或交付文件'));
      } else {
        // 1. Meta & Version Bar
        const metaSec = el('section', 'bp-sec');
        const metaHd = el('div', 'bp-sec-hd');
        metaHd.append(
          el('span', '', `${modelOf(n).name || modelOf(n).id} · ${permissionLabel(n)} · 第 ${n.currentVersion || 1} 版`),
          button('会话版本…', () => openVersionPopover(n.id, ui('reset')), 'wk-btn ghost sm')
        );
        metaSec.append(metaHd);
        if (n.usage) metaSec.append(el('div', 'wk-muted wk-xs', `输入 ${n.usage.input ?? '—'} · 输出 ${n.usage.output ?? '—'} tokens`));
        content.append(metaSec);

        // 2. Inter-node Notes (pass_note)
        if (n.notes?.length) {
          const noteSec = el('section', 'bp-sec');
          noteSec.append(el('div', 'bp-sec-hd', `节点间纸条记录 (${n.notes.length})`));
          for (const nt of [...n.notes].reverse()) {
            const card = el('div', 'bp-note-card');
            const meta = el('div', 'bp-note-meta');
            const label = nt.direction === 'out'
              ? `发出 → ${nt.peerNumber} ${nt.peerName}${nt.replyWanted ? '（需回话）' : ''}`
              : nt.direction === 'reply'
                ? `纸条回话 ⇄ ${nt.peerNumber} ${nt.peerName}`
                : `收到 ← ${nt.peerNumber} ${nt.peerName}`;
            const jumpBtn = button(label, () => {
              const peer = find(nt.peerId) || nodes().find(x => x.number === nt.peerNumber);
              if (peer) inspect(peer.id, 'chat');
            }, 'wk-btn ghost sm');
            const timeStr = nt.at ? new Date(nt.at).toLocaleTimeString('zh-CN', { hour12: false }) : '';
            meta.append(jumpBtn, el('span', '', timeStr));
            card.append(meta, el('div', 'bp-text', nt.text));
            noteSec.append(card);
          }
          content.append(noteSec);
        }

        // 3. Tool Calls
        for (const t of n.tools) {
          content.append(el('p', t.error ? 'bp-error' : 'bp-tool', `${t.error ? '异常' : t.running ? '执行中' : '已返回'} · ${t.name}  ${dur(t.ms)}`));
        }
        if (n.card) {
          content.append(el('b', '', n.card.title || '任务进度'));
          if (n.card.todos?.length) content.append(taskProgress(n.card.todos).box);
        }
        if (!n.tools.length && !n.notes?.length && !n.card) {
          content.append(el('p', 'wk-muted', '暂无活动记录'));
        }
      }
      log.replaceChildren(content);
      lastLog = key;
      log.scrollTop = scroll;
    }

    ui('edit').hidden = !canEditTask(n);
    ui('edit').disabled = isBusy;
    syncInput();
  }

  function dialog(title, description, action, edit, showInherit = false) {
    set('heading', title);
    set('desc', description);
    set('role-label', '岗位名称');
    ui('task-wrap').hidden = false;
    ui('switches-wrap').hidden = false;
    ui('inherit-wrap').hidden = !showInherit;
    ui('inherit').checked = Boolean(showInherit);
    modalAction = action;
    ui('fields').hidden = !edit;
    ui('role').value = edit?.name || '';
    ui('task').value = edit?.brief || edit?.task || '';
    ui('ro').checked = edit ? Boolean(edit.readOnly) : false;
    syncReadOnly(edit);
    for (const id of ['role', 'task']) ui(id).removeAttribute('aria-invalid');
    ui('desc').classList.remove('bp-error');
    ui('dialog').showModal();
    ui(edit ? 'role' : 'dismiss').focus();
  }

  ui('form').onsubmit = async e => {
    e.preventDefault();
    if (!ui('fields').hidden) {
      const needTask = !ui('task-wrap').hidden;
      const missing = (needTask ? ['role', 'task'] : ['role']).map(ui).filter(input => !input.value.trim());
      if (missing.length) {
        for (const input of missing) input.setAttribute('aria-invalid', 'true');
        set('desc', needTask ? '请填写岗位名称和任务内容。' : '请填写名称。');
        ui('desc').classList.add('bp-error');
        missing[0].focus();
        return;
      }
    }
    ui('dialog').close();
    const taskVal = ui('task').value.trim();
    await modalAction({
      name: ui('role').value.trim(),
      task: fmt(taskVal).slice(0, 300),
      brief: taskVal,
      readOnly: ui('ro').checked,
      inheritContext: !ui('inherit-wrap').hidden && ui('inherit').checked
    });
  };
  ui('fields').oninput = e => e.target.removeAttribute('aria-invalid');
  ui('dialog-close').onclick = ui('dismiss').onclick = () => ui('dialog').close();

  function addNode(parent, at) {
    if (ui('add').disabled || sending || !project) return;
    const hasParent = Boolean(parent && find(parent));
    const n = hasParent ? find(parent) : null;
    const existing = new Set(nodes().map(x => x.id));
    const nextNum = 'N' + (Number(project.nextSeq) || nodes().length);
    const desc = !hasParent
      ? `在画布中添加一个新的工作节点（${nextNum}）。`
      : `在「${displayNameOf(n)}」完成后执行（${nextNum}）。`;
    dialog('添加节点', desc, async fields => {
      const posArgs = at ? { x: Math.round(at.x - UC.NODE_W / 2), y: Math.round(at.y - UC.TITLE_H / 2) } : {};
      if (!await send('add', { ...fields, nodeId: n?.id, parent: n?.id || null, noParent: !hasParent, ...posArgs })) return;
      const added = nodes().find(x => !existing.has(x.id));
      if (!added) return;
      focusInput = true;
      inspect(added.id, 'chat');
    }, { readOnly: false }, hasParent);
  }

  ui('add').onclick = () => {
    const sel = stage.getSelection().filter(id => find(id));
    addNode(sel.length === 1 ? sel[0] : null);
  };

  function editNode(id) {
    const n = find(id);
    if (!canEditTask(n)) return inspect(id);
    dialog(`编辑分工 · ${n.number || ''}`, '', fields => send('edit', { ...fields, nodeId: id }), n, false);
  }

  function editProposalNode(propNodeId) {
    const pItem = proposalMap.get(propNodeId);
    if (!pItem) return;
    dialog(`修改待确认节点 · ${pItem.number}`, '确认方案前可自由调整岗位或任务交代：', fields => send('proposalUpdate', {
      proposalId: pItem.proposalId,
      action: 'editItem',
      itemNumber: pItem.number,
      name: fields.name,
      task: fields.task,
      brief: fields.brief,
      readOnly: fields.readOnly
    }), pItem, false);
  }

  ui('edit').onclick = () => editNode(selected);
  ui('reset').onclick = () => openVersionPopover(selected, ui('reset'));

  // ---------------- Show / Receive / Hide ----------------
  function show(immediateInput = false) {
    const home = !project || creating;
    if (state) updateTab(home ? '' : projectState());
    ui('home').hidden = !home;
    ui('project').hidden = home;
    ui('new').hidden = home;
    if (ui('proj-tools')) ui('proj-tools').hidden = home;
    ui('back').hidden = !project;
    const hasAny = Boolean(project || state?.recent?.length);
    ui('recent').hidden = !hasAny;
    const label = home ? `最近的蓝图 (${state?.recent?.length || 0})` : (project.title || fmt(project.goal));
    set('recent-label', label);
    ui('recent').title = label;
    ui('recent').setAttribute('aria-label', home ? label : `切换蓝图：${label}`);
    syncInput(immediateInput);
    if (!home) {
      stage.draw();
      if (!api.canvasViews[project.id]?.view) fitSoon();
    }
  }

  let prevGraphShape = '';

  function receive(data) {
    if (!data || (state && data.revision < state.revision)) return;
    const initial = !state;
    if (initial) {
      ui('goal-slot').replaceChildren();
      ui('goal-slot').setAttribute('aria-busy', 'true');
    }
    const switched = project?.id !== data.current?.id;
    const wasCreating = creating || (!initial && !project);
    const firstRun = switched && !initial && (wasCreating || data.current?.nodes.some(busy));
    if (switched || clip?.some(id => !data.current?.nodes.some(n => n.id === id))) clip = null;

    state = data;
    project = data.current;
    nodeMap = new Map((project?.nodes || []).map(n => [n.id, n]));
    api.onProjectChange();

    if (switched) {
      ui('dialog').close();
      stage.closeOverlays();
      stage.resetLocalPositions();
      creating = false;
      selected = null;
      tab = 'chat';
      lastLog = null;
      prevGraphShape = '';
    }

    ui('recent').hidden = !project && !(data.recent?.length);
    const phase = project ? projectState() : '';
    updateTab(creating ? '' : phase);

    const inboxItems = collectInboxItems();
    ui('alert').hidden = !inboxItems.length;
    if (inboxItems.length) set('alert', `待处理 ${inboxItems.length}`);
    syncReadOnly(find(selected));

    if (!project) {
      show(true);
      updateCreate();
      return;
    }

    if (!find(selected)) { selected = null; tab = 'chat'; }
    if (firstRun && !selected && !creating && nodes().length === 1) {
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

    if (switched) {
      const home = creating;
      ui('home').hidden = !home;
      ui('project').hidden = home;
      ui('new').hidden = home;
      if (ui('proj-tools')) ui('proj-tools').hidden = home;
      ui('back').hidden = false;
      ui('recent').hidden = false;
      const label = home ? `最近的蓝图 (${state?.recent?.length || 0})` : (project.title || fmt(project.goal));
      set('recent-label', label);
      ui('recent').title = label;
      ui('recent').setAttribute('aria-label', home ? label : `切换蓝图：${label}`);
    }

    const shapeKey = JSON.stringify([
      nodes().map(n => n.id),
      (project.proposals || []).flatMap(p => (p.nodes || []).map(x => x.number))
    ]);
    const shapeExpanded = !switched && prevGraphShape && prevGraphShape !== shapeKey && Object.keys(project.positions || {}).length === 0;
    prevGraphShape = shapeKey;

    if (switched) {
      const savedView = api.canvasViews[project.id];
      if (savedView?.pos && !Object.keys(project.positions || {}).length) {
        void sendGraphOp('layout', { nodes: savedView.pos }).catch(() => {});
      }
      stage.draw();
      if (savedView?.view) stage.setView(savedView.view);
      else if (savedView?.camera) stage.setView({ x: savedView.camera.x, y: savedView.camera.y, k: savedView.camera.z || 1 });
      else fitSoon();
    } else {
      stage.draw();
      if (shapeExpanded) fitSoon();
    }

    const done = nodes().filter(n => n.state === 'done').length;
    const skipped = nodes().filter(n => n.skipped).length;
    const isRun = running();
    const hasProposals = Boolean(project.proposals?.length);
    set('title', project.title || fmt(project.goal));
    ui('title').title = project.goal;
    if (summaryState.dataset.state !== phase) {
      summaryState.dataset.state = phase;
      summaryState.textContent = status[phase] || '';
    }
    const info = ` · ${done}/${Math.max(0, nodes().length - skipped)}${skipped ? ` · 跳过 ${skipped}` : ''}`;
    if (summaryInfo.textContent !== info) summaryInfo.textContent = info;
    ui('info').title = [
      project.title || project.goal,
      `${project.model?.name || project.model?.id || ''} · ${project.root}`,
      project.personaName,
      ...(project.attachments || []).map(a => a.name)
    ].filter(Boolean).join('\n');

    set('proj-model', project.model?.name || project.model?.id || '选择模型');
    ui('prop-reject').hidden = !hasProposals;
    ui('stop-all').hidden = !isRun;

    const blocked = nodes().find(n => n.state === 'error');
    const hint = data.storageError || (!data.rootAvailable
      ? '当前绑定的本地文件夹不存在或无法访问。'
      : hasProposals || project.review
        ? '请核对画布上的虚线待定节点、连线与岗位说明，点击右上角「确认分工并执行」。'
        : blocked ? `${displayNameOf(blocked)} 失败，可单击该节点在对话中重试或补充说明。` : '');
    set('hint', hint);
    ui('hint').hidden = !hint;

    ui('add').disabled = nodes().length >= MAX_NODES;
    const complete = nodes().length > 0 && (done + skipped === nodes().length) && !hasProposals && !project.review;
    ui('run').disabled = !data.rootAvailable || (!hasProposals && !project.review && (nodes().length === 0 || complete));
    ui('run').hidden = complete;
    set('run', hasProposals || project.review ? '确认分工并执行' : '全部启动');

    detail();
    ui('back').disabled = sending;
    ui('recent').disabled = sending;
    if (switched) syncInput(true);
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
        api.canvasViews[project.id] = { view: stage.getView() };
        api.persist();
      }
    }
    stage.closeOverlays();
    for (const pop of document.querySelectorAll('.bp-pop:popover-open')) {
      try { pop.hidePopover(); } catch {}
    }
    clearTimeout(retryTimer);
    retryKey = undefined;
    cancelAnimationFrame(fitFrame);
    fitFrame = undefined;
    cancelAnimationFrame(inputFrame);
    inputFrame = undefined;
    if (lastInput !== undefined) {
      lastInput = undefined;
      void call('blueprint', { op: 'input' }).catch(() => {});
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !ui('app').hidden) {
      lastInput = undefined;
      syncInput(true);
      void refresh();
    }
  });

  void refresh();
  updateCreate();

  function returnToNode(projectId, id) {
    if (project?.id !== projectId || !find(id)) return;
    creating = false;
    showCanvas();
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
