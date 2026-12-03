#!/usr/bin/env node
/*
 * 统一品牌名控制：改 branding.json 的 name / id，下次 update 自动把源码里旧品牌名的
 * 全部写法（文件内容 + 文件/目录名 + vendor/base）换成新名字。
 * 当前已应用的品牌记在 branding.lock.json；两者相同则什么都不做。
 *
 *   node scripts/rebrand.cjs            # 按 branding.json 执行
 *   node scripts/rebrand.cjs --dry      # 只统计，不改文件
 *
 * 不会改：VS Code 自带的 openCodeEditor 等 API 名；读取第三方 “OpenCode CLI”
 * （~/.config/opencode/opencode.json）的兼容导入；二进制文件。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const root = path.resolve(process.env.ALLDE_REBRAND_ROOT || path.join(__dirname, '..'));
const dry = process.argv.includes('--dry');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

const brand = readJson(process.env.ALLDE_REBRAND_CONFIG || path.join(root, 'branding.json'), null);
if (!brand || !brand.name || !brand.id) { console.log('[rebrand] branding.json missing name/id, skip'); process.exit(0); }
const lockFile = process.env.ALLDE_REBRAND_LOCK || path.join(root, 'branding.lock.json');
const lock = readJson(lockFile, { name: 'OpenCode', id: 'opencode' });
if (lock.name === brand.name && lock.id === brand.id) { console.log(`[rebrand] brand unchanged (${brand.name})`); process.exit(0); }

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const lc1 = s => s.charAt(0).toLowerCase() + s.slice(1);
function forms(name, id) {
  return { lower: id.toLowerCase(), pascal: name, upper: id.toUpperCase(), camel: lc1(name), capital: cap(id.toLowerCase()) };
}
const F = forms(lock.name, lock.id), T = forms(brand.name, brand.id);
if (F.lower !== F.pascal.toLowerCase()) throw Error('lock name/id mismatch');
const table = new Map([[F.lower, T.lower], [F.pascal, T.pascal], [F.upper, T.upper], [F.camel, T.camel], [F.capital, T.capital]]);
const odd = new Map();
function mapWord(m) {
  if (table.has(m)) return table.get(m);
  odd.set(m, (odd.get(m) || 0) + 1);
  return m === m.toLowerCase() ? T.lower : m === m.toUpperCase() ? T.upper : T.pascal;
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tokenRe = new RegExp(esc(F.lower), 'gi');

// 精确的整串替换（如 GitHub 仓库地址），先于通用替换
const special = Object.entries(brand.replace || {});
// 受保护片段：原样保留
const protect = [
  /[A-Za-z_]*[oO]pen[cC]ode[Ee]ditor(?!AreaDock)[A-Za-z_]*/g,            // VS Code API: openCodeEditor / doOpenCodeEditor…
  /"OpenCode CLI[^"\n]*"/g,                                               // 第三方 OpenCode CLI 的导入来源名
  /["']\.config["'],\s*["']opencode["'],\s*["'](?:opencode|config)\.json["']/g, // ~/.config/opencode/*.json
  /\.config[\\/]+opencode\b/g,
  ...(brand.protect || []).map(s => new RegExp(s, 'g'))
];
function transform(text) {
  if (!tokenRe.test(text) && !special.some(([a]) => text.includes(a))) return null;
  tokenRe.lastIndex = 0;
  for (const [a, b] of special) text = text.split(a).join(b);
  const keep = [];
  let t = text;
  if (F.lower === 'opencode') for (const re of protect) t = t.replace(re, m => { keep.push(m); return `\u0000P${keep.length - 1}\u0000`; });
  t = t.replace(tokenRe, mapWord);
  t = t.replace(/\u0000P(\d+)\u0000/g, (_, i) => keep[+i]);
  return t === text ? null : t;
}

const BIN = /\.(png|jpe?g|gif|webp|ico|icns|bmp|exe|dll|node|pak|bin|dat|woff2?|ttf|otf|eot|zip|7z|gz|tgz|xz|asar|wasm|pdb|lib|so|dylib|mp3|mp4|wav|webm|ogg|pdf|vsix|db|sqlite|vscdb|onnx|pt|model|ttc|cur|psd|jar|class|pyc|map)$/i;
function isText(buf) { const n = Math.min(buf.length, 8000); for (let i = 0; i < n; i++) if (buf[i] === 0) return false; return true; }

