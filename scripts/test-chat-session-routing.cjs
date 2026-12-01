// Run at the repository root: node scripts/test-chat-session-routing.cjs
// Exercises the shipped handler/function bodies with two in-memory conversations. No server,
// network, real model, user profile, actual permission change or live cancellation is used.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = (p) => fs.readFileSync('recovered/' + p, 'utf8').replace(/\r\n/g, '\n');
const w = (n) => src(`esm/027-workbench.desktop.main.js/module-${n}.mjs`);
const ext = (name) => src('esm/000-extension.js/' + name + '.mjs');
const browser = src('web-remote-ui/app.js');
const panel = src('standalone/resources/app/extensions/opencode/media/floatball/panel.js');
const n = w('2592'), pane = w('2765'), http = ext('web-remote');
const block = (s, start, end) => {
  const i = s.indexOf(start); assert.notEqual(i, -1, start);
  const j = s.indexOf(end, i + start.length); assert.notEqual(j, -1, end);
  return s.slice(i, j);
};
const cmd = (s, name) => block(s, `CommandsRegistry.registerCommand("${name}"`, '\n});') + '\n});\n';
const uri = (s) => ({ toString: () => s });
const A = 'chat:/a', B = 'chat:/b', a = 'a'.repeat(64), b = 'b'.repeat(64);
const noop = () => {};
const deferred = () => { let resolve, reject; const promise = new Promise((r,j) => {resolve=r;reject=j;}); return {promise,resolve,reject}; };
let tests = 0;
async function test(name, run) { await run(); console.log('PASS ' + name); tests++; }
function court(code, env) { return vm.runInNewContext(code, env, { filename: 'session-routing-fixture.js' }); }
class HttpErr extends Error { constructor(status, msg) { super(msg); this.status=status; } }
(async () => {
  const M = 'vendor/model', schema = {properties:{ effort:{ group:'navigation', enum:['low','high'], default:'low' } }};
  const models = new Map(), widgets = new Map(), writes = [], sends = [], queued = [], globals = {effort:'low'};
  for (const r of [A,B]) {
    const state = {selectedModel:{identifier:M},modelConfiguration:{effort:'low'}};
    const model = { sessionResource:uri(r), requestInProgress:{get:()=>false}, hasActiveRequest:{get:()=>false}, getRequests:()=>[{id:'same-turn',modelId:M,message:{text:'question '+r}}], inputModel:{state:{get:()=>state},setState:(v)=>Object.assign(state,v)}, setCheckpoint:noop };
    models.set(r,model);
    const input = { selectedLanguageModel:{get:()=>({identifier:M})}, getModelConfiguration:()=>state.modelConfiguration,
      applyRemoteSessionModelConfiguration:(_id,val)=>{ writes.push(r); state.modelConfiguration=val; return true; },
      isBranchEligible:()=>true, inputEditor:{getValue:()=>''},setValue:()=>writes.push('composer:'+r) };
    widgets.set(r,{viewModel:{model,sessionResource:uri(r),getItems:()=>[]},input,getModeRequestOptions:()=>({modeInfo:{id:'mode:'+r}})});
  }
  const lms={getVendors:()=>[],getLanguageModelIds:()=>[M],lookupLanguageModel:(id)=>id===M?{id:'model',vendor:'vendor',name:'Model',configurationSchema:schema}:undefined,getModelConfiguration:()=>globals};
  const svc={ getSession:(u)=>models.get(String(u)), sendRequest:async(u,text,opts)=>{sends.push({r:String(u),text,opts});return {kind:'sent'};} };
  const widgetService={getWidgetBySessionResource:(u)=>widgets.get(String(u)),getAllWidgets:()=>[...widgets.values()],get lastFocusedWidget(){throw Error('unexpected focus lookup');}};
  const commands={executeCommand:async(name,...args)=>{ if(name.endsWith('prepareContinuation')) return {sessionResource:args[0]===a?A:B,wasOwner:true,data:{requests:[]}}; queued.push([name,...args]); }};
  const env={URI:{parse:uri},CommandsRegistry:{registerCommand:(k,f)=>handlers.set(k,f)},IChatService:'cs',IChatWidgetService:'ws',ICommandService:'cmd',IConfigurationService:'cfg',ILanguageModelsService:'lm',IInstantiationService:'inst',ITerminalService:'term'};
  const handlers=new Map(); const accessor={get:(k)=>({cs:svc,ws:widgetService,cmd:commands,cfg:{getValue:(k)=>k.endsWith('branchModels')?['m']:true},lm:lms}[k])};
  court(block(n,'const ocRemoteModelOptions','CommandsRegistry.registerCommand')+block(n,'function ocFbEffort(', '// fb-ctx-')+cmd(n,'opencode.chat.webChatControl')+cmd(n,'opencode.chat.floatBall'),env);
  const ctl=(o)=>handlers.get('opencode.chat.webChatControl')(accessor,o), fb=(o)=>handlers.get('opencode.chat.floatBall')(accessor,o);
  await test('effort targets A when B has the same model and turn id; stale targets do nothing',async()=>{
    assert.equal((await ctl({action:'state',sessionResource:A})).sessions.length,1);
    await ctl({action:'effort',sessionResource:A,model:M,value:'high'});
    assert.equal((await ctl({action:'state',sessionResource:A})).effort.value,'high');
    assert.equal((await ctl({action:'state',sessionResource:B})).effort.value,'low');
    for (const r of ['', 'chat:/gone']) await assert.rejects(ctl({action:'effort',sessionResource:r,model:M,value:'high'}));
    await assert.rejects(ctl({action:'effort',sessionResource:A,model:'other',value:'high'}));
    assert.deepEqual(writes,[A]); assert.equal(globals.effort,'low');
  });
  await test('background send uses its target mode/config; unresolved and stale selections do not send',async()=>{
    await fb({action:'send',key:a,sessionResource:A,text:'A message',model:{vendor:'vendor',id:'model'}});
    assert.equal(sends[0].r,A); assert.equal(sends[0].opts.modeInfo.id,'mode:'+A); assert.equal(sends[0].opts.userSelectedModelConfiguration.effort,'high');
    await assert.rejects(fb({action:'send',key:a,sessionResource:B,text:'not for B'}));
    await assert.rejects(fb({action:'send',key:a,sessionResource:A,text:'unavailable model',model:{id:'gone'}})); assert.equal(sends.length,1);
  });
  await test('headless A can change its own setting without touching panel B or global defaults',async()=>{
    const wa=widgets.get(A);widgets.delete(A);
    await fb({action:'modelConfig',sessionResource:A,model:M,set:{key:'effort',value:'low'}});
    await fb({action:'send',key:a,sessionResource:A,text:'headless'});
    assert.equal(sends.at(-1).opts.userSelectedModelConfiguration.effort,'low');assert.equal(sends.at(-1).opts.modeInfo,undefined);
    await assert.rejects(fb({action:'modelConfig',model:M,set:{key:'effort',value:'high'}}));
    assert.equal(globals.effort,'low');assert.deepEqual(writes,[A]);widgets.set(A,wa);
  });
  await test('checkpoint completing after widget reuse cannot write the other composer',async()=>{
    const d=deferred(), wa=widgets.get(A), ma=models.get(A);ma.editingSession={restoreSnapshot:()=>d.promise};
    const done=ctl({action:'restore',sessionResource:A,requestId:'same-turn'});
    widgets.set(A,widgets.get(B));d.resolve();await done;
    assert.ok(!writes.some(s=>s.startsWith('composer:')));widgets.set(A,wa);
  });
  await test('branch carries the last request and exact resource to the downstream action, in both bundles',async()=>{
    await ctl({action:'branch',sessionResource:A,requestId:'same-turn'});
    assert.equal(queued.at(-1)[1].sessionResource,A);await assert.rejects(ctl({action:'branch',sessionResource:A,requestId:'old-turn'}));
    const mirror=src('esm/018-sessions.desktop.main.js/module-2530.mjs');
    for(const s of [w('2556'),mirror]){
      const lookup=court('('+block(s,'function getBranchRowContext','\n}')+'\n})',{URI:{parse:uri},IChatWidgetService:'ws'});
      assert.equal(lookup(accessor,[queued.at(-1)[1]]).widget,widgets.get(A));
      assert.equal(lookup(accessor,[{sessionResource:'chat:/gone',requestId:'same-turn'}]),undefined);
      assert.equal(lookup(accessor,[{sessionResource:A,requestId:'old-turn'}]),undefined);
    }
  });
  await test('HTTP key resolution and control caching are resource-specific; unknown/read-only records cannot mutate',async()=>{
    const records={ [a]:{key:a,sessionResource:A,workspace:{id:'own'}},[b]:{key:b,sessionResource:B,workspace:{id:'own'}}}; const calls=[];
    const scope={deps:{chat:{read:async(k)=>records[k],list:async()=>({workspaceId:'own',chats:Object.values(records)}),control:async(o)=>{calls.push(o.sessionResource);return o.sessionResource;}}},normChat:(r,id)=>({own:r.workspace.id===id}),now:()=>100,OcWrHttpError:HttpErr};
    court(block(http,'  async function sessionTarget','  // webui-full r2')+block(http,'  const ctlState =','  const ctlClip')+'this.resolve=sessionTarget;this.state=ctlState;',scope);
    assert.equal((await scope.resolve(a)).resource,A);await scope.state(A);await scope.state(A);await scope.state(B);assert.deepEqual(calls,[A,B]);
    records[a].key=b;await assert.rejects(scope.resolve(a));records[a].key=a;records[a].readOnly=true;await assert.rejects(scope.resolve(a));assert.equal((await scope.resolve(a,false)).resource,A);await assert.rejects(scope.resolve(''));
  });
  await test('permissions and workspace writes use the explicit resource, even before the first message',async()=>{
    const stored=new Map(), cfgs=new Map(), actions=new Map(), updates=[];
    const host={ocPermissionActions(){return [{id:'test.readonly',enabled:true,label:'read only',run:()=>this.ocUpdatePermissionSetting('mode','readonly')}]}};
    const sc={URI:{parse:uri},CommandsRegistry:{registerCommand:(k,f)=>actions.set(k,f)},Separator:class {},SubmenuAction:class {},ocActiveChatViewPane:host,ocSessionControlHosts:[],IStorageService:'store',IConfigurationService:'cfg',IWorkspaceContextService:'wctx',IChatService:'chat',IWorkspacesService:'ws',OC_PERMISSION_MODE_SETTING:'mode',ocEnsureSessionCfg:(_s,_c,u)=>cfgs.get(String(u))||{perm:{mode:'ask',mcp:{}}},ocStoreSessionCfg:(_s,u,v)=>cfgs.set(String(u),v),ocNotifySessionCfg:noop,ocNormalizeSessionPerm:p=>p,ocScheduleRefreshAllControls:noop,ocSessionRequestCount:()=>0,ocSetSessionWorkspace:(_s,u,e)=>stored.set(String(u),e),ocGetSessionWorkspace:(_s,u)=>stored.get(String(u)),ocCfgBindAccessor:noop,ocDraftWorkspace:()=>({kind:'folder',name:'desktop-draft',path:'/draft'}),ocRecentWorkspaces:()=>[],ocWsLabel:e=>e.name,ocSessionKey:u=>u.toString(),ocSetDraftWorkspace:()=>updates.push('GLOBAL')};
    court(block(pane,'function ocWebMenuSerialize','CommandsRegistry.registerCommand("opencode.chat.webSessionOp"')+cmd(pane,'opencode.chat.webWorkspace'),sc);
    const ac={get:k=>k==='wctx'?{getWorkspace:()=>({folders:[]})}:{}}, menu=o=>actions.get('opencode.chat.webMenu')(ac,o), space=o=>actions.get('opencode.chat.webWorkspace')(ac,o);
    await menu({which:'permission',action:'run',id:'test.readonly',sessionResource:A});assert.equal(cfgs.get(A).perm.mode,'readonly');assert.equal(cfgs.has(B),false);
    await assert.rejects(menu({which:'permission',action:'run',id:'test.readonly'}));
    await space({action:'set',sessionResource:A,entry:{kind:'folder',name:'A',path:'/A'}});assert.equal((await space({action:'list',sessionResource:A})).current.path,'/A');assert.equal((await space({action:'list',sessionResource:B})).current.path,'/draft');assert.deepEqual(updates,[]);assert.equal(stored.has(B),false);
  });
  await test('web drafts, stale retry and a checkpoint response after A → B → A',async()=>{
    const box={value:'draft A'},sel={value:'',options:[]};const gate=deferred(),posts=[],status=[];
    const sc={S:{chatKey:a,chat:{key:a,own:true,turns:[{id:'same-turn'}]}},$:id=>id==='model-select'?sel:box,store:{get:()=>''},autosize:noop,updateComposer:noop,updateEffort:noop,ctlFor:()=>({}),canRetry:()=>true,sendText:(...o)=>posts.push(o),api:(...o)=>{posts.push(o);return gate.promise;},status:(s)=>status.push(s),loadCtl:noop,fail:e=>{throw e;}};
    court(block(browser,'  let chatViewEpoch','  function openChat(')+block(browser,'  async function restoreCheckpoint(','  async function redoCheckpoint(')+block(browser,'  function retryTurn(','\n')+'\nthis.token=viewToken;this.move=switchComposer;this.run=restoreCheckpoint;this.retry=retryTurn;',sc);
    const owner=sc.token();const done=sc.run(owner,{id:'same-turn',user:'old question'});assert.equal(posts[0][0],'sessions/'+a+'/checkpoint');
    sc.move(b);sc.S.chatKey=b;sc.S.chat={key:b,own:true,turns:[{id:'same-turn'}]};assert.equal(box.value,'');box.value='draft B';sc.retry(owner,'same-turn','wrong');assert.equal(posts.length,1);
    sc.move(a);sc.S.chatKey=a;sc.S.chat={key:a,own:true,turns:[{id:'same-turn'}]};assert.equal(box.value,'draft A');box.value='';gate.resolve({});await done;assert.equal(box.value,'');assert.equal(status.length,1);
  });
  await test('late float poll/404 cannot replace, mark busy or drop the selected conversation',async()=>{
    const pending=[],timers=[],frame={S:{key:a,running:false,visible:true},clearTimeout:noop,setTimeout:(fn)=>{timers.push(fn);},api:path=>{const d=deferred();pending.push(d);return d.promise;},renderChat:noop,setRunning:v=>frame.S.running=v,newChat:()=>assert.fail('stale 404 dropped B'),toast:noop,localStorage:{removeItem:noop}};
    court(block(panel,'  let panelEpoch','  function openChat(')+'this.pollNow=poll;this.move=(key)=>{panelEpoch++;S.key=key};',frame);
    const pa=frame.pollNow();frame.move(b);const pb=frame.pollNow();pending[1].resolve({chat:{key:b,running:false},approvals:['B'],sessionResource:B});await pb;
    pending[0].resolve({chat:{key:a,running:true},approvals:['A'],sessionResource:A});await pa;assert.equal(frame.S.chat.key,b);assert.equal(frame.S.running,false);assert.equal(frame.S.sessionResource,B);assert.equal(timers.length,1);
    frame.move(a);const late=frame.pollNow();frame.move(b);pending[2].reject(new HttpErr(404,'gone'));await late;assert.equal(frame.S.key,b);
  });
  await test('editor reused for B never sees a session-only model option from A',async()=>{
    const code=w('2052');let current=models.get(A);const base={effort:'low'};
    const Store=court('(class { '+block(code,'  getModelConfiguration(modelId) {','  async setModelConfiguration(')+' })',{filterConfigurationToSchema:v=>v});
    const store=new Store();Object.assign(store,{sessionOnly:new WeakMap(),sessionModel:()=>current,_overrides:new Map([[M,base]]),_schemaDefaults:()=>base,_onDidChange:{fire:noop},languageModelsService:lms});
    assert.equal(store.setSessionOnly(M,{effort:'high'}),true);assert.equal(store.getModelConfiguration(M).effort,'high');
    current=models.get(B);assert.equal(store.getModelConfiguration(M).effort,'low');current=models.get(A);assert.equal(store.getModelConfiguration(M).effort,'high');assert.equal(base.effort,'low');
  });
  await test('late floating send success/failure never switches B, clears B attachments or overwrites B text',async()=>{
    const input={value:'A text'}, pending=[],opened=[],calls=[];
    const sc={S:{key:a,chat:{key:a,own:true},atts:[{kind:'file',path:'A.txt'}],running:false},$:()=>input,composeText:()=>input.value,curModel:()=>null,updateSend:noop,autosize:noop,renderAtts:noop,toast:noop,setRunning:noop,api:(_p,body)=>{calls.push(body);const d=deferred();pending.push(d);return d.promise;},openChat:(k)=>opened.push(k)};
    court(block(panel,'  let panelEpoch','  async function poll(')+block(panel,'  async function send() {','  async function stop() {')+'this.send=send;this.move=k=>{panelEpoch++;S.key=k;S.chat={key:k,own:true}};',sc);
    const x=sc.send();sc.move(b);input.value='B text';sc.S.atts=[{kind:'file',path:'B.txt'}];pending[0].resolve({key:'other'});await x;assert.deepEqual(opened,[]);assert.equal(input.value,'B text');
    sc.move(a);input.value='unsent A';const y=sc.send();sc.move(b);input.value='new B draft';sc.S.atts=[{kind:'file',path:'B.txt'}];pending[1].reject(new Error('delayed failure'));await y;
    assert.equal(input.value,'new B draft');assert.equal(sc.S.atts[0].path,'B.txt');assert.deepEqual(calls.map(c=>c.key),[a,a]);
  });
  console.log(`OK: ${tests} isolated session-routing scenarios`);
})().catch(e=>{console.error(e);process.exitCode=1;});
