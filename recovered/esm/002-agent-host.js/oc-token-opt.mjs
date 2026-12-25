// meow-borrow-20261125 item5: token optimisation for the native Chat agent runtime (ideas from MeowCode's README; own code).
//  a) read dedup: a read_files range that is already in the conversation, unchanged (same sha256 as now) and still
//     intact (not cleared, trimmed or spilled), is answered with a short note instead of the file text again.
//     The index is rebuilt from the conversation itself (tool calls + results replayed from saved history), so it
//     survives a restart and can never point at content the model no longer has.
//  b) after compaction: the summary gets the list of files changed in this conversation with net +/- lines.
//  c) tool output governance: superseded read_files results in older turns are cleared in cache-friendly steps
//     (the boundary moves every N turns and only when it frees enough tokens); oversized output keeps head+tail
//     (existing spill); an optional model-written digest of oversized output.
// All helpers are pure or read-only on disk; module-0029 decides when to call them.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const OC_TOKEN_OPT_DEFAULTS = { readDedup: true, changedFiles: true, staleDrop: true, staleDropMinTokens: 16e3, staleDropEveryTurns: 8, digest: false, digestMinChars: 4e4 };
const OC_COMPACTED_TOOL_PREFIX = "[Old tool result compacted to save context:";
const OC_CLEARED_MARKERS = ["[Old tool result cleared to save context:", OC_COMPACTED_TOOL_PREFIX, "[... tool result middle pruned ...]", "older tool context trimmed to save context", "\n\n[...]\n\n", "[superseded tool result cleared:", "Full formatted result stored at:"];
const OC_STALE_PREFIX = "[superseded tool result cleared:";

function ocTokenOptSettings(input2) {
  const raw = input2?.tokenOpt && typeof input2.tokenOpt === "object" ? input2.tokenOpt : {};
  const bool = (value, fallback) => typeof value === "boolean" ? value : fallback;
  const num = (value, fallback, min, max) => Number.isFinite(value) ? Math.min(max, Math.max(min, Math.floor(value))) : fallback;
  return {
    readDedup: bool(raw.readDedup, OC_TOKEN_OPT_DEFAULTS.readDedup),
    changedFiles: bool(raw.changedFiles, OC_TOKEN_OPT_DEFAULTS.changedFiles),
    staleDrop: bool(raw.staleDrop, OC_TOKEN_OPT_DEFAULTS.staleDrop),
    staleDropMinTokens: num(raw.staleDropMinTokens, OC_TOKEN_OPT_DEFAULTS.staleDropMinTokens, 500, 1e6),
    staleDropEveryTurns: num(raw.staleDropEveryTurns, OC_TOKEN_OPT_DEFAULTS.staleDropEveryTurns, 1, 50),
    digest: bool(raw.digest, OC_TOKEN_OPT_DEFAULTS.digest),
    digestMinChars: num(raw.digestMinChars, OC_TOKEN_OPT_DEFAULTS.digestMinChars, 4e3, 1e7)
  };
}

function ocContentText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => typeof part?.text === "string" ? part.text : "").join("\n");
  return "";
}

function ocIntact(text) {
  return !OC_CLEARED_MARKERS.some((marker) => text.includes(marker));
}

