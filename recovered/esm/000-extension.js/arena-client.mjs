import * as vscode from 'vscode';
import { connect } from 'node:net';
import { promises as fs } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { setTimeout as pause } from 'node:timers/promises';

const pipe='\\\\.\\pipe\\AllDe.Arena.Desktop.v1';
// Current-user pipe. The host never imports the manager's generic control token.
function exchangeOnce(route,body,signal){
  signal?.throwIfAborted();
  return new Promise((resolve,reject)=>{
    let done=false,size=0,connected=false; const chunks=[];
    const stream=connect(pipe);
    const finish=(e,v,retryable=false)=>{
      if(done)return; done=true;stream.destroy();signal?.removeEventListener('abort',abort);
      if(e){const err=Error(e);err.retryable=retryable;reject(err);}else resolve(v);
    };
    const abort=()=>finish('Arena 请求已取消');
    signal?.addEventListener('abort',abort,{once:true});
    stream.setTimeout(180000,()=>finish('模型助手响应超时'));
    stream.on('error',err=>finish('无法连接本机 Arena，请检查管理器版本及其外部控制授权。',undefined,!connected||['EBUSY','EAGAIN','ENOENT'].includes(err?.code)));
    stream.on('connect',()=>{connected=true;stream.write(JSON.stringify({route,body:body??null})+'\n');});
    stream.on('data',chunk=>{
      if((size+=chunk.length)>20000000)return finish('响应超限');
      chunks.push(chunk);
      if(chunk.includes(10)){
        try{
          const r=JSON.parse(Buffer.concat(chunks).toString());
          if(r.ok!==true)return finish(r.reason||'Arena 拒绝操作');
          finish(null,r.value);
        }catch{finish('Arena 返回格式无效');}
      }
    });
    stream.on('close',()=>finish('Arena 连接中断，请先确认操作结果',undefined,size===0));
  });
}
async function exchange(route,body,signal){
  for(let attempt=0;;attempt++){
    try{return await exchangeOnce(route,body,signal);}
    catch(err){
      if(!err?.retryable||attempt>=6||signal?.aborted)throw err;
      await pause(35*(attempt+1),undefined,{signal});
    }
  }
}
export async function backend(signal){
  const info=await exchange('/status',undefined,signal);
  if(info?.app!=='ArenaCompanion'||info.protocol!==1)throw Error('不兼容的本机控制协议');
  return (route,body,s)=>exchange(route,body,s);
}
export async function validateUrl(chat,id,raw){
  let url;try{url=new URL(raw);}catch{throw Error('需要完整网址');}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!await vscode.commands.executeCommand('_allde.arenaDisplay',chat,id,{checkUrl:true,url:url.href}))throw Error('网址不允许');
  return url.href;
}
const text=v=>String(v??'').slice(0,128);
export async function resources(a,signal,chat,id){
  if(a.action==='download')return download(a.url,signal,chat,id);
  const call=await backend(signal);
  if(a.action==='status')return call('/status',undefined,signal);
  if(a.action==='devices'){
    const r=await call('/emulators',undefined,signal);
    return r.emulators.map(d=>({name:(d.platform==='ios'?'ios:':'')+text(d.name),status:text(d.status),running:!!d.running,booted:d.booted!==undefined?!!d.booted:!!d.running,platform:d.platform||'android',screen:text(d.screen),grpcPort:Number(d.grpcPort||0)}));
  }
  if(a.action==='instances'){
    const r=await call('/instances',undefined,signal);
    const filter=a.query?.trim().toLowerCase();
    const rows=r.filter(i=>!filter||[i.id,i.name,i.displayName,i.category,i.colorCategory,i.note,i.site].some(v=>String(v??'').toLowerCase().includes(filter)));
    const start=a.offset??0;
    return {total:rows.length,instances:rows.slice(start,start+(a.limit??50)).map(({id,name,displayName,site,running,controllable,category,colorCategory,note})=>({id,name,displayName,site,running,controllable,category,colorCategory,note}))};
  }
  if(['runtime','environment','instance_start','instance_stop','instance_restart','instance_focus','instance_switch_node','instance_rename','instance_note','instance_command'].includes(a.action)&&!a.instance)throw Error('请先指定实例 ID 或唯一名称 instance');
  if(['instance_start','instance_stop','instance_restart','instance_focus'].includes(a.action)){
    const list=await call('/instances',undefined,signal);
    const exact=list.filter(i=>i.id===a.instance);
    const matches=exact.length?exact:list.filter(i=>i.name===a.instance||i.displayName===a.instance);
    if(matches.length!==1||!matches[0].id)throw Error('实例名称不存在或不唯一，请先用 instances 查询确认');
    const resolvedId=matches[0].id;
    let closedBrowserTabs=0;
    if(a.action==='instance_stop'||a.action==='instance_restart'){
      closedBrowserTabs=Number(await vscode.commands.executeCommand('_allde.closeInstanceBrowserViews',resolvedId,true).catch(()=>0))||0;
      if(closedBrowserTabs>0)await pause(180,undefined,{signal});
    }
    const r=await call('/'+a.action,{instance:resolvedId,background:a.background??true,force:a.force??true},signal);
    return (a.action==='instance_stop'||a.action==='instance_restart')?{...r,closedBrowserTabs}:r;
  }
  if(a.action==='instance_switch_node'){
    return call('/instance_switch_node',{instance:a.instance,node:a.node},signal);
  }
  if(a.action==='instance_create'){
    if(!a.name?.trim())throw Error('请提供新实例名称 name');
    return call('/instance_create',{name:a.name.trim(),site:a.site,start:a.start??false,background:a.background??true},signal);
  }
  if(a.action==='instance_rename'){
    if(!a.name?.trim())throw Error('请提供新名称 name');
    return call('/instance_rename',{instance:a.instance,name:a.name.trim()},signal);
  }
  if(a.action==='instance_note'){
    return call('/instance_note',{instance:a.instance,note:a.note??''},signal);
  }
  if(a.action==='instance_command'){
    if(!a.command?.trim())throw Error('请指定实例命令 command（如 status / balance.refresh / route.check / records）');
    let input={};
    if(a.arguments_json){
      try{input=JSON.parse(a.arguments_json);}catch{throw Error('arguments_json 必须为有效 JSON 对象');}
      if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length>32)throw Error('只允许最多 32 个具名参数');
    }
    return call('/instance_command',{instance:a.instance,command:a.command.trim(),input},signal);
  }
  if(a.action==='logs')return call('/logs',{instance:a.instance},signal);
  if(a.action==='log_read'){
    if(!a.instance&&!a.entry)throw Error('请提供 instance（读取该实例运行记录）或 entry（读取模式日志文件名）');
    return call('/log_read',{instance:a.instance,entry:a.entry,limit:a.limit??80},signal);
  }
  if(a.action==='archive_read'&&!a.entry)throw Error('需要检索结果中的 entry');
  if(['plugin','plugin_search','plugin_call'].includes(a.action)&&!a.plugin)throw Error('需要指定插件 ID 或名称');
  if(a.action==='plugin_call'){
    if(!a.entry)throw Error('请指定插件动作 entry（例如 models / usage / checkin 或插件声明的工具名）');
    let input;
    try { input=JSON.parse(a.arguments_json??'{}'); } catch { throw Error('arguments_json 必须为有效 JSON 对象'); }
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length>32)throw Error('只允许最多 32 个具名参数');
    return call('/plugin_call',{plugin:a.plugin,entry:a.entry,input},signal);
  }
  if(a.action==='plugin_search'&&(!a.entry||!a.query?.trim()))throw Error('需要搜索项 entry 和检索词 query');
  const {instance,node,plugin,query,entry,offset,limit}=a;
  return call('/'+a.action,{instance,node,plugin,query,entry,offset,limit},signal);
}

