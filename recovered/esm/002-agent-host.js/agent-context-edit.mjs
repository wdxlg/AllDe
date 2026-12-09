// context-edit-20261210: 模型自己编辑上下文（「权限」菜单「上下文编辑」开关，设置 allde.chat.contextEditing）。
// 参照 Microsoft Freehand（arXiv:2612.02442）/ dsh-freehand：上下文里的每条消息都有编号，模型用 edit_context
// 列出编号与大小，把用不上的工具输出、过长的推理过程裁掉，或把一段已经做完的工作换成一段自己写的摘要。
// - 本轮产生的消息直接改，随本轮的重放记录（alldeReplay）一起保存；
// - 以前轮次的消息带有 __ocRef（重放记录的 key + 下标），改动记进本轮 replay.contextEdits，以后每轮开局按顺序重新应用。
// - 工具调用和它的结果始终成对；系统提示、工作区指令、本轮用户消息和发起编辑的这一步不能改。
import { contextMessageTokens, contextMessagesTokens, contextTextOf, isPermanentPrefixMessage, isCheckpointSummaryMessage } from "./agent-context.mjs";

var CONTEXT_EDIT_TOOL_NAME = "edit_context";
var OC_PRUNED_PREFIX = "[pruned by edit_context]";
var OC_CONDENSED_PREFIX = "[Condensed earlier context, written by the assistant with edit_context]";

function contextEditToolDefinition() {
  return {
    name: CONTEXT_EDIT_TOOL_NAME,
    alwaysLoad: true,
    description: [
      "Edit your own conversation context to keep it small and relevant. Every message you see (earlier turns included) has an id such as c12.",
      "action=list shows each message's id, role, tool name, approximate tokens and a short preview (use min_tokens to show only big ones).",
      "action=prune replaces the listed messages with a one-line note: a tool result keeps its pairing with its call and becomes the note; an assistant message keeps its tool calls but loses its text, reasoning and bulky arguments.",
      "action=collapse replaces a contiguous span (from..to, inclusive) with one summary you write in text; the span must contain whole tool call/result pairs.",
      "Write notes and summaries so you will not need the original again (key facts, paths, numbers, decisions, what is still open).",
      "Edits apply from your next model call and persist in later turns. Every edit invalidates the prompt cache after the edited point, so edit rarely, in one batch, and mostly old bulky outputs (logs, large reads, search dumps) you no longer need.",
      "The system prompt, workspace instructions, the user's current message and your current step cannot be edited."
    ].join(" "),
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "prune", "collapse"], description: "list, prune or collapse" },
        ids: { type: "array", items: { type: "string" }, description: "prune: message ids from the latest list, e.g. [\"c4\",\"c5\"]" },
        from: { type: "string", description: "collapse: first message id of the span" },
        to: { type: "string", description: "collapse: last message id of the span (inclusive)" },
        text: { type: "string", description: "prune: the note that replaces each message (optional); collapse: the summary that replaces the span (required)" },
        min_tokens: { type: "integer", description: "list: only show messages at least this large (default 0)" }
      },
      required: ["action"],
      additionalProperties: false
    }
  };
}

function contextEditInstructions() {
  return [
    "Context editing is enabled (edit_context). Your context is your working memory and you pay for every token of it on every call: when it holds bulky material you no longer need (old logs, long file reads, search dumps, finished sub-tasks), prune or collapse it with edit_context, in one batch.",
    "Do not edit context for its own sake on short tasks, never drop facts you still need, and keep the user's instructions intact."
  ].join(" ");
}

function ocTag(message, key, index) {
  if (!message || typeof message !== "object" || !key) return;
  try {
    Object.defineProperty(message, "__ocRef", { value: { k: key, s: index }, enumerable: false, configurable: true, writable: true });
  } catch {
  }
}

