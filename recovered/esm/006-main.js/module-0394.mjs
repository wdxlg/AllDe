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

var OC_SKIP_TRANSIENT_DIRS = new Set([
  "gpucache", "code cache", "dawngraphitecache", "dawnwebgpucache",
  "crashpad", "cacheddata", "cachedprofilesdata", "blob_storage", "logs"
]);
var OC_SKIP_TRANSIENT_FILES = new Set(["code.lock", "lockfile", "singletonlock", "singletoncookie", "singletonsocket"]);

function ocGetOsRoots() {
  const osMod = require2("node:os");
  const home = osMod.homedir();
  if (process.platform === "win32") {
    return {
      roaming: process.env["APPDATA"] || path.join(home, "AppData", "Roaming"),
      local: process.env["LOCALAPPDATA"] || path.join(home, "AppData", "Local")
    };
  }
  if (process.platform === "darwin") {
    const sup = path.join(home, "Library", "Application Support");
    return { roaming: sup, local: sup };
  }
  return {
    roaming: process.env["XDG_CONFIG_HOME"] || path.join(home, ".config"),
    local: process.env["XDG_DATA_HOME"] || path.join(home, ".local", "share")
  };
}

function ocNormKey(p) {
  const r = path.resolve(String(p || ""));
  return process.platform === "win32" ? r.toLowerCase() : r;
}

function ocIsValidHubPath(p, appPath) {
  if (typeof p !== "string" || !p.trim()) return false;
  const trimmed = p.trim();
  if (!path.isAbsolute(trimmed)) return false;
  const resolved = path.resolve(trimmed);
  const parsed = path.parse(resolved);
  if (resolved === parsed.root) return false; // Never use bare drive root like E:\
  if (process.platform === "win32" && /^[A-Za-z]:\\/.test(resolved)) {
    if (!fs.existsSync(parsed.root)) return false;
  }
  if (appPath) {
    const appRes = ocNormKey(path.join(appPath, "resources"));
    const cand = ocNormKey(resolved);
    if (cand === appRes || cand.startsWith(appRes + path.sep)) return false;
  }
  return true;
}

function ocReadJsonSafe(file) {
  try {
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    const stripped = raw.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s || "").replace(/,(\s*[}\]])/g, "$1");
    return JSON.parse(stripped);
  } catch {
    return null;
  }
}

function ocWriteJsonAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

function ocUpdateSettingsStoragePath(hubRoot, displayPath) {
  const settingsFile = path.join(hubRoot, "user-data", "User", "settings.json");
  try {
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    let obj = ocReadJsonSafe(settingsFile);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) obj = {};
    if (obj["opencode.data.storagePath"] !== displayPath) {
      obj["opencode.data.storagePath"] = displayPath;
      ocWriteJsonAtomic(settingsFile, obj);
    }
  } catch {}
}

