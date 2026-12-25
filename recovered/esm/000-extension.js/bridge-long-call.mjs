// duty-watch-20261210: long Bridge MCP calls without tunnel timeouts (idea borrowed from CursorWeb arena.js
// wait_for_task {watch:true}; implemented independently for AllDe).
//
// 1. Early return: any tools/call that is still running after `returnAfterMs` (default 85 s, configurable,
//    no maximum; 0 turns it off) answers with a call_id instead of holding the HTTP response, so a Cloudflare
//    tunnel never reaches its ~100 s 524 cutoff. The call keeps running; wait_result(call_id, wait_ms)
//    continues waiting for the same call (chainable).
// 2. Watch mode: duty(action="wait", watch=true) / wait_result(watch=true) flushes the HTTP response at once
//    with a single space, then writes one whitespace byte every `keepAliveMs` (default 15 s). The JSON body is
//    appended only when the call really finishes (a task arrives). Leading whitespace is valid JSON. No cap.
// 3. Auto-degrade: when a client drops a watch response (its own timeout / a proxy that buffers), the elapsed
//    time is remembered per client. Its later watch calls answer just before that point with a call_id and
//    continue through wait_result. A watch response that is held longer than the remembered point clears it.
// A dropped connection never consumes a duty task: the disconnected wait is detached, aborted when nobody
// collects it within `orphanMs`, and a task it claimed in between is redelivered by the next duty wait.
import crypto from "node:crypto";

export const LONG_CALL_TOOL_NAME = "wait_result";
export const LONG_CALL_DEFAULTS = Object.freeze({ returnAfterMs: 85e3, keepAliveMs: 15e3, orphanMs: 30e3, resultRetentionMs: 30 * 60e3, watch: true });

function num(v, fallback, { allowZero = false } = {}) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  if (n < 0) return fallback;
  if (n === 0) return allowZero ? 0 : fallback;
  return n;
}

/** Normalize user configuration. Values are lower-bounded only where 0 would break the mechanism; never upper-bounded. */
export function readLongCallConfig(raw) {
  const c = raw && typeof raw === "object" ? raw : {};
  return {
    returnAfterMs: num(c.returnAfterMs, LONG_CALL_DEFAULTS.returnAfterMs, { allowZero: true }),
    keepAliveMs: Math.max(10, num(c.keepAliveMs, LONG_CALL_DEFAULTS.keepAliveMs)),
    orphanMs: num(c.orphanMs, LONG_CALL_DEFAULTS.orphanMs, { allowZero: true }),
    resultRetentionMs: num(c.resultRetentionMs, LONG_CALL_DEFAULTS.resultRetentionMs),
    watch: c.watch !== false
  };
}

/** Waits whose only effect is to hand out work: safe to abort when nobody is listening any more. */
export function isWaitLikeTool(name, args) {
  const t = String(name || "").split("__").pop();
  const a = args && typeof args === "object" ? args : {};
  if (t === "duty_wait" || t === "chat_wait") return true;
  if (t === "task_queue" || t === "D" || t === "duty") {
    const act = String(a.action || a.status || "").trim().toLowerCase();
    const hasTid = Boolean(String(a.T_id || a.task_id || "").trim());
    if (act === "w" || act === "wait" || (!act && !hasTid)) return true;
  }
  return false;
}

/** Pure waiting/polling/prompting calls that should never block a coordinated live update. */
export function isUpdateNonBlockingTool(name, args) {
  if (isWaitLikeTool(name, args)) return true;
  const t = String(name || "").split("__").pop();
  const a = args && typeof args === "object" ? args : {};
  if (t === "bridge_wait_messages" || t === "bridge_wait_team" || t === "wait" || t === "wait_for_event" || t === "wait_agent" || t === "bridge_ask_user" || t === "ask_user" || t === "vscode_askQuestions") return true;
  if (t === "task_queue" || t === "D" || t === "duty") {
    const act = String(a.action || a.status || "").trim().toLowerCase();
    if (act === "p" || act === "progress" || act === "c" || act === "check" || act === "s" || act === "script") return true;
  }
  return false;
}

