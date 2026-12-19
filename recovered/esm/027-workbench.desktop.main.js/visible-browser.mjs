import { CommandsRegistry } from './module-0087.mjs';
import { registerCompanionPage } from './allde-companion.mjs';
import { URI } from './module-0032.mjs';
import { IEditorService } from './module-0934.mjs';
import { IBrowserViewWorkbenchService } from './module-1243.mjs';
import { IAgentNetworkFilterService } from './module-1241.mjs';
import { IPlaywrightService } from './module-3939.mjs';
import { getAgentBrowserViewCreationDefaults } from './module-1237.mjs';

const labels = new Map([
  ['open', '正在查看新页面'], ['read', '正在阅读页面'],
  ['hover', '正在悬停'], ['click', '正在点击'], ['fill', '正在填写'], ['scroll', '正在滚动']
]);
const targeted = new Set(['hover', 'click', 'fill']);

// Serialized as a single driver operation. UI observes the action, not vice versa.
async function perform(page, ref, action, value, origin, caption, docked) {
  function paint(el, data) {
    if (!el.isConnected || document.hidden || location.origin !== data.origin) return;
    const key = Symbol.for('allde.visibleBrowser.marker.passive');
    const old = window[key];
    if (old?.parentNode === document.documentElement && old.hasAttribute('data-allde-pointer')) old.remove();
    const host = document.createElement('div');
    host.setAttribute('aria-hidden','true');
    host.setAttribute('data-allde-pointer','');
    host.inert = true;
    host.style.cssText = 'all:initial!important;display:block!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;overflow:hidden!important';
    const root = host.attachShadow({mode:'closed'});
    const add = (style, text = '') => {
      const node = document.createElement('div');
      node.style.cssText = 'position:absolute;box-sizing:border-box;pointer-events:none;' + style;
      node.textContent = text;
      root.append(node);
      return node;
    };
    const box = add('border:1px solid #007acc;border-radius:2px');
    const cursor = add('width:13px;height:17px;background:#007acc;clip-path:polygon(0 0,100% 60%,61% 64%,79% 94%,58% 100%,39% 70%,8% 94%)');
    const role = el.matches('button,[role=button]') ? '按钮' : el.matches('a,[role=link]') ? '链接' : el.matches('input,textarea,[contenteditable=true]') ? '输入框' : '元素';
    const pill = add('width:max-content;max-width:calc(100vw - 12px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#eee;background:#252526;border:1px solid #555;border-radius:2px;padding:2px 6px;font:12px/18px system-ui,sans-serif', 'AI ' + data.caption + (data.target ? role : ''));
    let frame;
    const clear = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',clear);
      window.removeEventListener('pagehide',clear);
      host.remove();
      if (window[key] === host) delete window[key];
    };
    const timer = setTimeout(clear,1800);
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
      const py = top > 43 ? top-39 : bottom+9;
      move(pill,Math.max(6,Math.min(innerWidth-pill.offsetWidth-6,x-pill.offsetWidth/2)),Math.max(5,Math.min(innerHeight-36,py)));
    };
    if (data.target) {
      track();
    } else {
      // Page-level activity has no specific element to point at.
      box.hidden = cursor.hidden = true;
      move(pill,12,12);
    }
    if (host.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      host.animate([{opacity:1,offset:.78},{opacity:0}],{duration:1800,fill:'forwards'});
    }
  }

  function allowed(el, data) {
    if (!el.isConnected || location.origin !== data.origin || (document.hidden && !data.docked)) return false;
    if (data.action !== 'fill') return true;
    return el.matches('textarea,input:not([type]),input[type=text],input[type=search],input[type=email],[contenteditable=true]') &&
      !/password|passcode|one-time-code|cc-|otp|密码|验证码|银行卡/i.test([el.name,el.autocomplete,el.id,el.placeholder,el.getAttribute('aria-label')].join(' '));
  }

  const hint = {origin,caption,target:!!ref};
  const loc = page.locator(ref ? `aria-ref=${ref}` : 'html');
  if (action === 'open' || (action === 'read' && !ref)) {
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
    if (!docked) drawing = node.evaluate(paint,hint).catch(() => {});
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
CommandsRegistry.registerCommand('_allde.visibleBrowser', async (accessor, session, request, args, chat = '', turnId = '') => {
  const pending = jobs.get(session);
  if (args === null) {
    if (pending && pending.session === session && pending.request === request) pending.cancelled = true;
    return;
  }
  if (pending) throw new Error('请等待当前可视浏览器操作完成。');
  const action = args?.action;
  if (typeof session !== 'string' || !/^[a-f0-9]{64}$/.test(session) || !labels.has(action)) throw new Error('无效的浏览器请求。');
  const inspect = action === 'read' && args.ref != null;
  const ref = targeted.has(action) || inspect ? args.ref : '';
  if ((targeted.has(action) || inspect) && (typeof ref !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(ref))) throw new Error('需要最新快照中的元素 ref。');
  if (action === 'fill' && (typeof args.text !== 'string' || args.text.length > 2000)) throw new Error('请提供不超过 2000 字符的普通文本。');
  const views = accessor.get(IBrowserViewWorkbenchService);
  const editors = accessor.get(IEditorService);
  const driver = accessor.get(IPlaywrightService);
  const filter = accessor.get(IAgentNetworkFilterService);
  const job = {session,request,cancelled:false};
  jobs.set(session,job);
  let finish;
  const check = () => {
    if (job.cancelled || !views.isSharingAvailable) throw new Error('已取消或共享不可用，请检查聊天代理及 workbench.browser.enableChatTools。');
  };
  try {
    check();
    let record = pages.get(args.page_id);
    if (action === 'open') {
      const url = checkedUrl(args.url,filter);
      const sid = 'allde-browser:/' + crypto.randomUUID();
      // An agent-only page belongs to the conversation, not an editor group.
      const input = await views.createBrowserView({...getAgentBrowserViewCreationDefaults(sid),openSource:'cdpCreated'}, chat ? undefined : {pinned:true,preserveFocus:true});
      record = {session,sid,input,chat,origin:url.origin};
      pages.set(input.id,record);
      const forget = () => {
        if (!pages.delete(input.id)) return;
        record.companion?.dispose();
      };
      input.onWillDispose(forget);
      input.model.onDidChangeSharingState(() => { if (input.model?.sharingState !== 'shared') forget(); });
      try {
        check();
        if (chat) {
          await input.model.setVisible(false);
          // Keep desktop layout independent of the width of either preview host.
          const layout = width => input.model.layout({windowId:window.vscodeWindowId,x:0,y:0,width,height:Math.round(width*0.625),zoomFactor:1,cornerRadius:0});
          let width = 1440;
          await layout(width);
          record.companion = registerCompanionPage(chat,input,() => input.dispose(),{
            valid:() => views.isSharingAvailable && pages.get(input.id) === record && input.model?.sharingState === 'shared' && checkedUrl(input.url,filter).origin === record.origin,
            reveal:() => editors.openEditor(input,{pinned:true,revealIfOpened:true}),
            frame:async () => {
              const shot = await driver.invokeFunctionRaw(sid,input.id,previewFrame.toString(),record.origin);
              if (shot && !input.model?.visible && !editors.visibleEditors.includes(input) && width < 1920 && shot.width > width+4 && !jobs.has(session)) {
                width = Math.min(1920,Math.ceil(shot.width));
                await layout(width);
              }
              return shot?.jpeg;
            }
          });
          finish = record.companion.start(labels.get(action),turnId);
        }
        check();
        await input.model.loadURL(url.href);
        await driver.waitForPageAndGetSummary(sid,input.id,url.href,8000);
      } catch (error) {
        if (chat && pages.has(input.id)) input.dispose();
        throw error;
      }
    }
    if (!record || record.session !== session || record.chat !== chat) throw new Error('此页已关闭或不属于本对话，请用 open 新建页面。');
    const {input,sid,origin} = record;
    const ensureShared = () => {
      check();
      if (pages.get(input.id) !== record || input.model?.sharingState !== 'shared') throw new Error('页面已关闭或不再共享。');
      if (checkedUrl(input.url,filter).origin !== origin) throw new Error('页面已跨站，请用 open 打开新站点。');
    };
    const ensureVisible = () => {
      ensureShared();
      if (!record.companion && !editors.visibleEditors.includes(input)) throw new Error('标签不可见，已停止操作。');
    };
    ensureVisible();
    const caption = inspect ? '正在检查' : action === 'scroll' ? (args.direction === 'up' ? '正在向上滚动' : '正在向下滚动') : labels.get(action);
    const value = action === 'fill' ? args.text : args.direction === 'up' ? -1 : 1;
    finish ??= record.companion?.start(caption,turnId);
    const run = async () => driver.invokeFunctionRaw(sid,input.id,perform.toString(),ref,action,value,origin,caption,!!record.companion);
    let detail = '';
    if (action === 'open' || (action === 'read' && !inspect)) {
      // The summary below is the read. Its result never depends on painting.
      if (!record.companion) void run().catch(() => {});
    } else {
      let done;
      try { done = await run(); }
      catch { throw new Error(inspect ? '元素已变化，请重新读取页面。' : '操作结果不确定，请先 read 核对，勿重复提交。'); }
      if (!done) throw new Error('页面或目标不可用，或该字段不允许填写。');
      if (ref && typeof done === 'object') {
        ensureVisible();
        record.companion?.indicate(caption,done);
        if (inspect) detail = ` · ${done.role}：${done.visible ? (done.covered ? '中心被遮挡' : '视口内可见') : '当前视口不可见'}，${done.disabled ? '已禁用' : '未标记禁用'}`;
      }
    }
    ensureVisible();
    const snapshot = await driver.getSummary(sid,input.id);
    ensureVisible();
    return {page_id:input.id,status:`已执行 ${action}${ref ? ' · '+ref : ''}${detail}`,snapshot:String(snapshot).slice(0,16000)};
  } finally { jobs.delete(session); finish?.(); }
});

// Serialized by the browser driver. Never navigate or activate the native
// top layer to capture a frame; drop captures that straddle navigation.
async function previewFrame(page, site) {
  const before = page.url();
  const width = await page.evaluate(origin => location.origin === origin && document.body ? document.documentElement.scrollWidth : 0,site);
  if (!width) return;
  const bytes = await page.screenshot({type:'jpeg',quality:76,timeout:2200,
    style:':root { scrollbar-width:thin!important; scrollbar-color:rgba(128,128,128,.45) transparent!important; }'});
  if (page.url() === before) return {width,jpeg:bytes.toString('base64')};
}
