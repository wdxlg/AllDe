// AllDe custom dropdown component (no native <select>, no global mousedown interception, Trusted Types safe).
const SVG_NS = "http://www.w3.org/2000/svg";

function ensureAlldeSelectStyle(doc) {
  if (!doc || doc.getElementById("oc-themed-select-global-style")) return;
  const st = doc.createElement("style");
  st.id = "oc-themed-select-global-style";
  st.textContent = [
    ".oc-custom-select{display:inline-flex;align-items:center;gap:4px;box-sizing:border-box;min-width:0;max-width:100%;height:26px;padding:0 6px 0 8px;border:1px solid var(--vscode-dropdown-border,var(--vscode-input-border,rgba(128,128,128,.35)));border-radius:4px;background:var(--vscode-dropdown-background,var(--vscode-input-background,#252526));color:var(--vscode-dropdown-foreground,var(--vscode-foreground,#cccccc));font-family:inherit;font-size:12px;line-height:1.4;text-align:left;cursor:pointer;outline:none;user-select:none;transition:background-color 100ms ease,border-color 100ms ease,color 100ms ease}",
    ".oc-custom-select:hover:not(:disabled),.oc-custom-select.oc-ts-open{border-color:var(--vscode-focusBorder)}",
    ".oc-custom-select:focus-visible{border-color:var(--vscode-focusBorder)}",
    ".oc-custom-select:disabled{opacity:.5;cursor:default}",
    ".oc-custom-select[hidden]{display:none!important}",
    ".oc-cs-label{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".oc-cs-caret{flex:none;width:12px;height:12px;display:inline-flex;align-items:center;justify-content:center;opacity:.7;transition:transform 120ms ease,opacity 120ms ease}",
    ".oc-custom-select.oc-ts-open .oc-cs-caret{transform:rotate(180deg);opacity:1}",
    ".oc-themed-select-menu{position:fixed;z-index:2147483000;box-sizing:border-box;padding:4px;border-radius:6px;font-size:12px;line-height:1.4;max-height:300px;overflow-y:auto;overflow-x:hidden;background:var(--vscode-dropdown-background,var(--vscode-editorWidget-background,#252526));color:var(--vscode-dropdown-foreground,var(--vscode-foreground,#cccccc));border:1px solid var(--vscode-dropdown-border,var(--vscode-widget-border,rgba(128,128,128,.35)));font-family:var(--vscode-font-family,system-ui,sans-serif);box-shadow:0 6px 20px var(--vscode-widget-shadow,rgba(0,0,0,.38));outline:none;user-select:none}",
    ".oc-themed-select-item{display:flex;align-items:center;gap:6px;min-height:26px;padding:3px 10px 3px 6px;border-radius:4px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background 80ms ease}",
    ".oc-themed-select-item:hover,.oc-themed-select-item.active{background:var(--vscode-list-hoverBackground,rgba(255,255,255,.08))}",
    ".oc-themed-select-item.selected{color:var(--vscode-textLink-foreground,#4f8cff);font-weight:500}",
    ".oc-themed-select-item.disabled{opacity:.45;cursor:default;pointer-events:none}",
    ".oc-themed-select-check{flex:none;width:12px;height:12px;display:inline-flex;align-items:center;justify-content:center;opacity:0}",
    ".oc-themed-select-item.selected .oc-themed-select-check{opacity:1}",
    ".oc-themed-select-label{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}",
    ".oc-themed-select-group{padding:6px 8px 2px;font-size:11px;font-weight:600;color:var(--vscode-descriptionForeground,#8c959f);pointer-events:none}"
  ].join("\n");
  (doc.head || doc.documentElement).appendChild(st);
}

function makeSvgIcon(doc, d, strokeWidth = "1.6") {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", "12");
  svg.setAttribute("height", "12");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", strokeWidth);
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute("d", d);
  svg.appendChild(path);
  return svg;
}

const activePopups = new WeakMap();

function getPopupState(doc) {
  let state = activePopups.get(doc);
  if (!state) {
    state = { menu: null, trigger: null, anchor: null, items: [], activeIdx: -1, close: null };
    activePopups.set(doc, state);
  }
  return state;
}

