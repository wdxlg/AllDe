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
  open:'M13 4h7v7M20 4 10 14m-1-9H4v15h15v-5', close:'M6 6l12 12M18 6 6 18',
  chevron:'M6 9l6 6 6-6', check:'M5 13l4 4L19 7'
};
const kindGlyphs = {
  browser:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-8.5 9h17M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18',
  device:'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm5 15h.01',
  html:'M9 8 5 12l4 4m6-8 4 4-4 4m-1.5-10-3 12',
  image:'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6Zm0 10 4.5-4.5 3.5 3.5 2.5-2.5L20 18M9 9.5a1.5 1.5 0 1 0 0 .01',
  video:'M4 7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Zm12 3 4-2.5v9L16 14',
  audio:'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm10-2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  text:'M6 3h8l4 4v14H6V3Zm8 0v4h4M9 12h6M9 16h6'
};
const ns = 'http://www.w3.org/2000/svg';
function makeSvg(doc, d, size = 15, strokeWidth = 1.7) {
  const svg = doc.createElementNS(ns, 'svg'), path = doc.createElementNS(ns, 'path');
  for (const [key, value] of Object.entries({width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':strokeWidth,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true})) {
    svg.setAttribute(key, String(value));
  }
  path.setAttribute('d', d);
  svg.append(path);
  return { svg, path };
}
function categoryOf(item) {
  if (!item) return 'browser';
  if (item.kind === 'page') return (item.input?.arenaDevice || item.input?.model?.isArenaDevice) ? 'device' : 'browser';
  return kindGlyphs[item.kind] ? item.kind : 'text';
}
export function createCompanionBar(root, options = {}) {
  const doc = root.ownerDocument;
  const style = doc.createElement('style');
  style.textContent = `
    .oc-live-bar {position:relative;box-sizing:border-box;flex:none;display:flex;align-items:center;gap:2px;min-width:0;height:35px;padding:4px 6px;color:var(--vscode-foreground);background:var(--vscode-sideBar-background);border-bottom:1px solid var(--vscode-panel-border);container-type:inline-size}
    .oc-live-bar [hidden],.oc-live-bar[hidden]{display:none!important}
    .oc-live-bar button:not(.oc-live-picker) {display:inline-grid;place-items:center;flex:none;width:25px;height:25px;padding:0;color:var(--vscode-icon-foreground,var(--vscode-foreground));border:0;border-radius:5px;background:transparent;cursor:pointer;transition:background-color .12s,transform .12s}
    .oc-live-bar button:not(.oc-live-picker):enabled:hover {background:var(--vscode-toolbar-hoverBackground)}
    .oc-live-bar button:not(.oc-live-picker):enabled:active {background:var(--vscode-toolbar-activeBackground);transform:scale(.91)}
    .oc-live-bar button:focus-visible {outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
    .oc-live-bar button:disabled {opacity:.38;cursor:default}
    .oc-live-bar svg {display:block;pointer-events:none;flex:none}
    .oc-live-title.oc-live-picker {display:flex;align-items:center;gap:6px;min-width:0;flex:1;height:25px;margin:0 4px;padding:0 7px;border:0;border-radius:6px;color:var(--vscode-foreground);text-align:left;cursor:pointer;font:12px/23px var(--vscode-font-family);background:color-mix(in srgb,var(--vscode-foreground) 6%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--vscode-foreground) 10%,transparent);transition:background-color .12s,box-shadow .12s}
    .oc-live-title.oc-live-picker:enabled:hover {background:color-mix(in srgb,var(--vscode-foreground) 10%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--vscode-foreground) 16%,transparent)}
    .oc-live-title.oc-live-picker[aria-expanded="true"] {background:color-mix(in srgb,var(--vscode-foreground) 11%,transparent);box-shadow:inset 0 0 0 1px var(--vscode-focusBorder)}
    .oc-live-title.oc-live-picker span {text-overflow:ellipsis;overflow:hidden;white-space:nowrap;min-width:0;flex:1}
    .oc-live-title.oc-live-picker img {width:15px;height:15px;flex:none;object-fit:contain;border-radius:2px}
    .oc-live-title.oc-live-picker .oc-picker-kind {color:var(--vscode-icon-foreground,var(--vscode-foreground));opacity:.82}
    .oc-live-title.oc-live-picker .oc-picker-caret {opacity:.68;transition:transform .14s ease-out;margin-left:auto}
    .oc-live-title.oc-live-picker[aria-expanded="true"] .oc-picker-caret {transform:rotate(180deg);opacity:1}
    .oc-live-status {flex:0 1 auto;min-width:0;max-width:42%;box-sizing:border-box;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:500 11px/18px var(--vscode-font-family);padding:1px 8px;border-radius:999px;color:var(--vscode-textLink-foreground);background:color-mix(in srgb,var(--vscode-focusBorder) 12%,transparent)}
    .oc-live-track {overflow:hidden;position:absolute;left:0;right:0;bottom:-1px;height:2px;pointer-events:none}
    .oc-live-track::before {display:block;content:'';height:100%;width:32%;background:var(--vscode-progressBar-background,#3794ff);animation:oc-companion-sweep 1.15s ease-in-out infinite}
    @keyframes oc-companion-sweep {from{transform:translateX(-100%)}to{transform:translateX(320%)}}
    .oc-companion-picker-menu {position:fixed;z-index:2600;box-sizing:border-box;min-width:220px;max-width:min(380px,calc(100vw - 16px));overflow-y:auto;padding:4px;border-radius:8px;color:var(--vscode-menu-foreground,var(--vscode-foreground));background:var(--vscode-menu-background,var(--vscode-dropdown-background,var(--vscode-sideBar-background)));border:1px solid var(--vscode-menu-border,var(--vscode-widget-border,var(--vscode-panel-border)));box-shadow:0 8px 24px var(--vscode-widget-shadow,rgba(0,0,0,.36));font:12px/1.4 var(--vscode-font-family)}
    .oc-companion-picker-menu:focus {outline:none}
    .oc-picker-group + .oc-picker-group {margin-top:4px;padding-top:4px;border-top:1px solid color-mix(in srgb,var(--vscode-panel-border,var(--vscode-foreground)) 35%,transparent)}
    .oc-picker-group-header {display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 8px 3px;font-size:11px;font-weight:600;letter-spacing:.02em;color:var(--vscode-descriptionForeground);user-select:none}
    .oc-picker-group-count {font-weight:500;opacity:.75;font-size:10px}
    .oc-picker-option {display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:6px 8px;border:0;border-radius:5px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
    .oc-picker-option:hover,.oc-picker-option.is-active {background:var(--vscode-list-hoverBackground,color-mix(in srgb,var(--vscode-foreground) 9%,transparent))}
    .oc-picker-option[aria-selected="true"] {background:color-mix(in srgb,var(--vscode-list-activeSelectionBackground,var(--vscode-focusBorder)) 22%,transparent)}
    .oc-picker-option[aria-selected="true"].is-active {background:var(--vscode-list-activeSelectionBackground,var(--vscode-focusBorder));color:var(--vscode-list-activeSelectionForeground,#fff)}
    .oc-picker-option-icon {display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;flex:none}
    .oc-picker-option-icon img {width:15px;height:15px;object-fit:contain;border-radius:2px;display:block}
    .oc-picker-option-icon svg {display:block;opacity:.85}
    .oc-picker-option-text {display:flex;flex-direction:column;min-width:0;flex:1;gap:1px}
    .oc-picker-option-title {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:1.3}
    .oc-picker-option-sub {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;line-height:1.2;color:var(--vscode-descriptionForeground)}
    .oc-picker-option[aria-selected="true"].is-active .oc-picker-option-sub {color:inherit;opacity:.85}
    .oc-picker-option-check {display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;flex:none;color:var(--vscode-textLink-foreground)}
    .oc-picker-option[aria-selected="true"].is-active .oc-picker-option-check {color:inherit}
    .oc-picker-empty {padding:14px 10px;text-align:center;color:var(--vscode-descriptionForeground);font-size:12px}
    @container (max-width:390px) {.oc-live-bar button:not(.oc-live-picker){width:21px}.oc-live-status{max-width:23%}}
    @container (max-width:320px) {.oc-live-bar button.oc-optional,.oc-live-status{display:none}}
    @container (max-width:225px) {.oc-live-bar button.oc-zoom{display:none}}
    @media(prefers-reduced-motion:reduce){.oc-live-bar button,.oc-live-title.oc-live-picker .oc-picker-caret{transition:none}.oc-live-track::before{animation:none;width:100%}}
  `;
  const bar = doc.createElement('div');
  bar.className = 'oc-live-bar'; bar.hidden = true;
  root.append(style,bar);
  let item, lastOrder, clearStatus, latestGroups = [];
  let menu = null, menuOptions = [], activeIndex = -1;
  const controls = [];
  function button(id,name,handler,cls='') {
    const b = doc.createElement('button');
    b.type = 'button'; b.className = cls;
    const { svg, path } = makeSvg(doc, glyphs[id], 17, 1.7);
    b.append(svg); bar.append(b); controls.push(b);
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
  const title = doc.createElement('button'), name = doc.createElement('span');
  title.type = 'button';
  title.className = 'oc-live-title oc-live-picker';
  title.setAttribute('aria-haspopup', 'listbox');
  title.setAttribute('aria-expanded', 'false');
  const icon = doc.createElement('img'); icon.alt = ''; icon.hidden = true;
  const kindIcon = makeSvg(doc, kindGlyphs.browser, 14, 1.7);
  kindIcon.svg.classList.add('oc-picker-kind');
  const caret = makeSvg(doc, glyphs.chevron, 13, 1.9);
  caret.svg.classList.add('oc-picker-caret');
  title.append(icon, kindIcon.svg, name, caret.svg);
  bar.append(title);
  const status = doc.createElement('span'); status.className = 'oc-live-status'; status.setAttribute('role','status'); bar.append(status);
  const smaller = button('smaller','缩小',tab => tab.live?.zoom(-1),'oc-zoom');
  const fit = button('fit','适应侧栏宽度',tab => tab.live?.zoom(0),'oc-optional');
  const larger = button('larger','放大',tab => tab.live?.zoom(1),'oc-zoom');
  const openInEditor = button('open','在编辑器中打开此网页',tab => tab.reveal());
  const close = button('close','关闭此网页',tab => tab.close());
  const track = doc.createElement('span'); track.className = 'oc-live-track'; bar.append(track);

  const win = doc.defaultView;
  function setActiveIndex(idx) {
    if (!menuOptions.length) { activeIndex = -1; return; }
    const nextIdx = ((idx % menuOptions.length) + menuOptions.length) % menuOptions.length;
    if (activeIndex >= 0 && menuOptions[activeIndex]) menuOptions[activeIndex].node.classList.remove('is-active');
    activeIndex = nextIdx;
    const entry = menuOptions[activeIndex];
    entry.node.classList.add('is-active');
    entry.node.scrollIntoView?.({ block: 'nearest' });
  }
  function closeMenu(restoreFocus = false) {
    if (!menu) return;
    menu.remove();
    menu = null;
    menuOptions = [];
    activeIndex = -1;
    title.setAttribute('aria-expanded', 'false');
    doc.removeEventListener('pointerdown', onOutsidePointer, true);
    doc.removeEventListener('keydown', onMenuKeydown, true);
    win.removeEventListener('resize', onWindowDismiss);
    win.removeEventListener('blur', onWindowDismiss);
    if (restoreFocus && title.isConnected) title.focus();
  }
  function onOutsidePointer(e) {
    if (!menu) return;
    if (menu.contains(e.target) || title.contains(e.target)) return;
    closeMenu(false);
  }
  function onWindowDismiss() { closeMenu(false); }
  function onMenuKeydown(e) {
    if (!menu) return;
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      closeMenu(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault(); e.stopPropagation();
      setActiveIndex(activeIndex < 0 ? 0 : activeIndex + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault(); e.stopPropagation();
      setActiveIndex(activeIndex < 0 ? menuOptions.length - 1 : activeIndex - 1);
    } else if (e.key === 'Enter' && activeIndex >= 0 && menuOptions[activeIndex]) {
      e.preventDefault(); e.stopPropagation();
      const chosen = menuOptions[activeIndex].item;
      closeMenu(false);
      options.onSelect?.(chosen);
    }
  }
  function positionMenu() {
    if (!menu) return;
    const rect = title.getBoundingClientRect();
    const margin = 8;
    const width = Math.max(220, Math.min(380, Math.max(rect.width + 24, 260), win.innerWidth - margin * 2));
    const left = Math.max(margin, Math.min(rect.left, win.innerWidth - width - margin));
    const below = win.innerHeight - rect.bottom - margin - 4;
    const above = rect.top - margin - 4;
    menu.style.width = `${Math.round(width)}px`;
    menu.style.left = `${Math.round(left)}px`;
    if (below >= 180 || below >= above) {
      menu.style.top = `${Math.round(rect.bottom + 4)}px`;
      menu.style.bottom = '';
      menu.style.maxHeight = `${Math.max(120, Math.min(440, Math.floor(below)))}px`;
    } else {
      menu.style.top = '';
      menu.style.bottom = `${Math.round(win.innerHeight - rect.top + 4)}px`;
      menu.style.maxHeight = `${Math.max(120, Math.min(440, Math.floor(above)))}px`;
    }
  }
  function buildMenuContent(groups) {
    if (!menu) return;
    menu.replaceChildren();
    menuOptions = [];
    activeIndex = -1;
    const nonEmpty = (groups || []).filter(g => g && Array.isArray(g.items) && g.items.length > 0);
    if (!nonEmpty.length) {
      const empty = doc.createElement('div');
      empty.className = 'oc-picker-empty';
      empty.textContent = '暂无已打开的浏览器或可预览内容';
      menu.append(empty);
      return;
    }
    let selectedIdx = -1;
    for (const group of nonEmpty) {
      const section = doc.createElement('div');
      section.className = 'oc-picker-group';
      section.setAttribute('role', 'group');
      section.setAttribute('aria-label', group.label);
      const header = doc.createElement('div');
      header.className = 'oc-picker-group-header';
      const labelSpan = doc.createElement('span');
      labelSpan.textContent = group.label;
      const countSpan = doc.createElement('span');
      countSpan.className = 'oc-picker-group-count';
      countSpan.textContent = String(group.items.length);
      header.append(labelSpan, countSpan);
      section.append(header);
      for (const entry of group.items) {
        const opt = doc.createElement('button');
        opt.type = 'button';
        opt.className = 'oc-picker-option';
        opt.setAttribute('role', 'option');
        const isSelected = Boolean(item && (entry.item === item || (entry.item?.id && item?.id && entry.item.id === item.id)));
        opt.setAttribute('aria-selected', String(isSelected));
        const iconWrap = doc.createElement('span');
        iconWrap.className = 'oc-picker-option-icon';
        const fallbackGlyph = kindGlyphs[group.id] || kindGlyphs[categoryOf(entry.item)] || kindGlyphs.text;
        if (entry.icon) {
          const img = doc.createElement('img');
          img.alt = '';
          img.src = entry.icon;
          img.onerror = () => { iconWrap.replaceChildren(makeSvg(doc, fallbackGlyph, 14, 1.7).svg); };
          iconWrap.append(img);
        } else {
          iconWrap.append(makeSvg(doc, fallbackGlyph, 14, 1.7).svg);
        }
        const textWrap = doc.createElement('span');
        textWrap.className = 'oc-picker-option-text';
        const titleSpan = doc.createElement('span');
        titleSpan.className = 'oc-picker-option-title';
        titleSpan.textContent = entry.title || '未命名';
        textWrap.append(titleSpan);
        if (entry.subtitle) {
          const subSpan = doc.createElement('span');
          subSpan.className = 'oc-picker-option-sub';
          subSpan.textContent = entry.subtitle;
          textWrap.append(subSpan);
        }
        const checkWrap = doc.createElement('span');
        checkWrap.className = 'oc-picker-option-check';
        if (isSelected) checkWrap.append(makeSvg(doc, glyphs.check, 14, 2.2).svg);
        opt.append(iconWrap, textWrap, checkWrap);
        opt.title = [entry.title, entry.subtitle].filter(Boolean).join(' · ');
        const idx = menuOptions.length;
        opt.onpointerenter = () => setActiveIndex(idx);
        opt.onclick = e => {
          e.preventDefault(); e.stopPropagation();
          closeMenu(false);
          options.onSelect?.(entry.item);
        };
        if (isSelected) selectedIdx = idx;
        menuOptions.push({ node: opt, item: entry.item });
        section.append(opt);
      }
      menu.append(section);
    }
    if (selectedIdx >= 0) setActiveIndex(selectedIdx);
    else if (menuOptions.length) setActiveIndex(0);
  }
  function openMenu() {
    if (menu) { closeMenu(false); return; }
    const groups = options.onOpenMenu?.() || latestGroups;
    latestGroups = groups;
    menu = doc.createElement('div');
    menu.className = 'oc-companion-picker-menu';
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', '选择辅助侧栏预览内容');
    menu.tabIndex = -1;
    buildMenuContent(groups);
    positionMenu();
    doc.body.append(menu);
    title.setAttribute('aria-expanded', 'true');
    doc.addEventListener('pointerdown', onOutsidePointer, true);
    doc.addEventListener('keydown', onMenuKeydown, true);
    win.addEventListener('resize', onWindowDismiss);
    win.addEventListener('blur', onWindowDismiss);
  }
  title.onclick = e => {
    e.preventDefault(); e.stopPropagation();
    openMenu();
  };
  title.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      if (!menu) {
        e.preventDefault(); e.stopPropagation();
        openMenu();
      }
    }
  };

  return {update(next, groups = []) {
    latestGroups = groups;
    if (item !== next) {
      clearTimeout(clearStatus); clearStatus = lastOrder = undefined;
      status.hidden = true; status.textContent = '';
    }
    item = next;
    const totalOptions = groups.reduce((acc, g) => acc + (g?.items?.length || 0), 0);
    const model = item?.kind === 'page' && item.input?.model;
    bar.hidden = !item && totalOptions === 0;
    bar.classList.toggle('web',!!model);
    const native = typeof model?.layout === 'function';
    const device = !!model?.isArenaDevice || !!item?.input?.arenaDevice;
    controls.forEach(b => {
      if (!model) { b.hidden = true; return; }
      if (native) { b.hidden = device && b === forward; return; }
      b.hidden = b !== close;
    });
    const label = item?.title || (totalOptions > 0 ? '选择预览内容…' : '');
    if (name.textContent !== label) name.textContent = label;
    const minutes = model && item.idleMinutes?.();
    const idleHint = minutes ? `闲置 ${minutes} 分钟后自动关闭` : '';
    title.title = model
      ? [item.host, item.title, idleHint, '点击切换预览内容'].filter(Boolean).join(' · ')
      : [name.textContent, '点击切换预览内容'].filter(Boolean).join(' · ');
    const cat = categoryOf(item);
    const fallbackD = kindGlyphs[cat] || kindGlyphs.browser;
    if (kindIcon.path.getAttribute('d') !== fallbackD) kindIcon.path.setAttribute('d', fallbackD);
    const syncKindVisibility = () => {
      kindIcon.svg.style.display = icon.hidden ? '' : 'none';
    };
    if (item?.icon && model) {
      if (icon.getAttribute('src') !== item.icon) {
        const hadVisible = !icon.hidden && icon.complete && icon.naturalWidth > 0;
        icon.onload = () => { icon.hidden = false; syncKindVisibility(); };
        icon.onerror = () => { icon.hidden = true; syncKindVisibility(); };
        icon.src = item.icon;
        icon.hidden = !(hadVisible || (icon.complete && icon.naturalWidth > 0));
      }
    } else { icon.onload = null; icon.onerror = null; icon.hidden = true; icon.removeAttribute('src'); }
    syncKindVisibility();
    if (menu) {
      buildMenuContent(groups);
      positionMenu();
    }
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
  },
  dispose() {
    clearTimeout(clearStatus);
    closeMenu(false);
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
