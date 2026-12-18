// Shared browser component. No workbench services, filesystem or transport here.
// Loaded both as a workbench side effect and as a classic script in the two shells.
(() => {
  const paths = {
    pen: 'M4 16 16 4l4 4L8 20l-5 1z M13 7l4 4',
    arrow: 'M4 20 20 4M8 4h12v12', rect: 'M3 5h18v14H3z',
    oval: 'M2 12a10 8 0 1 0 20 0 10 8 0 1 0-20 0',
    text: 'M4 8V4h16v4M12 4v16M8 20h8',
    erase: 'M3 14 14 3l7 7-10 11H9z M7 10l7 7M10 21h11',
    crop: 'M6 2v16h16M2 6h16v16',
    undo: 'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3',
    redo: 'M15 4l6 6-6 6M21 10H10a6 6 0 0 0-6 6v3',
    close: 'M5 5l14 14M19 5 5 19'
  };
  const css = `
    :host{all:initial;display:flex;height:100%;font:13px system-ui,sans-serif;color:var(--vscode-foreground,#262932);background:var(--vscode-editor-background,#fff);border-radius:16px;overflow:hidden;-webkit-app-region:no-drag}
    *{box-sizing:border-box} [hidden]{display:none!important}
    main{display:flex;flex-flow:column;gap:8px;padding:10px;width:100%;min-width:0}
    header,footer,nav,section{display:flex;align-items:center;gap:5px;min-width:0}
    nav,section{overflow-x:auto;scrollbar-width:thin}nav{margin:auto}section{justify-content:safe center}
    button,input{flex:none;font:inherit;color:inherit;border:0;border-radius:9px;min-height:32px;background:transparent;padding:5px 9px}
    button{display:grid;place-items:center;cursor:pointer;white-space:nowrap}button:hover{background:#8882}button:disabled{opacity:.38;cursor:default}
    button[aria-pressed=true]{background:#4589ee32;color:var(--vscode-textLink-foreground,#125acf)}
    button:focus-visible,input:focus-visible{outline:2px solid #438aed;outline-offset:-2px}
    svg{width:19px;height:19px;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:none}
    article{flex:1;min-height:0;display:grid;place-items:center;overflow:hidden;background:#80808015;border-radius:10px}
    figure{position:relative;margin:0;box-shadow:0 0 0 1px #80808033;background:repeating-conic-gradient(#fff 0 25%,#eee 0 50%) 0 0/16px 16px}
    canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair;user-select:none}
    input[type=range]{width:94px;accent-color:#3274de;padding:0}input[type=color]{width:33px;padding:2px;cursor:pointer}
    input[type=text],input[type=number]{background:#8882;border:1px solid #8885;min-width:0}input[type=text]{flex:1}input[type=number]{width:78px}
    .dot{min-height:22px;width:22px;padding:0;border:1px solid #8888;border-radius:50%;margin:5px 2px}.dot[aria-pressed=true]{outline:2px solid #438aed;outline-offset:2px}
    .primary{color:white;background:#2563cc}.primary:hover{background:#1c52af}.save{background:#8882}
    output{flex:1;min-width:0;font-size:12px;overflow-wrap:anywhere;max-height:3.6em;overflow:auto}output.error{color:var(--vscode-errorForeground,#c03832)}
    @media(max-width:630px){main{padding:6px;gap:4px}header{flex-wrap:wrap}nav{order:2;flex-basis:100%;justify-content:safe center}header>button:first-child{margin-right:auto}button{padding:5px 7px}section{gap:3px}}
    @media(max-height:440px){main{gap:2px;padding:4px}header{flex-wrap:nowrap}nav{order:0;flex-basis:auto}button,input{min-height:28px}}
  `;
  const make = (doc, tag, parent, text) => {
    const el = doc.createElement(tag);
    if (text) el.textContent = text;
    parent?.append(el);
    return el;
  };
  // Capture a live frame immediately, before the next blob URL replaces it.
  function snapshot(img) {
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) throw Error('画面尚未就绪，请刷新后再标注。');
    const canvas = img.ownerDocument.createElement('canvas');
    const scale = Math.min(1, 4096 / Math.max(w, h), Math.sqrt(12000000 / (w * h)));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  function open({ doc = document, source, commit, signal, maxBytes = 12 * 1024 * 1024 }) {
    if (signal?.aborted || doc.querySelector('dialog[data-allde-ink]')) return;
    const win = doc.defaultView, dlg = make(doc, 'dialog', doc.fullscreenElement || doc.body);
    dlg.dataset.alldeInk = 'true';
    dlg.setAttribute('aria-label', source ? '编辑图片' : '绘制');
    dlg.style.cssText = 'border:0;background:transparent;margin:auto;padding:0;width:min(1100px,97vw);height:min(960px,96dvh);max-width:100%;max-height:100%;box-shadow:0 16px 80px #0006;border-radius:16px;overflow:hidden;-webkit-app-region:no-drag';
    const host = make(doc, 'div', dlg);
    const root = host.attachShadow({mode:'open'});
    make(doc, 'style', root, css);
    const main = make(doc, 'main', root), header = make(doc, 'header', main);
    const article = make(doc, 'article', main), figure = make(doc, 'figure', article);
    const base = make(doc, 'canvas', figure), ink = make(doc, 'canvas', figure);
    const colors = make(doc, 'section', main), extra = make(doc, 'section', main);
    const footer = make(doc, 'footer', main), note = make(doc, 'output', footer);
    const ctx = ink.getContext('2d'), bg = base.getContext('2d', {willReadFrequently:true});
    let tool = 'pen', color = source ? '#ed303b' : '#141414';
    let original, view, drag, active, frame, ready = false, saving = false;
    const history = [], redo = [], tools = new Map(), swatches = new Map();
    function message(text, error = false) { note.className = error ? 'error' : ''; note.textContent = text; }
    function button(parent, name, action, icon) {
      const b = make(doc, 'button', parent, icon ? '' : name);
      b.type = 'button'; b.title = name; b.setAttribute('aria-label', name); b.onclick = action;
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
      input.type = type; input.value = value; input.title = label; input.setAttribute('aria-label', label);
      return input;
    }
    function close() {
      signal?.removeEventListener('abort', close);
      observer.disconnect(); win.cancelAnimationFrame(frame);
      dlg.close(); dlg.remove(); original?.close?.(); original = null;
      base.width = ink.width = 0;
    }
    button(header, '取消', () => { if (!saving) close(); }, 'close');
    const nav = make(doc, 'nav', header);
    for (const [id, label] of Object.entries({pen:'画笔',arrow:'箭头',rect:'矩形',oval:'椭圆',text:'文字批注',erase:'橡皮擦（只擦标注）',crop:'裁剪'})) {
      tools.set(id, button(nav, label, () => select(id), id));
    }
    const undoBtn = button(header, '撤销 Ctrl+Z', () => step(history, redo), 'undo');
    const redoBtn = button(header, '重做 Ctrl+Shift+Z', () => step(redo, history), 'redo');
    const size = field(colors, 'range', '笔画粗细', 5); size.min = 1; size.max = 32;
    const custom = field(colors, 'color', '自定义颜色', color);
    custom.oninput = () => choose(custom.value);
    for (const value of ['#141414','#ffffff','#727985','#ed303b','#ff7a24','#f7b500','#13a15a','#069aab','#2668ed','#8b4de5','#df297b']) {
      const b = button(colors, value, () => choose(value));
      b.className = 'dot'; b.style.background = value; swatches.set(value, b);
    }
    const text = field(extra, 'text', '文字批注', ''); text.placeholder = '输入批注，再点击图片放置'; text.maxLength = 180;
    const width = field(extra, 'number', '导出宽度（像素）', 1200);
    const times = make(doc, 'span', extra, '×');
    const height = field(extra, 'number', '导出高度（像素）', 900);
    for (const input of [width, height]) { input.min = 1; input.max = 8192; }
    width.onchange = () => { if (view) height.value = Math.max(1, Math.round(+width.value * view.h / view.w)); };
    height.onchange = () => { if (view) width.value = Math.max(1, Math.round(+height.value * view.w / view.h)); };
    const resize = button(nav, '调整大小', () => select('resize')); tools.set('resize', resize);
    if (source) {
      tools.set('cut', button(nav, '擦除原图', () => select('cut')));
      tools.set('key', button(nav, '移除背景', () => select('key')));
    }
    const save = button(footer, '加入附件', () => finish(false)); save.className = 'save';
    const send = button(footer, '发送给 AI', () => finish(true)); send.className = 'primary';
    send.title = '随当前输入和其他附件一起发送';
    function choose(value) {
      color = custom.value = value;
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
      if (!view) return;
      const scale = Math.min(article.clientWidth / view.w, article.clientHeight / view.h);
      figure.style.width = view.w * scale + 'px'; figure.style.height = view.h * scale + 'px';
    }
    const observer = new win.ResizeObserver(fit); observer.observe(article);
    function step(from, to) {
      if (!ready || drag || saving || !from.length) return;
      const op = from.pop(); to.push(op); replay(op.tool === 'crop');
    }
    function record(op) {
      history.push(op); redo.length = 0; replay(op.tool === 'crop');
    }
    // Connected, sample-based background removal. Never upload an image for processing.
    function removeColor(x, y) {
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
    // Operations use original pixel coordinates. Crop is a viewport, not a lossy rewrite.
    function replay(resetSize) {
      view = {x:0,y:0,w:original.width,h:original.height};
      for (const op of history) if (op.tool === 'crop') view = op.box;
      if (resetSize) { width.value = view.w; height.value = view.h; }
      if (base.width !== view.w || base.height !== view.h) {
        base.width = ink.width = view.w; base.height = ink.height = view.h;
      }
      fit();
      bg.clearRect(0,0,view.w,view.h); bg.drawImage(original,-view.x,-view.y);
      ctx.clearRect(0,0,view.w,view.h);
      for (const op of history) paint(op);
      if (active) paint(active);
      undoBtn.disabled = !history.length; redoBtn.disabled = !redo.length;
      send.disabled = save.disabled = !source && !history.some(op => !['crop','erase'].includes(op.tool));
      hint();
    }
    function point(e) {
      const r = ink.getBoundingClientRect();
      const axis = (a,b,c,d) => Math.max(0, Math.min(d-1, Math.round((a-b)*d/c)));
      return [view.x+axis(e.clientX,r.left,r.width,view.w), view.y+axis(e.clientY,r.top,r.height,view.h)];
    }
    ink.onpointerdown = e => {
      if (!ready || saving || drag || e.button !== 0 || tool === 'resize' || !e.isPrimary) return;
      e.preventDefault();
      const op = {tool, color, line:+size.value, points:[point(e)]};
      if (tool === 'text') {
        if (!text.value.trim()) { text.focus(); return; }
        record({...op,text:text.value.trim()}); text.value = ''; return;
      }
      if (tool === 'key') return record(op);
      ink.setPointerCapture(e.pointerId); drag = e.pointerId; active = op; paint(op);
    };
    ink.onpointermove = e => {
      if (!active || e.pointerId !== drag) return;
      const p = point(e);
      if (['pen','erase','cut'].includes(active.tool)) {
        paint({...active,points:[active.points.at(-1),p]}); active.points.push(p);
      } else {
        active.points[1] = p;
        if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; if (active) replay(false); });
      }
    };
    ink.onpointercancel = ink.onlostpointercapture = ink.onpointerup = e => {
      if (!active || drag !== e.pointerId) return;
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
    async function finish(now) {
      if (!ready || saving || active || save.disabled) return;
      const w = +width.value, h = +height.value;
      if (![w,h].every(n => Number.isInteger(n) && n > 0 && n <= 8192) || w*h > 16000000) return message('请调整尺寸，最多 1600 万像素。',true);
      saving = main.inert = true; message('正在生成图片…');
      try {
        const out = doc.createElement('canvas'); out.width = w; out.height = h;
        const c = out.getContext('2d'); c.imageSmoothingQuality = 'high';
        c.drawImage(base,0,0,w,h); c.drawImage(ink,0,0,w,h);
        const blob = await new Promise(resolve => out.toBlob(resolve,'image/png'));
        if (!blob || blob.size > maxBytes) throw Error('图片太大，请裁剪或调小尺寸。');
        if (!dlg.open) return;
        await commit(blob, now);
        if (dlg.open) close();
      } catch (err) { saving = main.inert = false; message(err.message || '保存失败', true); }
    }
    dlg.oncancel = e => { e.preventDefault(); if (!saving) close(); };
    dlg.onkeydown = e => {
      e.stopPropagation();
      if (e.isComposing || root.activeElement?.tagName === 'INPUT') return;
      if ((e.ctrlKey || e.metaKey) && ['z','y'].includes(e.key.toLowerCase())) {
        e.preventDefault(); (e.shiftKey || e.key.toLowerCase() === 'y' ? redoBtn : undoBtn).click();
      }
    };
    for (const name of ['keyup','pointerdown','pointermove','pointerup','wheel','click','paste']) dlg.addEventListener(name, e => e.stopPropagation());
    signal?.addEventListener('abort', close, {once:true});
    choose(color); select('pen'); save.disabled = send.disabled = true;
    dlg.showModal(); message('准备画布…');
    (async () => {
      if (!source) {
        original = doc.createElement('canvas'); original.width = original.height = 1400;
        const c = original.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0,0,1400,1400);
      } else if (source.getContext) original = source;
      else {
        const bytes = typeof source === 'function' ? await source() : source;
        const image = await win.createImageBitmap(new Blob([bytes]));
        if (!dlg.open) { image.close(); return; }
        original = image;
      }
      if (original.width * original.height > 16000000 || Math.max(original.width,original.height) > 8192) throw Error('原图过大，请先缩小至 1600 万像素内。');
      ready = true; replay(true);
    })().catch(err => { ready = false; message(err.message || '无法加载图片', true); });
  }
  globalThis.allDeInk = { open, snapshot };
})();
