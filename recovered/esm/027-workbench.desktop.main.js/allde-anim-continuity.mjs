// AllDe maintained module (not a recovered original module).
// spin-rebound-20261215（用户：任务卡的转圈特效老是刷新回弹，整体检查所有刷新特效）：
//   任务卡、回复运行状态、子步骤、状态栏、进度条等的转圈（codicon-modifier-spin）和不定进度条、脉冲点之类的
//   无限循环 CSS 动画，宿主每次刷新都会清空节点重建（或重新切类名），新元素的动画从第 0 帧重新开始，看起来就是「转一下又弹回去」。
//   这里在工作台每个窗口里统一处理：新出现的无限循环 CSS 动画一律把 startTime 对齐到文档时间线 0 点，
//   相位只由当前时间决定，重建前后同一个角度接着转，所有转圈也保持同步。
//   只动无限循环动画（转圈 / 不定进度 / 脉冲）；一次性的入场、展开、宽度过渡不受影响（保持各自的动效）。
//   文本光标闪烁需要「打字后重新从亮开始」，排除；某个元素想保留重启效果时加 data-oc-anim-restart 属性即可。
import { getWindows, onDidRegisterWindow } from "./module-0075.mjs";

const OC_ANIM_SKIP_NAME = /cursor|blink|caret/i;
const OC_ANIM_SKIP_SELECTOR = "[data-oc-anim-restart], .cursors-layer, .monaco-editor .cursor";

function ocAnimAlignDocument(doc) {
  let list;
  try { list = doc.getAnimations(); } catch { return; }
  for (const a of list) {
    try {
      const name = a.animationName;
      if (!name || OC_ANIM_SKIP_NAME.test(name)) continue; // 只处理 CSS 动画（Web Animations / 过渡不动）
      if (a.playState === "paused" || a.playState === "finished" || a.startTime === 0) continue;
      const timing = a.effect && typeof a.effect.getTiming === "function" ? a.effect.getTiming() : null;
      if (!timing || timing.iterations !== Infinity) continue;
      const target = a.effect.target;
      if (target && typeof target.closest === "function" && target.closest(OC_ANIM_SKIP_SELECTOR)) continue;
      a.startTime = 0;
    } catch { }
  }
}

function ocAnimInstall(win) {
  try {
    if (!win || win.__ocAnimContinuity) return;
    const doc = win.document;
    if (!doc || typeof doc.getAnimations !== "function") return;
    win.__ocAnimContinuity = true;
    let queued = false;
    let lastRun = 0;
    const run = () => {
      queued = false;
      lastRun = win.performance.now();
      ocAnimAlignDocument(doc);
    };
    const schedule = () => {
      if (queued) return;
      queued = true;
      // 同一帧里第一次：在本次 DOM 变更后、绘制前立即对齐（不会先画出第 0 帧）；同一帧里后续变更合并到下一帧。
      if (win.performance.now() - lastRun > 12) win.queueMicrotask(run);
      else win.requestAnimationFrame(run);
    };
    const observer = new win.MutationObserver((records) => {
      for (const r of records) {
        if (r.type === "attributes" || (r.addedNodes && r.addedNodes.length)) { schedule(); return; }
      }
    });
    const start = () => {
      try { observer.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"] }); } catch { }
      schedule();
    };
    if (doc.documentElement) start(); else win.addEventListener("DOMContentLoaded", start, { once: true });
    // 兜底：直接改样式表或延迟开始的动画。
    doc.addEventListener("animationstart", schedule, true);
    win.addEventListener("unload", () => { try { observer.disconnect(); } catch { } }, { once: true });
  } catch { }
}

try {
  for (const { window: w } of getWindows()) ocAnimInstall(w);
  onDidRegisterWindow(({ window: w }) => ocAnimInstall(w));
} catch { }

export { ocAnimAlignDocument, ocAnimInstall };
