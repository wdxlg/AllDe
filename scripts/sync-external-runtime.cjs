#!/usr/bin/env node
/**
 * sync-external-runtime.cjs — 无损增量同步 <repo>\opencode -> 外部运行目录（默认 E:\opencode）
 *
 * 关键特性：
 * 1. 极速预检（--dry-run）：基于双方 OPENCODE-RELEASE.json 清单内存比对，仅对差异项做磁盘校验（<50ms 打开弹窗）。
 * 2. 真正脱离 Electron Job Object（--detached-wmi）：Windows 下通过 WMI Win32_Process.Create 在独立系统会话启动后台更新器，
 *    彻底杜绝主窗口关闭时连带杀死更新进程的问题，并剥离 ELECTRON_RUN_AS_NODE / VSCODE_* 环境变量污染。
 * 3. 智能等待与残留清理：主窗口（MainWindowHandle != 0）未关闭前耐心等待用户确认关闭（最长 90s，取消则安全退出）；
 *    主窗口关闭后自动清理目标目录下残留的无界面后台子进程，防止文件句柄占用导致超时失败。
 * 4. 原子备份回滚与可靠 GUI 重启：更新后写入最新 OPENCODE-RELEASE.json，恢复临时关闭确认设置，并通过独立桌面会话自动重开 OpenCode.exe。
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const cp = require('child_process');
const readline = require('readline');

const REPO = path.resolve(__dirname, '..');
const args = process.argv.slice(2);

function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  return fallback;
}
function hasFlag(flag) {
  return args.includes(flag);
}

const srcDir = path.resolve(getArg('--source', path.join(REPO, 'opencode')));
const dstDir = path.resolve(getArg('--target', process.env.OPENCODE_EXTERNAL_DIR || 'E:\\opencode'));
const dryRun = hasFlag('--dry-run');
const strictHash = hasFlag('--verify-all');
const relaunch = hasFlag('--relaunch');
const isWorker = hasFlag('--worker');
const isDetachedWmi = hasFlag('--detached-wmi');
const autoYes = hasFlag('--yes') || isWorker;
const jsonOutput = hasFlag('--json');
const restoreConfirmCloseB64 = getArg('--restore-confirm-close', '');
const explicitSettingsPath = getArg('--settings-path', '');

const WORKER_LOG_PATH = path.join(os.tmpdir(), 'opencode-sync-external.log');

function logWorker(msg) {
  const line = '[' + new Date().toISOString() + '] [pid=' + process.pid + '] ' + msg + '\n';
  try {
    fs.appendFileSync(WORKER_LOG_PATH, line, 'utf8');
  } catch {}
}

const PROTECTED_TOP_LEVEL = new Set([
  'data',
  'user-data',
  'userdata',
  '.opencode-data',
  'logs',
  'extensions-user',
]);

function log(msg) {
  logWorker(msg);
  if (!jsonOutput) console.log(msg);
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function walkFiles(rootDir) {
  const out = [];
  function visit(curDir, relPrefix) {
    const entries = fs.readdirSync(curDir, { withFileTypes: true });
    for (const ent of entries) {
      const rel = relPrefix ? relPrefix + '/' + ent.name : ent.name;
      if (rel.toLowerCase() === 'opencode-release.json') continue;
      const topSeg = rel.split('/')[0].toLowerCase();
      if (PROTECTED_TOP_LEVEL.has(topSeg)) continue;
      if (topSeg.startsWith('.sync-backup-') || topSeg.startsWith('.sync-stage-')) continue;
      const abs = path.join(curDir, ent.name);
      if (ent.isDirectory()) {
        visit(abs, rel);
      } else if (ent.isFile()) {
        const st = fs.statSync(abs);
        out.push({ rel, abs, bytes: st.size, mtimeMs: st.mtimeMs });
      }
    }
  }
  visit(rootDir, '');
  out.sort((a, b) => a.rel.localeCompare(b.rel));
  return out;
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function restoreConfirmBeforeCloseIfNeeded() {
  if (!restoreConfirmCloseB64) return;
  let prevSpec;
  try {
    prevSpec = JSON.parse(Buffer.from(restoreConfirmCloseB64, 'base64').toString('utf8'));
  } catch {
    return;
  }
  const candidates = [];
  if (explicitSettingsPath) candidates.push(explicitSettingsPath);
  const dataRoot = process.env.OPENCODE_DATA_ROOT || process.env.VSCODE_PORTABLE || '';
  if (dataRoot) {
    candidates.push(path.join(dataRoot, 'user-data', 'User', 'settings.json'));
  }
  candidates.push(
    'E:\\OpenCode-Data\\user-data\\User\\settings.json',
    path.join(dstDir, 'data', 'user-data', 'User', 'settings.json'),
    process.env.APPDATA ? path.join(process.env.APPDATA, 'OpenCode', 'User', 'settings.json') : ''
  );
  const seen = new Set();
  for (const p of candidates) {
    if (!p) continue;
    const norm = path.resolve(p).toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    if (!fs.existsSync(p)) continue;
    try {
      const raw = fs.readFileSync(p, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') continue;
      if (parsed['window.confirmBeforeClose'] !== 'never') continue;
      if (prevSpec && prevSpec.hadValue) {
        parsed['window.confirmBeforeClose'] = prevSpec.value;
      } else {
        delete parsed['window.confirmBeforeClose'];
      }
      fs.writeFileSync(p, JSON.stringify(parsed, null, 4) + '\n', 'utf8');
      logWorker('Restored window.confirmBeforeClose in ' + p);
      if (explicitSettingsPath) break;
    } catch (err) {
      logWorker('Skip restoring settings in ' + p + ': ' + (err && err.message ? err.message : String(err)));
    }
  }
}

function buildCleanDesktopEnv() {
  const cleanEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    const up = k.toUpperCase();
    if (
      up === 'ELECTRON_RUN_AS_NODE' ||
      up === 'ELECTRON_NO_ATTACH_CONSOLE' ||
      up.startsWith('VSCODE_')
    ) {
      continue;
    }
    cleanEnv[k] = v;
  }
  return cleanEnv;
}

function findExternalNodeExe() {
  const dstNorm = path.resolve(dstDir).toLowerCase();
  const candidates = [
    process.execPath,
    'C:\\Program Files\\nodejs\\node.exe',
    'C:\\Program Files (x86)\\nodejs\\node.exe',
    process.env.NVM_SYMLINK ? path.join(process.env.NVM_SYMLINK, 'node.exe') : '',
  ];
  for (const c of candidates) {
    if (!c) continue;
    try {
      const resolved = path.resolve(c);
      const low = resolved.toLowerCase();
      if (low.endsWith('\\node.exe') && !low.startsWith(dstNorm + path.sep) && fs.existsSync(resolved)) {
        return resolved;
      }
    } catch {}
  }
  return null;
}

function isInsideOpenCodeSession() {
  const execNorm = path.resolve(process.execPath).toLowerCase();
  const dstNorm = path.resolve(dstDir).toLowerCase();
  if (execNorm.startsWith(dstNorm + path.sep) || execNorm === dstNorm) return true;
  if (process.env.VSCODE_PID || process.env.VSCODE_IPC_HOOK || process.env.VSCODE_CWD) return true;
  return false;
}

function spawnViaWmi(commandLine, cwd, showWindow) {
  const escapedCmd = commandLine.replace(/'/g, "''");
  const escapedCwd = (cwd || os.tmpdir()).replace(/'/g, "''");
  const ps = [
    "$si = New-CimInstance -ClientOnly -ClassName Win32_ProcessStartup -Property @{ ShowWindow = [uint16]" + Number(showWindow || 0) + " }",
    "$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '" + escapedCmd + "'; CurrentDirectory = '" + escapedCwd + "'; ProcessStartupInformation = $si }",
    'Write-Output "$($r.ReturnValue):$($r.ProcessId)"',
  ].join('; ');
  const out = cp.execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', ps],
    { encoding: 'utf8', windowsHide: true, timeout: 15000 }
  ).trim();
  const m = out.match(/(\d+):(\d+)/);
  if (!m || Number(m[1]) !== 0 || !Number(m[2])) {
    throw new Error('WMI Win32_Process.Create failed: ' + out);
  }
  return Number(m[2]);
}

function spawnDetachedBreakawayWorker() {
  const tmpScript = path.join(os.tmpdir(), 'opencode-sync-wmi-' + Date.now() + '-' + process.pid + '.cjs');
  fs.copyFileSync(__filename, tmpScript);

  const forwarded = [
    '--source', srcDir,
    '--target', dstDir,
    '--worker',
    '--detached-wmi',
    '--yes',
  ];
  if (relaunch) forwarded.push('--relaunch');
  if (strictHash) forwarded.push('--verify-all');
  if (hasFlag('--wait-close')) forwarded.push('--wait-close');
  if (restoreConfirmCloseB64) forwarded.push('--restore-confirm-close', restoreConfirmCloseB64);
  if (explicitSettingsPath) forwarded.push('--settings-path', explicitSettingsPath);

  const q = (s) => '"' + String(s).replace(/"/g, '\"') + '"';
  const nodeExe = findExternalNodeExe();
  const srcOpenCodeExe = path.join(srcDir, 'OpenCode.exe');

  let cmdLine;
  if (nodeExe) {
    cmdLine = [q(nodeExe), q(tmpScript), ...forwarded.map(q)].join(' ');
  } else if (fs.existsSync(srcOpenCodeExe)) {
    const inner = [q(srcOpenCodeExe), q(tmpScript), ...forwarded.map(q)].join(' ');
    cmdLine = 'cmd.exe /d /s /c "set ELECTRON_RUN_AS_NODE=1&& ' + inner + '"';
  } else {
    throw new Error('未找到独立 node.exe 或源码运行版 OpenCode.exe 以启动脱钩更新器');
  }

  try {
    const wmiPid = spawnViaWmi(cmdLine, os.tmpdir(), 0);
    logWorker('Spawned WMI breakaway worker pid=' + wmiPid + ' script=' + tmpScript);
    return wmiPid;
  } catch (err) {
    logWorker('WMI spawn fallback triggered: ' + (err && err.message ? err.message : String(err)));
    const cleanEnv = buildCleanDesktopEnv();
    const runner = nodeExe || srcOpenCodeExe;
    if (!nodeExe) cleanEnv.ELECTRON_RUN_AS_NODE = '1';
    const child = cp.spawn(runner, [tmpScript, ...forwarded], {
      cwd: os.tmpdir(),
      env: cleanEnv,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
    return child.pid || 0;
  }
}

function queryTargetProcesses() {
  if (process.platform !== 'win32') return [];
  const dstEsc = dstDir.replace(/'/g, "''");
  const ps = [
    "$dst = '" + dstEsc + "'",
    "$list = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne " + process.pid + " -and $_.Path -and $_.Path.StartsWith($dst, [System.StringComparison]::OrdinalIgnoreCase) } | Select-Object Id, ProcessName, @{N='HasWindow';E={$_.MainWindowHandle -ne 0}})",
    'if ($list.Count -eq 0) { Write-Output "[]" } else { $list | ConvertTo-Json -Compress }',
  ].join('; ');
  try {
    const raw = cp.execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { encoding: 'utf8', windowsHide: true, timeout: 10000 }
    ).trim();
    if (!raw || raw === '[]') return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

function requestGracefulWindowClose() {
  if (process.platform !== 'win32') return;
  const dstEsc = dstDir.replace(/'/g, "''");
  const ps = [
    "$dst = '" + dstEsc + "'",
    "Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne " + process.pid + " -and $_.MainWindowHandle -ne 0 -and $_.Path -and $_.Path.StartsWith($dst, [System.StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { try { [void]$_.CloseMainWindow() } catch {} }",
  ].join('; ');
  try {
    cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 8000,
    });
  } catch {}
}

function forceStopHeadlessTargetProcesses() {
  if (process.platform !== 'win32') return;
  const dstEsc = dstDir.replace(/'/g, "''");
  const ps = [
    "$dst = '" + dstEsc + "'",
    "Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne " + process.pid + " -and $_.Path -and $_.Path.StartsWith($dst, [System.StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue",
  ].join('; ');
  try {
    cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 10000,
    });
  } catch {}
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function ensureTargetProcessesClosed() {
  if (process.platform !== 'win32') return true;

  if (isWorker || hasFlag('--wait-close')) {
    sleepSync(600);
  } else {
    requestGracefulWindowClose();
  }

  let procs = queryTargetProcesses();
  if (procs.length === 0) return true;

  log('[sync] 检测到目标目录进程正在运行，等待主窗口关闭…');
  let sentCloseFallback = false;
  const startWait = Date.now();
  const windowCloseDeadline = startWait + 90000;

  while (Date.now() < windowCloseDeadline) {
    procs = queryTargetProcesses();
    if (procs.length === 0) return true;
    const guiProcs = procs.filter((p) => p && p.HasWindow);
    if (guiProcs.length === 0) {
      break;
    }
    if (!sentCloseFallback && Date.now() - startWait > 2500) {
      sentCloseFallback = true;
      requestGracefulWindowClose();
    }
    sleepSync(450);
  }

  procs = queryTargetProcesses();
  if (procs.some((p) => p && p.HasWindow)) {
    logWorker('Target GUI window still open after 90s; user likely cancelled close. Aborting safely.');
    restoreConfirmBeforeCloseIfNeeded();
    return false;
  }

  // 主窗口已关闭：给无窗口子进程（renderer / extensionHost）最多 3 秒自然退出时间，随后清理残留句柄进程
  const childGraceDeadline = Date.now() + 3000;
  while (Date.now() < childGraceDeadline) {
    procs = queryTargetProcesses();
    if (procs.length === 0) return true;
    sleepSync(350);
  }

  procs = queryTargetProcesses();
  if (procs.length > 0) {
    logWorker('Stopping lingering headless processes under target: ' + JSON.stringify(procs));
    forceStopHeadlessTargetProcesses();
    sleepSync(500);
  }
  return true;
}

function relaunchOpenCodeGui() {
  const exe = path.join(dstDir, 'OpenCode.exe');
  if (!fs.existsSync(exe)) {
    logWorker('Skip relaunch: missing ' + exe);
    return false;
  }
  log('[sync] 正在重新启动 ' + exe + ' …');

  if (process.platform === 'win32') {
    try {
      const cmdLine = '"' + exe.replace(/"/g, '\"') + '"';
      const newPid = spawnViaWmi(cmdLine, dstDir, 1);
      logWorker('Relaunched OpenCode.exe via WMI pid=' + newPid);
      sleepSync(900);
      const alive = queryTargetProcesses();
      if (alive.length > 0) {
        return true;
      }
      logWorker('WMI relaunched process exited early; trying Start-Process fallback');
    } catch (err) {
      logWorker('WMI relaunch error: ' + (err && err.message ? err.message : String(err)));
    }

    try {
      const exeEsc = exe.replace(/'/g, "''");
      const dstEsc = dstDir.replace(/'/g, "''");
      const ps = [
        'Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue',
        'Remove-Item Env:ELECTRON_NO_ATTACH_CONSOLE -ErrorAction SilentlyContinue',
        "Get-ChildItem Env:VSCODE_* -ErrorAction SilentlyContinue | Remove-Item -ErrorAction SilentlyContinue",
        "Start-Process -FilePath '" + exeEsc + "' -WorkingDirectory '" + dstEsc + "'",
      ].join('; ');
      cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
        cwd: os.tmpdir(),
        env: buildCleanDesktopEnv(),
        stdio: 'ignore',
        windowsHide: true,
        timeout: 10000,
      });
      logWorker('Relaunched OpenCode.exe via Start-Process fallback');
      return true;
    } catch (err) {
      logWorker('Start-Process relaunch error: ' + (err && err.message ? err.message : String(err)));
    }
  }

  const child = cp.spawn(exe, [], {
    cwd: dstDir,
    env: buildCleanDesktopEnv(),
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
  logWorker('Relaunched OpenCode.exe via cp.spawn pid=' + (child.pid || 0));
  return true;
}

function showWindowsNotificationDialog(message, title, isError) {
  if (process.platform !== 'win32') return;
  try {
    const safeMsg = String(message).replace(/'/g, "''");
    const safeTitle = String(title || 'OpenCode 更新').replace(/'/g, "''");
    const icon = isError ? 'Error' : 'Information';
    const ps = "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('" + safeMsg + "', '" + safeTitle + "', 'OK', '" + icon + "') | Out-Null";
    cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      stdio: 'ignore',
      windowsHide: true,
      timeout: 30000,
    });
  } catch {}
}

function copyOrRenameWithRetry(fn, retries = 6, delayMs = 300) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      return fn();
    } catch (err) {
      lastErr = err;
      const code = err && err.code;
      if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') {
        if (i === 2) {
          forceStopHeadlessTargetProcesses();
        }
        sleepSync(delayMs);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function promptConfirm(question) {
  if (autoYes || !process.stdin.isTTY) return true;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (ans) => {
      rl.close();
      const v = String(ans || '').trim().toLowerCase();
      resolve(v === '' || v === 'y' || v === 'yes');
    });
  });
}

async function main() {
  if (!fs.existsSync(srcDir)) {
    throw new Error('未找到源码构建产物目录: ' + srcDir + '（请先运行 npm run build）');
  }
  const receiptPath = path.join(srcDir, 'OPENCODE-RELEASE.json');
  if (!fs.existsSync(receiptPath)) {
    throw new Error('缺少构建校验清单 ' + receiptPath + '（请先运行 npm run build 生成完整产物）');
  }
  const srcReceipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));

  // 关键保护：如果当前处于 worker 模式（包括旧版 E:\opencode 启动的子进程）但尚未通过 WMI 脱离 Job Object，
  // 立即在 <100ms 内自举为 WMI 独立进程后退出当前进程，避免 E:\opencode 关闭时连带杀死更新器！
  if (!dryRun && process.platform === 'win32' && !isDetachedWmi && isWorker) {
    spawnDetachedBreakawayWorker();
    return;
  }

  const dstExists = fs.existsSync(dstDir);
  const dstReceiptPath = path.join(dstDir, 'OPENCODE-RELEASE.json');
  const dstReceipt = dstExists ? readJsonSafe(dstReceiptPath) : null;
  const priorMap = new Map();
  if (dstReceipt && Array.isArray(dstReceipt.files)) {
    for (const f of dstReceipt.files) {
      const k = String(f.path || f.rel || '').replaceAll('\\', '/');
      if (k) priorMap.set(k, f);
    }
  }
  const srcReceiptMap = new Map();
  if (Array.isArray(srcReceipt.files)) {
    for (const f of srcReceipt.files) {
      const k = String(f.path || f.rel || '').replaceAll('\\', '/');
      if (!k || k.toLowerCase() === 'opencode-release.json') continue;
      srcReceiptMap.set(k, f);
    }
  }

  const added = [];
  const updated = [];
  const nextReceiptFiles = [];
  let unchangedCount = 0;
  let totalChangedBytes = 0;
  let sourceCount = 0;

  // 极速预检快速通道：--dry-run 且双方存在 OPENCODE-RELEASE.json 清单时，纯内存零磁盘读取比对（<50ms）
  if (dryRun && !strictHash && srcReceiptMap.size > 0) {
    const hasDstManifest = dstExists && dstReceipt && priorMap.size > 0;
    for (const [rel, meta] of srcReceiptMap.entries()) {
      const slashIdx = rel.indexOf('/');
      const topSeg = (slashIdx === -1 ? rel : rel.slice(0, slashIdx)).toLowerCase();
      if (PROTECTED_TOP_LEVEL.has(topSeg)) continue;
      sourceCount++;
      const prev = priorMap.get(rel);
      if (hasDstManifest) {
        if (prev && prev.sha256 === meta.sha256 && prev.bytes === meta.bytes) {
          unchangedCount++;
        } else if (!prev) {
          added.push({ rel, bytes: meta.bytes, sha256: meta.sha256 });
          totalChangedBytes += meta.bytes || 0;
        } else {
          updated.push({ rel, bytes: meta.bytes, sha256: meta.sha256 });
          totalChangedBytes += meta.bytes || 0;
        }
        continue;
      }
      const dstAbs = path.join(dstDir, ...rel.split('/'));
      if (!dstExists || !fs.existsSync(dstAbs)) {
        added.push({ rel, bytes: meta.bytes, sha256: meta.sha256 });
        totalChangedBytes += meta.bytes || 0;
      } else {
        const st = fs.statSync(dstAbs);
        if (st.size === meta.bytes && sha256File(dstAbs) === meta.sha256) {
          unchangedCount++;
        } else {
          updated.push({ rel, bytes: meta.bytes, sha256: meta.sha256 });
          totalChangedBytes += meta.bytes || 0;
        }
      }
    }
  } else {
    log('[sync] 正在扫描并校验构建产物: ' + srcDir);
    const sourceFiles = walkFiles(srcDir);
    sourceCount = sourceFiles.length;

    for (const entry of sourceFiles) {
      const dstAbs = path.join(dstDir, ...entry.rel.split('/'));
      let dstStat = null;
      if (dstExists && fs.existsSync(dstAbs)) {
        const st = fs.statSync(dstAbs);
        if (st.isDirectory()) {
          throw new Error('目标路径存在同名目录冲突，拒绝覆盖: ' + dstAbs);
        }
        dstStat = st;
      }

      const knownSrc = !strictHash ? srcReceiptMap.get(entry.rel) : null;
      const getSrcSha = () => (knownSrc && knownSrc.bytes === entry.bytes && knownSrc.sha256) ? knownSrc.sha256 : sha256File(entry.abs);

      if (!dstStat) {
        const srcSha = getSrcSha();
        added.push({ ...entry, dstAbs, sha256: srcSha });
        totalChangedBytes += entry.bytes;
        continue;
      }

      const prev = priorMap.get(entry.rel);
      let isSame = false;
      if (
        !strictHash &&
        prev &&
        dstStat.size === entry.bytes &&
        knownSrc &&
        prev.sha256 === knownSrc.sha256 &&
        (prev.targetMtimeMs == null || Math.abs(prev.targetMtimeMs - dstStat.mtimeMs) < 2000)
      ) {
        isSame = true;
        nextReceiptFiles.push({
          path: entry.rel,
          rel: entry.rel,
          bytes: entry.bytes,
          sha256: prev.sha256,
          sourceMtimeMs: entry.mtimeMs,
          targetMtimeMs: dstStat.mtimeMs,
        });
      } else {
        const srcSha = getSrcSha();
        const dstSha = sha256File(dstAbs);
        if (srcSha === dstSha) {
          isSame = true;
          nextReceiptFiles.push({
            path: entry.rel,
            rel: entry.rel,
            bytes: entry.bytes,
            sha256: srcSha,
            sourceMtimeMs: entry.mtimeMs,
            targetMtimeMs: dstStat.mtimeMs,
          });
        } else {
          updated.push({ ...entry, dstAbs, sha256: srcSha });
          totalChangedBytes += entry.bytes;
        }
      }
      if (isSame) unchangedCount++;
    }
  }

  const changedTotal = added.length + updated.length;
  const summary = {
    ok: true,
    dryRun,
    sourceDir: srcDir,
    targetDir: dstDir,
    sourceCommit: srcReceipt.sourceCommit || 'unknown',
    previousCommit: dstReceipt?.sourceCommit || null,
    publishedAt: srcReceipt.publishedAt || srcReceipt.updatedAt || null,
    totalSourceFiles: sourceCount,
    totalManagedFiles: sourceCount,
    addedCount: added.length,
    updatedCount: updated.length,
    changedFiles: changedTotal,
    removedFiles: 0,
    unchangedCount,
    unchangedFiles: unchangedCount,
    changedBytes: totalChangedBytes,
    copyBytes: totalChangedBytes,
    addedSample: added.slice(0, 20).map((f) => f.rel),
    updatedSample: updated.slice(0, 20).map((f) => f.rel),
  };

  if (jsonOutput && dryRun) {
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
    return;
  }

  log('[sync] 源目录:   ' + srcDir + ' (commit ' + summary.sourceCommit + ')');
  log('[sync] 目标目录: ' + dstDir + (summary.previousCommit ? ' (当前 commit ' + summary.previousCommit + ')' : ''));
  log('[sync] 对比结果: 新增 ' + added.length + ' | 更新 ' + updated.length + ' | 未变化 ' + unchangedCount + ' | 变更体积 ' + (totalChangedBytes / 1024 / 1024).toFixed(2) + ' MB');

  if (dryRun) return;

  if (added.length === 0 && updated.length === 0) {
    log('[sync] 目标目录已是最新，无需写入。');
    restoreConfirmBeforeCloseIfNeeded();
    if (relaunch) {
      if (isWorker) ensureTargetProcessesClosed();
      relaunchOpenCodeGui();
    }
    if (jsonOutput) process.stdout.write(JSON.stringify({ ...summary, synced: false }, null, 2) + '\n');
    return;
  }

  const confirmed = await promptConfirm('\n确认将上述 ' + (added.length + updated.length) + ' 个文件无损同步至 ' + dstDir + ' 吗？[Y/n] ');
  if (!confirmed) {
    log('[sync] 已取消同步。');
    restoreConfirmBeforeCloseIfNeeded();
    return;
  }

  // 若从 OpenCode 集成终端或自身宿主启动，脱离 Job Object 后台执行，防止关闭窗口杀死终端同步进程
  if (process.platform === 'win32' && !isDetachedWmi && !isWorker && isInsideOpenCodeSession()) {
    log('[sync] 检测到当前在 OpenCode 会话内运行，正在切换至独立系统后台进程完成关闭、无损同步与自动重启…');
    spawnDetachedBreakawayWorker();
    return;
  }

  const closedOk = ensureTargetProcessesClosed();
  if (!closedOk) {
    return;
  }

  fs.mkdirSync(dstDir, { recursive: true });
  const stamp = Date.now();
  const stageDir = path.join(dstDir, '.sync-stage-' + stamp);
  const backupDir = path.join(dstDir, '.sync-backup-' + stamp);
  const allChanges = [...added, ...updated];

  log('[sync] 正在暂存并校验 ' + allChanges.length + ' 个变更文件…');
  for (const item of allChanges) {
    const stagedPath = path.join(stageDir, ...item.rel.split('/'));
    fs.mkdirSync(path.dirname(stagedPath), { recursive: true });
    fs.copyFileSync(item.abs, stagedPath);
    const verifySha = sha256File(stagedPath);
    if (verifySha !== item.sha256) {
      fs.rmSync(stageDir, { recursive: true, force: true });
      throw new Error('暂存文件 SHA-256 校验不一致，已中止（目标目录未受影响）: ' + item.rel);
    }
    item.stagedPath = stagedPath;
  }

  const swapped = [];
  try {
    for (const item of allChanges) {
      fs.mkdirSync(path.dirname(item.dstAbs), { recursive: true });
      let backupPath = null;
      if (fs.existsSync(item.dstAbs)) {
        backupPath = path.join(backupDir, ...item.rel.split('/'));
        fs.mkdirSync(path.dirname(backupPath), { recursive: true });
        copyOrRenameWithRetry(() => fs.renameSync(item.dstAbs, backupPath));
      }
      copyOrRenameWithRetry(() => fs.renameSync(item.stagedPath, item.dstAbs));
      const finalStat = fs.statSync(item.dstAbs);
      swapped.push({ item, backupPath });
      nextReceiptFiles.push({
        path: item.rel,
        rel: item.rel,
        bytes: item.bytes,
        sha256: item.sha256,
        sourceMtimeMs: item.mtimeMs,
        targetMtimeMs: finalStat.mtimeMs,
      });
    }
  } catch (err) {
    log('[sync] 替换阶段发生异常，正在从备份完整回滚: ' + (err && err.message ? err.message : String(err)));
    for (let i = swapped.length - 1; i >= 0; i--) {
      const { item, backupPath } = swapped[i];
      try {
        if (fs.existsSync(item.dstAbs)) fs.rmSync(item.dstAbs, { force: true });
        if (backupPath && fs.existsSync(backupPath)) fs.renameSync(backupPath, item.dstAbs);
      } catch {}
    }
    fs.rmSync(stageDir, { recursive: true, force: true });
    fs.rmSync(backupDir, { recursive: true, force: true });
    restoreConfirmBeforeCloseIfNeeded();
    if (isWorker) {
      showWindowsNotificationDialog(
        '同步更新失败，已无损回滚全部已变更文件：\n' + (err && err.message ? err.message : String(err)),
        'OpenCode 源码新版更新失败',
        true
      );
      if (relaunch) relaunchOpenCodeGui();
    }
    throw err;
  }

  nextReceiptFiles.sort((a, b) => a.rel.localeCompare(b.rel));
  const mergedReceipt = {
    ...srcReceipt,
    syncedToExternalAt: new Date().toISOString(),
    syncedFrom: srcDir,
    files: nextReceiptFiles,
  };
  fs.writeFileSync(dstReceiptPath, JSON.stringify(mergedReceipt, null, 2) + '\n', 'utf8');

  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.rmSync(backupDir, { recursive: true, force: true });

  log('[sync] 同步成功！新增 ' + added.length + ' 个，更新 ' + updated.length + ' 个，用户数据目录保持原样未改动。');
  restoreConfirmBeforeCloseIfNeeded();

  if (relaunch) {
    relaunchOpenCodeGui();
  }

  if (jsonOutput) {
    process.stdout.write(JSON.stringify({ ...summary, synced: true }, null, 2) + '\n');
  }
}

main().catch((err) => {
  const msg = err && err.message ? err.message : String(err);
  logWorker('FATAL: ' + msg);
  restoreConfirmBeforeCloseIfNeeded();
  if (jsonOutput) {
    process.stdout.write(JSON.stringify({ ok: false, error: msg }) + '\n');
  } else {
    console.error('[sync] 失败:', msg);
  }
  process.exit(1);
});
