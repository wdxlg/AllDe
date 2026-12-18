// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widget/chatContentParts/chatThinkingStyleContentPart.ts
import { ChatCollapsibleContentPart } from "./module-2143.mjs";
import { autorun } from "./module-0052.mjs";
import { Codicon } from "./module-0085.mjs";
import { $ } from "./module-0075.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { getCompactCodicon } from "./module-2040.mjs";


// src/vs/workbench/contrib/chat/browser/widget/chatContentParts/chatThinkingStyleContentPart.ts
var ChatThinkingStyleContentPart = class extends ChatCollapsibleContentPart {
  constructor() {
    super(...arguments);
    this._thinkingActive = false;
  }
  /** Whether the row is still working. */
  get thinkingActive() {
    return this._thinkingActive;
  }
  init() {
    const node = super.init();
    node.classList.add("chat-thinking-box");
    node.classList.toggle("chat-thinking-active", this._thinkingActive);
    this._collapseButton.iconElement.setAttribute("aria-hidden", "true");
    this._register(autorun((reader) => {
      this.refreshStepIcon(this._overrideIcon.read(reader), this._showCheckmarks.read(reader));
    }));
    return node;
  }
  /**
   * Marks the row as working or settled, updating the status class and icon.
   * Safe to call before the row is rendered.
   */
  setThinkingActive(active) {
    this._thinkingActive = active;
    this.domNode.classList.toggle("chat-thinking-active", active);
    this.refreshStepIcon();
  }
  // The trailing chevron owns expansion. Keep one leading icon across title changes.
  refreshStepIcon(override = this.icon, showChecks = this._showCheckmarks.get()) {
    if (!this._collapseButton) return;
    this._collapseButton.icon = override ?? (showChecks && !this.thinkingActive
      ? Codicon.checkCompact : getCompactCodicon(this.getThinkingIcon()));
  }
  getThinkingIcon() {
    return this.content?.kind === "autoModeResolution" ? Codicon.gitBranch : Codicon.organization;
  }
  /**
   * Renders the title as a shimmering span, reusing the existing one so the
   * animation does not restart on every update.
   */
  setShimmerTitle(text2) {
    const labelElement = this._collapseButton?.labelElement;
    if (!labelElement) {
      return;
    }
    if (!this._shimmerSpan?.parentElement) {
      labelElement.textContent = "";
      this._shimmerSpan = $("span.chat-thinking-title-shimmer");
      labelElement.appendChild(this._shimmerSpan);
    }
    this._shimmerSpan.textContent = text2;
  }
  /**
   * Drops the reference to the shimmering title, for callers that rebuild the
   * label as static content. Does not touch the DOM.
   */
  forgetShimmerTitle() {
    this._shimmerSpan = void 0;
  }
  /** The indented list that thinking-style rows put their items in. */
  createThinkingBody() {
    return $(".chat-used-context-list.chat-thinking-collapsible");
  }
  /** A single body row, prefixed with the chain-of-thought dot. */
  createThinkingRow(icon2 = Codicon.circleFilled) {
    const row = $(".chat-thinking-item.markdown-content");
    row.dataset.ocAppearedAt = String(Date.now());
    row.appendChild(createThinkingIcon(icon2));
    return row;
  }
  /**
   * The shimmering "still working" row that tails the body. The label is
   * returned so callers can cycle its message while the row lives.
   */
  createThinkingSpinnerRow(message) {
    const row = $(".chat-thinking-item.chat-thinking-spinner-item");
    row.appendChild(createThinkingIcon(Codicon.circleFilled));
    const label3 = $("span.chat-thinking-spinner-label");
    label3.textContent = message;
    row.appendChild(label3);
    return { row, label: label3 };
  }
};

function createThinkingIcon(icon2) {
  const iconElement = $("span.chat-thinking-icon");
  iconElement.classList.add(...ThemeIcon.asClassNameArray(getCompactCodicon(icon2)));
  return iconElement;
}
export { createThinkingIcon, ChatThinkingStyleContentPart };
