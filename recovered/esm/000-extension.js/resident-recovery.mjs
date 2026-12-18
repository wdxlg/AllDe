import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomBytes } from 'node:crypto';

// The journal contains identities only. The normal checkpoint store owns the
// actual messages, tool results and model validation. No fallback to prompt text.
const random = () => randomBytes(16).toString('hex');
const ageLimit = 10 * 60 * 1000;
let current;
function read(file) {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.size > 16384 || (process.getuid && (st.uid !== process.getuid() || st.mode & 0o077))) throw Error('恢复记录无效');
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
function sameRoot(scope,root) {
  try { return scope.available() && path.isAbsolute(root) && path.relative(scope.folder,fs.realpathSync(root)) === ''; }
  catch { return false; }
}
function gone(pid) {
  if (!Number.isSafeInteger(pid) || pid < 1) return false;
  try { process.kill(pid,0); return false; } catch (e) { return e.code === 'ESRCH'; }
}
export function startResidentReceipt(v,token,identity,out) {
  const scope = current;
  if (!scope || !v.workspace.isTrusted || !sameRoot(scope,identity.workspaceRoot) || token.isCancellationRequested) return;
  const epoch = random();
  const file = path.join(scope.dir,epoch+'.json');
  let closed = false;
  function retire() {
    closed = true;
    try { fs.unlinkSync(file); } catch (e) { if (e.code!=='ENOENT') out.appendLine('[resident] 无法清除恢复记录'); }
  }
  const cancel = token.onCancellationRequested(retire);
  return {
    epoch,
    saved(nonce,step) {
      if (closed || current!==scope || token.isCancellationRequested || step.pendingQuestionCount || !sameRoot(scope,identity.workspaceRoot)) return;
      const tmp = file+'.'+random()+'.tmp';
      try {
        const row = { ...identity,...step, epoch, nonce, savedAt:Date.now(), extensionPid:process.pid, exe:process.execPath };
        fs.writeFileSync(tmp,JSON.stringify(row), {mode:0o600, flag:'wx',flush:true});
        fs.renameSync(tmp,file);
      } catch { retire(); out.appendLine('[resident] 保存中断恢复凭据失败，已关闭本轮自动恢复'); }
      finally { try { fs.unlinkSync(tmp); } catch {} }
    },
    close() { cancel.dispose(); retire(); }
  };
}

