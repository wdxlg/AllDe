import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import {readArenaGatewayStats, sanitizeArenaOverviewForUi} from "../recovered/shared/provider-insights.mjs";
import {OC_INSIGHTS_CSS,OC_INSIGHTS_JS} from "../recovered/shared/provider-insights-ui.mjs";
import {SubagentChats} from "../recovered/esm/000-extension.js/subagent-chats.mjs";

test("Arena periods, real routes, missing data, errors and percentiles", async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"allde-stats-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,"gateway-stats"));
  function log(days,rows){
    const d=new Date(); d.setDate(d.getDate()-days);
    const day=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
    fs.writeFileSync(path.join(root,"gateway-stats",day+".jsonl"),"\uFEFF"+rows.map(r=>JSON.stringify(r)).join("\n")+"\n{");
  }
  const base={scope:"all",mode:"aws",protocol:"openai",callerId:"private",model:"image/m",requestedModel:"alias",group:"auto",status:200,stream:true};
  log(0,[{...base,ttfbMs:100,totalMs:500,inputTokens:120,outputTokens:40,cachedTokens:50,cacheWriteTokens:10,costUsd:0.01,attempts:3},
    {...base,status:502,ttfbMs:-1,totalMs:1000,error:"unavailable"}, {...base,mode:"official",ttfbMs:300}]);
  log(3,[{...base,mode:"workbuddy-cn"}]); log(8,[{...base,mode:"new-mode",status:0}]);
  log(21,[{...base,status:429,mode:"extra",prompt:"private",error:"private",time:"2026-10-21 10:12:23"}]);
  const g=await readArenaGatewayStats(root), today=g.reports[1], r=today.summary;
  assert.equal(g.totalRequests,5); assert.equal(g.totalTokens,160); assert.equal(g.totalErrors,2);
  assert.equal(g.reports[7].summary.requests,4); assert.equal(r.requests,3); assert.equal(r.retries,2);
  assert.equal(r.p50,100); assert.equal(r.p95,300); assert.equal(r.elapsed,1000);
  assert.equal(r.priced,1);assert.equal(r.missingUsage,2);assert.equal(r.write,10);assert.equal(g.skipped,4);
  assert.equal(g.reports[30].summary.requests,6);
  assert.equal(g.reports[30].series.length,30);
  assert.equal(g.reports[30].series.at(-22).requests,1);
  assert.equal(g.reports[30].byMode.extra.outcome[0].label,"限流");
  assert.equal(g.reports[30].recent.at(-1).status,429);
  assert.equal(today.byMode.aws.summary.requests,2);
  assert.equal(today.byMode.aws.summary.retries,2);
  assert.equal(today.byMode.aws.kind[0].label,"图片");
  assert.equal(today.byMode.aws.transport[0].label,"流式");
  assert.equal(today.series.length,24);
  assert.equal(today.recent.length,3);
  assert.equal(today.mode.find(x=>x.key==="aws").requests,2);
  assert.equal(today.mode.find(x=>x.key==="gemini").requests,0);
  assert.equal(g.reports[14].mode.find(x=>x.key==="new-mode").requests,1);
  assert.equal(today.scope.length,1);assert.equal(today.requested[0].label,"alias");
  assert.equal(today.model[0].requests,3);assert.equal(g.daily.at(-1).byScope.aws.errors,1);
  const safe=sanitizeArenaOverviewForUi({_callerUsage:g.callerUsage,_rawModels:g.topModels,gateway:{reports:g.reports}});
  assert.ok(!JSON.stringify(safe).includes("private"));
});

test("local roll-up counts a shared endpoint once",()=>{
  const fn=OC_INSIGHTS_JS.slice(OC_INSIGHTS_JS.indexOf("function ocAggregateProvidersUsage"),OC_INSIGHTS_JS.indexOf("const insDims"));
  const rollup=vm.runInNewContext(fn+"\nocAggregateProvidersUsage");
  const p={insight:{usage:{ledgerId:"shared",totalRequests:4,totalTokens:21,todayRequests:3}}};
  const u=rollup([p,p]);assert.equal(u.totalTokens,21);assert.equal(u.totalRequests,4);assert.equal(u.todayRequests,3);
  new vm.Script(OC_INSIGHTS_JS);
});

