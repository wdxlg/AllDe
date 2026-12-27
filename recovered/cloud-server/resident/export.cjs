'use strict';
// Offline export, from an installed AllDe directory. Never walk a desktop user
// profile. In particular, do not tar the install folder including data/.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const digest = b => crypto.createHash('sha256').update(b).digest('hex');

function shouldSkipLinuxResidentFile(name, omitRea = false) {
  if (/\.(?:js|cjs|mjs|ts|css)\.map$/i.test(name) || /\.pdb$/i.test(name)) return true;
  if (name.startsWith('resources/app/extensions/allde/')) {
    const sub = name.slice('resources/app/extensions/allde/'.length);
    if (omitRea && sub.startsWith('defaults/rea-backend/')) return true;
    if (
      sub.startsWith('runtime/git/') ||
      sub.startsWith('runtime/bin/') ||
      sub.startsWith('runtime/brush/') ||
      sub.startsWith('runtime/winctl/') ||
      sub.startsWith('runtime/hark-asr/') ||
      sub.startsWith('proxy-core/') ||
      sub.startsWith('vendor/hark-asr/') ||
      sub.startsWith('defaults/rea-backend/vendor/native/windows/') ||
      sub.startsWith('defaults/rea-backend/node_modules/@lydell/node-pty-win32-')
    ) return true;
    if (/\.(?:exe|dll|cmd|bat|vbs|ps1)$/i.test(sub)) return true;
  }
  return false;
}

function exportKit(platform, destination, opts = {}) {
  if (!['windows','linux'].includes(platform) || !destination) throw Error('用法：node cloud-server/resident/export.cjs windows|linux <新的空目录路径> [--omit-rea]');
  const omitRea = Boolean(opts.omitRea);
  const release = JSON.parse(fs.readFileSync(path.join(root, 'ALLDE-RELEASE.json'), 'utf8'));
  if (release.protocol !== 'allde-dir-v1' || !Array.isArray(release.files)) throw Error('需要桌面运行版发布清单');
  const target = path.resolve(destination);
  const rel = path.relative(root, target);
  if (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+path.sep)) throw Error('请将新目录放在运行版之外');
  fs.mkdirSync(target, { mode: 0o700 }); // Fail on existing destination, even if empty.
  let count = 0;
  const shipped = new Set();
  for (const row of release.files) {
    const name = row.path.replace(/\\/g, '/');
    if (name.startsWith('/') || name.includes(':') || name.split('/').some(n => !n || n === '..' || n === '.')) throw Error('发布清单中含无效路径');
    if (/^(?:data|user-data|\.recovery-profile|profile|\.allde|\.git|logs|extensions)\//i.test(name)) continue;
    if (platform === 'linux') {
      if (!/^(?:cloud-server\/(?:resident\/|lib\/|server\.cjs$)|web-shim\/(?!test\/|launch\/)|resources\/app\/(?:out\/|product\.json$|package\.json$|resources\/|extensions\/(?:allde(?:-cloud)?\/|vscode-language-pack-zh-hans\/)))/.test(name)) continue;
      if (shouldSkipLinuxResidentFile(name, omitRea)) continue;
    }
    const src = path.join(root, name), dst = path.join(target, name);
    if (!fs.lstatSync(src).isFile()) throw Error('发布文件无效：' + name);
    const content = fs.readFileSync(src);
    if (digest(content) !== row.sha256) throw Error('文件与发布清单不符：' + name + '，请重新打包后导出到新目录');
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, content, { flag:'wx' });
    shipped.add(name);
    count++;
  }
  for (const item of ['cloud-server/resident/host.cjs','web-shim/server.cjs','resources/app/extensions/allde/dist/extension.js','resources/app/out/main.js',platform === 'linux' ? 'cloud-server/resident/assemble-linux.cjs' : 'AllDe.exe']) {
    if (!shipped.has(item)) throw Error('运行版缺少 ' + item);
  }
  const info = {platform, packageId:release.packageId, version:release.version, sourceCommit:release.sourceCommit};
  fs.writeFileSync(path.join(target,'resident-kit.json'), JSON.stringify(info, null, 2), { flag:'wx' });
  console.log('常驻工作台导出完成：', target, platform, count, '个受管文件；未导出用户配置。');
}
if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    const omitRea = args.includes('--omit-rea');
    const pos = args.filter(a => a !== '--omit-rea');
    exportKit(pos[0], pos[1], { omitRea });
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { exportKit, shouldSkipLinuxResidentFile };
