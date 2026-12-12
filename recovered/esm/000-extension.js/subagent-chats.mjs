// Session-scoped. Only presentation fields cross the workbench/webview boundary.
const CONNECTION = "protocol baseUrl model providerKey dutyModel apiKey codexAuth firstTokenTimeoutMs idleTimeoutMs totalTimeoutMs requestTimeoutMs retries deepSeek imageInput thinking reasoningEffort serviceTier extraBody extraHeaders extraQuery contextWindow maxOutputTokens".split(" ");
const names = ["星河","清岚","林溪","云帆","青禾","白露","南星","墨竹","听雨","远山","望舒","长风"];

export class SubagentChats {
  entries = new Map();
  serial = 0;
  teamPanels = new Map();
  constructor(vscode, runtime, context) {
    this.vscode = vscode;
    this.runtime = runtime;
    context.subscriptions.push(
      vscode.commands.registerCommand("allde.subagents.list", () => this.list()),
      vscode.commands.registerCommand("allde.subagents.open", id => this.open(id)),
      { dispose: () => {
        for (const a of this.entries.values()) { clearTimeout(a.timer); a.cancel?.cancel(); a.panel?.dispose(); }
        for (const a of this.teamPanels.values()) a.panel?.dispose();
        this.entries.clear();
      } }
    );
  }
  list() {
    let team = [];
    try { team = globalThis.__ocTeamChats?.list() || []; } catch { /* Team storage unavailable */ }
    return [...this.entries.values()].reverse().concat(team).sort((a,b) => Number(b.running)-Number(a.running))
      .map(({id,name,status,task,tool,model}) => ({id,name,status,task,tool,model}));
  }
  find(runId, key) {
    for (const a of this.entries.values()) if (a.runId === runId && a.key === key) return a;
  }
  trace(runId, params, {type,data:d}) {
    if (!d) return;
    let a = this.find(runId, type === "subagent_message" ? d.to : d.name);
    if (type === "subagent_start" && d.session) {
      if (!a) {
        const parent = this.find(runId,d.parent);
        const route = d.route === "fixed" ? params.subagentModel : d.route && typeof d.route === "object"
          ? params.subagentModelChoices?.find(c => c.provider === d.route.provider && c.model === d.route.model)?.runtime
          : parent ? parent.route : params;
        const seq = this.serial++;
        a = {
          id:d.session, runId, key:d.name, name:names[seq % names.length] + " " + String(seq+1).padStart(2,"0") + " · " + d.name,
          task:d.description || String(d.prompt || "").slice(0,100), model:d.model, duty:d.dutyName,
          route:route && Object.fromEntries(CONNECTION.map(k => [k, route[k]])), workspaceRoot:params.workspaceRoot,
          inherited:d.fork ? (parent ? [...parent.inherited, ...parent.log] : params.history || []).slice(-32).map(({role,content}) => ({role,content})) : [],
          log:[], draft:"", tool:""
        };
        this.entries.set(a.id,a);
      }
      d.displayName = a.name;
      if (d.turn > 1 && d.prompt) a.task=String(d.prompt).slice(0,100);
      a.running = true; a.status = "运行中"; a.draft = ""; a.tool = ""; a.error = "";
      a.log.push({ role:"user", content:String(d.prompt || d.description || "") });
    } else if (!a) return;
    else if (type === "subagent_message" && !d.started) {
      a.log.push({role:"user", content:(d.from === "用户" ? "" : d.from + " · ") + d.message});
    } else if (type === "subagent_delta") a.draft += d.content || "";
    else if (type === "subagent_tool" || type === "subagent_tool_delta") a.tool = d.tool;
    else if (type === "subagent_end") {
      a.running = false; a.tool = "";
      a.status = ({completed:"已完成",aborted:"已停止"})[d.status] || "失败";
      if (d.answer || a.draft) a.log.push({ role:"assistant",content:d.answer || a.draft });
      a.draft = ""; a.error = d.error || "";
    } else return;
    this.notify(a);
  }
  finish(id) {
    for (const a of this.entries.values()) if (a.runId === id) {
      a.runId = null;
      if (a.running) { a.running = false; a.tool = ""; a.status = "已停止"; }
      this.notify(a);
    }
    const idle = [...this.entries.values()].filter(a => !a.runId && !a.panel && !a.busy);
    for (const a of idle.slice(0,-80)) this.entries.delete(a.id);
  }
  notify(a) {
    if (!a.panel || a.timer) return;
    a.timer = setTimeout(() => {
      a.timer = null;
      a.panel?.webview.postMessage({ status:a.status, task:a.task, model:a.model, tool:a.tool, log:a.log, draft:a.draft,
        error:a.error, busy:a.busy, live:!!(a.runId || a.team), cancellable:!!a.cancel });
    },90);
  }
  async send(a, text) {
    if (a.busy || !text || text.length > 32000) return;
    a.busy = true; a.error = ""; this.notify(a);
    let lease;
    try {
      if (a.team) {
        await a.team.send(a.id,text);
        a.refresh();
        return;
      }
      if (a.runId) {
        const result = await this.runtime.request("agent/subagentMessage",{runId:a.runId,session:a.id,text},10000);
        if (!result.delivered) throw new Error("主任务已结束，请重新发送以继续对话。");
        return;
      }
      if (!a.route?.model) throw new Error("原模型不可用，无法继续对话。");
      const history = [...a.inherited, ...a.log].slice(-64);
      a.log.push({role:"user",content:text});
      a.running = true; a.status = "回复中"; a.draft = "";
      a.cancel = new this.vscode.CancellationTokenSource();
      if (a.duty) lease = globalThis.__ocDuty?.beginUse?.(a.duty,{kind:"subagent",label:a.name + " · " + text.slice(0,60)});
      const result = await this.runtime.runAgent({
        ...a.route, workspaceRoot:a.workspaceRoot, history, prompt:text, subagents:false, allowedTools:[],
        modeInstructions:"你是子代理 " + a.key + "。延续此前任务的对话，当前仅回答用户，不执行工具。"
      }, item => {
        if (item.type === "model_delta") { a.draft += item.data?.content || ""; this.notify(a); }
      }, undefined, { cancellationToken:a.cancel.token });
      const answer = result.answer || a.draft;
      if (answer) a.log.push({role:"assistant",content:answer});
      a.draft = "";
      a.status = result.status === "completed" ? "已完成" : "已停止";
      if (!answer) a.error = "未收到回复，请检查原模型或值守连接。";
    } catch (e) {
      a.error = a.cancel?.token.isCancellationRequested ? "已停止回复" : String(e.message || e);
      if (a.cancel) a.status = "已停止";
    } finally {
      if (a.cancel) { a.running = false; a.cancel.dispose(); a.cancel = null; }
      lease?.dispose?.(); a.busy = false; this.notify(a);
    }
  }
  open(id) {
    let a = this.entries.get(id) || this.teamPanels.get(id);
    if (!a && String(id).startsWith("team:")) {
      const team = globalThis.__ocTeamChats;
      const entry = team?.list().find(x=>x.id===id);
      if (entry) {
        a = {...entry,team,log:[]};
        this.teamPanels.set(id,a);
        a.refresh = () => {
          try {
            const snapshot=team.read(id);
            if (!snapshot) { a.panel?.dispose(); return; }
            Object.assign(a,snapshot);
            this.notify(a);
          } catch { a.panel?.dispose(); }
        };
      }
    }
    if (!a) return this.vscode.window.showInformationMessage("该子代理会话已结束。");
    if (a.panel) return a.panel.reveal();
    const panel = a.panel = this.vscode.window.createWebviewPanel("allde.subagent",a.name,this.vscode.ViewColumn.Beside,
      {enableScripts:true,localResourceRoots:[],retainContextWhenHidden:true});
    const poll=a.team ? setInterval(()=>{ if(panel.visible) a.refresh(); },1000) : null;
    panel.onDidDispose(() => { clearInterval(poll); clearTimeout(a.timer); a.timer=null; this.teamPanels.delete(id); a.panel = null; });
    a.refresh?.();
    panel.webview.onDidReceiveMessage(m => {
      if (m.type === "send" && typeof m.text === "string") void this.send(a,m.text.trim());
      if (m.type === "stop") a.cancel?.cancel();
      if (m.type === "ready") this.notify(a);
    });
    panel.webview.html = chatPage(require("node:crypto").randomBytes(16).toString("hex"));
  }
}

