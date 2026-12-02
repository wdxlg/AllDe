// Uses only isolated registries, a virtual lease clock, and a private loopback model server.
// No live Bridge, credentials, settings, shared seat announcements or running installation.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import http from 'node:http';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {CanvasConsole, buildDutyRunnerScript} from '../recovered/shared/canvas-console.mjs';
import {createCollabAgentEngine} from '../recovered/shared/collab-agent-engine.mjs';
const req = createRequire(import.meta.url);
const providerSrc = fs.readFileSync(new URL('../recovered/esm/000-extension.js/module-0171.mjs', import.meta.url), 'utf8');
const registered = 'fixture-seat';
const sess = () => crypto.randomUUID();
const body = r => r.content.map(c=>c.text).join('\n');
const task = r => r.structuredContent?.task?.task_id;
const tick = () => new Promise(r=>setImmediate(r));
function fixture() {
  let now = 1796000000000;
  const cc = new CanvasConsole({now:()=>now}); cc.dutyPublishSeats = () => {};
  const project = {id:'fixture',name:'fixture',root:process.cwd()};
  cc.backend = {projects:()=>[project],currentProjectId:()=>project.id,resolveProject:()=>project,read:()=>[],post:()=>({})};
  let session = sess(), token;
  const ctx = signal => ({owner:'bridge:'+session, actor:{kind:'remote',client:'fixture',sessionId:session,mcpSession:session,dutySeatToken:token},signal});
  const rpc = (action,args={},signal) => cc.handleChatTool('duty',{action,name:registered,seat_token:token,wait_next:false,timeout_ms:1000,...args},ctx(signal));
  return {cc,ctx,rpc,async register(){token=(await rpc('script')).structuredContent.seat_token; assert.ok(token);},
    move:ms=>{now+=ms;},reconnect:()=>{session=sess();},ask:(s,liveChat)=>cc.dutyAsk(registered,s,{liveChat}),
    done:(id,text)=>rpc('done',{task_id:id,text})};
}
function live(thread='fixture-thread') {
  const controller=new AbortController(), progress=[];
  return {agentName:registered,chatSessionKey:thread,progress,isCancelled:()=>controller.signal.aborted,
    onCancel(fn){controller.signal.addEventListener('abort',fn,{once:true});return {dispose:()=>controller.signal.removeEventListener('abort',fn)};},
    stop:()=>controller.abort(),onProgressText:s=>progress.push(s)};
}
function provider(f) {
  const lo=providerSrc.indexOf('var ocDutySecret ='),hi=providerSrc.indexOf('var ocDutyInfoOriginal =',lo);
  assert.ok(lo>=0&&hi>lo);let server;
  const box=vm.createContext({require:req,ocDutyRandom:crypto.randomBytes,ocDutyHttp:{createServer:cb=>(server=http.createServer(cb))},
    setInterval,clearInterval,setTimeout,clearTimeout,__ocDuty:{models:()=>f.cc.dutyModels(),ask:(...a)=>f.cc.dutyAsk(...a)},__ocDutyChatTurns:new Map()});
  vm.runInContext(providerSrc.slice(lo,hi),box);
  return {box,async close(){if(server){server.closeAllConnections?.();await new Promise(r=>server.close(r));}},
    async post(route,msg,stream=false){const port=await box.ocDutyEnsureServer();return fetch(`http://127.0.0.1:${port}/v1/chat/completions`,{method:'POST',headers:{authorization:'Bearer '+box.ocDutySecret,'content-type':'application/json'},
      body:JSON.stringify({model:registered,stream,oc_duty_turn:route,messages:[{role:'user',content:msg}]})});}};
}