function ocCopyTreeFiltered(src, dst, isUserDataRoot = false) {
  if (!fs.existsSync(src)) return true;
  const st = fs.lstatSync(src);
  if (st.isSymbolicLink()) return true;
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    let allOk = true;
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      const low = entry.name.toLowerCase();
      if (isUserDataRoot && (OC_SKIP_TRANSIENT_DIRS.has(low) || OC_SKIP_TRANSIENT_FILES.has(low))) continue;
      if (OC_SKIP_TRANSIENT_FILES.has(low)) continue;
      const sp = path.join(src, entry.name);
      const dp = path.join(dst, entry.name);
      if (!ocCopyTreeFiltered(sp, dp, false)) allOk = false;
    }
    return allOk;
  }
  if (st.isFile()) {
    try {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      // Copy if missing or source is newer / different size
      if (fs.existsSync(dst)) {
        const dstSt = fs.statSync(dst);
        if (dstSt.size === st.size && dstSt.mtimeMs >= st.mtimeMs) return true;
      }
      fs.copyFileSync(src, dst);
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

function ocRemoveOldResidue(targetPath) {
  if (!targetPath || !fs.existsSync(targetPath)) return;
  const parsed = path.parse(path.resolve(targetPath));
  if (path.resolve(targetPath) === parsed.root) return;
  try {
    fs.rmSync(targetPath, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch {}
  if (fs.existsSync(targetPath)) {
    // Schedule detached background sweeper to clean any transiently held handles within 20s
    try {
      const cp = require2("node:child_process");
      const script = `const fs=require("fs");const p=${JSON.stringify(targetPath)};let n=0;const t=setInterval(()=>{n++;try{if(!fs.existsSync(p)){clearInterval(t);process.exit(0);}fs.rmSync(p,{recursive:true,force:true});if(!fs.existsSync(p)){clearInterval(t);process.exit(0);}}catch{}if(n>=12){clearInterval(t);process.exit(0);}},2000);`;
      const child = cp.spawn(process.execPath, ["-e", script], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        detached: true,
        stdio: "ignore",
        windowsHide: true
      });
      child.on("error", () => {});
      child.unref?.();
    } catch {}
  }
}

function ocMigrateSingleSource(srcInfo, targetHub, cleanOld) {
  const srcPath = path.resolve(String(srcInfo?.path || ""));
  if (!srcPath || !fs.existsSync(srcPath) || ocNormKey(srcPath) === ocNormKey(targetHub)) return;
  const kind = srcInfo.kind || "hub";
  if (kind === "hub") {
    // Full Hub-to-Hub move (e.g. changing storagePath in Settings!)
    const targetEmpty = !fs.existsSync(targetHub) || fs.readdirSync(targetHub).length === 0;
    if (cleanOld && targetEmpty) {
      try {
        fs.mkdirSync(path.dirname(targetHub), { recursive: true });
        fs.renameSync(srcPath, targetHub);
        return; // Instant O(1) same-drive move!
      } catch {}
    }
    fs.mkdirSync(targetHub, { recursive: true });
    for (const item of fs.readdirSync(srcPath)) {
      const low = item.toLowerCase();
      if (low === "tmp") continue;
      ocCopyTreeFiltered(path.join(srcPath, item), path.join(targetHub, item), low === "user-data");
    }
    if (cleanOld && fs.existsSync(path.join(targetHub, "user-data"))) {
      ocRemoveOldResidue(srcPath);
    }
    return;
  }
  if (kind === "portable") {
    fs.mkdirSync(targetHub, { recursive: true });
    for (const item of fs.readdirSync(srcPath)) {
      const low = item.toLowerCase();
      if (low === "tmp") continue;
      const sItem = path.join(srcPath, item);
      const dItem = path.join(targetHub, item);
      if (cleanOld && !fs.existsSync(dItem)) {
        try { fs.renameSync(sItem, dItem); continue; } catch {}
      }
      ocCopyTreeFiltered(sItem, dItem, low === "user-data");
    }
    if (cleanOld) ocRemoveOldResidue(srcPath);
    return;
  }
  if (kind === "sharedAutomation") {
    const dst = path.join(targetHub, "shared-automation");
    if (ocNormKey(srcPath) !== ocNormKey(dst)) {
      ocCopyTreeFiltered(srcPath, dst, false);
      if (cleanOld) ocRemoveOldResidue(srcPath);
    }
    return;
  }
  if (kind === "harkAsr") {
    const dst = path.join(targetHub, "hark-asr");
    if (ocNormKey(srcPath) !== ocNormKey(dst)) {
      ocCopyTreeFiltered(srcPath, dst, false);
      if (cleanOld) ocRemoveOldResidue(srcPath);
    }
    return;
  }
  if (kind === "roamingAppData") {
    const dst = path.join(targetHub, "user-data");
    if (ocNormKey(srcPath) !== ocNormKey(dst)) {
      for (const item of fs.readdirSync(srcPath)) {
        const low = item.toLowerCase();
        if (low === "data-location.json" || OC_SKIP_TRANSIENT_DIRS.has(low) || OC_SKIP_TRANSIENT_FILES.has(low)) continue;
        ocCopyTreeFiltered(path.join(srcPath, item), path.join(dst, item), false);
      }
    }
  }
}

function configurePortable(product3) {
  const appRoot = path.dirname(import.meta.dirname);
  function getApplicationPath() {
    if (process.env["VSCODE_DEV"]) return appRoot;
    if (process.platform === "darwin") return path.dirname(path.dirname(path.dirname(appRoot)));
    if (process.platform === "win32" && product3.win32VersionedUpdate) return path.dirname(path.dirname(path.dirname(appRoot)));
    return path.dirname(path.dirname(appRoot));
  }
  const application = getApplicationPath();
  const recoveryData = path.join(application, ".recovery-profile");
  const isolatedMarker = path.join(application, ".portable-isolated");
  const requested = process.env["VSCODE_PORTABLE"];

  // Explicit recovery or isolated portable mode
  if ((requested && ocNormKey(requested) === ocNormKey(recoveryData)) || process.argv.includes("--isolated") || fs.existsSync(isolatedMarker)) {
    const isoDir = requested && ocNormKey(requested) === ocNormKey(recoveryData) ? recoveryData : path.join(application, "data");
    fs.mkdirSync(path.join(isoDir, "tmp"), { recursive: true });
    process.env["VSCODE_PORTABLE"] = isoDir;
    process.env["OPENCODE_DATA_ROOT"] = isoDir;
    process.env["OPENCODE_AUTOMATION_HOME"] = path.join(isoDir, "shared-automation");
    process.env["OPENCODE_MULTICA_HOME"] = path.join(isoDir, "shared-automation", "multica");
    process.env["HARK_ASR_HOME"] = path.join(isoDir, "hark-asr");
    return { portableDataPath: isoDir, isPortable: true };
  }

  // Unified Cross-Version & Cross-Location Data Hub
  const { roaming, local } = ocGetOsRoots();
  const pointerDir = path.join(roaming, "OpenCode");
  const pointerFile = path.join(pointerDir, "data-location.json");
  const defaultHubRoot = path.join(local, "OpenCode", "Data");

  let pointer = ocReadJsonSafe(pointerFile) || {};
  let activeRoot = ocIsValidHubPath(pointer.dataRoot, application) ? path.resolve(pointer.dataRoot) : defaultHubRoot;
  let pointerDirty = !pointer.dataRoot || ocNormKey(pointer.dataRoot) !== ocNormKey(activeRoot);

  // Check if user directly edited "opencode.data.storagePath" inside current settings.json
  const curSettings = ocReadJsonSafe(path.join(activeRoot, "user-data", "User", "settings.json"));
  const rawCfgPath = curSettings && typeof curSettings["opencode.data.storagePath"] === "string" ? curSettings["opencode.data.storagePath"].trim() : null;
  if (rawCfgPath !== null && !pointer.pendingMigration) {
    const desiredRoot = rawCfgPath === "" ? defaultHubRoot : (ocIsValidHubPath(rawCfgPath, application) ? path.resolve(rawCfgPath) : activeRoot);
    if (ocNormKey(desiredRoot) !== ocNormKey(activeRoot)) {
      pointer.pendingMigration = { fromSources: [{ kind: "hub", path: activeRoot }], cleanOld: true };
      activeRoot = desiredRoot;
      pointerDirty = true;
    }
  }

  // First-time adoption if activeRoot has not been initialized yet and no explicit pendingMigration exists
  const hubInitialized = fs.existsSync(path.join(activeRoot, "user-data", "User"));
  if (!hubInitialized && !pointer.pendingMigration) {
    const autoSources = [];
    const localInstallData = path.join(application, "data");
    if (process.platform === "win32" && fs.existsSync("E:\\opencode\\data") && ocNormKey("E:\\opencode\\data") !== ocNormKey(localInstallData)) {
      autoSources.push({ kind: "portable", path: "E:\\opencode\\data" });
    }
    if (fs.existsSync(localInstallData)) {
      autoSources.push({ kind: "portable", path: localInstallData });
    }
    const legacySharedAuto = path.join(local, "OpenCode", "shared-automation");
    if (fs.existsSync(legacySharedAuto) && ocNormKey(legacySharedAuto) !== ocNormKey(path.join(activeRoot, "shared-automation"))) {
      autoSources.push({ kind: "sharedAutomation", path: legacySharedAuto });
    }
    const legacyAsr = path.join(local, "OpenCode", "hark-asr");
    if (fs.existsSync(legacyAsr) && ocNormKey(legacyAsr) !== ocNormKey(path.join(activeRoot, "hark-asr"))) {
      autoSources.push({ kind: "harkAsr", path: legacyAsr });
    }
    if (autoSources.length) {
      pointer.pendingMigration = { fromSources: autoSources, cleanOld: true };
      pointerDirty = true;
    }
  } else {
    // Even after hub is initialized, if an exported distribution copy carries first-run seed rules and hub has none yet, adopt seed
    const distData = path.join(application, "data");
    if (fs.existsSync(distData) && ocNormKey(distData) !== ocNormKey(activeRoot)) {
      const distSeed = path.join(distData, "seed", "rules-and-collaboration.v1.json");
      const hubRules = path.join(activeRoot, "shared-automation", "rules-and-collaboration.v1.json");
      if (fs.existsSync(distSeed) && !fs.existsSync(hubRules)) {
        ocCopyTreeFiltered(distSeed, hubRules, false);
      }
    }
  }

  // Execute any pending migration BEFORE Electron opens any locks!
  if (pointer.pendingMigration && Array.isArray(pointer.pendingMigration.fromSources)) {
    const cleanOld = pointer.pendingMigration.cleanOld !== false;
    for (const srcInfo of pointer.pendingMigration.fromSources) {
      try { ocMigrateSingleSource(srcInfo, activeRoot, cleanOld); } catch (err) { console.error("[OpenCode DataHub] migrate error:", err); }
    }
    delete pointer.pendingMigration;
    pointerDirty = true;
  }

  for (const sub of ["tmp", "user-data", "extensions", ".opencode", "skills", "shared-automation"]) {
    fs.mkdirSync(path.join(activeRoot, sub), { recursive: true });
  }
  ocUpdateSettingsStoragePath(activeRoot, activeRoot);

  // Lightweight cross-version config backup when app commit/version changes
  const curVer = String(product3?.commit || product3?.version || "dev").slice(0, 16);
  if (pointer.lastVersion && pointer.lastVersion !== curVer) {
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const bDir = path.join(activeRoot, "backups", stamp + "-" + pointer.lastVersion.slice(0, 8));
      for (const rel of [
        ["user-data", "User", "settings.json"],
        ["user-data", "User", "keybindings.json"],
        ["user-data", "User", "chatLanguageModels.json"],
        ["shared-automation", "rules-and-collaboration.v1.json"]
      ]) {
        const sf = path.join(activeRoot, ...rel);
        if (fs.existsSync(sf)) ocCopyTreeFiltered(sf, path.join(bDir, rel[rel.length - 1]), false);
      }
      const bRoot = path.join(activeRoot, "backups");
      if (fs.existsSync(bRoot)) {
        const oldB = fs.readdirSync(bRoot).sort();
        while (oldB.length > 5) ocRemoveOldResidue(path.join(bRoot, oldB.shift()));
      }
    } catch {}
  }
  if (pointer.lastVersion !== curVer) {
    pointer.lastVersion = curVer;
    pointerDirty = true;
  }

  if (pointerDirty) {
    try {
      ocWriteJsonAtomic(pointerFile, {
        dataRoot: activeRoot,
        defaultDataRoot: defaultHubRoot,
        lastVersion: curVer,
        updatedAt: new Date().toISOString()
      });
    } catch {}
  }

  const portableDataPath = activeRoot;
  const isPortable = !("target" in product3);
  const portableTempPath = path.join(portableDataPath, "tmp");
  if (isPortable) {
    process.env["VSCODE_PORTABLE"] = portableDataPath;
  } else {
    delete process.env["VSCODE_PORTABLE"];
  }
  process.env["OPENCODE_DATA_ROOT"] = portableDataPath;
  process.env["OPENCODE_DEFAULT_DATA_ROOT"] = defaultHubRoot;
  process.env["OPENCODE_DATA_POINTER_FILE"] = pointerFile;
  process.env["OPENCODE_AUTOMATION_HOME"] = path.join(portableDataPath, "shared-automation");
  process.env["OPENCODE_MULTICA_HOME"] = path.join(portableDataPath, "shared-automation", "multica");
  process.env["HARK_ASR_HOME"] = path.join(portableDataPath, "hark-asr");

  if (!process.env["OPENCODE_ORIG_TEMP_ENV"]) {
    const ocOrig = {};
    for (const k of ["TEMP", "TMP", "TMPDIR"]) ocOrig[k] = process.env[k] ?? null;
    process.env["OPENCODE_ORIG_TEMP_ENV"] = JSON.stringify(ocOrig);
  }
  process.env["OPENCODE_PORTABLE_TEMP"] = portableTempPath;

  return {
    portableDataPath,
    isPortable
  };
}
export { setupCurrentWorkingDirectory, enableASARSupport, configurePortable, path, fs, Buffer2, createRequire, require2, isWindows };
