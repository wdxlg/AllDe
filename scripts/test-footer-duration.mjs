// allde-footer-duration-20261215 regression: every answer-complete footer shows the reply duration by default,
// the completion time (full YYYY-MM-DD HH:mm:ss) only on hover (title / workbench hover), and falls back to the time
// only when no duration is computable. Renders the real functions with fake data and a tiny fake DOM; runs nothing else.
// Run: node scripts/test-footer-duration.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8").replace(/\r\n/g, "\n");
let pass = 0, fail = 0;
const check = (name, cond, extra) => { if (cond) { pass++; console.log("ok  ", name); } else { fail++; console.log("FAIL", name, extra !== undefined ? JSON.stringify(extra) : ""); } };

// ---------- tiny fake DOM ----------
class FakeClassList { constructor(o) { this.o = o; this.s = new Set(); } add(...c) { c.forEach((x) => this.s.add(x)); } remove(...c) { c.forEach((x) => this.s.delete(x)); } toggle(c, f) { const on = f === undefined ? !this.s.has(c) : !!f; on ? this.s.add(c) : this.s.delete(c); return on; } contains(c) { return this.s.has(c); } }
class FakeEl {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.dataset = {}; this.style = {}; this.classList = new FakeClassList(this); this._text = ""; this.listeners = {}; }
  set className(v) { this.classList.s = new Set(String(v).split(/\s+/).filter(Boolean)); } get className() { return [...this.classList.s].join(" "); }
  set textContent(v) { this.children = []; this._text = String(v); } get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set title(v) { this.attrs.title = String(v); } get title() { return this.attrs.title ?? ""; }
  setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; }
  appendChild(c) { this.children.push(c); c.parentElement = this; return c; } append(...cs) { cs.forEach((c) => this.appendChild(typeof c === "string" ? Object.assign(new FakeEl("#text"), { _text: c }) : c)); }
  get childElementCount() { return this.children.filter((c) => c.tagName !== "#TEXT").length; }
  addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); }
  click() { (this.listeners.click || []).forEach((fn) => fn({ stopPropagation() {} })); }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  querySelector(sel) { const want = sel.replace(/^\./, ""); return this.all().find((c) => c.classList.contains(want)) || null; }
}
globalThis.document = { createElement: (t) => new FakeEl(t) };
const $h = (sel, attrs, ...kids) => { const [tag, ...cls] = sel.split("."); const e = new FakeEl(tag || "div"); cls.forEach((c) => e.classList.add(c)); if (attrs) for (const [k, v] of Object.entries(attrs)) if (v !== undefined) e.setAttribute(k, v); for (const k of kids) if (k !== undefined) e.append(k); return e; };
const append = (p, c) => p.appendChild(c);
const clearNode = (n) => { n.children = []; n._text = ""; };
const localize = (id, _n, a) => (id === 12391 ? `\u5B8C\u6210\u4E8E ${a}` : `\u7528\u65F6 ${a}`);

