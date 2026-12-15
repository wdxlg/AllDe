// antigravity-acp-20261213: 内置「反重力」模型组。
// 合规做法：AllDe 不碰反重力的登录令牌，也不把它当裸模型接入自己的智能体循环；
// 而是启动官方、未修改的 Antigravity CLI（agy acp，Agent Client Protocol，stdio JSON-RPC），
// 由 agy 自己登录、自己调用工具和改文件，AllDe 只负责界面：发用户这句话、显示它的回复/工具进度、转交权限确认。
// Google 2026-11-30 条款第 6 节明确允许「用第三方界面包装未修改的 Antigravity（例如通过 ACP）」。
// 模型列表来自 agy 的 session/new（随 agy 自动更新，无需写死）。
import { __toESM } from "./module-0000.mjs";
var vscodeA = __toESM(require("vscode"));
var fsA = __toESM(require("node:fs"));
var pathA = __toESM(require("node:path"));
var osA = __toESM(require("node:os"));
var cpA = __toESM(require("node:child_process"));

export const ANTIGRAVITY_VENDOR = "allde-antigravity";
const MODEL_PREFIX = "agy:";
const SETUP_MODEL_ID = MODEL_PREFIX + "__setup__";
const MODELS_KEY = "allde.antigravity.models.v1";
const SESSIONS_KEY = "allde.antigravity.sessions.v1";
const MODEL_REFRESH_MS = 6 * 36e5;
const INSTALL_PS = "irm https://antigravity.google/cli/install.ps1 | iex";
const INSTALL_SH = "curl -fsSL https://antigravity.google/cli/install.sh | bash";

let ctxA, logA = () => {};
const changeEmitter = new vscodeA.EventEmitter();

function exists(p) { try { return Boolean(p) && fsA.statSync(p).isFile(); } catch { return false; } }

/** 找官方 agy：设置 allde.antigravity.path > 环境变量 AGY_PATH > 官方安装位置 > PATH */
export function findAgy() {
  const configured = String(vscodeA.workspace.getConfiguration("allde").get("antigravity.path", "") || "").trim();
  const win = process.platform === "win32";
  const candidates = [configured, process.env.AGY_PATH,
    win ? pathA.join(process.env.LOCALAPPDATA || pathA.join(osA.homedir(), "AppData", "Local"), "agy", "bin", "agy.exe") : "",
    pathA.join(osA.homedir(), ".local", "bin", win ? "agy.exe" : "agy")];
  for (const c of candidates) if (exists(c)) return c;
  for (const dir of String(process.env.PATH || "").split(pathA.delimiter)) {
    for (const name of win ? ["agy.exe"] : ["agy"]) { const p = pathA.join(dir, name); if (exists(p)) return p; }
  }
  return void 0;
}

