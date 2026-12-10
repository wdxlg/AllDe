// worktree-merge-files: per-file three-way merge of an isolated worktree into the (possibly dirty) main workspace.
// base = the worktree's base (or the last merged baseline), ours = the current workspace file, theirs = the worktree file.
// · Never touches the user's Git index: snapshots use a private GIT_INDEX_FILE, file contents are written directly.
// · Contents are handled as Buffers end to end (cat-file / merge-file / fs), never decoded, so line endings and
//   encodings (CRLF, GBK, UTF-16, ...) are preserved byte-for-byte.
// · A conflicting file gets conflict markers (git merge-file) and is reported; other files still merge. Cases without
//   markers (delete vs modify, binary, symlink/submodule) keep the workspace file and are reported as unresolved.
// · After a merge the baseline is advanced (a commit of the worktree state stored under a ref), so a later merge of
//   the same worktree only brings what changed since.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';

const OID = /^[a-f0-9]{40,64}$/;
const SNAPSHOT_IDENTITY = { GIT_AUTHOR_NAME: 'AllDe', GIT_AUTHOR_EMAIL: 'allde@localhost', GIT_COMMITTER_NAME: 'AllDe', GIT_COMMITTER_EMAIL: 'allde@localhost' };

/** Default Git runner: Buffer or string output, no output cap. `env` adds to process.env. */
export function createGitRunner({ executable = 'git', env, baseArgs = [] } = {}) {
  return (cwd, args, options = {}) => new Promise((resolve, reject) => {
    execFile(executable, [...baseArgs, '-C', cwd, ...args], {
      windowsHide: true, maxBuffer: Infinity, timeout: options.timeout ?? 0, encoding: options.encoding || 'utf8',
      env: { ...process.env, ...(env || {}), GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', ...(options.env || {}) }
    }, (error, stdout, stderr) => {
      if (error) { error.gitMessage = String(stderr || error.message).slice(0, 2000); error.stdout = stdout; reject(error); }
      else resolve(stdout);
    });
  });
}

/** Runs `git merge-file -p` on three byte buffers. Resolves { merged: Buffer, conflicts: number }. */
export async function mergeFileBuffers({ ours, base, theirs, labels = ['workspace', 'base', 'worktree'], executable = 'git', env, style } = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'allde-merge-file-'));
  try {
    const files = ['ours', 'base', 'theirs'].map(name => path.join(dir, name));
    await fsp.writeFile(files[0], ours); await fsp.writeFile(files[1], base); await fsp.writeFile(files[2], theirs);
    const args = ['merge-file', '-p', ...(style === 'diff3' ? ['--diff3'] : style === 'zdiff3' ? ['--zdiff3'] : []), '-L', labels[0], '-L', labels[1], '-L', labels[2], ...files];
    return await new Promise((resolve, reject) => {
      execFile(executable, args, { windowsHide: true, maxBuffer: Infinity, encoding: 'buffer', env: { ...process.env, ...(env || {}), GIT_TERMINAL_PROMPT: '0' } }, (error, stdout, stderr) => {
        const code = error ? error.code : 0;
        // merge-file: exit 0 = clean, 1..127 = number of conflicts (capped by Git), negative (255) = error.
        if (!error || (Number.isInteger(code) && code > 0 && code < 128)) resolve({ merged: Buffer.from(stdout || Buffer.alloc(0)), conflicts: code || 0 });
        else reject(Object.assign(new Error('git merge-file failed: ' + String(stderr || error.message).trim().slice(0, 800)), { code }));
      });
    });
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export function isBinaryBuffer(buffer) {
  if (!buffer) return false;
  const length = Math.min(buffer.length, 8000);
  for (let i = 0; i < length; i++) if (buffer[i] === 0) return true;
  return false;
}
const sha = buffer => buffer ? crypto.createHash('sha256').update(buffer).digest('hex') : null;
const same = (a, b) => a === b || (!!a && !!b && a.equals(b));
/** Line-ending style of a text buffer: 'crlf', 'lf', 'mixed' or 'none' (no newline at all). */
export function eolStyle(buffer) {
  let crlf = 0, lf = 0;
  for (let i = 0; i < buffer.length; i++) if (buffer[i] === 0x0a) { if (i > 0 && buffer[i - 1] === 0x0d) crlf++; else lf++; }
  return crlf && lf ? 'mixed' : crlf ? 'crlf' : lf ? 'lf' : 'none';
}
// Byte-level CRLF <-> LF (0x0d / 0x0a never occur inside multi-byte GBK/Big5/Shift-JIS/UTF-8 sequences).
function crlfToLf(buffer) {
  const out = Buffer.allocUnsafe(buffer.length); let n = 0;
  for (let i = 0; i < buffer.length; i++) { if (buffer[i] === 0x0d && buffer[i + 1] === 0x0a) continue; out[n++] = buffer[i]; }
  return out.subarray(0, n);
}
function lfToCrlf(buffer) {
  const parts = []; let start = 0;
  for (let i = 0; i < buffer.length; i++) if (buffer[i] === 0x0a && (i === 0 || buffer[i - 1] !== 0x0d)) { parts.push(buffer.subarray(start, i), Buffer.from([0x0d, 0x0a])); start = i + 1; }
  parts.push(buffer.subarray(start));
  return Buffer.concat(parts);
}
/**
 * Git's own eol conversion (core.autocrlf, text/eol attributes) can make the base read back from Git differ from the
 * files on disk only in line endings. When the sides are text, compare and merge on LF and write the result in the
 * workspace file's own style (else the worktree file's), so such files neither show as changed nor conflict on every
 * line. The worktree or base side may mix styles: an agent writing LF lines into a CRLF checkout is common, and kept raw
 * that turned every line into a conflict (merge-eol-mixed-20261210). Binary content, or a workspace file that itself
 * mixes styles (the user's own bytes), is compared and merged as raw bytes.
 */
function textView(oursBytes, baseBytes, theirsBytes) {
  const present = [oursBytes, baseBytes, theirsBytes].filter(Boolean);
  if (present.some(isBinaryBuffer)) return null;
  const styles = [oursBytes, theirsBytes, baseBytes].map(buffer => buffer ? eolStyle(buffer) : null);
  if (styles[0] === 'mixed') return null; // the user's own file mixes styles: keep its bytes exactly
  if (!styles.includes('crlf') && !styles.includes('mixed')) return null; // all LF / no newline: raw bytes are already comparable
  const target = styles.find(style => style === 'crlf' || style === 'lf') || 'lf';
  const norm = buffer => buffer ? crlfToLf(buffer) : null;
  return { ours: norm(oursBytes), base: norm(baseBytes), theirs: norm(theirsBytes), out: buffer => target === 'crlf' ? lfToCrlf(buffer) : buffer };
}

function safeRelative(root, rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\0') || path.isAbsolute(rel) || rel.split(/[\\/]/).some(part => !part || part === '..' || part === '.' || part.toLowerCase() === '.git')) throw Object.assign(new Error('unsafe path in merge: ' + rel), { code: 'MERGE_PATH_INVALID' });
  const full = path.resolve(root, rel), base = path.resolve(root);
  if (!(full + path.sep).startsWith(base + path.sep)) throw Object.assign(new Error('merge path escapes the workspace: ' + rel), { code: 'MERGE_PATH_OUTSIDE' });
  // A symlinked parent directory must not lead outside the workspace.
  let parent = path.dirname(full);
  while (!fs.existsSync(parent) && parent !== base) parent = path.dirname(parent);
  const realParent = fs.realpathSync(parent), realBase = fs.realpathSync(base);
  const norm = value => (process.platform === 'win32' ? value.toLowerCase() : value);
  if (norm(realParent) !== norm(realBase) && !norm(realParent + path.sep).startsWith(norm(realBase + path.sep))) throw Object.assign(new Error('merge path leaves the workspace through a link: ' + rel), { code: 'MERGE_PATH_OUTSIDE' });
  return full;
}

/** Reads a regular file as a Buffer; null when missing; { unsupported } for directories, links and special files. */
async function readWorkingFile(full) {
  let st;
  try { st = await fsp.lstat(full); } catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null; throw error; }
  if (!st.isFile()) return { unsupported: st.isSymbolicLink() ? 'symlink' : st.isDirectory() ? 'directory' : 'special', mode: st.mode };
  return { bytes: await fsp.readFile(full), mode: st.mode };
}

