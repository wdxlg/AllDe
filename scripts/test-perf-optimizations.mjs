import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

globalThis.require = createRequire(import.meta.url);
globalThis.__filename = fileURLToPath(import.meta.url);
globalThis.__dirname = path.dirname(globalThis.__filename);

test("ObjectMutationLog skips re-extracting sealed requests while preserving full compaction fidelity", async () => {
  const { ObjectMutationLog, array2, key, object, t, v } = await import("../recovered/esm/027-workbench.desktop.main.js/module-2499.mjs");

  let heavyExtractCalls = 0;
  const itemSchema = object({
    requestId: t((m) => m.id, key()),
    state: v((m) => m.state),
    payload: v((m) => {
      heavyExtractCalls++;
      return { text: m.payload.text };
    }, (a, b) => a?.text === b?.text)
  }, {
    sealed: (o) => o.state === 1,
    sealedSource: (m) => m.state === 1
  });

  const rootSchema = object({
    requests: t((m) => m.requests, array2(itemSchema))
  });

  const log = new ObjectMutationLog(rootSchema, 8);
  const model = {
    requests: [
      { id: "r1", state: 1, payload: { text: "sealed-1" } },
      { id: "r2", state: 1, payload: { text: "sealed-2" } },
      { id: "r3", state: 0, payload: { text: "streaming-0" } }
    ]
  };

  const first = log.write(model);
  log.confirmWrite();
  assert.equal(first.op, "replace");
  assert.equal(heavyExtractCalls, 3);

  heavyExtractCalls = 0;
  model.requests[2].payload = { text: "streaming-1" };
  const second = log.write(model);
  log.confirmWrite();
  assert.equal(second.op, "append");
  assert.equal(heavyExtractCalls, 1, "sealed historical requests r1 and r2 must not be re-extracted on incremental writes");

  // Reconstruct from disk log lines and verify all 3 requests remain intact
  const combined = Buffer.concat([Buffer.from(first.data.buffer), Buffer.from(second.data.buffer)]);
  const reader = new ObjectMutationLog(rootSchema, 8);
  const restored = reader.read(first.data.constructor.wrap(combined));
  assert.equal(restored.requests.length, 3);
  assert.equal(restored.requests[0].payload.text, "sealed-1");
  assert.equal(restored.requests[1].payload.text, "sealed-2");
  assert.equal(restored.requests[2].payload.text, "streaming-1");
});

test("WorkspaceHubStore caches headers/summaries across publishChat and listChats without re-reading full payloads", async () => {
  const { WorkspaceHubStore } = await import("../recovered/esm/000-extension.js/module-0185.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "allde-hub-perf-"));
  try {
    const winId = "11111111-2222-3333-4444-555555555555";
    const ws = { id: "a".repeat(64), name: "PerfWS", kind: "folder", uri: "file:///e:/AllDe-Source", folders: ["file:///e:/AllDe-Source"] };
    const store = new WorkspaceHubStore(tmp, winId, ws);
    await store.initialize();

    const sessionId = "sess-perf-001";
    const sessionResource = `vscode-chat-session://local/${Buffer.from(sessionId).toString("base64url")}`;
    const makeFrame = (seq, replyText, generation) => ({
      sessionId,
      sessionResource,
      sequence: seq,
      generation,
      ocCleanData: true,
      serialized: JSON.stringify({
        sessionId,
        creationDate: 1700000000000,
        lastMessageDate: 1700000000000 + seq * 1000,
        customTitle: "性能优化验证",
        requests: [{ requestId: "req-1", message: { text: "hello" }, response: [{ value: replyText }] }]
      })
    });

    const gen = await store.beginGeneration(makeFrame(1, "part-1"));
    assert.ok(gen);
    const pubOk = await store.publishChat(makeFrame(2, "part-2-updated", gen));
    assert.equal(pubOk, true);

    let readChatCalls = 0;
    const origReadChat = store.readChat.bind(store);
    store.readChat = async (...args) => {
      readChatCalls++;
      return origReadChat(...args);
    };

    const pubOk2 = await store.publishChat(makeFrame(3, "part-3-updated", gen));
    assert.equal(pubOk2, true);
    const listed = await store.listChats([]);
    assert.equal(readChatCalls, 0, "publishChat and listChats must hit headerCache/summaryCache without full readChat disk parse");
    assert.equal(listed.length, 1);
    assert.equal(listed[0].title, "性能优化验证");

    await store.finishGeneration(makeFrame(4, "final-reply", gen));
    await store.flushSummaryDiskCache();

    // Cold store instance should hydrate from _summaries.v1.json without calling readChat
    const store2 = new WorkspaceHubStore(tmp, winId, ws);
    await store2.initialize();
    let coldReadChatCalls = 0;
    store2.readChat = async (...args) => {
      coldReadChatCalls++;
      return origReadChat(...args);
    };
    const coldListed = await store2.listChats([]);
    assert.equal(coldReadChatCalls, 0, "cold WorkspaceHubStore must hydrate summaries from _summaries.v1.json without reading chat transcripts");
    assert.equal(coldListed.length, 1);
    assert.equal(coldListed[0].revision, 4);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("readArenaGatewayStats caches unchanged JSONL files and computes exact Float64Array percentiles", async () => {
  const { readArenaGatewayStats } = await import("../recovered/shared/provider-insights.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "allde-gw-perf-"));
  try {
    const gsDir = path.join(tmp, "gateway-stats");
    fs.mkdirSync(gsDir, { recursive: true });
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const lines = [];
    for (let i = 1; i <= 100; i++) {
      lines.push(JSON.stringify({
        time: `${today} 12:00:00`,
        mode: "gpt",
        scope: "gpt",
        model: "gpt-6.3-astra",
        requestedModel: "gpt-6.3-astra",
        status: 200,
        stream: true,
        inputTokens: 100,
        outputTokens: 50,
        ttfbMs: i * 10,
        totalMs: i * 20
      }));
    }
    fs.writeFileSync(path.join(gsDir, `${today}.jsonl`), lines.join("\n") + "\n", "utf8");

    const r1 = await readArenaGatewayStats(tmp);
    assert.equal(r1.totalRequests, 100);
    assert.equal(r1.reports[1].summary.p50, 500);
    assert.equal(r1.reports[1].summary.p95, 950);
    assert.equal(r1.reports[1].summary.elapsed, 1900);

    const t0 = performance.now();
    const r2 = await readArenaGatewayStats(tmp);
    const dt = performance.now() - t0;
    assert.equal(r2.totalRequests, 100);
    assert.ok(dt < 15, `expected cached readArenaGatewayStats < 15ms, got ${dt.toFixed(2)}ms`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