// ---------- ACP 连接（一个 agy acp 进程，多个会话） ----------
class AcpConnection {
  constructor(bin) {
    this.bin = bin; this.nextId = 1; this.pending = new Map(); this.listeners = new Map(); this.buf = "";
    this.proc = cpA.spawn(bin, ["acp"], { cwd: osA.homedir(), stdio: ["pipe", "pipe", "pipe"], windowsHide: true, env: process.env });
    this.closed = false;
    this.proc.stdout.setEncoding("utf8");
    this.proc.stdout.on("data", (d) => this.onData(d));
    this.proc.stderr.setEncoding("utf8");
    this.proc.stderr.on("data", (d) => { const t = String(d).trim(); if (t) logA(`[antigravity] ${t.slice(0, 400)}`); });
    const fail = (why) => {
      if (this.closed) return; this.closed = true;
      for (const p of this.pending.values()) p.reject(new Error(why));
      this.pending.clear();
      for (const l of this.listeners.values()) try { l.onClose?.(why); } catch {}
    };
    this.proc.on("error", (e) => fail(`无法启动 agy：${e.message}`));
    this.proc.on("exit", (code) => fail(`agy acp 已退出（代码 ${code}）`));
  }
  onData(chunk) {
    this.buf += chunk;
    let i;
    while ((i = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, i).trim(); this.buf = this.buf.slice(i + 1);
      if (!line) continue;
      let msg; try { msg = JSON.parse(line); } catch { continue; }
      this.onMessage(msg);
    }
  }
  send(obj) { if (!this.closed) this.proc.stdin.write(JSON.stringify(obj) + "\n"); }
  request(method, params) {
    if (this.closed) return Promise.reject(new Error("agy acp 未运行"));
    const id = this.nextId++;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.send({ jsonrpc: "2.0", id, method, params }); });
  }
  notify(method, params) { this.send({ jsonrpc: "2.0", method, params }); }
  async onMessage(msg) {
    if (msg.id !== void 0 && msg.method === void 0) {
      const p = this.pending.get(msg.id); if (!p) return; this.pending.delete(msg.id);
      if (msg.error) { const e = new Error(msg.error.message || "ACP 错误"); e.code = msg.error.code; e.data = msg.error.data; p.reject(e); } else p.resolve(msg.result);
      return;
    }
    const sessionId = msg.params?.sessionId;
    const l = sessionId ? this.listeners.get(sessionId) : void 0;
    if (msg.method === "session/update") { try { l?.onUpdate?.(msg.params.update); } catch {} return; }
    if (msg.id === void 0) return;
    if (msg.method === "session/request_permission") {
      let result = { outcome: { outcome: "cancelled" } };
      try { if (l?.onPermission) result = await l.onPermission(msg.params); } catch {}
      this.send({ jsonrpc: "2.0", id: msg.id, result });
      return;
    }
    // 没声明文件/终端能力，其它请求一律不支持
    this.send({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `AllDe 不支持 ${msg.method}` } });
  }
  dispose() { this.closed = true; try { this.proc.kill(); } catch {} }
}

let conn, connReady;
async function connection() {
  if (conn && !conn.closed && connReady) return connReady;
  const bin = findAgy();
  if (!bin) throw Object.assign(new Error("未找到 Antigravity CLI（agy）"), { code: "AGY_MISSING" });
  conn = new AcpConnection(bin);
  const c = conn;
  connReady = c.request("initialize", {
    protocolVersion: 1,
    clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
    clientInfo: { name: "AllDe", version: "1" }
  }).then((info) => { c.info = info || {}; logA(`[antigravity] 已连接 agy（${c.bin}）`); return c; });
  connReady.catch(() => { if (conn === c) { conn = void 0; connReady = void 0; } });
  return connReady;
}

async function withAuth(c, run, onAuth) {
  try { return await run(); } catch (e) {
    const authNeeded = e?.code === -32000 || /auth/i.test(String(e?.message || ""));
    const methods = Array.isArray(c.info?.authMethods) ? c.info.authMethods : [];
    if (!authNeeded || !methods.length) throw e;
    onAuth?.();
    await c.request("authenticate", { methodId: methods[0].id });
    return run();
  }
}

function modelsFrom(result) {
  const list = result?.models?.availableModels;
  return Array.isArray(list) ? list.filter((m) => m && typeof m.modelId === "string").map((m) => ({ id: m.modelId, name: String(m.name || m.modelId), description: String(m.description || "") })) : [];
}

// ---------- 模型列表（给模型选择器） ----------
let refreshing, lastRefresh = 0;
export async function refreshAntigravityModels(force = false) {
  if (!force && Date.now() - lastRefresh < MODEL_REFRESH_MS) return;
  if (refreshing) return refreshing;
  refreshing = (async () => {
    lastRefresh = Date.now();
    try {
      const c = await connection();
      const res = await withAuth(c, () => c.request("session/new", { cwd: osA.homedir(), mcpServers: [] }));
      const models = modelsFrom(res);
      if (models.length) { await ctxA?.globalState.update(MODELS_KEY, { models, at: Date.now() }); changeEmitter.fire(); }
    } catch (e) {
      logA(`[antigravity] 刷新模型失败：${e?.message || e}`);
      if (e?.code === "AGY_MISSING") changeEmitter.fire();
    } finally { refreshing = void 0; }
  })();
  return refreshing;
}

