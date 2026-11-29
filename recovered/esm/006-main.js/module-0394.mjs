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
// OpenCode Data-Hub v2: 程序与数据彻底解耦 — 全局统一数据中心 + 安全增量迁移 + 旧位置残留彻底清理 + 跨版本轻量备份
// 1. 指针文件固定在 %APPDATA%\OpenCode\data-location.json（跨版本、跨安装目录恒定可见）。
// 2. 默认数据中心在 C 盘：%LOCALAPPDATA%\OpenCode\Data（用户可在「设置 -> opencode.data.storagePath」随时改到任意盘文件夹）。
// 3. 当用户在设置中更改路径时，下次启动（或立即重启）在加载 userData / SecretStorage / 扩展前完成全量/增量迁移，校验无失败后删除旧目录残留。
// 4. 除非显式放了 .portable-isolated 标记文件或传了 --isolated / OPENCODE_ISOLATED=1，否则绝不再因软件目录旁存在旧 data/ 而意外隔离丢失历史数据。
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

function ocSleepBrief(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch {}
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
        if (!fs.existsSync(s + suf) && fs.existsSync(d + suf)) {
          try { fs.unlinkSync(d + suf); } catch {}
        }
      }
    }
    return { copied: 1, failed: 0 };
  } catch {
    return { copied: 0, failed: 1 };
  }
}

function ocCopyTreeFiltered(src, dst, opts = {}) {
  if (!fs.existsSync(src)) return { copied: 0, failed: 0 };
  let st;
  try { st = fs.lstatSync(src); } catch { return { copied: 0, failed: 1 }; }
  if (st.isSymbolicLink()) return { copied: 0, failed: 0 };
  if (st.isFile()) {
    if (opts.mergeSettings && path.basename(src).toLowerCase() === "settings.json" && path.basename(path.dirname(src)).toLowerCase() === "user") {
      const ok = ocMergeSettingsJson(src, dst, opts.targetHub, opts.defaultRoot);
      return ok ? { copied: 1, failed: 0 } : { copied: 0, failed: 1 };
    }
    return ocCopyFileIfNeeded(src, dst, opts.updateNewer !== false);
  }
  if (!st.isDirectory()) return { copied: 0, failed: 0 };
  try { fs.mkdirSync(dst, { recursive: true }); } catch { return { copied: 0, failed: 1 }; }
  let entries;
  try { entries = fs.readdirSync(src, { withFileTypes: true }); } catch { return { copied: 0, failed: 1 }; }
  let copied = 0, failed = 0;
  for (const ent of entries) {
    const lower = ent.name.toLowerCase();
    if (OC_MIGRATION_SKIP_NAMES.has(lower)) continue;
    if (lower === "backups" || lower === ".portable-isolated" || lower === "lockfile" || lower === "parent.lock") continue;
    if (ent.isSymbolicLink()) continue;
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) {
      const sub = ocCopyTreeFiltered(s, d, opts);
      copied += sub.copied;
      failed += sub.failed;
    } else if (ent.isFile()) {
      if (opts.mergeSettings && lower === "settings.json" && path.basename(src).toLowerCase() === "user") {
        if (ocMergeSettingsJson(s, d, opts.targetHub, opts.defaultRoot)) copied += 1;
        else failed += 1;
      } else {
        const r = ocCopyFileIfNeeded(s, d, opts.updateNewer !== false);
        copied += r.copied;
        failed += r.failed;
      }
    }
  }
  return { copied, failed };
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

function ocCanSafelyRemoveResidue(dir, targetHub) {
  if (!dir || !fs.existsSync(dir)) return false;
  const resolved = path.resolve(dir);
  if (ocSamePath(resolved, targetHub)) return false;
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
    if (ocSamePath(resolved, p)) return false;
  }
  // Never delete an OpenCode program installation folder
  if (fs.existsSync(path.join(resolved, "OpenCode.exe")) || fs.existsSync(path.join(resolved, "resources", "app"))) {
    return false;
  }
  return true;
}

function ocRemoveOldResidue(dir, targetHub) {
  if (!dir || !fs.existsSync(dir)) return true;
  if (!ocCanSafelyRemoveResidue(dir, targetHub)) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
    if (!fs.existsSync(dir)) return true;
    if (attempt === 0) ocSleepBrief(150);
  }
  return !fs.existsSync(dir);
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
  } catch {
    // keep user's settings.json untouched if custom syntax cannot be safely rewritten
  }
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

