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

test("UnifiedCanvas coalesces drag/pan/zoom via RAF, avoids idle getBoundingClientRect, and updates edges/minimap in-place", async () => {
  const vm = await import("node:vm");
  const ROOT = path.resolve(import.meta.dirname, "..");

  let rectReads = 0;
  let totalLengthReads = 0;
  let rafQueue = [];
  let nextRafId = 1;

  class MockEl {
    constructor(tag) {
      this.tagName = tag;
      this.attrs = {};
      this.children = [];
      this.className = "";
      this.textContent = "";
      this.dataset = {};
      this.hidden = false;
      this.style = {
        setProperty(k, v) { this[k] = v; }
      };
      this.listeners = {};
      this.classList = {
        _set: new Set(),
        add: (...cls) => { for (const c of cls) if (c) this.classList._set.add(c); this.className = [...this.classList._set].join(" "); },
        remove: (...cls) => { for (const c of cls) this.classList._set.delete(c); this.className = [...this.classList._set].join(" "); },
        toggle: (c, force) => {
          const on = force === undefined ? !this.classList._set.has(c) : Boolean(force);
          if (on) this.classList._set.add(c); else this.classList._set.delete(c);
          this.className = [...this.classList._set].join(" ");
          return on;
        },
        contains: (c) => this.classList._set.has(c)
      };
    }
    setAttribute(k, v) {
      const sv = String(v);
      this.attrs[k] = sv;
      if (k === "class") {
        this.className = sv;
        this.classList._set = new Set(sv.split(/\s+/).filter(Boolean));
      }
      if (k.startsWith("data-")) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = sv;
      }
    }
    getAttribute(k) { return this.attrs[k]; }
    append(...kids) {
      for (const k of kids) {
        if (k && typeof k === "object") {
          k.parentElement = this;
          this.children.push(k);
        }
      }
    }
    remove() {
      if (!this.parentElement) return;
      const idx = this.parentElement.children.indexOf(this);
      if (idx >= 0) this.parentElement.children.splice(idx, 1);
      this.parentElement = null;
    }
    replaceChildren(...kids) {
      for (const c of this.children) c.parentElement = null;
      this.children = [];
      this.append(...kids);
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    dispatch(type, ev) {
      for (const fn of this.listeners[type] || []) fn(ev);
    }
    setPointerCapture() {}
    releasePointerCapture() {}
    hasPointerCapture() { return false; }
    getBoundingClientRect() {
      rectReads++;
      return { left: 0, top: 0, width: 1000, height: 700, right: 1000, bottom: 700 };
    }
    getTotalLength() {
      totalLengthReads++;
      return 100;
    }
    getPointAtLength() {
      return { x: 50, y: 50 };
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    querySelectorAll(sel, out = []) {
      const mId = sel.match(/^\[data-id="([^"]+)"\]$/);
      const mPid = sel.match(/^\[data-pid="([^"]+)"\]$/);
      for (const c of this.children) {
        if (mId && c.attrs["data-id"] === mId[1]) out.push(c);
        else if (mPid && c.attrs["data-pid"] === mPid[1]) out.push(c);
        else if (sel === ".tc-node" && c.classList.contains("tc-node")) out.push(c);
        else if (sel === ".tc-pnode" && c.classList.contains("tc-pnode")) out.push(c);
        if (c.querySelectorAll) c.querySelectorAll(sel, out);
      }
      return out;
    }
  }

  const sandbox = {
    window: null,
    document: {
      createElement: (t) => new MockEl(t),
      createElementNS: (_ns, t) => new MockEl(t),
      createTextNode: (txt) => ({ textContent: String(txt) }),
      addEventListener: () => {}
    },
    CSS: { escape: (s) => String(s) },
    ResizeObserver: class { observe() {} },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (cb) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    },
    cancelAnimationFrame: (id) => {
      rafQueue = rafQueue.filter((item) => item.id !== id);
    },
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener: () => {},
    removeEventListener: () => {},
    performance
  };
  sandbox.window = sandbox;

  const ucCode = fs.readFileSync(path.join(ROOT, "recovered/standalone/resources/app/extensions/allde/media/task-workbench/unified-canvas.js"), "utf8");
  vm.runInNewContext(ucCode, sandbox, { filename: "unified-canvas.js" });

  const stageEl = new MockEl("div");
  let savedPositions = { n1: { x: 80, y: 100 }, n2: { x: 420, y: 180 } };
  const stage = sandbox.window.AllDeUnifiedCanvas.createGraphStage({
    stageEl,
    getNodes: () => [
      { id: "n1", name: "规划", enabled: true, tone: "running" },
      { id: "n2", name: "执行", enabled: true, tone: "idle" }
    ],
    getEdges: () => [{ from: "n1", to: "n2", type: "manage" }],
    getPositions: () => savedPositions,
    onSavePositions: async (next) => { savedPositions = { ...savedPositions, ...next }; }
  });

  stage.draw();
  assert.equal(totalLengthReads, 0, "edge midpoints must be computed analytically without SVG getTotalLength reflow");

  const svgEl = stageEl.children.find((c) => c.tagName === "svg");
  assert.ok(svgEl);

  // 1. 20 idle pointermove events must NOT trigger getBoundingClientRect or RAF
  const readsBeforeIdle = rectReads;
  for (let i = 0; i < 20; i++) {
    svgEl.dispatch("pointermove", { clientX: 100 + i * 5, clientY: 120 + i * 3 });
  }
  assert.equal(rectReads, readsBeforeIdle, "idle pointermove across canvas must not call getBoundingClientRect");
  assert.equal(rafQueue.length, 0, "idle pointermove must not schedule requestAnimationFrame");

  // 2. High-frequency node drag (10 pointermove events in one frame) coalesces into 1 RAF
  const n1El = svgEl.querySelector('[data-id="n1"]');
  assert.ok(n1El);
  n1El.dispatch("pointerdown", { button: 0, pointerId: 1, clientX: 100, clientY: 100, stopPropagation() {}, target: n1El });
  for (let i = 1; i <= 10; i++) {
    n1El.dispatch("pointermove", { clientX: 100 + i * 10, clientY: 100 + i * 5, shiftKey: false });
  }
  assert.equal(rafQueue.length, 1, "10 raw pointermove events on dragged node must coalesce into a single RAF callback");

  // Flush the frame
  const frameBatch = rafQueue.splice(0);
  for (const item of frameBatch) item.cb();
  assert.equal(n1El.getAttribute("transform"), "translate(180,150)");
  assert.equal(totalLengthReads, 0, "dragging nodes must update edge midpoints without getTotalLength");

  // Release pointer with an extra un-flushed move -> must flush synchronously before saving
  n1El.dispatch("pointermove", { clientX: 220, clientY: 160, shiftKey: false });
  n1El.dispatch("pointerup", { clientX: 220, clientY: 160, shiftKey: false, ctrlKey: false, metaKey: false });
  assert.equal(n1El.getAttribute("transform"), "translate(200,160)");
  assert.equal(savedPositions.n1.x, 200);
  assert.equal(savedPositions.n1.y, 160);
});