/** Commit of a working tree's current files (tracked + untracked, not ignored) made through a private index. */
export async function snapshotWorkingTree(git, root, { parent, message = 'AllDe: workspace snapshot', copyIndex = true, env } = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'allde-snap-'));
  const index = path.join(dir, 'index');
  try {
    let head = parent;
    if (head === undefined) { try { head = String(await git(root, ['rev-parse', '--verify', 'HEAD^{commit}'])).trim(); } catch { head = null; } }
    const privateEnv = { ...(env || {}), GIT_INDEX_FILE: index };
    let copied = false;
    if (copyIndex) {
      try {
        const real = path.resolve(root, String(await git(root, ['rev-parse', '--git-path', 'index'])).trim());
        if (fs.existsSync(real)) { await fsp.copyFile(real, index); copied = true; }
      } catch {}
    }
    if (!copied && head) await git(root, ['read-tree', head], { env: privateEnv });
    await git(root, ['add', '-A', '--', '.'], { env: privateEnv });
    const tree = String(await git(root, ['write-tree'], { env: privateEnv })).trim();
    if (!OID.test(tree)) throw new Error('snapshot: invalid tree');
    if (head) {
      const headTree = String(await git(root, ['rev-parse', head + '^{tree}'])).trim();
      if (headTree === tree) return { commit: head, tree, changed: false, parent: head };
    }
    const commit = String(await git(root, ['commit-tree', tree, ...(head ? ['-p', head] : []), '-m', message], { env: { ...(env || {}), ...SNAPSHOT_IDENTITY } })).trim();
    if (!OID.test(commit)) throw new Error('snapshot: invalid commit');
    return { commit, tree, changed: true, parent: head || null };
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Raw changes between two commits/trees: [{ path, oldMode, newMode, status }]. No rename detection. */
export async function changedEntries(git, root, from, to) {
  const raw = String(await git(root, ['diff', '--raw', '--no-renames', '--no-ext-diff', '--no-textconv', '-z', from, to, '--']));
  const tokens = raw.split('\0'), output = [];
  for (let i = 0; i + 1 < tokens.length; i += 2) {
    const meta = tokens[i].replace(/^[\r\n]+/, ''), rel = tokens[i + 1];
    const match = /^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([A-Z])/.exec(meta);
    if (!match || !rel) continue;
    output.push({ path: rel, oldMode: match[1], newMode: match[2], status: match[3] });
  }
  return output;
}

/** Working-tree form of `<rev>:<rel>` (Git eol/smudge conversion applied, as checkout would write it). */
async function readRevisionFile(git, root, rev, rel) {
  return Buffer.from(await git(root, ['cat-file', '--filters', rev + ':' + rel], { encoding: 'buffer' }));
}

const SPECIAL_MODES = new Set(['120000', '160000']);

/**
 * Plans (dryRun) or performs the per-file merge.
 * options: git (runner), targetRoot, base (commit), theirs (commit holding the worktree result), theirsRoot (worktree
 * directory whose files are "theirs"; when absent the contents come from the theirs commit), paths (optional subset),
 * labels, executable/env (for merge-file), dryRun, expected (sha map from a preview: path -> { ours, theirs }).
 */
export async function mergeWorktreeFiles(options) {
  const { git, targetRoot, base, theirs, theirsRoot, dryRun = false, labels, executable = 'git', env, style } = options;
  const subset = options.paths ? new Set(options.paths) : null;
  const entries = (await changedEntries(git, theirsRoot || targetRoot, base, theirs)).filter(entry => !subset || subset.has(entry.path));
  const files = [], pending = [];
  for (const entry of entries) {
    const rel = entry.path, item = { path: rel, status: entry.status };
    files.push(item);
    let full;
    try { full = safeRelative(targetRoot, rel); if (theirsRoot) safeRelative(theirsRoot, rel); }
    catch (error) { Object.assign(item, { action: 'unresolved', reason: 'unsafe-path', detail: error.message }); continue; }
    if (SPECIAL_MODES.has(entry.oldMode) || SPECIAL_MODES.has(entry.newMode)) { Object.assign(item, { action: 'unresolved', reason: 'symlink-or-submodule' }); continue; }
    const baseBytes = entry.oldMode === '000000' ? null : await readRevisionFile(git, theirsRoot || targetRoot, base, rel);
    let theirsBytes = null, theirsMode;
    if (entry.newMode !== '000000') {
      if (theirsRoot) {
        const read = await readWorkingFile(path.join(theirsRoot, rel));
        if (read?.unsupported) { Object.assign(item, { action: 'unresolved', reason: 'worktree-' + read.unsupported }); continue; }
        theirsBytes = read ? read.bytes : null; theirsMode = read?.mode;
      } else theirsBytes = await readRevisionFile(git, targetRoot, theirs, rel);
    }
    const oursRead = await readWorkingFile(full);
    if (oursRead?.unsupported) { Object.assign(item, { action: 'unresolved', reason: 'workspace-' + oursRead.unsupported }); continue; }
    const oursBytes = oursRead ? oursRead.bytes : null;
    item.oursSha = sha(oursBytes); item.theirsSha = sha(theirsBytes); item.baseSha = sha(baseBytes);
    let result;
    const view = textView(oursBytes, baseBytes, theirsBytes) || { ours: oursBytes, base: baseBytes, theirs: theirsBytes, out: buffer => buffer };
    if (same(view.theirs, view.base)) result = { action: 'unchanged' };
    else if (same(view.ours, view.theirs)) result = { action: 'already' };
    else if (same(view.ours, view.base)) result = theirsBytes ? (oursBytes ? { action: 'updated', bytes: view.out(view.theirs) } : { action: 'added', bytes: theirsBytes }) : { action: 'deleted' };
    else if (!theirsBytes) result = { action: 'unresolved', reason: oursBytes ? 'deleted-in-worktree-modified-in-workspace' : 'deleted-in-both' };
    else if (!oursBytes) result = baseBytes ? { action: 'unresolved', reason: 'deleted-in-workspace-modified-in-worktree' } : { action: 'added', bytes: theirsBytes };
    else if (isBinaryBuffer(oursBytes) || isBinaryBuffer(theirsBytes) || isBinaryBuffer(baseBytes)) result = { action: 'unresolved', reason: 'binary' };
    else {
      const merged = await mergeFileBuffers({ ours: view.ours, base: view.base || Buffer.alloc(0), theirs: view.theirs, labels, executable, env, style });
      const bytes = view.out(merged.merged);
      result = merged.conflicts ? { action: 'conflict', conflicts: merged.conflicts, bytes } : { action: 'merged', bytes };
      if (!merged.conflicts && same(bytes, oursBytes)) result = { action: 'already' };
    }
    Object.assign(item, { action: result.action, ...(result.reason ? { reason: result.reason } : {}), ...(result.conflicts ? { conflicts: result.conflicts } : {}) });
    if (['updated', 'added', 'merged', 'conflict', 'deleted'].includes(result.action)) pending.push({ item, result, full, oursBytes, theirsMode });
  }
  // Every file is checked against the preview before anything is written, so a stale preview writes nothing.
  if (options.expected) {
    const seen = new Set();
    for (const item of files) {
      if (!('oursSha' in item)) continue;
      seen.add(item.path);
      const want = options.expected[item.path];
      if (!want || want.ours !== item.oursSha || want.theirs !== item.theirsSha) throw Object.assign(new Error('file changed since preview: ' + item.path), { code: 'MERGE_PREVIEW_STALE', path: item.path });
    }
    for (const rel of Object.keys(options.expected)) if (!seen.has(rel)) throw Object.assign(new Error('file set changed since preview: ' + rel), { code: 'MERGE_PREVIEW_STALE', path: rel });
  }
  if (!dryRun) for (const { item, result, full, oursBytes, theirsMode } of pending) {
    // Re-check the workspace file right before writing: never overwrite an edit made during the merge.
    const now = await readWorkingFile(full);
    if (now?.unsupported || sha(now ? now.bytes : null) !== item.oursSha) { Object.assign(item, { action: 'unresolved', reason: 'workspace-changed-during-merge' }); continue; }
    if (result.action === 'deleted') { await fsp.unlink(full); continue; }
    await fsp.mkdir(path.dirname(full), { recursive: true });
    // Writing into the existing file keeps its permissions/ACLs; a new file takes the worktree file's mode.
    await fsp.writeFile(full, result.bytes);
    if (!oursBytes && theirsMode !== undefined && process.platform !== 'win32') await fsp.chmod(full, theirsMode & 0o777).catch(() => {});
  }
  const pick = action => files.filter(item => item.action === action).map(item => item.path);
  return {
    files,
    applied: files.filter(item => ['updated', 'added', 'merged', 'deleted'].includes(item.action)).map(item => item.path),
    conflicts: pick('conflict'),
    unresolved: files.filter(item => item.action === 'unresolved').map(item => ({ path: item.path, reason: item.reason })),
    expected: Object.fromEntries(files.filter(item => 'oursSha' in item).map(item => [item.path, { ours: item.oursSha, theirs: item.theirsSha }])),
    dryRun
  };
}

/**
 * New baseline after a merge: the theirs commit, except that paths left unresolved (no markers written) keep their old
 * base entry so the next merge offers them again. Stored under `ref` when given. Uses a private index.
 */
export async function advanceBaseline(git, root, { base, theirs, keepOld = [], ref, message = 'AllDe: merged worktree baseline', env } = {}) {
  let commit = theirs;
  if (keepOld.length) {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'allde-base-'));
    try {
      const privateEnv = { ...(env || {}), GIT_INDEX_FILE: path.join(dir, 'index') };
      await git(root, ['read-tree', theirs], { env: privateEnv });
      for (const rel of keepOld) {
        const line = String(await git(root, ['ls-tree', '-z', base, '--', rel])).split('\0').filter(Boolean)[0];
        const match = line && /^(\d{6}) \w+ ([0-9a-f]+)\t/.exec(line);
        if (match) await git(root, ['update-index', '--add', '--cacheinfo', match[1] + ',' + match[2] + ',' + rel], { env: privateEnv });
        else await git(root, ['update-index', '--force-remove', '--', rel], { env: privateEnv });
      }
      const tree = String(await git(root, ['write-tree'], { env: privateEnv })).trim();
      commit = String(await git(root, ['commit-tree', tree, '-p', theirs, '-m', message], { env: { ...(env || {}), ...SNAPSHOT_IDENTITY } })).trim();
    } finally { await fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
  }
  if (!OID.test(commit)) throw new Error('baseline: invalid commit');
  if (ref) await git(root, ['update-ref', ref, commit]);
  return commit;
}