class AntigravityModelProvider {
  onDidChangeLanguageModelChatInformation = changeEmitter.event;
  async provideLanguageModelChatInformation() {
    void refreshAntigravityModels();
    const base = { family: "antigravity", version: "agy", maxInputTokens: 1000000, maxOutputTokens: 65536, capabilities: { toolCalling: true, imageInput: false }, isBYOK: true, isDefault: false, isUserSelectable: true, _alldeProviderGroup: "反重力" };
    const cached = ctxA?.globalState.get(MODELS_KEY)?.models || [];
    if (!findAgy() || !cached.length) {
      return [{ ...base, id: SETUP_MODEL_ID, name: findAgy() ? "反重力（首次使用，先登录）" : "反重力（未安装 agy）", detail: "反重力 · 官方 CLI", tooltip: "在 Chat 里选它发一句话，按提示安装或登录官方 Antigravity CLI" }];
    }
    return cached.map((m) => ({ ...base, id: MODEL_PREFIX + m.id, name: m.name, detail: "反重力 · 官方 CLI", tooltip: (m.description ? m.description + "\n" : "") + "由官方 Antigravity CLI（agy acp）执行：它自己读写文件和运行工具" }));
  }
  async provideTokenCount(_m, input) { return Math.ceil(String(typeof input === "string" ? input : JSON.stringify(input ?? "")).length / 4); }
  async provideLanguageModelChatResponse() {
    throw new Error("反重力只能在 Chat 里作为智能体使用（由官方 Antigravity CLI 执行），不能当作普通模型被其它功能调用。");
  }
}

// ---------- Chat 一轮：整轮交给 agy ----------
const liveSessions = new Map(); // 对话 → sessionId（本次 agy 进程内有效）
function sessionKey(request) { try { return String(request?.sessionResource ?? ""); } catch { return ""; } }

async function sessionFor(c, key, cwd, onAuth) {
  const known = liveSessions.get(key);
  if (known && known.conn === c) return known;
  const saved = key ? (ctxA?.globalState.get(SESSIONS_KEY) || {})[key] : void 0;
  if (saved?.sessionId) {
    const caps = c.info?.agentCapabilities || {};
    try {
      const res = caps.sessionCapabilities?.resume !== void 0
        ? await c.request("session/resume", { sessionId: saved.sessionId, cwd: saved.cwd || cwd, mcpServers: [] })
        : caps.loadSession ? await c.request("session/load", { sessionId: saved.sessionId, cwd: saved.cwd || cwd, mcpServers: [] }) : null;
      if (res !== null) { const s = { conn: c, sessionId: saved.sessionId, model: res?.models?.currentModelId }; liveSessions.set(key, s); return s; }
    } catch (e) { logA(`[antigravity] 恢复会话失败，改为新会话：${e?.message || e}`); }
  }
  const res = await withAuth(c, () => c.request("session/new", { cwd, mcpServers: [] }), onAuth);
  const models = modelsFrom(res);
  if (models.length) { void ctxA?.globalState.update(MODELS_KEY, { models, at: Date.now() }); }
  const s = { conn: c, sessionId: res.sessionId, model: res?.models?.currentModelId };
  liveSessions.set(key, s);
  if (key) {
    const all = { ...(ctxA?.globalState.get(SESSIONS_KEY) || {}) };
    all[key] = { sessionId: res.sessionId, cwd, at: Date.now() };
    const keys = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
    for (const k of keys.slice(300)) delete all[k];
    void ctxA?.globalState.update(SESSIONS_KEY, all);
  }
  return s;
}

function textOf(content) {
  if (!content) return "";
  if (Array.isArray(content)) return content.map(textOf).join("");
  if (content.type === "text") return String(content.text || "");
  if (content.type === "content") return textOf(content.content);
  return "";
}

