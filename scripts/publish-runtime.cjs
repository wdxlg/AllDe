// Build: prepare an immutable, verified package beside the runtime. Offline activation is explicit.
// This publisher can only apply to <source>/opencode; it never closes applications or controls MCP.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),cp=require('child_process');
const pkg = require('./runtime-release.cjs');
const fromPending = process.argv.includes('--from-pending');
const root = path.resolve(__dirname,'..'), dest = path.join(root,'opencode');
if (process.platform==='win32' && pkg.norm(dest)===pkg.norm('E:\\opencode')) throw Error('Source publisher cannot target the external installation');
const pending=fromPending ? pkg.pending(root,dest) : null;
if (fromPending && !pending) { console.log('[publish] No update queued for this source runtime.'); return; }
const source=fromPending ? pending.dir : path.join(root,'generated','source-build');
const hash=p=>pkg.sha(fs.readFileSync(p));
if (!fromPending && !JSON.parse(fs.readFileSync(path.join(root,'reports/build-verification.json'),'utf8')).success) throw Error('Build verification required');
const lock=path.join(root,'.update-lock');
try { fs.mkdirSync(lock); } catch { throw Error('An update transaction is active or needs inspection. No files or processes were changed.'); }
fs.writeFileSync(lock+'/owner.json',JSON.stringify({pid:process.pid,startedAt:new Date().toISOString()}));
const id=Date.now()+'-'+crypto.randomBytes(4).toString('hex'),stage=root+'/.update-stage/'+id,backup=root+'/.update-backup/'+id,journal=root+'/reports/update-journal-'+id+'.jsonl';
const ops=[];let committed=false;const startedAt=Date.now();let hashedFiles=0;const strict=process.argv.includes('--verify-all');
function safe(base,rel){if(rel!==pkg.receiptName)pkg.checkRel(rel);const p=path.resolve(base,rel);if(!p.startsWith(path.resolve(base)+path.sep))throw Error('Invalid managed path');pkg.noLinks(p);return p;}
function walk(dir,base=dir,result=[]){for(const n of fs.readdirSync(dir)){const p=path.join(dir,n),st=fs.lstatSync(p);if(st.isSymbolicLink())throw Error('Links are not publishable');if(st.isDirectory()){const key=process.platform==='win32'?n.toLowerCase():n;if(!['.recovery-profile','.git'].includes(key)&&!(dir===base&&key==='data'))walk(p,base,result);}else if(st.isFile())result.push(path.relative(base,p).replace(/\\/g,'/'));}return result;}
function gitHead(){return cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();}
function gitDirty(){return !!cp.execFileSync('git',['status','--porcelain','--untracked-files=no'],{cwd:root,encoding:'utf8'}).trim();}
function prepareFromBuild(){
  const files=walk(source).filter(rel=>rel!==pkg.receiptName).map(rel=>{pkg.checkRel(rel);const p=path.join(source,rel);return {path:rel,bytes:fs.statSync(p).size,sha256:hash(p)};});
  const names=new Set(files.map(f=>f.path));
  for(const f of JSON.parse(fs.readFileSync(path.join(root,'defaults','manifest.json'),'utf8')).files){if(!names.has('resources/app/extensions/opencode/defaults/'+f.path))throw Error('Missing default asset '+f.path);}
  const rel=pkg.freeze(root,source,files,{version:JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version,sourceCommit:gitHead(),sourceDirty:gitDirty()});
  pkg.queue(root,dest,rel);
  const report={success:true,deferred:true,stagedAt:rel.dir,packageId:rel.id,destination:dest,sourceCommit:rel.receipt.sourceCommit,sourceDirty:rel.receipt.sourceDirty,managedFiles:files.length,at:new Date().toISOString()};
  pkg.atomicJson(path.join(root,'reports','runtime-update.json'),report);
  console.log('RUNTIME_UPDATE_DEFERRED '+JSON.stringify(report));
}
function persist(status){fs.appendFileSync(journal,JSON.stringify({status,id,destination:dest,operation:ops.at(-1),operationCount:ops.length})+'\n');}
try{
  // Preparing must not depend on a process probe: even a target launched halfway through a build is untouched.
  if(!fromPending){prepareFromBuild();return;}
  if(pkg.pending(root,dest)?.id!==pending.id)throw Error('Queued package changed before activation; retry when idle');
  pkg.noLinks(dest);pkg.assertIdle(dest);
  if(fs.existsSync(dest) && !fs.existsSync(path.join(dest,pkg.receiptName)))throw Error('Existing unmanaged target; refusing overwrite');
 const previous=fs.existsSync(dest+'/OPENCODE-RELEASE.json')?JSON.parse(fs.readFileSync(dest+'/OPENCODE-RELEASE.json')):{files:[]};
 const prior=new Map((previous.files||[]).map(f=>[f.path,f]));
  const files=pending.receipt.files.map(f=>{const p=safe(source,f.path),st=fs.statSync(p);if(st.size!==f.bytes||hash(p)!==f.sha256)throw Error('Queued content changed: '+f.path);return {...f,sourceMtimeMs:st.mtimeMs};});
 // New managed names must never take ownership of pre-existing user files,
 // even when the bytes happen to match. Validate before staging or renaming.
 for(const f of files){const p=safe(dest,f.path);if(fs.existsSync(p)&&!prior.has(f.path))throw Error('New managed runtime path conflicts with a user file: '+f.path);}
 const names=new Set(files.map(f=>f.path));const changed=files.filter(f=>{const p=safe(dest,f.path);if(!fs.existsSync(p))return true;const st=fs.statSync(p),old=prior.get(f.path);if(!strict&&old&&old.sha256===f.sha256&&old.bytes===st.size&&old.targetMtimeMs===st.mtimeMs)return false;hashedFiles++;return hash(p)!==f.sha256;});
 const removed=(previous.files||[]).filter(f=>!names.has(f.path)&&fs.existsSync(safe(dest,f.path)));
 // Retained managed files may also have user changes; never overwrite those.
 for(const f of changed){const p=safe(dest,f.path),old=prior.get(f.path);if(fs.existsSync(p)&&old){const current=hash(p);hashedFiles++;if(current!==old.sha256&&current!==f.sha256)throw Error('Managed runtime file was customized; refusing overwrite: '+f.path);}}
 for(const f of removed)if(hash(safe(dest,f.path))!==f.sha256)throw Error('Obsolete runtime file was customized; move it out before updating: '+f.path);
 fs.mkdirSync(stage,{recursive:true});fs.mkdirSync(backup,{recursive:true});
 for(const f of changed){const p=safe(stage,f.path);fs.mkdirSync(path.dirname(p),{recursive:true});fs.copyFileSync(safe(source,f.path),p);if(hash(p)!==f.sha256)throw Error('Staging hash mismatch');}
  const git=pending.receipt.sourceCommit;
 for(const f of files){const staged=safe(stage,f.path);f.targetMtimeMs=fs.statSync(fs.existsSync(staged)?staged:safe(dest,f.path)).mtimeMs;}
  const release={version:pending.receipt.version,sourceCommit:git,sourceDirty:pending.receipt.sourceDirty,packageId:pending.id,files,verification:{generationOnly:true,functionalTestsRun:false},updatedAt:new Date().toISOString()};
 fs.writeFileSync(stage+'/OPENCODE-RELEASE.json',JSON.stringify(release,null,2));
  pkg.assertIdle(dest); // Recheck after hashing and staging, immediately before the first live file change.
 for(const rel of [...changed.map(f=>f.path),...removed.map(f=>f.path),'OPENCODE-RELEASE.json']){
  const target=safe(dest,rel),old=safe(backup,rel),next=safe(stage,rel);const op={path:rel,hadOld:fs.existsSync(target),backedUp:false,installed:false};ops.push(op);persist('applying');
  fs.mkdirSync(path.dirname(target),{recursive:true});if(op.hadOld){fs.mkdirSync(path.dirname(old),{recursive:true});fs.renameSync(target,old);op.backedUp=true;persist('applying');}
  if(fs.existsSync(next)){fs.renameSync(next,target);op.installed=true;persist('applying');}
  if(fs.existsSync(root+'/.publisher-test')&&Number(process.env.OPENCODE_TEST_UPDATE_FAIL_AFTER)===ops.length)throw Error('Injected test-only update failure');
 }
 fs.mkdirSync(dest+'/data',{recursive:true});committed=true;persist('completed');
  pkg.clearApplied(root,dest,pending.id);
  const report={success:true,deferred:false,appliedPending:pending.id,destination:dest,changedFiles:changed.length,removedFiles:removed.length,userDataPreserved:true,backup,sourceCommit:git,sourceDirty:release.sourceDirty,at:new Date().toISOString()};pkg.atomicJson(path.join(root,'reports/runtime-update.json'),report);console.log('RUNTIME_UPDATE '+JSON.stringify(report));
  require('./post-publish.cjs')(root,'[publish]');
}catch(e){
 if(committed)throw e; // Activation already committed; retain its backup and journal.
 const errors=[];for(const op of [...ops].reverse()){try{const target=safe(dest,op.path),old=safe(backup,op.path);if(op.installed&&fs.existsSync(target))fs.unlinkSync(target);if(op.backedUp&&fs.existsSync(old))fs.renameSync(old,target);}catch(x){errors.push(String(x));}}
 persist(errors.length?'rollback-needs-attention':'rolled-back');if(errors.length)throw Error(String(e)+'; rollback errors: '+errors.join('; '));throw e;
}finally{if(committed||ops.every(op=>!op.backedUp||!fs.existsSync(safe(backup,op.path)))){fs.rmSync(lock,{recursive:true,force:true});}if(fs.existsSync(stage)&&committed)fs.rmSync(stage,{recursive:true,force:true});}
