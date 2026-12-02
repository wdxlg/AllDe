#!/usr/bin/env node
'use strict';
/**
 * apply-live-update.cjs — OpenCode 源码 opencode 目录独立脱钩更新器（无外部依赖，可复制到 %TEMP% 独立运行）
 * 源目录固定为 <源码>\opencode；绝不依赖或生成 .opencode-packages / .pending-update.json / .update-stage / .update-backup。
 * 流程：等待当前 OpenCode 优雅退出（保护对话与状态落盘）→ 清理残留锁文件子进程 →
 *       SHA-256 校验暂存 → 原子替换（失败自动回滚，绝不动用户数据/对话/配置）→
 *       恢复关闭确认设置 → 自动重开 OpenCode.exe（扩展启动后自动重连 MCP）。
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const RECEIPT_NAME = 'OPENCODE-RELEASE.json';
const PROTECTED_TOP = new Set(['data', 'user-data', 'userdata', '.recovery-profile', '.opencode-data', 'extensions-user', 'logs', '.git']);
const LOG_PATH = path.join(os.tmpdir(), 'opencode-live-update.log');

const argv = process.argv.slice(2);
const getArg = (flag, def = '') => {
  const i = argv.indexOf(flag);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : def;
};
const hasFlag = (flag) => argv.includes(flag);

const sourceDir = path.resolve(getArg('--source', path.join(path.resolve(__dirname, '..'), 'opencode')));
const targetDir = path.resolve(getArg('--target', ''));
const relaunch = !hasFlag('--no-relaunch');
const skipProcessWait = hasFlag('--skip-process-wait');
const restoreConfirmB64 = getArg('--restore-confirm-close', '');
const settingsPathArg = getArg('--settings-path', '');

function log(msg) {
  const line = `[${new Date().toISOString()}] [pid=${process.pid}] ${msg}\n`;
  try { fs.appendFileSync(LOG_PATH, line, 'utf8'); } catch {}
}

function sha256File(filePath) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let n = 0;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      h.update(n === buf.length ? buf : buf.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
  return h.digest('hex');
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

function noLinks(p) {
  const parent = path.dirname(p);
  if (parent !== p) noLinks(parent);
  try {
    if (fs.lstatSync(p).isSymbolicLink()) throw new Error('更新路径不能是符号链接：' + p);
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
      if (e && e.code === 'EXDEV') {
        fs.copyFileSync(from, to);
        fs.unlinkSync(from);
        return;
      }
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
    process.env.OPENCODE_DATA_ROOT ? path.join(process.env.OPENCODE_DATA_ROOT, 'user-data', 'User', 'settings.json') : '',
    process.env.VSCODE_PORTABLE ? path.join(process.env.VSCODE_PORTABLE, 'user-data', 'User', 'settings.json') : '',
    path.join(targetDir, 'data', 'user-data', 'User', 'settings.json'),
    process.env.APPDATA ? path.join(process.env.APPDATA, 'OpenCode', 'User', 'settings.json') : ''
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

function queryTargetProcesses() {
  if (process.platform !== 'win32') return [];
  const prefix = path.resolve(targetDir).replace(/[\\/]+$/, '') + '\\';
  const ps = [
    "$ErrorActionPreference='SilentlyContinue'",
    "$prefix=[IO.Path]::GetFullPath($env:OC_UPD_TARGET).TrimEnd('\\')+'\\'",
    "$guiSet=@{}; Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { $guiSet[$_.Id]=$true }",
    `$procs=@(Get-CimInstance Win32_Process -Property ProcessId,Name,ExecutablePath,CommandLine | Where-Object { $_.ProcessId -ne $PID -and $_.ProcessId -ne ${process.pid} -and (($_.ExecutablePath -and $_.ExecutablePath.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) -or ($_.CommandLine -and $_.CommandLine.Replace('/','\\').IndexOf($prefix,[StringComparison]::OrdinalIgnoreCase) -ge 0)) })`,
    "$out=@($procs | ForEach-Object { [pscustomobject]@{ Id=$_.ProcessId; Name=$_.Name; HasWindow=[bool]$guiSet[$_.ProcessId] } })",
    "if($out.Count -eq 0){'[]'}else{$out | ConvertTo-Json -Compress}"
  ].join('; ');
  try {
    const raw = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      env: { ...process.env, OC_UPD_TARGET: prefix },
      encoding: 'utf8',
      windowsHide: true,
      timeout: 12000
    }).trim();
    if (!raw || raw === '[]') return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch (e) {
    log('queryTargetProcesses error: ' + (e.message || e));
    return [];
  }
}

function requestGracefulGuiClose() {
  if (process.platform !== 'win32') return;
  const prefix = path.resolve(targetDir).replace(/[\\/]+$/, '') + '\\';
  const ps = [
    "$ErrorActionPreference='SilentlyContinue'",
    "$prefix=[IO.Path]::GetFullPath($env:OC_UPD_TARGET).TrimEnd('\\')+'\\'",
    "Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path -and $_.Path.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { [void]$_.CloseMainWindow() }"
  ].join('; ');
  try {
    cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      env: { ...process.env, OC_UPD_TARGET: prefix },
      stdio: 'ignore',
      windowsHide: true,
      timeout: 8000
    });
  } catch {}
}

function killRemainingTargetProcesses(pids) {
  if (process.platform !== 'win32' || !pids.length) return;
  for (const pid of pids) {
    if (!pid || pid === process.pid) continue;
    try {
      cp.execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 6000 });
    } catch {}
  }
}

function waitForTargetOffline() {
  if (skipProcessWait || process.platform !== 'win32') return;
  sleepSync(600);
  const start = Date.now();
  const guiDeadline = start + 45000;
  let nudged = false;
  while (Date.now() < guiDeadline) {
    const procs = queryTargetProcesses();
    if (!procs.length) return;
    const guis = procs.filter((p) => p && p.HasWindow);
    if (!guis.length) break;
    if (!nudged && Date.now() - start > 2500) {
      nudged = true;
      log('GUI still open after 2.5s; sending graceful CloseMainWindow');
      requestGracefulGuiClose();
    }
    sleepSync(400);
  }
  // 窗口隐藏后给 Electron 主进程最多 4.5 秒把 state.vscdb 和对话 .jsonl 优雅写完，避免过早 /F 强杀
  const flushDeadline = Date.now() + 4500;
  while (Date.now() < flushDeadline) {
    const procs = queryTargetProcesses();
    if (!procs.length) return;
    if (!procs.some((p) => /^OpenCode\.exe$/i.test(String(p?.Name || '')))) break;
    sleepSync(350);
  }
  const cleanupDeadline = Date.now() + 12000;
  while (Date.now() < cleanupDeadline) {
    const procs = queryTargetProcesses();
    if (!procs.length) return;
    log('Stopping ' + procs.length + ' lingering process(es) locking target: ' + procs.map((p) => `${p.Name}(${p.Id})`).join(', '));
    killRemainingTargetProcesses(procs.map((p) => Number(p.Id)).filter(Boolean));
    sleepSync(450);
  }
}

function relaunchOpenCode() {
  if (!relaunch) return;
  const exe = path.join(targetDir, 'OpenCode.exe');
  if (!fs.existsSync(exe)) {
    log('relaunch skipped: OpenCode.exe not found at ' + exe);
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
    log('relaunched OpenCode.exe pid=' + (child.pid || 0));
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
  log(`START source=${sourceDir} target=${targetDir}`);
  if (!targetDir || normPath(targetDir) === normPath(path.parse(targetDir).root)) throw new Error('无效的目标目录');
  if (normPath(sourceDir) === normPath(targetDir)) {
    log('source equals target; nothing to copy');
    return;
  }
  noLinks(sourceDir);
  noLinks(targetDir);

  const srcReceiptPath = path.join(sourceDir, RECEIPT_NAME);
  noLinks(srcReceiptPath);
  if (!fs.existsSync(srcReceiptPath)) throw new Error('源码 opencode 目录缺少 OPENCODE-RELEASE.json：' + sourceDir);
  const srcReceipt = JSON.parse(fs.readFileSync(srcReceiptPath, 'utf8'));
  if (!Array.isArray(srcReceipt?.files) || !srcReceipt.files.length) throw new Error('源码 OPENCODE-RELEASE.json 清单不完整');

  const dstReceiptPath = path.join(targetDir, RECEIPT_NAME);
  noLinks(dstReceiptPath);
  if (!fs.existsSync(dstReceiptPath)) throw new Error('目标目录缺少受管清单 OPENCODE-RELEASE.json');
  const dstReceipt = JSON.parse(fs.readFileSync(dstReceiptPath, 'utf8'));
  const priorMap = new Map();
  for (const f of Array.isArray(dstReceipt?.files) ? dstReceipt.files : []) {
    const k = String(f?.path || f?.rel || '').replaceAll('\\', '/');
    if (k) priorMap.set(k, f);
  }

  waitForTargetOffline();

  const srcNames = new Set();
  const added = [];
  const updated = [];
  const nextFiles = [];

  for (const entry of srcReceipt.files) {
    const rel = checkRel(String(entry.path || entry.rel || '').replaceAll('\\', '/'));
    srcNames.add(rel);
    const srcAbs = path.join(sourceDir, ...rel.split('/'));
    noLinks(srcAbs);
    const srcStat = fs.statSync(srcAbs);
    const expectedSha = String(entry.sha256 || '');
    if (srcStat.size !== entry.bytes) {
      throw new Error('源码目录文件大小校验失败：' + rel);
    }
    const dstAbs = path.join(targetDir, ...rel.split('/'));
    noLinks(dstAbs);
    const prev = priorMap.get(rel);
    const srcMtimeMatch = (entry.targetMtimeMs != null && Math.abs(entry.targetMtimeMs - srcStat.mtimeMs) < 2500) ||
      (entry.sourceMtimeMs != null && Math.abs(entry.sourceMtimeMs - srcStat.mtimeMs) < 2500);
    if (fs.existsSync(dstAbs)) {
      const dstStat = fs.statSync(dstAbs);
      if (dstStat.isDirectory()) throw new Error('目标路径存在同名目录冲突：' + rel);
      const fastMatch = expectedSha && srcMtimeMatch && prev && prev.sha256 === expectedSha && dstStat.size === entry.bytes &&
        (prev.targetMtimeMs == null || Math.abs(prev.targetMtimeMs - dstStat.mtimeMs) < 2500);
      if (fastMatch) {
        nextFiles.push({ path: rel, rel, bytes: entry.bytes, sha256: expectedSha, sourceMtimeMs: srcStat.mtimeMs, targetMtimeMs: dstStat.mtimeMs });
        continue;
      }
      const sha = expectedSha ? (srcMtimeMatch ? expectedSha : sha256File(srcAbs)) : sha256File(srcAbs);
      if (expectedSha && sha !== expectedSha) throw new Error('源码目录文件校验失败：' + rel);
      if (dstStat.size === entry.bytes && sha256File(dstAbs) === sha) {
        nextFiles.push({ path: rel, rel, bytes: entry.bytes, sha256: sha, sourceMtimeMs: srcStat.mtimeMs, targetMtimeMs: dstStat.mtimeMs });
      } else {
        // 真正要写入更新的文件，强制对源文件做一次完整 SHA-256 校验
        if (expectedSha && sha256File(srcAbs) !== expectedSha) throw new Error('源码目录文件校验失败：' + rel);
        updated.push({ rel, srcAbs, dstAbs, bytes: entry.bytes, sha256: sha, mtimeMs: srcStat.mtimeMs });
      }
      continue;
    }
    const sha = sha256File(srcAbs);
    if (expectedSha && sha !== expectedSha) throw new Error('源码目录文件校验失败：' + rel);
    added.push({ rel, srcAbs, dstAbs, bytes: entry.bytes, sha256: sha, mtimeMs: srcStat.mtimeMs });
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

  const txDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencode-liveupd-'));
  const stageDir = path.join(txDir, 'stage');
  const backupDir = path.join(txDir, 'backup');
  fs.mkdirSync(stageDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  const allWrite = [...added, ...updated];
  const swapped = [];
  let committed = false;

  try {
    for (const item of allWrite) {
      const stagedPath = path.join(stageDir, ...item.rel.split('/'));
      fs.mkdirSync(path.dirname(stagedPath), { recursive: true });
      fs.copyFileSync(item.srcAbs, stagedPath);
      if (sha256File(stagedPath) !== item.sha256) throw new Error('暂存文件校验不一致：' + item.rel);
      item.stagedPath = stagedPath;
    }

    for (const item of allWrite) {
      const st = fs.statSync(item.stagedPath);
      nextFiles.push({ path: item.rel, rel: item.rel, bytes: item.bytes, sha256: item.sha256, sourceMtimeMs: item.mtimeMs, targetMtimeMs: st.mtimeMs });
    }
    nextFiles.sort((a, b) => a.path.localeCompare(b.path));

    const receiptStage = path.join(stageDir, RECEIPT_NAME);
    fs.writeFileSync(receiptStage, JSON.stringify({
      ...srcReceipt,
      updatedAt: new Date().toISOString(),
      files: nextFiles
    }, null, 2) + '\n', 'utf8');

    const ops = [
      ...allWrite.map((x) => ({ rel: x.rel, dstAbs: x.dstAbs, stagedPath: x.stagedPath })),
      ...removed.map((x) => ({ rel: x.rel, dstAbs: x.dstAbs, stagedPath: null })),
      { rel: RECEIPT_NAME, dstAbs: dstReceiptPath, stagedPath: receiptStage }
    ];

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
        try { if (rec.installed && fs.existsSync(rec.dstAbs)) fs.unlinkSync(rec.dstAbs); } catch {}
        try { if (rec.backupPath && fs.existsSync(rec.backupPath)) renameWithRetry(rec.backupPath, rec.dstAbs); } catch {}
      }
    }
    throw err;
  } finally {
    try { fs.rmSync(txDir, { recursive: true, force: true }); } catch {}
    restoreConfirmBeforeClose();
  }
}

try {
  main();
  relaunchOpenCode();
} catch (err) {
  log('FATAL: ' + (err && err.stack || err));
  restoreConfirmBeforeClose();
  relaunchOpenCode();
  process.exit(1);
}
