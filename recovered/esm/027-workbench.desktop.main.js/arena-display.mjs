// A chat-owned projection. No backend URL, credential or browser session enters the renderer.
import { CommandsRegistry, ICommandService } from './module-0087.mjs';
import { URI } from './module-0032.mjs';
import { IBrowserViewWorkbenchService } from './module-1243.mjs';
import { IAgentNetworkFilterService } from './module-1241.mjs';
import { registerCompanionPage } from './allde-companion.mjs';

const projections = new Map();
const noopEvent = () => ({dispose(){}});
function emitter() {
  const subs = new Set();
  return {
    event: fn => { subs.add(fn); return {dispose() { subs.delete(fn); }}; },
    fire: val => { for (const fn of [...subs]) { try { fn(val); } catch {} } },
    clear: () => subs.clear()
  };
}
function projection(chat,id,title,commandService) {
  // Use the same on-demand surface in both the chat disclosure and companion.
  // Keep the frame in memory, never put a device image in a workspace URI.
  const isDevice = title.startsWith('模拟器 · ');
  let source, closed = false, finish, timeout, lastPull = 0, idleMinutes = 10;
  const onTitle = emitter(), onNav = emitter(), onLoading = emitter();
  const resetIdle = () => {
    if (closed) return;
    clearTimeout(timeout);
    timeout = setTimeout(() => close(true), idleMinutes * 60000);
  };
  const interact = async payload => {
    if (closed || !commandService) return false;
    resetIdle();
    try { return await commandService.executeCommand('_allde.arenaInteract', id, payload); }
    catch { return false; }
  };
  const io = {
    valid: () => !closed,
    frame: async () => { lastPull = Date.now(); return source; },
    reveal: async () => { if (!closed) view.refresh?.(); },
    touch: resetIdle,
    idleMinutes: () => idleMinutes,
    interact
  };
  const model = {
    title, url:'', visible:false, sharingState:'shared', interactive:true,
    canGoBack:false, canGoForward:false, loading:false,
    onDidChangeTitle:onTitle.event, onDidChangeFavicon:noopEvent, onDidNavigate:onNav.event,
    onDidChangeLoadingState:onLoading.event, onDidChangeSharingState:noopEvent, onDidChangeUrl:onNav.event,
    async setVisible(value){this.visible=!!value&&!closed;},
    async goBack(){ await interact(isDevice ? {type:'key',key:'back'} : {type:'back'}); },
    async goForward(){ if (!isDevice) await interact({type:'forward'}); },
    async reload(){ await interact({type:'reload'}); },
    async stop(){ await interact({type:'reload'}); }
  };
  const input = {id,model,arenaDevice:isDevice,url:'',getName:()=>model.title||title,isDisposed:()=>closed,onWillDispose:noopEvent,dispose:() => close(true)};
  const view = registerCompanionPage(chat,input,() => close(true),io);
  function close(notifyBackend = false){
    if(closed)return;
    closed=true; clearTimeout(timeout); projections.delete(id);
    source=undefined;model.sharingState='private';
    onTitle.clear(); onNav.clear(); onLoading.clear();
    finish?.(); view.dispose();
    if(notifyBackend && commandService) void commandService.executeCommand('_allde.arenaInteract', id, {type:'close'}).catch(() => {});
  }
  return {chat,close:() => close(false),update(data){
    if(data.probe)return Date.now()-lastPull<4500?'active':'idle';
    if(Number.isInteger(data.idleMinutes)&&data.idleMinutes>=1&&data.idleMinutes<=1440){
      idleMinutes=data.idleMinutes;
      view.updateIdleHint?.();
    }
    if(!data.passive)resetIdle();
    let metaChanged = false;
    if(typeof data.pageUrl==='string'&&data.pageUrl!==model.url){model.url=input.url=data.pageUrl;metaChanged=true;}
    if(typeof data.title==='string'&&data.title&&data.title.slice(0,180)!==model.title){model.title=data.title.slice(0,180);metaChanged=true;}
    if(typeof data.canGoBack==='boolean'&&data.canGoBack!==model.canGoBack){model.canGoBack=data.canGoBack;metaChanged=true;}
    if(typeof data.canGoForward==='boolean'&&data.canGoForward!==model.canGoForward){model.canGoForward=data.canGoForward;metaChanged=true;}
    if(typeof data.loading==='boolean'&&data.loading!==model.loading){model.loading=data.loading;onLoading.fire({loading:model.loading});}
    if(metaChanged){onTitle.fire({title:model.title});onNav.fire({url:model.url,title:model.title,canGoBack:model.canGoBack,canGoForward:model.canGoForward});}
    if(data.create || data.caption !== undefined){
      finish?.();
      const cap = view.describe(data.caption || '',data.operator);
      finish=view.start(cap,data.turn,data.action);
      if(data.facts)view.indicate(cap,data.facts,data.action);
    }else if(data.facts&&data.indicateCaption){
      view.indicate(view.describe(data.indicateCaption,data.operator),data.facts,data.action);
    }
    if(data.jpeg){
      if(typeof data.jpeg!=='string'||data.jpeg.length>16000000||! /^(?:\/9j\/|iVBORw0KGgo)/.test(data.jpeg))throw Error('画面格式不支持');
      source = data.jpeg.startsWith('/') ? data.jpeg : new Blob([Uint8Array.from(atob(data.jpeg), c => c.charCodeAt(0))], {type:'image/png'});
      view.refresh?.();
    }
    if(data.done){finish?.();finish=undefined;}
    return true;
  }};
}
CommandsRegistry.registerCommand('_allde.arenaDisplay',(accessor,chat,id,data)=>{
  if(typeof chat!=='string'||!chat||!/^arena-[0-9a-f-]{36}$/.test(id))return false;
  let p=projections.get(id);
  if(p&&p.chat!==chat)return false;
  if(data?.close){p?.close();return true;}
  const filter=accessor.get(IAgentNetworkFilterService);
  if(data?.url&&!filter.isUriAllowed(URI.parse(data.url)))throw Error('当前工作区不允许访问该网址');
  if(data?.checkUrl)return true;
  if(!accessor.get(IBrowserViewWorkbenchService).isSharingAvailable){p?.close();return false;}
  const commandService=accessor.get(ICommandService);
  if(!p&&data?.create){
    if(projections.size>=16)throw Error('可视会话已满，请先释放页面');
    p=projection(chat,id,String(data.title).slice(0,100),commandService);projections.set(id,p);
  }
  return p?.update(data)??false;
});
