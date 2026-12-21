import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

globalThis._VSCODE_NLS_MESSAGES = new Proxy([], {
  get: (_t, prop) => (typeof prop === "string" && /^\d+$/.test(prop) ? `nls-${prop}` : undefined)
});
if (typeof globalThis.window === "undefined") {
  globalThis.window = globalThis;
}
if (typeof globalThis.self === "undefined") {
  globalThis.self = globalThis;
}
if (typeof globalThis.navigator === "undefined") {
  Object.defineProperty(globalThis, "navigator", {
    value: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", language: "zh-CN", platform: "Win32" },
    configurable: true
  });
}
if (typeof globalThis.location === "undefined") {
  globalThis.location = { href: "vscode-file://vscode-app/", protocol: "vscode-file:", search: "" };
}
if (typeof globalThis.document === "undefined") {
  const dummyEl = () => ({
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {},
    removeAttribute() {},
    appendChild(c) { return c; },
    addEventListener() {},
    removeEventListener() {}
  });
  globalThis.document = {
    createElement: dummyEl,
    createElementNS: dummyEl,
    head: dummyEl(),
    body: dummyEl(),
    documentElement: dummyEl(),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {}
  };
}
if (typeof globalThis.HTMLElement === "undefined") {
  globalThis.HTMLElement = class HTMLElement {};
  globalThis.Element = class Element {};
  globalThis.Node = class Node {};
  globalThis.SVGElement = class SVGElement {};
  globalThis.UIEvent = class UIEvent extends Event {};
  globalThis.MouseEvent = class MouseEvent extends globalThis.UIEvent {};
  globalThis.PointerEvent = class PointerEvent extends globalThis.MouseEvent {};
  globalThis.KeyboardEvent = class KeyboardEvent extends globalThis.UIEvent {};
  globalThis.FocusEvent = class FocusEvent extends globalThis.UIEvent {};
  globalThis.DragEvent = class DragEvent extends globalThis.MouseEvent {};
  globalThis.MutationObserver = class MutationObserver { observe() {} disconnect() {} };
  globalThis.ResizeObserver = class ResizeObserver { observe() {} disconnect() {} };
  globalThis.CSSStyleSheet = class CSSStyleSheet { replaceSync() {} };
  globalThis.customElements = { get: () => undefined, define() {} };
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
}

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const { ocPassThroughPopup: wbPassThroughPopup } = await import("../recovered/esm/027-workbench.desktop.main.js/module-0471.mjs");
const { ocPassThroughPopup: sessPassThroughPopup } = await import("../recovered/esm/018-sessions.desktop.main.js/module-0471.mjs");
const { createKeepOpenPickerDelegate: wbCreateKeepOpenDelegate } = await import("../recovered/esm/027-workbench.desktop.main.js/module-2058.mjs");
const { createKeepOpenPickerDelegate: sessCreateKeepOpenDelegate } = await import("../recovered/esm/018-sessions.desktop.main.js/module-2052.mjs");
const { ChatModelConfigurationStore: WbConfigStore } = await import("../recovered/esm/027-workbench.desktop.main.js/module-2052.mjs");
const { ChatModelConfigurationStore: SessConfigStore } = await import("../recovered/esm/018-sessions.desktop.main.js/module-2046.mjs");
const { ChatInputModelSelectionController: WbSelectionController } = await import("../recovered/esm/027-workbench.desktop.main.js/module-2050.mjs");
const { ChatInputModelSelectionController: SessSelectionController } = await import("../recovered/esm/018-sessions.desktop.main.js/module-2044.mjs");
const { Emitter } = await import("../recovered/esm/027-workbench.desktop.main.js/module-0017.mjs");
const { buildTempDeployBundle, buildTempDeployBundleAsync } = require(path.join(root, "recovered", "cloud-extension", "lib", "ssh-manager.js"));

