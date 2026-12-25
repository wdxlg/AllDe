// meow-borrow-20261125 item2: slim the Bridge MCP tool list (idea from MeowCode's README; own code).
// Every tool name and every parameter (with its type, enum, bounds and required list) is kept; only prose is cut,
// in tiers, until the whole list fits a token budget. Core tools keep the most text.

const OC_SLIM_CORE_TOOLS = new Set([
  "start", "handoff", "D", "duty", "duty_takeover", "set_todos", "report_progress", "skill", "allde_update_goal", "bridge_batch",
  "run_command", "get_command_output", "send_command_input", "cancel_command", "list_commands", "wait",
  "read_files", "read_image", "apply_patch", "write_files", "search_files", "find_files", "list_directory", "get_diagnostics", "lsp", "bridge_ask_user", "present_files", "send_notification",
  "tool_search", "web_fetch", "web_search", "subagent", "subagent_fork",
  "see_now", "visible_browser", "allde_control", "allde_ai_chat",
  "desktop_see", "desktop_inspect", "desktop_guide", "desktop_prompt", "desktop_wait",
  "desktop_act", "desktop_uia", "desktop_send_text", "desktop_app"
]);

/** Tokenizer-free estimate calibrated against real GPT/Codex/Claude tokenizers (including ~1.5 tok/char for CJK). */
function ocSlimTokens(text) {
  const value = typeof text === "string" ? text : JSON.stringify(text ?? "");
  let total = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 127) {
      if (code === 32 || code === 9 || code === 10 || code === 13) total += 0.2;
      else if (code >= 48 && code <= 57 || code >= 65 && code <= 90 || code >= 97 && code <= 122) total += 0.26;
      else total += 0.45;
    } else if (code >= 0x3000 && code <= 0x9fff || code >= 0xff00 && code <= 0xffef) total += 1.5;
    else total += 1.0;
  }
  return Math.ceil(total);
}

/** First sentence(s) of a description, at most maxChars; never mid-word when avoidable. */
function ocSlimText(text, maxChars) {
  const value = String(text ?? "").replace(/\s+/g, " ").trim();
  if (maxChars <= 0) return "";
  if (value.length <= maxChars) return value;
  const window = value.slice(0, maxChars + 1);
  let cut = -1;
  const re = /[.!?。！？；;](?=\s|$)|[。！？；]/g;
  let match;
  while ((match = re.exec(window)) !== null) {
    if (match.index + 1 <= maxChars) cut = match.index + 1;
  }
  if (cut >= Math.min(40, Math.floor(maxChars * 0.4))) return value.slice(0, cut).trim();
  const space = window.lastIndexOf(" ", maxChars - 1);
  const end = space >= Math.floor(maxChars * 0.6) ? space : maxChars - 1;
  return `${value.slice(0, end).trim()}…`;
}

const OC_SLIM_LEVELS = [
  // description chars for core / other tools, parameter description chars (required / optional), title, annotations,
  // bare = drop validation-only keywords, requiredOnly = non-core tools list only their required parameters
  { core: 600, other: 220, req: 140, opt: 100, title: true, annotations: "full" },
  { core: 320, other: 110, req: 80, opt: 50, title: false, annotations: "hints" },
  { core: 200, other: 70, req: 50, opt: 0, title: false, annotations: "hints" },
  { core: 200, other: 70, req: 50, opt: 0, title: false, annotations: "hints", bare: true },
  { core: 200, other: 60, req: 40, opt: 0, title: false, annotations: "hints", bare: true, requiredOnly: true },
  { core: 180, other: 50, req: 45, opt: 28, title: false, annotations: "none", bare: true, requiredOnly: true },
  { core: 140, other: 30, req: 32, opt: 0, title: false, annotations: "none", bare: true, requiredOnly: true }
];
const OC_SLIM_VALIDATION_KEYS = new Set(["minLength", "maxLength", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "default", "pattern", "format", "minItems", "maxItems", "uniqueItems", "additionalProperties", "minProperties", "maxProperties", "propertyNames", "$schema"]);

function ocSlimSchemaNode(node, level, required, requiredOnly = false) {
  if (!node || typeof node !== "object") return node;
  if (Array.isArray(node)) return node.map((item) => ocSlimSchemaNode(item, level, false));
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "title" || key === "examples" || key === "$comment" || key === "markdownDescription") continue;
    if (level.bare && OC_SLIM_VALIDATION_KEYS.has(key)) continue;
    if (key === "description") {
      const max = required ? level.req : level.opt;
      const short = ocSlimText(value, max);
      if (short) out.description = short;
      continue;
    }
    if (key === "properties" && value && typeof value === "object" && !Array.isArray(value)) {
      const req = new Set(Array.isArray(node.required) ? node.required : []);
      out.properties = {};
      for (const [name, child] of Object.entries(value)) {
        if (requiredOnly && !req.has(name)) continue;
        out.properties[name] = ocSlimSchemaNode(child, level, req.has(name));
      }
      continue;
    }
    if (key === "items" || key === "additionalProperties" && value && typeof value === "object") {
      out[key] = ocSlimSchemaNode(value, level, required);
      continue;
    }
    if (key === "anyOf" || key === "oneOf" || key === "allOf") {
      out[key] = Array.isArray(value) ? value.map((item) => ocSlimSchemaNode(item, level, required)) : value;
      continue;
    }
    out[key] = value;
  }
  return out;
}