function ocMigrateSingleSource(sourceEntry, targetHub, cleanOld, defaultRoot) {
  const kind = typeof sourceEntry === "string" ? "hub" : (sourceEntry?.kind || "hub");
  const srcPath = typeof sourceEntry === "string" ? sourceEntry : sourceEntry?.path;
  if (!srcPath || !fs.existsSync(srcPath) || ocSamePath(srcPath, targetHub)) {
    return { migrated: false, fullyClean: true, failed: 0 };
  }
  let copied = 0, failed = 0;
  const opts = { mergeSettings: true, targetHub, defaultRoot, updateNewer: true };
  if (kind === "hub") {
    for (const sub of ["user-data", "extensions", "shared-data", ".opencode", "skills", "shared-automation", "web-shim", "seed"]) {
      const s = path.join(srcPath, sub);
      if (fs.existsSync(s)) {
        const r = ocCopyTreeFiltered(s, path.join(targetHub, sub), opts);
        copied += r.copied;
        failed += r.failed;
      }
    }
    let rootEntries = [];
    try { rootEntries = fs.readdirSync(srcPath); } catch {}
    for (const file of rootEntries) {
      if (file === "argv.json" || file === "web-remote-tunnel.json" || file === "web-access.json" || /^web-access\..+\.json$/i.test(file)) {
        const s = path.join(srcPath, file);
        const d = path.join(targetHub, file);
        const r = ocCopyFileIfNeeded(s, d, true);
        copied += r.copied;
        failed += r.failed;
      }
    }
    ocRewriteMovedHubPaths(targetHub, srcPath, targetHub);
    let fullyClean = true;
    if (cleanOld) {
      if (failed === 0) {
        fullyClean = ocRemoveOldResidue(srcPath, targetHub);
      } else {
        fullyClean = false;
      }
    }
    return { migrated: copied > 0, fullyClean, failed };
  }
  if (kind === "appdata-roaming" || kind === "roamingAppData") {
    for (const sub of ["User", "Local State", "DIPS", "SharedStorage", "Dictionaries", "Backups", "floatball"]) {
      const s = path.join(srcPath, sub);
      if (fs.existsSync(s)) {
        const r = ocCopyTreeFiltered(s, path.join(targetHub, "user-data", sub), opts);
        copied += r.copied;
        failed += r.failed;
      }
    }
    return { migrated: copied > 0, fullyClean: true, failed };
  }
  if (kind === "shared-automation" || kind === "sharedAutomation") {
    const dst = path.join(targetHub, "shared-automation");
    const r = ocCopyTreeFiltered(srcPath, dst, opts);
    copied += r.copied;
    failed += r.failed;
    let fullyClean = true;
    if (cleanOld) {
      if (failed === 0) {
        fullyClean = ocRemoveOldResidue(srcPath, targetHub);
      } else {
        fullyClean = false;
      }
    }
    return { migrated: copied > 0, fullyClean, failed };
  }
  if (kind === "hark-asr" || kind === "harkAsr") {
    const dst = path.join(targetHub, "hark-asr");
    const r = ocCopyTreeFiltered(srcPath, dst, opts);
    copied += r.copied;
    failed += r.failed;
    let fullyClean = true;
    if (cleanOld) {
      if (failed === 0) {
        fullyClean = ocRemoveOldResidue(srcPath, targetHub);
      } else {
        fullyClean = false;
      }
    }
    return { migrated: copied > 0, fullyClean, failed };
  }
  return { migrated: false, fullyClean: true, failed: 0 };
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

  if (pointer && pointer.pendingMigration && Array.isArray(pointer.pendingMigration.fromSources)) {
    const cleanOld = pointer.pendingMigration.cleanOld !== false;
    const retryCount = Number(pointer.pendingMigration.retryCount || 0);
    const remainingSources = [];
    for (const src of pointer.pendingMigration.fromSources) {
      const res = ocMigrateSingleSource(src, activeRoot, cleanOld, defaultRoot);
      if ((res.failed > 0 || !res.fullyClean) && retryCount < 6) {
        remainingSources.push(src);
      }
    }
    const nextPointer = {
      ...pointer,
      version: 1,
      dataRoot: activeRoot,
      defaultDataRoot: defaultRoot,
      lastMigratedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    if (remainingSources.length > 0) {
      nextPointer.pendingMigration = {
        ...pointer.pendingMigration,
        fromSources: remainingSources,
        cleanOld,
        retryCount: retryCount + 1
      };
    } else {
      delete nextPointer.pendingMigration;
    }
    pointer = nextPointer;
    try { ocWriteJsonAtomic(pointerPath, pointer); } catch {}
  } else if (!pointer || !pointer.dataRoot) {
    const hubHasUserData = fs.existsSync(path.join(activeRoot, "user-data", "User", "settings.json")) || fs.existsSync(path.join(activeRoot, "user-data", "User", "globalStorage"));
    if (!hubHasUserData) {
      const autoSources = ocCollectAutoMigrationSources(applicationPath, activeRoot);
      const remainingSources = [];
      for (const src of autoSources) {
        const shouldCleanOld = src.kind === "hub" || src.kind === "shared-automation" || src.kind === "hark-asr";
        const res = ocMigrateSingleSource(src, activeRoot, shouldCleanOld, defaultRoot);
        if (res.failed > 0 || !res.fullyClean) remainingSources.push(src);
      }
      pointer = {
        version: 1,
        dataRoot: activeRoot,
        defaultDataRoot: defaultRoot,
        updatedAt: new Date().toISOString(),
        ...(remainingSources.length ? { pendingMigration: { fromSources: remainingSources, cleanOld: true, retryCount: 1 } } : {})
      };
    } else {
      pointer = {
        version: 1,
        dataRoot: activeRoot,
        defaultDataRoot: defaultRoot,
        updatedAt: new Date().toISOString()
      };
    }
    try { ocWriteJsonAtomic(pointerPath, pointer); } catch {}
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

  for (const name of ["tmp", "user-data", "extensions", "shared-data", ".opencode", "skills", "shared-automation", "web-shim"]) {
    const owned = path.join(activeRoot, name);
    fs.mkdirSync(owned, { recursive: true });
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
