// split-0029-step08: 从 runOpenAICompatibleAgent 拆出的「本轮开局」：在调用方给的空 messages 数组里放入系统提示、
// 按上下文设置选取或驱逐历史（含已保存的压缩检查点恢复），最后放入当前用户消息；以及用户插话时的让出结果。
// 压缩状态写入 env.cs（与 agent-compaction 共享同一对象）；module-0029 的本地常量与函数经 deps 传入，避免循环依赖。
import { estimatedTokens, contextMessagesTokens, contextMessageTokens, contextHistoryItemTokens, contextTextOf, isContextImagePart, isDutyModelInput, WORKSPACE_INSTRUCTIONS_OPEN, ocStripTextToolCalls } from "./agent-context.mjs";
import { applyPersistedContextEdits, tagHistoryUsers, ocTag } from "./agent-context-edit.mjs"; // ctxedit-20261210:import
import { recognizeProvider } from "./provider-catalog.mjs";
import { ocPruneOldToolOutputs, ocTokenOptSettings } from "./oc-token-opt.mjs";

const OC_REPLY_FORMAT_GUIDE = [
  "<reply_format>",
  "Default to concise plain Markdown. Optional callouts (`> [!NOTE|TIP|IMPORTANT|WARNING|CAUTION|SUCCESS]`) and inline micro-widgets (```allde-widget```) remain supported when explicitly requested or for tiny inline calculators/diagrams, but for standalone HTML/SVG pages, animations, games, or interactive demos always save a `.html`/`.svg` file and present it via `present_files` as the single default display path.",
  "</reply_format>"
].join("\n");

// dsh-context-align item1: 按存下来的真实消息重放以往轮次（dsh 完整重放结构化消息）。
// 只保留提供商接受的字段；推理内容只在当前也是 DeepSeek thinking 时保留，Anthropic thinking 只在同一模型时保留；
// 工具调用与结果必须成对（缺结果补占位，孤立结果丢弃）。
function sanitizeReplayMessages(replay, options) {
  const out = [];
  const pending = new Set();
  const flushPending = () => {
    for (const id of pending) out.push({ role: "tool", tool_call_id: id, content: "(no result was recorded for this tool call)" });
    pending.clear();
  };
  // ctxedit-20261210:loop 按下标遍历，给消息打上「重放 key + 下标」的编号；被 edit_context 删掉的条目跳过
  const ocList = Array.isArray(replay) ? replay : [];
  for (let ocRi = 0; ocRi < ocList.length; ocRi += 1) {
    const raw = ocList[ocRi];
    if (!raw || typeof raw !== "object" || raw.__ocDropped) continue;
    if (raw.role === "tool") {
      if (typeof raw.tool_call_id !== "string" || !pending.has(raw.tool_call_id)) continue;
      pending.delete(raw.tool_call_id);
      out.push({ role: "tool", tool_call_id: raw.tool_call_id, content: typeof raw.content === "string" ? raw.content : contextTextOf(raw.content) });
      options.tag?.(out[out.length - 1], ocRi); // ctxedit-20261210:tagtool
      continue;
    }
    flushPending();
    if (raw.role === "user") {
      const parts = Array.isArray(raw.content) && raw.content.some(isContextImagePart) ? raw.content.filter((part) => isContextImagePart(part) || typeof part?.text === "string" && part.text) : void 0;
      const content = parts ?? (typeof raw.content === "string" ? raw.content : contextTextOf(raw.content));
      if (parts ? parts.length : content) {
        out.push({ role: "user", content });
        options.tag?.(out[out.length - 1], ocRi); // ctxedit-20261210:taguser
      }
      continue;
    }
    if (raw.role !== "assistant") continue;
    const calls = Array.isArray(raw.tool_calls) ? raw.tool_calls.filter((call) => call && typeof call.id === "string" && typeof call.function?.name === "string") : [];
    // text-toolcall-guard: 历史里没执行的文本工具调用替换成简短说明，避免模型照着错误写法继续模仿。
    const content = ocStripTextToolCalls(typeof raw.content === "string" ? raw.content : raw.content == null ? "" : contextTextOf(raw.content));
    if (!content && !calls.length) continue;
    const message = { role: "assistant", content: options.deepSeek ? content : calls.length && !content ? null : content };
    if (options.keepReasoning && typeof raw.reasoning_content === "string") message.reasoning_content = raw.reasoning_content;
    if (options.keepAnthropicThinking && Array.isArray(raw.anthropic_thinking)) message.anthropic_thinking = raw.anthropic_thinking;
    if (calls.length) {
      message.tool_calls = calls.map((call) => ({ id: call.id, type: "function", function: { name: call.function.name, arguments: typeof call.function.arguments === "string" ? call.function.arguments : JSON.stringify(call.function.arguments ?? {}) } }));
      for (const call of calls) pending.add(call.id);
    }
    out.push(message);
    options.tag?.(message, ocRi); // ctxedit-20261210:tagasst
  }
  flushPending();
  return out;
}
function historyItemMessages(item, env, userMessageContent) {
  if (item.role === "user") {
    const text = typeof item.replayUser === "string" && item.replayUser ? item.replayUser : item.content;
    const ocUserMessage = { role: "user", content: userMessageContent(text, item.images) };
    if (item.__ocUserKey) ocTag(ocUserMessage, item.__ocUserKey, -1); // ctxedit-20261210:user
    return [ocUserMessage];
  }
  if (Array.isArray(item.replay) && item.replay.length) {
    const sameModel = typeof item.replayModel === "string" && item.replayModel === env.input2.model;
    const replayed = sanitizeReplayMessages(item.replay, { deepSeek: env.deepSeek, keepReasoning: Boolean(env.deepSeekThinking), keepAnthropicThinking: Boolean(env.anthropic) && sameModel, tag: typeof item.turnKey === "string" && item.turnKey ? (message, index) => ocTag(message, item.turnKey, index) : void 0 /* ctxedit-20261210:replay */ });
    if (replayed.length) return replayed;
  }
  return [{ role: item.role, content: item.role === "assistant" && typeof item.content === "string" ? ocStripTextToolCalls(item.content) : item.content }];
}

