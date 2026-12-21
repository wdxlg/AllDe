// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/platform/localTranscription/node/localTranscriptionMain.js
// Original module marker: src/vs/platform/localTranscription/node/localTranscriptionMain.ts
import { isUtilityProcess } from "./module-0031.mjs";
import { Server } from "./module-0032.mjs";
import { localTranscriptionChannelName } from "./module-0034.mjs";
import { ProxyChannel } from "./module-0030.mjs";
import { Disposable, DisposableStore, toDisposable } from "./module-0010.mjs";
import { Emitter } from "./module-0016.mjs";


// src/vs/platform/localTranscription/node/localTranscriptionMain.ts
if (!isUtilityProcess(process)) {
  throw new Error("localTranscriptionMain must run in a utility process");
}

// ==== AllDe Voice Engine v2 local ASR service (standalone — zero Foundry Local / NeMo runtime) ====
// Routes AllDe's built-in dictation directly to the bundled SenseVoiceSmall + Silero VAD service at
// resources/app/extensions/allde/runtime/hark-asr.
const baseUrl = () => (process.env.ALLDE_SEE_NOW_ASR_BASE_URL || "http://127.0.0.1:8765/v1").replace(/\/+$/, "");
const bundledDir = () => (process.resourcesPath || "") + "/app/extensions/allde/runtime/hark-asr";
let cachedAsrDir;
const asrDir = () => {
  if (cachedAsrDir) return cachedAsrDir;
  const envDir = process.env.HARK_ASR_DIR || "";
  if (!envDir) return (cachedAsrDir = bundledDir());
  try {
    const fsSync = process.getBuiltinModule ? process.getBuiltinModule("node:fs") : null;
    if (fsSync && fsSync.existsSync(envDir + "/hark_asr_server.py") && fsSync.readFileSync(envDir + "/hark_asr_server.py", "utf8").includes("ALLDE_VOICE_ENGINE_V2")) {
      return (cachedAsrDir = envDir);
    }
  } catch {}
  return (cachedAsrDir = bundledDir());
};
let cachedAsrHome;
const asrHome = () => {
  if (cachedAsrHome) return cachedAsrHome;
  if (process.env.HARK_ASR_HOME) return (cachedAsrHome = process.env.HARK_ASR_HOME);
  try {
    const fsSync = process.getBuiltinModule ? process.getBuiltinModule("node:fs") : null;
    const ptr = (process.env.APPDATA || "") + "/AllDe/data-location.json";
    if (fsSync && fsSync.existsSync(ptr)) {
      const dr = String((JSON.parse(fsSync.readFileSync(ptr, "utf8")) || {}).dataRoot || "").trim();
      if (dr && fsSync.existsSync(dr)) return (cachedAsrHome = dr + "/hark-asr");
    }
  } catch {}
  return (cachedAsrHome = (process.env.LOCALAPPDATA || "") + "/AllDe/hark-asr");
};
const asrLog = () => asrHome() + "/asr.log";
let downloadInfo;
let spawnedAt = 0;
let httpMod, httpsMod;
async function httpFor(u) {
  if (u.protocol === "https:") { httpsMod = httpsMod || await import("node:https"); return httpsMod; }
  httpMod = httpMod || await import("node:http");
  return httpMod;
}
function isLocalHost(h) { return /^(127\.0\.0\.1|localhost|::1|\[::1\])$/i.test(String(h || "")); }
function isV2Dir(dir) {
  try {
    const fsSync = process.getBuiltinModule ? process.getBuiltinModule("node:fs") : null;
    return !!(fsSync && dir && fsSync.existsSync(dir + "/hark_asr_server.py") && fsSync.readFileSync(dir + "/hark_asr_server.py", "utf8").includes("ALLDE_VOICE_ENGINE_V2"));
  } catch { return false; }
}
async function stopLegacyOnPort(port) {
  if (process.platform !== "win32" || !Number.isFinite(port) || port <= 0) return;
  try {
    const cp = await import("node:child_process");
    const out = cp.execFileSync("netstat.exe", ["-ano", "-p", "tcp"], { encoding: "utf8", windowsHide: true, timeout: 4000 });
    const pids = new Set();
    for (const line of out.split(/\r?\n/)) {
      const m = /^\s*TCP\s+127\.0\.0\.1:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$/i.exec(line);
      if (m && Number(m[1]) === port && Number(m[2]) > 0) pids.add(Number(m[2]));
    }
    for (const pid of pids) {
      try { cp.execFileSync("taskkill.exe", ["/F", "/T", "/PID", String(pid)], { stdio: "ignore", windowsHide: true, timeout: 4000 }); } catch {}
    }
    if (pids.size) await new Promise((r) => setTimeout(r, 350));
  } catch {}
}
async function ping() {
  const u = new URL(baseUrl());
  if (!isLocalHost(u.hostname)) return { state: "ready", version: 2, remote: true };
  const h = await httpFor(u);
  return await new Promise((resolve) => {
    const req = h.request({ hostname: u.hostname, port: u.port || (u.protocol === "https:" ? 443 : 80), path: "/health", method: "GET", timeout: 2000, agent: false }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        if ((res.statusCode || 500) >= 400) return resolve({ state: "down", version: 0 });
        try {
          const j = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          const version = Number(j.version) || 1;
          downloadInfo = j.download;
          if (j.download && j.download.state === "failed") return resolve({ state: "failed", version });
          if (j.download && j.download.state === "downloading") return resolve({ state: "downloading", version });
          if (j.loaded) return resolve({ state: "ready", version });
          resolve({ state: "loading", version });
        } catch { resolve({ state: "loading", version: 1 }); }
      });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", () => resolve({ state: "down", version: 0 }));
    req.end();
  });
}
let ensuring;
async function ensureServer() {
  const dir = asrDir();
  const wantV2 = isV2Dir(dir);
  let st = await ping();
  const needsUpgrade = wantV2 && !st.remote && st.state !== "down" && (st.version || 1) < 2;
  if (!needsUpgrade && st.state === "ready") { spawnedAt = 0; return; }
  if (!ensuring) ensuring = (async () => {
    const u = new URL(baseUrl());
    let cur = await ping();
    if (wantV2 && !cur.remote && cur.state !== "down" && (cur.version || 1) < 2) {
      await stopLegacyOnPort(Number(u.port) || 8765);
      cur = await ping();
    }
    if (cur.state === "down" && Date.now() - spawnedAt > 30000) {
      spawnedAt = Date.now();
      try {
        const fsSync = process.getBuiltinModule ? process.getBuiltinModule("node:fs") : null;
        const cp = await import("node:child_process");
        const env = { ...process.env, HARK_ASR_HOME: asrHome() };
        const vbs = dir + "/hark-asr.vbs";
        const cmd = dir + "/start-asr.cmd";
        if (!fsSync || fsSync.existsSync(vbs)) {
          const c = cp.spawn("wscript.exe", ["//B", "//Nologo", vbs], { detached: true, stdio: "ignore", windowsHide: true, env });
          c.on("error", () => { });
          c.unref();
        } else if (fsSync.existsSync(cmd)) {
          const c = cp.spawn("cmd.exe", ["/d", "/s", "/c", cmd], { detached: true, stdio: "ignore", windowsHide: true, env });
          c.on("error", () => { });
          c.unref();
        }
      } catch { }
    }
    for (let i = 0; i < 300; i++) {
      await new Promise((r) => setTimeout(r, 200));
      cur = await ping();
      if (cur.state === "ready" && (!wantV2 || (cur.version || 1) >= 2)) { spawnedAt = 0; return; }
      if (cur.state === "failed") { spawnedAt = 0; throw new Error("\u8bed\u97f3\u6a21\u578b\u4e0b\u8f7d\u5931\u8d25\uff1a" + ((downloadInfo && downloadInfo.error) || "") + "\u3002\u8bf7\u68c0\u67e5\u7f51\u7edc\u540e\u91cd\u542f AllDe\uff1b\u65e5\u5fd7\uff1a" + asrLog()); }
      if (cur.state === "downloading" && i >= 12) throw new Error("\u9996\u6b21\u4f7f\u7528\u6b63\u5728\u4e0b\u8f7d SenseVoice \u8bed\u97f3\u6a21\u578b\uff08\u7ea6 230MB\uff0c\u5df2\u5b8c\u6210 " + ((downloadInfo && downloadInfo.percent) || 0) + "%\uff09\uff0c\u8bf7\u7a0d\u540e\u518d\u8bd5\u3002");
    }
    spawnedAt = 0;
    throw new Error((cur.state === "down" ? "\u9996\u6b21\u4f7f\u7528\u6b63\u5728\u51c6\u5907 AllDe Voice v2 \u8bed\u97f3\u7ec4\u4ef6\uff0c\u8bf7\u7a0d\u540e\u518d\u8bd5\u3002" : "\u672c\u5730\u8bed\u97f3\u8bc6\u522b\u670d\u52a1\u542f\u52a8\u8d85\u65f6\uff08" + baseUrl() + "\uff09\u3002") + "\u65e5\u5fd7\uff1a" + asrLog());
  })().finally(() => { ensuring = undefined; });
  await ensuring;
}
async function call(method, pathname, body, ctype) {
  const u = new URL(baseUrl() + pathname);
  const h = await httpFor(u);
  return await new Promise((resolve, reject) => {
    const headers = {};
    if (process.env.ALLDE_SEE_NOW_ASR_KEY) headers["Authorization"] = "Bearer " + process.env.ALLDE_SEE_NOW_ASR_KEY;
    if (body) { headers["Content-Type"] = ctype || "application/octet-stream"; headers["Content-Length"] = body.length; }
    const req = h.request({ hostname: u.hostname, port: u.port || (u.protocol === "https:" ? 443 : 80), path: u.pathname, method, headers, timeout: 60000, agent: false }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const txt = Buffer.concat(chunks).toString("utf8");
        if (res.statusCode !== 200) { reject(new Error("\u672c\u5730\u8bed\u97f3\u8bc6\u522b\u670d\u52a1\u8fd4\u56de " + res.statusCode + ": " + txt.slice(0, 200))); return; }
        try { resolve(JSON.parse(txt)); } catch { resolve({ text: txt.trim() }); }
      });
    });
    req.on("timeout", () => req.destroy(new Error("\u672c\u5730\u8bed\u97f3\u8bc6\u522b\u670d\u52a1\u8d85\u65f6")));
    req.on("error", (e) => { const err = new Error("\u672c\u5730\u8bed\u97f3\u8bc6\u522b\u670d\u52a1\u51fa\u9519\uff08" + e.message + "\uff09"); err.code = e && e.code; reject(err); });
    req.end(body || undefined);
  });
}
function pickLang(o) {
  const h = String((o && o.harkLanguage) || "").trim().toLowerCase();
  if (h) return h === "auto" ? "auto" : h;
  const env = (process.env.ALLDE_SEE_NOW_ASR_LANGUAGE || "").trim();
  if (env) return env;
  const s = String((o && o.language) || "").trim().toLowerCase();
  return !s ? "auto" : s.slice(0, 2);
}