/** A single tools/call that asked for watch mode (duty wait or wait_result). */
export function watchRequestOf(body) {
  if (!body || typeof body !== "object" || Array.isArray(body) || body.method !== "tools/call") return null;
  const name = String(body.params?.name || "");
  const args = body.params?.arguments;
  if (!args || typeof args !== "object" || args.watch !== true) return null;
  const t = name.split("__").pop();
  if (t !== "D" && t !== "duty" && t !== "duty_wait" && t !== LONG_CALL_TOOL_NAME) return null;
  return { name, args, id: body.id };
}

export function longCallToolDefinition() {
  return {
    name: LONG_CALL_TOOL_NAME,
    title: "wait_result",
    description: "Continue waiting on an in-flight Bridge call that returned early with {status:'running', call_id} (~85s tunnel 524 guard). Chainable with the same call_id until completion—never re-invoke the original tool.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["call_id"],
      properties: {
        call_id: { type: "string", minLength: 8, maxLength: 120, description: "Returned call_id." },
        wait_ms: { type: "integer", minimum: 0, description: "Max wait ms (0 = poll status only; unbounded)." },
        watch: { type: "boolean", description: "true: stream 15s whitespace keep-alive bytes until JSON result arrives." }
      }
    },
    annotations: { title: "wait_result", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  };
}

function lowerKeys(h) {
  const out = {};
  if (!h || typeof h !== "object") return out;
  if (Array.isArray(h)) { for (let i = 0; i + 1 < h.length; i += 2) out[String(h[i]).toLowerCase()] = h[i + 1]; return out; }
  for (const [k, v] of Object.entries(h)) out[String(k).toLowerCase()] = v;
  return out;
}

/** Turn an SSE body (one JSON-RPC response) back into plain JSON for the already-started JSON response. */
export function sseToJson(text) {
  const msgs = [];
  for (const block of String(text || "").split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).replace(/^ /, "")).join("\n");
    if (!data.trim()) continue;
    try { msgs.push(JSON.parse(data)); } catch {}
  }
  const responses = msgs.filter((m) => m && typeof m === "object" && ("result" in m || "error" in m));
  const pick = responses.length ? responses : msgs;
  if (!pick.length) return null;
  return JSON.stringify(pick.length === 1 ? pick[0] : pick);
}

/**
 * Start a watch response: headers and one space now, one whitespace byte every keepAliveMs, the real body
 * (whatever the MCP transport writes later through writeHead/write/end) at the end. Returns the watch state.
 */
