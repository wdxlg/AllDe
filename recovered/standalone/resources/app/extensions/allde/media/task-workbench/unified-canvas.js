(() => {
  'use strict';

  // 全局防止外部文件/图片拖入画布或 webview 时触发浏览器默认导航导致蓝图/协作页面报错置空
  if (typeof window !== 'undefined' && !window.__ALLDE_CANVAS_DROP_GUARD__) {
    window.__ALLDE_CANVAS_DROP_GUARD__ = true;
    const isExternalDrag = (dt) => {
      if (!dt) return false;
      const types = dt.types;
      if (types && typeof types.includes === 'function' && (types.includes('Files') || types.includes('text/uri-list'))) return true;
      if (types && types.length) {
        for (let i = 0; i < types.length; i++) {
          if (types[i] === 'Files' || types[i] === 'text/uri-list') return true;
        }
      }
      return Boolean(dt.files && dt.files.length);
    };
    const isEditableTarget = (target) => Boolean(target && target.closest && target.closest('input, textarea, [contenteditable="true"], [contenteditable=""]'));
    const pickDropHandler = (ev) => {
      const list = Array.isArray(window.__ALLDE_CANVAS_DROP_HANDLERS__) ? window.__ALLDE_CANVAS_DROP_HANDLERS__ : [];
      for (let i = list.length - 1; i >= 0; i--) {
        const h = list[i];
        if (h && h.canAccept?.(ev)) return h;
      }
      const single = window.__ALLDE_ACTIVE_CANVAS_DROP__;
      if (single && single.canAccept?.(ev)) return single;
      return null;
    };
    window.addEventListener('dragenter', (ev) => {
      if (ev.defaultPrevented) return;
      const ext = isExternalDrag(ev.dataTransfer);
      const dropHandler = ext ? pickDropHandler(ev) : null;
      if (dropHandler) {
        ev.preventDefault();
        ev.stopPropagation();
        try { if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy'; } catch {}
        dropHandler.onDragOver?.(ev);
        return;
      }
      if (ext || !isEditableTarget(ev.target)) {
        ev.preventDefault();
      }
    }, true);
    window.addEventListener('dragover', (ev) => {
      if (ev.defaultPrevented) return;
      const ext = isExternalDrag(ev.dataTransfer);
      const dropHandler = ext ? pickDropHandler(ev) : null;
      if (dropHandler) {
        ev.preventDefault();
        ev.stopPropagation();
        try { if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy'; } catch {}
        dropHandler.onDragOver?.(ev);
        return;
      }
      if (ext || !isEditableTarget(ev.target)) {
        ev.preventDefault();
        try { if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'none'; } catch {}
      }
    }, true);
    window.addEventListener('drop', (ev) => {
      if (ev.defaultPrevented) return;
      const ext = isExternalDrag(ev.dataTransfer);
      const dropHandler = ext ? pickDropHandler(ev) : null;
      if (dropHandler) {
        ev.preventDefault();
        ev.stopPropagation();
        dropHandler.onDrop?.(ev);
        return;
      }
      if (ext || !isEditableTarget(ev.target)) {
        ev.preventDefault();
      }
    }, true);
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const NODE_W = 224;
  const NODE_H = 116;
  const TITLE_H = 30;
  const NODE_R = 4;
  const SLOT1 = 47;
  const SLOT2 = 72;
  const WID1 = 37;
  const WID2 = 62;
  const PORT_R = 5;
  const GRID = 22;
  const COL_GAP = 120;
  const ROW_GAP = 36;
  const PAD_X = 40;
  const PAD_Y = 84;
  const PILL_H = 24;
  const PILL_GAP = 6;
  const PW = 224;
  const PH = 58;
  const PROW = 20;
  const P_OUT_Y = 36;
  const PW_ROW = 22;
  const PW_TOP = 48;
  const PW_GAP = 4;
  const MINI_W = 180;
  const MINI_H = 116;
  const GROUP_HEAD = 30;
  const GROUP_PAD = 24;

  const PALETTE = ['#4f8cff', '#22b8a6', '#d9902a', '#e0607e', '#9b7bf2', '#4cbb5e', '#e07a3c', '#3fa7d6'];
  const PORT_COLORS = {
    persona: '#e0607e',
    model: '#4f8cff',
    perm: '#f0a030',
    tools: '#9b7bf2',
    workspace: '#22b8a6',
    knowledge: '#4cbb5e',
    rules: '#e07a3c',
    board: '#3fa7d6'
  };
  const GROUP_COLORS = [
    ['灰', '#8a8a8a'], ['红', '#c0504d'], ['橙', '#d08a35'], ['黄', '#c4ab35'],
    ['绿', '#4e9a5b'], ['青', '#3a9a9a'], ['蓝', '#4a7fc4'], ['紫', '#8a62c0']
  ];
  const NOTE_COLORS = [
    ['黄', '#e5b949'], ['橙', '#e07a3c'], ['粉', '#e0607e'], ['绿', '#4cbb5e'],
    ['青', '#22b8a6'], ['蓝', '#4f8cff'], ['紫', '#9b7bf2'], ['灰', '#8a94a6']
  ];
  const NOTE_DEFAULT_W = 240;
  const NOTE_DEFAULT_H = 168;
  const NOTE_MIN_W = 180;
  const NOTE_MAX_W = 960;
  const NOTE_MIN_H = 112;
  const NOTE_MAX_H = 800;
  const EFFORT_LABEL = {
    minimal: '极低', low: '低', medium: '中', high: '高',
    xhigh: '很高', max: '最高', disabled: '关闭思考'
  };
  const OUT_PORTS = [
    { out: 'artifact', label: '产物', y: 58 },
    { out: 'conclusion', label: '结论', y: 82 }
  ];
  const CUSTOM_KEYS = [
    'personaId', 'goal', 'backstory', 'readOnly', 'writeScope',
    'reasoningEffort', 'temperature', 'maxOutputTokens', 'fallbackModel',
    'maxParallel', 'modelConfig', 'modelConfigSummary'
  ];

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function svg(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) node.setAttribute(k, String(v));
    }
    return node;
  }

  function setSvgTip(el, text) {
    const t = String(text || '').trim();
    if (!el || !t) return el;
    el.setAttribute('data-ad-tip', t);
    if (!el.getAttribute?.('aria-label')) el.setAttribute('aria-label', t);
    return el;
  }

  function colorOf(key) {
    let h = 0;
    for (const ch of String(key || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }

  function initialOf(name) {
    const clean = String(name || '?').trim();
    return [...clean][0] || '?';
  }

  function fitText(text, px, font) {
    const s = String(text || '');
    let w = 0;
    for (let i = 0; i < s.length; i++) {
      w += (/[\u2e80-\uffff]/.test(s[i]) ? 1 : 0.58) * font;
      if (w > px) return s.slice(0, Math.max(1, i - 1)) + '…';
    }
    return s;
  }

  function cutText(s, n) {
    const str = String(s || '');
    return str.length > n ? str.slice(0, n - 1) + '…' : str;
  }

  function nodeAllowedTools(node) {
    if (!node) return null;
    if ('allowedTools' in node) return Array.isArray(node.allowedTools) ? node.allowedTools : null;
    return null;
  }

  function isCustomized(node) {
    return CUSTOM_KEYS.some(k => k === 'readOnly' ? node?.readOnly === true : node?.[k] != null);
  }

  const SIDE_V = { out: [1, 0], in: [-1, 0], left: [-1, 0], right: [1, 0] };
  const OPP_SIDE = { out: 'in', in: 'out', left: 'right', right: 'left' };

  function spline(a, aSide, b, bSide) {
    const va = SIDE_V[aSide] || [1, 0];
    const vb = SIDE_V[bSide || OPP_SIDE[aSide]] || [-1, 0];
    const d = Math.max(36, Math.min(220, Math.hypot(b.x - a.x, b.y - a.y) * 0.5));
    return `M${a.x},${a.y} C${a.x + va[0] * d},${a.y + va[1] * d} ${b.x + vb[0] * d},${b.y + vb[1] * d} ${b.x},${b.y}`;
  }

  function viaPath(a, pts, b) {
    const all = [a, ...(pts || []), b];
    let d = '';
    for (let i = 0; i < all.length - 1; i++) {
      const seg = spline(all[i], 'right', all[i + 1], 'left');
      d += i ? seg.replace(/^M[^C]+/, '') : seg;
    }
    return d;
  }

  function viaInsertIndex(a, pts, b, q) {
    const all = [a, ...(pts || []), b];
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < all.length - 1; i++) {
      const p = all[i];
      const r = all[i + 1];
      const dx = r.x - p.x;
      const dy = r.y - p.y;
      const L = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((q.x - p.x) * dx + (q.y - p.y) * dy) / L));
      const dist = Math.hypot(p.x + t * dx - q.x, p.y + t * dy - q.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    return best;
  }

  function portXY(pos, side) {
    if (pos.c) {
      return {
        x: side === 'out' || side === 'right' ? pos.x + NODE_W : pos.x,
        y: pos.y + (side === 'in' || side === 'out' ? 9 : 20)
      };
    }
    if (side === 'out') return { x: pos.x + NODE_W, y: pos.y + SLOT1 };
    if (side === 'in') return { x: pos.x, y: pos.y + SLOT1 };
    const s2 = pos.h && pos.h < 76 ? 50 : SLOT2;
    if (side === 'left') return { x: pos.x, y: pos.y + s2 };
    return { x: pos.x + NODE_W, y: pos.y + s2 };
  }

  function edgePath(a, b, type) {
    if (type === 'manage') return spline(portXY(a, 'out'), 'out', portXY(b, 'in'), 'in');
    const ltr = a.x <= b.x;
    return ltr
      ? spline(portXY(a, 'right'), 'right', portXY(b, 'left'), 'left')
      : spline(portXY(a, 'left'), 'left', portXY(b, 'right'), 'right');
  }

  function edgeMidpoint(a, b, type) {
    const p0 = type === 'manage' ? portXY(a, 'out') : portXY(a, a.x <= b.x ? 'right' : 'left');
    const p1 = type === 'manage' ? portXY(b, 'in') : portXY(b, a.x <= b.x ? 'left' : 'right');
    return { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
  }

  function placeMidDot(dot, pathEl, midPt) {
    if (midPt) {
      dot.setAttribute('cx', midPt.x);
      dot.setAttribute('cy', midPt.y);
      return;
    }
    try {
      const L = pathEl.getTotalLength();
      const q = pathEl.getPointAtLength(L / 2);
      dot.setAttribute('cx', q.x);
      dot.setAttribute('cy', q.y);
    } catch {}
  }

  /**
   * 渲染统一的 SVG 节点卡片（团队协作与蓝图共用同一套几何、端口、开关、参数槽与底栏）。
   */
  function renderNode(spec) {
    const {
      id,
      baseId = id,
      name = '',
      color = colorOf(baseId || id),
      avatarUrl = '',
      x = 0,
      y = 0,
      height = NODE_H,
      collapsed = false,
      selected = false,
      linking = false,
      pending = false,
      disabled = false,
      dimmed = false,
      speaking = false,
      working = false,
      tone = 'idle',
      statusText = '',
      statusTip = '',
      cardTip = '',
      spaceDown = () => false,
      allowSubagents = false,
      readOnly = false,
      primaryWidget = null,
      modelWidget = null,
      customized = false,
      moreOpen = false,
      showMore = true,
      moreTip = '成员设置（启用、模型配置、子代理、人设、提示词、只读、长期记忆）',
      onOpenMore = null,
      liveActivity = null,
      askBanner = null,
      ports = null,
      outPorts = null,
      portRows = null,
      subagents = []
    } = spec;

    const cls = [
      'tc-node',
      linking && 'linking',
      selected && 'selected',
      pending && 'pending',
      disabled && 'disabled',
      dimmed && 'uc-dimmed',
      speaking && 'speaking',
      working && 'working',
      askBanner && 'has-ask',
      collapsed && 'collapsed'
    ].filter(Boolean).join(' ');

    const g = svg('g', {
      class: cls,
      transform: `translate(${x},${y})`,
      tabindex: 0,
      'data-id': id,
      'data-member': baseId,
      'data-tone': tone || 'idle'
    });

    g.append(svg('rect', { width: NODE_W, height, rx: NODE_R, class: 'tc-node-box' }));
    const headD = `M0,${NODE_R} a${NODE_R},${NODE_R} 0 0 1 ${NODE_R},-${NODE_R} h${NODE_W - 2 * NODE_R} a${NODE_R},${NODE_R} 0 0 1 ${NODE_R},${NODE_R} v${TITLE_H - NODE_R} h-${NODE_W} z`;
    const head = svg('path', { d: headD, class: 'tc-node-head' });
    head.style.setProperty('--node-color', color);
    g.append(head);
    g.append(svg('line', { x1: 0, y1: TITLE_H, x2: NODE_W, y2: TITLE_H, class: 'tc-node-sep' }));

    const dot = svg('circle', { cx: 14, cy: TITLE_H / 2, r: 4.5, class: 'tc-node-dot' });
    if (statusTip) setSvgTip(dot, statusTip);
    g.append(dot);

    if (avatarUrl) {
      const im = svg('image', {
        x: 24,
        y: (TITLE_H - 18) / 2,
        width: 18,
        height: 18,
        class: 'tc-node-avatar',
        preserveAspectRatio: 'xMidYMid slice'
      });
      im.setAttribute('href', avatarUrl);
      g.append(svg('circle', { cx: 33, cy: TITLE_H / 2, r: 10, class: 'tc-node-avring' }), im);
    } else {
      const ic = svg('circle', { cx: 33, cy: TITLE_H / 2, r: 9, class: 'tc-node-initial' });
      ic.style.fill = color;
      const it = svg('text', { x: 33, y: TITLE_H / 2 + 3.8, 'text-anchor': 'middle', class: 'tc-node-initial-text' });
      it.textContent = initialOf(name);
      g.append(ic, it);
    }

    const hasMoreBtn = showMore && typeof onOpenMore === 'function';
    let rightCursor = NODE_W - 8;
    if (hasMoreBtn) rightCursor -= 24;
    const rightReserve = NODE_W - rightCursor + (allowSubagents ? 16 : 4);
    const stateReserve = statusText ? Math.min(64, statusText.length * 11 + 6) : 0;
    const nameX = 46;
    const nameEl = svg('text', { x: nameX, y: TITLE_H / 2 + 4.5, class: 'tc-node-name' });
    nameEl.textContent = fitText(name, Math.max(48, NODE_W - nameX - rightReserve - stateReserve), 13);
    if (cardTip) setSvgTip(g, cardTip);
    g.append(nameEl);

    if (statusText) {
      const st = svg('text', {
        x: NODE_W - rightReserve,
        y: TITLE_H / 2 + 4,
        class: 'tc-node-state',
        'text-anchor': 'end'
      });
      st.textContent = statusText;
      g.append(st);
    }

    if (allowSubagents) {
      const badge = svg('text', {
        x: rightCursor - 2,
        y: TITLE_H / 2 + 4.5,
        class: 'tc-node-badge',
        'text-anchor': 'end'
      });
      badge.textContent = '⑂';
      setSvgTip(badge, '可创建子代理');
      g.append(badge);
    }

    if (hasMoreBtn) {
      const mg = svg('g', {
        class: 'tc-wmore' + (customized ? ' set' : '') + (moreOpen ? ' open' : '') + (readOnly ? ' ro' : ''),
        transform: `translate(${NODE_W - 28},${(TITLE_H - 20) / 2})`,
        'data-w': 'more',
        role: 'button',
        'aria-label': '成员设置'
      });
      mg.append(
        svg('rect', { width: 22, height: 20, rx: 4, class: 'tc-wmore-box' }),
        svg('circle', { cx: 6.5, cy: 10, r: 1.25, class: 'tc-wmore-ico' }),
        svg('circle', { cx: 11, cy: 10, r: 1.25, class: 'tc-wmore-ico' }),
        svg('circle', { cx: 15.5, cy: 10, r: 1.25, class: 'tc-wmore-ico' })
      );
      if (customized) mg.append(svg('circle', { cx: 18.5, cy: 4, r: 2.2, class: 'tc-wmore-dot' }));
      setSvgTip(mg, moreTip);
      mg.addEventListener('pointerdown', ev => { if (ev.button === 0 && !spaceDown()) ev.stopPropagation(); });
      mg.addEventListener('click', ev => { ev.stopPropagation(); onOpenMore(mg, ev); });
      mg.addEventListener('dblclick', ev => ev.stopPropagation());
      g.append(mg);
    }

    const titleHit = svg('rect', {
      x: 22,
      y: 0,
      width: NODE_W - 22 - rightReserve,
      height: TITLE_H,
      class: 'tc-node-titlehit'
    });
    setSvgTip(titleHit, '双击改名 · 拖动移动');
    g.append(titleHit);

    if (askBanner) ensureNodeAskStyles();
    if (collapsed && askBanner) {
      const miniLabel = askBanner.badge || (askBanner.kind === 'confirm' ? '授权' : '询问');
      const miniW = Math.min(60, Math.max(38, Math.round(miniLabel.length * 10 + 14)));
      const miniG = svg('g', {
        class: 'tc-node-ask-mini',
        transform: `translate(${NODE_W - rightReserve - miniW - 4},${(TITLE_H - 18) / 2})`,
        role: 'button',
        'aria-label': miniLabel
      });
      miniG.append(svg('rect', { width: miniW, height: 18, rx: 9, class: 'tc-node-askpill-box' }));
      const mt = svg('text', { x: miniW / 2, y: 12.5, 'text-anchor': 'middle', class: 'tc-node-askpill-text' });
      mt.textContent = miniLabel;
      miniG.append(mt);
      setSvgTip(miniG, askBanner.tip || askBanner.text || (askBanner.kind === 'confirm' ? '点击直接在此授权' : '点击直接在此回复'));
      miniG.addEventListener('pointerdown', ev => { if (ev.button === 0 && !spaceDown()) ev.stopPropagation(); });
      miniG.addEventListener('click', ev => { ev.stopPropagation(); askBanner.onOpen?.(miniG, ev); });
      miniG.addEventListener('dblclick', ev => ev.stopPropagation());
      g.append(miniG);
    }

    if (!collapsed) {
      const addWidget = (wy, wSpec, wKind) => {
        if (!wSpec) return;
        const editable = !!wSpec.editable && typeof wSpec.onClick === 'function';
        const w = svg('g', {
          class: 'tc-widget' + (editable ? ' editable' : ''),
          transform: `translate(10,${wy})`,
          'data-w': wKind
        });
        w.append(svg('rect', { width: NODE_W - 20, height: 20, rx: 4, class: 'tc-widget-box' }));
        const l = svg('text', { x: 9, y: 13.5, class: 'tc-widget-label' });
        l.textContent = wSpec.label || '';
        const v = svg('text', {
          x: NODE_W - (editable ? 40 : 28),
          y: 13.5,
          class: 'tc-widget-value',
          'text-anchor': 'end'
        });
        v.textContent = fitText(wSpec.value || '', NODE_W - 20 - (editable ? 68 : 56), 11);
        w.append(l, v);
        if (editable) {
          w.append(svg('path', {
            d: `M${NODE_W - 34},8.5 l3.5,3.5 l3.5,-3.5`,
            class: 'tc-widget-chev'
          }));
        }
        if (wSpec.title) setSvgTip(w, wSpec.title);
        if (editable) {
          w.addEventListener('pointerdown', ev => { if (ev.button === 0 && !spaceDown()) ev.stopPropagation(); });
          w.addEventListener('click', ev => { ev.stopPropagation(); wSpec.onClick(w, ev); });
          w.addEventListener('dblclick', ev => ev.stopPropagation());
        }
        g.append(w);
      };

      addWidget(WID1, primaryWidget, 'role');
      addWidget(WID2, modelWidget, 'model');

      // 实时工作态底栏（显示当前正在做什么 + 可视化产物快速入口）
      const liveW = NODE_W - 20;
      const hasAsk = Boolean(askBanner);
      const liveText = hasAsk
        ? String(askBanner.text || (askBanner.kind === 'confirm' ? '等待你的授权…' : '等待你的回复…')).trim()
        : String(liveActivity?.text || statusText || '待命中').trim();
      const liveActive = Boolean(liveActivity?.active ?? (tone === 'running' || working));
      const liveErr = Boolean(liveActivity?.error ?? (tone === 'error'));
      const liveDone = !hasAsk && !liveActive && !liveErr && tone === 'done';
      const vizCount = Number(liveActivity?.artifactCount) || 0;
      const liveG = svg('g', {
        class: 'tc-node-live' + (hasAsk ? ' is-ask' : '') + (liveActive ? ' is-active' : '') + (liveErr ? ' is-error' : '') + (liveDone ? ' is-done' : ''),
        transform: 'translate(10,88)'
      });
      liveG.append(
        svg('rect', { width: liveW, height: 22, rx: 4, class: 'tc-node-live-box' }),
        svg('circle', { cx: 9, cy: 11, r: 3, class: 'tc-node-live-dot' })
      );
      let pillW = 0;
      if (hasAsk) {
        const askLabel = askBanner.badge || (askBanner.kind === 'confirm' ? '授权' : '询问');
        pillW = Math.min(68, Math.max(40, Math.round(askLabel.length * 10 + 14)));
        const askG = svg('g', {
          class: 'tc-node-askpill',
          transform: `translate(${liveW - pillW - 3},3)`,
          role: 'button',
          'aria-label': askLabel
        });
        askG.append(svg('rect', { width: pillW, height: 16, rx: 8, class: 'tc-node-askpill-box' }));
        const pt = svg('text', { x: pillW / 2, y: 11.4, 'text-anchor': 'middle', class: 'tc-node-askpill-text' });
        pt.textContent = askLabel;
        askG.append(pt);
        liveG.append(askG);
        liveG.addEventListener('pointerdown', ev => { if (ev.button === 0 && !spaceDown()) ev.stopPropagation(); });
        liveG.addEventListener('click', ev => { ev.stopPropagation(); askBanner.onOpen?.(liveG, ev); });
        liveG.addEventListener('dblclick', ev => ev.stopPropagation());
      } else if (vizCount > 0) {
        const pillLabel = `可视化 ${vizCount}`;
        pillW = Math.min(72, Math.max(48, Math.round(pillLabel.length * 8.2 + 12)));
        const pillG = svg('g', {
          class: 'tc-node-vizpill',
          transform: `translate(${liveW - pillW - 3},3)`,
          role: 'button',
          'aria-label': pillLabel
        });
        pillG.append(svg('rect', { width: pillW, height: 16, rx: 8, class: 'tc-node-vizpill-box' }));
        const pt = svg('text', { x: pillW / 2, y: 11.4, 'text-anchor': 'middle', class: 'tc-node-vizpill-text' });
        pt.textContent = pillLabel;
        pillG.append(pt);
        setSvgTip(pillG, `查看本节点的 ${vizCount} 个可视化产物（网页/游戏/音效/图片）`);
        pillG.addEventListener('pointerdown', ev => { if (ev.button === 0 && !spaceDown()) ev.stopPropagation(); });
        pillG.addEventListener('click', ev => { ev.stopPropagation(); liveActivity?.onOpenVisual?.(ev); });
        pillG.addEventListener('dblclick', ev => ev.stopPropagation());
        liveG.append(pillG);
      }
      const lt = svg('text', { x: 17, y: 14.5, class: 'tc-node-live-text' });
      lt.textContent = fitText(liveText, Math.max(48, liveW - 22 - (pillW ? pillW + 6 : 0)), 10.5);
      liveG.append(lt);
      setSvgTip(liveG, hasAsk ? (askBanner.tip || `${liveText}\n点击直接在此${askBanner.kind === 'confirm' ? '授权' : '回复'}`) : (liveActivity?.tip || liveText));
      g.append(liveG);
    }

    // 主关系端口（上/下依赖 + 左/右协作）
    if (ports) {
      const tips = ports.tips || {
        in: '前置依赖：拖到上游节点建立依赖；已有连线时拖起可改接或拖到空白断开',
        out: '下级：拖到下游节点建立依赖/管理连线；拖到空白处可搜索或新建节点',
        left: '协作：拖到另一节点建立双向协作连线',
        right: '协作：拖到另一节点建立双向协作连线'
      };
      const sides = ['in', 'out', 'left', 'right'];
      for (const side of sides) {
        const at = portXY({ x: 0, y: 0, h: height, c: collapsed }, side);
        const isDisabled = Boolean(ports[side + 'Disabled']);
        const isLinked = Boolean(ports[side + 'Linked']);
        const isActive = ports.activeSide === side;
        const pg = svg('g', {
          class: 'tc-port tc-port-' + side + (isActive ? ' active' : '') + (isLinked ? ' linked' : '') + (isDisabled ? ' disabled' : ''),
          transform: `translate(${at.x},${at.y})`,
          'data-side': side
        });
        pg.append(svg('circle', { r: 10, class: 'tc-port-hit' }), svg('circle', { r: PORT_R, class: 'tc-port-dot' }));
        setSvgTip(pg, tips[side] || '');
        if (!isDisabled && typeof ports.onPortDown === 'function') {
          pg.addEventListener('pointerdown', ev => {
            if (ev.button !== 0 || spaceDown()) return;
            ev.preventDefault();
            ev.stopPropagation();
            ports.onPortDown(side, ev);
          });
        } else {
          pg.addEventListener('pointerdown', ev => ev.stopPropagation());
        }
        pg.addEventListener('click', ev => {
          ev.stopPropagation();
          if (!isDisabled && typeof ports.onPortClick === 'function') ports.onPortClick(side, pg, ev);
        });
        pg.addEventListener('dblclick', ev => ev.stopPropagation());
        g.append(pg);
      }
    }

    // 动态输入接口行（人设 / 模型 / 权限 / 工具 / 工作区 / 知识 / 规范 / 看板）
    if (portRows && Array.isArray(portRows.rows) && portRows.rows.length) {
      const catPorts = portRows.catalogPorts || {};
      const mine = portRows.feeds || [];
      g.append(svg('line', { x1: 8, y1: NODE_H - 2, x2: NODE_W - 8, y2: NODE_H - 2, class: 'tc-prow-sep' }));
      portRows.rows.forEach((port, i) => {
        const ry = NODE_H + 2 + i * PROW;
        const fs = mine.filter(f => f.port === port);
        const sel = fs.some(f => f.id === portRows.selectedFeedId);
        const rg = svg('g', {
          class: 'tc-prow' + (sel ? ' selected' : ''),
          transform: `translate(0,${ry})`,
          'data-port': port
        });
        rg.style.setProperty('--port-color', PORT_COLORS[port] || '#888');
        rg.append(
          svg('rect', { x: 6, y: 1, width: NODE_W - 12, height: PROW - 2, rx: 6, class: 'tc-prow-box' }),
          svg('circle', { cx: 0, cy: PROW / 2, r: PORT_R, class: 'tc-prow-dot' })
        );
        const l = svg('text', { x: 14, y: PROW / 2 + 4, class: 'tc-prow-label' });
        l.textContent = catPorts[port]?.label || port;
        const isList = catPorts[port]?.kind === 'list';
        const modeText = isList && fs.some(f => f.mode === 'override') ? '覆盖' : isList ? '合并' : '覆盖';
        const labelFn = portRows.feedLabel || (f => f.from);
        const v = svg('text', { x: NODE_W - 12, y: PROW / 2 + 4, class: 'tc-prow-value', 'text-anchor': 'end' });
        v.textContent = fitText('← ' + fs.map(labelFn).join('、') + (fs.length ? ' · ' + modeText : ''), NODE_W - 70, 11);
        setSvgTip(rg, `${catPorts[port]?.label || port}：${catPorts[port]?.hint || ''}\n由 ${fs.map(labelFn).join('、')} 提供（${modeText}）\n点击选中连线，Delete 断开；右键可切换覆盖 / 合并`);
        rg.append(l, v);
        rg.addEventListener('pointerdown', ev => { if (ev.button === 0 && !spaceDown()) ev.stopPropagation(); });
        rg.addEventListener('click', ev => { ev.stopPropagation(); portRows.onSelectFeed?.(fs[0]?.id); });
        rg.addEventListener('contextmenu', ev => { ev.preventDefault(); ev.stopPropagation(); portRows.onContextFeed?.(fs[0], ev, fs); });
        g.append(rg);
      });
    }

    // 右侧两个绿色菱形输出口（产物 / 结论）
    if (outPorts && outPorts.show === true) {
      for (const o of OUT_PORTS) {
        const linked = o.out === 'artifact' ? !!outPorts.artifactLinked : !!outPorts.conclusionLinked;
        const active = outPorts.activeOut === o.out;
        const pg = svg('g', {
          class: 'tc-port tc-oport' + (linked ? ' linked' : '') + (active ? ' active' : ''),
          transform: `translate(${NODE_W},${o.y})`,
          'data-out': o.out
        });
        pg.append(
          svg('circle', { r: 9, class: 'tc-port-hit' }),
          svg('rect', { x: -4, y: -4, width: 8, height: 8, transform: 'rotate(45)', class: 'tc-port-dot tc-oport-dot' })
        );
        setSvgTip(pg, `${o.label}：拖到另一节点上，接进它的「知识」口（${o.out === 'artifact' ? '对方会自动获取本节点最新的交付产物与变更文件' : '对方会自动获取本节点最新的回复结论'}）`);
        pg.addEventListener('pointerdown', ev => {
          if (ev.button !== 0 || spaceDown()) return;
          ev.preventDefault();
          ev.stopPropagation();
          outPorts.onOutPortDown?.(o, ev);
        });
        pg.addEventListener('click', ev => ev.stopPropagation());
        pg.addEventListener('dblclick', ev => ev.stopPropagation());
        g.append(pg);
      }
    }

    // 子代理胶囊
    if (Array.isArray(subagents) && subagents.length) {
      const baseH = NODE_H;
      const pRowsLen = portRows?.rows?.length || 0;
      const pRowsH = pRowsLen ? pRowsLen * PROW + 6 : 0;
      subagents.forEach((s, i) => {
        const pw = (NODE_W - 24 - PILL_GAP) / 2;
        const px = 12 + (i % 2) * (pw + PILL_GAP);
        const py = baseH + 4 + pRowsH + Math.floor(i / 2) * (PILL_H + PILL_GAP);
        const pg = svg('g', {
          class: 'tc-pill-node s-' + (s.active ? 'running' : (s.status || 'idle')),
          transform: `translate(${px},${py})`
        });
        pg.append(
          svg('rect', { width: pw, height: PILL_H, rx: PILL_H / 2, class: 'tc-pill-box' }),
          svg('circle', { cx: 12, cy: PILL_H / 2, r: 3.5, class: 'tc-pill-dot' })
        );
        const txt = svg('text', { x: 21, y: PILL_H / 2 + 4, class: 'tc-pill-text' });
        txt.textContent = cutText(s.name || '子代理', 6);
        pg.append(txt);
        setSvgTip(pg, `子代理「${s.name || ''}」\n任务：${cutText(s.task || '', 300)}`);
        if (s.onDelete) {
          const x2 = svg('g', { class: 'tc-pill-del', transform: `translate(${pw - 18},${PILL_H / 2})` });
          x2.append(svg('circle', { r: 8 }));
          const xt = svg('text', { y: 3.5, 'text-anchor': 'middle' });
          xt.textContent = '✕';
          x2.append(xt);
          x2.addEventListener('pointerdown', ev => ev.stopPropagation());
          x2.addEventListener('click', ev => { ev.stopPropagation(); s.onDelete(s); });
          pg.append(x2);
        }
        pg.addEventListener('pointerdown', ev => ev.stopPropagation());
        pg.addEventListener('click', ev => { ev.stopPropagation(); s.onOpen?.(s); });
        g.append(pg);
      });
    }

    return g;
  }

  /**
   * 渲染与团队协作完全一致的底部居中工具栏内部结构。
   */
  function buildToolbarDom(toolbarEl, { searchPlaceholder = '找节点或任务  /', searchTitle = '搜索节点或任务（快捷键 /）：不匹配的节点变淡，回车定位下一个，Esc 清空', primaryButton = null } = {}) {
    toolbarEl.classList.add('cv-zoombar');
    toolbarEl.setAttribute('role', 'toolbar');
    toolbarEl.replaceChildren();

    const findWrap = el('div', null, 'cv-tgroup cv-findwrap');
    findWrap.setAttribute('role', 'search');
    const searchInput = el('input', null, 'cv-tsearch');
    searchInput.type = 'search';
    searchInput.placeholder = searchPlaceholder;
    searchInput.title = searchTitle;
    searchInput.setAttribute('aria-label', searchPlaceholder);
    searchInput.autocomplete = 'off';
    searchInput.spellcheck = false;
    findWrap.append(searchInput);

    const mkBtn = (tbKey, title, labelText, cls) => {
      const b = el('button', null, cls || '');
      b.type = 'button';
      b.dataset.tb = tbKey;
      b.title = title;
      b.setAttribute('aria-label', labelText || title);
      const ic = el('span', null, 'cv-ic');
      ic.setAttribute('aria-hidden', 'true');
      b.append(ic);
      if (labelText) b.append(el('span', labelText, 'cv-lbl'));
      return b;
    };

    const zoomGroup = el('div', null, 'cv-tgroup');
    zoomGroup.setAttribute('role', 'group');
    zoomGroup.setAttribute('aria-label', '缩放');
    const zoomOut = mkBtn('zoom-out', '缩小（也可以用鼠标滚轮）');
    const zoomPct = el('button', '100%', 'cv-zoom-pct');
    zoomPct.type = 'button';
    zoomPct.title = '当前缩放比例，点一下恢复 100%';
    zoomPct.setAttribute('aria-label', '恢复 100%');
    const zoomIn = mkBtn('zoom-in', '放大（也可以用鼠标滚轮）');
    const fitBtn = mkBtn('fit', '适应窗口（快捷键 .）', '适应');
    zoomGroup.append(zoomOut, zoomPct, zoomIn, fitBtn);

    const arrangeGroup = el('div', null, 'cv-tgroup');
    arrangeGroup.setAttribute('role', 'group');
    arrangeGroup.setAttribute('aria-label', '排布');
    const autoBtn = mkBtn('autolayout', '自动排列：按上下级关系排布节点', '自动排列');
    const focusBtn = mkBtn('focus', '居中：把选中的节点移到画布中央', '居中');
    arrangeGroup.append(autoBtn, focusBtn);

    const assetGroup = el('div', null, 'cv-tgroup');
    assetGroup.setAttribute('role', 'group');
    assetGroup.setAttribute('aria-label', '素材工作台');
    const importAssetBtn = el('button', '+ 素材', 'cv-tbtn-asset');
    importAssetBtn.type = 'button';
    importAssetBtn.title = '导入本地图片/音频/视频为画布素材节点（也可直接拖入画布），连线即可替换游戏/网页素材';
    assetGroup.append(importAssetBtn);

    toolbarEl.append(findWrap, el('span', null, 'cv-sep'), zoomGroup, el('span', null, 'cv-sep'), arrangeGroup, el('span', null, 'cv-sep'), assetGroup);
    let actionBtn = null;
    if (primaryButton && primaryButton.label) {
      const actGroup = el('div', null, 'cv-tgroup');
      actionBtn = el('button', primaryButton.label, 'cv-tbtn-primary');
      actionBtn.type = 'button';
      if (primaryButton.title) actionBtn.title = primaryButton.title;
      actionBtn.onclick = ev => primaryButton.onClick?.(actionBtn, ev);
      actGroup.append(actionBtn);
      toolbarEl.append(el('span', null, 'cv-sep'), actGroup);
    }
    return { searchInput, zoomOut, zoomPct, zoomIn, fitBtn, autoBtn, focusBtn, importAssetBtn, actionBtn };
  }

  /**
   * 渲染左上角状态筛选胶囊（.cv-chips）。
   */
  function renderStatusChips(chipsEl, items, activeKey, onSelect) {
    if (!chipsEl) return;
    const total = items.find(x => x.key === 'all')?.count || 0;
    chipsEl.hidden = total === 0 && items.every(x => !x.count);
    if (chipsEl.hidden) {
      chipsEl.replaceChildren();
      return;
    }
    chipsEl.replaceChildren();
    for (const item of items) {
      if (item.key !== 'all' && !item.count && activeKey !== item.key) continue;
      const b = el('button', `${item.label} ${item.count}`, 'cv-chip' + (item.tone ? ' ' + item.tone : ''));
      b.type = 'button';
      if (item.title) b.title = item.title;
      b.setAttribute('aria-pressed', String(activeKey === item.key));
      b.onclick = () => onSelect(activeKey === item.key ? 'all' : item.key);
      chipsEl.append(b);
    }
  }

  /**
   * 创建共享的精简节点设置表单（与新版成员内部设置保持一致：人设、职责与提示词、模型思考配置、仅只读模式）。
   */
  function createCustomEditor(node, {
    personaLibrary = [],
    defaultPersonaLabel = '跟随默认人设',
    effectiveModel = null,
    showReadOnly = false,
    readOnlyLockedReason = '',
    onModelConfig = null,
    onError = null
  } = {}) {
    const root = el('div', null, 'tc-cust');
    const field = (parent, label, input, key) => {
      const l = el('label', null, 'tc-field');
      l.append(el('span', label), input);
      input.dataset.k = key;
      parent.append(l);
      return input;
    };
    const area = (ph, val, rows = 3) => {
      const t = el('textarea');
      t.rows = rows;
      t.placeholder = ph;
      t.value = val || '';
      t.spellcheck = false;
      return t;
    };

    const pSel = el('select');
    pSel.append(new Option(defaultPersonaLabel, ''), new Option('无（不加人设）', '__none__'));
    for (const p of personaLibrary) pSel.append(new Option(p.name, p.id));
    pSel.value = node?.personaId === '__none__'
      ? '__none__'
      : personaLibrary.some(p => p.id === node?.personaId) ? node.personaId : '';
    field(root, '人设', pSel, 'personaId');

    const mergedPrompt = [node?.goal, node?.backstory].map(s => String(s || '').trim()).filter(Boolean).join('\n\n');
    const back = field(root, '职责与提示词', area('补充职责边界、技术偏好、验收标准或注意事项', mergedPrompt, 4), 'backstory');

    let mcfg = { ...(node?.modelConfig || (node?.reasoningEffort ? { reasoningEffort: node.reasoningEffort } : {})) };
    let mcfgSummary = typeof node?.modelConfigSummary === 'string' ? node.modelConfigSummary : '';
    const curModelRef = effectiveModel || node?.model || null;

    const cfgBtn = el('button', '默认', 'tc-mpick-btn');
    cfgBtn.type = 'button';
    const cfgRow = field(root, '思考与额外配置', cfgBtn, 'modelConfig').closest('.tc-field');
    const paintCfg = info => {
      if (!info || info.visible === false) {
        if (cfgRow) cfgRow.style.display = 'none';
        return;
      }
      if (cfgRow) cfgRow.style.display = '';
      cfgBtn.textContent = String(info.summary || info.label || '默认');
    };
    if (curModelRef?.vendor && curModelRef?.id && curModelRef.vendor !== 'allde-follow-chat' && !String(curModelRef.id).startsWith('oc-duty:') && typeof onModelConfig === 'function') {
      cfgBtn.textContent = mcfgSummary || (mcfg.reasoningEffort ? (EFFORT_LABEL[mcfg.reasoningEffort] || mcfg.reasoningEffort) : '默认');
      onModelConfig(null, curModelRef, mcfg, 'inspect').then(info => {
        if (!cfgBtn.isConnected || !info) return;
        if (info.config && typeof info.config === 'object') mcfg = { ...info.config };
        if (Object.keys(mcfg).length && info.summary) mcfgSummary = String(info.summary);
        paintCfg(info);
      }).catch(() => {});
      cfgBtn.onclick = async ev => {
        ev.preventDefault();
        try {
          const info = await onModelConfig(cfgBtn, curModelRef, mcfg, 'pick');
          if (!cfgBtn.isConnected || !info) return;
          mcfg = info.config && typeof info.config === 'object' ? { ...info.config } : {};
          mcfgSummary = Object.keys(mcfg).length ? String(info.summary || info.label || '') : '';
          paintCfg(info);
        } catch (err) {
          onError?.(String(err?.message || err));
        }
      };
    } else if (cfgRow) {
      cfgRow.style.display = 'none';
    }

    const curAllowedTools = nodeAllowedTools(node);
    const initRo = Boolean(node?.readOnly || readOnlyLockedReason || (Array.isArray(curAllowedTools) && !curAllowedTools.includes('write') && !curAllowedTools.includes('command')));
    const roLabel = el('label', null, 'tc-check tc-readonly-row');
    const roCopy = el('span', null, 'tc-readonly-copy');
    roCopy.append(
      el('strong', '仅只读模式'),
      el('small', readOnlyLockedReason || '仅允许阅读代码、分析与规划，禁止修改文件或运行终端命令')
    );
    const roBox = el('input', null, 'wk-switch');
    roBox.type = 'checkbox';
    roBox.setAttribute('role', 'switch');
    roBox.checked = initRo;
    if (readOnlyLockedReason) roBox.disabled = true;
    roLabel.append(roCopy, roBox);
    root.append(roLabel);

    return {
      root,
      read() {
        const ro = roBox.checked;
        const mc = mcfg && typeof mcfg === 'object'
          ? Object.fromEntries(Object.entries(mcfg).filter(([k, v]) => k && v !== '' && v != null))
          : {};
        const out = {
          personaId: pSel.value || null,
          goal: null,
          backstory: back.value.trim() || null,
          readOnly: ro,
          writeScope: null,
          reasoningEffort: null,
          temperature: null,
          maxOutputTokens: null,
          fallbackModel: null,
          modelConfig: Object.keys(mc).length ? mc : null,
          modelConfigSummary: Object.keys(mc).length ? (mcfgSummary || null) : null
        };
        return out;
      }
    };
  }

  /**
   * 创建完整的交互式统一画布实例（包含 SVG 点阵、节点、接口节点、连线、中继点、分组、左上筛选、左下小地图、底部工具栏、右键菜单、双击搜索、更多设置弹窗）。
   */
  function createGraphStage(adapter) {
    const stageEl = adapter.stageEl;
    stageEl.replaceChildren();

    const chipsEl = el('div', null, 'cv-chips');
    chipsEl.hidden = true;

    const svgEl = svg('svg', {
      class: 'tc-canvas',
      role: 'img',
      'aria-label': adapter.ariaLabel || '节点画布'
    });
    const gridId = 'uc-grid-' + Math.random().toString(36).slice(2, 8);
    const defs = svg('defs');
    const pat = svg('pattern', { id: gridId, width: GRID, height: GRID, patternUnits: 'userSpaceOnUse' });
    pat.append(svg('circle', { cx: 1, cy: 1, r: 1, class: 'tc-grid-dot' }));
    defs.append(pat);
    const bgRect = svg('rect', { width: '100%', height: '100%', fill: `url(#${gridId})` });
    const worldG = svg('g', { class: 'tc-world' });
    const groupsG = svg('g', { class: 'tc-groups' });
    const edgesG = svg('g', { class: 'tc-edges' });
    const flowsG = svg('g', { class: 'tc-flows', 'aria-hidden': 'true' });
    const feedsG = svg('g', { class: 'tc-feeds' });
    const nodesG = svg('g', { class: 'tc-nodes' });
    const pnodesG = svg('g', { class: 'tc-pnodes' });
    const vlinksG = svg('g', { class: 'tc-vlinks' });
    worldG.append(groupsG, edgesG, flowsG, feedsG, vlinksG, nodesG, pnodesG);
    svgEl.append(defs, bgRect, worldG);

    const wLayer = el('div', null, 'tc-wlayer');

    const minimapEl = el('div', null, 'tc-minimap');
    minimapEl.title = '小地图：点击或拖动快速定位';
    minimapEl.setAttribute('aria-label', '小地图');
    minimapEl.hidden = true;
    const miniSvg = svg('svg', { width: MINI_W, height: MINI_H });
    const miniNodesG = svg('g');
    const miniViewRect = svg('rect', { class: 'tc-mini-view' });
    miniSvg.append(miniNodesG, miniViewRect);
    minimapEl.append(miniSvg);

    const toolbarEl = el('div', null, 'cv-zoombar');
    const tb = buildToolbarDom(toolbarEl, {
      searchPlaceholder: adapter.searchPlaceholder || '找节点或任务  /',
      primaryButton: adapter.primaryToolbarButton || null
    });

    stageEl.append(chipsEl, svgEl, wLayer, toolbarEl, minimapEl);

    let view = { x: 0, y: 0, k: 1 };
    let selection = new Set();
    let selectedEdge = null;
    let selectedFeed = null;
    let gSel = null;
    let gLocal = {};
    let gDrag = null;
    let gClip = null;
    let localPos = {};
    let viaLocal = {};
    let viaDrag = null;
    let drag = null;
    let pDrag = null;
    let pResize = null;
    let pSizeLocal = {};
    let pan = null;
    let marquee = null;
    let wire = null;
    let fwire = null;
    let spaceDown = false;
    let statusFilter = 'all';
    let searchQuery = '';
    let searchHitIdx = -1;
    let lastClientPt = null;
    let cachedSvgRect = null;
    let cachedSvgRectAt = 0;
    let minimapRaf = 0;
    const rafSched = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : fn => { fn(); return 0; };
    const rafCancel = typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : () => {};
    let titleClick = { id: null, at: 0 };
    let bodyClick = { id: null, at: 0 };
    let menuEl = null;
    let searchEl = null;
    let searchState = null;
    let wPop = null;
    let inlineEdit = null;
    let morePanel = null;
    let miniMap = null;
    let miniFrozen = null;
    let viewAnim = null;
    let deferredDraw = false;
    const hist = { undo: [], redo: [] };
    let replaying = false;

    const visualMgr = createVisualCardsManager(wLayer, {
      getHost: () => adapter.getRichHost?.() || null,
      getView: () => view,
      getConnectLayer: () => vlinksG,
      stageEl,
      toast: (msg, isErr) => adapter.toast?.(msg, isErr),
      record: (label, u, r) => record(label, u, r),
      showMenu: (cx, cy, items) => showMenu(cx, cy, items),
      onSelectCard: () => { if (selection.size) { selection.clear(); adapter.onSelectionChange?.([]); draw(); } },
      onLayoutChange: () => scheduleMinimap()
    });
    const askDockMgr = createNodeAskDockManager(wLayer);
    if (tb.importAssetBtn) {
      tb.importAssetBtn.onclick = () => visualMgr.pickAndImportAssets?.();
    }

    const motionOK = () => !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

    function record(label, undoFn, redoFn) {
      if (replaying) return;
      hist.undo.push({ label, undo: undoFn, redo: redoFn });
      if (hist.undo.length > 80) hist.undo.shift();
      hist.redo.length = 0;
    }

    async function undoStep(back) {
      const from = back ? hist.undo : hist.redo;
      const op = from.pop();
      if (!op) return;
      replaying = true;
      try {
        await (back ? op.undo : op.redo)();
        (back ? hist.redo : hist.undo).push(op);
      } catch (err) {
        adapter.toast?.(err.message || String(err), true);
      } finally {
        replaying = false;
      }
      draw();
    }

    const pstate = () => adapter.getPorts?.() || {
      providers: {}, feeds: [], board: {}, events: [], ports: {},
      catalog: { ports: {}, order: [], providers: {}, outputs: {} }
    };
    const pcat = () => pstate().catalog || { ports: {}, order: [], providers: {}, outputs: {} };
    const providersOf = () => pstate().providers || {};
    const feedsOf = () => pstate().feeds || [];
    const groupsOf = () => (adapter.getGroups?.() || []).map(g => (gLocal[g.id] ? { ...g, ...gLocal[g.id] } : g));
    const isCollapsed = id => (adapter.getCollapsed?.() || []).includes(id);
    const isBypassed = id => Boolean(providersOf()[id]?.bypass);
    const isNoteProvider = p => p?.type === 'note';
    const noteColorOf = p => (typeof p?.config?.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(p.config.color) ? p.config.color : NOTE_COLORS[0][1]);
    const providerColorOf = p => (isNoteProvider(p) ? noteColorOf(p) : (PORT_COLORS[pcat().providers?.[p?.type]?.port] || '#888'));
    const pWidth = (id, p) => {
      if (!isNoteProvider(p)) return PW;
      const loc = pSizeLocal[id];
      const w = Number(loc?.w ?? p?.config?.w);
      return Number.isFinite(w) ? Math.max(NOTE_MIN_W, Math.min(NOTE_MAX_W, Math.round(w))) : NOTE_DEFAULT_W;
    };

    const baseKeyOf = k => String(k || '').split('~')[0];
    const resolveFeedNodeKey = (rawKey, posMap) => {
      if (!rawKey) return null;
      if (posMap[rawKey]) return rawKey;
      const bk = baseKeyOf(rawKey);
      return Object.keys(posMap).find(k => baseKeyOf(k) === bk) || null;
    };
    const feedMatchesTarget = (f, id, posMap) => f.to === id || (!posMap[f.to] && resolveFeedNodeKey(f.to, posMap) === id);

    function portRowsFor(id) {
      const order = pcat().order || [];
      const saved = adapter.getPositions?.() || {};
      const nodeIds = new Set((adapter.getNodes() || []).map(n => n.id));
      const hasExact = k => Boolean(localPos[k] || saved[k] || nodeIds.has(k));
      const firstMatch = bk => (adapter.getNodes() || []).find(n => (n.baseId || baseKeyOf(n.id)) === bk)?.id;
      const have = new Set(feedsOf().filter(f => f.to === id || (!hasExact(f.to) && firstMatch(baseKeyOf(f.to)) === id)).map(f => f.port));
      return order.filter(p => have.has(p));
    }
    const portRowsH = id => {
      const n = portRowsFor(id).length;
      return n ? n * PROW + 6 : 0;
    };
    function nodeHeight(id) {
      if (isCollapsed(id)) return TITLE_H;
      const subs = adapter.getNodeSubagents?.(id) || [];
      return (subs.length ? NODE_H + 10 + Math.ceil(subs.length / 2) * (PILL_H + PILL_GAP) : NODE_H) + portRowsH(id);
    }
    const rowY = (id, port) => {
      const i = portRowsFor(id).indexOf(port);
      if (i < 0) return null;
      return isCollapsed(id) ? TITLE_H / 2 : NODE_H + 2 + i * PROW + PROW / 2;
    };

    function pWidgets(id, p) {
      const c = p.config || {};
      const cat = adapter.getMemberCatalog?.() || { tools: [], mcpServers: [], confirm: [], efforts: [] };
      const L = [];
      switch (p.type) {
        case 'model': {
          const mName = c.model ? (c.model.name || c.model.id) : '';
          L.push({ key: 'model', label: '模型', kind: 'combo', value: mName || '（选一个模型）', empty: !c.model });
          if (c.model && c.model.vendor && c.model.vendor !== 'allde-follow-chat') {
            const ms = c.modelConfigSummary || (c.reasoningEffort ? (EFFORT_LABEL[c.reasoningEffort] || c.reasoningEffort) : '');
            L.push({ key: 'modelConfig', label: '思考与配置', kind: 'combo', value: ms || '默认', empty: !ms });
          }
          L.push({ key: 'fallbackModel', label: '备用模型', kind: 'combo', value: c.fallbackModel ? (c.fallbackModel.name || c.fallbackModel.id) : '无', empty: !c.fallbackModel });
          break;
        }
        case 'persona':
          L.push(
            { key: 'goal', label: '目标', kind: 'area', rows: 3, value: c.goal || '', ph: '交付物与验收标准' },
            { key: 'backstory', label: '背景 / 专长', kind: 'area', rows: 3, value: c.backstory || '', ph: '技术栈、风格、禁忌' }
          );
          break;
        case 'perm':
          L.push(
            { key: 'writeScope', label: '可写范围', kind: 'area', rows: 2, list: true, value: (c.writeScope || []).join('\n'), ph: '整个项目（每行一个路径）' }
          );
          break;
        case 'tools': {
          const ro = c.readOnly === true || (c.readOnly == null && Array.isArray(c.tools) && !c.tools.includes('write') && !c.tools.includes('command'));
          L.push({
            key: 'readOnly',
            label: '模式',
            kind: 'combo',
            value: ro ? '仅只读' : '正常读写',
            empty: !ro
          });
          break;
        }
        case 'workspace':
          L.push({ key: 'dir', label: '目录', kind: 'text', value: c.dir && c.dir !== '.' ? c.dir : '', ph: '项目根目录' });
          break;
        case 'doc':
          L.push(
            { key: 'text', label: '内容', kind: 'area', rows: 4, max: 8000, value: c.text || '', ph: '接口约定、需求说明、示例…' },
            { key: 'paths', label: '文件', kind: 'area', rows: 2, list: true, value: (c.paths || []).join('\n'), ph: 'docs/api.md（每行一个）' }
          );
          break;
        case 'rules':
          L.push({ key: 'text', label: '规范', kind: 'area', rows: 4, value: c.text || '', ph: '代码风格、检查要求、交付格式…' });
          break;
        case 'board': {
          const es = pstate().board?.[id] || [];
          L.push(
            { key: 'topic', label: '主题', kind: 'text', value: c.topic || '', ph: '这块看板记什么（可选）' },
            { key: '_log', kind: 'log', rows: 3, entries: es.slice(-3).reverse(), total: es.length }
          );
          break;
        }
      }
      for (const w of L) {
        w.h = w.kind === 'area' ? 16 + w.rows * 14 + 6 : w.kind === 'log' ? 14 + Math.max(1, w.rows) * 15 : PW_ROW - 4;
      }
      return L;
    }

    function pHeight(id, p) {
      if (isCollapsed(id)) return 24;
      if (isNoteProvider(p)) {
        const loc = pSizeLocal[id];
        const h = Number(loc?.h ?? p?.config?.h);
        return Number.isFinite(h) ? Math.max(NOTE_MIN_H, Math.min(NOTE_MAX_H, Math.round(h))) : NOTE_DEFAULT_H;
      }
      let y = PW_TOP;
      for (const w of pWidgets(id, p)) y += w.h + PW_GAP;
      return Math.max(PH, y + 4);
    }

    function computeAutoLayout(nodes, edges) {
      const manageEdges = (edges || []).filter(e => e.type === 'manage');
      const ids = nodes.map(n => n.id);
      const idSet = new Set(ids);
      const children = {};
      const hasParent = new Set();
      for (const e of manageEdges) {
        if (idSet.has(e.from) && idSet.has(e.to) && e.from !== e.to) {
          (children[e.from] ||= []).push(e.to);
          hasParent.add(e.to);
        }
      }
      const level = {};
      const visit = (id, d, stack = new Set()) => {
        if (stack.has(id)) return;
        if (level[id] !== undefined && level[id] >= d) return;
        level[id] = d;
        stack.add(id);
        for (const c of children[id] || []) visit(c, d + 1, stack);
        stack.delete(id);
      };
      const roots = nodes.filter(n => !hasParent.has(n.id));
      for (const r of (roots.length ? roots : nodes.slice(0, 1))) visit(r.id, 0);
      let maxLv = Math.max(-1, ...Object.values(level));
      for (const n of nodes) {
        if (level[n.id] === undefined) level[n.id] = ++maxLv;
      }
      const rows = {};
      for (const n of nodes) (rows[level[n.id]] ||= []).push(n.id);
      const cols = Object.keys(rows).map(Number).sort((a, b) => a - b);
      const colH = lv => rows[lv].reduce((s, id) => s + nodeHeight(id), 0) + Math.max(0, rows[lv].length - 1) * ROW_GAP;
      const tallest = Math.max(0, ...cols.map(colH));
      const pos = {};
      cols.forEach((lv, ci) => {
        let y = PAD_Y + (tallest - colH(lv)) / 2;
        for (const id of rows[lv]) {
          pos[id] = { x: Math.round(PAD_X + ci * (NODE_W + COL_GAP)), y: Math.round(y) };
          y += nodeHeight(id) + ROW_GAP;
        }
      });
      return pos;
    }

    function positionsOf() {
      const nodes = adapter.getNodes() || [];
      const saved = adapter.getPositions?.() || {};
      const auto = computeAutoLayout(nodes, adapter.getEdges?.() || []);
      const out = {};
      const placed = [];
      for (const n of nodes) {
        const p = localPos[n.id] || saved[n.id];
        if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
          out[n.id] = { x: p.x, y: p.y, h: nodeHeight(n.id), c: isCollapsed(n.id) };
          placed.push(out[n.id]);
        }
      }
      for (const n of nodes) {
        if (out[n.id]) continue;
        const base = auto[n.id] || { x: PAD_X, y: PAD_Y };
        let px = base.x;
        let py = base.y;
        const h = nodeHeight(n.id);
        while (placed.some(q => Math.abs(q.x - px) < NODE_W + 12 && Math.abs(q.y - py) < h + 12)) {
          py += h + ROW_GAP;
        }
        out[n.id] = { x: px, y: py, h, c: isCollapsed(n.id) };
        placed.push(out[n.id]);
      }
      return out;
    }

    function providerPosOf() {
      const out = {};
      for (const [id, p] of Object.entries(providersOf())) {
        const l = localPos[id];
        out[id] = { x: l ? l.x : (p.x || 0), y: l ? l.y : (p.y || 0), w: pWidth(id, p), h: pHeight(id, p) };
      }
      return out;
    }

    function allNodeRects() {
      const out = {};
      for (const [id, p] of Object.entries(positionsOf())) out[id] = { x: p.x, y: p.y, w: NODE_W, h: p.h };
      for (const [id, p] of Object.entries(providerPosOf())) out[id] = { x: p.x, y: p.y, w: p.w || PW, h: p.h };
      return out;
    }

    function getSvgRect(force = false) {
      const now = Date.now();
      if (!force && cachedSvgRect && now - cachedSvgRectAt < 120) return cachedSvgRect;
      cachedSvgRect = svgEl.getBoundingClientRect();
      cachedSvgRectAt = now;
      return cachedSvgRect;
    }

    function scheduleMinimap() {
      if (minimapRaf) return;
      minimapRaf = rafSched(() => {
        minimapRaf = 0;
        renderMinimap();
      });
    }

    function applyView(fast = false) {
      worldG.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);
      pat.setAttribute('patternTransform', `translate(${view.x},${view.y}) scale(${view.k})`);
      wLayer.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`;
      tb.zoomPct.textContent = Math.round(view.k * 100) + '%';
      if (fast) scheduleMinimap();
      else renderMinimap();
      if (morePanel) placeMorePanel();
    }

    function toWorld(cx, cy) {
      const r = getSvgRect();
      return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k };
    }

    function getLastWorldPt() {
      return lastClientPt ? toWorld(lastClientPt.x, lastClientPt.y) : null;
    }

    function animView(fn, ms = 90) {
      if (viewAnim) viewAnim.finish();
      const W = stageEl.clientWidth;
      const H = stageEl.clientHeight;
      const from = { ...view };
      fn();
      const to = { ...view };
      if (!motionOK() || !W || !H || (Math.abs(from.k - to.k) < 1e-4 && Math.abs(from.x - to.x) < 0.5 && Math.abs(from.y - to.y) < 0.5)) return;
      const c0 = { x: (W / 2 - from.x) / from.k, y: (H / 2 - from.y) / from.k };
      const c1 = { x: (W / 2 - to.x) / to.k, y: (H / 2 - to.y) / to.k };
      const t0 = performance.now();
      let done = false;
      let raf = 0;
      const set = t => {
        const e = 1 - Math.pow(1 - t, 3);
        const k = from.k * Math.pow(to.k / from.k, e);
        const cx = c0.x + (c1.x - c0.x) * e;
        const cy = c0.y + (c1.y - c0.y) * e;
        view = { x: W / 2 - cx * k, y: H / 2 - cy * k, k };
        applyView();
      };
      const end = snap => {
        if (done) return;
        done = true;
        cancelAnimationFrame(raf);
        if (snap) { view = to; applyView(); }
        if (viewAnim === ctrl) viewAnim = null;
      };
      const ctrl = { finish: () => end(true), stop: () => end(false) };
      viewAnim = ctrl;
      const step = () => {
        if (done) return;
        const t = (performance.now() - t0) / ms;
        if (t >= 1) { end(true); return; }
        set(t);
        raf = requestAnimationFrame(step);
      };
      set(0);
      raf = requestAnimationFrame(step);
    }

    function zoomAt(k, cx, cy, fast = false) {
      const clamped = Math.min(3, Math.max(0.1, k));
      const r = getSvgRect();
      const px = cx - r.left;
      const py = cy - r.top;
      view = {
        x: px - (px - view.x) * clamped / view.k,
        y: py - (py - view.y) * clamped / view.k,
        k: clamped
      };
      applyView(fast);
      adapter.onViewChange?.({ ...view });
    }

    function fitView() {
      const rects = Object.values(allNodeRects());
      const w = stageEl.clientWidth || 800;
      const h = stageEl.clientHeight || 500;
      const topPad = chipsEl.hidden ? 36 : 56;
      const bottomPad = 56;
      if (!rects.length) {
        view = { x: 0, y: 0, k: 1 };
        applyView();
        adapter.onViewChange?.({ ...view });
        return;
      }
      const minX = Math.min(...rects.map(r => r.x));
      const minY = Math.min(...rects.map(r => r.y)) - (groupsOf().length ? 32 : 0);
      const maxX = Math.max(...rects.map(r => r.x + r.w));
      const maxY = Math.max(...rects.map(r => r.y + r.h));
      const bw = Math.max(1, maxX - minX);
      const bh = Math.max(1, maxY - minY);
      const k = Math.min(1, Math.max(0.2, Math.min((w - 80) / bw, (h - topPad - bottomPad) / bh)));
      view = {
        k,
        x: (w - bw * k) / 2 - minX * k,
        y: topPad + (h - topPad - bottomPad - bh * k) / 2 - minY * k
      };
      applyView();
      adapter.onViewChange?.({ ...view });
    }

    function centerSelection() {
      const rects = allNodeRects();
      const selRects = [...selection].map(id => rects[id]).filter(Boolean);
      const targets = selRects.length ? selRects : Object.values(rects);
      if (!targets.length) return;
      const cx = (Math.min(...targets.map(r => r.x)) + Math.max(...targets.map(r => r.x + r.w))) / 2;
      const cy = (Math.min(...targets.map(r => r.y)) + Math.max(...targets.map(r => r.y + r.h))) / 2;
      view = {
        ...view,
        x: (stageEl.clientWidth || 800) / 2 - cx * view.k,
        y: (stageEl.clientHeight || 500) / 2 - cy * view.k
      };
      applyView();
      adapter.onViewChange?.({ ...view });
    }

    function renderMinimap() {
      const minimapToneOf = nd => {
        if (!nd) return 'idle';
        if (nd.enabled === false) return 'disabled';
        if (nd.askBanner || nd.tone === 'ask') return 'ask';
        if (nd.tone === 'error') return 'error';
        if (nd.tone === 'running' || nd.working || nd.speaking) return 'running';
        if (nd.tone === 'done') return 'done';
        if (nd.tone === 'queued' || nd.pending) return 'queued';
        return 'idle';
      };
      const pos = positionsOf();
      const ppos = providerPosOf();
      const items = Object.entries(pos);
      const provs = Object.entries(ppos);
      const cGroups = (groupsOf() || []).filter(g => g && g.w > 0 && g.h > 0);
      const vis = visualMgr.getMinimapItems?.() || { cards: [], groups: [] };
      const visCards = Array.isArray(vis.cards) ? vis.cards : [];
      const visGroups = Array.isArray(vis.groups) ? vis.groups : [];
      const totalCount = items.length + provs.length + visCards.length + cGroups.length + visGroups.length;
      minimapEl.hidden = totalCount < 1;
      if (minimapEl.hidden) return;
      const provMap = providersOf() || {};
      const r = getSvgRect();
      const vw = {
        x: -view.x / view.k,
        y: -view.y / view.k,
        w: (r.width || 800) / view.k,
        h: (r.height || 500) / view.k
      };
      const all = [
        ...items.map(([, p]) => ({ x: p.x, y: p.y, w: NODE_W, h: p.h })),
        ...provs.map(([, p]) => ({ x: p.x, y: p.y, w: p.w || PW, h: p.h })),
        ...visCards.map(c => ({ x: c.x, y: c.y, w: c.w, h: c.h })),
        ...cGroups.map(g => ({ x: g.x, y: g.y, w: g.w, h: g.h })),
        ...visGroups.map(g => ({ x: g.x, y: g.y, w: g.w, h: g.h }))
      ];
      let x1, y1, k, ox, oy;
      if (miniFrozen) {
        ({ x1, y1, k, ox, oy } = miniFrozen);
      } else {
        // 锚定画布内容包围盒（留出呼吸边距），避免把当前视口 vw 并入包围盒导致蓝框贴死边缘、拖动画布时蓝框不动
        const cx1 = Math.min(...all.map(p => p.x));
        const cy1 = Math.min(...all.map(p => p.y));
        const cx2 = Math.max(...all.map(p => p.x + p.w));
        const cy2 = Math.max(...all.map(p => p.y + p.h));
        const cw = Math.max(240, cx2 - cx1);
        const ch = Math.max(160, cy2 - cy1);
        const padX = Math.max(180, cw * 0.3);
        const padY = Math.max(140, ch * 0.3);
        x1 = cx1 - padX;
        y1 = cy1 - padY;
        let x2 = cx2 + padX;
        let y2 = cy2 + padY;
        // 仅当视口完全拖出内容区时才适度扩展，保证能看清当前位置并点回内容区
        if (vw.x + vw.w < x1 || vw.x > x2 || vw.y + vw.h < y1 || vw.y > y2) {
          x1 = Math.min(x1, vw.x - 60);
          y1 = Math.min(y1, vw.y - 60);
          x2 = Math.max(x2, vw.x + vw.w + 60);
          y2 = Math.max(y2, vw.y + vw.h + 60);
        }
        k = Math.min(MINI_W / Math.max(1, x2 - x1), MINI_H / Math.max(1, y2 - y1));
        ox = (MINI_W - (x2 - x1) * k) / 2;
        oy = (MINI_H - (y2 - y1) * k) / 2;
        miniMap = { x1, y1, k, ox, oy };
      }
      const existingRects = miniNodesG.children;
      let rectIdx = 0;
      const acquireRect = () => {
        if (rectIdx < existingRects.length) return existingRects[rectIdx++];
        const created = svg('rect', { rx: 1.5 });
        miniNodesG.append(created);
        rectIdx++;
        return created;
      };
      const resetRect = (rect, rx) => {
        rect.setAttribute('rx', rx);
        rect.removeAttribute('data-tone');
        rect.removeAttribute('data-kind');
        rect.style.fill = '';
        rect.style.stroke = '';
        rect.style.removeProperty('--mini-c');
      };
      // 1. 分组框（底层虚线淡底）
      for (const g of [...cGroups, ...visGroups]) {
        const rect = acquireRect();
        resetRect(rect, 2);
        rect.setAttribute('x', ox + (g.x - x1) * k);
        rect.setAttribute('y', oy + (g.y - y1) * k);
        rect.setAttribute('width', Math.max(4, g.w * k));
        rect.setAttribute('height', Math.max(3, g.h * k));
        rect.setAttribute('class', 'tc-mini-group');
        if (g.color) rect.style.setProperty('--mini-c', g.color);
      }
      // 2. 素材 / 可视化产物卡片（半透明淡底 + 虚线描边，按素材类别区分色相，与实心状态节点明显区分）
      for (const c of visCards) {
        const rect = acquireRect();
        resetRect(rect, 2);
        rect.setAttribute('x', ox + (c.x - x1) * k);
        rect.setAttribute('y', oy + (c.y - y1) * k);
        rect.setAttribute('width', Math.max(4, c.w * k));
        rect.setAttribute('height', Math.max(3, c.h * k));
        rect.setAttribute('class', 'tc-mini-asset' + (c.selected ? ' selected' : ''));
        rect.setAttribute('data-kind', c.kind || 'file');
      }
      // 3. 供给 / 便签卡片（点线边框 + 淡底，与工作流节点区分）
      for (const [id, p] of provs) {
        const prov = provMap[id];
        const rect = acquireRect();
        resetRect(rect, 1);
        rect.setAttribute('x', ox + (p.x - x1) * k);
        rect.setAttribute('y', oy + (p.y - y1) * k);
        rect.setAttribute('width', Math.max(3, (p.w || PW) * k));
        rect.setAttribute('height', Math.max(2, p.h * k));
        rect.setAttribute('class', 'tc-mini-provider' + (selection.has(id) ? ' selected' : ''));
        const pc = providerColorOf(prov);
        if (pc) rect.style.setProperty('--mini-c', pc);
      }
      // 4. 工作流 / 成员节点（顶层实心圆角块，严格按节点实际运行状态着色）
      const nodeById = new Map((adapter.getNodes() || []).map(n => [n.id, n]));
      for (const [id, p] of items) {
        const nd = nodeById.get(id);
        const rect = acquireRect();
        resetRect(rect, 1.5);
        rect.setAttribute('x', ox + (p.x - x1) * k);
        rect.setAttribute('y', oy + (p.y - y1) * k);
        rect.setAttribute('width', Math.max(3, NODE_W * k));
        rect.setAttribute('height', Math.max(2, p.h * k));
        rect.setAttribute('class', 'tc-mini-node' + (selection.has(id) ? ' selected' : ''));
        rect.setAttribute('data-tone', minimapToneOf(nd));
      }
      while (existingRects.length > rectIdx) {
        existingRects[existingRects.length - 1].remove();
      }
      miniViewRect.setAttribute('x', ox + (vw.x - x1) * k);
      miniViewRect.setAttribute('y', oy + (vw.y - y1) * k);
      miniViewRect.setAttribute('width', Math.max(4, vw.w * k));
      miniViewRect.setAttribute('height', Math.max(4, vw.h * k));
    }

    function miniGo(ev, fast = false) {
      const M = miniFrozen || miniMap;
      if (!M) return;
      const b = miniSvg.getBoundingClientRect();
      const wx = M.x1 + (ev.clientX - b.left - M.ox) / M.k;
      const wy = M.y1 + (ev.clientY - b.top - M.oy) / M.k;
      const r = getSvgRect();
      view = { ...view, x: r.width / 2 - wx * view.k, y: r.height / 2 - wy * view.k };
      applyView(fast);
      adapter.onViewChange?.({ ...view });
    }

    {
      let miniDragging = false;
      let miniMoveRaf = 0;
      let miniPendingEv = null;
      minimapEl.addEventListener('pointerdown', ev => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        ev.stopPropagation();
        miniDragging = true;
        minimapEl.setPointerCapture(ev.pointerId);
        miniFrozen = miniMap;
        miniGo(ev, true);
      });
      minimapEl.addEventListener('pointermove', ev => {
        if (!miniDragging) return;
        miniPendingEv = { clientX: ev.clientX, clientY: ev.clientY };
        if (!miniMoveRaf) {
          miniMoveRaf = rafSched(() => {
            miniMoveRaf = 0;
            const pev = miniPendingEv;
            miniPendingEv = null;
            if (miniDragging && pev) miniGo(pev, true);
          });
        }
      });
      const stopMini = () => {
        if (miniMoveRaf) { rafCancel(miniMoveRaf); miniMoveRaf = 0; }
        if (miniDragging && miniPendingEv) { miniGo(miniPendingEv, false); }
        miniPendingEv = null;
        miniDragging = false;
        miniFrozen = null;
        renderMinimap();
      };
      minimapEl.addEventListener('pointerup', stopMini);
      minimapEl.addEventListener('pointercancel', stopMini);
      minimapEl.addEventListener('wheel', ev => { ev.preventDefault(); ev.stopPropagation(); }, { passive: false });
    }

    // ---------------- Menus, Popovers, Inline Edits & More Settings ----------------
    function placePop(box, cx, cy) {
      const w = box.offsetWidth;
      const h = box.offsetHeight;
      box.style.left = Math.max(6, Math.min(cx, innerWidth - w - 6)) + 'px';
      box.style.top = Math.max(6, Math.min(cy, innerHeight - h - 6)) + 'px';
    }

    function closeInlineEdit(commit) {
      const cur = inlineEdit;
      if (!cur) return;
      inlineEdit = null;
      const val = cur.input.value;
      cur.box.remove();
      if (commit) cur.onDone?.(val);
    }

    function closeWidgetPop() {
      if (wPop) {
        wPop.box.remove();
        wPop = null;
      }
    }

    function closeMorePanel() {
      if (!morePanel) return;
      const id = morePanel.id;
      morePanel.box.remove();
      morePanel = null;
      nodesG.querySelector(`[data-id="${CSS.escape(id)}"] .tc-wmore`)?.classList.remove('open');
    }

    function placeMorePanel() {
      if (!morePanel) return;
      const box = morePanel.box;
      const nodeEl = nodesG.querySelector(`[data-id="${CSS.escape(morePanel.id)}"]`) || pnodesG.querySelector(`[data-pid="${CSS.escape(morePanel.id)}"]`);
      const r = nodeEl ? nodeEl.getBoundingClientRect() : { left: 80, right: 300, top: 80 };
      const w = box.offsetWidth || 356;
      const h = Math.min(560, innerHeight - 16);
      let left = r.right + 10;
      if (left + w > innerWidth - 8) left = Math.max(8, r.left - w - 10);
      box.style.left = Math.round(left) + 'px';
      box.style.maxHeight = h + 'px';
      box.style.top = Math.round(Math.max(8, Math.min(r.top, innerHeight - 8 - Math.min(h, box.offsetHeight || h)))) + 'px';
    }

    function closeMenus() {
      let closed = false;
      if (wPop) { closeWidgetPop(); closed = true; }
      if (menuEl) { menuEl.remove(); menuEl = null; closed = true; }
      if (searchEl) { searchEl.remove(); searchEl = null; searchState = null; closed = true; }
      return closed;
    }

    function menuItem(it) {
      const b = el('button', null, 'tc-cmenu-item' + (it.danger ? ' danger' : ''));
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.disabled = !!it.disabled;
      if (it.color) {
        const d = el('span', null, 'tc-cmenu-dot');
        d.style.background = it.color;
        b.append(d);
      }
      b.append(el('span', it.label, 'tc-cmenu-label'));
      if (it.key) b.append(el('span', it.key, 'tc-cmenu-key'));
      b.addEventListener('pointerdown', ev => ev.stopPropagation());
      if (it.run) {
        b.onclick = ev => {
          ev.stopPropagation();
          closeMenus();
          it.run();
        };
      }
      return b;
    }

    function openSubMenu(box, anchor, items) {
      if (box.querySelector('.tc-cmenu-sub')?.dataset.for === anchor.textContent) return;
      box.querySelector('.tc-cmenu-sub')?.remove();
      for (const x of box.querySelectorAll('.tc-cmenu-item.open')) x.classList.remove('open');
      anchor.classList.add('open');
      const sub = el('div', null, 'tc-cmenu tc-cmenu-sub');
      sub.dataset.for = anchor.textContent;
      sub.setAttribute('role', 'menu');
      for (const it of items) {
        if (it === '-') sub.append(el('div', null, 'tc-cmenu-sep'));
        else sub.append(menuItem(it));
      }
      if (!items.length) sub.append(el('div', '（空）', 'tc-cmenu-head'));
      box.append(sub);
      const r = anchor.getBoundingClientRect();
      const w = sub.offsetWidth;
      const h = sub.offsetHeight;
      let x = r.right + 2;
      if (x + w > innerWidth - 4) x = Math.max(4, r.left - w - 2);
      const y = Math.max(4, Math.min(r.top - 4, innerHeight - h - 4));
      sub.style.left = x + 'px';
      sub.style.top = y + 'px';
    }

    function showMenu(cx, cy, items) {
      closeMenus();
      const box = el('div', null, 'tc-cmenu');
      box.setAttribute('role', 'menu');
      for (const it of items) {
        if (!it) continue;
        if (it === '-') { box.append(el('div', null, 'tc-cmenu-sep')); continue; }
        if (it.head) { box.append(el('div', it.head, 'tc-cmenu-head')); continue; }
        const b = menuItem(it);
        if (it.sub) {
          b.classList.add('has-sub');
          b.setAttribute('aria-haspopup', 'menu');
          b.append(el('span', '▸', 'tc-cmenu-arrow'));
          const open = () => openSubMenu(box, b, it.sub());
          b.addEventListener('mouseenter', open);
          b.onclick = ev => { ev.stopPropagation(); open(); };
        } else {
          b.addEventListener('mouseenter', () => box.querySelector('.tc-cmenu-sub')?.remove());
        }
        box.append(b);
      }
      box.addEventListener('pointerdown', ev => ev.stopPropagation());
      box.addEventListener('contextmenu', ev => ev.preventDefault());
      document.body.append(box);
      menuEl = box;
      placePop(box, cx, cy);
      box.querySelector('.tc-cmenu-item:not(:disabled)')?.focus();
    }

    function openInlineWorldInput(x, y, w, h, value, { max = 40, cls = '', onDone }) {
      closeInlineEdit(true);
      closeWidgetPop();
      closeMenus();
      const box = el('div', null, ('tc-wedit tc-wedit-name ' + cls).trim());
      const input = el('input');
      input.type = 'text';
      input.value = value ?? '';
      input.maxLength = max;
      input.spellcheck = false;
      box.append(input);
      box.style.left = x + 'px';
      box.style.top = y + 'px';
      box.style.width = w + 'px';
      box.style.height = h + 'px';
      for (const evt of ['pointerdown', 'mousedown', 'dblclick', 'click', 'contextmenu', 'wheel']) {
        box.addEventListener(evt, ev => ev.stopPropagation());
      }
      input.addEventListener('keydown', ev => {
        ev.stopPropagation();
        if (ev.isComposing) return;
        if (ev.key === 'Escape') { ev.preventDefault(); closeInlineEdit(false); }
        else if (ev.key === 'Enter') { ev.preventDefault(); closeInlineEdit(true); }
      });
      input.addEventListener('keyup', ev => ev.stopPropagation());
      input.addEventListener('blur', () => { if (inlineEdit?.input === input) closeInlineEdit(true); });
      wLayer.append(box);
      inlineEdit = { input, box, onDone };
      input.focus();
      input.select();
    }

    function startNodeRename(id) {
      const node = (adapter.getNodes() || []).find(n => n.id === id);
      const pos = positionsOf()[id];
      if (!node || !pos || !adapter.canRenameNode?.(node)) return;
      openInlineWorldInput(pos.x + 22, pos.y + 3, NODE_W - 32, TITLE_H - 6, node.name, {
        max: 36,
        onDone: val => {
          const trimmed = val.trim();
          if (trimmed && trimmed !== node.name) adapter.onRenameNode?.(id, trimmed);
        }
      });
    }

    function startProviderRename(pid) {
      const prov = providersOf()[pid];
      const pos = providerPosOf()[pid];
      if (!prov || !pos) return;
      const w = pos.w || PW;
      openInlineWorldInput(pos.x + 8, pos.y + 3, w - 16, 18, prov.name, {
        max: 40,
        cls: 'tc-pedit',
        onDone: val => {
          const trimmed = val.trim();
          if (trimmed && trimmed !== prov.name) void saveProvider(pid, { name: trimmed }, isNoteProvider(prov) ? '重命名便签' : '重命名接口节点');
        }
      });
    }

    function openNodeMorePanel(id) {
      closeInlineEdit(true);
      closeWidgetPop();
      if (morePanel && morePanel.id === id) { closeMorePanel(); return; }
      closeMorePanel();
      closeMenus();
      const node = (adapter.getNodes() || []).find(n => n.id === id);
      if (!node || !adapter.onSaveNodeCustom) return;
      const rawNode = node.raw || node;
      const ed = createCustomEditor(rawNode, {
        catalog: adapter.getMemberCatalog?.(),
        personaLibrary: adapter.getPersonaLibrary?.() || [],
        defaultPersonaLabel: adapter.defaultPersonaLabel || '跟随默认人设',
        effectiveModel: node.effectiveModel || rawNode.model || null,
        showReadOnly: Boolean(adapter.showReadOnlyInMore),
        readOnlyLockedReason: adapter.getReadOnlyLockedReason?.(rawNode) || '',
        showMaxParallel: Boolean(adapter.showMaxParallelInMore),
        onPickModel: adapter.pickModelAt,
        onModelConfig: adapter.modelConfigAt,
        onError: msg => adapter.toast?.(msg, true)
      });

      const box = el('div', null, 'tc-morepanel tc-wedit');
      box.dataset.id = id;
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-label', '更多设置');
      const head = el('div', null, 'tc-morepanel-head');
      const closeBtn = el('button', '✕', 'tc-icon-btn');
      closeBtn.type = 'button';
      closeBtn.title = '关闭';
      closeBtn.onclick = closeMorePanel;
      head.append(el('span', '更多设置 · ' + node.name, 'tc-morepanel-title'), closeBtn);
      const body = el('div', null, 'tc-morepanel-body');
      body.append(ed.root);
      const foot = el('div', null, 'tc-morepanel-foot');
      const errEl = el('span', '', 'tc-morepanel-err');
      const cancelBtn = el('button', '取消', 'tc-ghost');
      cancelBtn.type = 'button';
      cancelBtn.onclick = closeMorePanel;
      const saveBtn = el('button', '保存', 'tc-primary');
      saveBtn.type = 'button';
      saveBtn.onclick = async () => {
        errEl.textContent = '';
        let patch;
        try { patch = ed.read(); } catch (err) { errEl.textContent = err.message; return; }
        saveBtn.disabled = true;
        try {
          await adapter.onSaveNodeCustom(id, patch);
          closeMorePanel();
        } catch (err) {
          errEl.textContent = err.message || String(err);
        } finally {
          saveBtn.disabled = false;
        }
      };
      foot.append(errEl, el('span', null, 'tc-grow'), cancelBtn, saveBtn);
      box.append(head, body, foot);
      for (const evt of ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu', 'wheel']) {
        box.addEventListener(evt, ev => ev.stopPropagation());
      }
      box.addEventListener('keydown', ev => {
        ev.stopPropagation();
        if (ev.isComposing) return;
        if (ev.key === 'Escape') { ev.preventDefault(); closeMorePanel(); }
        else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); saveBtn.click(); }
      });
      document.body.append(box);
      morePanel = { id, box };
      placeMorePanel();
      nodesG.querySelector(`[data-id="${CSS.escape(id)}"] .tc-wmore`)?.classList.add('open');
      setTimeout(() => ed.root.querySelector('textarea,select')?.focus(), 0);
    }

    // ---------------- Provider Nodes & Feeds & Reroutes ----------------
    async function saveProvider(pid, patch, label) {
      const p = providersOf()[pid];
      if (!p || !adapter.portAction) return;
      const cfg = p.config || {};
      const beforeCfg = {};
      let name;
      if ('name' in patch) {
        name = String(patch.name || '').trim();
        if (!name || name === p.name) return;
      }
      const configPatch = Object.fromEntries(Object.entries(patch).filter(([k]) => k !== 'name'));
      for (const k of Object.keys(configPatch)) beforeCfg[k] = cfg[k] ?? null;
      const redoPayload = { id: pid, ...(name != null ? { name } : {}), ...(Object.keys(configPatch).length ? { config: configPatch } : {}) };
      const undoPayload = { id: pid, ...(name != null ? { name: p.name } : {}), ...(Object.keys(configPatch).length ? { config: beforeCfg } : {}) };
      await adapter.portAction('portProvider', redoPayload);
      record(label || '编辑接口节点', () => adapter.portAction('portProvider', undoPayload), () => adapter.portAction('portProvider', redoPayload));
    }

    async function addProvider(type, at) {
      if (!adapter.portAction) return null;
      const pos = at ? { x: Math.round(at.x), y: Math.round(at.y) } : { x: 120, y: 120 };
      const res = await adapter.portAction('portProvider', { type, ...pos });
      const pid = res?.id;
      if (pid) {
        localPos[pid] = pos;
        selection = new Set([pid]);
        record(type === 'note' ? '新建便签' : '添加接口节点', () => adapter.portAction('portProviderDelete', { id: pid }), () => adapter.portAction('portProvider', { type, ...pos }));
        draw();
        if (type === 'note') {
          setTimeout(() => {
            const ta = pnodesG.querySelector(`[data-pid="${CSS.escape(pid)}"] .tc-note-area`);
            ta?.focus?.();
          }, 20);
        }
      }
      return pid;
    }

    async function deleteProvider(pid) {
      const p = providersOf()[pid];
      if (!p || !adapter.portAction) return;
      const res = await adapter.portAction('portProviderDelete', { id: pid });
      delete localPos[pid];
      delete pSizeLocal[pid];
      selection.delete(pid);
      const oldFeeds = res?.removed?.feeds || [];
      record(isNoteProvider(p) ? '删除便签' : '删除接口节点', async () => {
        const created = await adapter.portAction('portProvider', { type: p.type, name: p.name, x: p.x, y: p.y, config: p.config });
        if (created?.id) {
          for (const f of oldFeeds) await adapter.portAction('portFeed', { from: created.id, to: f.to, port: f.port, mode: f.mode });
        }
      }, () => {});
      draw();
    }

    function openPWidgetPop(pid, w) {
      const p = providersOf()[pid];
      if (!p) return;
      const anchor = pnodesG.querySelector(`[data-pid="${CSS.escape(pid)}"] [data-pw="${w.key}"]`);
      if (wPop && wPop.id === pid && wPop.kind === 'p:' + w.key) { closeWidgetPop(); return; }
      closeInlineEdit(true);
      closeWidgetPop();
      closeMenus();
      const c = p.config || {};
      const cat = adapter.getMemberCatalog?.() || { tools: [], mcpServers: [], confirm: [] };
      if (w.key === 'model' || w.key === 'fallbackModel') {
        if (!adapter.pickModelAt) return;
        const cur = c[w.key]?.id ? c[w.key] : null;
        const extras = w.key === 'model'
          ? [{ key: 'follow', label: '跟随默认模型', description: '使用当前画布/对话的默认模型' }]
          : [{ key: 'none', label: '无', description: '不设后备模型' }];
        adapter.pickModelAt(anchor, {
          current: cur && cur.vendor !== 'allde-follow-chat' ? cur : undefined,
          title: w.label,
          extras,
          extraSelected: cur?.vendor === 'allde-follow-chat' ? 'follow' : (!cur && w.key === 'fallbackModel' ? 'none' : undefined)
        }).then(r => {
          if (!r) return;
          let val;
          if (r.extra === 'follow') val = { vendor: 'allde-follow-chat', id: 'follow-chat', name: '跟随默认模型' };
          else if (r.extra === 'none') val = null;
          else if (r.vendor && r.id) val = { vendor: r.vendor, id: r.id, name: r.name || r.id };
          else return;
          const changed = w.key === 'model' && `${val?.vendor || ''}/${val?.id || ''}` !== `${cur?.vendor || ''}/${cur?.id || ''}`;
          void saveProvider(pid, { [w.key]: val, ...(changed ? { modelConfig: null, modelConfigSummary: null } : {}) }, '修改' + w.label);
        }).catch(err => adapter.toast?.(String(err?.message || err), true));
        return;
      }
      if (w.key === 'modelConfig') {
        if (!c.model?.vendor || c.model.vendor === 'allde-follow-chat' || !adapter.modelConfigAt) return;
        adapter.modelConfigAt(anchor, c.model, c.modelConfig || {}, 'pick').then(info => {
          if (!info) return;
          const cfg = info.config && typeof info.config === 'object' ? info.config : {};
          const hasCfg = Object.keys(cfg).length > 0;
          void saveProvider(pid, {
            modelConfig: hasCfg ? cfg : null,
            modelConfigSummary: hasCfg ? (info.summary || info.label || '') : null
          }, '修改思考与配置');
        }).catch(err => adapter.toast?.(String(err?.message || err), true));
        return;
      }

      const box = el('div', null, 'tc-wpop tc-wedit');
      box.setAttribute('role', 'listbox');
      box.tabIndex = -1;
      for (const evt of ['pointerdown', 'mousedown', 'dblclick', 'click', 'contextmenu', 'wheel']) {
        box.addEventListener(evt, ev => ev.stopPropagation());
      }
      const list = el('div', null, 'tc-wpop-list');
      const isRo = c.readOnly === true || (c.readOnly == null && Array.isArray(c.tools) && !c.tools.includes('write') && !c.tools.includes('command'));
      const opts = () => {
        if (w.key === 'readOnly') return [{ v: '', t: '正常读写' }, { v: '1', t: '仅只读模式' }];
        return [];
      };
      const drawPop = () => {
        list.replaceChildren();
        const os = opts();
        const cur = w.key === 'readOnly' ? (isRo ? '1' : '') : '';
        for (const o of os) {
          const sel = o.v === cur;
          const r = el('div', null, 'tc-wpop-row' + (sel ? ' selected' : ''));
          r.append(el('span', sel ? '✓' : '', 'tc-wpop-check'), el('span', o.t, 'tc-wpop-name'));
          if (o.tip) r.title = o.tip;
          r.onclick = () => {
            closeWidgetPop();
            if (w.key === 'readOnly') {
              void saveProvider(pid, { readOnly: o.v === '1' }, '修改' + w.label);
            }
          };
          list.append(r);
        }
      };
      box.append(el('div', w.label, 'tc-wpop-head'), list);
      document.body.append(box);
      wPop = { id: pid, kind: 'p:' + w.key, box };
      drawPop();
      const r = anchor ? anchor.getBoundingClientRect() : { left: 100, bottom: 100, top: 100, width: 200 };
      box.style.minWidth = Math.max(200, r.width) + 'px';
      placePop(box, r.left, r.bottom + 4);
      box.focus();
    }

    function drawPWidgets(g, pid, p) {
      let y = PW_TOP;
      const W = PW - 20;
      const nodeNameOf = id => (adapter.getNodes() || []).find(n => n.id === id)?.name || id;
      for (const w of pWidgets(pid, p)) {
        const wg = svg('g', {
          class: 'tc-pw tc-pw-' + w.kind + (w.kind !== 'log' ? ' editable' : '') + (w.empty ? ' empty' : ''),
          transform: `translate(10,${y})`,
          'data-pw': w.key
        });
        const commitField = v => {
          if (w.kind === 'text') {
            void saveProvider(pid, { [w.key]: w.key === 'dir' ? (v.trim() || '.') : v.trim() }, '修改' + w.label);
            return;
          }
          const val = w.list
            ? (arr => (arr.length ? arr : null))(v.split(/\r?\n/).map(s => s.trim()).filter(Boolean))
            : (w.key === 'text' ? v : (v.trim() || null));
          void saveProvider(pid, { [w.key]: w.key === 'paths' ? (val || []) : val }, '修改' + w.label);
        };
        const mkFoInput = (fx, fy, fw, fh, multi, align) => {
          const fo = svg('foreignObject', { x: fx, y: fy, width: fw, height: fh, class: 'tc-pw-fo' });
          const f = document.createElement(multi ? 'textarea' : 'input');
          if (!multi) f.type = 'text';
          f.className = 'tc-pw-input' + (multi ? ' area' : '') + (align ? ' ' + align : '');
          const shown = w.value || '';
          f.value = shown;
          f.placeholder = w.ph || '';
          f.spellcheck = false;
          f.maxLength = w.max || (multi ? 4000 : 400);
          f.dataset.pw = w.key;
          let orig = shown;
          for (const evt of ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu']) {
            f.addEventListener(evt, ev => ev.stopPropagation());
          }
          f.addEventListener('keydown', ev => {
            ev.stopPropagation();
            if (ev.isComposing) return;
            if (ev.key === 'Escape') { ev.preventDefault(); f.value = orig; f.blur(); }
            else if (ev.key === 'Enter' && (!multi || ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); f.blur(); }
          });
          f.addEventListener('blur', () => {
            if (f.value === orig) return;
            orig = f.value;
            commitField(f.value);
          });
          fo.append(f);
          wg.append(fo);
        };

        if (w.kind === 'combo' || w.kind === 'multi' || w.kind === 'text') {
          wg.append(svg('rect', { width: W, height: w.h, rx: 5, class: 'tc-widget-box' }));
          const l = svg('text', { x: 8, y: w.h / 2 + 4, class: 'tc-widget-label' });
          l.textContent = w.label;
          wg.append(l);
          const lw = 8 + w.label.length * 11 + 8;
          if (w.kind === 'text') {
            mkFoInput(lw, 1, W - lw - 8, w.h - 2, false, 'right');
          } else {
            const v = svg('text', {
              x: W - 22,
              y: w.h / 2 + 4,
              class: 'tc-widget-value' + (w.empty ? ' muted' : ''),
              'text-anchor': 'end'
            });
            v.textContent = fitText(w.value || '', W - 22 - lw, 11);
            wg.append(v, svg('path', { d: `M${W - 15},${w.h / 2 - 2} l3.5,3.5 l3.5,-3.5`, class: 'tc-widget-chev' }));
            wg.addEventListener('pointerdown', ev => { if (ev.button === 0 && !spaceDown) ev.stopPropagation(); });
            wg.addEventListener('click', ev => { ev.stopPropagation(); openPWidgetPop(pid, w); });
            wg.addEventListener('dblclick', ev => ev.stopPropagation());
          }
        } else if (w.kind === 'area') {
          const l = svg('text', { x: 2, y: 10, class: 'tc-widget-label' });
          l.textContent = w.label;
          wg.append(l);
          mkFoInput(0, 14, W, w.h - 14, true, '');
        } else if (w.kind === 'log') {
          const l = svg('text', { x: 2, y: 10, class: 'tc-widget-label' });
          l.textContent = `最新记录 · 共 ${w.total} 条`;
          wg.append(l);
          if (!w.entries.length) {
            const t = svg('text', { x: 2, y: 26, class: 'tc-pw-line muted' });
            t.textContent = '节点回复里写「#看板 …」会记到这里';
            wg.append(t);
          } else {
            w.entries.forEach((e, idx) => {
              const t = svg('text', { x: 2, y: 26 + idx * 15, class: 'tc-pw-line' });
              t.textContent = fitText(nodeNameOf(e.by) + '：' + e.text, W - 4, 11);
              wg.append(t);
            });
          }
        }
        g.append(wg);
        y += w.h + PW_GAP;
      }
    }

    function feedLabel(f) {
      const prov = providersOf()[f.from];
      if (prov) return prov.name;
      const nodes = adapter.getNodes() || [];
      const src = nodes.find(n => n.id === f.from) || nodes.find(n => (n.baseId || baseKeyOf(n.id)) === baseKeyOf(f.from));
      return (src?.name || '节点') + '的' + (f.out === 'conclusion' ? '结论' : '产物');
    }

    function feedEnds(f, pos, ppos) {
      const toKey = resolveFeedNodeKey(f.to, pos);
      const to = toKey ? pos[toKey] : null;
      if (!to) return null;
      const ry = rowY(toKey, f.port);
      if (ry == null) return null;
      const b = { x: to.x, y: to.y + ry };
      if (providersOf()[f.from]) {
        const p = ppos[f.from];
        if (!p) return null;
        return { a: { x: p.x + PW, y: p.y + (isCollapsed(f.from) ? 12 : P_OUT_Y) }, b };
      }
      const fromKey = resolveFeedNodeKey(f.from, pos);
      const src = fromKey ? pos[fromKey] : null;
      if (!src) return null;
      const op = OUT_PORTS.find(o => o.out === f.out) || OUT_PORTS[0];
      return { a: { x: src.x + NODE_W, y: src.y + (src.c ? TITLE_H / 2 : op.y) }, b };
    }

    async function saveMixedLayout(nodesMap) {
      const pv = providersOf();
      const mem = {};
      const pro = {};
      for (const [id, p] of Object.entries(nodesMap)) {
        (pv[id] ? pro : mem)[id] = p;
      }
      if (Object.keys(mem).length && adapter.onSavePositions) await adapter.onSavePositions(mem);
      if (Object.keys(pro).length && adapter.portAction) await adapter.portAction('portProviderMove', { nodes: pro });
    }

    async function setCollapsedIds(ids, collapsed) {
      const filtered = ids.filter(k => isCollapsed(k) !== collapsed);
      if (!filtered.length || !adapter.onSetCollapsed) return;
      await adapter.onSetCollapsed(filtered, collapsed);
      record(collapsed ? '折叠节点' : '展开节点', () => adapter.onSetCollapsed(filtered, !collapsed), () => adapter.onSetCollapsed(filtered, collapsed));
      draw();
    }

    function toggleCollapse(ids) {
      const valid = ids.filter(k => providersOf()[k] || positionsOf()[k]);
      if (!valid.length) return;
      void setCollapsedIds(valid, !valid.every(isCollapsed));
    }

    async function toggleBypass(ids) {
      const ps = ids.filter(k => providersOf()[k] && !isNoteProvider(providersOf()[k]));
      const ms = ids.filter(k => !providersOf()[k] && positionsOf()[k]);
      if (ps.length && adapter.portAction) {
        const on = !ps.every(isBypassed);
        await adapter.portAction('portProviderFlags', { ids: ps, bypass: on });
        record(on ? '跳过接口节点' : '恢复接口节点', () => adapter.portAction('portProviderFlags', { ids: ps, bypass: !on }), () => adapter.portAction('portProviderFlags', { ids: ps, bypass: on }));
      }
      if (ms.length && adapter.onToggleNodesEnabled) {
        await adapter.onToggleNodesEnabled(ms);
      }
      draw();
    }

    // ---------------- Groups ----------------
    const rectInGroup = (r, g) => r.x >= g.x - 1 && r.y >= g.y - 1 && r.x + r.w <= g.x + g.w + 1 && r.y + r.h <= g.y + g.h + 1;
    const nodesInGroup = g => Object.entries(allNodeRects()).filter(([, r]) => rectInGroup(r, g)).map(([id]) => id);
    function boundsOfIds(ids) {
      const rs = allNodeRects();
      const list = ids.map(id => rs[id]).filter(Boolean);
      if (!list.length) return null;
      const x1 = Math.min(...list.map(r => r.x));
      const y1 = Math.min(...list.map(r => r.y));
      const x2 = Math.max(...list.map(r => r.x + r.w));
      const y2 = Math.max(...list.map(r => r.y + r.h));
      return {
        x: Math.round(x1 - GROUP_PAD),
        y: Math.round(y1 - GROUP_PAD - GROUP_HEAD),
        w: Math.round(x2 - x1 + GROUP_PAD * 2),
        h: Math.round(y2 - y1 + GROUP_PAD * 2 + GROUP_HEAD)
      };
    }

    async function saveGroups(next, label) {
      if (!adapter.onSaveGroups) return;
      const before = JSON.parse(JSON.stringify(adapter.getGroups?.() || []));
      await adapter.onSaveGroups(next);
      record(label, () => adapter.onSaveGroups(before), () => adapter.onSaveGroups(next));
      gLocal = {};
      draw();
    }

    function createGroup(at) {
      const ids = [...selection];
      let b = ids.length ? boundsOfIds(ids) : null;
      if (!b) {
        const pt = at || getLastWorldPt() || toWorld(innerWidth / 2, innerHeight / 2);
        b = { x: Math.round(pt.x - 200), y: Math.round(pt.y - 40), w: 400, h: 260 };
      }
      const id = 'g_' + Math.random().toString(36).slice(2, 12);
      const next = [...(adapter.getGroups?.() || []), { id, title: '分组', color: GROUP_COLORS[6][1], ...b }];
      gSel = id;
      selection.clear();
      void saveGroups(next, '新建分组').then(() => setTimeout(() => renameGroup(id), 50));
    }

    function renameGroup(gid) {
      const g = groupsOf().find(x => x.id === gid);
      if (!g) return;
      openInlineWorldInput(g.x + 8, g.y + 4, Math.max(120, g.w - 16), GROUP_HEAD - 8, g.title, {
        max: 60,
        cls: 'tc-pedit tc-gedit',
        onDone: val => {
          const trimmed = val.trim();
          if (trimmed && trimmed !== g.title) {
            void saveGroups((adapter.getGroups?.() || []).map(x => (x.id === gid ? { ...x, title: trimmed } : x)), '分组改名');
          }
        }
      });
    }

    function groupMenu(gid, ev) {
      const g = groupsOf().find(x => x.id === gid);
      if (!g) return;
      gSel = gid;
      selection.clear();
      drawGroups();
      const inner = nodesInGroup(g);
      showMenu(ev.clientX, ev.clientY, [
        { head: `分组「${g.title}」· ${inner.length} 个节点` },
        { label: '重命名', key: 'F2', run: () => renameGroup(gid) },
        { label: '颜色', sub: () => GROUP_COLORS.map(([nm, c]) => ({ label: nm + (c === g.color ? '  ✓' : ''), color: c, run: () => void saveGroups((adapter.getGroups?.() || []).map(x => (x.id === gid ? { ...x, color: c } : x)), '分组换色') })) },
        { label: '适应内容', disabled: !inner.length, run: () => { const b = boundsOfIds(inner); if (b) void saveGroups((adapter.getGroups?.() || []).map(x => (x.id === gid ? { ...x, ...b } : x)), '分组适应内容'); } },
        { label: '选中组内节点', disabled: !inner.length, run: () => { gSel = null; selection = new Set(inner); adapter.onSelectionChange?.([...selection]); draw(); } },
        '-',
        { label: '删除分组（保留节点）', key: 'Del', danger: true, run: () => { if (gSel === gid) gSel = null; void saveGroups((adapter.getGroups?.() || []).filter(x => x.id !== gid), '删除分组'); } }
      ]);
    }

    function drawGroups() {
      if (gDrag) return;
      groupsG.replaceChildren();
      for (const g of groupsOf()) {
        const G = svg('g', {
          class: 'tc-group' + (gSel === g.id ? ' selected' : ''),
          transform: `translate(${g.x},${g.y})`,
          'data-gid': g.id
        });
        G.style.setProperty('--group-color', g.color || GROUP_COLORS[6][1]);
        G.append(svg('rect', { width: g.w, height: g.h, rx: 8, class: 'tc-group-box' }));
        const head = svg('path', {
          d: `M0,8 a8,8 0 0 1 8,-8 h${g.w - 16} a8,8 0 0 1 8,8 v${GROUP_HEAD - 8} h-${g.w} z`,
          class: 'tc-group-head'
        });
        const t = svg('text', { x: 12, y: 20, class: 'tc-group-title' });
        t.textContent = fitText(g.title, g.w - 24, 13);
        const rz = svg('path', {
          d: `M${g.w - 2},${g.h - 16} L${g.w - 2},${g.h - 2} L${g.w - 16},${g.h - 2} z`,
          class: 'tc-group-resize'
        });
        G.append(head, t, rz);

        head.addEventListener('pointerdown', ev => {
          if (ev.button !== 0 || spaceDown) return;
          ev.preventDefault();
          ev.stopPropagation();
          closeMenus();
          const inner = nodesInGroup(g);
          const rs = allNodeRects();
          const els = inner.map(k => [k, nodesG.querySelector(`[data-id="${CSS.escape(k)}"]`) || pnodesG.querySelector(`[data-pid="${CSS.escape(k)}"]`)]);
          gDrag = {
            id: g.id, mode: 'move', sx: ev.clientX, sy: ev.clientY,
            orig: { x: g.x, y: g.y, w: g.w, h: g.h },
            nodes: Object.fromEntries(inner.map(k => [k, { x: rs[k].x, y: rs[k].y }])),
            movedSet: new Set(inner),
            els,
            raf: 0,
            pendingEv: null,
            moved: false
          };
          try { head.setPointerCapture(ev.pointerId); } catch {}
        });
        rz.addEventListener('pointerdown', ev => {
          if (ev.button !== 0 || spaceDown) return;
          ev.preventDefault();
          ev.stopPropagation();
          gDrag = { id: g.id, mode: 'size', sx: ev.clientX, sy: ev.clientY, orig: { x: g.x, y: g.y, w: g.w, h: g.h }, nodes: {}, movedSet: null, els: [], raf: 0, pendingEv: null, moved: false };
          try { rz.setPointerCapture(ev.pointerId); } catch {}
        });
        const applyGMove = ev => {
          if (!gDrag) return;
          const dx = (ev.clientX - gDrag.sx) / view.k;
          const dy = (ev.clientY - gDrag.sy) / view.k;
          if (Math.abs(ev.clientX - gDrag.sx) + Math.abs(ev.clientY - gDrag.sy) > 3) gDrag.moved = true;
          if (!gDrag.moved) return;
          stageEl.classList.add('tc-node-dragging');
          const snap = ev.shiftKey ? (v => Math.round(v / GRID) * GRID) : Math.round;
          const o = gDrag.orig;
          if (gDrag.mode === 'move') {
            gLocal[gDrag.id] = { x: snap(o.x + dx), y: snap(o.y + dy) };
            for (const [k, elNode] of gDrag.els) {
              const p = gDrag.nodes[k];
              localPos[k] = { x: snap(p.x + dx), y: snap(p.y + dy) };
              elNode?.setAttribute('transform', `translate(${localPos[k].x},${localPos[k].y})`);
            }
            redrawEdgesOnly(gDrag.movedSet);
          } else {
            gLocal[gDrag.id] = { w: Math.max(160, snap(o.w + dx)), h: Math.max(90, snap(o.h + dy)) };
          }
          const cur = groupsOf().find(x => x.id === gDrag.id);
          if (cur) {
            G.setAttribute('transform', `translate(${cur.x},${cur.y})`);
            G.children[0].setAttribute('width', cur.w);
            G.children[0].setAttribute('height', cur.h);
            head.setAttribute('d', `M0,8 a8,8 0 0 1 8,-8 h${cur.w - 16} a8,8 0 0 1 8,8 v${GROUP_HEAD - 8} h-${cur.w} z`);
            rz.setAttribute('d', `M${cur.w - 2},${cur.h - 16} L${cur.w - 2},${cur.h - 2} L${cur.w - 16},${cur.h - 2} z`);
          }
          scheduleMinimap();
        };
        const onGMove = ev => {
          if (!gDrag) return;
          gDrag.pendingEv = { clientX: ev.clientX, clientY: ev.clientY, shiftKey: ev.shiftKey };
          if (!gDrag.raf) {
            gDrag.raf = rafSched(() => {
              if (!gDrag) return;
              gDrag.raf = 0;
              const pev = gDrag.pendingEv;
              gDrag.pendingEv = null;
              if (pev) applyGMove(pev);
            });
          }
        };
        const onGUp = () => {
          if (!gDrag) return;
          if (gDrag.raf) { rafCancel(gDrag.raf); gDrag.raf = 0; }
          if (gDrag.pendingEv) { const pev = gDrag.pendingEv; gDrag.pendingEv = null; applyGMove(pev); }
          const d = gDrag;
          gDrag = null;
          stageEl.classList.remove('tc-node-dragging');
          if (!d.moved) {
            gSel = d.id;
            selection.clear();
            selectedEdge = null;
            selectedFeed = null;
            draw();
            return;
          }
          const cur = gLocal[d.id] || {};
          const next = (adapter.getGroups?.() || []).map(x => (x.id === d.id ? { ...x, ...cur } : x));
          const movedNodes = Object.fromEntries(Object.keys(d.nodes).map(k => [k, { ...localPos[k] }]));
          (async () => {
            try {
              if (adapter.onSaveGroups) await adapter.onSaveGroups(next);
              if (Object.keys(movedNodes).length) await saveMixedLayout(movedNodes);
            } catch (err) {
              adapter.toast?.(err.message || String(err), true);
            } finally {
              gLocal = {};
              draw();
            }
          })();
        };
        for (const hEl of [head, rz]) {
          hEl.addEventListener('pointermove', onGMove);
          hEl.addEventListener('pointerup', onGUp);
          hEl.addEventListener('click', ev => ev.stopPropagation());
        }
        head.addEventListener('dblclick', ev => {
          ev.stopPropagation();
          ev.preventDefault();
          const inner = nodesInGroup(g);
          gSel = inner.length ? null : g.id;
          selection = new Set(inner);
          adapter.onSelectionChange?.([...selection]);
          draw();
        });
        head.addEventListener('contextmenu', ev => { ev.preventDefault(); ev.stopPropagation(); groupMenu(g.id, ev); });
        groupsG.append(G);
      }
    }

    // ---------------- Wiring (manage / peer / feed) ----------------
    function drawGhostWires(wObj, paths) {
      for (const p of wObj.ghosts || []) p.remove();
      wObj.ghosts = (paths || []).map(d => {
        const p = svg('path', { d, class: (wObj.path.getAttribute('class') || 'tc-wire') + ' tc-wire-ghost' });
        worldG.append(p);
        return p;
      });
    }

    function wireHit(pt, skipId) {
      for (const [id, p] of Object.entries(positionsOf())) {
        if (id === skipId) continue;
        if (pt.x >= p.x - 10 && pt.x <= p.x + NODE_W + 10 && pt.y >= p.y - 10 && pt.y <= p.y + p.h + 10) return id;
      }
      return null;
    }

    function multiTargets(hitId, skipList) {
      const pos = positionsOf();
      const ts = [...selection].filter(k => pos[k] && !skipList.includes(k));
      return ts.length > 1 && ts.includes(hitId) ? ts : null;
    }

    function wireStart(id, side, ev) {
      const pos = positionsOf()[id];
      if (!pos) return;
      let from = id;
      let type = side === 'out' ? 'manage' : side === 'in' ? 'manage-up' : 'peer';
      let lift = null;
      if (side === 'in') {
        const up = (adapter.getEdges?.() || []).filter(e => e.type === 'manage' && e.to === id);
        if (up.length) {
          const lastUp = up[up.length - 1];
          lift = lastUp.from + '>' + lastUp.to;
          from = lastUp.from;
          type = 'manage';
        }
      }
      wire = {
        id, side, from, type, lift,
        sx: ev.clientX, sy: ev.clientY,
        anchorId: lift ? from : id,
        anchorSide: lift ? 'out' : side,
        target: null,
        path: svg('path', { class: 'tc-wire' + (type === 'peer' ? ' tc-wire-peer' : '') })
      };
      worldG.append(wire.path);
      stageEl.classList.add('tc-wiring');
      try { svgEl.setPointerCapture(ev.pointerId); } catch {}
      selectedEdge = null;
      draw(true);
      wireMove(ev);
    }

    function wireMove(ev) {
      if (!wire) return;
      const pos = positionsOf();
      const a = pos[wire.anchorId];
      if (!a) return;
      const s = portXY(a, wire.anchorSide);
      const pt = toWorld(ev.clientX, ev.clientY);
      wire.cx = ev.clientX;
      wire.cy = ev.clientY;
      const t = wireHit(pt, wire.type === 'manage-up' ? wire.id : wire.from);
      let end = pt;
      let endSide = null;
      if (t) {
        const tp = pos[t];
        endSide = wire.type === 'peer' ? (tp.x + NODE_W / 2 < s.x ? 'right' : 'left') : wire.type === 'manage-up' ? 'out' : 'in';
        end = portXY(tp, endSide);
      }
      wire.path.setAttribute('d', spline(s, wire.anchorSide, end, endSide));
      const multi = t && !wire.lift && selection.has(t) ? multiTargets(t, [wire.id, wire.from]) : null;
      wire.target = t;
      wire.targets = multi;
      for (const g of nodesG.querySelectorAll('.tc-node.wire-target')) g.classList.remove('wire-target');
      for (const k of (multi || (t ? [t] : []))) {
        nodesG.querySelector(`[data-id="${CSS.escape(k)}"]`)?.classList.add('wire-target');
      }
      drawGhostWires(wire, multi && multi.filter(k => k !== t).map(k => {
        const tp = pos[k];
        const s2 = wire.type === 'peer' ? (tp.x + NODE_W / 2 < s.x ? 'right' : 'left') : wire.type === 'manage-up' ? 'out' : 'in';
        return spline(s, wire.anchorSide, portXY(tp, s2), s2);
      }));
    }

    function wireCancel() {
      const w = wire;
      wire = null;
      if (!w) return null;
      w.path.remove();
      drawGhostWires(w, null);
      stageEl.classList.remove('tc-wiring');
      for (const g of nodesG.querySelectorAll('.tc-node.wire-target')) g.classList.remove('wire-target');
      return w;
    }

    async function wireEnd() {
      const w = wireCancel();
      if (!w) return;
      const t = w.target;
      try {
        if (w.lift) {
          const [from, to] = w.lift.split('>');
          if (t !== to) {
            if (t && t !== from) await adapter.onReconnectManage?.(from, to, t);
            else if (!t) await adapter.onDisconnectEdge?.({ from, to, type: 'manage' });
          }
        } else if (t) {
          const tgts = w.targets?.length > 1 ? w.targets : [t];
          if (w.type === 'peer') await adapter.onConnectPeers?.(w.id, tgts);
          else if (w.type === 'manage-up') await adapter.onConnectManage?.(tgts, [w.id]);
          else await adapter.onConnectManage?.([w.id], tgts);
        } else if (w.cx !== undefined && Math.hypot(w.cx - w.sx, w.cy - w.sy) > 8) {
          draw();
          openAddPop(w.cx, w.cy, toWorld(w.cx, w.cy), w);
          return;
        }
      } catch (err) {
        adapter.toast?.(err.message || String(err), true);
      }
      draw();
    }

    function fwireStart(spec, ev) {
      const pos = spec.provider ? providerPosOf()[spec.from] : positionsOf()[spec.from];
      if (!pos) return;
      fwire = {
        ...spec,
        ax: pos.x + spec.a.x,
        ay: pos.y + spec.a.y,
        target: null,
        path: svg('path', { class: 'tc-wire tc-fwire' })
      };
      fwire.path.style.setProperty('--port-color', PORT_COLORS[spec.port] || '#888');
      worldG.append(fwire.path);
      stageEl.classList.add('tc-wiring');
      try { svgEl.setPointerCapture(ev.pointerId); } catch {}
      selectedFeed = null;
      fwireMove(ev);
    }

    function fwireMove(ev) {
      if (!fwire) return;
      const pt = toWorld(ev.clientX, ev.clientY);
      const pos = positionsOf();
      let t = wireHit(pt, null);
      if (t && fwire.owner && t === fwire.owner) t = null;
      let end = pt;
      if (t) {
        const tp = pos[t];
        const ry = rowY(t, fwire.port);
        end = { x: tp.x, y: tp.y + (ry == null ? NODE_H + 2 + portRowsFor(t).length * PROW + PROW / 2 : ry) };
      }
      fwire.path.setAttribute('d', spline({ x: fwire.ax, y: fwire.ay }, 'right', end, 'left'));
      fwire.target = t;
      for (const g of nodesG.querySelectorAll('.tc-node.wire-target')) g.classList.remove('wire-target');
      if (t) nodesG.querySelector(`[data-id="${CSS.escape(t)}"]`)?.classList.add('wire-target');
    }

    function fwireCancel() {
      const w = fwire;
      fwire = null;
      if (!w) return null;
      w.path.remove();
      stageEl.classList.remove('tc-wiring');
      for (const g of nodesG.querySelectorAll('.tc-node.wire-target')) g.classList.remove('wire-target');
      return w;
    }

    async function fwireEnd() {
      const w = fwireCancel();
      if (!w || !w.target || !adapter.portAction) { draw(); return; }
      const input = { from: w.from, to: w.target, port: w.port, ...(w.out ? { out: w.out } : {}) };
      try {
        const res = await adapter.portAction('portFeed', input);
        const old = res?.replaced || [];
        if (res?.feed?.id) {
          record('连接接口', async () => {
            await adapter.portAction('portUnfeed', { id: res.feed.id });
            for (const f of old) await adapter.portAction('portFeed', { from: f.from, to: f.to, port: f.port, out: f.out, mode: f.mode });
          }, () => adapter.portAction('portFeed', input));
        }
      } catch (err) {
        adapter.toast?.(err.message || String(err), true);
      }
      draw();
    }

    // ---------------- Search / Add Node Dialog (.tc-nsearch) ----------------
    function openAddPop(cx, cy, atWorld, pendingWire = null) {
      closeMenus();
      const at = atWorld || toWorld(cx, cy);
      searchState = { at, wire: pendingWire, index: 0, rows: [], cat: 'all' };
      const box = el('div', null, 'tc-search tc-nsearch');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-label', '搜索或添加节点');
      for (const evt of ['pointerdown', 'dblclick', 'contextmenu', 'wheel']) {
        box.addEventListener(evt, ev => ev.stopPropagation());
      }
      const input = el('input');
      input.type = 'search';
      input.className = 'tc-search-input tc-nsearch-input';
      const hasPorts = Boolean(adapter.portAction && Object.keys(pcat().providers || {}).length);
      input.placeholder = pendingWire
        ? '搜索目标节点或新建下游节点…'
        : (adapter.addPopPlaceholder || (hasPorts ? '搜索画布节点或添加接口节点…' : '搜索或添加自定义节点…'));
      const tabs = el('div', null, 'tc-nsearch-tabs');
      tabs.setAttribute('role', 'tablist');
      const primaryTabLabel = adapter.primaryCategoryLabel || '工作节点';
      const tabDefs = adapter.getAddPopTabs
        ? adapter.getAddPopTabs(pendingWire)
        : (hasPorts ? [['all', '全部'], ['member', primaryTabLabel], ['node', '接口节点']] : [['all', '全部'], ['member', primaryTabLabel]]);
      for (const [k, label] of tabDefs) {
        const b = el('button', label, 'tc-nsearch-tab');
        b.type = 'button';
        b.dataset.cat = k;
        b.setAttribute('role', 'tab');
        b.addEventListener('mousedown', ev => ev.preventDefault());
        b.onclick = () => { searchState.cat = k; searchState.index = 0; drawAddPop(); input.focus(); };
        tabs.append(b);
      }
      const bodyEl = el('div', null, 'tc-nsearch-body');
      const list = el('div', null, 'tc-search-list tc-nsearch-list');
      list.setAttribute('role', 'listbox');
      const prev = el('div', null, 'tc-nsearch-preview');
      bodyEl.append(list, prev);
      const foot = el('div', '↑↓ 选择　Enter 确认　Tab 切换分类　Esc 关闭', 'tc-nsearch-foot');
      box.append(input, tabs, bodyEl, foot);

      const markText = (txt, q) => {
        const sp = el('span', null, 'tc-nsearch-name');
        const s = String(txt || '');
        const idx = q ? s.toLowerCase().indexOf(q) : -1;
        if (idx < 0) { sp.textContent = s; return sp; }
        sp.append(document.createTextNode(s.slice(0, idx)), el('mark', s.slice(idx, idx + q.length)), document.createTextNode(s.slice(idx + q.length)));
        return sp;
      };

      const drawPreview = x => {
        prev.replaceChildren();
        if (!x) return;
        const card = el('div', null, 'tc-nprev-card');
        if (x.kind === 'member') {
          const h = el('div', null, 'tc-nprev-head');
          const av = el('span', x.iconText || initialOf(x.name), 'tc-nsearch-avatar');
          av.style.background = x.color || colorOf(x.key);
          h.append(av, el('span', x.name, 'tc-nprev-title'));
          card.append(h);
          const kv = (k, v) => { const r = el('div', null, 'tc-nprev-row'); r.append(el('span', k), el('b', v)); card.append(r); };
          if (x.roleText) kv(adapter.primaryWidgetLabel || '职责', x.roleText);
          if (x.modelText) kv('模型', x.modelText);
          const pts = el('div', null, 'tc-nprev-ports');
          pts.append(el('span', '● 上级　● 协作'), el('span', '下级 ●　协作 ●'));
          card.append(pts);
          prev.append(card, el('div', x.noteText || (pendingWire ? '选中后立即与该节点建立连线。' : '点击即可放置到画布并支持自由连线。'), 'tc-nprev-note'));
        } else if (x.kind === 'node') {
          const h = el('div', null, 'tc-nprev-head tc-nprev-nodehead');
          h.style.setProperty('--tag', x.color);
          h.append(el('span', x.name, 'tc-nprev-title'));
          card.append(h);
          if (x.standalone) {
            const r = el('div', null, 'tc-nprev-row');
            r.append(el('span', '类型'), el('b', '画布自由便签'));
            card.append(r);
            if (x.hint) card.append(el('div', x.hint, 'tc-nprev-hint'));
            prev.append(card, el('div', '在画布任意位置写下备注、思路或待办，支持切换 8 种颜色、折叠与右下角拖拽缩放，不参与连线。', 'tc-nprev-note'));
          } else {
            const r = el('div', null, 'tc-nprev-row');
            r.append(el('span', '接到'), el('b', '节点的「' + x.portLabel + '」接口'));
            card.append(r);
            if (x.hint) card.append(el('div', x.hint, 'tc-nprev-hint'));
            const o = el('div', null, 'tc-nprev-ports');
            o.append(el('span', ''), el('span', '输出 ●'));
            card.append(o);
            prev.append(card, el('div', '从右侧输出口拖到节点上，自动为该节点叠加或覆盖此项设置。', 'tc-nprev-note'));
          }
        } else {
          prev.append(el('div', '在当前位置创建一个新的工作节点。', 'tc-nprev-note'));
        }
      };

      function drawAddPop() {
        if (!searchEl || !searchState) return;
        const q = input.value.trim().toLowerCase();
        for (const b of tabs.querySelectorAll('.tc-nsearch-tab')) {
          b.setAttribute('aria-selected', String(b.dataset.cat === searchState.cat));
        }
        const entries = [];
        const showExistingNodes = !adapter.hideExistingInAddPop || Boolean(pendingWire);
        if (showExistingNodes) {
          for (const n of (adapter.getNodes() || [])) {
            if (pendingWire && n.id === pendingWire.id) continue;
            entries.push({
              kind: 'member',
              cat: 'member',
              groupLabel: pendingWire ? '连到已有节点' : primaryTabLabel,
              key: n.id,
              name: n.name,
              color: n.color,
              roleText: n.primaryValue || '',
              modelText: n.modelValue || '',
              sub: [n.statusText, n.modelValue].filter(Boolean).join(' · '),
              tag: pendingWire ? '已有节点' : primaryTabLabel,
              run: () => {
                const s = searchState;
                closeMenus();
                if (s?.wire) {
                  if (s.wire.type === 'peer') void adapter.onConnectPeers?.(s.wire.id, [n.id]);
                  else if (s.wire.type === 'manage-up') void adapter.onConnectManage?.([n.id], [s.wire.id]);
                  else void adapter.onConnectManage?.([s.wire.id], [n.id]);
                  return;
                }
                selection = new Set([n.id]);
                adapter.onSelectionChange?.([n.id]);
                animView(centerSelection);
                draw();
              }
            });
          }
        }
        const extraPlaceable = adapter.getPlaceableEntries?.(pendingWire, searchState.at) || [];
        for (const item of extraPlaceable) {
          entries.push({
            kind: 'member',
            cat: item.cat || 'member',
            groupLabel: item.groupLabel || primaryTabLabel,
            key: item.key || item.name,
            name: item.name,
            iconText: item.iconText || '',
            color: item.color,
            roleText: item.roleText || '',
            modelText: item.modelText || '',
            sub: item.sub || '',
            tag: item.tag || primaryTabLabel,
            noteText: item.noteText || '',
            hint: item.hint || '',
            run: () => {
              const s = searchState;
              closeMenus();
              if (s) void item.onPick?.(s.at, s.wire || null);
            }
          });
        }
        if (!pendingWire && hasPorts) {
          const ports = pcat().ports || {};
          for (const [type, p] of Object.entries(pcat().providers || {})) {
            const isStandalone = !p.port || p.standalone;
            const port = p.port ? (ports[p.port] || {}) : {};
            const dw = type === 'note' ? NOTE_DEFAULT_W : PW;
            const dh = type === 'note' ? NOTE_DEFAULT_H : PH;
            entries.push({
              kind: 'node',
              cat: 'node',
              groupLabel: '接口节点',
              key: type,
              name: p.label,
              sub: isStandalone ? '画布自由便签 · 支持调色与缩放，不参与连线' : ('接到节点的「' + (port.label || p.port) + '」接口'),
              hint: isStandalone ? (p.hint || '备注 笔记 便签 note sticky') : (port.hint || ''),
              color: isStandalone ? NOTE_COLORS[0][1] : (PORT_COLORS[p.port] || '#888'),
              portLabel: isStandalone ? '便签' : (port.label || p.port),
              standalone: isStandalone,
              tag: isStandalone ? '便签' : '接口',
              run: () => {
                const s = searchState;
                closeMenus();
                if (s) void addProvider(type, { x: Math.round(s.at.x - dw / 2), y: Math.round(s.at.y - dh / 2) });
              }
            });
          }
        }
        const filtered = entries.filter(x => {
          if (searchState.cat !== 'all' && (x.cat || x.kind) !== searchState.cat) return false;
          if (!q) return true;
          return [x.name, x.sub, x.roleText, x.hint, x.tag].some(s => String(s || '').toLowerCase().includes(q));
        });
        list.replaceChildren();
        searchState.rows = [];
        let lastGroup = null;
        for (const x of filtered) {
          const grpName = x.groupLabel || (x.kind === 'member' ? primaryTabLabel : '接口节点');
          if (!q && searchState.cat === 'all' && grpName !== lastGroup) {
            list.append(el('div', grpName, 'tc-nsearch-group'));
            lastGroup = grpName;
          }
          const idx = searchState.rows.length;
          const row = el('div', null, 'tc-search-item tc-nsearch-item');
          row.dataset.kind = x.kind;
          const ic = x.kind === 'member'
            ? el('span', x.iconText || initialOf(x.name), 'tc-nsearch-avatar')
            : el('span', null, 'tc-nsearch-dot');
          ic.style.background = x.color || colorOf(x.key);
          const tx = el('span', null, 'tc-nsearch-text');
          tx.append(markText(x.name, q), el('span', x.sub, 'tc-nsearch-sub'));
          const tag = el('span', x.kind === 'node' ? x.portLabel : x.tag, 'tc-nsearch-tag');
          if (x.kind === 'node') tag.style.setProperty('--tag', x.color);
          row.append(ic, tx, tag);
          row.addEventListener('mousedown', ev => ev.preventDefault());
          row.addEventListener('mouseenter', () => { searchState.index = idx; syncActive(); });
          row.onclick = x.run;
          list.append(row);
          searchState.rows.push({ node: row, run: x.run, x });
        }
        if (!searchState.rows.length) {
          list.append(el('div', q ? `没有匹配「${q}」的节点` : '暂无可匹配节点', 'tc-search-empty'));
        }
        if (searchState.cat !== 'node' && adapter.canAddNode?.() && adapter.onAddNode) {
          const newRow = el('div', adapter.newNodeLabel || '＋ 新建工作节点…', 'tc-search-item tc-search-new tc-nsearch-item');
          const idx = searchState.rows.length;
          const run = () => {
            const s = searchState;
            closeMenus();
            if (s) adapter.onAddNode(s.wire?.id || null, s.at, s.wire || null);
          };
          newRow.addEventListener('mousedown', ev => ev.preventDefault());
          newRow.addEventListener('mouseenter', () => { searchState.index = idx; syncActive(); });
          newRow.onclick = run;
          list.append(newRow);
          searchState.rows.push({ node: newRow, run, x: { kind: 'new' } });
        }
        if (searchState.index >= searchState.rows.length) {
          searchState.index = Math.max(0, searchState.rows.length - 1);
        }
        function syncActive() {
          searchState.rows.forEach((r, k) => r.node.classList.toggle('active', k === searchState.index));
          const cur = searchState.rows[searchState.index];
          if (cur) { cur.node.scrollIntoView({ block: 'nearest' }); drawPreview(cur.x); }
          else prev.replaceChildren();
        }
        syncActive();
      }

      input.addEventListener('input', () => { searchState.index = 0; drawAddPop(); });
      input.addEventListener('keydown', ev => {
        if (ev.isComposing) return;
        const n = searchState.rows.length;
        if (ev.key === 'ArrowDown') { ev.preventDefault(); searchState.index = n ? (searchState.index + 1) % n : 0; drawAddPop(); }
        else if (ev.key === 'ArrowUp') { ev.preventDefault(); searchState.index = n ? (searchState.index - 1 + n) % n : 0; drawAddPop(); }
        else if (ev.key === 'Enter') { ev.preventDefault(); searchState.rows[searchState.index]?.run(); }
        else if (ev.key === 'Tab') {
          ev.preventDefault();
          const cats = tabDefs.map(d => d[0]);
          searchState.cat = cats[(cats.indexOf(searchState.cat) + (ev.shiftKey ? cats.length - 1 : 1)) % cats.length];
          searchState.index = 0;
          drawAddPop();
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          closeMenus();
        }
      });

      document.body.append(box);
      searchEl = box;
      drawAddPop();
      placePop(box, cx, cy);
      setTimeout(() => input.focus(), 0);
    }

    // ---------------- Draw Canvas ----------------
    function updateFeedsInPlace(pos, ppos, movedSet) {
      const feeds = feedsOf();
      if (!feedsG.children.length && feeds.length) {
        drawFeeds();
        return;
      }
      const byFid = new Map();
      for (const ch of feedsG.children) {
        const fid = ch.getAttribute?.('data-fid');
        if (!fid || ch.tagName === 'circle') continue;
        let arr = byFid.get(fid);
        if (!arr) { arr = []; byFid.set(fid, arr); }
        arr.push(ch);
      }
      for (const f of feeds) {
        const fk = resolveFeedNodeKey(f.from, pos) || f.from;
        const tk = resolveFeedNodeKey(f.to, pos) || f.to;
        if (movedSet && !movedSet.has(f.from) && !movedSet.has(f.to) && !movedSet.has(fk) && !movedSet.has(tk)) continue;
        const els = byFid.get(f.id);
        if (!els || !els.length) continue;
        const ends = feedEnds(f, pos, ppos);
        if (!ends) continue;
        const vp = viaLocal[f.id] || f.via || [];
        const d = vp.length ? viaPath(ends.a, vp, ends.b) : spline(ends.a, 'right', ends.b, 'left');
        for (const elPath of els) elPath.setAttribute('d', d);
      }
    }

    function redrawEdgesOnly(movedSet = null) {
      const pos = positionsOf();
      const ppos = providerPosOf();
      updateFeedsInPlace(pos, ppos, movedSet);
      const edges = adapter.getEdges?.() || [];
      const children = edgesG.children;
      let i = 0;
      for (const edge of edges) {
        const a = pos[edge.from];
        const b = pos[edge.to];
        if (!a || !b) continue;
        const p = children[i++];
        const hit = children[i++];
        const dot = children[i++];
        if (movedSet && !movedSet.has(edge.from) && !movedSet.has(edge.to)) continue;
        const d = edgePath(a, b, edge.type);
        p?.setAttribute('d', d);
        hit?.setAttribute('d', d);
        if (dot) placeMidDot(dot, p, edgeMidpoint(a, b, edge.type));
      }
      for (const f of flowsG.children) {
        const fromId = f.dataset?.from || f.getAttribute?.('data-from');
        const toId = f.dataset?.to || f.getAttribute?.('data-to');
        if (movedSet && !movedSet.has(fromId) && !movedSet.has(toId)) continue;
        const a = pos[fromId];
        const b = pos[toId];
        if (a && b) f.setAttribute('d', edgePath(a, b, f.dataset?.type || f.getAttribute?.('data-type')));
      }
    }

    function drawFeeds() {
      feedsG.replaceChildren();
      const pos = positionsOf();
      const ppos = providerPosOf();
      const vias = [];
      const nodeNameOf = id => (adapter.getNodes() || []).find(n => n.id === id)?.name || id;
      for (const f of feedsOf()) {
        const ends = feedEnds(f, pos, ppos);
        if (!ends) continue;
        const vp = viaLocal[f.id] || f.via || [];
        const d = vp.length ? viaPath(ends.a, vp, ends.b) : spline(ends.a, 'right', ends.b, 'left');
        const sel = selectedFeed === f.id;
        const color = PORT_COLORS[f.port] || '#888';
        if (vp.length) vias.push([f, ends]);
        const pathEl = svg('path', {
          d,
          'data-fid': f.id,
          class: 'tc-feed' + (sel ? ' selected' : '') + (f.mode === 'override' ? ' override' : '') + (isBypassed(f.from) ? ' bypassed' : '')
        });
        pathEl.style.setProperty('--port-color', color);
        const hit = svg('path', { d, 'data-fid': f.id, class: 'tc-edge-hit tc-feed-hit' });
        setSvgTip(hit, `${feedLabel(f)} → ${nodeNameOf(f.to)} 的「${pcat().ports?.[f.port]?.label || f.port}」口`);
        hit.addEventListener('click', ev => {
          ev.stopPropagation();
          selectedFeed = sel ? null : f.id;
          selectedEdge = null;
          selection.clear();
          draw();
        });
        hit.addEventListener('contextmenu', ev => {
          ev.preventDefault();
          ev.stopPropagation();
          feedContextMenu(f, ev, [f]);
        });
        hit.addEventListener('dblclick', ev => {
          ev.preventDefault();
          ev.stopPropagation();
          if (!adapter.portAction) return;
          const q = toWorld(ev.clientX, ev.clientY);
          const pts = [...(f.via || [])];
          const idx = viaInsertIndex(ends.a, pts, ends.b, q);
          pts.splice(idx, 0, { x: Math.round(q.x), y: Math.round(q.y) });
          void adapter.portAction('portFeedVia', { id: f.id, via: pts });
        });
        feedsG.append(pathEl, hit);
      }

      for (const [f] of vias) {
        const pts = viaLocal[f.id] || f.via || [];
        const color = PORT_COLORS[f.port] || '#888';
        pts.forEach((q, idx) => {
          const c = svg('circle', { cx: q.x, cy: q.y, r: 6, class: 'tc-reroute', 'data-fid': f.id, 'data-i': idx });
          c.style.setProperty('--port-color', color);
          setSvgTip(c, '中继点：拖动移动 · 双击或右键删除');
          c.addEventListener('pointerdown', ev => {
            if (ev.button !== 0) return;
            ev.preventDefault();
            ev.stopPropagation();
            const pathEls = [...feedsG.querySelectorAll(`[data-fid="${CSS.escape(f.id)}"]:not(circle)`)];
            viaDrag = { f, idx, sx: ev.clientX, sy: ev.clientY, orig: pts.map(p => ({ ...p })), pathEls, raf: 0, pendingEv: null, moved: false };
            try { c.setPointerCapture(ev.pointerId); } catch {}
          });
          const applyViaMove = ev => {
            if (!viaDrag || viaDrag.f.id !== f.id || viaDrag.idx !== idx) return;
            const dx = (ev.clientX - viaDrag.sx) / view.k;
            const dy = (ev.clientY - viaDrag.sy) / view.k;
            if (Math.abs(dx) + Math.abs(dy) > 2) viaDrag.moved = true;
            const next = viaDrag.orig.map(p => ({ ...p }));
            next[idx] = { x: Math.round(viaDrag.orig[idx].x + dx), y: Math.round(viaDrag.orig[idx].y + dy) };
            viaLocal[f.id] = next;
            c.setAttribute('cx', next[idx].x);
            c.setAttribute('cy', next[idx].y);
            const ends2 = feedEnds(f, positionsOf(), providerPosOf());
            if (ends2) {
              const d = viaPath(ends2.a, next, ends2.b);
              for (const elPath of viaDrag.pathEls) elPath.setAttribute('d', d);
            }
          };
          c.addEventListener('pointermove', ev => {
            if (!viaDrag || viaDrag.f.id !== f.id || viaDrag.idx !== idx) return;
            viaDrag.pendingEv = { clientX: ev.clientX, clientY: ev.clientY };
            if (!viaDrag.raf) {
              viaDrag.raf = rafSched(() => {
                if (!viaDrag) return;
                viaDrag.raf = 0;
                const pev = viaDrag.pendingEv;
                viaDrag.pendingEv = null;
                if (pev) applyViaMove(pev);
              });
            }
          });
          c.addEventListener('pointerup', () => {
            if (!viaDrag || viaDrag.f.id !== f.id) return;
            if (viaDrag.raf) { rafCancel(viaDrag.raf); viaDrag.raf = 0; }
            if (viaDrag.pendingEv) { const pev = viaDrag.pendingEv; viaDrag.pendingEv = null; applyViaMove(pev); }
            const d = viaDrag;
            viaDrag = null;
            if (d.moved && adapter.portAction) {
              const next = viaLocal[f.id] || d.orig;
              viaLocal = {};
              void adapter.portAction('portFeedVia', { id: f.id, via: next });
            } else {
              viaLocal = {};
            }
          });
          const delVia = ev => {
            ev.preventDefault();
            ev.stopPropagation();
            if (adapter.portAction) void adapter.portAction('portFeedVia', { id: f.id, via: pts.filter((_, j) => j !== idx) });
          };
          c.addEventListener('dblclick', delVia);
          c.addEventListener('contextmenu', delVia);
          c.addEventListener('click', ev => ev.stopPropagation());
          feedsG.append(c);
        });
      }
    }

    function feedContextMenu(f, ev, all) {
      if (!f || !adapter.portAction) return;
      selectedFeed = f.id;
      draw();
      const isList = pcat().ports?.[f.port]?.kind === 'list';
      const nodeNameOf = id => (adapter.getNodes() || []).find(n => n.id === id)?.name || id;
      const items = [{ head: `${feedLabel(f)} → ${nodeNameOf(f.to)}（${pcat().ports?.[f.port]?.label || f.port}）` }];
      if (isList) {
        items.push({
          label: f.mode === 'override' ? '改为「合并」：与节点自身设置合并' : '改为「覆盖」：只用接进来的设置',
          run: () => void adapter.portAction('portFeedMode', { id: f.id, mode: f.mode === 'override' ? 'merge' : 'override' })
        });
      }
      items.push('-', {
        label: all && all.length > 1 ? `断开此接口的 ${all.length} 根线` : '断开连线',
        key: 'Del',
        danger: true,
        run: () => {
          const ids = (all && all.length > 1 ? all : [f]).map(x => x.id);
          selectedFeed = null;
          void adapter.portAction('portUnfeed', { id: ids });
        }
      });
      showMenu(ev.clientX, ev.clientY, items);
    }

    function providerMenu(pid, ev) {
      const p = providersOf()[pid];
      if (!p) return;
      selection = new Set([pid]);
      selectedFeed = null;
      selectedEdge = null;
      draw();
      if (isNoteProvider(p)) {
        const curColor = noteColorOf(p);
        showMenu(ev.clientX, ev.clientY, [
          { head: `便签「${p.name}」` },
          { label: '重命名', key: 'F2', run: () => startProviderRename(pid) },
          { label: '颜色', sub: () => NOTE_COLORS.map(([nm, c]) => ({ label: nm + (c.toLowerCase() === curColor.toLowerCase() ? '  ✓' : ''), color: c, run: () => void saveProvider(pid, { color: c }, '便签换色') })) },
          { label: isCollapsed(pid) ? '展开' : '折叠', key: 'Alt+C', run: () => toggleCollapse([pid]) },
          { label: '复制', key: 'Ctrl+C', run: () => { copyProviders([pid]); } },
          { label: '创建副本', key: 'Ctrl+D', run: () => void duplicateProviders([pid]) },
          '-',
          { label: '删除便签', key: 'Del', danger: true, run: () => void deleteProvider(pid) }
        ]);
        return;
      }
      const mine = feedsOf().filter(f => f.from === pid);
      showMenu(ev.clientX, ev.clientY, [
        { head: `${pcat().providers?.[p.type]?.label || p.type}「${p.name}」` },
        { label: '重命名', key: 'F2', run: () => startProviderRename(pid) },
        ...(p.type === 'board' ? [{
          label: '清空看板',
          disabled: !(pstate().board?.[pid] || []).length,
          run: () => void adapter.portAction?.('portBoardClear', { id: pid })
        }] : []),
        { label: '断开所有接线', disabled: !mine.length, run: () => void adapter.portAction?.('portUnfeed', { id: mine.map(f => f.id) }) },
        { label: isCollapsed(pid) ? '展开' : '折叠', key: 'Alt+C', run: () => toggleCollapse([pid]) },
        { label: p.bypass ? '恢复（取消跳过）' : '跳过（Bypass）', key: 'Ctrl+B', run: () => void toggleBypass([pid]) },
        '-',
        { label: '删除接口节点', key: 'Del', danger: true, run: () => void deleteProvider(pid) }
      ]);
    }

    function openNoteColorMenu(pid, ev) {
      const p = providersOf()[pid];
      if (!p || !isNoteProvider(p)) return;
      const curColor = noteColorOf(p);
      showMenu(ev.clientX, ev.clientY, [
        { head: '便签颜色' },
        ...NOTE_COLORS.map(([nm, c]) => ({
          label: nm + (c.toLowerCase() === curColor.toLowerCase() ? '  ✓' : ''),
          color: c,
          run: () => void saveProvider(pid, { color: c }, '便签换色')
        }))
      ]);
    }

    function drawProviders() {
      if (pResize) return;
      const ppos = providerPosOf();
      const cat = pcat();
      const ae = document.activeElement;
      const keepEl = ae && ae.classList?.contains('tc-pw-input') ? ae.closest('.tc-pnode') : null;
      const keepId = keepEl?.dataset.pid;
      for (const c of [...pnodesG.children]) {
        if (c !== keepEl) c.remove();
      }
      for (const [pid, p] of Object.entries(providersOf())) {
        const at = ppos[pid];
        const isNote = isNoteProvider(p);
        const W = at.w || PW;
        const matchesQ = !searchQuery || [p.name, cat.providers?.[p.type]?.label, isNote ? p.config?.text : ''].some(s => String(s || '').toLowerCase().includes(searchQuery.toLowerCase()));
        if (pid === keepId) {
          keepEl.setAttribute('transform', `translate(${at.x},${at.y})`);
          keepEl.classList.toggle('selected', selection.has(pid));
          keepEl.classList.toggle('uc-dimmed', !matchesQ);
          continue;
        }
        const port = cat.providers?.[p.type]?.port;
        const color = providerColorOf(p);
        const users = isNote ? 0 : feedsOf().filter(f => f.from === pid).length;
        const pc = isCollapsed(pid);
        const g = svg('g', {
          class: 'tc-pnode' + (isNote ? ' tc-note-node' : '') + (selection.has(pid) ? ' selected' : '') + (pc ? ' collapsed' : '') + (!isNote && p.bypass ? ' bypassed' : '') + (!matchesQ ? ' uc-dimmed' : ''),
          transform: `translate(${at.x},${at.y})`,
          'data-pid': pid,
          tabindex: 0
        });
        g.style.setProperty('--port-color', color);
        if (isNote) g.style.setProperty('--note-color', color);
        const boxEl = svg('rect', { width: W, height: at.h, rx: NODE_R, class: 'tc-pnode-box' });
        const headD = `M0,${NODE_R} a${NODE_R},${NODE_R} 0 0 1 ${NODE_R},-${NODE_R} h${W - 2 * NODE_R} a${NODE_R},${NODE_R} 0 0 1 ${NODE_R},${NODE_R} v${24 - NODE_R} h-${W} z`;
        const headEl = svg('path', { d: headD, class: 'tc-pnode-head' });
        g.append(boxEl, headEl);

        if (isNote) {
          const titleText = svg('text', { x: 24, y: 16, class: 'tc-pnode-kind tc-note-title' });
          titleText.textContent = fitText(p.name || '便签', W - 48, 12);
          const th = svg('rect', { x: 0, y: 0, width: W, height: 24, class: 'tc-pnode-titlehit' });
          setSvgTip(th, '便签：双击标题改名 · 拖动移动 · 右键换色或删除');
          g.append(titleText, th);

          const swG = svg('g', { class: 'tc-note-swatch-g', transform: `translate(${W - 14},12)` });
          const swHit = svg('circle', { r: 9, class: 'tc-note-swatch-hit' });
          const swDot = svg('circle', { r: 4.5, class: 'tc-note-swatch' });
          setSvgTip(swG, '点击切换便签颜色');
          swG.append(swHit, swDot);
          swG.addEventListener('pointerdown', ev => ev.stopPropagation());
          swG.addEventListener('click', ev => { ev.stopPropagation(); openNoteColorMenu(pid, ev); });
          swG.addEventListener('dblclick', ev => ev.stopPropagation());
          g.append(swG);

          const tog = svg('g', { class: 'tc-collapse' });
          tog.append(
            svg('rect', { x: 0, y: 0, width: 22, height: 24, class: 'tc-collapse-hit' }),
            svg('path', { d: pc ? 'M8,8 L14,12 L8,16 z' : 'M7,9 L15,9 L11,15 z', class: 'tc-collapse-arrow' })
          );
          tog.addEventListener('pointerdown', ev => ev.stopPropagation());
          tog.addEventListener('click', ev => { ev.stopPropagation(); void setCollapsedIds([pid], !pc); });
          g.append(tog);

          if (!pc) {
            const fo = svg('foreignObject', { x: 8, y: 30, width: Math.max(80, W - 16), height: Math.max(40, at.h - 38), class: 'tc-pw-fo tc-note-fo' });
            const ta = document.createElement('textarea');
            ta.className = 'tc-pw-input area tc-note-area';
            ta.placeholder = '写下备注、思路、待办或说明…';
            ta.spellcheck = false;
            ta.maxLength = 20000;
            ta.dataset.pw = 'text';
            ta.setAttribute('aria-label', p.name || '便签内容');
            let orig = p.config?.text || '';
            ta.value = orig;
            for (const evt of ['pointerdown', 'mousedown', 'click', 'dblclick', 'contextmenu']) {
              ta.addEventListener(evt, ev => ev.stopPropagation());
            }
            ta.addEventListener('wheel', ev => {
              if (ta.scrollHeight > ta.clientHeight + 1) ev.stopPropagation();
            }, { passive: true });
            ta.addEventListener('keydown', ev => {
              ev.stopPropagation();
              if (ev.isComposing) return;
              if (ev.key === 'Escape') { ev.preventDefault(); ta.value = orig; ta.blur(); }
              else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); ta.blur(); }
            });
            ta.addEventListener('blur', () => {
              if (ta.value === orig) return;
              orig = ta.value;
              void saveProvider(pid, { text: ta.value }, '编辑便签');
            });
            fo.append(ta);
            g.append(fo);

            const rz = svg('path', {
              d: `M${W - 2},${at.h - 14} L${W - 2},${at.h - 2} L${W - 14},${at.h - 2} z`,
              class: 'tc-note-resize'
            });
            setSvgTip(rz, '拖动调整便签大小');
            rz.addEventListener('pointerdown', ev => {
              if (ev.button !== 0 || spaceDown) return;
              ev.preventDefault();
              ev.stopPropagation();
              closeMenus();
              pResize = {
                id: pid,
                sx: ev.clientX,
                sy: ev.clientY,
                origW: W,
                origH: at.h,
                raf: 0,
                pendingEv: null,
                moved: false
              };
              try { rz.setPointerCapture(ev.pointerId); } catch {}
            });
            const applyResize = ev => {
              if (!pResize || pResize.id !== pid) return;
              const dx = (ev.clientX - pResize.sx) / view.k;
              const dy = (ev.clientY - pResize.sy) / view.k;
              if (Math.abs(ev.clientX - pResize.sx) + Math.abs(ev.clientY - pResize.sy) > 2) pResize.moved = true;
              if (!pResize.moved) return;
              stageEl.classList.add('tc-node-dragging');
              const snap = ev.shiftKey ? (v => Math.round(v / GRID) * GRID) : Math.round;
              const nw = Math.max(NOTE_MIN_W, Math.min(NOTE_MAX_W, snap(pResize.origW + dx)));
              const nh = Math.max(NOTE_MIN_H, Math.min(NOTE_MAX_H, snap(pResize.origH + dy)));
              pSizeLocal[pid] = { w: nw, h: nh };
              boxEl.setAttribute('width', nw);
              boxEl.setAttribute('height', nh);
              headEl.setAttribute('d', `M0,${NODE_R} a${NODE_R},${NODE_R} 0 0 1 ${NODE_R},-${NODE_R} h${nw - 2 * NODE_R} a${NODE_R},${NODE_R} 0 0 1 ${NODE_R},${NODE_R} v${24 - NODE_R} h-${nw} z`);
              th.setAttribute('width', nw);
              titleText.textContent = fitText(p.name || '便签', nw - 48, 12);
              swG.setAttribute('transform', `translate(${nw - 14},12)`);
              fo.setAttribute('width', Math.max(80, nw - 16));
              fo.setAttribute('height', Math.max(40, nh - 38));
              rz.setAttribute('d', `M${nw - 2},${nh - 14} L${nw - 2},${nh - 2} L${nw - 14},${nh - 2} z`);
              scheduleMinimap();
            };
            rz.addEventListener('pointermove', ev => {
              if (!pResize || pResize.id !== pid) return;
              pResize.pendingEv = { clientX: ev.clientX, clientY: ev.clientY, shiftKey: ev.shiftKey };
              if (!pResize.raf) {
                pResize.raf = rafSched(() => {
                  if (!pResize) return;
                  pResize.raf = 0;
                  const pev = pResize.pendingEv;
                  pResize.pendingEv = null;
                  if (pev) applyResize(pev);
                });
              }
            });
            const endResize = () => {
              if (!pResize || pResize.id !== pid) return;
              if (pResize.raf) { rafCancel(pResize.raf); pResize.raf = 0; }
              if (pResize.pendingEv) { const pev = pResize.pendingEv; pResize.pendingEv = null; applyResize(pev); }
              const d = pResize;
              pResize = null;
              stageEl.classList.remove('tc-node-dragging');
              const sz = pSizeLocal[pid];
              delete pSizeLocal[pid];
              if (d.moved && sz) {
                void saveProvider(pid, { w: sz.w, h: sz.h }, '调整便签大小').then(() => draw());
              } else {
                draw();
              }
            };
            rz.addEventListener('pointerup', endResize);
            rz.addEventListener('pointercancel', endResize);
            rz.addEventListener('click', ev => ev.stopPropagation());
            g.append(rz);
          }
        } else {
          const kText = svg('text', { x: 22, y: 16, class: 'tc-pnode-kind' });
          kText.textContent = cat.providers?.[p.type]?.label || p.type;
          const nText = svg('text', { x: PW - 10, y: 16, class: 'tc-pnode-name', 'text-anchor': 'end' });
          nText.textContent = p.bypass && pc ? '已跳过 · ' + fitText(p.name, PW - 140, 12) : fitText(p.name, PW - 90, 12);
          const th = svg('rect', { x: 0, y: 0, width: PW, height: 24, class: 'tc-pnode-titlehit' });
          g.append(kText, nText, th);

          const tog = svg('g', { class: 'tc-collapse' });
          tog.append(
            svg('rect', { x: 0, y: 0, width: 22, height: 24, class: 'tc-collapse-hit' }),
            svg('path', { d: pc ? 'M8,8 L14,12 L8,16 z' : 'M7,9 L15,9 L11,15 z', class: 'tc-collapse-arrow' })
          );
          tog.addEventListener('pointerdown', ev => ev.stopPropagation());
          tog.addEventListener('click', ev => { ev.stopPropagation(); void setCollapsedIds([pid], !pc); });
          g.append(tog);

          if (!pc) {
            const oText = svg('text', { x: PW - 16, y: P_OUT_Y + 4, class: 'tc-pnode-out', 'text-anchor': 'end' });
            oText.textContent = '→ 节点的「' + (cat.ports?.[port]?.label || port) + '」' + (users ? ' · ' + users + ' 处' : '');
            g.append(oText);
            if (p.bypass) {
              const bpTxt = svg('text', { x: PW - 10, y: P_OUT_Y + 20, class: 'tc-pnode-bypass', 'text-anchor': 'end' });
              bpTxt.textContent = '已跳过';
              g.append(bpTxt);
            }
            drawPWidgets(g, pid, p);
          }

          const oy = pc ? 12 : P_OUT_Y;
          const pg = svg('g', { class: 'tc-port tc-pout' + (users ? ' linked' : ''), transform: `translate(${PW},${oy})` });
          pg.append(svg('circle', { r: 10, class: 'tc-port-hit' }), svg('circle', { r: PORT_R, class: 'tc-port-dot' }));
          pg.addEventListener('pointerdown', ev => {
            if (ev.button !== 0 || spaceDown) return;
            ev.preventDefault();
            ev.stopPropagation();
            fwireStart({ from: pid, port, a: { x: PW, y: oy }, provider: true }, ev);
          });
          pg.addEventListener('click', ev => ev.stopPropagation());
          g.append(pg);
        }

        g.addEventListener('pointerdown', ev => {
          if (ev.button !== 0 || spaceDown) return;
          ev.stopPropagation();
          const cur = { ...positionsOf(), ...providerPosOf() };
          const grp = (selection.has(pid) && selection.size > 1 ? [...selection] : [pid]).filter(k => cur[k]);
          pDrag = {
            id: pid, sx: ev.clientX, sy: ev.clientY,
            orig: Object.fromEntries(grp.map(k => [k, { x: cur[k].x, y: cur[k].y }])),
            movedSet: new Set(grp),
            els: grp.map(k => [k, k === pid ? g : (nodesG.querySelector(`[data-id="${CSS.escape(k)}"]`) || pnodesG.querySelector(`[data-pid="${CSS.escape(k)}"]`))]),
            raf: 0,
            pendingEv: null,
            moved: false
          };
          try { g.setPointerCapture(ev.pointerId); } catch {}
        });
        const applyPDragMove = ev => {
          if (!pDrag || pDrag.id !== pid) return;
          const dx = (ev.clientX - pDrag.sx) / view.k;
          const dy = (ev.clientY - pDrag.sy) / view.k;
          if (Math.abs(ev.clientX - pDrag.sx) + Math.abs(ev.clientY - pDrag.sy) > 3) pDrag.moved = true;
          if (!pDrag.moved) return;
          stageEl.classList.add('tc-node-dragging');
          const snap = ev.shiftKey ? (v => Math.round(v / GRID) * GRID) : Math.round;
          for (const [k, elNode] of pDrag.els) {
            const o = pDrag.orig[k];
            localPos[k] = { x: snap(o.x + dx), y: snap(o.y + dy) };
            elNode?.setAttribute('transform', `translate(${localPos[k].x},${localPos[k].y})`);
          }
          redrawEdgesOnly(pDrag.movedSet);
          scheduleMinimap();
        };
        g.addEventListener('pointermove', ev => {
          if (!pDrag || pDrag.id !== pid) return;
          pDrag.pendingEv = { clientX: ev.clientX, clientY: ev.clientY, shiftKey: ev.shiftKey };
          if (!pDrag.raf) {
            pDrag.raf = rafSched(() => {
              if (!pDrag) return;
              pDrag.raf = 0;
              const pev = pDrag.pendingEv;
              pDrag.pendingEv = null;
              if (pev) applyPDragMove(pev);
            });
          }
        });
        g.addEventListener('pointerup', ev => {
          if (!pDrag || pDrag.id !== pid) return;
          if (pDrag.raf) { rafCancel(pDrag.raf); pDrag.raf = 0; }
          if (pDrag.pendingEv) { const pev = pDrag.pendingEv; pDrag.pendingEv = null; applyPDragMove(pev); }
          const d = pDrag;
          pDrag = null;
          stageEl.classList.remove('tc-node-dragging');
          if (d.moved) {
            const next = Object.fromEntries(Object.keys(d.orig).map(k => [k, { ...localPos[k] }]));
            void saveMixedLayout(next).then(() => record('移动节点', () => saveMixedLayout(d.orig), () => saveMixedLayout(next)));
            draw();
          } else {
            if (ev.shiftKey || ev.ctrlKey || ev.metaKey) {
              if (selection.has(pid)) selection.delete(pid);
              else selection.add(pid);
            } else {
              selection = new Set([pid]);
            }
            selectedEdge = null;
            selectedFeed = null;
            draw();
          }
        });
        g.addEventListener('dblclick', ev => {
          ev.stopPropagation();
          if (ev.target.closest?.('.tc-pnode-titlehit')) startProviderRename(pid);
        });
        g.addEventListener('contextmenu', ev => { ev.preventDefault(); ev.stopPropagation(); providerMenu(pid, ev); });
        pnodesG.append(g);
      }
      if (keepId && !providersOf()[keepId]) keepEl.remove();
    }

    function matchesNodeFilter(n) {
      if (statusFilter !== 'all') {
        if (statusFilter === 'running' && n.tone !== 'running') return false;
        if (statusFilter === 'ask' && n.tone !== 'ask') return false;
        if (statusFilter === 'done' && n.tone !== 'done') return false;
        if (statusFilter === 'error' && n.tone !== 'error') return false;
      }
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        return [n.name, n.primaryValue, n.modelValue, n.statusText, n.metaText].some(x => String(x || '').toLowerCase().includes(q));
      }
      return true;
    }

    function renderChipsBar(nodes) {
      const counts = {
        all: nodes.length,
        running: nodes.filter(n => n.tone === 'running').length,
        ask: nodes.filter(n => n.tone === 'ask').length,
        done: nodes.filter(n => n.tone === 'done').length,
        error: nodes.filter(n => n.tone === 'error').length
      };
      renderStatusChips(chipsEl, [
        { key: 'all', label: '全部', count: counts.all, title: '显示全部节点' },
        { key: 'running', label: adapter.runningChipLabel || '工作中', count: counts.running, title: '只看正在运行的节点' },
        { key: 'ask', label: '待处理', count: counts.ask, tone: counts.ask ? 'warn' : '', title: '只看待确认或待回答的节点' },
        { key: 'done', label: '已完成', count: counts.done, title: '只看已完成的节点' },
        { key: 'error', label: '失败', count: counts.error, tone: counts.error ? 'bad' : '', title: '只看异常或失败的节点' }
      ], statusFilter, next => {
        statusFilter = next;
        draw();
      });
    }

    function draw(force = false) {
      if (!force && (drag || pDrag || pResize || gDrag || marquee)) {
        deferredDraw = true;
        return;
      }
      deferredDraw = false;
      const nodes = adapter.getNodes() || [];
      const edges = adapter.getEdges?.() || [];
      const pos = positionsOf();
      const nodeById = new Map(nodes.map(n => [n.id, n]));

      renderChipsBar(nodes);
      edgesG.replaceChildren();
      flowsG.replaceChildren();
      nodesG.replaceChildren();

      for (const edge of edges) {
        const a = pos[edge.from];
        const b = pos[edge.to];
        if (!a || !b) continue;
        const key = `${edge.from}>${edge.to}:${edge.type}`;
        const sel = selectedEdge === key;
        const d = edgePath(a, b, edge.type);
        const fromNode = nodeById.get(edge.from);
        const toNode = nodeById.get(edge.to);
        const passed = edge.type === 'manage' && fromNode?.tone === 'done';
        const isPendingEdge = Boolean(fromNode?.pending || toNode?.pending);
        const pathEl = svg('path', {
          d,
          class: 'tc-edge tc-edge-' + edge.type + (sel ? ' selected' : '') + (passed ? ' passed' : '') + (isPendingEdge ? ' pending' : '') + (wire?.lift === `${edge.from}>${edge.to}` ? ' lifted' : '')
        });
        const onPickEdge = ev => {
          ev.stopPropagation();
          selectedEdge = sel ? null : key;
          selectedFeed = null;
          selection.clear();
          adapter.onSelectionChange?.([]);
          draw();
        };
        const hit = svg('path', { d, class: 'tc-edge-hit' });
        hit.addEventListener('click', onPickEdge);
        hit.addEventListener('contextmenu', ev => {
          ev.preventDefault();
          ev.stopPropagation();
          selectedEdge = key;
          selection.clear();
          draw();
          adapter.onEdgeContextMenu?.(edge, ev, () => { selectedEdge = null; draw(); });
        });
        const mid = svg('circle', { r: 4.5, class: 'tc-edge-dot tc-edge-dot-' + edge.type + (sel ? ' selected' : '') });
        mid.addEventListener('pointerdown', ev => ev.stopPropagation());
        mid.addEventListener('click', onPickEdge);
        mid.addEventListener('contextmenu', ev => {
          ev.preventDefault();
          ev.stopPropagation();
          selectedEdge = key;
          selection.clear();
          draw();
          adapter.onEdgeContextMenu?.(edge, ev, () => { selectedEdge = null; draw(); });
        });
        setSvgTip(hit, edge.type === 'manage'
          ? `${fromNode?.name || edge.from} → ${toNode?.name || edge.to}`
          : `${fromNode?.name || edge.from} ⇄ ${toNode?.name || edge.to}（协作）`);
        edgesG.append(pathEl, hit, mid);
        placeMidDot(mid, pathEl, edgeMidpoint(a, b, edge.type));
        if (fromNode?.tone === 'running' || toNode?.tone === 'running') {
          flowsG.append(svg('path', {
            d,
            class: 'tc-flow tc-flow-' + edge.type,
            'data-from': edge.from,
            'data-to': edge.to,
            'data-type': edge.type
          }));
        }
      }

      const askDockItems = [];
      for (const n of nodes) {
        const p = pos[n.id];
        const rows = portRowsFor(n.id);
        const g = renderNode({
          id: n.id,
          baseId: n.baseId || n.id,
          name: n.name,
          color: n.color || colorOf(n.baseId || n.id),
          avatarUrl: n.avatarUrl || '',
          x: p.x,
          y: p.y,
          height: p.h,
          collapsed: p.c,
          selected: selection.has(n.id),
          pending: Boolean(n.pending),
          disabled: !n.enabled,
          dimmed: !matchesNodeFilter(n),
          tone: n.tone || 'idle',
          statusText: n.statusText || '',
          statusTip: n.statusTip || n.statusText || '',
          cardTip: n.cardTip || `${n.name} · ${n.statusText || ''}\n${n.primaryValue || ''}`,
          spaceDown: () => spaceDown,
          enabled: n.enabled !== false,
          canToggleEnabled: n.canToggleEnabled !== false,
          enabledTip: n.enabledTip || '',
          onToggleEnabled: n.onToggleEnabled,
          allowSubagents: Boolean(n.allowSubagents),
          showSubagentToggle: n.showSubagentToggle !== false,
          canToggleSubagents: n.canToggleSubagents !== false,
          subagentTip: n.subagentTip || '',
          onToggleSubagents: n.onToggleSubagents,
          primaryWidget: {
            label: n.primaryLabel || adapter.primaryWidgetLabel || '岗位',
            value: n.primaryValue || '',
            editable: n.primaryEditable !== false,
            title: n.primaryTitle || n.primaryValue || '',
            onClick: anchor => n.onPrimaryClick?.(anchor)
          },
          modelWidget: {
            label: '模型',
            value: n.modelValue || '',
            editable: n.modelEditable !== false,
            title: n.modelTitle || n.modelValue || '',
            onClick: anchor => n.onModelClick?.(anchor)
          },
          customized: isCustomized(n.raw || n),
          moreOpen: morePanel?.id === n.id,
          showMore: Boolean(adapter.onSaveNodeCustom),
          onOpenMore: () => openNodeMorePanel(n.id),
          liveActivity: n.liveActivity || null,
          askBanner: (() => {
            const ab = n.askBanner || null;
            if (!ab) return null;
            if (ab.dockOpts) {
              askDockItems.push({ nodeId: n.id, dockOpts: ab.dockOpts });
              return { ...ab, onOpen: anchor => askDockMgr.expand(n.id, anchor, ab.dockOpts) };
            }
            return ab;
          })(),
          ports: {
            inLinked: edges.some(e => e.type === 'manage' && e.to === n.id),
            outLinked: edges.some(e => e.type === 'manage' && e.from === n.id),
            leftLinked: edges.some(e => e.type === 'peer' && (e.from === n.id || e.to === n.id)),
            rightLinked: edges.some(e => e.type === 'peer' && (e.from === n.id || e.to === n.id)),
            activeSide: wire && wire.id === n.id ? wire.side : null,
            inDisabled: Boolean(n.inDisabled),
            outDisabled: Boolean(n.outDisabled),
            leftDisabled: Boolean(n.peerDisabled),
            rightDisabled: Boolean(n.peerDisabled),
            onPortDown: (side, ev) => wireStart(n.id, side, ev),
            onPortClick: (side, portEl, ev) => n.onPortClick?.(side, portEl, ev)
          },
          outPorts: (() => {
            const artifactLinked = feedsOf().some(f => (f.from === n.id || (!pos[f.from] && resolveFeedNodeKey(f.from, pos) === n.id)) && f.out === 'artifact');
            const conclusionLinked = feedsOf().some(f => (f.from === n.id || (!pos[f.from] && resolveFeedNodeKey(f.from, pos) === n.id)) && f.out === 'conclusion');
            return {
              show: Boolean(artifactLinked || conclusionLinked || (fwire && fwire.from === n.id)),
              artifactLinked,
              conclusionLinked,
              activeOut: fwire && fwire.from === n.id ? fwire.out : null,
              onOutPortDown: (o, ev) => fwireStart({ from: n.id, out: o.out, port: 'knowledge', a: { x: NODE_W, y: o.y }, owner: n.id }, ev)
            };
          })(),
          portRows: {
            rows,
            catalogPorts: pcat().ports || {},
            feeds: feedsOf().filter(f => feedMatchesTarget(f, n.id, pos)),
            selectedFeedId: selectedFeed,
            feedLabel,
            onSelectFeed: fid => { selectedFeed = selectedFeed === fid ? null : fid; selectedEdge = null; selection.clear(); draw(); },
            onContextFeed: (f, ev, all) => feedContextMenu(f, ev, all)
          },
          subagents: adapter.getNodeSubagents?.(n.id) || []
        });

        g.addEventListener('pointerdown', ev => {
          if (ev.button !== 0 || spaceDown) return;
          ev.stopPropagation();
          closeMenus();
          const cur = { ...providerPosOf(), ...positionsOf() };
          const grp = (selection.has(n.id) && selection.size > 1 ? [...selection] : [n.id]).filter(id => cur[id]);
          drag = {
            id: n.id,
            onTitle: Boolean(ev.target.closest?.('.tc-node-titlehit,.tc-node-name')),
            sx: ev.clientX,
            sy: ev.clientY,
            orig: Object.fromEntries(grp.map(id => [id, { x: cur[id].x, y: cur[id].y }])),
            movedSet: new Set(grp),
            els: null,
            raf: 0,
            pendingEv: null,
            moved: false
          };
          try { g.setPointerCapture(ev.pointerId); } catch {}
        });
        const applyNodeDragMove = ev => {
          if (!drag || drag.id !== n.id) return;
          const dx = (ev.clientX - drag.sx) / view.k;
          const dy = (ev.clientY - drag.sy) / view.k;
          if (Math.abs(ev.clientX - drag.sx) + Math.abs(ev.clientY - drag.sy) > 3) drag.moved = true;
          if (!drag.moved) return;
          stageEl.classList.add('tc-node-dragging');
          if (!drag.els) {
            drag.els = Object.keys(drag.orig).map(id => [
              id,
              id === n.id ? g : (nodesG.querySelector(`[data-id="${CSS.escape(id)}"]`) || pnodesG.querySelector(`[data-pid="${CSS.escape(id)}"]`))
            ]);
          }
          const snap = ev.shiftKey ? (v => Math.round(v / GRID) * GRID) : Math.round;
          for (const [id, elNode] of drag.els) {
            const o = drag.orig[id];
            localPos[id] = { x: snap(o.x + dx), y: snap(o.y + dy) };
            elNode?.setAttribute('transform', `translate(${localPos[id].x},${localPos[id].y})`);
          }
          redrawEdgesOnly(drag.movedSet);
          visualMgr.updateConnectors(positionsOf());
          askDockMgr.updatePositions(positionsOf());
          scheduleMinimap();
        };
        g.addEventListener('pointermove', ev => {
          if (!drag || drag.id !== n.id) return;
          drag.pendingEv = { clientX: ev.clientX, clientY: ev.clientY, shiftKey: ev.shiftKey };
          if (!drag.raf) {
            drag.raf = rafSched(() => {
              if (!drag) return;
              drag.raf = 0;
              const pev = drag.pendingEv;
              drag.pendingEv = null;
              if (pev) applyNodeDragMove(pev);
            });
          }
        });
        g.addEventListener('pointerup', ev => {
          if (!drag || drag.id !== n.id) return;
          if (drag.raf) { rafCancel(drag.raf); drag.raf = 0; }
          if (drag.pendingEv) { const pev = drag.pendingEv; drag.pendingEv = null; applyNodeDragMove(pev); }
          const d = drag;
          drag = null;
          stageEl.classList.remove('tc-node-dragging');
          if (d.moved) {
            const next = Object.fromEntries(Object.keys(d.orig).map(id => [id, { ...localPos[id] }]));
            void saveMixedLayout(next).then(() => record('移动节点', () => saveMixedLayout(d.orig), () => saveMixedLayout(next)));
            draw();
            return;
          }
          const now = Date.now();
          if (d.onTitle && adapter.canRenameNode?.(n) && titleClick.id === n.id && now - titleClick.at < 450) {
            titleClick = { id: null, at: 0 };
            bodyClick = { id: null, at: 0 };
            startNodeRename(n.id);
            return;
          }
          titleClick = d.onTitle ? { id: n.id, at: now } : { id: null, at: 0 };
          const multi = ev.ctrlKey || ev.metaKey;
          if (!d.onTitle && !multi && bodyClick.id === n.id && now - bodyClick.at < 450) {
            bodyClick = { id: null, at: 0 };
            selection = new Set([n.id]);
            selectedEdge = null;
            selectedFeed = null;
            draw();
            adapter.onNodeDoubleClick?.(n.id, ev);
            return;
          }
          bodyClick = !d.onTitle && !multi ? { id: n.id, at: now } : { id: null, at: 0 };
          if (multi) {
            if (selection.has(n.id)) selection.delete(n.id);
            else selection.add(n.id);
          } else if (adapter.keepSelectedOnClick) {
            selection = new Set([n.id]);
          } else {
            selection = selection.size === 1 && selection.has(n.id) ? new Set() : new Set([n.id]);
          }
          selectedEdge = null;
          selectedFeed = null;
          adapter.onNodeClick?.(n.id, [...selection], ev);
          draw();
        });
        g.addEventListener('dblclick', ev => {
          if (ev.target.closest?.('.tc-widget.editable,.tc-wtoggle,.tc-wmore,.tc-node-act,.tc-node-fold,.tc-node-titlehit,.tc-node-name,.tc-port,.tc-prow,.tc-node-vizpill,.tc-node-live.is-ask,.tc-node-askpill,.tc-node-ask-mini')) return;
          if (inlineEdit) return;
          adapter.onNodeDoubleClick?.(n.id, ev);
        });
        g.addEventListener('contextmenu', ev => {
          ev.preventDefault();
          ev.stopPropagation();
          if (!selection.has(n.id)) {
            selection = new Set([n.id]);
            adapter.onSelectionChange?.([n.id]);
            draw();
          }
          adapter.onNodeContextMenu?.(n.id, [...selection], ev);
        });

        nodesG.append(g);
      }

      drawGroups();
      drawProviders();
      drawFeeds();
      visualMgr.sync(adapter.getVisualArtifacts?.() || [], pos);
      askDockMgr.sync(askDockItems, pos);
      applyView();
    }

    // ---------------- Toolbar, Mouse, Wheel & Keyboard Events ----------------
    const stageCenterClient = () => {
      const r = getSvgRect(true);
      return [r.left + r.width / 2, r.top + r.height / 2];
    };
    tb.zoomIn.onclick = () => animView(() => zoomAt(view.k * 1.2, ...stageCenterClient()));
    tb.zoomOut.onclick = () => animView(() => zoomAt(view.k / 1.2, ...stageCenterClient()));
    tb.zoomPct.onclick = () => animView(() => zoomAt(1, ...stageCenterClient()));
    tb.fitBtn.onclick = () => animView(fitView);
    tb.focusBtn.onclick = () => animView(centerSelection);
    tb.autoBtn.onclick = async () => {
      const nodes = adapter.getNodes() || [];
      if (!nodes.length) return;
      const before = Object.fromEntries(Object.entries(positionsOf()).map(([id, p]) => [id, { x: p.x, y: p.y }]));
      const next = computeAutoLayout(nodes, adapter.getEdges?.() || []);
      localPos = {};
      if (adapter.onSavePositions) await adapter.onSavePositions(next);
      record('自动排列', () => adapter.onSavePositions?.(before), () => adapter.onSavePositions?.(next));
      visualMgr.resetLayout?.();
      draw();
      animView(fitView);
    };

    tb.searchInput.oninput = ev => {
      searchQuery = ev.target.value.trim();
      searchHitIdx = -1;
      draw();
    };
    tb.searchInput.onkeydown = ev => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        const hits = (adapter.getNodes() || []).filter(matchesNodeFilter);
        if (!hits.length) return;
        searchHitIdx = (searchHitIdx + (ev.shiftKey ? -1 : 1) + hits.length) % hits.length;
        const target = hits[searchHitIdx];
        selection = new Set([target.id]);
        adapter.onSelectionChange?.([target.id]);
        draw();
        animView(centerSelection);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        tb.searchInput.value = '';
        searchQuery = '';
        searchHitIdx = -1;
        draw();
        tb.searchInput.blur();
      }
    };

    let wheelRaf = 0;
    let wheelPanDx = 0;
    let wheelZoomFactor = 1;
    let wheelCx = 0;
    let wheelCy = 0;
    stageEl.addEventListener('wheel', ev => {
      if (ev.target.closest?.('.tc-minimap,.cv-zoombar,.tc-wedit,.tc-morepanel,.tc-cmenu,.tc-nsearch,.uc-ask-dock')) return;
      ev.preventDefault();
      if (viewAnim) viewAnim.stop();
      closeMenus();
      const dy = ev.deltaY * (ev.deltaMode === 1 ? 16 : 1);
      if (ev.shiftKey && !ev.ctrlKey && !ev.metaKey) {
        wheelPanDx += (dy || ev.deltaX);
      } else {
        wheelZoomFactor *= Math.exp(-dy * (ev.ctrlKey && Math.abs(dy) < 40 ? 0.01 : 0.0015));
        wheelCx = ev.clientX;
        wheelCy = ev.clientY;
      }
      if (!wheelRaf) {
        wheelRaf = rafSched(() => {
          wheelRaf = 0;
          if (wheelPanDx !== 0) {
            view.x -= wheelPanDx;
            wheelPanDx = 0;
            applyView(true);
            adapter.onViewChange?.({ ...view });
          }
          if (wheelZoomFactor !== 1) {
            const f = wheelZoomFactor;
            wheelZoomFactor = 1;
            zoomAt(view.k * f, wheelCx, wheelCy, true);
          }
        });
      }
    }, { passive: false });

    svgEl.addEventListener('mousedown', ev => { if (ev.button === 1) ev.preventDefault(); });
    svgEl.addEventListener('auxclick', ev => { if (ev.button === 1) ev.preventDefault(); });
    svgEl.addEventListener('pointerdown', ev => {
      if (ev.button === 1 || (ev.button === 0 && spaceDown)) {
        ev.preventDefault();
        ev.stopPropagation();
        const midNodeId = ev.button === 1 ? (ev.target.closest?.('.tc-node')?.dataset?.id || '') : '';
        pan = { sx: ev.clientX, sy: ev.clientY, ox: view.x, oy: view.y, moved: !midNodeId, midNodeId };
        try { svgEl.setPointerCapture(ev.pointerId); } catch {}
        if (!midNodeId) stageEl.classList.add('tc-panning');
      }
    }, true);

    svgEl.addEventListener('pointerdown', ev => {
      closeMenus();
      if (ev.button !== 0 || pan || ev.target.closest?.('.tc-node,.tc-pnode,.tc-edge-hit,.tc-edge-dot,.tc-group-head,.tc-group-resize,.tc-reroute')) return;
      if (gSel) { gSel = null; drawGroups(); }
      if (!(ev.ctrlKey || ev.metaKey || ev.shiftKey)) {
        pan = { sx: ev.clientX, sy: ev.clientY, ox: view.x, oy: view.y, click: true, moved: false };
        try { svgEl.setPointerCapture(ev.pointerId); } catch {}
        return;
      }
      const pt = toWorld(ev.clientX, ev.clientY);
      marquee = {
        sx: ev.clientX, sy: ev.clientY, x0: pt.x, y0: pt.y, add: ev.shiftKey,
        moved: false, rect: null, box: null,
        rectsCache: allNodeRects(),
        nodeEls: [...nodesG.querySelectorAll('.tc-node')],
        pnodeEls: [...pnodesG.querySelectorAll('.tc-pnode')]
      };
      try { svgEl.setPointerCapture(ev.pointerId); } catch {}
    });

    let stageMoveRaf = 0;
    let stagePendingEv = null;
    const applyStageMove = ev => {
      if (wire) { wireMove(ev); return; }
      if (fwire) { fwireMove(ev); return; }
      if (pan) {
        if (!pan.moved && Math.abs(ev.clientX - pan.sx) + Math.abs(ev.clientY - pan.sy) < 4) return;
        if (!pan.moved) { pan.moved = true; stageEl.classList.add('tc-panning'); }
        view = { ...view, x: pan.ox + ev.clientX - pan.sx, y: pan.oy + ev.clientY - pan.sy };
        applyView(true);
        return;
      }
      if (!marquee) return;
      if (!marquee.moved && Math.abs(ev.clientX - marquee.sx) + Math.abs(ev.clientY - marquee.sy) < 4) return;
      marquee.moved = true;
      const pt = toWorld(ev.clientX, ev.clientY);
      const box = { x: Math.min(pt.x, marquee.x0), y: Math.min(pt.y, marquee.y0), w: Math.abs(pt.x - marquee.x0), h: Math.abs(pt.y - marquee.y0) };
      marquee.box = box;
      if (!marquee.rect) {
        marquee.rect = svg('rect', { class: 'tc-marquee' });
        worldG.append(marquee.rect);
      }
      marquee.rect.setAttribute('x', box.x);
      marquee.rect.setAttribute('y', box.y);
      marquee.rect.setAttribute('width', box.w);
      marquee.rect.setAttribute('height', box.h);
      const rects = marquee.rectsCache || allNodeRects();
      const hits = new Set(Object.entries(rects).filter(([, r]) => r.x < box.x + box.w && r.x + r.w > box.x && r.y < box.y + box.h && r.y + r.h > box.y).map(([id]) => id));
      for (const g of (marquee.nodeEls || nodesG.querySelectorAll('.tc-node'))) g.classList.toggle('marquee-hit', hits.has(g.dataset.id));
      for (const g of (marquee.pnodeEls || pnodesG.querySelectorAll('.tc-pnode'))) g.classList.toggle('marquee-hit', hits.has(g.dataset.pid));
    };

    svgEl.addEventListener('pointermove', ev => {
      lastClientPt = { x: ev.clientX, y: ev.clientY };
      if (!wire && !fwire && !pan && !marquee) return;
      stagePendingEv = { clientX: ev.clientX, clientY: ev.clientY };
      if (!stageMoveRaf) {
        stageMoveRaf = rafSched(() => {
          stageMoveRaf = 0;
          const pev = stagePendingEv;
          stagePendingEv = null;
          if (pev) applyStageMove(pev);
        });
      }
    });

    const endStagePointer = () => {
      if (stageMoveRaf) { rafCancel(stageMoveRaf); stageMoveRaf = 0; }
      if (stagePendingEv) { const pev = stagePendingEv; stagePendingEv = null; applyStageMove(pev); }
      if (wire) { void wireEnd(); return; }
      if (fwire) { void fwireEnd(); return; }
      if (pan) {
        const pn = pan;
        pan = null;
        stageEl.classList.remove('tc-panning');
        renderMinimap();
        adapter.onViewChange?.({ ...view });
        if (pn.midNodeId && !pn.moved) {
          adapter.onNodeMiddleClick?.(pn.midNodeId);
          return;
        }
        if (pn.click && !pn.moved && (selectedEdge || selectedFeed || selection.size)) {
          selectedEdge = null;
          selectedFeed = null;
          selection.clear();
          adapter.onSelectionChange?.([]);
          draw();
        }
        return;
      }
      if (!marquee) return;
      const m = marquee;
      marquee = null;
      m.rect?.remove();
      if (!m.moved) return;
      const rects = allNodeRects();
      const hits = Object.entries(rects).filter(([, r]) => r.x < m.box.x + m.box.w && r.x + r.w > m.box.x && r.y < m.box.y + m.box.h && r.y + r.h > m.box.y).map(([id]) => id);
      selection = m.add ? new Set([...selection, ...hits]) : new Set(hits);
      selectedEdge = null;
      selectedFeed = null;
      adapter.onSelectionChange?.([...selection].filter(id => !providersOf()[id]));
      draw();
    };
    svgEl.addEventListener('pointerup', endStagePointer);
    svgEl.addEventListener('pointercancel', endStagePointer);

    svgEl.addEventListener('dblclick', ev => {
      if (ev.target.closest?.('.tc-node,.tc-pnode,.tc-edge-hit,.tc-edge-dot,.tc-reroute,.tc-wedit,.tc-group-head')) return;
      ev.preventDefault();
      openAddPop(ev.clientX, ev.clientY);
    });

    svgEl.addEventListener('contextmenu', ev => {
      if (ev.target.closest?.('.tc-node,.tc-pnode,.tc-edge-hit,.tc-edge-dot,.tc-group-head,.tc-reroute')) return;
      ev.preventDefault();
      const at = toWorld(ev.clientX, ev.clientY);
      const cx = ev.clientX;
      const cy = ev.clientY;
      const hasPorts = Boolean(adapter.portAction && Object.keys(pcat().providers || {}).length);
      const provItems = hasPorts ? Object.entries(pcat().providers || {}).map(([type, p]) => {
        const isStandalone = !p.port || p.standalone;
        const dw = type === 'note' ? NOTE_DEFAULT_W : PW;
        const dh = type === 'note' ? NOTE_DEFAULT_H : PH;
        return {
          label: p.label,
          key: isStandalone ? '画布便签' : ((pcat().ports?.[p.port]?.label || p.port) + ' 接口'),
          color: isStandalone ? NOTE_COLORS[0][1] : PORT_COLORS[p.port],
          run: () => void addProvider(type, { x: Math.round(at.x - dw / 2), y: Math.round(at.y - dh / 2) })
        };
      }) : [];
      showMenu(cx, cy, [
        ...(adapter.onAddNode ? [{ label: adapter.addNodeMenuLabel || '添加节点…', disabled: !adapter.canAddNode?.(), run: () => adapter.onAddNode(null, at, null) }] : []),
        ...(provItems.length ? [{ label: '添加接口节点', sub: () => provItems }] : []),
        { label: adapter.addPopMenuLabel || '添加自定义节点…', key: '双击', run: () => openAddPop(cx, cy, at) },
        { label: selection.size ? `为选中的 ${selection.size} 个节点建分组` : '新建分组', key: 'Ctrl+G', run: () => createGroup(at) },
        ...(hasPorts ? [{ label: '新建便签', run: () => void addProvider('note', { x: Math.round(at.x - NOTE_DEFAULT_W / 2), y: Math.round(at.y - NOTE_DEFAULT_H / 2) }) }] : []),
        ...(adapter.getExtraCanvasMenuItems ? adapter.getExtraCanvasMenuItems(at) : []),
        '-',
        { label: '自动排列', run: () => tb.autoBtn.click(), disabled: !(adapter.getNodes()?.length) },
        { label: '适应画布', key: '.', run: () => animView(fitView) },
        { label: '全选', key: 'Ctrl+A', run: () => { selection = new Set([...(adapter.getNodes() || []).map(n => n.id), ...Object.keys(providersOf())]); adapter.onSelectionChange?.([...selection].filter(id => !providersOf()[id])); draw(); } },
        '-',
        { label: '撤销' + (hist.undo.length ? '：' + hist.undo[hist.undo.length - 1].label : ''), key: 'Ctrl+Z', disabled: !hist.undo.length, run: () => void undoStep(true) },
        { label: '重做' + (hist.redo.length ? '：' + hist.redo[hist.redo.length - 1].label : ''), key: 'Ctrl+Y', disabled: !hist.redo.length, run: () => void undoStep(false) }
      ]);
    });

    const isTyping = target => Boolean(target?.closest?.('input,textarea,select,[contenteditable="true"]'));
    const copyProviders = ids => {
      const pIds = ids.filter(id => providersOf()[id]);
      if (!pIds.length) return false;
      const pp = providerPosOf();
      const x0 = Math.min(...pIds.map(k => pp[k].x));
      const y0 = Math.min(...pIds.map(k => pp[k].y));
      gClip = {
        items: pIds.map(k => ({
          src: k,
          type: providersOf()[k].type,
          name: providersOf()[k].name,
          config: JSON.parse(JSON.stringify(providersOf()[k].config || {})),
          dx: pp[k].x - x0,
          dy: pp[k].y - y0
        })),
        feeds: feedsOf().filter(f => pIds.includes(f.from)).map(f => ({ from: f.from, to: f.to, port: f.port, mode: f.mode }))
      };
      return true;
    };
    const pasteProviders = async (atPt, withLinks) => {
      if (!gClip?.items?.length || !adapter.portAction) return false;
      const at = atPt || getLastWorldPt() || toWorld(innerWidth / 2, innerHeight / 2);
      const made = [];
      const map = {};
      for (const it of gClip.items) {
        const pos = { x: Math.round(at.x + it.dx), y: Math.round(at.y + it.dy) };
        const r = await adapter.portAction('portProvider', { type: it.type, ...pos });
        if (r?.id) {
          await adapter.portAction('portProvider', { id: r.id, name: it.name, config: it.config });
          localPos[r.id] = pos;
          made.push(r.id);
          map[it.src] = r.id;
        }
      }
      if (withLinks) {
        for (const f of gClip.feeds || []) {
          if (map[f.from]) {
            await adapter.portAction('portFeed', { from: map[f.from], to: f.to, port: f.port, ...(f.mode ? { mode: f.mode } : {}) }).catch(() => {});
          }
        }
      }
      if (made.length) {
        selection = new Set(made);
        draw();
      }
      return made.length > 0;
    };
    const duplicateProviders = async ids => {
      const pIds = (ids || []).filter(id => providersOf()[id]);
      if (!pIds.length || !adapter.portAction) return false;
      const pp = providerPosOf();
      const made = [];
      for (const id of pIds) {
        const p = providersOf()[id];
        const pos = { x: Math.round((pp[id]?.x ?? p.x ?? 0) + 24), y: Math.round((pp[id]?.y ?? p.y ?? 0) + 24) };
        const r = await adapter.portAction('portProvider', {
          type: p.type,
          name: p.name,
          ...pos,
          config: JSON.parse(JSON.stringify(p.config || {}))
        });
        if (r?.id) {
          localPos[r.id] = pos;
          made.push(r.id);
        }
      }
      if (made.length) {
        selection = new Set(made);
        record('创建副本', async () => {
          for (const id of made) await adapter.portAction('portProviderDelete', { id });
        }, () => {});
        draw();
      }
      return made.length > 0;
    };
    const onKeyDown = ev => {
      if (!stageEl.isConnected || stageEl.offsetParent === null || isTyping(ev.target)) return;
      if (document.querySelector('dialog[open],:popover-open') || ev.target?.closest?.('#bp-detail')) return;
      const mod = ev.ctrlKey || ev.metaKey;
      const k = ev.key.toLowerCase();
      if (ev.key === '/' && !mod && !ev.altKey) {
        ev.preventDefault();
        tb.searchInput.focus();
        tb.searchInput.select();
        return;
      }
      if (ev.key === 'Escape') {
        if (wire) { ev.preventDefault(); wireCancel(); draw(); return; }
        if (fwire) { ev.preventDefault(); fwireCancel(); draw(); return; }
        if (closeMenus()) { ev.preventDefault(); return; }
        if (morePanel) { ev.preventDefault(); closeMorePanel(); return; }
        if (selection.size || selectedEdge || selectedFeed || gSel) {
          ev.preventDefault();
          selection.clear();
          selectedEdge = null;
          selectedFeed = null;
          gSel = null;
          adapter.onSelectionChange?.([]);
          draw();
          return;
        }
        adapter.onEscapeEmpty?.();
        return;
      }
      if (ev.code === 'Space' && !mod && !ev.altKey) {
        ev.preventDefault();
        if (!spaceDown) { spaceDown = true; stageEl.classList.add('tc-pan-ready'); }
        return;
      }
      if (ev.key === '.' && !mod && !ev.altKey) { ev.preventDefault(); animView(fitView); return; }
      if (ev.altKey && !mod && (k === 'c' || ev.code === 'KeyC') && selection.size) {
        ev.preventDefault();
        toggleCollapse([...selection]);
        return;
      }
      if (mod && !ev.altKey && k === 'b' && selection.size) {
        ev.preventDefault();
        void toggleBypass([...selection]);
        return;
      }
      if (mod && !ev.altKey && k === 'g') {
        ev.preventDefault();
        createGroup();
        return;
      }
      if (mod && !ev.altKey && k === 'f') {
        ev.preventDefault();
        const [cx, cy] = stageCenterClient();
        openAddPop(cx, cy);
        return;
      }
      if (mod && !ev.altKey && k === 'a') {
        ev.preventDefault();
        selection = new Set([...(adapter.getNodes() || []).map(n => n.id), ...Object.keys(providersOf())]);
        adapter.onSelectionChange?.([...selection].filter(id => !providersOf()[id]));
        draw();
        return;
      }
      if (mod && !ev.altKey && k === 'z' && !ev.shiftKey) { ev.preventDefault(); void undoStep(true); return; }
      if (mod && !ev.altKey && (k === 'y' || (k === 'z' && ev.shiftKey))) { ev.preventDefault(); void undoStep(false); return; }
      if (mod && !ev.altKey && k === 'd' && selection.size) {
        ev.preventDefault();
        const pIds = [...selection].filter(id => providersOf()[id]);
        const nodeIds = [...selection].filter(id => !providersOf()[id]);
        if (nodeIds.length) adapter.onDuplicateNodes?.(nodeIds);
        if (pIds.length) void duplicateProviders(pIds);
        return;
      }
      if (mod && !ev.altKey && k === 'c' && selection.size) {
        const nodeIds = [...selection].filter(id => !providersOf()[id]);
        const copiedProv = copyProviders([...selection]);
        if (!copiedProv) gClip = null;
        if (nodeIds.length && adapter.onCopyNodes) { ev.preventDefault(); adapter.onCopyNodes(nodeIds); }
        else if (copiedProv) ev.preventDefault();
        return;
      }
      if (mod && !ev.altKey && k === 'v') {
        const curWorldPt = getLastWorldPt();
        if (gClip?.items?.length) { ev.preventDefault(); void pasteProviders(curWorldPt, ev.shiftKey); return; }
        if (adapter.onPasteNodes) { ev.preventDefault(); adapter.onPasteNodes(curWorldPt, ev.shiftKey); }
        return;
      }
      if (ev.key === 'Enter' && !mod && !ev.altKey && selection.size === 1 && !ev.target?.closest?.('button')) {
        const only = [...selection][0];
        if (!providersOf()[only]) {
          ev.preventDefault();
          (adapter.onNodeEnter || adapter.onNodeDoubleClick)?.(only);
          return;
        }
      }
      if (ev.key === 'F2') {
        if (gSel && !selection.size) { ev.preventDefault(); renameGroup(gSel); return; }
        const only = selection.size === 1 ? [...selection][0] : null;
        if (only && providersOf()[only]) { ev.preventDefault(); startProviderRename(only); return; }
        if (only) { ev.preventDefault(); startNodeRename(only); return; }
      }
      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        if (visualMgr.deleteSelected?.()) {
          ev.preventDefault();
          return;
        }
        if (selectedFeed && adapter.portAction) {
          ev.preventDefault();
          const fid = selectedFeed;
          selectedFeed = null;
          void adapter.portAction('portUnfeed', { id: [fid] });
          return;
        }
        if (selectedEdge) {
          ev.preventDefault();
          const [pair, type] = selectedEdge.split(':');
          const [from, to] = pair.split('>');
          selectedEdge = null;
          void adapter.onDisconnectEdge?.({ from, to, type });
          return;
        }
        if (gSel && !selection.size) {
          ev.preventDefault();
          const gid = gSel;
          gSel = null;
          void saveGroups((adapter.getGroups?.() || []).filter(x => x.id !== gid), '删除分组');
          return;
        }
        if (selection.size) {
          ev.preventDefault();
          const pIds = [...selection].filter(id => providersOf()[id]);
          const nIds = [...selection].filter(id => !providersOf()[id]);
          for (const pid of pIds) void deleteProvider(pid);
          const delNodes = adapter.onDeleteNodes || adapter.onDeleteSelection;
          if (nIds.length && delNodes) delNodes(nIds);
        }
      }
    };

    const onKeyUp = ev => {
      if (ev.code === 'Space') {
        spaceDown = false;
        stageEl.classList.remove('tc-pan-ready');
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('pointerdown', ev => {
      if ((menuEl && !menuEl.contains(ev.target)) || (searchEl && !searchEl.contains(ev.target))) closeMenus();
      if (wPop && !wPop.box.contains(ev.target)) closeWidgetPop();
    }, true);
    window.addEventListener('blur', () => {
      spaceDown = false;
      stageEl.classList.remove('tc-pan-ready');
      closeMenus();
    });

    new ResizeObserver(() => {
      cachedSvgRect = null;
      renderMinimap();
      if (morePanel) placeMorePanel();
    }).observe(stageEl);

    return {
      draw,
      fitView,
      animView,
      centerSelection,
      getView: () => ({ ...view }),
      setView(v) {
        if (v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.k)) {
          view = { x: v.x, y: v.y, k: v.k };
          applyView();
        }
      },
      getSelection: () => [...selection],
      setSelection(ids) {
        selection = new Set(ids || []);
        selectedEdge = null;
        selectedFeed = null;
        draw();
      },
      resetLocalPositions() {
        localPos = {};
      },
      startNodeRename,
      openNodeMorePanel,
      openAddPop,
      toggleCollapse,
      toggleBypass,
      createGroup,
      showMenu,
      record,
      undoStep,
      focusVisualArtifact(key) {
        const rect = visualMgr.focus(key);
        if (!rect) return false;
        const cx = rect.x + rect.w / 2;
        const cy = rect.y + rect.h / 2;
        animView(() => {
          view = { ...view, x: (stageEl.clientWidth || 800) / 2 - cx * view.k, y: (stageEl.clientHeight || 500) / 2 - cy * view.k };
          applyView();
          adapter.onViewChange?.({ ...view });
        });
        return true;
      },
      closeOverlays() {
        wireCancel();
        fwireCancel();
        if (pan) { pan = null; stageEl.classList.remove('tc-panning'); }
        if (marquee) { marquee.rect?.remove(); marquee = null; }
        if (drag?.raf) rafCancel(drag.raf);
        if (pDrag?.raf) rafCancel(pDrag.raf);
        if (pResize?.raf) rafCancel(pResize.raf);
        if (gDrag?.raf) rafCancel(gDrag.raf);
        if (viaDrag?.raf) rafCancel(viaDrag.raf);
        drag = null;
        pDrag = null;
        pResize = null;
        pSizeLocal = {};
        gDrag = null;
        viaDrag = null;
        spaceDown = false;
        stageEl.classList.remove('tc-pan-ready', 'tc-node-dragging');
        closeInlineEdit(false);
        closeWidgetPop();
        closeMorePanel();
        closeMenus();
        if (deferredDraw) draw(true);
      }
    };
  }

  // ---------------- Canvas Visual Artifacts Engine ----------------
  const VISUAL_EXT_MAP = {
    html: { kind: 'html', badge: 'HTML', label: '交互网页 / 游戏', w: 416, h: 316, editable: true },
    htm: { kind: 'html', badge: 'HTML', label: '交互网页 / 游戏', w: 416, h: 316, editable: true },
    mp3: { kind: 'audio', badge: 'AUDIO', label: '音频 / 音效', w: 256, h: 86 },
    wav: { kind: 'audio', badge: 'AUDIO', label: '音频 / 音效', w: 256, h: 86 },
    ogg: { kind: 'audio', badge: 'AUDIO', label: '音频 / 音效', w: 256, h: 86 },
    oga: { kind: 'audio', badge: 'AUDIO', label: '音频 / 音效', w: 256, h: 86 },
    m4a: { kind: 'audio', badge: 'AUDIO', label: '音频 / 音效', w: 256, h: 86 },
    flac: { kind: 'audio', badge: 'AUDIO', label: '音频 / 音效', w: 256, h: 86 },
    aac: { kind: 'audio', badge: 'AUDIO', label: '音频 / 音效', w: 256, h: 86 },
    opus: { kind: 'audio', badge: 'AUDIO', label: '音频 / 音效', w: 256, h: 86 },
    weba: { kind: 'audio', badge: 'AUDIO', label: '音频 / 音效', w: 256, h: 86 },
    png: { kind: 'image', badge: 'IMG', label: '图片素材', w: 216, h: 168 },
    jpg: { kind: 'image', badge: 'IMG', label: '图片素材', w: 216, h: 168 },
    jpeg: { kind: 'image', badge: 'IMG', label: '图片素材', w: 216, h: 168 },
    gif: { kind: 'image', badge: 'GIF', label: '动图素材', w: 216, h: 168 },
    webp: { kind: 'image', badge: 'IMG', label: '图片素材', w: 216, h: 168 },
    bmp: { kind: 'image', badge: 'IMG', label: '图片素材', w: 216, h: 168 },
    avif: { kind: 'image', badge: 'IMG', label: '图片素材', w: 216, h: 168 },
    ico: { kind: 'image', badge: 'ICON', label: '图标素材', w: 184, h: 144 },
    svg: { kind: 'image', badge: 'SVG', label: '矢量素材', w: 216, h: 168, editable: true },
    mp4: { kind: 'video', badge: 'VIDEO', label: '视频素材', w: 280, h: 186 },
    webm: { kind: 'video', badge: 'VIDEO', label: '视频素材', w: 280, h: 186 },
    mov: { kind: 'video', badge: 'VIDEO', label: '视频素材', w: 280, h: 186 },
    m4v: { kind: 'video', badge: 'VIDEO', label: '视频素材', w: 280, h: 186 },
    pdf: { kind: 'pdf', badge: 'PDF', label: 'PDF 文档', w: 300, h: 220 }
  };

  function detectVisualKind(filePath) {
    const s = String(filePath || '').trim().split(/[?#]/)[0];
    const m = /\.([a-z0-9]{1,8})$/i.exec(s);
    if (!m) return null;
    return VISUAL_EXT_MAP[m[1].toLowerCase()] || null;
  }

  function basenameOf(p) {
    const s = String(p || '').replace(/\\/g, '/');
    const i = s.lastIndexOf('/');
    return i >= 0 ? s.slice(i + 1) : s;
  }

  let sharedPreviewAudioCtx = null;
  let sharedPreviewNoiseBuf = null;
  function ensurePreviewAudioCtx() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!sharedPreviewAudioCtx) {
        sharedPreviewAudioCtx = new AC();
        sharedPreviewNoiseBuf = sharedPreviewAudioCtx.createBuffer(1, sharedPreviewAudioCtx.sampleRate * 1.5, sharedPreviewAudioCtx.sampleRate);
        const ch = sharedPreviewNoiseBuf.getChannelData(0);
        for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
      }
      if (sharedPreviewAudioCtx.state === 'suspended') sharedPreviewAudioCtx.resume();
      return sharedPreviewAudioCtx;
    } catch { return null; }
  }

  function playSfxVisual(sfxItem, parentIframe) {
    const ac = ensurePreviewAudioCtx();
    const steps = Array.isArray(sfxItem?.steps) ? sfxItem.steps : [];
    let maxEnd = 0.35;
    if (ac && steps.length) {
      const now = ac.currentTime;
      for (const s of steps) {
        const t0 = now + (s.delay || 0);
        const dur = Math.max(0.04, Math.min(1.4, s.dur || 0.2));
        maxEnd = Math.max(maxEnd, (s.delay || 0) + dur);
        try {
          if (s.t === 'tone') {
            const o = ac.createOscillator();
            const g = ac.createGain();
            o.type = s.wave || 'sine';
            o.frequency.setValueAtTime(Math.max(40, s.freq || 440), t0);
            if (s.slideTo && s.slideTo !== s.freq) {
              o.frequency.exponentialRampToValueAtTime(Math.max(30, s.slideTo), t0 + dur);
            }
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.linearRampToValueAtTime(Math.min(0.28, (s.vol || 0.12) * 1.4), t0 + Math.min(0.02, dur * 0.2));
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            o.connect(g);
            g.connect(ac.destination);
            o.start(t0);
            o.stop(t0 + dur + 0.03);
          } else if (s.t === 'noise' && sharedPreviewNoiseBuf) {
            const src = ac.createBufferSource();
            src.buffer = sharedPreviewNoiseBuf;
            const f = ac.createBiquadFilter();
            f.type = 'bandpass';
            f.Q.value = s.q || 1.2;
            f.frequency.setValueAtTime(Math.max(80, s.f1 || 1000), t0);
            f.frequency.exponentialRampToValueAtTime(Math.max(60, s.f2 || 240), t0 + dur);
            const g = ac.createGain();
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.linearRampToValueAtTime(Math.min(0.25, (s.vol || 0.12) * 1.4), t0 + Math.min(0.03, dur * 0.2));
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            src.connect(f);
            f.connect(g);
            g.connect(ac.destination);
            src.start(t0);
            src.stop(t0 + dur + 0.04);
          }
        } catch {}
      }
    } else {
      if (parentIframe?.contentWindow) {
        try {
          parentIframe.contentWindow.postMessage({ type: 'allde:triggerSfx', obj: sfxItem?.obj || '', name: sfxItem?.name || '', id: Date.now() }, '*');
        } catch {}
      }
      if (ac) {
        const now = ac.currentTime;
        try {
          const o = ac.createOscillator();
          const g = ac.createGain();
          o.type = 'triangle';
          o.frequency.setValueAtTime(140, now);
          o.frequency.exponentialRampToValueAtTime(340, now + 0.35);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.14, now + 0.04);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
          o.connect(g); g.connect(ac.destination);
          o.start(now); o.stop(now + 0.45);
          maxEnd = 0.45;
        } catch {}
      }
    }
    return Math.round(maxEnd * 1000) + 120;
  }

  function sfxDurationSec(sfxItem) {
    const steps = Array.isArray(sfxItem?.steps) ? sfxItem.steps : [];
    if (!steps.length) return 0.42;
    let end = 0.14;
    for (const s of steps) end = Math.max(end, (s.delay || 0) + Math.max(0.04, Math.min(1.4, s.dur || 0.2)));
    return end;
  }

  function computeSfxProfile(sfxItem, bars = 26) {
    const steps = Array.isArray(sfxItem?.steps) ? sfxItem.steps : [];
    const seed = String(sfxItem?.name || 'sfx').split('').reduce((a, c, idx) => a + c.charCodeAt(0) * (idx + 3), 17);
    const vals = new Array(bars).fill(0);
    if (steps.length) {
      const total = Math.max(0.16, sfxDurationSec(sfxItem));
      for (let i = 0; i < bars; i++) {
        const t = (i / (bars - 1)) * total;
        let energy = 0.08;
        for (const s of steps) {
          const t0 = s.delay || 0;
          const dur = Math.max(0.05, Math.min(1.4, s.dur || 0.2));
          if (t >= t0 - 0.02 && t <= t0 + dur + 0.02) {
            const u = Math.max(0, Math.min(1, (t - t0) / dur));
            const attack = Math.min(1, u / 0.14);
            const decay = Math.pow(1 - u, s.t === 'noise' ? 0.72 : 1.08);
            const pitch = s.t === 'noise'
              ? 0.85 + 0.2 * Math.sin(i * 2.1 + seed)
              : Math.min(1, 0.35 + ((s.freq || 400) + ((s.slideTo || s.freq || 400) - (s.freq || 400)) * u) / 1100);
            const weight = Math.min(1.1, ((s.vol || 0.12) / 0.14) * pitch);
            energy += attack * decay * weight;
          }
        }
        const jitter = 0.84 + 0.16 * Math.abs(Math.sin(i * 1.67 + seed * 0.29));
        vals[i] = Math.max(0.14, Math.min(0.98, energy * jitter));
      }
    } else {
      for (let i = 0; i < bars; i++) {
        const u = i / (bars - 1);
        const env = Math.sin(u * Math.PI);
        const mod = 0.42 + 0.58 * Math.abs(Math.sin((i + 1) * 0.78 + seed * 0.19));
        vals[i] = Math.max(0.16, Math.min(0.95, 0.14 + env * mod * 0.82));
      }
    }
    return vals;
  }

  function drawSfxWave(canvas, profile, progress = -1) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const bars = profile.length;
    const gap = 3;
    const bw = Math.max(3, (w - (bars - 1) * gap) / bars);
    const playing = progress >= 0 && progress <= 1;
    for (let i = 0; i < bars; i++) {
      const u = i / (bars - 1);
      let amp = profile[i];
      if (playing) {
        const dist = Math.abs(u - progress);
        if (dist < 0.16) amp = Math.min(1, amp * (1 + 0.34 * Math.cos((dist / 0.16) * Math.PI * 0.5)));
      }
      const bh = Math.max(6, Math.round(amp * (h - 6)));
      const x = Math.round(i * (bw + gap));
      const y = Math.round((h - bh) / 2);
      if (playing) {
        ctx.fillStyle = u <= progress ? '#4ade80' : 'rgba(148,163,184,0.34)';
      } else {
        ctx.fillStyle = u < 0.45 ? 'rgba(96,165,250,0.68)' : 'rgba(56,189,248,0.48)';
      }
      const r = Math.min(bw * 0.5, 2.5);
      if (typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(x, y, bw, bh, r);
        ctx.fill();
      } else {
        ctx.fillRect(x, y, bw, bh);
      }
    }
    if (playing) {
      const px = Math.round(progress * (w - 2)) + 1;
      ctx.fillStyle = 'rgba(134,239,172,0.92)';
      ctx.fillRect(px - 1, 2, 2, h - 4);
    }
  }

  function renderHtmlAudioBody(body, item, host, getParentIframe, workbench) {
    body.replaceChildren();
    const audio = Array.isArray(item.htmlData?.audio) ? item.htmlData.audio : [];
    const sfxOverrides = item.htmlData?.overrides?.sfx || {};
    const toolbar = el('div', null, 'vc-sub-bar');
    toolbar.append(el('span', `${audio.length} 个音效槽 · 可拖线或点 ⇄ 替换`, 'vc-sub-meta'));
    const playAllBtn = el('button', '▶ 全部连播', 'vc-sub-btn');
    playAllBtn.type = 'button';
    toolbar.append(playAllBtn);
    body.append(toolbar);

    const list = el('div', null, 'vc-audio-list');
    const rowControls = [];
    let seqToken = 0;
    for (const a of audio) {
      const slotId = (a.obj ? a.obj + '.' : '') + a.name;
      const ov = sfxOverrides[slotId] || null;
      const row = el('div', null, 'vc-audio-row' + (ov ? ' is-overridden' : ''));
      row.dataset.slotAccept = 'audio';
      row.dataset.slotType = 'audio';
      row.dataset.slotId = slotId;
      row.dataset.htmlPath = item.path;
      row.dataset.slotKind = a.kind || 'webaudio';
      if (a.src) row.dataset.slotSrc = a.src;

      const portIn = el('span', null, 'vc-slot-port is-audio' + (ov ? ' is-bound' : ''));
      portIn.title = ov ? `已绑定音频：${ov.name}（可重新拖线替换）` : '音效输入端：从音频素材节点拖线至此替换';
      portIn.dataset.slotAccept = 'audio';
      portIn.dataset.slotType = 'audio';
      portIn.dataset.slotId = slotId;
      portIn.dataset.htmlPath = item.path;
      portIn.dataset.slotKind = a.kind || 'webaudio';
      if (a.src) portIn.dataset.slotSrc = a.src;

      const playBtn = el('button', null, 'vc-audio-play');
      playBtn.type = 'button';
      playBtn.innerHTML = '<span class="vc-play-ico">▶</span>';
      playBtn.title = ov ? `试听替换音效：${ov.name}` : `试听 ${a.name}`;
      const meta = el('div', null, 'vc-audio-meta');
      const nameLine = el('div', null, 'vc-audio-name-row');
      nameLine.append(el('span', a.name, 'vc-audio-name'));
      const durSec = sfxDurationSec(a);
      nameLine.append(el('span', `${durSec.toFixed(2)}s`, 'vc-audio-dur'));
      meta.append(nameLine);
      if (ov) {
        meta.append(el('div', `已替换 · ${ov.name || '自定义音频'}`, 'vc-audio-desc is-bound'));
      } else if (a.label) {
        meta.append(el('div', a.label, 'vc-audio-desc'));
      }
      const wave = document.createElement('canvas');
      wave.className = 'vc-audio-wave';
      wave.width = 184;
      wave.height = 48;
      const profile = computeSfxProfile(a, 24);
      drawSfxWave(wave, profile, -1);
      let rafId = 0;
      const trigger = () => {
        if (rafId) cancelAnimationFrame(rafId);
        let ms = 680;
        if (ov && ov.assetPath && workbench?.playAudioFile) {
          workbench.playAudioFile(ov.assetPath);
        } else {
          ms = playSfxVisual(a, getParentIframe?.());
        }
        const animMs = Math.max(240, ms - 40);
        row.classList.add('is-playing');
        const t0 = performance.now();
        const tick = (now) => {
          const p = Math.min(1, (now - t0) / animMs);
          drawSfxWave(wave, profile, p);
          if (p < 1) {
            rafId = requestAnimationFrame(tick);
          } else {
            rafId = 0;
            row.classList.remove('is-playing');
            drawSfxWave(wave, profile, -1);
          }
        };
        rafId = requestAnimationFrame(tick);
        return ms;
      };
      playBtn.addEventListener('click', (ev) => { ev.stopPropagation(); trigger(); });
      row.addEventListener('click', (ev) => {
        if (ev.target.closest('button')) return;
        ev.stopPropagation();
        trigger();
      });
      const replaceBtn = el('button', '⇄', 'vc-audio-edit');
      replaceBtn.type = 'button';
      replaceBtn.title = '选择本地音频替换此音效（也可直接拖线到此槽位）';
      replaceBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        workbench?.pickAndReplace?.(item.path, 'audio', slotId, { kind: a.kind || 'webaudio', src: a.src || '' });
      });
      const editBtn = el('button', '✎', 'vc-audio-edit');
      editBtn.type = 'button';
      editBtn.title = `跳转到第 ${a.line || 1} 行编辑音效参数`;
      editBtn.addEventListener('click', (ev) => { ev.stopPropagation(); host?.open?.(item.path, a.line); });
      row.append(portIn, playBtn, meta, wave, replaceBtn);
      if (ov) {
        const resetBtn = el('button', '↺', 'vc-audio-edit is-reset');
        resetBtn.type = 'button';
        resetBtn.title = '恢复默认音效';
        resetBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          workbench?.resetSlot?.(item.path, 'audio', slotId);
        });
        row.append(resetBtn);
      }
      row.append(editBtn);
      list.append(row);
      rowControls.push(trigger);
    }
    playAllBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      if (playAllBtn.classList.contains('is-active')) {
        seqToken++;
        playAllBtn.classList.remove('is-active');
        playAllBtn.textContent = '▶ 全部连播';
        return;
      }
      const myToken = ++seqToken;
      playAllBtn.classList.add('is-active');
      playAllBtn.textContent = '■ 停止';
      for (const run of rowControls) {
        if (seqToken !== myToken) break;
        const ms = run();
        await new Promise(r => setTimeout(r, Math.min(720, Math.max(240, ms))));
      }
      if (seqToken === myToken) {
        playAllBtn.classList.remove('is-active');
        playAllBtn.textContent = '▶ 全部连播';
      }
    });
    body.append(list);
  }

  function parseCssColor(colorStr) {
    const raw = String(colorStr || '').trim();
    const hm = raw.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
    if (hm) {
      const h = hm[1];
      if (h.length === 3) return { hex: '#' + h[0] + h[0] + h[1] + h[1] + h[2] + h[2], alpha: null };
      if (h.length === 6) return { hex: '#' + h, alpha: null };
      const a = parseInt(h.slice(6, 8), 16) / 255;
      return { hex: '#' + h.slice(0, 6), alpha: Number(a.toFixed(2)) };
    }
    const rm = raw.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([0-9.]+))?\s*\)$/i);
    if (rm) {
      const to2 = (n) => Math.max(0, Math.min(255, Number(n) || 0)).toString(16).padStart(2, '0');
      const hex = `#${to2(rm[1])}${to2(rm[2])}${to2(rm[3])}`;
      const alpha = rm[4] !== undefined ? Number(rm[4]) : null;
      return { hex, alpha: Number.isFinite(alpha) && alpha < 1 ? alpha : null };
    }
    return { hex: '#38bdf8', alpha: null };
  }

  function formatColorWithAlpha(hex6, alpha) {
    if (alpha === null || alpha === undefined || alpha >= 1) return hex6;
    const h = hex6.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function renderHtmlPaletteBody(body, item, host, refreshParent) {
    body.replaceChildren();
    const palette = Array.isArray(item.htmlData?.palette) ? item.htmlData.palette : [];
    const toolbar = el('div', null, 'vc-sub-bar');
    const statusMeta = el('span', '点色块改色 · 实时写入源码', 'vc-sub-meta');
    const savedPill = el('span', '已同步 ✓', 'vc-sync-pill');
    savedPill.hidden = true;
    toolbar.append(statusMeta, savedPill);
    body.append(toolbar);
    let pillTimer = 0;
    const flashSynced = () => {
      clearTimeout(pillTimer);
      savedPill.hidden = false;
      savedPill.classList.remove('is-pop');
      void savedPill.offsetWidth;
      savedPill.classList.add('is-pop');
      pillTimer = setTimeout(() => { savedPill.hidden = true; }, 1800);
    };

    const grid = el('div', null, 'vc-swatch-grid');
    for (const c of palette) {
      const parsed = parseCssColor(c.value);
      const tile = el('div', null, 'vc-swatch-tile');
      const block = el('label', null, 'vc-swatch-block');
      const fill = el('span', null, 'vc-swatch-fill');
      fill.style.background = c.value;
      block.title = `点击可视化修改 ${c.name}（当前 ${c.value}）`;
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.className = 'vc-swatch-input';
      picker.value = parsed.hex;
      const valEl = el('div', c.value, 'vc-swatch-val');
      picker.addEventListener('input', (ev) => {
        ev.stopPropagation();
        const liveVal = formatColorWithAlpha(picker.value, parsed.alpha);
        fill.style.background = liveVal;
        valEl.textContent = liveVal;
      });
      picker.addEventListener('change', async (ev) => {
        ev.stopPropagation();
        const nextVal = formatColorWithAlpha(picker.value, parsed.alpha);
        fill.style.background = nextVal;
        valEl.textContent = nextVal;
        if (!host?.read || !host?.writeText) return;
        try {
          const r = await host.read(item.path, 1536 * 1024);
          const escapedVar = c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp(`(${escapedVar}\\s*:\\s*)([^;}\\r\\n]+)`);
          if (re.test(r.text)) {
            const nextText = r.text.replace(re, `$1${nextVal}`);
            await host.writeText(item.path, nextText);
            c.value = nextVal;
            tile.classList.add('is-updated');
            setTimeout(() => tile.classList.remove('is-updated'), 650);
            flashSynced();
            refreshParent?.();
          }
        } catch {}
      });
      block.append(fill, picker);
      const info = el('div', null, 'vc-swatch-info');
      const nameBtn = el('button', c.name.replace(/^--/, ''), 'vc-swatch-label');
      nameBtn.type = 'button';
      nameBtn.title = `跳转到第 ${c.line || 1} 行`;
      nameBtn.addEventListener('click', (ev) => { ev.stopPropagation(); host?.open?.(item.path, c.line); });
      info.append(nameBtn, valEl);
      tile.append(block, info);
      grid.append(tile);
    }
    body.append(grid);
  }

  function renderSingleSfxNode(body, item, host, getParentIframe, workbench) {
    body.replaceChildren();
    const a = item.sfxItem;
    if (!a) return null;
    const slotId = item.slotId || ((a.obj ? a.obj + '.' : '') + a.name);
    const ov = item.override || null;
    const wrap = el('div', null, 'vc-mini-node is-sfx' + (ov ? ' is-overridden' : ''));
    wrap.dataset.slotAccept = 'audio';
    wrap.dataset.slotType = 'audio';
    wrap.dataset.slotId = slotId;
    wrap.dataset.htmlPath = item.path;
    wrap.dataset.slotKind = a.kind || 'webaudio';
    if (a.src) wrap.dataset.slotSrc = a.src;

    const portIn = el('span', null, 'vc-node-port-in is-audio' + (ov ? ' is-bound' : ''));
    portIn.title = ov ? `已绑定音频：${ov.name}（可重新拖线替换）` : '音效输入端：从音频素材节点拖线至此替换';
    portIn.dataset.slotAccept = 'audio';
    portIn.dataset.slotType = 'audio';
    portIn.dataset.slotId = slotId;
    portIn.dataset.htmlPath = item.path;
    portIn.dataset.slotKind = a.kind || 'webaudio';
    if (a.src) portIn.dataset.slotSrc = a.src;

    const playBtn = el('button', null, 'vc-audio-play');
    playBtn.type = 'button';
    playBtn.innerHTML = '<span class="vc-play-ico">▶</span>';
    playBtn.title = ov ? `试听替换音效：${ov.name}` : `试听 ${a.name}`;

    const meta = el('div', null, 'vc-audio-meta');
    const nameLine = el('div', null, 'vc-audio-name-row');
    nameLine.append(el('span', a.name, 'vc-audio-name'));
    const durSec = sfxDurationSec(a);
    nameLine.append(el('span', `${durSec.toFixed(2)}s`, 'vc-audio-dur'));
    meta.append(nameLine);
    if (ov) {
      meta.append(el('div', `已替换 · ${ov.name || '自定义音频'}`, 'vc-audio-desc is-bound'));
    } else if (a.label) {
      meta.append(el('div', a.label, 'vc-audio-desc'));
    }

    const wave = document.createElement('canvas');
    wave.className = 'vc-audio-wave is-compact';
    wave.width = 112;
    wave.height = 36;
    const profile = computeSfxProfile(a, 16);
    drawSfxWave(wave, profile, -1);
    let rafId = 0;
    const trigger = () => {
      if (rafId) cancelAnimationFrame(rafId);
      let ms = 680;
      if (ov && ov.assetPath && workbench?.playAudioFile) {
        workbench.playAudioFile(ov.assetPath);
      } else {
        ms = playSfxVisual(a, getParentIframe?.());
      }
      const animMs = Math.max(240, ms - 40);
      wrap.classList.add('is-playing');
      const t0 = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - t0) / animMs);
        drawSfxWave(wave, profile, p);
        if (p < 1) {
          rafId = requestAnimationFrame(tick);
        } else {
          rafId = 0;
          wrap.classList.remove('is-playing');
          drawSfxWave(wave, profile, -1);
        }
      };
      rafId = requestAnimationFrame(tick);
      return ms;
    };
    playBtn.addEventListener('click', (ev) => { ev.stopPropagation(); trigger(); });

    const acts = el('div', null, 'vc-inline-acts');
    const replaceBtn = el('button', '⇄', 'vc-audio-edit');
    replaceBtn.type = 'button';
    replaceBtn.title = '选择本地音频替换此音效（也可直接拖线到此节点）';
    replaceBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      workbench?.pickAndReplace?.(item.path, 'audio', slotId, { kind: a.kind || 'webaudio', src: a.src || '' });
    });
    acts.append(replaceBtn);
    if (ov) {
      const resetBtn = el('button', '↺', 'vc-audio-edit is-reset');
      resetBtn.type = 'button';
      resetBtn.title = '恢复默认音效';
      resetBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        workbench?.resetSlot?.(item.path, 'audio', slotId);
      });
      acts.append(resetBtn);
    }
    const editBtn = el('button', '✎', 'vc-audio-edit');
    editBtn.type = 'button';
    editBtn.title = `跳转到第 ${a.line || 1} 行编辑音效参数`;
    editBtn.addEventListener('click', (ev) => { ev.stopPropagation(); host?.open?.(item.path, a.line); });
    acts.append(editBtn);

    const sfxMeta = { kind: a.kind || 'webaudio', src: a.src || '' };
    portIn.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); });
    portIn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (ov) workbench?.showSlotMenu?.(ev.clientX, ev.clientY, item.path, 'audio', slotId, sfxMeta, ov);
      else workbench?.pickAndReplace?.(item.path, 'audio', slotId, sfxMeta);
    });
    const onSfxCtx = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      workbench?.showSlotMenu?.(ev.clientX, ev.clientY, item.path, 'audio', slotId, sfxMeta, ov);
    };
    portIn.addEventListener('contextmenu', onSfxCtx);
    wrap.addEventListener('contextmenu', onSfxCtx);

    wrap.append(portIn, playBtn, meta, wave, acts);
    body.append(wrap);
    return trigger;
  }

  function renderSingleSlotNode(body, item, host, workbench) {
    body.replaceChildren();
    const s = item.slotItem;
    if (!s) return;
    const ov = s.override || null;
    const svgToDataUrl = (raw) => {
      let markup = String(raw || '').trim();
      if (!markup) return '';
      if (!/\bxmlns\s*=/i.test(markup)) {
        markup = markup.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
      }
      markup = markup.replace(/currentColor/gi, '#e2e8f0');
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
    };
    const wrap = el('div', null, 'vc-mini-node is-slot' + (ov ? ' is-overridden' : ''));
    wrap.dataset.slotAccept = 'any';
    wrap.dataset.slotType = 'visual';
    wrap.dataset.slotId = s.id;
    wrap.dataset.htmlPath = item.path;
    wrap.dataset.slotKind = s.kind || 'bg';
    if (s.src) wrap.dataset.slotSrc = s.src;

    const portIn = el('span', null, 'vc-node-port-in is-image' + (ov ? ' is-bound' : ''));
    portIn.title = ov ? `已绑定素材：${ov.name}（点击或右键可断开/替换）` : '素材输入端：点击选择替换，或拖入任意素材节点连线';
    portIn.dataset.slotAccept = 'any';
    portIn.dataset.slotType = 'visual';
    portIn.dataset.slotId = s.id;
    portIn.dataset.htmlPath = item.path;
    portIn.dataset.slotKind = s.kind || 'bg';
    if (s.src) portIn.dataset.slotSrc = s.src;

    const thumb = el('div', null, 'vc-slot-thumb');
    if (ov?.assetPath && host?.resolve) {
      thumb.textContent = '…';
      host.resolve(ov.assetPath).then((res) => {
        if (res?.ok && res.url) {
          const im = document.createElement('img');
          im.src = res.url;
          im.alt = ov.name || '';
          thumb.replaceChildren(im);
        }
      }).catch(() => {});
    } else if (s.kind === 'svg' && s.svg) {
      thumb.classList.add('is-svg');
      const im = document.createElement('img');
      im.src = svgToDataUrl(s.svg);
      im.alt = s.label || '';
      thumb.replaceChildren(im);
    } else if ((s.kind === 'img' || s.kind === 'url') && s.src && (s.src.startsWith('data:') || /^https?:\/\//i.test(s.src))) {
      const im = document.createElement('img');
      im.src = s.src;
      im.alt = s.label || '';
      thumb.replaceChildren(im);
    } else if (s.resolvedPath && host?.resolve) {
      thumb.textContent = '…';
      host.resolve(s.resolvedPath).then((res) => {
        if (res?.ok && res.url) {
          const im = document.createElement('img');
          im.src = res.url;
          im.alt = s.label || '';
          thumb.replaceChildren(im);
        } else {
          thumb.textContent = s.kind === 'bg' ? '🖼' : '❖';
        }
      }).catch(() => {
        thumb.textContent = s.kind === 'bg' ? '🖼' : '❖';
      });
    } else if (s.kind === 'bg' && s.bgCss) {
      thumb.classList.add('is-bg');
      thumb.style.background = s.bgCss;
      thumb.title = s.bgCss;
    } else {
      thumb.textContent = s.kind === 'bg' ? '🖼' : s.kind === 'svg' ? '✦' : '❖';
    }

    const meta = el('div', null, 'vc-slot-meta');
    meta.append(el('div', s.label || s.id, 'vc-slot-name'));
    meta.append(el('div', ov ? `已替换 · ${ov.name || '自定义素材'}` : (s.desc || '拖线或点击替换'), 'vc-slot-sub' + (ov ? ' is-bound' : '')));

    const acts = el('div', null, 'vc-inline-acts');
    const repBtn = el('button', '⇄', 'vc-audio-edit');
    repBtn.type = 'button';
    repBtn.title = '选择本地素材替换此素材槽（支持图片/SVG/视频/音频等）';
    const slotMeta = { kind: s.kind || 'bg', src: s.src || '' };
    repBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      workbench?.pickAndReplace?.(item.path, 'visual', s.id, slotMeta);
    });
    acts.append(repBtn);
    if (ov) {
      const rstBtn = el('button', '↺', 'vc-audio-edit is-reset');
      rstBtn.type = 'button';
      rstBtn.title = '恢复原始素材';
      rstBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        workbench?.resetSlot?.(item.path, 'visual', s.id);
      });
      acts.append(rstBtn);
    }

    portIn.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); });
    portIn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (ov) workbench?.showSlotMenu?.(ev.clientX, ev.clientY, item.path, 'visual', s.id, slotMeta, ov);
      else workbench?.pickAndReplace?.(item.path, 'visual', s.id, slotMeta);
    });
    const onSlotCtx = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      workbench?.showSlotMenu?.(ev.clientX, ev.clientY, item.path, 'visual', s.id, slotMeta, ov);
    };
    portIn.addEventListener('contextmenu', onSlotCtx);
    wrap.addEventListener('contextmenu', onSlotCtx);

    wrap.append(portIn, thumb, meta, acts);
    body.append(wrap);
  }

  function renderSingleColorNode(body, item, host, refreshParent) {
    body.replaceChildren();
    const c = item.colorItem;
    if (!c) return;
    const parsed = parseCssColor(c.value);
    const wrap = el('div', null, 'vc-mini-node is-color');
    const block = el('label', null, 'vc-color-chip');
    const fill = el('span', null, 'vc-color-chip-fill');
    fill.style.background = c.value;
    block.title = `点击可视化修改 ${c.name}（当前 ${c.value}）`;
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.className = 'vc-swatch-input';
    picker.value = parsed.hex;
    const valEl = el('div', c.value, 'vc-swatch-val');
    picker.addEventListener('input', (ev) => {
      ev.stopPropagation();
      const liveVal = formatColorWithAlpha(picker.value, parsed.alpha);
      fill.style.background = liveVal;
      valEl.textContent = liveVal;
    });
    picker.addEventListener('change', async (ev) => {
      ev.stopPropagation();
      const nextVal = formatColorWithAlpha(picker.value, parsed.alpha);
      fill.style.background = nextVal;
      valEl.textContent = nextVal;
      if (!host?.read || !host?.writeText) return;
      try {
        const r = await host.read(item.path, 1536 * 1024);
        const escapedVar = c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(${escapedVar}\\s*:\\s*)([^;}\\r\\n]+)`);
        if (re.test(r.text)) {
          const nextText = r.text.replace(re, `$1${nextVal}`);
          await host.writeText(item.path, nextText);
          c.value = nextVal;
          wrap.classList.add('is-updated');
          setTimeout(() => wrap.classList.remove('is-updated'), 650);
          refreshParent?.();
        }
      } catch {}
    });
    block.append(fill, picker);

    const meta = el('div', null, 'vc-slot-meta');
    meta.append(el('div', c.name.replace(/^--/, ''), 'vc-slot-name'));
    meta.append(valEl);

    const acts = el('div', null, 'vc-inline-acts');
    const editBtn = el('button', '✎', 'vc-audio-edit');
    editBtn.type = 'button';
    editBtn.title = `跳转到第 ${c.line || 1} 行`;
    editBtn.addEventListener('click', (ev) => { ev.stopPropagation(); host?.open?.(item.path, c.line); });
    acts.append(editBtn);

    wrap.append(block, meta, acts);
    body.append(wrap);
  }

  function buildLevelMiniSvg(lv) {
    const s = svg('svg', { viewBox: '0 0 1200 720', class: 'vc-lv-svg' });
    s.append(svg('rect', { x: 0, y: 0, width: 1200, height: 720, fill: '#060b1c', rx: 24 }));
    const seed = String(lv.name || 'lv').split('').reduce((a, c, idx) => a + c.charCodeAt(0) * (idx + 7), 13);
    for (let i = 0; i < 14; i++) {
      const sx = ((seed * (i + 3) * 97) % 1140) + 30;
      const sy = ((seed * (i + 5) * 61) % 660) + 30;
      const sr = (i % 3 === 0) ? 4 : 2.5;
      s.append(svg('circle', { cx: sx, cy: sy, r: sr, fill: '#cbd5e1', 'fill-opacity': 0.22 + (i % 4) * 0.08 }));
    }
    if (lv.sling && lv.gate) {
      const mx = (lv.sling.x + lv.gate.x) * 0.5;
      const my = Math.min(lv.sling.y, lv.gate.y) - 90;
      s.append(svg('path', { d: `M${lv.sling.x},${lv.sling.y} Q${mx},${my} ${lv.gate.x},${lv.gate.y}`, fill: 'none', stroke: 'rgba(148,163,184,0.22)', 'stroke-width': 5, 'stroke-dasharray': '14 14' }));
    }
    for (const b of (lv.bodies || [])) {
      s.append(svg('circle', { cx: b.x, cy: b.y, r: Math.min(250, b.r * 3.1), fill: b.color, 'fill-opacity': 0.06, stroke: b.color, 'stroke-opacity': 0.28, 'stroke-width': 5, 'stroke-dasharray': '14 14' }));
      s.append(svg('circle', { cx: b.x, cy: b.y, r: b.r, fill: b.kind === 'B' ? '#05070d' : b.color, stroke: b.color, 'stroke-width': b.kind === 'B' ? 12 : 4 }));
    }
    if (lv.sling) {
      s.append(svg('circle', { cx: lv.sling.x, cy: lv.sling.y, r: 42, fill: '#fbbf24', 'fill-opacity': 0.14 }));
      s.append(svg('circle', { cx: lv.sling.x, cy: lv.sling.y, r: 22, fill: '#fbbf24', stroke: '#fef08a', 'stroke-width': 8 }));
    }
    if (lv.gate) {
      s.append(svg('circle', { cx: lv.gate.x, cy: lv.gate.y, r: lv.gate.r + 22, fill: '#22d3ee', 'fill-opacity': 0.12, stroke: '#22d3ee', 'stroke-width': 8 }));
      s.append(svg('circle', { cx: lv.gate.x, cy: lv.gate.y, r: lv.gate.r, fill: '#0ea5e9', 'fill-opacity': 0.45 }));
    }
    return s;
  }

  function renderHtmlVisualsBody(body, item, host, getParentIframe, workbench) {
    body.replaceChildren();
    const data = item.htmlData || {};
    const levels = Array.isArray(data.levels) ? data.levels : [];
    const visuals = Array.isArray(data.visuals) ? data.visuals : [];
    const slots = Array.isArray(data.slots) ? data.slots : [];
    const svgs = visuals.filter(v => v.kind === 'svg' && v.snippet);
    const hasCanvas = visuals.some(v => v.kind === 'canvas');

    const tabs = [];
    if (levels.length) tabs.push({ id: 'levels', label: `关卡 ${levels.length}` });
    if (hasCanvas) tabs.push({ id: 'canvas', label: '实时画面' });
    if (svgs.length) tabs.push({ id: 'svgs', label: `SVG ${svgs.length}` });
    if (!tabs.length) {
      body.append(el('div', '未检测到可预览的关卡或图形', 'vc-empty'));
      return;
    }
    let activeTab = tabs[0].id;

    const topBar = el('div', null, 'vc-sub-bar');
    const seg = el('div', null, 'vc-seg');
    const rightSlot = el('div', null, 'vc-seg-right');
    topBar.append(seg, rightSlot);
    const content = el('div', null, 'vc-seg-body');
    body.append(topBar, content);

    const panes = {};
    let triggerCapture = null;

    if (slots.length) {
      const slotList = el('div', null, 'vc-slot-list');
      for (const s of slots) {
        const ov = s.override || null;
        const row = el('div', null, 'vc-slot-row' + (ov ? ' is-overridden' : ''));
        row.dataset.slotAccept = 'image';
        row.dataset.slotType = 'visual';
        row.dataset.slotId = s.id;
        row.dataset.htmlPath = item.path;
        row.dataset.slotKind = s.kind || 'bg';
        if (s.src) row.dataset.slotSrc = s.src;

        const portIn = el('span', null, 'vc-slot-port is-image' + (ov ? ' is-bound' : ''));
        portIn.title = ov ? `已绑定图片：${ov.name}（可重新拖线替换）` : '视觉输入端：从图片素材节点拖线至此替换';
        portIn.dataset.slotAccept = 'image';
        portIn.dataset.slotType = 'visual';
        portIn.dataset.slotId = s.id;
        portIn.dataset.htmlPath = item.path;
        portIn.dataset.slotKind = s.kind || 'bg';
        if (s.src) portIn.dataset.slotSrc = s.src;

        const thumb = el('div', null, 'vc-slot-thumb');
        if (ov?.assetPath && host?.resolve) {
          thumb.textContent = '…';
          host.resolve(ov.assetPath).then((res) => {
            if (res?.ok && res.url) {
              const im = document.createElement('img');
              im.src = res.url;
              im.alt = ov.name || '';
              thumb.replaceChildren(im);
            }
          }).catch(() => {});
        } else {
          thumb.textContent = s.kind === 'bg' ? '🖼' : s.kind === 'svg' ? '✦' : '❖';
        }

        const meta = el('div', null, 'vc-slot-meta');
        meta.append(el('div', s.label || s.id, 'vc-slot-name'));
        meta.append(el('div', ov ? `已替换 · ${ov.name || '自定义素材'}` : (s.desc || '拖线或点击替换素材'), 'vc-slot-sub' + (ov ? ' is-bound' : '')));

        const acts = el('div', null, 'vc-slot-acts');
        const repBtn = el('button', '替换', 'vc-sub-btn');
        repBtn.type = 'button';
        repBtn.title = '选择本地图片替换此素材槽（也可直接从图片节点拖线过来）';
        repBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          workbench?.pickAndReplace?.(item.path, 'visual', s.id, { kind: s.kind || 'bg', src: s.src || '' });
        });
        acts.append(repBtn);
        if (ov) {
          const rstBtn = el('button', '恢复', 'vc-sub-btn is-reset');
          rstBtn.type = 'button';
          rstBtn.title = '恢复原始素材';
          rstBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            workbench?.resetSlot?.(item.path, 'visual', s.id);
          });
          acts.append(rstBtn);
        }
        row.append(portIn, thumb, meta, acts);
        slotList.append(row);
      }
      panes.slots = { el: slotList };
    }

    if (hasCanvas) {
      const snapBox = el('div', null, 'vc-snap-box');
      const capBtn = el('button', '📷 截取画面', 'vc-sub-btn');
      capBtn.type = 'button';
      const frameWrap = el('div', null, 'vc-snap-frame');
      const snapImg = document.createElement('img');
      snapImg.className = 'vc-snap-img';
      snapImg.hidden = true;
      const flash = el('div', null, 'vc-snap-flash');
      frameWrap.append(snapImg, flash);
      const snapHint = el('div', '点击「截取画面」同步当前渲染帧', 'vc-snap-hint');
      const capture = () => {
        const ifr = getParentIframe?.();
        if (!ifr?.contentWindow) return;
        const reqId = 'cap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        const onMsg = (ev) => {
          if (ev.data?.type === 'allde:canvasSnapshot' && ev.data.id === reqId) {
            window.removeEventListener('message', onMsg);
            if (ev.data.dataUrl) {
              snapImg.src = ev.data.dataUrl;
              snapImg.hidden = false;
              snapHint.hidden = true;
              flash.classList.remove('is-shutter');
              void flash.offsetWidth;
              flash.classList.add('is-shutter');
            }
          }
        };
        window.addEventListener('message', onMsg);
        setTimeout(() => window.removeEventListener('message', onMsg), 2500);
        try { ifr.contentWindow.postMessage({ type: 'allde:captureCanvas', id: reqId }, '*'); } catch {}
      };
      capBtn.addEventListener('click', (ev) => { ev.stopPropagation(); capture(); });
      snapBox.append(frameWrap, snapHint);
      panes.canvas = { el: snapBox, rightBtn: capBtn };
      triggerCapture = capture;
    }

    if (levels.length) {
      const grid = el('div', null, 'vc-lv-grid');
      levels.forEach((lv, idx) => {
        const cell = el('button', null, 'vc-lv-card');
        cell.type = 'button';
        cell.title = `第 ${idx + 1} 关：${lv.name}（点击跳转第 ${lv.line} 行编辑）`;
        const num = el('span', String(idx + 1).padStart(2, '0'), 'vc-lv-num');
        const foot = el('div', null, 'vc-lv-foot');
        foot.append(num, el('span', lv.name, 'vc-lv-name'));
        cell.append(buildLevelMiniSvg(lv), foot);
        cell.addEventListener('click', (ev) => { ev.stopPropagation(); host?.open?.(item.path, lv.line); });
        grid.append(cell);
      });
      panes.levels = { el: grid };
    }

    if (svgs.length) {
      const grid = el('div', null, 'vc-svg-grid');
      for (const s of svgs) {
        const cell = el('button', null, 'vc-svg-card');
        cell.type = 'button';
        cell.title = `${s.name}（点击跳转第 ${s.line} 行编辑）`;
        const prev = el('div', '', 'vc-svg-preview');
        prev.innerHTML = String(s.snippet || '').replace(/<script\b[\s\S]*?<\/script>/gi, '');
        cell.append(prev, el('div', s.name, 'vc-lv-name'));
        cell.addEventListener('click', (ev) => { ev.stopPropagation(); host?.open?.(item.path, s.line); });
        grid.append(cell);
      }
      panes.svgs = { el: grid };
    }

    const tabBtns = new Map();
    const switchTab = (id) => {
      activeTab = id;
      for (const [tid, b] of tabBtns.entries()) b.classList.toggle('is-active', tid === id);
      content.replaceChildren();
      rightSlot.replaceChildren();
      const pane = panes[id];
      if (pane) {
        pane.el.classList.remove('vc-pane-fade');
        void pane.el.offsetWidth;
        pane.el.classList.add('vc-pane-fade');
        content.append(pane.el);
        if (pane.rightBtn) rightSlot.append(pane.rightBtn);
      }
      if (id === 'canvas' && triggerCapture) setTimeout(triggerCapture, 120);
    };
    for (const t of tabs) {
      const b = el('button', t.label, 'vc-seg-btn');
      b.type = 'button';
      b.addEventListener('click', (ev) => { ev.stopPropagation(); switchTab(t.id); });
      seg.append(b);
      tabBtns.set(t.id, b);
    }
    switchTab(activeTab);
  }

  let activeVisualModal = null;
  function openVisualModal(item, host) {
    if (!item || !item.path) return;
    if (activeVisualModal) {
      activeVisualModal.remove();
      activeVisualModal = null;
    }
    const meta = detectVisualKind(item.path) || { kind: 'file', badge: 'FILE', label: '预览' };
    const modal = el('div', null, 'vc-modal');
    const box = el('div', null, 'vc-modal-box');
    const head = el('div', null, 'vc-modal-head');
    const badge = el('span', meta.badge, 'vc-card-badge is-' + meta.kind);
    const title = el('span', item.title || basenameOf(item.path), 'vc-modal-title');
    title.title = item.path;
    const sub = el('span', item.nodeName ? `来自节点：${item.nodeName}` : item.path, 'vc-modal-sub');
    const acts = el('div', null, 'vc-card-acts');
    const refreshBtn = el('button', '刷新', 'vc-card-btn');
    refreshBtn.type = 'button';
    const editBtn = meta.editable && host?.read && host?.writeText ? el('button', '快速编辑', 'vc-card-btn') : null;
    if (editBtn) editBtn.type = 'button';
    const revealBtn = el('button', '定位文件', 'vc-card-btn');
    revealBtn.type = 'button';
    const openBtn = el('button', '编辑器打开', 'vc-card-btn');
    openBtn.type = 'button';
    const closeBtn = el('button', '关闭 ✕', 'vc-card-btn');
    closeBtn.type = 'button';
    if (editBtn) acts.append(editBtn);
    acts.append(refreshBtn, revealBtn, openBtn, closeBtn);
    head.append(badge, title, sub, acts);

    const body = el('div', null, 'vc-modal-body');
    box.append(head, body);
    modal.append(box);

    let editing = false;
    const renderBody = (bust) => {
      editing = false;
      if (editBtn) editBtn.textContent = '快速编辑';
      body.replaceChildren();
      const R = window.AllDeRich;
      if (!R || !host) {
        body.append(el('div', '当前窗口未连接预览通道', 'vc-empty'));
        return;
      }
      const ref = { path: item.path, updatedAt: bust || item.updatedAt || Date.now() };
      const node = R.render(ref, host, { height: '100%', headless: true, fresh: Boolean(bust) });
      body.append(node);
    };
    renderBody(item.updatedAt);

    if (editBtn) {
      editBtn.addEventListener('click', async () => {
        if (editing) { renderBody(Date.now()); return; }
        editing = true;
        editBtn.textContent = '返回预览';
        body.replaceChildren(el('div', '正在读取源码…', 'vc-empty'));
        try {
          const r = await host.read(item.path, 1024 * 1024);
          const wrap = el('div', null, 'vc-quick-edit');
          const bar = el('div', null, 'vc-quick-edit-bar');
          const statusEl = el('span', r.truncated ? '文件较大，仅载入前段，建议用编辑器打开' : '直接修改后点击保存即可实时刷新预览', 'vc-quick-edit-hint');
          const saveBtn = el('button', '保存并刷新预览', 'vc-card-btn is-primary');
          saveBtn.type = 'button';
          bar.append(statusEl, saveBtn);
          const ta = document.createElement('textarea');
          ta.className = 'vc-quick-edit-ta';
          ta.spellcheck = false;
          ta.value = String(r.text || '');
          saveBtn.addEventListener('click', async () => {
            saveBtn.disabled = true;
            statusEl.textContent = '正在保存…';
            try {
              await host.writeText(item.path, ta.value);
              await host.resolveFresh?.(item.path);
              renderBody(Date.now());
            } catch (err) {
              saveBtn.disabled = false;
              statusEl.textContent = '保存失败：' + String(err?.message || err);
            }
          });
          wrap.append(bar, ta);
          body.replaceChildren(wrap);
        } catch (err) {
          body.replaceChildren(el('div', '读取失败：' + String(err?.message || err), 'vc-empty'));
        }
      });
    }

    const close = () => {
      document.removeEventListener('keydown', onEsc, true);
      modal.remove();
      if (activeVisualModal === modal) activeVisualModal = null;
    };
    const onEsc = ev => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); }
    };
    refreshBtn.addEventListener('click', () => renderBody(Date.now()));
    revealBtn.addEventListener('click', () => host?.reveal?.(item.path));
    openBtn.addEventListener('click', () => host?.open?.(item.path));
    closeBtn.addEventListener('click', close);
    modal.addEventListener('click', ev => { if (ev.target === modal) close(); });
    document.addEventListener('keydown', onEsc, true);
    document.body.append(modal);
    activeVisualModal = modal;
  }

  function createVisualCardsManager(layerEl, opts = {}) {
    const entries = new Map();
    const layout = new Map();
    const hiddenKeys = new Set();
    const collapsedKeys = new Set();
    const manualKeys = new Set();
    const visualGroups = new Map();
    const collapsedGroups = new Set();
    const groupLayer = el('div', null, 'vc-group-layer');
    if (layerEl) layerEl.prepend(groupLayer);
    const invalidKeys = new Map();
    const htmlInspectCache = new Map();
    const importedAssets = new Map();
    const STORAGE_KEY = 'allde:workbench:assets:v1';
    let lastSyncItems = [];
    let lastNodePos = {};
    let lastAutoLayoutSig = '';
    let dragState = null;
    let groupDragState = null;
    let wireState = null;
    let wirePopover = null;
    let dropOverlay = null;
    let selectedVisualKey = null;
    const COLLAPSED_H = 34;
    const KIND_RANK = { html: 0, 'html-visuals': 1, 'sfx-node': 2, 'slot-node': 3, 'color-node': 4, image: 5, audio: 6, video: 7, pdf: 8 };

    const getHost = () => opts.getHost?.() || null;
    const getView = () => opts.getView?.() || { x: 0, y: 0, k: 1 };
    const getStageEl = () => opts.stageEl || layerEl?.parentElement || null;
    const notify = (msg, isErr) => { if (opts.toast) opts.toast(msg, isErr); };
    const normPathKey = (p) => String(p || '').trim().replace(/\\/g, '/').toLowerCase();
    const isRenderablePath = (p) => {
      const s = String(p || '').trim();
      if (!s || /^(?:null|undefined)$/i.test(s)) return false;
      return /^[a-zA-Z]:[\\/]/.test(s) || /^\/[^/]/.test(s) || /^https?:\/\//i.test(s) || /^data:/i.test(s);
    };
    let invalidSyncTimer = 0;
    const markInvalidArtifact = (key, rev) => {
      if (!key) return;
      const nextRev = rev || 1;
      if (invalidKeys.get(key) === nextRev) return;
      invalidKeys.set(key, nextRev);
      if (!invalidSyncTimer) invalidSyncTimer = setTimeout(() => { invalidSyncTimer = 0; sync(lastSyncItems, lastNodePos); }, 0);
    };
    const selectVisualCard = (key) => {
      if (selectedVisualKey && entries.has(selectedVisualKey)) {
        entries.get(selectedVisualKey).el.classList.remove('is-selected');
      }
      selectedVisualKey = key || null;
      if (selectedVisualKey && entries.has(selectedVisualKey)) {
        entries.get(selectedVisualKey).el.classList.add('is-selected');
        opts.onSelectCard?.(selectedVisualKey);
      }
      opts.onLayoutChange?.();
    };
    const removeImportedAssetWithUndo = (key) => {
      const rec = importedAssets.get(key);
      if (!rec) return false;
      const snapRec = { ...rec };
      const snapGeom = layout.get(key) ? { ...layout.get(key) } : null;
      const doRemove = () => {
        if (selectedVisualKey === key) selectedVisualKey = null;
        importedAssets.delete(key);
        persistImportedAssets();
        sync(lastSyncItems, lastNodePos);
      };
      const doRestore = () => {
        importedAssets.set(key, { ...snapRec });
        if (snapGeom) { layout.set(key, { ...snapGeom }); manualKeys.add(key); }
        persistImportedAssets();
        sync(lastSyncItems, lastNodePos);
      };
      doRemove();
      opts.record?.('移除素材节点', doRestore, doRemove);
      notify('已移除素材节点（Ctrl+Z 可撤销）');
      return true;
    };

    const loadPersistedAssets = () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(arr)) return;
        for (const a of arr.slice(0, 40)) {
          if (!a || !a.path) continue;
          const k = normPathKey(a.path);
          importedAssets.set(k, a);
          if (Number.isFinite(a.x) && Number.isFinite(a.y)) {
            const meta = detectVisualKind(a.path);
            if (meta) {
              layout.set(k, { x: a.x, y: a.y, w: a.w || meta.w, h: a.h || meta.h });
              manualKeys.add(k);
            }
          }
        }
      } catch {}
    };
    const persistImportedAssets = () => {
      try {
        const list = [];
        for (const [k, a] of importedAssets.entries()) {
          const g = layout.get(k);
          list.push({ ...a, x: g?.x ?? a.x, y: g?.y ?? a.y, w: g?.w ?? a.w, h: g?.h ?? a.h });
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 40)));
      } catch {}
    };
    loadPersistedAssets();

    const firstHtmlPathOnCanvas = () => {
      for (const e of entries.values()) {
        if (e.meta.kind === 'html' && e.item?.path) return e.item.path;
      }
      return '';
    };

    const clientToWorld = (clientX, clientY) => {
      const st = getStageEl();
      const rect = st ? st.getBoundingClientRect() : { left: 0, top: 0 };
      const v = getView();
      const k = v.k || 1;
      return {
        x: Math.round((clientX - rect.left - (v.x || 0)) / k),
        y: Math.round((clientY - rect.top - (v.y || 0)) / k)
      };
    };

    const closeWirePopover = () => {
      if (wirePopover) { wirePopover.remove(); wirePopover = null; }
    };

    const registerImportedAsset = (assetInfo, worldPt) => {
      if (!assetInfo?.path) return null;
      const meta = detectVisualKind(assetInfo.path);
      if (!meta) return null;
      const k = normPathKey(assetInfo.path);
      const rec = {
        key: k,
        path: assetInfo.path,
        title: assetInfo.name || basenameOf(assetInfo.path),
        updatedAt: assetInfo.mtime || Date.now(),
        isUserAsset: true,
        x: worldPt?.x,
        y: worldPt?.y,
        w: meta.w,
        h: meta.h
      };
      importedAssets.set(k, rec);
      if (worldPt && Number.isFinite(worldPt.x) && Number.isFinite(worldPt.y)) {
        layout.set(k, { x: Math.round(worldPt.x), y: Math.round(worldPt.y), w: meta.w, h: meta.h });
        manualKeys.add(k);
      }
      persistImportedAssets();
      sync(lastSyncItems, lastNodePos);
      return k;
    };

    const refreshHtmlAfterMutation = async (htmlPath) => {
      const host = getHost();
      const normKey = normPathKey(htmlPath);
      htmlInspectCache.delete(normKey);
      if (host?.inspectHtml) {
        const info = await host.inspectHtml(htmlPath).catch(() => null);
        if (info?.ok) htmlInspectCache.set(normKey, { rev: Date.now(), info, loading: false });
      }
      const parentEntry = entries.get(normKey);
      if (parentEntry) {
        parentEntry.rev = Date.now();
        renderCardBody(parentEntry, parentEntry.rev);
      }
      const audioEntry = entries.get(`${normKey}::audio`);
      const visEntry = entries.get(`${normKey}::visuals`);
      const latestInfo = htmlInspectCache.get(normKey)?.info;
      if (latestInfo) {
        if (audioEntry) { audioEntry.item.htmlData = latestInfo; renderCardBody(audioEntry, Date.now()); }
        if (visEntry) { visEntry.item.htmlData = latestInfo; renderCardBody(visEntry, Date.now()); }
      }
      sync(lastSyncItems, lastNodePos);
    };

    const applySlotReplacement = async (htmlPath, slotType, slotId, slotMeta, assetPath) => {
      const host = getHost();
      if (!host?.replaceAsset) { notify('当前环境暂不支持素材写入替换', true); return; }
      try {
        const res = await host.replaceAsset({ htmlPath, slotType, slotId, slotMeta, assetPath });
        if (res?.ok) {
          await refreshHtmlAfterMutation(htmlPath);
          notify(`已替换「${slotId}」→ ${basenameOf(res.assetPath || assetPath)}，预览已实时刷新`);
        }
      } catch (err) {
        notify('替换素材失败：' + String(err?.message || err), true);
      }
    };

    const resetSlot = async (htmlPath, slotType, slotId) => {
      const host = getHost();
      if (!host?.resetAsset) return;
      try {
        const res = await host.resetAsset({ htmlPath, slotType, slotId });
        if (res?.ok) {
          await refreshHtmlAfterMutation(htmlPath);
          notify(`已恢复「${slotId}」默认素材`);
        }
      } catch (err) {
        notify('恢复默认素材失败：' + String(err?.message || err), true);
      }
    };

    const pickAndReplace = async (htmlPath, slotType, slotId, slotMeta) => {
      const host = getHost();
      if (!host?.pickAsset) { notify('当前环境暂不支持素材选择', true); return; }
      try {
        const res = await host.pickAsset({ kind: slotType === 'audio' ? 'audio' : 'all', multiple: false, htmlPath });
        if (!res?.ok || res.cancelled || !res.assets?.length) return;
        const asset = res.assets[0];
        const parentG = layout.get(normPathKey(htmlPath));
        const pt = parentG ? { x: parentG.x - 280, y: parentG.y } : null;
        registerImportedAsset(asset, pt);
        await applySlotReplacement(htmlPath, slotType, slotId, slotMeta, asset.path);
      } catch (err) {
        notify('导入替换失败：' + String(err?.message || err), true);
      }
    };

    const pickAndImportAssets = async () => {
      const host = getHost();
      if (!host?.pickAsset) { notify('当前环境暂不支持素材导入', true); return; }
      try {
        const htmlPath = firstHtmlPathOnCanvas();
        const res = await host.pickAsset({ kind: 'all', multiple: true, htmlPath });
        if (!res?.ok || res.cancelled || !res.assets?.length) return;
        const st = getStageEl();
        const rect = st ? st.getBoundingClientRect() : { left: 0, top: 0, width: 800, height: 600 };
        const center = clientToWorld(rect.left + rect.width * 0.35, rect.top + rect.height * 0.55);
        res.assets.forEach((a, idx) => {
          registerImportedAsset(a, { x: center.x + idx * 32, y: center.y + idx * 24 });
        });
        notify(`已导入 ${res.assets.length} 个素材节点，拖动节点右侧圆点连线到目标槽位即可替换`);
      } catch (err) {
        notify('导入素材失败：' + String(err?.message || err), true);
      }
    };

    const playAudioFile = async (assetPath) => {
      const host = getHost();
      if (!host?.resolve || !assetPath) return;
      try {
        const r = await host.resolve(assetPath);
        if (r?.ok && r.url) {
          const au = new Audio(r.url);
          au.currentTime = 0;
          au.play().catch(() => {});
        }
      } catch {}
    };

    const showSlotMenu = (cx, cy, htmlPath, slotType, slotId, slotMeta, ov) => {
      if (!opts.showMenu) {
        if (ov) void resetSlot(htmlPath, slotType, slotId);
        else void pickAndReplace(htmlPath, slotType, slotId, slotMeta || {});
        return;
      }
      const items = [
        { head: `${slotType === 'audio' ? '音效槽' : '素材槽'} · ${slotId}` },
        {
          label: '选择本地素材替换…',
          run: () => void pickAndReplace(htmlPath, slotType, slotId, slotMeta || {})
        }
      ];
      if (ov) {
        items.push({
          label: '断开连线并恢复默认',
          danger: true,
          run: () => void resetSlot(htmlPath, slotType, slotId)
        });
      }
      opts.showMenu(cx, cy, items);
    };

    const workbenchApi = { applySlotReplacement, resetSlot, pickAndReplace, playAudioFile, showSlotMenu };

    const openQuickBindMenu = (clientX, clientY, htmlPath, assetKind, assetPath) => {
      closeWirePopover();
      const normKey = normPathKey(htmlPath);
      const info = htmlInspectCache.get(normKey)?.info;
      const items = [];
      if (assetKind !== 'audio') {
        const slots = Array.isArray(info?.slots) && info.slots.length
          ? info.slots
          : [{ id: 'bg:main', kind: 'bg', label: '画布 / 页面背景' }];
        for (const s of slots) items.push({ slotType: 'visual', slotId: s.id, label: s.label || s.id, slotMeta: { kind: s.kind || 'bg', src: s.src || '' } });
      } else if (assetKind === 'audio') {
        for (const a of (info?.audio || [])) {
          const sid = (a.obj ? a.obj + '.' : '') + a.name;
          items.push({ slotType: 'audio', slotId: sid, label: `${a.name}${a.label ? ' · ' + a.label : ''}`, slotMeta: { kind: a.kind || 'webaudio', src: a.src || '' } });
        }
      }
      if (!items.length) {
        notify(assetKind === 'audio' ? '该页面暂未检测到可替换的音效槽位' : '该页面暂未检测到可替换的视觉槽位', true);
        return;
      }
      if (items.length === 1) {
        void applySlotReplacement(htmlPath, items[0].slotType, items[0].slotId, items[0].slotMeta, assetPath);
        return;
      }
      const pop = el('div', null, 'vc-wire-pop');
      pop.style.left = Math.min(window.innerWidth - 250, Math.max(12, clientX + 8)) + 'px';
      pop.style.top = Math.min(window.innerHeight - 260, Math.max(12, clientY + 8)) + 'px';
      pop.append(el('div', `选择要替换的${assetKind === 'audio' ? '音效' : '视觉'}槽位`, 'vc-wire-pop-hd'));
      for (const it of items.slice(0, 12)) {
        const b = el('button', it.label, 'vc-wire-pop-item');
        b.type = 'button';
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          closeWirePopover();
          void applySlotReplacement(htmlPath, it.slotType, it.slotId, it.slotMeta, assetPath);
        });
        pop.append(b);
      }
      const onOutside = (ev) => {
        if (!pop.contains(ev.target)) {
          closeWirePopover();
          window.removeEventListener('pointerdown', onOutside, true);
        }
      };
      setTimeout(() => window.addEventListener('pointerdown', onOutside, true), 0);
      document.body.append(pop);
      wirePopover = pop;
    };

    function renderCardBody(entry, bust) {
      entry.body.replaceChildren();
      try {
        const host = getHost();
        const R = window.AllDeRich;
        const kind = entry.meta.kind;
        const getParentIframe = () => {
          const p = entry.item.parentCardKey ? entries.get(entry.item.parentCardKey) : null;
          return p?.body?.querySelector('iframe') || null;
        };
        const refreshParent = () => {
          const p = entry.item.parentCardKey ? entries.get(entry.item.parentCardKey) : null;
          if (p) renderCardBody(p, Date.now());
        };
        if (kind === 'sfx-node') {
          entry._playTrigger = renderSingleSfxNode(entry.body, entry.item, host, getParentIframe, workbenchApi);
          return;
        }
        if (kind === 'slot-node') {
          renderSingleSlotNode(entry.body, entry.item, host, workbenchApi);
          return;
        }
        if (kind === 'color-node') {
          renderSingleColorNode(entry.body, entry.item, host, refreshParent);
          return;
        }
        if (kind === 'html-audio') {
          renderHtmlAudioBody(entry.body, entry.item, host, getParentIframe, workbenchApi);
          return;
        }
        if (kind === 'html-palette') {
          renderHtmlPaletteBody(entry.body, entry.item, host, refreshParent);
          return;
        }
        if (kind === 'html-visuals') {
          renderHtmlVisualsBody(entry.body, entry.item, host, getParentIframe, workbenchApi);
          return;
        }
        if (!R || !host) {
          entry.body.append(el('div', '等待连接预览通道…', 'vc-empty'));
          return;
        }
        if (kind === 'image') {
          // 纯净无框图片直出（与 Chat 内图片预览同路：无马赛克底、按真实宽高比自适应尺寸、拖拽本体直接移动）
          const img = document.createElement('img');
          img.className = 'vc-pure-img';
          img.alt = entry.item.title || basenameOf(entry.item.path) || '';
          img.decoding = 'async';
          img.draggable = false;
          entry.body.append(img);
          const formatBytes = (b) => {
            if (!Number.isFinite(b) || b <= 0) return '';
            if (b < 1024) return `${b} B`;
            if (b < 1024 * 1024) return `${(b / 1024).toFixed(b < 10240 ? 1 : 0)} KB`;
            return `${(b / (1024 * 1024)).toFixed(1)} MB`;
          };
          let resolvedSize = 0;
          img.onload = () => {
            const nw = img.naturalWidth || 0;
            const nh = img.naturalHeight || 0;
            if (nw > 0 && nh > 0) {
              entry.aspectRatio = nw / nh;
              if (entry.metaEl) {
                entry.metaEl.textContent = [`${nw}×${nh}`, formatBytes(resolvedSize)].filter(Boolean).join(' · ');
              }
              const g = layout.get(entry.key);
              if (g && !entry.userResized) {
                const maxW = 340;
                const maxH = 280;
                let scale = Math.min(1, maxW / nw, maxH / nh);
                if (nw * scale < 120 && nh * scale < 120) {
                  scale = Math.min(160 / Math.max(nw, nh), 2);
                }
                g.w = Math.max(96, Math.round(nw * scale));
                g.h = Math.max(64, Math.round(nh * scale));
                entry.naturalW = g.w;
                entry.naturalH = g.h;
                const rec = importedAssets.get(entry.key);
                if (rec) { rec.w = g.w; rec.h = g.h; }
                applyCardGeom(entry);
                updateConnectors();
              }
            }
          };
          img.onerror = () => {
            if (!entry.item.isUserAsset) {
              markInvalidArtifact(entry.key, entry.item.updatedAt);
              return;
            }
            entry.body.replaceChildren(el('div', '图片无法预览', 'vc-empty'));
          };
          host.resolve(entry.item.path).then((r) => {
            if (!r || !r.ok || !r.url) throw new Error(r?.error || '文件不存在');
            resolvedSize = typeof r.size === 'number' ? r.size : 0;
            const sep = r.url.includes('?') ? '&' : '?';
            img.src = bust ? `${r.url}${sep}t=${bust}` : r.url;
          }).catch((err) => {
            if (!entry.item.isUserAsset) {
              markInvalidArtifact(entry.key, entry.item.updatedAt);
              return;
            }
            entry.body.replaceChildren(el('div', '图片加载失败：' + String(err?.message || err), 'vc-empty'));
          });
          return;
        }
        const ref = { path: entry.item.path, updatedAt: bust || entry.item.updatedAt || Date.now() };
        const renderOpts = (kind === 'html' || kind === 'pdf')
          ? { height: '100%', headless: true, fresh: Boolean(bust) }
          : { headless: true, fresh: Boolean(bust) };
        const node = R.render(ref, host, renderOpts);
        if (!node) {
          if (!entry.item.isUserAsset) {
            markInvalidArtifact(entry.key, entry.item.updatedAt);
            return;
          }
          entry.body.append(el('div', '暂不支持预览此文件', 'vc-empty'));
          return;
        }
        entry.body.append(node);
        if (!entry.item.isUserAsset && host?.resolve && entry.item.path) {
          host.resolve(entry.item.path).then((r) => {
            if (!r || !r.ok) markInvalidArtifact(entry.key, entry.item.updatedAt);
          }).catch(() => {
            markInvalidArtifact(entry.key, entry.item.updatedAt);
          });
        }
      } catch (err) {
        entry.body.replaceChildren(el('div', '预览加载失败：' + String(err?.message || err), 'vc-empty'));
      }
    }

    function applyCardGeom(entry) {
      const g = layout.get(entry.key);
      if (!g) return;
      const isCol = collapsedKeys.has(entry.key);
      entry.el.classList.toggle('is-collapsed', isCol);
      entry.el.style.left = Math.round(g.x) + 'px';
      entry.el.style.top = Math.round(g.y) + 'px';
      entry.el.style.width = Math.round(g.w) + 'px';
      entry.el.style.height = Math.round(isCol ? COLLAPSED_H : g.h) + 'px';
    }

    function updateConnectors(nodePositions) {
      if (nodePositions) lastNodePos = nodePositions;
      const connLayer = opts.getConnectLayer?.();
      if (!connLayer) return;
      connLayer.replaceChildren();
      const derivedByParent = new Map();
      for (const entry of entries.values()) {
        if (entry.el.hidden) continue;
        const g = layout.get(entry.key);
        if (!g) continue;
        if (entry.item.parentCardKey) {
          if (entry.item.groupId) continue;
          const pg = layout.get(entry.item.parentCardKey);
          const pe = entries.get(entry.item.parentCardKey);
          if (pg && pe && !pe.el.hidden) {
            const arr = derivedByParent.get(entry.item.parentCardKey) || [];
            arr.push({ entry, g, pg });
            derivedByParent.set(entry.item.parentCardKey, arr);
          }
          continue;
        }
        const ownerIds = Array.isArray(entry.item.nodeIds) && entry.item.nodeIds.length
          ? entry.item.nodeIds
          : (entry.item.nodeId ? [entry.item.nodeId] : []);
        const cardH = collapsedKeys.has(entry.key) ? COLLAPSED_H : g.h;
        const validOwners = ownerIds.filter(nid => Boolean(lastNodePos[nid]));
        validOwners.forEach((nid, oi) => {
          const np = lastNodePos[nid];
          const nw = np.w || NODE_W;
          const nh = np.h || NODE_H;
          const x1 = np.x + nw * 0.5;
          const y1 = np.y + nh;
          const spread = validOwners.length > 1 ? (0.28 + (oi / (validOwners.length - 1)) * 0.44) : 0.5;
          const x2 = g.x + g.w * spread;
          const y2 = g.y;
          if (y2 >= y1 - 8) {
            const dy = Math.max(28, Math.min(110, Math.abs(y2 - y1) * 0.48));
            const d = `M${x1},${y1} C${x1},${y1 + dy} ${x2},${y2 - dy} ${x2},${y2}`;
            connLayer.append(
              svg('path', { d, class: 'vc-connector', 'data-vkey': entry.key }),
              svg('circle', { cx: x2, cy: y2, r: 2.5, class: 'vc-connector-dot', 'data-vkey': entry.key })
            );
          } else {
            const sx1 = np.x + nw;
            const sy1 = np.y + nh * 0.5;
            const sx2 = g.x;
            const sy2 = g.y + Math.min(20, cardH * 0.5);
            const dx = Math.max(32, Math.abs(sx2 - sx1) * 0.42);
            const d = `M${sx1},${sy1} C${sx1 + dx},${sy1} ${sx2 - dx},${sy2} ${sx2},${sy2}`;
            connLayer.append(
              svg('path', { d, class: 'vc-connector', 'data-vkey': entry.key }),
              svg('circle', { cx: sx2, cy: sy2, r: 2.5, class: 'vc-connector-dot', 'data-vkey': entry.key })
            );
          }
        });
      }

      // HTML 主产物 → 按种类自动分组的分组框（1 条干净连线指向每个分组，不制造连线噪音）
      for (const grp of visualGroups.values()) {
        if (!grp.parentCardKey || !grp.rect) continue;
        const pe = entries.get(grp.parentCardKey);
        const pg = layout.get(grp.parentCardKey);
        if (!pe || !pg || pe.el.hidden) continue;
        const pgH = collapsedKeys.has(grp.parentCardKey) ? COLLAPSED_H : pg.h;
        let d, dotX, dotY;
        if (grp.rect.x >= pg.x + pg.w - 4) {
          const ty = grp.rect.y + Math.min(28, grp.rect.h * 0.5);
          const sx = pg.x + pg.w;
          const sy = Math.min(pg.y + pgH - 18, Math.max(pg.y + 18, ty));
          const tx = grp.rect.x;
          const dx = Math.max(24, Math.min(90, Math.abs(tx - sx) * 0.48));
          d = `M${sx},${sy} C${sx + dx},${sy} ${tx - dx},${ty} ${tx},${ty}`;
          dotX = tx; dotY = ty;
        } else {
          const sx = pg.x + pg.w - 34;
          const sy = pg.y;
          const tx = grp.rect.x + grp.rect.w * 0.5;
          const ty = grp.rect.y;
          const r = 12;
          const dir = tx >= sx ? 1 : -1;
          const midY = Math.min(pg.y, ty) - 20;
          d = Math.abs(tx - sx) > r * 2.4
            ? `M${sx},${sy} L${sx},${midY + r} Q${sx},${midY} ${sx + dir * r},${midY} L${tx - dir * r},${midY} Q${tx},${midY} ${tx},${midY + r} L${tx},${ty}`
            : `M${sx},${sy} C${sx},${midY} ${tx},${midY} ${tx},${ty}`;
          dotX = tx; dotY = ty;
        }
        connLayer.append(
          svg('path', { d, class: 'vc-connector is-derived', 'data-vkey': grp.id, 'data-pkey': grp.parentCardKey }),
          svg('circle', { cx: dotX, cy: dotY, r: 2.5, class: 'vc-connector-dot is-derived', 'data-vkey': grp.id, 'data-pkey': grp.parentCardKey })
        );
      }

      for (const [pKey, children] of derivedByParent.entries()) {
        const pg = children[0].pg;
        const topMin = Math.min(pg.y, ...children.map(c => c.g.y));
        const railY = topMin - 20;
        const pgH = collapsedKeys.has(pKey) ? COLLAPSED_H : pg.h;
        const sx = pg.x + pg.w - 34;
        const sy = pg.y;
        for (const { entry, g } of children) {
          const gH = collapsedKeys.has(entry.key) ? COLLAPSED_H : g.h;
          let d, dotX, dotY;
          if (g.x >= pg.x + pg.w - 4) {
            const ty = g.y + Math.min(28, gH * 0.5);
            const rsx = pg.x + pg.w;
            const rsy = Math.min(pg.y + pgH - 18, Math.max(pg.y + 18, ty));
            const tx = g.x;
            const dx = Math.max(24, Math.min(90, Math.abs(tx - rsx) * 0.48));
            d = `M${rsx},${rsy} C${rsx + dx},${rsy} ${tx - dx},${ty} ${tx},${ty}`;
            dotX = tx; dotY = ty;
          } else {
            const tx = g.x + g.w * 0.5;
            const ty = g.y;
            const r = 12;
            const dir = tx >= sx ? 1 : -1;
            const midY = Math.min(railY, ty - 14);
            d = Math.abs(tx - sx) > r * 2.4
              ? `M${sx},${sy} L${sx},${midY + r} Q${sx},${midY} ${sx + dir * r},${midY} L${tx - dir * r},${midY} Q${tx},${midY} ${tx},${midY + r} L${tx},${ty}`
              : `M${sx},${sy} C${sx},${midY} ${tx},${midY} ${tx},${ty}`;
            dotX = tx; dotY = ty;
          }
          connLayer.append(
            svg('path', { d, class: 'vc-connector is-derived', 'data-vkey': entry.key, 'data-pkey': pKey }),
            svg('circle', { cx: dotX, cy: dotY, r: 2.5, class: 'vc-connector-dot is-derived', 'data-vkey': entry.key, 'data-pkey': pKey })
          );
        }
      }

      // 绘制素材节点 → HTML/音效/视觉槽位的已绑定连线
      for (const [htmlKey, cacheRec] of htmlInspectCache.entries()) {
        const ov = cacheRec?.info?.overrides;
        if (!ov) continue;
        const drawBindings = (mapObj, nodePrefix, clsKind) => {
          const list = Object.entries(mapObj || {});
          const htmlPath = cacheRec?.info?.path || entries.get(htmlKey)?.item?.path || '';
          const slotType = nodePrefix === 'sfx' ? 'audio' : 'visual';
          list.forEach(([slotId, rec], idx) => {
            if (!rec?.assetPath) return;
            const ak = normPathKey(rec.assetPath);
            const ae = entries.get(ak);
            const ag = layout.get(ak);
            if (!ae || !ag || ae.el.hidden) return;
            const exactKey = `${htmlKey}::${nodePrefix}::${slotId}`;
            const targetEntry = entries.get(exactKey) || entries.get(htmlKey);
            if (!targetEntry || targetEntry.el.hidden) return;
            const tg = layout.get(targetEntry.key);
            if (!tg) return;
            const ah = collapsedKeys.has(ak) ? COLLAPSED_H : ag.h;
            const th = collapsedKeys.has(targetEntry.key) ? COLLAPSED_H : tg.h;
            const x1 = ag.x + ag.w;
            const y1 = ag.y + ah * 0.5;
            const x2 = tg.x;
            const y2 = targetEntry.key === exactKey ? (tg.y + th * 0.5) : (tg.y + Math.min(th - 24, 56 + idx * 24));
            const dx = Math.max(44, Math.min(180, Math.abs(x2 - x1) * 0.48));
            const d = `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
            const visPath = svg('path', { d, class: `vc-connector is-binding is-${clsKind}`, 'data-vkey': ak, 'data-pkey': targetEntry.key });
            const hitPath = svg('path', { d, class: 'vc-connector-hit', 'data-vkey': ak, 'data-pkey': targetEntry.key });
            const onWireMenu = (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              if (!htmlPath) return;
              showSlotMenu(ev.clientX, ev.clientY, htmlPath, slotType, slotId, {}, rec);
            };
            hitPath.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); });
            hitPath.addEventListener('contextmenu', onWireMenu);
            hitPath.addEventListener('click', onWireMenu);
            connLayer.append(
              visPath,
              hitPath,
              svg('circle', { cx: x1, cy: y1, r: 3.5, class: `vc-connector-dot is-binding is-${clsKind}`, 'data-vkey': ak, 'data-pkey': targetEntry.key }),
              svg('circle', { cx: x2, cy: y2, r: 3.5, class: `vc-connector-dot is-binding is-${clsKind}`, 'data-vkey': ak, 'data-pkey': targetEntry.key })
            );
          });
        };
        drawBindings(ov.sfx, 'sfx', 'audio');
        drawBindings(ov.visual, 'slot', 'image');
      }

      if (wireState?.pathEl) {
        connLayer.append(wireState.pathEl);
      }
      if (!nodePositions) opts.onLayoutChange?.();
    }

    function setHoverHighlight(activeKey) {
      const connLayer = opts.getConnectLayer?.();
      if (!connLayer) return;
      const nodes = connLayer.querySelectorAll('.vc-connector, .vc-connector-dot');
      if (!activeKey) {
        for (const n of nodes) n.classList.remove('is-hot', 'is-dim');
        return;
      }
      const entry = entries.get(activeKey);
      const pKey = entry?.item?.parentCardKey || '';
      for (const n of nodes) {
        const vk = n.getAttribute('data-vkey') || '';
        const pk = n.getAttribute('data-pkey') || '';
        const match = vk === activeKey || pk === activeKey || (pKey && vk === pKey);
        n.classList.toggle('is-hot', match);
        n.classList.toggle('is-dim', !match);
      }
    }

    // 外部文件拖入画布即导入并生成可预览素材节点
    const setupStageDrop = () => {
      const st = getStageEl();
      if (!st) return;
      dropOverlay = el('div', null, 'vc-drop-overlay');
      dropOverlay.hidden = true;
      dropOverlay.innerHTML = '<div class="vc-drop-pill"><span>＋ 松开导入为画布素材节点</span><small>支持图片 / 音频 / 视频 / HTML · 导入后拖动右侧圆点连线替换</small></div>';
      st.append(dropOverlay);
      let hideOverlayTimer = null;
      const hideOverlay = () => {
        if (hideOverlayTimer) { clearTimeout(hideOverlayTimer); hideOverlayTimer = null; }
        if (dropOverlay) dropOverlay.hidden = true;
      };
      const showOverlay = () => {
        if (hideOverlayTimer) { clearTimeout(hideOverlayTimer); hideOverlayTimer = null; }
        if (dropOverlay && dropOverlay.hidden) dropOverlay.hidden = false;
      };
      const scheduleHideOverlay = () => {
        if (hideOverlayTimer) clearTimeout(hideOverlayTimer);
        hideOverlayTimer = setTimeout(hideOverlay, 90);
      };
      const readFileAsBase64 = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('读取文件失败'));
        reader.readAsDataURL(file);
      });
      const handleDropFiles = async (ev) => {
        hideOverlay();
        const host = getHost();
        if (!host?.importAsset) {
          notify('当前画布暂未连接素材导入通道', true);
          return;
        }
        let files = Array.from(ev.dataTransfer?.files || []);
        if (!files.length && ev.dataTransfer?.items?.length) {
          for (const it of Array.from(ev.dataTransfer.items)) {
            if (it && it.kind === 'file') {
              const f = it.getAsFile?.();
              if (f) files.push(f);
            }
          }
        }
        if (!files.length) return;
        const dropPt = clientToWorld(ev.clientX, ev.clientY);
        const htmlPath = firstHtmlPathOnCanvas();
        let importedCount = 0;
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          try {
            const dataBase64 = await readFileAsBase64(f);
            const res = await host.importAsset({ name: f.name, mime: f.type, dataBase64, targetDir: htmlPath });
            if (res?.ok && res.path) {
              const pt = { x: dropPt.x - 110 + i * 32, y: dropPt.y - 60 + i * 24 };
              if (registerImportedAsset(res, pt)) importedCount++;
            }
          } catch (err) {
            notify(`导入 ${f.name} 失败：${err?.message || err}`, true);
          }
        }
        if (importedCount > 0) {
          notify(`已导入 ${importedCount} 个素材节点，拖动右侧圆点连线到目标槽位即可替换`);
        }
      };
      const dropHandlerObj = {
        canAccept: (ev) => Boolean(st.isConnected && st.offsetParent !== null && (st.contains(ev.target) || ev.target === document.body || ev.target === document.documentElement)),
        onDragOver: () => {
          showOverlay();
        },
        onDrop: (ev) => { void handleDropFiles(ev); }
      };
      if (!Array.isArray(window.__ALLDE_CANVAS_DROP_HANDLERS__)) {
        window.__ALLDE_CANVAS_DROP_HANDLERS__ = [];
      }
      window.__ALLDE_CANVAS_DROP_HANDLERS__.push(dropHandlerObj);
      window.__ALLDE_ACTIVE_CANVAS_DROP__ = dropHandlerObj;
      st.addEventListener('dragleave', (ev) => {
        if (!ev.relatedTarget || !st.contains(ev.relatedTarget)) scheduleHideOverlay();
      });
      window.addEventListener('dragend', hideOverlay);
      window.addEventListener('drop', hideOverlay);
    };
    setupStageDrop();

    function syncVisualGroups(groupSpecs) {
      const seenG = new Set();
      const PAD_X = 12;
      const PAD_TOP = 32;
      const PAD_BOT = 12;
      for (const spec of groupSpecs) {
        seenG.add(spec.id);
        let grp = visualGroups.get(spec.id);
        if (!grp) {
          const box = el('div', null, 'vc-group-box');
          box.dataset.gid = spec.id;
          box.style.setProperty('--vc-grp-color', spec.color || '#38bdf8');
          const head = el('div', null, 'vc-group-head');
          const dot = el('span', null, 'vc-group-dot');
          const titleEl = el('span', spec.title, 'vc-group-title');
          const countEl = el('span', '', 'vc-group-count');
          const acts = el('div', null, 'vc-group-acts');
          let playAllBtn = null;
          if (spec.groupKind === 'audio') {
            playAllBtn = el('button', '▶ 连播', 'vc-group-btn');
            playAllBtn.type = 'button';
            playAllBtn.title = '依次试听分组内全部音效';
            let seqToken = 0;
            playAllBtn.addEventListener('click', async (ev) => {
              ev.stopPropagation();
              if (playAllBtn.classList.contains('is-active')) {
                seqToken++;
                playAllBtn.classList.remove('is-active');
                playAllBtn.textContent = '▶ 连播';
                return;
              }
              const curGrp = visualGroups.get(spec.id);
              if (!curGrp) return;
              const myToken = ++seqToken;
              playAllBtn.classList.add('is-active');
              playAllBtn.textContent = '■ 停止';
              for (const mk of curGrp.memberKeys) {
                if (seqToken !== myToken) break;
                const ent = entries.get(mk);
                if (ent?._playTrigger) {
                  const ms = ent._playTrigger();
                  await new Promise(r => setTimeout(r, Math.min(700, Math.max(220, ms || 360))));
                }
              }
              if (seqToken === myToken) {
                playAllBtn.classList.remove('is-active');
                playAllBtn.textContent = '▶ 连播';
              }
            });
            acts.append(playAllBtn);
          }
          const foldBtn = el('button', null, 'vc-group-btn is-fold');
          foldBtn.type = 'button';
          foldBtn.title = '收起/展开分组';
          foldBtn.innerHTML = '<svg class="vc-fold-chev" width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.75 4.5L6 7.75L9.25 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
          foldBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (collapsedGroups.has(spec.id)) collapsedGroups.delete(spec.id);
            else collapsedGroups.add(spec.id);
            sync(lastSyncItems, lastNodePos);
          });
          acts.append(foldBtn);
          head.append(dot, titleEl, countEl, acts);
          box.append(head);
          box.addEventListener('pointerdown', ev => ev.stopPropagation());
          head.addEventListener('pointerdown', ev => {
            if (ev.button !== 0 || ev.target.closest('button')) return;
            ev.preventDefault();
            ev.stopPropagation();
            const curGrp = visualGroups.get(spec.id);
            if (!curGrp) return;
            const origNodes = {};
            for (const mk of curGrp.memberKeys) {
              const mg = layout.get(mk);
              if (mg) {
                manualKeys.add(mk);
                origNodes[mk] = { x: mg.x, y: mg.y };
              }
            }
            groupDragState = { id: spec.id, sx: ev.clientX, sy: ev.clientY, origNodes };
            box.classList.add('is-dragging');
            try { head.setPointerCapture(ev.pointerId); } catch {}
          });
          head.addEventListener('pointermove', ev => {
            if (!groupDragState || groupDragState.id !== spec.id) return;
            const k = getView().k || 1;
            const dx = Math.round((ev.clientX - groupDragState.sx) / k);
            const dy = Math.round((ev.clientY - groupDragState.sy) / k);
            for (const [mk, orig] of Object.entries(groupDragState.origNodes)) {
              const mg = layout.get(mk);
              const ent = entries.get(mk);
              if (mg && ent) {
                mg.x = orig.x + dx;
                mg.y = orig.y + dy;
                applyCardGeom(ent);
              }
            }
            updateVisualGroupBounds(spec.id);
            updateConnectors();
          });
          const endGDrag = () => {
            if (!groupDragState || groupDragState.id !== spec.id) return;
            groupDragState = null;
            box.classList.remove('is-dragging');
          };
          head.addEventListener('pointerup', endGDrag);
          head.addEventListener('pointercancel', endGDrag);
          groupLayer.append(box);
          grp = { id: spec.id, title: spec.title, color: spec.color, groupKind: spec.groupKind, parentCardKey: spec.parentCardKey, memberKeys: [], el: box, titleEl, countEl, foldBtn, rect: null };
          visualGroups.set(spec.id, grp);
        }
        grp.title = spec.title;
        grp.parentCardKey = spec.parentCardKey;
        grp.memberKeys = spec.memberKeys;
        grp.titleEl.textContent = spec.title;
        grp.countEl.textContent = `${spec.memberKeys.length}`;
        const isCol = collapsedGroups.has(spec.id);
        grp.el.classList.toggle('is-collapsed', isCol);
        grp.foldBtn.setAttribute('aria-expanded', isCol ? 'false' : 'true');
        for (const mk of spec.memberKeys) {
          const ent = entries.get(mk);
          if (ent) ent.el.hidden = isCol || hiddenKeys.has(mk);
        }
        updateVisualGroupBounds(spec.id);
      }
      for (const [gid, grp] of [...visualGroups.entries()]) {
        if (!seenG.has(gid)) {
          grp.el.remove();
          visualGroups.delete(gid);
          collapsedGroups.delete(gid);
        }
      }
    }

    function updateVisualGroupBounds(gid) {
      const grp = visualGroups.get(gid);
      if (!grp) return;
      const rects = [];
      for (const mk of grp.memberKeys) {
        const g = layout.get(mk);
        if (g) rects.push({ x: g.x, y: g.y, w: g.w, h: collapsedKeys.has(mk) ? COLLAPSED_H : g.h });
      }
      if (!rects.length) {
        grp.el.hidden = true;
        grp.rect = null;
        return;
      }
      grp.el.hidden = false;
      const minX = Math.min(...rects.map(r => r.x));
      const minY = Math.min(...rects.map(r => r.y));
      const maxX = Math.max(...rects.map(r => r.x + r.w));
      const maxY = Math.max(...rects.map(r => r.y + r.h));
      const isCol = collapsedGroups.has(gid);
      const rx = Math.round(minX - 12);
      const ry = Math.round(minY - 32);
      const rw = Math.round(Math.max(220, (maxX - minX) + 24));
      const rh = isCol ? 34 : Math.round((maxY - minY) + 44);
      grp.rect = { x: rx, y: ry, w: rw, h: rh };
      grp.el.style.left = rx + 'px';
      grp.el.style.top = ry + 'px';
      grp.el.style.width = rw + 'px';
      grp.el.style.height = rh + 'px';
    }

    function createEntry(item, meta) {
      const key = item.key;
      const isCompact = meta.kind === 'sfx-node' || meta.kind === 'slot-node' || meta.kind === 'color-node' || meta.kind === 'audio';
      const card = el('div', null, `vc-card is-${meta.kind} ${isCompact ? 'is-compact-node' : 'is-media-node'}`);
      card.dataset.vkey = key;
      card.classList.add('is-entering');
      const delayMs = Math.min(180, (entries.size % 5) * 45);
      card.style.setProperty('--vc-enter-delay', `${delayMs}ms`);
      setTimeout(() => card.classList.remove('is-entering'), 380 + delayMs);
      card.addEventListener('pointerdown', ev => ev.stopPropagation());
      card.addEventListener('pointerenter', () => setHoverHighlight(key));
      card.addEventListener('pointerleave', () => setHoverHighlight(''));
      card.addEventListener('wheel', ev => {
        if (!ev.ctrlKey) ev.stopPropagation();
      }, { passive: true });

      const title = el('span', item.title || basenameOf(item.path), 'vc-card-title');
      title.title = item.path;
      const ownerTag = el('span', '', 'vc-card-owners');
      ownerTag.hidden = true;
      const isDerived = Boolean(item.parentCardKey);
      const body = el('div', null, 'vc-card-body');
      let btnRefresh = null;
      let btnExpand = null;
      let btnOpen = null;
      let btnReveal = null;
      let btnFold = null;
      let dragHandleEl = card;
      let resize = null;

      if (isCompact) {
        // 小空间节点（独立音效/素材槽/配色/音频文件）：按钮直接显示在节点自身上，不占额外标题栏空间
        if (meta.kind === 'audio') {
          const bar = el('div', null, 'vc-compact-bar');
          const badge = el('span', meta.badge, 'vc-card-badge is-' + meta.kind);
          const acts = el('div', null, 'vc-inline-acts');
          btnOpen = el('button', '✎', 'vc-card-btn is-subtle');
          btnOpen.type = 'button';
          btnOpen.title = '在编辑器中打开';
          btnReveal = el('button', '⌕', 'vc-card-btn is-subtle');
          btnReveal.type = 'button';
          btnReveal.title = '在文件夹中定位素材';
          acts.append(btnOpen, btnReveal);
          if (item.isUserAsset) {
            const btnDel = el('button', '✕', 'vc-card-btn is-subtle');
            btnDel.type = 'button';
            btnDel.title = '从画布移除此素材节点（不删除本地文件）';
            btnDel.addEventListener('click', ev => {
              ev.stopPropagation();
              removeImportedAssetWithUndo(key);
            });
            acts.append(btnDel);
          }
          bar.append(badge, title, acts);
          card.append(bar, body);
        } else {
          card.append(body);
        }
      } else {
        // 大空间/渲染预览节点（图片/HTML/关卡视觉/视频/PDF）：走与 Chat 图片预览同一套顶部渐变悬停栏（不显示类型徽章、只保留该类型真正有用的按钮）
        const hoverTop = el('div', null, 'vc-media-hover-top');
        const infoBox = el('div', null, 'vc-media-hover-info');
        title.className = 'vc-media-hover-name';
        const metaEl = el('div', '', 'vc-media-hover-meta');
        if (ownerTag.textContent) metaEl.textContent = ownerTag.textContent;
        infoBox.append(title, metaEl);
        card._metaEl = metaEl;

        const actBox = el('div', null, 'vc-media-hover-actions');
        const isImg = meta.kind === 'image';
        const isVid = meta.kind === 'video';
        const isPdf = meta.kind === 'pdf';
        const isHtml = meta.kind === 'html';
        const isHtmlVis = meta.kind === 'html-visuals';

        if (isHtml) {
          btnRefresh = el('button', '↻', 'vc-media-glass-btn');
          btnRefresh.type = 'button';
          btnRefresh.title = '刷新预览';
          actBox.append(btnRefresh);
        }
        if (isImg || isVid || isPdf || isHtml) {
          btnExpand = el('button', '⛶', 'vc-media-glass-btn');
          btnExpand.type = 'button';
          btnExpand.title = isImg ? '查看大图' : (meta.editable ? '大屏预览与快速编辑' : '大屏预览');
          actBox.append(btnExpand);
        }
        if (isHtml || isHtmlVis) {
          btnOpen = el('button', '✎', 'vc-media-glass-btn');
          btnOpen.type = 'button';
          btnOpen.title = '在编辑器中打开源码';
          actBox.append(btnOpen);
        }
        if (isImg || isVid || isPdf) {
          btnReveal = el('button', '⌕', 'vc-media-glass-btn');
          btnReveal.type = 'button';
          btnReveal.title = '在文件夹中定位素材';
          actBox.append(btnReveal);
        }
        if (isHtml || isHtmlVis || isPdf) {
          btnFold = el('button', null, 'vc-media-glass-btn is-fold');
          btnFold.type = 'button';
          btnFold.title = '收起预览';
          btnFold.setAttribute('aria-expanded', 'true');
          btnFold.innerHTML = '<svg class="vc-fold-chev" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.75 4.5L6 7.75L9.25 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
          actBox.append(btnFold);
        }
        if (item.isUserAsset && (isImg || isVid)) {
          const btnDel = el('button', '✕', 'vc-media-glass-btn');
          btnDel.type = 'button';
          btnDel.title = '从画布移除此素材节点（不删除本地文件）';
          btnDel.addEventListener('click', ev => {
            ev.stopPropagation();
            removeImportedAssetWithUndo(key);
          });
          actBox.append(btnDel);
        }
        hoverTop.append(infoBox, actBox);
        resize = el('div', null, 'vc-card-resize');
        resize.title = '拖动缩放预览卡片';
        card.append(body, hoverTop, resize);
        dragHandleEl = isImg ? card : hoverTop;
        if (isImg) {
          body.addEventListener('dblclick', ev => {
            if (ev.target.closest('button, .vc-port-out, .vc-card-resize')) return;
            ev.stopPropagation();
            openVisualModal(entry.item, getHost());
          });
        }
      }

      // 图片 / 音频 / 视频素材节点：添加右侧输出连线端口，支持拖线到目标槽位实时替换
      const isWireSource = meta.kind === 'image' || meta.kind === 'audio' || meta.kind === 'video';
      if (isWireSource) {
        const portOut = el('button', null, `vc-port-out is-${meta.kind}`);
        portOut.type = 'button';
        portOut.title = '按住拖动连线到目标素材槽或 HTML 预览卡即可实时替换';
        portOut.setAttribute('aria-label', '连线替换素材');
        card.append(portOut);
        portOut.addEventListener('pointerdown', (ev) => {
          if (ev.button !== 0) return;
          ev.preventDefault();
          ev.stopPropagation();
          const st = getStageEl();
          const connLayer = opts.getConnectLayer?.();
          const g = layout.get(key);
          if (!connLayer || !g) return;
          const cardH = collapsedKeys.has(key) ? COLLAPSED_H : g.h;
          const start = { x: g.x + g.w, y: g.y + cardH * 0.5 };
          const pathEl = svg('path', { d: `M${start.x},${start.y} L${start.x},${start.y}`, class: `vc-wire-preview is-${meta.kind}` });
          connLayer.append(pathEl);
          wireState = { key, kind: meta.kind, path: entry.item.path, start, pathEl, hoverEl: null };
          if (st) { st.classList.add('is-asset-wiring'); st.dataset.wireKind = meta.kind; }
          const onMove = (me) => {
            if (!wireState) return;
            const wp = clientToWorld(me.clientX, me.clientY);
            const dx = Math.max(40, Math.min(180, Math.abs(wp.x - start.x) * 0.5));
            pathEl.setAttribute('d', `M${start.x},${start.y} C${start.x + dx},${start.y} ${wp.x - dx},${wp.y} ${wp.x},${wp.y}`);
            const hit = document.elementFromPoint(me.clientX, me.clientY);
            const target = hit?.closest?.(`[data-slot-accept="${meta.kind}"], [data-slot-accept="any"], .vc-card.is-html`) || null;
            if (wireState.hoverEl && wireState.hoverEl !== target) wireState.hoverEl.classList.remove('is-wire-hover');
            if (target) target.classList.add('is-wire-hover');
            wireState.hoverEl = target;
          };
          const onUp = (ue) => {
            window.removeEventListener('pointermove', onMove, true);
            window.removeEventListener('pointerup', onUp, true);
            window.removeEventListener('pointercancel', onUp, true);
            if (st) { st.classList.remove('is-asset-wiring'); delete st.dataset.wireKind; }
            if (wireState?.hoverEl) wireState.hoverEl.classList.remove('is-wire-hover');
            const hit = document.elementFromPoint(ue.clientX, ue.clientY);
            const slotEl = hit?.closest?.(`[data-slot-accept="${meta.kind}"], [data-slot-accept="any"]`);
            const htmlCard = !slotEl ? hit?.closest?.('.vc-card.is-html') : null;
            pathEl.remove();
            const cur = wireState;
            wireState = null;
            if (!cur) return;
            if (slotEl) {
              const hp = slotEl.dataset.htmlPath;
              const stype = slotEl.dataset.slotType;
              const sid = slotEl.dataset.slotId;
              const skind = slotEl.dataset.slotKind || '';
              const ssrc = slotEl.dataset.slotSrc || '';
              if (hp && stype && sid) void applySlotReplacement(hp, stype, sid, { kind: skind, src: ssrc }, cur.path);
            } else if (htmlCard && htmlCard.dataset.vkey) {
              const he = entries.get(htmlCard.dataset.vkey);
              if (he?.item?.path) openQuickBindMenu(ue.clientX, ue.clientY, he.item.path, cur.kind, cur.path);
            }
          };
          window.addEventListener('pointermove', onMove, true);
          window.addEventListener('pointerup', onUp, true);
          window.addEventListener('pointercancel', onUp, true);
        });
      }

      const entry = { key, item, meta, el: card, title, ownerTag, metaEl: card._metaEl || null, btnFold, body, rev: item.updatedAt || 0, aspectRatio: 0, userResized: false };

      if (btnRefresh) btnRefresh.addEventListener('click', ev => { ev.stopPropagation(); renderCardBody(entry, Date.now()); });
      if (btnExpand) btnExpand.addEventListener('click', ev => { ev.stopPropagation(); openVisualModal(entry.item, getHost()); });
      if (btnOpen) btnOpen.addEventListener('click', ev => { ev.stopPropagation(); getHost()?.open?.(entry.item.path); });
      if (btnReveal) btnReveal.addEventListener('click', ev => { ev.stopPropagation(); getHost()?.reveal?.(entry.item.path); });
      if (btnFold) {
        btnFold.addEventListener('click', ev => {
          ev.stopPropagation();
          if (collapsedKeys.has(key)) {
            collapsedKeys.delete(key);
            btnFold.title = '收起预览';
            btnFold.setAttribute('aria-expanded', 'true');
          } else {
            collapsedKeys.add(key);
            btnFold.title = '展开预览';
            btnFold.setAttribute('aria-expanded', 'false');
          }
          applyCardGeom(entry);
          updateConnectors();
        });
      }

      dragHandleEl.addEventListener('pointerdown', ev => {
        if (item.isUserAsset) selectVisualCard(key);
        if (ev.button !== 0 || ev.target.closest('button, input, label, audio, video, select, textarea, .vc-port-out, .vc-node-port-in, .vc-card-resize')) return;
        ev.preventDefault();
        ev.stopPropagation();
        const g = layout.get(key);
        if (!g) return;
        manualKeys.add(key);
        dragState = { mode: 'move', key, sx: ev.clientX, sy: ev.clientY, orig: { ...g } };
        card.classList.add('is-dragging');
        try { dragHandleEl.setPointerCapture(ev.pointerId); } catch {}
      });
      dragHandleEl.addEventListener('pointermove', ev => {
        if (!dragState || dragState.mode !== 'move' || dragState.key !== key) return;
        const k = getView().k || 1;
        const g = layout.get(key);
        g.x = Math.round(dragState.orig.x + (ev.clientX - dragState.sx) / k);
        g.y = Math.round(dragState.orig.y + (ev.clientY - dragState.sy) / k);
        applyCardGeom(entry);
        if (entry.item.groupId) updateVisualGroupBounds(entry.item.groupId);
        updateConnectors();
      });
      const endDrag = () => {
        if (!dragState || dragState.key !== key) return;
        dragState = null;
        card.classList.remove('is-dragging');
        if (importedAssets.has(key)) persistImportedAssets();
      };
      dragHandleEl.addEventListener('pointerup', endDrag);
      dragHandleEl.addEventListener('pointercancel', endDrag);

      if (resize) {
        resize.addEventListener('pointerdown', ev => {
          if (ev.button !== 0) return;
          ev.preventDefault();
          ev.stopPropagation();
          const g = layout.get(key);
          if (!g) return;
          manualKeys.add(key);
          dragState = { mode: 'resize', key, sx: ev.clientX, sy: ev.clientY, orig: { ...g } };
          card.classList.add('is-dragging');
          try { resize.setPointerCapture(ev.pointerId); } catch {}
        });
        resize.addEventListener('pointermove', ev => {
          if (!dragState || dragState.mode !== 'resize' || dragState.key !== key) return;
          const k = getView().k || 1;
          const g = layout.get(key);
          entry.userResized = true;
          const rawW = Math.max(96, Math.min(960, Math.round(dragState.orig.w + (ev.clientX - dragState.sx) / k)));
          if (meta.kind === 'image' && entry.aspectRatio > 0 && !ev.shiftKey) {
            g.w = rawW;
            g.h = Math.max(64, Math.min(760, Math.round(rawW / entry.aspectRatio)));
          } else {
            g.w = Math.max(160, rawW);
            g.h = Math.max(96, Math.min(760, Math.round(dragState.orig.h + (ev.clientY - dragState.sy) / k)));
          }
          const rec = importedAssets.get(key);
          if (rec) { rec.w = g.w; rec.h = g.h; }
          applyCardGeom(entry);
          updateConnectors();
        });
        resize.addEventListener('pointerup', endDrag);
        resize.addEventListener('pointercancel', endDrag);
      }

      layerEl.append(card);
      entries.set(key, entry);
      renderCardBody(entry, item.updatedAt);
      return entry;
    }

    function sync(items, nodePositions) {
      lastSyncItems = Array.isArray(items) ? items : lastSyncItems;
      if (nodePositions) lastNodePos = nodePositions;
      const list = Array.isArray(items) ? items : [];

      // 按真实文件路径去重：同一文件被多个节点编辑时只展示 1 张预览卡，连线指向所有相关节点
      const byPath = new Map();
      const combinedList = [...list, ...importedAssets.values()];
      for (const item of combinedList) {
        if (!item || !item.path) continue;
        if (!item.isUserAsset && !isRenderablePath(item.path)) continue;
        const meta = detectVisualKind(item.path);
        if (!meta) continue;
        const normKey = String(item.path || '').trim().replace(/\\/g, '/').toLowerCase();
        if (!normKey) continue;
        const itemRev = item.updatedAt || 1;
        if (!item.isUserAsset && invalidKeys.has(normKey) && invalidKeys.get(normKey) >= itemRev) continue;
        const existing = byPath.get(normKey);
        const itemNodeIds = Array.isArray(item.nodeIds) && item.nodeIds.length ? item.nodeIds : (item.nodeId ? [item.nodeId] : []);
        const itemNodeNames = Array.isArray(item.nodeNames) && item.nodeNames.length ? item.nodeNames : (item.nodeName ? [item.nodeName] : []);
        if (!existing) {
          byPath.set(normKey, {
            item: {
              ...item,
              key: normKey,
              nodeIds: [...new Set(itemNodeIds)].sort(),
              nodeNames: [...new Set(itemNodeNames)]
            },
            meta
          });
        } else {
          for (const nid of itemNodeIds) if (!existing.item.nodeIds.includes(nid)) existing.item.nodeIds.push(nid);
          existing.item.nodeIds.sort();
          for (const nm of itemNodeNames) if (!existing.item.nodeNames.includes(nm)) existing.item.nodeNames.push(nm);
          if ((item.updatedAt || 0) >= (existing.item.updatedAt || 0)) {
            existing.item.updatedAt = item.updatedAt || existing.item.updatedAt;
            if (!existing.item.nodeId && item.nodeId) existing.item.nodeId = item.nodeId;
            if (!existing.item.nodeName && item.nodeName) existing.item.nodeName = item.nodeName;
          }
        }
      }

      // 为 HTML 主产物按种类拆解：实际需要渲染的保留预览卡（关卡/实时画面/SVG），音频/素材槽/配色拆分为按种类分组的独立节点
      const host = getHost();
      const derivedList = [];
      const groupSpecs = [];
      for (const [normKey, rec] of byPath.entries()) {
        if (rec.meta.kind !== 'html') continue;
        const rev = rec.item.updatedAt || 1;
        const cached = htmlInspectCache.get(normKey);
        if (!cached || (cached.rev !== rev && !cached.loading)) {
          if (host?.inspectHtml) {
            htmlInspectCache.set(normKey, { rev, info: cached?.info || null, loading: true });
            host.inspectHtml(rec.item.path).then((info) => {
              htmlInspectCache.set(normKey, { rev, info: info?.ok ? info : null, loading: false });
              sync(lastSyncItems, lastNodePos);
            }).catch(() => {
              htmlInspectCache.set(normKey, { rev, info: null, loading: false });
            });
          }
        }
        const info = htmlInspectCache.get(normKey)?.info;
        if (!info) continue;
        const baseName = basenameOf(rec.item.path);
        const levels = Array.isArray(info.levels) ? info.levels : [];
        // 1. 仅当检测到明确关卡结构时才展示关卡预览卡，不再为普通 <canvas>/<svg> 自动生成多余的「画布与图形」空卡
        if (levels.length) {
          derivedList.push({
            item: {
              key: `${normKey}::visuals`,
              path: rec.item.path,
              title: '视觉与关卡',
              countTag: `${levels.length} 关`,
              nodeId: rec.item.nodeId,
              parentCardKey: normKey,
              updatedAt: rev,
              htmlData: info
            },
            meta: { kind: 'html-visuals', badge: 'VIEW', label: '视觉', w: 336, h: 316, editable: false }
          });
        }
        // 2. 音频：用分组功能归组，每个音效独立为一个节点
        if (Array.isArray(info.audio) && info.audio.length) {
          const gid = `${normKey}::grp-audio`;
          const memberKeys = [];
          const sfxOv = info.overrides?.sfx || {};
          for (const a of info.audio) {
            const slotId = (a.obj ? a.obj + '.' : '') + a.name;
            const nk = `${normKey}::sfx::${slotId}`;
            memberKeys.push(nk);
            derivedList.push({
              item: {
                key: nk,
                path: rec.item.path,
                title: a.name,
                nodeId: rec.item.nodeId,
                parentCardKey: normKey,
                groupId: gid,
                updatedAt: rev,
                slotId,
                sfxItem: a,
                override: sfxOv[slotId] || null
              },
              meta: { kind: 'sfx-node', badge: 'SFX', label: '音效', w: 256, h: 58, editable: false }
            });
          }
          groupSpecs.push({ id: gid, title: `音效 · ${baseName}`, color: '#10b981', groupKind: 'audio', parentCardKey: normKey, memberKeys, cols: 2 });
        }
        // 3. 视觉素材槽：仅在存在真实图片/SVG素材槽或已绑定替换时才自动生成分组，避免每个页面都生成仅含默认背景槽的空分组
        const rawSlots = Array.isArray(info.slots) ? info.slots : [];
        const hasRealSlots = rawSlots.some(s => s && (s.id !== 'bg:main' || s.override));
        if (hasRealSlots) {
          const gid = `${normKey}::grp-slots`;
          const memberKeys = [];
          for (const s of rawSlots) {
            const nk = `${normKey}::slot::${s.id}`;
            memberKeys.push(nk);
            derivedList.push({
              item: {
                key: nk,
                path: rec.item.path,
                title: s.label || s.id,
                nodeId: rec.item.nodeId,
                parentCardKey: normKey,
                groupId: gid,
                updatedAt: rev,
                slotItem: s
              },
              meta: { kind: 'slot-node', badge: 'SLOT', label: '素材槽', w: 236, h: 62, editable: false }
            });
          }
          groupSpecs.push({ id: gid, title: `素材槽 · ${baseName}`, color: '#38bdf8', groupKind: 'slots', parentCardKey: normKey, memberKeys, cols: 1 });
        }
        // 4. 配色变量：用分组功能归组，每个颜色独立为一个节点
        if (Array.isArray(info.palette) && info.palette.length) {
          const gid = `${normKey}::grp-palette`;
          const memberKeys = [];
          for (const c of info.palette) {
            const nk = `${normKey}::color::${c.name}`;
            memberKeys.push(nk);
            derivedList.push({
              item: {
                key: nk,
                path: rec.item.path,
                title: c.name.replace(/^--/, ''),
                nodeId: rec.item.nodeId,
                parentCardKey: normKey,
                groupId: gid,
                updatedAt: rev,
                colorItem: c
              },
              meta: { kind: 'color-node', badge: 'COLOR', label: '配色', w: 184, h: 52, editable: false }
            });
          }
          groupSpecs.push({ id: gid, title: `配色 · ${baseName}`, color: '#a855f7', groupKind: 'palette', parentCardKey: normKey, memberKeys, cols: 2 });
        }
      }
      for (const d of derivedList) byPath.set(d.item.key, d);

      // 计算所有主节点的底边与左边界，将产物卡统一排布在主流程下方专属预览带，永不遮挡节点
      const posVals = Object.values(lastNodePos || {});
      let minNodeX = 40;
      let maxNodeBottom = 200;
      if (posVals.length) {
        minNodeX = Math.min(...posVals.map(p => p.x || 0));
        maxNodeBottom = Math.max(...posVals.map(p => (p.y || 0) + (p.h || NODE_H)));
      }
      const shelfLeft = Math.round(minNodeX);
      const shelfTop = Math.round(maxNodeBottom + 88);
      const GAP_X = 24;
      const GAP_Y = 20;
      const SIDE_GAP = 28;
      const BAND_GAP = 36;
      const MAX_ROW_W = 1560;
      const GRP_CELL_GAP = 10;
      const GRP_PAD_X = 12;
      const GRP_PAD_TOP = 32;
      const GRP_PAD_BOT = 12;
      const GRP_MIN_W = 220;
      const GRP_COLLAPSED_H = 34;

      const groupedMemberSet = new Set();
      for (const gs of groupSpecs) for (const mk of gs.memberKeys) groupedMemberSet.add(mk);

      const seen = new Set();
      const rectsOverlap = (a, b, pad = 12) => (
        a.x < b.x + b.w + pad &&
        a.x + a.w + pad > b.x &&
        a.y < b.y + b.h + pad &&
        a.y + a.h + pad > b.y
      );

      const ensureCardEntry = (normalized, meta) => {
        const key = normalized.key;
        seen.add(key);
        let entry = entries.get(key);
        if (!entry) {
          entry = createEntry(normalized, meta);
        } else {
          entry.item = normalized;
          const nextTitle = normalized.title || basenameOf(normalized.path);
          if (entry.title.textContent !== nextTitle) entry.title.textContent = nextTitle;
          const nextRev = normalized.updatedAt || 0;
          if (nextRev && nextRev !== entry.rev) {
            entry.rev = nextRev;
            renderCardBody(entry, nextRev);
          }
        }
        if (entry.ownerTag) {
          const nNames = normalized.nodeNames || [];
          if (normalized.countTag) {
            entry.ownerTag.textContent = normalized.countTag;
            entry.ownerTag.title = `来自 ${basenameOf(normalized.path)}`;
            entry.ownerTag.hidden = false;
          } else if (nNames.length > 1) {
            entry.ownerTag.textContent = `${nNames.length}节点`;
            entry.ownerTag.title = `关联节点：${nNames.join('、')}`;
            entry.ownerTag.hidden = false;
          } else {
            entry.ownerTag.hidden = true;
          }
        }
        entry.el.hidden = hiddenKeys.has(key);
        applyCardGeom(entry);
      };

      // 将主节点矩形纳入避让区，确保产物卡与分组永远不压在成员/任务节点上
      const nodeRects = posVals.map(p => ({
        x: Math.round((p.x || 0) - 8),
        y: Math.round((p.y || 0) - 8),
        w: Math.round((p.w || NODE_W) + 16),
        h: Math.round((p.h || NODE_H) + 16)
      }));

      // 按 HTML 主产物归束，使同一文件的预览卡、实时画面与音效/素材槽/配色分组紧邻同行排布
      const GRP_KIND_RANK = { audio: 0, slots: 1, palette: 2 };
      const groupsByParent = new Map();
      const orphanGroups = [];
      for (const gs of groupSpecs) {
        const members = gs.memberKeys.map(k => byPath.get(k)).filter(Boolean);
        if (!members.length) continue;
        const cols = Math.max(1, Math.min(gs.cols || 2, members.length));
        const cellW = members[0].meta.w;
        const cellH = members[0].meta.h;
        const rows = Math.ceil(members.length / cols);
        const grpW = Math.max(GRP_MIN_W, cols * cellW + (cols - 1) * GRP_CELL_GAP + GRP_PAD_X * 2);
        const grpH = rows * cellH + (rows - 1) * GRP_CELL_GAP + GRP_PAD_TOP + GRP_PAD_BOT;
        const effGrpH = collapsedGroups.has(gs.id) ? GRP_COLLAPSED_H : grpH;
        const pack = { gs, members, cols, cellW, cellH, grpW, grpH, effGrpH };
        if (gs.parentCardKey && byPath.has(gs.parentCardKey)) {
          if (!groupsByParent.has(gs.parentCardKey)) groupsByParent.set(gs.parentCardKey, []);
          groupsByParent.get(gs.parentCardKey).push(pack);
        } else {
          orphanGroups.push(pack);
        }
      }
      for (const arr of groupsByParent.values()) {
        arr.sort((a, b) => (GRP_KIND_RANK[a.gs.groupKind] ?? 9) - (GRP_KIND_RANK[b.gs.groupKind] ?? 9));
      }

      const topLevelAll = [...byPath.values()].filter(x => !groupedMemberSet.has(x.item.key));
      // 使用稳定规范 key 排序，避免随节点活动顺序抖动导致卡片反复重排
      const htmlRoots = topLevelAll.filter(x => x.meta.kind === 'html').sort((a, b) => a.item.key.localeCompare(b.item.key));
      const bundledKeys = new Set();
      const bands = [];
      for (const root of htmlRoots) {
        const pKey = root.item.key;
        const blocks = [{ type: 'card', rec: root }];
        bundledKeys.add(pKey);
        const visKey = `${pKey}::visuals`;
        if (byPath.has(visKey) && !groupedMemberSet.has(visKey)) {
          blocks.push({ type: 'card', rec: byPath.get(visKey) });
          bundledKeys.add(visKey);
        }
        for (const gp of (groupsByParent.get(pKey) || [])) {
          blocks.push({ type: 'group', pack: gp });
        }
        bands.push({ id: pKey, blocks });
      }
      const standaloneCards = topLevelAll.filter(x => !bundledKeys.has(x.item.key)).sort((a, b) => (
        ((KIND_RANK[a.meta.kind] ?? 9) - (KIND_RANK[b.meta.kind] ?? 9)) ||
        a.item.key.localeCompare(b.item.key)
      ));
      if (standaloneCards.length || orphanGroups.length) {
        bands.push({
          id: '__standalone__',
          blocks: [
            ...standaloneCards.map(rec => ({ type: 'card', rec })),
            ...orphanGroups.map(pack => ({ type: 'group', pack }))
          ]
        });
      }

      const isGroupManual = (pack) => pack.members.some(m => manualKeys.has(m.item.key) && layout.has(m.item.key));
      const getGroupRectFromLayout = (pack) => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const m of pack.members) {
          const g = layout.get(m.item.key);
          if (!g) continue;
          minX = Math.min(minX, g.x);
          minY = Math.min(minY, g.y);
          maxX = Math.max(maxX, g.x + g.w);
          maxY = Math.max(maxY, g.y + (collapsedKeys.has(m.item.key) ? COLLAPSED_H : g.h));
        }
        if (!Number.isFinite(minX)) return null;
        const w = Math.max(GRP_MIN_W, maxX - minX + GRP_PAD_X * 2);
        const h = collapsedGroups.has(pack.gs.id) ? GRP_COLLAPSED_H : (maxY - minY + GRP_PAD_TOP + GRP_PAD_BOT);
        return { x: minX - GRP_PAD_X, y: minY - GRP_PAD_TOP, w, h };
      };

      // 稳定增量排布：已放好且不与节点/其它块冲突的卡片与分组保持原位不跳动，仅对新增项或真正发生碰撞的项进行整齐排布
      const occupiedRects = [...nodeRects];
      const lockedBlocks = new Set();

      // 1) 先锁定所有用户手动拖拽过的卡片与分组
      for (const band of bands) {
        for (const blk of band.blocks) {
          if (blk.type === 'card') {
            const k = blk.rec.item.key;
            if (hiddenKeys.has(k)) continue;
            if (manualKeys.has(k) && layout.has(k)) {
              const g = layout.get(k);
              occupiedRects.push({ x: g.x, y: g.y, w: g.w, h: collapsedKeys.has(k) ? COLLAPSED_H : g.h });
              lockedBlocks.add(blk);
            }
          } else {
            const pk = blk.pack;
            if (isGroupManual(pk)) {
              const unplaced = pk.members.filter(m => !layout.has(m.item.key));
              if (unplaced.length) {
                const exRects = pk.members.map(m => layout.get(m.item.key)).filter(Boolean);
                const baseX = Math.min(...exRects.map(r => r.x));
                const baseY = Math.max(...exRects.map(r => r.y + r.h)) + GRP_CELL_GAP;
                unplaced.forEach(({ item: normalized, meta }, idx) => {
                  const col = idx % pk.cols;
                  const row = Math.floor(idx / pk.cols);
                  layout.set(normalized.key, {
                    x: baseX + col * (pk.cellW + GRP_CELL_GAP),
                    y: baseY + row * (pk.cellH + GRP_CELL_GAP),
                    w: meta.w,
                    h: meta.h
                  });
                });
              }
              const gr = getGroupRectFromLayout(pk);
              if (gr) occupiedRects.push(gr);
              lockedBlocks.add(blk);
            }
          }
        }
      }

      // 2) 再保留已自动定位且无碰撞的卡片与分组，彻底杜绝周期刷新导致位置乱跳
      for (const band of bands) {
        for (const blk of band.blocks) {
          if (lockedBlocks.has(blk)) continue;
          if (blk.type === 'card') {
            const k = blk.rec.item.key;
            if (hiddenKeys.has(k)) continue;
            const g = layout.get(k);
            if (g) {
              const curRect = { x: g.x, y: g.y, w: g.w, h: collapsedKeys.has(k) ? COLLAPSED_H : g.h };
              if (!occupiedRects.some(r => rectsOverlap(curRect, r, 6))) {
                occupiedRects.push(curRect);
                lockedBlocks.add(blk);
              }
            }
          } else {
            const pk = blk.pack;
            if (pk.members.every(m => layout.has(m.item.key))) {
              const gr = getGroupRectFromLayout(pk);
              if (gr && !occupiedRects.some(r => rectsOverlap(gr, r, 6))) {
                occupiedRects.push(gr);
                lockedBlocks.add(blk);
              }
            }
          }
        }
      }

      // 在指定起点寻找不与 occupiedRects 冲突的干净槽位（整行推进，不产生阶梯错落）
      const findCleanSlot = (w, h, startX, startY, minX = shelfLeft, maxW = MAX_ROW_W) => {
        let x = Math.round(startX);
        let y = Math.round(startY);
        for (let guard = 0; guard < 160; guard++) {
          if (x > minX && (x - minX) + w > maxW) {
            let nextRowY = y + h + GAP_Y;
            for (const r of occupiedRects) {
              if (r.x < minX + maxW && r.x + r.w > minX && r.y < y + h + GAP_Y && r.y + r.h > y) {
                nextRowY = Math.max(nextRowY, Math.round(r.y + r.h + GAP_Y));
              }
            }
            y = nextRowY;
            x = Math.round(minX);
            continue;
          }
          const cand = { x, y, w, h };
          let hit = null;
          for (const r of occupiedRects) {
            if (rectsOverlap(cand, r, 12)) {
              if (!hit || (r.x + r.w) > (hit.x + hit.w)) hit = r;
            }
          }
          if (!hit) {
            occupiedRects.push(cand);
            return cand;
          }
          x = Math.round(hit.x + hit.w + GAP_X);
        }
        const maxBottom = occupiedRects.reduce((m, r) => Math.max(m, r.y + r.h), y);
        const safe = { x: Math.round(minX), y: Math.round(maxBottom + GAP_Y), w, h };
        occupiedRects.push(safe);
        return safe;
      };

      const placeGroupAt = (pk, placed) => {
        const baseX = placed.x + GRP_PAD_X;
        const baseY = placed.y + GRP_PAD_TOP;
        pk.members.forEach(({ item: normalized, meta }, idx) => {
          const col = idx % pk.cols;
          const row = Math.floor(idx / pk.cols);
          layout.set(normalized.key, {
            x: baseX + col * (pk.cellW + GRP_CELL_GAP),
            y: baseY + row * (pk.cellH + GRP_CELL_GAP),
            w: meta.w,
            h: meta.h
          });
        });
      };

      // 3) 仅对尚未定位或发生碰撞的块进行结构化排布：HTML 主卡居左，派生分组整齐列在主卡右侧，独立素材整行对齐
      let bandY = shelfTop;
      for (const band of bands) {
        const isHtmlBand = band.id !== '__standalone__' && band.blocks.length > 0 && band.blocks[0].type === 'card' && band.blocks[0].rec.meta.kind === 'html';
        if (isHtmlBand) {
          const rootBlk = band.blocks[0];
          const rootKey = rootBlk.rec.item.key;
          let rootRect = null;
          if (!hiddenKeys.has(rootKey)) {
            if (lockedBlocks.has(rootBlk)) {
              const g = layout.get(rootKey);
              rootRect = g ? { x: g.x, y: g.y, w: g.w, h: collapsedKeys.has(rootKey) ? COLLAPSED_H : g.h } : null;
            } else {
              const cardW = rootBlk.rec.meta.w;
              const cardH = rootBlk.rec.meta.h;
              const effH = collapsedKeys.has(rootKey) ? COLLAPSED_H : cardH;
              rootRect = findCleanSlot(cardW, effH, shelfLeft, bandY);
              layout.set(rootKey, { x: rootRect.x, y: rootRect.y, w: cardW, h: cardH });
            }
          }
          const anchorX = rootRect ? rootRect.x + rootRect.w + SIDE_GAP : shelfLeft;
          const anchorY = rootRect ? rootRect.y : bandY;
          const maxColH = Math.max((rootRect?.h || 316) + 48, 400);
          let colX = anchorX;
          let colY = anchorY;
          let colMaxRight = anchorX;
          let bandMaxBottom = rootRect ? (rootRect.y + rootRect.h) : bandY;
          for (let i = 1; i < band.blocks.length; i++) {
            const blk = band.blocks[i];
            if (lockedBlocks.has(blk)) {
              const r = blk.type === 'card' ? layout.get(blk.rec.item.key) : getGroupRectFromLayout(blk.pack);
              if (r) bandMaxBottom = Math.max(bandMaxBottom, r.y + r.h);
              continue;
            }
            if (blk.type === 'card') {
              const k = blk.rec.item.key;
              if (hiddenKeys.has(k)) continue;
              const w = blk.rec.meta.w;
              const h = collapsedKeys.has(k) ? COLLAPSED_H : blk.rec.meta.h;
              if (colY > anchorY && (colY - anchorY) + h > maxColH) {
                colX = colMaxRight + GAP_X;
                colY = anchorY;
              }
              const placed = findCleanSlot(w, h, colX, colY, anchorX, MAX_ROW_W);
              layout.set(k, { x: placed.x, y: placed.y, w: blk.rec.meta.w, h: blk.rec.meta.h });
              colY = placed.y + placed.h + 16;
              colMaxRight = Math.max(colMaxRight, placed.x + placed.w);
              bandMaxBottom = Math.max(bandMaxBottom, placed.y + placed.h);
            } else {
              const pk = blk.pack;
              if (colY > anchorY && (colY - anchorY) + pk.effGrpH > maxColH) {
                colX = colMaxRight + GAP_X;
                colY = anchorY;
              }
              const placed = findCleanSlot(pk.grpW, pk.effGrpH, colX, colY, anchorX, MAX_ROW_W);
              placeGroupAt(pk, placed);
              colY = placed.y + placed.h + 16;
              colMaxRight = Math.max(colMaxRight, placed.x + placed.w);
              bandMaxBottom = Math.max(bandMaxBottom, placed.y + placed.h);
            }
          }
          if (bandMaxBottom > bandY) bandY = Math.round(bandMaxBottom + BAND_GAP);
        } else {
          let curX = shelfLeft;
          let rowY = bandY;
          let rowMaxH = 0;
          for (const blk of band.blocks) {
            if (lockedBlocks.has(blk)) {
              const r = blk.type === 'card' ? layout.get(blk.rec.item.key) : getGroupRectFromLayout(blk.pack);
              if (r) bandY = Math.max(bandY, Math.round(r.y + r.h + BAND_GAP));
              continue;
            }
            if (blk.type === 'card') {
              const { item: normalized, meta } = blk.rec;
              const key = normalized.key;
              if (hiddenKeys.has(key)) continue;
              const prevEntry = entries.get(key);
              const cardW = prevEntry?.naturalW || meta.w;
              const cardH = prevEntry?.naturalH || meta.h;
              const effH = collapsedKeys.has(key) ? COLLAPSED_H : cardH;
              if (curX > shelfLeft && (curX - shelfLeft) + cardW > MAX_ROW_W) {
                rowY = Math.round(rowY + Math.max(rowMaxH, effH) + GAP_Y);
                curX = shelfLeft;
                rowMaxH = 0;
              }
              const placed = findCleanSlot(cardW, effH, curX, rowY);
              layout.set(key, { x: placed.x, y: placed.y, w: cardW, h: cardH });
              curX = placed.x + placed.w + GAP_X;
              rowY = placed.y;
              rowMaxH = Math.max(rowMaxH, placed.h);
            } else {
              const pk = blk.pack;
              if (curX > shelfLeft && (curX - shelfLeft) + pk.grpW > MAX_ROW_W) {
                rowY = Math.round(rowY + Math.max(rowMaxH, pk.effGrpH) + GAP_Y);
                curX = shelfLeft;
                rowMaxH = 0;
              }
              const placed = findCleanSlot(pk.grpW, pk.effGrpH, curX, rowY);
              placeGroupAt(pk, placed);
              curX = placed.x + placed.w + GAP_X;
              rowY = placed.y;
              rowMaxH = Math.max(rowMaxH, placed.h);
            }
          }
          if (rowMaxH > 0) bandY = Math.round(rowY + rowMaxH + BAND_GAP);
        }
      }

      // 同步创建/更新所有卡片 DOM
      for (const band of bands) {
        for (const blk of band.blocks) {
          if (blk.type === 'card') {
            ensureCardEntry(blk.rec.item, blk.rec.meta);
          } else {
            for (const m of blk.pack.members) ensureCardEntry(m.item, m.meta);
          }
        }
      }

      for (const [key, entry] of [...entries.entries()]) {
        if (!seen.has(key)) {
          entry.el.remove();
          entries.delete(key);
          layout.delete(key);
          manualKeys.delete(key);
        }
      }
      syncVisualGroups(groupSpecs);
      updateConnectors();
    }

    function focus(key) {
      const normKey = String(key || '').includes('::')
        ? String(key).split('::').slice(1).join('::').replace(/\\/g, '/').toLowerCase()
        : String(key || '').replace(/\\/g, '/').toLowerCase();
      const entry = entries.get(normKey) || entries.get(key);
      if (!entry) return null;
      hiddenKeys.delete(entry.key);
      collapsedKeys.delete(entry.key);
      if (entry.btnFold) {
        entry.btnFold.title = '收起预览';
        entry.btnFold.setAttribute('aria-expanded', 'true');
      }
      entry.el.hidden = false;
      applyCardGeom(entry);
      updateConnectors();
      entry.el.classList.remove('is-flash');
      void entry.el.offsetWidth;
      entry.el.classList.add('is-flash');
      return layout.get(entry.key) || null;
    }

    return {
      sync,
      focus,
      updateConnectors,
      getMinimapItems() {
        const cards = [];
        for (const [key, entry] of entries.entries()) {
          if (!entry || entry.el.hidden) continue;
          const g = layout.get(key);
          if (!g) continue;
          cards.push({
            key,
            x: g.x,
            y: g.y,
            w: g.w,
            h: collapsedKeys.has(key) ? COLLAPSED_H : g.h,
            kind: entry.meta?.kind || 'file',
            isUserAsset: Boolean(entry.item?.isUserAsset),
            selected: selectedVisualKey === key
          });
        }
        const groups = [];
        for (const grp of visualGroups.values()) {
          if (!grp || grp.el.hidden || !grp.rect) continue;
          groups.push({
            id: grp.id,
            x: grp.rect.x,
            y: grp.rect.y,
            w: grp.rect.w,
            h: grp.rect.h,
            color: grp.color || ''
          });
        }
        return { cards, groups };
      },
      pickAndImportAssets,
      clearSelection() {
        selectVisualCard(null);
      },
      deleteSelected() {
        if (selectedVisualKey && importedAssets.has(selectedVisualKey)) {
          return removeImportedAssetWithUndo(selectedVisualKey);
        }
        return false;
      },
      resetLayout() {
        manualKeys.clear();
        layout.clear();
        invalidKeys.clear();
        lastAutoLayoutSig = '';
      },
      unhideNode(nodeId) {
        let changed = false;
        for (const entry of entries.values()) {
          const owns = entry.item.nodeId === nodeId || (Array.isArray(entry.item.nodeIds) && entry.item.nodeIds.includes(nodeId));
          if (owns && (hiddenKeys.has(entry.key) || collapsedKeys.has(entry.key))) {
            hiddenKeys.delete(entry.key);
            collapsedKeys.delete(entry.key);
            if (entry.btnFold) {
              entry.btnFold.title = '收起预览';
              entry.btnFold.setAttribute('aria-expanded', 'true');
            }
            entry.el.hidden = false;
            applyCardGeom(entry);
            changed = true;
          }
        }
        if (changed) updateConnectors();
        return changed;
      },
      destroy() {
        for (const entry of entries.values()) entry.el.remove();
        entries.clear();
        for (const grp of visualGroups.values()) grp.el.remove();
        visualGroups.clear();
        opts.getConnectLayer?.()?.replaceChildren();
      }
    };
  }

  // ---------------- 节点就地反问 / 审批浮层（团队协作与蓝图共用） ----------------
  let activeAskPop = null;
  function ensureNodeAskStyles() {
    if (typeof document === 'undefined' || document.getElementById('uc-node-ask-style')) return;
    const style = document.createElement('style');
    style.id = 'uc-node-ask-style';
    const nonce = document.querySelector('style[nonce]')?.nonce || document.querySelector('script[nonce]')?.nonce || '';
    if (nonce) style.setAttribute('nonce', nonce);
    style.textContent = `
      .tc-node.has-ask .tc-node-box { stroke: var(--uc-ask, #e68214); stroke-width: 1.6; }
      .tc-node-live.is-ask { cursor: pointer; }
      .tc-node-live.is-ask .tc-node-live-box { fill: color-mix(in srgb, var(--uc-ask, #e68214) 15%, var(--vscode-editorWidget-background, #252526)); stroke: color-mix(in srgb, var(--uc-ask, #e68214) 55%, transparent); stroke-width: 1; }
      .tc-node-live.is-ask:hover .tc-node-live-box { fill: color-mix(in srgb, var(--uc-ask, #e68214) 24%, var(--vscode-editorWidget-background, #252526)); }
      .tc-node-live.is-ask .tc-node-live-dot { fill: var(--uc-ask, #e68214); }
      .tc-node-live.is-ask .tc-node-live-text { fill: var(--vscode-foreground, #e5e5e5); font-weight: 500; }
      .tc-node-askpill, .tc-node-ask-mini { cursor: pointer; }
      .tc-node-askpill-box { fill: var(--uc-ask, #e68214); }
      .tc-node-askpill:hover .tc-node-askpill-box, .tc-node-ask-mini:hover .tc-node-askpill-box { fill: color-mix(in srgb, var(--uc-ask, #e68214) 85%, #ffffff); }
      .tc-node-askpill-text { fill: #ffffff; font-size: 9.5px; font-weight: 600; pointer-events: none; }
      .uc-ask-pop { position: fixed; z-index: 1200; width: 356px; max-width: calc(100vw - 24px); max-height: min(76vh, 520px); display: flex; flex-direction: column; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--uc-ask, #e68214) 48%, var(--vscode-widget-border, rgba(128,128,128,.35))); background: var(--vscode-editorWidget-background, var(--vscode-sideBar-background, #1e1e1e)); color: var(--vscode-foreground, #e5e5e5); box-shadow: 0 12px 32px rgba(0,0,0,.38); overflow: hidden; font-size: 12.5px; line-height: 1.5; }
      .uc-ask-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--vscode-widget-border, rgba(128,128,128,.22)); background: color-mix(in srgb, var(--uc-ask, #e68214) 11%, transparent); }
      .uc-ask-title { font-weight: 600; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .uc-ask-badge { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 999px; font-size: 11px; font-weight: 600; background: color-mix(in srgb, var(--uc-ask, #e68214) 22%, transparent); color: var(--uc-ask, #e68214); flex-shrink: 0; }
      .uc-ask-close { border: 0; background: transparent; color: var(--vscode-descriptionForeground, #999); cursor: pointer; font-size: 15px; line-height: 1; padding: 2px 5px; border-radius: 4px; }
      .uc-ask-close:hover { background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,.2)); color: var(--vscode-foreground, #fff); }
      .uc-ask-body { padding: 11px 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 9px; }
      .uc-ask-step { font-size: 11px; color: var(--vscode-descriptionForeground, #999); }
      .uc-ask-q { font-weight: 500; white-space: pre-wrap; word-break: break-word; }
      .uc-ask-detail { font-size: 11.5px; color: var(--vscode-descriptionForeground, #aaa); white-space: pre-wrap; word-break: break-word; max-height: 120px; overflow-y: auto; padding: 6px 8px; border-radius: 6px; background: color-mix(in srgb, var(--vscode-editor-background, #141414) 65%, transparent); border: 1px solid var(--vscode-widget-border, rgba(128,128,128,.18)); }
      .uc-ask-opts { display: flex; flex-direction: column; gap: 6px; }
      .uc-ask-opt { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; width: 100%; padding: 7px 10px; border-radius: 7px; border: 1px solid var(--vscode-widget-border, rgba(128,128,128,.28)); background: color-mix(in srgb, var(--vscode-input-background, #2a2a2a) 75%, transparent); color: var(--vscode-foreground, #e5e5e5); cursor: pointer; font-size: 12px; transition: border-color .12s, background .12s; }
      .uc-ask-opt:hover { border-color: var(--vscode-focusBorder, #007fd4); background: color-mix(in srgb, var(--vscode-focusBorder, #007fd4) 12%, transparent); }
      .uc-ask-opt.selected { border-color: var(--vscode-focusBorder, #007fd4); background: color-mix(in srgb, var(--vscode-focusBorder, #007fd4) 20%, transparent); }
      .uc-ask-opt-row { display: flex; align-items: center; gap: 6px; width: 100%; }
      .uc-ask-opt-rec { font-size: 10px; padding: 0 5px; border-radius: 999px; background: color-mix(in srgb, var(--vscode-focusBorder, #007fd4) 25%, transparent); color: var(--vscode-textLink-foreground, #4daafc); flex-shrink: 0; }
      .uc-ask-opt-desc { font-size: 11px; color: var(--vscode-descriptionForeground, #999); }
      .uc-ask-input { width: 100%; box-sizing: border-box; min-height: 60px; max-height: 150px; resize: vertical; padding: 7px 9px; border-radius: 6px; border: 1px solid var(--vscode-input-border, rgba(128,128,128,.35)); background: var(--vscode-input-background, #1f1f1f); color: var(--vscode-input-foreground, #e5e5e5); font: inherit; font-size: 12px; }
      .uc-ask-input:focus { outline: none; border-color: var(--vscode-focusBorder, #007fd4); }
      .uc-ask-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 9px 12px; border-top: 1px solid var(--vscode-widget-border, rgba(128,128,128,.22)); }
      .uc-ask-foot-left, .uc-ask-foot-right { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .uc-ask-btn { padding: 5px 11px; border-radius: 6px; border: 1px solid var(--vscode-widget-border, rgba(128,128,128,.32)); background: transparent; color: var(--vscode-foreground, #e5e5e5); cursor: pointer; font-size: 12px; }
      .uc-ask-btn:hover { background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,.2)); }
      .uc-ask-btn.primary { border-color: transparent; background: var(--vscode-button-background, #0e639c); color: var(--vscode-button-foreground, #fff); font-weight: 500; }
      .uc-ask-btn.primary:hover { background: var(--vscode-button-hoverBackground, #1177bb); }
      .uc-ask-btn.danger { border-color: color-mix(in srgb, var(--vscode-errorForeground, #f48771) 45%, transparent); color: var(--vscode-errorForeground, #f48771); }
      .uc-ask-btn:disabled { opacity: .55; cursor: not-allowed; }
      .uc-ask-err { font-size: 11.5px; color: var(--vscode-errorForeground, #f48771); }
      .uc-ask-dock { position: absolute; z-index: 35; width: 328px; max-height: 400px; display: flex; flex-direction: column; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--uc-ask, #e68214) 55%, var(--vscode-widget-border, rgba(128,128,128,.35))); border-left: 3px solid var(--uc-ask, #e68214); background: var(--vscode-editorWidget-background, var(--vscode-sideBar-background, #1e1e1e)); color: var(--vscode-foreground, #e5e5e5); box-shadow: 0 10px 28px rgba(0,0,0,.42); overflow: hidden; font-size: 12px; line-height: 1.48; pointer-events: auto; user-select: text; }
      .uc-ask-dock .uc-ask-head { padding: 7px 10px; }
      .uc-ask-dock .uc-ask-body { padding: 9px 10px; gap: 7px; }
      .uc-ask-dock .uc-ask-foot { padding: 7px 10px; }
      .uc-ask-dock .uc-ask-opt { padding: 6px 9px; font-size: 11.5px; }
      .uc-ask-dock .uc-ask-input { min-height: 46px; max-height: 120px; font-size: 11.5px; }
      .uc-ask-dock .uc-ask-btn { padding: 4px 10px; font-size: 11.5px; }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function closeNodeAskPopover() {
    if (!activeAskPop) return;
    const cur = activeAskPop;
    activeAskPop = null;
    try { cur.cleanup?.(); } catch {}
    try { cur.el?.remove?.(); } catch {}
  }

  function buildNodeAskCardDom(pop, opts, cardOpts = {}) {
    const { onClose = null, isDock = false } = cardOpts;
    const {
      nodeName = '节点',
      item = null,
      onSubmitQuestion = null,
      onSkipQuestion = null,
      onConfirm = null,
      onReply = null,
      onOpenChat = null
    } = opts || {};
    if (!item) return;

    const kind = item.kind === 'followup' ? 'followup' : (item.kind === 'question' ? 'question' : 'confirm');
    const badgeLabel = kind === 'confirm' ? '待授权' : '询问';

    const head = document.createElement('div');
    head.className = 'uc-ask-head';
    const titleWrap = document.createElement('div');
    titleWrap.style.cssText = 'display:flex;align-items:center;gap:6px;min-width:0;';
    const badge = document.createElement('span');
    badge.className = 'uc-ask-badge';
    badge.textContent = badgeLabel;
    const titleEl = document.createElement('span');
    titleEl.className = 'uc-ask-title';
    titleEl.textContent = `${nodeName}`;
    titleWrap.append(badge, titleEl);
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'uc-ask-close';
    closeBtn.textContent = isDock ? '−' : '×';
    closeBtn.title = isDock ? '收起卡片（点击节点上的提示条可再展开）' : '关闭';
    closeBtn.onclick = () => onClose?.();
    head.append(titleWrap, closeBtn);

    const body = document.createElement('div');
    body.className = 'uc-ask-body';
    const foot = document.createElement('div');
    foot.className = 'uc-ask-foot';
    const errBox = document.createElement('div');
    errBox.className = 'uc-ask-err';
    errBox.hidden = true;

    pop.append(head, body, foot);

    const setError = (msg) => {
      errBox.textContent = String(msg || '');
      errBox.hidden = !msg;
    };
    const setBusy = (yes) => {
      for (const b of pop.querySelectorAll('button,textarea,input')) b.disabled = Boolean(yes);
    };

    if (kind === 'question' && Array.isArray(item.questions) && item.questions.length) {
      const qs = item.questions.map((q, qi) => ({
        id: String(q.id ?? `q_${qi}`),
        type: String(q.type || 'singleSelect'),
        title: String(q.title || q.question || `问题 ${qi + 1}`),
        detail: String(q.detail || q.recommendation || ''),
        allowFreeform: q.allowFreeform !== false && q.allow_custom !== false,
        recommendedId: String(q.recommended_option_id || (Array.isArray(q.options) ? q.options.find(o => o.recommended)?.id : '') || ''),
        options: Array.isArray(q.options) ? q.options.map((o, oi) => ({
          id: String(o.id ?? `opt_${oi}`),
          label: String(o.label || o.id || `选项 ${oi + 1}`),
          description: String(o.description || ''),
          value: o.value !== undefined ? o.value : (o.id ?? o.label),
          recommended: Boolean(o.recommended) || (q.recommended_option_id && String(o.id) === String(q.recommended_option_id))
        })) : []
      }));
      let idx = 0;
      const draft = qs.map(q => {
        const rec = q.options.find(o => o.recommended || o.id === q.recommendedId) || (q.type === 'singleSelect' ? q.options[0] : null);
        return { optionIds: rec ? [rec.id] : [], custom: '' };
      });

      const buildNativeAnswers = () => {
        const rec = {};
        qs.forEach((q, i) => {
          const d = draft[i];
          const custom = d.custom.trim();
          if (q.type === 'text' || (!q.options.length && custom)) {
            rec[q.id] = custom;
          } else if (q.type === 'multiSelect') {
            const vals = d.optionIds.map(oid => q.options.find(o => o.id === oid)?.value ?? oid);
            rec[q.id] = custom ? { selectedValues: vals, freeformValue: custom } : vals;
          } else {
            const oid = d.optionIds[0];
            const opt = q.options.find(o => o.id === oid);
            if (custom && opt) rec[q.id] = { selectedValue: opt.value ?? opt.label, freeformValue: custom };
            else if (custom) rec[q.id] = { freeformValue: custom };
            else if (opt) rec[q.id] = opt.value ?? opt.label;
          }
        });
        return rec;
      };
      const buildBrokerAnswers = () => qs.map((q, i) => ({
        option_ids: draft[i].optionIds,
        custom: draft[i].custom.trim() || null
      }));

      const submitAll = async () => {
        if (typeof onSubmitQuestion !== 'function') return;
        setError('');
        setBusy(true);
        try {
          await onSubmitQuestion({
            item,
            nativeAnswers: buildNativeAnswers(),
            brokerAnswers: buildBrokerAnswers()
          });
          onClose?.();
        } catch (err) {
          setBusy(false);
          setError(err?.message || String(err));
        }
      };

      const paint = () => {
        const q = qs[idx];
        const d = draft[idx];
        body.replaceChildren();
        foot.replaceChildren();
        if (qs.length > 1) {
          const step = document.createElement('div');
          step.className = 'uc-ask-step';
          step.textContent = `问题 ${idx + 1} / ${qs.length}`;
          body.append(step);
        }
        const qEl = document.createElement('div');
        qEl.className = 'uc-ask-q';
        qEl.textContent = q.title;
        body.append(qEl);
        if (q.detail) {
          const det = document.createElement('div');
          det.className = 'uc-ask-detail';
          det.textContent = q.detail;
          body.append(det);
        }
        if (q.options.length) {
          const optsEl = document.createElement('div');
          optsEl.className = 'uc-ask-opts';
          for (const opt of q.options) {
            const btn = document.createElement('button');
            btn.type = 'button';
            const isSel = d.optionIds.includes(opt.id);
            btn.className = 'uc-ask-opt' + (isSel ? ' selected' : '');
            const row = document.createElement('div');
            row.className = 'uc-ask-opt-row';
            const lbl = document.createElement('span');
            lbl.textContent = opt.label;
            row.append(lbl);
            if (opt.recommended) {
              const recTag = document.createElement('span');
              recTag.className = 'uc-ask-opt-rec';
              recTag.textContent = '推荐';
              row.append(recTag);
            }
            btn.append(row);
            if (opt.description) {
              const desc = document.createElement('div');
              desc.className = 'uc-ask-opt-desc';
              desc.textContent = opt.description;
              btn.append(desc);
            }
            btn.onclick = () => {
              if (q.type === 'multiSelect') {
                if (d.optionIds.includes(opt.id)) d.optionIds = d.optionIds.filter(x => x !== opt.id);
                else d.optionIds = [...d.optionIds, opt.id];
              } else {
                d.optionIds = [opt.id];
              }
              paint();
            };
            optsEl.append(btn);
          }
          body.append(optsEl);
        }
        if (q.allowFreeform || !q.options.length) {
          const ta = document.createElement('textarea');
          ta.className = 'uc-ask-input';
          ta.placeholder = q.options.length ? '补充自定义回答（可选，Enter 提交，Shift+Enter 换行）' : '输入你的回答（Enter 提交，Shift+Enter 换行）';
          ta.value = d.custom;
          ta.oninput = () => { d.custom = ta.value; };
          ta.onkeydown = (ev) => {
            if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
              ev.preventDefault();
              if (idx < qs.length - 1) { idx++; paint(); }
              else void submitAll();
            }
          };
          body.append(ta);
        }
        body.append(errBox);

        const left = document.createElement('div');
        left.className = 'uc-ask-foot-left';
        if (typeof onOpenChat === 'function') {
          const openBtn = document.createElement('button');
          openBtn.type = 'button';
          openBtn.className = 'uc-ask-btn';
          openBtn.textContent = '打开对话';
          openBtn.onclick = () => { if (!isDock) onClose?.(); onOpenChat(); };
          left.append(openBtn);
        }
        if (typeof onSkipQuestion === 'function') {
          const skipBtn = document.createElement('button');
          skipBtn.type = 'button';
          skipBtn.className = 'uc-ask-btn';
          skipBtn.textContent = '跳过';
          skipBtn.onclick = async () => {
            setError('');
            setBusy(true);
            try { await onSkipQuestion({ item }); onClose?.(); }
            catch (err) { setBusy(false); setError(err?.message || String(err)); }
          };
          left.append(skipBtn);
        }

        const right = document.createElement('div');
        right.className = 'uc-ask-foot-right';
        if (idx > 0) {
          const prevBtn = document.createElement('button');
          prevBtn.type = 'button';
          prevBtn.className = 'uc-ask-btn';
          prevBtn.textContent = '上一题';
          prevBtn.onclick = () => { idx--; paint(); };
          right.append(prevBtn);
        }
        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'uc-ask-btn primary';
        nextBtn.textContent = idx < qs.length - 1 ? '下一题' : '提交回答';
        nextBtn.onclick = () => {
          if (idx < qs.length - 1) { idx++; paint(); }
          else void submitAll();
        };
        right.append(nextBtn);
        foot.append(left, right);
      };
      paint();
    } else if (kind === 'followup') {
      const qEl = document.createElement('div');
      qEl.className = 'uc-ask-q';
      qEl.textContent = item.text || '节点向你发起了追问：';
      body.append(qEl);
      if (item.fullText && item.fullText.trim() !== String(item.text || '').trim()) {
        const det = document.createElement('div');
        det.className = 'uc-ask-detail';
        det.textContent = item.fullText;
        body.append(det);
      }
      const ta = document.createElement('textarea');
      ta.className = 'uc-ask-input';
      ta.placeholder = '直接在这里输入你的回答（Enter 发送，Shift+Enter 换行）';
      const doReply = async () => {
        const txt = ta.value.trim();
        if (!txt) { setError('请先输入回答内容'); ta.focus(); return; }
        if (typeof onReply !== 'function') return;
        setError('');
        setBusy(true);
        try { await onReply({ item, text: txt }); onClose?.(); }
        catch (err) { setBusy(false); setError(err?.message || String(err)); }
      };
      ta.onkeydown = (ev) => {
        if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
          ev.preventDefault();
          void doReply();
        }
      };
      body.append(ta, errBox);

      const left = document.createElement('div');
      left.className = 'uc-ask-foot-left';
      if (typeof onOpenChat === 'function') {
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'uc-ask-btn';
        openBtn.textContent = '打开对话';
        openBtn.onclick = () => { if (!isDock) onClose?.(); onOpenChat(); };
        left.append(openBtn);
      }
      const right = document.createElement('div');
      right.className = 'uc-ask-foot-right';
      const sendBtn = document.createElement('button');
      sendBtn.type = 'button';
      sendBtn.className = 'uc-ask-btn primary';
      sendBtn.textContent = '直接回答';
      sendBtn.onclick = () => void doReply();
      right.append(sendBtn);
      foot.append(left, right);
      if (!isDock) setTimeout(() => { try { ta.focus(); } catch {} }, 0);
    } else {
      const qEl = document.createElement('div');
      qEl.className = 'uc-ask-q';
      qEl.textContent = item.title || '等待你的确认';
      body.append(qEl);
      const detailText = [item.message, item.dangerReason ? `高风险提示：${item.dangerReason}` : '', item.detail].filter(Boolean).join('\n');
      if (detailText) {
        const det = document.createElement('div');
        det.className = 'uc-ask-detail';
        det.textContent = detailText;
        body.append(det);
      }
      body.append(errBox);

      const runConfirm = async (payload) => {
        if (typeof onConfirm !== 'function') return;
        setError('');
        setBusy(true);
        try { await onConfirm({ item, ...payload }); onClose?.(); }
        catch (err) { setBusy(false); setError(err?.message || String(err)); }
      };

      const left = document.createElement('div');
      left.className = 'uc-ask-foot-left';
      if (typeof onOpenChat === 'function') {
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'uc-ask-btn';
        openBtn.textContent = '打开对话';
        openBtn.onclick = () => { if (!isDock) onClose?.(); onOpenChat(); };
        left.append(openBtn);
      }
      const right = document.createElement('div');
      right.className = 'uc-ask-foot-right';
      if (item.customOptions && Array.isArray(item.options) && item.options.length) {
        for (const o of item.options.slice(0, 6)) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'uc-ask-btn ' + (o.kind === 'deny' ? 'danger' : 'primary');
          b.textContent = o.label || o.id;
          b.onclick = () => void runConfirm({ allow: o.kind !== 'deny', decision: o.kind === 'deny' ? 'deny' : 'allow_once', option: o.id });
          right.append(b);
        }
      } else {
        const denyBtn = document.createElement('button');
        denyBtn.type = 'button';
        denyBtn.className = 'uc-ask-btn danger';
        denyBtn.textContent = '拒绝';
        denyBtn.onclick = () => void runConfirm({ allow: false, decision: 'deny' });
        const allowBtn = document.createElement('button');
        allowBtn.type = 'button';
        allowBtn.className = 'uc-ask-btn primary';
        allowBtn.textContent = '允许本次';
        allowBtn.onclick = () => void runConfirm({ allow: true, decision: 'allow_once' });
        right.append(denyBtn, allowBtn);
        if (item.source === 'broker') {
          const sessBtn = document.createElement('button');
          sessBtn.type = 'button';
          sessBtn.className = 'uc-ask-btn';
          sessBtn.textContent = '同类免问';
          sessBtn.onclick = () => void runConfirm({ allow: true, decision: 'allow_session' });
          right.insertBefore(sessBtn, allowBtn);
        }
      }
      foot.append(left, right);
    }
  }

  function openNodeAskPopover(opts) {
    ensureNodeAskStyles();
    closeNodeAskPopover();
    const { anchor, nodeName = '节点', item = null } = opts || {};
    if (!item || typeof document === 'undefined') return;

    const pop = document.createElement('div');
    pop.className = 'tc-wpop uc-ask-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', `${nodeName} 提问`);
    buildNodeAskCardDom(pop, opts, { onClose: closeNodeAskPopover, isDock: false });

    document.body.append(pop);
    const rect = anchor?.getBoundingClientRect?.() || { left: window.innerWidth / 2 - 170, top: 80, right: window.innerWidth / 2 + 170, bottom: 120 };
    const pr = pop.getBoundingClientRect();
    let leftPos = rect.right + 10;
    if (leftPos + pr.width > window.innerWidth - 12) leftPos = rect.left - pr.width - 10;
    if (leftPos < 12) leftPos = Math.max(12, Math.min(window.innerWidth - pr.width - 12, rect.left));
    let topPos = rect.top - 12;
    if (topPos + pr.height > window.innerHeight - 12) topPos = window.innerHeight - pr.height - 12;
    if (topPos < 12) topPos = 12;
    pop.style.left = Math.round(leftPos) + 'px';
    pop.style.top = Math.round(topPos) + 'px';

    const onDocDown = (ev) => {
      if (pop.contains(ev.target)) return;
      if (anchor?.contains?.(ev.target)) return;
      closeNodeAskPopover();
    };
    const onDocKey = (ev) => {
      if (ev.key === 'Escape') closeNodeAskPopover();
    };
    setTimeout(() => {
      document.addEventListener('pointerdown', onDocDown, true);
      document.addEventListener('keydown', onDocKey, true);
    }, 0);
    activeAskPop = {
      el: pop,
      cleanup: () => {
        document.removeEventListener('pointerdown', onDocDown, true);
        document.removeEventListener('keydown', onDocKey, true);
      }
    };
  }

  function createNodeAskDockManager(layerEl) {
    const entries = new Map();
    const collapsedSigs = new Map();
    let lastItems = [];
    let lastPosMap = {};
    let topZ = 35;

    function sigOf(item) {
      if (!item) return '';
      const qPart = Array.isArray(item.questions)
        ? item.questions.map(q => `${q.id || ''}:${q.title || q.question || ''}:${Array.isArray(q.options) ? q.options.length : 0}`).join('|')
        : '';
      const optPart = Array.isArray(item.options) ? item.options.map(o => `${o.id || ''}:${o.label || ''}`).join('|') : '';
      return [
        item.kind || '',
        item.id || item.interactionId || item.proposalId || '',
        item.title || '',
        item.message || '',
        item.text || '',
        qPart,
        optPart
      ].join('::');
    }

    function place(elNode, p) {
      if (!elNode || !p) return;
      elNode.style.left = `${Math.round(p.x + NODE_W + 14)}px`;
      elNode.style.top = `${Math.round(p.y - 4)}px`;
    }

    function sync(items, posMap) {
      ensureNodeAskStyles();
      lastItems = Array.isArray(items) ? items : [];
      lastPosMap = posMap || {};
      if (!layerEl) return;
      const activeIds = new Set();
      for (const it of lastItems) {
        const nodeId = it?.nodeId;
        const dockOpts = it?.dockOpts;
        const p = nodeId ? lastPosMap[nodeId] : null;
        if (!nodeId || !dockOpts?.item || !p) continue;
        activeIds.add(nodeId);
        const sig = sigOf(dockOpts.item);
        if (collapsedSigs.get(nodeId) === sig) {
          const existing = entries.get(nodeId);
          if (existing) { existing.el.remove(); entries.delete(nodeId); }
          continue;
        }
        const existing = entries.get(nodeId);
        if (existing && existing.sig === sig) {
          place(existing.el, p);
          continue;
        }
        if (existing) { existing.el.remove(); entries.delete(nodeId); }
        const dock = document.createElement('div');
        dock.className = 'uc-ask-dock';
        dock.dataset.nodeId = nodeId;
        dock.setAttribute('role', 'region');
        dock.setAttribute('aria-label', `${dockOpts.nodeName || '节点'} 交互卡片`);
        for (const evName of ['pointerdown', 'mousedown', 'dblclick', 'contextmenu']) {
          dock.addEventListener(evName, ev => {
            ev.stopPropagation();
            if (evName === 'pointerdown') dock.style.zIndex = String(++topZ);
          });
        }
        buildNodeAskCardDom(dock, dockOpts, {
          isDock: true,
          onClose: () => {
            collapsedSigs.set(nodeId, sig);
            dock.remove();
            entries.delete(nodeId);
          }
        });
        place(dock, p);
        layerEl.append(dock);
        entries.set(nodeId, { sig, el: dock });
      }
      for (const [nodeId, entry] of entries.entries()) {
        if (!activeIds.has(nodeId)) {
          entry.el.remove();
          entries.delete(nodeId);
        }
      }
      for (const nodeId of [...collapsedSigs.keys()]) {
        if (!activeIds.has(nodeId)) collapsedSigs.delete(nodeId);
      }
    }

    function updatePositions(posMap) {
      if (!posMap) return;
      lastPosMap = posMap;
      for (const [nodeId, entry] of entries.entries()) {
        if (posMap[nodeId]) place(entry.el, posMap[nodeId]);
      }
    }

    function expand(nodeId, fallbackAnchor, fallbackOpts) {
      collapsedSigs.delete(nodeId);
      const found = lastItems.find(it => it?.nodeId === nodeId);
      if (found && lastPosMap[nodeId]) {
        sync(lastItems, lastPosMap);
        const entry = entries.get(nodeId);
        if (entry?.el) entry.el.style.zIndex = String(++topZ);
        return;
      }
      if (fallbackOpts) openNodeAskPopover({ ...fallbackOpts, anchor: fallbackAnchor });
    }

    function destroy() {
      for (const entry of entries.values()) entry.el.remove();
      entries.clear();
      collapsedSigs.clear();
    }

    return { sync, updatePositions, expand, destroy };
  }

  window.AllDeUnifiedCanvas = {
    NODE_W,
    NODE_H,
    TITLE_H,
    NODE_R,
    SLOT1,
    SLOT2,
    WID1,
    WID2,
    PORT_R,
    GRID,
    PW,
    PH,
    PROW,
    P_OUT_Y,
    MINI_W,
    MINI_H,
    PALETTE,
    PORT_COLORS,
    GROUP_COLORS,
    NOTE_COLORS,
    NOTE_DEFAULT_W,
    NOTE_DEFAULT_H,
    OUT_PORTS,
    CUSTOM_KEYS,
    colorOf,
    initialOf,
    fitText,
    cutText,
    isCustomized,
    spline,
    viaPath,
    portXY,
    edgePath,
    renderNode,
    buildToolbarDom,
    renderStatusChips,
    createCustomEditor,
    createGraphStage,
    detectVisualKind,
    openVisualModal,
    createVisualCardsManager,
    openNodeAskPopover,
    closeNodeAskPopover,
    createNodeAskDockManager
  };
})();
