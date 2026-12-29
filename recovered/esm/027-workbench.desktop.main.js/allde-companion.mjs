// One store per workbench window. Only chat widgets can change the selected
// conversation. In particular, an async file read or background tool cannot.
import { makeSurface } from './companion-surface.mjs';
import { createStage } from './companion-previews.mjs';
import { createCompanionBar } from './companion-live.mjs';
import { bindOutputs, browserGroup, mediaKey, selectPreview } from './companion-content.mjs';
import { IEditorService } from './module-0934.mjs';
import { IEditorGroupsService } from './module-0933.mjs';
import { IBrowserViewWorkbenchService } from './module-1243.mjs';
import { BrowserEditorInput } from './module-1490.mjs';
export { markPreviewResource } from './companion-content.mjs';

export const companionViewId = 'allde.companion.view';
const chats = new Map();
const widgets = new Set();
const rows = new WeakMap();
const observers = new Set();
const iconLimit = 4;
const hostIcons = new Map();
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
  // The companion can be a sibling tab of Chat. Hiding Chat to look at
  // the companion should not lose the conversation just selected.
  const visible = [...widgets].filter(w => w.visible && w.root.isConnected && w.root.getClientRects().length);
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
function rememberHostIcon(host, icon) {
  if (!host || !icon) return;
  hostIcons.delete(host);
  hostIcons.set(host, icon);
  if (hostIcons.size > 256) hostIcons.delete(hostIcons.keys().next().value);
}
function pageInfo(tab) {
  const model = tab.input.model;
  let parsedHost = '';
  try { parsedHost = new URL(model?.url || tab.input.url).host; } catch {}
  const host = parsedHost || tab.host || '';
  const rawIcon = String(model?.favicon || tab.input.favicon || '');
  const fresh = /^data:image\//i.test(rawIcon) && rawIcon.length < 524288;
  if (fresh && host) rememberHostIcon(host, rawIcon);
  const cached = host ? hostIcons.get(host) : undefined;
  const keepCurrent = !parsedHost || host === tab.host || !!model?.loading || !!tab.working;
  return {
    title: String(model?.title || host || tab.title || '网页').slice(0, 180),
    host,
    icon: fresh ? rawIcon : cached || (keepCurrent ? tab.icon : undefined)
  };
}
function isDevicePage(item) {
  return Boolean(item?.input?.arenaDevice || item?.input?.model?.isArenaDevice);
}
const previewCategoryOrder = [
  { id: 'browser', label: '浏览器' },
  { id: 'device', label: '模拟器' },
  { id: 'html', label: 'HTML 页面' },
  { id: 'image', label: '图片' },
  { id: 'video', label: '视频' },
  { id: 'audio', label: '音频' },
  { id: 'text', label: '文本与代码' }
];
function previewCategoryOf(item) {
  if (!item) return 'text';
  if (item.kind === 'page') return isDevicePage(item) ? 'device' : 'browser';
  if (item.kind === 'html' || item.kind === 'image' || item.kind === 'video' || item.kind === 'audio' || item.kind === 'text') return item.kind;
  return 'text';
}
function isItemAlive(item) {
  if (!item || item.closed) return false;
  if (item.kind === 'page' && item.input?.isDisposed?.()) return false;
  return true;
}
function refreshBusy(s) {
  // Concurrent subagents can have separate drivers in one conversation.
  s.busy = undefined;
  for (const tab of s.tabs.values()) {
    if (tab.working && (!s.busy || tab.order > s.busy.order)) s.busy = tab;
  }
}
export function registerCompanionPage(key, input, close, io) {
  const s = state(key);
  const surface = makeSurface(io,input.model);
  // Only actors actually dispatched to this exact page count. Other tabs,
  // chats and members merely present on the team must not affect this label.
  const operators = new Map();
  const tab = {input,close,surface,editors:io.editors,reveal:io.reveal,touch:io.touch,idleMinutes:io.idleMinutes,interact:io.interact,id:input.id,turns:new Set(),kind:'page',order:++sequence};
  s.tabs.set(tab.id,tab);
  s.history.set(tab.id,tab);
  const update = () => {
    if (!s.tabs.has(tab.id)) return;
    Object.assign(tab,pageInfo(tab));
    notify(key);
  };
  const listeners = [input.model.onDidChangeTitle(update), input.model.onDidChangeFavicon(update),
    input.model.onDidChangeLoadingState?.(update), input.model.onDidChangeZoom?.(update),
    input.model.onDidChangeVisibility?.(() => surface.viewportChanged()),
    input.model.onDidNavigate(() => { surface.refresh(true); update(); })].filter(Boolean);
  update();
  return {
    refresh() { if (s.tabs.get(tab.id) === tab) surface.refresh(); },
    updateIdleHint() { if (s.tabs.get(tab.id) === tab) notify(key); },
    get mounted() { return !!tab.live; },
    describe(text,operator) {
      if (!operator?.team || !operator.id || typeof operator.name !== 'string') return text;
      const name = operator.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,40);
      if (!name) return text;
      const now = Date.now();
      for (const [id,participant] of operators) {
        if (participant.team !== operator.team || now - participant.time > 120000) operators.delete(id);
      }
      operators.set(operator.id,{team:operator.team,time:now});
      return text && operators.size > 1 ? `${name} · ${text}` : text;
    },
    indicate(caption,facts,action) { surface.indicate(caption,facts,action); },
    start(caption, requestId, action) {
      const turn = requestId || currentTurn(key);
      if (turn) { tab.turns.add(String(turn)); tab.rank = rememberTurn(s,String(turn)); }
      tab.activeTurn = String(turn ?? '');
      const token = ++sequence;
      tab.order = token;
      tab.working = true;
      tab.caption = action === 'open' ? '' : caption;
      s.busy = tab;
      s.choice = tab;
      // Only a new operation takes over. Metadata, animation frames and the
      // completion of an operation already in flight never undo a user click.
      s.manual = undefined;
      surface.indicate(tab.caption,null,action);
      notify(key);
      return () => {
        if (tab.order !== token) return;
        tab.working = false;
        tab.caption = '';
        surface.refresh();
        if (s.busy === tab) refreshBusy(s);
        update();
      };
    },
    dispose() {
      tab.closed = true;
      operators.clear();
      tab.live?.dispose();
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
  const newest = currentTurn(key) || s.latest;
  const current = newest ? String(newest) === turn : rank >= (s.choice?.rank ?? 0);
  if (!s.choice || previous === s.choice || current) s.choice = medium;
  // A remounted history row or a richer representation of the same output
  // isn't a new delivery. A new file revision in the current turn is.
  if (current && (!previous || (previous.uri && medium.uri && previous.stamp !== medium.stamp))) s.manual = undefined;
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
const noisyCompanionPath = /(?:^|[\\/])(?:node_modules|\.git|\.opencode-project|\.allde|allde\.next|\.next|generated|dist|out|bin|obj|target|__pycache__|\.venv|\.hark-tmp|\.edit-locks|\.build-lock|\.update-stage|\.update-backup|Unselected files|reports[\\/]build|collab-team[\\/]avatars-md|\.pack-[^\\/]+)(?:[\\/]|$)|\.(?:bak|tmp|lock)(?:-[A-Za-z0-9_-]+)?$/i;
export function publishCompanionFiles(content, artifacts, read, webviews) {
  const key = String(content?.sessionResource ?? '');
  if (!key || !content.requestId) return;
  for (const file of artifacts ?? []) {
    if (!file?.uri || file.unavailable) continue;
    const rawPath = String(file.uri.fsPath || file.uri.path || '');
    if (/[\\/]collab-team[\\/]avatars-md[\\/]/i.test(rawPath)) continue;
    if (file.presented !== true && noisyCompanionPath.test(rawPath)) continue;
    const title = String(file.name || file.uri.path?.split('/').pop() || '');
    const ext = String(file.uri.path ?? title).split('.').pop().toLowerCase();
    const kind = /^(html|htm|xhtml)$/.test(ext) ? 'html' : Object.hasOwn(imageTypes,ext) ? 'image' :
      /^(mp4|webm|mov|m4v)$/.test(ext) ? 'video' : /^(mp3|wav|ogg|m4a|flac)$/.test(ext) ? 'audio' :
      /^(md|markdown|txt|css|scss|less|json|jsonc|js|mjs|cjs|ts|tsx|jsx|yaml|yml|toml|ini|cfg|conf|csv|tsv|xml|py|cs|java|go|rs|c|h|cpp|hpp|sh|ps1|bat|cmd|sql|vue|svelte|rb|php|kt|swift|dart|log|env|gitignore)$/.test(ext) ? 'text' : '';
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
  const row = el(doc,'div','width:100%;max-width:100%;min-width:0;box-sizing:border-box;color:var(--vscode-descriptionForeground);font-size:12px;');
  row.className = 'oc-reply-browser-slot';
  row.hidden = true;
  const head = el(doc,'button',line+control+'width:100%;min-height:26px;');
  const list = el(doc,'div','min-width:0;box-sizing:border-box;margin:4px 0 8px;padding:0 4px;');
  head.type = 'button';
  row.append(head,list);
  slot.after(row);
  let last = '', frame = 0;
  const pick = (item,node) => {
    if (item?.kind === 'page') item.touch?.();
    return selectPreview(s,item,node,open,select,notify,companionViewId);
  };
  const group = browserGroup(head,list,iconLimit,pick);
  // Column count can change without another chat event. Remeasure the virtual row.
  let measured = -1;
  const remeasure = () => {
    if (frame) return;
    frame = doc.defaultView.requestAnimationFrame(() => {
      frame = 0;
      if (row.isConnected && tpl.currentElement === element && measured !== row.offsetHeight) {
        measured = row.offsetHeight;
        height();
      }
    });
  };
  const resize = new doc.defaultView.ResizeObserver(remeasure);
  let resizeObserved = false;
  const render = changed => {
    if (changed && key !== changed) return;
    const tabs = [...s.history.values()].filter(t => t.turns.has(turn));
    const expanded = s.expanded.has(turn);
    const signature = JSON.stringify([expanded,element.isComplete,...tabs.map(t => [t.id,t.title,t.host,t.icon,t.caption,t.closed,t.working,t.activeTurn])]);
    if (last === signature) return;
    last = signature;
    const was = !row.hidden;
    const nextHidden = !tabs.length;
    row.hidden = nextHidden;
    if (!nextHidden && !resizeObserved) { resize.observe(row); resizeObserved = true; }
    else if (nextHidden && resizeObserved) { resize.unobserve(row); resizeObserved = false; }
    head.setAttribute('aria-expanded',String(expanded));
    const active = tabs.some(t => !t.closed && t.activeTurn === turn && (t.working || !element.isComplete));
    group.update(tabs,expanded,active,turn);
    if (was || tabs.length) remeasure();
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
    resize.disconnect();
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

// Manual selection is immediate and scoped to this chat, never a persistent pin.
export function mountCompanionPane(container, instantiationService) {
  const doc = container.ownerDocument;
  const root = el(doc,'div','display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden;isolation:isolate;');
  let browserViewService, editorService, editorGroupsService;
  try {
    instantiationService?.invokeFunction(accessor => {
      browserViewService = accessor.get(IBrowserViewWorkbenchService);
      editorService = accessor.get(IEditorService);
      editorGroupsService = accessor.get(IEditorGroupsService);
    });
  } catch {}
  const externalPages = new Map();
  const externalSubs = new Map();
  let globalManual;
  let visible = false;
  let disposed = false;

  function syncExternalBrowser(input) {
    if (!input || input.isDisposed?.()) return undefined;
    const id = input.id;
    if (!id) return undefined;
    let tab = externalPages.get(id);
    if (!tab) {
      tab = {
        id,
        kind: 'page',
        input,
        editors: editorService,
        external: true,
        order: ++sequence,
        reveal: () => editorService?.openEditor?.(input, { pinned: true, revealIfOpened: true }),
        close: () => { try { input.dispose(true); } catch {} },
        ensureReady: async () => {
          if (!input.model && typeof input.resolve === 'function') {
            try { await input.resolve(); } catch {}
          }
        }
      };
      externalPages.set(id, tab);
      const subs = [
        input.onDidChangeLabel?.(() => {
          if (externalPages.get(id) === tab) {
            Object.assign(tab, pageInfo(tab));
            render();
          }
        }),
        input.onDidResolveModel?.(() => {
          if (externalPages.get(id) === tab) {
            Object.assign(tab, pageInfo(tab));
            render();
          }
        }),
        input.onWillDispose?.(() => {
          tab.closed = true;
          const list = externalSubs.get(id);
          if (list) { list.forEach(d => d.dispose?.()); externalSubs.delete(id); }
          if (externalPages.get(id) === tab) externalPages.delete(id);
          if (globalManual === tab) globalManual = undefined;
          for (const chatState of chats.values()) {
            if (chatState.manual === tab) chatState.manual = undefined;
          }
          render();
        })
      ].filter(Boolean);
      externalSubs.set(id, subs);
    }
    Object.assign(tab, pageInfo(tab));
    if (!tab.title || tab.title === '网页') {
      const fallbackName = typeof input.getName === 'function' ? input.getName() : '';
      if (fallbackName) tab.title = String(fallbackName).slice(0, 180);
    }
    return tab;
  }

  function collectKnownBrowserInputs() {
    const found = new Map();
    try {
      const known = browserViewService?.getKnownBrowserViews?.();
      if (known) {
        for (const input of known.values()) {
          if (input && !input.isDisposed?.() && input.id) found.set(input.id, input);
        }
      }
    } catch {}
    try {
      const groups = editorGroupsService?.getGroups?.() || [];
      for (const group of groups) {
        for (const editor of group.editors || []) {
          if (editor instanceof BrowserEditorInput && !editor.isDisposed?.() && editor.id && !found.has(editor.id)) {
            found.set(editor.id, editor);
          }
        }
      }
    } catch {}
    for (const [id, tab] of [...externalPages.entries()]) {
      if (!found.has(id) || tab.input?.isDisposed?.()) {
        tab.closed = true;
        const list = externalSubs.get(id);
        if (list) { list.forEach(d => d.dispose?.()); externalSubs.delete(id); }
        externalPages.delete(id);
      }
    }
    return [...found.values()];
  }

  function collectGroups(currentChatState) {
    const buckets = new Map(previewCategoryOrder.map(c => [c.id, []]));
    const seenPageIds = new Set();
    const seenMediaKeys = new Set();
    const visibleEditors = editorService?.visibleEditors || [];

    const pushPage = (tab, isCurrentChat) => {
      if (!isItemAlive(tab) || !tab.id || seenPageIds.has(tab.id)) return;
      seenPageIds.add(tab.id);
      Object.assign(tab, pageInfo(tab));
      const cat = previewCategoryOf(tab);
      const inEditor = Boolean(tab.input && visibleEditors.includes(tab.input));
      const subParts = [];
      if (tab.working && tab.caption) subParts.push(tab.caption);
      if (tab.host) subParts.push(tab.host);
      if (inEditor) subParts.push('主编辑区');
      else if (!isCurrentChat && !tab.external) subParts.push('其他对话');
      buckets.get(cat)?.push({
        item: tab,
        title: tab.title || tab.host || (cat === 'device' ? '模拟器' : '网页'),
        subtitle: subParts.join(' · '),
        icon: tab.icon,
        order: tab.order || 0,
        priority: isCurrentChat ? 2 : tab.external ? 1 : 0
      });
    };

    if (currentChatState) {
      for (const tab of currentChatState.tabs.values()) pushPage(tab, true);
    }
    for (const [chatKey, chatState] of chats.entries()) {
      if (chatKey === selected) continue;
      for (const tab of chatState.tabs.values()) pushPage(tab, false);
    }
    for (const input of collectKnownBrowserInputs()) {
      if (seenPageIds.has(input.id)) continue;
      const wrapped = syncExternalBrowser(input);
      if (wrapped) pushPage(wrapped, false);
    }

    const pushMedia = (medium, isCurrentChat) => {
      if (!isItemAlive(medium)) return;
      const dedupeKey = medium.uri ? `uri:${mediaKey(medium.uri)}` : medium.src ? `src:${medium.src}` : `id:${medium.id}`;
      if (seenMediaKeys.has(dedupeKey)) return;
      seenMediaKeys.add(dedupeKey);
      const cat = previewCategoryOf(medium);
      let subtitle = '';
      if (medium.uri?.path) {
        const parts = String(medium.uri.path).split('/').filter(Boolean);
        if (parts.length > 1) subtitle = parts.slice(-2, -1)[0] || '';
      }
      if (!isCurrentChat) subtitle = subtitle ? `${subtitle} · 其他对话` : '其他对话';
      buckets.get(cat)?.push({
        item: medium,
        title: medium.title || '预览内容',
        subtitle,
        icon: undefined,
        order: medium.order || 0,
        priority: isCurrentChat ? 1 : 0
      });
    };

    if (currentChatState) {
      const currentMedia = [...currentChatState.media.values()].sort((a, b) => b.order - a.order);
      for (const m of currentMedia) pushMedia(m, true);
    }
    for (const [chatKey, chatState] of chats.entries()) {
      if (chatKey === selected) continue;
      const otherMedia = [...chatState.media.values()].sort((a, b) => b.order - a.order);
      for (const m of otherMedia) pushMedia(m, false);
    }

    const groups = [];
    for (const cat of previewCategoryOrder) {
      const list = buckets.get(cat.id);
      if (!list?.length) continue;
      list.sort((a, b) => b.priority - a.priority || b.order - a.order);
      groups.push({ id: cat.id, label: cat.label, items: list });
    }
    return groups;
  }

  function chooseItem(chosen) {
    if (!isItemAlive(chosen)) return;
    if (chosen.kind === 'page') {
      chosen.touch?.();
      if (!chosen.input?.model && typeof chosen.ensureReady === 'function') {
        void chosen.ensureReady().then(() => { if (!disposed) render(); });
      }
    }
    const s = chats.get(selected);
    if (s) {
      s.manual = chosen;
      globalManual = undefined;
    } else {
      globalManual = chosen;
    }
    render();
  }

  const bar = createCompanionBar(root, {
    onSelect: chooseItem,
    onOpenMenu: () => collectGroups(chats.get(selected))
  });
  const body = el(doc,'div','position:relative;flex:1;min-height:0;min-width:0;overflow:hidden;');
  const stage = createStage(body);
  root.append(body);
  container.append(root);
  const render = changed => {
    if (disposed || !visible) return;
    const s = chats.get(selected);
    if (s?.manual && !isItemAlive(s.manual)) s.manual = undefined;
    if (globalManual && !isItemAlive(globalManual)) globalManual = undefined;
    const groups = collectGroups(s);
    const all = s ? [...s.tabs.values(), ...s.media.values()] : [];
    const allOptions = groups.flatMap(g => g.items.map(x => x.item));
    let item = s?.manual || (!s?.busy && globalManual) || s?.busy || (all.includes(s?.choice) ? s.choice : all.sort((a,b) => b.order-a.order)[0]);
    if (!isItemAlive(item)) item = allOptions[0];
    if (item?.kind === 'page' && !item.input?.model && typeof item.ensureReady === 'function') {
      void item.ensureReady().then(() => { if (!disposed) render(); });
    }
    bar.update(item, groups);
    stage.show(selected,item);
  };
  observers.add(render);
  const serviceSubs = [
    browserViewService?.onDidChangeBrowserViews?.(() => render()),
    editorService?.onDidEditorsChange?.(() => render()),
    editorService?.onDidVisibleEditorsChange?.(() => render())
  ].filter(Boolean);
  return {setVisible(value) {
    visible = value;
    if (value) render(); else { stage.clear(); bar.update(undefined, []); }
  },dispose() {
    disposed = true;
    observers.delete(render);
    serviceSubs.forEach(sub => sub.dispose?.());
    for (const list of externalSubs.values()) list.forEach(d => d.dispose?.());
    externalSubs.clear();
    externalPages.clear();
    stage.clear();
    bar.update(undefined, []);
    bar.dispose?.();
    root.remove();
  }};
}
