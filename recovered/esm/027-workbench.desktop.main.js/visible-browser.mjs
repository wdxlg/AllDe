import { CommandsRegistry, ICommandService } from './module-0087.mjs';
import { companionViewId, registerCompanionPage } from './allde-companion.mjs';
import { URI } from './module-0032.mjs';
import { IEditorService } from './module-0934.mjs';
import { IBrowserViewWorkbenchService } from './module-1243.mjs';
import { IAgentNetworkFilterService } from './module-1241.mjs';
import { IViewsService } from './module-1246.mjs';
import { IPlaywrightService } from './module-3939.mjs';
import { browserZoomDefaultIndex, getAgentBrowserViewCreationDefaults } from './module-1237.mjs';

const labels = new Map([
  ['open', ''], ['open_batch', ''], ['navigate', '正在跳转网页'], ['read', '正在阅读页面'],
  ['hover', '正在悬停'], ['click', '正在点击'], ['fill', '正在填写'], ['scroll', '正在滚动'],
  ['back', '正在后退'], ['forward', '正在前进'], ['reload', '正在刷新'], ['close', '']
]);
const targeted = new Set(['hover', 'click', 'fill']);

// Serialized as a single driver operation. UI observes the action, not vice versa.
async function perform(page, ref, action, value, origin, caption, docked) {
  function paint(el, data) {
    if (!el.isConnected || document.hidden || location.origin !== data.origin) return;
    const key = Symbol.for('allde.visibleBrowser.marker.passive');
    const old = window[key];
    const previous = old?.parentNode === document.documentElement && old.hasAttribute('data-allde-pointer') ? old : null;
    const fromX = Number(previous?.dataset.x), fromY = Number(previous?.dataset.y);
    previous?.remove();
    const host = document.createElement('div');
    host.setAttribute('aria-hidden','true');
    host.setAttribute('data-allde-pointer','');
    host.inert = true;
    host.style.cssText = 'all:initial!important;display:block!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;overflow:hidden!important';
    const shadow = host.attachShadow({mode:'closed'});
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute;inset:0;pointer-events:none;user-select:none;';
    shadow.append(root);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const motion = (node, frames, duration, extra = {}) => {
      if (!reduce) node.animate?.(frames,{duration,easing:'cubic-bezier(.2,.75,.25,1)',...extra});
    };
    const add = (style, text = '') => {
      const node = document.createElement('div');
      node.style.cssText = 'position:absolute;box-sizing:border-box;pointer-events:none;' + style;
      node.textContent = text;
      root.append(node);
      return node;
    };
    const accent = '#328bf2';
    const box = add('border:2px solid '+accent+';border-radius:5px;background:rgba(50,139,242,.07);box-shadow:0 0 0 1px #fff8;overflow:hidden;');
    const cursor = add('width:17px;height:21px;filter:drop-shadow(0 1px 2px #12243d55);transform-origin:0 0;');
    const arrow = document.createElementNS('http://www.w3.org/2000/svg','svg');
    arrow.setAttribute('viewBox','0 0 18 22');
    arrow.setAttribute('width','17'); arrow.setAttribute('height','21');
    const path = document.createElementNS(arrow.namespaceURI,'path');
    path.setAttribute('d','M1 1L16 12L9.7 13L13 19L9.6 21L6.2 14.8L1.6 19Z');
    path.setAttribute('fill',accent); path.setAttribute('stroke','white'); path.setAttribute('stroke-width','1.4');
    path.setAttribute('stroke-linejoin','round'); arrow.append(path); cursor.append(arrow);
    const role = el.matches('button,[role=button]') ? '按钮' : el.matches('a,[role=link]') ? '链接' : el.matches('input,textarea,[contenteditable=true]') ? '输入框' : '元素';
    const pill = add('display:flex;align-items:center;gap:.45em;width:max-content;max-width:calc(100vw - 12px);white-space:nowrap;overflow:hidden;color:#f4f7fb;background:#20252df5;border:1px solid #ffffff30;border-radius:999px;box-shadow:0 2px 7px #0002;padding:.32em .85em;font:500 13px/1.4 system-ui,sans-serif');
    const label = document.createElement('span');
    label.style.cssText = 'min-width:0;overflow:hidden;text-overflow:ellipsis';
    label.textContent = data.caption + (data.target ? role : '');
    pill.append(label);
    // Keep the feedback legible at the smaller zoom of the docked viewport.
    const uiScale = Math.min(2.5,Math.max(1,1/(window.devicePixelRatio || 1)));
    pill.style.fontSize = `${Math.round(13*uiScale)}px`;
    pill.style.lineHeight = `${Math.round(18*uiScale)}px`;
    pill.style.gap = `${Math.round(6*uiScale)}px`;
    arrow.style.width = `${17*uiScale}px`;
    arrow.style.height = `${21*uiScale}px`;
    const ripple = data.action === 'click' && add('width:30px;height:30px;border:2px solid '+accent+';border-radius:50%;background:#328bf226;opacity:0;');
    let entered = false;
    function enter(x,y) {
      if (entered) return;
      entered = true;
      const dx = Number.isFinite(fromX) ? fromX-x : 10;
      const dy = Number.isFinite(fromY) ? fromY-y : 13;
      motion(cursor,[{transform:`translate(${dx}px,${dy}px)`},{transform:'translate(0,0)'}],230);
      motion(box,[{opacity:0,transform:'scale(.96)'},{opacity:1,transform:'scale(1)'}],210);
      if (ripple) {
        motion(cursor,[{scale:'1'},{scale:'.72'},{scale:'1'}],220,{delay:175});
        motion(ripple,[{transform:'scale(.2)',opacity:1},{transform:'scale(1.6)',opacity:0}],480,{delay:180});
      } else if (data.action === 'fill' || data.action === 'read') {
        const scan = document.createElement('span');
        scan.style.cssText = 'position:absolute;bottom:0;left:0;height:2px;width:42%;background:'+accent;
        box.append(scan);
        motion(scan,[{transform:'translateX(-100%)'},{transform:'translateX(250%)'}],630,{iterations:2});
      } else if (data.action === 'hover') {
        motion(box,[{background:'#328bf210'},{background:'#328bf233'},{background:'#328bf210'}],640,{iterations:2});
      }
    }
    let frame;
    const clear = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',clear);
      window.removeEventListener('pagehide',clear);
      host.remove();
      if (window[key] === host) delete window[key];
    };
    const timer = setTimeout(clear,1900);
    document.addEventListener('visibilitychange',clear,{once:true});
    window.addEventListener('pagehide',clear,{once:true});
    window[key] = host;
    document.documentElement.append(host);
    const move = (node,x,y) => {
      node.style.left = `${Math.round(x)}px`;
      node.style.top = `${Math.round(y)}px`;
    };
    const track = () => {
      if (!el.isConnected || !host.isConnected || document.hidden) return clear();
      frame = requestAnimationFrame(track);
      const r = el.getBoundingClientRect();
      const left = Math.max(4,r.left-4), top = Math.max(4,r.top-4);
      const right = Math.min(innerWidth-4,r.right+4), bottom = Math.min(innerHeight-4,r.bottom+4);
      // Wait visually for Playwright's own scrolling. Never move the viewport here.
      const visible = r.width && r.height && right > left && bottom > top;
      host.style.setProperty('visibility',visible ? 'visible' : 'hidden','important');
      if (!visible) return;
      const x = Math.min(innerWidth-15,right+1), y = Math.min(innerHeight-18,bottom-3);
      move(box,left,top);
      box.style.width = `${right-left}px`;
      box.style.height = `${bottom-top}px`;
      move(cursor,x,y);
      if (host.dataset.x !== String(x)) host.dataset.x = String(x);
      if (host.dataset.y !== String(y)) host.dataset.y = String(y);
      if (ripple) move(ripple,(left+right)/2-15,(top+bottom)/2-15);
      enter(x,y);
      const py = top > pill.offsetHeight+13 ? top-pill.offsetHeight-8 : bottom+9;
      move(pill,Math.max(6,Math.min(innerWidth-pill.offsetWidth-6,x-pill.offsetWidth/2)),Math.max(5,Math.min(innerHeight-pill.offsetHeight-6,py)));
    };
    if (data.target) {
      track();
    } else {
      // Page-level activity has no specific element to point at.
      box.style.display = cursor.style.display = 'none';
      move(pill,12,12);
      if (data.action === 'scroll') {
        const indicator = document.createElement('span');
        indicator.textContent = data.up ? '↑' : '↓';
        indicator.style.cssText = 'font:600 16px/18px system-ui;color:#9ed2ff;';
        pill.append(indicator);
        motion(indicator,[{transform:'translateY(0)'},{transform:`translateY(${data.up?-4:4}px)`},{transform:'translateY(0)'}],430,{iterations:3});
      } else {
        const line = add('position:absolute;top:0;left:0;height:2px;width:40%;background:'+accent);
        motion(line,[{transform:'translateX(-100%)'},{transform:'translateX(250%)'}],810,{iterations:2});
      }
    }
    motion(pill,[{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],175);
    motion(root,[{opacity:1,offset:.81},{opacity:0}],1900,{fill:'forwards',easing:'linear'});
  }

  function allowed(el, data) {
    if (!el.isConnected || location.origin !== data.origin || (document.hidden && !data.docked)) return false;
    if (data.action !== 'fill') return true;
    return el.matches('textarea,input:not([type]),input[type=text],input[type=search],input[type=email],input[type=tel],input[type=number],input[type=url],[contenteditable=true]') &&
      !/\b(?:password|passwd|cc-number|cc-csc|credit-?card)\b|密码|银行卡|信用卡/i.test([el.name,el.autocomplete,el.id,el.placeholder,el.getAttribute('aria-label')].join(' '));
  }

  const hint = {origin,caption,action,target:!!ref,up:action === 'scroll' && value < 0};
  const loc = page.locator(ref ? `aria-ref=${ref}` : 'html');
  if (action === 'read' && !ref) {
    return loc.evaluate(paint,hint,{timeout:500});
  }
  // Pin the checked node independently of the overlay. Do not re-resolve a
  // replacement input after checking its type. No form values go to paint.
  const node = await loc.elementHandle({timeout:1500});
  if (!node) return false;
  let drawing;
  try {
    if (!await node.evaluate(allowed,{origin,action,docked})) return false;
    const inspect = (el,site) => {
      if (!el.isConnected || location.origin !== site) return null;
      const r = el.getBoundingClientRect(), style = getComputedStyle(el);
      const x = Math.max(0,r.left), y = Math.max(0,r.top);
      const w = Math.min(innerWidth,r.right)-x, h = Math.min(innerHeight,r.bottom)-y;
      const visible = w > 0 && h > 0 && style.visibility === 'visible' && style.opacity !== '0';
      const hit = visible && document.elementFromPoint(x+w/2,y+h/2);
      const role = el.matches('button,[role=button]') ? '按钮' : el.matches('a,[role=link]') ? '链接' : el.matches('input,textarea,[contenteditable=true]') ? '输入框' : '元素';
      return {role,visible,disabled:!!el.closest(':disabled,[aria-disabled=true],[inert]'),
        covered:visible && (!hit || !el.contains(hit)),rect:visible && window.top === window ? [x/innerWidth,y/innerHeight,w/innerWidth,h/innerHeight] : null};
    };
    const facts = ref ? await node.evaluate(inspect,origin) : null;
    if (ref && !facts) return false;
    // Paint inside the live web contents; a DOM overlay in the workbench
    // cannot cover it. This must never gate or delay the requested action.
    drawing = node.evaluate(paint,hint).catch(() => {});
    if (action === 'read') return facts;
    const options = {timeout:3000};
    if (action === 'click') await node.click(options);
    if (action === 'hover') await node.hover(options);
    if (action === 'fill') await node.fill(value,options);
    if (action === 'scroll') return await node.evaluate((el,data) => {
      if (!el.isConnected || (document.hidden && !data.docked) || location.origin !== data.origin) return false;
      window.scrollBy({top:data.sign * innerHeight * .75,behavior:'instant'});
      return true;
    },{origin,sign:value,docked});
    if (facts && !facts.visible) return (await node.evaluate(inspect,origin).catch(() => null)) || true;
    return facts || true;
  } finally {
    void Promise.resolve(drawing).then(() => node.dispose()).catch(() => {});
  }
}