function ocParseArgs(raw) {
  try {
    return typeof raw === "string" ? JSON.parse(raw || "{}") : raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

/** tool_call_id -> { name, args, index } for every assistant tool call in the messages. */
function ocToolCallIndex(messages) {
  const map = new Map();
  messages.forEach((message, index) => {
    for (const call of Array.isArray(message?.tool_calls) ? message.tool_calls : []) {
      if (call?.id) map.set(call.id, { name: call?.function?.name, args: ocParseArgs(call?.function?.arguments), index });
    }
  });
  return map;
}

/** Number of real user turns up to (and including) messages[index]. */
function ocTurnAt(messages, index) {
  let turn = 0;
  for (let i = 1; i <= index && i < messages.length; i += 1) {
    const message = messages[i];
    if (message?.role !== "user") continue;
    const text = ocContentText(message.content);
    if (/^Visual content returned by tool/.test(text) || /^<(?:workspace_instructions|allde_checkpoint|summary)/.test(text.trim())) continue;
    turn += 1;
  }
  return Math.max(1, turn);
}

/** Parse the FILE blocks of a read_files result. */
function ocParseReadBlocks(text) {
  const blocks = [];
  for (const chunk of String(text ?? "").split("=== FILE BEGIN ===").slice(1)) {
    const body = chunk.split("=== FILE END ===")[0];
    const field = (name) => {
      const match = new RegExp(`^${name}: (.*)$`, "m").exec(body.split("--- CONTENT BEGIN ---")[0]);
      return match ? match[1].trim() : void 0;
    };
    let filePath = field("path");
    try {
      filePath = JSON.parse(filePath);
    } catch {}
    const range = /^(\d+)-(\d+|EOF)$/.exec(field("lines") ?? "");
    blocks.push({
      path: filePath,
      status: field("status"),
      start: range ? Number(range[1]) : void 0,
      end: range ? range[2] === "EOF" ? Number(field("total_lines")) : Number(range[2]) : void 0,
      total: Number(field("total_lines")),
      truncated: field("truncated") === "true",
      version: field("version"),
      complete: body.includes("--- CONTENT BEGIN ---") && body.includes("--- CONTENT END ---") && !/Oversized line content was truncated/.test(body)
    });
  }
  return blocks;
}

function ocResolve(root, p) {
  const value = String(p ?? "").trim().replace(/^\/([a-zA-Z])\//, "$1:/");
  if (!value) return "";
  return path.resolve(root || ".", value);
}

function ocKey(root, p) {
  const abs = ocResolve(root, p);
  return process.platform === "win32" ? abs.toLowerCase() : abs;
}

function ocFileVersion(abs, cache) {
  if (cache?.has(abs)) return cache.get(abs);
  let version = null;
  try {
    const stat = fs.statSync(abs);
    if (stat.isFile() && stat.size <= 32 * 1024 * 1024) version = `sha256:${crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex")}`;
  } catch {}
  cache?.set(abs, version);
  return version;
}

/**
 * a) Which requested files of a read_files call are already in the conversation, intact and unchanged.
 * Returns { hits: [{ path, lines, turn, version }], rest: [file requests still to read] }.
 */
function ocReadDedupPlan(messages, args, root) {
  const files = Array.isArray(args?.files) ? args.files : [];
  if (!files.length || !Array.isArray(messages) || messages.length < 3) return { hits: [], rest: files };
  const calls = ocToolCallIndex(messages);
  // newest first: path key -> [{ block, turn }]
  const seen = new Map();
  for (let index = messages.length - 1; index >= 1; index -= 1) {
    const message = messages[index];
    if (message?.role !== "tool") continue;
    const call = calls.get(message.tool_call_id);
    if (call?.name !== "read_files" && call?.name !== "bridge_batch") continue;
    const text = ocContentText(message.content);
    if (!text || !ocIntact(text)) continue;
    const turn = ocTurnAt(messages, index);
    for (const block of ocParseReadBlocks(text)) {
      if (block.status !== "success" || !block.complete || !block.version || !block.path) continue;
      const key = ocKey(root, block.path);
      if (!seen.has(key)) seen.set(key, []);
      seen.get(key).push({ block, turn });
    }
  }
  if (!seen.size) return { hits: [], rest: files };
  const versions = new Map();
  const hits = [];
  const rest = [];
  for (const request of files) {
    const key = ocKey(root, request?.path);
    const candidates = key ? seen.get(key) : void 0;
    let hit;
    if (candidates?.length) {
      const current = ocFileVersion(ocResolve(root, request.path), versions);
      for (const { block, turn } of candidates) {
        if (!current || block.version !== current) continue;
        const total = Number.isFinite(block.total) ? block.total : void 0;
        const wantStart = Number.isInteger(request.start_line) ? request.start_line : 1;
        const wantEnd = Number.isInteger(request.end_line) ? Math.min(request.end_line, total ?? request.end_line) : total;
        if (wantEnd === void 0 || block.start === void 0 || block.end === void 0) continue;
        // a whole-file request needs a whole-file read; a range needs a covering range
        if (!Number.isInteger(request.start_line) && !Number.isInteger(request.end_line) && (block.start !== 1 || block.end < (total ?? Infinity) || block.truncated)) continue;
        if (block.start <= wantStart && block.end >= wantEnd) {
          hit = { path: request.path, lines: `${wantStart}-${wantEnd}`, turn, version: current };
          break;
        }
      }
    }
    if (hit) hits.push(hit);
    else rest.push(request);
  }
  return { hits, rest };
}

function ocReadDedupNote(hits) {
  if (!hits.length) return "";
  return [
    `read_files: ${hits.length === 1 ? "this file is" : "these files are"} unchanged since you read ${hits.length === 1 ? "it" : "them"} earlier in this conversation; the content above is current, so it was not sent again:`,
    ...hits.map((hit) => `- ${hit.path} lines ${hit.lines}: unchanged, already read at turn ${hit.turn} (${hit.version.slice(0, 19)})`)
  ].join("\n");
}

function ocBatchReadDedupPlan(messages, batchArgs, root) {
  const calls = Array.isArray(batchArgs?.calls) ? batchArgs.calls : [];
  if (!calls.length || !Array.isArray(messages) || messages.length < 3) return { hits: [], calls };
  const allHits = [];
  const nextCalls = [];
  for (const item of calls) {
    const name = String(item?.tool ?? item?.name ?? "").trim();
    if (name !== "read_files") {
      nextCalls.push(item);
      continue;
    }
    const subArgs = ocParseArgs(item?.arguments ?? item?.args);
    const plan = ocReadDedupPlan(messages, subArgs, root);
    if (!plan.hits.length) {
      nextCalls.push(item);
      continue;
    }
    allHits.push(...plan.hits);
    if (plan.rest.length) {
      nextCalls.push({ ...item, arguments: { ...subArgs, files: plan.rest } });
    }
  }
  return { hits: allHits, calls: nextCalls };
}

/** b) Net +/- lines per file from successful apply_patch results (falls back to the patch text when the result is gone). */
function ocChangedFiles(messageLists) {
  const files = new Map();
  const note = (p, add, del, action) => {
    if (!p) return;
    const entry = files.get(p) ?? { path: p, add: 0, del: 0, actions: new Set() };
    entry.add += add;
    entry.del += del;
    if (action) entry.actions.add(action);
    files.set(p, entry);
  };
  for (const messages of messageLists) {
    if (!Array.isArray(messages)) continue;
    const calls = ocToolCallIndex(messages);
    for (const message of messages) {
      if (message?.role !== "tool") continue;
      const call = calls.get(message.tool_call_id);
      if (call?.name !== "apply_patch") continue;
      const text = ocContentText(message.content);
      if (/status: success/.test(text) && text.includes("--- FILE ---")) {
        for (const chunk of text.split("--- FILE ---").slice(1)) {
          const head = chunk.split("--- CANONICAL APPLIED DIFF ---")[0];
          const get = (name) => (new RegExp(`^${name}: (.*)$`, "m").exec(head) ?? [])[1]?.trim();
          let p = get("destination_path") ?? get("path");
          try { p = JSON.parse(p); } catch {}
          note(p, Number(get("additions")) || 0, Number(get("deletions")) || 0, get("action"));
        }
        continue;
      }
      // result cleared/spilled: count from the patch itself if the call did not visibly fail
      if (/^(?:apply_patch failed|PERMISSION_DENIED|BLOCKED_BY_HOOK|STALE)/.test(text) || /status: (?:error|failed)/.test(text)) continue;
      let current;
      for (const line of String(call.args?.patch ?? "").split(/\r?\n/)) {
        const directive = /^\*\*\* (Add File|Update File|Delete File|Move to): (.+)$/.exec(line);
        if (directive) {
          current = directive[2].trim();
          note(current, 0, 0, directive[1] === "Add File" ? "added" : directive[1] === "Delete File" ? "deleted" : directive[1] === "Move to" ? "moved" : "modified");
        } else if (current && line.startsWith("+") && !line.startsWith("+++")) note(current, 1, 0);
        else if (current && line.startsWith("-") && !line.startsWith("---")) note(current, 0, 1);
      }
    }
  }
  return [...files.values()];
}

function ocChangedFilesBlock(entries, maxFiles = 60) {
  if (!entries.length) return "";
  const sorted = [...entries].sort((a, b) => b.add + b.del - (a.add + a.del));
  const lines = sorted.slice(0, maxFiles).map((entry) => `- ${entry.path} +${entry.add}/-${entry.del}${entry.actions.size && !(entry.actions.size === 1 && entry.actions.has("modified")) ? ` (${[...entry.actions].join(", ")})` : ""}`);
  if (sorted.length > maxFiles) lines.push(`- … ${sorted.length - maxFiles} more files`);
  const add = entries.reduce((sum, entry) => sum + entry.add, 0);
  const del = entries.reduce((sum, entry) => sum + entry.del, 0);
  return `<changed_files>\nFiles changed in this conversation so far (net lines from applied patches; ${entries.length} files, +${add}/-${del}):\n${lines.join("\n")}\n</changed_files>`;
}

/** Replace an older <changed_files> block in a summary with the fresh one. */
function ocWithChangedFiles(summary, block) {
  const base = String(summary ?? "").replace(/\n*<changed_files>[\s\S]*?<\/changed_files>\n*/g, "\n\n").trim();
  return block ? `${base}\n\n${block}` : base;
}

/**
 * c) Clear superseded read_files results in older turns. Cache-friendly: only turns before a boundary that moves
 * every `everyTurns` turns are touched, supersession is judged with events before that boundary only, and nothing
 * happens unless it frees at least minTokens. Same input -> same output, so the prompt prefix only changes when the
 * boundary moves. Returns { count, freed }.
 */
function ocDropStaleToolResults(messages, uptoIndex, options = {}) {
  const everyTurns = options.everyTurns ?? 4;
  const minTokens = options.minTokens ?? 6e3;
  const estimate = options.estimate ?? ((text) => Math.ceil(String(text).length / 4));
  const end = Math.min(messages.length, uptoIndex > 0 ? uptoIndex : messages.length);
  const turnOf = [];
  let turn = 0;
  for (let index = 0; index < end; index += 1) {
    const message = messages[index];
    if (index > 0 && message?.role === "user" && !/^Visual content returned by tool/.test(ocContentText(message.content))) turn += 1;
    turnOf[index] = turn;
  }
  const boundary = Math.floor(turn / everyTurns) * everyTurns;
  if (boundary < 1) return { count: 0, freed: 0 };
  const calls = ocToolCallIndex(messages.slice(0, end));
  const root = options.root;
  // latest index (before the boundary) at which each file was edited or read in full again
  const lastTouch = new Map();
  for (let index = 1; index < end; index += 1) {
    if (turnOf[index] >= boundary) break;
    const message = messages[index];
    if (message?.role !== "tool") continue;
    const call = calls.get(message.tool_call_id);
    const text = ocContentText(message.content);
    if (call?.name === "apply_patch" && /status: success/.test(text)) {
      for (const match of String(call.args?.patch ?? "").matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) lastTouch.set(ocKey(root, match[1].trim()), { index, turn: turnOf[index], why: "edited" });
    } else if (call?.name === "bridge_batch") {
      for (const sub of Array.isArray(call.args?.calls) ? call.args.calls : []) {
        const subName = String(sub?.tool ?? sub?.name ?? "");
        const subArgs = ocParseArgs(sub?.arguments ?? sub?.args);
        if (subName === "apply_patch" && /status: success/.test(text)) {
          for (const match of String(subArgs?.patch ?? "").matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) lastTouch.set(ocKey(root, match[1].trim()), { index, turn: turnOf[index], why: "edited" });
        }
      }
      for (const block of ocParseReadBlocks(text)) if (block.status === "success" && block.path) {
        const key = ocKey(root, block.path);
        const prev = lastTouch.get(`read:${key}`);
        lastTouch.set(`read:${key}`, { index, turn: turnOf[index], start: block.start, end: block.end, prev });
      }
    } else if (call?.name === "read_files") {
      for (const block of ocParseReadBlocks(text)) if (block.status === "success" && block.path) {
        const key = ocKey(root, block.path);
        const prev = lastTouch.get(`read:${key}`);
        lastTouch.set(`read:${key}`, { index, turn: turnOf[index], start: block.start, end: block.end, prev });
      }
    }
  }
  const candidates = [];
  for (let index = 1; index < end; index += 1) {
    if (turnOf[index] >= boundary) break;
    const message = messages[index];
    if (message?.role !== "tool" || typeof message.content !== "string") continue;
    if (message.content.startsWith(OC_STALE_PREFIX) || message.content.startsWith(OC_COMPACTED_TOOL_PREFIX)) continue;
    const call = calls.get(message.tool_call_id);
    if (call?.name === "read_files") {
      const blocks = ocParseReadBlocks(message.content).filter((block) => block.status === "success" && block.path);
      if (!blocks.length) continue;
      const reasons = [];
      const allSuperseded = blocks.every((block) => {
        const key = ocKey(root, block.path);
        const edit = lastTouch.get(key);
        if (edit && edit.index > index) {
          reasons.push(`${block.path} edited at turn ${edit.turn}`);
          return true;
        }
        const read = lastTouch.get(`read:${key}`);
        if (read && read.index > index && read.start !== void 0 && block.start !== void 0 && read.start <= block.start && read.end >= block.end) {
          reasons.push(`${block.path} re-read at turn ${read.turn}`);
          return true;
        }
        return false;
      });
      if (allSuperseded) candidates.push({ kind: "read_files", message, reasons, turn: turnOf[index] });
      continue;
    }
    // microcompact-20261226: fold oversized old run_command / search_files / find_files outputs before boundary to prevent 100K+ shell-noise bloat while preserving prefix cache stability.
    if ((call?.name === "run_command" || call?.name === "allde_run_command" || call?.name === "search_files" || call?.name === "find_files") && message.content.length >= 2400) {
      candidates.push({ kind: "fold", toolName: call.name, message, turn: turnOf[index] });
    }
  }
  if (!candidates.length) return { count: 0, freed: 0 };
  let freed = 0;
  const replaced = candidates.map((entry) => {
    const { message, turn: t } = entry;
    let next;
    if (entry.kind === "read_files") {
      next = `${OC_STALE_PREFIX} read_files from turn ${t}; ${entry.reasons.slice(0, 4).join("; ")}. Re-read the file if you need it.]`;
    } else {
      const head = message.content.slice(0, 280).trimEnd();
      const tail = message.content.slice(-180).trimStart();
      next = `${OC_COMPACTED_TOOL_PREFIX} ${entry.toolName} from turn ${t}, originally ${message.content.length} chars; head/tail preserved]\n${head}\n...\n${tail}`;
    }
    freed += Math.max(0, estimate(message.content) - estimate(next));
    return { message, next };
  });
  if (freed < minTokens) return { count: 0, freed: 0 };
  for (const { message, next } of replaced) message.content = next;
  return { count: replaced.length, freed };
}

// Summaries describe past calls, never a new command. Do not copy code, command lines,
// file contents, transport padding, or arbitrary nested values into a summary.
const compactableCalls = new Set(["apply_patch", "write_files", "read_files", "search_files", "find_files", "list_directory", "run_command", "get_command_output", "get_diagnostics", "lsp", "bridge_batch"]);
const protectedCalls = /(?:ask_user|askQuestions|approv|permission|confirm|input_required|^skill$|^edit_context$)/i;
function mustKeepCall(c) {
  const name = c?.function?.name;
  if (!name || c.thought_signature || c.thoughtSignature || c.extra_content || protectedCalls.test(name)) return true;
  if (name !== "bridge_batch") return false;
  const batch = ocParseArgs(c.function.arguments)?.calls;
  return !Array.isArray(batch) || !batch.length || batch.some(sub => protectedCalls.test(sub?.tool ?? sub?.name ?? ""));
}
function shortCall(call, estimate) {
  const { name, arguments: raw } = call.function;
  if (!compactableCalls.has(name) || typeof raw !== "string" || raw.length < 768) return call;
  const args = ocParseArgs(raw);
  if (!args || !Object.keys(args).length || args._alldeHistory) return call;
  const note = { _alldeHistory: "Past call; payload omitted, not executable", chars: raw.length };
  const paths = new Set();
  const addPath = p => {
    if (paths.size < 5 && typeof p === "string" && p && !/[\r\n]/.test(p)) paths.add(p.slice(-140));
  };
  const describe = (tool, a) => {
    if (!a || typeof a !== "object") return;
    addPath(a.path ?? a.cwd);
    if (Array.isArray(a.files)) for (const file of a.files.slice(0, 5)) addPath(file?.path);
    if (tool === "apply_patch" && typeof a.patch === "string") {
      for (const match of a.patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) {
        addPath(match[1].trim());
        if (paths.size >= 5) break;
      }
    }
  };
  if (name === "bridge_batch") {
    if (!Array.isArray(args.calls) || !args.calls.length) return call;
    note.tools = args.calls.slice(0, 20).map(c => String(c?.tool ?? c?.name ?? "").slice(0, 48));
    for (const c of args.calls.slice(0, 20)) describe(c?.tool, ocParseArgs(c?.arguments ?? c?.args));
  } else describe(name, args);
  if (paths.size) note.paths = [...paths];
  const text = JSON.stringify(note);
  if (estimate(raw) - estimate(text) < 96) return call;
  return { ...call, function: { ...call.function, arguments: text } };
}

function shortResult(raw, name, minChars, keepHead, keepTail) {
  if (raw.length < minChars || [OC_COMPACTED_TOOL_PREFIX, OC_STALE_PREFIX, "[Old tool result cleared to save context:"].some(p => raw.startsWith(p))) return raw;
  const head = raw.slice(0, keepHead).trimEnd();
  const tail = raw.slice(-keepTail).trimStart();
  if (head.length + tail.length + 120 >= raw.length) return raw;
  const spill = raw.match(/\(Omitted\s+\d+\s+bytes\.\s+Full formatted result stored at:[^\n]+?\)(?=\s|$)/)?.[0];
  const ref = spill && !head.includes(spill) && !tail.includes(spill) ? `\n${spill}` : "";
  return `${OC_COMPACTED_TOOL_PREFIX} ${name} (${raw.length} chars)]\n${head}\n\n[… ${raw.length - head.length - tail.length} chars omitted …]\n\n${tail}${ref}`;
}

// Work on a disposable message view. Match locally, not by a global id map:
// providers can reuse ids in later turns. A parallel group is either complete or untouched.
function ocPruneOldToolOutputs(messages, options = {}) {
  if (!Array.isArray(messages) || messages.length < 4) return { count: 0, freed: 0 };
  const keepRecentTools = Math.max(1, Number.isInteger(options.keepRecentTools) ? options.keepRecentTools : 8);
  const stepQuant = Math.max(1, Number.isInteger(options.stepQuant) ? options.stepQuant : 8);
  const minChars = Math.max(400, Number.isInteger(options.minChars) ? options.minChars : 1600);
  const minTokens = Math.max(0, Number.isInteger(options.minTokens) ? options.minTokens : 10000);
  const keepHeadChars = Math.max(120, Number.isInteger(options.keepHeadChars) ? options.keepHeadChars : 500);
  const keepTailChars = Math.max(100, Number.isInteger(options.keepTailChars) ? options.keepTailChars : 350);
  const estimate = options.estimate ?? ((text) => Math.ceil(String(text).length / 4));

  const indexes = [];
  for (let i = 0; i < messages.length; i++) if (messages[i]?.role === "tool") indexes.push(i);
  const cutoff = Math.floor((indexes.length - keepRecentTools) / stepQuant) * stepQuant;
  if (cutoff <= 0) return { count: 0, freed: 0 };
  const end = indexes[cutoff - 1];
  const edits = [];
  let freed = 0, count = 0;
  for (let i = 0; i < end; i++) {
    const owner = messages[i], calls = owner?.tool_calls;
    if (owner?.role !== "assistant" || !Array.isArray(calls) || !calls.length || i + calls.length > end) continue;
    if (owner.anthropic_thinking?.length || owner.thought_signature || owner.thoughtSignature) continue;
    const results = new Map();
    for (let j = i + 1; j <= i + calls.length; j++) {
      const reply = messages[j];
      if (reply?.role !== "tool" || !reply.tool_call_id || typeof reply.content !== "string" || !reply.content ||
          /^(?:\(no result was recorded|PERMISSION_DENIED)|(?:^|\n)(?:status: (?:running|pending|awaiting_user)|waiting_for_input: true)/i.test(reply.content)) break;
      results.set(reply.tool_call_id, j);
    }
    if (results.size !== calls.length || messages[i + calls.length + 1]?.role === "tool" || new Set(calls.map(c => c?.id)).size !== calls.length) continue;
    if (calls.some(c => !results.has(c?.id) || mustKeepCall(c))) continue;
    const nextCalls = calls.map(call => {
      const index = results.get(call.id), reply = messages[index];
      const next = options.compactArgs === false ? call : shortCall(call, estimate);
      const text = shortResult(reply.content, call.function.name, minChars, keepHeadChars, keepTailChars);
      const saving = estimate(reply.content) - estimate(text);
      if (saving > 64) {
        edits.push([index, { ...reply, content: text }]);
        freed += saving;
      }
      if (next !== call) freed += estimate(call.function.arguments) - estimate(next.function.arguments);
      if (next !== call || saving > 64) count++;
      return next;
    });
    if (nextCalls.some((call, j) => call !== calls[j])) edits.push([i, { ...owner, tool_calls: nextCalls }]);
    i += calls.length;
  }
  if (!count || freed < minTokens) return { count: 0, freed: 0 };
  for (const [index, value] of edits) messages[index] = value;
  return { count, freed };
}

// Rolling pruning must not overwrite the executor's arguments, persisted replay,
// transcript, or interruption checkpoint. Explicit context edits supersede this view.
export function createToolPromptView() {
  const edits = new WeakMap();
  const project = message => {
    const edit = edits.get(message);
    return edit && edit.content === message.content && edit.calls === message.tool_calls ? edit.value : message;
  };
  function prune(messages, options) {
    const view = messages.map(project);
    const result = ocPruneOldToolOutputs(view, options);
    if (result.count) for (let i = 0; i < view.length; i++) {
      const original = messages[i];
      if (view[i] !== project(original)) edits.set(original, { content: original.content, calls: original.tool_calls, value: view[i] });
    }
    return result;
  }
  return { project, prune };
}

/** c) optional digest: the prompt that asks the model for a short digest of an oversized tool output. */
function ocDigestMessages(toolName, text, maxInputChars = 6e4) {
  const value = String(text ?? "");
  const clipped = value.length > maxInputChars ? `${value.slice(0, Math.floor(maxInputChars * 0.4))}\n[…]\n${value.slice(value.length - Math.floor(maxInputChars * 0.6))}` : value;
  return [
    { role: "system", content: "You compress tool output for another model. Keep every error, failing test, file path with line numbers, version/number that matters, and the final status. Drop progress noise and repetition. Reply with the digest only, at most 25 lines." },
    { role: "user", content: `Tool: ${toolName}\nOutput (${value.length} chars):\n${clipped}` }
  ];
}

export { OC_TOKEN_OPT_DEFAULTS, OC_STALE_PREFIX, OC_COMPACTED_TOOL_PREFIX, ocTokenOptSettings, ocToolCallIndex, ocTurnAt, ocParseReadBlocks, ocReadDedupPlan, ocBatchReadDedupPlan, ocReadDedupNote, ocChangedFiles, ocChangedFilesBlock, ocWithChangedFiles, ocDropStaleToolResults, ocPruneOldToolOutputs, ocDigestMessages };