// HTTPS only, pinned public IPv4 per hop, no cookies, no executable extensions,
// falls back to temp downloads folder when no workspace folder is open.
async function download(raw,signal,chat,id){
  const root=vscode.workspace.workspaceFolders?.[0]?.uri;
  let dir;
  if(root?.scheme==='file')dir=root.fsPath;
  else{dir=join(tmpdir(),'allde-downloads');await fs.mkdir(dir,{recursive:true});}
  const stop=AbortSignal.any([AbortSignal.timeout(120000),...(signal?[signal]:[])]);
  for(let n=0;n<6;n++){
    const url=new URL(await validateUrl(chat,id,raw));
    if(url.protocol!=='https:'||url.port)throw Error('仅允许公开 HTTPS 文件');
    const {address}=await lookup(url.hostname,{family:4});
    const [a,b]=address.split('.').map(Number);
    if(!a||[10,127].includes(a)||a>=224||a===169&&b===254||a===192&&[0,168].includes(b)||a===172&&b>=16&&b<=31||a===100&&b>=64&&b<=127||a===198&&[18,19].includes(b))throw Error('拒绝非公网下载');
    const res=await new Promise((resolve,reject)=>get(url,{agent:false,family:4,signal:stop,lookup:(_,opts,cb)=>cb(null,address,4)},resolve).on('error',()=>reject(Error('下载中断'))));
    if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location){res.destroy();raw=new URL(res.headers.location,url).href;continue;}
    const max=128*1024*1024;
    if(res.statusCode!==200||Number(res.headers['content-length'])>max){res.destroy();throw Error('资源不可用或超过 128 MiB');}
    const ext=extname(url.pathname).toLowerCase();
    const type=/^\.(?:png|webp|jpe?g|gif|pdf|zip|gz|mp[34]|mov|webm|wav|txt|csv|json|docx|xlsx|pptx)$/.test(ext)?ext:'.bin';
    const path=join(dir,'arena-'+randomUUID()+type);
    let file,bytes=0;const digest=createHash('sha256');
    try{
      file=await fs.open(path,'wx',0o600);
      for await(const buf of res){stop.throwIfAborted();if((bytes+=buf.length)>max)throw Error('超出下载限制');digest.update(buf);await file.writeFile(buf);}
      if(!res.complete||vscode.workspace.isTrusted===false)throw Error('未完整下载');
      stop.throwIfAborted();await file.close();return {path,bytes,sha256:digest.digest('hex')};
    }catch{res.destroy();if(file){await file.close().catch(()=>{});await fs.unlink(path).catch(()=>{});}throw Error('下载未完成，请检查连接和目录权限');}
  }
  throw Error('重定向过多');
}

