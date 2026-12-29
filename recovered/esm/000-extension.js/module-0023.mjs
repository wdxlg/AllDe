import { buildMcpConnectionPrompt, buildTaskHandoffPrompt, isLegacyTaskMcpPrompt } from "./task-handoff-prompts.mjs";
import { createLocalAssistantSourceLink } from './assistant-source-local.mjs';
import { createAutomationService } from './automation-store.mjs';
import { registerAutomationWorkbench } from './automation-workbench.mjs';
import { registerWorkAndAutomations } from './work-automation.mjs';
import { initializeBundledDefaults } from './default-bootstrap.mjs';
import { ocRegisterWebRemote } from './web-remote.mjs';
import { ocRegisterTestStation } from './test-station.mjs';
import { ocRegisterFloatBall } from './floatball.mjs';
import { createAllDeSelfControlHost } from './allde-self-control.mjs';
import { createAllDeAiBus } from './allde-ai-bus.mjs';
import { listAiSkills, setAiSkillEnabled, listAiPlugins, setAiPluginEnabled } from './ai-plugins.mjs';
import { globalSkillsDirectory as bundledSkillsDirectory } from './module-0025.mjs';
// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: extensions/allde/src/extension.ts
import { __export, __toCommonJS, __toESM, init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";
import { registerSkillCenter } from "./module-0024.mjs";
import { ExternalMcpCenter } from "./module-0058.mjs";
import { IdeToolBroker } from "./module-0165.mjs";
import { BridgeManager } from "./module-0114.mjs";
import { BRIDGE_TASK_CLEANUP_BATCH_LIMIT } from "./module-0144.mjs";
import { WorkspaceHubController } from "./module-0184.mjs";
import { RuntimeClient } from "./module-0183.mjs";
import { AllDeLanguageModelProvider } from "./module-0171.mjs";
import { BranchStateStore } from "./module-0163.mjs";
import { registerAllDeNativeChat, applyBranchWorktreeCommand, discardBranchWorktreeCommand, cleanupBranchWorktreesCommand, cancelParallelBranchesCommand, manageParallelBranchesCommand } from "./module-0177.mjs";
import { configureAllDeModel, setAllDeApiKey, manageAllDeProviders, getAllDeProvidersInsightsSummary, getAllDeModelQuotaChip, getAllDeModelCostProbe, manageAllDeTools, manageAllDeCommands, manageAllDeSkills, manageAllDePlugins, manageAllDeThemes, manageAllDeMarket, manageAllDeMemory, manageAllDeSubagents, manageAllDeSoftware, ocListSubagentProfiles, ocSetSubagentProfileEnabled, ocPickModelViaShared, allDeAttachContext, initAllDeToolFilter } from "./module-0161.mjs";
import { getSharedSoftwareManager } from "./software-manager.mjs";
import { testOpenAIModelsEndpoint } from "./module-0172.mjs";
import { bridgeNoticeText } from "./module-0113.mjs";
import { nativeHelperIfReady, ensureNativeHelper, spawnDetachedClean } from "./native-helper.mjs";


// extensions/allde/src/extension.ts
var extension_exports = {};

__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate
});

module.exports = __toCommonJS(extension_exports);

init_define_ALLDE_BUILD_INFO();


// extensions/allde/src/extension.ts
var vscode22 = __toESM(require("vscode"));


// extensions/allde/src/extension.ts
var activeBridge;

var activeWorkspaceHub;

function bridgeWorkspaceUri(relativePath) {
  const folder = (globalThis.__ocActiveFolder?.() ?? vscode22.workspace.workspaceFolders?.[0]);
  if (!folder) throw new Error("No workspace folder is open.");
  const normalized = relativePath.trim().replace(/\\/g, "/").replace(/^\.\//, "");
  if (!normalized || normalized === "." || normalized.startsWith("../") || normalized.includes("/../") || normalized.startsWith("/")) {
    throw new Error(`Invalid Bridge workspace path: ${relativePath}`);
  }
  return vscode22.Uri.joinPath(folder.uri, ...normalized.split("/").filter(Boolean));
}

function bridgeDiffSnippet(diff, filePath) {
  const lines = diff.split(/\r?\n/);
  let active = !filePath;
  const before = [];
  const after = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.startsWith("--- ")) {
      const oldPath = line.slice(4).replace(/^a\//, "");
      const next = lines[index + 1]?.startsWith("+++ ") ? lines[index + 1].slice(4).replace(/^b\//, "") : "";
      active = !filePath || oldPath === filePath || next === filePath;
      continue;
    }
    if (!active || line.startsWith("+++ ") || line.startsWith("@@") || line === "\\ No newline at end of file") continue;
    if (line.startsWith("-")) before.push(line.slice(1));
    else if (line.startsWith("+")) after.push(line.slice(1));
    else if (line.startsWith(" ")) {
      before.push(line.slice(1));
      after.push(line.slice(1));
    }
  }
  return { before: before.join("\n"), after: after.join("\n") };
}

// AllDe ae-fix27: 页面（网页类）放进侧栏等窄窗口时自动换行、去掉大边距。所有扩展网页统一注入一段窄宽样式。
var OC_NARROW_CSS = "@media (max-width: 600px) { html, body { overflow-x: hidden !important; } body { padding: 12px 10px 32px !important; } .hd-ic { display: none !important; } .search { margin: 0 !important; } pre, code { white-space: pre-wrap !important; word-break: break-word; } table { display: block; overflow-x: auto; max-width: 100%; } img, video, canvas, iframe { max-width: 100%; } input, select, textarea { max-width: 100% !important; box-sizing: border-box; } .hd { flex-wrap: wrap !important; gap: 8px; } .tabs { flex-wrap: wrap !important; overflow: visible !important; row-gap: 2px; } .tabs > button, .tabs > .tab { padding: 4px 8px !important; white-space: nowrap; } .search, .search input { width: 100% !important; box-sizing: border-box; } .toolbar { flex-wrap: wrap !important; } .toolbar > .search, .toolbar > select, .toolbar > label { flex: 1 1 100% !important; } .toolbar > select { width: 100% !important; } .bar, .row { flex-wrap: wrap !important; row-gap: 6px; } .item { flex-wrap: wrap !important; row-gap: 6px; } .item > .grow { flex: 1 1 100% !important; min-width: 0; } .item > .acts { margin-left: auto; } .name { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 6px; word-break: break-word; } .tag { white-space: normal !important; word-break: break-all; margin-left: 0 !important; } } @media (max-width: 600px) { .rv-bar { flex-wrap: wrap !important; row-gap: 4px; } .rv-tabs { flex: 1 1 100% !important; flex-wrap: wrap !important; overflow: visible !important; } .rv-ws { flex: 1 1 auto !important; width: auto !important; min-width: 0; } .rv-view { flex-direction: column !important; } .rv-side { width: auto !important; max-width: none !important; max-height: 35vh; border-right: 0 !important; border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,.25)); } .rv-editor { min-width: 0 !important; flex: 1 1 auto !important; } .rv-editor-head, .rv-subtabs { flex-wrap: wrap !important; row-gap: 4px; } .rv-name { min-width: 0 !important; flex: 1 1 100% !important; } .wk-tabs { flex-wrap: wrap !important; row-gap: 2px; } .wk-tab, .wk-tabs > button { flex: 0 0 auto !important; white-space: nowrap !important; } .wk-search { min-width: 0 !important; flex: 1 1 100% !important; } .tc-head { flex-wrap: wrap !important; row-gap: 4px; } .tc-head > h1 { white-space: nowrap !important; flex: 0 0 auto !important; } .tc-tabs { order: 5; flex: 1 1 100% !important; flex-wrap: wrap !important; overflow: visible !important; } .tc-tabs > button { white-space: nowrap; } }";
function ocInjectNarrowCss(html) {
  if (typeof html !== "string" || html.includes("oc-narrow-css")) return html;
  const m = /nonce="([^"]+)"/.exec(html);
  const tag = '<style id="oc-narrow-css"' + (m ? ' nonce="' + m[1] + '"' : "") + ">" + OC_NARROW_CSS + "</style>";
  const i = html.lastIndexOf("</head>");
  return i >= 0 ? html.slice(0, i) + tag + html.slice(i) : tag + html;
}
function ocPatchWebviewHtml(webview, panel) {
  if (!webview || webview.__ocNarrow) return;
  let proto = webview, d;
  while (proto && !(d = Object.getOwnPropertyDescriptor(proto, "html"))) proto = Object.getPrototypeOf(proto);
  if (d && d.set && d.get) {
    Object.defineProperty(webview, "html", { configurable: true, enumerable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, ocInjectNarrowCss(v)); } });
  }
  if (typeof webview.postMessage === "function" && !webview.__ocSafePost) {
    const origPost = webview.postMessage.bind(webview);
    let disposed = false;
    try { panel?.onDidDispose?.(() => { disposed = true; }); } catch {}
    try {
      Object.defineProperty(webview, "postMessage", {
        configurable: true,
        enumerable: true,
        value(msg) {
          if (disposed) return Promise.resolve(false);
          try { return Promise.resolve(origPost(msg)).catch(() => false); } catch { return Promise.resolve(false); }
        }
      });
      Object.defineProperty(webview, "__ocSafePost", { value: true });
    } catch {}
  }
  try { Object.defineProperty(webview, "__ocNarrow", { value: true }); } catch {}
}
function ocTrackWebviewPanel(panel, viewType, title) {
  try {
    if (!panel || typeof viewType !== "string" || !viewType) return;
    if (!(globalThis.__ocTrackedWebviewPanels instanceof Map)) {
      globalThis.__ocTrackedWebviewPanels = /* @__PURE__ */ new Map();
      globalThis.__ocTrackedWebviewSeq = 0;
    }
    const map = globalThis.__ocTrackedWebviewPanels;
    const entry = {
      viewType,
      title: String(title || panel.title || ""),
      viewColumn: Number.isInteger(panel.viewColumn) ? panel.viewColumn : 1,
      active: panel.active === true,
      visible: panel.visible === true,
      order: ++globalThis.__ocTrackedWebviewSeq
    };
    map.set(panel, entry);
    panel.onDidChangeViewState?.((e) => {
      const cur = map.get(panel);
      if (!cur) return;
      if (Number.isInteger(e.webviewPanel?.viewColumn)) cur.viewColumn = e.webviewPanel.viewColumn;
      cur.active = e.webviewPanel?.active === true;
      cur.visible = e.webviewPanel?.visible === true;
      if (cur.active) cur.order = ++globalThis.__ocTrackedWebviewSeq;
    });
    panel.onDidDispose?.(() => { map.delete(panel); });
  } catch {}
}
const OC_UPDATE_SIMPLE_PANEL_COMMANDS = {
  "allde.providers": "allde.manageProviders",
  "allde.tools": "allde.manageTools",
  "allde.commands": "allde.manageCommands",
  "allde.skills": "allde.manageSkills",
  "allde.plugins": "allde.managePlugins",
  "allde.market": "allde.openMarket",
  "allde.memory": "allde.openMemory",
  "allde.themes": "allde.manageThemes",
  "allde.subagents": "allde.manageSubagents",
  "allde.software": "allde.manageSoftware",
  "allde.usage": "allde.usage.show"
};
function ocCaptureOpenPanelsForUpdate() {
  const simplePanels = [];
  let activeViewType = "";
  let activeOrder = -1;
  const map = globalThis.__ocTrackedWebviewPanels instanceof Map ? globalThis.__ocTrackedWebviewPanels : null;
  if (map) {
    const entries = [...map.values()].sort((a, b) => (a.order || 0) - (b.order || 0));
    for (const e of entries) {
      if (e.active && (e.order || 0) >= activeOrder) {
        activeViewType = e.viewType;
        activeOrder = e.order || 0;
      }
      if (OC_UPDATE_SIMPLE_PANEL_COMMANDS[e.viewType]) {
        simplePanels.push({ viewType: e.viewType, viewColumn: e.viewColumn, active: e.active === true, order: e.order || 0 });
      }
    }
  }
  let automationWorkbench = null;
  let workAutomation = null;
  try { automationWorkbench = globalThis.__ocAutomationWorkbenchUpdateState?.capture?.() || null; } catch {}
  try { workAutomation = globalThis.__ocWorkAutomationUpdateState?.capture?.() || null; } catch {}
  return { simplePanels, automationWorkbench, workAutomation, activeViewType };
}
async function ocRestoreOpenPanelsAfterUpdate(vs, savedUi, outputLog) {
  if (!savedUi || typeof savedUi !== "object") return;
  const panels = savedUi.panels && typeof savedUi.panels === "object" ? savedUi.panels : null;
  if (panels) {
    try { await globalThis.__ocAutomationWorkbenchUpdateState?.restore?.(panels.automationWorkbench); } catch (e) { outputLog?.appendLine?.('[extension] restore automation-workbench panels failed: ' + (e?.message || e)); }
    try { await globalThis.__ocWorkAutomationUpdateState?.restore?.(panels.workAutomation); } catch (e) { outputLog?.appendLine?.('[extension] restore work-automation panels failed: ' + (e?.message || e)); }
    for (const item of Array.isArray(panels.simplePanels) ? panels.simplePanels : []) {
      const cmd = OC_UPDATE_SIMPLE_PANEL_COMMANDS[item?.viewType];
      if (!cmd) continue;
      try { await vs.commands.executeCommand(cmd); } catch {}
    }
    if (panels.activeViewType && globalThis.__ocTrackedWebviewPanels instanceof Map) {
      for (const [panel, meta] of globalThis.__ocTrackedWebviewPanels.entries()) {
        if (meta.viewType === panels.activeViewType) {
          try { panel.reveal(meta.viewColumn, false); } catch {}
          break;
        }
      }
    }
  }
  if (savedUi.workbench && typeof savedUi.workbench === "object") {
    try {
      await vs.commands.executeCommand("allde.chat.restoreUpdateUiSnapshot", savedUi.workbench);
    } catch (e) {
      outputLog?.appendLine?.('[extension] restore workbench UI snapshot failed: ' + (e?.message || e));
    }
  }
}
function ocInstallNarrowWebviewCss(vs) {
  const w = vs.window;
  if (!w || w.__ocNarrowInstalled) return;
  const create = w.createWebviewPanel.bind(w);
  w.createWebviewPanel = (...args) => { const p = create(...args); try { ocPatchWebviewHtml(p.webview, p); ocTrackWebviewPanel(p, args[0], args[1]); } catch {} return p; };
  const reg = w.registerWebviewPanelSerializer?.bind(w);
  if (reg) w.registerWebviewPanelSerializer = (viewType, ser) => reg(viewType, { ...ser, deserializeWebviewPanel: (panel, state) => { try { ocPatchWebviewHtml(panel.webview, panel); ocTrackWebviewPanel(panel, viewType, panel.title); } catch {} return ser.deserializeWebviewPanel(panel, state); } });
  try { Object.defineProperty(w, "__ocNarrowInstalled", { value: true }); } catch {}
}

