import { getZoomFactor, onDidChangeZoomLevel } from './module-0018.mjs';
import { registerExternalFocusChecker } from './module-0075.mjs';
import { browserZoomFactors } from './module-1237.mjs';
import { BrowserOverlayManager } from './module-4054.mjs';
import { mountArenaSurface } from './arena-live-view.mjs';

// Use vector paths rather than font glyphs: workbench button styles can
// override the codicon font, leaving only a square in place of the icon.
const glyphs = {
  back:'M14 5 7 12l7 7M7 12h13', forward:'M10 5l7 7-7 7M4 12h13',
  reload:'M20 5v6h-6M20 11a8 8 0 1 0-1.8 6.2', stop:'M6 6h12v12H6z',
  smaller:'M5 12h14', larger:'M5 12h14M12 5v14',
  fit:'M4 4v16M20 4v16M8 9l-3 3 3 3m8-6 3 3-3 3M5 12h14',
  open:'M13 4h7v7M20 4 10 14m-1-9H4v15h15v-5', close:'M6 6l12 12M18 6 6 18'
};
const ns = 'http://www.w3.org/2000/svg';
export function createCompanionBar(root) {
  const doc = root.ownerDocument;
  const style = doc.createElement('style');
  style.textContent = `
    .oc-live-bar {position:relative;box-sizing:border-box;flex:none;display:flex;align-items:center;gap:2px;min-width:0;height:35px;padding:4px 6px;color:var(--vscode-foreground);background:var(--vscode-sideBar-background);border-bottom:1px solid var(--vscode-panel-border);container-type:inline-size}
    .oc-live-bar [hidden],.oc-live-bar[hidden]{display:none!important}
    .oc-live-bar button {display:inline-grid;place-items:center;flex:none;width:25px;height:25px;padding:0;color:var(--vscode-icon-foreground,var(--vscode-foreground));border:0;border-radius:5px;background:transparent;cursor:pointer;transition:background-color .12s,transform .12s}
    .oc-live-bar button:enabled:hover {background:var(--vscode-toolbar-hoverBackground)}
    .oc-live-bar button:enabled:active {background:var(--vscode-toolbar-activeBackground);transform:scale(.91)}
    .oc-live-bar button:focus-visible {outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
    .oc-live-bar button:disabled {opacity:.38;cursor:default}
    .oc-live-bar svg {display:block;pointer-events:none;flex:none}
    .oc-live-title {display:flex;align-items:center;gap:6px;min-width:0;flex:1;margin:0 4px;font:12px/23px var(--vscode-font-family)}
    .oc-live-title span {text-overflow:ellipsis;overflow:hidden;white-space:nowrap;min-width:0}
    .oc-live-title img {width:15px;height:15px;flex:none;object-fit:contain}
    .oc-live-bar.web .oc-live-title {padding:0 7px;border-radius:6px;background:color-mix(in srgb,var(--vscode-foreground) 6%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--vscode-foreground) 9%,transparent)}
    .oc-live-status {flex:0 1 auto;min-width:0;max-width:42%;box-sizing:border-box;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:500 11px/18px var(--vscode-font-family);padding:1px 8px;border-radius:999px;color:var(--vscode-textLink-foreground);background:color-mix(in srgb,var(--vscode-focusBorder) 12%,transparent)}
    .oc-live-track {overflow:hidden;position:absolute;left:0;right:0;bottom:-1px;height:2px;pointer-events:none}
    .oc-live-track::before {display:block;content:'';height:100%;width:32%;background:var(--vscode-progressBar-background,#3794ff);animation:oc-companion-sweep 1.15s ease-in-out infinite}
    @keyframes oc-companion-sweep {from{transform:translateX(-100%)}to{transform:translateX(320%)}}
    @container (max-width:390px) {.oc-live-bar button{width:21px}.oc-live-status{max-width:23%}}
    @container (max-width:320px) {.oc-live-bar button.oc-optional,.oc-live-status{display:none}}
    @container (max-width:225px) {.oc-live-bar button.oc-zoom{display:none}}
    @media(prefers-reduced-motion:reduce){.oc-live-bar button{transition:none}.oc-live-track::before{animation:none;width:100%}}
  `;
  const bar = doc.createElement('div');
  bar.className = 'oc-live-bar'; bar.hidden = true;
  root.append(style,bar);
  let item, lastOrder, clearStatus;
  const controls = [];
  function button(id,name,handler,cls='') {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = cls;
    const svg = doc.createElementNS(ns,'svg'), path = doc.createElementNS(ns,'path');
    for (const [key,value] of Object.entries({width:17,height:17,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true})) svg.setAttribute(key,String(value));
    svg.append(path); b.append(svg); bar.append(b); controls.push(b);
    b.describe = (key,label) => {
      if (path.getAttribute('d') !== glyphs[key]) path.setAttribute('d',glyphs[key]);
      b.title = label; b.setAttribute('aria-label',label);
    };
    b.describe(id,name);
    b.onclick = async () => {
      const tab = item;
      if (tab?.kind !== 'page' || tab.closed || !tab.input.model) return;
      tab.touch?.();
      try { await handler(tab,tab.input.model); } catch { if (item === tab) b.title = '操作失败，请重试'; }
    };
    return b;
  }
  const back = button('back','后退',(_,m) => m.goBack());
  const forward = button('forward','前进',(_,m) => m.goForward(),'oc-optional');
  const refresh = button('reload','刷新',(_,m) => m.loading ? m.stop() : m.reload(false));
  const title = doc.createElement('div'), name = doc.createElement('span');
  const icon = doc.createElement('img'); icon.alt = ''; icon.hidden = true;
  title.className = 'oc-live-title'; title.append(icon,name); bar.append(title);
  const status = doc.createElement('span'); status.className = 'oc-live-status'; status.setAttribute('role','status'); bar.append(status);
  const smaller = button('smaller','缩小',tab => tab.live?.zoom(-1),'oc-zoom');
  const fit = button('fit','适应侧栏宽度',tab => tab.live?.zoom(0),'oc-optional');
  const larger = button('larger','放大',tab => tab.live?.zoom(1),'oc-zoom');
  const openInEditor = button('open','在编辑器中打开此网页',tab => tab.reveal());
  const close = button('close','关闭此网页',tab => tab.close());
  const track = doc.createElement('span'); track.className = 'oc-live-track'; bar.append(track);
  return {update(next) {
    if (item !== next) {
      clearTimeout(clearStatus); clearStatus = lastOrder = undefined;
      status.hidden = true; status.textContent = '';
    }
    item = next;
    const model = item?.kind === 'page' && item.input?.model;
    bar.hidden = !item; bar.classList.toggle('web',!!model);
    const native = typeof model?.layout === 'function';
    const device = !!model?.isArenaDevice || !!item?.input?.arenaDevice;
    controls.forEach(b => {
      if (!model) { b.hidden = true; return; }
      if (native) { b.hidden = device && b === forward; return; }
      b.hidden = b !== close;
    });
    const label = item?.title || '';
    if (name.textContent !== label) name.textContent = label;
    const minutes = model && item.idleMinutes?.();
    const idleHint = minutes ? `闲置 ${minutes} 分钟后自动关闭` : '';
    title.title = model ? [item.host,item.title,idleHint].filter(Boolean).join(' · ') : name.textContent;
    if (item?.icon && model) {
      if (icon.getAttribute('src') !== item.icon) {
        const hadVisible = !icon.hidden && icon.complete && icon.naturalWidth > 0;
        icon.onload = () => { icon.hidden = false; };
        icon.onerror = () => { icon.hidden = true; };
        icon.src = item.icon;
        icon.hidden = !(hadVisible || (icon.complete && icon.naturalWidth > 0));
      }
    } else { icon.onload = null; icon.onerror = null; icon.hidden = true; icon.removeAttribute('src'); }
    track.hidden = !(model && (item.working || model.loading));
    if (!model) return;
    if (native) {
      back.disabled = !model.canGoBack; forward.disabled = !model.canGoForward;
      refresh.describe(model.loading ? 'stop':'reload',model.loading ? '停止加载':(device ? '刷新画面' : '刷新'));
      smaller.disabled = !model.canZoomOut; larger.disabled = !model.canZoomIn;
      fit.describe('fit',`${device ? '适应侧栏' : '适应侧栏宽度'} · ${Math.round(100*model.zoomFactor)}%`);
      openInEditor.describe('open', device ? '在编辑器中打开此模拟器' : '在编辑器中打开此网页');
      close.describe('close', device ? '关闭此模拟器' : '关闭此网页');
    }
    if (item.caption && item.order !== lastOrder) {
      clearTimeout(clearStatus); clearStatus = undefined;
      status.textContent = item.caption;
      status.hidden = false;
      if (!doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        status.animate?.([{opacity:0,transform:'translateY(3px)'},{opacity:1,transform:'none'}],{duration:175,easing:'ease-out'});
      }
    } else if (!item.caption && !status.hidden && clearStatus == null) {
      // Keep a quick action legible even if it immediately navigates away.
      clearStatus = setTimeout(() => { status.hidden = true; status.textContent = ''; clearStatus = undefined; },1250);
    }
    lastOrder = item.order;
  }};
}