test("Drag & interaction guardrails: Sash RAF coalescing, chat hover fast-bail, floatball resize RAF, and drag CSS suppression", () => {
  const ROOT = path.resolve(import.meta.dirname, "..");

  for (const sashRel of [
    "recovered/esm/027-workbench.desktop.main.js/module-0496.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-0496.mjs"
  ]) {
    const src = fs.readFileSync(path.join(ROOT, sashRel), "utf8");
    assert.ok(src.includes("ocSashWin.requestAnimationFrame") && src.includes("flushPendingMove()"), `${sashRel} must coalesce Sash pointermove via RAF and flush on pointerup`);
    assert.ok(src.includes('getElementsByTagName("webview")'), `${sashRel} must disable pointer-events on webview elements during sash drag`);
  }

  for (const chatRel of [
    "recovered/esm/027-workbench.desktop.main.js/module-2372.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-2347.mjs"
  ]) {
    const src = fs.readFileSync(path.join(ROOT, chatRel), "utf8");
    assert.ok(src.includes("globalThis.__ocSashDragging > 0") && src.includes("win.requestAnimationFrame"), `${chatRel} must coalesce chat hover timestamp checks via RAF and skip during sash drag`);
  }

  for (const cssRel of [
    "assets/resources/app/out/vs/workbench/workbench.desktop.main.css",
    "assets/resources/app/out/vs/sessions/sessions.desktop.main.css"
  ]) {
    const css = fs.readFileSync(path.join(ROOT, cssRel), "utf8");
    assert.ok(css.includes("allde-drag-perf-20261221"), `${cssRel} must include drag shadow/transition suppression rules`);
  }

  const collabNativeCss = fs.readFileSync(path.join(ROOT, "assets/resources/app/extensions/allde/media/task-workbench/collaboration-native.css"), "utf8");
  assert.ok(!collabNativeCss.includes(".tc-node-box { fill: var(--rd-card); stroke: var(--rd-line); stroke-width: 1; filter: drop-shadow"), "collaboration-native.css must not apply expensive SVG drop-shadow filter on every .tc-node-box");

  const panelJs = fs.readFileSync(path.join(ROOT, "recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js"), "utf8");
  assert.ok(panelJs.includes("pendingResize") && panelJs.includes("flushResize"), "floatball panel.js must coalesce edge resize IPC via RAF");
});