// handoff-transcript item1: 上一条回答出自别的模型时（Cursor 中途换模型的做法），在本轮用户消息末尾附一段接手说明：
// 历史由别的模型产生，只调用本次请求里定义的工具，历史里出现而自己没有的工具不要调用。放在用户消息里，系统前缀不变。
function modelHandoffNote(history, env) {
  let last;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index]?.role === "assistant") {
      last = history[index];
      break;
    }
  }
  const previous = typeof last?.replayModel === "string" ? last.replayModel.trim() : "";
  const current = typeof env.input2.model === "string" ? env.input2.model.trim() : "";
  if (!previous || !current || previous === current) return "";
  const foreign = new Set();
  for (const item of history) {
    for (const message of Array.isArray(item?.replay) ? item.replay : []) {
      for (const call of Array.isArray(message?.tool_calls) ? message.tool_calls : []) {
        const name = call?.function?.name;
        if (typeof name === "string" && name && !env.availableToolNames?.has(name)) foreign.add(name);
      }
    }
  }
  const foreignList = [...foreign].sort().slice(0, 20);
  const toolLine = foreignList.length ? `History references tools unavailable to you (${foreignList.join(", ")}${foreign.size > foreignList.length ? ", ..." : ""}); never call or mimic them—use your own declared tools.` : "Do not mimic tool-call formats from history if they differ from your declared tool schemas.";
  console.error(`[agent-host] model handoff note: ${previous} -> ${current}; foreign tools: ${foreignList.join(",") || "none"}`);
  return `<system-reminder>\nModel handoff: earlier turns ran on ${previous}; you are taking over as ${current}. Preserve established context/decisions unless superseded by the user, and call ONLY tools declared in this request. ${toolLine}\n</system-reminder>`;
}

