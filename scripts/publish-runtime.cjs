'use strict';
// LOCKED: 唯一打包产物目录为 <source>/opencode。不生成 .opencode-packages / .pending-update.json / .update-stage / .update-backup / opencode.next。
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const root = path.resolve(__dirname, '..');
const dest = path.join(root, 'opencode');
const source = path.join(root, 'generated', 'source-build');
const RECEIPT_NAME = 'OPENCODE-RELEASE.json';
const PROTECTED_TOP = new Set(['data', 'user-data', 'userdata', '.recovery-profile', '.opencode-data', 'extensions-user', 'logs', '.git']);

if (process.platform === 'win32' && path.resolve(dest).toLowerCase() === 'e:\\opencode') {
  throw new Error('Refusing to publish directly into external installation E:\\opencode');
}

const verification = JSON.parse(fs.readFileSync(path.join(root, 'reports', 'build-verification.json'), 'utf8'));
if (!verification.success) throw new Error('Build verification required');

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

function checkRel(rel) {
  const parts = typeof rel === 'string' ? rel.split('/') : [];
  if (
    !parts.length ||
    parts.some((s) => !s || s === '.' || s === '..' || /[\\:\x00-\x1f]|[ .]$/.test(s) || s.toLowerCase() === '.git') ||
    PROTECTED_TOP.has(parts[0].toLowerCase()) ||
    parts[0].toLowerCase() === RECEIPT_NAME.toLowerCase()
  ) {
    throw new Error('Unsafe managed runtime path: ' + rel);
  }
  return rel;
}

function noLinks(p) {
  const parent = path.dirname(p);
  if (parent !== p) noLinks(parent);
  try {
    if (fs.lstatSync(p).isSymbolicLink()) throw new Error('Links are not publishable: ' + p);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
}

function walk(dir, base = dir, result = []) {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n);
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) throw new Error('Links are not publishable: ' + p);
    if (st.isDirectory()) {
      const key = process.platform === 'win32' ? n.toLowerCase() : n;
      if (dir === base && PROTECTED_TOP.has(key)) continue;
      if (key === '.recovery-profile' || key === '.git') continue;
      walk(p, base, result);
    } else if (st.isFile()) {
      result.push(path.relative(base, p).replace(/\\/g, '/'));
    }
  }
  return result;
}

function gitHead() {
  return cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
}

function gitDirty() {
  return !!cp.execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: root, encoding: 'utf8' }).trim();
}

function renameWithRetry(from, to, retries = 8) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (e) {
      lastErr = e;
      if (e && (e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'EACCES') && i + 1 < retries) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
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

function cleanupExtraPackaging() {
  for (const extra of ['.opencode-packages', '.update-stage', '.update-backup', '.pending-update.json', 'opencode.next']) {
    try { fs.rmSync(path.join(root, extra), { recursive: true, force: true }); } catch {}
  }
}

const startedAt = Date.now();
const strict = process.argv.includes('--verify-all');
const lock = path.join(os.tmpdir(), 'opencode-publish-' + crypto.createHash('sha256').update(dest.toLowerCase()).digest('hex').slice(0, 16) + '.lock');

try {
  if (fs.existsSync(lock)) {
    let alive = false;
    try {
      const o = JSON.parse(fs.readFileSync(path.join(lock, 'owner.json'), 'utf8'));
      if (o && o.pid) {
        try { process.kill(o.pid, 0); alive = true; } catch (e) { alive = e.code === 'EPERM'; }
      }
    } catch {}
    if (!alive) fs.rmSync(lock, { recursive: true, force: true });
  }
  fs.mkdirSync(lock);
} catch {
  throw new Error('Another publish into ' + dest + ' is in progress.');
}
fs.writeFileSync(path.join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));

// 临时暂存与备份放系统临时目录（绝不在源码仓库下残留额外打包文件夹）
const txDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opencode-pub-'));
const stageDir = path.join(txDir, 'stage');
const backupDir = path.join(txDir, 'backup');
const ops = [];
let committed = false;

