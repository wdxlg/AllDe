// Publishing is locked to <source>/opencode; staged updates (opencode.next) are no longer produced or applied.
// Launchers still call this script: it only cleans up a leftover staging folder from older builds.
const fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');
const next=path.join(root,'opencode.next'),marker=path.join(root,'.pending-update.json'),build=path.join(root,'generated','source-build');
try{if(fs.existsSync(next)){if(!fs.existsSync(build)){fs.mkdirSync(path.dirname(build),{recursive:true});fs.renameSync(next,build);console.log('[pending] moved leftover opencode.next back to generated/source-build; run 打包.cmd to publish into opencode.');}else{fs.rmSync(next,{recursive:true,force:true});console.log('[pending] removed leftover opencode.next');}}fs.rmSync(marker,{force:true});}catch(e){console.warn('[pending] cleanup skipped: '+e.message);}
process.exit(0);