// runtime-context item A: 会变的运行时上下文（模式说明、自定义 agent 指令、文件夹范围）。
// 和已发出的最近一份相同时不再重复；不同（或已被驱逐/没有）时附在本轮用户消息末尾。
const RUNTIME_CONTEXT_OPEN = "<runtime_context>";
const RUNTIME_CONTEXT_CLOSE = "</runtime_context>";
function runtimeContextText(input2) {
  const mode = typeof input2.modeInstructions === "string" ? input2.modeInstructions.trim() : "";
  if (input2.lightweightSession || input2.floatBallTemp) {
    return [
      RUNTIME_CONTEXT_OPEN,
      "Current runtime context.",
      ...mode ? ["", mode] : [],
      "",
      `Default folder: ${input2.workspaceRoot}. Allowed roots: ${(input2.workspaceRoots ?? [input2.workspaceRoot]).join(", ")}.`,
      RUNTIME_CONTEXT_CLOSE
    ].join("\n");
  }
  return [
    RUNTIME_CONTEXT_OPEN,
    "Current runtime context. This snapshot supersedes earlier runtime-context snapshots.",
    ...mode ? ["", "Runtime and custom instructions:", mode] : [],
    "",
    `Default folder: ${input2.workspaceRoot}. Allowed roots: ${(input2.workspaceRoots ?? [input2.workspaceRoot]).join(", ")}. A selected folder stays active for this conversation until changed. For external folders, first inspect the exact target read-only before modifying it, and pass an explicit absolute \`cwd\` to \`run_command\`.`,
    RUNTIME_CONTEXT_CLOSE
  ].join("\n");
}
function latestRuntimeContext(messages) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== "user") continue;
    const text = typeof message.content === "string" ? message.content : contextTextOf(message.content);
    const start = text.lastIndexOf(RUNTIME_CONTEXT_OPEN);
    if (start < 0) continue;
    const end = text.indexOf(RUNTIME_CONTEXT_CLOSE, start);
    if (end > start) return text.slice(start, end + RUNTIME_CONTEXT_CLOSE.length);
  }
  return "";
}
function appendToUserMessage(message, text) {
  if (typeof message.content === "string") {
    message.content = `${message.content}\n\n${text}`;
    return;
  }
  if (Array.isArray(message.content)) {
    const part = message.content.find((item) => item?.type === "text" && typeof item.text === "string");
    if (part) part.text = `${part.text}\n\n${text}`;
    else message.content.unshift({ type: "text", text });
  }
}
function attachRuntimeContext(messages, currentUserMessage, env) {
  const snapshot = runtimeContextText(env.input2);
  env.cs.runtimeContext = snapshot;
  if (latestRuntimeContext(messages) === snapshot) return false;
  appendToUserMessage(currentUserMessage, snapshot);
  return true;
}

function formatPersonaBlock(persona) {
  const text = typeof persona === "string" ? persona.trim() : "";
  if (!text || text === "<<allde:no-persona>>") return "";
  return text;
}

// Arena renders some Hark requests as a single text message. Keep workspace
// constraints, but don't ask Hark to assume a Chat persona or promote user text.
function isArenaHarkChat(input) {
  if (input.memberPersona || input.externalToolsOnly || input.subagentNode || input.subagentSession || isDutyModelInput(input)) return false;
  const model = String(input.model ?? "").trim();
  if (!/^(?:hark[：:/])?hark-(?:chat|project)$/i.test(model)) return false;
  return recognizeProvider({ baseUrl: input.baseUrl, apiKey: input.apiKey, models: [model] }).isArena === true;
}

// 失败轮次的工具卡可能保留未截断的批量输出。投影只用于本次预算和发送，
// 不改存档、检查点哈希、上下文编辑下标或工具调用与回执的配对。
function historyForReplay(history, startIndex, budget, env) {
  const settings = ocTokenOptSettings(env.input2);
  if (!settings.staleDrop || env.input2.compactOnly) return history;
  const replay = [];
  let toolTokens = 0;
  // Only the host-generated suffix of replayUser is replaceable. Never rewrite
  // user-authored tags, attachment text, rules in the latest snapshot or memory deltas.
  let hasBrief = typeof env.input2.prompt === "string" && env.input2.prompt.includes("\n\n<workspace_tasks>\n本工作区其他智能体的任务卡");
  let hasRuntime = false;
  const view = history.slice();
  for (let i = history.length - 1; i >= startIndex; i--) {
    const item = history[i];
    if (item?.role !== "user" || typeof item.content !== "string" || !item.content || typeof item.replayUser !== "string" || !item.replayUser.startsWith(item.content)) continue;
    const suffix = item.replayUser.slice(item.content.length);
    const slim = suffix.replace(/\n\n<(workspace_tasks|runtime_context)>\n([\s\S]*?)\n<\/\1>/g, (block, key, body) => {
      if (key === "workspace_tasks" && body.startsWith("本工作区其他智能体的任务卡")) {
        if (hasBrief) return "";
        hasBrief = true;
      } else if (key === "runtime_context" && body.startsWith("Current runtime context. This snapshot supersedes earlier runtime-context snapshots.")) {
        if (hasRuntime) return "";
        hasRuntime = true;
      }
      return block;
    });
    if (slim !== suffix) view[i] = { ...item, replayUser: item.content + slim };
  }
  const offsets = new Map();
  for (let i = startIndex; i < history.length; i++) {
    if (!Array.isArray(history[i]?.replay)) continue;
    // Separate turns, even when two providers reuse a call id or a reply is missing.
    replay.push(null);
    offsets.set(i, replay.length);
    for (const msg of history[i].replay) {
      if (!msg || msg.__ocDropped) { replay.push(null); continue; }
      if (msg.role === "tool" && typeof msg.content === "string") toolTokens += estimatedTokens(msg.content);
      if (msg.role === "assistant" && Array.isArray(msg.tool_calls)) {
        for (const c of msg.tool_calls) toolTokens += estimatedTokens(c?.function?.arguments ?? "");
      }
      replay.push(msg);
    }
  }
  if (toolTokens < Math.min(48000, budget * 0.35) || toolTokens < settings.staleDropMinTokens) return view;
  const { count } = ocPruneOldToolOutputs(replay, {
    keepRecentTools: env.contextSettings.keepToolResults, stepQuant: 1,
    minTokens: settings.staleDropMinTokens, estimate: estimatedTokens
  });
  if (count) for (const [i, start] of offsets) {
    const item = view[i];
    view[i] = { ...item, replay: item.replay.map((msg, j) => replay[start + j] ?? msg) };
  }
  return view;
}