try {
  noLinks(dest);
  fs.mkdirSync(dest, { recursive: true });
  const prevReceiptPath = path.join(dest, RECEIPT_NAME);
  const previous = fs.existsSync(prevReceiptPath) ? JSON.parse(fs.readFileSync(prevReceiptPath, 'utf8')) : { files: [] };
  const prior = new Map((Array.isArray(previous?.files) ? previous.files : []).map((f) => [String(f.path || f.rel || '').replace(/\\/g, '/'), f]));

  const srcRels = walk(source).filter((rel) => rel.toLowerCase() !== RECEIPT_NAME.toLowerCase()).sort();
  const files = srcRels.map((rel) => {
    checkRel(rel);
    const abs = path.join(source, ...rel.split('/'));
    const st = fs.statSync(abs);
    return { path: rel, rel, bytes: st.size, sha256: sha256File(abs), sourceMtimeMs: st.mtimeMs };
  });

  const names = new Set(files.map((f) => f.path));
  const defaultsManifest = JSON.parse(fs.readFileSync(path.join(root, 'defaults', 'manifest.json'), 'utf8'));
  for (const f of defaultsManifest.files) {
    if (!names.has('resources/app/extensions/opencode/defaults/' + f.path)) {
      throw new Error('Missing default asset ' + f.path);
    }
  }

  let hashedFiles = 0;
  const changed = [];
  for (const f of files) {
    const p = path.join(dest, ...f.path.split('/'));
    noLinks(p);
    if (!fs.existsSync(p)) { changed.push(f); continue; }
    const st = fs.statSync(p);
    const old = prior.get(f.path);
    if (!strict && old && old.sha256 === f.sha256 && old.bytes === st.size && (old.targetMtimeMs == null || Math.abs(old.targetMtimeMs - st.mtimeMs) < 2500)) {
      f.targetMtimeMs = st.mtimeMs;
      continue;
    }
    hashedFiles++;
    if (st.size !== f.bytes || sha256File(p) !== f.sha256) {
      changed.push(f);
    } else {
      f.targetMtimeMs = st.mtimeMs;
    }
  }

  const removed = [];
  for (const [rel] of prior.entries()) {
    if (names.has(rel)) continue;
    try { checkRel(rel); } catch { continue; }
    const p = path.join(dest, ...rel.split('/'));
    if (fs.existsSync(p) && fs.lstatSync(p).isFile()) removed.push(rel);
  }

  fs.mkdirSync(stageDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  for (const f of changed) {
    const sp = path.join(stageDir, ...f.path.split('/'));
    fs.mkdirSync(path.dirname(sp), { recursive: true });
    fs.copyFileSync(path.join(source, ...f.path.split('/')), sp);
    if (sha256File(sp) !== f.sha256) throw new Error('Staging hash mismatch: ' + f.path);
    f.targetMtimeMs = fs.statSync(sp).mtimeMs;
  }

  const git = gitHead();
  const dirty = gitDirty();
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const releaseObj = {
    protocol: 'opencode-dir-v1',
    version,
    sourceCommit: git,
    sourceDirty: dirty,
    updatedAt: new Date().toISOString(),
    files
  };
  const receiptJson = JSON.stringify(releaseObj, null, 2) + '\n';
  releaseObj.packageId = crypto.createHash('sha256').update(receiptJson).digest('hex');
  const stagedReceipt = path.join(stageDir, RECEIPT_NAME);
  fs.writeFileSync(stagedReceipt, JSON.stringify(releaseObj, null, 2) + '\n', 'utf8');

  for (const rel of [...changed.map((f) => f.path), ...removed, RECEIPT_NAME]) {
    const target = path.join(dest, ...rel.split('/'));
    const old = path.join(backupDir, ...rel.split('/'));
    const next = path.join(stageDir, ...rel.split('/'));
    const op = { target, old, hadOld: fs.existsSync(target), backedUp: false, installed: false };
    ops.push(op);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (op.hadOld) {
      fs.mkdirSync(path.dirname(old), { recursive: true });
      renameWithRetry(target, old);
      op.backedUp = true;
    }
    if (fs.existsSync(next)) {
      renameWithRetry(next, target);
      op.installed = true;
    }
  }

  fs.mkdirSync(path.join(dest, 'data'), { recursive: true });
  committed = true;
  cleanupExtraPackaging();

  const report = {
    success: true,
    deferred: false,
    elapsedMs: Date.now() - startedAt,
    hashedFiles,
    destination: dest,
    packageId: releaseObj.packageId,
    sourceCommit: git,
    sourceDirty: dirty,
    managedFiles: files.length,
    changedFiles: changed.length,
    unchangedFiles: files.length - changed.length,
    removedFiles: removed.length,
    userDataPreserved: true,
    at: new Date().toISOString()
  };
  fs.writeFileSync(path.join(root, 'reports', 'runtime-update.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('RUNTIME_UPDATE ' + JSON.stringify(report));
} catch (e) {
  if (!committed) {
    for (const op of [...ops].reverse()) {
      try { if (op.installed && fs.existsSync(op.target)) fs.unlinkSync(op.target); } catch {}
      try { if (op.backedUp && fs.existsSync(op.old)) renameWithRetry(op.old, op.target); } catch {}
    }
  }
  throw e;
} finally {
  try { fs.rmSync(txDir, { recursive: true, force: true }); } catch {}
  try { fs.rmSync(lock, { recursive: true, force: true }); } catch {}
}