function nativeFixture() {
  const sessions=new Map(), commands=new Map(), notices=[], selections=[], sent=[], calls=[];
  const state=new Map(),subscriptions=[];
  const models=new Map([["allde/oc-duty:seat",{vendor:"allde",id:"oc-duty:seat"}],
    ["allde/main",{vendor:"allde",id:"main"}],["other-vendor/other",{vendor:"other-vendor",id:"other"}]]);
  const vscode={commands:{
    registerCommand:(name,fn)=>commands.set(name,fn),
    async executeCommand(name,data){calls.push([name,data]);return commands.get(name)?.(data);}
  },window:{showErrorMessage:m=>notices.push(m),showInformationMessage:m=>notices.push(m)}};
  const runtime={request:async(method,data)=>{sent.push({method,data});return {delivered:true}}};
  const context={subscriptions,workspaceState:{get:(k,d)=>state.get(k)||d,update:(k,v)=>state.set(k,v)}};
  const services={
    chat:{
      startNewLocalSession(location,opts){
        assert.equal(location,"panel");assert.equal(opts.canUseTools,true);
        const requests=[],sessionResource="chat://local/"+sessions.size;
        const object={sessionResource,requestInProgress:{get:()=>false},inputModel:{setState:s=>{object.input=s}},
          getRequests:()=>requests};
        const ref={object,dispose(){}};
        sessions.set(sessionResource,ref);return ref;
      },
      acquireOrRestoreLocalSession:id=>sessions.get(id),
      setSessionTitle:(id,title)=>sessions.get(id).object.title=title,
      addCompleteRequest(id,prompt,_v,_a,{message,result}){
        const response={result,response:{clear(){message=""},toString:()=>message},updateContent:p=>message=p.content.value};
        sessions.get(id).object.getRequests().push({prompt,response});
      }
    },
    widgets:{openSession:async id=>({input:{setCurrentLanguageModel:(model,user,store)=>selections.push([id,model.identifier,store])}})},
    commands:vscode.commands,
    models:{getLanguageModelIds:()=>models.keys(),lookupLanguageModel:id=>models.get(id)}
  };
  const src=moduleText("027-workbench.desktop.main.js","2592");
  vm.runInNewContext(src.slice(src.indexOf('CommandsRegistry.registerCommand("allde.chat.subagentSession"'),src.indexOf('CommandsRegistry.registerCommand("allde.chat.openSharedSession"')),{
    IChatService:"chat",IChatWidgetService:"widgets",ICommandService:"commands",ILanguageModelsService:"models",
    ChatViewPaneTarget:0,URI:{parse:v=>v},MarkdownString:class{constructor(value){this.value=value}},
    CommandsRegistry:{registerCommand:(k,fn)=>commands.set(k,arg=>fn({get:k=>services[k]},arg))}
  });
  const create=(opts)=>new SubagentChats(vscode,runtime,context,opts);
  return {chats:create(),create,runtime,selections,sessions,notices,state,calls,sent,subscriptions};
}

test("native child sessions count distinct IDs and restore history without copying secrets",async t=>{
  const {chats,create,selections,sessions,calls,notices,state,subscriptions}=nativeFixture();
  t.after(()=>subscriptions.forEach(d=>d.dispose?.()));
  const params={workspaceRoot:os.tmpdir(),subagentModel:{apiKey:"hidden",model:"seat"}};
  const start={type:"subagent_start",data:{name:"check",route:"fixed",model:"seat",dutyName:"seat",prompt:"task",turn:1}};
  for(const id of ["one","two"])chats.trace(id,params,{...start,data:{...start.data,session:id}});
  chats.trace("one",params,{...start,data:{...start.data,session:"one"}});
  const list=chats.list();assert.equal(list.length,2);assert.equal(list.filter(a=>a.running).length,2);
  assert.notEqual(list[0].name,list[1].name);
  assert.equal(list[0].source,"值守");
  const [a,b]=await Promise.all([chats.open("one"),chats.open("one")]);
  assert.equal(a,b);assert.equal(sessions.size,1);
  assert.deepEqual(selections,[[a,"allde/oc-duty:seat",false]]);
  chats.trace("one",params,{type:"subagent_end",data:{name:"check",status:"completed",answer:"**answer**"}});
  chats.finish("one");
  assert.equal(chats.list().filter(x=>x.running).length,1);
  await chats.open("one");const items=sessions.get(a).object.getRequests();
  assert.equal(items.length,1);assert.equal(items[0].response.response.toString(),"**answer**");
  const restored=create();assert.equal(await restored.open("one"),a);assert.equal(selections.length,1);
  assert.ok(!JSON.stringify([...state.values(),calls,list]).includes("hidden"));
  assert.ok(!JSON.stringify([...state.values()]).includes("**answer**"));
  const child=restored.forResource(a);
  const r=await restored.follow(child,{prompt:"second",model:{name:"seat"}},{},async()=>{
    assert.ok(restored.list()[0].running);return {metadata:{native:true}};
  });
  assert.ok(r.metadata.native);assert.equal(child.status,"已完成");
  assert.deepEqual(notices,[]);
});