// ---------- source helpers ----------
function grabFn(src, name) { // brace-matched `function name(` ... `}`
  const i = src.indexOf("function " + name + "("); if (i < 0) throw new Error("missing function " + name);
  let d = 0, j = src.indexOf("{", i), q = null;
  for (let k = j; k < src.length; k++) { const ch = src[k];
    if (q) { if (ch === "\\") { k++; continue; } if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'" || ch === "`") { q = ch; continue; }
    if (ch === "{") d++; else if (ch === "}" && --d === 0) return src.slice(i, k + 1); }
  throw new Error("unbalanced " + name);
}
const grabLine = (src, re) => { const m = src.split("\n").find((l) => re.test(l)); if (!m) throw new Error("missing line " + re); return m; };

// fixed sample: completed 2026-12-15 22:15:01 local, took 23m50s
const DONE = new Date(2026, 11, 15, 22, 15, 1).getTime();
const FULL = "2026-12-15 22:15:01";

// ---------- 1. shared formatter (027 module-2211 / 018 module-2186) ----------
function loadFormatter(p) {
  const src = read(p).split("\n").filter((l) => !/^import /.test(l) && !/^export /.test(l)).join("\n");
  const fn = new Function("fromNow", "safeIntl", "language", "localize", src + "\nreturn { formatChatFullTimestamp, formatChatResponseFooterTiming, formatChatResponseElapsedTime, formatChatRequestTimestamp };");
  return fn((ts) => "REL", { DateTimeFormat: (l, o) => ({ value: new Intl.DateTimeFormat("zh-CN", o) }) }, "zh-CN", localize);
}
const fmt027 = loadFormatter("recovered/esm/027-workbench.desktop.main.js/module-2211.mjs");
const helperOf = (p) => { const s = read(p); return s.slice(s.indexOf("// allde-footer-duration-20261215"), s.indexOf("function formatChatResponseDetails(")); };
check("formatter: 027 and 018 copies identical", helperOf("recovered/esm/027-workbench.desktop.main.js/module-2211.mjs") === helperOf("recovered/esm/018-sessions.desktop.main.js/module-2186.mjs"));
{
  const f = fmt027;
  check("formatter: full timestamp", f.formatChatFullTimestamp(DONE) === FULL, f.formatChatFullTimestamp(DONE));
  check("formatter: full timestamp rejects NaN/0/neg/undefined", [NaN, 0, -1, undefined, null, "x"].every((v) => f.formatChatFullTimestamp(v) === undefined));
  const a = f.formatChatResponseFooterTiming(DONE, 1430000);
  check("formatter: duration by default", a.kind === "duration" && a.text === "\u7528\u65F6 23\u520650\u79D2" && a.hoverText === "\u5B8C\u6210\u4E8E " + FULL, a);
  check("formatter: hours", f.formatChatResponseFooterTiming(DONE, 3723000).text === "\u7528\u65F6 1\u5C0F\u65F62\u52063\u79D2");
  check("formatter: <1s rounds up to 1s", f.formatChatResponseFooterTiming(DONE, 400).text === "\u7528\u65F6 1\u79D2");
  check("formatter: usage durationMs fallback", f.formatChatResponseFooterTiming(DONE, undefined, 5000).text === "\u7528\u65F6 5\u79D2");
  const t = f.formatChatResponseFooterTiming(DONE, NaN);
  check("formatter: NaN elapsed falls back to time", t.kind === "time" && !t.text.startsWith("\u7528\u65F6") && t.hoverText === "\u5B8C\u6210\u4E8E " + FULL, t);
  check("formatter: negative elapsed falls back to time", f.formatChatResponseFooterTiming(DONE, -5, -1).kind === "time");
  check("formatter: duration without completion time", (() => { const r = f.formatChatResponseFooterTiming(undefined, 2000); return r.kind === "duration" && r.hoverText === undefined; })());
  check("formatter: nothing computable", f.formatChatResponseFooterTiming(undefined, undefined) === undefined);
}

// ---------- 2. renderChatResponseDetails (027 module-2372 / 018 module-2347) ----------
for (const [p, dollar] of [["recovered/esm/027-workbench.desktop.main.js/module-2372.mjs", "$55"], ["recovered/esm/018-sessions.desktop.main.js/module-2347.mjs", "$54"]]) {
  const tag = p.startsWith("recovered/esm/027") ? "027" : "018";
  const src = read(p);
  const render = new Function(dollar, "append", "clearNode", "localize", "formatChatResponseFooterTiming", grabFn(src, "renderChatResponseDetails") + "\nreturn renderChatResponseDetails;")($h, append, clearNode, localize, fmt027.formatChatResponseFooterTiming);
  let c = new FakeEl("div");
  let r = render(c, "GPT-X", DONE, 1430000, false, undefined);
  const el = c.querySelector(".chat-response-elapsed");
  check(tag + " render: shows 用时 23分50秒", el && el.textContent === "\u7528\u65F6 23\u520650\u79D2", c.textContent);
  check(tag + " render: clock time not shown by default", !c.querySelector(".chat-response-completed-at") && !c.textContent.includes("22:15"), c.textContent);
  check(tag + " render: hover text = full date+time", el && el.title === "\u5B8C\u6210\u4E8E " + FULL && r && r.element === el && r.hoverText === "\u5B8C\u6210\u4E8E " + FULL);
  check(tag + " render: details after separator", c.children.map((x) => x.className).join("|") === "chat-response-elapsed|chat-response-details-separator|chat-response-model-details");
  check(tag + " render: visible regardless of chat.verbose", !c.classList.contains("hidden"));
  c = new FakeEl("div"); r = render(c, undefined, DONE, undefined, false, undefined, 7000);
  check(tag + " render: usage durationMs fallback", c.querySelector(".chat-response-elapsed")?.textContent === "\u7528\u65F6 7\u79D2");
  c = new FakeEl("div"); r = render(c, undefined, DONE, NaN, false, undefined);
  const tm = c.querySelector(".chat-response-completed-at");
  check(tag + " render: no duration -> shows time, hover full", tm && !c.querySelector(".chat-response-elapsed") && tm.title === "\u5B8C\u6210\u4E8E " + FULL && r && r.element === tm, c.textContent);
  c = new FakeEl("div"); r = render(c, undefined, undefined, undefined, false, undefined);
  check(tag + " render: nothing -> hidden", c.classList.contains("hidden") && r === undefined);
  check(tag + " source: no hover flip, managed hover on duration", !/classList\.add\("chat-response-flip-active"\)/.test(src) && /setupManagedHover\(getDefaultHoverDelegate\("element"\), timingHover\.element, timingHover\.hoverText\)/.test(src) && /footerUsage\.durationMs/.test(src));
}

// ---------- 3. module-1193: persisted elapsedMs not derived from a synthetic completedAt ----------
for (const p of ["recovered/esm/027-workbench.desktop.main.js/module-1193.mjs", "recovered/esm/018-sessions.desktop.main.js/module-1193.mjs"])
  check("1193 guard " + p.split("/")[2], read(p).includes("this.completedAt && this._completionTimestamp !== void 0 ? Math.max(0, this.completedAt - this.confirmationAdjustedTimestamp.get())"));

// ---------- 4. web-remote footer (recovered/web-remote-ui/app.js) ----------
{
  const src = read("recovered/web-remote-ui/app.js");
  const body = [grabLine(src, /^  const el = \(tag, cls, text\)/), grabLine(src, /^  const RESP_TIME_FMT/), grabLine(src, /^  const RESP_FULL_FMT/), grabLine(src, /^  const dshRun = /), grabLine(src, /^  const dshTurn = /),
    grabFn(src, "relAgo"), grabFn(src, "wrFullTime"), grabFn(src, "wrFooterTiming"), grabFn(src, "respTimestamp"), grabFn(src, "usagePill"), grabFn(src, "footerToolbar")].join("\n");
  const api = new Function("viewToken", "copyText", "retryTurn", "runBranch", "uHasTokens", "uNum", "uCompact", "uExact", "uTps", "attachUsageHover",
    body + "\nreturn { footerToolbar, wrFooterTiming };")(() => 1, () => {}, () => {}, () => {}, (u) => !!u && u.total > 0, (v) => (typeof v === "number" && v > 0 ? v : 0), () => "7.9M", (v) => v + " tok", (v) => String(Math.round(v)), () => {});
  const usage = { total: 7.9e6, tps: 142, durationMs: 1430000, reportedSteps: 3 };
  let ft = api.footerToolbar({ at: DONE, elapsedMs: 1430000, model: "M", usage }, "x", null, false, "t1");
  let fd = ft.querySelector(".chat-footer-details");
  const du = fd.querySelector(".chat-response-elapsed");
  check("web-remote: shows 用时 23分50秒", du && du.textContent === "\u7528\u65F6 23\u520650\u79D2", fd.textContent);
  check("web-remote: time hidden by default, title has full time", !fd.querySelector(".chat-response-completed-at") && !fd.textContent.includes("22:15") && du.title === "\u5B8C\u6210\u4E8E " + FULL, fd.textContent);
  check("web-remote: usage + tok/s kept, duration not repeated", fd.textContent.includes("\u7528\u91CF 7.9M tok") && fd.textContent.includes("142 tok/s") && fd.textContent.split("23\u520650\u79D2").length === 2, fd.textContent);
  du.click();
  check("web-remote: tap shows the time (phones have no hover)", du.textContent === FULL);
  du.click();
  check("web-remote: tap again back to duration", du.textContent === "\u7528\u65F6 23\u520650\u79D2");
  ft = api.footerToolbar({ at: DONE, elapsedMs: undefined, usage: { total: 0, durationMs: 9000 } }, "x", null, false, "t2");
  check("web-remote: usage durationMs fallback (unreported tokens)", ft.querySelector(".chat-response-elapsed")?.textContent === "\u7528\u65F6 9\u79D2" && ft.querySelector(".chat-footer-details").textContent.split("9\u79D2").length === 2);
  ft = api.footerToolbar({ at: DONE, elapsedMs: NaN }, "x", null, false, "t3");
  const wtm = ft.querySelector(".chat-response-completed-at");
  check("web-remote: no duration -> time with full-time title", wtm && wtm.title === "\u5B8C\u6210\u4E8E " + FULL && !ft.querySelector(".chat-response-elapsed"));
  check("web-remote: no hover flip left", !/chat-response-flip-active/.test(grabFn(src, "footerToolbar")));
}
{ // generated module is in sync with app.js
  const mod = await import(pathToFileURL(path.join(root, "recovered/esm/000-extension.js/web-remote-ui.mjs")).href);
  check("web-remote-ui.mjs regenerated from app.js", mod.OC_WEB_REMOTE_UI["app.js"] === read("recovered/web-remote-ui/app.js"));
}

// ---------- 5. collaboration webview (media/task-workbench/collaboration.js) ----------
{
  const src = read("recovered/standalone/resources/app/extensions/allde/media/task-workbench/collaboration.js");
  const body = [grabFn(src, "el"), grabLine(src, /^  const dshDur=/), grabLine(src, /^  const turnDur=/), grabLine(src, /^  const tcFullTime=/), grabLine(src, /^  const tcReplyMs=/), grabFn(src, "tcReplyMeta")].join("\n");
  const { tcReplyMeta } = new Function(body + "\nreturn { tcReplyMeta };")();
  let out = tcReplyMeta({ time: DONE, replyMs: 1430000 }, false);
  check("collab head: only 用时, hover full time", out.length === 1 && out[0].textContent === "\u7528\u65F6 23\u520650\u79D2" && out[0].title === "\u5B8C\u6210\u4E8E " + FULL && !out[0].classList.contains("tc-msg-time"), out.map((x) => x.textContent));
  out = tcReplyMeta({ time: new Date(DONE).toISOString(), replyMs: 61000 }, true);
  check("collab grouped foot: 用时 with title (ISO time)", out.length === 1 && out[0].textContent === "\u7528\u65F6 1\u52061\u79D2" && out[0].title === "\u5B8C\u6210\u4E8E " + FULL && out[0].classList.contains("tc-msg-foot"));
  out = tcReplyMeta({ time: DONE }, false);
  check("collab: no replyMs -> time shown, title full", out.length === 1 && out[0].classList.contains("tc-msg-time") && out[0].title === FULL);
  check("collab: NaN replyMs -> time", tcReplyMeta({ time: DONE, replyMs: NaN }, false)[0]?.classList.contains("tc-msg-time"));
  check("collab: grouped foot without replyMs -> nothing", tcReplyMeta({ time: DONE }, true).length === 0);
  check("collab: drawChat uses tcReplyMeta", src.includes("head.append(...tcReplyMeta(m,false))") && src.includes("col.append(...tcReplyMeta(m,true))") && !src.includes("'用时 '+turnDur(m.replyMs)"));
}

// ---------- 6. Agents view tooltip ----------
check("agents view: tooltip carries 完成于 full time", /\\n\u5B8C\u6210\u4E8E \$\{endedText\}/.test(read("recovered/esm/000-extension.js/agent-extras.mjs")));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
