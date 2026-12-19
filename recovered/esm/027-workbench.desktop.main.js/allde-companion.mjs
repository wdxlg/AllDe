// One store per workbench window. Only chat widgets can change the selected
// conversation. In particular, an async file read or background tool cannot.
import { getZoomFactor } from './module-0018.mjs';
import { BrowserOverlayManager } from './module-4054.mjs';
import { ocCreateInlineHtmlPreview, ocInjectHtmlBase } from './allde-file-preview.mjs';
import { asWebviewUri } from './module-1911.mjs';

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
  return {title:String(model?.title || host || '网页').slice(0,180),host,icon:model?.favicon ?? tab.input.favicon};
}
function refreshBusy(s) {
  // Concurrent subagents can have separate drivers in one conversation.
  s.busy = undefined;
  for (const tab of s.tabs.values()) {
    if (tab.caption && (!s.busy || tab.order > s.busy.order)) s.busy = tab;
  }
}
export function registerCompanionPage(key, input, close) {
  const s = state(key);
  const tab = {input,close,id:input.id,turns:new Set(),kind:'page',order:++sequence};
  s.tabs.set(tab.id,tab);
  s.history.set(tab.id,tab);
  const update = () => {
    if (!s.tabs.has(tab.id)) return;
    Object.assign(tab,pageInfo(tab));
    notify(key);
  };
  const listeners = [input.model.onDidChangeTitle(update), input.model.onDidChangeFavicon(update), input.model.onDidNavigate(update)];
  update();
  return {
    start(caption, requestId) {
      const turn = requestId || currentTurn(key);
      if (turn) { tab.turns.add(String(turn)); tab.rank = rememberTurn(s,String(turn)); }
      tab.activeTurn = String(turn ?? '');
      const token = ++sequence;
      tab.order = token;
      tab.caption = caption;
      s.busy = tab;
      s.choice = tab;
      notify(key);
      return () => {
        if (tab.order !== token) return;
        tab.caption = '';
        if (s.busy === tab) refreshBusy(s);
        update();
      };
    },
    dispose() {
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
  const uid = `${turn}:${id}`;
  const previous = s.media.get(uid);
  if (previous && previous.stamp === item.stamp) return;
  const medium = {...item,id:uid,order:++sequence,rank,turn};
  s.media.set(uid,medium);
  if (!s.choice || previous === s.choice || s.latest === turn || (!s.latest && rank >= (s.choice.rank ?? 0))) s.choice = medium;
  while (s.media.size > 48) s.media.delete(s.media.keys().next().value);
  notify(key);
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
    const kind = /^(html|htm|xhtml)$/.test(ext) ? 'html' : Object.hasOwn(imageTypes,ext) ? 'image' : '';
    if (!kind) continue;
    publish(key,content.requestId,String(file.uri),{
      kind,title,stamp:`${file.mtime}:${file.size}`,mime:'image/'+imageTypes[ext],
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
function favicon(doc, tab) {
  const wrap = el(doc,'span','display:grid;place-items:center;flex:none;width:16px;height:16px;border-radius:4px;overflow:hidden;background:var(--vscode-badge-background);color:var(--vscode-badge-foreground);font:600 11px system-ui;',tab.host?.replace(/^www\./,'').charAt(0).toUpperCase() || '↗');
  const src = String(tab.icon ?? '');
  // Use the favicon already fetched by the browser model, not a third-party site.
  if (/^data:image\//i.test(src) && src.length < 262144) {
    const img = el(doc,'img','width:16px;height:16px;object-fit:contain;');
    img.alt = '';
    img.onload = () => wrap.replaceChildren(img);
    img.src = src;
  }
  wrap.title = tab.title;
  return wrap;
}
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
    const arrow = el(doc,'span','font-size:12px;');
    arrow.className = 'codicon codicon-chevron-'+(expanded?'down':'right');
    const icons = el(doc,'span',line+'gap:3px;');
    for (const tab of tabs.slice(0,iconLimit)) icons.append(favicon(doc,tab));
    if (tabs.length > iconLimit) icons.append(el(doc,'span','font-size:11px;','+'+(tabs.length-iconLimit)));
    const active = tabs.some(t => !t.closed && t.activeTurn === turn && (t.caption || !element.isComplete));
    head.replaceChildren(icons,el(doc,'span',truncate+(active?'color:var(--vscode-foreground);':''),active?'AI 正在使用浏览器':'AI 使用了浏览器'),arrow);
    list.hidden = !expanded;
    list.replaceChildren();
    if (expanded) for (const tab of tabs) {
      const button = el(doc,'button',control+line+'width:100%;');
      button.type = 'button';
      button.title = tab.title+' · '+tab.host;
      button.disabled = !!tab.closed;
      const detail = tab.closed ? '已关闭' : (tab.activeTurn === turn && tab.caption) || tab.host;
      button.append(favicon(doc,tab),el(doc,'span',truncate+'flex:1;',tab.title),el(doc,'span',truncate+'max-width:38%;font-size:11px;',detail));
      button.onclick = e => {
        e.stopPropagation();
        select(key);
        s.choice = tab;
        notify(key);
        void open(companionViewId);
      };
      list.append(button);
    }
    if ((was || tabs.length) && !frame) frame = doc.defaultView.requestAnimationFrame(() => { frame=0; if(row.isConnected) height(); });
  };
  head.onclick = e => {
    e.stopPropagation();
    if (s.expanded.has(turn)) s.expanded.delete(turn); else s.expanded.add(turn);
    last = '';
    render(key);
  };
  // Image generators also return Markdown. Only use images already rendered
  // within this assistant message, never an upload or a guessed path.
  const parent = slot.parentElement;
  const onImage = event => {
    const image = event.target;
    if (tpl.currentElement !== element || image?.tagName !== 'IMG' || image.naturalWidth < 40 || image.naturalHeight < 40 || !image.closest('.rendered-markdown')) return;
    if (image.closest('.oc-turn-files,.oc-chat-artifacts,.chat-request-bubble,.oc-reply-browser-slot,.interactive-request')) return;
    const url = image.currentSrc || image.src;
    if (!/^(?:data:image\/|blob:|vscode-file:|vscode-remote-resource:|https?:)/i.test(url)) return;
    const id = image.getAttribute('data-href') || image.getAttribute('data-src') || url;
    publish(key,turn,id,{title:image.alt || '回复图片',kind:'image',stamp:url,src:url});
  };
  parent.addEventListener('load',onImage,true);
  const accept = node => {
    if (node.nodeType !== 1 || tpl.currentElement !== element || !parent.contains(node)) return;
    const receive = box => {
      const deliver = inlineOutputs.get(box);
      if (!deliver) return;
      inlineOutputs.delete(box);
      deliver({sessionResource:key, requestId:turn});
    };
    receive(node);
    node.querySelectorAll('.oc-activity-inline-visual').forEach(receive);
  };
  const additions = new MutationObserver(records => {
    if (rows.get(tpl) !== binding) return;
    for (const record of records) for (const node of record.addedNodes) {
      if (!row.contains(node)) accept(node);
    }
  });
  additions.observe(parent,{childList:true,subtree:true});
  queueMicrotask(() => {
    if (rows.get(tpl) !== binding) return;
    accept(parent);
    for (const image of parent.querySelectorAll('.rendered-markdown img')) if (image.complete) onImage({target:image});
  });
  const binding = {key,element,render,dispose() {
    if (rows.get(tpl) !== binding) return;
    additions.disconnect();
    observers.delete(render);
    parent.removeEventListener('load',onImage,true);
    doc.defaultView.cancelAnimationFrame(frame);
    rows.delete(tpl);
    row.remove();
  }};
  rows.set(tpl,binding);
  tpl.elementDisposables.add(binding);
  observers.add(render);
  render(key);
}

// A real BrowserView has one native surface. Do not move it into an editor
// or create a second, unrelated navigation when the user changes tabs.
export function mountCompanionPane(container) {
  const doc = container.ownerDocument, win = doc.defaultView;
  const root = el(doc,'div','display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden;');
  const bar = el(doc,'div',line+'padding:5px 8px;border-bottom:1px solid var(--vscode-panel-border);');
  const picker = el(doc,'select',truncate+'flex:1;padding:4px;background:var(--vscode-dropdown-background);color:var(--vscode-dropdown-foreground);border:1px solid var(--vscode-dropdown-border,transparent);');
  picker.setAttribute('aria-label','当前对话的网页与产物');
  const status = el(doc,'span',truncate+'font-size:11px;color:var(--vscode-descriptionForeground);');
  const close = el(doc,'button',control+'font-size:16px;','×');
  close.title = '关闭此网页';
  close.setAttribute('aria-label',close.title);
  const body = el(doc,'div','position:relative;flex:1;min-height:0;overflow:hidden;display:grid;place-items:center;grid-template:100% / 100%;');
  bar.append(picker,status,close);
  root.append(bar,body);
  container.append(root);
  let visible = false, item, generation = 0, blob, currentKey, frame, bounds, htmlPreview;
  let overlays;
  const hide = page => {
    const model = page?.input?.model;
    if (model) void model.setVisible(false).catch(() => {});
  };
  const clear = () => {
    generation++;
    win.cancelAnimationFrame(frame);
    if (item?.kind === 'page') hide(item);
    htmlPreview?.dispose();
    htmlPreview = undefined;
    if (blob) URL.revokeObjectURL(blob);
    blob = bounds = item = undefined;
    body.replaceChildren();
  };
  const place = () => {
    if (!visible || item?.kind !== 'page') return;
    const model = item.input.model;
    if (!model) return;
    const rect = body.getBoundingClientRect();
    overlays ??= new BrowserOverlayManager(win);
    const cover = overlays.getOverlappingOverlays(body);
    const show = rect.width > 0 && rect.height > 0 && root.isConnected && !doc.hidden && !(cover?.length || cover?.size);
    const scale = getZoomFactor(win);
    const next = show ? [rect.x,rect.y,rect.width,rect.height,scale].join(':') : 'off';
    if (bounds !== next) {
      bounds = next;
      if (!show) hide(item);
      else {
        const token = generation;
        void model.layout({windowId:win.vscodeWindowId,x:rect.x,y:rect.y,width:rect.width,height:rect.height,zoomFactor:scale,cornerRadius:0}).then(() => {
          if (token === generation && bounds === next && !model.visible) return model.setVisible(true);
        }).catch(() => { if (token === generation) status.textContent = '页面不可用'; });
      }
    }
    frame = win.requestAnimationFrame(place);
  };
  const preview = async (medium,token) => {
    try {
      // Reuse the chat's isolated HTML renderer so relative assets and layout
      // work without injecting generated markup into the workbench document.
      if (medium.webviews) {
        const dir = medium.uri.with({path:medium.uri.path.slice(0,medium.uri.path.lastIndexOf('/')+1) || '/',query:'',fragment:''});
        const stage = el(doc,'div','position:relative;width:100%;height:100%;overflow:hidden;');
        const placeholder = el(doc,'div','position:absolute;inset:0;align-items:center;justify-content:center;');
        stage.append(placeholder);
        body.replaceChildren(stage);
        htmlPreview = ocCreateInlineHtmlPreview({
          stage,placeholder,
          read:async () => ({html:ocInjectHtmlBase(new TextDecoder().decode(await medium.load()),asWebviewUri(dir).toString(true))}),
          create:() => medium.webviews.createWebviewElement({
            title:medium.title,providedViewType:'allde.companion.html',
            options:{purpose:'chatOutputItem',enableFindWidget:false,tryRestoreScrollPosition:false},
            contentOptions:{allowScripts:true,allowForms:false,localResourceRoots:[dir]},extension:undefined
          })
        });
        await htmlPreview.reload();
        return;
      }
      const data = medium.src ? undefined : await medium.load();
      if (generation !== token) return;
      const html = medium.kind === 'html';
      const view = el(doc,html?'iframe':'img','border:none;width:100%;height:100%;object-fit:contain;');
      if (html) {
        view.title = medium.title;
        view.setAttribute('sandbox','');
        view.referrerPolicy = 'no-referrer';
        view.style.backgroundColor = 'white';
      } else view.alt = medium.title;
      const policy = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">`;
      view.referrerPolicy = 'no-referrer';
      if (!medium.src) blob = URL.createObjectURL(new Blob(html ? [policy,data] : [data], {type:html?'text/html':medium.mime}));
      view.src = medium.src || blob;
      view.onerror = () => { if (generation === token) body.textContent = '无法预览此内容'; };
      body.replaceChildren(view);
    } catch { if (generation === token) body.textContent = '无法读取该产物'; }
  };
  const render = changed => {
    if (!visible || (changed && changed !== selected)) return;
    const s = chats.get(selected);
    const all = s ? [...s.tabs.values(), ...s.media.values()] : [];
    const next = s?.busy || (all.includes(s?.choice) ? s.choice : all.sort((a,b) => b.order-a.order)[0]);
    bar.style.display = next ? 'flex' : 'none';
    picker.replaceChildren(...all.map(entry => {
      const option = el(doc,'option','',entry.title);
      option.value = String(entry.order);
      option.selected = entry === next;
      return option;
    }));
    picker.disabled = !!s?.busy;
    status.textContent = next?.caption || (next?.kind === 'page' ? next.host : next?.kind === 'html' ? 'HTML' : '图片');
    close.hidden = next?.kind !== 'page';
    if (item === next && currentKey === selected) return;
    clear();
    currentKey = selected;
    item = next;
    if (item?.kind === 'page') place();
    else if (item) void preview(item,generation);
  };
  picker.onchange = () => {
    const s = chats.get(selected);
    if (!s || s.busy) return;
    s.choice = [...s.tabs.values(), ...s.media.values()].find(x => String(x.order) === picker.value);
    render();
  };
  close.onclick = () => item?.close?.();
  observers.add(render);
  return {setVisible(value) {
    visible = value;
    if (value) render(); else { clear(); picker.replaceChildren(); }
  },dispose() {
    observers.delete(render);
    clear();
    overlays?.dispose();
    root.remove();
  }};
}
