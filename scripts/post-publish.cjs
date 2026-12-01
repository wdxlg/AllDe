// Only clean build-owned backups after a committed offline activation. User settings are never rewritten.
'use strict';
const fs=require('fs'),path=require('path');
module.exports=function postPublish(root,tag='[update]'){
 const bd=path.join(root,'.update-backup');if(fs.existsSync(bd)){const keep=2;const dirs=fs.readdirSync(bd,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name).sort((x,y)=>(parseInt(x)||0)-(parseInt(y)||0));for(const d of dirs.slice(0,Math.max(0,dirs.length-keep)))fs.rmSync(path.join(bd,d),{recursive:true,force:true});}
  // The owning transaction removes its own stage; never remove another transaction’s stage.
};
