// OpenCode p38: 非阻塞并发「编辑锁 + 上锁前快照副本（Draft）+ 多 AI 三路合并（3-Way Merge）」
// 核心原则（拒绝空等浪费时间 & 绝不丢失任何 AI 的改动）：
//   1. 第一个修改某文件的 AI（primary）上锁时自动保存「上锁前干净快照（baseSha）」，直接修改原文件，改完 release/finalize。
//   2. 当 AI1 持锁期间，AI2（以及 AI3、AI4… 任意多个并发 AI）也要改同一文件时，绝不阻塞空等：
//      - 若还有其他未锁文件可先改，优先先改其他文件（若稍后回来时草稿未动且前序 AI 已全部收尾，再次 acquire 会自动升级为直接编辑最新原文件）；
//      - 若必须立即改此文件，acquire 立即以「AI1 上锁前的干净快照」为模板生成独立副本（.edit-locks/drafts/...），AI2 直接改该副本并可继续处理其他文件；
//      - 最后收尾时由后来者运行 finalize（或直接运行未带 --discard 的 release），自动执行 LF 归一化 Git 三路合并（git merge-file --diff3）+ 语法校验，
//        无冲突时原子写回原文件并完整保留所有前序 AI 的修改；若同一行发生真实语义冲突则输出三方对比文件由后来者合并后 --resolved 提交。
//
// CLI 用法：
//   node scripts/edit-lock.cjs acquire  [文件] --owner <名字> [--note <说明>] [--keys k1,k2] [--strict-block]
//   node scripts/edit-lock.cjs finalize [文件|--all] --owner <名字> [--resolved <冲突解决文件>] [--wait-sec 90] [--keys k1,k2]
//   node scripts/edit-lock.cjs release  [文件] --owner <名字> [--discard] [--force] [--wait-sec 90] [--keys k1,k2]
//   node scripts/edit-lock.cjs status   [文件] [--json]
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const cp = require('child_process');

const root = process.env.OPENCODE_RECOVERY_ROOT || path.resolve(__dirname, '..');
const lockDir = path.join(root, '.edit-locks');
const blobsDir = path.join(lockDir, 'blobs');
const draftsDir = path.join(lockDir, 'drafts');
const tmpDir = path.join(lockDir, 'tmp');
const archiveDir = path.join(lockDir, 'archive');

const STALE_MS = 30 * 60 * 1000;
const MUTEX_STALE_MS = 15 * 1000;
const MUTEX_WAIT_MS = 20 * 1000;
const DEFAULT_FINALIZE_WAIT_MS = 90 * 1000;
const NONEXISTENT_SHA = '__NONEXISTENT__';
const DEFAULT_FILE = 'recovered/esm/027-workbench.desktop.main.js/module-1476.mjs';

const SLEEP_ARRAY = new Int32Array(new SharedArrayBuffer(4));
function sleepMs(ms) {
  if (ms > 0) Atomics.wait(SLEEP_ARRAY, 0, 0, ms);
}

