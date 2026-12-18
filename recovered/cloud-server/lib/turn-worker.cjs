'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Independent of the remote extension-host lifetime. Only text completion, no
// tool dispatch or replay. The lease is exclusive per native request ID.
async function run() {
  const chunks=[];
  let size=0;
  for await (const chunk of process.stdin) {
    size+=chunk.length;
    if (size>8*1024*1024) throw Error('Job too large');
    chunks.push(chunk);
  }
  const {config,id,session,project,messages}=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!/^[a-f0-9]{64}$/.test(id) || new URL(config.base).protocol!=='https:') throw Error('Invalid job');
  const base=path.join(process.env.ALLDE_DATA_ROOT,'cloud-turns',id);
  const file=base+'.json', lease=base+'.lease', cancel=base+'.cancel';
  if (fs.existsSync(file)) return;
  fs.writeFileSync(lease,'',{mode:0o600,flag:'wx'});
  const row={id,project,session,model:config.model,prompt:messages.at(-1).content,started:Date.now()};
  function save(state,fields={}) {
    const tmp=base+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,JSON.stringify({...row,...fields,state}),{mode:0o600,flag:'wx'});
    fs.renameSync(tmp,file);
  }
  const controller=new AbortController();
  const deadline=setTimeout(()=>controller.abort(),60*60*1000);
  const watch=setInterval(()=>{
    try {
      if (fs.existsSync(cancel)) controller.abort();
      const now=new Date(); fs.utimesSync(lease,now,now);
    } catch { controller.abort(); }
  },2000);
  try {
    if (fs.existsSync(file)) return;
    save('running');
    const result=await fetch(config.base+'/chat/completions',{
      method:'POST',redirect:'error',signal:controller.signal,
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+config.key},
      body:JSON.stringify({model:config.model,messages,stream:false})
    });
    if (!result.ok) return save('error',{error:'模型调用失败 · HTTP '+result.status});
    const parts=[];
    let length=0;
    for await (const part of result.body) {
      length+=part.length;
      if (length>16*1024*1024) throw Error('Reply too large');
      parts.push(part);
    }
    const answer=JSON.parse(Buffer.concat(parts).toString('utf8')).choices?.[0]?.message?.content;
    if (typeof answer!=='string' || !answer.trim()) return save('error',{error:'模型没有返回文字'});
    if (fs.existsSync(cancel)) save('cancelled');
    else save('done',{answer,finished:Date.now()});
  } catch {
    if (controller.signal.aborted && fs.existsSync(cancel)) save('cancelled');
    else save('error',{error:'模型连接失败、响应格式异常或已超时。未自动重试。'});
  } finally {
    clearTimeout(deadline);
    clearInterval(watch);
    fs.rmSync(lease,{force:true}); fs.rmSync(cancel,{force:true});
  }
}
run().catch(()=>{process.exitCode=1;});
