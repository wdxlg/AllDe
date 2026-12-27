'use strict';
// Windows DLLs and node_modules.asar are not a Linux runtime. Keep a supplied,
// version-matched Linux shell and its native modules and platform extensions.
// No network operations, package manager scripts, sudo or in-place updates.
const fs = require('node:fs');
const path = require('node:path');
const kit = path.resolve(__dirname, '../..');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const isBelow = (base, p) => { const rel = path.relative(base,p); return !rel || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('../')); };
function assemble(shellDir, dest) {
  if (process.platform !== 'linux' || process.getuid() === 0 || !shellDir || !dest) throw Error('以普通账号执行：node cloud-server/resident/assemble-linux.cjs <同版本 Linux 桌面解压目录> <新目录>');
  const shell = fs.realpathSync(shellDir), target = path.resolve(dest);
  if (read(path.join(kit,'resident-kit.json')).platform !== 'linux') throw Error('请使用 Linux 导出包');
  const parent = fs.realpathSync(path.dirname(target));
  if (isBelow(shell, parent) || isBelow(kit, parent) || fs.existsSync(target)) throw Error('目标必须是独立的新目录');
  const app = 'resources/app', src = path.join(kit, app), base = path.join(shell,app), out = path.join(target,app);
  const expected = read(path.join(src,'package.json')), metadata = read(path.join(base,'package.json'));
  if (!expected.version || metadata.version !== expected.version || metadata.main !== expected.main) throw Error('桌面基础版本不符，需要 ' + expected.version + '，不能使用 VS Code Server 或 web 版代替');
  const product = read(path.join(base,'product.json'));
  const binary = product.applicationName;
  if (!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(binary)) throw Error('Linux 主程序名无效');
  const exe = path.join(shell,binary);
  if (!fs.lstatSync(exe).isFile()) throw Error('缺少 Linux 桌面主程序');
  const header = Buffer.alloc(20), fd = fs.openSync(exe,'r');
  try { fs.readSync(fd, header, 0, 20, 0); } finally { fs.closeSync(fd); }
  if (header.readUInt32BE(0) !== 0x7f454c46 || header.readUInt16LE(18) !== ({x64:62,arm64:183})[process.arch]) throw Error('Linux 主程序架构不符');
  if (!fs.existsSync(path.join(src,'extensions/allde/dist/extension.js')) || !fs.existsSync(path.join(src,'out/main.js'))) throw Error('导出包不完整');
  fs.mkdirSync(target,{mode:0o700});
  const copy = (from,to,filter) => fs.cpSync(from,to,{recursive:true,force:false,errorOnExist:true,verbatimSymlinks:true,filter});
  const blocked = new Set(['data','user-data','.recovery-profile',app+'/out',app+'/product.json',app+'/package.json',app+'/extensions/allde',app+'/extensions/allde-cloud','cloud-server','web-shim']);
  for (const item of fs.readdirSync(shell)) {
    if (item.startsWith('.') || blocked.has(item)) continue;
    copy(path.join(shell,item),path.join(target,item),p => {
      if (blocked.has(path.relative(shell,p))) return false;
      if (fs.lstatSync(p).isSymbolicLink()) {
        if (path.isAbsolute(fs.readlinkSync(p)) || !isBelow(shell,fs.realpathSync(p))) throw Error('外部链接不允许复制：' + p);
      }
      return true;
    });
  }
  for (const name of ['out','package.json','product.json','extensions/allde','extensions/allde-cloud']) copy(path.join(src,name),path.join(out,name));
  for (const opt of ['resources','extensions/vscode-language-pack-zh-hans']) {
    const sOpt = path.join(src, opt), dOpt = path.join(out, opt);
    if (fs.existsSync(sOpt)) {
      fs.rmSync(dOpt, { recursive: true, force: true });
      copy(sOpt, dOpt);
    }
  }
  for (const name of ['cloud-server/resident','web-shim','resident-kit.json']) {
    const file = path.join(target,name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    copy(path.join(kit,name),file);
  }
  for (const opt of ['cloud-server/server.cjs','cloud-server/lib']) {
    const srcOpt = path.join(kit, opt);
    if (fs.existsSync(srcOpt)) {
      const file = path.join(target, opt);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      copy(srcOpt, file);
    }
  }
  if (binary !== 'allde') {
    if (fs.existsSync(path.join(target,'allde'))) throw Error('基础目录中已存在 allde，拒绝覆盖');
    fs.renameSync(path.join(target,binary),path.join(target,'allde'));
  }
  fs.chmodSync(path.join(target,'allde'),0o755);
  console.log('已组装 Linux 工作台，尚未启动：' + target + '。请检查沙箱、原生依赖和虚拟显示服务。');
}
try { assemble(process.argv[2],process.argv[3]); }
catch (error) { console.error(error.message); process.exitCode = 1; }