async function restore(v,scope,epoch) {
  const prefix = path.join(scope.dir,epoch);
  const receipt = read(prefix+'.json');
  const permit = read(prefix+'.permit');
  const {sessionResource:sr,requestId,checkpointId,workspaceRoot,modelId,providerModelId,vendor,nextStep,createdAt,savedAt} = receipt;
  const valid = () => current===scope && sameRoot(scope,workspaceRoot) && !globalThis.__ocUpdatingShutdown &&
    Number.isSafeInteger(savedAt) && Date.now()>=savedAt && Date.now()-savedAt<ageLimit;
  if (!valid() || receipt.epoch!==epoch || receipt.exe!==process.execPath || receipt.pendingQuestionCount!==0 ||
      typeof permit.nonce!=='string' || !/^[0-9a-f-]{36}$/.test(permit.nonce) || permit.nonce!==receipt.nonce || !gone(permit.pid) || !gone(receipt.extensionPid) ||
      ![sr,requestId,modelId,checkpointId].every(s=>typeof s==='string' && s.length>0) || !/^[a-f0-9-]{36}$/i.test(checkpointId)) return false;
  const bridge = globalThis.__ocChatUpdateBridge, pending = globalThis.__ocPendingUpdateCheckpoints;
  const key = JSON.stringify([sr,requestId]);
  const turn = {sessionResource:sr,requestId,checkpointId,workspaceRoot,modelId,providerModelId,vendor,nextStep,createdAt,pendingQuestionCount:0,residentNonce:permit.nonce};
  if (!pending || pending.has(key) || !await bridge?.verify(turn) || !valid()) return false;
  // Claim once, before dispatch. No retry on ambiguous IPC outcome or second
  // crash. The persisted host permit is consumed even if the renderer is busy.
  fs.renameSync(prefix+'.permit',prefix+'.claimed');
  if (process.platform !== 'win32') {
    const fd = fs.openSync(scope.dir,'r');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  }
  if (read(prefix+'.claimed').nonce!==receipt.nonce || pending.has(key) || !valid()) return false;
  const ticket = {...turn, savedAt, residentProof:random(), expires:Math.min(savedAt+ageLimit,Date.now()+60000)};
  pending.set(key,ticket);
  let dispatched = false;
  try {
    for (let n=0;n<6 && valid() && !ticket.claimed && !ticket.validated;n++) {
      const res = await v.commands.executeCommand('allde.chat.resumeAfterUpdate', {
        sessionResource:sr,requestId,checkpointId,seamless:true,residentProof:ticket.residentProof,
        model:{vendor,id:providerModelId || modelId}
      });
      if (res?.dispatched || ticket.claimed) { dispatched = true; break; }
      if (!['session_not_found','original_model_not_ready'].includes(res?.reason)) break;
      await new Promise(resolve=>setTimeout(resolve,1500));
    }
    if (!dispatched) return false;
    for (let n=0; n<120 && !ticket.accepted && !ticket.finished && valid(); n++) await new Promise(resolve=>setTimeout(resolve,500));
    if (!ticket.accepted) return false;
    for (const suffix of ['.json','.claimed']) try { fs.unlinkSync(prefix+suffix); } catch {}
    return true;
  } finally {
    // Even a very late resend must hit an expired ticket, never normal Chat.
    if (!ticket.accepted && !ticket.claimed) {
      ticket.expires = 0;
      // Without renderer validation the resend cannot have been issued. Do
      // not strand manual retries behind an expired ticket in that case.
      if (!ticket.validated && pending.get(key)===ticket) pending.delete(key);
    }
  }
}

export function attachResidentRecovery(v,home,folder,available,out) {
  const dir = path.join(home,'recovery');
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const st = fs.lstatSync(dir);
  if (!st.isDirectory() || (process.getuid && (st.uid!==process.getuid() || st.mode & 0o077))) throw Error('恢复目录权限无效');
  const scope = {dir,folder,available};
  const entries = fs.readdirSync(dir).filter(name=>/^[0-9a-f]{32}\.json$/.test(name));
  const validation = v.commands.registerCommand('allde.resident.confirmCheckpoint', async proof => {
    const key = JSON.stringify([proof?.sessionResource,proof?.requestId]);
    const map = globalThis.__ocPendingUpdateCheckpoints;
    const turn = map?.get(key);
    const ok = () => !!turn?.residentProof && !!turn.residentNonce && turn.residentProof===proof?.residentProof && turn.checkpointId===proof?.checkpointId &&
      Date.now()>=turn.savedAt && Date.now()-turn.savedAt<ageLimit &&
      !turn.validated && !turn.claimed && turn.expires>Date.now() && current===scope && sameRoot(scope,turn.workspaceRoot) && map.get(key)===turn && !globalThis.__ocUpdatingShutdown;
    if (!ok() || !await globalThis.__ocChatUpdateBridge?.verify(turn) || !ok()) return false;
    turn.validated = true;
    return true;
  });
  current = scope;
  const timer = setTimeout(async()=>{
    for (const name of entries) {
      if (!available() || current!==scope) break;
      let accepted = false;
      try { accepted = await restore(v,scope,name.slice(0,32)); } catch {}
      if (accepted) out.appendLine('[resident] 原生 Agent 已确认载入中断检查点');
      else {
        out.appendLine('[resident] 中断回合不满足安全续接条件，未自动重发。请核对原会话和文件。');
        void v.window.showWarningMessage('常驻工作台有中断回合未确认恢复。请在原会话核对工具结果后再继续。');
        try { fs.renameSync(path.join(dir,name),path.join(dir,name+'.review')); } catch {}
      }
    }
  },4000);
  return { dispose() { if (current===scope) current=undefined; clearTimeout(timer); validation.dispose(); } };
}
