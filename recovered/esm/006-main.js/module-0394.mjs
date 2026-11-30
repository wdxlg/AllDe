// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/main.js
// Original module marker: src/bootstrap-node.ts



// src/bootstrap-node.ts
import * as path from "node:path";

import * as fs from "node:fs";

import { Buffer as Buffer2 } from "node:buffer";

import { createRequire } from "node:module";

var require2 = createRequire(import.meta.url);

var isWindows = process.platform === "win32";

if (process.platform === "linux") {
  Buffer2.poolSize = 8 * 1024;
}

Error.stackTraceLimit = 100;

if (!process.env["VSCODE_HANDLES_SIGPIPE"]) {
  let didLogAboutSIGPIPE = false;
  process.on("SIGPIPE", () => {
    if (!didLogAboutSIGPIPE) {
      didLogAboutSIGPIPE = true;
      console.error(new Error(`Unexpected SIGPIPE`));
    }
  });
}

function setupCurrentWorkingDirectory() {
  try {
    if (typeof process.env["VSCODE_CWD"] !== "string") {
      process.env["VSCODE_CWD"] = process.cwd();
    }
    if (process.platform === "win32") {
      process.chdir(path.dirname(process.execPath));
    }
  } catch (err) {
    console.error(err);
  }
}

setupCurrentWorkingDirectory();

function enableASARSupport() {
  if (!process.env["ELECTRON_RUN_AS_NODE"] && !process.versions["electron"]) {
    return;
  }
  if (process.env["VSCODE_DEV"]) {
    return;
  }
  const normalizeDriveLetter2 = (p) => {
    if (isWindows && p.length >= 2 && p.charCodeAt(1) === 58) {
      const code2 = p.charCodeAt(0);
      if (code2 >= 65 && code2 <= 90 || code2 >= 97 && code2 <= 122) {
        return p[0].toLowerCase() + p.slice(1);
      }
    }
    return p;
  };
  const NODE_MODULES_PATH = normalizeDriveLetter2(path.join(import.meta.dirname, "../node_modules"));
  const Module = require2("node:module");
  const originalResolveLookupPaths = Module._resolveLookupPaths;
  Module._resolveLookupPaths = function(request, parent) {
    const paths = originalResolveLookupPaths(request, parent);
    if (Array.isArray(paths)) {
      for (let i = 0, len = paths.length; i < len; i++) {
        if (normalizeDriveLetter2(paths[i]) === NODE_MODULES_PATH) {
          paths.splice(i, 0, `${paths[i]}.asar`);
          break;
        }
      }
    }
    return paths;
  };
}

enableASARSupport();

const os = require2("node:os");
const cp = require2("node:child_process");
// OpenCode Data-Hub v3: 毫秒级首窗启动 + 独立后台子进程增量迁移 + 空临时会话桶过滤 + 安全残留清理
// 1. 指针文件固定在 %APPDATA%\OpenCode\data-location.json（跨版本、跨安装目录恒定可见）。
// 2. 默认数据中心在 C 盘：%LOCALAPPDATA%\OpenCode\Data（用户可在「设置 -> opencode.data.storagePath」随时更改）。
// 3. 主进程启动（configurePortable）严禁在首窗前同步递归遍历大目录：仅在 <50ms 内同步就位约 15 个核心小配置文件
//    （settings.json、keybindings.json、Local State、state.vscdb、rules-and-collaboration.v1.json、argv.json 等），
//    其余大体量目录（extensions、workspaceStorage、scratch-memory 等）及旧目录残留清理由分离后台 Node 子进程异步完成，
//    并自动跳过无实质记录（STATE rev<=1）的空白 scratch-memory/sessions 临时桶，彻底杜绝双击无窗口卡死。
const OC_MIGRATION_SKIP_NAMES = new Set([
  "cache", "cacheddata", "cachedconfigurations", "cachedextensions", "cachedprofilesdata",
  "code cache", "gpucache", "dawncache", "dawnwebgpucache", "dawngraphitecache",
  "shadercache", "blob_storage", "crashpad", "logs", "tmp", "temp",
  "service worker", "shared dictionary", "session storage", "webrtc_event_logs"
]);

function ocSamePath(a, b) {
  if (!a || !b) return false;
  const ra = path.resolve(a), rb = path.resolve(b);
  return process.platform === "win32" ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

function ocPointerFilePath() {
  if (process.platform === "win32") {
    const roaming = process.env["APPDATA"] || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(roaming, "OpenCode", "data-location.json");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "OpenCode", "data-location.json");
  }
  const xdgConfig = process.env["XDG_CONFIG_HOME"] || path.join(os.homedir(), ".config");
  return path.join(xdgConfig, "OpenCode", "data-location.json");
}

function ocDefaultDataRoot() {
  if (process.platform === "win32") {
    const local = process.env["LOCALAPPDATA"] || path.join(os.homedir(), "AppData", "Local");
    return path.join(local, "OpenCode", "Data");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "OpenCode", "Data");
  }
  const xdgData = process.env["XDG_DATA_HOME"] || path.join(os.homedir(), ".local", "share");
  return path.join(xdgData, "OpenCode", "Data");
}