import { historyAnchor } from './agent-history-read.mjs';
import { compileSillyTavernMessages, extractSPresetConfig } from './sillytavern-preset.mjs';

function buildFreshTurnMessages(messages, env, deps) {
  const { input2, cs, contextSettings, deepSeek, anthropic, responses, contextWindow, maxOutputTokens, tools, toolDefinitionTokens, availableToolNames, editingInstructions, toolInstructions, calibrated, usableContextWindow, historyBudgetTokens, applyContextCheckpoint } = env;
  const { ALLDE_CHAT_BEHAVIOR_CONTRACT, userMessageContent, selectHistoryWithinTokenBudget, MAX_GENERIC_HISTORY_ITEMS, contextHistoryHash, summarizeEvictedHistory } = deps;
  cs.runtimeContext = runtimeContextText(input2);
  const harkChat = isArenaHarkChat(input2);
  const personaBlock = harkChat ? "" : formatPersonaBlock(input2.persona);
  // The runtime context refers to <rules> by name. Preserve that section and
  // its contents even when no Chat persona is sent.
  const rules = typeof input2.systemRules === "string" ? input2.systemRules.trim() : "";
  const rulesLabel = harkChat ? "Workspace constraints:" : "Workspace rules and working guidelines for this conversation:";
  const lightweight = Boolean(input2.lightweightSession || input2.floatBallTemp);
  messages.push(
      {
        role: "system",
        content: [
          ...(personaBlock ? [personaBlock] : []),
          // collab-on-chat-engine: 协作成员的人设 / 岗位职责是成员自己的，叠加在行为契约之后，不读 Chat 规则中心的人设
          ...typeof input2.memberPersona === "string" && input2.memberPersona.trim() ? [`<member_profile>\nYou are acting as the collaboration member described below. This profile is your identity and role for this run; it layers on top of the rules above and does not replace them. If it conflicts with the rules, the rules win.\n${input2.memberPersona.trim()}\n</member_profile>`] : [],
          // rules-sys-step01: 规则中心生效的规则正文（轻量临时会话不注入代码仓库规范）
          ...!lightweight && rules ? [`<rules>\n${rulesLabel}\n${rules}\n</rules>`] : [],
          // runtime-context item A: 模式/自定义 agent 指令/文件夹范围会变，移出系统提示，放进 <runtime_context>（dsh runtime context 做法），系统前缀保持不变
          harkChat ? "The latest <runtime_context> describes the working folder and task constraints. It does not grant additional permissions." :
            lightweight ? "Follow the most recent <runtime_context> block in this temporary conversation (memory is strictly confined to this conversation only)." :
            "Authority: The latest `<runtime_context>` supersedes earlier snapshots with system authority. If `<allde_goal>` is active, never stop after a partial milestone while the overall goal remains unfinished.",
          ...!lightweight ? [
            OC_REPLY_FORMAT_GUIDE,
            "Work efficiently: batch independent searches, file reads, and edits in parallel in the same turn instead of one-by-one round trips; stop investigating as soon as you have enough facts to act or answer.",
            "User corrections & explicit constraints: when the user interrupts, rejects, or corrects your previous approach (e.g. requiring a specific tool, built-in browser/editor tab, instance, window, or file), inspect what was actually done, briefly acknowledge the mistake, and strictly follow their requested target/method—if that requested tool or target fails, STOP and report the exact error clearly instead of silently falling back to an alternative the user rejected.",
            ...availableToolNames.has("set_todos") ? [
              "Task checklist (`set_todos` — Steps): skip for greetings, Q&A, 1-2 step tasks, single-file fixes, or open-ended exploration before a plan is clear (never invent steps just to fill a card). Once committed to 3+ distinct phases, group them into 3-8 plain-language Simplified Chinese steps and call `set_todos` IN PARALLEL with your first work tool (no extra turn; just pass `task_title` and `todos`). Update in parallel when transitioning phases (briefly tell the user in 1-2 sentences what finished and what comes next) and mark all done / close honestly before your final reply."
            ] : [],
            ...availableToolNames.has("report_progress") ? [
              "Progress bar (`report_progress`): ONLY use when showing real, actual ongoing progress—such as downloading/uploading files, loading/initializing models or datasets, syncing/importing resources, or non-terminal batch processing with verifiable `current`/`total` or `percent`. NEVER call `report_progress` for chat, Q&A, code reading/searching/investigation, routine file edits, thinking, or general status narration (use `set_todos` for multi-phase checklists, or plain prose); do NOT duplicate `run_command` progress because AllDe auto-parses live terminal progress for downloads, installs, builds, and packaging."
            ] : []
          ] : [],
          ...!lightweight && !input2.subagentNode && !input2.compactOnly && availableToolNames.has("present_files") && availableToolNames.has("apply_patch") ? [
            "Artifacts & HTML display (single default path): when creating standalone HTML/SVG pages, animations, games, charts, interactive demos, or long reports/plans (>~60 lines -> `.allde/reports/<slug>.md`), write the file and call `present_files` ONCE at turn end with the entry file(s) so AllDe renders the unified interactive preview card. After calling `present_files`, refer to delivered files briefly by filename—do NOT dump full HTML source, empty code fences, or duplicate local file links in the reply unless the user explicitly asked for raw code."
          ] : [],
          ...editingInstructions,
          ...toolInstructions,
          ...availableToolNames.has("run_command") ? (lightweight ? [
            "Use `run_command` only when needed and report observed results faithfully."
          ] : [
            "Shell (`run_command`): use ONLY for builds, tests, git, scripts, and runtime checks—do NOT use `run_command` (`grep`/`sed`/`cat`/`awk`/`find`) to search or read code when `search_files`/`find_files`/`read_files` are available (batch up to 20 files and auto-skip `.git`/`node_modules`), and never run unscoped recursive `grep`/`find` across `.`. NEVER write temporary `.cjs`/`.js`/`.py` patch scripts into `.allde/` and run them to edit source files—use `apply_patch` directly; `background=true` + `wait_for` for servers/watchers; never fabricate unexecuted output."
          ]) : []
        ].join("\n")
      }
  );
  // dsh-context-align item3: 工作区指令文件作为常驻用户消息紧跟系统提示（内容不变时前缀稳定），不驱逐、不压缩（轻量临时会话不注入 AGENTS.md / CLAUDE.md）
  if (!lightweight && typeof input2.agentsInstructions?.text === "string" && input2.agentsInstructions.text.trim()) {
    messages.push({ role: "user", content: `${WORKSPACE_INSTRUCTIONS_OPEN}\n${input2.agentsInstructions.text.trim()}\n</workspace_instructions>` });
  }
  const fullHistory = Array.isArray(input2.history) ? input2.history : [];
  // ctxedit-20261210:apply 以前轮次用 edit_context 做的改动（裁剪 / 折叠）在每轮开局重新应用；开关关掉后已做的改动照样保留
  try {
    const ocApplied = applyPersistedContextEdits(fullHistory);
    if (ocApplied) console.error(`[agent-host] context edits re-applied: ${ocApplied}`);
    tagHistoryUsers(fullHistory);
  } catch (error2) {
    console.error(`[agent-host] context edits not applied: ${error2 instanceof Error ? error2.message : String(error2)}`);
  }
  const handoffNote = input2.compactOnly ? "" : modelHandoffNote(fullHistory, env);
  let basePrompt = typeof input2.prompt === "string" ? input2.prompt : "";
  if (!input2.compactOnly && !harkChat) {
    const up = typeof input2.personaUserPrefix === "string" && input2.personaUserPrefix.trim() ? input2.personaUserPrefix : "";
    const us = typeof input2.personaUserSuffix === "string" && input2.personaUserSuffix.trim() ? input2.personaUserSuffix : "";
    if (up) basePrompt = `${up}${up.endsWith("\n") ? "" : "\n\n"}${basePrompt}`;
    if (us) basePrompt = `${basePrompt}${us.startsWith("\n") ? "" : "\n\n"}${us}`;
  }
  const promptText = handoffNote ? `${basePrompt}\n\n${handoffNote}` : basePrompt;
  const currentUserMessage = { role: "user", content: userMessageContent(input2.compactOnly ? "(manual context compaction)" : promptText, input2.compactOnly ? void 0 : input2.images) };
  cs.turnUserMessage = currentUserMessage;
  cs.fullHistoryForContext = fullHistory;
  const isDuty = isDutyModelInput(input2);
  const saved = input2.contextCheckpoint;
  const matchesHistory = !isDuty && saved && typeof saved.summary === 'string' && saved.summary.trim() && Number.isInteger(saved.covered) && saved.covered > 0 && saved.covered <= fullHistory.length && saved.hash === contextHistoryHash(fullHistory.slice(0, saved.covered));
  if (!isDuty && (contextSettings.auto || input2.compactOnly || matchesHistory)) {
    let startIndex = 0;
    if (matchesHistory) {
      cs.compactionSummary = saved.summary;
      cs.compactionCount = Number.isInteger(saved.count) ? saved.count : 1;
      cs.coveredHistory = saved.covered;
      startIndex = saved.covered;
      // handoff-transcript item2: 恢复检查点时带上完整历史文件路径（文件还在才用，并刷新时间以免被 7 天清理）
      if (typeof saved.transcript === "string" && saved.transcript) {
        try {
          const fsX = require("node:fs");
          if (fsX.existsSync(saved.transcript)) {
            const now = /* @__PURE__ */ new Date();
            fsX.utimesSync(saved.transcript, now, now);
            cs.transcript = { path: saved.transcript, inWorkspace: saved.transcriptInWorkspace !== false };
          }
        } catch {
        }
      }
    } else if (saved) {
      console.error("[agent-host] saved context checkpoint does not match this history; ignoring it");
    }
    cs.baseSystemContent = messages[0].content;
    applyContextCheckpoint();
    const fixedTokens = calibrated(contextMessagesTokens(messages) + toolDefinitionTokens + contextMessageTokens(currentUserMessage));
    // AllDe context-compaction-dsh PART B: 历史预算 = dsh 触发点（配置错误时 W−O），不再用 threshold 比例（未设置时为 undefined）
    const historyBudget = Math.max(0, historyBudgetTokens() - fixedTokens - 4096);
    const replayHistory = historyForReplay(fullHistory, startIndex, historyBudget, env);
    let usedHistory = 0;
    let firstKept = fullHistory.length;
    for (let index = fullHistory.length - 1; index >= startIndex; index -= 1) {
      const itemTokens = calibrated(contextHistoryItemTokens(replayHistory[index]));
      if (usedHistory + itemTokens > historyBudget) break;
      usedHistory += itemTokens;
      firstKept = index;
    }
    while (firstKept < fullHistory.length && fullHistory[firstKept]?.role === "assistant") firstKept += 1;
    for (let index = startIndex; index < firstKept; index += 1) {
      const item = fullHistory[index];
      if (!item?.content?.trim() && !item?.images?.length) continue;
      const evicted = { role: item.role, content: item.content };
      cs.contextHistoryIndex.set(evicted, index);
      cs.pendingEvictedHistory.push(evicted);
    }
    // A manual summary remains useful with auto-compaction off, but the loop
    // won't drain pendingEvictedHistory in that mode. Account for the gap now.
    if (!contextSettings.auto && !input2.compactOnly && firstKept > startIndex) {
      const omitted = summarizeEvictedHistory(fullHistory.slice(startIndex, firstKept), availableToolNames);
      const hint = historyAnchor(firstKept, availableToolNames, input2, startIndex + 1);
      if (omitted || hint) messages.push({ role: 'user', content: (omitted || '') + hint });
      cs.pendingEvictedHistory.length = 0;
    }
    for (let index = firstKept; index < fullHistory.length; index += 1) {
      const item = replayHistory[index];
      if (!item?.content?.trim() && !item?.images?.length && !(Array.isArray(item?.replay) && item.replay.length)) continue;
      for (const historyMessage of historyItemMessages(item, env, userMessageContent)) {
        cs.contextHistoryIndex.set(historyMessage, index);
        messages.push(historyMessage);
      }
    }
    attachRuntimeContext(messages, currentUserMessage, env);
    messages.push(currentUserMessage);
  } else {
  // duty-no-compact-20261130: 值守模型保持完整历史前缀不被截断或注入摘要，确保 ocDutyPrompt 的 prefixOk 增量会话哈希始终连续命中。
  const history = isDuty ? fullHistory : deepSeek ? selectHistoryWithinTokenBudget(
    fullHistory,
    Math.max(0, contextWindow - maxOutputTokens - estimatedTokens({ messages, tools, currentUserMessage }) - 4096)
  ) : fullHistory.slice(-MAX_GENERIC_HISTORY_ITEMS);
  if (!isDuty && fullHistory.length > history.length && messages[0]?.role === "system") {
    const digestBlock = summarizeEvictedHistory(fullHistory.slice(0, fullHistory.length - history.length), availableToolNames);
    // dsh-context-align item4: 摘要不再拼进系统提示（保持系统前缀不变），作为用户消息放在常驻前缀之后
    const hint = historyAnchor(fullHistory.length - history.length, availableToolNames, input2);
    if (digestBlock || hint) messages.push({ role: "user", content: (digestBlock || '') + hint });
  }
  for (const item of history) {
    if (!item?.content?.trim() && !item?.images?.length && !(Array.isArray(item?.replay) && item.replay.length)) continue;
    messages.push(...historyItemMessages(item, env, userMessageContent));
  }
  const isStPresetTurn = Boolean(!harkChat && !input2.compactOnly && input2.stPreset?.format === "sillytavern_preset" && input2.stPreset?.presetData);
  if (!isStPresetTurn) {
    attachRuntimeContext(messages, currentUserMessage, env);
  }
  messages.push(currentUserMessage);
  }
  // SillyTavern full preset prompt compilation (prompts[] + prompt_order[] + markers + depth injection + promptOnly regex)
  if (!harkChat && !input2.compactOnly && input2.stPreset?.format === "sillytavern_preset" && input2.stPreset?.presetData) {
    try {
      const stData = input2.stPreset.presetData;
      const stCfg = input2.stPreset.stConfig || {};
      const sp = extractSPresetConfig(stData);
      const keepDirectives = Boolean(sp?.FinalRequestProcessing?.enabled && stCfg.enableSPreset !== false && stCfg.enableScripts !== false && !anthropic && !responses);
      const baseSys = typeof messages[0]?.content === "string" ? messages[0].content : "";
      const tailSys = personaBlock && baseSys.startsWith(personaBlock) ? baseSys.slice(personaBlock.length).trim() : baseSys;
      const histSlice = messages.slice(1);
      cs.stRawChat = histSlice;
      const compiled = compileSillyTavernMessages(stData, stCfg, {
        historyMessages: histSlice,
        alldeSystemTail: keepDirectives ? "" : tailSys,
        model: input2.model || "",
        keepPresetDirectives: keepDirectives
      });
      if (Array.isArray(compiled?.messages) && compiled.messages.length) {
        messages.splice(0, messages.length, ...compiled.messages);
      }
    } catch (err) {
      console.error(`[agent-host] SillyTavern preset compile failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

function steeringYieldResult({ trace, toolNames, contextCheckpointResult }) {
    return {
      status: "completed",
      answer: "（收到你的新消息，已在当前这一步完成后暂停，接着处理新消息。）",
      trace,
      toolNames,
      answerStreamed: false,
      yielded: true,
      ...contextCheckpointResult()
    };
}

export { buildFreshTurnMessages, formatPersonaBlock, steeringYieldResult, sanitizeReplayMessages, modelHandoffNote, runtimeContextText, latestRuntimeContext };
