// Blueprint canvas & detail view — uses AllDeUnifiedCanvas (the exact same node & graph UI/ports/customizer as Team Collaboration)
// while keeping native ChatWidget conversation sessions (#bp-goal-slot / #bp-chat-slot) and host-owned execution/approvals.
window.mountBlueprint = function (api) {
  'use strict';
  const { $, el, icon, call, toast, openFile, dur, showCanvas, selectTab, taskProgress, pickHistory } = api;
  const UC = window.AllDeUnifiedCanvas;
  const ui = id => $('bp-' + id);
  const canvas = ui('canvas');
  const MAX_NODES = 24;
  const status = {
    ready: '待执行', running: '进行中', stopping: '暂停中', done: '已完成', paused: '已暂停', error: '失败',
    wait: '等待依赖', ask: '待回答', confirm: '待审批', review: '待确认分工', skipped: '已跳过',
    storage: '存储异常', unavailable: '目录不可用'
  };
  const summaryState = el('span', 'bp-run-state'), summaryInfo = el('span');
  summaryState.setAttribute('role', 'status');
  ui('info').replaceChildren(summaryState, summaryInfo);

  let state, project, selected, mode = 'plan', tab = 'chat', creating = false, sending = false;
  let modalAction, lastRequest, lastLog, picking = false, clip = null;
  let persistTimer, fitFrame;
  let nodeMap = new Map();

  const nodes = () => project?.nodes || [];
  const find = id => nodeMap.get(id);
  const busy = n => Boolean(n && ['running', 'stopping'].includes(n.state));
  const running = () => nodes().some(busy);
  const pending = n => state?.pending?.find(q => q.channel === n.id);
  const ready = n => n.deps.every(id => find(id)?.skipped ? ready(find(id)) : find(id)?.state === 'done');
  const readOnly = n => state?.permission === 'readonly' || project?.readOnly || n.readOnly || n.permission === 'readonly';
  const permissionLabel = n => readOnly(n)
    ? '只读'
    : ({ auto: '自动允许', fullAuto: '全自动', ask: '每次询问' })[n.permission || state?.permission] || '';

  function visual(n) {
    if (n.skipped) return 'skipped';
    const request = pending(n);
    if (request) return request.kind === 'confirm' ? 'confirm' : 'ask';
    if (project?.review && n.kind === 'plan' && n.state === 'done') return 'review';
    return n.state === 'ready' && !ready(n) ? 'wait' : n.state;
  }

  function toneOf(s) {
    if (s === 'running' || s === 'stopping') return 'running';
    if (s === 'ask' || s === 'confirm' || s === 'review') return 'ask';
    if (s === 'done') return 'done';
    if (s === 'error') return 'error';
    return 'idle';
  }

  // Match computeBlueprintSessionState in blueprint.mjs: waiting input > active run > error > idle > done.
  function projectState() {
    if (state.pending.length) return state.pending.some(q => q.kind === 'question') ? 'ask' : 'confirm';
    const phases = new Set(nodes().map(visual));
    if (phases.has('review')) return 'review';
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
    if (button.dataset.state === phase) return;
    button.dataset.state = phase;
    button.title = phase ? `画布 · ${status[phase]}` : '画布';
  }

  const button = (label, fn, cls = 'wk-btn') => {
    const b = el('button', cls, label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  };
  const set = (id, value) => { if (ui(id).textContent !== value) ui(id).textContent = value; };
  const pressed = (b, yes) => b.setAttribute('aria-pressed', String(yes));
  const fmt = s => String(s || '').replace(/\s+/g, ' ').trim();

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
      const hasOverlay = Boolean(document.querySelector(':popover-open,.tc-morepanel,.tc-nsearch,.tc-cmenu'));
      const visible = state && !document.hidden && !ui('app').hidden && !ui('dialog').open &&
        !hasOverlay && (!home || !running()) && innerWidth && innerHeight &&
        pane.width && pane.height && r.width && r.height &&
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
          n.id, busy(n), ready(n), n.state, n.requestCount || 0, !!n.skipped,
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
  for (const id of ['goal-slot', 'chat-slot', 'task-bar', 'app', 'detail', 'home', 'create', 'modes']) {
    slots.observe(ui(id));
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
      syncInput();
    };
  }
  for (const id of ['home', 'detail']) ui(id).addEventListener('scroll', syncInput, { passive: true });
  document.addEventListener('toggle', syncInput, true);
  new MutationObserver(syncInput).observe(ui('dialog'), { attributes: true, attributeFilter: ['open'] });
  new MutationObserver(() => syncInput()).observe(document.body, { childList: true });
  window.addEventListener('resize', syncInput);

  function updateCreate() {
    ui('back').disabled = sending;
    ui('recent').disabled = sending || running();
    syncInput();
  }

  function readOnlyLockedReason(n) {
    if (project?.readOnly) return '蓝图已设为只读';
    if (state?.permission === 'readonly') return '当前目录只读';
    if (n && (n.kind === 'think' || (n.kind === 'plan' && (project?.review || n.state !== 'done')))) {
      return '梳理/规划阶段节点固定为只读';
    }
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
    if (sending) return false;
    sending = true;
    updateCreate();
    try {
      const value = await call('blueprint', { op, id: project?.id || '', ...data });
      receive(value);
      if (op === 'select') { creating = false; showCanvas(); }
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

  async function pickNodeModel(id, anchor) {
    const owner = project?.id, n = find(id);
    if (!n || busy(n) || picking || sending) return;
    picking = true;
    anchor?.setAttribute?.('aria-expanded', 'true');
    updateCreate();
    try {
      const fallback = { key: 'blueprint', label: '跟随蓝图', description: project.model.name || project.model.id };
      const ref = await pickModelAt(anchor, {
        current: n.model || undefined,
        title: `节点模型 · ${n.name}`,
        extras: [fallback],
        extraSelected: n.model ? undefined : fallback.key
      });
      if (!ref || owner !== project?.id || !find(id) || ui('app').hidden || creating) return;
      if (ref.extra === fallback.key) await send('model', { nodeId: id, model: null });
      else if (ref.vendor && ref.id) await send('model', { nodeId: id, model: { vendor: ref.vendor, id: ref.id } });
    } catch (err) {
      toast(err.message, true);
    } finally {
      picking = false;
      anchor?.setAttribute?.('aria-expanded', 'false');
      updateCreate();
    }
  }

  // ---------------- Graph Editing Helpers ----------------
  const KIND_ROLE_LABEL = {
    think: '需求梳理',
    plan: '规划 / 协调',
    direct: '直接执行',
    integrate: '集成 / 验收'
  };
  const DEFAULT_KIND_TASKS = new Set([
    '通过提问厘清目标、限制和验收标准；当前阶段只读，不改动文件。',
    '阅读代码后给出可确认的分工方案；当前阶段只读，不改动文件。',
    '围绕目标直接阅读、修改、验证并交付结果。',
    '检查上游改动，跑通验证，总结最终交付。'
  ]);
  const roleDisplayOf = n => {
    const t = fmt(n.task);
    if (n.kind !== 'expert' && (!t || DEFAULT_KIND_TASKS.has(t))) return KIND_ROLE_LABEL[n.kind] || t;
    return t || KIND_ROLE_LABEL[n.kind] || '未设职责';
  };
  const nodeHeaderState = s => {
    if (s === 'running') return '工作中';
    if (s === 'stopping') return '暂停中';
    if (s === 'ask') return '待回答';
    if (s === 'confirm') return '待审批';
    if (s === 'review') return '待确认';
    if (s === 'error') return '失败';
    return '';
  };

  const editable = n => Boolean(n && n.kind === 'expert' && n.state !== 'done' && !running());
  const canEditTask = n => Boolean(n && !busy(n) && !running());
  const modelOf = n => n.effectiveModel || n.model || project.model;
  const workOnly = ids => ids.length > 0 && ids.every(id => find(id)?.kind === 'expert');
  const canCopy = ids => !running() && workOnly(ids) && nodes().length + ids.length <= MAX_NODES;
  const canToggle = ids => !running() && ids.length > 0 && ids.every(id => find(id) && !busy(find(id)));
  const canRemove = ids => !running() && ids.length > 0 && ids.every(id => editable(find(id)) && !find(id).started) &&
    (!nodes().some(n => n.kind === 'integrate') || nodes().some(n => n.kind === 'expert' && !ids.includes(n.id)));
  const depsOf = ids => Object.fromEntries(ids.map(id => [id, [...(find(id)?.deps || [])]]));

  async function dependencies(deps) {
    const ids = Object.keys(deps).filter(id => find(id) && JSON.stringify(deps[id]) !== JSON.stringify(find(id).deps));
    if (!ids.length || sending) return false;
    if (ids.some(id => !editable(find(id)))) {
      toast('只能修改未完成的工作节点的前置依赖。', true);
      return false;
    }
    return Boolean(await send('dependencies', { ids, deps }));
  }

  function disconnectManage({ from, to }) {
    const target = find(to);
    if (!target) return false;
    return dependencies({ [to]: target.deps.filter(d => d !== from) });
  }

  function toggleSkip(ids) {
    const valid = ids.filter(id => find(id) && !busy(find(id)));
    if (!valid.length || running()) return;
    const enableNext = valid.every(id => Boolean(find(id).skipped));
    return sendGraphOp('nodeEnabled', { ids: valid, enabled: enableNext }).catch(err => toast(err.message, true));
  }

  function removeNodes(ids) {
    const valid = ids.filter(id => find(id));
    if (!canRemove(valid)) return;
    dialog('移出画布？', `将删除 ${valid.length} 个未执行的工作节点及相关连线，不会删除文件。`, () => send('remove', { ids: valid }));
  }

  function copySelection(ids) {
    const valid = ids.filter(id => find(id));
    if (!workOnly(valid)) return toast('请选择工作节点进行复制。');
    clip = [...valid];
    toast(`已复制 ${valid.length} 个工作节点`);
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
    const choices = nodes().filter(x => x.id !== id && x.kind !== 'integrate');
    stage.showMenu(cx, cy, [
      { head: `前置依赖 · ${n.name}` },
      ...choices.map(x => {
        const linked = n.deps.includes(x.id);
        return {
          label: `${linked ? '✓ ' : '　'}${x.name}`,
          run: () => linked
            ? void disconnectManage({ from: x.id, to: id })
            : void dependencies({ [id]: [...new Set([...n.deps, x.id])] })
        };
      })
    ]);
  }

  function confirmResetNode(nodeId) {
    const n = find(nodeId);
    if (!n) return;
    dialog(
      '重置节点？',
      n.kind === 'plan' ? '将清除本次分工和后续节点记录，不撤销文件。' : '将清空当前节点记录，下游需要重新执行。已改动的文件不会被撤销。',
      () => send('reset', { nodeId })
    );
  }

  // ---------------- View Persistence per Blueprint ----------------
  function rememberView(v) {
    if (!project) return;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      if (!project) return;
      api.canvasViews[project.id] = { view: v || stage.getView() };
      for (const id of Object.keys(api.canvasViews)) {
        if (id !== project.id && !state?.recent?.some(r => r.id === id)) delete api.canvasViews[id];
      }
      api.persist();
    }, 220);
  }

  function fitSoon() {
    cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(() => stage.fitView());
  }

  // ---------------- Mount Unified Graph Stage ----------------
  const stage = UC.createGraphStage({
    stageEl: canvas,
    ariaLabel: '蓝图节点画布',
    searchPlaceholder: '找 AI 或任务  /',
    primaryCategoryLabel: '蓝图节点',
    primaryWidgetLabel: '岗位',
    runningChipLabel: '工作中',
    defaultPersonaLabel: '跟随蓝图默认人设',
    showReadOnlyInMore: true,
    getReadOnlyLockedReason: rawNode => readOnlyLockedReason(rawNode),
    pickModelAt,
    modelConfigAt,
    toast: (msg, isErr) => toast(msg, isErr),

    getNodes() {
      const all = nodes();
      const isRun = running();
      return all.map(n => {
        const s = visual(n);
        const effModel = modelOf(n);
        const modelLabel = (effModel?.name || effModel?.id || '') + (n.modelConfigSummary ? ' · ' + n.modelConfigSummary : '');
        const canEditThis = !busy(n);
        const roleVal = n.error ? fmt(n.error) : roleDisplayOf(n);
        return {
          id: n.id,
          baseId: n.id,
          name: n.name,
          avatarUrl: typeof n.avatar === 'string' && n.avatar.startsWith('data:image/') ? n.avatar : '',
          enabled: !n.skipped,
          canToggleEnabled: !isRun && !busy(n),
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
          primaryTitle: [n.error, n.task, canEditThis ? '点一下编辑岗位与任务分工' : ''].filter(Boolean).join('\n'),
          onPrimaryClick: () => editNode(n.id),
          modelValue: modelLabel,
          modelEditable: !busy(n),
          modelTitle: `${n.model ? '节点模型：' : '当前生效模型：'}${modelLabel}${busy(n) ? '' : '\n点一下换模型'}`,
          onModelClick: anchor => void pickNodeModel(n.id, anchor),
          tone: toneOf(s),
          statusText: nodeHeaderState(s),
          statusTip: [
            `${n.name} · ${status[s] || ''}`,
            permissionLabel(n),
            n.effectiveRoot && n.effectiveRoot !== project.root ? `工作目录：${n.effectiveRoot}` : ''
          ].filter(Boolean).join(' · '),
          cardTip: `${n.name} · ${status[s] || ''}\n${n.task || ''}\n双击打开节点对话 · 点「岗位」编辑分工 · 右键更多操作`,
          inDisabled: isRun,
          outDisabled: isRun,
          peerDisabled: isRun,
          onPortClick: (side, portEl) => {
            if (side === 'out') addNode(n.id);
            else if (side === 'in') openParentsMenu(n.id, portEl);
          },
          raw: n,
          effectiveModel: effModel
        };
      });
    },

    getEdges() {
      const out = [];
      for (const n of nodes()) {
        for (const dep of n.deps || []) out.push({ from: dep, to: n.id, type: 'manage' });
      }
      for (const p of project?.peers || []) {
        out.push({ from: p.from, to: p.to, type: 'peer' });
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

    canRenameNode: n => !running() && !sending && !busy(n.raw || n),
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
        [oldTo]: oldNode.deps.filter(x => x !== from),
        [newTo]: [...new Set([...newNode.deps, from])]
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
      if (selected && selected !== nodeId && selIds.length === 1) {
        inspect(nodeId, tab);
      }
    },

    onNodeDoubleClick(nodeId) {
      inspect(nodeId, 'chat');
    },

    onNodeEnter(nodeId) {
      inspect(nodeId, 'chat');
    },

    onNodeContextMenu(nodeId, selIds, ev) {
      const n = find(nodeId);
      if (!n) return;
      const collapsedSet = new Set(project?.collapsed || []);
      const items = [];
      if (selIds.length === 1) {
        items.push(
          { head: n.name },
          { label: '节点对话', key: '双击', run: () => inspect(nodeId, 'chat') },
          { label: '查看文件', key: n.files.length ? String(n.files.length) : '', run: () => inspect(nodeId, 'files') },
          { label: '查看活动', run: () => inspect(nodeId, 'tools') },
          { label: '回放此节点', run: () => api.showReplay(project.id, nodeId) },
          '-',
          { label: '重命名', key: 'F2', disabled: running(), run: () => stage.startNodeRename(nodeId) },
          { label: '编辑分工…', disabled: !canEditTask(n), run: () => editNode(nodeId) },
          { label: '更多设置（人设 / 权限 / 参数）…', run: () => stage.openNodeMorePanel(nodeId) },
          { label: '选择模型…', disabled: busy(n), run: () => void pickNodeModel(nodeId, canvas) },
          { label: '添加下游节点…', disabled: ui('add').disabled || n.kind === 'integrate', run: () => addNode(nodeId) },
          { label: '管理前置依赖…', disabled: !editable(n), run: () => openParentsMenu(nodeId, ev) },
          { label: '重置节点…', disabled: (project.review && n.kind !== 'plan') || busy(n), run: () => confirmResetNode(nodeId) }
        );
      } else {
        const internalManage = selIds.filter(k => editable(find(k)) && find(k).deps.some(dep => selIds.includes(dep)));
        const internalPeers = (project?.peers || []).filter(p => selIds.includes(p.from) && selIds.includes(p.to));
        items.push(
          { head: `已选 ${selIds.length} 个节点` },
          {
            label: '断开所选节点之间的连线',
            disabled: !internalManage.length && !internalPeers.length,
            run: async () => {
              for (const p of internalPeers) await sendGraphOp('peerEdge', { from: p.from, to: p.to, connected: false });
              if (internalManage.length) {
                await dependencies(Object.fromEntries(internalManage.map(k => [k, find(k).deps.filter(dep => !selIds.includes(dep))])));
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
        { label: '复制', key: 'Ctrl+C', disabled: !workOnly(selIds), run: () => copySelection(selIds) },
        { label: '创建副本', key: 'Ctrl+D', disabled: !canCopy(selIds), run: () => void duplicate(selIds) },
        { label: '移出画布…', key: 'Del', danger: true, disabled: !canRemove(selIds), run: () => removeNodes(selIds) }
      );
      stage.showMenu(ev.clientX, ev.clientY, items);
    },

    onEdgeContextMenu(edge, ev, clearSel) {
      const a = find(edge.from), b = find(edge.to);
      if (!a || !b) return;
      const items = [
        { head: edge.type === 'manage' ? `${a.name} → ${b.name}（上下级依赖）` : `${a.name} ⇄ ${b.name}（协作）` },
        { label: '查看上游节点', run: () => inspect(edge.from, 'chat') },
        { label: '查看下游节点', run: () => inspect(edge.to, 'chat') }
      ];
      if (edge.type === 'manage') {
        items.push({
          label: '反转上下级依赖',
          disabled: !editable(a) || !editable(b),
          run: () => void dependencies({ [edge.from]: [...a.deps, edge.to], [edge.to]: b.deps.filter(d => d !== edge.from) })
        });
      }
      items.push(
        '-',
        {
          label: '断开连线',
          key: 'Del',
          danger: true,
          disabled: edge.type === 'manage' ? !editable(b) : running(),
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
      if (!clip?.length) return [];
      return [
        { label: `粘贴 ${clip.length} 个工作节点`, key: 'Ctrl+V', disabled: !canCopy(clip), run: () => void duplicate(clip, at, true) },
        { label: '粘贴（含连线）', key: 'Ctrl+Shift+V', disabled: !canCopy(clip), run: () => void duplicate(clip, at, false) }
      ];
    },

    onCopyNodes: ids => copySelection(ids),
    onPasteNodes: (at, withLinks) => { if (clip?.length) void duplicate(clip, at, !withLinks); },
    onDuplicateNodes: ids => void duplicate(ids),
    onDeleteNodes: ids => removeNodes(ids),
    onEscapeEmpty: () => inspect(null),
    onViewChange: v => rememberView(v)
  });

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
    void refresh();
  };
  ui('back').onclick = () => { creating = false; show(); };
  ui('recent').onclick = async () => {
    if (running() || sending || !project) return;
    const before = project.id;
    const target = await pickHistory(ui('recent'), 'recent', creating ? null : before);
    if (!target || !project || project.id !== before || running() || sending || ui('app').hidden) return;
    if (target === before) { creating = false; show(); }
    else await send('select', { target });
  };
  ui('alert').onclick = () => {
    creating = false;
    showCanvas();
    const ch = state?.pending?.[0]?.channel;
    if (ch) inspect(ch);
  };
  ui('run').onclick = () => running() ? send('pause') : send('run', { confirm: project.review });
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
  function syncRunButtonVisibility() {
    if (!project) return;
    const done = nodes().filter(n => n.state === 'done').length;
    const skipped = nodes().filter(n => n.skipped).length;
    const complete = done + skipped === nodes().length;
    const singleChatOpen = nodes().length === 1 && !project.review && selected === nodes()[0]?.id;
    ui('run').hidden = complete || singleChatOpen;
  }

  function inspect(id, page = 'chat') {
    if (selected !== id) { selected = id; tab = 'chat'; lastLog = null; }
    tab = page;
    syncRunButtonVisibility();
    stage.setSelection(id ? [id] : []);
    detail();
    if (id && matchMedia('(max-width: 780px)').matches) ui('close').focus({ preventScroll: true });
  }

  for (const b of ui('detail').querySelectorAll('[data-tab]')) {
    b.onclick = () => { tab = b.dataset.tab; detail(); };
  }

  const detailLog = ui('log');
  const taskBar = ui('task-bar');
  const chatSlot = ui('chat-slot');
  let lastTaskSig = '';

  function detail() {
    const n = find(selected);
    ui('detail').hidden = !n;
    if (!n) { lastTaskSig = ''; syncInput(); return; }
    ui('name').dataset.state = visual(n);
    set('name', `${n.name} · ${status[visual(n)]}`);
    ui('watch-node').onclick = () => api.showReplay(project.id, n.id);
    const activeTab = ui(tab + '-tab');
    selectTab(activeTab);
    ui('file-count').hidden = !n.files.length;
    set('file-count', String(n.files.length));

    const isChatTab = tab === 'chat';
    chatSlot.hidden = !isChatTab;
    detailLog.hidden = isChatTab;

    const showTaskStrip = isChatTab && nodes().length > 1 && !!n.task;
    taskBar.hidden = !showTaskStrip;
    if (showTaskStrip) {
      const sig = `${n.id}:${n.task}`;
      if (sig !== lastTaskSig) {
        lastTaskSig = sig;
        taskBar.title = n.task;
        taskBar.replaceChildren(el('b', '', '分工：'), el('span', 'wk-ellipsis wk-flex1', fmt(n.task)));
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
        for (const f of n.files) {
          const file = button('', () => openFile(f.path), 'fr');
          file.title = f.path;
          file.append(icon('file'), el('span', 'wk-ellipsis wk-flex1', f.relPath), el('span', 'wk-muted wk-xs', f.action));
          content.append(file);
        }
        if (!n.files.length) content.append(el('p', 'wk-muted', '暂无文件'));
      } else {
        content.append(el('span', 'wk-muted wk-small', `${modelOf(n).name || modelOf(n).id} · ${permissionLabel(n)}`));
        if (n.usage) content.append(el('p', '', `输入 ${n.usage.input ?? '—'} · 输出 ${n.usage.output ?? '—'} tokens`));
        for (const t of n.tools) {
          content.append(el('p', t.error ? 'bp-error' : 'bp-tool', `${t.error ? '异常' : t.running ? '执行中' : '已返回'} · ${t.name}  ${dur(t.ms)}`));
        }
        if (n.card) {
          content.append(el('b', '', n.card.title || '任务进度'));
          if (n.card.todos?.length) content.append(taskProgress(n.card.todos).box);
        }
        if (!n.tools.length && !n.card) content.append(el('p', 'wk-muted', '暂无活动'));
      }
      log.replaceChildren(content);
      lastLog = key;
      log.scrollTop = scroll;
    }

    const reviewing = project.review && n.kind !== 'plan';
    ui('reset').disabled = reviewing;
    ui('edit').hidden = !canEditTask(n);
    ui('edit').disabled = busy(n);
    syncInput();
  }

  function dialog(title, description, action, edit) {
    set('heading', title);
    set('desc', description);
    modalAction = action;
    ui('fields').hidden = !edit;
    ui('role').value = edit?.name || '';
    ui('task').value = edit?.task || '';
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
      const missing = ['role', 'task'].map(ui).filter(input => !input.value.trim());
      if (missing.length) {
        for (const input of missing) input.setAttribute('aria-invalid', 'true');
        set('desc', '请填写岗位名称和任务。');
        ui('desc').classList.add('bp-error');
        missing[0].focus();
        return;
      }
    }
    ui('dialog').close();
    await modalAction({ name: ui('role').value, task: ui('task').value, readOnly: ui('ro').checked });
  };
  ui('fields').oninput = e => e.target.removeAttribute('aria-invalid');
  ui('dialog-close').onclick = ui('dismiss').onclick = () => ui('dialog').close();

  function addNode(parent, at) {
    if (ui('add').disabled || sending || !project) return;
    const hasParent = Boolean(parent && find(parent));
    const n = hasParent ? find(parent) : nodes()[0];
    const existing = new Set(nodes().map(x => x.id));
    const desc = !hasParent
      ? '在画布中添加一个新的工作节点。'
      : n.kind === 'integrate' ? '作为独立分支加入集成。' : `在「${n.name}」完成后执行。`;
    dialog('添加节点', desc, async fields => {
      const posArgs = at ? { x: Math.round(at.x - UC.NODE_W / 2), y: Math.round(at.y - UC.TITLE_H / 2) } : {};
      if (!await send('add', { ...fields, nodeId: n.id, noParent: !hasParent, ...posArgs })) return;
      const added = nodes().find(x => !existing.has(x.id));
      if (!added) return;
      stage.setSelection([added.id]);
    }, { readOnly: false });
  }

  ui('add').onclick = () => {
    const sel = stage.getSelection();
    addNode(sel.length === 1 ? sel[0] : null);
  };

  function editNode(id) {
    const n = find(id);
    if (!canEditTask(n)) return inspect(id);
    dialog('编辑分工', '', fields => send('edit', { ...fields, nodeId: id }), n);
  }
  ui('edit').onclick = () => editNode(selected);
  ui('reset').onclick = () => confirmResetNode(selected);

  // ---------------- Show / Receive / Hide ----------------
  function show() {
    const home = !project || creating;
    if (state) updateTab(home ? '' : projectState());
    ui('home').hidden = !home;
    ui('project').hidden = home;
    ui('new').hidden = home;
    if (ui('proj-tools')) ui('proj-tools').hidden = home;
    ui('back').hidden = !project;
    const label = home ? '最近的蓝图' : fmt(project.goal);
    set('recent-label', label);
    ui('recent').title = label;
    ui('recent').setAttribute('aria-label', home ? label : `切换蓝图：${label}`);
    syncInput();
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
    const firstRun = switched && !initial && data.current?.nodes.some(busy) && !state.recent.some(r => r.id === data.current.id);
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

    ui('recent').hidden = !project;
    ui('recent').disabled = ui('new').disabled = running();
    const phase = project ? projectState() : '';
    updateTab(creating ? '' : phase);

    const alertTotal = data.pending.length;
    ui('alert').hidden = !alertTotal;
    if (alertTotal) set('alert', `${data.pending.every(q => q.kind === 'confirm') ? '待审批' : '待回答'} ${alertTotal}`);
    syncReadOnly(find(selected));
    updateCreate();

    if (switched || !project) show();
    if (!project) {
      if (initial) syncInput(true);
      return;
    }

    // Legacy view migration & initial camera restoration on project switch
    const shapeKey = JSON.stringify(nodes().map(n => n.id));
    const shapeExpanded = !switched && prevGraphShape && prevGraphShape !== shapeKey && Object.keys(project.positions || {}).length === 0;
    prevGraphShape = shapeKey;

    if (switched) {
      const savedView = api.canvasViews[project.id];
      if (savedView?.pos && !Object.keys(project.positions || {}).length) {
        void sendGraphOp('layout', { nodes: savedView.pos }).catch(() => {});
      }
      if (savedView?.view) {
        stage.draw();
        stage.setView(savedView.view);
      } else if (savedView?.camera) {
        stage.draw();
        stage.setView({ x: savedView.camera.x, y: savedView.camera.y, k: savedView.camera.z || 1 });
      } else {
        stage.draw();
        fitSoon();
      }
    } else {
      stage.draw();
      if (shapeExpanded) fitSoon();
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

    const done = nodes().filter(n => n.state === 'done').length;
    const skipped = nodes().filter(n => n.skipped).length;
    set('title', fmt(project.goal));
    ui('title').title = project.goal;
    if (summaryState.dataset.state !== phase) {
      summaryState.dataset.state = phase;
      summaryState.textContent = status[phase];
    }
    const info = ` · ${done}/${Math.max(0, nodes().length - skipped)}${skipped ? ` · 跳过 ${skipped}` : ''}`;
    if (summaryInfo.textContent !== info) summaryInfo.textContent = info;
    ui('info').title = [
      project.goal,
      `${project.model.name || project.model.id} · ${project.root}`,
      project.personaName,
      ...(project.attachments || []).map(a => a.name)
    ].filter(Boolean).join('\n');

    const blocked = nodes().find(n => n.state === 'error');
    const hint = data.storageError || (!data.rootAvailable
      ? '请切回原目录后继续。'
      : project.review
        ? '请核对节点任务、连线、接口与读写权限，点击右上角「确认分工并执行」。'
        : blocked ? `${blocked.name} 失败，可在节点对话中重试或修改消息重发。` : '');
    set('hint', hint);
    ui('hint').hidden = !hint;

    ui('add').disabled = running() || nodes().length >= MAX_NODES || (nodes()[0]?.kind === 'plan' && nodes()[0]?.state !== 'done');
    const complete = done + skipped === nodes().length;
    const singleChatOpen = nodes().length === 1 && !project.review && selected === nodes()[0]?.id;
    ui('run').disabled = !running() && (complete || !!blocked || !data.rootAvailable);
    ui('run').hidden = complete || singleChatOpen;
    set('run', running() ? '暂停全部' : project.review ? '确认分工并执行' : '继续执行');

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
        api.canvasViews[project.id] = { view: stage.getView() };
        api.persist();
      }
    }
    stage.closeOverlays();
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
  updateCreate();
  ui('watch').onclick = () => api.showReplay(project.id);

  function returnToNode(projectId, id) {
    if (project?.id !== projectId || !find(id)) return;
    creating = false;
    showCanvas();
    inspect(id);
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