function ocReadJsonSafe(file) {
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function ocStripJsonc(raw) {
  return String(raw || "")
    .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str || "")
    .replace(/,(\s*[}\]])/g, "$1");
}

function ocReadJsoncSafe(file) {
  try {
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, "utf8");
    try { return JSON.parse(raw); } catch {}
    return JSON.parse(ocStripJsonc(raw));
  } catch {
    return null;
  }
}

function ocWriteJsonAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp-" + process.pid + "-" + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\n", "utf8");
  try {
    fs.renameSync(tmp, file);
  } catch {
    fs.copyFileSync(tmp, file);
    try { fs.unlinkSync(tmp); } catch {}
  }
}

function ocMergeSettingsJson(srcFile, dstFile, targetHub, defaultRoot) {
  try {
    const srcObj = ocReadJsoncSafe(srcFile);
    if (!srcObj || typeof srcObj !== "object" || Array.isArray(srcObj)) {
      if (!fs.existsSync(dstFile)) {
        fs.mkdirSync(path.dirname(dstFile), { recursive: true });
        fs.copyFileSync(srcFile, dstFile);
      }
      return true;
    }
    const dstObj = ocReadJsoncSafe(dstFile);
    let merged;
    if (!dstObj || typeof dstObj !== "object" || Array.isArray(dstObj)) {
      merged = { ...srcObj };
    } else {
      let srcNewer = true;
      try {
        srcNewer = fs.statSync(srcFile).mtimeMs >= fs.statSync(dstFile).mtimeMs - 500;
      } catch {}
      merged = srcNewer ? { ...dstObj, ...srcObj } : { ...srcObj, ...dstObj };
    }
    if (ocSamePath(targetHub, defaultRoot)) {
      delete merged["opencode.data.storagePath"];
    } else {
      merged["opencode.data.storagePath"] = targetHub;
    }
    ocWriteJsonAtomic(dstFile, merged);
    return true;
  } catch {
    return false;
  }
}

function ocCopyFileIfNeeded(s, d, updateNewer = true) {
  try {
    if (!fs.existsSync(s)) return { copied: 0, failed: 0 };
    let shouldCopy = !fs.existsSync(d);
    if (!shouldCopy && updateNewer) {
      try {
        const ss = fs.statSync(s), ds = fs.statSync(d);
        if (ss.mtimeMs > ds.mtimeMs + 500) shouldCopy = true;
      } catch {}
    }
    if (!shouldCopy) return { copied: 0, failed: 0 };
    fs.mkdirSync(path.dirname(d), { recursive: true });
    fs.copyFileSync(s, d);
    if (s.toLowerCase().endsWith(".vscdb")) {
      for (const suf of ["-wal", "-shm"]) {
        if (fs.existsSync(s + suf)) {
          try { fs.copyFileSync(s + suf, d + suf); } catch {}
        } else if (fs.existsSync(d + suf)) {
          try { fs.unlinkSync(d + suf); } catch {}
        }
      }
    }
    return { copied: 1, failed: 0 };
  } catch {
    return { copied: 0, failed: 1 };
  }
}

function ocRewriteMovedHubPaths(targetHub, oldRoot, newRoot) {
  if (!oldRoot || !newRoot || ocSamePath(oldRoot, newRoot)) return;
  const extJson = path.join(targetHub, "extensions", "extensions.json");
  if (!fs.existsSync(extJson)) return;
  try {
    const raw = fs.readFileSync(extJson, "utf8");
    const oldWin = path.resolve(oldRoot);
    const newWin = path.resolve(newRoot);
    const oldFwd = oldWin.replace(/\\/g, "/");
    const newFwd = newWin.replace(/\\/g, "/");
    const escRe = (str) => str.replace(/[.*+?^$${}()|[\]\\]/g, "\\$&");
    let next = raw;
    next = next.replace(new RegExp(escRe(oldWin.replace(/\\/g, "\\\\")), "gi"), newWin.replace(/\\/g, "\\\\"));
    next = next.replace(new RegExp(escRe(oldFwd), "gi"), newFwd);
    const oldUriPart = encodeURIComponent(oldFwd.slice(0, 2)).toLowerCase() + oldFwd.slice(2);
    const newUriPart = encodeURIComponent(newFwd.slice(0, 2)).toLowerCase() + newFwd.slice(2);
    next = next.replace(new RegExp(escRe(oldUriPart), "gi"), newUriPart);
    if (next !== raw) fs.writeFileSync(extJson, next, "utf8");
  } catch {}
}

