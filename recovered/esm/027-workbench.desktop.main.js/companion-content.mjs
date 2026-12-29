import { attachSurface } from './companion-surface.mjs';

// Private DOM metadata. Reply text must never be able to request an arbitrary
// local file. An element can only select a previously delivered resource or a
// media URL that has actually rendered in this reply.
const targets = new WeakMap();
const matches = '.oc-preview-target,.rendered-markdown img,.rendered-markdown video,.rendered-markdown audio';
const excluded = '.interactive-request,.chat-request-bubble,.oc-reply-browser-slot,.oc-inline-domain-chip';
export function mediaKey(uri) {
  const raw = String(uri ?? '');
  try {
    const u = new URL(raw);
    if (u.protocol === 'file:' || u.protocol === 'vscode-file:') {
      const host = u.hostname === 'vscode-app' ? '' : u.hostname;
      return 'file://'+host+decodeURIComponent(u.pathname).replaceAll('\\','/').toLowerCase();
    }
  } catch {}
  return raw;
}

export function markPreviewResource(node, uri, direct) {
  targets.set(node,{ids:(Array.isArray(uri) ? uri : [uri]).map(mediaKey),direct});
  node.classList.add('oc-preview-target');
  if (direct) node.classList.add('oc-direct-preview');
}

export function selectPreview(s, item, node, open, select, notify, viewId) {
  if (!item || item.closed) return;
  s.manual = item;
  select(s.key);
  notify(s.key);
  if (!node.ownerDocument.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    node.animate?.([{opacity:.76,transform:'scale(.986)'},{opacity:1,transform:'scale(1)'}],{duration:145,easing:'ease-out'});
  }
  void open(viewId);
}

