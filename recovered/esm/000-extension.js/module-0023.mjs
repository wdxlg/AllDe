import { buildMcpConnectionPrompt, buildTaskHandoffPrompt } from "./task-handoff-prompts.mjs";
import { createLocalAssistantSourceLink } from './assistant-source-local.mjs';
import { createAutomationService } from './automation-store.mjs';
import { registerAutomationWorkbench } from './automation-workbench.mjs';
import { registerWorkAndAutomations } from './work-automation.mjs';
import { initializeBundledDefaults } from './default-bootstrap.mjs';
import { ocRegisterWebRemote } from './web-remote.mjs';
import { ocRegisterFloatBall } from './floatball.mjs';
import { globalSkillsDirectory as bundledSkillsDirectory } from './module-0025.mjs';
// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/opencode/dist/extension.js
// Original module marker: extensions/opencode/src/extension.ts
import { __export, __toCommonJS, __toESM, init_define_OPENCODE_BUILD_INFO } from "./module-0000.mjs";
import { registerSkillCenter } from "./module-0024.mjs";
import { ExternalMcpCenter } from "./module-0058.mjs";
import { IdeToolBroker } from "./module-0165.mjs";
import { BridgeManager } from "./module-0114.mjs";
import { BRIDGE_TASK_CLEANUP_BATCH_LIMIT } from "./module-0144.mjs";
import { WorkspaceHubController } from "./module-0184.mjs";
import { RuntimeClient } from "./module-0183.mjs";
import { OpenCodeLanguageModelProvider } from "./module-0171.mjs";
import { BranchStateStore } from "./module-0163.mjs";
import { registerOpenCodeNativeChat, applyBranchWorktreeCommand, discardBranchWorktreeCommand, cleanupBranchWorktreesCommand, cancelParallelBranchesCommand, manageParallelBranchesCommand } from "./module-0177.mjs";
import { codexAuthManager, onCodexAuthChange } from "./module-0162.mjs";
import { configureOpenCodeModel, setOpenCodeApiKey, manageOpenCodeProviders, getOpenCodeProvidersInsightsSummary, manageOpenCodeTools, manageOpenCodeCommands, manageOpenCodeSkills, manageOpenCodePlugins, manageOpenCodeThemes, manageOpenCodeMarket, manageOpenCodeMemory, openCodeAttachContext, initOpenCodeToolFilter } from "./module-0161.mjs";
import { testOpenAIModelsEndpoint } from "./module-0172.mjs";
import { bridgeNoticeText } from "./module-0113.mjs";
import { nativeHelperIfReady, ensureNativeHelper } from "./native-helper.mjs";


// extensions/opencode/src/extension.ts
var extension_exports = {};

__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate
});

module.exports = __toCommonJS(extension_exports);

init_define_OPENCODE_BUILD_INFO();


// extensions/opencode/src/extension.ts
var vscode22 = __toESM(require("vscode"));


// extensions/opencode/src/extension.ts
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

// OpenCode ae-fix27: 页面（网页类）放进侧栏等窄窗口时自动换行、去掉大边距。所有扩展网页统一注入一段窄宽样式。
var OC_NARROW_CSS = "@media (max-width: 600px) { html, body { overflow-x: hidden !important; } body { padding: 12px 10px 32px !important; } .hd-ic { display: none !important; } .search { margin: 0 !important; } pre, code { white-space: pre-wrap !important; word-break: break-word; } table { display: block; overflow-x: auto; max-width: 100%; } img, video, canvas, iframe { max-width: 100%; } input, select, textarea { max-width: 100% !important; box-sizing: border-box; } .hd { flex-wrap: wrap !important; gap: 8px; } .tabs { flex-wrap: wrap !important; overflow: visible !important; row-gap: 2px; } .tabs > button, .tabs > .tab { padding: 4px 8px !important; white-space: nowrap; } .search, .search input { width: 100% !important; box-sizing: border-box; } .toolbar { flex-wrap: wrap !important; } .toolbar > .search, .toolbar > select, .toolbar > label { flex: 1 1 100% !important; } .toolbar > select { width: 100% !important; } .bar, .row { flex-wrap: wrap !important; row-gap: 6px; } .item { flex-wrap: wrap !important; row-gap: 6px; } .item > .grow { flex: 1 1 100% !important; min-width: 0; } .item > .acts { margin-left: auto; } .name { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 6px; word-break: break-word; } .tag { white-space: normal !important; word-break: break-all; margin-left: 0 !important; } } @media (max-width: 600px) { .rv-bar { flex-wrap: wrap !important; row-gap: 4px; } .rv-tabs { flex: 1 1 100% !important; flex-wrap: wrap !important; overflow: visible !important; } .rv-ws { flex: 1 1 auto !important; width: auto !important; min-width: 0; } .rv-view { flex-direction: column !important; } .rv-side { width: auto !important; max-width: none !important; max-height: 35vh; border-right: 0 !important; border-bottom: 1px solid var(--vscode-panel-border, rgba(128,128,128,.25)); } .rv-editor { min-width: 0 !important; flex: 1 1 auto !important; } .rv-editor-head, .rv-subtabs { flex-wrap: wrap !important; row-gap: 4px; } .rv-name { min-width: 0 !important; flex: 1 1 100% !important; } .wk-tabs { flex-wrap: wrap !important; row-gap: 2px; } .wk-tab, .wk-tabs > button { flex: 0 0 auto !important; white-space: nowrap !important; } .wk-search { min-width: 0 !important; flex: 1 1 100% !important; } .tc-head { flex-wrap: wrap !important; row-gap: 4px; } .tc-head > h1 { white-space: nowrap !important; flex: 0 0 auto !important; } .tc-tabs { order: 5; flex: 1 1 100% !important; flex-wrap: wrap !important; overflow: visible !important; } .tc-tabs > button { white-space: nowrap; } }";
function ocInjectNarrowCss(html) {
  if (typeof html !== "string" || html.includes("oc-narrow-css")) return html;
  const m = /nonce="([^"]+)"/.exec(html);
  const tag = '<style id="oc-narrow-css"' + (m ? ' nonce="' + m[1] + '"' : "") + ">/* scrollbar-unify-20261128: 滚动条统一成原生样式（10px、方角、无箭头、主题色） */ ::-webkit-scrollbar{width:10px!important;height:10px!important;background:transparent!important} ::-webkit-scrollbar-button{display:none!important;width:0!important;height:0!important} ::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent!important;border:0!important;box-shadow:none!important} ::-webkit-scrollbar-thumb{background:var(--vscode-scrollbarSlider-background,rgba(121,121,121,.4))!important;border:0!important;border-radius:0!important;background-clip:border-box!important;box-shadow:none!important;min-height:20px} ::-webkit-scrollbar-thumb:hover{background:var(--vscode-scrollbarSlider-hoverBackground,rgba(100,100,100,.7))!important} ::-webkit-scrollbar-thumb:active{background:var(--vscode-scrollbarSlider-activeBackground,rgba(191,191,191,.4))!important} " + OC_NARROW_CSS + "</style>";
  const i = html.lastIndexOf("</head>");
  return i >= 0 ? html.slice(0, i) + tag + html.slice(i) : tag + html;
}
function ocPatchWebviewHtml(webview) {
  if (!webview || webview.__ocNarrow) return;
  let proto = webview, d;
  while (proto && !(d = Object.getOwnPropertyDescriptor(proto, "html"))) proto = Object.getPrototypeOf(proto);
  if (!d || !d.set || !d.get) return;
  Object.defineProperty(webview, "html", { configurable: true, enumerable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, ocInjectNarrowCss(v)); } });
  try { Object.defineProperty(webview, "__ocNarrow", { value: true }); } catch {}
}
function ocInstallNarrowWebviewCss(vs) {
  const w = vs.window;
  if (!w || w.__ocNarrowInstalled) return;
  const create = w.createWebviewPanel.bind(w);
  w.createWebviewPanel = (...args) => { const p = create(...args); try { ocPatchWebviewHtml(p.webview); } catch {} return p; };
  const reg = w.registerWebviewPanelSerializer?.bind(w);
  if (reg) w.registerWebviewPanelSerializer = (viewType, ser) => reg(viewType, { ...ser, deserializeWebviewPanel: (panel, state) => { try { ocPatchWebviewHtml(panel.webview); } catch {} return ser.deserializeWebviewPanel(panel, state); } });
  try { Object.defineProperty(w, "__ocNarrowInstalled", { value: true }); } catch {}
}

