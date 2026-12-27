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

// allde-scroll-longtask-20261217：以前每次 DOM 变更（含滚动时列表行 top/transform、滚动条 class 的变化）都调用一次全文档 document.getAnimations()，
//   强制整页样式计算，一轮滚动约 300ms。现在只处理 MutationObserver 报告的新增子树 / class 变化的元素 /
//   与显示或动画有关的 style 变化，用 el.getAnimations({ subtree: true }) 只取这些子树里的动画，同一帧内合并成一批；
//   一批里元素太多时才退回全文档扫描。对齐规则（只动无限循环 CSS 动画、跳过光标等）不变。
var OC_ANIM_MAX_ROOTS = 48;
var OC_ANIM_STYLE_RE = /display|animation|content-visibility/i;
// allde-visibility-cache-20261217：el.getAnimations() 要先把这棵子树的样式算出来，新插入的整行会被提前做一次完整样式计算。
//   先用样式表预判：收集所有声明了无限循环（animation 里含 infinite / var() 等无法静态判定的值）的规则选择器
//   （去掉 ::before 等伪元素，按宿主元素算），再加上内联 style 含 animation 的元素；子树里一个都匹配不上时，
//   这棵子树不可能有无限循环 CSS 动画，直接跳过（选择器匹配不触发样式计算）。样式表变了（增删表 / 规则数变化）自动重建；
//   遇到解析不了的规则（嵌套规则、非法选择器等）就不做预判，按原来的方式扫描，对齐行为不变。
var ocAnimSheetCache = /* @__PURE__ */ new WeakMap();
var ocAnimSelState = /* @__PURE__ */ new WeakMap();
var ocAnimINF_RE = /animation[\w-]*\s*:[^;]*(?:infinite|var\(|inherit|unset|revert|initial)/i;
var ocAnimPSEUDO_EL_RE = /::?(?:before|after|marker|placeholder|selection|backdrop|first-line|first-letter|file-selector-button|-webkit-[\w-]+|-moz-[\w-]+)(?:\([^)]*\))?/gi;
function ocAnimCollectRules(rules, out, parent) {
  for (const r of rules) {
    if (r.type === 1 /* STYLE_RULE */) {
      // 嵌套规则（& .x）：把 & 换成 :is(父选择器)，没写 & 的按后代处理，得到可单独匹配的完整选择器。
      let sel = String(r.selectorText || "").replace(ocAnimPSEUDO_EL_RE, "");
      if (parent) sel = sel.includes("&") ? sel.split("&").join(":is(" + parent + ")") : ":is(" + parent + ") :is(" + (sel || "*") + ")";
      if (r.cssRules && r.cssRules.length && !ocAnimCollectRules(r.cssRules, out, sel || "*")) return false;
      if (ocAnimINF_RE.test(r.style?.cssText || "")) out.push(sel || "*");
    } else if (r.cssRules) {
      if (!ocAnimCollectRules(r.cssRules, out, parent)) return false;
    }
  }
  return true;
}
function ocAnimSheetSels(sheet) {
  let rules;
  try { rules = sheet.cssRules; } catch { return null; }
  if (!rules) return null;
  const c = ocAnimSheetCache.get(sheet);
  if (c && c.len === rules.length) return c.sels;
  const sels = [];
  const ok = ocAnimCollectRules(rules, sels);
  const v = ok ? sels : null;
  ocAnimSheetCache.set(sheet, { len: rules.length, sels: v });
  return v;
}
// 返回可用于 matches / querySelector 的选择器；返回 null 表示无法预判（按原方式扫描），"" 表示没有任何无限循环动画规则。
function ocAnimInfiniteSelector(doc) {
  try {
    const sheets = [...doc.styleSheets, ...(doc.adoptedStyleSheets || [])];
    let st = ocAnimSelState.get(doc);
    let same = !!st && st.sheets.length === sheets.length;
    if (same) for (let i = 0; i < sheets.length; i++) {
      const sh = sheets[i];
      let len = -1; try { len = sh.cssRules.length; } catch { }
      if (sh !== st.sheets[i] || len !== st.lens[i]) { same = false; break; }
    }
    if (same) return st.sel;
    const lens = [];
    const all = ['[style*="animation" i]'];
    let sel = "";
    let ok = true;
    for (const sh of sheets) {
      let len = -1; try { len = sh.cssRules.length; } catch { }
      lens.push(len);
      if (sh.disabled) continue;
      const s = ocAnimSheetSels(sh);
      if (s === null) { if (len >= 0) ok = false; continue; } // 跨域表读不到规则：不影响（工作台不用跨域表）；解析失败才放弃
      for (const x of s) all.push(x);
    }
    if (ok) {
      const good = [];
      for (const x of all) {
        if (!x || !x.trim()) continue;
        try { doc.querySelector(x); good.push(x); } catch { /* skip single invalid nested selector instead of disabling whole cache */ }
      }
      sel = good.length ? good.join(",") : (all.length > 1 ? null : "");
    } else sel = null;
    ocAnimSelState.set(doc, { sheets, lens, sel });
    return sel;
  } catch { return null; }
}
function ocAnimTopRoots(roots) {
  // 先去掉被同批其它根包含的节点（沿父链查集合，O(n·深度)），再做选择器预判，避免对同一棵子树反复匹配。
  const set = /* @__PURE__ */ new Set();
  for (const el of roots) if (el && el.isConnected) set.add(el);
  const top = [];
  for (const el of set) {
    let covered = false;
    for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) { covered = true; break; }
    if (!covered) top.push(el);
  }
  return top;
}
function ocAnimMayHaveInfinite(el, sel) {
  if (sel === null || sel === void 0) return true;
  if (!sel) return false;
  try { return el.matches(sel) || !!el.querySelector(sel); } catch { return true; }
}
function ocAnimAlignDocument(doc) {
  let list;
  try { list = doc.getAnimations(); } catch { return; }
  ocAnimAlignList(list);
}
function ocAnimAlignRoots(doc, roots) {
  const sel = ocAnimInfiniteSelector(doc);
  const arr = ocAnimTopRoots(roots).filter((el) => ocAnimMayHaveInfinite(el, sel)); // allde-visibility-cache-20261217
  if (!arr.length) return;
  if (arr.length > OC_ANIM_MAX_ROOTS) { ocAnimAlignDocument(doc); return; }
  for (const el of arr) {
    let list;
    try { list = el.getAnimations({ subtree: true }); } catch { continue; }
    if (list.length) ocAnimAlignList(list);
  }
}
function ocAnimAlignList(list) {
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
    let full = false;
    let roots = new Set();
    let dragDeferred = false;
    const run = () => {
      queued = false;
      if (globalThis.__ocSashDragging > 0 || globalThis.__ocScrollDragging > 0) {
        dragDeferred = true;
        return;
      }
      dragDeferred = false;
      lastRun = win.performance.now();
      const batch = roots; roots = new Set();
      if (full) { full = false; ocAnimAlignDocument(doc); return; }
      ocAnimAlignRoots(doc, batch);
    };
    const add = (n) => {
      if (!n) return;
      if (n.nodeType !== 1) n = n.parentElement;
      if (n) roots.add(n);
    };
    const schedule = () => {
      if (globalThis.__ocSashDragging > 0 || globalThis.__ocScrollDragging > 0) {
        dragDeferred = true;
        return;
      }
      if (queued) return;
      queued = true;
      win.requestAnimationFrame(run);
    };
    const flushAfterDrag = () => {
      if (dragDeferred && !(globalThis.__ocSashDragging > 0) && !(globalThis.__ocScrollDragging > 0)) {
        dragDeferred = false;
        schedule();
      }
    };
    win.addEventListener("oc-sash-drag-end", flushAfterDrag, { passive: true });
    win.addEventListener("oc-scroll-drag-end", flushAfterDrag, { passive: true });
    const observer = new win.MutationObserver((records) => {
      let any = false;
      for (const r of records) {
        if (r.type === "attributes") {
          if (r.attributeName === "style") {
            // 滚动 / 布局只改 top、transform、宽高，不会让无限动画重新开始；与显示或动画有关的 style 变化才处理。
            const now = r.target.getAttribute ? r.target.getAttribute("style") || "" : "";
            if (!OC_ANIM_STYLE_RE.test(now) && !OC_ANIM_STYLE_RE.test(r.oldValue || "")) continue;
          }
          add(r.target); any = true;
        } else if (r.addedNodes && r.addedNodes.length) {
          for (const n of r.addedNodes) if (n.nodeType === 1) { add(n); any = true; }
        }
      }
      if (any) schedule();
    });
    const start = () => {
      try { observer.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ["class", "style"] }); } catch { }
      full = true;
      schedule();
    };
    if (doc.documentElement) start(); else win.addEventListener("DOMContentLoaded", start, { once: true });
    // 兜底：直接改样式表或延迟开始的动画。
    doc.addEventListener("animationstart", (e) => { add(e.target); schedule(); }, true);
    win.addEventListener("unload", () => { try { observer.disconnect(); } catch { } }, { once: true });
  } catch { }
}

try {
  for (const { window: w } of getWindows()) ocAnimInstall(w);
  onDidRegisterWindow(({ window: w }) => ocAnimInstall(w));
} catch { }

export { ocAnimAlignDocument, ocAnimInstall };
