const fs=require('fs'),path=require('path'),cp=require('child_process');const root=path.resolve(__dirname,'..'),lock=root+'/.build-lock';
// 打包只生成、校验和排队软件包；不停止程序，不向运行目录写入。
// --source-only 只编译和校验，不生成待应用包。
const sourceOnly=process.argv.slice(2).includes('--source-only');
{const end=Date.now()+10*60*1000;let told=false;for(;;){try{fs.mkdirSync(lock);break;}catch(e){if(e.code!=='EEXIST')throw e;if(Date.now()>end)throw Error('Build lock still held; inspect owner.json before retrying.');if(!told){console.log('[update] waiting for the existing build lock (up to ten minutes)');told=true;}Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,30000);}}}
fs.writeFileSync(lock+'/owner.json',JSON.stringify({pid:process.pid,at:new Date().toISOString()}));
// OpenCode p38: 区分原文件直接持锁（primary）与独立草稿副本（draft）：draft 在 .edit-locks/drafts/ 内隔离修改，0 等待；
// 若有会话刚在 5 分钟内活跃持有 primary（正在直接写原文件），短暂礼让最多 30 秒等其落盘释放，超时仍未释放则告警并继续构建，绝不卡死。
const warnEditLocks=(when,allowYield)=>{try{const el=require('./edit-lock.cjs');if(allowYield&&process.env.OPENCODE_SKIP_EDIT_YIELD!=='1'&&typeof el.activePrimaryLocks==='function'){const fresh=()=>el.activePrimaryLocks().filter(l=>(l.ageMs||0)<5*60*1000);let fp=fresh();if(fp.length){const until=Date.now()+30*1000;console.log('[update] active primary edit lock(s) on '+fp.map(l=>l.file+' ('+l.owner+')').join(', ')+'; briefly yielding up to 30s for clean write completion...');while(fp.length&&Date.now()<until){Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,2000);fp=fresh();}if(!fp.length)console.log('[update] primary edit lock(s) released cleanly; proceeding with build.');}}for(const l of el.activeLocks()){if(l.role==='draft')console.log('[update] INFO ('+when+'): isolated concurrent draft active for '+l.file+' by '+l.owner+' ('+l.draftPath+'); workspace source remains clean.');else console.warn('[update] WARNING ('+when+'): primary edit lock held on '+l.file+' by '+l.owner+(l.note?' ('+l.note+')':'')+' since '+l.at+'; another session may be mid-edit. Continuing anyway.');}}catch(e){console.warn('[update] could not read edit locks: '+e.message);}};warnEditLocks('before build',true);
/* hark: 每次从干净目录开始，不复用上次失败残留的 generated/source-build */fs.rmSync(root+'/generated/source-build',{recursive:true,force:true});
try{for(const n of ['sync-shared.cjs','prepare-rea.cjs','build-recovered.cjs','copy-static-assets.cjs','build-standalone.cjs','copy-defaults.cjs','verify-rea-assets.cjs','verify-build.cjs','copy-web-shim.cjs','copy-cloud-runtime.cjs',...(sourceOnly?[]:['publish-runtime.cjs'])])cp.execFileSync(process.execPath,[root+'/scripts/'+n],{cwd:root,stdio:'inherit'});
// Never run post-publish against a live profile; offline activation owns its own transaction.
warnEditLocks('after build');
fs.rmSync(path.join(root,'generated','source-build'),{recursive:true,force:true});
if(sourceOnly) console.log('[update] source-only: compiled and verified, not queued');
else {const r=JSON.parse(fs.readFileSync(path.join(root,'reports/runtime-update.json'),'utf8')); if(!r.success||!r.deferred)throw Error('Missing prepared-package receipt');console.log('[update] verified package: '+r.stagedAt+'; no running installation was changed or restarted');}
} finally {fs.rmSync(lock,{recursive:true,force:true});}
