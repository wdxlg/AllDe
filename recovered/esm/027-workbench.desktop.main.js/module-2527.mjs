// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/promptTimeline/promptTimelineCard.ts
import { ocMountPelicanPreview, ocPelicanKey } from "./oc-pelican-preview.mjs";
import { Disposable, DisposableStore } from "./module-0012.mjs";
import { Emitter } from "./module-0017.mjs";
import { $, EventType, addDisposableListener, append, clearNode } from "./module-0075.mjs";
import { localize } from "./module-0001.mjs";


// src/vs/workbench/contrib/chat/browser/promptTimeline/promptTimelineCard.ts
var PromptTimelineCard = class extends Disposable {
  constructor(_container) {
    super();
    this._container = _container;
    this._contentDisposables = this._register(new DisposableStore());
    this._hovered = false;
    this._activeTickId = void 0;
    this._activePromptId = void 0;
    this._lastAnchorY = 0;
    this._filesProvider = () => [];
    this._onDidReview = this._register(new Emitter());
    this.onDidReview = this._onDidReview.event;
    this._onDidReviewFile = this._register(new Emitter());
    this.onDidReviewFile = this._onDidReviewFile.event;
    this._onDidSelectTurn = this._register(new Emitter());
    this.onDidSelectTurn = this._onDidSelectTurn.event;
    this._onDidCollapseGroup = this._register(new Emitter());
    this.onDidCollapseGroup = this._onDidCollapseGroup.event;
    this._element = append(this._container, $(".prompt-timeline-card"));
    this._element.classList.add("hidden");
    this._register(addDisposableListener(this._element, EventType.MOUSE_ENTER, () => {
      this._hovered = true;
    }));
    this._register(addDisposableListener(this._element, EventType.MOUSE_LEAVE, () => {
      this._hovered = false;
      this.scheduleHide();
    }));
  }
  setFilesProvider(provider) {
    this._filesProvider = provider;
  }
  setActivePrompt(promptId) {
    if (this._activePromptId === promptId) {
      return;
    }
    this._activePromptId = promptId;
    if (!this._element.classList.contains("hidden") && this._element.classList.contains("oc-cluster-card")) {
      for (const row of this._element.querySelectorAll(".oc-cluster-turn-row")) {
        row.classList.toggle("active", row.dataset.requestId === promptId);
      }
    }
  }
  refreshIfShowing(tick) {
    if (this._activeTickId === tick.requestId && !this._element.classList.contains("hidden")) {
      const leaving = this._hideTimer !== void 0;
      this.show(tick, this._lastAnchorY);
      if (leaving) this.scheduleHide();
    }
  }
  /** Builds the card for a tick and positions it centered on `anchorCenterY` (relative to the container). */
  show(tick, anchorCenterY) {
    if (this._hideTimer !== void 0) {
      clearTimeout(this._hideTimer);
      this._hideTimer = void 0;
    }
    this._activeTickId = tick.requestId;
    this._lastAnchorY = anchorCenterY;
    const previewKey = ocPelicanKey(tick);
    if (previewKey && previewKey === this._pelicanKey && !this._element.classList.contains("hidden")) {
      this._placeAt(anchorCenterY);
      return;
    }
    this._pelicanKey = previewKey;
    this._contentDisposables.clear();
    clearNode(this._element);
    this._element.classList.remove("oc-math-card", "oc-cluster-card");
    if (tick.ocPelican) {
      this._contentDisposables.add(ocMountPelicanPreview(this._element, tick));
      this._placeAt(anchorCenterY);
      return;
    }
    if (tick.ocMath) {
      const replyText = String(tick.ocMathReply ?? "").trim();
      if (!replyText) {
        this._element.classList.add("hidden");
        return;
      }
      this._element.classList.add("oc-math-card");
      const mathHead = append(this._element, $(".prompt-timeline-card-head"));
      append(mathHead, $(".prompt-timeline-card-text")).textContent = replyText;
      this._placeAt(anchorCenterY);
      return;
    }
    if (tick.count > 1 && Array.isArray(tick.prompts) && tick.prompts.length > 1) {
      this._element.classList.add("oc-cluster-card");
      const head2 = append(this._element, $(".prompt-timeline-card-head.oc-cluster-card-head"));
      append(head2, $(".oc-cluster-card-title")).textContent = tick.timeRangeLabel || "合并对话";
      const sub = append(head2, $(".oc-cluster-card-sub"));
      append(sub, $("span.oc-cluster-card-count")).textContent = `${tick.count} 轮对话`;
      const actions = append(sub, $("span.oc-cluster-card-actions"));
      if (tick.stat && !tick.stat.receiptOnly && tick.stat.added + tick.stat.removed > 0) {
        const diffBtn = append(actions, $("button.oc-cluster-card-diff"));
        diffBtn.setAttribute("aria-label", localize(11581, null, tick.text));
        this._renderStat(append(diffBtn, $("span.prompt-timeline-card-stat")), tick.stat.added, tick.stat.removed);
        append(diffBtn, $("span.prompt-timeline-card-diff-action-chevron")).textContent = "\u203A";
        this._contentDisposables.add(addDisposableListener(diffBtn, EventType.CLICK, (ev) => {
          ev.stopPropagation();
          this._onDidReview.fire(tick);
          this.hide();
        }));
      } else if (tick.stat?.receiptOnly) {
        this._renderStat(append(actions, $("span.prompt-timeline-card-stat")), tick.stat.added, tick.stat.removed);
      }
      append(actions, $("span.oc-cluster-card-hint")).textContent = "点击展开";
      const turnsList = append(this._element, $(".oc-cluster-card-turns"));
      let activeRowEl;
      for (const p of tick.prompts) {
        const row = append(turnsList, $("button.oc-cluster-turn-row"));
        row.dataset.requestId = p.requestId;
        const isCurrent = !!this._activePromptId && p.requestId === this._activePromptId;
        row.classList.toggle("active", isCurrent);
        if (isCurrent) activeRowEl = row;
        const displayText = p.ocMath ? (p.ocMathReply || p.text) : p.text;
        row.title = displayText;
        append(row, $("span.oc-cluster-turn-time")).textContent = p.clockLabel || "";
        append(row, $("span.oc-cluster-turn-text")).textContent = displayText;
        this._contentDisposables.add(addDisposableListener(row, EventType.CLICK, (ev) => {
          ev.stopPropagation();
          this._onDidSelectTurn.fire({ tick, requestId: p.requestId });
          this.hide();
        }));
      }
      this._placeAt(anchorCenterY);
      if (activeRowEl) {
        const rTop = activeRowEl.offsetTop;
        const rBottom = rTop + activeRowEl.offsetHeight;
        if (rBottom > turnsList.clientHeight) {
          turnsList.scrollTop = Math.max(0, rTop - Math.floor(turnsList.clientHeight / 2));
        }
      }
      return;
    }
    const head = append(this._element, $(".prompt-timeline-card-head"));
    if (tick.timeRangeLabel || tick.expandedMember) {
      const topMeta = append(head, $(".oc-single-card-topmeta"));
      append(topMeta, $("span.oc-single-card-time")).textContent = tick.timeRangeLabel || "";
      if (tick.expandedMember) {
        const collapseBtn = append(topMeta, $("button.oc-cluster-collapse-btn"));
        collapseBtn.textContent = "收起分组";
        this._contentDisposables.add(addDisposableListener(collapseBtn, EventType.CLICK, (ev) => {
          ev.stopPropagation();
          this._onDidCollapseGroup.fire();
          this.hide();
        }));
      }
    }
    append(head, $(".prompt-timeline-card-text")).textContent = tick.text;
    if (tick.count > 1) {
      append(head, $(".prompt-timeline-card-meta")).textContent = localize(11577, null, tick.count);
    }
    const files = tick.stat && !tick.stat.receiptOnly ? this._filesProvider(tick) : [];
    if (tick.stat?.receiptOnly) {
      this._renderStat(append(head, $("span.prompt-timeline-card-stat")), tick.stat.added, tick.stat.removed);
      append(head, $("span.prompt-timeline-card-meta")).textContent = "补丁记录";
    } else if (tick.stat) {
      const diffAction = append(head, $("button.prompt-timeline-card-diff-action"));
      diffAction.setAttribute("aria-label", localize(
        11581,
        null,
        tick.text
      ));
      this._renderStat(append(diffAction, $("span.prompt-timeline-card-stat")), tick.stat.added, tick.stat.removed);
      append(diffAction, $("span")).textContent = tick.stat.fileCount === 1 ? localize(11580, null) : localize(11578, null, tick.stat.fileCount);
      append(diffAction, $("span.prompt-timeline-card-diff-action-chevron")).textContent = "\u203A";
      this._contentDisposables.add(addDisposableListener(diffAction, EventType.CLICK, () => {
        this._onDidReview.fire(tick);
        this.hide();
      }));
    } else {
      append(head, $("div.prompt-timeline-card-no-edits")).textContent = tick.editStatus || "本轮无已记录的改动";
    }
    if (files.length > 0) {
      const list2 = append(this._element, $(".prompt-timeline-card-files"));
      for (const file of files) {
        const row = append(list2, $("button.prompt-timeline-card-file"));
        row.title = file.name;
        append(row, $(".prompt-timeline-card-fname")).textContent = file.name;
        this._renderStat(append(row, $(".prompt-timeline-card-fstat")), file.added, file.removed);
        this._contentDisposables.add(addDisposableListener(row, EventType.CLICK, () => {
          this._onDidReviewFile.fire({ tick, file: file.modifiedURI });
          this.hide();
        }));
      }
    }
    this._placeAt(anchorCenterY);
  }
  _placeAt(anchorCenterY) {
    this._element.classList.remove("hidden");
    const top2 = anchorCenterY - this._element.offsetHeight / 2;
    const clampedTop = Math.max(4, Math.min(top2, this._container.clientHeight - this._element.offsetHeight - 4));
    this._element.style.top = `${clampedTop}px`;
  }
  _renderStat(container3, added, removed) {
    append(container3, $("span.added")).textContent = `+${added}`;
    append(container3, $("span.removed")).textContent = `\u2212${removed}`;
  }
  /** Hides the card shortly, unless it (or a mark) is re-hovered first. */
  scheduleHide() {
    if (this._hideTimer !== void 0) {
      clearTimeout(this._hideTimer);
    }
    this._hideTimer = setTimeout(() => {
      this._hideTimer = void 0;
      if (!this._hovered) {
        this.hide();
      }
    }, 200);
  }
  hide() {
    this._hovered = false;
    this._activeTickId = void 0;
    this._contentDisposables.clear();
    this._element.classList.add("hidden");
  }
  dispose() {
    if (this._hideTimer !== void 0) {
      clearTimeout(this._hideTimer);
    }
    super.dispose();
  }
};
export { PromptTimelineCard };
