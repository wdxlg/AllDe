#!/usr/bin/env node
/**
 * sync-external-runtime.cjs — 无损增量同步 <repo>\opencode -> 外部运行目录（默认 E:\opencode）
 *
 * Preparing an update records an immutable release ID outside the target. Only a separate,
 * explicit offline activation copies application files. No quit, kill, relaunch or profile edits.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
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

const pkg = require('./runtime-release.cjs');
let srcDir;
const dstDir = path.resolve(getArg('--target', process.env.OPENCODE_EXTERNAL_DIR || 'E:\\opencode'));
const dryRun = hasFlag('--dry-run');
const strictHash = hasFlag('--verify-all');
const applyPinned = hasFlag('--apply-pending');
const whenIdle = hasFlag('--apply-when-idle');
const offline = !dryRun && (applyPinned || whenIdle);
const autoYes = hasFlag('--yes') || applyPinned || whenIdle;
const jsonOutput = hasFlag('--json');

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

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

// A running GUI, extension host, MCP process, or an inconclusive check is a reason to defer — never a reason to stop it.
function verifyOfflineTarget() { pkg.assertIdle(dstDir); }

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

async function main(forceDeferred = false) {
  const norm=pkg.norm;
  if(norm(dstDir)===norm(path.parse(dstDir).root) || norm(dstDir)===norm(REPO) || norm(dstDir).startsWith(norm(REPO)+path.sep)) throw Error('外部同步仅用于独立安装目录；源码运行版请使用 scripts/apply-pending-update.cjs。');
  pkg.noLinks(dstDir);
  if(!fs.existsSync(path.join(dstDir,pkg.receiptName)))throw Error('目标没有受管安装清单，拒绝写入：'+dstDir);
  let release = (applyPinned || whenIdle) ? pkg.pending(REPO,dstDir) : null;
  if(applyPinned&&!release) { log('[sync] 没有为此安装排队的新版。');return; }
  release ||= pkg.latest(REPO); srcDir=release.dir;
  const srcReceipt=release.receipt;
  if(!dryRun && (!offline || !pkg.pending(REPO,dstDir))) pkg.queue(REPO,dstDir,release);
  if(!dryRun && (!offline || forceDeferred || pkg.activity(dstDir)!=='idle')) {
    const result={ok:true,deferred:true,sourceCommit:srcReceipt.sourceCommit,releaseId:release.id,stagedAt:srcDir,target:dstDir};
    if(jsonOutput)console.log(JSON.stringify(result));else log('[sync] 新版已准备；未修改、关闭或启动目标。自然退出后再用 --apply-pending 应用。');return;
  }
  const dstExists = fs.existsSync(dstDir);
  const dstReceiptPath = path.join(dstDir, 'OPENCODE-RELEASE.json');
  const dstReceipt = dstExists ? readJsonSafe(dstReceiptPath) : null;
  if (!dstReceipt || !Array.isArray(dstReceipt.files)) throw Error('目标安装清单不完整，拒绝同步');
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
    const sourceFiles=srcReceipt.files.map(f=>{const rel=pkg.checkRel(f.path),abs=path.join(srcDir,rel);pkg.noLinks(abs);const st=fs.statSync(abs);if(st.size!==f.bytes || sha256File(abs)!==f.sha256)throw Error('暂存包内容已变化：'+rel);return {rel,abs,bytes:f.bytes,mtimeMs:st.mtimeMs};});
    sourceCount = sourceFiles.length;

    for (const entry of sourceFiles) {
      const dstAbs = path.join(dstDir, ...entry.rel.split('/'));
      pkg.noLinks(dstAbs);
      if (fs.existsSync(dstAbs) && !priorMap.has(entry.rel)) throw Error('与现有非受管文件冲突：'+entry.rel);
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
          if (!prev || dstSha!==prev.sha256) throw Error('目标受管文件已被本地修改，拒绝覆盖：'+entry.rel);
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

  if (!added.length && !updated.length && dstReceipt.packageId===release.id) {
    pkg.clearApplied(REPO,dstDir,release.id);log('[sync] 目标已是所选版本；不执行任何进程操作。');
    if(jsonOutput)console.log(JSON.stringify({...summary,synced:false}));return;
  }

  const confirmed = await promptConfirm('\n确认将上述 ' + (added.length + updated.length) + ' 个文件无损同步至 ' + dstDir + ' 吗？[Y/n] ');
  if (!confirmed) {
    log('[sync] 已取消同步。');
    return;
  }

  verifyOfflineTarget();
  // Stage next to (not inside) the live directory, on the same volume for renames.
  const transaction=fs.mkdtempSync(path.join(path.dirname(dstDir),'.opencode-offline-'));
  const stageDir=path.join(transaction,'new'),backupDir=path.join(transaction,'backup');
  const allChanges=[...added,...updated];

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

  const swapped=[];
  try {
    for(const x of allChanges){const st=fs.statSync(x.stagedPath);nextReceiptFiles.push({path:x.rel,rel:x.rel,bytes:x.bytes,sha256:x.sha256,sourceMtimeMs:x.mtimeMs,targetMtimeMs:st.mtimeMs});}
    nextReceiptFiles.sort((a,b)=>a.path.localeCompare(b.path));
    const receiptStage=path.join(transaction,'release.json');
    fs.writeFileSync(receiptStage,JSON.stringify({...srcReceipt,packageId:release.id,syncedToExternalAt:new Date().toISOString(),files:nextReceiptFiles},null,2));
    verifyOfflineTarget();
    for(const item of [...allChanges,{rel:pkg.receiptName,dstAbs:dstReceiptPath,stagedPath:receiptStage}]){
      pkg.noLinks(item.dstAbs);fs.mkdirSync(path.dirname(item.dstAbs),{recursive:true});
      const op={item,backup:null,installed:false};swapped.push(op);
      if(fs.existsSync(item.dstAbs)){const b=path.join(backupDir,item.rel);fs.mkdirSync(path.dirname(b),{recursive:true});fs.renameSync(item.dstAbs,b);op.backup=b;}
      fs.renameSync(item.stagedPath,item.dstAbs);op.installed=true;
    }
  } catch(err) {
    for(const op of swapped.reverse()){if(op.installed)fs.unlinkSync(op.item.dstAbs);if(op.backup)fs.renameSync(op.backup,op.item.dstAbs);}
    throw err; // Keep the pinned package for a later attempt.
  }
  pkg.clearApplied(REPO,dstDir,release.id);fs.rmSync(transaction,{recursive:true,force:true});
  log('[sync] 所选版本已在离线状态应用；未启动任何程序，也未改变用户配置或 MCP 开关。');
  if(jsonOutput)console.log(JSON.stringify({...summary,synced:true,releaseId:release.id}));
}

// Serialise offline activations for this target, including invocations from different source trees.
async function run() {
  if (!offline) return main();
  pkg.noLinks(path.join(dstDir,pkg.receiptName));
  if (!fs.existsSync(path.join(dstDir,pkg.receiptName)) || pkg.norm(dstDir)===pkg.norm(path.parse(dstDir).root) || pkg.norm(dstDir)===pkg.norm(REPO) || pkg.norm(dstDir).startsWith(pkg.norm(REPO)+path.sep)) throw Error('Not a managed external target');
  if (pkg.activity(dstDir)!=='idle') return main(true); // Preparation does not require write access to the installation drive.
  const key=pkg.sha(pkg.norm(dstDir)).slice(0,24), lock=path.join(path.dirname(dstDir),'.opencode-apply-'+key+'.lock');
  pkg.noLinks(lock);fs.mkdirSync(lock);
  try { return await main(); } finally { fs.rmdirSync(lock); }
}
run().catch((err) => {
  const msg = err && err.message ? err.message : String(err);
  logWorker('FATAL: ' + msg);
  if (jsonOutput) {
    process.stdout.write(JSON.stringify({ ok: false, error: msg }) + '\n');
  } else {
    console.error('[sync] 失败:', msg);
  }
  process.exit(1);
});
