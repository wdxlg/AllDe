import { ocCreateInlineHtmlPreview, ocInjectHtmlBase } from './allde-file-preview.mjs';
import { asWebviewUri } from './module-1911.mjs';
import { mountLivePage } from './companion-live.mjs';
import { attachSurface } from './companion-surface.mjs';

// Only swap siblings within one conversation. A stale decode/read must not
// resurrect a previous session, even if both sessions have the same file name.
export function createStage(body) {
  const doc = body.ownerDocument, win = doc.defaultView;
  const reduce = win.matchMedia('(prefers-reduced-motion: reduce)');
  let active, pending, session;
  const fading = new Set();
  function clear() {
    for (const layer of [pending,active,...fading]) layer?.dispose();
    fading.clear(); pending = active = undefined;
  }
  function show(key,item) {
    if (session !== key || !item) { clear(); session = key; }
    if (!item || pending?.item === item) return;
    pending?.dispose(); pending = undefined;
    if (active?.item === item) { active.resume?.(); return; }
    const node = doc.createElement('div');
    node.className = 'oc-companion-layer';
    node.style.cssText = 'position:absolute;inset:0;overflow:hidden;display:grid;grid-template:100% / 100%;place-items:center;opacity:0;pointer-events:none;background:var(--vscode-sideBar-background,var(--vscode-editor-background));';
    node.inert = true;
    body.append(node);
    let url, html, watch, stop, timer, dead = false;
    const layer = pending = {item,dispose() {
      if (dead) return;
      dead = true; clearTimeout(timer); stop?.(); watch?.disconnect(); html?.dispose();
      node.getAnimations?.().forEach(a => a.cancel());
      node.remove();
      if (url) URL.revokeObjectURL(url);
    }};
    const ready = () => {
      if (dead || pending !== layer) return;
      clearTimeout(timer); watch?.disconnect();
      const old = active;
      // A native child view is above the DOM. Release it synchronously at
      // handoff, not after the outgoing layer's CSS animation finishes.
      old?.suspend?.();
      active = layer; pending = undefined;
      node.style.opacity = '1'; node.style.pointerEvents = 'auto'; node.inert = false;
      layer.resume?.();
      if (!old) return;
      old.node.inert = true;
      fading.add(old);
      const cleanup = () => { fading.delete(old); old.dispose(); };
      // Native contents aren't a CSS layer. Don't fade through an empty host.
      if (old.suspend || layer.suspend || reduce.matches || !node.animate) { cleanup(); return; }
      const animation = node.animate([{opacity:0},{opacity:1}],{duration:155,easing:'ease-out'});
      animation.finished.then(cleanup,cleanup);
    };
    layer.node = node;
    const fail = () => {
      if (dead || pending !== layer) return;
      stop?.(); stop = undefined;
      watch?.disconnect(); html?.dispose(); html = undefined;
      node.textContent = '无法预览此内容'; ready();
    };
    async function prepare() {
      if (item.kind === 'page') {
        if (!item.input?.model && typeof item.ensureReady === 'function') {
          await item.ensureReady();
          if (dead) return;
        }
        // Remote projections expose frames, not a native Electron view.
        if (typeof item.input?.model?.layout !== 'function') {
          if (!item.surface) { fail(); return; }
          stop = attachSurface(node,item);
          ready();
          return;
        }
        const live = mountLivePage(node,item);
        stop = live.dispose;
        layer.suspend = live.suspend;
        layer.resume = live.resume;
        ready();
        return;
      }
      if (item.webviews) {
        const dir = item.uri.with({path:item.uri.path.slice(0,item.uri.path.lastIndexOf('/')+1) || '/',query:'',fragment:''});
        const placeholder = doc.createElement('div');
        placeholder.style.cssText = 'position:absolute;inset:0;align-items:center;justify-content:center;';
        node.append(placeholder);
        // reload() resolves on mount, not on first render. The existing helper
        // hides the placeholder only after the isolated webview signals ready.
        watch = new win.MutationObserver(() => {
          if (placeholder.style.display === 'none') ready();
          else if (placeholder.textContent.includes('失败') || placeholder.textContent.includes('无法')) fail();
        });
        watch.observe(placeholder,{attributes:true,childList:true,subtree:true});
        html = ocCreateInlineHtmlPreview({stage:node,placeholder,
          read:async () => ({html:ocInjectHtmlBase(new TextDecoder().decode(await item.load()),asWebviewUri(dir).toString(true))}),
          create:() => item.webviews.createWebviewElement({
            title:item.title,providedViewType:'allde.companion.html',
            options:{purpose:'chatOutputItem',enableFindWidget:false,tryRestoreScrollPosition:false},
            contentOptions:{allowScripts:true,allowForms:false,localResourceRoots:[dir]},extension:undefined
          })
        });
        await html.reload();
        return;
      }
      const data = item.src ? undefined : await item.load();
      if (dead) return;
      if (item.kind === 'text') {
        const pre = doc.createElement('pre');
        pre.style.cssText = 'width:100%;height:100%;box-sizing:border-box;padding:12px;margin:0;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font:var(--vscode-editor-font-size) var(--vscode-editor-font-family);';
        pre.textContent = new TextDecoder().decode(new Uint8Array(data).subarray(0,512*1024));
        node.append(pre); ready(); return;
      }
      const isHtml = item.kind === 'html';
      const media = doc.createElement(isHtml?'iframe':item.kind === 'image'?'img':item.kind);
      media.style.cssText = 'border:0;display:block;width:100%;max-width:100%;height:100%;min-height:0;object-fit:contain;';
      media.title = item.title; media.referrerPolicy = 'no-referrer';
      if (isHtml) { media.setAttribute('sandbox',''); media.style.background = 'white'; }
      if (item.kind === 'audio' || item.kind === 'video') {
        media.controls = true; media.preload = 'metadata'; media.onloadedmetadata = ready;
      } else media.onload = async () => {
        if (media.decode) await media.decode().catch(() => {});
        ready();
      };
      media.onerror = fail;
      const policy = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">`;
      if (!item.src) url = URL.createObjectURL(new Blob(isHtml?[policy,data]:[data],{type:isHtml?'text/html':item.mime}));
      media.src = item.src || url;
      node.append(media);
    }
    timer = setTimeout(fail,16000);
    void prepare().catch(fail);
  }
  return {show,clear};
}
