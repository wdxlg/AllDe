// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/sessions/sessions.desktop.main.js
// Original module marker: src/vs/base/browser/ui/selectBox/selectBoxNative.ts
import { Disposable } from "./module-0012.mjs";
import { Emitter } from "./module-0017.mjs";
import { EventType2, Gesture } from "./module-0251.mjs";
import { EventHelper, addDisposableListener, addStandardDisposableListener } from "./module-0075.mjs";
import { isMacintosh } from "./module-0014.mjs";
import { equals } from "./module-0007.mjs";


// src/vs/base/browser/ui/selectBox/selectBoxNative.ts
var SelectBoxNative = class extends Disposable {
  constructor(options3, selected, styles, selectBoxOptions) {
    super();
    this.selected = 0;
    this.selectBoxOptions = selectBoxOptions || /* @__PURE__ */ Object.create(null);
    this.options = [];
    this.selectElement = document.createElement("select");
    this.selectElement.className = "monaco-select-box";
    if (typeof this.selectBoxOptions.ariaLabel === "string") {
      this.selectElement.setAttribute("aria-label", this.selectBoxOptions.ariaLabel);
    }
    if (typeof this.selectBoxOptions.ariaDescription === "string") {
      this.selectElement.setAttribute("aria-description", this.selectBoxOptions.ariaDescription);
    }
    this._onDidSelect = this._register(new Emitter());
    this.styles = styles;
    this.registerListeners();
    this.setOptions(options3, selected);
  }
  registerListeners() {
    this._register(Gesture.addTarget(this.selectElement));
    [EventType2.Tap].forEach((eventType) => {
      this._register(addDisposableListener(this.selectElement, eventType, (e4) => {
        this.selectElement.focus();
      }));
    });
    this._register(addStandardDisposableListener(this.selectElement, "click", (e4) => {
      EventHelper.stop(e4, true);
    }));
    this._register(addStandardDisposableListener(this.selectElement, "change", (e4) => {
      this.selectElement.title = e4.target.value;
      this._onDidSelect.fire({
        index: e4.target.selectedIndex,
        selected: e4.target.value
      });
    }));
    this._register(addStandardDisposableListener(this.selectElement, "keydown", (e4) => {
      let showSelect = false;
      if (isMacintosh) {
        if (e4.keyCode === 18 /* DownArrow */ || e4.keyCode === 16 /* UpArrow */ || e4.keyCode === 10 /* Space */) {
          showSelect = true;
        }
      } else {
        if (e4.keyCode === 18 /* DownArrow */ && e4.altKey || e4.keyCode === 10 /* Space */ || e4.keyCode === 3 /* Enter */) {
          showSelect = true;
        }
      }
      if (showSelect) {
        e4.stopPropagation();
      }
    }));
  }
  get onDidSelect() {
    return this._onDidSelect.event;
  }
  setOptions(options3, selected) {
    if (!this.options || !equals(this.options, options3)) {
      this.options = options3;
      this.selectElement.options.length = 0;
      this.options.forEach((option2, index2) => {
        this.selectElement.add(this.createOption(option2.text, index2, option2.isDisabled, option2.isSeparator));
      });
    }
    if (selected !== void 0) {
      this.select(selected);
    }
  }
  select(index2) {
    if (this.options.length === 0) {
      this.selected = 0;
    } else if (index2 >= 0 && index2 < this.options.length) {
      this.selected = index2;
    } else if (index2 > this.options.length - 1) {
      this.select(this.options.length - 1);
    } else if (this.selected < 0) {
      this.selected = 0;
    }
    this.selectElement.selectedIndex = this.selected;
    if (this.selected < this.options.length && typeof this.options[this.selected].text === "string") {
      this.selectElement.title = this.options[this.selected].text;
    } else {
      this.selectElement.title = "";
    }
  }
  setAriaLabel(label3) {
    this.selectBoxOptions.ariaLabel = label3;
    this.selectElement.setAttribute("aria-label", label3);
  }
  focus() {
    if (this.selectElement) {
      this.selectElement.tabIndex = 0;
      this.selectElement.focus();
    }
  }
  blur() {
    if (this.selectElement) {
      this.selectElement.tabIndex = -1;
      this.selectElement.blur();
    }
  }
  setEnabled(enable) {
    this.selectElement.disabled = !enable;
  }
  setFocusable(focusable) {
    this.selectElement.tabIndex = focusable ? 0 : -1;
  }
  render(container2) {
    container2.classList.add("select-container");
    container2.appendChild(this.selectElement);
    this.setOptions(this.options, this.selected);
    this.applyStyles();
  }
  style(styles) {
    this.styles = styles;
    this.applyStyles();
  }
  applyStyles() {
    if (this.selectElement) {
      this.selectElement.style.backgroundColor = this.styles.selectBackground ?? "";
      this.selectElement.style.color = this.styles.selectForeground ?? "";
      this.selectElement.style.borderColor = this.styles.selectBorder ?? "";
    }
  }
  createOption(value2, index2, disabled, isSeparator) {
    const option2 = document.createElement("option");
    option2.value = value2;
    option2.text = value2;
    option2.disabled = !!disabled || !!isSeparator;
    if (isSeparator) {
      option2.setAttribute("role", "separator");
    }
    return option2;
  }
};
(function __ocInstallThemedSelect(rootDoc) {
  const doc = rootDoc || (typeof document !== "undefined" ? document : null);
  if (!doc || doc.__ocThemedSelectInstalled) return;
  doc.__ocThemedSelectInstalled = true;

  const ensureStyle = () => {
    if (doc.getElementById("oc-themed-select-global-style")) return;
    const st = doc.createElement("style");
    st.id = "oc-themed-select-global-style";
    st.textContent = [
      ".oc-themed-select-menu{position:fixed;z-index:2147483000;box-sizing:border-box;padding:4px;border-radius:6px;font-size:12px;line-height:1.4;max-height:300px;overflow-y:auto;overflow-x:hidden;background:var(--vscode-dropdown-background,var(--vscode-editorWidget-background,#252526));color:var(--vscode-dropdown-foreground,var(--vscode-foreground,#cccccc));border:1px solid var(--vscode-dropdown-border,var(--vscode-widget-border,rgba(128,128,128,.35)));font-family:var(--vscode-font-family,system-ui,sans-serif);box-shadow:0 6px 20px var(--vscode-widget-shadow,rgba(0,0,0,.38));outline:none;user-select:none}",
      ".oc-themed-select-item{display:flex;align-items:center;gap:6px;min-height:26px;padding:3px 10px 3px 6px;border-radius:4px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background 80ms ease}",
      ".oc-themed-select-item:hover,.oc-themed-select-item.active{background:var(--vscode-list-hoverBackground,rgba(255,255,255,.08))}",
      ".oc-themed-select-item.selected{color:var(--vscode-textLink-foreground,#4f8cff);font-weight:500}",
      ".oc-themed-select-item.disabled{opacity:.45;cursor:default;pointer-events:none}",
      ".oc-themed-select-check{flex:none;width:12px;height:12px;display:inline-flex;align-items:center;justify-content:center;opacity:0}",
      ".oc-themed-select-item.selected .oc-themed-select-check{opacity:1}",
      ".oc-themed-select-label{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}",
      ".oc-themed-select-group{padding:6px 8px 2px;font-size:11px;font-weight:600;color:var(--vscode-descriptionForeground,#8c959f);pointer-events:none}",
      "select:not(.monaco-select-box):not([multiple]):not([data-oc-native-select='1']):focus{outline:none}"
    ].join("\n");
    (doc.head || doc.documentElement).appendChild(st);
  };

  let activeMenu = null;
  let activeSelect = null;
  let activeAnchor = null;
  let activeItems = [];
  let activeIdx = -1;

  const closeMenu = () => {
    if (!activeMenu) return;
    activeMenu.remove();
    if (activeSelect) activeSelect.classList.remove("oc-ts-open");
    if (activeAnchor && activeAnchor !== activeSelect) activeAnchor.style.borderColor = "";
    activeMenu = null;
    activeSelect = null;
    activeAnchor = null;
    activeItems = [];
    activeIdx = -1;
    doc.removeEventListener("mousedown", onOutsideMouseDown, true);
    doc.removeEventListener("keydown", onMenuKeyDown, true);
    doc.removeEventListener("scroll", onOutsideScroll, true);
    doc.defaultView?.removeEventListener("blur", closeMenu);
    doc.defaultView?.removeEventListener("resize", closeMenu);
  };

  const onOutsideMouseDown = (ev) => {
    if (!activeMenu) return;
    if (activeMenu.contains(ev.target)) return;
    if (activeSelect && (ev.target === activeSelect || activeSelect.contains(ev.target))) return;
    if (activeAnchor && (ev.target === activeAnchor || activeAnchor.contains(ev.target))) return;
    closeMenu();
  };

  const onOutsideScroll = (ev) => {
    if (!activeMenu) return;
    if (ev.target && activeMenu.contains(ev.target)) return;
    if (ev.target && ev.target !== doc && ev.target !== doc.documentElement && ev.target !== doc.body) {
      if (activeAnchor && typeof ev.target.contains === "function" && !ev.target.contains(activeAnchor)) return;
    }
    closeMenu();
  };

  const setActiveIdx = (nextIdx) => {
    if (!activeItems.length) return;
    const len = activeItems.length;
    let idx = ((nextIdx % len) + len) % len;
    for (let step = 0; step < len; step++) {
      if (!activeItems[idx].disabled) break;
      idx = (idx + 1) % len;
    }
    if (activeIdx >= 0 && activeItems[activeIdx]) activeItems[activeIdx].el.classList.remove("active");
    activeIdx = idx;
    const cur = activeItems[activeIdx];
    if (cur) {
      cur.el.classList.add("active");
      cur.el.scrollIntoView({ block: "nearest" });
    }
  };

  const pickOption = (opt) => {
    const sel = activeSelect;
    closeMenu();
    if (!sel || !opt || opt.disabled) return;
    const val = opt.value;
    let targetIdx = opt.index;
    if (!(targetIdx >= 0 && sel.options[targetIdx] === opt)) {
      targetIdx = Array.from(sel.options).findIndex((o) => o.value === val && !o.disabled);
    }
    const changed = sel.value !== val || (targetIdx >= 0 && sel.selectedIndex !== targetIdx);
    if (targetIdx >= 0) sel.selectedIndex = targetIdx;
    sel.value = val;
    if (changed) {
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
  };

  const makeCheckSvg = () => {
    const ns = "http://www.w3.org/2000/svg";
    const svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("width", "12");
    svg.setAttribute("height", "12");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    const path = doc.createElementNS(ns, "path");
    path.setAttribute("d", "M3 8.5l3 3 7-7");
    svg.appendChild(path);
    return svg;
  };

  const onMenuKeyDown = (ev) => {
    if (!activeMenu) return;
    if (ev.key === "Escape" || ev.key === "Tab") {
      ev.preventDefault();
      ev.stopPropagation();
      const sel = activeSelect;
      closeMenu();
      sel?.focus();
    } else if (ev.key === "ArrowDown") {
      ev.preventDefault();
      ev.stopPropagation();
      setActiveIdx(activeIdx + 1);
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      ev.stopPropagation();
      setActiveIdx(activeIdx - 1);
    } else if (ev.key === "Home") {
      ev.preventDefault();
      ev.stopPropagation();
      setActiveIdx(0);
    } else if (ev.key === "End") {
      ev.preventDefault();
      ev.stopPropagation();
      setActiveIdx(activeItems.length - 1);
    } else if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      ev.stopPropagation();
      if (activeIdx >= 0 && activeItems[activeIdx]) pickOption(activeItems[activeIdx].opt);
    }
  };

  const isEligible = (el) => {
    if (!el || el.tagName !== "SELECT") return false;
    if (el.disabled || el.multiple || el.size > 1) return false;
    if (el.classList.contains("monaco-select-box")) return false;
    if (el.dataset && el.dataset.ocNativeSelect === "1") return false;
    return true;
  };

  const openMenu = (select, anchorEl) => {
    if (!isEligible(select)) return;
    if (activeMenu && activeSelect === select) {
      closeMenu();
      return;
    }
    closeMenu();
    ensureStyle();
    const anchor = anchorEl || select;
    const rect = anchor.getBoundingClientRect();
    const menu = doc.createElement("div");
    menu.className = "oc-themed-select-menu";
    menu.setAttribute("role", "listbox");

    const items = [];
    const addOpt = (opt) => {
      if (opt.hidden) return;
      const row = doc.createElement("div");
      row.className = "oc-themed-select-item";
      row.setAttribute("role", "option");
      const isSelected = opt.selected || opt.value === select.value;
      if (isSelected) {
        row.classList.add("selected");
        row.setAttribute("aria-selected", "true");
      }
      if (opt.disabled) row.classList.add("disabled");
      if (opt.title) row.title = opt.title;
      const chk = doc.createElement("span");
      chk.className = "oc-themed-select-check";
      chk.appendChild(makeCheckSvg());
      const lbl = doc.createElement("span");
      lbl.className = "oc-themed-select-label";
      lbl.textContent = opt.textContent || opt.label || "";
      row.append(chk, lbl);
      const itemIdx = items.length;
      row.addEventListener("mouseenter", () => {
        if (!opt.disabled) setActiveIdx(itemIdx);
      });
      row.addEventListener("mousedown", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (!opt.disabled) pickOption(opt);
      });
      menu.appendChild(row);
      items.push({ el: row, opt, disabled: !!opt.disabled });
    };

    for (const child of Array.from(select.children)) {
      if (child.tagName === "OPTGROUP") {
        if (child.hidden) continue;
        const grp = doc.createElement("div");
        grp.className = "oc-themed-select-group";
        grp.textContent = child.label || "";
        menu.appendChild(grp);
        for (const opt of Array.from(child.children)) {
          if (opt.tagName === "OPTION") addOpt(opt);
        }
      } else if (child.tagName === "OPTION") {
        addOpt(child);
      }
    }
    if (!items.length) return;

    const host = anchor.closest(".monaco-workbench") || doc.body || doc.documentElement;
    menu.style.minWidth = Math.max(rect.width, 110) + "px";
    menu.style.maxWidth = Math.min(420, Math.max(220, (doc.defaultView?.innerWidth || 800) - 16)) + "px";
    host.appendChild(menu);

    const viewW = doc.defaultView?.innerWidth || 800;
    const viewH = doc.defaultView?.innerHeight || 600;
    const menuW = menu.offsetWidth;
    const menuH = menu.offsetHeight;
    const left = Math.max(6, Math.min(rect.left, viewW - menuW - 6));
    const top = (rect.bottom + 4 + menuH > viewH && rect.top - 4 - menuH > 6)
      ? rect.top - 4 - menuH
      : Math.min(rect.bottom + 4, Math.max(6, viewH - menuH - 6));
    menu.style.left = left + "px";
    menu.style.top = top + "px";

    activeMenu = menu;
    activeSelect = select;
    activeAnchor = anchor;
    activeItems = items;
    select.classList.add("oc-ts-open");
    if (anchor !== select) anchor.style.borderColor = "var(--vscode-focusBorder)";
    const selIdx = items.findIndex((x) => x.opt.selected || x.opt.value === select.value);
    if (selIdx >= 0) setActiveIdx(selIdx);

    doc.addEventListener("mousedown", onOutsideMouseDown, true);
    doc.addEventListener("keydown", onMenuKeyDown, true);
    doc.addEventListener("scroll", onOutsideScroll, true);
    doc.defaultView?.addEventListener("blur", closeMenu);
    doc.defaultView?.addEventListener("resize", closeMenu);
  };

  doc.addEventListener("mousedown", (ev) => {
    if (ev.button !== 0) return;
    const target = ev.target;
    if (!isEligible(target)) return;
    if (target.dataset && target.dataset.ocThemedAnchor === "1") return;
    ev.preventDefault();
    target.focus();
    openMenu(target, target);
  }, true);

  doc.addEventListener("keydown", (ev) => {
    if (activeMenu) return;
    const target = ev.target;
    if (!isEligible(target)) return;
    if (target.dataset && target.dataset.ocThemedAnchor === "1") return;
    if (ev.key === " " || ev.key === "Enter" || (ev.altKey && ev.key === "ArrowDown")) {
      ev.preventDefault();
      openMenu(target, target);
    }
  }, true);

  if (typeof globalThis !== "undefined") {
    globalThis.__ocOpenThemedSelect = openMenu;
  }
})(typeof document !== "undefined" ? document : void 0);
export { SelectBoxNative };