function normalize(file) {
  let rel = String(file || DEFAULT_FILE).trim().replace(/\\/g, '/').replace(/^\.\//, '');
  const msys = rel.match(/^\/([a-zA-Z])(\/.*)$/);
  if (msys) rel = msys[1] + ':' + msys[2];
  if (path.isAbsolute(rel)) {
    rel = path.relative(root, rel).replace(/\\/g, '/');
  }
  if (!rel.includes('/')) {
    if (rel.toLowerCase() === 'module-1476.mjs') {
      rel = DEFAULT_FILE;
    } else {
      const esm = path.join(root, 'recovered', 'esm');
      const hits = fs.existsSync(esm)
        ? fs.readdirSync(esm).filter((d) => fs.existsSync(path.join(esm, d, rel))).map((d) => 'recovered/esm/' + d + '/' + rel)
        : [];
      if (hits.length === 1) rel = hits[0];
      else if (hits.length > 1) throw Error(rel + ' exists in several bundles; give the full path: ' + hits.join(', '));
    }
  }
  if (!rel || rel.startsWith('../') || rel.includes('/../')) {
    throw Error('Edit lock target must be inside the recovery source: ' + file);
  }
  return rel;
}

function isDraftOrInternalPath(file) {
  try {
    let rel = String(file || '').trim().replace(/\\/g, '/').replace(/^\.\//, '');
    const msys = rel.match(/^\/([a-zA-Z])(\/.*)$/);
    if (msys) rel = msys[1] + ':' + msys[2];
    if (path.isAbsolute(rel)) rel = path.relative(root, rel).replace(/\\/g, '/');
    return rel === '.edit-locks' || rel.startsWith('.edit-locks/');
  } catch {
    return false;
  }
}

const fileSlug = (rel) => rel.replace(/[\/\\:*?"<>|]+/g, '__');
const safeOwnerSlug = (owner) => String(owner || 'anon').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 64) || 'anon';
const lockPath = (rel) => path.join(lockDir, fileSlug(rel) + '.json');
const mutexPath = (rel) => path.join(lockDir, fileSlug(rel) + '.mutex');
const blobPath = (sha) => path.join(blobsDir, sha + '.blob');

function sha256Buf(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function saveBufferBlob(buf) {
  if (buf === null || buf === undefined) return NONEXISTENT_SHA;
  const sha = sha256Buf(buf);
  fs.mkdirSync(blobsDir, { recursive: true });
  const p = blobPath(sha);
  if (!fs.existsSync(p)) {
    const tmp = p + '.' + process.pid + '.' + crypto.randomBytes(3).toString('hex') + '.tmp';
    fs.writeFileSync(tmp, buf);
    try { fs.renameSync(tmp, p); } catch { try { fs.unlinkSync(tmp); } catch {} }
  }
  return sha;
}

function saveFileBlob(absFile) {
  if (!fs.existsSync(absFile)) return NONEXISTENT_SHA;
  return saveBufferBlob(fs.readFileSync(absFile));
}

function readBlob(sha) {
  if (!sha || sha === NONEXISTENT_SHA) return null;
  const p = blobPath(sha);
  if (!fs.existsSync(p)) return null;
  return fs.readFileSync(p);
}

function currentFileSha(absFile) {
  if (!fs.existsSync(absFile)) return NONEXISTENT_SHA;
  return sha256Buf(fs.readFileSync(absFile));
}

function atomicWriteFile(absTarget, buf) {
  fs.mkdirSync(path.dirname(absTarget), { recursive: true });
  const tmp = absTarget + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.oclocktmp';
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, absTarget);
}

function withMutex(rel, fn) {
  fs.mkdirSync(lockDir, { recursive: true });
  const mDir = mutexPath(rel);
  const ownerFile = path.join(mDir, 'owner.json');
  const deadline = Date.now() + MUTEX_WAIT_MS;
  for (;;) {
    try {
      fs.mkdirSync(mDir);
      try {
        fs.writeFileSync(ownerFile, JSON.stringify({ pid: process.pid, atMs: Date.now() }));
      } catch {}
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let age = 0;
      try {
        const meta = JSON.parse(fs.readFileSync(ownerFile, 'utf8'));
        age = Date.now() - (Number(meta.atMs) || 0);
      } catch {
        try { age = Date.now() - fs.statSync(mDir).mtimeMs; } catch { age = MUTEX_STALE_MS + 1; }
      }
      if (age > MUTEX_STALE_MS) {
        try { fs.rmSync(mDir, { recursive: true, force: true }); continue; } catch {}
      }
      if (Date.now() > deadline) {
        throw Error('Timed out waiting for edit-lock state mutex on ' + rel);
      }
      sleepMs(35);
    }
  }
  try {
    return fn();
  } finally {
    try { fs.rmSync(mDir, { recursive: true, force: true }); } catch {}
  }
}

function parseKeys(keys) {
  if (!keys) return [];
  const arr = Array.isArray(keys) ? keys : String(keys).split(',');
  return [...new Set(arr.map((k) => String(k || '').trim()).filter(Boolean))].slice(0, 24);
}

function entryAgeMs(entry, now = Date.now()) {
  if (!entry) return 0;
  const t = Number(entry.renewedAtMs) || Date.parse(entry.renewedAt || entry.at) || now;
  return Math.max(0, now - t);
}

function isEntryStale(entry, now = Date.now()) {
  if (!entry) return true;
  return entryAgeMs(entry, now) >= STALE_MS;
}

function sameActor(entry, owner, keys = []) {
  if (!entry) return false;
  const set = new Set([String(owner || '').trim(), ...parseKeys(keys)].filter(Boolean));
  if (!set.size) return false;
  if (set.has(entry.owner)) return true;
  if (Array.isArray(entry.ids) && entry.ids.some((id) => set.has(id))) return true;
  return false;
}

function mergeActorIds(existingIds, owner, keys = []) {
  const all = new Set([...(Array.isArray(existingIds) ? existingIds : []), ...parseKeys(keys)].filter((x) => x && x !== owner));
  return [...all].slice(0, 24);
}

function readRawState(rel) {
  const p = lockPath(rel);
  if (!fs.existsSync(p)) return null;
  try {
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (j && j.version === 2) {
      j.file = j.file || rel;
      j.drafts = j.drafts && typeof j.drafts === 'object' ? j.drafts : {};
      j.nextSeq = Number(j.nextSeq) || 2;
      return j;
    }
    // Seamlessly upgrade legacy v1 lock file in memory
    if (j && j.owner) {
      const absFile = path.join(root, rel);
      const curSha = fs.existsSync(absFile) ? saveFileBlob(absFile) : NONEXISTENT_SHA;
      return {
        version: 2,
        file: rel,
        cleanSha: curSha,
        cleanAtMs: Number(j.renewedAtMs) || Date.now(),
        primary: {
          file: rel,
          owner: j.owner,
          ids: [],
          note: j.note || '',
          at: j.at || new Date().toISOString(),
          renewedAt: j.renewedAt || j.at || new Date().toISOString(),
          renewedAtMs: Number(j.renewedAtMs) || Date.parse(j.renewedAt || j.at) || Date.now(),
          host: j.host || os.hostname(),
          pid: j.pid || 0,
          baseSha: curSha,
          mode: 'editing'
        },
        drafts: {},
        nextSeq: 2
      };
    }
    return null;
  } catch (e) {
    return {
      version: 2,
      file: rel,
      cleanSha: null,
      primary: { file: rel, owner: '(unreadable lock)', ids: [], note: e.message, at: '?', renewedAtMs: Date.now(), baseSha: null, mode: 'editing' },
      drafts: {},
      nextSeq: 2,
      unreadable: true
    };
  }
}

function writeState(rel, state) {
  const hasPrimary = !!state.primary;
  const hasDrafts = state.drafts && Object.keys(state.drafts).length > 0;
  const p = lockPath(rel);
  if (!hasPrimary && !hasDrafts) {
    try { fs.rmSync(p, { force: true }); } catch {}
    return;
  }
  atomicWriteFile(p, Buffer.from(JSON.stringify(state, null, 2), 'utf8'));
}

function archiveOrRemoveDraftFiles(draft) {
  if (!draft) return;
  for (const relP of [draft.draftPath, draft.conflictPath]) {
    if (!relP) continue;
    const absP = path.join(root, relP);
    if (!fs.existsSync(absP)) continue;
    try { fs.rmSync(absP, { force: true }); } catch {}
  }
}

function reapStaleEntries(rel, state, now = Date.now()) {
  let mutated = false;
  const reaped = [];
  const absFile = path.join(root, rel);
  if (state.primary && isEntryStale(state.primary, now)) {
    reaped.push({ role: 'primary', ...state.primary });
    state.primary = null;
    state.cleanSha = saveFileBlob(absFile);
    state.cleanAtMs = now;
    mutated = true;
  }
  for (const [k, d] of Object.entries(state.drafts || {})) {
    if (isEntryStale(d, now)) {
      // Archive modified stale draft before removing so work is never lost even after >30m crash
      if (d.draftPath) {
        const absD = path.join(root, d.draftPath);
        if (fs.existsSync(absD)) {
          try {
            const dSha = currentFileSha(absD);
            if (dSha !== d.baseSha) {
              fs.mkdirSync(archiveDir, { recursive: true });
              const arch = path.join(archiveDir, `${now}__${path.basename(absD)}`);
              fs.copyFileSync(absD, arch);
            }
          } catch {}
        }
      }
      archiveOrRemoveDraftFiles(d);
      reaped.push({ role: 'draft', ...d });
      delete state.drafts[k];
      mutated = true;
    }
  }
  return { mutated, reaped };
}

function makeDraftRelPath(rel, owner) {
  const ext = path.extname(rel) || '.txt';
  const baseNoExt = rel.slice(0, rel.length - ext.length);
  return '.edit-locks/drafts/' + fileSlug(baseNoExt) + '__' + safeOwnerSlug(owner) + '.draft' + ext;
}

function makeConflictRelPath(rel, owner) {
  const ext = path.extname(rel) || '.txt';
  const baseNoExt = rel.slice(0, rel.length - ext.length);
  return '.edit-locks/drafts/' + fileSlug(baseNoExt) + '__' + safeOwnerSlug(owner) + '.conflict' + ext;
}

function materializeBlobToDraft(blobSha, draftRel) {
  const absDraft = path.join(root, draftRel);
  fs.mkdirSync(path.dirname(absDraft), { recursive: true });
  const buf = readBlob(blobSha);
  if (buf === null) {
    atomicWriteFile(absDraft, Buffer.alloc(0));
  } else {
    atomicWriteFile(absDraft, buf);
  }
  return absDraft;
}

function summarizeHolders(state, excludeOwner, excludeKeys = []) {
  const holders = [];
  if (state.primary && !sameActor(state.primary, excludeOwner, excludeKeys)) {
    holders.push({ role: 'primary', ...state.primary, ageMs: entryAgeMs(state.primary), stale: isEntryStale(state.primary) });
  }
  for (const d of Object.values(state.drafts || {})) {
    if (!sameActor(d, excludeOwner, excludeKeys)) {
      holders.push({ role: 'draft', ...d, ageMs: entryAgeMs(d), stale: isEntryStale(d) });
    }
  }
  return holders;
}

function acquire(file, owner, noteOrOpts, maybeOpts) {
  const opts = (noteOrOpts && typeof noteOrOpts === 'object') ? noteOrOpts : { ...(maybeOpts || {}), note: noteOrOpts };
  const ownerStr = String(owner || '').trim();
  if (!ownerStr) throw Error('acquire needs --owner <name>');
  if (isDraftOrInternalPath(file)) {
    const relInternal = String(file).replace(/\\/g, '/');
    return { ok: true, mode: 'internal', targetPath: relInternal, originalPath: relInternal };
  }
  const rel = normalize(file);
  const absFile = path.join(root, rel);
  const keys = parseKeys(opts.keys);
  const note = String(opts.note || '');

  return withMutex(rel, () => {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    let state = readRawState(rel) || { version: 2, file: rel, cleanSha: null, cleanAtMs: now, primary: null, drafts: {}, nextSeq: 1 };
    const { reaped } = reapStaleEntries(rel, state, now);

    // 1. Caller already holds PRIMARY
    if (state.primary && sameActor(state.primary, ownerStr, keys)) {
      state.primary.renewedAt = nowIso;
      state.primary.renewedAtMs = now;
      state.primary.ids = mergeActorIds(state.primary.ids, ownerStr, keys);
      if (note) state.primary.note = note;
      writeState(rel, state);
      return {
        ok: true,
        mode: 'primary',
        renewed: true,
        targetPath: rel,
        originalPath: rel,
        baseSha: state.primary.baseSha,
        tookOverStale: reaped[0] || null,
        lock: { ...state.primary, file: rel }
      };
    }

    // 2. Caller already holds an active DRAFT
    const existingDraftKey = Object.keys(state.drafts || {}).find((k) => sameActor(state.drafts[k], ownerStr, keys));
    if (existingDraftKey) {
      const d = state.drafts[existingDraftKey];
      const absDraft = path.join(root, d.draftPath);
      const draftExists = fs.existsSync(absDraft);
      const draftUntouched = !draftExists || currentFileSha(absDraft) === d.baseSha;
      const otherHolders = summarizeHolders(state, ownerStr, keys);

      // Auto-upgrade: if caller deferred earlier (draft untouched) and all earlier AIs already finished!
      if (draftUntouched && otherHolders.length === 0) {
        archiveOrRemoveDraftFiles(d);
        delete state.drafts[existingDraftKey];
        const freshSha = saveFileBlob(absFile);
        state.cleanSha = freshSha;
        state.cleanAtMs = now;
        state.primary = {
          file: rel,
          owner: ownerStr,
          ids: mergeActorIds(d.ids, ownerStr, keys),
          note: note || d.note || '',
          at: nowIso,
          renewedAt: nowIso,
          renewedAtMs: now,
          host: os.hostname(),
          pid: process.pid,
          baseSha: freshSha,
          mode: 'editing'
        };
        writeState(rel, state);
        return {
          ok: true,
          mode: 'primary',
          upgradedFromDraft: true,
          targetPath: rel,
          originalPath: rel,
          baseSha: freshSha,
          lock: { ...state.primary, file: rel }
        };
      }

      // If draft untouched and primary finished (cleanSha advanced), refresh draft template to latest cleanSha!
      if (draftUntouched && !state.primary && state.cleanSha && state.cleanSha !== d.baseSha) {
        d.baseSha = state.cleanSha;
        materializeBlobToDraft(d.baseSha, d.draftPath);
      } else if (!draftExists) {
        materializeBlobToDraft(d.baseSha, d.draftPath);
      }
      d.renewedAt = nowIso;
      d.renewedAtMs = now;
      d.ids = mergeActorIds(d.ids, ownerStr, keys);
      if (note) d.note = note;
      writeState(rel, state);
      return {
        ok: true,
        mode: 'draft',
        renewed: true,
        deferredRecommended: true,
        targetPath: d.draftPath,
        originalPath: rel,
        baseSha: d.baseSha,
        heldBy: otherHolders[0] || null,
        otherHolders,
        lock: { ...d, file: rel }
      };
    }

    // 3. Completely uncontested -> caller becomes PRIMARY (saving pre-lock base snapshot!)
    const otherHolders = summarizeHolders(state, ownerStr, keys);
    if (otherHolders.length === 0) {
      const baseSha = saveFileBlob(absFile);
      state.cleanSha = baseSha;
      state.cleanAtMs = now;
      state.primary = {
        file: rel,
        owner: ownerStr,
        ids: mergeActorIds([], ownerStr, keys),
        note,
        at: nowIso,
        renewedAt: nowIso,
        renewedAtMs: now,
        host: os.hostname(),
        pid: process.pid,
        baseSha,
        mode: 'editing'
      };
      writeState(rel, state);
      return {
        ok: true,
        mode: 'primary',
        targetPath: rel,
        originalPath: rel,
        baseSha,
        tookOverStale: reaped[0] || null,
        lock: { ...state.primary, file: rel }
      };
    }

    // 4. Contested by 1 or more other AIs -> Non-blocking Pre-Lock Snapshot Draft!
    if (opts.strictBlock) {
      writeState(rel, state);
      return { ok: false, heldBy: otherHolders[0], otherHolders };
    }

    // Template MUST be the clean snapshot BEFORE current primary locked the file (or latest committed cleanSha if primary already released)
    const templateSha = state.primary
      ? (state.primary.baseSha || state.cleanSha || saveFileBlob(absFile))
      : (state.cleanSha || saveFileBlob(absFile));
    if (!state.cleanSha) state.cleanSha = templateSha;

    const draftRel = makeDraftRelPath(rel, ownerStr);
    materializeBlobToDraft(templateSha, draftRel);

    const seq = Number(state.nextSeq || 1);
    state.nextSeq = seq + 1;
    const draftEntry = {
      file: rel,
      owner: ownerStr,
      ids: mergeActorIds([], ownerStr, keys),
      note,
      at: nowIso,
      renewedAt: nowIso,
      renewedAtMs: now,
      host: os.hostname(),
      pid: process.pid,
      baseSha: templateSha,
      draftPath: draftRel,
      conflictPath: null,
      conflictAgainstSha: null,
      status: 'editing',
      seq
    };
    state.drafts[ownerStr] = draftEntry;
    writeState(rel, state);

    return {
      ok: true,
      mode: 'draft',
      deferredRecommended: true,
      targetPath: draftRel,
      originalPath: rel,
      baseSha: templateSha,
      heldBy: otherHolders[0],
      otherHolders,
      lock: draftEntry
    };
  });
}

function hasConflictMarkers(buf, baseBuf) {
  if (!buf) return false;
  const text = buf.toString('utf8');
  const baseText = baseBuf ? baseBuf.toString('utf8') : '';
  const markerRe = /^(?:<<<<<<< CURRENT_DISK|\|\|\|\|\|\|\| PRE_LOCK_BASE|>>>>>>> YOUR_DRAFT)/m;
  if (markerRe.test(text) && !markerRe.test(baseText)) return true;
  const stdRe = /^<<<<<<< .+\r?\n[\s\S]*?^=======\r?\n[\s\S]*?^>>>>>>> .+/m;
  if (stdRe.test(text) && !stdRe.test(baseText)) return true;
  return false;
}

function verifySyntax(rel, buf) {
  if (buf === null || buf === undefined) return { ok: true };
  const ext = path.extname(rel).toLowerCase();
  if (ext === '.json') {
    try {
      const s = buf.toString('utf8').replace(/^\uFEFF/, '');
      JSON.parse(s);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: 'JSON syntax error after merge: ' + e.message };
    }
  }
  if (ext === '.mjs' || ext === '.cjs' || ext === '.js') {
    fs.mkdirSync(tmpDir, { recursive: true });
    let checkExt = ext;
    if (ext === '.js') {
      const src = buf.toString('utf8');
      if (/^\s*(?:import|export)\s/m.test(src)) checkExt = '.mjs';
    }
    const tmpFile = path.join(tmpDir, 'syntax_' + process.pid + '_' + crypto.randomBytes(4).toString('hex') + checkExt);
    try {
      fs.writeFileSync(tmpFile, buf);
      const r = cp.spawnSync(process.execPath, ['--check', tmpFile], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
      if (r.status !== 0) {
        const errOut = String(r.stderr || r.stdout || 'Syntax check failed').trim();
        return { ok: false, error: errOut };
      }
      return { ok: true };
    } finally {
      try { fs.rmSync(tmpFile, { force: true }); } catch {}
    }
  }
  return { ok: true };
}

function isBinaryBuffer(buf) {
  if (!buf || !buf.length) return false;
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  return sample.includes(0);
}

function threeWayMerge(rel, currentBuf, baseBuf, theirsBuf, ownerLabel) {
  // Handle file deletion/creation or fast-forward cases
  const curSha = currentBuf === null ? NONEXISTENT_SHA : sha256Buf(currentBuf);
  const baseSha = baseBuf === null ? NONEXISTENT_SHA : sha256Buf(baseBuf);
  const theirsSha = theirsBuf === null ? NONEXISTENT_SHA : sha256Buf(theirsBuf);

  if (curSha === theirsSha) {
    return { status: 'clean', buffer: currentBuf, method: 'identical' };
  }
  if (curSha === baseSha) {
    const syn = verifySyntax(rel, theirsBuf);
    if (!syn.ok) return { status: 'syntax_error', buffer: theirsBuf, error: syn.error };
    return { status: 'clean', buffer: theirsBuf, method: 'fast-forward' };
  }
  if (theirsSha === baseSha) {
    return { status: 'clean', buffer: currentBuf, method: 'noop' };
  }

  const curBin = isBinaryBuffer(currentBuf);
  const baseBin = isBinaryBuffer(baseBuf);
  const theirsBin = isBinaryBuffer(theirsBuf);
  if (curBin || baseBin || theirsBin) {
    return {
      status: 'conflict',
      conflictCount: 1,
      buffer: theirsBuf,
      conflictLines: [1],
      error: 'Binary file modified concurrently by multiple AIs'
    };
  }

  const curRaw = currentBuf ? currentBuf.toString('utf8') : '';
  const baseRaw = baseBuf ? baseBuf.toString('utf8') : '';
  const theirsRaw = theirsBuf ? theirsBuf.toString('utf8') : '';
  const useCRLF = curRaw.includes('\r\n') || (!curRaw && baseRaw.includes('\r\n'));

  const curLF = curRaw.replace(/\r\n/g, '\n');
  const baseLF = baseRaw.replace(/\r\n/g, '\n');
  const theirsLF = theirsRaw.replace(/\r\n/g, '\n');

  fs.mkdirSync(tmpDir, { recursive: true });
  const tag = process.pid + '_' + crypto.randomBytes(4).toString('hex');
  const fCur = path.join(tmpDir, 'cur_' + tag);
  const fBase = path.join(tmpDir, 'base_' + tag);
  const fTheirs = path.join(tmpDir, 'theirs_' + tag);

  try {
    fs.writeFileSync(fCur, curLF, 'utf8');
    fs.writeFileSync(fBase, baseLF, 'utf8');
    fs.writeFileSync(fTheirs, theirsLF, 'utf8');

    const res = cp.spawnSync(
      'git',
      [
        'merge-file',
        '-p',
        '--diff3',
        '-L', 'CURRENT_DISK (other AI)',
        '-L', 'PRE_LOCK_BASE',
        '-L', 'YOUR_DRAFT (' + ownerLabel + ')',
        fCur,
        fBase,
        fTheirs
      ],
      { maxBuffer: 64 * 1024 * 1024, windowsHide: true }
    );

    if (res.error || res.status === null || res.status < 0 || res.status > 127) {
      throw Error('git merge-file failed: ' + (res.error ? res.error.message : String(res.stderr || res.status)));
    }

    let mergedLF = res.stdout.toString('utf8').replace(/\r\n/g, '\n');
    let unresolvedCount = res.status;
    if (unresolvedCount > 0) {
      // Auto-resolve adjacent-line --diff3 hunks where each line was only modified by ONE side
      const hunkRe = /^<<<<<<< CURRENT_DISK \(other AI\)\n([\s\S]*?)^\|\|\|\|\|\|\| PRE_LOCK_BASE\n([\s\S]*?)^=======\n([\s\S]*?)^>>>>>>> YOUR_DRAFT \([^\n]*\)(?:\n|$)/gm;
      let remaining = 0;
      mergedLF = mergedLF.replace(hunkRe, (full, curBlock, baseBlock, theirsBlock) => {
        const cLines = curBlock ? curBlock.replace(/\n$/, '').split('\n') : [];
        const bLines = baseBlock ? baseBlock.replace(/\n$/, '').split('\n') : [];
        const tLines = theirsBlock ? theirsBlock.replace(/\n$/, '').split('\n') : [];
        if (cLines.length === bLines.length && tLines.length === bLines.length && bLines.length > 0) {
          const out = [];
          let disjoint = true;
          for (let i = 0; i < bLines.length; i++) {
            if (cLines[i] === tLines[i]) out.push(cLines[i]);
            else if (cLines[i] === bLines[i]) out.push(tLines[i]);
            else if (tLines[i] === bLines[i]) out.push(cLines[i]);
            else { disjoint = false; break; }
          }
          if (disjoint) {
            const trailingNl = full.endsWith('\n') ? '\n' : '';
            return out.join('\n') + trailingNl;
          }
        }
        remaining++;
        return full;
      });
      unresolvedCount = remaining;
    }

    let mergedStr = useCRLF ? mergedLF.replace(/\n/g, '\r\n') : mergedLF;
    const mergedBuf = Buffer.from(mergedStr, 'utf8');

    if (unresolvedCount > 0) {
      const lines = mergedStr.split(/\r?\n/);
      const conflictLines = [];
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith('<<<<<<< CURRENT_DISK')) conflictLines.push(i + 1);
      }
      return {
        status: 'conflict',
        conflictCount: unresolvedCount,
        buffer: mergedBuf,
        conflictLines
      };
    }

    const syn = verifySyntax(rel, mergedBuf);
    if (!syn.ok) {
      return {
        status: 'syntax_error',
        buffer: mergedBuf,
        error: syn.error
      };
    }

    return {
      status: 'clean',
      buffer: mergedBuf,
      method: '3way-merge'
    };
  } finally {
    for (const f of [fCur, fBase, fTheirs]) {
      try { fs.rmSync(f, { force: true }); } catch {}
    }
  }
}

function finalize(file, owner, opts = {}) {
  const ownerStr = String(owner || '').trim();
  if (!ownerStr) throw Error('finalize needs --owner <name>');
  const keys = parseKeys(opts.keys);
  const waitMs = opts.waitMs !== undefined ? Number(opts.waitMs) : DEFAULT_FINALIZE_WAIT_MS;

  if (opts.all || file === '--all') {
    const owned = list().filter((e) => sameActor(e, ownerStr, keys));
    const uniqueFiles = [...new Set(owned.map((e) => e.file))];
    const results = uniqueFiles.map((f) => finalize(f, ownerStr, { ...opts, all: false }));
    return { ok: results.every((r) => r.ok), all: true, results };
  }

  const rel = normalize(file);
  const absFile = path.join(root, rel);
  const deadline = Date.now() + Math.max(0, waitMs);

  // Step 1: check state and if we hold a draft while another active primary is mid-edit on disk, wait up to waitMs
  for (;;) {
    const step = withMutex(rel, () => {
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const state = readRawState(rel);
      if (!state) {
        return { done: true, result: { ok: true, action: 'not_locked', file: rel } };
      }
      reapStaleEntries(rel, state, now);

      const isPrimarySelf = state.primary && sameActor(state.primary, ownerStr, keys);
      const draftKey = Object.keys(state.drafts || {}).find((k) => sameActor(state.drafts[k], ownerStr, keys));
      const draft = draftKey ? state.drafts[draftKey] : null;

      if (!isPrimarySelf && !draft) {
        writeState(rel, state);
        return { done: true, result: { ok: true, action: 'not_held_by_owner', file: rel } };
      }

      // Case A: Normal primary release (no conflict resolution pending, no draft)
      if (isPrimarySelf && state.primary.mode !== 'resolving_conflict' && !draft) {
        const newSha = saveFileBlob(absFile);
        state.cleanSha = newSha;
        state.cleanAtMs = now;
        const prev = state.primary;
        state.primary = null;
        writeState(rel, state);
        return {
          done: true,
          result: {
            ok: true,
            action: 'released_primary',
            file: rel,
            sha: newSha,
            remainingDrafts: Object.keys(state.drafts || {}).length,
            previous: prev
          }
        };
      }

      // Case B: Resolving conflict (held primary with mode === 'resolving_conflict' or explicit --resolved)
      if ((isPrimarySelf && state.primary.mode === 'resolving_conflict') || opts.resolved) {
        const candidateRel = opts.resolved
          ? String(opts.resolved)
          : (draft?.conflictPath || draft?.draftPath);
        if (!candidateRel) {
          return { done: true, result: { ok: false, code: 'MISSING_RESOLVED_FILE', file: rel, message: 'Pass --resolved <file> with the merged result.' } };
        }
        const absCandidate = path.isAbsolute(candidateRel) ? candidateRel : path.join(root, candidateRel);
        if (!fs.existsSync(absCandidate)) {
          return { done: true, result: { ok: false, code: 'MISSING_RESOLVED_FILE', file: rel, message: 'Resolved file does not exist: ' + candidateRel } };
        }
        const resolvedBuf = fs.readFileSync(absCandidate);
        const baseAgainstSha = draft?.conflictAgainstSha || state.primary?.baseSha || state.cleanSha;
        const baseAgainstBuf = readBlob(baseAgainstSha);

        if (hasConflictMarkers(resolvedBuf, baseAgainstBuf)) {
          return {
            done: true,
            result: {
              ok: false,
              code: 'UNRESOLVED_MARKERS',
              file: rel,
              conflictPath: candidateRel,
              message: 'Conflict markers (<<<<<<< / ||||||| / ======= / >>>>>>>) still remain in ' + candidateRel
            }
          };
        }
        const syn = verifySyntax(rel, resolvedBuf);
        if (!syn.ok) {
          return {
            done: true,
            result: {
              ok: false,
              code: 'MERGE_SYNTAX_ERROR',
              file: rel,
              conflictPath: candidateRel,
              syntaxError: syn.error,
              message: syn.error
            }
          };
        }

        const curDiskBuf = fs.existsSync(absFile) ? fs.readFileSync(absFile) : null;
        const curDiskSha = curDiskBuf === null ? NONEXISTENT_SHA : sha256Buf(curDiskBuf);
        let finalBuf = resolvedBuf;
        let mergeMethod = 'resolved';

        if (baseAgainstSha && curDiskSha !== baseAgainstSha) {
          const reMerge = threeWayMerge(rel, curDiskBuf, baseAgainstBuf, resolvedBuf, ownerStr);
          if (reMerge.status !== 'clean') {
            const cRel = draft?.conflictPath || makeConflictRelPath(rel, ownerStr);
            atomicWriteFile(path.join(root, cRel), reMerge.buffer);
            if (draft) {
              draft.conflictPath = cRel;
              draft.conflictAgainstSha = curDiskSha;
              draft.renewedAt = nowIso;
              draft.renewedAtMs = now;
            }
            state.primary = {
              file: rel,
              owner: ownerStr,
              ids: mergeActorIds(state.primary?.ids || draft?.ids, ownerStr, keys),
              note: 'resolving merge conflict',
              at: nowIso,
              renewedAt: nowIso,
              renewedAtMs: now,
              host: os.hostname(),
              pid: process.pid,
              baseSha: curDiskSha,
              mode: 'resolving_conflict'
            };
            writeState(rel, state);
            return {
              done: true,
              result: {
                ok: false,
                code: reMerge.status === 'conflict' ? 'MERGE_CONFLICT' : 'MERGE_SYNTAX_ERROR',
                file: rel,
                conflictPath: cRel,
                draftPath: draft?.draftPath || null,
                conflictCount: reMerge.conflictCount || 0,
                conflictLines: reMerge.conflictLines || [],
                syntaxError: reMerge.error || null
              }
            };
          }
          finalBuf = reMerge.buffer;
          mergeMethod = 'resolved+3way';
        }

        atomicWriteFile(absFile, finalBuf);
        const newSha = saveBufferBlob(finalBuf);
        state.cleanSha = newSha;
        state.cleanAtMs = now;
        if (isPrimarySelf) state.primary = null;
        if (draft) {
          archiveOrRemoveDraftFiles(draft);
          delete state.drafts[draftKey];
        }
        writeState(rel, state);
        return {
          done: true,
          result: { ok: true, action: 'merged', method: mergeMethod, file: rel, sha: newSha }
        };
      }

      // Case C: Draft holder finalizing!
      const absDraft = path.join(root, draft.draftPath);
      if (!fs.existsSync(absDraft)) {
        delete state.drafts[draftKey];
        writeState(rel, state);
        return { done: true, result: { ok: true, action: 'released_missing_draft', file: rel } };
      }

      // Check if user resolved conflict in-place inside conflictPath without passing --resolved
      if (draft.conflictPath && fs.existsSync(path.join(root, draft.conflictPath))) {
        const cBuf = fs.readFileSync(path.join(root, draft.conflictPath));
        const bBuf = readBlob(draft.conflictAgainstSha || draft.baseSha);
        if (!hasConflictMarkers(cBuf, bBuf)) {
          opts = { ...opts, resolved: draft.conflictPath };
          return { retryImmediate: true };
        }
      }

      const draftBuf = fs.readFileSync(absDraft);
      const draftSha = sha256Buf(draftBuf);

      // Untouched draft -> release immediately without even waiting for primary!
      if (draftSha === draft.baseSha) {
        archiveOrRemoveDraftFiles(draft);
        delete state.drafts[draftKey];
        writeState(rel, state);
        return { done: true, result: { ok: true, action: 'released_unchanged_draft', file: rel } };
      }

      draft.status = 'ready_to_merge';
      draft.renewedAt = nowIso;
      draft.renewedAtMs = now;

      // If another AI is actively holding PRIMARY on disk right now, yield outside mutex until it releases
      if (state.primary && !sameActor(state.primary, ownerStr, keys)) {
        writeState(rel, state);
        return {
          done: false,
          waitingFor: { ...state.primary },
          draftPath: draft.draftPath
        };
      }

      // Primary is free! Perform atomic 3-way merge against current disk file
      const curDiskBuf = fs.existsSync(absFile) ? fs.readFileSync(absFile) : null;
      const curDiskSha = curDiskBuf === null ? NONEXISTENT_SHA : sha256Buf(curDiskBuf);
      const baseBuf = readBlob(draft.baseSha);

      const mergeRes = threeWayMerge(rel, curDiskBuf, baseBuf, draftBuf, ownerStr);
      if (mergeRes.status === 'clean') {
        if (mergeRes.buffer === null) {
          try { fs.rmSync(absFile, { force: true }); } catch {}
        } else {
          atomicWriteFile(absFile, mergeRes.buffer);
        }
        const newSha = saveBufferBlob(mergeRes.buffer);
        state.cleanSha = newSha;
        state.cleanAtMs = now;
        if (isPrimarySelf) state.primary = null;
        archiveOrRemoveDraftFiles(draft);
        delete state.drafts[draftKey];
        writeState(rel, state);
        return {
          done: true,
          result: {
            ok: true,
            action: 'merged',
            method: mergeRes.method,
            file: rel,
            sha: newSha,
            remainingDrafts: Object.keys(state.drafts || {}).length
          }
        };
      }

      // Conflict or post-merge syntax collision: NEVER corrupt disk file; stage conflict file & grant conflict-resolution lock to this merger
      const conflictRel = makeConflictRelPath(rel, ownerStr);
      atomicWriteFile(path.join(root, conflictRel), mergeRes.buffer);
      draft.conflictPath = conflictRel;
      draft.conflictAgainstSha = curDiskSha;
      draft.status = 'conflict';
      state.primary = {
        file: rel,
        owner: ownerStr,
        ids: mergeActorIds(draft.ids, ownerStr, keys),
        note: 'resolving 3-way merge conflict',
        at: nowIso,
        renewedAt: nowIso,
        renewedAtMs: now,
        host: os.hostname(),
        pid: process.pid,
        baseSha: curDiskSha,
        mode: 'resolving_conflict'
      };
      writeState(rel, state);
      return {
        done: true,
        result: {
          ok: false,
          code: mergeRes.status === 'conflict' ? 'MERGE_CONFLICT' : 'MERGE_SYNTAX_ERROR',
          file: rel,
          conflictPath: conflictRel,
          draftPath: draft.draftPath,
          conflictCount: mergeRes.conflictCount || 0,
          conflictLines: mergeRes.conflictLines || [],
          syntaxError: mergeRes.error || null
        }
      };
    });

    if (step.retryImmediate) continue;
    if (step.done) return step.result;

    if (Date.now() >= deadline) {
      return {
        ok: false,
        code: 'WAITING_FOR_PRIMARY',
        file: rel,
        heldBy: step.waitingFor,
        draftPath: step.draftPath,
        message: `Primary holder ${step.waitingFor.owner} is still editing ${rel}; your modified draft (${step.draftPath}) is safely saved in ready_to_merge state.`
      };
    }
    sleepMs(400);
  }
}

function release(file, owner, forceOrOpts, maybeOpts) {
  const opts = (forceOrOpts && typeof forceOrOpts === 'object')
    ? forceOrOpts
    : { ...(maybeOpts || {}), force: !!forceOrOpts };
  const rel = normalize(file);
  const ownerStr = String(owner || '').trim();
  const keys = parseKeys(opts.keys);
  const force = !!opts.force;
  const discard = !!(opts.discard || opts.abandon);

  // Unless --discard or --force is set, if caller holds a modified draft (or resolving_conflict), delegate to finalize so edits are 3-way merged rather than dropped!
  if (!discard && !force && ownerStr) {
    const check = withMutex(rel, () => {
      const st = readRawState(rel);
      if (!st) return { mode: 'none' };
      reapStaleEntries(rel, st);
      const dk = Object.keys(st.drafts || {}).find((k) => sameActor(st.drafts[k], ownerStr, keys));
      if (dk) return { mode: 'draft' };
      if (st.primary && sameActor(st.primary, ownerStr, keys) && st.primary.mode === 'resolving_conflict') return { mode: 'conflict_primary' };
      return { mode: 'normal' };
    });
    if (check.mode === 'draft' || check.mode === 'conflict_primary') {
      const fin = finalize(rel, ownerStr, opts);
      return { ...fin, released: fin.ok, delegatedToFinalize: true, previous: { file: rel, owner: ownerStr } };
    }
  }

  return withMutex(rel, () => {
    const absFile = path.join(root, rel);
    const now = Date.now();
    const state = readRawState(rel);
    if (!state) return { ok: true, released: false, reason: 'not locked', file: rel };
    reapStaleEntries(rel, state, now);

    if (force && !ownerStr) {
      for (const d of Object.values(state.drafts || {})) archiveOrRemoveDraftFiles(d);
      const prev = state.primary || Object.values(state.drafts || {})[0] || { file: rel };
      state.primary = null;
      state.drafts = {};
      writeState(rel, state);
      return { ok: true, released: true, previous: prev, file: rel };
    }

    let releasedAny = false;
    let previous = null;

    if (state.primary && (sameActor(state.primary, ownerStr, keys) || force)) {
      previous = { ...state.primary, file: rel };
      state.primary = null;
      state.cleanSha = saveFileBlob(absFile);
      state.cleanAtMs = now;
      releasedAny = true;
    }

    const dk = Object.keys(state.drafts || {}).find((k) => sameActor(state.drafts[k], ownerStr, keys));
    if (dk) {
      previous = previous || { ...state.drafts[dk], file: rel };
      archiveOrRemoveDraftFiles(state.drafts[dk]);
      delete state.drafts[dk];
      releasedAny = true;
    }

    if (!releasedAny) {
      const holder = state.primary || Object.values(state.drafts || {})[0];
      if (!holder) {
        writeState(rel, state);
        return { ok: true, released: false, reason: 'not locked', file: rel };
      }
      return { ok: false, heldBy: { ...holder, file: rel, ageMs: entryAgeMs(holder, now), stale: isEntryStale(holder, now) } };
    }

    writeState(rel, state);
    return { ok: true, released: true, discarded: discard, previous, file: rel };
  });
}

function listForFile(rel, now = Date.now()) {
  const st = readRawState(rel);
  if (!st) return [];
  const out = [];
  if (st.primary) {
    out.push({
      ...st.primary,
      file: rel,
      role: 'primary',
      ageMs: entryAgeMs(st.primary, now),
      stale: isEntryStale(st.primary, now)
    });
  }
  for (const d of Object.values(st.drafts || {})) {
    out.push({
      ...d,
      file: rel,
      role: 'draft',
      ageMs: entryAgeMs(d, now),
      stale: isEntryStale(d, now)
    });
  }
  return out;
}

function list() {
  if (!fs.existsSync(lockDir)) return [];
  const now = Date.now();
  const out = [];
  for (const n of fs.readdirSync(lockDir)) {
    if (!n.endsWith('.json')) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(lockDir, n), 'utf8'));
      const rel = raw?.file;
      if (!rel) continue;
      out.push(...listForFile(rel, now));
    } catch {
      out.push({ file: n, owner: '(unreadable lock)', role: 'primary', stale: false, ageMs: 0 });
    }
  }
  return out;
}

