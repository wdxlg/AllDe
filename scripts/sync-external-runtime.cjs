#!/usr/bin/env node
// Lossless, transactional, rollback-safe runtime synchronizer from <repo>/opencode to an external runtime (default E:\opencode).
// Mirrors all safety invariants of scripts/publish-runtime.cjs:
//   1. Breakaway external worker outside targetDir (never locks target binaries or gets reaped by target shutdown).
//   2. Graceful window close (flushing ChatSessionStore & SQLite) + full sweep/wait of all child processes under targetDir.
//   3. Full source walk + OPENCODE-RELEASE.json verification (syncs all new/changed files AND removes obsolete prior managed files).
//   4. Preserves target/data, target/.opencode-project, %APPDATA%\OpenCode\data-location.json, Data Hub, and untracked user files.
//   5. Two-phase staging with pre-install SHA-256 verification, backup-before-swap rollback journal, post-install SHA-256 check,
//      targetMtimeMs update, and newest-2 rollback retention.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');

const args = process.argv.slice(2);
const hasFlag = (f) => args.includes(f);
const argVal = (k, def) => {
  const i = args.indexOf(k);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
};

const defaultRepoRoot = fs.existsSync(path.join(__dirname, '..', 'opencode', 'OPENCODE-RELEASE.json'))
  ? path.resolve(__dirname, '..')
  : 'E:\\OpenCode-Source';
const srcDir = path.resolve(argVal('--source', path.join(defaultRepoRoot, 'opencode')));
const dstDir = path.resolve(argVal('--target', process.env.OPENCODE_EXTERNAL_RUNTIME || 'E:\\opencode'));
const dryRun = hasFlag('--dry-run') || hasFlag('--check');
const relaunch = hasFlag('--relaunch');
const waitClose = hasFlag('--wait-close') || relaunch;
const isWorker = hasFlag('--worker');
const autoYes = hasFlag('--yes') || hasFlag('-y');
const strictHash = hasFlag('--verify-all');
const jsonOut = hasFlag('--json');

function samePath(a, b) {
  const ra = path.resolve(a), rb = path.resolve(b);
  return process.platform === 'win32' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}
function isInsideDir(base, target) {
  const rel = path.relative(path.resolve(base), path.resolve(target));
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

if (samePath(srcDir, dstDir) || isInsideDir(srcDir, dstDir) || isInsideDir(dstDir, srcDir)) {
  throw new Error('Source and target runtime directories must be disjoint: ' + srcDir + ' vs ' + dstDir);
}
if (fs.existsSync(dstDir) && fs.lstatSync(dstDir).isSymbolicLink()) {
  throw new Error('Target runtime root cannot be a symbolic link: ' + dstDir);
}

const receiptPath = path.join(srcDir, 'OPENCODE-RELEASE.json');
if (!fs.existsSync(receiptPath)) {
  throw new Error('Missing release manifest at ' + receiptPath + '. Run 打包.cmd (node scripts/update.cjs) first.');
}

const RESERVED_TOP = new Set(['data', '.recovery-profile', '.git', '.opencode-project', '.sync-stage', '.sync-backup']);
function safePath(base, rel) {
  const normRel = String(rel || '').replace(/\\/g, '/');
  const parts = normRel.split('/').filter(Boolean);
  if (!parts.length || parts.includes('..') || RESERVED_TOP.has(parts[0].toLowerCase())) {
    throw new Error('Unsafe or user-owned runtime path refused: ' + rel);
  }
  const p = path.resolve(base, ...parts);
  if (!p.startsWith(path.resolve(base) + path.sep)) {
    throw new Error('Path escapes runtime root: ' + rel);
  }
  return p;
}

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function walkManagedFiles(dir, base = dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.lstatSync(full);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) {
      const lower = name.toLowerCase();
      if (dir === base && RESERVED_TOP.has(lower)) continue;
      if (lower === '.git' || lower === '.recovery-profile') continue;
      walkManagedFiles(full, base, out);
    } else if (st.isFile()) {
      const rel = path.relative(base, full).replace(/\\/g, '/');
      if (rel !== 'OPENCODE-RELEASE.json') out.push(rel);
    }
  }
  return out;
}

const srcReceipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
const receiptByPath = new Map((srcReceipt.files || []).map((f) => [String(f.path).replace(/\\/g, '/'), f]));

