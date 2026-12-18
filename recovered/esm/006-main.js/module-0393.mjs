// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/main.js
// Original module marker: src/main.ts
import { __require, __toESM } from "./module-0000.mjs";
import { require_minimist } from "./module-0002.mjs";
import { init_jsonc, parse } from "./module-0003.mjs";
import { getUserDataPath, init_userDataPath } from "./module-0004.mjs";
import { init_performance, mark } from "./module-0001.mjs";
import { addUNCHostToAllowlist, getUNCHost, init_unc } from "./module-0037.mjs";
import { configurePortable } from "./module-0394.mjs";
import { product } from "./module-0396.mjs";
import { resolveNLSConfiguration } from "./module-0397.mjs";
import { bootstrapESM } from "./module-0395.mjs";
import { init_main, main_exports } from "./module-0392.mjs";


// src/main.ts
import * as path3 from "node:path";

import * as fs14 from "original-fs";

import * as os5 from "node:os";

import { performance as performance2 } from "node:perf_hooks";
import { createHash as createHashOc } from "node:crypto";
import * as cpOcMain from "node:child_process";


// src/main.ts
var import_minimist2 = __toESM(require_minimist(), 1);

import { app as app15, protocol as protocol3, crashReporter, Menu as Menu5, contentTracing as contentTracing2 } from "electron";

init_jsonc();

init_userDataPath();

init_performance();


// src/main.ts
init_unc();

mark("code/didStartMain");

mark("code/willLoadMainBundle", {
  // When built, the main bundle is a single JS file with all
  // dependencies inlined. As such, we mark `willLoadMainBundle`
  // as the start of the main bundle loading process.
  startTime: Math.floor(performance2.timeOrigin)
});

mark("code/didLoadMainBundle");

var portable = configurePortable(product);

var args = parseCLIArgs();

var argvConfig = configureCommandlineSwitchesSync(args);

if (args["sandbox"] && !args["disable-chromium-sandbox"] && !argvConfig["disable-chromium-sandbox"]) {
  app15.enableSandbox();
} else if (app15.commandLine.hasSwitch("no-sandbox") && !app15.commandLine.hasSwitch("disable-gpu-sandbox")) {
  app15.commandLine.appendSwitch("disable-gpu-sandbox");
} else {
  app15.commandLine.appendSwitch("no-sandbox");
  app15.commandLine.appendSwitch("disable-gpu-sandbox");
}


// AllDe Multi-Version Shared Data-Hub Runtime:
// 不同目录/版本的 AllDe.exe 同时启动时无需弹窗、不转发回旧进程、也不隔离 ALLDE_DATA_ROOT：
// - 若主 user-data 未被占用，或占用者就是本目录 AllDe.exe：直接使用主 user-data（同目录二次启动走原实例唤起）；
// - 若主 user-data 已被另一目录 AllDe.exe 占用：当前进程在首窗前自动挂载 <DataHub>/.runtime-profiles/<exeHash>/user-data
//   仅隔离 Chromium 独占缓存/句柄锁，同时保持 ALLDE_DATA_ROOT / VSCODE_PORTABLE 指向同一数据中心并实时双向镜像配置与状态。
var ocCanonicalUserDataDir = "";
var ocStopUserDataMirror = null;

function ocNormPathKey(p) {
  if (!p) return "";
  const r = path3.resolve(String(p));
  return process.platform === "win32" ? r.toLowerCase() : r;
}

function ocSameResolvedPath(a, b) {
  const ka = ocNormPathKey(a), kb = ocNormPathKey(b);
  return Boolean(ka && kb && ka === kb);
}

function ocComputeExeRuntimeId(execPath) {
  return createHashOc("sha256").update("allde-runtime-v1::" + ocNormPathKey(execPath)).digest("hex").slice(0, 12);
}

