import * as vscode from 'vscode';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { promises as fs } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const actions = new Set(['mailboxes','mail_search','mail_read','mail_wait','mail_attachment','verification_status','verification_wait']);
export const isInboxAction = action => actions.has(action);
// Store only opaque references, never inbox text, provider ids or authentication data.
const handles = new Map();
function remember(scope, kind, parent, value) {
  if (!value || typeof value !== 'string') throw Error('后台缺少有效引用');
  for (const [k,v] of handles) if (v.until <= Date.now()) handles.delete(k);
  while (handles.size >= 2048) handles.delete(handles.keys().next().value);
  const key = kind + '-' + randomUUID();
  handles.set(key,{scope,kind,parent,value,until:Date.now()+900000});
  return key;
}
function restore(scope, kind, parent, key) {
  const h=handles.get(key);
  if(!h || h.scope!==scope || h.kind!==kind || h.parent!==parent || h.until<=Date.now())throw Error('引用已失效或不属于本对话、邮箱和邮件，请重新查询');
  return h.value;
}
function check(signal) {
  signal.throwIfAborted();
  if(!vscode.workspace.isTrusted || vscode.env.remoteName)throw Error('需要受信任的本机工作区');
}
function timestamp(raw) {
  if(raw==null)return undefined;
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,7})?)?(?:Z|[+-]\d\d:\d\d)$/i.test(raw)||!Number.isFinite(Date.parse(raw)))throw Error('时间请使用含时区的 ISO 8601 格式');
  return new Date(raw).toISOString();
}
async function saveAttachment(data,root,signal) {
  check(signal);
  if(!vscode.workspace.workspaceFolders?.some(f=>f.uri.scheme==='file'&&f.uri.fsPath===root))throw Error('原工作区已关闭');
  if(!/^\.(?:png|jpg|jpeg|pdf|txt|csv)$/.test(data.extension)||!Number.isSafeInteger(data.size)||data.size<1||data.size>8388608||typeof data.content!=='string')throw Error('附件类型或大小不允许');
  const buffer=Buffer.from(data.content,'base64');
  if(buffer.length!==data.size || buffer.toString('base64')!==data.content)throw Error('附件不完整');
  const path=join(root,'mail-'+randomUUID()+data.extension);
  let file;
  try {
    file=await fs.open(path,'wx',0o600);
    await file.writeFile(buffer,{signal});
    await file.close();check(signal);
    return {path,bytes:buffer.length,sha256:createHash('sha256').update(buffer).digest('hex')};
  } catch {
    if(file){await file.close().catch(()=>{});await fs.unlink(path).catch(()=>{});}
    throw Error('保存附件失败或已取消');
  }
}
// A cached complete state is not evidence that the current challenge has finished.
const observations=new Map();
async function verification(a,scope,request,signal) {
  if(!a.instance)throw Error('请指定受信验证流程所属实例');
  const wait=a.action==='verification_wait';
  let identity;
  for(;;){
    const r=await request('/verification_status',{instance:a.instance});
    const key=JSON.stringify([scope,r.instance]);
    const previous=observations.get(key);
    if(!r.run || (identity&&identity!==r.run)){
      observations.delete(key);
      return {instance:r.instance,state:'unknown',confirmed:false};
    }
    identity=r.run;
    if(r.state==='complete'){
      const confirmed=previous?.run===identity && previous.pending && previous.until>Date.now();
      observations.delete(key);
      return {instance:r.instance,state:confirmed?'confirmed':'last_known_complete',confirmed};
    }
    if(!['pending','running'].includes(r.state)){
      observations.delete(key);
      return {instance:r.instance,state:r.state,confirmed:false};
    }
    if(observations.size>=256)observations.delete(observations.keys().next().value);
    const pending=r.state==='pending'||(previous?.run===identity&&previous.until>Date.now()&&previous.pending===true);
    observations.set(key,{run:identity,pending,until:Date.now()+120000});
    if(!wait)return {instance:r.instance,state:r.state,confirmed:false};
    await sleep(2000,undefined,{signal});
  }
}
export async function inboxAction(a,parent,scope,call){
  const waiting=a.action.endsWith('_wait');
  const deadline=AbortSignal.timeout(waiting?1000*Math.max(1,Math.min(120,a.timeout_seconds??45)):30000);
  const signal=parent?AbortSignal.any([parent,deadline]):deadline;
  const request=async (route,body)=>{check(signal);const r=await call(route,body,signal);check(signal);return r;};
  try {
    if(a.action.startsWith('verification_'))return await verification(a,scope,request,signal);
    if(a.action==='mailboxes')return await request('/mailboxes',{query:a.query,limit:a.limit,offset:a.offset});
    const mailbox=a.mailbox?.trim().toLowerCase();
    if(!mailbox)throw Error('请用 mailboxes 查询已授权邮箱并提供 mailbox');
    if(a.action==='mail_read'||a.action==='mail_attachment'){
      const entry=restore(scope,'message',mailbox,a.entry);
      if(a.action==='mail_attachment'){
        const root=vscode.workspace.workspaceFolders?.[0]?.uri;
        if(root?.scheme!=='file'||vscode.workspace.workspaceFolders.length!==1)throw Error('附件写入需要唯一的本机工作区');
        const attachment=restore(scope,'file',a.entry,a.attachment);
        const data=await request('/mail_attachment',{mailbox,entry,attachment});
        return await saveAttachment(data,root.fsPath,signal);
      }
      const mail=await request('/mail_read',{mailbox,entry,offset:a.offset});
      return {...mail,entry:a.entry,attachments:mail.attachments.map(f=>({...f,attachment:remember(scope,'file',a.entry,f.attachment)}))};
    }
    if(!['mail_search','mail_wait'].includes(a.action))throw Error('不支持的邮件动作');
    if(waiting&&!a.sender?.trim()&&!a.subject?.trim())throw Error('等待业务通知需要指定发件人或主题');
    const requestedSince=timestamp(a.since),until=timestamp(a.until);
    const since=waiting?new Date(Math.max(Date.now(),Date.parse(requestedSince??'')||0)).toISOString():requestedSince;
    if(since&&until&&since>=until)throw Error('起始时间必须早于结束时间');
    for(;;){
      const r=await request('/mail_search',{mailbox,sender:a.sender,subject:a.subject,since,until,limit:a.limit,offset:waiting?0:a.offset});
      if(!waiting||r.items.length)return {...r,mailbox,state:waiting?'received':'results',items:r.items.map(m=>({...m,entry:remember(scope,'message',mailbox,m.entry)}))};
      if(until&&Date.parse(until)<=Date.now())return {state:'timeout',items:[],since};
      await sleep(6000,undefined,{signal});
    }
  }catch(e){
    if(parent?.aborted)throw Error('当前任务已取消');
    if(waiting&&deadline.aborted)return {state:'timeout',confirmed:false,items:[]};
    throw e;
  }
}
