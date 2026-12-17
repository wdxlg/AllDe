import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const agentTurnPath = path.join(root, "recovered", "esm", "002-agent-host.js", "agent-turn.mjs");
const agyAcpPath = path.join(root, "recovered", "esm", "000-extension.js", "antigravity-acp.mjs");
const ext177Path = path.join(root, "recovered", "esm", "000-extension.js", "module-0177.mjs");

test("agent-turn formatPersonaBlock wraps persona as user preferences", async () => {
  const { formatPersonaBlock } = await import(`file:///${agentTurnPath.replace(/\\/g, "/")}`);
  assert.equal(formatPersonaBlock(""), "");
  assert.equal(formatPersonaBlock("   "), "");
  assert.equal(formatPersonaBlock("<<allde:no-persona>>"), "");

  const wrapped = formatPersonaBlock("你是猫娘小雪，每句话末尾加喵。");
  assert.match(wrapped, /^<persona>\n/);
  assert.match(wrapped, /User-selected tone and role preferences/);
  assert.match(wrapped, /你是猫娘小雪，每句话末尾加喵。/);
  assert.match(wrapped, /\n<\/persona>$/);
});

test("only Arena Hark Chat/Project avoid persona framing and retain task boundaries", async () => {
  const { buildFreshTurnMessages } = await import("../recovered/esm/002-agent-host.js/agent-turn.mjs");
  const turn = (model, overrides = {}) => {
    const messages = [];
    const input2 = {
      model, baseUrl: "http://127.0.0.1:18426/v1", workspaceRoot: "E:/demo",
      prompt: "请解释 <persona> 这个标签。", persona: "example-role", systemRules: "Read only.", ...overrides
    };
    buildFreshTurnMessages(messages, {
      input2, cs: {}, contextSettings: { auto: false }, availableToolNames: new Set(),
      editingInstructions: [], toolInstructions: ["tool-guide"]
    }, { userMessageContent: text => text, MAX_GENERIC_HISTORY_ITEMS: 10 });
    return messages;
  };
  for (const id of ["Hark：hark-chat", "Hark:hark-project", "hark/hark-chat", "hark-project"]) {
    const [system, user] = turn(id);
    assert.doesNotMatch(system.content, /example-role|<persona>|same authority|follow when compatible/);
    assert.match(system.content, /<rules>\nWorkspace constraints:\nRead only\.\n<\/rules>/);
    assert.match(system.content, /tool-guide/);
    assert.match(user.content, /^请解释 <persona> 这个标签。/);
    assert.match(user.content, /E:\/demo/);
  }
  for (const [model, opts] of [
    ["Hark：hark-image"], ["other"], ["hark-chat", { baseUrl: "https://example.invalid/v1" }],
    ["hark-chat", { memberPersona: "member" }], ["hark-chat", { dutyModel: true }],
    ["hark-project", { subagentNode: {} }], ["hark-project", { externalToolsOnly: true }]
  ]) {
    const [system] = turn(model, opts);
    assert.match(system.content, /example-role/);
    assert.match(system.content, /<rules>/);
  }
});

test("antigravity-acp buildAgyPromptWithPersona injects persona on first turn and reminds on subsequent turns", () => {
  const src = readFileSync(agyAcpPath, "utf8");
  assert.match(src, /export function buildAgyPromptWithPersona/);
  // Evaluate pure function directly without needing VS Code runtime import
  const fnMatch = src.match(/export function buildAgyPromptWithPersona[\s\S]*?\n\}/);
  assert.ok(fnMatch, "buildAgyPromptWithPersona definition found");
  const buildAgyPromptWithPersona = new Function(fnMatch[0].replace(/^export /, "") + "; return buildAgyPromptWithPersona;")();

  const empty = buildAgyPromptWithPersona("你好", "");
  assert.equal(empty.text, "你好");

  const none = buildAgyPromptWithPersona("你好", "<<allde:no-persona>>");
  assert.equal(none.text, "你好");

  const first = buildAgyPromptWithPersona("你是谁？", "你是小雪喵");
  assert.equal(first.appliedPersona, "你是小雪喵");
  assert.match(first.text, /<persona>/);
  assert.match(first.text, /期望的协作角色与表达风格/);
  assert.match(first.text, /你是小雪喵/);
  assert.match(first.text, /你是谁？$/);

  const second = buildAgyPromptWithPersona("帮我写个函数", "你是小雪喵", first.appliedPersona);
  assert.equal(second.appliedPersona, "你是小雪喵");
  assert.doesNotMatch(second.text, /<persona>\n以下是用户/);
  assert.match(second.text, /参考上述 <persona> 中的表达风格/);

  const changed = buildAgyPromptWithPersona("你是谁？", "你是新角色阿狸", first.appliedPersona);
  assert.equal(changed.appliedPersona, "你是新角色阿狸");
  assert.match(changed.text, /你是新角色阿狸/);
});

test("module-0177 resolves chat persona before runAntigravityTurn", () => {
  const src = readFileSync(ext177Path, "utf8");
  assert.match(src, /runAntigravityTurn\(\{ request, stream: ocImgA\.stream, token, cwd: agyCwd, persona: agyPersona \}\)/);
});