function ocIsPidAliveFast(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  if (n === process.pid) return true;
  if (process.platform === "win32") {
    try {
      const out = cpOcMain.execFileSync(
        "C:\\Windows\\System32\\tasklist.exe",
        ["/FI", "PID eq " + n, "/FO", "CSV", "/NH"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 2500, windowsHide: true }
      );
      return out.includes('"' + n + '"');
    } catch {
      return false;
    }
  }
  try {
    cpOcMain.execFileSync("kill", ["-0", String(n)], { stdio: "ignore", timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

function ocInspectUserDataOwner(udDir) {
  try {
    const lockFile = path3.join(udDir, "code.lock");
    if (!fs14.existsSync(lockFile)) return { alive: false, pid: 0, execPath: "" };
    const rawPid = Number(String(fs14.readFileSync(lockFile, "utf8") || "").trim());
    if (!Number.isInteger(rawPid) || rawPid <= 0 || rawPid === process.pid) return { alive: false, pid: 0, execPath: "" };
    if (!ocIsPidAliveFast(rawPid)) return { alive: false, pid: rawPid, execPath: "" };
    const ownerFile = path3.join(udDir, ".oc-owner.json");
    try {
      if (fs14.existsSync(ownerFile)) {
        const meta = JSON.parse(fs14.readFileSync(ownerFile, "utf8"));
        if (meta && Number(meta.pid) === rawPid && typeof meta.execPath === "string" && meta.execPath.trim()) {
          return { alive: true, pid: rawPid, execPath: meta.execPath.trim() };
        }
      }
    } catch {}
    if (process.platform === "win32") {
      try {
        const exe = cpOcMain.execFileSync(
          "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
          ["-NoProfile", "-NonInteractive", "-Command", "(Get-Process -Id " + rawPid + " -ErrorAction SilentlyContinue).Path"],
          { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 3500, windowsHide: true }
        ).trim();
        return { alive: true, pid: rawPid, execPath: exe };
      } catch {}
    }
    return { alive: true, pid: rawPid, execPath: "" };
  } catch {
    return { alive: false, pid: 0, execPath: "" };
  }
}

var OC_SHARED_MIRROR_FILES = [
  "User/settings.json",
  "User/keybindings.json",
  "User/chatLanguageModels.json",
  "User/globalStorage/agent-host-config.json",
  "User/globalStorage/allde.allde/automation-state.v1.json",
  "User/globalStorage/allde.allde/learned-model-context.json",
  "floatball/prompts.json",
  "floatball/config.json"
];

function ocAtomicCopyFile(srcFile, dstFile) {
  try {
    if (!fs14.existsSync(srcFile)) return false;
    const raw = fs14.readFileSync(srcFile);
    if (srcFile.toLowerCase().endsWith(".json")) {
      const txt = raw.toString("utf8").trim();
      if (!txt) return false;
      // Allow JSONC in settings/keybindings while rejecting half-written truncated files
      const stripped = txt
        .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s || "")
        .replace(/,(\s*[}\]])/g, "$1");
      JSON.parse(stripped);
    }
    fs14.mkdirSync(path3.dirname(dstFile), { recursive: true });
    const tmp = dstFile + ".ocsync-" + process.pid + "-" + Date.now();
    fs14.writeFileSync(tmp, raw);
    try {
      const st = fs14.statSync(srcFile);
      fs14.utimesSync(tmp, st.atime, st.mtime);
    } catch {}
    try {
      fs14.renameSync(tmp, dstFile);
    } catch {
      fs14.copyFileSync(tmp, dstFile);
      try { fs14.unlinkSync(tmp); } catch {}
    }
    return true;
  } catch {
    return false;
  }
}

function ocSyncFilePairByNewer(fileA, fileB) {
  const exA = fs14.existsSync(fileA);
  const exB = fs14.existsSync(fileB);
  if (!exA && !exB) return;
  if (exA && !exB) { ocAtomicCopyFile(fileA, fileB); return; }
  if (!exA && exB) { ocAtomicCopyFile(fileB, fileA); return; }
  try {
    const stA = fs14.statSync(fileA), stB = fs14.statSync(fileB);
    if (Math.abs(stA.mtimeMs - stB.mtimeMs) <= 50 && stA.size === stB.size) return;
    if (stA.mtimeMs >= stB.mtimeMs) ocAtomicCopyFile(fileA, fileB);
    else ocAtomicCopyFile(fileB, fileA);
  } catch {}
}

function ocSyncSqliteStateFromCanonical(canonDb, targetDb) {
  if (!fs14.existsSync(canonDb)) return;
  fs14.mkdirSync(path3.dirname(targetDb), { recursive: true });
  let sqliteMod = null;
  try {
    const prevWarn = process.emitWarning;
    process.emitWarning = () => {};
    try { sqliteMod = __require("node:sqlite"); } finally { process.emitWarning = prevWarn; }
  } catch {}
  const targetExists = fs14.existsSync(targetDb);
  if (sqliteMod && sqliteMod.DatabaseSync) {
    let srcDb = null, dstDb = null;
    try {
      srcDb = new sqliteMod.DatabaseSync(canonDb, { readOnly: true });
      const rows = srcDb.prepare("SELECT key, value FROM ItemTable").all();
      dstDb = new sqliteMod.DatabaseSync(targetDb);
      dstDb.exec("CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)");
      dstDb.exec("BEGIN IMMEDIATE");
      const stmt = dstDb.prepare("INSERT OR REPLACE INTO ItemTable (key, value) VALUES (?, ?)");
      for (const row of rows) {
        if (!row || typeof row.key !== "string") continue;
        if (!targetExists ||
            row.key.startsWith("secret://") ||
            row.key.startsWith("allde.") ||
            row.key === "chat.ChatSessionStore.index" ||
            row.key === "agentSessions.state.cache" ||
            row.key === "agentSessions.sorting" ||
            row.key === "agentSessions.sectionCollapseState" ||
            row.key.startsWith("workbench.panel.chat")) {
          stmt.run(row.key, row.value);
        }
      }
      dstDb.exec("COMMIT");
      return;
    } catch {
      try { dstDb?.exec("ROLLBACK"); } catch {}
    } finally {
      try { srcDb?.close(); } catch {}
      try { dstDb?.close(); } catch {}
    }
  }
  if (!targetExists) {
    try {
      fs14.copyFileSync(canonDb, targetDb);
      for (const suf of ["-wal", "-shm"]) {
        if (fs14.existsSync(canonDb + suf)) fs14.copyFileSync(canonDb + suf, targetDb + suf);
      }
    } catch {}
  }
}

function ocSeedOrRefreshRuntimeUserData(canonicalUd, targetUd) {
  if (!canonicalUd || !targetUd || ocSameResolvedPath(canonicalUd, targetUd)) return;
  try {
    fs14.mkdirSync(path3.join(targetUd, "User", "globalStorage"), { recursive: true });
    fs14.mkdirSync(path3.join(targetUd, "User", "workspaceStorage"), { recursive: true });
    fs14.mkdirSync(path3.join(targetUd, "floatball"), { recursive: true });

    for (const bootRel of ["Local State", "machineid", "languagepacks.json", "User/globalStorage/storage.json"]) {
      const s = path3.join(canonicalUd, bootRel);
      const d = path3.join(targetUd, bootRel);
      if (fs14.existsSync(s)) {
        let copyIt = !fs14.existsSync(d);
        if (!copyIt) {
          try { copyIt = fs14.statSync(s).mtimeMs > fs14.statSync(d).mtimeMs + 100; } catch {}
        }
        if (copyIt) {
          fs14.mkdirSync(path3.dirname(d), { recursive: true });
          try { fs14.copyFileSync(s, d); } catch {}
        }
      }
    }

    for (const rel of OC_SHARED_MIRROR_FILES) {
      ocSyncFilePairByNewer(path3.join(canonicalUd, rel), path3.join(targetUd, rel));
    }

    // Sync snippets directory
    const canonSnip = path3.join(canonicalUd, "User", "snippets");
    const targetSnip = path3.join(targetUd, "User", "snippets");
    if (fs14.existsSync(canonSnip)) {
      fs14.mkdirSync(targetSnip, { recursive: true });
      for (const name of fs14.readdirSync(canonSnip)) {
        ocSyncFilePairByNewer(path3.join(canonSnip, name), path3.join(targetSnip, name));
      }
    }

    // Sync SQLite globalStorage/state.vscdb safely (read-only from canonical)
    ocSyncSqliteStateFromCanonical(
      path3.join(canonicalUd, "User", "globalStorage", "state.vscdb"),
      path3.join(targetUd, "User", "globalStorage", "state.vscdb")
    );

    // Seed missing workspaceStorage folders so project state & open editors carry over
    const srcWs = path3.join(canonicalUd, "User", "workspaceStorage");
    const dstWs = path3.join(targetUd, "User", "workspaceStorage");
    if (fs14.existsSync(srcWs)) {
      for (const wsName of fs14.readdirSync(srcWs)) {
        const sw = path3.join(srcWs, wsName);
        const dw = path3.join(dstWs, wsName);
        if (fs14.existsSync(dw)) continue;
        try {
          if (!fs14.statSync(sw).isDirectory()) continue;
          fs14.mkdirSync(dw, { recursive: true });
          for (const f of ["workspace.json", "state.vscdb"]) {
            const sf = path3.join(sw, f);
            if (fs14.existsSync(sf) && fs14.statSync(sf).size <= 25 * 1024 * 1024) {
              fs14.copyFileSync(sf, path3.join(dw, f));
            }
          }
        } catch {}
      }
    }
  } catch {}
}

function ocMergeBackRuntimeToCanonical(runtimeUd, canonicalUd) {
  if (!runtimeUd || !canonicalUd || ocSameResolvedPath(runtimeUd, canonicalUd) || !fs14.existsSync(runtimeUd)) return;
  try {
    for (const rel of OC_SHARED_MIRROR_FILES) {
      ocSyncFilePairByNewer(path3.join(runtimeUd, rel), path3.join(canonicalUd, rel));
    }
    const rtSnip = path3.join(runtimeUd, "User", "snippets");
    const canonSnip = path3.join(canonicalUd, "User", "snippets");
    if (fs14.existsSync(rtSnip)) {
      fs14.mkdirSync(canonSnip, { recursive: true });
      for (const name of fs14.readdirSync(rtSnip)) {
        ocSyncFilePairByNewer(path3.join(rtSnip, name), path3.join(canonSnip, name));
      }
    }
  } catch {}
}

function ocStartLiveUserDataMirror(activeUd, canonicalUd) {
  if (!activeUd || !canonicalUd || ocSameResolvedPath(activeUd, canonicalUd)) return;
  const lastState = new Map();
  // Avoid re-reading unchanged settings and snippets on Electron's main
  // thread. Keep the existing watcher, conflict policy and fallback poll.
  const digests = new Map();
  const hashFile = (f) => {
    try {
      const st = fs14.statSync(f, { throwIfNoEntry: false });
      if (!st?.isFile() || st.size > 16 * 1024 * 1024) { digests.delete(f); return null; }
      const stamp = `${st.dev}:${st.ino}:${st.ctimeMs}:${st.mtimeMs}:${st.size}`;
      const hit = digests.get(f), now = Date.now();
      if (hit?.stamp === stamp && now < hit.until) return hit.value;
      const buf = fs14.readFileSync(f);
      const sha = createHashOc("sha256").update(buf).digest("hex");
      const value = { sha, mtimeMs: st.mtimeMs, size: st.size };
      // Stagger the fallback recheck for coarse timestamps and missed events.
      if (digests.size >= 4096 && !hit) digests.delete(digests.keys().next().value);
      digests.set(f, { stamp, value, until: now + 60000 + parseInt(sha.slice(0,4),16) });
      return value;
    } catch {
      digests.delete(f);
      return null;
    }
  };

  const collectRels = () => {
    const rels = [...OC_SHARED_MIRROR_FILES];
    for (const root of [activeUd, canonicalUd]) {
      const snip = path3.join(root, "User", "snippets");
      try {
        if (fs14.existsSync(snip)) {
          for (const n of fs14.readdirSync(snip)) {
            const r = "User/snippets/" + n;
            if (!rels.includes(r)) rels.push(r);
          }
        }
      } catch {}
    }
    return rels;
  };

  // Record initial baseline after startup seed
  for (const rel of collectRels()) {
    const a = hashFile(path3.join(activeUd, rel));
    const c = hashFile(path3.join(canonicalUd, rel));
    if (a || c) {
      lastState.set(rel, { sha: (a || c).sha });
    }
  }

  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    try {
      for (const rel of collectRels()) {
        const fa = path3.join(activeUd, rel);
        const fc = path3.join(canonicalUd, rel);
        const ha = hashFile(fa);
        const hc = hashFile(fc);
        if (!ha && !hc) continue;
        if (ha && hc && ha.sha === hc.sha) {
          lastState.set(rel, { sha: ha.sha });
          continue;
        }
        const prevSha = lastState.get(rel)?.sha || "";
        let fromActive = false;
        if (ha && !hc) fromActive = true;
        else if (!ha && hc) fromActive = false;
        else if (ha.sha !== prevSha && hc.sha === prevSha) fromActive = true;
        else if (hc.sha !== prevSha && ha.sha === prevSha) fromActive = false;
        else fromActive = ha.mtimeMs >= hc.mtimeMs;

        if (fromActive) {
          if (ocAtomicCopyFile(fa, fc)) lastState.set(rel, { sha: ha.sha });
        } else {
          if (ocAtomicCopyFile(fc, fa)) lastState.set(rel, { sha: hc.sha });
        }
      }
    } catch {} finally {
      running = false;
    }
  };

  let debounceTimer = null;
  const schedule = () => {
    if (debounceTimer) return;
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      tick();
    }, 180);
    debounceTimer.unref?.();
  };

  const watchers = [];
  for (const dir of [
    path3.join(activeUd, "User"),
    path3.join(canonicalUd, "User"),
    path3.join(activeUd, "floatball"),
    path3.join(canonicalUd, "floatball")
  ]) {
    try {
      fs14.mkdirSync(dir, { recursive: true });
      const w = fs14.watch(dir, { persistent: false }, (_event, name) => {
        if (name) digests.delete(path3.join(dir, String(name)));
        else digests.clear();
        schedule();
      });
      w.on("error", () => {});
      watchers.push(w);
    } catch {}
  }

  const interval = setInterval(tick, 1200);
  interval.unref?.();

  ocStopUserDataMirror = () => {
    if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
    clearInterval(interval);
    for (const w of watchers) { try { w.close(); } catch {} }
    digests.clear();
    tick();
  };
  app15.once("will-quit", () => {
    try { ocStopUserDataMirror?.(); ocStopUserDataMirror = null; } catch {}
  });
}

