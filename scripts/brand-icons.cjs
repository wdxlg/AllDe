#!/usr/bin/env node
/*
 * 统一图标控制。所有图标只认 assets/branding/ 这一处：
 *   - branding.json 的 "icon"：主图标 SVG。换了它，下次 update 自动重新渲染所有 PNG / ICO。
 *   - assets/branding/icons.json：每个图标文件要发到哪些位置（exe、任务栏、磁贴、水印、网页等）。
 *   - assets/branding/variants/：单色水印、logo 等不能从主图标直接得出的变体，直接替换文件即可。
 * 执行顺序：渲染（主图标变了才做）→ 把图标发到源码里各个位置 → 给构建产物的 exe 换图标、
 * 写版本信息里的产品名、设置开始菜单磁贴底色。幂等。
 */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const root = process.env.ALLDE_RECOVERY_ROOT || path.resolve(__dirname, '..');
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const brand = readJson(path.join(root, 'branding.json'));
const bdir = path.join(root, 'assets', 'branding');
const manFile = path.join(bdir, 'icons.json');
const man = readJson(manFile);
const master = path.join(root, brand.icon);
if (!fs.existsSync(master)) throw Error('branding.json icon missing: ' + brand.icon);

// 1) 主图标变了 → 重新渲染 PNG / ICO
function pngIco(pngs) { // ICO 里直接嵌 PNG
  const head = Buffer.alloc(6 + 16 * pngs.length); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let off = head.length; const bodies = [];
  pngs.forEach(([size, buf], i) => { const o = 6 + 16 * i; head[o] = size >= 256 ? 0 : size; head[o + 1] = size >= 256 ? 0 : size; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(buf.length, o + 8); head.writeUInt32LE(off, o + 12); off += buf.length; bodies.push(buf); });
  return Buffer.concat([head, ...bodies]);
}
const masterHash = sha(master);
if (man.masterHash !== masterHash) {
  let Resvg;
  try { ({ Resvg } = require(path.join(root, 'toolchain', 'node_modules', '@resvg', 'resvg-js'))); } catch { throw Error('主图标已更换，需要渲染器：cd toolchain && npm install'); }
  const svg = fs.readFileSync(master);
  const render = size => Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: size }, background: 'rgba(0,0,0,0)' }).render().asPng());
  for (const r of man.renders) {
    const out = path.join(bdir, r.out);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, r.ico ? pngIco(r.ico.map(s => [s, render(s)])) : render(r.size));
  }
  man.masterHash = masterHash;
  fs.writeFileSync(manFile, JSON.stringify(man, null, 2) + '\n');
  console.log('[brand-icons] rendered', man.renders.length, 'files from', brand.icon);
}

// 2) 发到源码里的各个位置
let copied = 0; const changedTargets = [];
for (const [src, targets] of Object.entries(man.targets)) {
  const s = src === '@master' ? master : path.join(bdir, src);
  if (!fs.existsSync(s)) throw Error('branding source missing: ' + src);
  const h = sha(s);
  for (const t of targets) {
    const d = path.join(root, t);
    if (fs.existsSync(d) && sha(d) === h) continue;
    fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(s, d); copied++; changedTargets.push(t);
  }
}
if (changedTargets.some(t => t.startsWith('recovered/web-remote-ui/')) && fs.existsSync(path.join(root, 'scripts', 'gen-web-remote-ui.cjs')))
  cp.execFileSync(process.execPath, [path.join(root, 'scripts', 'gen-web-remote-ui.cjs')], { cwd: root, stdio: 'inherit' });
console.log('[brand-icons] source icons in place' + (copied ? ` (${copied} updated)` : ''));

// 3) 构建产物：exe 图标 + 版本信息里的名字 + 磁贴底色
const target = path.join(root, 'generated', 'source-build');
if (!fs.existsSync(target)) { console.log('[brand-icons] no build output yet, done'); process.exit(0); }
const exeName = brand.name + '.exe';
const exe = path.join(target, exeName);
if (!fs.existsSync(exe)) throw Error('Run build-recovered first: ' + exe);
const ico = path.join(bdir, man.exeIcon);
fs.copyFileSync(ico, path.join(target, brand.name + '.ico'));
const ve = path.join(target, brand.name + '.VisualElementsManifest.xml');
if (fs.existsSync(ve) && brand.tileBackground) {
  const text = fs.readFileSync(ve, 'utf8'), next = text.replace(/BackgroundColor="#[0-9A-Fa-f]{6}"/, `BackgroundColor="${brand.tileBackground}"`);
  if (next !== text) fs.writeFileSync(ve, next);
}
const stateFile = path.join(root, 'generated', 'brand-icons.json');
const want = sha(ico) + '|' + brand.name;
let state = {}; try { state = readJson(stateFile); } catch {}
if (state.want === want && state.exeHash === sha(exe)) { console.log('[brand-icons] exe already branded'); process.exit(0); }
if (process.platform !== 'win32') throw Error('Patching the exe needs Windows');
const rcedit = path.join(root, 'toolchain', 'node_modules', 'rcedit', 'bin', 'rcedit-x64.exe');
if (fs.existsSync(rcedit)) {
  cp.execFileSync(rcedit, [exe, '--set-icon', ico,
    '--set-version-string', 'ProductName', brand.name, '--set-version-string', 'FileDescription', brand.name,
    '--set-version-string', 'InternalName', exeName, '--set-version-string', 'OriginalFilename', exeName,
    '--set-version-string', 'CompanyName', brand.name, '--set-version-string', 'LegalCopyright', brand.name], { stdio: 'inherit' });
} else { // 退路：只换图标
  const tool = path.join(root, 'generated', 'tools', 'set-exe-icon.exe'), src = path.join(bdir, 'set-exe-icon.cs');
  if (!fs.existsSync(tool)) { fs.mkdirSync(path.dirname(tool), { recursive: true }); cp.execFileSync(path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/optimize', '/out:' + tool, src], { stdio: 'inherit' }); }
  cp.execFileSync(tool, [exe, ico], { stdio: 'inherit' });
  console.log('[brand-icons] rcedit missing (cd toolchain && npm install): exe version strings not renamed');
}
fs.writeFileSync(stateFile, JSON.stringify({ want, exeHash: sha(exe), at: new Date().toISOString() }, null, 2) + '\n');
console.log('[brand-icons] exe branded:', exeName);