function normalizeOptions(rawList) {
  const out = [];
  for (const item of rawList || []) {
    if (Array.isArray(item)) {
      out.push({ value: String(item[0] ?? ""), label: String(item[1] ?? item[0] ?? ""), title: item[2] || "", disabled: false, group: "" });
    } else if (item && typeof item === "object") {
      out.push({
        value: String(item.value ?? ""),
        label: String(item.label ?? item.text ?? item.value ?? ""),
        title: String(item.title ?? ""),
        disabled: !!item.disabled,
        group: String(item.group ?? "")
      });
    }
  }
  return out;
}

function createAlldeSelect(className = "", opts = {}) {
  const doc = opts.doc || document;
  ensureAlldeSelectStyle(doc);

  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = "oc-custom-select" + (className ? " " + className : "");
  btn.setAttribute("role", "combobox");
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");

  const labelEl = doc.createElement("span");
  labelEl.className = "oc-cs-label";
  btn.appendChild(labelEl);

  if (!opts.noCaret) {
    const caretEl = doc.createElement("span");
    caretEl.className = "oc-cs-caret";
    caretEl.setAttribute("aria-hidden", "true");
    caretEl.appendChild(makeSvgIcon(doc, "M4.5 6.5L8 10l3.5-3.5", "1.5"));
    btn.appendChild(caretEl);
  }

  let items = [];
  let currentValue = "";
  const getAnchor = () => opts.anchor || btn;

  const syncLabel = () => {
    const found = items.find((o) => o.value === currentValue) || items[0];
    labelEl.textContent = found ? found.label : (opts.placeholder || "");
    if (found?.title) btn.title = found.title;
  };

  const setOptions = (rawList, nextValue) => {
    items = normalizeOptions(rawList);
    if (nextValue !== void 0) {
      currentValue = String(nextValue);
    }
    if (items.length && !items.some((o) => o.value === currentValue)) {
      const firstEnabled = items.find((o) => !o.disabled) || items[0];
      currentValue = firstEnabled ? firstEnabled.value : "";
    }
    syncLabel();
  };

  const closeMenu = () => {
    const st = getPopupState(doc);
    if (st.close) st.close();
  };

  const openMenu = () => {
    if (btn.disabled || !items.length) return;
    const st = getPopupState(doc);
    if (st.menu && st.trigger === btn) {
      closeMenu();
      return;
    }
    closeMenu();
    ensureAlldeSelectStyle(doc);

    const anchor = getAnchor();
    const rect = anchor.getBoundingClientRect();
    const menu = doc.createElement("div");
    menu.className = "oc-themed-select-menu";
    menu.setAttribute("role", "listbox");

    const rows = [];
    let lastGroup = "";
    let activeIdx = -1;

    const setActiveIdx = (nextIdx) => {
      if (!rows.length) return;
      const len = rows.length;
      let idx = ((nextIdx % len) + len) % len;
      for (let step = 0; step < len; step++) {
        if (!rows[idx].opt.disabled) break;
        idx = (idx + 1) % len;
      }
      if (activeIdx >= 0 && rows[activeIdx]) rows[activeIdx].el.classList.remove("active");
      activeIdx = idx;
      const cur = rows[activeIdx];
      if (cur) {
        cur.el.classList.add("active");
        cur.el.scrollIntoView({ block: "nearest" });
      }
    };

    const cleanup = () => {
      menu.remove();
      btn.classList.remove("oc-ts-open");
      btn.setAttribute("aria-expanded", "false");
      if (anchor !== btn) anchor.style.borderColor = "";
      doc.removeEventListener("mousedown", onOutsideMouseDown, true);
      doc.removeEventListener("keydown", onMenuKeyDown, true);
      doc.removeEventListener("scroll", onOutsideScroll, true);
      doc.defaultView?.removeEventListener("blur", cleanup);
      doc.defaultView?.removeEventListener("resize", cleanup);
      if (st.menu === menu) {
        st.menu = null;
        st.trigger = null;
        st.anchor = null;
        st.items = [];
        st.activeIdx = -1;
        st.close = null;
      }
    };

    const pick = (opt) => {
      cleanup();
      if (!opt || opt.disabled) return;
      const changed = currentValue !== opt.value;
      currentValue = opt.value;
      syncLabel();
      if (changed) {
        btn.dispatchEvent(new Event("input", { bubbles: true }));
        btn.dispatchEvent(new Event("change", { bubbles: true }));
      }
    };

    const onOutsideMouseDown = (ev) => {
      if (menu.contains(ev.target)) return;
      if (ev.target === btn || btn.contains(ev.target)) return;
      if (anchor !== btn && (ev.target === anchor || anchor.contains(ev.target))) return;
      cleanup();
    };

    const onOutsideScroll = (ev) => {
      if (ev.target && menu.contains(ev.target)) return;
      if (ev.target && ev.target !== doc && ev.target !== doc.documentElement && ev.target !== doc.body) {
        if (typeof ev.target.contains === "function" && !ev.target.contains(anchor)) return;
      }
      cleanup();
    };

    const onMenuKeyDown = (ev) => {
      if (ev.key === "Escape" || ev.key === "Tab") {
        ev.preventDefault();
        ev.stopPropagation();
        cleanup();
        btn.focus();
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
        setActiveIdx(rows.length - 1);
      } else if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        ev.stopPropagation();
        if (activeIdx >= 0 && rows[activeIdx]) pick(rows[activeIdx].opt);
      }
    };

    for (const opt of items) {
      if (opt.group && opt.group !== lastGroup) {
        lastGroup = opt.group;
        const grp = doc.createElement("div");
        grp.className = "oc-themed-select-group";
        grp.textContent = opt.group;
        menu.appendChild(grp);
      }
      const row = doc.createElement("div");
      row.className = "oc-themed-select-item";
      row.setAttribute("role", "option");
      if (opt.value === currentValue) {
        row.classList.add("selected");
        row.setAttribute("aria-selected", "true");
      }
      if (opt.disabled) row.classList.add("disabled");
      if (opt.title) row.title = opt.title;
      const chk = doc.createElement("span");
      chk.className = "oc-themed-select-check";
      chk.appendChild(makeSvgIcon(doc, "M3 8.5l3 3 7-7", "1.8"));
      const lbl = doc.createElement("span");
      lbl.className = "oc-themed-select-label";
      lbl.textContent = opt.label;
      row.append(chk, lbl);
      const idx = rows.length;
      row.addEventListener("mouseenter", () => {
        if (!opt.disabled) setActiveIdx(idx);
      });
      row.addEventListener("mousedown", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (!opt.disabled) pick(opt);
      });
      menu.appendChild(row);
      rows.push({ el: row, opt });
    }

    const host = anchor.closest?.(".monaco-workbench") || doc.body || doc.documentElement;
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

    st.menu = menu;
    st.trigger = btn;
    st.anchor = anchor;
    st.items = rows;
    st.close = cleanup;

    btn.classList.add("oc-ts-open");
    btn.setAttribute("aria-expanded", "true");
    if (anchor !== btn) anchor.style.borderColor = "var(--vscode-focusBorder)";
    const selIdx = rows.findIndex((r) => r.opt.value === currentValue);
    if (selIdx >= 0) setActiveIdx(selIdx);

    doc.addEventListener("mousedown", onOutsideMouseDown, true);
    doc.addEventListener("keydown", onMenuKeyDown, true);
    doc.addEventListener("scroll", onOutsideScroll, true);
    doc.defaultView?.addEventListener("blur", cleanup);
    doc.defaultView?.addEventListener("resize", cleanup);
  };

  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    btn.focus();
    openMenu();
  });
  btn.addEventListener("keydown", (ev) => {
    const st = getPopupState(doc);
    if (st.menu && st.trigger === btn) return;
    if (ev.key === " " || ev.key === "Enter" || ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      ev.stopPropagation();
      openMenu();
    }
  });

  Object.defineProperty(btn, "value", {
    configurable: true,
    get() { return currentValue; },
    set(v) {
      currentValue = String(v ?? "");
      syncLabel();
    }
  });
  Object.defineProperty(btn, "selectedIndex", {
    configurable: true,
    get() { return items.findIndex((o) => o.value === currentValue); },
    set(idx) {
      const n = Number(idx);
      if (n >= 0 && n < items.length) {
        currentValue = items[n].value;
        syncLabel();
      }
    }
  });
  Object.defineProperty(btn, "options", {
    configurable: true,
    get() { return items; }
  });
  btn.setOptions = setOptions;
  btn.openMenu = openMenu;
  btn.closeMenu = closeMenu;

  if (opts.options) setOptions(opts.options, opts.value);
  return btn;
}

export { createAlldeSelect };