function ocPrepareMultiVersionSharedRuntime(portableInfo, cliArgs) {
  try {
    if (cliArgs["version"] || cliArgs["help"] || cliArgs["status"] || cliArgs["locate-shell-integration-path"]) return;
    const hubRoot = (process.env["ALLDE_DATA_ROOT"] || (portableInfo && portableInfo.isPortable ? portableInfo.portableDataPath : "") || "").trim();
    if (!hubRoot) return;
    const canonicalUd = path3.resolve(hubRoot, "user-data");
    ocCanonicalUserDataDir = canonicalUd;
    process.env["ALLDE_CANONICAL_USER_DATA_DIR"] = canonicalUd;

    const explicitRuntime = (process.env["ALLDE_RUNTIME_USER_DATA_DIR"] || cliArgs["user-data-dir"] || "").trim();
    if (explicitRuntime) {
      const resolvedExplicit = path3.resolve(explicitRuntime);
      // allde-isolated-udd-20261210: a --user-data-dir outside the data hub (a test/sandbox profile) is fully isolated.
      // Never seed it from, or live-mirror it back into, the canonical user-data: that overwrote the main
      // instance's settings.json and wiped allde.data.storagePath, which made the main window offer to move the data.
      // Hub-internal dirs (.runtime-profiles, user-data-N from "new instance") and ALLDE_RUNTIME_USER_DATA_DIR keep syncing.
      const hubResolved = path3.resolve(hubRoot);
      const relToHub = path3.relative(hubResolved, resolvedExplicit);
      const insideHub = !!relToHub && !relToHub.startsWith("..") && !path3.isAbsolute(relToHub);
      const siblingOfCanonical = ocSameResolvedPath(path3.dirname(resolvedExplicit), path3.dirname(canonicalUd));
      if (!process.env["ALLDE_RUNTIME_USER_DATA_DIR"] && !insideHub && !siblingOfCanonical && !ocSameResolvedPath(resolvedExplicit, canonicalUd)) {
        ocCanonicalUserDataDir = null;
        delete process.env["ALLDE_CANONICAL_USER_DATA_DIR"];
        return;
      }
      if (!ocSameResolvedPath(resolvedExplicit, canonicalUd)) {
        const owner = ocInspectUserDataOwner(resolvedExplicit);
        if (!owner.alive) ocSeedOrRefreshRuntimeUserData(canonicalUd, resolvedExplicit);
      }
      return;
    }

    const exeId = ocComputeExeRuntimeId(process.execPath);
    const runtimeUd = path3.join(path3.resolve(hubRoot), ".runtime-profiles", exeId, "user-data");

    const canonOwner = ocInspectUserDataOwner(canonicalUd);
    if (canonOwner.alive && ocSameResolvedPath(canonOwner.execPath, process.execPath)) {
      // 本版本的实例已持有主 user-data：沿用原单实例唤起窗口
      delete process.env["ALLDE_RUNTIME_USER_DATA_DIR"];
      return;
    }

    const rtOwner = ocInspectUserDataOwner(runtimeUd);
    if (rtOwner.alive && ocSameResolvedPath(rtOwner.execPath, process.execPath)) {
      // 本版本的实例已在独立 runtime-profile 中运行：直接连回本版本实例
      process.env["ALLDE_RUNTIME_USER_DATA_DIR"] = runtimeUd;
      return;
    }

    if (!canonOwner.alive) {
      // 主 user-data 空闲：合并上次并排运行可能更新过的配置文件后直接接管主 user-data
      ocMergeBackRuntimeToCanonical(runtimeUd, canonicalUd);
      delete process.env["ALLDE_RUNTIME_USER_DATA_DIR"];
      return;
    }

    // 主 user-data 正在被另一目录/版本的 AllDe.exe 占用：
    // 当前版本零弹窗直接挂载专属 Chromium 外壳目录，并全量接入同一数据中心实时同步
    ocSeedOrRefreshRuntimeUserData(canonicalUd, runtimeUd);
    process.env["ALLDE_RUNTIME_USER_DATA_DIR"] = runtimeUd;
  } catch {}
}