// 文件清单：git 跟踪文件 + vendor/base（不进 git 的固定底座）
const tracked = cp.execFileSync('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 1 << 28 }).toString('utf8').split('\0').filter(Boolean);
const extra = [];
(function walk(rel) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    const r = rel + '/' + e.name;
    if (e.isDirectory()) walk(r); else extra.push(r);
  }
})('vendor/base');
const SKIP = /^(\.git\/|node_modules\/|toolchain\/node_modules\/|upstream\/)/;
const include = (brand.include || []).map(s => new RegExp(s));
const dirty = new Set(process.argv.includes('--skip-dirty') ? cp.execFileSync('git', ['status', '--porcelain', '-z'], { cwd: root }).toString('utf8').split('\0').filter(Boolean).map(l => l.slice(3)) : []);
const files = [...new Set([...tracked, ...extra])].filter(f => !SKIP.test(f) && !dirty.has(f) && (!include.length || include.some(re => re.test(f))));

let changedFiles = 0, hits = 0;
for (const rel of files) {
  if (BIN.test(rel)) continue;
  const abs = path.join(root, rel);
  let buf; try { const st = fs.statSync(abs); if (!st.isFile() || st.size > 40 << 20) continue; buf = fs.readFileSync(abs); } catch { continue; }
  if (!isText(buf)) continue;
  const text = buf.toString('utf8');
  const out = transform(text);
  if (out == null) continue;
  hits += (text.match(tokenRe) || []).length; tokenRe.lastIndex = 0;
  changedFiles++;
  if (!dry) fs.writeFileSync(abs, out);
}

// 路径改名（文件级；目录随之创建，旧空目录删除）
const renames = [];
for (const rel of files) {
  const nrel = rel.split('/').map(seg => { tokenRe.lastIndex = 0; return tokenRe.test(seg) ? (tokenRe.lastIndex = 0, seg.replace(tokenRe, mapWord)) : seg; }).join('/');
  if (nrel !== rel) renames.push([rel, nrel]);
}
tokenRe.lastIndex = 0;
const trackedSet = new Set(tracked);
if (!dry) {
  const gitOld = [], gitNew = [];
  for (const [a, b] of renames) {
    const A = path.join(root, a), B = path.join(root, b);
    if (!fs.existsSync(A)) continue;
    fs.mkdirSync(path.dirname(B), { recursive: true });
    if (fs.existsSync(B)) fs.rmSync(B, { force: true });
    fs.renameSync(A, B);
    if (trackedSet.has(a)) { gitOld.push(a); gitNew.push(b); }
    let d = path.dirname(A);
    while (d.startsWith(root) && d !== root) { try { fs.rmdirSync(d); } catch { break; } d = path.dirname(d); }
  }
  // 只登记本次改名涉及的路径
  const chunk = (arr, n) => arr.reduce((o, x, i) => (i % n ? o[o.length - 1].push(x) : o.push([x]), o), []);
  for (const c of chunk(gitOld, 200)) cp.execFileSync('git', ['rm', '-q', '--cached', '--', ...c], { cwd: root });
  for (const c of chunk(gitNew, 200)) cp.execFileSync('git', ['add', '--', ...c], { cwd: root });
  fs.writeFileSync(lockFile, JSON.stringify({ name: brand.name, id: brand.id }, null, 2) + '\n');
}
const report = { from: lock, to: { name: brand.name, id: brand.id }, dry, files: files.length, changedFiles, hits, renamed: renames.length, oddCasings: Object.fromEntries(odd) };
const repDir = process.env.ALLDE_REBRAND_REPORTS || path.join(root, 'reports');
fs.mkdirSync(repDir, { recursive: true });
fs.writeFileSync(path.join(repDir, dry ? 'rebrand-dry.json' : 'rebrand-last.json'), JSON.stringify({ ...report, renames: renames.slice(0, 5000) }, null, 2));
console.log('[rebrand]', JSON.stringify(report));
if (!dry) cp.execFileSync(process.execPath, [path.join(__dirname, 'refresh-manifests.cjs')], { stdio: 'inherit', env: { ...process.env, ALLDE_REBRAND_ROOT: root } });
