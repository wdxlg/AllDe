// OpenCode: Bridge 页「网页端」区块（web-remote-20261122，web-remote-ui-20261122 重做界面）。
// 独立的可折叠卡片（和「连接设置」「高级设置」同款 details.opencode-bridge-card），放在「高级设置」上面。
// 标题行：网页端 + 状态（未启用 / 已启用 / 临时 / Bridge 未启动 / 无隧道）+ 启用开关，折叠时也能看到。
// 展开：公网地址 / 本机地址（复制、打开）、访问密码（显示、复制、重新生成并二次确认）；只在用不了时多一行提示（Bridge 未启动 / 需要先开启隧道 / 共享聊天记录关闭 / 操作失败）。
// web-remote-card-trim-20261122：去掉说明段和 临时/装到手机/密码安全 提示；未启用时卡片锁定折叠（标题行只有开关能点，箭头变暗），启用时可展开、启用瞬间自动展开。
// 数据与操作都在扩展端（opencode.webRemote.*，见 000-extension.js/web-remote.mjs）；本区块只用原生 DOM，不依赖其它模块。
// 每 3 秒刷新：只改变化了的文字和属性（不重建 DOM、不抢焦点），按下鼠标或等待确认时不刷新。
var OC_WEB_REMOTE_STYLE_ID = "opencode-bridge-web-remote-style";
var OC_WEB_REMOTE_CSS = `
.opencode-bridge .ocwr-card > summary .opencode-bridge-connection-summary-main { min-width: 0; flex-wrap: nowrap !important; }
.opencode-bridge .ocwr-card > summary .ocwr-summary-detail { min-width: 0; flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.opencode-bridge .ocwr-card > summary > .opencode-bridge-state { flex: none; }
.opencode-bridge .ocwr-card > summary > .opencode-bridge-switch { flex: none; margin-left: 4px; }
.opencode-bridge .opencode-bridge-state.ocwr-state-warn::before { background: var(--vscode-editorWarning-foreground, #d29922); }
.opencode-bridge .opencode-bridge-state.ocwr-state-temp { color: var(--vscode-foreground) !important; }
.opencode-bridge .opencode-bridge-state.ocwr-state-temp::before { background: var(--vscode-charts-blue, #3794ff); }
.opencode-bridge .ocwr-body { display: flex; flex-direction: column; gap: 12px; }
/* 未启用：锁定折叠，标题行不展开（只有开关能点），箭头变暗 */
.opencode-bridge details.ocwr-card.ocwr-locked > summary { cursor: default; }
.opencode-bridge details.ocwr-card.ocwr-locked > summary::before { opacity: .3; }
.opencode-bridge details.ocwr-card.ocwr-locked > summary > .opencode-bridge-switch { cursor: pointer; }
.opencode-bridge .ocwr-rows { display: grid; grid-template-columns: max-content minmax(0, 1fr) max-content; align-items: center; column-gap: 12px; row-gap: 6px; }
.opencode-bridge .ocwr-rows[hidden], .opencode-bridge .ocwr-hint[hidden], .opencode-bridge .ocwr-icon[hidden] { display: none !important; }
.opencode-bridge .ocwr-label { font-size: 12px; color: var(--vscode-descriptionForeground); white-space: nowrap; }
.opencode-bridge .ocwr-value { box-sizing: border-box; min-width: 0; height: 26px; line-height: 24px; padding: 0 8px; border: 1px solid var(--vscode-input-border, var(--vscode-widget-border, rgba(128,128,128,.35))); border-radius: 4px; background: var(--vscode-input-background); color: var(--vscode-input-foreground, var(--vscode-foreground)); font-family: var(--monaco-monospace-font, monospace); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; user-select: text; cursor: text; }
.opencode-bridge .ocwr-value.ocwr-empty { font-family: inherit; color: var(--vscode-disabledForeground, var(--vscode-descriptionForeground)); user-select: none; cursor: default; }
.opencode-bridge .ocwr-actions { display: flex; align-items: center; gap: 2px; }
.opencode-bridge button.ocwr-icon { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 5px; background: transparent; color: var(--vscode-icon-foreground, var(--vscode-foreground)); cursor: pointer; }
.opencode-bridge button.ocwr-icon:hover:not(:disabled) { background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,.15)); }
.opencode-bridge button.ocwr-icon:disabled { opacity: .4; cursor: default; }
.opencode-bridge button.ocwr-icon .codicon { font-size: 16px; }
.opencode-bridge button.ocwr-icon.ocwr-done .codicon { color: var(--vscode-testing-iconPassed, #3fb950); }
.opencode-bridge .ocwr-value.ocwr-armed { font-family: inherit; border-color: var(--vscode-editorWarning-foreground, #d29922); color: var(--vscode-editorWarning-foreground, #d29922); user-select: none; cursor: default; }
.opencode-bridge button.ocwr-icon.ocwr-armed { color: var(--vscode-editorWarning-foreground, #d29922); background: color-mix(in srgb, var(--vscode-editorWarning-foreground, #d29922) 16%, transparent); }
.opencode-bridge .ocwr-hint { display: flex; align-items: flex-start; gap: 6px; font-size: 12px; line-height: 18px; color: var(--vscode-descriptionForeground); }
.opencode-bridge .ocwr-hint > .codicon { flex: none; font-size: 14px; line-height: 18px; }
.opencode-bridge .ocwr-hint.ocwr-warn > .codicon { color: var(--vscode-editorWarning-foreground, #d29922); }
.opencode-bridge .ocwr-hint.ocwr-error { color: var(--vscode-errorForeground); }
.opencode-bridge .ocwr-link { padding: 0; border: 0; background: none; color: var(--vscode-textLink-foreground); font: inherit; cursor: pointer; white-space: nowrap; }
.opencode-bridge .ocwr-link:hover { color: var(--vscode-textLink-activeForeground, var(--vscode-textLink-foreground)); text-decoration: underline; }
.opencode-bridge .ocwr-flash-target { animation: ocwr-flash 1.6s ease-out 1; border-radius: 6px; }
@keyframes ocwr-flash { 0% { box-shadow: 0 0 0 2px var(--vscode-focusBorder); } 100% { box-shadow: 0 0 0 2px transparent; } }
.opencode-bridge .ocwr-perms { display: flex; flex-direction: column; gap: 8px; padding-top: 8px; border-top: 1px solid var(--vscode-widget-border, rgba(128,128,128,.22)); }
.opencode-bridge .ocwr-perms[hidden] { display: none !important; }
.opencode-bridge .ocwr-perm-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.opencode-bridge .ocwr-perm-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.opencode-bridge .ocwr-perm-title { font-size: 12px; font-weight: 500; color: var(--vscode-foreground); }
.opencode-bridge .ocwr-perm-desc { font-size: 11px; color: var(--vscode-descriptionForeground); line-height: 1.4; }
`;
function ocWebRemoteEnsureStyle(doc) {
  if (!doc || doc.getElementById(OC_WEB_REMOTE_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = OC_WEB_REMOTE_STYLE_ID;
  style.textContent = OC_WEB_REMOTE_CSS;
  (doc.head ?? doc.documentElement).appendChild(style);
}
var OpenCodeWebRemoteSection = class {
  constructor(parent, commandService, insertBefore) {
    this.commandService = commandService;
    this.disposed = false;
    this.state = void 0;
    this.error = "";
    this.showPassword = false;
    this.confirmRegenerate = false;
    this.pendingEnabled = void 0;
    this.pendingDesktopView = void 0;
    this.pendingDesktopControl = void 0;
    this.pointerDown = false;
    this.locked = true;
    const doc = parent.ownerDocument;
    this.doc = doc;
    ocWebRemoteEnsureStyle(doc);
    const mk = (tag, cls, text, host) => {
      const e = doc.createElement(tag);
      if (cls) e.className = cls;
      if (text !== void 0) e.textContent = text;
      if (host) host.appendChild(e);
      return e;
    };
    const codicon = (name, host) => mk("span", `codicon codicon-${name}`, void 0, host);
    const iconButton = (host, icon, title, onClick) => {
      const b = mk("button", "ocwr-icon", void 0, host);
      b.type = "button";
      b.title = title;
      b.setAttribute("aria-label", title);
      b.icon = codicon(icon, b);
      b.onclick = (e) => { e.preventDefault(); void onClick(b); };
      return b;
    };
    // 卡片：和「连接设置」「高级设置」一样的 details.opencode-bridge-card，默认折叠（其它卡片也不记折叠状态）
    const card = mk("details", "opencode-bridge-card ocwr-card opencode-bridge-web-remote");
    card.open = false;
    if (insertBefore && insertBefore.parentNode === parent) parent.insertBefore(card, insertBefore);
    else parent.appendChild(card);
    this.root = card;
    const summary = mk("summary", "", void 0, card);
    const summaryMain = mk("div", "opencode-bridge-connection-summary-main", void 0, summary);
    mk("h3", "", "网页端", summaryMain);
    this.summaryDetail = mk("div", "opencode-bridge-connection-details ocwr-summary-detail", "", summaryMain);
    this.badge = mk("div", "opencode-bridge-state state-checking", "读取中", summary);
    this.switch = mk("button", "opencode-bridge-switch", void 0, summary);
    this.switch.type = "button";
    this.switch.setAttribute("role", "switch");
    this.switch.setAttribute("aria-checked", "false");
    this.switch.setAttribute("aria-label", "启用网页端");
    mk("span", "opencode-bridge-switch-track", void 0, this.switch);
    // 开关在 summary 里：点它只切换启用，不展开/折叠卡片
    this.switch.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.switch.disabled || !this.state) return;
      const next = this.switch.getAttribute("aria-checked") !== "true";
      this.pendingEnabled = next;
      if (next) card.open = true; // 启用：自动展开（失败会在 render 里重新锁上并折叠）
      this.render();
      void this.run("opencode.webRemote.setEnabled", next).finally(() => { this.pendingEnabled = void 0; this.render(); });
    });
    this.switch.addEventListener("keydown", (e) => e.stopPropagation());
    // 未启用时锁定：点标题行（开关以外）、回车/空格都不展开；万一被别的途径打开也立刻收回
    summary.addEventListener("click", (e) => { if (this.locked) e.preventDefault(); });
    summary.addEventListener("keydown", (e) => { if (this.locked && (e.key === "Enter" || e.key === " ")) e.preventDefault(); });
    card.addEventListener("toggle", () => { if (this.locked && card.open) card.open = false; });
    const body = mk("div", "ocwr-body", void 0, card);
    // 地址与密码
    this.rows = mk("div", "ocwr-rows", void 0, body);
    const valueRow = (label) => {
      mk("div", "ocwr-label", label, this.rows);
      const value = mk("div", "ocwr-value", "", this.rows);
      const actions = mk("div", "ocwr-actions", void 0, this.rows);
      return { value, actions };
    };
    const pub = valueRow("公网地址");
    this.publicValue = pub.value;
    this.copyPublic = iconButton(pub.actions, "copy", "复制公网地址", (b) => this.copy("publicUrl", b));
    this.openPublic = iconButton(pub.actions, "link-external", "在本机浏览器打开公网地址", () => this.run("opencode.webRemote.openInBrowser", "publicUrl"));
    const loc = valueRow("本机地址");
    this.localValue = loc.value;
    this.copyLocal = iconButton(loc.actions, "copy", "复制本机地址（只在这台电脑上能用）", (b) => this.copy("localUrl", b));
    this.openLocal = iconButton(loc.actions, "link-external", "在本机浏览器打开本机地址", () => this.run("opencode.webRemote.openInBrowser", "localUrl"));
    const pw = valueRow("访问密码");
    this.pwValue = pw.value;
    this.pwValue.addEventListener("copy", (e) => { if (!this.showPassword) e.preventDefault(); });
    this.copyPw = iconButton(pw.actions, "copy", "复制访问密码", (b) => this.copy("password", b));
    this.eyeButton = iconButton(pw.actions, "eye", "显示访问密码", () => { this.showPassword = !this.showPassword; this.render(); });
    // hark-webacl: more access passwords, each with its own permissions
    this.accountsButton = iconButton(pw.actions, "organization", "访问账号与权限（再建几个访问密码，各自勾选能做的事）", () => this.run("opencode.webRemote.manageAccounts"));
    // 重新生成要点两次：第一次只在密码框里提示（不改布局），5 秒内再点才真的生成
    this.regenButton = iconButton(pw.actions, "refresh", "重新生成访问密码（所有已登录的网页都会退出）", async () => {
      if (!this.confirmRegenerate) return this.armRegenerate();
      this.disarmRegenerate();
      await this.run("opencode.webRemote.regeneratePassword");
    });
    // hark-web-desktop: 网页端电脑画面权限（是否允许查看电脑、是否允许控制电脑）
    this.permsBox = mk("div", "ocwr-perms", void 0, body);
    const permRow = (title, desc, onToggle) => {
      const row = mk("div", "ocwr-perm-row", void 0, this.permsBox);
      const txt = mk("div", "ocwr-perm-text", void 0, row);
      mk("div", "ocwr-perm-title", title, txt);
      mk("div", "ocwr-perm-desc", desc, txt);
      const sw = mk("button", "opencode-bridge-switch", void 0, row);
      sw.type = "button";
      sw.setAttribute("role", "switch");
      sw.setAttribute("aria-checked", "true");
      sw.setAttribute("aria-label", title);
      mk("span", "opencode-bridge-switch-track", void 0, sw);
      sw.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (sw.disabled || !this.state) return;
        onToggle(sw.getAttribute("aria-checked") !== "true");
      });
      return sw;
    };
    this.viewDesktopSwitch = permRow("查看电脑", "允许网页端显示「电脑画面」按钮并实时查看屏幕", (next) => {
      this.pendingDesktopView = next;
      this.render();
      void this.run("opencode.webRemote.setDesktopPermissions", { allowView: next }).finally(() => { this.pendingDesktopView = void 0; this.render(); });
    });
    this.controlDesktopSwitch = permRow("控制电脑", "允许网页端直接操控电脑，或叫 AI 操控电脑", (next) => {
      this.pendingDesktopControl = next;
      this.render();
      void this.run("opencode.webRemote.setDesktopPermissions", { allowControl: next }).finally(() => { this.pendingDesktopControl = void 0; this.render(); });
    });
    // 只在用不了时显示一行：Bridge 未启动 / 需要先开启隧道（带跳转）/ 共享聊天记录关闭 / 操作失败
    this.hintRow = mk("div", "ocwr-hint ocwr-warn", void 0, body);
    this.hintRow.hidden = true;
    this.hintIcon = codicon("warning", this.hintRow);
    this.hintText = mk("span", "", "", this.hintRow);
    this.hintRow.appendChild(doc.createTextNode(" "));
    this.tunnelLink = mk("button", "ocwr-link", "前往隧道设置", this.hintRow);
    this.tunnelLink.type = "button";
    this.tunnelLink.onclick = () => this.revealTunnel();
    // 交互时不刷新：按下鼠标期间、等待「确认重新生成」期间
    const onDown = () => { this.pointerDown = true; };
    const onUp = () => { this.pointerDown = false; };
    card.addEventListener("pointerdown", onDown);
    doc.addEventListener("pointerup", onUp, true);
    this.removeDocListener = () => doc.removeEventListener("pointerup", onUp, true);
    this.render();
    void this.refresh();
    this.timer = setInterval(() => {
      if (!card.isConnected || doc.visibilityState === "hidden" || this.pointerDown || this.confirmRegenerate) return;
      void this.refresh();
    }, 3e3);
  }
  async refresh() {
    if (this.disposed) return;
    try {
      const state = await this.commandService.executeCommand("opencode.webRemote.getState");
      if (this.disposed || !state || typeof state !== "object") return;
      this.state = state;
      this.error = "";
    } catch (error) {
      if (this.disposed) return;
      this.state = void 0;
      this.error = "网页端组件未就绪：" + (error instanceof Error ? error.message : String(error));
    }
    this.render();
  }
  async run(command, ...args) {
    this.error = "";
    try {
      const state = await this.commandService.executeCommand(command, ...args);
      if (state && typeof state === "object") this.state = state;
    } catch (error) {
      this.error = "操作失败：" + (error instanceof Error ? error.message : String(error));
    }
    this.render();
    void this.refresh();
  }
  async copy(kind, button) {
    try {
      const ok = await this.commandService.executeCommand("opencode.webRemote.copy", kind);
      if (!ok) return this.flash("现在没有可复制的内容", true);
      // 复制成功：按钮上的图标短暂变成对勾（不改布局）
      button.icon.className = "codicon codicon-check";
      button.classList.add("ocwr-done");
      clearTimeout(button.doneTimer);
      button.doneTimer = setTimeout(() => { button.icon.className = "codicon codicon-copy"; button.classList.remove("ocwr-done"); }, 1400);
    } catch (error) {
      this.flash("复制失败：" + (error instanceof Error ? error.message : String(error)), true);
    }
  }
  armRegenerate() {
    this.confirmRegenerate = true;
    this.render();
    clearTimeout(this.confirmTimer);
    this.confirmTimer = setTimeout(() => this.disarmRegenerate(), 5e3);
  }
  disarmRegenerate() {
    clearTimeout(this.confirmTimer);
    if (!this.confirmRegenerate) return;
    this.confirmRegenerate = false;
    this.render();
  }
  revealTunnel() {
    const page = this.root.closest(".opencode-bridge") || this.root.parentElement;
    const target = page?.querySelector(".opencode-bridge-tunnel-proxy") || page?.querySelector(".opencode-bridge-connection-card");
    if (!target) return;
    const details = target.closest("details");
    if (details && !details.open) details.open = true;
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    target.classList.remove("ocwr-flash-target");
    void target.offsetWidth;
    target.classList.add("ocwr-flash-target");
    setTimeout(() => target.classList.remove("ocwr-flash-target"), 1700);
  }
  flash(text, warn) {
    if (this.disposed) return;
    this.note = { text, warn: !!warn };
    this.render();
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => { if (!this.disposed) { this.note = void 0; this.render(); } }, 4e3);
  }
  // 只在值变化时写 DOM，3 秒刷新不会造成闪动或打断选择
  static set(el, key, value) {
    if (key === "text") { if (el.textContent !== value) el.textContent = value; }
    else if (key === "hidden") { if (el.hidden !== !!value) el.hidden = !!value; }
    else if (key === "disabled") { if (el.disabled !== !!value) el.disabled = !!value; }
    else if (el.getAttribute(key) !== value) el.setAttribute(key, value);
  }
  render() {
    if (this.disposed) return;
    const set = OpenCodeWebRemoteSection.set;
    const s = this.state;
    const enabled = this.pendingEnabled ?? !!s?.enabled;
    const tunnelName = { cloudflare: "Cloudflare 快速隧道", "cloudflare-named": "Cloudflare 命名隧道", ngrok: "ngrok", tailscale: "Tailscale" }[s?.tunnel] || (s?.tunnel ? String(s.tunnel) : "");
    const running = s?.bridgeState === "running";
    const temporary = s?.temporary === true;
    // 状态：未启用 / Bridge 未启动 / 无隧道 / 临时 / 已启用
    let chip = "读取中", chipClass = "state-checking";
    if (this.error && !s) { chip = "不可用"; chipClass = "state-error"; }
    else if (s && !enabled) { chip = "未启用"; chipClass = "state-stopped"; }
    else if (s && !running) { chip = "Bridge 未启动"; chipClass = "state-stopped ocwr-state-warn"; }
    else if (s && !s.publicUrl) { chip = "无隧道"; chipClass = "state-stopped ocwr-state-warn"; }
    else if (s && temporary) { chip = "临时"; chipClass = "state-stopped ocwr-state-temp"; }
    else if (s) { chip = "已启用"; chipClass = "state-running"; }
    set(this.badge, "text", chip);
    set(this.badge, "class", `opencode-bridge-state ${chipClass}`);
    set(this.badge, "title", this.error && !s ? this.error : temporary && enabled ? "临时模式：没有打开文件夹，网页端能聊天，文件页不可用" : "");
    set(this.switch, "aria-checked", String(enabled));
    set(this.switch, "disabled", !s || this.pendingEnabled !== void 0);
    set(this.switch, "title", !s ? "正在读取网页端状态" : enabled ? `关闭${tunnelName ? "「" + tunnelName + "」的" : ""}网页端（这条隧道上已登录的网页会立即退出）` : `启用${tunnelName ? "「" + tunnelName + "」的" : ""}网页端`);
    // 未启用（或还没读到状态）：锁定并折叠
    this.locked = !enabled;
    if (this.root.classList.contains("ocwr-locked") !== this.locked) this.root.classList.toggle("ocwr-locked", this.locked);
    if (this.locked && this.root.open) this.root.open = false;
    // hark-web-tunnel-fix-20261129: 网页端按隧道独立，卡片写明管的是哪条隧道（开关、密码、账号都只作用于这一条）
    let detail = tunnelName ? `${tunnelName}` : "";
    if (s && enabled && running && s.publicUrl) {
      let host = s.publicUrl;
      try { host = new URL(s.publicUrl).host; } catch {}
      detail = (tunnelName ? tunnelName + " · " : "") + (s.activeSessions ? `${host} · ${s.activeSessions} 个网页登录` : host);
    }
    set(this.summaryDetail, "text", detail);
    set(this.summaryDetail, "title", detail);
    set(this.summaryDetail, "hidden", !detail);
    // 展开内容：公网地址 / 本机地址 / 访问密码 / 电脑权限
    set(this.rows, "hidden", !enabled);
    set(this.permsBox, "hidden", !enabled);
    const allowView = this.pendingDesktopView ?? (s?.allowDesktopView !== false);
    const allowControl = this.pendingDesktopControl ?? (s?.allowDesktopControl !== false);
    set(this.viewDesktopSwitch, "aria-checked", String(allowView));
    set(this.viewDesktopSwitch, "disabled", !s || !enabled || this.pendingDesktopView !== void 0);
    set(this.viewDesktopSwitch, "title", allowView ? "关闭网页端查看电脑画面权限" : "开启网页端查看电脑画面权限");
    set(this.controlDesktopSwitch, "aria-checked", String(allowControl));
    set(this.controlDesktopSwitch, "disabled", !s || !enabled || this.pendingDesktopControl !== void 0);
    set(this.controlDesktopSwitch, "title", allowControl ? "关闭网页端控制电脑权限" : "开启网页端控制电脑权限");
    const value = (el, text, empty, full, extra = "") => {
      set(el, "text", text || empty);
      set(el, "class", text ? `ocwr-value${extra}` : "ocwr-value ocwr-empty");
      set(el, "title", text ? full ?? text : "");
    };
    value(this.publicValue, s?.publicUrl, !running ? "—" : "未连接隧道");
    value(this.localValue, s?.localUrl, "—");
    const pw = s?.password || "";
    if (this.confirmRegenerate) value(this.pwValue, "再点一次确认（这条隧道的网页登录会全部退出）", "", void 0, " ocwr-armed");
    else value(this.pwValue, pw ? (this.showPassword ? pw : "•".repeat(12)) : "", "—", this.showPassword ? pw : "");
    set(this.copyPublic, "disabled", !s?.publicUrl);
    set(this.openPublic, "disabled", !s?.publicUrl);
    set(this.copyLocal, "disabled", !s?.localUrl);
    set(this.openLocal, "disabled", !s?.localUrl);
    set(this.copyPw, "disabled", !pw);
    set(this.eyeButton, "disabled", !pw);
    set(this.eyeButton.icon, "class", `codicon codicon-${this.showPassword ? "eye-closed" : "eye"}`);
    set(this.eyeButton, "title", this.showPassword ? "隐藏访问密码" : "显示访问密码");
    set(this.eyeButton, "aria-label", this.showPassword ? "隐藏访问密码" : "显示访问密码");
    set(this.regenButton, "disabled", !s);
    set(this.regenButton, "class", this.confirmRegenerate ? "ocwr-icon ocwr-armed" : "ocwr-icon");
    set(this.regenButton, "title", this.confirmRegenerate ? "确认重新生成访问密码" : `重新生成${tunnelName ? "「" + tunnelName + "」的" : ""}访问密码（这条隧道上已登录的网页都会退出）`);
    // 至多一行，只在用不了时出现
    const note = this.error ? this.error : this.note?.warn ? this.note.text : "";
    let hint = "", tunnel = false;
    if (note) hint = note;
    else if (s && enabled && !running) hint = "Bridge 未启动";
    else if (s && enabled && !s.publicUrl) { hint = "需要先开启隧道"; tunnel = true; }
    else if (s && enabled && s.sharedHistory === false) hint = "共享聊天记录已关闭，网页端看不到对话";
    set(this.hintRow, "hidden", !hint || (!enabled && !note));
    set(this.hintRow, "class", note ? "ocwr-hint ocwr-error" : "ocwr-hint ocwr-warn");
    set(this.hintIcon, "class", `codicon codicon-${note ? "error" : "warning"}`);
    set(this.hintText, "text", hint);
    set(this.tunnelLink, "hidden", !tunnel);
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.timer);
    clearTimeout(this.flashTimer);
    clearTimeout(this.confirmTimer);
    this.removeDocListener?.();
    this.root?.remove();
  }
};
export { OpenCodeWebRemoteSection };