ocPrepareMultiVersionSharedRuntime(portable, args);

var userDataPath = getUserDataPath(args, product.nameShort ?? "code-oss-dev");

if (process.platform === "win32") {
  const userDataUNCHost = getUNCHost(userDataPath);
  if (userDataUNCHost) {
    addUNCHostToAllowlist(userDataUNCHost);
  }
}

app15.setPath("userData", userDataPath);

if (ocCanonicalUserDataDir && !ocSameResolvedPath(userDataPath, ocCanonicalUserDataDir)) {
  app15.once("ready", () => { try { ocStartLiveUserDataMirror(userDataPath, ocCanonicalUserDataDir); } catch {} });
}

clearStaleBuildCaches(userDataPath);

appendStartupDiag(userDataPath, `platform ${os5.platform()} ${os5.release()} electron ${process.versions.electron} chrome ${process.versions.chrome}`);

migrateBrokenPaintWatchdogFallback(userDataPath);

applyGpuCrashFallback(userDataPath);

registerGpuCrashFallbackListeners(userDataPath);

registerFirstFrameWatchdog(userDataPath);

var codeCachePath = getCodeCachePath();

Menu5.setApplicationMenu(null);

mark("code/willStartCrashReporter");

if (args["crash-reporter-directory"] || argvConfig["enable-crash-reporter"] && !args["disable-crash-reporter"]) {
  configureCrashReporter();
}

mark("code/didStartCrashReporter");

if (portable.isPortable) {
  app15.setAppLogsPath(path3.join(userDataPath, "logs"));
}

protocol3.registerSchemesAsPrivileged([
  {
    scheme: "vscode-webview",
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, allowServiceWorkers: true, codeCache: true }
  },
  {
    scheme: "vscode-file",
    privileges: { secure: true, standard: true, supportFetchAPI: true, corsEnabled: true, codeCache: true }
  },
  {
    scheme: "vscode-remote-resource",
    privileges: { secure: true, supportFetchAPI: true, corsEnabled: true }
  },
  {
    scheme: "vscode-managed-remote-resource",
    privileges: { secure: true, supportFetchAPI: true, corsEnabled: true }
  }
]);

registerListeners();

var nlsConfigurationPromise = void 0;

var osLocale = processZhLocale((app15.getPreferredSystemLanguages()?.[0] ?? "en").toLowerCase());

var userLocale = getUserDefinedLocale(argvConfig) ?? "zh-cn";

if (userLocale) {
  nlsConfigurationPromise = resolveNLSConfiguration({
    userLocale,
    osLocale,
    commit: getNLSBuildKey(),
    userDataPath,
    nlsMetadataPath: import.meta.dirname
  });
}

if (process.platform === "win32" || process.platform === "linux") {
  const electronLocale = !userLocale || userLocale === "qps-ploc" ? "en" : userLocale;
  app15.commandLine.appendSwitch("lang", electronLocale);
}

app15.once("ready", function() {
  if (args["trace"]) {
    let traceOptions;
    if (args["trace-memory-infra"]) {
      const customCategories = args["trace-category-filter"]?.split(",") || [];
      customCategories.push("disabled-by-default-memory-infra", "disabled-by-default-memory-infra.v8.code_stats");
      traceOptions = {
        included_categories: customCategories,
        excluded_categories: ["*"],
        memory_dump_config: {
          allowed_dump_modes: ["light", "detailed"],
          triggers: [
            {
              type: "periodic_interval",
              mode: "detailed",
              min_time_between_dumps_ms: 1e4
            },
            {
              type: "periodic_interval",
              mode: "light",
              min_time_between_dumps_ms: 1e3
            }
          ]
        }
      };
    } else {
      traceOptions = {
        categoryFilter: args["trace-category-filter"] || "*",
        traceOptions: args["trace-options"] || "record-until-full,enable-sampling"
      };
    }
    contentTracing2.startRecording(traceOptions).finally(() => onReady());
  } else {
    onReady();
  }
});

async function onReady() {
  mark("code/mainAppReady");
  try {
    try {
      appendStartupDiag(userDataPath, "gpu feature status: " + JSON.stringify(app15.getGPUFeatureStatus()));
    } catch {
    }
    const [, nlsConfig] = await Promise.all([
      mkdirpIgnoreError(codeCachePath),
      resolveNlsConfiguration()
    ]);
    await startup(codeCachePath, nlsConfig);
  } catch (error) {
    console.error(error);
  }
}

async function startup(codeCachePath2, nlsConfig) {
  process.env["VSCODE_NLS_CONFIG"] = JSON.stringify(nlsConfig);
  process.env["VSCODE_CODE_CACHE_PATH"] = codeCachePath2 || "";
  await bootstrapESM();
  await Promise.resolve().then(() => (init_main(), main_exports));
  mark("code/didRunMainBundle");
}

