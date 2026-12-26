// AllDe Custom Form Controls (<allde-select>, <allde-time>, <allde-datetime>)
// Replaces native <select>, <input type="time">, and <input type="datetime-local"> directly with AllDe UI.
// Zero native popups, zero global mousedown interception, Trusted Types safe.
(function initAlldeCustomControls() {
  if (typeof window === "undefined" || typeof customElements === "undefined") return;
  if (window.__alldeCustomControlsLoaded) return;
  window.__alldeCustomControlsLoaded = true;

  const SVG_NS = "http://www.w3.org/2000/svg";
  const SCRIPT_NONCE = (document.currentScript && (document.currentScript.nonce || document.currentScript.getAttribute("nonce"))) || "";

  function getCspNonce() {
    if (SCRIPT_NONCE) return SCRIPT_NONCE;
    const el = document.querySelector("style[nonce],script[nonce]");
    return el ? (el.nonce || el.getAttribute("nonce") || "") : "";
  }

  function makeStyle(css) {
    const st = document.createElement("style");
    const n = getCspNonce();
    if (n) st.setAttribute("nonce", n);
    st.textContent = css;
    return st;
  }

  function makeSvg(viewBox, paths, cls) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("fill", "none");
    svg.setAttribute("aria-hidden", "true");
    if (cls) svg.setAttribute("class", cls);
    for (const p of paths) {
      const el = document.createElementNS(SVG_NS, p.tag || "path");
      for (const [k, v] of Object.entries(p)) {
        if (k !== "tag") el.setAttribute(k, v);
      }
      svg.appendChild(el);
    }
    return svg;
  }

  function ensurePopupStyle() {
    if (document.getElementById("oc-themed-select-global-style")) return;
    const st = makeStyle([
      ".oc-themed-select-menu{position:fixed;z-index:2147483000;box-sizing:border-box;padding:4px;border-radius:8px;font-size:12px;line-height:1.4;max-height:300px;overflow-y:auto;overflow-x:hidden;background:var(--vscode-dropdown-background,var(--vscode-editorWidget-background,#252526));color:var(--vscode-dropdown-foreground,var(--vscode-foreground,#cccccc));border:1px solid var(--vscode-dropdown-border,var(--vscode-widget-border,rgba(128,128,128,.35)));font-family:var(--vscode-font-family,system-ui,sans-serif);box-shadow:0 8px 24px var(--vscode-widget-shadow,rgba(0,0,0,.38));outline:none;user-select:none}",
      ".oc-themed-select-item{display:flex;align-items:center;gap:6px;min-height:26px;padding:3px 10px 3px 6px;border-radius:5px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background 80ms ease}",
      ".oc-themed-select-item:hover,.oc-themed-select-item.active{background:var(--vscode-list-hoverBackground,rgba(255,255,255,.08))}",
      ".oc-themed-select-item.selected{color:var(--vscode-textLink-foreground,#4f8cff);font-weight:500}",
      ".oc-themed-select-item.disabled{opacity:.45;cursor:default;pointer-events:none}",
      ".oc-themed-select-check{flex:none;width:12px;height:12px;display:inline-flex;align-items:center;justify-content:center;opacity:0}",
      ".oc-themed-select-item.selected .oc-themed-select-check{opacity:1}",
      ".oc-themed-select-label{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}",
      ".oc-themed-select-group{padding:6px 8px 2px;font-size:11px;font-weight:600;color:var(--vscode-descriptionForeground,#8c959f);pointer-events:none}",
      ".oc-dt-pop{position:fixed;z-index:2147483000;box-sizing:border-box;padding:10px;border-radius:8px;background:var(--vscode-dropdown-background,var(--vscode-editorWidget-background,#252526));color:var(--vscode-dropdown-foreground,var(--vscode-foreground,#cccccc));border:1px solid var(--vscode-dropdown-border,var(--vscode-widget-border,rgba(128,128,128,.35)));font-family:var(--vscode-font-family,system-ui,sans-serif);font-size:12px;box-shadow:0 8px 24px var(--vscode-widget-shadow,rgba(0,0,0,.38));user-select:none;min-width:220px}",
      ".oc-dt-head{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px}",
      ".oc-dt-nav{all:unset;box-sizing:border-box;width:24px;height:24px;border-radius:5px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;color:inherit}",
      ".oc-dt-nav:hover{background:var(--vscode-list-hoverBackground,rgba(255,255,255,.08))}",
      ".oc-dt-title{font-weight:600;font-size:12px}",
      ".oc-dt-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center}",
      ".oc-dt-dow{font-size:11px;color:var(--vscode-descriptionForeground,#8c959f);padding:2px 0}",
      ".oc-dt-day{all:unset;box-sizing:border-box;height:26px;border-radius:5px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;font-size:12px}",
      ".oc-dt-day:hover{background:var(--vscode-list-hoverBackground,rgba(255,255,255,.08))}",
      ".oc-dt-day.muted{opacity:.38}",
      ".oc-dt-day.sel{background:var(--vscode-button-background,#0e639c);color:var(--vscode-button-foreground,#fff);font-weight:600}",
      ".oc-dt-time-cols{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}",
      ".oc-dt-col-label{font-size:11px;color:var(--vscode-descriptionForeground,#8c959f);margin-bottom:4px;text-align:center}",
      ".oc-dt-list{max-height:156px;overflow-y:auto;display:flex;flex-direction:column;gap:2px;padding-right:2px}",
      ".oc-dt-opt{all:unset;box-sizing:border-box;height:24px;border-radius:4px;display:flex;align-items:center;justify-content:center;cursor:pointer;font-variant-numeric:tabular-nums}",
      ".oc-dt-opt:hover{background:var(--vscode-list-hoverBackground,rgba(255,255,255,.08))}",
      ".oc-dt-opt.sel{background:var(--vscode-button-background,#0e639c);color:var(--vscode-button-foreground,#fff);font-weight:600}",
      ".oc-dt-foot{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid var(--vscode-widget-border,rgba(128,128,128,.2))}",
      ".oc-dt-act{all:unset;box-sizing:border-box;padding:3px 9px;border-radius:5px;cursor:pointer;font-size:11.5px;color:var(--vscode-textLink-foreground,#4f8cff)}",
      ".oc-dt-act:hover{background:var(--vscode-list-hoverBackground,rgba(255,255,255,.08))}",
      ".oc-dt-act.primary{background:var(--vscode-button-background,#0e639c);color:var(--vscode-button-foreground,#fff)}"
    ].join("\n"));
    st.id = "oc-themed-select-global-style";
    (document.head || document.documentElement).appendChild(st);
  }

  let activePopup = null;
  let activeOwner = null;
  let activeCleanup = null;

  function closeActivePopup() {
    if (activeCleanup) {
      const fn = activeCleanup;
      activeCleanup = null;
      fn();
    }
    if (activePopup) {
      activePopup.remove();
      activePopup = null;
    }
    if (activeOwner) {
      activeOwner.classList.remove("oc-ts-open");
      if (activeOwner._btn) activeOwner._btn.setAttribute("aria-expanded", "false");
      activeOwner = null;
    }
  }

  function positionPopup(pop, anchorEl) {
    const rect = anchorEl.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    pop.style.minWidth = Math.max(Math.round(rect.width), 120) + "px";
    pop.style.maxWidth = Math.max(220, Math.min(440, vw - 16)) + "px";
    pop.style.left = "-9999px";
    pop.style.top = "-9999px";
    const mountHost = (anchorEl && typeof anchorEl.closest === "function" && anchorEl.closest("dialog[open]")) || document.body;
    mountHost.appendChild(pop);
    const mh = Math.min(pop.scrollHeight || 220, 320);
    const mw = pop.offsetWidth || Math.max(rect.width, 160);
    const spaceBelow = vh - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUp = spaceBelow < Math.min(mh, 180) && spaceAbove > spaceBelow;
    const top = openUp
      ? Math.max(8, rect.top - Math.min(mh, spaceAbove) - 4)
      : Math.min(vh - 40, rect.bottom + 4);
    const left = Math.max(8, Math.min(rect.left, vw - mw - 8));
    pop.style.left = Math.round(left) + "px";
    pop.style.top = Math.round(top) + "px";
    pop.style.maxHeight = Math.max(120, Math.min(320, openUp ? spaceAbove - 4 : spaceBelow - 4)) + "px";
  }

  function bindPopupDismiss(pop, owner, onKeyDown) {
    const onOutsideDown = (ev) => {
      if (!activePopup) return;
      const path = typeof ev.composedPath === "function" ? ev.composedPath() : [ev.target];
      if (path.includes(pop) || path.includes(owner)) return;
      closeActivePopup();
    };
    const onScroll = (ev) => {
      if (!activePopup) return;
      if (ev.target && pop.contains(ev.target)) return;
      if (ev.target && ev.target !== document && ev.target !== document.documentElement && ev.target !== document.body) {
        if (typeof ev.target.contains === "function" && !ev.target.contains(owner)) return;
      }
      closeActivePopup();
    };
    document.addEventListener("mousedown", onOutsideDown, true);
    if (onKeyDown) document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("blur", closeActivePopup);
    window.addEventListener("resize", closeActivePopup);
    activeCleanup = () => {
      document.removeEventListener("mousedown", onOutsideDown, true);
      if (onKeyDown) document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("blur", closeActivePopup);
      window.removeEventListener("resize", closeActivePopup);
    };
  }

  // ---- <allde-select> ----
  if (!customElements.get("allde-select")) {
    class AlldeSelectElement extends HTMLElement {
      static formAssociated = true;
      static get observedAttributes() { return ["disabled", "aria-label", "title"]; }

      constructor() {
        super();
        this._hasValue = false;
        this._value = "";
        this._root = this.attachShadow({ mode: "open" });
        const st = makeStyle([
          ":host{display:inline-flex;align-items:center;position:relative;box-sizing:border-box;cursor:pointer;user-select:none;min-width:0;vertical-align:middle}",
          ":host([hidden]){display:none!important}",
          ":host([disabled]){opacity:.5;pointer-events:none;cursor:default}",
          ".btn{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;height:100%;min-width:0;color:inherit;font:inherit;line-height:inherit;cursor:inherit;text-align:left}",
          ".lbl{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
          ".caret{flex:none;width:12px;height:12px;opacity:.72;transition:transform .12s ease}",
          ":host(.oc-ts-open) .caret,:host(.open) .caret{transform:rotate(180deg)}",
          "slot{display:none!important}"
        ].join("\n"));
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn";
        btn.setAttribute("part", "trigger");
        btn.setAttribute("aria-haspopup", "listbox");
        btn.setAttribute("aria-expanded", "false");
        const lbl = document.createElement("span");
        lbl.className = "lbl";
        lbl.setAttribute("part", "label");
        const caret = makeSvg("0 0 12 12", [{ d: "M3 4.5L6 7.5L9 4.5", stroke: "currentColor", "stroke-width": "1.35", "stroke-linecap": "round", "stroke-linejoin": "round" }], "caret");
        btn.append(lbl, caret);
        const slot = document.createElement("slot");
        this._root.append(st, btn, slot);
        this._btn = btn;
        this._lbl = lbl;

        this._mo = new MutationObserver(() => this._sync());
        slot.addEventListener("slotchange", () => this._sync());

        btn.addEventListener("click", (ev) => {
          if (this.hasAttribute("data-custom-menu")) return;
          ev.preventDefault();
          ev.stopPropagation();
          if (this.disabled) return;
          if (activeOwner === this) closeActivePopup();
          else this._openMenu();
        });
        btn.addEventListener("keydown", (ev) => {
          if (this.disabled || this.hasAttribute("data-custom-menu")) return;
          if (ev.key === "Enter" || ev.key === " " || ev.key === "ArrowDown" || ev.key === "ArrowUp") {
            ev.preventDefault();
            ev.stopPropagation();
            if (activeOwner !== this) this._openMenu();
          }
        });
      }

      connectedCallback() {
        this._mo.observe(this, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["value", "selected", "disabled", "label"] });
        this._syncAttrs();
        this._sync();
      }

      disconnectedCallback() {
        this._mo.disconnect();
        if (activeOwner === this) closeActivePopup();
      }

      attributeChangedCallback() {
        this._syncAttrs();
      }

      _syncAttrs() {
        const dis = this.hasAttribute("disabled");
        this._btn.disabled = dis;
        const al = this.getAttribute("aria-label");
        if (al != null) this._btn.setAttribute("aria-label", al);
        else this._btn.removeAttribute("aria-label");
      }

      _optionList() {
        return Array.from(this.querySelectorAll("option"));
      }

      _optValue(o) {
        return o.hasAttribute("value") ? (o.getAttribute("value") ?? "") : (o.textContent || "").trim();
      }

      _sync() {
        const opts = this._optionList();
        if (!opts.length) {
          this._lbl.textContent = "";
          return;
        }
        let chosen = null;
        if (this._hasValue) {
          chosen = opts.find((o) => this._optValue(o) === this._value) || null;
        }
        if (!chosen) {
          chosen = opts.find((o) => o.hasAttribute("selected")) || opts.find((o) => !o.hasAttribute("disabled")) || opts[0];
          if (chosen) {
            this._value = this._optValue(chosen);
          }
        }
        this._lbl.textContent = chosen ? (chosen.textContent || "").trim() : "";
      }

      get options() {
        return this._optionList();
      }

      get length() {
        return this._optionList().length;
      }

      get value() {
        const opts = this._optionList();
        if (!this._hasValue && opts.length) this._sync();
        return this._value;
      }

      set value(v) {
        this._value = v == null ? "" : String(v);
        this._hasValue = true;
        this._sync();
      }

      get selectedIndex() {
        const opts = this._optionList();
        if (!opts.length) return -1;
        const val = this.value;
        return opts.findIndex((o) => this._optValue(o) === val);
      }

      set selectedIndex(idx) {
        const opts = this._optionList();
        const i = Number(idx);
        if (i >= 0 && i < opts.length) {
          this.value = this._optValue(opts[i]);
        }
      }

      get disabled() {
        return this.hasAttribute("disabled");
      }

      set disabled(v) {
        if (v) this.setAttribute("disabled", "");
        else this.removeAttribute("disabled");
      }

      focus(opts) {
        this._btn.focus(opts);
      }

      _pick(opt) {
        closeActivePopup();
        if (!opt || opt.hasAttribute("disabled")) return;
        const nextVal = this._optValue(opt);
        const changed = this.value !== nextVal;
        this.value = nextVal;
        if (changed) {
          this.dispatchEvent(new Event("input", { bubbles: true }));
          this.dispatchEvent(new Event("change", { bubbles: true }));
        }
        this._btn.focus();
      }

      _openMenu() {
        if (this.hasAttribute("data-custom-menu")) return;
        closeActivePopup();
        ensurePopupStyle();
        const opts = this._optionList();
        if (!opts.length) return;
        const menu = document.createElement("div");
        menu.className = "oc-themed-select-menu";
        menu.setAttribute("role", "listbox");
        menu.tabIndex = -1;

        const items = [];
        let activeIdx = -1;
        const curVal = this.value;

        const setActive = (nextIdx) => {
          if (!items.length) return;
          const len = items.length;
          let idx = ((nextIdx % len) + len) % len;
          for (let step = 0; step < len; step++) {
            if (!items[idx].disabled) break;
            idx = (idx + 1) % len;
          }
          if (activeIdx >= 0 && items[activeIdx]) items[activeIdx].el.classList.remove("active");
          activeIdx = idx;
          const cur = items[activeIdx];
          if (cur) {
            cur.el.classList.add("active");
            cur.el.scrollIntoView({ block: "nearest" });
          }
        };

        const appendOpt = (opt) => {
          const val = this._optValue(opt);
          const isSel = val === curVal;
          const isDis = opt.hasAttribute("disabled") || (opt.parentElement && opt.parentElement.tagName === "OPTGROUP" && opt.parentElement.hasAttribute("disabled"));
          const item = document.createElement("div");
          item.className = "oc-themed-select-item" + (isSel ? " selected" : "") + (isDis ? " disabled" : "");
          item.setAttribute("role", "option");
          item.setAttribute("aria-selected", isSel ? "true" : "false");
          const chk = document.createElement("span");
          chk.className = "oc-themed-select-check";
          chk.appendChild(makeSvg("0 0 12 12", [{ d: "M2.5 6.2L5 8.7L9.5 3.5", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round" }]));
          const lbl = document.createElement("span");
          lbl.className = "oc-themed-select-label";
          lbl.textContent = (opt.textContent || "").trim();
          item.append(chk, lbl);
          const idx = items.length;
          items.push({ el: item, opt, disabled: !!isDis });
          if (isSel) activeIdx = idx;
          item.addEventListener("mouseenter", () => { if (!isDis) setActive(idx); });
          item.addEventListener("mousedown", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            if (!isDis) this._pick(opt);
          });
          menu.appendChild(item);
        };

        for (const child of Array.from(this.children)) {
          if (child.tagName === "OPTGROUP") {
            const grp = document.createElement("div");
            grp.className = "oc-themed-select-group";
            grp.textContent = child.getAttribute("label") || "";
            menu.appendChild(grp);
            for (const o of Array.from(child.children)) {
              if (o.tagName === "OPTION") appendOpt(o);
            }
          } else if (child.tagName === "OPTION") {
            appendOpt(child);
          }
        }

        positionPopup(menu, this);
        this.classList.add("oc-ts-open");
        this._btn.setAttribute("aria-expanded", "true");
        activePopup = menu;
        activeOwner = this;

        if (activeIdx >= 0) setActive(activeIdx);
        else if (items.length) setActive(0);

        bindPopupDismiss(menu, this, (ev) => {
          if (!activePopup) return;
          if (ev.key === "Escape") {
            ev.preventDefault(); ev.stopPropagation();
            closeActivePopup();
            this._btn.focus();
          } else if (ev.key === "ArrowDown") {
            ev.preventDefault(); ev.stopPropagation();
            setActive(activeIdx + 1);
          } else if (ev.key === "ArrowUp") {
            ev.preventDefault(); ev.stopPropagation();
            setActive(activeIdx - 1);
          } else if (ev.key === "Home") {
            ev.preventDefault(); ev.stopPropagation();
            setActive(0);
          } else if (ev.key === "End") {
            ev.preventDefault(); ev.stopPropagation();
            setActive(items.length - 1);
          } else if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault(); ev.stopPropagation();
            if (activeIdx >= 0 && items[activeIdx] && !items[activeIdx].disabled) {
              this._pick(items[activeIdx].opt);
            }
          } else if (ev.key === "Tab") {
            closeActivePopup();
          }
        });
      }
    }
    customElements.define("allde-select", AlldeSelectElement);
  }

  // ---- <allde-time> (HH:MM) ----
  if (!customElements.get("allde-time")) {
    class AlldeTimeElement extends HTMLElement {
      static formAssociated = true;
      constructor() {
        super();
        this._value = this.getAttribute("value") || "09:00";
        this._root = this.attachShadow({ mode: "open" });
        const st = makeStyle([
          ":host{display:inline-flex;align-items:center;position:relative;box-sizing:border-box;cursor:pointer;user-select:none;min-width:0}",
          ":host([hidden]){display:none!important}",
          ".btn{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;height:100%;color:inherit;font:inherit;font-variant-numeric:tabular-nums;cursor:pointer}",
          ".ico{flex:none;width:13px;height:13px;opacity:.72}"
        ].join("\n"));
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn";
        const lbl = document.createElement("span");
        lbl.textContent = this._value;
        const ico = makeSvg("0 0 16 16", [
          { tag: "circle", cx: "8", cy: "8", r: "5.5", stroke: "currentColor", "stroke-width": "1.3" },
          { d: "M8 4.8v3.4l2.3 1.4", stroke: "currentColor", "stroke-width": "1.3", "stroke-linecap": "round" }
        ], "ico");
        btn.append(lbl, ico);
        this._root.append(st, btn);
        this._btn = btn;
        this._lbl = lbl;
        btn.addEventListener("click", (ev) => {
          ev.preventDefault(); ev.stopPropagation();
          if (activeOwner === this) closeActivePopup();
          else this._open();
        });
      }
      get value() { return this._value; }
      set value(v) {
        const s = String(v || "").trim();
        this._value = /^\d{1,2}:\d{2}$/.test(s) ? s.split(":").map((x) => x.padStart(2, "0")).join(":") : (s || "09:00");
        this._lbl.textContent = this._value;
      }
      focus(o) { this._btn.focus(o); }
      _open() {
        closeActivePopup();
        ensurePopupStyle();
        const [curH, curM] = (this._value || "09:00").split(":").map((n) => parseInt(n, 10) || 0);
        let selH = curH, selM = curM;
        const pop = document.createElement("div");
        pop.className = "oc-dt-pop";
        const cols = document.createElement("div");
        cols.className = "oc-dt-time-cols";
        cols.style.marginTop = "0";

        const makeCol = (title, max, cur, onPick) => {
          const wrap = document.createElement("div");
          const hd = document.createElement("div");
          hd.className = "oc-dt-col-label";
          hd.textContent = title;
          const list = document.createElement("div");
          list.className = "oc-dt-list";
          const btns = [];
          for (let i = 0; i < max; i++) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "oc-dt-opt" + (i === cur ? " sel" : "");
            b.textContent = String(i).padStart(2, "0");
            b.addEventListener("click", () => {
              btns.forEach((x) => x.classList.remove("sel"));
              b.classList.add("sel");
              onPick(i);
            });
            btns.push(b);
            list.appendChild(b);
          }
          wrap.append(hd, list);
          requestAnimationFrame(() => { const s = list.querySelector(".sel"); if (s) s.scrollIntoView({ block: "center" }); });
          return wrap;
        };

        const emit = () => {
          const next = String(selH).padStart(2, "0") + ":" + String(selM).padStart(2, "0");
          if (next !== this._value) {
            this.value = next;
            this.dispatchEvent(new Event("input", { bubbles: true }));
            this.dispatchEvent(new Event("change", { bubbles: true }));
          }
        };
        cols.append(
          makeCol("时", 24, selH, (h) => { selH = h; emit(); }),
          makeCol("分", 60, selM, (m) => { selM = m; emit(); })
        );
        const foot = document.createElement("div");
        foot.className = "oc-dt-foot";
        const nowBtn = document.createElement("button");
        nowBtn.type = "button"; nowBtn.className = "oc-dt-act"; nowBtn.textContent = "此刻";
        nowBtn.addEventListener("click", () => {
          const d = new Date();
          selH = d.getHours(); selM = d.getMinutes();
          emit(); closeActivePopup();
        });
        const okBtn = document.createElement("button");
        okBtn.type = "button"; okBtn.className = "oc-dt-act primary"; okBtn.textContent = "确定";
        okBtn.addEventListener("click", () => closeActivePopup());
        foot.append(nowBtn, okBtn);
        pop.append(cols, foot);

        positionPopup(pop, this);
        activePopup = pop;
        activeOwner = this;
        bindPopupDismiss(pop, this, (ev) => {
          if (ev.key === "Escape") { ev.preventDefault(); closeActivePopup(); this._btn.focus(); }
        });
      }
    }
    customElements.define("allde-time", AlldeTimeElement);
  }

  // ---- <allde-datetime> (YYYY-MM-DDTHH:MM) ----
  if (!customElements.get("allde-datetime")) {
    class AlldeDatetimeElement extends HTMLElement {
      static formAssociated = true;
      constructor() {
        super();
        this._value = this.getAttribute("value") || "";
        this._root = this.attachShadow({ mode: "open" });
        const st = makeStyle([
          ":host{display:inline-flex;align-items:center;position:relative;box-sizing:border-box;cursor:pointer;user-select:none;min-width:0}",
          ":host([hidden]){display:none!important}",
          ".btn{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;height:100%;color:inherit;font:inherit;font-variant-numeric:tabular-nums;cursor:pointer}",
          ".lbl{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
          ".lbl.empty{opacity:.55}",
          ".ico{flex:none;width:13px;height:13px;opacity:.72}"
        ].join("\n"));
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn";
        const lbl = document.createElement("span");
        lbl.className = "lbl";
        const ico = makeSvg("0 0 16 16", [
          { tag: "rect", x: "2.2", y: "3.2", width: "11.6", height: "10.6", rx: "1.6", stroke: "currentColor", "stroke-width": "1.3" },
          { d: "M5.2 2v2.4M10.8 2v2.4M2.4 6.5h11.2", stroke: "currentColor", "stroke-width": "1.3", "stroke-linecap": "round" }
        ], "ico");
        btn.append(lbl, ico);
        this._root.append(st, btn);
        this._btn = btn;
        this._lbl = lbl;
        this._renderLabel();
        btn.addEventListener("click", (ev) => {
          ev.preventDefault(); ev.stopPropagation();
          if (activeOwner === this) closeActivePopup();
          else this._open();
        });
      }
      _renderLabel() {
        if (this._value) {
          this._lbl.textContent = this._value.replace("T", " ");
          this._lbl.classList.remove("empty");
        } else {
          this._lbl.textContent = this.getAttribute("placeholder") || "选择截止时间（可选）";
          this._lbl.classList.add("empty");
        }
      }
      get value() { return this._value; }
      set value(v) {
        this._value = String(v || "").trim();
        this._renderLabel();
      }
      focus(o) { this._btn.focus(o); }
      _open() {
        closeActivePopup();
        ensurePopupStyle();
        const pad = (n) => String(n).padStart(2, "0");
        const parsed = this._value ? new Date(this._value) : new Date();
        const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
        let viewY = base.getFullYear(), viewM = base.getMonth();
        let selY = base.getFullYear(), selMo = base.getMonth(), selD = base.getDate();
        let selH = base.getHours(), selMi = base.getMinutes();

        const pop = document.createElement("div");
        pop.className = "oc-dt-pop";
        pop.style.width = "248px";

        const head = document.createElement("div");
        head.className = "oc-dt-head";
        const prev = document.createElement("button"); prev.type = "button"; prev.className = "oc-dt-nav"; prev.textContent = "‹";
        const title = document.createElement("span"); title.className = "oc-dt-title";
        const next = document.createElement("button"); next.type = "button"; next.className = "oc-dt-nav"; next.textContent = "›";
        head.append(prev, title, next);

        const grid = document.createElement("div");
        grid.className = "oc-dt-grid";

        const emit = () => {
          const val = `${selY}-${pad(selMo + 1)}-${pad(selD)}T${pad(selH)}:${pad(selMi)}`;
          if (val !== this._value) {
            this.value = val;
            this.dispatchEvent(new Event("input", { bubbles: true }));
            this.dispatchEvent(new Event("change", { bubbles: true }));
          }
        };

        const renderCal = () => {
          grid.replaceChildren();
          title.textContent = `${viewY} 年 ${viewM + 1} 月`;
          for (const d of ["日", "一", "二", "三", "四", "五", "六"]) {
            const el = document.createElement("div"); el.className = "oc-dt-dow"; el.textContent = d; grid.appendChild(el);
          }
          const firstDow = new Date(viewY, viewM, 1).getDay();
          const daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
          const prevDays = new Date(viewY, viewM, 0).getDate();
          for (let i = firstDow - 1; i >= 0; i--) {
            const b = document.createElement("button"); b.type = "button"; b.className = "oc-dt-day muted"; b.textContent = String(prevDays - i);
            b.addEventListener("click", () => {
              const dt = new Date(viewY, viewM - 1, prevDays - i);
              viewY = selY = dt.getFullYear(); viewM = selMo = dt.getMonth(); selD = dt.getDate();
              renderCal(); emit();
            });
            grid.appendChild(b);
          }
          for (let d = 1; d <= daysInMonth; d++) {
            const b = document.createElement("button"); b.type = "button";
            const isSel = viewY === selY && viewM === selMo && d === selD;
            b.className = "oc-dt-day" + (isSel ? " sel" : "");
            b.textContent = String(d);
            b.addEventListener("click", () => {
              selY = viewY; selMo = viewM; selD = d;
              renderCal(); emit();
            });
            grid.appendChild(b);
          }
        };
        prev.addEventListener("click", () => { viewM--; if (viewM < 0) { viewM = 11; viewY--; } renderCal(); });
        next.addEventListener("click", () => { viewM++; if (viewM > 11) { viewM = 0; viewY++; } renderCal(); });
        renderCal();

        const timeRow = document.createElement("div");
        timeRow.style.cssText = "display:flex;align-items:center;justify-content:center;gap:8px;margin-top:8px;padding-top:8px;border-top:1px solid var(--vscode-widget-border,rgba(128,128,128,.2))";
        const makeStepper = (label, max, getV, setV) => {
          const box = document.createElement("div");
          box.style.cssText = "display:inline-flex;align-items:center;gap:4px";
          const dec = document.createElement("button"); dec.type = "button"; dec.className = "oc-dt-nav"; dec.textContent = "−";
          const txt = document.createElement("span"); txt.style.cssText = "min-width:34px;text-align:center;font-variant-numeric:tabular-nums";
          const inc = document.createElement("button"); inc.type = "button"; inc.className = "oc-dt-nav"; inc.textContent = "+";
          const paint = () => { txt.textContent = pad(getV()) + label; };
          dec.addEventListener("click", () => { setV((getV() + max - 1) % max); paint(); emit(); });
          inc.addEventListener("click", () => { setV((getV() + 1) % max); paint(); emit(); });
          paint();
          box.append(dec, txt, inc);
          return box;
        };
        timeRow.append(
          makeStepper("时", 24, () => selH, (v) => { selH = v; }),
          makeStepper("分", 60, () => selM, (v) => { selM = v; })
        );

        const foot = document.createElement("div");
        foot.className = "oc-dt-foot";
        const clearBtn = document.createElement("button");
        clearBtn.type = "button"; clearBtn.className = "oc-dt-act"; clearBtn.textContent = "清空";
        clearBtn.addEventListener("click", () => {
          if (this._value !== "") {
            this.value = "";
            this.dispatchEvent(new Event("input", { bubbles: true }));
            this.dispatchEvent(new Event("change", { bubbles: true }));
          }
          closeActivePopup();
        });
        const okBtn = document.createElement("button");
        okBtn.type = "button"; okBtn.className = "oc-dt-act primary"; okBtn.textContent = "确定";
        okBtn.addEventListener("click", () => { emit(); closeActivePopup(); });
        foot.append(clearBtn, okBtn);

        pop.append(head, grid, timeRow, foot);
        positionPopup(pop, this);
        activePopup = pop;
        activeOwner = this;
        bindPopupDismiss(pop, this, (ev) => {
          if (ev.key === "Escape") { ev.preventDefault(); closeActivePopup(); this._btn.focus(); }
        });
      }
    }
    customElements.define("allde-datetime", AlldeDatetimeElement);
  }
})();
