// 蓝图（Blueprint）前端视图 — 与「团队协作」共用 AllDeUnifiedCanvas 底层画布与可视化产物工作台，
// 每个节点挂载独立原生 ChatWidget（#bp-goal-slot / #bp-chat-slot），并串联团队协作成员、工作看板与 Skill 导出。
window.mountBlueprint = function (api) {
  'use strict';
  const { $, el, icon, call, toast, openFile, selectTab } = api;
  const boot = api.boot || (typeof window !== 'undefined' && window.__ALLDE_BOOT_BP__) || {};
  const standalone = boot.standalone && typeof boot.standalone === 'object' ? boot.standalone : null;
  const initialView = !standalone && boot.initialView && typeof boot.initialView === 'object' ? boot.initialView : null;
  const panelKey = typeof boot.panelKey === 'string' && boot.panelKey ? boot.panelKey : 'allde.workflows';
  const isStandaloneNode = standalone?.mode === 'node';
  const isStandaloneProject = standalone?.mode === 'project';
  if (standalone && typeof document !== 'undefined' && document.body?.classList) {
    document.body.classList.add('bp-standalone');
    if (isStandaloneNode) document.body.classList.add('bp-standalone-node');
    else if (isStandaloneProject) document.body.classList.add('bp-standalone-project');
  }
  const UC = window.AllDeUnifiedCanvas;
  const richHost = window.AllDeRich?.wrapHost
    ? window.AllDeRich.wrapHost((op, input) => call('rich', { ...(input || {}), op }))
    : null;
  const ui = id => $('bp-' + id);
  const canvas = ui('canvas');
  const MAX_NODES = 48;
  const status = {
    ready: '待执行', running: '进行中', stopping: '暂停中', done: '已完成', paused: '已暂停', error: '阻塞',
    wait: '等待前置', ask: '询问', confirm: '待授权', review: '待授权', proposed: '待确认', skipped: '已跳过',
    storage: '存储异常', unavailable: '目录不可用'
  };
  const summaryState = el('span', 'bp-run-state'), summaryInfo = el('span');
  summaryState.setAttribute('role', 'status');
  ui('info').replaceChildren(summaryState, summaryInfo);

  let state, project, selected = isStandaloneNode ? (standalone.nodeId || null) : (initialView?.nodeId || null), mode = initialView?.mode || 'plan', tab = initialView?.tab || 'chat', creating = Boolean(initialView?.creating), sending = false;
  let lastBpUpdateViewSig = '';
  const reportBlueprintView = () => {
    if (standalone || !api.postMessage) return;
    const payload = { type: 'blueprintViewState', projectId: project?.id || initialView?.projectId || '', nodeId: selected || '', mode, tab, creating: !!creating };
    const sig = JSON.stringify(payload);
    if (sig === lastBpUpdateViewSig) return;
    lastBpUpdateViewSig = sig;
    try { api.postMessage(payload); } catch {}
  };
  let panelVisible = true;
  let modalAction = null, lastRequest = '', lastLog = null, clip = null;
  let persistTimer, fitFrame;
  let nodeMap = new Map();
  let proposalMap = new Map();
  let detailWidth = Number(api.canvasViews?.__detailWidth) || 0;

  const nodes = () => project?.nodes || [];
  const find = id => nodeMap.get(id);
  const busy = n => Boolean(n && ['running', 'stopping'].includes(n.state));
  const running = () => nodes().some(busy);
  const pending = n => state?.pending?.find(q => q.channel === n.id);
  const ready = (n, seen) => {
    if (!n) return false;
    const visited = seen || new Set();
    if (visited.has(n.id)) return true;
    visited.add(n.id);
    return (n.deps || []).every(id => {
      const dep = find(id);
      return dep?.skipped ? ready(dep, visited) : dep?.state === 'done';
    });
  };
  const prerequisitesOf = n => {
    if (!n) return [];
    const ids = new Set(n.deps || []);
    for (const id of ids) {
      const dep = find(id);
      if (dep?.skipped) for (const d of (dep.deps || [])) ids.add(d);
    }
    return [...ids].map(find).filter(x => x && !x.skipped);
  };
  const fmt = s => String(s || '').replace(/\s+/g, ' ').trim();
  const baseName = p => {
    const s = String(p || '').replace(/[\\/]+$/, '');
    return s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1) || s;
  };
  const displayNameOf = n => n?.number ? `${n.number} · ${n.name}` : (n?.name || '');

  const VISUAL_ORDER = { html: 0, audio: 1, video: 2, image: 3, pdf: 4 };
  const NON_PREVIEW_DIR_RE = /(?:^|\/)(?:appdata\/local\/temp|\.allde\/tmp|\.blueprint|node_modules|\.git|tmp|temp|tools|__tests__|tests|test|spec|e2e|bench|benchmark|fixtures|test-results|playwright-report)(?:\/|$)/i;
  const NON_PREVIEW_NAME_RE = /(?:^|[-_.])(?:harness|probe|perf\d*|bench|benchmark|debug|verify|mock|fixture|test|spec|shot|screenshot)(?:[-_.\d]|$)/i;
  function isPreviewableVisualFile(f) {
    if (!f || !f.path || f.action === '删除') return false;
    const normRel = String(f.relPath || f.path).replace(/\\/g, '/');
    const normAbs = String(f.path).replace(/\\/g, '/');
    if (NON_PREVIEW_DIR_RE.test(normRel) || NON_PREVIEW_DIR_RE.test(normAbs)) return false;
    const base = normRel.slice(normRel.lastIndexOf('/') + 1);
    const stem = base.replace(/\.[^.]+$/, '');
    if (NON_PREVIEW_NAME_RE.test(stem)) return false;
    return true;
  }
  function visualFilesOf(n) {
    if (!n || n.readOnly || !Array.isArray(n.files) || !UC?.detectVisualKind) return [];
    const seen = new Set();
    const out = [];
    for (const f of n.files) {
      if (!isPreviewableVisualFile(f)) continue;
      const normKey = String(f.path).replace(/\\/g, '/').toLowerCase();
      if (seen.has(normKey)) continue;
      const meta = UC.detectVisualKind(f.path);
      if (!meta) continue;
      seen.add(normKey);
      out.push({ ...f, meta });
    }
    out.sort((a, b) => (VISUAL_ORDER[a.meta.kind] ?? 9) - (VISUAL_ORDER[b.meta.kind] ?? 9));
    return out;
  }

  function inheritedVisualFilesOf(n) {
    if (!n || n.readOnly || !UC?.detectVisualKind) return [];
    const visited = new Set([n.id]);
    const queue = [...(n.deps || [])];
    const seen = new Set();
    const out = [];
    while (queue.length) {
      const id = queue.shift();
      if (!id || visited.has(id)) continue;
      visited.add(id);
      const anc = find(id);
      if (!anc) continue;
      for (const f of visualFilesOf(anc)) {
        const k = String(f.path).replace(/\\/g, '/').toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ ...f, ownerNodeId: anc.id, ownerNodeName: displayNameOf(anc) });
      }
      for (const depId of anc.deps || []) {
        if (!visited.has(depId)) queue.push(depId);
      }
    }
    out.sort((a, b) => (VISUAL_ORDER[a.meta.kind] ?? 9) - (VISUAL_ORDER[b.meta.kind] ?? 9));
    return out;
  }

  function projectVisualArtifacts() {
    const list = nodes();
    const dirLatestTs = new Map();
    const dirTouchedNodes = new Map();
    for (const n of list) {
      if (n.readOnly) continue;
      for (const f of n.files || []) {
        if (!f?.path || f.action === '删除') continue;
        const norm = String(f.path).replace(/\\/g, '/').toLowerCase();
        const nonTest = isPreviewableVisualFile(f) || (!NON_PREVIEW_DIR_RE.test(String(f.relPath || f.path).replace(/\\/g, '/')) && !NON_PREVIEW_DIR_RE.test(norm));
        let idx = norm.lastIndexOf('/');
        while (idx > 0) {
          const dir = norm.slice(0, idx);
          if (f.updatedAt) {
            const prev = dirLatestTs.get(dir) || 0;
            if (f.updatedAt > prev) dirLatestTs.set(dir, f.updatedAt);
          }
          if (nonTest) {
            let set = dirTouchedNodes.get(dir);
            if (!set) { set = new Set(); dirTouchedNodes.set(dir, set); }
            set.add(n.id);
          }
          idx = dir.lastIndexOf('/');
        }
      }
    }
    // 计算每个节点的拓扑深度，用于把同目录 HTML 成果挂靠到最下游已执行/正在执行的节点上
    const depthMemo = new Map();
    const depthOf = (id, seen = new Set()) => {
      if (depthMemo.has(id)) return depthMemo.get(id);
      if (seen.has(id)) return 0;
      seen.add(id);
      const nd = find(id);
      const d = nd && nd.deps?.length ? Math.max(...nd.deps.map(depId => depthOf(depId, seen) + 1)) : 0;
      depthMemo.set(id, d);
      return d;
    };
    const descendantsOf = (rootId) => {
      const res = new Set();
      const q = [rootId];
      while (q.length) {
        const cur = q.shift();
        for (const nd of list) {
          if (res.has(nd.id) || nd.readOnly || nd.skipped) continue;
          if ((nd.deps || []).includes(cur)) {
            res.add(nd.id);
            q.push(nd.id);
          }
        }
      }
      return res;
    };
    const byNormPath = new Map();
    for (const n of list) {
      for (const f of visualFilesOf(n)) {
        const norm = String(f.path).replace(/\\/g, '/').toLowerCase();
        let effUpdatedAt = f.updatedAt || 0;
        const ownerIdSet = new Set([n.id]);
        if (f.meta?.kind === 'html') {
          const slash = norm.lastIndexOf('/');
          const dir = slash > 0 ? norm.slice(0, slash) : '';
          if (dir && (dirLatestTs.get(dir) || 0) > effUpdatedAt) {
            effUpdatedAt = dirLatestTs.get(dir);
          }
          const touched = dir ? dirTouchedNodes.get(dir) : null;
          const desc = descendantsOf(n.id);
          // 找出同目录参与产出或位于下游且已运行/已完成的节点，让成果直接挂到最下游执行节点
          const candidates = [];
          for (const nd of list) {
            if (nd.readOnly || nd.skipped) continue;
            const isSelf = nd.id === n.id;
            const isTouched = Boolean(touched?.has(nd.id));
            const isActiveDesc = desc.has(nd.id) && (nd.state === 'running' || nd.state === 'done');
            if (isSelf || isTouched || isActiveDesc) {
              candidates.push(nd);
            }
          }
          if (candidates.length) {
            candidates.sort((a, b) => (depthOf(b.id) - depthOf(a.id)) || ((b.lastRequestEnded || b.started || 0) - (a.lastRequestEnded || a.started || 0)));
            const lead = candidates[0];
            ownerIdSet.add(lead.id);
          }
        }
        const prev = byNormPath.get(norm);
        if (!prev) {
          byNormPath.set(norm, {
            path: f.path,
            title: baseName(f.relPath || f.path),
            kind: f.meta?.kind || '',
            updatedAt: effUpdatedAt,
            ownerIdSet
          });
        } else {
          if (effUpdatedAt > prev.updatedAt) prev.updatedAt = effUpdatedAt;
          for (const oid of ownerIdSet) prev.ownerIdSet.add(oid);
        }
      }
    }
    const out = [];
    for (const rec of byNormPath.values()) {
      const ownerList = [...rec.ownerIdSet].map(id => find(id)).filter(Boolean);
      ownerList.sort((a, b) => (depthOf(b.id) - depthOf(a.id)) || ((b.lastRequestEnded || b.started || 0) - (a.lastRequestEnded || a.started || 0)));
      const primary = ownerList[0];
      if (!primary) continue;
      out.push({
        key: `${primary.id}::${rec.path}`,
        nodeId: primary.id,
        nodeName: displayNameOf(primary),
        nodeIds: ownerList.map(x => x.id),
        nodeNames: ownerList.map(x => displayNameOf(x)),
        path: rec.path,
        title: rec.title,
        kind: rec.kind,
        updatedAt: rec.updatedAt
      });
    }
    out.sort((a, b) => (VISUAL_ORDER[a.kind] ?? 9) - (VISUAL_ORDER[b.kind] ?? 9) || (b.updatedAt - a.updatedAt));
    return out;
  }

  function liveActivityOf(n, s) {
    const ownViz = visualFilesOf(n);
    const viz = ownViz.length ? ownViz : inheritedVisualFilesOf(n);
    const isRunning = busy(n);
    const runningTool = Array.isArray(n.tools) ? [...n.tools].reverse().find(t => t.running || t.status === 'running') : null;
    let text = '';
    if (n.currentActivity) text = n.currentActivity;
    else if (runningTool) text = runningTool.detail || `正在调用 ${runningTool.name}`;
    else if (isRunning) text = '正在执行任务…';
    else if (s === 'paused') text = '已暂停 · 点击继续从当前进度恢复';
    else if (s === 'error') text = fmt(n.error) || '已阻塞';
    else if (s === 'ask') text = '正在询问，等待回复';
    else if (s === 'confirm' || s === 'review') text = '等待授权确认';
    else if (s === 'proposed') text = '待确认分工节点';
    else if (s === 'done') text = ownViz.length ? `已完成 · ${ownViz.length} 个可视化产物` : (n.files?.length ? `已完成 · 产出 ${n.files.length} 个文件` : '已完成');
    else if (s === 'wait') {
      const pre = prerequisitesOf(n);
      const doneCnt = pre.filter(x => x.state === 'done').length;
      text = pre.length > 1 ? `等待前置完成 (${doneCnt}/${pre.length})` : '等待前置';
    }
    else text = status[s] || '待命中';
    return {
      text,
      active: isRunning,
      error: s === 'error' || s === 'paused',
      artifactCount: viz.length,
      tip: `${displayNameOf(n)}：${text}`,
      onOpenVisual: () => {
        const first = viz[0];
        if (first) {
          const focused = stage?.focusVisualArtifact?.(`${first.ownerNodeId || n.id}::${first.path}`);
          if (!focused && richHost?.preview) richHost.preview(first.path);
        } else {
          inspect(n.id, 'files');
        }
      }
    };
  }

  function makeBlueprintAskOpts(n, item) {
    return {
      nodeName: displayNameOf(n),
      item,
      onSubmitQuestion: async ({ nativeAnswers }) => {
        if (!item.interactionId) {
          inspect(n.id, 'chat');
          return;
        }
        await send('respondPending', {
          nodeId: n.id,
          sessionResource: item.sessionResource || '',
          interactionId: item.interactionId,
          allow: true,
          answers: nativeAnswers
        });
      },
      onSkipQuestion: async () => {
        if (!item.interactionId) {
          inspect(n.id, 'chat');
          return;
        }
        await send('respondPending', {
          nodeId: n.id,
          sessionResource: item.sessionResource || '',
          interactionId: item.interactionId,
          allow: false
        });
      },
      onConfirm: async ({ allow, alwaysAllow, decision, option }) => {
        if (item.proposalId) {
          await send(allow !== false ? 'proposalConfirm' : 'proposalReject', { proposalId: item.proposalId });
          return;
        }
        if (!item.interactionId) {
          inspect(n.id, 'chat');
          return;
        }
        await send('respondPending', {
          nodeId: n.id,
          sessionResource: item.sessionResource || '',
          interactionId: item.interactionId,
          allow: allow !== false,
          ...(alwaysAllow === true || decision === 'allow_always' || decision === 'allow_session' ? { alwaysAllow: true } : {}),
          ...(typeof decision === 'string' ? { decision } : {}),
          ...(typeof option === 'string' ? { option } : {})
        });
      },
      onReply: async ({ text }) => {
        await send('quickReply', { nodeId: n.id, text });
      },
      onOpenChat: () => inspect(n.id, 'chat')
    };
  }

  function openBlueprintNodeAsk(n, item, anchor) {
    if (!UC?.openNodeAskPopover) {
      inspect(n.id, 'chat');
      return;
    }
    UC.openNodeAskPopover({ anchor, ...makeBlueprintAskOpts(n, item) });
  }

  function buildProposalAskBanner(n, prop) {
    if (!prop) return null;
    const addCount = (prop.nodes || []).filter(it => !it.delete && !it.editId).length;
    const pText = addCount ? `待授权分工方案（${addCount} 个节点）` : '待授权分工方案，点击确认执行';
    const pDetail = (prop.nodes || [])
      .filter(it => !it.delete)
      .slice(0, 6)
      .map(it => `${it.number || ''} ${it.name || ''}${it.task ? '：' + fmt(it.task) : ''}`.trim())
      .join('\n');
    const item = {
      kind: 'confirm',
      proposalId: prop.id,
      title: pText,
      message: pDetail || '授权后将按此分工方案继续执行。',
      customOptions: true,
      options: [
        { id: 'reject', label: '退回调整', kind: 'deny' },
        { id: 'confirm', label: '授权并执行', kind: 'allow' }
      ]
    };
    return {
      kind: 'confirm',
      badge: '授权',
      text: pText,
      tip: `${displayNameOf(n)} · 待授权\n${pText}\n点击直接在此授权`,
      onOpen: anchor => openBlueprintNodeAsk(n, item, anchor),
      dockOpts: makeBlueprintAskOpts(n, item)
    };
  }

  function askBannerOf(n) {
    if (!n || n.skipped) return null;
    const req = pending(n);
    if (req) {
      const isConfirm = req.kind === 'confirm';
      const qText = fmt(req.questions?.[0]?.title || req.questions?.[0]?.question || req.message || req.title || (isConfirm ? '等待你的授权确认' : '等待你的回复'));
      return {
        kind: isConfirm ? 'confirm' : 'question',
        badge: isConfirm ? '授权' : '询问',
        text: qText,
        tip: `${displayNameOf(n)} · ${isConfirm ? '待授权' : '询问'}\n${qText}\n点击直接在此${isConfirm ? '授权' : '回复'}`,
        onOpen: anchor => openBlueprintNodeAsk(n, req, anchor),
        dockOpts: makeBlueprintAskOpts(n, req)
      };
    }
    const propFromNode = project?.proposals?.find(pr => pr.fromNodeId === n.id);
    if (propFromNode && n.state === 'done') {
      return buildProposalAskBanner(n, propFromNode);
    }
    return null;
  }

  function visual(n) {
    if (n.skipped) return 'skipped';
    const request = pending(n);
    if (request) return request.kind === 'confirm' ? 'confirm' : 'ask';
    if (project?.proposals?.some(pr => pr.fromNodeId === n.id) && n.state === 'done') {
      return 'review';
    }
    if (n.proposed && n.state === 'ready') return 'proposed';
    return n.state === 'ready' && !ready(n) ? 'wait' : n.state;
  }

  function toneOf(s) {
    if (s === 'running' || s === 'stopping') return 'running';
    if (s === 'ask' || s === 'confirm' || s === 'review') return 'ask';
    if (s === 'done') return 'done';
    if (s === 'error' || s === 'paused') return 'error';
    return 'idle';
  }

  function projectState() {
    const pend = Array.isArray(state?.pending) ? state.pending : [];
    if (pend.length) return pend.some(q => q.kind === 'question') ? 'ask' : 'confirm';
    const phases = new Set(nodes().map(visual));
    if (project?.proposals?.length || project?.review || phases.has('review')) return 'review';
    if (phases.has('running')) return 'running';
    if (phases.has('stopping')) return 'stopping';
    if (state.storageError) return 'storage';
    if (!state.rootAvailable) return 'unavailable';
    for (const phase of ['error', 'paused', 'ready', 'wait', 'done']) {
      if (phases.has(phase)) return phase;
    }
    return 'skipped';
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
    const overlays = document.querySelectorAll('dialog[open],:popover-open:not(.ad-wv-tip),.ad-wv-tip.is-visible,.tc-morepanel,.tc-nsearch,.tc-cmenu,.tc-wpop,.ad-sel-pop');
    for (const ov of overlays) {
      const b = ov.getBoundingClientRect?.();
      if (!b || !b.width || !b.height) continue;
      const x1 = Math.max(slotRect.left, b.left);
      const y1 = Math.max(slotRect.top, b.top);
      const x2 = Math.min(slotRect.right, b.right);
      const y2 = Math.min(slotRect.bottom, b.bottom);
      if (x2 > x1 && y2 > y1) {
        const cs = getComputedStyle(ov);
        const rad = Math.max(0, Math.min(parseFloat(cs.borderTopLeftRadius) || 0, b.width / 2, b.height / 2));
        const rc = (x1 <= b.left + 0.5 && y1 <= b.top + 0.5 ? 1 : 0)
          | (x2 >= b.right - 0.5 && y1 <= b.top + 0.5 ? 2 : 0)
          | (x2 >= b.right - 0.5 && y2 >= b.bottom - 0.5 ? 4 : 0)
          | (x1 <= b.left + 0.5 && y2 >= b.bottom - 0.5 ? 8 : 0);
        out.push({
          l: round4((x1 - slotRect.left) / slotRect.width),
          t: round4((y1 - slotRect.top) / slotRect.height),
          r: round4((x2 - slotRect.left) / slotRect.width),
          b: round4((y2 - slotRect.top) / slotRect.height),
          ...(rad > 0.5 && rc ? { rx: round4(rad / slotRect.width), ry: round4(rad / slotRect.height), rc } : {})
        });
      }
    }
    return out;
  }

  // Watch Fluent webview tooltips (.ad-wv-tip) and body popups so the mounted ChatWidget slot never clips them.
  {
    const watchedTips = new WeakSet();
    const tipAttrObs = new MutationObserver(() => syncInput(true));
    const watchTip = node => {
      if (!node || node.nodeType !== 1 || !node.classList?.contains('ad-wv-tip') || watchedTips.has(node)) return;
      watchedTips.add(node);
      tipAttrObs.observe(node, { attributes: true, attributeFilter: ['class', 'style'] });
      if (node.classList.contains('is-visible')) syncInput(true);
    };
    for (const existing of document.querySelectorAll('.ad-wv-tip')) watchTip(existing);
    const bodyOverlayObs = new MutationObserver(records => {
      let dirty = false;
      for (const rec of records) {
        for (const n of rec.addedNodes) {
          if (n?.nodeType !== 1) continue;
          if (n.classList?.contains('ad-wv-tip')) { watchTip(n); dirty = true; }
          else if (n.matches?.('.tc-morepanel,.tc-nsearch,.tc-cmenu,.tc-wpop,.ad-sel-pop,dialog')) dirty = true;
        }
        for (const n of rec.removedNodes) {
          if (n?.nodeType !== 1) continue;
          if (n.matches?.('.ad-wv-tip,.tc-morepanel,.tc-nsearch,.tc-cmenu,.tc-wpop,.ad-sel-pop,dialog')) dirty = true;
        }
      }
      if (dirty) syncInput(true);
    });
    if (document.body) bodyOverlayObs.observe(document.body, { childList: true });
  }

  let emptyBoxFrames = 0;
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
      const wantSlot = Boolean(panelVisible && state && !ui('app').hidden && (home || (n && tab === 'chat')));
      const hasBox = Boolean(innerWidth && innerHeight && pane.width && pane.height && r.width && r.height);
      // Transient 0x0 frame right after unhiding #bp-detail or #bp-chat-slot: wait for layout instead of hiding ChatWidget!
      if (wantSlot && !hasBox) {
        if (emptyBoxFrames < 6) {
          emptyBoxFrames++;
          inputFrame = requestAnimationFrame(measure);
          return;
        }
      } else {
        emptyBoxFrames = 0;
      }
      const visible = Boolean(wantSlot && hasBox);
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
          !!project?.review, effModel?.vendor || '', effModel?.id || '', n.collabMemberId || '', n.readOnly
        ] : null
      ]);
      if (!visible && lastInput === undefined) return;
      if (lastInput === key && !focusInput && retryKey !== key) return;
      clearTimeout(retryTimer);
      retryKey = undefined;
      if (lastInput !== key || focusInput) retries = 0;
      lastInput = key;
      call('blueprint', { op: 'input', panelKey, ...data, focus: focusInput }).then(ok => {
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
  for (const id of ['goal-slot', 'chat-slot', 'app', 'detail', 'home', 'create', 'modes']) {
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
      if (!document.hidden && !ui('app').hidden) panelVisible = true;
      lastInput = undefined;
      focusInput = true;
      syncInput(true);
    };
  }
  window.addEventListener('focus', () => {
    if (!document.hidden && !ui('app').hidden) {
      panelVisible = true;
      lastInput = undefined;
      syncInput(true);
    }
  });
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

  function readOnlyLockedReason() {
    if (project?.readOnly) return '蓝图已设为只读';
    if (state?.permission === 'readonly') return '当前目录只读';
    return '';
  }

  function syncReadOnly() {
    const input = ui('ro');
    const reason = readOnlyLockedReason();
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

  async function sendGraphOp(op, data = {}) {
    const pid = project?.id || '';
    const value = await call('blueprint', { op, id: pid, projectId: pid, ...data });
    receive(value);
    return value;
  }

  async function openLocalFolderAsBlueprint() {
    try {
      const folder = await call('pickFolder', { title: '选择本地文件夹打开蓝图' });
      if (!folder) return;
      await send('openFolderProject', { root: folder });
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
  const roleDisplayOf = n => {
    if (n.roleName) return n.roleName;
    const prefix = n.collabMemberName ? `@${n.collabMemberName} · ` : '';
    const t = fmt(n.summary || n.task);
    return prefix + (t || '未设岗位');
  };
  const nodeHeaderState = s => {
    if (s === 'running') return '工作中';
    if (s === 'stopping') return '暂停中';
    if (s === 'paused') return '已暂停';
    if (s === 'ask') return '询问';
    if (s === 'confirm' || s === 'review') return '待授权';
    if (s === 'proposed') return '待确认';
    if (s === 'error') return '阻塞';
    if (s === 'done') return '已完成';
    return '';
  };

  const editable = n => Boolean(n && !busy(n));
  const canEditTask = n => Boolean(n && !busy(n));
  const canCopy = ids => ids.length > 0 && ids.every(id => find(id)) && nodes().length + ids.length <= MAX_NODES;
  const canToggle = ids => ids.length > 0 && ids.every(id => find(id) && !busy(find(id)));
  const canRemove = ids => ids.length > 0 && ids.every(id => find(id));
  const depsOf = ids => Object.fromEntries(ids.map(id => [id, [...(find(id)?.deps || [])]]));

  async function dependencies(deps) {
    const ids = Object.keys(deps).filter(id => find(id) && JSON.stringify(deps[id]) !== JSON.stringify(find(id).deps));
    if (!ids.length || sending) return false;
    if (ids.some(id => busy(find(id)))) {
      toast('请先停止正在运行的节点再调整前置关系。', true);
      return false;
    }
    return Boolean(await send('dependencies', { ids, deps }));
  }

  function disconnectManage({ from, to }) {
    const target = find(to);
    if (!target) return false;
    return dependencies({ [to]: (target.deps || []).filter(d => d !== from) });
  }

  const CUSTOM_NODE_STORAGE_KEY = 'allde:blueprint:custom-nodes:v1';
  function loadCustomNodeTemplates() {
    try {
      const raw = localStorage.getItem(CUSTOM_NODE_STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(x => x && x.name && x.task) : [];
    } catch { return []; }
  }
  function saveCustomNodeTemplates(list) {
    try { localStorage.setItem(CUSTOM_NODE_STORAGE_KEY, JSON.stringify((list || []).slice(0, 40))); } catch {}
  }
  function saveNodeAsCustomTemplate(n) {
    if (!n) return;
    const list = loadCustomNodeTemplates();
    const entry = {
      key: 'custom_' + Date.now().toString(36),
      name: fmt(n.name) || '自定义节点',
      task: fmt(n.task) || fmt(n.name) || '自定义任务',
      readOnly: Boolean(n.readOnly),
      collabMemberId: n.collabMemberId || '',
      color: '#6366f1'
    };
    const next = [entry, ...list.filter(x => x.name !== entry.name)];
    saveCustomNodeTemplates(next);
    toast(`已保存自定义节点模板「${entry.name}」，双击画布即可随时拖出使用`);
  }
  async function placeBlueprintTemplate(tpl, at, wire) {
    if (ui('add').disabled || sending || !project) return;
    const existing = new Set(nodes().map(x => x.id));
    const parentId = wire?.type === 'manage-up' ? null : (wire?.id && find(wire.id) ? wire.id : null);
    const posArgs = at ? { x: Math.round(at.x - UC.NODE_W / 2), y: Math.round(at.y - UC.TITLE_H / 2) } : {};
    const ok = await send('add', {
      name: tpl.name,
      task: tpl.task,
      readOnly: Boolean(tpl.readOnly),
      collabMemberId: tpl.collabMemberId || '',
      nodeId: parentId,
      parent: parentId,
      noParent: !parentId,
      ...posArgs
    });
    if (!ok) return;
    const added = nodes().find(x => !existing.has(x.id));
    if (!added) return;
    if (wire?.type === 'manage-up' && wire.id && find(wire.id)) {
      const target = find(wire.id);
      await dependencies({ [wire.id]: [...new Set([...(target.deps || []), added.id])] });
    }
    const snapNode = JSON.parse(JSON.stringify(added));
    const snapPos = project?.positions?.[added.id] ? { [added.id]: { ...project.positions[added.id] } } : {};
    stage.record?.(`添加节点「${snapNode.name}」`,
      () => send('remove', { ids: [snapNode.id], cascade: false, keepSession: true }),
      () => send('restoreNodes', { nodes: [snapNode], positions: snapPos })
    );
    stage.setSelection([added.id]);
  }

  function toggleSkip(ids) {
    const valid = ids.filter(id => find(id) && !busy(find(id)));
    if (!valid.length) return;
    const prevStates = Object.fromEntries(valid.map(id => [id, !find(id).skipped]));
    const enableNext = valid.every(id => Boolean(find(id).skipped));
    return sendGraphOp('nodeEnabled', { ids: valid, enabled: enableNext }).then(() => {
      stage.record?.(enableNext ? '恢复节点' : '跳过节点', async () => {
        const toEnable = valid.filter(id => prevStates[id]);
        const toDisable = valid.filter(id => !prevStates[id]);
        if (toEnable.length) await sendGraphOp('nodeEnabled', { ids: toEnable, enabled: true });
        if (toDisable.length) await sendGraphOp('nodeEnabled', { ids: toDisable, enabled: false });
      }, () => sendGraphOp('nodeEnabled', { ids: valid, enabled: enableNext }));
    }).catch(err => toast(err.message, true));
  }

  async function performRemoveNodesWithUndo(valid) {
    const removedNodes = valid.map(id => JSON.parse(JSON.stringify(find(id)))).filter(Boolean);
    const removedPositions = {};
    for (const id of valid) {
      if (project?.positions?.[id]) removedPositions[id] = { ...project.positions[id] };
    }
    const validSet = new Set(valid);
    const depsPatch = {};
    for (const n of nodes()) {
      if (validSet.has(n.id)) continue;
      if ((n.deps || []).some(d => validSet.has(d))) {
        depsPatch[n.id] = [...(n.deps || [])];
      }
    }
    if (valid.includes(selected)) selected = null;
    const ok = await send('remove', { ids: valid, cascade: false, keepSession: true });
    if (!ok) return false;
    stage.record?.(`删除 ${removedNodes.length} 个节点`,
      () => send('restoreNodes', { nodes: removedNodes, positions: removedPositions, depsPatch }),
      () => send('remove', { ids: valid, cascade: false, keepSession: true })
    );
    toast(`已删除 ${removedNodes.length} 个节点（Ctrl+Z 可撤销）`);
    return true;
  }

  function removeNodes(ids, opts = {}) {
    const valid = ids.filter(id => find(id));
    if (!canRemove(valid)) return;
    if (opts.immediate) {
      void performRemoveNodesWithUndo(valid);
      return;
    }
    dialog(
      '删除节点？',
      `将从画布移除选中的 ${valid.length} 个节点（可按 Ctrl+Z 撤销），不会删除本地代码文件。`,
      () => performRemoveNodesWithUndo(valid)
    );
  }

  function openParentsMenu(id, anchorOrEv) {
    const n = find(id);
    if (!editable(n)) return;
    const r = anchorOrEv?.getBoundingClientRect?.();
    const cx = r ? r.left : (anchorOrEv?.clientX ?? innerWidth / 2);
    const cy = r ? r.bottom + 4 : (anchorOrEv?.clientY ?? innerHeight / 2);
    const choices = nodes().filter(x => x.id !== id);
    if (!choices.length) return;
    stage.showMenu(cx, cy, [
      { head: `前置节点 · ${displayNameOf(n)}` },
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

  let rolePop = null;
  function closeRolePop() {
    if (rolePop) {
      rolePop.box.remove();
      rolePop = null;
      syncInput();
    }
  }
  document.addEventListener('pointerdown', ev => {
    if (rolePop && !rolePop.box.contains(ev.target) && !ev.target.closest?.(`.tc-node[data-id="${CSS.escape(rolePop.id)}"] .tc-widget[data-w="role"]`)) {
      closeRolePop();
    }
  }, true);
  window.addEventListener('blur', () => closeRolePop());

  function pickModelAt(anchor, options) {
    const b = anchor?.getBoundingClientRect?.();
    const webviewAnchor = b && {
      left: b.left / innerWidth,
      right: b.right / innerWidth,
      top: b.top / innerHeight,
      bottom: b.bottom / innerHeight
    };
    return call('blueprint', { op: 'pickModelShared', ...(options || {}), webviewAnchor });
  }

  function openNodeRolePicker(n, anchor) {
    if (!n) return;
    if (busy(n)) {
      toast('节点正在执行，请先停止后再修改岗位。', true);
      return;
    }
    if (rolePop && rolePop.id === n.id) {
      closeRolePop();
      return;
    }
    closeRolePop();
    stage.closeMenus?.();
    const roles = (state?.roles || []).filter(r => r && r.id && r.id !== 'observer' && r.name);
    if (!roles.length) {
      editNode(n.id);
      return;
    }
    const box = el('div', 'tc-wpop tc-wedit');
    box.setAttribute('role', 'listbox');
    box.dataset.kind = 'role';
    box.dataset.id = n.id;
    box.tabIndex = -1;
    for (const t of ['pointerdown', 'mousedown', 'dblclick', 'click', 'contextmenu', 'wheel']) {
      box.addEventListener(t, ev => ev.stopPropagation());
    }
    const list = el('div', 'tc-wpop-list');
    const rows = [];
    let focus = 0;
    const focusRow = (i, reveal) => {
      if (!rows.length) return;
      focus = Math.max(0, Math.min(rows.length - 1, i));
      rows.forEach((rowEl, k) => rowEl.classList.toggle('focused', k === focus));
      if (reveal) rows[focus].scrollIntoView({ block: 'nearest' });
    };
    const pick = roleId => {
      closeRolePop();
      void send('edit', { nodeId: n.id, roleId });
    };
    for (const r of roles) {
      const sel = r.id === n.roleId;
      const rowEl = el('div', 'tc-wpop-row' + (sel ? ' selected' : ''));
      rowEl.setAttribute('role', 'option');
      rowEl.setAttribute('aria-selected', String(sel));
      rowEl.dataset.value = r.id;
      rowEl.append(el('span', 'tc-wpop-check', sel ? '✓' : ''), el('span', 'tc-wpop-name', r.name));
      rowEl.onclick = () => pick(r.id);
      rowEl.onmousemove = () => focusRow(rows.indexOf(rowEl), false);
      list.append(rowEl);
      rows.push(rowEl);
      if (sel) focus = rows.length - 1;
    }
    box.append(el('div', 'tc-wpop-head', '岗位'), list);
    box.addEventListener('keydown', ev => {
      ev.stopPropagation();
      if (ev.isComposing) return;
      if (ev.key === 'ArrowDown') { ev.preventDefault(); focusRow(focus + 1, true); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); focusRow(focus - 1, true); }
      else if (ev.key === 'Enter') { ev.preventDefault(); rows[focus]?.click(); }
      else if (ev.key === 'Escape' || ev.key === 'Tab') { ev.preventDefault(); closeRolePop(); }
    });
    box.addEventListener('keyup', ev => ev.stopPropagation());
    document.body.append(box);
    rolePop = { id: n.id, box };
    focusRow(focus, true);
    const rect = anchor.getBoundingClientRect();
    const w = Math.max(200, rect.width);
    box.style.minWidth = w + 'px';
    const h = box.offsetHeight;
    box.style.left = Math.max(4, Math.min(rect.left, innerWidth - box.offsetWidth - 4)) + 'px';
    box.style.top = (rect.bottom + 4 + h <= innerHeight - 4 ? rect.bottom + 4 : Math.max(4, rect.top - 4 - h)) + 'px';
    box.focus();
    syncInput();
  }

  async function openNodeModelPicker(n, anchor) {
    if (!n) return;
    if (busy(n)) {
      toast('节点正在执行，请先停止后再切换模型。', true);
      return;
    }
    closeRolePop();
    stage.closeMenus?.();
    try {
      const r = await pickModelAt(anchor, {
        current: n.model && n.model.id ? n.model : undefined,
        title: '换模型 · ' + displayNameOf(n),
        extras: [{ key: 'follow', label: '跟随对话', description: '和当前蓝图对话所选模型保持一致' }],
        extraSelected: !n.model ? 'follow' : undefined
      });
      if (!r) return;
      if (r.extra === 'follow') {
        void send('edit', { nodeId: n.id, model: null });
      } else if (r.vendor && r.id) {
        void send('edit', { nodeId: n.id, model: { vendor: r.vendor, id: r.id, name: r.name || r.id } });
      }
    } catch (err) {
      toast(String(err?.message || err), true);
    }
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
      frag.append(el('div', 'bp-pop-empty', '尚无归档旧版。点下方按钮可将当前会话归档并重新开始。'));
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

  // ---------------- Mount Shared Unified Graph Stage ----------------
  const stage = UC.createGraphStage({
    stageEl: canvas,
    ariaLabel: '蓝图节点画布',
    searchPlaceholder: '找节点  /',
    primaryCategoryLabel: '蓝图节点',
    primaryWidgetLabel: '岗位',
    runningChipLabel: '工作中',
    hideExistingInAddPop: true,
    addPopPlaceholder: '搜索我的自定义节点…',
    addPopMenuLabel: '添加自定义节点…',
    newNodeLabel: '＋ 新建空白自定义节点…',
    getAddPopTabs: (pendingWire) => pendingWire
      ? [['all', '全部'], ['member', '连到已有节点'], ['custom', '自定义节点']]
      : [['all', '全部'], ['custom', '自定义节点']],
    getPlaceableEntries(pendingWire, at) {
      if (!project || ui('add').disabled) return [];
      const out = [];
      const customs = loadCustomNodeTemplates();
      for (const tpl of customs) {
        out.push({
          cat: 'custom',
          groupLabel: '我的自定义节点',
          key: tpl.key,
          name: tpl.name,
          iconText: '自',
          color: tpl.color || '#6366f1',
          roleText: tpl.readOnly ? '只读自定义节点' : '自定义任务节点',
          sub: tpl.task.slice(0, 48),
          tag: tpl.readOnly ? '只读' : '自定义',
          noteText: tpl.task,
          onPick: (pickAt, wire) => placeBlueprintTemplate(tpl, pickAt || at, wire)
        });
      }
      return out;
    },
    keepSelectedOnClick: true,
    hidePeerPorts: true,
    multiInput: true,
    portTips: {
      in: '入接口（可接多个）：连进来的全部前置节点完成后，本节点才开始；拖到上游节点添加前置，点击管理前置',
      out: '出接口（可接多个）：本节点完成后，下游节点才开始；拖到下游节点连线，点击或拖到空白新建下游'
    },
    toast: (msg, isErr) => toast(msg, isErr),
    getRichHost: () => richHost,
    getVisualArtifacts() {
      return projectVisualArtifacts();
    },

    getNodes() {
      const out = [];
      proposalMap.clear();

      for (const n of nodes()) {
        const s = visual(n);
        const isProposed = Boolean(n.proposed);
        const askBanner = askBannerOf(n);
        out.push({
          id: n.id,
          baseId: n.id,
          name: displayNameOf(n),
          pending: isProposed,
          enabled: !n.skipped,
          primaryLabel: '岗位',
          primaryValue: roleDisplayOf(n),
          primaryEditable: !isProposed,
          onPrimaryClick: anchor => openNodeRolePicker(n, anchor),
          modelValue: n.model?.name || n.model?.id || '跟随对话',
          modelEditable: !isProposed,
          onModelClick: anchor => { void openNodeModelPicker(n, anchor); },
          liveActivity: liveActivityOf(n, s),
          askBanner,
          tone: askBanner ? 'ask' : toneOf(s),
          statusText: askBanner ? (askBanner.kind === 'confirm' ? '待授权' : '询问') : nodeHeaderState(s),
          statusTip: [
            `${displayNameOf(n)} · ${status[s] || ''}`,
            n.collabMemberName ? `协作成员：${n.collabMemberName}` : '',
            n.readOnly ? '只读' : ''
          ].filter(Boolean).join(' · '),
          cardTip: isProposed
            ? [
                `待确认节点 · ${displayNameOf(n)}${n.collabMemberName ? ' · @' + n.collabMemberName : ''}`,
                n.task || '',
                '单击打开对话 · 右上角「确认分工并执行」生效'
              ].filter(Boolean).join('\n')
            : [
                `${displayNameOf(n)}${status[s] ? ' · ' + status[s] : ''}${n.collabMemberName ? ' · @' + n.collabMemberName : ''}`,
                n.task || '',
                '单击对话 · 点右侧圆点分叉下游节点 · 右键更多操作'
              ].filter(Boolean).join('\n'),
          inDisabled: busy(n),
          outDisabled: false,
          peerDisabled: true,
          onPortClick: (side, portEl) => {
            if (side === 'out') addNode(n.id);
            else if (side === 'in') openParentsMenu(n.id, portEl);
          },
          raw: n
        });
      }

      for (const prop of project?.proposals || []) {
        for (const it of prop.nodes || []) {
          if (it.delete || it.editId) continue;
          if ((it.nodeId && find(it.nodeId)) || nodes().some(x => x.proposalId === prop.id && x.number === it.number)) continue;
          const pid = 'propnode_' + it.number;
          proposalMap.set(pid, { ...it, proposalId: prop.id });
          out.push({
            id: pid,
            baseId: pid,
            name: `${it.number} · ${it.name}`,
            pending: true,
            enabled: true,
            primaryLabel: '岗位',
            primaryValue: fmt(it.task) || '待确认节点',
            tone: 'idle',
            statusText: '待确认',
            cardTip: `待确认节点 · ${it.number} ${it.name}\n${it.task || ''}\n点击调整任务，在提出分工的节点或右上角确认执行`,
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
      for (const prop of project?.proposals || []) {
        for (const it of prop.nodes || []) {
          if (!it.delete && !it.editId && it.number) {
            if (!numToId.has(it.number)) numToId.set(it.number, 'propnode_' + it.number);
          }
        }
        for (const it of prop.nodes || []) {
          if (it.delete || it.editId || !it.afterNumber || it.afterNumber === 'ROOT') continue;
          if ((it.nodeId && find(it.nodeId)) || nodes().some(x => x.proposalId === prop.id && x.number === it.number)) continue;
          const fromId = numToId.get(it.afterNumber);
          if (fromId) out.push({ from: fromId, to: 'propnode_' + it.number, type: 'manage' });
        }
      }
      return out;
    },

    getPorts: () => null,
    getGroups: () => project?.groups || [],
    getCollapsed: () => project?.collapsed || [],
    getPositions: () => project?.positions || {},

    onSavePositions: nodesMap => sendGraphOp('layout', { nodes: nodesMap }),
    onSaveGroups: nextGroups => sendGraphOp('groups', { groups: nextGroups }),
    onSetCollapsed: (ids, isCol) => sendGraphOp('collapse', { ids, collapsed: isCol }),
    onToggleNodesEnabled: ids => toggleSkip(ids),

    canRenameNode: n => !sending && !n.pending && !busy(n.raw || n),
    onRenameNode: (nodeId, name) => void send('rename', { nodeId, name }),
    canAddNode: () => Boolean(project && !ui('add').disabled && !sending),
    onAddNode: (parentId, at) => addNode(parentId, at),

    async onConnectManage(fromIds, toIds) {
      const before = depsOf(toIds);
      const deps = depsOf(toIds);
      for (const toId of toIds) {
        if (!deps[toId]) continue;
        for (const fromId of fromIds) {
          if (fromId !== toId && !deps[toId].includes(fromId)) deps[toId].push(fromId);
        }
      }
      const ok = await dependencies(deps);
      if (ok) stage.record?.('连接节点', () => dependencies(before), () => dependencies(deps));
    },

    async onReconnectManage(from, oldTo, newTo) {
      const oldNode = find(oldTo);
      const newNode = find(newTo);
      if (!oldNode || !newNode) return;
      const before = { [oldTo]: [...(oldNode.deps || [])], [newTo]: [...(newNode.deps || [])] };
      const after = {
        [oldTo]: (oldNode.deps || []).filter(x => x !== from),
        [newTo]: [...new Set([...(newNode.deps || []), from])]
      };
      const ok = await dependencies(after);
      if (ok) stage.record?.('改接连线', () => dependencies(before), () => dependencies(after));
    },

    async onDisconnectEdge(edge) {
      const target = find(edge?.to);
      if (!target) return;
      const before = { [edge.to]: [...(target.deps || [])] };
      const ok = await disconnectManage(edge);
      if (ok) {
        const after = { [edge.to]: (before[edge.to] || []).filter(d => d !== edge.from) };
        stage.record?.('断开连线', () => dependencies(before), () => dependencies(after));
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

    onNodeMiddleClick(nodeId) {
      if (proposalMap.has(nodeId)) return;
      const n = find(nodeId);
      if (n && project?.id) {
        openStandaloneBlueprint({ mode: 'node', projectId: project.id, nodeId: n.id, title: displayNameOf(n) });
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
          { head: `待确认节点 · ${pItem.number} ${pItem.name}` },
          { label: '调整任务与承接成员…', run: () => editProposalNode(nodeId) },
          { label: '确认方案并启动', run: () => void send('proposalConfirm', { proposalId: pItem.proposalId }) },
          '-',
          { label: '从方案中移除', danger: true, run: () => void send('proposalUpdate', { proposalId: pItem.proposalId, action: 'removeItem', itemNumber: pItem.number }) }
        ]);
        return;
      }
      const n = find(nodeId);
      if (!n) return;
      const items = [];
      if (selIds.length === 1) {
        const isBusy = busy(n);
        if (n.proposed && n.proposalId) {
          items.push(
            { head: `待确认节点 · ${displayNameOf(n)}` },
            { label: '打开对话', key: '单击', run: () => { focusInput = true; inspect(nodeId, 'chat'); } },
            { label: '在新页面打开对话', key: '中键', run: () => openStandaloneBlueprint({ mode: 'node', projectId: project.id, nodeId, title: displayNameOf(n) }) },
            { label: '编辑任务与承接成员…', disabled: !canEditTask(n), run: () => editNode(nodeId) },
            { label: '确认方案并启动', run: () => void send('proposalConfirm', { proposalId: n.proposalId }) },
            '-',
            { label: '从方案中移除', danger: true, run: () => void send('proposalUpdate', { proposalId: n.proposalId, action: 'removeItem', itemNumber: n.number }) }
          );
        } else {
          items.push(
            { head: displayNameOf(n) },
            { label: '打开对话', key: '单击', run: () => { focusInput = true; inspect(nodeId, 'chat'); } },
            { label: '在新页面打开对话', key: '中键', run: () => openStandaloneBlueprint({ mode: 'node', projectId: project.id, nodeId, title: displayNameOf(n) }) },
            {
              label: isBusy ? '停止此节点' : '启动此节点',
              run: () => isBusy ? void send('pause', { nodeId }) : void send('startNode', { nodeId })
            },
            { label: '从此处分叉下游节点…', disabled: ui('add').disabled, run: () => addNode(nodeId) },
            { label: '编辑任务与承接成员…', disabled: !canEditTask(n), run: () => editNode(nodeId) },
            {
            label: n.workItemNumber ? `查看关联工作项 #${n.workItemNumber}` : '转为「工作」待办事项',
            run: async () => {
              if (n.workItemId) {
                await call('openWorkItem', { id: n.workItemId });
                return;
              }
              const res = await send('nodeToWorkItem', { nodeId });
              if (res?.createdWorkItem) toast(`已创建工作项 #${res.createdWorkItem.number}「${res.createdWorkItem.title}」`);
            }
          },
          { label: '存为自定义节点模板', run: () => saveNodeAsCustomTemplate(n) },
          '-',
          { label: '重命名', key: 'F2', disabled: isBusy, run: () => stage.startNodeRename(nodeId) },
          { label: n.skipped ? '恢复启用' : '跳过此节点', key: 'Ctrl+B', disabled: !canToggle([nodeId]), run: () => void toggleSkip([nodeId]) },
            { label: '删除节点…', key: 'Del', danger: true, disabled: !canRemove([nodeId]), run: () => removeNodes([nodeId]) }
          );
        }
      } else {
        const internalManage = selIds.filter(k => editable(find(k)) && (find(k)?.deps || []).some(dep => selIds.includes(dep)));
        items.push(
          { head: `已选 ${selIds.length} 个节点` },
          {
            label: '断开所选节点之间的连线',
            disabled: !internalManage.length,
            run: async () => {
              if (internalManage.length) {
                await dependencies(Object.fromEntries(internalManage.map(k => [k, (find(k).deps || []).filter(dep => !selIds.includes(dep))])));
              }
            }
          },
          { label: '建分组', key: 'Ctrl+G', run: () => stage.createGroup() },
          '-',
          { label: selIds.every(k => find(k)?.skipped) ? '恢复启用' : '跳过所选节点', key: 'Ctrl+B', disabled: !canToggle(selIds), run: () => void toggleSkip(selIds) },
          { label: '删除所选节点…', key: 'Del', danger: true, disabled: !canRemove(selIds), run: () => removeNodes(selIds) }
        );
      }
      stage.showMenu(ev.clientX, ev.clientY, items);
    },

    onEdgeContextMenu(edge, ev, clearSel) {
      const a = find(edge.from), b = find(edge.to);
      if (!a || !b) return;
      stage.showMenu(ev.clientX, ev.clientY, [
        { head: `${displayNameOf(a)} → ${displayNameOf(b)}` },
        { label: '查看前置节点对话', run: () => inspect(edge.from, 'chat') },
        { label: '查看后续节点对话', run: () => inspect(edge.to, 'chat') },
        '-',
        {
          label: '断开连线',
          key: 'Del',
          danger: true,
          disabled: !editable(b),
          run: () => {
            clearSel?.();
            void disconnectManage(edge);
          }
        }
      ]);
    },

    onKeyDown(ev, selIds) {
      const mod = ev.ctrlKey || ev.metaKey;
      const k = ev.key?.toLowerCase?.() || '';
      if (mod && k === 'c' && selIds.length) {
        ev.preventDefault();
        clip = selIds.filter(id => find(id));
        if (clip.length) toast(`已复制 ${clip.length} 个节点`);
        return true;
      }
      if (mod && k === 'v' && clip?.length) {
        ev.preventDefault();
        if (canCopy(clip)) void send('duplicate', { ids: clip, detached: true });
        return true;
      }
      if (mod && k === 'd' && selIds.length) {
        ev.preventDefault();
        if (canCopy(selIds)) void send('duplicate', { ids: selIds, detached: false });
        return true;
      }
      return false;
    },

    onDeleteNodes(selIds) {
      removeNodes(selIds, { immediate: true });
    },

    onDeleteSelection(selIds) {
      removeNodes(selIds, { immediate: true });
    },

    onViewChange(v) {
      rememberView(v);
    }
  });

  // ---------------- Project Switcher Popover ----------------
  function renderSwitcherList() {
    const q = fmt(ui('switch-q').value).toLowerCase();
    const list = (state?.recent || []).filter(r => !q || (r.title + ' ' + r.goal + ' ' + r.root).toLowerCase().includes(q));
    const frag = document.createDocumentFragment();
    if (!list.length) {
      frag.append(el('div', 'bp-pop-empty', q ? '没有匹配的蓝图' : '暂无蓝图记录'));
    }
    for (const r of list) {
      const isCur = project?.id === r.id && !creating;
      const stColor = typeof r.stateColor === 'string' && r.stateColor ? r.stateColor : '';
      const row = el('div', 'bp-pop-row' + (isCur ? ' is-current' : '') + (stColor ? ` oc-state-${stColor}` : ''));
      if (stColor) {
        const badge = el('span', 'bp-row-state');
        if (stColor === 'yellow') badge.append(icon('loading codicon-modifier-spin'));
        else badge.append(el('span', 'bp-row-state-dot'));
        row.append(badge);
      } else {
        const badge = el('span', 'bp-row-state');
        badge.append(icon('type-hierarchy'));
        row.append(badge);
      }
      const main = el('div', 'bp-pop-row-main');
      main.append(
        el('div', 'bp-pop-row-title', r.title || r.goal || '未命名蓝图'),
        el('div', 'bp-pop-row-sub', [
          baseName(r.root),
          `${r.nodeCount || 0} 节点`,
          r.runningCount ? `${r.runningCount} 运行中` : '',
          r.pendingCount ? `待处理 ${r.pendingCount}` : ''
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
      row.title = '单击切换 · 中键在新页面打开';
      row.onmousedown = ev => { if (ev.button === 1) ev.preventDefault(); };
      row.onauxclick = ev => {
        if (ev.button !== 1 || ev.target?.closest?.('.bp-pop-row-acts')) return;
        ev.preventDefault();
        ev.stopPropagation();
        ui('switcher').hidePopover();
        openStandaloneBlueprint({ mode: 'project', projectId: r.id, title: r.title || r.goal || '未命名蓝图' });
      };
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
    if (ui('member-wrap')) ui('member-wrap').hidden = true;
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
    show(true);
  };
  ui('home-blank').onclick = () => void send('createBlank');
  ui('back').onclick = () => { creating = false; show(true); };

  if (ui('work-chip')) {
    ui('work-chip').onclick = () => {
      if (project?.workItem?.id) void call('openWorkItem', { id: project.workItem.id });
    };
  }

  function openStandaloneBlueprint(opts) {
    if (!opts?.projectId) return;
    void call('blueprintOpenStandalone', opts).catch(err => toast(err.message, true));
  }

  ui('recent').onmousedown = ev => { if (ev.button === 1 && !standalone && project?.id) ev.preventDefault(); };
  ui('recent').onauxclick = ev => {
    if (ev.button !== 1 || standalone || !project?.id) return;
    ev.preventDefault();
    ev.stopPropagation();
    openStandaloneBlueprint({ mode: 'project', projectId: project.id, title: project.title || fmt(project.goal) });
  };
  ui('recent').onclick = () => {
    if (standalone) return;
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
    void send('createBlank');
  };
  ui('pop-folder').onclick = () => {
    ui('switcher').hidePopover();
    void openLocalFolderAsBlueprint();
  };

  ui('alert').onclick = () => {
    creating = false;
    const pend = state?.pending?.[0];
    if (pend?.channel && find(pend.channel)) {
      focusInput = true;
      inspect(pend.channel, 'chat');
      return;
    }
    const prop = project?.proposals?.[0];
    if (prop?.fromNodeId && find(prop.fromNodeId)) {
      focusInput = true;
      inspect(prop.fromNodeId, 'chat');
    }
  };

  ui('prop-reject').onclick = () => {
    const fp = project?.proposals?.[0];
    void send('proposalReject', fp ? { proposalId: fp.id } : {});
  };
  if (ui('auto-approve')) {
    ui('auto-approve').onchange = () => {
      void send('setAutoApprove', { enabled: Boolean(ui('auto-approve').checked) });
    };
  }
  if (ui('save-skill')) {
    ui('save-skill').onclick = async () => {
      const res = await send('exportSkill');
      if (res?.exportedSkill?.slug) {
        toast(`已保存为可复用 Skill：${res.exportedSkill.slug}`);
      }
    };
  }
  ui('stop-all').onclick = () => {
    if (running()) void send('pause');
    else void send('resume');
  };
  ui('run').onclick = () => {
    if (project?.proposals?.length) {
      void send('proposalConfirm', { proposalId: project.proposals[0].id });
    } else {
      void send('startAll', { confirm: true });
    }
  };
  ui('close').onclick = () => {
    if (isStandaloneNode) return;
    inspect(null);
    canvas.focus({ preventScroll: true });
  };
  ui('detail').onkeydown = e => {
    if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented && !isStandaloneNode) {
      ui('close').click();
    }
  };
  if (ui('name') && !isStandaloneNode) {
    ui('name').onmousedown = ev => { if (ev.button === 1) ev.preventDefault(); };
    ui('name').onauxclick = ev => {
      if (ev.button !== 1) return;
      const n = find(selected);
      if (!n || !project?.id) return;
      ev.preventDefault();
      ev.stopPropagation();
      openStandaloneBlueprint({ mode: 'node', projectId: project.id, nodeId: n.id, title: displayNameOf(n) });
    };
  }

  // ---------------- Detail Drawer & Dialog ----------------
  function inspect(id, page = 'chat') {
    if (isStandaloneNode && standalone?.nodeId) {
      if (!id) return;
      if (id !== standalone.nodeId) {
        const peer = find(id);
        if (peer && project?.id) openStandaloneBlueprint({ mode: 'node', projectId: project.id, nodeId: peer.id, title: displayNameOf(peer) });
        return;
      }
    }
    if (selected !== id) { selected = id; tab = page || 'chat'; lastLog = null; }
    else if (page) { tab = page; }
    if (!document.hidden && !ui('app').hidden) panelVisible = true;
    if (id && project && find(id)) {
      void call('blueprint', { op: 'openChat', id: project.id, projectId: project.id, nodeId: id }).catch(() => {});
    }
    stage.setSelection(id ? [id] : []);
    detail();
    if (tab === 'chat' && id) {
      syncInput(true);
      requestAnimationFrame(() => syncInput());
    }
    if (id && matchMedia('(max-width: 780px)').matches) ui('close').focus({ preventScroll: true });
  }

  for (const b of ui('detail').querySelectorAll('[data-tab]')) {
    b.onclick = () => {
      tab = b.dataset.tab;
      if (tab === 'chat') {
        if (!document.hidden && !ui('app').hidden) panelVisible = true;
        lastInput = undefined;
        focusInput = true;
      }
      detail();
      if (tab === 'chat') {
        syncInput(true);
        requestAnimationFrame(() => syncInput());
      }
    };
  }

  const detailLog = ui('log');
  const chatSlot = ui('chat-slot');

  function fileIconName(p) {
    const s = String(p || '').toLowerCase();
    if (/\.(md|markdown|mdx)$/.test(s)) return 'markdown';
    if (/\.jsonc?$/.test(s)) return 'json';
    if (/\.pdf$/.test(s)) return 'file-pdf';
    if (/\.(png|jpe?g|gif|webp|svg|ico|bmp|mp4|webm|mp3|wav)$/.test(s)) return 'file-media';
    if (/\.(js|mjs|cjs|ts|tsx|jsx|html?|css|scss|less|py|rs|go|java|c|cpp|h|hpp|sh|ps1|yml|yaml|toml|sql|vue|svelte)$/.test(s)) return 'file-code';
    if (/\.(txt|log|csv|ini|env)$/.test(s)) return 'file-text';
    return 'file';
  }
  function fileBadgeTone(action) {
    const a = String(action || '').toLowerCase();
    if (/新增|新建|创建|add|create|new/.test(a)) return 'is-add';
    if (/删除|移除|del|remove/.test(a)) return 'is-del';
    if (/修改|编辑|更新|mod|edit|update|write/.test(a)) return 'is-mod';
    return '';
  }
  function fileActionText(action) {
    const raw = String(action || '').trim();
    const a = raw.toLowerCase();
    if (!raw) return '';
    if (a === 'create' || a === 'add' || a === 'added' || a === 'new') return '新增';
    if (a === 'update' || a === 'edit' || a === 'modify' || a === 'modified' || a === 'write') return '修改';
    if (a === 'delete' || a === 'deleted' || a === 'remove' || a === 'removed') return '删除';
    if (a === 'deliver' || a === 'delivered' || a === 'output') return '交付';
    return raw;
  }
  function splitRelPath(rel) {
    const clean = String(rel || '').replace(/\\/g, '/');
    const idx = clean.lastIndexOf('/');
    return idx >= 0 ? { name: clean.slice(idx + 1), dir: clean.slice(0, idx) } : { name: clean, dir: '' };
  }

  function detail() {
    const n = find(selected);
    ui('detail').hidden = !n;
    if (ui('resizer')) ui('resizer').hidden = !n;
    if (!n) { syncInput(); return; }

    if (tab !== 'chat' && tab !== 'files' && tab !== 'tools') tab = 'chat';

    const vState = visual(n);
    ui('name').dataset.state = vState;
    set('name', displayNameOf(n));
    ui('name').title = [
      `${displayNameOf(n)} · ${status[vState] || n.state}`,
      n.collabMemberName ? `承接成员：${n.collabMemberName}` : '',
      n.task ? `任务：${fmt(n.task)}` : ''
    ].filter(Boolean).join('\n');
    if (ui('status-pill')) {
      const label = status[vState] || '';
      ui('status-pill').hidden = !label;
      ui('status-pill').dataset.state = vState;
      set('status-pill', label);
    }

    const isBusy = busy(n);

    const activeTab = ui(tab + '-tab') || ui('chat-tab');
    selectTab(activeTab);
    ui('file-count').hidden = !n.files.length;
    set('file-count', String(n.files.length));
    const activityCount = (n.tools?.length || 0) + (n.notes?.length || 0);
    if (ui('note-count')) {
      ui('note-count').hidden = !activityCount;
      set('note-count', String(activityCount));
    }

    const isChatTab = tab === 'chat';
    chatSlot.hidden = !isChatTab;
    detailLog.hidden = isChatTab;

    if (!isChatTab) {
      const log = detailLog, key = n.id + tab;
      const scroll = key === lastLog ? log.scrollTop : 0;
      log.setAttribute('aria-labelledby', activeTab.id);
      const content = document.createDocumentFragment();
      if (tab === 'files') {
        if (project.root) {
          const rootClean = project.root.replace(/[\\/]+$/, '');
          const docSec = el('section', 'bp-group');
          const docHd = el('div', 'bp-group-hd');
          docHd.append(el('span', '', '蓝图文档'));
          docSec.append(docHd);
          const makeDocRow = (fileName, sub, targetPath) => {
            const btn = button('', () => openFile(targetPath), 'bp-list-row');
            btn.title = targetPath;
            const ic = el('span', 'bp-row-ic');
            ic.append(icon('markdown'));
            btn.append(ic, el('span', 'bp-row-label', fileName), el('span', 'bp-row-desc', sub));
            return btn;
          };
          if (!isStandaloneNode) {
            docSec.append(makeDocRow('分工表.md', '整体任务分工', `${rootClean}/.blueprint/分工表.md`));
          }
          docSec.append(makeDocRow(`${n.number || '节点'}.md`, '当前节点说明', `${rootClean}/.blueprint/节点/${n.number}.md`));
          content.append(docSec);
        }
        const fileSec = el('section', 'bp-group');
        const fileHd = el('div', 'bp-group-hd');
        fileHd.append(el('span', '', '改动与交付'));
        if (n.files.length) fileHd.append(el('span', 'bp-group-meta', String(n.files.length)));
        fileSec.append(fileHd);
        const ownVizNow = visualFilesOf(n);
        const inheritedVizNow = ownVizNow.length ? [] : inheritedVisualFilesOf(n);
        if (inheritedVizNow.length) {
          const relSec = el('section', 'bp-group');
          const relHd = el('div', 'bp-group-hd');
          relHd.append(el('span', '', '关联产物预览'), el('span', 'bp-group-meta', String(inheritedVizNow.length)));
          relSec.append(relHd);
          for (const f of inheritedVizNow) {
            const row = el('div', 'bp-list-row');
            row.title = f.path;
            row.style.cursor = 'pointer';
            row.onclick = () => {
              const focused = stage?.focusVisualArtifact?.(`${f.ownerNodeId || n.id}::${f.path}`);
              if (!focused && richHost?.preview) richHost.preview(f.path);
            };
            const ic = el('span', 'bp-row-ic');
            ic.append(icon(fileIconName(f.relPath || f.path)));
            const { name, dir } = splitRelPath(f.relPath || f.path);
            row.append(ic, el('span', 'bp-row-label', name));
            if (dir) row.append(el('span', 'bp-row-desc', dir));
            const prevBtn = button('', e => {
              e.stopPropagation();
              const focused = stage?.focusVisualArtifact?.(`${f.ownerNodeId || n.id}::${f.path}`);
              if (!focused && richHost?.preview) richHost.preview(f.path);
            }, 'bp-act-link');
            prevBtn.title = '预览此产物';
            prevBtn.append(icon('eye'), el('span', '', '预览'));
            row.append(prevBtn);
            relSec.append(row);
          }
          content.append(relSec);
        }
        if (n.files.length) {
          for (const f of n.files) {
            const isVisual = Boolean(isPreviewableVisualFile(f) && UC?.detectVisualKind?.(f.path));
            const row = isVisual ? el('div', 'bp-list-row') : button('', () => openFile(f.path), 'bp-list-row');
            row.title = f.path;
            if (isVisual) {
              row.style.cursor = 'pointer';
              row.onclick = () => openFile(f.path);
            }
            const ic = el('span', 'bp-row-ic');
            ic.append(icon(fileIconName(f.relPath || f.path)));
            const { name, dir } = splitRelPath(f.relPath || f.path);
            row.append(ic, el('span', 'bp-row-label', name));
            if (dir) row.append(el('span', 'bp-row-desc', dir));
            if (isVisual) {
              const prevBtn = button('', e => {
                e.stopPropagation();
                const focused = stage?.focusVisualArtifact?.(`${n.id}::${f.path}`);
                if (!focused && richHost?.preview) richHost.preview(f.path);
              }, 'bp-act-link');
              prevBtn.title = '预览此产物';
              prevBtn.append(icon('eye'), el('span', '', '预览'));
              row.append(prevBtn);
            }
            if (f.action) {
              const tone = fileBadgeTone(f.action);
              row.append(el('span', `bp-row-tag${tone ? ' ' + tone : ''}`, fileActionText(f.action)));
            }
            fileSec.append(row);
          }
        } else {
          fileSec.append(el('div', 'bp-empty-line', '暂无改动或交付文件'));
        }
        content.append(fileSec);
      } else {
        if (n.card && api.taskProgress) {
          const progSec = el('section', 'bp-group');
          const progHd = el('div', 'bp-group-hd');
          progHd.append(el('span', '', n.card.title || '任务进度'));
          progSec.append(progHd);
          if (n.card.todos?.length) {
            const body = el('div', 'bp-group-body');
            body.append(api.taskProgress(n.card.todos).box);
            progSec.append(body);
          }
          content.append(progSec);
        }
        if (n.notes?.length) {
          const noteSec = el('section', 'bp-group');
          const noteHd = el('div', 'bp-group-hd');
          noteHd.append(el('span', '', '节点间纸条'), el('span', 'bp-group-meta', String(n.notes.length)));
          noteSec.append(noteHd);
          for (const nt of [...n.notes].reverse()) {
            const item = el('div', 'bp-note-item');
            const meta = el('div', 'bp-note-meta');
            const isOut = nt.direction === 'out';
            const isReply = nt.direction === 'reply';
            meta.append(icon(isReply ? 'reply' : isOut ? 'arrow-right' : 'arrow-left'), el('span', '', isReply ? '回话' : isOut ? '发出' : '收到'));
            const peerLabel = `${nt.peerNumber || ''} ${nt.peerName || ''}`.trim() + (isOut && nt.replyWanted ? '（需回话）' : '');
            const jumpBtn = button(peerLabel, () => {
              const peer = find(nt.peerId) || nodes().find(x => x.number === nt.peerNumber);
              if (peer) inspect(peer.id, 'chat');
            }, 'bp-note-peer wk-ellipsis');
            jumpBtn.title = `跳转到 ${nt.peerNumber || ''} ${nt.peerName || ''}`.trim();
            const timeStr = nt.at ? new Date(nt.at).toLocaleTimeString('zh-CN', { hour12: false }) : '';
            meta.append(jumpBtn);
            if (timeStr) meta.append(el('span', 'bp-note-time', timeStr));
            item.append(meta, el('div', 'bp-text', nt.text));
            noteSec.append(item);
          }
          content.append(noteSec);
        }
        const fmtDur = api.dur || (ms => (ms ? `${ms}ms` : ''));
        const toolItems = n.tools || [];
        const activeRunningTool = [...toolItems].reverse().find(t => t.running || t.status === 'running');
        const liveDesc = isBusy ? (n.currentActivity || activeRunningTool?.detail || (activeRunningTool ? `正在调用 ${activeRunningTool.name}` : '正在执行任务…')) : '';
        if (liveDesc) {
          const liveSec = el('section', 'bp-group');
          const liveRow = el('div', 'bp-act-row is-run');
          const liveIcWrap = el('span', 'bp-row-ic');
          const liveIc = icon('loading');
          liveIc.classList.add('codicon-modifier-spin');
          liveIcWrap.append(liveIc);
          liveRow.append(liveIcWrap, el('span', 'bp-act-name', liveDesc), el('span', 'bp-act-state', '进行中'));
          liveSec.append(liveRow);
          content.append(liveSec);
        }
        if (toolItems.length) {
          const toolSec = el('section', 'bp-group');
          const toolHd = el('div', 'bp-group-hd');
          const toolMeta = el('span', 'bp-group-meta');
          const errCnt = toolItems.filter(t => t.error).length;
          const runCnt = toolItems.filter(t => t.running).length;
          toolMeta.append(el('span', '', String(toolItems.length)));
          if (runCnt) toolMeta.append(el('span', 'is-run', `${runCnt} 进行中`));
          if (errCnt) toolMeta.append(el('span', 'is-err', `${errCnt} 异常`));
          toolHd.append(el('span', '', '工具调用'), toolMeta);
          toolSec.append(toolHd);
          for (const t of toolItems) {
            const stateCls = t.error ? ' is-err' : t.running ? ' is-run' : '';
            const row = el('div', `bp-act-row${stateCls}`);
            row.title = t.detail ? `${t.detail} (${t.name || 'tool'})` : (t.name || 'tool');
            const icWrap = el('span', 'bp-row-ic');
            const icEl = icon(t.error ? 'error' : t.running ? 'loading' : 'pass-filled');
            if (t.running && !t.error) icEl.classList.add('codicon-modifier-spin');
            icWrap.append(icEl);
            row.append(icWrap, el('span', 'bp-act-name', t.detail || t.name || 'tool'));
            if (t.error) row.append(el('span', 'bp-act-state', '异常'));
            else if (t.running) row.append(el('span', 'bp-act-state', '执行中'));
            const durStr = fmtDur(t.ms);
            if (durStr) row.append(el('span', 'bp-act-dur', durStr));
            toolSec.append(row);
            if (t.error) {
              const det = el('div', 'bp-act-detail', t.errorMessage || '历史会话调用中断');
              if (!isBusy && t.name === 'propose_nodes') {
                const retryBtn = button('', () => {
                  tab = 'chat';
                  detail();
                  syncInput(true);
                  void send('startNode', { nodeId: n.id, prompt: '请调用 propose_nodes 工具将节点分工方案摆到画布上。' });
                }, 'bp-act-link');
                retryBtn.append(icon('debug-restart'), el('span', '', '重新生成分工'));
                det.append(document.createElement('br'), retryBtn);
              }
              toolSec.append(det);
            }
          }
          content.append(toolSec);
        }
        if (!(n.tools?.length) && !(n.notes?.length) && !n.card) {
          content.append(el('div', 'bp-empty-line', '暂无活动记录'));
        }
      }

      log.replaceChildren(content);
      lastLog = key;
      log.scrollTop = scroll;
    }

    if (ui('ro-badge')) {
      const roLocked = readOnlyLockedReason();
      const isRo = Boolean(n.readOnly || roLocked);
      ui('ro-badge').hidden = !isRo;
      ui('ro-badge').disabled = isBusy || Boolean(roLocked);
      ui('ro-badge').title = roLocked || '当前节点为只读（点击切换为可写，允许直接改文件）';
    }
    ui('edit').hidden = !canEditTask(n);
    ui('edit').disabled = isBusy;
    ui('edit').title = n.task ? `编辑节点：${fmt(n.task)}` : '编辑节点';
    syncViewState();
    syncInput();
  }

  function populateMemberSelect(currentMemberId) {
    const wrap = ui('member-wrap');
    const sel = ui('member');
    if (!wrap || !sel) return;
    const members = state?.collabMembers || [];
    if (!members.length) {
      wrap.hidden = true;
      sel.replaceChildren();
      return;
    }
    wrap.hidden = false;
    const defOpt = el('option', '', '默认（普通对话 AI）');
    defOpt.value = '';
    const opts = [defOpt];
    for (const m of members) {
      const label = [m.name, m.roleName, m.modelName].filter(Boolean).join(' · ');
      const o = el('option', '', label);
      o.value = m.id;
      if (m.id === currentMemberId) o.selected = true;
      opts.push(o);
    }
    if (!currentMemberId) defOpt.selected = true;
    sel.replaceChildren(...opts);
  }

  function dialog(title, description, action, edit, showInherit = false) {
    set('heading', title);
    set('desc', description);
    set('role-label', '节点名称');
    ui('task-wrap').hidden = false;
    ui('switches-wrap').hidden = false;
    ui('inherit-wrap').hidden = !showInherit;
    ui('inherit').checked = Boolean(showInherit);
    modalAction = action;
    ui('fields').hidden = !edit;
    if (edit) populateMemberSelect(edit.collabMemberId || '');
    else if (ui('member-wrap')) ui('member-wrap').hidden = true;
    ui('role').value = edit?.name || '';
    ui('task').value = edit?.task || '';
    ui('ro').checked = edit ? Boolean(edit.readOnly) : false;
    syncReadOnly();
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
        set('desc', needTask ? '请填写节点名称和任务交代。' : '请填写名称。');
        ui('desc').classList.add('bp-error');
        missing[0].focus();
        return;
      }
    }
    ui('dialog').close();
    const taskVal = ui('task').value.trim();
    const memberVal = ui('member') && !ui('member-wrap')?.hidden ? (ui('member').value || '') : '';
    await modalAction({
      name: ui('role').value.trim(),
      task: taskVal,
      collabMemberId: memberVal,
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
      ? `在画布中添加新节点（${nextNum}）。`
      : `从「${displayNameOf(n)}」分叉出下游节点（${nextNum}）。`;
    dialog('添加节点', desc, async fields => {
      const posArgs = at ? { x: Math.round(at.x - UC.NODE_W / 2), y: Math.round(at.y - UC.TITLE_H / 2) } : {};
      if (!await send('add', { ...fields, nodeId: n?.id, parent: n?.id || null, noParent: !hasParent, ...posArgs })) return;
      const added = nodes().find(x => !existing.has(x.id));
      if (!added) return;
      const snapNode = JSON.parse(JSON.stringify(added));
      const snapPos = project?.positions?.[added.id] ? { [added.id]: { ...project.positions[added.id] } } : {};
      stage.record?.(`添加节点「${snapNode.name}」`,
        () => send('remove', { ids: [snapNode.id], cascade: false, keepSession: true }),
        () => send('restoreNodes', { nodes: [snapNode], positions: snapPos })
      );
      focusInput = true;
      inspect(added.id, 'chat');
    }, { readOnly: false }, hasParent);
  }

  ui('add').onclick = () => {
    const btn = ui('add');
    const r = btn?.getBoundingClientRect?.();
    const sel = stage.getSelection().filter(id => find(id));
    if (r && stage.openAddPop) {
      stage.openAddPop(r.left, r.bottom + 6, null, sel.length === 1 ? { id: sel[0], type: 'manage' } : null);
    } else {
      addNode(sel.length === 1 ? sel[0] : null);
    }
  };

  function editNode(id) {
    const n = find(id);
    if (!canEditTask(n)) return inspect(id);
    dialog(`编辑节点 · ${n.number || ''}`, '', fields => send('edit', { ...fields, nodeId: id }), n, false);
  }

  function editProposalNode(propNodeId) {
    const pItem = proposalMap.get(propNodeId);
    if (!pItem) return;
    dialog(`调整待确认节点 · ${pItem.number}`, '', fields => send('proposalUpdate', {
      proposalId: pItem.proposalId,
      action: 'editItem',
      itemNumber: pItem.number,
      name: fields.name,
      task: fields.task,
      collabMemberId: fields.collabMemberId,
      readOnly: fields.readOnly
    }), pItem, false);
  }

  if (ui('ro-badge')) {
    ui('ro-badge').onclick = async () => {
      const n = find(selected);
      if (!n || busy(n) || readOnlyLockedReason() || !n.readOnly) return;
      if (await send('edit', { nodeId: n.id, name: n.name, task: n.task, collabMemberId: n.collabMemberId || '', readOnly: false })) {
        toast('已解除节点只读限制，可直接修改文件');
      }
    };
  }
  ui('edit').onclick = () => editNode(selected);
  ui('reset').onclick = () => openVersionPopover(selected, ui('reset'));

  let lastViewSig = '';
  function syncViewState() {
    const visible = Boolean(panelVisible && !document.hidden && !ui('app').hidden);
    const focused = Boolean(visible && (typeof document.hasFocus === 'function' ? document.hasFocus() : true));
    const activeProjId = !creating && project?.id ? project.id : '';
    const activeNodeId = isStandaloneNode
      ? (standalone?.nodeId || selected || '')
      : (activeProjId && !ui('detail').hidden && selected ? selected : '');
    const sig = JSON.stringify([panelKey, activeProjId, activeNodeId, visible, focused]);
    if (sig === lastViewSig) return;
    lastViewSig = sig;
    void call('blueprint', {
      op: 'viewState',
      panelKey,
      projectId: activeProjId,
      nodeId: activeNodeId,
      visible,
      focused
    }).catch(() => {});
  }
  window.addEventListener('focus', () => syncViewState());
  window.addEventListener('blur', () => syncViewState());
  window.addEventListener('allde:externalFileDropBlocked', () => {
    toast('画布暂不支持直接拖入外部文件，可在节点对话输入框中粘贴或添加附件');
  });

  function syncStandaloneHeaderTitle() {
    if (!isStandaloneProject) return;
    const h1 = document.querySelector('.bp-bar > .wk-title');
    if (!h1) return;
    const label = (project?.title || fmt(project?.goal) || standalone?.title || '蓝图').trim() || '蓝图';
    const ic = h1.querySelector('.codicon') || icon('type-hierarchy');
    h1.replaceChildren(ic, document.createTextNode(label));
    h1.title = label;
  }

  // ---------------- Show / Receive / Hide ----------------
  function show(immediateInput = false) {
    panelVisible = true;
    lastInput = undefined;
    const home = !isStandaloneProject && !isStandaloneNode && (!project || creating);
    ui('home').hidden = !home;
    ui('project').hidden = home;
    ui('new').hidden = home || Boolean(standalone);
    if (ui('proj-tools')) ui('proj-tools').hidden = home;
    if (ui('work-chip')) ui('work-chip').hidden = home || !project?.workItem;
    ui('back').hidden = !project;
    const hasAny = Boolean(!standalone && (project || state?.recent?.length));
    ui('recent').hidden = !hasAny;
    const label = home ? `最近的蓝图 (${state?.recent?.length || 0})` : (project?.title || fmt(project?.goal) || '蓝图');
    set('recent-label', label);
    ui('recent').title = label;
    ui('recent').setAttribute('aria-label', home ? label : `切换蓝图：${label}`);
    syncStandaloneHeaderTitle();
    syncViewState();
    syncInput(immediateInput);
    requestAnimationFrame(() => syncInput());
    if (!home && project) {
      stage.draw();
      if (!api.canvasViews[project.id]?.view) fitSoon();
    }
  }

  let prevGraphShape = '';
  let prevProjectPhase = '';
  let prevVisualCount = 0;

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

    if (switched) {
      ui('dialog').close();
      stage.closeOverlays();
      stage.resetLocalPositions();
      creating = false;
      selected = null;
      tab = 'chat';
      lastLog = null;
      prevGraphShape = '';
      prevProjectPhase = '';
      prevVisualCount = 0;
    }

    ui('recent').hidden = Boolean(standalone) || (!project && !(data.recent?.length));
    const phase = project ? projectState() : '';

    const scopedPending = isStandaloneNode && standalone?.nodeId
      ? (data.pending || []).filter(p => p.channel === standalone.nodeId)
      : (data.pending || []);
    const pendingCount = scopedPending.length + (isStandaloneNode ? 0 : (project?.proposals?.length || 0));
    ui('alert').hidden = Boolean(isStandaloneNode) || !pendingCount || creating || !project;
    if (pendingCount) set('alert', `待处理 ${pendingCount}`);
    syncReadOnly();

    if (!project) {
      show(true);
      updateCreate();
      return;
    }

    if (ui('work-chip')) {
      const wi = project.workItem;
      ui('work-chip').hidden = creating || !wi;
      if (wi) {
        set('work-chip', `工作 #${wi.number}`);
        ui('work-chip').title = `关联工作项 #${wi.number}「${wi.title}」（点击跳转「工作」看板）`;
      }
    }

    if (isStandaloneNode && standalone?.nodeId) {
      selected = find(standalone.nodeId) ? standalone.nodeId : null;
    } else {
      if (!find(selected)) { selected = null; tab = 'chat'; }
      if (firstRun && !selected && !creating && nodes().length === 1) {
        selected = nodes()[0].id;
        tab = 'chat';
      }
      const pendList = Array.isArray(data.pending) ? data.pending : [];
      if (pendList.length && !selected && !creating && pendList[0].id !== lastRequest) {
        lastRequest = pendList[0].id;
        selected = pendList[0].channel;
        tab = 'chat';
      } else if (!pendList.length) {
        lastRequest = '';
      }
    }

    if (switched) {
      const home = !standalone && creating;
      ui('home').hidden = !home;
      ui('project').hidden = home;
      ui('new').hidden = Boolean(standalone) || home;
      if (ui('proj-tools')) ui('proj-tools').hidden = home;
      ui('back').hidden = false;
      ui('recent').hidden = Boolean(standalone);
      const label = home ? `最近的蓝图 (${state?.recent?.length || 0})` : (project.title || fmt(project.goal));
      set('recent-label', label);
      ui('recent').title = label;
      ui('recent').setAttribute('aria-label', home ? label : `切换蓝图：${label}`);
    }
    reportBlueprintView();

    const shapeKey = JSON.stringify([
      nodes().map(n => n.id),
      (project.proposals || []).flatMap(p => (p.nodes || []).map(x => x.number))
    ]);
    const shapeExpanded = !switched && prevGraphShape && prevGraphShape !== shapeKey && Object.keys(project.positions || {}).length === 0;
    prevGraphShape = shapeKey;

    const projectVisuals = projectVisualArtifacts();
    const visualAppeared = !switched && prevVisualCount === 0 && projectVisuals.length > 0;
    prevProjectPhase = phase;
    prevVisualCount = projectVisuals.length;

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
      if (shapeExpanded || visualAppeared) fitSoon();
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
      project.root,
      project.personaName
    ].filter(Boolean).join('\n');

    ui('prop-reject').hidden = !hasProposals;
    if (ui('auto-approve')) {
      const wantAuto = Boolean(project.autoApproveProposals);
      if (ui('auto-approve').checked !== wantAuto) ui('auto-approve').checked = wantAuto;
    }
    const hasPaused = !isRun && nodes().some(n => !n.skipped && n.state === 'paused');
    const stopBtn = ui('stop-all');
    stopBtn.hidden = !isRun && !hasPaused;
    if (isRun) {
      const ico = stopBtn.querySelector('.codicon');
      if (ico) ico.className = 'codicon codicon-debug-pause';
      stopBtn.title = '从当前进度暂停';
      stopBtn.replaceChildren(ico || el('span', 'codicon codicon-debug-pause'), document.createTextNode('暂停'));
    } else if (hasPaused) {
      const ico = stopBtn.querySelector('.codicon');
      if (ico) ico.className = 'codicon codicon-debug-continue';
      stopBtn.title = '从当前进度继续';
      stopBtn.replaceChildren(ico || el('span', 'codicon codicon-debug-continue'), document.createTextNode('继续'));
    }
    if (ui('save-skill')) ui('save-skill').hidden = nodes().length === 0;

    const selfNode = isStandaloneNode && standalone?.nodeId ? find(standalone.nodeId) : null;
    const blocked = isStandaloneNode ? (selfNode?.state === 'error' ? selfNode : null) : nodes().find(n => n.state === 'error');
    const hint = data.storageError || (!data.rootAvailable
      ? '当前绑定的本地文件夹不存在或无法访问。'
      : isStandaloneNode
        ? (blocked ? `${displayNameOf(blocked)} 执行失败，可在下方对话中重试或补充说明。` : '')
        : (hasProposals || project.review
          ? '请核对画布上的虚线待定节点，点击右上角「确认分工并执行」。'
          : blocked ? `${displayNameOf(blocked)} 失败，可单击该节点在对话中重试或补充说明。` : ''));
    set('hint', hint);
    ui('hint').hidden = !hint;

    ui('add').disabled = nodes().length >= MAX_NODES;
    const showConfirmBtn = hasProposals || Boolean(project.review);
    const readyNodes = !isRun && !hasPaused && !showConfirmBtn
      ? nodes().filter(n => !n.skipped && !n.proposed && n.state === 'ready' && ready(n))
      : [];
    const hasRunnable = readyNodes.length > 0;
    const showRunBtn = showConfirmBtn || hasRunnable;
    ui('run').disabled = !data.rootAvailable || !showRunBtn;
    ui('run').hidden = !showRunBtn;
    if (showConfirmBtn) {
      set('run', '确认分工并执行');
      ui('run').title = '确认画布上的节点方案并开始执行';
    } else if (hasRunnable) {
      const runLabel = done > 0 ? `继续执行 (${readyNodes.length})` : (readyNodes.length > 1 ? `开始执行 (${readyNodes.length})` : '开始执行');
      set('run', runLabel);
      ui('run').title = `并行启动 ${readyNodes.length} 个已就绪节点`;
    }

    detail();
    syncStandaloneHeaderTitle();
    syncViewState();
    if (ui('switcher').matches(':popover-open')) renderSwitcherList();
    api.onProjectChange?.();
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
    panelVisible = false;
    syncViewState();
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
      void call('blueprint', { op: 'input', panelKey }).catch(() => {});
    }
  }

  function onPanelVisible() {
    panelVisible = true;
    lastInput = undefined;
    if (!ui('app').hidden) {
      syncInput(true);
      requestAnimationFrame(() => syncInput());
    }
    void refresh();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hide();
    } else if (!ui('app').hidden) {
      onPanelVisible();
    }
  });

  void refresh();
  updateCreate();

  function returnToNode(projectId, id) {
    if (project?.id !== projectId || !find(id)) return;
    creating = false;
    show();
    focusInput = true;
    inspect(id, 'chat');
  }

  return {
    show,
    hide,
    onPanelVisible,
    receive,
    returnToNode,
    replayState: () => state,
    activeProject: () => !creating && project?.id
  };
};
