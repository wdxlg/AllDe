'use strict';
// Packages are data. Preparing one never runs it or writes into the chosen installation.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const protocol = 'opencode-staged-v1';
const receiptName = 'OPENCODE-RELEASE.json';
const protectedNames = new Set(['data','user-data','userdata','.recovery-profile','.opencode-data','extensions-user','logs','.git']);
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const norm = p => process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);
const store = root => path.join(root, '.opencode-packages');
function checkRel(rel) {
  const parts = typeof rel === 'string' ? rel.split('/') : [];
  if (!parts.length || parts.some(s => !s || s === '.' || s === '..' || /[\\:\x00-\x1f]|[ .]$/.test(s) || s.toLowerCase() === '.git') ||
      protectedNames.has(parts[0].toLowerCase()) || parts[0].toLowerCase() === receiptName.toLowerCase()) throw Error('Not a managed application path: '+rel);
  return rel;
}
function noLinks(p) {
  // Inspect existing path components rather than following a junction into a different installation.
  const parent = path.dirname(p); if (parent !== p) noLinks(parent);
  try { if (fs.lstatSync(p).isSymbolicLink()) throw Error('Update path is a link: '+p); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
}
function atomicJson(file, obj) {
  noLinks(file); fs.mkdirSync(path.dirname(file),{recursive:true});
  const tmp=file+'.'+crypto.randomUUID()+'.tmp';
  try { fs.writeFileSync(tmp,JSON.stringify(obj,null,2)+'\n',{flag:'wx'}); fs.renameSync(tmp,file); }
  finally { fs.rmSync(tmp,{force:true}); }
}
function pointerPath(root,target) {
  return norm(target) === norm(path.join(root,'opencode')) ? path.join(root,'.pending-update.json') :
    path.join(store(root),'targets',sha(norm(target))+'.json');
}
function readPointer(p) {
  noLinks(p); if (!fs.existsSync(p)) return null;
  const v=JSON.parse(fs.readFileSync(p,'utf8'));
  if (v.protocol!==protocol || !/^[0-9a-f]{64}$/.test(v.releaseId)) throw Error('Unknown update marker, retained without changes: '+p);
  return v;
}
function openRelease(root,id) {
  if (typeof id!=='string' || !/^[0-9a-f]{64}$/.test(id)) throw Error('Invalid release id');
  const dir=path.join(store(root),'releases',id), f=path.join(dir,receiptName); noLinks(f);
  const buf=fs.readFileSync(f); if (sha(buf)!==id) throw Error('Prepared release receipt digest mismatch');
  const receipt=JSON.parse(buf); if (receipt.protocol!==protocol || !Array.isArray(receipt.files) || !receipt.files.length) throw Error('Invalid release receipt');
  const seen=new Set();
  for (const entry of receipt.files) {
    const k=checkRel(entry.path).toLowerCase();
    if (seen.has(k) || !Number.isSafeInteger(entry.bytes) || entry.bytes<0 || !/^[0-9a-f]{64}$/.test(entry.sha256)) throw Error('Ambiguous or invalid release entry: '+k);
    seen.add(k);
  }
  return {id,dir,receipt};
}
function freeze(root, source, files, meta) {
  const entries=files.map(f=>({path:checkRel(f.path),bytes:f.bytes,sha256:f.sha256})).sort((a,b)=>a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const contents=JSON.stringify({protocol,version:meta.version,sourceCommit:meta.sourceCommit,sourceDirty:!!meta.sourceDirty,files:entries});
  const id=sha(contents), parent=path.join(store(root),'releases'), dir=path.join(parent,id);noLinks(dir);fs.mkdirSync(parent,{recursive:true});
  if (!fs.existsSync(dir)) {
    const disk=fs.statfsSync(parent),need=entries.reduce((n,f)=>n+f.bytes,0);
    if(disk.bavail*disk.bsize<need+512*1024*1024) throw Error('Insufficient free space for an isolated package; live installation untouched');
    const tmp=fs.mkdtempSync(path.join(parent,'.preparing-'));
    try {
      for (const f of entries) {
        const src=path.join(source,f.path),dst=path.join(tmp,f.path);fs.mkdirSync(path.dirname(dst),{recursive:true});
        fs.copyFileSync(src,dst,fs.constants.COPYFILE_EXCL);
        if (fs.statSync(dst).size!==f.bytes || sha(fs.readFileSync(dst))!==f.sha256) throw Error('Prepared file failed verification: '+f.path);
      }
      fs.writeFileSync(path.join(tmp,receiptName),contents,{flag:'wx'});fs.renameSync(tmp,dir);
    } finally { if (fs.existsSync(tmp)) fs.rmSync(tmp,{recursive:true,force:true}); }
  }
  const release=openRelease(root,id);
  atomicJson(path.join(store(root),'latest.json'),{protocol,releaseId:id,preparedAt:new Date().toISOString()});
  return release;
}
function latest(root) {
  const p=readPointer(path.join(store(root),'latest.json')); if (!p) throw Error('No prepared package. Run 打包.cmd in this source tree first.');
  return openRelease(root,p.releaseId);
}
function pending(root,target) {
  const p=readPointer(pointerPath(root,target)); if (!p) return null;
  if (!p.destination || norm(p.destination)!==norm(target)) throw Error('Pending update target mismatch');
  return openRelease(root,p.releaseId);
}
function withPinLock(file, work) {
  noLinks(file); fs.mkdirSync(path.dirname(file),{recursive:true}); const lock=file+'.guard';fs.mkdirSync(lock);
  try { return work(); } finally { fs.rmdirSync(lock); }
}
function queue(root,target,release) {
  const p=pointerPath(root,target);
  withPinLock(p,()=>{const old=readPointer(p);
    if (old && (!old.destination || norm(old.destination)!==norm(target))) throw Error('Existing marker belongs to another target');
    atomicJson(p,{protocol,releaseId:release.id,destination:path.resolve(target),preparedAt:new Date().toISOString()});
  });
}
function clearApplied(root,target,id) {
  const p=pointerPath(root,target);
  withPinLock(p,()=>{const cur=readPointer(p);if (cur?.releaseId===id && norm(cur.destination)===norm(target)) fs.unlinkSync(p);});
}
function activity(target) {
  // A negative result is usable only after a successful OS query. Never send a process signal.
  if (process.platform!=='win32') return 'unknown';
  const ps=String.raw`$ErrorActionPreference='Stop'
$prefix=[IO.Path]::GetFullPath($env:OC_UPDATE_TARGET).TrimEnd('\')+'\'
$p=@(Get-CimInstance Win32_Process -Property ProcessId,ExecutablePath,Name,CommandLine -ErrorAction Stop | Where-Object { $_.ProcessId -ne $PID })
if(@($p | Where-Object { ($_.ExecutablePath -and $_.ExecutablePath.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) -or ($_.CommandLine -and $_.CommandLine.Replace('/','\').IndexOf($prefix,[StringComparison]::OrdinalIgnoreCase) -ge 0) }).Count){[Console]::Write('1')}
elseif(@($p | Where-Object { ($_.Name -like 'OpenCode*' -and !$_.ExecutablePath) -or ($_.Name -match '^(node|pythonw?|bun|deno|uv)\.exe$' -and !$_.CommandLine) }).Count){[Console]::Write('unknown')}
else{[Console]::Write('0')}`;
  try { const n=cp.execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',ps],{env:{...process.env,OC_UPDATE_TARGET:path.resolve(target)},windowsHide:true,timeout:15000,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();return /^\d+$/.test(n)?(Number(n)?'busy':'idle'):'unknown'; }
  catch { return 'unknown'; }
}
function assertIdle(target) { const status=activity(target); if (status!=='idle') {const e=Error('Target is active or cannot be checked ('+status+'); package retained, nothing will be stopped: '+target); e.code='UPDATE_NOT_IDLE';throw e;} }
module.exports={protocol,receiptName,sha,norm,store,checkRel,noLinks,atomicJson,pointerPath,openRelease,latest,freeze,pending,queue,clearApplied,activity,assertIdle};