// OpenCode Data-Hub Settings Manager v2: 在设置中管理全局统一数据存储路径，安全确认防误触，切换路径自动搬迁全部数据并删除旧目录残留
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
    if (process.env.OPENCODE_DATA_POINTER_FILE) return process.env.OPENCODE_DATA_POINTER_FILE;
    if (process.platform === "win32") {
      return pathMod.join(process.env.APPDATA || pathMod.join(osMod.homedir(), "AppData", "Roaming"), "OpenCode", "data-location.json");
    }
    if (process.platform === "darwin") {
      return pathMod.join(osMod.homedir(), "Library", "Application Support", "OpenCode", "data-location.json");
    }
    return pathMod.join(process.env.XDG_CONFIG_HOME || pathMod.join(osMod.homedir(), ".config"), "OpenCode", "data-location.json");
  };
  const getDefaultRoot = () => {
    if (process.env.OPENCODE_DEFAULT_DATA_ROOT) return process.env.OPENCODE_DEFAULT_DATA_ROOT;
    if (process.platform === "win32") {
      return pathMod.join(process.env.LOCALAPPDATA || pathMod.join(osMod.homedir(), "AppData", "Local"), "OpenCode", "Data");
    }
    if (process.platform === "darwin") {
      return pathMod.join(osMod.homedir(), "Library", "Application Support", "OpenCode", "Data");
    }
    return pathMod.join(process.env.XDG_DATA_HOME || pathMod.join(osMod.homedir(), ".local", "share"), "OpenCode", "Data");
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
  // activeAtBoot is the TRUE live Data Hub mounted by this running OpenCode instance.
  const activeAtBoot = pathMod.resolve(process.env.OPENCODE_DATA_ROOT || process.env.VSCODE_PORTABLE || defaultRoot);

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
    const current = String(vs.workspace.getConfiguration("opencode").get("data.storagePath", "") || "").trim();
    if ((desired === "" && current === "") || (desired && current && samePath(desired, current))) return;
    syncingSetting = true;
    try {
      await vs.workspace.getConfiguration("opencode").update(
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
      return { ok: false, reason: "请输入完整的绝对文件夹路径（例如 D:\\OpenCode-Data），或留空以使用默认 C 盘目录。" };
    }
    const resolved = pathMod.resolve(trimmed);
    const parsed = pathMod.parse(resolved);
    if (parsed.root === resolved) {
      return { ok: false, reason: `不能直接将磁盘根目录（${resolved}）设为数据目录，请指定具体子文件夹（例如 ${pathMod.join(resolved, "OpenCode-Data")}）。` };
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
      process.env.APPDATA ? pathMod.join(process.env.APPDATA, "OpenCode") : "",
      process.env.LOCALAPPDATA ? pathMod.join(process.env.LOCALAPPDATA, "OpenCode") : ""
    ].filter(Boolean);
    for (const dir of forbidden) {
      if (samePath(resolved, dir)) {
        return { ok: false, reason: `不能将系统目录（${resolved}）直接设为 OpenCode 数据目录，请选择专门的新建文件夹。` };
      }
    }
    if (fsMod.existsSync(pathMod.join(resolved, "OpenCode.exe")) || fsMod.existsSync(pathMod.join(resolved, "resources", "app"))) {
      return { ok: false, reason: `不能将 OpenCode 程序安装目录（${resolved}）设为数据目录，请选择独立的数据文件夹。` };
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
      const waitScript = `const cp=require("child_process");const exe=${JSON.stringify(exe)};const pid=${Number(pid)};let n=0;const t=setInterval(()=>{n++;let alive=false;try{process.kill(pid,0);alive=true;}catch{}if(!alive||n>=30){clearInterval(t);const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;delete env.OPENCODE_DATA_ROOT;delete env.VSCODE_PORTABLE;delete env.OPENCODE_AUTOMATION_HOME;delete env.OPENCODE_MULTICA_HOME;delete env.HARK_ASR_HOME;const c=cp.spawn(exe,[],{env,detached:true,stdio:"ignore",windowsHide:false});c.unref();process.exit(0);}},400);`;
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
      void vs.window.showErrorMessage(`OpenCode 数据存储路径无效：${check.reason}`);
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
          `确认将 OpenCode 数据存储路径更改为「${targetRoot}」吗？重启后将自动把「${activeAtBoot}」中的全部对话、设置、密钥与规则搬迁至新目录，并彻底删除旧位置残留。`,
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
      `OpenCode 数据存储目录已设为「${targetRoot}」。重启后将自动把全部对话、设置、密钥与规则搬迁过去，并彻底删除旧目录「${activeAtBoot}」残留。`,
      "立即重启并完成迁移",
      "稍后手动重启"
    );
    if (action === "立即重启并完成迁移") {
      triggerRelaunchAndMigrate();
    }
  };

  let debounceTimer = null;
  context.subscriptions.push(
    vs.commands.registerCommand("opencode.selectDataStoragePath", async () => {
      const current = getStagedRoot();
      let defaultUri;
      try { defaultUri = vs.Uri.file(current); } catch {}
      const picked = await vs.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        defaultUri,
        openLabel: "设为 OpenCode 数据目录并迁移",
        title: "选择 OpenCode 全局数据存储文件夹（自动迁移现有数据并删除旧位置残留）"
      });
      if (!picked || !picked[0]) return;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      await applyNewStoragePath(picked[0].fsPath, { viaPicker: true });
    }),
    vs.commands.registerCommand("opencode.openDataStorageFolder", async () => {
      const target = fsMod.existsSync(getStagedRoot()) ? getStagedRoot() : activeAtBoot;
      try {
        await vs.env.openExternal(vs.Uri.file(target));
      } catch {}
    }),
    vs.workspace.onDidChangeConfiguration((event) => {
      if (syncingSetting || promptingUser) return;
      if (!event.affectsConfiguration("opencode.data.storagePath")) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (syncingSetting || promptingUser) return;
        const val = vs.workspace.getConfiguration("opencode").get("data.storagePath", "");
        void applyNewStoragePath(val, { viaPicker: false });
      }, 1500);
    }),
    { dispose() { if (debounceTimer) clearTimeout(debounceTimer); } }
  );
}