// Only the selected pane can own the native surface. A normal editor showing
// the same input always has priority. Never duplicate the page or its session.
export function mountLivePage(parent,tab) {
  const doc = parent.ownerDocument, win = doc.defaultView;
  const model = tab.input.model, editors = tab.editors;
  if (model?.isArenaRemote) {
    const host = doc.createElement('div');
    host.className = 'oc-live-viewport'; host.tabIndex = 0;
    host.style.cssText = 'position:absolute;inset:0;overflow:hidden;display:grid;place-items:center;outline:none;color:var(--vscode-descriptionForeground);font-size:12px;';
    parent.append(host);
    let active = false, disposed = false, mounted = null;
    const editing = () => editors?.visibleEditors?.includes(tab.input);
    const reconcile = () => {
      if (disposed || !active || tab.closed || !host.isConnected || doc.hidden || editing()) {
        if (mounted) { mounted.dispose(); mounted = null; }
        if (!editing()) void model.setVisible(false).catch(() => {});
        host.textContent = editing() ? (model.isArenaDevice ? '此模拟器已在编辑器中打开' : '此网页已在编辑器中打开') : '';
        return;
      }
      host.textContent = '';
      if (!mounted) mounted = mountArenaSurface(host, model);
      void model.setVisible(true).catch(() => {});
    };
    const edSub = editors?.onDidVisibleEditorsChange?.(reconcile);
    const focusHost = () => { if (mounted) mounted.focus?.(); };
    host.addEventListener('focus', focusHost);
    const focusSub = registerExternalFocusChecker(() => ({ hasFocus: !!mounted && model.focused, window: mounted && model.focused ? win : undefined }));
    const handle = {
      resume() {
        if (active || disposed || tab.closed) return;
        tab.live?.suspend(); tab.live = handle; active = true;
        doc.addEventListener('visibilitychange', reconcile);
        reconcile();
      },
      zoom(step) {
        if (!mounted) return;
        if (step > 0) void model.zoomIn();
        else if (step < 0) void model.zoomOut();
        else void model.resetZoom();
      },
      suspend() {
        if (!active) return;
        active = false;
        if (tab.live === handle) tab.live = undefined;
        doc.removeEventListener('visibilitychange', reconcile);
        if (mounted) { mounted.dispose(); mounted = null; }
        if (!editing()) void model.setVisible(false).catch(() => {});
      },
      dispose() {
        if (disposed) return;
        handle.suspend();
        disposed = true;
        host.removeEventListener('focus', focusHost);
        edSub?.dispose();
        focusSub.dispose();
        host.remove();
      }
    };
    return handle;
  }
  const host = doc.createElement('div');
  host.className = 'oc-live-viewport'; host.tabIndex = 0;
  host.style.cssText = 'position:absolute;inset:0;overflow:hidden;display:grid;place-items:center;outline:none;color:var(--vscode-descriptionForeground);font-size:12px;';
  parent.append(host);
  const overlays = new BrowserOverlayManager(win);
  let active = false, disposed = false, owns = false, last = '', raf = 0, revision = 0;
  const editing = () => editors.visibleEditors.includes(tab.input);
  const eligible = () => !disposed && active && tab.live === handle && !tab.closed && host.isConnected && !doc.hidden && !editing();
  const hide = () => {
    last = ''; revision++;
    if (owns && !editing()) void model.setVisible(false).catch(() => {});
    owns = false;
  };
  function placement() {
    if (!eligible()) return;
    const r = host.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.top < -1 || r.left < -1 || r.right > win.innerWidth+1 || r.bottom > win.innerHeight+1 || win.getComputedStyle(host).visibility !== 'visible') return;
    if (overlays.getOverlappingOverlays(host).length) return;
    const z = getZoomFactor(win), snap = n => Math.floor(n*z)/z;
    const bounds = {windowId:win.vscodeWindowId,x:snap(r.left),y:snap(r.top),width:snap(r.width),height:snap(r.height),zoomFactor:z,cornerRadius:0};
    const device = model.device;
    if (device) {
      const scale = Math.min(1,device.width ? r.width/device.width : 1,device.height ? r.height/device.height : 1);
      bounds.emulation = {scale};
      if (device.width) bounds.width = snap(device.width*scale);
      if (device.height) bounds.height = snap(device.height*scale);
      bounds.x += snap((r.width-bounds.width)/2); bounds.y += snap((r.height-bounds.height)/2);
    }
    return bounds;
  }
  const indexFor = factor => Math.max(0,browserZoomFactors.findLastIndex(z => z <= factor+.001));
  async function sync() {
    const rect = placement();
    if (!rect || !model.url || model.error) {
      hide();
      host.textContent = editing() ? '此网页已在编辑器中打开' : model.error ? '网页加载失败，请刷新' : model.url ? '' : '正在连接网页…';
      return;
    }
    const index = tab.sidebarZoom ?? (model.device ? undefined : indexFor(Math.min(1,rect.width * rect.zoomFactor / 1280)));
    const key = JSON.stringify([rect,index]);
    if (key === last) return;
    const token = ++revision;
    last = key;
    try {
      await model.layout(rect);
      if (token !== revision || !eligible()) return;
      if (index != null) await model.setBrowserZoomIndex(index);
      if (token !== revision || !eligible()) return;
      const latest = placement();
      if (!latest) { hide(); return; }
      if (JSON.stringify(latest) !== JSON.stringify(rect)) { last = ''; schedule(); return; }
      host.textContent = '';
      if (!owns || !model.visible) { owns = true; await model.setVisible(true); }
    } catch {
      if (token !== revision) return;
      hide(); host.textContent = '暂时无法显示网页，请刷新';
    }
  }
  function schedule() {
    if (!active || disposed || raf) return;
    raf = win.requestAnimationFrame(() => { raf = 0; void sync(); });
  }
  function coverChanged() {
    if (!active || disposed) return;
    if (!placement()) hide();
    schedule();
  }
  const size = new win.ResizeObserver(schedule);
  const intersection = new win.IntersectionObserver(coverChanged,{threshold:[0,1]});
  const subs = [overlays.onDidChangeOverlayState(coverChanged),onDidChangeZoomLevel(schedule),
    editors.onDidVisibleEditorsChange(coverChanged),model.onDidNavigate(() => { last=''; schedule(); }),
    model.onDidChangeDevice(schedule),model.onDidChangeLoadingState(schedule),
    model.onDidChangeVisibility(() => { if (active && owns && !model.visible) { last=''; schedule(); } }),
    registerExternalFocusChecker(() => ({hasFocus:owns && model.focused,window:owns && model.focused ? win : undefined}))];
  const focus = () => { if (owns && eligible() && model.visible) void model.focus().catch(() => {}); };
  const drag = e => { if (e.buttons) schedule(); };
  const handle = {
    resume() {
      if (active || disposed || tab.closed) return;
      tab.live?.suspend(); tab.live = handle; active = true;
      size.observe(host); intersection.observe(host);
      doc.addEventListener('visibilitychange',coverChanged);
      doc.addEventListener('scroll',schedule,true);
      win.addEventListener('resize',schedule);
      win.addEventListener('pointermove',drag,true);
      host.addEventListener('focus',focus);
      schedule();
    },
    zoom(step) {
      if (!eligible()) return;
      tab.sidebarZoom = step ? Math.max(0,Math.min(browserZoomFactors.length-1,indexFor(model.zoomFactor)+step)) : undefined;
      last = ''; schedule();
    },
    suspend() {
      if (!active) return;
      active = false; hide();
      if (tab.live === handle) tab.live = undefined;
      size.disconnect(); intersection.disconnect(); win.cancelAnimationFrame(raf); raf = 0;
      doc.removeEventListener('visibilitychange',coverChanged);
      doc.removeEventListener('scroll',schedule,true);
      win.removeEventListener('resize',schedule);
      win.removeEventListener('pointermove',drag,true);
      host.removeEventListener('focus',focus);
    },
    dispose() {
      if (disposed) return;
      handle.suspend(); disposed = true;
      subs.forEach(sub => sub.dispose()); overlays.dispose(); host.remove();
    }
  };
  return handle;
}
