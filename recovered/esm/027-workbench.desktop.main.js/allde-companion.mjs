// One store per workbench window. Only chat widgets can change the selected
// conversation. In particular, an async file read or background tool cannot.
import { makeSurface } from './companion-surface.mjs';
import { createStage } from './companion-previews.mjs';
import { bindOutputs, browserGroup, mediaKey, selectPreview } from './companion-content.mjs';
export { markPreviewResource } from './companion-content.mjs';

export const companionViewId = 'allde.companion.view';
const chats = new Map();
const widgets = new Set();
const rows = new WeakMap();
const observers = new Set();
const iconLimit = 4;
let selected = '', sequence = 0;

function state(key) {
  if (!chats.has(key)) chats.set(key, {key, tabs:new Map(), history:new Map(), media:new Map(), turns:new Map(), expanded:new Set()});
  return chats.get(key);
}
function notify(key) {
  for (const render of [...observers]) {
    try { render(key); } catch (error) { console.warn('[AllDe companion]',error); }
  }
}
function select(key) {
  if (selected === key) return;
  selected = key;
  notify();
}
function pickChat() {
  const visible = [...widgets].filter(w => w.visible && w.root.isConnected && w.root.getClientRects().length);
  // The companion can be a sibling tab of Chat. Hiding Chat to look at
  // the companion should not lose the conversation just selected.
  if (!visible.length) return;
  const winner = visible.sort((a,b) => b.clicked-a.clicked || b.opened-a.opened)[0];
  select(winner.key);
}
export function bindCompanionChat(root, model, shown) {
  const slot = {root,model,visible:false,key:'',opened:0,clicked:0};
  widgets.add(slot);
  const change = () => {
    const key = String(model()?.sessionResource ?? '');
    const visible = !!shown();
    const opened = visible && (key !== slot.key || !slot.visible);
    const replacesSelection = slot.key && slot.key === selected && slot.key !== key;
    if (opened) {
      slot.opened = ++sequence;
      slot.needsLayout = true;
    }
    slot.key = key;
    slot.visible = visible;
    if (replacesSelection && !visible && ![...widgets].some(w => w.visible && w.key === selected)) {
      select(key);
    }
    // Hiding Chat when the user chooses its sibling view isn't a new selection.
    if (opened) {
      pickChat();
      queueMicrotask(() => { if (slot.visible) pickChat(); });
    }
  };
  const clicked = () => {
    slot.clicked = ++sequence;
    select(String(model()?.sessionResource ?? ''));
  };
  root.addEventListener('pointerdown',clicked,true);
  const size = new ResizeObserver(() => {
    if (slot.visible && slot.needsLayout && root.getClientRects().length) {
      slot.needsLayout = false;
      pickChat();
    }
  });
  size.observe(root);
  change();
  return {change,dispose() {
    size.disconnect();
    root.removeEventListener('pointerdown',clicked,true);
    widgets.delete(slot);
    if (slot.key === selected && ![...widgets].some(w => w.key === selected)) {
      select('');
      pickChat();
    }
    for (const [key,s] of chats) {
      if (chats.size <= 24) break;
      if (!s.tabs.size && key !== selected && ![...widgets].some(w => w.key === key)) chats.delete(key);
    }
  }};
}