// AllDe Data-Hub Settings Manager v2: 在设置中管理全局统一数据存储路径，安全确认防误触，切换路径自动搬迁全部数据并删除旧目录残留
function ocRegisterDataStorageManager(context, vs, output) {
  const fsMod = require("node:fs");
  const pathMod = require("node:path");
  const osMod = require("node:os");
  const cpMod = require("node:child_process");

  const samePath = (a, b) => {
    if (!a || !b) return false;
    const ra = pathMod.resolve(a), rb = pathMod.resolve(b);
    return process.platform === "win32" ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
  };
  const isSubPath = (parentDir, childDir) => {
    const rel = pathMod.relative(pathMod.resolve(parentDir), pathMod.resolve(childDir));
    return !!rel && !rel.startsWith("..") && !pathMod.isAbsolute(rel);
  };
  const getPointerFile = () => {
    if (process.env.ALLDE_DATA_POINTER_FILE) return process.env.ALLDE_DATA_POINTER_FILE;
    if (process.platform === "win32") {
      return pathMod.join(process.env.APPDATA || pathMod.join(osMod.homedir(), "AppData", "Roaming"), "AllDe", "data-location.json");
    }
    if (process.platform === "darwin") {
      return pathMod.join(osMod.homedir(), "Library", "Application Support", "AllDe", "data-location.json");
    }
    return pathMod.join(process.env.XDG_CONFIG_HOME || pathMod.join(osMod.homedir(), ".config"), "AllDe", "data-location.json");
  };
  const getDefaultRoot = () => {
    if (process.env.ALLDE_DEFAULT_DATA_ROOT) return process.env.ALLDE_DEFAULT_DATA_ROOT;
    if (process.platform === "win32") {
      return pathMod.join(process.env.LOCALAPPDATA || pathMod.join(osMod.homedir(), "AppData", "Local"), "AllDe", "Data");
    }
    if (process.platform === "darwin") {
      return pathMod.join(osMod.homedir(), "Library", "Application Support", "AllDe", "Data");
    }
    return pathMod.join(process.env.XDG_DATA_HOME || pathMod.join(osMod.homedir(), ".local", "share"), "AllDe", "Data");
  };
  const readPointer = () => {
    try {
      const f = getPointerFile();
      if (fsMod.existsSync(f)) return JSON.parse(fsMod.readFileSync(f, "utf8"));
    } catch {}
    return null;
  };
  const writePointer = (obj) => {
    const f = getPointerFile();
    fsMod.mkdirSync(pathMod.dirname(f), { recursive: true });
    const tmp = f + ".tmp-" + process.pid + "-" + Date.now();
    fsMod.writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\n", "utf8");
    try { fsMod.renameSync(tmp, f); } catch { fsMod.copyFileSync(tmp, f); try { fsMod.unlinkSync(tmp); } catch {} }
  };

  const defaultRoot = pathMod.resolve(getDefaultRoot());
  // activeAtBoot is the TRUE live Data Hub mounted by this running AllDe instance.
  const activeAtBoot = pathMod.resolve(process.env.ALLDE_DATA_ROOT || process.env.VSCODE_PORTABLE || defaultRoot);

  const getStagedRoot = () => {
    const ptr = readPointer();
    if (ptr && typeof ptr.dataRoot === "string" && ptr.dataRoot.trim()) {
      return pathMod.resolve(ptr.dataRoot.trim());
    }
    return activeAtBoot;
  };
  const settingValueForRoot = (rootDir) => samePath(rootDir, defaultRoot) ? "" : rootDir;

  let syncingSetting = false;
  let promptingUser = false;

  const updateSettingSilently = async (rootDir) => {
    const desired = settingValueForRoot(rootDir);
    const current = String(vs.workspace.getConfiguration("allde").get("data.storagePath", "") || "").trim();
    if ((desired === "" && current === "") || (desired && current && samePath(desired, current))) return;
    syncingSetting = true;
    try {
      await vs.workspace.getConfiguration("allde").update(
        "data.storagePath",
        desired || undefined,
        vs.ConfigurationTarget.Global
      );
    } catch {} finally {
      syncingSetting = false;
    }
  };

  // Sync displayed setting on startup to match active/staged Data Hub
  void updateSettingSilently(getStagedRoot());

  const validateCandidatePath = (rawInput) => {
    const trimmed = String(rawInput ?? "").trim();
    if (!trimmed) return { ok: true, targetRoot: defaultRoot };
    if (!pathMod.isAbsolute(trimmed)) {
      return { ok: false, reason: "请输入完整的绝对文件夹路径（例如 D:\\AllDe-Data），或留空以使用默认 C 盘目录。" };
    }
    const resolved = pathMod.resolve(trimmed);
    const parsed = pathMod.parse(resolved);
    if (parsed.root === resolved) {
      return { ok: false, reason: `不能直接将磁盘根目录（${resolved}）设为数据目录，请指定具体子文件夹（例如 ${pathMod.join(resolved, "AllDe-Data")}）。` };
    }
    if (process.platform === "win32" && !fsMod.existsSync(parsed.root)) {
      return { ok: false, reason: `磁盘盘符「${parsed.root}」不存在，请检查路径。` };
    }
    const forbidden = [
      osMod.homedir(),
      process.env.APPDATA,
      process.env.LOCALAPPDATA,
      process.env.SystemRoot,
      process.env.ProgramFiles,
      process.env["ProgramFiles(x86)"],
      process.env.APPDATA ? pathMod.join(process.env.APPDATA, "AllDe") : "",
      process.env.LOCALAPPDATA ? pathMod.join(process.env.LOCALAPPDATA, "AllDe") : ""
    ].filter(Boolean);
    for (const dir of forbidden) {
      if (samePath(resolved, dir)) {
        return { ok: false, reason: `不能将系统目录（${resolved}）直接设为 AllDe 数据目录，请选择专门的新建文件夹。` };
      }
    }
    if (fsMod.existsSync(pathMod.join(resolved, "AllDe.exe")) || fsMod.existsSync(pathMod.join(resolved, "resources", "app"))) {
      return { ok: false, reason: `不能将 AllDe 程序安装目录（${resolved}）设为数据目录，请选择独立的数据文件夹。` };
    }
    if (!samePath(resolved, activeAtBoot) && (isSubPath(activeAtBoot, resolved) || isSubPath(resolved, activeAtBoot))) {
      return { ok: false, reason: "新数据存储路径不能嵌套在当前数据目录内部或直接包含当前数据目录，请选择同级或其他盘的独立文件夹。" };
    }
    return { ok: true, targetRoot: resolved };
  };

  const triggerRelaunchAndMigrate = () => {
    try {
      const exe = process.execPath;
      const pid = process.ppid || process.pid;
      const waitScript = `const cp=require("child_process");const exe=${JSON.stringify(exe)};const pid=${Number(pid)};let n=0;const t=setInterval(()=>{n++;let alive=false;try{process.kill(pid,0);alive=true;}catch{}if(!alive||n>=30){clearInterval(t);const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;delete env.ALLDE_DATA_ROOT;delete env.VSCODE_PORTABLE;delete env.ALLDE_AUTOMATION_HOME;delete env.ALLDE_MULTICA_HOME;delete env.HARK_ASR_HOME;const c=cp.spawn(exe,[],{env,detached:true,stdio:"ignore",windowsHide:false});c.unref();process.exit(0);}},400);`;
      const launcher = cpMod.spawn(exe, ["-e", waitScript], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
        detached: true,
        stdio: "ignore",
        windowsHide: true
      });
      launcher.on("error", () => {});
      launcher.unref?.();
    } catch {}
    void vs.commands.executeCommand("workbench.action.quit");
  };

  const applyNewStoragePath = async (rawInput, { viaPicker = false } = {}) => {
    if (promptingUser) return;
    const prevStaged = getStagedRoot();
    const check = validateCandidatePath(rawInput);
    if (!check.ok) {
      await updateSettingSilently(prevStaged);
      void vs.window.showErrorMessage(`AllDe 数据存储路径无效：${check.reason}`);
      return;
    }
    const targetRoot = check.targetRoot;
    if (samePath(targetRoot, prevStaged)) {
      await updateSettingSilently(targetRoot);
      return;
    }

    let autoRestart = false;
    if (!viaPicker) {
      promptingUser = true;
      try {
        const pick = await vs.window.showWarningMessage(
          `确认将 AllDe 数据存储路径更改为「${targetRoot}」吗？重启后将自动把「${activeAtBoot}」中的全部对话、设置、密钥与规则搬迁至新目录，并彻底删除旧位置残留。`,
          "确认并立即重启",
          "确认（稍后手动重启）",
          "取消"
        );
        if (!pick || pick === "取消") {
          await updateSettingSilently(prevStaged);
          return;
        }
        autoRestart = pick === "确认并立即重启";
      } finally {
        promptingUser = false;
      }
    }

    try {
      fsMod.mkdirSync(targetRoot, { recursive: true });
    } catch (err) {
      await updateSettingSilently(prevStaged);
      void vs.window.showErrorMessage(`无法创建数据存储目录 ${targetRoot}：${err instanceof Error ? err.message : String(err)}`);
      return;
    }

    const existing = readPointer() || { version: 1 };
    const mergedSources = [];
    const pushSource = (entry) => {
      const kind = typeof entry === "string" ? "hub" : (entry?.kind || "hub");
      const p = typeof entry === "string" ? entry : entry?.path;
      if (!p || samePath(p, targetRoot)) return;
      if (!mergedSources.some((x) => x.kind === kind && samePath(x.path, p))) {
        mergedSources.push({ kind, path: pathMod.resolve(p) });
      }
    };
    // Always include the running process's live Data Hub + any previously un-migrated sources!
    pushSource({ kind: "hub", path: activeAtBoot });
    if (Array.isArray(existing.pendingMigration?.fromSources)) {
      for (const sItem of existing.pendingMigration.fromSources) pushSource(sItem);
    }

    const nextPointer = {
      ...existing,
      version: 1,
      dataRoot: targetRoot,
      defaultDataRoot: defaultRoot,
      updatedAt: new Date().toISOString()
    };
    if (mergedSources.length > 0) {
      nextPointer.pendingMigration = {
        fromSources: mergedSources,
        cleanOld: true,
        requestedAt: new Date().toISOString()
      };
    } else {
      delete nextPointer.pendingMigration;
    }

    try {
      writePointer(nextPointer);
    } catch (err) {
      await updateSettingSilently(prevStaged);
      void vs.window.showErrorMessage(`写入数据路径配置失败：${err instanceof Error ? err.message : String(err)}`);
      return;
    }

    await updateSettingSilently(targetRoot);
    output.appendLine(`[data-hub] 数据存储路径已更新：${activeAtBoot} -> ${targetRoot} (sources=${mergedSources.length}, cleanOld=true)`);

    if (samePath(targetRoot, activeAtBoot) && mergedSources.length === 0) {
      void vs.window.showInformationMessage(`已恢复为当前正在使用的数据目录「${activeAtBoot}」，无需迁移。`);
      return;
    }

    if (autoRestart) {
      triggerRelaunchAndMigrate();
      return;
    }

    const action = await vs.window.showInformationMessage(
      `AllDe 数据存储目录已设为「${targetRoot}」。重启后将自动把全部对话、设置、密钥与规则搬迁过去，并彻底删除旧目录「${activeAtBoot}」残留。`,
      "立即重启并完成迁移",
      "稍后手动重启"
    );
    if (action === "立即重启并完成迁移") {
      triggerRelaunchAndMigrate();
    }
  };

  let debounceTimer = null;
  context.subscriptions.push(
    vs.commands.registerCommand("allde.selectDataStoragePath", async () => {
      const current = getStagedRoot();
      let defaultUri;
      try { defaultUri = vs.Uri.file(current); } catch {}
      const picked = await vs.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        defaultUri,
        openLabel: "设为 AllDe 数据目录并迁移",
        title: "选择 AllDe 全局数据存储文件夹（自动迁移现有数据并删除旧位置残留）"
      });
      if (!picked || !picked[0]) return;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      await applyNewStoragePath(picked[0].fsPath, { viaPicker: true });
    }),
    vs.commands.registerCommand("allde.openDataStorageFolder", async () => {
      const target = fsMod.existsSync(getStagedRoot()) ? getStagedRoot() : activeAtBoot;
      try {
        await vs.env.openExternal(vs.Uri.file(target));
      } catch {}
    }),
    vs.workspace.onDidChangeConfiguration((event) => {
      if (syncingSetting || promptingUser) return;
      if (!event.affectsConfiguration("allde.data.storagePath")) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (syncingSetting || promptingUser) return;
        const val = vs.workspace.getConfiguration("allde").get("data.storagePath", "");
        void applyNewStoragePath(val, { viaPicker: false });
      }, 1500);
    }),
    { dispose() { if (debounceTimer) clearTimeout(debounceTimer); } }
  );
}

/* impl-remote-20261210: ClientWatch (CursorWeb lifeline 思路)。web-shim 等远程宿主里，浏览器页面关掉后 VS Code server
   会把扩展宿主留到重连宽限结束，deactivate 不会被调用，Bridge 隧道就一直对公网开着。这里每隔一段时间做一次必须由
   界面应答的往返（setContext 在工作台渲染进程执行，结果经 RPC 回来；页面不在时这次调用一直挂起），计时在扩展宿主
   （Node）里，不受浏览器后台标签页定时器节流影响；页面那头 overlay/web.js 持有 Web Locks 防止标签页被冻结误判。
   超过 allde.bridge.clientGoneStopSeconds 秒（默认 300，0 = 不检测）没有应答就停 Bridge；页面回来且是我们停的、
   allde.bridge.clientGoneRestart 为 true（默认）时自动再启动。桌面窗口（非远程、非 Web）里不启用。 */
function ocRegisterClientWatch(bridge, output2, manualIntent) {
  const vs = vscode22;
  const remote = !!vs.env.remoteName || (vs.UIKind && vs.env.uiKind === vs.UIKind.Web);
  if (!remote) return { dispose() {} };
  const log = (s) => { try { output2.appendLine("[client-watch] " + s); } catch {} };
  const cfg = () => vs.workspace.getConfiguration("allde");
  const goneAfterMs = () => { const n = Number(cfg().get("bridge.clientGoneStopSeconds", 300)); return Number.isFinite(n) && n > 0 ? n * 1000 : 0; };
  let lastOk = Date.now(), inflight = false, gone = false, autoStopped = false, timer = null, everyMs = 0, disposed = false;
  const bridgeState = () => { try { return bridge.getStatus?.()?.state ?? bridge.state; } catch { return bridge.state; } };
  const onGone = async (limit) => {
    const st = bridgeState();
    if (st !== "running" && st !== "starting") { log(`页面 ${Math.round(limit / 1000)} 秒没有应答；Bridge 未运行，无需处理`); return; }
    autoStopped = { intent: manualIntent() };
    log(`页面关闭或断开超过 ${Math.round(limit / 1000)} 秒，自动停止 Bridge 隧道（页面回来后自动恢复）`);
    try { await bridge.stop(); } catch (error) { log("停止失败：" + (error instanceof Error ? error.message : String(error))); }
  };
  const onBack = async () => {
    log("页面已重新连上");
    if (!autoStopped || disposed || autoStopped.intent !== manualIntent() || globalThis.__ocUpdatingShutdown) return;
    autoStopped = false;
    if (cfg().get("bridge.clientGoneRestart", true) === false) return;
    const st = bridgeState();
    if (st === "running" || st === "starting") return;
    log("恢复之前自动停止的 Bridge");
    try { await bridge.start(); } catch (error) { log("恢复失败：" + (error instanceof Error ? error.message : String(error))); }
  };
  const tick = () => {
    const limit = goneAfterMs();
    if (!limit) { lastOk = Date.now(); if (gone) { gone = false; } }
    else if (!gone && Date.now() - lastOk > limit) { gone = true; void onGone(limit); }
    if (inflight) return;
    inflight = true;
    Promise.resolve(vs.commands.executeCommand("setContext", "allde.clientAlive", true)).then(() => {
      lastOk = Date.now();
      if (gone) { gone = false; void onBack(); }
    }, () => {}).finally(() => { inflight = false; });
  };
  const schedule = () => {
    const limit = goneAfterMs();
    const next = limit ? Math.min(15000, Math.max(1000, Math.floor(limit / 4))) : 15000;
    if (timer && next === everyMs) return;
    if (timer) clearInterval(timer);
    everyMs = next; timer = setInterval(tick, next); timer.unref?.();
  };
  schedule(); tick();
  const sub = vs.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("allde.bridge.clientGoneStopSeconds")) { lastOk = Date.now(); schedule(); } });
  log(`已启用（${vs.env.remoteName || "web"}）：${Math.round(goneAfterMs() / 1000) || "不"}秒无应答停 Bridge`);
  return { dispose() { disposed = true; if (timer) clearInterval(timer); timer = null; try { sub.dispose(); } catch {} } };
}