// Phase 1 (<50ms): 仅同步就位首窗启动必需的 ~15 个核心小文件，绝不递归扫描海量目录
function ocMigrateCriticalFastSync(sourceEntry, targetHub, defaultRoot) {
  const kind = typeof sourceEntry === "string" ? "hub" : (sourceEntry?.kind || "hub");
  const srcPath = typeof sourceEntry === "string" ? sourceEntry : sourceEntry?.path;
  if (!srcPath || !fs.existsSync(srcPath) || ocSamePath(srcPath, targetHub)) return;

  if (kind === "hub") {
    const sSettings = path.join(srcPath, "user-data", "User", "settings.json");
    if (fs.existsSync(sSettings)) {
      ocMergeSettingsJson(sSettings, path.join(targetHub, "user-data", "User", "settings.json"), targetHub, defaultRoot);
    }
    const fastPairs = [
      ["argv.json", "argv.json"],
      ["web-remote-tunnel.json", "web-remote-tunnel.json"],
      ["web-access.json", "web-access.json"],
      ["user-data/Local State", "user-data/Local State"],
      ["user-data/machineid", "user-data/machineid"],
      ["user-data/languagepacks.json", "user-data/languagepacks.json"],
      ["user-data/floatball/config.json", "user-data/floatball/config.json"],
      ["user-data/User/keybindings.json", "user-data/User/keybindings.json"],
      ["user-data/User/chatLanguageModels.json", "user-data/User/chatLanguageModels.json"],
      ["user-data/User/globalStorage/storage.json", "user-data/User/globalStorage/storage.json"],
      ["user-data/User/globalStorage/state.vscdb", "user-data/User/globalStorage/state.vscdb"],
      ["shared-data/sharedStorage/state.vscdb", "shared-data/sharedStorage/state.vscdb"],
      ["extensions/extensions.json", "extensions/extensions.json"],
      ["shared-automation/rules-and-collaboration.v1.json", "shared-automation/rules-and-collaboration.v1.json"],
      ["shared-automation/caller-rule-acks.v1.json", "shared-automation/caller-rule-acks.v1.json"]
    ];
    for (const [relS, relD] of fastPairs) {
      ocCopyFileIfNeeded(path.join(srcPath, ...relS.split("/")), path.join(targetHub, ...relD.split("/")), true);
    }
    // Sync emptyWindowChatSessions directory before first window opens so unified chat history is immediately complete
    const sChatDir = path.join(srcPath, "user-data", "User", "globalStorage", "emptyWindowChatSessions");
    const dChatDir = path.join(targetHub, "user-data", "User", "globalStorage", "emptyWindowChatSessions");
    if (fs.existsSync(sChatDir)) {
      try {
        fs.mkdirSync(dChatDir, { recursive: true });
        for (const ent of fs.readdirSync(sChatDir, { withFileTypes: true })) {
          if (ent.isFile()) ocCopyFileIfNeeded(path.join(sChatDir, ent.name), path.join(dChatDir, ent.name), true);
        }
      } catch {}
    }
    ocRewriteMovedHubPaths(targetHub, srcPath, targetHub);
    return;
  }

  if (kind === "appdata-roaming" || kind === "roamingAppData") {
    const sSettings = path.join(srcPath, "User", "settings.json");
    if (fs.existsSync(sSettings)) {
      ocMergeSettingsJson(sSettings, path.join(targetHub, "user-data", "User", "settings.json"), targetHub, defaultRoot);
    }
    const fastPairs = [
      ["Local State", "user-data/Local State"],
      ["floatball/config.json", "user-data/floatball/config.json"],
      ["User/keybindings.json", "user-data/User/keybindings.json"],
      ["User/globalStorage/storage.json", "user-data/User/globalStorage/storage.json"],
      ["User/globalStorage/state.vscdb", "user-data/User/globalStorage/state.vscdb"]
    ];
    for (const [relS, relD] of fastPairs) {
      ocCopyFileIfNeeded(path.join(srcPath, ...relS.split("/")), path.join(targetHub, ...relD.split("/")), true);
    }
    const sChatDir = path.join(srcPath, "User", "globalStorage", "emptyWindowChatSessions");
    const dChatDir = path.join(targetHub, "user-data", "User", "globalStorage", "emptyWindowChatSessions");
    if (fs.existsSync(sChatDir)) {
      try {
        fs.mkdirSync(dChatDir, { recursive: true });
        for (const ent of fs.readdirSync(sChatDir, { withFileTypes: true })) {
          if (ent.isFile()) ocCopyFileIfNeeded(path.join(sChatDir, ent.name), path.join(dChatDir, ent.name), true);
        }
      } catch {}
    }
    return;
  }

  if (kind === "shared-automation" || kind === "sharedAutomation") {
    for (const fn of ["rules-and-collaboration.v1.json", "caller-rule-acks.v1.json"]) {
      ocCopyFileIfNeeded(path.join(srcPath, fn), path.join(targetHub, "shared-automation", fn), true);
    }
  }
}

