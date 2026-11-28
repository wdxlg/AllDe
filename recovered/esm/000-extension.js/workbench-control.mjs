// workbench-control: 让外部 AI 通过 Bridge MCP 直接操控 OpenCode 工作台，而不必截图 + 点击。
// 一个工具 workbench_control，按 action 分派：命令、布局、编辑器/标签、文件打开、设置、终端、视图、通知、状态快照。
// 全部走 VS Code 扩展 API（vscode.commands / window / workspace），不模拟鼠标键盘。
import { __toESM } from "./module-0000.mjs";
var vscodeW = __toESM(require("vscode"));
var pathW = __toESM(require("node:path"));

export const WORKBENCH_CONTROL_TOOL_NAME = "workbench_control";

const ACTIONS = [
  "help", "state", "list_commands", "run_command", "run_commands",
  "layout", "open_file", "close_tabs", "focus_tab", "move_tab", "list_tabs",
  "edit_text", "get_text", "select",
  "get_setting", "set_setting", "list_settings",
  "terminal_list", "terminal_create", "terminal_send", "terminal_show", "terminal_close",
  "open_view", "list_views",
  "notify", "quick_pick_cancel", "theme",
  // 工作台内部服务（opencode.automation.*）
  "views", "move_view", "move_container", "reset_views", "close_view",
  "parts", "set_part", "quick_input", "quick_input_act", "notifications", "notification_act",
  "dom_query", "dom_click", "dom_hover", "dom_type", "dom_key", "dom_drag", "dom_eval", "dom_focused", "overlays",
  // 真实输入与 webview（Chrome DevTools Protocol）
  "cdp_status", "cdp_enable", "cdp_targets", "cdp_eval", "cdp_click", "cdp_mouse", "cdp_drag", "cdp_key", "cdp_type"
];

// action → 工作台内部命令（opencode-automation-commands.mjs 注册）
const AUTOMATION = {
  views: "opencode.automation.views.list",
  move_view: "opencode.automation.views.move",
  move_container: "opencode.automation.containers.move",
  reset_views: "opencode.automation.views.reset",
  close_view: "opencode.automation.views.close",
  parts: "opencode.automation.parts.state",
  set_part: "opencode.automation.parts.set",
  quick_input: "opencode.automation.quickInput.state",
  quick_input_act: "opencode.automation.quickInput.act",
  notifications: "opencode.automation.notifications.list",
  notification_act: "opencode.automation.notifications.act",
  dom_query: "opencode.automation.dom.query",
  dom_click: "opencode.automation.dom.click",
  dom_hover: "opencode.automation.dom.hover",
  dom_type: "opencode.automation.dom.type",
  dom_key: "opencode.automation.dom.key",
  dom_drag: "opencode.automation.dom.drag",
  dom_eval: "opencode.automation.dom.eval",
  dom_focused: "opencode.automation.dom.focused",
  overlays: "opencode.automation.dom.overlays"
};

// 常用布局动作 → 内置命令。layout 也接受任意命令 ID 作为 op。
const LAYOUT_OPS = {
  toggle_sidebar: "workbench.action.toggleSidebarVisibility",
  toggle_panel: "workbench.action.togglePanel",
  toggle_auxiliary_bar: "workbench.action.toggleAuxiliaryBar",
  toggle_activity_bar: "workbench.action.toggleActivityBarVisibility",
  toggle_status_bar: "workbench.action.toggleStatusbarVisibility",
  toggle_menu_bar: "workbench.action.toggleMenuBar",
  toggle_minimap: "editor.action.toggleMinimap",
  toggle_zen_mode: "workbench.action.toggleZenMode",
  toggle_full_screen: "workbench.action.toggleFullScreen",
  toggle_maximized_panel: "workbench.action.toggleMaximizedPanel",
  toggle_maximize_editor_group: "workbench.action.toggleMaximizeEditorGroup",
  sidebar_left: "workbench.action.moveSideBarLeft",
  sidebar_right: "workbench.action.moveSideBarRight",
  panel_bottom: "workbench.action.positionPanelBottom",
  panel_left: "workbench.action.positionPanelLeft",
  panel_right: "workbench.action.positionPanelRight",
  panel_top: "workbench.action.positionPanelTop",
  split_editor_right: "workbench.action.splitEditorRight",
  split_editor_down: "workbench.action.splitEditorDown",
  join_all_groups: "workbench.action.joinAllGroups",
  even_editor_widths: "workbench.action.evenEditorWidths",
  single_column: "workbench.action.editorLayoutSingle",
  two_columns: "workbench.action.editorLayoutTwoColumns",
  three_columns: "workbench.action.editorLayoutThreeColumns",
  two_rows: "workbench.action.editorLayoutTwoRows",
  grid_2x2: "workbench.action.editorLayoutTwoByTwoGrid",
  reset_view_locations: "workbench.action.resetViewLocations",
  close_panel: "workbench.action.closePanel",
  close_sidebar: "workbench.action.closeSidebar",
  close_auxiliary_bar: "workbench.action.closeAuxiliaryBar",
  focus_editor: "workbench.action.focusActiveEditorGroup",
  focus_sidebar: "workbench.action.focusSideBar",
  focus_panel: "workbench.action.focusPanel",
  focus_auxiliary_bar: "workbench.action.focusAuxiliaryBar",
  show_explorer: "workbench.view.explorer",
  show_search: "workbench.view.search",
  show_scm: "workbench.view.scm",
  show_debug: "workbench.view.debug",
  show_extensions: "workbench.view.extensions",
  show_terminal: "workbench.action.terminal.focus",
  show_problems: "workbench.actions.view.problems",
  show_output: "workbench.action.output.toggleOutput",
  show_debug_console: "workbench.debug.action.toggleRepl",
  new_window: "workbench.action.newWindow",
  reload_window: "workbench.action.reloadWindow",
  close_editor: "workbench.action.closeActiveEditor",
  close_all_editors: "workbench.action.closeAllEditors",
  save: "workbench.action.files.save",
  save_all: "workbench.action.files.saveAll",
  command_palette_close: "workbench.action.closeQuickOpen"
};