function currentTurn(key) {
  for (const widget of widgets) {
    if (widget.key !== key) continue;
    const last = widget.model()?.model?.getRequests?.().at(-1);
    if (last) return String(last.id);
  }
  return chats.get(key)?.latest;
}
function rememberTurn(s, id) {
  if (!s.turns.has(id)) s.turns.set(id, ++sequence);
  return s.turns.get(id);
}
function pageInfo(tab) {
  const model = tab.input.model;
  let host = '';
  try { host = new URL(model?.url || tab.input.url).host; } catch {}
  const icon = String(model?.favicon || tab.input.favicon || '');
  const fresh = /^data:image\//i.test(icon) && icon.length < 524288;
  return {title:String(model?.title || host || '网页').slice(0,180),host,
    icon:fresh ? icon : host === tab.host ? tab.icon : undefined};
}
function refreshBusy(s) {
  // Concurrent subagents can have separate drivers in one conversation.
  s.busy = undefined;
  for (const tab of s.tabs.values()) {
    if (tab.caption && (!s.busy || tab.order > s.busy.order)) s.busy = tab;
  }
}
export function registerCompanionPage(key, input, close, io) {
  const s = state(key);
  const surface = makeSurface(io,input.model);
  const tab = {input,close,surface,reveal:io.reveal,id:input.id,turns:new Set(),kind:'page',order:++sequence};
  s.tabs.set(tab.id,tab);
  s.history.set(tab.id,tab);
  const update = () => {
    if (!s.tabs.has(tab.id)) return;
    Object.assign(tab,pageInfo(tab));
    notify(key);
  };
  const listeners = [input.model.onDidChangeTitle(update), input.model.onDidChangeFavicon(update),
    input.model.onDidNavigate(() => { surface.refresh(true); update(); })];
  update();
  return {
    refresh() { if (s.tabs.get(tab.id) === tab) surface.refresh(); },
    indicate(caption,facts) { surface.indicate(caption,facts); },
    start(caption, requestId) {
      const turn = requestId || currentTurn(key);
      if (turn) { tab.turns.add(String(turn)); tab.rank = rememberTurn(s,String(turn)); }
      tab.activeTurn = String(turn ?? '');
      const token = ++sequence;
      tab.order = token;
      tab.caption = caption;
      s.busy = tab;
      s.choice = tab;
      surface.indicate(caption);
      notify(key);
      return () => {
        if (tab.order !== token) return;
        tab.caption = '';
        surface.refresh();
        if (s.busy === tab) refreshBusy(s);
        update();
      };
    },
    dispose() {
      surface.dispose();
      if (s.manual === tab) s.manual = undefined;
      for (const listener of listeners) listener.dispose();
      s.tabs.delete(tab.id);
      s.history.set(tab.id,{id:tab.id,title:tab.title,host:tab.host,icon:tab.icon,turns:tab.turns,closed:true});
      if (s.busy === tab) refreshBusy(s);
      if (s.choice === tab) s.choice = undefined;
      notify(key);
    }
  };
}