// Phase 2: 分离后台 Node 子进程异步完成剩余目录增量复制（跳过空 scratch-memory 桶）与旧目录残留删除
function ocBuildBackgroundWorkerScript() {
  return `"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const [pointerPath, activeRoot, defaultRoot] = process.argv.slice(2);
if (!pointerPath || !activeRoot) process.exit(0);

const workerStartMs = Date.now();
const lockFile = path.join(activeRoot, ".migration-worker.lock");
const logFile = path.join(activeRoot, "data-migration.log");

function log(msg) {
  try {
    fs.appendFileSync(logFile, new Date().toISOString() + " [pid=" + process.pid + "] " + msg + "\\n", "utf8");
  } catch {}
}

function samePath(a, b) {
  if (!a || !b) return false;
  const ra = path.resolve(a), rb = path.resolve(b);
  return process.platform === "win32" ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

function isProcessAlive(pid) {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e && e.code === "EPERM"; }
}

const SKIP_NAMES = new Set([
  "cache", "cacheddata", "cachedconfigurations", "cachedextensions", "cachedprofilesdata",
  "code cache", "gpucache", "dawncache", "dawnwebgpucache", "dawngraphitecache",
  "shadercache", "blob_storage", "crashpad", "logs", "tmp", "temp",
  "service worker", "shared dictionary", "session storage", "webrtc_event_logs"
]);

function isEmptyScratchSessionBucket(bucketDir) {
  let visited = 0;
  const stack = [bucketDir];
  while (stack.length) {
    if (++visited > 80) return false;
    const cur = stack.pop();
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { return false; }
    for (const ent of entries) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) {
        if (ent.name === "slots") {
          try { if (fs.readdirSync(full).length > 0) return false; } catch { return false; }
          continue;
        }
        if (ent.name === "archive") continue;
        stack.push(full);
      } else if (ent.isFile()) {
        if (ent.name === "STATE.json") {
          try {
            const st = JSON.parse(fs.readFileSync(full, "utf8"));
            if ((Number(st && st.revision) || 0) > 1) return false;
            if (Array.isArray(st && st.writes) && st.writes.length > 0) return false;
          } catch { return false; }
        } else if (ent.name === "task-checkpoint.json" || ent.name === "HANDOFF.auto.json") {
          return false;
        } else if (ent.name.endsWith(".jsonl")) {
          try { if (fs.statSync(full).size > 0) return false; } catch { return false; }
        } else if (ent.name === "PINNED.md" || ent.name === "NOTES.md" || ent.name === "DECISIONS.md" || ent.name === "REQUIREMENTS.md" || ent.name === "WORKLOG.md") {
          try {
            const md = fs.readFileSync(full, "utf8");
            if (md.startsWith("- [") || md.includes("\\n- [") || md.startsWith("## [") || md.includes("\\n## [")) return false;
          } catch { return false; }
        }
      }
    }
  }
  return true;
}

function readJsonSafe(f) {
  try { return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null; } catch { return null; }
}

function writeJsonAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp-" + process.pid + "-" + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\\n", "utf8");
  try { fs.renameSync(tmp, file); } catch {
    fs.copyFileSync(tmp, file);
    try { fs.unlinkSync(tmp); } catch {}
  }
}

function copyFileIfNeeded(s, d) {
  try {
    const baseLower = path.basename(s).toLowerCase();
    // Never overwrite live SQLite DBs already migrated in Phase 1 while Electron is actively writing to them
    if (baseLower.endsWith(".vscdb") || baseLower.endsWith(".vscdb-wal") || baseLower.endsWith(".vscdb-shm") || baseLower.endsWith(".vscdb.backup")) {
      if (fs.existsSync(d)) return { copied: 0, failed: 0 };
    }
    let shouldCopy = !fs.existsSync(d);
    if (!shouldCopy) {
      try {
        const ss = fs.statSync(s), ds = fs.statSync(d);
        // Never clobber a file modified by the live OpenCode session after worker launch
        if (ds.mtimeMs >= workerStartMs - 1000) return { copied: 0, failed: 0 };
        if (ss.mtimeMs > ds.mtimeMs + 500) shouldCopy = true;
      } catch {}
    }
    if (!shouldCopy) return { copied: 0, failed: 0 };
    fs.mkdirSync(path.dirname(d), { recursive: true });
    fs.copyFileSync(s, d);
    return { copied: 1, failed: 0 };
  } catch {
    return { copied: 0, failed: 1 };
  }
}

function copyTree(src, dst, isScratchSessionsParent = false) {
  if (!fs.existsSync(src)) return { copied: 0, failed: 0, skippedEmpty: 0 };
  let st;
  try { st = fs.lstatSync(src); } catch { return { copied: 0, failed: 1, skippedEmpty: 0 }; }
  if (st.isSymbolicLink()) return { copied: 0, failed: 0, skippedEmpty: 0 };
  if (st.isFile()) {
    if (path.basename(src).toLowerCase() === "settings.json" && path.basename(path.dirname(src)).toLowerCase() === "user") {
      return { copied: 0, failed: 0, skippedEmpty: 0 }; // already merged in fast-sync
    }
    const r = copyFileIfNeeded(src, dst);
    return { copied: r.copied, failed: r.failed, skippedEmpty: 0 };
  }
  if (!st.isDirectory()) return { copied: 0, failed: 0, skippedEmpty: 0 };
  try { fs.mkdirSync(dst, { recursive: true }); } catch { return { copied: 0, failed: 1, skippedEmpty: 0 }; }
  let entries;
  try { entries = fs.readdirSync(src, { withFileTypes: true }); } catch { return { copied: 0, failed: 1, skippedEmpty: 0 }; }
  let copied = 0, failed = 0, skippedEmpty = 0;
  for (const ent of entries) {
    const lower = ent.name.toLowerCase();
    if (SKIP_NAMES.has(lower)) continue;
    if (lower === "backups" || lower === ".portable-isolated" || lower === "lockfile" || lower === "parent.lock") continue;
    if (ent.isSymbolicLink()) continue;
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) {
      if (isScratchSessionsParent && isEmptyScratchSessionBucket(s)) {
        skippedEmpty++;
        continue;
      }
      const nextIsSessions = lower === "sessions" && path.basename(src).toLowerCase() === "scratch-memory";
      const sub = copyTree(s, d, nextIsSessions);
      copied += sub.copied;
      failed += sub.failed;
      skippedEmpty += sub.skippedEmpty;
    } else if (ent.isFile()) {
      if (lower === "settings.json" && path.basename(src).toLowerCase() === "user") continue;
      const r = copyFileIfNeeded(s, d);
      copied += r.copied;
      failed += r.failed;
    }
  }
  return { copied, failed, skippedEmpty };
}

function canSafelyRemoveResidue(dir, targetHub) {
  if (!dir || !fs.existsSync(dir)) return false;
  const resolved = path.resolve(dir);
  if (samePath(resolved, targetHub)) return false;
  if (path.parse(resolved).root === resolved) return false;
  const protectedDirs = [
    os.homedir(),
    process.env["APPDATA"],
    process.env["LOCALAPPDATA"],
    process.env["SystemRoot"],
    process.env["ProgramFiles"],
    process.env["ProgramFiles(x86)"],
    process.env["APPDATA"] ? path.join(process.env["APPDATA"], "OpenCode") : "",
    process.env["LOCALAPPDATA"] ? path.join(process.env["LOCALAPPDATA"], "OpenCode") : ""
  ].filter(Boolean);
  for (const p of protectedDirs) {
    if (samePath(resolved, p)) return false;
  }
  if (fs.existsSync(path.join(resolved, "OpenCode.exe")) || fs.existsSync(path.join(resolved, "resources", "app"))) {
    return false;
  }
  return true;
}

function removeOldResidue(dir, targetHub) {
  if (!dir || !fs.existsSync(dir)) return true;
  if (!canSafelyRemoveResidue(dir, targetHub)) return false;
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  return !fs.existsSync(dir);
}

setTimeout(() => {
  try {
    if (fs.existsSync(lockFile)) {
      const lk = readJsonSafe(lockFile);
      if (lk && lk.pid !== process.pid && isProcessAlive(lk.pid) && (Date.now() - Number(lk.startedAtMs || 0)) < 15 * 60 * 1000) {
        process.exit(0);
      }
    }
    writeJsonAtomic(lockFile, { pid: process.pid, startedAtMs: Date.now() });
  } catch {}

  try {
    const ptr = readJsonSafe(pointerPath);
    if (!ptr || !ptr.pendingMigration || !Array.isArray(ptr.pendingMigration.fromSources)) {
      process.exit(0);
    }
    const cleanOld = ptr.pendingMigration.cleanOld !== false;
    const retryCount = Number(ptr.pendingMigration.retryCount || 0);
    const remaining = [];
    log("background migration started: sources=" + ptr.pendingMigration.fromSources.length + " retry=" + retryCount);

    for (const src of ptr.pendingMigration.fromSources) {
      const kind = typeof src === "string" ? "hub" : (src && src.kind ? src.kind : "hub");
      const srcPath = typeof src === "string" ? src : (src && src.path ? src.path : "");
      if (!srcPath || !fs.existsSync(srcPath) || samePath(srcPath, activeRoot)) continue;

      let copied = 0, failed = 0, skippedEmpty = 0, fullyClean = true;
      if (kind === "hub") {
        for (const sub of ["user-data", "extensions", "shared-data", ".opencode", "skills", "shared-automation", "web-shim", "seed"]) {
          const s = path.join(srcPath, sub);
          if (fs.existsSync(s)) {
            const r = copyTree(s, path.join(activeRoot, sub), false);
            copied += r.copied; failed += r.failed; skippedEmpty += r.skippedEmpty;
          }
        }
        if (cleanOld) fullyClean = failed === 0 ? removeOldResidue(srcPath, activeRoot) : false;
      } else if (kind === "appdata-roaming" || kind === "roamingAppData") {
        for (const sub of ["User", "Local State", "DIPS", "SharedStorage", "Dictionaries", "Backups", "floatball"]) {
          const s = path.join(srcPath, sub);
          if (fs.existsSync(s)) {
            const r = copyTree(s, path.join(activeRoot, "user-data", sub), false);
            copied += r.copied; failed += r.failed;
          }
        }
      } else if (kind === "shared-automation" || kind === "sharedAutomation") {
        const r = copyTree(srcPath, path.join(activeRoot, "shared-automation"), false);
        copied += r.copied; failed += r.failed; skippedEmpty += r.skippedEmpty;
        if (cleanOld) fullyClean = failed === 0 ? removeOldResidue(srcPath, activeRoot) : false;
      } else if (kind === "hark-asr" || kind === "harkAsr") {
        const r = copyTree(srcPath, path.join(activeRoot, "hark-asr"), false);
        copied += r.copied; failed += r.failed;
        if (cleanOld) fullyClean = failed === 0 ? removeOldResidue(srcPath, activeRoot) : false;
      }
      log("source=" + srcPath + " kind=" + kind + " copied=" + copied + " skippedEmpty=" + skippedEmpty + " failed=" + failed + " clean=" + fullyClean);
      if ((failed > 0 || !fullyClean) && retryCount < 4) {
        remaining.push(src);
      }
    }

    const latestPtr = readJsonSafe(pointerPath) || ptr;
    if (samePath(latestPtr.dataRoot || activeRoot, activeRoot)) {
      const nextPtr = {
        ...latestPtr,
        version: 1,
        dataRoot: activeRoot,
        defaultDataRoot: defaultRoot,
        lastMigratedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      if (remaining.length > 0) {
        nextPtr.pendingMigration = {
          ...(latestPtr.pendingMigration || {}),
          fromSources: remaining,
          cleanOld,
          retryCount: retryCount + 1
        };
      } else {
        delete nextPtr.pendingMigration;
      }
      writeJsonAtomic(pointerPath, nextPtr);
    }
    log("background migration completed: remaining=" + remaining.length);
  } catch (err) {
    log("background migration error: " + (err && err.stack ? err.stack : String(err)));
  } finally {
    try { fs.unlinkSync(lockFile); } catch {}
    process.exit(0);
  }
}, 1800);
`;
}