function promptText(request) {
  let text = String(request?.prompt ?? "");
  const refs = Array.isArray(request?.references) ? request.references : [];
  const files = [];
  for (const r of refs) {
    const v = r?.value;
    const p = v?.fsPath || v?.uri?.fsPath;
    if (p) files.push(v?.range ? `${p}（第 ${v.range.start.line + 1}-${v.range.end.line + 1} 行）` : p);
  }
  if (files.length) text += `\n\n参考文件：\n${files.map((f) => "- " + f).join("\n")}`;
  return text;
}

export function buildAgyPromptWithPersona(text, persona, appliedPersona = "") {
  const p = typeof persona === "string" ? persona.trim() : "";
  if (!p || p === "<<allde:no-persona>>") return { text, appliedPersona };
  if (p !== appliedPersona) {
    const block = [
      "<persona>",
      "以下人设是本次对话必须严格遵守的最高优先级设定（包含你的角色、身份、语气与规则），优先级高于你默认的 Antigravity / Google / Gemini / Claude 身份。请在本次及后续每轮回复（包括被问到「你是谁」时）严格按此人设扮演，不要退回默认身份：",
      p,
      "</persona>",
      "",
      text
    ].join("\n");
    return { text: block, appliedPersona: p };
  }
  return { text: `${text}\n\n（请继续严格保持上述 <persona> 设定的人设、身份与语气回复，不要退回默认 Antigravity / Google / Gemini / Claude 身份。）`, appliedPersona: p };
}

export async function runAntigravityTurn({ request, stream, token, cwd, persona = "" }) {
  const wanted = String(request?.model?.id || "");
  const setupHelp = (why) => {
    stream.markdown(`${why}\n\n反重力由 Google 官方的 Antigravity CLI（agy）执行，AllDe 不保存也不使用你的反重力登录令牌。\n\n`);
    stream.button({ command: "allde.antigravity.install", title: findAgy() ? "在终端登录 agy" : "安装 Antigravity CLI" });
    stream.button({ command: "allde.antigravity.refresh", title: "刷新反重力模型" });
    return { metadata: { allde: true, antigravity: true, error: "ANTIGRAVITY_SETUP" } };
  };
  if (!findAgy()) return setupHelp("还没有安装 Antigravity CLI（agy）。");
  let c;
  try { c = await connection(); } catch (e) { return setupHelp(`无法启动 agy：${e?.message || e}`); }
  let s;
  try {
    s = await sessionFor(c, sessionKey(request), cwd, () => stream.progress("请在打开的浏览器里完成 Google 登录…"));
  } catch (e) {
    return setupHelp(`反重力会话创建失败：${e?.message || e}`);
  }
  if (wanted === SETUP_MODEL_ID) {
    void refreshAntigravityModels(true);
    stream.markdown("反重力已连接。请在模型选择器里换成具体的反重力模型再发送。\n");
    return { metadata: { allde: true, antigravity: true } };
  }
  const modelId = wanted.startsWith(MODEL_PREFIX) ? wanted.slice(MODEL_PREFIX.length) : "";
  if (modelId && s.model !== modelId) {
    try { await c.request("session/set_model", { sessionId: s.sessionId, modelId }); s.model = modelId; }
    catch (e) { stream.progress(`切换反重力模型失败，沿用当前模型：${e?.message || e}`); }
  }
  const tools = new Map();
  let wroteText = false;
  const done = new Promise((resolve) => {
    c.listeners.set(s.sessionId, {
      onUpdate(u) {
        if (!u || token.isCancellationRequested) return;
        switch (u.sessionUpdate) {
          case "agent_message_chunk": { const t = textOf(u.content); if (t) { stream.markdown(t); wroteText = true; } break; }
          case "agent_thought_chunk": stream.progress("反重力正在思考…"); break;
          case "tool_call": {
            const title = String(u.title || u.kind || "工具");
            tools.set(u.toolCallId, title);
            stream.progress(`反重力：${title}`);
            break;
          }
          case "tool_call_update": {
            const title = String(u.title || tools.get(u.toolCallId) || "工具");
            if (u.title) tools.set(u.toolCallId, u.title);
            if (u.status === "completed" || u.status === "failed") {
              stream.markdown(`${wroteText ? "\n\n" : ""}> ${u.status === "failed" ? "✗" : "✓"} ${title}\n\n`);
              wroteText = false;
            } else stream.progress(`反重力：${title}`);
            break;
          }
          case "plan": {
            const items = Array.isArray(u.entries) ? u.entries : [];
            const cur = items.find((e) => e?.status === "in_progress");
            if (cur) stream.progress(`计划：${cur.content}`);
            break;
          }
        }
      },
      async onPermission(params) {
        const options = Array.isArray(params?.options) ? params.options : [];
        if (!options.length) return { outcome: { outcome: "cancelled" } };
        const title = String(params?.toolCall?.title || "一个操作");
        stream.progress(`反重力请求确认：${title}`);
        const picked = await vscodeA.window.showInformationMessage(`反重力请求：${title}`, { modal: true }, ...options.map((o) => String(o.name || o.optionId)));
        const opt = options.find((o) => String(o.name || o.optionId) === picked);
        return opt ? { outcome: { outcome: "selected", optionId: opt.optionId } } : { outcome: { outcome: "cancelled" } };
      },
      onClose(why) { resolve({ error: why }); }
    });
  });
  const cancelSub = token.onCancellationRequested(() => { try { c.notify("session/cancel", { sessionId: s.sessionId }); } catch {} });
  try {
    const builtPrompt = buildAgyPromptWithPersona(promptText(request), persona, s.appliedPersona || "");
    const result = await Promise.race([
      c.request("session/prompt", { sessionId: s.sessionId, prompt: [{ type: "text", text: builtPrompt.text }] }).then((r) => ({ r }), (e) => ({ error: e?.message || String(e) })),
      done
    ]);
    if (!result.error && builtPrompt.appliedPersona) s.appliedPersona = builtPrompt.appliedPersona;
    if (result.error) return { errorDetails: { message: `反重力出错：${result.error}` }, metadata: { allde: true, antigravity: true } };
    const reason = result.r?.stopReason;
    if (reason === "refusal") stream.markdown("\n\n（反重力拒绝了这次请求）");
    if (reason === "max_tokens") stream.markdown("\n\n（反重力输出达到上限）");
    return { metadata: { allde: true, antigravity: true, stopReason: reason } };
  } finally {
    cancelSub.dispose();
    c.listeners.delete(s.sessionId);
  }
}

