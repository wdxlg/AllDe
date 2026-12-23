(() => {
  'use strict';
  // 团队协作：画布页（连线/排布）+ 成员页（成员增删改、岗位、子代理）+ 聊天页（群聊、私聊；群里 @ 为私密消息）。
  const vscode=acquireVsCodeApi(),$=id=>document.getElementById(id),pending=new Map(),SVG='http://www.w3.org/2000/svg';
  window.__ocVs=vscode; // canvas-console 共用同一个 webview API 句柄（acquireVsCodeApi 只能调用一次）
  // allde-media-20261210：消息里的图片 / 音视频 / PDF / HTML / 文档 / 网页用共享渲染器 rich-content.js 显示（经 canvas 通道向宿主解析本地文件）
  const RX=window.AllDeRich||null,rxHost=RX?RX.canvasHost(vscode,'rxc_'):null;
  const RX_MEDIA=new Set(['video','audio','pdf','html']);
  function rxMessage(text,atts,arts){if(!RX)return null;const items=[];for(const a of [...(atts||[]),...(arts||[])]){const d=RX.detect({path:a.path,name:a.title||a.name,mime:a.mimeType});if(d&&RX_MEDIA.has(d.kind))items.push(d);}
    const skip=new Set([...(atts||[]),...(arts||[])].map(a=>String(a.path||'').toLowerCase()).filter(Boolean));
    const box=RX.previews(String(text||''),rxHost,{items,skip,max:6,webMax:3,compact:true,width:520,webHeight:360});if(box)box.classList.add('tc-rich');return box;}
  /* collab-restyle-20261125: 原生 Chat / 侧栏风格样式表（与 automation.css 同目录），追加在 automation.css 之后；加载完成前先不显示，避免旧样式闪一下 */
  (()=>{try{if(document.getElementById('oc-native-css')){document.body.classList.add('oc-rd');return;}const base=document.querySelector('link[rel="stylesheet"][href*="automation.css"]');if(!base)return;const l=document.createElement('link');l.id='oc-native-css';l.rel='stylesheet';l.href=base.href.replace(/automation\.css(?=$|[?#])/,'collaboration-native.css');const n=document.querySelector('script[nonce]')?.nonce;if(n)l.nonce=n;const de=document.documentElement;/* collab-redesign-20261125: 新版布局（标题栏分段标签、居中对话列、任务卡等）只在样式表加载后生效 */document.body.classList.add('oc-rd');de.style.visibility='hidden';const show=()=>{de.style.visibility='';};l.onload=show;l.onerror=show;setTimeout(show,1000);document.head.append(l);}catch{}})();
  const NODE_W=224,NODE_H=146,GAP_X=44,GAP_Y=90,PAD=40,TOP=84,PILL_H=24,PILL_GAP=6,TITLE_H=28,SLOT1=43,SLOT2=65,WID1=80,WID2=102,COL_GAP=120,ROW_GAP=36;
  // member-custom：成员的个人设定 / 工具与权限 / 模型参数（都可选，空 = 原来的行为）
  const CUSTOM_KEYS=['personaId','goal','backstory','tools','writeScope','confirm','reasoningEffort','temperature','maxOutputTokens','fallbackModel','maxParallel','modelConfig','modelConfigSummary'],MORE_Y=126;
  const customOf=m=>Object.fromEntries(CUSTOM_KEYS.map(k=>[k,m?.[k]??null])),customized=m=>CUSTOM_KEYS.some(k=>m?.[k]!=null);
  const stateLabels={queued:'待开始',running:'进行中',blocked:'受阻',review:'待验收',completed:'已完成',cancelled:'已取消'};
  const subLabels={queued:'排队',running:'工作中',idle:'空闲',error:'出错'};
  const PALETTE=['#4f8cff','#22b8a6','#f0a030','#e0607e','#9b7bf2','#4cbb5e','#e07a3c','#3fa7d6'];
  const saved=vscode.getState()||{};
  const standalone=window.__ALLDE_BOOT__?.standalone&&typeof window.__ALLDE_BOOT__.standalone==='object'?window.__ALLDE_BOOT__.standalone:null;
  let sequence=0,data=null,linkMode=null,linkFrom=null,selectedEdge=null,selectedNode=null,placeAfterSave=false,editing=null,deleteArmed=false,drag=null,localPos={},lastChatKey='',lastConvKey='';
  // 画布多选（selection）、管理连线时 Ctrl 多选的待连下级（pendingLinks）、视图平移缩放（view，按项目记住）
  let selection=new Set(),pendingLinks=new Set(),view={x:0,y:0,k:1},views=saved.views&&typeof saved.views==='object'?saved.views:{},spaceDown=false,pan=null,marquee=null,altZoomed=false,presetArm=null;
  let page=standalone?(['chat','canvas','activity'].includes(saved.page)?saved.page:'chat'):(['chat','members','activity'].includes(saved.page)?saved.page:'canvas'),memberFilter='',channel=standalone?String(standalone.channel||'group'):(typeof saved.channel==='string'?saved.channel:'group');
  const remember=()=>{if(data?.workspaceId)views[data.workspaceId]={x:Math.round(view.x),y:Math.round(view.y),k:+view.k.toFixed(3)};vscode.setState({page,channel,views});};
  if(standalone)document.body.classList.add('tc-standalone');
  // single-canvas: 不再弹操作提示/确认提示；只有真正的错误才显示，小条、右下角、几秒后自动消失
  function __ocArenaToast(el,msg,forceErr){
  const text=String(msg??"").trim();
  if(text)vscode.postMessage({type:"allde.notice",text,error:!!forceErr});
}
  function notice(message,error=false){if(!error||!message)return;__ocArenaToast($('feedback'),String(message),true);}
  /* duty-takeover-20261128: 员工用的是值守 AI 时，员工列表和模型配置里也能接班（复制接班提示） */
  function dutyHandoff(ref){const id=String(ref?.id||ref||'');if(!id.startsWith('oc-duty:'))return;vscode.postMessage({type:'canvas',id:'ho_'+Date.now(),action:'dutyHandoff',input:{ai:'ai:'+id.slice(8).toLowerCase()}});}
  function api(action,input={}){return new Promise((resolve,reject)=>{const id='ui_'+(++sequence);pending.set(id,{resolve,reject});vscode.postMessage({type:'action',id,action,input});});}
  function pickModelAt(anchor,options){
    const b=anchor?.getBoundingClientRect();
    const webviewAnchor=b&&{left:b.left/innerWidth,right:b.right/innerWidth,top:b.top/innerHeight,bottom:b.bottom/innerHeight};
    return api('pickModelShared',{...options,webviewAnchor});
  }
  function modelConfigAt(anchor,model,config,mode='inspect'){
    const b=anchor?.getBoundingClientRect();
    const webviewAnchor=b&&{left:b.left/innerWidth,right:b.right/innerWidth,top:b.top/innerHeight,bottom:b.bottom/innerHeight};
    return api('modelConfigShared',{model,config:config||{},mode,webviewAnchor});
  }
  async function act(action,input={},button){if(button)button.disabled=true;try{return await api(action,input);}catch(error){notice(error.message,true);throw error;}finally{if(button)button.disabled=false;}}
  function el(tag,text,className){const node=document.createElement(tag);if(text!==undefined&&text!==null)node.textContent=text;if(className)node.className=className;return node;}
  function svg(tag,attrs={}){const node=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));return node;}
  // collab-style: 动效工具——只给真正新出现的条目播入场（3 秒推送重画不重播），尊重「减弱动态效果」，打开页面的防闪白阶段（html.oc-notrans）不播
  const ENTER_MS=150;
  function motionOK(){return !document.documentElement.classList.contains('oc-notrans')&&!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);}
  function makeEnter(cls='tc-enter'){let seen=null;const at=new Map();return pairs=>{const now=performance.now(),ok=motionOK(),next=new Set();let n=0;
    for(const [k,node] of pairs){if(!node)continue;next.add(k);if(!seen)continue;let t=at.get(k);if(t===undefined&&!seen.has(k)&&ok){t=now+Math.min(n++,10)*16;at.set(k,t);}if(t===undefined)continue;const rest=t+ENTER_MS-now;if(rest<=0||!ok){at.delete(k);continue;}
      node.classList.add(cls);node.style.animationDelay=Math.round(t-now)+'ms';clearTimeout(node._enterT);node._enterT=setTimeout(()=>{node.classList.remove(cls);node.style.animationDelay='';},rest+30);}
    seen=next;for(const k of [...at.keys()])if(!next.has(k))at.delete(k);};}
  function option(value,text){const node=el('option',text);node.value=value;return node;}
  const modelValue=model=>model?JSON.stringify({vendor:model.vendor,id:model.id}):'';
  const members=()=>(data?.staff?.employees||[]).filter(member=>!member.temporary);
  const team=()=>data?.team||{nodes:{},edges:[],chat:[],settings:{},subagents:[]};
  const subs=()=>team().subagents||[];
  const subsOf=id=>subs().filter(s=>s.parentId===baseOf(id)&&(!standalone||isSubCh(channel)||(s.channel||'group')===channel));
  /* dsh-subtree: 子代理树（会话列表里挂在父成员下面）+ 点进子代理看它的完整对话（交代、工具调用、回答、实时输出），也能直接给它发话 */
  const isSubCh=ch=>String(ch||'').startsWith('sub:'),subOfCh=ch=>subs().find(s=>'sub:'+s.id===ch);
  const isGroupCh=ch=>ch==='group'||/^t:[a-z0-9]{6,24}$/.test(String(ch||''));
  const threads=()=>team().threads||[];
  const threadOf=ch=>threads().find(t=>'t:'+t.id===ch);
  const convTitle=ch=>ch==='group'?(team().groupTitle||'默认对话'):(threadOf(ch)?.title||'新对话');
  const subFull=new Map();let subFetching='';
  function openSub(id){openChat('sub:'+id);}
  (()=>{const st=document.createElement('style');st.textContent='.tc-conv.tc-conv-sub{padding-left:30px;position:relative}.tc-conv.tc-conv-sub::before{content:"";position:absolute;left:18px;top:0;bottom:50%;width:8px;border-left:1px solid var(--vscode-panel-border,#5556);border-bottom:1px solid var(--vscode-panel-border,#5556);border-bottom-left-radius:4px}.tc-conv.tc-conv-sub .tc-av-wrap{transform:scale(.8)}.tc-conv-sub .tc-conv-title{font-size:12px}.tc-sub-tag{font-size:11px;opacity:.7;margin-left:6px}.tc-msg-head strong.tc-sub-link{cursor:pointer;text-decoration:underline dotted}.tc-pill-node{cursor:pointer}';document.head.append(st);})();
  // collab-refresh: 子代理 / 临时连接（每个外部对话或子代理的 Bridge 连接都会临时出现）不进「私聊」会话列表
  const isSubagent=m=>!!m&&(m.subagent===true||m.isSubagent===true||!!m.parentId||!!m.parentID||!!m.parentSessionId||m.kind==='subagent'||/^sub:/.test(String(m.id)));
  const dmMembers=()=>{const ok=members().filter(m=>!isSubagent(m)&&!m.temporary),ids=new Set(ok.map(m=>m.id)),list=agents().filter(a=>ids.has(a.memberId));if(!list.length)return ok;return list.map(a=>({...ok.find(m=>m.id===a.memberId),id:a.id,memberId:a.memberId,name:a.name,baseName:ok.find(m=>m.id===a.memberId)?.name}));};
  const roleName=id=>data?.roles?.find(r=>r.id===id)?.name||'未设岗位';
  // collab-nodes: 画布节点全部平级、互相独立（没有主节点/副本之分）。team.nodes = {节点ID:{x,y,memberId}}，成员只决定节点长什么样、怎么工作；
  // 老数据的节点 ID 就是成员 ID，新节点 ID = '成员ID~xxxx'。成员相关的东西一律按 baseOf(节点ID) 找成员
  const baseOf=k=>{k=String(k);const n=data?.team?.nodes?.[k];return n&&typeof n.memberId==='string'&&n.memberId?n.memberId:k.split('~')[0];};
  /* collab-instances: 每个画布节点是一个独立的人；后端给出实例表 team.agents（id=节点 ID，name=名字 或 名字#n） */
const agents=()=>data?.team?.agents||[];
const agentOf=id=>agents().find(a=>a.id===id)||null;
/* member-parallel-unlimited-20261124: 并行上限默认不限（null）；有限值只来自你设的值或实测到的模型并发上限，取两者较小 */const parallelCap=mid=>{const l=data?.team?.limits;if(l&&Object.prototype.hasOwnProperty.call(l,mid))return Number.isInteger(l[mid])&&l[mid]>=1?l[mid]:Infinity;const v=members().find(m=>m.id===mid)?.maxParallel;return Number.isInteger(v)&&v>=1?v:Infinity;};const capText=c=>c===Infinity?'不限':String(c);
const nodeCount=mid=>nodeKeys().filter(k=>baseOf(k)===mid).length;
const dmFor=mid=>{const a=agents().find(a=>a.memberId===mid);return 'dm:'+(a?a.id:mid);};
const busyIs=(b,m)=>!!b&&!b.subId&&(b.nodeId?b.nodeId===m.id:b.memberId===(m.memberId||m.id));
const memberName=id=>id==='user'?'我':id==='system'?'系统':agentOf(id)?.name||members().find(m=>m.id===baseOf(id))?.name||'已删除成员';
  const avatarUrl=id=>{const u=data?.team?.avatars?.[baseOf(id)];return typeof u==='string'&&u.startsWith('data:image/')?u:'';};
  function speakerName(from){if(String(from).startsWith('ai:'))return String(from).slice(3);if(String(from).startsWith('sub:')){const s=subs().find(x=>'sub:'+x.id===from);return s?`${s.name}`:'已删除子代理';}return memberName(from);}
  function colorOf(id){let h=0;for(const c of baseOf(id))h=(h*31+c.charCodeAt(0))>>>0;return PALETTE[h%PALETTE.length];}
  const initial=name=>[...String(name||'?').trim()][0]||'?';
  const catalogModels=()=>data?.routingCatalog?.models||[];
  const findModel=ref=>ref?catalogModels().find(x=>x.vendor===ref.vendor&&x.id===ref.id):null;
  const modelGroup=x=>x.group||'其他';
  const FOLLOW_CHAT={vendor:'allde-follow-chat',id:'follow-chat',name:'跟随 Chat 当前模型'};/* chat-collab-20261210 */
  const modelName=ref=>{if(ref?.vendor===FOLLOW_CHAT.vendor)return FOLLOW_CHAT.name;const x=findModel(ref);return x?.name||ref?.id||'';};
  const shortModel=m=>m.kind==='chat'?'AllDe Chat':m.kind==='mcp'?(m.temporary?'临时 · 外部 MCP':'外部 MCP'):m.model?cut(modelName(m.model),22):'未选模型';
  // 画布上只显示加入团队的成员（team.nodes 里有位置的），成员页里的其他人可随时加进来。
  const nodeExists=k=>!!(localPos[k]||team().nodes?.[k]);
  const nodeKeys=()=>[...new Set([...Object.keys(team().nodes||{}),...Object.keys(localPos)])].filter(nodeExists);
  const keyOrder=id=>(a,b)=>a===id?-1:b===id?1:a<b?-1:a>b?1:0;
  const nodeKeysOf=id=>nodeKeys().filter(k=>baseOf(k)===id).sort(keyOrder(id));
  // onCanvas(成员ID)：这位成员至少有一个节点；onCanvas(节点ID)：这个节点在
  const onCanvas=id=>nodeExists(id)||nodeKeysOf(id).length>0;
  const canvasMembers=()=>members().filter(m=>onCanvas(m.id));
  // 画布节点（同一成员可以多个，彼此独立）：id = 节点ID，memberId = 成员 ID，其余字段同成员
  function canvasNodes(){const by={},out=[];for(const k of nodeKeys())(by[baseOf(k)]??=[]).push(k);for(const m of members())for(const k of (by[m.id]||[]).sort(keyOrder(m.id)))out.push({...m,id:k,memberId:m.id,name:agentOf(k)?.name||m.name,baseName:m.name});return out;}
  const newNodeKey=id=>baseOf(id)+'~'+Math.random().toString(36).slice(2,8);
  // 连线按节点存（fromNode/toNode = 节点ID，from/to = 成员 ID 给后端算关系）；画布上统一用节点ID
  function nodeEdges(){return team().edges.map(e=>{const f=e.fromNode&&nodeExists(e.fromNode)?e.fromNode:e.from,t=e.toNode&&nodeExists(e.toNode)?e.toNode:e.to;return f===e.from&&t===e.to?e:{...e,from:f,to:t,memberFrom:e.from,memberTo:e.to};});}
  // 按字宽估算截断（中文约 1em，英文约 0.58em），保证文字不出卡片。
  function fit(text,px,font){text=String(text||'');let w=0;for(let i=0;i<text.length;i++){w+=(/[\u2e80-\uffff]/.test(text[i])?1:0.58)*font;if(w>px)return text.slice(0,Math.max(1,i-1))+'…';}return text;}
  const cut=(s,n)=>{s=String(s);return s.length>n?s.slice(0,n-1)+'…':s;};

  // ---------- 页面切换 ----------
  const PAGES=['canvas','members','chat','activity'];
  const isCanvasVisible=()=>page==='canvas';
  let memberScopeFilter='all',editorClosedByUser=false,lastCollabViewSig='';
  function syncCollabViewState(){
    if(!data?.workspaceId)return;
    const vis=!document.hidden,foc=vis&&(typeof document.hasFocus==='function'?document.hasFocus():true);
    const activeCh=page==='chat'?String(channel||'group'):'';
    const sig=JSON.stringify([data.workspaceId,page,activeCh,vis,foc]);
    if(sig===lastCollabViewSig)return;
    lastCollabViewSig=sig;
    vscode.postMessage({type:'viewState',teamId:data.workspaceId,page,channel:activeCh,visible:vis,focused:foc});
  }
  window.addEventListener('focus',syncCollabViewState);
  window.addEventListener('blur',syncCollabViewState);
  document.addEventListener('visibilitychange',syncCollabViewState);
  function syncStandaloneHead(){
    if(!standalone)return;
    const h1=document.querySelector('.tc-head h1');
    if(!h1)return;
    let label=standalone.title||'对话';
    if(data){
      if(isSubCh(channel))label=subOfCh(channel)?.name||label;
      else if(String(channel).startsWith('dm:')){const dmId=String(channel).slice(3);label=dmMembers().find(x=>x.id===dmId)?.name||memberName(dmId)||label;}
      else label=convTitle(channel)||label;
    }
    if(h1.textContent!==label)h1.textContent=label;
    h1.title=label;
  }
  function hasStandaloneCanvas(){
    if(!standalone)return true;
    if(isSubCh(channel))return false;
    if(String(channel).startsWith('dm:'))return Boolean(data&&Object.keys(team().nodes||{}).length>0);
    return true;
  }
  function syncPages(){
    if(standalone&&page==='members')page='chat';
    const allowCanvas=hasStandaloneCanvas();
    if($('tab-canvas'))$('tab-canvas').hidden=!allowCanvas;
    if(!allowCanvas&&page==='canvas')page='chat';
    for(const p of PAGES){$('tab-'+p).setAttribute('aria-selected',String(page===p));$('page-'+p).hidden=page!==p;}
    syncStandaloneHead();
    syncCollabViewState();
  }
  function ensureMemberEditorDefault(){if(standalone)return;if(page!=='members'||editing||!$('tc-form')?.hidden||editorClosedByUser)return;if(window.innerWidth<=780)return;const first=members()[0];if(first)openEditor(first,{focus:false});}
  function showPage(next){if(standalone&&(next==='members'||(next==='canvas'&&!hasStandaloneCanvas())))return;if(next!=='members')editorClosedByUser=false;page=next;if(next!=='canvas')closeMorePanel();remember();syncPages();if(page==='canvas'){cachedCanvasRect=null;drawCanvas();requestAnimationFrame(()=>{cachedCanvasRect=null;if(canvasHooks.needFit&&stageEl.clientWidth)canvasHooks.memberChanged();else renderMini();});}else if(page==='members'){ensureMemberEditorDefault();drawMembers();}else if(page==='chat'){lastChatKey='';drawChatPage();$('tc-input').focus();}updateTabDot();}
  for(const p of PAGES)$('tab-'+p).onclick=()=>showPage(p);
  function pickHighestConvColor(){
    const states=team().convStates||{};
    if(standalone){const st=states[channel];return st?.color||(data?.team?.busy&&data.team.busy.channel===channel?'yellow':'');}
    const order=['red','amber','yellow','green'];
    for(const c of order){if(Object.values(states).some(s=>s?.color===c))return c;}
    return data?.team?.busy?'yellow':'';
  }
  function updateTabDot(){
    const dot=$('tc-tab-dot');if(!dot)return;
    if(page==='chat'){dot.hidden=true;dot.removeAttribute('data-state');return;}
    const color=pickHighestConvColor();
    dot.hidden=!color;
    if(color)dot.dataset.state=color;else dot.removeAttribute('data-state');
  }
  function openStandaloneConv(ch){
    if(!ch||!data?.workspaceId)return;
    let title='';
    if(isSubCh(ch))title=subOfCh(ch)?.name||'子代理';
    else if(String(ch).startsWith('dm:')){
      const dmId=String(ch).slice(3),m=dmMembers().find(x=>x.id===dmId)||members().find(x=>x.id===baseOf(dmId));
      if(m&&m.kind!=='api'){notice('外部 MCP 成员不能直接聊天，只能领任务。',true);return;}
      title=m?.name||memberName(dmId);
    }else{
      title=convTitle(ch);
    }
    act('teamOpenStandaloneChat',{teamId:data.workspaceId,channel:ch,title}).catch(()=>{});
  }
  function openChat(next){if(standalone){if(next&&next!==channel)openStandaloneConv(next);return;}channel=next;remember();lastChatKey='';showPage('chat');}

  // ---------- 布局 ----------
  function nodeHeight(id){if(isCollapsed(id))return TITLE_H;const n=subsOf(id).length;return (n?NODE_H+10+Math.ceil(n/2)*(PILL_H+PILL_GAP):NODE_H)+portRowsH(id);}
  function autoLayout(list){
    const edges=nodeEdges().filter(e=>e.type==='manage'),ids=new Set(list.map(m=>m.id)),children={},hasParent=new Set();
    for(const e of edges)if(ids.has(e.from)&&ids.has(e.to)){(children[e.from]??=[]).push(e.to);hasParent.add(e.to);}
    const level={};const visit=(id,d)=>{if(level[id]!==undefined&&level[id]>=d)return;level[id]=d;for(const c of children[id]||[])visit(c,d+1);};
    for(const r of list.filter(m=>!hasParent.has(m.id)&&children[m.id]))visit(r.id,0);
    const maxLevel=Math.max(-1,...Object.values(level));for(const m of list)if(level[m.id]===undefined)level[m.id]=maxLevel+1;
    const rows={};for(const m of list)(rows[level[m.id]]??=[]).push(m.id);
    const cols=Object.keys(rows).map(Number).sort((a,b)=>a-b),colH=lv=>rows[lv].reduce((s,id)=>s+nodeHeight(id),0)+(rows[lv].length-1)*ROW_GAP,tallest=Math.max(...cols.map(colH)),pos={};
    cols.forEach((lv,ci)=>{let y=TOP+(tallest-colH(lv))/2;for(const id of rows[lv]){pos[id]={x:PAD+ci*(NODE_W+COL_GAP),y:Math.round(y)};y+=nodeHeight(id)+ROW_GAP;}});
    return pos;
  }
  function positions(list){const savedPos=team().nodes||{},pos={};for(const m of list){const p=localPos[m.id]||savedPos[m.id];if(p)pos[m.id]={x:p.x,y:p.y,h:nodeHeight(m.id),c:isCollapsed(m.id)};}return pos;}
  function freeSpot(){const placed=[...Object.values(positions(canvasNodes())).map(p=>({x:p.x,y:p.y,w:NODE_W,h:p.h})),...aiRects()],sc=$('tc-scroll'),x0=Math.round(-view.x/view.k)+PAD,y0=Math.round(-view.y/view.k)+TOP,width=Math.max(NODE_W+PAD*2,(sc.clientWidth||900)/view.k),step=NODE_W+GAP_X;
    for(let y=y0;y<y0+40*(NODE_H+GAP_Y);y+=NODE_H+GAP_Y)for(let x=x0;x+NODE_W<=x0+width-PAD*2||x===x0;x+=step){if(!placed.some(p=>x<p.x+p.w+12&&x+NODE_W+12>p.x&&y<p.y+p.h+12&&y+NODE_H+12>p.y))return {x,y};}
    return {x:x0,y:y0};}
  async function addToCanvas(id,at,key){id=baseOf(id);/* 已在画布上的成员再加一次 = 再放一个独立节点 */if(!key)key=nodeExists(id)?newNodeKey(id):id;const p=at?{x:Math.round(at.x),y:Math.round(at.y)}:freeSpot();localPos[key]=p;closeAddPop();drawCanvas();try{await api('teamLayout',{nodes:{[key]:p}});record('添加成员',()=>removeFromCanvas([key]),()=>addToCanvas(id,p,key));if(!at)notice(`已把「${memberName(id)}」加到画布`);}catch(error){delete localPos[key];notice(error.message,true);drawCanvas();return false;}drawMembers();return key;}
  async function removeFromCanvas(ids){ids=[].concat(ids);const names=[...new Set(ids.map(memberName))],cur=positions(canvasNodes()),oldPos=Object.fromEntries(ids.filter(id=>cur[id]).map(id=>[id,{x:cur[id].x,y:cur[id].y}])),oldEdges=nodeEdges().filter(e=>ids.includes(e.from)||ids.includes(e.to)).map(e=>({...e}));try{await act('teamLayout',{nodes:Object.fromEntries(ids.map(id=>[id,null]))});for(const id of ids){delete localPos[id];selection.delete(id);if(data.team){delete data.team.nodes[id];data.team.edges=data.team.edges.filter(e=>(e.fromNode||e.from)!==id&&(e.toNode||e.to)!==id);}}if(!replaying)notice(ids.length===1?`已把「${names[0]}」${nodeKeysOf(baseOf(ids[0])).length?'的这个节点':''}移出画布（成员还在，可随时加回）`:`已把 ${ids.length} 位成员移出画布（成员还在，可随时加回）`);record('移出画布',async()=>{Object.assign(localPos,oldPos);await api('teamLayout',{nodes:oldPos});for(const e of oldEdges)await api('teamEdges',{from:e.from,to:[e.to],type:e.type});},()=>removeFromCanvas(ids));drawCanvas();updateHint();drawMembers();}catch{}}
  function closeAddPop(){const pop=$('tc-addpop');if(pop)pop.hidden=true;$('tc-canvas-add')?.setAttribute('aria-expanded','false');}
  function openAddPop(){const pop=$('tc-addpop');if(!pop)return;pop.replaceChildren();const rest=members();
    pop.append(el('div',rest.length?'加到画布（已在画布上的成员会再放一个节点）':'还没有成员','tc-addpop-head'));
    for(const m of rest){const b=el('button',null,'tc-addpop-item');b.type='button';b.setAttribute('role','menuitem');const t=el('span',null,'tc-addpop-text');t.append(el('span',m.name,'tc-addpop-name'),el('span',roleName(m.roleId)+' · '+shortModel(m)+(onCanvas(m.id)?` · 已有 ${nodeKeysOf(m.id).length} 个节点，再放一个`:''),'tc-addpop-sub'));b.append(avatar(m.id,true),t);b.onclick=()=>addToCanvas(m.id);pop.append(b);}
    const n=el('button','＋ 新建成员…','tc-addpop-new');n.type='button';n.onclick=()=>{closeAddPop();editMember(null,true);};pop.append(n);
    pop.hidden=false;$('tc-canvas-add')?.setAttribute('aria-expanded','true');}

  // ---------- 画布 ----------
  // collab-refresh: 状态每 3 秒推送一次（会话/子代理一变也会推），画布只在自己的数据变了才重建，元素、选择、平移缩放都不动
  let lastCanvasSig='',cvNodeQuery='',cvNodeFilter='all';
  function memberMatchesCanvasFilter(m,isRunning){
    if(cvNodeFilter==='working'&&!isRunning)return false;
    if(cvNodeFilter==='offline'&&m.enabled!==false)return false;
    if(cvNodeQuery){const q=cvNodeQuery.toLowerCase();return [m.name,roleName(m.roleId),shortModel(m),m.goal].some(s=>String(s||'').toLowerCase().includes(q));}
    return true;
  }
  function canvasSig(){const list=canvasNodes(),busy=data.team?.busy;return JSON.stringify([list.map(m=>[m.id,avatarUrl(m.id).length,avatarUrl(m.id).slice(-32),m.name,m.enabled,m.kind,m.temporary,m.roleId,m.model,m.model?modelName(m.model):'',customized(m)]),members().length?1:0,team().nodes,team().copies||null,localPos,team().edges,team().settings,subs().map(s=>[s.id,s.parentId,s.name,s.status,s.task]),busy?[busy.memberId,busy.subId]:null,(data.tasks||[]).filter(t=>t.status==='running').map(t=>[t.id,chatTaskOwner(t.id)]),(data.roles||[]).map(r=>[r.id,r.name]),linkFrom,selectedEdge,[...selection],[...pendingLinks],wire?[wire.id,wire.side,wire.lift]:null,portsSig(),cvNodeQuery,cvNodeFilter]);}
  // collab-style: 画布动效——新节点缩放淡入、删除的节点淡出（只在同一项目内），连线流动层在节点下面
  const NODE_R=4,enterNodes=makeEnter();let fxWs=null,fxEdges=null;
  function fxLayer(id){let g=$(id);if(!g){g=svg('g',{id,class:id,'aria-hidden':'true'});$('tc-world').insertBefore(g,$('tc-nodes'));}return g;}
  function nodeFx(list,oldNodes,ws,drawn){const same=fxWs===ws;fxWs=ws;
    if(same&&motionOK()){const keep=new Set(list.map(m=>m.id)),gl=fxLayer('tc-ghosts');for(const [id,g] of oldNodes){if(!id||keep.has(id))continue;g.setAttribute('class','tc-node-ghost');for(const a of ['data-id','data-member','tabindex','role'])g.removeAttribute(a);g.style.animationDelay='';gl.append(g);setTimeout(()=>g.remove(),160);}}
    enterNodes(drawn);}
  function drawCanvas(){
    if(!data||page!=='canvas')return;
    {const sig=canvasSig();if(sig===lastCanvasSig&&$('tc-nodes').childNodes.length){applyView();return;}lastCanvasSig=sig;}
    const nodes=$('tc-nodes'),edges=$('tc-edges'),list=canvasNodes(),pos=positions(list),oldNodes=new Map([...nodes.children].map(g=>[g.dataset.id,g])),wsNow=data.workspaceId||'',flows=fxLayer('tc-flows'),drawnG=[],fxNext=new Set(),edgeAnim=!!fxEdges&&fxWs===wsNow&&motionOK();nodes.replaceChildren();edges.replaceChildren();flows.replaceChildren();
    {const b0=data.team?.busy;var activeIds=new Set(list.filter(m=>m.enabled&&(busyIs(b0,m)||(data.tasks||[]).some(t=>t.status==='running'&&taskOwnedBy(t.id,m)))).map(m=>m.id));}
    applyView();
    for(const edge of nodeEdges()){const a=pos[edge.from],b=pos[edge.to];if(!a||!b)continue;
      const key=edge.from+'>'+edge.to,sel=selectedEdge===key,d=edgePath(a,b,edge.type);
      const path=svg('path',{d,class:'tc-edge tc-edge-'+edge.type+(sel?' selected':'')+(wire?.lift===key?' lifted':'')});
      const pick=event=>{event.stopPropagation();selectedEdge=sel?null:key;selection.clear();drawCanvas();updateHint();};
      const hit=svg('path',{d,class:'tc-edge-hit'});hit.addEventListener('click',pick);hit.addEventListener('contextmenu',event=>{event.preventDefault();event.stopPropagation();edgeMenu(edge,event);});
      const mid=svg('circle',{r:4.5,class:'tc-edge-dot tc-edge-dot-'+edge.type+(sel?' selected':'')});mid.addEventListener('pointerdown',event=>event.stopPropagation());mid.addEventListener('click',pick);mid.addEventListener('contextmenu',event=>{event.preventDefault();event.stopPropagation();edgeMenu(edge,event);});
      const title=svg('title');title.textContent=edge.type==='manage'?`${memberName(edge.from)} 管理 ${memberName(edge.to)}`:`${memberName(edge.from)} ⇄ ${memberName(edge.to)}`;hit.append(title);
      edges.append(path,hit,mid);placeDot(mid,path,edgeMidpoint(a,b,edge.type));
      // collab-style: 新连线「画出来」；两端有人在发言/执行时连线上有流动的光点
      {const ek=key+':'+edge.type;fxNext.add(ek);if(edgeAnim&&!fxEdges.has(ek)){path.style.animation='cs-edge-in .15s ease-out both';setTimeout(()=>{path.style.animation='';},200);}
        if(activeIds.has(edge.from)||activeIds.has(edge.to))flows.append(svg('path',{d,class:'tc-flow tc-flow-'+edge.type,'data-from':edge.from,'data-to':edge.to,'data-type':edge.type}));}}
    fxEdges=fxNext;
    const busy=data.team?.busy,UC=window.AllDeUnifiedCanvas;
    for(const m of list){const p=pos[m.id],speaking=busyIs(busy,m),working=(data.tasks||[]).some(t=>t.status==='running'&&taskOwnedBy(t.id,m)),color=colorOf(m.id),allow=team().settings?.[m.memberId]?.allowSubagents===true,av=avatarUrl(m.memberId);
      const editable=!m.temporary;
      const modelText=m.kind==='chat'?'AllDe Chat（跟随 Chat 的模型和记忆）':m.kind==='mcp'?(m.temporary?'临时 · 外部 MCP':'外部 MCP'):m.model?(modelName(m.model)+(m.modelConfigSummary?' · '+m.modelConfigSummary:'')):'未选模型';
      const nInst=nodeKeysOf(m.memberId).length;
      const cardTip=`${m.name}\n${roleName(m.roleId)} · ${modelText}`+(nInst>1?`\n画布上有 ${nInst} 个「${m.name}」节点：各自独立连线；改名字/岗位/模型/启用会同步到每一个，删除只删这一个`:'');
      const stTxt=m.enabled&&(speaking||working)?(speaking?'发言中':'执行任务'):'';
      const tone=!m.enabled?'idle':speaking?'done':working?'running':'idle';
      const rows=portRows(m.id);
      const g=UC.renderNode({
        id:m.id,
        baseId:m.memberId,
        name:m.name,
        color,
        avatarUrl:av,
        x:p.x,
        y:p.y,
        height:p.h,
        collapsed:p.c,
        selected:selection.has(m.id),
        linking:linkFrom===m.id,
        pending:pendingLinks.has(m.id),
        disabled:!m.enabled,
        dimmed:!memberMatchesCanvasFilter(m,speaking||working),
        speaking,
        working,
        tone,
        statusText:stTxt,
        statusTip:speaking?'正在发言':working?'正在执行任务':m.enabled?'空闲':'已停用',
        cardTip,
        spaceDown:()=>spaceDown,
        enabled:!!m.enabled,
        canToggleEnabled:editable,
        enabledTip:m.enabled?'已启用：点一下停用（停用后不接群聊、不派工）':'已停用：点一下启用',
        onToggleEnabled:editable?()=>saveMemberRec(m.id,{enabled:!m.enabled},m.enabled?'停用成员':'启用成员'):false,
        allowSubagents:allow,
        showSubagentToggle:editable&&m.kind==='api',
        canToggleSubagents:editable&&m.kind==='api',
        subagentTip:allow?'可以创建子代理：点一下关闭':'不能创建子代理：点一下允许',
        onToggleSubagents:()=>saveSubRec(m.id,!allow),
        primaryWidget:{
          label:'岗位',
          value:roleName(m.roleId),
          editable,
          title:editable?'点一下换岗位':roleName(m.roleId),
          onClick:w=>openWidgetPop(m.id,'role',w)
        },
        modelWidget:{
          label:'模型',
          value:modelText,
          editable:editable&&m.kind==='api',
          title:editable&&m.kind==='api'?'点一下换模型':modelText,
          onClick:w=>openWidgetPop(m.id,'model',w)
        },
        customized:customized(m),
        moreOpen:morePanel?.id===m.id,
        showMore:editable,
        onOpenMore:()=>openMorePanel(m.id),
        ports:{
          tips:PORT_TIPS,
          inLinked:portLinked(m.id,'in'),
          outLinked:portLinked(m.id,'out'),
          leftLinked:portLinked(m.id,'left'),
          rightLinked:portLinked(m.id,'right'),
          activeSide:wire&&wire.id===m.id?wire.side:null,
          onPortDown:(side,ev)=>wireStart(m.id,side,ev)
        },
        outPorts:{
          show:!m.temporary&&feedsOf().some(f=>baseOf(f.from)===m.memberId),
          artifactLinked:feedsOf().some(f=>baseOf(f.from)===m.memberId&&f.out==='artifact'),
          conclusionLinked:feedsOf().some(f=>baseOf(f.from)===m.memberId&&f.out==='conclusion'),
          activeOut:fwire&&fwire.from===m.id?fwire.out:null,
          onOutPortDown:(o,ev)=>fwireStart({from:m.id,out:o.out,port:'knowledge',a:{x:NODE_W,y:o.y},owner:m.id},ev)
        },
        portRows:{
          rows,
          catalogPorts:pcat().ports||{},
          feeds:feedsOf().filter(f=>baseOf(f.to)===m.memberId),
          selectedFeedId:selectedFeed,
          feedLabel,
          onSelectFeed:fid=>selectFeed(selectedFeed===fid?null:fid),
          onContextFeed:(f,ev,fs)=>feedMenu(f,ev,fs)
        },
        subagents:subsOf(m.id).map(s=>({
          id:s.id,
          name:s.name,
          status:s.status,
          task:s.task,
          active:busy?.subId===s.id,
          onOpen:()=>openSub(s.id),
          onDelete:()=>act('teamDeleteSubagent',{subId:s.id}).then(()=>notice(`已删除子代理「${s.name}」`)).catch(()=>{})
        }))
      });
      g.addEventListener('pointerdown',event=>{if(event.button!==0||spaceDown)return;event.stopPropagation();const cur={...providerPos(),...positions(canvasNodes())},group=(selection.has(m.id)&&selection.size>1&&!linkMode?[...selection]:[m.id]).filter(id=>cur[id]);drag={id:m.id,onTitle:!!(event.target.closest&&event.target.closest('.tc-node-titlehit,.tc-node-name')),sx:event.clientX,sy:event.clientY,orig:Object.fromEntries(group.map(id=>[id,{x:cur[id].x,y:cur[id].y}])),movedSet:new Set(group),els:null,raf:0,pendingEv:null,moved:false};g.setPointerCapture(event.pointerId);});
      const applyMemberDrag=event=>{if(!drag||drag.id!==m.id)return;const dx=(event.clientX-drag.sx)/view.k,dy=(event.clientY-drag.sy)/view.k;if(Math.abs(event.clientX-drag.sx)+Math.abs(event.clientY-drag.sy)>3)drag.moved=true;if(!drag.moved)return;stageEl.classList.add('tc-node-dragging');if(!drag.els)drag.els=Object.keys(drag.orig).map(id=>[id,id===m.id?g:anyNodeEl(id)]);const snap=event.shiftKey?(v=>Math.round(v/GRID)*GRID):Math.round;for(const [id,elNode] of drag.els){const o=drag.orig[id];localPos[id]={x:snap(o.x+dx),y:snap(o.y+dy)};elNode?.setAttribute('transform',`translate(${localPos[id].x},${localPos[id].y})`);}redrawEdgesOnly(drag.movedSet);scheduleMini();};
      g.addEventListener('pointermove',event=>{if(!drag||drag.id!==m.id)return;drag.pendingEv={clientX:event.clientX,clientY:event.clientY,shiftKey:event.shiftKey};if(!drag.raf)drag.raf=requestAnimationFrame(()=>{if(!drag)return;drag.raf=0;const pev=drag.pendingEv;drag.pendingEv=null;if(pev)applyMemberDrag(pev);});});
      g.addEventListener('pointerup',event=>{if(!drag||drag.id!==m.id)return;if(drag.raf){cancelAnimationFrame(drag.raf);drag.raf=0;}if(drag.pendingEv){const pev=drag.pendingEv;drag.pendingEv=null;applyMemberDrag(pev);}const moved=drag.moved,ids=Object.keys(drag.orig),orig=drag.orig,ot=drag.onTitle;drag=null;stageEl.classList.remove('tc-node-dragging');if(moved){const next=Object.fromEntries(ids.map(id=>[id,{...localPos[id]}]));saveLayoutMixed(next).then(()=>record('移动',()=>setLayout(orig),()=>setLayout(next))).catch(error=>notice(error.message,true));drawCanvas();}else{const onTitle=editable&&ot,now=Date.now();if(onTitle&&titleClick.id===m.id&&now-titleClick.at<450){titleClick={id:null,at:0};startRename(m.id);return;}titleClick=onTitle?{id:m.id,at:now}:{id:null,at:0};nodeClick(m,event);}});
      g.addEventListener('dblclick',event=>{if(event.target.closest&&event.target.closest('.tc-widget.editable,.tc-wtoggle,.tc-wmore,.tc-node-titlehit,.tc-node-name,.tc-port,.tc-prow'))return;if(wEdit)return;editMember(m);});g.addEventListener('keydown',event=>{if(event.target!==g)return;if(event.key==='Enter')editMember(m);else if(event.key==='F2'&&editable){event.preventDefault();startRename(m.id);}});
      g.addEventListener('contextmenu',event=>{event.preventDefault();event.stopPropagation();nodeMenu(m,event);});
      nodes.append(g);drawnG.push([m.id,g]);}
    drawPortsLayer();
    nodeFx(list,oldNodes,wsNow,drawnG);
    renderMini();updateCanvasEmpty();canvasHooks.memberChanged();
  }
  function updateCanvasEmpty(){
    const empty=!canvasNodes().length&&!Object.keys(providersOf()).length&&!aiRects().length;
    let card=$('tc-canvas-empty');
    if(!empty){if(card)card.hidden=true;return;}
    if(!card){
      card=el('div',null,'tc-canvas-empty');card.id='tc-canvas-empty';
      card.append(el('div','画布上还没有成员','tc-canvas-empty-title'),el('div','添加团队成员并连线建立分工，或放入共享资料、共享看板与便签。双击空白处也可随时添加。','tc-canvas-empty-desc'));
      const acts=el('div',null,'tc-canvas-empty-acts');
      const pickBtn=el('button','从成员库添加','tc-primary');pickBtn.type='button';
      pickBtn.onclick=e=>{e.stopPropagation();const r=getCanvasRect(true);openAddPop(Math.round(r.left+r.width/2-220),Math.round(r.top+r.height/2-160));};
      const newBtn=el('button','＋ 新建成员','tc-ghost');newBtn.type='button';
      newBtn.onclick=e=>{e.stopPropagation();editMember(null,true);};
      acts.append(pickBtn,newBtn);card.append(acts);
      for(const t of ['pointerdown','mousedown','dblclick','contextmenu'])card.addEventListener(t,ev=>ev.stopPropagation());
      stageEl.append(card);
    }
    card.hidden=false;
  }
  // comfy-canvas: ComfyUI 式端口与拖拽连线。下端口=管理下级；上端口=接上级（已有上级时拖起原连线：放到别的成员上改接，放到空白处删除）；左右端口=协作。Esc 取消，Delete 删除选中的连线/把选中成员移出画布。
  let wire=null;
  const PORT_R=5,GRID=22,PORT_TIPS={in:'上级：拖到另一位成员上，让它管理这位；已有上级时拖起原连线可改接，拖到空白处删除',out:'下级：拖到成员上，让这位管理它；拖到空白处可搜索成员并连上',left:'协作：拖到成员上建立协作连线；拖到空白处可搜索成员',right:'协作：拖到成员上建立协作连线；拖到空白处可搜索成员'};
  function portXY(p,side){if(p.c)return {x:side==='out'||side==='right'?p.x+NODE_W:p.x,y:p.y+(side==='in'||side==='out'?9:20)};return side==='out'?{x:p.x+NODE_W,y:p.y+SLOT1}:side==='in'?{x:p.x,y:p.y+SLOT1}:side==='left'?{x:p.x,y:p.y+SLOT2}:{x:p.x+NODE_W,y:p.y+SLOT2};}
  function portLinked(id,side){const es=nodeEdges();return side==='out'?es.some(e=>e.type==='manage'&&e.from===id):side==='in'?es.some(e=>e.type==='manage'&&e.to===id):es.some(e=>e.type==='peer'&&(e.from===id||e.to===id));}
  function drawPorts(g,m,p){for(const side of ['in','out','left','right']){const at=portXY({x:0,y:0,h:p.h,c:p.c},side);
      const pg=svg('g',{class:'tc-port tc-port-'+side+(wire&&wire.id===m.id&&wire.side===side?' active':'')+(portLinked(m.id,side)?' linked':''),transform:`translate(${at.x},${at.y})`,'data-side':side});
      pg.append(svg('circle',{r:10,class:'tc-port-hit'}),svg('circle',{r:PORT_R,class:'tc-port-dot'}));const t=svg('title');t.textContent=PORT_TIPS[side];pg.append(t);
      pg.addEventListener('pointerdown',event=>{if(event.button!==0||spaceDown)return;event.preventDefault();event.stopPropagation();wireStart(m.id,side,event);});
      pg.addEventListener('click',event=>event.stopPropagation());pg.addEventListener('dblclick',event=>event.stopPropagation());
      g.append(pg);}}
  function wireStart(id,side,event){const p=positions(canvasNodes())[id];if(!p)return;
    let from=id,type=side==='out'?'manage':side==='in'?'manage-up':'peer',lift=null;
    if(side==='in'){const up=nodeEdges().filter(e=>e.type==='manage'&&e.to===id);if(up.length){const e=up[up.length-1];lift=e.from+'>'+e.to;from=e.from;type='manage';}}
    wire={id,side,from,type,lift,sx:event.clientX,sy:event.clientY,anchorId:lift?from:id,anchorSide:lift?'out':side,target:null,path:svg('path',{class:'tc-wire'+(type==='peer'?' tc-wire-peer':'')})};
    $('tc-world').append(wire.path);stageEl.classList.add('tc-wiring');try{canvasEl.setPointerCapture(event.pointerId);}catch{}
    selectedEdge=null;drawCanvas();updateHint();wireMove(event);}
  const SIDE_V={out:[1,0],in:[-1,0],left:[-1,0],right:[1,0]},OPP={out:'in',in:'out',left:'right',right:'left'};
  function spline(a,aSide,b,bSide){const va=SIDE_V[aSide]||[1,0],vb=SIDE_V[bSide]||[-1,0],d=Math.max(36,Math.min(220,Math.hypot(b.x-a.x,b.y-a.y)*0.5));return `M${a.x},${a.y} C${a.x+va[0]*d},${a.y+va[1]*d} ${b.x+vb[0]*d},${b.y+vb[1]*d} ${b.x},${b.y}`;}
  function wirePath(a,aSide,b,bSide){return spline(a,aSide,b,bSide||OPP[aSide]);}
  function wireHit(pt,skip){for(const [id,p] of Object.entries(positions(canvasNodes()))){if(id===skip)continue;if(pt.x>=p.x-10&&pt.x<=p.x+NODE_W+10&&pt.y>=p.y-10&&pt.y<=p.y+p.h+10)return id;}return null;}
  function wireMove(event){if(!wire)return;const pos=positions(canvasNodes()),a=pos[wire.anchorId];if(!a)return;const s=portXY(a,wire.anchorSide),pt=toWorld(event.clientX,event.clientY);
    wire.cx=event.clientX;wire.cy=event.clientY;
    const t=wireHit(pt,wire.type==='manage-up'?wire.id:wire.from);let end=pt,endSide=null;
    if(t){const tp=pos[t];endSide=wire.type==='peer'?(tp.x+NODE_W/2<s.x?'right':'left'):wire.type==='manage-up'?'out':'in';end=portXY(tp,endSide);}
    wire.path.setAttribute('d',wirePath(s,wire.anchorSide,end,endSide));
    const multi=t&&!wire.lift&&selection.has(t)?multiTargets(t,[wire.id,wire.from]):null;const key=t+'|'+(multi||[]).join(',');
    if(key!==wire.tkey){wire.tkey=key;for(const g of $('tc-nodes').querySelectorAll('.tc-node.wire-target'))g.classList.remove('wire-target');wire.target=t;wire.targets=multi;for(const k of multi||(t?[t]:[]))$('tc-nodes').querySelector(`[data-id="${CSS.escape(k)}"]`)?.classList.add('wire-target');}
    drawGhostWires(wire,multi&&multi.filter(k=>k!==t).map(k=>{const tp=pos[k],side=wire.type==='peer'?(tp.x+NODE_W/2<s.x?'right':'left'):wire.type==='manage-up'?'out':'in';return wirePath(s,wire.anchorSide,portXY(tp,side),side);}));}
  /** 连线拖到「多选中的某个节点」上：选中的所有成员节点都是目标（ComfyUI 那样一次连多个）。 */
  function multiTargets(t,skip){const pos=positions(canvasNodes()),ts=[...selection].filter(k=>pos[k]&&!skip.includes(k));return ts.length>1&&ts.includes(t)?ts:null;}
  function drawGhostWires(w,ds){for(const p of w.ghosts||[])p.remove();w.ghosts=(ds||[]).map(d=>{const p=svg('path',{d,class:(w.path.getAttribute('class')||'tc-wire')+' tc-wire-ghost'});$('tc-world').append(p);return p;});}
  function wireCancel(){const w=wire;wire=null;if(!w)return null;w.path.remove();drawGhostWires(w,null);stageEl.classList.remove('tc-wiring');for(const g of $('tc-nodes').querySelectorAll('.tc-node.wire-target'))g.classList.remove('wire-target');return w;}
  async function connectEdge(from,to,type){if(!from||!to||from===to)return false;const r=await act('teamEdges',{from,to:[to],type}),ok=r?.added||[],bad=r?.skipped||[];if(!ok.length&&bad.length)notice(bad[0].reason,true);return ok.length>0;}
  async function wireEnd(){const w=wireCancel();if(!w)return;const t=w.target;
    try{
      if(w.lift){const [from,to]=w.lift.split('>');
        if(t!==to){if(t){if(t!==from&&await connectEdge(from,t,'manage')){await act('teamEdge',{from,to,type:'none'});record('改接',async()=>{await api('teamEdge',{from,to:t,type:'none'});await api('teamEdges',{from,to:[to],type:'manage'});},async()=>{await api('teamEdges',{from,to:[t],type:'manage'});await api('teamEdge',{from,to,type:'none'});});}}else await delEdgeRec(from,to);}}
      else if(t&&w.targets?.length>1){const done=[];for(const k of w.targets){const [a,b]=w.type==='manage-up'?[k,w.id]:[w.id,k],type=w.type==='manage-up'?'manage':w.type;if(await connectEdge(a,b,type))done.push([a,b,type]);}
        if(done.length){record(`连线 ×${done.length}`,async()=>{for(const [a,b] of done)await api('teamEdge',{from:a,to:b,type:'none'});},async()=>{for(const [a,b,type] of done)await api('teamEdges',{from:a,to:[b],type});});notice(`已连到 ${done.length} 个节点`);}}
      else if(t){if(w.type==='manage-up')await addEdgeRec(t,w.id,'manage');else await addEdgeRec(w.id,t,w.type);}
      else if(w.cx!==undefined&&Math.hypot(w.cx-w.sx,w.cy-w.sy)>8){drawCanvas();updateHint();openSearch(w.cx,w.cy,{id:w.id,type:w.type,side:w.side});return;}
    }catch{}
    drawCanvas();updateHint();}
  function updateFeedsInPlace(pos,ppos,movedSet){const layer=$('tc-feeds');if(!layer)return;const feeds=feedsOf();if(!layer.children.length&&feeds.length){drawFeeds();return;}const byFid=new Map();for(const ch of layer.children){const fid=ch.getAttribute?.('data-fid');if(!fid||ch.tagName==='circle')continue;let arr=byFid.get(fid);if(!arr){arr=[];byFid.set(fid,arr);}arr.push(ch);}for(const f of feeds){if(movedSet&&!movedSet.has(f.from)&&!movedSet.has(f.to)&&!movedSet.has(baseOf(f.from))&&!movedSet.has(baseOf(f.to)))continue;const els=byFid.get(f.id);if(!els||!els.length)continue;const ends=feedEnds(f,pos,ppos);if(!ends)continue;const vp=viaOf(f),d=vp.length?viaPath(ends.a,vp,ends.b):spline(ends.a,'right',ends.b,'left');for(const elPath of els)elPath.setAttribute('d',d);}}
  function redrawEdgesOnly(movedSet=null){const pos=positions(canvasNodes());try{updateFeedsInPlace(pos,providerPos(),movedSet);}catch{}const paths=$('tc-edges').children;let i=0;for(const edge of nodeEdges()){const a=pos[edge.from],b=pos[edge.to];if(!a||!b)continue;const p=paths[i++],hit=paths[i++],dot=paths[i++];if(movedSet&&!movedSet.has(edge.from)&&!movedSet.has(edge.to))continue;const d=edgePath(a,b,edge.type);p?.setAttribute('d',d);hit?.setAttribute('d',d);if(dot)placeDot(dot,p,edgeMidpoint(a,b,edge.type));}for(const f of $('tc-flows')?.children||[]){if(movedSet&&!movedSet.has(f.dataset.from)&&!movedSet.has(f.dataset.to))continue;const a=pos[f.dataset.from],b=pos[f.dataset.to];if(a&&b)f.setAttribute('d',edgePath(a,b,f.dataset.type));}}
  function edgeMidpoint(a,b,type){const p0=type==='manage'?portXY(a,'out'):portXY(a,a.x<=b.x?'right':'left'),p1=type==='manage'?portXY(b,'in'):portXY(b,a.x<=b.x?'left':'right');return {x:(p0.x+p1.x)/2,y:(p0.y+p1.y)/2};}
  function placeDot(dot,path,midPt){if(midPt){dot.setAttribute('cx',midPt.x);dot.setAttribute('cy',midPt.y);return;}try{const L=path.getTotalLength(),q=path.getPointAtLength(L/2);dot.setAttribute('cx',q.x);dot.setAttribute('cy',q.y);}catch{}}
  function edgePath(a,b,type){
    if(type==='manage')return spline(portXY(a,'out'),'out',portXY(b,'in'),'in');
    const ltr=a.x<=b.x;return ltr?spline(portXY(a,'right'),'right',portXY(b,'left'),'left'):spline(portXY(a,'left'),'left',portXY(b,'right'),'right');
  }
  function chatTaskOwner(taskId){return team().chat.find(m=>m.kind==='task'&&m.taskId===taskId)?.assignee||null;}
  /* 节点视图（有 memberId）按 assigneeNode 认领，避免同一模板的 swe#2/#3 任务记到 swe#1 头上 */
  function taskOwnedBy(taskId,m){const x=team().chat.find(c=>c.kind==='task'&&c.taskId===taskId);if(!x||!m)return false;return m.memberId?(x.assigneeNode||x.assignee)===m.id:x.assignee===m.id;}
  async function nodeClick(m,event){const multi=!!(event&&(event.ctrlKey||event.metaKey));
    if(!linkMode){if(multi){if(selection.has(m.id))selection.delete(m.id);else selection.add(m.id);}else selection=selection.size===1&&selection.has(m.id)?new Set():new Set([m.id]);selectedEdge=null;updateHint();drawCanvas();return;}
    if(!linkFrom){linkFrom=m.id;pendingLinks.clear();updateHint();drawCanvas();return;}
    if(linkFrom===m.id){if(!pendingLinks.size)linkFrom=null;updateHint();drawCanvas();return;}
    // 按住 Ctrl 逐个点选下级，松开 Ctrl 一次连好
    if(multi){if(pendingLinks.has(m.id))pendingLinks.delete(m.id);else pendingLinks.add(m.id);updateHint();drawCanvas();return;}
    await commitLinks([m.id]);
  }
  async function commitLinks(ids){const from=linkFrom,type=linkMode;ids=[...new Set(ids)].filter(id=>id!==from);linkFrom=null;pendingLinks.clear();if(!from||!type||!ids.length){updateHint();drawCanvas();return;}
    try{const r=await act('teamEdges',{from,to:ids,type}),ok=r?.added||[],bad=r?.skipped||[],names=ok.map(memberName).join('、');if(ok.length)record('连线',async()=>{for(const to of ok)await api('teamEdge',{from,to,type:'none'});},()=>api('teamEdges',{from,to:ok,type}));
      if(ok.length)notice((type==='manage'?`${memberName(from)} 现在管理 ${names}`:`${memberName(from)} ⇄ ${names} 可以协作`)+(bad.length?`；跳过 ${bad.length} 位（${bad[0].reason}）`:''),false);else if(bad.length)notice(bad[0].reason,true);}catch{}
    updateHint();drawCanvas();}
  function setLinkMode(mode){linkMode=linkMode===mode?null:mode;linkFrom=null;selectedEdge=null;selection.clear();pendingLinks.clear();$('tc-link-manage')?.setAttribute('aria-pressed',String(linkMode==='manage'));$('tc-link-peer')?.setAttribute('aria-pressed',String(linkMode==='peer'));updateHint();drawCanvas();}
  function updateHint(){const bar=$('tc-link-hint');if(!bar)return;bar.replaceChildren();
    if(selection.size&&!linkMode&&!selectedEdge){const nowNodes=canvasNodes(),list=[...selection].map(id=>nowNodes.find(x=>x.id===id)).filter(Boolean);selection=new Set(list.map(m=>m.id));
      if(list.length===1){const m=list[0];bar.append(el('span',`${m.name} · ${roleName(m.roleId)}`));if(!m.temporary){const e=el('button','编辑成员','tc-ghost');e.onclick=()=>editMember(m);bar.append(e);}if(m.kind==='api'){const d=el('button','💬 私聊','tc-ghost');d.onclick=()=>openChat('dm:'+m.id);bar.append(d);}const r=el('button','移出画布','tc-danger-link');r.title='只从团队画布移除，并删掉它的连线；成员本身不删除';r.onclick=()=>removeFromCanvas([m.id]);bar.append(r);bar.hidden=false;return;}
      if(list.length>1){bar.append(el('span',`已选 ${list.length} 位成员 · 拖动任意一位可整体移动`));const r=el('button','移出画布','tc-danger-link');r.title='只从团队画布移除，并删掉它们的连线；成员本身不删除';r.onclick=()=>removeFromCanvas(list.map(m=>m.id));const c=el('button','取消选择','tc-ghost');c.onclick=()=>{selection.clear();updateHint();drawCanvas();};bar.append(r,c);bar.hidden=false;return;}}
    if(selectedEdge){const [from,to]=selectedEdge.split('>'),edge=nodeEdges().find(e=>e.from===from&&e.to===to);bar.append(el('span',edge?.type==='manage'?`${memberName(from)} → ${memberName(to)}（管理）`:`${memberName(from)} ⇄ ${memberName(to)}（协作）`));const b=el('button','删除连线','tc-danger-link');b.onclick=async()=>{try{await delEdgeRec(from,to);selectedEdge=null;updateHint();}catch{}};bar.append(b);bar.hidden=false;return;}
    if(linkMode){const many=pendingLinks.size?`（已选 ${pendingLinks.size} 位，松开 Ctrl 完成）`:'';bar.append(el('span',linkMode==='manage'?(linkFrom?`已选上级「${memberName(linkFrom)}」，点下级；按住 Ctrl 可多选，或拖框选多位${many}`:'管理连线：先点上级'):(linkFrom?`已选「${memberName(linkFrom)}」，点另一位；按住 Ctrl 可多选，或拖框选多位${many}`:'协作连线：点第一位成员')));if(pendingLinks.size){const ok=el('button',`连接 ${pendingLinks.size} 位`,'tc-primary');ok.onclick=()=>commitLinks([...pendingLinks]);bar.append(ok);}const b=el('button','完成','tc-ghost');b.onclick=()=>setLinkMode(linkMode);bar.append(b);bar.hidden=false;return;}
    bar.hidden=true;}
  // ---------- 视图（ComfyUI 手感）：左键拖空白处/空格/中键平移、滚轮以光标为中心缩放、Ctrl+拖动框选（Shift 加选）、双击空白处搜索添加、右键菜单、Ctrl+Z/Y 撤销重做、. 适应画布 ----------
  const stageEl=$('tc-scroll'),canvasEl=$('tc-canvas');
  let cachedCanvasRect=null,cachedCanvasRectAt=0,miniRaf=0;
  function getCanvasRect(force=false){const now=Date.now();if(!force&&cachedCanvasRect&&now-cachedCanvasRectAt<120)return cachedCanvasRect;cachedCanvasRect=canvasEl.getBoundingClientRect();cachedCanvasRectAt=now;return cachedCanvasRect;}
  function scheduleMini(){if(miniRaf)return;miniRaf=requestAnimationFrame(()=>{miniRaf=0;renderMini();});}
  function applyView(fast=false){$('tc-world').setAttribute('transform',`translate(${view.x},${view.y}) scale(${view.k})`);$('tc-grid').setAttribute('patternTransform',`translate(${view.x},${view.y}) scale(${view.k})`);const cw=$('cv-world'),tf=`translate(${view.x}px, ${view.y}px) scale(${view.k})`;if(cw)cw.style.transform=tf;if(wLayer)wLayer.style.transform=tf;const zp=$('cv-zoom-pct');if(zp)zp.textContent=Math.round(view.k*100)+'%';if(fast)scheduleMini();else renderMini();}
  // collab-style: 工具栏缩放/适应/居中平滑过渡（按屏幕中心的世界坐标插值、缩放按比例插值）；滚轮、拖动一开始就停下，不和拖动/平移抢
  let viewAnim=null;
  function animView(fn,ms=90){if(viewAnim)viewAnim.finish();const W=stageEl.clientWidth,H=stageEl.clientHeight,from={x:view.x,y:view.y,k:view.k};fn();const to={x:view.x,y:view.y,k:view.k};
    if(!motionOK()||!W||!H||(Math.abs(from.k-to.k)<1e-4&&Math.abs(from.x-to.x)<.5&&Math.abs(from.y-to.y)<.5))return;
    const c0={x:(W/2-from.x)/from.k,y:(H/2-from.y)/from.k},c1={x:(W/2-to.x)/to.k,y:(H/2-to.y)/to.k},t0=performance.now();let done=false,raf=0,timer=0;
    const set=t=>{const e=1-Math.pow(1-t,3),k=from.k*Math.pow(to.k/from.k,e),cx=c0.x+(c1.x-c0.x)*e,cy=c0.y+(c1.y-c0.y)*e;view.x=W/2-cx*k;view.y=H/2-cy*k;view.k=k;applyView(true);};
    const end=snap=>{if(done)return;done=true;cancelAnimationFrame(raf);clearTimeout(timer);if(snap){view.x=to.x;view.y=to.y;view.k=to.k;applyView();}if(viewAnim===a)viewAnim=null;};
    const a={finish:()=>end(true),stop:()=>end(false)};viewAnim=a;
    let last=t0;const step=()=>{if(done)return;const now=performance.now(),t=(now-t0)/ms;/* 卡顿（一帧超过 40ms）就直接到位，不拖慢 */if(t>=1||now-last>40){end(true);return;}last=now;set(t);raf=requestAnimationFrame(step);};
    set(0);raf=requestAnimationFrame(step);timer=setTimeout(()=>end(true),ms+5);}
  const stopViewAnim=event=>{if(viewAnim&&!(event.target.closest&&event.target.closest('.cv-zoombar,.tc-minimap')))viewAnim.stop();};
  stageEl.addEventListener('wheel',stopViewAnim,{capture:true,passive:true});stageEl.addEventListener('pointerdown',stopViewAnim,true);
  let viewSaveTimer=0;const saveView=()=>{clearTimeout(viewSaveTimer);viewSaveTimer=setTimeout(remember,300);};
  function toWorld(cx,cy){const r=getCanvasRect();return {x:(cx-r.left-view.x)/view.k,y:(cy-r.top-view.y)/view.k};}
  function zoomAt(k,cx,cy,fast=false){k=Math.min(3,Math.max(0.1,k));const r=getCanvasRect(),px=cx-r.left,py=cy-r.top;view.x=px-(px-view.x)*k/view.k;view.y=py-(py-view.y)*k/view.k;view.k=k;applyView(fast);saveView();}
  function fitView(){const pos=[...Object.values(positions(canvasNodes())).map(p=>({x:p.x,y:p.y,w:NODE_W,h:p.h})),...aiRects()],w=stageEl.clientWidth||800,h=stageEl.clientHeight||500,top=64;if(!pos.length){view={x:0,y:0,k:1};applyView();saveView();return;}
    const minX=Math.min(...pos.map(p=>p.x)),minY=Math.min(...pos.map(p=>p.y)),maxX=Math.max(...pos.map(p=>p.x+p.w)),maxY=Math.max(...pos.map(p=>p.y+p.h)),k=Math.min(1,Math.max(0.25,Math.min((w-80)/(maxX-minX),(h-top-40)/(maxY-minY))));
    view={k,x:(w-(maxX-minX)*k)/2-minX*k,y:top+(h-top-(maxY-minY)*k)/2-minY*k};applyView();saveView();}
  let wheelRaf=0,wheelPanDx=0,wheelZoomFactor=1,wheelCx=0,wheelCy=0;
  stageEl.addEventListener('wheel',event=>{if(!isCanvasVisible()||event.target.closest('.tc-minimap,.cv-browser img,.cv-zoombar,.tc-wedit'))return;event.preventDefault();closeMenus();
    const dy=event.deltaY*(event.deltaMode===1?16:1);
    if(event.shiftKey&&!event.ctrlKey&&!event.metaKey){wheelPanDx+=dy||event.deltaX;}
    else{if(event.altKey)altZoomed=true;wheelZoomFactor*=Math.exp(-dy*(event.ctrlKey&&Math.abs(dy)<40?0.01:0.0015));wheelCx=event.clientX;wheelCy=event.clientY;}
    if(!wheelRaf)wheelRaf=requestAnimationFrame(()=>{wheelRaf=0;if(wheelPanDx!==0){view.x-=wheelPanDx;wheelPanDx=0;applyView(true);saveView();}if(wheelZoomFactor!==1){const f=wheelZoomFactor;wheelZoomFactor=1;zoomAt(view.k*f,wheelCx,wheelCy,true);}});},{passive:false});
  canvasEl.addEventListener('mousedown',event=>{if(event.button===1)event.preventDefault();});
  canvasEl.addEventListener('auxclick',event=>{if(event.button===1)event.preventDefault();});
  canvasEl.addEventListener('pointerdown',event=>{if(!isCanvasVisible())return;if(event.button===1||event.button===0&&spaceDown){event.preventDefault();event.stopPropagation();const midNodeId=event.button===1?(event.target.closest?.('.tc-node')?.dataset?.id||''):'';pan={sx:event.clientX,sy:event.clientY,ox:view.x,oy:view.y,moved:!midNodeId,midNodeId};canvasEl.setPointerCapture(event.pointerId);if(!midNodeId)stageEl.classList.add('tc-panning');}},true);
  canvasEl.addEventListener('pointerdown',event=>{closeMenus();if(event.button!==0||pan||event.target.closest('.tc-node,.tc-edge-hit,.tc-edge-dot'))return;
    // ComfyUI：左键拖空白处平移画布；Ctrl（或 Shift 加选）拖动才框选；连线模式下仍按原来的框选
    if(!(event.ctrlKey||event.metaKey||event.shiftKey||linkMode)){pan={sx:event.clientX,sy:event.clientY,ox:view.x,oy:view.y,click:true,moved:false};canvasEl.setPointerCapture(event.pointerId);return;}
    const p=toWorld(event.clientX,event.clientY);marquee={sx:event.clientX,sy:event.clientY,x0:p.x,y0:p.y,add:event.shiftKey,moved:false,rect:null,box:null,nodeEls:[...$('tc-nodes').querySelectorAll('.tc-node')],pnodeEls:[...($('tc-pnodes')?.querySelectorAll('.tc-pnode')||[])]};canvasEl.setPointerCapture(event.pointerId);});
  function pHitIds(b){return Object.entries(providerPos()).filter(([,p])=>p.x<b.x+b.w&&p.x+(p.w||PW)>b.x&&p.y<b.y+b.h&&p.y+p.h>b.y).map(([id])=>id);}
  function hitIds(b){const pos=positions(canvasNodes());return Object.entries(pos).filter(([,p])=>p.x<b.x+b.w&&p.x+NODE_W>b.x&&p.y<b.y+b.h&&p.y+p.h>b.y).map(([id])=>id);}
  let stageMoveRaf=0,stagePendingEv=null;
  const applyCanvasMove=event=>{
    if(wire){wireMove(event);return;}
    if(fwire){fwireMove(event);return;}
    if(pan){if(!pan.moved&&Math.abs(event.clientX-pan.sx)+Math.abs(event.clientY-pan.sy)<4)return;if(!pan.moved){pan.moved=true;stageEl.classList.add('tc-panning');}view.x=pan.ox+event.clientX-pan.sx;view.y=pan.oy+event.clientY-pan.sy;applyView(true);return;}
    if(!marquee)return;if(!marquee.moved&&Math.abs(event.clientX-marquee.sx)+Math.abs(event.clientY-marquee.sy)<4)return;marquee.moved=true;
    const p=toWorld(event.clientX,event.clientY),box={x:Math.min(p.x,marquee.x0),y:Math.min(p.y,marquee.y0),w:Math.abs(p.x-marquee.x0),h:Math.abs(p.y-marquee.y0)};marquee.box=box;
    if(!marquee.rect){marquee.rect=svg('rect',{class:'tc-marquee'});$('tc-world').append(marquee.rect);}for(const k of ['x','y','w','h'])marquee.rect.setAttribute(k==='w'?'width':k==='h'?'height':k,String(box[k]));
    const hit=new Set(hitIds(box));for(const g of (marquee.nodeEls||$('tc-nodes').querySelectorAll('.tc-node')))g.classList.toggle('marquee-hit',hit.has(g.dataset.id)&&g.dataset.id!==linkFrom);const ph=new Set(linkMode?[]:pHitIds(box));for(const g of (marquee.pnodeEls||$('tc-pnodes')?.querySelectorAll('.tc-pnode')||[]))g.classList.toggle('marquee-hit',ph.has(g.dataset.pid));};
  canvasEl.addEventListener('pointermove',event=>{
    lastClientPt={x:event.clientX,y:event.clientY};
    if(!wire&&!fwire&&!pan&&!marquee)return;
    stagePendingEv={clientX:event.clientX,clientY:event.clientY};
    if(!stageMoveRaf)stageMoveRaf=requestAnimationFrame(()=>{stageMoveRaf=0;const pev=stagePendingEv;stagePendingEv=null;if(pev)applyCanvasMove(pev);});});
  function endPointer(){
    if(stageMoveRaf){cancelAnimationFrame(stageMoveRaf);stageMoveRaf=0;}
    if(stagePendingEv){const pev=stagePendingEv;stagePendingEv=null;applyCanvasMove(pev);}
    if(wire){wireEnd();return;}
    if(pan){const pn=pan;pan=null;stageEl.classList.remove('tc-panning');renderMini();saveView();if(pn.midNodeId&&!pn.moved){const m=canvasNodes().find(x=>x.id===pn.midNodeId);if(m&&m.kind==='api')openStandaloneConv('dm:'+m.id);return;}if(pn.click&&!pn.moved&&(selectedEdge||selection.size)){selectedEdge=null;selection.clear();updateHint();drawCanvas();}return;}
    if(!marquee)return;const m=marquee;marquee=null;m.rect?.remove();
    if(!m.moved){if(selectedEdge||selection.size){selectedEdge=null;selection.clear();updateHint();drawCanvas();}return;}
    const ids=hitIds(m.box);
    if(linkMode){if(linkFrom)commitLinks([...pendingLinks,...ids]);else if(ids.length===1){linkFrom=ids[0];updateHint();drawCanvas();}else{notice(linkMode==='manage'?'先单击选中上级，再框选下级':'先单击选中一位成员，再框选要协作的成员');drawCanvas();}return;}
    const all=[...ids,...pHitIds(m.box)];selection=m.add?new Set([...selection,...all]):new Set(all);selectedEdge=null;updateHint();drawCanvas();}
  canvasEl.addEventListener('pointerup',endPointer);canvasEl.addEventListener('pointercancel',endPointer);
  const typing=t=>t&&t.closest&&t.closest('input,textarea,select,[contenteditable="true"]');
  document.addEventListener('keydown',event=>{if(!isCanvasVisible()||typing(event.target))return;
    if(event.key==='Escape'&&wire){event.preventDefault();wireCancel();drawCanvas();updateHint();return;}
    if((event.key==='Delete'||event.key==='Backspace')&&!linkMode&&!wire){if(selectedEdge){event.preventDefault();const [from,to]=selectedEdge.split('>');selectedEdge=null;delEdgeRec(from,to).then(()=>{updateHint();drawCanvas();}).catch(()=>{});return;}}
    if((event.ctrlKey||event.metaKey)&&!event.altKey){const k=event.key.toLowerCase();if(k==='z'&&!event.shiftKey){event.preventDefault();undoStep(true);return;}if(k==='y'||(k==='z'&&event.shiftKey)){event.preventDefault();undoStep(false);return;}}
    if(event.key==='.'&&!event.ctrlKey&&!event.metaKey&&!event.altKey){event.preventDefault();animView(fitView);return;}
    if(event.code==='Space'){event.preventDefault();if(!spaceDown){spaceDown=true;stageEl.classList.add('tc-pan-ready');}return;}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'&&!linkMode){event.preventDefault();selection=new Set([...canvasNodes().map(m=>m.id),...Object.keys(providersOf())]);selectedEdge=null;updateHint();drawCanvas();}});
  document.addEventListener('keyup',event=>{
    if(event.code==='Space'){spaceDown=false;stageEl.classList.remove('tc-pan-ready');if(page==='canvas'&&!typing(event.target))event.preventDefault();}
    if((event.key==='Control'||event.key==='Meta')&&linkMode&&linkFrom&&pendingLinks.size)commitLinks([...pendingLinks]);
    if(event.key==='Alt'&&altZoomed){event.preventDefault();altZoomed=false;}});
  window.addEventListener('blur',()=>{spaceDown=false;stageEl.classList.remove('tc-pan-ready');});
  async function autoArrange(){const list=canvasNodes();if(!list.length)return;const cur=positions(list),old=Object.fromEntries(Object.entries(cur).map(([id,p])=>[id,{x:p.x,y:p.y}])),pos=autoLayout(list);localPos={};try{await act('teamLayout',{nodes:pos});record('自动排列',()=>setLayout(old),()=>setLayout(pos));fitView();}catch{}}
  window.addEventListener('resize',()=>{cachedCanvasRect=null;if(data&&!drag)drawCanvas();});
  // canvas-toolbar-edit: 右下角工具栏（缩放 −/%/+、适应；自动排列、居中在下面 canvas-console 部分接上；预设在同一条里）
  const stageMid=()=>{const r=getCanvasRect(true);return [r.left+r.width/2,r.top+r.height/2];};
  $('cv-zoom-in').onclick=()=>animView(()=>zoomAt(view.k*1.2,...stageMid()));$('cv-zoom-out').onclick=()=>animView(()=>zoomAt(view.k/1.2,...stageMid()));$('cv-zoom-pct').onclick=()=>animView(()=>zoomAt(1,...stageMid()));$('cv-fit').onclick=()=>animView(fitView);

  // ---------- single-canvas：成员节点与在线 AI 同一张画布（同一个平移/缩放），供下面的 canvas-console 部分使用 ----------
  var canvasHooks={needFit:false,aiRects:()=>[],memberChanged(){if(canvasHooks.needFit&&isCanvasVisible()&&stageEl.clientWidth&&(canvasMembers().length||aiRects().length)){canvasHooks.needFit=false;fitView();}}};
  function aiRects(){let out=[];try{out=canvasHooks.aiRects()||[];}catch{}/* collab-ports: 接口节点也参与适应画布 / 找空位 */try{const pv=providersOf();out=[...out,...Object.entries(providerPos()).map(([id,p])=>({x:p.x,y:p.y,w:p.w||PW,h:p.h,color:isNoteProvider(pv[id])?noteColorOf(pv[id]):''}))];}catch{}return out;}
  window.__ocCanvas={
    view:()=>view,
    ready:()=>!!data,
    ws:()=>data?.workspaceId||'',
    setAiRects(fn){canvasHooks.aiRects=fn;},
    aiChanged(){renderMini();canvasHooks.memberChanged();},
    // 成员节点在画布坐标里的位置（在线 AI 的连线、侧栏定位用）
    memberBox(id){const ps=positions(canvasNodes()),p=ps[id]||ps[Object.keys(ps).find(k=>baseOf(k)===id)];return p?{x:p.x,y:p.y,w:NODE_W,h:p.h}:null;},
    memberBounds(){const ps=Object.values(positions(canvasNodes()));if(!ps.length)return null;return {x1:Math.min(...ps.map(p=>p.x)),y1:Math.min(...ps.map(p=>p.y)),x2:Math.max(...ps.map(p=>p.x+NODE_W)),y2:Math.max(...ps.map(p=>p.y+p.h))};},
    centerOn(x,y){view.x=stageEl.clientWidth/2-x*view.k;view.y=stageEl.clientHeight/2-y*view.k;applyView();saveView();},
    selectMember(id){if(!onCanvas(id))return false;selection=new Set([id]);selectedEdge=null;drawCanvas();const b=window.__ocCanvas.memberBox(id);if(b)window.__ocCanvas.centerOn(b.x+b.w/2,b.y+b.h/2);return true;},
    fit:()=>fitView(),
    autoArrange:()=>autoArrange(),
    focusMember(){const id=[...selection].find(onCanvas);const b=id&&window.__ocCanvas.memberBox(id);if(!b)return false;window.__ocCanvas.centerOn(b.x+b.w/2,b.y+b.h/2);return true;},
    closeMenus:()=>closeMenus(),
    animView:(fn)=>animView(fn),
    makeEnter:(cls)=>makeEnter(cls),
    setNodeFilter(q,flt){const nq=String(q||''),nf=String(flt||'all');if(nq===cvNodeQuery&&nf===cvNodeFilter)return;cvNodeQuery=nq;cvNodeFilter=nf;drawCanvas();},
    memberIdsMatching(q){const ql=String(q||'').toLowerCase();return canvasNodes().filter(m=>!ql||[m.name,roleName(m.roleId),shortModel(m),m.goal].some(s=>String(s||'').toLowerCase().includes(ql))).map(m=>m.id);},
    nodeCount:()=>canvasNodes().length,
    nodeStats(){const list=canvasNodes(),b=data?.team?.busy;return {all:list.length,working:list.filter(m=>m.enabled&&(busyIs(b,m)||(data?.tasks||[]).some(t=>t.status==='running'&&taskOwnedBy(t.id,m)))).length,offline:list.filter(m=>m.enabled===false).length};}
  };

  // ---------- canvas-toolbar-edit：节点内编辑（改名 / 岗位 / 模型 / 启用 / 子代理）----------
  // 编辑框在画布上方的 HTML 层（跟着平移缩放），状态每 3 秒推送重画节点也不会动它；保存走成员页同一个 saveEmployee（带 expected_version）/ teamMemberSettings；
  // 已保存但推送还没带回来的改动先叠在成员上（wEdits），旧推送不会把节点闪回旧值。
  var wLayer=null,wEdit=null,wPop=null,titleClick={id:null,at:0},wEdits={};
  function ensureWLayer(){if(wLayer&&wLayer.isConnected)return wLayer;wLayer=el('div',null,'tc-wlayer');wLayer.id='tc-wlayer';stageEl.append(wLayer);wLayer.style.transform=`translate(${view.x}px, ${view.y}px) scale(${view.k})`;return wLayer;}
  const wKeys=['name','roleId','model','enabled'];
  function applyEdits(){for(const [id,e] of Object.entries(wEdits)){const m=members().find(x=>x.id===id);if(!m){delete wEdits[id];continue;}
      const same=Object.keys(e.patch).every(k=>JSON.stringify(m[k])===JSON.stringify(e.patch[k]));
      if(same&&(m.version||0)>=(e.version||0)||Date.now()-e.at>15000){delete wEdits[id];continue;}
      Object.assign(m,e.patch);if((e.version||0)>(m.version||0))m.version=e.version;}}
  async function putMember(id,patch){id=baseOf(id);const m=members().find(x=>x.id===id);if(!m)throw Error('成员不存在。');const next={...m,...patch};
    const body={id,expected_version:m.version,name:String(next.name||'').trim(),kind:next.kind,roleId:next.roleId,model:next.kind==='api'?next.model||null:null,allowedPaths:Array.isArray(next.allowedPaths)&&next.allowedPaths.length?next.allowedPaths:['.'],allowShell:next.allowShell===true,canManage:next.canManage===true,enabled:next.enabled!==false,...customOf(next)};
    if(!body.name)throw Error('名字不能为空。');
    const before=Object.fromEntries(Object.keys(patch).map(k=>[k,m[k]]));Object.assign(m,patch);wEdits[id]={patch:{...(wEdits[id]?.patch||{}),...patch},at:Date.now(),version:0};drawCanvas();drawMembers();
    try{const saved=await act('saveEmployee',body);const v=saved?.version||((m.version||0)+1);if(wEdits[id])wEdits[id].version=v;m.version=Math.max(m.version||0,v);return before;}
    catch(error){if(wEdits[id]){for(const k of Object.keys(patch))delete wEdits[id].patch[k];if(!Object.keys(wEdits[id].patch).length)delete wEdits[id];}Object.assign(m,before);lastCanvasSig='';drawCanvas();drawMembers();throw error;}}
  async function saveMemberRec(id,patch,label){id=baseOf(id);const m=members().find(x=>x.id===id);if(!m)return;if(Object.keys(patch).every(k=>JSON.stringify(m[k])===JSON.stringify(patch[k])))return;
    try{const before=await putMember(id,patch);record(label,()=>putMember(id,before),()=>putMember(id,patch));}catch{}}
  async function putSub(id,allow){id=baseOf(id);const st=team().settings?.[id]||{},old=st.allowSubagents===true,nextOpts=normalizeSubOptsFront({...(st.subagentOptions||{}),enabled:allow},allow);await act('teamMemberSettings',{memberId:id,allowSubagents:allow,maxSubagents:nextOpts.maxActive,subagentOptions:nextOpts});if(data.team){data.team.settings={...(data.team.settings||{}),[id]:{...st,allowSubagents:allow,maxSubagents:nextOpts.maxActive,subagentOptions:nextOpts}};}if(editing?.id===id){editorSubOpts=nextOpts;paintEditorSubBtn();}drawCanvas();drawMembers();return old;}
  async function saveSubRec(id,allow){id=baseOf(id);try{const old=await putSub(id,allow);record(allow?'允许子代理':'关闭子代理',()=>putSub(id,old),()=>putSub(id,allow));}catch{}}
  // ---------- member-custom：画布节点「更多」浮动面板（保存走 saveEmployee）----------
  const EFFORT_LABEL={minimal:'极低',low:'低',medium:'中',high:'高',xhigh:'很高',max:'最高',disabled:'关闭思考'};
  const mcat=()=>data?.memberCatalog||{tools:[{id:'read',label:'读取文件'},{id:'write',label:'写入文件'},{id:'command',label:'运行命令'},{id:'browser',label:'浏览器 / 屏幕查看'}],mcpServers:[],confirm:[{id:'command',label:'运行命令'},{id:'delete',label:'删除文件'},{id:'write',label:'任何文件写入'},{id:'mcp',label:'调用 MCP 工具'}],efforts:['minimal','low','medium','high','xhigh','max','disabled']};
  function isMemberReadOnly(m){return Array.isArray(m?.tools)&&!m.tools.includes('write')&&!m.tools.includes('command');}
  function customEditor(m,opts={}){
    const root=el('div',null,'tc-cust'),cat=mcat();
    const sec=(title,key)=>{const d=el('details',null,'tc-more tc-cust-sec');d.dataset.sec=key;d.open=opts.open!==false;const s=el('summary',title);d.append(s);root.append(d);return d;};
    const field=(parent,label,input,key)=>{const l=el('label',null,'tc-field');l.append(el('span',label),input);input.dataset.k=key;parent.append(l);return input;};
    const area=(ph,val,rows)=>{const t=el('textarea');t.rows=rows||3;t.placeholder=ph;t.value=val||'';t.spellcheck=false;return t;};
    const checks=(parent,title,key)=>{const box=el('div',null,'tc-cust-checks');box.dataset.k=key;parent.append(el('div',title,'tc-cust-h'),box);return box;};
    const check=(parent,id,label,on,title)=>{const l=el('label',null,'tc-check');const c=el('input');c.type='checkbox';c.value=id;c.checked=!!on;l.append(c,el('span',label));if(title)l.title=title;parent.append(l);return c;};
    const s1=sec('个人设定','prompt');
    const pSel=el('select');pSel.append(new Option('跟随协作默认',''),new Option('无（不加人设）','__none__'));for(const p of (data?.personaLibrary||[]))pSel.append(new Option(p.name,p.id));pSel.value=m?.personaId==='__none__'?'__none__':(data?.personaLibrary||[]).some(p=>p.id===m?.personaId)?m.personaId:'';field(s1,'人设',pSel,'personaId');
    const mergedPrompt=[m?.goal,m?.backstory].map(s=>String(s||'').trim()).filter(Boolean).join('\n\n');
    const back=field(s1,'职责与提示词',area('补充职责边界、技术偏好或验收标准',mergedPrompt,3),'backstory');
    const s2=sec('工具与权限','tools');
    const restricted=Array.isArray(m?.tools),tl=checks(s2,'可用工具','tools'),toolBoxes=[];
    for(const t of cat.tools)toolBoxes.push(check(tl,t.id,t.label,restricted?m.tools.includes(t.id):true,t.hint));
    const servers=[...(cat.mcpServers||[]).map(x=>x.id)];if(restricted)for(const t of m.tools)if(t.startsWith('mcp:')&&!servers.includes(t.slice(4)))servers.push(t.slice(4));
    for(const id of servers)toolBoxes.push(check(tl,'mcp:'+id,'MCP · '+id,restricted&&m.tools.includes('mcp:'+id),'该 MCP 服务器的工具'));
    const cl=checks(s2,'需要我确认','confirm'),confBoxes=cat.confirm.map(c=>check(cl,c.id,c.label,(m?.confirm||[]).includes(c.id)));
    const scope=field(s2,'可写范围（留空为整个项目）',area('整个项目',(m?.writeScope||[]).join('\n'),2),'writeScope');
    const s3=sec('模型参数','model');
    let mcfg={...(m?.modelConfig||(m?.reasoningEffort?{reasoningEffort:m.reasoningEffort}:{}))},mcfgSummary=typeof m?.modelConfigSummary==='string'?m.modelConfigSummary:'',curModelRef=m?.model||null,cfgSeq=0;
    const num=(min,max,step,val)=>{const i=el('input');i.type='number';i.min=String(min);if(max!=null)i.max=String(max);i.step=String(step);i.placeholder='默认';i.value=val??'';return i;};
    const par=field(s3,'并行上限（节点数）',num(1,null,1,m?.maxParallel),'maxParallel');par.placeholder='不限';
    const parRow=par?.closest?.('.tc-field');
    const dyn=el('div',null,'tc-mparams');s3.append(dyn);
    const cfgBtn=el('button',null,'tc-mpick-btn');cfgBtn.type='button';
    const cfgRow=field(dyn,'思考与额外配置',cfgBtn,'modelConfig')?.closest?.('.tc-field')||dyn;
    const paintCfg=info=>{
      if(!info||!info.visible){cfgRow.hidden=true;cfgRow.style.display='none';return;}
      cfgRow.hidden=false;cfgRow.style.display='';
      cfgBtn.textContent=String(info.summary||info.label||'默认');
    };
    cfgBtn.onclick=async e=>{
      e.preventDefault();
      if(!curModelRef||!curModelRef.vendor||!curModelRef.id||String(curModelRef.vendor)==='allde-follow-chat'||String(curModelRef.id||'').startsWith('oc-duty:'))return;
      try{
        const info=await modelConfigAt(cfgBtn,curModelRef,mcfg,'pick');
        if(!cfgBtn.isConnected||!info)return;
        mcfg=info.config&&typeof info.config==='object'?{...info.config}:{};
        mcfgSummary=Object.keys(mcfg).length?String(info.summary||info.label||''):'';
        paintCfg(info);
      }catch(err){notice(String(err?.message||err),true);}
    };
    const setModel=(ref,resetCfg=false)=>{
      const prevKey=curModelRef?`${curModelRef.vendor}/${curModelRef.id}`:'';
      const nextKey=ref?`${ref.vendor}/${ref.id}`:'';
      curModelRef=ref||null;
      if(resetCfg||(prevKey&&nextKey&&prevKey!==nextKey)){mcfg={};mcfgSummary='';}
      const duty=String(ref?.id||'').startsWith('oc-duty:');
      if(parRow&&parRow!==s3){parRow.hidden=duty;parRow.style.display=duty?'none':'';}
      if(duty)par.value='';
      const seq=++cfgSeq;
      if(!ref||!ref.vendor||!ref.id||String(ref.vendor)==='allde-follow-chat'||duty){cfgRow.hidden=true;cfgRow.style.display='none';return;}
      cfgBtn.textContent=mcfgSummary||(mcfg.reasoningEffort?(EFFORT_LABEL[mcfg.reasoningEffort]||mcfg.reasoningEffort):'默认');
      modelConfigAt(null,ref,mcfg,'inspect').then(info=>{
        if(seq!==cfgSeq||!cfgBtn.isConnected)return;
        if(info?.config&&typeof info.config==='object')mcfg={...info.config};
        if(Object.keys(mCfgKeys(mcfg)).length&&info?.summary)mcfgSummary=String(info.summary);
        paintCfg(info);
      }).catch(()=>{});
    };
    const mCfgKeys=o=>o&&typeof o==='object'?Object.entries(o).filter(([k,v])=>k&&v!==''&&v!=null):[];
    setModel(m?.model||null);
    if(opts.open===false){
      s1.open=!!(m?.personaId||m?.goal||m?.backstory);
      s2.open=!!(m?.tools||m?.writeScope||m?.confirm);
      s3.open=true;
    }
    const setKind=kind=>{s3.hidden=kind==='mcp';};
    setKind(m?.kind||'api');
    return {root,setKind,setModel,read(){
      const mp=par.value.trim()===''?null:Number(par.value);if(mp!==null&&!(Number.isSafeInteger(mp)&&mp>=1))throw Error('并行上限必须是 ≥1 的整数；留空表示不限。');
      const on=toolBoxes.filter(b=>b.checked).map(b=>b.value),tools=cat.tools.every(x=>on.includes(x.id))&&!on.some(v=>v.startsWith('mcp:'))?null:on;
      const ws=scope.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),conf=confBoxes.filter(b=>b.checked).map(b=>b.value);
      const mc=Object.fromEntries(mCfgKeys(mcfg));
      return {personaId:pSel.value||null,goal:null,backstory:back.value.trim()||null,tools,writeScope:ws.length?ws:null,confirm:conf.length?conf:null,reasoningEffort:null,temperature:null,maxOutputTokens:null,fallbackModel:m?.fallbackModel||null,maxParallel:mp,modelConfig:Object.keys(mc).length?mc:null,modelConfigSummary:Object.keys(mc).length?(mcfgSummary||null):null};}};}
  var morePanel=null;
  function closeMorePanel(){if(!morePanel)return;const id=morePanel.id;morePanel.box.remove();morePanel=null;document.querySelector(`#tc-nodes [data-id="${CSS.escape(id)}"] .tc-wmore`)?.classList.remove('open');}
  function placeMorePanel(){if(!morePanel)return;const box=morePanel.box,n=document.querySelector(`#tc-nodes [data-id="${CSS.escape(morePanel.id)}"]`),r=n?n.getBoundingClientRect():{left:80,right:80,top:80},w=box.offsetWidth||340,h=Math.min(560,innerHeight-16);
    let left=r.right+10;if(left+w>innerWidth-8)left=Math.max(8,r.left-w-10);box.style.left=Math.round(left)+'px';box.style.maxHeight=h+'px';box.style.top=Math.round(Math.max(8,Math.min(r.top,innerHeight-8-Math.min(h,box.offsetHeight||h))))+'px';}
  function openMorePanel(id){closeWidgetEdit(true);closeWidgetPop();if(morePanel&&morePanel.id===id){closeMorePanel();return;}closeMorePanel();closeMenus();const m=members().find(x=>x.id===baseOf(id));if(!m||m.temporary)return;
    const ed=customEditor(m),box=el('div',null,'tc-morepanel tc-wedit');box.dataset.id=id;box.setAttribute('role','dialog');box.setAttribute('aria-label','更多设置');
    const head=el('div',null,'tc-morepanel-head'),title=el('span','更多设置 · '+m.name,'tc-morepanel-title'),x=el('button','✕','tc-icon-btn');x.type='button';x.title='关闭';x.setAttribute('aria-label','关闭');x.onclick=()=>closeMorePanel();head.append(title,x);
    const body=el('div',null,'tc-morepanel-body');body.append(ed.root);
    const foot=el('div',null,'tc-morepanel-foot'),err=el('span','','tc-morepanel-err'),cancel=el('button','取消','tc-ghost'),save=el('button','保存','tc-primary');cancel.type='button';save.type='button';cancel.onclick=()=>closeMorePanel();
    save.onclick=async()=>{err.textContent='';let patch;try{patch=ed.read();}catch(e){err.textContent=e.message;return;}const cur=members().find(y=>y.id===baseOf(id));if(!cur){closeMorePanel();return;}
      if(Object.keys(patch).every(k=>JSON.stringify(cur[k]??null)===JSON.stringify(patch[k]))){closeMorePanel();return;}
      save.disabled=true;try{const before=await putMember(id,patch);record('更多设置',()=>putMember(id,before),()=>putMember(id,patch));closeMorePanel();}catch(e){err.textContent=e.message;}finally{save.disabled=false;}};
    foot.append(err,el('span',null,'tc-grow'),cancel,save);box.append(head,body,foot);
    for(const t of ['pointerdown','mousedown','click','dblclick','contextmenu','wheel'])box.addEventListener(t,ev=>ev.stopPropagation());
    box.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.isComposing)return;if(ev.key==='Escape'){ev.preventDefault();closeMorePanel();}else if(ev.key==='Enter'&&(ev.ctrlKey||ev.metaKey)){ev.preventDefault();save.click();}});box.addEventListener('keyup',ev=>ev.stopPropagation());
    document.body.append(box);morePanel={id,box,editor:ed};placeMorePanel();document.querySelector(`#tc-nodes [data-id="${CSS.escape(id)}"] .tc-wmore`)?.classList.add('open');setTimeout(()=>ed.root.querySelector('textarea')?.focus(),0);}
  function closeWidgetEdit(commit){const e=wEdit;if(!e)return;wEdit=null;const v=e.input.value.trim();e.box.remove();if(commit&&v&&v!==e.old)saveMemberRec(e.id,{name:v},'改名');}
  function startRename(id){closeWidgetEdit(true);closeWidgetPop();const m=members().find(x=>x.id===baseOf(id)),p=positions(canvasNodes())[id];if(!m||!p||m.temporary)return;
    const box=el('div',null,'tc-wedit tc-wedit-name'),input=el('input');input.type='text';input.value=m.name;input.maxLength=40;input.setAttribute('aria-label','成员名字');input.spellcheck=false;box.append(input);
    box.style.left=(p.x+22)+'px';box.style.top=(p.y+3)+'px';box.style.width=(NODE_W-22-8)+'px';box.style.height=(TITLE_H-6)+'px';
    for(const t of ['pointerdown','mousedown','dblclick','click','contextmenu'])box.addEventListener(t,ev=>ev.stopPropagation());
    input.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.isComposing)return;if(ev.key==='Enter'){ev.preventDefault();closeWidgetEdit(true);}else if(ev.key==='Escape'){ev.preventDefault();closeWidgetEdit(false);}});
    input.addEventListener('keyup',ev=>ev.stopPropagation());input.addEventListener('blur',()=>{if(wEdit&&wEdit.input===input)closeWidgetEdit(true);});
    ensureWLayer().append(box);wEdit={id,input,box,old:m.name};input.focus();input.select();}
  function closeWidgetPop(){if(wPop){wPop.box.remove();wPop=null;}}
  function openWidgetPop(id,kind,anchor){closeWidgetEdit(true);if(wPop&&wPop.id===id&&wPop.kind===kind){closeWidgetPop();return;}closeWidgetPop();closeMenus();const m=members().find(x=>x.id===baseOf(id));if(!m)return;
    /* model-picker-unify-20261218: 画布上「换模型」直接打开 Chat 的模型选择器；这个弹层只剩岗位 */
    if(kind==='model'){pickModelAt(anchor,{current:m.model&&m.model.id?m.model:undefined,title:'换模型 · '+(m.name||'成员')}).then(r=>{if(r&&r.vendor&&r.id)saveMemberRec(id,{model:JSON.parse(modelValue(findModel(r)||r))},'换模型');}).catch(err=>notice(String(err?.message||err),true));return;}
    const box=el('div',null,'tc-wpop tc-wedit');box.setAttribute('role','listbox');box.dataset.kind=kind;box.dataset.id=id;box.tabIndex=-1;
    for(const t of ['pointerdown','mousedown','dblclick','click','contextmenu','wheel'])box.addEventListener(t,ev=>ev.stopPropagation());
    const list=el('div',null,'tc-wpop-list');let q=null,rows=[],focus=0;
    const pick=v=>{closeWidgetPop();saveMemberRec(id,{roleId:v},'换岗位');};
    const focusRow=(i,reveal)=>{if(!rows.length)return;focus=Math.max(0,Math.min(rows.length-1,i));rows.forEach((r,k)=>r.classList.toggle('focused',k===focus));if(reveal)rows[focus].scrollIntoView({block:'nearest'});};
    const row=(value,text,sel,title)=>{const r=el('div',null,'tc-wpop-row'+(sel?' selected':''));r.setAttribute('role','option');r.setAttribute('aria-selected',String(sel));r.dataset.value=value;if(title)r.title=title;r.append(el('span',sel?'✓':'','tc-wpop-check'),el('span',text,'tc-wpop-name'));r.onclick=()=>pick(value);r.onmousemove=()=>focusRow(rows.indexOf(r),false);list.append(r);rows.push(r);if(sel)focus=rows.length-1;};
    const draw=()=>{list.replaceChildren();rows=[];focus=0;
      for(const r of data.roles||[])if(r.id!=='observer')row(r.id,r.name,r.id===m.roleId);
      focusRow(focus,true);};
    box.append(el('div','岗位','tc-wpop-head'));
    box.append(list);
    box.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.isComposing)return;if(ev.key==='ArrowDown'){ev.preventDefault();focusRow(focus+1,true);}else if(ev.key==='ArrowUp'){ev.preventDefault();focusRow(focus-1,true);}else if(ev.key==='Enter'){ev.preventDefault();rows[focus]?.click();}else if(ev.key==='Escape'||ev.key==='Tab'){ev.preventDefault();closeWidgetPop();}});
    box.addEventListener('keyup',ev=>ev.stopPropagation());
    document.body.append(box);wPop={id,kind,box};draw();
    const r=anchor.getBoundingClientRect(),w=Math.max(200,r.width);box.style.minWidth=w+'px';const h=box.offsetHeight;box.style.left=Math.max(4,Math.min(r.left,innerWidth-box.offsetWidth-4))+'px';box.style.top=(r.bottom+4+h<=innerHeight-4?r.bottom+4:Math.max(4,r.top-4-h))+'px';
    (q||box).focus();}
  document.addEventListener('pointerdown',event=>{if(wPop&&!wPop.provider&&!wPop.box.contains(event.target)&&!event.target.closest?.(`.tc-node[data-id="${CSS.escape(wPop.id)}"] .tc-widget[data-w="${wPop.kind}"]`))closeWidgetPop();},true);
  window.addEventListener('blur',()=>closeWidgetPop());

  // ---------- 撤销 / 重做 ----------
  var hist={undo:[],redo:[]},replaying=false;
  function record(label,undo,redo){if(replaying)return;hist.undo.push({label,undo,redo});if(hist.undo.length>100)hist.undo.shift();hist.redo.length=0;}
  function mergeLast(n,label){if(hist.undo.length<n)return;const ops=hist.undo.splice(-n);hist.undo.push({label,undo:async()=>{for(const o of [...ops].reverse())await o.undo();},redo:async()=>{for(const o of ops)await o.redo();}});}
  async function undoStep(back){const from=back?hist.undo:hist.redo,op=from.pop();if(!op)return;replaying=true;try{await (back?op.undo:op.redo)();(back?hist.redo:hist.undo).push(op);}catch(error){notice(error.message,true);}finally{replaying=false;}drawCanvas();updateHint();drawMembers();}
  async function setLayout(nodes){for(const [id,p] of Object.entries(nodes))localPos[id]={x:p.x,y:p.y};drawCanvas();await saveLayoutMixed(nodes);}
  /** 成员走 teamLayout，接口节点走 portProviderMove（框选后一起拖用）。 */
  async function saveLayoutMixed(nodes){const pv=providersOf(),mem={},pro={};for(const [id,p] of Object.entries(nodes))(pv[id]?pro:mem)[id]=p;if(Object.keys(mem).length)await api('teamLayout',{nodes:mem});if(Object.keys(pro).length)await api('portProviderMove',{nodes:pro});}
  const anyNodeEl=id=>$('tc-nodes')?.querySelector(`[data-id="${CSS.escape(id)}"]`)||$('tc-pnodes')?.querySelector(`[data-pid="${CSS.escape(id)}"]`);
  const edgeTypeOf=(from,to)=>nodeEdges().find(e=>e.from===from&&e.to===to)?.type;
  async function addEdgeRec(from,to,type){const ok=await connectEdge(from,to,type);if(ok)record('连线',()=>api('teamEdge',{from,to,type:'none'}),()=>api('teamEdges',{from,to:[to],type}));return ok;}
  async function delEdgeRec(from,to){const type=edgeTypeOf(from,to);await act('teamEdge',{from,to,type:'none'});if(type)record('删除连线',()=>api('teamEdges',{from,to:[to],type}),()=>api('teamEdge',{from,to,type:'none'}));}

  // ---------- 右键菜单 ----------
  var menuEl=null;
  function closeMenus(){let closed=false;if(wPop){closeWidgetPop();closed=true;}if(menuEl){menuEl.remove();menuEl=null;closed=true;}if(searchEl){searchEl.remove();searchEl=null;search=null;closed=true;}return closed;}
  function showMenu(cx,cy,items){closeMenus();const box=el('div',null,'tc-cmenu');box.setAttribute('role','menu');
    for(const it of items){if(it==='-'){box.append(el('div',null,'tc-cmenu-sep'));continue;}if(it.head){box.append(el('div',it.head,'tc-cmenu-head'));continue;}
      const b=menuItem(it);
      if(it.sub){b.classList.add('has-sub');b.setAttribute('aria-haspopup','menu');b.append(el('span','▸','tc-cmenu-arrow'));const open=()=>openSubMenu(box,b,it.sub());b.addEventListener('mouseenter',open);b.onclick=e=>{e.stopPropagation();open();};b.addEventListener('keydown',e=>{if(e.key==='ArrowRight'){e.preventDefault();open();box.querySelector('.tc-cmenu-sub .tc-cmenu-item:not(:disabled)')?.focus();}});}
      else b.addEventListener('mouseenter',()=>box.querySelector('.tc-cmenu-sub')?.remove());
      box.append(b);}
    box.addEventListener('pointerdown',e=>e.stopPropagation());box.addEventListener('contextmenu',e=>e.preventDefault());
    document.body.append(box);menuEl=box;placePop(box,cx,cy);box.querySelector('.tc-cmenu-item:not(:disabled)')?.focus();}
  function menuItem(it){const b=el('button',null,'tc-cmenu-item'+(it.danger?' danger':''));b.type='button';b.setAttribute('role','menuitem');b.disabled=!!it.disabled;
    if(it.color){const d=el('span',null,'tc-cmenu-dot');d.style.background=it.color;b.append(d);}b.append(el('span',it.label,'tc-cmenu-label'));if(it.key)b.append(el('span',it.key,'tc-cmenu-key'));
    b.addEventListener('pointerdown',e=>e.stopPropagation());if(it.run)b.onclick=e=>{e.stopPropagation();closeMenus();it.run();};return b;}
  // 二级菜单（仿 ComfyUI 的「Add Node ▸」）：挂在主菜单里，主菜单关掉它也跟着关
  function openSubMenu(box,anchor,items){if(box.querySelector('.tc-cmenu-sub')?.dataset.for===anchor.textContent)return;box.querySelector('.tc-cmenu-sub')?.remove();for(const x of box.querySelectorAll('.tc-cmenu-item.open'))x.classList.remove('open');anchor.classList.add('open');
    const sub=el('div',null,'tc-cmenu tc-cmenu-sub');sub.dataset.for=anchor.textContent;sub.setAttribute('role','menu');
    for(const it of items){if(it==='-'){sub.append(el('div',null,'tc-cmenu-sep'));continue;}sub.append(menuItem(it));}
    if(!items.length)sub.append(el('div','（空）','tc-cmenu-head'));
    sub.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='Escape'){e.preventDefault();e.stopPropagation();sub.remove();anchor.classList.remove('open');anchor.focus();}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const bs=[...sub.querySelectorAll('.tc-cmenu-item:not(:disabled)')],i=bs.indexOf(document.activeElement);bs[(i+(e.key==='ArrowDown'?1:-1)+bs.length)%bs.length]?.focus();}});
    box.append(sub);const r=anchor.getBoundingClientRect(),w=sub.offsetWidth,h=sub.offsetHeight;let x=r.right+2;if(x+w>innerWidth-4)x=r.left-w-2;const y=Math.max(4,Math.min(r.top-5,innerHeight-h-4));x=Math.max(4,x);sub.style.left=x+'px';sub.style.top=y+'px';const rr=sub.getBoundingClientRect();if(Math.abs(rr.left-x)>1||Math.abs(rr.top-y)>1){sub.style.left=(2*x-rr.left)+'px';sub.style.top=(2*y-rr.top)+'px';}}
  function placePop(box,cx,cy){const w=box.offsetWidth,h=box.offsetHeight;box.style.left=Math.max(4,Math.min(cx,innerWidth-w-4))+'px';box.style.top=Math.max(4,Math.min(cy,innerHeight-h-4))+'px';}
  const addableProviderEntries=()=>{const all=pcat().providers||{},allow=Array.isArray(pcat().addableProviders)&&pcat().addableProviders.length?pcat().addableProviders:['doc','board','note'];return allow.filter(k=>all[k]).map(k=>[k,all[k]]);};
  function canvasMenu(event){const at=toWorld(event.clientX,event.clientY),cx=event.clientX,cy=event.clientY;
    if(standalone&&!isGroupCh(channel)){showMenu(cx,cy,[{label:'适应画布',key:'.',run:fitView}]);return;}
    showMenu(cx,cy,[{label:'添加成员',sub:()=>[...members().map(m=>({label:m.name,key:roleName(m.roleId)+(onCanvas(m.id)?' · 已在画布':''),run:()=>{search={at,wire:null,index:0,rows:[]};placeFromSearch(m.id);}})),'-',{label:'新建成员…',run:()=>editMember(null,true)}]},{label:'添加节点',sub:()=>addableProviderEntries().map(([type,p])=>{const st=!p.port||p.standalone,dw=type==='note'?NOTE_DEFAULT_W:PW,dh=type==='note'?NOTE_DEFAULT_H:PH;return {label:p.label,key:st?'画布便签':((pcat().ports?.[p.port]?.label||p.port)+' · 拖线连成员'),color:st?NOTE_COLORS[0][1]:PORT_COLORS[p.port],run:()=>addProvider(type,{x:Math.round(at.x-dw/2),y:Math.round(at.y-dh/2)})};})},{label:'搜索成员或节点…',key:'双击',run:()=>openAddPop(cx,cy,at)},{label:selection.size?`为选中的 ${selection.size} 个节点建分组`:'新建分组',key:'Ctrl+G',run:()=>createGroup(at)},...(gClip?.items.length?[{label:`粘贴 ${gClip.items.length} 个节点`,key:'Ctrl+V',run:()=>pasteClip(false,at)},{label:'粘贴（连线一起）',key:'Ctrl+Shift+V',run:()=>pasteClip(true,at)}]:[]),'-',
      {label:'自动排列',run:()=>autoArrange(),disabled:!canvasMembers().length},{label:'适应画布',key:'.',run:fitView},{label:'全选',key:'Ctrl+A',run:()=>{selection=new Set([...canvasNodes().map(m=>m.id),...Object.keys(providersOf())]);selectedEdge=null;updateHint();drawCanvas();},disabled:!canvasMembers().length},'-',
      {label:'撤销'+(hist.undo.length?'：'+hist.undo[hist.undo.length-1].label:''),key:'Ctrl+Z',run:()=>undoStep(true),disabled:!hist.undo.length},{label:'重做'+(hist.redo.length?'：'+hist.redo[hist.redo.length-1].label:''),key:'Ctrl+Y',run:()=>undoStep(false),disabled:!hist.redo.length}]);}
  function nodeMenu(m,event){
    if(standalone&&!isGroupCh(channel)){selection=new Set([m.id]);selectedEdge=null;updateHint();drawCanvas();const hasAv=!!avatarUrl(m.memberId);showMenu(event.clientX,event.clientY,[{head:m.name},...(m.temporary?[]:[{label:'更多设置…',run:()=>openMorePanel(m.id)},{label:hasAv?'更换头像…':'上传头像…',run:()=>pickAvatar(m.memberId)},...(hasAv?[{label:'去掉头像',run:()=>saveAvatarRec(m.memberId,null)}]:[])]),'-',{label:isCollapsed(m.id)?'展开':'折叠',key:'Alt+C',run:()=>toggleCollapse([m.id])},{label:m.enabled?'跳过（停用）':'恢复（启用）',key:'Ctrl+B',run:()=>toggleBypass([m.id]),disabled:!!m.temporary}]);return;}
    if(selection.has(m.id)&&selection.size>1){const ids=[...selection];showMenu(event.clientX,event.clientY,[{head:`已选 ${ids.length} 位成员`},{label:'断开它们之间的连线',run:()=>dropEdges(nodeEdges().filter(e=>ids.includes(e.from)&&ids.includes(e.to)))},{label:'为它们建分组',key:'Ctrl+G',run:()=>createGroup()},{label:ids.every(isCollapsed)?'全部展开':'全部折叠',key:'Alt+C',run:()=>toggleCollapse(ids)},{label:'跳过 / 恢复',key:'Ctrl+B',run:()=>toggleBypass(ids)},{label:'复制节点',key:'Ctrl+D',run:()=>duplicateNodes(ids)},{label:'移出画布',key:'Del',danger:true,run:()=>removeFromCanvas(ids)}]);return;}
    selection=new Set([m.id]);selectedEdge=null;updateHint();drawCanvas();
    const mine=nodeEdges().filter(e=>e.from===m.id||e.to===m.id),hasAv=!!avatarUrl(m.memberId);
    showMenu(event.clientX,event.clientY,[{head:m.name},...(standalone?[]:[{label:'编辑成员',key:'双击',run:()=>editMember(m),disabled:!!m.temporary}]),...(m.kind==='api'?(standalone?[{label:'在新页面打开私聊',key:'中键',run:()=>openStandaloneConv('dm:'+m.id)}]:[{label:'私聊',run:()=>openChat('dm:'+m.id)},{label:'在新页面打开私聊',key:'中键',run:()=>openStandaloneConv('dm:'+m.id)}]):[]),{label:'再放一个这个成员',key:`${nodeCount(m.memberId)}/${capText(parallelCap(m.memberId))}`,disabled:nodeCount(m.memberId)>=parallelCap(m.memberId),run:()=>{const p=positions(canvasNodes())[m.id];addToCanvas(m.memberId,p?{x:p.x+36,y:p.y+36}:null);}},{label:'复制节点',key:'Ctrl+D',run:()=>duplicateNodes([m.id])},...(m.temporary?[]:[{label:hasAv?'更换头像…':'上传头像…',run:()=>pickAvatar(m.memberId)},...(hasAv?[{label:'去掉头像',run:()=>saveAvatarRec(m.memberId,null)}]:[])]),'-',
      {label:'断开所有连线',run:()=>dropEdges(mine),disabled:!mine.length},{label:isCollapsed(m.id)?'展开':'折叠',key:'Alt+C',run:()=>toggleCollapse([m.id])},{label:m.enabled?'跳过（停用）':'恢复（启用）',key:'Ctrl+B',run:()=>toggleBypass([m.id]),disabled:!!m.temporary},{label:nodeKeysOf(m.memberId).length>1?'删除这个节点':'移出画布',key:'Del',danger:true,run:()=>removeFromCanvas([m.id])}]);}
  function edgeMenu(edge,event){const key=edge.from+'>'+edge.to;selectedEdge=key;selection.clear();updateHint();drawCanvas();
    const items=[{head:edge.type==='manage'?`${memberName(edge.from)} → ${memberName(edge.to)}（管理）`:`${memberName(edge.from)} ⇄ ${memberName(edge.to)}（协作）`}];
    if(edge.type==='manage')items.push({label:'反转上下级',run:()=>flipEdge(edge)});
    items.push({label:'删除连线',key:'Del',danger:true,run:()=>{selectedEdge=null;delEdgeRec(edge.from,edge.to).then(()=>{updateHint();drawCanvas();}).catch(()=>{});}});
    showMenu(event.clientX,event.clientY,items);}
  async function dropEdges(list){list=list.map(e=>({...e}));if(!list.length)return;try{for(const e of list)await api('teamEdge',{from:e.from,to:e.to,type:'none'});record('断开连线',async()=>{for(const e of list)await api('teamEdges',{from:e.from,to:[e.to],type:e.type});},async()=>{for(const e of list)await api('teamEdge',{from:e.from,to:e.to,type:'none'});});}catch(error){notice(error.message,true);}drawCanvas();updateHint();}
  async function flipEdge(e){const {from,to}=e;try{await act('teamEdge',{from,to,type:'none'});if(!(await connectEdge(to,from,'manage'))){await api('teamEdges',{from,to:[to],type:'manage'});return;}record('反转上下级',async()=>{await api('teamEdge',{from:to,to:from,type:'none'});await api('teamEdges',{from,to:[to],type:'manage'});},async()=>{await api('teamEdge',{from,to,type:'none'});await api('teamEdges',{from:to,to:[from],type:'manage'});});}catch{}selectedEdge=null;drawCanvas();updateHint();}
  canvasEl.addEventListener('contextmenu',event=>{if(!isCanvasVisible())return;event.preventDefault();if(event.target.closest('.tc-node,.tc-edge-hit,.tc-edge-dot'))return;canvasMenu(event);});
  // ---------- collab-ports：接口节点 ----------
  // 成员节点平时只有上级/下级/协作口；把提供节点（人设 / 模型 / 权限 / 工具包 / 共享工作区 / 文档 / 规范 / 共享看板）或别的成员的「产物 / 结论」接上来，
  // 成员身上才多出对应的一行接口（左侧圆点），接上就覆盖（或并入）这一项。协作本身（派活、交付、审查、打回、上报、临时拉人、写看板、抢文件）由 AI 决定，
  // 画布只把它们按发生顺序演出来：光点沿线飞、临时协作是虚线、气泡写着这一步说了什么；「协作记录」能回放。
  const PW=224,PH=58,PROW=20,P_OUT_Y=36;
  const NOTE_COLORS=[['黄','#e5b949'],['橙','#e07a3c'],['粉','#e0607e'],['绿','#4cbb5e'],['青','#22b8a6'],['蓝','#4f8cff'],['紫','#9b7bf2'],['灰','#8a94a6']];
  const NOTE_DEFAULT_W=240,NOTE_DEFAULT_H=168,NOTE_MIN_W=180,NOTE_MAX_W=960,NOTE_MIN_H=112,NOTE_MAX_H=800;
  const PORT_COLORS={persona:'#e0607e',model:'#4f8cff',perm:'#f0a030',tools:'#9b7bf2',workspace:'#22b8a6',knowledge:'#4cbb5e',rules:'#e07a3c',board:'#3fa7d6'};
  const EV_COLORS={dispatch:'#4f8cff',deliver:'#4cbb5e',review:'#9b7bf2',approve:'#4cbb5e',reject:'#e0607e',escalate:'#f0a030',message:'#8a94a6',adhoc:'#f0a030',board:'#3fa7d6',conflict:'#e0607e'};
  const EV_LABELS={dispatch:'派活',deliver:'交付',review:'审查',approve:'通过',reject:'打回',escalate:'上报',message:'点名',adhoc:'临时协作',board:'写看板',conflict:'抢文件'};
  const OUT_PORTS=[{out:'artifact',label:'产物',y:WID1+9},{out:'conclusion',label:'结论',y:WID2+9}];
  let selectedFeed=null,fwire=null,pDrag=null,pResize=null,pSizeLocal={},provPanel=null,evSeen=null,evReplay=null;
  const pstate=()=>team().ports||{providers:{},feeds:[],board:{},events:[],ports:{},catalog:{ports:{},order:[],providers:{},outputs:{}}};
  const pcat=()=>pstate().catalog||{ports:{},order:[],providers:{},outputs:{}};
  const providersOf=()=>pstate().providers||{};
  const feedsOf=()=>pstate().feeds||[];
  const isNoteProvider=p=>p?.type==='note';
  const noteColorOf=p=>typeof p?.config?.color==='string'&&/^#[0-9a-fA-F]{3,8}$/.test(p.config.color)?p.config.color:NOTE_COLORS[0][1];
  const pWidth=(id,p)=>{if(!isNoteProvider(p))return PW;const loc=pSizeLocal[id],w=Number(loc?.w??p?.config?.w);return Number.isFinite(w)?Math.max(NOTE_MIN_W,Math.min(NOTE_MAX_W,Math.round(w))):NOTE_DEFAULT_W;};
  /** 这个节点（成员 ID 或副本 key）身上要显示的接口行：按目录顺序，只列接了线的口。 */
  function portRows(id){const base=baseOf(id),order=pcat().order||[],have=new Set(feedsOf().filter(f=>baseOf(f.to)===base).map(f=>f.port));return order.filter(p=>have.has(p));}
  const portRowsH=id=>{const n=portRows(id).length;return n?n*PROW+6:0;};
  const rowY=(id,port)=>{const i=portRows(id).indexOf(port);return i<0?null:isCollapsed(id)?TITLE_H/2:NODE_H+2+i*PROW+PROW/2;};
  function feedLabel(f){const p=providersOf()[f.from];if(p)return p.name;return memberName(baseOf(f.from))+'的'+(f.out==='conclusion'?'结论':'产物');}
  function providerSummary(p){const c=p.config||{};switch(p.type){case 'persona':return c.goal?cut(c.goal,22):c.backstory?cut(c.backstory,22):'还没写目标 / 背景';case 'model':{const ms=c.modelConfigSummary||(c.reasoningEffort?(EFFORT_LABEL[c.reasoningEffort]||c.reasoningEffort):'');return c.model?modelName(c.model)+(ms?' · '+ms:''):'还没选模型';}case 'perm':return (c.writeScope?.length?'只写 '+c.writeScope.join('、'):'整个项目')+(c.confirm?.length?' · 需确认 '+c.confirm.length+' 项':'');case 'tools':return c.tools?.length?c.tools.map(t=>t.startsWith('mcp:')?t.slice(4):({read:'读',write:'写',command:'命令',browser:'浏览器',desktop:'桌面'}[t]||t)).join('、'):'还没选工具';case 'workspace':return c.dir&&c.dir!=='.'?c.dir:'项目根目录';case 'doc':return c.text?cut(c.text,22):c.paths?.length?c.paths.length+' 个文件':'空文档';case 'rules':return c.text?cut(c.text,22):'还没写规范';case 'board':{const n=(pstate().board?.[Object.keys(providersOf()).find(k=>providersOf()[k]===p)]||[]).length;return (c.topic?cut(c.topic,12)+' · ':'')+n+' 条';}case 'note':return c.text?cut(c.text,22):'空便签';default:return '';}}
  function providerPos(){const out={};for(const [id,p] of Object.entries(providersOf())){const l=localPos[id];out[id]={x:l?l.x:p.x,y:l?l.y:p.y,w:pWidth(id,p),h:pHeight(id,p)};}return out;}
  /** 一根接口线的两端（世界坐标）。 */
  function feedEnds(f,pos,ppos){const to=pos[f.to]||pos[baseOf(f.to)];if(!to)return null;const ry=rowY(f.to in pos?f.to:baseOf(f.to),f.port);if(ry==null)return null;const b={x:to.x,y:to.y+ry};
    if(providersOf()[f.from]){const p=ppos[f.from];if(!p)return null;return {a:{x:p.x+PW,y:p.y+(isCollapsed(f.from)?12:P_OUT_Y)},b};}
    const src=pos[f.from]||pos[baseOf(f.from)];if(!src)return null;const op=OUT_PORTS.find(o=>o.out===f.out)||OUT_PORTS[0];return {a:{x:src.x+NODE_W,y:src.y+op.y},b};}
  function drawPortRows(g,m){const rows=portRows(m.id);if(!rows.length)return;const ports=pcat().ports||{},mine=feedsOf().filter(f=>baseOf(f.to)===m.memberId);
    g.append(svg('line',{x1:8,y1:NODE_H-2,x2:NODE_W-8,y2:NODE_H-2,class:'tc-prow-sep'}));
    rows.forEach((port,i)=>{const y=NODE_H+2+i*PROW,fs=mine.filter(f=>f.port===port),sel=fs.some(f=>f.id===selectedFeed),rg=svg('g',{class:'tc-prow'+(sel?' selected':''),transform:`translate(0,${y})`,'data-port':port});rg.style.setProperty('--port-color',PORT_COLORS[port]||'#888');
      rg.append(svg('rect',{x:6,y:1,width:NODE_W-12,height:PROW-2,rx:6,class:'tc-prow-box'}),svg('circle',{cx:0,cy:PROW/2,r:PORT_R,class:'tc-prow-dot'}));
      const l=svg('text',{x:14,y:PROW/2+4,class:'tc-prow-label'});l.textContent=ports[port]?.label||port;const list=ports[port]?.kind==='list',mode=list&&fs.some(f=>f.mode==='override')?'覆盖':list?'合并':'覆盖';
      const v=svg('text',{x:NODE_W-12,y:PROW/2+4,class:'tc-prow-value','text-anchor':'end'});v.textContent=fit('← '+fs.map(feedLabel).join('、')+(fs.length?' · '+mode:''),NODE_W-70,11);
      const t=svg('title');t.textContent=`${ports[port]?.label||port}：${ports[port]?.hint||''}\n由 ${fs.map(feedLabel).join('、')} 提供（${mode}）\n点一下选中这根线，Delete 断开；右键可切换覆盖 / 合并`;rg.append(l,v,t);
      rg.addEventListener('pointerdown',event=>{if(event.button!==0||spaceDown)return;event.stopPropagation();});
      rg.addEventListener('click',event=>{event.stopPropagation();selectFeed(selectedFeed===fs[0]?.id?null:fs[0]?.id);});
      rg.addEventListener('contextmenu',event=>{event.preventDefault();event.stopPropagation();feedMenu(fs[0],event,fs);});
      g.append(rg);});}
  function drawOutPorts(g,m){if(m.temporary)return;for(const o of OUT_PORTS){const linked=feedsOf().some(f=>baseOf(f.from)===m.memberId&&f.out===o.out),pg=svg('g',{class:'tc-port tc-oport'+(linked?' linked':'')+(fwire&&fwire.from===m.id&&fwire.out===o.out?' active':''),transform:`translate(${NODE_W},${o.y})`,'data-out':o.out});
      pg.append(svg('circle',{r:9,class:'tc-port-hit'}),svg('rect',{x:-4,y:-4,width:8,height:8,transform:'rotate(45)',class:'tc-port-dot tc-oport-dot'}));const t=svg('title');t.textContent=`${o.label}：拖到另一位成员上，接进它的「知识」口（${o.out==='artifact'?'对方会一直拿到这位成员最新交付的任务结果':'对方会一直拿到这位成员最新的一条发言'}）`;pg.append(t);
      pg.addEventListener('pointerdown',event=>{if(event.button!==0||spaceDown)return;event.preventDefault();event.stopPropagation();fwireStart({from:m.id,out:o.out,port:'knowledge',a:{x:NODE_W,y:o.y},owner:m.id},event);});
      pg.addEventListener('click',event=>event.stopPropagation());pg.addEventListener('dblclick',event=>event.stopPropagation());g.append(pg);}}
  function pLayer(id,before){let g=$(id);if(!g){g=svg('g',{id,class:id});$('tc-world').insertBefore(g,before?$(before):null);}return g;}
  // ---------- 接口节点：ComfyUI 式节点内控件（下拉 / 数值 / 文本 / 多选直接在节点上改，不再弹设置面板） ----------
  const PW_ROW=22,PW_TOP=48,PW_GAP=4;
  function pWidgets(id,p){const c=p.config||{},cat=mcat(),L=[];
    switch(p.type){
      case 'model':if(String(c.model?.id||c.model||'').startsWith('oc-duty:')){L.push({key:'model',label:'模型',kind:'combo',value:modelName(c.model),empty:false});break;}/* hark-duty-plain-20261127 */{
        L.push({key:'model',label:'模型',kind:'combo',value:c.model?modelName(c.model):'（选一个模型）',empty:!c.model});
        if(c.model&&c.model.vendor&&c.model.vendor!==FOLLOW_CHAT.vendor){
          const ms=c.modelConfigSummary||(c.reasoningEffort?(EFFORT_LABEL[c.reasoningEffort]||c.reasoningEffort):'');
          L.push({key:'modelConfig',label:'思考与配置',kind:'combo',value:ms||'默认',empty:!ms});
        }
        L.push({key:'fallbackModel',label:'备用模型',kind:'combo',value:c.fallbackModel?modelName(c.fallbackModel):'无',empty:!c.fallbackModel});
        break;}
      case 'persona':L.push({key:'goal',label:'目标',kind:'area',rows:3,value:c.goal||'',ph:'交付物与验收标准'},{key:'backstory',label:'背景 / 专长',kind:'area',rows:3,value:c.backstory||'',ph:'技术栈、风格、禁忌'});break;
      case 'perm':L.push({key:'writeScope',label:'可写范围',kind:'area',rows:2,list:true,value:(c.writeScope||[]).join('\n'),ph:'整个项目（每行一个路径）'},{key:'confirm',label:'需要确认',kind:'multi',value:c.confirm?.length?c.confirm.map(x=>cat.confirm.find(o=>o.id===x)?.label||x).join('、'):'不需要',empty:!c.confirm?.length});break;
      case 'tools':{const on=c.tools||[];L.push({key:'tools',label:'工具',kind:'multi',value:on.length?on.map(t=>t.startsWith('mcp:')?t.slice(4):(cat.tools.find(x=>x.id===t)?.label||t)).join('、'):'还没选',empty:!on.length});break;}
      case 'workspace':L.push({key:'dir',label:'目录',kind:'text',value:c.dir&&c.dir!=='.'?c.dir:'',ph:'项目根目录'});break;
      case 'doc':L.push({key:'text',label:'共享内容 / 规范',kind:'area',rows:4,max:8000,value:c.text||'',ph:'接口约定、规范要求、背景说明…'},{key:'paths',label:'关联文件',kind:'area',rows:2,list:true,value:(c.paths||[]).join('\n'),ph:'docs/api.md（每行一个路径）'});break;
      case 'rules':L.push({key:'text',label:'规范',kind:'area',rows:4,value:c.text||'',ph:'代码风格、提交前要跑的检查、交付格式…'});break;
      case 'board':{const es=(pstate().board?.[id]||[]);L.push({key:'topic',label:'主题',kind:'text',value:c.topic||'',ph:'这块看板记什么（可选）'},{key:'_log',kind:'log',rows:3,entries:es.slice(-3).reverse(),total:es.length});break;}
    }
    for(const w of L)w.h=w.kind==='area'?16+w.rows*14+6:w.kind==='log'?14+Math.max(1,w.rows)*15:PW_ROW-4;
    return L;}
  function pHeight(id,p){if(isCollapsed(id))return 24;if(isNoteProvider(p)){const loc=pSizeLocal[id],h=Number(loc?.h??p?.config?.h);return Number.isFinite(h)?Math.max(NOTE_MIN_H,Math.min(NOTE_MAX_H,Math.round(h))):NOTE_DEFAULT_H;}let y=PW_TOP;for(const w of pWidgets(id,p))y+=w.h+PW_GAP;return Math.max(PH,y+4);}
  function wrapText(text,px,font,max){const out=[];for(const para of String(text||'').split(/\r?\n/)){let cur='',w=0;for(const ch of para){const cw=(/[\u2e80-\uffff]/.test(ch)?1:0.58)*font;if(w+cw>px&&cur){out.push(cur);cur='';w=0;}cur+=ch;w+=cw;}out.push(cur);if(out.length>max)break;}if(out.length>max){out.length=max;out[max-1]=fit(out[max-1]+'……',px,font);}return out;}
  async function saveProvider(id,patch,label){const p=providersOf()[id];if(!p)return;const before={},cfg=p.config||{};let name;
    if('name' in patch){name=String(patch.name||'').trim();if(!name||name===p.name)return;}
    const config=Object.fromEntries(Object.entries(patch).filter(([k])=>k!=='name'));for(const k of Object.keys(config))before[k]=cfg[k]??null;
    if(name==null&&Object.keys(config).every(k=>JSON.stringify(cfg[k]??null)===JSON.stringify(config[k]??null)))return;
    const redo={id,...(name!=null?{name}:{}),...(Object.keys(config).length?{config}:{})},undo={id,...(name!=null?{name:p.name}:{}),...(Object.keys(config).length?{config:before}:{})};
    try{await act('portProvider',redo);record(label||'编辑节点',()=>api('portProvider',undo),()=>api('portProvider',redo));}catch(e){notice(e.message,true);}}
  var pEdit=null;
  function closePEdit(commit){const e=pEdit;if(!e)return;pEdit=null;const v=e.input.value;e.box.remove();if(commit)e.done(v);}
  /** 在节点上原位打开一个输入框（世界坐标，跟着画布缩放）。 */
  function pInline(id,x,y,w,h,value,{multi,ph,max,numeric,onDone}){closePEdit(true);closeWidgetPop();closeMenus();const at=providerPos()[id];if(!at)return;
    const box=el('div',null,'tc-wedit tc-wedit-name tc-pedit'+(multi?' multi':'')),input=el(multi?'textarea':'input');if(!multi)input.type='text';input.value=value??'';if(ph)input.placeholder=ph;if(max)input.maxLength=max;input.spellcheck=false;if(numeric)input.inputMode='decimal';box.append(input);
    box.style.left=(at.x+x)+'px';box.style.top=(at.y+y)+'px';box.style.width=w+'px';box.style.height=h+'px';
    for(const t of ['pointerdown','mousedown','dblclick','click','contextmenu','wheel'])box.addEventListener(t,ev=>ev.stopPropagation());
    input.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.isComposing)return;if(ev.key==='Escape'){ev.preventDefault();closePEdit(false);}else if(ev.key==='Enter'&&(!multi||ev.ctrlKey||ev.metaKey)){ev.preventDefault();closePEdit(true);}});
    input.addEventListener('keyup',ev=>ev.stopPropagation());input.addEventListener('blur',()=>{if(pEdit&&pEdit.input===input)closePEdit(true);});
    ensureWLayer().append(box);pEdit={id,input,box,done:onDone};input.focus();if(multi){input.selectionStart=input.selectionEnd=input.value.length;}else input.select();}
  function startProviderRename(id){const p=providersOf()[id];if(!p)return;pInline(id,8,3,pWidth(id,p)-16,18,p.name,{max:40,onDone:v=>saveProvider(id,{name:v},isNoteProvider(p)?'重命名便签':'改名')});}
  function editPWidget(id,w){if(w.kind==='combo'||w.kind==='multi')return openPWidgetPop(id,w);const f=document.querySelector(`#tc-pnodes [data-pid="${CSS.escape(id)}"] .tc-pw-input[data-pw="${w.key}"]`);if(f){f.focus();if(f.tagName==='INPUT')f.select();}}
  function stepPWidget(id,w,dir){const cur=w.value;let n;if(cur==null)n=dir>0?(w.int?4096:0.7):(w.int?4096:0.7);else n=cur+dir*w.step;n=Math.min(w.max,Math.max(w.min,w.int?Math.round(n):Math.round(n*10)/10));saveProvider(id,{[w.key]:n},'改'+w.label);}
  function openPWidgetPop(id,w){const p=providersOf()[id];if(!p)return;const anchor=document.querySelector(`#tc-pnodes [data-pid="${CSS.escape(id)}"] [data-pw="${w.key}"]`);if(wPop&&wPop.id===id&&wPop.kind==='p:'+w.key){closeWidgetPop();return;}closePEdit(true);closeWidgetPop();closeMenus();
    const c=p.config||{},cat=mcat(),multi=w.kind==='multi',isModel=w.key==='model'||w.key==='fallbackModel';
    if(isModel){
      const cur=c[w.key]?.id?c[w.key]:null,follow=cur?.vendor===FOLLOW_CHAT.vendor;
      const extras=w.key==='model'?[{key:'follow',label:FOLLOW_CHAT.name,description:'和 Chat 对话框当前选的模型保持一致（Chat 换模型，这位成员跟着换）'}]:[{key:'none',label:'无',description:'不设后备模型'}];
      pickModelAt(anchor,{current:cur&&!follow?cur:undefined,title:w.label,extras,extraSelected:follow?'follow':!cur&&w.key==='fallbackModel'?'none':undefined}).then(r=>{if(!r)return;let val;if(r.extra==='follow')val=JSON.parse(modelValue(FOLLOW_CHAT));else if(r.extra==='none')val=null;else if(r.vendor&&r.id)val=JSON.parse(modelValue(findModel(r)||r));else return;const changed=w.key==='model'&&`${val?.vendor||''}/${val?.id||''}`!==`${cur?.vendor||''}/${cur?.id||''}`;saveProvider(id,{[w.key]:val,...(changed?{modelConfig:null,modelConfigSummary:null,reasoningEffort:null}:{})},'改'+w.label);}).catch(err=>notice(String(err?.message||err),true));return;
    }
    if(w.key==='modelConfig'){
      if(!c.model||!c.model.vendor||c.model.vendor===FOLLOW_CHAT.vendor)return;
      const initCfg=c.modelConfig||(c.reasoningEffort?{reasoningEffort:c.reasoningEffort}:{});
      modelConfigAt(anchor,c.model,initCfg,'pick').then(info=>{
        if(!info)return;
        const cfg=info.config&&typeof info.config==='object'?info.config:{};
        const hasCfg=Object.keys(cfg).length>0;
        saveProvider(id,{modelConfig:hasCfg?cfg:null,modelConfigSummary:hasCfg?(info.summary||info.label||''):null,reasoningEffort:null},'改思考与额外配置');
      }).catch(err=>notice(String(err?.message||err),true));
      return;
    }
    const box=el('div',null,'tc-wpop tc-wedit');box.setAttribute('role','listbox');if(multi)box.setAttribute('aria-multiselectable','true');box.tabIndex=-1;for(const t of ['pointerdown','mousedown','dblclick','click','contextmenu','wheel'])box.addEventListener(t,ev=>ev.stopPropagation());
    const list=el('div',null,'tc-wpop-list');let q=null,rows=[],focus=0;let picked=multi?new Set(c[w.key]||[]):null;
    const opts=()=>{const out=[];
      if(w.key==='reasoningEffort'){out.push({v:'',t:'默认'});for(const e of cat.efforts)out.push({v:e,t:EFFORT_LABEL[e]||e});return out;}
      if(w.key==='confirm')return cat.confirm.map(o=>({v:o.id,t:o.label}));
      if(w.key==='tools'){for(const t of cat.tools)out.push({v:t.id,t:t.label,tip:t.hint});const ids=new Set((cat.mcpServers||[]).map(x=>x.id));for(const t of c.tools||[])if(t.startsWith('mcp:'))ids.add(t.slice(4));for(const s of ids)out.push({v:'mcp:'+s,t:'MCP · '+s,g:'MCP'});return out;}
      return out;};
    const curOf=()=>c[w.key]||'';
    const commit=v=>{if(multi){picked.has(v)?picked.delete(v):picked.add(v);const order=opts().map(o=>o.v),arr=order.filter(x=>picked.has(x));saveProvider(id,{[w.key]:w.key==='tools'?arr:(arr.length?arr:null)},'改'+w.label);draw(true);return;}
      closeWidgetPop();const val=v||null;saveProvider(id,{[w.key]:val},'改'+w.label);};
    const focusRow=(i,reveal)=>{if(!rows.length)return;focus=Math.max(0,Math.min(rows.length-1,i));rows.forEach((r,k)=>r.classList.toggle('focused',k===focus));if(reveal)rows[focus].scrollIntoView({block:'nearest'});};
    const draw=keep=>{const f=focus;list.replaceChildren();rows=[];focus=0;const cur=curOf();let lastG=null;const os=opts();if(!os.length)list.append(el('div','没有可选项','tc-wpop-empty'));
      for(const o of os){const sel=multi?picked.has(o.v):o.v===cur,r=el('div',null,'tc-wpop-row'+(sel?' selected':''));r.setAttribute('role','option');r.setAttribute('aria-selected',String(sel));r.dataset.value=o.v;if(o.tip)r.title=o.tip;r.append(el('span',multi?(sel?'☑':'☐'):(sel?'✓':''),'tc-wpop-check'),el('span',o.t,'tc-wpop-name'));r.onclick=()=>commit(o.v);r.onmousemove=()=>focusRow(rows.indexOf(r),false);list.append(r);rows.push(r);if(sel&&!multi)focus=rows.length-1;}
      focusRow(keep?f:focus,!keep);};
    box.append(el('div',w.label+(multi?' · 可多选':''),'tc-wpop-head'));box.append(list);
    box.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.isComposing)return;if(ev.key==='ArrowDown'){ev.preventDefault();focusRow(focus+1,true);}else if(ev.key==='ArrowUp'){ev.preventDefault();focusRow(focus-1,true);}else if(ev.key==='Enter'||(multi&&ev.key===' '&&ev.target!==q)){ev.preventDefault();rows[focus]?.click();}else if(ev.key==='Escape'||ev.key==='Tab'){ev.preventDefault();closeWidgetPop();}});box.addEventListener('keyup',ev=>ev.stopPropagation());
    document.body.append(box);wPop={id,kind:'p:'+w.key,box,provider:true};draw();
    const r=anchor?anchor.getBoundingClientRect():{left:100,bottom:100,top:100,width:200},mw=Math.max(200,r.width);box.style.minWidth=mw+'px';const h=box.offsetHeight;box.style.left=Math.max(4,Math.min(r.left,innerWidth-box.offsetWidth-4))+'px';box.style.top=(r.bottom+4+h<=innerHeight-4?r.bottom+4:Math.max(4,r.top-4-h))+'px';(q||box).focus();}
  document.addEventListener('pointerdown',event=>{if(wPop?.provider&&!wPop.box.contains(event.target)&&!event.target.closest?.(`.tc-pnode[data-pid="${CSS.escape(wPop.id)}"] [data-pw="${wPop.kind.slice(2)}"]`))closeWidgetPop();},true);
  /** 节点自己的输入框（foreignObject 里的真 input / textarea）：点进去直接打字，回车或失焦保存，Esc 撤回。 */
  function pField(wg,id,w,x,y,width,height,{multi,align,commit}){const fo=svg('foreignObject',{x,y,width,height,class:'tc-pw-fo'}),f=document.createElement(multi?'textarea':'input');if(!multi){f.type='text';if(w.kind==='num')f.inputMode='decimal';}
    f.className='tc-pw-input'+(multi?' area':'')+(align?' '+align:'');const shown=w.kind==='num'?(w.value==null?'':String(w.value)):(w.value||'');f.value=shown;f.placeholder=w.kind==='num'?'默认':(w.ph||'');f.spellcheck=false;f.maxLength=w.max||(multi?4000:400);f.dataset.pw=w.key;f.setAttribute('aria-label',w.label);
    let orig=shown;const save=()=>{if(f.value===orig)return;const v=f.value;orig=v;commit(v,()=>{f.value=orig=shown;});};
    for(const t of ['pointerdown','mousedown','click','dblclick','contextmenu'])f.addEventListener(t,ev=>ev.stopPropagation());
    f.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.isComposing)return;if(ev.key==='Escape'){ev.preventDefault();f.value=orig;f.blur();}else if(ev.key==='Enter'&&(!multi||ev.ctrlKey||ev.metaKey)){ev.preventDefault();f.blur();}else if(!multi&&w.kind==='num'&&(ev.key==='ArrowUp'||ev.key==='ArrowDown')){ev.preventDefault();f.blur();stepPWidget(id,w,ev.key==='ArrowUp'?1:-1);}});
    f.addEventListener('keyup',ev=>ev.stopPropagation());f.addEventListener('blur',save);fo.append(f);wg.append(fo);return f;}
  function pCommit(id,w){return (v,revert)=>{if(w.kind==='num'){v=v.trim();if(v===''){saveProvider(id,{[w.key]:null},'改'+w.label);return;}const n=Number(v);if(!Number.isFinite(n)||n<w.min||n>w.max||(w.int&&!Number.isInteger(n))){notice(`${w.label}要在 ${w.min}–${w.max} 之间${w.int?'的整数':''}。`,true);revert();return;}saveProvider(id,{[w.key]:n},'改'+w.label);return;}
    if(w.kind==='text'){saveProvider(id,{[w.key]:w.key==='dir'?(v.trim()||'.'):v.trim()},'改'+w.label);return;}
    const val=w.list?(x=>x.length?x:null)(v.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)):(w.key==='text'?v:(v.trim()||null));saveProvider(id,{[w.key]:w.key==='paths'?(val||[]):val},'改'+w.label);};}
  function drawPWidgets(g,id,p){let y=PW_TOP;const W=PW-20;
    for(const w of pWidgets(id,p)){const wg=svg('g',{class:'tc-pw tc-pw-'+w.kind+(w.kind!=='log'?' editable':'')+(w.empty?' empty':''),transform:`translate(10,${y})`,'data-pw':w.key});
      if(w.kind==='combo'||w.kind==='multi'||w.kind==='text'||w.kind==='num'){wg.append(svg('rect',{width:W,height:w.h,rx:w.h/2,class:'tc-widget-box'}));const l=svg('text',{x:w.kind==='num'?22:10,y:w.h/2+4,class:'tc-widget-label'});l.textContent=w.label;wg.append(l);const lw=(w.kind==='num'?22:10)+w.label.length*11+8;
        if(w.kind==='num'){pField(wg,id,w,lw,1,W-22-lw,w.h-2,{align:'right',commit:pCommit(id,w)});
          for(const [dir,hx,d] of [[-1,0,`M13,${w.h/2-4} l-4,4 l4,4`],[1,W-20,`M${W-13},${w.h/2-4} l4,4 l-4,4`]]){const b=svg('g',{class:'tc-pw-step','data-dir':dir});b.append(svg('rect',{x:hx,y:0,width:20,height:w.h,rx:w.h/2,class:'tc-pw-step-hit'}),svg('path',{d,class:'tc-widget-chev'}));const t=svg('title');t.textContent=dir<0?'减小':'增大';b.append(t);b.addEventListener('pointerdown',ev=>{if(ev.button!==0)return;ev.stopPropagation();});b.addEventListener('click',ev=>{ev.stopPropagation();stepPWidget(id,w,dir);});b.addEventListener('dblclick',ev=>ev.stopPropagation());wg.append(b);}}
        else if(w.kind==='text')pField(wg,id,w,lw,1,W-lw-8,w.h-2,{align:'right',commit:pCommit(id,w)});
        else{const v=svg('text',{x:W-24,y:w.h/2+4,class:'tc-widget-value'+(w.empty?' muted':''),'text-anchor':'end'});v.textContent=fit(w.value||'',W-24-lw,11);wg.append(v);wg.append(svg('path',{d:`M${W-16},${w.h/2-2} l3.5,3.5 l3.5,-3.5`,class:'tc-widget-chev'}));const t=svg('title');t.textContent=`点一下选${w.label}`;wg.append(t);
          wg.addEventListener('pointerdown',ev=>{if(ev.button!==0||spaceDown)return;ev.stopPropagation();});wg.addEventListener('click',ev=>{ev.stopPropagation();openPWidgetPop(id,w);});wg.addEventListener('dblclick',ev=>ev.stopPropagation());}}
      else if(w.kind==='area'){const l=svg('text',{x:2,y:10,class:'tc-widget-label'});l.textContent=w.label;wg.append(l);pField(wg,id,w,0,14,W,w.h-14,{multi:true,commit:pCommit(id,w)});}
      else if(w.kind==='log'){const l=svg('text',{x:2,y:10,class:'tc-widget-label'});l.textContent=`最新记录 · 共 ${w.total} 条（点此查看 / 添加）`;wg.append(l);wg.style.cursor='pointer';const logHit=svg('rect',{x:0,y:0,width:W,height:w.h,rx:6,fill:'transparent'});wg.append(logHit);if(!w.entries.length){const t=svg('text',{x:2,y:26,class:'tc-pw-line muted'});t.textContent='成员写「#看板 …」或点此手动记录';wg.append(t);}
        w.entries.forEach((e,i)=>{const t=svg('text',{x:2,y:26+i*15,class:'tc-pw-line'});t.textContent=fit((e.by==='user'?'我':memberName(e.by))+'：'+e.text,W-4,11);wg.append(t);});
        wg.addEventListener('pointerdown',ev=>{if(ev.button!==0||spaceDown)return;ev.stopPropagation();});wg.addEventListener('click',ev=>{ev.stopPropagation();openProviderPanel(id);});}
      g.append(wg);y+=w.h+PW_GAP;}}
  // ---------- 折叠（Alt+C）/ 跳过（Ctrl+B）/ 接口线中继点（双击线添加，拖动移动，双击或右键点删除） ----------
  function isCollapsed(id){return (team().collapsed||[]).includes(id);}
  function isBypassed(id){return !!providersOf()[id]?.bypass;}
  async function setCollapsed(ids,on){ids=ids.filter(k=>isCollapsed(k)!==on);if(!ids.length)return;try{await act('teamCollapse',{ids,collapsed:on});record(on?'折叠':'展开',()=>api('teamCollapse',{ids,collapsed:!on}),()=>api('teamCollapse',{ids,collapsed:on}));}catch{}lastCanvasSig='';drawCanvas();}
  function toggleCollapse(ids){ids=ids.filter(k=>providersOf()[k]||positions(canvasNodes())[k]);if(!ids.length)return;const on=!ids.every(isCollapsed);void setCollapsed(ids,on);}
  async function toggleBypass(ids){const ps=ids.filter(k=>providersOf()[k]&&!isNoteProvider(providersOf()[k])),ms=ids.filter(k=>!providersOf()[k]&&positions(canvasNodes())[k]);
    if(ps.length){const on=!ps.every(isBypassed);try{await act('portProviderFlags',{ids:ps,bypass:on});record(on?'跳过节点':'恢复节点',()=>api('portProviderFlags',{ids:ps,bypass:!on}),()=>api('portProviderFlags',{ids:ps,bypass:on}));notice(on?`已跳过 ${ps.length} 个节点：接着的线不生效`:`已恢复 ${ps.length} 个节点`);}catch{}}
    const mids=[...new Set(ms.map(baseOf))];if(mids.length){const list=mids.map(k=>members().find(m=>m.id===k)).filter(Boolean),on=list.some(m=>m.enabled);for(const m of list)if(!!m.enabled===on)await saveMemberRec(m.id,{enabled:!on},on?'停用成员':'启用成员');}
    lastCanvasSig='';drawCanvas();}
  /** 线经过中继点：每段都是一条平滑曲线。 */
  function viaPath(a,pts,b){const all=[a,...pts,b];let d='';for(let i=0;i<all.length-1;i++){const s=spline(all[i],'right',all[i+1],'left');d+=i?s.replace(/^M[^C]+/,''):s;}return d;}
  function viaInsertIndex(a,pts,b,q){const all=[a,...pts,b];let best=0,bd=Infinity;for(let i=0;i<all.length-1;i++){const p=all[i],r=all[i+1],dx=r.x-p.x,dy=r.y-p.y,L=dx*dx+dy*dy||1,t=Math.max(0,Math.min(1,((q.x-p.x)*dx+(q.y-p.y)*dy)/L)),d=Math.hypot(p.x+t*dx-q.x,p.y+t*dy-q.y);if(d<bd){bd=d;best=i;}}return best;}
  async function saveVia(f,via,label){const before=f.via||[];try{await act('portFeedVia',{id:f.id,via});record(label,()=>api('portFeedVia',{id:f.id,via:before}),()=>api('portFeedVia',{id:f.id,via}));}catch{}viaLocal={};lastCanvasSig='';drawCanvas();}
  let viaLocal={},viaDrag=null;
  const viaOf=f=>viaLocal[f.id]||f.via||[];
  function drawVia(layer,f,ends){const pts=viaOf(f),color=PORT_COLORS[f.port]||'#888';pts.forEach((q,i)=>{const c=svg('circle',{cx:q.x,cy:q.y,r:6,class:'tc-reroute','data-fid':f.id,'data-i':i});c.style.setProperty('--port-color',color);const t=svg('title');t.textContent='中继点：拖动移动 · 双击或右键删除';c.append(t);
    c.addEventListener('pointerdown',ev=>{if(ev.button!==0)return;ev.preventDefault();ev.stopPropagation();viaDrag={f,i,sx:ev.clientX,sy:ev.clientY,orig:pts.map(p=>({...p})),pathEls:[...$('tc-feeds').querySelectorAll(`[data-fid="${CSS.escape(f.id)}"]:not(circle)`)],raf:0,pendingEv:null,moved:false};try{c.setPointerCapture(ev.pointerId);}catch{}});
    const applyViaEv=ev=>{if(!viaDrag||viaDrag.f.id!==f.id||viaDrag.i!==i)return;const dx=(ev.clientX-viaDrag.sx)/view.k,dy=(ev.clientY-viaDrag.sy)/view.k;if(Math.abs(dx)+Math.abs(dy)>2)viaDrag.moved=true;const next=viaDrag.orig.map(p=>({...p}));next[i]={x:Math.round(viaDrag.orig[i].x+dx),y:Math.round(viaDrag.orig[i].y+dy)};viaLocal[f.id]=next;c.setAttribute('cx',next[i].x);c.setAttribute('cy',next[i].y);const e2=feedEnds(f,positions(canvasNodes()),providerPos());if(e2){const d=viaPath(e2.a,next,e2.b);for(const el of viaDrag.pathEls)el.setAttribute('d',d);}};
    c.addEventListener('pointermove',ev=>{if(!viaDrag||viaDrag.f.id!==f.id||viaDrag.i!==i)return;viaDrag.pendingEv={clientX:ev.clientX,clientY:ev.clientY};if(!viaDrag.raf)viaDrag.raf=requestAnimationFrame(()=>{if(!viaDrag)return;viaDrag.raf=0;const pev=viaDrag.pendingEv;viaDrag.pendingEv=null;if(pev)applyViaEv(pev);});});
    c.addEventListener('pointerup',()=>{if(!viaDrag||viaDrag.f.id!==f.id)return;if(viaDrag.raf){cancelAnimationFrame(viaDrag.raf);viaDrag.raf=0;}if(viaDrag.pendingEv){const pev=viaDrag.pendingEv;viaDrag.pendingEv=null;applyViaEv(pev);}const d=viaDrag;viaDrag=null;if(d.moved)void saveVia(f,viaLocal[f.id]||d.orig,'移动中继点');else selectFeed(f.id);});
    const del=ev=>{ev.preventDefault();ev.stopPropagation();void saveVia(f,pts.filter((_,j)=>j!==i),'删除中继点');};c.addEventListener('dblclick',del);c.addEventListener('contextmenu',del);c.addEventListener('click',ev=>ev.stopPropagation());layer.append(c);});}
  function addVia(f,event){const pos=positions(canvasNodes()),ends=feedEnds(f,pos,providerPos());if(!ends)return;const q=toWorld(event.clientX,event.clientY),pts=[...(f.via||[])],i=viaInsertIndex(ends.a,pts,ends.b,q);pts.splice(i,0,{x:Math.round(q.x),y:Math.round(q.y)});void saveVia(f,pts,'添加中继点');}
  document.addEventListener('keydown',event=>{if(!isCanvasVisible()||typing(event.target))return;const k=event.key.toLowerCase(),ids=[...selection];
    if(event.altKey&&!event.ctrlKey&&!event.metaKey&&(k==='c'||event.code==='KeyC')&&ids.length){event.preventDefault();event.stopImmediatePropagation();toggleCollapse(ids);return;}
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&k==='b'&&ids.length){event.preventDefault();event.stopImmediatePropagation();void toggleBypass(ids);}},true);
  // ---------- 分组（ComfyUI 式 Group）：Ctrl+G 把选中节点框起来，拖标题连组内节点一起走，右下角拖大小，双击标题改名，右键换颜色 / 删除 ----------
  const GROUP_COLORS=[['灰','#8a8a8a'],['红','#c0504d'],['橙','#d08a35'],['黄','#c4ab35'],['绿','#4e9a5b'],['青','#3a9a9a'],['蓝','#4a7fc4'],['紫','#8a62c0']];
  const GROUP_HEAD=30,GROUP_PAD=24;
  let gLocal={},gSel=null,gDrag=null,gClip=null,lastClientPt=null;
  const getLastWorldPt=()=>lastClientPt?toWorld(lastClientPt.x,lastClientPt.y):null;
  const groupsOf=()=>(team().groups||[]).map(g=>gLocal[g.id]?{...g,...gLocal[g.id]}:g);
  function allNodeRects(){const out={};for(const [id,p] of Object.entries(positions(canvasNodes())))out[id]={x:p.x,y:p.y,w:NODE_W,h:p.h};for(const [id,p] of Object.entries(providerPos()))out[id]={x:p.x,y:p.y,w:p.w||PW,h:p.h};return out;}
  const rectIn=(r,g)=>r.x>=g.x-1&&r.y>=g.y-1&&r.x+r.w<=g.x+g.w+1&&r.y+r.h<=g.y+g.h+1;
  function nodesInGroup(g){return Object.entries(allNodeRects()).filter(([,r])=>rectIn(r,g)).map(([id])=>id);}
  async function saveGroups(next,label){const before=JSON.parse(JSON.stringify(team().groups||[]));try{await act('teamGroups',{groups:next});record(label,()=>api('teamGroups',{groups:before}),()=>api('teamGroups',{groups:next}));}catch(e){notice(e.message,true);}finally{gLocal={};lastCanvasSig='';drawCanvas();}}
  function boundsOf(ids){const rs=allNodeRects(),list=ids.map(id=>rs[id]).filter(Boolean);if(!list.length)return null;const x1=Math.min(...list.map(r=>r.x)),y1=Math.min(...list.map(r=>r.y)),x2=Math.max(...list.map(r=>r.x+r.w)),y2=Math.max(...list.map(r=>r.y+r.h));return {x:Math.round(x1-GROUP_PAD),y:Math.round(y1-GROUP_PAD-GROUP_HEAD),w:Math.round(x2-x1+GROUP_PAD*2),h:Math.round(y2-y1+GROUP_PAD*2+GROUP_HEAD)};}
  function createGroup(at){const ids=[...selection];let b=ids.length?boundsOf(ids):null;if(!b){const p=at||getLastWorldPt()||toWorld(innerWidth/2,innerHeight/2);b={x:Math.round(p.x-200),y:Math.round(p.y-40),w:400,h:260};}
    const id='g_'+Math.random().toString(36).slice(2,12),next=[...(team().groups||[]),{id,title:'分组',color:GROUP_COLORS[6][1],...b}];gSel=id;selection=new Set();updateHint();saveGroups(next,'新建分组').then(()=>setTimeout(()=>renameGroup(id),60));}
  function patchGroup(id,patch,label){const next=(team().groups||[]).map(g=>g.id===id?{...g,...patch}:g);return saveGroups(next,label);}
  function deleteGroup(id,withNodes){const g=groupsOf().find(x=>x.id===id);if(!g)return;const ids=withNodes?nodesInGroup(g):[];if(gSel===id)gSel=null;saveGroups((team().groups||[]).filter(x=>x.id!==id),'删除分组').then(()=>{if(ids.length){const ps=ids.filter(k=>providersOf()[k]),ms=ids.filter(k=>!providersOf()[k]);for(const k of ps)void deleteProvider(k);if(ms.length)removeFromCanvas(ms);}});}
  function fitGroup(id){const g=groupsOf().find(x=>x.id===id);if(!g)return;const ids=nodesInGroup(g);const b=boundsOf(ids);if(!b){notice('组里还没有节点。');return;}patchGroup(id,b,'分组适应内容');}
  function renameGroup(id){const g=groupsOf().find(x=>x.id===id);if(!g)return;closePEdit(true);closeMenus();
    const box=el('div',null,'tc-wedit tc-wedit-name tc-pedit tc-gedit'),input=el('input');input.type='text';input.value=g.title;input.maxLength=60;input.spellcheck=false;box.append(input);box.style.left=(g.x+8)+'px';box.style.top=(g.y+4)+'px';box.style.width=Math.max(120,g.w-16)+'px';box.style.height=(GROUP_HEAD-8)+'px';
    for(const t of ['pointerdown','mousedown','dblclick','click','contextmenu','wheel'])box.addEventListener(t,ev=>ev.stopPropagation());
    input.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.isComposing)return;if(ev.key==='Escape'){ev.preventDefault();closePEdit(false);}else if(ev.key==='Enter'){ev.preventDefault();closePEdit(true);}});input.addEventListener('keyup',ev=>ev.stopPropagation());input.addEventListener('blur',()=>{if(pEdit&&pEdit.input===input)closePEdit(true);});
    ensureWLayer().append(box);pEdit={id,input,box,done:v=>{v=v.trim();if(v&&v!==g.title)patchGroup(id,{title:v},'分组改名');}};input.focus();input.select();}
  function groupMenu(id,event){const g=groupsOf().find(x=>x.id===id);if(!g)return;gSel=id;selection=new Set();drawGroups();const n=nodesInGroup(g).length;
    showMenu(event.clientX,event.clientY,[{head:`分组「${g.title}」· ${n} 个节点`},{label:'重命名',key:'F2',run:()=>renameGroup(id)},{label:'颜色',sub:()=>GROUP_COLORS.map(([name,c])=>({label:name+(c===g.color?'  ✓':''),color:c,run:()=>patchGroup(id,{color:c},'分组换色')}))},{label:'适应内容',run:()=>fitGroup(id),disabled:!n},{label:'选中组内节点',run:()=>{gSel=null;selection=new Set(nodesInGroup(g));updateHint();drawCanvas();},disabled:!n},'-',{label:'删除分组（保留节点）',key:'Delete',run:()=>deleteGroup(id,false)},{label:'删除分组和组内节点',run:()=>deleteGroup(id,true),disabled:!n}]);}
  function groupLayer(){let l=$('tc-groups');if(!l){l=svg('g',{id:'tc-groups',class:'tc-groups'});const w=$('tc-world');w.insertBefore(l,w.firstChild);}else if(l.parentNode.firstChild!==l)l.parentNode.insertBefore(l,l.parentNode.firstChild);return l;}
  function drawGroups(){if(gDrag)return;const layer=groupLayer();layer.replaceChildren();
    for(const g of groupsOf()){const G=svg('g',{class:'tc-group'+(gSel===g.id?' selected':''),transform:`translate(${g.x},${g.y})`,'data-gid':g.id});G.style.setProperty('--group-color',g.color||GROUP_COLORS[0][1]);
      G.append(svg('rect',{width:g.w,height:g.h,rx:8,class:'tc-group-box'}));const head=svg('path',{d:`M0,8 a8,8 0 0 1 8,-8 h${g.w-16} a8,8 0 0 1 8,8 v${GROUP_HEAD-8} h-${g.w} z`,class:'tc-group-head'});const t=svg('text',{x:12,y:20,class:'tc-group-title'});t.textContent=fit(g.title,g.w-24,14);
      const tt=svg('title');tt.textContent='拖标题移动整组（组内节点一起走） · 双击选中组内所有节点 · F2 改名 · 右键换颜色 / 删除';head.append(tt);const rz=svg('path',{d:`M${g.w-2},${g.h-16} L${g.w-2},${g.h-2} L${g.w-16},${g.h-2} z`,class:'tc-group-resize'});const rt=svg('title');rt.textContent='拖动调整分组大小';rz.append(rt);G.append(head,t,rz);
      head.addEventListener('pointerdown',ev=>{if(ev.button!==0||spaceDown)return;ev.preventDefault();ev.stopPropagation();closeMenus();const inner=nodesInGroup(g),rs=allNodeRects();gDrag={id:g.id,mode:'move',sx:ev.clientX,sy:ev.clientY,orig:{x:g.x,y:g.y,w:g.w,h:g.h},nodes:Object.fromEntries(inner.map(k=>[k,{x:rs[k].x,y:rs[k].y}])),movedSet:new Set(inner),els:inner.map(k=>[k,anyNodeEl(k)]),raf:0,pendingEv:null,moved:false};try{head.setPointerCapture(ev.pointerId);}catch{}});
      rz.addEventListener('pointerdown',ev=>{if(ev.button!==0)return;ev.preventDefault();ev.stopPropagation();gDrag={id:g.id,mode:'size',sx:ev.clientX,sy:ev.clientY,orig:{x:g.x,y:g.y,w:g.w,h:g.h},nodes:{},movedSet:null,els:[],raf:0,pendingEv:null,moved:false};try{rz.setPointerCapture(ev.pointerId);}catch{}});
      for(const h of [head,rz]){h.addEventListener('pointermove',gMove);h.addEventListener('pointerup',gUp);h.addEventListener('click',ev=>ev.stopPropagation());}
      head.addEventListener('dblclick',ev=>{ev.stopPropagation();ev.preventDefault();selectGroupNodes(g);});head.addEventListener('contextmenu',ev=>{ev.preventDefault();ev.stopPropagation();groupMenu(g.id,ev);});
      layer.append(G);}}
  /** 点在哪个分组里（重叠时取最小、最靠上的那个）。 */
  function groupAt(pt){const hit=groupsOf().filter(g=>pt.x>=g.x&&pt.x<=g.x+g.w&&pt.y>=g.y&&pt.y<=g.y+g.h);return hit.sort((a,b)=>a.w*a.h-b.w*b.h)[0]||null;}
  /** 双击分组：选中组里的所有节点。 */
  function selectGroupNodes(g){const ids=nodesInGroup(g);gSel=ids.length?null:g.id;selection=new Set(ids);selectedEdge=null;selectedFeed=null;updateHint();lastCanvasSig='';drawCanvas();if(ids.length)notice(`已选中「${g.title}」里的 ${ids.length} 个节点`);}
  function applyGMove(ev){if(!gDrag)return;const dx=(ev.clientX-gDrag.sx)/view.k,dy=(ev.clientY-gDrag.sy)/view.k;if(Math.abs(ev.clientX-gDrag.sx)+Math.abs(ev.clientY-gDrag.sy)>3)gDrag.moved=true;if(!gDrag.moved)return;stageEl.classList.add('tc-node-dragging');const o=gDrag.orig,snap=ev.shiftKey?(v=>Math.round(v/GRID)*GRID):Math.round;
    if(gDrag.mode==='move'){gLocal[gDrag.id]={x:snap(o.x+dx),y:snap(o.y+dy)};for(const [k,elNode] of gDrag.els){const p=gDrag.nodes[k];localPos[k]={x:snap(p.x+dx),y:snap(p.y+dy)};elNode?.setAttribute('transform',`translate(${localPos[k].x},${localPos[k].y})`);}redrawEdgesOnly(gDrag.movedSet);}
    else gLocal[gDrag.id]={w:Math.max(160,snap(o.w+dx)),h:Math.max(90,snap(o.h+dy))};gApply(gDrag.id);scheduleMini();}
  function gMove(ev){if(!gDrag)return;gDrag.pendingEv={clientX:ev.clientX,clientY:ev.clientY,shiftKey:ev.shiftKey};if(!gDrag.raf)gDrag.raf=requestAnimationFrame(()=>{if(!gDrag)return;gDrag.raf=0;const pev=gDrag.pendingEv;gDrag.pendingEv=null;if(pev)applyGMove(pev);});}
  /** 拖动中只改现有元素的属性（重画会丢掉指针捕获）。 */
  function gApply(id){const g=groupsOf().find(x=>x.id===id),G=$('tc-groups')?.querySelector(`[data-gid="${CSS.escape(id)}"]`);if(!g||!G)return;G.setAttribute('transform',`translate(${g.x},${g.y})`);const [box,head,,rz]=G.children;box.setAttribute('width',g.w);box.setAttribute('height',g.h);head.setAttribute('d',`M0,8 a8,8 0 0 1 8,-8 h${g.w-16} a8,8 0 0 1 8,8 v${GROUP_HEAD-8} h-${g.w} z`);rz.setAttribute('d',`M${g.w-2},${g.h-16} L${g.w-2},${g.h-2} L${g.w-16},${g.h-2} z`);}
  function gUp(){if(!gDrag)return;if(gDrag.raf){cancelAnimationFrame(gDrag.raf);gDrag.raf=0;}if(gDrag.pendingEv){const pev=gDrag.pendingEv;gDrag.pendingEv=null;applyGMove(pev);}const d=gDrag;gDrag=null;stageEl.classList.remove('tc-node-dragging');if(!d.moved){gSel=d.id;selection=new Set();selectedEdge=null;selectedFeed=null;updateHint();lastCanvasSig='';drawCanvas();return;}
    const cur=gLocal[d.id]||{},next=(team().groups||[]).map(g=>g.id===d.id?{...g,...cur}:g),before=JSON.parse(JSON.stringify(team().groups||[])),nodes=Object.fromEntries(Object.keys(d.nodes).map(k=>[k,{...localPos[k]}]));
    (async()=>{try{await api('teamGroups',{groups:next});if(Object.keys(nodes).length)await saveLayoutMixed(nodes);record(d.mode==='move'?'移动分组':'调整分组大小',async()=>{await api('teamGroups',{groups:before});if(Object.keys(nodes).length)await setLayout(d.nodes);},async()=>{await api('teamGroups',{groups:next});if(Object.keys(nodes).length)await setLayout(nodes);});}catch(e){notice(e.message,true);}finally{gLocal={};lastCanvasSig='';drawCanvas();}})();}
  canvasEl.addEventListener('pointerdown',ev=>{if(ev.button===0&&gSel&&!ev.target.closest?.('.tc-group')){gSel=null;drawGroups();}},true);
  // ---------- 复制 / 粘贴接口节点（Ctrl+C / Ctrl+V；Ctrl+Shift+V 连线一起粘） ----------
  function copySelection(){const ids=[...selection].filter(id=>providersOf()[id]);if(!ids.length)return false;const pp=providerPos(),x0=Math.min(...ids.map(k=>pp[k].x)),y0=Math.min(...ids.map(k=>pp[k].y));
    gClip={items:ids.map(k=>({src:k,type:providersOf()[k].type,name:providersOf()[k].name,config:JSON.parse(JSON.stringify(providersOf()[k].config||{})),dx:pp[k].x-x0,dy:pp[k].y-y0})),feeds:feedsOf().filter(f=>ids.includes(f.from)).map(f=>({from:f.from,to:f.to,port:f.port,mode:f.mode}))};notice(`已复制 ${ids.length} 个节点`);return true;}
  async function pasteClip(withLinks,atPt){if(!gClip?.items.length)return;const at=atPt||getLastWorldPt()||toWorld(innerWidth/2,innerHeight/2),made=[],map={};
    for(const it of gClip.items){try{const pos={x:Math.round(at.x+it.dx),y:Math.round(at.y+it.dy)},r=await api('portProvider',{type:it.type,...pos});await api('portProvider',{id:r.id,name:it.name,config:it.config});localPos[r.id]=pos;made.push(r.id);map[it.src]=r.id;}catch(e){notice(e.message,true);}}
    if(withLinks)for(const f of gClip.feeds){if(!map[f.from])continue;try{await api('portFeed',{from:map[f.from],to:f.to,port:f.port,...(f.mode?{mode:f.mode}:{})});}catch{}}
    selection=new Set(made);updateHint();lastCanvasSig='';drawCanvas();const snap=gClip;
    record('粘贴',async()=>{for(const id of made)await api('portProviderDelete',{id});},async()=>{for(const it of snap.items){const pos={x:Math.round(at.x+it.dx),y:Math.round(at.y+it.dy)},r=await api('portProvider',{type:it.type,...pos});await api('portProvider',{id:r.id,name:it.name,config:it.config});}});}
  // ---------- collab-nodes: Ctrl+D 复制选中的节点 ----------
  // 新节点和原节点完全独立（同一位成员 / 同类接口节点），右下偏 24px，变成新的选中；选中节点之间的连线、接线一起复制，连到选区外的不复制；Ctrl+Z 撤销
  async function duplicateNodes(ids){ids=[...new Set(ids&&ids.length?ids:[...selection])];const pos=positions(canvasNodes()),pp=providerPos(),pv=providersOf(),D=24;
    const mem=ids.filter(k=>pos[k]),pro=ids.filter(k=>!pos[k]&&pv[k]&&pp[k]);if(!mem.length&&!pro.length)return false;const inSel=new Set([...mem,...pro]);
    const plan={nodes:mem.map(k=>({src:k,key:newNodeKey(k),x:Math.round(pos[k].x+D),y:Math.round(pos[k].y+D)})),
      provs:pro.map(k=>({src:k,type:pv[k].type,name:pv[k].name,config:JSON.parse(JSON.stringify(pv[k].config||{})),x:Math.round(pp[k].x+D),y:Math.round(pp[k].y+D)})),
      edges:nodeEdges().filter(e=>mem.includes(e.from)&&mem.includes(e.to)).map(e=>({from:e.from,to:e.to,type:e.type})),
      feeds:feedsOf().filter(f=>inSel.has(f.from)&&inSel.has(f.to)).map(f=>({from:f.from,to:f.to,port:f.port,out:f.out,mode:f.mode}))};
    if(!(await runDuplicate(plan)))return false;
    record('复制节点',async()=>{const m=plan.made;if(m.nodes.length){await api('teamLayout',{nodes:Object.fromEntries(m.nodes.map(k=>[k,null]))});for(const k of m.nodes){delete localPos[k];selection.delete(k);if(data.team?.nodes)delete data.team.nodes[k];}if(data.team)data.team.edges=(data.team.edges||[]).filter(e=>!m.nodes.includes(e.fromNode)&&!m.nodes.includes(e.toNode));}for(const id of m.provs){try{await api('portProviderDelete',{id});}catch{}delete localPos[id];selection.delete(id);}lastCanvasSig='';},async()=>{await runDuplicate(plan);});
    return true;}
  async function runDuplicate(plan){const map={},made={nodes:[],provs:[]};plan.made=made;
    for(const n of plan.nodes){map[n.src]=n.key;localPos[n.key]={x:n.x,y:n.y};made.nodes.push(n.key);}
    selection=new Set(made.nodes);selectedEdge=null;gSel=null;lastCanvasSig='';drawCanvas();
    if(made.nodes.length){try{await act('teamLayout',{nodes:Object.fromEntries(plan.nodes.map(n=>[n.key,{x:n.x,y:n.y}]))});}catch{for(const k of made.nodes){delete localPos[k];selection.delete(k);}made.nodes=[];lastCanvasSig='';drawCanvas();return null;}}
    for(const p of plan.provs){try{const r=await api('portProvider',{type:p.type,x:p.x,y:p.y});await api('portProvider',{id:r.id,name:p.name,config:p.config});localPos[r.id]={x:p.x,y:p.y};map[p.src]=r.id;made.provs.push(r.id);}catch(error){notice(error.message,true);}}
    let links=0;for(const e of plan.edges){try{const r=await api('teamEdges',{from:map[e.from],to:[map[e.to]],type:e.type});if(r?.added?.length)links++;}catch{}}
    for(const f of plan.feeds){if(!map[f.from]||!map[f.to])continue;try{await api('portFeed',{from:map[f.from],to:map[f.to],port:f.port,...(f.out?{out:f.out}:{}),...(f.mode==='override'?{mode:'override'}:{}),replace:false});links++;}catch{}}
    selection=new Set([...made.nodes,...made.provs]);selectedEdge=null;lastCanvasSig='';drawCanvas();updateHint();drawMembers();
    const n=made.nodes.length+made.provs.length;if(!replaying&&n)notice(`已复制 ${n} 个节点`+(links?`（带 ${links} 根线）`:''));return n?made:null;}
  document.addEventListener('keydown',event=>{if(page!=='canvas'||typing(event.target)||event.altKey)return;const mod=event.ctrlKey||event.metaKey,k=event.key.toLowerCase();
    if(mod&&k==='g'){event.preventDefault();event.stopImmediatePropagation();createGroup();return;}
    if(mod&&k==='d'&&!event.shiftKey){event.preventDefault();event.stopImmediatePropagation();if(selection.size&&!linkMode&&!wire)void duplicateNodes([...selection]);return;}
    if(mod&&k==='c'){if(copySelection()){event.preventDefault();event.stopImmediatePropagation();}return;}
    if(mod&&k==='v'&&gClip){event.preventDefault();event.stopImmediatePropagation();void pasteClip(event.shiftKey);return;}
    if(mod&&k==='a'&&!linkMode){event.preventDefault();event.stopImmediatePropagation();gSel=null;selection=new Set([...canvasNodes().map(m=>m.id),...Object.keys(providersOf())]);selectedEdge=null;updateHint();lastCanvasSig='';drawCanvas();return;}
    if(event.key==='F2'&&gSel&&!selection.size){event.preventDefault();event.stopImmediatePropagation();renameGroup(gSel);return;}
    if((event.key==='Delete'||event.key==='Backspace')&&gSel&&!selection.size){event.preventDefault();event.stopImmediatePropagation();deleteGroup(gSel,false);}},true);
  function openNoteColorMenu(id,event){const p=providersOf()[id];if(!p||!isNoteProvider(p))return;const cur=noteColorOf(p);showMenu(event.clientX,event.clientY,[{head:'便签颜色'},...NOTE_COLORS.map(([nm,c])=>({label:nm+(c.toLowerCase()===cur.toLowerCase()?'  ✓':''),color:c,run:()=>saveProvider(id,{color:c},'便签换色')}))]);}
  function drawProviders(){if(pResize)return;const layer=pLayer('tc-pnodes'),ppos=providerPos(),cat=pcat(),ae=document.activeElement,keepEl=ae&&ae.classList?.contains('tc-pw-input')?ae.closest('.tc-pnode'):null,keepId=keepEl?.dataset.pid;for(const c of [...layer.children])if(c!==keepEl)c.remove();
    for(const [id,p] of Object.entries(providersOf())){const at=ppos[id],isNote=isNoteProvider(p),W=at.w||PW;if(id===keepId){keepEl.setAttribute('transform',`translate(${at.x},${at.y})`);keepEl.classList.toggle('selected',selection.has(id));continue;}const port=cat.providers?.[p.type]?.port,color=isNote?noteColorOf(p):(PORT_COLORS[port]||'#888'),users=isNote?0:feedsOf().filter(f=>f.from===id).length;
      const pc=isCollapsed(id),g=svg('g',{class:'tc-pnode'+(isNote?' tc-note-node':'')+(selection.has(id)?' selected':'')+(pc?' collapsed':'')+(!isNote&&p.bypass?' bypassed':''),transform:`translate(${at.x},${at.y})`,'data-pid':id,tabindex:0});g.style.setProperty('--port-color',color);if(isNote)g.style.setProperty('--note-color',color);
      const H=at.h,boxEl=svg('rect',{width:W,height:H,rx:NODE_R,class:'tc-pnode-box'});
      const headD=`M0,${NODE_R} a${NODE_R},${NODE_R} 0 0 1 ${NODE_R},-${NODE_R} h${W-2*NODE_R} a${NODE_R},${NODE_R} 0 0 1 ${NODE_R},${NODE_R} v${24-NODE_R} h-${W} z`,headEl=svg('path',{d:headD,class:'tc-pnode-head'});
      g.append(boxEl,headEl);
      if(isNote){
        const titleEl=svg('text',{x:24,y:16,class:'tc-pnode-kind tc-note-title'});titleEl.textContent=fit(p.name||'便签',W-48,12);
        const th=svg('rect',{x:0,y:0,width:W,height:24,class:'tc-pnode-titlehit'});const tht=svg('title');tht.textContent='便签：双击改名 · 拖动移动 · 右键换色或删除';th.append(tht);
        g.append(titleEl,th);
        const swG=svg('g',{class:'tc-note-swatch-g',transform:`translate(${W-14},12)`});const swT=svg('title');swT.textContent='点击切换便签颜色';swG.append(svg('circle',{r:9,class:'tc-note-swatch-hit'}),svg('circle',{r:4.5,class:'tc-note-swatch'}),swT);
        swG.addEventListener('pointerdown',ev=>ev.stopPropagation());swG.addEventListener('click',ev=>{ev.stopPropagation();openNoteColorMenu(id,ev);});swG.addEventListener('dblclick',ev=>ev.stopPropagation());g.append(swG);
        const tog=svg('g',{class:'tc-collapse'}),tr=svg('rect',{x:0,y:0,width:22,height:24,class:'tc-collapse-hit'}),ta=svg('path',{d:pc?'M8,8 L14,12 L8,16 z':'M7,9 L15,9 L11,15 z',class:'tc-collapse-arrow'}),tt2=svg('title');tt2.textContent=pc?'展开（Alt+C）':'折叠（Alt+C）';tog.append(tr,ta,tt2);tog.addEventListener('pointerdown',ev=>ev.stopPropagation());tog.addEventListener('click',ev=>{ev.stopPropagation();void setCollapsed([id],!pc);});tog.addEventListener('dblclick',ev=>ev.stopPropagation());g.append(tog);
        if(!pc){
          const fo=svg('foreignObject',{x:8,y:30,width:Math.max(80,W-16),height:Math.max(40,H-38),class:'tc-pw-fo tc-note-fo'}),f=document.createElement('textarea');
          f.className='tc-pw-input area tc-note-area';f.placeholder='写下备注、思路、待办或说明…';f.spellcheck=false;f.maxLength=20000;f.dataset.pw='text';f.setAttribute('aria-label',p.name||'便签内容');
          let orig=p.config?.text||'';f.value=orig;
          for(const t of ['pointerdown','mousedown','click','dblclick','contextmenu'])f.addEventListener(t,ev=>ev.stopPropagation());
          f.addEventListener('wheel',ev=>{if(f.scrollHeight>f.clientHeight+1)ev.stopPropagation();},{passive:true});
          f.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.isComposing)return;if(ev.key==='Escape'){ev.preventDefault();f.value=orig;f.blur();}else if(ev.key==='Enter'&&(ev.ctrlKey||ev.metaKey)){ev.preventDefault();f.blur();}});
          f.addEventListener('keyup',ev=>ev.stopPropagation());f.addEventListener('blur',()=>{if(f.value===orig)return;orig=f.value;void saveProvider(id,{text:f.value},'编辑便签');});
          fo.append(f);g.append(fo);
          const rz=svg('path',{d:`M${W-2},${H-14} L${W-2},${H-2} L${W-14},${H-2} z`,class:'tc-note-resize'}),rt=svg('title');rt.textContent='拖动调整便签大小';rz.append(rt);
          rz.addEventListener('pointerdown',ev=>{if(ev.button!==0||spaceDown)return;ev.preventDefault();ev.stopPropagation();closeMenus();pResize={id,sx:ev.clientX,sy:ev.clientY,origW:W,origH:H,raf:0,pendingEv:null,moved:false};try{rz.setPointerCapture(ev.pointerId);}catch{}});
          const applyRz=ev=>{if(!pResize||pResize.id!==id)return;const dx=(ev.clientX-pResize.sx)/view.k,dy=(ev.clientY-pResize.sy)/view.k;if(Math.abs(ev.clientX-pResize.sx)+Math.abs(ev.clientY-pResize.sy)>2)pResize.moved=true;if(!pResize.moved)return;stageEl.classList.add('tc-node-dragging');const snap=ev.shiftKey?(v=>Math.round(v/GRID)*GRID):Math.round,nw=Math.max(NOTE_MIN_W,Math.min(NOTE_MAX_W,snap(pResize.origW+dx))),nh=Math.max(NOTE_MIN_H,Math.min(NOTE_MAX_H,snap(pResize.origH+dy)));pSizeLocal[id]={w:nw,h:nh};boxEl.setAttribute('width',nw);boxEl.setAttribute('height',nh);headEl.setAttribute('d',`M0,${NODE_R} a${NODE_R},${NODE_R} 0 0 1 ${NODE_R},-${NODE_R} h${nw-2*NODE_R} a${NODE_R},${NODE_R} 0 0 1 ${NODE_R},${NODE_R} v${24-NODE_R} h-${nw} z`);th.setAttribute('width',nw);titleEl.textContent=fit(p.name||'便签',nw-48,12);swG.setAttribute('transform',`translate(${nw-14},12)`);fo.setAttribute('width',Math.max(80,nw-16));fo.setAttribute('height',Math.max(40,nh-38));rz.setAttribute('d',`M${nw-2},${nh-14} L${nw-2},${nh-2} L${nw-14},${nh-2} z`);scheduleMini();};
          rz.addEventListener('pointermove',ev=>{if(!pResize||pResize.id!==id)return;pResize.pendingEv={clientX:ev.clientX,clientY:ev.clientY,shiftKey:ev.shiftKey};if(!pResize.raf)pResize.raf=requestAnimationFrame(()=>{if(!pResize)return;pResize.raf=0;const pev=pResize.pendingEv;pResize.pendingEv=null;if(pev)applyRz(pev);});});
          const endRz=()=>{if(!pResize||pResize.id!==id)return;if(pResize.raf){cancelAnimationFrame(pResize.raf);pResize.raf=0;}if(pResize.pendingEv){const pev=pResize.pendingEv;pResize.pendingEv=null;applyRz(pev);}const d=pResize;pResize=null;stageEl.classList.remove('tc-node-dragging');const sz=pSizeLocal[id];delete pSizeLocal[id];if(d.moved&&sz){void saveProvider(id,{w:sz.w,h:sz.h},'调整便签大小').then(()=>{lastCanvasSig='';drawCanvas();});}else{lastCanvasSig='';drawCanvas();}};
          rz.addEventListener('pointerup',endRz);rz.addEventListener('pointercancel',endRz);rz.addEventListener('click',ev=>ev.stopPropagation());g.append(rz);
        }
      }else{
        const k=svg('text',{x:10,y:16,class:'tc-pnode-kind'});k.textContent=cat.providers?.[p.type]?.label||p.type;const n=svg('text',{x:PW-10,y:16,class:'tc-pnode-name','text-anchor':'end'});n.textContent=fit(p.name,PW-90,12);
        const th=svg('rect',{x:0,y:0,width:PW,height:24,class:'tc-pnode-titlehit'});const tht=svg('title');tht.textContent='双击改名 · 拖动移动';th.append(tht);
        const o=svg('text',{x:PW-16,y:P_OUT_Y+4,class:'tc-pnode-out','text-anchor':'end'});o.textContent='→ 成员的「'+(cat.ports?.[port]?.label||port)+'」'+(users?' · '+users+' 位':'');
        const tt=svg('title');tt.textContent=`${cat.providers?.[p.type]?.label||p.type}「${p.name}」→ 成员的「${cat.ports?.[port]?.label||port}」口\n${cat.ports?.[port]?.hint||''}\n接给了 ${users} 位成员 · 从右侧圆点拖到成员上接线`;o.append(tt);g.append(k,n,th,o);
        {const tog=svg('g',{class:'tc-collapse'}),tr=svg('rect',{x:0,y:0,width:22,height:24,class:'tc-collapse-hit'}),ta=svg('path',{d:pc?'M8,8 L14,12 L8,16 z':'M7,9 L15,9 L11,15 z',class:'tc-collapse-arrow'}),tt2=svg('title');tt2.textContent=pc?'展开（Alt+C）':'折叠（Alt+C）';tog.append(tr,ta,tt2);tog.addEventListener('pointerdown',ev=>{ev.stopPropagation();});tog.addEventListener('click',ev=>{ev.stopPropagation();void setCollapsed([id],!pc);});tog.addEventListener('dblclick',ev=>ev.stopPropagation());g.append(tog);k.setAttribute('x',22);}
        if(p.bypass){if(!pc){const b=svg('text',{x:PW-10,y:P_OUT_Y+20,class:'tc-pnode-bypass','text-anchor':'end'});b.textContent='已跳过';g.append(b);}else n.textContent='已跳过 · '+fit(p.name,PW-140,12);}
        if(!pc)drawPWidgets(g,id,p);else o.remove();
        const OY=pc?12:P_OUT_Y,pg=svg('g',{class:'tc-port tc-pout'+(users?' linked':''),transform:`translate(${PW},${OY})`});pg.append(svg('circle',{r:10,class:'tc-port-hit'}),svg('circle',{r:PORT_R,class:'tc-port-dot'}));
        pg.addEventListener('pointerdown',event=>{if(event.button!==0||spaceDown)return;event.preventDefault();event.stopPropagation();fwireStart({from:id,port,a:{x:PW,y:OY},provider:true},event);});pg.addEventListener('click',e=>e.stopPropagation());g.append(pg);
      }
      g.addEventListener('pointerdown',event=>{if(event.button!==0||spaceDown)return;event.stopPropagation();const cur={...positions(canvasNodes()),...providerPos()},group=(selection.has(id)&&selection.size>1?[...selection]:[id]).filter(k=>cur[k]);pDrag={id,sx:event.clientX,sy:event.clientY,orig:Object.fromEntries(group.map(k=>[k,{x:cur[k].x,y:cur[k].y}])),movedSet:new Set(group),els:group.map(k=>[k,k===id?g:anyNodeEl(k)]),raf:0,pendingEv:null,moved:false};try{g.setPointerCapture(event.pointerId);}catch{}});
      const applyPDrag=event=>{if(!pDrag||pDrag.id!==id)return;const dx=(event.clientX-pDrag.sx)/view.k,dy=(event.clientY-pDrag.sy)/view.k;if(Math.abs(event.clientX-pDrag.sx)+Math.abs(event.clientY-pDrag.sy)>3)pDrag.moved=true;if(!pDrag.moved)return;stageEl.classList.add('tc-node-dragging');const snap=event.shiftKey?(v=>Math.round(v/GRID)*GRID):Math.round;for(const [k,elNode] of pDrag.els){const o=pDrag.orig[k];localPos[k]={x:snap(o.x+dx),y:snap(o.y+dy)};elNode?.setAttribute('transform',`translate(${localPos[k].x},${localPos[k].y})`);}redrawEdgesOnly(pDrag.movedSet);scheduleMini();};
      g.addEventListener('pointermove',event=>{if(!pDrag||pDrag.id!==id)return;pDrag.pendingEv={clientX:event.clientX,clientY:event.clientY,shiftKey:event.shiftKey};if(!pDrag.raf)pDrag.raf=requestAnimationFrame(()=>{if(!pDrag)return;pDrag.raf=0;const pev=pDrag.pendingEv;pDrag.pendingEv=null;if(pev)applyPDrag(pev);});});
      g.addEventListener('pointerup',event=>{if(!pDrag||pDrag.id!==id)return;if(pDrag.raf){cancelAnimationFrame(pDrag.raf);pDrag.raf=0;}if(pDrag.pendingEv){const pev=pDrag.pendingEv;pDrag.pendingEv=null;applyPDrag(pev);}const d=pDrag;pDrag=null;stageEl.classList.remove('tc-node-dragging');if(d.moved){const next=Object.fromEntries(Object.keys(d.orig).map(k=>[k,{...localPos[k]}]));saveLayoutMixed(next).then(()=>record('移动',()=>setLayout(d.orig),()=>setLayout(next))).catch(e=>notice(e.message,true));drawCanvas();}else{if(event.shiftKey||event.ctrlKey||event.metaKey){selection.has(id)?selection.delete(id):selection.add(id);}else selection=new Set([id]);selectedEdge=null;selectedFeed=null;updateHint();drawCanvas();}});
      g.addEventListener('dblclick',event=>{event.stopPropagation();if(event.target.closest?.('.tc-pnode-titlehit'))startProviderRename(id);});
      g.addEventListener('contextmenu',event=>{event.preventDefault();event.stopPropagation();providerMenu(id,event);});
      g.addEventListener('keydown',event=>{if(event.target!==g)return;if(event.key==='F2'||event.key==='Enter'){event.preventDefault();startProviderRename(id);}else if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();event.stopPropagation();deleteProvider(id);}});
      layer.append(g);}if(keepId&&!providersOf()[keepId])keepEl.remove();}
  async function moveProvider(id,p){localPos[id]=p;await api('portProviderMove',{nodes:{[id]:p}});drawCanvas();}
  function drawFeeds(){const layer=pLayer('tc-feeds','tc-nodes'),pos=positions(canvasNodes()),ppos=providerPos();layer.replaceChildren();
    const vias=[];for(const f of feedsOf()){const ends=feedEnds(f,pos,ppos);if(!ends)continue;const vp=viaOf(f),d=vp.length?viaPath(ends.a,vp,ends.b):spline(ends.a,'right',ends.b,'left'),sel=selectedFeed===f.id,color=PORT_COLORS[f.port]||'#888';if(vp.length)vias.push([f,ends]);
      const path=svg('path',{d,'data-fid':f.id,class:'tc-feed'+(sel?' selected':'')+(f.mode==='override'?' override':'')+(isBypassed(f.from)?' bypassed':'')});path.style.setProperty('--port-color',color);
      const hit=svg('path',{d,'data-fid':f.id,class:'tc-edge-hit tc-feed-hit'});const t=svg('title');t.textContent=`${feedLabel(f)} → ${memberName(baseOf(f.to))} 的「${pcat().ports?.[f.port]?.label||f.port}」口`;hit.append(t);
      hit.addEventListener('click',event=>{event.stopPropagation();selectFeed(sel?null:f.id);});hit.addEventListener('contextmenu',event=>{event.preventDefault();event.stopPropagation();feedMenu(f,event);});hit.addEventListener('dblclick',event=>{event.preventDefault();event.stopPropagation();addVia(f,event);});
      layer.append(path,hit);}
    for(const [f,ends] of vias)drawVia(layer,f,ends);
    drawAdhoc(layer,pos);}
  /** AI 临时拉人协作（没有画好的连线）：10 分钟内的用虚线，越旧越淡。 */
  function drawAdhoc(layer,pos){const now=Date.now(),seen=new Set();for(const e of [...(pstate().events||[])].reverse()){if(e.kind!=='adhoc')continue;const age=now-Date.parse(e.at||0);if(!(age<600000))break;const k=[e.from,e.to].sort().join('|');if(seen.has(k))continue;seen.add(k);const a=pos[e.from],b=pos[e.to];if(!a||!b)continue;
      const p=svg('path',{d:edgePath(a,b,'peer'),class:'tc-adhoc'});p.style.opacity=String(Math.max(.15,1-age/600000));const t=svg('title');t.textContent=`${memberName(e.from)} 临时拉 ${memberName(e.to)} 协作：${e.text||''}`;p.append(t);layer.append(p);}}
  function selectFeed(id){selectedFeed=id;selectedEdge=null;selection.clear();updateHint();lastCanvasSig='';drawCanvas();}
  async function unfeed(list){list=[].concat(list).filter(Boolean);if(!list.length)return;try{await act('portUnfeed',{id:list.map(f=>f.id)});record('断开接口',async()=>{for(const f of list)await api('portFeed',{from:f.from,to:f.to,port:f.port,out:f.out,mode:f.mode});},()=>api('portUnfeed',{id:list.map(f=>f.id)}));}catch{}selectedFeed=null;updateHint();}
  function feedMenu(f,event,all){if(!f)return;selectFeed(f.id);const list=pcat().ports?.[f.port]?.kind==='list',items=[{head:`${feedLabel(f)} → ${memberName(baseOf(f.to))}（${pcat().ports?.[f.port]?.label||f.port}）`}];
    if(list)items.push({label:f.mode==='override'?'改成「合并」：和成员自己的设置合在一起':'改成「覆盖」：只用接进来的',run:async()=>{const m0=f.mode;try{await act('portFeedMode',{id:f.id,mode:m0==='override'?'merge':'override'});record('切换覆盖 / 合并',()=>api('portFeedMode',{id:f.id,mode:m0}),()=>api('portFeedMode',{id:f.id,mode:m0==='override'?'merge':'override'}));}catch{}}});
    items.push('-',{label:all&&all.length>1?`断开这一口的 ${all.length} 根线`:'断开',key:'Del',danger:true,run:()=>unfeed(all&&all.length>1?all:[f])});showMenu(event.clientX,event.clientY,items);}
  function providerMenu(id,event){const p=providersOf()[id];if(!p)return;selection=new Set([id]);selectedFeed=null;selectedEdge=null;updateHint();drawCanvas();
    if(isNoteProvider(p)){const cur=noteColorOf(p);showMenu(event.clientX,event.clientY,[{head:`便签「${p.name}」`},{label:'重命名',key:'F2',run:()=>startProviderRename(id)},{label:'颜色',sub:()=>NOTE_COLORS.map(([nm,c])=>({label:nm+(c.toLowerCase()===cur.toLowerCase()?'  ✓':''),color:c,run:()=>saveProvider(id,{color:c},'便签换色')}))},{label:isCollapsed(id)?'展开':'折叠',key:'Alt+C',run:()=>toggleCollapse([id])},{label:'复制',key:'Ctrl+C',run:()=>copySelection()},{label:'复制节点',key:'Ctrl+D',run:()=>duplicateNodes([id])},'-',{label:'删除便签',key:'Del',danger:true,run:()=>deleteProvider(id)}]);return;}
    const mine=feedsOf().filter(f=>f.from===id);
    showMenu(event.clientX,event.clientY,[{head:`${pcat().providers?.[p.type]?.label||p.type}「${p.name}」`},{label:'重命名',key:'F2',run:()=>startProviderRename(id)},...(p.type==='board'?[{label:'查看全部记录',run:()=>openProviderPanel(id)}]:[]),...(p.type==='board'?[{label:'清空看板',run:()=>act('portBoardClear',{id}).catch(()=>{}),disabled:!(pstate().board?.[id]||[]).length}]:[]),{label:'断开所有接线',run:()=>unfeed(mine),disabled:!mine.length},{label:isCollapsed(id)?'展开':'折叠',key:'Alt+C',run:()=>toggleCollapse([id])},{label:p.bypass?'恢复（取消跳过）':'跳过（Bypass）',key:'Ctrl+B',run:()=>toggleBypass([id])},{label:'复制',key:'Ctrl+C',run:()=>copySelection()},{label:'复制节点',key:'Ctrl+D',run:()=>duplicateNodes([id])},'-',{label:'删除节点',key:'Del',danger:true,run:()=>deleteProvider(id)}]);}
  async function addProvider(type,at){const p=at?{x:Math.round(at.x),y:Math.round(at.y)}:freeSpot();try{const r=await act('portProvider',{type,...p});localPos[r.id]=p;record(type==='note'?'新建便签':'添加节点',()=>api('portProviderDelete',{id:r.id}),()=>api('portProvider',{type,...p}));drawCanvas();selection=new Set([r.id]);const open=(k=0)=>{const q=providersOf()[r.id];if(q){drawCanvas();if(type==='note'){document.querySelector(`#tc-pnodes [data-pid="${CSS.escape(r.id)}"] .tc-note-area`)?.focus();}else{const w=pWidgets(r.id,q)[0];if(w&&(w.kind==='area'||w.kind==='text'))editPWidget(r.id,w);}}else if(k<40)setTimeout(()=>open(k+1),50);};open();return r.id;}catch{return null;}}
  async function deleteProvider(id){const p=providersOf()[id];if(!p)return;try{const r=await act('portProviderDelete',{id});delete localPos[id];delete pSizeLocal[id];selection.delete(id);if(provPanel?.id===id)closeProviderPanel();
      record(isNoteProvider(p)?'删除便签':'删除节点',async()=>{const n=await api('portProvider',{type:p.type,name:p.name,x:p.x,y:p.y,config:p.config});for(const f of r.removed?.feeds||[])await api('portFeed',{from:n.id,to:f.to,port:f.port,mode:f.mode});},()=>{});}catch{}updateHint();drawCanvas();}
  // 从提供节点或成员输出口拖线：放到成员上就接进对应的口；单线口已有线时替换
  function fwireStart(w,event){const pos=w.provider?providerPos()[w.from]:positions(canvasNodes())[w.from];if(!pos)return;fwire={...w,ax:pos.x+w.a.x,ay:pos.y+w.a.y,sx:event.clientX,sy:event.clientY,target:null,path:svg('path',{class:'tc-wire tc-fwire'})};fwire.path.style.setProperty('--port-color',PORT_COLORS[w.port]||'#888');
    $('tc-world').append(fwire.path);stageEl.classList.add('tc-wiring');try{canvasEl.setPointerCapture(event.pointerId);}catch{}selectedFeed=null;fwireMove(event);}
  function fwireMove(event){if(!fwire)return;const pt=toWorld(event.clientX,event.clientY),pos=positions(canvasNodes());let t=wireHit(pt,null);if(t&&fwire.owner&&baseOf(t)===baseOf(fwire.owner))t=null;let end=pt;
    if(t){const tp=pos[t],ry=rowY(t,fwire.port);end={x:tp.x,y:tp.y+(ry==null?NODE_H+2+portRows(t).length*PROW+PROW/2:ry)};}
    fwire.path.setAttribute('d',spline({x:fwire.ax,y:fwire.ay},'right',end,'left'));
    let multi=t&&selection.has(t)?multiTargets(t,[]):null;if(multi&&fwire.owner)multi=multi.filter(k=>baseOf(k)!==baseOf(fwire.owner));if(multi&&multi.length<2)multi=null;const key=t+'|'+(multi||[]).join(',');
    if(key!==fwire.tkey){fwire.tkey=key;for(const g of $('tc-nodes').querySelectorAll('.tc-node.wire-target'))g.classList.remove('wire-target');fwire.target=t;fwire.targets=multi;for(const k of multi||(t?[t]:[]))$('tc-nodes').querySelector(`[data-id="${CSS.escape(k)}"]`)?.classList.add('wire-target');}
    const srcs=feedSources(fwire),ppos=providerPos(),ends=[];for(const k of multi||(t?[t]:[])){const tp=pos[k],ry=rowY(k,fwire.port);const e={x:tp.x,y:tp.y+(ry==null?NODE_H+2+portRows(k).length*PROW+PROW/2:ry)};for(const sid of srcs){const a=sid===fwire.from?{x:fwire.ax,y:fwire.ay}:{x:ppos[sid].x+PW,y:ppos[sid].y+P_OUT_Y};if(sid===fwire.from&&k===t)continue;ends.push(spline(a,'right',e,'left'));}}
    if(!t)for(const sid of srcs)if(sid!==fwire.from)ends.push(spline({x:ppos[sid].x+PW,y:ppos[sid].y+P_OUT_Y},'right',pt,'left'));
    drawGhostWires(fwire,ends);}
  /** 从多选中的一个接口节点拖线：选中的接口节点一起接过去。 */
  function feedSources(w){if(!w.provider||!selection.has(w.from))return [w.from];const ps=[...selection].filter(k=>providersOf()[k]&&!isNoteProvider(providersOf()[k]));return ps.length>1?ps:[w.from];}
  function fwireCancel(){const w=fwire;fwire=null;if(!w)return null;w.path.remove();drawGhostWires(w,null);stageEl.classList.remove('tc-wiring');for(const g of $('tc-nodes').querySelectorAll('.tc-node.wire-target'))g.classList.remove('wire-target');return w;}
  async function fwireEnd(){const w=fwireCancel();if(!w||!w.target){drawCanvas();return;}const srcs=feedSources(w),tgts=w.targets||[w.target];
    if(srcs.length>1||tgts.length>1){const cat=pcat(),done=[];for(const sid of srcs)for(const k of tgts){const input={from:sid,to:k,port:w.provider?(cat.providers?.[providersOf()[sid]?.type]?.port||w.port):w.port,...(w.out?{out:w.out}:{})};try{const r=await api('portFeed',input);done.push({input,id:r.feed?.id,old:r.replaced||[]});}catch(e){notice(e.message,true);}}
      if(done.length){record(`接线 ×${done.length}`,async()=>{for(const d of [...done].reverse()){if(d.id)await api('portUnfeed',{id:d.id});for(const f of d.old)await api('portFeed',{from:f.from,to:f.to,port:f.port,out:f.out,mode:f.mode});}},async()=>{for(const d of done)await api('portFeed',d.input);});notice(`已接 ${done.length} 根线`);}
      lastCanvasSig='';drawCanvas();return;}
    const input={from:w.from,to:w.target,port:w.port,...(w.out?{out:w.out}:{})};
    try{const r=await act('portFeed',input),old=r.replaced||[];record('接线',async()=>{await api('portUnfeed',{id:r.feed.id});for(const f of old)await api('portFeed',{from:f.from,to:f.to,port:f.port,out:f.out,mode:f.mode});},()=>api('portFeed',input));}catch{}lastCanvasSig='';drawCanvas();}
  canvasEl.addEventListener('pointerup',event=>{if(fwire){if(stageMoveRaf){cancelAnimationFrame(stageMoveRaf);stageMoveRaf=0;}if(stagePendingEv){const pev=stagePendingEv;stagePendingEv=null;applyCanvasMove(pev);}void fwireEnd();}});
  document.addEventListener('keydown',event=>{if(page!=='canvas'||event.target.closest?.('input,textarea,select'))return;
    if(fwire&&event.key==='Escape'){event.preventDefault();fwireCancel();drawCanvas();return;}
    if((event.key==='Delete'||event.key==='Backspace')&&selectedFeed){event.preventDefault();event.stopImmediatePropagation();const f=feedsOf().find(x=>x.id===selectedFeed);void unfeed(f?[f]:[]).then(()=>drawCanvas());return;}
    if((event.key==='Delete'||event.key==='Backspace')&&selection.size){const ps=[...selection].filter(id=>providersOf()[id]);if(!ps.length)return;for(const id of ps){selection.delete(id);void deleteProvider(id);}if(!selection.size){event.preventDefault();event.stopImmediatePropagation();}}},true);
  canvasEl.addEventListener('pointerdown',event=>{if(event.button!==0||!selectedFeed)return;if(event.target.closest?.('.tc-pnode,.tc-feed-hit,.tc-prow'))return;selectedFeed=null;lastCanvasSig='';});
  // ---------- 提供节点的编辑面板（复用成员「更多」的表单） ----------
  function closeProviderPanel(){if(!provPanel)return;provPanel.box.remove();provPanel=null;}
  function openProviderPanel(id){const p=providersOf()[id];if(!p)return;closeProviderPanel();closeMorePanel?.();closeMenus();const c=p.config||{},type=p.type;
    const box=el('div',null,'tc-morepanel tc-wedit tc-provpanel'),head=el('div',null,'tc-morepanel-head'),x=el('button','✕','tc-icon-btn');x.type='button';x.onclick=()=>closeProviderPanel();head.append(el('span',(pcat().providers?.[type]?.label||type)+' · 接到成员的「'+(pcat().ports?.[pcat().providers?.[type]?.port]?.label||'')+'」口','tc-morepanel-title'),x);
    const body=el('div',null,'tc-morepanel-body'),name=el('input');name.type='text';name.maxLength=40;name.value=p.name;const nl=el('label',null,'tc-field');nl.append(el('span','名称'),name);body.append(nl);
    let read=()=>({});const area=(label,val,ph,rows=4,max=0)=>{const t=el('textarea');t.rows=rows;t.value=val||'';t.placeholder=ph||'';if(max)t.maxLength=max;t.spellcheck=false;const l=el('label',null,'tc-field');l.append(el('span',label),t);body.append(l);return t;};
    const fromCustom=(fake,secs,keys)=>{const ed=customEditor(fake,{open:true});for(const d of ed.root.querySelectorAll('[data-sec]'))if(!secs.includes(d.dataset.sec))d.remove();if(type==='perm'){const tb=ed.root.querySelector('[data-k="tools"]');tb?.previousElementSibling?.remove();tb?.remove();}if(type==='tools'){for(const k of ['writeScope','confirm']){const n=ed.root.querySelector(`[data-k="${k}"]`);if(!n)continue;if(n.tagName==='DIV'){n.previousElementSibling?.remove();n.remove();}else n.closest('label')?.remove();}}body.append(ed.root);return ()=>{const all=ed.read();return Object.fromEntries(keys.map(k=>[k,all[k]??null]));};};
    if(type==='persona')read=fromCustom({goal:c.goal,backstory:c.backstory},['prompt'],['goal','backstory']);
    else if(type==='perm')read=fromCustom({writeScope:c.writeScope,confirm:c.confirm},['tools'],['writeScope','confirm']);
    else if(type==='tools'){read=fromCustom({tools:c.tools||[]},['tools'],['tools']);}
    else if(type==='model'){
      let pref=c.model?.id?c.model:null;const btn=el('button',null,'tc-mpick-btn');btn.type='button';btn.title='点开选择模型（Chat 的模型选择器）';
      const ed=customEditor({model:pref,modelConfig:c.modelConfig,modelConfigSummary:c.modelConfigSummary,reasoningEffort:c.reasoningEffort,fallbackModel:c.fallbackModel},{open:true});
      for(const d of ed.root.querySelectorAll('[data-sec]'))if(d.dataset.sec!=='model')d.remove();
      ed.root.querySelector('[data-k="maxParallel"]')?.closest('label')?.remove();
      const paint=()=>{const follow=!!pref&&pref.vendor===FOLLOW_CHAT.vendor,hit=pref&&!follow?findModel(pref):null;btn.textContent=!pref?'（选一个模型）':follow?FOLLOW_CHAT.name+' · Chat':hit?`${hit.name||hit.id} · ${modelGroup(hit)}`:(pref.name||pref.id)+'（不可用）';btn.classList.toggle('placeholder',!pref);};paint();
      btn.onclick=e=>{e.preventDefault();const follow=!!pref&&pref.vendor===FOLLOW_CHAT.vendor;pickModelAt(btn,{current:pref&&!follow?pref:undefined,title:'模型',extras:[{key:'follow',label:FOLLOW_CHAT.name,description:'和 Chat 对话框当前选的模型保持一致（Chat 换模型，这位成员跟着换）'}],extraSelected:follow?'follow':undefined}).then(r=>{if(!r)return;if(r.extra==='follow')pref=JSON.parse(modelValue(FOLLOW_CHAT));else if(r.vendor&&r.id)pref=JSON.parse(modelValue(findModel(r)||r));else return;paint();ed.setModel(pref,true);}).catch(err=>notice(String(err?.message||err),true));};
      const l=el('div',null,'tc-field');l.append(el('span','模型'),btn);body.append(l,ed.root);
      read=()=>{if(!pref)throw Error('先选一个模型。');const all=ed.read();return {model:pref,modelConfig:all.modelConfig??null,modelConfigSummary:all.modelConfigSummary??null,reasoningEffort:null,fallbackModel:all.fallbackModel??null};};
    }
    else if(type==='workspace'){const t=el('input');t.type='text';t.value=c.dir&&c.dir!=='.'?c.dir:'';t.placeholder='项目内的目录，例如 packages/web；留空 = 项目根目录';const l=el('label',null,'tc-field');l.append(el('span','目录'),t);body.append(l,el('div','接了同一个工作区的成员共用这个目录：一位成员在改的文件，别人 10 分钟内写不进去，会被提示去协调。没接「权限」节点时，写入范围也收窄到这个目录。','tc-provpanel-hint'));read=()=>({dir:t.value.trim()||'.'});}
    else if(type==='doc'){const t=area('共享内容 / 规范',c.text,'接口约定、规范要求、背景说明…',6),ps=area('关联文件（每行一个，项目内相对路径）',(c.paths||[]).join('\n'),'docs/api.md',3);read=()=>({text:t.value,paths:ps.value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)});}
    else if(type==='rules'){const t=area('规范',c.text,'代码风格、提交前要跑的检查、交付格式…',6);read=()=>({text:t.value});}
    else if(type==='board'){const t=el('input');t.type='text';t.value=c.topic||'';t.maxLength=200;t.placeholder='这块看板记什么（可选）';const l=el('label',null,'tc-field');l.append(el('span','主题'),t);body.append(l);
      const addRow=el('div',null,'tc-board-add'),addInp=el('input');addInp.type='text';addInp.placeholder='手动添加一条决议、待办或交接…';addInp.maxLength=600;const addBtn=el('button','添加','tc-ghost');addBtn.type='button';
      const list=el('div',null,'tc-board-list');
      const paintBoard=()=>{list.replaceChildren();const entries=(pstate().board?.[id]||[]).slice().reverse();if(!entries.length){list.append(el('div','还没有内容。成员回复写「#看板 …」或调用 team_board，也可在此直接添加。','tc-provpanel-hint'));return;}for(const e of entries){const r=el('div',null,'tc-board-row');r.append(el('span',e.by==='user'?'我':memberName(e.by),'tc-board-by'),el('span',e.text,'tc-board-text'),el('span',shortTime(e.at),'tc-board-at'));list.append(r);}};
      const submitEntry=async()=>{const txt=addInp.value.trim();if(!txt)return;addBtn.disabled=true;try{await act('portBoardAdd',{id,text:txt});addInp.value='';setTimeout(paintBoard,80);}catch(e){notice(e.message,true);}finally{addBtn.disabled=false;addInp.focus();}};
      addBtn.onclick=submitEntry;addInp.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();submitEntry();}};
      addRow.append(addInp,addBtn);paintBoard();body.append(el('div','看板内容','tc-cust-h'),addRow,list);read=()=>({topic:t.value});}
    const users=feedsOf().filter(f=>f.from===id).map(f=>memberName(baseOf(f.to)));body.append(el('div',users.length?'已接给：'+[...new Set(users)].join('、'):'还没接给任何成员：从节点右侧的圆点拖到成员上。','tc-provpanel-hint'));
    const foot=el('div',null,'tc-morepanel-foot'),err=el('span','','tc-morepanel-err'),cancel=el('button','取消','tc-ghost'),save=el('button','保存','tc-primary');cancel.type='button';save.type='button';cancel.onclick=()=>closeProviderPanel();
    save.onclick=async()=>{err.textContent='';let config;try{config=read();}catch(e){err.textContent=e.message;return;}const before={name:p.name,config:p.config};save.disabled=true;try{await api('portProvider',{id,name:name.value,config});record('编辑节点',()=>api('portProvider',{id,...before}),()=>api('portProvider',{id,name:name.value,config}));closeProviderPanel();}catch(e){err.textContent=e.message;}finally{save.disabled=false;}};
    foot.append(err,el('span',null,'tc-grow'),cancel,save);box.append(head,body,foot);
    for(const t of ['pointerdown','mousedown','click','dblclick','contextmenu','wheel'])box.addEventListener(t,ev=>ev.stopPropagation());
    box.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.isComposing)return;if(ev.key==='Escape'){ev.preventDefault();closeProviderPanel();}else if(ev.key==='Enter'&&(ev.ctrlKey||ev.metaKey)){ev.preventDefault();save.click();}});box.addEventListener('keyup',ev=>ev.stopPropagation());
    document.body.append(box);provPanel={id,box};const g=document.querySelector(`#tc-pnodes [data-pid="${CSS.escape(id)}"]`),r=g?g.getBoundingClientRect():{left:80,right:80,top:80},w=box.offsetWidth||340,h=Math.min(560,innerHeight-16);let left=r.right+10;if(left+w>innerWidth-8)left=Math.max(8,r.left-w-10);box.style.left=Math.round(left)+'px';box.style.maxHeight=h+'px';box.style.top=Math.round(Math.max(8,Math.min(r.top,innerHeight-8-Math.min(h,box.offsetHeight||h))))+'px';setTimeout(()=>body.querySelector('textarea,select,input:not([type=checkbox])')?.focus(),0);}
  function shortTime(iso){const d=new Date(iso);if(isNaN(d))return '';const p=n=>String(n).padStart(2,'0');return `${p(d.getHours())}:${p(d.getMinutes())}`;}
  // ---------- 协作演出：新事件的光点、气泡、节点闪一下 ----------
  function evEndpoints(e,pos,ppos){const at=id=>{if(!id)return null;if(id==='user'){const r=canvasEl.getBoundingClientRect();return toWorld(r.left+r.width/2,r.top+8);}if(ppos[id])return {x:ppos[id].x+PW/2,y:ppos[id].y+ppos[id].h/2};const p=pos[id];return p?{x:p.x+NODE_W/2,y:p.y+TITLE_H/2}:null;};return [at(e.from),at(e.to)];}
  function playEvent(e,quick){if(!motionOK())return;const pos=positions(canvasNodes()),ppos=providerPos(),[a,b]=evEndpoints(e,pos,ppos);if(!a||!b)return;const layer=pLayer('tc-evfx'),color=EV_COLORS[e.kind]||'#888',dur=quick?600:1100;
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,bend=Math.min(80,len*.25),mx=(a.x+b.x)/2-dy/len*bend,my=(a.y+b.y)/2+dx/len*bend,d=`M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`;
    const trail=svg('path',{d,class:'tc-ev-trail'+(e.kind==='adhoc'?' adhoc':'')});trail.style.stroke=color;layer.append(trail);
    const dot=svg('circle',{r:6,class:'tc-ev-dot'});dot.style.fill=color;layer.append(dot);
    const label=svg('g',{class:'tc-ev-label'});const tx=svg('text',{x:0,y:4,'text-anchor':'middle'});tx.textContent=(EV_LABELS[e.kind]||e.kind)+(e.text?' · '+cut(e.text,24):'');const bg=svg('rect',{rx:8,height:20,y:-11});bg.style.fill=color;label.append(bg,tx);layer.append(label);
    try{const w=Math.min(260,tx.getComputedTextLength()+18);bg.setAttribute('width',w);bg.setAttribute('x',-w/2);}catch{bg.setAttribute('width',120);bg.setAttribute('x',-60);}
    const t0=performance.now(),q=(t,p0,p1,p2)=>(1-t)*(1-t)*p0+2*(1-t)*t*p1+t*t*p2;
    const step=now=>{const t=Math.min(1,(now-t0)/dur),k=t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2,x=q(k,a.x,mx,b.x),y=q(k,a.y,my,b.y);dot.setAttribute('cx',x);dot.setAttribute('cy',y);label.setAttribute('transform',`translate(${q(.5,a.x,mx,b.x)},${q(.5,a.y,my,b.y)-14})`);if(t<1)requestAnimationFrame(step);else{dot.remove();trail.classList.add('out');label.classList.add('out');setTimeout(()=>{trail.remove();label.remove();},quick?700:2400);
        for(const id of [e.to,e.kind==='conflict'?e.from:null]){if(!id)continue;const n=$('tc-nodes').querySelector(`[data-member="${CSS.escape(id)}"]`)||$('tc-pnodes')?.querySelector(`[data-pid="${CSS.escape(id)}"]`);if(n){n.classList.remove('tc-ev-hit');void n.getBBox?.();n.style.setProperty('--ev-color',color);n.classList.add('tc-ev-hit');setTimeout(()=>n.classList.remove('tc-ev-hit'),900);}}}};
    requestAnimationFrame(step);}
  function eventsTick(){const list=pstate().events||[],ws=data.workspaceId||'';if(!evSeen||evSeen.ws!==ws){evSeen={ws,ids:new Set(list.map(e=>e.id))};return;}const fresh=list.filter(e=>!evSeen.ids.has(e.id));for(const e of list)evSeen.ids.add(e.id);if(fresh.length)setTimeout(collabNotify,0);if(evReplay)return;fresh.slice(-8).forEach((e,i)=>setTimeout(()=>playEvent(e,fresh.length>3),i*260));}
  // ---------- 协作记录：显示在右侧「活动 › 协作」里，这里只提供数据、点播和回放 ----------
  const collabSubs=new Set(),collabNotify=()=>{for(const f of collabSubs){try{f();}catch{}}};
  function evText(e){const who=x=>x==='user'?'你':providersOf()[x]?.name||memberName(x);return `${who(e.from)} → ${who(e.to)}`;}
  function startReplay(){const list=(pstate().events||[]).slice(-200);stopReplay(true);if(!list.length)return;evReplay={list,i:0,timer:null};const tick=()=>{if(!evReplay)return;const e=evReplay.list[evReplay.i];if(!e){stopReplay();return;}playEvent(e,true);evReplay.i++;collabNotify();evReplay.timer=setTimeout(tick,700);};collabNotify();tick();}
  function stopReplay(quiet){if(evReplay?.timer)clearTimeout(evReplay.timer);const was=!!evReplay;evReplay=null;if(was&&!quiet)collabNotify();}
  window.__ocCanvas.collab={events:()=>(pstate().events||[]).slice(-200),label:k=>EV_LABELS[k]||k,color:k=>EV_COLORS[k]||'#888',who:e=>evText(e),time:iso=>shortTime(iso),
    play:e=>{playEvent(e);const id=e.to&&!providersOf()[e.to]&&e.to!=='user'?e.to:e.from;if(id&&onCanvas(id))window.__ocCanvas.selectMember(id);},
    toggleReplay:()=>evReplay?stopReplay():startReplay(),replaying:()=>evReplay?{i:evReplay.i,n:evReplay.list.length,id:evReplay.list[Math.max(0,evReplay.i-1)]?.id}:null,
    seek:i=>{if(evReplay)evReplay.i=Math.max(0,Math.min(evReplay.list.length-1,i));},subscribe:f=>{collabSubs.add(f);return ()=>collabSubs.delete(f);}};
  function drawPortsLayer(){drawGroups();drawProviders();drawFeeds();eventsTick();}
  const portsSig=()=>{const s=pstate();return [s.providers,s.feeds,Object.fromEntries(Object.entries(s.board||{}).map(([k,v])=>[k,v.length])),s.ports,(s.events||[]).at(-1)?.id||'',selectedFeed,team().groups||null,gSel,team().collapsed||null];};

  // ---------- 双击空白处 / 连线松在空白处：搜索成员并加到这里（ComfyUI 节点搜索） ----------
  var searchEl=null,search=null;
  function openSearch(cx,cy,pendingWire,atWorld){closeMenus();const at=atWorld||toWorld(cx,cy);search={at,wire:pendingWire,index:0,rows:[]};
    const box=el('div',null,'tc-search');box.setAttribute('role','dialog');box.setAttribute('aria-label','搜索成员');
    const input=el('input');input.type='search';input.className='tc-search-input';input.placeholder=pendingWire?'搜索成员，选中后加到这里并连上':'搜索成员，加到这里';input.setAttribute('aria-label','搜索成员');
    const list=el('div',null,'tc-search-list');list.setAttribute('role','listbox');box.append(input,list);
    box.addEventListener('pointerdown',e=>e.stopPropagation());box.addEventListener('dblclick',e=>e.stopPropagation());box.addEventListener('contextmenu',e=>e.stopPropagation());
    input.addEventListener('input',()=>{search.index=0;drawSearch();});
    input.addEventListener('keydown',e=>{if(e.isComposing)return;if(e.key==='ArrowDown'){e.preventDefault();search.index=Math.min(search.rows.length-1,search.index+1);drawSearch();}else if(e.key==='ArrowUp'){e.preventDefault();search.index=Math.max(0,search.index-1);drawSearch();}else if(e.key==='Enter'){e.preventDefault();search.rows[search.index]?.run();}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeMenus();}});
    document.body.append(box);searchEl=box;drawSearch();placePop(box,cx,cy);setTimeout(()=>input.focus(),0);}
  function drawSearch(){if(!searchEl||!search)return;const q=searchEl.querySelector('input').value.trim().toLowerCase(),list=searchEl.querySelector('.tc-search-list');list.replaceChildren();search.rows=[];
    const rest=members().filter(m=>!q||[m.name,roleName(m.roleId),shortModel(m)].some(s=>String(s).toLowerCase().includes(q)));rest.sort((x,y)=>onCanvas(x.id)-onCanvas(y.id));/* collab-employee: 已在画布上的成员也能再放一个（排在还没上画布的成员后面） */
    const add=(node,run)=>{const i=search.rows.length;node.classList.toggle('active',i===search.index);node.setAttribute('role','option');node.addEventListener('mousedown',e=>e.preventDefault());node.addEventListener('mouseenter',()=>{search.index=i;for(const [k,r] of search.rows.entries())r.node.classList.toggle('active',k===i);});node.onclick=run;list.append(node);search.rows.push({node,run});};
    for(const m of rest){const row=el('div',null,'tc-search-item');const t=el('span',null,'tc-addpop-text');t.append(el('span',m.name,'tc-addpop-name'),el('span',roleName(m.roleId)+' · '+shortModel(m)+(onCanvas(m.id)?' · 已在画布，再放一个':''),'tc-addpop-sub'));row.append(avatar(m.id,true),t);add(row,()=>placeFromSearch(m.id));}
    if(!rest.length)list.append(el('div',members().length?'没有匹配的成员':'还没有成员','tc-search-empty'));
    const n=el('div','＋ 新建成员…','tc-search-item tc-search-new');add(n,()=>{closeMenus();editMember(null,true);});
    if(search.index>=search.rows.length)search.index=Math.max(0,search.rows.length-1);search.rows[search.index]?.node.classList.add('active');search.rows[search.index]?.node.scrollIntoView({block:'nearest'});}
  // 双击空白处：仿 ComfyUI 的节点搜索框。成员和节点在同一个列表里，右边标分类，停在哪一项就预览哪一项
  function openAddPop(cx,cy,atWorld){closeMenus();const at=atWorld||toWorld(cx,cy);search={at,wire:null,index:0,rows:[],cat:'all'};
    const box=el('div',null,'tc-search tc-nsearch');box.setAttribute('role','dialog');box.setAttribute('aria-label','添加成员或节点');
    for(const t of ['pointerdown','dblclick','contextmenu','wheel'])box.addEventListener(t,e=>e.stopPropagation());
    const input=el('input');input.type='search';input.className='tc-search-input tc-nsearch-input';input.placeholder='搜索成员或节点…';input.setAttribute('aria-label','搜索成员或节点');
    const tabs=el('div',null,'tc-nsearch-tabs');tabs.setAttribute('role','tablist');
    for(const [k,t] of [['all','全部'],['member','成员'],['node','节点']]){const b=el('button',t,'tc-nsearch-tab');b.type='button';b.dataset.cat=k;b.setAttribute('role','tab');b.addEventListener('mousedown',e=>e.preventDefault());b.onclick=()=>{search.cat=k;search.index=0;drawAddPop();input.focus();};tabs.append(b);}
    const bodyEl=el('div',null,'tc-nsearch-body'),list=el('div',null,'tc-search-list tc-nsearch-list');list.setAttribute('role','listbox');const prev=el('div',null,'tc-nsearch-preview');bodyEl.append(list,prev);
    const foot=el('div','↑↓ 选择　Enter 添加　Tab 切换分类　Esc 关闭','tc-nsearch-foot');
    box.append(input,tabs,bodyEl,foot);
    input.addEventListener('input',()=>{search.index=0;drawAddPop();});
    input.addEventListener('keydown',e=>{if(e.isComposing)return;const n=search.rows.length;
      if(e.key==='ArrowDown'){e.preventDefault();search.index=n?(search.index+1)%n:0;drawAddPop(true);}
      else if(e.key==='ArrowUp'){e.preventDefault();search.index=n?(search.index-1+n)%n:0;drawAddPop(true);}

      else if(e.key==='Enter'){e.preventDefault();search.rows[search.index]?.run();}
      else if(e.key==='Tab'){e.preventDefault();const c=['all','member','node'];search.cat=c[(c.indexOf(search.cat)+(e.shiftKey?2:1))%3];search.index=0;drawAddPop();}
      else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeMenus();}});
    document.body.append(box);searchEl=box;drawAddPop();placePop(box,cx,cy);setTimeout(()=>input.focus(),0);}
  function addPopEntries(){const ports=pcat().ports||{},out=[];
    for(const m of members())out.push({kind:'member',key:m.id,name:m.name,sub:roleName(m.roleId)+' · '+shortModel(m),tag:'成员',on:onCanvas(m.id),m,run:()=>placeFromSearch(m.id)});
    for(const [type,p] of addableProviderEntries()){const st=!p.port||p.standalone,port=p.port?(ports[p.port]||{}):{},dw=type==='note'?NOTE_DEFAULT_W:PW,dh=type==='note'?NOTE_DEFAULT_H:PH;out.push({kind:'node',key:type,name:p.label,sub:st?'画布自由便签 · 支持调色与缩放，不参与连线':'拖线连给多位成员共用「'+(port.label||p.port)+'」',hint:p.hint||(st?'备注 笔记 便签 note sticky':(port.hint||'')),color:st?NOTE_COLORS[0][1]:(PORT_COLORS[p.port]||'#888'),portLabel:st?'便签':(port.label||p.port),standalone:st,tag:st?'便签':'协作节点',run:()=>{const s=search;closeMenus();if(s)addProvider(type,{x:Math.round(s.at.x-dw/2),y:Math.round(s.at.y-dh/2)});}});}
    return out;}
  function markText(text,q){const span=el('span',null,'tc-nsearch-name');const s=String(text),i=q?s.toLowerCase().indexOf(q):-1;if(i<0){span.textContent=s;return span;}span.append(document.createTextNode(s.slice(0,i)),el('mark',s.slice(i,i+q.length)),document.createTextNode(s.slice(i+q.length)));return span;}
  function drawAddPop(keepScroll){if(!searchEl||!search||!searchEl.classList.contains('tc-nsearch'))return;const q=searchEl.querySelector('input').value.trim().toLowerCase(),list=searchEl.querySelector('.tc-nsearch-list'),prev=searchEl.querySelector('.tc-nsearch-preview');
    for(const b of searchEl.querySelectorAll('.tc-nsearch-tab'))b.setAttribute('aria-selected',String(b.dataset.cat===search.cat));
    const score=x=>{if(!q)return 0;const n=x.name.toLowerCase();if(n.startsWith(q))return 0;if(n.includes(q))return 1;if([x.sub,x.tag,x.hint].some(s=>String(s||'').toLowerCase().includes(q)))return 2;return -1;};
    let rows=addPopEntries().filter(x=>search.cat==='all'||x.kind===search.cat).map(x=>({x,s:score(x)})).filter(r=>r.s>=0);
    rows.sort((a,b)=>a.s-b.s||(a.x.kind===b.x.kind?0:a.x.kind==='member'?-1:1)||(a.x.on?1:0)-(b.x.on?1:0));
    list.replaceChildren();search.rows=[];let lastKind=null;
    for(const {x} of rows){if(!q&&search.cat==='all'&&x.kind!==lastKind){list.append(el('div',x.kind==='member'?'成员':'节点','tc-nsearch-group'));lastKind=x.kind;}
      const i=search.rows.length,row=el('div',null,'tc-search-item tc-nsearch-item');row.dataset.kind=x.kind;row.setAttribute('role','option');
      const icon=x.kind==='member'?avatar(x.m.id,true):el('span',null,'tc-nsearch-dot');if(x.kind==='node')icon.style.background=x.color;
      const t=el('span',null,'tc-nsearch-text');t.append(markText(x.name,q),el('span',x.sub+(x.on?' · 已在画布，再放一个':''),'tc-nsearch-sub'));
      const tag=el('span',x.kind==='node'?x.portLabel:x.tag,'tc-nsearch-tag');if(x.kind==='node')tag.style.setProperty('--tag',x.color);
      row.append(icon,t,tag);row.addEventListener('mousedown',e=>e.preventDefault());row.addEventListener('mouseenter',()=>{search.index=i;markActive();});row.onclick=()=>x.run();list.append(row);search.rows.push({node:row,run:x.run,x});}
    if(!rows.length)list.append(el('div',q?'没有匹配「'+q+'」的成员或节点':'这里还没有可添加的内容','tc-search-empty'));
    if(search.cat!=='node'){const n=el('div','＋ 新建成员…','tc-search-item tc-search-new tc-nsearch-item');n.dataset.kind='new';const i=search.rows.length,run=()=>{closeMenus();editMember(null,true);};n.addEventListener('mousedown',e=>e.preventDefault());n.addEventListener('mouseenter',()=>{search.index=i;markActive();});n.onclick=run;list.append(n);search.rows.push({node:n,run,x:{kind:'new'}});}
    if(search.index>=search.rows.length)search.index=Math.max(0,search.rows.length-1);
    function markActive(){for(const [k,r] of search.rows.entries())r.node.classList.toggle('active',k===search.index);const r=search.rows[search.index];if(r){r.node.scrollIntoView({block:'nearest'});drawPreview(prev,r.x);}else prev.replaceChildren();}
    markActive();if(!keepScroll&&!search.index)list.scrollTop=0;}
  function drawPreview(prev,x){prev.replaceChildren();if(!x)return;const card=el('div',null,'tc-nprev-card');
    if(x.kind==='member'){const h=el('div',null,'tc-nprev-head');h.append(avatar(x.m.id,true),el('span',x.m.name,'tc-nprev-title'));card.append(h);
      const kv=(k,v)=>{const r=el('div',null,'tc-nprev-row');r.append(el('span',k),el('b',v));card.append(r);};kv('岗位',roleName(x.m.roleId));kv('模型',shortModel(x.m));
      const ports=el('div',null,'tc-nprev-ports');ports.append(el('span','● 上级　● 协作','tc-nprev-in'),el('span','下级 ●　协作 ●','tc-nprev-out'));card.append(ports);
      prev.append(card,el('div',x.on?'已经在画布上了，会再放一个同一位成员的节点。':'放到双击的位置。','tc-nprev-note'));}
    else if(x.kind==='node'){const h=el('div',null,'tc-nprev-head tc-nprev-nodehead');h.style.setProperty('--tag',x.color);h.append(el('span',x.name,'tc-nprev-title'));card.append(h);
      if(x.standalone){const r=el('div',null,'tc-nprev-row');r.append(el('span','类型'),el('b','画布自由便签'));card.append(r);if(x.hint)card.append(el('div',x.hint,'tc-nprev-hint'));
        prev.append(card,el('div','在画布任意位置写下备注、思路或待办，支持切换 8 种颜色、折叠与右下角拖拽缩放，不参与连线。','tc-nprev-note'));}
      else{const r=el('div',null,'tc-nprev-row');r.append(el('span','用途'),el('b','连给成员共享「'+x.portLabel+'」'));card.append(r);if(x.hint)card.append(el('div',x.hint,'tc-nprev-hint'));
        const o=el('div',null,'tc-nprev-ports');o.append(el('span','','tc-nprev-in'),el('span','输出 ●','tc-nprev-out'));card.append(o);
        prev.append(card,el('div','从节点右侧圆点拖到任意成员身上即可共享，支持同时连给多位成员。','tc-nprev-note'));}}
    else prev.append(el('div','新建一位成员，建好后放到双击的位置。','tc-nprev-note'));}
  async function placeFromSearch(id){const s=search;closeMenus();if(!s)return;const w=s.wire,at=s.at;
    // 新节点的对应输入/输出槽对准松手的位置
    let p={x:at.x-NODE_W/2,y:at.y-TITLE_H/2};
    if(w){if(w.type==='manage')p={x:at.x,y:at.y-SLOT1};else if(w.type==='manage-up')p={x:at.x-NODE_W,y:at.y-SLOT1};else p=w.side==='right'?{x:at.x,y:at.y-SLOT2}:{x:at.x-NODE_W,y:at.y-SLOT2};}
    const key=await addToCanvas(id,p);if(!key||!w)return;
    const ok=w.type==='manage'?await addEdgeRec(w.id,key,'manage'):w.type==='manage-up'?await addEdgeRec(key,w.id,'manage'):await addEdgeRec(w.id,key,'peer');
    if(ok)mergeLast(2,'添加并连线');drawCanvas();updateHint();}
  canvasEl.addEventListener('dblclick',event=>{if(page!=='canvas'||(standalone&&!isGroupCh(channel))||event.target.closest('.tc-node,.tc-pnode,.tc-edge-hit,.tc-edge-dot,.tc-reroute,.tc-wedit'))return;event.preventDefault();const g=groupAt(toWorld(event.clientX,event.clientY));if(g){selectGroupNodes(g);return;}openAddPop(event.clientX,event.clientY);});
  document.addEventListener('pointerdown',event=>{if((menuEl&&!menuEl.contains(event.target))||(searchEl&&!searchEl.contains(event.target)))closeMenus();},true);
  window.addEventListener('blur',()=>{if(menuEl){menuEl.remove();menuEl=null;}});

  // ---------- 小地图 ----------
  var MINI_W=180,MINI_H=116,miniMap=null,miniFrozen=null;
  function renderMini(){const svgEl=$('tc-mini');if(!svgEl||page!=='canvas')return;const pos=positions(canvasNodes()),r=getCanvasRect(),vw={x:-view.x/view.k,y:-view.y/view.k,w:(r.width||800)/view.k,h:(r.height||500)/view.k};
    const items=Object.entries(pos),extra=aiRects();$('tc-minimap').hidden=!items.length&&!extra.length;if(!items.length&&!extra.length)return;
    const all=[...items.map(([,p])=>({x:p.x,y:p.y,w:NODE_W,h:p.h})),...extra];
    let x1=Math.min(vw.x,...all.map(p=>p.x)),y1=Math.min(vw.y,...all.map(p=>p.y)),x2=Math.max(vw.x+vw.w,...all.map(p=>p.x+p.w)),y2=Math.max(vw.y+vw.h,...all.map(p=>p.y+p.h));
    const pad=40;x1-=pad;y1-=pad;x2+=pad;y2+=pad;const k=Math.min(MINI_W/(x2-x1),MINI_H/(y2-y1)),ox=(MINI_W-(x2-x1)*k)/2,oy=(MINI_H-(y2-y1)*k)/2;miniMap={x1,y1,k,ox,oy};
    const g=$('tc-mini-nodes'),existing=g.children;let ri=0;const acq=()=>{if(ri<existing.length)return existing[ri++];const created=svg('rect',{rx:1.5});g.append(created);ri++;return created;};
    for(const [id,p] of items){const n=acq();n.setAttribute('x',ox+(p.x-x1)*k);n.setAttribute('y',oy+(p.y-y1)*k);n.setAttribute('width',Math.max(2,NODE_W*k));n.setAttribute('height',Math.max(2,p.h*k));n.setAttribute('class','tc-mini-node'+(selection.has(id)?' selected':''));n.style.fill=colorOf(id);}
    for(const r2 of extra){const n=acq();n.setAttribute('x',ox+(r2.x-x1)*k);n.setAttribute('y',oy+(r2.y-y1)*k);n.setAttribute('width',Math.max(2,r2.w*k));n.setAttribute('height',Math.max(2,r2.h*k));n.setAttribute('class','tc-mini-ai'+(r2.kind?' '+r2.kind:''));n.style.fill=r2.color||'';}
    while(existing.length>ri)existing[existing.length-1].remove();
    const v=$('tc-mini-view');v.setAttribute('x',ox+(vw.x-x1)*k);v.setAttribute('y',oy+(vw.y-y1)*k);v.setAttribute('width',vw.w*k);v.setAttribute('height',vw.h*k);}
  function miniGo(event,fast=false){const M=miniFrozen||miniMap;if(!M)return;const b=$('tc-mini').getBoundingClientRect(),wx=M.x1+(event.clientX-b.left-M.ox)/M.k,wy=M.y1+(event.clientY-b.top-M.oy)/M.k,r=getCanvasRect();view.x=r.width/2-wx*view.k;view.y=r.height/2-wy*view.k;applyView(fast);saveView();}
  {const mm=$('tc-minimap');if(mm){let on=false,mmRaf=0,mmEv=null;mm.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();on=true;mm.setPointerCapture(e.pointerId);miniFrozen=miniMap;miniGo(e,true);});mm.addEventListener('pointermove',e=>{if(!on)return;mmEv={clientX:e.clientX,clientY:e.clientY};if(!mmRaf)mmRaf=requestAnimationFrame(()=>{mmRaf=0;const pev=mmEv;mmEv=null;if(on&&pev)miniGo(pev,true);});});const off=()=>{if(mmRaf){cancelAnimationFrame(mmRaf);mmRaf=0;}if(on&&mmEv)miniGo(mmEv,false);mmEv=null;on=false;miniFrozen=null;renderMini();};mm.addEventListener('pointerup',off);mm.addEventListener('pointercancel',off);mm.addEventListener('wheel',e=>{e.preventDefault();e.stopPropagation();},{passive:false});}}

  // ---------- 主 Chat 同款子代理配置模型与下拉菜单（成员详情 & 协作会话栏共用） ----------
  const SUB_DEPTH_CHOICES=[1,2,3,4,5],SUB_MAX_CHOICES=[1,2,3,4,5,6,8,10,16];
  const SUB_MODE_SET=new Set(['follow','custom_only','custom_and_follow','auto']);
  const SUB_MODE_LABELS={follow:'跟随',custom_only:'仅自定义',custom_and_follow:'自定义和跟随',auto:'自选'};
  let subProfilesCache=[];
  function normalizeSubOptsFront(raw,fallbackEnabled=true){
    const obj=raw&&typeof raw==='object'?raw:{};
    const modeKey=SUB_MODE_SET.has(obj.modelMode)?obj.modelMode:(!obj.modelMode&&!obj.model?.id&&obj.allowModelChoice===true?'auto':'');
    const fixed=!modeKey&&obj.model?.id;
    const modelConfig=fixed&&obj.modelConfig&&typeof obj.modelConfig==='object'&&!Array.isArray(obj.modelConfig)?{...obj.modelConfig}:{};
    const modelConfigSummary=fixed&&typeof obj.modelConfigSummary==='string'?obj.modelConfigSummary.trim():'';
    return {
      enabled:typeof obj.enabled==='boolean'?obj.enabled:fallbackEnabled,
      maxDepth:Number.isSafeInteger(obj.maxDepth)&&obj.maxDepth>=1?Math.min(16,obj.maxDepth):1,
      maxActive:Number.isSafeInteger(obj.maxActive)&&obj.maxActive>=0?Math.min(64,obj.maxActive):0,
      modelMode:modeKey||(fixed?'fixed':'follow'),
      model:fixed?{vendor:String(obj.model.vendor||'allde'),id:String(obj.model.id),name:String(obj.model.name||obj.model.id)}:null,
      modelConfig,
      modelConfigSummary,
      toolRoutes:obj.toolRoutes&&typeof obj.toolRoutes==='object'&&!Array.isArray(obj.toolRoutes)?{...obj.toolRoutes}:{},
      profileEnabled:obj.profileEnabled&&typeof obj.profileEnabled==='object'&&!Array.isArray(obj.profileEnabled)?{...obj.profileEnabled}:{},
      allowedModels:Array.isArray(obj.allowedModels)?obj.allowedModels:[]
    };
  }
  const subProfileOn=(p,overrides)=>overrides&&Object.prototype.hasOwnProperty.call(overrides,p.id)?!!overrides[p.id]:p.enabled!==false;
  const subDepthLabel=n=>n===1?'1（仅允许主 Agent 创建子代理）':String(n);
  function subSelectionLabel(o){
    if(o.modelMode==='fixed'&&o.model){const hit=findModel(o.model);return hit?(hit.name||hit.id):(o.model.name||o.model.id)+'（当前不可用）';}
    return SUB_MODE_LABELS[o.modelMode]||'跟随';
  }
  function subTooltipText(o,who='Agent'){
    return o.enabled?[
      `子代理：允许${who}使用子代理`,
      `最大递归深度：${subDepthLabel(o.maxDepth)}`,
      `同时运行上限：${o.maxActive?o.maxActive+' 个':'不限'}`,
      `子代理模型：${subSelectionLabel(o)}${o.model&&o.modelConfigSummary?' · '+o.modelConfigSummary:''}`
    ].join('\n'):`子代理：已关闭（不向${who}提供子代理工具）`;
  }
  function subHintSummary(o){
    if(!o.enabled)return '';
    const parts=[];
    if(o.modelMode!=='follow')parts.push(subSelectionLabel(o));
    if(o.maxDepth>1)parts.push('深度 '+o.maxDepth);
    if(o.maxActive>0)parts.push('上限 '+o.maxActive);
    return parts.join(' · ');
  }
  function askNumberModal({title,desc,value,min=0,max=64,emptyValue=0}){
    return new Promise(resolve=>{
      const host=$('tc-tools-modal');if(!host){resolve(undefined);return;}
      host.hidden=false;host.replaceChildren();
      const card=el('div',null,'tc-modal-card tc-num-modal');
      const head=el('div',null,'tc-modal-head');head.append(el('strong',title));
      const dEl=el('div',desc,'tc-num-modal-desc');
      const inp=el('input');inp.type='number';inp.min=String(min);inp.max=String(max);inp.value=value===0||value==null?'':String(value);inp.placeholder=emptyValue===0?'留空或 0 表示不限':String(emptyValue);
      const err=el('div','','tc-morepanel-err');
      const acts=el('div',null,'tc-num-modal-acts'),cancel=el('button','取消','tc-ghost'),ok=el('button','确定','tc-primary');cancel.type='button';ok.type='button';
      acts.append(cancel,ok);card.append(head,dEl,inp,err,acts);host.append(card);
      const finish=v=>{host.hidden=true;host.replaceChildren();host.onclick=null;resolve(v);};
      const submit=()=>{const raw=inp.value.trim();if(!raw){finish(emptyValue);return;}const n=Number(raw);if(!Number.isSafeInteger(n)||n<min||n>max){err.textContent=`请输入 ${min}–${max} 之间的整数`;return;}finish(n);};
      cancel.onclick=()=>finish(undefined);ok.onclick=submit;
      host.onclick=e=>{if(e.target===host)finish(undefined);};
      inp.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();submit();}else if(e.key==='Escape'){e.preventDefault();finish(undefined);}};
      setTimeout(()=>{inp.focus();inp.select();},0);
    });
  }
  async function openSubagentMenu(anchor,{scopeLabel,getOptions,setOptions}){
    let profiles=subProfilesCache;
    try{const r=await api('teamMoreCmd',{cmd:'listSubagentProfiles'});if(Array.isArray(r?.profiles)){profiles=r.profiles;subProfilesCache=profiles;}}catch{}
    if(!anchor?.isConnected)return;
    const initOpts=getOptions();
    let hasFixedCfg=false;
    if(initOpts.modelMode==='fixed'&&initOpts.model?.vendor&&initOpts.model?.id){
      try{const info=await modelConfigAt(null,initOpts.model,initOpts.modelConfig,'inspect');hasFixedCfg=!!info?.visible;if(hasFixedCfg&&!initOpts.modelConfigSummary&&info.summary)setOptions({modelConfigSummary:String(info.summary)});}catch{}
    }
    if(!anchor.isConnected)return;
    const buildItems=()=>{
      const o=getOptions();
      const depthItems=SUB_DEPTH_CHOICES.map(n=>({label:subDepthLabel(n),title:'限制 Agent 创建子代理的递归层级。',checked:o.maxDepth===n,run:()=>setOptions({maxDepth:n})}));
      if(!SUB_DEPTH_CHOICES.includes(o.maxDepth))depthItems.push({label:String(o.maxDepth),checked:true,run:()=>{}});
      depthItems.push('-',{label:'自定义…',run:async()=>{const n=await askNumberModal({title:'最大递归深度',desc:'限制 Agent 创建子代理的递归层级（1 = 仅主 Agent 创建；留空恢复 1）。',value:getOptions().maxDepth,min:1,max:16,emptyValue:1});if(n!==undefined)setOptions({maxDepth:n||1});}});
      const maxItems=[{label:'不限',title:'同一主 Agent 下同时存活的子代理总数不设上限。',checked:!o.maxActive,run:()=>setOptions({maxActive:0})},...SUB_MAX_CHOICES.map(n=>({label:`${n} 个`,title:'同一主 Agent 下所有递归层级同时存活的子代理总数。',checked:o.maxActive===n,run:()=>setOptions({maxActive:n})}))];
      if(o.maxActive&&!SUB_MAX_CHOICES.includes(o.maxActive))maxItems.push({label:`${o.maxActive} 个`,checked:true,run:()=>{}});
      maxItems.push('-',{label:'自定义…',run:async()=>{const n=await askNumberModal({title:'同时运行上限',desc:'同一主 Agent 下同时存活的子代理总数；留空或填 0 表示不限。',value:getOptions().maxActive,min:0,max:64,emptyValue:0});if(n!==undefined)setOptions({maxActive:n});}});
      const modelLabel=subSelectionLabel(o);
      const modelRow={label:'子代理模型',hint:modelLabel,title:`${modelLabel}\n跟随 / 仅自定义 / 自定义和跟随 / 自选（含全部可用模型），或直接指定某一个模型`,run:async()=>{
        const cur=getOptions();
        const hasAgents=profiles.some(p=>p.kind==='agent'&&subProfileOn(p,cur.profileEnabled));
        try{
          const picked=await pickModelAt(anchor,{current:cur.model||undefined,title:'子代理模型',extras:[
            {key:'follow',label:'跟随',badge:'当前模型',description:'仅使用通用子代理，模型跟随当前发起任务的模型'},
            {key:'custom_only',label:'仅自定义',badge:hasAgents?'仅限已配置':'暂无配置',description:'仅允许调用「子代理」窗口中已启用的自定义子代理，按各自配置的模型运行'},
            {key:'custom_and_follow',label:'自定义和跟随',badge:hasAgents?'自定义 + 跟随':'跟随当前',description:'既可调用自定义子代理（用其配置的模型），也可创建跟随当前模型的通用子代理'},
            {key:'auto',label:'自选',badge:'全部模型可选',description:'包含自定义子代理与跟随子代理，并允许主模型从所有可用模型中自选子代理模型'}
          ],extraSelected:cur.model?undefined:cur.modelMode});
          if(!picked||!anchor.isConnected)return;
          if(SUB_MODE_SET.has(picked.extra)){setOptions({modelMode:picked.extra,model:null,modelConfig:{},modelConfigSummary:''});}
          else if(picked.vendor&&picked.id){
            const ref={vendor:picked.vendor,id:picked.id,name:findModel(picked)?.name||picked.name||picked.id};
            const prev=cur.model,same=prev&&prev.vendor===ref.vendor&&prev.id===ref.id;
            let nextCfg=same?cur.modelConfig:{},nextSum=same?cur.modelConfigSummary:'';
            try{const info=await modelConfigAt(null,ref,nextCfg,'inspect');if(info?.visible){nextCfg=info.config||{};nextSum=String(info.summary||info.label||'');}}catch{}
            setOptions({modelMode:'fixed',model:ref,modelConfig:nextCfg,modelConfigSummary:nextSum});
          }
        }catch(err){notice(String(err?.message||err),true);}
      }};
      const modelCfgRow=o.modelMode==='fixed'&&o.model&&hasFixedCfg?{label:'子代理模型配置',hint:o.modelConfigSummary||'默认',title:'与对话输入栏相同：设置该子代理模型的思考强度与额外配置',run:async()=>{
        const cur=getOptions();if(!cur.model)return;
        try{const info=await modelConfigAt(anchor,cur.model,cur.modelConfig,'pick');if(info&&typeof info==='object')setOptions({modelConfig:info.config||{},modelConfigSummary:info.visible?String(info.summary||info.label||''):''});}catch(err){notice(String(err?.message||err),true);}
      }}:null;
      const toolGroups=new Map();
      for(const p of profiles){if(p.kind!=='tool'||!p.toolKey||!subProfileOn(p,o.profileEnabled))continue;if(!toolGroups.has(p.toolKey))toolGroups.set(p.toolKey,[]);toolGroups.get(p.toolKey).push(p);}
      const toolRows=[];
      for(const [tKey,list] of toolGroups){
        const route=o.toolRoutes[tKey];
        const sel=list.find(p=>route===`profile:${p.id}`||(route?.vendor&&p.model?.vendor===route.vendor&&p.model?.id===route.id))||list[0];
        const selKey=route==='none'?'none':`profile:${sel.id}`;
        const tName=sel.displayName||sel.name;
        const label=sel.toolKind==='custom'?tName:(sel.toolLabel||tName);
        const hint=route==='none'?'无':(sel.toolKind==='custom'?'已选用':tName);
        toolRows.push({label,hint,title:route==='none'?`${label}：使用当前模型自身的能力`:[`工具：${tName}`,`模型：${sel.modelName||'跟随对话'}`,sel.description].filter(Boolean).join('\n'),sub:[
          ...list.map(p=>({label:p.displayName||p.name,hint:p.modelName||'跟随对话',checked:selKey===`profile:${p.id}`,run:()=>setOptions({toolRoutes:{...getOptions().toolRoutes,[tKey]:`profile:${p.id}`}})})),
          '-',
          {label:'无（使用当前模型自身能力）',checked:selKey==='none',run:()=>setOptions({toolRoutes:{...getOptions().toolRoutes,[tKey]:'none'}})}
        ]});
      }
      const profileSub=profiles.length?profiles.map(p=>{
        const globalOn=p.enabled!==false;
        const kText=p.kind==='tool'?(p.toolLabel||'工具'):'子代理';
        return {label:`${p.displayName||p.name}（${kText}）`,switch:true,checked:subProfileOn(p,o.profileEnabled),title:[scopeLabel,`全局：${globalOn?'开启':'关闭'}`,p.description,`模型：${p.modelName||'跟随对话'}`].filter(Boolean).join('\n'),onToggle:(next,{parentHint})=>{
          const map={...getOptions().profileEnabled};if(next===globalOn)delete map[p.id];else map[p.id]=next;
          setOptions({profileEnabled:map});
          if(parentHint){const latest=getOptions();parentHint.textContent=`${profiles.filter(x=>subProfileOn(x,latest.profileEnabled)).length}/${profiles.length}`;}
        }};
      }):[];
      return [
        {label:scopeLabel,disabled:true},
        {label:'允许使用子代理',switch:true,checked:o.enabled,title:'关闭后不再向 Agent 提供创建子代理的工具（已配置的模型工具不受影响）',onToggle:next=>setOptions({enabled:next})},
        {label:'最大递归深度',hint:String(o.maxDepth),sub:depthItems},
        {label:'同时运行上限',hint:o.maxActive?`${o.maxActive} 个`:'不限',sub:maxItems},
        modelRow,
        ...(modelCfgRow?[modelCfgRow]:[]),
        '-',
        ...(toolRows.length?[{label:'模型工具',disabled:true},...toolRows,'-']:[]),
        ...(profileSub.length?[{label:'配置',hint:`${profiles.filter(x=>subProfileOn(x,o.profileEnabled)).length}/${profiles.length}`,sub:profileSub}]:[]),
        {label:'管理子代理…',run:()=>act('teamMoreCmd',{cmd:'manageSubagents'}).catch(()=>{})}
      ];
    };
    tcMenu(anchor,buildItems(),{above:false});
  }

  // ---------- 成员编辑（右侧常驻极简详情区） ----------
  let editorModelCfg={},editorModelCfgSummary='',editorCfgSeq=0;
  let editorSubOpts=normalizeSubOptsFront({},true);
  function fillRoles(value){const select=$('tc-role');select.replaceChildren();for(const r of data.roles||[])if(r.id!=='observer')select.append(option(r.id,r.name));select.append(option('__new','＋ 新建岗位…'));select.value=value&&[...select.options].some(o=>o.value===value)?value:(select.options[0]?.value||'__new');$('tc-new-role').hidden=select.value!=='__new';}
  function syncEditorModelCfg(ref){
    const btn=$('tc-model-cfg'),lbl=$('tc-model-cfg-label'),seq=++editorCfgSeq;
    if(!btn||!lbl)return;
    const duty=String(ref?.id||'').startsWith('oc-duty:');
    if(!ref||!ref.vendor||!ref.id||String(ref.vendor)==='allde-follow-chat'||duty){btn.hidden=true;return;}
    lbl.textContent=editorModelCfgSummary||(editorModelCfg.reasoningEffort?(EFFORT_LABEL[editorModelCfg.reasoningEffort]||editorModelCfg.reasoningEffort):'默认');
    modelConfigAt(null,ref,editorModelCfg,'inspect').then(info=>{
      if(seq!==editorCfgSeq||!btn.isConnected)return;
      if(!info?.visible){btn.hidden=true;return;}
      btn.hidden=false;
      if(info.config&&typeof info.config==='object')editorModelCfg={...info.config};
      const hasVal=Object.values(editorModelCfg).some(v=>v!==''&&v!=null);
      if(hasVal&&info.summary)editorModelCfgSummary=String(info.summary);
      lbl.textContent=String(info.summary||info.label||'默认');
      btn.title=info.ariaLabel?`${info.ariaLabel}（与 Chat 相同：点击设置思考强度与额外配置）`:'与 Chat 输入框一致：设置思考强度与额外配置';
    }).catch(()=>{btn.hidden=true;});
  }
  function fillModels(value,resetCfg=false){
    const prev=$('tc-model').value;
    $('tc-model').value=value||'';
    if(resetCfg&&(prev||'')!==(value||'')){editorModelCfg={};editorModelCfgSummary='';}
    const list=catalogModels();let ref=null;try{ref=value?JSON.parse(value):null;}catch{}
    const hit=ref?.vendor===FOLLOW_CHAT.vendor?FOLLOW_CHAT:findModel(ref);
    $('tc-model-label').textContent=hit?hit.name||hit.id:ref?'当前不可用：'+ref.id:list.length?'选择模型':'没有可用模型，请先配置供应商';
    $('tc-model-group').textContent=hit&&hit!==FOLLOW_CHAT?modelGroup(hit):'';
    $('tc-model-btn').classList.toggle('placeholder',!hit&&!ref);
    $('tc-model-btn').classList.toggle('is-missing',!!(ref&&!hit));
    const ho=$('tc-editor-handoff');if(ho){const dutyActive=String(ref?.id||'').startsWith('oc-duty:')&&list.some(x=>x.id===ref.id);ho.hidden=!dutyActive;ho.onclick=dutyActive?()=>dutyHandoff(ref):null;}
    syncEditorModelCfg(ref);
  }
  function openModelPop(){let cur=null;try{cur=$('tc-model').value?JSON.parse($('tc-model').value):null;}catch{}$('tc-model-btn').setAttribute('aria-expanded','true');pickModelAt($('tc-model-btn'),{current:cur||undefined,title:'成员模型'}).then(m=>{if(m&&m.vendor&&m.id)pickModel(modelValue(findModel(m)||m));}).catch(err=>notice(String(err?.message||err),true)).finally(()=>$('tc-model-btn').setAttribute('aria-expanded','false'));}
  function pickModel(v){fillModels(v,true);$('tc-model-btn').focus();}
  $('tc-model-btn').onclick=openModelPop;
  $('tc-model-cfg')?.addEventListener('click',async e=>{
    e.preventDefault();
    let ref=null;try{ref=$('tc-model').value?JSON.parse($('tc-model').value):null;}catch{}
    if(!ref||!ref.vendor||!ref.id||String(ref.vendor)==='allde-follow-chat'||String(ref.id||'').startsWith('oc-duty:'))return;
    try{
      const info=await modelConfigAt($('tc-model-cfg'),ref,editorModelCfg,'pick');
      if(!info)return;
      editorModelCfg=info.config&&typeof info.config==='object'?{...info.config}:{};
      const hasVal=Object.values(editorModelCfg).some(v=>v!==''&&v!=null);
      editorModelCfgSummary=hasVal?String(info.summary||info.label||''):'';
      if($('tc-model-cfg-label'))$('tc-model-cfg-label').textContent=String(info.summary||info.label||'默认');
    }catch(err){notice(String(err?.message||err),true);}
  });
  function paintEditorSubBtn(){
    const btn=$('tc-sub-btn'),lbl=$('tc-sub-label'),hintEl=$('tc-sub-hint');if(!btn||!lbl)return;
    lbl.textContent=editorSubOpts.enabled?'子代理':'子代理 关';
    btn.classList.toggle('is-off',!editorSubOpts.enabled);
    btn.title=subTooltipText(editorSubOpts,'该成员');
    btn.setAttribute('aria-label',lbl.textContent);
    if(hintEl){const h=subHintSummary(editorSubOpts);hintEl.hidden=!h;hintEl.textContent=h;}
  }
  $('tc-sub-btn')?.addEventListener('click',e=>{
    e.stopPropagation();
    const btn=$('tc-sub-btn');if(!btn)return;
    if(tcMenuRoot&&btn.classList.contains('open')){tcMenuClose();return;}
    openSubagentMenu(btn,{
      scopeLabel:'当前成员子代理设置',
      getOptions:()=>editorSubOpts,
      setOptions:patch=>{editorSubOpts=normalizeSubOptsFront({...editorSubOpts,...patch},editorSubOpts.enabled);paintEditorSubBtn();}
    });
  });
  function paintEditorPersona(val){
    const inp=$('tc-persona'),btn=$('tc-persona-btn'),lbl=$('tc-persona-label');if(!inp||!btn||!lbl)return;
    const lib=data?.personaLibrary||[];
    const clean=val==='__none__'?'__none__':lib.some(p=>p.id===val)?val:'';
    inp.value=clean;
    const name=clean==='__none__'?'无':clean?(lib.find(p=>p.id===clean)?.name||'已指定'):'跟随默认';
    lbl.textContent='人设：'+name;
    btn.classList.toggle('is-custom',!!clean);
    btn.title=clean==='__none__'?'成员独立人设：无（不叠加额外人设）':clean?`成员独立人设：${name}`:'成员人设：跟随协作默认人设';
  }
  $('tc-persona-btn')?.addEventListener('click',e=>{
    e.stopPropagation();
    const btn=$('tc-persona-btn');if(!btn)return;
    if(tcMenuRoot&&btn.classList.contains('open')){tcMenuClose();return;}
    const cur=$('tc-persona')?.value||'',lib=data?.personaLibrary||[];
    tcMenu(btn,[
      {label:'成员独立人设',disabled:true},
      '-',
      {label:'跟随协作默认',checked:!cur,run:()=>paintEditorPersona('')},
      {label:'无（不加人设）',checked:cur==='__none__',run:()=>paintEditorPersona('__none__')},
      ...lib.map(p=>({label:p.name,checked:cur===p.id,run:()=>paintEditorPersona(p.id)})),
      '-',
      {label:'管理人设…',run:()=>act('teamChatPersona',{channel,manage:true,id:cur==='__none__'?'':cur}).catch(()=>{})}
    ],{above:false});
  });
  function syncKind(){const kind=$('tc-kind').value,api=kind==='api';$('tc-model-row').hidden=!api;}
  function drawSubList(){const box=$('tc-sub-list');if(!box)return;box.replaceChildren();if(!editing){box.hidden=true;return;}const list=subsOf(editing.id);if(!list.length){box.hidden=true;return;}
    box.hidden=false;
    for(const s of list){const row=el('div',null,'tc-sub-row');row.append(el('span',s.name,'tc-sub-name'),el('span',subLabels[s.status]||s.status,'tc-pill'));const op=el('button','查看对话','tc-ghost');op.type='button';op.onclick=()=>openSub(s.id);row.append(op);const del=el('button','删除','tc-danger-link');del.type='button';del.onclick=()=>act('teamDeleteSubagent',{subId:s.id},del).catch(()=>{});row.append(del);box.append(row);}
    if(list.length>1){const all=el('button','清空全部子代理','tc-danger-link');all.type='button';all.onclick=()=>act('teamDeleteSubagent',{parentId:editing.id},all).catch(()=>{});box.append(all);}}
  function syncEditorHeader(){
    const member=editing,open=!$('tc-form').hidden;
    $('tc-editor')?.setAttribute('data-mobile-open',String(open));
    $('tc-editor-title').textContent=member?'编辑成员':'新建成员';
    const saveBtn=$('tc-save');if(saveBtn)saveBtn.textContent=member?'保存更改':'创建成员';
    const bdg=$('tc-editor-badge');
    if(bdg){
      if(member){const on=onCanvas(member.id),nn=nodeKeysOf(member.id).length;bdg.hidden=false;bdg.textContent=on?(nn>1?`已在画布 ×${nn}`:'已在画布'):'未上画布';bdg.className='tc-pill '+(on?'s-canvas':'tc-pill-off');}
      else{bdg.hidden=false;bdg.textContent='新建';bdg.className='tc-pill s-new';}
    }
    const bypassBanner=$('tc-bypass-banner');
    if(bypassBanner)bypassBanner.hidden=!(member&&member.enabled===false);
    const cvBtn=$('tc-editor-canvas');
    if(cvBtn){cvBtn.hidden=!member;if(member)cvBtn.textContent=onCanvas(member.id)?'移出画布':'加到画布';}
    $('tc-delete').hidden=!member;
    $('tc-dm').hidden=!member||member.kind!=='api';
  }
  function openEditor(member,opts={}){
    editorClosedByUser=false;editing=member||null;deleteArmed=false;placeAfterSave=false;
    $('tc-delete').textContent='删除成员';$('tc-delete').classList.remove('armed');
    $('tc-form').hidden=false;$('tc-editor-empty').hidden=true;
    $('tc-name').value=member?.name||'';
    fillRoles(member?.roleId);
    $('tc-kind').value=member?.kind||'api';
    editorModelCfg={...(member?.modelConfig||(member?.reasoningEffort?{reasoningEffort:member.reasoningEffort}:{}))};
    editorModelCfgSummary=typeof member?.modelConfigSummary==='string'?member.modelConfigSummary:'';
    fillModels(modelValue(member?.model),false);
    $('tc-role-name').value='';$('tc-role-duty').value='';
    const hasSaved=!!(member&&team().settings&&Object.prototype.hasOwnProperty.call(team().settings,member.id));
    const st=member?team().settings?.[member.id]||{}:{};
    const rawSub=st.subagentOptions||(hasSaved?{maxActive:Number.isSafeInteger(st.maxSubagents)&&st.maxSubagents>=0?st.maxSubagents:0}:(team().draft?.subagents||{}));
    const initSubEnabled=member?(hasSaved?st.allowSubagents===true:rawSub.enabled!==false):(rawSub.enabled!==false);
    editorSubOpts=normalizeSubOptsFront({...rawSub,enabled:initSubEnabled},initSubEnabled);
    paintEditorSubBtn();
    paintEditorPersona(member?.personaId||'');
    $('tc-prompt').value=[member?.goal,member?.backstory].map(s=>String(s||'').trim()).filter(Boolean).join('\n\n');
    $('tc-readonly').checked=isMemberReadOnly(member);
    syncKind();drawSubList();pendingAvatar=undefined;syncEditorAvatar();syncEditorHeader();
    const bodyEl=$('tc-form')?.querySelector('.tc-form-body');if(bodyEl)bodyEl.scrollTop=0;
    if(opts.focus!==false)setTimeout(()=>$('tc-name').focus(),0);
  }
  function closeEditor(byUser=true){if(byUser)editorClosedByUser=true;editing=null;deleteArmed=false;$('tc-delete').classList.remove('armed');$('tc-form').hidden=true;$('tc-editor-empty').hidden=false;$('tc-editor')?.setAttribute('data-mobile-open','false');if(page==='members')drawMembers();}
  function editMember(member,place){if(standalone){if(member?.id)openMorePanel(member.id);return;}if(member&&member.memberId)member=members().find(x=>x.id===member.memberId)||member;if(member?.temporary){notice('临时成员是正在连接的 MCP 对话，断开后自动消失，不能编辑或删除。');return;}showPage('members');openEditor(member);placeAfterSave=!member&&!!place;drawMembers();}
  $('tc-add').onclick=()=>{openEditor(null);drawMembers();};
  {const ea=$('tc-empty-add');if(ea)ea.onclick=()=>{openEditor(null);drawMembers();};}
  {const mb=$('tc-mobile-back');if(mb)mb.onclick=()=>closeEditor(true);}
  {const cf=$('tc-cancel-foot');if(cf)cf.onclick=()=>closeEditor(true);}
  {const ec=$('tc-editor-canvas');if(ec)ec.onclick=async()=>{if(!editing)return;if(onCanvas(editing.id))await removeFromCanvas(nodeKeysOf(editing.id));else await addToCanvas(editing.id);syncEditorHeader();};}
  {const br=$('tc-bypass-resume');if(br)br.onclick=async()=>{if(!editing)return;await saveMemberRec(editing.id,{enabled:true},'启用成员');syncEditorHeader();drawMembers();};}
  $('tc-form').addEventListener('keydown',ev=>{if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='s'){ev.preventDefault();$('tc-form').requestSubmit?.()||$('tc-save').click();}});
  document.addEventListener('pointerdown',event=>{if(!$('tc-presetpop').hidden&&!event.target.closest('#tc-preset-btn,#tc-presetpop'))closePresetPop();});$('tc-dm').onclick=()=>{if(!editing)return;const id=editing.id;closeEditor(false);openChat(dmFor(id));};$('tc-cancel').onclick=()=>closeEditor(true);
  document.addEventListener('keydown',event=>{if((event.key==='Delete'||event.key==='Backspace')&&isCanvasVisible()&&selection.size&&!linkMode&&!event.target.closest('input,textarea,select')){event.preventDefault();removeFromCanvas([...selection]);return;}
    if(event.key==='Escape'){if(closeMenus())return;if(!$('tc-presetpop').hidden){closePresetPop();return;}if(selection.size&&isCanvasVisible()){selection.clear();updateHint();drawCanvas();return;}if(page==='members'&&!$('tc-form').hidden)closeEditor(true);else if(linkMode)setLinkMode(linkMode);else if(selectedEdge){selectedEdge=null;updateHint();drawCanvas();}}});
  $('tc-role').onchange=()=>{$('tc-new-role').hidden=$('tc-role').value!=='__new';if(!$('tc-new-role').hidden)$('tc-role-name').focus();};
  $('tc-kind').onchange=syncKind;
  $('tc-form').addEventListener('submit',async event=>{event.preventDefault();const button=$('tc-save');button.disabled=true;try{
      let roleId=$('tc-role').value;
      if(roleId==='__new'){const name=$('tc-role-name').value.trim();if(!name)throw Error('请填写新岗位名称。');const base=(data.roles||[]).find(r=>r.id==='developer')||(data.roles||[]).find(r=>!r.readOnly&&r.id!=='observer');const role=await api('saveRole',{name,instructions:$('tc-role-duty').value.trim(),allowedTools:base?.allowedTools||['read_files','find_files','search_files'],readOnly:false});roleId=role.id;}
      const kind=$('tc-kind').value,model=kind==='api'&&$('tc-model').value?JSON.parse($('tc-model').value):null;if(kind==='api'&&!model)throw Error('请选择模型。');
      const ro=$('tc-readonly').checked;
      const tools=ro?['read','browser']:(editing&&!isMemberReadOnly(editing)?(editing.tools??null):null);
      const allowedPaths=ro?['.']:(editing?.allowedPaths?.length?editing.allowedPaths:['.']);
      const allowShell=ro?false:(editing?editing.allowShell===true:false);
      const mc=editorModelCfg&&typeof editorModelCfg==='object'?Object.fromEntries(Object.entries(editorModelCfg).filter(([k,v])=>k&&v!==''&&v!=null)):{};
      const hasMc=kind==='api'&&Object.keys(mc).length>0;
      const promptVal=$('tc-prompt').value.trim();
      const savedMember=await api('saveEmployee',{
        id:editing?.id,
        expected_version:editing?.version,
        name:$('tc-name').value.trim(),
        kind,
        roleId,
        model,
        allowedPaths,
        allowShell,
        canManage:false,
        enabled:editing?editing.enabled!==false:true,
        personaId:$('tc-persona').value||null,
        goal:null,
        backstory:promptVal||null,
        tools,
        writeScope:ro?null:(editing?.writeScope??null),
        confirm:ro?null:(editing?.confirm??null),
        reasoningEffort:null,
        temperature:null,
        maxOutputTokens:null,
        fallbackModel:editing?.fallbackModel??null,
        maxParallel:editing?.maxParallel??null,
        modelConfig:hasMc?mc:null,
        modelConfigSummary:hasMc?(editorModelCfgSummary||null):null
      });
      const memberId=savedMember?.id||editing?.id;const place=placeAfterSave&&!editing&&memberId;
      if(memberId){
        const cleanSub=normalizeSubOptsFront(editorSubOpts,editorSubOpts.enabled);
        await api('teamMemberSettings',{memberId,allowSubagents:kind==='api'&&cleanSub.enabled,maxSubagents:cleanSub.maxActive,subagentOptions:kind==='api'?cleanSub:undefined});
      }
      if(memberId&&!editing&&pendingAvatar){try{await api('teamMemberAvatar',{memberId,avatar:pendingAvatar});}catch(error){notice(error.message,true);}}pendingAvatar=undefined;
      notice('已保存');await api('refresh');
      if(place){closeEditor(false);await addToCanvas(memberId);showPage('canvas');}
      else{const refreshed=members().find(x=>x.id===memberId);if(refreshed&&window.innerWidth>780){openEditor(refreshed,{focus:false});drawMembers();}else closeEditor(false);}
    }catch(error){notice(error.message,true);}finally{button.disabled=false;}});
  $('tc-delete').onclick=async()=>{if(!editing)return;if(!deleteArmed){deleteArmed=true;$('tc-delete').textContent='再点一次确认删除';$('tc-delete').classList.add('armed');return;}try{await act('teamDeleteMember',{employeeId:editing.id},$('tc-delete'));notice('成员已删除');if(channel==='dm:'+editing.id||agents().some(a=>a.memberId===editing.id&&channel==='dm:'+a.id))channel='group';closeEditor(false);ensureMemberEditorDefault();drawMembers();}catch{deleteArmed=false;$('tc-delete').textContent='删除成员';$('tc-delete').classList.remove('armed');}};

  // ---------- collab-employee：成员头像（选图片 → 拖动/缩放选区域 → 存成 128px 小图；按成员存，画布节点、成员列表、聊天都用它） ----------
  var pendingAvatar; // 新成员还没保存时先记着，保存成员后再存
  function setAvatarLocal(id,url){if(!data?.team)return;const a={...(data.team.avatars||{})};if(url)a[id]=url;else delete a[id];data.team.avatars=a;lastChatKey='';lastConvKey='';drawCanvas();drawMembers();syncEditorAvatar();}
  async function putAvatar(id,url){const old=avatarUrl(id)||null;await act('teamMemberAvatar',{memberId:id,avatar:url});setAvatarLocal(id,url);return old;}
  async function saveAvatarRec(id,url){id=baseOf(id);try{const old=await putAvatar(id,url);record(url?'更换头像':'去掉头像',()=>putAvatar(id,old),()=>putAvatar(id,url));}catch{}}
  function pickAvatar(id){const input=$('tc-avatar-file');if(!input)return;input.dataset.target=id?baseOf(id):'';input.value='';input.click();}
  function syncEditorAvatar(){const box=$('tc-avatar-preview');if(!box)return;const url=editing?avatarUrl(editing.id):(pendingAvatar||'');box.classList.toggle('has-img',!!url);if(url){box.textContent='';box.style.background=`center / cover no-repeat url("${url}")`;}else{box.textContent=initial($('tc-name')?.value||editing?.name||'?');box.style.background=editing?colorOf(editing.id):'var(--oc-muted)';}const clr=$('tc-avatar-clear');if(clr){clr.hidden=!url;clr.textContent='恢复默认';}const pk=$('tc-avatar-pick');if(pk)pk.textContent=url?'更换图片…':'上传图片…';}
  function cropAvatar(file){return new Promise((resolve,reject)=>{const fr=new FileReader();fr.onerror=()=>reject(Error('读取图片失败。'));fr.onload=()=>{const img=new Image();img.onerror=()=>reject(Error('无法识别这张图片。'));img.onload=()=>resolve(openCrop(img));img.src=String(fr.result);};fr.readAsDataURL(file);});}
  function openCrop(img){return new Promise(resolve=>{
    const S=260,OUT=128,iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;if(!iw||!ih){resolve(null);return;}
    const base=S/Math.min(iw,ih);let z=1,ox=(S-iw*base)/2,oy=(S-ih*base)/2,dragAt=null;
    const wrap=el('div',null,'tc-crop');wrap.id='tc-crop';wrap.setAttribute('role','dialog');wrap.setAttribute('aria-modal','true');wrap.setAttribute('aria-label','裁剪头像');
    const card=el('div',null,'tc-crop-card');card.append(el('div','裁剪头像','tc-crop-title'),el('div','拖动图片选区域，滚轮或滑块缩放；圆圈里的部分就是头像','tc-crop-tip'));
    const stage=el('div',null,'tc-crop-stage');stage.style.width=stage.style.height=S+'px';const cv=document.createElement('canvas'),dpr=Math.max(1,Math.min(3,window.devicePixelRatio||1));cv.width=cv.height=Math.round(S*dpr);cv.style.width=cv.style.height=S+'px';stage.append(cv,el('div',null,'tc-crop-ring'));
    const zoom=el('input');zoom.type='range';zoom.min='1';zoom.max='4';zoom.step='0.01';zoom.value='1';zoom.className='tc-crop-zoom';zoom.setAttribute('aria-label','缩放');
    const row=el('div',null,'tc-crop-actions'),cancel=el('button','取消','tc-ghost'),ok=el('button','确定','tc-primary');cancel.type='button';ok.type='button';row.append(cancel,ok);
    card.append(stage,zoom,row);wrap.append(card);const ctx=cv.getContext('2d');
    const clamp=()=>{const w=iw*base*z,h=ih*base*z;ox=Math.min(0,Math.max(S-w,ox));oy=Math.min(0,Math.max(S-h,oy));};
    const draw=()=>{clamp();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,S,S);ctx.imageSmoothingQuality='high';ctx.drawImage(img,ox,oy,iw*base*z,ih*base*z);wrap.dataset.crop=[Math.round(-ox/(base*z)),Math.round(-oy/(base*z)),Math.round(S/(base*z))].join(',');};
    const setZoom=(nz,cx=S/2,cy=S/2)=>{nz=Math.min(4,Math.max(1,nz));const k=nz/z;ox=cx-(cx-ox)*k;oy=cy-(cy-oy)*k;z=nz;zoom.value=String(z);draw();};
    let cropRaf=0;
    stage.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();dragAt={x:e.clientX,y:e.clientY,ox,oy};try{stage.setPointerCapture(e.pointerId);}catch{}});
    stage.addEventListener('pointermove',e=>{if(!dragAt)return;ox=dragAt.ox+e.clientX-dragAt.x;oy=dragAt.oy+e.clientY-dragAt.y;if(!cropRaf)cropRaf=requestAnimationFrame(()=>{cropRaf=0;draw();});});
    const up=()=>{if(cropRaf){cancelAnimationFrame(cropRaf);cropRaf=0;draw();}dragAt=null;};stage.addEventListener('pointerup',up);stage.addEventListener('pointercancel',up);
    stage.addEventListener('wheel',e=>{e.preventDefault();const r=stage.getBoundingClientRect();setZoom(z*Math.exp(-e.deltaY*0.0015),e.clientX-r.left,e.clientY-r.top);},{passive:false});
    zoom.addEventListener('input',()=>setZoom(Number(zoom.value)));
    const result=()=>{const out=document.createElement('canvas');out.width=out.height=OUT;const o=out.getContext('2d'),sc=base*z;o.imageSmoothingQuality='high';o.drawImage(img,-ox/sc,-oy/sc,S/sc,S/sc,0,0,OUT,OUT);let u=out.toDataURL('image/webp',0.9);if(!/^data:image\/webp;base64,/.test(u))u=out.toDataURL('image/png');return u;};
    const done=v=>{wrap.remove();document.removeEventListener('keydown',keys,true);resolve(v);};
    const keys=e=>{if(!wrap.isConnected)return;e.stopPropagation();if(e.isComposing)return;if(e.key==='Escape'){e.preventDefault();done(null);}else if(e.key==='Enter'){e.preventDefault();done(result());}else if(e.key==='+'||e.key==='='){e.preventDefault();setZoom(z*1.1);}else if(e.key==='-'){e.preventDefault();setZoom(z/1.1);}else if(e.key.startsWith('Arrow')){e.preventDefault();const d=e.shiftKey?10:2;if(e.key==='ArrowLeft')ox-=d;if(e.key==='ArrowRight')ox+=d;if(e.key==='ArrowUp')oy-=d;if(e.key==='ArrowDown')oy+=d;draw();}};
    cancel.onclick=()=>done(null);ok.onclick=()=>done(result());
    wrap.addEventListener('pointerdown',e=>{e.stopPropagation();if(e.target===wrap)done(null);});
    for(const t of ['mousedown','click','dblclick','contextmenu','keyup'])wrap.addEventListener(t,e=>e.stopPropagation());
    // 键盘在捕获阶段拦下：画布的 Delete / . / 空格 / Ctrl+Z 不会在裁剪时触发
    document.addEventListener('keydown',keys,true);
    document.body.append(wrap);draw();ok.focus();});}
  {const file=$('tc-avatar-file');if(file)file.addEventListener('change',async e=>{const f=e.target.files?.[0],target=e.target.dataset.target||'';e.target.value='';if(!f)return;if(!/^image\//.test(f.type||'')){notice('请选择图片文件（PNG / JPG / WebP / GIF）。',true);return;}if(f.size>20*1024*1024){notice('图片太大（超过 20MB）。',true);return;}let url;try{url=await cropAvatar(f);}catch(error){notice(error.message,true);return;}if(!url)return;if(target)await saveAvatarRec(target,url);else{pendingAvatar=url;syncEditorAvatar();}});
    const pk=$('tc-avatar-pick');if(pk)pk.onclick=()=>pickAvatar(editing?.id||'');const pv=$('tc-avatar-preview');if(pv){pv.onclick=()=>pickAvatar(editing?.id||'');pv.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pickAvatar(editing?.id||'');}};}
    const clr=$('tc-avatar-clear');if(clr)clr.onclick=()=>{if(editing)saveAvatarRec(editing.id,null);else{pendingAvatar=undefined;syncEditorAvatar();}};
    $('tc-name').addEventListener('input',()=>{if(!(editing?avatarUrl(editing.id):pendingAvatar))syncEditorAvatar();});}

  // ---------- 成员页 ----------
  function managerOf(id){return team().edges.filter(e=>e.type==='manage'&&e.to===id).map(e=>memberName(e.from));}
  function reportsOf(id){return team().edges.filter(e=>e.type==='manage'&&e.from===id).length;}
  function memberModelInfo(m){
    if(m.kind==='chat')return {text:'AllDe Chat',warn:false};
    if(m.kind==='mcp')return {text:m.temporary?'临时 · 外部 MCP':'外部 MCP',warn:false};
    if(!m.model)return {text:'未选模型',warn:true};
    const hit=m.model.vendor===FOLLOW_CHAT.vendor?FOLLOW_CHAT:findModel(m.model);
    if(hit)return {text:hit.name||hit.id,warn:false};
    const raw=String(m.model.name||m.model.id||'');
    return {text:'不可用 · '+raw,warn:true};
  }
  let lastMembersSig='';
  const enterMembers=makeEnter();
  function drawMembers(){
    if(!data||page!=='members')return;
    {const busy=data.team?.busy,sig=JSON.stringify([members().map(m=>[m.id,m.name,m.enabled,m.kind,m.temporary,m.roleId,m.model,m.model?modelName(m.model):'',onCanvas(m.id),nodeKeysOf(m.id).length,avatarUrl(m.id).length,avatarUrl(m.id).slice(-32)]),memberFilter,memberScopeFilter,editing?.id||null,$('tc-form')?.hidden,busy?[busy.memberId,busy.subId]:null,(data.tasks||[]).filter(t=>t.status==='running'||t.status==='blocked').map(t=>[t.id,t.status,chatTaskOwner(t.id)]),team().edges,team().settings,subs().map(s=>[s.id,s.parentId,s.status]),(data.roles||[]).map(r=>[r.id,r.name]),catalogModels().map(x=>x.id)]);if(sig===lastMembersSig&&$('tc-mlist').childNodes.length)return;lastMembersSig=sig;}
    const all=members(),q=memberFilter.trim().toLowerCase(),box=$('tc-mlist');
    const enabledCount=all.filter(m=>m.enabled).length,canvasCount=all.filter(m=>onCanvas(m.id)).length,disabledCount=all.length-enabledCount;
    if(memberScopeFilter==='disabled'&&!disabledCount)memberScopeFilter='all';
    $('tc-mcount').textContent=all.length?String(all.length):'';
    $('tc-mcount').title=all.length?`共 ${all.length} 位成员，${canvasCount} 位已在画布`:'';
    const chipsBox=$('tc-mchips');
    if(chipsBox){
      chipsBox.replaceChildren();
      chipsBox.hidden=all.length<=1&&!disabledCount;
      if(!chipsBox.hidden){
        const mkChip=(key,label,cnt)=>{
          if(key==='disabled'&&!cnt&&memberScopeFilter!=='disabled')return;
          const b=el('button',null,'tc-mchip'+(memberScopeFilter===key?' on':''));b.type='button';b.setAttribute('aria-pressed',String(memberScopeFilter===key));
          b.append(el('span',label),el('span',String(cnt),'tc-mchip-n'));
          b.onclick=()=>{memberScopeFilter=memberScopeFilter===key&&key!=='all'?'all':key;drawMembers();};
          chipsBox.append(b);
        };
        mkChip('all','全部',all.length);
        mkChip('canvas','已在画布',canvasCount);
        mkChip('disabled','已停用',disabledCount);
      }
    }
    const scoped=all.filter(m=>memberScopeFilter==='canvas'?onCanvas(m.id):memberScopeFilter==='disabled'?!m.enabled:true);
    const list=q?scoped.filter(m=>[m.name,roleName(m.roleId),memberModelInfo(m).text,m.model?.id].some(s=>String(s||'').toLowerCase().includes(q))):scoped;
    box.replaceChildren();
    if(!all.length){const e=el('div',null,'tc-mempty');e.append(el('div','还没有团队成员','tc-chat-empty-title'),el('div','先创建一位「经理」或「规划」成员，再添加前端、后端等岗位到画布协同。','tc-note'));const ab=el('button','＋ 创建第一位成员','tc-primary');ab.type='button';ab.onclick=()=>{openEditor(null);drawMembers();};e.append(ab);box.append(e);return;}
    if(!list.length){const e=el('div',null,'tc-mnone');e.append(el('div','没有匹配的成员','tc-mnone-title'),el('div','尝试清空搜索词或切换上方筛选条件','tc-note'));box.append(e);return;}
    const mRows=[];
    for(const m of list){
      const stInfo=memberState(m),st=team().settings?.[m.id]||{},nsub=subsOf(m.id).length;
      const isSel=editing?.id===m.id&&!$('tc-form').hidden;
      const row=el('div',null,'tc-mrow'+(isSel?' active':'')+(m.enabled?'':' disabled'));row.setAttribute('role','listitem');row.tabIndex=0;
      const avWrap=el('span',null,'tc-mrow-av');avWrap.append(avatar(m.id));
      const dot=el('i',null,'tc-mrow-dot s-'+stInfo.k);dot.title=stInfo.t;avWrap.append(dot);
      row.append(avWrap);
      const main=el('div',null,'tc-mrow-main'),top=el('div',null,'tc-mrow-top');top.append(el('strong',m.name,'tc-mrow-name'));
      if(!m.enabled)top.append(el('span','已停用','tc-pill s-off'));
      else if(stInfo.k==='speaking'||stInfo.k==='working')top.append(el('span',stInfo.k==='speaking'?'发言中':stInfo.t==='子代理工作中'?'子代理中':'工作中','tc-pill s-running'));
      else if(stInfo.k==='blocked')top.append(el('span','待处理','tc-pill s-blocked'));
      if(isMemberReadOnly(m))top.append(el('span','只读','tc-pill tc-pill-off'));
      if(!onCanvas(m.id)){const p=el('span','未上画布','tc-pill tc-pill-off');p.title='尚未放入当前团队画布';top.append(p);}
      else{const nn=nodeKeysOf(m.id).length,cap=parallelCap(m.id),pill=el('span',nn>1?`画布 ×${nn}`:'已在画布','tc-pill s-canvas');pill.title=`已在画布（${nn} 个节点，并行上限 ${capText(cap)}）`;top.append(pill);}
      main.append(top);
      const meta=el('div',null,'tc-mrow-meta');
      const roleSpan=el('span',roleName(m.roleId),'tc-mrow-role');
      const mi=memberModelInfo(m),modelSpan=el('span',mi.text,'tc-mrow-model'+(mi.warn?' is-warn':''));modelSpan.title=mi.text;
      meta.append(roleSpan,modelSpan);
      main.append(meta);
      const subParts=[];
      const mg=managerOf(m.id);if(mg.length)subParts.push('上级：'+mg.join('、'));
      const nr=reportsOf(m.id);if(nr)subParts.push(`管理 ${nr} 人`);
      if(nsub)subParts.push(`运行子代理 ${nsub}`);
      else if(m.kind==='api'&&st.allowSubagents===false)subParts.push('子代理已关闭');
      if(subParts.length){const subRow=el('div',null,'tc-mrow-sub');for(const txt of subParts)subRow.append(el('span',txt));main.append(subRow);}
      row.append(main);
      const acts=el('div',null,'tc-mrow-acts');
      if(m.kind==='api'){const b=el('button','私聊','tc-ghost');b.type='button';b.title='打开与该成员的私聊';b.onclick=event=>{event.stopPropagation();openChat(dmFor(m.id));};acts.append(b);}
      const cv=el('button',onCanvas(m.id)?'移出':'上画布','tc-ghost');cv.type='button';cv.title=onCanvas(m.id)?'从当前团队画布移出':'添加到当前团队画布';cv.onclick=event=>{event.stopPropagation();if(onCanvas(m.id))removeFromCanvas(nodeKeysOf(m.id));else addToCanvas(m.id);};acts.append(cv);
      if(String(m.model?.id||'').startsWith('oc-duty:')&&catalogModels().some(x=>x.id===m.model.id)){/* 只有这个值守模型确实在值守（出现在模型目录里）时才显示 */const hb=el('button','接班','tc-ghost');hb.type='button';hb.title='这个员工用的是值守 AI：生成接班提示并复制，发给新的 AI 后由它接替这个值守座位';hb.onclick=event=>{event.stopPropagation();dutyHandoff(m.model);};acts.append(hb);} // duty-takeover-20261128
      row.append(acts);
      row.onclick=()=>{openEditor(m,{focus:false});drawMembers();};row.onkeydown=event=>{if(event.key==='Enter'&&event.target===row){openEditor(m);drawMembers();}};
      box.append(row);mRows.push([m.id,row]);}
    enterMembers(mRows);
  }
  $('tc-msearch').addEventListener('input',()=>{memberFilter=$('tc-msearch').value;drawMembers();});

  // ---------- 聊天 ----------
  const inChannel=(m,ch)=>(m.channel||'group')===ch;
  /* collab-v3: 一个团队多个对话（像 Chat）。'group' = 默认对话，'t:<id>' = 新开的对话；每个对话有自己的文件夹。 */
  const convRoot=ch=>team().chatRoots?.[ch]||team().rootDefault||'';
  /* session-cfg-20261127: 对话已开始（有消息）→ 它自己的配置；新对话 → 团队的外部配置（只影响之后的新对话） */
  const convStarted=ch=>{if(isSubCh(ch))return true;return (team().startedChannels||[]).includes(ch)||(team().chat||[]).some(m=>(m.channel||'group')===ch);};
  const sandboxOf=ch=>{const m=team().chatSandbox||{};if(convStarted(ch)){if(typeof m[ch]==='boolean')return m[ch];if(isSubCh(ch)){const s=subOfCh(ch);if(s?.channel&&typeof m[s.channel]==='boolean')return m[s.channel];}}return !!team().draft?.sandbox;};
  const baseName=p=>{const parts=String(p||'').split(/[\\/]/).filter(Boolean);return parts.length?parts[parts.length-1]:String(p||'');};
  const relTime=t=>{const d=Date.parse(t);if(!d)return '';const now=new Date(),x=new Date(d);if(x.toDateString()===now.toDateString())return x.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});const y=new Date(now);y.setDate(now.getDate()-1);if(x.toDateString()===y.toDateString())return '昨天';return (x.getMonth()+1)+'/'+x.getDate();};
  let convEdit=null,dmOpen=null,freshCh=null;
  function avatar(id,small){const isAi=String(id).startsWith('ai:'),sub=String(id).startsWith('sub:'),s=sub?subs().find(x=>'sub:'+x.id===id):null;const node=el('span',id==='user'?'我':id==='group'?'#':isAi?'AI':initial(sub?(s?.name||'?'):memberName(id)),'tc-avatar-chip'+(sub?' sub':'')+(isAi?' ai-peer':'')+(small?' small':''));node.style.background=id==='user'?'var(--vscode-button-background)':id==='group'?'var(--oc-muted)':isAi?'color-mix(in srgb, var(--vscode-textLink-foreground, #3794ff) 18%, transparent)':sub?'transparent':colorOf(id);if(isAi)node.style.color='var(--vscode-textLink-foreground, #3794ff)';if(sub)node.style.borderColor=s?colorOf(s.parentId):'var(--oc-muted)';if(sub&&s)node.style.color=colorOf(s.parentId);const av=!sub&&!isAi&&id!=='user'&&id!=='group'?avatarUrl(id):'';if(av){node.textContent='';node.classList.add('has-img');node.style.background=`center / cover no-repeat url("${av}")`;}return node;}
  const convNodes=new Map();let convSep=null;
  function drawConvs(){
    const list=$('tc-conv-list'),chat=team().chat,busy=data.team?.busy,convStates=team().convStates||{},dms=dmMembers(),key=subs().map(x=>x.id+x.status+x.turns+x.name).join(',')+':'+chat.length+':'+(chat.at(-1)?.id||'')+':'+channel+':'+(busy?.memberId||'')+':'+(busy?.channel||'')+':'+canvasMembers().filter(m=>m.enabled).length+':'+dms.map(m=>{const st=memberState(m);return m.id+m.name+m.enabled+m.kind+m.roleId+st.k+st.t;}).join(',')+':'+JSON.stringify([threads(),team().groupTitle||'',!!team().groupHidden,team().chatRoots||{},team().rootDefault||'',convStates,convEdit,dmOpen]);
    if(key===lastConvKey)return;lastConvKey=key;
    const want=[];
    const lastOf=ch=>{for(let i=chat.length-1;i>=0;i--)if(inChannel(chat[i],ch))return chat[i];return null;};
    const item=(ch,title,sub,av,disabled,opt={})=>{const last=lastOf(ch),stInfo=convStates[ch],stColor=stInfo?.color||(busy&&busy.channel===ch&&!opt.noTyping?'yellow':''),stRun=Boolean(stInfo?.running||(busy&&busy.channel===ch&&!opt.noTyping&&stColor!=='amber')),b=convNodes.get(ch)||el('div');convNodes.set(ch,b);want.push(b);b.className='tc-conv tc-conv-compact'+(channel===ch?' active':'')+(disabled?' disabled':'')+(opt.thread?' tc-conv-thread':'')+(opt.noAv?' tc-conv-noav':'')+(stColor?` oc-conv-state-${stColor}`:'')+(stRun?' oc-conv-running':'');b.setAttribute('role','button');b.tabIndex=0;b.title=opt.tip||title;b.replaceChildren(withDot(av,ch));
      const txt=el('div',null,'tc-conv-text'),top=el('div',null,'tc-conv-top');
      if(convEdit===ch){const inp=el('input',null,'tc-conv-rename');inp.value=title==='新对话'&&!threadOf(ch)?.title?'':title;inp.placeholder='对话名称';inp.maxLength=80;let done=false;const commit=save=>{if(done)return;done=true;convEdit=null;lastConvKey='';const v=inp.value.trim();if(save&&v!==title)act('teamThreadRename',{channel:ch,title:v}).catch(()=>{});else drawConvs();};inp.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();commit(true);}else if(e.key==='Escape'){e.preventDefault();commit(false);}};inp.onblur=()=>commit(true);inp.onclick=e=>e.stopPropagation();top.append(inp);setTimeout(()=>{inp.focus();inp.select();},0);}
      else{top.append(el('span',title,'tc-conv-title'));/* collab-convlist-20261126: 同 Chat，只显示名字 + 四色状态 */if(stColor)top.append(el('span',null,'tc-conv-state'+(stRun?' is-running':'')));}
      const typing=busy&&busy.channel===ch;
      txt.append(top);if(false)txt.append(el('div',typing?'正在输入…':last?`${last.from==='user'?'我：':last.from==='system'?'':speakerName(last.from)+'：'}${String(last.text||'').replace(/\s+/g,' ').slice(0,120)}`:sub,'tc-conv-last'+(typing?' typing':'')));b.append(txt);
      if(opt.actions&&convEdit!==ch){const acts=el('span',null,'tc-conv-acts');const mk=(label,cls,fn)=>{const x=el('button',null,'tc-conv-act '+cls);x.type='button';x.title=label;x.setAttribute('aria-label',label);x.onclick=e=>{e.stopPropagation();fn(x);};acts.append(x);};
        mk('重命名','ren',()=>{convEdit=ch;lastConvKey='';drawConvs();});
        if(opt.thread)mk('删除对话','del',x=>{act('teamThreadDelete',{channel:ch},x).then(r=>{if(r&&!r.cancelled&&channel===ch){channel=r.next||'group';remember();lastChatKey='';drawChatPage();}}).catch(()=>{});});
        b.append(acts);}
      const go=()=>{if(disabled){notice('外部 MCP 成员不能直接聊天，只能领任务。',true);return;}if(convEdit)return;channel=ch;remember();lastChatKey='';drawChatPage();$('tc-input').focus();};
      b.onclick=go;b.onmousedown=e=>{if(e.button===1&&!disabled)e.preventDefault();};
      b.onauxclick=e=>{if(e.button!==1||convEdit===ch||e.target?.closest?.('input,.tc-conv-acts'))return;e.preventDefault();e.stopPropagation();openStandaloneConv(ch);};
      b.onkeydown=e=>{if(e.target!==b)return;if(e.key==='Enter'||e.key===' '){e.preventDefault();go();}else if(e.key==='F2'&&opt.actions){convEdit=ch;lastConvKey='';drawConvs();}};
      b.ondblclick=e=>{if(opt.actions){e.preventDefault();convEdit=ch;lastConvKey='';drawConvs();}};};
    // 对话：按最近活动排序（新开的、没说话的按创建时间）
    const convs=[...(team().groupHidden?[]:[{ch:'group',at:Date.parse(lastOf('group')?.time||'')||0}]),...threads().map(t=>({ch:'t:'+t.id,at:Date.parse(lastOf('t:'+t.id)?.time||'')||Date.parse(t.createdAt)||0}))].sort((a,b)=>b.at-a.at);
    for(const c of convs){const root=convRoot(c.ch);item(c.ch,convTitle(c.ch),'还没有消息'+(root?' · '+baseName(root):''),avatar('group'),false,{actions:true,thread:true,noAv:true,tip:convTitle(c.ch)+(root?'\n工作区：'+root:'')+'\n中键在新页面打开 · 双击或 F2 重命名'});}
    // 私聊：默认收起，有私聊记录或正在看私聊时自动展开
    const anyDm=dms.some(m=>lastOf('dm:'+m.id))||String(channel).startsWith('dm:')||isSubCh(channel);const open=dmOpen===null?anyDm:dmOpen;
    if(dms.length){const sep=convSep||(convSep=el('button',null,'tc-conv-sep'));sep.type='button';sep.className='tc-conv-sep tc-conv-fold'+(open?' open':'');sep.replaceChildren(el('span',null,'tc-fold-caret'),el('span','私聊 · '+dms.length));sep.title=open?'收起私聊':'展开私聊';sep.onclick=()=>{dmOpen=!open;lastConvKey='';drawConvs();};want.push(sep);}
    if(open)for(const m of dms){item('dm:'+m.id,m.name,m.kind==='api'?roleName(m.roleId):'外部 MCP · 不能私聊',avatar(m.id),m.kind!=='api');convNodes.get('dm:'+m.id)?.classList.remove('tc-conv-sub');
      for(const sa of subsOf(m.id)){const ch='sub:'+sa.id;item(ch,sa.name,(subLabels[sa.status]||sa.status)+(sa.last?' · '+sa.last:' · '+sa.task),avatar(ch),false);const b=convNodes.get(ch);b.classList.add('tc-conv-sub');b.title=`${m.name} 的子代理「${sa.name}」· ${subLabels[sa.status]||sa.status}\n任务：${String(sa.task||'').slice(0,300)}`;const last=b.querySelector('.tc-conv-last');if(false&&last){last.textContent=(subLabels[sa.status]||sa.status)+' · '+(sa.last||sa.task||'');last.classList.toggle('typing',sa.status==='running');}}}
    for(const [ch,b] of convNodes)if(!want.includes(b))convNodes.delete(ch);want.forEach((n,i)=>{if(list.children[i]!==n)list.insertBefore(n,list.children[i]||null);});while(list.children.length>want.length)list.lastElementChild.remove();
  }
  async function newConv(btn){try{const r=await act('teamThreadNew',{},btn);if(r?.channel){freshCh=r.channel;channel=r.channel;remember();lastChatKey='';lastConvKey='';drawChatPage();$('tc-input').focus();}}catch{}}
  function handback(r){const grid=el('div',null,'tc-report'),row=(k,list,cls)=>{list=(list||[]).filter(Boolean);if(!list.length)return;grid.append(el('span',k,'tc-report-k'+(cls?' '+cls:'')),el('span',list.join('；'),'tc-report-v'+(cls?' '+cls:'')));},CK={passed:'通过',failed:'失败',not_run:'未运行'};
    row('做了',[r.summary]);row('验证',(r.checks||[]).map(c=>c.name+'（'+(CK[c.status]||c.status)+'）'));row('未验证',r.unverified);row('需要你',r.needs_user,'need');return grid;}
  function taskCard(message){
    const task=(data.tasks||[]).find(t=>t.id===message.taskId),box=el('div',null,'tc-task'),head=el('div',null,'tc-task-head');
    head.append(el('span',null,'tc-task-icon'),el('span',task?.title||'任务','tc-task-title'),el('span',task?stateLabels[task.status]||task.status:'不在当前项目','tc-pill'+(task?' s-'+task.status:'')));box.append(head);
    /* collab-stream2: 执行人显示被派的那个节点（swe#2），不是成员模板（以前同一模板的多个节点都显示成第 1 个） */if(message.assignee||message.assigneeNode){const who=message.assigneeNode||message.assignee,meta=el('div',null,'tc-task-meta');meta.append(el('span','执行人','tc-task-metak'),avatar(who,true),el('span',memberName(who),'tc-task-who'));box.append(meta);}
    if(task){const lv=el('div',null,'tc-task-live');lv.dataset.taskId=task.id;renderTaskLive(lv);if(lv.childNodes.length)box.append(lv);else{lv.hidden=true;box.append(lv);}}
    if(task?.result)box.append(handback(task.result));
    if(task){const actions=el('div',null,'tc-task-actions'),btn=(label,action,input,cls='tc-ghost')=>{const b=el('button',label,cls);b.onclick=()=>act(action,input,b).catch(()=>{});actions.append(b);};
      if(task.status==='queued'&&!task.ownerAgentId)btn('开始执行','startNative',{taskId:task.id},'tc-primary small');
      /* collab-stream: 任务卡不再放「停止」按钮（用户 2026-11-25 要求去掉）；要停可以用输入框的停止或任务页 */
      {const a=(task.attempts||[]).find(x=>x.id===task.activeAttemptId);if(task.status==='blocked'&&a?.kind==='native'&&a.checkpointAvailable)btn('继续','resumeNative',{taskId:task.id},'tc-primary small');}
      if(task.activeAttemptId&&['completed','review','blocked'].includes(task.status))btn('查看改动','openTaskDiff',{taskId:task.id,attemptId:task.activeAttemptId});
      if(task.status==='review')btn('验收通过','confirmTask',{taskId:task.id,expected_revision:task.revision},'tc-primary small');
      if(['queued','blocked','review'].includes(task.status))btn('取消','cancelTask',{taskId:task.id,expected_revision:task.revision});
      if(actions.childNodes.length)box.append(actions);}
    return box;
  }
  function drawChatHead(){
    const rulesBtn=$('tc-rules');
    if(rulesBtn){rulesBtn.hidden=!isGroupCh(channel);if(rulesBtn.hidden&&$('tc-rules-box'))$('tc-rules-box').hidden=true;}
    if(isSubCh(channel)){const sa=subOfCh(channel);if(!sa){if(!standalone){channel='group';remember();}else{$('tc-chat-avatar').replaceChildren(avatar(channel));$('tc-chat-name').textContent=standalone.title||'子代理';$('tc-chat-sub').hidden=false;$('tc-chat-sub').textContent='该子代理已结束并清理';paintChips();return;}}else{const pn=memberName(sa.parentId);$('tc-chat-avatar').replaceChildren(avatar(channel));$('tc-chat-name').textContent=sa.name;$('tc-chat-sub').hidden=false;$('tc-chat-sub').textContent=`${pn} 的子代理 · ${subLabels[sa.status]||sa.status} · 你在这里说的话直接交给它，结果只留在这里，不转给 ${pn}`;$('tc-input').placeholder=`发给子代理 ${sa.name}…`;paintChips();return;}}
    if(!standalone&&channel.startsWith('t:')&&!threadOf(channel)&&channel!==freshCh){channel='group';remember();}
    const dmId=channel.startsWith('dm:')?channel.slice(3):null,m=dmId?(dmMembers().find(x=>x.id===dmId)||members().find(x=>x.id===baseOf(dmId))):null;
    if(!standalone&&dmId&&!m){channel='group';remember();}
    const dmName=dmId?(m?.name||agentOf(dmId)?.name||memberName(dmId)):null;
    $('tc-chat-avatar').replaceChildren(avatar(dmId?(m?.id||dmId):'group'));
    $('tc-chat-name').textContent=dmId?dmName:(channel.startsWith('t:')&&!threadOf(channel)&&standalone?(standalone.title||'对话'):convTitle(channel));
    if(m){$('tc-chat-sub').hidden=false;$('tc-chat-sub').textContent=`私聊 · ${roleName(m.roleId)} · ${shortModel(m)}`;$('tc-chat-sub').title='其他成员看不到这里的对话';}
    else{$('tc-chat-sub').hidden=true;$('tc-chat-sub').textContent='';$('tc-chat-sub').removeAttribute('title');}
    $('tc-input').placeholder=dmId?`发给 ${dmName}…（输入 / 斜杠命令，@ 引用文件/上下文，可粘贴图片）`:'发给团队…（输入 / 斜杠命令，@ 成员或引用文件/上下文，可粘贴图片）';
    paintChips();
  }
  /* collab-perm-20261126：输入框下方「工作区」「权限」两个按钮，同原生 Chat（每个对话自己的工作区与权限）。
     菜单是自绘的 VS Code 菜单样式（--vscode-menu-*），支持子菜单、勾选、键盘 ↑↓ ← → Enter Esc。 */
  const PERM_MODES=[{id:'ask',label:'每次询问',icon:'shield',detail:'终端命令、文件修改和 MCP 工具调用前都需要确认'},{id:'auto',label:'自动允许',icon:'unlock',detail:'工具调用不再弹出确认'},{id:'fullAuto',label:'全自动',icon:'rocket',detail:'同「自动允许」，并且 AI 的提问不再等待，直接采用推荐项'},{id:'readonly',label:'只读',icon:'eye',detail:'只允许读取类工具，禁止修改文件和运行命令'}];
  let tcMenuRoot=null;
  function tcMenuClose(){if(!tcMenuRoot)return;const r=tcMenuRoot;tcMenuRoot=null;r.close();}
  function tcMenu(anchor,items,opts={}){
    tcMenuClose();const layers=[];
    const close=()=>{for(const l of layers)l.remove();layers.length=0;document.removeEventListener('mousedown',outside,true);document.removeEventListener('keydown',onKey,true);window.removeEventListener('blur',close);window.removeEventListener('resize',close);anchor?.classList.remove('open');anchor?.setAttribute('aria-expanded','false');if(tcMenuRoot===handle)tcMenuRoot=null;};
    const handle={close};tcMenuRoot=handle;
    const outside=e=>{if(!layers.some(l=>l.contains(e.target))&&!anchor?.contains(e.target))close();};
    const build=(list,x,y,depth,parentRow)=>{
      while(layers.length>depth)layers.pop().remove();
      const m=el('div',null,'tc-menu');m.setAttribute('role','menu');m.tabIndex=-1;m._rows=[];m._focus=-1;
      for(const it of list){
        if(it==='-'){m.append(el('div',null,'tc-menu-sep'));continue;}
        const r=el('div',null,'tc-menu-item'+(it.disabled?' disabled':'')+(it.sub?' has-sub':'')+(it.switch?' is-switch':''));r.setAttribute('role',(it.checked!==undefined||it.switch)?'menuitemcheckbox':'menuitem');if(it.checked!==undefined)r.setAttribute('aria-checked',String(!!it.checked));
        const ck=el('span',null,'tc-menu-check'+(!it.switch&&it.checked?' on':''));const lb=el('span',it.label,'tc-menu-label');r.append(ck,lb);const hintNode=it.hint?el('span',it.hint,'tc-menu-hint'):null;if(hintNode)r.append(hintNode);const swNode=it.switch?el('span',null,'tc-menu-switch'+(it.checked?' on':'')):null;if(swNode){swNode.append(el('i',null,'tc-menu-switch-thumb'));r.append(swNode);}if(it.sub)r.append(el('span',null,'tc-menu-sub'));if(it.actions?.length){const box=el('span',null,'tc-menu-acts');for(const a of it.actions){const b=el('button',null,'tc-menu-act'+(a.danger?' danger':''));b.type='button';b.title=a.title||'';b.setAttribute('aria-label',a.title||'');b.disabled=!!a.disabled;b.style.setProperty('--ci',`var(--ci-${a.icon})`);b.onmousedown=e=>{e.preventDefault();e.stopPropagation();};b.onclick=e=>{e.stopPropagation();e.preventDefault();if(b.disabled)return;try{a.run?.({row:r,label:lb,button:b,close});}catch{}};box.append(b);}r.append(box);}if(it.title)r.title=it.title;
        if(!it.disabled){m._rows.push(r);
          const openSub=()=>{const b=r.getBoundingClientRect();m.querySelectorAll('.tc-menu-item.open').forEach(o=>o.classList.remove('open'));r.classList.add('open');build(it.sub,b.right+2,b.top-5,depth+1,r);};
          r.onmouseenter=()=>{focusRow(m,m._rows.indexOf(r));if(it.sub)openSub();else{m.querySelectorAll('.tc-menu-item.open').forEach(o=>o.classList.remove('open'));while(layers.length>depth+1)layers.pop().remove();}};
          r.onmousedown=e=>e.preventDefault();
          r.onclick=e=>{e.stopPropagation();if(it.sub){openSub();return;}if(it.switch){const next=!it.checked;it.checked=next;r.setAttribute('aria-checked',String(next));swNode?.classList.toggle('on',next);try{it.onToggle?.(next,{row:r,parentHint:parentRow?.querySelector?.('.tc-menu-hint')||null,close});}catch{}return;}close();try{it.run?.();}catch{}};r._it=it;r._open=it.sub?openSub:null;}
        m.append(r);}
      document.body.append(m);layers.push(m);
      const w=m.offsetWidth,h=m.offsetHeight,W=innerWidth,H=innerHeight;let left=x,top=y;
      if(depth===0&&opts.above!==false){const b=anchor.getBoundingClientRect();left=b.left;top=b.top-h-4;if(top<4)top=b.bottom+4;}
      if(left+w>W-4)left=parentRow?Math.max(4,parentRow.closest('.tc-menu').getBoundingClientRect().left-w-2):Math.max(4,W-w-4);
      if(top+h>H-4)top=Math.max(4,H-h-4);
      m.style.left=Math.round(left)+'px';m.style.top=Math.round(top)+'px';
      if(depth>0)focusRow(m,0);return m;};
    const focusRow=(m,i)=>{if(!m._rows.length)return;m._focus=Math.max(0,Math.min(m._rows.length-1,i));m._rows.forEach((r,j)=>r.classList.toggle('focused',j===m._focus));};
    const onKey=e=>{const m=layers.at(-1);if(!m)return;if(e.target?.tagName==='INPUT'&&layers.some(l=>l.contains(e.target)))return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(layers.length>1){layers.pop().remove();layers.at(-1).querySelectorAll('.tc-menu-item.open').forEach(o=>o.classList.remove('open'));}else{close();anchor?.focus?.();}}
      else if(e.key==='ArrowDown'){e.preventDefault();focusRow(m,m._focus+1);}
      else if(e.key==='ArrowUp'){e.preventDefault();focusRow(m,m._focus<0?m._rows.length-1:m._focus-1);}
      else if(e.key==='ArrowRight'){const r=m._rows[m._focus];if(r?._open){e.preventDefault();r._open();}}
      else if(e.key==='ArrowLeft'){if(layers.length>1){e.preventDefault();layers.pop().remove();}}
      else if(e.key==='Enter'||e.key===' '){const r=m._rows[m._focus];if(r){e.preventDefault();r.click();}}};
    document.addEventListener('mousedown',outside,true);document.addEventListener('keydown',onKey,true);window.addEventListener('blur',close);window.addEventListener('resize',close);
    anchor?.classList.add('open');anchor?.setAttribute('aria-expanded','true');
    const b=anchor.getBoundingClientRect();build(items,opts.x??b.left,opts.y??b.bottom+4,0,null);if(opts.focusFirst)focusRow(layers[0],0);return handle;}
  globalThis.__tcMenu=tcMenu;
  const permOf=ch=>{const p=team().chatPerms||{};if(convStarted(ch)){if(p[ch])return {mode:p[ch],custom:true};if(isSubCh(ch)){const s=subOfCh(ch);if(s?.channel&&p[s.channel])return {mode:p[s.channel],custom:false};}}const d=team().draft||{};return {mode:d.permEffective||data?.team?.permGlobal||'ask',custom:!!d.perm,draft:!convStarted(ch)};};
  const liveUsageMap=new Map();
  function usageOfCh(ch){return liveUsageMap.get(ch)||(team().chatUsage||{})[ch]||null;}
  function fmtTok(n){const v=Number(n)||0;return v>=1000000?(v/1000000).toFixed(1)+'M':v>=1000?(v/1000).toFixed(1)+'k':String(v);}
  function paintUsagePill(){
    const pill=$('tc-usage-pill');if(!pill)return;
    const u=usageOfCh(channel);
    if(!u||u.duty||(!u.used&&!u.total&&!u.input&&!u.output)){pill.hidden=true;return;}
    const used=u.used||u.total||(u.input+u.output);
    const pct=u.window>0?Math.min(100,Math.round(used/u.window*100)):0;
    pill.hidden=false;
    pill.className='tc-usage-pill'+(pct>=85?' is-high':pct>=65?' is-mid':'');
    pill.textContent=u.window>0?`上下文 ${fmtTok(used)} / ${fmtTok(u.window)} (${pct}%)`:`Tokens ${fmtTok(used)}`;
    pill.title=`当前对话上下文用量：${used.toLocaleString()} tokens${u.window?` / 窗口 ${u.window.toLocaleString()} (${pct}%)`:''}\n输入 ${fmtTok(u.input||0)} · 输出 ${fmtTok(u.output||0)}${u.cacheRead?` · 缓存命中 ${fmtTok(u.cacheRead)}`:''}\n点击立即压缩当前对话上下文 (/compact)`;
    pill.onclick=()=>act('teamMoreCmd',{cmd:'compactNow',channel},pill).catch(()=>{});
  }
  function chipsHost(){let h=$('tc-sess-chips');if(h)return h;const bar=document.querySelector('#page-chat .tc-composer-bar');if(!bar)return null;h=el('span',null,'tc-sess-chips');h.id='tc-sess-chips';const grow=bar.querySelector(':scope > .tc-grow');if(grow)bar.insertBefore(h,grow);else bar.insertBefore(h,$('tc-send-group')||$('tc-send')||null);
    const ws=el('button',null,'tc-chip tc-chip-ws');ws.id='tc-chip-ws';ws.type='button';ws.setAttribute('aria-haspopup','menu');ws.onclick=e=>{e.stopPropagation();if(tcMenuRoot){tcMenuClose();return;}wsMenu(ws);};
    const pm=el('button',null,'tc-chip tc-chip-perm');pm.id='tc-chip-perm';pm.type='button';pm.setAttribute('aria-haspopup','menu');pm.onclick=e=>{e.stopPropagation();if(tcMenuRoot){tcMenuClose();return;}permMenu(pm);};
    h.append(ws,pm);return h;}
  function paintChips(){$('tc-conv-root')?.remove();paintUsagePill();if(!chipsHost())return;const ch=channel;
    const started=convStarted(ch),ws=$('tc-chip-ws'),root=convRoot(ch),custom=!!(team().chatRoots||{})[ch]||!started&&!!team().draft?.root;
    ws.replaceChildren(el('span',null,'tc-chip-ico ci-folder'),el('span',(root?baseName(root):'未选择工作区')+(custom||!root?'':'（默认）'),'tc-chip-label'),el('span',null,'tc-chip-ico ci-chevron-down sm'));
    ws.title=`${started?'当前对话的工作区':'新对话的工作区'}：${root||'未选择'}\n${started?'（只属于这个对话：在这里改只影响本对话）':'（新对话配置：只影响之后新建的对话，不影响已有对话）'}`;ws.setAttribute('aria-label','工作区：'+(root?baseName(root):'未选择'));
    const pm=$('tc-chip-perm'),p=permOf(ch),meta=PERM_MODES.find(x=>x.id===p.mode)||PERM_MODES[0],sb=sandboxOf(ch);
    pm.replaceChildren(el('span',null,'tc-chip-ico ci-'+meta.icon),el('span',meta.label,'tc-chip-label'),...(sb?[el('span',null,'tc-chip-ico ci-shield sm badge')]:[]),el('span',null,'tc-chip-ico ci-chevron-down sm'));
    pm.className='tc-chip tc-chip-perm perm-'+p.mode.toLowerCase();pm.title=`${started?'这个对话的工具权限':'新对话的工具权限'}：${meta.label}${!started&&!p.custom?'（跟随 Chat）':''}\n${meta.detail}${sb?'\n隔离沙箱：已开启':''}`;pm.setAttribute('aria-label','权限：'+meta.label);
  }
  function wsMenu(anchor){const ch=channel,started=convStarted(ch),root=convRoot(ch),custom=!!(team().chatRoots||{})[ch]||!started&&!!team().draft?.root,cur=(root||'').toLowerCase();
    const recent=(data?.team?.recentRoots||[]);const items=[{label:root?`当前：${baseName(root)}（${root}）${custom?'':'（默认）'}`:'当前对话未选择工作区',disabled:true},{label:started?'只改这个对话':'新对话配置：不影响已有对话',disabled:true}];
    if(recent.length){items.push('-',{label:'最近使用',disabled:true});for(const r of recent)items.push({label:r.name,checked:r.path.toLowerCase()===cur,title:[r.tag,r.path].filter(Boolean).join(' · '),run:()=>act('teamChatRoot',{channel:ch,root:r.path}).then(()=>{lastConvKey='';}).catch(()=>{})});}
    items.push('-',{label:'打开文件夹…',run:()=>act('teamChatRoot',{channel:ch,pick:true}).then(()=>{lastConvKey='';}).catch(()=>{})});
    if(!started)items.push({label:'默认（AllDe 当前打开的文件夹）',checked:!custom,title:data?.team?.rootOpen||'没有打开的文件夹',run:()=>act('teamChatRoot',{channel:ch,root:null}).then(()=>{lastConvKey='';}).catch(()=>{})});
    if(root)items.push('-',{label:'当前工作区',sub:[{label:'在文件资源管理器中显示',run:()=>act('teamRevealRoot',{path:root}).catch(()=>{})},{label:'复制路径',run:()=>{try{navigator.clipboard.writeText(root);}catch{}}}]});
    tcMenu(anchor,items);}
  function permMenu(anchor){const ch=channel,started=convStarted(ch),p=permOf(ch),g=PERM_MODES.find(x=>x.id===(data?.team?.permGlobal||'ask'))||PERM_MODES[0],sb=sandboxOf(ch),rules=(team().chatPermRules||{})[ch]||{};
    const catSub=(catKey,catLabel)=>{const cur=rules[catKey]||'';const opts=[['','跟随当前权限模式'],['allow','自动允许'],['ask','每次询问'],['deny','禁止调用']];return {label:catLabel,hint:cur?({allow:'允许',ask:'询问',deny:'禁止'}[cur]):'跟随',sub:opts.map(([v,lb])=>({label:lb,checked:cur===v,run:()=>act('teamChatPermRule',{channel:ch,key:catKey,rule:v}).catch(()=>{})}))};};
    const items=[{label:started?'只改这个对话':'新对话配置：不影响已有对话',disabled:true},'-',...PERM_MODES.map(m=>({label:m.label,title:m.detail,checked:(started||p.custom)&&p.mode===m.id,run:()=>act('teamChatPerm',{channel:ch,mode:m.id}).catch(()=>{})}))];
    if(!started)items.push({label:`跟随 Chat（${g.label}）`,title:'新对话不单独设置，使用 Chat 的新对话权限模式',checked:!p.custom,run:()=>act('teamChatPerm',{channel:ch,mode:null}).catch(()=>{})});
    items.push('-',{label:'分类精细权限（本对话）',disabled:true},catSub('write','文件写入与补丁'),catSub('command','运行终端命令'),catSub('desktop','桌面与键鼠控制'),catSub('other','MCP 与自定义工具'));
    /* collab-file-scope: 文件访问范围按对话/团队隔离（已开始对话只改本对话；新对话只改本团队默认，不串扰其它团队或 Chat） */
    {const fsMap=team().chatFileScope||{},fsSub=isSubCh(ch)?subOfCh(ch):null,fs0=(started?(fsMap[ch]||(fsSub?.channel?fsMap[fsSub.channel]:'')):'')||team().permScope||'device',fsOpts=[['device','整机','读写本机任意路径（受系统权限约束）'],['workspace','工作区','可以读整机，只能修改可写工作区里的文件'],['readonly','只读','可以读整机，不能修改任何文件']];
    items.push('-',{label:'文件访问范围',hint:(fsOpts.find(o=>o[0]===fs0)||fsOpts[0])[1],sub:fsOpts.map(([v,lb,dt])=>({label:lb,title:dt+'；不影响其它团队、MCP 与 Chat',checked:fs0===v,run:()=>act('teamPermScope',{channel:ch,scope:v}).catch(()=>{})}))});}
    items.push('-',{label:'隔离沙箱',checked:sb,title:sb?'已开启：AI 运行的终端命令只能写入工作区；点击关闭':'点击开启：AI 运行的终端命令只能写入工作区',run:()=>act('teamSandbox',{channel:ch}).catch(()=>{})},{label:'命令审批规则 (.allde/approvals.json)…',run:()=>act('teamChatPermRule',{manage:true}).catch(()=>{})});
    tcMenu(anchor,items);}
  async function openToolsModal(){
    const host=$('tc-tools-modal');if(!host)return;
    host.hidden=false;host.replaceChildren();
    const card=el('div',null,'tc-modal-card');
    const head=el('div',null,'tc-modal-head');
    head.append(el('strong','对话可用工具管理'),el('span',null,'tc-grow'));
    const closeBtn=el('button','✕','tc-icon-btn');closeBtn.type='button';closeBtn.onclick=()=>{host.hidden=true;host.replaceChildren();};
    head.append(closeBtn);
    const searchRow=el('div',null,'tc-modal-search');
    const sInp=el('input');sInp.type='search';sInp.placeholder='搜索工具名称或描述…';
    searchRow.append(sInp);
    const body=el('div',null,'tc-modal-body');body.append(el('div','正在读取内置工具、自定义工具、Skills 与 MCP 工具…','tc-sys'));
    card.append(head,searchRow,body);host.append(card);
    host.onclick=e=>{if(e.target===host)closeBtn.click();};
    let groups=[];
    const paint=()=>{
      const q=sInp.value.trim().toLowerCase();
      body.replaceChildren();
      let shown=0;
      for(const g of groups){
        const list=(g.tools||[]).filter(t=>!q||t.name.toLowerCase().includes(q)||(t.description||'').toLowerCase().includes(q));
        if(!list.length)continue;shown+=list.length;
        const sec=el('div',null,'tc-tgroup');
        const gHead=el('label',null,'tc-tgroup-head');
        const gChk=el('input');gChk.type='checkbox';
        const onCnt=list.filter(t=>t.enabled).length;
        gChk.checked=onCnt===list.length;gChk.indeterminate=onCnt>0&&onCnt<list.length;
        gChk.onchange=async()=>{
          const res=await act('teamToolsSet',{channel,names:list.map(t=>t.name),enabled:gChk.checked});
          if(res?.groups){groups=res.groups;paint();paintChips();}
        };
        gHead.append(gChk,el('strong',g.label),el('span',`${onCnt}/${list.length}`,'tc-tgroup-cnt'));
        sec.append(gHead);
        for(const t of list){
          const row=el('label',null,'tc-titem');
          const c=el('input');c.type='checkbox';c.checked=!!t.enabled;
          c.onchange=async()=>{
            const res=await act('teamToolsSet',{channel,names:[t.name],enabled:c.checked});
            if(res?.groups){groups=res.groups;paint();paintChips();}
          };
          const info=el('div',null,'tc-titem-info');
          info.append(el('code',toolShort(t.name),'tc-titem-name'),el('span',t.description||'','tc-titem-desc'));
          row.append(c,info);sec.append(row);
        }
        body.append(sec);
      }
      if(!shown)body.append(el('div','没有匹配的工具。','tc-sys'));
    };
    sInp.oninput=paint;
    try{const r=await act('teamTools',{channel});groups=r?.groups||[];paint();}catch(err){body.replaceChildren(el('div','读取工具失败：'+err.message,'tc-sys'));}
    sInp.focus();
  }
  /* 页头的团队下拉：不用系统下拉框，改成同样的 VS Code 菜单 */
  {const sel=$('workspace');if(sel){sel.addEventListener('mousedown',e=>{if(e.button!==0)return;e.preventDefault();sel.focus();if(tcMenuRoot){tcMenuClose();return;}
      const items=[...sel.options].filter(o=>o.value!=='__tc_set').map(o=>{if(o.disabled)return'-';const isTeam=!o.value.startsWith('__');const it={label:o.textContent.replace(/^[＋⚙]\s*/,''),checked:isTeam?o.value===sel.value:undefined,title:o.title||'',run:()=>{sel.value=o.value;sel.dispatchEvent(new Event('change'));}};
        /* collab-teamrowacts-20261126: 每个团队后面有重命名、删除 */
        if(isTeam){const t=teamList().find(x=>x.id===o.value);const only=teamList().length<2;
          it.actions=[{icon:'edit',title:'重命名',run:({row,label})=>{if(row.querySelector('input'))return;const inp=el('input',null,'tc-menu-rename');inp.maxLength=60;inp.value=t?.name||label.textContent;label.replaceWith(inp);row.classList.add('renaming');
              let done=false;const finish=save=>{if(done)return;done=true;const v=inp.value.trim();if(save&&v&&v!==(t?.name||'')){label.textContent=v;act('teamRename',{teamId:o.value,name:v}).catch(()=>{});}inp.replaceWith(label);row.classList.remove('renaming');};
              inp.onmousedown=e=>e.stopPropagation();inp.onclick=e=>e.stopPropagation();inp.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();finish(true);}else if(e.key==='Escape'){e.preventDefault();finish(false);}};inp.onblur=()=>finish(true);setTimeout(()=>{inp.focus();inp.select();},0);}},
            {icon:'trash',title:only?'至少要留一个团队':'删除团队',danger:true,disabled:only,run:({button,close})=>{if(!button.classList.contains('armed')){button.classList.add('armed');button.title='再点一次确认删除「'+(t?.name||'')+'」';button.setAttribute('aria-label',button.title);clearTimeout(button._t);button._t=setTimeout(()=>{button.classList.remove('armed');button.title='删除团队';},3000);return;}close();act('teamRemove',{teamId:o.value}).catch(()=>{});}}];}
        return it;});
      tcMenu(sel,items,{above:false});});
    sel.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '||e.key==='ArrowDown'&&e.altKey){e.preventDefault();sel.dispatchEvent(new MouseEvent('mousedown',{button:0}));}});}}
  
  // ===== 成员状态：发言中 / 执行任务 / 子代理工作中 / 空闲 / 已停用 =====
  function memberState(m){const busy=data?.team?.busy;if(!m.enabled)return{k:'off',t:'已停用'};if(m.kind!=='api'&&m.kind!=='chat')return{k:'ext',t:'外部成员'};
    if(busy&&!busy.subId&&(busy.memberId===m.id||!busy.nodeId&&busy.templateId===m.id))return{k:'speaking',t:busy.channel===channel?'正在回复':'在别处回复'};
    if(busy&&busy.memberId===m.id&&busy.subId)return{k:'working',t:'子代理工作中'};
    const task=(data.tasks||[]).find(t=>t.status==='running'&&taskOwnedBy(t.id,m));if(task)return{k:'working',t:'执行：'+(task.title||'任务')};
    if(subsOf(m.id).some(x=>x.status==='running'||x.status==='queued'))return{k:'working',t:'子代理工作中'};
    if((data.tasks||[]).some(t=>t.status==='blocked'&&taskOwnedBy(t.id,m)))return{k:'blocked',t:'受阻，等你处理'};
    if(busy&&!busy.memberId&&busy.channel===channel&&(team().chat||[]).length)return{k:'waiting',t:'等待合议'};
    return{k:'idle',t:'空闲'};}
  function statusKey(){return members().map(m=>{const st=memberState(m);return m.id+st.k+st.t;}).join('|');}
  function withDot(av,ch){const w=el('span',null,'tc-av-wrap');w.append(av);if(ch.startsWith('dm:')){const m=dmMembers().find(x=>'dm:'+x.id===ch)||members().find(x=>'dm:'+x.id===ch);if(m){const st=memberState(m);const d=el('i',null,'tc-sdot s-'+st.k);d.title=st.t;w.append(d);}}else{const b=data?.team?.busy;if(b&&!b.subId&&b.channel===ch)w.append(el('i',null,'tc-sdot s-speaking'));}return w;}
  let lastStatusKey='';
  function drawStatus(){let bar=$('tc-status');if(!bar){bar=el('div',null,'tc-status');bar.id='tc-status';/* collab-redesign: 成员状态放进会话标题栏（紧凑胶囊），不再单独占一行 */const head=document.querySelector('#page-chat .tc-chat-head');if(head)head.insertBefore(bar,$('tc-busy'));else{const list=$('tc-messages');list.parentNode.insertBefore(bar,list);}}
    const dm=channel.startsWith('dm:'),list=dm?dmMembers().filter(m=>'dm:'+m.id===channel):agents().filter(a=>a.nodeId).map(a=>({...members().find(m=>m.id===a.memberId),id:a.id,memberId:a.memberId,name:a.name})).filter(m=>m.kind);const key=channel+'#'+list.map(m=>{const st=memberState(m);return m.id+m.name+st.k+st.t;}).join('|');
    if(key===lastStatusKey)return;lastStatusKey=key;bar.replaceChildren();bar.hidden=!list.length;
    for(const m of list){const st=memberState(m),chip=el('div',null,'tc-schip s-'+st.k);chip.title=m.name+'：'+st.t;const w=el('span',null,'tc-av-wrap');w.append(avatar(m.id));w.append(el('i',null,'tc-sdot s-'+st.k));chip.append(w,el('span',m.name,'tc-schip-name'),el('span',st.t,'tc-schip-state'));
      if(!dm)chip.onclick=()=>openChat('dm:'+m.id);bar.append(chip);}}
  const seenMsgs=new Map();let lastChatLen='';
  /* reply-task: 和 Chat 一样，在 AI 这次回复的最上面显示它的任务卡（数据来自 canvas-console 快照里的 Bridge 任务卡），跟着消息滚动 */
  const rtOpen=new Set();
  (()=>{if(document.getElementById('tc-rt-style'))return;const st=document.createElement('style');st.id='tc-rt-style';st.nonce=document.querySelector('script[nonce]')?.nonce||'';st.textContent=`
.tc-rt{margin:2px 0 6px;border:1px solid var(--vscode-widget-border,rgba(128,128,128,.28));border-radius:6px;background:var(--vscode-editorWidget-background,#252526);overflow:hidden;max-width:100%}
.tc-rt.is-awaiting{border-color:color-mix(in srgb,#e68214 50%,var(--vscode-widget-border,rgba(128,128,128,.28)))}
.tc-rt-head{display:flex;align-items:center;gap:8px;height:30px;padding:0 10px;cursor:pointer;user-select:none;font-size:12px;color:var(--vscode-foreground)}
.tc-rt-head:hover{background:var(--vscode-list-hoverBackground,rgba(90,93,94,.18))}
.tc-rt-head:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
.tc-rt-dot{flex:none;width:8px;height:8px;border-radius:50%;background:#e2b93d}
.tc-rt.is-running .tc-rt-dot{animation:tc-rt-pulse 1.2s ease-in-out infinite}
.tc-rt.is-awaiting .tc-rt-dot{background:#e68214}.tc-rt.is-done .tc-rt-dot{background:#3fb950}
@keyframes tc-rt-pulse{50%{opacity:.35}}
.tc-rt-tag{flex:none;font-size:11px;line-height:16px;padding:0 6px;border-radius:3px;font-weight:600;color:#e2b93d;background:color-mix(in srgb,#e2b93d 14%,transparent)}
.tc-rt.is-awaiting .tc-rt-tag{color:#e68214;background:color-mix(in srgb,#e68214 16%,transparent)}.tc-rt.is-done .tc-rt-tag{color:#3fb950;background:color-mix(in srgb,#3fb950 14%,transparent)}
.tc-rt-cur{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tc-rt-track{flex:none;width:40px;height:3px;border-radius:2px;background:color-mix(in srgb,var(--vscode-foreground) 16%,transparent);overflow:hidden}
.tc-rt-fill{height:100%;background:#e2b93d}.tc-rt.is-awaiting .tc-rt-fill{background:#e68214}.tc-rt.is-done .tc-rt-fill{background:#3fb950}
.tc-rt-count{flex:none;font-size:11px;font-variant-numeric:tabular-nums;color:var(--vscode-descriptionForeground)}
.tc-rt-chev{flex:none;width:10px;height:10px;color:var(--vscode-descriptionForeground);transition:transform .14s}
.tc-rt.open .tc-rt-chev{transform:rotate(180deg)}
.tc-rt-body{display:none;max-height:240px;overflow-x:hidden;overflow-y:auto;padding:4px 6px 6px;border-top:1px solid var(--vscode-widget-border,rgba(128,128,128,.22))}
.tc-rt.open .tc-rt-body{display:block}
.tc-rt-title{display:flex;justify-content:space-between;gap:8px;padding:2px 4px 4px;font-size:11px;font-weight:600;color:var(--vscode-descriptionForeground)}
.tc-rt-title span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tc-rt-item{display:flex;align-items:flex-start;gap:7px;padding:3px 4px;border-radius:4px;font-size:12px;line-height:17px;color:var(--vscode-foreground)}
.tc-rt-item.s-in_progress{background:color-mix(in srgb,#e2b93d 10%,transparent)}.tc-rt-item.s-completed{color:var(--vscode-descriptionForeground)}
.tc-rt-ic{flex:none;width:8px;height:8px;margin-top:5px;border-radius:50%;border:1.5px solid var(--vscode-descriptionForeground)}
.tc-rt-item.s-completed .tc-rt-ic{background:#3fb950;border-color:#3fb950}.tc-rt-item.s-in_progress .tc-rt-ic{border-color:#e2b93d;background:color-mix(in srgb,#e2b93d 45%,transparent)}.tc-rt-item.s-blocked .tc-rt-ic{border-color:#e68214;background:#e68214}
.tc-rt-label{flex:1 1 auto;min-width:0;overflow-wrap:anywhere;word-break:break-word}`;document.head.append(st);})();
  function aiTaskOf(from){if(!String(from).startsWith('ai:'))return null;const name=String(from).slice(3),a=(window.__ocCvSnap?.ais||[]).find(x=>x&&x.name===name),c=a?.card;if(!c||!Array.isArray(c.todos)||!c.todos.length)return null;const active=c.state==='running'||c.state==='awaiting_user'||!!c.question||c.todos.some(t=>t.status==='in_progress'||t.status==='blocked');return active?c:null;}
  function aiTaskSig(chat){return [...new Set(chat.map(m=>m.from).filter(f=>String(f).startsWith('ai:')))].map(f=>{const c=aiTaskOf(f);return c?f+'='+c.id+'/'+(c.revision||0)+'/'+c.state+'/'+(c.question||'')+'/'+c.todos.map(t=>t.status+t.title).join('|'):f+'=-';}).join(';');}
  function replyTaskCard(c){const todos=c.todos,done=todos.filter(t=>t.status==='completed').length,total=todos.length,awaiting=c.state==='awaiting_user'||!!c.question,allDone=done===total&&!awaiting,step=todos.find(t=>t.status==='in_progress')||todos.find(t=>t.status==='blocked')||todos.find(t=>t.status==='pending')||todos.at(-1),head=awaiting&&c.question?'等待回复：'+c.question:String(step?.title||c.title||'正在执行任务');
    const box=el('div',null,'tc-rt'+(awaiting?' is-awaiting':allDone?' is-done':' is-running')+(rtOpen.has(c.id)?' open':'')),h=el('div',null,'tc-rt-head');h.setAttribute('role','button');h.tabIndex=0;h.setAttribute('aria-expanded',String(rtOpen.has(c.id)));
    const cur=el('span',head,'tc-rt-cur');cur.title=head;const tr=el('span',null,'tc-rt-track'),fi=el('span',null,'tc-rt-fill');fi.style.display='block';fi.style.width=(total?Math.round(done/total*100):0)+'%';tr.append(fi);
    const chev=svg('svg',{viewBox:'0 0 16 16',class:'tc-rt-chev','aria-hidden':'true'});chev.append(svg('path',{d:'M3.5 6l4.5 4.5L12.5 6',fill:'none',stroke:'currentColor','stroke-width':'1.5'}));
    h.append(el('span',null,'tc-rt-dot'),el('span',awaiting?'待回复':allDone?'已完成':'进行中','tc-rt-tag'),cur,tr,el('span',done+'/'+total,'tc-rt-count'),chev);
    const body=el('div',null,'tc-rt-body');if(c.title){const t=el('div',null,'tc-rt-title');t.append(el('span',String(c.title)),el('span',done+'/'+total));body.append(t);}
    todos.forEach((t,i)=>{const it=el('div',null,'tc-rt-item s-'+(t.status||'pending'));it.append(el('span',null,'tc-rt-ic'),el('span',(i+1)+'. '+String(t.title||t.id||''),'tc-rt-label'));body.append(it);});
    const toggle=e=>{e.preventDefault();e.stopPropagation();const open=!box.classList.contains('open');box.classList.toggle('open',open);h.setAttribute('aria-expanded',String(open));if(open)rtOpen.add(c.id);else rtOpen.delete(c.id);};
    h.addEventListener('click',toggle);h.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')toggle(e);});box.append(h,body);return box;}
  // ===== 图片缓存、Lightbox 大图查看器、消息附件与交付物卡片、N Files Changed、行内确认与问答卡片 =====
  const imgUrlCache=new Map(),imgLoading=new Map();
  function loadCollabImageInto(imgEl,filePath){
    const key=String(filePath||'').trim();if(!key)return;
    if(key.startsWith('data:image/')||key.startsWith('blob:')){imgEl.src=key;return;}
    if(imgUrlCache.has(key)){imgEl.src=imgUrlCache.get(key);return;}
    let p=imgLoading.get(key);
    if(!p){
      p=api('teamReadImage',{path:key,channel}).then(r=>{
        if(r?.dataUrl){if(imgUrlCache.size>80)imgUrlCache.delete(imgUrlCache.keys().next().value);imgUrlCache.set(key,r.dataUrl);return r.dataUrl;}
        return '';
      }).catch(()=>'').finally(()=>imgLoading.delete(key));
      imgLoading.set(key,p);
    }
    p.then(url=>{if(url&&imgEl.isConnected)imgEl.src=url;});
  }
  function imageGroup(items){
    const group=[], seen=new Set();
    for(const a of items||[]){const src=a.dataUrl||a.path;if(!src||seen.has(src)||!(a.kind==='image'||ocIsImg(a.path||a.name)||/^image\//i.test(a.mimeType||'')))continue;
      seen.add(src);group.push({src,title:a.title||a.name||ocBaseName(a.path)});}
    return group;
  }
  function openLightbox(srcOrPath,title,group=[]){
    const host=$('tc-img-lightbox');if(!host)return;
    host.hidden=false;host.replaceChildren();
    let zoom=1,panX=0,panY=0,draggingImg=null;
    const stage=el('div',null,'tc-lb-stage');
    const img=document.createElement('img');img.className='tc-lb-img';img.alt=title||'预览图片';
    const applyTf=()=>{img.style.transform=`translate(${panX}px,${panY}px) scale(${zoom})`;};
    loadCollabImageInto(img,srcOrPath);
    stage.append(img);
    const bar=el('div',null,'tc-lb-bar');
    const index=group.findIndex(item=>item.src===srcOrPath);
    const jump=delta=>{const next=index>=0?group[index+delta]:null;if(next)openLightbox(next.src,next.title,group);};
    const nameSpan=el('span',title||ocBaseName(srcOrPath),'tc-lb-title');
    const mk=(lbl,fn)=>{const b=el('button',lbl,'tc-ghost');b.type='button';b.onclick=e=>{e.stopPropagation();fn();};return b;};
    bar.append(
      ...(index>0?[mk('‹ 上一个',()=>jump(-1))]:[]), nameSpan,
      ...(index>=0&&index+1<group.length?[mk('下一个 ›',()=>jump(1))]:[]),
      el('span',null,'tc-grow'),
      mk('－',()=>{zoom=Math.max(0.25,+(zoom*0.8).toFixed(2));applyTf();}),
      mk('1:1',()=>{zoom=1;panX=0;panY=0;applyTf();}),
      mk('＋',()=>{zoom=Math.min(8,+(zoom*1.25).toFixed(2));applyTf();}),
      ...(srcOrPath&&!String(srcOrPath).startsWith('data:')?[
        mk('复制路径',()=>{navigator.clipboard?.writeText(ocDecodePath(srcOrPath));}),
        mk('在编辑器打开',()=>{vscode.postMessage({type:'canvas',id:'lb_'+Date.now(),action:'openFile',input:{path:ocDecodePath(srcOrPath)}});})
      ]:[]),
      mk('✕ 关闭',()=>{host.hidden=true;host.replaceChildren();})
    );
    let lbRaf=0;
    const scheduleLbTf=()=>{if(!lbRaf)lbRaf=requestAnimationFrame(()=>{lbRaf=0;applyTf();});};
    stage.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.min(8,Math.max(0.25,+(zoom*(e.deltaY<0?1.15:0.87)).toFixed(2)));scheduleLbTf();},{passive:false});
    img.addEventListener('pointerdown',e=>{e.preventDefault();draggingImg={x:e.clientX-panX,y:e.clientY-panY};img.setPointerCapture?.(e.pointerId);});
    img.addEventListener('pointermove',e=>{if(!draggingImg)return;panX=e.clientX-draggingImg.x;panY=e.clientY-draggingImg.y;scheduleLbTf();});
    img.addEventListener('pointerup',()=>{if(lbRaf){cancelAnimationFrame(lbRaf);lbRaf=0;applyTf();}draggingImg=null;});
    host.onclick=e=>{if(e.target===host||e.target===stage){host.hidden=true;host.replaceChildren();}};
    host.append(bar,stage);host.tabIndex=-1;host.focus({preventScroll:true});
    host.onkeydown=e=>{if(e.altKey||e.metaKey||e.ctrlKey)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();e.stopPropagation();jump(e.key==='ArrowLeft'?-1:1);}else if(e.key==='Escape'){e.stopPropagation();host.hidden=true;host.replaceChildren();}};
  }
  function renderMsgAttachments(atts){
    if(!Array.isArray(atts)||!atts.length)return null;
    const wrap=el('div',null,'tc-msg-atts');wrap.dataset.previewGroup='attachments';
    for(const a of atts){
      const isImg=a.kind==='image'||ocIsImg(a.path||a.name)||/^image\//i.test(a.mimeType||'');
      if(isImg&&(a.path||a.dataUrl)){
        const card=el('div',null,'tc-msg-imgcard');
        const img=document.createElement('img');img.alt=a.name||'图片';img.loading='lazy';
        loadCollabImageInto(img,a.dataUrl||a.path);
        card.append(img,el('span',a.name||ocBaseName(a.path),'tc-msg-imgcap'));
        card.onclick=()=>openLightbox(a.dataUrl||a.path,a.name||ocBaseName(a.path),imageGroup(atts));
        wrap.append(card);
      }else{
        const chip=ocFileChip(a.path||a.name,a.name||ocBaseName(a.path));
        if(!a.path){chip.removeAttribute('href');chip.classList.remove('tc-md-link');}
        wrap.append(chip);
      }
    }
    return wrap;
  }
  function renderArtifacts(arts){
    if(!Array.isArray(arts)||!arts.length)return null;
    const wrap=el('div',null,'tc-artifacts');
    for(const a of arts){
      const isImg=a.kind==='image'||ocIsImg(a.path);
      const card=el('div',null,'tc-artifact-card'+(isImg?' is-img':''));
      if(isImg){
        const img=document.createElement('img');img.className='tc-artifact-thumb';img.alt=a.title||a.name||'图片';
        loadCollabImageInto(img,a.path);
        card.append(img);
      }
      const meta=el('div',null,'tc-artifact-meta');
      meta.append(ocFileIcon(a.path),el('span',a.title||a.name||ocBaseName(a.path),'tc-artifact-name'),el('span','交付文件','tc-artifact-badge'));
      card.append(meta);
      card.title=(a.path||'')+'\n点击预览 · 中键在编辑器打开';
      card.onclick=e=>{e.stopPropagation();if(isImg)openLightbox(a.path,a.title||a.name,imageGroup(arts));else vscode.postMessage({type:'canvas',id:'pv_'+Date.now(),action:'previewFile',input:{path:a.path,list:arts.map(x=>x.path).filter(Boolean)}});};
      card.onauxclick=e=>{if(e.button===1){e.preventDefault();vscode.postMessage({type:'canvas',id:'op_'+Date.now(),action:'openFile',input:{path:a.path}});}};
      wrap.append(card);
    }
    return wrap;
  }
  const changedOpenSet=new Set(),relatedShutSet=new Set(),relatedExpandedSet=new Set();
  function renderChangedFiles(msg){
    const files=msg?.changedFiles;
    if(!Array.isArray(files)||!files.length)return null;
    const totalAdd=files.reduce((s,f)=>s+(Number(f.added??f.add)||0),0);
    const totalDel=files.reduce((s,f)=>s+(Number(f.removed??f.del)||0),0);
    const key='chg:'+(msg.id||msg.time);
    const det=el('details',null,'tc-changed-bar');det.open=changedOpenSet.has(key);
    det.addEventListener('toggle',()=>{if(det.open)changedOpenSet.add(key);else changedOpenSet.delete(key);});
    const sum=el('summary',null,'tc-changed-sum');
    const chev=el('span',null,'tc-changed-chev');chev.innerHTML='<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg>';
    sum.append(
      el('span',null,'tc-changed-ico'),
      el('strong',`${files.length} 个文件已更改`,'tc-changed-title'),
      el('span',`+${totalAdd}`,'tc-diff-add'),
      el('span',`-${totalDel}`,'tc-diff-del'),
      chev
    );
    const body=el('div',null,'tc-changed-list');
    for(const f of files){
      const row=el('div',null,'tc-changed-row');
      const st=f.status||f.action||'modified';
      const stBadge=el('span',st==='added'?'A':st==='deleted'?'D':'M','tc-changed-st st-'+st);
      const nm=el('span',f.relPath||ocBaseName(f.path),'tc-changed-path');nm.title=f.path||'';
      const diffBtn=el('button','查看 Diff','tc-ghost small');diffBtn.type='button';
      diffBtn.onclick=e=>{e.stopPropagation();act('teamOpenDiff',{messageId:msg.id,path:f.path,channel},diffBtn).catch(()=>{});};
      row.append(stBadge,nm,el('span',`+${Number(f.added??f.add)||0}`,'tc-diff-add'),el('span',`-${Number(f.removed??f.del)||0}`,'tc-diff-del'),diffBtn);
      row.onclick=()=>act('teamOpenDiff',{messageId:msg.id,path:f.path,channel}).catch(()=>{});
      body.append(row);
    }
    det.append(sum,body);
    return det;
  }
  function extractRelatedFiles(msg,bodyText){
    const exclude=new Set();
    for(const f of [...(msg?.changedFiles||[]),...(msg?.artifacts||[])]){
      const p=String(f?.path||'').trim().toLowerCase();if(p)exclude.add(p);
      const r=String(f?.relPath||f?.name||'').trim().toLowerCase();if(r)exclude.add(r);
    }
    const items=[],seen=new Set();
    const push=(rawPath,relHint='')=>{
      const raw=String(rawPath||'').trim();if(!raw||raw.length>400)return;
      const dec=ocDecodePath(raw);
      if(!/\.[A-Za-z0-9]{1,10}$/.test(dec)||/^https?:\/\//i.test(raw))return;
      const k=dec.toLowerCase(),bn=ocBaseName(dec).toLowerCase();
      if(!bn||seen.has(k)||exclude.has(k)||exclude.has(bn))return;
      seen.add(k);
      items.push({path:dec,name:ocBaseName(dec),rel:relHint||''});
    };
    if(Array.isArray(msg?.relatedFiles)){
      for(const f of msg.relatedFiles){if(f&&typeof f==='object')push(f.path||f.relPath,f.relPath||'');else if(typeof f==='string')push(f);}
    }
    if(Array.isArray(msg?.trace)){
      for(const it of msg.trace){
        if(!it||it.k!=='tool'||!it.input)continue;
        try{
          const obj=typeof it.input==='string'?JSON.parse(it.input):it.input;
          if(obj&&typeof obj==='object'){
            for(const k of ['path','filePath','file_path','file','target_file']){if(typeof obj[k]==='string')push(obj[k]);}
            for(const k of ['paths','files']){if(Array.isArray(obj[k]))for(const x of obj[k])push(typeof x==='string'?x:x?.path||x?.filePath);}
          }
        }catch{}
      }
    }
    const text=String(bodyText||'');
    for(const m of text.matchAll(/\[[^\]\n]+\]\(((?:file:\/\/\/|[A-Za-z]:[\\/])[^)\s]+)\)/g))push(m[1]);
    return items.slice(0,24);
  }
  function renderRelatedFiles(msg,bodyText){
    const files=extractRelatedFiles(msg,bodyText);
    if(!files.length)return null;
    const key='rel:'+(msg.id||msg.time);
    const det=el('details',null,'tc-related-card');
    det.open=!relatedShutSet.has(key);
    det.addEventListener('toggle',()=>{if(det.open)relatedShutSet.delete(key);else relatedShutSet.add(key);});
    const sum=el('summary',null,'tc-related-bar');
    const left=el('span',null,'tc-related-bar-left');
    left.append(el('span',null,'tc-related-ico'),el('span','相关文件'),el('span',String(files.length),'tc-related-count'));
    const chev=el('span',null,'tc-related-chev');chev.innerHTML='<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l4 4 4-4"/></svg>';
    sum.append(left,chev);
    const pills=el('div',null,'tc-related-pills');
    const expanded=relatedExpandedSet.has(key);
    const limit=expanded?files.length:6;
    const paintPills=()=>{
      pills.replaceChildren();
      const showAll=relatedExpandedSet.has(key);
      const list=showAll?files:files.slice(0,6);
      for(const f of list){
        const btn=el('button',null,'tc-related-pill');btn.type='button';
        btn.title=(f.path||f.name)+'\n左键预览 · 中键在编辑器打开';
        btn.append(ocFileIcon(f.path||f.name),el('span',f.name,'tc-related-pill-name'));
        btn.onclick=e=>{e.stopPropagation();if(ocIsImg(f.path))openLightbox(f.path,f.name);else vscode.postMessage({type:'canvas',id:'pv_'+Date.now(),action:'previewFile',input:{path:f.path,list:files.map(x=>x.path)}});};
        btn.onauxclick=e=>{if(e.button===1){e.preventDefault();vscode.postMessage({type:'canvas',id:'op_'+Date.now(),action:'openFile',input:{path:f.path}});}};
        pills.append(btn);
      }
      if(!showAll&&files.length>6){
        const more=el('button',`+${files.length-6} 更多`,'tc-related-more');more.type='button';
        more.onclick=e=>{e.stopPropagation();relatedExpandedSet.add(key);paintPills();};
        pills.append(more);
      }else if(showAll&&files.length>6){
        const less=el('button','收起','tc-related-more');less.type='button';
        less.onclick=e=>{e.stopPropagation();relatedExpandedSet.delete(key);paintPills();};
        pills.append(less);
      }
    };
    void limit;paintPills();
    det.append(sum,pills);
    return det;
  }
  function renderInterruptedBar(msg){
    if(!msg?.interrupted)return null;
    const bar=el('div',null,'tc-interrupted-bar');
    bar.append(el('span','⏸ 本轮回复已中断，可从断点继续完成剩余操作','tc-interrupted-txt'));
    const btn=el('button','▶ 继续执行','tc-primary small');btn.type='button';
    btn.onclick=()=>act('teamContinueTurn',{channel,messageId:msg.id},btn).catch(()=>{});
    bar.append(btn);
    return bar;
  }
  // ===== Chat 同款本轮用量格式化 + 悬浮明细面板 + 回复底部图标操作栏 =====
  const tcUsageNum=v=>typeof v==='number'&&Number.isFinite(v)&&v>0?v:0;
  function tcCompactTok(v){
    const n=Math.round(tcUsageNum(v));
    const sc=c=>c>=100?String(Math.round(c)):String(Math.round(c*10)/10);
    if(n<1e3)return String(n);
    if(n<1e6)return sc(n/1e3)+'K';
    return sc(n/1e6)+'M';
  }
  const tcExactTok=v=>Math.round(tcUsageNum(v)).toLocaleString('en-US')+' tok';
  const tcFmtTps=v=>{const c=Math.max(0,typeof v==='number'&&Number.isFinite(v)?v:0);return c>=10?String(Math.round(c)):String(Math.round(c*10)/10);};
  const tcShortDur=ms=>{const n=tcUsageNum(ms);if(n<60e3)return (Math.round(n/100)/10)+'秒';return dshDur(n);};
  function tcUsageTotal(u){
    if(!u||typeof u!=='object'||u.duty)return 0;
    const t=tcUsageNum(u.total);if(t>0)return t;
    const sum=tcUsageNum(u.input)+tcUsageNum(u.cacheRead)+tcUsageNum(u.cacheWrite)+tcUsageNum(u.output);
    return sum>0?sum:tcUsageNum(u.used);
  }
  function tcCacheHit(u){
    if(!u||typeof u!=='object')return '';
    const prompt=tcUsageNum(u.input)+tcUsageNum(u.cacheRead)+tcUsageNum(u.cacheWrite);
    const cr=tcUsageNum(u.cacheRead);
    if(!prompt||!cr)return '';
    const pct=cr/prompt*100;
    return (pct>=99.95&&cr<prompt?'99.9':(Math.round(pct*10)/10))+'%';
  }
  function tcCostText(u){
    if(!u||typeof u!=='object'||u.duty)return '';
    if(tcUsageNum(u.credits)>0){
      const c=Number(u.credits);
      return `-${c>=10?Math.round(c):Math.round(c*100)/100} 积分`;
    }
    if(tcUsageNum(u.costUsd)>0){
      return `$${Number(u.costUsd).toLocaleString('en-US',{maximumSignificantDigits:4})}`;
    }
    return '';
  }
  let usagePopoverEl=null,usagePopoverTimer=0;
  function tcHideUsagePopover(immediate){
    clearTimeout(usagePopoverTimer);
    if(immediate){usagePopoverEl?.remove();usagePopoverEl=null;return;}
    usagePopoverTimer=setTimeout(()=>{usagePopoverEl?.remove();usagePopoverEl=null;},140);
  }
  function buildUsagePanel(usage,msg){
    const panel=el('div',null,'tc-usage-panel');
    const total=tcUsageTotal(usage);
    const models=Array.isArray(usage.models)&&usage.models.length?usage.models.filter(Boolean).join(', '):(usage.model||'');
    const route=models?(usage.provider?`${usage.provider} / ${models}`:models):(usage.provider||'');
    const addRows=(rows)=>{
      const valid=rows.filter(([,v])=>v!==undefined&&v!=='');
      if(!valid.length)return;
      const dl=el('dl',null,'tc-usage-dl');
      for(const [k,v,sub] of valid){
        dl.append(el('dt',k));
        const dd=el('dd',v);
        if(sub)dd.append(el('span',sub,'tc-usage-sub'));
        dl.append(dd);
      }
      panel.append(dl);
    };
    if(total>0){
      const title=el('div',null,'tc-usage-panel-title');
      const tl=el('span',null,'tc-usage-panel-tl');
      tl.append(el('span',null,'tc-usage-ico'),el('span','本轮用量'));
      title.append(tl,el('span',(usage.estimatedTokens?'≈':'')+tcExactTok(total),'tc-usage-panel-val'));
      panel.append(title,el('div',null,'tc-usage-panel-rule'));
      const repNote=usage.estimatedTokens?'网关估算（上游未返回官方计数）':(tcUsageNum(usage.steps)>tcUsageNum(usage.reportedSteps)&&tcUsageNum(usage.reportedSteps)>0?`${usage.reportedSteps} / ${usage.steps} 步`:usage.partial?'仅包含已回报的分项':'');
      addRows([
        ['提供方 / 模型',route],
        ['Token 回报',repNote],
        ['缓存命中',tcCacheHit(usage)],
        ['未缓存输入',tcUsageNum(usage.input)>0?tcExactTok(usage.input):''],
        ['缓存读取',tcUsageNum(usage.cacheRead)>0?tcExactTok(usage.cacheRead):''],
        ['缓存写入',tcUsageNum(usage.cacheWrite)>0?tcExactTok(usage.cacheWrite):''],
        ['输出',tcUsageNum(usage.output)>0?tcExactTok(usage.output):'',tcUsageNum(usage.reasoning)>0?`（其中推理 ${tcExactTok(usage.reasoning)}）`:''],
        ['实际消耗',tcCostText(usage)]
      ]);
    }
    const durMs=tcReplyMs(msg)??(tcUsageNum(usage.durationMs)||null);
    const perfRows=[
      ['输出速度',tcUsageNum(usage.tps)>0?`${tcFmtTps(usage.tps)} tok/s`:''],
      ['首 token',tcUsageNum(usage.ttftMs)>0?`${tcShortDur(usage.ttftMs)}${tcUsageNum(usage.ttftCount)>1?'（平均）':''}`:''],
      ['模型用时',tcUsageNum(usage.llmMs)>0?tcShortDur(usage.llmMs):''],
      ['工具调用用时',tcUsageNum(usage.toolMs)>0?tcShortDur(usage.toolMs):''],
      ['本轮用时',durMs?turnDur(durMs):''],
      ['步数',tcUsageNum(usage.steps)>0?String(usage.steps):'']
    ];
    if(perfRows.some(([,v])=>v)){
      panel.append(el('div','性能','tc-usage-panel-sec'));
      addRows(perfRows);
    }
    return panel;
  }
  function tcShowUsagePopover(anchor,usage,msg){
    clearTimeout(usagePopoverTimer);
    usagePopoverEl?.remove();
    const pop=el('div',null,'tc-usage-popover');
    pop.append(buildUsagePanel(usage,msg));
    pop.addEventListener('mouseenter',()=>clearTimeout(usagePopoverTimer));
    pop.addEventListener('mouseleave',()=>tcHideUsagePopover(false));
    document.body.append(pop);
    usagePopoverEl=pop;
    const b=anchor.getBoundingClientRect(),W=window.innerWidth,H=window.innerHeight;
    const pw=pop.offsetWidth||280,ph=pop.offsetHeight||200;
    let left=Math.min(W-pw-8,Math.max(8,b.right-pw));
    let top=b.top-ph-8;
    if(top<8)top=Math.min(H-ph-8,b.bottom+8);
    pop.style.left=Math.round(left)+'px';
    pop.style.top=Math.round(top)+'px';
  }
  document.addEventListener('scroll',()=>tcHideUsagePopover(true),true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&usagePopoverEl)tcHideUsagePopover(true);});
  function appendUsageDetails(container,usage,msg,opts={}){
    const durMs=opts.liveStart?null:(tcReplyMs(msg)??(tcUsageNum(usage?.durationMs)||null));
    const fullTime=tcFullTime(msg?.time);
    const sep=()=>{if(container.childElementCount>0)container.append(el('span','·','tc-fdet-sep'));};
    if(opts.liveStart){
      const run=el('span',null,'tc-fdet-elapsed');
      run.append('用时 ',liveTime(opts.liveStart));
      container.append(run);
    }else if(durMs!==null){
      const d=el('span','用时 '+turnDur(durMs),'tc-fdet-elapsed');
      if(fullTime)d.title='完成于 '+fullTime;
      container.append(d);
    }
    const total=tcUsageTotal(usage);
    if(total>0){
      sep();
      const pill=el('span',null,'tc-turn-usage-pill');
      pill.tabIndex=0;pill.setAttribute('role','button');
      pill.setAttribute('aria-label','本轮用量 '+tcExactTok(total));
      const lbl=`${usage.partial?'已回报':'用量'} ${usage.estimatedTokens?'≈':''}${tcCompactTok(total)} tok`;
      pill.append(el('span',null,'tc-usage-ico'),el('span',lbl,'tc-turn-usage-lbl'));
      pill.addEventListener('mouseenter',()=>tcShowUsagePopover(pill,usage,msg));
      pill.addEventListener('mouseleave',()=>tcHideUsagePopover(false));
      pill.addEventListener('focus',()=>tcShowUsagePopover(pill,usage,msg));
      pill.addEventListener('blur',()=>tcHideUsagePopover(false));
      container.append(pill);
      const cost=tcCostText(usage);
      if(cost){sep();container.append(el('span',cost,'tc-fdet-cost'));}
      if(tcUsageNum(usage.tps)>0){sep();container.append(el('span',`${tcFmtTps(usage.tps)} tok/s`,'tc-fdet-meta'));}
    }
  }
  let editingMsgId=null;
  function renderMsgFooter(msg,isLastTurn){
    if(!msg?.id||msg.kind==='task'||msg.from==='system')return null;
    const mine=msg.from==='user';
    const foot=el('div',null,'tc-msg-footer'+(mine?' is-mine':' is-reply')+(isLastTurn?' is-last':''));
    const acts=el('div',null,'tc-footer-actions');
    const mkIcon=(ico,title,fn,extraCls='')=>{
      const b=el('button',null,'tc-fbtn '+(ico?('ci-'+ico):'')+(extraCls?' '+extraCls:''));
      b.type='button';b.title=title;b.setAttribute('aria-label',title);
      b.onclick=e=>{e.stopPropagation();fn(b);};
      return b;
    };
    if(mine){
      acts.append(
        mkIcon('copy','复制消息内容',b=>{navigator.clipboard?.writeText(String(msg.text||''));b.classList.add('is-copied');setTimeout(()=>b.classList.remove('is-copied'),1300);}),
        mkIcon('edit','编辑此消息并重新发送',()=>{editingMsgId=msg.id;lastChatKey='';drawChat();}),
        mkIcon('trash','删除这条消息',b=>act('teamMsgAction',{op:'delete',channel,messageId:msg.id},b).catch(()=>{}),'is-danger')
      );
      foot.append(acts);
      return foot;
    }
    const regenBtn=mkIcon('refresh','重新生成本轮回复',b=>act('teamMsgAction',{op:'regen',channel,messageId:msg.id},b).catch(()=>{}));
    const copyBtn=mkIcon('copy','复制回复',b=>{navigator.clipboard?.writeText(String(msg.text||''));b.classList.add('is-copied');setTimeout(()=>b.classList.remove('is-copied'),1300);});
    const upBtn=mkIcon('thumbsup','有帮助',b=>{
      const next=msg.vote==='up'?'':'up';
      act('teamMsgAction',{op:'vote',channel,messageId:msg.id,vote:next},b).catch(()=>{});
    },msg.vote==='up'?'is-active':'');
    const downBtn=mkIcon('thumbsdown','没帮助',b=>{
      const next=msg.vote==='down'?'':'down';
      act('teamMsgAction',{op:'vote',channel,messageId:msg.id,vote:next},b).catch(()=>{});
    },msg.vote==='down'?'is-active':'');
    const moreBtn=mkIcon('ellipsis','更多操作',b=>{
      if(tcMenuRoot){tcMenuClose();return;}
      tcMenu(b,[
        {label:'复制完整回复',run:()=>{navigator.clipboard?.writeText(String(msg.text||''));}},
        {label:'引用到输入框',run:()=>{const q=String(msg.text||'').trim().split(/\r?\n/).slice(0,4).map(l=>'> '+l).join('\n');if(q)insert(q+'\n\n');}},
        {label:'从此处新建分支对话',run:()=>act('teamMsgAction',{op:'fork',channel,messageId:msg.id}).then(r=>{if(r?.channel)openChat(r.channel);}).catch(()=>{})},
        '-',
        {label:'删除这条消息',danger:true,run:()=>act('teamMsgAction',{op:'delete',channel,messageId:msg.id}).catch(()=>{})}
      ]);
    });
    acts.append(regenBtn,copyBtn,upBtn,downBtn,moreBtn);
    foot.append(acts);
    const details=el('div',null,'tc-footer-details');
    appendUsageDetails(details,msg.usage||null,msg);
    if(details.childElementCount>0)foot.append(details);
    return foot;
  }
  // 行内工具审批卡片 & bridge_ask_user 问答卡片（常驻 #tc-inline-dock，按 id 增量更新不丢焦点）
  const dockCards=new Map();
  function drawInlineDock(){
    const dock=$('tc-inline-dock');if(!dock)return;
    const all=Array.isArray(team().pendingInteractions)?team().pendingInteractions:[];
    const items=all.filter(it=>it.channel===channel||(isSubCh(channel)&&it.channel===subOfCh(channel)?.channel));
    const keep=new Set(items.map(x=>x.id));
    for(const [id,node] of dockCards){if(!keep.has(id)){node.remove();dockCards.delete(id);}}
    if(!items.length){dock.hidden=true;return;}
    dock.hidden=false;
    for(const it of items){
      if(dockCards.has(it.id))continue;
      const card=it.kind==='confirm'?buildConfirmCard(it):buildAskUserCard(it);
      dockCards.set(it.id,card);
      dock.append(card);
    }
  }
  function buildConfirmCard(it){
    const card=el('div',null,'tc-inline-card tc-inline-confirm');
    const head=el('div',null,'tc-inline-head');
    head.append(el('span','🛡','tc-inline-ico'),el('strong',`${it.memberName||'成员'} 请求${it.what||'执行操作'}`),el('code',toolShort(it.toolName||''),'tc-inline-tool'));
    card.append(head);
    if(it.brief||it.detail){
      const det=el('details',null,'tc-inline-detail');det.open=true;
      det.append(el('summary',it.brief||'查看调用参数'),el('pre',it.detail||it.brief,'tc-trace-pre'));
      card.append(det);
    }
    const reasonInp=el('input',null,'tc-inline-reason');reasonInp.placeholder='拒绝原因或补充指示（可选）';
    const acts=el('div',null,'tc-inline-acts');
    const send=(decision,btn)=>act('teamInteractionRespond',{id:it.id,payload:{decision,reason:reasonInp.value.trim()}},btn).catch(()=>{});
    const bAllow=el('button','允许一次','tc-primary small');bAllow.type='button';bAllow.onclick=()=>send('allow',bAllow);
    const bSess=el('button','始终允许','tc-primary small');bSess.type='button';bSess.title='本对话中此类操作不再询问';bSess.onclick=()=>send('allow-session',bSess);
    acts.append(bAllow,bSess);
    if(it.category==='command'){
      const bProj=el('button','写入项目审批规则','tc-ghost');bProj.type='button';bProj.onclick=()=>send('allow-project',bProj);
      acts.append(bProj);
    }
    const bDeny=el('button','拒绝','tc-ghost tc-danger');bDeny.type='button';bDeny.onclick=()=>send('deny',bDeny);
    acts.append(el('span',null,'tc-grow'),bDeny);
    card.append(reasonInp,acts);
    return card;
  }
  function buildAskUserCard(it){
    const card=el('div',null,'tc-inline-card tc-inline-ask');
    const head=el('div',null,'tc-inline-head');
    head.append(el('span','❓','tc-inline-ico'),el('strong',`${it.memberName||'成员'} 向你提问`));
    card.append(head);
    if(it.title&&it.questions?.length>1)card.append(el('div',it.title,'tc-ask-lead'));
    const qs=Array.isArray(it.questions)&&it.questions.length?it.questions:[{id:'q_1',question:it.title||'请确认下一步做法',options:[],allow_custom:true}];
    const state=qs.map(q=>{
      const rec=q.options?.find(o=>o.recommended||o.id===q.recommended_option_id);
      return {selected:new Set(rec?[rec.id]:(q.options?.[0]?[q.options[0].id]:[])),custom:''};
    });
    const qWrap=el('div',null,'tc-ask-list');
    qs.forEach((q,qi)=>{
      const box=el('div',null,'tc-ask-q');
      box.append(el('div',(qs.length>1?`${qi+1}. `:'')+q.question,'tc-ask-qtitle'));
      if(q.recommendation)box.append(el('div','建议：'+q.recommendation,'tc-ask-recnote'));
      const optBox=el('div',null,'tc-ask-opts');
      const refreshOpts=()=>{
        [...optBox.children].forEach(ch=>{
          const oid=ch.dataset.oid;
          ch.classList.toggle('selected',state[qi].selected.has(oid));
        });
      };
      for(const opt of q.options||[]){
        const oRow=el('button',null,'tc-ask-opt'+(state[qi].selected.has(opt.id)?' selected':''));
        oRow.type='button';oRow.dataset.oid=opt.id;
        const top=el('div',null,'tc-ask-opt-top');
        top.append(el('span',q.multi_select?'☐':'○','tc-ask-bullet'),el('strong',opt.label));
        if(opt.recommended||opt.id===q.recommended_option_id)top.append(el('span','推荐','tc-ask-badge'));
        oRow.append(top);
        if(opt.description)oRow.append(el('div',opt.description,'tc-ask-opt-desc'));
        oRow.onclick=()=>{
          if(q.multi_select){if(state[qi].selected.has(opt.id))state[qi].selected.delete(opt.id);else state[qi].selected.add(opt.id);}
          else{state[qi].selected.clear();state[qi].selected.add(opt.id);}
          refreshOpts();
        };
        optBox.append(oRow);
      }
      box.append(optBox);
      if(q.allow_custom!==false){
        const cInp=el('input',null,'tc-ask-custom');
        cInp.placeholder=q.options?.length?'或直接输入自定义说明（填写后优先作为补充/自定义回答）…':'请输入你的回答…';
        cInp.oninput=()=>{state[qi].custom=cInp.value;};
        box.append(cInp);
      }
      qWrap.append(box);
    });
    card.append(qWrap);
    const acts=el('div',null,'tc-inline-acts');
    const submit=(useRec,btn)=>{
      const answers=qs.map((q,qi)=>{
        if(useRec){
          const rec=q.options?.find(o=>o.recommended||o.id===q.recommended_option_id)||q.options?.[0];
          return {question_id:q.id,question:q.question,selected_option_ids:rec?[rec.id]:[],selected_labels:rec?[rec.label]:[],answer:rec?rec.label:'同意推荐方案'};
        }
        const ids=[...state[qi].selected];
        const labels=ids.map(id=>q.options?.find(o=>o.id===id)?.label||id);
        const cust=state[qi].custom.trim();
        return {question_id:q.id,question:q.question,selected_option_ids:ids,selected_labels:labels,custom_text:cust||undefined,answer:[...labels,cust].filter(Boolean).join('；')||'已确认'};
      });
      act('teamInteractionRespond',{id:it.id,payload:{answers}},btn).catch(()=>{});
    };
    const bSub=el('button','提交回答','tc-primary small');bSub.type='button';bSub.onclick=()=>submit(false,bSub);
    acts.append(bSub);
    if(qs.some(q=>q.options?.some(o=>o.recommended||o.id===q.recommended_option_id))){
      const bRec=el('button','采纳推荐项','tc-ghost');bRec.type='button';bRec.onclick=()=>submit(true,bRec);
      acts.append(bRec);
    }
    const bCancel=el('button','取消','tc-ghost');bCancel.type='button';
    bCancel.onclick=()=>act('teamInteractionRespond',{id:it.id,payload:{cancelled:true}},bCancel).catch(()=>{});
    acts.append(el('span',null,'tc-grow'),bCancel);
    card.append(acts);
    return card;
  }

  window.__ocCollabRedrawChat=()=>{try{if(page==='chat'&&!isSubCh(channel))drawChat();}catch{}};
  function drawChat(){drawStatus();drawInlineDock();paintUsagePill();if(isSubCh(channel)){drawSubChat();return;}
    const list=$('tc-messages'),chat=team().chat.filter(m=>inChannel(m,channel)&&!streamHolds(m)),busy=data.team?.busy,key=channel+(busy&&busy.channel===channel?':live':':idle')+':'+chat.length+':'+(chat.at(-1)?.id||'')+':'+(editingMsgId||'')+':'+chat.map(m=>(m.vote||'')+':'+(m.usage?.total||m.usage?.used||0)+':'+(m.relatedFiles?.length||0)).join('|')+':'+chat.filter(m=>m.kind==='task').map(m=>{const t=(data.tasks||[]).find(x=>x.id===m.taskId);return m.taskId+(t?t.status+(t.ownerAgentId||'')+(t.activeAttemptId||'')+(t.revision||''):'-');}).join(',')+':'+members().filter(m=>!m.temporary&&!isSubagent(m)).map(m=>m.id+m.name).join(',')+':'+[...new Set(chat.map(m=>m.from))].map(f=>{const s=String(f).startsWith('sub:')?subs().find(x=>'sub:'+x.id===f):null,mm=members().find(x=>x.id===f);return f+speakerName(f)+(s?s.parentId+memberName(s.parentId):'')+(mm?roleName(mm.roleId):'');}).join(',')+':'+aiTaskSig(chat);
    const here=busy&&busy.channel===channel;$('tc-busy').textContent=here?`${busy.name} 正在输入…`:busy?`${busy.name} 正在别的会话回复…`:'';$('tc-busy').hidden=!busy;$('tc-stop').hidden=!(here&&composerHasContent());syncSendBtn();
    if(key===lastChatKey)return;lastChatKey=key;const atBottom=list.scrollHeight-list.scrollTop-list.clientHeight<60,keepTop=list.scrollTop,lenKey=channel+':'+chat.length,grew=lenKey!==lastChatLen;lastChatLen=lenKey;list.replaceChildren();
    if(!chat.length){const empty=el('div',null,'tc-chat-empty');const dm=channel.startsWith('dm:');empty.append(el('div','💬','tc-chat-empty-icon'),el('div',dm?'开始私聊':'说说要团队做什么','tc-chat-empty-title'),el('div',dm?'支持直接读写代码、运行命令、粘贴图片、输入 / 调用斜杠命令、输入 @ 引用文件与代码库。':'支持成员直接调用工具改代码跑命令，也兼容 #任务 派单；输入 / 打开斜杠命令，输入 @ 选择成员或引用 @codebase / @git / @文件。'));list.append(empty);}
    const rtLast=new Map();for(const x of chat)if(String(x.from).startsWith('ai:')&&x.kind!=='task')rtLast.set(x.from,x);
    let lastMemberMsgId=null;for(let i=chat.length-1;i>=0;i--){if(chat[i].from!=='user'&&chat[i].from!=='system'&&chat[i].kind!=='task'){lastMemberMsgId=chat[i].id;break;}}
    let prev=null,lastTgt=list;const folds=new Map(),plan=new Map();{let seg=[];const flush=live=>{if(!seg.length)return;let fin=-1;if(!live){for(let k=seg.length-1;k>=0;k--){const x=seg[k];if(x.from!=='system'&&x.kind!=='task'){fin=k;break;}}}const rest=seg.filter((_,k)=>k!==fin);if(rest.length&&(live||fin>=0)){const st={key:'turn:'+(seg[0].id||seg[0].time),live,disc:0,cmds:0,tasks:0,sys:0};for(const x of rest){if(x.kind==='task')st.tasks++;else if(x.from==='system')st.sys++;else{st.disc++;st.cmds+=splitCmds(x.text).cmds.length;}}for(const x of rest)plan.set(x,st);}seg=[];};for(const x of chat){if(x.from==='user'||x.aiPeerIncoming){flush(false);continue;}seg.push(x);}flush(!!(busy&&busy.channel===channel));}
    const tgtOf=m=>{const st=plan.get(m);if(!st)return list;let g=folds.get(st.key);if(!g){const parts=[];if(st.disc)parts.push(st.disc+' 条讨论');if(st.cmds)parts.push('执行了 '+st.cmds+' 条命令');if(st.tasks)parts.push(st.tasks+' 个任务');if(st.sys)parts.push(st.sys+' 条记录');g=foldBox((st.live?'正在协作':'协作过程')+(parts.length?' · '+parts.join(' · '):''),st.key,st.live);folds.set(st.key,g);list.append(g.el);}return g.body;};const seen=seenMsgs.get(channel)||{ready:false,ids:new Set()};seenMsgs.set(channel,seen);const fresh=m=>{const k=m.id||(m.time+m.from);const n=seen.ready&&!seen.ids.has(k);seen.ids.add(k);return n;};
    for(const m of chat){const tgt=tgtOf(m);if(tgt!==lastTgt){prev=null;lastTgt=tgt;}
      if(m.from==='system'){const line=el('div',m.text,'tc-sys'+(fresh(m)?' tc-new':''));if(m.to?.length)line.prepend(el('span','🔒 ','tc-lock'));tgt.append(line);prev=null;continue;}
      const mine=m.from==='user',isSub=String(m.from).startsWith('sub:'),isAiPeer=!!m.aiPeerIncoming||String(m.from).startsWith('ai:'),row=el('div',null,'tc-msg '+(mine?'mine':'member')+(isSub?' sub':'')+(isAiPeer?' ai-peer':'')),privKey=(m.to||[]).join(','),grouped=prev&&prev.from===m.from&&!!prev.aiPeerIncoming===!!m.aiPeerIncoming&&(prev.to||[]).join(',')===privKey&&new Date(m.time)-new Date(prev.time)<120000;
      if(grouped)row.classList.add('grouped');if(fresh(m)&&![...streams.values()].some(x=>x.done&&x.memberId===m.from&&x.channel===channel))row.classList.add('tc-new');
      const side=el('div',null,'tc-msg-side');if(!grouped)side.append(avatar(m.from));row.append(side);
      const col=el('div',null,'tc-msg-col');
      if(!grouped){const head=el('div',null,'tc-msg-head'),nm=el('strong',isAiPeer?(m.aiSender?.name||speakerName(m.from)):speakerName(m.from));if(isSub){const sid=String(m.from).slice(4);if(subs().some(x=>x.id===sid)){nm.className='tc-sub-link';nm.title='查看这个子代理的完整对话';nm.onclick=()=>openSub(sid);}}if(isAiPeer&&m.aiSender?.sessionId){nm.className='tc-sub-link';nm.title='点击跳转到发送方 AI 对话';nm.onclick=()=>act('teamOpenPeerSession',{target:m.aiSender}).catch(()=>{});}head.append(nm);
        if(isAiPeer){const rChip=el('button',`AI · ${m.aiSender?.surfaceLabel||'跨会话'} ↗`,'tc-msg-role ai-peer');rChip.type='button';rChip.title='来自其他 AI 会话（非本人发送）· 点击跳转';rChip.onclick=()=>act('teamOpenPeerSession',{target:m.aiSender||m.from}).catch(()=>{});head.append(rChip);}
        else if(isSub){const s=subs().find(x=>'sub:'+x.id===m.from);head.append(el('span',`${s?memberName(s.parentId):''} 的子代理`,'tc-msg-role sub'));}
        else{const member=members().find(x=>x.id===m.from);if(member)head.append(el('span',roleName(member.roleId),'tc-msg-role'));}
        if(m.to?.length){const names=m.to.filter(x=>x!=='user').map(memberName);head.append(el('span',names.length?`🔒 仅 ${names.join('、')} 可见`:'🔒 仅你可见','tc-priv'));}
        if(m.interject)head.append(el('span','插话','tc-priv'));
        head.append(...tcReplyMeta(m,false));col.append(head);}
      if(m.taskCard&&Array.isArray(m.taskCard.todos)&&m.taskCard.todos.length){col.append(replyTaskCard(m.taskCard));}
      else if(rtLast.get(m.from)===m){const rc=aiTaskOf(m.from);if(rc)col.append(replyTaskCard(rc));}
      if(editingMsgId===m.id&&mine){
        const edBox=el('div',null,'tc-msg-editbox');
        const ta=el('textarea',null,'tc-msg-editta');ta.rows=3;ta.value=String(m.text||'');
        const edActs=el('div',null,'tc-msg-editacts');
        const bCancel=el('button','取消','tc-ghost small');bCancel.type='button';bCancel.onclick=()=>{editingMsgId=null;lastChatKey='';drawChat();};
        const bSave=el('button','重新发送','tc-primary small');bSave.type='button';bSave.onclick=async()=>{const v=ta.value.trim();if(!v)return;editingMsgId=null;await act('teamMsgAction',{op:'edit',channel,messageId:m.id,text:v},bSave).catch(()=>{});};
        edActs.append(bCancel,bSave);edBox.append(ta,edActs);col.append(edBox);setTimeout(()=>ta.focus(),0);
      }else if(m.kind==='task'){const tRun=(data.tasks||[]).find(t=>t.id===m.taskId)?.status==='running';const card=taskCard(m);if(tRun)card.classList.add('is-running');col.append(card);}
      else{
        const msgAtts=renderMsgAttachments(m.attachments);if(msgAtts)col.append(msgAtts);
        if(Array.isArray(m.trace)&&m.trace.length)col.append(...traceWithExchanges(m.trace,'tr:'+(m.id||m.time),false));
        const sp=splitCmds(m.text);if(sp.body.trim()){if(isAiPeer&&m.aiSender){const surf=String(m.aiSender.surfaceLabel||'AI').trim(),sn=String(m.aiSender.name||speakerName(m.from)).trim(),who=sn.startsWith(surf)?sn:`${surf} · ${sn}`;const qc=el('div',null,'tc-ai-quote-card'),qb=el('button',null,'tc-ai-quote-btn');qb.type='button';qb.title=`来自 AI 会话「${who}」· 点击跳转到该对话`;qb.append(el('span','来自 AI','tc-aiq-tag'),el('span',who,'tc-aiq-who'),el('span','↗','tc-aiq-arr'));qb.onclick=()=>act('teamOpenPeerSession',{target:m.aiSender}).catch(()=>{});qc.append(qb);col.append(qc);}const b=bubble(sp.body);if(m.to?.length)b.classList.add('private');col.append(b);}
        if(sp.cmds.length){const fb=foldBox('执行了 '+sp.cmds.length+' 条命令',('cmd:'+(m.id||m.time)),false);for(const c of sp.cmds){const r=el('div',null,'tc-cmdline');r.append(el('span',c.kind,'tc-cmd'),el('span',c.rest,'tc-cmdline-text'));fb.body.append(r);}col.append(fb.el);}
        const arts=renderArtifacts(m.artifacts);if(arts)col.append(arts);
        const rich=rxMessage(sp.body,m.attachments,m.artifacts);if(rich)col.append(rich);
        const chg=renderChangedFiles(m);if(chg)col.append(chg);
        const rel=renderRelatedFiles(m,sp.body);if(rel)col.append(rel);
        const intr=renderInterruptedBar(m);if(intr)col.append(intr);
      }
      const actBar=renderMsgFooter(m,m.id===lastMemberMsgId);if(actBar)col.append(actBar);
      row.append(col);tgt.append(row);prev=m;}
    drawStreams();const wasReady=seen.ready;seen.ready=true;
    if(atBottom||(grew&&chat.at(-1)?.from==='user')){list.scrollTop=list.scrollHeight;void wasReady;}else list.scrollTop=keepTop;
  }
  function drawSubChat(){const list=$('tc-messages'),sa=subOfCh(channel);if(!sa)return;
    const running=sa.status==='running'||sa.status==='queued';$('tc-busy').textContent=sa.status==='running'?`${sa.name} 正在工作…`:sa.status==='queued'?`${sa.name} 排队中…`:'';$('tc-busy').hidden=!running;$('tc-stop').hidden=!(running&&composerHasContent());syncSendBtn();
    const want=sa.id+':'+sa.turns+':'+sa.status,have=subFull.get(sa.id);
    if((!have||have.key!==want)&&subFetching!==want){subFetching=want;api('teamSubView',{subId:sa.id}).then(r=>{subFull.set(sa.id,{key:want,sub:r.sub});}).catch(()=>{subFull.set(sa.id,{key:want,sub:{...sa,history:[]}});}).finally(()=>{subFetching='';lastChatKey='';if(channel==='sub:'+sa.id)drawChat();});}
    const full=subFull.get(sa.id)?.sub,hist=full?.history||[],lv=sa.live;
    const key='sub:'+sa.id+':'+(full?subFull.get(sa.id).key:'-')+':'+(lv?lv.text.length+':'+JSON.stringify(lv.trace.map(x=>[x.k,x.running,x.done,(x.text||'').length,(x.output||'').length])):'')+':'+memberName(sa.parentId);
    if(key===lastChatKey)return;lastChatKey=key;const atBottom=list.scrollHeight-list.scrollTop-list.clientHeight<60,keepTop=list.scrollTop;list.replaceChildren();
    list.append(el('div',`${memberName(sa.parentId)} 在 ${new Date(sa.createdAt||Date.now()).toLocaleString([], {month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})} 创建了子代理「${sa.name}」`,'tc-sys'));
    if(!full){list.append(el('div','载入中…','tc-sys'));return;}
    const row=(from,mine,name,tag,parts,time)=>{const r=el('div',null,'tc-msg '+(mine?'mine':'member')+(String(from).startsWith('sub:')?' sub':''));const side=el('div',null,'tc-msg-side');side.append(avatar(from));r.append(side);const col=el('div',null,'tc-msg-col'),head=el('div',null,'tc-msg-head');head.append(el('strong',name));if(tag)head.append(el('span',tag,'tc-msg-role'+(String(from).startsWith('sub:')?' sub':'')));if(time)head.append(el('span',new Date(time).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),'tc-msg-time'));col.append(head,...parts);r.append(col);list.append(r);};
    hist.forEach((h,i)=>{if(h.role==='sub'){const parts=[];if(Array.isArray(h.trace)&&h.trace.length)parts.push(traceStepsGroup(h.trace,'subtr:'+sa.id+':'+i,false));parts.push(bubble(String(h.text||'（没有输出）')));row('sub:'+sa.id,false,sa.name,'子代理',parts,h.at);}
      else if(h.role==='user'){const parts=[];const ma=renderMsgAttachments(h.attachments);if(ma)parts.push(ma);parts.push(bubble(String(h.text||'')));row('user',true,'我','直接对子代理说',parts,h.at);}
      else row(sa.parentId,false,memberName(sa.parentId),i===0?'交代任务':'继续交代',[bubble(String(h.text||''))],h.at);});
    if(lv){const parts=[];if(lv.trace?.length)parts.push(traceStepsGroup(lv.trace,'sublive:'+sa.id+':'+hist.length,true));if(lv.text)parts.push(bubble(lv.text));if(!parts.length){const wait=el('div','正在思考','tc-sys');if(lv.at>0)wait.append(' ',liveTime(lv.at,thinkSeconds));parts.push(wait);}row('sub:'+sa.id,false,sa.name,'工作中',parts,lv.at);}
    else if(sa.status==='queued')list.append(el('div','排队中，等同时运行的子代理有空位…','tc-sys'));
    if(atBottom)list.scrollTop=list.scrollHeight;else list.scrollTop=keepTop;}
  // Markdown：代码块、表格、引用块、分割线、图片、行内代码、粗体、标题、列表、文件链接；@成员高亮沿用 bubblePlain
  function mdInline(root){const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
    for(const n of nodes){if(n.parentElement?.closest('code,pre,.tc-cmd'))continue;const t=n.nodeValue;if(!/[`*#\-\[!]|^\s*\d+\.|附件 /m.test(t))continue;const frag=document.createDocumentFragment();
      const re=/(!\[([^\]]*)\]\(([^)\s]+)\))|(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\[[^\]\n]+\]\(((?:https?|file):[^)\s]+|[A-Za-z]:[\\/][^)\s]+)\))|(^|\n)(#{1,4}) ([^\n]*)|(^|\n)(\s*)([-*]|\d+\.) |(附件 )(file:\/\/\/[^\s：（]+|[a-zA-Z]:[\\/][^：（\n]+)(?=[：（])/g;let last=0,m;
      while((m=re.exec(t))){frag.append(t.slice(last,m.index));
        if(m[1]){const rawSrc=ocDecodePath(m[3]);const imgWrap=el('span',null,'tc-md-imgwrap');const img=document.createElement('img');img.className='tc-md-img';img.alt=m[2]||'图片';if(/^https?:\/\//i.test(rawSrc))img.src=rawSrc;else loadCollabImageInto(img,rawSrc);img.onclick=e=>{e.stopPropagation();openLightbox(rawSrc,m[2]||ocBaseName(rawSrc));};imgWrap.append(img);frag.append(imgWrap);}
        else if(m[4])frag.append(el('code',m[4].slice(1,-1),'tc-md-code'));
        else if(m[5])frag.append(el('strong',m[5].slice(2,-2)));
        else if(m[6]&&(/^file:/i.test(m[7])||/^[A-Za-z]:[\\/]/.test(m[7]))){frag.append(ocFileChip(m[7],m[6].slice(1,m[6].indexOf(']'))));}
        else if(m[6]){const l=el('a',m[6].slice(1,m[6].indexOf(']')),'tc-md-link');l.href=m[7];l.title=m[7];l.target='_blank';l.rel='noopener noreferrer';frag.append(l);}
        else if(m[15]){frag.append(m[14]);frag.append(ocFileChip(m[15]));}
        else if(m[9]){frag.append(m[8]||'');frag.append(el('span',m[10],'tc-md-h tc-md-h'+m[9].length));}
        else{frag.append((m[11]||'')+(m[12]||''));frag.append(el('span',/\d/.test(m[13])?m[13]+' ':'•  ','tc-md-li'));}
        last=re.lastIndex;}
      frag.append(t.slice(last));n.replaceWith(frag);}}
  // 折叠块：合议/择优的中间过程、命令、任务卡，默认折叠，展开状态在重绘时保留
  const openFolds=new Set(),shutFolds=new Set();
  function foldBox(label,key,running){const turn=String(key).startsWith('turn:');const d=el('details',null,'tc-fold'+(turn?' tc-fold-turn':'')+(running?' running':''));d.open=turn?!shutFolds.has(key):(openFolds.has(key)||(!!running&&!shutFolds.has(key)));d.addEventListener('toggle',()=>{if(d.open){openFolds.add(key);shutFolds.delete(key);}else{openFolds.delete(key);shutFolds.add(key);}});
    const sum=el('summary',null,'tc-fold-sum');const chev=el('span',null,'tc-fold-chev');chev.innerHTML='<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4l4 4-4 4"/></svg>';const cnt=el('span','','tc-fold-count');sum.append(chev,el('span',label,'tc-fold-label'),cnt);if(running)sum.append(el('span','进行中','tc-fold-live'));
    const body=el('div',null,'tc-fold-body');d.append(sum,body);return {el:d,body,count:n=>{cnt.textContent=n?String(n):'';}};}
  const traceOpen=new Set(),traceShut=new Set();
  const toolShort=n=>String(n||'').replace(/^ext__[^_]+__|^mcp_[^_]+_|^custom__/,'');
  const dshDur=ms=>{const total=Math.max(0,Math.floor((Number(ms)||0)/1000)),h=Math.floor(total/3600),m=Math.floor(total/60)%60,s=total%60;return (h>0?h+'小时':'')+(total>=60?m+'分':'')+s+'秒';};
  const secs=ms=>{const n=Math.max(0,Number(ms)||0);return n<1000?Math.round(n)+'毫秒':dshDur(n);};
  const turnDur=ms=>dshDur(Math.max(1000,Number(ms)||0));
  /* allde-footer-duration-20261215: 成员回复那一行默认只显示「用时 X」，完成时间（完整日期 + 时间）悬停用时才显示（title）；
     没有用时（你发的消息、旧消息、子代理）才照旧显示时刻，悬停看完整时间。 */
  const tcFullTime=t=>{if(t===null||t===undefined||t===''||t===0)return '';const d=new Date(t);if(isNaN(d.getTime())||d.getTime()<=0)return '';const z=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+' '+z(d.getHours())+':'+z(d.getMinutes())+':'+z(d.getSeconds());};
  const tcReplyMs=m=>m&&typeof m.replyMs==='number'&&Number.isFinite(m.replyMs)&&m.replyMs>=0?m.replyMs:null;
  function tcReplyMeta(m,foot){
    const full=tcFullTime(m&&m.time);
    if(foot||!full)return [];
    const t=el('span',new Date(m.time).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),'tc-msg-time');
    t.title=full;return [t];
  }
  const liveDur=ms=>{const d=Math.max(0,Math.floor((Number(ms)||0)/100)),total=Math.floor(d/10),h=Math.floor(total/3600),m=Math.floor(total/60)%60;return (h>0?h+'小时':'')+(total>=60?m+'分':'')+(total%60)+'.'+(d%10)+'秒';};
  const thinkSeconds=ms=>Math.max(0,Math.floor(ms/1000))+'秒';
  const liveEls=new Map();let liveRaf=0,liveLast=-1;
  function liveFrame(now){liveRaf=0;if(liveLast<0||now-liveLast>=50){liveLast=now;const t=Date.now();for(const [e,format] of liveEls){if(!e.isConnected){liveEls.delete(e);continue;}const v=format(t-Number(e.dataset.liveStart));if(e.textContent!==v)e.textContent=v;}}if(liveEls.size)liveRaf=requestAnimationFrame(liveFrame);}
  function liveTime(start,format=liveDur){const e=el('span',format(Date.now()-start),'tc-live-time');e.dataset.liveStart=String(start);liveEls.set(e,format);if(!liveRaf)liveRaf=requestAnimationFrame(liveFrame);return e;}
  function liveTail(tail,state,items,start){
    const thinking=state==='正在思考',last=items?.at(-1);
    const since=thinking&&last?.k==='think'?last.start:start;
    const key=thinking+':'+since;if(tail.dataset.clock===key)return;tail.dataset.clock=key;
    if(thinking){tail.replaceChildren();if(since>0)tail.append(' ',liveTime(since,thinkSeconds));}
    else tail.replaceChildren('，用时 ',liveTime(start),' ···');
  }
  const phase=(e,period)=>{e.style.setProperty('--tc-phase',(-(performance.now()%period)).toFixed(0)+'ms');return e;};
  const stepsOpen=new Set(),stepsShut=new Set();
  function tcToolPreview(it){
    if(!it||!it.input)return '';
    try{
      const obj=typeof it.input==='string'?JSON.parse(it.input):it.input;
      if(!obj||typeof obj!=='object')return '';
      for(const k of ['path','filePath','file_path','file','target_file']){
        if(typeof obj[k]==='string'&&obj[k].trim())return ocBaseName(obj[k]);
      }
      for(const k of ['command','cmd','query','pattern','url','title','task_title','name']){
        if(typeof obj[k]==='string'&&obj[k].trim()){
          const s=obj[k].trim().replace(/\s+/g,' ');
          return s.length>46?s.slice(0,45)+'…':s;
        }
      }
    }catch{}
    return '';
  }
  function traceWithExchanges(trace,base,live){
    const out=[];let grp=[],gi=0;
    const flush=()=>{if(grp.length){out.push(traceStepsGroup(grp,base+':g'+(gi++),live));grp=[];}};
    for(const it of trace||[]){
      if(it&&it.k==='ai_exchange'&&it.markdown){flush();const b=bubble(it.markdown);b.classList.add('tc-ax-top-host');out.push(b);}
      else grp.push(it);
    }
    flush();return out;
  }
  function traceStepsGroup(trace,base,live){
    const list=Array.isArray(trace)?trace.filter(Boolean):[];
    if(!list.length)return el('div',null,'tc-trace-list');
    const stepItems=list.filter(it=>it.k==='tool'||it.k==='subagent');
    const thinkItems=list.filter(it=>it.k==='think');
    const stepCount=stepItems.length;
    const errCount=stepItems.filter(it=>it.error||it.status==='error').length;
    const runningItem=live?[...list].reverse().find(it=>it.k==='tool'?it.running:it.k==='subagent'?it.running:(it.live||!it.done)):null;
    // 单条纯思考（无工具调用）直接展示单行，避免无意义双层折叠
    if(stepCount===0&&thinkItems.length===1){
      return traceView(list,base,live);
    }
    const key='steps:'+base;
    const det=el('details',null,'tc-steps-disclosure'+(live?' is-live':'')+(stepCount===0?' is-thought-only':'')+(errCount>0?' has-error':''));
    det.open=live?!stepsShut.has(key):stepsOpen.has(key);
    det.addEventListener('toggle',()=>{
      if(det.open){stepsOpen.add(key);stepsShut.delete(key);}
      else{stepsOpen.delete(key);stepsShut.add(key);}
    });
    const sum=el('summary',null,'tc-steps-summary');
    const ico=el('span',null,'tc-steps-ico');
    const lbl=el('span',null,'tc-steps-label');
    if(live){
      if(runningItem?.k==='tool'){
        const pv=tcToolPreview(runningItem);
        lbl.append(`正在执行第 ${Math.max(1,stepCount)} 步 · ${toolShort(runningItem.name)}${pv?' ('+pv+')':''}`);
      }else if(runningItem?.k==='subagent'){
        lbl.append(`正在并行探索 · ${runningItem.name||'子代理'}`);
      }else if(stepCount>0){
        lbl.append(`正在工作 · 已执行 ${stepCount} 步`);
      }else{
        const tStart=runningItem?.start||thinkItems.at(-1)?.start;
        lbl.append('正在思考');
        if(tStart>0)lbl.append(' ',liveTime(tStart,thinkSeconds));
      }
      phase(lbl,1500);
    }else if(stepCount>0){
      const sumMs=list.reduce((s,it)=>s+(Number.isFinite(it.ms)?Math.max(0,it.ms):0),0);
      lbl.append(`已完成 ${stepCount} 个步骤`);
      if(sumMs>=1000)lbl.append(' · '+dshDur(sumMs));
    }else{
      const thinkMs=thinkItems.reduce((s,it)=>s+(Number.isFinite(it.ms)?Math.max(0,it.ms):0),0);
      lbl.append(thinkMs>0?`已思考 ${thinkSeconds(thinkMs)}`:'思考过程');
    }
    sum.append(ico,lbl);
    if(!live&&errCount>0)sum.append(el('span',`${errCount} 个出错`,'tc-steps-err'));
    const chev=el('span',null,'tc-steps-chev');
    chev.innerHTML='<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4l4 4-4 4"/></svg>';
    sum.append(chev);
    const body=el('div',null,'tc-steps-body');
    body.append(traceView(list,base,live));
    det.append(sum,body);
    return det;
  }
  function traceView(trace,base,live){const wrap=el('div',null,'tc-trace-list');trace.forEach((it,i)=>{const key=base+'#'+i,running=live&&(it.k==='think'?(it.live||(!it.done&&i===trace.length-1)):it.running);
      const kindCls=it.k==='subagent'?'subagent':it.k==='tool'?'tool':'think';
      const d=el('details',null,'tc-trace '+kindCls+(running?' running':'')+(it.error||it.status==='error'?' error':''));d.open=traceOpen.has(key)||(running&&it.k==='think'&&!traceShut.has(key));
      d.addEventListener('toggle',()=>{if(d.open){traceOpen.add(key);traceShut.delete(key);}else{traceOpen.delete(key);traceShut.add(key);}});
      const sum=el('summary',null,'tc-trace-sum');const chev=el('span',null,'tc-trace-chev');chev.innerHTML='<svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4l4 4-4 4"/></svg>';
      const label=el('span',null,'tc-trace-label');
      if(it.k==='think'){if(running){label.append('正在思考');if(it.start>0)label.append(' ',liveTime(it.start,thinkSeconds));}else label.append(Number.isFinite(it.ms)?'已思考 '+thinkSeconds(it.ms):'思考过程');}
      else if(it.k==='subagent'){label.append((running?'正在并行探索 ':it.status==='error'?'子代理失败 ':'子代理已完成 ')+(it.name||'子代理'));if(running&&it.start)label.append(' · ',liveTime(it.start));else if(typeof it.ms==='number')label.append(' · '+secs(it.ms));}
      else{
        const pv=tcToolPreview(it);
        label.append((running?'正在调用 ':it.error?'调用出错 ':'已调用 ')+toolShort(it.name));
        if(pv)label.append(el('span',' '+pv,'tc-trace-arg'));
        if(running){if(it.start)label.append(' · ',liveTime(it.start));}else if(typeof it.ms==='number')label.append(' · '+secs(it.ms));
      }
      if(running)phase(label,1500);
      sum.append(chev,el('span',null,'tc-trace-ico'),label);
      const body=el('div',null,'tc-trace-body');
      if(it.k==='think')body.append(el('div',String(it.text||'').trim()||'…','tc-trace-text'));
      else if(it.k==='subagent'){if(it.description)body.append(el('div','任务：'+it.description,'tc-trace-k'));body.append(el('pre',String(it.output||(running?'正在运行…':'（无输出）')),'tc-trace-pre'));}
      else{body.append(el('div','输入','tc-trace-k'),el('pre',it.input||'{}','tc-trace-pre'));if(!running){body.append(el('div',it.error?'错误':'结果','tc-trace-k'),el('pre',String(it.output||'（无输出）'),'tc-trace-pre'));}}
      d.append(sum,body);wrap.append(d);if(running&&it.k==='think'&&d.open)requestAnimationFrame(()=>{const t=body.querySelector('.tc-trace-text');if(t)t.scrollTop=t.scrollHeight;});});
    return wrap;}
  const streams=new Map(),streamRows=new Map(),liveStreamUsage=new Map();
  const revealed=x=>(x.shown||0)>=String(x.text||'').length;
  function streamHolds(m){for(const x of streams.values()){if(x.done&&!revealed(x)&&x.memberId===m.from&&x.channel===(m.channel||'group')&&Date.parse(m.time)>=x.startedAt-2000)return true;}return false;}
  let revealRaf=0;
  function revealTick(now){revealRaf=0;let more=false,changed=false,released=false;for(const x of streams.values()){const len=String(x.text||'').length;if((x.shown||0)>=len){x.tick=now;continue;}
      const dt=Math.min(100,Math.max(0,now-(x.tick||now)));x.tick=now;const back=len-(x.shown||0);let rate=Math.max(40,back/1.2);if(x.done)rate=Math.max(rate,back/0.4);
      let n=Math.min(len,(x.shown||0)+Math.max(dt?rate*dt/1000:0,0));const code=String(x.text).charCodeAt(Math.floor(n)-1);if(code>=0xD800&&code<=0xDBFF)n=Math.min(len,Math.floor(n)+1);x.shown=n;changed=true;if(n<len)more=true;else if(x.done)released=true;}
    if(changed)drawStreamsSoon();if(released){lastChatKey='';drawChat();}if(more)revealRaf=requestAnimationFrame(revealTick);}
  const revealSoon=()=>{if(!revealRaf)revealRaf=requestAnimationFrame(revealTick);};
  function streamState(x){const tr=x.trace||[];if(!tr.length&&!String(x.text||'').length)return '正在思考';for(let i=tr.length-1;i>=0;i--){const t=tr[i];if(t.k==='subagent'&&t.running)return '子代理探索中';if(t.k==='tool'&&t.running)return '正在调用 '+toolShort(t.name);}const last=tr.at(-1);if(last&&last.k==='think'&&(last.live||!last.done)&&!x.text)return '正在思考';return '正在回复';}
  function drawStreams(){const list=$('tc-messages');if(!list)return;let box=list.querySelector(':scope > .tc-streams');const atBottom=list.scrollHeight-list.scrollTop-list.clientHeight<80;
    const chatNow=team().chat||[];const now=Date.now();
    for(const [k,x] of streams){if(!x.done)continue;const landed=chatNow.some(m=>m.from===x.memberId&&(m.channel||'group')===x.channel&&Date.parse(m.time)>=x.startedAt-2000);if((landed&&revealed(x))||now-x.doneAt>8000){streams.delete(k);liveStreamUsage.delete(k);}}
    const items=[...streams.entries()].filter(([,x])=>x.channel===channel);
    for(const [k,r] of streamRows){if(!items.some(([key])=>key===k)){r.row.remove();streamRows.delete(k);}}
    if(!items.length){box?.remove();return;}
    if(!box){box=el('div',null,'tc-streams');}if(list.lastElementChild!==box)list.append(box);
    for(const [k,x] of items){let r=streamRows.get(k);
      if(!r||r.start!==x.startedAt){r?.row.remove();const row=el('div',null,'tc-msg member tc-streaming tc-new');row.addEventListener('animationend',ev=>{if(ev.target===row)row.classList.remove('tc-new');});const side=el('div',null,'tc-msg-side');side.append(avatar(x.memberId));const col=el('div',null,'tc-msg-col');const head=el('div',null,'tc-msg-head');head.append(el('strong',speakerName(x.memberId)));
        const body=el('div',null,'tc-stream-body');
        const foot=el('div',null,'tc-stream-footer');
        const status=el('div',null,'tc-live-clock'),dot=el('span',null,'tc-live-dot'),state=el('span','','tc-live-state'),tail=el('span',null,'tc-live-tail');status.append(dot,state,tail);
        const liveDet=el('div',null,'tc-footer-details tc-stream-usage');
        foot.append(status,liveDet);
        col.append(head,body,foot);row.append(side,col);
        r={row,status,state,tail,body,foot,liveDet,start:x.startedAt,done:false,usageSig:''};streamRows.set(k,r);}
      if(x.done&&!r.done&&revealed(x)){r.done=true;r.row.classList.add('tc-stream-done');r.state.textContent='已完成';r.tail.replaceChildren('，用时 '+turnDur(x.doneAt-x.startedAt));{const full=tcFullTime(x.doneAt);if(full)r.tail.title='完成于 '+full;}}
      else if(!x.done){const st=streamState(x);if(r.state.textContent!==st)r.state.textContent=st;liveTail(r.tail,st,x.trace,x.startedAt);}
      const lu=liveStreamUsage.get(k)||null;
      const uSig=lu?`${tcUsageTotal(lu)}:${Math.round(lu.tps||0)}:${lu.steps||0}`:'';
      if(uSig!==r.usageSig){
        r.usageSig=uSig;
        r.liveDet.replaceChildren();
        if(lu&&tcUsageTotal(lu)>0)appendUsageDetails(r.liveDet,lu,{time:x.startedAt},{liveStart:null});
      }
      if(!x.done||!r.done){const vis=String(x.text||'').slice(0,Math.floor(x.shown||0)),sp=splitCmds(vis),parts=[];if(x.taskCard?.todos?.length)parts.push(replyTaskCard(x.taskCard));if(x.trace?.length)parts.push(...traceWithExchanges(x.trace,'st:'+x.memberId+'|'+x.channel,true));if(sp.body.trim())parts.push(phase(bubble(sp.body),1000));if(sp.cmds.length)parts.push(el('div','执行了 '+sp.cmds.length+' 条命令','tc-stream-cmds'));r.body.replaceChildren(...parts);}
      if(r.row.parentNode!==box)box.append(r.row);}
    if(atBottom)list.scrollTop=list.scrollHeight;}
  let streamRaf=0;const drawStreamsSoon=()=>{if(streamRaf)return;streamRaf=requestAnimationFrame(()=>{streamRaf=0;drawStreams();});};
  window.addEventListener('message',event=>{const m=event.data;if(!m)return;
    if(m.teamId&&data?.workspaceId&&m.teamId!==data.workspaceId)return;
    if(m.type==='usage'&&m.channel&&m.usage){
      liveUsageMap.set(m.channel,m.usage);
      if(m.memberId)liveStreamUsage.set(m.memberId+'|'+m.channel,m.usage);
      if(m.channel===channel){paintUsagePill();drawStreamsSoon();}
      return;
    }
    if(m.type!=='stream')return;if(standalone&&m.channel!==channel)return;const k=m.memberId+'|'+m.channel,prev=streams.get(k);
    if(m.done){if(prev&&!prev.done){prev.done=true;prev.doneAt=Date.now();setTimeout(drawStreams,4100);}}
    else{const startedAt=Number(m.startedAt)||(prev&&!prev.done?prev.startedAt:Date.now());const same=prev&&!prev.done&&prev.startedAt===startedAt;streams.set(k,{memberId:m.memberId,channel:m.channel,text:m.text||'',trace:Array.isArray(m.trace)?m.trace:[],taskCard:m.taskCard||prev?.taskCard||null,startedAt,shown:same?Math.min(prev.shown||0,String(m.text||'').length):0,tick:same?prev.tick:0});}
    revealSoon();drawStreamsSoon();});
  /* collab-stream2: 任务卡里显示下级执行任务的实时过程（同 Chat：思考、正文、工具调用逐段出现，进行中有实时用时），结束后折叠保留。
     后端每 80ms 合并推一次 {type:'taskLive'}；只重画对应任务卡里的这一块，不整页重建。 */
  const taskLives=new Map();
  function liveOfTask(tid){const a=taskLives.get(tid),b=data?.team?.taskLive?.[tid];if(!a)return b||null;if(!b)return a;return (b.at||0)>(a.at||0)?b:a;}
  function taskLiveState(lv){const it=lv.items||[];for(let i=it.length-1;i>=0;i--){const t=it[i];if(t.k==='tool'&&t.running)return '正在调用 '+toolShort(t.name);}const last=it.at(-1);if(last&&last.k==='think'&&!last.done)return '正在思考';if(last&&last.k==='text')return '正在输出';return it.length?'正在执行':'正在思考';}
  function taskLiveBody(lv,tid,running){const out=[],items=lv.items||[];let grp=[],gi=0;const flush=()=>{if(grp.length)out.push(traceView(grp,'tl:'+tid+':'+gi,running));grp=[];};
    items.forEach((x,i)=>{if(x.k==='text'){flush();const sp=splitCmds(x.text);if(sp.body.trim())out.push(running&&i===items.length-1?phase(bubble(sp.body),1000):bubble(sp.body));if(sp.cmds.length)out.push(el('div','执行了 '+sp.cmds.length+' 条命令','tc-stream-cmds'));}else{if(!grp.length)gi=i;grp.push(x);}});flush();return out;}
  function renderTaskLive(box){const tid=box.dataset.taskId,lv=liveOfTask(tid),task=(data.tasks||[]).find(t=>t.id===tid);if(!lv){box.replaceChildren();box.hidden=true;return;}
    const running=!lv.done&&(!task||task.status==='running');box.hidden=false;box.style.marginTop='6px';box.classList.toggle('running',running);
    if(running){const status=el('div',null,'tc-live-status'),tail=el('span',null,'tc-live-tail'),st=taskLiveState(lv);liveTail(tail,st,lv.items,lv.startedAt||Date.now());status.append(el('span',st,'tc-live-state'),tail);phase(status,1500);const body=el('div',null,'tc-stream-body');body.append(...taskLiveBody(lv,tid,true));box.replaceChildren(status,body);return;}
    const n=(lv.items||[]).filter(x=>x.k==='tool').length,dur=lv.doneAt&&lv.startedAt?turnDur(lv.doneAt-lv.startedAt):'';
    const fb=foldBox('执行过程'+(n?' · '+n+' 次工具调用':'')+(dur?' · 用时 '+dur:'')+(lv.done&&!lv.ok&&lv.note?' · 未完成':''),'tlive:'+tid,false);fb.body.append(...taskLiveBody(lv,tid,false));if(lv.done&&!lv.ok&&lv.note)fb.body.append(el('div',lv.note,'tc-sys'));box.replaceChildren(fb.el);}
  let taskLiveRaf=0;const taskLiveDirty=new Set();
  function drawTaskLivesSoon(tid){taskLiveDirty.add(tid);if(taskLiveRaf)return;taskLiveRaf=requestAnimationFrame(()=>{taskLiveRaf=0;const ids=[...taskLiveDirty];taskLiveDirty.clear();const list=$('tc-messages');const atBottom=list?list.scrollHeight-list.scrollTop-list.clientHeight<80:false;
    for(const id of ids)for(const b of document.querySelectorAll('.tc-task-live[data-task-id="'+(window.CSS&&CSS.escape?CSS.escape(id):id)+'"]'))renderTaskLive(b);if(list&&atBottom)list.scrollTop=list.scrollHeight;});}
  window.addEventListener('message',event=>{const m=event.data;if(!m||m.type!=='taskLive'||!m.taskId||!m.live)return;taskLives.set(m.taskId,m.live);if(taskLives.size>120)taskLives.delete(taskLives.keys().next().value);drawTaskLivesSoon(m.taskId);});
  function splitCmds(text){const cmds=[],keep=[];for(const line of String(text??'').split(/\r?\n/)){const m=line.match(/^\s*(#任务|#子代理|#结束|#跳过)\s*(.*)$/);if(m)cmds.push({kind:m[1],rest:m[2]});else keep.push(line);}return {body:keep.join('\n').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').replace(/^\n+|\n+$/g,''),cmds};}
  function renderMdBlocks(seg,out){
    const lines=String(seg??'').replace(/^\n+|\n+$/g,'').split('\n');
    if(!lines.length||(lines.length===1&&!lines[0]))return;
    let i=0,plainBuf=[];
    const flushPlain=()=>{
      if(!plainBuf.length)return;
      const txt=plainBuf.join('\n').replace(/^\n+|\n+$/g,'');plainBuf=[];
      if(!txt)return;
      const b=bubblePlain(txt);mdInline(b);out.append(...b.childNodes);
    };
    const isTableSep=s=>/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(s||'');
    const splitRow=s=>{let r=String(s||'').trim();if(r.startsWith('|'))r=r.slice(1);if(r.endsWith('|'))r=r.slice(0,-1);return r.split('|').map(c=>c.trim());};
    while(i<lines.length){
      const ln=lines[i];
      if(/^\s*(?:---+|===+|\*\*\*+)\s*$/.test(ln)){flushPlain();out.append(el('hr',null,'tc-md-hr'));i++;continue;}
      if(ln.includes('|')&&i+1<lines.length&&isTableSep(lines[i+1])){
        flushPlain();
        const tblWrap=el('div',null,'tc-md-tablewrap'),tbl=el('table',null,'tc-md-table'),thead=el('thead'),tbody=el('tbody');
        const heads=splitRow(ln),aligns=splitRow(lines[i+1]).map(a=>a.startsWith(':')&&a.endsWith(':')?'center':a.endsWith(':')?'right':'left');
        const htr=el('tr');
        heads.forEach((h,ci)=>{const th=el('th');th.dataset.align=aligns[ci]||'left';const tmp=bubblePlain(h);mdInline(tmp);th.append(...tmp.childNodes);htr.append(th);});
        thead.append(htr);i+=2;
        while(i<lines.length&&lines[i].includes('|')&&lines[i].trim()){
          const cells=splitRow(lines[i]),tr=el('tr');
          heads.forEach((_,ci)=>{const td=el('td');td.dataset.align=aligns[ci]||'left';const tmp=bubblePlain(cells[ci]||'');mdInline(tmp);td.append(...tmp.childNodes);tr.append(td);});
          tbody.append(tr);i++;
        }
        tbl.append(thead,tbody);tblWrap.append(tbl);out.append(tblWrap);continue;
      }
      if(/^\s*>\s?/.test(ln)){
        flushPlain();const qLines=[];
        while(i<lines.length&&/^\s*>\s?/.test(lines[i])){qLines.push(lines[i].replace(/^\s*>\s?/,''));i++;}
        const bq=el('blockquote',null,'tc-md-quote');const tmp=bubblePlain(qLines.join('\n'));mdInline(tmp);bq.append(...tmp.childNodes);out.append(bq);continue;
      }
      if(/^\s*[-*]\s+\[[ xX]\]\s+/.test(ln)){
        flushPlain();const ul=el('div',null,'tc-md-tasks');
        while(i<lines.length&&/^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])){
          const m=lines[i].match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/),done=m[1].toLowerCase()==='x';
          const row=el('div',null,'tc-md-task'+(done?' done':''));
          row.append(el('span',done?'☑':'☐','tc-md-task-box'));
          const sp=el('span',null,'tc-md-task-txt');const tmp=bubblePlain(m[2]);mdInline(tmp);sp.append(...tmp.childNodes);
          row.append(sp);ul.append(row);i++;
        }
        out.append(ul);continue;
      }
      plainBuf.push(ln);i++;
    }
    flushPlain();
  }
  function bubble(text){const src=String(text??'');if(!src.includes('```')&&!/[`*#\-\[|>!]|^\s*\d+\./m.test(src))return bubblePlain(src);
    const out=el('div',null,'tc-bubble tc-md');const fence=/^```([^\n]*)\n([\s\S]*?)(?:^```[ \t]*$|(?![\s\S]))/gm;let last=0,f;
    while((f=fence.exec(src))){renderMdBlocks(src.slice(last,f.index),out);const lang=f[1].trim(),code=f[2].replace(/\n$/,'');
      const box=el('div',null,'tc-md-pre');const head=el('div',null,'tc-md-pre-head');head.append(el('span',lang||'code'));const cp=el('button','复制','tc-md-copy');cp.type='button';cp.onclick=()=>{navigator.clipboard?.writeText(code);cp.textContent='已复制';setTimeout(()=>cp.textContent='复制',1200);};head.append(cp);const pre=el('pre');pre.append(el('code',code));box.append(head,pre);if(/附件 [^\n]*[：:]\s*$/.test(src.slice(last,f.index))){const det=el('details',null,'tc-att-body');det.append(el('summary','文件内容 · '+(code.split('\n').length)+' 行'),box);out.append(det);}else out.append(box);last=fence.lastIndex;if(f[0]==='')fence.lastIndex++;}
    renderMdBlocks(src.slice(last),out);
    hydrateTcAiExchanges(out);
    return out;}
  function hydrateTcAiExchanges(mdRoot){
    const JUMP_PRE='https://allde-ai-bus.local/jump',END_HREF='https://allde-ai-bus.local/end';
    for(const a of [...mdRoot.querySelectorAll('a')]){if(String(a.getAttribute('href')||'').startsWith(END_HREF)&&!a.closest('blockquote')){const p=a.parentElement;if(p&&p.textContent.replace(/\u200b/g,'').trim()==='')p.dataset.tcAxEnd='1';}}
    for(const bq of [...mdRoot.querySelectorAll(':scope > blockquote')]){
      const firstA=bq.querySelector('a'),href=firstA?String(firstA.getAttribute('href')||''):'';
      if(!href.startsWith(JUMP_PRE))continue;
      let exId='',phaseMode='full',target='',surface='AI',name='目标会话',isNew=false,waited=true,qFallback='';
      try{const u=new URL(href);exId=u.searchParams.get('id')||'';phaseMode=u.searchParams.get('phase')||'full';target=u.searchParams.get('target')||'';surface=u.searchParams.get('surface')||'AI';name=u.searchParams.get('name')||target;isNew=u.searchParams.get('new')==='1';waited=u.searchParams.get('waited')!=='0';qFallback=u.searchParams.get('q')||'';}catch{continue;}
      if(!target)continue;
      const clone=bq.cloneNode(true);clone.querySelector('a')?.remove();
      const sentText=String(clone.textContent||'').trim()||qFallback;
      const replyNodes=[];let cur=bq.nextSibling;
      while(cur){const nxt=cur.nextSibling;if(cur.nodeType===1){if(cur.dataset?.tcAxEnd==='1'){cur.remove();break;}if(cur.tagName==='BLOCKQUOTE'&&String(cur.querySelector('a')?.getAttribute('href')||'').startsWith(JUMP_PRE))break;const endIn=[...cur.querySelectorAll('a')].find(x=>String(x.getAttribute('href')||'').startsWith(END_HREF));if(endIn){endIn.remove();if(cur.textContent.replace(/\u200b/g,'').trim())replyNodes.push(cur);else cur.remove();break;}}replyNodes.push(cur);cur=nxt;}
      const who=name.startsWith(surface)?name:`${surface} · ${name}`;
      const mkQuote=(showWait)=>{
        const qWrap=el('div',null,'tc-ai-exchange-quote'),qBtn=el('button',null,'tc-ax-quote-btn');
        qBtn.type='button';qBtn.title=`跳转到「${who}」`;
        const qTop=el('div',null,'tc-ax-top');qTop.append(el('span','发往 AI','tc-aiq-tag'),el('span',who,'tc-aiq-who'));
        if(isNew)qTop.append(el('span','新建','tc-aiq-new'));
        qTop.append(el('span','查看对话 ↗','tc-ax-hint'));qBtn.append(qTop);
        if(sentText)qBtn.append(el('div',sentText,'tc-ax-sent'));
        if(showWait)qBtn.append(el('div',`正在等待「${name}」回复…`,'tc-ax-wait'));
        qBtn.onclick=()=>act('teamOpenPeerSession',{target}).catch(()=>{});
        qWrap.append(qBtn);return qWrap;
      };
      const mkReply=()=>{
        const rWrap=el('div',null,'tc-ai-exchange-reply'),spk=el('button',null,'tc-ax-speaker');
        spk.type='button';spk.append(el('strong',name),el('span',`· ${surface}`,'tc-ax-surf'),el('span','↗','tc-aiq-arr'));
        spk.onclick=()=>act('teamOpenPeerSession',{target}).catch(()=>{});
        const rBody=el('div',null,'tc-ax-body');for(const n of replyNodes)rBody.append(n);
        rWrap.append(spk,rBody);return rWrap;
      };
      if(phaseMode==='sent'){
        const card=el('div',null,'tc-ai-exchange-card '+(waited?'is-sending':'is-settled'));
        if(exId)card.dataset.exchangeId=exId;
        card.append(mkQuote(waited));bq.replaceWith(card);continue;
      }
      if(phaseMode==='reply'){
        let prevEl=bq.previousElementSibling;
        while(prevEl&&!prevEl.textContent.replace(/\u200b/g,'').trim()){const rm=prevEl;prevEl=prevEl.previousElementSibling;rm.remove();}
        if(exId&&prevEl?.classList?.contains('tc-ai-exchange-card')&&prevEl.dataset.exchangeId===exId&&!prevEl.querySelector('.tc-ai-exchange-reply')){
          prevEl.classList.remove('is-sending','is-settled');prevEl.querySelector('.tc-ax-wait')?.remove();
          prevEl.append(mkReply());bq.remove();continue;
        }
      }
      const card=el('div',null,'tc-ai-exchange-card');
      if(exId)card.dataset.exchangeId=exId;
      card.append(mkQuote(false),mkReply());bq.replaceWith(card);
    }
    for(const left of [...mdRoot.querySelectorAll('[data-tc-ax-end="1"]')])left.remove();
  }
  function bubblePlain(text){const body=el('div',null,'tc-bubble');const names=[...new Set([...agents().map(a=>a.name),...members().map(m=>m.name)])].sort((a,b)=>b.length-a.length);let rest=String(text);
    rest=rest.replace(/^(\s*)(#任务|#子代理)/gm,'$1\u0000$2');
    const parts=rest.split('\u0000');parts.forEach((part,pi)=>{let seg=part;if(pi>0){const m=seg.match(/^(#任务|#子代理)/);if(m){body.append(el('span',m[1],'tc-cmd'));seg=seg.slice(m[1].length);}}
      while(seg){let idx=-1,hit=null;for(const n of names){const i=seg.indexOf('@'+n);if(i>=0&&(idx<0||i<idx)){idx=i;hit=n;}}if(idx<0){body.append(seg);break;}body.append(seg.slice(0,idx),el('span','@'+hit,'tc-at'));seg=seg.slice(idx+hit.length+1);}});
    return body;}
  function drawChatPage(){if(!data||page!=='chat')return;if(!standalone){if(channel==='group'&&team().groupHidden&&threads().length){channel='t:'+threads()[0].id;remember();lastChatKey='';}if(channel.startsWith('t:')&&!threadOf(channel)&&channel!==freshCh&&team().groupHidden&&threads().length){channel='t:'+threads()[0].id;remember();lastChatKey='';}}mirror();drawConvs();drawChatHead();drawChat();paintWs();}
  function clearChatRoots(){return;}
  function paintWs(){$('tc-ws')?.remove();$('tc-perm')?.remove();clearChatRoots();}
  function insert(text){const input=$('tc-input'),s=input.selectionStart??input.value.length;input.value=input.value.slice(0,s)+text+input.value.slice(input.selectionEnd??s);input.focus();input.selectionStart=input.selectionEnd=s+text.length;autoGrow();}
  function autoGrow(){const input=$('tc-input');input.style.height='auto';input.style.height=Math.min(160,input.scrollHeight+2)+'px';mirror();}
  function mirror(){const input=$('tc-input'),box=$('tc-input-mirror');if(!box)return;box.replaceChildren();
    const names=[...new Set([...agents().map(a=>a.name),...members().map(m=>m.name),'codebase','git','problems'])].sort((a,b)=>b.length-a.length);
    let seg=input.value;
    const slashM=seg.match(/^(\/[a-zA-Z0-9_-]+)/);
    if(slashM){box.append(el('span',slashM[1],'tc-at-input'));seg=seg.slice(slashM[1].length);}
    while(seg){
      let idx=-1,hit=null;
      for(const n of names){const i=seg.indexOf('@'+n);if(i>=0&&(idx<0||i<idx)){idx=i;hit='@'+n;}}
      const fm=seg.match(/(?:^|\s)(@[A-Za-z0-9_./\\-]+\.[A-Za-z0-9]{1,8})/);
      if(fm){const fi=fm.index+(fm[0].length-fm[1].length);if(idx<0||fi<idx){idx=fi;hit=fm[1];}}
      if(idx<0){box.append(seg);break;}
      box.append(seg.slice(0,idx),el('span',hit,'tc-at-input'));seg=seg.slice(idx+hit.length);
    }
    box.append('\u200b');box.scrollTop=input.scrollTop;}
  let steerPref='steer';
  async function send(overrideSteer){
    const input=$('tc-input');const rawText=input.value.trim();if(!rawText&&!attachments.length)return;
    if(/^\/tools\s*$/i.test(rawText)&&!attachments.length){input.value='';autoGrow();syncSendBtn();openToolsModal();return;}
    const sendAtts=attachments.map(a=>({
      id:a.id,name:a.name,path:a.path||'',mimeType:a.mimeType||'',kind:a.kind||(ocIsImg(a.path||a.name)||/^image\//i.test(a.mimeType||'')?'image':a.binary?'binary':'text'),
      size:a.size||0,binary:!!a.binary,text:a.text||'',dataUrl:a.dataUrl||''
    }));
    let text=rawText;
    const textOnlyAtts=attachments.filter(a=>!a.dataUrl&&a.kind!=='image');
    if(textOnlyAtts.length&&!/^\/\w/.test(rawText)){
      text=(text||'请看附件。')+'\n\n'+textOnlyAtts.map(a=>{const head=a.path?'附件 ['+ocBaseName(a.path).replace(/[\[\]]/g,'')+']('+encodeURI('file:///'+a.path.replace(/\\/g,'/').replace(/^\/+/,'')).replace(/\(/g,'%28').replace(/\)/g,'%29')+')':'附件 '+a.name;return a.binary||!a.text?head+'（文件路径：'+(a.path||a.name)+'）':head+'：\n```\n'+a.text+'\n```';}).join('\n\n');
    }
    try{
      const modeNow=overrideSteer||steerPref;
      if(isSubCh(channel)){const sa=subOfCh(channel);if(!sa)throw Error('子代理已删除');await act('teamSubSend',{subId:sa.id,text:text||'请查看我发送的图片附件。',attachments:sendAtts},$('tc-send'));}
      else await act('teamSend',{text,channel,attachments:sendAtts,steerMode:modeNow},$('tc-send'));
      input.value='';attachments=[];drawAttach();autoGrow();syncSendBtn();
    }catch{}
  }
  /* hark-collab-files: 协作里的文件（输入框附件、消息里的附件）显示成「图标 + 文件名」的文件块；左键预览，中键在编辑器打开 */
  const ocDecodePath = (h) => { h = String(h || '').trim(); if (/^file:\/\//i.test(h)) { h = h.replace(/^file:\/\/\/?/i, ''); try { h = decodeURIComponent(h); } catch {} if (/^[a-zA-Z]:/.test(h)) h = h[0].toUpperCase() + h.slice(1); } return h; };
  const ocBaseName = (p) => { const s = ocDecodePath(p).replace(/[\\/]+$/, ''); return s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1).replace(/:\d+(-\d+)?$/, '') || s; };
  const ocIsImg = (p) => /\.(png|jpe?g|gif|webp|bmp|ico|svg|avif)$/i.test(String(p || ''));
  const ocFileVectorSvg = (p) => {
    const s = String(p || '').toLowerCase();
    if (ocIsImg(s)) return '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="12" height="10" rx="1.5"/><circle cx="5.8" cy="6.4" r="1.1"/><path d="M2.5 12l3.4-3.4 2.4 2.4 2-2 3.2 3"/></svg>';
    if (/\.(csv|tsv|xlsx|xls)$/.test(s)) return '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><line x1="2" y1="6.2" x2="14" y2="6.2"/><line x1="2" y1="9.8" x2="14" y2="9.8"/><line x1="6.3" y1="2.5" x2="6.3" y2="13.5"/></svg>';
    if (/\.(zip|7z|rar|tar|gz|tgz|vsix)$/.test(s)) return '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.2" width="11" height="11.6" rx="1.5"/><line x1="8" y1="2.5" x2="8" y2="8.8" stroke-dasharray="1.4 1.4"/><rect x="6.6" y="9.2" width="2.8" height="2.3" rx="0.5"/></svg>';
    if (/\.(html?|xhtml)$/.test(s)) return '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><line x1="2" y1="5.8" x2="14" y2="5.8"/></svg>';
    if (/\.(mp3|wav|ogg|flac|m4a|aac|opus|mp4|webm|mov)$/.test(s)) return '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><polygon points="5.6 4.2 12 8 5.6 11.8"/></svg>';
    if (/\.(js|mjs|cjs|ts|tsx|jsx|py|rs|go|java|c|h|cpp|cs|css|json|jsonc|yaml|yml|toml|sql|sh|ps1|vue|svelte)$/.test(s)) return '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><polyline points="5.2 4.5 2 8 5.2 11.5"/><polyline points="10.8 4.5 14 8 10.8 11.5"/><line x1="9.1" y1="3.2" x2="6.9" y2="12.8"/></svg>';
    return '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 2h6.2L13 5.3V13a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><polyline points="9.5 2 9.5 5.5 13 5.5"/></svg>';
  };
  const ocFileIcon = (p) => { const i = document.createElement('span'); i.className = 'tc-file-ic'; i.innerHTML = ocFileVectorSvg(p); return i; };
  const ocFileChip = (ref, label) => { const p = ocDecodePath(ref); const a = document.createElement('a'); a.className = 'tc-md-link tc-file-chip'; a.setAttribute('href', p); a.title = p + '\n左键预览 · 中键在编辑器打开'; a.append(ocFileIcon(p)); const n = document.createElement('span'); n.className = 'tc-file-name'; n.textContent = label || ocBaseName(p); a.append(n); ocChipStyle(a); return a; };
  function ocChipStyle(a) { /* hark-collab-files3: 和 Chat 附件同款 */ Object.assign(a.style, { display: 'inline-flex', alignItems: 'center', gap: '4px', maxWidth: '260px', height: '22px', padding: '0 6px 0 2px', margin: '2px 4px 2px 0', borderRadius: '4px', border: '1px solid var(--vscode-chat-requestBorder, var(--vscode-input-background, rgba(128,128,128,.35)))', background: 'transparent', fontFamily: 'inherit', fontSize: '12px', lineHeight: '20px', cursor: 'pointer', verticalAlign: 'middle', boxSizing: 'border-box', overflow: 'hidden', textDecoration: 'none', color: 'var(--vscode-foreground)', whiteSpace: 'nowrap' }); const n = a.querySelector('.tc-file-name'); if (n) Object.assign(n.style, { minWidth: '0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--vscode-foreground)' }); const i = a.querySelector('.tc-file-ic'); if (i) Object.assign(i.style, { flex: 'none', display: 'inline-flex', color: i.classList.contains('img') ? '#a074c4' : 'var(--vscode-symbolIcon-fileForeground, var(--vscode-descriptionForeground))' }); a.addEventListener('mouseenter', () => { a.style.background = 'var(--vscode-toolbar-hoverBackground, rgba(90,93,94,.31))'; }); a.addEventListener('mouseleave', () => { a.style.background = 'transparent'; }); }
  window.__ocDecodePath = ocDecodePath; // hark-collab-files2: 第二段脚本（文件链接的点击处理）也要用
  const ocAttOf = (it) => { const ref = it?.path || it?.uri || (/^(file:\/\/|[a-zA-Z]:[\\/]|\/)/.test(String(it?.name || '')) ? it.name : ''); const p = ref ? ocDecodePath(ref) : ''; const isImg = it?.kind === 'image' || ocIsImg(p || it?.name) || /^image\//i.test(it?.mimeType || ''); return { name: String(it?.name || '上下文'), text: typeof it?.text === 'string' ? it.text : '', path: p, mimeType: it?.mimeType || '', kind: isImg ? 'image' : (it?.binary ? 'binary' : 'text'), binary: !!it?.binary || isImg, dataUrl: it?.dataUrl || '' }; };
  (() => { if (document.getElementById('tc-file-style')) return; const st = document.createElement('style'); st.id = 'tc-file-style'; st.nonce = document.querySelector('script[nonce]')?.nonce || ''; st.textContent = `
.tc-file-chip{display:inline-flex;align-items:center;gap:6px;max-width:280px;height:25px;padding:0 8px 0 6px;margin:2px 4px 2px 0;border-radius:5px;border:1px solid var(--vscode-chat-requestBorder,var(--vscode-widget-border,rgba(128,128,128,.25)));background:color-mix(in srgb,var(--vscode-editor-background,#18181b) 80%,var(--vscode-foreground,#fff) 2%);font-family:inherit;font-size:12px;line-height:23px;cursor:pointer;vertical-align:middle;box-sizing:border-box;overflow:hidden;text-decoration:none!important;transition:border-color .11s ease,background .11s ease}
.tc-file-chip,.tc-file-chip .tc-file-name,#tc-attach-list .tc-file-chip,#tc-attach-list .tc-file-chip .tc-file-name{color:var(--vscode-foreground)!important;text-decoration:none!important}
.tc-file-chip:hover{background:var(--vscode-toolbar-hoverBackground,rgba(90,93,94,.31))}
.tc-file-chip:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
.tc-file-ic{flex:none;display:inline-flex;color:var(--vscode-symbolIcon-fileForeground,var(--vscode-descriptionForeground))}
.tc-file-ic.img{color:#a074c4}
.tc-file-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#tc-attach-list .tc-attach-chip.tc-file-chip{width:auto;max-width:240px;padding:0 6px 0 1px;background:transparent}
#tc-attach-list .tc-file-chip .tc-attach-x{flex:none;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;margin:0;padding:0;border:0;border-radius:3px;background:transparent;color:var(--vscode-foreground);opacity:.8;cursor:pointer}
#tc-attach-list .tc-file-chip .tc-attach-x:hover{opacity:1;background:var(--vscode-toolbar-hoverBackground,rgba(90,93,94,.31))}
details.tc-att-body{margin:2px 0 6px}
details.tc-att-body>summary{cursor:pointer;font-size:11px;color:var(--vscode-descriptionForeground);list-style:none;padding:1px 2px}
details.tc-att-body>summary::-webkit-details-marker{display:none}
details.tc-att-body>summary::before{content:'▸ ';}details.tc-att-body[open]>summary::before{content:'▾ ';}`; document.head.append(st); })();
  let attachments=[];
  function composerHasContent(){return !!($('tc-input').value.trim()||attachments.length);}
  function stopReply(){act('teamStop',{channel},$('tc-send')).catch(()=>{});}
  const ICON_SEND='<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V3.5M3.8 7.5 8 3.3l4.2 4.2"/></svg>',ICON_STOP='<svg viewBox="0 0 16 16" width="16" height="16"><rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor"/></svg>';
  let sendMode='';
  function syncSendBtn(){
    const b=$('tc-send'),sb=$('tc-steer-btn'),stopB=$('tc-stop');if(!b)return;
    const busyHere=isSubCh(channel)?['running','queued'].includes(subOfCh(channel)?.status):!!(data?.team?.busy&&data.team.busy.channel===channel);
    const busyStop=standalone?busyHere:(isSubCh(channel)?busyHere:!!data?.team?.busy);
    const has=composerHasContent(),mode=busyStop&&!has?'stop':'send';
    if(sb)sb.hidden=!(busyHere&&has);
    if(stopB)stopB.hidden=!(busyHere&&has);
    b.classList.toggle('is-empty',!has&&!busyStop);b.disabled=!has&&!busyStop;
    const label=mode==='stop'?'停止回复':(busyHere?(steerPref==='queue'?'排队发送 (Enter)':'插话发送 (Enter)'):'发送 (Enter)');
    b.title=label;b.setAttribute('aria-label',mode==='stop'?'停止':'发送');
    if(mode===sendMode)return;sendMode=mode;b.innerHTML=mode==='stop'?ICON_STOP:ICON_SEND;b.classList.toggle('is-stop',mode==='stop');
  }
  function steerMenu(anchor){
    tcMenu(anchor,[
      {label:'成员回复期间发送方式',disabled:true},
      {label:'插话发送（下一工具步立即注入）',hint:'steer',checked:steerPref==='steer',run:()=>{steerPref='steer';syncSendBtn();if(composerHasContent())send('steer');}},
      {label:'排队发送（本轮回复结束后继续）',hint:'queue',checked:steerPref==='queue',run:()=>{steerPref='queue';syncSendBtn();if(composerHasContent())send('queue');}},
      '-',
      {label:'立即停止当前回复',run:()=>stopReply()}
    ]);
  }
  function drawAttach(){
    const box=$('tc-attach-list');if(!box)return;box.replaceChildren();
    attachments.forEach((a,i)=>{
      const isImg=a.kind==='image'||ocIsImg(a.path||a.name)||/^image\//i.test(a.mimeType||'');
      const image=!!(isImg&&(a.dataUrl||a.path));
      const label=a.isPasted?'粘贴的图像':a.name||ocBaseName(a.path);
      const iconRef=a.path||a.fileName||(image&&!ocIsImg(a.name)?'image.png':a.name);
      const c=ocFileChip(iconRef,label);c.classList.add('tc-attach-chip');
      if(a.isPasted)c.style.color='var(--vscode-charts-yellow,#d6ae54)';
      if(image){c.removeAttribute('href');c.classList.remove('tc-md-link');c.tabIndex=0;c.setAttribute('role','button');c.title=label+' · 查看图片';
        const open=()=>openLightbox(a.dataUrl||a.path,label,imageGroup(attachments));c.onclick=e=>{if(!e.target.closest('.tc-attach-x'))open();};c.onkeydown=e=>{if(e.target===c&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open();}};
      }else if(!a.path){c.removeAttribute('href');c.classList.remove('tc-md-link');c.title=a.name;}else c.title=a.path+'\n左键预览 · 中键在编辑器打开';
      const x=el('button',null,'tc-attach-x');x.type='button';x.title='移除';x.setAttribute('aria-label','移除');
      x.innerHTML='<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
      x.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();attachments.splice(i,1);drawAttach();syncSendBtn();});
      x.addEventListener('mousedown',ev=>ev.stopPropagation());
      c.style.maxWidth='240px';c.prepend(x);box.append(c);
    });
  }
  const readAsDataUrl=file=>new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(String(fr.result||''));fr.onerror=()=>rej(fr.error||Error('读取失败'));fr.readAsDataURL(file);});
  async function addFiles(files,fromClipboard=false){
    for(const f of files){
      if(!f)continue;
      const isImg=/^image\//i.test(f.type||'')||ocIsImg(f.name||'');
      if(isImg){
        if(f.size>12*1024*1024){notice((f.name||'图片')+' 超过 12 MB，请压缩后再发',true);continue;}
        try{
          const dataUrl=await readAsDataUrl(f);
          const pasted=fromClipboard&&(!f.name||/^image\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name));
          const nm=pasted?'粘贴的图像':f.name||'图像';
          attachments.push({name:nm,isPasted:pasted,fileName:f.name||'image.png',mimeType:f.type||'image/png',kind:'image',binary:true,size:f.size,dataUrl});
        }catch{notice((f.name||'图片')+' 读取失败',true);}
        continue;
      }
      if(f.size>2*1024*1024){notice(f.name+' 超过 2 MB，建议直接用 @文件名 让成员按需读取',true);continue;}
      try{
        const t=await f.text();
        if(/\u0000/.test(t.slice(0,2000))){
          const dataUrl=await readAsDataUrl(f);
          attachments.push({name:f.name,mimeType:f.type||'application/octet-stream',kind:'binary',binary:true,size:f.size,dataUrl});
        }else{
          attachments.push({name:f.name,mimeType:f.type||'text/plain',kind:'text',size:f.size,text:t});
        }
      }catch{notice(f.name+' 读取失败',true);}
    }
    drawAttach();syncSendBtn();$('tc-input').focus();
  }
  setTimeout(()=>{
    $('tc-attach')?.addEventListener('click',async e=>{if(e.shiftKey){$('tc-file').click();return;}if(globalThis.__tcCtxOpen){globalThis.__tcCtxOpen((a,i)=>act(a,i),items=>{for(const it of items||[])if(it&&(typeof it.text==='string'||it.path||it.dataUrl)&&!attachments.some(a=>a.name===it.name&&a.path===(it.path||'')))attachments.push(ocAttOf(it));drawAttach();syncSendBtn();$('tc-input').focus();});return;}try{const r=await act('teamAttachContext',{},e.currentTarget);for(const it of r?.items||[])if(it&&(typeof it.text==='string'||it.path||it.dataUrl)&&!attachments.some(a=>a.name===it.name&&a.path===(it.path||'')))attachments.push(ocAttOf(it));drawAttach();syncSendBtn();$('tc-input').focus();}catch{}});
    $('tc-file')?.addEventListener('change',e=>{addFiles([...e.target.files]);e.target.value='';});
    {const mb=$('tc-more-btn');if(mb)mb.remove();}
    $('tc-steer-btn')?.addEventListener('click',e=>{e.stopPropagation();steerMenu(e.currentTarget);});
    const inp=$('tc-input');inp.addEventListener('input',syncSendBtn);
    inp.addEventListener('paste',e=>{
      const fs=[...(e.clipboardData?.files||[])];
      const files=fs.length?fs:[...(e.clipboardData?.items||[])].filter(it=>it.kind==='file').map(it=>it.getAsFile()).filter(Boolean);
      if(files.length){e.preventDefault();addFiles(files,true);}
    });
    const wrap=inp.closest('.tc-composer');
    wrap?.addEventListener('dragover',e=>{e.preventDefault();wrap.classList.add('drag');});
    wrap?.addEventListener('dragleave',()=>wrap.classList.remove('drag'));
    wrap?.addEventListener('drop',e=>{e.preventDefault();wrap.classList.remove('drag');addFiles([...(e.dataTransfer?.files||[])]);});
    syncSendBtn();
  },0);
  let at=null,ctxSearchTimer=0,ctxCachedFiles=[],ctxCachedQuery='';
  const BUILTIN_SLASH=[
    {id:'slash:compact',kind:'slash',insert:'/compact ',name:'/compact',desc:'整理压缩当前会话早期上下文'},
    {id:'slash:goal',kind:'slash',insert:'/goal ',name:'/goal',desc:'查看或设定本会话固定目标'},
    {id:'slash:tools',kind:'slash',insert:'/tools',name:'/tools',desc:'打开本对话可用工具开关面板',runNow:()=>openToolsModal()},
    {id:'slash:clear',kind:'slash',insert:'/clear',name:'/clear',desc:'清空当前对话记录',runNow:()=>act('teamClearChat',{channel}).catch(()=>{})},
    {id:'slash:commands',kind:'slash',insert:'/commands',name:'/commands',desc:'查看项目自定义命令 (.allde/commands)',runNow:()=>act('teamMoreCmd',{op:'commands',channel}).catch(()=>{})},
    {id:'slash:skills',kind:'slash',insert:'/skills',name:'/skills',desc:'查看已加载技能 (SKILL.md)',runNow:()=>act('teamMoreCmd',{op:'skills',channel}).catch(()=>{})},
    {id:'slash:memory',kind:'slash',insert:'/memory',name:'/memory',desc:'打开项目记忆与说明文件',runNow:()=>act('teamMoreCmd',{op:'memory',channel}).catch(()=>{})}
  ];
  const BUILTIN_AT_CTX=[
    {id:'ctx:codebase',kind:'ctx',insert:'@codebase ',name:'@codebase',desc:'自动检索工作区相关代码片段'},
    {id:'ctx:git',kind:'ctx',insert:'@git ',name:'@git',desc:'附带当前 Git 分支、状态与最近提交'},
    {id:'ctx:problems',kind:'ctx',insert:'@problems ',name:'@problems',desc:'附带当前 VS Code 诊断报错与警告'}
  ];
  function popQuery(){
    const input=$('tc-input'),pos=input.selectionStart??0,before=input.value.slice(0,pos);
    if(/^\/[a-zA-Z0-9_-]*$/.test(before)){
      return {mode:'slash',start:0,end:pos,q:before.slice(1).toLowerCase()};
    }
    const i=before.lastIndexOf('@');if(i<0)return null;
    const q=before.slice(i+1);if(/[\s@]/.test(q)||q.length>48)return null;
    if(i>0&&/[A-Za-z0-9_.]/.test(before[i-1]))return null;
    return {mode:'at',start:i,end:pos,q};
  }
  function closeAt(){at=null;clearTimeout(ctxSearchTimer);const p=$('tc-at-pop');if(p)p.hidden=true;}
  function updateAt(){
    const hit=popQuery();if(!hit){closeAt();return;}
    const q=hit.q.toLowerCase();
    let list=[];
    if(hit.mode==='slash'){
      const custom=(team().slashCommands||[]).map(c=>({id:'slash:'+c.name,kind:'slash',insert:'/'+c.name+' ',name:'/'+c.name,desc:c.description||('自定义命令 · '+(c.source||'project'))}));
      const seen=new Set();
      for(const it of [...BUILTIN_SLASH,...custom]){
        if(seen.has(it.name))continue;seen.add(it.name);
        if(!q||it.name.slice(1).toLowerCase().includes(q)||it.desc.toLowerCase().includes(q))list.push(it);
      }
    }else{
      if(isGroupCh(channel)){
        for(const m of canvasMembers().filter(x=>x.enabled)){
          if(!q||m.name.toLowerCase().includes(q)||roleName(m.roleId).toLowerCase().includes(q)){
            list.push({id:'mem:'+m.id,kind:'member',memberId:m.id,insert:'@'+m.name+' ',name:m.name,desc:m.kind==='api'||m.kind==='chat'?roleName(m.roleId):'外部 MCP'});
          }
        }
      }
      for(const c of BUILTIN_AT_CTX){
        if(!q||c.name.slice(1).includes(q)||c.desc.toLowerCase().includes(q))list.push(c);
      }
      for(const f of ctxCachedFiles){
        if(!q||f.relPath.toLowerCase().includes(q)||f.name.toLowerCase().includes(q)){
          list.push({id:'file:'+f.relPath,kind:'file',insert:'@'+f.relPath+' ',name:f.name,desc:f.relPath,path:f.path});
        }
      }
      if(q!==ctxCachedQuery){
        clearTimeout(ctxSearchTimer);
        ctxSearchTimer=setTimeout(()=>{
          ctxCachedQuery=q;
          api('teamCtxSearch',{query:q,channel}).then(r=>{
            if(Array.isArray(r?.files)){ctxCachedFiles=r.files;if(at&&at.mode==='at')updateAt();}
          }).catch(()=>{});
        },120);
      }
    }
    if(!list.length){closeAt();return;}
    const prevId=at?.list?.[at.index]?.id,keep=Math.max(0,list.findIndex(x=>x.id===prevId));
    at={...hit,list:list.slice(0,24),index:keep};
    drawAt();
  }
  function drawAt(){
    const pop=$('tc-at-pop');pop.replaceChildren();
    pop.append(el('div',at.mode==='slash'?'斜杠命令（↑↓ 选择，Enter 执行/补全）':(isGroupCh(channel)?'选择 @ 成员 或 引用上下文 / 文件':'引用上下文或工作区文件'),'tc-at-head'));
    at.list.forEach((it,i)=>{
      const row=el('div',null,'tc-at-item'+(i===at.index?' active':''));
      row.setAttribute('role','option');row.setAttribute('aria-selected',String(i===at.index));
      if(it.kind==='member')row.append(avatar(it.memberId,true));
      else if(it.kind==='file')row.append(ocFileIcon(it.path||it.name));
      else row.append(el('span',it.kind==='slash'?'⌘':'#','tc-at-ic'));
      row.append(el('span',it.name,'tc-at-name'),el('span',it.desc||'','tc-at-role'));
      row.addEventListener('mousedown',event=>{event.preventDefault();pickAt(i);});
      row.addEventListener('mouseenter',()=>{if(!at)return;at.index=i;[...pop.querySelectorAll('.tc-at-item')].forEach((r,k)=>r.classList.toggle('active',k===i));});
      pop.append(row);
    });
    pop.hidden=false;pop.querySelector('.tc-at-item.active')?.scrollIntoView({block:'nearest'});
  }
  function pickAt(i){
    if(!at)return;const it=at.list[i];if(!it)return;
    const input=$('tc-input');
    if(it.runNow){input.value=input.value.slice(0,at.start)+input.value.slice(at.end);closeAt();autoGrow();syncSendBtn();it.runNow();return;}
    const text=it.insert||((it.kind==='slash'?'':'@')+it.name+' ');
    input.value=input.value.slice(0,at.start)+text+input.value.slice(at.end);
    const pos=at.start+text.length;closeAt();input.focus();input.selectionStart=input.selectionEnd=pos;autoGrow();syncSendBtn();
  }
  $('tc-send').onclick=()=>{if(composerHasContent())send();else if((standalone?data?.team?.busy?.channel===channel:data?.team?.busy)||isSubCh(channel))stopReply();};
  $('tc-input').addEventListener('input',()=>{autoGrow();updateAt();});
  $('tc-input').addEventListener('click',updateAt);$('tc-input').addEventListener('scroll',()=>{$('tc-input-mirror').scrollTop=$('tc-input').scrollTop;});$('tc-input').addEventListener('blur',()=>setTimeout(closeAt,120));
  $('tc-input').addEventListener('keydown',event=>{
    if(at&&!event.isComposing){if(event.key==='ArrowDown'){event.preventDefault();at.index=(at.index+1)%at.list.length;drawAt();return;}if(event.key==='ArrowUp'){event.preventDefault();at.index=(at.index-1+at.list.length)%at.list.length;drawAt();return;}if((event.key==='Enter'&&!event.ctrlKey&&!event.metaKey)||event.key==='Tab'){event.preventDefault();pickAt(at.index);return;}if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeAt();return;}}
    if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&event.keyCode!==229){event.preventDefault();closeAt();if(composerHasContent())send();else if(standalone?data?.team?.busy?.channel===channel:data?.team?.busy)stopReply();}});
  $('tc-input').addEventListener('keyup',event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key))updateAt();});

  $('tc-stop').onclick=stopReply;
  $('tc-rules').onclick=()=>{const box=$('tc-rules-box');box.hidden=!box.hidden;if(!box.hidden){$('tc-rules-text').value=team().rules||'';$('tc-rules-text').focus();}};
  $('tc-rules-cancel').onclick=()=>{$('tc-rules-box').hidden=true;};
  $('tc-rules-save').onclick=()=>act('teamRules',{rules:$('tc-rules-text').value},$('tc-rules-save')).then(()=>{$('tc-rules-box').hidden=true;}).catch(()=>{});
  $('tc-clear').title='清空当前会话的聊天记录（再点一次确认）';let clearArmed=false;$('tc-clear').onclick=async()=>{if(!clearArmed){clearArmed=true;$('tc-clear').textContent='确认清空？';setTimeout(()=>{clearArmed=false;$('tc-clear').textContent='清空';},3000);return;}clearArmed=false;$('tc-clear').textContent='清空';await act('teamClearChat',{channel}).catch(()=>{});};

  // ---------- 总体 ----------
  // ---------- 团队预设（所有项目通用：画布上的成员、位置、连线、子代理设置） ----------
  const presets=()=>data?.team?.presets||[];
  function closePresetPop(){$('tc-presetpop').hidden=true;$('tc-preset-btn').setAttribute('aria-expanded','false');presetArm=null;}
  function drawPresetPop(){const pop=$('tc-presetpop'),old=$('tc-preset-name'),keep=old?.value||'',focused=document.activeElement===old;pop.replaceChildren();
    pop.append(el('div','团队预设 · 所有项目通用','tc-addpop-head'));
    if(!presets().length)pop.append(el('div','还没有预设。把当前画布存成预设，别的项目一键套用。','tc-preset-empty'));
    for(const p of presets()){const row=el('div',null,'tc-preset-row'),t=el('span',null,'tc-addpop-text');t.append(el('span',p.name,'tc-addpop-name'),el('span',`${p.count} 位成员 · ${p.links} 条连线`+(p.isDefault?' · 新项目默认':''),'tc-addpop-sub'));row.append(t);
      const armed=presetArm===p.id,apply=el('button',armed?'确认替换':'套用','tc-ghost tc-preset-apply'+(armed?' armed':''));apply.type='button';apply.title='用这个预设替换当前项目画布上的成员、连线和子代理设置';
      apply.onclick=async()=>{if(canvasMembers().length&&presetArm!==p.id){presetArm=p.id;drawPresetPop();return;}presetArm=null;try{await act('teamPresetApply',{presetId:p.id},apply);localPos={};selection.clear();closePresetPop();setTimeout(fitView,80);}catch{}};
      const upd=el('button','覆盖','tc-ghost');upd.type='button';upd.title='用当前画布覆盖这个预设';upd.onclick=async()=>{try{await act('teamPresetSave',{presetId:p.id,name:p.name},upd);notice(`已用当前画布更新预设「${p.name}」`);}catch{}};
      const star=el('button',p.isDefault?'★':'☆','tc-icon-btn tc-preset-star'+(p.isDefault?' on':''));star.type='button';star.title=p.isDefault?'取消新项目默认':'设为新项目默认：新项目第一次打开团队画布时自动套用';star.onclick=async()=>{try{await act('teamPresetDefault',{presetId:p.isDefault?null:p.id},star);}catch{}};
      const delArmed=presetArm==='del:'+p.id,del=el('button',delArmed?'删除?':'✕','tc-icon-btn tc-preset-del'+(delArmed?' armed':''));del.type='button';del.title='删除预设（已套用的项目不受影响）';del.onclick=async()=>{if(!delArmed){presetArm='del:'+p.id;drawPresetPop();return;}presetArm=null;try{await act('teamPresetDelete',{presetId:p.id},del);}catch{}};
      row.append(apply,upd,star,del);pop.append(row);}
    const form=el('form',null,'tc-preset-new'),input=el('input');input.id='tc-preset-name';input.placeholder='新预设名称，如：前后端小队';input.maxLength=40;input.value=keep;const save=el('button','存为预设','tc-primary');save.type='submit';form.append(input,save);
    form.onsubmit=async event=>{event.preventDefault();const name=input.value.trim();if(!name){input.focus();return;}if(!canvasMembers().length){notice('画布上还没有成员，先把成员加进来再存预设',true);return;}try{await act('teamPresetSave',{name},save);$('tc-preset-name')&&($('tc-preset-name').value='');}catch{}};
    pop.append(form);if(focused)input.focus();}
  $('tc-preset-btn').onclick=event=>{event.stopPropagation();if($('tc-presetpop').hidden){presetArm=null;drawPresetPop();$('tc-presetpop').hidden=false;$('tc-preset-btn').setAttribute('aria-expanded','true');}else closePresetPop();};
  function render(value){
    const previous=data;data=value;clearChatRoots();if(previous&&previous.workspaceId!==data.workspaceId){wEdits={};closeWidgetEdit(false);closeWidgetPop();}applyEdits();if(previous&&previous.workspaceId!==data.workspaceId){localPos={};lastChatKey='';lastConvKey='';linkFrom=null;selectedEdge=null;if(!standalone)channel='group';selection.clear();pendingLinks.clear();closeEditor();}
    if(standalone)channel=String(standalone.channel||channel||'group');
    if(!previous||previous.workspaceId!==data.workspaceId){const v=views[data.workspaceId];view=v&&Number.isFinite(v.k)&&Number.isFinite(v.x)&&Number.isFinite(v.y)?{x:v.x,y:v.y,k:v.k}:{x:0,y:0,k:1};canvasHooks.needFit=!v;remember();}
    $('collaboration-content').hidden=false;
    drawTeamPick();
    if(data.staff?.error)notice(data.staff.error,true);
    syncPages();
    if(morePanel&&!members().some(m=>m.id===baseOf(morePanel.id)&&!m.temporary))closeMorePanel();if(!drag&&!marquee&&isCanvasVisible())drawCanvas();if(!standalone){if(editing&&!$('tc-form').hidden){const found=members().find(m=>m.id===editing.id);if(found){editing=found;syncEditorHeader();drawSubList();}else closeEditor(false);}ensureMemberEditorDefault();drawMembers();}if(!$('tc-presetpop').hidden)drawPresetPop();drawChatPage();updateHint();updateTabDot();syncStandaloneHead();syncCollabViewState();
  }
  /* collab-v4: 页头 = 团队。下拉只用来切换团队；＋ 新建；齿轮打开「团队设置」（名称、工作区、删除）。
     工作区只是「默认在哪个文件夹干活」，改它不影响成员、对话和别的团队；每个对话还能单独换。预设已去掉。 */
  const teamList=()=>data?.teams||[];
  const curTeam=()=>teamList().find(t=>t.id===data?.workspaceId);
  function drawTeamPick(){const ws=$('workspace');if(!ws)return;const list=teamList(),sig=JSON.stringify([list.map(t=>[t.id,t.name,t.root]),data.workspaceId]);if(ws.dataset.sig!==sig||!ws.options.length){ws.replaceChildren(...list.map(t=>{const o=option(t.id,t.name);return o;}),(()=>{const s=option('','──────────');s.disabled=true;return s;})(),option('__tc_new','＋ 新建团队…'));ws.dataset.sig=sig;}
    if(ws.value!==data.workspaceId)ws.value=data.workspaceId;const cur=curTeam();ws.title='切换团队（当前：'+(cur?.name||'')+'）';
    const span=$('cv-proj-path');if(span){span.hidden=true;span.style.setProperty('display','none','important');}{const ab=$('add-workspace');if(ab){ab.hidden=true;ab.style.setProperty('display','none','important');}}if(false){span.textContent=cur?.root?baseName(cur.root):'未设工作区';span.classList.toggle('empty',!cur?.root);span.title=cur?.root?'工作区：'+cur.root+'\n点一下更换':'点一下给这个团队设工作区';}
    if(teamPop)drawTeamPop();}
  $('workspace').onchange=()=>{const v=$('workspace').value;if(v==='__tc_new'||v==='__tc_set'){$('workspace').value=data.workspaceId;closeTeamPop();if(v==='__tc_new')act('teamCreate',{},$('workspace')).catch(()=>{});else{drawTeamPop();teamPop?.querySelector('input')?.focus();}return;}if(v&&v!==data.workspaceId){closeTeamPop();act('selectWorkspace',{workspaceId:v}).catch(()=>{$('workspace').value=data.workspaceId;});}};
  $('add-workspace').onclick=()=>{closeTeamPop();act('teamCreate',{},$('add-workspace')).catch(()=>{});};
  var teamPop=null,teamDelArm=false;
  function closeTeamPop(){if(teamPop){teamPop.remove();teamPop=null;}teamDelArm=false;$('tc-team-gear')?.setAttribute('aria-expanded','false');}
  function drawTeamPop(){const cur=curTeam();if(!cur){closeTeamPop();return;}const old=teamPop?.querySelector('input'),keep=old&&document.activeElement===old?old.value:null;
    const pop=teamPop||el('div',null,'tc-teampop');pop.replaceChildren();pop.setAttribute('role','dialog');pop.setAttribute('aria-label','团队设置');
    pop.append(el('div','团队设置','tc-teampop-head'));
    const nameRow=el('label',null,'tc-teampop-row');nameRow.append(el('span','名称','tc-teampop-lbl'));const inp=el('input');inp.maxLength=60;inp.value=keep??cur.name;inp.placeholder='团队名称';
    let sent=cur.name;const saveName=()=>{const v=inp.value.trim();if(!v){inp.value=cur.name;return;}if(v!==sent){sent=v;act('teamRename',{teamId:cur.id,name:v}).catch(()=>{});}};
    inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();saveName();inp.blur();}if(e.key==='Escape'){inp.value=cur.name;inp.blur();}};inp.onblur=saveName;nameRow.append(inp);pop.append(nameRow);
    /* collab-noteamroot-20261126: 团队没有工作区，只有对话有 */if(false){const rootRow=el('div',null,'tc-teampop-row');rootRow.append(el('span','工作区','tc-teampop-lbl'));const rp=el('span',cur.root||'还没设，默认用 AllDe 当前打开的文件夹','tc-teampop-path'+(cur.root?'':' empty'));rp.title=cur.root||'';rootRow.append(rp);
    const pick=el('button','选择…','tc-ghost');pick.type='button';pick.onclick=()=>act('teamSetRoot',{teamId:cur.id},pick).catch(()=>{});rootRow.append(pick);
    if(cur.root){const clr=el('button','清除','tc-ghost');clr.type='button';clr.title='不指定，跟随 AllDe 当前打开的文件夹';clr.onclick=()=>act('teamSetRoot',{teamId:cur.id,root:''},clr).catch(()=>{});rootRow.append(clr);}
    pop.append(rootRow);}pop.append(el('div','工作区在每个对话的输入框下方单独选。','tc-teampop-note'));
    const foot=el('div',null,'tc-teampop-foot');const del=el('button',teamList().length<2?'删除团队（至少留一个）':'删除团队','tc-ghost tc-danger');del.type='button';del.disabled=teamList().length<2;del.onclick=()=>{closeTeamPop();act('teamRemove',{teamId:cur.id}).catch(()=>{});};
    const nb=el('button','＋ 新建团队','tc-ghost');nb.type='button';nb.onclick=()=>{closeTeamPop();act('teamCreate',{},nb).catch(()=>{});};foot.append(nb,el('span',null,'tc-grow'),del);pop.append(foot);
    if(!teamPop){teamPop=pop;document.body.append(pop);const g=($('workspace')||$('tc-team-gear')).getBoundingClientRect();pop.style.top=Math.round(g.bottom+6)+'px';pop.style.left=Math.max(8,Math.round(Math.min(g.left-8,window.innerWidth-pop.offsetWidth-8)))+'px';}
    if(keep!==null){inp.focus();}}
  {const add=$('add-workspace');if(add){add.title='新建团队';add.setAttribute('aria-label','新建团队');
     if(false&&!$('tc-team-gear')){const g=el('button',null,'tc-icon-btn tc-team-gear');g.id='tc-team-gear';g.type='button';g.title='团队设置：名称、删除';g.setAttribute('aria-label','团队设置');g.setAttribute('aria-haspopup','dialog');g.setAttribute('aria-expanded','false');
       g.onclick=e=>{e.stopPropagation();if(teamPop){closeTeamPop();return;}drawTeamPop();g.setAttribute('aria-expanded','true');teamPop.querySelector('input')?.focus();};add.after(g);}}
   const w=$('workspace');if(w)w.setAttribute('aria-label','团队');const pj=document.querySelector('.cv-proj');if(pj){pj.title='';pj.classList.add('tc-teamsel');}
   const span=$('cv-proj-path');if(span&&pj&&span.parentElement===pj)pj.after(span);if(span){span.setAttribute('role','button');span.tabIndex=0;const go=()=>{const c=curTeam();if(c)act('teamSetRoot',{teamId:c.id},span).catch(()=>{});};span.onclick=go;span.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go();}};}
   document.addEventListener('pointerdown',e=>{if(teamPop&&!e.target.closest('.tc-teampop,#tc-team-gear'))closeTeamPop();},true);
   document.addEventListener('keydown',e=>{if(e.key==='Escape'&&teamPop){closeTeamPop();e.stopPropagation();}},true);
   /* 预设已去掉 */const pw=document.querySelector('.cv-presetwrap');if(pw){const sep=pw.previousElementSibling;if(sep?.classList.contains('cv-sep'))sep.remove();pw.hidden=true;pw.style.display='none';}}
  {const head=document.querySelector('#page-chat .tc-convs-head');if(head&&!$('tc-conv-new')){head.replaceChildren(el('span','对话','tc-convs-title'));const nb=el('button',null,'tc-conv-newbtn');nb.id='tc-conv-new';nb.type='button';nb.title='新对话';nb.setAttribute('aria-label','新对话');nb.append(el('span',null,'tc-conv-newico'),el('span','新对话'));nb.onclick=()=>newConv(nb);head.append(nb);}}
  {const titleWrap=document.querySelector('#page-chat .tc-chat-title');if(titleWrap&&!standalone){titleWrap.title='中键在新页面打开此对话';titleWrap.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault();});titleWrap.addEventListener('auxclick',e=>{if(e.button!==1)return;e.preventDefault();e.stopPropagation();openStandaloneConv(channel);});}}
  $('refresh').onclick=()=>act('refresh',{},$('refresh')).catch(()=>{});
  let lastStateSig='';
  window.addEventListener('message',event=>{const message=event.data;if(!message||typeof message!=='object')return;if(message.type==='selectChannel'&&message.channel){page='chat';channel=String(message.channel);lastChatKey='';lastConvKey='';if(data){try{render(data);}catch{}}return;}if(message.type==='state'){const sig=JSON.stringify(message.value);if(sig===lastStateSig)return;lastStateSig=sig;render(message.value);return;}if(message.type==='error'){notice(message.message,true);return;}if(message.type==='result'){const entry=pending.get(message.id);if(!entry)return;pending.delete(message.id);if(message.error)entry.reject(Error(message.error));else entry.resolve(message.value);}});
  if(window.__ALLDE_BOOT__?.state){try{lastStateSig=JSON.stringify(window.__ALLDE_BOOT__.state);render(window.__ALLDE_BOOT__.state);}catch{}}
  vscode.postMessage({type:'ready'});
;(()=>{const g=id=>document.getElementById(id);const run=(a,b,inp)=>{try{const r=act(a,inp||{},b);r?.catch?.(()=>{});}catch{}};
  // AllDe p31: 按扩展端传来的 teamCaps 把语音按钮置灰并加提示；不用 disabled，点了仍会让扩展端弹出原因说明
  const ocCap=(id,ok,tip)=>{const b=g(id);if(!b)return;if(b.dataset.ocTitle===undefined)b.dataset.ocTitle=b.title||'';b.classList.toggle('oc-unavailable',!ok);b.setAttribute('aria-disabled',String(!ok));b.title=ok?b.dataset.ocTitle:(tip||'不可用');b.style.opacity=ok?'':'0.45';b.style.cursor=ok?'':'not-allowed';};
  if(window.__ALLDE_BOOT__?.state?.teamCaps){const c=window.__ALLDE_BOOT__.state.teamCaps;ocCap('tc-voice',c.voice!==false,c.voiceTip);}
  window.addEventListener('message',event=>{const m=event.data;if(!m||m.type!=='state'||!m.value?.teamCaps)return;const c=m.value.teamCaps;ocCap('tc-voice',c.voice!==false,c.voiceTip);});
  /* collab-voice-20261127：语音 = Chat 听写。点一下开始，再点一下结束并把识别文字插到输入框；右键与 Chat 麦克风同一个菜单（麦克风 / 识别声音 / 识别语言） */
  const vb=g('tc-voice');let vRec=false,vBusy=false;
  const vPaint=st=>{if(!vb)return;vb.classList.toggle('on',st==='rec');vb.classList.toggle('busy',st==='busy');vb.setAttribute('aria-pressed',String(st==='rec'));vb.title=st==='rec'?'正在听… 再点一次结束并转成文字':st==='busy'?'正在识别…':'语音输入（右键：麦克风 / 识别声音 / 识别语言）';vb.dataset.ocTitle=vb.title;};
  vPaint('idle');
  const vInsert=t=>{const ta=g('tc-input');if(!ta||!t)return;const a0=ta.selectionStart??ta.value.length,b0=ta.selectionEnd??a0;const pre=ta.value.slice(0,a0),post=ta.value.slice(b0);const sep=pre&&!/\s$/.test(pre)&&/[A-Za-z0-9]$/.test(pre)&&/^[A-Za-z0-9]/.test(t)?' ':'';ta.value=pre+sep+t+post;const p=(pre+sep+t).length;ta.focus();try{ta.setSelectionRange(p,p);}catch{}ta.dispatchEvent(new Event('input',{bubbles:true}));};
  vb?.addEventListener('click',async e=>{e.preventDefault();e.stopPropagation();if(vBusy)return;vBusy=true;try{if(!vRec){const r=await act('teamVoice',{op:'start'});vRec=!!r?.recording;vPaint(vRec?'rec':'idle');}else{vPaint('busy');const r=await act('teamVoice',{op:'stop'});vRec=false;vPaint('idle');if(r?.text)vInsert(r.text);}}catch{vRec=false;vPaint('idle');}finally{vBusy=false;}});
  vb?.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();act('teamVoiceMenu',{x:e.clientX,y:e.clientY}).catch(()=>{});});
  window.addEventListener('keydown',e=>{if(e.key==='Escape'&&vRec&&!vBusy){vRec=false;vPaint('idle');act('teamVoice',{op:'cancel'}).catch(()=>{});}});
})();
})();

/* canvas-console：团队协作 · 画布控制台（顶栏、画布分组/卡片/连线/预览、画布工具栏里的「找 AI」，以及顶栏「活动」页：变更·活动·浏览器）。
   数据全部来自扩展端 canvas-console（Bridge 工具调用记录、任务卡、团队聊天、协作 worker）；没有记录就不显示，不编造。
   用户偏好：没有确认框，也没有成功提示。 */
(() => {
  'use strict';
  const vs = window.__ocVs; if (!vs) return;
  const $ = (id) => document.getElementById(id);
  if (!$('cv-world')) return;
  const PALETTE = ['#4f8cff', '#22b8a6', '#f0a030', '#e0607e', '#9b7bf2', '#4cbb5e', '#e07a3c', '#3fa7d6'];
  const ST = { working: '工作中', waiting: '等消息', idle: '空闲', offline: '离线' };
  const TOOL_CN = { duty_wait: '值守', duty_report: '交任务', duty_leave: '下班', apply_patch: '改文件', write_file: '写文件', edit_file: '改文件', read_files: '读文件', read_file: '读文件', run_command: '跑命令', get_command_output: '看命令输出', search_files: '搜索', codebase_search: '代码检索', find_files: '找文件', list_directory: '看目录', set_todos: '任务卡', update_plan: '任务卡', report_progress: '报告进度', bridge_ask_user: '向你提问', browser_open: '打开网页', browser_close: '关闭标签', browser_list: '查看内置浏览器', browser_screenshot: '网页截图', see_now: '看屏幕' };
  const CARD_W = 196, CARD_H = 74, GAP = 12, PAD = 12, HEAD = 30, BR_W = 272, BR_H = 200;
  const saved = (() => { try { return JSON.parse(localStorage.getItem('oc.cv.ui') || '{}') || {}; } catch { return {}; } })();
  let snap = null, state = null, seq = 0, inflight = false, timer = null;
  // single-canvas: 平移/缩放与成员节点共用（collaboration 部分的 view），这里不再有自己的视图
  const CV = window.__ocCanvas; if (!CV) return;
  let filter = 'all', selected = null, search = '', rtab = saved.rtab === 'changes' ? 'changes' : 'timeline', afilter = ['fail', 'running'].includes(saved.afilter) ? saved.afilter : null, aiFilter = null, asearch = ''; let collabSub = null;
  // 连线、网页预览一直显示（不再有开关）
  const showLinks = true, showPreviews = true; let needOpen = false;
  const localGroups = {}; let dragging = null;
  const pending = new Map();
  const persistUi = () => { try { localStorage.setItem('oc.cv.ui', JSON.stringify({ rtab: rtab.startsWith('br:') ? 'timeline' : rtab, afilter })); } catch {} };

  // ---------- messaging ----------
  /* hark-file-preview: 协作消息里的文件链接（绝对路径 / file://）左键预览、中键在编辑器打开；网页链接不变 */
  const ocFileHref = (a) => { const h = String(a?.getAttribute?.('href') || '').trim(); if (!h) return ''; if (/^file:\/\//i.test(h) || /^[a-zA-Z]:[\\/]/.test(h) || /^\\\\/.test(h)) return h; if (/^\/[^/]/.test(h) && !/^\/\//.test(h)) return h; return ''; };
  document.addEventListener('click', (ev) => { if (ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return; if (ev.target.closest?.('.tc-attach-x')) return; const a = ev.target.closest?.('a.tc-md-link'); const h = ocFileHref(a); if (!h) return; ev.preventDefault(); ev.stopPropagation(); const decode=window.__ocDecodePath||((x)=>x);const section=a.closest('[data-preview-group],.tc-bubble,#tc-attach-list,.tc-md');const list=section?Array.from(section.querySelectorAll('a.tc-md-link'),node=>ocFileHref(node)).filter(Boolean).map(decode):[decode(h)];call('previewFile', { path: decode(h), list }).catch(() => {}); }, true);
  document.addEventListener('mousedown', (ev) => { if (ev.button === 1 && ocFileHref(ev.target.closest?.('a.tc-md-link'))) ev.preventDefault(); }, true);
  document.addEventListener('auxclick', (ev) => { if (ev.button !== 1) return; if (ev.target.closest?.('.tc-attach-x')) return; const h = ocFileHref(ev.target.closest?.('a.tc-md-link')); if (!h) return; ev.preventDefault(); ev.stopPropagation(); call('openFile', { path: (window.__ocDecodePath || ((x) => x))(h) }).catch(() => {}); }, true);
  function call(action, input = {}) { return new Promise((resolve, reject) => { const id = 'cv_' + (++seq); pending.set(id, { resolve, reject }); vs.postMessage({ type: 'canvas', id, action, input }); setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout')); } }, 60000); }); }
  window.addEventListener('message', (event) => {
    const m = event.data; if (!m || typeof m !== 'object') return;
    if (m.type === 'canvasResult') { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); if (m.error) p.reject(new Error(m.error)); else p.resolve(m.value); return; }
    if (m.type === 'canvasState' && m.value) { snap = m.value; window.__ocCvSnap = m.value; renderAll(); try { window.__ocCollabRedrawChat?.(); } catch {} return; }
    if (m.type === 'state') { state = m.value; renderHeaderProject(); }
  });
  async function refresh(force) {
    if (inflight && !force) return; inflight = true;
    try { const v = await call('snapshot'); if (v) { snap = v; window.__ocCvSnap = v; renderAll(); try { window.__ocCollabRedrawChat?.(); } catch {} } } catch {} finally { inflight = false; }
  }
  function schedule() { clearTimeout(timer); const onCanvas = (!$('page-canvas').hidden || !$('page-activity').hidden || !$('page-chat')?.hidden) && document.visibilityState === 'visible'; timer = setTimeout(async () => { await refresh(); schedule(); }, onCanvas ? 2000 : 6000); }

  // ---------- helpers ----------
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; return n; };
  const colorOf = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; };
  const initial = (n) => ([...String(n || '?').replace(/^[^\p{L}\p{N}]+/u, '')][0] || '?');
  const av = (ai, lg) => { const a = el('span', 'cv-av' + (lg ? ' lg' : ''), initial(ai?.name)); a.style.background = colorOf(ai?.key || ai?.name); a.title = ai?.name || ''; return a; };
  const hms = (t) => { try { return new Date(t).toLocaleTimeString('zh-CN', { hour12: false }); } catch { return ''; } };
  const ago = (t) => { if (!t) return ''; const s = Math.max(0, Math.round(((snap?.now || Date.now()) - t) / 1000)); return s < 60 ? s + ' 秒前' : s < 3600 ? Math.round(s / 60) + ' 分钟前' : s < 86400 ? Math.round(s / 3600) + ' 小时前' : Math.round(s / 86400) + ' 天前'; };
  // collab-refresh: 子代理 / 子会话不上 AI 画布（扩展端带 subagent / parentId 等标记时生效）
  const cvStandalone = window.__ALLDE_BOOT__?.standalone && typeof window.__ALLDE_BOOT__.standalone === 'object' ? window.__ALLDE_BOOT__.standalone : null;
  const isSubAi = (a) => !!a && !(cvStandalone && a.key === cvStandalone.channel) && (a.subagent === true || a.isSubagent === true || !!a.parentId || !!a.parentID || !!a.parent || !!a.parentSessionId || a.kind === 'subagent');
  const ais = () => (snap?.ais || []).filter((a) => !isSubAi(a) && !a.duty);
  const aiByKey = (k) => ais().find((a) => a.key === k);
  const projName = (id) => snap?.projects?.find((p) => p.id === id)?.name || '没在项目里';
  const statusOf = (a) => a.needs > 0 ? { cls: 'needs', text: '等你 ' + a.needs } : a.stuck ? { cls: 'stuck', text: '可能卡住' } : a.duty && a.status !== 'working' ? { cls: 'waiting', text: '值守中' } : { cls: a.status, text: ST[a.status] || a.status }; // hark-duty-20261127
  const matchFilter = (a) => filter === 'all' || (filter === 'working' && a.status === 'working') || (filter === 'needs' && a.needs > 0) || (filter === 'stuck' && a.stuck) || (filter === 'offline' && a.status === 'offline');
  const matchSearch = (a) => { if (!search) return true; const q = search.toLowerCase(); return [a.name, a.client, a.card?.title, projName(a.project), a.lastTool].some((x) => String(x || '').toLowerCase().includes(q)); };

  // groups: projects with AIs, the current project, and projects the user placed on the canvas; "没在项目里" last
  function groups() {
    const list = [], cur = snap?.current, placed = snap?.layout?.groups || {};
    const ids = new Set(ais().map((a) => a.project).filter(Boolean));
    for (const p of snap?.projects || []) if (ids.has(p.id) || p.id === cur || placed[p.id]) list.push({ id: p.id, name: p.name, root: p.root, items: ais().filter((a) => a.project === p.id) });
    list.sort((a, b) => (b.id === cur) - (a.id === cur) || score(b) - score(a) || a.name.localeCompare(b.name));
    const loose = ais().filter((a) => !a.project);
    if (loose.length) list.push({ id: '__none', name: '没在项目里', none: true, items: loose });
    return list;
  }
  const score = (g) => g.items.reduce((s, a) => s + (a.needs ? 100 : 0) + (a.status === 'working' ? 10 : a.status === 'offline' ? 0 : 3), 0);
  function groupSize(g) { const n = g.items.length, cols = Math.max(1, Math.min(3, n)), rows = Math.max(1, Math.ceil(n / cols)); return { w: Math.max(240, PAD * 2 + cols * CARD_W + (cols - 1) * GAP), h: n ? HEAD + rows * (CARD_H + GAP) - GAP + PAD : HEAD + 8, cols }; }
  const memberId = (a) => String(a?.key || '').startsWith('member:') ? String(a.key).slice(7) : null;
  const asNode = (a) => { const id = memberId(a); return !!id && (a.kind === 'api' || a.kind === 'chat') && !!CV.memberBox(id); };
  let autoPlaced = {}, autoWs = null;
  function layout() {
    // The editable member graph is drawn from team.nodes. A connected AI is not a membership record.
    // Keep the runtime snapshot available to activity and model pickers, without synthesizing a second graph here.
    const bounds = CV.memberBounds(), x = bounds ? bounds.x2 + 120 : 40, y = bounds ? bounds.y1 : 84;
    return { groups: [], browsers: (showPreviews ? snap?.browser?.tabs || [] : []).map((tab, i) => ({ tab, x: x + i * (BR_W + 16), y })) };
  }

  // ---------- header ----------
  function renderHeaderProject() {
    const span = $('cv-proj-path'); if (!span || !state) return;
    const w = (state.teams || []).find((x) => x.id === state.workspaceId);
    const r = w?.root || ''; span.textContent = r ? (r.split(/[\\/]/).filter(Boolean).pop() || r) : ''; span.title = r;
  }
  function renderHeader() {
    const all = ais(), online = all.filter((a) => a.status !== 'offline');
    const box = $('cv-online');
    if (cvStandalone && !all.length) { box.hidden = true; box.dataset.sig = 'empty'; box.replaceChildren(); return; }
    box.hidden = false;
    const osig = JSON.stringify([all.length, online.map((a) => [a.key, a.name, a.status])]); box.title = online.map((a) => `${a.name} · ${statusOf(a).text}`).join('\n') || '没有在线的 AI'; if (box.dataset.sig === osig) return; box.dataset.sig = osig; box.replaceChildren();
    box.append(el('i', 'cv-dot-on'), el('span', '', `${online.length} / ${all.length} 个 AI 在线`));
    const avs = el('span', 'cv-avs'); for (const a of online.slice(0, 5)) avs.append(av(a)); box.append(avs);
    box.title = online.map((a) => `${a.name} · ${statusOf(a).text}`).join('\n') || '没有在线的 AI';
  }

  const tipOf = (a) => [a.name, `${a.kind === 'api' ? 'API 模型 ' + (a.client || '') : a.kind === 'local' ? '本机 AllDe 智能体' : '外部 AI · ' + (a.client || 'MCP')}`, `状态：${statusOf(a).text}${a.stuck ? '（' + a.stuckReason + '）' : ''}`, a.card ? `任务卡：${a.card.title}（${a.card.done}/${a.card.total}）` : '', a.lastAt ? `最后活动：${ago(a.lastAt)}${a.lastTool ? ' · ' + a.lastTool : ''}` : '', a.project ? `项目：${projName(a.project)}${a.projectSource === 'inferred' ? '（从文件路径推断）' : ''}` : ''].filter(Boolean).join('\n');
  // collab-layout: 左侧栏已删除；「找 AI」移到画布工具栏——不匹配的卡片变淡，回车依次定位匹配的 AI，Esc 清空；/ 聚焦（活动页里聚焦活动搜索）
  let findAt = -1;
  const findHits = () => {
    const aiHits = ais().filter((a) => matchSearch(a) && matchFilter(a)).map(a => ({ kind: 'ai', key: a.key }));
    const mHits = (CV.memberIdsMatching?.(search) || []).map(id => ({ kind: 'member', key: id }));
    return [...mHits, ...aiHits];
  };
  $('cv-search').oninput = (e) => { search = e.target.value.trim(); findAt = -1; CV.setNodeFilter?.(search, filter); renderCanvas(); };
  $('cv-search').onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); const hits = search ? findHits() : []; if (!hits.length) return; findAt = (findAt + (e.shiftKey ? -1 : 1) + hits.length) % hits.length; const h = hits[findAt]; CV.animView(() => h.kind === 'member' ? CV.selectMember(h.key) : select(h.key, true)); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.target.value = ''; search = ''; findAt = -1; CV.setNodeFilter?.('', filter); renderCanvas(); e.target.blur(); }
  };
  document.addEventListener('keydown', (e) => { if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) { if (!$('page-canvas').hidden) { e.preventDefault(); $('cv-search').focus(); $('cv-search').select(); } else if (!$('page-activity').hidden) { const s = $('cv-asearch'); if (s) { e.preventDefault(); s.focus(); s.select(); } } } if (e.key === 'Escape' && needOpen) { needOpen = false; renderNeeds(); } });

  // ---------- chips + 等你 ----------
  let chipSig = '';
  function renderChips() {
    const all = ais(), box = $('cv-chips');
    const n = { all: all.length, working: all.filter((a) => a.status === 'working').length, needs: (snap?.needs || []).length, stuck: all.filter((a) => a.stuck).length, offline: all.filter((a) => a.status === 'offline').length };
    if (!n.all && CV.nodeStats) {
      const ms = CV.nodeStats();
      if (ms.all) { n.all = ms.all; n.working = ms.working; n.offline = ms.offline; }
    }
    const sig = JSON.stringify([n, filter]); if (sig === chipSig) return; chipSig = sig;
    box.replaceChildren(); box.hidden = !n.all && !n.needs;
    if (box.hidden) return;
    // collab-refresh: 计数为 0 的筛选不显示（正在用的筛选除外）；每个都有说明
    const chip = (key, text, count, title, cls) => { if (key !== 'all' && !count && filter !== key) return; const b = el('button', 'cv-chip' + (cls ? ' ' + cls : ''), text); b.type = 'button'; b.title = title; b.setAttribute('aria-pressed', String(filter === key)); b.onclick = () => { filter = filter === key ? 'all' : key; if (key === 'needs') needOpen = filter === 'needs'; else needOpen = false; CV.setNodeFilter?.(search, filter); renderAll(); }; box.append(b); };
    chip('all', `全部 ${n.all}`, n.all, '显示全部 AI');
    chip('working', `工作中 ${n.working}`, n.working, '只看正在工作的 AI');
    chip('needs', `等你 ${n.needs}`, n.needs, '只看等你处理的 AI，并打开待处理列表', n.needs ? 'warn' : '');
    chip('stuck', `可能卡住 ${n.stuck}`, n.stuck, '只看可能卡住的 AI（长时间没有进展或一个工具跑太久）', n.stuck ? 'bad' : '');
    chip('offline', `离线 ${n.offline}`, n.offline, '只看离线的 AI');
    if (n.needs) {
      const seen = el('button', 'cv-chip', '全部看过'); seen.type = 'button'; seen.title = '把「等你」列表里的 ' + n.needs + ' 条都标为已看过';
      seen.onclick = async () => { const ids = (snap?.needs || []).map((x) => x.id); needOpen = false; if (filter === 'needs') filter = 'all'; try { const v = await call('seen', { ids }); if (v) { snap = v; renderAll(); } } catch {} };
      box.append(seen);
    }
  }
  function renderNeeds() {
    const pop = $('cv-needpop'); pop.hidden = !needOpen; if (!needOpen) return; pop.replaceChildren();
    const list = snap?.needs || [];
    if (!list.length) { pop.append(el('div', 'cv-need-empty', '没有等你处理的事。')); return; }
    for (const n of list) {
      const a = aiByKey(n.ai), row = el('div', 'cv-need'), main = el('div', 'cv-need-main'), top = el('div', 'cv-need-top');
      top.append(el('b', '', a?.name || n.ai), el('span', 'cv-st', n.source === 'question' ? '提问' : n.source === 'blocked' ? '受阻' : '群聊 · ' + projName(n.project)), el('span', 'cv-time', hms(n.at)));
      main.append(top, el('div', 'cv-need-text', n.text));
      row.append(av(a || { name: n.ai, key: n.ai }), main);
      row.title = n.source === 'question' ? '这道题在「任务」面板里回答；点一下标为看过' : n.source === 'chat' ? '点一下标为看过并打开该项目的群聊' : '点一下标为看过';
      row.onclick = async () => { try { const v = await call('seen', { ids: [n.id] }); if (v) snap = v; } catch {} if (n.source === 'chat' && n.project) { try { await call('openChat', { project: n.project }); } catch {} $('tab-chat')?.click(); } renderAll(); };
      pop.append(row);
    }
  }

  // ---------- canvas ----------
  let lastLayout = null;
  // collab-refresh: 画布每 2 秒取一次快照；按 key 复用元素（分组 g:/卡片 c:/网页 b:），只改变了的内容，不整块重建
  const nodeCache = new Map();
  // collab-style: 新出现的 AI 卡片 / 分组 / 网页预览、侧栏新行才播入场
  const enterCards = CV.makeEnter();
  function renderCanvas() {
    if (!snap || dragging) return;
    const L = layout(); lastLayout = L;
    const items = $('cv-items'), want = [];
    for (const b of L.browsers) want.push(['b:' + b.tab.id, (old) => browserCard(b, old)]);
    for (const g of L.groups) { want.push(['g:' + g.id, (old) => groupBox(g, old)]); for (const c of g.cards) want.push(['c:' + c.ai.key, (old) => { const n = card(c, old); n.dataset.g = g.id; return n; }]); }
    const keep = new Set(want.map((w) => w[0]));
    for (const [k, n] of nodeCache) if (!keep.has(k)) { n.remove(); nodeCache.delete(k); }
    let i = 0;
    for (const [k, make] of want) { const n = make(nodeCache.get(k)); nodeCache.set(k, n); const at = items.children[i]; if (at !== n) items.insertBefore(n, at || null); i++; }
    enterCards(want.map((w) => [w[0], nodeCache.get(w[0])]));
    while (items.children.length > i) items.lastElementChild.remove();
    renderLinks(L);
    CV.aiChanged();
  }
  function groupBox(g, old) {
    const needs = g.items.reduce((s, a) => s + a.needs, 0);
    const box = old || el('div');
    box.className = 'cv-group' + (g.id === snap.current ? ' current' : '') + (g.none ? ' nogroup' : '') + (needs ? ' has-needs' : ''); box.dataset.g = g.id; box._g = g;
    box.style.left = g.x + 'px'; box.style.top = g.y + 'px'; box.style.width = g.w + 'px'; box.style.height = g.h + 'px'; box.style.transform = '';
    const sig = JSON.stringify([g.name, g.none, g.items.length, needs, g.root]);
    if (box._sig !== sig) {
      box._sig = sig;
      const head = el('div', 'cv-group-head'); head.append(el('span', '', g.none ? '◌' : '▣'), el('span', '', g.name), el('span', 'cv-gcount', String(g.items.length)));
      if (needs) head.append(el('span', 'cv-badge', '等你 ' + needs));
      head.title = (g.root || g.name) + '\n拖动移动分组';
      head.addEventListener('pointerdown', (e) => startGroupDrag(e, box._g));
      box.replaceChildren(head);
    }
    return box;
  }
  function card(c, old) {
    const a = c.ai, st = statusOf(a);
    const dim = !(matchFilter(a) && matchSearch(a));
    const n = old || el('div');
    n.className = 'cv-card' + (selected === a.key ? ' sel' : '') + (dim ? ' dim' : '') + (a.status === 'offline' ? ' offline' : '') + (a.needs ? ' needs' : a.stuck ? ' stuck' : '');
    n.style.left = c.x + 'px'; n.style.top = c.y + 'px'; n.style.transform = ''; n.dataset.ai = a.key;
    const running = a.running?.find((r) => r.tool && !/wait/.test(r.tool));
    const line = a.stuck ? a.stuckReason : running ? `正在 ${TOOL_CN[running.tool] || running.tool}` : a.detail ? a.detail : a.card ? `${a.card.title}（${a.card.done}/${a.card.total}）` : a.lastAt ? `${a.lastTool ? (TOOL_CN[a.lastTool] || a.lastTool) + ' · ' : ''}${ago(a.lastAt)}` : '';
    const sub = a.kind === 'api' ? 'API · ' + (a.client || '') : a.kind === 'local' ? '本机 AllDe' : (a.client || '外部 MCP') + (a.duty?.task ? ' · 在做：' + a.duty.task.text : '');
    const spin = a.status === 'waiting' && !a.needs && !a.stuck;
    const sig = JSON.stringify([a.key, a.name, st.cls, st.text, spin, line, !!a.stuck, sub, !!a.duty]);
    if (n._sig !== sig) {
      n._sig = sig;
      const top = el('div', 'cv-card-top'); const pill = el('span', 'cv-pill ' + st.cls);
      if (spin) pill.append(el('i', 'cv-spin'));
      pill.append(document.createTextNode(st.text));
      top.append(av(a), el('span', 'cv-card-name', a.name), pill, rgButton(() => n.dataset.ai));
      n.replaceChildren(top, el('div', 'cv-card-line' + (a.stuck ? ' err' : ''), line || ' '), el('div', 'cv-card-sub', sub));
      if (a.duty) { /* duty-takeover-20261128: 值守座位可以接班：复制一行接班提示，发给新的 AI */ const ho = el('button', 'cv-ho', '接班'); ho.title = '生成接班提示并复制：新的 AI 照着调用后，接替这个值守座位（名字、模型、排队请求、没做完的单）'; ho.style.cssText = 'position:absolute;right:8px;bottom:7px;padding:0 7px;height:20px;line-height:18px;font-size:11px;border-radius:var(--ad-radius-s,6px);border:1px solid transparent;background:var(--ad-bg-2,var(--vscode-button-secondaryBackground));color:var(--vscode-foreground);cursor:pointer'; ho.addEventListener('pointerdown', (e) => e.stopPropagation()); ho.onclick = async (e) => { e.stopPropagation(); try { await call('dutyHandoff', { ai: n.dataset.ai }); } catch {} }; n.append(ho); }
    }
    n.title = tipOf(a);
    if (!old) {
      n.addEventListener('pointerdown', (e) => e.stopPropagation());
      n.onclick = () => select(n.dataset.ai, false);
      n.ondblclick = async () => { const cur = aiByKey(n.dataset.ai); if (cur?.project) { try { await call('openChat', { project: cur.project }); } catch {} } $('tab-chat')?.click(); };
    }
    return n;
  }
  function browserCard(b, old) {
    const t = b.tab, n = old || el('div', 'cv-browser'); n.style.left = b.x + 'px'; n.style.top = b.y + 'px'; n.style.transform = ''; n._tid = t.id;
    const who = t.ai ? aiByKey(t.ai) : null;
    const sig = JSON.stringify([t.title, t.url, who?.key, who?.name]);
    if (n._sig !== sig) { n._sig = sig; const bar = el('div', 'cv-browser-bar'); if (who) bar.append(av(who)); bar.append(el('span', '', t.title || t.url || '网页')); n._bar = bar; n._url = el('div', 'cv-browser-url', t.url || ''); }
    // 截图没变就保留同一个 <img>，不会闪
    let media = n._media;
    if (t.shot) { if (!media || media.tagName !== 'IMG') { media = el('img'); n._shot = null; } if (n._shot !== t.shot) { media.src = t.shot; n._shot = t.shot; } media.alt = t.title || ''; }
    else { const txt = t.shotError ? '预览不可用：' + t.shotError : '还没有截图'; if (!media || media.tagName === 'IMG' || media.textContent !== txt) media = el('div', 'cv-browser-none', txt); n._shot = null; }
    n._media = media;
    const kids = [n._bar, n._url, media];
    if (n.children.length !== 3 || kids.some((k, i) => n.children[i] !== k)) n.replaceChildren(...kids);
    n.title = `${t.title || ''}\n${t.url || ''}${who ? '\n打开者：' + who.name : ''}${t.shotAt ? '\n截图时间：' + hms(t.shotAt) : ''}`;
    if (!old) { n.addEventListener('pointerdown', (e) => e.stopPropagation()); n.onclick = () => { rtab = 'br:' + n._tid; renderRight(); $('tab-activity')?.click(); }; }
    return n;
  }
  let linksSig = '';
  function renderLinks(L) {
    const g = $('cv-links-g');
    const pos = new Map(); for (const gr of L.groups) for (const c of gr.cards) pos.set(c.ai.key, { x: c.x, y: c.y, w: CARD_W, h: CARD_H });
    for (const l of snap?.links || []) for (const k of [l.from, l.to]) if (!pos.has(k) && String(k).startsWith('member:')) { const b = CV.memberBox(String(k).slice(7)); if (b) pos.set(k, b); }
    const links = (snap?.links || []).filter((l) => l.kind !== 'manage' && pos.has(l.from) && pos.has(l.to));
    const lsig = JSON.stringify([showLinks, selected, showLinks ? links.map((l) => [l.from, l.to, l.kind, l.label, pos.get(l.from).x, pos.get(l.from).y, pos.get(l.to).x, pos.get(l.to).y, aiByKey(l.from)?.name, aiByKey(l.to)?.name]) : 0]);
    if (lsig === linksSig) return; linksSig = lsig; g.replaceChildren(); if (!showLinks) return;
    for (const l of links) {
      const a = pos.get(l.from), b = pos.get(l.to); if (!a || !b || a === b) continue;
      const right = b.x >= a.x;
      const x1 = right ? a.x + a.w : a.x, y1 = a.y + Math.min(a.h, CARD_H) / 2, x2 = right ? b.x : b.x + b.w, y2 = b.y + Math.min(b.h, CARD_H) / 2, dx = Math.max(40, Math.abs(x2 - x1) / 2) * (right ? 1 : -1);
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`);
      p.setAttribute('class', 'cv-link ' + (l.kind || 'chat') + (selected && (l.from === selected || l.to === selected) ? ' hot' : ''));
      if (l.kind !== 'manage') p.setAttribute('marker-end', 'url(#cv-arrow)');
      const t = document.createElementNS('http://www.w3.org/2000/svg', 'title'); t.textContent = `${aiByKey(l.from)?.name || l.from} → ${aiByKey(l.to)?.name || l.to}：${l.label || ''}`; p.append(t);
      g.append(p);
    }
  }
  function bounds(L = lastLayout) {
    if (!L) return null; let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const g of L.groups) { x1 = Math.min(x1, g.x); y1 = Math.min(y1, g.y); x2 = Math.max(x2, g.x + g.w); y2 = Math.max(y2, g.y + g.h); }
    for (const b of L.browsers) { x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + BR_W); y2 = Math.max(y2, b.y + BR_H); }
    return Number.isFinite(x1) ? { x1, y1, x2, y2 } : null;
  }
  const centerOn = (x, y) => CV.centerOn(x, y);
  function focusGroup(id) { const g = lastLayout?.groups.find((x) => x.id === id); if (g) centerOn(g.x + g.w / 2, g.y + g.h / 2); }
  function select(key, focus) {
    selected = selected === key && !focus ? null : key; // collab-layout: 活动页不在旁边了，画布上选 AI 不再悄悄筛选活动页
    if (focus && selected) { const c = lastLayout?.groups.flatMap((g) => g.cards).find((c) => c.ai.key === key); if (c) centerOn(c.x + CARD_W / 2, c.y + CARD_H / 2); else if (memberId({ key })) CV.selectMember(memberId({ key })); }
    renderCanvas();
  }
  function startGroupDrag(e, g) {
    if (e.button !== 0) return; e.stopPropagation();
    const head = e.currentTarget; head.setPointerCapture(e.pointerId);
    const els = [...document.querySelectorAll('#cv-items [data-g]')].filter((n) => n.dataset.g === g.id);
    dragging = { id: g.id, sx: e.clientX, sy: e.clientY, x: g.x, y: g.y, moved: false, dx: 0, dy: 0, raf: 0 };
    const applyGrpTf = () => { if (!dragging) return; dragging.raf = 0; for (const n of els) n.style.transform = `translate3d(${dragging.dx}px, ${dragging.dy}px, 0)`; };
    const move = (ev) => { const k = CV.view().k, dx = (ev.clientX - dragging.sx) / k, dy = (ev.clientY - dragging.sy) / k; if (Math.abs(dx) + Math.abs(dy) > 2) dragging.moved = true; dragging.dx = dx; dragging.dy = dy; if (!dragging.raf) dragging.raf = requestAnimationFrame(applyGrpTf); };
    const up = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); if (dragging?.raf) { cancelAnimationFrame(dragging.raf); applyGrpTf(); } const d = dragging; dragging = null; if (d?.moved) { localGroups[g.id] = { x: Math.round(d.x + d.dx), y: Math.round(d.y + d.dy) }; renderCanvas(); call('layout', { groups: { [g.id]: localGroups[g.id] } }).catch(() => {}); } };
    head.addEventListener('pointermove', move); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
  }
  // canvas-toolbar-edit: 自动排列＝成员按上下级排好 + AI 分组回默认位置；居中＝选中的 AI / 成员，没选时当前项目
  $('cv-autolayout').onclick = async () => { const placed = snap?.layout?.groups || {}, drop = Object.fromEntries([...Object.keys(placed), ...Object.keys(localGroups)].map((k) => [k, null])); for (const k of Object.keys(localGroups)) delete localGroups[k]; if (snap?.layout) snap.layout.groups = {}; autoPlaced = {}; try { await CV.autoArrange(); } catch {} if (Object.keys(drop).length) { try { await call('layout', { groups: drop }); } catch {} } renderCanvas(); CV.animView(() => CV.fit()); refresh(true); };
  $('cv-focus').onclick = () => CV.animView(() => focusNow());
  const focusNow = () => { if (selected) { select(selected, true); return; } if (CV.focusMember()) return; const g = lastLayout?.groups.find((x) => x.id === snap?.current) || lastLayout?.groups[0]; if (g) focusGroup(g.id); else CV.fit(); };
  // fit / minimap / free-spot search on the shared canvas see the live-AI groups and previews
  CV.setAiRects(() => { const L = lastLayout; if (!L) return []; return [...L.groups.map((g) => ({ x: g.x, y: g.y, w: g.w, h: g.h, kind: 'grp' })), ...L.browsers.map((b) => ({ x: b.x, y: b.y, w: BR_W, h: BR_H, kind: 'br' }))]; });

  // ---------- 活动页（顶栏「活动」） ----------
  // activity-redesign（2026-11-23）：顶部 时间线 | 变更（网页预览排在后面，次要）；三张汇总卡（改动文件 / 失败 / 进行中）兼作筛选，
  // 右边是 AI 下拉和搜索；时间线按天分段，同一个 AI 连续做同一张任务卡的步骤折成一组，每条是一句白话。
  // 页面骨架只建一次，列表按 key 复用节点（内容没变不动 DOM），刷新不会丢展开状态和滚动位置，也不闪。
  const LIFE_CN = { completed: '完成', done: '完成', running: '进行中', in_progress: '进行中', active: '进行中', pending: '待开始', queued: '待开始', blocked: '受阻', cancelled: '已取消', canceled: '已取消', failed: '失败', awaiting_user: '等你回复', awaiting_sync: '等待同步', paused: '暂停' };
  const FILE_VERB = { create_file: '新建', delete_file: '删除', move_file: '移动', write_file: '写入' };
  const DAY_MS = 86400000;
  const actOpen = new Set();               // 展开的分组 / 错误（key）
  const actNodes = new Map();              // key -> 行节点（keyed 复用）
  let actBuilt = false, actDirty = true;
  const shortPath = (p) => { const s = String(p || '').replace(/\\/g, '/'); const parts = s.split('/').filter(Boolean); return parts.length > 3 ? '…/' + parts.slice(-3).join('/') : s; };
  // dsh-timing-ui: dsh 时长格式（X秒 / X分Y秒 / X小时Y分Z秒；不足 1 秒「N毫秒」）
  const dur = (ms) => { const n = Math.max(0, Number(ms) || 0); if (n < 1000) return Math.round(n) + '毫秒'; const t = Math.floor(n / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return (h > 0 ? h + '小时' : '') + (t >= 60 ? m + '分' : '') + s + '秒'; };
  const absTime = (t) => { try { return new Date(t).toLocaleString('zh-CN', { hour12: false }); } catch { return ''; } };
  const rel = (t) => { if (!t) return ''; const s = Math.max(0, Math.round(((snap?.now || Date.now()) - t) / 1000)); return s < 10 ? '刚刚' : ago(t); };
  const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  const dayLabel = (t) => {
    const d = new Date(t), now = new Date(snap?.now || Date.now()); const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((start(now) - start(d)) / DAY_MS);
    if (diff === 0) return '今天'; if (diff === 1) return '昨天';
    return (d.getFullYear() !== now.getFullYear() ? d.getFullYear() + '年' : '') + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  };
  const statusIcon = (st) => {
    const i = el('span', 'ca-st ' + st);
    if (st === 'running') i.append(el('i', 'cv-spin'));
    else i.textContent = st === 'error' ? '✗' : st === 'ok' ? '✓' : '?';
    i.title = st === 'running' ? '进行中' : st === 'error' ? '失败' : st === 'ok' ? '完成' : '结果未知（AllDe 重启前未结束）';
    return i;
  };
  const afterColon = (s) => { const t = String(s || ''); const i = t.indexOf('：'); return i >= 0 ? t.slice(i + 1) : t; };

  /** 一条活动 → 一句话（只用记录里真实存在的字段）：parts = [[类型, 文本]]，类型 w=谁 t=普通 c=代码/路径 q=引用 */
  function sentence(e, who) {
    const t = e.tool || '', d = e.detail || '', st = e.status, P = [['w', who]];
    const add = (k, s) => { if (s !== undefined && s !== null && s !== '') P.push([k, String(s)]); };
    if (e.collab) { add('t', ' ' + e.label); if (e.text) { add('t', '：'); add('q', e.text); } return P; }
    if (e.kind === 'file') {
      const verb = FILE_VERB[t] || '修改', ps = e.paths || [];
      add('t', st === 'running' ? ' 正在' + verb + ' ' : st === 'error' ? ' ' + verb + ' ' : ' ' + verb + '了 ');
      if (ps.length) { add('c', shortPath(ps[0])); if (ps.length > 1) add('t', ` 等 ${ps.length} 个文件`); } else add('t', '文件');
      if (st === 'error') add('t', ' 失败');
      return P;
    }
    if (t === 'set_todos' || t === 'update_plan') {
      const life = e.lifecycle || (/^任务卡 → (\S+)$/.exec(d) || [])[1] || '';
      const title = e.card?.title || e.taskTitle || '';
      if (life) { add('t', ' 把任务卡'); if (title) add('q', title); add('t', '标记为' + (LIFE_CN[life] || life)); }
      else { add('t', ' 更新了任务卡'); if (title) add('q', title); }
      return P;
    }
    if (e.collapsed || e.kind === 'wait') {
      if (e.collapsed) add('t', e.ongoing ? ' 正在等新消息' : ' 等新消息，没有收到');
      else add('t', e.got > 0 ? ` 收到 ${e.got} 条新消息` : st === 'error' ? ' 等消息失败' : ' 等消息结束');
      return P;
    }
    switch (t) {
      case '群聊发言': case 'chat_send': case 'bridge_send_message': add('t', ' 在群聊里说：'); add('q', d); return P;
      case '私聊发言': add('t', ' 回复：'); add('q', d); return P;
      case '子代理汇报': add('t', ' 完成子任务：'); add('q', d); return P;
      case 'subagent': add('t', st === 'running' ? ' 正在运行子代理' : st === 'error' ? ' 子代理执行失败' : ' 调用了子代理'); if (d) { add('t', '：'); add('q', d); } return P;
      case '模型回复': add('t', st === 'error' ? ' 回复失败：' : ' 回复：'); add('q', d); return P;
      case '派任务': add('t', ' 派了任务：'); add('q', d); return P;
      case 'chat_join': add('t', ' 加入了群聊'); if (e.project) add('t', '「' + projName(e.project) + '」'); return P;
      case 'chat_read': add('t', /\d/.test(d) ? ' ' + d.replace(/^读群聊/, '读了群聊消息') : ' 读了群聊消息'); return P;
      case 'run_command': add('t', st === 'running' ? ' 正在运行 ' : ' 运行了 '); add('c', afterColon(d)); return P;
      case 'read_files': case 'read_file': add('t', ' 读了 '); add('c', afterColon(d) || '文件'); return P;
      case 'search_files': case 'codebase_search': add('t', ' 搜索 '); add('c', afterColon(d)); return P;
      case 'find_files': add('t', ' 查找文件 '); add('c', afterColon(d)); return P;
      case 'list_directory': add('t', ' 查看目录 '); add('c', afterColon(d)); return P;
      case 'bridge_ask_user': if (/^向用户提问/.test(d)) { add('t', ' 向你提问：'); add('q', afterColon(d)); } else add('t', ' 查看了提问的答复'); return P;
      case 'browser_open': add('t', ' 打开网页 '); add('c', d.replace(/^打开 /, '')); return P;
      case 'browser_close': add('t', ' 关闭了一个网页标签'); return P;
      case 'browser_list': add('t', ' 查看了内置浏览器的标签'); return P;
      case 'report_progress': add('t', ' 报告进度：'); add('q', d); return P;
      case 'bridge_batch': add('t', ' 批量执行 '); add('c', afterColon(d)); return P;
      default: add('t', ' 调用 '); add('c', t || '工具'); if (d) { add('t', '：'); add('q', d); } return P;
    }
  }
  const sentenceText = (P) => P.map((p) => p[1]).join('');
  function paint(P, box) { for (const [k, s] of P) { if (k === 'w') box.append(el('b', 'ca-who', s)); else if (k === 'c') box.append(el('code', 'ca-code', s)); else if (k === 'q') box.append(el('span', 'ca-q', k === 'q' && /^「/.test(s) ? s : '「' + s + '」')); else box.append(document.createTextNode(s)); } return box; }

  /** 活动 + 成员之间的协作 → 统一的事件列表（新的在前） */
  function events() {
    const out = [];
    for (const e of snap?.activity || []) {
      const a = aiByKey(e.ai) || { key: e.ai, name: e.name || e.ai };
      const st = e.status === 'error' ? 'error' : e.status === 'running' ? 'running' : e.status === 'unknown' ? 'unknown' : 'ok';
      const task = e.card?.id ? String(e.card.id).toLowerCase() : e.task || '';
      out.push({ key: 'e:' + e.id, at: e.collapsed ? e.lastAt : e.at, ai: a, aiKey: e.ai, st, raw: e, task, taskTitle: e.card?.title || e.taskTitle || '', err: st === 'error' ? (e.error || e.detail || '') : '', P: sentence(e, a.name), paths: e.paths || [], project: e.project });
    }
    const C = CV.collab;
    if (C) for (const c of C.events()) {
      const at = Date.parse(c.at) || 0; if (!at) continue;
      const k = c.from && c.from !== 'user' ? 'member:' + c.from : '';
      const a = (k && aiByKey(k)) || { key: k || 'user', name: '' };
      const ev = { collab: true, label: C.label(c.kind), text: c.text || '' };
      const who = C.who(c);
      out.push({ key: 'k:' + c.id, at, ai: a, aiKey: k, st: 'ok', raw: c, collab: c, color: C.color(c.kind), task: '', taskTitle: '', err: '', P: sentence(ev, who), paths: [], project: null });
    }
    out.sort((x, y) => y.at - x.at);
    return out;
  }
  const isRunningWork = (v) => v.st === 'running' && v.raw?.kind !== 'wait' && !v.raw?.collapsed;
  function counts(list) {
    const ch = (snap?.changes || []).filter((c) => !aiFilter || c.ais.includes(aiFilter)).length;
    return { changes: ch, fail: list.filter((v) => v.st === 'error').length, running: list.filter(isRunningWork).length };
  }
  const matchQ = (v, q) => !q || [sentenceText(v.P), v.err, v.taskTitle, v.raw?.tool, TOOL_CN[v.raw?.tool], ...(v.paths || [])].some((x) => String(x || '').toLowerCase().includes(q));

  // ---------- 骨架（只建一次） ----------
  function buildActivity() {
    if (actBuilt) return; actBuilt = true;
    const page = $('page-activity'); page.replaceChildren();
    const top = el('div', 'ca-top');
    const segs = el('div', 'ca-segs'); segs.setAttribute('role', 'tablist'); segs.setAttribute('aria-label', '视图'); segs.id = 'cv-rtabs';
    const brs = el('div', 'ca-brs'); brs.setAttribute('role', 'tablist'); brs.setAttribute('aria-label', '网页预览'); brs.id = 'ca-brs';
    top.append(segs, brs);
    const bar = el('div', 'ca-bar');
    const sum = el('div', 'ca-sum'); sum.setAttribute('role', 'group'); sum.setAttribute('aria-label', '汇总与筛选'); sum.id = 'ca-sum';
    const tools = el('div', 'ca-tools');
    const sel = el('select', 'ca-aisel'); sel.id = 'ca-aisel'; sel.setAttribute('aria-label', '按 AI 筛选'); sel.title = '只看某个 AI';
    sel.onchange = () => { aiFilter = sel.value || null; selected = aiFilter; persistUi(); renderAll(); renderRight(); };
    const s = el('input', 'cv-asearch ca-search'); s.id = 'cv-asearch'; s.type = 'search'; s.placeholder = '搜索  /'; s.title = '搜索句子、路径、工具、错误（快捷键 /，Esc 清空）'; s.setAttribute('aria-label', '搜索活动'); s.autocomplete = 'off'; s.spellcheck = false; s.value = asearch;
    s.oninput = () => { asearch = s.value.trim(); renderRight(); };
    s.onkeydown = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); s.value = ''; asearch = ''; renderRight(); s.blur(); } };
    tools.append(sel, s); bar.append(sum, tools);
    const body = el('div', 'cv-rbody ca-body'); body.id = 'cv-rbody';
    const list = el('div', 'cv-alist ca-list'); list.id = 'ca-list'; list.setAttribute('role', 'list');
    body.append(list);
    page.append(top, bar, body);
    // 事件代理：分组展开、错误展开、文件打开、协作回放
    list.addEventListener('click', (ev) => {
      const t = ev.target.closest('[data-act]'); if (!t || !list.contains(t)) return;
      const k = t.dataset.k, act = t.dataset.act;
      if (act === 'toggle' || act === 'err') { ev.stopPropagation(); if (actOpen.has(k)) actOpen.delete(k); else actOpen.add(k); renderRight(); }
      else if (act === 'open') { ev.stopPropagation(); /* hark-file-preview: 左键预览，中键见下面 auxclick */ call('previewFile', { path: t.dataset.path, project: t.dataset.project || undefined }).catch(() => {}); }
      else if (act === 'collab') { const c = (CV.collab?.events() || []).find((x) => 'k:' + x.id === k); if (c && !$('tab-canvas')?.hidden) { $('tab-canvas')?.click(); setTimeout(() => CV.collab.play(c), 60); } }
    });
    list.addEventListener('keydown', (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches?.('[data-act]')) { ev.preventDefault(); ev.target.click(); } });
    list.addEventListener('mousedown', (ev) => { if (ev.button === 1 && ev.target.closest('[data-act="open"]')) ev.preventDefault(); });
    list.addEventListener('auxclick', (ev) => { if (ev.button !== 1) return; const t = ev.target.closest('[data-act="open"]'); if (!t || !list.contains(t)) return; ev.preventDefault(); ev.stopPropagation(); call('openFile', { path: t.dataset.path, project: t.dataset.project || undefined }).catch(() => {}); });
    if (!collabSub && CV.collab) collabSub = CV.collab.subscribe(() => { if (!$('page-activity').hidden) renderRight(); else actDirty = true; });
  }

  function renderTop(list, n) {
    const browsers = snap?.browser?.tabs || [];
    if (rtab.startsWith('br:') && !browsers.some((t) => 'br:' + t.id === rtab)) rtab = 'timeline';
    const segs = $('cv-rtabs'), brs = $('ca-brs');
    const sig = JSON.stringify([rtab, n.changes, browsers.map((t) => [t.id, t.title, t.url])]);
    if (segs._sig !== sig) {
      segs._sig = sig; segs.replaceChildren(); brs.replaceChildren();
      const tab = (box, id, label, title, cls) => { const b = el('button', 'ca-seg' + (cls ? ' ' + cls : '')); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(rtab === id)); b.append(el('span', '', label)); if (title) b.title = title; b.onclick = () => { rtab = id; if (id !== 'timeline' && afilter) afilter = null; persistUi(); renderRight(); }; box.append(b); };
      tab(segs, 'timeline', '时间线', 'AI 做了什么，按时间');
      tab(segs, 'changes', n.changes ? '变更 ' + n.changes : '变更', 'AI 改过的文件');
      for (const t of browsers) tab(brs, 'br:' + t.id, t.title || t.url || '网页', '网页预览：' + (t.url || ''), 'ca-br');
      brs.hidden = !browsers.length;
    }
    // 汇总卡
    const sum = $('ca-sum'), csig = JSON.stringify([n, rtab, afilter]);
    if (sum._sig !== csig) {
      sum._sig = csig; sum.replaceChildren();
      const card = (id, label, count, title, cls, on) => { const b = el('button', 'ca-card' + (cls ? ' ' + cls : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.title = title; b.append(el('span', 'ca-card-n', String(count)), el('span', 'ca-card-l', label)); b.onclick = () => { if (id === 'changes') rtab = rtab === 'changes' ? 'timeline' : 'changes'; else { afilter = afilter === id ? null : id; rtab = 'timeline'; } persistUi(); renderRight(); }; sum.append(b); };
      card('changes', '改动文件', n.changes, '只看 AI 改过的文件（再点一次回到时间线）', '', rtab === 'changes');
      card('fail', '失败', n.fail, '只看失败的步骤（再点一次取消）', n.fail ? 'bad' : '', rtab === 'timeline' && afilter === 'fail');
      card('running', '进行中', n.running, '只看正在执行的工具调用（不含等消息；再点一次取消）', n.running ? 'live' : '', rtab === 'timeline' && afilter === 'running');
    }
    // AI 下拉：有活动或改过文件的 AI
    const sel = $('ca-aisel'), keys = new Set([...list.map((v) => v.aiKey).filter(Boolean), ...(snap?.changes || []).flatMap((c) => c.ais)]);
    const nameByKey = new Map(ais().map((a) => [a.key, a.name]));
    for (const v of list) if (v.aiKey && v.aiKey !== 'user' && v.aiKey !== 'system' && !nameByKey.has(v.aiKey) && v.ai?.name) nameByKey.set(v.aiKey, v.ai.name);
    const opts = [...keys].filter((k) => nameByKey.has(k)).map((k) => [k, nameByKey.get(k)]);
    if (aiFilter && !opts.some((o) => o[0] === aiFilter)) opts.push([aiFilter, aiByKey(aiFilter)?.name || aiFilter]);
    const osig = JSON.stringify([opts, aiFilter]);
    if (sel._sig !== osig) { sel._sig = osig; sel.replaceChildren(); const o0 = el('option', '', '所有 AI'); o0.value = ''; sel.append(o0); for (const [k, name] of opts) { const o = el('option', '', name); o.value = k; sel.append(o); } sel.value = aiFilter || ''; }
  }

  /** 列表按 key 复用：want = [[key, sig, make]]；sig 没变就留着原节点 */
  function reconcile(box, want) {
    const keep = new Set(want.map((w) => w[0]));
    for (const [k, n] of actNodes) if (!keep.has(k)) { n.remove(); actNodes.delete(k); }
    let i = 0;
    for (const [k, sig, make] of want) {
      let n = actNodes.get(k);
      if (!n || n._sig !== sig) { const fresh = make(); fresh._sig = sig; fresh.dataset.key = k; if (n) n.replaceWith(fresh); n = fresh; actNodes.set(k, n); }
      const at = box.children[i]; if (at !== n) box.insertBefore(n, at || null); i++;
    }
    while (box.children.length > i) { const x = box.lastElementChild; actNodes.delete(x.dataset.key); x.remove(); }
  }
  const empty = (k, text) => [k, text, () => el('div', 'ca-empty', text)];

  function eventRow(v, inGroup) {
    const row = el('div', 'ca-ev' + (inGroup ? ' sub' : '') + (v.st === 'error' ? ' fail' : '') + (v.collab ? ' collab' : '')); row.setAttribute('role', 'listitem');
    const line = el('div', 'ca-line');
    line.append(statusIcon(v.st));
    if (!inGroup) { const a = av(v.ai.name ? v.ai : { key: v.aiKey || 'x', name: sentenceText([v.P[0]]) }); line.append(a); }
    if (v.collab) { const dot = el('i', 'ca-kdot'); dot.style.background = v.color; line.append(dot); }
    const txt = paint(v.P, el('span', 'ca-text')); txt.title = sentenceText(v.P);
    const tm = el('span', 'ca-time', rel(v.at)); tm.title = absTime(v.at) + (v.raw?.durationMs !== undefined && !v.raw?.collapsed && v.st !== 'running' ? ' · 用时 ' + dur(v.raw.durationMs) : '');
    line.append(txt, tm);
    row.append(line);
    if (v.err) {
      const open = actOpen.has('x:' + v.key);
      const er = el('div', 'ca-err' + (open ? ' open' : ''), v.err); er.dataset.act = 'err'; er.dataset.k = 'x:' + v.key; er.tabIndex = 0; er.title = open ? '点一下收起' : '点一下展开全部';
      row.append(er);
    }
    const ps = v.raw?.kind === 'file' ? v.paths : [];
    if (ps.length > 1 || (ps.length === 1 && v.st !== 'error')) {
      const files = el('div', 'ca-files');
      for (const p of ps.slice(0, 6)) { const b = el('button', 'ca-file', shortPath(p)); b.type = 'button'; b.dataset.act = 'open'; b.dataset.path = p; if (v.project) b.dataset.project = v.project; b.title = p + '\n点一下打开文件'; files.append(b); }
      if (ps.length > 6) files.append(el('span', 'ca-more', `还有 ${ps.length - 6} 个`));
      if (ps.length > 1) row.append(files);
      else { const b = files.firstChild, code = txt.querySelector('.ca-code'); if (code) code.replaceWith(b); }
    }
    if (v.collab) { row.dataset.act = 'collab'; row.dataset.k = v.key; row.tabIndex = 0; row.title = '点一下在画布上看这一步'; }
    return row;
  }
  const evSig = (v, inGroup) => JSON.stringify([inGroup, v.st, sentenceText(v.P), v.err, actOpen.has('x:' + v.key), rel(v.at), v.ai.name, (v.paths || []).length]);

  // 从协作直接进入蓝图的过程回放，保留当前成员定位。
  function rgButton(keyOf) {
    const b = el('button', 'cv-rg', '蓝图'); b.type = 'button'; b.title = '在蓝图中回放这个 AI 的执行过程';
    b.style.cssText = 'margin-left:4px;flex:none;border:1px solid var(--vscode-widget-border,#8884);background:transparent;color:var(--vscode-descriptionForeground,#999);font:inherit;font-size:11px;line-height:16px;padding:0 6px;border-radius:4px;cursor:pointer';
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); const k = keyOf(); if (k) call('openRunGraph', { ai: k }).catch(() => {}); });
    return b;
  }
  function groupHead(g, open) {
    const last = g.items[0], fails = g.items.filter((v) => v.st === 'error').length, running = g.items.some((v) => v.st === 'running');
    const h = el('div', 'ca-ev ca-group' + (open ? ' open' : '') + (fails ? ' fail' : '')); h.setAttribute('role', 'listitem');
    const line = el('div', 'ca-line'); line.dataset.act = 'toggle'; line.dataset.k = g.key; line.tabIndex = 0; line.setAttribute('role', 'button'); line.setAttribute('aria-expanded', String(open));
    line.append(statusIcon(running ? 'running' : last.st), av(last.ai));
    const t = el('span', 'ca-text');
    if (g.title) { t.append(el('b', 'ca-gtitle', g.title)); t.append(el('span', 'ca-gwho', last.ai.name)); }
    else t.append(el('b', 'ca-who', last.ai.name));
    t.title = (g.title ? '任务卡「' + g.title + '」· ' : '') + last.ai.name;
    line.append(t, el('span', 'ca-steps', g.items.length + ' 步'));
    if (fails) line.append(el('span', 'ca-failn', fails + ' 失败'));
    const tm = el('span', 'ca-time', rel(last.at)); tm.title = absTime(g.items.at(-1).at) + ' – ' + absTime(last.at); line.append(tm, el('span', 'ca-chev', '›'));
    h.append(line);
    if (!open) { const peek = paint(last.P.slice(1), el('div', 'ca-peek')); peek.title = sentenceText(last.P); h.append(peek); }
    return h;
  }

  function renderTimeline(box, list) {
    const q = asearch.toLowerCase();
    const items = list.filter((v) => (!aiFilter || v.aiKey === aiFilter) && (afilter !== 'fail' || v.st === 'error') && (afilter !== 'running' || isRunningWork(v)) && matchQ(v, q)).slice(0, 300);
    if (!items.length) { reconcile(box, [empty('empty', list.length ? (afilter === 'fail' ? '没有失败的步骤。' : afilter === 'running' ? '现在没有正在执行的步骤。' : '没有符合条件的活动。') : '还没有活动。AI 调用工具、改文件、在群聊里说话都会记在这里。')]); return; }
    // 同一天里，同一个 AI 连续做同一张任务卡（没有任务卡时：连续的步骤）折成一组
    const groups = [];
    for (const v of items) {
      const g = groups.at(-1), day = dayKey(v.at);
      if (g && !v.collab && !g.collab && g.day === day && g.aiKey === v.aiKey && g.task === v.task) { g.items.push(v); if (!g.title && v.taskTitle) g.title = v.taskTitle; continue; }
      groups.push({ day, aiKey: v.aiKey, task: v.task, title: v.taskTitle, collab: !!v.collab, items: [v] });
    }
    const want = []; let lastDay = '';
    for (const g of groups) {
      if (g.day !== lastDay) { lastDay = g.day; const label = dayLabel(g.items[0].at); want.push(['d:' + g.day, label, () => { const d = el('div', 'ca-day', label); d.setAttribute('role', 'heading'); d.setAttribute('aria-level', '3'); return d; }]); }
      if (g.items.length === 1) { const v = g.items[0]; want.push([v.key, evSig(v, false), () => eventRow(v, false)]); continue; }
      g.key = 'g:' + g.items.at(-1).key; // 组里最早那步的 key：新步骤加进来也不变，展开状态保留
      if (!g.title) g.title = '';
      const open = actOpen.has(g.key);
      want.push([g.key, JSON.stringify([open, g.title, g.items.length, g.items[0].st, g.items.some((v) => v.st === 'running'), g.items.filter((v) => v.st === 'error').length, rel(g.items[0].at), g.items[0].ai.name, open ? '' : sentenceText(g.items[0].P)]), () => groupHead(g, open)]);
      if (open) for (const v of g.items) want.push([v.key, evSig(v, true), () => eventRow(v, true)]);
    }
    reconcile(box, want);
  }

  function renderChangeList(box) {
    const q = asearch.toLowerCase();
    const list = (snap?.changes || []).filter((c) => (!aiFilter || c.ais.includes(aiFilter)) && (!q || [c.path, ...c.ais.map((k) => aiByKey(k)?.name || k)].some((x) => String(x || '').toLowerCase().includes(q))));
    if (!list.length) { reconcile(box, [empty('empty', (snap?.changes || []).length ? '没有符合条件的文件。' : '还没有改动文件。')]); return; }
    const want = [];
    for (const c of list) {
      const names = c.ais.map((k) => aiByKey(k)?.name || k);
      want.push(['f:' + c.path, JSON.stringify([c.path, c.count, names, rel(c.at), c.project]), () => {
        const p = String(c.path).replace(/\\/g, '/'), i = p.lastIndexOf('/');
        const row = el('div', 'ca-ev ca-filerow'); row.setAttribute('role', 'listitem'); row.dataset.act = 'open'; row.dataset.path = c.path; if (c.project) row.dataset.project = c.project; row.tabIndex = 0;
        const line = el('div', 'ca-line');
        const ic = el('span', 'ca-ficon'); ic.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"><path d="M4 1.5h5l3 3v10H4z M9 1.5v3h3"/></svg>';
        const name = el('span', 'ca-fpath'); if (i >= 0) name.append(el('span', 'ca-fdir', p.slice(0, i + 1))); name.append(el('b', 'ca-fname', i >= 0 ? p.slice(i + 1) : p));
        const who = el('span', 'ca-fwho'); const avs = el('span', 'cv-avs'); for (const k of c.ais.slice(0, 3)) avs.append(av(aiByKey(k) || { key: k, name: k })); who.append(avs, el('span', 'ca-fwhon', names[0] + (names.length > 1 ? ` 等 ${names.length} 个` : '')));
        const tm = el('span', 'ca-time', rel(c.at)); tm.title = absTime(c.at);
        line.append(ic, name, who); if (c.count > 1) line.append(el('span', 'ca-steps', c.count + ' 次')); line.append(tm);
        row.append(line);
        row.title = `${c.path}${c.project ? '\n项目：' + projName(c.project) : ''}\n${names.join('、')} · 最后一次 ${absTime(c.at)}\n点一下打开文件`;
        return row;
      }]);
    }
    reconcile(box, want);
  }

  // allde-media-20261210：浏览器标签除了截图，还能切到「实时」——页面直接嵌在这里，可以点击、输入、滚动；
  // 网站禁止嵌入时给出「在内置浏览器中操作」（打开 AllDe 内置浏览器标签，完整可操作）。实时模式下不随截图刷新重建，避免页面被重载。
  const RXV = window.AllDeRich || null, rxvHost = RXV ? RXV.canvasHost(vs, 'rxv_') : null, brLive = new Set();
  function renderBrowserPane(box, t) {
    const who = t?.ai ? aiByKey(t.ai) : null, live = !!(t && RXV && brLive.has(t.id) && /^https?:/i.test(t.url || ''));
    reconcile(box, [['br:' + (t?.id || ''), JSON.stringify([t?.url, who?.name, live ? 0 : t?.shotAt, t?.shotError, !!t?.shot, live]), () => {
      const v = el('div', 'cv-bview ca-bview');
      if (!t) return v;
      v.append(el('div', 'cv-burl', `${t.url || ''}${who ? ' · 打开者：' + who.name : ''}${!live && t.shotAt ? ' · 截图 ' + hms(t.shotAt) : ''}`));
      if (RXV && /^https?:/i.test(t.url || '')) {
        const bar = el('div', 'rx-tb'); const mk = (label, fn, title) => { const b = el('button', 'rx-btn', label); b.type = 'button'; if (title) b.title = title; b.onclick = (e) => { e.stopPropagation(); fn(); }; return b; };
        // allde-browser-20261210：「在内置浏览器中操作」切到 AI 正在用的同一个浏览器标签（真实页面，可直接接手）；嵌入预览是独立副本。
        const takeOver = (beside) => rxvHost.rich('browserTab', { id: t.id, url: t.url, beside: !!beside }).catch((e) => { try { rxvHost.browser(t.url); } catch {} void e; });
        bar.append(mk('在内置浏览器中操作', () => takeOver(false), '切到 AI 正在用的同一个浏览器标签（真实页面），可以直接点击、输入、登录，接手操作'), mk('实时预览（可操作）', () => takeOver(true), '在旁边的编辑组显示同一个浏览器标签（真实页面，实时、可操作），一边看 AI 操作一边对照'), mk(live ? '看截图' : '嵌入副本', () => { if (brLive.has(t.id)) brLive.delete(t.id); else brLive.add(t.id); renderBrowserPane(box, t); }, live ? '回到截图' : '在这里嵌入一个独立的页面副本（不是 AI 的那个页面，登录状态不共享；网站禁止嵌入时不可用）'), mk('外部浏览器', () => rxvHost.external(t.url)));
        v.append(bar);
      }
      if (live) { const wv = RXV.webView(t.url, rxvHost, { height: 520 }); v.append(wv.el); return v; }
      if (t.shot) { const img = el('img'); img.src = t.shot; img.alt = t.title || ''; v.append(img); } else v.append(el('div', 'ca-empty', t.shotError ? '预览不可用：' + t.shotError : '还没有截图。'));
      v.append(el('div', 'cv-note', '预览由内置浏览器截图生成，约每 2.5 秒更新一次；点「在内置浏览器中操作」可以看到并接手 AI 正在用的同一个页面。'));
      return v;
    }]]);
  }

  function renderRight() {
    if (!snap) return;
    if ($('page-activity').hidden) { actDirty = true; return; }
    buildActivity(); actDirty = false;
    const list = events(), n = counts(list.filter((v) => !aiFilter || v.aiKey === aiFilter));
    renderTop(list, n);
    const box = $('ca-list');
    if (box.dataset.view !== rtab) { box.dataset.view = rtab; for (const k of [...actNodes.keys()]) { actNodes.get(k).remove(); actNodes.delete(k); } box.scrollTop = 0; }
    if (rtab === 'changes') renderChangeList(box);
    else if (rtab.startsWith('br:')) renderBrowserPane(box, (snap?.browser?.tabs || []).find((t) => 'br:' + t.id === rtab));
    else renderTimeline(box, list);
    const s = $('cv-asearch'); if (s && document.activeElement !== s && s.value !== asearch) s.value = asearch;
  }

  // collab-layout: 顶栏「活动」标签上的红色数字 = 失败的工具调用数（同活动页「失败 N」），0 时隐藏
  function renderActBadge() {
    const b = $('tc-act-badge'); if (!b) return;
    const n = (snap?.activity || []).filter((e) => e.status === 'error').length;
    const t = n > 99 ? '99+' : String(n);
    if (b.textContent !== t) b.textContent = t;
    b.hidden = !n; b.title = n ? n + ' 次失败的工具调用' : '';
    $('tab-activity')?.setAttribute('aria-label', n ? `活动（${n} 次失败）` : '活动');
  }
  function renderAll() {
    if (!snap) return;
    renderHeader(); renderActBadge(); renderChips(); renderNeeds(); renderCanvas();
    // activity-redesign: 活动页按 key 复用行节点，每次快照都可以直接更新（隐藏时只记一下，打开时再画）
    renderRight();
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(true); });
  new MutationObserver(() => { if (!$('page-canvas').hidden) { refresh(true); } }).observe($('page-canvas'), { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(() => { if (!$('page-activity').hidden) { if (actDirty || !actBuilt) renderRight(); refresh(true); } }).observe($('page-activity'), { attributes: true, attributeFilter: ['hidden'] });
  if (window.__ALLDE_BOOT__?.canvas) {
    try {
      if (window.__ALLDE_BOOT__.state) state = window.__ALLDE_BOOT__.state;
      snap = window.__ALLDE_BOOT__.canvas;
      window.__ocCvSnap = snap;
      renderAll();
      try { window.__ocCollabRedrawChat?.(); } catch {}
    } catch {}
  }
  refresh(true).then(schedule);
})();

/* 矢量图标：把界面里的 emoji / 符号换成 codicon 风格的线性 SVG（不碰消息正文与输入框） */
(() => {
  'use strict';
  const P = {
    add: '<path d="M8 3v10M3 8h10"/>',
    refresh: '<path d="M13 8a5 5 0 1 1-1.5-3.6"/><path d="M13 2.5v3h-3"/>',
    close: '<path d="M4 4l8 8M12 4l-8 8"/>',
    stop: '<rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor" stroke="none"/>',
    chevron: '<path d="M4.5 6.5L8 10l3.5-3.5"/>',
    comment: '<path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/>',
    tasks: '<path d="M7 4.5h6.5M7 8h6.5M7 11.5h6.5"/><path d="M2.5 4.5l1 1 1.8-2M2.5 8l1 1 1.8-2M2.5 11.5l1 1 1.8-2"/>',
    person: '<circle cx="8" cy="5.5" r="2.5"/><path d="M3 13.5c.6-2.6 2.6-4 5-4s4.4 1.4 5 4"/>',
    target: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2"/>',
    lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
    down: '<path d="M8 2.5v11M4 9.5l4 4 4-4"/>',
    swap: '<path d="M2.5 5.5h11M10.5 2.5l3 3-3 3M13.5 10.5h-11M5.5 7.5l-3 3 3 3"/>',
    warn: '<path d="M8 2l6.5 11.5h-13z"/><path d="M8 6.5v3.5M8 11.8v.2"/>',
    star: '<path d="M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3 4.3 13.3l.8-4.1L2 6.3l4.2-.5z"/>'
  };
  const MAP = { '＋': 'add', '⟳': 'refresh', '✕': 'close', '■': 'stop', '▾': 'chevron', '💬': 'comment', '📋': 'tasks', '👤': 'person', '◎': 'target', '🔒': 'lock', '↓': 'down', '⇄': 'swap', '⚠': 'warn', '★': 'star', '☆': 'star' };
  const RE = /(＋|⟳|✕|■|▾|💬|📋|👤|◎|🔒|↓|⇄|⚠️?|★|☆)\uFE0F?/u;
  const SKIP = '.tc-bubble,.tc-messages .tc-msg-col,textarea,input,select,option,script,style,svg,.tc-input-mirror,.tc-conv-last,.cv-page,.cv-actpage';
  function icon(name) {
    const s = document.createElement('span'); s.className = 'tc-ic tc-ic-' + name; s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">' + P[name] + '</svg>';
    return s;
  }
  function fix(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => RE.test(n.nodeValue) && !(n.parentElement && n.parentElement.closest(SKIP)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      let text = node.nodeValue; const frag = document.createDocumentFragment(); let m;
      while ((m = text.match(RE))) {
        const before = text.slice(0, m.index).replace(/\s+$/, ''); if (before) frag.append(before);
        frag.append(icon(MAP[m[1].replace('\uFE0F', '')] || 'warn'));
        text = text.slice(m.index + m[0].length).replace(/^\s+/, '');
      }
      if (text) frag.append(text);
      node.replaceWith(frag);
    }
  }
  let queued = false;
  const run = () => { queued = false; fix(document.body); };
  const start = () => { run(); new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } }).observe(document.body, { childList: true, subtree: true, characterData: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

;(()=>{/* collab-chatui v6: 「添加上下文」弹窗，照搬原生 Chat 的下拉（搜索文件、符号、问题、终端；勾选多项；Enter 添加） */
  const vs=globalThis.__tcVs;const $q=s=>document.querySelector(s);
  const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
  const P={file:'M4 1.5h5l3 3v10H4z M9 1.5v3h3',folder:'M1.5 3.5h4.5l1.5 1.5h7.5v8.5h-13.5z',root:'M1.5 3.5h4.5l1.5 1.5h7.5v8.5h-13.5z M5 9.5h6',files:'M5 1.5h5l3 3v8h-8z M10 1.5v3h3 M3 4v10.5h7',sel:'M2.5 3.5h11 M2.5 6.5h7 M2.5 9.5h11 M2.5 12.5h5',search:'M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z M10.3 10.3l3.7 3.7',error:'M8 1.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z M5.8 5.8l4.4 4.4 M10.2 5.8l-4.4 4.4',warning:'M8 1.8l6.7 12H1.3z M8 6.5v3.5 M8 11.8v.4',terminal:'M1.5 2.5h13v11h-13z M4 6l2.5 2L4 10 M8 10.5h4',check:'M3.5 8.5l3 3 6-7',newFile:'M4 1.5h5l3 3v10H4z M9 1.5v3h3 M8 8v4 M6 10h4',openFolder:'M1.5 13.5V3.5h4.5l1.5 1.5h6v2 M1.5 13.5l2-6h11.5l-2 6z',symbol:'M3 5l5-3 5 3v6l-5 3-5-3z M3 5l5 3 5-3 M8 8v6'};
  const ic=(k,c)=>'<svg class="ci'+(c?' '+c:'')+'" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"><path d="'+P[k]+'"/></svg>';
  const css=`.tcx{position:absolute;left:8px;bottom:calc(100% + 4px);width:min(440px,calc(100% - 16px));max-height:min(420px,70vh);display:flex;flex-direction:column;z-index:140;font-size:13px;color:var(--vscode-quickInput-foreground,var(--vscode-foreground));background:var(--ad-bg-menu,var(--vscode-quickInput-background,var(--vscode-editorWidget-background)));border:1px solid var(--ad-line-hover,rgba(255,255,255,.18));border-radius:var(--ad-radius-m,8px);box-shadow:var(--ad-shadow-menu,0 8px 24px rgba(0,0,0,.4));overflow:hidden}
.tcx .ci{flex:none;width:16px;height:16px}.tcx .top{padding:8px 8px 6px;flex:none}
.tcx .sb{display:flex;align-items:center;gap:6px;height:30px;padding:0 8px;background:var(--ad-bg-input,var(--vscode-input-background));color:var(--vscode-input-foreground);border:1px solid var(--ad-line-rest,transparent);border-radius:var(--ad-radius-s,6px);transition:border-color 80ms ease-out}
.tcx .sb:hover,.tcx .sb:focus-within{border-color:var(--ad-line-hover,rgba(255,255,255,.18))}.tcx .sb .ci{opacity:.75}.tcx .sb input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:inherit;font:inherit;padding:0}.tcx .sb input::placeholder{color:var(--vscode-input-placeholderForeground)}
.tcx .list{flex:1 1 auto;min-height:0;overflow-y:auto;padding:0 4px 4px;outline:none}
.tcx .gh{display:flex;align-items:center;gap:6px;height:24px;padding:0 10px;margin-top:4px;color:var(--vscode-pickerGroup-foreground,var(--vscode-descriptionForeground));font-size:11px;font-weight:600;border-top:1px solid var(--vscode-pickerGroup-border,transparent)}.tcx .gh:first-child{border-top:0;margin-top:0}.tcx .gh .ci{width:14px;height:14px}.tcx .gh .cnt{margin-left:auto;font-weight:400;opacity:.8}
.tcx .row{display:flex;align-items:center;gap:6px;height:26px;padding:0 10px 0 8px;border-radius:var(--ad-radius-s,6px);cursor:pointer;white-space:nowrap}.tcx .row:hover{background:var(--ad-bg-hover,var(--vscode-list-hoverBackground))}
.tcx .row.act{background:var(--ad-bg-selected,var(--vscode-list-activeSelectionBackground));color:var(--vscode-foreground)}
.tcx .row .nm{overflow:hidden;text-overflow:ellipsis;flex:0 1 auto;min-width:0}.tcx .row .ds{overflow:hidden;text-overflow:ellipsis;flex:1 1 0;min-width:0;opacity:.7;font-size:12px}.tcx .row .tg{flex:none;font-size:11px;opacity:.7}
.tcx .ck{width:16px;height:16px;flex:none;border-radius:4px;border:1px solid var(--ad-line-hover,rgba(128,128,128,.5));background:var(--vscode-checkbox-background,transparent);display:inline-flex;align-items:center;justify-content:center}.tcx .ck .ci{width:14px;height:14px;visibility:hidden}.tcx .row.on .ck .ci{visibility:visible}.tcx .row.on .ck{border-color:var(--vscode-button-background)}.tcx .ck.none{border-color:transparent;background:transparent}
.tcx .err{color:var(--vscode-problemsErrorIcon-foreground,var(--vscode-editorError-foreground))}.tcx .wrn{color:var(--vscode-problemsWarningIcon-foreground,var(--vscode-editorWarning-foreground))}.tcx .row.act .err,.tcx .row.act .wrn{color:inherit}
.tcx .hint{padding:2px 10px 4px 32px;font-size:12px;opacity:.6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tcx .empty{padding:14px 10px;opacity:.7;text-align:center}
.tcx .ft{flex:none;display:flex;align-items:center;gap:8px;padding:6px 8px;border-top:1px solid var(--ad-line-subtle,rgba(128,128,128,.25));font-size:12px}.tcx .ft .c{flex:1;opacity:.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tcx button{font:inherit;font-size:12px;height:26px;padding:0 12px;border-radius:var(--ad-radius-s,6px);cursor:pointer;border:1px solid transparent;background:var(--vscode-button-background);color:var(--vscode-button-foreground)}.tcx button:hover{background:var(--vscode-button-hoverBackground)}.tcx button:disabled{opacity:.5;cursor:default}`;
  let styled=false;const style=()=>{if(styled)return;styled=true;const s=document.createElement('style');const n=document.querySelector('script[nonce]')?.nonce||document.querySelector('style[nonce]')?.nonce;if(n)s.setAttribute('nonce',n);s.textContent=css;document.head.append(s);};
  let box=null,S={current:null,selection:null,tabs:[],roots:[],diags:[],terminals:null},R={files:[],folders:[],symbols:[]},seq=0,rseq=0,sel=new Map(),rows=[],act=-1,qt,done=null,api=null;
  const q=()=>box?.querySelector('input').value.trim()||'';const has=(t,lq)=>!lq||String(t||'').toLowerCase().includes(lq);
  function build(){const lq=q().toLowerCase(),G=[],seen=new Set(),F=[];const addF=it=>{if(seen.has(it.key))return;seen.add(it.key);F.push(it);};
    if(S.current&&has(S.current.name+' '+S.current.path,lq))addF({key:'f:'+S.current.uri,icon:'file',name:S.current.name,desc:S.current.path,tag:'当前文件',item:{type:'file',uri:S.current.uri}});
    if(S.selection&&has(S.selection.name+' '+S.selection.path,lq)){const r=S.selection.range;addF({key:'s:'+S.selection.uri+'#'+r.join(','),icon:'sel',name:S.selection.name+':'+r[0]+(r[2]!==r[0]?'-'+r[2]:''),desc:S.selection.path,tag:'当前选区',item:{type:'file',uri:S.selection.uri,range:r}});}
    for(const t of S.tabs)if(has(t.name+' '+t.path,lq))addF({key:'f:'+t.uri,icon:'file',name:t.name,desc:t.path,tag:'已打开',item:{type:'file',uri:t.uri}});
    if(lq)for(const t of R.files)addF({key:'f:'+t.uri,icon:'file',name:t.name,desc:t.path,item:{type:'file',uri:t.uri}});
    for(const t of S.roots)if(has(t.name,lq))addF({key:'d:'+t.uri,icon:'root',name:t.name,desc:'工作区文件夹',item:{type:'folder',uri:t.uri}});
    if(lq)for(const t of R.folders)addF({key:'d:'+t.uri,icon:'folder',name:t.name,desc:t.path,item:{type:'folder',uri:t.uri}});
    F.push({key:'a:files',icon:'newFile',name:'选择文件…',action:'files'});F.push({key:'a:folder',icon:'openFolder',name:'选择文件夹…',action:'folder'});
    G.push({title:'文件',icon:'files',rows:F});
    if(lq.length>=2){const Y=R.symbols.filter(s=>s.range).map(s=>({key:'y:'+s.uri+'#'+s.range.join(','),icon:'symbol',name:s.name,desc:(s.container?s.container+' · ':'')+s.path+':'+s.line,item:{type:'file',uri:s.uri,range:s.range,name:s.name}}));G.push({title:'符号',icon:'symbol',rows:Y,hint:Y.length?'':(rseq<seq?'正在搜索…':'没有匹配的符号')});}
    const Pp=S.diags.filter(d=>has(d.msg+' '+d.path+' '+d.src,lq)).slice(0,100).map(d=>({key:'p:'+d.uri+'#'+d.range.join(',')+d.msg,icon:d.err?'error':'warning',icls:d.err?'err':'wrn',name:d.msg,desc:d.path+':'+d.line+(d.src?' · '+d.src:''),item:{type:'file',uri:d.uri,range:d.range,name:(d.err?'错误: ':'警告: ')+d.msg}}));
    if(Pp.length||!lq)G.push({title:'问题',icon:'warning',rows:Pp,count:S.diags.length,hint:Pp.length?'':'没有错误或警告'});
    if(S.terminals){const T=S.terminals.filter(t=>has(t.title+' '+t.lastCommand,lq)).map(t=>({key:'t:'+t.id,icon:'terminal',name:t.title||('终端 '+t.id),desc:t.lastCommand?'最近命令：'+t.lastCommand:'',item:{type:'terminal',id:t.id,name:t.title}}));if(T.length||!lq)G.push({title:'终端',icon:'terminal',rows:T,hint:T.length?'':'没有打开的终端'});}
    return G;}
  function render(keep){if(!box)return;const G=build(),L=box.querySelector('.list');rows=[];let h='';for(const g of G){if(!g.rows.length&&!g.hint)continue;const n=g.count??g.rows.filter(r=>!r.action).length;h+='<div class="gh">'+ic(g.icon)+'<span>'+esc(g.title)+'</span><span class="cnt">'+n+'</span></div>';
      for(const r of g.rows){const i=rows.length;rows.push(r);const on=sel.has(r.key);h+='<div class="row'+(on?' on':'')+'" data-i="'+i+'" title="'+esc(r.desc?r.name+' — '+r.desc:r.name)+'">'+(r.action?'<span class="ck none"></span>':'<span class="ck">'+ic('check')+'</span>')+ic(r.icon,r.icls)+'<span class="nm">'+esc(r.name)+'</span><span class="ds">'+esc(r.desc||'')+'</span>'+(r.tag?'<span class="tg">'+esc(r.tag)+'</span>':'')+'</div>';}
      if(g.hint)h+='<div class="hint">'+esc(g.hint)+'</div>';}
    L.innerHTML=h||'<div class="empty">没有匹配的内容</div>';if(!keep||act>=rows.length)act=rows.length?0:-1;mark();foot();}
  function mark(scroll){box.querySelectorAll('.row.act').forEach(e=>e.classList.remove('act'));const e=box.querySelector('.row[data-i="'+act+'"]');if(e){e.classList.add('act');if(scroll)e.scrollIntoView({block:'nearest'});}}
  function foot(){const n=sel.size,b=box.querySelector('.add');box.querySelector('.c').textContent=n?'已选 '+n+' 项':'未选择（Enter 添加当前行）';b.textContent=n?'添加 ('+n+')':'添加';}
  async function addItems(items){if(!items.length)return;const b=box?.querySelector('.add');if(b)b.disabled=true;try{const r=await api('teamCtxRead',{items});done?.(r?.items||[]);close();}catch{if(b)b.disabled=false;}}
  async function pick(kind){try{const r=await api('teamCtxPick',{kind});if(r?.items?.length)await addItems(r.items);else box?.querySelector('input').focus();}catch{}}
  function toggle(i){const r=rows[i];if(!r)return;if(r.action){pick(r.action);return;}if(sel.has(r.key))sel.delete(r.key);else sel.set(r.key,r.item);box.querySelector('.row[data-i="'+i+'"]')?.classList.toggle('on',sel.has(r.key));foot();}
  function addSel(){if(sel.size)return addItems([...sel.values()]);const r=rows[act];if(!r)return;if(r.action)pick(r.action);else addItems([r.item]);}
  function move(d){if(!rows.length)return;act=act<0?0:Math.max(0,Math.min(rows.length-1,act+d));mark(true);}
  function query(){clearTimeout(qt);render();const v=q();const s=++seq;if(!v){R={files:[],folders:[],symbols:[]};rseq=s;render();return;}qt=setTimeout(async()=>{try{const r=await api('teamCtxSearch',{q:v});if(s===seq&&box){R=r||R;rseq=s;render(true);}}catch{}},150);}
  function close(){if(!box)return;box.remove();box=null;document.removeEventListener('mousedown',outside,true);sel=new Map();R={files:[],folders:[],symbols:[]};}
  function outside(e){if(box&&!box.contains(e.target)&&!e.target.closest?.('#tc-attach'))close();}
  globalThis.__tcCtxOpen=async(apiFn,onAdd)=>{if(box){close();return;}api=apiFn;done=onAdd;style();const host=document.querySelector('.tc-composer');if(!host)return;if(getComputedStyle(host).position==='static')host.style.position='relative';
    box=document.createElement('div');box.className='tcx';box.innerHTML='<div class="top"><label class="sb">'+ic('search')+'<input type="text" spellcheck="false" autocomplete="off" placeholder="搜索文件、符号、问题、终端" aria-label="搜索上下文"></label></div><div class="list" tabindex="0" role="listbox" aria-multiselectable="true"></div><div class="ft"><span class="c">未选择</span><button type="button" class="add">添加</button></div>';
    host.append(box);const inp=box.querySelector('input'),list=box.querySelector('.list');
    inp.addEventListener('input',query);
    box.addEventListener('keydown',e=>{const inQ=document.activeElement===inp;e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();close();document.getElementById('tc-input')?.focus();return;}
      if(e.key==='ArrowDown'){e.preventDefault();move(1);if(inQ&&rows.length)list.focus();return;}
      if(e.key==='ArrowUp'){e.preventDefault();if(!inQ&&act<=0){inp.focus();return;}move(-1);return;}
      if(e.key==='Enter'){if(document.activeElement?.tagName==='BUTTON')return;e.preventDefault();addSel();return;}
      if(e.key===' '&&!inQ){e.preventDefault();toggle(act);return;}
      if(!inQ&&e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey)inp.focus();});
    list.addEventListener('click',e=>{const r=e.target.closest('.row');if(!r)return;act=Number(r.dataset.i);mark();toggle(act);});
    list.addEventListener('dblclick',e=>{const r=e.target.closest('.row');if(!r)return;const it=rows[Number(r.dataset.i)];if(it&&!it.action){sel.delete(it.key);addItems([...sel.values(),it.item]);}});
    box.querySelector('.add').onclick=addSel;
    setTimeout(()=>document.addEventListener('mousedown',outside,true),0);
    render();inp.focus();try{const st=await api('teamCtxState',{});if(box&&st){S=Object.assign(S,st);render(true);}}catch{}};
})();
