// 借鉴 Workspace Bridge：改前单文件 CAS 快照检查点 + 单步/按对话无冲突回滚 + 改动留痕（Change Trail）+ MCP 文件回收站。
// 默认开启（allde.bridge.stepCheckpoints !== false），数据存放在共享数据目录（绝不触碰项目 .git，也不受 .gitignore 限制）。
// 每次 apply_patch / write_files 等写文件操作执行前只对受影响目标文件拍 SHA-256 快照；删除的文件自动进入回收站。
// 回滚前逐文件校验当前磁盘版本与后续步骤：一旦其他对话或用户后来改过同一文件，立即返回冲突清单且不改写任何文件。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const CASE_INSENSITIVE_FS = process.platform === "win32" || process.platform === "darwin";
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_STEP_FILES = 500;
const MAX_STEP_BYTES = 120 * 1024 * 1024;
const MAX_STEPS = 2000;
const MAX_TRASH = 1000;
const MAX_AGE_MS = 14 * 24 * 3600 * 1000;
const MAX_TOTAL_BYTES = 1024 * 1024 * 1024;
const MAX_DIFF_FILE_BYTES = 1024 * 1024;
const MAX_DIFF_TOTAL_CHARS = 120000;
const STEP_WRITE_TOOLS = /^(?:apply_patch|write_files?|edit_file|create_file)$/;

export function isStepCheckpointedTool(name) {
  return STEP_WRITE_TOOLS.test(String(name || ""));
}

export function extractStepTargetPaths(name, args) {
  const out = new Set();
  const push = (v) => {
    if (typeof v === "string" && v.trim()) out.add(v.trim());
  };
  if (typeof args?.patch === "string") {
    for (const line of args.patch.split(/\r?\n/)) {
      const m = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/.exec(line) || /^\*\*\* Move to: (.+)$/.exec(line);
      if (m) push(m[1]);
    }
  }
  push(args?.path);
  push(args?.file_path);
  push(args?.target_file);
  if (Array.isArray(args?.files)) {
    for (const f of args.files) push(typeof f === "string" ? f : f?.path);
  }
  return [...out].slice(0, MAX_STEP_FILES);
}

function defaultBaseDir() {
  const explicit = process.env.ALLDE_STEP_CHECKPOINTS_DIR?.trim();
  if (explicit) return path.resolve(explicit);
  const shared = process.env.ALLDE_SHARED_AUTOMATION_HOME?.trim();
  if (shared) return path.join(path.resolve(shared), "step-checkpoints");
  const portable = process.env.VSCODE_PORTABLE?.trim();
  if (portable) return path.join(path.resolve(portable), "shared-data", "step-checkpoints");
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "AllDe", "shared-automation", "step-checkpoints");
  }
  return path.join(os.homedir(), ".allde-shared", "step-checkpoints");
}

function normalizeRootKey(root) {
  if (!root) return "_device";
  let s = path.resolve(String(root)).replace(/\\/g, "/").replace(/\/+$/, "");
  if (CASE_INSENSITIVE_FS) s = s.toLowerCase();
  return s || "_device";
}

function workspaceSlug(root) {
  const key = normalizeRootKey(root);
  if (key === "_device") return "device-global";
  const base = path.basename(key).replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 28) || "ws";
  const h = crypto.createHash("sha256").update(key).digest("hex").slice(0, 12);
  return `${base}-${h}`;
}

function resolveTarget(rawInput, root) {
  let raw = String(rawInput || "").trim();
  if (!raw) return null;
  const msys = raw.match(/^\/([a-zA-Z])(\/.*)$/);
  if (msys) raw = `${msys[1]}:${msys[2]}`;
  const abs = path.isAbsolute(raw) ? path.resolve(raw) : root ? path.resolve(root, raw) : null;
  if (!abs) return null;
  let rel = abs.replace(/\\/g, "/");
  if (root) {
    const r = path.relative(path.resolve(root), abs);
    if (r && !r.startsWith("..") && !path.isAbsolute(r)) rel = r.replace(/\\/g, "/");
  }
  const key = CASE_INSENSITIVE_FS ? abs.replace(/\\/g, "/").toLowerCase() : abs.replace(/\\/g, "/");
  return { abs, rel, key };
}

function sha256Hex(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function versionTag(sha) {
  return sha ? `sha256:${sha}` : null;
}

function atomicWriteJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), "utf8");
  fs.renameSync(tmp, file);
}

function atomicWriteBytes(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, file);
}

function readJsonSafe(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback();
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : fallback();
  } catch {
    return fallback();
  }
}