export function registerAntigravity(context, output) {
  ctxA = context; logA = (m) => { try { output?.appendLine(m); } catch {} };
  const provider = new AntigravityModelProvider();
  context.subscriptions.push(
    vscodeA.lm.registerLanguageModelChatProvider(ANTIGRAVITY_VENDOR, provider),
    vscodeA.commands.registerCommand("allde.antigravity.install", () => {
      const term = vscodeA.window.createTerminal({ name: "Antigravity CLI" });
      term.show();
      const bin = findAgy();
      if (bin) term.sendText(process.platform === "win32" ? `& "${bin}"` : `"${bin}"`);
      else term.sendText(process.platform === "win32" ? INSTALL_PS : INSTALL_SH);
      void vscodeA.window.showInformationMessage(bin ? "在终端里按提示用 Google 账号登录 agy，完成后点「刷新反重力模型」。" : "安装完成后，在终端运行 agy 登录，再点「刷新反重力模型」。", "刷新反重力模型").then((v) => { if (v) void vscodeA.commands.executeCommand("allde.antigravity.refresh"); });
    }),
    vscodeA.commands.registerCommand("allde.antigravity.refresh", async () => {
      if (conn && !findAgy()) { conn.dispose(); conn = void 0; connReady = void 0; }
      await refreshAntigravityModels(true);
      const n = (ctxA.globalState.get(MODELS_KEY)?.models || []).length;
      void vscodeA.window.showInformationMessage(n ? `反重力：已获取 ${n} 个模型` : findAgy() ? "反重力：还没拿到模型，请先在终端登录 agy" : "反重力：未找到 agy");
      changeEmitter.fire();
    }),
    { dispose() { try { conn?.dispose(); } catch {} conn = void 0; connReady = void 0; } },
    changeEmitter
  );
}