function ocSpawnBackgroundMigration(pointerPath, activeRoot, defaultRoot) {
  try {
    const lockFile = path.join(activeRoot, ".migration-worker.lock");
    if (fs.existsSync(lockFile)) {
      const lk = ocReadJsonSafe(lockFile);
      if (lk && lk.pid && (Date.now() - Number(lk.startedAtMs || 0)) < 15 * 60 * 1000) {
        let alive = false;
        try { process.kill(lk.pid, 0); alive = true; } catch (e) { alive = Boolean(e && e.code === "EPERM"); }
        if (alive) return;
      }
    }
    const tmpDir = path.join(activeRoot, "tmp");
    fs.mkdirSync(tmpDir, { recursive: true });
    const workerFile = path.join(tmpDir, "oc-datahub-migrate-worker.cjs");
    fs.writeFileSync(workerFile, ocBuildBackgroundWorkerScript(), "utf8");
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
    const child = cp.spawn(process.execPath, [workerFile, pointerPath, activeRoot, defaultRoot], {
      env,
      detached: true,
      stdio: "ignore",
      windowsHide: true
    });
    child.on("error", () => {});
    child.unref?.();
  } catch {}
}

function ocEnsureStoragePathInSettings(hubRoot, defaultRoot) {
  const settingsFile = path.join(hubRoot, "user-data", "User", "settings.json");
  try {
    let parsed = ocReadJsoncSafe(settingsFile);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      if (fs.existsSync(settingsFile)) return;
      parsed = {};
    }
    const desired = ocSamePath(hubRoot, defaultRoot) ? undefined : hubRoot;
    const current = parsed["opencode.data.storagePath"];
    if (desired === undefined) {
      if (!("opencode.data.storagePath" in parsed)) return;
      delete parsed["opencode.data.storagePath"];
    } else {
      if (typeof current === "string" && current.trim() && ocSamePath(current.trim(), desired)) return;
      parsed["opencode.data.storagePath"] = desired;
    }
    ocWriteJsonAtomic(settingsFile, parsed);
  } catch {}
}

