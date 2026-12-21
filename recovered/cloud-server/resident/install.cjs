'use strict';
// Executed by the dedicated user's SSH deployment. Hold the same exclusive
// endpoint as host.cjs across the two renames. No process is forcibly stopped.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createHash,randomUUID} = require('node:crypto');
const user = os.homedir(), home = path.join(user,'.allde-resident');
const current = path.join(user,'allde-resident');
const stage = fs.realpathSync(process.argv[2]);
const tag = dir => JSON.parse(fs.readFileSync(path.join(dir,'resident-kit.json'),'utf8'));
if (process.platform !== 'linux' || process.getuid() === 0 || stage !== path.resolve(__dirname,'../..') ||
    path.dirname(path.dirname(stage)) !== user || !/^\.allde-kit\.[a-zA-Z0-9]+$/.test(path.basename(path.dirname(stage))) ||
    tag(stage).platform !== 'linux') throw Error('无效的常驻工作台暂存目录');
const lock = require('node:net').createServer(s=>s.destroy());
lock.once('error',()=>{ console.error('工作台或另一个安装进程占用该账号；请在空闲时停止常驻服务再更新。'); process.exitCode=1; });
lock.listen('\0allde-resident-'+createHash('sha256').update(home).digest('hex').slice(0,32),()=>{
  const previous = path.join(user,'allde-resident.backup-'+randomUUID());
  let moved = false;
  try {
    const config = path.join(home,'host.json');
    for (const file of [home,config,path.join(home,'web.key')]) {
      const stat = fs.lstatSync(file);
      if (stat.uid!==process.getuid() || (stat.mode & 0o077) || !(file===home ? stat.isDirectory() : stat.isFile())) throw Error('请检查常驻目录与配置的所有权和权限');
    }
    const c = JSON.parse(fs.readFileSync(config,'utf8'));
    const inside = (a,b) => { const r = path.relative(a,b); return r === '' || (r !== '..' && !r.startsWith('../')); };
    const project = fs.realpathSync(c.folder);
    if (inside(current,project) || inside(project,current)) throw Error('部署与项目目录不得重叠');
    if (fs.existsSync(current)) {
      if (!fs.lstatSync(current).isDirectory() || tag(current).platform!=='linux') throw Error('不能替换非受管目录');
      const ctl = require('node:child_process').spawnSync('systemctl',['--user','is-active','allde-resident.service'],{encoding:'utf8'});
      const stTxt = String(ctl.stdout || '').trim();
      if (ctl.status === 0 && stTxt === 'active') throw Error('服务尚未停止，请先关闭常驻工作台再更新');
      if (tag(current).packageId === tag(stage).packageId) return;
      fs.renameSync(current,previous);
      moved = true;
    }
    try { fs.renameSync(stage,current); }
    catch (e) { if (moved) fs.renameSync(previous,current); throw e; }
  } finally { lock.close(); }
});