function isBinaryBuffer(buf) {
  if (!buf || !buf.length) return false;
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function decodeUtf8(buf) {
  if (!buf) return "";
  const s = buf.toString("utf8");
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

function missingParentDirs(absFile, stopRoot) {
  const missing = [];
  const stopKey = stopRoot ? normalizeRootKey(stopRoot) : "";
  let dir = path.dirname(absFile);
  for (let depth = 0; depth < 40; depth++) {
    const curKey = normalizeRootKey(dir);
    if (!dir || dir === path.dirname(dir) || (stopKey && curKey === stopKey)) break;
    if (fs.existsSync(dir)) break;
    missing.push(dir);
    dir = path.dirname(dir);
  }
  return missing;
}

/** Lightweight Myers/LCS hunk diff for moderately sized text files without external npm dependencies. */
function makeCompactUnifiedDiff(relPath, beforeBuf, afterBuf) {
  if (isBinaryBuffer(beforeBuf) || isBinaryBuffer(afterBuf)) {
    return { binary: true, addedLines: 0, removedLines: 0, patch: `Binary files a/${relPath} and b/${relPath} differ` };
  }
  const aLines = beforeBuf ? decodeUtf8(beforeBuf).split(/\r?\n/) : [];
  const bLines = afterBuf ? decodeUtf8(afterBuf).split(/\r?\n/) : [];
  if (aLines.length > 1 && aLines.at(-1) === "") aLines.pop();
  if (bLines.length > 1 && bLines.at(-1) === "") bLines.pop();
  if ((beforeBuf?.length || 0) + (afterBuf?.length || 0) > MAX_DIFF_FILE_BYTES || aLines.length * bLines.length > 1_200_000) {
    let prefix = 0;
    while (prefix < aLines.length && prefix < bLines.length && aLines[prefix] === bLines[prefix]) prefix++;
    let suffix = 0;
    while (suffix < aLines.length - prefix && suffix < bLines.length - prefix && aLines[aLines.length - 1 - suffix] === bLines[bLines.length - 1 - suffix]) suffix++;
    const removedLines = aLines.length - prefix - suffix;
    const addedLines = bLines.length - prefix - suffix;
    const head = [`--- a/${relPath}`, `+++ b/${relPath}`, `@@ -${prefix + 1},${removedLines} +${prefix + 1},${addedLines} @@`];
    for (const l of aLines.slice(prefix, Math.min(prefix + 30, aLines.length - suffix))) head.push(`-${l}`);
    if (removedLines > 30) head.push(`... (${removedLines - 30} more removed lines)`);
    for (const l of bLines.slice(prefix, Math.min(prefix + 30, bLines.length - suffix))) head.push(`+${l}`);
    if (addedLines > 30) head.push(`... (${addedLines - 30} more added lines)`);
    return { binary: false, addedLines, removedLines, patch: head.join("\n") };
  }
  // Anchor common prefix & suffix first so typical edits finish in microseconds.
  let start = 0;
  while (start < aLines.length && start < bLines.length && aLines[start] === bLines[start]) start++;
  let endA = aLines.length - 1;
  let endB = bLines.length - 1;
  while (endA >= start && endB >= start && aLines[endA] === bLines[endB]) {
    endA--;
    endB--;
  }
  const midA = aLines.slice(start, endA + 1);
  const midB = bLines.slice(start, endB + 1);
  const m = midA.length;
  const n = midB.length;
  const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = midA[i] === midB[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  for (let k = Math.max(0, start - 3); k < start; k++) ops.push({ t: " ", l: aLines[k], a: k + 1, b: k + 1 });
  let i = 0, j = 0, addedLines = 0, removedLines = 0;
  while (i < m && j < n) {
    if (midA[i] === midB[j]) {
      ops.push({ t: " ", l: midA[i], a: start + i + 1, b: start + j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ t: "-", l: midA[i], a: start + i + 1, b: start + j + 1 });
      removedLines++;
      i++;
    } else {
      ops.push({ t: "+", l: midB[j], a: start + i + 1, b: start + j + 1 });
      addedLines++;
      j++;
    }
  }
  while (i < m) { ops.push({ t: "-", l: midA[i], a: start + i + 1, b: start + j + 1 }); removedLines++; i++; }
  while (j < n) { ops.push({ t: "+", l: midB[j], a: start + i + 1, b: start + j + 1 }); addedLines++; j++; }
  for (let k = endA + 1; k < Math.min(aLines.length, endA + 4); k++) {
    ops.push({ t: " ", l: aLines[k], a: k + 1, b: endB + 1 + (k - (endA + 1)) });
  }
  if (!addedLines && !removedLines) return { binary: false, addedLines: 0, removedLines: 0, patch: "" };
  const out = [`--- a/${relPath}`, `+++ b/${relPath}`];
  const aStart = ops[0]?.a ?? 1;
  const bStart = ops[0]?.b ?? 1;
  const aCount = ops.filter((o) => o.t !== "+").length;
  const bCount = ops.filter((o) => o.t !== "-").length;
  out.push(`@@ -${aStart},${aCount} +${bStart},${bCount} @@`);
  for (const o of ops) out.push(`${o.t}${o.l}`);
  return { binary: false, addedLines, removedLines, patch: out.join("\n") };
}

function dialogueIdentitySet(owner, dialogueKeys = []) {
  const s = new Set();
  if (typeof owner === "string" && owner.trim()) s.add(owner.trim());
  if (Array.isArray(dialogueKeys)) {
    for (const k of dialogueKeys) {
      if (typeof k === "string" && k.trim()) s.add(k.trim());
    }
  }
  return s;
}

function stepMatchesDialogue(step, idSet) {
  if (!step || !idSet.size) return false;
  if (step.owner && idSet.has(step.owner)) return true;
  return Array.isArray(step.dialogueKeys) && step.dialogueKeys.some((k) => idSet.has(k));
}

function formatDayTime(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Build Workspace-Bridge-style per-task Change Trail from step checkpoints. */
export function buildChangeTrail(steps, tasksMeta = new Map()) {
  const byTask = new Map();
  const sorted = [...(Array.isArray(steps) ? steps : [])].sort((a, b) => (a.ts || 0) - (b.ts || 0));
  for (const s of sorted) {
    if (s.kind !== "edit" || !Array.isArray(s.files) || !s.files.length) continue;
    const key = s.taskId ? String(s.taskId) : "";
    let acc = byTask.get(key);
    if (!acc) {
      const info = key ? tasksMeta.get(key) : null;
      acc = {
        entry: {
          task: key || null,
          title: info?.title || s.taskTitle || undefined,
          status: info?.state || info?.status || undefined,
          firstTs: s.ts,
          lastTs: s.ts,
          agents: [],
          files: []
        },
        files: new Map(),
        agents: new Map()
      };
      byTask.set(key, acc);
    }
    acc.entry.lastTs = Math.max(acc.entry.lastTs, s.ts);
    if (!acc.entry.title && s.taskTitle) acc.entry.title = s.taskTitle;
    const agentName = s.agentName || s.owner || "AI";
    const who = acc.agents.get(agentName) || { name: agentName, edits: 0, paths: new Set() };
    who.edits++;
    acc.agents.set(agentName, who);
    for (const f of s.files) {
      who.paths.add(f.path);
      const cur = acc.files.get(f.path) || { path: f.path, by: [], edits: 0, lastTs: s.ts, live: 0 };
      if (!cur.by.includes(agentName)) cur.by.push(agentName);
      cur.edits++;
      cur.lastTs = Math.max(cur.lastTs, s.ts);
      if (!f.rolledBackBy) cur.live++;
      acc.files.set(f.path, cur);
    }
  }
  const out = [];
  for (const acc of byTask.values()) {
    acc.entry.agents = [...acc.agents.values()]
      .map((a) => ({ name: a.name, edits: a.edits, files: a.paths.size }))
      .sort((a, b) => b.edits - a.edits || a.name.localeCompare(b.name));
    acc.entry.files = [...acc.files.values()]
      .sort((a, b) => a.path.localeCompare(b.path))
      .map(({ live, ...f }) => (live === 0 ? { ...f, undone: true } : f));
    out.push(acc.entry);
  }
  return out.sort((a, b) => Number(a.task === null) - Number(b.task === null) || b.lastTs - a.lastTs);
}

export function formatTrailMarkdown(entries, opts = {}) {
  const maxFiles = opts.maxFiles ?? 40;
  const lines = [`# ${opts.heading || "AI 改动留痕"}`, "", "按任务卡汇总谁改了哪些文件（由改前快照自动统计，已回滚撤销的文件会标明）。", ""];
  if (!entries.length) {
    lines.push("暂无改动记录。");
    return lines.join("\n") + "\n";
  }
  for (const e of entries) {
    const head = e.task ? `${e.task}${e.title ? " · " + e.title : ""}` : "未关联任务卡的改动";
    lines.push(`## ${head}${e.status ? `（${e.status}）` : ""}`);
    lines.push(`- 时间：${formatDayTime(e.firstTs)}${e.lastTs !== e.firstTs ? ` ～ ${formatDayTime(e.lastTs)}` : ""}`);
    lines.push(`- 参与对话：${e.agents.map((a) => `${a.name}（${a.edits} 步，${a.files} 个文件）`).join("、")}`);
    lines.push(`- 文件（共 ${e.files.length} 个）：`);
    for (const f of e.files.slice(0, maxFiles)) {
      lines.push(`  - \`${f.path}\` — ${f.by.join("、")}${f.edits > 1 ? `，${f.edits} 次` : ""}${f.undone ? "，已回滚撤销" : ""}`);
    }
    if (e.files.length > maxFiles) lines.push(`  - （其余 ${e.files.length - maxFiles} 个文件已省略）`);
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

export class StepCheckpointStore {
  constructor({ enabled, baseDir, now, log } = {}) {
    this.enabledReader = typeof enabled === "function" ? enabled : () => true;
    this.baseDirReader = typeof baseDir === "function" ? baseDir : () => baseDir || defaultBaseDir();
    this.now = typeof now === "function" ? now : () => Date.now();
    this.log = typeof log === "function" ? log : () => void 0;
    this.queues = new Map();
  }

  enabled() {
    try {
      return this.enabledReader() !== false;
    } catch {
      return true;
    }
  }

  wsDir(root) {
    return path.join(this.baseDirReader(), workspaceSlug(root));
  }

  blobsDir(root) {
    return path.join(this.wsDir(root), "blobs");
  }

  indexFile(root) {
    return path.join(this.wsDir(root), "index.json");
  }

  trashFile(root) {
    return path.join(this.wsDir(root), "trash.json");
  }

  serial(root, job) {
    const key = normalizeRootKey(root);
    const next = (this.queues.get(key) || Promise.resolve()).catch(() => void 0).then(job);
    this.queues.set(key, next.catch(() => void 0));
    return next;
  }

  readIndex(root) {
    const file = this.indexFile(root);
    const cache = this._indexCache ?? (this._indexCache = new Map());
    try {
      const st = fs.statSync(file);
      const hit = cache.get(file);
      if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) {
        return hit.data;
      }
      const raw = readJsonSafe(file, () => ({ version: 1, seq: 0, steps: [] }));
      const normalized = {
        version: 1,
        seq: Number.isInteger(raw.seq) && raw.seq >= 0 ? raw.seq : 0,
        steps: Array.isArray(raw.steps) ? raw.steps : []
      };
      cache.set(file, { mtimeMs: st.mtimeMs, size: st.size, data: normalized });
      return normalized;
    } catch {
      cache.delete(file);
      return { version: 1, seq: 0, steps: [] };
    }
  }

  writeIndex(root, idx) {
    const file = this.indexFile(root);
    atomicWriteJson(file, idx);
    const cache = this._indexCache ?? (this._indexCache = new Map());
    try {
      const st = fs.statSync(file);
      cache.set(file, { mtimeMs: st.mtimeMs, size: st.size, data: idx });
    } catch {
      cache.delete(file);
    }
  }

  readTrash(root) {
    const raw = readJsonSafe(this.trashFile(root), () => ({ version: 1, seq: 0, items: [] }));
    return {
      version: 1,
      seq: Number.isInteger(raw.seq) && raw.seq >= 0 ? raw.seq : 0,
      items: Array.isArray(raw.items) ? raw.items : []
    };
  }

  writeTrash(root, data) {
    atomicWriteJson(this.trashFile(root), data);
  }

  saveBlob(root, buf) {
    const sha = sha256Hex(buf);
    const dest = path.join(this.blobsDir(root), sha);
    if (!fs.existsSync(dest)) {
      atomicWriteBytes(dest, buf);
    }
    return sha;
  }

  readBlob(root, sha) {
    if (!sha) return null;
    const p = path.join(this.blobsDir(root), sha);
    if (!fs.existsSync(p)) return null;
    return fs.readFileSync(p);
  }

  /** Capture pre-write single-file snapshots before the write tool executes. */
  async begin(root, rawPaths, meta = {}) {
    if (!this.enabled()) return null;
    const targets = [];
    const seen = new Set();
    for (const raw of Array.isArray(rawPaths) ? rawPaths : []) {
      const resolved = resolveTarget(raw, root);
      if (!resolved || seen.has(resolved.key)) continue;
      seen.add(resolved.key);
      targets.push(resolved);
    }
    if (!targets.length) return null;
    return this.serial(root, async () => {
      const entries = new Map();
      const newDirs = new Set();
      const skipped = [];
      let totalBytes = 0;
      for (const t of targets) {
        for (const d of missingParentDirs(t.abs, root)) newDirs.add(d);
        let st = null;
        try {
          st = fs.lstatSync(t.abs);
        } catch (e) {
          if (e.code !== "ENOENT" && e.code !== "ENOTDIR") {
            skipped.push({ path: t.rel, reason: e.code || "stat_error" });
            continue;
          }
        }
        if (!st) {
          entries.set(t.key, { ...t, beforeSha: null, beforeVersion: null, beforeBytes: 0 });
          continue;
        }
        if (st.isSymbolicLink() || !st.isFile()) {
          skipped.push({ path: t.rel, reason: st.isSymbolicLink() ? "symlink" : "not_regular_file" });
          continue;
        }
        if (st.size > MAX_FILE_BYTES) {
          skipped.push({ path: t.rel, reason: "file_too_large" });
          continue;
        }
        if (totalBytes + st.size > MAX_STEP_BYTES) {
          skipped.push({ path: t.rel, reason: "step_budget_exceeded" });
          continue;
        }
        try {
          const buf = fs.readFileSync(t.abs);
          const sha = this.saveBlob(root, buf);
          totalBytes += buf.length;
          entries.set(t.key, { ...t, beforeSha: sha, beforeVersion: versionTag(sha), beforeBytes: buf.length });
        } catch (e) {
          skipped.push({ path: t.rel, reason: e.code || "read_error" });
        }
      }
      return { root, meta, targets, entries, newDirs: [...newDirs], skipped, startedAt: this.now() };
    });
  }

  /** Record post-write file states; deleted files automatically enter the recycle bin. */
  async commit(pending, extraPaths = []) {
    if (!pending) return null;
    const { root, meta } = pending;
    return this.serial(root, async () => {
      // Include any destination path discovered in result (e.g. Move to) if not already in pending.targets.
      for (const raw of Array.isArray(extraPaths) ? extraPaths : []) {
        const resolved = resolveTarget(raw, root);
        if (!resolved || pending.entries.has(resolved.key)) continue;
        if (pending.skipped.some((s) => s.path === resolved.rel)) continue;
        pending.entries.set(resolved.key, { ...resolved, beforeSha: null, beforeVersion: null, beforeBytes: 0 });
      }
      const files = [];
      const trashed = [];
      for (const item of pending.entries.values()) {
        let afterSha = null;
        let afterBytes = 0;
        try {
          const st = fs.lstatSync(item.abs);
          if (st.isFile() && !st.isSymbolicLink()) {
            if (st.size <= MAX_FILE_BYTES) {
              const buf = fs.readFileSync(item.abs);
              afterSha = this.saveBlob(root, buf);
              afterBytes = buf.length;
            } else {
              pending.skipped.push({ path: item.rel, reason: "after_file_too_large" });
              continue;
            }
          }
        } catch {}
        if (item.beforeSha === afterSha) continue;
        files.push({
          path: item.rel,
          absPath: item.abs,
          key: item.key,
          before: item.beforeSha,
          beforeVersion: item.beforeVersion,
          after: afterSha,
          afterVersion: versionTag(afterSha),
          beforeBytes: item.beforeBytes,
          afterBytes,
          created: item.beforeSha === null && afterSha !== null,
          deleted: item.beforeSha !== null && afterSha === null
        });
        if (item.beforeSha !== null && afterSha === null) {
          trashed.push({
            path: item.rel,
            absPath: item.abs,
            blob: item.beforeSha,
            bytes: item.beforeBytes
          });
        }
      }
      if (!files.length) return { changed: false, step: null, trashed: [] };
      const idx = this.readIndex(root);
      const seq = idx.seq + 1;
      const ts = this.now();
      const id = `cp_${seq}_${crypto.randomBytes(3).toString("hex")}`;
      const step = {
        id,
        seq,
        ts,
        at: new Date(ts).toISOString(),
        owner: meta.owner || null,
        dialogueKeys: Array.isArray(meta.dialogueKeys) ? meta.dialogueKeys.slice(0, 16) : [],
        agentName: meta.agentName || meta.owner || "AI",
        taskId: meta.taskId || null,
        taskTitle: meta.taskTitle || null,
        tool: meta.tool || "write",
        label: String(meta.label || meta.tool || "edit").replace(/\s+/g, " ").slice(0, 200),
        kind: meta.kind === "rollback" ? "rollback" : "edit",
        files,
        newDirs: pending.newDirs || [],
        skipped: pending.skipped || []
      };
      idx.seq = seq;
      idx.steps.push(step);

      let trashAdded = [];
      if (trashed.length) {
        const trash = this.readTrash(root);
        for (const t of trashed) {
          trash.seq += 1;
          const entry = {
            id: `tr_${trash.seq}_${crypto.randomBytes(3).toString("hex")}`,
            path: t.path,
            absPath: t.absPath,
            blob: t.blob,
            bytes: t.bytes,
            deletedAt: ts,
            deletedAtIso: new Date(ts).toISOString(),
            stepId: id,
            owner: step.owner,
            agentName: step.agentName,
            taskId: step.taskId,
            reason: meta.kind === "rollback" ? "rollback_created_file" : "tool_delete"
          };
          trash.items.push(entry);
          trashAdded.push(entry);
        }
        if (trash.items.length > MAX_TRASH) trash.items = trash.items.slice(-MAX_TRASH);
        this.writeTrash(root, trash);
      }

      this.pruneAndGc(root, idx);
      this.writeIndex(root, idx);
      return { changed: true, step, trashed: trashAdded };
    });
  }

  pruneAndGc(root, idx) {
    const cutoff = this.now() - MAX_AGE_MS;
    if (idx.steps.length > MAX_STEPS) {
      idx.steps = idx.steps.slice(-MAX_STEPS);
    }
    idx.steps = idx.steps.filter((s, i) => s.ts >= cutoff || i >= idx.steps.length - 20);
    const trash = this.readTrash(root);
    const needed = new Set();
    for (const t of trash.items) if (t.blob) needed.add(t.blob);
    for (const s of idx.steps) {
      for (const f of s.files || []) {
        if (f.before) needed.add(f.before);
        if (f.after) needed.add(f.after);
      }
    }
    const bDir = this.blobsDir(root);
    if (!fs.existsSync(bDir)) return;
    let total = 0;
    const diskBlobs = [];
    for (const name of fs.readdirSync(bDir)) {
      if (!/^[a-f0-9]{64}$/.test(name)) continue;
      const p = path.join(bDir, name);
      if (!needed.has(name)) {
        try { fs.unlinkSync(p); } catch {}
        continue;
      }
      try {
        const st = fs.statSync(p);
        total += st.size;
        diskBlobs.push({ name, p, size: st.size, mtimeMs: st.mtimeMs });
      } catch {}
    }
    if (total > MAX_TOTAL_BYTES) {
      while (total > MAX_TOTAL_BYTES && idx.steps.length > 10) {
        idx.steps.shift();
        const stillNeeded = new Set();
        for (const t of trash.items) if (t.blob) stillNeeded.add(t.blob);
        for (const s of idx.steps) {
          for (const f of s.files || []) {
            if (f.before) stillNeeded.add(f.before);
            if (f.after) stillNeeded.add(f.after);
          }
        }
        for (const b of diskBlobs) {
          if (!b.removed && !stillNeeded.has(b.name)) {
            try { fs.unlinkSync(b.p); total -= b.size; b.removed = true; } catch {}
          }
        }
      }
    }
  }

  selectSteps(allSteps, selector = {}) {
    const edits = allSteps.filter((s) => s.kind === "edit");
    if (selector.checkpoint) {
      const needle = String(selector.checkpoint).trim();
      const pos = edits.findIndex((s) => s.id === needle || s.id.startsWith(needle));
      if (pos < 0) return [];
      const target = edits[pos];
      if (selector.onlyStep !== false) return [target];
      const ids = dialogueIdentitySet(target.owner, target.dialogueKeys);
      return edits.slice(pos).filter((s) => !ids.size || stepMatchesDialogue(s, ids));
    }
    let list = edits;
    if (selector.taskId) {
      list = list.filter((s) => s.taskId === selector.taskId);
    }
    if (selector.mine) {
      const ids = dialogueIdentitySet(selector.owner, selector.dialogueKeys);
      list = list.filter((s) => stepMatchesDialogue(s, ids));
    }
    if (typeof selector.since === "number") {
      list = list.filter((s) => s.ts >= selector.since);
    }
    return list;
  }

  async list(root, opts = {}) {
    const idx = this.readIndex(root);
    let list = idx.steps;
    if (opts.taskId) list = list.filter((s) => s.taskId === opts.taskId);
    if (opts.mine) {
      const ids = dialogueIdentitySet(opts.owner, opts.dialogueKeys);
      list = list.filter((s) => stepMatchesDialogue(s, ids));
    }
    const limit = Math.max(1, Math.min(200, Number(opts.limit) || 50));
    return list.slice(-limit).reverse().map((s) => ({
      checkpoint: s.id,
      seq: s.seq,
      at: s.at,
      ts: s.ts,
      kind: s.kind,
      tool: s.tool,
      label: s.label,
      agent: s.agentName,
      task_id: s.taskId,
      files_changed: s.files.length,
      files: s.files.map((f) => ({
        path: f.path,
        action: f.created ? "added" : f.deleted ? "deleted" : "modified",
        ...(f.rolledBackBy ? { rolled_back_by: f.rolledBackBy } : {})
      }))
    }));
  }

  async summary(root, selector = {}) {
    const idx = this.readIndex(root);
    const chosen = this.selectSteps(idx.steps, selector).filter((s) => s.files.some((f) => !f.rolledBackBy));
    const perFile = new Map();
    for (const s of chosen) {
      for (const f of s.files) {
        if (f.rolledBackBy) continue;
        const cur = perFile.get(f.key);
        if (!cur) {
          perFile.set(f.key, { path: f.path, absPath: f.absPath, firstBefore: f.before, lastAfter: f.after, agents: new Set([s.agentName]), edits: 1 });
        } else {
          cur.lastAfter = f.after;
          cur.agents.add(s.agentName);
          cur.edits += 1;
        }
      }
    }
    const files = [];
    const patches = [];
    let totalPatchChars = 0;
    for (const item of perFile.values()) {
      if (item.firstBefore === item.lastAfter) continue;
      const beforeBuf = item.firstBefore ? this.readBlob(root, item.firstBefore) : null;
      const afterBuf = item.lastAfter ? this.readBlob(root, item.lastAfter) : null;
      const diff = makeCompactUnifiedDiff(item.path, beforeBuf, afterBuf);
      const status = item.firstBefore === null ? "added" : item.lastAfter === null ? "deleted" : "modified";
      files.push({
        path: item.path,
        status,
        edits: item.edits,
        by: [...item.agents],
        added_lines: diff.addedLines,
        removed_lines: diff.removedLines
      });
      if (diff.patch && totalPatchChars < MAX_DIFF_TOTAL_CHARS) {
        const slice = diff.patch.slice(0, MAX_DIFF_TOTAL_CHARS - totalPatchChars);
        patches.push(slice);
        totalPatchChars += slice.length;
      }
    }
    return {
      steps_count: chosen.length,
      files_count: files.length,
      files,
      diff: patches.join("\n\n")
    };
  }

  async trail(root, { taskId, days, tasksMeta } = {}) {
    const idx = this.readIndex(root);
    const cutoff = typeof days === "number" && days > 0 ? this.now() - days * 86400 * 1000 : 0;
    const filtered = idx.steps.filter((s) => (!cutoff || s.ts >= cutoff) && (!taskId || s.taskId === taskId));
    const entries = buildChangeTrail(filtered, tasksMeta);
    return {
      entries,
      markdown: formatTrailMarkdown(entries)
    };
  }

  /**
   * Conflict-checked rollback of selected step(s).
   * If any other dialogue or the user modified a target file after the selected step(s),
   * returns { ok: false, conflicts } and writes ZERO files unless force === true.
   */
  async rollback(root, selector = {}, meta = {}) {
    return this.serial(root, async () => {
      const idx = this.readIndex(root);
      const chosen = this.selectSteps(idx.steps, selector);
      if (!chosen.length) {
        throw Object.assign(new Error("没有匹配的检查点可回滚。"), { code: "NOTHING_TO_ROLLBACK" });
      }
      const chosenIds = new Set(chosen.map((s) => s.id));
      const callerIds = dialogueIdentitySet(meta.owner, meta.dialogueKeys);

      // Group active file records across chosen steps chronologically.
      const targets = new Map();
      for (const s of chosen) {
        if (Array.isArray(s.skipped) && s.skipped.length && !meta.force) {
          // Only conflict if a skipped path was actually requested; record warning otherwise.
        }
        for (const f of s.files) {
          if (f.rolledBackBy) continue;
          const cur = targets.get(f.key);
          if (!cur) {
            targets.set(f.key, {
              key: f.key,
              path: f.path,
              absPath: f.absPath || resolveTarget(f.path, root)?.abs,
              restoreSha: f.before,
              lastStep: s,
              lastAfterSha: f.after,
              refs: [{ step: s, file: f }]
            });
          } else {
            cur.lastStep = s;
            cur.lastAfterSha = f.after;
            cur.refs.push({ step: s, file: f });
          }
        }
      }
      if (!targets.size) {
        throw Object.assign(new Error("所选检查点的文件改动先前均已撤销，无需重复回滚。"), { code: "NOTHING_TO_ROLLBACK" });
      }

      const conflicts = [];
      for (const t of targets.values()) {
        if (!t.absPath) {
          conflicts.push({ path: t.path, reason: "invalid_path", detail: "无法解析目标路径" });
          continue;
        }
        if (t.restoreSha !== null && !this.readBlob(root, t.restoreSha)) {
          conflicts.push({ path: t.path, reason: "snapshot_missing", detail: "改前快照已过期清理或未保存，无法安全恢复" });
          continue;
        }
        // Check if any later un-rolled-back step outside `chosen` touched this file.
        const laterSteps = idx.steps.filter((s) => s.kind === "edit" && s.seq > t.lastStep.seq && !chosenIds.has(s.id));
        let laterTouch = null;
        for (const ls of laterSteps) {
          const hit = ls.files.find((lf) => lf.key === t.key && !lf.rolledBackBy);
          if (hit) laterTouch = { step: ls, file: hit };
        }
        if (laterTouch) {
          const bySame = callerIds.size && stepMatchesDialogue(laterTouch.step, callerIds);
          conflicts.push({
            path: t.path,
            reason: bySame ? "changed_between" : "touched_by_other",
            detail: bySame
              ? `本对话在后续步骤 ${laterTouch.step.id} 又修改了该文件（如需连带回滚请设 only_step=false）`
              : `其他对话「${laterTouch.step.agentName}」在步骤 ${laterTouch.step.id} 修改了该文件，已拒绝覆盖对方代码`,
            expected_version: versionTag(t.lastAfterSha),
            later_step: laterTouch.step.id
          });
          continue;
        }
        // Check current file on disk matches lastAfterSha.
        let diskSha = null;
        let notRegular = false;
        try {
          const st = fs.lstatSync(t.absPath);
          if (st.isSymbolicLink() || !st.isFile()) notRegular = true;
          else diskSha = sha256Hex(fs.readFileSync(t.absPath));
        } catch (e) {
          if (e.code !== "ENOENT") notRegular = true;
        }
        if (notRegular) {
          conflicts.push({ path: t.path, reason: "not_a_file", detail: "当前磁盘路径变为目录或符号链接，已拒绝覆盖" });
          continue;
        }
        if (diskSha !== t.lastAfterSha) {
          conflicts.push({
            path: t.path,
            reason: "modified_after",
            detail: "文件在该检查点之后又被外部编辑或用户修改过，已拒绝覆盖",
            expected_version: versionTag(t.lastAfterSha),
            current_version: versionTag(diskSha)
          });
        }
      }

      if (conflicts.length && !meta.force) {
        return { ok: false, conflicts, files_restored: 0 };
      }

      // All checks passed! Record a rollback safety step and move any newly-created files into Trash before removing.
      const rbSeq = idx.seq + 1;
      const now = this.now();
      const rbId = `cp_${rbSeq}_${crypto.randomBytes(3).toString("hex")}`;
      const rbFiles = [];
      const trash = this.readTrash(root);
      let trashChanged = false;

      for (const t of targets.values()) {
        let beforeBuf = null;
        let beforeSha = null;
        try {
          if (fs.existsSync(t.absPath) && fs.lstatSync(t.absPath).isFile()) {
            beforeBuf = fs.readFileSync(t.absPath);
            beforeSha = this.saveBlob(root, beforeBuf);
          }
        } catch {}

        if (t.restoreSha === null) {
          // File did not exist before the step -> put current bytes in Trash, then unlink!
          if (beforeSha !== null) {
            trash.seq += 1;
            trash.items.push({
              id: `tr_${trash.seq}_${crypto.randomBytes(3).toString("hex")}`,
              path: t.path,
              absPath: t.absPath,
              blob: beforeSha,
              bytes: beforeBuf.length,
              deletedAt: now,
              deletedAtIso: new Date(now).toISOString(),
              stepId: rbId,
              owner: meta.owner || null,
              agentName: meta.agentName || meta.owner || "AI",
              taskId: meta.taskId || null,
              reason: "rollback_created_file"
            });
            trashChanged = true;
            try { fs.unlinkSync(t.absPath); } catch {}
          }
        } else {
          const restoreBuf = this.readBlob(root, t.restoreSha);
          atomicWriteBytes(t.absPath, restoreBuf);
        }

        for (const ref of t.refs) {
          ref.file.rolledBackBy = rbId;
        }
        rbFiles.push({
          path: t.path,
          absPath: t.absPath,
          key: t.key,
          before: beforeSha,
          beforeVersion: versionTag(beforeSha),
          after: t.restoreSha,
          afterVersion: versionTag(t.restoreSha),
          created: beforeSha === null && t.restoreSha !== null,
          deleted: beforeSha !== null && t.restoreSha === null
        });
      }

      // Remove empty directories created by the rolled-back steps (deepest first).
      const candDirs = [...new Set(chosen.flatMap((s) => s.newDirs || []))].sort((a, b) => b.length - a.length);
      for (const d of candDirs) {
        try {
          if (fs.existsSync(d) && fs.readdirSync(d).length === 0) fs.rmdirSync(d);
        } catch {}
      }

      if (trashChanged) {
        if (trash.items.length > MAX_TRASH) trash.items = trash.items.slice(-MAX_TRASH);
        this.writeTrash(root, trash);
      }

      idx.seq = rbSeq;
      idx.steps.push({
        id: rbId,
        seq: rbSeq,
        ts: now,
        at: new Date(now).toISOString(),
        owner: meta.owner || null,
        dialogueKeys: Array.isArray(meta.dialogueKeys) ? meta.dialogueKeys.slice(0, 16) : [],
        agentName: meta.agentName || meta.owner || "AI",
        taskId: meta.taskId || null,
        tool: "rollback",
        label: `回滚 ${chosen.map((s) => s.id).slice(0, 3).join(", ")}${chosen.length > 3 ? ` 等 ${chosen.length} 步` : ""}`,
        kind: "rollback",
        rolledBackSteps: chosen.map((s) => s.id),
        files: rbFiles,
        newDirs: [],
        skipped: []
      });
      this.pruneAndGc(root, idx);
      this.writeIndex(root, idx);

      return {
        ok: true,
        rollback_checkpoint: rbId,
        rolled_back_steps: chosen.map((s) => s.id),
        files_restored: rbFiles.length,
        files: rbFiles.map((f) => ({
          path: f.path,
          action: f.deleted ? "removed_to_trash" : f.created ? "restored_deleted" : "reverted"
        }))
      };
    });
  }

  async trashList(root, { limit = 50 } = {}) {
    const trash = this.readTrash(root);
    const max = Math.max(1, Math.min(200, Number(limit) || 50));
    return trash.items.slice(-max).reverse().map((t) => ({
      trash_id: t.id,
      path: t.path,
      bytes: t.bytes,
      deleted_at: t.deletedAtIso,
      agent: t.agentName,
      task_id: t.taskId,
      step_id: t.stepId,
      reason: t.reason
    }));
  }

  async trashRestore(root, trashId, opts = {}) {
    const needle = String(trashId || "").trim();
    if (!needle) throw Object.assign(new Error("请提供要恢复的 trash_id。"), { code: "TRASH_ID_REQUIRED" });
    return this.serial(root, async () => {
      const trash = this.readTrash(root);
      const pos = trash.items.findIndex((t) => t.id === needle || t.id.startsWith(needle));
      if (pos < 0) throw Object.assign(new Error(`回收站中找不到 ${needle}。`), { code: "TRASH_NOT_FOUND" });
      const entry = trash.items[pos];
      const buf = this.readBlob(root, entry.blob);
      if (!buf) throw Object.assign(new Error(`回收站条目 ${entry.id} 的文件快照已缺失。`), { code: "TRASH_BLOB_MISSING" });
      const targetAbs = entry.absPath || resolveTarget(entry.path, root)?.abs;
      if (!targetAbs) throw Object.assign(new Error("无法解析恢复目标路径。"), { code: "TRASH_INVALID_PATH" });

      let existingSha = null;
      if (fs.existsSync(targetAbs)) {
        if (!opts.overwrite) {
          throw Object.assign(
            new Error(`目标位置 ${entry.path} 已存在文件；如需覆盖恢复请设 overwrite=true（原文件会先自动留快照）。`),
            { code: "TRASH_RESTORE_CONFLICT" }
          );
        }
        const curBuf = fs.readFileSync(targetAbs);
        existingSha = this.saveBlob(root, curBuf);
      }

      atomicWriteBytes(targetAbs, buf);
      trash.items.splice(pos, 1);
      this.writeTrash(root, trash);

      // Record this restoration in step index so it's also auditable and reversible.
      const idx = this.readIndex(root);
      idx.seq += 1;
      const now = this.now();
      const stepId = `cp_${idx.seq}_${crypto.randomBytes(3).toString("hex")}`;
      const key = CASE_INSENSITIVE_FS ? targetAbs.replace(/\\/g, "/").toLowerCase() : targetAbs.replace(/\\/g, "/");
      idx.steps.push({
        id: stepId,
        seq: idx.seq,
        ts: now,
        at: new Date(now).toISOString(),
        owner: opts.owner || null,
        dialogueKeys: Array.isArray(opts.dialogueKeys) ? opts.dialogueKeys.slice(0, 16) : [],
        agentName: opts.agentName || opts.owner || "AI",
        taskId: opts.taskId || null,
        tool: "trash_restore",
        label: `从回收站恢复 ${entry.path}`,
        kind: "edit",
        files: [{
          path: entry.path,
          absPath: targetAbs,
          key,
          before: existingSha,
          beforeVersion: versionTag(existingSha),
          after: entry.blob,
          afterVersion: versionTag(entry.blob),
          beforeBytes: 0,
          afterBytes: buf.length,
          created: existingSha === null,
          deleted: false
        }],
        newDirs: [],
        skipped: []
      });
      this.pruneAndGc(root, idx);
      this.writeIndex(root, idx);

      return {
        restored: true,
        trash_id: entry.id,
        path: entry.path,
        bytes: buf.length,
        checkpoint: stepId
      };
    });
  }

  async trashEmpty(root, { trashId } = {}) {
    return this.serial(root, async () => {
      const trash = this.readTrash(root);
      let removed = 0;
      if (trashId) {
        const needle = String(trashId).trim();
        const before = trash.items.length;
        trash.items = trash.items.filter((t) => t.id !== needle && !t.id.startsWith(needle));
        removed = before - trash.items.length;
      } else {
        removed = trash.items.length;
        trash.items = [];
      }
      this.writeTrash(root, trash);
      const idx = this.readIndex(root);
      this.pruneAndGc(root, idx);
      return { removed, remaining: trash.items.length };
    });
  }
}
