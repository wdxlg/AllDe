const names = ["星河","清岚","林溪","云帆","青禾","白露","南星","墨竹","听雨","远山","望舒","长风"];


// Only the native chat service stores the conversation. Keep session links
// workspace-local and never put model credentials in the picker or the index.
const INDEX = "allde.childChats.v1";
const LIMIT = 80;
const CLEANUP_DELAY_MS = 60_000;
const statusOf = s => ({completed:"已完成",aborted:"已停止",cancelled:"已停止"})[s] || "失败";
const short = value => String(value || "").replace(/\s+/g," ").trim().slice(0,180);
function refOf(ref) {
  return ref?.id && ref.vendor ? {vendor:String(ref.vendor),id:String(ref.id)} : undefined;
}

export class SubagentChats {
  entries = new Map();
  serial = 0;
  constructor(vscode, runtime, context, opts = {}) {
    this.vscode = vscode;
    this.runtime = runtime;
    this.state = context.workspaceState;
    this.cleanupDelayMs = Number.isFinite(Number(opts.cleanupDelayMs)) && Number(opts.cleanupDelayMs) >= 0
      ? Number(opts.cleanupDelayMs) : CLEANUP_DELAY_MS;
    const now = Date.now();
    let purged = false;
    for (const saved of this.state?.get(INDEX,[]) || []) {
      if (!saved.id || !saved.resource) continue;
      this.serial = Math.max(this.serial,saved.seq||0);
      const updated = Number(saved.updated) || 0;
      const age = updated > 0 ? now - updated : Infinity;
      if (age >= this.cleanupDelayMs) {
        purged = true;
        continue;
      }
      const entry = {...saved,running:false,turns:[],restored:true};
      this.entries.set(saved.id,entry);
      this.scheduleCleanup(entry, this.cleanupDelayMs - age);
    }
    if (purged) this.remember();
    context.subscriptions.push(
      vscode.commands.registerCommand("allde.subagents.list", () => this.list()),
      vscode.commands.registerCommand("allde.subagents.open", id => this.open(id)),
      {dispose:()=>{
        this.disposed=true;
        for (const a of this.entries.values()) {
          clearTimeout(a.timer);
          clearTimeout(a.cleanupTimer);
        }
        this.entries.clear();
      }}
    );
  }
  cancelCleanup(a){
    if(!a)return;
    if(a.cleanupTimer){clearTimeout(a.cleanupTimer);a.cleanupTimer=null;}
    a.cleanupAt=0;
  }
  scheduleCleanup(a, delay = this.cleanupDelayMs){
    if(!a || this.disposed)return;
    this.cancelCleanup(a);
    if(a.running || a.replying || a.opening)return;
    const ms=Math.max(0, Number.isFinite(delay) ? delay : this.cleanupDelayMs);
    a.cleanupAt=Date.now()+ms;
    a.cleanupTimer=setTimeout(()=>{
      a.cleanupTimer=null;
      this.evict(a.id);
    },ms);
    a.cleanupTimer.unref?.();
  }
  evict(id){
    const a=this.entries.get(id);
    if(!a || a.running || a.replying || a.opening)return false;
    this.cancelCleanup(a);
    if(a.timer){clearTimeout(a.timer);a.timer=null;}
    this.entries.delete(id);
    if(a.resource)this.remember();
    return true;
  }
  sweepExpired(){
    const now=Date.now();
    for(const a of [...this.entries.values()]){
      if(!a.running && !a.replying && !a.opening && a.cleanupAt && now>=a.cleanupAt){
        this.evict(a.id);
      }
    }
  }
  remember(){
    const links=[...this.entries.values()].filter(a=>a.resource).sort((a,b)=>a.updated-b.updated).slice(-LIMIT)
      .map(({id,name,seq,resource,team,model,duty,updated,status,running})=>({
        id,name,seq,resource,team,model,duty,updated,status:running?"已停止":status
      }));
    this.state?.update(INDEX,links)?.then?.(undefined,()=>{});
  }
  list() {
    this.sweepExpired();
    const all = new Map([...this.entries].filter(([,a])=>!a.team));
    try {
      for (const t of globalThis.__ocTeamChats?.list() || []) all.set(t.id,{...t,team:true});
    } catch { /* The collaboration controller may not have loaded yet. */ }
    return [...all.values()].sort((a,b)=>Number(!!b.running)-Number(!!a.running)||(b.updated||0)-(a.updated||0))
      .map(a=>({id:a.id,name:a.name,status:a.status,running:!!a.running,task:short(a.task)||"继续之前的对话",
        model:a.model,tool:a.tool,source:a.team?"协作":a.duty?"值守":"对话"}));
  }
  forResource(resource){
    if (resource) for (const a of this.entries.values()) if(a.resource===resource)return a;
  }
  find(runId,key){
    if(runId && key) for(const a of this.entries.values()) if(a.runId===runId && a.key===key)return a;
  }
  trace(runId,params,{type,data:d},refs={}){
    if(!d || !runId)return;
    const key=type==="subagent_message"?d.to:d.name;
    let a=d.session ? this.entries.get(d.session) : this.find(runId,key);
    if(a && a.runId!==runId)return;
    if(type==="subagent_start" && d.session){
      if(!a){
        const parent=this.find(runId,d.parent);
        const chosen=d.route==="fixed" ? refs.fixed : d.route && typeof d.route==="object"
          ? {vendor:d.route.provider,id:d.route.model} : parent?.ref || refs.parent;
        const seq=++this.serial;
        const inherited=d.fork?(parent ? [...parent.inherited,...parent.turns.flatMap(t=>[
          {role:"user",content:t.prompt},{role:"assistant",content:t.answer}
        ])] : params.history || []):[];
        a={id:d.session,runId,key,seq,name:names[(seq-1)%names.length]+" "+String(seq).padStart(2,"0")+" · "+key,
          ref:d.dutyName?{vendor:"allde",id:"oc-duty:"+d.dutyName}:refOf(chosen),
          duty:d.dutyName,model:d.model||d.dutyName||params.model,root:params.workspaceRoot,
          inherited:inherited.filter(h=>h.content && ["user","assistant"].includes(h.role)).map(({role,content})=>({role,content})),
          turns:[],revision:0};
        this.entries.set(a.id,a);
      }
      this.cancelCleanup(a);
      d.displayName=a.name;
      if(d.turn && a.turn===d.turn)return;
      a.turn=d.turn||a.turns.length+1;
      a.task=short((a.turn>1?d.prompt:d.description)||d.prompt||d.description);
      a.running=true;a.status="运行中";a.tool="";a.error="";a.draft="";
      a.current={key:a.id+"#"+a.turn,prompt:String(d.prompt||d.description||a.name),answer:"正在执行任务…"};
      if(!a.replying)a.turns.push(a.current);
    } else if(!a)return;
    else if(type==="subagent_message" && !d.started){
      if(d.from!=="用户" && a.current)a.current.prompt+="\n"+d.from+" · "+d.message;
      a.task=short(d.message);
    } else if(type==="subagent_delta")a.draft+=d.content||"";
    else if(type==="subagent_tool" || type==="subagent_tool_delta")a.tool=d.tool;
    else if(type==="subagent_end"){
      a.running=false;a.tool="";a.status=statusOf(d.status);a.error=d.error||"";
      a.answer=d.answer||a.draft||a.error||a.status;a.revision++;
      if(a.current && !a.replying)a.current.answer=a.answer;
      a.draft="";
    } else return;
    a.updated=Date.now();
    if(a.running && !a.replying && a.current)a.current.answer=a.draft || (a.tool?"正在调用 "+a.tool+"…":"正在执行任务…");
    if(type==="subagent_end")this.scheduleCleanup(a);
    this.notify(a);
  }
  finish(runId){
    for(const a of this.entries.values())if(a.runId===runId){
      a.runId=null;
      if(a.running){
        a.running=false;a.tool="";a.status="已停止";a.revision++;
        a.answer=a.draft||"任务已停止";
        a.updated=Date.now();
        if(a.current && !a.replying)a.current.answer=a.answer;
        this.scheduleCleanup(a);
      } else if(!a.cleanupTimer){
        this.scheduleCleanup(a);
      }
      this.notify(a);
      if(a.resource)this.remember();
    }
    const idle=[...this.entries.values()].filter(a=>!a.team&&!a.runId&&!a.running&&!a.replying&&!a.opening)
      .sort((a,b)=>a.updated-b.updated);
    for(const a of idle.slice(0,-LIMIT)){this.cancelCleanup(a);clearTimeout(a.timer);this.entries.delete(a.id);}
  }
  notify(a){
    if(!a.resource||a.timer||a.replying||this.disposed)return;
    a.timer=setTimeout(async()=>{
      a.timer=null;
      if(!a.replying && !this.disposed)try{
        if(a.team){
          const snap=globalThis.__ocTeamChats?.read(a.id);
          if(!snap || !a.current){
            if(!snap && !a.replying && !a.opening)this.evict(a.id);
            return;
          }
          const wasRunning=a.running;
          a.running=["运行中","排队中"].includes(snap.status);
          const last=snap.log.at(-1);
          a.current.answer=snap.draft||(!a.running && last?.role==="assistant" && last.content)||snap.status;
          if(wasRunning && !a.running){a.updated=Date.now();this.scheduleCleanup(a);}
        }
        if(a.turns.some(t=>!t.native && t.answer!==t.synced))await this.sync(a,false);
        if(a.team && a.running)this.notify(a);
      }catch(e){
        this.runtime.output?.appendLine("[subagent] "+e.message);
      }
    },a.team?500:160);
  }
  sync(a,open){
    const send=async()=>{
      const turns=a.turns.filter(t=>!t.native && (!t.synced||t.answer!==t.synced));
      const payload=turns.map(({key,prompt,answer})=>({key,prompt,answer}));
      const resource=await this.vscode.commands.executeCommand("allde.chat.subagentSession",{
        open,resource:a.resource,name:a.name,team:!!a.team,root:a.root,ref:a.ref,model:a.model,turns:payload
      });
      if(!resource){
        if(open){
          if(!a.runId){this.cancelCleanup(a);this.entries.delete(a.id);this.remember();}
          throw Error("对话记录已删除或无法恢复。");
        }
        return;
      }
      a.resource=resource;
      for(let i=0;i<turns.length;i++)turns[i].synced=payload[i].answer;
      if(open){
        this.remember();
        if(a.team && a.running || a.turns.some(t=>!t.native&&t.answer!==t.synced))this.notify(a);
      }
      return resource;
    };
    return a.queue=(a.queue||Promise.resolve()).then(send,send);
  }
  async open(id){
    this.sweepExpired();
    let a=this.entries.get(id);
    if(String(id).startsWith("team:")){
      const t=this.list().find(t=>t.id===id);
      const snap=globalThis.__ocTeamChats?.read(id);
      if(!t || !snap) return this.vscode.window.showInformationMessage("团队已切换或该子代理已删除。");
      if(!a){
        a={...t,team:true,turns:[],updated:Date.now()};
        this.entries.set(id,a);
      }
      if(!a.resource && !a.opening){
        let pending=[];
        for(const row of snap.log){
          if(row.role==="user")pending.push(row.content);
          else {
            a.turns.push({key:id+"#"+a.turns.length,prompt:pending.join("\n")||t.task,answer:row.content||"（没有输出）"});
            pending=[];
          }
        }
        if(pending.length || !a.turns.length){
          a.current={key:id+"#live",prompt:pending.join("\n")||t.task||t.name,answer:snap.draft||t.status};
          a.turns.push(a.current);
        }
      }
    }
    if(!a)return this.vscode.window.showInformationMessage("该子代理已移出最近列表。");
    if(a.opening)return a.opening;
    this.cancelCleanup(a);
    a.opening=this.sync(a,true).catch(e=>{
      void this.vscode.window.showErrorMessage("无法打开子代理对话 · "+e.message);
    }).finally(()=>{
      a.opening=null;
      if(!a.running && !a.replying && this.entries.get(a.id)===a){
        a.updated=Date.now();
        this.scheduleCleanup(a);
      }
    });
    return a.opening;
  }
  // Once detached, the very same handler as normal Chat owns tools, approvals,
  // context compaction, image attachments, cancellation and usage accounting.
  async follow(a,request,token,runNative){
    this.cancelCleanup(a);
    a.running=true;a.status="回复中";a.task=short(request.prompt);a.updated=Date.now();
    a.model=request.model?.name || a.model;
    try{
      const result=await runNative();
      a.status=token.isCancellationRequested?"已停止":result?.errorDetails||result?.metadata?.error?"失败":"已完成";
      return result;
    }catch(e){a.status=token.isCancellationRequested?"已停止":"失败";throw e;}
    finally{a.running=false;a.updated=Date.now();this.remember();this.scheduleCleanup(a);}
  }
  async replyLive(a,request,stream,token){ // image-md-20261213: 远程图片链接下载到本地再显示
    const ocImg=globalThis.__ocLocalizeRemoteImages?.(stream);
    if(!ocImg)return this.replyLiveRaw(a,request,stream,token);
    try{return await this.replyLiveRaw(a,request,ocImg.stream,token);}finally{try{await ocImg.drain();}catch{}}
  }
  async replyLiveRaw(a,request,stream,token){
    const text=String(request.prompt||"").trim();
    const error=message=>({errorDetails:{message}});
    if(!text||text.length>32000 || request.references?.length)return error("当前任务只接收 1 到 32000 字的文字消息。");
    if(a.replying)return error("上一条消息还在等待回复。");
    if(token.isCancellationRequested)return {};
    const runId=a.runId,rev=a.revision;
    const team=a.team && globalThis.__ocTeamChats;
    this.cancelCleanup(a);
    a.replying=true;
    const before=a.running?(a.draft||a.current?.synced||""):"";
    const pending=a.running && a.current;
    let delivered=false;
    if(pending)pending.native=true;
    try{
      let prior=0;
      if(a.team){
        const snap=team?.read(a.id);
        if(!snap)return error("团队已切换或子代理已删除。");
        prior=snap.log.length;
        await team.send(a.id,text);
        delivered=true;
      }else{
        const ack=await this.runtime.request("agent/subagentMessage",{runId,session:a.id,text},10000);
        if(!ack?.delivered)return error("主任务刚刚结束，请重新发送以继续原生对话。");
        delivered=true;
      }
      stream.progress?.("已送达 "+a.name+"，正在等待回复");
      let sent="",lastTool="";
      for(;;){
        if(this.disposed || token.isCancellationRequested){
          if(!a.team && delivered && a.runId===runId && a.running && a.revision===rev)
            await this.runtime.request("agent/subagentCancel",{runId,session:a.id},5000).catch(()=>{});
          return {};
        }
        let next,done;
        if(a.team){
          const snap=team.read(a.id);
          if(!snap)return error("团队已切换或子代理已删除。");
          if(snap.status==="失败")return error("协作子代理执行失败。");
          done=snap.status==="已完成" && snap.log.length>prior;
          next=done?snap.log.at(-1)?.content:snap.draft;
        }else{
          done=a.revision!==rev || !a.runId;
          if(a.tool && lastTool!==a.tool)stream.progress?.("正在调用 "+(lastTool=a.tool));
          if(done && a.error)return error(a.error);
          next=done?a.answer:a.draft;
        }
        next=String(next||"");
        if(before && next.startsWith(before))next=next.slice(before.length);
        if(next.startsWith(sent) && next.length>sent.length){stream.markdown(next.slice(sent.length));sent=next;}
        if(done){
          if(next && !next.startsWith(sent))stream.markdown("\n\n"+next);
          if(!sent&&!next)stream.markdown("任务已结束。");
          return {metadata:{allde:true,alldeChild:a.id}};
        }
        await new Promise(resolve=>setTimeout(resolve,a.team?300:80));
      }
    }catch(e){return error(e.message||String(e));}
    finally{
      a.replying=false;
      if(pending && !delivered){
        pending.native=false;
        pending.answer=a.running?a.draft||pending.answer:a.answer||pending.answer;
        this.notify(a);
      }
      if(!a.running && !a.opening && this.entries.get(a.id)===a){
        a.updated=Date.now();
        this.scheduleCleanup(a);
      }
    }
  }
}