import { registerAntigravity } from "./antigravity-acp.mjs";
import { onProviderQuotaChanged, pollArenaPoolChangesAsync as ocPollArenaPoolChangesAsync } from "./provider-insights.mjs"; // hark-quota-chip-20261214
async function activate(context) {
  try { ocInstallNarrowWebviewCss(vscode22); } catch (e) { console.warn("[AllDe] narrow css install failed", e); }
  const rawOutput2 = vscode22.window.createOutputChannel("AllDe");
  const output2 = new Proxy(rawOutput2, {
    get(target, prop, receiver) {
      if (prop === "appendLine" || prop === "append" || prop === "replace" || prop === "clear" || prop === "dispose") {
        return (...args) => { try { return target[prop](...args); } catch {} };
      }
      const val = Reflect.get(target, prop, receiver);
      return typeof val === "function" ? val.bind(target) : val;
    }
  });
  let updateInFlight = false;
  const handoffDir = () => (context.storageUri || context.globalStorageUri).fsPath;
  const updateScope = () => JSON.stringify([process.execPath, vscode22.workspace.workspaceFile?.toString(),
    ...(vscode22.workspace.workspaceFolders || []).map(folder => folder.uri.toString())]);
  const updateDelay = ms => new Promise(resolve => setTimeout(resolve, ms));
  try { ocRegisterDataStorageManager(context, vscode22, output2); } catch (e) { output2.appendLine("[data-hub] init failed: " + (e?.message || e)); }
  // AllDe: 模型供应商先于耗时的初始化注册，否则启动后模型选择器会长时间显示 0 个模型
  const apiModelProvider = new AllDeLanguageModelProvider(context, "api");
  context.subscriptions.push(
    apiModelProvider,
    vscode22.lm.registerLanguageModelChatProvider("allde", apiModelProvider)
  );
  // 合并同一批额度变化，避免每个账号分别触发全窗口刷新。
  {
    let ocQuotaTimer;
    const ocQuotaOff = onProviderQuotaChanged(() => {
      if (ocQuotaTimer) return;
      ocQuotaTimer = setTimeout(() => {
        ocQuotaTimer = void 0;
        void Promise.resolve(vscode22.commands.executeCommand("allde.quotaChip.invalidate")).catch(() => void 0);
      }, 500);
    });
    context.subscriptions.push({ dispose: () => { ocQuotaOff(); if (ocQuotaTimer) clearTimeout(ocQuotaTimer); } });
  }
  // hark-quota-adapt-20261215: 按用户要求删掉窗口最底部状态栏右侧（Tab AI 左边）的「号池 x/y」项（allde.arenaPool）。
  //   输入框上方「上下文」那一行（没有对话时）的号池显示不在这里，保留不动。
  // 只比较本地文件签名，变动时加快采样，稳定后恢复低频。
  {
    let timer, activeUntil = 0, disposed = false;
    const checkPools = async () => {
      try { if (await ocPollArenaPoolChangesAsync()) activeUntil = Date.now() + 30000; } catch {}
      if (disposed) return;
      timer = setTimeout(() => { void checkPools(); }, Date.now() < activeUntil ? 2500 : 10000);
      timer.unref?.();
    };
    timer = setTimeout(() => { void checkPools(); }, 4000);
    timer.unref?.();
    context.subscriptions.push({ dispose: () => { disposed = true; clearTimeout(timer); } });
  }
  // antigravity-acp-20261213: 内置「反重力」组，由官方 agy acp 执行（见 antigravity-acp.mjs）
  try { registerAntigravity(context, output2); } catch (e) { output2.appendLine("[antigravity] 初始化失败：" + (e?.message || e)); }
  registerSkillCenter(context, output2);
  const externalMcp = new ExternalMcpCenter(context, output2);
  // Optional defaults must not abort activation before Bridge commands exist.
  // Keep failures visible; do not reset configuration or bypass tool guards.
  await initializeBundledDefaults(context,externalMcp.catalog,bundledSkillsDirectory,message=>output2.appendLine(message)).catch(error => {
    const detail = error instanceof Error ? error.message : String(error);
    output2.appendLine('[defaults] initialization failed; continuing Bridge activation: ' + detail);
    void vscode22.window.showWarningMessage('AllDe 默认组件初始化失败：' + detail + '。Bridge 将继续初始化；请在输出面板查看详情。');
  });
  const ideToolBroker = new IdeToolBroker();
  const automation = createAutomationService(context, vscode22);
  await automation.initialize().catch(error => {
    output2.appendLine('[automation] ' + error.message);
    void vscode22.window.showWarningMessage('规则数据未初始化：' + error.message + '。原数据不会被重置，工作区操作将保持受限。');
  });
  const bridge = new BridgeManager(context, output2, ideToolBroker, externalMcp.catalog, automation);
  // Track the user's intent separately from tunnel cleanup and transient network
  // state. A delayed startup must not undo a subsequent Stop or endpoint change.
  let manualIntent = 0;
  const persistentBridge = () => vscode22.workspace.getConfiguration('allde.bridge').get('persistentMode', false) === true;
  const stopping = () => bridge.disposed || bridge.stopPromise || bridge.stoppingResources;
  const bridgeWaitReason = () => {
    if (stopping() || bridge.startPromise || bridge.ocPrimaryStarting || bridge.state === 'starting') return 'MCP 正在切换连接';
    const now = Date.now();
    let activeFgCmds = 0;
    for (const command of ideToolBroker.terminalManager.states.values()) {
      if (command.status === 'running' && command.background !== true && !command.job && !(command.timeoutAt && now >= command.timeoutAt)) {
        activeFgCmds++;
      }
    }
    if (activeFgCmds) return `前台终端命令尚未结束（${activeFgCmds} 个）`;
    if (bridge.dispatcher.executingForUpdate) return `MCP/内置工具正在执行（${bridge.dispatcher.executingForUpdate} 个）`;
    if (bridge.mcpTransport.hasUpdateWork()) return '外部 MCP 调用尚未结束或结果待领取';
    const queues = bridge.getConcurrencyStatus();
    return queues.waiting || queues.external.waiting || queues.external.active ? `仍有工具在队列中（排队 ${queues.waiting + queues.external.waiting}，外部活跃 ${queues.external.active}）` : '';
  };
  const bridgeStateForUpdate = savedAt => {
    const activeExtras = [...(bridge.ocExtraExits?.entries?.() ?? [])]
      .filter(([, s]) => s && (s.state === 'running' || s.state === 'starting' || s.state === 'reconnecting'))
      .map(([p]) => p);
    const activeStates = bridge.state === 'running' || bridge.state === 'reconnecting' || bridge.state === 'starting' || Boolean(bridge.startPromise);
    const listening = !stopping() && activeStates && (bridge.mcpTransport.isListening() || bridge.state === 'starting' || Boolean(bridge.startPromise));
    const primaryOn = listening && !bridge.ocPrimaryOff;
    const wasRunning = listening && (primaryOn || activeExtras.length > 0);
    return { savedAt, wasRunning, primaryOn, provider: bridge.tunnelProvider, configuredProvider: bridge.readTunnelProvider(), extraExits: activeExtras };
  };
  registerAutomationWorkbench(context, bridge, output2);
  // 工作（看板）与自动化（定时运行，关闭时经 Windows 计划任务唤起）；见 docs/work-and-automations.md
  try { registerWorkAndAutomations(context, bridge, output2); } catch (error) { output2.appendLine('[work] 初始化失败：' + (error instanceof Error ? error.message : String(error))); }
  externalMcp.attachBridge(bridge);
  activeBridge = bridge;
  const performanceItem=vscode22.window.createStatusBarItem(vscode22.StatusBarAlignment.Left,10);
  performanceItem.name='AllDe AI scheduling';performanceItem.command='allde.bridge.showConcurrency';
  let lastPerfTooltip = "";
  const updatePerformance=()=>{const c=bridge.getConcurrencyStatus();const chatActive=Math.max(0,Number(globalThis.__ocChatUpdateBridge?.activeCount?.())||0);const aiActive=Math.max(chatActive,c.active)+c.external.active;const text=`$(pulse) AI ${aiActive} | 队列 ${c.waiting+c.external.waiting}`;if(performanceItem.text!==text)performanceItem.text=text;const tip=`对话运行中 ${chatActive}; 内置工具 ${c.active}/${c.limit}; 外部 ${c.external.active}/${c.external.limit}; 最近排队 ${c.lastTiming.queueWaitMs||0}ms / 执行 ${c.lastTiming.executionMs||0}ms`;if(lastPerfTooltip!==tip){lastPerfTooltip=tip;performanceItem.tooltip=tip;}};
  globalThis.__ocUpdatePerformanceStatusBar=updatePerformance;
  updatePerformance();performanceItem.show();const performanceTimer=setInterval(updatePerformance,1500);performanceTimer.unref?.();
  context.subscriptions.push(performanceItem,{dispose(){clearInterval(performanceTimer);if(globalThis.__ocUpdatePerformanceStatusBar===updatePerformance)delete globalThis.__ocUpdatePerformanceStatusBar;}},vscode22.commands.registerCommand('allde.bridge.showConcurrency',()=>{const c=bridge.getConcurrencyStatus();const chatActive=Math.max(0,Number(globalThis.__ocChatUpdateBridge?.activeCount?.())||0);const snap={...c,chatActive};output2.appendLine('[scheduler] '+JSON.stringify(snap));output2.show(true);return snap;}));
  const bridgeReady = bridge.initialize();
  const workspaceHub = new WorkspaceHubController(context, bridge, output2);
  activeWorkspaceHub = workspaceHub;
  // AllDe web-remote-20261122: /web/ 网页端（默认关闭；开关、地址、访问密码在 Bridge 页「网页端」）
  try { context.subscriptions.push(ocRegisterWebRemote(context, bridge, output2, apiModelProvider)); } catch (error) { output2.appendLine("[web-remote] 初始化失败：" + (error instanceof Error ? error.message : String(error))); }
  // hark-test-station-20261212: /lab/<令牌>/ 测试站（默认关闭；开关、地址、提示词在 Bridge 页「测试站」）
  try { context.subscriptions.push(ocRegisterTestStation(context, bridge, output2)); } catch (error) { output2.appendLine("[test-station] 初始化失败：" + (error instanceof Error ? error.message : String(error))); }
  // impl-remote-20261210：界面存活检测（只在远程/网页宿主里，例如 web-shim）：页面关掉或断开太久就停掉 Bridge 隧道
  try { context.subscriptions.push(ocRegisterClientWatch(bridge, output2, () => manualIntent)); } catch (error) { output2.appendLine("[client-watch] 初始化失败：" + (error instanceof Error ? error.message : String(error))); }
  // floatball-20261125：悬浮球对话面板（窗口在主进程 allde-floatball.mjs，页面 / 接口在 floatball.mjs）
  try { context.subscriptions.push(ocRegisterFloatBall(context, output2)); } catch (error) { output2.appendLine("[floatball] 初始化失败：" + (error instanceof Error ? error.message : String(error))); }
  context.subscriptions.push(createLocalAssistantSourceLink(context, { bridge, workspaceHub, trusted: () => vscode22.workspace.isTrusted, log: message => output2.appendLine(message) }));
  const runtime = new RuntimeClient(
    context,
    output2,
    ideToolBroker,
    (name, args, ownerId, signal, toolInvocationToken, nativeSession) => bridge.dispatchChatTool(name, args, ownerId, signal, toolInvocationToken, nativeSession),
    automation
  );
  // hark-turn-cost-20261214: 对话 token 后面「实际消耗」读额度用（module-0177 在每轮开始 / 运行中 / 结束后调用）
  globalThis.__alldeCostProbe = (runtimeModel, opts) => getAllDeModelCostProbe(context, runtimeModel, opts);
  const branchStore = new BranchStateStore(context, output2);
  try {
    const swMgr = getSharedSoftwareManager();
    swMgr.startWatchers();
    context.subscriptions.push({ dispose: () => swMgr.dispose() });
  } catch (error) {
    output2.appendLine("[software] 初始化失败：" + (error instanceof Error ? error.message : String(error)));
  }
  const selfControlHost = createAllDeSelfControlHost({
    vscode: vscode22,
    context,
    bridge,
    service: automation,
    pluginsApi: { listAiSkills, setAiSkillEnabled, listAiPlugins, setAiPluginEnabled }
  });
  try {
    context.subscriptions.push(vscode22.lm.registerTool("allde_control_confirm", {
      prepareInvocation(o) {
        const i = o?.input || {};
        const title = String(i.title || "确认修改 AllDe 配置");
        const md = new vscode22.MarkdownString(String(i.markdown || ""));
        md.supportThemeIcons = true;
        return {
          invocationMessage: title,
          confirmationMessages: { title, message: md }
        };
      },
      invoke() {
        return new vscode22.LanguageModelToolResult([new vscode22.LanguageModelTextPart("__OC_CONTROL_ALLOWED__")]);
      }
    }));
  } catch (error) {
    output2.appendLine("[control-confirm] 注册对话内联审批工具失败：" + (error instanceof Error ? error.message : String(error)));
  }
  const aiBusHost = createAllDeAiBus({
    vscode: vscode22,
    bridge,
    service: automation,
    defaultWorkspace: () => (globalThis.__ocActiveFolder?.() ?? vscode22.workspace.workspaceFolders?.[0])?.uri?.fsPath || ""
  });
  context.subscriptions.push(
    vscode22.commands.registerCommand("allde.control.resolvePrompt", (arg) => selfControlHost.resolveControlPrompt(arg || {})),
    vscode22.commands.registerCommand("allde.control.activePrompts", () => selfControlHost.getActiveControlPrompts()),
    vscode22.commands.registerCommand("allde.aiBus.listSessions", (surface) => aiBusHost.listAllSessions(typeof surface === "string" ? surface : "")),
    vscode22.commands.registerCommand("allde.aiBus.execute", (args, ctx) => aiBusHost.execute(args || {}, ctx || {})),
    vscode22.commands.registerCommand("allde.aiBus.openSession", (target) => aiBusHost.openSession(target))
  );
  const participant = registerAllDeNativeChat(context, runtime, output2, {
    allde: apiModelProvider
  }, branchStore, bridge);
  const customAgentDiscoveryCts = new vscode22.CancellationTokenSource();
  context.subscriptions.push(
    output2,
    automation,
    ideToolBroker,
    externalMcp,
    bridge,
    workspaceHub,
    runtime,
    branchStore,
    participant,
    customAgentDiscoveryCts,
    vscode22.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("allde.model")) apiModelProvider.refresh();
    }),
    // AllDe: 提供商列表或密钥变化时刷新模型选择器
    vscode22.commands.registerCommand("allde.providers.refreshModels", () => apiModelProvider.refresh()),
    context.secrets.onDidChange((event) => {
      if (String(event?.key || "").startsWith("allde.provider.")) apiModelProvider.refresh();
    }),
    vscode22.commands.registerCommand("allde.configureModel", async () => {
      const changed = await configureAllDeModel(context);
      if (changed) {
        apiModelProvider.refresh();
        await vscode22.window.showInformationMessage("AllDe model configuration saved.");
      }
    }),
    vscode22.commands.registerCommand("allde.setApiKey", () => setAllDeApiKey(context)),
    (initAllDeToolFilter(context), vscode22.commands.registerCommand("allde.manageTools", () => manageAllDeTools(context))),
    vscode22.commands.registerCommand("allde.manageCommands", () => manageAllDeCommands(context)),
    vscode22.commands.registerCommand("allde.manageSkills", () => manageAllDeSkills(context)),
    vscode22.commands.registerCommand("allde.managePlugins", () => manageAllDePlugins(context)),
    vscode22.commands.registerCommand("allde.manageThemes", (tab) => manageAllDeThemes(context, typeof tab === "string" ? tab : void 0)),
    vscode22.commands.registerCommand("allde.openMarket", (tab, opts) => manageAllDeMarket(context, typeof tab === "string" ? tab : void 0, opts && typeof opts === "object" ? opts : void 0)),
    // AllDe memory-step01: 记忆库窗口
    vscode22.commands.registerCommand("allde.openMemory", () => manageAllDeMemory(context)),
    // AllDe subagent-window-20261218: 子代理窗口 + 输入框子代理下拉的简单开关 + 运行时读取已启用的子代理 / 模型工具
    vscode22.commands.registerCommand("allde.manageSubagents", () => manageAllDeSubagents(context)),
    vscode22.commands.registerCommand("allde.manageSoftware", () => manageAllDeSoftware(context)),
    vscode22.commands.registerCommand("allde.subagentProfiles.list", (full, routes, profileEnabled) => ocListSubagentProfiles(full === true || full === "full", routes, profileEnabled)),
    vscode22.commands.registerCommand("allde.subagentProfiles.setEnabled", (id, on) => ocSetSubagentProfileEnabled(String(id ?? ""), on !== false)),
    vscode22.commands.registerCommand("allde.attachContext", () => allDeAttachContext(context)),
    vscode22.commands.registerCommand("allde.manageProviders", async () => {
      await manageAllDeProviders(context, () => apiModelProvider.refresh());
    }),
    vscode22.commands.registerCommand("allde.providers.insightsSummary", async (force) => {
      return getAllDeProvidersInsightsSummary(context, !!force);
    }),
    // hark-quota-chip-20261214: 对话输入框额度指示读取所选模型（AllDe 模型 id）的额度精简视图；没有额度信息返回 null
    vscode22.commands.registerCommand("allde.providers.quotaForModel", async (modelId, force, requestId, sessionResource) => {
      try {
        const id = typeof modelId === "string" ? modelId.trim() : "";
        if (!id || /oc-duty:/.test(id)) return null;
        const runtime = await apiModelProvider.resolveRuntimeModel(id);
        return await getAllDeModelQuotaChip(context, runtime, { force: !!force, requestId: typeof requestId === "string" ? requestId : "", sessionResource: typeof sessionResource === "string" ? sessionResource : "" });
      } catch {
        return null;
      }
    }),
    vscode22.commands.registerCommand("allde.branch.getGroupState", async (groupId) => {
      if (typeof groupId !== "string" || !groupId) return void 0;
      await branchStore.ensureLoaded();
      return branchStore.getState(groupId);
    }),
    vscode22.commands.registerCommand("allde.branch.adoptVariant", async (groupId, variantId) => {
      if (typeof groupId !== "string" || typeof variantId !== "string" || !groupId || !variantId) return;
      await branchStore.ensureLoaded();
      branchStore.adopt(groupId, variantId);
    }),
    vscode22.commands.registerCommand("allde.branch.setActiveVariant", async (groupId, variantId) => {
      if (typeof groupId !== "string" || typeof variantId !== "string" || !groupId || !variantId) return;
      await branchStore.ensureLoaded();
      branchStore.setActiveVariant(groupId, variantId);
    }),
    vscode22.commands.registerCommand("allde.pickMergeModel", async () => {
      const current = vscode22.workspace.getConfiguration("allde").get("multiModel.mergeModel", "");
      // AllDe model-picker-unify-20261218: 合并模型只用 Chat 的模型选择器（allde.chat.pickModel）
      const slash = String(current || "").indexOf("/");
      const shared = await ocPickModelViaShared(slash > 0 ? { vendor: current.slice(0, slash), id: current.slice(slash + 1) } : void 0, "\u591a\u6a21\u578b\u535a\u5f08 \u00b7 \u9009\u62e9\u5408\u5e76\u6a21\u578b");
      if (!shared) return;
      await vscode22.workspace.getConfiguration("allde").update("multiModel.mergeModel", `${shared.vendor}/${shared.id}`, vscode22.ConfigurationTarget.Global);
      await vscode22.window.showInformationMessage(`Merge model set to ${shared.name || shared.id} (${shared.vendor}/${shared.id})`);
    }),
    vscode22.commands.registerCommand("allde.pickBranchModels", async () => {
      // AllDe model-picker-unify-20261218: 一键分支模型用 Chat 模型选择器的多选模式（同一个组件），按勾选顺序作答
      const configuration = vscode22.workspace.getConfiguration("allde");
      const current = configuration.get("multiModel.branchModels", []);
      const currentList = Array.isArray(current) ? current.filter((item) => typeof item === "string") : [];
      const refs = currentList.map((s) => { const i = s.indexOf("/"); return i > 0 ? { vendor: s.slice(0, i), id: s.slice(i + 1) } : null; }).filter(Boolean);
      let picked;
      try {
        picked = await vscode22.commands.executeCommand("allde.chat.pickModel", { multi: true, current: refs, title: "\u591A\u6A21\u578B\u535A\u5F08 \u00B7 \u9009\u62E9\u4E00\u952E\u5206\u652F\u6A21\u578B" });
      } catch (err) {
        void vscode22.window.showErrorMessage("\u6253\u4E0D\u5F00\u6A21\u578B\u9009\u62E9\u5668\uFF1A" + (err?.message || err));
        return;
      }
      if (!Array.isArray(picked)) return;
      await configuration.update("multiModel.branchModels", picked.map((m) => `${m.vendor}/${m.id}`), vscode22.ConfigurationTarget.Global);
    }),
    vscode22.commands.registerCommand("allde.multiModel.applyBranch", async (info) => applyBranchWorktreeCommand(info, output2)),
    vscode22.commands.registerCommand("allde.multiModel.discardBranch", async (info) => discardBranchWorktreeCommand(info)),
    vscode22.commands.registerCommand("allde.multiModel.cleanupWorktrees", async () => cleanupBranchWorktreesCommand(context)),
    vscode22.commands.registerCommand("allde.multiModel.cancelParallelBranches", async (batchId, abandon) => cancelParallelBranchesCommand(typeof batchId === "string" ? batchId : void 0, abandon === true, output2)),
    vscode22.commands.registerCommand("allde.multiModel.manageParallelBranches", async () => manageParallelBranchesCommand(output2)),
    vscode22.commands.registerCommand("allde.testApiEndpoint", async (input = {}) => {
      const baseUrl = typeof input?.baseUrl === "string" ? input.baseUrl.trim() : "";
      const apiKey = typeof input?.apiKey === "string" ? input.apiKey.trim() : "";
      if (!baseUrl) return { ok: false, error: "Missing API endpoint URL." };
      return testOpenAIModelsEndpoint(baseUrl, apiKey, input.protocol, (diagnostic) => output2.appendLine(diagnostic));
    }),
    vscode22.commands.registerCommand("allde.selectSourceRepoFolder", async () => {
      const picked = await vscode22.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false, openLabel: "设为 AllDe 源码仓目录", title: "选择包含 allde/ 构建产物的 AllDe-Source 源码根目录" });
      const chosen = picked?.[0]?.fsPath;
      if (!chosen) return;
      await vscode22.workspace.getConfiguration("allde.update").update("sourceRepoPath", chosen, vscode22.ConfigurationTarget.Global);
      await context.globalState.update("allde.lastKnownSourceRepoRoot", chosen);
      void vscode22.window.showInformationMessage(`已记住 AllDe 源码仓目录：${chosen}`);
      return chosen;
    }),
    vscode22.commands.registerCommand("allde.warmupSyncExternal", () => true),
    vscode22.commands.registerCommand("allde.syncExternalRuntime", async (opts) => {
      const fsSync = require("node:fs"), pathSync = require("node:path"), osSync = require("node:os"), cryptoSync = require("node:crypto"), cpSync = require("node:child_process");
      const targetDir = pathSync.dirname(process.execPath);
      const isValidRepo = (dir) => {
        if (!dir || typeof dir !== "string") return false;
        try {
          const r = pathSync.resolve(dir.trim());
          return fsSync.existsSync(pathSync.join(r, "allde", "ALLDE-RELEASE.json"));
        } catch { return false; }
      };
      const discoverRepoRoot = () => {
        const DEFAULT_SOURCE_REPO = "E:\\AllDe-Source";
        const cfgPath = String(vscode22.workspace.getConfiguration("allde.update").get("sourceRepoPath", DEFAULT_SOURCE_REPO) || DEFAULT_SOURCE_REPO).trim();
        if (isValidRepo(cfgPath)) return pathSync.resolve(cfgPath);
        const lastKnown = context.globalState.get("allde.lastKnownSourceRepoRoot");
        if (isValidRepo(lastKnown)) return pathSync.resolve(String(lastKnown));
        if (isValidRepo(DEFAULT_SOURCE_REPO)) return pathSync.resolve(DEFAULT_SOURCE_REPO);
        const candidates = new Set();
        const addCand = (p) => { if (p && typeof p === "string") candidates.add(pathSync.resolve(p)); };
        for (const wf of vscode22.workspace.workspaceFolders ?? []) {
          let cur = wf?.uri?.fsPath;
          for (let d = 0; d < 4 && cur; d++) { addCand(cur); const par = pathSync.dirname(cur); if (par === cur) break; cur = par; }
        }
        addCand(pathSync.resolve(targetDir, "..", "AllDe-Source"));
        addCand(pathSync.resolve(targetDir, ".."));
        const home = osSync.homedir();
        for (const sub of ["AllDe-Source", "Desktop/AllDe-Source", "Documents/AllDe-Source", "source/AllDe-Source", "code/AllDe-Source"]) addCand(pathSync.join(home, sub));
        if (process.platform === "win32") {
          for (const ch of "DEFGHIJKLMNOPQRSTUVWXYZC") {
            if (!fsSync.existsSync(ch + ":\\")) continue;
            for (const sub of ["AllDe-Source", "allde-source", "code\\AllDe-Source", "Projects\\AllDe-Source", "dev\\AllDe-Source", "src\\AllDe-Source"]) {
              addCand(`${ch}:\\${sub}`);
            }
          }
        }
        let best = "", bestTs = -1;
        for (const c of candidates) {
          if (!isValidRepo(c)) continue;
          let ts = 0;
          try {
            ts = fsSync.statSync(pathSync.join(c, "allde", "ALLDE-RELEASE.json")).mtimeMs;
          } catch {}
          if (ts > bestTs) { bestTs = ts; best = c; }
        }
        return best;
      };
      let wsFolder = (opts && typeof opts.wsFolder === "string" && isValidRepo(opts.wsFolder)) ? pathSync.resolve(opts.wsFolder) : discoverRepoRoot();
      if (!wsFolder) {
        const pickBtn = await vscode22.window.showWarningMessage("未找到包含 allde 打包产物的源码目录（需先运行 打包.cmd）。是否手动选择源码目录？", { modal: true }, "选择源码仓目录…");
        if (pickBtn !== "选择源码仓目录…") return;
        const manual = await vscode22.commands.executeCommand("allde.selectSourceRepoFolder");
        if (!manual || !isValidRepo(String(manual))) {
          if (manual) void vscode22.window.showErrorMessage(`目录 ${manual} 下缺少 allde\\ALLDE-RELEASE.json，请先运行 打包.cmd。`);
          return;
        }
        wsFolder = pathSync.resolve(String(manual));
      }
      void context.globalState.update("allde.lastKnownSourceRepoRoot", wsFolder);
      let abortUpdate;
      try {
        const fsp = fsSync.promises;
        const norm = (p) => process.platform === "win32" ? pathSync.resolve(p).toLowerCase() : pathSync.resolve(p);
        const notLinked = async (file) => { const parent = pathSync.dirname(file); if (parent !== file) await notLinked(parent); try { if ((await fsp.lstat(file)).isSymbolicLink()) throw Error("更新路径不能是链接：" + file); } catch (e) { if (e.code !== "ENOENT") throw e; } };
        const sourceDir = pathSync.join(wsFolder, "allde");
        if (norm(targetDir) === norm(sourceDir)) {
          void vscode22.window.showInformationMessage("已是最新（当前运行目录即源码 allde 目录）");
          return;
        }
        const receiptFile = pathSync.join(sourceDir, "ALLDE-RELEASE.json"); await notLinked(receiptFile);
        const release = JSON.parse(await fsp.readFile(receiptFile, "utf8"));
        if (!Array.isArray(release?.files) || !release.files.length) throw Error("源码 allde\\ALLDE-RELEASE.json 清单不完整。");
        const installed = JSON.parse(await fsp.readFile(pathSync.join(targetDir, "ALLDE-RELEASE.json"), "utf8"));

        // 内存比对精确差异（新增 / 更新 / 移除 / 变更体积）
        const priorMap = new Map();
        for (const f of Array.isArray(installed?.files) ? installed.files : []) {
          const k = String(f?.path || f?.rel || "").replaceAll("\\", "/");
          if (k) priorMap.set(k, f);
        }
        const srcNames = new Set();
        let addedCount = 0, updatedCount = 0, removedCount = 0, changedBytes = 0;
        for (const f of release.files) {
          const k = String(f?.path || f?.rel || "").replaceAll("\\", "/");
          if (!k || k.toLowerCase() === "allde-release.json") continue;
          srcNames.add(k);
          const prev = priorMap.get(k);
          if (!prev) { addedCount++; changedBytes += Number(f.bytes) || 0; }
          else if (prev.sha256 !== f.sha256 || prev.bytes !== f.bytes) { updatedCount++; changedBytes += Number(f.bytes) || 0; }
        }
        for (const k of priorMap.keys()) {
          if (!srcNames.has(k) && k.toLowerCase() !== "allde-release.json") removedCount++;
        }

        const buildLabel = r => [String(r.sourceCommit || '').slice(0, 8), r.sourceDirty ? '含未提交修改' : ''].filter(Boolean).join(' · ');
        if (addedCount === 0 && updatedCount === 0 && removedCount === 0) {
          const label = buildLabel(installed);
          void vscode22.window.showInformationMessage(`当前程序${label ? `（${label}）` : ''}与源码包文件一致，无需重启。`);
          return;
        }

        const curCommit = buildLabel(installed);
        const srcCommit = buildLabel(release);
        const diffParts = [];
        if (updatedCount) diffParts.push(`更新 ${updatedCount} 个文件`);
        if (addedCount) diffParts.push(`新增 ${addedCount} 个`);
        if (removedCount) diffParts.push(`移除 ${removedCount} 个`);
        const sizeMb = changedBytes > 0 ? `（${(changedBytes / 1024 / 1024).toFixed(1)} MB）` : "";
        const diffText = (diffParts.join("，") || "清单变更") + sizeMb;
        const detail = [
          `当前路径：${targetDir}${curCommit ? ` (${curCommit})` : ""}`,
          `目标路径：${sourceDir}${srcCommit ? ` (${srcCommit})` : ""}`,
          `差异：${diffText}`,
          '自动保存当前对话与值守断点及 MCP 状态，极速替换变更文件并在重启后无缝续接。'
        ].join("\n");

        const btnUpdate = "立即更新";
        const pick = (opts && opts.skipConfirm === true)
          ? btnUpdate
          : await vscode22.window.showInformationMessage("更新到源码新版", { modal: true, detail }, btnUpdate, "更改源码路径…");
        if (pick === "更改源码路径…") {
          const chosen = await vscode22.commands.executeCommand("allde.selectSourceRepoFolder");
          if (chosen) return vscode22.commands.executeCommand("allde.syncExternalRuntime", { wsFolder: chosen });
          return;
        }
        if (pick !== btnUpdate) return;

        if (updateInFlight) return void vscode22.window.showInformationMessage('已有更新正在准备。');
        if (!vscode22.workspace.isTrusted || process.platform !== 'win32') throw Error('请在受信任的 Windows 桌面工作区更新。');
        const updaterSrc = pathSync.join(wsFolder, "scripts", "apply-live-update.cjs");
        await notLinked(updaterSrc);
        const updater = await fsp.readFile(updaterSrc, 'utf8');
        if (!updater.includes('--coordinated-update-v2')) throw Error('源码更新器版本过旧，未退出当前程序。');
        const chat = globalThis.__ocChatUpdateBridge;
        if (!chat?.beginDrain || !chat.verify) throw Error('Chat 断点服务未就绪，请稍后再试。');
        const checkWindow = async () => {
          if (await vscode22.commands.executeCommand('allde.chat.updateWindowCount') !== 1) throw Error('请仅保留当前 AllDe 窗口，避免中断其他窗口的工作。');
        };
        await checkWindow();
        if (updateInFlight) return;
        const scope = updateScope();
        const resumeFile = pathSync.join(handoffDir(), 'source-update-v2.json');
        const workDir = fsSync.mkdtempSync(pathSync.join(osSync.tmpdir(), 'allde-switch-'));
        const tmpWorker = pathSync.join(workDir, 'update.cjs');
        const marker = name => pathSync.join(workDir, name);
        let wroteResume = false, cancelled = false, watchdog;
        let restoreConfirmB64 = "", userSettingsPath = "";
        updateInFlight = true;
        abortUpdate = () => {
          if (cancelled) return;
          cancelled = true;
          clearTimeout(watchdog);
          try { fsSync.writeFileSync(marker('cancel'), '1', { flag: 'wx' }); } catch {}
          if (wroteResume) try { fsSync.rmSync(resumeFile, { force: true }); } catch {}
          globalThis.__ocUpdatingShutdown = false;
          globalThis.__ocSourceUpdateDraining = false;
          updateInFlight = false;
          chat.cancelDrain();
          void Promise.resolve(vscode22.commands.executeCommand('allde.chat.setSourceUpdateActive', false)).catch(() => {});
        };
        await Promise.resolve(vscode22.commands.executeCommand('allde.chat.setSourceUpdateActive', true)).catch(() => {});
        chat.beginDrain();
        await fsp.writeFile(tmpWorker, updater, { flag: 'wx' });

        try {
          if (context?.globalStorageUri?.fsPath) {
            userSettingsPath = pathSync.resolve(context.globalStorageUri.fsPath, "..", "..", "settings.json");
          }
          const winCfg = vscode22.workspace.getConfiguration("window");
          const inspected = winCfg.inspect("confirmBeforeClose");
          const effectiveConfirm = winCfg.get("confirmBeforeClose");
          if (effectiveConfirm && effectiveConfirm !== "never") {
            const prevSpec = { hadValue: inspected?.globalValue !== void 0, value: inspected?.globalValue };
            restoreConfirmB64 = Buffer.from(JSON.stringify(prevSpec), "utf8").toString("base64");
            await Promise.race([
              winCfg.update("confirmBeforeClose", "never", vscode22.ConfigurationTarget.Global),
              updateDelay(300)
            ]);
          }
        } catch {}

        const targetNorm = norm(targetDir);
        const findRunner = () => {
          const stdCands = [
            "C:\\Program Files\\nodejs\\node.exe",
            "C:\\Program Files (x86)\\nodejs\\node.exe"
          ];
          for (const c of stdCands) {
            try {
              const r = pathSync.resolve(c);
              if (fsSync.existsSync(r) && !norm(r).startsWith(targetNorm + pathSync.sep)) return { exe: r, isElectron: false };
            } catch {}
          }
          try {
            const w = cpSync.execFileSync("where.exe", ["node.exe"], { encoding: "utf8", windowsHide: true, timeout: 2000 });
            for (const line of String(w || "").split(/\r?\n/)) {
              if (!line.trim()) continue;
              const r = pathSync.resolve(line.trim());
              if (fsSync.existsSync(r) && !norm(r).startsWith(targetNorm + pathSync.sep)) return { exe: r, isElectron: false };
            }
          } catch {}
          const relExe = pathSync.join(sourceDir, "AllDe.exe");
          if (fsSync.existsSync(relExe)) return { exe: relExe, isElectron: true };
          return { exe: process.execPath, isElectron: /AllDe\.exe$/i.test(process.execPath) };
        };
        const runner = findRunner();
        const digest = cryptoSync.createHash('sha256').update(JSON.stringify(release)).digest('hex');
        const mainPid = Number(await Promise.resolve(vscode22.commands.executeCommand('allde.chat.mainProcessId')).catch(() => 0)) || 0;
        const waitPids = [...new Set([mainPid, process.ppid || 0, process.pid].filter(n => Number.isSafeInteger(n) && n > 0))];
        const helperExe = nativeHelperIfReady() || await Promise.race([ensureNativeHelper().catch(() => null), updateDelay(800).then(() => null)]);
        const workerArgs = [tmpWorker, '--source', sourceDir, '--target', targetDir, '--coordinated-update-v2', digest];
        if (waitPids.length) workerArgs.push('--wait-pids', waitPids.join(','));
        if (helperExe) workerArgs.push('--helper', helperExe);
        if (restoreConfirmB64) workerArgs.push('--restore-confirm-close', restoreConfirmB64);
        if (userSettingsPath) workerArgs.push('--settings-path', userSettingsPath);

        const cleanEnv = { ...process.env };
        for (const k of Object.keys(cleanEnv)) if (/^(VSCODE_|ELECTRON_)/i.test(k)) delete cleanEnv[k];
        if (runner.isElectron) cleanEnv.ELECTRON_RUN_AS_NODE = "1";
        let spawnedPid = await spawnDetachedClean(runner.exe, [...workerArgs, '--spawned-clean'], { cwd: osSync.tmpdir(), env: cleanEnv });
        if (!spawnedPid) {
          const child = cpSync.spawn(runner.exe, workerArgs, { cwd: osSync.tmpdir(), env: cleanEnv, detached: true, stdio: "ignore", windowsHide: true });
          await new Promise((resolve, reject) => { child.once('error', reject); child.once('spawn', resolve); });
          child.unref();
        }
        const go = await vscode22.window.withProgress({ location: vscode22.ProgressLocation.Notification, title: 'AllDe 更新到源码新版', cancellable: true }, async (progress, token) => {
          const deadline = Date.now() + 2 * 60e3;
          let lastMessage = '';
          const report = message => {
            if (lastMessage === message) return;
            lastMessage = message;
            output2.appendLine(`[update-fast] ${message}`);
            progress.report({ message });
          };
          const check = () => {
            if (Date.now() > deadline) throw Error(`更新准备超时，保留原版本。最后状态：${lastMessage}`);
            if (fsSync.existsSync(marker('failed'))) throw Error('更新器准备失败，请查看 allde-live-update.log。');
            if (!vscode22.workspace.isTrusted || updateScope() !== scope) throw Error('工作区已变化，请重新更新。');
          };
          report('1/2 · 正在校验并暂存变更文件…');
          while (!fsSync.existsSync(marker('ready'))) {
            if (token.isCancellationRequested) return false;
            check(); await updateDelay(80);
          }
          if (token.isCancellationRequested) return false;
          check();
          if (fsSync.readFileSync(marker('ready'), 'utf8') !== digest) throw Error('待切换的版本与确认的版本不一致。');

          report('2/2 · 正在保存对话断点并立即切换新版…');
          const pendingRequests = await Promise.resolve(vscode22.commands.executeCommand('allde.chat.capturePendingRequests')).catch(() => []);
          const uiWorkbenchPre = await Promise.resolve(vscode22.commands.executeCommand('allde.chat.captureUpdateUiSnapshot')).catch(() => null);
          globalThis.__ocSourceUpdateDraining = true;
          const preservedDuty = globalThis.__ocDuty?.prepareForUpdate?.({ detach: true }) || [];
          await chat.suspendForUpdate?.(preservedDuty);
          await Promise.resolve(globalThis.__ocAutomationWorkbenchUpdateState?.prepareForUpdate?.()).catch(() => {});
          const settleUntil = Date.now() + 5000;
          while (Date.now() < settleUntil && (chat.activeCount() > 0 || bridge.dispatcher.executingForUpdate > 0 || bridge.mcpTransport.hasUpdateWork())) {
            if (token.isCancellationRequested) return false;
            check(); await updateDelay(50);
          }
          await checkWindow(); check();
          if (token.isCancellationRequested) return false;
          globalThis.__ocUpdatingShutdown = true;
          let remainingSessions = await Promise.resolve(vscode22.commands.executeCommand('allde.chat.activeSessions', { includeQueued: true })).catch(() => []);
          const wbSettleUntil = Date.now() + 800;
          while (Array.isArray(remainingSessions) && remainingSessions.length > 0 && chat.activeCount() === 0 && Date.now() < wbSettleUntil) {
            await updateDelay(50);
            remainingSessions = await Promise.resolve(vscode22.commands.executeCommand('allde.chat.activeSessions', { includeQueued: true })).catch(() => []);
          }
          if (Array.isArray(remainingSessions) && remainingSessions.length > 0) {
            await Promise.resolve(vscode22.commands.executeCommand('allde.chat.cancelRemainingForUpdate')).catch(() => {});
            const cancelWaitUntil = Date.now() + 3500;
            while (Date.now() < cancelWaitUntil && chat.activeCount() > 0) {
              await updateDelay(50);
            }
          }
          const uiWorkbench = uiWorkbenchPre || await Promise.resolve(vscode22.commands.executeCommand('allde.chat.captureUpdateUiSnapshot')).catch(() => null);
          const uiPanels = ocCaptureOpenPanelsForUpdate();
          const preservedTasks = (() => {
            try { return bridge.dispatcher?.taskStore?.preserveForUpdateRestart?.() || null; } catch { return null; }
          })();
          await Promise.resolve(vscode22.commands.executeCommand('allde.chat.flushBeforeUpdateQuit')).catch(() => {});
          const turns = await chat.prepareForUpdate({ allowFallback: true });
          if (token.isCancellationRequested) return false;
          check();
          const savedAt = Date.now();
          const id = cryptoSync.randomUUID();
          const payload = { version: 2, id, scope, savedAt, packageId: release.packageId, sourceCommit: release.sourceCommit,
            bridge: bridgeStateForUpdate(savedAt),
            chat: { turns, ...(Array.isArray(pendingRequests) && pendingRequests.length ? { pendingRequests } : {}), savedAt },
            ...(preservedTasks ? { tasks: preservedTasks } : {}),
            ui: { panels: uiPanels, workbench: uiWorkbench, savedAt } };
          fsSync.mkdirSync(pathSync.dirname(resumeFile), { recursive: true });
          const tmp = resumeFile + '.' + cryptoSync.randomUUID();
          try {
            fsSync.writeFileSync(tmp, JSON.stringify(payload), { flag: 'wx', mode: 0o600, flush: true });
            fsSync.renameSync(tmp, resumeFile); wroteResume = true;
          } finally { fsSync.rmSync(tmp, { force: true }); }
          globalThis.__ocFlushCanvasConsoleSync?.();
          globalThis.__ocFlushLearnedContext?.();
          globalThis.__ocDuty?.prepareForUpdate?.();
          if (token.isCancellationRequested) return false;
          fsSync.writeFileSync(marker('go.tmp'), JSON.stringify({ digest, id }), { flag: 'wx', flush: true });
          fsSync.renameSync(marker('go.tmp'), marker('go'));
          output2.appendLine(`[extension] verified source update handoff: paused=${turns.length} bridge=${payload.bridge.wasRunning}`);
          return true;
        });
        if (!go) { abortUpdate(); return; }
        // If a close prompt is vetoed, unfreeze the original host. Never force a quit.
        watchdog = setTimeout(() => {
          abortUpdate();
          void vscode22.window.showWarningMessage('窗口未退出，已取消版本切换。');
        }, 60000);
        watchdog.unref?.();
        await vscode22.commands.executeCommand("workbench.action.quit");
      } catch (error) {
        abortUpdate?.();
        void vscode22.window.showErrorMessage("更新失败：" + (error?.message || String(error)));
      }
    }),
    vscode22.commands.registerCommand("allde.restartRuntime", async () => {
      try {
        const hello = await runtime.restart();
        await vscode22.window.showInformationMessage(
          `AllDe Runtime restarted \xB7 pid ${hello.pid} \xB7 protocol ${hello.protocolVersion} \xB7 ${hello.tools.length} tools`
        );
      } catch (error2) {
        await vscode22.window.showErrorMessage(`Failed to restart AllDe Runtime: ${error2 instanceof Error ? error2.message : String(error2)}`);
      }
    }),
    vscode22.commands.registerCommand("allde.showRuntimeStatus", async () => {
      try {
        const hello = await runtime.hello();
        await vscode22.window.showInformationMessage(
          `AllDe Runtime connected \xB7 pid ${hello.pid} \xB7 protocol ${hello.protocolVersion} \xB7 ${hello.tools.length} tools`
        );
      } catch (error2) {
        await vscode22.window.showErrorMessage(`AllDe Runtime unavailable: ${error2 instanceof Error ? error2.message : String(error2)}`);
      }
    }),
    vscode22.commands.registerCommand("allde.openChat", async () => {
      await vscode22.commands.executeCommand("workbench.action.chat.open");
      await vscode22.commands.executeCommand("_allde.bridge.showChat");
    }),
    vscode22.commands.registerCommand("allde.bridge.openSession", async () => {
      await vscode22.commands.executeCommand("workbench.action.chat.open");
      await vscode22.commands.executeCommand("_allde.bridge.showSession");
    }),
    vscode22.commands.registerCommand("allde.bridge.getStatus", async () => {
      await bridgeReady;
      return bridge.getStatus();
    }),
    vscode22.commands.registerCommand("allde.bridge.getTaskSummary", async (lastRevision) => {
      await bridgeReady;
      return bridge.getTaskSummary(lastRevision);
    }),
    vscode22.commands.registerCommand("allde.bridge.openResource", async (value) => {
      const input = value && typeof value === "object" ? value : {};
      if (typeof input.path !== "string") throw new Error("Bridge resource path is required.");
      const uri = bridgeWorkspaceUri(input.path);
      if (input.folder === true) {
        await vscode22.commands.executeCommand("revealInExplorer", uri);
        return;
      }
      const line = typeof input.line === "number" && input.line > 0 ? input.line : 1;
      const column = typeof input.column === "number" && input.column > 0 ? input.column : 1;
      const position = new vscode22.Position(line - 1, column - 1);
      await vscode22.window.showTextDocument(uri, { preview: true, selection: new vscode22.Range(position, position) });
    }),
    vscode22.commands.registerCommand("allde.bridge.openDiff", async (value) => {
      const input = value && typeof value === "object" ? value : {};
      if (typeof input.diff !== "string" || !input.diff.trim()) throw new Error("Bridge diff content is required.");
      const filePath = typeof input.path === "string" ? input.path : void 0;
      const snippet = bridgeDiffSnippet(input.diff, filePath);
      const before = await vscode22.workspace.openTextDocument({ content: snippet.before });
      const after = await vscode22.workspace.openTextDocument({ content: snippet.after });
      await vscode22.commands.executeCommand("vscode.diff", before.uri, after.uri, `${filePath ?? "Bridge edit"} \xB7 Before \u2194 After`, { preview: true });
    }),
    // command-jobs-ui-20261210（参考 ThinkRail 的对话资源视图）：所有 AI 跑的命令（含后台、转成后台的长命令、断线后保留的）
    // 一处查看：状态、来源、时长；可看输出、显示终端、停止。状态栏在有命令运行时显示数量。
    (() => {
      const tm = ideToolBroker.terminalManager;
      const rows = () => { try { tm.pruneCommandStates?.(); } catch {} return [...(tm.states?.values?.() ?? [])].sort((a, b) => (b.status === "running") - (a.status === "running") || b.startedAt - a.startedAt); };
      const dur = (ms) => ms < 6e4 ? Math.round(ms / 1e3) + " 秒" : ms < 36e5 ? Math.round(ms / 6e4) + " 分钟" : (ms / 36e5).toFixed(1) + " 小时";
      const item = vscode22.window.createStatusBarItem("allde.commandJobs", vscode22.StatusBarAlignment.Left, 40);
      item.name = "AI 运行中的命令";
      item.command = "allde.commandJobs.show";
      const tick = () => {
        try {
          const running = rows().filter((s) => s.status === "running");
          if (!running.length) { item.hide(); return; }
          const bg = running.filter((s) => s.background || s.job).length;
          item.text = `$(terminal) ${running.length}`;
          item.tooltip = `AI 正在运行 ${running.length} 条命令${bg ? `（其中后台 ${bg} 条）` : ""}，点击查看或停止`;
          item.show();
        } catch {}
      };
      const timer = setInterval(tick, 2000);
      timer.unref?.();
      context.subscriptions.push(item, { dispose: () => clearInterval(timer) });
      const showOutput = async (s) => {
        let text = "";
        try { text = s.output?.toString?.("utf8") ?? ""; } catch {}
        const head = [`# ${s.command ?? ""}`, `# 状态：${s.status}  退出码：${s.exitCode ?? "—"}  开始：${new Date(s.startedAt).toLocaleString()}  目录：${s.cwd ?? ""}`, s.outputStartOffset ? `# 只保留了最后一段输出（前 ${s.outputStartOffset} 字节已丢弃）` : "", ""].filter((l) => l !== "").join("\n");
        const doc = await vscode22.workspace.openTextDocument({ content: head + "\n\n" + text, language: "log" });
        await vscode22.window.showTextDocument(doc, { preview: true });
      };
      context.subscriptions.push(vscode22.commands.registerCommand("allde.commandJobs.show", async () => {
        const bOut = { iconPath: new vscode22.ThemeIcon("output"), tooltip: "查看输出" };
        const bTerm = { iconPath: new vscode22.ThemeIcon("terminal"), tooltip: "显示终端" };
        const bStop = { iconPath: new vscode22.ThemeIcon("debug-stop"), tooltip: "停止" };
        const qp = vscode22.window.createQuickPick();
        qp.title = "AI 运行的命令";
        qp.placeholder = "回车查看输出；右侧按钮显示终端或停止。已结束的命令按保留策略会被清理。";
        qp.matchOnDescription = true; qp.matchOnDetail = true;
        const build = () => {
          const now = Date.now();
          const list = rows();
          qp.items = list.length ? list.map((s) => ({
            label: `${s.status === "running" ? (s.waitingInput ? "$(question)" : "$(sync~spin)") : s.exitCode === 0 ? "$(pass)" : "$(error)"} ${String(s.command ?? "").replace(/\s+/g, " ").slice(0, 120)}`,
            description: `${s.status === "running" ? (s.waitingInput ? "等待输入" : "运行中") : "已结束 · 退出码 " + (s.exitCode ?? "—")} · ${dur((s.endedAt ?? now) - s.startedAt)}${s.background || s.job ? " · 后台" : ""}${s.orphanedAt ? " · 原对话已断开" : ""}`,
            detail: `${s.cwd ?? ""}  ·  ${s.id}`,
            state: s,
            buttons: s.status === "running" ? [bOut, ...(s.terminalId ? [bTerm] : []), bStop] : [bOut, ...(s.terminalId ? [bTerm] : [])]
          })) : [{ label: "现在没有保留中的命令", alwaysShow: true }];
        };
        build();
        const refresh = setInterval(build, 1500);
        qp.onDidTriggerItemButton(async ({ item: it, button }) => {
          const s = it.state; if (!s) return;
          if (button === bOut) await showOutput(s);
          else if (button === bTerm) { if (!ideToolBroker.revealTerminal(s.terminalId)) void vscode22.window.showInformationMessage("这个终端已经关了。"); }
          else if (button === bStop) {
            const ok = await vscode22.window.showWarningMessage(`停止这条命令？\n\n${String(s.command ?? "").slice(0, 300)}`, { modal: true }, "停止");
            if (ok !== "停止") return;
            try { await tm.cancel({ command_id: s.id }, s.ownerId); }
            catch (error) {
              const again = await vscode22.window.showWarningMessage(`没能正常停止：${error?.message ?? error}`, { modal: true }, "强制停止");
              if (again === "强制停止") { try { await tm.cancel({ command_id: s.id, force: true }, s.ownerId); } catch (e2) { void vscode22.window.showErrorMessage(`强制停止失败：${e2?.message ?? e2}`); } }
            }
            build(); tick();
          }
        });
        qp.onDidAccept(async () => { const s = qp.selectedItems[0]?.state; if (s) await showOutput(s); });
        qp.onDidHide(() => { clearInterval(refresh); qp.dispose(); });
        qp.show();
      }));
      return { dispose() {} };
    })(),
    vscode22.commands.registerCommand("allde.bridge.openTerminal", async (terminalId) => {
      if (typeof terminalId !== "string" || !terminalId) throw new Error("Bridge terminal id is required.");
      if (!ideToolBroker.revealTerminal(terminalId)) {
        await vscode22.window.showInformationMessage("That AllDe terminal is no longer available.");
      }
    }),
    vscode22.commands.registerCommand("allde.bridge.configure", async (domain) => {
      await bridgeReady;
      if (typeof domain !== "string") throw new Error("Bridge ngrok domain must be a string.");
      return bridge.configure(domain);
    }),
    vscode22.commands.registerCommand("allde.bridge.configureNamedTunnel", async (value) => {
      await bridgeReady;
      const input = value && typeof value === "object" ? value : {};
      if (typeof input.domain !== "string") throw new Error("Cloudflare Named Tunnel hostname must be a string.");
      if (input.token !== void 0 && typeof input.token !== "string") throw new Error("Cloudflare Tunnel Token must be a string.");
      if (typeof input.localPort !== "number") throw new Error("Cloudflare Named Tunnel local port must be a number.");
      return bridge.configureNamedTunnel({
        domain: input.domain,
        token: input.token,
        localPort: input.localPort
      });
    }),
    vscode22.commands.registerCommand("allde.bridge.clearNamedTunnelToken", async () => {
      await bridgeReady;
      return bridge.clearNamedTunnelToken();
    }),
    vscode22.commands.registerCommand("allde.bridge.setTunnelProvider", async (provider) => {
      if (globalThis.__ocUpdatingShutdown === true || globalThis.__ocSourceUpdateDraining === true) return bridge.getStatus();
      await bridgeReady;
      if (typeof provider !== "string") throw new Error("Bridge tunnel provider must be a string.");
      return bridge.setTunnelProvider(provider);
    }),
    // tunnel-proxy-step01: Bridge 页「隧道代理」。
    vscode22.commands.registerCommand("allde.bridge.tunnelProxy.getState", async () => {
      await bridgeReady;
      return bridge.tunnelProxy.getState();
    }),
    vscode22.commands.registerCommand("allde.bridge.tunnelProxy.setMode", async (mode, node) => {
      await bridgeReady;
      if (typeof mode !== "string") throw new Error("Tunnel proxy mode must be a string.");
      return bridge.tunnelProxy.setMode(mode, typeof node === "string" ? node : void 0);
    }),
    vscode22.commands.registerCommand("allde.bridge.tunnelProxy.import", async (text, name) => {
      await bridgeReady;
      // tunnel-proxy-import-step01: 对象形式按导入方式（订阅 / 分享链接文本 / HTTP / HTTPS / SOCKS5 / Clash 目录 / v2rayN 目录）导入。
      if (text && typeof text === "object") return bridge.tunnelProxy.importSpec(text);
      if (typeof text !== "string") throw new Error("Import content must be a string.");
      return bridge.tunnelProxy.importSource(text, typeof name === "string" ? name : void 0);
    }),
    vscode22.commands.registerCommand("allde.bridge.tunnelProxy.pickDirectory", async (kind) => {
      const picked = await vscode22.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        openLabel: "选择此目录",
        title: kind === "v2rayn" ? "选择 v2rayN 程序目录（含 guiConfigs）" : "选择 Clash 配置目录（含 *.yaml 或 profiles）"
      });
      return picked?.[0]?.fsPath ?? "";
    }),
    vscode22.commands.registerCommand("allde.bridge.tunnelProxy.updateSource", async (id) => {
      await bridgeReady;
      if (typeof id !== "string") throw new Error("Source id must be a string.");
      return bridge.tunnelProxy.updateSource(id);
    }),
    vscode22.commands.registerCommand("allde.bridge.tunnelProxy.removeSource", async (id) => {
      await bridgeReady;
      if (typeof id !== "string") throw new Error("Source id must be a string.");
      return bridge.tunnelProxy.removeSource(id);
    }),
    // hark-node-delete: 节点表「删除」与「清理全超时节点」。
    vscode22.commands.registerCommand("allde.bridge.tunnelProxy.removeNodes", async (names) => {
      await bridgeReady;
      return bridge.tunnelProxy.removeNodes(names);
    }),
    vscode22.commands.registerCommand("allde.bridge.tunnelProxy.removeTimedOut", async () => {
      await bridgeReady;
      return bridge.tunnelProxy.removeTimedOutNodes();
    }),
    vscode22.commands.registerCommand("allde.bridge.tunnelProxy.test", async (options) => {
      await bridgeReady;
      return bridge.tunnelProxy.testLatency(options && typeof options === "object" ? options : void 0);
    }),
    vscode22.commands.registerCommand("allde.bridge.tunnelProxy.resolveCloudProxy", async (input) => {
      await bridgeReady;
      return bridge.tunnelProxy.resolveCloudProxy(input && typeof input === "object" ? input : {});
    }),
    vscode22.commands.registerCommand("allde.bridge.tunnelProxy.getCloudStatus", async (input) => {
      await bridgeReady;
      return bridge.tunnelProxy.getCloudProxyStatus(input && typeof input === "object" ? input : {});
    }),
    vscode22.commands.registerCommand("allde.bridge.start", async (domain) => {
      await bridgeReady;
      if (domain !== void 0 && typeof domain !== "string") throw new Error("Bridge domain must be a string.");
      if (globalThis.__ocUpdatingShutdown) throw new Error('AllDe 正在切换版本，请在重启后启动 MCP。');
      manualIntent++;
      const status = await bridge.start(domain);
      await vscode22.commands.executeCommand("workbench.action.chat.open");
      await vscode22.commands.executeCommand("_allde.bridge.showSession");
      return status;
    }),
    vscode22.commands.registerCommand("allde.bridge.stop", async () => {
      manualIntent++;
      if (globalThis.__ocUpdatingShutdown) cancelBridgeHandoff();
      await bridgeReady;
      return bridge.stop();
    }),
    vscode22.commands.registerCommand("allde.bridge.cleanupProcesses", async () => {
      await bridgeReady;
      return bridge.cleanupOrphanTunnel();
    }),
    vscode22.commands.registerCommand("allde.bridge.checkNgrok", async () => {
      await bridgeReady;
      return bridge.checkNgrok();
    }),
    vscode22.commands.registerCommand("allde.bridge.checkTunnel", async () => {
      await bridgeReady;
      return bridge.checkTunnel();
    }),
    // Bridge 页启动失败提示里的「查看日志」：显示 AllDe 输出通道。
    vscode22.commands.registerCommand("allde.bridge.showLog", () => output2.show(true)),
    vscode22.commands.registerCommand("allde.bridge.checkHealth", async () => {
      await bridgeReady;
      return bridge.checkHealth();
    }),
    vscode22.commands.registerCommand("allde.bridge.answerTaskQuestion", async (input) => {
      await bridgeReady;
      const args = input && typeof input === "object" && !Array.isArray(input) ? input : {};
      if (typeof args.taskId !== "string" || typeof args.questionId !== "string" ||
          (args.optionId !== undefined && typeof args.optionId !== "string") ||
          (args.customText !== undefined && typeof args.customText !== "string")) {
        throw new Error("无效的任务提问回答。");
      }
      const task = (bridge.getStatus().tasks ?? []).find((item) => item.id === args.taskId);
      if (!task?.questions?.some((q) => q.id === args.questionId && q.status === "pending")) {
        throw new Error("任务问题已失效；请刷新任务板块。");
      }
      return bridge.answerTaskQuestion(args.taskId, args.questionId, args.optionId, args.customText);
    }),
    vscode22.commands.registerCommand("allde.bridge.clearActivityLog", async () => {
      await bridgeReady;
      return bridge.clearActivityLog();
    }),
    vscode22.commands.registerCommand("allde.bridge.copyTaskPrompt", async (input) => {
      await bridgeReady;
      if (!input || typeof input.taskId !== "string" || typeof input.includeMcp !== "boolean") throw new Error("无效的任务提示词复制请求。");
      let status = bridge.getStatus();
      let task = (status.tasks ?? []).find(item => item.id === input.taskId);
      // hark-takeover-restore: 记忆库里有、任务列表里没有的任务，先从检查点恢复同一张卡，再和任务卡一样复制。
      if (!task && typeof input.checkpointPath === "string" && input.checkpointPath) {
        bridge.restoreTask(input.checkpointPath, input.taskId);
        status = bridge.getStatus();
        task = (status.tasks ?? []).find(item => item.id === input.taskId);
      }
      if (!task) throw new Error("任务显示已变化，请刷新后重试。");
      if (input.copyMemory !== void 0 && typeof input.copyMemory !== "boolean") throw new Error("无效的任务提示词复制请求。");
      if (input.includeMcp && (status.state !== "running" || !status.publicUrl)) throw new Error("Bridge 未运行，无法复制有效连接地址；可复制不含地址的接班提示词。");
      const fork = input.copyMemory ? bridge.forkTask(task.id) : null;
      const handoff = buildTaskHandoffPrompt(fork ?? task);
      let text = handoff;
      if (input.includeMcp) {
        if (status.state !== "running" || !status.publicUrl) throw new Error("Bridge 未运行，无法复制有效连接地址；可复制不含地址的接班提示词。");
        const custom = vscode22.workspace.getConfiguration("allde").get("bridge.copyPromptText", "");
        const trimmedCustom = typeof custom === "string" ? custom.trim() : "";
        text = buildMcpConnectionPrompt(String(status.publicUrl).trim(), trimmedCustom && !isLegacyTaskMcpPrompt(trimmedCustom) ? trimmedCustom : void 0) + "\n\n" + handoff;
      }
      await vscode22.env.clipboard.writeText(text);
      if (fork) {
        void vscode22.window.showInformationMessage(`已复制任务卡和记忆（新卡「${fork.title}」，记忆在 ${fork.memory?.memoryDir}），接班提示词已复制。`);
        return { ...bridge.getStatus(), copied: true, sourceTaskId: task.id, forkedTaskId: fork.id, checkpointPath: fork.memory?.checkpointPath ?? null };
      }
      return { copied: true, sourceTaskId: task.id, checkpointPath: task.memory?.checkpointPath ?? null };
    }),
    vscode22.commands.registerCommand("allde.bridge.deleteTaskDisplay", async (input) => {
      await bridgeReady;
      const args = input && typeof input === "object" && !Array.isArray(input) ? input : {};
      const taskId = typeof args.taskId === "string" ? args.taskId : typeof input === "string" ? input : "";
      if (!taskId) throw new Error("无效的任务显示删除请求。");
      return bridge.deleteTaskDisplay(taskId);
    }),
    // task-calls: tool calls of one task for the 任务 detail view.
    vscode22.commands.registerCommand("allde.bridge.taskCalls", async (input) => {
      await bridgeReady;
      const taskId = input && typeof input === "object" && typeof input.taskId === "string" ? input.taskId : "";
      if (!taskId) return { taskId, calls: [] };
      return bridge.dispatcher?.taskCallHistory?.(taskId) ?? { taskId, calls: [] };
    }),
    vscode22.commands.registerCommand("allde.bridge.clearTasksConfirmed", async (input) => {
      await bridgeReady;
      const args = input && typeof input === "object" && !Array.isArray(input) ? input : {};
      const requests = args.requests;
      if (!Array.isArray(requests) || requests.length < 1 || requests.length > BRIDGE_TASK_CLEANUP_BATCH_LIMIT || requests.some(
        (item) => !item || typeof item !== "object" || typeof item.id !== "string" || !item.id || !Number.isSafeInteger(item.revision)
      )) throw new Error("Select a bounded list of tasks to clear.");
      const seen = new Set(requests.map((item) => item.id));
      if (seen.size !== requests.length) throw new Error("Duplicate tasks cannot be cleared.");
      const allowAttention = args.allowAttention === true;
      const tasks = bridge.getStatus().tasks ?? [];
      for (const request of requests) {
        const task = tasks.find((candidate) => candidate.id === request.id && candidate.revision === request.revision);
        if (!task) throw new Error("A task changed or expired; refresh the task list before confirming cleanup.");
        if (!["completed", "cancelled", "cleared"].includes(task.state) && !(allowAttention && ["blocked", "interrupted", "awaiting_sync", "waiting_plan"].includes(task.state))) {
          throw new Error("Running, planning and awaiting-sync tasks cannot be cleared locally.");
        }
      }
      const zh = vscode22.env.language.startsWith("zh");
      const confirmLabel = zh ? "删除任务显示" : "Remove task display";
      const choice = await vscode22.window.showWarningMessage(
        zh ? `移除 ${requests.length} 项任务的显示？${allowAttention ? "其中可能有尚未完成的工作。" : ""}记忆仍保留。` : `Remove the display of ${requests.length} task(s)? Memory is retained.`,
        { modal: true, detail: zh ? "仅移除显示，不删除任务检查点、交接记忆或日志，不停止任何外部进程。接班请新建独立执行记录，不冒用旧 task_id。" : "Only the display is removed. Checkpoints, handoff memory and logs remain. No process is stopped. A successor must create an independent task." },
        confirmLabel
      );
      if (choice !== confirmLabel) return bridge.getStatus();
      return bridge.clearTasks(requests, allowAttention);
    }),
    vscode22.commands.registerCommand("allde.bridge.interruptStaleTasksConfirmed", async (input) => {
      await bridgeReady;
      const args = input && typeof input === "object" && !Array.isArray(input) ? input : {};
      const requests = args.requests;
      if (!Array.isArray(requests) || requests.length < 1 || requests.length > BRIDGE_TASK_CLEANUP_BATCH_LIMIT || requests.some(
        (item) => !item || typeof item !== "object" || typeof item.id !== "string" || !item.id || !Number.isSafeInteger(item.revision)
      )) throw new Error("Select a bounded list of stale tasks to mark interrupted.");
      const seen = new Set(requests.map((item) => item.id));
      if (seen.size !== requests.length) throw new Error("Duplicate tasks cannot be interrupted.");
      const tasks = bridge.getStatus().tasks ?? [];
      for (const request of requests) {
        const task = tasks.find((candidate) => candidate.id === request.id && candidate.revision === request.revision);
        if (!task) throw new Error("A task changed or expired; refresh the task list before confirming interruption.");
        if (task.state !== "awaiting_sync") throw new Error("Only tasks waiting for sync can be marked interrupted here.");
      }
      const zh = vscode22.env.language.startsWith("zh");
      const confirmLabel = zh ? "\u4EC5\u672C\u673A\u6807\u8BB0\u4E3A\u4E2D\u65AD" : "Mark interrupted locally";
      const choice = await vscode22.window.showWarningMessage(
        zh ? `\u5C06 ${requests.length} \u9879\u7B49\u5F85\u540C\u6B65\u7684\u4EFB\u52A1\u6807\u8BB0\u4E3A\u201C\u5DF2\u4E2D\u65AD\u201D\uFF1F` : `Mark ${requests.length} waiting-for-sync task(s) interrupted?`,
        {
          modal: true,
          detail: zh ? "\u8FD9\u53EA\u4F1A\u7ED3\u675F AllDe \u672C\u673A\u4EFB\u52A1\u8DDF\u8E2A\u5E76\u4FDD\u7559\u5386\u53F2\u8BB0\u5F55\uFF1B\u4E0D\u4F1A\u505C\u6B62\u3001\u53D6\u6D88\u6216\u63A7\u5236\u5916\u90E8 AI/MCP \u5BA2\u6237\u7AEF\u6B63\u5728\u8FDB\u884C\u7684\u5DE5\u4F5C\u3002\u5916\u90E8\u6267\u884C\u53EF\u80FD\u7EE7\u7EED\uFF0C\u8BF7\u5230\u76F8\u5E94\u5916\u90E8\u5BA2\u6237\u7AEF\u6838\u5B9E\u3002" : "This only ends AllDe local task tracking and preserves its history. It does not stop, cancel, or control work running in the external AI/MCP client. That execution may continue; verify it in the external client."
        },
        confirmLabel
      );
      if (choice !== confirmLabel) return bridge.getStatus();
      return bridge.interruptStaleTasks(requests);
    }),
    // hark-oneclick: 所有隧道模式的一键连接（Tailscale 仍走 connectTailscale）。
    vscode22.commands.registerCommand("allde.bridge.connectTunnel", async () => {
      await bridgeReady;
      return bridge.connectTunnel();
    }),
    vscode22.commands.registerCommand("allde.bridge.cancelConnect", async () => { // hark-oneclick-cancel
      await bridgeReady;
      return bridge.cancelOneClick();
    }),
    vscode22.commands.registerCommand("allde.bridge.connectTailscale", async () => {
      await bridgeReady;
      return bridge.connectTailscale();
    }),
    vscode22.commands.registerCommand("allde.bridge.installCloudflared", async () => {
      await bridgeReady;
      const status = await vscode22.window.withProgress({
        location: vscode22.ProgressLocation.Notification,
        title: bridgeNoticeText("installingCloudflared"),
        cancellable: false
      }, () => bridge.installCloudflared());
      void vscode22.window.showInformationMessage(bridgeNoticeText("cloudflaredReady", status.tunnelVersion ?? bridgeNoticeText("installed")));
      return status;
    }),
    // hark-multi-exit-20261126
    vscode22.commands.registerCommand("allde.bridge.extraExit.setEnabled", async (provider, enabled) => {
      await bridgeReady;
      return bridge.ocExtraExitSetEnabled(String(provider ?? ""), enabled === true);
    }),
    vscode22.commands.registerCommand("allde.bridge.primaryTunnel.setEnabled", async (_provider, enabled) => { // hark-indep-tunnels-20261127
      manualIntent++;
      if (globalThis.__ocUpdatingShutdown) {
        if (enabled === true) throw new Error('AllDe 正在切换版本，请稍后启动隧道。');
        cancelBridgeHandoff();
      }
      await bridgeReady;
      return bridge.ocPrimaryTunnelSet(enabled === true);
    }),
    vscode22.commands.registerCommand("allde.bridge.extraExit.reset", async (provider) => {
      await bridgeReady;
      return bridge.ocExtraExitReset(String(provider ?? ""));
    }),
    vscode22.commands.registerCommand("allde.bridge.rotateEndpoint", async () => {
      await bridgeReady;
      return bridge.rotateEndpoint();
    }),
    // hark-routekeep
    vscode22.commands.registerCommand("allde.bridge.rotateProviderEndpoint", async (provider) => {
      await bridgeReady;
      return bridge.rotateProviderEndpoint(typeof provider === "string" ? provider : "");
    }),
    vscode22.commands.registerCommand("allde.bridge.customTools.toggle", async (name) => {
      await bridgeReady;
      return bridge.toggleCustomTool(typeof name === "string" && name.trim() ? name.trim() : void 0);
    }),
    vscode22.commands.registerCommand("allde.bridge.customTools.delete", async (name) => {
      await bridgeReady;
      return bridge.deleteCustomTool(typeof name === "string" && name.trim() ? name.trim() : void 0);
    }),
    // Deprecated since 0.7.7: kept for old callers, Skill folders or supported archives, same pipeline as allde.skills.import.
    vscode22.commands.registerCommand("allde.bridge.skills.import", async (source) => {
      await bridgeReady;
      if (typeof source !== "string" || !source.trim()) throw new Error("Skill source must be a non-empty path.");
      output2.appendLine("[skills] allde.bridge.skills.import is deprecated; use allde.skills.import (Skill folders or supported archives).");
      return bridge.importSkill(source.trim());
    }),
    vscode22.commands.registerCommand("allde.bridge.skills.diagnose", async () => {
      await bridgeReady;
      return bridge.diagnoseSkills();
    }),
    vscode22.commands.registerCommand("allde.bridge.skills.generateRunner", async (name) => {
      await bridgeReady;
      if (typeof name !== "string" || !name.trim()) throw new Error("Skill name must be a non-empty string.");
      return bridge.generateSkillRunner(name.trim());
    }),
    vscode22.commands.registerCommand("allde.checkpoints.manage", async () => {
      await bridgeReady;
      return bridge.manageStepCheckpoints?.();
    }),
    vscode22.commands.registerCommand("_allde.internal.exportResidentState", async () => {
      if (vscode22.env.remoteName || process.env.ALLDE_FULL_WEB_MODEL_HOME) return null;
      const stateKeys = [
        "allde.providers.v1",
        "allde.providers.active",
        "allde.modelGroups.v1",
        "allde.tools.disabled.v1",
        "allde.lastChatModel",
        "allde.arena.autosync.skip.v1"
      ];
      const globalState = {};
      for (const k of stateKeys) {
        const v = context.globalState.get(k);
        if (v !== void 0) globalState[k] = v;
      }
      const secrets = {};
      for (const sk of ["allde.apiKey", "allde.providerFingerprintSalt"]) {
        try {
          const sv = await context.secrets.get(sk);
          if (typeof sv === "string" && sv.trim()) secrets[sk] = sv;
        } catch {}
      }
      const providers = Array.isArray(globalState["allde.providers.v1"]) ? globalState["allde.providers.v1"] : [];
      for (const p of providers) {
        if (!p || typeof p.id !== "string" || !p.id.trim()) continue;
        const pk = `allde.provider.${p.id}.apiKey`;
        try {
          const pv = await context.secrets.get(pk);
          if (typeof pv === "string" && pv.trim()) secrets[pk] = pv;
        } catch {}
      }
      const colorTheme = String(vscode22.workspace.getConfiguration("workbench").get("colorTheme") || "").trim();
      return { globalState, secrets, colorTheme };
    })
  );
  output2.appendLine("[extension] native Chat participant registered: allde.agent");
  output2.appendLine("[extension] native Language Model provider registered: allde");
  output2.appendLine("[extension] IDE tool broker registered: list_directory, run_command, get_command_output, cancel_command, send_command_input, get_diagnostics, lsp");
  output2.appendLine("[extension] Bridge registered: Streamable HTTP MCP + Cloudflare Quick/Named Tunnel + ngrok + report_progress");
  function cancelBridgeHandoff() {
    // Preserve paused Chat tickets even when a user stops MCP in the close prompt.
    const fs = require('node:fs');
    const file = require('node:path').join(handoffDir(), 'source-update-v2.json');
    if (!fs.existsSync(file)) return;
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (saved.scope !== updateScope()) return;
      saved.bridge = { wasRunning: false, savedAt: Date.now() };
      fs.writeFileSync(file, JSON.stringify(saved), { flush: true });
    } catch { output2.appendLine('[extension] could not invalidate MCP handoff'); }
  }
  // Only the worker that actually committed this release can complete a v2
  // handoff. A crash, veto or rollback must not authorize a future replay.
  let diskResume = null;
  try {
    const fsR = require("node:fs");
    const pathR = require("node:path");
    const resumeFile = pathR.join(handoffDir(), 'source-update-v2.json');
    if (fsR.existsSync(resumeFile)) {
      const saved = JSON.parse(fsR.readFileSync(resumeFile, 'utf8'));
      const installed = JSON.parse(fsR.readFileSync(pathR.join(pathR.dirname(process.execPath), 'ALLDE-RELEASE.json'), 'utf8'));
      const age = Date.now() - saved.savedAt;
      if (saved.scope === updateScope() && installed.updateHandoffId === saved.id && saved.id && saved.version === 2 &&
          installed.sourceCommit === saved.sourceCommit && installed.packageId === saved.packageId && age >= 0 && age < 600000 && vscode22.workspace.isTrusted) {
        // Unlink before dispatch: two activating windows must never both claim a turn.
        fsR.unlinkSync(resumeFile);
        diskResume = saved;
      } else {
        output2.appendLine('[extension] update handoff expired or did not match; automatic continuation skipped');
        if (age >= 600000) fsR.rmSync(resumeFile, { force: true });
      }
    }
    // A first upgrade from v1 can preserve the Bridge intent. The v1 Chat list
    // has no request identity or verified post-tool boundary, so never replay it.
    const legacyFile = pathR.join(context.globalStorageUri.fsPath, 'resume-after-update.json');
    if (fsR.existsSync(legacyFile)) {
      const legacy = JSON.parse(fsR.readFileSync(legacyFile, 'utf8'));
      fsR.unlinkSync(legacyFile);
      const age = Date.now() - legacy.savedAt;
      if (!diskResume && age >= 0 && age < 600000 && vscode22.workspace.isTrusted) {
        diskResume = { bridge: legacy.bridge };
        if (legacy.chat?.turns?.length) void vscode22.window.showWarningMessage('旧版更新时有未完成的对话，无法核验执行边界，未自动重放。请核对最后操作后在原会话继续。');
      }
    }
  } catch (err) { output2.appendLine('[extension] update handoff not claimed: ' + (err?.code || 'invalid')); }
  for (const key of ['allde.bridge.resumeAfterUpdate', 'allde.chat.resumeAfterUpdate']) {
    if (context.globalState.get(key)) void context.globalState.update(key, void 0);
  }
  // onStartupFinished activates this host even if no Chat widget is rendered.
  // A verified update has priority over ordinary startup preferences, including
  // an explicit stopped state. Do not persist endpoints, tokens or sessions.
  const resumeBridge = diskResume?.bridge;
  const generation = bridge.lifecycleGeneration;
  const resumeExtrasOnly = Boolean(resumeBridge?.wasRunning === true && resumeBridge?.primaryOn === false && Array.isArray(resumeBridge?.extraExits) && resumeBridge.extraExits.length > 0);
  const canStart = () => !globalThis.__ocUpdatingShutdown && !manualIntent && !stopping() && (resumeExtrasOnly || !bridge.ocPrimaryOff) &&
    bridge.lifecycleGeneration === generation && vscode22.workspace.isTrusted &&
    (diskResume ? resumeBridge?.wasRunning === true : persistentBridge());
  const resumeBridgePromise = bridgeReady.then(async () => {
    if (!canStart()) return false;
    const savedExtras = Array.isArray(resumeBridge?.extraExits) ? resumeBridge.extraExits.filter((p) => typeof p === 'string' && p) : [];
    const backoff = resumeBridge ? [0, 1500, 3000, 5000, 7000] : [0];
    if (resumeExtrasOnly) {
      // update-lossless-20261226: preserve primary=OFF and user's configured tunnelProvider while starting local MCP + exact running extra exits.
      for (const delay of backoff) {
        if (delay) await updateDelay(delay);
        if (!canStart()) return false;
        try {
          await bridge.startWithExtrasOnly(savedExtras);
          if (!canStart() || !bridge.mcpTransport.isListening()) continue;
          await bridge.verifyLocalHealth();
          if (!canStart() || !bridge.mcpTransport.isListening()) return false;
          output2.appendLine(`[extension] background MCP local listener verified (primary off, extras=${savedExtras.join(',')})`);
          vscode22.window.setStatusBarMessage('$(check) 更新后 MCP 本机服务已就绪', 8000);
          return true;
        } catch {
          if (!canStart()) return false;
          output2.appendLine('[extension] MCP extras-only background startup failed');
        }
      }
      if (canStart()) void vscode22.window.showWarningMessage('MCP 后台启动未通过本机健康检查，请在 Bridge 中查看连接状态。');
      return false;
    }
    const targetPrimary = resumeBridge?.provider || bridge.readTunnelProvider();
    if (resumeBridge?.wasRunning && targetPrimary && targetPrimary !== bridge.readTunnelProvider()) {
      try {
        await bridge.setTunnelProvider(targetPrimary);
      } catch {
        output2.appendLine(`[extension] could not align tunnelProvider to ${targetPrimary} during update resume`);
      }
    }
    for (const delay of backoff) {
      if (delay) await updateDelay(delay);
      if (!canStart()) return false;
      try {
        if (bridge.state !== 'reconnecting' && bridge.state !== 'running') await bridge.start();
        if (!canStart()) return false;
        if (!bridge.mcpTransport.isListening() || (bridge.state !== 'running' && bridge.state !== 'reconnecting')) continue;
        await bridge.verifyLocalHealth();
        if (!canStart() || !bridge.mcpTransport.isListening()) return false;
        output2.appendLine('[extension] background MCP local listener verified');
        for (const extraProv of savedExtras) {
          if (extraProv && extraProv !== bridge.tunnelProvider) {
            void bridge.ocExtraExitStart?.(extraProv)?.catch?.(() => {});
          }
        }
        if (resumeBridge?.wasRunning) vscode22.window.setStatusBarMessage('$(check) 更新后 MCP 本机服务已就绪', 8000);
        return true;
      } catch {
        if (!canStart()) return false;
        output2.appendLine('[extension] MCP background startup or local health check failed');
      }
    }
    if (canStart()) void vscode22.window.showWarningMessage('MCP 后台启动未通过本机健康检查，请在 Bridge 中查看连接状态。');
    return false;
  }).catch(() => { output2.appendLine('[extension] Bridge initialization unavailable'); return false; });
  const resumeChat = diskResume?.chat;
  // update-lossless-20261226: guard resuming requestIds immediately against premature post-restart workbench settleChatTurn,
  // and revive active task cards synchronously so the very first getStatus() sees them running without flicker.
  if (resumeChat && Array.isArray(resumeChat.turns) && resumeChat.turns.length) {
    if (!(globalThis.__ocUpdateResumingRequestIds instanceof Set)) globalThis.__ocUpdateResumingRequestIds = /* @__PURE__ */ new Set();
    for (const t of resumeChat.turns) {
      const rid = typeof t?.requestId === "string" ? t.requestId.trim() : "";
      if (!rid) continue;
      globalThis.__ocUpdateResumingRequestIds.add(rid);
      setTimeout(() => { try { globalThis.__ocUpdateResumingRequestIds?.delete?.(rid); } catch {} }, 90000).unref?.();
    }
  }
  if (diskResume && (diskResume.tasks || resumeChat?.turns?.length)) {
    try {
      const revivedCount = bridge.dispatcher?.taskStore?.restoreAfterUpdateRestart?.(diskResume.tasks, resumeChat?.turns);
      if (revivedCount > 0) {
        bridge.revision += 1;
        output2.appendLine(`[extension] restored ${revivedCount} active task card(s) across source update`);
      }
    } catch (err) {
      output2.appendLine('[extension] task card restore after update failed: ' + (err?.message || err));
    }
  }
  // update-lossless-20261226: restore previously open AllDe panels, active tab, sidebar/panel visibility, chat session, draft & scroll position.
  const hasSavedUpdateUi = Boolean(diskResume?.ui && typeof diskResume.ui === "object" && (Date.now() - Number(diskResume.ui.savedAt || diskResume.savedAt || 0) < 10 * 60 * 1e3));
  const restoreUiPromise = hasSavedUpdateUi
    ? (async () => {
        await Promise.race([bridgeReady, updateDelay(800)]);
        await updateDelay(250);
        if (globalThis.__ocUpdatingShutdown) return;
        await ocRestoreOpenPanelsAfterUpdate(vscode22, diskResume.ui, output2);
      })().catch((err) => output2.appendLine('[extension] update UI restore failed: ' + (err?.message || err)))
    : Promise.resolve();
  const hasResumeTurns = Boolean(resumeChat && Array.isArray(resumeChat.turns) && resumeChat.turns.length);
  const hasPendingReqs = Boolean(resumeChat && Array.isArray(resumeChat.pendingRequests) && resumeChat.pendingRequests.length);
  if ((hasResumeTurns || hasPendingReqs) && Date.now() - Number(resumeChat.savedAt || 0) < 10 * 60 * 1e3) {
    if (hasResumeTurns) output2.appendLine(`[extension] auto-resuming ${resumeChat.turns.length} active turn(s) after source update`);
    void (async () => {
      const turnsList = hasResumeTurns ? resumeChat.turns : [];
      const hasDutyTurn = turnsList.some((t) => Boolean(t?.dutyTaskId));
      const hasSurfaceTurn = turnsList.some((t) => t?.surface === 'collab' || t?.surface === 'blueprint');
      if (hasDutyTurn || hasSurfaceTurn) {
        await Promise.race([bridgeReady, updateDelay(1200)]);
      }
      if (hasSurfaceTurn) {
        await Promise.race([restoreUiPromise, updateDelay(2500)]);
      }
      const wantedModels = turnsList
        .flatMap((t) => {
          const list = [String(t?.providerModelId || t?.modelId || (t?.dutyName ? `oc-duty:${t.dutyName}` : "") || "").trim()];
          if (Array.isArray(t?.collabState?.speakers)) {
            for (const sp of t.collabState.speakers) {
              list.push(String(sp?.providerModelId || sp?.modelId || "").trim());
            }
          }
          return list;
        })
        .filter(Boolean);
      for (let i = 0; i < 60; i++) {
        try {
          const ms = await vscode22.lm.selectChatModels({});
          if (Array.isArray(ms) && ms.length > 0) {
            if (!wantedModels.length) break;
            const matched = wantedModels.every((w) => ms.some((m) => {
              const id = String(m?.id || "");
              const full = m?.vendor ? `${m.vendor}/${id}` : id;
              return id === w || full === w || w.endsWith(`/${id}`);
            }));
            if (matched || i >= 25) break;
          }
        } catch {}
        await updateDelay(100);
      }
      const pending = globalThis.__ocPendingUpdateCheckpoints;
      if (!(globalThis.__ocPendingUpdateDutyTasks instanceof Map)) globalThis.__ocPendingUpdateDutyTasks = /* @__PURE__ */ new Map();
      const seen = new Set();
      for (const turn of turnsList) {
        const dedupeKey = typeof turn?.surfaceKey === "string" && turn.surfaceKey.trim()
          ? `${turn.surface || "surface"}:${turn.surfaceKey.trim()}`
          : (typeof turn?.sessionResource === "string" ? turn.sessionResource.trim() : "");
        if (!dedupeKey || seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        if (!pending || !await globalThis.__ocChatUpdateBridge?.verify(turn)) {
          void vscode22.window.showWarningMessage('检查点未通过读回校验，未重新执行原请求。');
          continue;
        }
        let liveSr = typeof turn?.sessionResource === "string" ? turn.sessionResource.trim() : "";
        let surfaceEnsured = null;
        if (turn.surface === "collab" && turn.surfaceKey) {
          for (let waitHook = 0; waitHook < 20; waitHook++) {
            surfaceEnsured = await globalThis.__ocAutomationWorkbenchUpdateState?.ensureCollabSession?.(turn.surfaceKey).catch(() => null);
            if (surfaceEnsured?.resource) break;
            await updateDelay(200);
          }
          if (surfaceEnsured?.resource) liveSr = surfaceEnsured.resource;
        } else if (turn.surface === "blueprint" && turn.surfaceKey) {
          for (let waitHook = 0; waitHook < 20; waitHook++) {
            surfaceEnsured = await globalThis.__ocWorkAutomationUpdateState?.ensureBlueprintSession?.(turn.surfaceKey).catch(() => null);
            if (surfaceEnsured?.resource) break;
            await updateDelay(200);
          }
          if (surfaceEnsured?.resource) liveSr = surfaceEnsured.resource;
        }
        if (!liveSr) {
          output2.appendLine(`[extension] update resume skipped missing sessionResource for ${dedupeKey}`);
          continue;
        }
        if (turn.dutyTaskId) {
          const dutyEntry = { taskId: String(turn.dutyTaskId), dutyName: String(turn.dutyName || ""), createdAt: Date.now() };
          globalThis.__ocPendingUpdateDutyTasks.set(liveSr, dutyEntry);
          setTimeout(() => {
            try {
              if (globalThis.__ocPendingUpdateDutyTasks?.get(liveSr) === dutyEntry) globalThis.__ocPendingUpdateDutyTasks.delete(liveSr);
            } catch {}
          }, 60000).unref?.();
        }
        const key = JSON.stringify([liveSr, turn.requestId]);
        const ticket = { ...turn, sessionResource: liveSr, expires: Date.now() + 60000 };
        pending.set(key, ticket);
        let dispatched = false;
        let lastReason = '';
        try {
          for (let attempt = 0; attempt < 25 && !ticket.claimed; attempt++) {
            if (!vscode22.workspace.isTrusted || diskResume.scope !== updateScope() || globalThis.__ocUpdatingShutdown) break;
            const res = await vscode22.commands.executeCommand('allde.chat.resumeAfterUpdate', {
              sessionResource: liveSr,
              requestId: turn.requestId,
              checkpointId: turn.checkpointId,
              ...(turn.surface ? { surface: turn.surface, surfaceKey: turn.surfaceKey } : {}),
              ...(turn.collabResume ? { collabResume: true } : {}),
              ...(turn.bpResume ? { bpResume: true } : {}),
              ...(turn.freshRestart ? { freshRestart: true } : {}),
              ...(turn.antigravityResume ? { antigravityResume: true } : {}),
              ...(surfaceEnsured?.serializedData ? { serializedData: surfaceEnsured.serializedData } : {}),
              ...(surfaceEnsured?.root ? { root: surfaceEnsured.root } : {}),
              ...(turn.dutyTaskId ? { dutyTaskId: turn.dutyTaskId } : {}),
              seamless: true, verifiedUpdateHandoff: true,
              ...(hasSavedUpdateUi ? { preserveLayout: true } : {}),
              model: { vendor: turn.vendor, id: turn.providerModelId || turn.modelId }
            });
            if (res?.dispatched || res?.alreadyRunning || ticket.claimed) {
              dispatched = true;
              output2.appendLine(res?.alreadyRunning ? `[extension] session already running (${dedupeKey})` : `[extension] turn dispatched (${dedupeKey}); waiting for acknowledgement`);
              break;
            }
            lastReason = String(res?.reason || '');
            if (!['session_not_found', 'original_model_not_ready'].includes(lastReason)) break;
            await updateDelay(400);
          }
        } catch (err) {
          // An RPC error after dispatch is ambiguous. No second send.
          output2.appendLine('[extension] checkpoint dispatch unconfirmed; not retrying');
        }
        if (!dispatched && !ticket.claimed) {
          ticket.expires = 0;
          if (turn.dutyTaskId) globalThis.__ocPendingUpdateDutyTasks?.delete?.(liveSr);
          output2.appendLine(`[extension] checkpoint resume did not dispatch session=${dedupeKey} reason=${lastReason || 'unknown'}`);
          void vscode22.window.showWarningMessage('更新后未能确认原会话或模型，未重复发送。请在原会话核对进度。');
        } else {
          setTimeout(() => {
            if (!ticket.accepted && !ticket.finished) void vscode22.window.showWarningMessage('尚未收到断点载入回执，请查看原对话。不会自动重复发送。');
          }, 60000).unref?.();
        }
      }
      if (hasPendingReqs) {
        await updateDelay(300);
        const enrichedPending = [];
        for (const item of resumeChat.pendingRequests) {
          if (!item || !Array.isArray(item.requests) || !item.requests.length) continue;
          if (item.surface === "collab" && item.surfaceKey) {
            const ens = await globalThis.__ocAutomationWorkbenchUpdateState?.ensureCollabSession?.(item.surfaceKey).catch(() => null);
            enrichedPending.push({ ...item, ...(ens?.serializedData ? { serializedData: ens.serializedData } : {}) });
          } else if (item.surface === "blueprint" && item.surfaceKey) {
            const ens = await globalThis.__ocWorkAutomationUpdateState?.ensureBlueprintSession?.(item.surfaceKey).catch(() => null);
            enrichedPending.push({ ...item, ...(ens?.serializedData ? { serializedData: ens.serializedData } : {}) });
          } else {
            enrichedPending.push(item);
          }
        }
        if (enrichedPending.length) {
          try {
            const pr = await vscode22.commands.executeCommand('allde.chat.restorePendingRequests', enrichedPending);
            if (pr?.restored) output2.appendLine(`[extension] restored ${pr.restored} queued follow-up message(s) after source update`);
          } catch (errP) {
            output2.appendLine('[extension] restore pending requests failed: ' + (errP?.message || errP));
          }
        }
      }
    })().catch(err => output2.appendLine('[extension] checkpoint restoration stopped: ' + err.message));
  }
  if (process.env.ALLDE_TERMINAL_SMOKE === "1") {
    void ideToolBroker.runTerminalSmokeTest().then(
      (result) => output2.appendLine(`[terminal-smoke] PASS
${result}`),
      (error2) => output2.appendLine(`[terminal-smoke] FAIL ${error2 instanceof Error ? error2.stack ?? error2.message : String(error2)}`)
    );
  }
  if (process.env.ALLDE_LSP_SMOKE === "1") {
    void ideToolBroker.runLspSmokeTest().then(
      (result) => output2.appendLine(`[lsp-smoke] PASS
${result}`),
      (error2) => output2.appendLine(`[lsp-smoke] FAIL ${error2 instanceof Error ? error2.stack ?? error2.message : String(error2)}`)
    );
  }
  const bridgeSmokeDomain = process.env.ALLDE_BRIDGE_SMOKE_DOMAIN?.trim();
  const bridgeLocalSmoke = process.env.ALLDE_BRIDGE_SMOKE_LOCAL === "1";
  if (bridgeSmokeDomain || bridgeLocalSmoke) {
    void bridgeReady.then(() => bridgeLocalSmoke ? bridge.startLocalSmoke() : bridge.start(bridgeSmokeDomain)).then(
      (status) => output2.appendLine(`[bridge-smoke] READY local=${status.localUrl ?? "missing"} public=${status.publicUrl ?? "missing"}`),
      (error2) => output2.appendLine(`[bridge-smoke] FAIL ${error2 instanceof Error ? error2.stack ?? error2.message : String(error2)}`)
    );
  }
  void vscode22.chat.getCustomAgents(customAgentDiscoveryCts.token).then(
    (agents) => output2.appendLine(`[extension] custom agents discovered: ${agents.map((agent) => agent.name).join(", ") || "none"}`),
    (error2) => output2.appendLine(`[extension] custom agent discovery failed: ${error2 instanceof Error ? error2.message : String(error2)}`)
  );
}