const imageTypes = {png:'png',jpg:'jpeg',jpeg:'jpeg',webp:'webp',gif:'gif',bmp:'bmp',avif:'avif',svg:'svg+xml',ico:'x-icon'};
function publish(key, requestId, id, item) {
  if (!key || !requestId) return;
  const s = state(key);
  const turn = String(requestId);
  const rank = rememberTurn(s,turn);
  const uid = `${turn}:${mediaKey(id)}`;
  const previous = s.media.get(uid);
  if (previous && (previous.stamp === item.stamp || (previous.load && item.src))) return previous;
  const medium = {...item,id:uid,order:++sequence,rank,turn};
  if (previous && s.manual === previous) s.manual = medium;
  s.media.set(uid,medium);
  if (!s.choice || previous === s.choice || s.latest === turn || (!s.latest && rank >= (s.choice.rank ?? 0))) s.choice = medium;
  while (s.media.size > 48) {
    const victim = [...s.media.values()].find(x => x !== s.manual && x !== s.choice);
    if (!victim) break;
    s.media.delete(victim.id);
  }
  notify(key);
  return medium;
}
// Streaming tool cards are built before they have a DOM parent. Bind their
// structured resources only when the matching response row receives them.
const inlineOutputs = new WeakMap();
export function markCompanionOutput(node, entries, files, webviews) {
  const items = entries.map(({uri,item}) => ({uri, name:uri.path.split('/').pop(),size:item?.size,mtime:item?.mtime}));
  inlineOutputs.set(node, content => publishCompanionFiles(content, items,
    item => files.readFile(item.uri,{limits:{size:30*1024*1024}}),webviews));
}
export function publishCompanionFiles(content, artifacts, read, webviews) {
  const key = String(content?.sessionResource ?? '');
  if (!key || !content.requestId) return;
  for (const file of artifacts ?? []) {
    if (!file?.uri || file.unavailable) continue;
    const title = String(file.name || file.uri.path?.split('/').pop() || '');
    const ext = String(file.uri.path ?? title).split('.').pop().toLowerCase();
    const kind = /^(html|htm|xhtml)$/.test(ext) ? 'html' : Object.hasOwn(imageTypes,ext) ? 'image' :
      /^(mp4|webm|mov|m4v)$/.test(ext) ? 'video' : /^(mp3|wav|ogg|m4a|flac)$/.test(ext) ? 'audio' :
      /^(md|txt|css|json|js|ts|yaml|yml|csv|xml|py|log)$/.test(ext) ? 'text' : '';
    if (!kind) continue;
    const subtype = ({mp3:'mpeg',m4a:'mp4',m4v:'mp4',mov:'quicktime'})[ext] || ext;
    publish(key,content.requestId,String(file.uri),{
      kind,title,stamp:`${file.mtime}:${file.size}`,mime:kind === 'image' ? 'image/'+imageTypes[ext] : kind+'/'+subtype,
      webviews:kind === 'html' && file.uri.scheme === 'file' ? webviews : undefined, uri:file.uri,
      load:async () => (await read(file)).value.buffer
    });
  }
}
export function publishCompanionImages(element, parts, files) {
  const key = String(element?.sessionResource ?? '');
  if (!key || !element.requestId) return;
  for (const [index,part] of parts.entries()) {
    if (!part.uri) continue;
    const mime = /^image\/(png|jpeg|gif|webp|avif|bmp)$/i.test(part.mimeType) ? part.mimeType : 'image/png';
    publish(key,element.requestId,String(part.uri),{kind:'image',title:`生成图片 ${index+1}`,mime,stamp:String(part.uri),
      load:async () => typeof part.base64Value === 'string'
        ? Uint8Array.from(atob(part.base64Value), ch => ch.charCodeAt(0))
        : (await files.readFile(part.uri,{limits:{size:30*1024*1024}})).value.buffer});
  }
}

