// floatball.mjs — AllDe「悬浮球」扩展部分（floatball-20261125）
// 主进程（006-main.js/allde-floatball.mjs）管悬浮球 / 面板窗口、全局快捷键、截图、剪贴板；
// 这里在 127.0.0.1 随机端口上提供面板页面（media/floatball/）和接口，发消息 / 停止 / 读回复全部复用电脑上的聊天：
//   发送 = 工作台命令 allde.chat.floatBall（打开共享对话或新建 → 附图 → workbench.action.chat.open），
//   回复 = 共享记录 allde.workspaceHub.readChat + ocWrNormalizeChat（与网页端同一份），
//   审批 = allde.chat.pendingConfirmations / resolveConfirmation。所以悬浮球里的对话就是主面板对话列表里的对话。
// 与主进程只通过 <userData>/floatball/ 下的小文件交换（config.json / endpoint.json / command.json / status.json）。
import { ocWrNormalizeChat } from "./web-remote.mjs";

var OC_FB_IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp" };
var OC_FB_STATIC = { "panel.js": "text/javascript; charset=utf-8", "panel.css": "text/css; charset=utf-8" };
var OC_FB_DEFAULT_PROMPTS = [
  { label: "解释", prompt: "解释下面的内容：\n\n{content}" },
  { label: "翻译", prompt: "把下面的内容翻译成中文；如果已经是中文，就翻译成英文：\n\n{content}" },
  { label: "总结", prompt: "用几条要点总结下面的内容：\n\n{content}" },
  { label: "看图", prompt: "看看这张截图，说明里面的内容；如果有报错，指出原因和解决办法。\n\n{content}", source: "screenshot" }
];
function ocFbPrompts(value) {
  const list = Array.isArray(value) ? value : OC_FB_DEFAULT_PROMPTS;
  return list.filter((p) => p && typeof p === "object" && typeof p.label === "string" && p.label.trim() && typeof p.prompt === "string" && p.prompt.trim())
    .slice(0, 12).map((p) => ({ label: p.label.trim().slice(0, 20), prompt: p.prompt.slice(0, 4000), source: ["auto", "clipboard", "selection", "screenshot", "input"].includes(p.source) ? p.source : "auto" }));
}
function ocFbUserDataDir(context, path) {
  try {
    let d = context.globalStorageUri.fsPath;
    for (let i = 0; i < 10; i++) {
      if (path.basename(d).toLowerCase() === "user") return path.dirname(d);
      const up = path.dirname(d);
      if (up === d) break;
      d = up;
    }
  } catch {}
  return "";
}
class OcFbHttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function ocRegisterFloatBall(context, output2) {
  const vscode = require("vscode");
  const http = require("node:http");
  const fs = require("node:fs");
  const path = require("node:path");
  const crypto = require("node:crypto");
  const log = (m) => { try { output2.appendLine("[floatball] " + m); } catch {} };
  const exec = (id, ...args) => Promise.resolve(vscode.commands.executeCommand(id, ...args));
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const userData = ocFbUserDataDir(context, path);
  if (!userData) { log("没有找到用户数据目录，悬浮球不可用"); return { dispose() {} }; }
  const dir = path.join(userData, "floatball");
  const F = { config: path.join(dir, "config.json"), endpoint: path.join(dir, "endpoint.json"), command: path.join(dir, "command.json"), status: path.join(dir, "status.json"), shots: path.join(dir, "shots") };
  try { fs.mkdirSync(F.shots, { recursive: true }); } catch {}
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
  const writeJson = (f, v) => { try { const t = f + ".tmp" + process.pid; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, f); } catch (e) { log("写入失败 " + f + "：" + (e instanceof Error ? e.message : String(e))); } };
  const token = crypto.randomBytes(24).toString("hex");
  const media = path.join(context.extensionPath || context.extensionUri.fsPath, "media", "floatball");
  const appRoot = (() => { try { return vscode.env.appRoot || ""; } catch { return ""; } })();
  const disposables = [];
  let port = 0;

  // ---- 设置 ----
  const conf = () => vscode.workspace.getConfiguration("allde.floatBall");
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const settings = () => {
    const c = conf();
    return {
      enabled: c.get("enabled", true) !== false,
      showOnStartup: c.get("showOnStartup", true) !== false,
      hotkey: String(c.get("hotkey", "Ctrl+Alt+Space") ?? ""),
      opacity: num(c.get("opacity", 1), 0.3, 1, 1),
      panelOpacity: num(c.get("panelOpacity", 1), 0.5, 1, 1),
      ballSize: Math.round(num(c.get("ballSize", 40), 32, 72, 40)),
      panelWidth: Math.round(num(c.get("panelWidth", 400), 320, 900, 400)),
      panelHeight: Math.round(num(c.get("panelHeight", 560), 360, 1200, 560)),
      show: {
        model: c.get("showModel", true) !== false,
        workspace: c.get("showWorkspace", false) === true,
        permission: c.get("showPermission", false) === true,
        mode: c.get("showMode", false) === true,
        thinkingEffort: c.get("showThinkingEffort", false) === true,
        quickActions: c.get("showQuickActions", true) !== false,
        quickPrompts: c.get("showQuickPrompts", true) !== false
      },
      defaultWorkspace: String(c.get("defaultWorkspace", "") || "").trim(),
      quickPrompts: ocFbPrompts(c.get("quickPrompts"))
    };
  };
  const themeKind = () => { try { return vscode.window.activeColorTheme?.kind ?? 2; } catch { return 2; } };
  const activeThemeColors = () => {
    try {
      const cfg = vscode.workspace.getConfiguration("workbench");
      const name = String(cfg.get("colorTheme") || "Dark 2026");
      for (const ext of vscode.extensions.all) {
        const list = ext.packageJSON?.contributes?.themes;
        if (!Array.isArray(list)) continue;
        const hit = list.find((t) => t && (t.id === name || t.label === name));
        if (hit && typeof hit.path === "string") {
          const fp = path.join(ext.extensionPath, hit.path);
          const raw = fs.readFileSync(fp, "utf8").replace(/\/\*[\s\S]*?\*\/|(^|[^:\\])\/\/.*$/gm, "$1").replace(/,\s*([}\]])/g, "$1");
          const c = JSON.parse(raw)?.colors || {};
          const custom = cfg.get("colorCustomizations") || {};
          const scoped = custom["[" + name + "]"] || {};
          const get = (k) => scoped[k] || custom[k] || c[k] || "";
          return {
            page: get("editor.background") || get("sideBar.background"),
            bg: get("sideBar.background") || get("editorWidget.background") || get("editor.background"),
            fg: get("foreground") || get("editor.foreground"),
            mu: get("descriptionForeground"),
            bd: get("widget.border") || get("panel.border") || get("sideBar.border"),
            hv: get("list.hoverBackground") || get("toolbar.hoverBackground"),
            ac: get("button.background") || get("focusBorder") || get("textLink.foreground"),
            acFg: get("button.foreground"),
            inp: get("input.background") || get("agentsChatInput.background"),
            inpBd: get("input.border") || get("agentsChatInput.border"),
            menu: get("menu.background") || get("editorWidget.background"),
            code: get("textCodeBlock.background"),
            link: get("textLink.foreground"),
            req: get("chat.requestBubbleBackground")
          };
        }
      }
    } catch {}
    return null;
  };
  const writeConfig = () => {
    const s = settings();
    writeJson(F.config, { enabled: s.enabled, showOnStartup: s.showOnStartup, hotkey: s.hotkey, opacity: s.opacity, panelOpacity: s.panelOpacity, ballSize: s.ballSize, panelWidth: s.panelWidth, panelHeight: s.panelHeight, themeKind: themeKind(), themeColors: activeThemeColors() });
  };
  const checkHotkey = () => {
    const s = settings(), st = readJson(F.status);
    if (!s.enabled || !s.hotkey.trim() || !st || st.hotkeyOk !== false) return;
    void vscode.window.showWarningMessage(`悬浮球快捷键「${s.hotkey}」注册失败（可能被其他程序占用或格式不对），请换一个。`, "打开悬浮球设置").then((a) => { if (a) void exec("workbench.action.openSettings", "allde.floatBall"); });
  };
  writeConfig();
  disposables.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (!e.affectsConfiguration("allde.floatBall")) return;
    writeConfig();
    stateCache = { at: 0, p: null };
    if (e.affectsConfiguration("allde.floatBall.hotkey") || e.affectsConfiguration("allde.floatBall.enabled")) setTimeout(checkHotkey, 2000);
  }));
  try { disposables.push(vscode.window.onDidChangeActiveColorTheme(() => writeConfig())); } catch {}
  const sendCommand = (cmd) => writeJson(F.command, { seq: Date.now() + Math.random(), cmd });

  // ---- 面板服务地址：最后获得焦点的窗口接管 ----
  const claim = (force) => {
    if (!port) return;
    if (!force) {
      const cur = readJson(F.endpoint);
      let alive = false;
      if (cur && cur.pid && cur.pid !== process.pid) { try { process.kill(cur.pid, 0); alive = true; } catch {} }
      if (alive) return;
    }
    writeJson(F.endpoint, { port, token, pid: process.pid, at: Date.now() });
  };
  disposables.push(vscode.window.onDidChangeWindowState((s) => { if (s.focused) claim(true); }));

  // ---- 聊天（复用工作区共享记录） ----
  let snapCache = { at: 0, p: null };
  const snapshot = () => {
    const t = Date.now();
    if (snapCache.p && t - snapCache.at < 1200) return snapCache.p;
    const p = exec("allde.workspaceHub.snapshot");
    snapCache = { at: t, p };
    p.catch(() => { if (snapCache.p === p) snapCache = { at: 0, p: null }; });
    return p;
  };
  const bust = () => { snapCache = { at: 0, p: null }; };
  const panelLoops = new Map();
  async function loopRequest(base, route) {
    const target = new URL(base + "/loopback/" + route);
    return new Promise((resolve, reject) => {
      const mod = target.protocol === "https:" ? require("node:https") : http;
      const rq = mod.request(target, { method: "POST", timeout: 15000, headers: { "content-length": "0" } }, reply => {
        const chunks = []; reply.on("data", b => chunks.push(b)); reply.on("error", reject);
        reply.on("end", () => {
          if ((reply.statusCode || 500) >= 400) return reject(new OcFbHttpError(502, route === "start-cancellable" && reply.statusCode === 404 ? "语音服务不支持可停止录音，请使用新版 Hark ASR。" : "系统声音服务返回 " + reply.statusCode));
          try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch { reject(new OcFbHttpError(502, "系统声音服务返回异常。")); }
        });
      });
      rq.on("timeout", () => rq.destroy(new Error("系统声音服务超时"))); rq.on("error", reject); rq.end();
    });
  }
  async function releasePanelLoop(id) {
    const entry = panelLoops.get(id); if (!entry) return;
    await loopRequest(entry.base, id + "/cancel");
    clearTimeout(entry.timer); panelLoops.delete(id);
  }
  const FLOAT_KEYS = "allde.floatBall.chatKeys";
  const floatKeys = () => { const v = context.globalState.get(FLOAT_KEYS); return Array.isArray(v) ? v.filter((k) => typeof k === "string") : []; };
  const markFloat = (key) => { if (!key) return; const list = [key, ...floatKeys().filter((k) => k !== key)].slice(0, 300); void context.globalState.update(FLOAT_KEYS, list); };
  let queue = Promise.resolve();
  const serial = (fn) => { const run = queue.then(fn, fn); queue = run.catch(() => void 0); return run; };
  const isKey = (k) => typeof k === "string" && /^[a-f0-9]{64}$/.test(k);
  let stateCache = { at: 0, p: null };
  async function fbResource(key, writable = false) {
    if (!isKey(key)) throw new OcFbHttpError(400, "请指定目标对话。");
    const record = await exec("allde.workspaceHub.readChat", key);
    if (record?.key !== key || record.deleted || typeof record.sessionResource !== "string" || !record.sessionResource) throw new OcFbHttpError(409, "目标对话未同步或已改变。");
    if (writable) {
      const snap = await snapshot();
      if (record.readOnly || !snap?.workspaceId || record.workspace?.id !== snap.workspaceId) throw new OcFbHttpError(409, "这个对话为只读。");
    }
    return record.sessionResource;
  }
  const fbState = (model, resource) => {
    const t = Date.now(); const m = typeof model === "string" ? model.slice(0, 400) : "";
    if (stateCache.p && stateCache.m === m && stateCache.resource === resource && t - stateCache.at < 1000) return stateCache.p;
    const p = exec("allde.chat.floatBall", { action: "state", sessionResource: resource, ...(m ? { model: m } : {}) }).catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
    stateCache = { at: t, p, m, resource };
    return p;
  };

  // ---- HTTP ----
  const sendJson = (res, code, obj) => {
    const body = Buffer.from(JSON.stringify(obj));
    res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "content-length": body.length, "x-content-type-options": "nosniff" });
    res.end(body);
  };
  const readBody = (req, max) => new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on("data", (c) => { n += c.length; if (n > max) { reject(new OcFbHttpError(413, "请求太大。")); req.destroy(); return; } chunks.push(c); });
    req.on("end", () => { try { resolve(n ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch { reject(new OcFbHttpError(400, "请求格式不对。")); } });
    req.on("error", reject);
  });
  const cookieOk = (req) => String(req.headers.cookie || "").split(/;\s*/).some((c) => c === "ocfb=" + token);
  const safeEq = (a, b) => { const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || "")); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
  const serveFile = (res, file, type, extra) => {
    let data;
    try { data = fs.readFileSync(file); } catch { return sendJson(res, 404, { error: "没有这个文件。" }); }
    res.writeHead(200, { "content-type": type, "cache-control": "no-store", "content-length": data.length, "x-content-type-options": "nosniff", ...(extra || {}) });
    res.end(data);
  };

  async function api(req, res, url, method) {
    const p = url.pathname;
    if (p === "/fb/api/state" && method === "GET") {
      const s = settings();
      const key = url.searchParams.get("key") || "";
      const resource = key ? await fbResource(key) : "";
      const st = await fbState(url.searchParams.get("model") || "", resource);
      let workspace = null;
      if (s.show.workspace) {
        try { workspace = await exec("allde.chat.webWorkspace", { action: "list", sessionResource: resource }); } catch {}
      }
      let permission = "ask";
      try { permission = String(vscode.workspace.getConfiguration("allde.chat").get("permissionMode", "ask") || "ask"); } catch {}
      if (resource) {
        try { const cfg = await exec("allde.chat.sessionConfig", { op: "get", sessionResource: resource }); permission = String(cfg?.perm?.mode || permission); } catch {}
      }
      let models = Array.isArray(st?.models) ? st.models : null;
      if (!models) {
        try {
          const hasDutyRegistry = typeof globalThis.__ocDuty?.models === "function";
          const dutyAll = hasDutyRegistry ? (globalThis.__ocDuty.models() || []) : [];
          models = (await vscode.lm.selectChatModels({})).map((m) => {
            const isDuty = String(m.id || "").startsWith("oc-duty:");
            const d = isDuty ? dutyAll.find((x) => x.name === String(m.id).slice(8) || x.name === m.name) : null;
            if (isDuty && hasDutyRegistry && !d) return null;
            const inUse = !!d?.inUse;
            const statusCore = d ? (inUse ? (d.away ? "断线 · 使用中" : "使用中") : (d.away ? "断线等待中" : "值守中")) : (isDuty ? "值守中" : "");
            const where = String(d?.usingWhere || "").trim();
            const extra = d?.extraCount > 0 ? ` (+${d.extraCount})` : (d?.queued > 0 ? ` · 排队 ${d.queued}` : "");
            const dutyStatus = isDuty ? (inUse ? `${statusCore}${where ? " · " + where : ""}${extra}` : statusCore) : "";
            return { identifier: `${m.vendor}/${m.id}`, vendor: m.vendor, id: m.id, name: m.name, family: m.family, vision: null, group: isDuty ? (d?.away ? "值守 AI · 断线等待中" : "值守 AI") : "", duty: isDuty, dutyStatus, dutyInUse: inUse, tooltip: isDuty ? `${m.name}（${dutyStatus}）` : m.name };
          }).filter(Boolean);
        } catch { models = []; }
      }
      return sendJson(res, 200, {
        settings: { show: s.show, quickPrompts: s.quickPrompts, defaultWorkspace: s.defaultWorkspace, hotkey: s.hotkey },
        themeKind: themeKind(), themeColors: activeThemeColors(),
        models, model: String(st?.model || ""), modes: Array.isArray(st?.modes) ? st.modes : [], mode: String(st?.mode || ""), effort: st?.effort || null,
        permission, workspace, workbenchError: st?.error || ""
      });
    }
    if (p === "/fb/api/sessions" && method === "GET") {
      const snap = await snapshot();
      const fk = new Set(floatKeys());
      const chats = (Array.isArray(snap?.chats) ? snap.chats : []).filter((c) => c && !c.deleted && isKey(c.key))
        .sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0)).slice(0, 40)
        .map((c) => ({ key: c.key, title: String(c.title || "新对话").slice(0, 200), lastMessageAt: c.lastMessageAt || 0, running: c.status === "running", own: c.workspace?.id === snap.workspaceId, workspace: String(c.workspace?.name || ""), float: fk.has(c.key) }));
      return sendJson(res, 200, { chats });
    }
    if (p === "/fb/api/chat" && method === "GET") {
      const key = url.searchParams.get("key") || "";
      if (!isKey(key)) throw new OcFbHttpError(400, "对话标识无效。");
      const [record, snap] = await Promise.all([exec("allde.workspaceHub.readChat", key), snapshot().catch(() => void 0)]);
      if (!record || record.deleted) throw new OcFbHttpError(404, "对话不存在（可能已在主面板删除）。");
      const view = ocWrNormalizeChat(record, snap?.workspaceId);
      const attachmentsOf = (r) => (Array.isArray(r?.variableData?.variables) ? r.variableData.variables : []).filter((v) => v && (v.kind === "image" || v.kind === "file" || v.kind === "directory")).slice(0, 12).map((v) => ({ kind: v.kind === "image" ? "image" : "file", name: String(v.name || "").slice(0, 120) }));
      const reqs = Array.isArray(record.data?.requests) ? record.data.requests : [];
      for (const t of view.turns) { const r = reqs.find((x) => String(x?.requestId || "") === t.id); const at = attachmentsOf(r); if (at.length) t.attachments = at; }
      const listed = (snap?.chats || []).find((c) => c.key === key);
      let running = view.active === true || listed?.status === "running";
      // 共享记录在一轮结束时才完整写盘；生成中直接从电脑上的聊天模型取最后一轮（流式显示）
      if (running && record.sessionResource) {
        try {
          const live = await exec("allde.chat.floatBall", { action: "live", sessionResource: String(record.sessionResource) });
          if (live?.ok && Array.isArray(live.requests) && live.requests.length) {
            const lt = ocWrNormalizeChat({ data: { requests: live.requests }, active: live.busy === true }, "").turns[0];
            if (lt) {
              const at = attachmentsOf(live.requests[0]);
              if (at.length) lt.attachments = at;
              if (live.busy && (lt.state === "cancelled" || lt.state === "complete")) lt.state = "pending";
              const i = view.turns.findIndex((x) => x.id === lt.id);
              if (i >= 0) view.turns[i] = lt; else view.turns.push(lt);
            }
            if (!live.busy) running = listed?.status === "running" && view.active === true;
          }
        } catch {}
      }
      let approvals = [];
      const resource = String(record.sessionResource || "");
      if (running && resource) {
        try { const r = await exec("allde.chat.pendingConfirmations"); approvals = (r?.items || []).filter((i) => i && i.sessionResource === resource).slice(0, 10); } catch {}
      }
      // 等待确认时电脑上的这一轮还没结束（共享记录里可能被记成「已停止」）
      if (approvals.length && view.turns.length) { const lt = view.turns[view.turns.length - 1]; if (lt.state === "cancelled" || lt.state === "complete") lt.state = "input"; running = true; }
      return sendJson(res, 200, { chat: { ...view, running }, sessionResource: resource, approvals });
    }
    // fb-ctx-20261126：「添加上下文」下拉的数据（与聊天输入栏 "+" 下拉同源：当前文件 / 选区 / 已打开 / 工作区文件夹 / 问题 / 终端；搜索时加文件、文件夹、符号）
    if (p === "/fb/api/manage-providers" && method === "POST") {
      await exec("allde.chat.floatBall", { action: "manageProviders" });
      return sendJson(res, 200, { ok: true });
    }
    if (p === "/fb/api/dictation") {
      const body = method === "POST" ? await readBody(req, 64 * 1024) : null;
      const set = method === "POST" && body && typeof body === "object" && body.key ? { key: String(body.key), value: String(body.value ?? "") } : undefined;
      const r = await exec("allde.chat.floatBall", { action: "dictation", set });
      return sendJson(res, 200, r || { mic: "", micLabel: "", source: "mic", language: "zh" });
    }
    // fix37：思考强度 / 额外配置下拉的数据（与聊天输入栏的模型配置下拉同源，档位来自模型自己声明的配置）
    if (p === "/fb/api/model-config" && method === "GET") {
      const key = url.searchParams.get("key") || "";
      const resource = key ? await fbResource(key, true) : "";
      const r = await exec("allde.chat.floatBall", { action: "modelConfig", sessionResource: resource, model: String(url.searchParams.get("model") || "").slice(0, 400) });
      return sendJson(res, 200, r || { sections: [] });
    }
    if (p === "/fb/api/ctx" && method === "GET") {
      const r = await exec("allde.chat.floatBall", { action: "ctx" });
      return sendJson(res, 200, r || {});
    }
    if (p === "/fb/api/ctx-search" && method === "GET") {
      const q = String(url.searchParams.get("q") || "").slice(0, 200);
      const r = await exec("allde.chat.floatBall", { action: "ctxSearch", q });
      return sendJson(res, 200, r || { q, files: [], folders: [], symbols: [] });
    }
    if (p === "/fb/api/context" && method === "GET") {
      const what = url.searchParams.get("what") === "file" ? "file" : "selection";
      const ed = vscode.window.activeTextEditor || vscode.window.visibleTextEditors?.[0];
      if (!ed) throw new OcFbHttpError(404, "AllDe 里没有打开的编辑器。");
      const doc = ed.document;
      const file = doc.uri.scheme === "file" ? doc.uri.fsPath : "";
      const name = file ? path.basename(file) : String(doc.uri.path || "").split("/").pop() || "未命名";
      if (what === "file") {
        if (!file) throw new OcFbHttpError(404, "活动编辑器不是磁盘上的文件。");
        return sendJson(res, 200, { kind: "file", path: file, name, dirty: doc.isDirty === true });
      }
      const parts = ed.selections.filter((s) => !s.isEmpty).map((s) => doc.getText(s));
      const text = parts.join("\n\n");
      if (!text.trim()) throw new OcFbHttpError(404, "活动编辑器里没有选中内容。");
      const s0 = ed.selections.find((s) => !s.isEmpty) || ed.selection;
      return sendJson(res, 200, { kind: "selection", text: text.slice(0, 100000), truncated: text.length > 100000, name, path: file, language: doc.languageId, lines: `${s0.start.line + 1}-${s0.end.line + 1}` });
    }
    if (method !== "POST") throw new OcFbHttpError(405, "不支持的方法。");
    // fb-redo-20261126：面板的语音输入。录音原样转给电脑上的语音识别服务（与网页端同一个，ALLDE_SEE_NOW_ASR_*）
    // 识别「电脑声音」时先让本地识别服务开始录系统声音（WASAPI loopback），停止录音时把 id 一起交上去混音
    if (p === "/fb/api/asr-loop") {
      const action = url.searchParams.get("action") || "start";
      if (action !== "start") {
        const id = url.searchParams.get("loop") || "";
        if (!/^[a-f0-9]{32}$/.test(id) || !["stop", "cancel"].includes(action)) throw new OcFbHttpError(400, "无效的录音请求。");
        const entry = panelLoops.get(id);
        if (action === "cancel") await releasePanelLoop(id);
        else if (entry) await loopRequest(entry.base, id + "/stop");
        else throw new OcFbHttpError(410, "系统录音已结束。");
        return sendJson(res, 200, { ok: true });
      }
      const base = String(process.env.ALLDE_SEE_NOW_ASR_BASE_URL || "http://127.0.0.1:8765/v1").replace(/\/+$/, "");
      // Never fall back to starting an older, uncancellable recorder.
      const r = await loopRequest(base, "start-cancellable"), id = String(r.id || "");
      if (!/^[a-f0-9]{32}$/.test(id)) throw new OcFbHttpError(502, "系统录音编号无效。");
      const timer = setTimeout(() => panelLoops.delete(id), 185000); timer.unref?.();
      panelLoops.set(id, { base, timer });
      const discard = () => { void releasePanelLoop(id).catch(() => {}); };
      if (res.destroyed || r.error) { discard(); if (res.destroyed) return; throw new OcFbHttpError(502, String(r.error)); }
      res.once("close", () => { if (!res.writableFinished) discard(); });
      return sendJson(res, 200, { id, device: r.device || null });
    }
    if (p === "/fb/api/asr") {
      const audio = await new Promise((resolve, reject) => {
        let total = 0; const chunks = [];
        req.on("data", (c) => { total += c.length; if (total > 25 * 1024 * 1024) { reject(new OcFbHttpError(413, "录音太长了。")); req.destroy(); return; } chunks.push(c); });
        req.on("end", () => resolve(Buffer.concat(chunks)));
        req.on("error", reject);
      });
      const source = url.searchParams.get("source"), loop = url.searchParams.get("loop") || "";
      const hasLoop = source === "mix" || source === "system";
      if (hasLoop && !panelLoops.has(loop)) throw new OcFbHttpError(410, "系统录音已结束。");
      if (!audio.length && source !== "system") throw new OcFbHttpError(400, "没有收到录音。");
      const env = process.env;
      const base = hasLoop ? panelLoops.get(loop).base : String(env.ALLDE_SEE_NOW_ASR_BASE_URL || "http://127.0.0.1:8765/v1").replace(/\/+$/, "");
      const ctype = String(req.headers["content-type"] || "audio/webm").split(";")[0].trim().toLowerCase();
      const ext = ctype.includes("ogg") ? "ogg" : ctype.includes("mp4") || ctype.includes("aac") ? "m4a" : ctype.includes("wav") ? "wav" : "webm";
      const boundary = "----ocfbasr" + crypto.randomBytes(12).toString("hex");
      const field = (name, value) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`, "utf8");
      const form = Buffer.concat([
        field("model", env.ALLDE_SEE_NOW_ASR_MODEL || "whisper-1"),
        field("language", /^(zh|auto|en|ja|ko)$/.test(url.searchParams.get("lang") || "") ? url.searchParams.get("lang") : (env.ALLDE_SEE_NOW_ASR_LANGUAGE || "zh")),
        ...(hasLoop ? [field("source", source), field("loopback_id", loop)] : []),
        ...(audio.length ? [Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="speech.${ext}"\r\nContent-Type: ${ctype}\r\n\r\n`, "utf8"), audio, Buffer.from("\r\n")] : []),
        Buffer.from(`--${boundary}--\r\n`, "utf8")
      ]);
      const target = new URL(base + "/audio/transcriptions");
      const text = await new Promise((resolve, reject) => {
        const mod = target.protocol === "https:" ? require("node:https") : http;
        const r = mod.request(target, { method: "POST", timeout: 180000, headers: { "content-type": `multipart/form-data; boundary=${boundary}`, "content-length": String(form.length), ...(env.ALLDE_SEE_NOW_ASR_KEY ? { authorization: `Bearer ${env.ALLDE_SEE_NOW_ASR_KEY}` } : {}) } }, (res2) => {
          const parts = []; res2.on("data", (c) => parts.push(c));
          res2.on("end", () => {
            const raw = Buffer.concat(parts).toString("utf8");
            if ((res2.statusCode || 500) >= 400) return reject(new OcFbHttpError(502, "语音识别服务出错（" + res2.statusCode + "）：" + raw.slice(0, 200)));
            try { resolve(String(JSON.parse(raw).text || "")); } catch { resolve(raw.trim()); }
          });
        });
        r.on("timeout", () => r.destroy(new Error("超时")));
        r.on("error", (e) => reject(new OcFbHttpError(502, "连不上语音识别服务 " + base + "：" + (e && e.message || e) + "。请确认电脑上的语音识别服务在运行。")));
        res.once("close", () => { if (!res.writableFinished) r.destroy(new Error("录音请求已取消")); });
        r.end(form);
      }).finally(() => { if (hasLoop) void releasePanelLoop(loop).catch(() => {}); });
      log(`asr ${audio.length} bytes -> ${text.length} chars`);
      return sendJson(res, 200, { text: text.trim() });
    }
    const body = await readBody(req, 64 * 1024 * 1024);
    if (p === "/fb/api/send") {
      const s = settings();
      const text = String(body.text || "").trim();
      if (!text) throw new OcFbHttpError(400, "消息为空。");
      if (text.length > 2e5) throw new OcFbHttpError(413, "消息太长。");
      if (body.key && !isKey(body.key)) throw new OcFbHttpError(400, "对话标识无效。");
      const key = body.key || "";
      const sessionResource = key ? await fbResource(key, true) : "";
      const images = [], files = [];
      for (const att of Array.isArray(body.attachments) ? body.attachments.slice(0, 24) : []) {
        const f = String(att?.path || "");
        let st = null;
        try { st = path.isAbsolute(f) ? fs.statSync(f) : null; } catch {}
        if (!st) throw new OcFbHttpError(400, "附件不存在：" + (f || "（空）"));
        const mime = OC_FB_IMAGE_TYPES[path.extname(f).toLowerCase()];
        if (mime && st.isFile() && att.kind !== "file") {
          if (st.size > 20 * 1024 * 1024) throw new OcFbHttpError(413, "图片太大（超过 20 MB）：" + path.basename(f));
          images.push({ path: f, name: String(att.name || path.basename(f)).slice(0, 120), mime, data: fs.readFileSync(f).toString("base64") });
        } else files.push(f);
      }
      if (key) {
        const snap = await snapshot().catch(() => void 0);
        const listed = (snap?.chats || []).find((c) => c.key === key);
        if (listed?.status === "running") throw new OcFbHttpError(409, "这个对话还在生成，等它结束后再发。");
      }
      let workspace = null;
      if (!key) {
        const w = body.workspace && typeof body.workspace === "object" && body.workspace.path ? body.workspace : (s.defaultWorkspace ? { path: s.defaultWorkspace, name: path.basename(s.defaultWorkspace) } : null);
        if (w) { let ok = false; try { ok = fs.statSync(String(w.path)).isDirectory(); } catch {} if (ok) workspace = { path: String(w.path), name: String(w.name || path.basename(String(w.path))) }; else log("默认工作区不存在，忽略：" + w.path); }
      }
      const contexts = [];
      for (const c of Array.isArray(body.contexts) ? body.contexts.slice(0, 40) : []) {
        if (!c || typeof c !== "object") continue;
        const type = c.type === "folder" ? "folder" : c.type === "terminal" ? "terminal" : c.type === "file" ? "file" : "";
        if (!type) continue;
        const o = { type };
        if (type === "terminal") { o.id = Number(c.id) || 0; contexts.push(o); continue; }
        if (typeof c.uri === "string" && c.uri) o.uri = c.uri.slice(0, 4000);
        else if (typeof c.path === "string" && path.isAbsolute(c.path)) o.path = c.path;
        else continue;
        if (Array.isArray(c.range) && c.range.length === 4) o.range = c.range.map((n) => Number(n) || 1);
        if (typeof c.name === "string") o.name = c.name.slice(0, 300);
        contexts.push(o);
      }
      const model = body.model && typeof body.model === "object" ? { vendor: String(body.model.vendor || "").slice(0, 200), id: String(body.model.id || "").slice(0, 300) } : null;
      const draftConfig = !key && body.draftConfig && typeof body.draftConfig === "object" ? body.draftConfig : undefined;
      const r = await serial(() => exec("allde.chat.floatBall", { action: "send", key, sessionResource, text, model, draftConfig, mode: typeof body.mode === "string" ? body.mode.slice(0, 100) : "", images, files, contexts, workspace }));
      bust();
      let actual = "";
      const resource = String(r?.sessionResource || "");
      for (let i = 0; i < 25 && resource && !actual; i++) {
        try { const k = await exec("allde.workspaceHub.chatKey", resource); if (isKey(k)) { const rec = await exec("allde.workspaceHub.readChat", k).catch(() => null); if (rec && !rec.deleted && rec.sessionResource === resource) actual = k; } } catch {}
        if (!actual) await delay(i < 5 ? 200 : 400);
      }
      if (!actual) {
        bust();
        const snap = await snapshot().catch(() => void 0);
        const exact = (snap?.chats || []).filter((c) => resource && c && !c.deleted && c.sessionResource === resource && c.workspace?.id === snap?.workspaceId);
        actual = exact.length === 1 && isKey(exact[0].key) ? exact[0].key : "";
      }
      if (actual) markFloat(actual);
      log(`sent (${images.length} 图 / ${files.length} 文件) → ${String(actual).slice(0, 8)}`);
      return sendJson(res, 200, { ok: true, key: actual, images: r?.images ?? images.length, files: r?.files ?? files.length });
    }
    if (p === "/fb/api/stop") {
      if (!isKey(body.key)) throw new OcFbHttpError(400, "必须指定要停止的对话。");
      const record = await exec("allde.workspaceHub.readChat", body.key).catch(() => null);
      if (!record?.sessionResource || record.deleted || record.readOnly || (record.key && record.key !== body.key)) throw new OcFbHttpError(409, "目标会话不可用，没有停止任何对话。");
      await exec("allde.chat.floatBall", { action: "stop", sessionResource: String(record.sessionResource) });
      bust();
      return sendJson(res, 200, { ok: true });
    }
    if (p === "/fb/api/open") {
      if (!isKey(body.key)) throw new OcFbHttpError(400, "对话标识无效。");
      await exec("allde.chat.openSharedSession", body.key);
      return sendJson(res, 200, { ok: true });
    }
    if (p === "/fb/api/approve") {
      if (typeof body.sessionResource !== "string" || typeof body.id !== "string") throw new OcFbHttpError(400, "缺少审批信息。");
      const resource = await fbResource(body.key, true);
      if (resource !== body.sessionResource) throw new OcFbHttpError(409, "确认卡片不属于当前会话。");
      const ok = await exec("allde.chat.resolveConfirmation", { sessionResource: body.sessionResource, id: body.id, allow: body.allow === true, ...(typeof body.option === "string" ? { option: body.option } : {}) });
      return sendJson(res, 200, { ok: ok === true });
    }
    if (p === "/fb/api/setting") {
      const what = String(body.what || "");
      if (what === "permission") {
        const v = String(body.value || "");
        if (!["ask", "auto", "fullAuto", "readonly"].includes(v)) throw new OcFbHttpError(400, "无效的权限模式。");
        const resource = await fbResource(body.chatKey || body.key, true);
        await exec("allde.chat.sessionConfig", { op: "set", sessionResource: resource, patch: { perm: { mode: v } } });
        return sendJson(res, 200, { ok: true });
      }
      if (what === "effort") {
        const r = await exec("allde.chat.floatBall", { action: "effort", sessionResource: await fbResource(body.chatKey, true), model: typeof body.model === "string" ? body.model : "", value: body.value });
        stateCache = { at: 0, p: null };
        return sendJson(res, 200, { ok: true, effort: r || null });
      }
      if (what === "modelConfig") {
        const r = await exec("allde.chat.floatBall", { action: "modelConfig", sessionResource: await fbResource(body.chatKey, true), model: typeof body.model === "string" ? body.model.slice(0, 400) : "", set: { key: String(body.key || "").slice(0, 200), value: body.value } });
        stateCache = { at: 0, p: null };
        return sendJson(res, 200, { ok: true, config: r || null });
      }
      if (what === "workspace") {
        if (!isKey(body.key)) throw new OcFbHttpError(400, "新对话的工作区在发送时设置。");
        const resource = await fbResource(body.key, true);
        const e = body.value && typeof body.value === "object" ? body.value : {};
        const r = await exec("allde.chat.webWorkspace", { action: "set", sessionResource: resource, entry: { kind: e.kind === "home" ? "home" : "folder", path: String(e.path || ""), name: String(e.name || "") } });
        return sendJson(res, 200, { ok: true, workspace: r || null });
      }
      throw new OcFbHttpError(400, "不支持的设置。");
    }
    if (p === "/fb/api/command") {
      const id = String(body.id || "");
      if (id === "openSettings") { await exec("workbench.action.openSettings", "allde.floatBall"); try { await exec("allde.chat.focusWindow"); } catch {} return sendJson(res, 200, { ok: true }); }
      if (id === "toggle") { sendCommand("toggle"); return sendJson(res, 200, { ok: true }); }
      throw new OcFbHttpError(400, "不支持的命令。");
    }
    throw new OcFbHttpError(404, "未知接口。");
  }

  const server = http.createServer((req, res) => {
    const handle = async () => {
      const remote = String(req.socket.remoteAddress || "");
      if (!/^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(remote)) throw new OcFbHttpError(403, "只允许本机访问。");
      const host = String(req.headers.host || "");
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) throw new OcFbHttpError(403, "Host 不对。");
      const origin = req.headers.origin;
      if (origin && origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) throw new OcFbHttpError(403, "跨站请求被拒绝。");
      const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
      const method = String(req.method || "GET").toUpperCase();
      const p = url.pathname;
      if (p === "/fb/panel" && method === "GET") {
        if (!safeEq(url.searchParams.get("t"), token) && !cookieOk(req)) throw new OcFbHttpError(403, "令牌不对。");
        return serveFile(res, path.join(media, "panel.html"), "text/html; charset=utf-8", { "content-security-policy": CSP, "set-cookie": `ocfb=${token}; Path=/fb; HttpOnly; SameSite=Strict`, "referrer-policy": "no-referrer" });
      }
      if (p.startsWith("/fb/api/")) {
        if (!safeEq(req.headers["x-ocfb-token"], token)) throw new OcFbHttpError(403, "令牌不对。");
        return api(req, res, url, method);
      }
      if (method === "GET" && cookieOk(req)) {
        const name = p.slice("/fb/".length);
        if (OC_FB_STATIC[name]) return serveFile(res, path.join(media, name), OC_FB_STATIC[name]);
        if (name === "codicon.ttf") return serveFile(res, path.join(appRoot, "out", "media", "codicon.ttf"), "font/ttf");
      }
      throw new OcFbHttpError(404, "没有这个页面。");
    };
    handle().catch((e) => {
      const status = e instanceof OcFbHttpError ? e.status : 500;
      if (status === 500) log("接口出错 " + (req.url || "").split("?")[0] + "：" + (e instanceof Error ? e.message : String(e)));
      if (!res.headersSent) sendJson(res, status, { error: e instanceof Error ? e.message : String(e) });
      else try { res.end(); } catch {}
    });
  });
  server.on("error", (e) => log("服务出错：" + (e instanceof Error ? e.message : String(e))));
  server.listen(0, "127.0.0.1", () => {
    port = server.address().port;
    claim(vscode.window.state?.focused === true);
    log(`面板服务 127.0.0.1:${port}`);
  });

  // ---- 状态栏按钮：显示 / 隐藏悬浮球（fb-redo-20261126） ----
  try {
    const sbi = vscode.window.createStatusBarItem("allde.floatBall", vscode.StatusBarAlignment.Right, 1000);
    sbi.name = "AllDe 悬浮球";
    sbi.command = "allde.floatBall.toggle";
    const sbUpdate = () => {
      const s = readJson(F.status);
      const vis = settings().enabled && !!s && (s.visible === true || s.ballVisible === true || s.panelVisible === true);
      sbi.text = "$(comment-discussion)";
      sbi.tooltip = vis ? "隐藏悬浮球" : "显示悬浮球";
      sbi.show();
    };
    sbUpdate();
    fs.watchFile(F.status, { interval: 700 }, sbUpdate);
    disposables.push({ dispose() { try { fs.unwatchFile(F.status, sbUpdate); } catch {} sbi.dispose(); } });
    disposables.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("allde.floatBall.enabled")) sbUpdate(); }));
  } catch (e) { log("状态栏按钮创建失败：" + (e instanceof Error ? e.message : String(e))); }

  // ---- 命令 ----
  const enable = async () => { if (conf().get("enabled", true) === false) { await conf().update("enabled", true, vscode.ConfigurationTarget.Global); writeConfig(); await delay(900); } };
  disposables.push(
    vscode.commands.registerCommand("allde.floatBall.toggle", async () => {
      if (conf().get("enabled", true) === false) { await enable(); sendCommand("show"); return; }
      sendCommand("toggle");
    }),
    vscode.commands.registerCommand("allde.floatBall.togglePanel", async () => { await enable(); sendCommand("panel"); }),
    vscode.commands.registerCommand("allde.floatBall.openSettings", () => exec("workbench.action.openSettings", "allde.floatBall")),
    vscode.commands.registerCommand("allde.floatBall.status", () => ({ port, endpoint: readJson(F.endpoint)?.pid === process.pid, status: readJson(F.status), settings: settings() }))
  );
  return {
    dispose() {
      for (const d of disposables) { try { d.dispose(); } catch {} }
      for (const id of panelLoops.keys()) void releasePanelLoop(id).catch(() => {});
      try { server.close(); } catch {}
      try { const cur = readJson(F.endpoint); if (cur && cur.pid === process.pid && cur.port === port) fs.unlinkSync(F.endpoint); } catch {}
    }
  };
}
export { ocRegisterFloatBall, ocFbPrompts };
