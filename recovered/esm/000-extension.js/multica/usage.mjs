// Item 8 — usage: call counts and estimated tokens per task and per model (model = overview_model the dialogue
// reported on its task card; "unknown" otherwise). Estimate: ASCII chars / 4 + other chars × 1 (CJK ≈ 1 token).
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { statePath, readJson, writeJsonAtomic, resultText, nowIso } from "./core.mjs";

const file = () => statePath("usage", "usage.json");
const SAMPLE_THRESHOLD = 32768;
const SAMPLE_POINTS = 8192;

export function estimateTokens(s) {
  const str = typeof s === "string" ? s : JSON.stringify(s ?? "");
  const len = str.length;
  if (len === 0) return 0;
  let ascii = 0, other = 0;
  if (len <= SAMPLE_THRESHOLD) {
    for (let i = 0; i < len; i++) {
      if (str.charCodeAt(i) < 128) ascii++;
      else other++;
    }
    return Math.ceil(ascii / 4) + other;
  }
  const step = len / SAMPLE_POINTS;
  for (let k = 0; k < SAMPLE_POINTS; k++) {
    if (str.charCodeAt(Math.floor(k * step)) < 128) ascii++;
    else other++;
  }
  const scale = len / SAMPLE_POINTS;
  return Math.ceil((ascii * scale) / 4) + Math.round(other * scale);
}
const bump = (bucket, key, inTok, outTok, tool) => {
  const b = (bucket[key] ??= { calls: 0, inTokens: 0, outTokens: 0, byTool: {} });
  b.calls++; b.inTokens += inTok; b.outTokens += outTok; b.byTool[tool] = (b.byTool[tool] ?? 0) + 1; b.last = nowIso();
};

let memCache = { file: null, db: null, dirty: false };
let flushTimer = null;
let flushing = false;
let flushAgain = false;

function loadDbCached(targetFile) {
  if (memCache.file === targetFile && memCache.db) return memCache.db;
  const db = readJson(targetFile, { since: nowIso(), total: { calls: 0, inTokens: 0, outTokens: 0, byTool: {} }, byTask: {}, byModel: {} });
  memCache = { file: targetFile, db, dirty: false };
  return db;
}

export function flushUsageSync() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (!memCache.dirty || !memCache.file || !memCache.db) return;
  try {
    writeJsonAtomic(memCache.file, memCache.db);
    memCache.dirty = false;
  } catch {}
}

async function flushUsageAsync() {
  if (flushing) { flushAgain = true; return; }
  if (!memCache.dirty || !memCache.file || !memCache.db) return;
  flushing = true;
  const targetFile = memCache.file;
  const snapshot = JSON.stringify(memCache.db);
  memCache.dirty = false;
  try {
    await fsp.mkdir(path.dirname(targetFile), { recursive: true });
    const tmp = `${targetFile}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    await fsp.writeFile(tmp, snapshot + "\n", "utf8");
    await fsp.rename(tmp, targetFile);
  } catch {
    memCache.dirty = true;
  } finally {
    flushing = false;
    if (flushAgain || memCache.dirty) {
      flushAgain = false;
      scheduleUsageFlush();
    }
  }
}

function scheduleUsageFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushUsageAsync();
  }, 1500);
  flushTimer.unref?.();
}

try { process.once("exit", flushUsageSync); } catch {}

export function recordUsage(ctx) {
  const targetFile = file();
  const db = loadDbCached(targetFile);
  const top = ctx.calls[0];
  const inTok = estimateTokens(top.args), outTok = estimateTokens(top.result ? resultText(top.result) : "");
  const task = ctx.session?.taskId ?? "(no-task)", model = ctx.session?.model ?? "unknown";
  db.total.calls++; db.total.inTokens += inTok; db.total.outTokens += outTok; db.total.byTool[top.tool] = (db.total.byTool[top.tool] ?? 0) + 1;
  bump(db.byTask, task, inTok, outTok, top.tool);
  bump(db.byModel, model, inTok, outTok, top.tool);
  for (const c of ctx.calls.slice(1)) { db.byTask[task].byTool[c.tool] = (db.byTask[task].byTool[c.tool] ?? 0) + 1; }
  memCache.dirty = true;
  scheduleUsageFlush();
}
export const usageFeature = {
  id: "usage",
  after(ctx) { if (ctx.config.usage?.enabled) recordUsage(ctx); },
  actions: {
    usage_report: (a) => {
      const targetFile = file();
      const db = memCache.file === targetFile && memCache.db ? memCache.db : readJson(targetFile, null);
      if (!db) return { empty: true };
      if (a.task_id) return { task_id: a.task_id, usage: db.byTask[a.task_id] ?? null };
      if (a.model) return { model: a.model, usage: db.byModel[a.model] ?? null };
      return { ...db, note: "token 为估算值（ASCII/4 + 非 ASCII×1），只统计经 Bridge 的工具调用往返文本，不含模型自身推理" };
    }
  }
};
