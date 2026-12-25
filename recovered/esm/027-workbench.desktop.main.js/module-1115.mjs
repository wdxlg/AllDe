// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/webview/browser/webviewWindowDragMonitor.ts
import { Disposable } from "./module-0012.mjs";
import { EventType, addDisposableListener } from "./module-0075.mjs";


// src/vs/workbench/contrib/webview/browser/webviewWindowDragMonitor.ts
function isAlldeCanvasWebview(webview) {
  const vt = typeof webview?.providedViewType === "string" ? webview.providedViewType : "";
  return vt === "allde.workflows" || vt.startsWith("allde.workflows.") || vt === "allde.collaboration" || vt.startsWith("allde.collaboration.");
}
function isExternalFileDragEvent(event, targetWindow) {
  try {
    if (globalThis.__ocDomDockDrag || targetWindow?.document?.body?.classList?.contains("oc-ae-dragging")) {
      return false;
    }
    const types = event?.dataTransfer?.types;
    if (!types) return false;
    if (typeof types.includes === "function") {
      return types.includes("Files") || types.includes("text/uri-list") || types.includes("ResourceURLs");
    }
    for (let i = 0; i < types.length; i++) {
      if (types[i] === "Files" || types[i] === "text/uri-list" || types[i] === "ResourceURLs") return true;
    }
  } catch {}
  return false;
}
var WebviewWindowDragMonitor = class extends Disposable {
  constructor(targetWindow, getWebview) {
    super();
    const onDragStart = () => {
      getWebview()?.windowDidDragStart();
    };
    const onDragEnd = () => {
      getWebview()?.windowDidDragEnd();
    };
    const shouldPassThroughToWebview = (event) => {
      const wv = getWebview?.();
      if (isAlldeCanvasWebview(wv)) {
        if (event?.shiftKey) return false;
        return isExternalFileDragEvent(event, targetWindow);
      }
      return Boolean(event?.shiftKey);
    };
    this._register(addDisposableListener(targetWindow, EventType.DRAG_START, () => {
      onDragStart();
    }));
    this._register(addDisposableListener(targetWindow, EventType.DRAG_END, onDragEnd));
    this._register(addDisposableListener(targetWindow, EventType.MOUSE_MOVE, (currentEvent) => {
      if (currentEvent.buttons === 0) {
        onDragEnd();
      }
    }));
    this._register(addDisposableListener(targetWindow, EventType.DRAG, (event) => {
      const wv = getWebview?.();
      if (isAlldeCanvasWebview(wv) && event && event.isTrusted === false) {
        return;
      }
      if (shouldPassThroughToWebview(event)) {
        onDragEnd();
      } else {
        onDragStart();
      }
    }));
    this._register(addDisposableListener(targetWindow, EventType.DRAG_OVER, (event) => {
      if (shouldPassThroughToWebview(event)) {
        onDragEnd();
      } else {
        onDragStart();
      }
    }));
  }
};
export { WebviewWindowDragMonitor };