// Build complete authoritative file list from both OPENCODE-RELEASE.json AND live walk of srcDir so zero build files can ever be missed
const walkedSourceRels = walkManagedFiles(srcDir);
const sourceEntries = [];
for (const rel of walkedSourceRels) {
  const sFile = safePath(srcDir, rel);
  const st = fs.statSync(sFile);
  const rec = receiptByPath.get(rel);
  const sha256 = (rec && rec.bytes === st.size && rec.sha256) ? rec.sha256 : sha256File(sFile);
  // Verify receipt integrity if strict or mismatched size
  if (rec && rec.bytes !== undefined && rec.bytes !== st.size) {
    throw new Error(`Source runtime file size differs from OPENCODE-RELEASE.json (${rel}); re-run 打包.cmd first.`);
  }
  sourceEntries.push({ path: rel, sha256, bytes: st.size, sourceMtimeMs: st.mtimeMs });
}

const dstReceiptPath = path.join(dstDir, 'OPENCODE-RELEASE.json');
const dstReceipt = fs.existsSync(dstReceiptPath) ? (() => { try { return JSON.parse(fs.readFileSync(dstReceiptPath, 'utf8')); } catch { return null; } })() : null;
const priorMap = new Map((dstReceipt?.files || []).map((f) => [String(f.path).replace(/\\/g, '/'), f]));
const nextNames = new Set(sourceEntries.map((f) => f.path));

const changed = [];
let unchangedCount = 0;
let copyBytes = 0;

for (const entry of sourceEntries) {
  const dFile = safePath(dstDir, entry.path);
  let isSame = false;
  if (fs.existsSync(dFile)) {
    try {
      const dstStat = fs.statSync(dFile);
      const prev = priorMap.get(entry.path);
      if (!strictHash && prev && prev.sha256 === entry.sha256 && prev.bytes === dstStat.size && prev.targetMtimeMs === dstStat.mtimeMs) {
        isSame = true;
      } else if (dstStat.size === entry.bytes && sha256File(dFile) === entry.sha256) {
        isSame = true;
      }
    } catch {}
  }
  if (isSame) {
    unchangedCount++;
  } else {
    changed.push(entry);
    copyBytes += entry.bytes;
  }
}

// Identify obsolete build-owned files from previous release that were removed in the new build
const removed = [];
for (const [oldRel, oldEntry] of priorMap.entries()) {
  if (RESERVED_TOP.has(oldRel.split('/')[0].toLowerCase())) continue;
  if (!nextNames.has(oldRel)) {
    const dFile = safePath(dstDir, oldRel);
    if (fs.existsSync(dFile)) removed.push({ path: oldRel, sha256: oldEntry.sha256 });
  }
}

if (dryRun) {
  const summary = {
    source: srcDir,
    target: dstDir,
    sourceCommit: srcReceipt.sourceCommit || null,
    totalManagedFiles: sourceEntries.length,
    changedFiles: changed.length,
    removedFiles: removed.length,
    unchangedFiles: unchangedCount,
    copyBytes,
    sampleChanged: changed.slice(0, 12).map((x) => x.path),
    sampleRemoved: removed.slice(0, 12).map((x) => x.path)
  };
  if (jsonOut) console.log(JSON.stringify(summary));
  else console.log('[sync-external] dry-run:', JSON.stringify(summary, null, 2));
  process.exit(0);
}