function configureCommandlineSwitchesSync(cliArgs) {
  const SUPPORTED_ELECTRON_SWITCHES = [
    // alias from us for --disable-gpu
    "disable-hardware-acceleration",
    // override for the color profile to use
    "force-color-profile",
    // disable LCD font rendering, a Chromium flag
    "disable-lcd-text",
    // bypass any specified proxy for the given semi-colon-separated list of hosts
    "proxy-bypass-list",
    "remote-debugging-port"
  ];
  if (process.platform === "linux") {
    SUPPORTED_ELECTRON_SWITCHES.push("force-renderer-accessibility");
    SUPPORTED_ELECTRON_SWITCHES.push("password-store");
  }
  const SUPPORTED_MAIN_PROCESS_SWITCHES = [
    // Persistently enable proposed api via argv.json: https://github.com/microsoft/vscode/issues/99775
    "enable-proposed-api",
    // Log level to use. Default is 'info'. Allowed values are 'error', 'warn', 'info', 'debug', 'trace', 'off'.
    "log-level",
    // Use an in-memory storage for secrets
    "use-inmemory-secretstorage",
    // Enables display tracking to restore maximized windows under RDP: https://github.com/electron/electron/issues/47016
    "enable-rdp-display-tracking"
  ];
  const argvConfig2 = readArgvConfigSync();
  Object.keys(argvConfig2).forEach((argvKey) => {
    const argvValue = argvConfig2[argvKey];
    if (SUPPORTED_ELECTRON_SWITCHES.indexOf(argvKey) !== -1) {
      if (argvValue === true || argvValue === "true") {
        if (argvKey === "disable-hardware-acceleration") {
          app15.disableHardwareAcceleration();
        } else {
          app15.commandLine.appendSwitch(argvKey);
        }
      } else if (typeof argvValue === "string" && argvValue) {
        if (argvKey === "password-store") {
          let migratedArgvValue = argvValue;
          if (argvValue === "gnome" || argvValue === "gnome-keyring") {
            migratedArgvValue = "gnome-libsecret";
          }
          app15.commandLine.appendSwitch(argvKey, migratedArgvValue);
        } else {
          app15.commandLine.appendSwitch(argvKey, argvValue);
        }
      }
    } else if (SUPPORTED_MAIN_PROCESS_SWITCHES.indexOf(argvKey) !== -1) {
      switch (argvKey) {
        case "enable-proposed-api":
          if (Array.isArray(argvValue)) {
            argvValue.forEach((id2) => id2 && typeof id2 === "string" && process.argv.push("--enable-proposed-api", id2));
          } else {
            console.error(`Unexpected value for \`enable-proposed-api\` in argv.json. Expected array of extension ids.`);
          }
          break;
        case "log-level":
          if (typeof argvValue === "string") {
            process.argv.push("--log", argvValue);
          } else if (Array.isArray(argvValue)) {
            for (const value of argvValue) {
              process.argv.push("--log", value);
            }
          }
          break;
        case "use-inmemory-secretstorage":
          if (argvValue) {
            process.argv.push("--use-inmemory-secretstorage");
          }
          break;
        case "enable-rdp-display-tracking":
          if (argvValue) {
            process.argv.push("--enable-rdp-display-tracking");
          }
          break;
      }
    }
  });
  const featuresToEnable = `NetAdapterMaxBufSizeFeature:NetAdapterMaxBufSize/8192,DocumentPolicyIncludeJSCallStacksInCrashReports,EarlyEstablishGpuChannel,EstablishGpuChannelAsync${process.platform === "linux" ? ",GlobalShortcutsPortal" : ""},${app15.commandLine.getSwitchValue("enable-features")}`;
  app15.commandLine.appendSwitch("enable-features", featuresToEnable);
  const featuresToDisable = `CalculateNativeWinOcclusion,${app15.commandLine.getSwitchValue("disable-features")}`;
  app15.commandLine.appendSwitch("disable-features", featuresToDisable);
  const blinkFeaturesToDisable = `FontMatchingCTMigration,StandardizedBrowserZoom,${app15.commandLine.getSwitchValue("disable-blink-features")}`;
  app15.commandLine.appendSwitch("disable-blink-features", blinkFeaturesToDisable);
  const jsFlags = getJSFlags(cliArgs, argvConfig2);
  if (jsFlags) {
    app15.commandLine.appendSwitch("js-flags", jsFlags);
  }
  app15.commandLine.appendSwitch("xdg-portal-required-version", "4");
  app15.commandLine.appendSwitch("max-active-webgl-contexts", "32");
  return argvConfig2;
}

function readArgvConfigSync() {
  const argvConfigPath = getArgvConfigPath();
  let argvConfig2 = void 0;
  try {
    argvConfig2 = parse(fs14.readFileSync(argvConfigPath).toString());
  } catch (error) {
    if (error && error.code === "ENOENT") {
      createDefaultArgvConfigSync(argvConfigPath);
    } else {
      console.warn(`Unable to read argv.json configuration file in ${argvConfigPath}, falling back to defaults (${error})`);
    }
  }
  if (!argvConfig2) {
    argvConfig2 = {};
  }
  return argvConfig2;
}

function createDefaultArgvConfigSync(argvConfigPath) {
  try {
    const argvConfigPathDirname = path3.dirname(argvConfigPath);
    if (!fs14.existsSync(argvConfigPathDirname)) {
      fs14.mkdirSync(argvConfigPathDirname);
    }
    const defaultArgvConfigContent = [
      "// This configuration file allows you to pass permanent command line arguments to VS Code.",
      "// Only a subset of arguments is currently supported to reduce the likelihood of breaking",
      "// the installation.",
      "//",
      "// PLEASE DO NOT CHANGE WITHOUT UNDERSTANDING THE IMPACT",
      "//",
      "// NOTE: Changing this file requires a restart of VS Code.",
      "{",
      "	// Use software rendering instead of hardware accelerated rendering.",
      "	// This can help in cases where you see rendering issues in VS Code.",
      '	// "disable-hardware-acceleration": true',
      "}"
    ];
    fs14.writeFileSync(argvConfigPath, defaultArgvConfigContent.join("\n"));
  } catch (error) {
    console.error(`Unable to create argv.json configuration file in ${argvConfigPath}, falling back to defaults (${error})`);
  }
}

function getArgvConfigPath() {
  const vscodePortable = process.env["VSCODE_PORTABLE"];
  if (vscodePortable) {
    return path3.join(vscodePortable, "argv.json");
  }
  let dataFolderName = product.dataFolderName;
  if (process.env["VSCODE_DEV"]) {
    dataFolderName = `${dataFolderName}-dev`;
  }
  return path3.join(os5.homedir(), dataFolderName, "argv.json");
}

