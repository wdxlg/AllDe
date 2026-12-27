// Shared browser component. No workbench services, filesystem or transport here.
// Loaded both as a workbench side effect and as a classic script in the two shells.
(() => {
  const paths = {
    pen: 'M4 16 16 4l4 4L8 20l-5 1z M13 7l4 4',
    arrow: 'M4 20 20 4M8 4h12v12', rect: 'M3 5h18v14H3z',
    oval: 'M2 12a10 8 0 1 0 20 0 10 8 0 1 0-20 0',
    text: 'M4 8V4h16v4M12 4v16M8 20h8',
    erase: 'M3 14 14 3l7 7-10 11H9z M7 10l7 7M10 21h11',
    clear: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
    crop: 'M6 2v16h16M2 6h16v16',
    resize: 'M3 4h18v16H3z M7 16 17 8M7 11v5h5M12 8h5v5',
    cut: 'M3 5h12v3M3 5v14h5M12 21l-3-3L19 8l4 4-9 9zM13 14l4 4',
    key: 'M3 21 16 8l3 3L6 24zM5 5h6M8 2v6M17 18h6M20 15v6M18 2v4M16 4h4',
    minus: 'M5 12h14', plus: 'M5 12h14M12 5v14',
    fit: 'M3 9V4h5M16 4h5v5M3 15v5h5M16 20h5v-5M8 9h8v6H8z',
    undo: 'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3',
    redo: 'M15 4l6 6-6 6M21 10H10a6 6 0 0 0-6 6v3',
    close: 'M5 5l14 14M19 5 5 19'
  };
  const css = `
    :host{all:initial;display:flex;width:100%;height:100%;overflow:hidden;container:ink / inline-size;-webkit-app-region:no-drag;
      --paper:var(--vscode-editor-background,var(--dc-bg,var(--bg,#0b0d12)));
      --bar:var(--vscode-editorWidget-background,var(--dc-panel,var(--surface,#161a24)));
      --rule:var(--vscode-widget-border,var(--dc-border,var(--border,color-mix(in srgb,currentColor 10%,transparent))));
      --over:var(--vscode-toolbar-hoverBackground,var(--dc-hover,var(--hover,color-mix(in srgb,currentColor 8%,transparent))));
      --ring:var(--ad-line-hover,color-mix(in srgb,currentColor 22%,transparent));
      --accent:var(--vscode-button-background,var(--dc-blue,var(--focus,#2f81f7)));
      font:12px var(--vscode-font-family,"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif);color:var(--vscode-foreground,var(--dc-fg,var(--fg,#e6eaf2)));background:var(--paper)}
    *{box-sizing:border-box} [hidden]{display:none!important}
    main{display:flex;flex-direction:column;width:100%;min-width:0;min-height:0;user-select:none}
    header,footer,nav,section{display:flex;align-items:center;gap:3px;min-width:0}
    header,footer,section{flex:none;padding:5px 8px;background:var(--bar)}
    header{border-bottom:1px solid var(--rule)}footer,section{border-top:1px solid var(--rule)}
    header span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:500;margin:0 8px 0 3px;max-width:36%}
    section{flex-wrap:wrap;justify-content:center;overscroll-behavior:contain}
    footer{flex-wrap:nowrap}
    nav{flex:1 1 0;gap:2px;justify-content:safe center;overflow-x:auto;overscroll-behavior:contain;scrollbar-width:none}
    nav button:nth-child(7){margin-inline-start:6px}
    button,input{flex:none;font:inherit;color:inherit;border:0;border-radius:6px;min-height:26px;background:transparent;padding:4px 7px;transition:background-color 90ms ease,border-color 90ms ease}
    button{display:grid;place-items:center;cursor:pointer;white-space:nowrap}button:not(:disabled):hover{background:var(--over)}button:disabled{opacity:.38;cursor:default}
    button[aria-pressed=true]{background:var(--vscode-inputOption-activeBackground,color-mix(in srgb,var(--accent) 16%,transparent));color:var(--vscode-inputOption-activeForeground,inherit);box-shadow:inset 0 0 0 1px var(--vscode-inputOption-activeBorder,color-mix(in srgb,var(--accent) 38%,transparent))}
    button:focus-visible,input:focus-visible{outline:1px solid var(--ring);outline-offset:-1px}
    svg{width:16px;height:16px;stroke:currentColor;stroke-width:1.45;stroke-linecap:round;stroke-linejoin:round;fill:none}
    :host{color-scheme:light dark;min-width:0;min-height:0;isolation:isolate}
    article{flex:1 1 0;min-width:0;min-height:0;display:flex;overflow:auto;overscroll-behavior:contain;contain:strict;background:color-mix(in srgb,var(--paper) 92%,#777)}
    article.fitted{overflow:hidden;scrollbar-width:none}
    article::-webkit-scrollbar,output::-webkit-scrollbar{width:10px;height:10px;background:transparent}
    article::-webkit-scrollbar-button,output::-webkit-scrollbar-button{display:none;width:0;height:0}
    article::-webkit-scrollbar-track,article::-webkit-scrollbar-corner,output::-webkit-scrollbar-track,output::-webkit-scrollbar-corner{background:transparent;border:0}
    article::-webkit-scrollbar-thumb,output::-webkit-scrollbar-thumb{min-height:24px;min-width:24px;border:2px solid transparent;border-radius:999px;background-clip:padding-box;background-color:var(--vscode-scrollbarSlider-background,rgba(121,121,121,.4))}
    article::-webkit-scrollbar-thumb:hover,output::-webkit-scrollbar-thumb:hover{border-width:1px;background-color:var(--vscode-scrollbarSlider-hoverBackground,rgba(100,100,100,.7))}
    article::-webkit-scrollbar-thumb:active,output::-webkit-scrollbar-thumb:active{border-width:1px;background-color:var(--vscode-scrollbarSlider-activeBackground,rgba(191,191,191,.4))}
    article.panning canvas{cursor:grab!important}article.panning:active canvas{cursor:grabbing!important}
    figure{flex:none;position:relative;margin:auto;box-shadow:0 0 0 1px var(--rule);background:repeating-conic-gradient(var(--paper) 0 25%,var(--bar) 0 50%) 0 0/16px 16px}
    canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair;user-select:none}
    input[type=range]{width:76px;accent-color:var(--accent);padding:0}input[type=color]{width:28px;min-height:24px;height:24px;padding:1px;cursor:pointer}
    input[type=text],input[type=number]{background:var(--vscode-input-background,var(--input-bg,color-mix(in srgb,currentColor 5%,transparent)));border:1px solid var(--rule);min-width:0}input[type=text]{flex:1;max-width:480px;user-select:text}input[type=number]{width:78px}
    .dot{min-height:16px;width:16px;height:16px;padding:0;border:1px solid #80808088;border-radius:50%;margin:4px 2px}.dot[aria-pressed=true]{outline:1px solid currentColor;outline-offset:2px;box-shadow:none}
    .palette:before{content:'';width:14px;height:14px;background:var(--ink);border:1px solid #8889;border-radius:50%}
    .primary{margin-left:6px;padding:4px 15px;border-radius:6px;color:var(--vscode-button-foreground,#fff);background:var(--accent)}.primary:not(:disabled):hover{background:var(--vscode-button-hoverBackground,color-mix(in srgb,var(--accent) 88%,#fff))}
    output{flex:1;min-width:0;color:var(--vscode-descriptionForeground,var(--muted,inherit));font-size:11px;overflow-wrap:anywhere;max-height:3.5em;overflow:auto;font-variant-numeric:tabular-nums}output.error{color:var(--vscode-errorForeground,#f48771)}
    @container ink (max-width:570px){
      header,footer{gap:1px;padding:5px 6px}header span{display:none}button{padding:4px 5px}
      nav{gap:1px}nav button:nth-child(7){margin:0}
      footer .primary{margin-inline-start:3px;padding-inline:9px}
      section{gap:1px;padding:3px}input[type=range]{width:60px}
    }
    @media(pointer:coarse){button{min-height:32px;padding-inline:7px}.dot{min-height:20px;width:20px}}
    :host(.in-place),.placed{background:transparent;position:relative;overflow:hidden;cursor:default}
    .placed article{position:absolute;overflow:hidden;outline:1px solid var(--accent);background:var(--paper)}
    .placed figure{width:100%;height:100%;margin:0}
    .placed.live article,.placed.live figure{background:transparent;outline:0;box-shadow:none}
    .placed.live figure canvas:first-child{visibility:hidden}
    header.panel-title{cursor:grab;touch-action:none}
    header.panel-title.dragging{cursor:grabbing}
    header.panel-title:before{content:'';flex:none;width:9px;height:15px;margin-inline:3px 6px;opacity:.65;background:radial-gradient(circle,currentColor 1px,transparent 1.2px) 0 0/4.5px 5px}
    .ribbon{position:absolute;width:min(510px,calc(100% - 8px));max-height:calc(100% - 8px);overflow:auto;scrollbar-width:none;border:1px solid var(--rule);border-radius:10px;background:var(--bar);box-shadow:0 8px 28px rgba(0,0,0,.35);cursor:default}
    .ribbon footer{border:0;gap:2px;padding:4px}
    .ribbon nav{gap:1px}.ribbon button:not(.primary){padding-inline:5px}
    footer nav button{flex:0 1 28px;min-width:20px;padding-inline:2px}
    @container ink (max-width:385px){footer>button:not(.primary){padding-inline:3px}footer .primary{padding-inline:7px}}
    .ribbon output:not(.error){display:none}.ribbon output.error{display:block;padding:5px 9px}
    .ribbon .primary{margin-left:auto}.ribbon input[type=text]{min-width:100px}
  `;
  const make = (doc, tag, parent, text) => {
    const el = doc.createElement(tag);
    if (text) el.textContent = text;
    parent?.append(el);
    return el;
  };
  // Capture a live frame immediately, before the next blob URL replaces it.
  function snapshot(img, viewport) {
    let w = img.naturalWidth, h = img.naturalHeight, x = 0, y = 0;
    if (!w || !h) throw Error('画面尚未就绪，请刷新后再标注。');
    // A zoomed or panned remote feed may extend past the preview. Only attach
    // the visible part; the toolbar, cursor and letterboxing are not image data.
    if (viewport) {
      const clip = viewport.getBoundingClientRect(), r = img.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) throw Error('请先展开电脑画面。');
      const sx = w / r.width, sy = h / r.height;
      x = Math.max(0, Math.ceil((clip.left - r.left) * sx));
      y = Math.max(0, Math.ceil((clip.top - r.top) * sy));
      w = Math.min(w, Math.floor((clip.right - r.left) * sx)) - x;
      h = Math.min(h, Math.floor((clip.bottom - r.top) * sy)) - y;
      if (w < 1 || h < 1) throw Error('请将画面移回可见区域。');
    }
    const canvas = img.ownerDocument.createElement('canvas');
    const scale = Math.min(1, 4096 / Math.max(w, h), Math.sqrt(12000000 / (w * h)));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext('2d').drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  function open({ doc = document, source, commit, signal, mount, title, onClose, placement, copyImage, bindTitle, liveLayer, doneLabel = '继续', maxBytes = 12 * 1024 * 1024 }) {
    if (signal?.aborted || (mount || doc).querySelector('[data-allde-ink]')) return false;
    const win = doc.defaultView, previous = doc.activeElement;
    const parent = mount || doc.fullscreenElement || doc.querySelector('.monaco-workbench') || doc.body;
    const siblings = mount ? [...mount.children].filter(el => !el.inert) : [];
    const dlg = make(doc, mount ? 'div' : 'dialog', parent);
    dlg.dataset.alldeInk = 'true';
    dlg.tabIndex = -1;
    dlg.setAttribute('role','dialog');
    dlg.setAttribute('aria-label', title || (source ? '预览标注' : '绘制'));
    dlg.style.cssText = 'padding:0;overflow:hidden;outline:0;-webkit-app-region:no-drag;' + (mount
      ? 'position:absolute;inset:0;z-index:100;display:block;pointer-events:auto;'
      : 'position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(1320px,94vw);height:min(940px,92dvh);max-width:100vw;max-height:100dvh;border:1px solid var(--vscode-widget-border,var(--border,#80808044));border-radius:12px;box-shadow:0 16px 44px rgba(0,0,0,.42);background:transparent;');
    if (!mount && (bindTitle || win.innerWidth < 600)) {
      // The floatball already owns a positioned native window. Cover its client
      // area exactly, including when it is resized past the compact breakpoint.
      Object.assign(dlg.style,{margin:'0',width:'100%',height:'100%',maxWidth:'none',maxHeight:'none',border:'0',borderRadius:'0',boxShadow:'none'});
    }
    const host = make(doc, 'div', dlg);
    const root = host.attachShadow({mode:'open'});
    make(doc, 'style', root, css);
    const main = make(doc, 'main', root), header = make(doc, 'header', main);
    const setTip = (el, tip) => {
      const t = String(tip || '').trim();
      if (!el) return el;
      if (t) { el.setAttribute('data-ad-tip', t); if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', t); }
      else el.removeAttribute('data-ad-tip');
      return el;
    };
    if (bindTitle) { header.className = 'panel-title'; setTip(header, '拖动移动窗口'); }
    const releaseTitle = bindTitle?.(header, dlg);
    const article = make(doc, 'article', main), figure = make(doc, 'figure', article);
    const base = make(doc, 'canvas', figure), ink = make(doc, 'canvas', figure);
    const colors = make(doc, 'section', main), extra = make(doc, 'section', main);
    const footer = make(doc, 'footer', main);
    const caption = make(doc,'span',header,dlg.getAttribute('aria-label'));
    setTip(caption, caption.textContent);
    const note = make(doc, 'output', header);
    const ctx = ink.getContext('2d'), bg = base.getContext('2d', {willReadFrequently:true});
    let tool = 'pen', color = source ? '#ed303b' : '#141414';
    let original, view, drag, active, frame, ready = false, saving = false;
    let zoom = 1, closed = false;
    const history = [], redo = [], tools = new Map(), swatches = new Map();
    function message(text, error = false) { note.className = error ? 'error' : ''; note.textContent = text; }
    function button(parent, name, action, icon) {
      const b = make(doc, 'button', parent, icon ? '' : name);
      b.type = 'button'; setTip(b, name); b.setAttribute('aria-label', name); b.onclick = action;
      if (icon) {
        const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox','0 0 24 24');
        const path = doc.createElementNS(svg.namespaceURI, 'path');
        path.setAttribute('d', paths[icon]); svg.append(path); b.append(svg);
      }
      return b;
    }
    function field(parent, type, label, value) {
      const input = make(doc, 'input', parent);
      input.type = type; input.value = value; setTip(input, label); input.setAttribute('aria-label', label);
      return input;
    }
    function close() {
      if (closed) return;
      closed = true;
      win.removeEventListener('keydown', hotkey, true);
      win.removeEventListener('keyup', releaseSpace, true);
      win.removeEventListener('blur', releaseSpace);
      signal?.removeEventListener('abort', close);
      releaseTitle?.();
      observer.disconnect(); win.cancelAnimationFrame(frame);
      if (!mount) dlg.close();
      dlg.remove(); original?.close?.(); original = null;
      base.width = ink.width = 0;
      for (const el of siblings) el.inert = false;
      if (!saving && previous?.isConnected) previous.focus?.({preventScroll:true});
      onClose?.();
    }
    function magnify(factor, at) {
      if (!ready || active || placement) return;
      const box = article.getBoundingClientRect(), before = figure.getBoundingClientRect();
      const x = at?.clientX ?? box.left + box.width / 2, y = at?.clientY ?? box.top + box.height / 2;
      const u = (x-before.left) / before.width, v = (y-before.top) / before.height;
      zoom = factor === 'pixel' ? view.w * zoom / before.width : factor ? Math.max(.1, Math.min(12, zoom * factor)) : 1;
      fit();
      const after = figure.getBoundingClientRect();
      article.scrollLeft += after.left + u * after.width - x;
      article.scrollTop += after.top + v * after.height - y;
    }
    button(header,'缩小 (-)',() => magnify(.8),'minus');
    button(header,'适应预览 (0)',() => magnify(0),'fit');
    button(header,'放大 (+)',() => magnify(1.25),'plus');
    setTip(button(header,'1:1',() => magnify('pixel')), '原始尺寸 (1)');
    const undoBtn = button(header, '撤销 Ctrl+Z', () => step(history, redo), 'undo');
    const redoBtn = button(header, '重做 Ctrl+Shift+Z', () => step(redo, history), 'redo');
    const cancel = button(header, '取消 (Esc)', () => { if (!saving) close(); }, 'close');
    const nav = make(doc, 'nav', footer);
    nav.setAttribute('aria-label','标注工具');
    // At very narrow widths only the tool strip scrolls, never the actions.
    nav.addEventListener('wheel', e => {
      if (!e.deltaY || e.deltaX || nav.scrollWidth <= nav.clientWidth) return;
      e.preventDefault(); nav.scrollLeft += e.deltaY;
    }, {passive:false});
    for (const [id, label] of Object.entries({pen:'画笔',arrow:'箭头',rect:'矩形',oval:'椭圆',text:'文字批注',erase:'橡皮擦（只擦标注）',crop:'裁剪'})) {
      if (liveLayer && id === 'crop') continue;
      tools.set(id, button(nav, label, () => select(id), id));
    }
    const clearBtn = button(footer, source ? '清空标注' : '清空画布', () => {
      if (!ready || saving || active || pan || clearBtn.disabled) return;
      record({tool:'clear'});
    }, 'clear');
    clearBtn.disabled = true;
    const palette = button(footer,'颜色与粗细',() => {
      colors.hidden = !colors.hidden;
      palette.setAttribute('aria-expanded',String(!colors.hidden));
    });
    palette.className = 'palette'; palette.textContent = '';
    colors.hidden = true; palette.setAttribute('aria-expanded','false');
    const size = field(colors, 'range', '笔画粗细', 5); size.min = 1; size.max = 32;
    const weight = make(doc,'span',colors,'5 px');
    size.oninput = () => { weight.textContent = `${size.value} px`; };
    const custom = field(colors, 'color', '自定义颜色', color);
    custom.oninput = () => choose(custom.value);
    for (const value of ['#141414','#ffffff','#727985','#ed303b','#ff7a24','#f7b500','#13a15a','#069aab','#2668ed','#8b4de5','#df297b']) {
      const b = button(colors, value, () => choose(value));
      b.textContent = ''; b.className = 'dot'; b.style.background = value; swatches.set(value, b);
    }
    const text = field(extra, 'text', '文字批注', ''); text.placeholder = '输入批注，再点击图片放置'; text.maxLength = 180;
    const width = field(extra, 'number', '导出宽度（像素）', 1200);
    const times = make(doc, 'span', extra, '×');
    const height = field(extra, 'number', '导出高度（像素）', 900);
    for (const input of [width, height]) { input.min = 1; input.max = 8192; }
    width.onchange = () => { if (view) height.value = Math.max(1, Math.round(+width.value * view.h / view.w)); };
    height.onchange = () => { if (view) width.value = Math.max(1, Math.round(+height.value * view.w / view.h)); };
    if (!liveLayer) tools.set('resize', button(nav, '调整大小', () => select('resize'),'resize'));
    if (source && !liveLayer) {
      tools.set('cut', button(nav, '擦除原图', () => select('cut'),'cut'));
      tools.set('key', button(nav, '移除背景', () => select('key'),'key'));
    }
    const save = button(footer, doneLabel, () => finish()); save.className = 'primary';
    setTip(save, liveLayer ? '在电脑画面上保留标注 (Ctrl+Enter)' : '将标注图加入对话草稿 (Ctrl+Enter)');
    const shortcuts = {p:'pen',b:'pen',a:'arrow',r:'rect',o:'oval',t:'text',e:'erase',c:'crop'};
    if (liveLayer) delete shortcuts.c;
    for (const [key,id] of Object.entries(shortcuts)) if (key !== 'b') { const btn = tools.get(id); setTip(btn, (btn.getAttribute('data-ad-tip') || '') + ' ('+key.toUpperCase()+')'); }
    let ribbon;
    if (placement) {
      host.className = 'in-place'; main.className = 'placed'; header.hidden = true;
      if (liveLayer) main.classList.add('live');
      ribbon = make(doc,'div',main); ribbon.className = 'ribbon';
      ribbon.append(note,colors,extra,footer); save.before(undoBtn,redoBtn,cancel);
      // The toolbar is outside the exported canvas. Keep it next to the
      // selection; at a screen edge prefer the opposite side.
      const move = button(footer,'将工具栏移到另一侧',() => {
        ribbon.dataset.top = ribbon.dataset.top === 'yes' ? 'no' : 'yes'; fit();
      },'fit');
      footer.prepend(move);
    }
    function choose(value) {
      color = custom.value = value;
      palette.style.setProperty('--ink',color);
      for (const [id, b] of swatches) b.setAttribute('aria-pressed', String(id === color));
    }
    function select(id) {
      if (drag) return;
      tool = id;
      for (const [key, b] of tools) b.setAttribute('aria-pressed', String(key === id));
      text.hidden = id !== 'text';
      width.hidden = times.hidden = height.hidden = id !== 'resize';
      extra.hidden = text.hidden && width.hidden;
      if (!text.hidden) text.focus();
      ink.style.cursor = id === 'text' ? 'text' : id === 'resize' ? 'default' : 'crosshair';
      if (ready) hint();
    }
    function hint() {
      message(({text:'点击放置文字',crop:'拖动框选保留区域',erase:'仅擦除标注',cut:'擦除底图像素',key:'点击背景，清除相连的近似颜色',resize:'等比调整导出尺寸'})[tool] || `${width.value} × ${height.value}`);
    }
    function fit() {
      if (!view || closed) return;
      if (placement) {
        const bounds = placement(), rw = ribbon.offsetWidth, rh = ribbon.offsetHeight;
        const x = bounds.x + view.x * bounds.w / original.width, y = bounds.y + view.y * bounds.h / original.height;
        const w = view.w * bounds.w / original.width, h = view.h * bounds.h / original.height;
        Object.assign(article.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
        if (bounds.clip) article.style.clipPath = bounds.clip;
        const below = y + h + 7;
        const top = below + rh + 4 <= main.clientHeight ? below : y >= rh + 11 ? y - rh - 7 : main.clientHeight - rh - 6;
        ribbon.style.left = Math.max(4,Math.min(main.clientWidth-rw-4,x+w-rw))+'px';
        const opposite = top > (main.clientHeight-rh)/2 ? 5 : main.clientHeight-rh-5;
        ribbon.style.top = Math.max(4,ribbon.dataset.top === 'yes' ? opposite : top)+'px';
        return;
      }
      article.classList.toggle('fitted', zoom <= 1);
      const scale = zoom * Math.min(Math.max(1,article.offsetWidth - 2) / view.w, Math.max(1,article.offsetHeight - 2) / view.h);
      figure.style.width = view.w * scale + 'px'; figure.style.height = view.h * scale + 'px';
    }
    const observer = new win.ResizeObserver(fit); observer.observe(placement ? main : article);
    if (ribbon) observer.observe(ribbon);
    function step(from, to) {
      if (!ready || drag || saving || !from.length) return;
      const op = from.pop(); to.push(op); replay(op.tool === 'crop');
    }
    function record(op) {
      history.push(op); redo.length = 0; replay(op.tool === 'crop');
    }
    // Connected, sample-based background removal. Never upload an image for processing.
    function removeColor(x, y) {
      if (x < 0 || y < 0 || x >= base.width || y >= base.height) return;
      const {width:w, height:h} = base, data = bg.getImageData(0, 0, w, h), p = data.data;
      const start = Math.floor(y) * w + Math.floor(x), i = start * 4;
      if (!p[i + 3]) return;
      const r = p[i], g = p[i+1], b = p[i+2], queue = new Uint32Array(w*h);
      let n = 0;
      function visit(j) {
        const k = j * 4;
        if (p[k+3] && Math.abs(p[k]-r) + Math.abs(p[k+1]-g) + Math.abs(p[k+2]-b) <= 64) {
          p[k+3] = 0; queue[n++] = j;
        }
      }
      visit(start);
      for (let a = 0; a < n; a++) {
        const j = queue[a];
        if (j % w) visit(j-1);
        if (j % w < w-1) visit(j+1);
        if (j >= w) visit(j-w);
        if (j < w*(h-1)) visit(j+w);
      }
      bg.putImageData(data, 0, 0);
    }
    function paint(op) {
      const {tool:t, points, color, line} = op, [x,y] = points[0], [u,v] = points.at(-1);
      if (t === 'key') return removeColor(x - view.x, y - view.y);
      if (t === 'crop' && op !== active) return;
      const c = t === 'cut' ? bg : ctx;
      c.save(); c.translate(-view.x, -view.y);
      c.lineWidth = line; c.strokeStyle = c.fillStyle = color; c.lineJoin = c.lineCap = 'round';
      c.beginPath();
      if (t === 'text') {
        c.font = `600 ${Math.max(16, line*5)}px system-ui,sans-serif`; c.textBaseline = 'middle';
        c.fillText(op.text,x,y);
      } else if (t === 'rect' || t === 'crop') {
        if (t === 'crop') { c.setLineDash([6,4]); c.strokeStyle = '#3683ff'; c.lineWidth = 2; }
        c.strokeRect(x,y,u-x,v-y);
      } else if (t === 'oval') {
        c.ellipse((x+u)/2,(y+v)/2,Math.abs(x-u)/2,Math.abs(y-v)/2,0,0,2*Math.PI); c.stroke();
      } else if (t === 'arrow') {
        const angle = Math.atan2(v-y,u-x), len = Math.min(Math.hypot(v-y,u-x)*.55, Math.max(12, line*4));
        c.moveTo(x,y); c.lineTo(u,v);
        for (const a of [angle-.5,angle+.5]) { c.moveTo(u,v); c.lineTo(u-len*Math.cos(a),v-len*Math.sin(a)); }
        c.stroke();
      } else {
        if (t !== 'pen') { c.globalCompositeOperation = 'destination-out'; c.lineWidth *= 4; }
        c.moveTo(x,y); c.lineTo(x+.01,y);
        for (const p of points) c.lineTo(...p);
        c.stroke();
      }
      c.restore();
    }
    // Clear is an undoable boundary in the stroke history, not a destructive
    // reset of the photo, its crop or the viewer's last committed layer.
    function replayInk() {
      ctx.clearRect(0,0,view.w,view.h);
      let first = history.length;
      while (first && history[first - 1].tool !== 'clear') first--;
      let marked = first === 0 && !!liveLayer?.width;
      if (marked) ctx.drawImage(liveLayer,0,0,view.w,view.h);
      for (let i = first; i < history.length; i++) {
        const op = history[i];
        if (op.tool === 'crop' || op.tool === 'key' || op.tool === 'cut') continue;
        if (op.tool !== 'erase') marked = true;
        paint(op);
      }
      return marked;
    }
    // Operations use original pixel coordinates. Crop is a viewport, not a lossy rewrite.
    function replay(resetSize, preview = false) {
      // Shape previews change the annotation layer only. A background color
      // removal can cost millions of pixel visits, so do not run it per move.
      if (preview) {
        replayInk();
        if (active) paint(active);
        return;
      }
      view = {x:0,y:0,w:original.width,h:original.height};
      for (const op of history) if (op.tool === 'crop') view = op.box;
      if (resetSize) { zoom = 1; width.value = view.w; height.value = view.h; }
      if (base.width !== view.w || base.height !== view.h) {
        base.width = ink.width = view.w; base.height = ink.height = view.h;
      }
      fit();
      bg.clearRect(0,0,view.w,view.h); bg.drawImage(original,-view.x,-view.y);
      for (const op of history) if (op.tool === 'key' || op.tool === 'cut') paint(op);
      clearBtn.disabled = !replayInk();
      if (active) paint(active);
      undoBtn.disabled = !history.length; redoBtn.disabled = !redo.length;
      save.disabled = !source && clearBtn.disabled;
      hint();
    }
    function point(e) {
      const r = ink.getBoundingClientRect();
      const axis = (a,b,c,d) => Math.max(0, Math.min(d-1, Math.round((a-b)*d/c)));
      return [view.x+axis(e.clientX,r.left,r.width,view.w), view.y+axis(e.clientY,r.top,r.height,view.h)];
    }
    let space = false, pan;
    function releaseSpace(e) {
      if (e && e.type !== 'blur' && e.code !== 'Space') return;
      space = false; article.classList.remove('panning');
    }
    article.addEventListener('wheel', e => {
      if (placement || !e.deltaY || e.shiftKey) return;
      e.preventDefault(); magnify(e.deltaY < 0 ? 1.12 : 1/1.12,e);
    }, {passive:false});
    ink.onpointerdown = e => {
      if (!placement && ready && !saving && !active && e.isPrimary && (e.button === 1 || space && e.button === 0)) {
        e.preventDefault(); ink.setPointerCapture(e.pointerId);
        pan = {id:e.pointerId,x:article.scrollLeft+e.clientX,y:article.scrollTop+e.clientY}; return;
      }
      if (!ready || saving || drag || e.button !== 0 || tool === 'resize' || !e.isPrimary) return;
      e.preventDefault();
      dlg.focus({preventScroll:true});
      const op = {tool, color, line:+size.value, points:[point(e)]};
      if (tool === 'text') {
        if (!text.value.trim()) { text.focus(); return; }
        record({...op,text:text.value.trim()}); text.value = ''; return;
      }
      if (tool === 'key') return record(op);
      ink.setPointerCapture(e.pointerId); drag = e.pointerId; active = op; paint(op);
    };
    ink.onpointermove = e => {
      if (pan?.id === e.pointerId) { article.scrollTo(pan.x-e.clientX,pan.y-e.clientY); return; }
      if (!active || e.pointerId !== drag) return;
      const p = point(e);
      if (['pen','erase','cut'].includes(active.tool)) {
        paint({...active,points:[active.points.at(-1),p]}); active.points.push(p);
      } else {
        active.points[1] = p;
        if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; if (active) replay(false,true); });
      }
    };
    ink.onpointercancel = ink.onlostpointercapture = ink.onpointerup = e => {
      if (pan?.id === e.pointerId) { pan = undefined; return; }
      if (!active || drag !== e.pointerId) return;
      win.cancelAnimationFrame(frame); frame = 0;
      const op = active; active = drag = null;
      if (e.type !== 'pointerup') return replay(false);
      op.points.push(point(e));
      if (op.tool === 'crop') {
        const [x,y] = op.points[0], [u,v] = op.points.at(-1);
        if (Math.abs(x-u) < 3 || Math.abs(y-v) < 3) return replay(false);
        op.box = {x:Math.min(x,u),y:Math.min(y,v),w:Math.abs(x-u)+1,h:Math.abs(y-v)+1};
        select('pen');
      }
      record(op);
    };
    async function finish(mode = 'commit') {
      if (!ready || saving || active || save.disabled) return;
      if (tool === 'text' && text.value.trim()) { message('请先点击画面放置文字。',true); text.focus(); return; }
      const w = +width.value, h = +height.value;
      if (![w,h].every(n => Number.isInteger(n) && n > 0 && n <= 8192) || w*h > 16000000) return message('请调整尺寸，最多 1600 万像素。',true);
      // Screen annotations belong to the viewer, not to the attachment encoder.
      // Store strokes only. The remote frame continues to change underneath.
      if (liveLayer && mode === 'commit') {
        if (clearBtn.disabled) { liveLayer.width = liveLayer.height = 0; close(); return; }
        liveLayer.width = ink.width; liveLayer.height = ink.height;
        liveLayer.getContext('2d').drawImage(ink,0,0); close(); return;
      }
      saving = main.inert = true; message('正在生成图片…');
      try {
        const out = doc.createElement('canvas'); out.width = w; out.height = h;
        const c = out.getContext('2d'); c.imageSmoothingQuality = 'high';
        c.drawImage(base,0,0,w,h); c.drawImage(ink,0,0,w,h);
        const blob = await new Promise(resolve => out.toBlob(resolve,'image/png'));
        if (!blob || blob.size > maxBytes) throw Error('图片太大，请裁剪或调小尺寸。');
        if (closed || !dlg.isConnected) return;
        if (mode !== 'commit') {
          if (mode === 'copy') {
            if (copyImage) { await copyImage(blob); close(); return; }
            if (!win.navigator.clipboard?.write || !win.ClipboardItem) throw Error('当前窗口无法访问剪贴板。');
            await win.navigator.clipboard.write([new win.ClipboardItem({'image/png':blob})]);
          } else {
            const a = doc.createElement('a'); a.href = win.URL.createObjectURL(blob); a.download = 'AllDe-标注.png'; a.click();
            win.setTimeout(() => win.URL.revokeObjectURL(a.href),30000);
          }
          saving = main.inert = false; hint(); dlg.focus({preventScroll:true}); return;
        }
        await commit(blob);
        close();
      } catch (err) { saving = main.inert = false; message(err.message || '保存失败', true); }
    }
    dlg.oncancel = e => { e.preventDefault(); if (!saving) close(); };
    function hotkey(e) {
      if (closed || !dlg.isConnected || e.isComposing || e.keyCode === 229 || e.altKey) return;
      if (mount && !e.composedPath().includes(dlg) && doc.activeElement !== doc.body) return;
      const target = root.activeElement, key = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      const typing = target?.matches('input[type=text],input[type=number]');
      const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (key === 'escape') {
        stop(); if (saving) return;
        if (active) { win.cancelAnimationFrame(frame); frame = 0; active = drag = null; replay(false); }
        else if (typing) dlg.focus({preventScroll:true});
        else if (!colors.hidden) palette.click(); else close();
        return;
      }
      if (saving) return;
      if (key === 'enter' && (mod || !typing && target?.tagName !== 'BUTTON')) { stop(); if (!e.repeat) void finish(); return; }
      if (typing) { if (key === 'enter') { stop(); target.blur(); dlg.focus({preventScroll:true}); } return; }
      if (mod && (key === 'z' || key === 'y')) { stop(); (e.shiftKey || key === 'y' ? redoBtn : undoBtn).click(); return; }
      if (mod && (key === 's' || key === 'c')) { stop(); if (!e.repeat) void finish(key === 'c' ? 'copy' : 'download'); return; }
      if (!placement && ['+','=','-','0','1'].includes(key)) { stop(); magnify(key === '0' ? 0 : key === '1' ? 'pixel' : key === '-' ? .8 : 1.25); return; }
      if (mod || active) return;
      if (!placement && e.code === 'Space') { stop(); space = true; article.classList.add('panning'); return; }
      if (key === '[' || key === ']') { stop(); size.value = +size.value + (key === ']' ? 1 : -1); size.oninput(); return; }
      if (Object.hasOwn(shortcuts,key)) { stop(); select(shortcuts[key]); if (tool !== 'text') dlg.focus({preventScroll:true}); }
    }
    win.addEventListener('keydown',hotkey,true);
    win.addEventListener('keyup',releaseSpace,true);
    win.addEventListener('blur',releaseSpace);
    dlg.onkeydown = e => e.stopPropagation();
    for (const name of ['keyup','pointerdown','pointermove','pointerup','mousedown','mouseup','wheel','click','dblclick','paste','contextmenu']) dlg.addEventListener(name, e => e.stopPropagation());
    signal?.addEventListener('abort', close, {once:true});
    choose(color); select('pen'); save.disabled = undoBtn.disabled = redoBtn.disabled = true;
    if (mount) { for (const el of siblings) el.inert = true; } else dlg.showModal();
    dlg.focus({preventScroll:true}); message('准备画布…');
    (async () => {
      if (!source) {
        original = doc.createElement('canvas'); original.width = 1440; original.height = 960;
        const c = original.getContext('2d'); c.fillStyle = win.getComputedStyle(host).backgroundColor;
        c.fillRect(0,0,original.width,original.height);
        const [r,g,b] = c.getImageData(0,0,1,1).data;
        choose(.299*r + .587*g + .114*b < 140 ? '#ffffff' : '#141414');
      } else if (source.getContext) original = source;
      else {
        const bytes = typeof source === 'function' ? await source() : source;
        const image = await win.createImageBitmap(new Blob([bytes]));
        if (closed) { image.close(); return; }
        original = image;
      }
      if (original.width * original.height > 16000000 || Math.max(original.width,original.height) > 8192) throw Error('原图过大，请先缩小至 1600 万像素内。');
      ready = true; replay(true);
    })().catch(err => { ready = false; message(err.message || '无法加载图片', true); });
    return true;
  }
  globalThis.allDeInk = { open, snapshot };
})();
