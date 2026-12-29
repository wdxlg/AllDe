#!/usr/bin/env node
'use strict';
/**
 * apply-live-update.cjs — AllDe 源码 allde 目录独立脱钩更新器（无外部依赖，可复制到 %TEMP% 独立运行）
 * 源目录固定为 <源码>\allde；绝不依赖或生成 .allde-packages / .pending-update.json / .update-stage / .update-backup。
 * v2 在旧宿主继续服务时完成暂存，收到切换许可且确认旧进程退出后才替换。
 * 不强制关闭窗口或终止进程；旧调用方仍可使用原有参数。
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const RECEIPT_NAME = 'ALLDE-RELEASE.json';
const PROTECTED_TOP = new Set(['data', 'user-data', 'userdata', '.recovery-profile', '.allde-data', 'extensions-user', 'logs', '.git']);

const argv = process.argv.slice(2);
const getArg = (flag, def = '') => {
  const i = argv.indexOf(flag);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : def;
};
const hasFlag = (flag) => argv.includes(flag);
const marker = name => path.join(__dirname, name);

// When re-launched via Explorer COM / WMI to escape a legacy non-breakaway JobObject,
// restore sanitized session env vars (TEMP/ALLDE_DATA_ROOT/etc.) before computing LOG_PATH.
if (hasFlag('--job-escaped')) {
  try {
    const envFile = marker('escape-env.json');
    if (fs.existsSync(envFile)) {
      const savedEnv = JSON.parse(fs.readFileSync(envFile, 'utf8'));
      try { fs.unlinkSync(envFile); } catch {}
      if (savedEnv && typeof savedEnv === 'object') {
        for (const k of ['TEMP', 'TMP', 'ALLDE_DATA_ROOT', 'VSCODE_PORTABLE', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'HOME']) {
          if (typeof savedEnv[k] === 'string' && savedEnv[k]) process.env[k] = savedEnv[k];
        }
      }
    }
  } catch {}
  try {
    const cmdFile = marker('run-escaped.cmd');
    if (fs.existsSync(cmdFile)) fs.unlinkSync(cmdFile);
  } catch {}
}

const LOG_PATH = path.join(os.tmpdir(), 'allde-live-update.log');

const sourceDir = path.resolve(getArg('--source', path.join(path.resolve(__dirname, '..'), 'allde')));
const targetDir = path.resolve(getArg('--target', ''));
const relaunch = !hasFlag('--no-relaunch');
const skipProcessWait = hasFlag('--skip-process-wait');
const restoreConfirmB64 = getArg('--restore-confirm-close', '');
const settingsPathArg = getArg('--settings-path', '');
const helperExeArg = getArg('--helper', '');
const waitPids = getArg('--wait-pids', '').split(',').map(s => Number(s.trim())).filter(n => Number.isSafeInteger(n) && n > 0 && n !== process.pid);
const coordinated = hasFlag('--coordinated-update-v2');
const expectedDigest = getArg('--coordinated-update-v2');
const digestOf = receipt => crypto.createHash('sha256').update(JSON.stringify(receipt)).digest('hex');
let offline = false;
let handoffId;
let claimed = false;
let handedOff = false;
let rollbackIncomplete = false;

const JOB_ESCAPE_CS = String.raw`using System;
using System.IO;
using System.Text;
using System.Management;
static class OcJobEscape
{
    static string Quote(string a)
    {
        if (a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return a;
        var sb = new StringBuilder("\"");
        int bs = 0;
        foreach (char c in a)
        {
            if (c == '\\') { bs++; continue; }
            if (c == '"') { sb.Append('\\', bs * 2 + 1); sb.Append('"'); bs = 0; continue; }
            sb.Append('\\', bs); bs = 0; sb.Append(c);
        }
        sb.Append('\\', bs * 2); sb.Append('"');
        return sb.ToString();
    }
    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length < 2) return 2;
        string cwd = args[0], exe = args[1];
        var argSb = new StringBuilder();
        for (int i = 2; i < args.Length; i++)
        {
            if (i > 2) argSb.Append(' ');
            argSb.Append(Quote(args[i]));
        }
        string argStr = argSb.ToString();
        try
        {
            Type t = Type.GetTypeFromCLSID(new Guid("9BA05972-F6A8-11CF-A442-00A0C90A8F39"));
            dynamic sw = Activator.CreateInstance(t);
            object missing = Type.Missing;
            object hwnd = 0;
            dynamic desktop = sw.FindWindowSW(ref missing, ref missing, 8, out hwnd, 1);
            if (desktop != null)
            {
                dynamic app = desktop.Document.Application;
                app.ShellExecute(exe, argStr, string.IsNullOrEmpty(cwd) ? null : cwd, "open", 0);
                Console.WriteLine("explorer");
                return 0;
            }
        }
        catch { }
        try
        {
            using (var mc = new ManagementClass("Win32_Process"))
            using (var startup = new ManagementClass("Win32_ProcessStartup"))
            using (var si = startup.CreateInstance())
            {
                si["ShowWindow"] = (ushort)0;
                using (var inParams = mc.GetMethodParameters("Create"))
                {
                    inParams["CommandLine"] = Quote(exe) + (argStr.Length > 0 ? " " + argStr : "");
                    if (!string.IsNullOrEmpty(cwd)) inParams["CurrentDirectory"] = cwd;
                    inParams["ProcessStartupInformation"] = si;
                    using (var outParams = mc.InvokeMethod("Create", inParams, null))
                    {
                        uint rv = Convert.ToUInt32(outParams["ReturnValue"]);
                        if (rv == 0)
                        {
                            Console.WriteLine("wmi " + outParams["ProcessId"]);
                            return 0;
                        }
                    }
                }
            }
        }
        catch { }
        return 1;
    }
}
`;

function quoteWinArg(a) {
  const s = String(a);
  if (s.length > 0 && !/[ \t"]/.test(s)) return s;
  let out = '"', bs = 0;
  for (const ch of s) {
    if (ch === '\\') { bs++; continue; }
    if (ch === '"') { out += '\\'.repeat(bs * 2 + 1) + '"'; bs = 0; continue; }
    out += '\\'.repeat(bs) + ch; bs = 0;
  }
  return out + '\\'.repeat(bs * 2) + '"';
}

function hasBreakawayHelper() {
  if (!hasFlag('--spawned-clean') || !helperExeArg || !fs.existsSync(helperExeArg)) return false;
  try {
    const ver = cp.execFileSync(helperExeArg, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 3000 }).trim();
    return /\bbreakaway\b/i.test(ver);
  } catch {
    return false;
  }
}

function ensureJobEscapeExe() {
  const hash = crypto.createHash('sha256').update(JOB_ESCAPE_CS).digest('hex').slice(0, 12);
  const dirs = [
    path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'AllDe', 'helper'),
    os.tmpdir()
  ];
  const win = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows';
  const csc = [
    path.join(win, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(win, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')
  ].find(p => fs.existsSync(p));
  for (const dir of dirs) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const exe = path.join(dir, `allde-job-escape-${hash}.exe`);
      if (fs.existsSync(exe)) return exe;
      if (!csc) return null;
      const src = exe.replace(/\.exe$/i, '.cs');
      const tmp = `${exe}.${process.pid}.${Date.now()}.tmp.exe`;
      fs.writeFileSync(src, JOB_ESCAPE_CS, 'utf8');
      try {
        cp.execFileSync(csc, [
          '/nologo', '/optimize+', '/target:winexe', '/platform:anycpu',
          '/r:Microsoft.CSharp.dll', '/r:System.Management.dll',
          `/out:${tmp}`, src
        ], { windowsHide: true, timeout: 30000, stdio: 'pipe' });
        try { fs.renameSync(tmp, exe); } catch {
          try { fs.unlinkSync(tmp); } catch {}
          if (!fs.existsSync(exe)) continue;
        }
        return exe;
      } catch {
        try { fs.unlinkSync(tmp); } catch {}
      }
    } catch {}
  }
  return null;
}

// Escape legacy non-breakaway JobObjects (e.g. helper 4c7a2f91858e attaching a nested job onto Chromium's
// utilityProcess, which disables SILENT_BREAKAWAY_OK so Chromium terminates trapped updaters on extHost exit).
// Re-launches this exact script out-of-job via Explorer COM ShellWindows (interactive desktop) or WMI fallback.
function tryEscapeJobObject() {
  if (process.platform !== 'win32' || !coordinated || hasFlag('--job-escaped') || hasBreakawayHelper()) return false;
  if (fs.existsSync(marker('owner'))) return false;
  const savedEnv = {};
  for (const k of ['TEMP', 'TMP', 'ALLDE_DATA_ROOT', 'VSCODE_PORTABLE', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'HOME']) {
    if (typeof process.env[k] === 'string' && process.env[k]) savedEnv[k] = process.env[k];
  }
  const envFile = marker('escape-env.json');
  fs.writeFileSync(envFile, JSON.stringify(savedEnv), 'utf8');
  const nextArgs = [...process.argv.slice(1), '--job-escaped'];
  let launchExe = process.execPath;
  let launchArgs = nextArgs;
  let cmdFile = '';
  if (process.env.ELECTRON_RUN_AS_NODE === '1') {
    cmdFile = marker('run-escaped.cmd');
    const cmdLine = [quoteWinArg(process.execPath), ...nextArgs.map(quoteWinArg)].join(' ');
    fs.writeFileSync(cmdFile, `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n${cmdLine}\r\n`, 'utf8');
    launchExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');
    launchArgs = ['/d', '/c', cmdFile];
  }
  let method = '';
  const escExe = ensureJobEscapeExe();
  if (escExe) {
    try {
      method = cp.execFileSync(escExe, [os.tmpdir(), launchExe, ...launchArgs], {
        encoding: 'utf8', windowsHide: true, timeout: 15000
      }).trim();
    } catch (e) {
      log('job-escape helper failed: ' + (e.message || e));
    }
  }
  if (!method) {
    try {
      const fullCmd = [quoteWinArg(launchExe), ...launchArgs.map(quoteWinArg)].join(' ');
      const ps = "$s = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly; $s.ShowWindow = 0; $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $env:OC_ESC_CMD; CurrentDirectory = $env:OC_ESC_CWD; ProcessStartupInformation = $s }; if ($r.ReturnValue -eq 0) { Write-Output ('ps-wmi ' + $r.ProcessId) } else { exit 1 }";
      method = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
        env: { ...process.env, OC_ESC_CMD: fullCmd, OC_ESC_CWD: os.tmpdir() },
        encoding: 'utf8', windowsHide: true, timeout: 15000
      }).trim();
    } catch (e) {
      log('job-escape powershell fallback failed: ' + (e.message || e));
    }
  }
  if (!method) {
    try { fs.unlinkSync(envFile); } catch {}
    if (cmdFile) try { fs.unlinkSync(cmdFile); } catch {}
    return false;
  }
  const until = Date.now() + 8000;
  while (Date.now() < until) {
    checkCancelled();
    if (fs.existsSync(marker('owner'))) {
      const newPid = fs.readFileSync(marker('owner'), 'utf8').trim();
      log(`escaped JobObject (${method}) -> detached updater pid=${newPid}`);
      handedOff = true;
      return true;
    }
    if (fs.existsSync(marker('failed'))) return false;
    sleepSync(60);
  }
  log(`job-escape (${method}) did not claim owner within 8s; continuing in-place`);
  try { fs.unlinkSync(envFile); } catch {}
  if (cmdFile) try { fs.unlinkSync(cmdFile); } catch {}
  return false;
}

function checkCancelled() {
  if (coordinated && fs.existsSync(marker('cancel'))) throw new Error('更新已取消');
}

function authorizeSwitch() {
  checkCancelled();
  fs.writeFileSync(marker('ready.tmp'), expectedDigest, { flag: 'wx' });
  fs.renameSync(marker('ready.tmp'), marker('ready'));
  const until = Date.now() + 11 * 60_000;
  while (!fs.existsSync(marker('go'))) {
    checkCancelled();
    if (Date.now() >= until) throw new Error('未收到旧宿主安全切换许可');
    sleepSync(200);
  }
  checkCancelled();
  const permit = JSON.parse(fs.readFileSync(marker('go'), 'utf8'));
  if (permit.digest !== expectedDigest || !/^[0-9a-f-]{36}$/.test(permit.id)) throw new Error('交接标记不匹配');
  handoffId = permit.id;
}

function log(msg) {
  const line = `[${new Date().toISOString()}] [pid=${process.pid}] ${msg}\n`;
  try { fs.appendFileSync(LOG_PATH, line, 'utf8'); } catch {}
}

function stageAndVerifyFile(srcPath, stagedPath, expectedBytes, expectedSha, rel) {
  const h = crypto.createHash('sha256');
  const rfd = fs.openSync(srcPath, 'r');
  let wfd = -1;
  let total = 0;
  try {
    wfd = fs.openSync(stagedPath, 'wx');
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let n = 0;
    while ((n = fs.readSync(rfd, buf, 0, buf.length, null)) > 0) {
      total += n;
      const chunk = n === buf.length ? buf : buf.subarray(0, n);
      h.update(chunk);
      let off = 0;
      while (off < chunk.length) {
        off += fs.writeSync(wfd, chunk, off, chunk.length - off);
      }
    }
  } finally {
    try { fs.closeSync(rfd); } catch {}
    if (wfd >= 0) try { fs.closeSync(wfd); } catch {}
  }
  if (typeof expectedBytes === 'number' && total !== expectedBytes) {
    throw new Error('源码目录文件大小校验失败：' + rel);
  }
  const actualSha = h.digest('hex');
  if (expectedSha && actualSha !== expectedSha) {
    throw new Error('源码目录文件校验失败：' + rel);
  }
  return { sha256: actualSha, bytes: total };
}

function normPath(p) {
  return process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(1, ms));
}

function checkRel(rel) {
  const parts = typeof rel === 'string' ? rel.split('/') : [];
  if (
    !parts.length ||
    parts.some((s) => !s || s === '.' || s === '..' || /[\\:\x00-\x1f]|[ .]$/.test(s) || s.toLowerCase() === '.git') ||
    PROTECTED_TOP.has(parts[0].toLowerCase()) ||
    parts[0].toLowerCase() === RECEIPT_NAME.toLowerCase()
  ) {
    throw new Error('非受管应用路径：' + rel);
  }
  return rel;
}

const checkedNoLinkDirs = new Set();
function noLinks(p) {
  const key = normPath(p);
  if (checkedNoLinkDirs.has(key)) return;
  const parent = path.dirname(p);
  if (parent !== p) noLinks(parent);
  try {
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) throw new Error('更新路径不能是符号链接：' + p);
    if (st.isDirectory()) checkedNoLinkDirs.add(key);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
}

function renameWithRetry(from, to, retries = 10) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (e) {
      lastErr = e;
      if (e && (e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'EACCES') && i + 1 < retries) {
        sleepSync(220);
        continue;
      }
      // Both sides of a swap must be on the installation volume. Never
      // substitute a non-atomic copy/unlink when a mount point intervenes.
      throw e;
    }
  }
  throw lastErr;
}

function buildCleanDesktopEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^(VSCODE_|ELECTRON_|CHROME_|NODE_OPTIONS|ORIGINAL_XDG_CURRENT_DESKTOP)/i.test(k)) {
      delete env[k];
    }
  }
  return env;
}

function restoreConfirmBeforeClose() {
  if (!restoreConfirmB64) return;
  let spec;
  try { spec = JSON.parse(Buffer.from(restoreConfirmB64, 'base64').toString('utf8')); } catch { return; }
  const cands = [
    settingsPathArg,
    process.env.ALLDE_DATA_ROOT ? path.join(process.env.ALLDE_DATA_ROOT, 'user-data', 'User', 'settings.json') : '',
    process.env.VSCODE_PORTABLE ? path.join(process.env.VSCODE_PORTABLE, 'user-data', 'User', 'settings.json') : '',
    path.join(targetDir, 'data', 'user-data', 'User', 'settings.json'),
    process.env.APPDATA ? path.join(process.env.APPDATA, 'AllDe', 'User', 'settings.json') : ''
  ].filter(Boolean);
  const seen = new Set();
  for (const p of cands) {
    const k = normPath(p);
    if (seen.has(k) || !fs.existsSync(p)) continue;
    seen.add(k);
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (!parsed || typeof parsed !== 'object') continue;
      if (spec.hadValue) parsed['window.confirmBeforeClose'] = spec.value;
      else delete parsed['window.confirmBeforeClose'];
      fs.writeFileSync(p, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
      log('restored window.confirmBeforeClose in ' + p);
      return;
    } catch (e) {
      log('restore confirmBeforeClose skipped for ' + p + ': ' + (e.message || e));
    }
  }
}

function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return Boolean(e && e.code === 'EPERM');
  }
}

function queryTargetProcesses() {
  if (process.platform !== 'win32') return 0;
  if (helperExeArg && fs.existsSync(helperExeArg)) {
    try {
      const raw = cp.execFileSync(helperExeArg, ['count-under', targetDir, String(process.pid)], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 6000
      }).trim();
      if (/^\d+$/.test(raw)) return Number(raw);
    } catch (e) {
      log('helper count-under fallback to powershell: ' + (e.message || e));
    }
  }
  const prefix = path.resolve(targetDir).replace(/[\\/]+$/, '') + '\\';
  const ps = [
    "$ErrorActionPreference='Stop'",
    "$prefix=[IO.Path]::GetFullPath($env:OC_UPD_TARGET).TrimEnd('\\')+'\\'",
    `$procs=@(Get-CimInstance Win32_Process -Property ProcessId,ExecutablePath | Where-Object { $_.ProcessId -ne $PID -and $_.ProcessId -ne ${process.pid} -and $_.ExecutablePath -and $_.ExecutablePath.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase) })`,
    "[string]$procs.Count"
  ].join('; ');
  try {
    const raw = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      env: { ...process.env, OC_UPD_TARGET: prefix },
      encoding: 'utf8',
      windowsHide: true,
      timeout: 12000
    }).trim();
    if (!/^\d+$/.test(raw)) throw new Error('无法确认应用退出状态');
    return Number(raw);
  } catch (e) {
    log('queryTargetProcesses error: ' + (e.message || e));
    throw e;
  }
}

function waitForTargetOffline() {
  if (skipProcessWait || process.platform !== 'win32') {
    if (coordinated) throw new Error('安全更新必须检查 Windows 进程状态');
    return;
  }
  const until = Date.now() + 60_000;
  while (waitPids.some(isPidAlive) && Date.now() < until) {
    checkCancelled();
    sleepSync(60);
  }
  while (Date.now() < until) {
    checkCancelled();
    if (queryTargetProcesses() === 0) {
      checkCancelled();
      offline = true;
      return;
    }
    sleepSync(120);
  }
  throw new Error('原程序仍在运行，取消切换，不强制关闭任何进程');
}

function relaunchAllDe() {
  if (!relaunch) return;
  const exe = path.join(targetDir, 'AllDe.exe');
  if (!fs.existsSync(exe)) {
    log('relaunch skipped: AllDe.exe not found at ' + exe);
    return;
  }
  const cleanEnv = buildCleanDesktopEnv();
  try {
    const child = cp.spawn(exe, [], {
      cwd: targetDir,
      env: cleanEnv,
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    child.unref();
    log('relaunched AllDe.exe pid=' + (child.pid || 0));
  } catch (e) {
    log('direct spawn relaunch failed, trying Start-Process: ' + (e.message || e));
    try {
      cp.execFileSync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        `Start-Process -FilePath '${exe.replace(/'/g, "''")}' -WorkingDirectory '${targetDir.replace(/'/g, "''")}'`
      ], { env: cleanEnv, stdio: 'ignore', windowsHide: true, timeout: 10000 });
    } catch (e2) {
      log('Start-Process relaunch failed: ' + (e2.message || e2));
    }
  }
}

function main() {
  log(`START source=${sourceDir} target=${targetDir}${hasFlag('--job-escaped') ? ' [job-escaped]' : ''}`);
  if (coordinated) {
    if (!/^[a-f0-9]{64}$/.test(expectedDigest) || !/^allde-switch-[a-zA-Z0-9]+$/.test(path.basename(__dirname)) ||
        normPath(path.dirname(__dirname)) !== normPath(os.tmpdir())) throw new Error('无效的安全更新参数');
    if (tryEscapeJobObject()) return;
    // A timed-out launcher can still have spawned us. At most one worker may swap.
    fs.writeFileSync(marker('owner'), String(process.pid), { flag: 'wx' });
    claimed = true;
  }
  if (!targetDir || normPath(targetDir) === normPath(path.parse(targetDir).root)) throw new Error('无效的目标目录');
  if (normPath(sourceDir) === normPath(targetDir)) {
    log('source equals target; nothing to copy');
    return;
  }
  noLinks(sourceDir);
  noLinks(targetDir);

  const srcReceiptPath = path.join(sourceDir, RECEIPT_NAME);
  noLinks(srcReceiptPath);
  if (!fs.existsSync(srcReceiptPath)) throw new Error('源码 allde 目录缺少 ALLDE-RELEASE.json：' + sourceDir);
  const srcReceipt = JSON.parse(fs.readFileSync(srcReceiptPath, 'utf8'));
  if (coordinated && digestOf(srcReceipt) !== expectedDigest) throw new Error('源码包已变化，请重新确认更新');
  if (!Array.isArray(srcReceipt?.files) || !srcReceipt.files.length) throw new Error('源码 ALLDE-RELEASE.json 清单不完整');

  const dstReceiptPath = path.join(targetDir, RECEIPT_NAME);
  noLinks(dstReceiptPath);
  if (!fs.existsSync(dstReceiptPath)) throw new Error('目标目录缺少受管清单 ALLDE-RELEASE.json');
  const dstReceipt = JSON.parse(fs.readFileSync(dstReceiptPath, 'utf8'));
  const priorMap = new Map();
  for (const f of Array.isArray(dstReceipt?.files) ? dstReceipt.files : []) {
    const k = String(f?.path || f?.rel || '').replaceAll('\\', '/');
    if (k) priorMap.set(k, f);
  }

  if (!coordinated) waitForTargetOffline();

  const srcNames = new Set();
  const added = [];
  const updated = [];
  const nextFiles = [];

  for (const entry of srcReceipt.files) {
    checkCancelled();
    const rel = checkRel(String(entry.path || entry.rel || '').replaceAll('\\', '/'));
    srcNames.add(rel);
    const expectedSha = String(entry.sha256 || '');
    const prev = priorMap.get(rel);
    if (prev && expectedSha && prev.sha256 === expectedSha && prev.bytes === entry.bytes) {
      if (coordinated) {
        nextFiles.push({
          path: rel,
          rel,
          bytes: entry.bytes,
          sha256: expectedSha,
          sourceMtimeMs: entry.sourceMtimeMs ?? prev.sourceMtimeMs,
          targetMtimeMs: prev.targetMtimeMs
        });
        continue;
      }
      const dstAbsFast = path.join(targetDir, ...rel.split('/'));
      if (fs.existsSync(dstAbsFast)) {
        const dstStatFast = fs.statSync(dstAbsFast);
        if (dstStatFast.isFile() && dstStatFast.size === entry.bytes) {
          nextFiles.push({
            path: rel,
            rel,
            bytes: entry.bytes,
            sha256: expectedSha,
            sourceMtimeMs: entry.sourceMtimeMs ?? prev.sourceMtimeMs,
            targetMtimeMs: dstStatFast.mtimeMs
          });
          continue;
        }
      }
    }
    const srcAbs = path.join(sourceDir, ...rel.split('/'));
    noLinks(srcAbs);
    const srcStat = fs.statSync(srcAbs);
    if (srcStat.size !== entry.bytes) {
      throw new Error('源码目录文件大小校验失败：' + rel);
    }
    const dstAbs = path.join(targetDir, ...rel.split('/'));
    noLinks(dstAbs);
    if (fs.existsSync(dstAbs)) {
      const dstStat = fs.lstatSync(dstAbs);
      if (dstStat.isSymbolicLink()) throw new Error('更新路径不能是符号链接：' + dstAbs);
      if (dstStat.isDirectory()) throw new Error('目标路径存在同名目录冲突：' + rel);
      updated.push({ rel, srcAbs, dstAbs, bytes: entry.bytes, sha256: expectedSha, mtimeMs: srcStat.mtimeMs });
    } else {
      added.push({ rel, srcAbs, dstAbs, bytes: entry.bytes, sha256: expectedSha, mtimeMs: srcStat.mtimeMs });
    }
  }

  const removed = [];
  for (const [rel] of priorMap.entries()) {
    if (srcNames.has(rel)) continue;
    try { checkRel(rel); } catch { continue; }
    const dstAbs = path.join(targetDir, ...rel.split('/'));
    if (fs.existsSync(dstAbs) && fs.lstatSync(dstAbs).isFile()) {
      removed.push({ rel, dstAbs });
    }
  }

  log(`diff: added=${added.length} updated=${updated.length} removed=${removed.length} unchanged=${nextFiles.length}`);

  // %TEMP% can be on C: while AllDe runs on E:. Keep staging and rollback
  // next to the installation, not in it or on a different volume.
  const txDir = fs.mkdtempSync(path.join(path.dirname(targetDir), '.allde-liveupd-'));
  const stageDir = path.join(txDir, 'stage');
  const backupDir = path.join(txDir, 'backup');

  const allWrite = [...added, ...updated];
  const swapped = [];
  let committed = false;

  try {
    fs.mkdirSync(stageDir);
    fs.mkdirSync(backupDir);
    for (const item of allWrite) {
      checkCancelled();
      const stagedPath = path.join(stageDir, ...item.rel.split('/'));
      fs.mkdirSync(path.dirname(stagedPath), { recursive: true });
      const verified = stageAndVerifyFile(item.srcAbs, stagedPath, item.bytes, item.sha256, item.rel);
      item.sha256 = verified.sha256;
      item.stagedPath = stagedPath;
    }

    for (const item of allWrite) {
      const st = fs.statSync(item.stagedPath);
      nextFiles.push({ path: item.rel, rel: item.rel, bytes: item.bytes, sha256: item.sha256, sourceMtimeMs: item.mtimeMs, targetMtimeMs: st.mtimeMs });
    }
    nextFiles.sort((a, b) => a.path.localeCompare(b.path));

    if (coordinated) {
      // Preparation is read-only with respect to the running installation. Neither
      // a timeout nor disappearance of the parent is authorization to proceed.
      authorizeSwitch();
      waitForTargetOffline();
      noLinks(dstReceiptPath);
      if (digestOf(JSON.parse(fs.readFileSync(dstReceiptPath, 'utf8'))) !== digestOf(dstReceipt)) throw new Error('运行目录已被另一更新更改');
      for (const item of allWrite) {
        noLinks(item.stagedPath);
        if (!fs.existsSync(item.stagedPath) || fs.statSync(item.stagedPath).size !== item.bytes) throw new Error('切换前校验失败：' + item.rel);
      }
    }
    checkCancelled();
    const receiptStage = path.join(stageDir, RECEIPT_NAME);
    fs.writeFileSync(receiptStage, JSON.stringify({
      ...srcReceipt,
      updateHandoffId: handoffId,
      updatedAt: new Date().toISOString(),
      files: nextFiles
    }, null, 2) + '\n', 'utf8');

    const ops = [
      ...allWrite.map((x) => ({ rel: x.rel, dstAbs: x.dstAbs, stagedPath: x.stagedPath })),
      ...removed.map((x) => ({ rel: x.rel, dstAbs: x.dstAbs, stagedPath: null })),
      { rel: RECEIPT_NAME, dstAbs: dstReceiptPath, stagedPath: receiptStage }
    ];

    if (coordinated && queryTargetProcesses() !== 0) {
      offline = false;
      throw new Error('发现重新打开的窗口，未替换运行文件');
    }
    for (const op of ops) {
      noLinks(op.dstAbs);
      fs.mkdirSync(path.dirname(op.dstAbs), { recursive: true });
      const rec = { dstAbs: op.dstAbs, backupPath: null, installed: false };
      swapped.push(rec);
      if (fs.existsSync(op.dstAbs)) {
        const bp = path.join(backupDir, ...op.rel.split('/'));
        fs.mkdirSync(path.dirname(bp), { recursive: true });
        renameWithRetry(op.dstAbs, bp);
        rec.backupPath = bp;
      }
      if (op.stagedPath) {
        renameWithRetry(op.stagedPath, op.dstAbs);
        rec.installed = true;
      }
    }
    committed = true;
    log(`SUCCESS synced from ${sourceDir} changes=${allWrite.length} removed=${removed.length}`);
  } catch (err) {
    log('ERROR applying update, rolling back: ' + (err && err.stack || err));
    if (!committed) {
      for (const rec of swapped.reverse()) {
        try {
          if (rec.installed && fs.existsSync(rec.dstAbs)) fs.unlinkSync(rec.dstAbs);
          if (rec.backupPath) renameWithRetry(rec.backupPath, rec.dstAbs);
        } catch (restoreError) {
          rollbackIncomplete = true;
          log(`ROLLBACK FAILED: ${rec.dstAbs}: ${restoreError.message}; retained ${backupDir}`);
        }
      }
    }
    throw err;
  } finally {
    if (!rollbackIncomplete) try { fs.rmSync(txDir, { recursive: true, force: true }); } catch {}
    restoreConfirmBeforeClose();
  }
}

try {
  main();
  if (!handedOff) relaunchAllDe();
} catch (err) {
  log('FATAL: ' + (err && err.stack || err));
  if (claimed) try { fs.writeFileSync(marker('failed'), '1', { flag: 'wx' }); } catch {}
  restoreConfirmBeforeClose();
  if (offline && !rollbackIncomplete) relaunchAllDe();
  process.exitCode = 1;
} finally {
  if (claimed && (offline || fs.existsSync(marker('cancel')))) {
    for (const file of ['ready.tmp', 'ready', 'go.tmp', 'go', 'cancel', 'failed', 'owner', 'escape-env.json', 'run-escaped.cmd', 'update.cjs']) {
      try { fs.unlinkSync(marker(file)); } catch {}
    }
    try { fs.rmdirSync(__dirname); } catch {}
  }
}