function ocRunVersionBackup(hubRoot, currentVersion) {
  if (!currentVersion) return;
  const markerFile = path.join(hubRoot, ".last-version.json");
  const prev = ocReadJsonSafe(markerFile);
  if (prev && prev.version === currentVersion) return;
  const userDir = path.join(hubRoot, "user-data", "User");
  const rulesFile = path.join(hubRoot, "shared-automation", "rules-and-collaboration.v1.json");
  if (prev && prev.version && (fs.existsSync(userDir) || fs.existsSync(rulesFile))) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const snapDir = path.join(hubRoot, "backups", `v${prev.version}_${stamp}`);
    try {
      fs.mkdirSync(snapDir, { recursive: true });
      for (const rel of [
        ["user-data", "User", "settings.json"],
        ["user-data", "User", "keybindings.json"],
        ["user-data", "Local State"],
        ["user-data", "floatball", "config.json"],
        ["shared-automation", "rules-and-collaboration.v1.json"],
        ["web-remote-tunnel.json"],
        ["web-access.json"]
      ]) {
        const s = path.join(hubRoot, ...rel);
        if (fs.existsSync(s)) {
          const d = path.join(snapDir, ...rel);
          fs.mkdirSync(path.dirname(d), { recursive: true });
          fs.copyFileSync(s, d);
        }
      }
      const backupsRoot = path.join(hubRoot, "backups");
      const snaps = fs.readdirSync(backupsRoot).sort();
      while (snaps.length > 5) {
        const oldest = snaps.shift();
        if (oldest) fs.rmSync(path.join(backupsRoot, oldest), { recursive: true, force: true });
      }
    } catch {}
  }
  try {
    ocWriteJsonAtomic(markerFile, { version: currentVersion, updatedAt: new Date().toISOString() });
  } catch {}
}