function checkedUrl(text, filter) {
  if (typeof text !== 'string' || text.length > 4096 || !/^https?:\/\//i.test(text)) throw new Error('仅支持完整 HTTP 或 HTTPS 网址。');
  const url = new URL(text);
  if (url.username || url.password || !filter.isUriAllowed(URI.parse(url.href))) throw new Error('不允许 AI 访问该网址。');
  return url;
}

const pages = new Map();
const jobs = new Map();
const defaultIdleMinutes = 5;

// One deadline per tool-created page. User input only moves the deadline;
// wheel bursts need not cancel and allocate a timer for every event. AI work
// suspends expiry until its finally block, including open and failed actions.
function watchPageIdle(record, minutes) {
  const { input } = record;
  let timer, deadline, stopped = false, working = true;
  const touch = () => {
    if (stopped || working) return;
    const delay = minutes * 60000;
    deadline = Date.now() + delay;
    timer ??= setTimeout(expire, delay);
  };
  function expire() {
    timer = undefined;
    if (stopped || working || pages.get(input.id) !== record) return;
    const remaining = deadline - Date.now();
    if (remaining > 0) {
      timer = setTimeout(expire, remaining);
      return;
    }
    // Use the normal close path, including an editor's possible veto. The
    // onWillDispose handler releases the companion, subscriptions and driver.
    try { input.dispose(); } finally { if (!stopped) touch(); }
  }
  const activity = input.model.onDidUserActivity(touch);
  return {
    touch,
    get minutes() { return minutes; },
    begin(next) {
      working = true;
      clearTimeout(timer);
      timer = undefined;
      if (next !== undefined) minutes = next;
    },
    end() { working = false; touch(); },
    dispose() {
      stopped = true;
      clearTimeout(timer);
      activity.dispose();
    }
  };
}

CommandsRegistry.registerCommand('_allde.visibleBrowser', async (accessor, session, request, args, chat = '', turnId = '', operator) => {
  let pending = jobs.get(session);
  if (args === null) {
    if (pending && pending.session === session && pending.request === request) pending.cancelled = true;
    return;
  }
  const action = args?.action;
  const configure = action === 'set_idle_timeout';
  const batchOp = action === 'list_pages' || action === 'close_all';
  if (typeof session !== 'string' || !/^[a-f0-9]{64}$/.test(session) || (!configure && !batchOp && !labels.has(action))) throw new Error('无效的浏览器请求。');
  if (action === 'list_pages') {
    const owned = [...pages.values()].filter(r => r.session === session && r.chat === chat);
    return {
      pages: owned.map(r => ({
        page_id: r.input.id,
        url: r.input.model?.url || r.input.url || '',
        title: r.input.model?.title || r.input.title || '',
        envKey: r.envKey || 'default',
        instanceId: r.instanceId || undefined,
        instance: r.instanceLabel || undefined,
        openedInEditor: Boolean(r.openedInEditor),
        idle_minutes: r.idle?.minutes ?? defaultIdleMinutes
      })),
      status: `当前共有 ${owned.length} 个打开的浏览器标签页。`
    };
  }
  if (pending) {
    for (let w = 0; w < 25 && jobs.get(session); w++) {
      await new Promise(r => setTimeout(r, 100));
    }
    pending = jobs.get(session);
    if (pending?.cancelled) {
      jobs.delete(session);
      pending = undefined;
    }
    if (pending) throw new Error('请等待当前可视浏览器操作完成。');
  }
  const minutes = args.idle_minutes;
  if ((configure || minutes !== undefined) && ((!configure && action !== 'open' && action !== 'open_batch' && action !== 'navigate') || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) {
    throw new Error('仅 open、navigate 或 set_idle_timeout 可设置 idle_minutes，请填写 1 到 1440 的整数。');
  }
  const inspect = action === 'read' && args.ref != null;
  const ref = targeted.has(action) || inspect ? args.ref : '';
  if ((targeted.has(action) || inspect) && (typeof ref !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(ref))) throw new Error('需要最新快照中的元素 ref。');
  if (action === 'fill' && (typeof args.text !== 'string' || args.text.length > 2000)) throw new Error('请提供不超过 2000 字符的普通文本。');
  const views = accessor.get(IBrowserViewWorkbenchService);
  const editors = accessor.get(IEditorService);
  const driver = accessor.get(IPlaywrightService);
  const filter = accessor.get(IAgentNetworkFilterService);
  const viewsService = accessor.get(IViewsService);
  const commandService = accessor.get(ICommandService);
  const ensureCompanionShown = rec => {
    if (chat && rec?.companion && !editors.visibleEditors.includes(rec.input) && !viewsService.isViewVisible(companionViewId)) {
      void viewsService.openView(companionViewId, false).catch(() => {});
    }
  };
  const job = {session,request,pageId:args.page_id,cancelled:false};
  jobs.set(session,job);
  let finish, clock;
  const check = () => {
    if (job.cancelled || !views.isSharingAvailable) throw new Error('已取消或共享不可用，请检查聊天代理及 workbench.browser.enableChatTools。');
  };
  const createManagedPage = async (item, { openInEditor, envKey, waitMs, trackActiveJob }) => {
    const url = checkedUrl(item.url, filter);
    const sid = 'allde-browser:/' + crypto.randomUUID();
    const proxyInfo = typeof item.proxyUrl === 'string' && /^(?:http|socks5):\/\/127\.0\.0\.1:\d+$/i.test(item.proxyUrl) ? {url:item.proxyUrl} : undefined;
    const proxyLease = typeof item.proxyLease === 'string' && /^arena-[0-9a-f-]{36}$/.test(item.proxyLease) ? item.proxyLease : undefined;
    const arenaProfile = item.arenaProfile && typeof item.arenaProfile === 'object' ? item.arenaProfile : undefined;
    const baseDefaults = getAgentBrowserViewCreationDefaults(sid);
    const isIsolated = envKey === 'isolated' || String(envKey || '').startsWith('isolated:');
    const viewSession = arenaProfile?.instanceId
      ? { scope: 'arenaInstance', affinity: String(arenaProfile.instanceId) }
      : (!proxyInfo && !isIsolated)
        ? { scope: 'global' }
        : baseDefaults.session;
    const useCompanion = Boolean(chat && !openInEditor);
    const input = await views.createBrowserView({...baseDefaults,session:viewSession,openSource:'cdpCreated',proxyInfo,arenaProfile}, undefined);
    const rec = {
      session,sid,input,chat,origin:url.origin,proxyLease,envKey,
      openedInEditor:!useCompanion,
      isInstanceSession:Boolean(arenaProfile?.instanceId),
      instanceId:arenaProfile?.instanceId ? String(arenaProfile.instanceId) : '',
      instanceLabel:arenaProfile?.instanceName ? String(arenaProfile.instanceName) : '',
      cachedCookies:undefined
    };
    if (trackActiveJob) job.pageId = input.id;
    pages.set(input.id, rec);
    let sharing, navSyncSub, syncCookieTimer;
    let activitySyncSub, activityCookieTimer, periodicCookieTimer;
    let lastCookieSig = '';
    const snapshotCookies = async pushNow => {
      if (!rec.isInstanceSession || !rec.proxyLease || typeof views.exportSessionCookies !== 'function') return;
      const exported = await views.exportSessionCookies(input.id).catch(() => null);
      if (Array.isArray(exported) && exported.length) {
        rec.cachedCookies = exported;
        if (pushNow) {
          const sig = `${exported.length}:${exported.slice(0, 60).map(c => `${c.domain}|${c.name}|${c.expires || 0}`).join(';')}`;
          if (sig !== lastCookieSig) {
            lastCookieSig = sig;
            void commandService.executeCommand('_allde.syncProxyLeaseCookies', rec.proxyLease, exported).catch(() => {});
          }
        }
      }
    };
    if (rec.isInstanceSession) {
      navSyncSub = input.model.onDidNavigate(() => {
        clearTimeout(syncCookieTimer);
        syncCookieTimer = setTimeout(() => { void snapshotCookies(true); }, 900);
      });
      if (typeof input.model.onDidUserActivity === 'function') {
        activitySyncSub = input.model.onDidUserActivity(() => {
          clearTimeout(activityCookieTimer);
          activityCookieTimer = setTimeout(() => { void snapshotCookies(true); }, 3000);
        });
      }
      periodicCookieTimer = setInterval(() => {
        if (pages.get(input.id) !== rec) { clearInterval(periodicCookieTimer); return; }
        void snapshotCookies(true);
      }, 20000);
    }
    const forget = () => {
      if (pages.get(input.id) !== rec) return;
      pages.delete(input.id);
      clearTimeout(syncCookieTimer);
      clearTimeout(activityCookieTimer);
      clearInterval(periodicCookieTimer);
      navSyncSub?.dispose();
      activitySyncSub?.dispose();
      sharing?.dispose();
      rec.idle?.dispose();
      void driver.disposeSession(sid).catch(() => {});
      if (rec.proxyLease) void commandService.executeCommand('_allde.releaseProxyLease', rec.proxyLease, rec.cachedCookies, input.id).catch(() => {});
      rec.companion?.dispose();
    };
    input.onWillDispose(forget);
    let pageFinish;
    try {
      sharing = input.model.onDidChangeSharingState(() => { if (input.model?.sharingState !== 'shared') forget(); });
      rec.idle = watchPageIdle(rec, minutes ?? defaultIdleMinutes);
      check();
      if (useCompanion) {
        await input.model.setVisible(false);
        const layout = width => input.model.layout({windowId:window.vscodeWindowId,x:0,y:0,width,height:Math.round(width*0.625),zoomFactor:1,cornerRadius:0});
        let width = 1440, desktopReady = true, viewportRevision = 0;
        await layout(width);
        const idle = () => pages.get(input.id) === rec && !rec.companion?.mounted &&
          input.model && !input.model.visible && !input.model.device &&
          !editors.visibleEditors.includes(input) && jobs.get(session)?.pageId !== input.id;
        rec.companion = registerCompanionPage(chat,input,() => input.dispose(),{
          editors,
          touch:rec.idle.touch,
          idleMinutes:() => rec.idle.minutes,
          viewportChanged:() => { desktopReady = false; viewportRevision++; },
          valid:() => views.isSharingAvailable && pages.get(input.id) === rec && input.model?.sharingState === 'shared' && checkedUrl(input.url,filter).origin === rec.origin,
          reveal:() => editors.openEditor(input,{pinned:true,revealIfOpened:true}),
          frame:async () => {
            const revision = viewportRevision;
            const current = () => revision === viewportRevision && idle();
            if (!current()) return null;
            if (!desktopReady || input.model.zoomFactor !== 1) {
              await input.model.setBrowserZoomIndex(browserZoomDefaultIndex,true);
              if (!current()) return null;
              await layout(width);
              if (!current()) return null;
              desktopReady = true;
            }
            const shot = await driver.invokeFunctionRaw(sid,input.id,previewFrame.toString(),rec.origin);
            if (!current()) return null;
            if (shot && width < 1920 && shot.width > width+4) {
              width = Math.min(1920,Math.ceil(shot.width));
              desktopReady = false;
              await layout(width);
              if (!current()) return null;
              desktopReady = true;
            }
            return current() ? shot?.jpeg : null;
          }
        });
        pageFinish = rec.companion.start(rec.companion.describe('',operator),turnId,'open');
        ensureCompanionShown(rec);
      } else {
        await editors.openEditor(input, { pinned: true, preserveFocus: true, revealIfOpened: true });
      }
      check();
      await input.model.loadURL(url.href);
      check();
      if (pages.get(input.id) !== rec) throw new Error('网页已关闭或停止共享。');
      if (waitMs > 0) {
        await driver.waitForPageAndGetSummary(sid,input.id,url.href,waitMs).catch(() => {});
      }
      return { rec, pageFinish };
    } catch (error) {
      pageFinish?.();
      if (pages.has(input.id)) input.dispose();
      throw error;
    }
  };
  try {
    check();
    if (action === 'open_batch') {
      const items = Array.isArray(args.items) ? args.items : [];
      if (!items.length || items.length > 12) throw new Error('批量打开需要 1 到 12 个有效网址。');
      const envKey = typeof args.envKey === 'string' && args.envKey ? args.envKey : 'default';
      const openInEditor = args.open_in_editor === true;
      const opened = [];
      const failed = [];
      const processBatchItem = async item => {
        if (typeof item.reuse_page_id === 'string' && item.reuse_page_id) {
          const rec = pages.get(item.reuse_page_id);
          if (!rec || rec.session !== session || rec.chat !== chat || rec.input.model?.sharingState !== 'shared') {
            throw new Error('复用的标签页已关闭或不再共享，请重试。');
          }
          const url = checkedUrl(item.url, filter);
          rec.idle?.begin(minutes !== undefined ? minutes : undefined);
          if (minutes !== undefined) rec.companion?.updateIdleHint();
          try {
            if (openInEditor && !editors.visibleEditors.includes(rec.input)) {
              await editors.openEditor(rec.input, { pinned: true, preserveFocus: true, revealIfOpened: true });
            } else if (!openInEditor) {
              ensureCompanionShown(rec);
            }
            if (!item.already_at_url) {
              await rec.input.model.loadURL(url.href);
              check();
              await driver.waitForPageAndGetSummary(rec.sid, rec.input.id, url.href, 3500).catch(() => {});
              rec.origin = checkedUrl(rec.input.url || url.href, filter).origin;
              if (rec.isInstanceSession) {
                void views.exportSessionCookies?.(rec.input.id).then(list => { if (Array.isArray(list) && list.length) rec.cachedCookies = list; }).catch(() => {});
              }
            }
            return {
              page_id: rec.input.id,
              url: rec.input.model?.url || rec.input.url || url.href,
              title: rec.input.model?.title || rec.input.title || '',
              openedInEditor: rec.openedInEditor,
              reused: true,
              instance: rec.instanceLabel || undefined,
              idle_minutes: rec.idle?.minutes ?? defaultIdleMinutes
            };
          } finally {
            rec.idle?.end();
          }
        }
        const { rec, pageFinish } = await createManagedPage(item, { openInEditor, envKey, waitMs: 3500, trackActiveJob: false });
        try {
          if (rec.isInstanceSession) {
            void views.exportSessionCookies?.(rec.input.id).then(list => {
              if (Array.isArray(list) && list.length) {
                rec.cachedCookies = list;
                if (rec.proxyLease) void commandService.executeCommand('_allde.syncProxyLeaseCookies', rec.proxyLease, list).catch(() => {});
              }
            }).catch(() => {});
          }
          return {
            page_id: rec.input.id,
            url: rec.input.model?.url || rec.input.url || item.url,
            title: rec.input.model?.title || rec.input.title || '',
            openedInEditor: rec.openedInEditor,
            reused: false,
            instance: rec.instanceLabel || undefined,
            idle_minutes: rec.idle?.minutes ?? defaultIdleMinutes,
            proxyLease: rec.proxyLease
          };
        } finally {
          rec.idle?.end();
          pageFinish?.();
        }
      };
      // Bounded concurrency (3) avoids slamming 10+ simultaneous editor opens, cookie hydrations, and CDP sessions.
      const settled = new Array(items.length);
      let cursor = 0;
      const workerCount = Math.min(3, items.length);
      await Promise.all(Array.from({ length: workerCount }, async () => {
        while (cursor < items.length) {
          const idx = cursor++;
          try {
            settled[idx] = { status: 'fulfilled', value: await processBatchItem(items[idx]) };
          } catch (reason) {
            settled[idx] = { status: 'rejected', reason };
          }
        }
      }));
      for (let i = 0; i < settled.length; i++) {
        const s = settled[i];
        if (s.status === 'fulfilled') opened.push(s.value);
        else failed.push({ url: items[i]?.url || '', error: String(s.reason?.message || s.reason || '打开失败') });
      }
      const where = openInEditor ? '主编辑区' : '侧栏';
      const reusedCount = opened.filter(p => p.reused).length;
      const createdCount = opened.length - reusedCount;
      const summary = reusedCount > 0 && createdCount > 0
        ? `已在 AllDe ${where}批量处理 ${opened.length} 个标签页（新开 ${createdCount} 个，复用 ${reusedCount} 个${failed.length ? `，失败 ${failed.length} 个` : ''}；闲置 ${minutes ?? defaultIdleMinutes} 分钟后自动关闭）。`
        : reusedCount > 0
          ? `已在 AllDe ${where}复用 ${reusedCount} 个已有标签页${failed.length ? `，失败 ${failed.length} 个` : ''}（闲置 ${minutes ?? defaultIdleMinutes} 分钟后自动关闭）。`
          : `已在 AllDe ${where}批量打开 ${opened.length} 个标签页${failed.length ? `，失败 ${failed.length} 个` : ''}（闲置 ${minutes ?? defaultIdleMinutes} 分钟后自动关闭）。`;
      return {
        pages: opened,
        failed,
        status: summary
      };
    }
    if (action === 'close_all') {
      const wantInst = typeof args.instanceId === 'string' && args.instanceId ? args.instanceId.toLowerCase() : '';
      const targets = [...pages.values()].filter(r => r.session === session && r.chat === chat && (!wantInst || (r.instanceId || '').toLowerCase() === wantInst));
      const closedIds = [];
      const exportedByLease = [];
      for (const r of targets) {
        if (r.isInstanceSession && typeof views.exportSessionCookies === 'function') {
          const latest = await views.exportSessionCookies(r.input.id).catch(() => null);
          if (Array.isArray(latest) && latest.length) r.cachedCookies = latest;
        }
        if (r.proxyLease && r.cachedCookies) exportedByLease.push({lease: r.proxyLease, cookies: r.cachedCookies, pageId: r.input.id});
        closedIds.push(r.input.id);
        try { r.input.dispose(); } catch {}
      }
      return {closed:true,closed_count:closedIds.length,closed_page_ids:closedIds,exportedByLease,status:`已关闭 ${closedIds.length} 个浏览器标签页。`};
    }
    let record = args.page_id ? pages.get(args.page_id) : undefined;
    if ((!record || record.session !== session || record.chat !== chat) && action !== 'open') {
      const owned = [...pages.values()].filter(r => r.session === session && r.chat === chat);
      if (!args.page_id && owned.length >= 1) {
        record = owned.find(r => editors.visibleEditors.includes(r.input)) || owned.find(r => r.companion?.mounted) || owned[owned.length - 1];
        if (record) job.pageId = record.input.id;
      } else if (action !== 'close' && owned.length === 1) {
        record = owned[0];
        job.pageId = record.input.id;
      }
    }
    if (action === 'open') {
      const envKey = typeof args.envKey === 'string' && args.envKey ? args.envKey : 'default';
      const created = await createManagedPage(args, { openInEditor: args.open_in_editor === true, envKey, waitMs: 8000, trackActiveJob: true });
      record = created.rec;
      clock = record.idle;
      finish = created.pageFinish;
    }
    if (!record || record.session !== session || record.chat !== chat) throw new Error('此页已关闭或不属于本对话，请用 open 新建页面。');
    const {input,sid} = record;
    if (action === 'close') {
      if (record.isInstanceSession && typeof views.exportSessionCookies === 'function') {
        const latest = await views.exportSessionCookies(input.id).catch(() => null);
        if (Array.isArray(latest) && latest.length) record.cachedCookies = latest;
      }
      const exportedCookies = record.cachedCookies;
      input.dispose();
      return {page_id:input.id,closed:true,status:'已关闭页面。',exportedCookies};
    }
    const ensureShared = (allowPendingNav = false) => {
      check();
      if (pages.get(input.id) !== record || input.model?.sharingState !== 'shared') throw new Error('页面已关闭或不再共享。');
      if (!allowPendingNav || /^https?:\/\//i.test(String(input.url || ''))) {
        record.origin = checkedUrl(input.url || record.origin, filter).origin;
      }
    };
    const ensureVisible = (allowPendingNav = false) => {
      ensureShared(allowPendingNav);
      if (!record.companion && !record.openedInEditor && !editors.visibleEditors.includes(input)) throw new Error('标签不可见，已停止操作。');
    };
    if (configure) {
      // Metadata only. Never activate a background tab or return a page snapshot.
      ensureShared(true);
      clock = record.idle;
      clock.begin(minutes);
      record.companion?.updateIdleHint();
      return {page_id:input.id,idle_minutes:clock.minutes,status:`此页闲置 ${clock.minutes} 分钟后自动关闭，已重新计时。`};
    }
    ensureVisible(action === 'navigate');
    ensureCompanionShown(record);
    if ((record.openedInEditor || args.open_in_editor === true) && !editors.visibleEditors.includes(input) && (targeted.has(action) || action === 'scroll' || (action === 'navigate' && args.open_in_editor === true))) {
      await editors.openEditor(input, { pinned: true, preserveFocus: true, revealIfOpened: true });
    }
    if (action !== 'open') {
      clock = record.idle;
      clock.begin(action === 'navigate' && minutes !== undefined ? minutes : undefined);
      if (action === 'navigate' && minutes !== undefined) record.companion?.updateIdleHint();
    }
    const label = inspect ? '正在检查' : action === 'scroll' ? (args.direction === 'up' ? '正在向上滚动' : '正在向下滚动') : labels.get(action);
    const caption = label && record.companion ? record.companion.describe(label,operator) : label;
    const value = action === 'fill' ? args.text : args.direction === 'up' ? -1 : 1;
    finish ??= record.companion?.start(caption,turnId,action);
    const run = async () => driver.invokeFunctionRaw(sid,input.id,perform.toString(),ref,action,value,record.origin,caption,Boolean(record.companion || record.openedInEditor));
    let detail = '';
    if (action === 'navigate') {
      const navUrl = checkedUrl(args.url,filter);
      await input.model.loadURL(navUrl.href);
      check();
      await driver.waitForPageAndGetSummary(sid,input.id,navUrl.href,8000);
      record.origin = checkedUrl(input.url || navUrl.href,filter).origin;
    } else if (action === 'back' || action === 'forward' || action === 'reload') {
      if (action === 'back') { if (!input.model.canGoBack) throw new Error('没有可后退的历史记录。'); await input.model.goBack(); }
      else if (action === 'forward') { if (!input.model.canGoForward) throw new Error('没有可前进的历史记录。'); await input.model.goForward(); }
      else await input.model.reload(false);
      await new Promise(r => setTimeout(r, 350));
      record.origin = checkedUrl(input.url,filter).origin;
    } else if (action === 'open' || (action === 'read' && !inspect)) {
      // Opening a tab updates the title and progress line only.
      if (action === 'read' && (!record.companion || record.companion.mounted || input.model?.visible)) void run().catch(() => {});
    } else {
      let done;
      try { done = await run(); }
      catch { throw new Error(inspect ? '元素已变化，请重新读取页面。' : '操作结果不确定，请先 read 核对，勿重复提交。'); }
      if (!done) throw new Error('页面或目标不可用，或该字段不允许填写。');
      if (ref && typeof done === 'object') {
        ensureVisible();
        record.companion?.indicate(caption,done,action);
        if (inspect) detail = ` · ${done.role}：${done.visible ? (done.covered ? '中心被遮挡' : '视口内可见') : '当前视口不可见'}，${done.disabled ? '已禁用' : '未标记禁用'}`;
      }
    }
    ensureVisible();
    let snapshot;
    try {
      snapshot = await driver.getSummary(sid,input.id);
    } catch (snapErr) {
      if (action === 'open' && pages.get(input.id) === record && input.model?.sharingState === 'shared') {
        const currentUrl = input.model?.url || input.url || args.url || '';
        const currentTitle = input.model?.title || input.title || '';
        snapshot = `页面已打开（${currentTitle || currentUrl}），内容仍在加载中，可稍后用 read 获取完整页面快照。`;
      } else {
        throw snapErr;
      }
    }
    if (record.isInstanceSession && (action === 'click' || action === 'fill' || action === 'open' || action === 'navigate')) {
      void views.exportSessionCookies?.(input.id).then(list => { if (Array.isArray(list) && list.length) record.cachedCookies = list; }).catch(() => {});
    }
    ensureVisible();
    const hint = action === 'open' ? ` · 闲置 ${clock.minutes} 分钟后自动关闭` : '';
    return {page_id:input.id,idle_minutes:clock.minutes,status:`已执行 ${action}${ref ? ' · '+ref : ''}${detail}${hint}`,snapshot:String(snapshot).slice(0,16000)};
  } finally {
    jobs.delete(session);
    clock?.end();
    finish?.();
  }
});

CommandsRegistry.registerCommand('_allde.closeInstanceBrowserViews', async (accessor, targetInstanceId, syncCookiesFirst = true) => {
  if (typeof targetInstanceId !== 'string' || !targetInstanceId) return 0;
  const views = accessor.get(IBrowserViewWorkbenchService);
  const commandService = accessor.get(ICommandService);
  const needle = targetInstanceId.toLowerCase();
  const matched = [...pages.values()].filter(r => r.instanceId && r.instanceId.toLowerCase() === needle);
  for (const r of matched) {
    if (syncCookiesFirst && r.isInstanceSession && r.proxyLease && typeof views.exportSessionCookies === 'function') {
      const latest = await views.exportSessionCookies(r.input.id).catch(() => null);
      if (Array.isArray(latest) && latest.length) {
        r.cachedCookies = latest;
        await commandService.executeCommand('_allde.syncProxyLeaseCookies', r.proxyLease, latest).catch(() => {});
      }
    }
    try { r.input.dispose(); } catch {}
  }
  return matched.length;
});

// Serialized by the browser driver. Never navigate or activate the native
// top layer to capture a frame; drop captures that straddle navigation.
async function previewFrame(page, site) {
  const before = page.url();
  const width = await page.evaluate(origin => location.origin === origin && document.body ? document.documentElement.scrollWidth : 0,site);
  if (!width) return;
  const bytes = await page.screenshot({type:'jpeg',quality:76,scale:'css',timeout:2200,
    style:':root { scrollbar-width:thin!important; scrollbar-color:rgba(128,128,128,.45) transparent!important; }'});
  if (page.url() === before) return {width,jpeg:bytes.toString('base64')};
}
