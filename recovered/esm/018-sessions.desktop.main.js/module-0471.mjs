// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/sessions/sessions.desktop.main.js
// Original module marker: src/vs/base/browser/ui/contextview/contextview.ts
import { createStyleSheet } from "./module-0224.mjs";
import { $, addStandardDisposableListener, clearNode, getActiveWindow, getDomNodePagePosition, getDomNodeZoomLevel, getTotalHeight, getTotalWidth, getWindow, hide, isAncestor, isHTMLElement, show } from "./module-0075.mjs";
import { Disposable, DisposableStore, toDisposable } from "./module-0012.mjs";
import { isIOS } from "./module-0014.mjs";
import { BrowserFeatures } from "./module-0020.mjs";
import { layout2d } from "./module-0470.mjs";


// src/vs/base/browser/ui/contextview/contextview.ts
function isAnchor(obj) {
  const anchor = obj;
  return !!anchor && typeof anchor.x === "number" && typeof anchor.y === "number";
}

var CONTEXT_VIEW_MENU_MOTION_CLASS = "context-view-menu-motion";

var CONTEXT_VIEW_MENU_MOTION_CLOSING_CLASS = "context-view-menu-motion-closing";

var CONTEXT_VIEW_MENU_MOTION_CLOSE_ANIMATION_DURATION = 110; // AllDe motion-20261217: 150 → 110，关闭更利落

var CONTEXT_VIEW_MENU_MOTION_ANCESTOR_CLASSES = ["monaco-enable-motion"]; // AllDe motion-20261217: 不再要求 modern-ui（AllDe 不开 experimental.modernUI，菜单原本没有动画），只看「减少动态效果」

var CONTEXT_VIEW_CLOSE_ANIMATION_DURATION_VARIABLE = "--vscode-context-view-close-animation-duration";

var CONTEXT_VIEW_MENU_MOTION_SHADOW_VARIABLE = "--vscode-context-view-menu-motion-shadow";

var CONTEXT_VIEW_MENU_MOTION_CLOSE_START_OPACITY_VARIABLE = "--vscode-context-view-menu-motion-close-start-opacity";

var CONTEXT_VIEW_MENU_MOTION_CLOSE_START_TRANSFORM_VARIABLE = "--vscode-context-view-menu-motion-close-start-transform";

var CONTEXT_VIEW_MENU_MOTION_OPEN_DURATION_MS = 155; // AllDe fluent-motion-20261221: WinUI 3 Flyout 阻尼入场

var CONTEXT_VIEW_MENU_MOTION_EASING = "cubic-bezier(0.16, 1, 0.3, 1)";

var contextViewMenuCloseAnimation = {
  className: CONTEXT_VIEW_MENU_MOTION_CLOSING_CLASS,
  duration: CONTEXT_VIEW_MENU_MOTION_CLOSE_ANIMATION_DURATION,
  requiredAncestorClasses: CONTEXT_VIEW_MENU_MOTION_ANCESTOR_CLASSES
};

function getContextViewMenuMotionCss(enabledSelectorPrefix) {
  return (
    /* css */
    `
	${enabledSelectorPrefix} .context-view.${CONTEXT_VIEW_MENU_MOTION_CLASS} {
		animation: none;
		box-shadow: none;
		overflow: visible;
	}

	${enabledSelectorPrefix} .context-view.${CONTEXT_VIEW_MENU_MOTION_CLASS} > .monaco-scrollable-element {
		animation: context-view-menu-motion-open ${CONTEXT_VIEW_MENU_MOTION_OPEN_DURATION_MS}ms ${CONTEXT_VIEW_MENU_MOTION_EASING} backwards;
		box-shadow: var(${CONTEXT_VIEW_MENU_MOTION_SHADOW_VARIABLE});
		transform-origin: top left;
		will-change: opacity;
	}

	${enabledSelectorPrefix} .context-view.${CONTEXT_VIEW_MENU_MOTION_CLASS}.right > .monaco-scrollable-element {
		transform-origin: top right;
	}

	${enabledSelectorPrefix} .context-view.${CONTEXT_VIEW_MENU_MOTION_CLASS}.top > .monaco-scrollable-element {
		transform-origin: bottom left;
		animation-name: context-view-menu-motion-open-up;
	}

	${enabledSelectorPrefix} .context-view.${CONTEXT_VIEW_MENU_MOTION_CLASS}.top.right > .monaco-scrollable-element {
		transform-origin: bottom right;
	}

	${enabledSelectorPrefix} .context-view.${CONTEXT_VIEW_MENU_MOTION_CLASS}.${CONTEXT_VIEW_MENU_MOTION_CLOSING_CLASS} > .monaco-scrollable-element {
		animation: context-view-menu-motion-close var(${CONTEXT_VIEW_CLOSE_ANIMATION_DURATION_VARIABLE}) cubic-bezier(0.4, 0, 1, 1) both;
		pointer-events: none;
	}

	@keyframes context-view-menu-motion-open {
		0% {
			opacity: 0;
			transform: translateY(-4px) scale(0.985);
		}

		100% {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@keyframes context-view-menu-motion-open-up {
		0% {
			opacity: 0;
			transform: translateY(4px) scale(0.985);
		}

		100% {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@keyframes context-view-menu-motion-close {
		0% {
			opacity: var(${CONTEXT_VIEW_MENU_MOTION_CLOSE_START_OPACITY_VARIABLE}, 1);
			transform: var(${CONTEXT_VIEW_MENU_MOTION_CLOSE_START_TRANSFORM_VARIABLE}, scale(1));
		}

		100% {
			opacity: 0;
			transform: scale(0.99);
		}
	}`
  );
}