test("live steering streams the targeted reply and preserves fixed, explicit and nested routes",async t=>{
  const {chats,runtime,selections,subscriptions,notices}=nativeFixture();
  t.after(()=>subscriptions.forEach(d=>d.dispose?.()));
  const refs={fixed:{vendor:"other-vendor",id:"other"},parent:{vendor:"allde",id:"main"}};
  for(const [name,route,parent] of [["one","fixed","lead"],["two","parent","one"],["three",{provider:"allde",model:"main"},"lead"]]){
    chats.trace("run",{},{type:"subagent_start",data:{name,route,parent,session:name,prompt:"work",turn:1}},refs);
    await chats.open(name);
  }
  assert.deepEqual(selections.map(s=>s[1]),["other-vendor/other","other-vendor/other","allde/main"]);
  const child=chats.entries.get("two"),chunks=[];
  runtime.request=async(method,data)=>{
    assert.equal(method,"agent/subagentMessage");assert.equal(data.runId,"run");assert.equal(data.session,"two");
    chats.trace("run",{},{type:"subagent_end",data:{name:"two",answer:"child answer",status:"completed"}});
    return {delivered:true};
  };
  const result=await chats.replyLive(child,{prompt:"hello"},{markdown:v=>chunks.push(v)},{});
  assert.equal(result.metadata.alldeChild,"two");assert.deepEqual(chunks,["child answer"]);
  assert.ok(chats.entries.get("one").running);
  chats.trace("run",{},{type:"subagent_start",data:{name:"two",session:"two",prompt:"again",turn:2}},refs);
  assert.equal(chats.list().length,3);assert.equal(child.task,"again");
  assert.deepEqual(notices,[]);
});

test("team chat uses the selected team's queue and refuses a stale team",async t=>{
  const {chats,subscriptions}=nativeFixture();
  const key="team:xyz:one";
  const log=[{role:"user",content:"task"},{role:"assistant",content:"hello"}];
  let active=true;
  globalThis.__ocTeamChats={list:()=>[{id:key,name:"test",status:"已完成",running:false}],
    read:id=>active&&id===key?{log,status:"已完成"}:undefined,
    send:async(id,text)=>{assert.equal(id,key);log.push({role:"user",content:text},{role:"assistant",content:"received"});}};
  t.after(()=>{delete globalThis.__ocTeamChats;subscriptions.forEach(d=>d.dispose?.());});
  const res=await chats.open(key),row=chats.forResource(res);
  const out=[];
  assert.equal(chats.list().length,1);
  await chats.replyLive(row,{prompt:"again"},{markdown:s=>out.push(s)},{});
  assert.deepEqual(out,["received"]);
  active=false;
  const r=await chats.replyLive(row,{prompt:"do not redirect"},{},{});
  assert.ok(r.errorDetails);
  assert.equal(log.length,4);
});

test("unavailable model never silently switches to an unrelated model",async()=>{
  const {chats,notices,selections}=nativeFixture();
  chats.trace("run",{},{type:"subagent_start",data:{name:"check",session:"gone",model:"missing",prompt:"task"}});
  await chats.open("gone");
  assert.equal(selections.length,0);assert.match(notices[0],/原模型不可用/);
});

test("running agents receive messages only on the matching live tree",()=>{
  const src=fs.readFileSync(new URL("../recovered/esm/002-agent-host.js/module-0029.mjs",import.meta.url),"utf8");
  const scope=vm.runInNewContext(src.slice(src.indexOf("var ocSubagentRoots"),src.indexOf("function ocSubagentNotice"))+
    "\n({ocSubagentAttach,ocNewSubagentNode,ocSubagentDetachRoot})");
  let send;
  const root=scope.ocSubagentAttach({bindSubagentInbox:f=>send=f},()=>{});
  const child=scope.ocNewSubagentNode(root.tree,root,"check","test",1);
  child.status="running";child.subagentSession={id:"unique"};
  assert.equal(send("wrong","ignore").delivered,false);
  assert.equal(send("unique","hello").delivered,true);assert.equal(child.inbox[0],"hello");
  child.controller=new AbortController();
  assert.equal(send("other","",true).delivered,false);
  assert.ok(!child.controller.signal.aborted);
  assert.ok(send("unique","",true).stopped);
  assert.ok(child.controller.signal.aborted);
  assert.equal(root.status,"running");
  scope.ocSubagentDetachRoot(root);
  assert.equal(send("unique","ignore").delivered,false);
});