for (const [label, passThroughPopup] of [
  ["027-workbench", wbPassThroughPopup],
  ["018-sessions", sessPassThroughPopup]
]) {
  test(`${label} ocPassThroughPopup keeps Shadow DOM menus open on item pointerdown and closes on outside/anchor clicks`, () => {
    const listeners = new Map();
    const mockWin = {
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      setTimeout: () => 1
    };
    const dispatch = (type, event) => {
      for (const fn of [...(listeners.get(type) ?? [])]) {
        fn(event);
      }
    };

    const shadowHost = { nodeType: 1, contains: () => false, matches: () => false };
    const menuItem = { nodeType: 1, contains: () => false, matches: () => false };
    const container = {
      nodeType: 1,
      ownerDocument: { defaultView: mockWin },
      // Across Shadow DOM boundary, container.contains(shadowHost) is false!
      contains: (node) => node === container || node === menuItem
    };
    const anchor = {
      nodeType: 1,
      contains: (node) => node === anchor
    };

    let hideCalls = 0;
    const sub = passThroughPopup(container, [], () => anchor, () => { hideCalls++; });

    // 1. Clicking an item inside Shadow DOM ContextView: e.target is retargeted to shadowHost, composedPath includes container
    dispatch("pointerdown", {
      target: shadowHost,
      composedPath: () => [menuItem, container, { nodeType: 11 }, shadowHost, mockWin],
      preventDefault() {},
      stopImmediatePropagation() {}
    });
    assert.equal(hideCalls, 0, "pointerdown inside Shadow DOM menu must NOT prematurely hide the popup");

    // 2. Clicking submenu / hover overlay inside Shadow DOM must NOT hide the popup
    const hoverOverlay = {
      nodeType: 1,
      matches: (sel) => sel.includes(".monaco-submenu")
    };
    dispatch("pointerdown", {
      target: shadowHost,
      composedPath: () => [hoverOverlay, { nodeType: 11 }, shadowHost, mockWin],
      preventDefault() {},
      stopImmediatePropagation() {}
    });
    assert.equal(hideCalls, 0, "pointerdown on submenu/hover must NOT hide the popup");

    // 3. Clicking the anchor button toggles the popup closed and swallows the follow-up click
    let prevented = false;
    let stopped = false;
    dispatch("pointerdown", {
      target: anchor,
      composedPath: () => [anchor, mockWin],
      preventDefault() { prevented = true; },
      stopImmediatePropagation() { stopped = true; }
    });
    assert.equal(hideCalls, 1, "pointerdown on anchor must close popup");
    assert.equal(prevented && stopped, true, "pointerdown on anchor must swallow event to prevent immediate re-open");

    // 4. Clicking outside closes the popup without swallowing outside click
    const outside = { nodeType: 1, contains: () => false, matches: () => false };
    let outsidePrevented = false;
    dispatch("pointerdown", {
      target: outside,
      composedPath: () => [outside, mockWin],
      preventDefault() { outsidePrevented = true; },
      stopImmediatePropagation() {}
    });
    assert.equal(hideCalls, 2, "pointerdown outside must close popup");
    assert.equal(outsidePrevented, false, "pointerdown outside must pass through");

    sub.dispose();
  });
}

for (const [label, createDelegate, StoreClass] of [
  ["027-workbench", wbCreateKeepOpenDelegate, WbConfigStore],
  ["018-sessions", sessCreateKeepOpenDelegate, SessConfigStore]
]) {
  test(`${label} Thinking Effort keep-open picker updates checkmark in 0ms even while disk persistence is slow or fails`, async () => {
    const storageMap = new Map();
    const storage = {
      get: (k) => storageMap.get(k),
      store: (k, v) => storageMap.set(k, String(v)),
      remove: (k) => storageMap.delete(k)
    };
    const onChange = new Emitter();
    let releaseSave;
    const slowSaveGate = new Promise((r) => { releaseSave = r; });
    const schema = {
      properties: {
        reasoningEffort: { type: "string", group: "navigation", enum: ["low", "medium", "high", "xhigh"], default: "medium" }
      }
    };
    const lms = {
      onDidChangeLanguageModels: onChange.event,
      lookupLanguageModel: (id) => ({ id, configurationSchema: schema }),
      getModelConfiguration: () => ({ reasoningEffort: "medium" }),
      setModelConfiguration: async () => {
        await slowSaveGate;
      }
    };

    const store = new StoreClass(() => "chat.modelConfiguration.panel", lms, storage, () => null, () => false);
    const updates = [];
    const mockActionWidgetService = {
      focusItemById() {},
      hide() {},
      updateItems(items, focusId, relayout) {
        updates.push({ items, focusId, relayout });
      }
    };
    const buildItems = () => {
      const cur = store.getModelConfiguration("allde/claude-opus-4-7")?.reasoningEffort ?? "medium";
      return ["low", "medium", "high", "xhigh"].map((v) => ({
        kind: "action",
        checked: cur === v,
        item: {
          id: `navigation.${v}`,
          checked: cur === v,
          run: () => store.setModelConfiguration("allde/claude-opus-4-7", { reasoningEffort: v })
        }
      }));
    };

    const delegate = createDelegate(mockActionWidgetService, {
      rebuild: buildItems,
      isOpen: () => true,
      keepOpen: () => true
    });

    const highAction = buildItems().find((i) => i.item.id === "navigation.high").item;
    const selectPromise = delegate.onSelect(highAction, false);

    // Must already have updated checkmark synchronously BEFORE slowSaveGate resolves!
    assert.equal(updates.length, 1, "keep-open picker must refresh items synchronously before async disk save finishes");
    assert.equal(updates[0].relayout, true, "keep-open picker must request relayout");
    assert.equal(updates[0].items.find((i) => i.item.id === "navigation.high").checked, true);

    releaseSave();
    await selectPromise;
    assert.equal(updates.at(-1).items.find((i) => i.item.id === "navigation.high").checked, true);
    store.dispose();
    onChange.dispose();
  });
}

