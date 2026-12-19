// Thumbnails alone share a sampled viewport. The sidebar owns the real page;
// a collapsed or offscreen disclosure must not spend any time capturing it.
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
      const foreground = model.visible;
      if (foreground) {
        // Use the compositor instead of asking Playwright to rasterize and
        // base64-encode a second copy while the user is interacting.
        const buffer = await model.captureScreenshot({quality:62});
        source = new Blob([buffer.buffer],{type:'image/jpeg'});
      } else source = await io.frame();
      // A host handoff or a busy driver can defer sampling; do not replace
      // the previous decoded frame with an error or count a failed capture.
      if (foreground !== model.visible || source === null) return;
      if (!source) throw Error('no frame');
      if (version !== epoch || !valid() || !sinks.size) return;
      const uri = typeof source === 'string' ? 'data:image/jpeg;base64,'+source : URL.createObjectURL(source);
      const photo = new Image();
      try {
        photo.src = uri;
        await photo.decode();
        if (version !== epoch || foreground !== model.visible || !sinks.size || !valid()) return;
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
      schedule(failures ? Math.min(4000,failures*750) : Date.now() < until ? (model.visible ? 125 : 190) : 1250);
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
    viewportChanged() {
      // Ignore captures started on the other host, retaining its last decoded frame.
      epoch++;
      io.viewportChanged?.();
      this.refresh();
    },
    refresh(reset = false) {
      if (reset) { epoch++; mark = undefined; if (!valid()) { last = undefined; failures = 1; } emit(); }
      until = Date.now()+1700;
      schedule(0);
    },
    indicate(caption, facts, action) {
      if (action === 'open' || !caption) { mark = undefined; return; }
      if (!valid()) return;
      const rect = facts?.rect;
      mark = {caption:caption + (facts?.role || ''), rect, action, time:Date.now()};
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
export function attachSurface(parent, tab, onFrameSize) {
  const doc = parent.ownerDocument, win = doc.defaultView;
  const area = part(parent,'span','display:grid;position:relative;place-items:center;width:100%;height:100%;overflow:hidden;isolation:isolate;');
  area.className = 'oc-browser-viewport';
  // In chat only, let the outer aspect-ratio box determine layout, never
  // the canvas dimensions left over from the previous capture.
  if (onFrameSize) Object.assign(area.style,{position:'absolute',inset:'0'});
  const scene = part(area,'span','display:block;position:relative;overflow:hidden;min-width:0;min-height:0;');
  const canvas = part(scene,'canvas',fit);
  canvas.setAttribute('aria-hidden','true');
  const context = canvas.getContext('2d');
  const note = part(area,'span','position:absolute;font:12px var(--vscode-font-family);color:var(--vscode-descriptionForeground);','正在连接网页…');
  const accent = 'var(--vscode-focusBorder,#007acc)';
  const box = part(scene,'span','position:absolute;pointer-events:none;border:1.5px solid '+accent+';border-radius:4px;background:color-mix(in srgb,'+accent+' 8%,transparent);box-sizing:border-box;');
  const pointer = part(scene,'span','position:absolute;pointer-events:none;width:12px;height:16px;background:'+accent+';clip-path:polygon(0 0,100% 58%,55% 61%,80% 93%,58% 100%,34% 68%,0 96%);');
  const text = part(scene,'span','position:absolute;pointer-events:none;white-space:nowrap;box-sizing:border-box;max-width:calc(100% - 8px);text-overflow:ellipsis;overflow:hidden;padding:3px 10px;font:500 11px/16px var(--vscode-font-family);color:var(--vscode-editorWidget-foreground,var(--vscode-foreground));background:var(--vscode-editorWidget-background,var(--vscode-editor-background));border:1px solid var(--vscode-widget-border,var(--vscode-panel-border));box-shadow:0 2px 6px #0002;border-radius:999px;');
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  const wave = part(scene,'span','position:absolute;pointer-events:none;border:2px solid '+accent+';width:20px;height:20px;border-radius:50%;opacity:0;');
  let shown, hint, lastMark, timer, stop, disposed = false;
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
    text.textContent = hint.caption;
    let x = 6, y = 6;
    if (rect) {
      const [left,top,rw,rh] = rect;
      Object.assign(box.style,{left:left*w+'px',top:top*h+'px',width:rw*w+'px',height:rh*h+'px'});
      x = Math.min(w-14,(left+rw)*w);
      y = Math.min(h-17,(top+rh)*h-2);
      pointer.style.left = x+'px'; pointer.style.top = y+'px';
      wave.style.left = (left+rw/2)*w-12+'px'; wave.style.top = (top+rh/2)*h-12+'px';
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
      }
      if (!mark) return;
    }
    if (photo && shown !== photo) {
      const changedSize = shown?.naturalWidth !== photo.naturalWidth || shown?.naturalHeight !== photo.naturalHeight;
      shown = photo;
      if (changedSize && photo.naturalWidth && photo.naturalHeight) onFrameSize?.(photo.naturalWidth,photo.naturalHeight);
      if (canvas.width !== photo.naturalWidth) canvas.width = photo.naturalWidth;
      if (canvas.height !== photo.naturalHeight) canvas.height = photo.naturalHeight;
      context.drawImage(photo,0,0);
      note.hidden = true;
    }
    // A visible native view paints its own marker, already in the captured frame.
    if (tab.input.model?.visible) mark = undefined;
    const changed = lastMark !== mark;
    if (changed) {
      lastMark = mark;
      clearTimeout(timer);
      const remaining = (mark?.time || 0)+1800-Date.now();
      hint = remaining > 0 ? mark : undefined;
      if (hint) timer = setTimeout(() => { hint = undefined; position(); },remaining);
    }
    position();
    if (changed && hint && !reduced.matches) {
      const dy = mark.action === 'scroll' ? (mark.caption.includes('向上') ? 10 : -10) : 4;
      text.animate?.([{opacity:0,transform:`translateY(${dy}px)`},{opacity:1,transform:'none'}],{duration:210,easing:'ease-out'});
      if (hint.rect) {
        pointer.animate?.([{transform:'translate(12px,9px)'},{transform:'translate(0,0)'}],{duration:230,easing:'ease-out'});
        box.animate?.([{opacity:0,transform:'scale(.94)'},{opacity:1,transform:'none'}],{duration:210,easing:'ease-out'});
        if (mark.action === 'click') wave.animate?.([{transform:'scale(.25)',opacity:1},{transform:'scale(1.55)',opacity:0}],{duration:460,delay:140,easing:'ease-out'});
        if (mark.action === 'fill') box.animate?.([{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0)'}],{duration:450});
      }
    }
  }
  position();
  const size = new win.ResizeObserver(position);
  size.observe(area);
  let inView = false, downPt, wheelWait = 0;
  const interactive = !onFrameSize && typeof tab.interact === 'function';
  if (interactive) {
    scene.tabIndex = 0;
    scene.style.outline = 'none';
    scene.style.cursor = 'default';
    const mapPoint = e => {
      if (!canvas.width || !canvas.height) return null;
      const r = scene.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return null;
      const x = Math.max(0, Math.min(canvas.width - 1, Math.round(((e.clientX - r.left) / r.width) * canvas.width)));
      const y = Math.max(0, Math.min(canvas.height - 1, Math.round(((e.clientY - r.top) / r.height) * canvas.height)));
      return {x, y};
    };
    scene.addEventListener('pointerdown', e => {
      if (e.button > 2) return;
      scene.focus({preventScroll:true});
      tab.touch?.();
      downPt = mapPoint(e);
    });
    scene.addEventListener('pointerup', e => {
      const pt = mapPoint(e);
      const start = downPt;
      downPt = undefined;
      if (!pt) return;
      tab.touch?.();
      if (start && Math.hypot(pt.x - start.x, pt.y - start.y) >= 16 && tab.input?.arenaDevice) {
        void tab.interact({type:'swipe', x:start.x, y:start.y, x2:pt.x, y2:pt.y});
      } else {
        void tab.interact({type:'click', x:pt.x, y:pt.y, button:e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left', clickCount:Math.min(3, Math.max(1, e.detail || 1))});
      }
    });
    scene.addEventListener('contextmenu', e => e.preventDefault());
    scene.addEventListener('wheel', e => {
      e.preventDefault();
      const now = Date.now();
      if (now - wheelWait < 75) return;
      wheelWait = now;
      const pt = mapPoint(e);
      if (!pt) return;
      tab.touch?.();
      void tab.interact({type:'wheel', x:pt.x, y:pt.y, deltaX:Math.round(e.deltaX), deltaY:Math.round(e.deltaY)});
    }, {passive:false});
    scene.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
        e.preventDefault(); e.stopPropagation();
        tab.touch?.();
        void tab.interact({type:'text', text:e.key});
        return;
      }
      const mapped = ({Enter:'Enter',Backspace:'Backspace',Delete:'Delete',Tab:'Tab',Escape:'Escape',
        ArrowUp:'ArrowUp',ArrowDown:'ArrowDown',ArrowLeft:'ArrowLeft',ArrowRight:'ArrowRight',
        Home:'Home',End:'End',PageUp:'PageUp',PageDown:'PageDown'})[e.key];
      if (mapped) {
        e.preventDefault(); e.stopPropagation();
        tab.touch?.();
        void tab.interact({type:'key', key:mapped});
      }
    });
    scene.addEventListener('paste', e => {
      const clip = e.clipboardData?.getData('text/plain');
      if (!clip) return;
      e.preventDefault(); e.stopPropagation();
      tab.touch?.();
      void tab.interact({type:'text', text:clip.slice(0, 1000)});
    });
  }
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