// Only the target created for this conversation is controllable. No arbitrary
// protocol methods or expressions cross the model-tool boundary.
function cdp(address,signal){
  const url=new URL(address);
  if(url.protocol!=='ws:'||url.hostname!=='127.0.0.1'||!url.port||!/^\/devtools\/(page|browser)\/[\w-]+$/.test(url.pathname))throw Error('实例未返回可用的本地页面');
  return new Promise((resolve,reject)=>{
    const socket=new WebSocket(url);let serial=0;const waiting=new Map(),listeners=new Set();
    const close=()=>{try{socket.close();}catch{};};
    const fail=()=>{for(const f of waiting.values())f(null);waiting.clear();listeners.clear();reject(Error('页面连接已断开'));};
    socket.addEventListener('close',fail);socket.addEventListener('error',fail);
    const timed=setTimeout(close,12000);signal?.addEventListener('abort',close,{once:true});
    socket.onmessage=event=>{
      try{
        const m=JSON.parse(event.data);
        if(m.id!==undefined)waiting.get(m.id)?.(m);
        else if(m.method){for(const fn of [...listeners]){try{fn(m.method,m.params);}catch{}}}
      }catch{close();}
    };
    socket.onopen=()=>{
      clearTimeout(timed);signal?.removeEventListener('abort',close);
      function send(method,params={},s,sessionId){
        s?.throwIfAborted();
        return new Promise((yes,no)=>{
          const id=++serial;
          const abort=()=>finish(null),timer=setTimeout(abort,30000);
          function finish(m){waiting.delete(id);clearTimeout(timer);s?.removeEventListener('abort',abort);if(!m||m.error)no(Error('浏览器不支持操作或响应中断：'+method));else yes(m.result);}
          waiting.set(id,finish);s?.addEventListener('abort',abort,{once:true});
          try{socket.send(JSON.stringify({id,method,params,sessionId}));}catch{abort();}
        });
      }
      const onEvent=fn=>{listeners.add(fn);return ()=>listeners.delete(fn);};
      resolve({send,close,onEvent});
    };
  });
}
// Executed in a dedicated isolated world, never in the site's JS namespace.
function elements(action,origin,ref,value,serial){
  if(location.origin!==origin)throw Error('origin');
  const allowedInput=e=>!e.matches('input')||['','text','search','url','email','tel','number'].includes((e.getAttribute('type')||'').toLowerCase());
  const privateField=e=>!allowedInput(e)||/\b(?:password|passwd|cc-number|cc-csc|credit-?card)\b|密码|支付|信用卡|银行卡/i.test([e.autocomplete,e.name,e.id,e.placeholder,e.getAttribute('aria-label')].join(' '));
  const roleOf=e=>e.matches('button,[role=button]')?'按钮':e.matches('a,[role=link]')?'链接':e.matches('input,textarea,[contenteditable=true]')?'输入框':'元素';
  const inspectEl=e=>{
    const r=e.getBoundingClientRect(), style=getComputedStyle(e);
    const x=Math.max(0,r.left), y=Math.max(0,r.top);
    const w=Math.min(innerWidth,r.right)-x, h=Math.min(innerHeight,r.bottom)-y;
    const visible=w>0&&h>0&&style.visibility==='visible'&&style.opacity!=='0';
    const hit=visible&&document.elementFromPoint(x+w/2,y+h/2);
    return {role:roleOf(e),visible,disabled:!!(e.disabled||e.closest(':disabled,[aria-disabled=true],[inert]')),
      covered:visible&&(!hit||!e.contains(hit)),rect:visible&&innerWidth>0&&innerHeight>0?[x/innerWidth,y/innerHeight,w/innerWidth,h/innerHeight]:null};
  };
  if(action==='read'){
    if(ref){
      const target=globalThis.arenaRefs?.get(ref);
      if(!target?.isConnected||privateField(target))return false;
      const facts=inspectEl(target);
      const refs=globalThis.arenaRefs,items=[];
      for(const [k,el] of refs.entries()){
        if(!el?.isConnected||privateField(el))continue;
        items.push({ref:k,type:el.tagName,label:(el.getAttribute('aria-label')||el.placeholder||el.innerText||el.title||'').slice(0,100)});
        if(items.length>=120)break;
      }
      return {title:document.title.slice(0,128),url:location.href,text:(document.body?.innerText||'').slice(0,6000),items,facts};
    }
    const refs=globalThis.arenaRefs=new Map(),items=[];
    for(const el of document.querySelectorAll('a,button,input,textarea,select,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=combobox],[contenteditable=true]')){
      const box=el.getBoundingClientRect();if(!box.width||!box.height||privateField(el))continue;
      const key='e'+serial+'_'+refs.size;refs.set(key,el);
      items.push({ref:key,type:el.tagName,label:(el.getAttribute('aria-label')||el.placeholder||el.innerText||el.title||'').slice(0,100)});
      if(items.length>=120)break;
    }
    return {title:document.title.slice(0,128),url:location.href,text:(document.body?.innerText||'').slice(0,6000),items};
  }
  if(action==='scroll'){window.scrollBy(0,innerHeight*(value==='up'?-.75:.75));return {ok:true};}
  const el=globalThis.arenaRefs?.get(ref);
  if(!el?.isConnected||privateField(el)||el.disabled)return false;
  el.scrollIntoView({block:'center',behavior:'instant'});
  const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
  if(!el.contains(document.elementFromPoint(x,y)))return false;
  const facts=inspectEl(el);
  if(action==='fill'){
    const ce=el.matches('[contenteditable=true]');
    if((!el.matches('input,textarea')&&!ce)||el.readOnly)return false;
    el.focus();if(!el.isConnected||privateField(el)||document.activeElement!==el)return false;
    if(ce){el.textContent=value;}
    else{
      const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value')?.set;
      if(setter)setter.call(el,value);else el.value=value;
    }
    el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return {ok:true,facts};
  }
  if(action==='click')el.click();else el.dispatchEvent(new MouseEvent('mouseover',{bubbles:true,clientX:x,clientY:y}));
  return {ok:true,facts};
}
export async function pageDriver(p,a,signal){
  const fresh=a.mode==='isolated', isolated=a.mode==='node'||fresh;
  if((a.node&&a.instance)||(!isolated&&(!a.instance||a.node))||(!fresh&&isolated&&!a.node&&!a.instance))throw Error('指定唯一实例或节点，不能混用环境');
  const direct=fresh&&!a.node&&!a.instance;
  let instance=a.instance;
  if(instance){
    const list=await p.call('/instances',undefined,signal);
    const exact=list.filter(i=>i.id===instance);
    const matches=exact.length?exact:list.filter(i=>i.name===instance||i.displayName===instance);
    if(matches.length!==1||!matches[0].id)throw Error('实例名称不存在或不唯一，请用 instances 查询后指定 ID');
    instance=matches[0].id;
  }
  const target=await p.call('/open',{instance,node:a.node,url:a.url,isolated,temporary:direct,lease:p.id},signal);
  let conn,ctx,sid,world,serial=0,currentOrigin=new URL(a.url).origin;
  const send=(method,params,s)=>conn.send(method,params,s,sid);
  const dispose=async()=>{
    try{if(ctx)await conn.send('Target.disposeBrowserContext',{browserContextId:ctx});}finally{conn?.close();await p.call('/release',{lease:p.id},AbortSignal.timeout(5000));}
  };
  async function check(s){
    const {frameTree}=await send('Page.getFrameTree',{},s);
    const rawUrl=frameTree?.frame?.url||'';
    if(rawUrl.startsWith('chrome-error:')||rawUrl.startsWith('edge-error:'))throw Error('网页加载失败（连接中断或代理节点无法访问目标站点）');
    let url;try{url=new URL(rawUrl);}catch{throw Error('页面加载中');}
    if(!['http:','https:'].includes(url.protocol))throw Error('页面加载中');
    await validateUrl(p.chat,p.id,url.href);
    currentOrigin=url.origin;
    return frameTree.frame.id;
  }
  async function navState(s){
    try{
      const {currentIndex,entries}=await send('Page.getNavigationHistory',{},s);
      const cur=entries?.[currentIndex];
      return {url:cur?.url||'',title:(cur?.title||'').slice(0,128),canGoBack:currentIndex>0,canGoForward:currentIndex+1<(entries?.length||0)};
    }catch{return {url:'',title:'',canGoBack:false,canGoForward:false};}
  }
  async function dom(action,arg,s){
    const frameId=await check(s);
    if(action==='read'&&!arg.ref)world=(await send('Page.createIsolatedWorld',{frameId,worldName:p.id},s)).executionContextId;
    else if(!world)world=(await send('Page.createIsolatedWorld',{frameId,worldName:p.id},s)).executionContextId;
    const values=[action,currentOrigin,arg.ref,arg.text||arg.direction,++serial];
    const r=await send('Runtime.evaluate',{contextId:world,expression:`(${elements.toString()})(...${JSON.stringify(values)})`,returnByValue:true},s);
    if(!r.result?.value||r.exceptionDetails)throw Error('元素已失效或禁止操作，请重新读取');return r.result.value;
  }
  try{
    conn=await cdp(target.socket,signal);
    if(isolated){
      if(direct?target.temporary!==true:!/^http:\/\/127\.0\.0\.1:\d+$/.test(target.proxy))throw Error('未获得指定的隔离环境');
      const options=direct?{disposeOnDetach:true}:{disposeOnDetach:true,proxyServer:target.proxy,proxyBypassList:'<-loopback>'};
      ctx=(await conn.send('Target.createBrowserContext',options,signal)).browserContextId;
      if(!ctx)throw Error('浏览器无法隔离节点，不会改用默认环境');
      const {targetId}=await conn.send('Target.createTarget',{url:'about:blank',browserContextId:ctx,background:true},signal);
      sid=(await conn.send('Target.attachToTarget',{targetId,flatten:true},signal)).sessionId;
      if(!sid)throw Error('无法附加隔离页面');
    }
    await send('Page.enable',{},signal).catch(()=>{});
    const preTree=await send('Page.getFrameTree',{},signal).catch(()=>null);
    const curHref=preTree?.frame?.url||'';
    if(curHref!==a.url){
      const nav=await send('Page.navigate',{url:a.url},signal);
      if(nav.errorText&&nav.errorText!=='net::ERR_ABORTED')throw Error('网页无法打开（'+nav.errorText+'），请检查该实例绑定的代理节点连通性');
    }
    let lastCheckErr;
    for(let i=0;i<60;i++){
      try{
        await check(signal);
        const st=await send('Runtime.evaluate',{expression:'document.readyState',returnByValue:true},signal).catch(()=>null);
        if(!st||st.result?.value==='interactive'||st.result?.value==='complete'||i>=8)break;
      }catch(ce){
        lastCheckErr=ce;
        if(String(ce?.message||'').includes('网页加载失败'))throw ce;
      }
      await pause(250,undefined,{signal});
    }
    try{await check(signal);}catch(ce){throw lastCheckErr||ce;}
    return {dispose,send,onEvent:fn=>conn.onEvent(fn),async operate(b,s){
      await check(s);
      let actionFacts;
      if(['back','forward'].includes(b.action)){
        const {currentIndex,entries}=await send('Page.getNavigationHistory',{},s);
        const e=entries[currentIndex+(b.action==='back'?-1:1)];
        if(!e)throw Error('没有可前进或后退的历史记录');
        await validateUrl(p.chat,p.id,e.url);await send('Page.navigateToHistoryEntry',{entryId:e.id},s);
        await pause(300,undefined,{signal:s});await check(s);
      }else if(b.action==='reload'){await send('Page.reload',{},s);await pause(400,undefined,{signal:s});await check(s);}
      else if(!['open','read'].includes(b.action)){
        const actRes=await dom(b.action,b,s);
        actionFacts=actRes?.facts;
      }
      if(b.action!=='read')await pause(220,undefined,{signal:s});
      const snap=await dom('read',b.action==='read'?b:{},s);
      const nav=await navState(s);
      return {...nav,...snap,facts:actionFacts||snap.facts};
    },async interact(ev,s){
      await check(s);
      if(ev.type==='click'&&Number.isInteger(ev.x)&&Number.isInteger(ev.y)){
        const button=ev.button==='right'?'right':ev.button==='middle'?'middle':'left';
        const clickCount=ev.clickCount||1;
        await send('Input.dispatchMouseEvent',{type:'mousePressed',x:ev.x,y:ev.y,button,clickCount},s);
        await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:ev.x,y:ev.y,button,clickCount},s);
        await pause(140,undefined,{signal:s});
      }else if(ev.type==='wheel'&&Number.isInteger(ev.x)&&Number.isInteger(ev.y)){
        await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:ev.x,y:ev.y,deltaX:ev.deltaX||0,deltaY:ev.deltaY||0},s);
        await pause(90,undefined,{signal:s});
      }else if(ev.type==='text'&&ev.text){
        const safeFocus=await send('Runtime.evaluate',{expression:`(()=>{const e=document.activeElement;if(!e)return false;const t=(e.getAttribute?.('type')||'').toLowerCase();if(t==='password')return false;return !/\\b(?:password|passwd|cc-number|cc-csc|credit-?card)\\b|密码|支付|信用卡|银行卡/i.test([e.autocomplete,e.name,e.id,e.placeholder,e.getAttribute?.('aria-label')].join(' '));})()`,returnByValue:true},s);
        if(safeFocus?.result?.value===true){
          await send('Input.insertText',{text:String(ev.text).slice(0,1000)},s);
          await pause(80,undefined,{signal:s});
        }
      }else if(ev.type==='key'&&ev.key){
        const vk=({Enter:13,Backspace:8,Delete:46,Tab:9,Escape:27,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,PageUp:33,PageDown:34,End:35,Home:36})[ev.key]||0;
        await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:ev.key,code:ev.key,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk},s);
        if(ev.key==='Enter')await send('Input.dispatchKeyEvent',{type:'char',text:'\r',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13},s);
        await send('Input.dispatchKeyEvent',{type:'keyUp',key:ev.key,code:ev.key,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk},s);
        await pause(110,undefined,{signal:s});
      }else if(ev.type==='back'||ev.type==='forward'){
        const {currentIndex,entries}=await send('Page.getNavigationHistory',{},s);
        const e=entries?.[currentIndex+(ev.type==='back'?-1:1)];
        if(e){await validateUrl(p.chat,p.id,e.url);await send('Page.navigateToHistoryEntry',{entryId:e.id},s);await pause(280,undefined,{signal:s});}
      }else if(ev.type==='reload'){
        await send('Page.reload',{},s);await pause(320,undefined,{signal:s});
      }
      await check(s).catch(()=>{});
      return navState(s);
    },async frame(s){
      await check(s);const frame=await send('Page.captureScreenshot',{format:'jpeg',quality:76},s);await check(s);return frame.data;
    }};
  }catch(e){await dispose().catch(()=>{});throw e;}
}