function el(doc, tag, css, text) {
  const node = doc.createElement(tag);
  node.style.cssText = css;
  if (text !== undefined) node.textContent = text;
  return node;
}
const line = 'display:flex;align-items:center;gap:7px;min-width:0;';
const truncate = 'min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
const control = 'color:inherit;background:transparent;border:0;cursor:pointer;font:inherit;text-align:left;border-radius:5px;padding:4px;';
export function syncBrowserDisclosure(tpl, element, key, current, height, open) {
  const slot = tpl.allDeReplyTaskSlot;
  const turn = String(element.requestId ?? '');
  const old = rows.get(tpl);
  if (old?.element === element && old.key === key) {
    if (current && key) state(key).latest = turn;
    old.render(key);
    return;
  }
  old?.dispose();
  if (!key || !turn || !slot?.parentNode) return;
  const s = state(key);
  rememberTurn(s,turn);
  if (current) s.latest = turn;
  const doc = slot.ownerDocument;
  const row = el(doc,'div','min-width:0;color:var(--vscode-descriptionForeground);font-size:12px;');
  row.className = 'oc-reply-browser-slot';
  row.hidden = true;
  const head = el(doc,'button',line+control+'width:100%;min-height:26px;');
  const list = el(doc,'div','padding:0 0 3px 11px;border-left:1px solid var(--vscode-widget-border,var(--vscode-panel-border));margin:2px 0 4px 10px;');
  head.type = 'button';
  row.append(head,list);
  slot.after(row);
  let last = '', frame = 0;
  const pick = (item,node) => selectPreview(s,item,node,open,select,notify,companionViewId);
  const group = browserGroup(head,list,iconLimit,pick);
  const render = changed => {
    if (changed && key !== changed) return;
    const tabs = [...s.history.values()].filter(t => t.turns.has(turn));
    const expanded = s.expanded.has(turn);
    const signature = JSON.stringify([expanded,element.isComplete,...tabs.map(t => [t.id,t.title,t.host,t.icon,t.caption,t.closed])]);
    if (last === signature) return;
    last = signature;
    const was = !row.hidden;
    row.hidden = !tabs.length;
    head.setAttribute('aria-expanded',String(expanded));
    const active = tabs.some(t => !t.closed && t.activeTurn === turn && (t.caption || !element.isComplete));
    group.update(tabs,expanded,active,turn);
    if ((was || tabs.length) && !frame) frame = doc.defaultView.requestAnimationFrame(() => { frame=0; if(row.isConnected) height(); });
  };
  head.onclick = e => {
    e.stopPropagation();
    if (s.expanded.has(turn)) s.expanded.delete(turn); else s.expanded.add(turn);
    last = '';
    render(key);
  };
  const parent = slot.closest('.interactive-item-container') || slot.parentElement;
  const unbind = bindOutputs(parent,s,turn,{pick,height,publish,inlineOutputs,
    alive:() => rows.get(tpl) === binding && tpl.currentElement === element});
  const binding = {key,element,render,dispose() {
    if (rows.get(tpl) !== binding) return;
    unbind();
    group.dispose();
    observers.delete(render);
    doc.defaultView.cancelAnimationFrame(frame);
    rows.delete(tpl);
    row.remove();
  }};
  rows.set(tpl,binding);
  tpl.elementDisposables.add(binding);
  observers.add(render);
  render(key);
}

// A manual selection belongs to its conversation, not to the pane, and
// stays selected even as new tool results and page activity arrive.
export function mountCompanionPane(container) {
  const doc = container.ownerDocument;
  const root = el(doc,'div','display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden;isolation:isolate;');
  const bar = el(doc,'div',line+'padding:3px 7px;flex:none;color:var(--vscode-descriptionForeground);');
  const title = el(doc,'span',truncate+'font-size:12px;flex:1;');
  const body = el(doc,'div','position:relative;flex:1;min-height:0;overflow:hidden;');
  const stage = createStage(body);
  function action(name,icon,fn) {
    const b = el(doc,'button',control);
    b.type = 'button'; b.title = name;
    b.className = 'codicon codicon-'+icon;
    b.setAttribute('aria-label',name); b.onclick = fn;
    return b;
  }
  let visible = false, item;
  const follow = action('恢复自动跟随','pin',() => {
    const s = chats.get(selected);
    if (s) { s.manual = undefined; notify(s.key); }
  });
  const reveal = action('打开原网页并交互','open-preview',() => item?.reveal?.());
  const close = action('关闭此网页','close',() => item?.close?.());
  bar.append(title,follow,reveal,close);
  root.append(bar,body);
  container.append(root);
  const render = changed => {
    if (!visible || (changed && changed !== selected)) return;
    const s = chats.get(selected);
    const all = s ? [...s.tabs.values(), ...s.media.values()] : [];
    item = s?.manual || s?.busy || (all.includes(s?.choice) ? s.choice : all.sort((a,b) => b.order-a.order)[0]);
    const page = item?.kind === 'page';
    bar.style.display = page || s?.manual ? 'flex' : 'none';
    follow.style.display = s?.manual ? '' : 'none';
    reveal.style.display = close.style.display = page ? '' : 'none';
    title.textContent = item?.title || '';
    stage.show(selected,item);
  };
  observers.add(render);
  return {setVisible(value) {
    visible = value;
    if (value) render(); else { stage.clear(); item = undefined; title.textContent = ''; }
  },dispose() {
    observers.delete(render);
    stage.clear();
    root.remove();
  }};
}