for (const [label, ControllerClass] of [
  ["027-workbench", WbSelectionController],
  ["018-sessions", SessSelectionController]
]) {
  test(`${label} ChatInputModelSelectionController upgrades persisted stub models to live catalog metadata with configurationSchema`, () => {
    const liveModel = {
      identifier: "allde/prov::gpt-5.4",
      metadata: {
        vendor: "allde",
        id: "prov::gpt-5.4",
        name: "GPT-5.4",
        family: "gpt-5",
        capabilities: { agentMode: true, toolCalling: true },
        configurationSchema: {
          properties: {
            reasoningEffort: { type: "string", group: "navigation", enum: ["low", "medium", "high"], default: "medium" }
          }
        }
      }
    };
    const persistedStub = {
      identifier: "allde/prov::gpt-5.4",
      metadata: { vendor: "allde", id: "prov::gpt-5.4", name: "GPT-5.4" }
    };
    const subscribeEmitter = new Emitter();
    let intended;
    const ctl = new ControllerClass({
      getCurrentSessionType: () => "local",
      isEmpty: () => false,
      getModels: () => [liveModel],
      getAllModels: () => [liveModel],
      isAwaitingSessionModels: () => false,
      getConfiguredModelValue: () => undefined,
      isModelSupportedHere: () => true,
      getDeclaredDefaultModel: (ms) => ms[0],
      subscribeToModelChanges: subscribeEmitter.event,
      getBoundConversationKey: () => "vscode-chat-session://local/conv-schema",
      getIntentHolder: () => ({ get intendedModel() { return intended; }, setIntendedModel(v) { intended = v; } }),
      restoreModelConfiguration: () => {},
      applyModel: () => {}
    }, { report: () => {} });

    ctl.syncFromConversationState(persistedStub, { reasoningEffort: "high" }, "local", "vscode-chat-session://local/conv-schema", false, "sessionRestore");
    assert.strictEqual(ctl.currentModel.get(), liveModel, "must upgrade persisted stub to live model carrying configurationSchema");
    assert.ok(ctl.currentModel.get()?.metadata?.configurationSchema?.properties?.reasoningEffort);

    ctl.dispose();
    subscribeEmitter.dispose();
  });
}

test("Config file saves skip save participants & CSS split-button :active targets individual sections", () => {
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-2737.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-2712.mjs",
    "recovered/esm/027-workbench.desktop.main.js/module-3738.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-3876.mjs"
  ]) {
    const src = read(rel);
    assert.match(src, /skipSaveParticipants:\s*true/, `${rel} must skip save participants to prevent Extension Host RPC stalls`);
  }
  for (const cssRel of [
    "assets/resources/app/out/vs/workbench/workbench.desktop.main.css",
    "assets/resources/app/out/vs/sessions/sessions.desktop.main.css"
  ]) {
    const css = read(cssRel);
    assert.ok(css.includes(".interactive-input-part .chat-input-picker-item .action-label:not(.model-picker-split)"), `${cssRel} must exclude .model-picker-split from whole-container :active scale`);
    assert.ok(css.includes(".interactive-input-part .chat-input-picker-item .action-label.model-picker-split > .model-picker-section:not(.disabled)"), `${cssRel} must scale individual .model-picker-section on :active`);
  }
});

test("buildTempDeployBundleAsync matches sync bundle output without blocking event loop", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "oc-async-bundle-test-"));
  try {
    const synRoot = path.join(tmp, "install");
    const synApp = path.join(synRoot, "resources", "app");
    const synExt = path.join(synApp, "extensions", "allde");
    fs.cpSync(path.join(root, "recovered", "cloud-server"), path.join(synRoot, "cloud-server"), { recursive: true });
    for (let i = 0; i < 40; i++) {
      const p = path.join(synExt, "dist", `chunk-${i}.js`);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, `export const id = ${i};\n`);
    }
    fs.writeFileSync(path.join(synExt, "dist", "extension.js"), "console.log('ok');\n");
    fs.writeFileSync(path.join(synExt, "package.json"), JSON.stringify({ name: "allde", version: "0.13.3" }));

    const syncBundle = buildTempDeployBundle({ appRoot: synApp, targetKind: "posix" });
    const asyncBundle = await buildTempDeployBundleAsync({ appRoot: synApp, targetKind: "posix" });
    try {
      assert.equal(asyncBundle.count, syncBundle.count);
      assert.equal(asyncBundle.totalBytes, syncBundle.totalBytes);
    } finally {
      syncBundle.cleanup();
      asyncBundle.cleanup();
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