function activeLocks() {
  return list().filter((l) => !l.stale);
}

function activePrimaryLocks() {
  return list().filter((l) => !l.stale && l.role === 'primary');
}

/**
 * Fast synchronous check for OpenCode Bridge write tools (apply_patch / write_file / edit_file).
 * Never blocks; if another dialogue holds the lock on `file`, automatically prepares this dialogue's
 * pre-lock clean template draft and returns instructions so no AI wastes time waiting or overwrites peers.
 */
function inspectForWrite(file, owner, keys = []) {
  try {
    if (!file || !owner || isDraftOrInternalPath(file)) return { allowDirectWrite: true };
    const rel = normalize(file);
    const p = lockPath(rel);
    if (!fs.existsSync(p)) return { allowDirectWrite: true };

    const now = Date.now();
    const st = readRawState(rel);
    if (!st) return { allowDirectWrite: true };

    const activePrimary = st.primary && !isEntryStale(st.primary, now) ? st.primary : null;
    const activeDrafts = Object.values(st.drafts || {}).filter((d) => !isEntryStale(d, now));
    if (!activePrimary && activeDrafts.length === 0) return { allowDirectWrite: true };

    const myDraft = activeDrafts.find((d) => sameActor(d, owner, keys));
    if (activePrimary && sameActor(activePrimary, owner, keys)) {
      if (activePrimary.mode === 'resolving_conflict' && myDraft?.conflictPath) {
        return {
          allowDirectWrite: false,
          reason: 'resolving_conflict',
          file: rel,
          conflictPath: myDraft.conflictPath,
          draftPath: myDraft.draftPath
        };
      }
      return { allowDirectWrite: true };
    }

    if (myDraft) {
      const other = (activePrimary && !sameActor(activePrimary, owner, keys))
        ? activePrimary
        : activeDrafts.find((d) => !sameActor(d, owner, keys));
      return {
        allowDirectWrite: false,
        reason: 'own_draft_active',
        file: rel,
        draftPath: myDraft.draftPath,
        conflictPath: myDraft.conflictPath,
        baseSha: myDraft.baseSha,
        heldBy: other || null
      };
    }

    // Another dialogue holds the lock -> auto-acquire non-blocking pre-lock snapshot draft for this dialogue!
    const acq = acquire(rel, owner, { keys, note: 'auto-draft via Bridge write guard' });
    if (acq.mode === 'primary') return { allowDirectWrite: true };
    return {
      allowDirectWrite: false,
      reason: 'other_locked_draft_created',
      file: rel,
      draftPath: acq.targetPath,
      baseSha: acq.baseSha,
      heldBy: acq.heldBy || null
    };
  } catch {
    return { allowDirectWrite: true };
  }
}