test('lost and already-aborted polls never consume or conceal a queued message',async()=>{
  const f=fixture();await f.register(); const ab=new AbortController();ab.abort();
  const pending=f.ask('exact offline text');
  const orphan=await f.rpc('wait',{},ab.signal); assert.equal(task(orphan),undefined);assert.equal(orphan.structuredContent.interrupted,true);
  const first=await f.rpc('wait');assert.match(body(first),/exact offline text/);
  // Drop the successful claim response. The next wait recovers the body without a second claim.
  f.reconnect();const retry=await f.rpc('wait');assert.equal(task(retry),task(first));assert.equal(retry.structuredContent.redelivered,true);
  assert.match(body(retry),/exact offline text/);assert.equal(f.cc.dutyClaims.size,1);await f.done(task(retry),'OK');assert.equal(await pending,'OK');
  const ack=await f.done(task(first),'OK');assert.equal(ack.structuredContent.replayed,true);
});
test('seat away inside grace: two messages, original bodies, FIFO, same holder after reconnect',async()=>{
  const f=fixture();await f.register();f.move(4*60e3);assert.equal(f.cc.dutyModels()[0].away,true);
  const built=[],widgets=[];const u=live();u.onProgressWidget=w=>widgets.push(w);
  const a=f.ask(force=>{built.push(force);return 'first queued';},u),b=f.ask(force=>{built.push(force);return 'second queued';});
  assert.equal(f.cc.dutyModels()[0].queued,2);assert.deepEqual(built,[]);f.reconnect();
  const one=await f.rpc('wait');assert.match(body(one),/first queued/);assert.doesNotMatch(body(one),/second queued/);await f.done(task(one),'one');
  const two=await f.rpc('wait');assert.notEqual(task(one),task(two));assert.match(body(two),/second queued/);await f.done(task(two),'two');
  assert.deepEqual(built,[true,true]);assert.deepEqual([(await a).text,await b],['one','two']);
  assert.deepEqual(widgets.map(w=>w.status),['running','completed']);assert.equal(widgets[0].id,widgets[1].id);
});
test('a chat Stop cancels its old claim; late reports, tools and same-name UI cannot affect the resend',async()=>{
  const f=fixture();await f.register();const old=live('a'),next=live('b');
  const p=f.ask('stopped text',old);p.catch(()=>{});const a=await f.rpc('wait');const aborted=f.cc.dutyClaims.get(task(a)).abortController.signal;
  old.stop();assert.equal(aborted.aborted,true);await assert.rejects(p);
  const newer=f.ask('different text',next);const b=await f.rpc('wait');assert.notEqual(task(a),task(b));assert.match(body(b),/different text/);assert.doesNotMatch(body(b),/stopped text/);
  assert.equal((await f.done(task(a),'late')).structuredContent.error_code,'DUTY_CANCELLED');
  const bad=f.cc.checkDutyPreCall(f.ctx().owner,{...f.ctx().actor,dutyTaskId:task(a)},'read_files',{});assert.equal(bad.abortError.structuredContent.error_code,'DUTY_TASK_STOPPED');
  assert.equal(f.cc.findActiveDutyDirect('stranger',{kind:'remote',dutyName:registered},null,{},{}),null);
  f.cc.dutyDirectProgress(task(a),'late progress');f.cc.dutyDirectProgress(task(b),'right progress');assert.deepEqual(next.progress,['right progress']);
  await f.done(task(b),'second answer');assert.equal((await newer)._liveChat,next);
});
test('after grace expiry, leave and explicit disconnect commands never deliver queued work to another seat',async()=>{
  for(const why of ['expired','leave','stop']){
    const f=fixture();await f.register();const p=f.ask('queued before '+why);p.catch(()=>{});
    if(why==='expired'){f.move(61*60e3);f.cc.dutyModelsCheck();}else if(why==='leave') await f.rpc('leave');else f.cc.dutyStop('ai:'+registered);
    await assert.rejects(p);assert.equal(f.cc.dutyDirect.length,0);assert.equal(f.cc.dutyModels().length,0);await assert.rejects(f.ask('late'));
    if(why==='stop') assert.equal((await f.rpc('wait')).structuredContent.error_code,'DUTY_STOPPED');
  }
});
test('native question survives receipt timeout, lost first reply, reconnect, repeated check and late answer',async()=>{
  const f=fixture();await f.register();const ui=live();const chat=f.ask('need a colour',ui);const claim=await f.rpc('wait');let d=f.cc.dutyDirect[0],shown=0,answer,parent;
  const present=(_args,signal)=>{shown++;parent=signal;return new Promise(r=>{answer=r;});};
  const q={question:'Colour?',options:[{id:'r',label:'red'},{id:'b',label:'blue'}],task_id:'fixture-card',wait_seconds:0};
  const first=await f.cc.dutyInlineQuestion(d,q,undefined,present);assert.equal(first.structuredContent.status,'pending');const id=first.structuredContent.question_id;assert.ok(id);
  // Lose the first receipt completely; resubmission returns the existing widget/id, not a second question.
  f.reconnect();await f.rpc('wait');d=f.cc.findActiveDutyDirect(f.ctx().owner,f.ctx().actor);assert.ok(d);
  assert.equal((await f.cc.dutyInlineQuestion(d,q,undefined,present)).structuredContent.question_id,id);assert.equal(shown,1);
  const check={mode:'check',task_id:'fixture-card',question_id:id,wait_seconds:0.01};
  assert.equal((await f.cc.dutyInlineQuestion(d,check,undefined,present)).structuredContent.status,'pending');
  const poll=new AbortController();const wait=f.cc.dutyInlineQuestion(d,{...check,wait_seconds:10},poll.signal,present);poll.abort();assert.equal((await wait).structuredContent.status,'pending');assert.equal(parent.aborted,false);
  assert.equal((await f.done(task(claim),'premature')).isError,true);
  await assert.rejects(f.cc.dutyInlineQuestion(d,{...check,question_id:'other-turn-id'},undefined,present));
  answer({content:[{type:'text',text:'blue'}],structuredContent:{status:'answered',answer:{text:'blue'}}});await tick();
  for(let i=0;i<2;i++){const r=await f.cc.dutyInlineQuestion(d,check,undefined,present);assert.equal(r.structuredContent.answer.text,'blue');assert.equal(r.structuredContent.question_id,id);}
  assert.equal(shown,1);await f.done(task(claim),'blue');assert.equal((await chat).text,'blue');
});
test('batch question: answer during wait; explicit stop rejects a late answer and the next turn cannot read it',async()=>{
  const f=fixture();await f.register();const ui=live(),p=f.ask('batch',ui);p.catch(()=>{});const c=await f.rpc('wait');const d=f.cc.dutyDirect[0];let finish;
  const show=()=>new Promise(r=>{finish=r});const args={questions:[{question:'a?'},{question:'b?'}],wait_seconds:0};const first=await f.cc.dutyInlineQuestion(d,args,undefined,show);
  const id=first.structuredContent.batch_id;assert.ok(id);const poll=f.cc.dutyInlineQuestion(d,{mode:'check',batch_id:id,wait_seconds:2},undefined,show);
  finish({content:[{type:'text',text:'both'}],structuredContent:{status:'answered',answers:['a','b']}});assert.deepEqual((await poll).structuredContent.answers,['a','b']);
  const next=await f.cc.dutyInlineQuestion(d,{question:'another?',wait_seconds:0},undefined,show);ui.stop();await assert.rejects(p);finish({text:'late'});await tick();
  assert.equal((await f.rpc('check',{task_id:task(c)})).structuredContent.cancelled,true);
  const newer=f.ask('new task',live());const c2=await f.rpc('wait');const d2=f.cc.dutyDirect[0];await assert.rejects(f.cc.dutyInlineQuestion(d2,{mode:'check',question_id:next.structuredContent.question_id},undefined,show));
  await f.done(task(c2),'new');await newer;
});
test('the real prompt builder scopes history to a thread and preserves the latest text after runtime_context',()=>{
  const f=fixture(),{box}=provider(f);const prompt=box.ocDutyPrompt;
  const base=[{role:'user',content:'same opening'}], more=[...base,{role:'assistant',content:'first reply'},{role:'user',content:'<runtime_context>common context</runtime_context>ONLY NEW BODY'}];
  prompt(registered,base,[],'A').commit();const delta=prompt(registered,more,[],'A');assert.equal(delta.full,false);assert.match(delta.text,/ONLY NEW BODY/);delta.commit();
  const b=prompt(registered,more,[],'B');assert.equal(b.full,true);assert.match(b.text,/历史用户消息/);b.commit();
  const forced=prompt(registered,[...more,{role:'user',content:'after reconnect'}],[],'B',true);assert.equal(forced.full,true);assert.match(forced.text,/same opening/);assert.match(forced.text,/after reconnect/);
});
test('private loopback model server routes concurrent native turns and denies a finished route',async()=>{
  const f=fixture();await f.register();f.move(4*60e3);const pr=provider(f),a=live('chat-a'),b=live('chat-b');pr.box.__ocDutyChatTurns.set('A',a);pr.box.__ocDutyChatTurns.set('B',b);
  try {
    // Non-stream + streaming use the actual OpenAI-compatible endpoint, never a real profile.
    const r1=pr.post('A','first origin');const x=await f.rpc('wait');assert.match(body(x),/first origin/);
    const r2=pr.post('B','second origin',true);await f.done(task(x),'reply A');const y=await f.rpc('wait');assert.match(body(y),/second origin/);
    f.cc.dutyDirectProgress(task(y),'B progress');await f.done(task(y),'reply B');assert.deepEqual(a.progress,[]);assert.deepEqual(b.progress,['B progress']);
    assert.equal((await (await r1).json()).choices[0].message.content,'reply A');const sse=await (await r2).text();assert.match(sse,/\[DONE\]/);assert.doesNotMatch(sse,/reply A/);
    pr.box.__ocDutyChatTurns.delete('A');assert.equal((await pr.post('A','stale request')).status,409);assert.equal(f.cc.dutyDirect.length,0);
  } finally {await pr.close();}
});
test('explicit duty resolution bypasses an empty picker cache without falling back to a different provider',async()=>{
  const start=providerSrc.indexOf('  async resolveRuntimeModel('),end=providerSrc.indexOf('\n  //',start);assert.ok(start>=0&&end>start);
  const model={name:registered,away:true};const box=vm.createContext({__ocDuty:{models:()=>[model]},ocDutyEnsureServer:async()=>5678,resolveRequestConfig:x=>x,
    normalizeProviderModelId:x=>x.replace(/^opencode\//,''),MODEL_ID_SEPARATOR:'::',ocDutyRuntimeConfig:(provider,name,port)=>({providerKey:'oc-duty',model:name,baseUrl:`http://127.0.0.1:${port}/v1`})});
  const obj=vm.runInContext('({'+providerSrc.slice(start,end)+'})',box);obj.providerMode='api';obj.runtimeModels=new Map();obj.resolveModelGroup=async()=>undefined;obj.legacyRuntimeModel=async()=>({providerKey:'legacy'});
  const x=await obj.resolveRuntimeModel('opencode/oc-duty:'+registered);assert.equal(x.providerKey,'oc-duty');assert.equal(x.model,registered);
  assert.equal(await obj.resolveRuntimeModel('oc-duty:does-not-exist'),undefined);
});

// Run the production ask handler and task store without loading Electron, VS Code or a live Bridge.
function boardHarness(f) {
  const text=(file)=>fs.readFileSync(new URL('../recovered/esm/000-extension.js/'+file,import.meta.url),'utf8');
  const b=text('module-0144.mjs'), js=text('module-0143.mjs');
  const from=b.indexOf('var BRIDGE_TASK_AWAITING_SYNC_MS'),to=b.lastIndexOf('export {');
  const start=js.indexOf('        if (toolName === "bridge_ask_user") {\n          const input'),end=js.indexOf('        if (toolName === UPDATE_PLAN_TOOL.name)',start);
  assert.ok(from>=0&&to>from&&start>=0&&end>start);
  const box=vm.createContext({crypto,fs,Date,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,canvasConsole:f.cc,OC_ACTOR_STORE:{getStore:()=>null},ocActorFromExtra:()=>f.ctx().actor,
    __ocDuty:{requestFor:(owner,actor)=>f.cc.findActiveDutyDirect(owner,actor)},__ocAskInDutyChat:undefined});
  const Store=vm.runInContext(b.slice(from,to)+'\nBridgeTaskStore',box),store=new Store(10);
  const invoke=vm.runInContext('(async function(args,extra,taskOwnerId){const toolName="bridge_ask_user",linkDutyTask=()=>{};'+js.slice(start,end)+'})',box);
  const handler={taskStore:store,revision_:0,resetStepBudget(){},startElicitation(){return null;}};
  return {store,ask:(args,owner,signal)=>invoke.call(handler,args,{commandOwnerId:f.ctx().owner,signal},owner)};
}
test('persisted board questions survive MCP session disposal and answers reach the same claim on a new owner',async()=>{
  for(const multi of [false,true]){
    const f=fixture();await f.register();const result=f.ask('board');const claim=await f.rpc('wait');const {store,ask}=boardHarness(f);
    const card={id:'fixture-card',owner:'old-owner',state:'running',questions:[],updatedAt:Date.now()};store.tasks.set(card.id,card);store.currentByOwner.set(card.owner,card.id);
    const item={question:'Choose?',options:[{id:'x',label:'X'},{id:'y',label:'Y'}]};
    const input={...(multi?{questions:[item,{...item,question:'Second?'}]}:item),task_id:card.id,wait_seconds:0};
    const original=await ask(input,card.owner);assert.equal(original.structuredContent.status,'pending');
    // A real MCP session disposal previously cancelled every unanswered question and faked deliveredAt.
    store.disconnect(card.owner);assert.ok(card.questions.every(q=>q.status==='pending'&&!q.deliveredAt));
    f.reconnect();await f.rpc('wait');const blind=await ask({mode:'check',wait_seconds:0},'reconnected-owner');assert.equal(blind.structuredContent.status,'pending');
    for(const q of card.questions)store.answerQuestion(card.id,q.id,'y');assert.ok(card.questions.every(q=>!q.deliveredAt));
    for(let i=0;i<2;i++){const r=await ask({mode:'check',wait_seconds:0},'reconnected-owner');assert.equal(r.structuredContent.status,'answered');assert.match(body(r),/Y/);}
    assert.ok(card.questions.every(q=>q.deliveredAt));assert.equal(card.questions.length,multi?2:1);
    await f.done(task(claim),'board result');assert.equal(await result,'board result');
  }
});
test('a large automatic context block cannot hide what the user wrote after it',()=>{
  const {box}=provider(fixture());const history=[{role:'user',content:'first'}];box.ocDutyPrompt(registered,history,[],'A').commit();
  const user={role:'user',content:'<runtime_context>'+('very long injected line\n'.repeat(9000))+'</runtime_context>user wrote THIS after the context'};
  for(const full of [false,true]){const p=box.ocDutyPrompt(registered,[...history,{role:'assistant',content:'ok'},user],[],'A',full);assert.match(p.text,/user wrote THIS/);assert.ok(p.text.length<=395000);}
});
test('edit-lock release stays allowed after Stop even with stale dutyTaskId; runner script clears stopped active_task_id',async()=>{
  const f=fixture();await f.register();const ui=live('c');const p=f.ask('edit lock turn',ui);p.catch(()=>{});
  const claim=await f.rpc('wait');const staleId=task(claim);ui.stop();await assert.rejects(p);
  // Poll clears activeTaskId on the server when no next task is queued
  const idle=await f.rpc('wait',{timeout_ms:1000});assert.equal(task(idle),undefined);
  const staleActor={...f.ctx().actor,dutyTaskId:staleId};
  assert.equal(f.cc.checkDutyPreCall(f.ctx().owner,staleActor,'read_files',{}).abortError.structuredContent.error_code,'DUTY_TASK_STOPPED');
  assert.equal(f.cc.checkDutyPreCall(f.ctx().owner,staleActor,'run_command',{command:'node scripts/edit-lock.cjs release --owner test'}),null);
  const py=buildDutyRunnerScript(registered,'dseat_test',60);
  assert.match(py,/DUTY_CANCELLED.*DUTY_EXPIRED/);
  assert.match(py,/error_code.*DUTY_TASK_STOPPED/);
  assert.match(py,/not sc\.get\('interrupted'\) and not sc\.get\('superseded'\)/);
});
test('collab agent engine registers and cleans up oc_duty_turn routing for duty loopback models',async()=>{
  const seen=[];
  const engine=createCollabAgentEngine({
    runtime:{
      async runAgent(params){
        const route=params.extraBody?.oc_duty_turn;
        const entry=route?globalThis.__ocDutyChatTurns?.get(route):null;
        seen.push({route,entry,extraBody:params.extraBody,dutyModel:params.dutyModel});
        return {status:'completed',answer:'ok'};
      }
    },
    resolveModel:async()=>({label:'duty',providerKey:'oc-duty',baseUrl:'http://127.0.0.1:41234/v1',model:registered,dutyModel:true,extraBody:{keep:1}})
  });
  const customLive={routeId:'collab-route-1',agentName:registered,chatSessionKey:'collab:t1:general:m1',isCancelled:()=>false,onCancel:()=>({dispose(){}})};
  await engine.run({model:{vendor:'opencode',id:'oc-duty:'+registered},dutyLiveEntry:customLive,prompt:'hi',workspaceRoot:process.cwd(),tools:[],executeTool:async()=>({})});
  assert.equal(seen[0].route,'collab-route-1');
  assert.equal(seen[0].entry.chatSessionKey,'collab:t1:general:m1');
  assert.equal(seen[0].extraBody.keep,1);
  assert.equal(globalThis.__ocDutyChatTurns?.has('collab-route-1'),false);
  // Worker run without custom dutyLiveEntry still gets an auto-created oc_duty_turn entry and cleans it up
  await engine.run({model:{vendor:'opencode',id:'oc-duty:'+registered},chatTaskOwnerId:'worker:1',prompt:'work',workspaceRoot:process.cwd(),tools:[],executeTool:async()=>({})});
  assert.ok(seen[1].route);
  assert.equal(seen[1].entry.agentName,registered);
  assert.equal(globalThis.__ocDutyChatTurns?.has(seen[1].route),false);
});