const DESCRIPTION = [
  "直接操控 OpenCode 工作台（不需要截图或屏幕点击）。action 决定操作：",
  "state 工作台快照（窗口、工作区、编辑组与标签、活动编辑器与选区、终端、主题、可见面板）；",
  "list_commands(filter, limit) 列出全部命令 ID；run_command(command, args) 执行任意命令；run_commands(steps:[{command,args}]) 依次执行；",
  "layout(op) 常用布局：" + Object.keys(LAYOUT_OPS).join("/") + "，或直接传任意命令 ID；",
  "open_file(path, line, column, end_line, end_column, view_column, preview, preserve_focus)；list_tabs；focus_tab/close_tabs(path|label, group, all_except, save)；move_tab(path|label, to_group)；",
  "get_text(path, start_line, end_line)；edit_text(path, edits:[{start_line,start_column,end_line,end_column,text}] 或 replace_all, save)；select(path, line, column, end_line, end_column)；",
  "get_setting(key, section)；set_setting(key, value, target=global|workspace|folder)；list_settings(prefix)；",
  "terminal_list/terminal_create(name, cwd, show)/terminal_send(name|index, text, enter=true)/terminal_show/terminal_close；",
  "open_view(view_id) 聚焦任意视图（如 workbench.view.explorer、某扩展视图 ID）；list_views 列出可聚焦视图命令；",
  "notify(message, level) 在界面显示通知；theme(name) 读取或切换颜色主题；quick_pick_cancel 关闭打开的快速选择框。",
  "工作台内部：views(filter) 列出全部视图容器与视图及其位置；move_view(view_id, to=sidebar|panel|auxiliarybar|容器ID)；move_container(container_id, to, index)；reset_views；close_view(view_id)；",
  "parts 各分区可见性/尺寸/面板位置；set_part(part=sidebar|panel|auxiliarybar|activitybar|statusbar|titlebar|editor, visible, width, height, grow_width, grow_height, panel_position, panel_alignment, focus)；",
  "quick_input 读取当前快速选择框（标题、值、全部候选项）；quick_input_act(value, select=标签|序号|数组, accept, cancel)；notifications；notification_act(index|message, action=标签|序号, close, clear_all)；",
  "DOM（工作台渲染进程，按 selector / text / index 定位）：dom_query(selector, text, limit) 返回元素文本/aria/坐标；dom_click(selector|text, index, button=left|right|middle, double)；dom_hover；dom_type(text, selector, append, enter)；dom_key(keys=\"ctrl+shift+p\" 或数组)；dom_drag(from:{selector,text}|{x,y}, to:{selector,text,fraction_x,fraction_y,offset_x,offset_y}|{x,y})；dom_eval(code) 执行 JS 函数体；dom_focused；overlays 列出打开的右键菜单/对话框/悬浮框/webview。",
  "真实输入（含 webview 里的 Chat 等）：cdp_enable(port=9333) 在 argv.json 打开调试端口（需重启 OpenCode 生效）；cdp_status；cdp_targets；cdp_eval(expression, target, frame=webview URL 片段或标题)；cdp_click(x,y 或 selector[, frame])；cdp_mouse(type, x, y, button)；cdp_drag(from:{x,y}, to:{x,y}, steps)；cdp_key(keys)；cdp_type(text)。坐标用 dom_query / overlays 返回的 rect。",
  "行号与列号从 1 开始。help 返回各 action 参数说明。"
].join("");

const INPUT_SCHEMA = {
  type: "object",
  additionalProperties: true,
  properties: {
    action: { type: "string", enum: ACTIONS, description: "要执行的操作。" },
    command: { type: "string", description: "run_command 的命令 ID。" },
    args: { type: "array", description: "run_command 的参数数组。字符串形如 \"file:///...\" 或 {\"$uri\": \"路径\"} 会转为 Uri。" },
    steps: { type: "array", items: { type: "object" }, description: "run_commands 的步骤。" },
    op: { type: "string", description: "layout 的操作名或命令 ID。" },
    path: { type: "string", description: "文件路径（绝对路径，或相对第一个工作区文件夹）。" },
    label: { type: "string", description: "标签名，用于非文件标签。" },
    key: { type: "string", description: "设置键，例如 editor.fontSize。" },
    value: { description: "set_setting 的值；null 表示移除。" },
    target: { type: "string", enum: ["global", "workspace", "folder"] },
    filter: { type: "string" },
    limit: { type: "integer", minimum: 1, maximum: 5000 },
    name: { type: "string" },
    text: { type: "string" }
  },
  required: ["action"]
};

export function workbenchControlToolDefinition() {
  return {
    name: WORKBENCH_CONTROL_TOOL_NAME,
    title: "OpenCode 工作台操控",
    description: DESCRIPTION,
    inputSchema: INPUT_SCHEMA,
    annotations: { title: "OpenCode 工作台操控", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }
  };
}