var contextViewMenuMotionStyleSheet;


// AllDe popup-exclusive-20261217: 同一窗口内的下拉 / 弹出菜单互斥——打开一个就先关掉前一个，避免两个下拉叠在一起互相挡住。
// owner 相同（例如都走同一个 contextViewService）时不调用前一个的 close：那边自己会替换，重复 hide 反而会把新菜单关掉。
function ocClaimExclusivePopup(close, owner) {
  const g = globalThis;
  const prev = g.__alldeExclusivePopup;
  const token = { close, owner };
  g.__alldeExclusivePopup = token;
  if (prev && prev !== token && !(owner !== void 0 && prev.owner === owner)) {
    try { prev.close(); } catch {}
  }
  return () => { if (g.__alldeExclusivePopup === token) g.__alldeExclusivePopup = void 0; };
}
// AllDe motion-20261217: 自绘弹层关闭时轻微淡出（减少动态效果时直接移除）
// AllDe popup-passthrough-20261217: 遮罩放行鼠标，外部按下即关闭；按在锚点按钮上时关闭并吞掉这次点击（保持开关语义）
function ocPassThroughPopup(container, block, getAnchor, hide) {
  for (const b of [].concat(block || [])) { if (b && b.style) b.style.pointerEvents = "none"; }
  const win = container?.ownerDocument?.defaultView;
  if (!win) return { dispose() {} };
  const swallow = (ev) => { ev.preventDefault(); ev.stopImmediatePropagation(); };
  const POPUP_EXEMPT_SELECTOR = ".action-widget-hover, .action-list-submenu-panel, .monaco-submenu, .monaco-hover, .workbench-hover-container";
  const onDown = (e) => {
    const path = typeof e.composedPath === "function" ? e.composedPath() : null;
    const t = path && path.length ? path[0] : e.target;
    if (!t || typeof t.nodeType !== "number") return;
    if (path ? path.includes(container) : container.contains(t)) return;
    if (path) {
      for (const node of path) {
        if (node && node.nodeType === 1 && typeof node.matches === "function" && node.matches(POPUP_EXEMPT_SELECTOR)) return;
      }
    } else {
      const el = t.nodeType === 1 ? t : t.parentElement;
      if (el && el.closest && el.closest(POPUP_EXEMPT_SELECTOR)) return;
    }
    let anchor;
    try { anchor = typeof getAnchor === "function" ? getAnchor() : getAnchor; } catch {}
    const onAnchor = !!(anchor && anchor.nodeType === 1 && ((path && path.includes(anchor)) || anchor.contains(t) || (e.target && e.target.nodeType === 1 && anchor.contains(e.target))));
    if (onAnchor) {
      swallow(e);
      const types = ["mousedown", "mouseup", "click", "auxclick", "dblclick"];
      const stop = (ev) => swallow(ev);
      for (const ty of types) win.addEventListener(ty, stop, true);
      const end = () => { for (const ty of types) win.removeEventListener(ty, stop, true); win.removeEventListener("click", end, true); };
      win.addEventListener("click", end, true);
      win.setTimeout(end, 600);
    }
    try { hide(); } catch {}
  };
  win.addEventListener("pointerdown", onDown, true);
  return { dispose() { win.removeEventListener("pointerdown", onDown, true); } };
}
function ocAnimatedRemove(el, ms = 110) {
  if (!el || !el.isConnected) { el?.remove?.(); return; }
  if (!el.closest?.(".monaco-enable-motion")) { el.remove(); return; }
  el.inert = true;
  el.classList.add("oc-pop-closing");
  setTimeout(() => el.remove(), ms);
}
var OC_SCROLLBAR_CSS = `
/* AllDe scrollbar-round-20261217：全 AllDe 唯一的滚动条外观——圆角胶囊，默认生效。
   粗细固定：静止 6px、悬停轨道或拖动 8px；两端留白 2px（悬停 1px）；颜色跟主题 scrollbarSlider（静止/悬停/拖动）。
   scrollbar-purge-20261217：源码里其他各自为政的滚动条样式已全部删除，这里是唯一定义。
   仍放在 @layer 里并加 !important：保证第三方/动态注入的内容也压不过它（层内 important 高于一切未分层规则，与特异性无关）。
   只改外观：不动滚动行为，也不动各处 display:none / scrollbar-width:none 的功能性隐藏。
   同参数副本（独立文档，主界面的样式进不去）：webview 默认样式 contrib/webview/browser/pre/index.html、
   远程网页 web-remote-ui/app.css 与 web-remote.mjs 的 webview 样式、悬浮球窗口 allde-floatball.mjs、小组件文档 allde-reply-enhance.mjs。 */
@layer allde-scrollbar {
* { scrollbar-color: auto !important; }
::-webkit-scrollbar { width: 10px; height: 10px; background: transparent; }
::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; border: 0; }
::-webkit-scrollbar-thumb { min-height: 24px; min-width: 24px; border: 2px solid transparent !important; border-radius: 999px !important; background-clip: padding-box !important; background-image: none !important; box-shadow: none !important; background-color: var(--vscode-scrollbarSlider-background, rgba(121, 121, 121, 0.4)) !important; }
::-webkit-scrollbar-thumb:hover { border-width: 1px !important; background-color: var(--vscode-scrollbarSlider-hoverBackground, rgba(100, 100, 100, 0.7)) !important; }
::-webkit-scrollbar-thumb:active { border-width: 1px !important; background-color: var(--vscode-scrollbarSlider-activeBackground, rgba(191, 191, 191, 0.4)) !important; }
.monaco-scrollable-element > .scrollbar > .slider,
.xterm-scrollable-element > .xterm-scrollbar > .xterm-slider { border-radius: 999px !important; }
.monaco-scrollable-element > .scrollbar.vertical > .slider,
.xterm-scrollable-element > .xterm-scrollbar.xterm-vertical > .xterm-slider { clip-path: inset(2px max(0px, calc(50% - 3px)) round 999px) !important; }
.monaco-scrollable-element > .scrollbar.horizontal > .slider,
.xterm-scrollable-element > .xterm-scrollbar.xterm-horizontal > .xterm-slider { clip-path: inset(max(0px, calc(50% - 3px)) 2px round 999px) !important; }
.monaco-scrollable-element > .scrollbar.vertical:hover > .slider,
.monaco-scrollable-element > .scrollbar.vertical > .slider.active,
.xterm-scrollable-element > .xterm-scrollbar.xterm-vertical:hover > .xterm-slider,
.xterm-scrollable-element > .xterm-scrollbar.xterm-vertical > .xterm-slider:is(.active, .xterm-active) { clip-path: inset(1px max(0px, calc(50% - 4px)) round 999px) !important; }
.monaco-scrollable-element > .scrollbar.horizontal:hover > .slider,
.monaco-scrollable-element > .scrollbar.horizontal > .slider.active,
.xterm-scrollable-element > .xterm-scrollbar.xterm-horizontal:hover > .xterm-slider,
.xterm-scrollable-element > .xterm-scrollbar.xterm-horizontal > .xterm-slider:is(.active, .xterm-active) { clip-path: inset(max(0px, calc(50% - 4px)) 1px round 999px) !important; }
.monaco-enable-motion .monaco-scrollable-element > .scrollbar > .slider,
.monaco-enable-motion .xterm-scrollable-element > .xterm-scrollbar > .xterm-slider { transition: clip-path 150ms cubic-bezier(0.2, 0, 0, 1), background-color 150ms ease-out; }

/* Editor tabs: keep Monaco's whole drag target. The global centered clip above
   must be disabled in this layer, including while hovering and dragging. */
.part.editor .tabs-and-actions-container > .monaco-scrollable-element > .scrollbar.horizontal > .slider {
  clip-path: none !important;
  border: 0 !important;
  border-radius: 0 !important;
  background: transparent !important;
}
.part.editor .tabs-and-actions-container > .monaco-scrollable-element > .scrollbar.horizontal > .slider::before {
  content: "";
  position: absolute;
  pointer-events: none;
  inset: auto 0 0;
  height: calc(100% - 6px);
  border-radius: 3px 3px 0 0;
  /* A single surface across active, inactive and running tabs. */
  --tab-thumb-ink: color-mix(in srgb, var(--vscode-focusBorder, currentColor) 38%, var(--vscode-foreground));
  background: color-mix(in srgb, var(--tab-thumb-ink) 40%, var(--vscode-editor-background));
}
.part.editor .tabs-and-actions-container > .monaco-scrollable-element > .scrollbar.horizontal:hover > .slider::before,
.part.editor .tabs-and-actions-container > .monaco-scrollable-element > .scrollbar.horizontal > .slider.active::before {
  height: calc(100% - 4px);
  background: color-mix(in srgb, var(--tab-thumb-ink) 68%, var(--vscode-editor-background));
}
.part.editor .tabs-and-actions-container > .monaco-scrollable-element > .scrollbar.horizontal > .slider.active::before {
  background: var(--tab-thumb-ink);
}
.part.editor .tabs-and-actions-container.tabs-border-bottom:has(> .monaco-scrollable-element > .scrollbar.horizontal.visible)::after {
  opacity: 0;
}
@media (prefers-reduced-motion: no-preference) {
  .monaco-enable-motion .part.editor .tabs-and-actions-container > .monaco-scrollable-element > .scrollbar.horizontal > .slider::before {
    transition: height 120ms ease-out, background-color 120ms ease-out;
  }
}
@media (forced-colors: active) {
  .part.editor .tabs-and-actions-container > .monaco-scrollable-element > .scrollbar.horizontal > .slider::before {
    forced-color-adjust: none;
    background: ButtonText !important;
  }
}
}
`;
var OC_MOTION_EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
var OC_MOTION_CSS = `
.monaco-enable-motion .action-widget.action-widget-dropdown { animation: oc-pop-open 155ms ${OC_MOTION_EASE} both; transform-origin: bottom left; }
.monaco-enable-motion .context-view.bottom .action-widget.action-widget-dropdown { transform-origin: top left; }
.monaco-enable-motion .action-widget.action-widget-dropdown.action-widget-dropdown-closing { animation: oc-aw-close 105ms cubic-bezier(0.4, 0, 1, 1) both; pointer-events: none; }
.monaco-enable-motion .quick-input-widget:not(.quick-input-widget-overlay) { animation: oc-pop-open 165ms ${OC_MOTION_EASE} both; transform-origin: top center; }
.monaco-enable-motion .quick-input-widget.quick-input-widget-closing:not(.quick-input-widget-overlay) { animation: oc-pop-close 105ms cubic-bezier(0.4, 0, 1, 1) both; pointer-events: none; }
.monaco-enable-motion .oc-mp, .monaco-enable-motion .oc-cx, .monaco-enable-motion .allde-task-context-menu { animation: oc-pop-open 155ms ${OC_MOTION_EASE} both; }
.monaco-enable-motion .oc-pop-closing { animation: oc-pop-close 105ms cubic-bezier(0.4, 0, 1, 1) both !important; pointer-events: none; }
.monaco-enable-motion .action-widget .monaco-list-row,
.monaco-enable-motion .oc-mp button, .monaco-enable-motion .oc-mp [role="option"],
.monaco-enable-motion .oc-cx button, .monaco-enable-motion .oc-cx [role="option"],
.monaco-enable-motion .interactive-input-part .monaco-action-bar .action-label,
.monaco-enable-motion .interactive-input-part .monaco-action-bar .action-item > a,
.monaco-enable-motion .chat-input-picker-item .action-label { transition: background-color 140ms cubic-bezier(0.2, 0, 0, 1), color 140ms cubic-bezier(0.2, 0, 0, 1), opacity 140ms cubic-bezier(0.2, 0, 0, 1), border-color 140ms cubic-bezier(0.2, 0, 0, 1); }
.monaco-enable-motion .action-widget .monaco-custom-toggle, .monaco-enable-motion .action-widget .monaco-custom-toggle::before { transition: background-color 140ms cubic-bezier(0.2, 0, 0, 1), border-color 140ms cubic-bezier(0.2, 0, 0, 1), transform 150ms ${OC_MOTION_EASE}; }
@keyframes oc-pop-open { 0% { opacity: 0; transform: translateY(-4px) scale(0.985); } 100% { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes oc-pop-close { 0% { opacity: 1; transform: translateY(0) scale(1); } 100% { opacity: 0; transform: translateY(-2px) scale(0.99); } }
@keyframes oc-aw-close { 0% { opacity: var(--action-widget-close-start-opacity, 1); transform: var(--action-widget-close-start-transform, scale(1)); } 100% { opacity: 0; transform: scale(0.99); } }
`;