export function bindOutputs(parent, s, turn, {pick, height, alive, publish, inlineOutputs}) {
  const doc = parent.ownerDocument, win = doc.defaultView;
  let frame = 0, dirty = false;
  const resize = new win.ResizeObserver(() => schedule(true));
  function resolve(target) {
    const hit = target.closest?.(matches);
    if (!hit || !parent.contains(hit) || hit.closest(excluded)) return;
    const owner = hit.closest('.oc-preview-target') || hit;
    const meta = targets.get(owner);
    const media = target.closest('img,video,audio') || hit.querySelector('img,video,audio');
    const index = meta?.ids.length > 1 ? [...owner.querySelectorAll('img,video,audio')].indexOf(media) : 0;
    const direct = meta?.direct ?? !owner.closest('.oc-turn-files,.oc-chat-artifacts');
    const src = media?.currentSrc || media?.src;
    const key = meta?.ids[index] || mediaKey(media?.dataset.href || media?.dataset.src || src);
    if (!key) return;
    let item = s.media.get(`${turn}:${key}`);
    if (direct && media && !item && /^(?:data:image\/|blob:|vscode-file:|vscode-remote-resource:|https?:)/i.test(src)) {
      if (media.tagName === 'IMG' && (!media.complete || Math.min(media.naturalWidth,media.naturalHeight) < 32)) return;
      const kind = media.tagName === 'IMG' ? 'image' : media.tagName.toLowerCase();
      const payload = {kind,src,stamp:src,title:media.alt || media.title || '回复预览'};
      item = publish(s.key,turn,key,payload);
    }
    if (item) return {owner,item,direct,key};
  }

  // Inline results and footer cards are separate click targets, even for the same file.
  function registerMedia() {
    for (const media of parent.querySelectorAll('.rendered-markdown :is(img,video,audio),.chat-generated-image-result img,.oc-inline-img-thumb img')) {
      if (media.closest('.oc-turn-files,.oc-chat-artifacts')) continue;
      if (!(media.offsetWidth > 0 || media.offsetHeight > 0)) continue;
      const found = resolve(media);
      if (!found?.direct) continue;
      media.style.cursor = 'pointer';
    }
  }
  function schedule(measure) {
    if (!alive()) return;
    dirty ||= measure;
    if (!frame) frame = win.requestAnimationFrame(() => {
      frame = 0;
      if (!alive() || !parent.isConnected) return;
      registerMedia();
      if (dirty && (parent.offsetWidth > 0 || parent.offsetHeight > 0)) { dirty = false; height(); }
    });
  }
  function choose(event) {
    if (!alive() || event.button > 1 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const target = event.target;
    if (target.closest?.('.oc-media-hover-actions,.oc-art-html-actions,.oc-inline-live-actions,input,select,textarea')) return;
    const result = resolve(target);
    if (!result || (!result.direct && event.button === 0)) return;
    const button = target.closest('button');
    if (button && button !== result.owner && !button.matches('.oc-preview-cover') && !button.closest('.chat-generated-image-result')) return;
    if (event.type === 'mousedown' && event.button !== 1) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (event.type !== 'mousedown') pick(result.item,result.owner);
  }
  const receive = box => inlineOutputs.get(box)?.({sessionResource:s.key,requestId:turn});
  const tracked = '.oc-turn-files,.oc-chat-artifacts-list,.oc-reply-browser-slot,.oc-activity-inline-visual,.chat-generated-image-result';
  function accept(node) {
    if (node.nodeType !== 1 || !parent.contains(node)) return;
    if (node.matches(tracked)) resize.observe(node);
    node.querySelectorAll(tracked).forEach(n => resize.observe(n));
    receive(node);
    node.querySelectorAll('.oc-activity-inline-visual').forEach(receive);
    // Iframe click events do not bubble into a chat row. Select on the direct
    // card and leave the full-size isolated HTML in the pane interactive.
    for (const stage of node.querySelectorAll('.oc-inline-live-html.oc-direct-preview .oc-inline-live-stage')) {
      if (stage.querySelector('.oc-preview-cover')) continue;
      const cover = doc.createElement('button');
      cover.type = 'button'; cover.className = 'oc-preview-cover'; cover.title = '在辅助侧栏中交互';
      cover.style.cssText = 'position:absolute;inset:0;z-index:2;border:0;background:transparent;cursor:pointer;';
      stage.append(cover);
    }
  }
  const relevantSel = 'img,video,audio,.oc-preview-target,.oc-turn-files,.oc-chat-artifacts-list,.oc-activity-inline-visual,.chat-generated-image-result,.oc-inline-live-html';
  const hasRelevantNode = (n) => n && n.nodeType === 1 && (n.matches(relevantSel) || Boolean(n.querySelector(relevantSel)));
  const observer = new win.MutationObserver(records => {
    if (!alive()) return;
    let relevant = false;
    for (const change of records) {
      if (change.target.closest?.('.oc-reply-browser-slot')) continue;
      for (const n of change.addedNodes) {
        if (n.nodeType !== 1) continue;
        accept(n);
        if (!relevant && hasRelevantNode(n)) relevant = true;
      }
      for (const n of change.removedNodes) {
        if (n.nodeType !== 1) continue;
        resize.unobserve(n);
        n.querySelectorAll(tracked).forEach(el => resize.unobserve(el));
        if (!relevant && hasRelevantNode(n)) relevant = true;
      }
    }
    if (relevant) schedule(false);
  });
  const loaded = e => { if (e.target?.matches?.('img,video,audio') && !e.target.closest(excluded)) schedule(true); };
  const mediaEvents = ['load','loadedmetadata','error'], clicks = ['mousedown','auxclick','click'];
  observer.observe(parent,{subtree:true,childList:true});
  for (const type of mediaEvents) parent.addEventListener(type,loaded,true);
  for (const type of clicks) parent.addEventListener(type,choose,true);
  queueMicrotask(() => { if (alive()) { accept(parent); schedule(true); } });
  return () => {
    resize.disconnect(); observer.disconnect(); win.cancelAnimationFrame(frame);
    for (const type of mediaEvents) parent.removeEventListener(type,loaded,true);
    for (const type of clicks) parent.removeEventListener(type,choose,true);
  };
}

// Keep the decoded favicon in its own slot. Changing state/expansion does not
// replace the header, and a missing icon never becomes a letter or a globe.
const verifiedIcons = new Set();
function icon(slot,tab) {
  slot.title = tab.title;
  slot.site = tab.host;
  if (!tab.icon) { slot.replaceChildren(); slot.srcKey = undefined; return; }
  if (slot.srcKey === tab.icon && slot.firstElementChild) return;
  const src = slot.srcKey = tab.icon;
  const img = slot.ownerDocument.createElement('img');
  img.width = img.height = 16; img.alt = ''; img.style.objectFit = 'contain'; img.decoding = 'sync';
  img.onload = () => {
    if (verifiedIcons.size > 256) verifiedIcons.delete(verifiedIcons.values().next().value);
    verifiedIcons.add(src);
    if (slot.srcKey === src && img.parentNode !== slot) slot.replaceChildren(img);
  };
  img.onerror = () => {
    verifiedIcons.delete(src);
    if (slot.srcKey === src) { slot.srcKey = undefined; if (img.parentNode === slot) slot.replaceChildren(); }
  };
  img.src = src;
  if (verifiedIcons.has(src) || (img.complete && img.naturalWidth > 0)) {
    verifiedIcons.add(src);
    slot.replaceChildren(img);
  }
}

export function browserGroup(head,list,limit,pick) {
  const doc = head.ownerDocument;
  list.className = 'oc-browser-grid';
  // Wrap cards at their actual frame widths. A narrow sidebar capture should
  // not reserve a desktop-sized grid cell or stretch to fill a row by itself.
  list.style.flexWrap = 'wrap';
  list.style.gap = '10px';
  list.style.alignItems = 'start';
  function make(tag,css) { const n = doc.createElement(tag); n.style.cssText = css; return n; }
  const row = 'display:flex;align-items:center;gap:6px;min-width:0;';
  const trim = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;';
  const slot = () => make('span','display:inline-flex;flex:none;align-items:center;');
  const icons = make('span',row+'gap:3px;'), more = make('span','font-size:11px;');
  const text = make('span',trim), arrow = make('span','font-size:12px;');
  arrow.style.cssText = 'display:inline-block;width:5px;height:5px;border-right:1.4px solid currentColor;border-bottom:1.4px solid currentColor;margin:0 4px;flex:none;';
  if (!doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches) arrow.style.transition = 'transform 145ms ease-out';
  head.append(icons,more,text,arrow);
  const entries = new Map();
  function makeEntry(tab) {
    const button = make('button','font:inherit;color:inherit;display:block;height:auto;box-sizing:border-box;padding:0;overflow:hidden;border:1px solid var(--vscode-widget-border,var(--vscode-panel-border));border-radius:9px;background:var(--vscode-editor-background);flex:0 0 auto;width:320px;max-width:100%;min-width:0;margin:0;text-align:left;cursor:pointer;');
    const meta = make('span',row+'height:30px;padding:0 9px;background:color-mix(in srgb,var(--vscode-foreground) 4%,transparent);');
    const logo = slot(), title = make('span',trim+'flex:1;'), detail = make('span',trim+'max-width:38%;font-size:11px;');
    button.type = 'button';
    meta.append(logo,title,detail); button.append(meta);
    let stop, portrait = false;
    const fitDetail = () => { detail.hidden = portrait && !detail.dataset.active; };
    if (tab.closed) { button.disabled = true; button.style.cursor = 'default'; }
    else {
      const scene = make('span','display:block;position:relative;width:100%;aspect-ratio:8/5;overflow:hidden;box-sizing:border-box;');
      button.append(scene);
      // Size the card and its header to the same uncropped viewport. The
      // smaller of 224 CSS px and 28vh bounds the height even in tall panes.
      stop = attachSurface(scene,tab,(width,height) => {
        const ratio = width / height;
        button.style.width = `min(320px,calc(${224*ratio}px + 2px),calc(${28*ratio}vh + 2px))`;
        scene.style.aspectRatio = `${width} / ${height}`;
        portrait = ratio < 1;
        fitDetail();
      });
      button.onmousedown = e => { if (e.button === 1) e.preventDefault(); };
      button.onauxclick = button.onclick = e => {
        if (e.button > 1) return;
        e.preventDefault(); e.stopPropagation(); pick(tab,button);
      };
    }
    list.append(button);
    return {tab,button,logo,title,detail,fitDetail,closed:!!tab.closed,dispose(){ stop?.(); button.remove(); }};
  }
  return {
    update(tabs,expanded,active,turn) {
      arrow.style.transform = expanded ? 'rotate(45deg)' : 'rotate(-45deg)';
      const onlyDevices = tabs.length > 0 && tabs.every(t => t.input?.arenaDevice);
      text.textContent = active ? (onlyDevices ? '正在使用模拟器' : '正在使用浏览器') : (onlyDevices ? '使用了模拟器' : '使用了浏览器');
      text.style.color = active ? 'var(--vscode-foreground)' : '';
      const count = Math.min(tabs.length,limit);
      while (icons.childElementCount > count) icons.lastElementChild.remove();
      for (let i=0;i<count;i++) {
        if (!icons.children[i]) icons.append(slot());
        icon(icons.children[i],tabs[i]);
      }
      more.textContent = tabs.length > limit ? '+'+(tabs.length-limit) : '';
      more.hidden = !more.textContent;
      list.hidden = !expanded;
      list.style.display = expanded ? 'flex' : 'none';
      for (const [id,entry] of entries) if (!expanded || !tabs.includes(entry.tab) || entry.closed !== !!entry.tab.closed) {
        entry.dispose(); entries.delete(id);
      }
      if (expanded) tabs.forEach((tab,index) => {
        if (!entries.has(tab.id)) entries.set(tab.id,makeEntry(tab));
        const e = entries.get(tab.id);
        if (list.children[index] !== e.button) list.insertBefore(e.button,list.children[index] || null);
        icon(e.logo,tab);
        e.button.title = tab.title+' · '+tab.host;
        e.title.textContent = tab.title;
        const caption = !tab.closed && tab.activeTurn === turn && tab.caption;
        e.detail.dataset.active = caption ? '1' : '';
        e.fitDetail();
        e.detail.textContent = tab.closed ? '已关闭' : caption || tab.host;
        e.detail.style.borderRadius = '999px';
        e.detail.style.padding = caption ? '2px 8px' : '0';
        e.detail.style.background = caption ? 'color-mix(in srgb,var(--vscode-focusBorder) 13%,transparent)' : '';
        e.detail.style.color = caption ? 'var(--vscode-textLink-foreground)' : '';
      });
    },
    dispose() { for (const entry of entries.values()) entry.dispose(); entries.clear(); }
  };
}
