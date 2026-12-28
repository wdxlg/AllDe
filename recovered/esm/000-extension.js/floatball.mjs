// floatball.mjs — AllDe「悬浮球」扩展部分（floatball-20261125）
// 主进程（006-main.js/allde-floatball.mjs）管悬浮球 / 面板窗口、全局快捷键、截图、剪贴板；
// 这里在 127.0.0.1 随机端口上提供面板与接口。只持有当前临时对话的内存映射；
// 请求、流式回复与审批来自工作台的同一个临时模型，不读写共享历史。
// 与主进程只通过 <userData>/floatball/ 下的小文件交换（config.json / endpoint.json / command.json / status.json）。
import { ocWrNormalizeChat } from "./web-remote.mjs";
import { DESKTOP_TOOL_NAMES, getActiveDesktopPrompts, resolveDesktopPrompt, setDesktopHotWatch, peekDesktopHotFrame, setDesktopVoiceHold, ocPingLocalAsr, ocEnsureLocalAsr, ocWarmLocalVoice } from "./desktop-control.mjs";

var OC_FB_IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".bmp": "image/bmp" };
var OC_FB_STATIC = { "panel.js": "text/javascript; charset=utf-8", "panel.css": "text/css; charset=utf-8", "oc-model-picker.js": "text/javascript; charset=utf-8" };
OC_FB_STATIC['ink-editor.js'] = 'text/javascript; charset=utf-8';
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
  const extRoot = context.extensionPath || context.extensionUri.fsPath;
  const fbTempResources = globalThis.__ocFloatBallTemporaryResources instanceof Set ? globalThis.__ocFloatBallTemporaryResources : (globalThis.__ocFloatBallTemporaryResources = new Set());
  const fbHotContexts = globalThis.__ocFloatBallHotContext instanceof Map ? globalThis.__ocFloatBallHotContext : (globalThis.__ocFloatBallHotContext = new Map());
  const fbDesktopActiveSessions = new Set();
  const OC_VOICE_SCREEN_INTENT_RE = /(电脑|桌面|屏幕|画面|窗口|软件|程序|应用|浏览器|网页|页面|标签页|按钮|图标|菜单|输入框|搜索框|地址栏|任务栏|加号|首页|历史|设置|弹窗|浮窗|报错|截图|看一?下|看看|看眼|瞅瞅|瞧瞧|画面里|屏幕上|点一?下|点击|双击|右击|右键|左键|打开|关闭|关掉|最小化|最大化|切换|切到|切回|滚动|往下|往上|拖动|拖拽|输入|打字|粘贴|复制|发送|选中|全选|这里|这儿|那里|那儿|这个|那个|上面|下面|左边|右边|中间|顶上|底部|右上|左上|右下|左下|第[一二三四五六七八九十\d]+个|哔哩|B站|微信|企微|钉钉|飞书|QQ|Chrome|Edge|VS\s*Code|终端|命令行|文件夹|资源管理器|模拟器|\b(?:click|open|close|switch|scroll|type|window|screen|desktop|browser|tab|button|here|this)\b)/i;
  const ocVoiceNeedsScreenImage = (text, resource) => {
    const t = String(text || "").trim();
    if (OC_VOICE_SCREEN_INTENT_RE.test(t)) {
      if (resource) fbDesktopActiveSessions.add(resource);
      return true;
    }
    return Boolean(resource && fbDesktopActiveSessions.has(resource));
  };
  let liveThemeSnap = null;
  const nonTransparentHex = (v) => {
    const s = typeof v === "string" ? v.trim() : "";
    if (!s || !/^#[0-9a-fA-F]{3,8}$/.test(s)) return "";
    if (/^(?:#[0-9a-fA-F]{6}00|#[0-9a-fA-F]{3}0)$/i.test(s)) return "";
    return s;
  };
  const readThemeJsonColors = (fp, depth = 0) => {
    if (depth > 6 || !fp) return {};
    try {
      const raw = fs.readFileSync(fp, "utf8").replace(/\/\*[\s\S]*?\*\/|(^|[^:\\])\/\/.*$/gm, "$1").replace(/,\s*([}\]])/g, "$1");
      const parsed = JSON.parse(raw) || {};
      const base = typeof parsed.include === "string" && parsed.include
        ? readThemeJsonColors(path.resolve(path.dirname(fp), parsed.include), depth + 1)
        : {};
      return { ...base, ...(parsed.colors && typeof parsed.colors === "object" ? parsed.colors : {}) };
    } catch {
      return {};
    }
  };
  const themeKind = () => {
    if (liveThemeSnap && typeof liveThemeSnap.themeKind === "number") return liveThemeSnap.themeKind;
    try { return vscode.window.activeColorTheme?.kind ?? 2; } catch { return 2; }
  };
  const activeThemeColors = () => {
    if (liveThemeSnap?.themeColors && typeof liveThemeSnap.themeColors === "object") return liveThemeSnap.themeColors;
    try {
      const cfg = vscode.workspace.getConfiguration("workbench");
      const name = String(cfg.get("colorTheme") || "Dark 2026");
      for (const ext of vscode.extensions.all) {
        const list = ext.packageJSON?.contributes?.themes;
        if (!Array.isArray(list)) continue;
        const hit = list.find((t) => t && (t.id === name || t.label === name));
        if (hit && typeof hit.path === "string") {
          const fp = path.join(ext.extensionPath, hit.path);
          const c = readThemeJsonColors(fp, 0);
          const custom = cfg.get("colorCustomizations") || {};
          const scoped = custom["[" + name + "]"] || {};
          const get = (k) => nonTransparentHex(scoped[k]) || nonTransparentHex(custom[k]) || nonTransparentHex(c[k]) || "";
          return {
            page: get("editor.background") || get("sideBar.background"),
            bg: get("sideBar.background") || get("surface.background") || get("editorWidget.background") || get("editor.background"),
            fg: get("foreground") || get("editor.foreground"),
            fgStrong: get("editor.foreground") || get("sideBarTitle.foreground") || get("foreground"),
            mu: get("descriptionForeground") || get("sideBar.foreground"),
            bd: get("widget.border") || get("surface.border") || get("panel.border") || get("sideBar.border"),
            hv: get("list.hoverBackground") || get("toolbar.hoverBackground"),
            sel: get("quickInputList.focusBackground") || get("list.activeSelectionBackground") || get("menu.selectionBackground"),
            selFg: get("quickInputList.focusForeground") || get("list.activeSelectionForeground") || get("menu.selectionForeground"),
            scrollbar: get("scrollbarSlider.background"),
            scrollbarHover: get("scrollbarSlider.hoverBackground"),
            scrollbarActive: get("scrollbarSlider.activeBackground"),
            ac: get("button.background") || get("focusBorder") || get("textLink.foreground"),
            acHv: get("button.hoverBackground"),
            acFg: get("button.foreground"),
            focus: get("focusBorder") || get("button.background") || get("textLink.foreground"),
            inp: get("agentsChatInput.background") || get("input.background"),
            inpFg: get("input.foreground") || get("foreground"),
            inpBd: get("agentsChatInput.border") || get("input.border") || get("widget.border"),
            menu: get("quickInput.background") || get("menu.background") || get("editorWidget.background"),
            menuFg: get("menu.foreground") || get("quickInput.foreground") || get("foreground"),
            code: get("textCodeBlock.background"),
            link: get("textLink.foreground"),
            req: get("chat.requestBubbleBackground"),
            err: get("errorForeground"),
            warn: get("editorWarning.foreground") || get("notificationsWarningIcon.foreground"),
            ok: get("testing.iconPassed") || get("gitDecoration.addedResourceForeground") || get("charts.green")
          };
        }
      }
    } catch {}
    return null;
  };
  const FB_DRAFT_KEY = "allde.floatBall.draft.v1";
  const readFbDraftRaw = () => {
    try {
      const v = context.globalState?.get?.(FB_DRAFT_KEY);
      return v && typeof v === "object" && !Array.isArray(v) ? v : null;
    } catch { return null; }
  };
  const writeFbDraft = async (patch) => {
    const cur = readFbDraftRaw() || {};
    const next = { ...cur, ...patch };
    try { await context.globalState?.update?.(FB_DRAFT_KEY, next); } catch {}
    return next;
  };
  const normalizeFbSubagents = (raw, patch) => {
    const base = raw && typeof raw === "object" ? raw : {};
    const next = { ...base, ...(patch && typeof patch === "object" ? patch : {}) };
    if (!patch?.modelMode && patch && Object.hasOwn(patch, "model")) next.modelMode = next.model ? "fixed" : "follow";
    const modes = new Set(["follow", "custom_only", "custom_and_follow", "auto", "fixed"]);
    const model = next.model && typeof next.model === "object" && next.model.vendor && next.model.id
      ? { vendor: String(next.model.vendor), id: String(next.model.id), name: String(next.model.name || next.model.id) }
      : null;
    const mode = modes.has(next.modelMode) ? next.modelMode : (model ? "fixed" : "follow");
    return {
      enabled: next.enabled !== false,
      maxDepth: Math.max(1, Math.trunc(Number(next.maxDepth) || 1)),
      maxActive: Math.max(0, Math.trunc(Number(next.maxActive) || 0)),
      modelMode: mode === "fixed" && !model ? "follow" : mode,
      model: mode === "fixed" ? model : null,
      modelConfig: mode === "fixed" && model && next.modelConfig && typeof next.modelConfig === "object" && !Array.isArray(next.modelConfig) ? { ...next.modelConfig } : {},
      modelConfigSummary: mode === "fixed" && model ? String(next.modelConfigSummary || "") : "",
      toolRoutes: next.toolRoutes && typeof next.toolRoutes === "object" && !Array.isArray(next.toolRoutes) ? { ...next.toolRoutes } : {},
      profileEnabled: next.profileEnabled && typeof next.profileEnabled === "object" && !Array.isArray(next.profileEnabled) ? { ...next.profileEnabled } : {}
    };
  };
  const ensureFbDraftSeeded = async () => {
    let cur = readFbDraftRaw();
    let dirty = false;
    if (!cur) { cur = {}; dirty = true; }
    if (!cur.perm || typeof cur.perm !== "object") {
      try {
        const chatCfg = vscode.workspace.getConfiguration("allde.chat");
        const sb = !!vscode.workspace.getConfiguration("chat.agent.sandbox").get(process.platform === "win32" ? "enabledWindows" : "enabled", false);
        cur.perm = {
          mode: String(chatCfg.get("permissionMode", "ask") || "ask"),
          categories: chatCfg.get("categoryPermissions", {}) || {},
          tools: chatCfg.get("toolPermissions", {}) || {},
          mcp: chatCfg.get("mcpPermissions", {}) || {},
          sandbox: sb,
          fileScope: String(chatCfg.get("fileScope", "workspace") || "workspace"),
          contextEditing: chatCfg.get("contextEditing", false) === true
        };
      } catch {
        cur.perm = { mode: "ask", categories: {}, tools: {}, mcp: {}, sandbox: false, fileScope: "workspace", contextEditing: false };
      }
      dirty = true;
    }
    if (typeof cur.persona !== "string") {
      try {
        const ps = await exec("allde.persona.state");
        const pid = String(ps?.chat?.id || "");
        cur.persona = pid === "__none__" ? "" : pid;
      } catch { cur.persona = ""; }
      dirty = true;
    }
    if (!cur.subagents || typeof cur.subagents !== "object") {
      try {
        const defSub = await exec("allde.chat.sessionSubagentOptions", { defaultOnly: true });
        cur.subagents = normalizeFbSubagents(defSub);
      } catch { cur.subagents = normalizeFbSubagents({}); }
      dirty = true;
    }
    if (!Object.hasOwn(cur, "workspace")) {
      const defWs = settings().defaultWorkspace;
      cur.workspace = defWs ? { kind: "folder", path: defWs, name: path.basename(defWs) || defWs } : null;
      dirty = true;
    }
    if (!cur.modelConfigs || typeof cur.modelConfigs !== "object" || Array.isArray(cur.modelConfigs)) {
      cur.modelConfigs = {};
      dirty = true;
    }
    if (dirty) await writeFbDraft(cur);
    return cur;
  };
  const extractSectionsMap = (sections) => {
    const out = {};
    for (const s of Array.isArray(sections) ? sections : []) {
      if (s?.group === "ocToggle") {
        for (const t of s.toggles || []) if (t?.key) out[t.key] = t.value;
      } else if (s?.key && s.value !== void 0 && s.value !== null) {
        out[s.key] = s.value;
      }
    }
    return out;
  };
  const fbReadExtraState = async (resource) => {
    const draft = !resource ? await ensureFbDraftSeeded() : null;
    let workspace = null;
    try {
      workspace = resource
        ? await exec("allde.chat.webWorkspace", { action: "list", sessionResource: resource })
        : await exec("allde.chat.webWorkspace", { action: "list", virtualEntry: draft?.workspace ?? null });
    } catch {}
    let permission = draft?.perm?.mode || "ask";
    let sandbox = !!draft?.perm?.sandbox;
    let permMenu = null;
    try {
      permMenu = resource
        ? await exec("allde.chat.webMenu", { which: "permission", sessionResource: resource })
        : await exec("allde.chat.webMenu", { which: "permission", virtualPerm: draft?.perm || {} });
      if (typeof permMenu?.mode === "string") permission = permMenu.mode;
      if (typeof permMenu?.sandbox === "boolean") sandbox = permMenu.sandbox;
    } catch {}
    let personaState = null;
    try { personaState = await exec("allde.persona.state"); } catch {}
    let persona = draft ? String(draft.persona || "") : String(personaState?.chat?.id || "");
    if (persona === "__none__") persona = "";
    if (resource) {
      try {
        const cfg = await exec("allde.chat.sessionConfig", { op: "get", sessionResource: resource });
        if (cfg?.perm) {
          permission = String(cfg.perm.mode || permission);
          if (typeof cfg.perm.sandbox === "boolean") sandbox = cfg.perm.sandbox;
        }
        if (typeof cfg?.persona === "string") persona = cfg.persona === "__none__" ? "" : cfg.persona;
      } catch {}
    }
    let subagents = null, subagentProfiles = [];
    try {
      subagents = resource
        ? await exec("allde.chat.sessionSubagentOptions", { sessionResource: resource })
        : draft?.subagents;
    } catch {}
    try {
      const pList = await exec("allde.subagentProfiles.list");
      if (Array.isArray(pList)) subagentProfiles = pList;
    } catch {}
    return {
      themeKind: themeKind(),
      themeColors: activeThemeColors(),
      permission,
      sandbox,
      permMenu: Array.isArray(permMenu?.items) ? permMenu.items : null,
      persona,
      personaLibrary: Array.isArray(personaState?.library) ? personaState.library.map((x) => ({ id: String(x.id || ""), name: String(x.name || x.id || "") })) : [],
      subagents: subagents ? {
        enabled: subagents.enabled !== false,
        maxDepth: Number(subagents.maxDepth) || 1,
        maxActive: Number(subagents.maxActive) || 0,
        modelMode: String(subagents.modelMode || "follow"),
        model: subagents.model || null,
        modelConfig: subagents.modelConfig || {},
        modelConfigSummary: String(subagents.modelConfigSummary || ""),
        toolRoutes: subagents.toolRoutes || {},
        profileEnabled: subagents.profileEnabled || {}
      } : null,
      subagentProfiles,
      controlPrompts: globalThis.__ocAllDeSelfControl?.getActiveControlPrompts?.() || [],
      workspace,
      desktopPrompts: getActiveDesktopPrompts()
    };
  };
  const fbApplyExtraSetting = async (resource, body) => {
    const what = String(body?.what || "");
    if (what === "permMenu") {
      const id = String(body.id || "").slice(0, 200);
      if (resource) {
        const r = await exec("allde.chat.webMenu", { which: "permission", sessionResource: resource, ...(id ? { action: "run", id } : {}) });
        return { ok: true, mode: r?.mode || "ask", sandbox: !!r?.sandbox, items: Array.isArray(r?.items) ? r.items : [] };
      }
      const draft = await ensureFbDraftSeeded();
      const r = await exec("allde.chat.webMenu", { which: "permission", virtualPerm: draft.perm, ...(id ? { action: "run", id } : {}) });
      if (r?.perm) await writeFbDraft({ perm: r.perm });
      return { ok: true, mode: r?.mode || "ask", sandbox: !!r?.sandbox, items: Array.isArray(r?.items) ? r.items : [] };
    }
    if (what === "persona") {
      const pid = String(body.value || "").slice(0, 120);
      if (resource) {
        await exec("allde.chat.sessionConfig", { op: "set", sessionResource: resource, patch: { persona: pid } });
      } else {
        await ensureFbDraftSeeded();
        await writeFbDraft({ persona: pid });
      }
      return { ok: true, persona: pid };
    }
    if (what === "subagents") {
      const patch = body.patch && typeof body.patch === "object" ? body.patch : {};
      if (resource) {
        const r = await exec("allde.chat.sessionSubagentOptions", { op: "set", sessionResource: resource, patch });
        return { ok: true, subagents: r || null };
      }
      const draft = await ensureFbDraftSeeded();
      const nextSub = normalizeFbSubagents(draft.subagents, patch);
      await writeFbDraft({ subagents: nextSub });
      return { ok: true, subagents: nextSub };
    }
    if (what === "subagentModelConfig") {
      const modelId = typeof body.model === "string" ? body.model.slice(0, 300) : "";
      if (!modelId) return { sections: [] };
      const virtualConfig = body.config && typeof body.config === "object" && !Array.isArray(body.config) ? body.config : {};
      const r = await exec("allde.chat.floatBall", { action: "modelConfig", sessionResource: "", model: modelId, virtualConfig, ...(body.set ? { set: body.set } : {}) });
      return r || { sections: [] };
    }
    if (what === "openManagePersonas") {
      await exec("allde.persona.manage", typeof body.value === "string" ? body.value : "");
      try { await exec("allde.chat.focusWindow"); } catch {}
      return { ok: true };
    }
    if (what === "openManageSubagents") {
      await exec("allde.manageSubagents");
      try { await exec("allde.chat.focusWindow"); } catch {}
      return { ok: true };
    }
    if (what === "workspace") {
      const e = body.value && typeof body.value === "object" ? body.value : {};
      const entry = { kind: e.kind === "home" ? "home" : "folder", path: String(e.path || ""), name: String(e.name || "") };
      if (resource) {
        const r = await exec("allde.chat.webWorkspace", { action: "set", sessionResource: resource, entry });
        return { ok: true, workspace: r || null };
      }
      await ensureFbDraftSeeded();
      const r = await exec("allde.chat.webWorkspace", { action: "set", virtualEntry: entry, entry });
      await writeFbDraft({ workspace: r?.current || entry });
      return { ok: true, workspace: r || null };
    }
    return null;
  };
  const fbTranscribeBuffer = async (audio, ctypeRaw, langRaw, extraOpts = {}) => {
    if (!audio || !audio.length) throw new OcFbHttpError(400, "没有收到录音。");
    const env = process.env;
    const base = String(env.ALLDE_SEE_NOW_ASR_BASE_URL || "http://127.0.0.1:8765/v1").replace(/\/+$/, "");
    await ocEnsureLocalAsr({ baseUrl: base, extensionPath: extRoot }).catch((e) => { throw new OcFbHttpError(502, e instanceof Error ? e.message : String(e)); });
    const ctype = String(ctypeRaw || "audio/webm").split(";")[0].trim().toLowerCase();
    const ext = ctype.includes("ogg") ? "ogg" : ctype.includes("mp4") || ctype.includes("aac") ? "m4a" : ctype.includes("wav") ? "wav" : "webm";
    const boundary = "----ocfbasr" + crypto.randomBytes(12).toString("hex");
    const field = (name, value) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`, "utf8");
    const form = Buffer.concat([
      field("model", env.ALLDE_SEE_NOW_ASR_MODEL || "sensevoice-small"),
      field("language", /^(zh|auto|en|ja|ko)$/.test(String(langRaw || "")) ? String(langRaw) : (env.ALLDE_SEE_NOW_ASR_LANGUAGE || "zh")),
      ...(extraOpts.skipVad ? [field("skip_vad", "1")] : []),
      ...(extraOpts.prewarmTts === false ? [field("prewarm_tts", "0")] : []),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="speech.${ext}"\r\nContent-Type: ${ctype}\r\n\r\n`, "utf8"),
      audio,
      Buffer.from(`\r\n--${boundary}--\r\n`, "utf8")
    ]);
    const target = new URL(base + "/audio/transcriptions");
    const postOnce = () => new Promise((resolve, reject) => {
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
      r.on("error", (e) => { const err = new OcFbHttpError(502, "连不上语音识别服务 " + base + "：" + (e && e.message || e)); err.code = e && e.code; reject(err); });
      r.end(form);
    });
    let text;
    try { text = await postOnce(); } catch (err) {
      if (err && err.code === "ECONNREFUSED") {
        await ocEnsureLocalAsr({ baseUrl: base, extensionPath: extRoot }).catch((e) => { throw new OcFbHttpError(502, e instanceof Error ? e.message : String(e)); });
        text = await postOnce();
      } else throw err;
    }
    return String(text || "").trim();
  };
  const fbSynthesizeBuffer = async (textRaw, voiceRaw, rateRaw) => {
    const text = String(textRaw || "").trim().slice(0, 1200);
    if (!text) throw new OcFbHttpError(400, "播报文本为空。");
    const base = String(process.env.ALLDE_SEE_NOW_ASR_BASE_URL || "http://127.0.0.1:8765/v1").replace(/\/+$/, "");
    await ocEnsureLocalAsr({ baseUrl: base, extensionPath: extRoot }).catch((e) => { throw new OcFbHttpError(502, e instanceof Error ? e.message : String(e)); });
    const payload = Buffer.from(JSON.stringify({
      input: text,
      voice: typeof voiceRaw === "string" ? voiceRaw.slice(0, 80) : "",
      rate: typeof rateRaw === "string" ? rateRaw.slice(0, 16) : ""
    }), "utf8");
    const target = new URL(base + "/audio/speech");
    return new Promise((resolve, reject) => {
      const mod = target.protocol === "https:" ? require("node:https") : http;
      const rq = mod.request(target, {
        method: "POST",
        timeout: 25000,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-length": String(payload.length),
          ...(process.env.ALLDE_SEE_NOW_ASR_KEY ? { authorization: `Bearer ${process.env.ALLDE_SEE_NOW_ASR_KEY}` } : {})
        }
      }, (up) => {
        const chunks = [];
        up.on("data", (c) => chunks.push(c));
        up.on("end", () => {
          const buf = Buffer.concat(chunks);
          if ((up.statusCode || 500) >= 400) return reject(new OcFbHttpError(502, "语音合成不可用（" + up.statusCode + "）：" + buf.toString("utf8").slice(0, 160)));
          resolve({ buffer: buf, mimeType: String(up.headers["content-type"] || "audio/mpeg") });
        });
        up.on("error", reject);
      });
      rq.on("timeout", () => rq.destroy(new Error("语音合成超时")));
      rq.on("error", (e) => reject(new OcFbHttpError(502, "语音合成连接失败：" + (e && e.message || e))));
      rq.end(payload);
    });
  };
  const fbPrepareHotFrame = async (resource, voiceTurn, wantImage, text = "") => {
    const needScreen = wantImage && (!voiceTurn || ocVoiceNeedsScreenImage(text, resource));
    if (!needScreen) {
      const prompt = voiceTurn
        ? "【实时语音对话】用自然口语开门见山回答（1～3 句，适合直接朗读，勿用 Markdown 标题/表格/代码块/列表符号）；需看屏或操控电脑时直接调用 desktop_see / desktop_act。"
        : "";
      if (resource) {
        if (prompt) fbHotContexts.set(resource, prompt);
        else fbHotContexts.delete(resource);
      }
      return { prompt, image: null };
    }
    const hf = await peekDesktopHotFrame({ maxAgeMs: 4500 }).catch(() => null);
    let prompt = "", image = null;
    if (hf?.ok && typeof hf.image_base64 === "string" && hf.image_base64) {
      const cur = Array.isArray(hf.cursor) && hf.cursor.length >= 2 ? `${hf.cursor[0]},${hf.cursor[1]}` : "";
      const hov = typeof hf.hovered === "string" && hf.hovered ? hf.hovered : "";
      const fgTitle = hf.foreground && typeof hf.foreground.title === "string" ? hf.foreground.title : "";
      const fgId = hf.foreground && hf.foreground.id != null ? `hwnd:${hf.foreground.id}` : "";
      const ox = Array.isArray(hf.origin) ? Number(hf.origin[0]) || 0 : 0;
      const oy = Array.isArray(hf.origin) ? Number(hf.origin[1]) || 0 : 0;
      const rw = Array.isArray(hf.raw_size) && hf.raw_size[0] > 0 ? Number(hf.raw_size[0]) : 0;
      const rh = Array.isArray(hf.raw_size) && hf.raw_size[1] > 0 ? Number(hf.raw_size[1]) : 0;
      const iw = Array.isArray(hf.image_size) && hf.image_size[0] > 0 ? Number(hf.image_size[0]) : rw;
      const ih = Array.isArray(hf.image_size) && hf.image_size[1] > 0 ? Number(hf.image_size[1]) : rh;
      const coordHint = rw > 0 && iw > 0
        ? `附图=${iw}x${ih}，物理原点=(${ox},${oy})、物理像素=${rw}x${rh}（物理X = ${ox} + round(图X * ${(rw / iw).toFixed(4)})，物理Y = ${oy} + round(图Y * ${(rh / ih).toFixed(4)})）`
        : "";
      if (wantImage) {
        image = { name: `实时画面${cur ? ` (${cur})` : ""}.jpg`, mime: hf.mime_type || "image/jpeg", data: hf.image_base64 };
      }
      prompt = `【Skydive 实时画面直达定位】已附桌面截图${coordHint ? `（${coordHint}）` : ""}${cur ? `；光标=(${cur})` : ""}${hov ? `，指向=${hov}` : ""}${fgTitle ? `；前台=${fgId ? fgId + " " : ""}"${fgTitle.slice(0, 80)}"` : ""}。目标清晰可见时直接换算物理坐标调 desktop_act 执行（免重复 desktop_see，除非被遮挡/看不清）；涉付款/删除/外发不可逆消息或多目标歧义时调 desktop_prompt 确认。${voiceTurn ? "实时语音模式：请用 1～2 句自然口语回复，适合直接朗读。" : ""}`;
    } else if (voiceTurn) {
      prompt = "【实时语音对话】请用 1～2 句自然口语直接回答，适合朗读；需看屏或操控电脑时直接调用 desktop_see / desktop_act。";
    }
    if (resource) {
      if (prompt) fbHotContexts.set(resource, prompt);
      else fbHotContexts.delete(resource);
    }
    return { prompt, image };
  };
  const viewerBridgeCmd = vscode.commands.registerCommand("allde.floatball.viewerBridge", async (rawArgs) => {
    const a = rawArgs && typeof rawArgs === "object" ? rawArgs : {};
    const op = String(a.op || "");
    const resource = typeof a.sessionResource === "string" ? a.sessionResource : "";
    if (op === "trackSession") {
      if (!resource) return { ok: false };
      if (a.active !== false) {
        fbTempResources.add(resource);
        try { await exec("allde.chat.sessionConfig", { op: "get", sessionResource: resource }); } catch {}
        try { await exec("allde.chat.sessionSubagentOptions", { sessionResource: resource }); } catch {}
        try { await exec("allde.chat.sessionWorkspace", resource); } catch {}
      } else {
        fbTempResources.delete(resource);
        fbHotContexts.delete(resource);
        fbDesktopActiveSessions.delete(resource);
      }
      return { ok: true };
    }
    if (op === "extraState") return fbReadExtraState(resource);
    if (op === "setting") {
      const r = await fbApplyExtraSetting(resource, a.body || {});
      if (!r) throw new Error("不支持的设置。");
      return r;
    }
    if (op === "prompts") return { prompts: getActiveDesktopPrompts(), controlPrompts: globalThis.__ocAllDeSelfControl?.getActiveControlPrompts?.() || [] };
    if (op === "promptResolve") {
      const b = a.body && typeof a.body === "object" ? a.body : a;
      const r = await resolveDesktopPrompt({
        promptId: typeof b.promptId === "string" ? b.promptId : (typeof b.id === "string" ? b.id : ""),
        optionId: typeof b.optionId === "string" ? b.optionId : (typeof b.option === "string" ? b.option : ""),
        customText: typeof b.customText === "string" ? b.customText : (typeof b.text === "string" ? b.text : ""),
        cancelled: b.cancelled === true,
        source: typeof b.source === "string" ? b.source : "viewer"
      });
      return { ok: r.ok === true, text: r.text || "" };
    }
    if (op === "controlApprove") {
      const b = a.body && typeof a.body === "object" ? a.body : a;
      const promptId = typeof b.promptId === "string" ? b.promptId : (typeof b.id === "string" ? b.id : "");
      if (!promptId) throw new Error("缺少配置修改审批编号。");
      const r = globalThis.__ocAllDeSelfControl?.resolveControlPrompt?.({ promptId, approved: b.approved === true || b.allow === true, source: "viewer" });
      return { ok: r?.ok === true };
    }
    if (op === "voiceMode") {
      const enabled = a.enabled === true;
      const [r, asr] = await Promise.all([
        setDesktopHotWatch({ enabled, intervalMs: 360, maxWidth: 896, quality: 58 }),
        enabled ? ocWarmLocalVoice({ extensionPath: extRoot, background: true }).catch((e) => ({ state: "error", error: String(e?.message || e) })) : Promise.resolve(null)
      ]);
      if (!enabled) await setDesktopVoiceHold(false).catch(() => {});
      return { ok: r?.ok !== false, enabled, asr };
    }
    if (op === "voiceWarm") {
      void ocWarmLocalVoice({ extensionPath: extRoot, background: true });
      return { ok: true };
    }
    if (op === "voiceHold") {
      const hold = a.hold !== false;
      await setDesktopVoiceHold(hold, Number(a.maxMs) || 8000);
      return { ok: true, hold };
    }
    if (op === "asrStatus") {
      const st = await ocPingLocalAsr();
      return { ok: true, ...st };
    }
    if (op === "asr") {
      const buf = Buffer.from(String(a.audioBase64 || ""), "base64");
      const text = await fbTranscribeBuffer(buf, a.mimeType, a.lang, { skipVad: a.skipVad === true, prewarmTts: a.prewarmTts !== false });
      return { text };
    }
    if (op === "tts") {
      const { buffer, mimeType } = await fbSynthesizeBuffer(a.text, a.voice, a.rate);
      return { audioBase64: buffer.toString("base64"), mimeType };
    }
    if (op === "dictation") {
      const r = await exec("allde.chat.floatBall", { action: "dictation", set: a.set });
      return r || { mic: "", micLabel: "", source: "mic", language: "zh" };
    }
    if (op === "subagents") {
      const list = await exec("allde.subagents.list");
      return { agents: Array.isArray(list) ? list : [] };
    }
    if (op === "subagentOpen") {
      const id = typeof a.id === "string" ? a.id.slice(0, 200) : "";
      if (!id) throw new Error("缺少子代理标识。");
      await exec("allde.subagents.open", id);
      return { ok: true };
    }
    if (op === "openSession") {
      const r = await exec("allde.aiBus.openSession", a.target);
      return { ok: true, result: r || null };
    }
    if (op === "manageProviders") {
      await exec("allde.chat.floatBall", { action: "manageProviders" });
      return { ok: true };
    }
    if (op === "prepareHotFrame") {
      return fbPrepareHotFrame(resource, a.voiceTurn === true, a.wantImage === true, typeof a.text === "string" ? a.text : "");
    }
    throw new Error("未知的悬浮球桥接操作。");
  });
  const applyLiveThemeSnap = (snap) => {
    if (!snap || typeof snap !== "object" || !snap.themeColors || typeof snap.themeColors !== "object") return false;
    const prevJson = JSON.stringify(liveThemeSnap);
    liveThemeSnap = { themeKind: Number(snap.themeKind) || 2, themeColors: snap.themeColors };
    return JSON.stringify(liveThemeSnap) !== prevJson;
  };
  let writeConfig = () => {};
  const pushThemeCmd = vscode.commands.registerCommand("allde.floatball.pushTheme", (snap) => {
    if (applyLiveThemeSnap(snap)) {
      stateCache = { at: 0, p: null };
      writeConfig();
    }
    return { ok: true };
  });
  const userData = ocFbUserDataDir(context, path);
  if (!userData) { log("没有找到用户数据目录，悬浮球桌面窗口不可用（网页版悬浮球桥接已启用）"); return vscode.Disposable.from(viewerBridgeCmd, pushThemeCmd); }
  const dir = path.join(userData, "floatball");
  const F = { config: path.join(dir, "config.json"), endpoint: path.join(dir, "endpoint.json"), command: path.join(dir, "command.json"), status: path.join(dir, "status.json"), shots: path.join(dir, "shots") };
  try { fs.mkdirSync(F.shots, { recursive: true }); } catch {}
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
  const writeJson = (f, v) => { try { const t = f + ".tmp" + process.pid; fs.writeFileSync(t, JSON.stringify(v, null, 2)); fs.renameSync(t, f); } catch (e) { log("写入失败 " + f + "：" + (e instanceof Error ? e.message : String(e))); } };
  const token = crypto.randomBytes(24).toString("hex");
  const media = path.join(extRoot, "media", "floatball");
  const appRoot = (() => { try { return vscode.env.appRoot || ""; } catch { return ""; } })();
  const disposables = [viewerBridgeCmd, pushThemeCmd];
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
  writeConfig = () => {
    const s = settings();
    writeJson(F.config, { enabled: s.enabled, showOnStartup: s.showOnStartup, hotkey: s.hotkey, opacity: s.opacity, panelOpacity: s.panelOpacity, ballSize: s.ballSize, panelWidth: s.panelWidth, panelHeight: s.panelHeight, themeKind: themeKind(), themeColors: activeThemeColors() });
  };
  const syncLiveThemeFromWorkbench = async () => {
    try {
      const snap = await exec("allde.chat.floatBall", { action: "theme" });
      if (applyLiveThemeSnap(snap)) {
        stateCache = { at: 0, p: null };
        writeConfig();
        return;
      }
    } catch {}
    writeConfig();
  };
  const checkHotkey = () => {
    const s = settings(), st = readJson(F.status);
    if (!s.enabled || !s.hotkey.trim() || !st || st.hotkeyOk !== false) return;
    void vscode.window.showWarningMessage(`悬浮球快捷键「${s.hotkey}」注册失败（可能被其他程序占用或格式不对），请换一个。`, "打开悬浮球设置").then((a) => { if (a) void exec("workbench.action.openSettings", "allde.floatBall"); });
  };
  writeConfig();
  void syncLiveThemeFromWorkbench();
  setTimeout(() => void syncLiveThemeFromWorkbench(), 900);
  setTimeout(() => void syncLiveThemeFromWorkbench(), 2800);
  // 若本机语音模型已就绪，启动后静默预热本地语音进程与 Edge TTS 热连接池，消除首次语音冷启动
  setTimeout(() => void ocWarmLocalVoice({ extensionPath: extRoot, onlyIfModelsPresent: true, background: true }), 1800);
  disposables.push(vscode.workspace.onDidChangeConfiguration((e) => {
    const themeRelated = e.affectsConfiguration("workbench.colorTheme") || e.affectsConfiguration("workbench.colorCustomizations") || e.affectsConfiguration("workbench.preferredLightColorTheme") || e.affectsConfiguration("workbench.preferredDarkColorTheme") || e.affectsConfiguration("window.autoDetectColorScheme");
    const fbRelated = e.affectsConfiguration("allde.floatBall");
    if (!fbRelated && !themeRelated) return;
    if (themeRelated) {
      void syncLiveThemeFromWorkbench();
      setTimeout(() => void syncLiveThemeFromWorkbench(), 120);
    } else {
      writeConfig();
    }
    stateCache = { at: 0, p: null };
    if (fbRelated && !settings().enabled) void serial(() => releaseTemporary()).catch(() => {});
    if (e.affectsConfiguration("allde.floatBall.hotkey") || e.affectsConfiguration("allde.floatBall.enabled")) setTimeout(checkHotkey, 2000);
  }));
  try {
    disposables.push(vscode.window.onDidChangeActiveColorTheme(() => {
      void syncLiveThemeFromWorkbench();
      setTimeout(() => void syncLiveThemeFromWorkbench(), 120);
    }));
  } catch {}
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
  // 只接受本面板创建的当前对话，不能用旧的共享 key 访问、续聊或停止普通 Chat。
  let temporary;
  let queue = Promise.resolve();
  const serial = (fn) => { const run = queue.then(fn, fn); queue = run.catch(() => void 0); return run; };
  let stateCache = { at: 0, p: null };
  function fbResource(key) {
    if (!temporary || temporary.key !== key) throw new OcFbHttpError(404, "临时对话已结束。");
    return temporary.sessionResource;
  }
  async function releaseTemporary() {
    if (!temporary) return;
    const { sessionResource } = temporary;
    temporary = undefined;
    stateCache = { at: 0, p: null };
    fbTempResources.delete(sessionResource);
    fbHotContexts.delete(sessionResource);
    fbDesktopActiveSessions.delete(sessionResource);
    await exec("allde.chat.floatBall", { action: "releaseTemporary", sessionResource });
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
  const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob: data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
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
      const resource = key && temporary?.key === key ? temporary.sessionResource : "";
      const sessionEnded = !!(key && (!temporary || temporary.key !== key));
      const st = await fbState(url.searchParams.get("model") || "", resource);
      if (st?.themeColors && applyLiveThemeSnap({ themeKind: st.themeKind, themeColors: st.themeColors })) writeConfig();
      const extra = await fbReadExtraState(resource);
      const { workspace, permission, sandbox, permMenu, persona, personaLibrary, subagents, subagentProfiles } = extra;
      let models = Array.isArray(st?.models) ? st.models : null;
      if (!models) {
        // model-picker-unify-20261218：工作台状态没带模型时也只用 Chat 模型列表的同一份条目（allde.chat.listModels），不再自己从 vscode.lm 拼
        try { const list = await exec("allde.chat.listModels"); models = Array.isArray(list) ? list : []; } catch { models = []; }
      }
      return sendJson(res, 200, {
        settings: { show: s.show, quickPrompts: s.quickPrompts, defaultWorkspace: s.defaultWorkspace, hotkey: s.hotkey },
        themeKind: themeKind(), themeColors: activeThemeColors(),
        models, model: String(st?.model || ""), modes: Array.isArray(st?.modes) ? st.modes : [], mode: String(st?.mode || ""), effort: st?.effort || null,
        permission, sandbox, permMenu,
        persona, personaLibrary,
        subagents,
        subagentProfiles,
        activeKey: temporary?.key || "",
        controlPrompts: globalThis.__ocAllDeSelfControl?.getActiveControlPrompts?.() || [],
        workspace, desktopPrompts: getActiveDesktopPrompts(), sessionEnded, workbenchError: st?.error || ""
      });
    }
    if (p === "/fb/api/chat" && method === "GET") {
      const key = url.searchParams.get("key") || "";
      const resource = fbResource(key);
      const live = await exec("allde.chat.floatBall", { action: "readTemporary", sessionResource: resource });
      if (!live?.ok || temporary?.key !== key) throw new OcFbHttpError(404, "临时对话已结束。");
      const { requests: reqs, busy: running, approvals } = live;
      const view = ocWrNormalizeChat({ key, title: "临时对话", data: { requests: reqs }, active: running });
      const attachmentsOf = (r) => (Array.isArray(r?.variableData?.variables) ? r.variableData.variables : []).filter((v) => v && (v.kind === "image" || v.kind === "file" || v.kind === "directory")).slice(0, 12).map((v) => ({ kind: v.kind === "image" ? "image" : "file", name: String(v.name || "").slice(0, 120) }));
      const byId = new Map(reqs.map((r) => [r.requestId, r]));
      for (const turn of view.turns) {
        const attachments = attachmentsOf(byId.get(turn.id));
        if (attachments.length) turn.attachments = attachments;
      }
      const desktopPrompts = getActiveDesktopPrompts();
      const controlPrompts = globalThis.__ocAllDeSelfControl?.getActiveControlPrompts?.() || [];
      const last = view.turns.at(-1);
      if (last && (approvals.length || desktopPrompts.length || controlPrompts.length)) last.state = "input";
      else if (last && running && last.state === "complete") last.state = "pending";
      return sendJson(res, 200, { chat: { ...view, running, own: true }, sessionResource: resource, approvals, desktopPrompts, controlPrompts });
    }
    if (p === "/fb/api/prompts" && method === "GET") {
      return sendJson(res, 200, { prompts: getActiveDesktopPrompts(), controlPrompts: globalThis.__ocAllDeSelfControl?.getActiveControlPrompts?.() || [] });
    }
    if (p === "/fb/api/hot-frame" && method === "GET") {
      const hf = await peekDesktopHotFrame({ maxAgeMs: 5000 });
      if (!hf?.ok) return sendJson(res, 200, { ok: false });
      const { image_base64: _img, ...meta } = hf;
      return sendJson(res, 200, meta);
    }
    // fb-ctx-20261126：「添加上下文」下拉的数据（与聊天输入栏 "+" 下拉同源：当前文件 / 选区 / 已打开 / 工作区文件夹 / 问题 / 终端；搜索时加文件、文件夹、符号）
    // model-picker-unify-20261218：悬浮球的模型列表与 Chat 同一份实现（oc-model-picker.js），「子代理」页签的数据与 Chat 列表同源（allde.subagents.list）
    if (p === "/fb/api/subagents" && method === "GET") {
      const list = await exec("allde.subagents.list");
      return sendJson(res, 200, { agents: Array.isArray(list) ? list : [] });
    }
    if (p === "/fb/api/subagent-open" && method === "POST") {
      const b = await readBody(req, 64 * 1024);
      const id = typeof b?.id === "string" ? b.id.slice(0, 200) : "";
      if (!id) throw new OcFbHttpError(400, "缺少子代理标识。");
      await exec("allde.subagents.open", id);
      try { await exec("allde.chat.focusWindow"); } catch {}
      return sendJson(res, 200, { ok: true });
    }
    if (p === "/fb/api/open-session" && method === "POST") {
      const b = await readBody(req, 64 * 1024);
      const target = b?.target;
      if (!target) throw new OcFbHttpError(400, "缺少目标会话标识。");
      const r = await exec("allde.aiBus.openSession", target);
      const tid = typeof target === "string" ? target : String(target?.sessionId || target?.target || "");
      if (!tid.startsWith("floatball")) {
        try { await exec("allde.chat.focusWindow"); } catch {}
      }
      return sendJson(res, 200, { ok: true, result: r || null });
    }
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
    if (p === "/fb/api/asr-status" && method === "GET") {
      const st = await ocPingLocalAsr();
      return sendJson(res, 200, { ok: true, ...st });
    }
    // fix37：思考强度 / 额外配置下拉的数据（与聊天输入栏的模型配置下拉同源，档位来自模型自己声明的配置）
    if (p === "/fb/api/model-config" && method === "GET") {
      const key = url.searchParams.get("key") || "";
      const resource = key && temporary?.key === key ? temporary.sessionResource : "";
      const modelId = String(url.searchParams.get("model") || "").slice(0, 400);
      if (resource) {
        const r = await exec("allde.chat.floatBall", { action: "modelConfig", sessionResource: resource, model: modelId });
        return sendJson(res, 200, r || { sections: [] });
      }
      const draft = await ensureFbDraftSeeded();
      const virtualConfig = (draft.modelConfigs && modelId && draft.modelConfigs[modelId]) || {};
      const r = await exec("allde.chat.floatBall", { action: "modelConfig", sessionResource: "", model: modelId, virtualConfig });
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
      await ocEnsureLocalAsr({ baseUrl: base, extensionPath: extRoot }).catch((e) => { throw new OcFbHttpError(502, e instanceof Error ? e.message : String(e)); });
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
      if (!hasLoop) {
        await ocEnsureLocalAsr({ baseUrl: base, extensionPath: extRoot }).catch((e) => { throw new OcFbHttpError(502, e instanceof Error ? e.message : String(e)); });
      }
      const ctype = String(req.headers["content-type"] || "audio/webm").split(";")[0].trim().toLowerCase();
      const ext = ctype.includes("ogg") ? "ogg" : ctype.includes("mp4") || ctype.includes("aac") ? "m4a" : ctype.includes("wav") ? "wav" : "webm";
      const boundary = "----ocfbasr" + crypto.randomBytes(12).toString("hex");
      const field = (name, value) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`, "utf8");
      const skipVad = url.searchParams.get("skip_vad") === "1";
      const prewarmTts = url.searchParams.get("prewarm_tts") !== "0";
      const isPartial = url.searchParams.get("partial") === "1";
      const form = Buffer.concat([
        field("model", env.ALLDE_SEE_NOW_ASR_MODEL || "sensevoice-small"),
        field("language", /^(zh|auto|en|ja|ko)$/.test(url.searchParams.get("lang") || "") ? url.searchParams.get("lang") : (env.ALLDE_SEE_NOW_ASR_LANGUAGE || "zh")),
        ...(skipVad ? [field("skip_vad", "1")] : []),
        ...(!prewarmTts ? [field("prewarm_tts", "0")] : []),
        ...(hasLoop ? [field("source", source), field("loopback_id", loop)] : []),
        ...(audio.length ? [Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="speech.${ext}"\r\nContent-Type: ${ctype}\r\n\r\n`, "utf8"), audio, Buffer.from("\r\n")] : []),
        Buffer.from(`--${boundary}--\r\n`, "utf8")
      ]);
      const target = new URL(base + "/audio/transcriptions");
      const postTranscribe = () => new Promise((resolve, reject) => {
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
        r.on("error", (e) => {
          const err = new OcFbHttpError(502, "连不上语音识别服务 " + base + "：" + (e && e.message || e));
          err.code = e && e.code;
          reject(err);
        });
        res.once("close", () => { if (!res.writableFinished) r.destroy(new Error("录音请求已取消")); });
        r.end(form);
      });
      let text;
      try {
        try {
          text = await postTranscribe();
        } catch (err) {
          if (!hasLoop && err && err.code === "ECONNREFUSED") {
            await ocEnsureLocalAsr({ baseUrl: base, extensionPath: extRoot }).catch((e) => { throw new OcFbHttpError(502, e instanceof Error ? e.message : String(e)); });
            text = await postTranscribe();
          } else throw err;
        }
      } finally {
        if (hasLoop) void releasePanelLoop(loop).catch(() => {});
      }
      if (!isPartial) log(`asr ${audio.length} bytes -> ${text.length} chars`);
      return sendJson(res, 200, { text: text.trim() });
    }
    const body = await readBody(req, 64 * 1024 * 1024);
    if (p === "/fb/api/send") {
      const s = settings();
      const text = String(body.text || "").trim();
      if (!text) throw new OcFbHttpError(400, "消息为空。");
      if (text.length > 2e5) throw new OcFbHttpError(413, "消息太长。");
      const key = body.key || "";
      if (!key && (typeof body.draftKey !== "string" || !/^[a-f0-9-]{36}$/.test(body.draftKey))) throw new OcFbHttpError(400, "临时对话标识无效，请重新打开面板。");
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
      const interrupt = body.interrupt === true;
      const steer = body.steer === true;
      const voiceTurn = body.voiceTurn === true;
      const hotFrame = body.hotFrame === true;
      const existingSessionRes = (key && temporary?.key === key ? temporary.sessionResource : (!key && voiceTurn && temporary?.sessionResource ? temporary.sessionResource : "")) || "";
      let liveHotPrompt = "";
      if (hotFrame) {
        const prepared = await fbPrepareHotFrame("", voiceTurn, images.length === 0 && (!voiceTurn || ocVoiceNeedsScreenImage(text, existingSessionRes)), text);
        liveHotPrompt = prepared.prompt;
        if (prepared.image && images.length === 0) {
          images.push(prepared.image);
        }
      } else if (voiceTurn) {
        liveHotPrompt = "【实时语音对话】请直接用简明自然的口语回答（先说核心结论，控制在 1～3 句内，适合直接朗读）。";
      }
      let actual = key || body.draftKey;
      const r = await serial(async () => {
        let effectiveKey = key;
        let effectiveSteer = steer;
        if (!effectiveKey && voiceTurn && temporary?.sessionResource && temporary?.key) {
          effectiveKey = temporary.key;
          actual = temporary.key;
          effectiveSteer = true;
        }
        let effectiveDraftConfig = draftConfig;
        if (!effectiveKey) {
          const fbDraft = await ensureFbDraftSeeded();
          await releaseTemporary();
          const created = await exec("allde.chat.floatBall", { action: "createTemporary" });
          if (!created?.sessionResource) throw new OcFbHttpError(503, "无法创建临时对话。");
          temporary = { key: actual, sessionResource: created.sessionResource };
          fbTempResources.add(created.sessionResource);
          // 从悬浮球自身的外部草稿配置冻结到新临时会话（与主对话完全隔离，互不干扰）
          try { await exec("allde.chat.sessionConfig", { op: "set", sessionResource: created.sessionResource, patch: { perm: fbDraft.perm, persona: fbDraft.persona || "" } }); } catch {}
          try { await exec("allde.chat.sessionSubagentOptions", { op: "set", sessionResource: created.sessionResource, patch: fbDraft.subagents || {} }); } catch {}
          const wsEntry = workspace
            ? { kind: "folder", path: workspace.path, name: workspace.name }
            : (fbDraft.workspace && (fbDraft.workspace.kind === "home" || fbDraft.workspace.path) ? fbDraft.workspace : null);
          if (wsEntry) {
            try { await exec("allde.chat.webWorkspace", { action: "set", sessionResource: created.sessionResource, entry: wsEntry }); } catch {}
          } else {
            try { await exec("allde.chat.sessionWorkspace", created.sessionResource); } catch {}
          }
          if (!effectiveDraftConfig && model && fbDraft.modelConfigs) {
            const mKey = model.id && model.id.includes("/") ? model.id : `${model.vendor || "allde"}/${model.id || ""}`;
            const savedCfg = fbDraft.modelConfigs[mKey] || fbDraft.modelConfigs[model.id];
            if (savedCfg && Object.keys(savedCfg).length) effectiveDraftConfig = savedCfg;
          }
        } else if (temporary?.sessionResource) {
          fbTempResources.add(temporary.sessionResource);
        }
        const targetRes = fbResource(actual);
        if (images.some((im) => String(im?.name || "").startsWith("实时画面"))) fbDesktopActiveSessions.add(targetRes);
        if (liveHotPrompt) fbHotContexts.set(targetRes, liveHotPrompt);
        else fbHotContexts.delete(targetRes);
        try {
          return await exec("allde.chat.floatBall", { action: "sendTemporary", key: effectiveKey, sessionResource: targetRes, text, model, draftConfig: effectiveDraftConfig, images, files, contexts, workspace, interrupt, steer: effectiveSteer });
        } catch (error) {
          if (!effectiveKey) await releaseTemporary().catch(() => {});
          throw error;
        }
      });
      return sendJson(res, 200, { ok: true, key: actual, images: r?.images ?? images.length, files: r?.files ?? files.length });
    }
    if (p === "/fb/api/voice-mode") {
      const enabled = body.enabled === true;
      const [r, asr] = await Promise.all([
        setDesktopHotWatch({ enabled, intervalMs: 360, maxWidth: 896, quality: 58 }),
        enabled ? ocWarmLocalVoice({ extensionPath: extRoot, background: true }).catch((e) => ({ state: "error", error: String(e?.message || e) })) : Promise.resolve(null)
      ]);
      if (!enabled) await setDesktopVoiceHold(false).catch(() => {});
      return sendJson(res, 200, { ok: r?.ok !== false, enabled, asr });
    }
    if (p === "/fb/api/voice-warm") {
      void ocWarmLocalVoice({ extensionPath: extRoot, background: true });
      return sendJson(res, 200, { ok: true });
    }
    if (p === "/fb/api/tts") {
      const text = String(body.text || body.input || "").trim().slice(0, 1200);
      if (!text) throw new OcFbHttpError(400, "播报文本为空。");
      const base = String(process.env.ALLDE_SEE_NOW_ASR_BASE_URL || "http://127.0.0.1:8765/v1").replace(/\/+$/, "");
      await ocEnsureLocalAsr({ baseUrl: base, extensionPath: extRoot }).catch((e) => { throw new OcFbHttpError(502, e instanceof Error ? e.message : String(e)); });
      const wantPcm = body.format === "pcm" || body.response_format === "pcm";
      const payload = Buffer.from(JSON.stringify({
        input: text,
        voice: typeof body.voice === "string" ? body.voice.slice(0, 80) : "",
        rate: typeof body.rate === "string" ? body.rate.slice(0, 16) : "",
        ...(wantPcm ? { response_format: "pcm" } : {})
      }), "utf8");
      const target = new URL(base + "/audio/speech");
      req.socket?.setNoDelay?.(true);
      res.socket?.setNoDelay?.(true);
      await new Promise((resolve, reject) => {
        let clientClosed = false;
        const mod = target.protocol === "https:" ? require("node:https") : http;
        const rq = mod.request(target, {
          method: "POST",
          timeout: 25000,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "content-length": String(payload.length),
            ...(process.env.ALLDE_SEE_NOW_ASR_KEY ? { authorization: `Bearer ${process.env.ALLDE_SEE_NOW_ASR_KEY}` } : {})
          }
        }, (up) => {
          if ((up.statusCode || 500) >= 400) {
            const errs = [];
            up.on("data", (c) => errs.push(c));
            up.on("end", () => reject(new OcFbHttpError(502, "语音合成不可用（" + up.statusCode + "）：" + Buffer.concat(errs).toString("utf8").slice(0, 160))));
            return;
          }
          res.writeHead(200, {
            "content-type": String(up.headers["content-type"] || (wantPcm ? "audio/pcm;rate=24000" : "audio/mpeg")),
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            ...(up.headers["x-sample-rate"] ? { "x-sample-rate": String(up.headers["x-sample-rate"]) } : {})
          });
          res.flushHeaders?.();
          up.pipe(res);
          up.on("end", resolve);
          up.on("error", (err) => { if (clientClosed || res.destroyed) resolve(); else reject(err); });
        });
        rq.on("timeout", () => rq.destroy(new Error("语音合成超时")));
        rq.on("error", (e) => {
          if (clientClosed || res.destroyed || res.writableEnded) return resolve();
          reject(new OcFbHttpError(502, "语音合成连接失败：" + (e && e.message || e)));
        });
        res.once("close", () => { if (!res.writableFinished) { clientClosed = true; rq.destroy(); resolve(); } });
        rq.end(payload);
      });
      return;
    }
    if (p === "/fb/api/voice-hold") {
      const hold = body.hold !== false;
      await setDesktopVoiceHold(hold, Number(body.maxMs) || 8000);
      return sendJson(res, 200, { ok: true, hold });
    }
    if (p === "/fb/api/prompt-resolve") {
      const r = await resolveDesktopPrompt({
        promptId: typeof body.promptId === "string" ? body.promptId : (typeof body.id === "string" ? body.id : ""),
        optionId: typeof body.optionId === "string" ? body.optionId : (typeof body.option === "string" ? body.option : ""),
        customText: typeof body.customText === "string" ? body.customText : (typeof body.text === "string" ? body.text : ""),
        cancelled: body.cancelled === true,
        source: typeof body.source === "string" ? body.source : "panel"
      });
      return sendJson(res, 200, { ok: r.ok === true, text: r.text || "" });
    }
    if (p === "/fb/api/stop") {
      for (const dp of getActiveDesktopPrompts()) {
        await resolveDesktopPrompt({ promptId: dp.id, optionId: "cancel", cancelled: true, source: "stop" }).catch(() => {});
      }
      if (!temporary?.sessionResource) {
        return sendJson(res, 200, { ok: true, ended: true });
      }
      const matched = !body.key || temporary.key === body.key;
      const r = await exec("allde.chat.floatBall", { action: "stopTemporary", sessionResource: temporary.sessionResource }).catch(() => ({ ok: true, ended: true }));
      return sendJson(res, 200, { ok: true, stopped: r?.stopped !== false, ended: !matched || r?.ended === true });
    }
    if (p === "/fb/api/release") {
      await serial(() => temporary?.key === body.key ? releaseTemporary() : undefined);
      return sendJson(res, 200, { ok: true });
    }
    if (p === "/fb/api/approve") {
      if (typeof body.sessionResource !== "string" || typeof body.id !== "string") throw new OcFbHttpError(400, "缺少审批信息。");
      const resource = fbResource(body.key);
      if (resource !== body.sessionResource) throw new OcFbHttpError(409, "确认卡片不属于当前会话。");
      const ok = await exec("allde.chat.resolveConfirmation", { sessionResource: body.sessionResource, id: body.id, allow: body.allow === true, ...(typeof body.option === "string" ? { option: body.option } : {}) });
      return sendJson(res, 200, { ok: ok === true });
    }
    if (p === "/fb/api/control-approve") {
      const promptId = typeof body.promptId === "string" ? body.promptId : (typeof body.id === "string" ? body.id : "");
      if (!promptId) throw new OcFbHttpError(400, "缺少配置修改审批编号。");
      const r = globalThis.__ocAllDeSelfControl?.resolveControlPrompt?.({
        promptId,
        approved: body.approved === true || body.allow === true,
        alwaysAllow: body.alwaysAllow === true,
        source: "floatball"
      });
      return sendJson(res, 200, { ok: r?.ok === true });
    }
    if (p === "/fb/api/setting") {
      const what = String(body.what || "");
      if (what === "permMenu" || what === "persona" || what === "subagents" || what === "subagentModelConfig" || what === "openManagePersonas" || what === "openManageSubagents" || what === "workspace") {
        const cKey = String(body.chatKey || body.key || "");
        const resource = cKey && temporary?.key === cKey ? temporary.sessionResource : "";
        const applied = await fbApplyExtraSetting(resource, body);
        stateCache = { at: 0, p: null };
        if (applied) return sendJson(res, 200, applied);
      }
      if (what === "effort") {
        const cKey = body.chatKey || body.key || "";
        const resource = cKey && temporary?.key === cKey ? temporary.sessionResource : "";
        const modelId = typeof body.model === "string" ? body.model.slice(0, 400) : "";
        if (resource) {
          const r = await exec("allde.chat.floatBall", { action: "effort", sessionResource: resource, model: modelId, value: body.value, persistDefault: false });
          stateCache = { at: 0, p: null };
          return sendJson(res, 200, { ok: true, effort: r || null });
        }
        const draft = await ensureFbDraftSeeded();
        const baseCfg = { ...((draft.modelConfigs && draft.modelConfigs[modelId]) || {}) };
        const probe = await exec("allde.chat.floatBall", { action: "modelConfig", sessionResource: "", model: modelId, virtualConfig: baseCfg });
        const navKey = (probe?.sections || []).find((s) => s?.group === "navigation")?.key;
        const r = navKey
          ? await exec("allde.chat.floatBall", { action: "modelConfig", sessionResource: "", model: modelId, virtualConfig: baseCfg, set: { key: navKey, value: body.value } })
          : probe;
        if (modelId && navKey) {
          await writeFbDraft({ modelConfigs: { ...(draft.modelConfigs || {}), [modelId]: extractSectionsMap(r?.sections) } });
        }
        stateCache = { at: 0, p: null };
        return sendJson(res, 200, { ok: true, effort: (r?.sections || []).find((s) => s?.group === "navigation") || null });
      }
      if (what === "modelConfig") {
        const cKey = typeof body.chatKey === "string" ? body.chatKey : "";
        const resource = cKey && temporary?.key === cKey ? temporary.sessionResource : "";
        const modelId = typeof body.model === "string" ? body.model.slice(0, 400) : "";
        const setKey = String(body.key || "").slice(0, 200);
        if (resource) {
          const r = await exec("allde.chat.floatBall", { action: "modelConfig", sessionResource: resource, model: modelId, set: { key: setKey, value: body.value }, persistDefault: false });
          stateCache = { at: 0, p: null };
          return sendJson(res, 200, { ok: true, config: r || null });
        }
        const draft = await ensureFbDraftSeeded();
        const baseCfg = { ...((draft.modelConfigs && draft.modelConfigs[modelId]) || {}) };
        const r = await exec("allde.chat.floatBall", { action: "modelConfig", sessionResource: "", model: modelId, virtualConfig: baseCfg, set: { key: setKey, value: body.value } });
        if (modelId && setKey) {
          await writeFbDraft({ modelConfigs: { ...(draft.modelConfigs || {}), [modelId]: extractSectionsMap(r?.sections) } });
        }
        stateCache = { at: 0, p: null };
        return sendJson(res, 200, { ok: true, config: r || null });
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
    let sbWatcher = null, sbDebounce = null, usedWatchFile = false;
    try {
      const statusDir = path.dirname(F.status), statusName = path.basename(F.status).toLowerCase();
      fs.mkdirSync(statusDir, { recursive: true });
      sbWatcher = fs.watch(statusDir, { persistent: false }, (_ev, fn) => {
        if (fn && String(fn).toLowerCase() !== statusName) return;
        if (sbDebounce) clearTimeout(sbDebounce);
        sbDebounce = setTimeout(() => { sbDebounce = null; sbUpdate(); }, 60);
      });
      sbWatcher.on("error", () => {});
    } catch {
      usedWatchFile = true;
      fs.watchFile(F.status, { interval: 700 }, sbUpdate);
    }
    disposables.push({ dispose() { if (sbDebounce) clearTimeout(sbDebounce); try { sbWatcher?.close(); } catch {} if (usedWatchFile) { try { fs.unwatchFile(F.status, sbUpdate); } catch {} } sbi.dispose(); } });
    disposables.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("allde.floatBall.enabled")) sbUpdate(); }));
  } catch (e) { log("状态栏按钮创建失败：" + (e instanceof Error ? e.message : String(e))); }

  const openFloatBallPanel = async () => {
    await enable();
    const st = readJson(F.status);
    if (!st || st.panelVisible !== true) {
      sendCommand("panel");
    }
    return { ok: true };
  };
  // ---- 命令 ----
  const enable = async () => { if (conf().get("enabled", true) === false) { await conf().update("enabled", true, vscode.ConfigurationTarget.Global); writeConfig(); await delay(900); } };
  disposables.push(
    vscode.commands.registerCommand("allde.floatBall.toggle", async () => {
      if (conf().get("enabled", true) === false) { await enable(); sendCommand("show"); return; }
      sendCommand("toggle");
    }),
    vscode.commands.registerCommand("allde.floatBall.togglePanel", async () => { await enable(); sendCommand("panel"); }),
    vscode.commands.registerCommand("allde.floatBall.openSettings", () => exec("workbench.action.openSettings", "allde.floatBall")),
    vscode.commands.registerCommand("allde.floatBall.status", () => ({ port, panelUrl: port ? `http://127.0.0.1:${port}/fb/panel?t=${token}` : "", endpoint: readJson(F.endpoint)?.pid === process.pid, status: readJson(F.status), settings: settings() }))
  );

  const ensureFloatBallConversation = ({ reset = false, workspace = "", persona = "", openInUi = false } = {}) => serial(async () => {
    if (reset || !temporary?.sessionResource) {
      const fbDraft = await ensureFbDraftSeeded();
      await releaseTemporary();
      const created = await exec("allde.chat.floatBall", { action: "createTemporary" });
      if (!created?.sessionResource) throw new Error("无法创建悬浮球会话。");
      temporary = { key: crypto.randomUUID(), sessionResource: created.sessionResource };
      fbTempResources.add(created.sessionResource);
      try {
        await exec("allde.chat.sessionConfig", {
          op: "set",
          sessionResource: created.sessionResource,
          patch: { perm: fbDraft.perm, persona: persona ? String(persona) : (fbDraft.persona || "") }
        });
      } catch {}
      try { await exec("allde.chat.sessionSubagentOptions", { op: "set", sessionResource: created.sessionResource, patch: fbDraft.subagents || {} }); } catch {}
      const wsPath = workspace || fbDraft.workspace?.path || settings().defaultWorkspace || "";
      if (wsPath) {
        try {
          await exec("allde.chat.webWorkspace", {
            action: "set",
            sessionResource: created.sessionResource,
            entry: { kind: "folder", path: String(wsPath), name: path.basename(String(wsPath)) || String(wsPath) }
          });
        } catch {}
      } else if (fbDraft.workspace?.kind === "home") {
        try { await exec("allde.chat.webWorkspace", { action: "set", sessionResource: created.sessionResource, entry: { kind: "home", path: "", name: "用户目录" } }); } catch {}
      }
    }
    if (openInUi) {
      try { await openFloatBallPanel(); } catch {}
    }
    return { key: temporary.key, sessionResource: temporary.sessionResource };
  });

  globalThis.__ocFloatBallBusApi = {
    openPanel: openFloatBallPanel,
    status: () => ({
      port,
      panelUrl: port ? `http://127.0.0.1:${port}/fb/panel?t=${token}` : "",
      hasSession: Boolean(temporary?.sessionResource),
      activeKey: temporary?.key || "",
      sessionResource: temporary?.sessionResource || ""
    }),
    currentResource: () => temporary?.sessionResource || "",
    panelUrl: () => port ? `http://127.0.0.1:${port}/fb/panel?t=${token}` : "",
    ensureConversation: ensureFloatBallConversation,
    async readConversation(limit = 20) {
      if (!temporary?.sessionResource) return { active: false, turns: [] };
      const live = await exec("allde.chat.floatBall", { action: "readTemporary", sessionResource: temporary.sessionResource });
      if (!live?.ok) return { active: false, turns: [] };
      const view = ocWrNormalizeChat({ key: temporary.key, title: "悬浮球对话", data: { requests: live.requests || [] }, active: !!live.busy });
      return {
        active: true,
        busy: !!live.busy,
        key: temporary.key,
        sessionResource: temporary.sessionResource,
        turns: view.turns.slice(-Math.max(1, Math.min(100, Number(limit) || 20)))
      };
    },
    async sendFromAi({ text, peerMeta, model, workspace, persona, reset, waitForReply = true, openInUi = false } = {}) {
      const ensured = await ensureFloatBallConversation({ reset: !!reset, workspace, persona, openInUi });
      const parsedModel = model && typeof model === "object"
        ? model
        : (typeof model === "string" && model.trim() ? { id: model.trim() } : null);
      const r = await exec("allde.chat.floatBall", {
        action: "sendTemporary",
        key: ensured.key,
        sessionResource: ensured.sessionResource,
        text: String(text || ""),
        model: parsedModel,
        peerMeta,
        waitForReply: waitForReply !== false
      });
      return {
        ok: true,
        targetName: "悬浮球助手",
        key: ensured.key,
        sessionResource: ensured.sessionResource,
        reply: String(r?.reply || "")
      };
    }
  };

  return {
    dispose() {
      if (globalThis.__ocFloatBallBusApi) globalThis.__ocFloatBallBusApi = undefined;
      void setDesktopHotWatch({ enabled: false }).catch(() => {});
      void setDesktopVoiceHold(false).catch(() => {});
      void serial(() => releaseTemporary()).catch(() => {});
      for (const d of disposables) { try { d.dispose(); } catch {} }
      for (const id of panelLoops.keys()) void releasePanelLoop(id).catch(() => {});
      try { server.close(); } catch {}
      try { const cur = readJson(F.endpoint); if (cur && cur.pid === process.pid && cur.port === port) fs.unlinkSync(F.endpoint); } catch {}
    }
  };
}
export { ocRegisterFloatBall, ocFbPrompts };