function ensureContextViewMenuMotionStyleSheet() {
  if (!contextViewMenuMotionStyleSheet) {
    contextViewMenuMotionStyleSheet = createStyleSheet(void 0, (style) => {
      style.textContent = getContextViewMenuMotionCss(".monaco-enable-motion") + OC_MOTION_CSS + OC_SCROLLBAR_CSS; // AllDe motion-20261217 / scrollbar-unify-20261217
    });
  }
}

function getAnchorRect(anchor) {
  if (isHTMLElement(anchor)) {
    const elementPosition = getDomNodePagePosition(anchor);
    const zoom = getDomNodeZoomLevel(anchor);
    return {
      top: elementPosition.top * zoom,
      left: elementPosition.left * zoom,
      width: elementPosition.width * zoom,
      height: elementPosition.height * zoom
    };
  } else if (isAnchor(anchor)) {
    return {
      top: anchor.y,
      left: anchor.x,
      width: anchor.width || 1,
      height: anchor.height || 2
    };
  } else {
    return {
      top: anchor.posy,
      left: anchor.posx,
      // We are about to position the context view where the mouse
      // cursor is. To prevent the view being exactly under the mouse
      // when showing and thus potentially triggering an action within,
      // we treat the mouse location like a small sized block element.
      width: 2,
      height: 2
    };
  }
}

