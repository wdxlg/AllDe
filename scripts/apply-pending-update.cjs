// Called by an explicit launch or offline activation. Busy targets keep both their process tree and their queued package.
const fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');
const dest=path.join(root,'opencode'), pkg=require('./runtime-release.cjs');
if(fs.existsSync(pkg.pointerPath(root,dest))){
  if(fs.existsSync(path.join(root,'.update-lock'))){ console.error('[pending] Update transaction already in progress. Try this launcher again later.'); process.exitCode=2; }
  else {const activity=pkg.activity(dest);if(activity==='busy'){console.log('[pending] Running instance or MCP detected; continuing with the current version.');}
  else if(activity!=='idle'){console.error('[pending] Cannot verify the target is idle; package retained.');process.exitCode=2;}
  else {const r=require('node:child_process').spawnSync(process.execPath,[path.join(__dirname,'publish-runtime.cjs'),'--from-pending'],{cwd:root,stdio:'inherit'});process.exitCode=r.status??1;}}
}
