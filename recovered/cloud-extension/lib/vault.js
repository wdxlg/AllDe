'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {promisify} = require('node:util');
const zip = promisify(require('node:zlib').gzip);
const unzip = promisify(require('node:zlib').gunzip);
const derive = promisify(crypto.scrypt);
const {cloudJson} = require('./tunnel-client.js');
const hash = payload => crypto.createHash('sha256').update(payload).digest('hex');
const limit = 96 * 1024 * 1024;
const settings = ['settings.json','keybindings.json'];
// Never include state databases, cached sign-ins or SecretStorage. Files that
// can contain credentials or run commands require a second, explicit opt-in.
const advanced = ['chatLanguageModels.json','mcp.json','tasks.json'];
const folder = 'emptyWindowChatSessions';
const chatName = name => /^(?:[A-Za-z0-9_-]{8,140}\.jsonl?|_shared-meta\.v1\.json)$/.test(name) && !/^(?:com\d|lpt\d|con|prn|nul|aux)\./i.test(name);
async function directory(dir,create=false) {
  if (create) await fs.mkdir(dir,{recursive:true,mode:0o700});
  const stat=await fs.lstat(dir);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error('迁移目录不是普通目录');
}
async function snapshot(user,chat,includeAdvanced) {
  const files=[];
  let size=0;
  async function add(kind,dir,name) {
    const src=path.join(dir,name);
    const st=await fs.lstat(src);
    if (!st.isFile() || st.isSymbolicLink()) throw Error('请移除迁移目录中的特殊文件后再备份');
    size+=st.size;
    if (size>limit || files.length>=20000) throw Error('备份超过 96 MiB 或 20000 文件，已停止，没有截断');
    const data=await fs.readFile(src);
    const after=await fs.lstat(src);
    if (st.mtimeMs!==after.mtimeMs || st.size!==data.length) throw Error('文件正在写入，请等待对话结束再备份');
    files.push({kind,name,data:data.toString('base64')});
  }
  await directory(user);
  for (const name of includeAdvanced ? [...settings,...advanced] : settings) {
    try { await add('setting',user,name); } catch(err) { if (err.code!=='ENOENT') throw err; }
  }
  let names=[];
  try { await directory(chat); names=await fs.readdir(chat); }
  catch (err) { if (err.code!=='ENOENT') throw err; }
  for (const name of names) if (chatName(name)) await add('chat',chat,name);
  if (!files.length) throw Error('未找到聊天或配置，未上传');
  return {format:1,created:Date.now(),files};
}
async function encrypt(snapshot,pass) {
  const salt=crypto.randomBytes(16), iv=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv('aes-256-gcm',await derive(pass,salt,32),iv);
  const raw=await zip(Buffer.from(JSON.stringify(snapshot)));
  const body=Buffer.concat([cipher.update(raw),cipher.final()]);
  const payload=Buffer.concat([salt,iv,cipher.getAuthTag(),body]).toString('base64');
  return {payload,digest:hash(payload)};
}
async function decrypt({payload,digest},pass) {
  if (typeof payload!=='string' || payload.length>148*1024*1024 || hash(payload)!==digest) throw Error('备份校验失败');
  const buf=Buffer.from(payload,'base64');
  const decipher=crypto.createDecipheriv('aes-256-gcm',await derive(pass,buf.subarray(0,16),32),buf.subarray(16,28));
  decipher.setAuthTag(buf.subarray(28,44));
  let result;
  try {
    const data=await unzip(Buffer.concat([decipher.update(buf.subarray(44)),decipher.final()]),{maxOutputLength:145*1024*1024});
    result=JSON.parse(data.toString('utf8'));
  } catch { throw Error('备份口令不正确或内容已损坏'); }
  const valid = row => typeof row?.data==='string' && typeof row.name==='string' && (row.kind==='setting' ? settings.includes(row.name) || advanced.includes(row.name) : row.kind==='chat' && chatName(row.name));
  if (result.format!==1 || !Array.isArray(result.files) || result.files.length>20000 || !result.files.every(valid)) throw Error('不支持的迁移格式');
  return result;
}
async function restore(v,user,chat,archive) {
  const optional=archive.files.filter(row=>row.kind==='setting' && advanced.includes(row.name)).map(row=>row.name);
  const choice=await v.window.showWarningMessage('恢复 '+archive.files.length+' 个文件？',{modal:true,detail:'请先结束所有对话。仅恢复自己信任的备份。已有对话保留不变；替换设置时原文件会留存副本。'},'仅补充缺失文件','同时替换设置');
  if (!choice) return;
  const allowAdvanced=optional.length>0 && await v.window.showWarningMessage('还原额外的模型和工具配置？',{
    modal:true,detail:optional.join('、')+' 可能包含私密信息或启动命令。只有你确认来源可信时才应还原。'
  },'允许还原')==='允许还原';
  if (!v.workspace.isTrusted) throw Error('窗口信任状态已改变，未恢复');
  await directory(user);
  await directory(chat,true);
  let written=0, skipped=0, conflicts=0;
  const conflictDir=path.join(user,'AllDe-Recovered-'+crypto.randomUUID());
  // Preserve both copies of divergent transcripts. A JSON snapshot and its
  // JSONL tail cannot be mixed across devices, even when only one exists here.
  const occupied=new Set((await fs.readdir(chat)).filter(chatName).map(n=>path.parse(n).name.toLowerCase()));
  for (const {kind,name,data} of archive.files) {
    if (kind==='setting' && advanced.includes(name) && !allowAdvanced) { skipped++; continue; }
    const dest=path.join(kind==='chat'?chat:user,name);
    const bytes=Buffer.from(data,'base64');
    if (kind==='chat' && occupied.has(path.parse(name).name.toLowerCase())) {
      let same=false;
      try {
        const existing=await fs.lstat(dest);
        if (existing.isFile() && !existing.isSymbolicLink() && existing.size===bytes.length) same=bytes.equals(await fs.readFile(dest));
      } catch (err) { if (err.code!=='ENOENT') throw err; }
      if (same) { skipped++; continue; }
      await directory(conflictDir,true);
      await fs.writeFile(path.join(conflictDir,name),bytes,{flag:'wx',mode:0o600});
      conflicts++;
      continue;
    }
    const temp=dest+'.'+crypto.randomUUID()+'.tmp';
    try {
      await fs.writeFile(temp,bytes,{flag:'wx',mode:0o600});
      if (choice==='同时替换设置' && kind==='setting') {
        try {
          const st=await fs.lstat(dest);
          if (st.isSymbolicLink() || !st.isFile()) throw Error('目标设置不是普通文件');
          await fs.copyFile(dest,dest+'.'+crypto.randomUUID()+'.bak',fs.constants.COPYFILE_EXCL);
        } catch(err) { if (err.code!=='ENOENT') throw err; }
        await fs.rename(temp,dest);
      } else {
        try { await fs.link(temp,dest); } catch(err) { if (err.code!=='EEXIST') throw err; skipped++; continue; }
      }
      written++;
    } finally { await fs.rm(temp,{force:true}); }
  }
  const note=conflicts ? `\n${conflicts} 份存在差异的聊天文件已另存至 ${conflictDir}，未覆盖本机对话。` : '';
  return `恢复 ${written} 个文件，跳过 ${skipped} 个已存在或未授权的文件。请重新加载窗口查看。`+note;
}
exports.transfer=async ({vscode:v,context,conn,action,target})=>{
  if (context.globalStorageUri.scheme!=='file') throw Error('仅支持本地桌面数据');
  const globalDir=path.dirname(context.globalStorageUri.fsPath);
  if (!v.workspace.isTrusted) throw Error('请在受信任的本地窗口执行迁移');
  await directory(globalDir);
  // The workbench stores chat globally even when the active settings belong
  // to a named profile under User/profiles/<id>/globalStorage.
  const user=path.dirname(globalDir);
  const named=path.basename(path.dirname(user)).toLowerCase()==='profiles' && path.basename(path.resolve(user,'../..')).toLowerCase()==='user';
  const chatRoot=named ? path.resolve(user,'../../globalStorage') : globalDir;
  if (named) await directory(chatRoot);
  const chat=path.join(chatRoot,folder);
  const opts={token:conn.token,timeoutMs:180000};
  const route='/__oc_cloud/vault';
  const password=prompt=>v.window.showInputBox({prompt,password:true,ignoreFocusOut:true,validateInput:p=>p.length>=12?undefined:'至少 12 个字符'});
  const pass=await password(`输入独立备份口令 · ${target}（不会上传口令）`);
  if (!pass) return;
  if (action==='restore') {
    const sealed=await cloudJson(conn.serverUrl,route,opts);
    return restore(v,user,chat,await decrypt(sealed,pass));
  }
  if (await password('再次输入口令，遗失将无法恢复')!==pass) throw Error('口令不一致，已取消');
  const yes=await v.window.showWarningMessage(`加密备份到 ${target}？`,{modal:true,detail:'包含此用户的全局聊天库、当前配置的 settings.json 和快捷键。可额外包含模型、MCP 与任务配置，可能含有密钥或启动命令。会替换此节点当前备份，不复制系统密钥库。请先结束对话。'},'仅基础备份','同时备份模型与工具');
  if (!yes) return;
  if (!v.workspace.isTrusted) throw Error('窗口信任状态已改变，未上传');
  const data=await snapshot(user,chat,yes==='同时备份模型与工具');
  if (!data.files.some(item=>item.kind==='chat' && !item.name.startsWith('_shared-meta'))) {
    const ok=await v.window.showWarningMessage('未找到已保存的对话。仅用配置替换当前备份？',{modal:true},'仅备份配置');
    if (ok!=='仅备份配置') return;
  }
  const body=await encrypt(data,pass);
  if (body.payload.length>148*1024*1024) throw Error('加密包过大，未上传');
  const result=await cloudJson(conn.serverUrl,route,{...opts,method:'POST',body});
  if (result?.digest!==body.digest) throw Error('未收到完整备份回执');
  return `已备份 ${data.files.length} 个文件至 ${target}`;
};
