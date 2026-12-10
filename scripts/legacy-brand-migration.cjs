#!/usr/bin/env node
/*
 * 旧品牌（OpenCode）→ 新品牌的一次性数据迁移。源码在 scripts/legacy-brand-migration.cjs；
 * 构建时由 scripts/embed-legacy-migration.cjs 嵌进主进程（006-main.js/module-0394.mjs），
 * 主进程启动时写到临时目录，用 ELECTRON_RUN_AS_NODE 同步执行。
 * 也可以单独运行：ELECTRON_RUN_AS_NODE=1 AllDe.exe legacy-brand-migration.cjs --app-root=<resources/app>
 * 全部成功后写标记文件，之后不再运行；有文件被占用（旧版还开着）时下次启动重试。
 * 只动本软件自己的数据：设置键、扩展存储、数据目录、隧道凭据路径、工作区里本软件的 .xxx-project。
 * 不动第三方 OpenCode CLI（~/.config/opencode）和名为 opencode 的模型提供商。
 */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');

const LEGACY = { lower: 'opencode', pascal: 'OpenCode', upper: 'OPENCODE', capital: 'Opencode' };
const NEW = { lower: 'allde', pascal: 'AllDe', upper: 'ALLDE', capital: 'Allde' };
const mapCase = m => m === LEGACY.pascal ? NEW.pascal : m === LEGACY.upper ? NEW.upper : m === LEGACY.capital ? NEW.capital : m === m.toLowerCase() ? NEW.lower : NEW.pascal;
const legacyRe = /opencode/gi;

const isWin = process.platform === 'win32';
const home = os.homedir();
const roaming = isWin ? (process.env.APPDATA || path.join(home, 'AppData', 'Roaming')) : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support') : (process.env.XDG_CONFIG_HOME || path.join(home, '.config'));
const local = isWin ? (process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')) : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support') : (process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'));
const newRoaming = path.join(roaming, NEW.pascal);
const marker = path.join(newRoaming, '.legacy-brand-migrated.json');
const log = [];
let failed = 0;
const exists = p => { try { fs.lstatSync(p); return true; } catch { return false; } };
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// 持久化数据里的格式标识（"format": "opencode.xxx"）改为新名，否则规则/检查点读取报 RULES_SCHEMA_UNSUPPORTED。单独标记，老用户也会补跑一次。
// 必须在目录搬迁之后执行（v1 在搬迁前跑，旧数据目录还没改名就记了标记，规则库留着旧格式名）；v2 标记让已迁移过的机器补跑。
const fmtMarker = path.join(newRoaming, '.legacy-brand-formats.v2.json');
function runFormatPass() {
  if (exists(fmtMarker) && !process.argv.includes('--force')) return;
  try {
    const loc = readJson(path.join(newRoaming, 'data-location.json'));
    const argHubs = (process.argv.find(a => a.startsWith('--hub=')) || '').slice(6).split(';').filter(Boolean);
    const argApp = process.argv.find(a => a.startsWith('--app-dir='));
    const roots = [...new Set([loc && loc.dataRoot, newRoaming, path.join(local, NEW.pascal), ...argHubs, argApp && path.join(argApp.slice(10), 'data')].filter(r => typeof r === 'string' && exists(r)).map(r => path.resolve(r)))];
    const fmtRe = new RegExp('("format"\\s*:\\s*")' + LEGACY.lower + '\\.', 'g');
    let n = 0;
    const walk = (d, depth) => {
      if (depth > 10) return;
      let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of es) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) { if (!/^(node_modules|\.git|CachedData|Cache|GPUCache|Code Cache)$/.test(e.name) && !e.name.includes('pre-allde-format')) walk(f, depth + 1); continue; }
        if (!e.isFile() || !e.name.endsWith('.json')) continue;
        try {
          if (fs.statSync(f).size > 20 * 1024 * 1024) continue;
          const t = fs.readFileSync(f, 'utf8'); const nt = t.replace(fmtRe, '$1' + NEW.lower + '.');
          if (nt !== t) { const tmp = f + '.tmp-brand'; fs.writeFileSync(tmp, nt); fs.renameSync(tmp, f); n++; }
        } catch {}
      }
    };
    for (const r of roots) walk(r, 0);
    fs.mkdirSync(newRoaming, { recursive: true });
    fs.writeFileSync(fmtMarker, JSON.stringify({ files: n, roots, at: new Date().toISOString() }, null, 2));
    log.push('formats: ' + n + ' files');
  } catch (e) { log.push('formats failed: ' + (e && e.message)); }
}
if (exists(marker) && !process.argv.includes('--force')) { runFormatPass(); process.exit(0); }
// 旧版还在运行时不迁移（目录被占用会迁一半），下次启动再试
if (isWin && !process.argv.includes('--force')) {
  try { if (/OpenCode\.exe/i.test(cp.execFileSync('tasklist', ['/FI', 'IMAGENAME eq OpenCode.exe', '/NH'], { encoding: 'utf8', windowsHide: true }))) { console.log(JSON.stringify({ skipped: 'legacy app running' })); process.exit(0); } } catch {}
}