function moduleText(dir,number){
  return fs.readFileSync(new URL("../recovered/esm/"+dir+"/module-"+number+".mjs",import.meta.url),"utf8");
}

test("webview messages enter the main AllDe notification stack once",()=>{
  const panel=moduleText("000-extension.js","0161");
  const stack=moduleText("027-workbench.desktop.main.js","3718");
  const calls=[],window={showErrorMessage:t=>calls.push("error "+t),showInformationMessage:t=>calls.push("info "+t)};
  const {toast,relay}=vm.runInNewContext(panel.slice(panel.indexOf("var OC_ARENA_TOAST_JS"),panel.indexOf("function ocPanelHtml("))+
    "\n({toast:eval(OC_ARENA_TOAST_JS+';toast'),relay:ocPanelNotice})",{vscode10:{window},vs:{postMessage:m=>relay(m)}});
  toast("已配置");toast("失败",true);toast("  ");
  assert.equal(relay({type:"ready"}),false);
  assert.deepEqual(calls,["info 已配置","error 失败"]);
  const handler=vm.runInNewContext("({"+stack.slice(stack.indexOf("  stackPosition() {"),stack.indexOf("  updateNotificationPosition() {"))+"})",
    {getNotificationsPosition:()=>"top-right"});
  handler.entries=[{item:{sourceId:"allde.allde"}}];
  assert.equal(handler.stackPosition(),"bottom-left");
  handler.entries=[];
  assert.equal(handler.stackPosition(),"top-right");
});

test("descriptions never become source filters",()=>{
  const src=moduleText("027-workbench.desktop.main.js","2192");
  const start=src.indexOf("function ocPickerGroupLabel(");
  const fnSrc=src.slice(start,src.indexOf("\nfunction ocPickerModelEntries(",start));
  const groupLabel=vm.runInNewContext("("+fnSrc+")");
  const label=(meta,entry,vendorName)=>groupLabel({identifier:"x",metadata:meta},new Map(entry?[["x",entry]]:[]),new Map(vendorName?[[meta.vendor,vendorName]]:[]));
  for(const detail of ["Legacy fast model for simpler tasks.","Efficient model for visual understanding"]){
    assert.equal(label({vendor:"allde-codex",detail,version:"configured"},null,"Imported"),"Imported");
    assert.equal(label({vendor:"another",detail},null,"My API"),"My API");
  }
  assert.equal(label({vendor:"allde",detail:"Arena 模型助手 · AWS",version:"configured"}),"Arena 模型助手 · AWS");
});