var ContextView = class _ContextView extends Disposable {
  constructor(container2, domPosition) {
    super();
    this.container = null;
    this.useFixedPosition = false;
    this.useShadowDOM = false;
    this.delegate = null;
    this.toDisposeOnClean = Disposable.None;
    this.toDisposeOnSetContainer = Disposable.None;
    this.shadowRoot = null;
    this.shadowRootHostElement = null;
    ensureContextViewMenuMotionStyleSheet();
    this.view = $(".context-view");
    hide(this.view);
    this.setContainer(container2, domPosition);
    this._register(toDisposable(() => this.setContainer(null, 1 /* ABSOLUTE */)));
  }
  static {
    this.BUBBLE_UP_EVENTS = ["click", "keydown", "focus", "blur"];
  }
  static {
    this.BUBBLE_DOWN_EVENTS = ["click"];
  }
  setContainer(container2, domPosition) {
    this.useFixedPosition = domPosition !== 1 /* ABSOLUTE */;
    const usedShadowDOM = this.useShadowDOM;
    this.useShadowDOM = domPosition === 3 /* FIXED_SHADOW */;
    if (container2 === this.container && usedShadowDOM === this.useShadowDOM) {
      return;
    }
    if (this.container) {
      this.toDisposeOnSetContainer.dispose();
      this.view.remove();
      if (this.shadowRoot) {
        this.shadowRoot = null;
        this.shadowRootHostElement?.remove();
        this.shadowRootHostElement = null;
      }
      this.container = null;
    }
    if (container2) {
      this.container = container2;
      if (this.useShadowDOM) {
        this.shadowRootHostElement = $(".shadow-root-host");
        Object.assign(this.shadowRootHostElement.style, {
          position: "fixed",
          top: "0",
          left: "0",
          width: "0",
          height: "0"
        });
        this.container.appendChild(this.shadowRootHostElement);
        this.shadowRoot = this.shadowRootHostElement.attachShadow({ mode: "open" });
        const style = document.createElement("style");
        style.textContent = SHADOW_ROOT_CSS + OC_SCROLLBAR_CSS; // AllDe scrollbar-round-20261217: shadow root 里的菜单/弹层也用同一套滚动条
        this.shadowRoot.appendChild(style);
        this.shadowRoot.appendChild(this.view);
        this.shadowRoot.appendChild($("slot"));
      } else {
        this.container.appendChild(this.view);
      }
      const toDisposeOnSetContainer = new DisposableStore();
      _ContextView.BUBBLE_UP_EVENTS.forEach((event) => {
        toDisposeOnSetContainer.add(addStandardDisposableListener(this.container, event, (e4) => {
          this.onDOMEvent(e4, false);
        }));
      });
      _ContextView.BUBBLE_DOWN_EVENTS.forEach((event) => {
        toDisposeOnSetContainer.add(addStandardDisposableListener(this.container, event, (e4) => {
          this.onDOMEvent(e4, true);
        }, true));
      });
      this.toDisposeOnSetContainer = toDisposeOnSetContainer;
    }
  }
  show(delegate) {
    this.completeHideAnimation();
    if (this.isVisible()) {
      this.hide(void 0, true);
    }
    clearNode(this.view);
    this.view.className = "context-view monaco-component";
    this.view.style.top = "0px";
    this.view.style.left = "0px";
    const zIndex = `${2575 + (delegate.layer ?? 0)}`;
    this.view.style.zIndex = zIndex;
    if (this.shadowRootHostElement) {
      this.shadowRootHostElement.style.zIndex = zIndex;
    }
    this.view.style.position = this.useFixedPosition ? "fixed" : "absolute";
    show(this.view);
    this.toDisposeOnClean = delegate.render(this.view) || Disposable.None;
    this.delegate = delegate;
    this.doLayout();
    this.delegate.focus?.();
  }
  getViewElement() {
    return this.view;
  }
  layout() {
    if (!this.isVisible()) {
      return;
    }
    if (this.delegate.canRelayout === false && !(isIOS && BrowserFeatures.pointerEvents)) {
      this.hide();
      return;
    }
    this.delegate?.layout?.();
    this.doLayout();
  }
  doLayout() {
    if (!this.isVisible()) {
      return;
    }
    const anchor = getAnchorRect(this.delegate.getAnchor());
    const containerWindow = this.container ? getWindow(this.container) : getActiveWindow();
    const viewport = { top: containerWindow.pageYOffset, left: containerWindow.pageXOffset, width: containerWindow.innerWidth, height: containerWindow.innerHeight };
    this.view.classList.toggle("fixed", this.useFixedPosition);
    this.view.style.top = "0px";
    this.view.style.left = "0px";
    const positioningOrigin = getDomNodePagePosition(this.view);
    const view = { width: getTotalWidth(this.view), height: getTotalHeight(this.view) };
    const anchorPosition = this.delegate.anchorPosition;
    const anchorAlignment = this.delegate.anchorAlignment;
    const anchorAxisAlignment = this.delegate.anchorAxisAlignment;
    const layoutResult = layout2d(viewport, view, anchor, { anchorAlignment, anchorPosition, anchorAxisAlignment });
    const { top: top2, left } = layoutResult;
    this.view.classList.remove("top", "bottom", "left", "right");
    this.view.classList.add(layoutResult.anchorPosition === 0 /* BELOW */ ? "bottom" : "top");
    this.view.classList.add(layoutResult.anchorAlignment === 0 /* LEFT */ ? "left" : "right");
    this.view.style.top = `${top2 - positioningOrigin.top}px`;
    this.view.style.left = `${left - positioningOrigin.left}px`;
    this.view.style.width = "initial";
  }
  hide(data, skipAnimation = false) {
    if (this.hidingContextView) {
      if (skipAnimation) {
        this.completeHideAnimation();
      }
      return;
    }
    const delegate = this.delegate;
    this.delegate = null;
    if (!delegate) {
      return;
    }
    const toDispose = this.toDisposeOnClean;
    this.toDisposeOnClean = Disposable.None;
    delegate.onHide?.(data);
    const closeAnimation = delegate.closeAnimation;
    if (!skipAnimation && closeAnimation && closeAnimation.duration > 0 && this.hasRequiredAncestorClasses(closeAnimation.requiredAncestorClasses)) {
      this.view.style.setProperty(CONTEXT_VIEW_CLOSE_ANIMATION_DURATION_VARIABLE, `${closeAnimation.duration}ms`);
      this.prepareMenuCloseAnimation();
      this.view.inert = true;
      this.view.classList.add(closeAnimation.className);
      const timeout2 = setTimeout(() => this.completeHideAnimation(), closeAnimation.duration);
      this.hidingContextView = {
        disposable: toDisposable(() => clearTimeout(timeout2)),
        toDispose,
        className: closeAnimation.className
      };
      return;
    }
    toDispose.dispose();
    hide(this.view);
  }
  isVisible() {
    return !!this.delegate;
  }
  completeHideAnimation() {
    const hidingContextView = this.hidingContextView;
    if (!hidingContextView) {
      return;
    }
    this.hidingContextView = void 0;
    hidingContextView.disposable.dispose();
    this.view.classList.remove(hidingContextView.className);
    this.view.style.removeProperty(CONTEXT_VIEW_CLOSE_ANIMATION_DURATION_VARIABLE);
    this.view.style.removeProperty(CONTEXT_VIEW_MENU_MOTION_CLOSE_START_OPACITY_VARIABLE);
    this.view.style.removeProperty(CONTEXT_VIEW_MENU_MOTION_CLOSE_START_TRANSFORM_VARIABLE);
    hidingContextView.toDispose.dispose();
    hide(this.view);
    this.view.inert = false;
  }
  prepareMenuCloseAnimation() {
    if (!this.view.classList.contains(CONTEXT_VIEW_MENU_MOTION_CLASS)) {
      return;
    }
    const surface = Array.from(this.view.children).find((element) => isHTMLElement(element) && element.classList.contains("monaco-scrollable-element"));
    if (!isHTMLElement(surface)) {
      return;
    }
    const computedStyle = getWindow(surface).getComputedStyle(surface);
    this.view.style.setProperty(CONTEXT_VIEW_MENU_MOTION_CLOSE_START_OPACITY_VARIABLE, computedStyle.opacity);
    this.view.style.setProperty(CONTEXT_VIEW_MENU_MOTION_CLOSE_START_TRANSFORM_VARIABLE, computedStyle.transform);
  }
  hasRequiredAncestorClasses(classNames2) {
    if (!classNames2?.length) {
      return true;
    }
    for (let candidate = this.view; candidate; ) {
      const current = candidate;
      if (classNames2.every((className2) => current.classList.contains(className2))) {
        return true;
      }
      if (current.parentElement) {
        candidate = current.parentElement;
      } else {
        const root = current.getRootNode();
        candidate = root instanceof ShadowRoot && isHTMLElement(root.host) ? root.host : null;
      }
    }
    return false;
  }
  onDOMEvent(e4, onCapture) {
    if (this.delegate) {
      if (this.delegate.onDOMEvent) {
        this.delegate.onDOMEvent(e4, getWindow(e4).document.activeElement);
      } else if (onCapture && !isAncestor(e4.target, this.container)) {
        this.hide();
      }
    }
  }
  dispose() {
    this.hide();
    this.completeHideAnimation();
    super.dispose();
  }
};

