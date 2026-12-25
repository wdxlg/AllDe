// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/sessions/sessions.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/promptTimeline/promptTimelineRulerRail.ts
import { ocPelicanStyle } from "./oc-pelican-preview.mjs";
import { Disposable, DisposableStore, MutableDisposable, toDisposable } from "./module-0012.mjs";
import { Emitter } from "./module-0017.mjs";
import { $, EventType, addDisposableListener, append, clearNode, getWindow, scheduleAtNextAnimationFrame } from "./module-0075.mjs";
import { localize } from "./module-0001.mjs";
import { PromptTimelineCard } from "./module-2501.mjs";
import { StandardKeyboardEvent } from "./module-0022.mjs";
import { MIN_HOST_WIDTH, spaceMarkCenters } from "./module-2499.mjs";
import { disposableTimeout } from "./module-0036.mjs";


// src/vs/workbench/contrib/chat/browser/promptTimeline/promptTimelineRulerRail.ts
var MIN_TARGET = 12;

var RELAYOUT_MIN_DELTA = 0.5;

var FAN_SIGMA = 22;

var FAN_SPREAD = 4;

var FAN_LINGER = 2e3;

var HARD_WHEEL_REVEAL_WINDOW = 200;

var PILL_LAYOUT = "even";

var EVEN_PILL_SPACING = 12;

/* allde chat-timeline-rail: 新出现的刻度做一次入场动效（参照 DeepSeek Harness TurnNavigator）。 */
var ENTER_ANIMATION_CLASS = "oc-entering";

function ensureOcPromptTimelineMathStyles(doc) {
  if (!doc || doc.getElementById("oc-prompt-timeline-math-styles")) {
    return;
  }
  const style = doc.createElement("style");
  style.id = "oc-prompt-timeline-math-styles";
  style.textContent = [
    ".prompt-timeline-rail-ruler .prompt-timeline-ruler-bar.oc-math-blue,",
    ".prompt-timeline-rail-ruler .prompt-timeline-ruler-mark .prompt-timeline-ruler-bar.oc-math-blue { background-color: #3b82f6 !important; }",
    ".prompt-timeline-rail-ruler .prompt-timeline-ruler-mark:hover .prompt-timeline-ruler-bar.oc-math-blue { background-color: #60a5fa !important; }",
    ".prompt-timeline-rail-ruler .prompt-timeline-ruler-mark.active .prompt-timeline-ruler-bar.oc-math-blue,",
    ".prompt-timeline-rail-ruler .prompt-timeline-ruler-mark:focus-visible .prompt-timeline-ruler-bar.oc-math-blue { background-color: #3b82f6 !important; box-shadow: 0 0 7px rgba(59, 130, 246, 0.55) !important; }",
    ".prompt-timeline-rail-ruler .prompt-timeline-ruler-bar.oc-math-orange,",
    ".prompt-timeline-rail-ruler .prompt-timeline-ruler-mark .prompt-timeline-ruler-bar.oc-math-orange { background-color: #f97316 !important; }",
    ".prompt-timeline-rail-ruler .prompt-timeline-ruler-mark:hover .prompt-timeline-ruler-bar.oc-math-orange { background-color: #fb923c !important; }",
    ".prompt-timeline-rail-ruler .prompt-timeline-ruler-mark.active .prompt-timeline-ruler-bar.oc-math-orange,",
    ".prompt-timeline-rail-ruler .prompt-timeline-ruler-mark:focus-visible .prompt-timeline-ruler-bar.oc-math-orange { background-color: #f97316 !important; box-shadow: 0 0 7px rgba(249, 115, 22, 0.55) !important; }",
    ".prompt-timeline-card.oc-math-card { width: auto; min-width: 120px; max-width: 360px; }",
    ".prompt-timeline-card.oc-math-card .prompt-timeline-card-head { padding: 7px 10px; }",
    ".prompt-timeline-card.oc-math-card .prompt-timeline-card-text { margin-bottom: 0; display: block; -webkit-line-clamp: unset; overflow: visible; white-space: pre-wrap; word-break: break-word; font-family: var(--vscode-editor-font-family, Consolas, monospace); font-size: 12px; line-height: 1.45; }",
    ".prompt-timeline-gutter-dot.oc-math-blue { background-color: #3b82f6 !important; }",
    ".prompt-timeline-gutter-dot.oc-math-orange { background-color: #f97316 !important; }",
    ".prompt-timeline-gutter-row.oc-math-blue .prompt-timeline-gutter-row-label { color: #3b82f6; }",
    ".prompt-timeline-gutter-row.oc-math-orange .prompt-timeline-gutter-row-label { color: #f97316; }"
  ].join("\n");
  (doc.head || doc.documentElement).appendChild(style);
}