// Kill every process this extension host started (tunnels, the bundled proxy core, portable
// tailscaled, stdio MCP servers such as windows-mcp, PTY shells and what they launched), so no
// survivor keeps files in the install folder locked after AllDe quits. Synchronous so it
// also works from the process "exit" handler; best effort and idempotent.
var childProcessSweepDone = false;
function killChildProcessTreesSync(reason) {
  if (childProcessSweepDone || process.platform !== "win32") return;
  childProcessSweepDone = true;
  // AllDe: both sweeps run in the native helper (native-helper.mjs) when it is built, so quitting starts no
  // hidden PowerShell; the PowerShell versions below are the fallback.
  try {
    const helper = nativeHelperIfReady();
    if (helper) {
      require("child_process").execFileSync(helper, ["exit-sweep", String(process.pid), require("path").dirname(process.execPath)], { windowsHide: true, timeout: 15e3, stdio: "ignore", cwd: require("os").tmpdir() });
      return;
    }
  } catch {
    /* fall back to PowerShell */
  }
  try {
    const cp = require("child_process");
    const script = `$ErrorActionPreference='SilentlyContinue'; Get-CimInstance Win32_Process -Filter "ParentProcessId=${process.pid}" | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -notlike '*apply-live-update*' -and $_.CommandLine -notlike '*allde-switch-*' -and $_.CommandLine -notlike '*--coordinated-update-v2*' } | ForEach-Object { & taskkill.exe /PID $_.ProcessId /T /F *> $null }`;
    cp.execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { windowsHide: true, timeout: 8e3, stdio: "ignore", cwd: require("os").tmpdir() });
  } catch {
    /* best effort: never block shutdown */
  }
  try {
    // ocOrphanSweep: a console host or helper whose parent already died can keep its working directory inside the
    // install (an orphaned conhost.exe held E:\\allde open for a day); end those so the folder can be moved.
    const cp = require("child_process"), os = require("os"), fs = require("fs"), path = require("path");
    const root = path.dirname(process.execPath).replace(/'/g, "''");
    const ps1 = path.join(os.tmpdir(), "allde-orphan-sweep.ps1");
    fs.writeFileSync(ps1, [
      "param([string]$Root)",
      "$ErrorActionPreference='SilentlyContinue'",
      "Add-Type -TypeDefinition @'",
      "using System; using System.Runtime.InteropServices; using System.Text;",
      "public static class OcCwd {",
      "  [DllImport(\"kernel32.dll\")] static extern IntPtr OpenProcess(int a, bool i, int pid);",
      "  [DllImport(\"kernel32.dll\")] static extern bool CloseHandle(IntPtr h);",
      "  [DllImport(\"kernel32.dll\")] static extern bool ReadProcessMemory(IntPtr h, IntPtr a, byte[] b, int n, out IntPtr r);",
      "  [DllImport(\"kernel32.dll\")] static extern bool IsWow64Process(IntPtr h, out bool w);",
      "  [DllImport(\"ntdll.dll\")] static extern int NtQueryInformationProcess(IntPtr h, int c, byte[] b, int n, out int r);",
      "  public static string Get(int pid) {",
      "    IntPtr h = OpenProcess(0x0410, false, pid); if (h == IntPtr.Zero) return null;",
      "    try { bool w; IsWow64Process(h, out w); if (w) return null;",
      "      var pbi = new byte[48]; int rl; if (NtQueryInformationProcess(h, 0, pbi, 48, out rl) != 0) return null;",
      "      long peb = BitConverter.ToInt64(pbi, 8); var b8 = new byte[8]; IntPtr rd;",
      "      if (!ReadProcessMemory(h, new IntPtr(peb + 0x20), b8, 8, out rd)) return null;",
      "      long pp = BitConverter.ToInt64(b8, 0); var us = new byte[16];",
      "      if (!ReadProcessMemory(h, new IntPtr(pp + 0x38), us, 16, out rd)) return null;",
      "      int len = BitConverter.ToUInt16(us, 0); long buf = BitConverter.ToInt64(us, 8);",
      "      var s = new byte[len]; if (!ReadProcessMemory(h, new IntPtr(buf), s, len, out rd)) return null;",
      "      return Encoding.Unicode.GetString(s);",
      "    } finally { CloseHandle(h); } }",
      "}",
      "'@",
      "$alive = @{}; Get-Process | ForEach-Object { $alive[$_.Id] = 1 }",
      "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.Name -notin 'AllDe.exe','explorer.exe' -and $_.CommandLine -notlike '*apply-live-update*' -and $_.CommandLine -notlike '*allde-switch-*' -and $_.CommandLine -notlike '*--coordinated-update-v2*' -and -not $alive.ContainsKey([int]$_.ParentProcessId) } | ForEach-Object {",
      "  $c = [OcCwd]::Get([int]$_.ProcessId); $x = [string]$_.ExecutablePath; if (($c -and $c.StartsWith($Root, [StringComparison]::OrdinalIgnoreCase)) -or ($x -and $x.StartsWith($Root, [StringComparison]::OrdinalIgnoreCase))) { & taskkill.exe /PID $_.ProcessId /T /F *> $null }",
      "}"
    ].join("\r\n"), "utf8");
    cp.execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", ps1, "-Root", root], { windowsHide: true, timeout: 12e3, stdio: "ignore", cwd: os.tmpdir() });
  } catch {
    /* best effort */
  }
}
process.once("exit", () => killChildProcessTreesSync("exit"));
// Build the native helper early, off the critical path, so the exit sweep never has to fall back to PowerShell.
if (process.platform === "win32") setTimeout(() => { ensureNativeHelper().catch(() => void 0); }, 3e3).unref?.();
async function deactivate() {
  try { globalThis.__ocFlushCanvasConsoleSync?.(); } catch {}
  try { globalThis.__ocFlushLearnedContext?.(); } catch {}
  const hub = activeWorkspaceHub;
  activeWorkspaceHub = void 0;
  const bridge = activeBridge;
  activeBridge = void 0;
  let firstError;
  try {
    if (bridge) await bridge.disposeAsync();
  } catch (error2) {
    firstError = error2;
  }
  try {
    if (hub) await hub.disposeAsync();
  } catch (error2) {
    firstError ??= error2;
  }
  killChildProcessTreesSync("deactivate");
  if (firstError) throw firstError;
}

// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  activate,
  deactivate
});
export { bridgeWorkspaceUri, bridgeDiffSnippet, activate, deactivate, extension_exports, vscode22, activeBridge, activeWorkspaceHub };
