// A native BrowserView paints above workbench popups and cannot be parented to
// two different DOM nodes. Share one live viewport in ordinary workbench layers.
// No tool invocation, navigation, or permission is created by opening a preview.
const fit = 'display:block;width:100%;height:100%;min-width:0;min-height:0;object-fit:contain;';
export function makeSurface(io, model) {
  const sinks = new Set();
  let timer, pending = false, closed = false, epoch = 0, last, mark, until, failures = 0;
  const valid = () => {
    try { return !closed && io.valid(); } catch { return false; }
  };
  function schedule(delay) {
    clearTimeout(timer);
    if (sinks.size && !closed && !pending) timer = setTimeout(update,delay);
  }
  function emit() {
    for (const render of [...sinks]) render(last,mark,failures);
  }
  async function update() {
    if (!sinks.size || pending || closed) return;
    const version = epoch;
    pending = true;
    try {
      if (!valid()) throw Error('inactive');
      let source;
      try { source = await io.frame(); } catch { /* Older drivers can still use the view cache. */ }
      if (!source && version === epoch && valid() && model.visible) {
        const buffer = await model.captureScreenshot({quality:76});
        source = new Blob([buffer.buffer],{type:'image/jpeg'});
      }
      if (!source) throw Error('no frame');
      if (version !== epoch || !valid() || !sinks.size) return;
      const uri = typeof source === 'string' ? 'data:image/jpeg;base64,'+source : URL.createObjectURL(source);
      const photo = new Image();
      try {
        photo.src = uri;
        await photo.decode();
        if (version !== epoch || !sinks.size || !valid()) return;
        last = photo;
        failures = 0;
        emit();
      } finally { if (uri.startsWith('blob:')) URL.revokeObjectURL(uri); }
    } catch {
      if (version === epoch && !closed) {
        if (!valid()) last = mark = undefined;
        failures++;
        emit();
      }
    } finally {
      pending = false;
      schedule(failures ? Math.min(4000,failures*750) : Date.now() < until ? 155 : [...sinks].some(f => f.large) ? 460 : 1200);
    }
  }
  return {
    subscribe(render) {
      if (closed) return () => {};
      sinks.add(render);
      if (!valid()) last = mark = undefined;
      render(last,mark,failures);
      schedule(0);
      return () => {
        sinks.delete(render);
        if (!sinks.size) { epoch++; clearTimeout(timer); last = undefined; }
      };
    },
    refresh(reset = false) {
      if (reset) { epoch++; mark = undefined; if (!valid()) { last = undefined; failures = 1; } emit(); }
      until = Date.now()+1700;
      schedule(0);
    },
    indicate(caption, facts) {
      if (!valid()) return;
      const rect = facts?.rect;
      mark = {caption:caption + (facts?.role || ''), rect, time:Date.now()};
      emit();
      this.refresh();
    },
    dispose() { closed = true; epoch++; clearTimeout(timer); sinks.clear(); last = mark = undefined; }
  };
}