/** Modified drafts owned by `(owner, keys)` that have not yet been finalized into their target files. */
function pendingDraftsForOwner(owner, keys = []) {
  try {
    if (!owner || !fs.existsSync(lockDir)) return [];
    const out = [];
    for (const entry of activeLocks()) {
      if (entry.role !== 'draft' || !sameActor(entry, owner, keys)) continue;
      const absD = entry.draftPath ? path.join(root, entry.draftPath) : '';
      const modified = absD && fs.existsSync(absD) && currentFileSha(absD) !== entry.baseSha;
      if (modified || entry.status === 'conflict' || entry.status === 'ready_to_merge') {
        out.push(entry);
      }
    }
    return out;
  } catch {
    return [];
  }
}

const fmt = (l) => {
  const roleTag = l.role === 'draft'
    ? `[DRAFT:${l.status || 'editing'} -> ${l.draftPath}${l.conflictPath ? ', conflict:' + l.conflictPath : ''}] `
    : l.mode === 'resolving_conflict'
      ? '[PRIMARY:resolving_conflict] '
      : '[PRIMARY] ';
  const shaTag = l.baseSha ? ` (base:${String(l.baseSha).slice(0, 8)})` : '';
  return `${roleTag}${l.file}${shaTag} — owner ${l.owner}${l.note ? ' (' + l.note + ')' : ''}, since ${l.at}, ${Math.round((l.ageMs || 0) / 60000)} min since last renew${l.stale ? ' [STALE >30 min]' : ''}`;
};