class AllDeLocalTranscriptionService extends Disposable {
  constructor() {
    super();
    this.isSupported = true;
    this._onDidChangeModelStatus = this._register(new Emitter());
    this.onDidChangeModelStatus = this._onDidChangeModelStatus.event;
    this._onDidTranscribe = this._register(new Emitter());
    this.onDidTranscribe = this._onDidTranscribe.event;
    this._status = { state: "ready" };
    this._generation = 0;
    this._sessionActive = false;
    this._harkChain = Promise.resolve();
    this._harkLastText = "";
    this._harkPending = [];
    this._harkId = undefined;
    this._harkStart = undefined;
    this._register(toDisposable(() => { void this.cancel(); }));
  }
  _setStatus(status) {
    this._status = status;
    this._onDidChangeModelStatus.fire(status);
  }
  async getModelStatus() { return { state: "ready" }; }
  async importModel() { }
  async start(options) {
    this._generation++;
    const gen = this._generation;
    this._sessionActive = true;
    this._harkChain = Promise.resolve();
    this._harkLastText = "";
    this._harkPending = [];
    this._harkId = undefined;
    const source = ["mic", "mix", "system"].includes(options && options.harkSource) ? options.harkSource : "mic";
    const startBody = Buffer.from(JSON.stringify({ language: pickLang(options), source, partials: true }));
    const startOnce = () => call("POST", "/stream/start", startBody, "application/json");
    this._harkStart = ensureServer().then(() => startOnce().catch(async (err) => {
      if (err && err.code === "ECONNREFUSED") {
        await ensureServer();
        return await startOnce();
      }
      throw err;
    })).then((r) => {
      if (gen !== this._generation) { call("POST", "/stream/" + r.id + "/cancel").catch(() => { }); return; }
      this._harkId = r.id;
    });
    try { await this._harkStart; } catch (e) { this._sessionActive = false; throw e; }
    this._setStatus({ state: "ready" });
  }
  _harkEmit(r, gen) {
    if (!r || gen !== this._generation || !this._sessionActive) return;
    const text = String(r.text || r.committed || "");
    const finalizedText = String(r.committed || "");
    if (!text || text === this._harkLastText) return;
    this._harkLastText = text;
    this._onDidTranscribe.fire({ text, isFinal: false, finalizedText });
  }
  async pushAudio(chunk) {
    if (!this._sessionActive) return;
    const src = chunk && chunk.buffer !== undefined && !(chunk instanceof ArrayBuffer) ? chunk.buffer : chunk;
    const u8 = src instanceof Uint8Array ? src : new Uint8Array(src);
    const copy = Buffer.alloc(u8.byteLength);
    copy.set(u8);
    this._harkPending.push(copy);
    const gen = this._generation;
    this._harkChain = this._harkChain.then(async () => {
      if (!this._harkId || !this._harkPending.length) return;
      const body = Buffer.concat(this._harkPending);
      this._harkPending = [];
      const r = await call("POST", "/stream/" + this._harkId + "/audio", body);
      this._harkEmit(r, gen);
    }).catch(() => { });
  }
  async stop() {
    const gen = this._generation;
    try { await this._harkStart; } catch { }
    try { await this._harkChain; } catch { }
    this._sessionActive = false;
    const id = this._harkId;
    this._harkId = undefined;
    if (!id) return "";
    if (this._harkPending.length) {
      const body = Buffer.concat(this._harkPending); this._harkPending = [];
      try { await call("POST", "/stream/" + id + "/audio", body); } catch { }
    }
    const r = await call("POST", "/stream/" + id + "/stop");
    const text = String(r.text || "").trim();
    if (gen === this._generation) this._onDidTranscribe.fire({ text, isFinal: true, finalizedText: text });
    return text;
  }
  async cancel() {
    this._generation++;
    this._sessionActive = false;
    const id = this._harkId;
    this._harkId = undefined;
    this._harkPending = [];
    if (id) call("POST", "/stream/" + id + "/cancel").catch(() => { });
  }
}

(async () => {
  if (process.env.HARK_ASR_AUTOSTART !== "1") return;
  const fs = await import("node:fs");
  if (!fs.existsSync(asrHome() + "/models/sense-voice-zh-en-ja-ko-yue/model.int8.onnx")) return;
  await ensureServer();
})().catch(() => { });

var server = new Server();
var service = new AllDeLocalTranscriptionService();
server.registerChannel(localTranscriptionChannelName, ProxyChannel.fromService(service, new DisposableStore()));
export { server, service };
