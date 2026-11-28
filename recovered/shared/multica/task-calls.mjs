// task-calls: tool-call history of one Bridge task card for the 任务 detail view.
// Live calls already carry activity.taskId; this module adds the durable part: the task's own toolEvents and the
// run records (runs.jsonl family). Attribution order, strongest first:
//   1. the record names the card (task_id from the session or the call's task_id argument);
//   2. the call's overview_session_id is the card's dialogue id;
//   3. the call came from an MCP session that wrote the card (owner / retired owners), newest card of that owner;
//   4. a one-shot (stateless) MCP call inside exactly one one-shot card's lifetime. Several cards open at that
//      moment means the call stays unattributed rather than guessed.
import fs from "node:fs";
import { readJsonlFamily } from "./core.mjs";
import { recordsFile } from "./run-records.mjs";

const STATELESS_OWNER = /^bridge:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVE = new Set(["running", "waiting_plan", "awaiting_user", "awaiting_sync"]);
const SLACK_MS = 5e3;
const SOFT_WINDOW_MS = 2 * 60 * 6e4;
const ONE_SHOT_MAX_CALLS = 3;
const MAX_ITEMS = 2000;

let cache = { key: "", rows: [] };
function statKey(file) { try { const s = fs.statSync(file); return s.size + ":" + s.mtimeMs; } catch { return "-"; } }
/** Run records sorted by start time; cached until the log changes. */
export function loadRunRecords(file = recordsFile()) {
  const key = file + "|" + statKey(file) + "|" + statKey(file + ".1");
  if (cache.key === key) return cache.rows;
  let rows = [];
  try { rows = readJsonlFamily(file); } catch { rows = []; }
  rows = rows.filter((r) => r && typeof r.tool === "string" && Number.isFinite(Date.parse(r.ts)));
  rows.forEach((r, i) => { r.__t = Date.parse(r.ts); r.__i = i; });
  rows.sort((a, b) => a.__t - b.__t || a.__i - b.__i);
  cache = { key, rows };
  return rows;
}

const str = (v) => typeof v === "string" && v.trim() ? v.trim() : "";

/** Map every run record to the task it belongs to (or nothing). Pure; exported for tests. */
export function attributeRecords(tasks, records, now = Date.now()) {
  const list = tasks.filter((t) => t && typeof t.id === "string");
  const byId = new Map(list.map((t) => [t.id, t]));
  const resolveId = (raw) => {
    const id = str(raw).toLowerCase();
    if (!id) return void 0;
    if (byId.has(id)) return id;
    if (id.length < 8) return void 0;
    const hits = list.filter((t) => t.id.startsWith(id));
    return hits.length === 1 ? hits[0].id : void 0;
  };
  const bySession = new Map();
  for (const t of list) for (const s of [t.overviewSessionId, ...(Array.isArray(t.overviewAliases) ? t.overviewAliases : [])]) {
    if (!str(s)) continue;
    if (!bySession.has(s)) bySession.set(s, []);
    bySession.get(s).push(t);
  }
  const byOwner = new Map();
  for (const t of list) for (const o of [t.owner, ...(Array.isArray(t.retiredOwners) ? t.retiredOwners : [])]) {
    if (!str(o)) continue;
    if (!byOwner.has(o)) byOwner.set(o, []);
    byOwner.get(o).push(t);
  }
  const calls = new Map();
  for (const r of records) calls.set(r.owner, (calls.get(r.owner) || 0) + 1);
  const oneShot = (owner) => STATELESS_OWNER.test(String(owner || "")) && (calls.get(owner) || 0) <= ONE_SHOT_MAX_CALLS;
  // Newest card created before t (with slack: the creating call starts just before the card exists).
  const newestBefore = (cands, t) => {
    let best;
    for (const c of cands) if (c.createdAt - SLACK_MS <= t && (!best || c.createdAt > best.createdAt)) best = c;
    return best ?? (cands.length === 1 ? cands[0] : void 0);
  };
  const windowTasks = list.filter((t) => !t.displayDeleted && oneShot(t.owner) && Number.isFinite(t.createdAt));
  const hardEnd = (t) => (Number(t.updatedAt) || t.createdAt) + SLACK_MS;
  const softEnd = (t) => ACTIVE.has(t.state) && !t.executionUnverified ? Math.min(now, (Number(t.updatedAt) || t.createdAt) + SOFT_WINDOW_MS) : hardEnd(t);
  const out = new Map();
  for (const r of records) {
    // bridge_batch sub-calls share their batch's attribution.
    if (r.parent) { const p = out.get(r.parent); if (p) out.set(r.id, p); continue; }
    const t = r.__t ?? Date.parse(r.ts);
    const args = r.args && typeof r.args === "object" && !Array.isArray(r.args) ? r.args : {};
    let hit, via;
    const explicit = resolveId(r.task_id) || resolveId(args.task_id);
    if (explicit) { hit = explicit; via = "task"; }
    if (!hit && str(args.overview_session_id) && bySession.has(args.overview_session_id)) {
      const c = newestBefore(bySession.get(args.overview_session_id), t);
      if (c) { hit = c.id; via = "session"; }
    }
    if (!hit && byOwner.has(r.owner)) {
      const c = newestBefore(byOwner.get(r.owner), t);
      if (c) { hit = c.id; via = "owner"; }
    }
    if (!hit && oneShot(r.owner)) {
      const inHard = windowTasks.filter((c) => c.createdAt - SLACK_MS <= t && t <= hardEnd(c));
      const inSoft = inHard.length ? inHard : windowTasks.filter((c) => c.createdAt - SLACK_MS <= t && t <= softEnd(c));
      if (inSoft.length === 1) { hit = inSoft[0].id; via = "time"; }
    }
    if (hit) out.set(r.id, { taskId: hit, via });
  }
  return out;
}