function configureCrashReporter() {
  let crashReporterDirectory = args["crash-reporter-directory"];
  let submitURL = "";
  if (crashReporterDirectory) {
    crashReporterDirectory = path3.normalize(crashReporterDirectory);
    if (!path3.isAbsolute(crashReporterDirectory)) {
      console.error(`The path '${crashReporterDirectory}' specified for --crash-reporter-directory must be absolute.`);
      app15.exit(1);
    }
    if (!fs14.existsSync(crashReporterDirectory)) {
      try {
        fs14.mkdirSync(crashReporterDirectory, { recursive: true });
      } catch (error) {
        console.error(`The path '${crashReporterDirectory}' specified for --crash-reporter-directory does not seem to exist or cannot be created.`);
        app15.exit(1);
      }
    }
    console.log(`Found --crash-reporter-directory argument. Setting crashDumps directory to be '${crashReporterDirectory}'`);
    app15.setPath("crashDumps", crashReporterDirectory);
  } else {
    const appCenter = product.appCenter;
    if (appCenter) {
      const isWindows3 = process.platform === "win32";
      const isLinux2 = process.platform === "linux";
      const isDarwin = process.platform === "darwin";
      const crashReporterId = argvConfig["crash-reporter-id"];
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (crashReporterId && uuidPattern.test(crashReporterId)) {
        if (isWindows3) {
          switch (process.arch) {
            case "x64":
              submitURL = appCenter["win32-x64"];
              break;
            case "arm64":
              submitURL = appCenter["win32-arm64"];
              break;
          }
        } else if (isDarwin) {
          if (product.darwinUniversalAssetId) {
            submitURL = appCenter["darwin-universal"];
          } else {
            switch (process.arch) {
              case "x64":
                submitURL = appCenter["darwin"];
                break;
              case "arm64":
                submitURL = appCenter["darwin-arm64"];
                break;
            }
          }
        } else if (isLinux2) {
          submitURL = appCenter["linux-x64"];
        }
        submitURL = submitURL.concat("&uid=", crashReporterId, "&iid=", crashReporterId, "&sid=", crashReporterId);
        const argv = process.argv;
        const endOfArgsMarkerIndex = argv.indexOf("--");
        if (endOfArgsMarkerIndex === -1) {
          argv.push("--crash-reporter-id", crashReporterId);
        } else {
          argv.splice(endOfArgsMarkerIndex, 0, "--crash-reporter-id", crashReporterId);
        }
      }
    }
  }
  const productName = (product.crashReporter ? product.crashReporter.productName : void 0) || product.nameShort;
  const companyName = (product.crashReporter ? product.crashReporter.companyName : void 0) || "Microsoft";
  const uploadToServer = Boolean(!process.env["VSCODE_DEV"] && submitURL && !crashReporterDirectory);
  crashReporter.start({
    companyName,
    productName: process.env["VSCODE_DEV"] ? `${productName} Dev` : productName,
    submitURL,
    uploadToServer,
    compress: true,
    ignoreSystemCrashHandler: true
  });
}

function getJSFlags(cliArgs, argvConfig2) {
  const jsFlags = [];
  if (cliArgs["js-flags"]) {
    jsFlags.push(cliArgs["js-flags"]);
  }
  if (typeof argvConfig2["js-flags"] === "string" && argvConfig2["js-flags"]) {
    jsFlags.push(argvConfig2["js-flags"]);
  }
  return jsFlags.length > 0 ? jsFlags.join(" ") : null;
}

function parseCLIArgs() {
  return (0, import_minimist2.default)(process.argv, {
    string: [
      "user-data-dir",
      "locale",
      "js-flags",
      "crash-reporter-directory"
    ],
    boolean: [
      "disable-chromium-sandbox"
    ],
    default: {
      "sandbox": true
    },
    alias: {
      "no-sandbox": "sandbox"
    }
  });
}

function registerListeners() {
  const macOpenFiles = [];
  globalThis.macOpenFiles = macOpenFiles;
  app15.on("open-file", function(event, path4) {
    macOpenFiles.push(path4);
  });
  const openUrls = [];
  const onOpenUrl = function(event, url) {
    event.preventDefault();
    openUrls.push(url);
  };
  app15.on("will-finish-launching", function() {
    app15.on("open-url", onOpenUrl);
  });
  globalThis.getOpenUrls = function() {
    app15.removeListener("open-url", onOpenUrl);
    return openUrls;
  };
}

function getAllDeCacheIdentity() {
  const buildIdentity = product.alldeBuildId ?? product.date?.replace(/[^a-zA-Z0-9]/g, "") ?? product.commit;
  if (!buildIdentity) {
    return void 0;
  }
  let checksumSig = "";
  try {
    if (product.checksums) {
      checksumSig = createHashOc("sha256").update(JSON.stringify(product.checksums)).digest("hex").slice(0, 12);
    }
  } catch {}
  return `${buildIdentity}${checksumSig ? "-" + checksumSig : ""}-${process.versions.electron ?? ""}`;
}

function getNLSBuildKey() {
  return product.alldeBuildId ?? product.commit;
}

function getCodeCacheKey() {
  const commit = product.commit;
  if (!commit) {
    return void 0;
  }
  const identity2 = getAllDeCacheIdentity();
  return identity2 ? `${commit}-${identity2}` : commit;
}

function getCodeCachePath() {
  if (process.argv.indexOf("--no-cached-data") > 0) {
    return void 0;
  }
  if (process.env["VSCODE_DEV"]) {
    return void 0;
  }
  const cacheKey = getCodeCacheKey();
  return cacheKey ? path3.join(userDataPath, "CachedData", cacheKey) : void 0;
}

function clearStaleBuildCaches(userDataPath2) {
  const buildIdentity = getAllDeCacheIdentity();
  if (!buildIdentity) {
    return;
  }
  const markerPath = path3.join(userDataPath2, "allde-cache-build");
  let lastBuild;
  try {
    lastBuild = fs14.readFileSync(markerPath, "utf8");
  } catch {
  }
  appendStartupDiag(userDataPath2, `cache identity=${buildIdentity} lastMarker=${lastBuild ?? "(none)"}`);
  if (lastBuild !== buildIdentity) {
    let allSucceeded = true;
    for (const dir of [
      "CachedData",
      "Code Cache",
      "Cache",
      "GPUCache",
      "DawnGraphiteCache",
      "DawnWebGPUCache",
      "Service Worker",
      "blob_storage",
      "CachedProfilesData",
      "GrShaderCache",
      "ShaderCache",
      // Language-pack NLS cache. It is derived from the language pack plus
      // the current bundle's nls.keys.json and is regenerated on the next
      // start, so deleting it is safe. See getNLSBuildKey() for the
      // stale-cache mechanism that causes `NLS MISSING` black screens
      // after an overwrite install.
      "clp"
    ]) {
      try {
        fs14.rmSync(path3.join(userDataPath2, dir), { recursive: true, force: true });
      } catch {
        allSucceeded = false;
      }
    }
    appendStartupDiag(userDataPath2, `cache cleanup ${allSucceeded ? "complete" : "partial (will retry next start)"}`);
    if (allSucceeded) {
      try {
        fs14.mkdirSync(userDataPath2, { recursive: true });
        fs14.writeFileSync(markerPath, buildIdentity);
        appendStartupDiag(userDataPath2, "cache marker written");
      } catch {
      }
    }
  }
  sweepStaleCachedData(userDataPath2);
}

