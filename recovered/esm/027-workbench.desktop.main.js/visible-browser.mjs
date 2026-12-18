import { CommandsRegistry } from './module-0087.mjs';
import { IDialogService } from './module-0267.mjs';
import { URI } from './module-0032.mjs';
import { IEditorService } from './module-0934.mjs';
import { IBrowserViewWorkbenchService } from './module-1243.mjs';
import { IAgentNetworkFilterService } from './module-1241.mjs';
import { IPlaywrightService } from './module-3939.mjs';
import { getAgentBrowserViewCreationDefaults } from './module-1237.mjs';

const labels = new Map([
  ['open', '正在查看新页面'], ['read', '正在阅读页面'], ['focus', '正在查看'],
  ['hover', '正在悬停'], ['click', '正在点击'], ['fill', '正在填写'], ['scroll', '正在滚动']
]);
const targeted = new Set(['focus', 'hover', 'click', 'fill']);

// The driver serializes this function. Only static code and a validated aria-ref
// go to Playwright. No input values, model prose or site content in the marker.
async function point(page, ref, caption, origin) {
  const loc = page.locator(ref ? `aria-ref=${ref}` : 'html');
  if (ref) await loc.scrollIntoViewIfNeeded({timeout: 3000});
  return loc.evaluate((el, data) => {
    if (document.hidden || location.origin !== data.origin) return false;
    const key = Symbol.for('allde.visibleBrowser.marker');
    const old = window[key]?.host;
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
    const box = add('border:2px solid #16c8b2;border-radius:8px;box-shadow:0 0 0 1px #07384e99,0 0 0 5px #2adbc426,inset 0 0 0 1px #ffffffb0');
    const pulse = add('width:24px;height:24px;border-radius:50%;background:#2ceec886');
    const dot = add('width:12px;height:12px;border:2px solid white;border-radius:50%;background:#00b99d;box-shadow:0 1px 5px #05283e88');
    const role = el.matches('button,[role=button]') ? '按钮' : el.matches('a,[role=link]') ? '链接' : el.matches('input,textarea,[contenteditable=true]') ? '输入框' : '元素';
    const pill = add('width:max-content;max-width:calc(100vw - 12px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:white;background:#073941;border:1px solid #43e8cf;border-radius:16px;padding:5px 12px;box-shadow:0 3px 12px #06233950;font:600 12px/18px system-ui,"Microsoft YaHei",sans-serif', 'AI  ·  ' + data.caption + (data.target ? role : ''));
    document.documentElement.append(host);
    window[key] = {host, el};
    const clear = () => {
      host.remove();
      if (window[key]?.host === host) delete window[key];
    };
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      pulse.animate([{transform:'scale(.5)',opacity:1},{transform:'scale(1.6)',opacity:0}], {duration:850,iterations:3});
    }
    const move = (node, x, y) => { node.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`; };
    const track = () => {
      if (!el.isConnected || !host.isConnected || document.hidden) { clear(); return false; }
      const r = el.getBoundingClientRect();
      const left = data.target ? Math.max(4, r.left-4) : 5;
      const top = data.target ? Math.max(4, r.top-4) : 5;
      const bottom = data.target ? Math.min(innerHeight-4, r.bottom+4) : innerHeight-5;
      const right = data.target ? Math.min(innerWidth-4, r.right+4) : innerWidth-5;
      if (right <= left || bottom <= top || (data.target && (!r.width || !r.height))) { clear(); return false; }
      const x = data.target ? (left+right)/2 : 22;
      const y = data.target ? (top+bottom)/2 : 27;
      move(box,left,top);
      box.style.width = `${right-left}px`;
      box.style.height = `${bottom-top}px`;
      move(dot,x-6,y-6);
      move(pulse,x-12,y-12);
      const py = !data.target ? 12 : top > 43 ? top-39 : bottom+9;
      move(pill,Math.max(6,Math.min(innerWidth-pill.offsetWidth-6,data.target ? x-pill.offsetWidth/2 : 38)),Math.max(5,Math.min(innerHeight-36,py)));
      requestAnimationFrame(track);
      return true;
    };
    setTimeout(clear,2600);
    return track();
  }, {caption,origin,target:!!ref}, {timeout:3000});
}

async function perform(page, ref, action, value, origin) {
  const loc = page.locator(ref ? `aria-ref=${ref}` : 'html');
  const valid = await loc.evaluate((el, data) => {
    const marker = window[Symbol.for('allde.visibleBrowser.marker')];
    if (location.origin !== data.origin || document.hidden || !marker?.host?.isConnected || marker.el !== el) return false;
    if (data.action !== 'fill') return true;
    return el.matches('textarea,input:not([type]),input[type=text],input[type=search],input[type=email],[contenteditable=true]') &&
      !/password|passcode|one-time-code|cc-|otp|密码|验证码|银行卡/i.test([el.name,el.autocomplete,el.id,el.placeholder,el.getAttribute('aria-label')].join(' '));
  }, {origin,action}, {timeout:1500});
  if (!valid) return false;
  const options = {timeout:3000};
  if (action === 'click') await loc.click(options);
  if (action === 'hover') await loc.hover(options);
  if (action === 'fill') await loc.fill(value,options);
  if (action === 'scroll') await page.evaluate(sign => window.scrollBy({top:sign * innerHeight * .75,behavior:'instant'}),value);
  return true;
}

function checkedUrl(text, filter) {
  if (typeof text !== 'string' || text.length > 4096 || !/^https?:\/\//i.test(text)) throw new Error('仅支持完整 HTTP 或 HTTPS 网址。');
  const url = new URL(text);
  if (url.username || url.password || !filter.isUriAllowed(URI.parse(url.href))) throw new Error('不允许 AI 访问该网址。');
  return url;
}

const pages = new Map();
let pending;
CommandsRegistry.registerCommand('_allde.visibleBrowser', async (accessor, session, request, args) => {
  if (args === null) {
    if (pending && pending.session === session && pending.request === request) pending.cancelled = true;
    return;
  }
  if (pending) throw new Error('请等待当前可视浏览器操作完成。');
  const action = args?.action;
  if (typeof session !== 'string' || !/^[a-f0-9]{64}$/.test(session) || !labels.has(action)) throw new Error('无效的浏览器请求。');
  const ref = targeted.has(action) ? args.ref : '';
  if (targeted.has(action) && (typeof ref !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(ref))) throw new Error('需要最新快照中的元素 ref。');
  if (action === 'fill' && (typeof args.text !== 'string' || args.text.length > 2000)) throw new Error('请提供不超过 2000 字符的普通文本。');
  const views = accessor.get(IBrowserViewWorkbenchService);
  const editors = accessor.get(IEditorService);
  const driver = accessor.get(IPlaywrightService);
  const filter = accessor.get(IAgentNetworkFilterService);
  const dialogs = accessor.get(IDialogService);
  const job = pending = {session,request,cancelled:false};
  const check = () => {
    if (job.cancelled || !views.isSharingAvailable) throw new Error('已取消或共享不可用，请检查聊天代理及 workbench.browser.enableChatTools。');
  };
  try {
    check();
    let record = pages.get(args.page_id);
    if (action === 'open') {
      const url = checkedUrl(args.url,filter);
      const answer = await dialogs.confirm({type:'info',message:'允许 AI 在新标签页中查看并操作此站点？',
        detail:`${url.origin}\n\nAI 可读取网页、点击和填写普通文本。新标签使用临时浏览环境。关闭标签或取消共享可停止后续操作。`,primaryButton:'允许并打开'});
      if (!answer.confirmed) throw new Error('用户未允许此页面，请停止。');
      check();
      const sid = 'allde-browser:/' + crypto.randomUUID();
      const input = await views.createBrowserView({...getAgentBrowserViewCreationDefaults(sid),initialUrl:url.href,openSource:'cdpCreated'}, {pinned:true,preserveFocus:true});
      record = {session,sid,input,origin:url.origin};
      pages.set(input.id,record);
      const forget = () => { pages.delete(input.id); };
      input.onWillDispose(forget);
      input.model.onDidChangeSharingState(() => { if (input.model?.sharingState !== 'shared') forget(); });
      await driver.waitForPageAndGetSummary(sid,input.id,url.href,8000);
    }
    if (!record || record.session !== session) throw new Error('此对话没有该页的授权，请用 open 新建页面。');
    const {input,sid,origin} = record;
    const ensureShared = () => {
      check();
      if (pages.get(input.id) !== record || input.model?.sharingState !== 'shared') throw new Error('页面已关闭或不再共享。');
      if (checkedUrl(input.url,filter).origin !== origin) throw new Error('页面已跨站，请单独打开并授权新站点。');
    };
    ensureShared();
    if (!editors.visibleEditors.includes(input)) await editors.openEditor(input,{pinned:true,preserveFocus:true,revealIfOpened:true});
    const ensureVisible = () => {
      ensureShared();
      if (!editors.visibleEditors.includes(input)) throw new Error('标签不可见，已停止操作。');
    };
    ensureVisible();
    const caption = action === 'scroll' ? (args.direction === 'up' ? '正在向上滚动' : '正在向下滚动') : labels.get(action);
    const marked = await driver.invokeFunctionRaw(sid,input.id,point.toString(),ref,caption,origin);
    if (!marked) throw new Error('无法显示目标焦点，请重新查看页面。');
    // Show the target before a navigation can replace the document.
    await new Promise(resolve => setTimeout(resolve,670));
    ensureVisible();
    if (['click','fill','hover','scroll'].includes(action)) {
      const value = action === 'fill' ? args.text : args.direction === 'up' ? -1 : 1;
      let done;
      try { done = await driver.invokeFunctionRaw(sid,input.id,perform.toString(),ref,action,value,origin); }
      catch { throw new Error('操作结果不确定，请先 read 核对，勿重复提交。'); }
      if (!done) throw new Error('焦点已失效或不允许填写该字段，已停止。');
    }
    ensureVisible();
    const snapshot = await driver.getSummary(sid,input.id);
    ensureVisible();
    return {page_id:input.id,status:`已执行 ${action}${ref ? ' · '+ref : ''}`,snapshot:String(snapshot).slice(0,16000)};
  } finally { pending = undefined; }
});
