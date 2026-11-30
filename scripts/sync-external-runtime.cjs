#!/usr/bin/env node
// Incremental, rollback-safe sync from <repo>/opencode to an external runtime install (default E:\opencode).
// Never invoked automatically by update.cjs; runs only when explicitly launched by the user or opencode.syncExternalRuntime.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');

const args = process.argv.slice(2);
const hasFlag = (f) => args.includes(f);
const argVal = (k, def) => {
  const i = args.indexOf(k);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
};

const repoRoot = path.resolve(__dirname, '..');
const srcDir = path.resolve(argVal('--source', path.join(repoRoot, 'opencode')));
const dstDir = path.resolve(argVal('--target', process.env.OPENCODE_EXTERNAL_RUNTIME || 'E:\\opencode'));
const dryRun = hasFlag('--dry-run') || hasFlag('--check');
const relaunch = hasFlag('--relaunch');
const waitClose = hasFlag('--wait-close') || relaunch;
const jsonOut = hasFlag('--json');

if (path.resolve(srcDir).toLowerCase() === path.resolve(dstDir).toLowerCase()) {
  throw new Error('Source and target runtime directories must be distinct: ' + srcDir);
}
const receiptPath = path.join(srcDir, 'OPENCODE-RELEASE.json');
if (!fs.existsSync(receiptPath)) {
  throw new Error('Missing release manifest at ' + receiptPath + '. Run 打包.cmd (node scripts/update.cjs) first.');
}

const srcReceipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
const dstReceiptPath = path.join(dstDir, 'OPENCODE-RELEASE.json');
const dstReceipt = fs.existsSync(dstReceiptPath) ? (() => { try { return JSON.parse(fs.readFileSync(dstReceiptPath, 'utf8')); } catch { return null; } })() : null;
const dstMap = new Map((dstReceipt?.files || []).map((f) => [f.path, f]));

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

const toCopy = [];
let unchanged = 0;
let copyBytes = 0;

for (const entry of srcReceipt.files || []) {
  const rel = entry.path;
  if (!rel || rel.startsWith('data/') || rel.startsWith('data\\')) continue;
  const sFile = path.join(srcDir, rel);
  const dFile = path.join(dstDir, rel);
  if (!fs.existsSync(sFile)) continue;
  let same = false;
  if (fs.existsSync(dFile)) {
    try {
      const dstStat = fs.statSync(dFile);
      const prev = dstMap.get(rel);
      if (prev && prev.sha256 === entry.sha256 && dstStat.size === entry.bytes) {
        same = true;
      } else if (dstStat.size === entry.bytes && sha256File(dFile) === entry.sha256) {
        same = true;
      }
    } catch {}
  }
  if (same) unchanged++;
  else {
    toCopy.push({ rel, sFile, dFile, bytes: entry.bytes || 0 });
    copyBytes += entry.bytes || 0;
  }
}

if (dryRun) {
  const summary = { source: srcDir, target: dstDir, changedFiles: toCopy.length, unchangedFiles: unchanged, copyBytes, samplePaths: toCopy.slice(0, 12).map((x) => x.rel) };
  if (jsonOut) console.log(JSON.stringify(summary));
  else console.log('[sync-external] dry-run:', JSON.stringify(summary, null, 2));
  process.exit(0);
}

function listTargetPids() {
  if (process.platform !== 'win32') return [];
  try {
    const dstNorm = dstDir.replace(/'/g, "''");
    const ps = `Get-Process OpenCode -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith('${dstNorm}', [System.StringComparison]::OrdinalIgnoreCase) } | Select-Object -ExpandProperty Id`;
    const out = cp.execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', windowsHide: true }).trim();
    return out ? out.split(/\r?\n/).map((s) => Number(s.trim())).filter(Boolean) : [];
  } catch {
    return [];
  }
}

let pids = listTargetPids();
if (pids.length > 0) {
  if (!waitClose) {
    throw new Error(`Target OpenCode (${dstDir}) is currently running (PIDs: ${pids.join(', ')}). Pass --relaunch / --wait-close or close it first.`);
  }
  console.log('[sync-external] Requesting graceful window close for PIDs:', pids.join(', '));
  try {
    const dstNorm = dstDir.replace(/'/g, "''");
    const psClose = `Get-Process OpenCode -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith('${dstNorm}', [System.StringComparison]::OrdinalIgnoreCase) -and $_.MainWindowHandle -ne 0 } | ForEach-Object { $_.CloseMainWindow() | Out-Null }`;
    cp.execFileSync('powershell.exe', ['-NoProfile', '-Command', psClose], { windowsHide: true });
  } catch {}
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600);
    pids = listTargetPids();
    if (pids.length === 0) break;
  }
  if (pids.length > 0) {
    throw new Error(`Target OpenCode (${dstDir}) is still open after 20s (possibly waiting on confirmation dialog). Please close the window and re-run.`);
  }
}

fs.mkdirSync(dstDir, { recursive: true });
for (const item of toCopy) {
  fs.mkdirSync(path.dirname(item.dFile), { recursive: true });
  const tmp = item.dFile + '.ocsync.' + process.pid + '.tmp';
  fs.copyFileSync(item.sFile, tmp);
  try {
    fs.renameSync(tmp, item.dFile);
  } catch {
    fs.copyFileSync(tmp, item.dFile);
    try { fs.unlinkSync(tmp); } catch {}
  }
}
fs.copyFileSync(receiptPath, dstReceiptPath);
console.log(`[sync-external] Synced ${toCopy.length} changed file(s) (${(copyBytes / 1024 / 1024).toFixed(2)} MB) to ${dstDir} (${unchanged} unchanged).`);

if (relaunch) {
  const exe = path.join(dstDir, 'OpenCode.exe');
  if (fs.existsSync(exe)) {
    const child = cp.spawn(exe, [], { cwd: dstDir, detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
    console.log('[sync-external] Relaunched ' + exe);
  }
}
