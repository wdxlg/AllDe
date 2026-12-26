import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("report_progress is deferred from core tool lists in native agent-host and lazy Bridge MCP", async () => {
  const { buildAgentToolCatalog, CORE_TOOL_NAMES } = await import("../recovered/esm/002-agent-host.js/agent-tool-catalog.mjs");
  assert.equal(CORE_TOOL_NAMES.has("report_progress"), false, "report_progress must be deferred, not in CORE_TOOL_NAMES");

  const mockClient = {
    async listTools() {
      const names = [
        "read_files", "apply_patch", "list_directory", "find_files", "search_files", "run_command",
        "get_command_output", "send_command_input", "cancel_command", "list_commands", "wait",
        "get_diagnostics", "lsp", "present_files", "read_image", "see_now", "set_todos", "report_progress",
        ...Array.from({ length: 12 }, (_, i) => `mcp_demo_tool_${i}`)
      ];
      return { tools: names.map((name) => ({ name, description: name, inputSchema: { type: "object", properties: {} } })) };
    }
  };
  const cat = await buildAgentToolCatalog({ model: "main-model" }, mockClient);
  assert.equal(cat.availableToolNames.has("report_progress"), true, "report_progress remains available on demand");
  assert.equal(cat.tools.some((t) => t.function.name === "report_progress"), false, "report_progress must not be eagerly advertised in initial tools");

  const lazyMod = await import("../recovered/shared/bridge-lazy-tools.mjs");
  assert.equal(lazyMod.LAZY_BRIDGE_CORE_TOOLS.has("report_progress"), false, "report_progress must not be in LAZY_BRIDGE_CORE_TOOLS");
});

test("prompts, nudges, and tool descriptions restrict report_progress to real ongoing progress", () => {
  const agentTurnSrc = fs.readFileSync(path.join(root, "recovered/esm/002-agent-host.js/agent-turn.mjs"), "utf8");
  assert.doesNotMatch(agentTurnSrc, /Live status \(`report_progress` — Focus\)/);
  assert.doesNotMatch(agentTurnSrc, /on any multi-step task \(3\+ tool calls\), open-ended investigation/);
  assert.match(agentTurnSrc, /ONLY use when showing real, actual ongoing progress/);
  assert.match(agentTurnSrc, /NEVER call `report_progress` for chat, Q&A, code reading/);

  const mod0029Src = fs.readFileSync(path.join(root, "recovered/esm/002-agent-host.js/module-0029.mjs"), "utf8");
  assert.doesNotMatch(mod0029Src, /也请用 report_progress\(/);

  const mod0140Src = fs.readFileSync(path.join(root, "recovered/esm/000-extension.js/module-0140.mjs"), "utf8");
  const rpIdx = mod0140Src.indexOf("var REPORT_PROGRESS_TOOL =");
  assert.ok(rpIdx >= 0);
  const rpBlock = mod0140Src.slice(rpIdx, rpIdx + 3500);
  assert.match(rpBlock, /ONLY for operations with real, actual ongoing progress/);
  assert.match(rpBlock, /Do NOT call for chat, Q&A, code reading/);
  assert.doesNotMatch(rpBlock, /排查.*修改.*验证.*完成/);
});

test("parseRealTerminalProgress tracks real downloads/builds while ignoring read-only inspection commands and dates", () => {
  const src = fs.readFileSync(path.join(root, "recovered/esm/000-extension.js/module-0180.mjs"), "utf8");
  const start = src.indexOf("function ocFmtBytes(");
  const end = src.indexOf("function terminalPresentation(");
  assert.ok(start >= 0 && end > start, "could not locate parseRealTerminalProgress block");
  const parseRealTerminalProgress = new Function(`${src.slice(start, end)}\nreturn parseRealTerminalProgress;`)();

  // Read-only inspection commands with % or a/b must NOT produce progress bars
  assert.equal(parseRealTerminalProgress("Filesystem Size Used Avail Use% Mounted on\nC: 500G 250G 250G 50% /c\n", "df -h", "running"), null);
  assert.equal(parseRealTerminalProgress("foo.css: width: 100%; height: 50%;\n", "rg '100%' src/", "running"), null);
  assert.equal(parseRealTerminalProgress(" 3 files changed, 12 insertions(+)\n12/27 update\n", "git log -n 5", "running"), null);
  assert.equal(parseRealTerminalProgress("progress: 45% (3/6)\n", "cat README.md", "running"), null);

  // Calendar dates like 12/27 without brackets or progress keywords must NOT trigger progress
  assert.equal(parseRealTerminalProgress("Saved log at 12/27 05:30\n", "node app.js", "running"), null);

  // Real downloads, builds, and bracketed step counters MUST still work
  const dl = parseRealTerminalProgress("Downloading model.bin 45% 22.5 MB / 50.0 MB 5.2 MB/s ETA 00:05\n", "curl -O https://example.com/model.bin", "running");
  assert.ok(dl && dl.percent === 45 && dl.speed === "5.2MB/s");

  const ninja = parseRealTerminalProgress("[3/12] Compiling module.cc\n", "ninja -C build", "running");
  assert.ok(ninja && ninja.step === "3/12" && ninja.percent === 25);

  const alldeBuild = parseRealTerminalProgress('REA_BACKEND_PREPARED\nCOMPILED {"id":"000-extension.js"}\n', "node scripts/update.cjs", "running");
  assert.ok(alldeBuild && alldeBuild.percent > 12 && alldeBuild.stage.includes("000-extension.js"));
});