async function activate(context) {
  try { ocInstallNarrowWebviewCss(vscode22); } catch (e) { console.warn("[OpenCode] narrow css install failed", e); }
  const output2 = vscode22.window.createOutputChannel("OpenCode");
  try { ocRegisterDataStorageManager(context, vscode22, output2); } catch (e) { output2.appendLine("[data-hub] init failed: " + (e?.message || e)); }
  // OpenCode: 模型供应商先于耗时的初始化注册，否则启动后模型选择器会长时间显示 0 个模型
  const apiModelProvider = new OpenCodeLanguageModelProvider(context, "api");
  const codexModelProvider = new OpenCodeLanguageModelProvider(context, "codex");
  context.subscriptions.push(
    apiModelProvider,
    codexModelProvider,
    vscode22.lm.registerLanguageModelChatProvider("opencode", apiModelProvider),
    vscode22.lm.registerLanguageModelChatProvider("opencode-codex", codexModelProvider)
  );
  registerSkillCenter(context, output2);
  const externalMcp = new ExternalMcpCenter(context, output2);
  // Optional defaults must not abort activation before Bridge commands exist.
  // Keep failures visible; do not reset configuration or bypass tool guards.
  await initializeBundledDefaults(context,externalMcp.catalog,bundledSkillsDirectory,message=>output2.appendLine(message)).catch(error => {
    const detail = error instanceof Error ? error.message : String(error);
    output2.appendLine('[defaults] initialization failed; continuing Bridge activation: ' + detail);
    void vscode22.window.showWarningMessage('OpenCode 默认组件初始化失败：' + detail + '。Bridge 将继续初始化；请在输出面板查看详情。');
  });
  const ideToolBroker = new IdeToolBroker();
  const automation = createAutomationService(context, vscode22);
  await automation.initialize().catch(error => {
    output2.appendLine('[automation] ' + error.message);
    void vscode22.window.showWarningMessage('规则数据未初始化：' + error.message + '。原数据不会被重置，工作区操作将保持受限。');
  });
  const bridge = new BridgeManager(context, output2, ideToolBroker, externalMcp.catalog, automation);
  registerAutomationWorkbench(context, bridge, output2);
  // 工作（看板）与自动化（定时运行，关闭时经 Windows 计划任务唤起）；见 docs/work-and-automations.md
  try { registerWorkAndAutomations(context, bridge, output2); } catch (error) { output2.appendLine('[work] 初始化失败：' + (error instanceof Error ? error.message : String(error))); }
  externalMcp.attachBridge(bridge);
  activeBridge = bridge;
  const performanceItem=vscode22.window.createStatusBarItem(vscode22.StatusBarAlignment.Left,10);
  performanceItem.name='OpenCode AI scheduling';performanceItem.command='opencode.bridge.showConcurrency';
  const updatePerformance=()=>{const c=bridge.getConcurrencyStatus();const text=`$(pulse) AI ${c.active+c.external.active} | 队列 ${c.waiting+c.external.waiting}`;if(performanceItem.text!==text)performanceItem.text=text;performanceItem.tooltip=`内置 ${c.active}/${c.limit}; 外部 ${c.external.active}/${c.external.limit}; 最近排队 ${c.lastTiming.queueWaitMs||0}ms / 执行 ${c.lastTiming.executionMs||0}ms`;};
  updatePerformance();performanceItem.show();const performanceTimer=setInterval(updatePerformance,2000);performanceTimer.unref?.();
  context.subscriptions.push(performanceItem,{dispose(){clearInterval(performanceTimer);}},vscode22.commands.registerCommand('opencode.bridge.showConcurrency',()=>{const c=bridge.getConcurrencyStatus();output2.appendLine('[scheduler] '+JSON.stringify(c));output2.show(true);return c;}));
  const bridgeReady = bridge.initialize();
  const workspaceHub = new WorkspaceHubController(context, bridge, output2);
  activeWorkspaceHub = workspaceHub;
  // OpenCode web-remote-20261122: /web/ 网页端（默认关闭；开关、地址、访问密码在 Bridge 页「网页端」）
  try { context.subscriptions.push(ocRegisterWebRemote(context, bridge, output2)); } catch (error) { output2.appendLine("[web-remote] 初始化失败：" + (error instanceof Error ? error.message : String(error))); }
  // floatball-20261125：悬浮球对话面板（窗口在主进程 opencode-floatball.mjs，页面 / 接口在 floatball.mjs）
  try { context.subscriptions.push(ocRegisterFloatBall(context, output2)); } catch (error) { output2.appendLine("[floatball] 初始化失败：" + (error instanceof Error ? error.message : String(error))); }
  context.subscriptions.push(createLocalAssistantSourceLink(context, { bridge, workspaceHub, trusted: () => vscode22.workspace.isTrusted, log: message => output2.appendLine(message) }));
  const runtime = new RuntimeClient(
    context,
    output2,
    ideToolBroker,
    (name, args, ownerId, signal, toolInvocationToken, nativeSession) => bridge.dispatchChatTool(name, args, ownerId, signal, toolInvocationToken, nativeSession),
    automation
  );
  const branchStore = new BranchStateStore(context, output2);
  const participant = registerOpenCodeNativeChat(context, runtime, output2, {
    opencode: apiModelProvider,
    "opencode-codex": codexModelProvider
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
      if (event.affectsConfiguration("opencode.model")) apiModelProvider.refresh();
    }),
    onCodexAuthChange(() => codexModelProvider.refresh()),
    // OpenCode: 提供商列表或密钥变化时刷新模型选择器
    vscode22.commands.registerCommand("opencode.providers.refreshModels", () => apiModelProvider.refresh()),
    context.secrets.onDidChange((event) => {
      if (String(event?.key || "").startsWith("opencode.provider.")) apiModelProvider.refresh();
    }),
    vscode22.commands.registerCommand("opencode.codex.openView", async () => {
      await vscode22.commands.executeCommand("aiCustomization.openManagementEditor", "codex");
    }),
    vscode22.commands.registerCommand("opencode.configureModel", async () => {
      const changed = await configureOpenCodeModel(context);
      if (changed) {
        apiModelProvider.refresh();
        await vscode22.window.showInformationMessage("OpenCode model configuration saved.");
      }
    }),
    vscode22.commands.registerCommand("opencode.setApiKey", () => setOpenCodeApiKey(context)),
    (initOpenCodeToolFilter(context), vscode22.commands.registerCommand("opencode.manageTools", () => manageOpenCodeTools(context))),
    vscode22.commands.registerCommand("opencode.manageCommands", () => manageOpenCodeCommands(context)),
    vscode22.commands.registerCommand("opencode.manageSkills", () => manageOpenCodeSkills(context)),
    vscode22.commands.registerCommand("opencode.managePlugins", () => manageOpenCodePlugins(context)),
    vscode22.commands.registerCommand("opencode.manageThemes", (tab) => manageOpenCodeThemes(context, typeof tab === "string" ? tab : void 0)),
    vscode22.commands.registerCommand("opencode.openMarket", (tab, opts) => manageOpenCodeMarket(context, typeof tab === "string" ? tab : void 0, opts && typeof opts === "object" ? opts : void 0)),
    // OpenCode memory-step01: 记忆库窗口
    vscode22.commands.registerCommand("opencode.openMemory", () => manageOpenCodeMemory(context)),
    vscode22.commands.registerCommand("opencode.attachContext", () => openCodeAttachContext(context)),
    vscode22.commands.registerCommand("opencode.manageProviders", async () => {
      await manageOpenCodeProviders(context, () => apiModelProvider.refresh());
    }),
    vscode22.commands.registerCommand("opencode.providers.insightsSummary", async (force) => {
      return getOpenCodeProvidersInsightsSummary(context, !!force);
    }),
    vscode22.commands.registerCommand("opencode.branch.getGroupState", async (groupId) => {
      if (typeof groupId !== "string" || !groupId) return void 0;
      await branchStore.ensureLoaded();
      return branchStore.getState(groupId);
    }),
    vscode22.commands.registerCommand("opencode.branch.adoptVariant", async (groupId, variantId) => {
      if (typeof groupId !== "string" || typeof variantId !== "string" || !groupId || !variantId) return;
      await branchStore.ensureLoaded();
      branchStore.adopt(groupId, variantId);
    }),
    vscode22.commands.registerCommand("opencode.branch.setActiveVariant", async (groupId, variantId) => {
      if (typeof groupId !== "string" || typeof variantId !== "string" || !groupId || !variantId) return;
      await branchStore.ensureLoaded();
      branchStore.setActiveVariant(groupId, variantId);
    }),
    vscode22.commands.registerCommand("opencode.pickMergeModel", async () => {
      const models = await vscode22.lm.selectChatModels({ vendor: "opencode" });
      const codexModels = await vscode22.lm.selectChatModels({ vendor: "opencode-codex" });
      const all = [...models, ...codexModels];
      if (all.length === 0) {
        await vscode22.window.showWarningMessage("No OpenCode models available to pick as the merge model.");
        return;
      }
      const current = vscode22.workspace.getConfiguration("opencode").get("multiModel.mergeModel", "");
      const picked = await vscode22.window.showQuickPick(
        all.map((model) => ({
          label: model.name,
          description: `${model.vendor}/${model.id}`,
          detail: current === `${model.vendor}/${model.id}` ? "Current merge model" : void 0,
          vendor: model.vendor,
          id: model.id
        })),
        { title: "Multi-Model Rounds \xB7 Select Merge Model", placeHolder: "Select the model that verifies and summarizes the branch plans" }
      );
      if (!picked) return;
      await vscode22.workspace.getConfiguration("opencode").update(
        "multiModel.mergeModel",
        `${picked.vendor}/${picked.id}`,
        vscode22.ConfigurationTarget.Global
      );
      await vscode22.window.showInformationMessage(`Merge model set to ${picked.label} (${picked.vendor}/${picked.id})`);
    }),
    vscode22.commands.registerCommand("opencode.pickBranchModels", async () => {
      const models = await vscode22.lm.selectChatModels({ vendor: "opencode" });
      const codexModels = await vscode22.lm.selectChatModels({ vendor: "opencode-codex" });
      const all = [...models, ...codexModels];
      if (all.length === 0) {
        await vscode22.window.showWarningMessage("\u6CA1\u6709\u53EF\u7528\u7684 OpenCode \u6A21\u578B\uFF0C\u65E0\u6CD5\u8BBE\u7F6E\u591A\u6A21\u578B\u5206\u652F\u3002");
        return;
      }
      const configuration = vscode22.workspace.getConfiguration("opencode");
      const current = configuration.get("multiModel.branchModels", []);
      const currentList = Array.isArray(current) ? current.filter((item) => typeof item === "string") : [];
      const picked = await vscode22.window.showQuickPick(
        all.map((model) => {
          const identifier = `${model.vendor}/${model.id}`;
          return { label: model.name, description: identifier, picked: currentList.includes(identifier), identifier };
        }),
        { title: "\u591A\u6A21\u578B\u535A\u5F08 \u00B7 \u9009\u62E9\u4E00\u952E\u5206\u652F\u6A21\u578B", placeHolder: "\u52FE\u9009\u70B9\u51FB\u300C\u591A\u6A21\u578B\u5206\u652F\u300D\u65F6\u4F9D\u6B21\u4F5C\u7B54\u7684\u6A21\u578B\uFF08\u6309\u5217\u8868\u987A\u5E8F\u751F\u6210\uFF09", canPickMany: true }
      );
      if (!picked) return;
      const order = all.map((model) => `${model.vendor}/${model.id}`);
      const chosen = picked.map((item) => item.identifier);
      const kept = currentList.filter((identifier) => chosen.includes(identifier));
      const added = chosen.filter((identifier) => !kept.includes(identifier)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
      await configuration.update("multiModel.branchModels", [...kept, ...added], vscode22.ConfigurationTarget.Global);
    }),
    vscode22.commands.registerCommand("opencode.multiModel.applyBranch", async (info) => applyBranchWorktreeCommand(info, output2)),
    vscode22.commands.registerCommand("opencode.multiModel.discardBranch", async (info) => discardBranchWorktreeCommand(info)),
    vscode22.commands.registerCommand("opencode.multiModel.cleanupWorktrees", async () => cleanupBranchWorktreesCommand(context)),
    vscode22.commands.registerCommand("opencode.multiModel.cancelParallelBranches", async (batchId, abandon) => cancelParallelBranchesCommand(typeof batchId === "string" ? batchId : void 0, abandon === true, output2)),
    vscode22.commands.registerCommand("opencode.multiModel.manageParallelBranches", async () => manageParallelBranchesCommand(output2)),
    vscode22.commands.registerCommand("opencode.testApiEndpoint", async (input = {}) => {
      const baseUrl = typeof input?.baseUrl === "string" ? input.baseUrl.trim() : "";
      const apiKey = typeof input?.apiKey === "string" ? input.apiKey.trim() : "";
      if (!baseUrl) return { ok: false, error: "Missing API endpoint URL." };
      return testOpenAIModelsEndpoint(baseUrl, apiKey, input.protocol, (diagnostic) => output2.appendLine(diagnostic));
    }),
    vscode22.commands.registerCommand("opencode.codex.login", async () => {
      const status = await codexAuthManager.getStatus();
      if (status.signedIn) {
        void vscode22.window.showWarningMessage(
          `Already signed in to Codex as ${status.account?.email ?? status.account?.accountId}. Sign out first to switch accounts.`,
          "OK"
        );
        return;
      }
      try {
        await vscode22.window.withProgress(
          {
            location: vscode22.ProgressLocation.Notification,
            title: "Codex sign-in: complete the authorization in your browser\u2026",
            cancellable: true
          },
          async (_progress, progressToken) => {
            const account = await codexAuthManager.startLogin(progressToken);
            codexModelProvider.refresh();
            void vscode22.window.showInformationMessage(
              `Signed in to Codex as ${account.email ?? account.accountId}${account.planType ? ` (${account.planType})` : ""}. Codex models are now available in the Chat model picker.`
            );
          }
        );
      } catch (error2) {
        if (error2 instanceof vscode22.CancellationError) return;
        void vscode22.window.showErrorMessage(`Codex sign-in failed: ${error2 instanceof Error ? error2.message : String(error2)}`);
      }
    }),
    vscode22.commands.registerCommand("opencode.codex.logout", async () => {
      const status = await codexAuthManager.getStatus();
      if (!status.signedIn) {
        void vscode22.window.showInformationMessage("Not signed in to Codex.");
        return;
      }
      const choice = await vscode22.window.showWarningMessage(
        `Sign out of Codex as ${status.account?.email ?? status.account?.accountId}? This also signs out the official Codex CLI.`,
        { modal: true },
        "Sign Out"
      );
      if (choice !== "Sign Out") return;
      try {
        await codexAuthManager.signOut();
        codexModelProvider.refresh();
        void vscode22.window.showInformationMessage("Signed out of Codex.");
      } catch (error2) {
        void vscode22.window.showErrorMessage(`Failed to sign out of Codex: ${error2 instanceof Error ? error2.message : String(error2)}`);
      }
    }),
    vscode22.commands.registerCommand("opencode.codex.relogin", async () => {
      const status = await codexAuthManager.getStatus();
      if (status.signedIn) {
        const choice = await vscode22.window.showWarningMessage(
          `Sign in to Codex again as a different account? This signs out ${status.account?.email ?? status.account?.accountId} and the official Codex CLI first.`,
          { modal: true },
          "Sign In Again"
        );
        if (choice !== "Sign In Again") return;
        try {
          await codexAuthManager.signOut();
        } catch (error2) {
          void vscode22.window.showErrorMessage(`Failed to prepare Codex sign-in: ${error2 instanceof Error ? error2.message : String(error2)}`);
          return;
        }
      }
      await vscode22.commands.executeCommand("opencode.codex.login");
    }),
    vscode22.commands.registerCommand("opencode.selectSourceRepoFolder", async () => {
      const picked = await vscode22.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false, openLabel: "设为 OpenCode 源码仓目录", title: "选择包含 opencode/ 构建产物的 OpenCode-Source 源码根目录" });
      const chosen = picked?.[0]?.fsPath;
      if (!chosen) return;
      await vscode22.workspace.getConfiguration("opencode.update").update("sourceRepoPath", chosen, vscode22.ConfigurationTarget.Global);
      await context.globalState.update("opencode.lastKnownSourceRepoRoot", chosen);
      void vscode22.window.showInformationMessage(`已记住 OpenCode 源码仓目录：${chosen}`);
      return chosen;
    }),
    setTimeout(async () => {
      try {
        const __ocPrewarmSyncCacheTimer = true; void __ocPrewarmSyncCacheTimer;
        const fsP = require("node:fs"), pathP = require("node:path");
        const tDir = pathP.dirname(process.execPath);
        const dRel = pathP.join(tDir, "OPENCODE-RELEASE.json");
        const sRel = pathP.join("E:\\OpenCode-Source", "opencode", "OPENCODE-RELEASE.json");
        if (!fsP.existsSync(dRel)) return;
        const dstReceipt = JSON.parse(await fsP.promises.readFile(dRel, "utf8"));
        if (!Array.isArray(dstReceipt?.files)) return;
        const m = new Map();
        for (const f of dstReceipt.files) {
          const k = String(f.path || f.rel || "").replaceAll("\\", "/");
          if (k) m.set(k, f);
        }
        const cache = (globalThis.__ocExtSyncRamCache = { dstDir: tDir, dstMap: m, dstCommit: dstReceipt.sourceCommit || null, srcPath: "", srcMtime: -1, srcSize: -1, info: null });
        const refreshSrc = async () => {
          try {
            if (!fsP.existsSync(sRel)) return;
            const st = fsP.statSync(sRel);
            if (cache.srcPath === sRel && cache.srcMtime === st.mtimeMs && cache.srcSize === st.size) return;
            const srcReceipt = JSON.parse(await fsP.promises.readFile(sRel, "utf8"));
            if (!Array.isArray(srcReceipt?.files)) return;
            let changedFiles = 0, unchangedFiles = 0, copyBytes = 0, totalManagedFiles = 0;
            for (const meta of srcReceipt.files) {
              const relKey = String(meta?.path || meta?.rel || "").replaceAll("\\", "/");
              if (!relKey || relKey.toLowerCase() === "opencode-release.json") continue;
              totalManagedFiles++;
              const prev = m.get(relKey);
              if (prev && prev.sha256 === meta.sha256 && prev.bytes === meta.bytes) unchangedFiles++;
              else { changedFiles++; copyBytes += meta.bytes || 0; }
            }
            cache.srcPath = sRel; cache.srcMtime = st.mtimeMs; cache.srcSize = st.size;
            cache.info = { ok: true, sourceCommit: srcReceipt.sourceCommit || "unknown", previousCommit: cache.dstCommit, changedFiles, removedFiles: 0, unchangedFiles, totalManagedFiles, copyBytes };
          } catch {}
        };
        await refreshSrc();
        fsP.watchFile(sRel, { persistent: false, interval: 4000 }, () => { void refreshSrc(); });
      } catch {}
    }, 1200),
    vscode22.commands.registerCommand("opencode.warmupSyncExternal", () => true),
    vscode22.commands.registerCommand("opencode.syncExternalRuntime", async (opts) => {
      const fsSync = require("node:fs"), pathSync = require("node:path"), cpSync = require("node:child_process"), osSync = require("node:os");
      const targetDir = pathSync.dirname(process.execPath);
      const isValidRepo = (dir) => {
        if (!dir || typeof dir !== "string") return false;
        try {
          const r = pathSync.resolve(dir.trim());
          const relJson = pathSync.join(r, "opencode", "OPENCODE-RELEASE.json");
          const syncCjs = pathSync.join(r, "scripts", "sync-external-runtime.cjs");
          return fsSync.existsSync(relJson) && fsSync.existsSync(syncCjs);
        } catch { return false; }
      };
      const discoverRepoRoot = () => {
        const DEFAULT_SOURCE_REPO = "E:\\OpenCode-Source";
        const cfgPath = String(vscode22.workspace.getConfiguration("opencode.update").get("sourceRepoPath", DEFAULT_SOURCE_REPO) || DEFAULT_SOURCE_REPO).trim();
        if (isValidRepo(cfgPath)) return pathSync.resolve(cfgPath);
        const lastKnown = context.globalState.get("opencode.lastKnownSourceRepoRoot");
        if (isValidRepo(lastKnown)) return pathSync.resolve(String(lastKnown));
        if (isValidRepo(DEFAULT_SOURCE_REPO)) return pathSync.resolve(DEFAULT_SOURCE_REPO);
        const candidates = new Set();
        const addCand = (p) => { if (p && typeof p === "string") candidates.add(pathSync.resolve(p)); };
        for (const wf of vscode22.workspace.workspaceFolders ?? []) {
          let cur = wf?.uri?.fsPath;
          for (let d = 0; d < 4 && cur; d++) { addCand(cur); const par = pathSync.dirname(cur); if (par === cur) break; cur = par; }
        }
        addCand(pathSync.resolve(targetDir, "..", "OpenCode-Source"));
        addCand(pathSync.resolve(targetDir, ".."));
        const home = osSync.homedir();
        for (const sub of ["OpenCode-Source", "Desktop/OpenCode-Source", "Documents/OpenCode-Source", "source/OpenCode-Source", "code/OpenCode-Source"]) addCand(pathSync.join(home, sub));
        if (process.platform === "win32") {
          for (const ch of "DEFGHIJKLMNOPQRSTUVWXYZC") {
            if (!fsSync.existsSync(ch + ":\\")) continue;
            for (const sub of ["OpenCode-Source", "opencode-source", "code\\OpenCode-Source", "Projects\\OpenCode-Source", "dev\\OpenCode-Source", "src\\OpenCode-Source"]) {
              addCand(`${ch}:\\${sub}`);
            }
          }
        }
        let best = "", bestTs = -1;
        for (const c of candidates) {
          if (!isValidRepo(c)) continue;
          let ts = 0;
          try {
            const rj = JSON.parse(fsSync.readFileSync(pathSync.join(c, "opencode", "OPENCODE-RELEASE.json"), "utf8"));
            ts = Date.parse(rj?.publishedAt || rj?.updatedAt || "") || fsSync.statSync(pathSync.join(c, "opencode", "OPENCODE-RELEASE.json")).mtimeMs || 0;
          } catch {}
          if (ts > bestTs) { bestTs = ts; best = c; }
        }
        return best;
      };
      let wsFolder = (opts && typeof opts.wsFolder === "string" && isValidRepo(opts.wsFolder)) ? pathSync.resolve(opts.wsFolder) : discoverRepoRoot();
      if (!wsFolder) {
        const pickBtn = await vscode22.window.showWarningMessage("未自动扫到包含 opencode 新版产物的源码目录（需先跑过 打包.cmd）。是否手动指定源码仓目录？", { modal: true }, "选择源码仓目录…");
        if (pickBtn !== "选择源码仓目录…") return;
        const manual = await vscode22.commands.executeCommand("opencode.selectSourceRepoFolder");
        if (!manual || !isValidRepo(String(manual))) {
          if (manual) void vscode22.window.showErrorMessage(`目录 ${manual} 下未找到 opencode/OPENCODE-RELEASE.json 或 scripts/sync-external-runtime.cjs。`);
          return;
        }
        wsFolder = pathSync.resolve(String(manual));
      }
      void context.globalState.update("opencode.lastKnownSourceRepoRoot", wsFolder);
      const srcRuntimeDir = pathSync.join(wsFolder, "opencode");
      if (pathSync.resolve(srcRuntimeDir).toLowerCase() === pathSync.resolve(targetDir).toLowerCase()) {
        void vscode22.window.showInformationMessage(`当前窗口运行的正是源码构建目录（${srcRuntimeDir}）本身，无需自我同步。`);
        return;
      }
      const scriptPath = pathSync.join(wsFolder, "scripts", "sync-external-runtime.cjs");
      const srcOpenCodeExe = pathSync.join(srcRuntimeDir, "OpenCode.exe");
      const sysNodeExe = "C:\\Program Files\\nodejs\\node.exe";
      const extRunner = fsSync.existsSync(sysNodeExe) && !sysNodeExe.toLowerCase().startsWith(targetDir.toLowerCase()) ? sysNodeExe : (fsSync.existsSync(srcOpenCodeExe) ? srcOpenCodeExe : process.execPath);
      const extEnv = /OpenCode\.exe$/i.test(extRunner) ? { ...process.env, ELECTRON_RUN_AS_NODE: "1" } : (() => { const e = { ...process.env }; delete e.ELECTRON_RUN_AS_NODE; return e; })();

      // 极速内存预热与 <1ms 零延迟比对：缓存当前运行实例清单与源码产物清单（按 mtimeMs+size 自动失效刷新）
      let info = null;
      try {
        const srcRelPath = pathSync.join(srcRuntimeDir, "OPENCODE-RELEASE.json");
        const dstRelPath = pathSync.join(targetDir, "OPENCODE-RELEASE.json");
        if (fsSync.existsSync(srcRelPath) && fsSync.existsSync(dstRelPath)) {
          const cache = globalThis.__ocExtSyncRamCache || (globalThis.__ocExtSyncRamCache = { dstDir: "", dstMap: null, dstCommit: null, srcPath: "", srcMtime: -1, srcSize: -1, info: null });
          if (!cache.dstMap || cache.dstDir !== targetDir) {
            const dstReceipt = JSON.parse(await fsSync.promises.readFile(dstRelPath, "utf8"));
            if (Array.isArray(dstReceipt?.files)) {
              const m = new Map();
              for (const f of dstReceipt.files) {
                const k = String(f.path || f.rel || "").replaceAll("\\", "/");
                if (k) m.set(k, f);
              }
              cache.dstDir = targetDir;
              cache.dstMap = m;
              cache.dstCommit = dstReceipt.sourceCommit || null;
            }
          }
          const srcSt = fsSync.statSync(srcRelPath);
          if (cache.dstMap && cache.srcPath === srcRelPath && cache.srcMtime === srcSt.mtimeMs && cache.srcSize === srcSt.size && cache.info) {
            info = cache.info;
          } else if (cache.dstMap) {
            const srcReceipt = JSON.parse(await fsSync.promises.readFile(srcRelPath, "utf8"));
            if (Array.isArray(srcReceipt?.files) && srcReceipt.files.length > 0) {
              let changedFiles = 0, unchangedFiles = 0, copyBytes = 0, totalManagedFiles = 0;
              for (const meta of srcReceipt.files) {
                const relKey = String(meta?.path || meta?.rel || "").replaceAll("\\", "/");
                if (!relKey || relKey.toLowerCase() === "opencode-release.json") continue;
                totalManagedFiles++;
                const prev = cache.dstMap.get(relKey);
                if (prev && prev.sha256 === meta.sha256 && prev.bytes === meta.bytes) {
                  unchangedFiles++;
                } else {
                  changedFiles++;
                  copyBytes += meta.bytes || 0;
                }
              }
              info = {
                ok: true,
                sourceCommit: srcReceipt.sourceCommit || "unknown",
                previousCommit: cache.dstCommit,
                changedFiles,
                removedFiles: 0,
                unchangedFiles,
                totalManagedFiles,
                copyBytes
              };
              cache.srcPath = srcRelPath;
              cache.srcMtime = srcSt.mtimeMs;
              cache.srcSize = srcSt.size;
              cache.info = info;
            }
          }
        }
      } catch {}

      if (opts && opts.skipConfirm === true) {
        info = { ok: true, changedFiles: 1, removedFiles: 0, copyBytes: 0 };
      }
      if (!info) {
        try {
          info = await vscode22.window.withProgress(
            { location: vscode22.ProgressLocation.Notification, title: "OpenCode：正在快速预检源码新版差异…", cancellable: false },
            () => new Promise((resolve, reject) => {
              cpSync.execFile(extRunner, [scriptPath, "--dry-run", "--json", "--source", srcRuntimeDir, "--target", targetDir], { cwd: osSync.tmpdir(), env: extEnv, encoding: "utf8", windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
                if (err) reject(new Error(stderr || err.message));
                else {
                  try { resolve(JSON.parse(String(stdout || "").trim())); } catch (pe) { reject(pe); }
                }
              });
            })
          );
        } catch (err) {
          void vscode22.window.showErrorMessage("增量同步预检失败：" + (err?.message || String(err)));
          return;
        }
      }

      if (!info.changedFiles && !info.removedFiles) {
        const samePick = await vscode22.window.showInformationMessage(
          "当前运行版已与源码新版一致",
          {
            modal: true,
            detail: `默认源码路径：${srcRuntimeDir}${info.sourceCommit ? `\n源码提交：${String(info.sourceCommit).slice(0, 8)}` : ""}\n当前运行目录：${targetDir}\n核验受管文件：${info.totalManagedFiles || info.unchangedFiles} 个全部一致（0 个待更新）。`
          },
          "更改源码路径…"
        );
        if (samePick === "更改源码路径…") {
          const changedRepo = await vscode22.commands.executeCommand("opencode.selectSourceRepoFolder");
          if (changedRepo) void vscode22.commands.executeCommand("opencode.syncExternalRuntime");
        }
        return;
      }

      const pick = (opts && opts.skipConfirm === true) ? "确认更新并重启" : await vscode22.window.showInformationMessage(
        "确认从源码新版更新 OpenCode 并重启吗？",
        {
          modal: true,
          detail: `源码新版路径：${srcRuntimeDir}${info.sourceCommit ? ` (commit ${String(info.sourceCommit).slice(0, 8)})` : ""}\n当前运行目录：${targetDir}\n本次变更明细：新增/更新 ${info.changedFiles} 个文件，清理废弃 ${info.removedFiles || 0} 个文件（共 ${((info.copyBytes || 0) / 1024 / 1024).toFixed(1)} MB）\n数据安全保障：历史对话、设置、密钥与 MCP/Skill 数据 100% 原样保留，失败自动回滚。`
        },
        "确认更新并重启",
        "更改源码路径…"
      );
      if (pick === "更改源码路径…") {
        const changedRepo = await vscode22.commands.executeCommand("opencode.selectSourceRepoFolder");
        if (changedRepo) void vscode22.commands.executeCommand("opencode.syncExternalRuntime");
        return;
      }
      if (pick !== "确认更新并重启") return;

      try { globalThis.__ocFlushCanvasConsoleSync?.(); } catch {}
      try { globalThis.__ocFlushLearnedContext?.(); } catch {}

      // 用户已明确点击“确认更新并重启”，临时跳过重复的关闭确认弹窗，由后台独立进程在更新完毕重启前自动恢复原配置
      let restoreConfirmB64 = "";
      let userSettingsPath = "";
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
            new Promise((r) => setTimeout(r, 400))
          ]);
        }
      } catch {}

      const tmpWorker = pathSync.join(osSync.tmpdir(), `opencode-sync-worker-${Date.now()}.cjs`);
      fsSync.copyFileSync(scriptPath, tmpWorker);
      const workerArgs = [tmpWorker, "--worker", "--yes", "--source", srcRuntimeDir, "--target", targetDir, "--relaunch"];
      if (restoreConfirmB64) workerArgs.push("--restore-confirm-close", restoreConfirmB64);
      if (userSettingsPath) workerArgs.push("--settings-path", userSettingsPath);

      // 优先直接在 WMI 独立会话启动 worker（附带 --detached-wmi），确保在调用 workbench.action.quit 前彻底脱离当前 Job Object
      let spawnedWmi = false;
      if (process.platform === "win32") {
        try {
          const q = (s) => `"${String(s).replace(/"/g, '\\"')}"`;
          const wmiArgs = [...workerArgs, "--detached-wmi"];
          const cmdLine = /OpenCode\.exe$/i.test(extRunner)
            ? `cmd.exe /d /s /c "set ELECTRON_RUN_AS_NODE=1&& ${[q(extRunner), ...wmiArgs.map(q)].join(" ")}"`
            : [q(extRunner), ...wmiArgs.map(q)].join(" ");
          const ps = [
            "$si = New-CimInstance -ClientOnly -ClassName Win32_ProcessStartup -Property @{ ShowWindow = [uint16]0 }",
            `$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${cmdLine.replace(/'/g, "''")}'; CurrentDirectory = '${osSync.tmpdir().replace(/'/g, "''")}'; ProcessStartupInformation = $si }`,
            'Write-Output "$($r.ReturnValue):$($r.ProcessId)"'
          ].join("; ");
          await new Promise((resolve) => {
            cpSync.execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { windowsHide: true, timeout: 10000 }, (err, stdout) => {
              const m = String(stdout || "").trim().match(/(\d+):(\d+)/);
              if (!err && m && Number(m[1]) === 0 && Number(m[2]) > 0) spawnedWmi = true;
              resolve();
            });
          });
        } catch {}
      }
      if (!spawnedWmi) {
        const child = cpSync.spawn(extRunner, workerArgs, {
          cwd: osSync.tmpdir(),
          env: extEnv,
          detached: true,
          stdio: "ignore",
          windowsHide: true
        });
        child.unref();
        await new Promise((r) => setTimeout(r, 500));
      }
      void vscode22.commands.executeCommand("workbench.action.quit");
    }),
    vscode22.commands.registerCommand("opencode.codex.getStatus", () => codexAuthManager.getStatus()),
    vscode22.commands.registerCommand("opencode.codex.status", async () => {
      const status = await codexAuthManager.getStatus();
      if (!status.signedIn) {
        await vscode22.window.showInformationMessage("Not signed in to Codex. Run 'OpenCode: Sign in with Codex' to use ChatGPT subscription models.");
        return;
      }
      const account = status.account;
      const expiry = status.expiresAt ? new Date(status.expiresAt * 1e3).toLocaleString() : void 0;
      await vscode22.window.showInformationMessage(
        `Signed in to Codex as ${account?.email ?? account?.accountId}${account?.planType ? ` \xB7 ${account.planType}` : ""}${expiry ? ` \xB7 access token expires ${expiry}` : ""}.`
      );
    }),
    vscode22.commands.registerCommand("opencode.restartRuntime", async () => {
      try {
        const hello = await runtime.restart();
        await vscode22.window.showInformationMessage(
          `OpenCode Runtime restarted \xB7 pid ${hello.pid} \xB7 protocol ${hello.protocolVersion} \xB7 ${hello.tools.length} tools`
        );
      } catch (error2) {
        await vscode22.window.showErrorMessage(`Failed to restart OpenCode Runtime: ${error2 instanceof Error ? error2.message : String(error2)}`);
      }
    }),
    vscode22.commands.registerCommand("opencode.showRuntimeStatus", async () => {
      try {
        const hello = await runtime.hello();
        await vscode22.window.showInformationMessage(
          `OpenCode Runtime connected \xB7 pid ${hello.pid} \xB7 protocol ${hello.protocolVersion} \xB7 ${hello.tools.length} tools`
        );
      } catch (error2) {
        await vscode22.window.showErrorMessage(`OpenCode Runtime unavailable: ${error2 instanceof Error ? error2.message : String(error2)}`);
      }
    }),
    vscode22.commands.registerCommand("opencode.openChat", async () => {
      await vscode22.commands.executeCommand("workbench.action.chat.open");
      await vscode22.commands.executeCommand("_opencode.bridge.showChat");
    }),
    vscode22.commands.registerCommand("opencode.bridge.openSession", async () => {
      await vscode22.commands.executeCommand("workbench.action.chat.open");
      await vscode22.commands.executeCommand("_opencode.bridge.showSession");
    }),
    vscode22.commands.registerCommand("opencode.bridge.getStatus", async () => {
      await bridgeReady;
      return bridge.getStatus();
    }),
    vscode22.commands.registerCommand("opencode.bridge.openResource", async (value) => {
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
    vscode22.commands.registerCommand("opencode.bridge.openDiff", async (value) => {
      const input = value && typeof value === "object" ? value : {};
      if (typeof input.diff !== "string" || !input.diff.trim()) throw new Error("Bridge diff content is required.");
      const filePath = typeof input.path === "string" ? input.path : void 0;
      const snippet = bridgeDiffSnippet(input.diff, filePath);
      const before = await vscode22.workspace.openTextDocument({ content: snippet.before });
      const after = await vscode22.workspace.openTextDocument({ content: snippet.after });
      await vscode22.commands.executeCommand("vscode.diff", before.uri, after.uri, `${filePath ?? "Bridge edit"} \xB7 Before \u2194 After`, { preview: true });
    }),
    vscode22.commands.registerCommand("opencode.bridge.openTerminal", async (terminalId) => {
      if (typeof terminalId !== "string" || !terminalId) throw new Error("Bridge terminal id is required.");
      if (!ideToolBroker.revealTerminal(terminalId)) {
        await vscode22.window.showInformationMessage("That OpenCode terminal is no longer available.");
      }
    }),
    vscode22.commands.registerCommand("opencode.bridge.configure", async (domain) => {
      await bridgeReady;
      if (typeof domain !== "string") throw new Error("Bridge ngrok domain must be a string.");
      return bridge.configure(domain);
    }),
    vscode22.commands.registerCommand("opencode.bridge.configureNamedTunnel", async (value) => {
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
    vscode22.commands.registerCommand("opencode.bridge.clearNamedTunnelToken", async () => {
      await bridgeReady;
      return bridge.clearNamedTunnelToken();
    }),
    vscode22.commands.registerCommand("opencode.bridge.setTunnelProvider", async (provider) => {
      await bridgeReady;
      if (typeof provider !== "string") throw new Error("Bridge tunnel provider must be a string.");
      return bridge.setTunnelProvider(provider);
    }),
    // tunnel-proxy-step01: Bridge 页「隧道代理」。
    vscode22.commands.registerCommand("opencode.bridge.tunnelProxy.getState", async () => {
      await bridgeReady;
      return bridge.tunnelProxy.getState();
    }),
    vscode22.commands.registerCommand("opencode.bridge.tunnelProxy.setMode", async (mode, node) => {
      await bridgeReady;
      if (typeof mode !== "string") throw new Error("Tunnel proxy mode must be a string.");
      return bridge.tunnelProxy.setMode(mode, typeof node === "string" ? node : void 0);
    }),
    vscode22.commands.registerCommand("opencode.bridge.tunnelProxy.import", async (text, name) => {
      await bridgeReady;
      // tunnel-proxy-import-step01: 对象形式按导入方式（订阅 / 分享链接文本 / HTTP / HTTPS / SOCKS5 / Clash 目录 / v2rayN 目录）导入。
      if (text && typeof text === "object") return bridge.tunnelProxy.importSpec(text);
      if (typeof text !== "string") throw new Error("Import content must be a string.");
      return bridge.tunnelProxy.importSource(text, typeof name === "string" ? name : void 0);
    }),
    vscode22.commands.registerCommand("opencode.bridge.tunnelProxy.pickDirectory", async (kind) => {
      const picked = await vscode22.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        openLabel: "选择此目录",
        title: kind === "v2rayn" ? "选择 v2rayN 程序目录（含 guiConfigs）" : "选择 Clash 配置目录（含 *.yaml 或 profiles）"
      });
      return picked?.[0]?.fsPath ?? "";
    }),
    vscode22.commands.registerCommand("opencode.bridge.tunnelProxy.updateSource", async (id) => {
      await bridgeReady;
      if (typeof id !== "string") throw new Error("Source id must be a string.");
      return bridge.tunnelProxy.updateSource(id);
    }),
    vscode22.commands.registerCommand("opencode.bridge.tunnelProxy.removeSource", async (id) => {
      await bridgeReady;
      if (typeof id !== "string") throw new Error("Source id must be a string.");
      return bridge.tunnelProxy.removeSource(id);
    }),
    // hark-node-delete: 节点表「删除」与「清理全超时节点」。
    vscode22.commands.registerCommand("opencode.bridge.tunnelProxy.removeNodes", async (names) => {
      await bridgeReady;
      return bridge.tunnelProxy.removeNodes(names);
    }),
    vscode22.commands.registerCommand("opencode.bridge.tunnelProxy.removeTimedOut", async () => {
      await bridgeReady;
      return bridge.tunnelProxy.removeTimedOutNodes();
    }),
    vscode22.commands.registerCommand("opencode.bridge.tunnelProxy.test", async () => {
      await bridgeReady;
      return bridge.tunnelProxy.testLatency();
    }),
    vscode22.commands.registerCommand("opencode.bridge.start", async (domain) => {
      await bridgeReady;
      if (domain !== void 0 && typeof domain !== "string") throw new Error("Bridge domain must be a string.");
      const status = await bridge.start(domain);
      await vscode22.commands.executeCommand("workbench.action.chat.open");
      await vscode22.commands.executeCommand("_opencode.bridge.showSession");
      return status;
    }),
    vscode22.commands.registerCommand("opencode.bridge.stop", async () => {
      await bridgeReady;
      return bridge.stop();
    }),
    vscode22.commands.registerCommand("opencode.bridge.cleanupProcesses", async () => {
      await bridgeReady;
      return bridge.cleanupOrphanTunnel();
    }),
    vscode22.commands.registerCommand("opencode.bridge.checkNgrok", async () => {
      await bridgeReady;
      return bridge.checkNgrok();
    }),
    vscode22.commands.registerCommand("opencode.bridge.checkTunnel", async () => {
      await bridgeReady;
      return bridge.checkTunnel();
    }),
    // Bridge 页启动失败提示里的「查看日志」：显示 OpenCode 输出通道。
    vscode22.commands.registerCommand("opencode.bridge.showLog", () => output2.show(true)),
    vscode22.commands.registerCommand("opencode.bridge.checkHealth", async () => {
      await bridgeReady;
      return bridge.checkHealth();
    }),
    vscode22.commands.registerCommand("opencode.bridge.answerTaskQuestion", async (input) => {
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
    vscode22.commands.registerCommand("opencode.bridge.clearActivityLog", async () => {
      await bridgeReady;
      return bridge.clearActivityLog();
    }),
    vscode22.commands.registerCommand("opencode.bridge.copyTaskPrompt", async (input) => {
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
        const custom = vscode22.workspace.getConfiguration("opencode").get("bridge.copyPromptText", "");
        text = buildMcpConnectionPrompt(String(status.publicUrl).trim(), typeof custom === "string" && custom.trim() ? custom.trim() : void 0) + "\n\n" + handoff;
      }
      await vscode22.env.clipboard.writeText(text);
      if (fork) {
        void vscode22.window.showInformationMessage(`已复制任务卡和记忆（新卡「${fork.title}」，记忆在 ${fork.memory?.memoryDir}），接班提示词已复制。`);
        return { ...bridge.getStatus(), copied: true, sourceTaskId: task.id, forkedTaskId: fork.id, checkpointPath: fork.memory?.checkpointPath ?? null };
      }
      return { copied: true, sourceTaskId: task.id, checkpointPath: task.memory?.checkpointPath ?? null };
    }),
    vscode22.commands.registerCommand("opencode.bridge.deleteTaskDisplay", async (input) => {
      await bridgeReady;
      const args = input && typeof input === "object" && !Array.isArray(input) ? input : {};
      const taskId = typeof args.taskId === "string" ? args.taskId : typeof input === "string" ? input : "";
      if (!taskId) throw new Error("无效的任务显示删除请求。");
      return bridge.deleteTaskDisplay(taskId);
    }),
    // task-calls: tool calls of one task for the 任务 detail view.
    vscode22.commands.registerCommand("opencode.bridge.taskCalls", async (input) => {
      await bridgeReady;
      const taskId = input && typeof input === "object" && typeof input.taskId === "string" ? input.taskId : "";
      if (!taskId) return { taskId, calls: [] };
      return bridge.dispatcher?.taskCallHistory?.(taskId) ?? { taskId, calls: [] };
    }),
    vscode22.commands.registerCommand("opencode.bridge.clearTasksConfirmed", async (input) => {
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
    vscode22.commands.registerCommand("opencode.bridge.interruptStaleTasksConfirmed", async (input) => {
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
          detail: zh ? "\u8FD9\u53EA\u4F1A\u7ED3\u675F OpenCode \u672C\u673A\u4EFB\u52A1\u8DDF\u8E2A\u5E76\u4FDD\u7559\u5386\u53F2\u8BB0\u5F55\uFF1B\u4E0D\u4F1A\u505C\u6B62\u3001\u53D6\u6D88\u6216\u63A7\u5236\u5916\u90E8 AI/MCP \u5BA2\u6237\u7AEF\u6B63\u5728\u8FDB\u884C\u7684\u5DE5\u4F5C\u3002\u5916\u90E8\u6267\u884C\u53EF\u80FD\u7EE7\u7EED\uFF0C\u8BF7\u5230\u76F8\u5E94\u5916\u90E8\u5BA2\u6237\u7AEF\u6838\u5B9E\u3002" : "This only ends OpenCode local task tracking and preserves its history. It does not stop, cancel, or control work running in the external AI/MCP client. That execution may continue; verify it in the external client."
        },
        confirmLabel
      );
      if (choice !== confirmLabel) return bridge.getStatus();
      return bridge.interruptStaleTasks(requests);
    }),
    // hark-oneclick: 所有隧道模式的一键连接（Tailscale 仍走 connectTailscale）。
    vscode22.commands.registerCommand("opencode.bridge.connectTunnel", async () => {
      await bridgeReady;
      return bridge.connectTunnel();
    }),
    vscode22.commands.registerCommand("opencode.bridge.cancelConnect", async () => { // hark-oneclick-cancel
      await bridgeReady;
      return bridge.cancelOneClick();
    }),
    vscode22.commands.registerCommand("opencode.bridge.connectTailscale", async () => {
      await bridgeReady;
      return bridge.connectTailscale();
    }),
    vscode22.commands.registerCommand("opencode.bridge.installCloudflared", async () => {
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
    vscode22.commands.registerCommand("opencode.bridge.extraExit.setEnabled", async (provider, enabled) => {
      await bridgeReady;
      return bridge.ocExtraExitSetEnabled(String(provider ?? ""), enabled === true);
    }),
    vscode22.commands.registerCommand("opencode.bridge.primaryTunnel.setEnabled", async (_provider, enabled) => { // hark-indep-tunnels-20261127
      await bridgeReady;
      return bridge.ocPrimaryTunnelSet(enabled === true);
    }),
    vscode22.commands.registerCommand("opencode.bridge.extraExit.reset", async (provider) => {
      await bridgeReady;
      return bridge.ocExtraExitReset(String(provider ?? ""));
    }),
    vscode22.commands.registerCommand("opencode.bridge.rotateEndpoint", async () => {
      await bridgeReady;
      return bridge.rotateEndpoint();
    }),
    // hark-routekeep
    vscode22.commands.registerCommand("opencode.bridge.rotateProviderEndpoint", async (provider) => {
      await bridgeReady;
      return bridge.rotateProviderEndpoint(typeof provider === "string" ? provider : "");
    }),
    vscode22.commands.registerCommand("opencode.bridge.customTools.toggle", async (name) => {
      await bridgeReady;
      return bridge.toggleCustomTool(typeof name === "string" && name.trim() ? name.trim() : void 0);
    }),
    vscode22.commands.registerCommand("opencode.bridge.customTools.delete", async (name) => {
      await bridgeReady;
      return bridge.deleteCustomTool(typeof name === "string" && name.trim() ? name.trim() : void 0);
    }),
    // Deprecated since 0.7.7: kept for old callers, Skill folders or supported archives, same pipeline as opencode.skills.import.
    vscode22.commands.registerCommand("opencode.bridge.skills.import", async (source) => {
      await bridgeReady;
      if (typeof source !== "string" || !source.trim()) throw new Error("Skill source must be a non-empty path.");
      output2.appendLine("[skills] opencode.bridge.skills.import is deprecated; use opencode.skills.import (Skill folders or supported archives).");
      return bridge.importSkill(source.trim());
    }),
    vscode22.commands.registerCommand("opencode.bridge.skills.diagnose", async () => {
      await bridgeReady;
      return bridge.diagnoseSkills();
    }),
    vscode22.commands.registerCommand("opencode.bridge.skills.generateRunner", async (name) => {
      await bridgeReady;
      if (typeof name !== "string" || !name.trim()) throw new Error("Skill name must be a non-empty string.");
      return bridge.generateSkillRunner(name.trim());
    })
  );
  output2.appendLine("[extension] native Chat participant registered: opencode.agent");
  output2.appendLine("[extension] native Language Model provider registered: opencode");
  output2.appendLine("[extension] IDE tool broker registered: list_directory, run_command, get_command_output, cancel_command, send_command_input, get_diagnostics, lsp");
  output2.appendLine("[extension] Bridge registered: Streamable HTTP MCP + Cloudflare Quick/Named Tunnel + ngrok + report_progress");
  if (vscode22.workspace.getConfiguration("opencode.bridge").get("persistentMode", false)) {
    output2.appendLine("[extension] persistent Bridge mode enabled; opening Chat and waiting for the rendered view to start Bridge");
    setTimeout(() => {
      void vscode22.commands.executeCommand("workbench.action.chat.open").then(void 0, (error2) => {
        output2.appendLine(`[extension] failed to open Chat for persistent Bridge mode: ${error2 instanceof Error ? error2.message : String(error2)}`);
      });
    }, 100);
  }
  if (process.env.OPENCODE_TERMINAL_SMOKE === "1") {
    void ideToolBroker.runTerminalSmokeTest().then(
      (result) => output2.appendLine(`[terminal-smoke] PASS
${result}`),
      (error2) => output2.appendLine(`[terminal-smoke] FAIL ${error2 instanceof Error ? error2.stack ?? error2.message : String(error2)}`)
    );
  }
  if (process.env.OPENCODE_LSP_SMOKE === "1") {
    void ideToolBroker.runLspSmokeTest().then(
      (result) => output2.appendLine(`[lsp-smoke] PASS
${result}`),
      (error2) => output2.appendLine(`[lsp-smoke] FAIL ${error2 instanceof Error ? error2.stack ?? error2.message : String(error2)}`)
    );
  }
  const bridgeSmokeDomain = process.env.OPENCODE_BRIDGE_SMOKE_DOMAIN?.trim();
  const bridgeLocalSmoke = process.env.OPENCODE_BRIDGE_SMOKE_LOCAL === "1";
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
// survivor keeps files in the install folder locked after OpenCode quits. Synchronous so it
// also works from the process "exit" handler; best effort and idempotent.
var childProcessSweepDone = false;
function killChildProcessTreesSync(reason) {
  if (childProcessSweepDone || process.platform !== "win32") return;
  childProcessSweepDone = true;
  // OpenCode: both sweeps run in the native helper (native-helper.mjs) when it is built, so quitting starts no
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
    const script = `$ErrorActionPreference='SilentlyContinue'; Get-CimInstance Win32_Process -Filter "ParentProcessId=${process.pid}" | Where-Object { $_.ProcessId -ne $PID } | ForEach-Object { & taskkill.exe /PID $_.ProcessId /T /F *> $null }`;
    cp.execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { windowsHide: true, timeout: 8e3, stdio: "ignore", cwd: require("os").tmpdir() });
  } catch {
    /* best effort: never block shutdown */
  }
  try {
    // ocOrphanSweep: a console host or helper whose parent already died can keep its working directory inside the
    // install (an orphaned conhost.exe held E:\\opencode open for a day); end those so the folder can be moved.
    const cp = require("child_process"), os = require("os"), fs = require("fs"), path = require("path");
    const root = path.dirname(process.execPath).replace(/'/g, "''");
    const ps1 = path.join(os.tmpdir(), "opencode-orphan-sweep.ps1");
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
      "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.Name -notin 'OpenCode.exe','explorer.exe' -and -not $alive.ContainsKey([int]$_.ParentProcessId) } | ForEach-Object {",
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