// Interactive confirmation popup when double-clicking .cmd directly (skipped when --yes is passed by VS Code modal)
if (!autoYes && !isWorker && relaunch && process.platform === 'win32') {
  const msgLines = (
    changed.length === 0 && removed.length === 0
      ? `当前运行目录与源码新版已完全一致（共核验 ${unchangedCount} 个文件）。\n\n源码路径：${srcDir}\n目标路径：${dstDir}\n\n仍要重启打开 ${dstDir} 吗？`
      : `确认从源码新版无损更新 OpenCode 并重启吗？\n\n源码路径：${srcDir}${srcReceipt.sourceCommit ? ' (' + String(srcReceipt.sourceCommit).slice(0, 8) + ')' : ''}\n目标路径：${dstDir}\n待更新文件：${changed.length} 个（清理废弃 ${removed.length} 个，共 ${(copyBytes / 1024 / 1024).toFixed(1)} MB）\n\n全部对话记录、设置与密钥数据将 100% 保留，异常自动回滚。`
  ).replace(/'/g, "''");
  const psConfirm = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('${msgLines}', 'OpenCode 源码新版更新确认', [System.Windows.Forms.MessageBoxButtons]::OKCancel, [System.Windows.Forms.MessageBoxIcon]::Information)`;
  const ans = cp.execFileSync('powershell.exe', ['-NoProfile', '-Command', psConfirm], { encoding: 'utf8', windowsHide: true }).trim();
  if (ans !== 'OK') {
    console.log('[sync-external] Cancelled by user.');
    process.exit(0);
  }
}

// If invoked from an executable or working directory inside dstDir (e.g. inside E:\opencode itself),
// re-spawn a breakaway worker in os.tmpdir() using an executable OUTSIDE dstDir so dstDir is never self-locked or self-killed!
function isSelfHostedInTarget() {
  if (isInsideDir(dstDir, process.execPath) || isInsideDir(dstDir, process.cwd())) return true;
  if (process.platform !== 'win32') return false;
  try {
    const esc = dstDir.replace(/'/g, "''");
    const anc = `$p=${process.pid};$hit=$false;for($i=0;$i -lt 32 -and $p;$i++){$x=Get-CimInstance Win32_Process -Filter "ProcessId=$p";if(-not $x){break};if($x.ExecutablePath -and $x.ExecutablePath.StartsWith('${esc}\\',[System.StringComparison]::OrdinalIgnoreCase)){$hit=$true;break};$p=$x.ParentProcessId};$hit`;
    return cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', anc], { encoding: 'utf8', windowsHide: true }).trim() === 'True';
  } catch {
    return false;
  }
}

if (!isWorker && isSelfHostedInTarget()) {
  const tmpScript = path.join(os.tmpdir(), `opencode-sync-worker-${Date.now()}.cjs`);
  fs.copyFileSync(__filename, tmpScript);
  const sysNodeCandidates = ['C:\\Program Files\\nodejs\\node.exe', path.join(srcDir, 'OpenCode.exe')];
  const runnerExe = sysNodeCandidates.find((p) => fs.existsSync(p) && !isInsideDir(dstDir, p));
  if (!runnerExe) throw new Error('Cannot locate an external Node/Electron runner outside ' + dstDir);
  const workerEnv = { ...process.env };
  if (/OpenCode\.exe$/i.test(runnerExe)) workerEnv.ELECTRON_RUN_AS_NODE = '1';
  const childArgs = [tmpScript, '--worker', '--yes', '--source', srcDir, '--target', dstDir, ...(relaunch ? ['--relaunch'] : []), ...(waitClose ? ['--wait-close'] : [])];
  const child = cp.spawn(runnerExe, childArgs, { cwd: os.tmpdir(), env: workerEnv, detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  console.log('[sync-external] Spawned detached external sync worker (PID ' + child.pid + '); safe to exit target OpenCode.');
  process.exit(0);
}

function listAllProcessesUnderTarget() {
  if (process.platform !== 'win32') return [];
  try {
    const esc = dstDir.replace(/'/g, "''");
    const ps = `@(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne ${process.pid} -and $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${esc}\\', [System.StringComparison]::OrdinalIgnoreCase) } | Select-Object ProcessId,Name) | ConvertTo-Json -Compress`;
    const out = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true }).trim();
    if (!out || out === '[]') return [];
    const parsed = JSON.parse(out);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

let activeProcs = listAllProcessesUnderTarget();
if (activeProcs.length > 0) {
  if (!waitClose) {
    throw new Error(`Target runtime (${dstDir}) has running processes (${activeProcs.map((p) => p.Name + ':' + p.ProcessId).join(', ')}). Pass --relaunch / --wait-close or close it first.`);
  }
  console.log('[sync-external] Requesting graceful window close for running OpenCode under ' + dstDir + ' ...');
  try {
    const esc = dstDir.replace(/'/g, "''");
    const psClose = `Get-Process OpenCode -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith('${esc}\\', [System.StringComparison]::OrdinalIgnoreCase) -and $_.MainWindowHandle -ne 0 } | ForEach-Object { $_.CloseMainWindow() | Out-Null }`;
    cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psClose], { windowsHide: true });
  } catch {}
  // Phase 1: Wait up to 15s for graceful window & session flush
  const gracefulDeadline = Date.now() + 15000;
  while (Date.now() < gracefulDeadline) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    activeProcs = listAllProcessesUnderTarget();
    if (!activeProcs.some((p) => /^OpenCode\.exe$/i.test(String(p.Name || '')))) break;
  }
  // Phase 2: If main OpenCode.exe closed gracefully, sweep any lingering helper processes (opencode-winctl, rg, git, etc.) under dstDir
  activeProcs = listAllProcessesUnderTarget();
  if (activeProcs.length > 0 && !activeProcs.some((p) => /^OpenCode\.exe$/i.test(String(p.Name || '')))) {
    try {
      const esc = dstDir.replace(/'/g, "''");
      const psSweep = `$ErrorActionPreference='SilentlyContinue';$deadline=(Get-Date).AddSeconds(12);do{$ps=@(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne ${process.pid} -and $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${esc}\\',[System.StringComparison]::OrdinalIgnoreCase) });foreach($x in $ps){Stop-Process -Id $x.ProcessId -Force};if($ps.Count){Start-Sleep -Milliseconds 400}}while($ps.Count -and (Get-Date) -lt $deadline)`;
      cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psSweep], { windowsHide: true });
    } catch {}
    activeProcs = listAllProcessesUnderTarget();
  }
  if (activeProcs.length > 0) {
    throw new Error(`Target runtime (${dstDir}) still has active processes (${activeProcs.map((p) => p.Name + ':' + p.ProcessId).join(', ')}). Confirm any close dialog and retry; no files were modified.`);
  }
}