function mv(a, b, critical = true) {
  if (!a || !exists(a)) return false;
  if (exists(b)) { log.push(`skip (target exists) ${a} -> ${b}`); return false; }
  for (let i = 0; i < 5; i++) {
    try { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.renameSync(a, b); log.push(`moved ${a} -> ${b}`); return true; }
    catch (e) {
      if (e.code === 'EXDEV') { try { fs.cpSync(a, b, { recursive: true }); fs.rmSync(a, { recursive: true, force: true }); log.push(`copied ${a} -> ${b}`); return true; } catch (e2) { e = e2; } }
      if (i === 4) { log.push(`FAILED ${a} -> ${b}: ${e.code || e.message}`); if (critical) failed++; return false; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400);
    }
  }
  return false;
}

// 本软件自己的路径写法（文本里出现时改成新名字）
const pathRes = [
  /([\\/]|^|["'])(OpenCode)(-Data|-Skills|-Tools|-Source)\b/g,
  /([\\/])(\.opencode)(-shared|-project|-server)?(?=[\\/"'\s]|$)/g,
  /(AppData[\\/]+(?:Local|Roaming)[\\/]+)(OpenCode)\b/g,
  /(Application Support[\\/]+)(OpenCode)\b/g,
  /([A-Za-z]:[\\/]+)(opencode)(?=[\\/"'])/gi,
  /(globalStorage[\\/]+)(opencode\.opencode)/g,
];
function fixPaths(text) {
  let t = text;
  for (const re of pathRes) t = t.replace(re, (...m) => m[0].replace(legacyRe, mapCase));
  return t;
}
function rewriteFile(f, fn) {
  try { const s = fs.readFileSync(f, 'utf8'); const n = fn(s); if (n !== s) { fs.writeFileSync(f, n); log.push('rewrote ' + f); } } catch {}
}
const settingsFix = s => fixPaths(s.replace(/"(-?)opencode\.(?=[A-Za-z])/g, '"$1allde.'));
function fixTextFilesIn(dir, depth = 0) {
  if (!exists(dir) || depth > 1) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isFile() && /\.(json|jsonc|ya?ml|toml|ini|txt|cmd|ps1|md)$/i.test(e.name) && fs.statSync(p).size < 2 << 20) rewriteFile(p, fixPaths);
    else if (e.isDirectory() && depth < 1 && !/^(Cache|Code Cache|GPUCache|CachedData|logs|tmp|extensions|skills|shadow-git)$/i.test(e.name)) fixTextFilesIn(p, depth + 1);
  }
}

// 1) 程序目录、家目录里的本软件目录
mv(path.join(roaming, LEGACY.pascal), newRoaming);
mv(path.join(local, LEGACY.pascal), path.join(local, NEW.pascal));
for (const suf of ['', '-shared', '-project', '-server']) mv(path.join(home, '.opencode' + suf), path.join(home, '.' + NEW.lower + suf));
if (isWin) for (const d of ['OpenCodeAssistantSources', 'OpenCodeWorkspaceMcp']) mv(path.join(local, d), path.join(local, d.replace(legacyRe, mapCase)), false);
mv(path.join(path.dirname(local), 'LocalLow', LEGACY.pascal), path.join(path.dirname(local), 'LocalLow', NEW.pascal), false);

// 1b) 旧格式标记：共享技能指针的 kind 与 Bridge 任务历史的 format 改成新名字（读取端也兼容旧名）
rewriteFile(path.join(home, '.' + NEW.lower, 'shared-skills.json'), (t) => t.replace(/"opencode-shared-skills"/g, '"allde-shared-skills"'));

// 2) 统一数据中心（data-location.json 指向的目录）
const ptr = path.join(newRoaming, 'data-location.json');
const p = readJson(ptr);
let hub = null;
if (p && typeof p.dataRoot === 'string') {
  const oldRoot = p.dataRoot, nr = fixPaths(oldRoot);
  if (nr !== oldRoot) { if (mv(oldRoot, nr) || (exists(nr) && !exists(oldRoot))) p.dataRoot = nr; }
  if (typeof p.defaultDataRoot === 'string') p.defaultDataRoot = fixPaths(p.defaultDataRoot);
  try { fs.writeFileSync(ptr, JSON.stringify(p, null, 2)); } catch {}
  hub = p.dataRoot;
}
if (!hub) hub = path.join(local, NEW.pascal, 'Data');
const extraHubs = (process.argv.find(a => a.startsWith('--hub=')) || '').slice(6).split(';').filter(Boolean);

function migrateUserData(ud) {
  if (!exists(ud)) return;
  for (const f of ['opencode-cache-build', 'opencode-gpu-watchdog-ready-to-show', 'opencode-startup.log']) mv(path.join(ud, f), path.join(ud, f.replace(legacyRe, mapCase)), false);
  const user = path.join(ud, 'User');
  mv(path.join(user, 'globalStorage', 'opencode.opencode'), path.join(user, 'globalStorage', 'allde.allde'));
  for (const f of ['settings.json', 'keybindings.json', 'tasks.json', 'mcp.json']) rewriteFile(path.join(user, f), settingsFix);
  const profiles = path.join(user, 'profiles');
  if (exists(profiles)) for (const pr of fs.readdirSync(profiles)) for (const f of ['settings.json', 'keybindings.json']) rewriteFile(path.join(profiles, pr, f), settingsFix);
  const dbs = [path.join(user, 'globalStorage', 'state.vscdb')];
  const ws = path.join(user, 'workspaceStorage');
  if (exists(ws)) for (const w of fs.readdirSync(ws)) {
    const wd = path.join(ws, w);
    mv(path.join(wd, 'opencode.opencode'), path.join(wd, 'allde.allde'), false);
    dbs.push(path.join(wd, 'state.vscdb'));
    const meta = readJson(path.join(wd, 'workspace.json'));
    const uri = meta && (meta.folder || meta.workspace);
    if (typeof uri === 'string' && uri.startsWith('file:///')) {
      let folder = decodeURIComponent(uri.slice(8)); if (!isWin) folder = '/' + folder;
      if (meta.folder) migrateWorkspace(folder.replace(/\//g, path.sep));
    }
  }
  migrateDbs(dbs.filter(exists));
}

// 工作区里本软件的东西：.opencode-project 整个改名；.opencode/ 里只搬本软件用的项（其余可能属于第三方 OpenCode CLI）
const OUR_ITEMS = ['approvals.json', 'verify.json', 'shadow-git', 'checkpoint-forks', 'worktrees', 'worktrees.json', 'multimodel-worktrees', 'images', 'hooks.json', 'rules', 'tools', 'commands'];
const seenWs = new Set();
function migrateWorkspace(folder) {
  const key = folder.toLowerCase(); if (seenWs.has(key) || !exists(folder)) return; seenWs.add(key);
  mv(path.join(folder, '.opencode-project'), path.join(folder, '.' + NEW.lower + '-project'), false);
  const od = path.join(folder, '.opencode'), nd = path.join(folder, '.' + NEW.lower);
  if (!exists(od)) return;
  for (const it of OUR_ITEMS) mv(path.join(od, it), path.join(nd, it), false);
  try { if (!fs.readdirSync(od).length) fs.rmdirSync(od); } catch {}
}

// state.vscdb：把本软件的键（扩展 ID、设置/命令前缀、视图 ID）改名；加密的密钥值原样搬
function migrateDbs(dbs) {
  if (!dbs.length) return;
  const ar = process.argv.find(a => a.startsWith('--app-root='));
  const appRoot = ar ? ar.slice(11) : path.resolve(__dirname);
  let sqlitePath = null;
  for (const c of [path.join(appRoot, 'node_modules.asar', '@vscode', 'sqlite3'), path.join(appRoot, 'node_modules', '@vscode', 'sqlite3')]) { try { require.resolve(c); sqlitePath = c; break; } catch {} }
  if (!sqlitePath) { log.push('sqlite not found, state keys not migrated'); return; }
  const job = { sqlitePath, dbs };
  const code = `
const {sqlitePath,dbs}=JSON.parse(process.argv[1]);const sqlite3=require(sqlitePath);
const map=m=>m==='OpenCode'?'AllDe':m==='OPENCODE'?'ALLDE':m==='Opencode'?'Allde':m===m.toLowerCase()?'allde':'AllDe';
const fixKey=k=>k.replace(/opencode/gi,map);
const fixVal=v=>typeof v==='string'?v.replace(/(extension\\.|["'\\s:,(])opencode(?=[.\\-"])/g,(m,a)=>a+'allde'):v;
(async()=>{let n=0;for(const f of dbs){await new Promise(res=>{const db=new sqlite3.Database(f,e=>{if(e)return res();
db.all("SELECT key,value FROM ItemTable WHERE key LIKE '%opencode%' OR value LIKE '%extension.opencode%'",(e,rows)=>{if(e||!rows)return db.close(res);
db.serialize(()=>{db.run('BEGIN');for(const r of rows){const nk=fixKey(r.key);const nv=/^(workbench\\.|views?\\.|memento\\/)/.test(nk)?fixVal(r.value):r.value;
if(nk!==r.key){db.run('INSERT OR IGNORE INTO ItemTable(key,value) VALUES(?,?)',[nk,nv]);db.run('DELETE FROM ItemTable WHERE key=?',[r.key]);n++;}else if(nv!==r.value){db.run('UPDATE ItemTable SET value=? WHERE key=?',[nv,r.key]);n++;}}
db.run('COMMIT',()=>db.close(res));});});});});}console.log('keys '+n);})();`;
  try {
    const out = cp.execFileSync(process.execPath, ['-e', code, JSON.stringify(job)], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 120000 }).toString().trim();
    log.push('state db: ' + out);
  } catch (e) { log.push('state db FAILED: ' + (e.message || e)); failed++; }
}

for (const h of [hub, ...extraHubs]) {
  if (!exists(h)) continue;
  for (const [a, b] of [['.opencode', '.allde'], ['opencode-usage', 'allde-usage']]) mv(path.join(h, a), path.join(h, b), false);
  migrateUserData(path.join(h, 'user-data'));
  const ph = path.join(h, '.preview-hub');
  if (exists(ph)) { for (const [a, b] of [['.opencode', '.allde'], ['opencode-usage', 'allde-usage']]) mv(path.join(ph, a), path.join(ph, b), false); migrateUserData(path.join(ph, 'user-data')); }
  const prof = path.join(h, 'web-shim', 'profile');
  if (exists(prof)) { mv(path.join(prof, 'home', '.opencode'), path.join(prof, 'home', '.' + NEW.lower), false); mv(path.join(prof, 'local', LEGACY.pascal), path.join(prof, 'local', NEW.pascal), false); }
  fixTextFilesIn(h);
}
// 便携版 / 安装目录旁的 data
const appDir = process.argv.find(a => a.startsWith('--app-dir='));
if (appDir) { const d = path.join(appDir.slice(10), 'data'); if (exists(d)) { migrateUserData(path.join(d, 'user-data')); fixTextFilesIn(d); } }

// 家目录里的隧道 / 桥接配置里写死的路径
fixTextFilesIn(path.join(home, '.' + NEW.lower));
fixTextFilesIn(newRoaming);
for (const h of [path.join(home, '.' + NEW.lower + '-project')]) if (exists(h)) migrateWorkspace(path.dirname(h));

// 3) 环境变量 OPENCODE_* → ALLDE_*（Windows 用户环境）
if (isWin && !process.argv.includes('--no-registry')) {
  try {
    const out = cp.execFileSync('reg', ['query', 'HKCU\\Environment'], { encoding: 'utf8' });
    for (const line of out.split(/\r?\n/)) {
      const m = line.match(/^\s+(\S+)\s+(REG_\w+)\s+(.*)$/); if (!m) continue;
      const [, name, type, val] = m; const nv = fixPaths(val);
      if (/^OPENCODE_/i.test(name)) { cp.execFileSync('reg', ['add', 'HKCU\\Environment', '/v', name.replace(legacyRe, mapCase), '/t', type, '/d', nv, '/f']); cp.execFileSync('reg', ['delete', 'HKCU\\Environment', '/v', name, '/f']); log.push('env ' + name); }
      else if (nv !== val && name.toLowerCase() !== 'path') { cp.execFileSync('reg', ['add', 'HKCU\\Environment', '/v', name, '/t', type, '/d', nv, '/f']); log.push('env path ' + name); }
    }
  } catch {}
}

runFormatPass();
try {
  fs.mkdirSync(newRoaming, { recursive: true });
  fs.appendFileSync(path.join(newRoaming, 'legacy-brand-migration.log'), `[${new Date().toISOString()}] failed=${failed}\n${log.join('\n')}\n`);
  if (!failed) fs.writeFileSync(marker, JSON.stringify({ from: LEGACY.pascal, to: NEW.pascal, at: new Date().toISOString() }, null, 2));
} catch {}
console.log(JSON.stringify({ failed, steps: log.length }));