function sweepStaleCachedData(userDataPath2) {
  const currentKey = getCodeCacheKey();
  if (!currentKey) {
    return;
  }
  const cachedDataRoot = path3.join(userDataPath2, "CachedData");
  let entries = [];
  let removed = 0;
  try {
    entries = fs14.readdirSync(cachedDataRoot);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry === currentKey) {
      continue;
    }
    try {
      fs14.rmSync(path3.join(cachedDataRoot, entry), { recursive: true, force: true });
      removed++;
    } catch {
    }
  }
  if (removed > 0) {
    appendStartupDiag(userDataPath2, `swept ${removed} stale CachedData dir(s)`);
  }
}

function applyGpuCrashFallback(userDataPath2) {
  const stage = getGpuFallbackStage(userDataPath2);
  if (stage >= 1 && !app15.commandLine.hasSwitch("disable-gpu-sandbox")) {
    app15.commandLine.appendSwitch("disable-gpu-sandbox");
    appendStartupDiag(userDataPath2, `gpu fallback stage=${stage}: disable-gpu-sandbox`);
  }
  if (stage >= 2 && app15.commandLine.getSwitchValue("use-angle") !== "gl") {
    app15.commandLine.appendSwitch("use-angle", "gl");
    appendStartupDiag(userDataPath2, `gpu fallback stage=${stage}: use-angle=gl`);
  }
  if (stage >= 3 && !app15.commandLine.hasSwitch("disable-gpu")) {
    app15.commandLine.appendSwitch("disable-gpu");
    appendStartupDiag(userDataPath2, `gpu fallback stage=${stage}: disable-gpu`);
  }
}

function migrateBrokenPaintWatchdogFallback(userDataPath2) {
  const migrationMarker = path3.join(userDataPath2, "allde-gpu-watchdog-ready-to-show");
  if (fs14.existsSync(migrationMarker)) {
    return;
  }
  try {
    const startupLog = fs14.readFileSync(path3.join(userDataPath2, "allde-startup.log"), "utf8");
    const escalations = [...startupLog.matchAll(/escalating gpu fallback to stage \d+ \(cause=([^)]+)\)/g)];
    const lastCause = escalations.length ? escalations[escalations.length - 1][1] : void 0;
    if (lastCause === "no-first-paint") {
      fs14.rmSync(path3.join(userDataPath2, "allde-gpu-fallback"), { force: true });
      appendStartupDiag(userDataPath2, "cleared false GPU fallback from legacy paint watchdog");
    }
  } catch {
  }
  try {
    fs14.mkdirSync(userDataPath2, { recursive: true });
    fs14.writeFileSync(migrationMarker, "ready-to-show");
  } catch {
  }
}

function registerGpuCrashFallbackListeners(userDataPath2) {
  const startedAt = Date.now();
  app15.on("child-process-gone", (_event, details) => {
    if (details.type === "GPU" && (details.reason === "crashed" || details.reason === "killed")) {
      appendStartupDiag(userDataPath2, `gpu process gone: ${details.reason} (exit=${details.exitCode})`);
      if (!firstWindowPainted && Date.now() - startedAt < 6e4) {
        recordGpuFallback(userDataPath2, "gpu-process-crash-at-startup");
      }
    }
  });
  app15.on("web-contents-created", (_event, contents) => {
    contents.on("render-process-gone", (_event2, details) => {
      appendStartupDiag(userDataPath2, `renderer gone: ${details.reason} (exit=${details.exitCode})`);
      if (Date.now() - startedAt < 6e4 && details.reason === "crashed") {
        recordGpuFallback(userDataPath2, "renderer-crash-at-startup");
      }
    });
    contents.on("console-message", (_event2, level, message, _line, _sourceId) => {
      if (level >= 2 && Date.now() - startedAt < 12e4) {
        const tag = level >= 3 ? "renderer:error" : "renderer:warn";
        appendStartupDiag(userDataPath2, `[${tag}] ${message.slice(0, 500)}`);
      }
    });
  });
}

function registerFirstFrameWatchdog(userDataPath2) {
  let handled = false;
  app15.on("browser-window-created", (_event, window2) => {
    if (handled) {
      return;
    }
    handled = true;
    const contents = window2.webContents;
    let readyToShow = false;
    let watchdog;
    const markReadyToShow = () => {
      readyToShow = true;
      firstWindowPainted = true;
      clearNoPaintHits(userDataPath2);
      if (watchdog) {
        clearTimeout(watchdog);
        watchdog = void 0;
      }
      appendStartupDiag(userDataPath2, "first window ready to show");
    };
    window2.once("ready-to-show", markReadyToShow);
    window2.once("closed", () => {
      if (watchdog) {
        clearTimeout(watchdog);
        watchdog = void 0;
      }
    });
    let workbenchLoaded = false;
    const ipcHandler = () => {
      workbenchLoaded = true;
    };
    contents.ipc.once("vscode:startupTimers", ipcHandler);
    contents.ipc.once("vscode:extensionLog", ipcHandler);
    contents.once("did-finish-load", () => {
      workbenchLoaded = true;
    });
    window2.once("ready-to-show", () => {
      setTimeout(() => {
        if (workbenchLoaded || window2.isDestroyed()) {
          return;
        }
        appendStartupDiag(userDataPath2, "workbench did not initialize within 30s after ready-to-show (splash-only black screen)");
        const { dialog: dialog2 } = __require("electron");
        dialog2.showErrorBox(
          "AllDe",
          `The application window failed to initialize. This may be caused by a corrupted installation or extension conflict.

Try launching with extensions disabled:
  AllDe.exe --disable-extensions

If the problem persists, delete the cache:
  ${userDataPath2}\\CachedData
  ${userDataPath2}\\Code Cache`
        );
      }, 3e4);
    });
    appendStartupDiag(userDataPath2, "first window created");
    watchdog = setTimeout(() => {
      watchdog = void 0;
      if (readyToShow || window2.isDestroyed()) {
        return;
      }
      if (contents.isCrashed()) {
        appendStartupDiag(userDataPath2, "first window renderer crashed before first paint");
        recordGpuFallback(userDataPath2, "no-first-paint-crashed");
      } else {
        appendStartupDiag(userDataPath2, "first window did not paint within 45s");
        recordGpuFallback(userDataPath2, "no-first-paint");
      }
    }, 45e3);
  });
}

var firstWindowPainted = false;

var gpuFallbackRecorded = false;

var ALLDE_AUTO_RELAUNCH_LIMIT_PER_DAY = 3;