export function workbenchControlEnabled() {
  try {
    return vscodeW.workspace.getConfiguration("opencode.bridge").get("workbenchControl", true) !== false;
  } catch {
    return true;
  }
}

// ---------- helpers ----------
const MAX_TEXT = 60000;
function clip(text, max = MAX_TEXT) {
  const s = String(text ?? "");
  return s.length > max ? `${s.slice(0, max)}\n…（已截断，共 ${s.length} 字）` : s;
}

function firstFolder() {
  return (globalThis.__ocActiveFolder?.() ?? vscodeW.workspace.workspaceFolders?.[0])?.uri;
}

function toUri(p) {
  if (p instanceof vscodeW.Uri) return p;
  const s = String(p ?? "").trim();
  if (!s) throw new Error("缺少 path");
  if (/^[a-z][a-z0-9+.-]+:\/\//i.test(s) && !/^[a-z]:[\\/]/i.test(s)) return vscodeW.Uri.parse(s);
  if (pathW.isAbsolute(s) || /^[a-z]:[\\/]/i.test(s)) return vscodeW.Uri.file(s);
  const base = firstFolder();
  if (!base) return vscodeW.Uri.file(pathW.resolve(s));
  return vscodeW.Uri.joinPath(base, s);
}

function samePath(a, b) {
  if (!a || !b) return false;
  const norm = (u) => (u.scheme === "file" ? u.fsPath.replace(/\\/g, "/").toLowerCase() : u.toString());
  return norm(a) === norm(b);
}

function reviveArg(value) {
  if (Array.isArray(value)) return value.map(reviveArg);
  if (value && typeof value === "object") {
    if (typeof value.$uri === "string") return toUri(value.$uri);
    if (value.$position && typeof value.$position === "object") {
      return new vscodeW.Position(Math.max(0, (value.$position.line ?? 1) - 1), Math.max(0, (value.$position.column ?? 1) - 1));
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = reviveArg(v);
    return out;
  }
  if (typeof value === "string" && /^(file|untitled|vscode-[a-z-]+):\/\//i.test(value)) return vscodeW.Uri.parse(value);
  return value;
}

function serialize(value, depth = 0, seen = new WeakSet()) {
  if (value === undefined) return null;
  if (value === null || typeof value === "number" || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "function") return "[function]";
  if (typeof value === "bigint") return value.toString();
  if (value instanceof vscodeW.Uri) return value.scheme === "file" ? value.fsPath : value.toString();
  if (depth > 5) return "[depth limit]";
  if (typeof value !== "object") return String(value);
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  if (value instanceof vscodeW.Range) return rangeOut(value);
  if (value instanceof vscodeW.Position) return { line: value.line + 1, column: value.character + 1 };
  if (Array.isArray(value)) return value.slice(0, 500).map((v) => serialize(v, depth + 1, seen));
  const out = {};
  let n = 0;
  for (const k of Object.keys(value)) {
    if (n++ > 200) { out["…"] = "truncated"; break; }
    try { out[k] = serialize(value[k], depth + 1, seen); } catch { out[k] = "[unreadable]"; }
  }
  return out;
}

function rangeOut(r) {
  return { start_line: r.start.line + 1, start_column: r.start.character + 1, end_line: r.end.line + 1, end_column: r.end.character + 1 };
}

function tabInfo(tab, groupIndex, tabIndex) {
  const input = tab.input;
  let kind = "other";
  let uri;
  if (input instanceof vscodeW.TabInputText) { kind = "text"; uri = input.uri; }
  else if (input instanceof vscodeW.TabInputTextDiff) { kind = "diff"; uri = input.modified; }
  else if (vscodeW.TabInputCustom && input instanceof vscodeW.TabInputCustom) { kind = "custom"; uri = input.uri; }
  else if (vscodeW.TabInputNotebook && input instanceof vscodeW.TabInputNotebook) { kind = "notebook"; uri = input.uri; }
  else if (vscodeW.TabInputWebview && input instanceof vscodeW.TabInputWebview) { kind = "webview"; }
  else if (vscodeW.TabInputTerminal && input instanceof vscodeW.TabInputTerminal) { kind = "terminal"; }
  return {
    group: groupIndex + 1,
    index: tabIndex + 1,
    label: tab.label,
    kind,
    path: uri ? (uri.scheme === "file" ? uri.fsPath : uri.toString()) : null,
    active: tab.isActive,
    dirty: tab.isDirty,
    pinned: tab.isPinned,
    preview: tab.isPreview
  };
}

function allTabs() {
  const out = [];
  vscodeW.window.tabGroups.all.forEach((g, gi) => g.tabs.forEach((t, ti) => out.push({ tab: t, group: g, info: tabInfo(t, gi, ti) })));
  return out;
}

function matchTabs(args) {
  const tabs = allTabs();
  const groupFilter = Number.isInteger(args.group) ? args.group : undefined;
  let uri;
  if (args.path) uri = toUri(args.path);
  return tabs.filter(({ info, tab }) => {
    if (groupFilter && info.group !== groupFilter) return false;
    if (uri) {
      const input = tab.input;
      const tu = input?.uri ?? input?.modified;
      return tu ? samePath(tu, uri) : false;
    }
    if (args.label) return String(info.label).toLowerCase() === String(args.label).toLowerCase() || String(info.label).toLowerCase().includes(String(args.label).toLowerCase());
    return !groupFilter ? info.active : true;
  });
}

function viewColumnOf(v) {
  if (v === undefined || v === null) return undefined;
  if (v === "beside") return vscodeW.ViewColumn.Beside;
  if (v === "active") return vscodeW.ViewColumn.Active;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 9 ? n : undefined;
}

function pos(line, column) {
  return new vscodeW.Position(Math.max(0, (Number(line) || 1) - 1), Math.max(0, (Number(column) || 1) - 1));
}

async function docFor(p) {
  if (!p) {
    const ed = vscodeW.window.activeTextEditor;
    if (!ed) throw new Error("没有活动编辑器，请传 path");
    return ed.document;
  }
  return vscodeW.workspace.openTextDocument(toUri(p));
}

function terminalFor(args) {
  const list = vscodeW.window.terminals;
  if (Number.isInteger(args.index)) return list[args.index - 1];
  if (args.name) return list.find((t) => t.name === args.name) ?? list.find((t) => t.name.includes(args.name));
  return vscodeW.window.activeTerminal ?? list[list.length - 1];
}

function settingTarget(t) {
  if (t === "workspace") return vscodeW.ConfigurationTarget.Workspace;
  if (t === "folder") return vscodeW.ConfigurationTarget.WorkspaceFolder;
  return vscodeW.ConfigurationTarget.Global;
}

function snapshot() {
  const ed = vscodeW.window.activeTextEditor;
  return {
    window: { focused: vscodeW.window.state?.focused ?? null, app: vscodeW.env.appName, ui_kind: vscodeW.env.uiKind === 2 ? "web" : "desktop", language: vscodeW.env.language },
    workspace: { name: vscodeW.workspace.name ?? null, folders: (vscodeW.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath), file: vscodeW.workspace.workspaceFile ? serialize(vscodeW.workspace.workspaceFile) : null },
    editor_groups: vscodeW.window.tabGroups.all.map((g, gi) => ({ group: gi + 1, view_column: g.viewColumn, active: g.isActive, tabs: g.tabs.map((t, ti) => tabInfo(t, gi, ti)) })),
    active_editor: ed ? {
      path: ed.document.uri.scheme === "file" ? ed.document.uri.fsPath : ed.document.uri.toString(),
      language: ed.document.languageId,
      line_count: ed.document.lineCount,
      dirty: ed.document.isDirty,
      view_column: ed.viewColumn,
      selections: ed.selections.map(rangeOut),
      visible_range: ed.visibleRanges.map(rangeOut)
    } : null,
    visible_editors: vscodeW.window.visibleTextEditors.map((e) => ({ path: e.document.uri.scheme === "file" ? e.document.uri.fsPath : e.document.uri.toString(), view_column: e.viewColumn })),
    terminals: vscodeW.window.terminals.map((t, i) => ({ index: i + 1, name: t.name, active: t === vscodeW.window.activeTerminal, exit_status: t.exitStatus?.code ?? null })),
    theme: { kind: ["", "light", "dark", "high_contrast", "high_contrast_light"][vscodeW.window.activeColorTheme?.kind] ?? null, name: vscodeW.workspace.getConfiguration("workbench").get("colorTheme") },
    diagnostics_summary: (() => {
      let errors = 0, warnings = 0;
      for (const [, list] of vscodeW.languages.getDiagnostics()) for (const d of list) { if (d.severity === 0) errors++; else if (d.severity === 1) warnings++; }
      return { errors, warnings };
    })()
  };
}

async function runOne(command, args) {
  if (!command || typeof command !== "string") throw new Error("缺少 command");
  const revived = Array.isArray(args) ? args.map(reviveArg) : (args === undefined ? [] : [reviveArg(args)]);
  const result = await vscodeW.commands.executeCommand(command, ...revived);
  return serialize(result);
}

// ---------- CDP（Chrome DevTools Protocol）----------
var fsW = __toESM(require("node:fs"));
var osW = __toESM(require("node:os"));

function cdpPort() {
  const p = Number(vscodeW.workspace.getConfiguration("opencode.automation").get("cdpPort", 0));
  if (p > 0) return p;
  const fromArgv = Number(String(readArgv().match(/"remote-debugging-port"\s*:\s*"?(\d+)/)?.[1] ?? ""));
  return fromArgv > 0 ? fromArgv : 9333;
}

function argvPath() {
  if (process.env.VSCODE_PORTABLE) return pathW.join(process.env.VSCODE_PORTABLE, "argv.json");
  const appRoot = vscodeW.env.appRoot;
  const portable = pathW.resolve(appRoot, "..", "..", "data");
  if (fsW.existsSync(pathW.join(portable, "argv.json"))) return pathW.join(portable, "argv.json");
  return pathW.join(osW.homedir(), ".opencode", "argv.json");
}

function readArgv() {
  try { return fsW.readFileSync(argvPath(), "utf8"); } catch { return ""; }
}

async function cdpJson(pathname) {
  const port = cdpPort();
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`).catch((e) => { throw new Error(`连不上调试端口 ${port}（${e?.message ?? e}）。先 cdp_enable 并重启 OpenCode。`); });
  return res.json();
}

function pickTarget(list, args) {
  const pages = list.filter((t) => t.webSocketDebuggerUrl);
  if (args.target) {
    const want = String(args.target).toLowerCase();
    const hit = pages.find((t) => t.id === args.target) ?? pages.find((t) => `${t.title} ${t.url}`.toLowerCase().includes(want));
    if (!hit) throw new Error(`没有匹配的调试目标：${args.target}`);
    return hit;
  }
  return pages.find((t) => t.type === "page" && /workbench/.test(t.url)) ?? pages.find((t) => t.type === "page") ?? pages[0];
}

class CdpSession {
  constructor(url) { this.url = url; this.id = 0; this.pending = new Map(); this.listeners = []; }
  open() {
    if (typeof WebSocket !== "function") throw new Error("扩展宿主没有 WebSocket（需要 Node 22+）");
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      ws.onopen = () => resolve(this);
      ws.onerror = (e) => reject(new Error(`CDP 连接失败：${e?.message ?? "error"}`));
      ws.onmessage = (ev) => {
        let msg; try { msg = JSON.parse(String(ev.data)); } catch { return; }
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: ok, reject: bad } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          msg.error ? bad(new Error(msg.error.message)) : ok(msg.result);
        } else if (msg.method) for (const l of this.listeners) l(msg);
      };
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`CDP 超时：${method}`)); } }, 20000);
    });
  }
  on(fn) { this.listeners.push(fn); }
  close() { try { this.ws.close(); } catch {} }
}

async function withCdp(args, fn) {
  const target = pickTarget(await cdpJson("/json/list"), args);
  const s = await new CdpSession(target.webSocketDebuggerUrl).open();
  try { return await fn(s, target); } finally { s.close(); }
}

async function frameContext(s, frameMatch) {
  if (!frameMatch) return undefined;
  const { frameTree } = await s.send("Page.getFrameTree");
  const frames = [];
  const walk = (n) => { frames.push(n.frame); (n.childFrames ?? []).forEach(walk); };
  walk(frameTree);
  const want = String(frameMatch).toLowerCase();
  const hit = frames.find((f) => `${f.url} ${f.name ?? ""}`.toLowerCase().includes(want) && f.url.includes("index.html")) ?? frames.find((f) => `${f.url} ${f.name ?? ""}`.toLowerCase().includes(want));
  if (!hit) throw new Error(`没有匹配的 frame：${frameMatch}。可用：${frames.map((f) => f.url).slice(0, 30).join(" | ")}`);
  const { executionContextId } = await s.send("Page.createIsolatedWorld", { frameId: hit.id, worldName: "opencode-automation", grantUniveralAccess: true });
  return executionContextId;
}

async function evalIn(s, expression, contextId) {
  const r = await s.send("Runtime.evaluate", { expression, contextId, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result?.value;
}

const MOD_BITS = { alt: 1, ctrl: 2, control: 2, meta: 4, cmd: 4, win: 4, shift: 8 };
const VK = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, PageUp: 33, PageDown: 34, Space: 32 };

async function cdpAction(action, args) {
  switch (action) {
    case "cdp_status": {
      const port = cdpPort();
      const argv = readArgv();
      let reachable = false, version = null;
      try { version = await cdpJson("/json/version"); reachable = true; } catch {}
      return { port, argv_path: argvPath(), configured_in_argv: /"remote-debugging-port"/.test(argv), reachable, browser: version?.Browser ?? null };
    }
    case "cdp_enable": {
      const port = Number(args.port) || 9333;
      const file = argvPath();
      let body = readArgv() || "{\n}";
      if (/"remote-debugging-port"/.test(body)) body = body.replace(/"remote-debugging-port"\s*:\s*("?)[^,\n}]*\1/, `"remote-debugging-port": "${port}"`);
      else body = body.replace("{", `{\n\t// OpenCode 自动化：Chrome DevTools Protocol 端口（仅本机）\n\t"remote-debugging-port": "${port}",`);
      fsW.mkdirSync(pathW.dirname(file), { recursive: true });
      fsW.writeFileSync(file, body, "utf8");
      return { argv_path: file, port, restart_required: true };
    }
    case "cdp_targets": {
      const list = await cdpJson("/json/list");
      return { targets: list.map((t) => ({ id: t.id, type: t.type, title: t.title, url: t.url })) };
    }
    case "cdp_eval":
      return withCdp(args, async (s) => ({ value: await evalIn(s, String(args.expression ?? args.code ?? ""), await frameContext(s, args.frame)) }));
    case "cdp_click":
      return withCdp(args, async (s) => {
        let x = Number(args.x), y = Number(args.y);
        if (args.selector || args.text) {
          const ctx = await frameContext(s, args.frame);
          const r = await evalIn(s, `(() => { const els = [...document.querySelectorAll(${JSON.stringify(args.selector || "*")})].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height; }); const t = ${JSON.stringify(String(args.text ?? "").toLowerCase())}; let hits = t ? els.filter(e => ((e.innerText||"") + " " + (e.getAttribute("aria-label")||"")).toLowerCase().includes(t)) : els; hits = hits.filter(e => !hits.some(o => o !== e && e.contains(o))); const e = hits[${(Number(args.index) || 1) - 1}]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`, ctx);
          if (!r) throw new Error("没找到元素");
          x = r.x; y = r.y;
          if (args.frame) {
            // frame 内坐标 → 顶层坐标：加上承载 webview 的 iframe 偏移
            const off = await evalIn(s, `(() => { const fs = [...document.querySelectorAll("iframe")]; let best = null; for (const f of fs) { const r = f.getBoundingClientRect(); if (r.width && r.height && (!best || r.width*r.height > best.w*best.h) && ((f.src||"") + (f.title||"") + (f.name||"")).toLowerCase().includes(${JSON.stringify(String(args.frame).toLowerCase())})) best = { x: r.x, y: r.y, w: r.width, h: r.height }; } return best; })()`);
            if (off) { x += off.x; y += off.y; }
          }
        }
        const button = args.button === "right" ? "right" : args.button === "middle" ? "middle" : "left";
        const clickCount = args.double === true ? 2 : 1;
        await s.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
        await s.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button, clickCount });
        await s.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button, clickCount });
        return { clicked: { x, y }, button };
      });
    case "cdp_mouse":
      return withCdp(args, async (s) => {
        await s.send("Input.dispatchMouseEvent", { type: args.type ?? "mouseMoved", x: Number(args.x), y: Number(args.y), button: args.button ?? "none", buttons: Number(args.buttons) || 0, clickCount: Number(args.click_count) || 0, deltaX: Number(args.delta_x) || 0, deltaY: Number(args.delta_y) || 0 });
        return { ok: true };
      });
    case "cdp_drag":
      return withCdp(args, async (s) => {
        const from = args.from, to = args.to;
        if (!from || !to) throw new Error("需要 from:{x,y} 与 to:{x,y}");
        const steps = Math.max(2, Math.min(Number(args.steps) || 12, 80));
        let intercepted = null;
        s.on((m) => { if (m.method === "Input.dragIntercepted") intercepted = m.params.data; });
        await s.send("Input.setInterceptDrags", { enabled: true }).catch(() => void 0);
        await s.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from.x, y: from.y });
        await s.send("Input.dispatchMouseEvent", { type: "mousePressed", x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1 });
        for (let i = 1; i <= steps; i++) {
          const x = from.x + ((to.x - from.x) * i) / steps, y = from.y + ((to.y - from.y) * i) / steps;
          await s.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
          if (intercepted) await s.send("Input.dispatchDragEvent", { type: "dragOver", x, y, data: intercepted });
          await new Promise((r) => setTimeout(r, Number(args.step_ms) || 20));
          if (intercepted && i === 1) await s.send("Input.dispatchDragEvent", { type: "dragEnter", x, y, data: intercepted });
        }
        if (intercepted) await s.send("Input.dispatchDragEvent", { type: "drop", x: to.x, y: to.y, data: intercepted });
        await s.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, button: "left", buttons: 0, clickCount: 1 });
        await s.send("Input.setInterceptDrags", { enabled: false }).catch(() => void 0);
        return { from, to, html5_drag: Boolean(intercepted) };
      });
    case "cdp_key":
      return withCdp(args, async (s) => {
        const seq = Array.isArray(args.keys) ? args.keys : [String(args.keys ?? args.key ?? "")];
        for (const combo of seq) {
          const parts = String(combo).split("+");
          let key = parts.pop();
          const modifiers = parts.reduce((m, p) => m | (MOD_BITS[p.toLowerCase()] ?? 0), 0);
          if (key.toLowerCase() === "space") key = " ";
          const vk = VK[key] ?? (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
          const code = key.length === 1 ? (/[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : /[0-9]/.test(key) ? `Digit${key}` : "") : key;
          await s.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
          if (key.length === 1 && !(modifiers & 6)) await s.send("Input.dispatchKeyEvent", { type: "char", text: key, key, modifiers });
          await s.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
        }
        return { sent: seq };
      });
    case "cdp_type":
      return withCdp(args, async (s) => { await s.send("Input.insertText", { text: String(args.text ?? "") }); return { typed: String(args.text ?? "").length }; });
    default:
      throw new Error(`未知 action：${action}`);
  }
}