module.exports = {
  acquire,
  finalize,
  release,
  list,
  activeLocks,
  activePrimaryLocks,
  inspectForWrite,
  pendingDraftsForOwner,
  normalize,
  isDraftOrInternalPath,
  STALE_MS,
  DEFAULT_FILE,
  lockDir
};

if (require.main === module) {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const VALUE_FLAGS = new Set(['--owner', '--note', '--keys', '--resolved', '--wait-sec', '--wait-ms']);
  const opt = (n) => {
    const i = argv.indexOf('--' + n);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const pos = argv.slice(1).filter((a, i, arr) => !a.startsWith('--') && !VALUE_FLAGS.has(arr[i - 1]));
  const owner = opt('owner') || process.env.OPENCODE_EDIT_LOCK_OWNER;
  const keys = opt('keys') || process.env.OPENCODE_EDIT_LOCK_KEYS;
  const waitMs = opt('wait-ms') !== undefined
    ? Number(opt('wait-ms'))
    : opt('wait-sec') !== undefined
      ? Number(opt('wait-sec')) * 1000
      : DEFAULT_FINALIZE_WAIT_MS;

  try {
    if (cmd === 'acquire') {
      const r = acquire(pos[0], owner, {
        note: opt('note'),
        keys,
        strictBlock: argv.includes('--strict-block')
      });
      if (!r.ok) {
        console.error('[edit-lock] HELD: ' + fmt(r.heldBy));
        process.exitCode = 2;
      } else if (r.mode === 'draft') {
        const holderDesc = r.heldBy ? `${r.heldBy.owner}${r.heldBy.note ? ' (' + r.heldBy.note + ')' : ''}` : 'other AI';
        console.log(
          `[edit-lock] CONCURRENT_DRAFT (${r.renewed ? 'renewed' : 'created'}) for ${r.originalPath} — locked by ${holderDesc} (base:${String(r.baseSha).slice(0, 8)}).\n` +
          `  切勿空等浪费时间，请按以下顺序推进：\n` +
          `  1) 若还有其他未锁文件可先修改，请优先去修改其他文件（若稍后回来时本副本未改动且对方已释放，再次 acquire 将自动升级为直接编辑最新原文件）；\n` +
          `  2) 若现在必须修改此文件，请直接读写以下「对方上锁前的干净快照副本」（切勿直接改 ${r.originalPath}）：\n` +
          `     ${r.targetPath}\n` +
          `  3) 副本改完后可继续做其他工作；全部收尾时由后来者运行三路合并（自动保留所有 AI 的修改）：\n` +
          `     node scripts/edit-lock.cjs finalize ${r.originalPath} --owner ${owner}`
        );
      } else {
        const verb = r.upgradedFromDraft
          ? 'upgraded unused draft -> PRIMARY '
          : r.renewed
            ? 'renewed PRIMARY '
            : r.tookOverStale
              ? 'took over stale lock -> PRIMARY '
              : 'acquired PRIMARY ';
        console.log('[edit-lock] ' + verb + fmt({ ...r.lock, role: 'primary', ageMs: 0 }));
      }
    } else if (cmd === 'finalize') {
      const r = finalize(pos[0], owner, {
        all: argv.includes('--all') || pos[0] === '--all',
        resolved: opt('resolved'),
        waitMs,
        keys
      });
      if (r.all) {
        if (!r.results.length) console.log('[edit-lock] no active locks/drafts held by ' + owner);
        for (const sub of r.results) {
          console.log('[edit-lock] ' + JSON.stringify(sub));
        }
        if (!r.ok) process.exitCode = 4;
      } else if (r.ok) {
        console.log(`[edit-lock] FINALIZED (${r.action}${r.method ? ':' + r.method : ''}) ${r.file}${r.sha ? ' -> ' + String(r.sha).slice(0, 8) : ''}`);
      } else if (r.code === 'WAITING_FOR_PRIMARY') {
        console.error(
          `[edit-lock] WAITING_FOR_PRIMARY on ${r.file}: primary holder ${r.heldBy?.owner} is still editing.\n` +
          `  你的修改副本已安全保存在 ${r.draftPath}（状态 ready_to_merge）。可先处理其他收尾工作，稍后重跑 finalize 完成合并。`
        );
        process.exitCode = 3;
      } else if (r.code === 'MERGE_CONFLICT' || r.code === 'MERGE_SYNTAX_ERROR') {
        const where = r.conflictLines?.length ? `（冲突行：第 ${r.conflictLines.join(', ')} 行）` : '';
        const synMsg = r.syntaxError ? `\n  语法校验报错：${r.syntaxError}` : '';
        console.error(
          `[edit-lock] ${r.code} on ${r.file}${where}：原文件未被覆盖，已为你锁定冲突合并权！${synMsg}\n` +
          `  请打开三方对比文件（含 CURRENT_DISK 他人修改 / PRE_LOCK_BASE 上锁前基线 / YOUR_DRAFT 你的修改）：\n` +
          `    ${r.conflictPath}\n` +
          `  在完整保留他人修改与你本人修改的前提下合并解决后，运行以下命令写回原文件：\n` +
          `    node scripts/edit-lock.cjs finalize ${r.file} --owner ${owner} --resolved ${r.conflictPath}`
        );
        process.exitCode = 4;
      } else {
        console.error('[edit-lock] finalize failed: ' + (r.message || JSON.stringify(r)));
        process.exitCode = 4;
      }
    } else if (cmd === 'release') {
      const r = release(pos[0], owner, {
        force: argv.includes('--force'),
        discard: argv.includes('--discard') || argv.includes('--abandon'),
        waitMs,
        keys
      });
      if (r.delegatedToFinalize) {
        if (r.ok) {
          console.log(`[edit-lock] release auto-merged modified draft (${r.action}${r.method ? ':' + r.method : ''}) ${r.file}`);
        } else {
          console.error('[edit-lock] release triggered 3-way merge which needs attention: ' + (r.code || r.message || JSON.stringify(r)));
          process.exitCode = r.code === 'WAITING_FOR_PRIMARY' ? 3 : 4;
        }
      } else if (r.ok) {
        console.log(r.released ? `[edit-lock] released${r.discarded ? ' (discarded draft)' : ''} ${r.file}` : `[edit-lock] ${r.file} was not locked`);
      } else {
        console.error('[edit-lock] not yours (use --force): ' + fmt(r.heldBy));
        process.exitCode = 2;
      }
    } else if (cmd === 'status') {
      const ls = pos[0] ? listForFile(normalize(pos[0])) : list();
      if (argv.includes('--json')) {
        console.log(JSON.stringify(ls, null, 2));
      } else if (!ls.length) {
        console.log('[edit-lock] no locks' + (pos[0] ? ' on ' + normalize(pos[0]) : ''));
      } else {
        for (const l of ls) console.log('[edit-lock] ' + fmt(l));
      }
      process.exitCode = ls.some((l) => !l.stale) ? 1 : 0;
    } else {
      console.log('usage: node scripts/edit-lock.cjs acquire|finalize|release|status [file|--all] [--owner name] [--note text] [--resolved file] [--discard] [--force]');
      process.exitCode = 64;
    }
  } catch (e) {
    console.error('[edit-lock] ' + e.message);
    process.exitCode = 70;
  }
}