var PromptTimelineRulerRail = class extends Disposable {
  constructor() {
    super();
    this._markDisposables = this._register(new DisposableStore());
    this._marks = [];
    /** Delays enabling the glide until after a structural rebuild's first layout, so freshly created marks don't slide in from the top. */
    this._glideEnabler = this._register(new MutableDisposable());
    this._resizeObserverReady = false;
    this._hostWidth = Number.POSITIVE_INFINITY;
    /** Cached rail height; only changes on resize (observed), so we avoid reading it — a forced reflow — on every scroll. */
    this._railHeight = 0;
    /** Coalesces scroll-driven relayouts to one per animation frame. */
    this._relayoutScheduled = this._register(new MutableDisposable());
    /** Cached top (client px) of the marks column, captured on pointer-enter so the fan can follow the cursor without a per-move reflow. */
    this._laneTop = 0;
    /** True while the pointer is over the lane (keeps the fan open; the linger only collapses once it leaves). */
    this._hovering = false;
    /** Timestamp (ms) of the last hard/fast wheel flick; the fan blooms only if a real scroll follows it within {@link HARD_WHEEL_REVEAL_WINDOW}. */
    this._hardWheelAt = 0;
    /** Collapses the fan {@link FAN_LINGER}ms after the last scroll, unless the pointer is keeping it open. */
    this._fanHide = this._register(new MutableDisposable());
    /** Timestamp (ms) of the last scroll/leave that should keep the fan up; the linger timer re-checks this instead of being churned every scroll frame. */
    this._lastFanActivityAt = 0;
    /** When the user prefers reduced motion the fan is disabled (marks stay their calm rest size). */
    this._reducedMotion = false;
    /** True while keyboard focus is inside the rail: the marks stay revealed (`:focus-within`) but the fisheye is suppressed. */
    this._focused = false;
    this._onDidSelect = this._register(new Emitter());
    this.onDidSelect = this._onDidSelect.event;
    this._onDidExpand = this._register(new Emitter());
    this.onDidExpand = this._onDidExpand.event;
    this._onDidCollapse = this._register(new Emitter());
    this.onDidCollapse = this._onDidCollapse.event;
    this._onDidChangeRailHeight = this._register(new Emitter());
    this.onDidChangeRailHeight = this._onDidChangeRailHeight.event;
    this._onDidReview = this._register(new Emitter());
    this.onDidReview = this._onDidReview.event;
    this._onDidReviewFile = this._register(new Emitter());
    this.onDidReviewFile = this._onDidReviewFile.event;
    this._domNode = $("nav.prompt-timeline-rail.prompt-timeline-rail-ruler");
    this._domNode.setAttribute("aria-label", localize(11590, null));
    this._domNode.setAttribute("role", "toolbar");
    this._domNode.setAttribute("aria-orientation", "vertical");
    this._marksContainer = append(this._domNode, $(".prompt-timeline-ruler-marks"));
    this._card = this._register(new PromptTimelineCard(this._domNode));
    this._register(this._card.onDidReview((tick) => this._onDidReview.fire(tick)));
    this._register(this._card.onDidReviewFile((e4) => this._onDidReviewFile.fire(e4)));
    this._register(this._card.onDidSelectTurn(({ tick, requestId }) => {
      this._pendingFocusRequestId = requestId;
      this._onDidExpand.fire({ requestIds: tick.allRequestIds, targetRequestId: requestId });
    }));
    this._register(this._card.onDidCollapseGroup(() => this._onDidCollapse.fire()));
    this._register(addDisposableListener(this._marksContainer, EventType.KEY_DOWN, (e4) => this._onMarksKeyDown(e4)));
    this._register(addDisposableListener(this._marksContainer, EventType.MOUSE_ENTER, (e4) => {
      this._laneTop = this._laneTopNow();
      this._hovering = true;
      this._fanHide.clear();
      this._engage(e4.clientY - this._laneTop);
    }));
    this._register(addDisposableListener(this._marksContainer, EventType.MOUSE_MOVE, (e4) => {
      this._hovering = true;
      this._engage(e4.clientY - this._laneTop);
    }));
    this._register(addDisposableListener(this._marksContainer, EventType.MOUSE_LEAVE, () => {
      this._hovering = false;
      this._scheduleFanHide();
    }));
    const win = getWindow(this._domNode);
    const reducedMotionQuery = win.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (reducedMotionQuery) {
      this._reducedMotion = reducedMotionQuery.matches;
      this._register(addDisposableListener(reducedMotionQuery, "change", () => {
        this._reducedMotion = reducedMotionQuery.matches;
        this._applyFan();
      }));
    }
    this._register(addDisposableListener(this._domNode, EventType.FOCUS_IN, () => {
      this._focused = true;
      this._collapseFan();
    }));
    this._register(addDisposableListener(this._domNode, EventType.FOCUS_OUT, () => {
      if (!this._domNode.contains(getWindow(this._domNode).document.activeElement)) {
        this._focused = false;
        this._card.scheduleHide();
      }
    }));
  }
  get domNode() {
    return this._domNode;
  }
  setFilesProvider(provider) {
    this._card.setFilesProvider(provider);
  }
  setTicks(ticks) {
    const win = getWindow(this._domNode);
    const doc = win.document;
    ensureOcPromptTimelineMathStyles(doc);
    const sameStructure = ticks.length === this._marks.length && ticks.every((t2, i2) => {
      const prev = this._marks[i2]?.tick;
      return prev?.requestId === t2.requestId && prev?.count === t2.count && prev?.expandedMember === t2.expandedMember && prev?.expandedPos === t2.expandedPos;
    });
    if (sameStructure) {
      for (let i2 = 0; i2 < ticks.length; i2++) {
        this._renderMark(this._marks[i2], ticks[i2]);
      }
      this._updateActiveClasses();
      this._relayout();
      return;
    }
    const wasFocusedInMarks = this._marksContainer.contains(doc.activeElement);
    const prevAllIds = new Set();
    const prevTopById = new Map();
    for (const m of this._marks) {
      for (const id of m.tick.allRequestIds) {
        prevAllIds.add(id);
        if (m.lastTop !== void 0) {
          prevTopById.set(id, m.lastTop);
        }
      }
    }
    const sameSession = prevAllIds.size > 0 && ticks.some((t) => t.allRequestIds.some((id) => prevAllIds.has(id)));
    const animateNew = sameSession && !this._reducedMotion;
    this._markDisposables.clear();
    this._marks.length = 0;
    clearNode(this._marksContainer);
    this._card.hide();
    this._marksContainer.classList.remove("glide");
    this._glideEnabler.clear();
    for (const tick of ticks) {
      const button = append(this._marksContainer, $("button.prompt-timeline-ruler-mark"));
      button.tabIndex = -1;
      const bar = append(button, $("span.prompt-timeline-ruler-bar"));
      const entry = { tick, button, bar };
      if (animateNew && !tick.allRequestIds.some((id) => prevAllIds.has(id))) {
        button.classList.add(ENTER_ANIMATION_CLASS);
        this._markDisposables.add(addDisposableListener(button, "animationend", () => button.classList.remove(ENTER_ANIMATION_CLASS)));
      }
      this._renderMark(entry, tick);
      this._markDisposables.add(addDisposableListener(button, EventType.CLICK, () => {
        const cur = entry.tick;
        if (cur.count > 1 && cur.allRequestIds.length > 1) {
          this._pendingFocusRequestId = cur.requestId;
          this._onDidExpand.fire({ requestIds: cur.allRequestIds, targetRequestId: cur.requestId });
        } else {
          this._onDidSelect.fire(cur.requestId);
        }
      }));
      this._markDisposables.add(addDisposableListener(button, EventType.MOUSE_ENTER, () => this._showCard(entry)));
      this._markDisposables.add(addDisposableListener(button, EventType.FOCUS, () => {
        this._showCard(entry);
        this._updateTabStops(this._marks.indexOf(entry));
      }));
      this._markDisposables.add(addDisposableListener(button, EventType.MOUSE_LEAVE, () => this._card.scheduleHide()));
      this._marks.push(entry);
    }
    this._ensureResizeObserver();
    const focusTargetId = this._pendingFocusRequestId ?? this._activeRequestId;
    this._pendingFocusRequestId = void 0;
    const activeIndex = this._marks.findIndex((m) => m.tick.requestId === focusTargetId || m.tick.allRequestIds.includes(focusTargetId));
    this._updateTabStops(activeIndex >= 0 ? activeIndex : 0);
    this._updateActiveClasses();
    this._relayout();
    if (sameSession && !this._reducedMotion && prevTopById.size > 0) {
      let hasMotion = false;
      for (const entry of this._marks) {
        if (entry.lastTop === void 0) continue;
        let sum = 0;
        let hits = 0;
        for (const id of entry.tick.allRequestIds) {
          const prevY = prevTopById.get(id);
          if (prevY !== void 0) {
            sum += prevY;
            hits++;
          }
        }
        if (hits > 0) {
          const originY = sum / hits;
          if (Math.abs(originY - entry.lastTop) >= RELAYOUT_MIN_DELTA) {
            entry.button.style.top = `${originY}px`;
            hasMotion = true;
          }
        }
      }
      if (hasMotion) {
        void this._marksContainer.offsetHeight;
        this._marksContainer.classList.add("glide");
        for (const entry of this._marks) {
          if (entry.lastTop !== void 0) {
            entry.button.style.top = `${entry.lastTop}px`;
          }
        }
      } else {
        this._glideEnabler.value = scheduleAtNextAnimationFrame(win, () => this._marksContainer.classList.add("glide"));
      }
    } else {
      this._glideEnabler.value = scheduleAtNextAnimationFrame(win, () => this._marksContainer.classList.add("glide"));
    }
    if (wasFocusedInMarks && activeIndex >= 0) {
      this._marks[activeIndex]?.button.focus();
    }
  }
  /** Roving tabindex: exactly one mark is tabbable so the toolbar is a single Tab stop. */
  _updateTabStops(focusIndex) {
    for (let i2 = 0; i2 < this._marks.length; i2++) {
      this._marks[i2].button.tabIndex = i2 === focusIndex ? 0 : -1;
    }
  }
  _onMarksKeyDown(e4) {
    if (this._marks.length === 0) {
      return;
    }
    const event = new StandardKeyboardEvent(e4);
    const currentIndex = this._marks.findIndex((m) => m.button === getWindow(this._domNode).document.activeElement);
    let nextIndex;
    switch (event.keyCode) {
      case 18 /* DownArrow */:
        nextIndex = Math.min(this._marks.length - 1, currentIndex + 1);
        break;
      case 16 /* UpArrow */:
        nextIndex = Math.max(0, currentIndex - 1);
        break;
      case 14 /* Home */:
        nextIndex = 0;
        break;
      case 13 /* End */:
        nextIndex = this._marks.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    this._updateTabStops(nextIndex);
    this._marks[nextIndex]?.button.focus();
  }
  _renderMark(entry, tick) {
    const previous = entry.tick;
    entry.tick = tick;
    entry.button.setAttribute("aria-label", tick.ariaLabel);
    const compressed = tick.count > 1;
    entry.button.classList.toggle("oc-compressed", compressed);
    entry.button.classList.toggle("oc-expanded-member", !!tick.expandedMember);
    if (tick.expandedPos) {
      entry.button.dataset.expandedPos = tick.expandedPos;
    } else {
      delete entry.button.dataset.expandedPos;
    }
    if (compressed) {
      entry.bar.style.setProperty("--oc-cluster-h", `${tick.barHeightPx || 6}px`);
    } else {
      entry.bar.style.removeProperty("--oc-cluster-h");
    }
    clearNode(entry.bar);
    const ocMath = tick.ocMath;
    if (tick.ocPelican) ocPelicanStyle(entry.bar.ownerDocument);
    entry.bar.classList.toggle("oc-pelican-blue", !!tick.ocPelican);
    entry.button.classList.toggle("oc-math-mark", !!ocMath);
    entry.bar.classList.toggle("oc-math-blue", ocMath === "blue");
    entry.bar.classList.toggle("oc-math-orange", ocMath === "orange");
    if (ocMath || tick.ocPelican) {
      entry.bar.classList.remove("edited");
      this._card.refreshIfShowing?.(tick);
      return;
    }
    const stat = tick.stat;
    if (previous.text !== tick.text || previous.count !== tick.count || previous.timeRangeLabel !== tick.timeRangeLabel || previous.expandedMember !== tick.expandedMember || previous.stat?.signature !== stat?.signature || previous.editStatus !== tick.editStatus) {
      this._card.refreshIfShowing(tick);
    }
    const edited = !!stat && stat.added + stat.removed > 0;
    entry.bar.classList.toggle("edited", edited);
    if (edited) {
      if (stat.added > 0) {
        append(entry.bar, $("span.seg-add")).style.flexGrow = String(stat.added);
      }
      if (stat.removed > 0) {
        append(entry.bar, $("span.seg-del")).style.flexGrow = String(stat.removed);
      }
    }
  }
  /**
   * Records a hard/fast wheel flick. The fan does NOT bloom here — it blooms only if the transcript
   * actually scrolls shortly after (see {@link setScrollLayout}). This way a hard flick against the
   * top/bottom scroll limit, which moves nothing, never reveals the fan.
   */
  notifyHardWheel() {
    this._hardWheelAt = Date.now();
  }
  /** Lane-local Y of the active mark (the prompt currently scrolled to), or the nearest visible one. */
  _activeCenter() {
    const active = this._marks.find((m) => (m.tick.requestId === this._activeRequestId || m.tick.allRequestIds.includes(this._activeRequestId)) && m.baseCenter !== void 0);
    if (active?.baseCenter !== void 0) {
      return active.baseCenter;
    }
    const laidOut = this._marks.filter((m) => m.baseCenter !== void 0);
    return laidOut.at(-1)?.baseCenter;
  }
  /**
   * Lane-local Y for the fisheye focus while SCROLLING: glides continuously with the viewport by
   * interpolating between pills. Each prompt has a content position (`layout.marks[].top`) and a dock
   * position (`baseCenter`); we find where the viewport (`scrollTop`) sits between two prompts in
   * content space and place the focus at the matching fraction between their dock positions. So the
   * fisheye travels smoothly through the pills as you scroll (rather than snapping at prompt
   * boundaries), while still tracking the real scroll position. Returns `undefined` if not laid out.
   */
  _scrollFanCenter() {
    const layout2 = this._layout;
    if (!layout2) {
      return void 0;
    }
    const topById = new Map(layout2.marks.map((m) => [m.requestId, m.top]));
    const pts = [];
    for (const entry of this._marks) {
      const contentTop = topById.get(entry.tick.requestId);
      if (contentTop !== void 0 && entry.baseCenter !== void 0) {
        pts.push({ contentTop, center: entry.baseCenter });
      }
    }
    if (pts.length === 0) {
      return void 0;
    }
    pts.sort((a, b) => a.contentTop - b.contentTop);
    const last = pts[pts.length - 1];
    if (layout2.scrollHeight <= layout2.viewportHeight + 2 || layout2.scrollTop + layout2.viewportHeight >= layout2.scrollHeight - 16) {
      return last.center;
    }
    const scrollTop = layout2.scrollHeight > 0 ? layout2.scrollTop / layout2.scrollHeight * layout2.total : layout2.scrollTop;
    if (scrollTop <= pts[0].contentTop) {
      return pts[0].center;
    }
    if (scrollTop >= last.contentTop) {
      return last.center;
    }
    for (let i2 = 0; i2 < pts.length - 1; i2++) {
      const a = pts[i2];
      const b = pts[i2 + 1];
      if (scrollTop >= a.contentTop && scrollTop <= b.contentTop) {
        const span = b.contentTop - a.contentTop;
        const frac = span > 0 ? (scrollTop - a.contentTop) / span : 0;
        return a.center + frac * (b.center - a.center);
      }
    }
    return last.center;
  }
  setActive(requestId) {
    this._activeRequestId = requestId;
    this._card.setActivePrompt?.(requestId);
    this._updateActiveClasses();
  }
  focusTick(requestId) {
    this._marks.find((m) => m.tick.requestId === requestId || m.tick.allRequestIds.includes(requestId))?.button.focus();
  }
  setHostWidth(width2) {
    if (width2 > 0 && width2 !== this._hostWidth) {
      this._hostWidth = width2;
      this._relayout();
    }
  }
  setScrollLayout(layout2) {
    const prevScrollTop = this._lastScrollTop;
    this._layout = layout2;
    if (layout2) {
      this._lastScrollTop = layout2.scrollTop;
      if (prevScrollTop !== void 0 && Math.abs(layout2.scrollTop - prevScrollTop) > 0.5) {
        this._onScrolled();
      }
    }
    this._scheduleRelayout();
  }
  /**
   * Handles a real transcript scroll: blooms the fan if it followed a deliberate hard flick, and
   * keeps it alive (re-arms the linger) while you keep scrolling. Pointer hover owns the fan on its
   * own, so this defers to it.
   */
  _onScrolled() {
    if (this._hovering || this._focused) {
      return;
    }
    if (this._domNode.classList.contains("engaged")) {
      this._scheduleFanHide();
      return;
    }
    if (Date.now() - this._hardWheelAt <= HARD_WHEEL_REVEAL_WINDOW) {
      const center = this._scrollFanCenter() ?? this._activeCenter();
      if (center !== void 0) {
        this._engage(center);
        this._scheduleFanHide();
      }
    }
  }
  /** Coalesces relayout to at most once per animation frame. */
  _scheduleRelayout() {
    if (this._relayoutScheduled.value) {
      return;
    }
    this._relayoutScheduled.value = scheduleAtNextAnimationFrame(getWindow(this._domNode), () => {
      this._relayoutScheduled.clear();
      this._relayout();
    });
  }
  /** Places each mark at its proportional scroll position, spaced so hit targets never overlap. */
  _relayout() {
    const height = this._railHeight > 0 ? this._railHeight : this._railHeight = this._domNode.clientHeight;
    const layout2 = this._layout;
    const overflowing = this._hostWidth < MIN_HOST_WIDTH;
    this._domNode.classList.toggle("overflowing", overflowing);
    if (overflowing || height <= 0 || !layout2 || layout2.total <= 0) {
      return;
    }
    const scale = height / layout2.total;
    const topById = new Map(layout2.marks.map((m) => [m.requestId, m.top]));
    const visible = [];
    for (const entry of this._marks) {
      let top2 = topById.get(entry.tick.requestId);
      if (top2 === void 0) {
        for (const id of entry.tick.allRequestIds) {
          top2 = topById.get(id);
          if (top2 !== void 0) break;
        }
      }
      if (top2 === void 0) {
        entry.button.classList.add("hidden");
        entry.lastTop = void 0;
        entry.baseCenter = void 0;
        entry.button.style.transform = "";
        entry.bar.style.transform = "";
        entry.button.style.removeProperty("--oc-fan");
        continue;
      }
      entry.button.classList.remove("hidden");
      visible.push({ entry, center: top2 * scale });
    }
    if (PILL_LAYOUT === "even") {
      this._spaceEvenCenters(visible, height);
    } else {
      spaceMarkCenters(visible, height, MIN_TARGET);
    }
    for (const { entry, center } of visible) {
      entry.baseCenter = center;
      const y = center - MIN_TARGET / 2;
      if (entry.lastTop !== void 0 && Math.abs(y - entry.lastTop) < RELAYOUT_MIN_DELTA) {
        continue;
      }
      entry.lastTop = y;
      entry.button.style.top = `${y}px`;
    }
    if (this._domNode.classList.contains("engaged") && !this._hovering && !this._focused) {
      const scrollCenter = this._scrollFanCenter();
      if (scrollCenter !== void 0) {
        this._fanCenter = scrollCenter;
      }
    }
    this._applyFan();
  }
  /**
   * Even (dock) placement: stacks the pills at a fixed spacing and centres the whole group in the
   * lane. If the group is taller than the lane it distributes across the full height instead, so a
   * long session still fits. Mutates each item's `center` in place.
   */
  _spaceEvenCenters(visible, height) {
    const n2 = visible.length;
    if (n2 === 0) {
      return;
    }
    if (n2 === 1) {
      visible[0].center = height / 2;
      return;
    }
    const gaps = [];
    let totalSpan = 0;
    for (let i2 = 0; i2 < n2 - 1; i2++) {
      const cur = visible[i2].entry.tick;
      const nxt = visible[i2 + 1].entry.tick;
      let g = EVEN_PILL_SPACING;
      if (cur.count > 1 || nxt.count > 1) {
        g = 14.5;
      }
      if (cur.expandedMember !== nxt.expandedMember) {
        g += 3;
      }
      gaps.push(g);
      totalSpan += g;
    }
    const edgePad = 8;
    const usable = Math.max(0, height - edgePad * 2);
    const scale = totalSpan > usable && totalSpan > 0 ? usable / totalSpan : 1;
    const actualSpan = totalSpan * scale;
    let cursor = (height - actualSpan) / 2;
    visible[0].center = cursor;
    for (let i2 = 0; i2 < gaps.length; i2++) {
      cursor += gaps[i2] * scale;
      visible[i2 + 1].center = cursor;
    }
  }
  /**
   * Fisheye "fan": magnify the marks near {@link _fanCenter} and gently spread their neighbours
   * apart, so a dense cluster becomes easy to read and click. It is a pointer-only flourish layered
   * on top of the proportional layout — the marks' `top` (owned by `_relayout`) is untouched; the
   * fan only adds a CSS `transform`, so keyboard navigation and the base layout are unaffected.
   * Disabled entirely under reduced-motion.
   */
  _applyFan() {
    const center = this._fanCenter;
    const fanning = center !== void 0 && !this._reducedMotion;
    for (const entry of this._marks) {
      if (entry.baseCenter === void 0) {
        continue;
      }
      if (!fanning) {
        entry.button.style.transform = "";
        entry.bar.style.transform = "";
        entry.button.style.removeProperty("--oc-fan");
        continue;
      }
      const d = entry.baseCenter - center;
      const m = Math.exp(-(d * d) / (2 * FAN_SIGMA * FAN_SIGMA));
      entry.button.style.transform = `translateY(${FAN_SPREAD * Math.tanh(d / FAN_SIGMA)}px)`;
      entry.bar.style.transform = "";
      entry.button.style.setProperty("--oc-fan", m.toFixed(3));
    }
  }
  /**
   * Opens the fan at {@link center} (lane-local Y): reveals the marks (via `.engaged`) and applies
   * the fisheye. Reveal happens even under reduced motion (the marks just don't magnify).
   */
  _engage(center) {
    this._domNode.classList.add("engaged");
    this._fanCenter = center;
    this._applyFan();
  }
  /** Collapses the fan back to the plain scrollbar (marks hidden, no fisheye). */
  _collapseFan() {
    if (!this._domNode.classList.contains("engaged")) {
      return;
    }
    this._domNode.classList.remove("engaged");
    this._fanCenter = void 0;
    this._applyFan();
  }
  /**
   * (Re)starts the linger countdown: {@link FAN_LINGER}ms after the last scroll the fan collapses —
   * but only if the pointer is not keeping it open. Called on every scroll frame and when the pointer
   * leaves, so it avoids churning the timer: it just stamps the activity time and, when the single
   * running timer fires, it re-arms for the remaining time if more scrolling happened since.
   */
  _scheduleFanHide() {
    this._lastFanActivityAt = Date.now();
    if (!this._fanHide.value) {
      this._armFanHide(FAN_LINGER);
    }
  }
  _armFanHide(delay) {
    this._fanHide.value = disposableTimeout(() => {
      this._fanHide.clear();
      if (this._hovering) {
        return;
      }
      const remaining = FAN_LINGER - (Date.now() - this._lastFanActivityAt);
      if (remaining > 0) {
        this._armFanHide(remaining);
      } else {
        this._collapseFan();
      }
    }, delay);
  }
  _updateActiveClasses() {
    for (const entry of this._marks) {
      const isActive2 = this._activeRequestId !== void 0 && (entry.tick.requestId === this._activeRequestId || entry.tick.allRequestIds.includes(this._activeRequestId));
      entry.button.classList.toggle("active", isActive2);
      if (isActive2) {
        entry.button.setAttribute("aria-current", "location");
      } else {
        entry.button.removeAttribute("aria-current");
      }
    }
  }
  /** Lane-local Y (client px) of the marks column top, from the cached rail top (refreshed on resize). Reads layout lazily only if the cache is not yet primed, so hovering never forces a reflow mid-scroll. */
  _laneTopNow() {
    if (this._domTop === void 0) {
      this._domTop = this._domNode.getBoundingClientRect().top;
    }
    return this._domTop;
  }
  _showCard(entry) {
    const centerY = entry.baseCenter ?? entry.button.getBoundingClientRect().top - this._domNode.getBoundingClientRect().top + MIN_TARGET / 2;
    this._card.show(entry.tick, centerY);
  }
  _ensureResizeObserver() {
    if (this._resizeObserverReady) {
      return;
    }
    const ResizeObserverCtor = getWindow(this._domNode).ResizeObserver;
    if (!ResizeObserverCtor) {
      return;
    }
    this._resizeObserverReady = true;
    const observer = new ResizeObserverCtor(() => {
      this._railHeight = this._domNode.clientHeight;
      this._domTop = this._domNode.getBoundingClientRect().top;
      if (this._railHeight > 0) {
        this._onDidChangeRailHeight.fire(this._railHeight);
      }
      this._relayout();
    });
    observer.observe(this._domNode);
    if (this._domNode.clientHeight > 0) {
      this._railHeight = this._domNode.clientHeight;
      this._onDidChangeRailHeight.fire(this._railHeight);
    }
    this._register(toDisposable(() => observer.disconnect()));
  }
};
export { MIN_TARGET, RELAYOUT_MIN_DELTA, FAN_SIGMA, FAN_SPREAD, FAN_LINGER, HARD_WHEEL_REVEAL_WINDOW, PILL_LAYOUT, EVEN_PILL_SPACING, PromptTimelineRulerRail };