export function startWatchResponse(response, { keepAliveMs = LONG_CALL_DEFAULTS.keepAliveMs, requestId, headers = {}, now = () => Date.now() } = {}) {
  const state = { startedAt: now(), finished: false, closedEarly: false, closedAt: 0, keepAlives: 0, clientKey: "", onDisconnect: [], onFinish: [] };
  const orig = { writeHead: response.writeHead, setHeader: response.setHeader, removeHeader: response.removeHeader, write: response.write, end: response.end, flushHeaders: response.flushHeaders };
  const captured = { status: 200, headers: {} };
  const chunks = [];
  try {
    orig.writeHead.call(response, 200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no", "X-AllDe-Watch": "1", ...headers });
    orig.write.call(response, " ");
  } catch {}
  try { response.socket?.setNoDelay?.(true); } catch {}
  const timer = setInterval(() => {
    if (state.finished || response.writableEnded || response.destroyed) return;
    try { orig.write.call(response, " "); state.keepAlives++; } catch {}
  }, keepAliveMs);
  timer.unref?.();
  const push = (chunk, enc) => {
    if (chunk == null) return;
    if (Buffer.isBuffer(chunk)) chunks.push(chunk);
    else if (chunk instanceof Uint8Array) chunks.push(Buffer.from(chunk));
    else chunks.push(Buffer.from(String(chunk), typeof enc === "string" ? enc : "utf8"));
  };
  response.writeHead = function (status, a, b) {
    captured.status = Number(status) || 200;
    Object.assign(captured.headers, lowerKeys(typeof a === "object" && a ? a : b));
    return response;
  };
  response.setHeader = function (k, v) { captured.headers[String(k).toLowerCase()] = v; return response; };
  response.removeHeader = function (k) { delete captured.headers[String(k).toLowerCase()]; };
  response.flushHeaders = function () {};
  response.write = function (chunk, enc, cb) {
    push(chunk, enc);
    const done = typeof enc === "function" ? enc : cb;
    if (typeof done === "function") queueMicrotask(done);
    return true;
  };
  response.end = function (chunk, enc, cb) {
    if (typeof chunk === "function") { cb = chunk; chunk = undefined; }
    else if (typeof enc === "function") { cb = enc; enc = undefined; }
    push(chunk, enc);
    if (state.finished) { try { return orig.end.call(response, cb); } catch { return response; } }
    state.finished = true;
    clearInterval(timer);
    const raw = Buffer.concat(chunks).toString("utf8");
    const ct = String(captured.headers["content-type"] || "");
    let body = raw;
    if (/event-stream/i.test(ct)) body = sseToJson(raw) ?? "";
    if (!body.trim()) {
      body = JSON.stringify({ jsonrpc: "2.0", id: requestId ?? null, error: { code: -32000, message: `HTTP ${captured.status}` } });
    }
    for (const fn of state.onFinish) { try { fn(state); } catch {} }
    try { return orig.end.call(response, "\n" + body, cb); } catch { return response; }
  };
  response.once("close", () => {
    clearInterval(timer);
    if (state.finished) return;
    state.closedEarly = true;
    state.closedAt = now();
    for (const fn of state.onDisconnect.splice(0)) { try { fn(state); } catch {} }
  });
  state.captured = captured;
  return state;
}

const fmtSec = (ms) => Math.max(0, Math.round(ms / 1000));

export class BridgeLongCallRegistry {
  constructor({ config, now, log } = {}) {
    this.configFn = typeof config === "function" ? config : () => config;
    this.now = typeof now === "function" ? now : () => Date.now();
    this.log = typeof log === "function" ? log : () => {};
    this.calls = new Map();
    this.tolerance = new Map();
  }
  cfg() {
    let raw;
    try { raw = this.configFn?.(); } catch {}
    return readLongCallConfig(raw);
  }
  watchEnabled() { return this.cfg().watch; }
  /** How long a watch response of this client can be held, or 0 when it never dropped one. */
  clientLimitMs(clientKey) {
    const t = clientKey ? this.tolerance.get(clientKey) : null;
    return t?.failMs || 0;
  }
  static degradeMs(failMs) { return Math.max(1000, Math.floor(failMs - Math.max(5000, failMs * 0.15))); }
  /** Degraded hold time for a client: just before its remembered drop point, and never later than the ordinary
   *  early-return point (returnAfterMs). A client that drops watch responses is not receiving the keep-alive
   *  bytes, so the tunnel's idle cutoff (~100 s on Cloudflare) counts from the start exactly like a plain call. */
  degradedLimitMs(failMs) {
    const d = BridgeLongCallRegistry.degradeMs(failMs);
    const r = this.cfg().returnAfterMs;
    return r > 0 ? Math.min(d, r) : d;
  }
  noteDisconnect(clientKey, elapsedMs) {
    if (!clientKey || !(elapsedMs > 0)) return;
    const t = this.tolerance.get(clientKey) || { failMs: 0, okMs: 0, drops: 0 };
    t.failMs = t.failMs ? Math.min(t.failMs, elapsedMs) : elapsedMs;
    t.drops++; t.at = this.now();
    this.tolerance.set(clientKey, t);
    this.log(`[bridge-long-call] watch response dropped by client after ${fmtSec(elapsedMs)}s; later watch calls answer at ~${fmtSec(this.degradedLimitMs(t.failMs))}s with a call_id (client=${clientKey.slice(0, 80)})`);
  }
  noteHeld(clientKey, elapsedMs) {
    if (!clientKey) return;
    const t = this.tolerance.get(clientKey);
    if (!t) return;
    t.okMs = Math.max(t.okMs || 0, elapsedMs);
    if (t.failMs && elapsedMs >= t.failMs) { t.failMs = 0; this.log(`[bridge-long-call] client held a ${fmtSec(elapsedMs)}s watch response; degrade cleared (client=${clientKey.slice(0, 80)})`); }
  }
  thresholdFor({ watch, clientKey, maxHoldMs }) {
    const c = this.cfg();
    const cap = Number.isFinite(maxHoldMs) && maxHoldMs > 0 ? maxHoldMs : Infinity;
    if (watch) {
      const fail = this.clientLimitMs(clientKey);
      const base = fail ? this.degradedLimitMs(fail) : Infinity;
      return Math.min(base, cap);
    }
    const base = c.returnAfterMs > 0 ? c.returnAfterMs : Infinity;
    return Math.min(base, cap);
  }
  newId() { return "call_" + crypto.randomBytes(16).toString("hex"); }

  /** Run one tools/call. start(signal) performs the real call; returns its result or a still-running stub. */
  async run({ tool, args, signal, watch = null, clientKey = "", notice = null, maxHoldMs }, start) {
    const rec = this.makeRecord(tool, args, signal, start);
    const threshold = this.thresholdFor({ watch, clientKey, maxHoldMs });
    if (watch) watch.onDisconnect.push((st) => { this.noteDisconnect(clientKey, st.closedAt - st.startedAt); this.detach(rec, "disconnect"); });
    const outcome = await this.raceRecord(rec, threshold, null, watch);
    if (outcome === "done") {
      rec.attached = false; rec.unlink();
      if (watch && !watch.closedEarly) this.noteHeld(clientKey, this.now() - watch.startedAt);
      return this.unwrap(rec);
    }
    this.detach(rec, outcome);
    return this.stub(rec, notice);
  }

  async waitResult(args, { signal, watch = null, clientKey = "", notice = null, maxHoldMs } = {}) {
    const id = String(args?.call_id || "").trim();
    const rec = id ? this.calls.get(id) : null;
    if (!rec) {
      return { isError: true, content: [{ type: "text", text: `CALL_UNKNOWN: 没有找到 call_id="${id}"（结果已被取走、已过保留期，或 AllDe 重启过）。直接重新调用 task_queue(action="W")，已领取未完成的待办会原样重发，不会丢失；其他工具请先确认原操作是否已生效再决定是否重试。` }], structuredContent: { status: "unknown", call_id: id } };
    }
    rec.attached = true;
    this.clearOrphan(rec);
    const explicit = args?.wait_ms !== undefined && args?.wait_ms !== null && Number.isFinite(Number(args.wait_ms)) && Number(args.wait_ms) >= 0;
    let limit = explicit ? Number(args.wait_ms) : this.thresholdFor({ watch, clientKey, maxHoldMs });
    if (Number.isFinite(maxHoldMs) && maxHoldMs > 0) limit = Math.min(limit, maxHoldMs);
    if (watch && this.clientLimitMs(clientKey)) limit = Math.min(limit, this.degradedLimitMs(this.clientLimitMs(clientKey)));
    if (watch) watch.onDisconnect.push((st) => { this.noteDisconnect(clientKey, st.closedAt - st.startedAt); this.detach(rec, "disconnect"); });
    const outcome = rec.done ? "done" : await this.raceRecord(rec, limit, signal, watch);
    if (outcome === "done") {
      if (watch && !watch.closedEarly) this.noteHeld(clientKey, this.now() - watch.startedAt);
      this.calls.delete(rec.id); this.clearOrphan(rec); clearTimeout(rec.gcTimer);
      return this.unwrap(rec);
    }
    this.detach(rec, outcome);
    return this.stub(rec, notice);
  }

  makeRecord(tool, args, signal, start) {
    const ac = new AbortController();
    const onAbort = () => { if (rec.attached) ac.abort(signal?.reason); };
    const rec = { id: this.newId(), tool: String(tool || ""), args, waitLike: isWaitLikeTool(tool, args), updateNonBlocking: isUpdateNonBlockingTool(tool, args), startedAt: this.now(), done: false, doneAt: 0, result: undefined, error: undefined, attached: true, ac, waiters: new Set(), orphanTimer: null, gcTimer: null,
      unlink: () => { try { signal?.removeEventListener?.("abort", onAbort); } catch {} } };
    if (signal?.aborted) ac.abort(signal.reason); else signal?.addEventListener?.("abort", onAbort, { once: true });
    rec.promise = Promise.resolve().then(() => start(ac.signal)).then(
      (r) => { rec.done = true; rec.doneAt = this.now(); rec.result = r; },
      (e) => { rec.done = true; rec.doneAt = this.now(); rec.error = e; }
    ).finally(() => {
      for (const w of [...rec.waiters]) { try { w(); } catch {} }
      this.clearOrphan(rec);
      if (this.calls.has(rec.id)) this.scheduleGc(rec);
    });
    return rec;
  }
  raceRecord(rec, limitMs, signal, watch) {
    if (rec.done) return Promise.resolve("done");
    return new Promise((resolve) => {
      let timer = null, settled = false;
      const finish = (why) => {
        if (settled) return; settled = true;
        if (timer) clearTimeout(timer);
        rec.waiters.delete(onDone);
        try { signal?.removeEventListener?.("abort", onAbort); } catch {}
        resolve(why);
      };
      const onDone = () => finish("done");
      const onAbort = () => finish("aborted");
      rec.waiters.add(onDone);
      if (Number.isFinite(limitMs)) { timer = setTimeout(() => finish("threshold"), Math.max(0, limitMs)); }
      signal?.addEventListener?.("abort", onAbort, { once: true });
      if (watch) watch.onDisconnect.push(() => finish("disconnect"));
      if (signal?.aborted) finish("aborted");
    });
  }
  detach(rec, why) {
    rec.attached = false;
    rec.unlink();
    rec.detachedFor = why;
    if (!this.calls.has(rec.id)) this.calls.set(rec.id, rec);
    if (rec.done) { this.scheduleGc(rec); return; }
    const { orphanMs } = this.cfg();
    // Only pure waits are given up when nobody comes back for them; commands and edits always run to the end.
    if (rec.waitLike && orphanMs > 0 && !rec.orphanTimer) {
      rec.orphanTimer = setTimeout(() => {
        rec.orphanTimer = null;
        if (rec.done || rec.attached) return;
        this.log(`[bridge-long-call] ${rec.tool} ${rec.id.slice(0, 13)} not collected within ${fmtSec(orphanMs)}s: wait aborted (no task is consumed)`);
        try { rec.ac.abort(new Error("LONG_CALL_ORPHANED")); } catch {}
      }, orphanMs);
      rec.orphanTimer.unref?.();
    }
  }
  clearOrphan(rec) { if (rec.orphanTimer) { clearTimeout(rec.orphanTimer); rec.orphanTimer = null; } }
  scheduleGc(rec) {
    clearTimeout(rec.gcTimer);
    rec.gcTimer = setTimeout(() => { if (this.calls.get(rec.id) === rec && !rec.attached) this.calls.delete(rec.id); }, this.cfg().resultRetentionMs);
    rec.gcTimer.unref?.();
  }
  unwrap(rec) {
    if (rec.error !== undefined) {
      const msg = rec.error instanceof Error ? rec.error.message : String(rec.error);
      return { isError: true, content: [{ type: "text", text: msg || "工具调用失败。" }] };
    }
    return rec.result;
  }
  stub(rec, notice) {
    const elapsed = this.now() - rec.startedAt;
    const next = `调用 wait_result(call_id="${rec.id}") 继续等待同一次调用`;
    const text = rec.waitLike
      ? `（等待新待办中，已等 ${fmtSec(elapsed)} 秒；为避开隧道超时先返回。立即${next}，新待办到达时在那里返回；也可以直接重新调用 task_queue(action="W")，不会丢失。）`
      : `CALL_STILL_RUNNING: ${rec.tool} 已运行 ${fmtSec(elapsed)} 秒仍在后台执行（为避开 Cloudflare 等隧道约 100 秒的 524 超时先返回，调用本身没有中断）。${next}拿结果（可选 wait_ms）；不要重复发起原调用。`;
    let out = { content: [{ type: "text", text }], structuredContent: { status: "running", call_id: rec.id, tool: rec.tool, elapsed_ms: elapsed, next_action: `wait_result(call_id="${rec.id}")` } };
    try {
      const n = typeof notice === "function" ? notice() : null;
      if (n?.text) {
        out = { content: [...out.content, { type: "text", text: n.text }], structuredContent: { ...out.structuredContent, ...(n.stopped ? { stopped_by_owner: true } : {}), ...(n.steer ? { duty_steer_requested: true } : {}), ...(n.guidance ? { duty_guidance: n.guidance } : {}) } };
      }
    } catch {}
    return out;
  }
}
