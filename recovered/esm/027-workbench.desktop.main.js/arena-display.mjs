// A chat-owned projection. No backend URL, credential or browser session enters the renderer.
import { CommandsRegistry } from './module-0087.mjs';
import { URI } from './module-0032.mjs';
import { IBrowserViewWorkbenchService } from './module-1243.mjs';
import { IAgentNetworkFilterService } from './module-1241.mjs';
import { registerCompanionPage } from './allde-companion.mjs';

const projections = new Map();
const noopEvent = () => ({dispose(){}});
function projection(chat,id,title) {
  // Use the same on-demand surface in both the chat disclosure and companion.
  // Keep the frame in memory, never put a device image in a workspace URI.
  let source, closed = false, finish, timeout, lastPull = 0;
  const io = {
    valid: () => !closed,
    frame: async () => { lastPull = Date.now(); return source; },
    reveal: async () => { if (!closed) view.refresh?.(); }
  };
  const model = {
    title, url:'', visible:false, sharingState:'shared',
    onDidChangeTitle:noopEvent,onDidChangeFavicon:noopEvent,onDidNavigate:noopEvent,
    onDidChangeSharingState:noopEvent,onDidChangeUrl:noopEvent,
    async setVisible(value){this.visible=!!value&&!closed;}
  };
  const input = {id,model,arenaDevice:title.startsWith('模拟器 · '),url:'',getName:()=>title,isDisposed:()=>closed,onWillDispose:noopEvent,dispose:close};
  const view = registerCompanionPage(chat,input,close,io);
  function close(){
    if(closed)return;
    closed=true; clearTimeout(timeout); projections.delete(id);
    source=undefined;model.sharingState='private';
    finish?.(); view.dispose();
  }
  return {chat,close,update(data){
    if(data.probe)return Date.now()-lastPull<4500?'active':'idle';
    if(!data.passive){clearTimeout(timeout); timeout=setTimeout(close, 300000);}
    if(data.create || data.caption){
      finish?.();
      finish=view.start(view.describe(data.caption || '',data.operator),data.turn,data.action);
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
  if(!p&&data?.create){
    if(projections.size>=16)throw Error('可视会话已满，请先释放页面');
    p=projection(chat,id,String(data.title).slice(0,100));projections.set(id,p);
  }
  return p?.update(data)??false;
});