function part(parent, tag, css, text) {
  const node = parent.ownerDocument.createElement(tag);
  node.style.cssText = css;
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

// The canvas and the marker use the same aspect-ratio box. Object-fit alone
// would map target positions onto the surrounding letterbox as well.
export function attachSurface(parent, tab, large, ready) {
  const doc = parent.ownerDocument, win = doc.defaultView;
  const area = part(parent,'span','display:grid;position:relative;place-items:center;width:100%;height:100%;overflow:hidden;isolation:isolate;');
  area.className = 'oc-browser-viewport';
  const scene = part(area,'span','display:block;position:relative;overflow:hidden;min-width:0;min-height:0;');
  const canvas = part(scene,'canvas',fit);
  canvas.setAttribute('aria-hidden','true');
  const context = canvas.getContext('2d');
  const note = part(area,'span','position:absolute;font:12px var(--vscode-font-family);color:var(--vscode-descriptionForeground);','正在连接网页…');
  const accent = 'var(--vscode-focusBorder,#007acc)';
  const box = part(scene,'span','position:absolute;pointer-events:none;border:1px solid '+accent+';border-radius:2px;box-sizing:border-box;');
  const pointer = part(scene,'span','position:absolute;pointer-events:none;width:12px;height:16px;background:'+accent+';clip-path:polygon(0 0,100% 58%,55% 61%,80% 93%,58% 100%,34% 68%,0 96%);');
  const text = part(scene,'span','position:absolute;pointer-events:none;white-space:nowrap;max-width:calc(100% - 8px);text-overflow:ellipsis;overflow:hidden;padding:2px 5px;font:11px/16px var(--vscode-font-family);color:var(--vscode-editorWidget-foreground,var(--vscode-foreground));background:var(--vscode-editorWidget-background,var(--vscode-editor-background));border:1px solid var(--vscode-widget-border,var(--vscode-panel-border));border-radius:2px;');
  let shown, hint, timer, stop, disposed = false;
  function position() {
    const width = area.clientWidth, height = area.clientHeight;
    const ratio = canvas.width / canvas.height;
    const w = Math.min(width,height*ratio), h = w/ratio;
    scene.style.width = w+'px';
    scene.style.height = h+'px';
    const rect = hint?.rect;
    pointer.hidden = box.hidden = !rect;
    text.hidden = !hint;
    if (!hint) return;
    text.textContent = 'AI '+hint.caption;
    let x = 6, y = 6;
    if (rect) {
      const [left,top,rw,rh] = rect;
      Object.assign(box.style,{left:left*w+'px',top:top*h+'px',width:rw*w+'px',height:rh*h+'px'});
      x = Math.min(w-14,(left+rw)*w);
      y = Math.min(h-17,(top+rh)*h-2);
      pointer.style.left = x+'px'; pointer.style.top = y+'px';
      x = x+16+text.offsetWidth < w ? x+16 : x-text.offsetWidth-6;
      y = y+27 < h ? y+5 : top*h-25;
    }
    text.style.left = Math.max(4,Math.min(w-text.offsetWidth-4,x))+'px';
    text.style.top = Math.max(4,Math.min(h-25,y))+'px';
  }
  function render(photo,mark,failures) {
    if (disposed) return;
    if (!photo) {
      if (failures) {
        shown = hint = undefined; position();
        context.clearRect(0,0,canvas.width,canvas.height);
        note.textContent = '网页暂不可预览'; note.hidden = false;
        ready?.();
      }
      return;
    }
    if (shown !== photo) {
      shown = photo;
      if (canvas.width !== photo.naturalWidth) canvas.width = photo.naturalWidth;
      if (canvas.height !== photo.naturalHeight) canvas.height = photo.naturalHeight;
      context.drawImage(photo,0,0);
      note.hidden = true;
      ready?.();
    }
    if (hint !== mark) {
      clearTimeout(timer);
      const remaining = (mark?.time || 0)+1800-Date.now();
      hint = remaining > 0 ? mark : undefined;
      if (hint) timer = setTimeout(() => { hint = undefined; position(); },remaining);
    }
    position();
  }
  render.large = large;
  position();
  const size = new win.ResizeObserver(position);
  size.observe(area);
  let inView = false;
  const watch = () => {
    if (disposed) return;
    if (inView && !doc.hidden) stop ??= tab.surface.subscribe(render);
    else { stop?.(); stop = undefined; }
  };
  const viewport = new win.IntersectionObserver(entries => {
    inView = entries.at(-1).isIntersecting; watch();
  });
  viewport.observe(area);
  doc.addEventListener('visibilitychange',watch);
  return () => {
    disposed = true; stop?.(); clearTimeout(timer); size.disconnect(); viewport.disconnect();
    doc.removeEventListener('visibilitychange',watch);
    area.remove(); shown = undefined;
  };
}