function ocShortJson(value, max = 160) {
  const text = typeof value === "string" ? value : JSON.stringify(value ?? "");
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

// 以前轮次的改动：按保存顺序应用到历史条目（重放数组先复制，避免改动调用方的对象）
function applyPersistedContextEdits(history) {
  if (!Array.isArray(history) || !history.length) return 0;
  const byKey = new Map();
  for (let index = 0; index < history.length; index += 1) {
    const item = history[index];
    if (item?.role === "assistant" && typeof item.turnKey === "string" && item.turnKey) {
      byKey.set(item.turnKey, { item, user: history[index - 1]?.role === "user" ? history[index - 1] : void 0 });
    }
  }
  const edits = [];
  for (const item of history) if (item?.role === "assistant" && Array.isArray(item.contextEdits)) edits.push(...item.contextEdits);
  if (!edits.length) return 0;
  const cloned = new Set();
  const replayOf = (entry) => {
    if (!Array.isArray(entry.item.replay)) return void 0;
    if (!cloned.has(entry.item)) {
      entry.item.replay = entry.item.replay.map((message) => message && typeof message === "object" ? { ...message, ...Array.isArray(message.tool_calls) ? { tool_calls: message.tool_calls.map((call) => ({ ...call, function: { ...call?.function } })) } : {} } : message);
      cloned.add(entry.item);
    }
    return entry.item.replay;
  };
  let applied = 0;
  for (const edit of edits) {
    const entry = edit && typeof edit === "object" ? byKey.get(edit.k) : void 0;
    if (!entry) continue;
    if (edit.s === -1) {
      if (!entry.user) continue;
      if (edit.op === "drop") {
        entry.user.content = "";
        entry.user.replayUser = "";
        entry.user.images = void 0;
      } else if (edit.op === "replace" || edit.op === "prune") {
        entry.user.content = String(edit.text ?? "");
        entry.user.replayUser = "";
        entry.user.images = void 0;
      }
      applied += 1;
      continue;
    }
    const replay = replayOf(entry);
    if (!replay || !Number.isInteger(edit.s) || edit.s < 0 || edit.s >= replay.length) continue;
    const target = replay[edit.s];
    if (!target || typeof target !== "object") continue;
    if (edit.op === "drop") replay[edit.s] = { ...target, __ocDropped: true };
    else if (edit.op === "prune") replay[edit.s] = prunedCopy(target, edit.text);
    else if (edit.op === "replace") replay[edit.s] = { role: "user", content: String(edit.text ?? "") };
    else continue;
    applied += 1;
  }
  // 被删的条目留作标记（sanitizeReplayMessages 跳过），保持下标与保存时一致，后面的改动和本轮的编号都按原下标
  for (const item of cloned) {
    if (item.replay.every((message) => !message || message.__ocDropped)) {
      item.replay = void 0;
      item.content = "";
    }
  }
  return applied;
}

// 用户条目的编号借用紧随其后的助手条目的 key（下标 -1）
function tagHistoryUsers(history) {
  if (!Array.isArray(history)) return;
  for (let index = 0; index + 1 < history.length; index += 1) {
    const item = history[index];
    const next = history[index + 1];
    if (item?.role === "user" && next?.role === "assistant" && typeof next.turnKey === "string" && next.turnKey) {
      try {
        Object.defineProperty(item, "__ocUserKey", { value: next.turnKey, enumerable: false, configurable: true, writable: true });
      } catch {
      }
    }
  }
}

function prunedCopy(message, note) {
  const text = `${OC_PRUNED_PREFIX}${note ? ` ${String(note).trim()}` : ""}`;
  if (message.role === "tool") return { role: "tool", tool_call_id: message.tool_call_id, content: text };
  if (message.role === "assistant") {
    const calls = Array.isArray(message.tool_calls) ? message.tool_calls.map((call) => {
      const args = typeof call?.function?.arguments === "string" ? call.function.arguments : JSON.stringify(call?.function?.arguments ?? {});
      return { ...call, function: { ...call.function, arguments: args.length > 400 ? JSON.stringify({ _pruned: true }) : args } };
    }) : void 0;
    return { role: "assistant", content: text, ...calls?.length ? { tool_calls: calls } : {} };
  }
  return { role: "user", content: text };
}

function createContextEditor({ messages, cs, contextWindow }) {
  const ids = /* @__PURE__ */ new WeakMap();
  let nextId = 1;
  const persisted = [];
  const idOf = (message) => {
    let id = ids.get(message);
    if (!id) {
      id = `c${nextId++}`;
      ids.set(message, id);
    }
    return id;
  };
  const lastAssistantIndex = () => {
    for (let index = messages.length - 1; index >= 0; index -= 1) if (messages[index]?.role === "assistant") return index;
    return messages.length;
  };
  const protectedReason = (message, index) => {
    if (message?.role === "system") return "system prompt";
    if (isPermanentPrefixMessage(message)) return "workspace instructions";
    if (message === cs.turnUserMessage) return "the user's current message";
    if (index >= lastAssistantIndex()) return "your current step";
    if (isCheckpointSummaryMessage(message)) return "context checkpoint summary";
    return "";
  };
  const roleLabel = (message) => {
    if (message.role === "tool") {
      const call = findCallFor(message.tool_call_id);
      return `tool:${call?.function?.name ?? "?"}`;
    }
    if (message.role === "assistant" && Array.isArray(message.tool_calls) && message.tool_calls.length) return `assistant+${message.tool_calls.map((call) => call?.function?.name ?? "?").join(",")}`;
    return message.role;
  };
  const findCallFor = (callId) => {
    for (const message of messages) {
      if (message?.role !== "assistant" || !Array.isArray(message.tool_calls)) continue;
      const call = message.tool_calls.find((item) => item?.id === callId);
      if (call) return call;
    }
    return void 0;
  };
  const previewOf = (message) => {
    const text = message.role === "assistant" && !contextTextOf(message.content).trim() && Array.isArray(message.tool_calls) ? message.tool_calls.map((call) => ocShortJson(call?.function?.arguments, 80)).join(" | ") : contextTextOf(message.content);
    return text.replace(/\s+/g, " ").trim().slice(0, 90);
  };
  const tokens = () => {
    try {
      return contextMessagesTokens(messages);
    } catch {
      return 0;
    }
  };
  const meterLine = () => {
    const used = tokens();
    const window = Number(contextWindow) > 0 ? Number(contextWindow) : 0;
    return `Context now ≈ ${used.toLocaleString("en-US")} tokens${window ? ` (${(used / window * 100).toFixed(1)}% of ${window.toLocaleString("en-US")})` : ""}.`;
  };
  const resolve = (id) => {
    const wanted = String(id ?? "").trim();
    for (let index = 0; index < messages.length; index += 1) if (ids.get(messages[index]) === wanted) return index;
    return -1;
  };
  const record = (message, op, text) => {
    const ref = message?.__ocRef;
    if (ref && typeof ref.k === "string") persisted.push({ op, k: ref.k, s: ref.s, ...text !== void 0 ? { text } : {} });
  };
  const list = (args) => {
    const min = Number.isInteger(args?.min_tokens) && args.min_tokens > 0 ? args.min_tokens : 0;
    const rows = [];
    for (let index = 0; index < messages.length; index += 1) {
      const message = messages[index];
      if (!message || message.role === "system") continue;
      const size = contextMessageTokens(message);
      if (size < min) continue;
      const lock = protectedReason(message, index);
      rows.push(`${idOf(message)}\t${roleLabel(message)}\t~${size}\t${lock ? `[locked: ${lock}] ` : ""}${previewOf(message)}`);
    }
    const shown = rows.length > 400 ? [...rows.slice(0, 200), `… ${rows.length - 400} rows omitted …`, ...rows.slice(-200)] : rows;
    return [meterLine(), "id\trole\ttokens\tpreview", ...shown].join("\n");
  };
  const prune = (args) => {
    const wanted = Array.isArray(args?.ids) ? args.ids.map(String) : [];
    if (!wanted.length) return { error: "prune needs ids from action=list." };
    const note = typeof args?.text === "string" ? args.text.trim().slice(0, 2e3) : "";
    const before = tokens();
    const done = [];
    const refused = [];
    for (const id of wanted) {
      const index = resolve(id);
      if (index < 0) {
        refused.push(`${id}: unknown id (call action=list again)`);
        continue;
      }
      const message = messages[index];
      const lock = protectedReason(message, index);
      if (lock) {
        refused.push(`${id}: ${lock} cannot be edited`);
        continue;
      }
      const replacement = prunedCopy(message, note);
      for (const key of Object.keys(message)) delete message[key];
      Object.assign(message, replacement);
      record(message, "prune", note || void 0);
      done.push(id);
    }
    return { text: [`Pruned ${done.length} message(s)${done.length ? `: ${done.join(", ")}` : ""}.`, ...refused.length ? [`Refused: ${refused.join("; ")}`] : [], `Context ${before.toLocaleString("en-US")} → ${tokens().toLocaleString("en-US")} tokens.`].join("\n"), error: done.length ? void 0 : "nothing was pruned" };
  };
  const collapse = (args) => {
    const start = resolve(args?.from);
    const end = resolve(args?.to);
    const text = typeof args?.text === "string" ? args.text.trim() : "";
    if (start < 0 || end < 0) return { error: "collapse needs from and to ids from the latest action=list." };
    if (end < start) return { error: "from must come before to." };
    if (!text) return { error: "collapse needs text: the summary that replaces the span." };
    for (let index = start; index <= end; index += 1) {
      const lock = protectedReason(messages[index], index);
      if (lock) return { error: `the span includes ${idOf(messages[index])} (${lock}), which cannot be edited.` };
    }
    // 成对检查：范围里的工具结果，其调用必须也在范围里；范围里的工具调用，其结果必须也在范围里
    const span = messages.slice(start, end + 1);
    const callIds = new Set(span.flatMap((message) => message.role === "assistant" && Array.isArray(message.tool_calls) ? message.tool_calls.map((call) => call?.id) : []));
    for (const message of span) if (message.role === "tool" && !callIds.has(message.tool_call_id)) return { error: `the span starts in the middle of a tool exchange: ${idOf(message)} is the result of a call before ${idOf(messages[start])}. Start the span at that call.` };
    for (let index = end + 1; index < messages.length; index += 1) {
      const message = messages[index];
      if (message?.role !== "tool") break;
      if (callIds.has(message.tool_call_id)) return { error: `the span ends in the middle of a tool exchange: ${idOf(message)} is a result of a call inside the span. End the span at the last result.` };
    }
    const before = tokens();
    const summary = { role: "user", content: `${OC_CONDENSED_PREFIX}\n${text}` };
    // 范围不会跨过本轮用户消息（它被锁定），所以要么全是以前轮次、要么全是本轮。
    // 以前轮次：摘要记在范围里第一条有记录的消息上，其余有记录的消息记 drop；本轮：随本轮重放保存。
    const tagged = span.filter((message) => message.__ocRef);
    if (tagged.length) {
      record(tagged[0], "replace", summary.content);
      for (const message of tagged.slice(1)) record(message, "drop");
    }
    messages.splice(start, end - start + 1, summary);
    if (tagged.length) ocTag(summary, tagged[0].__ocRef.k, tagged[0].__ocRef.s);
    return { text: `Collapsed ${span.length} message(s) (${args.from}..${args.to}) into ${idOf(summary)}. Context ${before.toLocaleString("en-US")} → ${tokens().toLocaleString("en-US")} tokens.` };
  };
  const run = (args) => {
    const action = typeof args?.action === "string" ? args.action : "";
    try {
      if (action === "list") return { isError: false, text: list(args) };
      const result = action === "prune" ? prune(args) : action === "collapse" ? collapse(args) : { error: "action must be list, prune or collapse." };
      if (result.error && !result.text) return { isError: true, text: `edit_context: ${result.error}` };
      return { isError: Boolean(result.error), text: result.text ?? "" };
    } catch (error) {
      return { isError: true, text: `edit_context failed: ${error instanceof Error ? error.message : String(error)}` };
    }
  };
  // 上下文过半前提醒一次，之后每再涨约 15% 窗口提醒一次（只在一批工具结果之后，附在最后一个结果末尾）
  let lastNudgeTokens = 0;
  const meterNudge = () => {
    const window = Number(contextWindow) > 0 ? Number(contextWindow) : 0;
    if (!window) return "";
    const used = tokens();
    if (used < window * 0.35 || used - lastNudgeTokens < window * 0.15) return "";
    lastNudgeTokens = used;
    return `context meter: ${meterLine()} If parts of it are no longer needed, prune or collapse them with edit_context (one batch).`;
  };
  return { run, persistedEdits: () => persisted.slice(), meterLine, meterNudge };
}

export { tagHistoryUsers, CONTEXT_EDIT_TOOL_NAME, contextEditToolDefinition, contextEditInstructions, createContextEditor, applyPersistedContextEdits, ocTag };