test("model picker and configuration carry no scrollbar styles of their own (scrollbar-purge-20261217)",()=>{
  const src=moduleText("027-workbench.desktop.main.js","2192");
  const picker=src.slice(src.indexOf("  _showAllDePicker(anchorElement, models, onSelect, initialQuery"),src.indexOf("  _updateBadge() {"));
  const ext=moduleText("000-extension.js","0161");
  for(const surface of [picker,ext,OC_INSIGHTS_CSS]){
    assert.doesNotMatch(surface,/::-webkit-scrollbar/);
    assert.doesNotMatch(surface,/scrollbar-(width|color)\s*:\s*(thin|auto)/);
  }
  assert.doesNotMatch(ext,/OC_SB_UNIFY/);
  const unified=moduleText("027-workbench.desktop.main.js","0471");
  assert.match(unified,/@layer allde-scrollbar \{/);
  assert.match(unified,/::-webkit-scrollbar-thumb \{[^}]*border-radius: 999px/);
  assert.match(picker,/renderIcon\(kindIcons\[key\]\)/);
  assert.match(OC_INSIGHTS_CSS,/--vscode-panelTitle-activeBorder/);
});

test("finished subagent chats auto-clean after 1 minute (default 60s), cancel when resumed, and purge stale restored entries", async t => {
  const {chats, create, state, subscriptions} = nativeFixture();
  t.after(() => subscriptions.forEach(d => d.dispose?.()));
  assert.equal(chats.cleanupDelayMs, 60_000);

  // Fast-timer instance to verify full lifecycle end-to-end
  const fast = create({ cleanupDelayMs: 60 });
  const params = { workspaceRoot: os.tmpdir(), model: "main" };
  const refs = { parent: { vendor: "allde", id: "main" } };

  // 1. Subagent finishes -> cleaned up after delay
  fast.trace("run-1", params, { type: "subagent_start", data: { name: "worker-a", session: "sa-1", prompt: "do work", turn: 1 } }, refs);
  assert.equal(fast.list().length, 1);
  fast.trace("run-1", params, { type: "subagent_end", data: { name: "worker-a", status: "completed", answer: "done" } }, refs);
  fast.finish("run-1");
  assert.equal(fast.list().length, 1);
  await new Promise(r => setTimeout(r, 110));
  assert.equal(fast.list().length, 0);
  assert.equal(fast.entries.has("sa-1"), false);

  // 2. Resumed subagent cancels pending cleanup while running, then cleans up after finishing again
  fast.trace("run-2", params, { type: "subagent_start", data: { name: "worker-b", session: "sa-2", prompt: "turn 1", turn: 1 } }, refs);
  fast.trace("run-2", params, { type: "subagent_end", data: { name: "worker-b", status: "completed", answer: "ok" } }, refs);
  await new Promise(r => setTimeout(r, 25));
  fast.trace("run-2", params, { type: "subagent_start", data: { name: "worker-b", session: "sa-2", prompt: "turn 2", turn: 2 } }, refs);
  await new Promise(r => setTimeout(r, 80));
  assert.equal(fast.entries.has("sa-2"), true, "running subagent must not be cleaned up");
  fast.trace("run-2", params, { type: "subagent_end", data: { name: "worker-b", status: "completed", answer: "ok2" } }, refs);
  fast.finish("run-2");
  await new Promise(r => setTimeout(r, 110));
  assert.equal(fast.entries.has("sa-2"), false, "subagent must be cleaned up after finishing turn 2");

  // 3. Opened subagent removes itself from workspaceState after cleanup
  fast.trace("run-3", params, { type: "subagent_start", data: { name: "worker-c", session: "sa-3", prompt: "open me", turn: 1 } }, refs);
  await fast.open("sa-3");
  fast.trace("run-3", params, { type: "subagent_end", data: { name: "worker-c", status: "completed", answer: "hi" } }, refs);
  fast.finish("run-3");
  assert.equal((state.get("allde.childChats.v1") || []).length, 1);
  await new Promise(r => setTimeout(r, 110));
  assert.equal(fast.entries.has("sa-3"), false);
  assert.equal((state.get("allde.childChats.v1") || []).length, 0);

  // 4. Stale entries persisted in workspaceState (>1 minute old) are purged immediately on startup
  state.set("allde.childChats.v1", [
    { id: "stale-1", name: "星河 01 · old", seq: 1, resource: "chat://local/old", updated: Date.now() - 120_000, status: "已完成" },
    { id: "fresh-1", name: "清岚 02 · fresh", seq: 2, resource: "chat://local/fresh", updated: Date.now() - 10, status: "已完成" }
  ]);
  const restored = create({ cleanupDelayMs: 80 });
  assert.equal(restored.entries.has("stale-1"), false, "stale entry must be purged on startup");
  assert.equal(restored.entries.has("fresh-1"), true, "fresh entry must survive within cleanup window");
  assert.deepEqual((state.get("allde.childChats.v1") || []).map(x => x.id), ["fresh-1"]);
  await new Promise(r => setTimeout(r, 120));
  assert.equal(restored.entries.has("fresh-1"), false, "restored fresh entry must clean up once remaining window elapses");
  assert.deepEqual(state.get("allde.childChats.v1") || [], []);
});

test("team collaboration subagents schedule 1-minute auto-cleanup on completion and sweep expired records", () => {
  const src = fs.readFileSync(new URL("../recovered/shared/automation-workbench.mjs", import.meta.url), "utf8");
  assert.match(src, /const SUB_CLEANUP_DELAY_MS=60_000/);
  assert.match(src, /subScheduleCleanup\(id,subId\)/);
  assert.match(src, /subSweepOrSchedule\(id,teamLoad\(id\)\)/);
  assert.match(src, /addTeamTombstone\(v,'subagents',String\(s\.id\)\)/);
});
