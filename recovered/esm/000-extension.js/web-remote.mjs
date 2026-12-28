// AllDe Web Remote (web-remote-20261122)：Bridge 自带 HTTP 服务上的 /web/ 网页端。
// 手机/电脑浏览器经现有隧道（Cloudflare / Tailscale Funnel / ngrok）打开，用访问密码登录后：
//  - 聊天：列出共享聊天记录（workspace hub），打开、实时查看回复与工具步骤，发送消息、新建对话（走原生 Chat）。
//  - 文件：工作区目录树、查看（简单高亮）、编辑保存（按修改时间检测冲突），一律限制在工作区根目录内。
// 默认关闭；开关、访问密码和地址在 Bridge 页「网页端」区块（027 allde-web-remote-section.mjs）。
// 本模块只用 Node 内置库；ocCreateWebRemoteCore 不依赖 vscode，便于在 node 里单独测试。
// web-remote-2-20261122（参考 rainfish-home/dsh-mobi-web 的思路，MIT，未复制代码）：
//  - 审批：网页发起的回合里需要确认的工具调用 / MCP 请求在网页上「允许 / 拒绝」（走 027 allde.chat.resolveConfirmation，
//    与电脑上确认卡片同一个 state.confirm）；电脑上发起的回合网页只读显示「等待在电脑上确认」。电脑上的卡片仍然在，先答先算。
//  - SSE：事件带 id，断线后浏览器带 Last-Event-ID（或 ?since=）续上，没变化就不重发；每 15 秒 ping 事件供网页判断连接是否还活着；
//    流里定期复查登录会话，失效时发 auth 事件并断开。
//  - PWA：manifest、sw.js（只缓存静态外壳，不缓存 /web/api/）、PNG 图标；静态文件不需要登录，接口仍然需要。
// web-remote-workbench-20261123（网页版重做）：/web/ 换成 AllDe 式网页工作台 —— 资源管理器（新建/重命名/删除）、搜索、Git（状态/差异/暂存/提交）、
//  多标签编辑器、终端（node-pty 伪终端，没有时退回子进程管道）、输出面板、右侧聊天（选模型、直接审批）、快速打开、命令面板、状态栏，
//  颜色主题和文件图标主题读电脑上 AllDe 当前的设置。所有新接口同样要登录；写操作同样要 X-OC-Web + 同源；路径同样 realpath 检查；终端和 Git 只在工作区根目录。
// webui-parity-20261123：网页端直接用应用自带的 workbench.desktop.main.css、codicon 字体和 AllDe 注入样式（只读、要登录），
//  页面按 VS Code / AllDe 真实的 DOM 结构和类名搭，颜色变量按应用自己的颜色注册表 + 当前主题算出（/web/api/theme 的 vars）。
import { OC_WEB_REMOTE_UI } from "./web-remote-ui.mjs";
import { registerResidentListener, isResidentRequest } from './resident-web.mjs';
import { serveDesktopModels } from "./full-web-models.mjs";
import { invokeDesktopRemote, desktopControlEnabled, ocEnsureLocalAsr } from "./desktop-control.mjs";

var ocWrCrypto = require("node:crypto");
var ocWrFs = require("node:fs");
var ocWrPath = require("node:path");

var OC_WR_COOKIE = "oc_web_sid";
var OC_WR_IDLE_MS = 12 * 60 * 60 * 1e3;
var OC_WR_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1e3;
var OC_WR_MAX_SESSIONS = 64;
var OC_WR_MAX_BODY = 6 * 1024 * 1024;
var OC_WR_MAX_TEXT_READ = 2 * 1024 * 1024;
var OC_WR_MAX_RAW_READ = 15 * 1024 * 1024;
var OC_WR_MAX_LIST = 3000;
var OC_WR_FAIL_WINDOW_MS = 15 * 60 * 1e3;
var OC_WR_FAIL_PER_IP = 5;
var OC_WR_FAIL_GLOBAL = 30;
var OC_WR_RAW_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp", ".ico": "image/x-icon" };

class OcWrHttpError extends Error {
  constructor(status, message2, extra) {
    super(message2);
    this.status = status;
    this.extra = extra;
  }
}

function ocWrGeneratePassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = ocWrCrypto.randomBytes(24);
  let out = "";
  for (let i = 0; i < 24; i++) {
    out += alphabet[bytes[i] % alphabet.length];
    if (i % 4 === 3 && i < 23) out += "-";
  }
  return out;
}

function ocWrNormalizePassword(value) {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}


// ---- hark-webacl：网页端访问账号（每个账号一个访问密码 + 自选权限）。主访问密码 = 全部权限，和以前一样。
// 账号按隧道保存在 web-access.<隧道>.json，web-shim 也读它；只有勾了 full 的账号能进完整网页端。
// 手写网页端（/web/）每个接口按下面的映射逐项检查；没勾的权限一律 403。改权限 / 停用 / 换密码即时生效。
var OC_WR_PERMS = [
  ["full", "完整网页端（含终端等其他权限；查看电脑、控制电脑分别勾选）"],
  ["chat.view", "查看对话"],
  ["chat.send", "发消息、新建对话、停止生成"],
  ["chat.manage", "重命名、删除、归档、置顶对话，改对话工作区"],
  ["chat.mode", "切换模型、思考强度和 AI 权限模式"],
  ["chat.approve", "批准或拒绝 AI 的操作请求"],
  ["files.read", "浏览、搜索、查看文件和 Git 改动"],
  ["files.write", "新建、修改、删除文件，Git 暂存和提交"],
  ["terminal", "终端"],
  ["ide.run", "运行任务、调试、看输出日志"],
  ["ide.commands", "执行电脑上的命令、回答电脑上弹出的选择框"],
  ["ide.settings", "修改设置和快捷键"],
  ["bridge", "查看任务和 AI 队列"],
  ["voice", "语音输入"],
  ["webviews", "扩展页面"],
  ["desktop.view", "查看电脑（实时显示电脑屏幕）"],
  ["desktop.control", "控制电脑（直接操控键鼠或叫 AI 操控）"]
];
var OC_WR_PERM_LABEL = Object.fromEntries(OC_WR_PERMS.map(([k, l]) => [k, l.replace(/（.*$/, "")]));
function ocWrAccess(file) {
  let cache = null, mt = -2;
  const load = () => {
    let st = null; try { st = ocWrFs.statSync(file); } catch {}
    if (!st) { cache = { version: 1, accounts: [] }; mt = -1; return cache; }
    if (st.mtimeMs !== mt || !cache) { try { cache = JSON.parse(ocWrFs.readFileSync(file, "utf8")); } catch { cache = null; } mt = st.mtimeMs; }
    if (!cache || !Array.isArray(cache.accounts)) cache = { version: 1, accounts: [] };
    return cache;
  };
  const save = (d) => { ocWrFs.mkdirSync(ocWrPath.dirname(file), { recursive: true }); ocWrFs.writeFileSync(file, JSON.stringify(d, null, 2), { mode: 0o600 }); mt = -2; };
  const live = (a) => !!a && typeof a.id === "string" && a.enabled !== false;
  const api = {
    file,
    list: () => load().accounts.filter((a) => a && typeof a.id === "string"),
    get: (id) => load().accounts.find((a) => live(a) && a.id === id) || null,
    byPassword: (pw) => { const g = ocWrNormalizePassword(pw); if (!g) return null; return load().accounts.find((a) => live(a) && ocWrNormalizePassword(a.password) && ocWrSafeEqual(ocWrNormalizePassword(a.password), g)) || null; },
    valid: (id, pv) => { const a = api.get(id); return !!a && (Number(a.pv) || 0) === (Number(pv) || 0); },
    update: (fn) => { const d = JSON.parse(JSON.stringify(load())); fn(d); save(d); return d; }
  };
  return api;
}
// permsVersion 2: the two desktop capabilities are explicit even on full accounts.
// A legacy full grant implied both; never extend a restricted account's existing allowlist.
function ocWrAccountPerms(a) {
  const perms = Array.isArray(a?.perms) ? a.perms : [];
  if (a?.permsVersion == null && perms.includes("full")) return [...new Set([...perms, "desktop.view", "desktop.control"])];
  return perms;
}
function ocWrAllows(perms, perm) {
  if (perm === "desktop.view" || perm === "desktop.control") return perms.includes(perm);
  return perms.includes("full") || perms.includes(perm);
}
function ocWrHasPerm(deps, s, perm) {
  if (!perm) return true;
  if (!s) return false;
  if (s.local || !s.acct) return true;
  return ocWrAllows(ocWrAccountPerms(deps.access?.get(s.acct)), perm);
}
function ocWrPermList(deps, s) {
  // Read the account once for the entire snapshot, not once per capability.
  if (!s) return [];
  const perms = !s.local && s.acct ? ocWrAccountPerms(deps.access?.get(s.acct)) : null;
  return OC_WR_PERMS.map(([k]) => k).filter((k) => !perms || ocWrAllows(perms, k));
}
function ocWrNeedPerm(p, method) {
  const r = method === "GET" || method === "HEAD";
  if (p.startsWith("/web/wv/") || p.startsWith("/web/api/webviews")) return "webviews";
  if (!p.startsWith("/web/api/")) return "";
  const a = p.slice("/web/api/".length);
  if (a === "me" || a === "logout" || a === "theme" || a === "theme/asset" || a === "workbench" || a === "desk/dock") return "";
  if (a === "desktop" || a.startsWith("desktop/")) {
    if (a === "desktop/input" || a === "desktop/ai") return "desktop.control";
    return r ? "desktop.view" : "desktop.control";
  }
  if (a === "output") return "ide.run";
  if (a === "desk/command") return "ide.commands";
  if (a === "bridge" || a.startsWith("bridge/")) return "bridge";
  if (a === "asr" || a.startsWith("asr/")) return "voice";
  if (a === "terminals" || a.startsWith("terminals/")) return "terminal";
  if (a === "search" || a === "files/find") return "files.read";
  if (a.startsWith("files/") || a.startsWith("git/")) return r ? "files.read" : "files.write";
  if (a === "models") return "chat.view";
  if (a === "approvals" || a.startsWith("approvals/")) return r ? "chat.view" : "chat.approve";
  if (a === "sessions" || a.startsWith("sessions/")) {
    if (r) return "chat.view";
    if (a === "sessions/control/effort" || a === "sessions/control/model-config") return "chat.mode";
    if (/\/(op|workspace)$/.test(a)) return "chat.manage";
    return "chat.send";
  }
  if (a.startsWith("ide/")) {
    const op = a.slice(4);
    if (op === "chatmenu") return r ? "chat.view" : "chat.mode";
    if (op === "prompts" || op === "prompts/answer" || op === "command" || op === "commands") return "ide.commands";
    if (op.startsWith("settings") || op.startsWith("keybindings")) return "ide.settings";
    if (op.startsWith("tasks") || op.startsWith("debug")) return "ide.run";
  }
  return "full";
}
function ocWrSafeEqual(a, b) {
  const ha = ocWrCrypto.createHash("sha256").update(String(a)).digest();
  const hb = ocWrCrypto.createHash("sha256").update(String(b)).digest();
  return ocWrCrypto.timingSafeEqual(ha, hb);
}

function ocWrParseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function ocWrClientIp(request, tunnel) {
  const remote = String(request.socket?.remoteAddress || "unknown");
  if (!ocWrIsLoopbackAddress(remote)) return remote.slice(0, 64);
  if (!tunnel || tunnel === "cloudflare" || tunnel === "cloudflare-named") {
    const cf = request.headers["cf-connecting-ip"];
    if (typeof cf === "string" && cf.trim() && (tunnel || request.headers["cf-ray"])) return cf.trim().slice(0, 64);
  }
  const xff = request.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    const parts = xff.split(",").map((s) => s.trim()).filter((s) => s && !ocWrIsLoopbackAddress(s));
    if (parts.length) return parts[parts.length - 1].slice(0, 64);
  }
  return remote.slice(0, 64);
}

function ocWrIsLocalHost(request) {
  const host = String(request.headers.host || "").toLowerCase().replace(/:\d+$/, "");
  return host === "127.0.0.1" || host === "localhost" || host === "[::1]";
}

// webui-live-fix r3：本机直连（浏览器开在这台电脑上，地址是 127.0.0.1 / localhost / [::1]）免密码。
// 隧道（cloudflared / ngrok / tailscale）也是从本机回环连进来的，所以必须同时满足：
//   1) 套接字对端是回环地址；2) 没有任何代理 / 隧道转发头；3) Host（和 Origin，如果有）是回环主机名。
// 任一不满足都按远程访问处理，仍然要密码。
const OC_WR_FORWARD_HEADERS = ["x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-forwarded-port", "x-forwarded-server", "x-forwarded-ssl", "x-real-ip", "forwarded", "via", "cf-connecting-ip", "cf-connecting-ipv6", "cf-ray", "cf-visitor", "cf-ipcountry", "cf-warp-tag-id", "cdn-loop", "true-client-ip", "x-client-ip", "x-cluster-client-ip", "fastly-client-ip", "ngrok-trace-id", "x-ngrok-trace-id", "tailscale-user-login", "tailscale-user-name", "tailscale-funnel-request", "x-original-forwarded-for", "x-envoy-external-address"];
function ocWrIsLoopbackAddress(addr) {
  const a = String(addr || "").toLowerCase();
  return a === "::1" || a === "0:0:0:0:0:0:0:1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(a) || /^::ffff:127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(a);
}
function ocWrIsLoopbackHostname(hostHeader) {
  let h = String(hostHeader || "").trim().toLowerCase();
  if (!h) return false;
  if (h.startsWith("[")) { const i = h.indexOf("]"); h = i > 0 ? h.slice(1, i) : h; } else h = h.replace(/:\d+$/, "");
  return h === "localhost" || h === "::1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h);
}
function ocWrIsDirectLocal(request) {
  // Port forwarding is not a local interactive login, even on loopback.
  if (isResidentRequest(request)) return false;
  if (!ocWrIsLoopbackAddress(request.socket?.remoteAddress)) return false;
  const headers = request.headers || {};
  for (const h of OC_WR_FORWARD_HEADERS) if (headers[h] !== void 0) return false;
  for (const k of Object.keys(headers)) if (/^(x-forwarded-|cf-|x-ngrok|ngrok-|tailscale-)/.test(k)) return false;
  if (!ocWrIsLoopbackHostname(headers.host)) return false;
  // webui-live-fix r4：别的网站（跨站）或本机其它端口的页面发来的 API/写请求不自动登录；直接打开（none）、同源（same-origin）以及本机同站顶层 GET 导航才算
  const sfs = headers["sec-fetch-site"];
  const isNavGet = (request.method === "GET" || request.method === "HEAD") && headers["sec-fetch-mode"] === "navigate";
  if (sfs !== void 0 && sfs !== "same-origin" && sfs !== "none" && !(isNavGet && sfs === "same-site")) return false;
  if (typeof headers.origin === "string" && headers.origin !== "null") {
    try { if (!ocWrIsLoopbackHostname(new URL(headers.origin).host)) return false; } catch { return false; }
  }
  return true;
}

// ---------------- webui-live-fix r4：电脑上的 webview 页面（规则中心 / 市场 / 记忆库 / 团队协作 / 工作 / 自动化 ...）在网页端显示 ----------------
// 本扩展创建的每个 webview（createWebviewPanel、面板反序列化、registerWebviewViewProvider）都登记在这里：
//  - HTML 直接读 webview.html（和电脑上同一份），网页端放进 sandbox iframe（不同源），资源地址改成带随机令牌的 /web/wv/<令牌>/r/...
//  - iframe 里 acquireVsCodeApi().postMessage → 网页 → POST /web/api/webviews/<id>/post → 调用扩展注册的同一组 onDidReceiveMessage 处理函数
//  - 扩展 webview.postMessage(...) 同时记进环形缓冲，网页长轮询 /web/api/webviews/<id>/events 后转发给 iframe（电脑上的页面照常收到）
// 只在扩展主机里生效（node 单测里 require("vscode") 失败，跳过）。
var OC_WR_WV = globalThis.__ocWrWebviews || (globalThis.__ocWrWebviews = { list: new Map(), hooked: false, activeUntil: 0 });
const OC_WR_WV_ACTIVE_WINDOW_MS = 90 * 1000;
const OC_WR_WV_MAX_EVENTS = 120;
const OC_WR_WV_MAX_BYTES = 6 * 1024 * 1024;
OC_WR_WV.markActive = () => { OC_WR_WV.activeUntil = Date.now() + OC_WR_WV_ACTIVE_WINDOW_MS; };
OC_WR_WV.clearBuffers = () => {
  OC_WR_WV.activeUntil = 0;
  for (const e of OC_WR_WV.list.values()) {
    if (e && Array.isArray(e.events)) { e.events.length = 0; e.bytes = 0; }
  }
};
function ocWrWvPush(entry, message2) {
  entry.seq++;
  // No active web-remote consumer: skip synchronous JSON.stringify and ring-buffer retention.
  if (entry.waiters.size === 0 && Date.now() > (OC_WR_WV.activeUntil || 0)) {
    if (entry.events.length) { entry.events.length = 0; entry.bytes = 0; }
    return;
  }
  let size = 0;
  try { size = JSON.stringify(message2)?.length || 0; } catch { return; }
  if (size > OC_WR_WV_MAX_BYTES) return;
  entry.events.push({ seq: entry.seq, m: message2, size });
  entry.bytes += size;
  while (entry.events.length > OC_WR_WV_MAX_EVENTS || (entry.bytes > OC_WR_WV_MAX_BYTES && entry.events.length > 1)) entry.bytes -= entry.events.shift().size;
  for (const w of [...entry.waiters]) { try { w(); } catch {} }
}
function ocWrTrackWebview(kind, viewType, holder, webview) {
  if (!webview || webview.__ocWrTracked) return;
  try { Object.defineProperty(webview, "__ocWrTracked", { value: true }); } catch {}
  const entry = { id: ocWrCrypto.randomBytes(9).toString("hex"), token: ocWrCrypto.randomBytes(24).toString("base64url"), kind, viewType: String(viewType || ""), holder, webview, listeners: new Set(), events: [], bytes: 0, seq: 0, waiters: new Set(), created: Date.now(), webState: void 0 };
  const onMsg = webview.onDidReceiveMessage;
  if (typeof onMsg === "function") {
    const wrapped = function (listener, thisArg, disposables) {
      const rec = { listener, thisArg };
      entry.listeners.add(rec);
      const d = onMsg.call(webview, listener, thisArg, disposables);
      return { dispose() { entry.listeners.delete(rec); try { d?.dispose?.(); } catch {} } };
    };
    try { Object.defineProperty(webview, "onDidReceiveMessage", { configurable: true, writable: true, value: wrapped }); } catch {}
  }
  const post = webview.postMessage;
  if (typeof post === "function") {
    try { Object.defineProperty(webview, "postMessage", { configurable: true, writable: true, value: function (m) { try { ocWrWvPush(entry, m); } catch {} return post.call(webview, m); } }); } catch {}
  }
  OC_WR_WV.list.set(entry.id, entry);
  const gone = () => { entry.disposed = true; OC_WR_WV.list.delete(entry.id); for (const w of [...entry.waiters]) { try { w(); } catch {} } };
  try { holder?.onDidDispose?.(gone); } catch {}
  return entry;
}
function ocWrHookWebviews(vs) {
  const w = vs && vs.window;
  if (!w || OC_WR_WV.hooked) return;
  OC_WR_WV.hooked = true;
  if (typeof w.createWebviewPanel === "function") {
    const create = w.createWebviewPanel.bind(w);
    w.createWebviewPanel = (...args) => { const p = create(...args); try { ocWrTrackWebview("panel", args[0], p, p.webview); } catch {} return p; };
  }
  if (typeof w.registerWebviewPanelSerializer === "function") {
    const reg = w.registerWebviewPanelSerializer.bind(w);
    w.registerWebviewPanelSerializer = (viewType, ser) => reg(viewType, Object.assign(Object.create(ser || null), { deserializeWebviewPanel: (panel, state) => { try { ocWrTrackWebview("panel", viewType, panel, panel.webview); } catch {} return ser.deserializeWebviewPanel(panel, state); } }));
  }
  if (typeof w.registerWebviewViewProvider === "function") {
    const regv = w.registerWebviewViewProvider.bind(w);
    w.registerWebviewViewProvider = (viewId, provider, opts) => regv(viewId, Object.assign(Object.create(provider || null), { resolveWebviewView: (view, ctx, token) => { try { ocWrTrackWebview("view", viewId, view, view.webview); } catch {} return provider.resolveWebviewView(view, ctx, token); } }), opts);
  }
}
try { ocWrHookWebviews(require("vscode")); } catch {}
// 网页端 iframe 里的页面：VS Code webview 默认样式 + 主题变量 + acquireVsCodeApi 垫片（消息经父页面转发）
function ocWrWebviewDoc(html, opts) {
  let out = String(html || "");
  // 保留页面原来的脚本 nonce（扩展自己的 CSP 只放行带 nonce 的脚本；网页端沿用，防止页面里显示的内容带进可执行脚本）
  const cspMeta = /<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/i.exec(out);
  const nonceM = cspMeta && /'nonce-([A-Za-z0-9+/=_-]{8,})'/.exec(cspMeta[0]);
  const nonce = nonceM ? nonceM[1] : "";
  out = out.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, "");
  // asWebviewUri 生成的地址：https://file+.vscode-resource.vscode-cdn.net/<路径>（+ 可能编码成 %2B）
  out = out.replace(/https:\/\/file(?:\+|%2B)\.vscode-resource\.vscode-cdn\.net\/([^"'\s<>)]*)/gi, (_m, p) => "r/" + p);
  out = out.replace(/vscode-resource:\/?\/?([^"'\s<>)]*)/gi, (_m, p) => "r/" + p.replace(/^\/+/, ""));
  const kind = opts.kind === "light" ? "vscode-light" : opts.kind === "hc-dark" ? "vscode-high-contrast" : opts.kind === "hc-light" ? "vscode-high-contrast-light" : "vscode-dark";
  const vars = Object.entries(opts.vars || {}).filter(([k, v]) => /^--[\w-]+$/.test(k) && typeof v === "string" && !/[;{}<>]/.test(v)).map(([k, v]) => k + ":" + v).join(";");
  const font = '"Segoe WPC", "Segoe UI", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif';
  const mono = String(opts.editorFont || 'Consolas, "Courier New", monospace').replace(/[;{}<>]/g, "");
  const style = `<style id="oc-wr-wv-style">:root{${vars};--vscode-font-family:${font};--vscode-font-weight:normal;--vscode-font-size:13px;--vscode-editor-font-family:${mono};--vscode-editor-font-weight:normal;--vscode-editor-font-size:${Number(opts.editorSize) || 14}px;--monaco-monospace-font:${mono}}
body{overscroll-behavior-x:none;background-color:transparent;color:var(--vscode-editor-foreground);font-family:var(--vscode-font-family);font-weight:var(--vscode-font-weight);font-size:var(--vscode-font-size);margin:0;padding:0 20px}
img,video{max-width:100%;max-height:100%}a,a code{color:var(--vscode-textLink-foreground)}a:hover{color:var(--vscode-textLink-activeForeground)}
a:focus,input:focus,select:focus,textarea:focus{outline:1px solid -webkit-focus-ring-color;outline-offset:-1px}
code{font-family:var(--monaco-monospace-font);color:var(--vscode-textPreformat-foreground);background-color:var(--vscode-textPreformat-background);padding:1px 3px;border-radius:4px}pre code{padding:0}
blockquote{background:var(--vscode-textBlockQuote-background);border-color:var(--vscode-textBlockQuote-border)}
::-webkit-scrollbar{width:10px;height:10px;background:transparent}::-webkit-scrollbar-button{display:none;width:0;height:0}::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent;border:0}::-webkit-scrollbar-thumb{min-height:24px;min-width:24px;border:2px solid transparent!important;border-radius:999px!important;background-clip:padding-box!important;background-image:none!important;box-shadow:none!important;background-color:var(--vscode-scrollbarSlider-background,rgba(121,121,121,.4))!important}::-webkit-scrollbar-thumb:hover{border-width:1px!important;background-color:var(--vscode-scrollbarSlider-hoverBackground,rgba(100,100,100,.7))!important}::-webkit-scrollbar-thumb:active{border-width:1px!important;background-color:var(--vscode-scrollbarSlider-activeBackground,rgba(191,191,191,.4))!important}*{scrollbar-color:auto!important}</style>`;
  const st = JSON.stringify(opts.state === void 0 ? null : opts.state).replace(/</g, "\\u003c");
  const shim = `<script${nonce ? ` nonce="${nonce}"` : ""}>(function(){var P=window.parent,S=${st},got=false;function send(t,v){try{P.postMessage({__ocwv:1,t:t,v:v},"*")}catch(e){}}
var api=Object.freeze({postMessage:function(m){send("msg",m)},getState:function(){return S},setState:function(s){S=s;send("state",s);return s}});
window.acquireVsCodeApi=function(){if(got)throw new Error("An instance of the VS Code API has already been acquired");got=true;return api};
document.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest("a[href]");if(!a)return;var h=a.getAttribute("href")||"";if(/^#/.test(h))return;e.preventDefault();if(/^(https?|mailto):/i.test(h))send("link",h)},true);
window.addEventListener("message",function(e){if(e.source===P&&e.data&&e.data.__ocwvHost)e.stopImmediatePropagation()},true);
send("boot",1)})();</script>`;
  const head = /<head[^>]*>/i.exec(out);
  out = head ? out.slice(0, head.index + head[0].length) + style + shim + out.slice(head.index + head[0].length) : style + shim + out;
  const bodyAttrs = ` data-vscode-theme-kind="${kind}" data-vscode-theme-name="${String(opts.themeName || "").replace(/["<>&]/g, "")}"`;
  if (/<body\b[^>]*\bclass\s*=\s*"/i.test(out)) out = out.replace(/<body\b([^>]*?)\bclass\s*=\s*"/i, (_m, a) => `<body${a}${bodyAttrs} class="${kind} `);
  else if (/<body\b/i.test(out)) out = out.replace(/<body\b/i, () => `<body class="${kind}"${bodyAttrs}`);
  return { html: out, nonce };
}

function ocWrTextOf(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    if (typeof value.value === "string") return value.value;
    if (typeof value.text === "string") return value.text;
  }
  return "";
}

function ocWrClip(text, max) {
  const s = String(text ?? "");
  return s.length > max ? s.slice(0, max) + `\n…（已截断，共 ${s.length} 字）` : s;
}

// webui-parity-20261124：回复底部的用量（result.metadata.alldeTurnUsage，和电脑上 chatListRenderer 的用量胶囊 / 悬停清单同一份数据），只留数字和提供方 / 模型名
var OC_WR_USAGE_NUM = ["steps", "reportedSteps", "input", "cacheRead", "cacheWrite", "output", "reasoning", "total", "llmMs", "toolMs", "durationMs", "ttftMs", "ttftCount", "tps", "estimatedOutput"];
var OC_WR_SESSION_NUM = ["turns", "steps", "reportedSteps", "input", "cacheRead", "cacheWrite", "output", "total", "speedTokens", "speedMs", "ttftMsTotal", "ttftCount", "llmMs", "toolMs"];
function ocWrUsage(u) {
  if (!u || typeof u !== "object") return void 0;
  const o = {};
  for (const k of OC_WR_USAGE_NUM) if (typeof u[k] === "number" && Number.isFinite(u[k])) o[k] = u[k];
  if (typeof u.provider === "string" && u.provider) o.provider = u.provider.slice(0, 120);
  if (u.duty === true) o.duty = true; // duty-live-20261127: 值守模型没有 token，网页端也只显示用时
  if (u.estimatedTokens === true) o.estimatedTokens = true;
  if (u.partial === true) o.partial = true;
  if (u.cost && typeof u.cost === "object" && typeof u.cost.text === "string" && u.cost.text.trim()) {
    o.cost = {
      text: u.cost.text.slice(0, 80),
      ...(u.cost.approx ? { approx: true } : {}),
      ...(typeof u.cost.title === "string" && u.cost.title ? { title: u.cost.title.slice(0, 60) } : {}),
      ...(typeof u.cost.source === "string" && u.cost.source ? { source: u.cost.source.slice(0, 120) } : {})
    };
  }
  if (Array.isArray(u.models)) o.models = u.models.filter((m) => typeof m === "string" && m).slice(0, 6).map((m) => m.slice(0, 120));
  if (u.session && typeof u.session === "object") {
    const ss = {};
    for (const k of OC_WR_SESSION_NUM) if (typeof u.session[k] === "number" && Number.isFinite(u.session[k])) ss[k] = u.session[k];
    o.session = ss;
  }
  return o;
}

// VS Code 序列化聊天（ISerializableChatData）→ 网页端用的精简结构
function ocWrNormalizeChat(record, ownWorkspaceId) {
  const data = record?.data && typeof record.data === "object" ? record.data : {};
  const requests = Array.isArray(data.requests) ? data.requests : [];
  const turns = [];
  for (const r of requests) {
    if (!r || typeof r !== "object") continue;
    const parts = [];
    const tsList = Array.isArray(r.ocPartTimestamps) ? r.ocPartTimestamps : [];
    let tsIdx = 0;
    let md = "";
    let mdAt = 0;
    let mdBlocks = [];
    let mdListTimes = {};
    const flush = () => {
      if (md.trim()) {
        const partObj = { type: "md", text: md };
        if (mdAt > 0) partObj.appearedAt = mdAt;
        if (mdBlocks.length) partObj.blockTimes = mdBlocks;
        if (Object.keys(mdListTimes).length) partObj.listTimes = mdListTimes;
        parts.push(partObj);
      }
      md = "";
      mdAt = 0;
      mdBlocks = [];
      mdListTimes = {};
    };
    for (const p of Array.isArray(r.response) ? r.response : []) {
      if (!p || typeof p !== "object") continue;
      const kind = p.kind;
      const tsMeta = kind === "voiceProgress" ? void 0 : tsList[tsIdx++];
      const step = tsMeta?.step;
      const pAt = typeof tsMeta?.at === "number" && tsMeta.at > 0 ? tsMeta.at : (typeof p.ocAppearedAt === "number" && p.ocAppearedAt > 0 ? p.ocAppearedAt : 0);
      const pBlocks = Array.isArray(tsMeta?.blocks) && tsMeta.blocks.length ? tsMeta.blocks : (Array.isArray(p.ocBlockTimes) && p.ocBlockTimes.length ? p.ocBlockTimes : null);
      const pLists = tsMeta?.listItems && typeof tsMeta.listItems === "object" ? tsMeta.listItems : (p.ocListTimes && typeof p.ocListTimes === "object" ? p.ocListTimes : null);
      if (!kind || kind === "markdownContent" || kind === "markdownVuln") {
        const chunk = kind ? ocWrTextOf(p.content) : ocWrTextOf(p);
        if (!mdAt && pAt > 0) mdAt = pAt;
        if (pBlocks) {
          const baseOff = mdBlocks.length;
          mdBlocks.push(...pBlocks);
          if (pLists) {
            for (const k of Object.keys(pLists)) {
              const ki = Number(k);
              if (Number.isFinite(ki) && Array.isArray(pLists[k])) mdListTimes[baseOff + ki] = pLists[k];
            }
          }
        }
        md += chunk;
      } else if (kind === "inlineReference") {
        const ref = p.inlineReference;
        const label = p.name || ref?.name || (typeof ref?.path === "string" ? ref.path.split("/").pop() : "") || (typeof ref?.uri?.path === "string" ? ref.uri.path.split("/").pop() : "") || "引用";
        if (!mdAt && pAt > 0) mdAt = pAt;
        md += "`" + String(label).replace(/`/g, "'") + "`";
      } else if (kind === "thinking") {
        flush();
        const t = ocWrTextOf(p.value) || (Array.isArray(p.value) ? p.value.map(ocWrTextOf).join("") : "");
        if (t.trim()) {
          const at = Number(p.metadata?.ocStartedAt);
          const start = at > 0 && at <= (pAt || Date.now()) ? at : pAt;
          const duration = p.reasoningDurationMs;
          const timing = step ?? (start > 0 ? { start, end: Number.isFinite(duration) ? start + duration : undefined } : undefined);
          parts.push({
            type: "thinking",
            text: ocWrClip(t, 2e4),
            ...(timing ? { step: timing } : {}),
            ...(pAt > 0 ? { appearedAt: pAt } : {}),
            ...(pBlocks ? { blockTimes: pBlocks } : {}),
            ...(pLists ? { listTimes: pLists } : {})
          });
        }
      } else if (kind === "toolInvocationSerialized" || kind === "toolInvocation") {
        flush();
        const sd = p.toolSpecificData && typeof p.toolSpecificData === "object" ? p.toolSpecificData : {};
        let input = "";
        let output2 = "";
        if (sd.kind === "terminal") {
          input = ocWrTextOf(sd.commandLine?.toolEdited) || ocWrTextOf(sd.commandLine?.original) || ocWrTextOf(sd.commandLine);
          output2 = ocWrTextOf(sd.terminalCommandOutput?.text) || ocWrTextOf(sd.output);
        } else {
          input = typeof sd.input === "string" ? sd.input : sd.input !== void 0 ? JSON.stringify(sd.input) : "";
          output2 = typeof sd.output === "string" ? sd.output : sd.output !== void 0 ? JSON.stringify(sd.output) : "";
        }
        // 工具序列化默认写入 isComplete: true，临时面板要以实际结束事件为准。
        const done = step ? Number.isFinite(step.end) || Number.isFinite(r.modelState?.completedAt) : p.isComplete === true;
        parts.push({
          type: "tool",
          ...(step ? { step } : {}),
          tool: String(p.toolId || ""),
          title: ocWrClip(ocWrTextOf(done ? p.pastTenseMessage || p.invocationMessage : p.invocationMessage) || String(p.toolId || "工具"), 400),
          done,
          failed: p.isConfirmed?.type === 0 || p.resultDetails?.isError === true,
          input: ocWrClip(input, 4e3),
          output: ocWrClip(output2, 6e3),
          ...(pAt > 0 ? { appearedAt: pAt } : {})
        });
      } else if (kind === "progressMessage" || kind === "progressTask" || kind === "warning") {
        flush();
        const t = ocWrTextOf(p.content);
        if (t.trim()) parts.push({ type: kind === "warning" ? "warning" : "progress", text: ocWrClip(t, 2e3), ...(step ? { step } : {}), ...(pAt > 0 ? { appearedAt: pAt } : {}) });
      } else if (kind === "confirmation" || kind === "elicitation") {
        flush();
        parts.push({ type: "confirm", text: ocWrClip([ocWrTextOf(p.title), ocWrTextOf(p.message)].filter(Boolean).join("\n"), 2e3), ...(pAt > 0 ? { appearedAt: pAt } : {}) });
      } else if (kind === "textEditGroup" || kind === "notebookEditGroup") {
        flush();
        const uriPath = typeof p.uri?.path === "string" ? p.uri.path : typeof p.uri?.fsPath === "string" ? p.uri.fsPath : "";
        let added = 0, removed = 0;
        const groups = Array.isArray(p.edits) ? p.edits : [];
        for (const grp of groups) {
          const list = Array.isArray(grp) ? grp : [grp];
          for (const ed of list) {
            if (!ed || typeof ed !== "object") continue;
            const txt = typeof ed.text === "string" ? ed.text : "";
            const rg = ed.range;
            const span = rg && typeof rg.startLineNumber === "number" && typeof rg.endLineNumber === "number"
              ? Math.max(0, rg.endLineNumber - rg.startLineNumber) : 0;
            const nonEmptyRange = rg && (span > 0 || (typeof rg.endColumn === "number" && typeof rg.startColumn === "number" && rg.endColumn > rg.startColumn));
            if (txt.length) added += txt.split("\n").length - (nonEmptyRange && span === 0 ? 0 : 0);
            if (nonEmptyRange) removed += span > 0 ? span + (txt.length ? 0 : 1) : 1;
          }
        }
        if (uriPath) parts.push({ type: "edit", text: decodeURIComponent(uriPath).replace(/^\/([a-zA-Z]:)/, "$1"), ...(step ? { step } : {}), ...(added ? { added } : {}), ...(removed ? { removed } : {}) });
      }
    }
    flush();
    const ms = r.modelState && typeof r.modelState === "object" ? r.modelState.value : void 0;
    const errorMessage = r.result?.errorDetails?.message;
    const state = ms === 0 ? "pending" : ms === 2 ? "cancelled" : ms === 3 || errorMessage ? "failed" : ms === 4 ? "input" : "complete";
    let fromAi = null;
    for (const v of Array.isArray(r?.variableData?.variables) ? r.variableData.variables : []) {
      if (typeof v?.id === "string" && v.id.startsWith("allde-ai-peer:")) {
        try { fromAi = typeof v.value === "string" ? JSON.parse(v.value) : v.value; } catch {}
        if (fromAi && typeof fromAi === "object") break;
      }
    }
    turns.push({
      id: String(r.requestId || turns.length),
      user: ocWrClip(ocWrTextOf(r.message), 1e5),
      ...(fromAi ? { fromAi } : {}),
      time: typeof r.timestamp === "number" ? r.timestamp : void 0,
      model: typeof r.modelId === "string" ? r.modelId : void 0,
      elapsedMs: typeof r.elapsedMs === "number" && (r.elapsedMs > 0 || !(typeof r.timeSpentWaiting === "number" && r.timeSpentWaiting >= 31536e6)) ? r.elapsedMs : (r.result?.metadata?.alldeTurnUsage?.durationMs ?? r.result?.metadata?.durationMs ?? r.result?.timings?.totalElapsed),
      completedAt: typeof r.modelState?.completedAt === "number" ? r.modelState.completedAt : void 0,
      state,
      error: errorMessage ? ocWrClip(errorMessage, 4e3) : void 0,
      details: typeof r.result?.details === "string" && r.result.details ? ocWrClip(r.result.details, 200) : void 0,
      usage: (() => { const u = ocWrUsage(r.result?.metadata?.alldeTurnUsage); return u && String(r.modelId || "").includes("oc-duty:") ? { duty: true, ...(typeof u.durationMs === "number" ? { durationMs: u.durationMs } : {}) } : u; })(),
      parts
    });
  }
  const last = turns.at(-1);
  // 正在生成的回复在持久化记录里被序列化成「已取消」(modelState 2)；对话还在进行时把最后一轮当作 pending
  if (record?.active === true && last && last.state === "cancelled") last.state = "pending";
  return {
    key: record?.key,
    title: String(record?.title || "新对话"),
    revision: record?.revision ?? 0,
    active: record?.active === true || last?.state === "pending",
    own: !!ownWorkspaceId && record?.workspace?.id === ownWorkspaceId,
    workspace: { name: String(record?.workspace?.name || "") },
    lastMessageAt: record?.lastMessageAt,
    turns
  };
}

// webui-live-fix r3：电脑上聊天视图的对话列表（Agent Sessions）——数据源和桌面完全一致：
// 应用级 state.vscdb 里的统一对话索引 chat.ChatSessionStore.index（只算 panel、非空、非外部的会话），
// 归档 / 置顶来自 agentSessions.state.cache，按 allde.chat.sessionWorkspaces 分组（当前工作区最前、未指定工作区最后、已归档在最下），
// 排序同 AgentSessionsSorter（agentSessions.sorting：created 默认 / updated）。
// 网页端可以转给电脑执行的命令（标题栏「页面」按钮和电脑上同一个命令；运行 / 调试 / 任务只能在电脑上跑）
const OC_WR_DESK_COMMANDS = new Set([
  "allde.pageToggle.market", "allde.pageToggle.memory", "allde.pageToggle.rules",
  "allde.pageToggle.collaboration", "allde.pageToggle.work", "allde.pageToggle.automations",
  "allde.manageProviders", "allde.manageTools", "allde.manageCommands", "allde.manageSkills",
  "allde.managePlugins", "allde.manageSubagents", "allde.manageSoftware", "allde.manageThemes", "allde.openMarket", "allde.openMemory",
  "workbench.action.debug.start", "workbench.action.debug.run", "workbench.action.debug.stop", "workbench.action.debug.restart",
  "workbench.action.tasks.runTask", "workbench.action.tasks.build", "workbench.action.openSettings", "workbench.action.openGlobalKeybindings",
  "workbench.action.showCommands", "workbench.view.extensions", "workbench.action.files.openFolder", "workbench.action.files.openFile",
  "workbench.action.newWindow", "workbench.action.chat.open", "workbench.action.toggleAuxiliaryBar"
]);
function ocWrLocalSessionResource(sessionId) {
  return "vscode-chat-session://local/" + Buffer.from(String(sessionId), "utf8").toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function ocWrDeskKey(resource) {
  return ocWrCrypto.createHash("sha256").update("oc-wr-desk-session-v1::" + resource).digest("hex");
}
// 桌面会话文件（emptyWindowChatSessions/<id>.jsonl，ObjectMutationLog 格式）→ ISerializableChatData
function ocWrReplayChatLog(text) {
  let root;
  for (const line of String(text || "").split("\n")) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.kind === 0) { root = e.v; continue; }
    if (!root || typeof root !== "object" || !Array.isArray(e.k) || !e.k.length) continue;
    let cur = root;
    for (let i = 0; i < e.k.length - 1 && cur != null; i++) cur = cur[e.k[i]];
    if (cur == null || typeof cur !== "object") continue;
    const last = e.k[e.k.length - 1];
    if (e.kind === 1) cur[last] = e.v;
    else if (e.kind === 3) cur[last] = void 0;
    else if (e.kind === 2) {
      const arr = Array.isArray(cur[last]) ? cur[last] : [];
      if (typeof e.i === "number") arr.length = e.i;
      if (Array.isArray(e.v) && e.v.length) arr.push(...e.v);
      cur[last] = arr;
    }
  }
  return root;
}
function ocWrWsBase(p) {
  const t = String(p || "").replace(/[\\/]+$/, "");
  const i = Math.max(t.lastIndexOf("/"), t.lastIndexOf("\\"));
  return i >= 0 ? t.slice(i + 1) || t : t;
}
// desk: { index, states, wsMap, recent, folders, sorting, collapse }；snap: workspaceHub.snapshot
// webui-live-fix r5：会话 id ← vscode-chat-session://local/<base64url(id)>
function ocWrSessionIdOf(resource) {
  const m = /^vscode-chat-session:\/\/local\/([A-Za-z0-9_-]+)$/.exec(String(resource || ""));
  if (!m) return "";
  try { return Buffer.from(m[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"); } catch { return ""; }
}
// 电脑上的聊天视图列表来自内存里的会话模型；state.vscdb 里的统一索引要等 onWillSaveState（约 60 秒一次）才落盘。
// 刚新建 / 刚发过消息、还没进持久化索引的本工作区共享对话先按「最新」补进列表，否则网页端发完第一条消息后
// 当前对话在列表里找不到，会被当成已删除而退出（r5 修复）。
// webui-full r3：电脑上对话列表的内存模型（027 allde.chat.webSessionList）才是真相；
// state.vscdb 索引可能还留着电脑上已经删掉 / 不显示的对话，归档时会报「电脑上的对话列表里没有这个对话」
function ocWrApplyLiveSessions(desk, live) {
  const byId = new Map();
  for (const x of live) { const sid = x && ocWrSessionIdOf(x.resource); if (sid) byId.set(sid, x); }
  const src = (desk.index && desk.index.entries) || {};
  const entries = {};
  for (const [k, e] of Object.entries(src)) {
    if (!e || typeof e.sessionId !== "string") continue;
    const x = byId.get(e.sessionId);
    if (!x) continue;
    entries[k] = { ...e, isEmpty: false, isExternal: false, initialLocation: "panel", title: x.label || e.title, timing: x.timing && typeof x.timing === "object" ? { ...(e.timing || {}), ...x.timing } : e.timing };
    byId.delete(e.sessionId);
  }
  for (const [sid, x] of byId) entries["live:" + sid] = { sessionId: sid, title: x.label || "", initialLocation: "panel", timing: x.timing && typeof x.timing === "object" ? x.timing : {} };
  desk.index = { ...(desk.index || {}), entries };
  const states = new Map((Array.isArray(desk.states) ? desk.states : []).filter((x) => x && typeof x.resource === "string").map((x) => [x.resource, x]));
  for (const x of live) {
    if (!x || typeof x.resource !== "string") continue;
    states.set(x.resource, { ...(states.get(x.resource) || {}), resource: x.resource, archived: x.archived === true, pinned: x.pinned === true });
  }
  desk.states = Array.from(states.values());
  desk.live = true;
}
var OC_WR_FRESH_MS = 6 * 60 * 60 * 1e3;
function ocWrDeskSessionList(desk, snap, nowMs) {
  const all = Object.values((desk?.index && desk.index.entries) || {}).filter((e) => e && typeof e.sessionId === "string");
  const entries = all.filter((e) => !e.isExternal && e.initialLocation === "panel" && !e.isEmpty);
  // 索引里标成空会话（落盘时还没发消息）的不算已知：共享记录里有消息就按新对话补上
  const known = new Set(all.filter((e) => !(e.isEmpty && !e.isExternal && e.initialLocation === "panel")).map((e) => e.sessionId));
  const tNow = typeof nowMs === "number" ? nowMs : Date.now();
  for (const c of Array.isArray(snap?.chats) ? snap.chats : []) {
    if (!c || c.deleted || typeof c.sessionResource !== "string" || c.workspace?.id !== snap?.workspaceId) continue;
    const sid = ocWrSessionIdOf(c.sessionResource);
    const at = Number(c.lastMessageAt || c.updatedAt) || 0;
    if (!sid || known.has(sid) || !(c.status === "running" || tNow - at < (desk?.live ? 120e3 : OC_WR_FRESH_MS))) continue;
    known.add(sid);
    entries.push({ sessionId: sid, title: c.title, initialLocation: "panel", timing: { created: at || tNow, lastRequestStarted: at || void 0 }, fresh: true });
  }
  const states = new Map((Array.isArray(desk?.states) ? desk.states : []).filter((x) => x && typeof x.resource === "string").map((x) => [x.resource, x]));
  const wsMap = desk?.wsMap && typeof desk.wsMap === "object" ? desk.wsMap : {};
  const own = snap?.workspaceId;
  const hubBy = new Map();
  for (const c of Array.isArray(snap?.chats) ? snap.chats : []) {
    if (!c || c.deleted || typeof c.sessionResource !== "string") continue;
    const prev = hubBy.get(c.sessionResource);
    const score = (x) => (x.status === "running" ? 4 : 0) + (x.workspace?.id === own ? 2 : 0);
    if (!prev || score(c) > score(prev) || score(c) === score(prev) && (c.lastMessageAt || 0) > (prev.lastMessageAt || 0)) hubBy.set(c.sessionResource, c);
  }
  const sorting = desk?.sorting === "updated" ? "updated" : "created";
  const items = entries.map((e) => {
    const resource = ocWrLocalSessionResource(e.sessionId);
    const t = e.timing && typeof e.timing === "object" ? e.timing : {};
    const st = states.get(resource) || {};
    const hub = hubBy.get(resource);
    const created = Number(t.created ?? t.startTime ?? e.lastMessageDate) || 0;
    const started = Number(t.lastRequestStarted ?? e.lastMessageDate) || void 0;
    const ended = Number(t.lastRequestEnded ?? t.endTime) || void 0;
    return {
      key: hub ? hub.key : ocWrDeskKey(resource),
      resource,
      sessionId: e.sessionId,
      title: String(e.title || hub?.title || "新对话"),
      status: hub?.status || "idle",
      created, lastRequestStarted: started, lastRequestEnded: ended,
      lastMessageAt: ended || started || created,
      archived: st.archived === true,
      pinned: st.archived !== true && st.pinned === true,
      read: typeof st.read === "number" ? st.read : void 0,
      inHub: !!hub,
      own: !!hub,
      readOnly: !hub,
      ws: wsMap[resource] && typeof wsMap[resource] === "object" ? wsMap[resource] : void 0,
      fresh: e.fresh === true
    };
  });
  const timeOf = (x) => sorting === "updated" ? (x.lastRequestEnded ?? x.created) : x.created;
  items.sort((a, b) => (a.archived - b.archived) || (b.pinned - a.pinned) || timeOf(b) - timeOf(a));
  const recent = Array.isArray(desk?.recent) ? desk.recent.filter((r) => r && typeof r.path === "string" && r.path) : [];
  const folder = Array.isArray(desk?.folders) && desk.folders[0];
  const cur = folder && folder.path ? { kind: "folder", path: folder.path, name: folder.name || ocWrWsBase(folder.path) } : recent[0] ? { kind: recent[0].kind || "folder", path: recent[0].path, name: recent[0].name || ocWrWsBase(recent[0].path) } : void 0;
  const keyOf = (ws) => ws ? (ws.kind === "home" ? "~home" : String(ws.path || "").toLowerCase()) : "~none";
  const curKey = cur ? keyOf(cur) : "";
  const pinned = [], archived = [], groups = new Map();
  for (const it of items) {
    if (it.archived) { archived.push(it); continue; }
    if (it.pinned) { pinned.push(it); continue; }
    let ws = it.ws || (it.fresh ? cur : void 0);
    if (ws && ws.kind !== "home" && !ws.path) ws = void 0;
    const k = keyOf(ws);
    let g = groups.get(k);
    if (!g) { g = { key: k, ws, items: [] }; groups.set(k, g); }
    g.items.push(it);
  }
  const nameOf = (g) => g.key === "~none" ? "未指定工作区" : g.key === "~home" ? "用户目录" : (ocWrWsBase(g.ws.path) || g.ws.name);
  const list = [...groups.values()];
  list.sort((a, b) => (a.key === curKey ? -1 : b.key === curKey ? 1 : 0) || (a.key === "~none" ? 1 : b.key === "~none" ? -1 : 0));
  const counts = new Map();
  for (const g of list) { const n = nameOf(g); counts.set(n, (counts.get(n) || 0) + 1); }
  const collapse = desk?.collapse && typeof desk.collapse === "object" ? desk.collapse : {};
  const out = [], chats = [];
  const push = (id, label, section, arr, extra = {}) => {
    const saved = collapse[id];
    out.push({ id, label, section, count: arr.length, collapsed: typeof saved === "boolean" ? saved : extra.defaultCollapsed === true, current: extra.current === true });
    for (const it of arr) chats.push({ ...it, group: id, ws: void 0, workspace: it.ws ? (it.ws.kind === "home" ? "用户目录" : it.ws.name || ocWrWsBase(it.ws.path)) : "" });
  };
  if (pinned.length) push("pinned", "已固定", "pinned", pinned);
  list.forEach((g, i) => {
    let label = nameOf(g);
    if (counts.get(label) > 1 && g.ws?.path) {
      const parent = ocWrWsBase(String(g.ws.path).replace(/[\\/]+$/, "").replace(/[\\/][^\\/]*$/, ""));
      label = label + " · " + (parent || g.ws.path);
    }
    push("ws:" + g.key, label, "repository", g.items, { current: g.key === curKey, defaultCollapsed: !(g.key === curKey || i === 0) });
  });
  if (archived.length) push("archived", "已归档", "archived", archived, { defaultCollapsed: true });
  return { sorting, current: cur ? { kind: cur.kind, path: cur.path, name: cur.kind === "home" ? "用户目录" : cur.name } : null, groups: out, chats };
}

function ocWrInside(root, target) {
  const rel = ocWrPath.relative(root, target);
  if (rel === "") return true;
  if (ocWrPath.isAbsolute(rel)) return false;
  return rel.split(/[\\/]/)[0] !== "..";
}

function ocWrCleanRel(rel) {
  let value = String(rel ?? "").replace(/\\/g, "/");
  if (value.includes("\0")) throw new OcWrHttpError(400, "路径无效。");
  if (/^[a-zA-Z]:/.test(value) || value.startsWith("//")) throw new OcWrHttpError(400, "只接受工作区内的相对路径。");
  value = value.replace(/^\/+/, "");
  const segments = value.split("/").filter((s) => s && s !== ".");
  for (const s of segments) {
    if (s === "..") throw new OcWrHttpError(403, "路径越出工作区。");
    if (s.includes(":")) throw new OcWrHttpError(400, "路径无效。");
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(s)) throw new OcWrHttpError(400, "路径无效。");
  }
  return segments.join("/");
}

function ocWrDetectEol(text) {
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/\n/g) || []).length - crlf;
  return crlf > lf ? "crlf" : "lf";
}

// ---- web-remote-workbench-20261123：工作台用到的纯 Node 辅助（文件操作 / 搜索 / Git / 终端 / 主题） ----
var ocWrChildProcess = require("node:child_process");
var ocWrOs = require("node:os");
var OC_WR_MAX_TERMINALS = 6;
var OC_WR_TERM_BUFFER = 512 * 1024;
var OC_WR_MAX_SEARCH_RESULTS = 2e3;
var OC_WR_MAX_INDEX_FILES = 5e4;
var OC_WR_SKIP_DIRS = new Set([".git", "node_modules", ".hg", ".svn", "bower_components"]);
var OC_WR_ASSET_TYPES = { ".svg": "image/svg+xml", ".png": "image/png", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf" };

// 简单 glob → 正则：支持 * ** ? {a,b}；不含 / 的模式匹配任一层的名字
function ocWrGlobToRegExp(glob) {
  let g = String(glob || "").trim().replace(/\\/g, "/").replace(/^\.\//, "");
  if (!g) return null;
  const anyLevel = !g.includes("/");
  if (g.endsWith("/")) g += "**";
  let re = "";
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*") {
      if (g[i + 1] === "*") { re += ".*"; i++; if (g[i + 1] === "/") i++; } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else if (c === "{") {
      const end = g.indexOf("}", i);
      if (end < 0) { re += "\\{"; continue; }
      re += "(?:" + g.slice(i + 1, end).split(",").map((s) => s.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]")).join("|") + ")";
      i = end;
    } else re += c.replace(/[.+^$()|[\]\\]/g, "\\$&");
  }
  return new RegExp(anyLevel ? "(^|/)" + re + "(/|$)" : "^" + re + "(/|$)", "i");
}

function ocWrGlobList(text) {
  return String(text || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50).map(ocWrGlobToRegExp).filter(Boolean);
}

// 遍历工作区（不进入符号链接 / junction、默认跳过 .git node_modules 等），回调返回 false 停止
function ocWrWalk(rootReal, visit, opts = {}) {
  const deadline = Date.now() + (opts.timeMs || 15e3);
  const stack = [""];
  let count = 0;
  while (stack.length) {
    const rel = stack.pop();
    let dirents;
    try { dirents = ocWrFs.readdirSync(rel ? ocWrPath.join(rootReal, rel) : rootReal, { withFileTypes: true }); } catch { continue; }
    dirents.sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
    for (const d of dirents) {
      if (d.isSymbolicLink()) continue;
      const childRel = rel ? rel + "/" + d.name : d.name;
      if (d.isDirectory()) {
        if (d.name === ".git" || opts.skipDefault !== false && OC_WR_SKIP_DIRS.has(d.name)) continue;
        if (opts.exclude && opts.exclude.some((r) => r.test(childRel))) continue;
        stack.push(childRel);
      } else if (d.isFile()) {
        if (++count > (opts.maxFiles || OC_WR_MAX_INDEX_FILES) || Date.now() > deadline) return { truncated: true };
        if (visit(childRel) === false) return { truncated: true };
      }
    }
  }
  return { truncated: false };
}

// webui-live-fix r4：异步遍历（快速打开的文件清单）—— 不再同步 readdir 整个目录树（用户主目录要好几秒，期间扩展主机卡住）
async function ocWrWalkAsync(rootReal, visit, opts = {}) {
  const deadline = Date.now() + (opts.timeMs || 15e3);
  const stack = [""];
  let count = 0;
  while (stack.length) {
    const rel = stack.pop();
    let dirents;
    try { dirents = await ocWrFs.promises.readdir(rel ? ocWrPath.join(rootReal, rel) : rootReal, { withFileTypes: true }); } catch { continue; }
    dirents.sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0));
    for (const d of dirents) {
      if (d.isSymbolicLink()) continue;
      const childRel = rel ? rel + "/" + d.name : d.name;
      if (d.isDirectory()) {
        if (d.name === ".git" || opts.skipDefault !== false && OC_WR_SKIP_DIRS.has(d.name)) continue;
        stack.push(childRel);
      } else if (d.isFile()) {
        if (++count > (opts.maxFiles || OC_WR_MAX_INDEX_FILES) || Date.now() > deadline) return { truncated: true };
        visit(childRel);
      }
    }
  }
  return { truncated: false };
}

function ocWrFuzzyScore(query, target) {
  const q = query.toLowerCase(), t = target.toLowerCase();
  const base = t.slice(t.lastIndexOf("/") + 1);
  if (!q) return 1;
  let score = 0, ti = 0, last = -2;
  for (const ch of q) {
    if (ch === " ") continue;
    const idx = t.indexOf(ch, ti);
    if (idx < 0) return 0;
    score += idx === last + 1 ? 6 : 1;
    if (idx === 0 || "/._- ".includes(t[idx - 1])) score += 4;
    last = idx; ti = idx + 1;
  }
  if (base.includes(q)) score += 30 + (base.startsWith(q) ? 20 : 0);
  else if (t.includes(q)) score += 12;
  return score - t.length / 200;
}

function ocWrRun(file, args, opts = {}) {
  return new Promise((resolve) => {
    const child = ocWrChildProcess.execFile(file, args, { cwd: opts.cwd, env: opts.env || process.env, timeout: opts.timeout || 6e4, maxBuffer: opts.maxBuffer || 64 * 1024 * 1024, windowsHide: true, encoding: "buffer" }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : -1) : 0, error: error && typeof error.code !== "number" ? error : void 0, stdout: stdout ? stdout.toString("utf8") : "", stderr: stderr ? stderr.toString("utf8") : "" });
    });
    if (opts.input !== void 0) { try { child.stdin.end(opts.input); } catch {} }
  });
}

// 终端用的 shell：Windows 优先 Git Bash（不用 System32\bash.exe 这个 WSL 启动器），再 pwsh / powershell / cmd
function ocWrDetectShell(env = process.env, platform = process.platform) {
  const exists = (p) => { try { return !!p && ocWrFs.statSync(p).isFile(); } catch { return false; } };
  if (platform === "win32") {
    const pf = [env.ProgramFiles, env["ProgramFiles(x86)"], env.ProgramW6432, env.LOCALAPPDATA && ocWrPath.join(env.LOCALAPPDATA, "Programs")].filter(Boolean);
    const cands = [];
    for (const base of pf) cands.push(ocWrPath.join(base, "Git", "bin", "bash.exe"), ocWrPath.join(base, "Git", "usr", "bin", "bash.exe"));
    const pathDirs = String(env.PATH || env.Path || "").split(";").filter(Boolean);
    for (const d of pathDirs) if (!/\\(system32|sysnative|windowsapps)\\?$/i.test(d)) cands.push(ocWrPath.join(d, "bash.exe"));
    for (const c of cands) if (exists(c)) return { file: c, name: "bash", args: ["--login", "-i"], kind: "bash" };
    for (const d of pathDirs) { const p = ocWrPath.join(d, "pwsh.exe"); if (exists(p)) return { file: p, name: "pwsh", args: ["-NoLogo"], kind: "powershell" }; }
    const sys = env.SystemRoot || env.windir || "C:\\Windows";
    const ps = ocWrPath.join(sys, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    if (exists(ps)) return { file: ps, name: "powershell", args: ["-NoLogo"], kind: "powershell" };
    return { file: env.ComSpec || ocWrPath.join(sys, "System32", "cmd.exe"), name: "cmd", args: [], kind: "cmd" };
  }
  const sh = [env.SHELL, "/bin/bash", "/usr/bin/bash", "/bin/zsh", "/bin/sh"].find(exists) || "/bin/sh";
  return { file: sh, name: ocWrPath.basename(sh), args: ["-i"], kind: /bash|zsh/.test(sh) ? "bash" : "sh" };
}

function ocWrReadJsonc(file) {
  const text = ocWrFs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  let out = "", i = 0, inStr = false;
  while (i < text.length) {
    const c = text[i], n = text[i + 1];
    if (inStr) { out += c; if (c === "\\") { out += n ?? ""; i += 2; continue; } if (c === '"') inStr = false; i++; continue; }
    if (c === '"') { inStr = true; out += c; i++; continue; }
    if (c === "/" && n === "/") { while (i < text.length && text[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { const e = text.indexOf("*/", i + 2); i = e < 0 ? text.length : e + 2; continue; }
    out += c; i++;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

// webui-parity-20261123：从应用自带的 workbench.desktop.main.js（只读）取出真实的颜色注册表、尺寸注册表、codicon 字符表和工作台注入的 AllDe CSS，
// 让网页端用应用自己的 workbench.desktop.main.css 时，CSS 变量和图标与电脑上一致。只解析字面量/简单表达式，不执行任何代码。
function ocWrParseWorkbenchBundle(src) {
  const colors = new Map(), varToColor = new Map(), sizes = new Map(), codicons = new Map(), iconAlias = new Map();
  // ---- tiny expression parser (string/number/null/identifier/member/call/new/object) ----
  function parseExpr(s, i) {
    const ws = () => { for (;;) { while (i < s.length && /\s/.test(s[i])) i++; if (s.startsWith("//", i)) { const e = s.indexOf("\n", i); i = e < 0 ? s.length : e; continue; } if (s.startsWith("/*", i)) { const e = s.indexOf("*/", i + 2); i = e < 0 ? s.length : e + 2; continue; } break; } };
    const primary = () => {
      ws();
      const c = s[i];
      if (c === '"' || c === "'") { const q = c; let j = i + 1, out = ""; while (j < s.length && s[j] !== q) { if (s[j] === "\\") { out += s[j + 1]; j += 2; } else out += s[j++]; } i = j + 1; return { t: "str", v: out }; }
      if (/[0-9.]/.test(c) || (c === "-" && /[0-9.]/.test(s[i + 1]))) { const m = /^-?(?:0x[0-9a-f]+|\d*\.?\d+(?:e[+-]?\d+)?)/i.exec(s.slice(i, i + 40)); if (!m) throw 0; i += m[0].length; return { t: "num", v: Number(m[0]) }; }
      if (c === "{") {
        i++; const props = {};
        for (;;) { ws(); if (s[i] === "}") { i++; break; } const km = /^[A-Za-z_$][\w$]*|^"[^"]*"/.exec(s.slice(i, i + 60)); if (!km) throw 0; i += km[0].length; ws(); if (s[i] !== ":") throw 0; i++; props[km[0].replace(/"/g, "")] = expr(); ws(); if (s[i] === ",") i++; }
        return { t: "obj", props };
      }
      if (c === "(") { i++; const e = expr(); ws(); if (s[i] !== ")") throw 0; i++; return e; }
      const m = /^[A-Za-z_$][\w$]*/.exec(s.slice(i, i + 80)); if (!m) throw 0; i += m[0].length;
      if (m[0] === "null" || m[0] === "undefined") return { t: "null" };
      if (m[0] === "new") { const callee = postfix(primaryName()); return { t: "new", callee: callee.t === "call" ? callee.callee : callee, args: callee.t === "call" ? callee.args : [] }; }
      return { t: "id", v: m[0] };
    };
    const primaryName = () => { ws(); const m = /^[A-Za-z_$][\w$]*/.exec(s.slice(i, i + 80)); if (!m) throw 0; i += m[0].length; return { t: "id", v: m[0] }; };
    const args = () => { const a = []; for (;;) { ws(); if (s[i] === ")") { i++; return a; } a.push(expr()); ws(); if (s[i] === ",") i++; else if (s[i] !== ")") throw 0; } };
    const postfix = (e) => { for (;;) { ws(); if (s[i] === ".") { i++; const n = primaryName(); e = { t: "member", obj: e, prop: n.v }; } else if (s[i] === "(") { i++; e = { t: "call", callee: e, args: args() }; } else return e; } };
    const expr = () => {
      let e = postfix(primary());
      ws();
      if (s[i] === "?" && s[i + 1] === "?") { i += 2; e = { t: "coalesce", a: e, b: expr() }; }
      return e;
    };
    const e = expr();
    return { e, i };
  }
  const reColor = /(?:(?:var|let|const)\s+([\w$]+)\s*=\s*)?\bregisterColor\d*\(\s*(?=["'])/g;
  let m;
  while ((m = reColor.exec(src))) {
    try {
      const a = parseExpr(src, reColor.lastIndex); if (a.e.t !== "str") continue;
      let j = a.i; while (/\s/.test(src[j])) j++; if (src[j] !== ",") continue;
      const b = parseExpr(src, j + 1);
      if (!colors.has(a.e.v)) colors.set(a.e.v, b.e);
      if (m[1]) varToColor.set(m[1], a.e.v);
      reColor.lastIndex = b.i;
    } catch {}
  }
  const reSize = /\bregisterSize\d*\(\s*"([^"]+)"\s*,\s*sizeForAllThemes\d*\(\s*(-?[\d.]+)\s*,\s*"([a-z%]*)"\s*\)/g;
  while ((m = reSize.exec(src))) if (!sizes.has(m[1])) sizes.set(m[1], m[2] + m[3]);
  // codiconsLibrary：add: register("add", 6e4) / treeItemExpanded: register("tree-item-expanded", "chevron-down")
  const reIcon = /\b([\w$]+):\s*register\d*\("([a-z0-9-]+)",\s*(?:(0x[0-9a-f]+|\d+(?:\.\d+)?(?:e\d+)?)|"([a-z0-9-]+)")\)/gi;
  const codiconByKey = new Map(), derived = [];
  while ((m = reIcon.exec(src))) {
    if (!codiconByKey.has(m[1])) codiconByKey.set(m[1], m[2]);
    if (m[3] !== void 0) { if (!codicons.has(m[2])) codicons.set(m[2], Number(m[3])); } else derived.push([m[2], m[4]]);
  }
  for (let pass = 0; pass < 3; pass++) for (const [n, ref] of derived) if (!codicons.has(n) && codicons.has(ref)) codicons.set(n, codicons.get(ref));
  const reAlias = /\bregisterIcon\d*\(\s*"([a-z0-9-]+)",\s*Codicon\d*\.([\w$]+)/g;
  while ((m = reAlias.exec(src))) { const base = codiconByKey.get(m[2]); if (base && !iconAlias.has(m[1])) iconAlias.set(m[1], base); }
  // 工作台运行时注入的 AllDe CSS（style.textContent = "..." / += "..."，只取不含 ${} 的字面量）
  const injected = [], seen = new Set();
  const reCss = /\.textContent\s*\+?=\s*("(?:[^"\\\n]|\\.)*"|`(?:[^`\\$]|\\[\s\S]|\$(?!\{))*`)/g;
  while ((m = reCss.exec(src))) {
    let t;
    try { t = m[1][0] === '"' ? JSON.parse(m[1].replace(/\\x([0-9a-fA-F]{2})/g, "\\u00$1").replace(/\\'/g, "'")) : m[1].slice(1, -1).replace(/\\`/g, "`").replace(/\\\\/g, "\\"); } catch { continue; }
    if (!/[{]/.test(t) || !/(monaco-workbench|\.oc-|allde|interactive-|chat-)/.test(t) || /<\/?style/i.test(t) || seen.has(t)) continue;
    seen.add(t); injected.push(t);
  }
  return { colors, varToColor, sizes, codicons, iconAlias, injected };
}
// ---- Color math (same formulas as vs/base/common/color) ----
function ocWrColor(r, g, b, a) { return { r: Math.max(0, Math.min(255, Math.round(r))), g: Math.max(0, Math.min(255, Math.round(g))), b: Math.max(0, Math.min(255, Math.round(b))), a: Math.max(0, Math.min(1, +(+a).toFixed(3))) }; }
function ocWrHex(s) {
  if (typeof s !== "string") return void 0;
  s = s.trim();
  let m = /^#([0-9a-f]{3,4})$/i.exec(s);
  if (m) { const h = m[1].split("").map((x) => parseInt(x + x, 16)); return ocWrColor(h[0], h[1], h[2], h.length > 3 ? h[3] / 255 : 1); }
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (m) return ocWrColor(parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), m[2] ? parseInt(m[2], 16) / 255 : 1);
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s);
  if (m) return ocWrColor(+m[1], +m[2], +m[3], m[4] === void 0 ? 1 : +m[4]);
  return void 0;
}
function ocWrHsl(c) {
  const r = c.r / 255, g = c.g / 255, b = c.b / 255, max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0; const l = (min + max) / 2, chroma = max - min;
  if (chroma > 0) { s = Math.min(l <= 0.5 ? chroma / (2 * l) : chroma / (2 - 2 * l), 1); if (max === r) h = (g - b) / chroma + (g < b ? 6 : 0); else if (max === g) h = (b - r) / chroma + 2; else h = (r - g) / chroma + 4; h *= 60; h = Math.round(h); }
  return { h, s, l, a: c.a };
}
function ocWrFromHsl(h, s, l, a) {
  const hue2rgb = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
  h = h / 360; let r, g, b;
  if (s === 0) r = g = b = l; else { const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; r = hue2rgb(p, q, h + 1 / 3); g = hue2rgb(p, q, h); b = hue2rgb(p, q, h - 1 / 3); }
  return ocWrColor(r * 255, g * 255, b * 255, a);
}
const ocWrLighten = (c, f) => { const x = ocWrHsl(c); return ocWrFromHsl(x.h, x.s, x.l + x.l * f, x.a); };
const ocWrDarken = (c, f) => { const x = ocWrHsl(c); return ocWrFromHsl(x.h, x.s, x.l - x.l * f, x.a); };
const ocWrLum = (c) => { const ch = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return +(0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b)).toFixed(4); };
function ocWrColorCss(c) {
  const h = (n) => n.toString(16).padStart(2, "0");
  return "#" + h(c.r) + h(c.g) + h(c.b) + (c.a >= 1 ? "" : h(Math.round(c.a * 255)));
}
const OC_WR_NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], red: [255, 0, 0, 1], blue: [0, 0, 255, 1], green: [0, 255, 0, 1], cyan: [0, 255, 255, 1], lightgrey: [211, 211, 211, 1], transparent: [0, 0, 0, 0] };
// kind: "dark" | "light" | "hcDark" | "hcLight"；themeColors：主题 JSON + colorCustomizations
function ocWrResolveColors(parsed, kind, themeColors) {
  const memo = new Map(), busy = new Set();
  const own = (id) => { const v = themeColors && Object.prototype.hasOwnProperty.call(themeColors, id) ? themeColors[id] : void 0; return typeof v === "string" && v ? ocWrHex(v) : void 0; };
  const resolve = (id) => {
    if (memo.has(id)) return memo.get(id);
    const t = own(id);
    if (t) { memo.set(id, t); return t; }
    if (busy.has(id) || !parsed.colors.has(id)) return void 0;
    busy.add(id);
    let v;
    try { v = ev(parsed.colors.get(id)); } catch { v = void 0; }
    busy.delete(id); memo.set(id, v);
    return v;
  };
  const num = (e) => (e && e.t === "num" ? e.v : void 0);
  const ev = (e) => {
    if (!e) return void 0;
    switch (e.t) {
      case "null": return void 0;
      case "str": return e.v.startsWith("#") || /^rgba?\(/.test(e.v) ? ocWrHex(e.v) : resolve(e.v);
      case "id": { const cid = parsed.varToColor.get(e.v); return cid ? resolve(cid) : void 0; }
      case "obj": return ev(e.props[kind] !== void 0 ? e.props[kind] : kind === "hcLight" ? e.props.light : kind === "hcDark" ? e.props.dark : void 0);
      case "coalesce": return ev(e.a) || ev(e.b);
      case "member": {
        if (e.obj.t === "id" && /^Color\d*$/.test(e.obj.v) && OC_WR_NAMED[e.prop]) { const n = OC_WR_NAMED[e.prop]; return ocWrColor(n[0], n[1], n[2], n[3]); }
        return void 0;
      }
      case "new": {
        if (e.callee.t === "id" && /^Color\d*$/.test(e.callee.v) && e.args[0] && e.args[0].t === "new" && e.args[0].callee.t === "id") {
          const a = e.args[0].args.map(num);
          if (/^RGBA\d*$/.test(e.args[0].callee.v)) return ocWrColor(a[0] || 0, a[1] || 0, a[2] || 0, a[3] === void 0 ? 1 : a[3]);
          if (/^HSLA\d*$/.test(e.args[0].callee.v)) return ocWrFromHsl(a[0] || 0, a[1] || 0, a[2] || 0, a[3] === void 0 ? 1 : a[3]);
        }
        return void 0;
      }
      case "call": {
        const a = e.args;
        if (e.callee.t === "member") {
          const o = e.callee.obj, p = e.callee.prop;
          if (o.t === "id" && /^Color\d*$/.test(o.v) && p === "fromHex" && a[0] && a[0].t === "str") return ocWrHex(a[0].v);
          const base = ev(o); if (!base) return void 0;
          if (p === "transparent") return ocWrColor(base.r, base.g, base.b, base.a * (num(a[0]) ?? 1));
          if (p === "lighten") return ocWrLighten(base, num(a[0]) || 0);
          if (p === "darken") return ocWrDarken(base, num(a[0]) || 0);
          if (p === "makeOpaque") { const bg = ev(a[0]); return bg ? opaque(base, bg) : base; }
          return void 0;
        }
        const fn = e.callee.t === "id" ? e.callee.v.replace(/\d+$/, "") : "";
        if (fn === "transparent") { const c = ev(a[0]); return c ? ocWrColor(c.r, c.g, c.b, c.a * (num(a[1]) ?? 1)) : void 0; }
        if (fn === "lighten") { const c = ev(a[0]); return c ? ocWrLighten(c, num(a[1]) || 0) : void 0; }
        if (fn === "darken") { const c = ev(a[0]); return c ? ocWrDarken(c, num(a[1]) || 0) : void 0; }
        if (fn === "oneOf") { for (const x of a) { const c = ev(x); if (c) return c; } return void 0; }
        if (fn === "ifDefinedThenElse") return ev(a[0]) ? ev(a[1]) : ev(a[2]);
        if (fn === "opaque") { const c = ev(a[0]), bg = ev(a[1]); return c && bg ? opaque(c, bg) : c; }
        if (fn === "lessProminent") {
          const from = ev(a[0]); if (!from) return void 0;
          const bg = ev(a[1]), factor = num(a[2]) ?? 0.5, tr = num(a[3]) ?? 1;
          if (!bg) return ocWrColor(from.r, from.g, from.b, from.a * factor * tr);
          const l1 = ocWrLum(from), l2 = ocWrLum(bg);
          const c = l1 < l2 ? ocWrLighten(from, factor * (l2 - l1) / l2) : l1 === 0 ? from : ocWrDarken(from, factor * (l1 - l2) / l1);
          return ocWrColor(c.r, c.g, c.b, c.a * tr);
        }
        return void 0;
      }
    }
    return void 0;
  };
  const opaque = (c, bg) => (c.a >= 1 || bg.a !== 1 ? c : ocWrColor(bg.r - c.a * (bg.r - c.r), bg.g - c.a * (bg.g - c.g), bg.b - c.a * (bg.b - c.b), 1));
  const vars = {};
  for (const id of parsed.colors.keys()) { const c = resolve(id); if (c) vars["--vscode-" + id.replace(/[^a-z0-9\-_]/gi, "-")] = ocWrColorCss(c); }
  for (const [id, v] of Object.entries(themeColors || {})) { const c = typeof v === "string" ? ocWrHex(v) : void 0; const k = "--vscode-" + id.replace(/[^a-z0-9\-_]/gi, "-"); if (c && !vars[k]) vars[k] = ocWrColorCss(c); }
  for (const [id, v] of parsed.sizes) vars["--vscode-" + id.replace(/[^a-z0-9\-_]/gi, "-")] = v;
  return vars;
}
function ocWrRuntimeCss(parsed) {
  const out = ["/* AllDe 网页端：codicon 字符表与工作台注入样式，取自应用自带 workbench.desktop.main.js（只读） */"];
  const rule = (name, cp) => `.codicon-${name}:before { content: "\\${cp.toString(16)}"; }`;
  for (const [n, cp] of parsed.codicons) out.push(rule(n, cp));
  for (const [alias, base] of parsed.iconAlias) { const cp = parsed.codicons.get(base); if (cp !== void 0 && !parsed.codicons.has(alias)) out.push(rule(alias, cp)); }
  out.push(...parsed.injected);
  return out.join("\n");
}
function ocCreateWebRemoteCore(deps) {
  const sessions = new Map();
  // Only this login can use its viewer's temporary chat. The workbench handle
  // never crosses the HTTP boundary; no main-chat key or URI is accepted.
  const viewerChats = new Map();
  function releaseViewer(id) {
    const item = viewerChats.get(id);
    if (!item) return;
    viewerChats.delete(id);
    clearInterval(item.timer);
    void deps.desktop.temporary({ action: "release", handle: item.handle }).catch(() => {});
  }
  function viewerAllowed(s) {
    return ["desktop.view", "desktop.control", "chat.view", "chat.send"].every(p => ocWrHasPerm(deps, s, p));
  }
  async function viewerChat(request, response, session) {
    checkCsrf(request);
    if (!viewerAllowed(session)) throw new OcWrHttpError(403, '没有电脑对话权限。');
    const body = await readBody(request, 20 * 1024 * 1024);
    const action = body?.action;
    if (!deps.desktop?.temporary) throw new OcWrHttpError(503, "对话暂不可用。");
    const current = sessionOf(request);
    if (!current || current.sid !== session.sid || !viewerAllowed(current)) throw new OcWrHttpError(403, "需要查看、控制电脑和对话收发权限。");
    if (action === "open") {
      if (viewerChats.size >= 24 || [...viewerChats.values()].filter(item => item.sid === session.sid).length >= 4) throw new OcWrHttpError(429, "请先关闭其他电脑页面。");
      const { handle } = await deps.desktop.temporary({ action });
      const id = ocWrCrypto.randomBytes(24).toString("base64url");
      const item = { sid: session.sid, handle, last: now() };
      viewerChats.set(id, item);
      const sweep = () => {
        const s = sessions.get(item.sid), t = now();
        if (!s || t - item.last > 25 * 60 * 1000 || t - s.last > OC_WR_IDLE_MS || t - s.created > OC_WR_ABSOLUTE_MS || sessBad(s, s.tunnel || "") || !viewerAllowed(s)) releaseViewer(id);
      };
      item.timer = setInterval(sweep, 5000);
      item.timer.unref?.();
      sweep();
      if (response.destroyed || !viewerChats.has(id)) { releaseViewer(id); return sendJson(response, 403, { error: "对话已关闭。" }); }
      return sendJson(response, 200, { handle: id });
    }
    const item = viewerChats.get(body.handle);
    if (!item || item.sid !== session.sid) throw new OcWrHttpError(404, "对话已结束，请新建对话。");
    if (action === "release") { releaseViewer(body.handle); return sendJson(response, 200, { ok: true }); }
    const allowedActions = ["read", "send", "stop", "answer", "models", "state", "modelConfig", "setting", "prompts", "promptResolve", "controlApprove", "voiceMode", "voiceHold", "asrStatus", "asr", "tts", "voiceWarm", "dictation", "subagents", "subagentOpen", "openSession", "manageProviders"];
    if (!allowedActions.includes(action)) throw new OcWrHttpError(400, "未知对话操作。");
    const args = { action, handle: item.handle };
    if (action === "models" || action === "modelConfig" || action === "subagents" || action === "subagentOpen" || action === "send" && body.modelId) requireModelSelection(current);
    if (action === "manageProviders" && !canManageProviders(current)) throw new OcWrHttpError(403, "没有模型提供商管理权限。");
    if (["voiceMode", "voiceHold", "asrStatus", "asr", "tts", "voiceWarm", "dictation"].includes(action)) {
      if (!ocWrHasPerm(deps, current, "voice")) throw new OcWrHttpError(403, "没有语音权限。");
    }
    if (action === "state") {
      if (typeof body.model === "string") args.model = body.model.slice(0, 400);
    }
    if (action === "modelConfig") {
      args.model = typeof body.model === "string" ? body.model.slice(0, 400) : "";
      if (body.set && typeof body.set === "object" && body.set.key) {
        args.set = { key: String(body.set.key).slice(0, 200), value: body.set.value };
        args.persistDefault = body.persistDefault === true;
      }
    }
    if (action === "setting") {
      const sb = body.body && typeof body.body === "object" ? body.body : body;
      const what = String(sb.what || "");
      if (["modelConfig", "effort", "subagents", "subagentModelConfig", "openManageSubagents"].includes(what)) requireModelSelection(current);
      if (what === "permMenu" && sb.id && !ocWrHasPerm(deps, current, "chat.approve")) throw new OcWrHttpError(403, "没有权限设置修改权限。");
      args.body = sb;
    }
    if (action === "send") {
      args.text = typeof body.text === "string" ? body.text : "";
      args.modelId = typeof body.modelId === "string" ? body.modelId : "";
      args.interrupt = body.interrupt === true;
      args.steer = body.steer === true;
      args.voiceTurn = body.voiceTurn === true;
      args.hotFrame = body.hotFrame === true;
      if (body.config !== undefined) {
        if (!args.modelId || !body.config || typeof body.config !== "object" || Array.isArray(body.config)) throw new OcWrHttpError(400, "请选择模型后再设置选项。");
        const options = Object.entries(body.config);
        if (options.length > 40 || options.some(([key, value]) => key.length > 128 || !["string", "boolean", "number"].includes(typeof value) || String(value).length > 256)) throw new OcWrHttpError(400, "无效的模型选项。");
        args.config = Object.fromEntries(options);
      }
      const pictures = body.images ?? (body.image !== undefined ? [body.image] : []);
      if (!Array.isArray(pictures) || pictures.length > 8 || pictures.some(data => typeof data !== 'string' || !/^data:image\/(?:png|jpeg|webp|gif);base64,/.test(data)) || pictures.reduce((n,data) => n + data.length, 0) > 16777260) throw new OcWrHttpError(400, '最多附加 8 张图片，合计不超过 12 MB。');
      if (pictures.length) args.images = pictures;
    }
    if (action === "answer") {
      if (!ocWrHasPerm(deps, current, "chat.approve")) throw new OcWrHttpError(403, "没有审批权限。");
      Object.assign(args, { id: body.id, allow: body.allow === true, option: body.option, answers: body.answers });
    }
    if (action === "promptResolve" || action === "controlApprove") {
      if (!ocWrHasPerm(deps, current, "chat.approve")) throw new OcWrHttpError(403, "没有审批权限。");
      args.body = body.body && typeof body.body === "object" ? body.body : body;
    }
    if (action === "voiceMode") args.enabled = body.enabled === true;
    if (action === "voiceHold") { args.hold = body.hold !== false; args.maxMs = Number(body.maxMs) || 8000; }
    if (action === "asr") {
      args.audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64 : "";
      args.mimeType = typeof body.mimeType === "string" ? body.mimeType.slice(0, 80) : "audio/wav";
      args.lang = typeof body.lang === "string" ? body.lang.slice(0, 12) : "zh";
    }
    if (action === "tts") {
      args.text = typeof body.text === "string" ? body.text.slice(0, 1200) : "";
      args.voice = typeof body.voice === "string" ? body.voice.slice(0, 80) : "";
      args.rate = typeof body.rate === "string" ? body.rate.slice(0, 16) : "";
    }
    if (action === "dictation" && body.set && typeof body.set === "object") {
      args.set = { key: String(body.set.key || "").slice(0, 40), value: String(body.set.value ?? "").slice(0, 200) };
    }
    if (action === "subagentOpen") args.id = typeof body.id === "string" ? body.id.slice(0, 200) : "";
    if (action === "openSession") args.target = body.target;
    item.last = now();
    const result = await deps.desktop.temporary(args);
    const fresh = sessionOf(request);
    if (fresh?.sid !== item.sid || !viewerAllowed(fresh) || !viewerChats.has(body.handle)) throw new OcWrHttpError(403, "对话权限已变更。");
    if (action === "models") requireModelSelection(fresh);
    if (action === "state") {
      if (!ocWrHasPerm(deps, fresh, "chat.mode")) result.models = [];
      if (!ocWrHasPerm(deps, fresh, "chat.approve")) {
        result.permMenu = [];
        result.desktopPrompts = [];
        result.controlPrompts = [];
      }
    }
    if ((action === "read" || action === "prompts") && !ocWrHasPerm(deps, fresh, "chat.approve")) {
      if (action === "read") {
        result.awaitingApproval = !!result.approvals?.length;
        result.approvals = [];
        result.desktopPrompts = [];
        result.controlPrompts = [];
      } else {
        result.prompts = [];
        result.controlPrompts = [];
      }
    }
    return sendJson(response, 200, result);
  }
  // webui-live-fix r3：网页端列表里来自电脑上统一对话索引的会话（key → resource），用于只在本地会话文件里的对话
  const deskSessions = new Map();
  // 电脑上聊天列表里的对话视为可继续（own），只在本地会话文件里的对话只读
  function normChat(record, ownWorkspaceId) {
    const view = ocWrNormalizeChat(record, ownWorkspaceId);
    if (record?.readOnly === true) { view.own = false; view.readOnly = true; return view; }
    if (!view.own && typeof record?.sessionResource === "string" && [...deskSessions.values()].some((d) => d.resource === record.sessionResource)) view.own = true;
    return view;
  }
  // webui-live-fix r5：对话换了标识（共享记录被替换：换工作区、另起「· 恢复」会话）时找新的标识，网页端跟过去而不是退出
  async function replacementOf(key, record) {
    const snap = await deps.chat.list().catch(() => void 0);
    const res = record?.sessionResource;
    if (!snap || typeof res !== "string") return void 0;
    const cands = (snap.chats || []).filter((c) => c && !c.deleted && c.key !== key && c.sessionResource === res);
    const own = cands.filter((c) => c.workspace?.id === snap.workspaceId);
    return own.length === 1 ? own[0].key : cands.length === 1 ? cands[0].key : undefined;
  }
  // New/continued sessions are mapped from the exact resource returned by send, never from titles or clocks.
  const listCacheBust = () => { try { deps.chat.bust?.(); } catch {} };
  async function readChatRecord(key) {
    let record;
    try { record = await deps.chat.read(key); } catch (e) { if (!deskSessions.has(key)) throw e; }
    if (record && !record.deleted) return record;
    const d = deskSessions.get(key);
    if (!d || !deps.chat.readLocal) return record;
    const local = await deps.chat.readLocal(d.sessionId).catch(() => void 0);
    if (!local) return record;
    const own = (await deps.chat.list().catch(() => void 0))?.workspaceId;
    return { key, title: local.customTitle || d.title, revision: local.mtime || 0, updatedAt: local.mtime || 0, active: false, deleted: false, sessionResource: d.resource, workspace: { id: "~desk-local", name: d.workspace || "" }, lastMessageAt: d.lastMessageAt, data: local.data, readOnly: true, _own: own };
  }
  // webui-live-fix r6：电脑上聊天输入框的「思考强度」、对话的检查点（还原 / 恢复）、多模型分支（027 allde.chat.webChatControl）
  async function sessionTarget(key, writable = true) {
    if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key)) throw new OcWrHttpError(400, "请指定目标对话。");
    const [record, snap] = await Promise.all([deps.chat.read(key), deps.chat.list()]);
    if (!record || record.deleted || record.key !== key || typeof record.sessionResource !== "string" || !record.sessionResource) throw new OcWrHttpError(409, "目标对话未同步或已改变。");
    const listed = (snap?.chats || []).find((c) => c.key === key);
    if (listed?.deleted || (listed?.sessionResource && listed.sessionResource !== record.sessionResource)) throw new OcWrHttpError(409, "对话标识已改变，请刷新。");
    const view = normChat(record, snap?.workspaceId);
    if (writable && (record.readOnly || !snap?.workspaceId || !view.own)) throw new OcWrHttpError(409, "这个对话为只读。");
    return { resource: record.sessionResource, record, listed, view };
  }
  let ctlCache = { at: 0, p: null };
  const ctlBust = () => { ctlCache = { at: 0, p: null }; };
  // webui-full r2：电脑上的对话列表要等 state.vscdb 落盘（约 60 秒）才反映归档 / 置顶 / 重命名 / 删除；
  // 网页端刚做的操作先叠加到列表上，落盘后（或 3 分钟后）以电脑上的为准
  const sessionOverrides = new Map();
  function applySessionOverrides(desk) {
    const t = now();
    for (const [res, o] of sessionOverrides) {
      if (t - o.at > 180e3) { sessionOverrides.delete(res); continue; }
      const sid = ocWrSessionIdOf(res);
      const entries = (desk.index && desk.index.entries) || {};
      const ek = Object.keys(entries).find((k) => entries[k] && entries[k].sessionId === sid);
      if (o.deleted) { if (ek) delete entries[ek]; else sessionOverrides.delete(res); continue; }
      if (!Array.isArray(desk.states)) desk.states = [];
      let st = desk.states.find((x) => x && x.resource === res);
      if (!st) { st = { resource: res }; desk.states.push(st); }
      if (o.archived !== void 0) st.archived = o.archived;
      if (o.pinned !== void 0) st.pinned = o.pinned;
      if (o.title !== void 0 && ek) entries[ek] = { ...entries[ek], title: o.title };
    }
  }
  const ctlState = (resource) => {
    const t = now();
    if (ctlCache.p && ctlCache.resource === resource && t - ctlCache.at < 1200) return ctlCache.p;
    const p = deps.chat.control({ action: "state", sessionResource: resource });
    ctlCache = { at: t, p, resource };
    p.catch(() => { if (ctlCache.p === p) ctlBust(); });
    return p;
  };
  const ctlClip = (v, n) => typeof v === "string" ? v.slice(0, n) : typeof v === "number" || typeof v === "boolean" ? v : null;
  const ctlEffort = (e) => e && typeof e === "object" && typeof e.model === "string" ? {
    model: e.model.slice(0, 300), modelName: String(e.modelName || "").slice(0, 200), key: String(e.key || "").slice(0, 100), title: String(e.title || "").slice(0, 100),
    value: ctlClip(e.value, 100), defaultValue: ctlClip(e.defaultValue, 100),
    options: (Array.isArray(e.options) ? e.options : []).slice(0, 20).map((o) => ({ value: ctlClip(o?.value, 100), label: String(o?.label ?? "").slice(0, 100), description: String(o?.description || "").slice(0, 300) }))
  } : null;
  const ctlCfgSection = (s) => s && typeof s === "object" && typeof s.key === "string" ? {
    key: s.key.slice(0, 100),
    title: String(s.title || "").slice(0, 100),
    value: ctlClip(s.value, 100),
    defaultValue: ctlClip(s.defaultValue, 100),
    options: (Array.isArray(s.options) ? s.options : []).slice(0, 24).map((o) => ({ value: ctlClip(o?.value, 100), label: String(o?.label ?? "").slice(0, 100), description: String(o?.description || "").slice(0, 300) }))
  } : null;
  const ctlModelConfig = (mc) => {
    if (!mc || typeof mc !== "object" || typeof mc.model !== "string") return null;
    const secs = Array.isArray(mc.sections) ? mc.sections : null;
    const rawEffort = mc.effort || secs?.find((s) => s && s.group === "navigation") || null;
    const rawSpeed = mc.speed || secs?.find((s) => s && s.group === "speed") || null;
    const rawTokens = mc.tokens || secs?.find((s) => s && s.group === "tokens") || null;
    const rawToggles = Array.isArray(mc.toggles)
      ? mc.toggles
      : (secs ? secs.filter((s) => s && s.group === "ocToggle").flatMap((s) => Array.isArray(s.toggles) ? s.toggles : []) : []);
    const rawParams = Array.isArray(mc.params)
      ? mc.params
      : (secs ? secs.filter((s) => s && s.group === "ocParam") : []);
    return {
      model: mc.model.slice(0, 300),
      modelName: String(mc.modelName || "").slice(0, 200),
      effort: ctlCfgSection(rawEffort),
      speed: ctlCfgSection(rawSpeed),
      tokens: ctlCfgSection(rawTokens),
      toggles: rawToggles.slice(0, 24).map((t) => ({
        key: String(t?.key || "").slice(0, 100),
        title: String(t?.title || "").slice(0, 100),
        description: String(t?.description || "").slice(0, 300),
        on: typeof t?.on === "boolean" ? t.on : t?.value === "on",
        defaultOn: typeof t?.defaultOn === "boolean" ? t.defaultOn : t?.defaultValue === "on"
      })),
      params: rawParams.slice(0, 32).map((p) => ({
        key: String(p?.key || "").slice(0, 100),
        title: String(p?.rawTitle || p?.title || "").slice(0, 100),
        description: String(p?.description || "").slice(0, 300),
        control: String(p?.control || "text").slice(0, 30),
        required: !!p?.required,
        value: ctlClip(p?.value, 4000),
        defaultValue: ctlClip(p?.defaultValue, 4000),
        shown: String(p?.shown || "").slice(0, 120),
        unit: String(p?.unit || "").slice(0, 30),
        min: typeof p?.min === "number" ? p.min : void 0,
        max: typeof p?.max === "number" ? p.max : void 0,
        step: typeof p?.step === "number" ? p.step : void 0,
        options: (Array.isArray(p?.options) ? p.options : []).slice(0, 24).map((o) => ({ value: ctlClip(o?.value, 200), label: String(o?.label ?? "").slice(0, 100), description: String(o?.description || "").slice(0, 300) }))
      }))
    };
  };
  const ctlError = (e) => {
    const m = e instanceof Error ? e.message : String(e);
    if (/command .*allde\.chat\.webChatControl.* not found/i.test(m)) return new OcWrHttpError(503, "电脑上的 AllDe 还是旧版本：重载窗口（或重启 AllDe）后才能用。");
    return new OcWrHttpError(409, m.slice(0, 500) || "电脑上执行失败。");
  };
  async function controlView(key) {
    if (!deps.chat?.control) return { supported: false };
    if (!key) return { supported: false };
    let st, resource;
    try { ({ resource } = await sessionTarget(key)); st = await ctlState(resource); }
    catch (e) { return { supported: false, reason: ctlError(e).message }; }
    if (!st?.supported) return { supported: false };
    const s = resource ? (Array.isArray(st.sessions) ? st.sessions : []).find((x) => x && x.sessionResource === resource) : void 0;
    const br = st.branch && typeof st.branch === "object" ? st.branch : null;
    const focused = !!(br && resource && br.sessionResource === resource);
    return {
      supported: true,
      checkpoints: st.checkpoints !== false,
      loaded: !!s,
      checkpoint: String(s?.checkpoint || ""),
      canRedo: !!s?.canRedo,
      editing: !!s?.editing,
      branch: br ? { enabled: br.enabled !== false, models: Number(br.models) || 0, focused, eligible: focused ? !!br.eligible : null } : null,
      effort: ctlEffort(st.effort),
      modelConfig: ctlModelConfig(st.modelConfig)
    };
  }
  const failures = new Map();
  let globalFailures = [];
  const streams = new Set();
  // webui-smooth-20261124: the hub calls this right after a chat is published in this extension host; streams re-read at once (polling stays as the fallback for other windows)
  const kickStreams = (key) => { for (const h of streams) { if (!key || h.key === key) { try { h.kick?.(); } catch {} } } };
  globalThis.__ocWebRemoteChatPublished = kickStreams;
  const log = (m) => { try { deps.log?.(`[web-remote] ${m}`); } catch {} try { output(`[${new Date(now()).toLocaleTimeString()}] ${m}`); } catch {} };
  const now = () => (deps.now ? deps.now() : Date.now());
  // 网页发起的消息（用于判断某个回合的确认归谁处理）
  const webSends = [];
  const webRequestIds = new Set();
  const resourceKeys = new Map();
  const normText = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 2e3);
  function noteWebSend(text, key) {
    if (!key) return;
    webSends.push({ text: normText(text), at: now(), key });
    while (webSends.length > 50) webSends.shift();
  }
  function originOf(item, key) {
    if (!key || !item.sessionResource) return "pc";
    const id = JSON.stringify([item.sessionResource, item.requestId]);
    if (item.requestId && webRequestIds.has(id)) return "web";
    const text = normText(item.requestText);
    const at = typeof item.requestTime === "number" ? item.requestTime : 0;
    if (text && webSends.some((s) => s.key === key && s.text === text && (!at || at >= s.at - 15e3 && at <= s.at + 15 * 60 * 1e3))) {
      if (item.requestId) {
        webRequestIds.add(id);
        if (webRequestIds.size > 500) webRequestIds.delete(webRequestIds.values().next().value);
      }
      return "web";
    }
    return "pc";
  }
  async function keyOfResource(resource) {
    if (resourceKeys.has(resource)) return resourceKeys.get(resource);
    let key;
    try { key = await deps.approvals.keyOf(resource); } catch {}
    key = typeof key === "string" && /^[a-f0-9]{64}$/.test(key) ? key : "";
    if (key) {
      resourceKeys.set(resource, key);
      if (resourceKeys.size > 500) resourceKeys.delete(resourceKeys.keys().next().value);
    }
    return key;
  }
  async function approvalsView(key) {
    if (!deps.approvals) return { supported: false, items: [] };
    let raw;
    try { raw = await deps.approvals.list(); } catch (e) {
      return { supported: false, items: [], error: e instanceof Error ? e.message : String(e) };
    }
    const selectedResource = key ? (await sessionTarget(key, false).catch(() => null))?.resource : "";
    const items = [];
    for (const it of Array.isArray(raw?.items) ? raw.items : []) {
      if (!it || typeof it.sessionResource !== "string" || typeof it.id !== "string") continue;
      const k = key && it.sessionResource === selectedResource ? key : key ? "" : await keyOfResource(it.sessionResource);
      if (key && k !== key) continue;
      const origin = originOf(it, k);
      items.push({
        id: it.id,
        key: k,
        sessionResource: it.sessionResource,
        requestId: String(it.requestId || ""),
        kind: it.kind === "post" || it.kind === "elicitation" || it.kind === "question" ? it.kind : "tool",
        tool: String(it.toolId || ""),
        title: ocWrClip(it.title, 400),
        message: ocWrClip(it.message, 4e3),
        detail: ocWrClip(it.detail, 6e3),
        origin,
        customOptions: it.customOptions === true,
        options: Array.isArray(it.options) ? it.options.slice(0, 30).map((o) => ({ id: ocWrClip(String(o.id ?? ""), 200), label: ocWrClip(String(o.label ?? ""), 200), kind: o.kind === "deny" ? "deny" : "approve" })) : [],
        // webui-full r1：电脑上发起的对话里的确认，网页端也能直接处理
        ...(Array.isArray(it.questions) ? { questions: it.questions } : {}),
        actionable: true
      });
    }
    return { supported: raw?.supported !== false, items };
  }
  const approvalsSig = (v) => JSON.stringify([v.supported, v.items.map((i) => [i.id, i.origin, i.kind])]);

  /** hark-web-per-tunnel-20261128: 只让某一条隧道的网页登录失效，其他隧道不受影响 */
  function invalidateTunnelSessions(tunnel) {
    for (const [sid, s] of sessions) if ((s.tunnel || "") === tunnel) sessions.delete(sid);
    for (const [id, item] of viewerChats) if (!sessions.has(item.sid)) releaseViewer(id);
    for (const s of [...streams]) { if (s && s.ocTunnel === tunnel) { try { s.end(); } catch {} streams.delete(s); } }
    for (const t of [...terminals.values()]) if ((t.tunnel || "") === tunnel) { killTerminal(t); terminals.delete(t.id); for (const l of t.listeners) { try { l("exit", t.seq, t.exitCode ?? null); } catch {} } }
  }
  function invalidateSessions() {
    for (const id of viewerChats.keys()) releaseViewer(id);
    sessions.clear();
    killAllTerminals();
    for (const s of streams) { try { s.end(); } catch {} }
    streams.clear();
  }

  // hark-webacl
  /* hark-web-tunnel-fix-20261129: 会话按它自己的隧道核对密码版本和访问账号；via 是请求/流所在的隧道（流在创建时记下），
     定时器里没有请求上下文，不能再拿“当前模式”去比，否则非当前模式那条隧道的聊天会被踢回登录页。 */
  function sessBad(s, via) {
    if (s.local) return false;
    const own = s.tunnel || "";
    if (deps.tunnel && own !== (via !== void 0 ? via : deps.tunnel())) return true;
    if (own && deps.tunnelEnabled && deps.tunnelEnabled(own) === false) return true;
    const check = () => s.pwVersion !== deps.passwordVersion() || (!!s.acct && !(deps.access && deps.access.valid(s.acct, s.apv)));
    return own && deps.inTunnel ? deps.inTunnel(own, check) : check();
  }
  function sessionOf(request) {
    const sid = ocWrParseCookies(request.headers.cookie)[OC_WR_COOKIE];
    if (!sid || !/^[A-Za-z0-9_-]{30,80}$/.test(sid)) return void 0;
    const s = sessions.get(sid);
    if (!s) return void 0;
    // Browser cookies do not distinguish TCP ports. A login from another
    // Bridge entry must never grant access to the resident desktop, or vice versa.
    if ((s.tunnel === 'resident') !== isResidentRequest(request)) return void 0;
    if (s.local && !ocWrIsDirectLocal(request)) return void 0;
    const t = now();
    if (sessBad(s) || t - s.last > OC_WR_IDLE_MS || t - s.created > OC_WR_ABSOLUTE_MS) {
      sessions.delete(sid);
      return void 0;
    }
    s.last = t;
    return { sid, ...s };
  }

  function prune(list) {
    const t = now();
    return list.filter((x) => t - x < OC_WR_FAIL_WINDOW_MS);
  }

  /* hark-web-tunnel-fix-20261129: 登录失败计数按隧道分开——一条隧道被试密码，不锁其它隧道 */
  const failKey = (ip) => (deps.tunnel ? deps.tunnel() : "") + "|" + ip;
  const globalFailuresBy = new Map();
  function loginBlocked(ip) {
    const gk = deps.tunnel ? deps.tunnel() : "";
    globalFailures = prune(globalFailuresBy.get(gk) || []); globalFailuresBy.set(gk, globalFailures);
    ip = failKey(ip);
    const mine = prune(failures.get(ip) || []);
    if (mine.length) failures.set(ip, mine); else failures.delete(ip);
    if (mine.length >= OC_WR_FAIL_PER_IP) return Math.ceil((mine[0] + OC_WR_FAIL_WINDOW_MS - now()) / 1e3);
    if (globalFailures.length >= OC_WR_FAIL_GLOBAL) return Math.ceil((globalFailures[0] + OC_WR_FAIL_WINDOW_MS - now()) / 1e3);
    return 0;
  }

  function recordFailure(ip) {
    const t = now();
    globalFailures = globalFailuresBy.get(deps.tunnel ? deps.tunnel() : "") || []; globalFailuresBy.set(deps.tunnel ? deps.tunnel() : "", globalFailures);
    ip = failKey(ip);
    failures.set(ip, [...prune(failures.get(ip) || []), t]);
    globalFailures.push(t);
    if (failures.size > 5e3) failures.delete(failures.keys().next().value);
  }

  function securityHeaders(response, extra = {}) {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    for (const [k, v] of Object.entries(extra)) response.setHeader(k, v);
  }

  const ocWrZlib = require("node:zlib");
  const OC_WR_BR_OPTS = { params: { [ocWrZlib.constants.BROTLI_PARAM_QUALITY]: 5, [ocWrZlib.constants.BROTLI_PARAM_MODE]: ocWrZlib.constants.BROTLI_MODE_TEXT } };
  function ocWrPickEnc(acceptHeader) {
    const ae = String(acceptHeader || "");
    if (/\bbr\b/i.test(ae)) return "br";
    if (/\bgzip\b/i.test(ae)) return "gzip";
    return "";
  }
  function ocWrCompress(buf, enc) {
    if (enc === "br") return ocWrZlib.brotliCompressSync(buf, OC_WR_BR_OPTS);
    if (enc === "gzip") return ocWrZlib.gzipSync(buf, { level: 6 });
    return buf;
  }
  function sendJson(response, status, value, headers = {}) {
    if (response.headersSent) { try { response.end(); } catch {} return; }
    let body = Buffer.from(JSON.stringify(value));
    const extra = { ...headers };
    if (body.length > 2048) {
      const enc = ocWrPickEnc(response._ocAcceptEncoding);
      if (enc) {
        try { body = ocWrCompress(body, enc); extra["Content-Encoding"] = enc; extra.Vary = "Accept-Encoding"; } catch {}
      }
    }
    securityHeaders(response, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Content-Length": String(body.length), ...extra });
    response.writeHead(status);
    response.end(body);
  }

  function readBody(request, max = OC_WR_MAX_BODY) {
    return new Promise((resolve, reject) => {
      let total = 0;
      const chunks = [];
      request.on("data", (c) => {
        total += c.length;
        if (total > max) { reject(new OcWrHttpError(413, "请求太大。")); request.destroy(); return; }
        chunks.push(c);
      });
      request.on("end", () => {
        if (!chunks.length) return resolve({});
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch { reject(new OcWrHttpError(400, "请求不是有效的 JSON。")); }
      });
      request.on("error", reject);
    });
  }

  function checkCsrf(request) {
    if (request.headers["x-oc-web"] !== "1") throw new OcWrHttpError(403, "缺少网页端请求头。");
    const origin = request.headers.origin;
    if (origin) {
      let host;
      try { host = new URL(origin).host.toLowerCase(); } catch { throw new OcWrHttpError(403, "来源无效。"); }
      const allowed = [request.headers.host, request.headers["x-forwarded-host"]].filter((h) => typeof h === "string").map((h) => h.split(",")[0].trim().toLowerCase());
      if (!allowed.includes(host)) throw new OcWrHttpError(403, "跨站请求被拒绝。");
    }
  }

  const ocWrStaticZip = new Map(); // hark-webgz：name -> { src, etag, gz, br }
  function serveStatic(response, name, method, request) {
    const file = OC_WEB_REMOTE_UI[name];
    if (typeof file !== "string") return false;
    const binary = name.endsWith(".png") || name === "codicon.ttf";
    if (binary && !file.startsWith("base64:")) return false;
    const type = name === "codicon.ttf" ? "font/ttf" : binary ? "image/png" : name.endsWith(".js") ? "text/javascript; charset=utf-8" : name.endsWith(".css") ? "text/css; charset=utf-8" : name.endsWith(".svg") ? "image/svg+xml" : name.endsWith(".webmanifest") ? "application/manifest+json" : "text/html; charset=utf-8";
    let body = binary ? Buffer.from(file.slice(7), "base64") : Buffer.from(file, "utf8");
    const extra = name === "sw.js" ? { "Service-Worker-Allowed": "/web/" } : {};
    // hark-webgz
    let z = ocWrStaticZip.get(name);
    if (!z || z.src !== file) { z = { src: file, etag: '"' + ocWrCrypto.createHash("md5").update(body).digest("hex").slice(0, 20) + '"', gz: null, br: null }; ocWrStaticZip.set(name, z); }
    // Only this static child document can be framed, and only by this origin.
    // Its host is a bound viewer, not the desktop floatball HTTP endpoint.
    if (name === "panel.html") {
      extra["X-Frame-Options"] = "SAMEORIGIN";
      extra["Content-Security-Policy"] = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
    }
    extra.ETag = z.etag; extra.Vary = "Accept-Encoding";
    const reqH = request && request.headers || {};
    if (String(reqH["if-none-match"] || "").split(",").map((x) => x.trim().replace(/^W\//, "")).includes(z.etag)) {
      securityHeaders(response, { "Cache-Control": "no-cache", ...extra }); response.writeHead(304); response.end(); return true;
    }
    if (!binary && body.length > 1024) {
      const enc = ocWrPickEnc(reqH["accept-encoding"]);
      if (enc === "br") {
        if (!z.br) z.br = ocWrZlib.brotliCompressSync(body, OC_WR_BR_OPTS);
        body = z.br; extra["Content-Encoding"] = "br";
      } else if (enc === "gzip") {
        if (!z.gz) z.gz = ocWrZlib.gzipSync(body, { level: 9 });
        body = z.gz; extra["Content-Encoding"] = "gzip";
      }
    }
    securityHeaders(response, {
      "Content-Type": type,
      "Cache-Control": "no-cache",
      "Content-Length": String(body.length),
      // webui-live-fix r4：frame-src 'self' —— 电脑上的 webview 页面（/web/wv/<令牌>/doc，sandbox iframe）要能嵌进来
      "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      ...extra
    });
    response.writeHead(200);
    response.end(method === "HEAD" ? void 0 : body);
    return true;
  }

  async function rootsList() {
    const list = await deps.roots();
    return (Array.isArray(list) ? list : []).filter((r) => r && typeof r.path === "string" && r.path).slice(0, 20);
  }

  async function resolveTarget(rootIndex, rel) {
    const roots = await rootsList();
    const idx = Number(rootIndex ?? 0);
    const root = Number.isInteger(idx) ? roots[idx] : void 0;
    if (!root) throw new OcWrHttpError(404, "工作区根目录不存在。");
    let rootReal;
    try { rootReal = ocWrFs.realpathSync.native(root.path); } catch { throw new OcWrHttpError(404, "工作区根目录不可访问。"); }
    const clean = ocWrCleanRel(rel);
    const target = ocWrPath.resolve(rootReal, clean);
    if (!ocWrInside(rootReal, target)) throw new OcWrHttpError(403, "路径越出工作区。");
    let real;
    try { real = ocWrFs.realpathSync.native(target); } catch (e) {
      if (e?.code === "ENOENT") throw new OcWrHttpError(404, "文件不存在。");
      throw new OcWrHttpError(403, "无法访问该路径。");
    }
    if (!ocWrInside(rootReal, real)) throw new OcWrHttpError(403, "链接指向工作区以外。");
    return { rootReal, real, rel: clean };
  }

  async function apiFiles(request, response, url2, method) {
    const sub = url2.pathname.slice("/web/api/files/".length);
    if (sub === "roots" && method === "GET") {
      const roots = await rootsList();
      return sendJson(response, 200, { roots: roots.map((r, i) => ({ index: i, name: String(r.name || ocWrPath.basename(r.path) || r.path) })) });
    }
    if (sub === "list" && method === "GET") {
      const t = await resolveTarget(url2.searchParams.get("root"), url2.searchParams.get("path"));
      const st = ocWrFs.statSync(t.real);
      if (!st.isDirectory()) throw new OcWrHttpError(400, "不是文件夹。");
      const entries = [];
      const dirents = ocWrFs.readdirSync(t.real, { withFileTypes: true });
      for (const d of dirents) {
        if (entries.length >= OC_WR_MAX_LIST) break;
        if (d.name === ".git") continue;
        const full = ocWrPath.join(t.real, d.name);
        let isDir = d.isDirectory();
        let size = 0;
        let mtimeMs = 0;
        try {
          if (d.isSymbolicLink()) {
            const real = ocWrFs.realpathSync.native(full);
            if (!ocWrInside(t.rootReal, real)) continue;
          }
          const s = ocWrFs.statSync(full);
          isDir = s.isDirectory();
          size = s.size;
          mtimeMs = s.mtimeMs;
        } catch { continue; }
        entries.push({ name: d.name, dir: isDir, size: isDir ? 0 : size, mtimeMs });
      }
      entries.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, void 0, { sensitivity: "base", numeric: true }) : a.dir ? -1 : 1));
      return sendJson(response, 200, { path: t.rel, entries, truncated: dirents.length > entries.length && entries.length >= OC_WR_MAX_LIST });
    }
    if (sub === "read" && method === "GET") {
      const t = await resolveTarget(url2.searchParams.get("root"), url2.searchParams.get("path"));
      const st = ocWrFs.statSync(t.real);
      if (!st.isFile()) throw new OcWrHttpError(400, "不是文件。");
      const ext = ocWrPath.extname(t.real).toLowerCase();
      const base = { path: t.rel, size: st.size, mtimeMs: st.mtimeMs, image: !!OC_WR_RAW_TYPES[ext] };
      if (st.size > OC_WR_MAX_TEXT_READ) return sendJson(response, 200, { ...base, tooLarge: true });
      const buf = ocWrFs.readFileSync(t.real);
      if (buf.subarray(0, 8192).includes(0)) return sendJson(response, 200, { ...base, binary: true });
      const bom = buf.length >= 3 && buf[0] === 239 && buf[1] === 187 && buf[2] === 191;
      const text = buf.toString("utf8", bom ? 3 : 0);
      return sendJson(response, 200, { ...base, text, bom, eol: ocWrDetectEol(text) });
    }
    if (sub === "raw" && (method === "GET" || method === "HEAD")) {
      const t = await resolveTarget(url2.searchParams.get("root"), url2.searchParams.get("path"));
      const type = OC_WR_RAW_TYPES[ocWrPath.extname(t.real).toLowerCase()];
      if (!type) throw new OcWrHttpError(415, "只能直接显示常见图片。");
      const st = ocWrFs.statSync(t.real);
      if (!st.isFile() || st.size > OC_WR_MAX_RAW_READ) throw new OcWrHttpError(413, "图片太大。");
      const body = ocWrFs.readFileSync(t.real);
      securityHeaders(response, { "Content-Type": type, "Cache-Control": "no-store", "Content-Length": String(body.length), "Content-Security-Policy": "default-src 'none'; sandbox" });
      response.writeHead(200);
      response.end(method === "HEAD" ? void 0 : body);
      return;
    }
    if (sub === "write" && (method === "PUT" || method === "POST")) {
      checkCsrf(request);
      const body = await readBody(request);
      if (typeof body.text !== "string") throw new OcWrHttpError(400, "缺少文件内容。");
      const t = await resolveTarget(body.root, body.path);
      const st = ocWrFs.statSync(t.real);
      if (!st.isFile()) throw new OcWrHttpError(400, "不是文件。");
      if (body.force !== true && Number(body.mtimeMs) !== st.mtimeMs) {
        throw new OcWrHttpError(409, "文件在你打开之后被改过了。", { conflict: true, mtimeMs: st.mtimeMs, size: st.size });
      }
      let text = body.text.replace(/\r\n/g, "\n");
      if (body.eol === "crlf") text = text.replace(/\n/g, "\r\n");
      const buf = Buffer.concat([body.bom === true ? Buffer.from([239, 187, 191]) : Buffer.alloc(0), Buffer.from(text, "utf8")]);
      ocWrFs.writeFileSync(t.real, buf);
      const after = ocWrFs.statSync(t.real);
      log(`saved ${t.rel} (${buf.length} bytes)`);
      return sendJson(response, 200, { ok: true, mtimeMs: after.mtimeMs, size: after.size });
    }
    throw new OcWrHttpError(404, "未知接口。");
  }

  function requireModelSelection(session) {
    for (const perm of ["chat.view", "chat.mode"]) {
      if (!ocWrHasPerm(deps, session, perm)) throw new OcWrHttpError(403, "这个访问账号没有切换模型的权限。", { perm });
    }
  }
  function canManageProviders(session) {
    return ["webviews", "ide.commands", "ide.settings"].every((perm) => ocWrHasPerm(deps, session, perm));
  }
  function checkProviderCommand(session, id) {
    if (id === "allde.manageProviders" && !canManageProviders(session)) throw new OcWrHttpError(403, "没有模型提供商管理权限。");
    if (id === "allde.chat.pickModel" || id === "allde.chat.modelConfig" || id === "allde.chat.listModels") requireModelSelection(session);
  }
  function visibleWebview(session, entry) {
    return !["allde.providers", "mainThreadWebview-allde.providers"].includes(entry.viewType) || canManageProviders(session);
  }
  async function apiChat(request, response, url2, method, session) {
    const rest = url2.pathname.slice("/web/api/sessions".length);
    if (!deps.chat) throw new OcWrHttpError(503, "聊天接口不可用。");
    if ((rest === "" || rest === "/") && method === "GET") {
      const snap = await deps.chat.list();
      // webui-live-fix r3：和电脑上聊天视图同一个列表（同一份索引、同样的过滤 / 排序 / 分组）
      let desk = null;
      try { desk = deps.chat.desk ? await deps.chat.desk() : null; } catch (e) { log(`desk sessions failed: ${e instanceof Error ? e.message : String(e)}`); }
      if (desk && desk.index && deps.chat.liveSessions) {
        let live = null;
        try { live = await deps.chat.liveSessions(); } catch {}
        if (live && live.resolved !== false && Array.isArray(live.sessions)) ocWrApplyLiveSessions(desk, live.sessions);
      }
      if (desk && desk.index) {
        applySessionOverrides(desk);
        const view = ocWrDeskSessionList(desk, snap, now());
        deskSessions.clear();
        for (const c of view.chats) deskSessions.set(c.key, { resource: c.resource, sessionId: c.sessionId, title: c.title, inHub: c.inHub, workspace: c.workspace, lastMessageAt: c.lastMessageAt });
        return sendJson(response, 200, { source: "desktop", syncEnabled: snap?.syncEnabled !== false, workspaceName: deps.workspaceName?.() || "", current: view.current, sorting: view.sorting, groups: view.groups, chats: view.chats.slice(0, 1e3) });
      }
      const own = snap?.workspaceId;
      const chats = (Array.isArray(snap?.chats) ? snap.chats : []).filter((c) => c && !c.deleted).slice(0, 300).map((c) => ({
        key: c.key,
        title: String(c.title || "新对话"),
        status: c.status,
        lastMessageAt: c.lastMessageAt,
        own: c.workspace?.id === own,
        workspace: String(c.workspace?.name || "")
      }));
      return sendJson(response, 200, { syncEnabled: snap?.syncEnabled !== false, workspaceName: deps.workspaceName?.() || "", chats });
    }
    if (rest === "/new" && method === "POST") {
      checkCsrf(request);
      const body = await readBody(request, 1024 * 1024);
      const text = String(body.text || "").trim();
      if (!text) throw new OcWrHttpError(400, "消息为空。");
      const result = await deps.chat.create(text, cleanModel(body.model, session));
      noteWebSend(text, result?.key);
      return sendJson(response, 200, { ok: true, key: result?.key });
    }
    if (rest === "/control" && method === "GET") {
      const key = url2.searchParams.get("key") || "";
      if (key && !/^[a-f0-9]{64}$/.test(key)) throw new OcWrHttpError(400, "对话标识无效。");
      return sendJson(response, 200, await controlView(key));
    }
    if (rest === "/control/effort" && method === "POST") {
      checkCsrf(request);
      if (!deps.chat.control) throw new OcWrHttpError(503, "电脑上的命令接口不可用。");
      const body = await readBody(request, 4096);
      const value = body.value;
      if (!(typeof value === "string" || typeof value === "number" || typeof value === "boolean")) throw new OcWrHttpError(400, "缺少思考强度。");
      const { resource } = await sessionTarget(body.key);
      let effort, st;
      try {
        effort = await deps.chat.control({ action: "effort", sessionResource: resource, model: typeof body.model === "string" ? body.model.slice(0, 300) : "", value });
        st = await deps.chat.control({ action: "state", sessionResource: resource }).catch(() => null);
      } catch (e) { throw ctlError(e); }
      ctlBust();
      log(`thinking effort -> ${String(value).slice(0, 40)}`);
      return sendJson(response, 200, { ok: true, effort: ctlEffort(effort), modelConfig: ctlModelConfig(st?.modelConfig) });
    }
    if (rest === "/control/model-config" && method === "POST") {
      checkCsrf(request);
      if (!deps.chat.control) throw new OcWrHttpError(503, "电脑上的命令接口不可用。");
      const body = await readBody(request, 8192);
      const cfgKey = typeof body.cfgKey === "string" ? body.cfgKey.trim().slice(0, 100) : "";
      const value = body.value;
      if (!cfgKey || !(typeof value === "string" || typeof value === "number" || typeof value === "boolean")) throw new OcWrHttpError(400, "缺少模型配置项。");
      const { resource } = await sessionTarget(body.key);
      let ctrlRes;
      try {
        ctrlRes = await deps.chat.control({
          action: "modelConfig",
          sessionResource: resource,
          model: typeof body.model === "string" ? body.model.slice(0, 300) : "",
          set: { key: cfgKey, value }
        });
      } catch (e) { throw ctlError(e); }
      ctlBust();
      log(`model config ${cfgKey} -> ${String(value).slice(0, 40)}`);
      const rawMc = ctrlRes?.modelConfig && typeof ctrlRes.modelConfig === "object" ? ctrlRes.modelConfig : ctrlRes;
      const rawEff = ctrlRes?.effort && typeof ctrlRes.effort === "object" ? ctrlRes.effort : (rawMc?.effort ? { ...rawMc.effort, model: rawMc.model, modelName: rawMc.modelName } : null);
      return sendJson(response, 200, { ok: true, modelConfig: ctlModelConfig(rawMc), effort: ctlEffort(rawEff) });
    }
    const m = /^\/([a-f0-9]{64})(\/(stream|send|stop|checkpoint|branch|workspace|op))?$/.exec(rest);
    if (!m) throw new OcWrHttpError(404, "未知接口。");
    const key = m[1];
    const action = m[3];
    if (!action && method === "GET") {
      const [record, snap, approvals] = await Promise.all([readChatRecord(key), deps.chat.list().catch(() => void 0), approvalsView(key)]);
      if (!record || record.deleted) {
        const replacedBy = record ? await replacementOf(key, record) : void 0;
        throw new OcWrHttpError(404, "对话不存在。", replacedBy ? { replacedBy } : void 0);
      }
      return sendJson(response, 200, { ...normChat(record, snap?.workspaceId), approvals });
    }
    if (action === "stream" && method === "GET") return streamChat(request, response, key, url2);
    if (action === "send" && method === "POST") {
      checkCsrf(request);
      const body = await readBody(request, 1024 * 1024);
      const text = String(body.text || "").trim();
      if (!text) throw new OcWrHttpError(400, "消息为空。");
      if (text.length > 2e5) throw new OcWrHttpError(413, "消息太长。");
      const steer = body.steer === true;
      const interrupt = body.interrupt === true;
      const { record, resource, view, listed } = await sessionTarget(key);
      if ((view.active || listed?.status === "running") && !steer && !interrupt) throw new OcWrHttpError(409, "这个对话还在生成，等它结束后再发。");
      const sent = await deps.chat.send(key, text, cleanModel(body.model, session), resource, { steer, interrupt });
      const actual = /^[a-f0-9]{64}$/.test(sent?.key || "") ? sent.key : sent?.sessionResource === record.sessionResource ? key : null;
      noteWebSend(text, actual);
      if (actual && actual !== key) log(`chat continued as ${actual.slice(0, 8)} (was ${key.slice(0, 8)})`);
      return sendJson(response, 200, { ok: true, key: actual, ...(steer ? { steered: true } : {}) });
    }
    if (action === "stop" && method === "POST") {
      checkCsrf(request);
      const { resource } = await sessionTarget(key);
      try { await deps.chat.stop(key, resource); } catch (e) { throw ctlError(e); }
      return sendJson(response, 200, { ok: true });
    }
    // webui-full r1：对话的归档 / 置顶 / 重命名 / 删除（电脑上对话列表的同一组操作）
    if (action === "op" && method === "POST") {
      checkCsrf(request);
      if (!deps.chat.sessionOp) throw new OcWrHttpError(503, "电脑上的命令接口不可用。");
      const body = await readBody(request, 8192);
      const op = String(body.op || "");
      if (!/^(rename|delete|archive|unarchive|pin|unpin|read|unread)$/.test(op)) throw new OcWrHttpError(400, "不支持的操作。");
      const { resource, listed, view } = await sessionTarget(key);
      if (op === "delete" && (view.active || listed?.status === "running")) throw new OcWrHttpError(409, "这个对话还在生成，等它结束后再删除。");
      let r; try { r = await deps.chat.sessionOp({ sessionResource: resource, op, title: String(body.title || "").slice(0, 200) }); } catch (e) { throw ctlError(e); }
      const o = { ...(sessionOverrides.get(resource) || {}), at: now() };
      if (op === "archive" || op === "unarchive") { o.archived = op === "archive"; if (o.archived) o.pinned = false; }
      else if (op === "pin" || op === "unpin") o.pinned = op === "pin";
      else if (op === "rename") o.title = String(body.title || "").trim().slice(0, 200);
      else if (op === "delete") o.deleted = true;
      sessionOverrides.set(resource, o);
      log(`session ${op} (${key.slice(0, 8)})`);
      ctlBust();
      return sendJson(response, 200, r || { ok: true });
    }
    // webui-full r1：对话工作区（和电脑上标题行的工作区选择同一份存储）
    if (action === "workspace") {
      if (!deps.chat.workspace) throw new OcWrHttpError(503, "电脑上的命令接口不可用。");
      const { resource } = await sessionTarget(key, method === "POST");
      let args = { action: "list", sessionResource: resource };
      if (method === "POST") {
        checkCsrf(request);
        const body = await readBody(request, 8192);
        const act = body.action === "forget" ? "forget" : "set";
        const entry = body.entry && typeof body.entry === "object" ? { kind: body.entry.kind === "home" ? "home" : "folder", path: String(body.entry.path || "").slice(0, 1024), name: String(body.entry.name || "").slice(0, 200) } : null;
        if (act === "set" && !entry) throw new OcWrHttpError(400, "没有选择工作区。");
        if (entry && entry.kind === "folder") {
          let st = null; try { st = ocWrFs.statSync(entry.path); } catch {}
          if (!ocWrPath.isAbsolute(entry.path) || !st || !st.isDirectory()) throw new OcWrHttpError(400, "电脑上没有这个文件夹：" + entry.path);
        }
        args = { action: act, sessionResource: resource, entry, path: String(body.path || "") };
      } else if (method !== "GET") throw new OcWrHttpError(405, "不支持的方法。");
      let r; try { r = await deps.chat.workspace(args); } catch (e) { throw ctlError(e); }
      if (method === "POST") ctlBust();
      return sendJson(response, 200, r || {});
    }
    // webui-live-fix r6：还原检查点 / 恢复（重做）、多模型分支 —— 只对本工作区、电脑上能继续的对话
    if ((action === "checkpoint" || action === "branch") && method === "POST") {
      checkCsrf(request);
      if (!deps.chat.control) throw new OcWrHttpError(503, "电脑上的命令接口不可用。");
      const body = await readBody(request, 4096);
      const { resource, view, listed } = await sessionTarget(key);
      if (view.active || listed?.status === "running") throw new OcWrHttpError(409, "这个对话还在生成，等它结束后再操作。");
      let result;
      if (action === "checkpoint") {
        const op = body.action === "redo" ? "redo" : "restore";
        const requestId = String(body.requestId || "");
        if (op === "restore" && !view.turns.some((t) => t.id === requestId)) throw new OcWrHttpError(404, "找不到这条请求。");
        try { result = await deps.chat.checkpoint(key, resource, op, requestId); } catch (e) { throw ctlError(e); }
        log(`checkpoint ${op} ${requestId.slice(0, 16)} (${key.slice(0, 8)})`);
      } else {
        const requestId = String(body.requestId || "");
        if (!requestId || view.turns.at(-1)?.id !== requestId) throw new OcWrHttpError(409, "目标回合已改变。");
        try { result = await deps.chat.branch(key, resource, requestId); } catch (e) { throw ctlError(e); }
        log(`multi-model branch (${key.slice(0, 8)})`);
      }
      ctlBust();
      listCacheBust();
      return sendJson(response, 200, { ok: true, ...(result && typeof result === "object" ? { checkpoint: typeof result.checkpoint === "string" ? result.checkpoint : void 0 } : {}) });
    }
    throw new OcWrHttpError(405, "不支持的方法。");
  }

  async function apiApprovals(request, response, url2, method) {
    const sub = url2.pathname.slice("/web/api/approvals".length);
    if ((sub === "" || sub === "/") && method === "GET") {
      const key = url2.searchParams.get("key") || "";
      if (key && !/^[a-f0-9]{64}$/.test(key)) throw new OcWrHttpError(400, "对话标识无效。");
      return sendJson(response, 200, await approvalsView(key));
    }
    if (sub === "/resolve" && method === "POST") {
      checkCsrf(request);
      const body = await readBody(request, 64 * 1024);
      if (typeof body.id !== "string" || typeof body.sessionResource !== "string") throw new OcWrHttpError(400, "缺少确认标识。");
      if (body.decision !== "allow" && body.decision !== "deny" && body.decision !== "option" && body.decision !== "answer") throw new OcWrHttpError(400, "decision 无效。");
      const { resource } = await sessionTarget(body.key);
      if (resource !== body.sessionResource) throw new OcWrHttpError(409, "确认卡片不属于当前会话。");
      const view = await approvalsView(body.key);
      if (!view.supported) throw new OcWrHttpError(503, "电脑上的 AllDe 版本不支持网页审批。");
      const item = view.items.find((i) => i.id === body.id && i.sessionResource === body.sessionResource);
      if (!item) throw new OcWrHttpError(404, "这个确认已经处理过了。", { gone: true });
      let option;
      if (body.decision === "option") { option = String(body.option || ""); if (!item.options.some((o) => o.id === option)) throw new OcWrHttpError(400, "没有这个选项。"); }
      else if (item.kind !== "question" && item.customOptions && body.decision === "allow") throw new OcWrHttpError(409, "这个确认有多个选项，请选择其中一个。");
      const ok = await deps.approvals.resolve({
        sessionResource: item.sessionResource,
        id: item.id,
        kind: item.kind,
        allow: body.decision === "allow" || body.decision === "answer",
        ...(option !== void 0 ? { option } : {}),
        ...(body.decision === "answer" && body.answers && typeof body.answers === "object" ? { answers: body.answers } : {})
      });
      if (!ok) throw new OcWrHttpError(409, "没能处理这个确认（可能刚在电脑上处理过）。", { gone: true });
      log(`approval ${body.decision} ${item.tool || item.kind} (${item.id.slice(0, 24)})`);
      return sendJson(response, 200, { ok: true });
    }
    throw new OcWrHttpError(404, "未知接口。");
  }

  function streamChat(request, response, key, url2) {
    securityHeaders(response, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no", Connection: "keep-alive" });
    response.writeHead(200);
    response.write(`:${" ".repeat(2048)}\nretry: 3000\n\n`);
    const sid = ocWrParseCookies(request.headers.cookie)[OC_WR_COOKIE];
    // 续传：浏览器自动重连带 Last-Event-ID；网页自己重建连接时用 ?since=
    const resumeFrom = String(request.headers["last-event-id"] || url2?.searchParams.get("since") || "").slice(0, 200);
    let closed = false;
    let lastSig = resumeFrom;
    let lastApprovals = "";
    let pendingApprovals = false;
    let lastWrite = now();
    let timer;
    let ticks = 0;
    // webui-smooth-20261124: per-turn JSON of what this connection already has, so a streaming reply sends only the turns that changed
    let sentTurns = null;
    let running = false, again = false, lastTickAt = 0, lastApprovalsAt = 0;
    let lastLiveAt = 0, lastLive = "";
    const handle = { key, end: () => { if (!closed) { finish(); try { response.end(); } catch {} } } };
    handle.ocTunnel = deps.tunnel ? deps.tunnel() : ""; // hark-web-tunnel-fix-20261129
    handle.kick = () => {
      if (closed) return;
      if (running) { again = true; return; }
      clearTimeout(timer);
      timer = setTimeout(() => void tick(), Math.max(15, 150 - (now() - lastTickAt)));
      timer.unref?.();
    };
    streams.add(handle);
    const finish = () => { closed = true; clearTimeout(timer); streams.delete(handle); };
    request.on("aborted", finish);
    response.on("close", finish);
    const write = (s) => { if (!closed) { response.write(s); lastWrite = now(); } };
    write(`event: hello\ndata: ${JSON.stringify({ resumed: !!resumeFrom })}\n\n`);
    const tick = async () => {
      if (closed || running) return;
      running = true; again = false; lastTickAt = now();
      ticks++;
      try {
        if (ticks % 10 === 0) {
          const s = sid ? sessions.get(sid) : void 0;
          const t = now();
          if (!s || sessBad(s, handle.ocTunnel) || t - s.created > OC_WR_ABSOLUTE_MS) {
            write(`event: auth\ndata: {}\n\n`);
            handle.end();
            return;
          }
          s.last = t;
        }
        // Do not keep reading and serialising chat history into a congested SSE connection.
        if (response.writableNeedDrain) { running = false; timer = setTimeout(tick, 700); timer.unref?.(); return; }
        const refreshOwner = handle.ownerAt === undefined || now() - handle.ownerAt >= 20000;
        if (refreshOwner) handle.ownerAt = now();
        const [record, snap] = await Promise.all([readChatRecord(key), refreshOwner ? deps.chat.list().catch(() => void 0) : Promise.resolve(void 0)]);
        if (closed) return;
        if (snap) handle.own = snap.workspaceId;
        if (!record || record.deleted) {
          const replacedBy = record ? await replacementOf(key, record).catch(() => void 0) : void 0;
          write(`event: gone\ndata: ${JSON.stringify(replacedBy ? { replacedBy } : {})}\n\n`);
          handle.end();
          return;
        }
        handle.busy = !!record.active;
        const sig = `${record.revision}.${record.active ? 1 : 0}.${record.updatedAt || 0}`;
        if (sig !== lastSig) {
          const view = normChat(record, handle.own);
          const { turns, ...meta } = view;
          const serialized = (turns || []).map((t) => JSON.stringify(t));
          const turnJson = new Map((turns || []).map((t, i) => [String(t.id), serialized[i]]));
          const changed = sentTurns ? [...turnJson].filter(([id, j]) => sentTurns.get(id) !== j) : null;
          if (changed && turnJson.size === serialized.length && changed.length < turnJson.size) {
            write(`id: ${sig}\nevent: chatd\ndata: {"meta":${JSON.stringify(meta)},"ids":${JSON.stringify([...turnJson.keys()])},"turns":[${changed.map(([, j]) => j).join(",")}]}\n\n`);
          } else {
            const fields = JSON.stringify(meta).slice(1, -1);
            write(`id: ${sig}\nevent: chat\ndata: {${fields ? fields + "," : ""}"turns":[${serialized.join(",")}]}\n\n`);
          }
          sentTurns = turnJson;
          lastSig = sig;
        }
        // webui-parity-20261124：生成中约每秒取一次这一轮的实时用量（电脑上运行中那一行每 2 秒取一次）
        if (record.active && deps.chat.liveUsage && now() - lastLiveAt >= 1e3) {
          lastLiveAt = now();
          const reqs = Array.isArray(record.data?.requests) ? record.data.requests : [];
          const rid = String(reqs.at(-1)?.requestId || "");
          if (rid) {
            const u = ocWrUsage(await Promise.resolve(deps.chat.liveUsage(rid)).catch(() => void 0));
            const ls = u ? rid + JSON.stringify(u) : "";
            if (u && ls !== lastLive) { lastLive = ls; write(`event: live\ndata: ${JSON.stringify({ id: rid, usage: u })}\n\n`); }
          }
        }
        // 审批：生成中每轮都查，空闲时每 5 轮（约 3.5 秒）查一次；首轮一定发（重连后网页拿到最新状态）
        if (deps.approvals && (ticks === 1 || ((record.active || pendingApprovals) && now() - lastApprovalsAt >= 600) || now() - lastApprovalsAt >= 3500)) {
          lastApprovalsAt = now();
          const view = await approvalsView(key);
          const asig = approvalsSig(view);
          if (asig !== lastApprovals || ticks === 1) {
            lastApprovals = asig;
            pendingApprovals = view.items.length > 0;
            write(`event: approvals\ndata: ${JSON.stringify(view)}\n\n`);
          }
        }
        if (now() - lastWrite > 15e3) write(`event: ping\ndata: {}\n\n`);
      } catch (e) {
        write(`event: problem\ndata: ${JSON.stringify({ message: e instanceof Error ? e.message : String(e) })}\n\n`);
      }
      running = false;
      if (ticks > 6000) { handle.end(); return; }
      // webui-live-fix r4：生成中 / 有待审批时 0.7 秒查一次，空闲时 2 秒（每次都要读对话记录）；webui-smooth：发布时由 kick 立即唤醒，这里只是兜底
      if (!closed) { clearTimeout(timer); timer = setTimeout(() => void tick(), again ? 150 : handle.busy || pendingApprovals ? 700 : 2e3); timer.unref?.(); }
    };
    void tick();
  }


  // ---------------- web-remote-workbench-20261123：工作台接口 ----------------
  // 输出面板：网页端自己的日志（登录、保存、Git 命令输出、终端启动退出等），环形缓冲
  const outputLines = [];
  let outputSeq = 0;
  function output(line) {
    for (const l of String(line).replace(/\r\n/g, "\n").split("\n")) {
      if (!l && outputLines.length && outputLines.at(-1).text === "") continue;
      outputLines.push({ seq: ++outputSeq, at: now(), text: l.slice(0, 4e3) });
    }
    while (outputLines.length > 2e3) outputLines.shift();
  }

  const isGitSeg = (rel) => rel.split("/").some((s) => s.toLowerCase() === ".git");

  // 新建目标：父目录必须已存在且 realpath 在根内；目标不存在
  async function resolveNew(rootIndex, rel) {
    const roots = await rootsList();
    const root = roots[Number(rootIndex ?? 0)];
    if (!root || !Number.isInteger(Number(rootIndex ?? 0))) throw new OcWrHttpError(404, "工作区根目录不存在。");
    let rootReal;
    try { rootReal = ocWrFs.realpathSync.native(root.path); } catch { throw new OcWrHttpError(404, "工作区根目录不可访问。"); }
    const clean = ocWrCleanRel(rel);
    if (!clean) throw new OcWrHttpError(400, "缺少名称。");
    if (isGitSeg(clean)) throw new OcWrHttpError(403, "不能在 .git 里操作。");
    const base = clean.split("/").pop();
    if (/[<>"|?*\x00-\x1f]/.test(base) || /[. ]$/.test(base)) throw new OcWrHttpError(400, "名称里有不允许的字符。");
    const lexical = ocWrPath.resolve(rootReal, clean);
    if (!ocWrInside(rootReal, lexical)) throw new OcWrHttpError(403, "路径越出工作区。");
    let parentReal;
    try { parentReal = ocWrFs.realpathSync.native(ocWrPath.dirname(lexical)); } catch { throw new OcWrHttpError(404, "上级文件夹不存在。"); }
    if (!ocWrInside(rootReal, parentReal)) throw new OcWrHttpError(403, "链接指向工作区以外。");
    const target = ocWrPath.join(parentReal, base);
    let exists = false;
    try { ocWrFs.lstatSync(target); exists = true; } catch {}
    if (exists) throw new OcWrHttpError(409, "已经有同名的文件或文件夹。", { exists: true });
    return { rootReal, target, rel: clean };
  }

  // 已存在的条目（重命名/删除）：操作链接本身而不是它指向的东西，但指向根外的一律拒绝
  async function resolveExisting(rootIndex, rel) {
    const t = await resolveTarget(rootIndex, rel);
    if (!t.rel) throw new OcWrHttpError(403, "不能对工作区根目录本身操作。");
    if (isGitSeg(t.rel)) throw new OcWrHttpError(403, "不能在 .git 里操作。");
    const lexical = ocWrPath.resolve(t.rootReal, t.rel);
    const parentReal = ocWrFs.realpathSync.native(ocWrPath.dirname(lexical));
    if (!ocWrInside(t.rootReal, parentReal)) throw new OcWrHttpError(403, "链接指向工作区以外。");
    const item = ocWrPath.join(parentReal, ocWrPath.basename(lexical));
    return { ...t, item, lst: ocWrFs.lstatSync(item) };
  }

  async function apiFsOps(request, response, sub, method) {
    if (method !== "POST") throw new OcWrHttpError(405, "不支持的方法。");
    checkCsrf(request);
    const body = await readBody(request, 64 * 1024);
    if (sub === "create") {
      const t = await resolveNew(body.root, body.path);
      if (body.dir === true) ocWrFs.mkdirSync(t.target);
      else ocWrFs.writeFileSync(t.target, typeof body.text === "string" ? body.text : "", { flag: "wx" });
      const st = ocWrFs.statSync(t.target);
      log(`created ${body.dir === true ? "folder" : "file"} ${t.rel}`); output(`新建${body.dir === true ? "文件夹" : "文件"} ${t.rel}`);
      return sendJson(response, 200, { ok: true, path: t.rel, dir: body.dir === true, mtimeMs: st.mtimeMs });
    }
    if (sub === "rename") {
      const from = await resolveExisting(body.root, body.from);
      const to = await resolveNew(body.root, body.to);
      if (to.rootReal !== from.rootReal) throw new OcWrHttpError(400, "不能跨工作区移动。");
      if (from.lst.isDirectory() && ocWrInside(from.item, to.target)) throw new OcWrHttpError(400, "不能把文件夹移到它自己里面。");
      ocWrFs.renameSync(from.item, to.target);
      log(`renamed ${from.rel} -> ${to.rel}`); output(`重命名 ${from.rel} → ${to.rel}`);
      return sendJson(response, 200, { ok: true, path: to.rel });
    }
    if (sub === "delete") {
      const t = await resolveExisting(body.root, body.path);
      let trashed = false;
      if (deps.trash) {
        try { await deps.trash(t.item, t.lst.isDirectory()); trashed = true; } catch (e) { log(`trash failed for ${t.rel}: ${e instanceof Error ? e.message : String(e)}`); }
      }
      if (!trashed) ocWrFs.rmSync(t.item, { recursive: true, force: false });
      log(`deleted ${t.rel}${trashed ? " (recycle bin)" : ""}`); output(`删除 ${t.rel}${trashed ? "（已移到回收站）" : ""}`);
      return sendJson(response, 200, { ok: true, trashed });
    }
    throw new OcWrHttpError(404, "未知接口。");
  }

  // 快速打开：文件清单（每个根缓存 20 秒）
  const fileIndex = new Map(), fileIndexJobs = new Map();
  async function apiFind(response, url2) {
    const t = await resolveTarget(url2.searchParams.get("root"), "");
    const q = String(url2.searchParams.get("q") || "").trim().slice(0, 200);
    let idx = fileIndex.get(t.rootReal);
    if (!idx || now() - idx.at > 6e4) {
      // 同一个根同时只建一次清单；过期后先用旧清单回答，后台重建
      let job = fileIndexJobs.get(t.rootReal);
      if (!job) {
        const files = [];
        job = ocWrWalkAsync(t.rootReal, (rel) => { files.push(rel); }).then((r) => {
          const v = { at: now(), files, truncated: r.truncated };
          fileIndex.set(t.rootReal, v);
          if (fileIndex.size > 20) fileIndex.delete(fileIndex.keys().next().value);
          return v;
        }).finally(() => fileIndexJobs.delete(t.rootReal));
        fileIndexJobs.set(t.rootReal, job);
      }
      if (!idx) idx = await job;
    }
    let list;
    if (!q) list = idx.files.slice(0, 60);
    else list = idx.files.map((f) => [ocWrFuzzyScore(q, f), f]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 60).map((x) => x[1]);
    return sendJson(response, 200, { files: list, total: idx.files.length, truncated: idx.truncated });
  }

  // 搜索：有 ripgrep 用 ripgrep，否则 Node 遍历；结果文件再做 realpath 检查
  async function apiSearch(response, url2) {
    const t = await resolveTarget(url2.searchParams.get("root"), "");
    const q = String(url2.searchParams.get("q") || "");
    if (!q) return sendJson(response, 200, { results: [], count: 0 });
    if (q.length > 1e3) throw new OcWrHttpError(400, "搜索内容太长。");
    const isRegex = url2.searchParams.get("regex") === "1", matchCase = url2.searchParams.get("case") === "1", word = url2.searchParams.get("word") === "1";
    const include = ocWrGlobList(url2.searchParams.get("include")), exclude = ocWrGlobList(url2.searchParams.get("exclude"));
    let re;
    try {
      let src = isRegex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (word) src = "\\b(?:" + src + ")\\b";
      re = new RegExp(src, matchCase ? "g" : "gi");
    } catch (e) { throw new OcWrHttpError(400, "正则表达式无效：" + (e instanceof Error ? e.message : String(e))); }
    const results = [];
    let count = 0, truncated = false, engine = "node";
    const addMatch = (rel, lineNo, text, col, len) => {
      let r = results.at(-1);
      if (!r || r.path !== rel) { r = { path: rel, matches: [] }; results.push(r); }
      if (r.matches.length < 200) r.matches.push({ line: lineNo, col, len, text: text.length > 400 ? text.slice(Math.max(0, col - 120), col + 280) : text, offset: text.length > 400 ? Math.max(0, col - 120) : 0 });
      count++;
    };
    const rg = deps.rgPath?.();
    if (rg) {
      engine = "ripgrep";
      const args = ["--json", "--no-config", "--max-filesize", "2M", "--max-columns", "1000", "-g", "!.git"];
      if (!matchCase) args.push("-i");
      if (!isRegex) args.push("-F");
      if (word) args.push("-w");
      if (url2.searchParams.get("all") !== "1") args.push("-g", "!node_modules");
      args.push("-e", q, ".");
      const r = await ocWrRun(rg, args, { cwd: t.rootReal, timeout: 3e4 });
      for (const line of r.stdout.split("\n")) {
        if (count >= OC_WR_MAX_SEARCH_RESULTS) { truncated = true; break; }
        if (!line.startsWith('{"type":"match"')) continue;
        let m; try { m = JSON.parse(line).data; } catch { continue; }
        const rel = String(m.path?.text || "").replace(/\\/g, "/").replace(/^\.\//, "");
        if (!rel || include.length && !include.some((x) => x.test(rel)) || exclude.some((x) => x.test(rel))) continue;
        const text = String(m.lines?.text || "").replace(/\r?\n$/, "");
        for (const sm of m.submatches || []) addMatch(rel, m.line_number, text, Buffer.from(text).subarray(0, sm.start).toString().length, Buffer.from(text).subarray(sm.start, sm.end).toString().length);
      }
      if (r.code > 1 && !results.length) throw new OcWrHttpError(400, "搜索失败：" + r.stderr.slice(0, 400));
      // ripgrep 在 Windows 上可能进入 junction：结果文件逐个复查
      for (let i = results.length - 1; i >= 0; i--) {
        try { if (!ocWrInside(t.rootReal, ocWrFs.realpathSync.native(ocWrPath.join(t.rootReal, results[i].path)))) results.splice(i, 1); } catch { results.splice(i, 1); }
      }
    } else {
      const deadline = now() + 2e4;
      const w = ocWrWalk(t.rootReal, (rel) => {
        if (include.length && !include.some((x) => x.test(rel))) return;
        if (exclude.some((x) => x.test(rel))) return;
        let buf;
        try { const st = ocWrFs.statSync(ocWrPath.join(t.rootReal, rel)); if (st.size > 2 * 1024 * 1024) return; buf = ocWrFs.readFileSync(ocWrPath.join(t.rootReal, rel)); } catch { return; }
        if (buf.subarray(0, 8192).includes(0)) return;
        const lines = buf.toString("utf8").split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          re.lastIndex = 0;
          let m, guard = 0;
          while ((m = re.exec(lines[i])) && guard++ < 50) {
            addMatch(rel, i + 1, lines[i], m.index, m[0].length);
            if (!m[0].length) re.lastIndex++;
            if (count >= OC_WR_MAX_SEARCH_RESULTS) return false;
          }
        }
        if (now() > deadline) return false;
      }, { exclude, skipDefault: url2.searchParams.get("all") !== "1" });
      truncated = w.truncated || count >= OC_WR_MAX_SEARCH_RESULTS;
    }
    return sendJson(response, 200, { results, count, truncated, engine });
  }

  // ---------------- Git（只在工作区根目录内；不做分支/推送） ----------------
  const gitBin = () => deps.gitPath?.() || "git";
  const gitEnv = () => ({ ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", GCM_INTERACTIVE: "never", LANG: "C.UTF-8" });
  async function git(cwd, args, opts = {}) {
    return ocWrRun(gitBin(), ["-c", "core.quotepath=false", "-c", "color.ui=false", "--literal-pathspecs", ...args], { cwd, env: gitEnv(), timeout: opts.timeout || 6e4, input: opts.input });
  }
  async function gitContext(rootIndex) {
    const t = await resolveTarget(rootIndex, "");
    const r = await git(t.rootReal, ["rev-parse", "--show-toplevel"]);
    if (r.code !== 0) return { rootReal: t.rootReal, repo: false, error: r.error?.code === "ENOENT" ? "电脑上找不到 git。" : "" };
    let top;
    try { top = ocWrFs.realpathSync.native(r.stdout.trim()); } catch { return { rootReal: t.rootReal, repo: false }; }
    const prefix = ocWrPath.relative(top, t.rootReal).replace(/\\/g, "/");
    if (prefix.startsWith("..") || ocWrPath.isAbsolute(prefix)) return { rootReal: t.rootReal, repo: false };
    return { rootReal: t.rootReal, repo: true, top, prefix };
  }
  const fromTop = (ctx, p) => (ctx.prefix ? (p.startsWith(ctx.prefix + "/") ? p.slice(ctx.prefix.length + 1) : null) : p);
  function gitPaths(list) {
    if (!Array.isArray(list) || !list.length || list.length > 2e3) throw new OcWrHttpError(400, "缺少文件路径。");
    return list.map((p) => {
      const c = ocWrCleanRel(p);
      if (!c || isGitSeg(c)) throw new OcWrHttpError(400, "路径无效。");
      return c;
    });
  }
  async function apiGit(request, response, url2, method) {
    const sub = url2.pathname.slice("/web/api/git/".length);
    if (sub === "status" && method === "GET") {
      const ctx = await gitContext(url2.searchParams.get("root"));
      if (!ctx.repo) return sendJson(response, 200, { repo: false, error: ctx.error || "" });
      const r = await git(ctx.rootReal, ["status", "--porcelain=v1", "-z", "-b", "--untracked-files=all", "--", "."], { timeout: 9e4 });
      if (r.code !== 0) throw new OcWrHttpError(500, "git status 失败：" + r.stderr.slice(0, 500));
      const parts = r.stdout.split("\0");
      let branch = "", ahead = 0, behind = 0;
      const files = [];
      for (let i = 0; i < parts.length; i++) {
        const e = parts[i];
        if (!e) continue;
        if (e.startsWith("## ")) {
          const h = e.slice(3);
          branch = h.replace(/^No commits yet on /, "").split("...")[0].split(" ")[0];
          ahead = Number(/ahead (\d+)/.exec(h)?.[1] || 0); behind = Number(/behind (\d+)/.exec(h)?.[1] || 0);
          continue;
        }
        const x = e[0], y = e[1];
        let p = e.slice(3), orig;
        if (x === "R" || x === "C") orig = parts[++i];
        p = fromTop(ctx, p);
        if (p === null) continue;
        files.push({ path: p, orig: orig ? fromTop(ctx, orig) || orig : void 0, x, y });
        if (files.length >= 5e3) break;
      }
      return sendJson(response, 200, { repo: true, branch, ahead, behind, files, prefix: ctx.prefix });
    }
    if (sub === "diff" && method === "GET") {
      const ctx = await gitContext(url2.searchParams.get("root"));
      if (!ctx.repo) throw new OcWrHttpError(400, "这个工作区不是 Git 仓库。");
      const p = gitPaths([url2.searchParams.get("path")])[0];
      const staged = url2.searchParams.get("staged") === "1";
      const r = await git(ctx.rootReal, ["diff", "--no-color", "--no-ext-diff", ...(staged ? ["--cached"] : []), "--", p]);
      if (r.code !== 0) throw new OcWrHttpError(500, "git diff 失败：" + r.stderr.slice(0, 500));
      let diff = r.stdout;
      let untracked = false;
      if (!diff && !staged) {
        const s = await git(ctx.rootReal, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", p]);
        if (s.stdout.startsWith("??")) {
          untracked = true;
          const t = await resolveTarget(url2.searchParams.get("root"), p);
          const buf = ocWrFs.statSync(t.real).size <= OC_WR_MAX_TEXT_READ ? ocWrFs.readFileSync(t.real) : null;
          if (!buf) diff = "（文件太大，不显示）";
          else if (buf.subarray(0, 8192).includes(0)) diff = "（二进制文件）";
          else { const lines = buf.toString("utf8").replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n"); diff = `--- /dev/null\n+++ b/${p}\n@@ -0,0 +1,${lines.length} @@\n` + lines.map((l) => "+" + l).join("\n") + "\n"; }
        }
      }
      if (diff.length > 4 * 1024 * 1024) diff = diff.slice(0, 4 * 1024 * 1024) + "\n…（差异太大，已截断）";
      return sendJson(response, 200, { path: p, staged, untracked, diff });
    }
    if (method !== "POST") throw new OcWrHttpError(405, "不支持的方法。");
    checkCsrf(request);
    const body = await readBody(request, 1024 * 1024);
    const ctx = await gitContext(body.root);
    if (!ctx.repo) throw new OcWrHttpError(400, "这个工作区不是 Git 仓库。");
    const report = (label, r) => { output(`$ git ${label}`); if (r.stdout.trim()) output(r.stdout.trimEnd()); if (r.stderr.trim()) output(r.stderr.trimEnd()); };
    if (sub === "stage") {
      const paths = gitPaths(body.paths);
      const r = await git(ctx.rootReal, ["add", "-A", "--", ...paths]);
      report("add -A -- " + paths.join(" "), r);
      if (r.code !== 0) throw new OcWrHttpError(500, "暂存失败：" + r.stderr.slice(0, 500));
      return sendJson(response, 200, { ok: true });
    }
    if (sub === "unstage") {
      const paths = gitPaths(body.paths);
      const head = await git(ctx.rootReal, ["rev-parse", "--verify", "-q", "HEAD"]);
      const r = head.code === 0 ? await git(ctx.rootReal, ["restore", "--staged", "--", ...paths]) : await git(ctx.rootReal, ["rm", "--cached", "-r", "-q", "--ignore-unmatch", "--", ...paths]);
      report((head.code === 0 ? "restore --staged -- " : "rm --cached -r -- ") + paths.join(" "), r);
      if (r.code !== 0) throw new OcWrHttpError(500, "取消暂存失败：" + r.stderr.slice(0, 500));
      return sendJson(response, 200, { ok: true });
    }
    if (sub === "commit") {
      const message2 = String(body.message || "").replace(/\r\n/g, "\n").trim();
      if (!message2) throw new OcWrHttpError(400, "提交说明不能为空。");
      if (message2.length > 2e4) throw new OcWrHttpError(400, "提交说明太长。");
      const staged = await git(ctx.rootReal, ["diff", "--cached", "--name-only", "-z"]);
      const names = staged.stdout.split("\0").filter(Boolean);
      if (!names.length) throw new OcWrHttpError(400, "没有已暂存的更改。");
      // 工作区只是仓库的一部分时，不提交工作区以外的暂存内容
      const outside = ctx.prefix ? names.filter((n) => !n.startsWith(ctx.prefix + "/")) : [];
      if (outside.length) throw new OcWrHttpError(409, `暂存区里有工作区以外的文件（${outside.slice(0, 3).join("、")}${outside.length > 3 ? " 等" : ""}），网页端不提交。`);
      const r = await git(ctx.rootReal, ["commit", "-F", "-"], { input: message2 + "\n", timeout: 12e4 });
      report("commit", r);
      if (r.code !== 0) throw new OcWrHttpError(500, "提交失败：" + (r.stderr || r.stdout).slice(0, 800));
      const h = await git(ctx.rootReal, ["rev-parse", "--short", "HEAD"]);
      log(`git commit ${h.stdout.trim()} (${names.length} files)`);
      return sendJson(response, 200, { ok: true, commit: h.stdout.trim(), files: names.length });
    }
    throw new OcWrHttpError(404, "未知接口。");
  }

  // ---------------- 终端：node-pty（打包运行时自带）可用就用伪终端，否则子进程管道 ----------------
  const terminals = new Map();
  let termSeq = 0;
  function killTerminal(t) {
    if (t.exited) return;
    try { if (t.pty) t.pty.kill(); else if (process.platform === "win32" && t.proc.pid) ocWrChildProcess.execFile("taskkill", ["/pid", String(t.proc.pid), "/T", "/F"], { windowsHide: true }, () => {}); else t.proc.kill(); } catch {}
  }
  function killAllTerminals() { for (const t of terminals.values()) killTerminal(t); terminals.clear(); }
  function termPush(t, data) {
    if (!data) return;
    t.seq++;
    t.chunks.push({ seq: t.seq, data });
    t.size += data.length;
    while (t.size > OC_WR_TERM_BUFFER && t.chunks.length > 1) t.size -= t.chunks.shift().data.length;
    for (const l of t.listeners) { try { l("data", t.seq, data); } catch {} }
  }
  const termMine = (t) => !deps.tunnel || (t.tunnel || "") === deps.tunnel(); // hark-web-tunnel-fix-20261129: 终端按隧道分开
  async function createTerminal(body, opts = {}) {
    if (terminals.size >= OC_WR_MAX_TERMINALS) throw new OcWrHttpError(429, `最多同时开 ${OC_WR_MAX_TERMINALS} 个终端。`);
    const root = await resolveTarget(body.root, "");
    const shell = deps.shell?.() || ocWrDetectShell();
    let cwd = root.rootReal;
    if (typeof opts.cwd === "string" && opts.cwd) { try { if (ocWrFs.statSync(opts.cwd).isDirectory()) cwd = opts.cwd; } catch {} }
    const cols = Math.max(20, Math.min(400, Number(body.cols) || 100)), rows = Math.max(5, Math.min(200, Number(body.rows) || 30));
    const id = ocWrCrypto.randomBytes(9).toString("base64url");
    const t = { id, name: opts.name ? String(opts.name).slice(0, 80) : `${shell.name} ${++termSeq}`, shell: shell.name, cwd, chunks: [], seq: 0, size: 0, listeners: new Set(), exited: false, exitCode: void 0, pty: null, proc: null, created: now(), tunnel: deps.tunnel ? deps.tunnel() : "" };
    let ptyMod = null;
    if (body.pipes !== true) { try { ptyMod = deps.pty?.() || null; } catch (e) { log(`node-pty unavailable: ${e instanceof Error ? e.message : String(e)}`); } }
    const env = { ...process.env, TERM: ptyMod ? "xterm-256color" : "dumb", COLORTERM: ptyMod ? "truecolor" : "", ALLDE_WEB_TERMINAL: "1" };
    if (ptyMod) {
      try {
        t.pty = ptyMod.spawn(shell.file, shell.args, { name: "xterm-256color", cols, rows, cwd, env, useConpty: true });
        t.pty.onData((d) => termPush(t, d));
        t.pty.onExit((e) => { t.exited = true; t.exitCode = e?.exitCode; for (const l of t.listeners) { try { l("exit", t.seq, e?.exitCode); } catch {} } output(`终端 ${t.name} 已退出（${e?.exitCode}）`); });
      } catch (e) { log(`pty spawn failed, falling back to pipes: ${e instanceof Error ? e.message : String(e)}`); t.pty = null; ptyMod = null; }
    }
    if (!t.pty) {
      const args = shell.kind === "powershell" ? ["-NoLogo", "-NoExit", "-Command", "-"] : shell.args;
      const proc = ocWrChildProcess.spawn(shell.file, args, { cwd, env: { ...env, TERM: "dumb" }, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
      t.proc = proc;
      const { StringDecoder } = require("node:string_decoder");
      const d1 = new StringDecoder("utf8"), d2 = new StringDecoder("utf8");
      proc.stdout.on("data", (b) => termPush(t, d1.write(b)));
      proc.stderr.on("data", (b) => termPush(t, d2.write(b)));
      proc.on("error", (e) => { termPush(t, `\r\n[无法启动 ${shell.file}：${e.message}]\r\n`); });
      proc.on("exit", (code) => { t.exited = true; t.exitCode = code; for (const l of t.listeners) { try { l("exit", t.seq, code); } catch {} } output(`终端 ${t.name} 已退出（${code}）`); });
    }
    terminals.set(id, t);
    if (typeof opts.command === "string" && opts.command) { const cmd = opts.command; setTimeout(() => { try { if (t.exited) return; if (t.pty) t.pty.write(cmd + "\r"); else t.proc.stdin.write(cmd + "\n"); } catch {} }, t.pty ? 350 : 50); }
    log(`terminal ${t.name} started (${t.pty ? "pty" : "pipes"}: ${shell.file})`); output(`终端 ${t.name} 已启动：${shell.file}（${t.pty ? "伪终端" : "管道模式"}），目录 ${cwd}`);
    return t;
  }
  const termView = (t) => ({ id: t.id, name: t.name, shell: t.shell, pty: !!t.pty, exited: t.exited, exitCode: t.exitCode, cwd: t.cwd });
  function streamTerminal(request, response, t, url2) {
    securityHeaders(response, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no", Connection: "keep-alive" });
    response.writeHead(200);
    response.write(`:${" ".repeat(2048)}\nretry: 2000\n\n`);
    const sid = ocWrParseCookies(request.headers.cookie)[OC_WR_COOKIE];
    const since = Number(request.headers["last-event-id"] || url2.searchParams.get("since") || 0) || 0;
    let closed = false, lastWrite = now();
    const write = (s) => { if (!closed) { response.write(s); lastWrite = now(); } };
    const listener = (kind, seq, data) => {
      if (kind === "data") write(`id: ${seq}\nevent: data\ndata: ${JSON.stringify(data)}\n\n`);
      else write(`event: exit\ndata: ${JSON.stringify({ code: data ?? null })}\n\n`);
    };
    const timer = setInterval(() => {
      const s = sid ? sessions.get(sid) : void 0;
      if (!s || sessBad(s, handle.ocTunnel) || now() - s.created > OC_WR_ABSOLUTE_MS) { write(`event: auth\ndata: {}\n\n`); handle.end(); return; }
      s.last = now();
      if (now() - lastWrite > 14e3) write(`event: ping\ndata: {}\n\n`);
    }, 7e3);
    timer.unref?.();
    const handle = { end: () => { if (!closed) { finish(); try { response.end(); } catch {} } }, ocTunnel: t.tunnel || "" };
    const finish = () => { closed = true; clearInterval(timer); t.listeners.delete(listener); streams.delete(handle); };
    streams.add(handle);
    request.on("aborted", finish);
    response.on("close", finish);
    write(`event: hello\ndata: ${JSON.stringify(termView(t))}\n\n`);
    const first = t.chunks[0];
    if (since && first && since < first.seq - 1) write(`event: reset\ndata: {}\n\n`);
    for (const c of t.chunks) if (c.seq > since) write(`id: ${c.seq}\nevent: data\ndata: ${JSON.stringify(c.data)}\n\n`);
    if (t.exited) write(`event: exit\ndata: ${JSON.stringify({ code: t.exitCode ?? null })}\n\n`);
    t.listeners.add(listener);
  }
  async function apiTerminals(request, response, url2, method) {
    const rest = url2.pathname.slice("/web/api/terminals".length);
    if ((rest === "" || rest === "/") && method === "GET") return sendJson(response, 200, { terminals: [...terminals.values()].filter(termMine).map(termView), shell: (deps.shell?.() || ocWrDetectShell()).name });
    if ((rest === "" || rest === "/") && method === "POST") {
      checkCsrf(request);
      const t = await createTerminal(await readBody(request, 4096));
      return sendJson(response, 200, termView(t));
    }
    const m = /^\/([A-Za-z0-9_-]{8,20})\/(stream|input|resize|kill)$/.exec(rest);
    if (!m) throw new OcWrHttpError(404, "未知接口。");
    const t = terminals.get(m[1]);
    if (!t || !termMine(t)) throw new OcWrHttpError(404, "终端不存在（可能已关闭）。");
    if (m[2] === "stream" && method === "GET") return streamTerminal(request, response, t, url2);
    if (method !== "POST") throw new OcWrHttpError(405, "不支持的方法。");
    checkCsrf(request);
    const body = await readBody(request, 256 * 1024);
    if (m[2] === "input") {
      if (typeof body.data !== "string") throw new OcWrHttpError(400, "缺少输入。");
      if (t.exited) throw new OcWrHttpError(409, "终端已经退出。");
      if (t.pty) t.pty.write(body.data); else t.proc.stdin.write(body.data);
      return sendJson(response, 200, { ok: true });
    }
    if (m[2] === "resize") {
      const cols = Math.max(20, Math.min(400, Number(body.cols) || 0)), rows = Math.max(5, Math.min(200, Number(body.rows) || 0));
      if (t.pty && !t.exited) { try { t.pty.resize(cols, rows); } catch {} }
      return sendJson(response, 200, { ok: true });
    }
    if (m[2] === "kill") {
      killTerminal(t);
      terminals.delete(t.id);
      for (const l of t.listeners) { try { l("exit", t.seq, t.exitCode ?? null); } catch {} }
      return sendJson(response, 200, { ok: true });
    }
    throw new OcWrHttpError(404, "未知接口。");
  }

  // ---------------- 主题 / 文件图标 / 模型 ----------------
  let iconCache = null;
  async function apiTheme(response, url2) {
    let color = null, icons = null;
    try { color = (await deps.theme?.()) || null; } catch (e) { log(`theme read failed: ${e instanceof Error ? e.message : String(e)}`); }
    try {
      const it = await deps.iconTheme?.();
      if (it && it.json && it.extRoot) {
        iconCache = { extRoot: ocWrFs.realpathSync.native(it.extRoot) };
        const toUrl = (p) => {
          if (typeof p !== "string" || !p) return void 0;
          const abs = ocWrPath.resolve(it.baseDir, p.split("?")[0].split("#")[0]);
          if (!ocWrInside(iconCache.extRoot, abs)) return void 0;
          return "api/theme/asset?p=" + encodeURIComponent(ocWrPath.relative(iconCache.extRoot, abs).replace(/\\/g, "/"));
        };
        const defs = {};
        for (const [k, v] of Object.entries(it.json.iconDefinitions || {})) {
          if (!v || typeof v !== "object") continue;
          if (v.iconPath) { const u = toUrl(v.iconPath); if (u) defs[k] = { url: u }; }
          else if (v.fontCharacter) defs[k] = { ch: String(v.fontCharacter), color: v.fontColor, font: v.fontId, size: v.fontSize };
        }
        const fonts = (it.json.fonts || []).map((f) => ({ id: f.id, size: f.size, weight: f.weight, style: f.style, src: (f.src || []).map((s) => ({ url: toUrl(s.path), format: s.format })).filter((s) => s.url) })).filter((f) => f.id && f.src.length);
        const pick = (o) => ({ file: o.file, folder: o.folder, folderExpanded: o.folderExpanded, rootFolder: o.rootFolder, rootFolderExpanded: o.rootFolderExpanded, fileExtensions: o.fileExtensions, fileNames: o.fileNames, folderNames: o.folderNames, folderNamesExpanded: o.folderNamesExpanded, languageIds: o.languageIds });
        icons = { name: it.name, defs, fonts, ...pick(it.json), light: it.json.light ? pick(it.json.light) : void 0, langByExt: it.langByExt || {}, langByName: it.langByName || {}, hidesExplorerArrows: it.json.hidesExplorerArrows === true };
      }
    } catch (e) { log(`icon theme read failed: ${e instanceof Error ? e.message : String(e)}`); }
    let vars = null;
    try {
      const wb = workbenchStyle();
      if (wb) vars = ocWrResolveColors(wb.parsed, color && color.kind === "light" ? "light" : color && color.kind === "hc-dark" ? "hcDark" : color && color.kind === "hc-light" ? "hcLight" : "dark", (color && color.colors) || {});
    } catch (e) { log(`workbench colors failed: ${e instanceof Error ? e.message : String(e)}`); }
    return sendJson(response, 200, { color, icons, vars, fonts: (deps.fonts && deps.fonts()) || null });
  }
  function serveThemeAsset(response, url2, method) {
    if (!iconCache) throw new OcWrHttpError(404, "图标主题还没有加载。");
    const rel = String(url2.searchParams.get("p") || "");
    if (!rel || rel.includes("\0")) throw new OcWrHttpError(400, "路径无效。");
    const abs = ocWrPath.resolve(iconCache.extRoot, rel);
    const type = OC_WR_ASSET_TYPES[ocWrPath.extname(abs).toLowerCase()];
    if (!type || !ocWrInside(iconCache.extRoot, abs)) throw new OcWrHttpError(403, "不允许的文件。");
    let real;
    try { real = ocWrFs.realpathSync.native(abs); } catch { throw new OcWrHttpError(404, "文件不存在。"); }
    if (!ocWrInside(iconCache.extRoot, real)) throw new OcWrHttpError(403, "不允许的文件。");
    const st = ocWrFs.statSync(real);
    if (!st.isFile() || st.size > 4 * 1024 * 1024) throw new OcWrHttpError(413, "文件太大。");
    const body = ocWrFs.readFileSync(real);
    securityHeaders(response, { "Content-Type": type, "Cache-Control": "private, max-age=3600", "Content-Length": String(body.length), "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
    response.writeHead(200);
    response.end(method === "HEAD" ? void 0 : body);
  }
  function cleanModel(m, session) {
    if (!m || typeof m !== "object") return void 0;
    requireModelSelection(session);
    const vendor = typeof m.vendor === "string" ? m.vendor.slice(0, 200) : "", id = typeof m.id === "string" ? m.id.slice(0, 300) : "";
    return vendor && id ? { vendor, id } : void 0;
  }

  // ---------------- webui-parity：应用自带的工作台样式（只读 + 磁盘缓存，避免首次访问阻塞主线程扫描 40 MB） ----------------
  let wbCache = null;
  function workbenchStyle() {
    const appRoot = deps.appRoot?.();
    if (!appRoot) return null;
    const js = ocWrPath.join(appRoot, "out", "vs", "workbench", "workbench.desktop.main.js");
    let st;
    try { st = ocWrFs.statSync(js); } catch { return null; }
    const sig = st.mtimeMs + ":" + st.size;
    if (wbCache && wbCache.sig === sig) return wbCache;
    const cacheDir = typeof deps.cacheDir === "function" ? deps.cacheDir() : "";
    const cacheFile = cacheDir ? ocWrPath.join(cacheDir, "wb-style-" + ocWrCrypto.createHash("md5").update(js.toLowerCase() + "|" + sig).digest("hex").slice(0, 16) + ".json") : "";
    if (cacheFile) {
      try {
        const d = JSON.parse(ocWrFs.readFileSync(cacheFile, "utf8"));
        if (d && d.sig === sig && Array.isArray(d.colors)) {
          wbCache = {
            sig,
            parsed: { colors: new Map(d.colors), varToColor: new Map(d.varToColor || []), sizes: new Map(d.sizes || []), codicons: new Map(d.codicons || []), iconAlias: new Map(d.iconAlias || []), injected: Array.isArray(d.injected) ? d.injected : [] },
            runtimeCss: null
          };
          return wbCache;
        }
      } catch {}
    }
    const parsed = ocWrParseWorkbenchBundle(ocWrFs.readFileSync(js, "utf8"));
    wbCache = { sig, parsed, runtimeCss: null };
    if (cacheFile) {
      try {
        ocWrFs.mkdirSync(cacheDir, { recursive: true });
        for (const n of ocWrFs.readdirSync(cacheDir)) if (n.startsWith("wb-style-") && n !== ocWrPath.basename(cacheFile)) { try { ocWrFs.rmSync(ocWrPath.join(cacheDir, n), { force: true }); } catch {} }
        ocWrFs.writeFileSync(cacheFile, JSON.stringify({ sig, colors: [...parsed.colors], varToColor: [...parsed.varToColor], sizes: [...parsed.sizes], codicons: [...parsed.codicons], iconAlias: [...parsed.iconAlias], injected: parsed.injected }));
      } catch {}
    }
    log(`workbench style: ${parsed.colors.size} colors, ${parsed.sizes.size} sizes, ${parsed.codicons.size} codicons, ${parsed.injected.length} injected css`);
    return wbCache;
  }
  const vendorZip = new Map();
  function sendVendor(request, response, method, type, body, key, extraHeaders) {
    let hit = vendorZip.get(key);
    if (!hit || hit.src !== body) {
      hit = { src: body, etag: '"' + ocWrCrypto.createHash("md5").update(body).digest("hex").slice(0, 16) + '"', gz: null, br: null };
      vendorZip.set(key, hit);
    }
    const etag = (extraHeaders && extraHeaders.ETag) || hit.etag;
    const baseHeaders = { "Content-Type": type, "Cache-Control": "private, max-age=86400", ETag: etag, "Content-Security-Policy": "default-src 'none'; sandbox", Vary: "Accept-Encoding", ...(extraHeaders || {}) };
    if (String(request.headers["if-none-match"] || "").split(",").map((x) => x.trim().replace(/^W\//, "")).includes(etag)) {
      securityHeaders(response, baseHeaders);
      response.writeHead(304);
      response.end();
      return;
    }
    let out = body;
    let enc = "";
    if (/^(text|application\/javascript|application\/json|image\/svg)/.test(type) && body.length > 1024) {
      enc = ocWrPickEnc(request.headers["accept-encoding"]);
      if (enc === "br") { if (!hit.br) hit.br = ocWrZlib.brotliCompressSync(body, OC_WR_BR_OPTS); out = hit.br; }
      else if (enc === "gzip") { if (!hit.gz) hit.gz = ocWrZlib.gzipSync(body, { level: 6 }); out = hit.gz; }
    }
    securityHeaders(response, { ...baseHeaders, "Content-Length": String(out.length), ...(enc ? { "Content-Encoding": enc } : {}) });
    response.writeHead(200);
    response.end(method === "HEAD" ? void 0 : out);
  }
  const vendorFiles = new Map();
  function readVendor(abs, max) {
    const st = ocWrFs.statSync(abs);
    if (!st.isFile() || st.size > max) throw new OcWrHttpError(404, "文件不存在。");
    const hit = vendorFiles.get(abs);
    if (hit && hit.sig === st.mtimeMs + ":" + st.size) return hit.body;
    const body = ocWrFs.readFileSync(abs);
    vendorFiles.set(abs, { sig: st.mtimeMs + ":" + st.size, body });
    return body;
  }
  function serveVendor(request, response, name, method) {
    if (method !== "GET" && method !== "HEAD") throw new OcWrHttpError(405, "不支持的方法。");
    const appRoot = deps.appRoot?.();
    if (!appRoot) throw new OcWrHttpError(404, "文件不存在。");
    const out = ocWrPath.join(appRoot, "out");
    try {
      if (name === "wb/vs/workbench/workbench.desktop.main.css") return sendVendor(request, response, method, "text/css; charset=utf-8", readVendor(ocWrPath.join(out, "vs", "workbench", "workbench.desktop.main.css"), 16 * 1024 * 1024), name);
      let m = /^wb\/media\/([a-z0-9][a-z0-9._-]*\.(svg|png|ttf))$/i.exec(name);
      if (m) return sendVendor(request, response, method, OC_WR_ASSET_TYPES["." + m[2].toLowerCase()], readVendor(ocWrPath.join(out, "media", m[1]), 4 * 1024 * 1024), name);
      if (name === "oc-runtime.css") {
        const wb = workbenchStyle();
        if (!wb) throw new OcWrHttpError(404, "文件不存在。");
        if (!wb.runtimeCss) wb.runtimeCss = Buffer.from(ocWrRuntimeCss(wb.parsed) + '\n@font-face { font-family: "allde-icons"; font-display: block; src: url("oc-icons.woff") format("woff"); }\n.codicon.codicon-allde-work:before { content: "\\e001"; font-family: "allde-icons" !important; }\n.codicon.codicon-allde-automations:before { content: "\\e002"; font-family: "allde-icons" !important; }\n', "utf8");
        return sendVendor(request, response, method, "text/css; charset=utf-8", wb.runtimeCss, name);
      }
      if (name === "oc-icons.woff") {
        const ext = deps.extensionRoot?.();
        if (!ext) throw new OcWrHttpError(404, "文件不存在。");
        return sendVendor(request, response, method, "font/woff", readVendor(ocWrPath.join(ext, "media", "task-workbench", "icons", "allde-icons.woff"), 1024 * 1024), name);
      }
    } catch (e) {
      if (e instanceof OcWrHttpError) throw e;
      if (e && (e.code === "ENOENT" || e.code === "ENOTDIR")) throw new OcWrHttpError(404, "文件不存在。");
      throw e;
    }
    throw new OcWrHttpError(404, "文件不存在。");
  }

  // ---------------- webui-live-fix r4：电脑上的 webview 页面 → 网页端 iframe（消息双向转发） ----------------
  const OC_WR_WV_TYPES = { ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".map": "application/json; charset=utf-8", ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8" };
  const wvList = () => (deps.webviews && deps.webviews.list instanceof Map ? deps.webviews.list : new Map());
  const wvTitle = (e) => { try { return String(e.holder?.title || ""); } catch { return ""; } };
  const wvView = (e) => {
    let active = false, visible = false;
    try { active = e.holder?.active === true; visible = e.holder?.visible === true; } catch {}
    return { id: e.id, kind: e.kind, viewType: e.viewType, title: wvTitle(e), active, visible, doc: "wv/" + e.token + "/doc", seq: e.seq, listeners: e.listeners.size };
  };
  function wvByToken(token) { for (const e of wvList().values()) if (!e.disposed && e.token.length === token.length && ocWrSafeEqual(e.token, token)) return e; return void 0; }
  function wvById(id) { const e = wvList().get(id); if (!e || e.disposed) throw new OcWrHttpError(404, "这个页面在电脑上已经关闭。"); return e; }
  function wvHtmlSig(e) { let h = ""; try { h = String(e.webview.html || ""); } catch {} return ocWrCrypto.createHash("sha1").update(h).digest("base64url").slice(0, 16); }
  // 资源只能来自该 webview 的 localResourceRoots（没设时用扩展目录），realpath 复查
  function serveWebviewResource(request, response, entry, relEnc, method) {
    if (method !== "GET" && method !== "HEAD") throw new OcWrHttpError(405, "不支持的方法。");
    let rel;
    try { rel = decodeURIComponent(relEnc.split(/[?#]/)[0]); } catch { throw new OcWrHttpError(400, "路径无效。"); }
    if (!rel || rel.includes("\0")) throw new OcWrHttpError(400, "路径无效。");
    const abs = ocWrPath.resolve(/^[a-z]:/i.test(rel) ? rel : "/" + rel.replace(/^\/+/, ""));
    const roots = [];
    try { for (const u of entry.webview.options?.localResourceRoots || []) if (u && u.fsPath) roots.push(u.fsPath); } catch {}
    if (!roots.length) { const ext = deps.extensionRoot?.(); if (ext) roots.push(ext); }
    let real;
    try { real = ocWrFs.realpathSync.native(abs); } catch { throw new OcWrHttpError(404, "文件不存在。"); }
    const ok = roots.some((r) => { try { return ocWrInside(ocWrFs.realpathSync.native(r), real); } catch { return false; } });
    if (!ok) throw new OcWrHttpError(403, "不允许的文件。");
    const type = OC_WR_WV_TYPES[ocWrPath.extname(real).toLowerCase()] || "application/octet-stream";
    const st = ocWrFs.statSync(real);
    if (!st.isFile() || st.size > 32 * 1024 * 1024) throw new OcWrHttpError(404, "文件不存在。");
    const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const head = { "Content-Type": type, "Cache-Control": "private, max-age=300", ETag: etag, "Cross-Origin-Resource-Policy": "cross-origin", "Access-Control-Allow-Origin": "*", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:" };
    if (request.headers["if-none-match"] === etag) { securityHeaders(response, head); response.writeHead(304); response.end(); return; }
    const body = readVendor(real, 32 * 1024 * 1024);
    sendVendor(request, response, method, type, body, "wv:" + real, head);
  }
  let wvThemeCache = { at: 0, value: null };
  async function wvTheme() {
    if (wvThemeCache.value && now() - wvThemeCache.at < 3e4) return wvThemeCache.value;
    let color = null, vars = null;
    try { color = (await deps.theme?.()) || null; } catch {}
    try { const wb = workbenchStyle(); if (wb) vars = ocWrResolveColors(wb.parsed, color && color.kind === "light" ? "light" : color && color.kind === "hc-dark" ? "hcDark" : color && color.kind === "hc-light" ? "hcLight" : "dark", (color && color.colors) || {}); } catch {}
    let fonts = {};
    try { fonts = (deps.fonts && deps.fonts()) || {}; } catch {}
    wvThemeCache = { at: now(), value: { kind: color?.kind || "dark", themeName: color?.name || "", vars: vars || {}, editorFont: fonts.editorFamily, editorSize: fonts.editorSize } };
    return wvThemeCache.value;
  }
  async function serveWebviewDoc(request, response, entry, method) {
    OC_WR_WV.markActive?.();
    if (method !== "GET" && method !== "HEAD") throw new OcWrHttpError(405, "不支持的方法。");
    let html = "";
    try { html = String(entry.webview.html || ""); } catch {}
    const doc = ocWrWebviewDoc(html, { ...(await wvTheme()), state: entry.webState });
    const body = Buffer.from(doc.html, "utf8");
    const host = String(request.headers.host || "").replace(/[^\w.:\[\]-]/g, "");
    const self = host ? ` http://${host} https://${host}` : "";
    const script = doc.nonce ? `'nonce-${doc.nonce}'` : "'unsafe-inline'";
    securityHeaders(response, {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Length": String(body.length), "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": `default-src 'none'; img-src 'self'${self} data: blob: https:; media-src 'self'${self} data: blob:; font-src 'self'${self} data:; style-src 'self'${self} 'unsafe-inline'; script-src ${script} 'self'${self}; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox allow-scripts allow-forms allow-modals allow-popups allow-downloads`
    });
    response.writeHead(200);
    response.end(method === "HEAD" ? void 0 : body);
  }
  async function apiWebviews(request, response, url2, method, session) {
    OC_WR_WV.markActive?.();
    const rest = url2.pathname.slice("/web/api/webviews".length);
    if ((rest === "" || rest === "/") && method === "GET") return sendJson(response, 200, { supported: !!deps.webviews, webviews: [...wvList().values()].filter((e) => !e.disposed && visibleWebview(session, e)).map(wvView) });
    const m = /^\/([a-f0-9]{18})\/(post|state|events)$/.exec(rest);
    if (!m) throw new OcWrHttpError(404, "未知接口。");
    const entry = wvById(m[1]);
    if (!visibleWebview(session, entry)) throw new OcWrHttpError(403, "没有模型提供商管理权限。");
    if (m[2] === "post" && method === "POST") {
      checkCsrf(request);
      const body = await readBody(request, 8 * 1024 * 1024);
      const msg = body.message;
      let n = 0;
      for (const rec of [...entry.listeners]) {
        try { const r = rec.listener.call(rec.thisArg, msg); n++; if (r && typeof r.catch === "function") r.catch((e) => log(`webview ${entry.viewType} handler: ${e instanceof Error ? e.message : String(e)}`)); } catch (e) { log(`webview ${entry.viewType} handler: ${e instanceof Error ? e.message : String(e)}`); }
      }
      return sendJson(response, 200, { ok: true, delivered: n });
    }
    if (m[2] === "state" && method === "POST") {
      checkCsrf(request);
      const body = await readBody(request, 2 * 1024 * 1024);
      entry.webState = body.state;
      return sendJson(response, 200, { ok: true });
    }
    if (m[2] === "events" && method === "GET") {
      const since = Math.max(0, Number(url2.searchParams.get("since") || 0) || 0);
      const wait = Math.min(25e3, Math.max(0, Number(url2.searchParams.get("wait") || 25e3) || 0));
      const sig0 = url2.searchParams.get("sig") || "";
      const ready = () => entry.disposed || entry.seq > since || since > entry.seq || (sig0 && wvHtmlSig(entry) !== sig0);
      if (!ready() && wait > 0) {
        await new Promise((resolve) => {
          let done = false;
          const fin = () => { if (done) return; done = true; clearTimeout(t); clearInterval(iv); entry.waiters.delete(fin); resolve(); };
          const t = setTimeout(fin, wait);
          // html 被替换（页面重建）没有事件：每 2 秒比一次签名
          const iv = setInterval(() => { if (sig0 && wvHtmlSig(entry) !== sig0) fin(); }, 2e3);
          entry.waiters.add(fin);
          request.on("close", fin);
        });
      }
      if (response.destroyed || response.writableEnded) return;
      const evs = since > entry.seq ? entry.events : entry.events.filter((e) => e.seq > since);
      const gap = since < entry.seq && (entry.events[0]?.seq || entry.seq + 1) > since + 1;
      return sendJson(response, 200, { seq: entry.seq, events: evs.map((e) => e.m), gap, disposed: !!entry.disposed, sig: wvHtmlSig(entry) });
    }
    throw new OcWrHttpError(405, "不支持的方法。");
  }

  // ---------------- webui-ide-20261124：设置 / 键盘快捷方式 / 任务 / 运行和调试（网页端直接用，走 vscode API） ----------------
  async function apiIde(request, response, url2, method, session) {
    const ide = deps.ide;
    if (!ide) throw new OcWrHttpError(503, "电脑上的接口不可用。");
    const op = url2.pathname.slice("/web/api/ide/".length);
    const q = url2.searchParams;
    const lim = Math.max(1, Math.min(2000, Number(q.get("limit")) || 300));
    const rootsReal = async () => { const out = []; for (const r of await rootsList()) { try { out.push(ocWrFs.realpathSync.native(r.path)); } catch { out.push(null); } } return out; };
    const toRel = (rr, fsPath) => {
      if (!fsPath) return { root: -1, path: "" };
      let fp = fsPath; try { fp = ocWrFs.realpathSync.native(fsPath); } catch {}
      for (let i = 0; i < rr.length; i++) if (rr[i] && ocWrInside(rr[i], fp)) return { root: i, path: ocWrPath.relative(rr[i], fp).split(ocWrPath.sep).join("/") };
      return { root: -1, path: fsPath };
    };
    const wrap = async (fn) => { try { return await fn(); } catch (e) { if (e instanceof OcWrHttpError) throw e; throw new OcWrHttpError(500, e instanceof Error ? e.message : String(e)); } };
    if (method === "GET") {
      if (op === "settings") return sendJson(response, 200, await wrap(() => ide.settings(String(q.get("q") || ""), lim)));
      if (op === "keybindings") return sendJson(response, 200, await wrap(() => ide.keybindings(String(q.get("q") || ""), lim)));
      if (op === "tasks") return sendJson(response, 200, await wrap(() => ide.tasks()));
      if (op === "debug") {
        const st = await wrap(() => ide.debugState(Number(q.get("since")) || 0));
        const rr = await rootsReal();
        st.breakpoints = (st.breakpoints || []).map((b) => { const { fsPath, ...rest } = b; return { ...rest, ...toRel(rr, fsPath) }; });
        if (st.focus && st.focus.fsPath) { const { fsPath, ...rest } = st.focus; st.focus = { ...rest, ...toRel(rr, fsPath) }; }
        return sendJson(response, 200, st);
      }
      if (op === "debug/stack") {
        const st = await wrap(() => ide.debugStack(String(q.get("session") || "")));
        const rr = await rootsReal();
        for (const th of st.threads || []) th.frames = (th.frames || []).map((f) => { const { fsPath, ...rest } = f; return { ...rest, ...toRel(rr, fsPath) }; });
        return sendJson(response, 200, st);
      }
      if (op === "prompts") return sendJson(response, 200, await wrap(() => ide.prompts(Number(q.get("since")) || 0, Number(q.get("notes")) || 0, Math.max(0, Math.min(25e3, Number(q.get("wait")) || 0)))));
      if (op === "chatmenu") { if (!deps.chat || !deps.chat.menu) throw new OcWrHttpError(503, "电脑上的命令接口不可用。"); const { resource } = await sessionTarget(q.get("key")); return sendJson(response, 200, await wrap(() => deps.chat.menu({ which: "permission", sessionResource: resource }))); }
      if (op === "commands") return sendJson(response, 200, await wrap(() => ide.commands()));
      if (op === "debug/variables") return sendJson(response, 200, await wrap(() => ide.debugVariables(String(q.get("session") || ""), Number(q.get("ref")) || 0)));
      throw new OcWrHttpError(404, "未知接口。");
    }
    if (method !== "POST") throw new OcWrHttpError(405, "不支持的方法。");
    checkCsrf(request);
    const body = await readBody(request, 256 * 1024);
    if (op === "chatmenu") { if (!deps.chat || !deps.chat.menu) throw new OcWrHttpError(503, "电脑上的命令接口不可用。"); const { resource } = await sessionTarget(body.key); const r = await wrap(() => deps.chat.menu({ which: "permission", sessionResource: resource, action: "run", id: String(body.id || "").slice(0, 300) })); ctlBust(); return sendJson(response, 200, r); }
    if (op === "prompts/answer") return sendJson(response, 200, await wrap(() => ide.answerPrompt(String(body.id || ""), { cancel: body.cancel === true, picks: Array.isArray(body.picks) ? body.picks.slice(0, 500) : void 0, value: typeof body.value === "string" ? body.value.slice(0, 1e5) : void 0, button: body.button, typing: body.typing === true })));
    if (op === "command") {
      const id = String(body.id || "");
      if (!/^[A-Za-z0-9_.\-:]{1,200}$/.test(id)) throw new OcWrHttpError(400, "命令名不对。");
      checkProviderCommand(session, id);
      return sendJson(response, 200, await wrap(() => ide.runCommand(id, OC_WR_DESK_COMMANDS.has(id))));
    }
    if (op === "settings/set") {
      const key = String(body.key || "");
      if (!/^[A-Za-z0-9_.\-\[\]@ ]{1,200}$/.test(key)) throw new OcWrHttpError(400, "设置名不对。");
      await wrap(() => ide.setSetting(key, body.value, body.target === "workspace", body.remove === true));
      log(`setting ${key} ${body.remove === true ? "reset" : "updated"} (${body.target === "workspace" ? "workspace" : "user"})`);
      return sendJson(response, 200, { ok: true });
    }
    if (op === "keybindings/set") { await wrap(() => ide.setKeybinding(body)); return sendJson(response, 200, { ok: true }); }
    if (op === "tasks/run") {
      const id = String(body.id || "");
      if (body.desk !== true) {
        const c = await wrap(() => ide.taskCommand(id));
        if (c && c.command) {
          const t = await createTerminal({ root: body.root ?? 0, cols: body.cols, rows: body.rows }, { cwd: c.cwd, name: "任务: " + c.name, command: c.command });
          log(`task ${c.name} started in web terminal`);
          return sendJson(response, 200, { terminal: termView(t) });
        }
      }
      await wrap(() => ide.runTask(id));
      return sendJson(response, 200, { desk: true });
    }
    if (op === "tasks/terminate") { await wrap(() => ide.terminateTask(String(body.id || ""))); return sendJson(response, 200, { ok: true }); }
    if (op === "debug/start") { await wrap(() => ide.debugStart(String(body.name || ""), Number(body.folder) || 0, body.noDebug === true)); return sendJson(response, 200, { ok: true }); }
    if (op === "debug/control") { await wrap(() => ide.debugControl(String(body.action || ""), String(body.session || ""))); return sendJson(response, 200, { ok: true }); }
    if (op === "debug/focus") { await wrap(() => ide.debugFocus(String(body.session || ""), Number(body.frameId) || 0)); return sendJson(response, 200, { ok: true }); }
    if (op === "debug/breakpoint") {
      const action = String(body.action || "toggle");
      if (action === "clear") { await wrap(() => ide.breakpoint({ action })); return sendJson(response, 200, { ok: true }); }
      if (action === "remove" || action === "enable" || action === "condition") { await wrap(() => ide.breakpoint({ action, id: String(body.id || ""), enabled: body.enabled === true, condition: typeof body.condition === "string" ? body.condition : "" })); return sendJson(response, 200, { ok: true }); }
      const target = await resolveTarget(body.root, body.path);
      const line = Math.max(1, Math.floor(Number(body.line) || 0));
      await wrap(() => ide.breakpoint({ action: "toggle", fsPath: target.real, line }));
      return sendJson(response, 200, { ok: true });
    }
    if (op === "debug/evaluate") {
      const expr = String(body.expression || "");
      if (!expr) throw new OcWrHttpError(400, "缺少表达式。");
      return sendJson(response, 200, await wrap(() => ide.debugEvaluate(expr, String(body.session || ""), Number(body.frameId) || 0)));
    }
    throw new OcWrHttpError(404, "未知接口。");
  }

  // ---- hark-web-desktop：电脑画面查看与远程操控（直接操控 / 叫 AI 操控） ----
  async function apiDesktop(request, response, url2, method, session) {
    const sub = url2.pathname.slice("/web/api/desktop".length).replace(/^\/+/, "");
    const desk = deps.desktop;
    const canView = ocWrHasPerm(deps, session, "desktop.view");
    const canControl = ocWrHasPerm(deps, session, "desktop.control");
    if ((sub === "" || sub === "status") && method === "GET") {
      if (!desk || !desk.status) return sendJson(response, 200, { ok: true, supported: false, canView, canControl, error: "当前环境不支持电脑画面。" });
      const st = await desk.status();
      return sendJson(response, 200, { ok: true, supported: st?.supported !== false, ...(st || {}), canView, canControl });
    }
    if (sub === "screen" && method === "GET") {
      if (!desk || !desk.capture) throw new OcWrHttpError(503, "电脑画面采集不可用。");
      const monitor = String(url2.searchParams.get("monitor") || "primary").slice(0, 64);
      const maxWidth = Math.max(320, Math.min(3840, Number(url2.searchParams.get("maxWidth") || url2.searchParams.get("max_width") || 1280) || 1280));
      const quality = Math.max(25, Math.min(95, Number(url2.searchParams.get("quality") || 72) || 72));
      const cursor = url2.searchParams.get("cursor") !== "0";
      const frame = await desk.capture({ monitor, maxWidth, quality, cursor });
      if (response.destroyed) return;
      if (!ocWrHasPerm(deps, session, "desktop.view")) throw new OcWrHttpError(403, "没有「查看电脑」权限。", { perm: "desktop.view" });
      if (!frame || !frame.buffer) throw new OcWrHttpError(503, frame?.error || "获取电脑画面失败。");
      const meta = {
        monitor: frame.monitor || monitor,
        x: Number(frame.x) || 0,
        y: Number(frame.y) || 0,
        width: Number(frame.width) || 0,
        height: Number(frame.height) || 0,
        imgW: Number(frame.imgW) || 0,
        imgH: Number(frame.imgH) || 0,
        cursorX: Number(frame.cursorX) || 0,
        cursorY: Number(frame.cursorY) || 0,
        foreground: String(frame.foreground || "").slice(0, 160),
        monitors: Array.isArray(frame.monitors) ? frame.monitors : [],
        canControl
      };
      securityHeaders(response, {
        "Content-Type": "image/jpeg",
        "Content-Length": String(frame.buffer.length),
        "Cache-Control": "no-store",
        "X-OC-Screen-Meta": encodeURIComponent(JSON.stringify(meta))
      });
      response.writeHead(200);
      response.end(frame.buffer);
      return;
    }
    if (sub === "windows" && method === "GET") {
      if (!desk || !desk.windows) return sendJson(response, 200, { ok: true, windows: [] });
      const list = await desk.windows();
      return sendJson(response, 200, { ok: true, windows: Array.isArray(list) ? list : [] });
    }
    if (sub === "input" && method === "POST") {
      checkCsrf(request);
      if (!desk || !desk.input) throw new OcWrHttpError(503, "电脑远程操控不可用。");
      const body = await readBody(request, 65536);
      const act = String(body.action || "").trim().toLowerCase();
      const allowed = new Set(["move", "click", "down", "up", "drag", "scroll", "type", "shortcut", "key", "switch_window"]);
      if (!allowed.has(act)) throw new OcWrHttpError(400, "不支持的操控动作：" + act);
      if (!ocWrHasPerm(deps, session, "desktop.control")) throw new OcWrHttpError(403, "没有「控制电脑」权限。", { perm: "desktop.control" });
      const res = await desk.input({ ...body, action: act });
      if (res && res.ok === false) throw new OcWrHttpError(500, res.error || "操控电脑失败。");
      return sendJson(response, 200, { ok: true });
    }
    if (sub === "temporary" && method === "POST") return viewerChat(request, response, session);
    throw new OcWrHttpError(404, "未知接口。");
  }

  async function route(request, response, url2) {
    const method = request.method || "GET";
    const p = url2.pathname;
    if (p === "/web") {
      securityHeaders(response, { Location: "/web/", "Cache-Control": "no-store" });
      response.writeHead(302);
      response.end();
      return;
    }
    // webui-live-fix r4：webview 页面的资源（iframe 是不同源的 sandbox，不带 cookie；靠每个页面独有的随机令牌）
    let wvm = /^\/web\/wv\/([A-Za-z0-9_-]{32})\/r\/(.+)$/.exec(p);
    if (wvm) {
      const entry = wvByToken(wvm[1]);
      if (!entry) throw new OcWrHttpError(404, "页面不存在。");
      return serveWebviewResource(request, response, entry, wvm[2], method);
    }
    if (!p.startsWith("/web/api/") && !p.startsWith("/web/vendor/") && !p.startsWith("/web/wv/")) {
      if (method !== "GET" && method !== "HEAD") throw new OcWrHttpError(405, "不支持的方法。");
      const name = p === "/web/" ? "index.html" : p.slice("/web/".length);
      if (!/^[a-z0-9.-]+$/.test(name) || !serveStatic(response, name, method, request)) throw new OcWrHttpError(404, "页面不存在。");
      return;
    }
    if (p === "/web/api/login" && method === "POST") {
      checkCsrf(request);
      const ip = ocWrClientIp(request);
      const wait = loginBlocked(ip);
      if (wait > 0) throw new OcWrHttpError(429, `尝试次数过多，请 ${Math.ceil(wait / 60)} 分钟后再试。`, { retryAfter: wait });
      const body = await readBody(request, 4096);
      const expected = ocWrNormalizePassword(deps.getPassword());
      const given = ocWrNormalizePassword(body.password);
      let acct = null;
      if (!expected || !given || !ocWrSafeEqual(expected, given)) acct = given && deps.access ? deps.access.byPassword(given) : null;
      if (!acct && (!expected || !given || !ocWrSafeEqual(expected, given))) {
        recordFailure(ip);
        log(`login failed from ${ip}`);
        throw new OcWrHttpError(401, "访问密码不对。");
      }
      failures.delete(failKey(ip));
      const sid = ocWrCrypto.randomBytes(32).toString("base64url");
      const t = now();
      sessions.set(sid, { created: t, last: t, pwVersion: deps.passwordVersion(), ip, acct: acct ? acct.id : "", apv: acct ? Number(acct.pv) || 0 : 0, tunnel: deps.tunnel ? deps.tunnel() : "" });
      while (sessions.size > OC_WR_MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
      log(`login ok from ${ip}${acct ? ` (account ${acct.name})` : ""}`);
      const isHttpsReq = Boolean(request.socket?.encrypted) || String(request.headers["x-forwarded-proto"] || "").toLowerCase() === "https";
      const secure = (ocWrIsLocalHost(request) || !isHttpsReq) ? "" : "; Secure";
      return sendJson(response, 200, { ok: true }, { "Set-Cookie": `${OC_WR_COOKIE}=${sid}; Path=/web/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(OC_WR_ABSOLUTE_MS / 1e3)}${secure}` });
    }
    let session = sessionOf(request);
    // webui-live-fix r3：本机直连免密码且固定拥有完整权限 —— 自动签发/升级为 local 会话 cookie，远程 / 隧道访问不受影响
    const direct = ocWrIsDirectLocal(request);
    if (direct && (!session || !session.local) && p !== "/web/api/logout") {
      const sid = ocWrCrypto.randomBytes(32).toString("base64url");
      const t = now();
      sessions.set(sid, { created: t, last: t, pwVersion: deps.passwordVersion(), ip: "local", local: true, tunnel: deps.tunnel ? deps.tunnel() : "" });
      while (sessions.size > OC_WR_MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
      response.setHeader("Set-Cookie", `${OC_WR_COOKIE}=${sid}; Path=/web/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(OC_WR_ABSOLUTE_MS / 1e3)}`);
      session = { sid, created: t, last: t, local: true };
    }
    if (p === "/web/api/logout" && method === "POST") {
      checkCsrf(request);
      if (session) {
        sessions.delete(session.sid);
        for (const [id, item] of viewerChats) if (item.sid === session.sid) releaseViewer(id);
      }
      return sendJson(response, 200, { ok: true }, { "Set-Cookie": `${OC_WR_COOKIE}=; Path=/web/; HttpOnly; SameSite=Strict; Max-Age=0` });
    }
    if (!session) throw new OcWrHttpError(401, "请先登录。", { login: true });
    const needPerm = ocWrNeedPerm(p, method);
    if (needPerm && !ocWrHasPerm(deps, session, needPerm)) throw new OcWrHttpError(403, `这个访问账号没有「${OC_WR_PERM_LABEL[needPerm] || needPerm}」权限。`, { perm: needPerm });
    if (p.startsWith("/web/vendor/")) return serveVendor(request, response, p.slice("/web/vendor/".length), method);
    wvm = /^\/web\/wv\/([A-Za-z0-9_-]{32})\/doc$/.exec(p);
    if (wvm) {
      const entry = wvByToken(wvm[1]);
      if (!entry) throw new OcWrHttpError(404, "这个页面在电脑上已经关闭。");
      if (!visibleWebview(session, entry)) throw new OcWrHttpError(403, "没有模型提供商管理权限。");
      return serveWebviewDoc(request, response, entry, method);
    }
    if (p.startsWith("/web/wv/")) throw new OcWrHttpError(404, "页面不存在。");
    if (p === "/web/api/webviews" || p.startsWith("/web/api/webviews/")) return apiWebviews(request, response, url2, method, session);
    if (p === "/web/api/bridge" || p.startsWith("/web/api/bridge/")) throw new OcWrHttpError(404, "未知接口。");
    if (p === "/web/api/asr/loopback" && method === "POST") {
      checkCsrf(request);
      const ocLbHttp = process.getBuiltinModule ? process.getBuiltinModule("node:http") : require("node:http");
      const lbBase = String(process.env.ALLDE_SEE_NOW_ASR_BASE_URL || "http://127.0.0.1:8765/v1").replace(/\/+$/, "");
      await ocEnsureLocalAsr({ baseUrl: lbBase }).catch((e) => { throw new OcWrHttpError(502, e instanceof Error ? e.message : String(e)); });
      const lb = await new Promise((resolve3, reject) => {
        const req = ocLbHttp.request(new URL(lbBase + "/loopback/start-cancellable"), { method: "POST", timeout: 15000, headers: { "content-length": "0" } }, (res) => {
          const parts = []; res.on("data", (c) => parts.push(c));
          res.on("end", () => { try { resolve3(JSON.parse(Buffer.concat(parts).toString("utf8"))); } catch (e) { reject(new OcWrHttpError(502, "电脑声音录制启动失败")); } });
        });
        req.on("timeout", () => req.destroy(new Error("超时")));
        req.on("error", (e) => reject(new OcWrHttpError(502, "连不上语音识别服务：" + (e && e.message || e))));
        req.end();
      });
      if (lb && lb.id && /^[a-f0-9]{32}$/.test(String(lb.id))) {
        response.once("close", () => {
          if (!response.writableFinished) {
            try { const r2 = ocLbHttp.request(new URL(lbBase + "/loopback/" + lb.id + "/cancel"), { method: "POST", timeout: 4000, headers: { "content-length": "0" } }, (r3) => r3.resume()); r2.on("error", () => {}); r2.end(); } catch {}
          }
        });
      }
      return sendJson(response, 200, lb);
    }
    if (p === "/web/api/asr" && method === "POST") {
      checkCsrf(request);
      const ocAsrHttp = process.getBuiltinModule ? process.getBuiltinModule("node:http") : require("node:http");
      const ocAsrHttps = process.getBuiltinModule ? process.getBuiltinModule("node:https") : require("node:https");
      const audio = await new Promise((resolve3, reject) => {
        let total = 0; const chunks = [];
        request.on("data", (c) => { total += c.length; if (total > 25 * 1024 * 1024) { reject(new OcWrHttpError(413, "录音太长了。")); request.destroy(); return; } chunks.push(c); });
        request.on("end", () => resolve3(Buffer.concat(chunks)));
        request.on("error", reject);
      });
      const env = process.env;
      const qp = (k) => { try { return String(url2.searchParams.get(k) || ""); } catch { return ""; } };
      const qLang = qp("lang").replace(/[^a-zA-Z-]/g, "");
      const qSource = ["mic", "mix", "system"].includes(qp("source")) ? qp("source") : "mic";
      const qLoop = qp("loop").replace(/[^a-f0-9]/g, "");
      const hasLoop = !!qLoop && (qSource === "mix" || qSource === "system");
      if (!audio.length && !(qSource === "system" && hasLoop)) throw new OcWrHttpError(400, "没有收到录音。");
      const base = String(env.ALLDE_SEE_NOW_ASR_BASE_URL || "http://127.0.0.1:8765/v1").replace(/\/+$/, "");
      if (!hasLoop) {
        await ocEnsureLocalAsr({ baseUrl: base }).catch((e) => { throw new OcWrHttpError(502, e instanceof Error ? e.message : String(e)); });
      }
      const ctype = String(request.headers["content-type"] || "audio/webm").split(";")[0].trim().toLowerCase();
      const ext = ctype.includes("ogg") ? "ogg" : ctype.includes("mp4") || ctype.includes("aac") || ctype.includes("m4a") ? "m4a" : ctype.includes("wav") ? "wav" : ctype.includes("mpeg") ? "mp3" : "webm";
      const boundary = "----ocasr" + ocWrCrypto.randomBytes(12).toString("hex");
      const field = (name, value) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`, "utf8");
      const body = Buffer.concat([
        field("model", env.ALLDE_SEE_NOW_ASR_MODEL || "sensevoice-small"),
        field("language", qLang || env.ALLDE_SEE_NOW_ASR_LANGUAGE || "zh"),
        field("response_format", "json"),
        ...(hasLoop ? [field("source", qSource), field("loopback_id", qLoop)] : []),
        ...(audio.length ? [Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="speech.${ext}"\r\nContent-Type: ${ctype}\r\n\r\n`, "utf8"), audio, Buffer.from("\r\n")] : []),
        Buffer.from(`--${boundary}--\r\n`, "utf8")
      ]);
      const target = new URL(base + "/audio/transcriptions");
      const postOnce = () => new Promise((resolve3, reject) => {
        const req = (target.protocol === "https:" ? ocAsrHttps : ocAsrHttp).request(target, { method: "POST", timeout: 180000, headers: { "content-type": `multipart/form-data; boundary=${boundary}`, "content-length": String(body.length), ...env.ALLDE_SEE_NOW_ASR_KEY ? { authorization: `Bearer ${env.ALLDE_SEE_NOW_ASR_KEY}` } : {} } }, (res) => {
          const parts = []; res.on("data", (c) => parts.push(c));
          res.on("end", () => {
            const raw = Buffer.concat(parts).toString("utf8");
            if ((res.statusCode || 500) >= 400) return reject(new OcWrHttpError(502, "语音识别服务出错（" + res.statusCode + "）：" + raw.slice(0, 200)));
            try { resolve3(String(JSON.parse(raw).text || "")); } catch { resolve3(raw.trim()); }
          });
        });
        req.on("timeout", () => req.destroy(new Error("超时")));
        req.on("error", (e) => {
          const err = new OcWrHttpError(502, "连不上语音识别服务 " + base + "：" + (e && e.message || e) + "。语音服务首次使用会自动准备（下载组件和模型），请稍后再试；日志在 %LOCALAPPDATA%\\AllDe\\hark-asr\\asr.log。");
          err.code = e && e.code;
          reject(err);
        });
        req.end(body);
      });
      let text;
      try {
        text = await postOnce();
      } catch (err) {
        if (!hasLoop && err && err.code === "ECONNREFUSED") {
          await ocEnsureLocalAsr({ baseUrl: base }).catch((e) => { throw new OcWrHttpError(502, e instanceof Error ? e.message : String(e)); });
          text = await postOnce();
        } else throw err;
      }
      log(`asr ${audio.length} bytes (${qSource}) -> ${text.length} chars`);
      return sendJson(response, 200, { text: text.trim() });
    }
    if (p === "/web/api/me" && method === "GET") {
      const roots = await rootsList();
      let temporary = false;
      try { temporary = deps.temporary?.() === true; } catch {}
      const perms = ocWrPermList(deps, session);
      return sendJson(response, 200, { ok: true, perms, desktop: { canView: perms.includes("desktop.view"), canControl: perms.includes("desktop.control") }, account: session.acct ? String((deps.access.get(session.acct) || {}).name || "") : "", local: direct, workspaceName: deps.workspaceName?.() || roots[0]?.name || "", roots: roots.length, temporary, approvals: !!deps.approvals, workbench: 1, models: !!deps.models, terminal: (deps.shell?.() || ocWrDetectShell()).name, platform: process.platform });
    }
    if (p === "/web/api/desktop" || p.startsWith("/web/api/desktop/")) return apiDesktop(request, response, url2, method, session);
    if (p === "/web/api/approvals" || p.startsWith("/web/api/approvals/")) return apiApprovals(request, response, url2, method);
    if (/^\/web\/api\/files\/(create|rename|delete)$/.test(p)) return apiFsOps(request, response, p.slice("/web/api/files/".length), method);
    if (p === "/web/api/files/find" && method === "GET") return apiFind(response, url2);
    if (p.startsWith("/web/api/files/")) return apiFiles(request, response, url2, method);
    if (p === "/web/api/search" && method === "GET") return apiSearch(response, url2);
    if (p.startsWith("/web/api/git/")) return apiGit(request, response, url2, method);
    if (p === "/web/api/terminals" || p.startsWith("/web/api/terminals/")) return apiTerminals(request, response, url2, method);
    if (p === "/web/api/theme" && method === "GET") return apiTheme(response, url2);
    if (p === "/web/api/theme/asset" && (method === "GET" || method === "HEAD")) return serveThemeAsset(response, url2, method);
    if (p === "/web/api/models" && method === "GET") {
      requireModelSelection(session); // chat.view is already enforced by ocWrNeedPerm.
      let models = [];
      try { models = (await deps.models?.()) || []; } catch (e) { log(`models failed: ${e instanceof Error ? e.message : String(e)}`); }
      // model-picker-unify-20261218：条目与 Chat 模型列表同一数据源、同一分组规则（工作台 allde.chat.listModels），网页用同一份列表实现 oc-model-picker.js 渲染
      const str = (v, n = 200) => typeof v === "string" ? v.slice(0, n) : "";
      return sendJson(response, 200, { supported: !!deps.models, models: models.map((m) => ({ identifier: str(m.identifier, 400), vendor: str(m.vendor), id: str(m.id, 300), family: str(m.family), name: str(m.name || m.id), group: str(m.group), version: str(m.version, 40), detail: str(m.detail), tooltip: str(m.tooltip, 400), duty: m.duty === true, dutyStatus: str(m.dutyStatus), dutyInUse: m.dutyInUse === true, rateBadge: str(m.rateBadge, 32), rateFree: m.rateFree === true })).filter((m) => m.vendor && m.id) });
    }
    // webui-live-fix-20261123：电脑上工作台的实时状态（打开的编辑器标签、Bridge 任务、状态栏项、当前对话模型），网页端据此对齐界面
    if (p === "/web/api/workbench" && method === "GET") {
      const livePerms = ocWrPermList(deps, session);
      if (!deps.workbench) return sendJson(response, 200, { supported: false, perms: livePerms });
      let view;
      try { view = await deps.workbench(); } catch (e) { log(`workbench failed: ${e instanceof Error ? e.message : String(e)}`); view = { error: String(e instanceof Error ? e.message : e) }; }
      return sendJson(response, 200, { supported: true, ...(view || {}), perms: livePerms });
    }
    if (p === "/web/api/output" && method === "GET") {
      const since = Number(url2.searchParams.get("since") || 0) || 0;
      return sendJson(response, 200, { lines: outputLines.filter((l) => l.seq > since).slice(-2e3), seq: outputSeq });
    }
    if (p.startsWith("/web/api/ide/")) return apiIde(request, response, url2, method, session);
    if (p === "/web/api/sessions" || p.startsWith("/web/api/sessions/")) return apiChat(request, response, url2, method, session);
    // webui-dock-20261124：电脑上的停靠状态（工作台自动化命令 views.list / parts.state，只读）—— 网页端据此跟随电脑上的窗口位置、顶部页面按钮的打开状态
    if (p === "/web/api/desk/dock" && method === "GET") {
      if (!deps.deskDock) return sendJson(response, 200, { supported: false });
      let dock;
      try { dock = await deps.deskDock(); } catch (e) { log(`desk dock failed: ${e instanceof Error ? e.message : String(e)}`); return sendJson(response, 200, { supported: false, error: String(e instanceof Error ? e.message : e) }); }
      const containers = (Array.isArray(dock?.containers) ? dock.containers : []).slice(0, 400).map((c) => ({ id: String(c?.id || ""), title: String(c?.title || ""), location: typeof c?.location === "string" ? c.location : null, views: (Array.isArray(c?.views) ? c.views : []).slice(0, 100).map((v) => ({ id: String(v?.id || ""), name: String(v?.name || ""), visible: v?.visible === true, active: v?.active === true })) })).filter((c) => c.id);
      const parts = dock?.parts && typeof dock.parts === "object" ? { parts: dock.parts.parts || {}, panel_position: dock.parts.panel_position ?? null, sidebar_position: dock.parts.sidebar_position ?? null } : null;
      return sendJson(response, 200, { supported: true, containers, parts });
    }
    // webui-live-fix r3：网页端做不了的操作（标题栏页面按钮、运行和调试等）转给电脑上的 AllDe 执行；只允许白名单里的命令
    if (p === "/web/api/desk/command" && method === "POST") {
      checkCsrf(request);
      if (!deps.deskCommand) throw new OcWrHttpError(503, "电脑上的命令接口不可用。");
      const body = await readBody(request, 4096);
      const id = String(body.id || "");
      if (!OC_WR_DESK_COMMANDS.has(id)) throw new OcWrHttpError(400, "不允许从网页端执行这个命令。");
      checkProviderCommand(session, id);
      try { await deps.deskCommand(id); } catch (e) { throw new OcWrHttpError(500, "电脑上执行失败：" + (e instanceof Error ? e.message : String(e))); }
      log(`desk command ${id}`);
      return sendJson(response, 200, { ok: true });
    }
    throw new OcWrHttpError(404, "未知接口。");
  }

  function handle(request, response) {
    let url2;
    try { url2 = new URL(request.url ?? "/", "http://127.0.0.1"); } catch { return false; }
    if (url2.pathname !== "/web" && !url2.pathname.startsWith("/web/")) return false;
    let enabled = false;
    try { enabled = deps.isEnabled() === true; } catch {}
    if (!enabled) return false;
    response._ocAcceptEncoding = String(request.headers["accept-encoding"] || "");
    route(request, response, url2).catch((e) => {
      const status = e instanceof OcWrHttpError ? e.status : 500;
      if (status === 500) log(`error ${request.method} ${url2.pathname}: ${e instanceof Error ? e.stack || e.message : String(e)}`);
      const message2 = e instanceof OcWrHttpError ? e.message : e?.code === "EACCES" || e?.code === "EPERM" ? "没有权限访问该文件。" : e?.code === "ENOENT" ? "文件不存在。" : "服务器出错：" + (e instanceof Error ? e.message : String(e));
      sendJson(response, status === 500 && (e?.code === "ENOENT") ? 404 : status === 500 && (e?.code === "EACCES" || e?.code === "EPERM") ? 403 : status, { error: message2, ...(e instanceof OcWrHttpError && e.extra ? e.extra : {}) }, e?.extra?.retryAfter ? { "Retry-After": String(e.extra.retryAfter) } : {});
    });
    return true;
  }

  return {
    handle,
    invalidateSessions,
    invalidateTunnelSessions,
    tunnelSessionCount: (tunnel) => { let n = 0; for (const s of sessions.values()) if ((s.tunnel || "") === tunnel) n++; return n; },
    liteOnly: (request) => { if (ocWrIsDirectLocal(request)) return false; const s = sessionOf(request); return !!(s && s.acct && !ocWrHasPerm(deps, s, "full")); },
    sessionCount: () => sessions.size,
    terminalCount: () => terminals.size,
    close: invalidateSessions
  };
}

// ---- vscode glue ------------------------------------------------------------
// webui-ide-20261124：网页端「设置 / 键盘快捷方式 / 任务 / 运行和调试」的电脑端实现（vscode API）。
function ocWrStripJsonc(text) {
  let out = "", i = 0, inStr = false;
  const s = String(text || "");
  while (i < s.length) {
    const c = s[i], n = s[i + 1];
    if (inStr) { out += c; if (c === "\\") { out += n ?? ""; i += 2; continue; } if (c === '"') inStr = false; i++; continue; }
    if (c === '"') { inStr = true; out += c; i++; continue; }
    if (c === "/" && n === "/") { while (i < s.length && s[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { i += 2; while (i < s.length && !(s[i] === "*" && s[i + 1] === "/")) i++; i += 2; continue; }
    out += c; i++;
  }
  return out.replace(/,(\s*[\]}])/g, "$1");
}
function ocWrPlainMd(s) { return String(s || "").replace(/`#([^#`]+)#`/g, "「$1」").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "").slice(0, 1200); }
// webui-full r1：电脑上扩展弹出的选择框 / 输入框 / 提示，同步到网页端，网页端可以直接回答（两边谁先答算谁）。
function ocWrHookPrompts(vscode) {
  const w = vscode.window;
  const orig = {};
  const pending = new Map();
  const notes = [];
  let seq = 0, ver = 0, noteSeq = 0, lastPoll = 0;
  const waiters = [];
  const active = () => Date.now() - lastPoll < 45e3;
  const bump = () => { ver++; for (const f of waiters.splice(0)) { try { f(); } catch {} } };
  const str = (v, n = 2000) => { const s = v === void 0 || v === null ? "" : typeof v === "string" ? v : typeof v === "object" && typeof v.value === "string" ? v.value : String(v); return s.length > n ? s.slice(0, n) + "…" : s; };
  const SEP = vscode.QuickPickItemKind ? vscode.QuickPickItemKind.Separator : -1;
  const iconOf = (it) => { try { const p = it && it.iconPath; return p && typeof p.id === "string" ? p.id : ""; } catch { return ""; } };
  const plainItem = (it, i) => typeof it === "string" ? { i, label: str(it, 400) } : { i, label: str(it && it.label, 400), description: str(it && it.description, 300), detail: str(it && it.detail, 600), picked: !!(it && it.picked), sep: !!(it && it.kind === SEP), icon: iconOf(it), always: !!(it && it.alwaysShow) };
  const add = (p) => { p.id = String(++seq); p.at = Date.now(); pending.set(p.id, p); bump(); return p; };
  const done = (p) => { if (p && pending.delete(p.id)) bump(); };
  const safe = (name, fn) => {
    orig[name] = w[name];
    if (typeof orig[name] !== "function") return;
    w[name] = function (...args) {
      if (!active()) return orig[name].apply(w, args);
      try { return fn(...args); } catch { return orig[name].apply(w, args); }
    };
  };
  // ---------- showQuickPick ----------
  safe("showQuickPick", (items, options, token) => (async () => {
    const list = (await items) || [];
    const cts = new vscode.CancellationTokenSource();
    return await new Promise((resolve) => {
      let settled = false, p = null;
      const fin = (v) => { if (settled) return; settled = true; try { cts.cancel(); } catch {} done(p); resolve(v); };
      if (token && token.onCancellationRequested) token.onCancellationRequested(() => fin(void 0));
      const many = !!(options && options.canPickMany);
      p = add({ kind: "pick", title: str(options && options.title, 300), placeholder: str(options && options.placeHolder, 400), many, items: list.map(plainItem),
        answer: (a) => {
          if (a.cancel) return fin(void 0);
          const idx = (Array.isArray(a.picks) ? a.picks : []).map(Number).filter((n) => Number.isInteger(n) && list[n] !== void 0);
          fin(many ? idx.map((n) => list[n]) : idx.length ? list[idx[0]] : void 0);
        } });
      Promise.resolve(orig.showQuickPick.call(w, list, options, cts.token)).then((v) => fin(v), () => fin(void 0));
    });
  })());
  // ---------- showInputBox ----------
  safe("showInputBox", (options, token) => new Promise((resolve) => {
    const cts = new vscode.CancellationTokenSource();
    let settled = false, p = null;
    const fin = (v) => { if (settled) return; settled = true; try { cts.cancel(); } catch {} done(p); resolve(v); };
    if (token && token.onCancellationRequested) token.onCancellationRequested(() => fin(void 0));
    const o = options || {};
    p = add({ kind: "input", title: str(o.title, 300), prompt: str(o.prompt, 600), placeholder: str(o.placeHolder, 400), value: str(o.value, 4000), password: !!o.password,
      answer: async (a) => {
        if (a.cancel) return fin(void 0);
        const v = String(a.value ?? "");
        if (typeof o.validateInput === "function") {
          let msg; try { msg = await o.validateInput(v); } catch (e) { msg = e instanceof Error ? e.message : String(e); }
          const m = str(msg && typeof msg === "object" ? msg.message : msg, 600);
          if (m && !(msg && typeof msg === "object" && msg.severity && msg.severity !== 3)) return { error: m };
        }
        fin(v);
      } });
    Promise.resolve(orig.showInputBox.call(w, options, cts.token)).then((v) => fin(v), () => fin(void 0));
  }));
  // ---------- show*Message ----------
  for (const [name, sev] of [["showInformationMessage", "info"], ["showWarningMessage", "warning"], ["showErrorMessage", "error"]]) {
    safe(name, (message, ...rest) => {
      let opts = null;
      if (rest.length && rest[0] && typeof rest[0] === "object" && !("title" in rest[0]) && ("modal" in rest[0] || "detail" in rest[0] || Object.keys(rest[0]).length === 0)) opts = rest.shift();
      const items = rest.filter((x) => x !== void 0);
      const nativeP = Promise.resolve(orig[name].call(w, message, ...(opts ? [opts] : []), ...items));
      if (!items.length) { notes.push({ seq: ++noteSeq, sev, text: str(message, 1200), at: Date.now() }); while (notes.length > 40) notes.shift(); bump(); return nativeP; }
      return new Promise((resolve) => {
        let settled = false, p = null;
        const fin = (v) => { if (settled) return; settled = true; done(p); resolve(v); };
        p = add({ kind: "message", sev, message: str(message, 2000), detail: str(opts && opts.detail, 2000), modal: !!(opts && opts.modal),
          buttons: items.map((x, i) => ({ i, label: str(typeof x === "string" ? x : x && x.title, 200) })),
          answer: (a) => { if (a.cancel) return fin(void 0); const n = Number(a.button); fin(Number.isInteger(n) && items[n] !== void 0 ? items[n] : void 0); } });
        nativeP.then((v) => fin(v), () => fin(void 0));
      });
    });
  }
  // ---------- createQuickPick / createInputBox ----------
  const wrapWidget = (obj, kind) => {
    const L = { accept: [], value: [], hide: [], button: [] };
    let p = null, hidden = true;
    const snap = () => {
      if (!p) return;
      try {
        p.title = str(obj.title, 300); p.placeholder = str(obj.placeholder, 400); p.busy = !!obj.busy;
        if (kind === "pick") { p.many = !!obj.canSelectMany; p.items = (obj.items || []).map(plainItem); p.value = str(obj.value, 2000); p.dynamic = L.value.length > 0; }
        else { p.prompt = str(obj.prompt, 600); p.value = str(obj.value, 4000); p.password = !!obj.password; p.error = str(obj.validationMessage && typeof obj.validationMessage === "object" ? obj.validationMessage.message : obj.validationMessage, 600); }
        p.buttons = (obj.buttons || []).map((b, i) => ({ i, label: str(b && b.tooltip, 120) || (b && b.iconPath && b.iconPath.id) || "按钮", icon: b && b.iconPath && typeof b.iconPath.id === "string" ? b.iconPath.id : "" }));
      } catch {}
      bump();
    };
    const fire = (arr, v) => { for (const f of arr.slice()) { try { f(v); } catch {} } };
    const publish = () => {
      if (!active()) return;
      if (p && pending.has(p.id)) return snap();
      p = add({ kind, widget: true, items: [],
        answer: async (a) => {
          if (a.cancel) { try { obj.hide(); } catch {} return; }
          if (a.button !== void 0) { const b = (obj.buttons || [])[Number(a.button)]; if (b) fire(L.button, b); return; }
          if (typeof a.value === "string" && a.value !== obj.value) { obj.value = a.value; fire(L.value, a.value); }
          if (a.typing) return;
          if (kind === "pick") {
            const idx = (Array.isArray(a.picks) ? a.picks : []).map(Number).filter((n) => Number.isInteger(n) && obj.items[n] !== void 0);
            const sel = idx.map((n) => obj.items[n]);
            try { obj.activeItems = sel.slice(0, 1); obj.selectedItems = sel; } catch {}
          }
          fire(L.accept, void 0);
          await new Promise((r) => setTimeout(r, 30));
          if (kind === "input" && obj.validationMessage) { snap(); return { error: str(typeof obj.validationMessage === "object" ? obj.validationMessage.message : obj.validationMessage, 600) }; }
        } });
      snap();
    };
    const hook = (evName, arr) => (listener, thisArg, ds) => { const f = thisArg ? listener.bind(thisArg) : listener; arr.push(f); const d = obj[evName]((v) => f(v), void 0, ds); return { dispose() { const i = arr.indexOf(f); if (i >= 0) arr.splice(i, 1); try { d.dispose(); } catch {} } }; };
    const ev = { onDidAccept: hook("onDidAccept", L.accept), onDidChangeValue: hook("onDidChangeValue", L.value), onDidHide: hook("onDidHide", L.hide), onDidTriggerButton: hook("onDidTriggerButton", L.button) };
    try { obj.onDidHide(() => { hidden = true; done(p); p = null; }); } catch {}
    return new Proxy(obj, {
      get(t, k) {
        if (k in ev) return ev[k];
        if (k === "show") return () => { hidden = false; const r = t.show(); publish(); return r; };
        if (k === "hide") return () => { const r = t.hide(); hidden = true; done(p); p = null; return r; };
        if (k === "dispose") return () => { done(p); p = null; return t.dispose(); };
        const v = Reflect.get(t, k, t);
        return typeof v === "function" ? v.bind(t) : v;
      },
      set(t, k, v) { const ok = Reflect.set(t, k, v, t); if (!hidden && p) snap(); return ok; }
    });
  };
  for (const [name, kind] of [["createQuickPick", "pick"], ["createInputBox", "input"]]) {
    orig[name] = w[name];
    if (typeof orig[name] !== "function") continue;
    w[name] = function (...args) { const obj = orig[name].apply(w, args); try { return wrapWidget(obj, kind); } catch { return obj; } };
  }
  const view = (p) => { const { answer, ...rest } = p; return rest; };
  return {
    async prompts(since, noteSince, waitMs) {
      lastPoll = Date.now();
      if (since === ver && waitMs > 0) await new Promise((r) => { const t = setTimeout(r, waitMs); waiters.push(() => { clearTimeout(t); r(); }); });
      lastPoll = Date.now();
      return { ver, prompts: [...pending.values()].map(view), notes: notes.filter((n) => n.seq > noteSince), noteSeq };
    },
    async answer(id, a) {
      lastPoll = Date.now();
      const p = pending.get(String(id));
      if (!p) return { gone: true };
      const r = await p.answer(a || {});
      return r && r.error ? { error: r.error } : { ok: true };
    },
    touch() { lastPoll = Date.now(); },
    dispose() { for (const [k, f] of Object.entries(orig)) { try { if (typeof f === "function") w[k] = f; } catch {} } for (const p of pending.values()) { try { p.answer({ cancel: true }); } catch {} } pending.clear(); bump(); }
  };
}
// webui-full r1：网页端能跑电脑上所有扩展命令（开关 Bridge、MCP 这类除外）
// Management of the local MCP endpoint is not an action exposed to Web clients.
const OC_WR_CMD_BLOCK = /^(?:allde\.(?:bridge\.|bridgePage\.|mcp\.|webRemote\.|pageToggle\.mcp$|chat\.desktopTemporary$)|aiCustomization\.openManagementEditor$|workbench\.action\.chat\.openAllDeBridgeSession$)/i;
function ocWrCommandList(vscode) {
  const out = [], seen = new Set();
  const loc = (ext, s) => { const m = /^%(.+)%$/.exec(String(s || "")); if (!m) return String(s || ""); try { const nls = ext.packageJSON && ext.packageJSON.__nls; return (nls && nls[m[1]]) || m[1]; } catch { return m[1]; } };
  for (const ext of vscode.extensions.all) {
    const c = ext.packageJSON && ext.packageJSON.contributes;
    const cmds = c && Array.isArray(c.commands) ? c.commands : [];
    const hidden = new Set();
    try { for (const m of (c.menus && c.menus.commandPalette) || []) if (m && m.when === "false") hidden.add(m.command); } catch {}
    for (const x of cmds) {
      const id = String((x && x.command) || "");
      if (!id || seen.has(id) || hidden.has(id) || OC_WR_CMD_BLOCK.test(id)) continue;
      const title = loc(ext, typeof x.title === "object" ? x.title.value : x.title), cat = loc(ext, typeof x.category === "object" ? x.category.value : x.category);
      if (!title) continue;
      seen.add(id);
      out.push({ id, title: (cat ? cat + ": " : "") + title, ext: String(ext.packageJSON.displayName || ext.id), own: /allde/i.test(ext.id) });
    }
  }
  out.sort((a, b) => (b.own - a.own) || a.title.localeCompare(b.title));
  return out;
}
function ocWrMakeIde(vscode, ctx) {
  const disposables = [];
  let PR = null; try { PR = ocWrHookPrompts(vscode); disposables.push(PR); } catch {}
  const clip = (v, n) => { const s = typeof v === "string" ? v : v === void 0 ? "" : JSON.stringify(v); return s.length > n ? s.slice(0, n) + "…" : s; };
  const readVirtual = async (u) => (await vscode.workspace.openTextDocument(vscode.Uri.parse(u))).getText();
  // ---------- 设置 ----------
  let schemaCache = null, schemaAt = 0;
  async function schema() {
    if (schemaCache && Date.now() - schemaAt < 5 * 60e3) return schemaCache;
    const props = new Map();
    const add = (o, depth = 0) => {
      if (!o || typeof o !== "object" || depth > 4) return;
      if (o.properties && typeof o.properties === "object") for (const [k, v] of Object.entries(o.properties)) if (!props.has(k) && v && typeof v === "object") props.set(k, v);
      for (const key of ["allOf", "anyOf", "oneOf"]) if (Array.isArray(o[key])) for (const x of o[key]) add(x, depth + 1);
    };
    for (const u of ["vscode://schemas/settings/default", "vscode://schemas/settings/user"]) { try { add(JSON.parse(await readVirtual(u))); } catch {} if (props.size) break; }
    for (const ext of vscode.extensions.all) {
      const c = ext.packageJSON?.contributes?.configuration; if (!c) continue;
      for (const x of Array.isArray(c) ? c : [c]) for (const [k, v] of Object.entries((x && x.properties) || {})) if (!props.has(k) && v && typeof v === "object") props.set(k, v);
    }
    const list = [];
    for (const [key, v] of props) {
      if (v.deprecationMessage || v.markdownDeprecationMessage || v.included === false) continue;
      let type = Array.isArray(v.type) ? v.type.filter((t) => t !== "null")[0] || v.type[0] : v.type;
      if (!type) type = Array.isArray(v.enum) ? "string" : typeof v.default === "boolean" ? "boolean" : typeof v.default === "number" ? "number" : typeof v.default === "string" ? "string" : Array.isArray(v.default) ? "array" : "object";
      const desc = ocWrPlainMd(v.markdownDescription || v.description || "");
      list.push({ key, type: String(type), desc, enum: Array.isArray(v.enum) ? v.enum.slice(0, 60) : null, enumDescriptions: Array.isArray(v.markdownEnumDescriptions || v.enumDescriptions) ? (v.markdownEnumDescriptions || v.enumDescriptions).slice(0, 60).map(ocWrPlainMd) : null, def: v.default, min: v.minimum, max: v.maximum, order: v.order, lc: (key + " " + desc).toLowerCase() });
    }
    schemaCache = list; schemaAt = Date.now();
    return list;
  }
  const hasValue = (ins) => ins && (ins.globalValue !== void 0 || ins.workspaceValue !== void 0 || ins.workspaceFolderValue !== void 0);
  async function settings(qs, limit) {
    const all = await schema();
    const cfg = vscode.workspace.getConfiguration();
    let q = qs.trim().toLowerCase(); const modifiedOnly = /@modified/.test(q); q = q.replace(/@modified/g, "").trim();
    const words = q.split(/\s+/).filter(Boolean);
    const out = []; let total = 0;
    for (const s of all) {
      if (words.length && !words.every((w) => s.lc.includes(w))) continue;
      let ins; if (modifiedOnly) { try { ins = cfg.inspect(s.key); } catch {} if (!hasValue(ins)) continue; }
      total++; if (out.length >= limit) continue;
      if (!ins) { try { ins = cfg.inspect(s.key); } catch {} }
      out.push({ key: s.key, type: s.type, desc: s.desc, enum: s.enum, enumDescriptions: s.enumDescriptions, def: s.def, min: s.min, max: s.max, user: ins ? ins.globalValue : void 0, workspace: ins ? ins.workspaceValue : void 0, value: (() => { try { return cfg.get(s.key); } catch { return void 0; } })() });
    }
    const groups = new Map(); for (const s of all) { const g = s.key.split(".")[0]; groups.set(g, (groups.get(g) || 0) + 1); }
    return { total, items: out, count: all.length, groups: [...groups.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([name, n]) => ({ name, n })), folderOpen: (vscode.workspace.workspaceFolders || []).length > 0 };
  }
  async function setSetting(key, value, workspace, remove) {
    const target = workspace ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
    if (workspace && !(vscode.workspace.workspaceFolders || []).length) throw new Error("没有打开文件夹，不能写工作区设置。");
    await vscode.workspace.getConfiguration().update(key, remove ? void 0 : value, target);
  }
  // ---------- 键盘快捷方式 ----------
  const userDir = ctx.userDir;
  const kbFile = () => { if (!userDir) throw new Error("找不到用户设置目录。"); return require("node:path").join(userDir, "keybindings.json"); };
  const readUserKb = () => {
    const fs = require("node:fs"); let text = "";
    try { text = fs.readFileSync(kbFile(), "utf8"); } catch (e) { if (e && e.code === "ENOENT") return []; throw e; }
    if (!text.trim()) return [];
    const arr = JSON.parse(ocWrStripJsonc(text));
    if (!Array.isArray(arr)) throw new Error("keybindings.json 不是数组。");
    return arr;
  };
  const writeUserKb = (arr) => {
    const fs = require("node:fs");
    const f = kbFile();
    try { if (fs.existsSync(f)) fs.copyFileSync(f, f + ".web-backup"); } catch {}
    fs.writeFileSync(f, "// 将键绑定放在此文件中以覆盖默认值\n" + JSON.stringify(arr, null, 4) + "\n", "utf8");
  };
  let kbDefaults = null, kbAt = 0, kbTitles = null;
  async function defaultsKb() {
    if (kbDefaults && Date.now() - kbAt < 5 * 60e3) return kbDefaults;
    let arr = [];
    try { const t = await readVirtual("vscode://defaultsettings/keybindings.json"); const v = JSON.parse(ocWrStripJsonc(t)); if (Array.isArray(v)) arr = v; } catch {}
    if (!arr.length) {
      for (const ext of vscode.extensions.all) {
        const k = ext.packageJSON?.contributes?.keybindings; if (!k) continue;
        for (const x of Array.isArray(k) ? k : [k]) if (x && x.command) arr.push({ key: (process.platform === "win32" ? x.win : process.platform === "darwin" ? x.mac : x.linux) || x.key, command: x.command, when: x.when });
      }
    }
    kbTitles = new Map();
    for (const ext of vscode.extensions.all) { const c = ext.packageJSON?.contributes?.commands; if (!c) continue; for (const x of Array.isArray(c) ? c : [c]) if (x && x.command && typeof x.title === "string") kbTitles.set(x.command, (x.category ? x.category + ": " : "") + x.title); }
    kbDefaults = arr.filter((x) => x && typeof x.command === "string" && typeof x.key === "string"); kbAt = Date.now();
    return kbDefaults;
  }
  async function keybindings(qs, limit) {
    const defs = await defaultsKb();
    let user = []; let userError = "";
    try { user = readUserKb(); } catch (e) { userError = e instanceof Error ? e.message : String(e); }
    const norm = (k) => String(k || "").toLowerCase().replace(/\s+/g, " ").trim();
    const removed = user.filter((u) => u && typeof u.command === "string" && u.command.startsWith("-"));
    const isRemoved = (d) => removed.some((r) => r.command.slice(1) === d.command && (!r.key || norm(r.key) === norm(d.key)) && (r.when === void 0 || r.when === d.when));
    const rows = [];
    user.forEach((u, i) => { if (u && typeof u.command === "string" && !u.command.startsWith("-")) rows.push({ command: u.command, key: String(u.key || ""), when: u.when || "", source: "user", userIndex: i }); });
    for (const d of defs) rows.push({ command: d.command, key: d.key, when: d.when || "", source: "default", removed: isRemoved(d) });
    const q = qs.trim().toLowerCase(); const words = q.split(/\s+/).filter(Boolean);
    const out = []; let total = 0;
    for (const r of rows) {
      const title = kbTitles && kbTitles.get(r.command) || "";
      if (words.length && !words.every((w) => (r.command + " " + r.key + " " + r.when + " " + title).toLowerCase().includes(w))) continue;
      total++; if (out.length < limit) out.push({ ...r, title });
    }
    return { total, items: out, userError, file: userDir ? kbFile() : "" };
  }
  async function setKeybinding(b) {
    const action = String(b.action || "");
    const arr = readUserKb();
    const key = String(b.key || "").trim(), command = String(b.command || "").trim(), when = typeof b.when === "string" && b.when.trim() ? b.when.trim() : void 0;
    if (action === "add") { if (!key || !command) throw new Error("缺少按键或命令。"); arr.push(when ? { key, command, when } : { key, command }); }
    else if (action === "remove") { const i = Number(b.userIndex); if (!Number.isInteger(i) || !arr[i]) throw new Error("找不到这条用户快捷键。"); arr.splice(i, 1); }
    else if (action === "disable") { if (!command) throw new Error("缺少命令。"); const e = { key, command: "-" + command }; if (when) e.when = when; arr.push(e); }
    else if (action === "restore") { const before = arr.length; for (let i = arr.length - 1; i >= 0; i--) { const u = arr[i]; if (u && u.command === "-" + command && (!u.key || u.key === key)) arr.splice(i, 1); } if (arr.length === before) throw new Error("没有可恢复的项。"); }
    else throw new Error("未知操作。");
    writeUserKb(arr);
  }
  // ---------- 任务 ----------
  let taskList = [];
  const taskId = (t) => [t.source, t.definition && t.definition.type, typeof t.scope === "object" && t.scope ? t.scope.name : String(t.scope ?? ""), t.name].join("::");
  async function tasks() {
    try { taskList = await vscode.tasks.fetchTasks(); } catch { taskList = []; }
    const running = new Set(vscode.tasks.taskExecutions.map((e) => taskId(e.task)));
    return { tasks: taskList.slice(0, 300).map((t) => {
      const ex = t.execution; const kind = ex instanceof vscode.ShellExecution ? "shell" : ex instanceof vscode.ProcessExecution ? "process" : ex ? "custom" : "unknown";
      return { id: taskId(t), name: t.name, source: t.source, detail: clip(t.detail || "", 200), group: t.group ? t.group.id : "", isDefault: !!(t.group && t.group.isDefault), kind, folder: typeof t.scope === "object" && t.scope ? t.scope.name : "", running: running.has(taskId(t)) };
    }), running: vscode.tasks.taskExecutions.map((e) => ({ id: taskId(e.task), name: e.task.name })) };
  }
  const findTask = async (id) => { let t = taskList.find((x) => taskId(x) === id); if (!t) { await tasks(); t = taskList.find((x) => taskId(x) === id); } if (!t) throw new Error("找不到这个任务。"); return t; };
  const quoteArg = (a) => { const s = typeof a === "string" ? a : a && typeof a.value === "string" ? a.value : String(a); return /[\s"&|<>^]/.test(s) ? '"' + s.replace(/"/g, '\\"') + '"' : s; };
  async function taskCommand(id) {
    const t = await findTask(id);
    if (t.isBackground === true && false) return null;
    const ex = t.execution; let command = "", cwd = "";
    if (ex instanceof vscode.ShellExecution) { command = ex.commandLine || [ex.command, ...(ex.args || [])].map(quoteArg).join(" "); cwd = ex.options && ex.options.cwd || ""; }
    else if (ex instanceof vscode.ProcessExecution) { command = [ex.process, ...(ex.args || [])].map(quoteArg).join(" "); cwd = ex.options && ex.options.cwd || ""; }
    else return null;
    const folder = typeof t.scope === "object" && t.scope && t.scope.uri ? t.scope : (vscode.workspace.workspaceFolders || [])[0];
    const sub = (s) => String(s || "").replace(/\$\{workspaceFolder\}/g, () => folder ? folder.uri.fsPath : "").replace(/\$\{workspaceFolderBasename\}/g, () => folder ? folder.name : "").replace(/\$\{cwd\}/g, () => folder ? folder.uri.fsPath : "").replace(/\$\{pathSeparator\}/g, require("node:path").sep).replace(/\$\{env:([A-Za-z0-9_]+)\}/g, (_, n) => process.env[n] || "");
    command = sub(command); cwd = sub(cwd) || (folder ? folder.uri.fsPath : "");
    if (/\$\{/.test(command) || /\$\{/.test(cwd)) return null; // 用到编辑器相关变量（${file} 等）：交给电脑上执行
    return { name: t.name, command, cwd };
  }
  async function runTask(id) { await vscode.tasks.executeTask(await findTask(id)); }
  async function terminateTask(id) { for (const e of vscode.tasks.taskExecutions) if (taskId(e.task) === id) e.terminate(); }
  // ---------- 运行和调试 ----------
  const D = { seq: 0, lines: [], stopped: new Map(), focus: null };
  const push = (category, text) => { if (!text) return; D.seq++; D.lines.push({ seq: D.seq, category: String(category || "console"), text: String(text).slice(0, 20000) }); if (D.lines.length > 3000) D.lines.splice(0, D.lines.length - 3000); };
  const bump = () => { D.seq++; };
  try {
    disposables.push(vscode.debug.registerDebugAdapterTrackerFactory("*", { createDebugAdapterTracker(session) { return {
      onDidSendMessage(m) {
        if (!m || m.type !== "event") return;
        const b = m.body || {};
        if (m.event === "output" && b.category !== "telemetry") push(b.category, b.output);
        else if (m.event === "stopped") { D.stopped.set(session.id, { threadId: b.threadId, reason: b.reason || "", text: b.text || b.description || "" }); bump(); }
        else if (m.event === "continued") { D.stopped.delete(session.id); bump(); }
        else if (m.event === "terminated" || m.event === "exited") { if (m.event === "exited") push("console", `进程已退出，退出代码 ${b.exitCode}`); bump(); }
      },
      onWillStopSession() { D.stopped.delete(session.id); bump(); }
    }; } }));
    disposables.push(vscode.debug.onDidStartDebugSession((s) => { push("console", `已启动调试：${s.name}`); }));
    disposables.push(vscode.debug.onDidTerminateDebugSession((s) => { D.stopped.delete(s.id); push("console", `调试已结束：${s.name}`); }));
    disposables.push(vscode.debug.onDidChangeBreakpoints(() => bump()));
    disposables.push(vscode.debug.onDidChangeActiveDebugSession(() => bump()));
  } catch {}
  const sessions = new Map();
  try { disposables.push(vscode.debug.onDidStartDebugSession((s) => sessions.set(s.id, s))); disposables.push(vscode.debug.onDidTerminateDebugSession((s) => sessions.delete(s.id))); } catch {}
  const sessionOf = (id) => (id && sessions.get(id)) || vscode.debug.activeDebugSession || [...sessions.values()].at(-1);
  function configs() {
    const out = [];
    (vscode.workspace.workspaceFolders || []).forEach((f, i) => {
      const lc = vscode.workspace.getConfiguration("launch", f.uri);
      for (const c of lc.get("configurations") || []) if (c && c.name) out.push({ name: String(c.name), type: String(c.type || ""), request: String(c.request || ""), folder: i, folderName: f.name });
      for (const c of lc.get("compounds") || []) if (c && c.name) out.push({ name: String(c.name), type: "compound", request: "", folder: i, folderName: f.name });
    });
    return out;
  }
  async function debugState(since) {
    const bps = vscode.debug.breakpoints.filter((b) => b instanceof vscode.SourceBreakpoint).map((b) => ({ id: b.id, fsPath: b.location.uri.scheme === "file" ? b.location.uri.fsPath : "", line: b.location.range.start.line + 1, enabled: b.enabled, condition: b.condition || "", hitCondition: b.hitCondition || "", logMessage: b.logMessage || "" }));
    const fn = vscode.debug.breakpoints.filter((b) => b instanceof vscode.FunctionBreakpoint).map((b) => ({ id: b.id, functionName: b.functionName, enabled: b.enabled }));
    const active = vscode.debug.activeDebugSession;
    return {
      seq: D.seq, lines: D.lines.filter((l) => l.seq > since).slice(-2000),
      configs: configs(),
      sessions: [...sessions.values()].map((s) => ({ id: s.id, name: s.name, type: s.type, stopped: D.stopped.get(s.id) || null, active: !!active && active.id === s.id })),
      breakpoints: bps, functionBreakpoints: fn, focus: D.focus,
      folderOpen: (vscode.workspace.workspaceFolders || []).length > 0
    };
  }
  async function debugStack(sid) {
    const s = sessionOf(sid); if (!s) return { threads: [] };
    const st = D.stopped.get(s.id);
    let threads = [];
    try { threads = ((await s.customRequest("threads")) || {}).threads || []; } catch {}
    const out = [];
    for (const th of threads.slice(0, 30)) {
      const stopped = !!st && (st.threadId === th.id || threads.length === 1 || st.threadId === void 0);
      const row = { id: th.id, name: th.name, stopped, reason: stopped ? st.reason : "", frames: [] };
      if (stopped) {
        try {
          const r = await s.customRequest("stackTrace", { threadId: th.id, startFrame: 0, levels: 60 });
          row.frames = ((r && r.stackFrames) || []).map((f) => ({ id: f.id, name: String(f.name || ""), fsPath: f.source && f.source.path || "", source: f.source && (f.source.name || f.source.path) || "", line: f.line || 0, column: f.column || 0, presentation: f.presentationHint || (f.source && f.source.presentationHint) || "" }));
        } catch (e) { row.error = e instanceof Error ? e.message : String(e); }
      }
      out.push(row);
    }
    return { session: s.id, threads: out };
  }
  async function debugVariables(sid, ref) {
    const s = sessionOf(sid); if (!s) return { items: [] };
    if (ref < 0) { // -frameId：作用域
      const r = await s.customRequest("scopes", { frameId: -ref });
      return { items: ((r && r.scopes) || []).map((x) => ({ name: x.name, value: "", ref: x.variablesReference || 0, expensive: !!x.expensive })) };
    }
    const r = await s.customRequest("variables", { variablesReference: ref });
    return { items: ((r && r.variables) || []).slice(0, 500).map((v) => ({ name: String(v.name), value: clip(String(v.value ?? ""), 400), type: v.type || "", ref: v.variablesReference || 0 })) };
  }
  async function debugEvaluate(expression, sid, frameId) {
    const s = sessionOf(sid);
    push("input", "> " + expression);
    if (!s) { push("stderr", "没有正在运行的调试会话。"); return { ok: false }; }
    try {
      const r = await s.customRequest("evaluate", frameId ? { expression, frameId, context: "repl" } : { expression, context: "repl" });
      push("result", String(r && r.result !== void 0 ? r.result : ""));
      return { ok: true, result: r && r.result, ref: r && r.variablesReference || 0 };
    } catch (e) { push("stderr", e instanceof Error ? e.message : String(e)); return { ok: false }; }
  }
  async function debugStart(name, folderIdx, noDebug) {
    const folders = vscode.workspace.workspaceFolders || [];
    const f = folders[folderIdx] || folders[0];
    if (!name) { await vscode.commands.executeCommand(noDebug ? "workbench.action.debug.run" : "workbench.action.debug.start"); return; }
    const ok = await vscode.debug.startDebugging(f, name, noDebug ? { noDebug: true } : void 0);
    if (!ok) throw new Error("启动调试失败，看调试控制台的输出。");
  }
  const CONTROL = { continue: "workbench.action.debug.continue", pause: "workbench.action.debug.pause", stepOver: "workbench.action.debug.stepOver", stepInto: "workbench.action.debug.stepInto", stepOut: "workbench.action.debug.stepOut", restart: "workbench.action.debug.restart" };
  async function debugControl(action, sid) {
    if (action === "stop") { const s = sid ? sessions.get(sid) : void 0; await vscode.debug.stopDebugging(s); return; }
    const cmd = CONTROL[action]; if (!cmd) throw new Error("未知操作。");
    await vscode.commands.executeCommand(cmd);
  }
  async function debugFocus(sid, frameId) { D.focus = { session: sid, frameId }; bump(); }
  async function breakpoint(b) {
    const all = vscode.debug.breakpoints;
    if (b.action === "clear") { vscode.debug.removeBreakpoints(all); return; }
    if (b.action === "toggle") {
      const uri = vscode.Uri.file(b.fsPath);
      const hit = all.filter((x) => x instanceof vscode.SourceBreakpoint && x.location.uri.fsPath.toLowerCase() === uri.fsPath.toLowerCase() && x.location.range.start.line === b.line - 1);
      if (hit.length) vscode.debug.removeBreakpoints(hit);
      else vscode.debug.addBreakpoints([new vscode.SourceBreakpoint(new vscode.Location(uri, new vscode.Position(b.line - 1, 0)))]);
      return;
    }
    const bp = all.find((x) => x.id === b.id); if (!bp) throw new Error("找不到这个断点。");
    if (b.action === "remove") { vscode.debug.removeBreakpoints([bp]); return; }
    let nb;
    const enabled = b.action === "enable" ? b.enabled : bp.enabled, condition = b.action === "condition" ? (b.condition || void 0) : bp.condition;
    if (bp instanceof vscode.SourceBreakpoint) nb = new vscode.SourceBreakpoint(bp.location, enabled, condition, bp.hitCondition, bp.logMessage);
    else if (bp instanceof vscode.FunctionBreakpoint) nb = new vscode.FunctionBreakpoint(bp.functionName, enabled, condition, bp.hitCondition, bp.logMessage);
    else return;
    vscode.debug.removeBreakpoints([bp]); vscode.debug.addBreakpoints([nb]);
  }
  return {
    settings, setSetting, keybindings, setKeybinding, tasks, taskCommand, runTask, terminateTask,
    debugState, debugStack, debugVariables, debugEvaluate, debugStart, debugControl, debugFocus, breakpoint,
    prompts: (since, noteSince, waitMs) => PR ? PR.prompts(since, noteSince, waitMs) : { ver: 0, prompts: [], notes: [], noteSeq: 0, unsupported: true },
    answerPrompt: (id, a) => PR ? PR.answer(id, a) : { gone: true },
    commands: () => ({ commands: ocWrCommandList(vscode) }),
    async runCommand(id, extra) {
      if (PR) PR.touch();
      const ok = !OC_WR_CMD_BLOCK.test(id) && (extra === true || ocWrCommandList(vscode).some((c) => c.id === id));
      if (!ok) throw new Error("不允许从网页端执行这个命令。");
      let err = null;
      const run = Promise.resolve(vscode.commands.executeCommand(id)).catch((e) => { err = e; });
      await Promise.race([run, new Promise((r) => setTimeout(r, 1500))]);
      if (err) throw err instanceof Error ? err : new Error(String(err));
      return { ok: true };
    },
    dispose() { for (const d of disposables) { try { d.dispose(); } catch {} } }
  };
}
function ocRegisterWebRemote(context, bridge, output2, apiModelProvider) {
  const vscode = require("vscode");
  const KEY_ENABLED = "allde.webRemote.enabled";
  const KEY_PASSWORD = "allde.webRemote.password";
  let passwordVersion = 1;
  // hark-webacl + Data-Hub: store web-access*.json & web-remote-tunnel.json inside unified Data Hub (never recreate <app>/data residue)
  let accessRoot = ""; try { accessRoot = ocWrPath.resolve(vscode.env.appRoot, "..", ".."); } catch {}
  const ocWrDataDir = (() => {
    // The standalone shim also honours the Data Hub pointer and isolated installs.
    // Resolve once so account permissions and model leases use the same root.
    let hub = (process.env.ALLDE_DATA_ROOT || process.env.VSCODE_PORTABLE || "").trim();
    if (accessRoot && !vscode.env.remoteName) {
      const resolver = ocWrPath.join(accessRoot, "web-shim", "lib", "data-root.cjs");
      if (ocWrFs.existsSync(resolver)) hub = require(resolver).resolveDataRoot(accessRoot);
    }
    if (hub) {
      const resolvedHub = ocWrPath.resolve(hub);
      try { ocWrFs.mkdirSync(resolvedHub, { recursive: true }); } catch {}
      const legacyDir = accessRoot ? ocWrPath.join(accessRoot, "data") : "";
      if (legacyDir && legacyDir.toLowerCase() !== resolvedHub.toLowerCase() && ocWrFs.existsSync(legacyDir)) {
        try {
          for (const f of ocWrFs.readdirSync(legacyDir)) {
            if (f === "web-access.json" || f === "web-remote-tunnel.json" || /^web-access\..+\.json$/i.test(f)) {
              const s = ocWrPath.join(legacyDir, f), d = ocWrPath.join(resolvedHub, f);
              if (!ocWrFs.existsSync(d)) ocWrFs.copyFileSync(s, d);
            }
          }
        } catch {}
      }
      return resolvedHub;
    }
    return ocWrPath.join(accessRoot || context.globalStorageUri.fsPath, "data");
  })();
  const access = ocWrAccess(ocWrPath.join(ocWrDataDir, "web-access.json"));
  if (!ocWrNormalizePassword(context.globalState.get(KEY_PASSWORD))) void context.globalState.update(KEY_PASSWORD, ocWrGeneratePassword());
  /* hark-web-per-tunnel-20261128: 网页端按隧道独立——开关、访问密码、访问账号、登录会话都各管各的。
     请求从哪条隧道来按访问的域名判断；本机直连按当前模式。第一次运行时每条隧道沿用原来的开关和密码，之后各自修改互不影响。 */
  const OC_WR_TUNNELS = ["cloudflare", "cloudflare-named", "ngrok", "tailscale"];
  const ocWrAls = new (require("node:async_hooks").AsyncLocalStorage)();
  let ocWrCachedMode = "";
  const ocWrRefreshMode = () => { let t = ""; try { t = String(vscode.workspace.getConfiguration("allde").get("bridge.tunnelProvider", "cloudflare") || ""); } catch {} ocWrCachedMode = OC_WR_TUNNELS.includes(t) ? t : "cloudflare"; return ocWrCachedMode; };
  ocWrRefreshMode();
  const ocWrMode = () => ocWrCachedMode || ocWrRefreshMode();
  /* hark-r5-web-20261129: 隧道重连期间（90 秒宽限内）域名暂时认不出时，按这个域名最后一次认出的隧道身份继续路由，不再直接 404；
     超过宽限期仍认不出才当作不属于任何隧道。 */
  const ocWrHostRoute = ocWrHostRouter(OC_WR_TUNNELS, 90000);
  const ocWrTunnelOf = (request) => {
    if (ocWrIsLocalHost(request)) return ocWrMode();
    return ocWrHostRoute(request.headers.host, (h) => globalThis.__ocBridgeTunnelForHost?.(h));
  };
  const ocWrCur = () => { const t = ocWrAls.getStore(); return typeof t === "string" ? t : ocWrMode(); };
  const keyEnabled = (t) => KEY_ENABLED + "." + t, keyPassword = (t) => KEY_PASSWORD + "." + t;
  const ocWrPv = new Map();
  const ocWrAccessByTunnel = new Map();
  const accessFor = (t) => {
    if (t === 'resident') return { byPassword: () => null, valid: () => false };
    if (!t) return access;
    let a = ocWrAccessByTunnel.get(t);
    if (!a) {
      const dir = ocWrDataDir;
      const file = ocWrPath.join(dir, "web-access." + t + ".json");
      try { if (!ocWrFs.existsSync(file) && ocWrFs.existsSync(ocWrPath.join(dir, "web-access.json"))) ocWrFs.copyFileSync(ocWrPath.join(dir, "web-access.json"), file); } catch {}
      a = ocWrAccess(file);
      ocWrAccessByTunnel.set(t, a);
    }
    return a;
  };
  /* hark-web-r3-20261129: 每条隧道的访问账号文件在启动时就准备好（从旧的共享文件复制），不再等第一次用到才复制——
     电脑版完整网页端（web-shim）直接读这些文件，没复制前用账号登录会被拒。 */
  for (const t of OC_WR_TUNNELS) { try { accessFor(t); } catch {} }
  /* 直连 web-shim 时按“当前模式”这条隧道的密码/账号核对：把当前模式写给 web-shim 读 */
  const ocWrWriteMode = () => { try { const dir = ocWrDataDir; ocWrFs.mkdirSync(dir, { recursive: true }); const f = ocWrPath.join(dir, "web-remote-tunnel.json"), m = ocWrMode(); let cur = ""; try { cur = JSON.parse(ocWrFs.readFileSync(f, "utf8")).mode; } catch {} if (cur !== m) ocWrFs.writeFileSync(f, JSON.stringify({ mode: m, at: Date.now() })); } catch {} };
  ocWrWriteMode();
  try { context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("allde.bridge.tunnelProvider")) { ocWrRefreshMode(); ocWrWriteMode(); } })); } catch {}
  let resident;
  const enabledFor = (t) => t === 'resident' ? !!resident?.available() : !!t && context.globalState.get(keyEnabled(t)) === true;
  const passwordFor = (t) => t === 'resident' ? resident?.password() || '' : t ? context.globalState.get(keyPassword(t)) : "";
  for (const t of OC_WR_TUNNELS) {
    if (context.globalState.get(keyEnabled(t)) === void 0) void context.globalState.update(keyEnabled(t), context.globalState.get(KEY_ENABLED) === true);
    if (!ocWrNormalizePassword(context.globalState.get(keyPassword(t)))) void context.globalState.update(keyPassword(t), ocWrNormalizePassword(context.globalState.get(KEY_PASSWORD)) ? context.globalState.get(KEY_PASSWORD) : ocWrGeneratePassword());
  }
  const accessProxy = new Proxy({}, { get: (_, k) => { const a = accessFor(ocWrCur()); const v = a[k]; return typeof v === "function" ? v.bind(a) : v; } });
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let queue = Promise.resolve();
  const serial = (fn) => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => void 0);
    return run;
  };
  const exec = (id, ...args) => Promise.resolve(vscode.commands.executeCommand(id, ...args));
  // webui-live-fix r3：应用级存储（默认配置文件的 User/globalStorage/state.vscdb），只读。
  // 电脑上的聊天列表、对话工作区（allde.chat.sessionWorkspaces / recentWorkspaces）都存在这里。
  const appStateDir = (() => {
    try {
      let d = context.globalStorageUri.fsPath;
      for (let i = 0; i < 10; i++) {
        if (ocWrPath.basename(d).toLowerCase() === "user") return ocWrPath.join(d, "globalStorage");
        const up = ocWrPath.dirname(d);
        if (up === d) break;
        d = up;
      }
    } catch {}
    return "";
  })();
  let sqliteMod;
  let appStateCache = { at: 0, value: {}, sig: "" };
  // webui-live-fix r4：state.vscdb（和 -wal）没变就不重新打开数据库
  const dbSig = (db0) => { let s = ""; for (const f of [db0, db0 + "-wal"]) { try { const st = ocWrFs.statSync(f); s += st.mtimeMs + ":" + st.size + ";"; } catch { s += "-;"; } } return s; };
  const readAppState = (keys) => {
    const db0 = appStateDir && ocWrPath.join(appStateDir, "state.vscdb");
    if (!db0) return {};
    const sig = dbSig(db0);
    if (sig === appStateCache.sig && keys.every((k) => appStateCache.keys?.has(k))) return Object.fromEntries(keys.filter((k) => k in appStateCache.value).map((k) => [k, appStateCache.value[k]]));
    if (sqliteMod === void 0) {
      try { const prev = process.emitWarning; process.emitWarning = () => {}; try { sqliteMod = require("node:sqlite"); } finally { process.emitWarning = prev; } } catch (e) { sqliteMod = null; output2.appendLine(`[web-remote] node:sqlite unavailable: ${e instanceof Error ? e.message : String(e)}`); }
    }
    if (!sqliteMod) return {};
    let db;
    try {
      db = new sqliteMod.DatabaseSync(db0, { readOnly: true });
      const st = db.prepare("SELECT value FROM ItemTable WHERE key = ?");
      const out = {};
      for (const k of keys) {
        const r = st.get(k);
        if (!r || r.value == null) continue;
        const raw = typeof r.value === "string" ? r.value : Buffer.from(r.value).toString("utf8");
        try { out[k] = JSON.parse(raw); } catch { out[k] = raw; }
      }
      const sameSig = appStateCache.sig === sig;
      appStateCache = { at: Date.now(), value: { ...(sameSig ? appStateCache.value : {}), ...out }, sig, keys: new Set([...(sameSig && appStateCache.keys ? appStateCache.keys : []), ...keys]) };
      return out;
    } catch (e) {
      output2.appendLine(`[web-remote] state.vscdb: ${e instanceof Error ? e.message : String(e)}`);
      // 数据库正忙（电脑上正在写）时用上一次读到的值
      return Object.fromEntries(keys.filter((k) => k in appStateCache.value).map((k) => [k, appStateCache.value[k]]));
    } finally { try { db?.close(); } catch {} }
  };
  const readDeskSessions = () => {
    const v = readAppState(["chat.ChatSessionStore.index", "agentSessions.state.cache", "allde.chat.sessionWorkspaces", "allde.chat.recentWorkspaces", "agentSessions.sorting", "agentSessions.sectionCollapseState"]);
    const index = v["chat.ChatSessionStore.index"];
    if (!index || typeof index !== "object") return null;
    const folders = (vscode.workspace.workspaceFolders || []).filter((f) => f.uri.scheme === "file").map((f) => ({ name: f.name, path: f.uri.fsPath }));
    return { index, states: v["agentSessions.state.cache"], wsMap: v["allde.chat.sessionWorkspaces"], recent: v["allde.chat.recentWorkspaces"], sorting: v["agentSessions.sorting"], collapse: v["agentSessions.sectionCollapseState"], folders };
  };
  // 电脑上聊天输入框下方「工作区」芯片显示的那个工作区：当前对话的工作区；没有就用默认（打开的文件夹，否则最近使用）
  const chatWorkspace = async () => {
    // 不调用 allde.chat.sessionWorkspace（它会给当前对话写入默认工作区，桌面芯片的「（默认）」就没了）；只读计算默认值
    const folders = (vscode.workspace.workspaceFolders || []).filter((f) => f.uri.scheme === "file");
    if (folders.length) return { kind: "folder", path: folders[0].uri.fsPath, name: folders[0].name, isDefault: true };
    const recent = readAppState(["allde.chat.recentWorkspaces"])["allde.chat.recentWorkspaces"];
    const r = Array.isArray(recent) ? recent.find((x) => x && typeof x.path === "string" && x.path) : void 0;
    if (!r) return null;
    return { kind: "folder", path: r.path, name: String(r.name || ocWrPath.basename(r.path) || r.path), isDefault: true };
  };

  // webui-live-fix r4：共享记录（workspace hub）—— 对话文件没变（mtime/size）就复用上次读到的记录；列表 1.5 秒内复用（同一轮里聊天流 / 列表 / 审批都要用）
  const hubRoot = (() => {
    const env = process.env;
    if (env.ALLDE_SHARED_DATA_HOME?.trim()) return ocWrPath.join(ocWrPath.resolve(env.ALLDE_SHARED_DATA_HOME.trim()), "workspace-hub");
    if (env.VSCODE_PORTABLE?.trim()) return ocWrPath.join(ocWrPath.resolve(env.VSCODE_PORTABLE.trim()), "shared-data", "workspace-hub");
    return ocWrPath.join(ocWrOs.homedir(), ".allde-shared", "workspace-hub");
  })();
  const hubReadCache = new Map();
  let listCache = { at: 0, p: null };
  const fileSig = (f) => { try { const st = ocWrFs.statSync(f); return st.mtimeMs + ":" + st.size + ":" + st.ino; } catch { return ""; } };
  const localCache = new Map();
  const chat = {
    bust: () => { listCache = { at: 0, p: null }; },
    list: () => {
      const t = Date.now();
      if (listCache.p && t - listCache.at < 1500) return listCache.p;
      const p = exec("allde.workspaceHub.snapshot");
      listCache = { at: t, p };
      p.catch(() => { if (listCache.p === p) listCache = { at: 0, p: null }; });
      return p;
    },
    read: async (key) => {
      const f = /^[a-f0-9]{64}$/.test(String(key || "")) ? ocWrPath.join(hubRoot, "chats", key + ".json") : "";
      const sig = f ? fileSig(f) : "";
      const hit = sig ? hubReadCache.get(key) : void 0;
      if (hit && hit.sig === sig) return hit.value;
      const value = await exec("allde.workspaceHub.readChat", key);
      if (sig && value && typeof value === "object") {
        hubReadCache.set(key, { sig, value });
        while (hubReadCache.size > 12) hubReadCache.delete(hubReadCache.keys().next().value);
      }
      return value;
    },
    // fb-redo-20261126：网页端发的消息在后台跑（027 allde.chat.floatBall send = chatService.sendRequest），
    // 不切换电脑上聊天视图里的对话、不拉起主窗口；停止也只停这个对话。
    async keyForSentResource(resource) {
      if (!resource) return null;
      for (let i = 0; i < 20; i++) {
        try {
          const k = await exec("allde.workspaceHub.chatKey", resource);
          if (/^[a-f0-9]{64}$/.test(String(k || ""))) {
            const rec = await exec("allde.workspaceHub.readChat", k);
            if (rec && !rec.deleted && rec.sessionResource === resource) return k;
          }
        } catch {}
        const snap = await exec("allde.workspaceHub.snapshot").catch(() => null);
        const exact = (snap?.chats || []).filter((c) => c && !c.deleted && c.sessionResource === resource && c.workspace?.id === snap.workspaceId);
        if (exact.length === 1 && /^[a-f0-9]{64}$/.test(exact[0].key)) return exact[0].key;
        if (i < 19) await delay(i < 5 ? 150 : 300);
      }
      return null;
    },
    send: (key, text, model, sessionResource, opts) => serial(async () => {
      const sent = await exec("allde.chat.floatBall", { action: "send", key, sessionResource, text, model: model || null, ...(opts?.steer ? { steer: true } : {}), ...(opts?.interrupt ? { interrupt: true } : {}) });
      const resource = String(sent?.sessionResource || "");
      return { sessionResource: resource, key: await chat.keyForSentResource(resource) };
    }),
    create: (text, model) => serial(async () => {
      const sent = await exec("allde.chat.floatBall", { action: "send", key: "", text, model: model || null });
      return { key: await chat.keyForSentResource(String(sent?.sessionResource || "")) };
    }),
    stop: async (key, resource) => {
      if (!/^[a-f0-9]{64}$/.test(key) || !resource) throw new Error("没有可核对的目标会话。");
      return exec("allde.chat.floatBall", { action: "stop", sessionResource: resource });
    },
    // webui-parity-20261124：电脑上「运行中，用时 … · N tok」那一行的实时用量（module-0177 allde.liveTurnUsage）
    liveUsage: (requestId) => exec("allde.liveTurnUsage", requestId),
    // webui-live-fix r6：027 allde.chat.webChatControl（思考强度 / 检查点 / 多模型分支）
    control: (args) => exec("allde.chat.webChatControl", args),
    workspace: (args) => exec("allde.chat.webWorkspace", args),
    sessionOp: (args) => exec("allde.chat.webSessionOp", args),
    liveSessions: () => exec("allde.chat.webSessionList"),
    menu: (args) => exec("allde.chat.webMenu", args),
    checkpoint: (key, resource, op, requestId) => serial(async () => {
      if (!resource) throw new Error("目标会话尚未同步，未修改检查点。");
      return exec("allde.chat.webChatControl", { action: op, sessionResource: resource, requestId });
    }),
    branch: (key, resource, requestId) => serial(async () => {
      if (!resource) throw new Error("目标会话尚未同步，未创建分支。");
      return exec("allde.chat.webChatControl", { action: "branch", sessionResource: resource, requestId });
    }),
    desk: async () => readDeskSessions(),
    readLocal: async (sessionId) => {
      const canonUd = String(process.env.ALLDE_CANONICAL_USER_DATA_DIR || "").trim() ||
        (String(process.env.ALLDE_DATA_ROOT || process.env.VSCODE_PORTABLE || "").trim()
          ? ocWrPath.join(String(process.env.ALLDE_DATA_ROOT || process.env.VSCODE_PORTABLE).trim(), "user-data")
          : "");
      const canonGs = canonUd ? ocWrPath.join(canonUd, "User", "globalStorage") : appStateDir;
      const effGs = canonGs && ocWrFs.existsSync(ocWrPath.join(canonGs, "emptyWindowChatSessions")) ? canonGs : appStateDir;
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(String(sessionId || "")) || !effGs) return void 0;
      const dir = ocWrPath.join(effGs, "emptyWindowChatSessions");
      for (const ext of [".jsonl", ".json"]) {
        const f = ocWrPath.join(dir, sessionId + ext);
        let st;
        try { st = ocWrFs.statSync(f); } catch { continue; }
        if (st.size > 64 * 1024 * 1024) return void 0;
        const sig = st.mtimeMs + ":" + st.size;
        const hit = localCache.get(f);
        if (hit && hit.sig === sig) return hit.value;
        const text = ocWrFs.readFileSync(f, "utf8");
        const data = ext === ".jsonl" ? ocWrReplayChatLog(text) : JSON.parse(text);
        if (data && typeof data === "object") {
          const value = { data, mtime: st.mtimeMs, customTitle: typeof data.customTitle === "string" ? data.customTitle : "" };
          localCache.set(f, { sig, value });
          while (localCache.size > 6) localCache.delete(localCache.keys().next().value);
          return value;
        }
      }
      return void 0;
    }
  };
  // 027 allde.chat.pendingConfirmations / resolveConfirmation（web-remote-2）；老版本工作台没有这两个命令时网页端显示「不支持」
  const approvals = {
    list: () => exec("allde.chat.pendingConfirmations"),
    resolve: (args) => exec("allde.chat.resolveConfirmation", args).then((r) => r === true),
    keyOf: (resource) => exec("allde.workspaceHub.chatKey", resource)
  };
  const roots = async () => {
    const folders = (vscode.workspace.workspaceFolders || []).filter((f) => f.uri.scheme === "file").map((f) => ({ name: f.name, path: f.uri.fsPath }));
    if (folders.length) return folders;
    // webui-live-fix r3：电脑上没打开文件夹（临时模式）时，用聊天当前 / 默认工作区（和桌面工作区芯片同一个）
    try {
      const ws = await chatWorkspace();
      if (ws && ws.path && ocWrFs.existsSync(ws.path)) return [{ name: ws.name || ocWrPath.basename(ws.path) || ws.path, path: ws.path }];
    } catch {}
    return [];
  };
  let lastWsName = "";
  const workspaceNameNow = () => vscode.workspace.name || lastWsName || "";
  // web-remote-workbench-20261123：主题、文件图标、模型、回收站、node-pty、ripgrep
  const appRoot = (() => { try { return vscode.env.appRoot || ""; } catch { return ""; } })();
  const findContribution = (kind, idOrLabel) => {
    if (!idOrLabel) return void 0;
    for (const ext of vscode.extensions.all) {
      const list = ext.packageJSON?.contributes?.[kind];
      if (!Array.isArray(list)) continue;
      for (const t of list) if (t && (t.id === idOrLabel || t.label === idOrLabel)) return { ext, t };
    }
    return void 0;
  };
  const loadThemeColors = (file, depth = 0) => {
    if (depth > 6 || !/\.json$/i.test(file)) return {};
    const json = ocWrReadJsonc(file);
    const base = json.include ? loadThemeColors(ocWrPath.resolve(ocWrPath.dirname(file), json.include), depth + 1) : {};
    return { ...base, ...(json.colors && typeof json.colors === "object" ? json.colors : {}) };
  };
  const theme = async () => {
    const cfg = vscode.workspace.getConfiguration("workbench");
    const name = String(cfg.get("colorTheme") || "Dark 2026");
    const kindNum = vscode.window.activeColorTheme?.kind;
    let kind = kindNum === 1 ? "light" : kindNum === 3 ? "hc-dark" : kindNum === 4 ? "hc-light" : "dark";
    let colors = {};
    const c = findContribution("themes", name);
    if (c && typeof c.t.path === "string") {
      try { colors = loadThemeColors(ocWrPath.join(c.ext.extensionPath, c.t.path)); } catch (e) { output2.appendLine(`[web-remote] theme ${name}: ${e instanceof Error ? e.message : String(e)}`); }
      if (!kindNum) kind = c.t.uiTheme === "vs" ? "light" : c.t.uiTheme === "hc-black" ? "hc-dark" : c.t.uiTheme === "hc-light" ? "hc-light" : "dark";
    }
    const custom = cfg.get("colorCustomizations");
    if (custom && typeof custom === "object") {
      for (const [k, v] of Object.entries(custom)) if (typeof v === "string" && !k.startsWith("[")) colors[k] = v;
      const scoped = custom[`[${name}]`];
      if (scoped && typeof scoped === "object") for (const [k, v] of Object.entries(scoped)) if (typeof v === "string") colors[k] = v;
    }
    return { name, kind, colors };
  };
  let iconThemeCache = null;
  const iconTheme = async () => {
    const id = vscode.workspace.getConfiguration("workbench").get("iconTheme");
    if (!id) return null;
    if (iconThemeCache && iconThemeCache.id === id && Date.now() - iconThemeCache.at < 6e4) return iconThemeCache.value;
    const c = findContribution("iconThemes", String(id));
    if (!c || typeof c.t.path !== "string") return null;
    const file = ocWrPath.join(c.ext.extensionPath, c.t.path);
    const json = ocWrReadJsonc(file);
    const wanted = new Set([...Object.keys(json.languageIds || {}), ...Object.keys(json.light?.languageIds || {})]);
    const langByExt = {}, langByName = {};
    if (wanted.size) {
      for (const ext of vscode.extensions.all) {
        for (const lang of ext.packageJSON?.contributes?.languages || []) {
          if (!lang || !wanted.has(lang.id)) continue;
          for (const e of lang.extensions || []) if (typeof e === "string") langByExt[e.replace(/^\./, "").toLowerCase()] ??= lang.id;
          for (const n of lang.filenames || []) if (typeof n === "string") langByName[n.toLowerCase()] ??= lang.id;
        }
      }
    }
    const value = { name: String(c.t.label || id), json, baseDir: ocWrPath.dirname(file), extRoot: c.ext.extensionPath, langByExt, langByName };
    iconThemeCache = { id, at: Date.now(), value };
    return value;
  };
  let ptyModule;
  const pty = () => {
    if (ptyModule !== void 0) return ptyModule;
    ptyModule = null;
    for (const p of [ocWrPath.join(appRoot, "node_modules.asar", "node-pty"), ocWrPath.join(appRoot, "node_modules", "node-pty")]) {
      try { const m = require(p); if (m && typeof m.spawn === "function") { ptyModule = m; output2.appendLine(`[web-remote] terminal: node-pty from ${p}`); break; } } catch {}
    }
    if (!ptyModule) output2.appendLine("[web-remote] terminal: node-pty not loadable, using child_process pipes");
    return ptyModule;
  };
  let rg;
  const rgPath = () => {
    if (rg !== void 0) return rg;
    rg = "";
    const exe = process.platform === "win32" ? "rg.exe" : "rg";
    for (const d of ["node_modules.asar.unpacked", "node_modules"]) for (const pkg of ["@vscode/ripgrep", "@vscode/ripgrep-universal", "vscode-ripgrep"]) {
      const p = ocWrPath.join(appRoot, d, pkg, "bin", exe);
      try { if (!rg && ocWrFs.statSync(p).isFile()) rg = p; } catch {}
    }
    return rg;
  };
  const models = async () => {
    // model-picker-unify-20261218：与 Chat 模型选择器同一份模型条目（工作台命令，带分组）
    const list = await vscode.commands.executeCommand("allde.chat.listModels");
    return Array.isArray(list) ? list : [];
  };
  const trash = async (absPath, recursive) => {
    await vscode.workspace.fs.delete(vscode.Uri.file(absPath), { recursive: !!recursive, useTrash: true });
  };
  // webui-live-fix-20261123：/web/api/workbench —— 只读快照。路径只给工作区内的相对路径；Bridge 的地址 / 令牌不外传。
  const clipStr = (v, n = 300) => typeof v === "string" ? (v.length > n ? v.slice(0, n) + "\u2026" : v) : void 0;
  const workbench = async () => {
    const folders = (vscode.workspace.workspaceFolders || []).filter((f) => f.uri.scheme === "file");
    const relOf = (uri) => {
      if (!uri || uri.scheme !== "file") return null;
      for (let i = 0; i < folders.length; i++) {
        const rel = ocWrPath.relative(folders[i].uri.fsPath, uri.fsPath);
        if (rel && !rel.startsWith("..") && !ocWrPath.isAbsolute(rel)) return { root: i, path: rel.replace(/\\/g, "/") };
      }
      return null;
    };
    const editors = [];
    try {
      const groups = vscode.window.tabGroups?.all || [];
      groups.forEach((g, gi) => {
        for (const t of g.tabs) {
          const inp = t.input;
          let kind = "other", info = {};
          if (inp instanceof vscode.TabInputText) { kind = "text"; info = relOf(inp.uri) || { outside: true }; }
          else if (vscode.TabInputTextDiff && inp instanceof vscode.TabInputTextDiff) { kind = "diff"; info = relOf(inp.modified) || { outside: true }; }
          else if (vscode.TabInputWebview && inp instanceof vscode.TabInputWebview) { kind = "webview"; info = { viewType: clipStr(inp.viewType, 120) }; }
          else if (vscode.TabInputCustom && inp instanceof vscode.TabInputCustom) { kind = "custom"; info = { viewType: clipStr(inp.viewType, 120), ...(relOf(inp.uri) || {}) }; }
          else if (vscode.TabInputNotebook && inp instanceof vscode.TabInputNotebook) { kind = "notebook"; info = relOf(inp.uri) || {}; }
          else if (vscode.TabInputTerminal && inp instanceof vscode.TabInputTerminal) kind = "terminal";
          editors.push({ group: gi, groupActive: g.isActive === true, label: clipStr(String(t.label || ""), 200), kind, active: t.isActive === true, dirty: t.isDirty === true, pinned: t.isPinned === true, preview: t.isPreview === true, ...info });
        }
      });
    } catch (e) { output2.appendLine(`[web-remote] tab groups: ${e instanceof Error ? e.message : String(e)}`); }
    let st = {};
    try { st = bridge?.getStatus?.() || {}; } catch {}
    const tasks = (Array.isArray(st.tasks) ? st.tasks : []).slice(0, 100).map((t) => ({
      id: String(t.id || ""), title: clipStr(t.title, 200) || "", state: String(t.state || ""), revision: Number(t.revision) || 0,
      updatedAt: Number(t.updatedAt) || 0, executionUnverified: t.executionUnverified === true,
      todos: (Array.isArray(t.todos) ? t.todos : []).slice(0, 60).map((d) => ({
        id: String(d.id || ""), title: clipStr(d.title, 300) || "", status: String(d.status || "pending"),
        startedAt: d.startedAt, completedAt: d.completedAt
      }))
    }));
    let problems = { errors: 0, warnings: 0, infos: 0, items: [] };
    try {
      for (const [uri, list] of vscode.languages.getDiagnostics()) {
        for (const d of list) {
          if (d.severity === 0) problems.errors++; else if (d.severity === 1) problems.warnings++; else problems.infos++;
          if (problems.items.length < 200) problems.items.push({ ...(relOf(uri) || { file: clipStr(ocWrPath.basename(uri.fsPath || uri.path || ""), 200) }), line: d.range.start.line + 1, col: d.range.start.character + 1, severity: d.severity, message: clipStr(d.message, 500), source: clipStr(d.source, 80) });
        }
      }
    } catch {}
    let ai = null;
    try { const c = bridge?.getConcurrencyStatus?.(); if (c) ai = { active: (c.active || 0) + (c.external?.active || 0), waiting: (c.waiting || 0) + (c.external?.waiting || 0), tooltip: `内置 ${c.active}/${c.limit}; 外部 ${c.external?.active}/${c.external?.limit}; 最近排队 ${c.lastTiming?.queueWaitMs || 0}ms / 执行 ${c.lastTiming?.executionMs || 0}ms` }; } catch {}
    let nm = globalThis.__ocNativeChatModel;
    // 本次启动还没发过对话：用上次对话的模型（inline-ai 记在 ~/.allde/inline-ai.json 的 chatModel）
    if (!nm) { try { nm = JSON.parse(ocWrFs.readFileSync(ocWrPath.join(ocWrOs.homedir(), ".allde", "inline-ai.json"), "utf8")).chatModel; } catch {} }
    const model = nm && typeof nm.id === "string" ? { vendor: String(nm.vendor || ""), id: nm.id, name: String(nm.name || nm.id) } : null;
    let permission;
    try { const pm = String(vscode.workspace.getConfiguration("allde.chat").get("permissionMode") || "ask"); permission = ({ auto: "自动允许", fullAuto: "全自动", readonly: "只读" })[pm] || (vscode.workspace.getConfiguration("chat").get("tools.global.autoApprove") === true ? "全部允许" : "每次询问"); } catch {}
    let chatWs = null;
    try { chatWs = await chatWorkspace(); } catch {}
    if (chatWs) lastWsName = chatWs.name;
    return {
      workspaceName: vscode.workspace.name || (chatWs && chatWs.name) || "",
      chatWorkspace: chatWs,
      folderOpen: folders.length > 0,
      editors,
      tasks,
      status: { problems, ai, tabAi: true },
      model,
      permission
    };
  };
  let ide = null;
  try { ide = ocWrMakeIde(vscode, { userDir: appStateDir ? ocWrPath.dirname(appStateDir) : null }); } catch (e) { output2.appendLine(`[web-remote] ide api unavailable: ${e instanceof Error ? e.message : String(e)}`); }
  const createWebCore = () => ocCreateWebRemoteCore({
    workbench,
    ide,
    webviews: OC_WR_WV,
    isEnabled: () => enabledFor(ocWrCur()),
    getPassword: () => passwordFor(ocWrCur()),
    passwordVersion: () => ocWrCur() === 'resident' ? (resident?.passwordVersion?.() || 1) : (ocWrPv.get(ocWrCur()) || passwordVersion),
    tunnel: () => ocWrCur(),
    inTunnel: (t, fn) => ocWrAls.run(t, fn), // hark-web-tunnel-fix-20261129
    tunnelEnabled: (t) => enabledFor(t), // hark-web-r3-20261129: 关掉某条隧道的网页端后，它已打开的流在下次巡检时结束
    access: accessProxy,
    desktop: {
      status: async () => {
        if (process.platform !== "win32") return { supported: false, error: "仅支持 Windows 电脑画面。" };
        const r = await invokeDesktopRemote("desktop_status", {});
        if (r.isError) return { supported: true, error: r.structuredContent?.message || r.text || "读取状态失败", aiControlEnabled: desktopControlEnabled() };
        const d = r.data || r.structuredContent?.data || {};
        return { supported: true, aiControlEnabled: d.enabled !== false, monitors: Array.isArray(d.monitors) ? d.monitors : [], foreground: d.foreground || null, cursor: Array.isArray(d.cursor) ? d.cursor : null };
      },
      capture: async ({ monitor = "primary", maxWidth = 1280, quality = 72, cursor = true } = {}) => {
        const r = await invokeDesktopRemote("desktop_capture", { monitor, max_width: maxWidth, quality, cursor });
        if (r.isError) return { error: r.structuredContent?.message || r.text || "截取电脑画面失败。" };
        const d = r.data || r.structuredContent?.data || {};
        const b64 = typeof d.base64 === "string" ? d.base64 : "";
        if (!b64) return { error: "未获取到电脑画面数据。" };
        return {
          buffer: Buffer.from(b64, "base64"),
          monitor: d.monitor || monitor,
          x: Number(d.x) || 0,
          y: Number(d.y) || 0,
          width: Number(d.width) || 0,
          height: Number(d.height) || 0,
          imgW: Number(d.img_w) || 0,
          imgH: Number(d.img_h) || 0,
          cursorX: Number(d.cursor_x) || 0,
          cursorY: Number(d.cursor_y) || 0,
          foreground: String(d.foreground || ""),
          monitors: Array.isArray(d.monitors) ? d.monitors : []
        };
      },
      windows: async () => {
        const r = await invokeDesktopRemote("desktop_windows", { include_minimized: true });
        if (r.isError) return [];
        const d = r.data || r.structuredContent?.data || {};
        return Array.isArray(d.windows) ? d.windows.slice(0, 60) : [];
      },
      input: async (body) => {
        if (body.action === "switch_window" && body.window) {
          const r = await invokeDesktopRemote("desktop_app", { mode: "switch", window: String(body.window), allow_self: true });
          return r.isError ? { ok: false, error: r.structuredContent?.message || r.text } : { ok: true };
        }
        const r = await invokeDesktopRemote("remote_input", body);
        return r.isError ? { ok: false, error: r.structuredContent?.message || r.text } : { ok: true };
      },
      temporary: args => exec("allde.chat.desktopTemporary", args)
    },
    log: (m) => output2.appendLine(m),
    roots,
    workspaceName: workspaceNameNow,
    temporary: () => !(vscode.workspace.workspaceFolders || []).length,
    deskCommand: (id) => exec(id),
    // webui-dock-20261124：电脑上的停靠状态（027 allde-automation-commands.mjs 注册的工作台命令）
    deskDock: async () => {
      const [containers, parts] = await Promise.all([exec("allde.automation.views.list", {}), exec("allde.automation.parts.state", {}).catch(() => null)]);
      return { containers, parts };
    },
    chat,
    approvals,
    theme,
    iconTheme,
    models,
    trash,
    pty,
    rgPath,
    appRoot: () => appRoot,
    cacheDir: () => ocWrPath.join(ocWrDataDir, "web-cache"),
    extensionRoot: () => { try { return context.extensionPath || context.extensionUri?.fsPath || ""; } catch { return ""; } },
    fonts: () => {
      const ed = vscode.workspace.getConfiguration("editor"), wbc = vscode.workspace.getConfiguration("workbench"), ch = vscode.workspace.getConfiguration("chat");
      const pick = (v) => (typeof v === "string" || typeof v === "number" ? v : void 0);
      return { editorFamily: pick(ed.get("fontFamily")), editorSize: pick(ed.get("fontSize")), editorLineHeight: pick(ed.get("lineHeight")), chatSize: pick(ch.get("editor.fontSize")), chatFamily: pick(ch.get("fontFamily")), zoom: pick(vscode.workspace.getConfiguration("window").get("zoomLevel")), activityBarLocation: pick(wbc.get("activityBar.location")), statusBar: wbc.get("statusBar.visible") !== false, sideBarLocation: pick(wbc.get("sideBar.location")),
        // webui-parity M3：动效开关跟应用一致（workbench.reduceMotion on/off/auto；workbench.experimental.modernUI 决定快速输入/菜单的缩放淡入）
        reduceMotion: pick(wbc.get("reduceMotion")), modernUI: wbc.get("experimental.modernUI") === true };
    }
  });
  // web-ui-parity-20261125：电脑浏览器默认打开桌面同款网页端（web-shim，经本服务同源代理）；/web/ 留给手机和 ?lite=1。
  const core = createWebCore();
  const fullWebEnabled = Object.assign(() => enabledFor(ocWrCur()), { forTunnel: (t) => enabledFor(t) }); // hark-web-r3-20261129
  const fullWeb = ocWrCreateFullWeb(vscode, output2, fullWebEnabled, () => ocWrCur(), ocWrDataDir);
  // The full workbench is already a remote extension host. Never re-export its
  // isolated state (or replace the desktop's discovery record) from there.
  if (apiModelProvider && !vscode.env.remoteName && !process.env.ALLDE_FULL_WEB_MODEL_HOME) {
    context.subscriptions.push(serveDesktopModels({
      home: fullWeb.modelHome,
      provider: apiModelProvider,
      verifyLease: fullWeb.verifyModelLease,
      log: message => output2.appendLine("[web-models] " + message)
    }));
  }
  // Only a request for the full workbench needs web-shim and its separate VS Code server.
  const handleRef = {
    handle: (request, response) => { const t = ocWrTunnelOf(request); if (!t) return false; response.ocTunnel = t; return ocWrAls.run(t, () => (!core.liteOnly(request) && fullWeb.redirectWeb(request, response)) || core.handle(request, response) || fullWeb.handle(request, response)); },
    upgrade: (request, socket, head) => { const t = ocWrTunnelOf(request); if (!t) return false; return ocWrAls.run(t, () => fullWeb.upgrade(request, socket, head)); }
  };
  globalThis.__ocWebRemote = handleRef;
  // Deliberately bypass fullWeb.redirectWeb: both PC and phone must reach
  // the current renderer, chat participant, approval store and agent tree.
  // Separate auth, open streams, terminal handles and failure budgets;
  // execution still targets the same native commands and chat resources.
  let residentCore;
  resident = registerResidentListener(vscode, output2, (req, res) => {
    res.ocTunnel = 'resident';
    return ocWrAls.run('resident', () => (residentCore ??= createWebCore()).handle(req, res));
  });
  const state = () => {
    const status = bridge.getStatus();
    const running = status.state === "running";
    const mode = ocWrMode();
    return {
      tunnel: mode,
      enabled: enabledFor(mode),
      password: String(passwordFor(mode) || ""),
      bridgeState: status.state,
      publicUrl: running && status.domain ? `https://${status.domain}/web/` : "",
      localUrl: running && status.localPort ? `http://127.0.0.1:${status.localPort}/web/` : "",
      sharedHistory: vscode.workspace.getConfiguration("allde").get("chat.sharedHistory", true) !== false,
      activeSessions: core.tunnelSessionCount(mode),
      temporary: !(vscode.workspace.workspaceFolders || []).length
    };
  };
  const disposables = [
    vscode.commands.registerCommand("allde.webRemote.getState", () => state()),
    vscode.commands.registerCommand("allde.webRemote.setEnabled", async (value) => {
      const on = value === true, mode = ocWrMode();
      if (on) { try { accessFor(mode); } catch {} } // hark-web-r3-20261129: 账号文件随开启一起就位
      await context.globalState.update(keyEnabled(mode), on);
      if (!on) { core.invalidateTunnelSessions(mode); try { fullWeb.dropTunnel(mode); } catch {} if (core.sessionCount() === 0) OC_WR_WV.clearBuffers?.(); } // hark-web-r3-20261129: 完整网页端已打开的连接也立即断开
      output2.appendLine(`[web-remote] ${mode}: ${on ? "enabled" : "disabled"}`);
      return state();
    }),
    vscode.commands.registerCommand("allde.webRemote.regeneratePassword", async () => {
      const mode = ocWrMode();
      await context.globalState.update(keyPassword(mode), ocWrGeneratePassword());
      ocWrPv.set(mode, (ocWrPv.get(mode) || passwordVersion) + 1);
      core.invalidateTunnelSessions(mode);
      try { fullWeb.dropTunnel(mode); } catch {} // hark-web-r3-20261129: 完整网页端（经本服务代理）已打开的 HTTP/WebSocket 连接立即断开
      output2.appendLine(`[web-remote] ${mode}: access password regenerated; that tunnel's web sessions signed out`);
      return state();
    }),
    vscode.commands.registerCommand("allde.webRemote.manageAccounts", async () => {
      const W = vscode.window;
      const access = accessFor(ocWrMode()); // hark-web-per-tunnel-20261128: 管理的是当前模式这条隧道的访问账号
      const summary = (a) => {
        const p = ocWrAccountPerms(a);
        if (p.includes("full")) return `完整网页端 · 查看电脑：${p.includes("desktop.view") ? "开" : "关"} · 控制电脑：${p.includes("desktop.control") ? "开" : "关"}`;
        return p.length ? p.map((k) => OC_WR_PERM_LABEL[k] || k).join("、") : "没有任何权限";
      };
      const pickPerms = async (title, cur) => {
        const r = await W.showQuickPick(OC_WR_PERMS.map(([k, l]) => ({ label: l, description: k, k, picked: cur.includes(k) })), { title, canPickMany: true, placeHolder: "勾选这个账号能做的事（回车确定）", ignoreFocusOut: true });
        return r ? r.map((x) => x.k) : null;
      };
      for (;;) {
        const list = access.list();
        const items = [{ label: "$(add) 新建访问账号", act: "new" }].concat(list.map((a) => ({ label: (a.enabled === false ? "$(circle-slash) " : "$(account) ") + a.name + (a.enabled === false ? "（已停用）" : ""), description: summary(a), act: "edit", id: a.id })));
        const pick = await W.showQuickPick(items, { title: "网页端访问账号与权限", placeHolder: "每个账号有自己的访问密码和权限；主访问密码仍是全部权限", ignoreFocusOut: true });
        if (!pick) return state();
        if (pick.act === "new") {
          const name = await W.showInputBox({ title: "新访问账号", prompt: "起个名字（自己认得就行，比如：手机只聊天）", ignoreFocusOut: true, validateInput: (v) => String(v || "").trim() ? null : "写个名字" });
          if (!name) continue;
          const perms = await pickPerms("「" + name.trim() + "」的权限", ["chat.view", "chat.send", "desktop.view", "desktop.control"]);
          if (!perms) continue;
          const pw = ocWrGeneratePassword();
          access.update((d) => { d.accounts.push({ id: ocWrCrypto.randomBytes(8).toString("hex"), name: name.trim().slice(0, 60), password: pw, perms, permsVersion: 2, enabled: true, pv: 1, created: Date.now() }); });
          await vscode.env.clipboard.writeText(pw);
          output2.appendLine(`[web-remote] access account added: ${name.trim()} (${perms.join(",")})`);
          void W.showInformationMessage(`已新建「${name.trim()}」，访问密码已复制到剪贴板：${pw}`);
          continue;
        }
        const a = list.find((x) => x.id === pick.id);
        if (!a) continue;
        const act = await W.showQuickPick([
          { label: "$(checklist) 修改权限", k: "perms", description: summary(a) },
          { label: "$(copy) 复制访问密码", k: "copy" },
          { label: "$(key) 换新访问密码", k: "reset", description: "用这个账号登录的网页都会退出" },
          { label: "$(edit) 改名", k: "rename" },
          a.enabled === false ? { label: "$(check) 启用", k: "on" } : { label: "$(circle-slash) 停用", k: "off", description: "用这个账号登录的网页都会退出" },
          { label: "$(trash) 删除", k: "del" }
        ], { title: a.name, ignoreFocusOut: true });
        if (!act) continue;
        const upd = (fn) => access.update((d) => { const x = d.accounts.find((y) => y && y.id === a.id); if (x) fn(x); });
        if (act.k === "perms") { const perms = await pickPerms("「" + a.name + "」的权限", ocWrAccountPerms(a)); if (perms) upd((x) => { x.perms = perms; x.permsVersion = 2; }); }
        else if (act.k === "copy") { await vscode.env.clipboard.writeText(String(a.password || "")); void W.showInformationMessage("已复制「" + a.name + "」的访问密码。"); }
        else if (act.k === "reset") { const pw = ocWrGeneratePassword(); upd((x) => { x.password = pw; x.pv = (Number(x.pv) || 0) + 1; }); await vscode.env.clipboard.writeText(pw); void W.showInformationMessage(`「${a.name}」的新访问密码已复制：${pw}`); }
        else if (act.k === "rename") { const n = await W.showInputBox({ title: "改名", value: a.name, ignoreFocusOut: true }); if (n && n.trim()) upd((x) => { x.name = n.trim().slice(0, 60); }); }
        else if (act.k === "on" || act.k === "off") upd((x) => { x.enabled = act.k === "on"; });
        else if (act.k === "del") { const ok = await W.showWarningMessage(`删除访问账号「${a.name}」？用它登录的网页会退出。`, { modal: true }, "删除"); if (ok === "删除") access.update((d) => { d.accounts = d.accounts.filter((y) => !y || y.id !== a.id); }); }
        output2.appendLine(`[web-remote] access account ${a.name}: ${act.k}`);
      }
    }),
    vscode.commands.registerCommand("allde.webRemote.copy", async (kind) => {
      const s = state();
      const value = kind === "password" ? s.password : kind === "localUrl" ? s.localUrl : s.publicUrl;
      if (!value) return false;
      await vscode.env.clipboard.writeText(value);
      return true;
    }),
    vscode.commands.registerCommand("allde.webRemote.openInBrowser", async (kind) => {
      const s = state();
      const value = kind === "localUrl" ? s.localUrl : s.publicUrl || s.localUrl;
      if (!value) return false;
      // hark-wropen: this is the web page's own address, so skip the workbench's link-protection prompt
      if (process.platform === "win32" && /^https?:\/\//.test(value)) {
        try { ocWrChildProcess.spawn("rundll32.exe", ["url.dll,FileProtocolHandler", value], { detached: true, stdio: "ignore", windowsHide: true }).unref(); return true; } catch {}
      }
      return vscode.env.openExternal(vscode.Uri.parse(value));
    })
  ];
  return {
    dispose() {
      if (globalThis.__ocWebRemote === handleRef) delete globalThis.__ocWebRemote;
      resident?.dispose();
      residentCore?.close();
      core.close();
      try { fullWeb.dispose(); } catch {}
      try { ide?.dispose(); } catch {}
      for (const d of disposables) { try { d.dispose(); } catch {} }
    }
  };
}
// ---- web-ui-parity-20261125：桌面同款网页端（web-shim）经 Bridge 同源代理 -------------------------------
// 网页端默认就是桌面同款：web-shim（allde/web-shim/server.cjs，127.0.0.1:<port>，默认 8750）原样加载桌面 workbench。
//  - 本服务上 /web/、/mcp/、/healthz/、/.well-known/ 以外的路径（含 WebSocket）全部转给 web-shim；需要时自动启动它。
//  - 电脑浏览器打开 /web 或 /web/ → 302 到 /；手机（UA）或 /web/?lite=1（记 cookie）仍是原来的手写网页端。
//  - 登录：web-shim 自己的登录页，密码就是这里的网页端访问密码（web-shim 只读同一处）。代理带 x-oc-proxy=web-shim 令牌，
//    web-shim 据此按 x-oc-client-ip 限流、把 webview 放在同源 /__webview/<id>/（隧道只有一个端口）；带 x-forwarded-for，
//    所以永远不会被当成本机直连自动登录。
//  - 网页端开关关闭时什么都不接管（与 /web/ 一样）。
/** hark-r5-web-20261129: host → tunnel identity with a grace period. lookup(host) is the live answer from the tunnel layer;
 *  when it does not recognise a host it recognised before (tunnel reconnecting), the last known tunnel is used for up to graceMs. */
function ocWrHostRouter(tunnels, graceMs) {
  const seen = new Map(); // host -> { tunnel, missSince }
  return (hostRaw, lookup, now = Date.now()) => {
    const host = String(hostRaw || "").toLowerCase();
    if (!host) return "";
    let t; try { t = lookup(String(hostRaw)); } catch {}
    if (tunnels.includes(t)) { seen.delete(host); seen.set(host, { tunnel: t, missSince: 0 }); while (seen.size > 64) seen.delete(seen.keys().next().value); return t; }
    const e = seen.get(host);
    if (!e) return "";
    if (!e.missSince) e.missSince = now;
    if (now - e.missSince <= graceMs) return e.tunnel;
    seen.delete(host);
    return "";
  };
}
function ocWrCreateFullWeb(vscode, output2, isEnabled, tunnelOf, ocShimDataRoot) {
  const http = require("node:http");
  const net = require("node:net");
  const cp = require("node:child_process");
  const log = (s) => { try { output2.appendLine("[web-full] " + s); } catch {} };
  let ocRoot = "";
  try { ocRoot = ocWrPath.resolve(vscode.env.appRoot, "..", ".."); } catch {}
  const shimJs = ocRoot ? ocWrPath.join(ocRoot, "web-shim", "server.cjs") : "";
  const cfgFile = ocShimDataRoot ? ocWrPath.join(ocShimDataRoot, "web-shim", "web-shim.json") : "";
  const available = () => !!shimJs && ocWrFs.existsSync(shimJs);
  let cfgCache = { sig: "", val: {} };
  const readCfg = () => {
    try {
      const st = ocWrFs.statSync(cfgFile);
      const sig = st.mtimeMs + ":" + st.size;
      if (cfgCache.sig === sig) return cfgCache.val;
      const val = JSON.parse(ocWrStripJsonc(ocWrFs.readFileSync(cfgFile, "utf8"))) || {};
      cfgCache = { sig, val };
      return val;
    } catch { return {}; }
  };
  const portOf = () => { const p = Number(readCfg().port); return p > 0 && p < 65536 ? p : 8750; };
  const proxyAgent = new http.Agent({ keepAlive: true, maxSockets: 64, keepAliveMsecs: 30000 });
  let ready = false, starting = null, child = null, lastFail = 0, disposed = false;
  const nodeCmd = (() => {
    let cached;
    return () => {
      if (cached) return cached;
      try {
        const r = cp.spawnSync("node", ["-v"], { encoding: "utf8", windowsHide: true, timeout: 10000 });
        const m = /^v(\d+)\.(\d+)/.exec(String(r.stdout || "").trim());
        if (m && (Number(m[1]) > 22 || Number(m[1]) === 22 && Number(m[2]) >= 5)) return cached = { exe: "node", electron: false };
      } catch {}
      return cached = { exe: process.execPath, electron: true };
    };
  })();
  const probe = (port) => new Promise((resolve) => {
    const r = http.request({ host: "127.0.0.1", port, path: "/__login", method: "GET", timeout: 3000, headers: { "x-forwarded-for": "probe" } }, (res) => {
      let b = ""; res.setEncoding("utf8"); res.on("data", (d) => { if (b.length < 8192) b += d; }); res.on("end", () => resolve(res.statusCode === 200 && b.includes('action="/__login"')));
      res.on("error", () => resolve(false));
    });
    r.on("timeout", () => r.destroy()); r.on("error", () => resolve(false)); r.end();
  });
  function ensure() {
    if (disposed) return Promise.resolve(false);
    if (ready) return Promise.resolve(true);
    if (starting) return starting;
    starting = (async () => {
      if (await probe(portOf())) { ready = true; return true; }
      if (disposed || !available()) return false;
      if (Date.now() - lastFail < 30000) return false;
      if (!child || child.exitCode !== null) {
        const n = nodeCmd();
        const env = { ...process.env };
        for (const k of Object.keys(env)) if (/^(VSCODE_|ELECTRON_RUN_AS_NODE)/.test(k)) delete env[k];
        if (ocShimDataRoot) env.ALLDE_DATA_ROOT = ocShimDataRoot;
        if (n.electron) env.ELECTRON_RUN_AS_NODE = "1";
        try {
          /* impl-remote-20261210: 设置 allde.webShim.reconnectionGraceSeconds（>0 时）覆盖 web-shim.json 的重连宽限 */
          const shimArgs = [shimJs];
          try { const g = Math.round(Number(vscode.workspace.getConfiguration("allde").get("webShim.reconnectionGraceSeconds", 0))); if (Number.isFinite(g) && g > 0) shimArgs.push("--reconnection-grace-time", String(g)); } catch {}
          child = cp.spawn(n.exe, shimArgs, { cwd: ocRoot, env, stdio: "ignore", windowsHide: true });
          const spawned = child;
          child.on("error", (e) => { log("start failed: " + e.message); if (child === spawned && !spawned.pid) child = null; });
          child.on("exit", (c) => { log("web-shim exited " + c); if (child === spawned) { ready = false; child = null; } });
          log(`started web-shim (${n.electron ? "AllDe node" : "node"}) pid ${child.pid}`);
        } catch (e) { log("start failed: " + (e && e.message || e)); lastFail = Date.now(); return false; }
      }
      // first start may download the VS Code server (~70 MB)
      const deadline = Date.now() + 120000;
      for (let i = 0; Date.now() < deadline; i++) {
        await new Promise((r) => setTimeout(r, i < 10 ? 100 : i < 30 ? 300 : 1000));
        if (await probe(portOf())) { ready = true; return true; }
        if (!child || child.exitCode !== null) break;
      }
      lastFail = Date.now();
      return false;
    })().finally(() => { starting = null; });
    return starting;
  }
  const BRIDGE_OWN = /^\/(web(\/|$)|mcp\/|healthz\/|\.well-known\/)/;
  const owns = (p) => !BRIDGE_OWN.test(p);
  const enabled = () => { try { return isEnabled() === true && available(); } catch { return false; } };
  const pathOf = (request) => { try { return new URL(request.url ?? "/", "http://127.0.0.1").pathname; } catch { return null; } };
  const isPhone = (request) => /Mobi|Android|iPhone|iPad|iPod|HarmonyOS/i.test(String(request.headers["user-agent"] || ""));
  const isDirectLocalReq = (request) => typeof ocWrIsDirectLocal === "function" && ocWrIsDirectLocal(request);
  function proxyHeaders(request) {
    const h = {};
    for (const [k, v] of Object.entries(request.headers)) if (!/^x-oc-(proxy|client-ip|tunnel|local)$/i.test(k)) h[k] = v;
    h["x-oc-proxy"] = String(readCfg().token || "");
    if (isDirectLocalReq(request)) {
      // 本机直连访问 Bridge 端口：标记为可信本机直连，免密码并拥有完整权限（不附带 x-forwarded-for / 远程隧道限制）
      h["x-oc-local"] = "1";
      h["x-oc-client-ip"] = "127.0.0.1";
      return h;
    }
    let curTunnel = "";
    try { curTunnel = typeof tunnelOf === "function" ? String(tunnelOf() || "") : ""; if (curTunnel) h["x-oc-tunnel"] = curTunnel; } catch {} // hark-web-per-tunnel-20261128
    h["x-oc-client-ip"] = ocWrClientIp(request, curTunnel);
    if (!h["x-forwarded-for"]) h["x-forwarded-for"] = String(request.socket?.remoteAddress || "unknown");
    if (!h["x-forwarded-proto"]) h["x-forwarded-proto"] = request.socket?.encrypted ? "https" : "http";
    return h;
  }
  const statusPageStyle = `<style>:root{color-scheme:dark light;--bg:#0b0d12;--card:#161a24;--bd:rgba(255,255,255,.08);--fg:#e6eaf2;--mu:#9aa3b5;--ac:#2f81f7;--ach:#3b8cf8;--btn2:rgba(255,255,255,.07);--btn2h:rgba(255,255,255,.12);--sh:rgba(0,0,0,.36)}@media (prefers-color-scheme:light){:root{--bg:#eef2f7;--card:#ffffff;--bd:rgba(15,23,42,.09);--fg:#18202c;--mu:#596579;--ac:#2563eb;--ach:#1d4ed8;--btn2:rgba(15,23,42,.06);--btn2h:rgba(15,23,42,.1);--sh:rgba(15,23,42,.08)}}*{box-sizing:border-box}body{margin:0;min-height:100vh;padding:20px;display:flex;align-items:center;justify-content:center;background:var(--bg);color:var(--fg);font:13.5px/1.6 "Segoe UI Variable Text","Segoe UI","HarmonyOS Sans SC","Microsoft YaHei UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}.card{width:100%;max-width:400px;padding:24px 22px;border-radius:12px;background:var(--card);border:1px solid var(--bd);box-shadow:0 14px 36px var(--sh);text-align:center}.title{margin:0 0 8px;font-size:16px;font-weight:600}.desc{margin:0 0 18px;color:var(--mu);font-size:13px}.acts{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}.acts a{display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0 14px;border-radius:6px;font-size:13px;font-weight:500;text-decoration:none;background:var(--btn2);color:var(--fg);border:1px solid var(--bd);transition:background-color .12s ease}.acts a:hover{background:var(--btn2h)}.acts a.pri{background:var(--ac);border-color:transparent;color:#fff}.acts a.pri:hover{background:var(--ach)}</style>`;
  function startingPage(response, failed) {
    const body = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${failed ? "" : '<meta http-equiv="refresh" content="3">'}<title>AllDe</title>${statusPageStyle}</head>
<body><div class="card"><h1 class="title">${failed ? "完整网页端暂时不可用" : "正在启动完整网页端"}</h1><p class="desc">${failed ? "连接上游工作台失败，请稍后重试或切换至简化网页端。" : "首次准备可能需要一些时间，页面会自动刷新…"}</p><div class="acts">${failed ? '<a class="pri" href="/">重试</a>' : ""}<a href="/web/?lite=1">打开简化网页端</a></div></div></body></html>`;
    response.writeHead(failed ? 502 : 503, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...(failed ? {} : { "Retry-After": "3" }) });
    response.end(body);
  }
  /* hark-web-r3-20261129: 记下每条代理连接属于哪条隧道（浏览器那头的 socket + 到 web-shim 的上游），关掉这条隧道的网页端或换密码时
     立即全部断开——HTTP keep-alive、WebSocket（工作台 IPC、扩展宿主、终端）都算，不等它们自己超时。 */
  const live = new Map(); // client socket -> { tunnel, ups:Set }
  const tunnelNow = () => { try { return typeof tunnelOf === "function" ? String(tunnelOf() || "") : ""; } catch { return ""; } };
  let hostNow = "";
  /* hark-web-r4-20261129: 连接按「隧道身份」（模式）记，不按域名：这条隧道的网页端被关掉 → 立即断开（WebSocket 先发关闭码 4401，
     页面据此停止重连、转登录页）。域名对不上 / 暂时认不出（隧道重连、换了地址）不立即断，持续超过宽限期（90 秒）仍认不出才当隧道已停。 */
  const GRACE_MS = 90000;
  function closeLive(sock, e, revoked) {
    for (const u of e.ups) { try { u.destroy(); } catch {} }
    live.delete(sock);
    if (revoked && e.ws && !sock.destroyed) { try { const reason = Buffer.from("web disabled"); sock.write(Buffer.concat([Buffer.from([0x88, 2 + reason.length, 0x11, 0x31]), reason])); } catch {} const t = setTimeout(() => { try { sock.destroy(); } catch {} }, 200); t.unref?.(); return; }
    try { sock.destroy(); } catch {}
  }
  function sweepOnce(now = Date.now()) {
    for (const [sock, e] of [...live]) {
      if (e.local) continue;
      let disabled = false, gone = false;
      try { if (isEnabled.forTunnel && !isEnabled.forTunnel(e.tunnel)) disabled = true; } catch {}
      if (!disabled) {
        try {
          const h = String(e.host || ""), fn = globalThis.__ocBridgeTunnelForHost;
          if (h && !/^(localhost|127\.|\[::1\]|::1)/i.test(h) && typeof fn === "function") {
            if (fn(h) === e.tunnel) e.missSince = 0;
            else if (!e.missSince) e.missSince = now;
            else if (now - e.missSince > GRACE_MS) gone = true;
          }
        } catch {}
      }
      if (disabled || gone) { log(`${e.tunnel || "?"}: closing an open full-web connection (${disabled ? "web turned off for this tunnel" : "tunnel no longer serves it"})`); closeLive(sock, e, true); }
    }
  }
  const sweep = setInterval(() => sweepOnce(), 5000);
  sweep.unref?.();
  function track(sock, up, ws, meta) {
    if (!sock) return;
    let e = live.get(sock);
    if (!e) { e = { tunnel: meta?.tunnel ?? tunnelNow(), host: meta?.host ?? hostNow, local: !!meta?.local, ups: new Set(), ws: !!ws, missSince: 0 }; live.set(sock, e); sock.once("close", () => { for (const u of e.ups) { try { u.destroy(); } catch {} } live.delete(sock); }); }
    if (ws) e.ws = true;
    if (up) { e.ups.add(up); up.once("close", () => e.ups.delete(up)); }
  }
  function dropTunnel(tunnel) {
    let n = 0;
    for (const [sock, e] of [...live]) { if (e.local || e.tunnel !== tunnel) continue; closeLive(sock, e, true); n++; }
    if (n) log(`${tunnel}: closed ${n} open full-web connection(s)`);
    return n;
  }
  // hark-web-r4-20261129: 网页端对这条隧道已关时，页面的会话探测 / IPC 重连得到明确的 401（x-oc-session: revoked），登录页给出说明，
  // 而不是 404 或连不上——页面据此停止重连。
  function revokedHttp(request, response, p) {
    if (p === "/__shim/session") { response.writeHead(401, { "X-OC-Session": "revoked", "Cache-Control": "no-store" }); response.end(); return true; }
    if (p === "/__login" && (request.method === "GET" || request.method === "HEAD")) {
      response.writeHead(403, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-OC-Session": "revoked", "X-Content-Type-Options": "nosniff" });
      response.end(`<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AllDe</title>${statusPageStyle}</head><body><div class="card"><h1 class="title">网页端已关闭或登录已失效</h1><p class="desc">这个地址的完整网页端已关闭（或登录已失效）。请在电脑上的 AllDe 里重新开启网页端后再登录。</p><div class="acts"><a class="pri" href="/">重新登录</a><a href="/web/?lite=1">打开简化网页端</a></div></div></body></html>`);
      return true;
    }
    return false;
  }
  function proxyHttp(request, response) {
    const directLocal = isDirectLocalReq(request);
    const pr = http.request({ host: "127.0.0.1", port: portOf(), agent: proxyAgent, method: request.method, path: request.url, headers: proxyHeaders(request) }, (r) => {
      r.on("error", () => response.destroy());
      response.writeHead(r.statusCode || 502, r.headers); r.pipe(response);
    });
    const page = request.method === "GET" && ["/", "/index.html"].includes(pathOf(request));
    if (page) pr.setTimeout(20000, () => pr.destroy(new Error("web-shim timeout")));
    response.once("close", () => { if (!response.writableFinished) pr.destroy(); });
    pr.on("error", (e) => {
      if (response.destroyed || response.writableEnded) return;
      ready = false;
      if (response.headersSent) return response.destroy();
      if (page) return startingPage(response, true);
      response.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" }); response.end("web-shim unavailable: " + e.message);
    });
    const reqHost = String(request.headers.host || ""); hostNow = reqHost; track(request.socket, pr, false, { host: reqHost, tunnel: tunnelNow(), local: directLocal }); // the request itself, not its (possibly pooled) upstream socket
    request.pipe(pr);
  }
  return {
    modelHome: ocWrPath.dirname(cfgFile),
    verifyModelLease({ data, proof }) {
      const token = readCfg().token;
      if (!token || typeof data !== "string" || typeof proof !== "string" || !/^[a-f0-9]{64}$/.test(proof)) return;
      const expected = ocWrCrypto.createHmac("sha256", token).update("allde:full-models:1:" + data).digest();
      if (!ocWrCrypto.timingSafeEqual(expected, Buffer.from(proof, "hex"))) return;
      const { modes, expires, epoch } = JSON.parse(data);
      if (typeof epoch !== "string" || !/^[a-f0-9]{48}$/.test(epoch) || !Array.isArray(modes)) return;
      if (Number.isFinite(expires) && expires > Date.now() && modes.some(t => t === "direct" || isEnabled.forTunnel(t))) return epoch;
    },
    // 电脑浏览器的 /web、/web/ → /；手机和 ?lite=1（之后记 cookie）保持手写网页端
    redirectWeb(request, response) {
      const p = pathOf(request);
      if (p !== "/web" && p !== "/web/") return false;
      if (request.method !== "GET" && request.method !== "HEAD") return false;
      if (!enabled()) return false;
      let q; try { q = new URL(request.url ?? "/", "http://127.0.0.1").searchParams; } catch { return false; }
      // hark-webfix: /web/?lite=0 leaves the lite web (clears the cookie) and goes back to the full web
      if (q.get("lite") === "0") { response.writeHead(302, { "Set-Cookie": "oc_web_lite=; Path=/web; HttpOnly; SameSite=Lax; Max-Age=0", Location: "/", "Cache-Control": "no-store" }); response.end(); return true; }
      // hark-litecookie: on a computer the lite web is only for the page load that asks for it (?lite=1); it is no longer
      // remembered, so a fallback to lite while the full web was down does not stick
      if (q.get("lite") === "1" || isPhone(request)) { response.setHeader("Set-Cookie", "oc_web_lite=; Path=/web; HttpOnly; SameSite=Lax; Max-Age=0"); return false; }

      response.writeHead(302, { Location: "/", "Cache-Control": "no-store" });
      response.end();
      return true;
    },
    handle(request, response) {
      const p = pathOf(request);
      if (p !== null && owns(p) && !enabled() && available() && revokedHttp(request, response, p)) return true;
      if (p === null || !owns(p) || !enabled()) return false;
      if (ready) { proxyHttp(request, response); return true; }
      const page = p === "/" || p === "/index.html";
      let answered = false;
      const timer = page ? setTimeout(() => { answered = true; if (!response.destroyed) startingPage(response, false); }, 2500) : null;
      ensure().then((ok) => {
        if (timer) clearTimeout(timer);
        if (answered || response.destroyed) return;
        if (!enabled()) { response.writeHead(403); response.end(); return; }
        if (ok) return proxyHttp(request, response);
        if (page) return startingPage(response, true);
        response.writeHead(502); response.end();
      });
      return true;
    },
    upgrade(request, socket, head) {
      const p = pathOf(request);
      if (p !== null && owns(p) && !enabled() && available()) { try { socket.end("HTTP/1.1 401 Unauthorized\r\nX-OC-Session: revoked\r\nConnection: close\r\n\r\n"); } catch {} return true; } // hark-web-r4-20261129
      if (p === null || !owns(p) || !enabled()) return false;
      socket.on("error", () => {});
      const meta = { host: String(request.headers.host || ""), tunnel: tunnelNow(), local: isDirectLocalReq(request) };
      hostNow = meta.host;
      const forward = () => {
        if (socket.destroyed) return;
        if (disposed || !enabled()) return socket.destroy();
        const up = net.connect(portOf(), "127.0.0.1", () => {
          if (socket.destroyed || disposed || !enabled()) return up.destroy();
          let h = `${request.method} ${request.url} HTTP/1.1\r\n`;
          for (const [k, v] of Object.entries(proxyHeaders(request))) for (const x of [].concat(v)) h += `${k}: ${x}\r\n`;
          up.write(h + "\r\n"); if (head && head.length) up.write(head);
          up.pipe(socket); socket.pipe(up);
        });
        up.setNoDelay(true); socket.setNoDelay?.(true);
        up.on("error", (error) => { if (error.code === "ECONNREFUSED") ready = false; socket.destroy(); });
        up.on("close", () => socket.destroy());
        track(socket, up, true, meta);
      };
      if (ready) { forward(); return true; }
      // After an update a reconnecting tab can send the first upgrade before
      // any page GET. Claim it synchronously and keep revocation effective.
      socket.pause();
      track(socket, null, false, meta);
      const timeout = setTimeout(() => socket.destroy(), 15000);
      socket.once("close", () => clearTimeout(timeout));
      ensure().then(ok => {
        clearTimeout(timeout);
        if (!ok || !live.has(socket)) return socket.destroy();
        forward();
      }).catch(() => socket.destroy());
      return true;
    },
    dropTunnel,
    __test: { track, sweepOnce, liveCount: () => live.size }, // hark-web-r4-20261129: unit tests only
    dispose() {
      // 只停自己启动的那一个（Start-AllDe-Web.cmd 启动的不动）
      disposed = true;
      try { proxyAgent.destroy(); } catch {}
      if (child && child.exitCode === null) {
        try { const n = nodeCmd(); cp.spawnSync(n.exe, [shimJs, "--stop"], { cwd: ocRoot, env: n.electron ? { ...process.env, ELECTRON_RUN_AS_NODE: "1" } : process.env, stdio: "ignore", windowsHide: true, timeout: 15000 }); } catch {}
      }
      child = null; ready = false; clearInterval(sweep);
    }
  };
}

export { ocCreateWebRemoteCore, ocRegisterWebRemote, ocWrNormalizeChat, ocWrGeneratePassword };
