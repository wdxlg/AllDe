import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import {readArenaGatewayStats, sanitizeArenaOverviewForUi} from "../recovered/shared/provider-insights.mjs";
import {OC_INSIGHTS_JS} from "../recovered/shared/provider-insights-ui.mjs";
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
  const g=await readArenaGatewayStats(root), today=g.reports[1], r=today.summary;
  assert.equal(g.totalRequests,5); assert.equal(g.totalTokens,160); assert.equal(g.totalErrors,2);
  assert.equal(g.reports[7].summary.requests,4); assert.equal(r.requests,3); assert.equal(r.retries,2);
  assert.equal(r.p50,100); assert.equal(r.p95,300); assert.equal(r.elapsed,1000);
  assert.equal(r.priced,1);assert.equal(r.missingUsage,2);assert.equal(r.write,10);assert.equal(g.skipped,3);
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

test("concurrent names stay distinct, live messages address a session, follow-ups retain the original duty route",async()=>{
  const sent=[],calls=[];
  const runtime={request:async(method,data)=>{sent.push({method,data});return {delivered:true}},
    runAgent:async params=>{calls.push(params);return {answer:"follow-up",status:"completed"}}};
  const chats=new SubagentChats({commands:{registerCommand(){}},CancellationTokenSource:class{token={};dispose(){}}},runtime,{subscriptions:[]});
  for(const id of ["one","two"])chats.trace(id,{workspaceRoot:os.tmpdir(),model:"other",subagentModel:{model:"seat",dutyModel:true,apiKey:"hidden"}},{type:"subagent_start",data:{name:"check",session:id,route:"fixed",model:"seat",prompt:"task",dutyName:"seat"}});
  const list=chats.list(); assert.notEqual(list[0].name,list[1].name); assert.ok(!JSON.stringify(list).includes("hidden"));
  const a=chats.entries.get("one");
  await chats.send(a,"live");
  assert.equal(sent[0].method,"agent/subagentMessage");assert.equal(sent[0].data.session,"one");
  chats.trace("one",{},{type:"subagent_end",data:{name:"check",answer:"done",status:"completed"}});
  chats.finish("one");await chats.send(a,"continue");
  assert.equal(calls[0].model,"seat");assert.equal(calls[0].history.at(-1).content,"done");
  assert.equal(calls[0].dutyModel,true);assert.deepEqual(calls[0].allowedTools,[]);
  assert.equal(a.log.at(-1).content,"follow-up");assert.equal(chats.entries.get("two").running,true);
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
  scope.ocSubagentDetachRoot(root);
  assert.equal(send("unique","ignore").delivered,false);
});