function chatPage(nonce) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">
body{box-sizing:border-box;margin:auto;padding:16px;max-width:860px;height:100vh;display:flex;flex-direction:column;gap:12px}
header,footer{display:flex;gap:10px;align-items:center;flex-wrap:wrap}strong{color:var(--vscode-textLink-foreground)}small{color:var(--vscode-descriptionForeground)}
#task{width:100%;overflow-wrap:anywhere;max-height:5em;overflow:auto}
main{flex:1;overflow:auto;border-block:1px solid var(--vscode-widget-border,#80808044)}
article{white-space:pre-wrap;line-height:1.65;overflow-wrap:anywhere;padding:12px;margin:10px 0;border-radius:8px}
.user{margin-left:10%;background:var(--vscode-textBlockQuote-background,#80808022)}.error{color:var(--vscode-errorForeground)}
textarea{box-sizing:border-box;resize:vertical;width:100%;min-height:62px;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-widget-border,#80808055);padding:10px;font:inherit;border-radius:5px}
button{padding:6px 14px;border:none;border-radius:4px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);cursor:pointer;margin-left:auto}
</style></head><body><header><strong></strong><small></small><div id="task"></div></header>
<main></main><textarea maxlength="32000" aria-label="发送给子代理" placeholder="向子代理提问，Shift + Enter 换行"></textarea>
<footer><small></small><button>发送</button></footer>
<script nonce="${nonce}">
const api=acquireVsCodeApi(),$=s=>document.querySelector(s),box=$("main"),input=$("textarea"),btn=$("button");
let stop=false;
window.addEventListener("message",({data:d})=>{
  $("strong").textContent=d.status;$("header small").textContent=[d.model,d.tool].filter(Boolean).join(" · ");
  $("#task").textContent=d.task;$("footer small").textContent=d.live?"消息将送达当前任务":"沿用原模型和对话记录 · 仅对话";
  const bottom=box.scrollHeight-box.scrollTop-box.clientHeight<48;
  box.replaceChildren();
  function add(role,text){const e=document.createElement("article");e.className=role;e.textContent=text;box.append(e)}
  for(const m of d.log)add(m.role,m.content);
  if(d.draft)add("assistant",d.draft);if(d.error)add("error",d.error);
  if(bottom)box.scrollTop=box.scrollHeight;
  stop=d.cancellable;btn.disabled=!!d.busy&&!stop;btn.textContent=stop?"停止":"发送";
});
btn.onclick=()=>{if(stop)return api.postMessage({type:"stop"});const text=input.value.trim();if(!text)return;
  btn.disabled=true;api.postMessage({type:"send",text});input.value="";input.focus()};
input.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!stop)btn.click()}};
api.postMessage({type:"ready"});input.focus();
</script></body></html>`;
}