function ocCollectAutoMigrationSources(applicationPath, targetHub) {
  const sources = [];
  const add = (kind, p) => {
    if (!p || !fs.existsSync(p) || ocSamePath(p, targetHub)) return;
    if (!sources.some((x) => x.kind === kind && ocSamePath(x.path, p))) sources.push({ kind, path: p });
  };
  const localLegacyData = path.join(applicationPath, "data");
  if (fs.existsSync(localLegacyData)) add("hub", localLegacyData);
  if (process.platform === "win32") {
    for (const cand of ["E:\\opencode\\data", "D:\\opencode\\data", "C:\\opencode\\data"]) {
      if (fs.existsSync(cand)) add("hub", cand);
    }
    const roaming = process.env["APPDATA"] || path.join(os.homedir(), "AppData", "Roaming");
    const legacyRoaming = path.join(roaming, "OpenCode");
    if (fs.existsSync(path.join(legacyRoaming, "User"))) add("appdata-roaming", legacyRoaming);
    const local = process.env["LOCALAPPDATA"] || path.join(os.homedir(), "AppData", "Local");
    const legacySharedAuto = path.join(local, "OpenCode", "shared-automation");
    if (fs.existsSync(legacySharedAuto)) add("shared-automation", legacySharedAuto);
    const legacyAsr = path.join(local, "OpenCode", "hark-asr");
    if (fs.existsSync(legacyAsr)) add("hark-asr", legacyAsr);
  }
  return sources;
}

function ocResolveUnifiedDataHub(product3, applicationPath) {
  const argv = process.argv.slice(1);
  if (argv.includes("--recovery-profile") || (process.env["VSCODE_PORTABLE"] && ocSamePath(process.env["VSCODE_PORTABLE"], path.join(applicationPath, ".recovery-profile")))) {
    const rec = path.join(applicationPath, ".recovery-profile");
    fs.mkdirSync(path.join(rec, "tmp"), { recursive: true });
    return rec;
  }
  const isolatedMarker = path.join(applicationPath, ".portable-isolated");
  if (fs.existsSync(isolatedMarker) || argv.includes("--isolated") || process.env["OPENCODE_ISOLATED"] === "1") {
    const isoDir = path.join(applicationPath, "data");
    for (const sub of ["tmp", "user-data", "extensions", "shared-data", ".opencode", "skills", "shared-automation", "web-shim"]) {
      fs.mkdirSync(path.join(isoDir, sub), { recursive: true });
    }
    process.env["OPENCODE_DATA_ROOT"] = isoDir;
    process.env["OPENCODE_AUTOMATION_HOME"] = path.join(isoDir, "shared-automation");
    process.env["OPENCODE_MULTICA_HOME"] = path.join(isoDir, "shared-automation", "multica");
    process.env["HARK_ASR_HOME"] = path.join(isoDir, "hark-asr");
    return isoDir;
  }

  const pointerPath = ocPointerFilePath();
  const defaultRoot = ocDefaultDataRoot();
  let pointer = ocReadJsonSafe(pointerPath);
  const envOverride = process.env["OPENCODE_DATA_ROOT"]?.trim();
  let activeRoot = envOverride || (pointer && typeof pointer.dataRoot === "string" && pointer.dataRoot.trim() ? path.resolve(pointer.dataRoot.trim()) : defaultRoot);

  try {
    fs.mkdirSync(activeRoot, { recursive: true });
  } catch {
    activeRoot = defaultRoot;
    fs.mkdirSync(activeRoot, { recursive: true });
  }

  for (const name of ["tmp", "user-data", "extensions", "shared-data", ".opencode", "skills", "shared-automation", "web-shim"]) {
    fs.mkdirSync(path.join(activeRoot, name), { recursive: true });
  }

  if (pointer && pointer.pendingMigration && Array.isArray(pointer.pendingMigration.fromSources)) {
    const validSources = pointer.pendingMigration.fromSources.filter((src) => {
      const p = typeof src === "string" ? src : src?.path;
      return Boolean(p && fs.existsSync(p) && !ocSamePath(p, activeRoot));
    });
    for (const src of validSources) {
      ocMigrateCriticalFastSync(src, activeRoot, defaultRoot);
    }
    if (validSources.length === 0) {
      const cleanPtr = { ...pointer, version: 1, dataRoot: activeRoot, defaultDataRoot: defaultRoot, updatedAt: new Date().toISOString() };
      delete cleanPtr.pendingMigration;
      pointer = cleanPtr;
      try { ocWriteJsonAtomic(pointerPath, pointer); } catch {}
    } else {
      ocSpawnBackgroundMigration(pointerPath, activeRoot, defaultRoot);
    }
  } else if (!pointer || !pointer.dataRoot) {
    const hubHasUserData = fs.existsSync(path.join(activeRoot, "user-data", "User", "settings.json")) || fs.existsSync(path.join(activeRoot, "user-data", "User", "globalStorage"));
    if (!hubHasUserData) {
      const autoSources = ocCollectAutoMigrationSources(applicationPath, activeRoot);
      for (const src of autoSources) {
        ocMigrateCriticalFastSync(src, activeRoot, defaultRoot);
      }
      pointer = {
        version: 1,
        dataRoot: activeRoot,
        defaultDataRoot: defaultRoot,
        updatedAt: new Date().toISOString(),
        ...(autoSources.length ? { pendingMigration: { fromSources: autoSources, cleanOld: true, retryCount: 0, requestedAt: new Date().toISOString() } } : {})
      };
      try { ocWriteJsonAtomic(pointerPath, pointer); } catch {}
      if (autoSources.length > 0) {
        ocSpawnBackgroundMigration(pointerPath, activeRoot, defaultRoot);
      }
    } else {
      pointer = {
        version: 1,
        dataRoot: activeRoot,
        defaultDataRoot: defaultRoot,
        updatedAt: new Date().toISOString()
      };
      try { ocWriteJsonAtomic(pointerPath, pointer); } catch {}
    }
  } else {
    const distData = path.join(applicationPath, "data");
    if (fs.existsSync(distData) && !ocSamePath(distData, activeRoot)) {
      const distSeed = path.join(distData, "seed", "rules-and-collaboration.v1.json");
      const hubRules = path.join(activeRoot, "shared-automation", "rules-and-collaboration.v1.json");
      if (fs.existsSync(distSeed) && !fs.existsSync(hubRules)) {
        try {
          fs.mkdirSync(path.dirname(hubRules), { recursive: true });
          fs.copyFileSync(distSeed, hubRules);
        } catch {}
      }
    }
  }

  ocEnsureStoragePathInSettings(activeRoot, defaultRoot);
  ocRunVersionBackup(activeRoot, product3?.opencodeDistributionVersion || product3?.version || "");

  process.env["OPENCODE_DATA_ROOT"] = activeRoot;
  process.env["OPENCODE_DEFAULT_DATA_ROOT"] = defaultRoot;
  process.env["OPENCODE_DATA_POINTER_FILE"] = pointerPath;
  if (!process.env["OPENCODE_AUTOMATION_HOME"]) {
    process.env["OPENCODE_AUTOMATION_HOME"] = path.join(activeRoot, "shared-automation");
  }
  if (!process.env["OPENCODE_MULTICA_HOME"]) {
    process.env["OPENCODE_MULTICA_HOME"] = path.join(activeRoot, "shared-automation", "multica");
  }
  if (!process.env["HARK_ASR_HOME"]) {
    const hubAsr = path.join(activeRoot, "hark-asr");
    const legacyLocal = process.platform === "win32" ? path.join(process.env["LOCALAPPDATA"] || path.join(os.homedir(), "AppData", "Local"), "OpenCode", "hark-asr") : "";
    process.env["HARK_ASR_HOME"] = (!fs.existsSync(hubAsr) && legacyLocal && fs.existsSync(legacyLocal)) ? legacyLocal : hubAsr;
  }

  return activeRoot;
}