function recordNoPaintHit(userDataPath2, stage) {
  const markerPath = path3.join(userDataPath2, "allde-gpu-fallback-hits");
  let state = { stage, hits: 0 };
  try {
    const parsed = JSON.parse(fs14.readFileSync(markerPath, "utf8"));
    if (parsed && typeof parsed === "object") {
      state = { stage: Number(parsed.stage) || 0, hits: Number(parsed.hits) || 0 };
    }
  } catch {
  }
  if (state.stage !== stage) {
    state = { stage, hits: 0 };
  }
  state.hits += 1;
  try {
    fs14.mkdirSync(userDataPath2, { recursive: true });
    fs14.writeFileSync(markerPath, JSON.stringify(state));
  } catch {
  }
  return state.hits;
}

function clearNoPaintHits(userDataPath2) {
  try {
    fs14.rmSync(path3.join(userDataPath2, "allde-gpu-fallback-hits"), { force: true });
  } catch {
  }
}

function tryAutoRelaunchAfterGpuFailure(userDataPath2, cause, fallbackStage) {
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const markerPath = path3.join(userDataPath2, "allde-auto-relaunch");
  let day2 = "";
  let count = 0;
  try {
    const state = JSON.parse(fs14.readFileSync(markerPath, "utf8"));
    day2 = typeof state.day === "string" ? state.day : "";
    count = Number(state.count) || 0;
  } catch {
  }
  if (day2 !== today) {
    day2 = today;
    count = 0;
  }
  if (count >= ALLDE_AUTO_RELAUNCH_LIMIT_PER_DAY) {
    appendStartupDiag(userDataPath2, `auto relaunch budget exhausted for ${today} (cause=${cause}, stage=${fallbackStage})`);
    return;
  }
  count += 1;
  try {
    fs14.mkdirSync(userDataPath2, { recursive: true });
    fs14.writeFileSync(markerPath, JSON.stringify({ day: day2, count }));
  } catch {
    return;
  }
  appendStartupDiag(userDataPath2, `auto relaunching with gpu fallback stage ${fallbackStage} (cause=${cause}, budgetUsed=${count})`);
  setTimeout(() => {
    app15.relaunch();
    app15.exit(0);
  }, 500);
}

function recordGpuFallback(userDataPath2, cause) {
  if (gpuFallbackRecorded || process.env["VSCODE_DEV"]) {
    return;
  }
  const stage = getGpuFallbackStage(userDataPath2);
  if (stage >= 3) {
    gpuFallbackRecorded = true;
    appendStartupDiag(userDataPath2, `gpu fallback already at final stage (cause=${cause}); automatic restart disabled`);
    return;
  }
  const crashEvidence = cause === "gpu-process-crash-at-startup" || cause === "renderer-crash-at-startup" || cause === "no-first-paint-crashed";
  const escalate = crashEvidence || recordNoPaintHit(userDataPath2, stage) >= 2;
  if (!escalate) {
    gpuFallbackRecorded = true;
    appendStartupDiag(userDataPath2, `slow first start without crash evidence (cause=${cause}); keeping stage ${stage} and relaunching`);
    tryAutoRelaunchAfterGpuFailure(userDataPath2, cause, stage);
    return;
  }
  const nextStage = stage + 1;
  try {
    fs14.mkdirSync(userDataPath2, { recursive: true });
    fs14.writeFileSync(path3.join(userDataPath2, "allde-gpu-fallback"), String(nextStage));
  } catch {
    return;
  }
  gpuFallbackRecorded = true;
  appendStartupDiag(userDataPath2, `recorded gpu fallback stage ${nextStage} (cause=${cause})`);
  tryAutoRelaunchAfterGpuFailure(userDataPath2, cause, nextStage);
}

function appendStartupDiag(userDataPath2, line) {
  try {
    fs14.mkdirSync(userDataPath2, { recursive: true });
    fs14.appendFileSync(path3.join(userDataPath2, "allde-startup.log"), `${(/* @__PURE__ */ new Date()).toISOString()} ${line}
`);
  } catch {
  }
}

function getGpuFallbackStage(userDataPath2) {
  try {
    return Number(fs14.readFileSync(path3.join(userDataPath2, "allde-gpu-fallback"), "utf8")) || 0;
  } catch {
    return 0;
  }
}

async function mkdirpIgnoreError(dir) {
  if (typeof dir === "string") {
    try {
      await fs14.promises.mkdir(dir, { recursive: true });
      return dir;
    } catch (error) {
    }
  }
  return void 0;
}

function processZhLocale(appLocale) {
  if (appLocale.startsWith("zh")) {
    const region = appLocale.split("-")[1];
    if (["hans", "cn", "sg", "my"].includes(region)) {
      return "zh-cn";
    }
    return "zh-tw";
  }
  return appLocale;
}

async function resolveNlsConfiguration() {
  const nlsConfiguration = nlsConfigurationPromise ? await nlsConfigurationPromise : void 0;
  if (nlsConfiguration) {
    return nlsConfiguration;
  }
  let userLocale2 = app15.getLocale();
  if (!userLocale2) {
    return {
      userLocale: "en",
      osLocale,
      resolvedLanguage: "en",
      defaultMessagesFile: path3.join(import.meta.dirname, "nls.messages.json"),
      // NLS: below 2 are a relic from old times only used by vscode-nls and deprecated
      locale: "en",
      availableLanguages: {}
    };
  }
  userLocale2 = processZhLocale(userLocale2.toLowerCase());
  return resolveNLSConfiguration({
    userLocale: userLocale2,
    osLocale,
    commit: getNLSBuildKey(),
    userDataPath,
    nlsMetadataPath: import.meta.dirname
  });
}

function getUserDefinedLocale(argvConfig2) {
  const locale = args["locale"];
  if (locale) {
    return locale.toLowerCase();
  }
  return typeof argvConfig2?.locale === "string" ? argvConfig2.locale.toLowerCase() : void 0;
}
export { onReady, startup, configureCommandlineSwitchesSync, readArgvConfigSync, createDefaultArgvConfigSync, getArgvConfigPath, configureCrashReporter, getJSFlags, parseCLIArgs, registerListeners, getAllDeCacheIdentity, getNLSBuildKey, getCodeCacheKey, getCodeCachePath, clearStaleBuildCaches, sweepStaleCachedData, applyGpuCrashFallback, migrateBrokenPaintWatchdogFallback, registerGpuCrashFallbackListeners, registerFirstFrameWatchdog, recordNoPaintHit, clearNoPaintHits, tryAutoRelaunchAfterGpuFailure, recordGpuFallback, appendStartupDiag, getGpuFallbackStage, mkdirpIgnoreError, processZhLocale, resolveNlsConfiguration, getUserDefinedLocale, path3, fs14, os5, performance2, import_minimist2, app15, protocol3, crashReporter, Menu5, contentTracing2, portable, args, argvConfig, userDataPath, codeCachePath, nlsConfigurationPromise, osLocale, userLocale, firstWindowPainted, gpuFallbackRecorded, ALLDE_AUTO_RELAUNCH_LIMIT_PER_DAY };