export async function readRef(git, root, ref) {
  try { const value = String(await git(root, ['rev-parse', '--verify', '--quiet', ref + '^{commit}'])).trim(); return OID.test(value) ? value : null; }
  catch { return null; }
}

/** Human summary (Chinese, matching the rest of AllDe) of a merge result. */
export function describeMergeResult(result) {
  const reasons = { 'deleted-in-worktree-modified-in-workspace': '副本删除、工作区改过', 'deleted-in-workspace-modified-in-worktree': '工作区删除、副本改过', 'deleted-in-both': '两边都删除', binary: '二进制文件两边都改过', 'symlink-or-submodule': '符号链接或子模块', 'unsafe-path': '不安全路径', 'workspace-changed-during-merge': '合并期间工作区文件又被改动', 'workspace-symlink': '工作区里是符号链接', 'workspace-directory': '工作区里是目录', 'workspace-special': '工作区里是特殊文件', 'worktree-symlink': '副本里是符号链接', 'worktree-directory': '副本里是目录', 'worktree-special': '副本里是特殊文件' };
  const lines = [];
  lines.push(`${result.dryRun ? '将写入' : '已写入'} ${result.applied.length} 个文件` + (result.conflicts.length ? `，${result.conflicts.length} 个文件有冲突（${result.dryRun ? '会' : '已'}写入冲突标记）` : '') + (result.unresolved.length ? `，${result.unresolved.length} 个文件需要手动处理（保留工作区版本）` : '') + '。');
  if (result.conflicts.length) lines.push('冲突：' + result.conflicts.slice(0, 20).join('、') + (result.conflicts.length > 20 ? ' …' : ''));
  if (result.unresolved.length) lines.push('手动处理：' + result.unresolved.slice(0, 20).map(item => `${item.path}（${reasons[item.reason] || item.reason}）`).join('、') + (result.unresolved.length > 20 ? ' …' : ''));
  return lines.join('\n');
}
