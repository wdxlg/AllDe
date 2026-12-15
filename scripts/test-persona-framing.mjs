import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const agentTurnPath = path.join(root, "recovered", "esm", "002-agent-host.js", "agent-turn.mjs");
const agyAcpPath = path.join(root, "recovered", "esm", "000-extension.js", "antigravity-acp.mjs");
const ext177Path = path.join(root, "recovered", "esm", "000-extension.js", "module-0177.mjs");

test("agent-turn formatPersonaBlock wraps persona with explicit identity override", async () => {
  const { formatPersonaBlock } = await import(`file:///${agentTurnPath.replace(/\\/g, "/")}`);
  assert.equal(formatPersonaBlock(""), "");
  assert.equal(formatPersonaBlock("   "), "");
  assert.equal(formatPersonaBlock("<<allde:no-persona>>"), "");

  const wrapped = formatPersonaBlock("你是猫娘小雪，每句话末尾加喵。");
  assert.match(wrapped, /^<persona>\n/);
  assert.match(wrapped, /overriding your default model or provider identity/);
  assert.match(wrapped, /你是猫娘小雪，每句话末尾加喵。/);
  assert.match(wrapped, /\n<\/persona>$/);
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
  assert.match(first.text, /Antigravity \/ Google \/ Gemini \/ Claude/);
  assert.match(first.text, /你是小雪喵/);
  assert.match(first.text, /你是谁？$/);

  const second = buildAgyPromptWithPersona("帮我写个函数", "你是小雪喵", first.appliedPersona);
  assert.equal(second.appliedPersona, "你是小雪喵");
  assert.doesNotMatch(second.text, /<persona>\n以下人设/);
  assert.match(second.text, /保持上述 <persona> 设定的人设/);

  const changed = buildAgyPromptWithPersona("你是谁？", "你是新角色阿狸", first.appliedPersona);
  assert.equal(changed.appliedPersona, "你是新角色阿狸");
  assert.match(changed.text, /你是新角色阿狸/);
});

test("module-0177 resolves chat persona before runAntigravityTurn", () => {
  const src = readFileSync(ext177Path, "utf8");
  assert.match(src, /runAntigravityTurn\(\{ request, stream: ocImgA\.stream, token, cwd: agyCwd, persona: agyPersona \}\)/);
});