var SHADOW_ROOT_CSS = (
  /* css */
  `
	:host {
		all: initial; /* 1st rule so subsequent properties are reset. */
	}

	.codicon[class*='codicon-'] {
		font: normal normal normal 16px/1 codicon;
		display: inline-block;
		text-decoration: none;
		text-rendering: auto;
		text-align: center;
		-webkit-font-smoothing: antialiased;
		-moz-osx-font-smoothing: grayscale;
		user-select: none;
		-webkit-user-select: none;
		-ms-user-select: none;
	}

	:host {
		font-family: -apple-system, BlinkMacSystemFont, "Segoe WPC", "Segoe UI", "HelveticaNeue-Light", system-ui, "Ubuntu", "Droid Sans", sans-serif;
	}

	:host-context(.mac) { font-family: -apple-system, BlinkMacSystemFont, sans-serif; }
	:host-context(.mac:lang(zh-Hans)) { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", sans-serif; }
	:host-context(.mac:lang(zh-Hant)) { font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", sans-serif; }
	:host-context(.mac:lang(ja)) { font-family: -apple-system, BlinkMacSystemFont, "Hiragino Kaku Gothic Pro", sans-serif; }
	:host-context(.mac:lang(ko)) { font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Nanum Gothic", "AppleGothic", sans-serif; }

	:host-context(.windows) { font-family: "Segoe UI Variable Text", "Segoe WPC", "Segoe UI", sans-serif; }
	:host-context(.windows:lang(zh-Hans)) { font-family: "Segoe UI Variable Text", "Segoe WPC", "Segoe UI", "HarmonyOS Sans SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif; }
	:host-context(.windows:lang(zh-Hant)) { font-family: "Segoe UI Variable Text", "Segoe WPC", "Segoe UI", "Microsoft Jhenghei UI", "Microsoft Jhenghei", sans-serif; }
	:host-context(.windows:lang(ja)) { font-family: "Segoe UI Variable Text", "Segoe WPC", "Segoe UI", "Yu Gothic UI", "Meiryo UI", sans-serif; }
	:host-context(.windows:lang(ko)) { font-family: "Segoe UI Variable Text", "Segoe WPC", "Segoe UI", "Malgun Gothic", "Dotom", sans-serif; }

	.monaco-menu-container > .monaco-scrollable-element { border-radius: 10px !important; background-color: color-mix(in srgb, var(--vscode-menu-background, #1E2330) 82%, transparent) !important; backdrop-filter: blur(22px) saturate(150%); -webkit-backdrop-filter: blur(22px) saturate(150%); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.36), 0 2px 8px rgba(0, 0, 0, 0.20), inset 0 1px 0 rgba(255, 255, 255, 0.07) !important; }
	.monaco-menu-container .monaco-menu .monaco-action-bar.vertical { background-color: transparent !important; padding: 4px !important; }
	:host-context(.vs) .monaco-menu-container > .monaco-scrollable-element { background-color: color-mix(in srgb, var(--vscode-menu-background, #FFFFFF) 84%, transparent) !important; box-shadow: 0 10px 26px rgba(15, 28, 52, 0.12), 0 2px 8px rgba(15, 28, 52, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.92) !important; }
	.monaco-menu .monaco-action-bar.vertical .action-item { border-radius: 6px; margin: 1px 0; transition: background-color 120ms cubic-bezier(0.2, 0, 0, 1); }
	.monaco-menu .monaco-action-bar.vertical .action-label { border-radius: 6px; transition: background-color 120ms cubic-bezier(0.2, 0, 0, 1), color 120ms cubic-bezier(0.2, 0, 0, 1); }

	:host-context(.linux) { font-family: system-ui, "Ubuntu", "Droid Sans", sans-serif; }
	:host-context(.linux:lang(zh-Hans)) { font-family: system-ui, "Ubuntu", "Droid Sans", "Source Han Sans SC", "Source Han Sans CN", "Source Han Sans", sans-serif; }
	:host-context(.linux:lang(zh-Hant)) { font-family: system-ui, "Ubuntu", "Droid Sans", "Source Han Sans TC", "Source Han Sans TW", "Source Han Sans", sans-serif; }
	:host-context(.linux:lang(ja)) { font-family: system-ui, "Ubuntu", "Droid Sans", "Source Han Sans J", "Source Han Sans JP", "Source Han Sans", sans-serif; }
	:host-context(.linux:lang(ko)) { font-family: system-ui, "Ubuntu", "Droid Sans", "Source Han Sans K", "Source Han Sans JR", "Source Han Sans", "UnDotum", "FBaekmuk Gulim", sans-serif; }
	${getContextViewMenuMotionCss(":host-context(.monaco-enable-motion)")}
`
);
export { ocClaimExclusivePopup, ocAnimatedRemove, ocPassThroughPopup, isAnchor, getContextViewMenuMotionCss, ensureContextViewMenuMotionStyleSheet, getAnchorRect, CONTEXT_VIEW_MENU_MOTION_CLASS, CONTEXT_VIEW_MENU_MOTION_CLOSING_CLASS, CONTEXT_VIEW_MENU_MOTION_CLOSE_ANIMATION_DURATION, CONTEXT_VIEW_MENU_MOTION_ANCESTOR_CLASSES, CONTEXT_VIEW_CLOSE_ANIMATION_DURATION_VARIABLE, CONTEXT_VIEW_MENU_MOTION_SHADOW_VARIABLE, CONTEXT_VIEW_MENU_MOTION_CLOSE_START_OPACITY_VARIABLE, CONTEXT_VIEW_MENU_MOTION_CLOSE_START_TRANSFORM_VARIABLE, CONTEXT_VIEW_MENU_MOTION_OPEN_DURATION_MS, CONTEXT_VIEW_MENU_MOTION_EASING, contextViewMenuCloseAnimation, contextViewMenuMotionStyleSheet, ContextView, SHADOW_ROOT_CSS };
