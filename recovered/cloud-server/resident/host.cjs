'use strict';
// One foreground desktop per dedicated server account. The service manager, not
// a browser, owns this process. Never feed the desktop arguments from HTTP.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const win = process.platform === 'win32';
const home = path.join(os.homedir(), '.allde-resident');
const configFile = path.join(home, 'host.json');
const secretFile = path.join(home, 'web.key');
const root = path.resolve(__dirname, '../..');

function privateHome() {
  if (process.getuid?.() === 0) throw Error('请以独立普通用户运行常驻工作台，不要使用 root');
  if (!win) process.umask(0o077);
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(home);
  if (!st.isDirectory() || (!win && (st.uid !== process.getuid() || (st.mode & 0o077)))) throw Error('常驻数据目录必须为当前用户私有：' + home);
}
function check(c) {
  if (!c || c.format !== 1 || !Number.isInteger(c.port) || c.port < 1024 || c.port > 65535) throw Error('无效的常驻配置或端口');
  if (!path.isAbsolute(c.folder) || !fs.statSync(c.folder).isDirectory()) throw Error('工作区必须是已存在的绝对目录');
  const dir = fs.realpathSync(c.folder);
  for (const protectedPath of [home, root]) {
    const base = fs.realpathSync(protectedPath);
    const inside = (p, q) => { const rel = path.relative(p, q); return !rel || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+path.sep)); };
    if (inside(base, dir) || inside(dir, base)) throw Error('工作区不得包含程序或常驻配置目录，也不能位于其中');
  }
  if (c.origin) {
    const u = new URL(c.origin);
    if (u.protocol !== 'https:' || u.origin !== c.origin || u.username || u.password) throw Error('请输入独立的 HTTPS 来源，如 https://ide.example.com，不含路径或尾部斜线');
  }
  if (c.publicHost !== undefined && c.publicHost !== '') {
    const ph = String(c.publicHost).trim().replace(/^\[|\]$/g, '');
    if (!/^[a-zA-Z0-9.:-]+$/.test(ph)) throw Error('无效的公网主机地址');
  }
}
function readConfig() {
  const c = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  check(c);
  return c;
}
function init(folder, port, origin, publicHost) {
  if (!folder) throw Error('用法：node host.cjs init <服务器项目目录> [端口] [HTTPS 来源] [公网主机]');
  const cleanPub = publicHost ? String(publicHost).trim().replace(/^\[|\]$/g, '') : '';
  const c = {
    format: 1,
    folder: fs.realpathSync(folder),
    port: Number(port || 17891),
    origin: origin || '',
    ...(cleanPub ? { publicHost: cleanPub, publicAccess: true } : {})
  };
  check(c);
  if (fs.existsSync(configFile) || fs.existsSync(secretFile)) throw Error('已初始化，不覆盖原配置或访问口令。配置文件：' + configFile);
  const opts = { flag: 'wx', mode: 0o600 };
  fs.writeFileSync(secretFile, randomBytes(24).toString('hex') + '\n', opts);
  fs.writeFileSync(configFile, JSON.stringify(c, null, 2) + '\n', opts);
  console.log('常驻目录：' + home + '\n访问口令文件：' + secretFile + '（仅在服务器上私下查看）\n尚未启动。');
}
function resetKey() {
  const nextKey = randomBytes(24).toString('hex');
  const tmpFile = secretFile + '.tmp.' + process.pid;
  fs.writeFileSync(tmpFile, nextKey + '\n', { mode: 0o600 });
  fs.renameSync(tmpFile, secretFile);
  fs.chmodSync(secretFile, 0o600);
  console.log('OC_RES_NEW_KEY=' + nextKey);
}
function ensureLinuxEsmCompat() {
  if (process.platform !== 'linux') return;
  const targets = [
    path.join(root, 'resources/app/out/main.js'),
    path.join(root, 'resources/app/out/bootstrap-fork.js'),
    path.join(root, 'resources/app/out/cli.js'),
    path.join(root, 'resources/app/out/vs/code/electron-utility/sharedProcess/sharedProcessMain.js')
  ];
  const mapClause = (raw) => raw.split(',').map((s) => s.trim()).filter(Boolean).map((item) => {
    const m = /^([A-Za-z0-9_$]+)\s+as\s+([A-Za-z0-9_$]+)$/.exec(item);
    return m ? `${m[1]}: ${m[2]}` : item;
  }).join(', ');
  for (const file of targets) {
    try {
      if (!fs.existsSync(file)) continue;
      const src = fs.readFileSync(file, 'utf8');
      if (src.startsWith('/*__oc_linux_esm_v1__*/')) continue;
      let needsEl = false;
      let needsNm = false;
      const hoisted = [];
      let patched = src.replace(/^[ \t]*import\s+(?:([A-Za-z0-9_$]+)\s*,\s*)?\{([^}]+)\}\s*from\s*["']electron["'];?[ \t]*$/gm, (_all, defIdent, named) => {
        needsEl = true;
        if (defIdent) hoisted.push(`const ${defIdent} = __ocElCompat;`);
        hoisted.push(`const { ${mapClause(named)} } = __ocElCompat;`);
        return '// [oc-linux-esm] hoisted electron named import';
      });
      patched = patched.replace(/^[ \t]*import\s+\{([^}]*\bregisterHooks\b[^}]*)\}\s*from\s*["']node:module["'];?[ \t]*$/gm, (_all, named) => {
        needsNm = true;
        hoisted.push(`const { ${mapClause(named)} } = __ocNodeModCompat;`);
        return '// [oc-linux-esm] hoisted node:module import';
      });
      patched = patched.replace(/^([ \t]*)registerHooks\(\{/gm, '$1if (typeof registerHooks === "function") registerHooks({');
      if (needsEl || needsNm) {
        const header = [
          '/*__oc_linux_esm_v1__*/',
          ...(needsEl ? ['import __ocElCompat from "electron";'] : []),
          ...(needsNm ? ['import * as __ocNodeModCompat from "node:module";'] : []),
          ...hoisted,
          ''
        ].join('\n');
        fs.writeFileSync(file, header + patched, 'utf8');
      }
    } catch {}
  }
}
function run(c, supervise = false) {
  const [major,minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 14)) throw Error('常驻实例锁要求 Node.js 22.14 或更新版本');
  if (process.platform !== 'linux' && !win) throw Error('请使用 Windows 或已组装的 Linux 常驻工作台');
  const keyStat = fs.lstatSync(secretFile);
  if (!keyStat.isFile() || (!win && (keyStat.uid !== process.getuid() || (keyStat.mode & 0o077))) || !/^[a-f0-9]{48}$/.test(fs.readFileSync(secretFile,'utf8').trim())) throw Error('访问口令文件无效或权限过宽');

  // Native Full Web Workbench mode (web-shim + VS Code Remote Server):
  // Serves the exact latest desktop AllDe UI (with prebuilt br/gzip workbench.desktop.main.js),
  // uses < 180 MB RAM (zero headless Electron/Xvfb CPU overhead!), and boots in ~2 seconds!
  const shimEntry = path.join(root, 'web-shim', 'server.cjs');
  const useFullWebShim = c.mode !== 'desktop' && fs.existsSync(shimEntry);
  if (useFullWebShim) {
    const shimHome = path.join(home, 'web-shim');
    fs.mkdirSync(shimHome, { recursive: true, mode: 0o700 });
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (/^(?:VSCODE_|ELECTRON_RUN_AS_NODE|ALLDE_(?:FULL_WEB_|TURN_|CLOUD_|RESIDENT_|DATA_ROOT|AUTOMATION_HOME|SHARED_LOCALAPPDATA))/.test(k)) delete env[k];
    env.ALLDE_DATA_ROOT = path.join(home, 'profile');
    env.ALLDE_AUTOMATION_HOME = path.join(home, 'automation');
    fs.mkdirSync(env.ALLDE_DATA_ROOT, { recursive: true, mode: 0o700 });
    fs.mkdirSync(env.ALLDE_AUTOMATION_HOME, { recursive: true, mode: 0o700 });
    const listenHost = (c.publicAccess || c.publicHost) ? '0.0.0.0' : '127.0.0.1';
    const shimArgs = [
      shimEntry,
      '--host', listenHost,
      '--port', String(c.port || 17891),
      ...(listenHost !== '127.0.0.1' ? ['--allow-remote'] : []),
      '--no-loopback-login',
      '--same-origin-webviews',
      '--full-features',
      '--home', shimHome,
      '--folder', c.folder,
      '--locale', 'zh-cn',
      '--token-file', secretFile,
      '--ready-marker', 'allde-resident-v1',
      '--reconnection-grace-time', '86400'
    ];
    const name = 'allde-resident-' + require('node:crypto').createHash('sha256').update(home).digest('hex').slice(0,32);
    const guard = require('node:net').createServer(socket => socket.destroy());
    let stopping = false, child, timer, failures = 0;
    function finish(code) {
      stopping = true;
      clearTimeout(timer);
      if (guard.listening) guard.close();
      process.exitCode = code;
    }
    function launchShim() {
      if (stopping) return;
      const since = Date.now();
      const app = child = spawn(process.execPath, shimArgs, { cwd: root, env, stdio: 'inherit', shell: false });
      app.once('error', e => console.error('启动常驻网页工作台失败：' + e.message));
      app.once('close', (code, sig) => {
        child = undefined;
        if (stopping || code === 0) return finish(0);
        if (Date.now() - since >= 300000) failures = 0;
        console.error('常驻网页工作台异常退出：' + (sig || code));
        if (!supervise || ++failures > 4) return finish(1);
        const delay = 3000 * 2 ** (failures - 1);
        timer = setTimeout(launchShim, delay);
      });
    }
    for (const sig of ['SIGTERM','SIGINT']) process.once(sig, () => {
      stopping = true;
      if (child?.pid && child.exitCode === null) child.kill('SIGTERM');
      else finish(0);
    });
    guard.once('error', e => { console.error('无法独占常驻配置，请检查已有工作台：' + e.code); finish(1); });
    guard.listen(win ? '\\\\.\\pipe\\' + name : '\0' + name, launchShim);
    return;
  }

  if (!win && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) throw Error('需要持续存在的桌面或虚拟显示器，请查看 RESIDENT.md');
  const exe = path.join(root, win ? 'AllDe.exe' : 'allde');
  for (const file of [exe, path.join(root,'resources/app/out/main.js'), path.join(root,'resources/app/extensions/allde/dist/extension.js')]) {
    if (!fs.statSync(file).isFile()) throw Error('缺少原生工作台：' + file);
  }
  ensureLinuxEsmCompat();
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(?:VSCODE_|ELECTRON_RUN_AS_NODE|ALLDE_(?:FULL_WEB_|TURN_|CLOUD_|RESIDENT_|DATA_ROOT|AUTOMATION_HOME|SHARED_LOCALAPPDATA))/.test(k)) delete env[k];
  const data = path.join(home, 'profile');
  env.ALLDE_DATA_ROOT = data;
  env.VSCODE_PORTABLE = data;
  env.ALLDE_AUTOMATION_HOME = path.join(home, 'automation');
  env.ALLDE_RESIDENT_HOME = home;
  env.ALLDE_NO_FLOATBALL = '1';
  for (const p of [data, path.join(data,'extensions'), path.join(data,'user-data'), env.ALLDE_AUTOMATION_HOME]) fs.mkdirSync(p, { recursive:true, mode:0o700 });
  // Ensure headless profile never blocks on invisible Workspace Trust / update modals under Xvfb
  try {
    const userSettingsDir = path.join(data, 'user-data', 'User');
    fs.mkdirSync(userSettingsDir, { recursive: true, mode: 0o700 });
    const settingsFile = path.join(userSettingsDir, 'settings.json');
    let cur = {};
    if (fs.existsSync(settingsFile)) {
      try { cur = JSON.parse(fs.readFileSync(settingsFile, 'utf8')) || {}; } catch { cur = {}; }
    }
    const defaults = {
      'security.workspace.trust.enabled': false,
      'security.workspace.trust.startupPrompt': 'never',
      'window.restoreWindows': 'none',
      'update.mode': 'none',
      'telemetry.telemetryLevel': 'off'
    };
    let changed = false;
    for (const [k, v] of Object.entries(defaults)) {
      if (cur[k] !== v) { cur[k] = v; changed = true; }
    }
    if (changed || !fs.existsSync(settingsFile)) {
      fs.writeFileSync(settingsFile, JSON.stringify(cur, null, 2) + '\n', { mode: 0o600 });
    }
  } catch {}
  // Keep native workbench services/timers active when the virtual display is occluded.
  // On Linux under dedicated non-root account + Xvfb, pass --no-sandbox & --disable-dev-shm-usage
  // so Ubuntu 24.04+ apparmor_restrict_unprivileged_userns=1 never aborts Chromium with SIGTRAP.
  const linuxHeadlessFlags = process.platform === 'linux'
    ? ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--password-store=basic']
    : [];
  const args = ['--new-window', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', ...linuxHeadlessFlags, '--user-data-dir', path.join(data,'user-data'),
    '--extensions-dir', path.join(data,'extensions'), c.folder];
  // The kernel releases the ownership handle even after a supervisor crash.
  // Never launch two desktops against the same portable profile.
  const name = 'allde-resident-' + require('node:crypto').createHash('sha256').update(home).digest('hex').slice(0,32);
  const guard = require('node:net').createServer(socket => socket.destroy());
  let stopping = false, child, timer, failures = 0;
  function finish(code) {
    stopping = true;
    clearTimeout(timer);
    if (guard.listening) guard.close();
    process.exitCode = code;
  }
  function launch() {
    if (stopping) return;
    const since = Date.now();
    const app = child = spawn(exe, args, { cwd: root, env, stdio: 'inherit', shell: false });
    app.once('error', e => console.error('启动失败：' + e.message));
    app.once('close', (code, sig) => {
      child = undefined;
      if (stopping || code === 0) return finish(0);
      if (Date.now()-since >= 300000) failures = 0;
      console.error('常驻工作台异常退出：' + (sig || code));
      if (!supervise || ++failures > 4) return finish(1);
      const delay = 5000 * 2 ** (failures - 1);
      console.error('将在 ' + delay/1000 + ' 秒后重新打开原工作区，不重新发送任务。');
      timer = setTimeout(launch, delay);
    });
  }
  for (const sig of ['SIGTERM','SIGINT']) process.once(sig, () => {
    stopping = true;
    if (child?.pid && child.exitCode === null) child.kill('SIGTERM');
    else finish(0);
  });
  guard.once('error', e => { console.error('无法独占常驻配置，请检查已有工作台：' + e.code); finish(1); });
  guard.listen(win ? '\\\\.\\pipe\\' + name : '\0' + name, launch);
}
function status(c) {
  const req = require('node:http').get({ host:'127.0.0.1', port:c.port, path:'/ready', timeout:4000 }, res => {
    let body = '';
    res.on('data', b => { if (body.length < 1024) body += b; });
    res.on('end', () => {
      if (res.statusCode === 200 && body === 'allde-resident-v1') console.log('常驻工作台已就绪：' + (c.origin || 'http://127.0.0.1:'+c.port) + '/web/');
      else { console.error('尚未就绪，请核对端口、工作区、信任及扩展加载状态'); process.exitCode = 1; }
    });
  });
  req.on('timeout', () => req.destroy(Error('探测超时')));
  req.on('error', e => { console.error('常驻工作台不可达：'+e.message); process.exitCode = 1; });
}
try {
  const [, , action, ...args] = process.argv;
  if (!['init', 'run', 'watch', 'status', 'reset-key'].includes(action)) throw Error('用法：node host.cjs init <目录> [端口] [HTTPS 来源] [公网主机] | run | watch | status | reset-key');
  privateHome();
  if (action === 'init') init(...args);
  else if (action === 'reset-key') resetKey();
  else if (action === 'run' || action === 'watch') run(readConfig(), action === 'watch');
  else status(readConfig());
} catch (e) { console.error(e.message); process.exitCode = 1; }
