import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';

const hash = s => createHash('sha256').update(s).digest('hex');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const states = {running:'生成中',done:'已完成',error:'失败',cancelled:'已停止',interrupted:'已中断'};

// Only the remote workspace extension can start the packaged worker. Never expose a
// generic execution command, forward tool tokens or replay an interrupted request.
export function registerCloudTurns(v, context) {
  const worker = process.env.ALLDE_TURN_WORKER;
  if (process.env.ALLDE_CLOUD_SERVER !== '1' || !worker || !process.env.ALLDE_DATA_ROOT) return;
  const root = path.join(process.env.ALLDE_DATA_ROOT, 'cloud-turns');
  const project = () => hash(String(v.workspace.workspaceFolders?.[0]?.uri?.fsPath || ''));
  // Different nodes may have identical absolute workspace paths. Never reuse
  // credentials on the strength of a directory name alone.
  const secret = () => {
    const file=path.join(process.env.ALLDE_DATA_ROOT,'hosted-node.id');
    if (!fs.existsSync(file)) return undefined;
    const node=fs.readFileSync(file,'utf8').trim();
    if (!/^[a-f0-9-]{36}$/.test(node)) throw Error('托管节点标识无效');
    return 'allde.hosted.v1.' + hash(node+':'+project());
  };
  const load = async () => {
    const key=secret();
    return key ? JSON.parse(await context.secrets.get(key) || 'null') : null;
  };
  const input = (prompt, opts = {}) => v.window.showInputBox({prompt, ignoreFocusOut:true, ...opts});
  const active = id => {
    try { return Date.now() - fs.statSync(path.join(root,id+'.lease')).mtimeMs < 90000; } catch { return false; }
  };
  function read(id) {
    if (!/^[a-f0-9]{64}$/.test(id)) return;
    const file = path.join(root, id+'.json');
    if (!fs.existsSync(file)) return;
    const row = JSON.parse(fs.readFileSync(file,'utf8'));
    if (row.project !== project() || row.id !== id) return;
    if (row.state === 'running' && !active(id)) row.state='interrupted';
    return row;
  }
  function listTurns(session) {
    if (!fs.existsSync(root)) return [];
    return fs.readdirSync(root).filter(name => /^[a-f0-9]{64}\.json$/.test(name))
      .map(name => read(name.slice(0,-5))).filter(row => row && (!session || row.session===session))
      .sort((a,b)=>b.started-a.started);
  }
  async function records() {
    const rows=listTurns();
    if (!rows.length) return '当前项目暂无托管记录';
    const pick = await v.window.showQuickPick(rows.map(row=>({label: String(row.prompt).replace(/\s+/g,' ').slice(0,90),description:states[row.state]+' · '+new Date(row.started).toLocaleString(), id:row.id})), {title:'云端对话 · 选择记录'});
    if (!pick) return;
    const row = read(pick.id);
    if (!row) return;
    if (row.state==='running') {
      const action=await v.window.showQuickPick(['查看','停止生成'],{title:'任务仍在服务器运行'});
      if (!action) return;
      if (action==='停止生成') {
        fs.writeFileSync(path.join(root,row.id+'.cancel'),'',{mode:0o600});
        return '已请求停止，请刷新记录确认';
      }
    }
    const content=[states[row.state],row.model,row.prompt,row.answer || row.error || '尚未返回结果'].join('\n\n');
    await v.window.showTextDocument(await v.workspace.openTextDocument({language:'plaintext',content}),{preview:false});
    return states[row.state];
  }
  async function configure() {
    if (!v.workspace.workspaceFolders?.length) throw Error('请先打开要托管的云端项目');
    try {
      fs.writeFileSync(path.join(process.env.ALLDE_DATA_ROOT,'hosted-node.id'),randomUUID(),{mode:0o600,flag:'wx'});
    } catch (error) { if (error.code!=='EEXIST') throw error; }
    const slot=secret();
    if (!slot) throw Error('托管节点未就绪');
    const current=await load();
    if (current) {
      const choice=await v.window.showQuickPick(['更改模型','关闭托管'],{title:'本项目已启用 · '+current.model});
      if (!choice) return;
      if (choice==='关闭托管') { await context.secrets.delete(slot); return '后续消息使用原生对话；已接收的任务仍可在记录中停止。'; }
    }
    const raw=await input('兼容 OpenAI 的 HTTPS 地址（含 /v1）',{value:current?.base || ''});
    if (!raw) return;
    const u = new URL(raw);
    if (u.protocol!=='https:' || u.username || u.password || u.hash || u.search) throw Error('请填写不带凭据的 HTTPS 接口根地址');
    const base=u.href.replace(/\/+$/,'');
    const model=(await input('托管模型 ID',{value:current?.model || ''}))?.trim();
    if (!model) return;
    const key=(await input('该模型的独立 API Key',{password:true}))?.trim();
    if (!key) return;
    const accepted=await v.window.showWarningMessage('在当前云项目中启用普通对话托管？',{modal:true,detail:`纯文字消息和文字历史将发送至 ${u.host} 的 ${model}，不走当前选择的 Agent、工具或人设。密钥保存在 SecretStorage，托管进程在服务器内存中使用它；问题与答复保存在服务器。关闭对话仅断开显示，停止请使用“记录与停止”。`},'启用');
    if (accepted!=='启用') return;
    if (!v.workspace.isTrusted || slot!==secret()) throw Error('项目发生变化，请重新配置');
    await context.secrets.store(slot,JSON.stringify({base,model,key}));
    return '已启用 · '+model;
  }
  context.subscriptions.push(v.commands.registerCommand('allde.cloud.manageHostedTurn', async action=>{
    if (!v.workspace.isTrusted) throw Error('工作区未受信任');
    if (action==='jobs') return records();
    if (action==='chat') return configure();
  }));
  return async (request, chat, stream, token) => {
    if (!v.workspace.isTrusted || !v.workspace.workspaceFolders?.length || !request?.id || !request.sessionResource || !request.prompt?.trim() || request.command || /^\s*\//.test(request.prompt) || request.references?.length || request.toolReferences?.length) return;
    const session=hash(String(request.sessionResource));
    // Explicit reattachment is read-only and works even after hosting has been
    // switched off. Never send the retrieval instruction back to a provider.
    if (request.prompt.trim()==='取回云端答复') {
      const last=listTurns(session)[0];
      if (!last) return {errorDetails:{message:'当前对话暂无托管记录，请在云端托管页查看本项目记录。'}};
      return follow(last.id,last.model,stream,token);
    }
    const slot=secret();
    if (!slot) return;
    const config=await load();
    if (!config) return;
    if (token.isCancellationRequested) return {metadata:{allde:true,cancelled:true}};
    if (!v.workspace.isTrusted || slot!==secret()) return {errorDetails:{message:'工作区已更改，托管请求未发送'}};
    const scope=project();
    const id=hash(JSON.stringify([scope,session,request.id]));
    const messages=[];
    // Rejoin the previous hosted response if the workbench went away before it
    // could save the answer. Match by original request id, never by prompt text.
    let lastRequest;
    function appendDetached() {
      if (!lastRequest) return;
      const prior=read(hash(JSON.stringify([scope,session,lastRequest])));
      if (prior?.state==='done' && prior.session===session && prior.answer) {
        messages.push({role:'assistant',content:prior.answer});
      }
      lastRequest=undefined;
    }
    for (const part of chat?.history || []) {
      if (typeof part.prompt==='string') {
        appendDetached();
        messages.push({role:'user',content:part.prompt});
        lastRequest=part.id || part.requestId;
      }
      else if (Array.isArray(part.response)) {
        const content=part.response.filter(x=>typeof v.ChatResponseMarkdownPart==='function' ? x instanceof v.ChatResponseMarkdownPart : typeof x?.value?.value==='string')
          .map(x=>typeof x.value==='string'?x.value:x.value?.value).filter(x=>typeof x==='string').join('');
        if (content) { messages.push({role:'assistant',content}); lastRequest=undefined; }
      }
    }
    appendDetached();
    messages.push({role:'user',content:request.prompt});
    fs.mkdirSync(root,{recursive:true,mode:0o700});
    if (!read(id) && !active(id)) {
      const payload=JSON.stringify({config,id,session,project:scope,messages});
      if (Buffer.byteLength(payload)>8*1024*1024) throw Error('对话超过托管上限，未派发');
      // Pass secrets through a one-use pipe, never argv, environment or a queue file.
      await new Promise((resolve,reject)=>{
        const env={ALLDE_DATA_ROOT:process.env.ALLDE_DATA_ROOT,ELECTRON_RUN_AS_NODE:'1'};
        for (const k of ['PATH','SystemRoot','TEMP','TMP','LANG','NODE_EXTRA_CA_CERTS']) if (process.env[k]) env[k]=process.env[k];
        const child=spawn(process.execPath,[worker],{cwd:root,detached:true,windowsHide:true,stdio:['pipe','ignore','ignore'],env});
        child.once('error',reject);
        child.stdin.on('error',reject);
        child.stdin.end(payload,resolve);
        child.unref();
      });
    }
    return follow(id,config.model,stream,token);
  };

  async function follow(id,model,stream,token) {
    const deadline=Date.now()+15000;
    let accepted=false;
    for (;;) {
      const row=read(id);
      if (row?.state==='done') {
        const md=new v.MarkdownString(row.answer);
        md.isTrusted=false;
        stream.markdown(md);
        return {metadata:{allde:true,hostedTurn:id}};
      }
      if (row && row.state!=='running') return {errorDetails:{message:row.error || states[row.state] || '托管异常'}};
      if (row && !accepted) {
        accepted=true;
        stream.progress('云端已接收 · '+model+' · 重连后发送「取回云端答复」即可查看');
      }
      if (!row && Date.now()>deadline) return {errorDetails:{message:'未取得托管回执，请检查记录，勿重复提交。'}};
      if (token.isCancellationRequested) return {metadata:{allde:true,hostedTurn:id,detached:true}};
      await sleep(accepted?800:120);
    }
  };
}