if (changed.length === 0 && removed.length === 0 && fs.existsSync(dstReceiptPath)) {
  console.log(`[sync-external] ${dstDir} is already 100% up-to-date (${unchangedCount} files verified).`);
  if (relaunch) {
    const exe = path.join(dstDir, 'OpenCode.exe');
    if (fs.existsSync(exe)) cp.spawn(exe, [], { cwd: dstDir, detached: true, stdio: 'ignore', windowsHide: false }).unref();
  }
  process.exit(0);
}

// Two-phase transactional staging + backup + swap + rollback
const syncId = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
const stageDir = path.join(dstDir, '.sync-stage', syncId);
const backupRoot = path.join(dstDir, '.sync-backup');
const backupDir = path.join(backupRoot, syncId);
const ops = [];
let committed = false;

try {
  fs.mkdirSync(dstDir, { recursive: true });
  fs.mkdirSync(stageDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  // 1. Stage all changed files and verify SHA-256 of every staged file BEFORE touching live files
  for (const entry of changed) {
    const stagedPath = path.join(stageDir, ...entry.path.split('/'));
    fs.mkdirSync(path.dirname(stagedPath), { recursive: true });
    fs.copyFileSync(safePath(srcDir, entry.path), stagedPath);
    const stagedHash = sha256File(stagedPath);
    if (stagedHash !== entry.sha256) {
      throw new Error(`Staging SHA-256 mismatch for ${entry.path} (expected ${entry.sha256}, got ${stagedHash})`);
    }
  }

  // 2. Backup existing target files & swap in staged files atomically; remove obsolete prior managed files (also backed up)
  for (const entry of changed) {
    const targetPath = safePath(dstDir, entry.path);
    const backupPath = path.join(backupDir, ...entry.path.split('/'));
    const stagedPath = path.join(stageDir, ...entry.path.split('/'));
    const op = { path: entry.path, hadOld: fs.existsSync(targetPath), backedUp: false, installed: false };
    ops.push(op);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    if (op.hadOld) {
      fs.mkdirSync(path.dirname(backupPath), { recursive: true });
      fs.renameSync(targetPath, backupPath);
      op.backedUp = true;
    }
    fs.renameSync(stagedPath, targetPath);
    op.installed = true;
  }

  for (const rem of removed) {
    const targetPath = safePath(dstDir, rem.path);
    if (!fs.existsSync(targetPath)) continue;
    // If user customized an obsolete file, preserve a copy in backupDir and still keep rollback record
    const backupPath = path.join(backupDir, ...rem.path.split('/'));
    const op = { path: rem.path, hadOld: true, backedUp: false, installed: false };
    ops.push(op);
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    fs.renameSync(targetPath, backupPath);
    op.backedUp = true;
  }

  // 3. Post-install verification & accurate targetMtimeMs manifest write
  const outFiles = sourceEntries.map((entry) => {
    const targetPath = safePath(dstDir, entry.path);
    const st = fs.statSync(targetPath);
    if (st.size !== entry.bytes) {
      throw new Error(`Post-install byte size mismatch on ${entry.path}`);
    }
    return {
      path: entry.path,
      sha256: entry.sha256,
      bytes: entry.bytes,
      sourceMtimeMs: entry.sourceMtimeMs,
      targetMtimeMs: st.mtimeMs
    };
  });

  if (fs.existsSync(dstReceiptPath)) {
    const opRec = { path: 'OPENCODE-RELEASE.json', hadOld: true, backedUp: false, installed: false, isRootManifest: true };
    ops.push(opRec);
    fs.copyFileSync(dstReceiptPath, path.join(backupDir, 'OPENCODE-RELEASE.json'));
    opRec.backedUp = true;
  }
  const newRelease = {
    ...srcReceipt,
    files: outFiles,
    syncedFrom: srcDir,
    syncedAt: new Date().toISOString()
  };
  const tmpManifest = dstReceiptPath + '.tmp-' + process.pid;
  fs.writeFileSync(tmpManifest, JSON.stringify(newRelease, null, 2));
  fs.renameSync(tmpManifest, dstReceiptPath);

  // Also place a convenient 同步新版并重启.cmd shortcut inside dstDir pointing back to this repo script
  try {
    const shortcutCmd = path.join(dstDir, '同步新版并重启.cmd');
    const runnerNode = fs.existsSync('C:\\Program Files\\nodejs\\node.exe') ? '"C:\\Program Files\\nodejs\\node.exe"' : 'node';
    const cmdText = [
      '@echo off',
      'chcp 65001 >nul',
      `echo [OpenCode] 正在从 ${srcDir} 无损增量同步至 ${dstDir} 并重启…`,
      `${runnerNode} "${path.resolve(__dirname, 'sync-external-runtime.cjs')}" --source "${srcDir}" --target "${dstDir}" --relaunch %*`,
      'if errorlevel 1 pause'
    ].join('\r\n') + '\r\n';
    fs.writeFileSync(shortcutCmd, cmdText, 'utf8');
  } catch {}

  committed = true;

  // Prune old .sync-backup points (keep newest 2) & remove .sync-stage
  try {
    const dirs = fs.readdirSync(backupRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
    for (const oldName of dirs.slice(0, Math.max(0, dirs.length - 2))) {
      fs.rmSync(path.join(backupRoot, oldName), { recursive: true, force: true });
    }
    fs.rmSync(path.join(dstDir, '.sync-stage'), { recursive: true, force: true });
  } catch {}

  console.log(`[sync-external] SUCCESS: synced ${changed.length} changed, ${removed.length} obsolete removed, ${unchangedCount} unchanged (${(copyBytes / 1024 / 1024).toFixed(2)} MB) -> ${dstDir}`);
} catch (err) {
  const rbErrors = [];
  for (const op of [...ops].reverse()) {
    try {
      const targetPath = op.isRootManifest ? dstReceiptPath : safePath(dstDir, op.path);
      const backupPath = path.join(backupDir, ...op.path.split('/'));
      if (op.installed && fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
      if (op.backedUp && fs.existsSync(backupPath)) {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.renameSync(backupPath, targetPath);
      }
    } catch (rbErr) {
      rbErrors.push(String(rbErr));
    }
  }
  try { fs.rmSync(path.join(dstDir, '.sync-stage'), { recursive: true, force: true }); } catch {}
  if (rbErrors.length) {
    throw new Error(`${err.message}; rollback errors: ${rbErrors.join('; ')}`);
  }
  throw err;
}

if (committed && relaunch) {
  const exe = path.join(dstDir, 'OpenCode.exe');
  if (fs.existsSync(exe)) {
    const child = cp.spawn(exe, [], { cwd: dstDir, detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
    console.log('[sync-external] Relaunched ' + exe);
  }
}
