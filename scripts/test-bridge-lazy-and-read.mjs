import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
globalThis.require ??= createRequire(import.meta.url);

const {
  GEMINI_GATEWAY_CAP_MS,
  clampBridgeWaitArgs,
  describeLazyBridgeTools,
  filterLazyBridgeTools,
  isShortDeadlineClient,
  knownVersionMatches,
  searchLazyBridgeTools
} = await import("../recovered/shared/bridge-lazy-tools.mjs");
const { normalizeFileToolInput } = await import("../recovered/esm/000-extension.js/module-0035.mjs");
const { formatReadFilesForModel, readFiles } = await import("../recovered/esm/000-extension.js/module-0038.mjs");
const { BridgeLongCallRegistry } = await import("../recovered/esm/000-extension.js/bridge-long-call.mjs");

test("Bridge read_files known_versions, lazy tool discovery & 45s gateway clamping", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "allde-lazy-read-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const f1 = path.join(dir, "alpha.js");
  const f2 = path.join(dir, "beta.js");
  fs.writeFileSync(f1, "export const alpha = 'hello';\n".repeat(40), "utf8");
  fs.writeFileSync(f2, "export const beta = 'world';\n", "utf8");

  // 1. Initial read gets full text + sha256 version
  const r1 = await readFiles(normalizeFileToolInput("read_files", { paths: ["alpha.js", "beta.js"] }), { workspaceRoots: [dir] });
  assert.equal(r1.files[0].status, "success");
  const vAlpha = r1.files[0].version;
  const vBeta = r1.files[1].version;
  assert.equal(knownVersionMatches(vAlpha.slice(7, 23), vAlpha), true);

  // Modify beta.js, keep alpha.js untouched -> alpha.js skips body, beta.js returns new body!
  fs.writeFileSync(f2, "export const beta = 'updated';\n", "utf8");
  const norm2 = normalizeFileToolInput("read_files", {
    paths: ["alpha.js", "beta.js"],
    known_versions: { "alpha.js": vAlpha, "beta.js": vBeta.slice(7, 23) }
  });
  const r2 = await readFiles(norm2, { workspaceRoots: [dir] });
  assert.equal(r2.files[0].status, "unchanged");
  assert.equal(r2.files[0].returned_bytes, 0);
  assert.equal(r2.files[1].status, "success");
  assert.equal(r2.summary.unchanged, 1);
  const formatted = formatReadFilesForModel(r2);
  assert.match(formatted, /status: unchanged/);
  assert.doesNotMatch(formatted, /export const alpha/);
  assert.match(formatted, /export const beta = 'updated'/);

  // 2. Lazy tool filtering, CJK fuzzy search & alias describe
  const sampleTools = [
    { name: "start", title: "开始连接", description: "读取规则。" },
    { name: "read_files", title: "Read Files", description: "读取文件。", inputSchema: { type: "object" } },
    { name: "bridge_checkpoints", title: "改动检查点与回收站", description: "按单步回滚或从回收站恢复误删文件。", inputSchema: { type: "object", properties: { mode: { type: "string" } } } },
    { name: "visible_browser", title: "可视浏览器", description: "打开网页并点击元素。", inputSchema: { type: "object" } }
  ];
  const lazyList = filterLazyBridgeTools(sampleTools);
  assert.equal(lazyList.some((x) => x.name === "bridge_checkpoints"), false);
  assert.equal(lazyList.some((x) => x.name === "tool_search"), true);
  assert.equal(lazyList.some((x) => x.name === "tool_describe"), true);
  assert.equal(lazyList.some((x) => x.name === "tool_call"), true);

  const hits = searchLazyBridgeTools(sampleTools, "误删回滚");
  assert.equal(hits[0].name, "bridge_checkpoints");

  const aliasHits = describeLazyBridgeTools(sampleTools, ["trash_restore"]);
  assert.equal(aliasHits.tools[0].name, "bridge_checkpoints");

  // 3. 60s web gateway detection & 45s wait clamping
  assert.equal(isShortDeadlineClient({ clientName: "gemini-web-mcp" }), true);
  assert.equal(isShortDeadlineClient({ clientName: "claude-code" }), false);
  assert.equal(clampBridgeWaitArgs("chat_wait", { name: "g1", timeout_ms: 120000 }).timeout_ms, GEMINI_GATEWAY_CAP_MS);
  assert.equal(clampBridgeWaitArgs("duty", { name: "g1", timeout_ms: 90000 }).timeout_ms, GEMINI_GATEWAY_CAP_MS);

  const reg = new BridgeLongCallRegistry({ config: { returnAfterMs: 85000, orphanMs: 5000 } });
  const stub = await reg.run({ tool: "run_command", args: {}, maxHoldMs: 60 }, async () => {
    await new Promise((r) => setTimeout(r, 250));
    return { content: [{ type: "text", text: "done" }] };
  });
  assert.equal(stub.structuredContent.status, "running");
  assert.ok(stub.structuredContent.call_id);
});
