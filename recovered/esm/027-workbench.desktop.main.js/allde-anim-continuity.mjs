// AllDe maintained module (not a recovered original module).
// spin-rebound-20261215 / perf-20261229:
//   Align infinite CSS animations (spinners, indeterminate progress bars, pulsing dots) to document timeline 0
//   so DOM rebuilds never visually rebound to frame 0.
//   Uses capture-phase `animationstart` only (zero document-wide MutationObserver, zero stylesheet scanning,
//   zero forced subtree getAnimations style recalcs during streaming or scrolling).
import { getWindows, onDidRegisterWindow } from "./module-0075.mjs";

const OC_ANIM_SKIP_NAME = /cursor|blink|caret/i;
const OC_ANIM_SKIP_SELECTOR = "[data-oc-anim-restart], .cursors-layer, .monaco-editor .cursor";

function ocAnimAlignList(list) {
  for (const a of list) {
    try {
      const name = a.animationName;
      if (!name || OC_ANIM_SKIP_NAME.test(name)) continue;
      if (a.playState === "paused" || a.playState === "finished" || a.startTime === 0) continue;
      const timing = a.effect && typeof a.effect.getTiming === "function" ? a.effect.getTiming() : null;
      if (!timing || timing.iterations !== Infinity) continue;
      const target = a.effect.target;
      if (target && typeof target.closest === "function" && target.closest(OC_ANIM_SKIP_SELECTOR)) continue;
      a.startTime = 0;
    } catch { }
  }
}

function ocAnimAlignDocument(doc) {
  let list;
  try { list = doc.getAnimations(); } catch { return; }
  ocAnimAlignList(list);
}

function ocAnimAlignTarget(el) {
  if (!el || el.nodeType !== 1 || !el.isConnected) return;
  try {
    if (typeof el.closest === "function" && el.closest(OC_ANIM_SKIP_SELECTOR)) return;
    if (typeof el.getAnimations !== "function") return;
    const list = el.getAnimations({ subtree: false });
    if (list.length) ocAnimAlignList(list);
  } catch { }
}

function ocAnimInstall(win) {
  try {
    if (!win || win.__ocAnimContinuity) return;
    const doc = win.document;
    if (!doc || typeof doc.getAnimations !== "function") return;
    win.__ocAnimContinuity = true;

    const onAnimStart = (e) => {
      if (globalThis.__ocSashDragging > 0 || globalThis.__ocScrollDragging > 0) return;
      const name = e?.animationName;
      if (!name || OC_ANIM_SKIP_NAME.test(name)) return;
      const target = e.target;
      if (target && target.nodeType === 1) ocAnimAlignTarget(target);
    };

    doc.addEventListener("animationstart", onAnimStart, true);
    win.addEventListener("unload", () => {
      try { doc.removeEventListener("animationstart", onAnimStart, true); } catch { }
    }, { once: true });

    // One-time initial alignment for already-running infinite animations at boot.
    win.requestAnimationFrame(() => ocAnimAlignDocument(doc));
  } catch { }
}

try {
  for (const { window: w } of getWindows()) ocAnimInstall(w);
  onDidRegisterWindow(({ window: w }) => ocAnimInstall(w));
} catch { }

export { ocAnimAlignDocument, ocAnimInstall };