function configurePortable(product3) {
  const appRoot = path.dirname(import.meta.dirname);
  function getApplicationPath() {
    if (process.env["VSCODE_DEV"]) {
      return appRoot;
    }
    if (process.platform === "darwin") {
      return path.dirname(path.dirname(path.dirname(appRoot)));
    }
    if (process.platform === "win32" && product3.win32VersionedUpdate) {
      return path.dirname(path.dirname(path.dirname(appRoot)));
    }
    return path.dirname(path.dirname(appRoot));
  }
  const portableDataPath = ocResolveUnifiedDataHub(product3, getApplicationPath());
  const isPortable = fs.existsSync(portableDataPath);
  const portableTempPath = path.join(portableDataPath, "tmp");
  const isTempPortable = isPortable && fs.existsSync(portableTempPath);
  if (isPortable) {
    process.env["VSCODE_PORTABLE"] = portableDataPath;
  } else {
    delete process.env["VSCODE_PORTABLE"];
  }
  // OpenCode p35: data\tmp 只给 OpenCode 自己的进程用。改写前把用户原来的 TEMP/TMP/TMPDIR 记到 OPENCODE_ORIG_TEMP_ENV
  if (isTempPortable) {
    if (!process.env["OPENCODE_ORIG_TEMP_ENV"]) {
      const ocOrig = {};
      for (const k of ["TEMP", "TMP", "TMPDIR"]) ocOrig[k] = process.env[k] ?? null;
      process.env["OPENCODE_ORIG_TEMP_ENV"] = JSON.stringify(ocOrig);
    }
    process.env["OPENCODE_PORTABLE_TEMP"] = portableTempPath;
  }
  return {
    portableDataPath,
    isPortable
  };
}
export { setupCurrentWorkingDirectory, enableASARSupport, configurePortable, path, fs, Buffer2, createRequire, require2, isWindows };