// ---------- dispatcher ----------
async function handle(args) {
  const action = args.action;
  switch (action) {
    case "help":
      return { actions: ACTIONS, layout_ops: LAYOUT_OPS, description: DESCRIPTION };
    case "state":
      return snapshot();
    case "list_commands": {
      const all = await vscodeW.commands.getCommands(args.include_internal === true ? false : true);
      const f = args.filter ? String(args.filter).toLowerCase() : "";
      const hits = all.filter((c) => !f || c.toLowerCase().includes(f)).sort();
      const limit = Math.min(Number(args.limit) || 500, 5000);
      return { total: hits.length, returned: Math.min(limit, hits.length), commands: hits.slice(0, limit) };
    }
    case "run_command":
      return { command: args.command, result: await runOne(args.command, args.args) };
    case "run_commands": {
      const steps = Array.isArray(args.steps) ? args.steps : [];
      const results = [];
      for (const s of steps) {
        try { results.push({ command: s.command, ok: true, result: await runOne(s.command, s.args) }); }
        catch (e) { results.push({ command: s.command, ok: false, error: String(e?.message ?? e) }); if (args.stop_on_error !== false) break; }
        if (Number(s.delay_ms) > 0) await new Promise((r) => setTimeout(r, Math.min(Number(s.delay_ms), 10000)));
      }
      return { results };
    }
    case "layout": {
      const op = String(args.op ?? "");
      const cmd = LAYOUT_OPS[op] ?? op;
      if (!cmd) return { ops: LAYOUT_OPS };
      await runOne(cmd, args.args);
      return { op, command: cmd, state: snapshot() };
    }
    case "open_file": {
      const uri = toUri(args.path);
      const doc = await vscodeW.workspace.openTextDocument(uri);
      const opts = { preview: args.preview === true, preserveFocus: args.preserve_focus === true, viewColumn: viewColumnOf(args.view_column) };
      if (args.line) {
        const s = pos(args.line, args.column);
        const e = args.end_line ? pos(args.end_line, args.end_column) : s;
        opts.selection = new vscodeW.Range(s, e);
      }
      const ed = await vscodeW.window.showTextDocument(doc, opts);
      if (opts.selection) ed.revealRange(opts.selection, vscodeW.TextEditorRevealType.InCenterIfOutsideViewport);
      return { path: doc.uri.fsPath, view_column: ed.viewColumn, line_count: doc.lineCount };
    }
    case "list_tabs":
      return { tabs: allTabs().map((t) => t.info) };
    case "focus_tab": {
      const [hit] = matchTabs(args);
      if (!hit) throw new Error("没找到匹配的标签");
      const input = hit.tab.input;
      const uri = input?.uri ?? input?.modified;
      if (uri) await vscodeW.window.showTextDocument(uri, { viewColumn: hit.group.viewColumn, preview: false });
      else {
        await runOne("workbench.action.focusFirstEditorGroup");
        for (let i = 1; i < hit.info.group; i++) await runOne("workbench.action.focusNextGroup");
        await runOne("workbench.action.openEditorAtIndex", [hit.info.index - 1]);
      }
      return { focused: hit.info };
    }
    case "close_tabs": {
      let targets;
      if (args.all === true) targets = allTabs();
      else if (args.all_except) {
        const keep = matchTabs({ ...args, path: args.all_except, label: args.all_except_label });
        targets = allTabs().filter((t) => !keep.some((k) => k.tab === t.tab));
      } else targets = matchTabs(args);
      if (args.save === true) for (const t of targets) { const u = t.tab.input?.uri; if (u) { const d = vscodeW.workspace.textDocuments.find((x) => samePath(x.uri, u)); if (d?.isDirty) await d.save(); } }
      const ok = targets.length ? await vscodeW.window.tabGroups.close(targets.map((t) => t.tab), args.preserve_focus === true) : true;
      return { closed: targets.map((t) => t.info), ok };
    }
    case "move_tab": {
      const [hit] = matchTabs(args);
      if (!hit) throw new Error("没找到匹配的标签");
      const to = viewColumnOf(args.to_group) ?? vscodeW.ViewColumn.Beside;
      const uri = hit.tab.input?.uri ?? hit.tab.input?.modified;
      if (!uri) throw new Error("非文件标签请用 run_command 执行 workbench.action.moveEditorToNextGroup 等命令");
      await vscodeW.window.showTextDocument(uri, { viewColumn: hit.group.viewColumn, preview: false });
      await runOne("workbench.action.closeActiveEditor");
      await vscodeW.window.showTextDocument(uri, { viewColumn: to, preview: false });
      return { moved: hit.info, to };
    }
    case "get_text": {
      const doc = await docFor(args.path);
      const s = Math.max(1, Number(args.start_line) || 1);
      const e = Math.min(doc.lineCount, Number(args.end_line) || doc.lineCount);
      const lines = [];
      for (let i = s; i <= e; i++) lines.push(doc.lineAt(i - 1).text);
      return { path: doc.uri.fsPath, line_count: doc.lineCount, dirty: doc.isDirty, start_line: s, end_line: e, text: clip(lines.join("\n")) };
    }
    case "edit_text": {
      const doc = await docFor(args.path);
      const we = new vscodeW.WorkspaceEdit();
      if (typeof args.replace_all === "string") {
        we.replace(doc.uri, new vscodeW.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), args.replace_all);
      } else {
        for (const ed of Array.isArray(args.edits) ? args.edits : []) {
          const s = pos(ed.start_line, ed.start_column);
          const e = ed.end_line ? pos(ed.end_line, ed.end_column) : s;
          we.replace(doc.uri, new vscodeW.Range(s, e), String(ed.text ?? ""));
        }
      }
      const ok = await vscodeW.workspace.applyEdit(we);
      if (ok && args.save === true) await doc.save();
      return { path: doc.uri.fsPath, applied: ok, saved: ok && args.save === true, line_count: doc.lineCount };
    }
    case "select": {
      const doc = await docFor(args.path);
      const ed = await vscodeW.window.showTextDocument(doc, { preview: false });
      const s = pos(args.line, args.column);
      const e = args.end_line ? pos(args.end_line, args.end_column) : s;
      ed.selection = new vscodeW.Selection(s, e);
      ed.revealRange(new vscodeW.Range(s, e), vscodeW.TextEditorRevealType.InCenterIfOutsideViewport);
      return { path: doc.uri.fsPath, selection: rangeOut(new vscodeW.Range(s, e)) };
    }
    case "get_setting": {
      const key = String(args.key ?? "");
      const dot = key.lastIndexOf(".");
      const section = args.section ?? (dot > 0 ? key.slice(0, dot) : undefined);
      const leaf = args.section ? key : (dot > 0 ? key.slice(dot + 1) : key);
      const cfg = vscodeW.workspace.getConfiguration(section);
      const info = cfg.inspect(leaf);
      return { key, value: serialize(cfg.get(leaf)), default: serialize(info?.defaultValue), global: serialize(info?.globalValue), workspace: serialize(info?.workspaceValue), folder: serialize(info?.workspaceFolderValue) };
    }
    case "set_setting": {
      const key = String(args.key ?? "");
      if (!key) throw new Error("缺少 key");
      const dot = key.lastIndexOf(".");
      const cfg = vscodeW.workspace.getConfiguration(dot > 0 ? key.slice(0, dot) : undefined);
      await cfg.update(dot > 0 ? key.slice(dot + 1) : key, args.value === null ? undefined : args.value, settingTarget(args.target));
      return { key, value: serialize(cfg.get(dot > 0 ? key.slice(dot + 1) : key)), target: args.target ?? "global" };
    }
    case "list_settings": {
      const prefix = String(args.prefix ?? "").trim();
      if (!prefix) throw new Error("list_settings 需要 prefix，例如 editor 或 opencode");
      const cfg = vscodeW.workspace.getConfiguration(prefix);
      const out = {};
      for (const k of Object.keys(cfg)) { if (typeof cfg[k] !== "function") out[k] = serialize(cfg[k]); }
      return { prefix, values: out };
    }
    case "terminal_list":
      return { terminals: snapshot().terminals };
    case "terminal_create": {
      const t = vscodeW.window.createTerminal({ name: args.name, cwd: args.cwd ? toUri(args.cwd) : undefined });
      if (args.show !== false) t.show(args.preserve_focus === true);
      return { name: t.name, index: vscodeW.window.terminals.indexOf(t) + 1 };
    }
    case "terminal_send": {
      const t = terminalFor(args);
      if (!t) throw new Error("没有终端，可先 terminal_create");
      if (args.show !== false) t.show(true);
      t.sendText(String(args.text ?? ""), args.enter !== false);
      return { sent_to: t.name };
    }
    case "terminal_show": {
      const t = terminalFor(args);
      if (!t) throw new Error("没有匹配的终端");
      t.show(args.preserve_focus === true);
      return { shown: t.name };
    }
    case "terminal_close": {
      const t = terminalFor(args);
      if (!t) throw new Error("没有匹配的终端");
      const name = t.name;
      t.dispose();
      return { closed: name };
    }
    case "open_view": {
      const id = String(args.view_id ?? args.id ?? "");
      if (!id) throw new Error("缺少 view_id");
      const all = await vscodeW.commands.getCommands(false);
      const candidates = [id, `${id}.focus`, `workbench.view.extension.${id}`].filter((c) => all.includes(c));
      if (!candidates.length) throw new Error(`没有可聚焦的视图命令：${id}。先用 list_views 查找`);
      await runOne(candidates[0]);
      return { opened: candidates[0] };
    }
    case "list_views": {
      const all = await vscodeW.commands.getCommands(false);
      const f = args.filter ? String(args.filter).toLowerCase() : "";
      const views = all.filter((c) => (c.endsWith(".focus") || c.startsWith("workbench.view.")) && (!f || c.toLowerCase().includes(f))).sort();
      return { total: views.length, views: views.slice(0, Math.min(Number(args.limit) || 800, 5000)) };
    }
    case "notify": {
      const msg = String(args.message ?? args.text ?? "");
      const fn = args.level === "error" ? vscodeW.window.showErrorMessage : args.level === "warning" ? vscodeW.window.showWarningMessage : vscodeW.window.showInformationMessage;
      void fn(msg);
      return { shown: msg };
    }
    case "quick_pick_cancel":
      await runOne("workbench.action.closeQuickOpen");
      return { ok: true };
    case "theme": {
      const cfg = vscodeW.workspace.getConfiguration("workbench");
      if (args.name) await cfg.update("colorTheme", String(args.name), vscodeW.ConfigurationTarget.Global);
      return { color_theme: cfg.get("colorTheme") };
    }
    default:
      if (AUTOMATION[action]) {
        const { action: _a, ...rest } = args;
        try {
          return await vscodeW.commands.executeCommand(AUTOMATION[action], rest);
        } catch (e) {
          if (action === "dom_eval" && /Trusted Type|unsafe-eval|Content Security Policy/i.test(String(e?.message ?? e))) {
            // 工作台 CSP 禁止字符串求值：改走 CDP 在工作台页面里执行。
            try {
              const expr = `(async () => { const args = ${JSON.stringify(rest.args ?? {})}; ${String(rest.code ?? "")} })()`;
              return { via: "cdp", ...(await cdpAction("cdp_eval", { expression: expr })) };
            } catch (cdpErr) {
              throw new Error(`工作台 CSP 禁止 dom_eval 直接求值，且 CDP 不可用（${cdpErr?.message ?? cdpErr}）。先 cdp_enable 并重启 OpenCode，或改用 dom_query / dom_click 等动作。`);
            }
          }
          if (/not found/i.test(String(e?.message ?? e))) throw new Error(`工作台自动化命令未加载（${AUTOMATION[action]}），请确认 OpenCode 已更新到含 opencode-automation-commands 的版本并重新加载窗口`);
          throw e;
        }
      }
      if (action.startsWith("cdp_")) return cdpAction(action, args);
      throw new Error(`未知 action：${action}。可用：${ACTIONS.join(", ")}`);
  }
}

export async function callWorkbenchControl(args) {
  if (!workbenchControlEnabled()) {
    return { isError: true, content: [{ type: "text", text: "workbench_control 已在设置 opencode.bridge.workbenchControl 中关闭。" }] };
  }
  try {
    const data = await handle(args ?? {});
    const text = clip(JSON.stringify(data, null, 2));
    return { content: [{ type: "text", text }], structuredContent: data && typeof data === "object" && !Array.isArray(data) ? data : { result: data } };
  } catch (e) {
    return { isError: true, content: [{ type: "text", text: `workbench_control ${args?.action ?? ""} 失败：${e?.message ?? e}` }] };
  }
}