test("Extension Host freeze guardrails: BridgeTaskStore O(N+M) snapshot & dirty persist, fast multica usage, async git/pool polling, and zero querySelectorAll('*')", async () => {
  const ROOT = path.resolve(import.meta.dirname, "..");

  // 1. BridgeTaskStore: 500 historical tasks must snapshot & recordToolEvent without O(N*M) or full-store stringify stalls
  const { BridgeTaskStore } = await import("../recovered/esm/000-extension.js/module-0144.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "allde-task-perf-"));
  try {
    let clock = 1700000000000;
    const store = new BridgeTaskStore(24, () => clock);
    store.configurePersistence(tmp, path.join(tmp, "ws"));
    for (let i = 0; i < 400; i++) {
      clock += 1000;
      const t = store.update(`native-chat:sess-${i % 10}`, [
        { id: "s1", title: `step-${i}`, status: i < 380 ? "completed" : "in_progress" }
      ], {
        new_task: true,
        task_title: `Task ${i}`,
        chat_session_key: `sess-${i % 10}`,
        chat_request_id: `req-${i}`
      });
      if (i < 380) {
        const raw = store.tasks.get(t.id);
        raw.displayDeleted = true;
        raw.displayDeletedReason = "superseded";
      }
    }
    const t0 = performance.now();
    const snap1 = store.snapshot();
    const dtCold = performance.now() - t0;
    assert.ok(snap1.tasks.length > 0);
    assert.ok(dtCold < 150, `expected O(N+M) snapshot on 400 tasks < 150ms, got ${dtCold.toFixed(2)}ms`);

    const t1 = performance.now();
    const snap2 = store.snapshot();
    const dtCached = performance.now() - t1;
    assert.equal(snap2, snap1, "unchanged BridgeTaskStore snapshot within TTL should return cached object");
    assert.ok(dtCached < 5, `expected cached snapshot < 5ms, got ${dtCached.toFixed(2)}ms`);

    const activeId = snap1.tasks[0].id;
    let writtenFiles = 0;
    const origAtomicWrite = store.atomicWrite.bind(store);
    store.atomicWrite = (file, text) => {
      writtenFiles++;
      assert.ok(file.includes(activeId), `targeted recordToolEvent must only write dirty task ${activeId}, got ${file}`);
      return origAtomicWrite(file, text);
    };
    const origStringify = JSON.stringify;
    let fullStoreStringifies = 0;
    JSON.stringify = function (val, ...rest) {
      if (val && typeof val === "object" && val.id && val.id !== activeId && val.todos) fullStoreStringifies++;
      return origStringify.call(this, val, ...rest);
    };
    try {
      for (let k = 0; k < 10; k++) {
        store.recordToolEvent(activeId, { id: `ev-${k}`, tool: "run_command", status: "completed" });
      }
    } finally {
      JSON.stringify = origStringify;
      store.atomicWrite = origAtomicWrite;
    }
    assert.equal(fullStoreStringifies, 0, "recordToolEvent must never JSON.stringify untouched historical tasks");
    assert.equal(writtenFiles, 20, "10 recordToolEvent calls must only write checkpoint + task file for the single modified task");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // 2. multica/usage: estimateTokens must stay O(1) on 1 MB payloads and recordUsage must debounce disk writes
  const { estimateTokens, recordUsage, flushUsageSync, usageFeature } = await import("../recovered/shared/multica/usage.mjs");
  const bigStr = "a".repeat(1024 * 1024);
  const tEst0 = performance.now();
  const est = estimateTokens(bigStr);
  const dtEst = performance.now() - tEst0;
  assert.ok(est > 200000 && est < 350000, `expected ~262144 tokens for 1MB ASCII, got ${est}`);
  assert.ok(dtEst < 15, `expected 1MB estimateTokens < 15ms, got ${dtEst.toFixed(2)}ms`);

  const multicaTmp = fs.mkdtempSync(path.join(os.tmpdir(), "allde-usage-perf-"));
  const prevHome = process.env.ALLDE_MULTICA_HOME;
  process.env.ALLDE_MULTICA_HOME = multicaTmp;
  try {
    const tRec0 = performance.now();
    for (let i = 0; i < 50; i++) {
      recordUsage({ calls: [{ tool: "read_files", args: { path: "a.js" }, result: { content: [{ type: "text", text: "ok" }] } }], session: { taskId: "t-1", model: "m-1" } });
    }
    const dtRec = performance.now() - tRec0;
    assert.ok(dtRec < 50, `expected 50 cached recordUsage calls < 50ms, got ${dtRec.toFixed(2)}ms`);
    const rep = usageFeature.actions.usage_report({});
    assert.equal(rep.total.calls, 50);
    flushUsageSync();
    assert.ok(fs.existsSync(path.join(multicaTmp, "usage", "usage.json")));
  } finally {
    if (prevHome === undefined) delete process.env.ALLDE_MULTICA_HOME;
    else process.env.ALLDE_MULTICA_HOME = prevHome;
    fs.rmSync(multicaTmp, { recursive: true, force: true });
  }

  // 3. Tooltip interceptors must not run querySelectorAll("*") on every DOM mutation
  for (const rel of [
    "recovered/shared/allde-workbench-bridge.mjs",
    "assets/resources/app/out/vs/workbench/contrib/webview/browser/pre/index.html",
    "recovered/web-remote-ui/app.js",
    "recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js"
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.doesNotMatch(src, /querySelectorAll\(\s*["']\*["']\s*\)/, `${rel} must not call querySelectorAll("*") inside MutationObserver tooltip sanitization`);
  }

  // 4. Non-blocking git/pool/software-manager/bridge-summary guardrails + dispose fix
  assert.match(fs.readFileSync(path.join(ROOT, "recovered/shared/workspace-activity.mjs"), "utf8"), /export async function gitUncommittedFilesAsync/);
  assert.match(fs.readFileSync(path.join(ROOT, "recovered/shared/automation-store.mjs"), "utf8"), /async function collectGitFactsAsync/);
  assert.match(fs.readFileSync(path.join(ROOT, "recovered/shared/provider-insights.mjs"), "utf8"), /async function pollArenaPoolChangesAsync/);
  assert.match(fs.readFileSync(path.join(ROOT, "recovered/shared/software-manager.mjs"), "utf8"), /EXTRA_PATH_DIRS_TTL_MS/);
  assert.match(fs.readFileSync(path.join(ROOT, "recovered/esm/000-extension.js/module-0114.mjs"), "utf8"), /getConnectionSummary\(\)/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "recovered/esm/000-extension.js/module-0177.mjs"), "utf8"), /inputGeneration\+\+/);
});

test("Holistic P0/P1/P2 performance guardrails: stat-cached stores, gated web-remote buffer, zero-childList tooltip observers, native reaper/DPAPI, lightweight GPU & bundles", async () => {
  const ROOT = path.resolve(import.meta.dirname, "..");

  // 1. AutomationService & StaffStore: mtimeNs:size:ino read cache hits on repeated readPeek()/read() and invalidates on write
  const { AutomationService } = await import("../recovered/shared/automation-store.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "allde-auto-cache-"));
  try {
    const svc = new AutomationService({ directory: tmp, leaseSweep: false });
    await svc.initialize();
    const origReadFileSync = fs.readFileSync;
    let storeReads = 0;
    let staffReads = 0;
    const storeFile = svc.file;
    const staffFile = svc.staff.store.file;
    fs.readFileSync = function (p, ...rest) {
      if (String(p) === storeFile) storeReads++;
      if (String(p) === staffFile) staffReads++;
      return origReadFileSync.call(this, p, ...rest);
    };
    try {
      svc._readCache = null;
      const p1 = svc.readPeek();
      const p2 = svc.readPeek();
      const r1 = svc.read();
      assert.equal(p1, p2, "repeated readPeek() must return cached object without re-reading disk");
      assert.notEqual(r1, p1, "read() must return isolated structuredClone copy");
      assert.equal(storeReads, 1, `expected exactly 1 disk read across 3 reads, got ${storeReads}`);
      const revBefore = p1.revision;
      await svc.mutate("bump", () => {});
      const p3 = svc.readPeek();
      assert.equal(p3.revision, revBefore + 1, "cache must invalidate after atomic write");

      await svc.staff.store.mutate("staff-init", () => {});
      staffReads = 0;
      const s1 = svc.staff.store.readPeek();
      const s2 = svc.staff.store.readPeek();
      const s3 = svc.staff.store.read();
      assert.equal(s1, s2, "StaffStore.readPeek() must hit stat cache");
      assert.notEqual(s3, s1, "StaffStore.read() must return structuredClone copy");
      assert.equal(staffReads, 1, `expected 1 StaffStore disk read across 3 reads, got ${staffReads}`);
      const staffRevBefore = s1.revision;
      await svc.staff.store.mutate("staff-bump", () => {});
      assert.equal(svc.staff.store.readPeek().revision, staffRevBefore + 1, "StaffStore cache must invalidate after mutate");
    } finally {
      fs.readFileSync = origReadFileSync;
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // 2. Web Remote webview push ring-buffer gated when no remote client is active
  const wrSrc = fs.readFileSync(path.join(ROOT, "recovered/esm/000-extension.js/web-remote.mjs"), "utf8");
  assert.match(wrSrc, /activeUntil:\s*0/, "web-remote.mjs must gate ocWrWvPush with activeUntil");
  assert.match(wrSrc, /OC_WR_WV\.clearBuffers/, "web-remote.mjs must clear buffered webview events on idle/stop");

  // 3. Root tooltip MutationObservers must NOT observe childList: true (prevents per-frame querySelectorAll storms)
  for (const rel of [
    "recovered/shared/allde-workbench-bridge.mjs",
    "assets/resources/app/out/vs/workbench/contrib/webview/browser/pre/index.html",
    "recovered/web-remote-ui/app.js",
    "recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js"
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.doesNotMatch(src, /obs\.observe\(\s*root\s*,\s*\{[^}]*childList:\s*true/, `${rel} root tooltip observer must not enable childList: true`);
  }

  // 4. Incremental MutationObserver in collaboration.js and OC_VEC_JS (no full fix(document.body) on every mutation)
  const collabJs = fs.readFileSync(path.join(ROOT, "recovered/standalone/resources/app/extensions/allde/media/task-workbench/collaboration.js"), "utf8");
  assert.doesNotMatch(collabJs, /new MutationObserver\(\(\) => \{\s*if \(t\) return;[\s\S]{0,120}fix\(document\.body\)/, "collaboration.js must use incremental dirty-node observer instead of full fix(document.body)");
  const m161 = fs.readFileSync(path.join(ROOT, "recovered/esm/000-extension.js/module-0161.mjs"), "utf8");
  assert.match(m161, /ocDetectArenaAsync/, "module-0161.mjs must provide async DPAPI detection for background arena sync");
  assert.match(m161, /pollArenaPoolChangesAsync/, "module-0161.mjs must use async pool change polling");

  // 5. Native helper ext-reaper & DPAPI unprotect + async pool polling + task summary IPC
  const helperSrc = fs.readFileSync(path.join(ROOT, "recovered/shared/native-helper.mjs"), "utf8");
  assert.match(helperSrc, /case "ext-reaper":/, "native-helper.mjs must implement ext-reaper command");
  const m114 = fs.readFileSync(path.join(ROOT, "recovered/esm/000-extension.js/module-0114.mjs"), "utf8");
  assert.match(m114, /import\s*\{[^}]*ensureNativeHelper[^}]*\}\s*from\s*"\.\/native-helper\.mjs"/, "module-0114.mjs must import ensureNativeHelper");
  assert.match(m114, /"ext-reaper"/, "module-0114.mjs must prefer native ext-reaper over PowerShell");
  assert.match(m114, /getTaskSummary\(lastRevision\)/, "BridgeManager must expose lightweight getTaskSummary(lastRevision)");
  const piSrc = fs.readFileSync(path.join(ROOT, "recovered/shared/provider-insights.mjs"), "utf8");
  assert.match(piSrc, /dpapi-unprotect/, "provider-insights.mjs must prefer native dpapi-unprotect helper before PowerShell fallback");
  const badgeSrc = fs.readFileSync(path.join(ROOT, "recovered/esm/027-workbench.desktop.main.js/allde-chat-taskbar-badge.mjs"), "utf8");
  assert.match(badgeSrc, /allde\.bridge\.getTaskSummary/, "taskbar badge must poll lightweight allde.bridge.getTaskSummary");

  // 6. Hidden-panel visibility gating & hookTimer cleanup
  const awSrc = fs.readFileSync(path.join(ROOT, "recovered/shared/automation-workbench.mjs"), "utf8");
  assert.match(awSrc, /dirtyPages/, "automation-workbench.mjs must defer updates for hidden panels");
  assert.match(awSrc, /clearInterval\(hookTimer\)/, "automation-workbench.mjs must stop hookTimer once hooks install");
  const waSrc = fs.readFileSync(path.join(ROOT, "recovered/shared/work-automation.mjs"), "utf8");
  assert.match(waSrc, /dirtyPages/, "work-automation.mjs must defer updates for hidden panels");

  // 7. Main process zero-shell PID check & workbench on-demand drop watchdog
  const m393 = fs.readFileSync(path.join(ROOT, "recovered/esm/006-main.js/module-0393.mjs"), "utf8");
  assert.match(m393, /process\.kill\(n,\s*0\)/, "ocIsPidAliveFast must use native process.kill(n, 0) instead of tasklist.exe");
  const m1476 = fs.readFileSync(path.join(ROOT, "recovered/esm/027-workbench.desktop.main.js/module-1476.mjs"), "utf8");
  assert.doesNotMatch(m1476, /setInterval\(\(\) => \{\s*const age = Date\.now\(\) - lastDragAt/, "drop overlay watchdog must be armed on demand, not a permanent 250ms setInterval");

  // 8. GPU backdrop-filter hygiene & production bundle minification/no-sourcemap
  const wbCss = fs.readFileSync(path.join(ROOT, "assets/resources/app/out/vs/workbench/workbench.desktop.main.css"), "utf8");
  assert.doesNotMatch(wbCss, /\.chat-scroll-down\s*\{[^}]*backdrop-filter:\s*blur/, ".chat-scroll-down over streaming chat must not trigger GPU backdrop-filter blur");
  const bridgeSrc = fs.readFileSync(path.join(ROOT, "recovered/shared/allde-workbench-bridge.mjs"), "utf8");
  assert.doesNotMatch(bridgeSrc, /\.ad-fluent-tooltip\s*\{[^}]*backdrop-filter:\s*blur/, ".ad-fluent-tooltip must not trigger heavy GPU backdrop-filter blur on every hover");
  const brSrc = fs.readFileSync(path.join(ROOT, "scripts/build-recovered.cjs"), "utf8");
  assert.match(brSrc, /minifyWhitespace:true/, "build-recovered.cjs must minify whitespace for faster V8 parse/load");
  assert.match(brSrc, /sourcemap:false/, "build-recovered.cjs must not ship 200MB+ source maps to runtime");
});

test("Windows ExtReaper reaps leaked children while sparing spawn-clean and coordinated-update-v2 live updaters", { skip: process.platform !== "win32" }, async () => {
  const cp = await import("node:child_process");
  const { ensureNativeHelper } = await import("../recovered/shared/native-helper.mjs");
  const helper = await ensureNativeHelper();
  assert.ok(helper && fs.existsSync(helper), "native helper must compile cleanly");

  const alive = (pid) => {
    if (!pid) return false;
    try { process.kill(pid, 0); return true; } catch (e) { return e && e.code === "EPERM"; }
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const killSafe = (pid) => { if (!pid) return; try { process.kill(pid, "SIGKILL"); } catch {} };

  // Fake extHost that spawns: (A) normal child, (B) spawn-clean child, (C) fallback --coordinated-update-v2 child
  const parentScript = `
    const cp = require('node:child_process');
    const helper = process.argv[1];
    process.stdin.once('data', () => {
      const a = cp.spawn(process.execPath, ['-e', 'setInterval(()=>{},60000)'], { detached: true, stdio: 'ignore', windowsHide: true });
      a.unref();
      const bOut = cp.execFileSync(helper, ['spawn-clean', process.cwd(), process.execPath, '-e', 'setInterval(()=>{},60000)'], { encoding: 'utf8', windowsHide: true }).trim();
      const c = cp.spawn(process.execPath, ['-e', 'setInterval(()=>{},60000)', '--', '--coordinated-update-v2', 'testdigest'], { detached: true, stdio: 'ignore', windowsHide: true });
      c.unref();
      console.log(JSON.stringify({ a: a.pid, b: Number(bOut), c: c.pid }));
    });
    setInterval(() => {}, 60000);
  `;

  const fakeEh = cp.spawn(process.execPath, ["-e", parentScript, helper], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  let pids = { a: 0, b: 0, c: 0 };
  let reaper = null;
  try {
    // Attach ExtReaper to fakeEh BEFORE it spawns children
    reaper = cp.spawn(helper, ["ext-reaper", String(fakeEh.pid), "0", ""], { stdio: "ignore", windowsHide: true });
    await wait(500);
    const linePromise = new Promise((resolve, reject) => {
      let buf = "";
      const timer = setTimeout(() => reject(new Error("timed out waiting for fakeEh child pids")), 10000);
      fakeEh.stdout.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        const nl = buf.indexOf("\n");
        if (nl >= 0) {
          clearTimeout(timer);
          resolve(JSON.parse(buf.slice(0, nl).trim()));
        }
      });
    });
    fakeEh.stdin.write("go\n");
    pids = await linePromise;
    assert.ok(alive(pids.a), "normal child A should be alive before extHost exits");
    assert.ok(alive(pids.b), "spawn-clean child B should be alive before extHost exits");
    assert.ok(alive(pids.c), "fallback updater child C should be alive before extHost exits");

    // Exit fakeEh -> ExtReaper waits 1.5s then reaps job
    fakeEh.kill("SIGKILL");
    await wait(3200);

    assert.equal(alive(pids.a), false, "leaked normal child A must be terminated by ExtReaper");
    assert.equal(alive(pids.b), true, "spawn-clean detached child B must break away from ExtReaper JobObject and survive");
    assert.equal(alive(pids.c), true, "fallback --coordinated-update-v2 updater child C must be spared by ExtReaper");

    // Verify native helper version advertises breakaway and exit-sweep also spares --coordinated-update-v2 children
    const ver = cp.execFileSync(helper, ["--version"], { encoding: "utf8", windowsHide: true }).trim();
    assert.match(ver, /\bbreakaway\b/i, "native helper --version must advertise breakaway support");
    const sweepParent = cp.spawn(process.execPath, ["-e", `
      const cp = require('node:child_process');
      const n = cp.spawn(process.execPath, ['-e', 'setInterval(()=>{},60000)'], { detached: true, stdio: 'ignore', windowsHide: true }); n.unref();
      const u = cp.spawn(process.execPath, ['-e', 'setInterval(()=>{},60000)', '--', '--coordinated-update-v2', 'testdigest'], { detached: true, stdio: 'ignore', windowsHide: true }); u.unref();
      console.log(JSON.stringify({ n: n.pid, u: u.pid }));
      setInterval(() => {}, 60000);
    `], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
    let sp = { n: 0, u: 0 };
    try {
      sp = await new Promise((resolve, reject) => {
        let buf = "";
        const t = setTimeout(() => reject(new Error("timeout waiting for sweepParent")), 8000);
        sweepParent.stdout.on("data", (d) => {
          buf += d.toString("utf8");
          const nl = buf.indexOf("\n");
          if (nl >= 0) { clearTimeout(t); resolve(JSON.parse(buf.slice(0, nl).trim())); }
        });
      });
      cp.execFileSync(helper, ["exit-sweep", String(sweepParent.pid), os.tmpdir()], { windowsHide: true, timeout: 15000 });
      await wait(300);
      assert.equal(alive(sp.n), false, "exit-sweep must kill normal child processes");
      assert.equal(alive(sp.u), true, "exit-sweep must spare --coordinated-update-v2 live updater processes");
    } finally {
      killSafe(sweepParent.pid);
      killSafe(sp.n);
      killSafe(sp.u);
    }
  } finally {
    killSafe(fakeEh.pid);
    killSafe(reaper?.pid);
    killSafe(pids.a);
    killSafe(pids.b);
    killSafe(pids.c);
  }
});

test("Windows live updater escapes strict non-breakaway KILL_ON_JOB_CLOSE JobObject and completes coordinated swap", { skip: process.platform !== "win32" }, async () => {
  const cp = await import("node:child_process");
  const crypto = await import("node:crypto");
  const ROOT = path.resolve(import.meta.dirname, "..");
  const updaterSrc = path.join(ROOT, "scripts", "apply-live-update.cjs");
  const win = process.env.WINDIR || process.env.SystemRoot || "C:\\Windows";
  const csc = [
    path.join(win, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe"),
    path.join(win, "Microsoft.NET", "Framework", "v4.0.30319", "csc.exe")
  ].find((p) => fs.existsSync(p));
  assert.ok(csc, "csc.exe must exist on Windows");

  const area = fs.mkdtempSync(path.join(os.tmpdir(), "allde-upd-esc-test-"));
  const fakeSrc = path.join(area, "src");
  const fakeDst = path.join(area, "dst");
  const customTmp = path.join(area, "tmp");
  fs.mkdirSync(customTmp, { recursive: true });
  const workDir = fs.mkdtempSync(path.join(customTmp, "allde-switch-"));
  try {
    fs.mkdirSync(fakeSrc, { recursive: true });
    fs.mkdirSync(fakeDst, { recursive: true });
    const mk = (dir, files) => {
      const entries = [];
      for (const [rel, text] of Object.entries(files)) {
        const abs = path.join(dir, rel);
        const buf = Buffer.from(text, "utf8");
        fs.writeFileSync(abs, buf);
        entries.push({ path: rel, rel, bytes: buf.length, sha256: crypto.createHash("sha256").update(buf).digest("hex"), sourceMtimeMs: fs.statSync(abs).mtimeMs });
      }
      const rec = { version: "test", packageId: "test", sourceCommit: "test", files: entries };
      fs.writeFileSync(path.join(dir, "ALLDE-RELEASE.json"), JSON.stringify(rec, null, 2) + "\n", "utf8");
      return rec;
    };
    mk(fakeDst, { "ver.txt": "old\n" });
    const srcRec = mk(fakeSrc, { "ver.txt": "new\n" });
    const digest = crypto.createHash("sha256").update(JSON.stringify(srcRec)).digest("hex");
    const handoffId = crypto.randomUUID();
    const tmpWorker = path.join(workDir, "update.cjs");
    fs.copyFileSync(updaterSrc, tmpWorker);

    // Compile tiny strict non-breakaway KILL_ON_JOB_CLOSE host that launches updater inside the job,
    // waits for ready, writes go, then IMMEDIATELY closes the job handle (killing anything still in the job).
    const hostCs = path.join(area, "host.cs");
    const hostExe = path.join(area, "host.exe");
    fs.writeFileSync(hostCs, `
using System;
using System.IO;
using System.Diagnostics;
using System.Runtime.InteropServices;
class Host {
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr a, string n);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr j, IntPtr p);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetInformationJobObject(IntPtr j, int cls, IntPtr buf, uint len);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool CloseHandle(IntPtr h);
  static int Main(string[] args) {
    string node = args[0], worker = args[1], src = args[2], dst = args[3], digest = args[4], handoff = args[5], tmp = args[6], workDir = args[7];
    IntPtr job = CreateJobObject(IntPtr.Zero, null);
    IntPtr buf = Marshal.AllocHGlobal(144);
    for (int i = 0; i < 144; i++) Marshal.WriteByte(buf, i, 0);
    Marshal.WriteInt32(buf, 16, 0x2000); // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE only (no breakaway)
    SetInformationJobObject(job, 9, buf, 144);
    Marshal.FreeHGlobal(buf);
    var psi = new ProcessStartInfo(node, "\\"" + worker + "\\" --source \\"" + src + "\\" --target \\"" + dst + "\\" --coordinated-update-v2 " + digest + " --no-relaunch");
    psi.UseShellExecute = false; psi.CreateNoWindow = true; psi.WorkingDirectory = tmp;
    psi.EnvironmentVariables["TEMP"] = tmp; psi.EnvironmentVariables["TMP"] = tmp;
    var p = Process.Start(psi);
    AssignProcessToJobObject(job, p.Handle);
    string ready = Path.Combine(workDir, "ready");
    string goTmp = Path.Combine(workDir, "go.tmp");
    string go = Path.Combine(workDir, "go");
    for (int i = 0; i < 150 && !File.Exists(ready); i++) System.Threading.Thread.Sleep(100);
    if (!File.Exists(ready)) { CloseHandle(job); return 2; }
    File.WriteAllText(goTmp, "{\\"digest\\":\\"" + digest + "\\",\\"id\\":\\"" + handoff + "\\"}");
    File.Move(goTmp, go);
    CloseHandle(job); // Immediately terminates everything still inside the job!
    return 0;
  }
}
`);
    cp.execFileSync(csc, ["/nologo", "/target:exe", `/out:${hostExe}`, hostCs], { windowsHide: true });
    cp.execFileSync(hostExe, [process.execPath, tmpWorker, fakeSrc, fakeDst, digest, handoffId, customTmp, workDir], { windowsHide: true, timeout: 25000 });

    const deadline = Date.now() + 15000;
    while (Date.now() < deadline && fs.readFileSync(path.join(fakeDst, "ver.txt"), "utf8").trim() !== "new") {
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(fs.readFileSync(path.join(fakeDst, "ver.txt"), "utf8").trim(), "new", "escaped updater must survive KILL_ON_JOB_CLOSE and complete atomic swap");
    const dstRec = JSON.parse(fs.readFileSync(path.join(fakeDst, "ALLDE-RELEASE.json"), "utf8"));
    assert.equal(dstRec.updateHandoffId, handoffId, "updated receipt must record matching handoffId");
  } finally {
    await new Promise((r) => setTimeout(r, 400));
    try { fs.rmSync(area, { recursive: true, force: true }); } catch {}
  }
});

test("Chat, preview, session-open, IPC polling, and checkpoint performance guardrails", async () => {
  const ROOT = path.resolve(import.meta.dirname, "..");
  const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

  // 1. Live unit test: allde-workbench-bridge loadPeerStore raw-string cache avoids repeated JSON.parse per chat row
  const { recordAiPeerTurnMeta, resolveAiPeerMetaForRequest } = await import("../recovered/shared/allde-workbench-bridge.mjs");
  let backing = new Map();
  let getCalls = 0;
  const mockStorage = {
    get(key, _scope, fb) {
      getCalls++;
      return backing.has(key) ? backing.get(key) : fb;
    },
    store(key, val) {
      backing.set(key, String(val));
    }
  };
  recordAiPeerTurnMeta(mockStorage, "vscode-chat-session://local/abc", "req-1", "hello peer", { surface: "collab", surfaceLabel: "协作", name: "小助" });
  const origParse = JSON.parse;
  let parseCount = 0;
  JSON.parse = (...args) => { parseCount++; return origParse(...args); };
  try {
    for (let i = 0; i < 200; i++) {
      const hit = resolveAiPeerMetaForRequest({ sessionResource: "vscode-chat-session://local/abc", requestId: "req-1" }, mockStorage);
      assert.equal(hit?.name, "小助");
    }
    assert.equal(parseCount, 0, "cached loadPeerStore must perform 0 JSON.parse calls on unchanged storage raw value");
    // External mutation invalidates cache immediately
    const cur = origParse(backing.get("allde.aiPeerMessages.v1"));
    cur["vscode-chat-session://local/abc::req::req-2"] = { surface: "chat", surfaceLabel: "AI", name: "外部写入" };
    backing.set("allde.aiPeerMessages.v1", JSON.stringify(cur));
    const hit2 = resolveAiPeerMetaForRequest({ sessionResource: "vscode-chat-session://local/abc", requestId: "req-2" }, mockStorage);
    assert.equal(hit2?.name, "外部写入");
    assert.equal(parseCount, 1, "external storage update must trigger exactly 1 re-parse");
  } finally {
    JSON.parse = origParse;
  }

  // 2. Live unit test: StepCheckpointStore writes compact JSON and stat-caches readIndex
  const { StepCheckpointStore } = await import("../recovered/shared/step-checkpoints.mjs");
  const cpDir = fs.mkdtempSync(path.join(os.tmpdir(), "allde-cp-perf-"));
  const wsDir = path.join(cpDir, "ws");
  fs.mkdirSync(wsDir, { recursive: true });
  try {
    const cpStore = new StepCheckpointStore(path.join(cpDir, "store"));
    const sampleIdx = {
      version: 1,
      seq: 50,
      steps: Array.from({ length: 120 }, (_, i) => ({ id: `step-${i}`, seq: i + 1, tool: "edit_file", file: `src/f${i}.ts`, ts: 1700000000000 + i }))
    };
    cpStore.writeIndex(wsDir, sampleIdx);
    const rawDisk = fs.readFileSync(cpStore.indexFile(wsDir), "utf8");
    assert.ok(!rawDisk.includes("\n  "), "StepCheckpointStore index.json must be compact JSON without pretty-print indentation bloat");
    const first = cpStore.readIndex(wsDir);
    assert.equal(first.steps.length, 120);
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) {
      const hit = cpStore.readIndex(wsDir);
      assert.equal(hit.seq, 50);
    }
    const dt = performance.now() - t0;
    assert.ok(dt < 50, `50 stat-cached readIndex calls should take < 50ms, got ${dt.toFixed(2)}ms`);
  } finally {
    try { fs.rmSync(cpDir, { recursive: true, force: true }); } catch {}
  }

  // 3. Static & architectural guardrails for P0/P1 chat, preview, and IPC fixes
  const mod2501 = read("recovered/esm/027-workbench.desktop.main.js/module-2501.mjs");
  assert.doesNotMatch(mod2501, /setInterval\(\(\) => \{\s*if \(!this\.shuttingDown\) void this\.ocPollExternalSessions\(\);\s*\}, 900\)/, "ChatSessionStore must not unconditionally poll all directories every 900ms");
  assert.match(mod2501, /this\._ocDirtyScopes/, "ChatSessionStore must track per-directory dirty scopes to avoid full-dir lstat storms");
  assert.match(mod2501, /this\._ocPendingWriteBySession/, "ChatSessionStore readSession must only await writes for the same sessionId");
  assert.match(mod2501, /const PROBE_BYTES = 65536;/, "ocDiskHasRequests must probe first 64KB before reading multi-MB session files");
  assert.match(mod2501, /structuredClone\(snapData\)/, "readSession must prefer structuredClone over JSON.parse(JSON.stringify)");

  const mod2502 = read("recovered/esm/027-workbench.desktop.main.js/module-2502.mjs");
  assert.match(mod2502, /delete cleanMeta\.toolContext;/, "ocTrimRequestObjectForHub must strip result.metadata.toolContext (15MB+ payload)");
  assert.match(mod2502, /new RunOnceScheduler\(\(\) => \{\s*void this\.flush\(\);\s*\}, 1200\)/, "AllDeSharedChat must coalesce streaming publishes to >= 1200ms baseline");

  const mod0185 = read("recovered/esm/000-extension.js/module-0185.mjs");
  assert.match(mod0185, /this\.atomic\(this\.file\("windows", this\.windowId\), safe, \{ sync: false \}\)/, "publishWindow heartbeat must not force fsync on every 5s tick");
  assert.match(mod0185, /const nameSet = new Set\(names\);/, "listChats must prune summaryCache in O(N) using a Set");

  const mod2765 = read("recovered/esm/027-workbench.desktop.main.js/module-2765.mjs");
  assert.doesNotMatch(mod2765, /observer\.observe\(part, \{ childList: true, subtree: true, characterData: true \}\)/, "module-2765 must not attach a dead subtree+characterData MutationObserver for disabled ocTagModeTab");

  const animCont = read("recovered/esm/027-workbench.desktop.main.js/allde-anim-continuity.mjs");
  assert.doesNotMatch(animCont, /new\s+(?:[\w$.]+\.)?MutationObserver/, "allde-anim-continuity must use animationstart only (zero document-wide MutationObserver)");
  assert.doesNotMatch(animCont, /getAnimations\(\{\s*subtree:\s*true\s*\}\)/, "allde-anim-continuity must never call subtree getAnimations style recalcs");

  const badge = read("recovered/esm/027-workbench.desktop.main.js/allde-chat-taskbar-badge.mjs");
  assert.match(badge, /_collectPassWidgetState\(\)/, "AllDeChatTaskbarBadge must precompute foreground/waiting widgets once per _update pass");
  assert.match(badge, /_scheduleSaveReplyTaskCache\(\)/, "AllDeChatTaskbarBadge must debounce localStorage reply task cache writes");
  assert.doesNotMatch(badge, /Array\.from\(\{ length: 33 \}/, "AllDeChatTaskbarBadge must not synchronously rasterize all 33 pixel sizes");

  const roundPrev = read("recovered/shared/allde-round-preview.mjs");
  assert.doesNotMatch(roundPrev, /\.innerText\b/, "allde-round-preview must use textContent instead of layout-forcing innerText");
  assert.match(roundPrev, /const req = last\(model\);\s*if \(!req\?\.response\?\.isComplete\) return false;/, "watchRoundWidget must bail in O(1) during streaming before reading DOM layout");

  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/allde-file-preview.mjs",
    "recovered/esm/018-sessions.desktop.main.js/allde-file-preview.mjs"
  ]) {
    const fp = read(rel);
    assert.match(fp, /var OC_FP_TEXT_LIMIT = 2 \* 1024 \* 1024;/, `${rel} must cap text preview reads to 2 MB`);
    assert.doesNotMatch(fp, /\.oc-fp-backdrop\{[^}]*backdrop-filter:blur/, `${rel} must not apply full-screen backdrop-filter blur on preview modal`);
    assert.match(fp, /new IntersectionObserver/, `${rel} PDF preview must lazy-render pages via IntersectionObserver`);
  }
  assert.doesNotMatch(read("recovered/esm/027-workbench.desktop.main.js/allde-file-preview.mjs"), /attachObserver\.observe\(doc\.documentElement/, "inline HTML preview must not attach per-row documentElement MutationObservers");

  const replyEnh = read("recovered/shared/allde-reply-enhance.mjs");
  assert.doesNotMatch(replyEnh, /this\._attachObs\.observe\(this\.doc\.documentElement/, "OcInlineWidgetPart must not attach per-widget documentElement MutationObservers");
  assert.match(replyEnh, /this\._renderTimer = setTimeout/, "OcDocCardPart must throttle streaming _render updates");

  const quotes = read("recovered/esm/027-workbench.desktop.main.js/chat-message-quotes.mjs");
  assert.doesNotMatch(quotes, /\.innerText\b/, "chat-message-quotes must not force layout via innerText");
  assert.match(quotes, /blockquote:not\(\[data-severity\]\)/, "chat-message-quotes must skip callout blockquotes");

  const comp = read("recovered/esm/027-workbench.desktop.main.js/allde-companion.mjs");
  assert.match(comp, /let resizeObserved = false;/, "allde-companion must only attach ResizeObserver while browser disclosure slot is visible");

  const mod1566 = read("recovered/esm/027-workbench.desktop.main.js/module-1566.mjs");
  assert.match(mod1566, /t\.ocEmptyDirty/, "PartLayout.layout must only probe empty title when title DOM actually mutated");

  for (const cssRel of [
    "assets/resources/app/out/vs/workbench/workbench.desktop.main.css",
    "assets/resources/app/out/vs/sessions/sessions.desktop.main.css"
  ]) {
    const css = read(cssRel);
    assert.doesNotMatch(css, /\.monaco-hover\s*\{[^}]*backdrop-filter:\s*blur/, `${cssRel} must not apply backdrop-filter blur on .monaco-hover (stalls chat preview hover)`);
    assert.doesNotMatch(css, /\.interactive-session details\[open\] > :not\(summary\)\s*\)\s*\{\s*animation:/, `${cssRel} must not animate all details[open] children in chat`);
  }
});