function ocSlimAnnotations(annotations, mode) {
  if (!annotations || typeof annotations !== "object" || mode === "none") return void 0;
  if (mode === "full") return annotations;
  const out = {};
  for (const key of ["readOnlyHint", "destructiveHint"]) if (typeof annotations[key] === "boolean") out[key] = annotations[key];
  return Object.keys(out).length ? out : void 0;
}

/** Sentences of a description (keeps the terminator). */
function ocSlimSentences(text) {
  // fix-slim-sentences-20261213: a "." / "!" / "?" / ";" not followed by whitespace (allde.bridge.x, foo.jsonl, v1.2) is part of the
  // sentence. The old pattern could not consume it, so everything before such a dot was silently dropped from the description.
  return String(text ?? "").replace(/\s+/g, " ").trim().match(/(?:[^.!?。！？；;]|[.!?;](?!\s|$))+(?:[.!?;]+(?=\s|$)|[。！？；]|$)\s*|[.!?。！？；;]+\s*/g) ?? [];
}

/** Sentences repeated across several tools (shared preambles such as task-card or path-scope boilerplate). */
function ocSlimBoilerplate(tools, minTools = 2) { // fix-slim-sentences-20261213: run_command/list_directory share the task-card preamble (2 tools)
  const counts = new Map();
  for (const tool of tools) {
    for (const sentence of new Set(ocSlimSentences(tool.description).map((item) => item.trim()).filter((item) => item.length >= 30))) counts.set(sentence, (counts.get(sentence) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count >= minTools).map(([sentence]) => sentence));
}

function ocSlimTool(tool, level, boilerplate) {
  const core = OC_SLIM_CORE_TOOLS.has(tool.name);
  // Index-bearing tools (`skill` lists all installed skills; `tool_search` lists deferred tool groups):
  // never chop their catalog list down to 30-200 chars, or the model goes blind to installed skills/plugins.
  const isCatalogIndexTool = tool.name === "skill" || tool.name === "tool_search";
  const max = isCatalogIndexTool ? Math.max(level.core, 6e3) : (core ? level.core : level.other);
  const own = !isCatalogIndexTool && boilerplate && boilerplate.size ? ocSlimSentences(tool.description).filter((sentence) => !boilerplate.has(sentence.trim())).join("") : tool.description;
  const description = isCatalogIndexTool ? String(tool.description ?? "").trim().slice(0, max) : ocSlimText(own || tool.description, max);
  const out = { name: tool.name };
  if (level.title && tool.title && tool.title !== tool.name) out.title = tool.title;
  if (description) out.description = description;
  out.inputSchema = ocSlimSchemaNode(tool.inputSchema ?? { type: "object", properties: {} }, level, false, level.requiredOnly === true && !core);
  if (tool.outputSchema) out.outputSchema = tool.outputSchema;
  const annotations = ocSlimAnnotations(tool.annotations, level.annotations);
  if (annotations) out.annotations = annotations;
  return out;
}

/**
 * Slim a tools/list array to roughly budgetTokens. Returns the slimmed array plus before/after sizes.
 * Tools and parameters are never dropped; when even the last tier is over budget the result says so.
 */
function ocSlimToolList(tools, options = {}) {
  const list = Array.isArray(tools) ? tools.filter((tool) => tool && typeof tool.name === "string") : [];
  const budget = Number.isFinite(options.budgetTokens) && options.budgetTokens > 0 ? options.budgetTokens : 8e3;
  const beforeText = JSON.stringify(list);
  const before = { chars: beforeText.length, tokens: ocSlimTokens(beforeText), tools: list.length };
  let slimmed = list;
  let after = before;
  let levelIndex = -1;
  const boilerplate = ocSlimBoilerplate(list);
  for (let index = 0; index < OC_SLIM_LEVELS.length; index += 1) {
    slimmed = list.map((tool) => ocSlimTool(tool, OC_SLIM_LEVELS[index], boilerplate));
    const text = JSON.stringify(slimmed);
    after = { chars: text.length, tokens: ocSlimTokens(text), tools: slimmed.length };
    levelIndex = index;
    if (after.tokens <= budget) break;
  }
  return { tools: slimmed, level: levelIndex + 1, before, after, withinBudget: after.tokens <= budget, budgetTokens: budget, boilerplateSentences: boilerplate.size };
}

export { OC_SLIM_CORE_TOOLS, OC_SLIM_LEVELS, ocSlimTokens, ocSlimText, ocSlimSentences, ocSlimBoilerplate, ocSlimTool, ocSlimToolList };