const isErrorStatus = (s) => s === "error" || s === "exception" || s === "denied" || s === "policy_denied";

/**
 * Call history of one task as activity-shaped rows (oldest first): its own toolEvents plus attributed run records,
 * one row per real call. `present(tool, args, text, isError)` builds the same presentation live rows use.
 */
export function taskCallHistory(taskId, tasks, records, { now = Date.now(), present, actor } = {}) {
  const task = tasks.find((t) => t?.id === taskId);
  if (!task) return [];
  const who = actor ?? (String(task.owner || "").startsWith("native-chat:") ? { kind: "local", id: "local", label: "OpenCode 智能体" } : { kind: "remote", id: "remote:" + String(task.clientLabel || "外部 MCP 客户端").toLowerCase(), label: task.clientLabel || "外部 MCP 客户端" });
  const assigned = attributeRecords(tasks, records, now);
  const rows = [];
  let seq = 0;
  for (const r of records) {
    if (assigned.get(r.id)?.taskId !== taskId) continue;
    const t = r.__t ?? Date.parse(r.ts);
    const isError = isErrorStatus(r.status);
    let args = r.args && typeof r.args === "object" ? r.args : {};
    if (r.tool === "bridge_batch") args = { count: Array.isArray(args.calls) ? args.calls.length : 0, continue_on_error: args.continue_on_error === true, parallel_readonly: args.parallel_readonly === true };
    let presentation;
    try { presentation = present?.(r.tool, args, typeof r.result === "string" ? r.result : "", isError); } catch { presentation = void 0; }
    rows.push({ t, tool: r.tool, status: isError ? "error" : "completed", durationMs: r.parent ? void 0 : Number(r.durationMs) || 0, presentation, message: isError ? str(r.error) || void 0 : void 0, via: assigned.get(r.id).via, sub: !!r.parent });
  }
  // The card's own tool events (live attribution, kept with the card) cover calls the run log does not have.
  for (const e of Array.isArray(task.toolEvents) ? task.toolEvents : []) {
    if (!e || typeof e.tool !== "string" || e.status === "progress" || e.outcome === "reported_progress_only") continue;
    const end = Number(e.at);
    const t = Number(e.start) || (Number.isFinite(end) ? end - (Number(e.durationMs) || 0) : NaN);
    if (!Number.isFinite(t)) continue;
    const twin = rows.find((x) => !x.matched && x.tool === e.tool && Math.abs(x.t - t) <= 3e3);
    if (twin) { twin.matched = true; continue; }
    const isError = isErrorStatus(e.status);
    rows.push({ t, tool: e.tool, status: isError ? "error" : "completed", durationMs: Number(e.durationMs) || 0, presentation: e.title ? { title: String(e.title) } : void 0, message: e.reason ? String(e.reason) : void 0, via: "card", matched: true });
  }
  rows.sort((a, b) => a.t - b.t);
  const kept = rows.slice(-MAX_ITEMS);
  return kept.map((x) => ({
    id: x.t * 1000 + (seq++ % 1000),
    at: new Date(x.t).toISOString(),
    tool: x.tool,
    status: x.status,
    ...(x.durationMs !== void 0 ? { durationMs: x.durationMs } : {}),
    ...(x.presentation ? { presentation: x.presentation } : {}),
    ...(x.message ? { message: x.message } : {}),
    actor: who,
    taskId,
    history: x.via
  }));
}
