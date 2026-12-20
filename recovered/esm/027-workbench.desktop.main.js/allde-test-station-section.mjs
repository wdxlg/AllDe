// AllDe: Bridge 页「测试站」区块（hark-test-station-20261212）。
// 和「网页端」同款的可折叠卡片：标题行 测试站 + 状态 + 启用开关；未启用时锁定折叠，启用瞬间自动展开。
// 展开：公网地址 + 四个小方块按钮（复制地址 / 打开地址 / 复制指纹提示词 / 复制醍醐提示词）。
// 数据与操作都在扩展端（allde.testStation.*，见 000-extension.js/test-station.mjs）；样式沿用网页端区块的 ocwr-* 类。
var OC_TEST_STATION_STYLE_ID = "allde-bridge-test-station-style";
var OC_TEST_STATION_CSS = `
.allde-bridge .ocwr-card.octs-card .octs-svg { width: 16px; height: 16px; display: block; }
.allde-bridge .ocwr-card.octs-card button.ocwr-icon .octs-check { display: none; }
.allde-bridge .ocwr-card.octs-card button.ocwr-icon.ocwr-done .octs-svg { display: none; }
.allde-bridge .ocwr-card.octs-card button.ocwr-icon.ocwr-done .octs-check { display: inline-block; }
.allde-bridge .ocwr-card.octs-card button.ocwr-icon.ocwr-done > .codicon:not(.octs-check) { display: none; }
`;
var OC_TS_SVG_NS = "http://www.w3.org/2000/svg";
// 小矢量图标（16px，跟随前景色）
var OC_TS_ICONS = {
  // 指纹
  fingerprint: [["path", { d: "M3.2 5.2A5.5 5.5 0 0 1 13 6" }], ["path", { d: "M2.6 8.6c0-3 2.4-5.3 5.4-5.3" }], ["path", { d: "M5 13.3c-.7-1.2-1.1-2.6-1.1-4.2a4.1 4.1 0 0 1 8.2 0" }], ["path", { d: "M7.2 14.4c-.9-1.5-1.4-3.3-1.4-5.3a2.2 2.2 0 0 1 4.4 0c0 1.5.4 2.9 1 4.1" }], ["path", { d: "M8 9.1c0 2.1.6 4 1.6 5.4" }], ["path", { d: "M12.1 9.1c0 1.2.2 2.3.6 3.3" }]],
  // 醍醐（鹈鹕骑自行车）：自行车
  bicycle: [["circle", { cx: "3.5", cy: "11.5", r: "2.5" }], ["circle", { cx: "12.5", cy: "11.5", r: "2.5" }], ["path", { d: "M3.5 11.5 6 6.5h5l1.5 5M6 6.5l2.5 5 2.5-5M5.2 4.5h2M10 4.5h1.6l-.6 2" }]]
};
function ocTestStationEnsureStyle(doc) {
  if (!doc || doc.getElementById(OC_TEST_STATION_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = OC_TEST_STATION_STYLE_ID;
  style.textContent = OC_TEST_STATION_CSS;
  (doc.head ?? doc.documentElement).appendChild(style);
}
var AllDeTestStationSection = class {
  static _cachedState = void 0;
  constructor(parent, commandService, insertBefore) {
    this.commandService = commandService;
    this.disposed = false;
    this.state = AllDeTestStationSection._cachedState;
    this.error = "";
    this.pendingEnabled = void 0;
    this.pointerDown = false;
    this.locked = true;
    const doc = parent.ownerDocument;
    this.doc = doc;
    ocTestStationEnsureStyle(doc);
    const mk = (tag, cls, text, host) => {
      const e = doc.createElement(tag);
      if (cls) e.className = cls;
      if (text !== void 0) e.textContent = text;
      if (host) host.appendChild(e);
      return e;
    };
    const codicon = (name, host) => mk("span", `codicon codicon-${name}`, void 0, host);
    const svgIcon = (name, host) => {
      const svg = doc.createElementNS(OC_TS_SVG_NS, "svg");
      svg.setAttribute("viewBox", "0 0 16 16");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1.15");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.setAttribute("class", "octs-svg");
      svg.setAttribute("aria-hidden", "true");
      // 逐个创建内置图形（工作台启用了 Trusted Types，不能用 innerHTML）
      for (const [tag, attrs] of OC_TS_ICONS[name] || []) {
        const el = doc.createElementNS(OC_TS_SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
        svg.appendChild(el);
      }
      host.appendChild(svg);
      return svg;
    };
    const iconButton = (host, icon, title, onClick, svg) => {
      const b = mk("button", "ocwr-icon", void 0, host);
      b.type = "button";
      b.title = title;
      b.setAttribute("aria-label", title);
      if (svg) { svgIcon(icon, b); codicon("check", b).classList.add("octs-check"); }
      else b.icon = codicon(icon, b);
      b.onclick = (e) => { e.preventDefault(); void onClick(b); };
      return b;
    };
    const card = mk("details", "allde-bridge-card ocwr-card octs-card allde-bridge-test-station");
    card.open = false;
    if (insertBefore && insertBefore.parentNode === parent) parent.insertBefore(card, insertBefore);
    else parent.appendChild(card);
    this.root = card;
    const summary = mk("summary", "", void 0, card);
    const summaryMain = mk("div", "allde-bridge-connection-summary-main", void 0, summary);
    mk("h3", "", "测试站", summaryMain);
    this.summaryDetail = mk("div", "allde-bridge-connection-details ocwr-summary-detail", "", summaryMain);
    this.badge = mk("div", "allde-bridge-state state-checking", "读取中", summary);
    this.switch = mk("button", "allde-bridge-switch", void 0, summary);
    this.switch.type = "button";
    this.switch.setAttribute("role", "switch");
    this.switch.setAttribute("aria-checked", "false");
    this.switch.setAttribute("aria-label", "启用测试站");
    mk("span", "allde-bridge-switch-track", void 0, this.switch);
    this.switch.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.switch.disabled || !this.state) return;
      const next = this.switch.getAttribute("aria-checked") !== "true";
      this.pendingEnabled = next;
      if (next) card.open = true;
      this.render();
      void this.run("allde.testStation.setEnabled", next).finally(() => { this.pendingEnabled = void 0; this.render(); });
    });
    this.switch.addEventListener("keydown", (e) => e.stopPropagation());
    summary.addEventListener("click", (e) => { if (this.locked) e.preventDefault(); });
    summary.addEventListener("keydown", (e) => { if (this.locked && (e.key === "Enter" || e.key === " ")) e.preventDefault(); });
    card.addEventListener("toggle", () => { if (this.locked && card.open) card.open = false; });
    const body = mk("div", "ocwr-body", void 0, card);
    this.rows = mk("div", "ocwr-rows", void 0, body);
    mk("div", "ocwr-label", "公网地址", this.rows);
    this.publicValue = mk("div", "ocwr-value", "", this.rows);
    const actions = mk("div", "ocwr-actions", void 0, this.rows);
    this.copyUrl = iconButton(actions, "copy", "复制测试站地址", (b) => this.copy("url", b));
    this.openUrl = iconButton(actions, "link-external", "在本机浏览器打开测试站", () => this.run("allde.testStation.openInBrowser"));
    this.copyFp = iconButton(actions, "fingerprint", "复制测试指纹提示词", (b) => this.copy("fpPrompt", b), true);
    this.copyTihu = iconButton(actions, "bicycle", "复制醍醐提示词（鹈鹕骑自行车）", (b) => this.copy("tihuPrompt", b), true);
    this.hintRow = mk("div", "ocwr-hint ocwr-warn", void 0, body);
    this.hintRow.hidden = true;
    this.hintIcon = codicon("warning", this.hintRow);
    this.hintText = mk("span", "", "", this.hintRow);
    const onDown = () => { this.pointerDown = true; };
    const onUp = () => { this.pointerDown = false; };
    card.addEventListener("pointerdown", onDown);
    doc.addEventListener("pointerup", onUp, true);
    this.removeDocListener = () => doc.removeEventListener("pointerup", onUp, true);
    this.render();
    void this.refresh();
    this.timer = setInterval(() => {
      if (!card.isConnected || doc.visibilityState === "hidden" || this.pointerDown) return;
      void this.refresh();
    }, 3e3);
  }
  async refresh() {
    if (this.disposed) return;
    try {
      const state = await this.commandService.executeCommand("allde.testStation.getState");
      if (this.disposed || !state || typeof state !== "object") return;
      AllDeTestStationSection._cachedState = state;
      this.state = state;
      this.error = "";
    } catch (error) {
      if (this.disposed) return;
      this.state = void 0;
      this.error = "测试站组件未就绪：" + (error instanceof Error ? error.message : String(error));
    }
    this.render();
  }
  async run(command, ...args) {
    this.error = "";
    try {
      const state = await this.commandService.executeCommand(command, ...args);
      if (state && typeof state === "object") { AllDeTestStationSection._cachedState = state; this.state = state; }
    } catch (error) {
      this.error = "操作失败：" + (error instanceof Error ? error.message : String(error));
    }
    this.render();
    void this.refresh();
  }
  async copy(kind, button) {
    try {
      const ok = await this.commandService.executeCommand("allde.testStation.copy", kind);
      if (!ok) return this.flash("现在没有可复制的内容");
      const restore = button.icon ? button.icon.className : "";
      if (button.icon) button.icon.className = "codicon codicon-check";
      button.classList.add("ocwr-done");
      clearTimeout(button.doneTimer);
      button.doneTimer = setTimeout(() => { if (button.icon) button.icon.className = restore; button.classList.remove("ocwr-done"); }, 1400);
    } catch (error) {
      this.flash("复制失败：" + (error instanceof Error ? error.message : String(error)));
    }
  }
  flash(text) {
    if (this.disposed) return;
    this.note = text;
    this.render();
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => { if (!this.disposed) { this.note = void 0; this.render(); } }, 4e3);
  }
  static set(el, key, value) {
    if (key === "text") { if (el.textContent !== value) el.textContent = value; }
    else if (key === "hidden") { if (el.hidden !== !!value) el.hidden = !!value; }
    else if (key === "disabled") { if (el.disabled !== !!value) el.disabled = !!value; }
    else if (el.getAttribute(key) !== value) el.setAttribute(key, value);
  }
  render() {
    if (this.disposed) return;
    const set = AllDeTestStationSection.set;
    const s = this.state;
    const enabled = this.pendingEnabled ?? !!s?.enabled;
    const running = s?.bridgeState === "running";
    let chip = "读取中", chipClass = "state-checking";
    if (this.error && !s) { chip = "不可用"; chipClass = "state-error"; }
    else if (s && !enabled) { chip = "未启用"; chipClass = "state-stopped"; }
    else if (s && !running) { chip = "Bridge 未启动"; chipClass = "state-stopped ocwr-state-warn"; }
    else if (s && !s.publicUrl) { chip = "无隧道"; chipClass = "state-stopped ocwr-state-warn"; }
    else if (s) { chip = "已启用"; chipClass = "state-running"; }
    set(this.badge, "text", chip);
    set(this.badge, "class", `allde-bridge-state ${chipClass}`);
    set(this.badge, "title", this.error && !s ? this.error : "");
    set(this.switch, "aria-checked", String(enabled));
    set(this.switch, "disabled", !s || this.pendingEnabled !== void 0);
    set(this.switch, "title", !s ? "正在读取测试站状态" : enabled ? "关闭测试站（公网地址立即失效）" : "启用测试站（在 Bridge 隧道上打开一个公网测试页面）");
    this.locked = !enabled;
    if (this.root.classList.contains("ocwr-locked") !== this.locked) this.root.classList.toggle("ocwr-locked", this.locked);
    if (this.locked && this.root.open) this.root.open = false;
    let detail = "";
    if (s && enabled && running && s.publicUrl) {
      let host = s.publicUrl;
      try { host = new URL(s.publicUrl).host; } catch {}
      detail = host + (s.results ? ` · ${s.results} 条结果` : "");
    }
    set(this.summaryDetail, "text", detail);
    set(this.summaryDetail, "title", detail);
    set(this.summaryDetail, "hidden", !detail);
    set(this.rows, "hidden", !enabled);
    const url = s?.publicUrl || "";
    set(this.publicValue, "text", url || (!running ? "—" : "未连接隧道"));
    set(this.publicValue, "class", url ? "ocwr-value" : "ocwr-value ocwr-empty");
    set(this.publicValue, "title", url);
    for (const b of [this.copyUrl, this.openUrl, this.copyFp, this.copyTihu]) set(b, "disabled", !url);
    let hint = "";
    if (this.error) hint = this.error;
    else if (this.note) hint = this.note;
    else if (s && enabled && !running) hint = "Bridge 未启动";
    else if (s && enabled && !s.publicUrl) hint = "需要先开启隧道";
    set(this.hintRow, "hidden", !hint || (!enabled && !this.error && !this.note));
    set(this.hintRow, "class", this.error || this.note ? "ocwr-hint ocwr-error" : "ocwr-hint ocwr-warn");
    set(this.hintIcon, "class", `codicon codicon-${this.error || this.note ? "error" : "warning"}`);
    set(this.hintText, "text", hint);
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.timer);
    clearTimeout(this.flashTimer);
    this.removeDocListener?.();
    this.root?.remove();
  }
};
export { AllDeTestStationSection };
