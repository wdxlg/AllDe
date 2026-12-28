// AllDe 网页端 —— 工作台（web-remote-workbench-20261123，网页版重做）。无外部依赖；所有接口在 /web/api/ 下，登录后用 HttpOnly Cookie。
// model-picker-unify-20261218：本页 CSP 不允许内联 <style>，模型列表（oc-model-picker.js）的样式已放在 app.css 里
window.OC_MP_EXTERNAL_CSS = true;
// 活动栏 + 资源管理器 / 搜索 / 源代码管理、多标签编辑器、终端 + 输出面板、右侧聊天（选模型、直接审批）、Ctrl+P 快速打开、Ctrl+Shift+P 命令面板、状态栏；
// 颜色和文件图标来自电脑上 AllDe 当前的颜色主题 / 文件图标主题；手机上单列 + 底部标签。
// 聊天部分沿用 web-remote-2-20261122：审批卡片、SSE 断线自动重连（指数退避 + 事件 id 续传 + 心跳看门狗 + 复查登录）。
// webui-parity-20261123：外观和动效对齐电脑上的 AllDe —— 登录后加载应用自带的 workbench.desktop.main.css + codicon（/web/vendor/），
// DOM 用 VS Code / AllDe 的真实结构和类名（.monaco-workbench / .part.* / .composite-bar / .monaco-list-row / .tabs-container .tab /
// .quick-input-widget / .monaco-menu / .interactive-session …），颜色变量由服务端按应用自己的颜色注册表 + 当前主题算出。
// 重连与审批归属的思路参考 rainfish-home/dsh-mobi-web（MIT License, Copyright (c) 2026 rainfish-home），代码为重写，未复制。
(function () {
  "use strict";
  // AllDe 自定义下拉控件 <allde-select>（替代原生 <select>，零全局拦截，样式由 app.css 提供以符合 CSP）
  if (typeof customElements !== "undefined" && !customElements.get("allde-select")) {
    const SVG_NS = "http://www.w3.org/2000/svg";
    let openMenu = null, openHost = null;
    function mkSvg(d, cls) {
      const s = document.createElementNS(SVG_NS, "svg");
      s.setAttribute("viewBox", "0 0 12 12"); s.setAttribute("fill", "none"); s.setAttribute("aria-hidden", "true");
      if (cls) s.setAttribute("class", cls);
      const p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("d", d); p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", "1.4");
      p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
      s.appendChild(p); return s;
    }
    function closeOpenMenu() {
      if (openMenu) { openMenu.remove(); openMenu = null; }
      if (openHost) { openHost.removeAttribute("data-open"); openHost.setAttribute("aria-expanded", "false"); openHost = null; }
    }
    document.addEventListener("pointerdown", (ev) => {
      if (!openMenu) return;
      if (openMenu.contains(ev.target) || (openHost && openHost.contains(ev.target))) return;
      closeOpenMenu();
    }, true);
    window.addEventListener("blur", closeOpenMenu);
    window.addEventListener("resize", closeOpenMenu);
    class AlldeSelect extends HTMLElement {
      constructor() {
        super();
        this._val = undefined;
        this._lbl = null;
        this._chv = null;
        this._mo = null;
      }
      connectedCallback() {
        if (!this.hasAttribute("tabindex")) this.setAttribute("tabindex", "0");
        this.setAttribute("role", "combobox");
        this.setAttribute("aria-haspopup", "listbox");
        this.setAttribute("aria-expanded", "false");
        this._ensureChrome();
        if (!this._mo) {
          this._mo = new MutationObserver(() => { this._ensureChrome(); this._sync(); });
          this._mo.observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ["selected", "disabled", "value", "label"], characterData: true });
        }
        if (!this._bound) {
          this._bound = true;
          this.addEventListener("click", (e) => { if (this.disabled) return; e.stopPropagation(); this._toggle(); });
          this.addEventListener("keydown", (e) => {
            if (this.disabled) return;
            if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); this._open(); }
            else if (e.key === "Escape") { closeOpenMenu(); }
          });
        }
        this._sync();
      }
      disconnectedCallback() { if (openHost === this) closeOpenMenu(); }
      _ensureChrome() {
        if (!this._lbl || !this._lbl.parentNode) {
          this._lbl = document.createElement("span");
          this._lbl.className = "allde-sel-lbl";
          this.appendChild(this._lbl);
        }
        if (!this._chv || !this._chv.parentNode) {
          this._chv = mkSvg("M3 4.5L6 7.5L9 4.5", "allde-sel-chv");
          this.appendChild(this._chv);
        }
      }
      get options() { return Array.from(this.querySelectorAll("option")); }
      get disabled() { return this.hasAttribute("disabled"); }
      set disabled(v) { if (v) this.setAttribute("disabled", ""); else this.removeAttribute("disabled"); }
      get value() {
        const opts = this.options;
        if (this._val !== undefined && opts.some((o) => o.value === this._val)) return this._val;
        const sel = opts.find((o) => o.selected || o.hasAttribute("selected")) || opts[0];
        return sel ? sel.value : (this._val ?? "");
      }
      set value(v) {
        this._val = String(v ?? "");
        for (const o of this.options) o.selected = (o.value === this._val);
        this._sync();
      }
      get selectedIndex() { const v = this.value; return this.options.findIndex((o) => o.value === v); }
      set selectedIndex(i) { const o = this.options[i]; if (o) this.value = o.value; }
      get selectedOptions() { const idx = this.selectedIndex; return idx >= 0 ? [this.options[idx]] : []; }
      _sync() {
        if (this._syncing) return;
        this._syncing = true;
        this._ensureChrome();
        const opts = this.options;
        let cur = opts.find((o) => o.value === this._val);
        if (!cur) cur = opts.find((o) => o.selected || o.hasAttribute("selected")) || opts[0];
        if (cur && this._val === undefined) this._val = cur.value;
        const txt = cur ? (cur.textContent || cur.value || "") : "";
        if (this._lbl.textContent !== txt) this._lbl.textContent = txt;
        this._syncing = false;
      }
      _toggle() { if (openHost === this) closeOpenMenu(); else this._open(); }
      _open() {
        closeOpenMenu();
        const opts = this.options;
        if (!opts.length) return;
        const menu = document.createElement("div");
        menu.className = "allde-sel-menu"; menu.setAttribute("role", "listbox");
        const curVal = this.value;
        const addOpt = (o) => {
          const row = document.createElement("div");
          row.className = "allde-sel-opt" + (o.value === curVal ? " is-sel" : "") + (o.disabled ? " is-dis" : "");
          row.setAttribute("role", "option"); row.setAttribute("aria-selected", o.value === curVal ? "true" : "false");
          const t = document.createElement("span"); t.className = "allde-sel-opt-t"; t.textContent = o.textContent || o.value;
          row.appendChild(t);
          if (o.value === curVal) row.appendChild(mkSvg("M2.5 6.2L5 8.7L9.5 3.5", "allde-sel-chk"));
          row.addEventListener("click", (ev) => {
            ev.stopPropagation();
            if (o.disabled) return;
            const changed = this.value !== o.value;
            this.value = o.value;
            closeOpenMenu();
            if (changed) { this.dispatchEvent(new Event("input", { bubbles: true })); this.dispatchEvent(new Event("change", { bubbles: true })); }
          });
          menu.appendChild(row);
        };
        for (const ch of Array.from(this.children)) {
          if (ch.tagName === "OPTGROUP") {
            const g = document.createElement("div"); g.className = "allde-sel-grp"; g.textContent = ch.label || "";
            menu.appendChild(g);
            for (const o of Array.from(ch.querySelectorAll("option"))) addOpt(o);
          } else if (ch.tagName === "OPTION") addOpt(ch);
        }
        document.body.appendChild(menu);
        const r = this.getBoundingClientRect();
        const mw = Math.max(r.width, 140);
        menu.style.minWidth = mw + "px";
        const mh = Math.min(menu.scrollHeight || 220, 280);
        const top = (r.bottom + 4 + mh > window.innerHeight - 8 && r.top - 4 - mh > 8) ? (r.top - 4 - mh) : (r.bottom + 4);
        const left = Math.max(8, Math.min(r.left, window.innerWidth - Math.max(mw, menu.offsetWidth || mw) - 8));
        menu.style.top = Math.max(8, top) + "px";
        menu.style.left = left + "px";
        openMenu = menu; openHost = this;
        this.setAttribute("data-open", "1"); this.setAttribute("aria-expanded", "true");
      }
    }
    customElements.define("allde-select", AlldeSelect);
  }
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || "");
  const store = { get(k, d) { try { const v = localStorage.getItem("ocwb." + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem("ocwb." + k, JSON.stringify(v)); } catch {} } };
  const CI = (name, extra) => '<span class="codicon codicon-' + name + (extra ? " " + extra : "") + '"></span>';
  const ICO = {
    chevron: CI("chevron-right"), folder: CI("folder"), folderOpen: CI("folder-opened"), file: CI("file"),
    plus: CI("add"), minus: CI("remove"), open: CI("go-to-file"), close: CI("close"), trash: CI("trash"), edit: CI("edit"),
    discard: CI("discard"), term: CI("terminal"), chat: CI("chat-sparkle"), gear: CI("gear")
  };
  const actionItem = (icon, title, onclick, extraCls) => {
    const li = el("li", "action-item" + (extraCls ? " " + extraCls : "")); li.setAttribute("role", "presentation");
    const a = el("a", "action-label codicon codicon-" + icon); a.setAttribute("role", "button"); a.tabIndex = 0; a.title = title; a.setAttribute("aria-label", title);
    a.onclick = (e) => { e.preventDefault(); e.stopPropagation(); onclick(e); };
    li.appendChild(a); return li;
  };
  const actionBar = (items) => { const tb = el("div", "monaco-toolbar"), ab = el("div", "monaco-action-bar"), ul = el("ul", "actions-container"); ul.setAttribute("role", "toolbar"); for (const it of items) if (it) ul.appendChild(it); ab.appendChild(ul); tb.appendChild(ab); return tb; };


  // ---------- hark-webacl-ui2：界面跟着访问账号的权限变（没权限的按钮、菜单项、面板直接不显示；服务端仍逐个接口检查） ----------
  const PERMS = { list: null };
  function permHas(k) {
    if (!PERMS.list) return true;
    if (k === "desktop.view" || k === "desktop.control") return PERMS.list.includes(k);
    return PERMS.list.includes("full") || PERMS.list.includes(k);
  }
  const PERM_UI = {
    "chat.view": ['#aux-tabs [data-aux="chat"]', '#mobilebar [data-m="chat"]', "#chat-view", "#sb-model-item"],
    "chat.send": ["#composer-part", "#new-chat", "#stop-item"],
    "chat.mode": ["#model-picker", "#sb-model-item", "#effort-picker", "#perm-chip", "#subagent-chip"],
    "chat.manage": ["#ws-chip"],
    "chat.approve": ["#approvals button", "#approvals .monaco-button", "#approvals .oc-wr-approval-actions"],
    "voice": ["#mic-item"],
    "files.read": ['#activitybar [data-view="explorer"]', '#activitybar [data-view="search"]', '#activitybar [data-view="git"]', '#mobilebar [data-m="explorer"]', '#mobilebar [data-m="search"]', '#mobilebar [data-m="git"]', '#mobilebar [data-m="editor"]', "#sb-branch-item", "#composer-add"],
    "files.write": ["#ex-new-file", "#ex-new-folder", "#git-message", "#git-commit", "#scm-box"],
    "terminal": ['#panel-tabs [data-panel="terminal"]', '#mobilebar [data-m="terminal"]', "#sb-term-item", "#term-select-item", "#term-new", "#term-kill"],
    "ide.run": ['#activitybar [data-view="run"]', '#panel-tabs [data-panel="debug"]', '#panel-tabs [data-panel="output"]', '#panel-tabs [data-panel="ports"]', "#debug-clear-item", "#output-clear-item"],
    "ide.commands": ["#command-center-host", "#page-toggles"],
    "ide.settings": ["#manage"],
    "webviews": [],
    "bridge": ["#task-shelf-host", "#sb-ai-item"],
    "desktop.view": ['#page-toggles [data-page-item="desktop"]'],
    "desktop.control": [],
    // hark-webacl-ui4
    "files.read:2": ["#sb-problems-item", "#sb-pos-item", "#sb-indent-item", "#sb-enc-item", "#sb-eol-item", "#sb-lang-item"],
    "ide.settings:2": ["#sb-tabai-item"]
  };
  // 菜单项按文字归到权限（同名的按快捷键区分：文件树的「重命名…」带 F2，对话的不带）
  const PERM_MENU = {
    "files.read": ["编辑(E)", "选择(S)", "转到(G)", "打开文件...", "转到文件...", "在文件中查找", "资源管理器", "搜索", "源代码管理", "复制相对路径", "打开更改"],
    "files.write": ["新建文本文件", "新建文件...", "新建文件夹...", "新建文件…", "新建文件夹…", "保存", "全部保存", "还原文件", "复制行", "删除行", "向上移动行", "向下移动行", "删除"],
    "chat.send": ["新建聊天"],
    "chat.mode": ["选择模型…", "聊天: 选择模型…"],
    "chat.manage": ["置顶", "取消置顶", "归档", "取消归档", "删除…"],
    "terminal": ["新建终端", "终止终端", "清除终端", "在网页端终端里运行命令", "终端"],
    "ide.run": ["启动调试", "以非调试模式运行", "停止调试", "重启调试", "单步跳过", "单步调试", "单步跳出", "切换断点", "删除所有断点", "打开配置", "运行和调试", "调试控制台", "输出", "运行任务...", "运行生成任务...", "运行测试任务..."],
    "ide.commands": ["命令面板...", "显示所有命令", "在电脑上打开文件夹...", "在电脑上新建窗口"],
    "ide.settings": ["首选项: 设置", "首选项: 键盘快捷方式", "键盘快捷方式", "设置", "主题", "工具", "指令", "Skill", "插件", "子代理", "模型提供商", "软件"],
  };
  const PERM_OF_LABEL = new Map();
  for (const [k, labels] of Object.entries(PERM_MENU)) for (const l of labels) PERM_OF_LABEL.set(l, k);
  function permOfItem(it) {
    if (!it || typeof it !== "object" || typeof it.label !== "string") return "";
    if (it.label === "重命名…") return it.key === "F2" ? "files.write" : "chat.manage";
    return PERM_OF_LABEL.get(it.label) || "";
  }
  function permFilter(items) {
    if (!PERMS.list || !Array.isArray(items)) return items;
    const out = [];
    for (const it of items) {
      if (it === "-") { if (out.length && out[out.length - 1] !== "-") out.push(it); continue; }
      const k = permOfItem(it); if (k && !permHas(k)) continue;
      if (it?.label === "模型提供商" && !canManageProviders()) continue;
      if (k === "chat.mode" && !canPickModel()) continue;
      if (it && Array.isArray(it.items)) { const sub = permFilter(it.items); if (!sub.some((x) => x !== "-")) continue; out.push(Object.assign({}, it, { items: sub })); continue; }
      out.push(it);
    }
    while (out.length && out[out.length - 1] === "-") out.pop();
    return out;
  }
  function syncChatOnlyClass() {
    const hasDesktopTab = typeof S !== "undefined" && Array.isArray(S.tabs) && S.tabs.some((x) => x.id === "ide:desktop");
    document.documentElement.classList.toggle("oc-perm-chatonly", !!PERMS.list && !permHas("files.read") && !permHas("terminal") && !permHas("ide.run") && !hasDesktopTab);
  }
  function applyPerms(list) {
    const couldUseTerminal = permHas("terminal");
    const couldPick = canPickModel();
    const couldManage = canManageProviders();
    PERMS.list = Array.isArray(list) ? list.slice() : null;
    if (couldManage && !canManageProviders()) {
      window.OcModelPicker?.close();
      for (const tab of [...S.tabs]) {
        if (tab.ide === "allde.providers" || tab.desk?.viewType === "mainThreadWebview-allde.providers") closeTab(tab.id, true);
      }
    }
    if (couldPick && !canPickModel()) {
      modelListRevision++;
      S.models = [];
      S.modelSel = "";
      window.OcModelPicker?.close();
      updateModelStatus();
    } else if (!couldPick && canPickModel()) void loadModels();
    if (couldUseTerminal !== permHas("terminal")) syncTerminalStream();
    const root = document.documentElement;
    // hark-webacl-ui4：没有文件 / 终端 / 运行权限时中间编辑区是空的，聊天占满整个窗口（打开电脑画面时临时展开中间区）
    syncChatOnlyClass();
    let css = "";
    for (const [k, sels] of Object.entries(PERM_UI)) {
      const k0 = k.split(":")[0];
      const no = k0 === "chat.mode" ? !canPickModel() : !permHas(k0);
      root.classList.toggle("oc-noperm-" + k0.replace(".", "-"), no);
      if (no) css += sels.join(", ") + " { display: none !important; }\n";
    }
    void css; // hark-webacl-ui3：页面 CSP 不允许内联 <style>，规则写在 app.css 里，这里只切 class
    const mb = document.getElementById("menubar");
    if (mb) { const all = MENUS0(); [...mb.children].forEach((b, i) => { b.style.display = all[i] && !permFilter([all[i]]).length ? "none" : ""; }); }
    try {
      const dt = typeof S !== "undefined" && Array.isArray(S.tabs) ? S.tabs.find((x) => x.id === "ide:desktop") : null;
      if (dt && typeof dt.onPermsChanged === "function") dt.onPermsChanged();
      if (!permHas("desktop.view") && dt) closeTab(dt.id, true);
    } catch {}
  }
  function permLayout() {
    if (!PERMS.list) return;
    try {
      if (!permHas("files.read") && !permHas("ide.run")) toggleSidebar(false);
      if (!permHas("terminal") && !permHas("ide.run")) { if (!isPhone()) togglePanel(false); }
      else if (!permHas("terminal")) showPanel("output");
      if (!isPhone()) toggleChat(permHas("chat.view"));
    } catch {}
  }
  const permSkip = (e) => { if (!e || e.status !== 403) throw e; };
  // ---------- api ----------
  async function api(path, opts = {}) {
    const init = { method: opts.method || "GET", credentials: "same-origin", headers: { "X-OC-Web": "1" } };
    if (opts.body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.body); }
    // Cover response bodies too. Do not abort or transparently replay state-changing operations.
    const timeout = path === "me" || path === "login" ? 15000 : init.method === "GET" ? 45000 : 0;
    const controller = timeout ? new AbortController() : null;
    if (controller) init.signal = controller.signal;
    const timer = controller && setTimeout(() => controller.abort(), timeout);
    let res, data = {};
    try {
      res = await fetch("api/" + path, init);
      try { data = await res.json() || {}; } catch (e) { if (res.ok || controller?.signal.aborted) throw e; }
    } catch (e) {
      const msg = controller?.signal.aborted ? "连接超时，请检查网络后重试。" : "连不上电脑或响应不完整，请检查隧道和 Bridge。";
      throw Object.assign(new Error(msg), { network: true });
    } finally { clearTimeout(timer); }
    if (res.status === 401 && path !== "login") { showLogin(); throw Object.assign(new Error("请先登录。"), { status: 401, silent: true }); }
    // hark-webacl: a permission this access account does not have; background reads stay quiet, actions show the message
    if (res.status === 403 && data.perm) throw Object.assign(new Error(data.error || "没有权限。"), { status: 403, perm: data.perm, data, silent: init.method === "GET" });
    if (!res.ok) throw Object.assign(new Error(data.error || ("请求失败 " + res.status)), { status: res.status, data });
    return data;
  }
  function __ocArenaToast(el,msg,forceErr){if(!el)return;const s=String(msg??"").trim();if(!s){clearTimeout(el.__atT);el.classList.remove("show","is-wrap");el.replaceChildren();el.hidden=true;el.classList.add("hidden");return;}const neg=/(?:无|零|没有|未发现|0\s*个?)\s*(?:错误|异常|失败|告警|警告)|\b(?:no|zero|0|without)\s+(?:errors?|failures?|exceptions?|warnings?)\b/gi;const cl=s.replace(neg," ");let k="info";if(forceErr)k="error";else if(!/成功|失败|已完成|错误|超时|出错|无法|未能|已取消|已停止|已结束|已保存|已复制|已删除|已恢复/.test(cl)&&(/^(?:正在|等待|请稍候|稍候|准备)/.test(s)||/加载中|下载中|处理中|登录中|验证中|同步中|扫描中|测试中|重试中|限流中|请稍候/.test(s)||/(?:\.\.\.|…)$/.test(s)))k="spinner";else if(/失败|错误|无法|不能|异常|出错|超时|被拒|无效|损坏|\b(?:failed|failure|error|exception|invalid|denied|timeout)\b/i.test(cl))k="error";else if(/成功|已完成|完成|已保存|已复制|已更新|已应用|已连接|已创建|已删除|已导出|已导入|已同步|已添加|已移除|已启用|已禁用|已开启|已关闭|已恢复|已发送|已清理|\b(?:saved|copied|completed|succeeded|updated|created|deleted|done)\b/i.test(s))k="success";else if(/注意|警告|限流|受限|跳过|未找到|未配置|缺少|先填|\b(?:warning|warn|skipped|deprecated|missing)\b/i.test(cl))k="warning";const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 16 16");const mk=(t,a)=>{const n=document.createElementNS(ns,t);for(const[x,y]of Object.entries(a))n.setAttribute(x,String(y));svg.appendChild(n);};const tk="color-mix(in srgb,var(--vscode-foreground,var(--fg,currentColor)) 18%,transparent)",ac="var(--vscode-progressBar-background,var(--vscode-notificationsInfoIcon-foreground,var(--vscode-textLink-foreground,var(--focus,#0078d4))))",bg="var(--vscode-notifications-background,var(--menu,var(--widget-bg,#ffffff)))";if(k==="spinner"){svg.classList.add("is-spin");mk("circle",{cx:8,cy:8,r:6.5,fill:"none",stroke:tk,"stroke-width":2});mk("circle",{cx:8,cy:8,r:6.5,fill:"none",stroke:ac,"stroke-width":2,"stroke-linecap":"round","stroke-dasharray":"10.2 40.84"});}else{mk("circle",{cx:8,cy:8,r:8,fill:k==="success"?"var(--vscode-testing-iconPassed,var(--ok,#3fb950))":k==="error"?"var(--vscode-notificationsErrorIcon-foreground,var(--vscode-errorForeground,var(--err,#f14c4c)))":k==="warning"?"var(--vscode-notificationsWarningIcon-foreground,var(--vscode-editorWarning-foreground,var(--warn,#cca700)))":ac});if(k==="success")mk("path",{d:"M4.5 8.3L7 10.85L11.65 5.45",fill:"none",stroke:bg,"stroke-width":1.85,"stroke-linecap":"round","stroke-linejoin":"round"});else if(k==="error")mk("path",{d:"M5.35 5.35L10.65 10.65M10.65 5.35L5.35 10.65",fill:"none",stroke:bg,"stroke-width":1.85,"stroke-linecap":"round"});else if(k==="warning"){mk("path",{d:"M8 4.35L8 8.75",fill:"none",stroke:bg,"stroke-width":1.9,"stroke-linecap":"round"});mk("circle",{cx:8,cy:11.55,r:1.08,fill:bg});}else{mk("circle",{cx:8,cy:4.65,r:1.08,fill:bg});mk("path",{d:"M8 7.45L8 11.65",fill:"none",stroke:bg,"stroke-width":1.85,"stroke-linecap":"round"});}}const ic=document.createElement("span");ic.className="oc-at-ic";ic.setAttribute("aria-hidden","true");ic.appendChild(svg);const tx=document.createElement("span");tx.className="oc-at-tx";tx.textContent=s;el.replaceChildren(ic,tx);el.classList.add("oc-at-pill");el.classList.remove("hidden","error","err","tc-out","is-wrap");el.hidden=false;void el.offsetWidth;el.classList.add("show");requestAnimationFrame(()=>{const ov=tx.scrollWidth>tx.clientWidth+1;tx.classList.toggle("is-faded",ov);el.classList.toggle("is-wrap",tx.scrollWidth>Math.max(120,window.innerWidth-76));});const life=k==="error"?6500:k==="warning"?5500:k==="spinner"?8000:3800;const hide=()=>{clearTimeout(el.__atT);el.classList.remove("show");el.__atT=setTimeout(()=>{if(!el.classList.contains("show")){el.replaceChildren();el.hidden=true;el.classList.add("hidden");}},180);};const arm=(ms)=>{clearTimeout(el.__atT);el.__atRem=ms;el.__atAt=Date.now();el.__atT=setTimeout(()=>{if(!el.__atHov)hide();},ms);};if(!el.__atBound){el.__atBound=true;el.addEventListener("mouseenter",()=>{el.__atHov=true;if(el.__atT){el.__atRem=Math.max(1200,(el.__atRem||1200)-(Date.now()-(el.__atAt||Date.now())));clearTimeout(el.__atT);}});el.addEventListener("mouseleave",()=>{el.__atHov=false;if(el.classList.contains("show"))arm(1200);});el.addEventListener("click",hide);}if(!el.__atHov)arm(life);}
  function toast(msg, isErr) {
    const t = $("toast"); t.className = "oc-wr-toast"; __ocArenaToast(t, msg, !!isErr);
    if (msg) outputLocal((isErr ? "错误：" : "") + msg);
  }
  const fail = (e) => { if (!e || !e.silent) toast((e && e.message) || String(e), true); };
  let sbTimer;
  function status(msg) { const s = $("sb-msg"); s.textContent = msg || ""; clearTimeout(sbTimer); if (msg) sbTimer = setTimeout(() => { s.textContent = ""; }, 4000); }
  // 对话列表的时间：和电脑上聊天视图一样用相对时间（「3 小时前」）
  function actualSessionTime(ms) {
    if (!ms || !Number.isFinite(ms) || ms <= 0) return "";
    const d = new Date(ms), now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return (d.getFullYear() === now.getFullYear() ? "" : d.getFullYear() + "-") + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function agoText(ms) {
    return actualSessionTime(ms);
  }
  function timeText(ms) {
    if (!ms) return "";
    const d = new Date(ms), now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const hms = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
    if (d.toDateString() === now.toDateString()) return hms;
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return "昨天 " + hms;
    return (d.getFullYear() === now.getFullYear() ? "" : d.getFullYear() + "/") + (d.getMonth() + 1) + "/" + d.getDate() + " " + hms;
  }
  const dur = (ms) => !ms ? "" : ms < 1000 ? ms + "ms" : ms < 60000 ? (ms / 1000).toFixed(1) + "s" : Math.floor(ms / 60000) + "m" + Math.round((ms % 60000) / 1000) + "s";
  const sizeText = (n) => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB";
  const baseName = (p) => String(p).split("/").pop();
  const dirName = (p) => { const i = String(p).lastIndexOf("/"); return i < 0 ? "" : p.slice(0, i); };
  const joinPath = (a, b) => (a ? a + "/" + b : b);
  function fuzzy(q, t) {
    q = q.toLowerCase(); const s = t.toLowerCase(); if (!q) return 1;
    let score = 0, ti = 0, last = -2;
    for (const ch of q) { if (ch === " ") continue; const i = s.indexOf(ch, ti); if (i < 0) return 0; score += i === last + 1 ? 5 : 1; if (i === 0 || " /._-:".includes(s[i - 1])) score += 3; last = i; ti = i + 1; }
    if (s.includes(q)) score += 20 + (s.startsWith(q) ? 10 : 0);
    return score;
  }

  // ---------- markdown (safe: escape first, then a small subset) ----------
  function inline(s) {
    const codes = [];
    s = s.replace(/`([^`\n]+)`/g, (_, c) => { codes.push(c); return "\u0000" + (codes.length - 1) + "\u0000"; });
    s = esc(s);
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + t + "</a>");
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, p, u) => p + '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + "</a>");
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>");
    s = s.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => "<code>" + esc(codes[+i]) + "</code>");
  }
  // 代码块：原生 [data-code] > .interactive-result-code-block > .interactive-result-code-block-toolbar(.monaco-toolbar) + .interactive-result-editor
  const OC_CALLOUT_PRESETS = {
    note: { severity: "note", icon: "info", title: "NOTE" },
    tip: { severity: "tip", icon: "light-bulb", title: "TIP" },
    important: { severity: "important", icon: "comment", title: "IMPORTANT" },
    warning: { severity: "warning", icon: "alert", title: "WARNING" },
    caution: { severity: "caution", icon: "stop", title: "CAUTION" },
    success: { severity: "success", icon: "pass", title: "SUCCESS" },
    summary: { severity: "summary", icon: "checklist", title: "SUMMARY" },
    next: { severity: "next", icon: "arrow-right", title: "NEXT" }
  };
  const OC_WIDGET_LANGS = new Set(["allde-widget", "oc-widget", "widget", "interactive", "html-widget"]);
  let ocWrWidgetSeq = 0;
  function parseCalloutHeader(line) {
    const m = String(line || "").match(/^\s*\[!([^\]\r\n]{1,80})\](?:[ \t]+([^\r\n]{1,80}))?[ \t]*$/);
    if (!m) return null;
    const rawTag = m[1].trim(), trailing = (m[2] || "").trim();
    if (!rawTag) return null;
    const parts = rawTag.split("|").map((s) => s.trim()).filter(Boolean);
    let presetKey = "", customColor = "", title = "";
    for (const part of parts) {
      if (!customColor && /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(part)) { customColor = part; continue; }
      const lower = part.toLowerCase();
      if (!presetKey && Object.prototype.hasOwnProperty.call(OC_CALLOUT_PRESETS, lower)) { presetKey = lower; continue; }
      if (!presetKey) {
        const sp = part.match(/^([a-zA-Z]+)[ \t]+(.+)$/);
        if (sp && Object.prototype.hasOwnProperty.call(OC_CALLOUT_PRESETS, sp[1].toLowerCase())) {
          presetKey = sp[1].toLowerCase(); if (!title) title = sp[2].trim(); continue;
        }
      }
      if (!title) title = part;
    }
    if (!title && trailing) title = trailing;
    const preset = presetKey ? OC_CALLOUT_PRESETS[presetKey] : null;
    return { severity: preset ? preset.severity : "custom", icon: preset ? preset.icon : "sparkle", title: title || (preset ? preset.title : rawTag), color: customColor };
  }
  function buildWidgetSrcdoc(rawCode, wid) {
    const code = String(rawCode || "").trim();
    const baseCss = '<style data-oc-widget-base>:root{color-scheme:dark light;}*,*::before,*::after{box-sizing:border-box;}html{margin:0;padding:0;height:auto;background:transparent;overflow-x:auto;overflow-y:hidden;}body{margin:0;padding:12px 14px;min-height:0;background:transparent;color:#e5e7eb;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:13px;line-height:1.5;overflow-x:auto;overflow-y:hidden;}button,input,select,textarea{font:inherit;color:inherit;}</style>';
    const bridge = '<script data-oc-widget-bridge>(function(){var wid=' + JSON.stringify(wid) + ';function post(m){try{if(m&&typeof m==="object")m.widgetId=wid;window.parent&&window.parent!==window&&window.parent.postMessage(m,"*");}catch(_){}}var lastH=0,raf=0;function measure(){raf=0;try{var b=document.body;if(!b)return;var h=Math.ceil(Math.max(b.scrollHeight,b.offsetHeight));if(h>0&&Math.abs(h-lastH)>=2){lastH=h;post({type:"oc-widget-resize",height:h});}}catch(_){}}function sched(){if(!raf)raf=requestAnimationFrame(measure);}window.alldeWidget={resize:function(h){var n=Math.ceil(Number(h)||0);if(n>=40){lastH=n;post({type:"oc-widget-resize",height:n});}else sched();},copy:function(t){post({type:"oc-widget-copy",text:String(t??"")});}};if(typeof ResizeObserver==="function"){var ro=new ResizeObserver(sched);window.addEventListener("DOMContentLoaded",function(){if(document.body)ro.observe(document.body);sched();});}if(typeof MutationObserver==="function"){window.addEventListener("DOMContentLoaded",function(){if(document.body)new MutationObserver(sched).observe(document.body,{childList:true,subtree:true,attributes:true});});}window.addEventListener("load",function(){sched();setTimeout(sched,120);setTimeout(sched,450);});setTimeout(sched,60);})();<\/script>';
    const head = baseCss + bridge;
    if (/<head\b[^>]*>/i.test(code)) return code.replace(/<head\b[^>]*>/i, (m) => m + "\n" + head + "\n");
    if (/<html\b[^>]*>/i.test(code)) return code.replace(/<html\b[^>]*>/i, (m) => m + "\n<head><meta charset=\"utf-8\">" + head + "</head>\n");
    return '<!doctype html><html><head><meta charset="utf-8">' + head + '</head><body>\n' + code + '\n</body></html>';
  }
  function widgetBlockHtml(code, infoStr) {
    const info = String(infoStr || "");
    let height = 260, maxHeight = 1200;
    const hm = info.match(/(?:^|\s)height\s*=\s*"?(\d{2,4})"?/i);
    if (hm) { const n = Number(hm[1]); if (n >= 64 && n <= 1200) height = n; }
    const mhm = info.match(/max-height\s*=\s*"?(\d{2,4})"?/i);
    if (mhm) { const n = Number(mhm[1]); if (n >= 120 && n <= 2400) maxHeight = n; }
    const wid = "ocw_" + (++ocWrWidgetSeq) + "_" + Math.random().toString(36).slice(2, 7);
    const srcdoc = buildWidgetSrcdoc(code, wid);
    return '<div class="oc-inline-widget" data-oc-wid="' + esc(wid) + '" data-oc-max-h="' + maxHeight + '">' +
      '<div class="oc-inline-widget-stage" style="height:' + height + 'px"><iframe sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" srcdoc="' + esc(srcdoc) + '"></iframe></div></div>';
  }
  function codeBlockHtml(text, lang) {
    return '<div data-code="" class="oc-wr-code-wrap"><div class="interactive-result-code-block' + (lang ? " lang-" + esc(lang) : "") + '">' +
      '<div class="interactive-result-code-block-toolbar"><div class="monaco-toolbar"><div class="monaco-action-bar"><ul class="actions-container" role="toolbar">' +
      '<li class="action-item menu-entry chat-copy-action"><a class="action-label codicon codicon-copy oc-wr-copy-code" role="button" tabindex="0" title="复制"></a></li>' +
      "</ul></div></div></div>" +
      '<div class="interactive-result-editor"><pre class="oc-wr-code-editor"><code>' + highlightBlock(text, lang) + "</code></pre></div></div></div>";
  }
  function codeBlock(text, lang) { const d = el("div"); d.innerHTML = codeBlockHtml(text, lang); return d.firstChild; }
  function markdown(src) {
    const lines = String(src).replace(/\r\n/g, "\n").split("\n");
    let out = "", i = 0;
    const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
    const cells = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
    while (i < lines.length) {
      const line = lines[i];
      const fence = /^\s*(```+|~~~+)\s*([^\n]*)/.exec(line);
      if (fence) {
        const buf = []; i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence[1])) buf.push(lines[i++]);
        i++;
        const infoStr = (fence[2] || "").trim();
        const lang = (infoStr.match(/^([\w+#.-]+)/) || [])[1] || "";
        out += OC_WIDGET_LANGS.has(lang.toLowerCase()) ? widgetBlockHtml(buf.join("\n"), infoStr) : codeBlockHtml(buf.join("\n"), lang);
        continue;
      }
      if (/^\s*$/.test(line)) { i++; continue; }
      const h = /^(#{1,6})\s+(.*)$/.exec(line);
      if (h) { const n = Math.min(h[1].length, 4); out += "<h" + n + ">" + inline(h[2]) + "</h" + n + ">"; i++; continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out += "<hr>"; i++; continue; }
      if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const head = cells(line); i += 2;
        let t = "<table><thead><tr>" + head.map((c) => "<th>" + inline(c) + "</th>").join("") + "</tr></thead><tbody>";
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) { t += "<tr>" + cells(lines[i]).map((c) => "<td>" + inline(c) + "</td>").join("") + "</tr>"; i++; }
        out += t + "</tbody></table>"; continue;
      }
      if (/^\s*>/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ""));
        const callout = buf.length ? parseCalloutHeader(buf[0]) : null;
        if (callout) {
          const body = buf.slice(1).join("\n");
          const styleAttr = callout.color ? ' style="--oc-callout-accent:' + esc(callout.color) + '"' : "";
          out += '<blockquote data-severity="' + esc(callout.severity) + '"' + styleAttr + '><p><span data-oc-callout-title="1"><span class="codicon codicon-' + esc(callout.icon) + '"></span>' + esc(callout.title) + '</span></p>' + (body.trim() ? markdown(body) : "") + '</blockquote>';
          continue;
        }
        out += "<blockquote>" + markdown(buf.join("\n")) + "</blockquote>"; continue;
      }
      const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
      if (li) {
        const ordered = /\d/.test(li[2]);
        let t = ordered ? "<ol>" : "<ul>";
        while (i < lines.length) {
          const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
          if (m) { t += "<li>" + inline(m[3].replace(/^\[([ xX])\]\s+/, (_, c) => (c.trim() ? "☑ " : "☐ "))); i++; }
          else if (/^\s{2,}\S/.test(lines[i])) { t += "<br>" + inline(lines[i].trim()); i++; }
          else break;
          if (i < lines.length && !/^(\s*)([-*+]|\d+[.)])\s+/.test(lines[i]) && !/^\s{2,}\S/.test(lines[i])) { t += "</li>"; break; }
          t += "</li>";
        }
        out += t + (ordered ? "</ol>" : "</ul>"); continue;
      }
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^\s*(```|~~~|#{1,6}\s|>|([-*+]|\d+[.)])\s)/.test(lines[i])) buf.push(lines[i++]);
      if (!buf.length) buf.push(lines[i++]);
      out += "<p>" + buf.map(inline).join("<br>") + "</p>";
    }
    return out;
  }
  // ---------- tiny highlighter (chat code blocks) ----------
  const KW = new Set(("abstract as async await break case catch class const continue def default del delete do elif else enum except export extends false final finally fn for from func function go if impl import in instanceof interface is lambda let loop match mod module mut namespace new nil none null of package pass private protected pub public raise return self static struct super switch this throw throws trait true try type typeof undefined use var void where while with yield True False None and or not echo fi then esac local readonly").split(" "));
  const LANG = { js: "c", mjs: "c", cjs: "c", ts: "c", tsx: "c", jsx: "c", json: "c", jsonc: "c", java: "c", c: "c", h: "c", cpp: "c", cc: "c", hpp: "c", cs: "c", go: "c", rs: "c", kt: "c", swift: "c", css: "c", scss: "c", less: "c", php: "c", dart: "c", py: "h", sh: "h", bash: "h", zsh: "h", ps1: "h", yml: "h", yaml: "h", toml: "h", rb: "h", r: "h", conf: "h", ini: "h", cfg: "h", env: "h", dockerfile: "h", makefile: "h", md: "md", markdown: "md", html: "x", htm: "x", xml: "x", svg: "x", vue: "x", sql: "q", lua: "q", bat: "b", cmd: "b", javascript: "c", typescript: "c", python: "h", shell: "h", powershell: "h", rust: "c", golang: "c" };
  function highlightLine(line, fam) {
    if (!fam) return esc(line);
    if (fam === "md") { const m = /^(#{1,6}\s.*)$/.exec(line); return m ? '<span class="tk-h">' + esc(line) + "</span>" : esc(line); }
    if (fam === "x") return esc(line).replace(/(&lt;\/?)([\w:-]+)/g, '$1<span class="tk-k">$2</span>').replace(/([\w:-]+)(=)(&quot;[^&]*?&quot;)/g, '<span class="tk-p">$1</span>$2<span class="tk-s">$3</span>').replace(/(&lt;!--.*?--&gt;)/g, '<span class="tk-c">$1</span>');
    const comment = fam === "c" ? "\\/\\/.*$|\\/\\*.*?(?:\\*\\/|$)" : fam === "h" ? "#.*$" : fam === "q" ? "--.*$" : "(?:^\\s*(?:rem|::)\\b.*$)";
    const re = new RegExp("(" + comment + ")|(\"(?:[^\"\\\\]|\\\\.)*\"?|'(?:[^'\\\\]|\\\\.)*'?|`(?:[^`\\\\]|\\\\.)*`?)|(\\b\\d[\\d_.xXa-fA-F]*\\b)|([A-Za-z_$][\\w$]*)(\\s*\\()?", "gi");
    let out = "", last = 0, m;
    while ((m = re.exec(line))) {
      if (m.index === re.lastIndex) { re.lastIndex++; continue; }
      out += esc(line.slice(last, m.index)); last = re.lastIndex;
      if (m[1]) out += '<span class="tk-c">' + esc(m[1]) + "</span>";
      else if (m[2]) out += '<span class="tk-s">' + esc(m[2]) + "</span>";
      else if (m[3]) out += '<span class="tk-n">' + esc(m[3]) + "</span>";
      else if (m[4]) {
        const w = m[4];
        const cls = KW.has(w) || KW.has(w.toLowerCase()) && fam !== "c" ? "tk-k" : m[5] ? "tk-f" : /^[A-Z][a-z]/.test(w) ? "tk-t" : "";
        out += (cls ? '<span class="' + cls + '">' + esc(w) + "</span>" : esc(w)) + (m[5] ? esc(m[5]) : "");
      }
    }
    return out + esc(line.slice(last));
  }
  function famOf(name) {
    const n = String(name || "").toLowerCase();
    if (n === "dockerfile" || n === "makefile") return LANG[n];
    const ext = n.includes(".") ? n.split(".").pop() : n;
    return LANG[ext];
  }
  function highlightBlock(text, lang) { const fam = famOf(lang); return text.split("\n").map((l) => highlightLine(l, fam)).join("\n"); }
  const LANG_NAME = { js: "JavaScript", mjs: "JavaScript", cjs: "JavaScript", jsx: "JavaScript React", ts: "TypeScript", tsx: "TypeScript React", json: "JSON", jsonc: "JSON with Comments", md: "Markdown", py: "Python", sh: "Shell Script", bash: "Shell Script", ps1: "PowerShell", bat: "Batch", cmd: "Batch", html: "HTML", htm: "HTML", css: "CSS", scss: "SCSS", less: "Less", xml: "XML", svg: "XML", yml: "YAML", yaml: "YAML", toml: "TOML", ini: "Ini", go: "Go", rs: "Rust", java: "Java", c: "C", h: "C", cpp: "C++", cc: "C++", hpp: "C++", cs: "C#", php: "PHP", rb: "Ruby", lua: "Lua", sql: "SQL", vue: "Vue", txt: "纯文本", log: "Log" };
  const langName = (p) => { const n = baseName(p).toLowerCase(); const e = n.includes(".") ? n.split(".").pop() : ""; return LANG_NAME[e] || (n === "dockerfile" ? "Dockerfile" : n === "makefile" ? "Makefile" : "纯文本"); };

  // ---------- theme: colors + file icons from the PC's AllDe settings ----------
  // 颜色：服务端按应用自己的颜色注册表（workbench.desktop.main.js 里的 registerColor 默认值）+ 电脑上当前主题算好的 --vscode-* 变量，
  // 和桌面版一样写在 .monaco-workbench 上；登录页只用其中几项。
  const IT = { theme: null, fontsLoaded: new Set() };
  const THEME_CLASS = { dark: "vs-dark", light: "vs", "hc-dark": "hc-black", "hc-light": "hc-light" };
  // 动效开关和应用一致：workbench.reduceMotion = on/off/auto（auto 跟随系统 prefers-reduced-motion）→ .monaco-enable-motion / .monaco-reduce-motion；
  // workbench.experimental.modernUI 打开时，应用给快速输入 / 右键菜单加打开 250ms、关闭 150ms 的缩放淡入（.modern-ui.monaco-enable-motion），这里用 .oc-wr-modern-motion 复刻。
  const MOTION = { modern: false, reduce: "auto" };
  function motionOn() { return MOTION.reduce === "off" || (MOTION.reduce !== "on" && !matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function modernMotion() { return MOTION.modern && motionOn(); }
  function applyMotion() { const m = document.getElementById("main"); if (!m) return; const on = motionOn(); m.classList.toggle("monaco-enable-motion", on); m.classList.toggle("monaco-reduce-motion", !on); m.classList.toggle("oc-wr-modern-motion", MOTION.modern); m.style.setProperty("--vscode-context-view-close-animation-duration", "150ms"); }
  function applyTheme(t) {
    const root = document.documentElement, main = document.getElementById("main");
    if (!t) return;
    const kind = t.kind || "dark";
    root.dataset.kind = kind === "light" || kind === "hc-light" ? "light" : "dark";
    for (const c of Object.values(THEME_CLASS)) { main.classList.remove(c); document.body.classList.remove(c); }
    main.classList.add(THEME_CLASS[kind] || "vs-dark"); document.body.classList.add(THEME_CLASS[kind] || "vs-dark");
    const vars = t.vars || {};
    for (const [k, v] of Object.entries(vars)) if (/^--vscode-[\w-]+$/.test(k) && typeof v === "string") { main.style.setProperty(k, v); root.style.setProperty(k, v); }
    const f = t.fonts || {};
    MOTION.modern = f.modernUI === true; MOTION.reduce = typeof f.reduceMotion === "string" ? f.reduceMotion : "auto"; applyMotion();
    const mono = typeof f.editorFamily === "string" && f.editorFamily ? f.editorFamily : "";
    if (mono) { main.style.setProperty("--monaco-monospace-font", mono + ', "Cascadia Code", Consolas, "Courier New", monospace'); main.style.setProperty("--vscode-editor-font-family", mono); }
    if (f.editorSize) main.style.setProperty("--vscode-editor-font-size", Number(f.editorSize) + "px");
    if (f.chatSize) main.style.setProperty("--vscode-chat-font-size-body-m", Number(f.chatSize) + "px");
    main.classList.toggle("nostatusbar", f.statusBar === false);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", vars["--vscode-titleBar-activeBackground"] || vars["--vscode-editor-background"] || (root.dataset.kind === "light" ? "#f8f8f8" : "#191a1b"));
  }
  // 应用自带的 CSS（要登录才给）：workbench.desktop.main.css + codicon 字符表/AllDe 注入样式。插在 app.css 前面，app.css 只补运行时样式。
  let vendorCss = null;
  function loadVendorCss() {
    if (vendorCss) return vendorCss;
    const anchor = document.querySelector('link[href="app.css"]');
    const add = (href) => new Promise((resolve) => {
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href;
      l.onload = () => resolve(true); l.onerror = () => resolve(false);
      document.head.insertBefore(l, anchor);
    });
    vendorCss = Promise.all([add("vendor/wb/vs/workbench/workbench.desktop.main.css"), add("vendor/oc-runtime.css")]).then((r) => { if (!r.every(Boolean)) outputLocal("应用自带样式没有加载成功（电脑上的 AllDe 安装目录里找不到 workbench.desktop.main.css？），先用简化外观。"); document.getElementById("main").classList.toggle("oc-wr-novendor", !r[0]); return r; });
    return vendorCss;
  }
  function applyIconTheme(icons) {
    IT.theme = icons || null;
    if (!icons) return;
    for (const f of icons.fonts || []) {
      if (IT.fontsLoaded.has(f.id) || !window.FontFace) continue;
      IT.fontsLoaded.add(f.id);
      try {
        const ff = new FontFace("ocwb-icons-" + f.id, f.src.map((s) => "url(" + JSON.stringify(s.url) + ")" + (s.format ? " format(" + JSON.stringify(s.format) + ")" : "")).join(", "), { weight: f.weight || "normal", style: f.style || "normal" });
        ff.load().then((x) => { document.fonts.add(x); }).catch(() => {});
      } catch {}
    }
  }
  function iconDefFor(name, isDir, open, isRoot) {
    const t = IT.theme; if (!t) return null;
    const light = document.documentElement.dataset.kind === "light" && t.light ? t.light : null;
    const pick = (field, key) => {
      if (key === undefined) return (light && light[field]) || t[field];
      return (light && light[field] && light[field][key]) || (t[field] && t[field][key]);
    };
    const lower = name.toLowerCase();
    let id;
    if (isDir) {
      if (isRoot) id = pick(open ? "rootFolderExpanded" : "rootFolder");
      if (!id) id = open ? pick("folderNamesExpanded", lower) || pick("folderExpanded") : pick("folderNames", lower) || pick("folder");
      if (!id && open) id = pick("folder");
    } else {
      id = pick("fileNames", lower);
      if (!id) { const parts = lower.split("."); for (let i = 1; i < parts.length && !id; i++) id = pick("fileExtensions", parts.slice(i).join(".")); }
      if (!id) { const ext = lower.includes(".") ? lower.split(".").pop() : ""; const lang = (t.langByName || {})[lower] || (t.langByExt || {})[ext]; if (lang) id = pick("languageIds", lang); }
      if (!id) id = pick("file");
    }
    return id ? t.defs[id] || null : null;
  }
  function fileIcon(name, isDir, open, isRoot) {
    const s = el("span", "oc-wr-fi");
    const d = iconDefFor(name, isDir, open, isRoot);
    if (d && d.url) { const img = el("img"); img.alt = ""; img.src = d.url; img.decoding = "async"; img.loading = "lazy"; s.appendChild(img); return s; }
    if (d && d.ch) {
      const ch = /^\\[0-9a-f]+$/i.test(d.ch) ? String.fromCodePoint(parseInt(d.ch.slice(1), 16)) : d.ch;
      const font = (IT.theme.fonts || []).find((f) => f.id === (d.font || (IT.theme.fonts[0] && IT.theme.fonts[0].id)));
      s.textContent = ch;
      if (font) s.style.fontFamily = '"ocwb-icons-' + font.id + '"';
      s.style.fontSize = d.size || (font && font.size) || "150%";
      if (d.color) s.style.color = d.color;
      return s;
    }
    s.classList.add(isDir ? "def-folder" : "def-file");
    if (!isDir) s.innerHTML = ICO.file;
    return s;
  }
  async function loadTheme() {
    try { const t = await api("theme"); const v = Object.assign({}, t.color || {}, { vars: t.vars || null, fonts: t.fonts || null }); delete v.colors; applyTheme(v); applyIconTheme(t.icons); store.set("theme", v); }
    catch (e) { if (!e.silent) outputLocal("读取主题失败：" + e.message); }
  }
  applyTheme(store.get("theme", null));

  // ---------- state & layout ----------
  const S = {
    view: store.get("view", "explorer"), mobile: "explorer", roots: [], root: Number(store.get("root", 0)) || 0, temporary: false, platform: "",
    ex: { open: new Set(store.get("exOpen", [])), children: new Map(), sel: null, selDir: false, editing: null },
    tabs: [], active: null, wrap: !!store.get("wrap", false),
    git: null, gitMap: new Map(),
    // chat
    chats: [], chatKey: store.get("chatKey", null), chat: null, poll: null, sending: false, approvals: null, pendingKeys: new Set(), expanded: new Set(), models: [],
    chatCollapsed: store.get("chatCollapsed", {}), chatShowAll: {}, chatGroups: null, chatSource: "", deskClosed: new Set(), local: false
  };
  const mq = matchMedia("(max-width: 760px)");
  const isPhone = () => mq.matches;
  function setMobile(pane) {
    const changed = S.mobile !== pane;
    S.mobile = pane;
    const main = $("main");
    // M3：切换底部标签时新出现的部件淡入（应用自带的 fadeIn 关键帧，只动 opacity，不触发重排）
    if (changed && motionOn()) { main.classList.remove("oc-wr-m-switch"); void main.offsetWidth; main.classList.add("oc-wr-m-switch"); clearTimeout(S.mSwitchT); S.mSwitchT = setTimeout(() => main.classList.remove("oc-wr-m-switch"), 260); }
    for (const p of ["explorer", "search", "git", "editor", "terminal", "chat"]) main.classList.toggle("m-" + p, p === pane);
    for (const b of document.querySelectorAll("#mobilebar .action-item")) b.classList.toggle("checked", b.dataset.m === pane);
    if (["explorer", "search", "git"].includes(pane)) showView(pane, true);
    if (pane === "terminal") { showPanel("terminal"); ensureTerminal(); }
    if (pane === "chat") onChatShown();
    if (pane === "editor") { const t = activeTab(); if (t && t.input) setTimeout(() => t.input.focus({ preventScroll: true }), 30); }
    requestAnimationFrame(() => TERM.fitAll());
  }
  const VIEW_TITLE = { explorer: "资源管理器", search: "搜索", git: "源代码管理", run: "运行和调试" };
  function showView(view, fromMobile) {
    S.view = view; store.set("view", view);
    // webui-dock-20261124：视图可能已被拖到别处（面板 / 右侧栏 / 外沿格子 / 浮窗 / 页面），只在它所在的地方切换
    if (DOCK.shown) dockActivate(view, dockMovedAway(view)); else { for (const v of ["explorer", "search", "git", "run"]) $("view-" + v).classList.toggle("hidden", v !== view); $("sidebar-title-text").textContent = VIEW_TITLE[view] || ""; }
    if (view === "git") refreshGit();
    if (view === "run") { renderRunView(); pollDebug(true); if (!TASKS.loaded) { TASKS.loaded = true; loadTasks(); } }
    if (view === "search") setTimeout(() => { $("search-q").focus(); $("search-q").select(); }, 30);
    if (isPhone() && !fromMobile) setMobile(view);
  }
  function syncLayoutToggles() {
    const wb = $("workbench"), main = $("main");
    const side = !wb.classList.contains("no-sidebar"), chat = !wb.classList.contains("no-chat"), panel = !$("center").classList.contains("no-panel");
    main.classList.toggle("nosidebar", !side); main.classList.toggle("noauxiliarybar", !chat); main.classList.toggle("nopanel", !panel);
    syncSnapSashes();
  }
  function toggleSidebar(force) {
    const wb = $("workbench"), hide = force === undefined ? !wb.classList.contains("no-sidebar") : !force;
    if (!hide && DOCK.shown && !DOCK.shown.parts.sidebar.length) return;
    wb.classList.toggle("no-sidebar", hide); store.set("sidebar", !hide); if (!DOCK.shown || dockSlot(S.view).key === "sidebar") showView(S.view, true); syncLayoutToggles();
  }
  function activityClick(view) {
    if (DOCK.shown) return dockClick(view);
    const wb = $("workbench");
    if (S.view === view && !wb.classList.contains("no-sidebar")) toggleSidebar(false);
    else { wb.classList.remove("no-sidebar"); store.set("sidebar", true); showView(view); syncLayoutToggles(); }
  }
  function toggleChat(force) {
    if (isPhone()) { setMobile(S.mobile === "chat" ? "editor" : "chat"); return; }
    if (DOCK.shown && force !== false && dockSlot("chat").key !== "aux") { dockActivate("chat", true); onChatShown(); return; }
    const wb = $("workbench"), hide = force === undefined ? !wb.classList.contains("no-chat") : !force;
    if (!hide && DOCK.shown && !DOCK.shown.parts.aux.length) return;
    wb.classList.toggle("no-chat", hide); store.set("chatOpen", !hide); syncLayoutToggles();
    if (!hide) onChatShown();
  }
  function togglePanel(force) {
    if (isPhone()) { setMobile(S.mobile === "terminal" ? "editor" : "terminal"); return; }
    const c = $("center"), hide = force === undefined ? !c.classList.contains("no-panel") : !force;
    if (!hide && DOCK.shown && !DOCK.shown.parts.panel.length) return;
    c.classList.toggle("no-panel", hide); store.set("panelOpen", !hide); syncLayoutToggles();
    if (!hide && PANEL.which === "terminal") ensureTerminal();
    requestAnimationFrame(() => TERM.fitAll());
  }
  // ---------- sash（webui-parity M3：对齐 VS Code 的 Sash —— 悬停 300ms 后高亮（workbench.sash.hoverDelay 默认值），拖动时 .active，
  // 到最小/最大值时加 .minimum/.maximum（光标变单向箭头），双击恢复默认大小；尺寸存 localStorage；触屏上命中区 20px、高亮仍 4px） ----------
  const SASH_HOVER_DELAY = 300;
  const DEFAULT_SIZES = { sidebar: 300, chat: 400, panel: 240 };
  const MIN = { sidebar: 170, chat: 260, panel: 77, editorW: 220, editorH: 70 };
  function sash(id, o) {
    const s = $(id);
    let hoverT = 0, dragging = false;
    const clearHover = () => { clearTimeout(hoverT); hoverT = 0; if (!dragging) s.classList.remove("hover"); };
    s.addEventListener("pointerenter", (e) => { if (e.pointerType !== "mouse") return; clearTimeout(hoverT); hoverT = setTimeout(() => s.classList.add("hover"), SASH_HOVER_DELAY); });
    s.addEventListener("pointerleave", clearHover);
    s.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); s.setPointerCapture(e.pointerId); dragging = true;
      s.classList.add("active"); document.body.classList.add("oc-wr-sashing"); document.body.style.cursor = getComputedStyle(s).cursor;
      const start = o.start ? o.start(e) : null;
      let raf = 0, last = e;
      const apply = () => { raf = 0; const lim = o.move(last, start); s.classList.toggle("minimum", lim === "min"); s.classList.toggle("maximum", lim === "max"); document.body.style.cursor = getComputedStyle(s).cursor; };
      const move = (ev) => { last = ev; if (!raf) raf = requestAnimationFrame(apply); };
      const up = () => {
        dragging = false; if (raf) { cancelAnimationFrame(raf); apply(); }
        s.classList.remove("active", "minimum", "maximum"); if (!s.matches(":hover")) s.classList.remove("hover");
        document.body.classList.remove("oc-wr-sashing"); document.body.style.cursor = "";
        s.removeEventListener("pointermove", move); s.removeEventListener("pointerup", up); s.removeEventListener("pointercancel", up);
        o.end && o.end(start); syncSnapSashes();
      };
      s.addEventListener("pointermove", move); s.addEventListener("pointerup", up); s.addEventListener("pointercancel", up);
    });
    s.addEventListener("dblclick", (e) => { e.preventDefault(); o.reset && o.reset(); });
  }
  function setVar(name, px) { const m = document.getElementById("main"); if (px == null) m.style.removeProperty(name); else m.style.setProperty(name, Math.round(px) + "px"); }
  const clampSize = (v, lo, hi) => { hi = Math.max(lo, hi); return v <= lo ? [lo, "min"] : v >= hi ? [hi, "max"] : [v, ""]; };
  function partWidth(id) { const e = $(id); return e && e.offsetParent ? e.getBoundingClientRect().width : 0; }
  // webui-snap-20261124：可吸附隐藏的三个区域（侧栏 / 右侧栏 Chat / 底部面板）
  const SNAP = {
    sidebar: { sash: "sash-left", el: "sidebar", part: "sidebar", hide: ["workbench", "no-sidebar"], store: "sidebar", size: "sidebar", v: "--sidebar-w", axis: "x", outer: "min" },
    chat: { sash: "sash-right", el: "chatbar", part: "aux", hide: ["workbench", "no-chat"], store: "chatOpen", size: "chat", v: "--chat-w", axis: "x", outer: "max" },
    panel: { sash: "sash-panel", el: "panel", part: "panel", hide: ["center", "no-panel"], store: "panelOpen", size: "panel", v: "--panel-h", axis: "y", outer: "max" }
  };
  const snapHidden = (k) => $(SNAP[k].hide[0]).classList.contains(SNAP[k].hide[1]);
  // 拖动状态 → sash 类名：区域在最小值（含隐藏）时只能往外拖。侧栏在左边 = .minimum（e-resize），Chat 在右边 / 面板在下边 = .maximum（w-/n-resize）
  const snapLim = (k, lim) => !lim ? "" : SNAP[k].outer === "min" ? lim : lim === "min" ? "max" : "min";
  function snapSetHidden(k, hide, st) {
    if (st.hidden === hide) return; st.hidden = hide;
    const d = SNAP[k]; $(d.hide[0]).classList.toggle(d.hide[1], hide); store.set(d.store, !hide);
    if (hide) { if (st.size0 == null) setVar(d.v, null); else setVar(d.v, st.size0); }
    syncLayoutToggles();
    if (k === "panel" || !hide) requestAnimationFrame(() => TERM.fitAll());
  }
  // 拖出来以后补上 Ctrl+B / 打开 Chat / 打开面板时会做的事
  function snapShown(k) {
    let docked = null; try { docked = DOCK.shown; } catch {}
    if (k === "sidebar") { if (!docked || dockSlot(S.view).key === "sidebar") showView(S.view, true); }
    else if (k === "chat") { if (!docked || dockSlot("chat").key === "aux") onChatShown(); }
    else { if (PANEL.which === "terminal") ensureTerminal(); requestAnimationFrame(() => TERM.fitAll()); }
  }
  // 隐藏区域那条边缘 sash 外侧紧挨着的外沿格子
  function snapEdgeCell(k) {
    const n = k === "sidebar" ? $("sidebar").previousElementSibling : k === "chat" ? $("chatbar").nextElementSibling : $("workbench").nextElementSibling;
    const side = k === "sidebar" ? "left" : k === "chat" ? "right" : "bottom";
    return n && n.matches(".oc-ae9-edge.oc-ae9-" + side + "[data-oc-ae14-cell]") ? n : null;
  }
  // 隐藏的区域：sash 留在边缘（.oc-wr-snapped + .minimum/.maximum）；没有任何窗口的区域（全拖走了）没有 sash
  function syncSnapSashes() {
    let docked = null; try { docked = DOCK.shown; } catch {}
    for (const k of Object.keys(SNAP)) {
      const d = SNAP[k], s = $(d.sash); if (!s || s.classList.contains("active")) continue;
      const hidden = snapHidden(k), empty = !!(docked && docked.parts && !(docked.parts[d.part] || []).length);
      s.classList.toggle("oc-wr-sash-off", hidden && empty);
      s.classList.toggle("oc-wr-snapped", hidden && !empty);
      s.classList.toggle("minimum", hidden && !empty && d.outer === "min");
      s.classList.toggle("maximum", hidden && !empty && d.outer === "max");
    }
  }
  function initLayout() {
    const sizes = store.get("sizes", {});
    const applyAll = () => { setVar("--sidebar-w", sizes.sidebar || null); setVar("--chat-w", sizes.chat || null); setVar("--panel-h", sizes.panel || null); };
    applyAll();
    if (store.get("sidebar", true) === false) $("workbench").classList.add("no-sidebar");
    if (store.get("chatOpen", true) === false) $("workbench").classList.add("no-chat");
    // webui-live-fix：面板默认打开（电脑上默认就显示 问题/输出/调试控制台/终端/端口 面板）
    if (store.get("panelOpen", true) === false) $("center").classList.add("no-panel");
    syncLayoutToggles();
    const save = () => store.set("sizes", sizes);
    const reset = (k, v) => { delete sizes[k]; setVar(v, null); save(); if (k === "panel") requestAnimationFrame(() => TERM.fitAll()); };
    // 编辑器至少留 220px 宽 / 70px 高（VS Code 编辑器部件的最小尺寸）
    // webui-snap-20261124：和电脑上 AllDe（VS Code SplitView snap + AllDe-p13 edgeSnapping）一样 ——
    // 往里拖到最小尺寸后停住，过了最小尺寸的一半（floor(min/2)）就吸附隐藏（和 Ctrl+B / Ctrl+J 隐藏是同一个状态），同一次拖动拖回来又出现；
    // 隐藏后记住开始拖时的尺寸（再打开回到这个尺寸）。隐藏的区域的 sash 留在窗口边缘（.minimum / .maximum），
    // 从边缘往外拖过一半最小尺寸，区域以最小尺寸出现并跟手；不到一半松手仍隐藏。边上紧挨着外沿格子时，往外拖这条 sash 改格子大小。
    // 外沿格子本身不吸附（snap:false，停在 120/80 最小值），见 tasks/webui-snap-20261124/SPEC.md。
    const snapDrag = (k) => ({
      start: () => {
        const d = SNAP[k], hidden = snapHidden(k), sr = $(d.sash).getBoundingClientRect();
        const mid = d.axis === "y" ? sr.top + sr.height / 2 : sr.left + sr.width / 2;
        const pr = hidden ? null : $(d.el).getBoundingClientRect(), cr = $("center").getBoundingClientRect();
        const origin = k === "sidebar" ? (pr ? pr.left : mid) : k === "chat" ? (pr ? pr.right : mid) : cr.bottom;
        const cell = hidden ? snapEdgeCell(k) : null;
        return { hidden0: hidden, hidden, origin, cr, size0: sizes[d.size], cell, cellSize0: cell ? (d.axis === "y" ? cell.getBoundingClientRect().height : cell.getBoundingClientRect().width) : 0, cellMoved: false };
      },
      move: (e, st) => {
        const d = SNAP[k], min = MIN[d.size], half = Math.floor(min / 2);
        const v = k === "sidebar" ? e.clientX - st.origin : k === "chat" ? st.origin - e.clientX : st.origin - e.clientY;
        const max = k === "sidebar" ? Math.min(window.innerWidth * 0.7, window.innerWidth - partWidth("chatbar") - MIN.editorW)
          : k === "chat" ? Math.min(window.innerWidth * 0.75, window.innerWidth - partWidth("sidebar") - MIN.editorW) : st.cr.height - MIN.editorH;
        // 隐藏着从边缘往外（窗口外侧）拖：挤紧挨着的外沿格子（VS Code 把位移依次分给 sash 这一侧最近的视图）
        if (st.hidden0 && st.cell && v < 0) {
          const horiz = d.axis === "x", c = st.cell.__ocCell;
          const [n, lim] = clampSize(st.cellSize0 + v, horiz ? 120 : 80, horiz ? window.innerWidth * 0.7 : window.innerHeight * 0.7);
          st.cell.style[horiz ? "width" : "height"] = Math.round(n) + "px"; if (c) c.size = n; st.cellMoved = true; TERM.fitAll();
          if (st.hidden) return snapLim(k, "min");
          snapSetHidden(k, true, st); return lim ? snapLim(k, "min") : "";
        } else if (st.cell && st.cellMoved) { st.cell.style[d.axis === "x" ? "width" : "height"] = Math.round(st.cellSize0) + "px"; if (st.cell.__ocCell) st.cell.__ocCell.size = st.cellSize0; }
        if (v <= half) { snapSetHidden(k, true, st); return snapLim(k, "min"); }
        if (st.hidden) snapSetHidden(k, false, st);
        const [n, lim] = clampSize(v, min, max); sizes[d.size] = n; setVar(d.v, n); if (k === "panel") TERM.fitAll();
        return snapLim(k, lim);
      },
      end: (st) => {
        const d = SNAP[k];
        if (st.cellMoved) { try { dockSave(); } catch {} }
        if (st.hidden) { if (st.size0 == null) delete sizes[d.size]; else sizes[d.size] = st.size0; setVar(d.v, st.size0 == null ? null : st.size0); }
        save(); if (k === "panel") TERM.fitAll();
        if (st.hidden0 && !st.hidden) snapShown(k);
      },
      reset: () => { if (!snapHidden(k)) reset(SNAP[k].size, SNAP[k].v); }
    });
    sash("sash-left", snapDrag("sidebar"));
    sash("sash-right", snapDrag("chat"));
    sash("sash-panel", snapDrag("panel"));
    syncSnapSashes();
    // 窗口变小时把保存的尺寸压回合法范围（不写回存储，窗口变大后恢复）
    let rt = 0;
    window.addEventListener("resize", () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(() => {
      if (isPhone()) return;
      const w = window.innerWidth, sb = sizes.sidebar || DEFAULT_SIZES.sidebar, ch = sizes.chat || DEFAULT_SIZES.chat;
      const room = w - MIN.editorW; const side = partWidth("sidebar") ? sb : 0, chat = partWidth("chatbar") ? ch : 0;
      if (side + chat > room && side + chat > 0) { const k = Math.max(0, room) / (side + chat); if (side) setVar("--sidebar-w", Math.max(MIN.sidebar, sb * k)); if (chat) setVar("--chat-w", Math.max(MIN.chat, ch * k)); }
      else applyAll();
    }); });
  }

  // ---------- context menu ----------
  // hark-webfix: submenus open beside their item on hover (like the desktop app) instead of replacing the menu
  function ocCloseSub(c) { if (c && c._ocSub) { ocCloseSub(c._ocSub); c._ocSub.remove(); c._ocSub = null; c._ocSubFor = null; } }
  function ocOpenSub(cont, li, sub, onPick) {
    clearTimeout(cont._ocT);
    if (cont._ocSubFor === li) return;
    ocCloseSub(cont);
    const host = $("ctxmenu"); if (!host) return;
    const fly = buildMenu(sub.length ? sub : [{ label: "（空）", disabled: true, run: () => {} }], onPick);
    fly.classList.add("oc-wr-submenu"); fly.style.position = "absolute"; fly.style.animation = "none";
    fly.addEventListener("mouseenter", () => clearTimeout(cont._ocT));
    host.appendChild(fly);
    const hr = host.getBoundingClientRect(), r = li.getBoundingClientRect(), fr = fly.getBoundingClientRect();
    let left = r.right + 2; if (left + fr.width > window.innerWidth - 4) left = Math.max(4, r.left - fr.width - 2);
    let top = r.top - 5; if (top + fr.height > window.innerHeight - 4) top = Math.max(4, window.innerHeight - fr.height - 4);
    fly.style.left = (left - hr.left) + "px"; fly.style.top = (top - hr.top) + "px";
    cont._ocSub = fly; cont._ocSubFor = li;
  }
  function buildMenu(items, onPick) {
    items = permFilter(items);
    const cont = el("div", "monaco-menu-container"); cont.setAttribute("role", "presentation");
    const sc = el("div", "monaco-scrollable-element"); const menu = el("div", "monaco-menu"); menu.setAttribute("role", "presentation");
    const bar = el("div", "monaco-action-bar animated vertical"); const ul = el("ul", "actions-container"); ul.setAttribute("role", "menu");
    for (const it of items) {
      if (it === "-") { const li = el("li", "action-item disabled"); li.setAttribute("role", "presentation"); li.appendChild(el("a", "action-label separator")); ul.appendChild(li); continue; }
      const li = el("li", "action-item" + (it.disabled ? " disabled" : "")); li.setAttribute("role", "presentation");
      const a = el("a", "action-menu-item"); a.setAttribute("role", "menuitem"); a.tabIndex = -1;
      a.appendChild(el("span", "menu-item-check codicon codicon-menu-selection" + (it.checked ? "" : " hidden")));
      // dropdown-unify-20261210：有勾选状态的项（单选 / 开关）选完不关，与电脑上聊天输入栏「思考强度」一致；一次性操作与导航（close: true）照常关闭
      const keepOpen = typeof it.checked === "boolean" && !it.sub && !it.close;
      if (keepOpen) { li._ocCheck = true; li._ocGroup = it.group || ""; li._ocOn = !!it.checked; a.setAttribute("role", "menuitemcheckbox"); a.setAttribute("aria-checked", String(!!it.checked)); }
      a.appendChild(el("span", "action-label", it.label));
      if (it.key) a.appendChild(el("span", "keybinding", it.key));
      if (it.sub) a.appendChild(el("span", "submenu-indicator codicon codicon-chevron-right"));
      if (it.title) a.title = it.title;
      li.onmouseenter = () => { for (const x of ul.querySelectorAll(".action-item.focused")) x.classList.remove("focused"); li.classList.add("focused"); if (it.sub && !it.disabled) ocOpenSub(cont, li, it.sub, onPick); else if (cont._ocSub) { clearTimeout(cont._ocT); cont._ocT = setTimeout(() => ocCloseSub(cont), 250); } };
      li.onmouseleave = () => li.classList.remove("focused");
      a.onclick = (e) => {
        e.stopPropagation(); if (it.disabled) return;
        // webui-full r1：子菜单在原位置展开（带「返回」）
        if (it.sub) { ocOpenSub(cont, li, it.sub, onPick); return; } if (false) { const host = cont.parentElement; if (host) host.replaceChildren(buildMenu([{ label: "← " + it.label, keep: true, run: () => host.replaceChildren(buildMenu(items, onPick)) }, "-"].concat(it.sub.length ? it.sub : [{ label: "（空）", disabled: true, run: () => {} }]), onPick)); return; }
        if (it.keep) { it.run(); return; }
        if (keepOpen) {
          // 同一组多个可勾选项 = 单选，只勾这一项；组里只有它自己 = 开关，翻转。
          // 标了 group 的项按 group 归组（中间隔着别的项也算），否则按相邻（分隔线之间）的可勾选项归组
          let group = [];
          if (li._ocGroup) group = [...ul.children].filter((x) => x._ocCheck && x._ocGroup === li._ocGroup);
          else { let first = li; while (first.previousElementSibling && first.previousElementSibling._ocCheck && !first.previousElementSibling._ocGroup) first = first.previousElementSibling; for (let x = first; x && x._ocCheck && !x._ocGroup; x = x.nextElementSibling) group.push(x); }
          const paint = (x, on) => { x._ocOn = on; x.querySelector(".menu-item-check")?.classList.toggle("hidden", !on); x.querySelector(".action-menu-item")?.setAttribute("aria-checked", String(on)); };
          if (group.length > 1) for (const x of group) paint(x, x === li); else paint(li, !li._ocOn);
          it.run(); return;
        }
        onPick(); it.run();
      };
      li.appendChild(a); ul.appendChild(li);
    }
    bar.appendChild(ul); menu.appendChild(bar); sc.appendChild(menu); cont.appendChild(sc);
    return cont;
  }
  function showMenu(x, y, items, anchorEl) {
    const m = $("ctxmenu"); clearTimeout(MENU.closeT); m.textContent = ""; m.className = "context-view monaco-component" + (modernMotion() ? " context-view-menu-motion" : "");
    m.appendChild(buildMenu(items, hideMenu));
    m.classList.remove("hidden"); m.setAttribute("aria-hidden", "false");
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(x, window.innerWidth - r.width - 4)) + "px";
    const top = Math.max(4, Math.min(y, window.innerHeight - r.height - 4)), left = Math.max(4, Math.min(x, window.innerWidth - r.width - 4));
    m.style.top = top + "px";
    m.classList.toggle("top", top + 1 < y); m.classList.toggle("right", left + 1 < x);
    MENU.anchor = anchorEl || null;
  }
  const MENU = { anchor: null, open: null, closeT: 0 };
  function hideMenu() {
    const m = $("ctxmenu");
    if (MENU.open) { MENU.open.classList.remove("open"); MENU.open = null; }
    if (m.classList.contains("hidden")) return;
    m.setAttribute("aria-hidden", "true");
    // modern-ui + 动效：和应用一样先播 150ms 关闭动画（context-view-menu-motion-close）再隐藏
    if (modernMotion() && m.classList.contains("context-view-menu-motion")) { m.classList.add("context-view-menu-motion-closing"); clearTimeout(MENU.closeT); MENU.closeT = setTimeout(() => { m.classList.add("hidden"); m.classList.remove("context-view-menu-motion-closing"); }, 150); }
    else m.classList.add("hidden");
  }
  document.addEventListener("pointerdown", (e) => { if (!$("ctxmenu").contains(e.target) && !(MENU.open && MENU.open.contains(e.target))) hideMenu(); }, true);

  // ---------- explorer ----------
  async function loadRoots() {
    try {
      const data = await api("files/roots");
      S.roots = data.roots || [];
      const sel = $("root-select"); sel.textContent = "";
      S.roots.forEach((r) => { const o = el("option", "", r.name); o.value = String(r.index); sel.appendChild(o); });
      if (S.root >= S.roots.length) S.root = 0;
      sel.value = String(S.root);
      $("root-row").classList.toggle("hidden", S.roots.length < 2);
      // webui-live-fix r3：电脑上没打开文件夹时，资源管理器显示聊天的默认工作区（和桌面工作区芯片同一个）
      if (S.roots.length === 1 && S.roots[0].name) { $("explorer-root-name").textContent = S.roots[0].name; if (!document.title.includes(S.roots[0].name)) document.title = S.roots[0].name + " — AllDe 网页端"; }
    } catch (e) { fail(e); }
  }
  async function loadDir(rel) {
    const data = await api("files/list?root=" + S.root + "&path=" + encodeURIComponent(rel));
    S.ex.children.set(rel, data.entries || []);
    return data;
  }
  async function refreshExplorer(keepOpen = true) {
    const tree = $("tree");
    if (!S.roots.length) {
      tree.textContent = "";
      tree.appendChild(el("div", "oc-wr-empty", S.temporary ? "临时模式：电脑上的 AllDe 没有打开工作区文件夹，这里没有文件。聊天照常可用。" : "电脑上的 AllDe 没有打开工作区文件夹。"));
      return;
    }
    const dirs = ["", ...(keepOpen ? [...S.ex.open] : [])];
    S.ex.children.clear();
    await Promise.all(dirs.map((d) => loadDir(d).catch(() => { S.ex.open.delete(d); })));
    renderTree();
  }
  function saveExOpen() { store.set("exOpen", [...S.ex.open].slice(0, 200)); }
  function gitDeco(rel) {
    const f = S.gitMap.get(rel);
    if (!f) return null;
    const c = f.x === "?" ? "U" : f.x === "U" || f.y === "U" ? "C" : f.y !== " " ? f.y : f.x;
    return c === "?" ? "U" : c;
  }
  function renderTree() {
    const tree = $("tree"), st = tree.scrollTop;
    tree.textContent = "";
    const walk = (rel, depth) => {
      const entries = S.ex.children.get(rel);
      if (!entries) return;
      if (S.ex.editing && S.ex.editing.kind !== "rename" && S.ex.editing.dir === rel) tree.appendChild(editRow(depth));
      for (const e of entries) {
        const p = joinPath(rel, e.name), open = e.dir && S.ex.open.has(p);
        if (S.ex.editing && S.ex.editing.kind === "rename" && S.ex.editing.path === p) { tree.appendChild(editRow(depth, e)); if (open) walk(p, depth + 1); continue; }
        const g = e.dir ? null : gitDeco(p);
        const dirDeco = e.dir && S.git && [...S.gitMap.keys()].some((k) => k.startsWith(p + "/"));
        const row = treeRow({ depth, path: p, dir: e.dir, open, name: e.name, selected: S.ex.sel === p, deco: g, dirDeco, title: p + (e.dir ? "" : " · " + sizeText(e.size)) });
        tree.appendChild(row);
        if (open) walk(p, depth + 1);
      }
      if (!entries.length && rel === "" && !S.ex.editing) tree.appendChild(el("div", "oc-wr-empty", "空文件夹。"));
    };
    walk("", 0);
    tree.scrollTop = st;
  }
  // VS Code 资源管理器行：.monaco-list-row > .monaco-tl-row > .monaco-tl-indent(.indent-guide) + .monaco-tl-twistie + .monaco-tl-contents > .monaco-icon-label.explorer-item
  function treeRow(o) {
    const row = el("div", "monaco-list-row" + (o.selected ? " selected focused" : ""));
    row.dataset.path = o.path; row.dataset.dir = o.dir ? "1" : "";
    row.setAttribute("role", "treeitem"); row.setAttribute("aria-level", String(o.depth + 1)); if (o.dir) row.setAttribute("aria-expanded", o.open ? "true" : "false");
    row.title = o.title || "";
    const tl = el("div", "monaco-tl-row");
    const ind = el("div", "monaco-tl-indent"); ind.style.width = (o.depth * 8) + "px";
    for (let i = 0; i < o.depth; i++) { const g = el("div", "indent-guide"); g.style.width = "8px"; ind.appendChild(g); }
    // M3：刚展开/折叠的那一行先按旧状态画，下一帧再切换，让 twistie 旋转过渡跑起来
    const flip = o.dir && S.ex.twist && S.ex.twist.path === o.path && S.ex.twist.open === !!o.open;
    const tw = el("div", "monaco-tl-twistie" + (o.dir ? " collapsible codicon codicon-tree-item-expanded" + ((flip ? !o.open : o.open) ? "" : " collapsed") : ""));
    if (flip) { S.ex.twist = null; requestAnimationFrame(() => requestAnimationFrame(() => tw.classList.toggle("collapsed", !o.open))); }
    tw.style.paddingLeft = (o.depth * 8) + "px";
    const ct = el("div", "monaco-tl-contents");
    const lab = el("div", "monaco-icon-label explorer-item" + (o.deco ? " git-" + o.deco : ""));
    lab.appendChild(fileIcon(o.name, o.dir, o.open));
    const lc = el("div", "monaco-icon-label-container"), nc = el("span", "monaco-icon-name-container");
    nc.appendChild(el("a", "label-name", o.name)); lc.appendChild(nc);
    if (o.desc) { const dc = el("span", "monaco-icon-description-container"); dc.appendChild(el("span", "label-description", o.desc)); lc.appendChild(dc); }
    lab.appendChild(lc);
    if (o.deco) lab.appendChild(el("span", "oc-wr-deco git-" + o.deco, o.deco));
    else if (o.dirDeco) lab.appendChild(el("span", "oc-wr-deco git-M", "•"));
    if (o.badge !== undefined) { const b = el("span", "monaco-count-badge long", String(o.badge)); lab.appendChild(b); }
    ct.appendChild(lab); tl.append(ind, tw, ct); row.appendChild(tl);
    return row;
  }
  function editRow(depth, entry) {
    const ed = S.ex.editing;
    const row = treeRow({ depth, path: "", dir: ed.kind === "folder" || !!(entry && entry.dir), open: false, name: entry ? entry.name : "x", selected: true });
    delete row.dataset.path;
    const lab = row.querySelector(".monaco-icon-label"); lab.querySelector(".monaco-icon-label-container").remove();
    const box = el("div", "monaco-inputbox idle synthetic-focus oc-wr-rename"); const wrapI = el("div", "ibwrapper");
    const input = el("input", "input"); input.type = "text"; input.spellcheck = false; input.autocapitalize = "off";
    input.value = entry ? entry.name : "";
    wrapI.appendChild(input); box.appendChild(wrapI); lab.appendChild(box);
    let done = false;
    const finish = async (commit) => {
      if (done) return; done = true;
      const name = input.value.trim();
      S.ex.editing = null;
      if (!commit || !name || (entry && name === entry.name)) { renderTree(); return; }
      try {
        if (ed.kind === "rename") await renamePath(ed.path, joinPath(dirName(ed.path), name));
        else {
          const p = joinPath(ed.dir, name.replace(/\\/g, "/"));
          await api("files/create", { method: "POST", body: { root: S.root, path: p, dir: ed.kind === "folder" } });
          for (let d = dirName(p); d; d = dirName(d)) S.ex.open.add(d);
          S.ex.sel = p; saveExOpen();
          await refreshExplorer();
          if (ed.kind === "file") openFile(S.root, p);
          gitSoon();
        }
      } catch (e) { fail(e); renderTree(); }
    };
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); finish(false); } });
    input.addEventListener("blur", () => finish(true));
    setTimeout(() => { input.focus(); if (entry) { const dot = entry.dir ? -1 : entry.name.lastIndexOf("."); input.setSelectionRange(0, dot > 0 ? dot : entry.name.length); } }, 0);
    return row;
  }
  function targetDir() {
    if (!S.ex.sel) return "";
    return S.ex.selDir ? S.ex.sel : dirName(S.ex.sel);
  }
  async function startCreate(kind, dir) {
    if (!S.roots.length) return;
    if (isPhone() && S.mobile !== "explorer") setMobile("explorer");
    else if (!isPhone()) { $("workbench").classList.remove("no-sidebar"); showView("explorer"); }
    dir = dir === undefined ? targetDir() : dir;
    if (dir) { S.ex.open.add(dir); if (!S.ex.children.has(dir)) await loadDir(dir).catch(fail); }
    S.ex.editing = { kind, dir };
    renderTree();
  }
  function startRename(p) { S.ex.editing = { kind: "rename", path: p }; renderTree(); }
  async function renamePath(from, to) {
    await api("files/rename", { method: "POST", body: { root: S.root, from, to } });
    for (const t of S.tabs) {
      if (t.root !== S.root || !t.path) continue;
      if (t.path === from || t.path.startsWith(from + "/")) { t.path = to + t.path.slice(from.length); t.title = baseName(t.path); if (t.kind === "file") t.id = "f:" + t.root + ":" + t.path; }
    }
    const remap = (s) => new Set([...s].map((p) => (p === from || p.startsWith(from + "/") ? to + p.slice(from.length) : p)));
    S.ex.open = remap(S.ex.open); saveExOpen();
    S.ex.sel = to;
    renderTabs(); saveTabs();
    await refreshExplorer(); gitSoon();
  }
  async function deletePath(p) {
    try {
      const r = await api("files/delete", { method: "POST", body: { root: S.root, path: p } });
      for (const t of [...S.tabs]) if (t.root === S.root && t.kind === "file" && (t.path === p || t.path.startsWith(p + "/"))) closeTab(t.id, true);
      if (S.ex.sel === p) S.ex.sel = null;
      status(r.trashed ? "已移到回收站：" + p : "已删除：" + p);
      await refreshExplorer(); gitSoon();
    } catch (e) { fail(e); }
  }
  function copyText(text) { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => status("已复制"), () => fail(new Error("浏览器不允许复制（需要 https 或本机地址）。"))); }
  function treeMenu(x, y, p, isDir) {
    const items = [];
    if (p !== null && !isDir) items.push({ label: "打开", run: () => openFile(S.root, p) });
    items.push({ label: "新建文件…", run: () => startCreate("file", p === null ? "" : isDir ? p : dirName(p)) }, { label: "新建文件夹…", run: () => startCreate("folder", p === null ? "" : isDir ? p : dirName(p)) });
    if (p !== null) {
      items.push("-", { label: "重命名…", key: "F2", run: () => startRename(p) }, { label: "删除", key: "Delete", run: () => deletePath(p) }, "-", { label: "复制相对路径", run: () => copyText(p) });
      if (!isDir && S.gitMap.has(p)) items.push({ label: "打开更改", run: () => { const f = S.gitMap.get(p); openDiff(p, f.x !== " " && f.x !== "?" && f.y === " "); } });
    }
    items.push("-", { label: "刷新", run: () => refreshExplorer() });
    showMenu(x, y, items);
  }
  function selectRow(p, isDir) { S.ex.sel = p; S.ex.selDir = isDir; for (const r of document.querySelectorAll("#tree .monaco-list-row.selected")) r.classList.remove("selected", "focused"); const r = document.querySelector('#tree .monaco-list-row[data-path="' + CSS.escape(p) + '"]'); if (r) r.classList.add("selected", "focused"); }
  async function toggleDir(p) {
    S.ex.twist = { path: p, open: !S.ex.open.has(p) };
    if (S.ex.open.has(p)) S.ex.open.delete(p);
    else { S.ex.open.add(p); if (!S.ex.children.has(p)) { try { await loadDir(p); } catch (e) { S.ex.open.delete(p); fail(e); } } }
    saveExOpen(); renderTree();
  }
  function revealInExplorer(p) {
    for (let d = dirName(p); d; d = dirName(d)) S.ex.open.add(d);
    S.ex.sel = p; S.ex.selDir = false;
    const missing = [...S.ex.open].filter((d) => !S.ex.children.has(d));
    Promise.all(missing.map((d) => loadDir(d).catch(() => {}))).then(() => { renderTree(); const r = document.querySelector('#tree .monaco-list-row[data-path="' + CSS.escape(p) + '"]'); if (r) r.scrollIntoView({ block: "nearest" }); });
  }
  function initExplorer() {
    const tree = $("tree");
    tree.addEventListener("click", (e) => {
      const row = e.target.closest(".monaco-list-row"); if (!row || !row.dataset.path) return;
      const p = row.dataset.path, isDir = !!row.dataset.dir;
      selectRow(p, isDir);
      if (isDir) toggleDir(p); else openFile(S.root, p, { preview: true });
    });
    tree.addEventListener("dblclick", (e) => { const row = e.target.closest(".monaco-list-row"); if (row && row.dataset.path && !row.dataset.dir) { const t = S.tabs.find((x) => x.id === "f:" + S.root + ":" + row.dataset.path); if (t) { t.preview = false; renderTabs(); } } });
    tree.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const row = e.target.closest(".monaco-list-row");
      if (row && row.dataset.path) { selectRow(row.dataset.path, !!row.dataset.dir); treeMenu(e.clientX, e.clientY, row.dataset.path, !!row.dataset.dir); }
      else treeMenu(e.clientX, e.clientY, null, true);
    });
    // 手机：长按 = 右键菜单
    let lp;
    tree.addEventListener("touchstart", (e) => { const row = e.target.closest(".monaco-list-row"); if (!row || !row.dataset.path) return; const t = e.touches[0]; lp = setTimeout(() => { lp = null; selectRow(row.dataset.path, !!row.dataset.dir); treeMenu(t.clientX, t.clientY, row.dataset.path, !!row.dataset.dir); }, 550); }, { passive: true });
    for (const ev of ["touchend", "touchmove", "touchcancel"]) tree.addEventListener(ev, () => { if (lp) { clearTimeout(lp); lp = null; } }, { passive: true });
    tree.addEventListener("keydown", (e) => {
      if (S.ex.editing) return;
      const rows = [...tree.querySelectorAll(".monaco-list-row[data-path]")];
      const i = rows.findIndex((r) => r.dataset.path === S.ex.sel);
      const cur = rows[i];
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]; if (n) { selectRow(n.dataset.path, !!n.dataset.dir); n.scrollIntoView({ block: "nearest" }); } }
      else if (!cur) return;
      else if (e.key === "Enter") { e.preventDefault(); if (cur.dataset.dir) toggleDir(cur.dataset.path); else openFile(S.root, cur.dataset.path); }
      else if (e.key === "ArrowRight" && cur.dataset.dir && !S.ex.open.has(cur.dataset.path)) toggleDir(cur.dataset.path);
      else if (e.key === "ArrowLeft") { if (cur.dataset.dir && S.ex.open.has(cur.dataset.path)) toggleDir(cur.dataset.path); else if (dirName(cur.dataset.path)) selectRow(dirName(cur.dataset.path), true); }
      else if (e.key === "F2") { e.preventDefault(); startRename(cur.dataset.path); }
      else if (e.key === "Delete" || (isMac && e.metaKey && e.key === "Backspace")) { e.preventDefault(); deletePath(cur.dataset.path); }
    });
    $("ex-new-file").onclick = () => startCreate("file");
    $("ex-new-folder").onclick = () => startCreate("folder");
    $("ex-refresh").onclick = () => refreshExplorer();
    $("ex-collapse").onclick = () => { S.ex.open.clear(); saveExOpen(); renderTree(); };
    $("explorer-header").onclick = (e) => { if (e.target.closest(".actions")) return; const pane = $("explorer-pane"), open = !pane.classList.contains("expanded"); pane.classList.toggle("expanded", open); pane.classList.toggle("collapsed", !open); $("explorer-header").classList.toggle("expanded", open); $("explorer-header").firstElementChild.className = "codicon codicon-view-pane-container-" + (open ? "expanded" : "collapsed"); };
    $("root-select").onchange = () => { S.root = Number($("root-select").value) || 0; store.set("root", S.root); S.ex.open.clear(); S.ex.sel = null; refreshExplorer(false); refreshGit(); };
  }

  // ---------- editor tabs ----------
  const activeTab = () => S.tabs.find((t) => t.id === S.active) || null;
  function saveTabs() { store.set("tabs", S.tabs.filter((t) => t.kind === "file" && !t.preview).map((t) => ({ root: t.root, path: t.path }))); store.set("activeTab", S.active); }
  const TABDRAG = { id: null };
  function clearTabDrop() { for (const x of document.querySelectorAll("#tabs .tab.drop-target-left, #tabs .tab.drop-target-right")) x.classList.remove("drop-target-left", "drop-target-right"); }
  function renderTabs() {
    const bar = $("tabs"); bar.textContent = "";
    for (const t of S.tabs) {
      const act = t.id === S.active;
      const d = el("div", "tab tab-actions-right sizing-fit has-icon tab-border-top tab-border-bottom" + (act ? " active selected" : "") + (t.dirty ? " dirty" : "") + (t.preview ? " preview" : "") + (t.dirty ? "" : ""));
      d.setAttribute("role", "tab"); d.setAttribute("aria-selected", act ? "true" : "false"); d.tabIndex = act ? 0 : -1;
      d.title = t.kind === "ide" || t.kind === "dock" ? t.title : t.kind === "desk" ? t.title + "（电脑上打开的编辑器）" : t.kind === "diff" ? t.path + (t.staged ? "（已暂存）" : "（工作区）") : t.path;
      d.appendChild(el("div", "tab-border-top-container"));
      const lab = el("div", "monaco-icon-label file-icon tab-label tab-label-has-badge" + (t.preview ? " italic" : ""));
      if (t.kind === "desk" || t.kind === "ide" || t.kind === "dock") lab.appendChild(el("span", "oc-wr-fi oc-wr-tab-codicon codicon codicon-" + (t.icon || "window")));
      else lab.appendChild(fileIcon(baseName(t.path), false));
      const lc = el("div", "monaco-icon-label-container"), nc = el("span", "monaco-icon-name-container");
      nc.appendChild(el("a", "label-name", t.kind === "diff" ? t.title + (t.staged ? " (索引)" : " (工作区)") : t.title)); lc.appendChild(nc); lab.appendChild(lc);
      d.appendChild(lab);
      const ta = el("div", "tab-actions");
      const ab = actionBar([actionItem(t.dirty ? "close-dirty" : "close", "关闭 (Alt+W)", () => closeTab(t.id))]);
      ta.appendChild(ab.firstChild); d.appendChild(ta);
      d.appendChild(el("div", "tab-border-bottom-container"));
      d.onclick = () => activateTab(t.id);
      d.ondblclick = () => { t.preview = false; renderTabs(); saveTabs(); };
      d.onmousedown = (e) => { if (e.button === 1) e.preventDefault(); }; // 中键：不触发浏览器自动滚动
      d.onauxclick = (e) => { if (e.button === 1) { e.preventDefault(); closeTab(t.id); } };
      // webui-dock-20261124：拖动走和电脑上同一套停靠（标签栏里白线「插入为标签」；停靠成页面的窗口可以拖回侧栏 / 面板 / 外沿 / 浮窗）
      d.draggable = !isPhone(); d.dataset.id = t.id;
      d.ondragstart = (e) => (t.kind === "dock" ? dockStart("view", t.item, e) : dockStart("editor", t.id, e));
      d.oncontextmenu = (e) => { e.preventDefault(); showMenu(e.clientX, e.clientY, [{ label: "关闭", key: "Alt+W", run: () => closeTab(t.id) }, { label: "关闭其他", run: () => S.tabs.filter((x) => x.id !== t.id).forEach((x) => closeTab(x.id)) }, { label: "关闭右侧标签页", disabled: S.tabs.indexOf(t) === S.tabs.length - 1, run: () => S.tabs.slice(S.tabs.indexOf(t) + 1).forEach((x) => closeTab(x.id)) }, { label: "关闭已保存", run: () => S.tabs.filter((x) => !x.dirty).forEach((x) => closeTab(x.id)) }, { label: "全部关闭", run: () => [...S.tabs].forEach((x) => closeTab(x.id)) }, "-", { label: "复制相对路径", disabled: t.kind === "desk", run: () => copyText(t.path) }, { label: "在资源管理器中显示", run: () => { activityClick("explorer"); revealInExplorer(t.path); } }]); };
      bar.appendChild(d);
      if (act) setTimeout(() => d.scrollIntoView({ block: "nearest", inline: "nearest" }), 0);
    }
    $("editor-group").classList.toggle("empty", S.tabs.length === 0); $("editor-area").firstElementChild.classList.toggle("empty", S.tabs.length === 0);
    $("welcome").classList.toggle("hidden", S.tabs.length > 0);
    renderBreadcrumbs(); updateStatusEditor();
  }
  function renderBreadcrumbs() {
    const t = activeTab(), b = $("breadcrumbs");
    b.classList.toggle("hidden", !t || t.kind === "desk" || t.kind === "ide" || t.kind === "dock"); b.textContent = "";
    if (!t || t.kind === "desk" || t.kind === "ide" || t.kind === "dock") return;
    const w = el("div", "monaco-breadcrumbs");
    const parts = t.path.split("/");
    parts.forEach((p, i) => {
      const it = el("div", "monaco-breadcrumb-item");
      const lab = el("div", "monaco-icon-label" + (i === parts.length - 1 ? " file-icon" : ""));
      if (i === parts.length - 1) lab.appendChild(fileIcon(p, false));
      const lc = el("div", "monaco-icon-label-container"), nc = el("span", "monaco-icon-name-container"); nc.appendChild(el("a", "label-name", p)); lc.appendChild(nc); lab.appendChild(lc);
      it.appendChild(lab);
      if (i < parts.length - 1) it.appendChild(el("div", "codicon codicon-breadcrumb-separator"));
      w.appendChild(it);
    });
    if (t.kind === "diff") w.appendChild(el("div", "monaco-breadcrumb-item oc-wr-crumb-note", t.staged ? "已暂存的更改" : "工作区更改"));
    b.appendChild(w);
  }
  function activateTab(id) {
    S.active = id;
    for (const t of S.tabs) if (t.el) t.el.classList.toggle("hidden", t.id !== id);
    renderTabs(); saveTabs();
    const t = activeTab();
    if (t && t.input && !isPhone()) setTimeout(() => t.input.focus({ preventScroll: true }), 0);
    if (t && t.kind === "file" && t.root === S.root && S.view === "explorer") selectRow(t.path, false);
    if (t && t.kind === "desk") renderDeskTab(t);
    if (t && t.kind === "ide") { if (t.desk) renderDeskTab(t); else if (t.reloadIde && t.ideState && t.ideState.data) t.reloadIde(); }
  }
  async function closeTab(id, force) {
    const i = S.tabs.findIndex((t) => t.id === id); if (i < 0) return;
    const t = S.tabs[i];
    if (t.kind === "dock") { dockGoHome(t.item); return; } // 关掉页面 = 窗口放回原处
    if (!force && t.dirty && !(await wrConfirm("「" + t.title + "」有未保存的修改，确定放弃？"))) return;
    // webui-live-fix r3：网页端关掉电脑上的页面标签：标题栏页面（MCP / 市场 …）和电脑上一样关掉；其它的只在网页端隐藏
    if (t.kind === "desk" && !force) { S.deskClosed.add(id); const pg = pageOf(String((t.desk && t.desk.label) || t.title)); if (pg) deskCommand("allde.pageToggle." + pg.name, "已在电脑上关闭「" + pg.title + "」"); }
    if (t.wv) { t.wv.stopped = true; WV.byId.delete(t.wv.id); t.wv = null; }
    if (typeof t.onClose === "function") { try { t.onClose(); } catch {} }
    if (t.el) t.el.remove();
    S.tabs.splice(i, 1);
    if (S.active === id) S.active = (S.tabs[i] || S.tabs[i - 1] || {}).id || null;
    activateTab(S.active);
    syncChatOnlyClass();
    syncPageToggles();
  }
  function makeEditorShell(t) {
    const ed = el("div", "ed"); t.el = ed; ed.classList.toggle("hidden", t.id !== S.active);
    $("editor-host").appendChild(ed);
    return ed;
  }
  async function openFile(root, path, opts = {}) {
    if (isPhone()) setMobile("editor");
    const id = "f:" + root + ":" + path;
    let t = S.tabs.find((x) => x.id === id);
    if (!t) {
      const pv = opts.preview ? S.tabs.find((x) => x.preview && !x.dirty) : null;
      if (pv) closeTab(pv.id, true);
      t = { id, kind: "file", root, path, title: baseName(path), preview: !!opts.preview, dirty: false, loading: true };
      const idx = S.tabs.findIndex((x) => x.id === S.active);
      S.tabs.splice(idx < 0 ? S.tabs.length : idx + 1, 0, t);
      S.active = id;
      makeEditorShell(t).appendChild(el("div", "ed-msg", "正在打开…"));
      activateTab(id);
      try { const f = await api("files/read?root=" + root + "&path=" + encodeURIComponent(path)); Object.assign(t, { file: f, loading: false }); renderEditor(t); }
      catch (e) { t.loading = false; t.el.textContent = ""; t.el.appendChild(el("div", "ed-msg", e.message)); }
    } else { if (!opts.preview) t.preview = false; activateTab(id); }
    if (opts.line && t.input) revealLine(t, opts.line, opts.col, opts.len);
    else if (opts.line) t.pendingReveal = opts;
    return t;
  }
  function lineStarts(text, upTo) { let n = 0, i = -1; while (n < upTo - 1 && (i = text.indexOf("\n", i + 1)) >= 0) n++; return i + 1; }
  function revealLine(t, line, col, len) {
    const ta = t.input, start = lineStarts(ta.value, line) + Math.max(0, (col || 0));
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(start, start + (len || 0));
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 19;
    ta.scrollTop = Math.max(0, (line - 1) * lh - ta.clientHeight / 3);
    syncGutter(t); updateStatusEditor();
  }
  function renderEditor(t) {
    const f = t.file, ed = t.el; ed.textContent = "";
    t.banner = el("div", "ed-banner hidden"); ed.appendChild(t.banner);
    if (f.image) { const v = el("div", "ed-view"); const img = el("img", "ed-img"); img.alt = t.path; img.src = "api/files/raw?root=" + t.root + "&path=" + encodeURIComponent(t.path) + "&t=" + f.mtimeMs; v.appendChild(img); ed.appendChild(v); return; }
    if (f.tooLarge) { ed.appendChild(el("div", "ed-msg", "文件太大（" + sizeText(f.size) + "），网页端只打开 2 MB 以内的文本。")); return; }
    if (f.binary) { ed.appendChild(el("div", "ed-msg", "二进制文件，不能在网页端打开。")); return; }
    const isHtmlLike = /\.(?:html?|xhtml|svg)$/i.test(t.path || "");
    const isSvgText = /\.svg$/i.test(t.path || "");
    let htmlFrame = null, btnPrev = null, btnSrc = null;
    const body = el("div", "ed-body");
    const gutter = el("pre", "gutter"); const ta = el("textarea", "code-input" + (S.wrap ? " wrap" : "")); if (!permHas("files.write")) { ta.readOnly = true; ta.title = "这个访问账号不能修改文件"; }
    ta.spellcheck = false; ta.autocapitalize = "off"; ta.setAttribute("autocorrect", "off"); ta.setAttribute("autocomplete", "off"); ta.wrap = S.wrap ? "soft" : "off";
    ta.value = f.text.replace(/\r\n/g, "\n");
    t.saved = ta.value; t.input = ta; t.gutter = gutter; t.lines = 0;
    gutter.classList.toggle("hidden", S.wrap);
    if (isHtmlLike) {
      if (t.pendingReveal) t.htmlViewMode = "code";
      else if (!t.htmlViewMode) t.htmlViewMode = "preview";
      const bar = el("div", "ed-html-bar");
      btnPrev = el("button", "ed-html-tab", "预览"); btnPrev.type = "button";
      btnSrc = el("button", "ed-html-tab", "源码"); btnSrc.type = "button";
      const btnReload = el("button", "ed-html-tab", "刷新"); btnReload.type = "button";
      htmlFrame = el("iframe", "ed-html-frame");
      htmlFrame.setAttribute("sandbox", "allow-scripts");
      const syncHtmlDoc = () => {
        const src = ta.value || "";
        const svgBg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "transparent";
        htmlFrame.srcdoc = isSvgText
          ? "<!doctype html><html><head><meta charset=\"utf-8\"><style>html,body{margin:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:" + svgBg + "}svg{width:100%;height:100%;max-width:100%;max-height:100%}</style></head><body>" + src + "</body></html>"
          : src;
      };
      const applyHtmlMode = (mode) => {
        t.htmlViewMode = mode;
        const showPrev = mode === "preview";
        btnPrev.classList.toggle("active", showPrev);
        btnSrc.classList.toggle("active", !showPrev);
        btnReload.style.display = showPrev ? "" : "none";
        htmlFrame.classList.toggle("hidden", !showPrev);
        body.classList.toggle("hidden", showPrev);
        if (showPrev) syncHtmlDoc();
        else { syncGutter(t, true); updateStatusEditor(); }
      };
      btnPrev.addEventListener("click", () => applyHtmlMode("preview"));
      btnSrc.addEventListener("click", () => applyHtmlMode("code"));
      btnReload.addEventListener("click", () => syncHtmlDoc());
      bar.append(btnPrev, btnSrc, btnReload);
      ed.appendChild(bar);
      ed.appendChild(htmlFrame);
      body.append(gutter, ta);
      ed.appendChild(body);
      applyHtmlMode(t.htmlViewMode);
    } else {
      body.append(gutter, ta); ed.appendChild(body);
    }
    gutter.title = "单击行号切换断点"; gutter.addEventListener("mousedown", (e) => { e.preventDefault(); gutterClick(t, e); });
    syncGutter(t, true);
    ta.addEventListener("input", () => { const d = ta.value !== t.saved; if (d !== t.dirty) { t.dirty = d; if (d) t.preview = false; renderTabs(); } syncGutter(t, true); });
    ta.addEventListener("scroll", () => syncGutter(t));
    for (const ev of ["keyup", "click", "select", "focus"]) ta.addEventListener(ev, updateStatusEditor);
    ta.addEventListener("keydown", (e) => editorKey(e, t));
    if (t.pendingReveal) { const o = t.pendingReveal; t.pendingReveal = null; setTimeout(() => revealLine(t, o.line, o.col, o.len), 0); }
    else if (t.id === S.active && !isPhone() && t.htmlViewMode !== "preview") ta.focus({ preventScroll: true });
    updateStatusEditor();
  }
  function syncGutter(t, content, marksChanged) {
    if (!t.input || !t.gutter) return;
    if (content) {
      let n = 1, i = -1; const v = t.input.value; while ((i = v.indexOf("\n", i + 1)) >= 0) n++;
      const marks = gutterMarks(t); const msig = marks.size ? JSON.stringify([...marks]) : "";
      if (n !== t.lines || msig !== t.gutterSig) {
        t.lines = n; t.gutterSig = msig;
        if (!marks.size) { let s = ""; for (let k = 1; k <= n; k++) s += k + "\n"; t.gutter.textContent = s; }
        else { let s = ""; for (let k = 1; k <= n; k++) { const c = marks.get(k); s += c ? '<span class="gm ' + c + '">' + k + "</span>\n" : k + "\n"; } t.gutter.innerHTML = s; }
      }
    }
    t.gutter.scrollTop = t.input.scrollTop;
  }
  function editorKey(e, t) {
    const ta = t.input;
    if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      const s = ta.selectionStart, en = ta.selectionEnd, v = ta.value;
      if (s === en && !e.shiftKey) { ta.setRangeText("    ", s, en, "end"); }
      else {
        const ls = v.lastIndexOf("\n", s - 1) + 1, le = v.indexOf("\n", en - (en > s && v[en - 1] === "\n" ? 1 : 0)), end = le < 0 ? v.length : le;
        const block = v.slice(ls, end).split("\n").map((l) => (e.shiftKey ? l.replace(/^( {1,4}|\t)/, "") : "    " + l)).join("\n");
        ta.setRangeText(block, ls, end, "select");
      }
      ta.dispatchEvent(new Event("input"));
    } else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.isComposing) {
      const s = ta.selectionStart, v = ta.value, ls = v.lastIndexOf("\n", s - 1) + 1;
      const indent = /^[ \t]*/.exec(v.slice(ls, s))[0];
      if (indent) { e.preventDefault(); ta.setRangeText("\n" + indent, s, ta.selectionEnd, "end"); ta.dispatchEvent(new Event("input")); }
    }
  }
  async function saveTab(t, force) {
    if (!permHas("files.write")) { toast("这个访问账号没有修改文件的权限。", true); return; }
    t = t || activeTab();
    if (!t || t.kind !== "file" || !t.input) return;
    const text = t.input.value;
    try {
      const r = await api("files/write", { method: "PUT", body: { root: t.root, path: t.path, text, mtimeMs: t.file.mtimeMs, eol: t.file.eol, bom: t.file.bom, force: force === true } });
      t.file.mtimeMs = r.mtimeMs; t.file.size = r.size; t.saved = text; t.dirty = t.input.value !== text; t.preview = false;
      hideBanner(t); renderTabs(); saveTabs(); status("已保存 " + t.path); gitSoon();
    } catch (e) {
      if (e.status === 409 && e.data && e.data.conflict) showConflict(t, e.data);
      else fail(e);
    }
  }
  function hideBanner(t) { if (t.banner) { t.banner.classList.add("hidden"); t.banner.textContent = ""; } }
  function showConflict(t, info) {
    const b = t.banner; b.textContent = ""; b.classList.remove("hidden");
    b.appendChild(el("span", "", "保存失败：磁盘上的文件在你打开之后被改过了（" + timeText(info.mtimeMs) + "）。"));
    const ow = el("button", "small primary", "用我的版本覆盖"); ow.onclick = () => saveTab(t, true);
    const rl = el("button", "small", "重新加载（放弃我的修改）"); rl.onclick = () => reloadTab(t, true);
    const df = el("button", "small", "比较"); df.onclick = () => compareWithDisk(t);
    b.append(ow, rl, df);
  }
  async function reloadTab(t, force) {
    t = t || activeTab(); if (!t || t.kind !== "file") return;
    if (!force && t.dirty && !(await wrConfirm("放弃「" + t.title + "」未保存的修改并重新加载？"))) return;
    try { const f = await api("files/read?root=" + t.root + "&path=" + encodeURIComponent(t.path)); t.file = f; t.dirty = false; renderEditor(t); renderTabs(); }
    catch (e) { fail(e); }
  }
  async function compareWithDisk(t) {
    try {
      const f = await api("files/read?root=" + t.root + "&path=" + encodeURIComponent(t.path));
      const a = String(f.text || "").replace(/\r\n/g, "\n").split("\n"), b = t.input.value.split("\n");
      openDiffText(t.path + " ↔ 磁盘", t.path, simpleDiff(a, b, "磁盘上的版本", "我的修改"));
    } catch (e) { fail(e); }
  }
  // 小型行级 diff（LCS，超过上限时退化为整体替换）
  function simpleDiff(a, b, la, lb) {
    let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++;
    let ea = a.length, eb = b.length; while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
    const A = a.slice(s, ea), B = b.slice(s, eb), out = ["--- " + la, "+++ " + lb, "@@ -" + (s + 1) + "," + A.length + " +" + (s + 1) + "," + B.length + " @@"];
    if (A.length * B.length > 4e6) { A.forEach((l) => out.push("-" + l)); B.forEach((l) => out.push("+" + l)); return out.join("\n"); }
    const dp = Array.from({ length: A.length + 1 }, () => new Uint32Array(B.length + 1));
    for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0, j = 0;
    while (i < A.length || j < B.length) {
      if (i < A.length && j < B.length && A[i] === B[j]) { out.push(" " + A[i]); i++; j++; }
      else if (j < B.length && (i >= A.length || dp[i][j + 1] >= dp[i + 1][j])) out.push("+" + B[j++]);
      else out.push("-" + A[i++]);
    }
    return out.join("\n");
  }
  function renderDiffInto(host, diff) {
    const pre = el("div", "diff");
    const lines = String(diff).replace(/\n$/, "").split("\n");
    const frag = document.createDocumentFragment();
    for (const l of lines.slice(0, 60000)) {
      const cls = l.startsWith("@@") ? "hunk" : /^(diff |index |--- |\+\+\+ |new file|deleted file|similarity|rename |old mode|new mode)/.test(l) ? "meta" : l[0] === "+" ? "add" : l[0] === "-" ? "del" : "ctx";
      frag.appendChild(el("div", cls, cls === "add" || cls === "del" || (cls === "ctx" && l[0] === " ") ? l.slice(1) : l));
    }
    pre.appendChild(frag);
    const v = el("div", "ed-view"); v.appendChild(pre); host.appendChild(v);
  }
  function openDiffText(title, path, diff) {
    const id = "d:text:" + path;
    const old = S.tabs.find((x) => x.id === id); if (old) closeTab(id, true);
    const t = { id, kind: "diff", root: S.root, path, title, staged: false };
    S.tabs.push(t); S.active = id; makeEditorShell(t); renderDiffInto(t.el, diff); activateTab(id);
    if (isPhone()) setMobile("editor");
  }
  async function openDiff(path, staged) {
    if (isPhone()) setMobile("editor");
    const id = "d:" + (staged ? 1 : 0) + ":" + S.root + ":" + path;
    let t = S.tabs.find((x) => x.id === id);
    if (!t) { t = { id, kind: "diff", root: S.root, path, title: baseName(path), staged }; S.tabs.push(t); S.active = id; makeEditorShell(t); }
    else S.active = id;
    activateTab(id);
    t.el.textContent = ""; t.el.appendChild(el("div", "ed-msg", "正在读取差异…"));
    try {
      const r = await api("git/diff?root=" + S.root + "&path=" + encodeURIComponent(path) + (staged ? "&staged=1" : ""));
      t.el.textContent = "";
      const bar = el("div", "ed-banner"); bar.classList.add("muted");
      const op = el("button", "small", "打开文件"); op.onclick = () => openFile(S.root, path);
      bar.append(el("span", "", (staged ? "已暂存的更改" : r.untracked ? "未跟踪的新文件" : "工作区更改") + " · " + path), op);
      t.el.appendChild(bar);
      if (!r.diff) t.el.appendChild(el("div", "ed-msg", "没有差异。"));
      else renderDiffInto(t.el, r.diff);
    } catch (e) { t.el.textContent = ""; t.el.appendChild(el("div", "ed-msg", e.message)); }
  }
  function updateStatusEditor() {
    const t = activeTab();
    const show = !!(t && t.kind === "file" && t.input);
    for (const id of ["sb-pos", "sb-indent", "sb-enc", "sb-eol", "sb-lang"]) $(id + "-item").classList.toggle("hidden", !show);
    if (!show) return;
    const ta = t.input, v = ta.value, s = ta.selectionStart;
    let line = 1, i = -1; while ((i = v.indexOf("\n", i + 1)) >= 0 && i < s) line++;
    const col = s - (v.lastIndexOf("\n", s - 1) + 1) + 1, sel = Math.abs(ta.selectionEnd - s);
    $("sb-pos").textContent = "行 " + line + "，列 " + col + (sel ? " (已选择 " + sel + ")" : "");
    $("sb-indent").textContent = "空格: " + (/^\t/m.test(v.slice(0, 20000)) ? "制表符" : "4");
    $("sb-enc").textContent = t.file.bom ? "UTF-8 with BOM" : "UTF-8";
    $("sb-eol").textContent = t.file.eol === "crlf" ? "CRLF" : "LF";
    $("sb-lang").textContent = langName(t.path);
  }
  function toggleWrap() {
    S.wrap = !S.wrap; store.set("wrap", S.wrap);
    for (const t of S.tabs) if (t.input) { t.input.classList.toggle("wrap", S.wrap); t.input.wrap = S.wrap ? "soft" : "off"; t.gutter.classList.toggle("hidden", S.wrap); }
  }
  function gotoLine() {
    const t = activeTab(); if (!t || !t.input) return;
    openQuick(":");
  }
  function restoreTabs() {
    const list = store.get("tabs", []), act = store.get("activeTab", null);
    for (const x of list.slice(0, 20)) if (x && typeof x.path === "string" && x.root < S.roots.length) {
      const id = "f:" + x.root + ":" + x.path;
      if (S.tabs.some((t) => t.id === id)) continue;
      const t = { id, kind: "file", root: x.root, path: x.path, title: baseName(x.path), preview: false, dirty: false };
      S.tabs.push(t); makeEditorShell(t).appendChild(el("div", "ed-msg", "正在打开…"));
      api("files/read?root=" + x.root + "&path=" + encodeURIComponent(x.path)).then((f) => { t.file = f; renderEditor(t); }).catch(() => { closeTab(id, true); });
    }
    S.active = S.tabs.some((t) => t.id === act) ? act : (S.tabs[0] || {}).id || null;
    activateTab(S.active);
  }

  // ---------- search ----------
  const SR = { opts: store.get("searchOpts", { case: false, word: false, regex: false }), seq: 0, collapsed: new Set(), last: null };
  function syncSearchToggles() { for (const k of ["case", "word", "regex"]) { $("search-" + k).classList.toggle("checked", !!SR.opts[k]); $("search-" + k).setAttribute("aria-checked", SR.opts[k] ? "true" : "false"); } }
  let searchTimer;
  function searchSoon(ms) { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, ms === undefined ? 450 : ms); }
  async function runSearch() {
    const q = $("search-q").value;
    const seq = ++SR.seq, box = $("search-results"), msg = $("search-msg");
    if (!q) { box.textContent = ""; msg.textContent = ""; SR.last = null; return; }
    if (!S.roots.length) { msg.textContent = "没有打开的工作区。"; return; }
    msg.textContent = "正在搜索…";
    const qs = "root=" + S.root + "&q=" + encodeURIComponent(q) + (SR.opts.case ? "&case=1" : "") + (SR.opts.word ? "&word=1" : "") + (SR.opts.regex ? "&regex=1" : "") +
      "&include=" + encodeURIComponent($("search-include").value) + "&exclude=" + encodeURIComponent($("search-exclude").value);
    try {
      const r = await api("search?" + qs);
      if (seq !== SR.seq) return;
      SR.last = { q, r }; SR.collapsed.clear(); renderSearch();
    } catch (e) { if (seq === SR.seq) { msg.textContent = e.message; box.textContent = ""; } }
  }
  function renderSearch() {
    const box = $("search-results"), msg = $("search-msg"); box.textContent = "";
    if (!SR.last) return;
    const r = SR.last.r;
    msg.textContent = r.count ? r.results.length + " 个文件中有 " + r.count + " 个结果" + (r.truncated ? "（结果太多，只显示前一部分）" : "") : "未找到结果。";
    for (const f of r.results) {
      const closed = SR.collapsed.has(f.path);
      const row = treeRow({ depth: 0, path: f.path, dir: true, open: !closed, name: baseName(f.path), desc: dirName(f.path), badge: f.matches.length, title: f.path });
      row.classList.add("oc-wr-search-file");
      const lab = row.querySelector(".monaco-icon-label"); lab.classList.add("file-icon"); lab.replaceChild(fileIcon(baseName(f.path), false), lab.firstChild);
      row.onclick = () => { if (closed) SR.collapsed.delete(f.path); else SR.collapsed.add(f.path); renderSearch(); };
      box.appendChild(row);
      if (closed) continue;
      for (const m of f.matches) {
        const mr = el("div", "monaco-list-row"); mr.setAttribute("role", "treeitem");
        const tl = el("div", "monaco-tl-row"); const ind = el("div", "monaco-tl-indent"); ind.style.width = "8px"; const g = el("div", "indent-guide"); g.style.width = "8px"; ind.appendChild(g);
        const tw = el("div", "monaco-tl-twistie"); tw.style.paddingLeft = "8px";
        const ct = el("div", "monaco-tl-contents"); const sm = el("div", "search-match");
        const tx = el("a", "plain match");
        const s2 = m.text, a = Math.max(0, m.col - m.offset), b = a + m.len;
        const lead = a > 40 ? "…" + s2.slice(a - 30, a) : s2.slice(0, a).replace(/^\s+/, "");
        tx.innerHTML = esc(lead) + '<span class="findInFileMatch">' + esc(s2.slice(a, b)) + "</span>" + esc(s2.slice(b, b + 200));
        sm.appendChild(tx); ct.appendChild(sm); tl.append(ind, tw, ct); mr.appendChild(tl); mr.title = f.path + ":" + m.line;
        mr.onclick = () => openFile(S.root, f.path, { line: m.line, col: m.col, len: m.len });
        box.appendChild(mr);
      }
    }
  }
  function initSearch() {
    syncSearchToggles();
    $("search-form").addEventListener("submit", (e) => { e.preventDefault(); searchSoon(0); });
    $("search-q").addEventListener("input", () => searchSoon());
    $("search-q").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); searchSoon(0); } });
    for (const id of ["search-include", "search-exclude"]) { $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); searchSoon(0); } }); $(id).addEventListener("change", () => searchSoon(0)); }
    for (const k of ["case", "word", "regex"]) $("search-" + k).onclick = () => { SR.opts[k] = !SR.opts[k]; store.set("searchOpts", SR.opts); syncSearchToggles(); searchSoon(0); };
    $("search-refresh").onclick = () => searchSoon(0);
    $("search-collapse").onclick = () => { if (SR.last) { for (const f of SR.last.r.results) SR.collapsed.add(f.path); renderSearch(); } };
  }

  // ---------- git ----------
  let gitTimer, gitBusy = false;
  function gitSoon() { clearTimeout(gitTimer); gitTimer = setTimeout(refreshGit, 600); }
  const STATUS_TEXT = { M: "已修改", A: "已添加", D: "已删除", R: "已重命名", C: "冲突", U: "未跟踪", T: "类型已更改" };
  async function refreshGit() {
    if (!S.roots.length || gitBusy) { if (!S.roots.length) renderGit(); return; }
    gitBusy = true;
    try { S.git = await api("git/status?root=" + S.root); }
    catch (e) { S.git = { repo: false, error: e.message }; }
    finally { gitBusy = false; }
    S.gitMap = new Map(S.git.repo ? S.git.files.map((f) => [f.path, f]) : []);
    renderGit(); renderTree();
  }
  function renderGit() {
    const g = S.git, box = $("git-lists"); box.textContent = "";
    const n = g && g.repo ? g.files.length : 0;
    for (const id of ["git-count", "m-git-count"]) { $(id).textContent = n > 99 && id === "m-git-count" ? "99+" : String(n); $(id).parentElement.classList.toggle("hidden", !n); }
    $("sb-branch-text").textContent = g && g.repo ? (g.branch || "HEAD") + (g.ahead ? " ↑" + g.ahead : "") + (g.behind ? " ↓" + g.behind : "") : "—";
    $("git-branch").textContent = g && g.repo ? "分支：" + (g.branch || "(分离的 HEAD)") + (g.ahead || g.behind ? "  ↑" + g.ahead + " ↓" + g.behind : "") : "";
    const canCommit = !!(g && g.repo);
    $("git-commit").disabled = !canCommit; $("git-message").disabled = !canCommit;
    if (!S.roots.length) { box.appendChild(el("div", "oc-wr-empty", "没有打开的工作区。")); return; }
    if (!g) { box.appendChild(el("div", "oc-wr-empty", "正在读取…")); return; }
    if (!g.repo) { box.appendChild(el("div", "oc-wr-empty", g.error || "当前工作区不是 Git 仓库。")); return; }
    const staged = g.files.filter((f) => f.x !== " " && f.x !== "?" && !(f.x === "U" || f.y === "U"));
    const changes = g.files.filter((f) => f.y !== " " || f.x === "?" || f.x === "U" || f.y === "U");
    const section = (title, list, isStaged) => {
      if (!list.length && isStaged) return;
      const head = el("div", "monaco-list-row oc-wr-scm-group"); head.setAttribute("role", "treeitem");
      const tl = el("div", "monaco-tl-row"); tl.appendChild(el("div", "monaco-tl-twistie collapsible codicon codicon-tree-item-expanded"));
      const ct = el("div", "monaco-tl-contents"); const rg = el("div", "resource-group");
      rg.appendChild(el("div", "name", title));
      const acts = el("div", "actions");
      if (isStaged) acts.appendChild(actionBar([actionItem("remove", "全部取消暂存", () => gitOp("unstage", list.map((f) => f.path)))]));
      else if (list.length) acts.appendChild(actionBar([actionItem("add", "暂存所有更改", () => gitOp("stage", list.map((f) => f.path)))]));
      rg.appendChild(acts);
      rg.appendChild(el("div", "monaco-count-badge long", String(list.length)));
      ct.appendChild(rg); tl.appendChild(ct); head.appendChild(tl);
      box.appendChild(head);
      if (!list.length) return;
      for (const f of list) {
        const code = isStaged ? f.x : f.x === "?" ? "U" : f.x === "U" || f.y === "U" ? "C" : f.y;
        const row = el("div", "monaco-list-row oc-wr-scm-resource"); row.setAttribute("role", "treeitem");
        const tl2 = el("div", "monaco-tl-row"); const tw = el("div", "monaco-tl-twistie"); tw.style.paddingLeft = "8px";
        const ct2 = el("div", "monaco-tl-contents"); const res = el("div", "resource");
        const lab = el("div", "monaco-icon-label file-icon git-" + code + (code === "D" ? " strike-through" : ""));
        lab.appendChild(fileIcon(baseName(f.path), false));
        const lc = el("div", "monaco-icon-label-container"), nc = el("span", "monaco-icon-name-container"); nc.appendChild(el("a", "label-name", baseName(f.path))); lc.appendChild(nc);
        const dc = el("span", "monaco-icon-description-container"); dc.appendChild(el("span", "label-description", dirName(f.path) + (f.orig ? " ← " + f.orig : ""))); lc.appendChild(dc);
        lab.appendChild(lc); res.appendChild(lab);
        const ac = el("div", "actions");
        const items = [];
        if (code !== "D") items.push(actionItem("go-to-file", "打开文件", () => openFile(S.root, f.path)));
        items.push(actionItem(isStaged ? "remove" : "add", isStaged ? "取消暂存更改" : "暂存更改", () => gitOp(isStaged ? "unstage" : "stage", [f.path])));
        ac.appendChild(actionBar(items)); res.appendChild(ac);
        res.appendChild(el("div", "decoration-icon oc-wr-deco git-" + code, code));
        ct2.appendChild(res); tl2.append(tw, ct2); row.appendChild(tl2);
        row.title = f.path + " · " + (STATUS_TEXT[code] || code);
        row.onclick = () => { if (code === "D" && !isStaged) openDiff(f.path, false); else openDiff(f.path, isStaged); };
        box.appendChild(row);
      }
    };
    section("暂存的更改", staged, true);
    section("更改", changes, false);
  }
  async function gitOp(op, paths) {
    try { await api("git/" + op, { method: "POST", body: { root: S.root, paths } }); }
    catch (e) { fail(e); }
    refreshGit();
    for (const t of S.tabs) if (t.kind === "diff" && paths.includes(t.path) && t.el && !t.el.classList.contains("hidden")) openDiff(t.path, t.staged);
  }
  async function gitCommit() {
    const msg = $("git-message").value.trim();
    if (!msg) { $("git-message").focus(); toast("请先填写提交说明。", true); return; }
    $("git-commit").disabled = true;
    try {
      const r = await api("git/commit", { method: "POST", body: { root: S.root, message: msg } });
      $("git-message").value = ""; store.set("commitMsg", "");
      status("已提交 " + r.commit + "（" + r.files + " 个文件）");
    } catch (e) { fail(e); }
    finally { $("git-commit").disabled = false; refreshGit(); }
  }
  function initGit() {
    $("git-refresh").onclick = () => refreshGit();
    $("git-commit").onclick = gitCommit; $("git-commit-btn2").onclick = gitCommit;
    $("git-message").value = store.get("commitMsg", "");
    $("git-message").addEventListener("input", () => store.set("commitMsg", $("git-message").value));
    $("git-message").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); gitCommit(); } });
    $("sb-branch").onclick = () => activityClick("git");
    setInterval(() => { if (!document.hidden && !$("main").classList.contains("hidden") && (S.view === "git" || S.mobile === "git")) refreshGit(); }, 15000);
  }

  // ---------- terminal emulator (VT100/xterm subset, no dependencies) ----------
  const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|[\u{1f300}-\u{1f64f}\u{1f900}-\u{1f9ff}\u{20000}-\u{3fffd}]/u;
  const COMBINING = /[\u0300-\u036f\u200b-\u200f\u20d0-\u20ff\ufe00-\ufe0f]/;
  const colorSheet = (() => { try { const s = new CSSStyleSheet(); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; return s; } catch { return null; } })();
  const colorClasses = new Set();
  function colorClass(prefix, hex) {
    const name = prefix + hex.slice(1);
    if (!colorClasses.has(name) && colorSheet) { colorClasses.add(name); try { colorSheet.insertRule("." + name + "{" + (prefix === "x" ? "color" : "background") + ":" + hex + "}"); } catch {} }
    return name;
  }
  function xterm256(n) {
    if (n < 16) return n;
    if (n >= 232) { const v = 8 + (n - 232) * 10; return "#" + [v, v, v].map((x) => x.toString(16).padStart(2, "0")).join(""); }
    n -= 16; const c = [Math.floor(n / 36), Math.floor(n / 6) % 6, n % 6].map((x) => (x ? x * 40 + 55 : 0));
    return "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("");
  }
  class Term {
    constructor(host, onResponse) {
      this.host = host; this.onResponse = onResponse; this.cols = 80; this.rows = 24; this.maxScroll = 5000; this.convertEol = false;
      this.el = el("div", "term"); this.el.tabIndex = -1; host.appendChild(this.el);
      this.reset(true);
    }
    reset(first) {
      this.buf = []; this.cx = 0; this.cy = 0; this.top = 0; this.bottom = this.rows - 1; this.attr = {}; this.cls = ""; this.saved = null; this.alt = null;
      this.state = 0; this.seq = ""; this.autowrap = true; this.appCursor = false; this.bracketed = false; this.cursorOn = true; this.wrapPending = false;
      this.el.textContent = ""; this.rowEls = []; this.dirty = new Set(); this.title = "";
      for (let i = 0; i < this.rows; i++) this.pushLine();
      if (!first) this.schedule();
    }
    blank() { return { c: new Array(this.cols).fill(" "), a: new Array(this.cols).fill("") }; }
    pushLine(line) {
      line = line || this.blank(); this.buf.push(line);
      const d = el("div", "tl"); this.el.appendChild(d); this.rowEls.push(d); this.dirty.add(line);
      if (!this.alt && this.buf.length > this.maxScroll + this.rows) { this.buf.shift(); this.rowEls.shift().remove(); }
    }
    line(y) { return this.buf[this.buf.length - this.rows + y]; }
    lineIndex(y) { return this.buf.length - this.rows + y; }
    touch(y) { const l = this.line(y); if (l) this.dirty.add(l); }
    scrollUp(n) {
      for (let k = 0; k < n; k++) {
        if (this.top === 0 && this.bottom === this.rows - 1 && !this.alt) { this.pushLine(); continue; }
        const ti = this.lineIndex(this.top), bi = this.lineIndex(this.bottom);
        this.buf.splice(ti, 1); const nl = this.blank(); this.buf.splice(bi, 0, nl);
        const re = this.rowEls.splice(ti, 1)[0]; const ref = this.rowEls[bi] || null; this.el.insertBefore(re, ref); this.rowEls.splice(bi, 0, re);
        for (let y = this.top; y <= this.bottom; y++) this.touch(y);
      }
    }
    scrollDown(n) {
      for (let k = 0; k < n; k++) {
        const ti = this.lineIndex(this.top), bi = this.lineIndex(this.bottom);
        this.buf.splice(bi, 1); this.buf.splice(ti, 0, this.blank());
        const re = this.rowEls.splice(bi, 1)[0]; this.el.insertBefore(re, this.rowEls[ti]); this.rowEls.splice(ti, 0, re);
        for (let y = this.top; y <= this.bottom; y++) this.touch(y);
      }
    }
    lf() { this.wrapPending = false; if (this.cy === this.bottom) this.scrollUp(1); else if (this.cy < this.rows - 1) this.cy++; }
    put(ch) {
      if (COMBINING.test(ch)) { const l = this.line(this.cy), x = Math.max(0, this.cx - 1); l.c[x] += ch; this.dirty.add(l); return; }
      const w = WIDE.test(ch) ? 2 : 1;
      if (this.wrapPending || this.cx + w > this.cols) { if (this.autowrap) { this.cx = 0; this.lf(); } else this.cx = this.cols - w; this.wrapPending = false; }
      const l = this.line(this.cy);
      l.c[this.cx] = ch; l.a[this.cx] = this.cls;
      if (w === 2 && this.cx + 1 < this.cols) { l.c[this.cx + 1] = ""; l.a[this.cx + 1] = this.cls; }
      this.dirty.add(l);
      this.cx += w;
      if (this.cx >= this.cols) { this.cx = this.cols; this.wrapPending = true; }
    }
    erase(y, x0, x1) { const l = this.line(y); if (!l) return; for (let x = Math.max(0, x0); x < Math.min(this.cols, x1); x++) { l.c[x] = " "; l.a[x] = this.attr.bg !== undefined ? this.bgOnly() : ""; } this.dirty.add(l); }
    bgOnly() { const b = this.attr.bg; return b === undefined ? "" : typeof b === "number" ? "b" + b : colorClass("y", b); }
    write(data) {
      for (const ch of data) {
        const code = ch.codePointAt(0);
        if (this.state === 0) {
          if (code === 27) { this.state = 1; continue; }
          if (code < 32 || code === 127) { this.control(code); continue; }
          this.put(ch);
        } else if (this.state === 1) {
          if (ch === "[") { this.state = 2; this.seq = ""; }
          else if (ch === "]") { this.state = 3; this.seq = ""; }
          else if (ch === "(" || ch === ")" || ch === "*" || ch === "+" || ch === "#" || ch === "%") this.state = 4;
          else if (ch === "P" || ch === "_" || ch === "^" || ch === "X") { this.state = 5; }
          else { this.escape(ch); this.state = 0; }
        } else if (this.state === 2) {
          if (code >= 0x40 && code <= 0x7e) { this.csi(this.seq, ch); this.state = 0; }
          else if (this.seq.length < 64) this.seq += ch; else this.state = 0;
        } else if (this.state === 3) {
          if (code === 7) { this.osc(this.seq); this.state = 0; }
          else if (code === 27) this.state = 6;
          else if (this.seq.length < 4096) this.seq += ch;
        } else if (this.state === 6) { this.osc(this.seq); this.state = ch === "\\" ? 0 : 0; }
        else if (this.state === 4) this.state = 0;
        else if (this.state === 5) { if (code === 27) this.state = 7; else if (code === 7) this.state = 0; }
        else if (this.state === 7) this.state = 0;
      }
      this.schedule();
    }
    control(code) {
      if (code === 10 || code === 11 || code === 12) { if (this.convertEol) this.cx = 0; this.lf(); }
      else if (code === 13) { this.cx = 0; this.wrapPending = false; }
      else if (code === 8) { if (this.cx > 0) this.cx = Math.min(this.cx, this.cols) - 1; this.wrapPending = false; }
      else if (code === 9) { this.cx = Math.min(this.cols - 1, (Math.floor(this.cx / 8) + 1) * 8); }
      else if (code === 7) { /* bell */ }
    }
    escape(ch) {
      if (ch === "7") this.saved = { cx: this.cx, cy: this.cy, attr: { ...this.attr }, cls: this.cls };
      else if (ch === "8") { if (this.saved) { this.cx = this.saved.cx; this.cy = this.saved.cy; this.attr = { ...this.saved.attr }; this.cls = this.saved.cls; } }
      else if (ch === "M") { if (this.cy === this.top) this.scrollDown(1); else if (this.cy > 0) this.cy--; }
      else if (ch === "D") this.lf();
      else if (ch === "E") { this.cx = 0; this.lf(); }
      else if (ch === "c") this.reset();
    }
    osc(s) { const m = /^([02]);(.*)$/s.exec(s); if (m) { this.title = m[2].slice(0, 200); if (this.onTitle) this.onTitle(this.title); } }
    csi(seq, f) {
      const priv = /^[?>=!]/.test(seq) ? seq[0] : "";
      const ps = (priv ? seq.slice(1) : seq).split(";").map((x) => (x === "" ? NaN : parseInt(x, 10)));
      const p = (i, d) => (Number.isFinite(ps[i]) && ps[i] > 0 ? ps[i] : d);
      const clampY = () => { this.cy = Math.max(0, Math.min(this.rows - 1, this.cy)); this.cx = Math.max(0, Math.min(this.cols - 1, this.cx)); this.wrapPending = false; };
      switch (f) {
        case "A": this.cy -= p(0, 1); if (this.cy < this.top && this.cy + p(0, 1) >= this.top) this.cy = Math.max(this.top, this.cy); clampY(); break;
        case "B": case "e": this.cy += p(0, 1); clampY(); break;
        case "C": case "a": this.cx = Math.min(this.cols - 1, this.cx + p(0, 1)); this.wrapPending = false; break;
        case "D": this.cx = Math.max(0, Math.min(this.cx, this.cols - 1) - p(0, 1)); this.wrapPending = false; break;
        case "E": this.cx = 0; this.cy += p(0, 1); clampY(); break;
        case "F": this.cx = 0; this.cy -= p(0, 1); clampY(); break;
        case "G": case "`": this.cx = p(0, 1) - 1; clampY(); break;
        case "d": this.cy = p(0, 1) - 1; clampY(); break;
        case "H": case "f": this.cy = p(0, 1) - 1; this.cx = p(1, 1) - 1; clampY(); break;
        case "J": {
          const m = Number.isFinite(ps[0]) ? ps[0] : 0;
          if (m === 0) { this.erase(this.cy, this.cx, this.cols); for (let y = this.cy + 1; y < this.rows; y++) this.erase(y, 0, this.cols); }
          else if (m === 1) { this.erase(this.cy, 0, this.cx + 1); for (let y = 0; y < this.cy; y++) this.erase(y, 0, this.cols); }
          else if (m === 2) { for (let y = 0; y < this.rows; y++) this.erase(y, 0, this.cols); }
          else if (m === 3 && !this.alt) { const n = this.buf.length - this.rows; if (n > 0) { this.buf.splice(0, n); this.rowEls.splice(0, n).forEach((e) => e.remove()); } }
          break;
        }
        case "K": { const m = Number.isFinite(ps[0]) ? ps[0] : 0; if (m === 0) this.erase(this.cy, this.cx, this.cols); else if (m === 1) this.erase(this.cy, 0, this.cx + 1); else this.erase(this.cy, 0, this.cols); break; }
        case "X": this.erase(this.cy, this.cx, this.cx + p(0, 1)); break;
        case "P": { const l = this.line(this.cy), n = Math.min(p(0, 1), this.cols - this.cx); l.c.splice(this.cx, n); l.a.splice(this.cx, n); for (let i = 0; i < n; i++) { l.c.push(" "); l.a.push(""); } this.dirty.add(l); break; }
        case "@": { const l = this.line(this.cy), n = Math.min(p(0, 1), this.cols - this.cx); for (let i = 0; i < n; i++) { l.c.splice(this.cx, 0, " "); l.a.splice(this.cx, 0, ""); } l.c.length = this.cols; l.a.length = this.cols; this.dirty.add(l); break; }
        case "L": if (this.cy >= this.top && this.cy <= this.bottom) { const t = this.top; this.top = this.cy; this.scrollDown(p(0, 1)); this.top = t; } break;
        case "M": if (this.cy >= this.top && this.cy <= this.bottom) { const t = this.top; this.top = this.cy; this.scrollUp(Math.min(p(0, 1), this.bottom - this.cy + 1)); this.top = t; } break;
        case "S": if (!priv) this.scrollUp(p(0, 1)); break;
        case "T": if (!priv) this.scrollDown(p(0, 1)); break;
        case "r": this.top = Math.max(0, p(0, 1) - 1); this.bottom = Math.min(this.rows - 1, p(1, this.rows) - 1); if (this.top >= this.bottom) { this.top = 0; this.bottom = this.rows - 1; } this.cx = 0; this.cy = 0; break;
        case "s": this.saved = { cx: this.cx, cy: this.cy, attr: { ...this.attr }, cls: this.cls }; break;
        case "u": if (this.saved) { this.cx = this.saved.cx; this.cy = this.saved.cy; } break;
        case "m": this.sgr(ps); break;
        case "n": if (ps[0] === 6) this.onResponse("\x1b[" + (this.cy + 1) + ";" + (Math.min(this.cx, this.cols - 1) + 1) + "R"); else if (ps[0] === 5) this.onResponse("\x1b[0n"); break;
        case "c": if (priv === ">") this.onResponse("\x1b[>0;10;0c"); else if (!priv) this.onResponse("\x1b[?1;2c"); break;
        case "h": case "l": if (priv === "?") for (const m of ps) this.mode(m, f === "h"); break;
        case "t": break;
      }
    }
    mode(m, on) {
      if (m === 1) this.appCursor = on;
      else if (m === 7) this.autowrap = on;
      else if (m === 25) this.cursorOn = on;
      else if (m === 2004) this.bracketed = on;
      else if (m === 1049 || m === 47 || m === 1047) {
        if (on && !this.alt) {
          this.alt = { buf: this.buf, rowEls: this.rowEls, cx: this.cx, cy: this.cy };
          this.buf = []; this.rowEls = []; this.el.textContent = "";
          for (let i = 0; i < this.rows; i++) this.pushLine();
          this.cx = 0; this.cy = 0;
        } else if (!on && this.alt) {
          const a = this.alt; this.alt = null; this.el.textContent = "";
          this.buf = a.buf; this.rowEls = a.rowEls; for (const r of this.rowEls) this.el.appendChild(r);
          this.cx = a.cx; this.cy = a.cy; for (const l of this.buf.slice(-this.rows)) this.dirty.add(l);
        }
        this.top = 0; this.bottom = this.rows - 1;
      }
    }
    sgr(ps) {
      if (!ps.length || (ps.length === 1 && !Number.isFinite(ps[0]))) ps = [0];
      const a = this.attr;
      for (let i = 0; i < ps.length; i++) {
        const n = Number.isFinite(ps[i]) ? ps[i] : 0;
        if (n === 0) { for (const k of Object.keys(a)) delete a[k]; }
        else if (n === 1) a.b = 1; else if (n === 2) a.d = 1; else if (n === 3) a.i = 1; else if (n === 4) a.u = 1; else if (n === 7) a.inv = 1; else if (n === 9) a.s = 1;
        else if (n === 22) { delete a.b; delete a.d; } else if (n === 23) delete a.i; else if (n === 24) delete a.u; else if (n === 27) delete a.inv; else if (n === 29) delete a.s;
        else if (n >= 30 && n <= 37) a.fg = n - 30; else if (n >= 90 && n <= 97) a.fg = n - 82; else if (n === 39) delete a.fg;
        else if (n >= 40 && n <= 47) a.bg = n - 40; else if (n >= 100 && n <= 107) a.bg = n - 92; else if (n === 49) delete a.bg;
        else if (n === 38 || n === 48) {
          let v;
          if (ps[i + 1] === 5) { v = xterm256(ps[i + 2] | 0); i += 2; }
          else if (ps[i + 1] === 2) { v = "#" + [ps[i + 2], ps[i + 3], ps[i + 4]].map((x) => Math.max(0, Math.min(255, x | 0)).toString(16).padStart(2, "0")).join(""); i += 4; }
          if (v !== undefined) a[n === 38 ? "fg" : "bg"] = v;
        }
      }
      const cls = [];
      let fg = a.fg, bg = a.bg;
      if (a.inv) { const t = fg; fg = bg; bg = t; if (fg === undefined) cls.push("fbg"); if (bg === undefined) cls.push("bfg"); }
      if (fg !== undefined) cls.push(typeof fg === "number" ? "f" + (a.b && fg < 8 ? fg + 8 : fg) : colorClass("x", fg));
      if (bg !== undefined) cls.push(typeof bg === "number" ? "b" + bg : colorClass("y", bg));
      if (a.b) cls.push("tb"); if (a.d) cls.push("td"); if (a.i) cls.push("ti"); if (a.u) cls.push("tu"); if (a.s) cls.push("ts");
      this.cls = cls.join(" ");
    }
    schedule() { if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; this.render(); }); }
    render() {
      const atBottom = this.el.scrollHeight - this.el.scrollTop - this.el.clientHeight < 30 || this.forceBottom;
      const curLine = this.cursorOn ? this.line(this.cy) : null;
      if (this.lastCur && this.lastCur !== curLine) this.dirty.add(this.lastCur);
      if (curLine) this.dirty.add(curLine);
      this.lastCur = curLine;
      if (this.dirty.size) {
        const idx = new Map(); this.buf.forEach((l, i) => { if (this.dirty.has(l)) idx.set(l, i); });
        for (const [l, i] of idx) { const r = this.rowEls[i]; if (r) r.innerHTML = this.lineHtml(l, l === curLine ? Math.min(this.cx, this.cols - 1) : -1); }
        this.dirty.clear();
      }
      if (atBottom) { this.el.scrollTop = this.el.scrollHeight; this.forceBottom = false; }
    }
    lineHtml(l, cur) {
      let out = "", run = "", runCls = null;
      const flush = () => { if (run) out += runCls ? '<span class="' + runCls + '">' + esc(run) + "</span>" : esc(run); run = ""; };
      let end = l.c.length; while (end > 0 && l.c[end - 1] === " " && !l.a[end - 1] && end - 1 !== cur) end--;
      for (let x = 0; x < Math.max(end, cur + 1); x++) {
        const ch = l.c[x] === undefined ? " " : l.c[x]; if (ch === "") continue;
        const cls = l.a[x] || "";
        if (x === cur) { flush(); out += '<span class="cur ' + cls + '">' + esc(ch) + "</span>"; runCls = null; continue; }
        if (cls !== runCls) { flush(); runCls = cls; }
        run += ch;
      }
      flush();
      return out || "\u200b";
    }
    resize(cols, rows) {
      cols = Math.max(20, Math.min(400, cols | 0)); rows = Math.max(5, Math.min(200, rows | 0));
      if (cols === this.cols && rows === this.rows) return false;
      for (const l of this.buf.concat(this.alt ? this.alt.buf : [])) { while (l.c.length < cols) { l.c.push(" "); l.a.push(""); } if (l.c.length > cols) { l.c.length = cols; l.a.length = cols; } this.dirty.add(l); }
      let oldRows = this.rows; this.cols = cols;
      if (rows > oldRows) {
        // 变高：先把滚动区里的行拉回屏幕，不够再在底部补空行
        const delta = rows - oldRows, pulled = Math.min(delta, this.buf.length - oldRows);
        this.cy += pulled; this.rows = rows;
        for (let i = 0; i < delta - pulled; i++) this.pushLine();
      } else if (rows < oldRows) {
        // 变矮：先去掉光标下面的空行，剩下的让顶部的行进入滚动区
        let d = oldRows - rows;
        const blank = (l) => l.c.every((c) => c === " " || c === "") && l.a.every((a) => !a);
        while (d > 0 && this.cy < oldRows - 1 && blank(this.buf[this.buf.length - 1])) { this.buf.pop(); this.rowEls.pop().remove(); d--; oldRows--; }
        this.cy = Math.max(0, this.cy - d); this.rows = rows;
      }
      this.cy = Math.min(this.cy, rows - 1); this.cx = Math.min(this.cx, cols); this.top = 0; this.bottom = rows - 1;
      for (const l of this.buf.slice(-rows)) this.dirty.add(l);
      this.schedule();
      return true;
    }
    measure() {
      const probe = el("span", "", "WWWWWWWWWW"); probe.style.visibility = "hidden"; probe.style.position = "absolute"; this.el.appendChild(probe);
      const r = probe.getBoundingClientRect(); probe.remove();
      return { w: r.width / 10 || 7.8, h: r.height || 16 };
    }
    fit() {
      if (!this.el.isConnected || !this.el.clientWidth) return false;
      const m = this.measure();
      const cols = Math.floor((this.el.clientWidth - 12 - 12) / m.w), rows = Math.floor((this.el.clientHeight - 8) / m.h);
      return this.resize(cols, rows);
    }
  }

  // ---------- terminal panel (server-side shell over SSE + HTTP POST) ----------
  const KEYMAP = { Enter: "\r", Backspace: "\x7f", Tab: "\t", Escape: "\x1b", Delete: "\x1b[3~", Insert: "\x1b[2~", PageUp: "\x1b[5~", PageDown: "\x1b[6~", F1: "\x1bOP", F2: "\x1bOQ", F3: "\x1bOR", F4: "\x1bOS", F5: "\x1b[15~", F6: "\x1b[17~", F7: "\x1b[18~", F8: "\x1b[19~", F9: "\x1b[20~", F10: "\x1b[21~", F11: "\x1b[23~", F12: "\x1b[24~" };
  const TERM = {
    list: [], active: null, shell: "",
    byId(id) { return this.list.find((t) => t.id === id); },
    fitAll() { syncTerminalStream(); const t = this.byId(this.active); if (t && terminalVisible(t)) t.fit(); },
    renderSelect() {
      const sel = $("term-select"); sel.textContent = "";
      for (const t of this.list) { const o = el("option", "", t.name + (t.exited ? "（已退出）" : "")); o.value = t.id; sel.appendChild(o); }
      sel.value = this.active || ""; $("term-select-item").classList.toggle("hidden", this.list.length < 2 || PANEL.which !== "terminal");
      $("term-empty").classList.toggle("hidden", this.list.length > 0);
      const a = this.byId(this.active);
      $("sb-term").innerHTML = ICO.term; $("sb-term").appendChild(el("span", "", a ? a.name + (a.pty ? "" : "（管道）") : this.shell || "终端"));
    },
    show(id) {
      this.active = id;
      for (const t of this.list) t.wrap.classList.toggle("hidden", t.id !== id);
      this.renderSelect();
      syncTerminalStream();
      const t = this.byId(id); if (t) requestAnimationFrame(() => { if (terminalVisible(t)) { t.fit(); t.focus(); } });
    }
  };
  function attachTerminal(info) {
    if (TERM.byId(info.id)) return TERM.byId(info.id);
    const wrap = el("div", "term-wrap hidden");
    $("term-host").appendChild(wrap);
    const t = { id: info.id, name: info.name, pty: info.pty, exited: info.exited, wrap, lastSeq: 0, es: null, retry: 0, sendQ: Promise.resolve(), pending: "", timer: null };
    const term = new Term(wrap, (resp) => sendInput(t, resp));
    t.term = term;
    term.convertEol = !info.pty;
    const ime = el("textarea", "term-ime"); ime.setAttribute("autocapitalize", "off"); ime.setAttribute("autocorrect", "off"); ime.spellcheck = false; ime.setAttribute("aria-label", "终端输入");
    wrap.appendChild(ime);
    t.focus = () => { if (t.pty) ime.focus({ preventScroll: true }); else t.lineInput && t.lineInput.focus({ preventScroll: true }); };
    term.el.addEventListener("mouseup", () => { if (!String(window.getSelection() || "")) t.focus(); });
    term.el.addEventListener("click", () => { if (!String(window.getSelection() || "")) t.focus(); });
    ime.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && (e.key === "C" || e.key === "c")) { e.preventDefault(); copyText(String(window.getSelection() || "")); return; }
      if (mod && !e.shiftKey && (e.key === "c" || e.key === "C") && String(window.getSelection() || "")) return; // 有选中文本时 Ctrl+C = 复制
      if (mod && (e.key === "v" || e.key === "V")) return; // 交给 paste 事件
      if (isGlobalShortcut(e)) return;
      let s = KEYMAP[e.key];
      if (e.key.startsWith("Arrow")) s = (t.term.appCursor ? "\x1bO" : "\x1b[") + { ArrowUp: "A", ArrowDown: "B", ArrowRight: "C", ArrowLeft: "D" }[e.key];
      else if (e.key === "Home") s = t.term.appCursor ? "\x1bOH" : "\x1b[H";
      else if (e.key === "End") s = t.term.appCursor ? "\x1bOF" : "\x1b[F";
      else if (e.ctrlKey && !e.altKey && e.key.length === 1) {
        const c = e.key.toUpperCase().charCodeAt(0);
        if (c >= 64 && c <= 95) s = String.fromCharCode(c - 64); else if (e.key === " ") s = "\x00"; else if (e.key === "/") s = "\x1f";
      } else if (e.altKey && e.key.length === 1) s = "\x1b" + e.key;
      if (e.shiftKey && e.key === "Tab") s = "\x1b[Z";
      if (s !== undefined) { e.preventDefault(); sendInput(t, s); }
    });
    ime.addEventListener("input", (e) => { if (e.isComposing) return; if (ime.value) { sendInput(t, ime.value); ime.value = ""; } });
    ime.addEventListener("compositionend", () => { if (ime.value) { sendInput(t, ime.value); ime.value = ""; } });
    wrap.addEventListener("paste", (e) => { const text = (e.clipboardData || window.clipboardData).getData("text"); if (!text) return; e.preventDefault(); if (t.pty) sendInput(t, t.term.bracketed ? "\x1b[200~" + text + "\x1b[201~" : text.replace(/\r?\n/g, "\r")); else if (t.lineInput) t.lineInput.value += text; });
    // 手机：常用按键
    const keys = el("div", "term-keys");
    for (const [label, seq] of [["Esc", "\x1b"], ["Tab", "\t"], ["Ctrl+C", "\x03"], ["↑", "\x1b[A"], ["↓", "\x1b[B"], ["←", "\x1b[D"], ["→", "\x1b[C"], ["Ctrl+D", "\x04"], ["Ctrl+L", "\x0c"], ["Ctrl+Z", "\x1a"], ["|", "|"], ["~", "~"], ["/", "/"], ["-", "-"]]) {
      const b = el("button", "", label); b.type = "button";
      b.onclick = () => { if (!t.pty && t.lineInput && seq.length === 1 && seq >= " ") { t.lineInput.value += seq; t.lineInput.focus(); return; } sendInput(t, seq); if (t.pty) ime.focus({ preventScroll: true }); };
      keys.appendChild(b);
    }
    wrap.appendChild(keys);
    if (!info.pty) {
      // 管道模式：没有伪终端就没有回显和行编辑，用一行输入框
      const line = el("form", "term-line"); const input = el("input"); input.type = "text"; input.placeholder = "输入命令，回车执行（管道模式）"; input.title = "管道模式：没有伪终端，交互式程序（vim、top 等）可能显示不全"; input.spellcheck = false; input.autocapitalize = "off"; input.setAttribute("enterkeyhint", "send");
      const hist = []; let hi = 0; const localEcho = !/bash|zsh|^sh/.test(info.shell || ""); // bash -i 在管道里自己会回显命令
      input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowUp" && hist.length) { e.preventDefault(); hi = Math.max(0, hi - 1); input.value = hist[hi] || ""; }
        else if (e.key === "ArrowDown" && hist.length) { e.preventDefault(); hi = Math.min(hist.length, hi + 1); input.value = hist[hi] || ""; }
        else if (e.ctrlKey && (e.key === "c" || e.key === "C") && !String(window.getSelection() || "")) { e.preventDefault(); sendInput(t, "\x03"); }
      });
      line.addEventListener("submit", (e) => { e.preventDefault(); const v = input.value; input.value = ""; if (v) { hist.push(v); hi = hist.length; } if (localEcho) term.write(v + "\n"); sendInput(t, v + "\n"); });
      const go = el("button", "small primary", "执行"); go.type = "submit";
      line.append(input, go); wrap.appendChild(line); t.lineInput = input;
    }
    term.onTitle = () => {};
    t.fit = () => { if (term.fit() && t.pty && !t.exited) { clearTimeout(t.rt); t.rt = setTimeout(() => api("terminals/" + t.id + "/resize", { method: "POST", body: { cols: term.cols, rows: term.rows } }).catch(() => {}), 150); } };
    TERM.list.push(t);
    return t;
  }
  function sendInput(t, data) {
    if (t.exited) return;
    t.pending += data;
    if (t.timer) return;
    t.timer = setTimeout(() => {
      const chunk = t.pending; t.pending = ""; t.timer = null;
      t.sendQ = t.sendQ.then(() => api("terminals/" + t.id + "/input", { method: "POST", body: { data: chunk } })).catch((e) => { if (e.status === 404 || e.status === 409) markExited(t); else fail(e); });
    }, 8);
  }
  function markExited(t, code) {
    if (t.exited) return;
    t.exited = true;
    t.term.write("\r\n\x1b[2m[进程已退出" + (code !== undefined && code !== null ? "，代码 " + code : "") + "]\x1b[0m\r\n");
    TERM.renderSelect();
  }
  // Hidden terminals stay alive on the server. Release their HTTP/1.1 connection slots;
  // since/reset below replays the retained output when this terminal becomes visible again.
  function terminalVisible(t) {
    return !!window.EventSource && !document.hidden && permHas("terminal") && !$("main").classList.contains("hidden") &&
      TERM.byId(TERM.active) === t && t.wrap.getClientRects().length > 0;
  }
  function detachTerminal(t) {
    clearTimeout(t.retryTimer); t.retryTimer = null;
    if (t.es) { t.es.close(); t.es = null; }
  }
  function syncTerminalStream() {
    for (const t of TERM.list) {
      if (!terminalVisible(t)) detachTerminal(t);
      else if (!t.es && !t.finished && !t.retryTimer) connectTerminal(t);
    }
  }
  function connectTerminal(t) {
    if (t.es || t.finished || !terminalVisible(t)) return;
    const es = new EventSource("api/terminals/" + t.id + "/stream" + (t.lastSeq ? "?since=" + t.lastSeq : ""));
    t.es = es;
    es.addEventListener("hello", () => { if (t.es === es) t.retry = 0; });
    es.addEventListener("reset", () => { if (t.es !== es) return; t.term.reset(); t.lastSeq = 0; });
    es.addEventListener("data", (ev) => { if (t.es !== es) return; const seq = Number(ev.lastEventId) || 0; if (seq && seq <= t.lastSeq) return; if (seq) t.lastSeq = seq; try { t.term.write(JSON.parse(ev.data)); } catch {} });
    es.addEventListener("exit", (ev) => { if (t.es !== es) return; let code; try { code = JSON.parse(ev.data).code; } catch {} t.finished = true; markExited(t, code); detachTerminal(t); });
    es.addEventListener("auth", () => { if (t.es === es) showLogin(); });
    es.onerror = () => {
      if (t.es !== es) return;
      es.close(); t.es = null;
      if (t.finished || !terminalVisible(t)) return;
      const delay = Math.min(15000, 800 * Math.pow(2, t.retry++));
      const retry = t.retryTimer = setTimeout(async () => {
        try {
          const list = await api("terminals");
          if (retry !== t.retryTimer) return;
          if (!list.terminals.some((x) => x.id === t.id)) { t.finished = true; markExited(t); return; }
        } catch (e) { if (e.status === 401 || e.status === 403) return; }
        finally { if (t.retryTimer === retry) t.retryTimer = null; }
        connectTerminal(t);
      }, delay);
    };
  }
  async function newTerminal() {
    const owner = S.me;
    if (!owner || !permHas("terminal")) return;
    if (!S.roots.length) { toast("没有打开的工作区，不能开终端（终端只在工作区根目录里启动）。", true); return; }
    try {
      const info = await api("terminals", { method: "POST", body: { root: S.root, cols: 100, rows: 30 } });
      if (owner !== S.me || !permHas("terminal")) return;
      const t = attachTerminal(info); TERM.show(t.id);
      if (isPhone()) setMobile("terminal"); else { togglePanel(true); showPanel("terminal"); }
    } catch (e) { fail(e); }
  }
  async function killTerminal(id) {
    const t = TERM.byId(id || TERM.active); if (!t) return;
    try { await api("terminals/" + t.id + "/kill", { method: "POST", body: {} }); } catch (e) { if (e.status !== 404) fail(e); }
    detachTerminal(t);
    t.wrap.remove(); TERM.list.splice(TERM.list.indexOf(t), 1);
    TERM.show((TERM.list.at(-1) || {}).id || null);
  }
  async function loadTerminals() {
    const owner = S.me;
    try {
      const r = await api("terminals");
      if (!owner || S.me !== owner || !permHas("terminal")) return;
      TERM.shell = r.shell || "";
      for (const info of r.terminals) attachTerminal(info);
      if (r.terminals.length) TERM.show(TERM.active && TERM.byId(TERM.active) ? TERM.active : r.terminals.at(-1).id); else TERM.renderSelect();
    } catch (e) { if (!e.silent) outputLocal("读取终端列表失败：" + e.message); }
  }
  function ensureTerminal() { if (!TERM.list.length && S.roots.length) newTerminal(); else if (TERM.active) TERM.show(TERM.active); }

  // ---------- panel + output ----------
  const PANEL = { which: "terminal", seq: 0, timer: null, local: [] };
  function showPanel(which) {
    PANEL.which = which;
    // webui-dock-20261124：面板里的窗口可能在别处，只在它所在的地方切换（标题栏按钮跟着面板当前的窗口）
    if (DOCK.shown) dockActivate(which, dockMovedAway(which)); else {
      for (const k of ["terminal", "output", "problems", "debug", "ports"]) $("panel-" + k).classList.toggle("hidden", which !== k);
      if ($("panel-title-text") && DOCK_ITEMS[which]) $("panel-title-text").textContent = DOCK_ITEMS[which].title;
    }
    if (which === "problems") renderProblems();
    if (which === "debug") { pollDebug(true); setTimeout(() => { const o = $("debug-out"); if (o) o.scrollTop = o.scrollHeight; if (!isPhone()) $("debug-input").focus(); }, 0); }
    if (which === "output") pollOutput();
    requestAnimationFrame(() => TERM.fitAll());
  }
  function outputLocal(text) { appendOutput([{ at: Date.now(), text: "[网页] " + text }]); }
  function appendOutput(lines) {
    const box = $("panel-output"); if (!box) return;
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
    const frag = document.createDocumentFragment();
    for (const l of lines) frag.appendChild(document.createTextNode(l.text + "\n"));
    box.appendChild(frag);
    while (box.childNodes.length > 4000) box.removeChild(box.firstChild);
    if (atBottom) box.scrollTop = box.scrollHeight;
  }
  async function pollOutput() {
    clearTimeout(PANEL.timer);
    if (document.hidden || $("main").classList.contains("hidden") || !permHas("ide.run")) return;
    try { const r = await api("output?since=" + PANEL.seq); if (r.lines.length) appendOutput(r.lines); PANEL.seq = r.seq; } catch {}
    if (PANEL.which === "output" && !$("center").classList.contains("no-panel")) PANEL.timer = setTimeout(pollOutput, 2000);
  }
  function initPanel() {
    // Also catch a detached/docked terminal becoming invisible without a panel click.
    if (window.ResizeObserver) new ResizeObserver(() => TERM.fitAll()).observe($("panel-terminal"));
    for (const b of document.querySelectorAll("#panel-tabs .action-item")) b.onclick = () => showPanel(b.dataset.panel);
    $("term-new").onclick = newTerminal;
    $("term-kill").onclick = () => killTerminal();
    $("term-select").onchange = () => TERM.show($("term-select").value);
    $("output-clear").onclick = () => { $("panel-output").textContent = ""; };
    if ($("panel-close")) $("panel-close").onclick = () => togglePanel(false);
    if ($("panel-max")) $("panel-max").onclick = () => { const m = $("center").classList.toggle("max-panel"); $("panel-max").className = "action-label codicon codicon-chevron-" + (m ? "down" : "up"); $("panel-max").title = m ? "恢复面板大小" : "最大化面板大小"; requestAnimationFrame(() => TERM.fitAll()); };
    if ($("panel-actions")) {
      const more = actionItem("toolbar-more", "视图和更多操作...", (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const cur = (DOCK.shown && DOCK.shown.active.panel) || PANEL.which;
        const ids = (DOCK.shown && DOCK.shown.parts.panel) || ["problems", "output", "debug", "terminal", "ports"];
        const items = ids.filter((id) => DOCK_ITEMS[id]).map((id) => ({ close: true, label: DOCK_ITEMS[id].title, checked: cur === id, run: () => DOCK_ITEMS[id].show() }));
        if (items.length) items.push("-");
        items.push(
          { label: $("center").classList.contains("max-panel") ? "恢复面板大小" : "最大化面板大小", run: () => $("panel-max") && $("panel-max").click() },
          { label: "隐藏面板", key: K("Ctrl+J"), run: () => togglePanel(false) }
        );
        showMenu(r.left, r.bottom + 2, items, e.currentTarget);
      });
      $("panel-actions").appendChild(more);
    }
    $("sb-term").onclick = () => { togglePanel(true); showPanel("terminal"); ensureTerminal(); };
    if (window.ResizeObserver) new ResizeObserver(() => TERM.fitAll()).observe($("term-host"));
    window.addEventListener("resize", () => TERM.fitAll());
  }

  // ---------- chat (right side): shared chat history, live stream, approvals, model picker ----------
  function onChatShown() {
    if (!S.me || document.hidden || !permHas("chat.view") || !chatVisible()) return;
    loadChats();
    if (S.chatKey && !CONN.es && CONN.key !== S.chatKey) openChat(S.chatKey);
    loadWorkbench();
  }
  const chatVisible = () => !$("main").classList.contains("hidden") && (isPhone() ? S.mobile === "chat" : DOCK.shown ? dockVisible("chat") : !$("workbench").classList.contains("no-chat"));
  let chatsLoading = null;
  async function loadChats() {
    const owner = S.me;
    if (!owner || chatsLoading === owner || !permHas("chat.view")) return;
    chatsLoading = owner;
    try {
      const data = await api("sessions");
      if (S.me !== owner) return;
      const sig = JSON.stringify(data);
      if (sig === S.chatsSig && S.chatKey === S.chatsSigKey) { refreshPending(); return; }
      S.chatsSig = sig; S.chatsSigKey = S.chatKey;
      S.chats = data.chats || []; S.chatSync = data.syncEnabled; S.chatGroups = data.groups || null; S.chatSource = data.source || "hub"; renderComposerChips();
      if (data.workspaceName) $("explorer-root-name").textContent = data.workspaceName;
      if (!$("chat-list").classList.contains("hidden")) renderChatList();
      // webui-live-fix r5：当前对话暂时不在列表里（电脑上的索引还没落盘、刚换了标识）不等于被删了 —— 先问一下这个对话本身，只有真的不存在才退出
      if (S.chatKey && CONN.key !== S.chatKey && !S.chats.some((c) => c.key === S.chatKey)) verifyCurrentChat(S.chatKey);
      // Never auto-select the newest active desktop chat. Only a confirmed create response selects a session.
      if (!S.chatKey && !S.chatPicked) { const run = S.chats.find((c) => c.own && c.status === "running"); S.chatPicked = true; if (run) openChat(run.key); }
      if (!S.chatKey) renderChatList();
      refreshPending(true);
    } catch (e) { fail(e); }
    finally { if (chatsLoading === owner) chatsLoading = null; }
  }
  function verifyCurrentChat(key) {
    const t = Date.now();
    if (S.verifyKey === key && t - S.verifyAt < 6000) return;
    S.verifyKey = key; S.verifyAt = t;
    api("sessions/" + key).then(() => {}).catch((e) => { if (S.chatKey === key && e.status === 404) followOrDrop(key, e.data && e.data.replacedBy); });
  }
  // 对话标识换了就跟到新标识（界面停在聊天里）；真的没了才回到列表
  function followOrDrop(key, replacedBy) {
    if (S.chatKey !== key) return;
    if (replacedBy && /^[a-f0-9]{64}$/.test(replacedBy)) { openChat(replacedBy, { keep: true }); return; }
    toast("这个对话已被删除。", true); switchComposer(null, true); stopStream(); S.chatKey = null; store.set("chatKey", null); renderChatEmpty();
  }
  function refreshPending(force) {
    if (!permHas("chat.view") || !S.me) return;
    api("approvals").then((v) => {
      const keys = new Set(((v && v.items) || []).map((i) => i.key).filter(Boolean));
      const ks = [...keys].sort().join(","); if (!force && ks === S.pendingSig) { updatePendingPill(); return; } S.pendingSig = ks;
      S.pendingKeys = keys; updatePendingPill();
      const n = keys.size; for (const id of ["m-chat-count", "m-chat-count2"]) { $(id).textContent = String(n); $(id).parentElement.classList.toggle("hidden", !n); }
      if (!$("chat-list").classList.contains("hidden")) renderChatList();
    }).catch(() => {});
  }
  function renderChatList() {
    const list = $("chat-list"); list.textContent = "";
    const inlineMode = !S.chatKey;
    list.classList.toggle("oc-wr-inline", inlineMode);
    if (inlineMode) {
      // 电脑上没打开对话时：列表顶部一行工具栏（＋ 新对话 / 搜索 / 刷新），下面按工作区分组
      const tb = el("div", "oc-wr-sessions-toolbar");
      tb.appendChild(actionBar([actionItem("add", "新建聊天", () => { $("composer-input").focus(); })]));
      const sp = el("span", "oc-wr-flex"); tb.appendChild(sp);
      const filt = el("input", "oc-wr-sessions-filter" + (S.chatFilterOpen ? "" : " hidden")); filt.placeholder = "筛选对话"; filt.value = S.chatFilter || ""; filt.oninput = () => { S.chatFilter = filt.value; renderChatList(); const f = $("chat-list").querySelector(".oc-wr-sessions-filter"); if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); } };
      tb.appendChild(filt);
      tb.appendChild(actionBar([actionItem("search", "搜索对话", () => { S.chatFilterOpen = !S.chatFilterOpen; if (!S.chatFilterOpen) S.chatFilter = ""; renderChatList(); const f = $("chat-list").querySelector(".oc-wr-sessions-filter"); if (f && S.chatFilterOpen) f.focus(); }), actionItem("refresh", "刷新", () => loadChats())]));
      list.appendChild(tb);
    } else {
      const head = el("div", "oc-wr-sessions-head");
      head.appendChild(el("span", "oc-wr-sessions-head-label", "聊天记录"));
      const close = el("a", "action-label codicon codicon-close"); close.setAttribute("role", "button"); close.title = "关闭"; close.onclick = () => toggleChatList(false);
      head.appendChild(close); list.appendChild(head);
    }
    if (S.chatSync === false && S.chatSource !== "desktop") list.appendChild(el("div", "oc-wr-empty", "电脑上关闭了「共享聊天记录」（allde.chat.sharedHistory），网页端看不到对话。打开它后重载窗口即可。"));
    const fq = (S.chatFilter || "").trim().toLowerCase();
    const sortedChats = [...S.chats].sort((a, b) => ((b.updatedAt || b.lastMessageAt || 0) - (a.updatedAt || a.lastMessageAt || 0)));
    const shown = fq ? sortedChats.filter((c) => String(c.title || "").toLowerCase().includes(fq)) : sortedChats;
    if (!S.chats.length) list.appendChild(el("div", "oc-wr-empty", "还没有对话"));
    // 原生 Agent Sessions 列表：.agent-sessions-viewer .monaco-list-row > .agent-session-item(.agent-session-icon-col + .agent-session-main-col)
    const viewer = el("div", "agent-sessions-viewer");
    const rows = el("div", "monaco-list mouse-support"); rows.setAttribute("role", "tree"); rows.tabIndex = 0;
    const sc = el("div", "monaco-scrollable-element"), lr = el("div", "monaco-list-rows"); sc.appendChild(lr); rows.appendChild(sc); viewer.appendChild(rows);
    const add = (c) => {
      const it = el("div", "monaco-list-row session-row agent-session-list-row" + (c.key === S.chatKey ? " selected focused" : "") + (c.archived ? " archived" : ""));
      it.setAttribute("role", "treeitem"); it.tabIndex = -1; it.dataset.key = c.key;
      const item = el("div", "agent-session-item");
      const pending = S.pendingKeys.has(c.key);
      const ic = el("div", "agent-session-icon-col");
      ic.appendChild(el("span", "agent-session-icon codicon " + (pending ? "codicon-report needs-input" : c.status === "running" ? "codicon-loading codicon-modifier-spin" : c.status === "interrupted" ? "codicon-debug-pause" : c.archived ? "codicon-archive" : "codicon-circle-small-filled oc-wr-session-dot")));
      item.appendChild(ic);
      const main = el("div", "agent-session-main-col");
      const tr = el("div", "agent-session-title-row"); tr.appendChild(el("div", "agent-session-title", c.title || "对话")); main.appendChild(tr);
      const dr = el("div", "agent-session-details-row");
      const desc = pending ? "需要确认" : c.status === "running" ? "正在生成" : c.readOnly ? "只读" : (c.archived || c.pinned) && c.workspace ? c.workspace : "";
      dr.appendChild(el("span", "agent-session-description", desc));
      const stSpan = el("span", "agent-session-status" + (desc ? " has-separator" : ""), actualSessionTime(c.updatedAt || c.lastMessageAt));
      dr.appendChild(stSpan);
      main.appendChild(dr); item.appendChild(main); it.appendChild(item);
      it.onclick = () => { if (S.chatKey) list.classList.add("hidden"); openChat(c.key); };
      it.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); sessionMenu(e.clientX, e.clientY, c); };
      lr.appendChild(it);
    };
    const section = (g, n, items) => {
      const collapsed = fq ? false : S.chatCollapsed[g.id] !== undefined ? S.chatCollapsed[g.id] : g.collapsed;
      const h = el("div", "monaco-list-row oc-wr-session-section-row agent-session-section-row"); h.setAttribute("role", "treeitem"); h.setAttribute("aria-expanded", collapsed ? "false" : "true");
      const s2 = el("div", "agent-session-section" + (collapsed ? " collapsed" : ""));
      s2.appendChild(el("span", "codicon codicon-chevron-" + (collapsed ? "right" : "down") + " oc-wr-section-twistie"));
      s2.appendChild(el("span", "agent-session-section-label", g.label)); s2.appendChild(el("span", "agent-session-section-count", String(n)));
      h.appendChild(s2); h.title = g.label + "（" + n + " 个会话）";
      h.onclick = () => { S.chatCollapsed[g.id] = !collapsed; store.set("chatCollapsed", S.chatCollapsed); renderChatList(); };
      lr.appendChild(h);
      if (collapsed) return;
      // 和电脑上一样：工作区分组最多先显示 10 个，其余点「显示更多」
      const cap = g.section === "repository" && !fq && !S.chatShowAll[g.id] && items.length > 10;
      (cap ? items.slice(0, 10) : items).forEach(add);
      if (cap) { const more = el("div", "monaco-list-row oc-wr-session-more"); more.appendChild(el("span", "", "显示更多 (" + (items.length - 10) + ")")); more.onclick = () => { S.chatShowAll[g.id] = true; renderChatList(); }; lr.appendChild(more); }
    };
    if (Array.isArray(S.chatGroups) && S.chatGroups.length) {
      for (const g of S.chatGroups) { const items = shown.filter((c) => c.group === g.id); if (items.length) section(g, items.length, items); }
    } else {
      const own = shown.filter((c) => c.own), other = shown.filter((c) => !c.own);
      const wsName = (WB.data && WB.data.workspaceName) || (S.me && S.me.workspaceName) || "当前工作区";
      if (own.length) section({ id: "own", label: wsName, section: "repository", collapsed: false }, own.length, own);
      if (other.length) section({ id: "other", label: "其它工作区", section: "repository", collapsed: true }, other.length, other);
    }
    list.appendChild(viewer);
  }
  function toggleChatList(force) {
    const l = $("chat-list"), show = force === undefined ? l.classList.contains("hidden") : force;
    if (!S.chatKey) { l.classList.remove("hidden"); renderChatList(); return; }
    l.classList.toggle("hidden", !show);
    $("chat-history").classList.toggle("checked", show);
    if (show) { renderChatList(); loadChats(); }
  }
  // 没打开对话（电脑上的「新对话」状态）：和电脑上一样显示对话列表，不显示欢迎页；在输入框发送就新建对话
  function renderChatEmpty() {
    S.pendingNew = false;
    $("chat-title").textContent = "新对话"; $("chat-sub").textContent = "";
    $("chat-status").className = "oc-wr-status-dot";
    $("chat-body").textContent = "";
    $("chat-body").appendChild(chatWelcome());
    $("chat-session").classList.add("oc-wr-welcome-visible");
    $("chat-view").classList.add("oc-wr-list-mode");
    $("chat-list").classList.remove("hidden"); $("chat-history").classList.remove("checked");
    S.chat = null; renderChatList(); renderApprovals(null); updateComposer(); updateJump();
  }
  const LINK = { ok: null };
  const CONN = { es: null, key: null, lastId: "", retry: 0, timer: null, watchdog: null, lastBeat: 0, state: "idle" };
  const CONN_TITLE = { live: "已连接：实时同步", wait: "连接断开，正在重连…", off: "离线：连不上电脑（隧道或 Bridge 可能已停止）", poll: "实时连接不可用，改为轮询", idle: "" };
  function setConn(state, text) {
    CONN.state = state;
    // webui-live-fix：没有打开对话（没有聊天流）时，用工作台轮询的结果表示和电脑的连接
    if (state === "idle" && LINK.ok !== null) state = LINK.ok ? "live" : "off";
    const c = $("conn"); c.className = "oc-wr-conn conn-" + state; c.title = CONN_TITLE[state] || "";
    $("sb-remote-text").textContent = state === "live" ? "网页端 · 已连接" : state === "wait" ? "网页端 · 重连中" : state === "off" ? "网页端 · 离线" : state === "poll" ? "网页端 · 轮询" : "网页端";
    $("conn-text").textContent = text || (state === "wait" ? "重连中" : state === "off" ? "离线" : "");
  }
  function stopStream() {
    clearTimeout(CONN.initial); CONN.initial = null;
    clearTimeout(CONN.timer); CONN.timer = null;
    clearInterval(CONN.watchdog); CONN.watchdog = null;
    if (CONN.es) { CONN.es.close(); CONN.es = null; }
    if (S.poll) { clearInterval(S.poll); S.poll = null; }
    CONN.key = null; CONN.retry = 0; setConn("idle");
  }
  function connectStream(key) {
    if (CONN.es) { CONN.es.close(); CONN.es = null; }
    clearTimeout(CONN.timer); CONN.timer = null;
    CONN.key = key;
    if (!window.EventSource) { setConn("poll"); startPolling(key); return; }
    const es = new EventSource("api/sessions/" + key + "/stream" + (CONN.lastId ? "?since=" + encodeURIComponent(CONN.lastId) : ""));
    CONN.es = es; CONN.lastBeat = Date.now();
    const mine = () => CONN.es === es && S.chatKey === key;
    const beat = (ev) => {
      if (!mine()) return false;
      CONN.lastBeat = Date.now();
      if (ev && ev.lastEventId) CONN.lastId = ev.lastEventId;
      if (CONN.state !== "live") { setConn("live"); CONN.retry = 0; if (S.poll) { clearInterval(S.poll); S.poll = null; } }
      return true;
    };
    es.addEventListener("hello", beat);
    es.addEventListener("ping", beat);
    es.addEventListener("chat", (ev) => { if (beat(ev)) { try { queueChat(JSON.parse(ev.data)); clearTimeout(CONN.initial); } catch {} } });
    // webui-smooth-20261124：生成中服务端只发变了的轮次（chatd），在最新状态上合并；合并不上（缺轮次）就整份重取
    es.addEventListener("chatd", (ev) => { if (beat(ev)) { let ok = false; try { ok = applyChatDelta(JSON.parse(ev.data)); } catch {} if (!ok) api("sessions/" + key).then((c) => { if (S.chatKey === key) queueChat(c); }).catch(() => {}); } });
    es.addEventListener("approvals", (ev) => { if (beat()) { try { renderApprovals(JSON.parse(ev.data)); } catch {} } });
    es.addEventListener("live", (ev) => { if (beat()) { try { setLiveUsage(JSON.parse(ev.data)); } catch {} } });
    es.addEventListener("gone", (ev) => { if (!mine()) return; let d = {}; try { d = JSON.parse(ev.data || "{}"); } catch {} followOrDrop(key, d.replacedBy); });
    es.addEventListener("auth", () => { if (!mine()) return; stopStream(); showLogin(); });
    es.onerror = () => { if (!mine()) return; es.close(); CONN.es = null; scheduleReconnect(key); };
    clearInterval(CONN.watchdog);
    CONN.watchdog = setInterval(() => { if (CONN.es === es && Date.now() - CONN.lastBeat > 40000) { es.close(); CONN.es = null; scheduleReconnect(key); } }, 5000);
  }
  function scheduleReconnect(key, immediate) {
    if (S.chatKey !== key) return;
    clearTimeout(CONN.timer);
    const delay = immediate ? 0 : Math.round(Math.min(30000, 1000 * Math.pow(2, CONN.retry)) * (0.75 + Math.random() * 0.5));
    CONN.retry = Math.min(CONN.retry + 1, 6);
    setConn(navigator.onLine === false ? "off" : "wait", navigator.onLine === false ? "" : delay >= 2000 ? "重连 " + Math.round(delay / 1000) + "s" : "");
    if (CONN.retry >= 3) startPolling(key);
    CONN.timer = setTimeout(async () => {
      CONN.timer = null;
      if (S.chatKey !== key || CONN.key !== key) return;
      if (navigator.onLine === false) { scheduleReconnect(key); return; }
      try { await api("me"); } catch (e) { if (e.status !== 401 && CONN.key === key && S.chatKey === key) scheduleReconnect(key); return; }
      if (S.chatKey === key && CONN.key === key && !CONN.es) connectStream(key);
    }, delay);
  }
  function reconnectNow() {
    if (!S.chatKey || !permHas("chat.view") || $("main").classList.contains("hidden")) return;
    if (!CONN.key) { if (chatVisible()) onChatShown(); return; }
    if (CONN.es && CONN.state === "live" && Date.now() - CONN.lastBeat < 20000) return;
    if (CONN.es) { CONN.es.close(); CONN.es = null; }
    CONN.retry = 0; scheduleReconnect(S.chatKey, true);
  }
  let chatViewEpoch = 0;
  const composerDrafts = new Map(), sendsInFlight = new Set();
  const viewToken = () => ({ key: S.chatKey || "", epoch: chatViewEpoch });
  const sameView = (v) => !!v && v.key === (S.chatKey || "") && v.epoch === chatViewEpoch;
  const actionView = (v) => sameView(v) && !!v.key && S.chat?.key === v.key && S.chat.own;
  const flightKey = () => S.chatKey || "draft:" + chatViewEpoch;
  function switchComposer(next, fresh = false) {
    const prev = S.chatKey || "", key = next || "", input = $("composer-input");
    if (key !== prev || fresh) {
      if (input.value) composerDrafts.set(prev, input.value); else composerDrafts.delete(prev);
      // Bound transient drafts to this page, never to shared local storage.
      if (composerDrafts.size > 64) composerDrafts.delete(composerDrafts.keys().next().value);
      input.value = fresh && !key ? "" : composerDrafts.get(key) || "";
      autosize();
    }
    const selected = store.get("model:" + (key || "draft"), "");
    S.modelSel = validModelValue(selected);
    chatViewEpoch++; S.turnDom = null; S.chatForce = true; S.ctl = null; S.ctlSig = ""; S.ctlBusy = null;
  }
  function openChat(key, opt) {
    const keep = !!(opt && opt.keep && (S.chat?.key === key || S.pendingNew) && $("chat-body").childElementCount);
    switchComposer(key);
    S.pendingNew = false;
    stopStream(); S.newSince = 0; S.chatKey = key; store.set("chatKey", key); if (!keep || S.chat?.key !== key) S.chat = null; S.chatLive = null; pendingChat = null; stick = true; CONN.lastId = "";
    $("chat-view").classList.remove("oc-wr-list-mode"); $("chat-list").classList.add("hidden"); $("chat-list").classList.remove("oc-wr-inline"); $("chat-history").classList.remove("checked");
    $("chat-session").classList.remove("oc-wr-welcome-visible");
    // 跟随换了标识的同一个对话时保留已画好的轮次，不闪「加载中…」
    if (!keep) { $("chat-body").textContent = ""; $("chat-body").appendChild(el("div", "oc-wr-empty", "加载中…")); $("chat-title").textContent = (S.chats.find((c) => c.key === key) || {}).title || "对话"; $("chat-sub").textContent = ""; renderApprovals(null); }
    updateComposer(); updateEffort(); updateModelStatus();
    const owner = viewToken();
    connectStream(key);
    // A fresh stream includes the full chat and approvals. Fall back to GET only if the
    // first snapshot is delayed or EventSource is unavailable. Never overwrite newer SSE data.
    CONN.initial = setTimeout(async () => {
      if (!sameView(owner) || S.chatLive || CONN.key !== key) return;
      try {
        const chat = await api("sessions/" + key);
        if (!sameView(owner) || S.chatLive || CONN.key !== key || chat?.key !== key) return;
        renderChat(chat); if (chat.approvals) renderApprovals(chat.approvals);
      } catch (e) {
        if (!sameView(owner) || S.chatLive || CONN.key !== key) return;
        if (e.status === 404) followOrDrop(key, e.data && e.data.replacedBy); else fail(e);
      }
    }, window.EventSource ? 3000 : 0);
    if (!S.ctl || S.ctl.key !== key) { S.ctlSig = ""; loadCtl(); }
    updatePendingPill();
  }
  // webui-smooth-20261124：一帧最多画一次聊天（流式更新来得再密也只画最新的那份）
  let pendingChat = null, chatRaf = 0;
  function queueChat(c) {
    S.chatLive = c; pendingChat = c;
    if (chatRaf) return;
    chatRaf = requestAnimationFrame(() => { chatRaf = 0; const x = pendingChat; pendingChat = null; if (x && S.chatKey && (!x.key || x.key === S.chatKey)) renderChat(x); });
  }
  function applyChatDelta(d) {
    const base = S.chatLive || S.chat;
    if (!base || !Array.isArray(base.turns) || !d || !Array.isArray(d.ids) || (d.meta && d.meta.key && base.key && d.meta.key !== base.key)) return false;
    const have = new Map(base.turns.map((t) => [String(t.id), t]));
    for (const t of d.turns || []) have.set(String(t.id), t);
    const turns = [];
    for (const id of d.ids) { const t = have.get(String(id)); if (!t) return false; turns.push(t); }
    queueChat(Object.assign({}, d.meta || {}, { turns }));
    return true;
  }
  function startPolling(key) {
    if (S.poll) return;
    const owner = viewToken();
    let busy = false;
    S.poll = setInterval(() => {
      if (busy || S.chatKey !== key || document.hidden) return;
      busy = true;
      api("sessions/" + key).then((c) => { if (S.poll && sameView(owner) && c?.key === key) { renderChat(c); if (c.approvals) renderApprovals(c.approvals); } }).catch(() => {}).finally(() => { busy = false; });
    }, 2500);
  }
  // 确认卡片：和电脑上同一套 .chat-tool-invocation-part > .chat-confirmation-widget-container > .chat-confirmation-widget2，
  // 放在对话列表最后一行（和电脑上一样跟在正在运行的回复后面）
  function renderApprovals(view) {
    S.approvals = view;
    const box = $("approvals"); box.textContent = "";
    const items = ((view && view.items) || []).filter((it) => it.key && it.key === S.chatKey);
    box.classList.toggle("hidden", !items.length);
    $("chat-session").classList.toggle("oc-wr-has-approvals", items.length > 0);
    if (!items.length) return;
    const tl = el("div", "monaco-tl-row"), tc = el("div", "monaco-tl-contents"); tl.appendChild(tc); box.appendChild(tl);
    const resp = el("div", "interactive-item-container interactive-response oc-wr-approval-item");
    const value = el("div", "value");
    for (const it of items) {
      if (it.kind === "question" && Array.isArray(it.questions) && it.questions.length) {
        value.appendChild(renderWebQuestionCard(it));
        continue;
      }
      const part = el("div", "chat-tool-invocation-part oc-wr-approval" + (it.actionable ? "" : " readonly"));
      const cont = el("div", "chat-confirmation-widget-container");
      const card = el("div", "chat-confirmation-widget2");
      const title = el("div", "chat-confirmation-widget-title");
      const tt = el("div", "chat-title"); const tmd = el("div", "rendered-markdown"); const tp = el("p");
      tp.appendChild(el("span", "codicon codicon-" + (it.kind === "elicitation" ? "question" : "shield"))); tp.appendChild(document.createTextNode(it.title || it.tool || "需要确认"));
      tmd.appendChild(tp); tt.appendChild(tmd); title.appendChild(tt);
      if (it.tool) { const tb = el("div", "chat-toolbar-container"); tb.appendChild(el("span", "oc-wr-tool-id", it.tool)); title.appendChild(tb); }
      card.appendChild(title);
      const msgBox = el("div", "chat-confirmation-widget-message");
      if (it.message) { const m = el("div", "chat-markdown-part rendered-markdown"); m.innerHTML = markdown(it.message); msgBox.appendChild(m); }
      if (it.detail) msgBox.appendChild(codeBlock(it.detail, it.toolId === "run_in_terminal" || it.tool === "run_in_terminal" ? "sh" : ""));
      if (!it.actionable) { const d = el("div", "disclaimer chat-markdown-part rendered-markdown"); d.appendChild(el("p", "", "请在电脑上确认")); msgBox.appendChild(d); }
      card.appendChild(msgBox);
      if (it.actionable) {
        const row = el("div", "chat-confirmation-widget-buttons"); const bs = el("div", "chat-buttons");
        const allow = el("a", "monaco-button monaco-text-button", it.kind === "elicitation" ? "接受" : "允许"); allow.setAttribute("role", "button"); allow.tabIndex = 0;
        const deny = el("a", "monaco-button monaco-text-button secondary", "跳过"); deny.setAttribute("role", "button"); deny.tabIndex = 0;
        if (it.customOptions && (it.options || []).length) {
          // webui-full r1：多选项确认 —— 和电脑上一样逐个按钮
          for (const o of it.options) { const b = el("a", "monaco-button monaco-text-button" + (o.kind === "deny" ? " secondary" : ""), o.label); b.setAttribute("role", "button"); b.tabIndex = 0; b.onclick = () => resolveApproval(it, "option", card, o.id); bs.appendChild(b); }
        } else {
          if (it.customOptions) { allow.classList.add("disabled"); allow.title = "电脑上的 AllDe 需要更新后才能在网页端选择"; }
          allow.onclick = () => { if (!allow.classList.contains("disabled")) resolveApproval(it, "allow", card); };
          deny.onclick = () => resolveApproval(it, "deny", card);
          bs.append(allow, deny);
        }
        row.appendChild(bs); card.appendChild(row);
      }
      cont.appendChild(card); part.appendChild(cont); value.appendChild(part);
    }
    resp.appendChild(value); tc.appendChild(resp);
    if (stick) scrollBottom();
  }
  const WEB_Q_DRAFTS = new Map();
  const questionDraftKey = (it) => JSON.stringify([it.sessionResource, it.id]);
  function renderWebQuestionCard(it) {
    const part = el("div", "chat-tool-invocation-part oc-wr-approval oc-wr-qcard-wrap");
    const card = el("div", "oc-wr-qcard");
    let draft = WEB_Q_DRAFTS.get(questionDraftKey(it));
    if (!draft) {
      draft = { idx: 0, answers: {} };
      for (const q of it.questions) {
        if (q.type === "singleSelect" && q.options && q.options.length) {
          const defOpt = q.defaultValue ? q.options.find((o) => o.id === q.defaultValue) : q.options[0];
          if (defOpt) draft.answers[q.id] = { selectedValue: defOpt.value !== undefined ? defOpt.value : defOpt.label };
        }
      }
      WEB_Q_DRAFTS.set(questionDraftKey(it), draft);
    }
    const qs = it.questions;
    const paint = () => {
      card.textContent = "";
      const q = qs[draft.idx] || qs[0];
      const hdr = el("div", "oc-wr-qcard-head");
      const badge = el("span", "oc-wr-qcard-badge", qs.length > 1 ? "问题 " + (draft.idx + 1) + " / " + qs.length : "需要你确认");
      hdr.appendChild(badge);
      if (it.actionable) {
        const skipBtn = el("a", "oc-wr-qcard-skip", "跳过");
        skipBtn.onclick = () => submitWebQuestions(it, "deny", null, card);
        hdr.appendChild(skipBtn);
      }
      card.appendChild(hdr);
      const qTitle = el("div", "oc-wr-qcard-title", q.title || it.title || "请选择");
      card.appendChild(qTitle);
      if (q.detail) card.appendChild(el("div", "oc-wr-qcard-detail", q.detail));
      const curAns = draft.answers[q.id] || {};
      const optsBox = el("div", "oc-wr-qcard-opts");
      if (q.type === "multiSelect" && (q.options || []).length) {
        const selSet = new Set(Array.isArray(curAns.selectedValues) ? curAns.selectedValues : []);
        q.options.forEach((o, oi) => {
          const val = o.value !== undefined ? o.value : o.label;
          const row = el("div", "oc-wr-qcard-opt" + (selSet.has(val) ? " selected" : ""));
          row.appendChild(el("span", "oc-wr-qcard-num", String(oi + 1)));
          const lb = el("div", "oc-wr-qcard-opt-body");
          const sep = o.label.indexOf(" - ");
          lb.appendChild(el("div", "oc-wr-qcard-opt-t", sep >= 0 ? o.label.slice(0, sep) : o.label));
          if (o.description || sep >= 0) lb.appendChild(el("div", "oc-wr-qcard-opt-d", o.description || o.label.slice(sep + 3)));
          row.appendChild(lb);
          row.onclick = () => {
            if (selSet.has(val)) selSet.delete(val); else selSet.add(val);
            draft.answers[q.id] = { selectedValues: [...selSet], freeformValue: curAns.freeformValue };
            paint();
          };
          optsBox.appendChild(row);
        });
      } else if ((q.options || []).length) {
        q.options.forEach((o, oi) => {
          const val = o.value !== undefined ? o.value : o.label;
          const isSel = !curAns.freeformValue && curAns.selectedValue === val;
          const row = el("div", "oc-wr-qcard-opt" + (isSel ? " selected" : ""));
          row.appendChild(el("span", "oc-wr-qcard-num", String(oi + 1)));
          const lb = el("div", "oc-wr-qcard-opt-body");
          const sep = o.label.indexOf(" - ");
          lb.appendChild(el("div", "oc-wr-qcard-opt-t", sep >= 0 ? o.label.slice(0, sep) : o.label));
          if (o.description || sep >= 0) lb.appendChild(el("div", "oc-wr-qcard-opt-d", o.description || o.label.slice(sep + 3)));
          row.appendChild(lb);
          row.onclick = () => {
            draft.answers[q.id] = { selectedValue: val };
            if (draft.idx < qs.length - 1) { draft.idx++; paint(); }
            else submitWebQuestions(it, "answer", draft.answers, card);
          };
          optsBox.appendChild(row);
        });
      }
      card.appendChild(optsBox);
      if (q.allowFreeform !== false || !(q.options || []).length) {
        const fw = el("div", "oc-wr-qcard-free");
        const ta = document.createElement("textarea");
        ta.className = "oc-wr-qcard-ta";
        ta.rows = 1;
        ta.placeholder = (q.options || []).length ? "或输入自定义回答…" : "输入你的回答…";
        ta.value = typeof curAns === "string" ? curAns : (curAns.freeformValue || "");
        ta.oninput = () => {
          const v = ta.value;
          if (!(q.options || []).length) draft.answers[q.id] = v;
          else if (q.type === "multiSelect") draft.answers[q.id] = { selectedValues: curAns.selectedValues || [], freeformValue: v || undefined };
          else draft.answers[q.id] = v ? { freeformValue: v } : {};
        };
        fw.appendChild(ta);
        card.appendChild(fw);
      }
      const foot = el("div", "oc-wr-qcard-foot");
      const nav = el("div", "oc-wr-qcard-nav");
      if (qs.length > 1) {
        const prev = el("a", "monaco-button monaco-text-button secondary" + (draft.idx <= 0 ? " disabled" : ""), "上一题");
        prev.onclick = () => { if (draft.idx > 0) { draft.idx--; paint(); } };
        const next = el("a", "monaco-button monaco-text-button secondary" + (draft.idx >= qs.length - 1 ? " disabled" : ""), "下一题");
        next.onclick = () => { if (draft.idx < qs.length - 1) { draft.idx++; paint(); } };
        nav.append(prev, next);
      }
      foot.appendChild(nav);
      const sub = el("a", "monaco-button monaco-text-button", qs.length > 1 && draft.idx < qs.length - 1 ? "下一题" : "提交回答");
      sub.onclick = () => {
        if (qs.length > 1 && draft.idx < qs.length - 1) { draft.idx++; paint(); }
        else submitWebQuestions(it, "answer", draft.answers, card);
      };
      foot.appendChild(sub);
      card.appendChild(foot);
    };
    paint();
    part.appendChild(card);
    return part;
  }
  async function submitWebQuestions(it, decision, answers, card) {
    const owner = viewToken(); if (!actionView(owner) || it.key !== owner.key || !card.isConnected) return;
    card.classList.add("submitting");
    try {
      await api("approvals/resolve", { method: "POST", body: Object.assign({ key: owner.key, id: it.id, sessionResource: it.sessionResource, decision }, answers ? { answers } : {}) });
      WEB_Q_DRAFTS.delete(questionDraftKey(it));
      if (!sameView(owner)) return;
      status(decision === "deny" ? "已跳过提问" : "已提交回答");
    } catch (e) {
      if (!sameView(owner)) return; fail(e);
      card.classList.remove("submitting");
    }
    refreshApprovals();
  }
  async function resolveApproval(it, decision, card, option) {
    const owner = viewToken(); if (!actionView(owner) || it.key !== owner.key || !card.isConnected) return;
    for (const b of card.querySelectorAll(".monaco-button")) b.classList.add("disabled");
    try { await api("approvals/resolve", { method: "POST", body: Object.assign({ key: owner.key, id: it.id, sessionResource: it.sessionResource, decision }, option !== void 0 ? { option } : {}) }); if (!sameView(owner)) return; card.classList.add("done"); status(decision === "allow" ? "已允许" : decision === "deny" ? "已拒绝" : "已选择"); }
    catch (e) { if (!sameView(owner)) return; fail(e); if (!(e.data && e.data.gone)) for (const b of card.querySelectorAll(".monaco-button")) b.classList.toggle("disabled", b.textContent === "允许" && !!it.customOptions && !(it.options || []).length); }
    refreshApprovals();
  }
  function refreshApprovals() { const key = S.chatKey; if (!key) return; api("approvals?key=" + key).then((v) => { if (S.chatKey === key) renderApprovals(v); }).catch(() => {}); }
  function clampable(node, id, long) {
    if (!long) return node;
    const wrap = el("div", "oc-wr-clamp-wrap" + (S.expanded.has(id) ? " open" : ""));
    wrap.appendChild(node);
    const btn = el("a", "oc-wr-clamp-btn", S.expanded.has(id) ? "收起" : "展开全部");
    btn.onclick = (e) => { e.stopPropagation(); const open = !wrap.classList.contains("open"); wrap.classList.toggle("open", open); if (open) S.expanded.add(id); else S.expanded.delete(id); btn.textContent = open ? "收起" : "展开全部"; };
    wrap.appendChild(btn);
    return wrap;
  }
  let stick = true;
  // 空状态：原生 .chat-welcome-view（图标 + 标题 + 说明）
  function chatWelcome() {
    const w = el("div", "chat-welcome-view-container oc-wr-chat-welcome");
    const v = el("div", "chat-welcome-view");
    const ic = el("div", "chat-welcome-view-icon"); ic.appendChild(el("span", "codicon codicon-chat-sparkle")); v.appendChild(ic);
    v.appendChild(el("div", "chat-welcome-view-title", "使用 AllDe 构建"));
    w.appendChild(v); return w;
  }
  const mdInline = (t) => { const d = el("span"); d.innerHTML = inline(esc(t)); return d; };
  // 原生列表行：.monaco-list-row(.request|.response) > .monaco-tl-row > .monaco-tl-contents > .interactive-item-container
  function chatRow(kind) {
    const r = el("div", "monaco-list-row " + kind); r.setAttribute("role", "listitem");
    const tl = el("div", "monaco-tl-row"), tc = el("div", "monaco-tl-contents"); tl.appendChild(tc); r.appendChild(tl);
    r.addEventListener("mouseenter", () => r.querySelector(".interactive-item-container")?.classList.add("group-hovered"));
    r.addEventListener("mouseleave", () => r.querySelector(".interactive-item-container")?.classList.remove("group-hovered"));
    return [r, tc];
  }
  // .header > .user(.avatar-container + h3.username) + .detail-container：AllDe 的 CSS 隐藏头像和名字，这里保持同样的结构
  function itemHeader(isResponse, detail) {
    const h = el("div", "header" + (isResponse ? "" : " header-disabled"));
    const u = el("div", "user"), ac = el("div", "avatar-container"), av = el("div", "avatar codicon-avatar");
    av.appendChild(el("span", "codicon " + (isResponse ? "codicon-allde-work" : "codicon-account"))); ac.appendChild(av); u.appendChild(ac);
    u.appendChild(el("h3", "username", isResponse ? "AllDe" : "你"));
    const dc = el("span", "detail-container"); dc.appendChild(el("span", "detail", detail || "")); dc.appendChild(el("span", "chat-animated-ellipsis")); u.appendChild(dc);
    h.appendChild(u); return h;
  }
  function progressRow(icon, text, opts) {
    const o = opts || {};
    const pc = el("div", "progress-container" + (o.shimmer ? " shimmer-progress" : "") + (o.cls ? " " + o.cls : ""));
    pc.innerHTML = o.shimmer ? CI("loading", "codicon-modifier-spin") : CI(icon);
    const st = el("div", "rendered-markdown progress-step"); const p = el("p"); if (o.md) p.appendChild(mdInline(text)); else p.textContent = text; st.appendChild(p); pc.appendChild(st);
    return pc;
  }
  // 工具调用：有输入/输出的用原生可折叠 .chat-confirmation-widget(.collapsed)，否则是 .progress-container 一行
  function toolPart(p, id, isOpen) {
    const running = !p.done;
    const part = el("div", "chat-tool-invocation-part"); part.dataset.id = id;
    if (!(p.input || p.output)) { part.appendChild(progressRow(p.failed ? "error" : "check", p.title, { shimmer: running, md: true })); return part; }
    const cont = el("div", "chat-confirmation-widget-container");
    const w = el("div", "chat-confirmation-widget" + (isOpen ? "" : " collapsed") + (running ? " shimmer-progress" : ""));
    const t = el("button", "monaco-button monaco-text-button chat-confirmation-widget-title expandable oc-wr-bare"); t.type = "button"; t.setAttribute("role", "button"); t.tabIndex = 0; t.setAttribute("aria-expanded", String(isOpen));
    t.appendChild(el("span", "codicon " + (running ? "codicon-loading codicon-modifier-spin" : p.failed ? "codicon-error-compact" : "codicon-check")));
    const inner = el("div", "chat-confirmation-widget-title-inner"); const md = el("div", "rendered-markdown"); const pp = el("p"); pp.appendChild(mdInline(p.title)); md.appendChild(pp); inner.appendChild(md); t.appendChild(inner);
    const chev = el("span", "codicon codicon-chevron-right chat-collapsible-hover-chevron" + (isOpen ? " expanded" : "")); t.appendChild(chev);
    w.appendChild(t);
    const msg = el("div", "chat-confirmation-widget-message");
    const io = el("div", "chat-collapsible-io-part");
    if (p.input) { io.appendChild(el("h3", "", "输入")); io.appendChild(codeBlock(p.input, /^\s*[{[]/.test(p.input) ? "json" : "sh")); }
    if (p.output) { io.appendChild(el("h3", "", "输出")); io.appendChild(codeBlock(p.output, "")); }
    msg.appendChild(io); w.appendChild(msg);
    t.onclick = (event) => { event.stopPropagation(); const o = w.classList.toggle("collapsed") === false; chev.classList.toggle("expanded", o); t.setAttribute("aria-expanded", String(o)); part.classList.toggle("oc-wr-open", o); if (o) S.expanded.add(id); else S.expanded.delete(id); };
    if (isOpen) part.classList.add("oc-wr-open");
    cont.appendChild(w); part.appendChild(cont); return part;
  }
  const thinkingSeconds = ms => Math.max(0, Math.floor(ms / 1000)) + "秒";
  function thinkingPart(p, id, isOpen, streaming, start, end) {
    const box = el("div", "chat-thinking-box chat-used-context" + (isOpen ? " oc-wr-open" : " chat-used-context-collapsed") + (streaming ? " chat-thinking-active" : "")); box.dataset.id = id;
    const lab = el("div", "chat-used-context-label");
    const btn = el("button", "monaco-button monaco-text-button monaco-icon-button oc-wr-bare"); btn.type = "button"; btn.setAttribute("role", "button"); btn.tabIndex = 0; btn.setAttribute("aria-expanded", String(isOpen));
    btn.appendChild(el("span", "codicon codicon-circle-filled-compact"));
    const ml = el("span", "monaco-button-mdlabel"); ml.appendChild(el("span", "rendered-markdown collapsible-title-content" + (streaming ? " chat-thinking-title-shimmer" : ""), streaming ? "正在思考" : "已思考")); btn.appendChild(ml);
    if (start > 0 && (streaming || end >= start)) {
      const seconds = el("span", "oc-thinking-seconds", thinkingSeconds((streaming ? Date.now() : end) - start));
      seconds.style.cssText = "flex:none;margin-inline-start:5px;white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--vscode-descriptionForeground)";
      if (streaming) seconds.dataset.since = String(start);
      btn.appendChild(seconds);
    }
    lab.appendChild(btn);
    const chev = el("span", "codicon codicon-chevron-right chat-collapsible-hover-chevron" + (isOpen ? " expanded" : "")); btn.appendChild(chev);
    box.appendChild(lab);
    const lst = el("div", "chat-used-context-list chat-thinking-collapsible" + (streaming ? " chat-thinking-streaming" : ""));
    const item = el("div", "chat-thinking-item markdown-content"); const md = el("div", "rendered-markdown"); md.innerHTML = markdown(p.text); item.appendChild(md); lst.appendChild(item); box.appendChild(lst);
    const toggle = (event) => { event.stopPropagation(); const o = !box.classList.contains("oc-wr-open"); box.classList.toggle("oc-wr-open", o); box.classList.toggle("chat-used-context-collapsed", !o); chev.classList.toggle("expanded", o); btn.setAttribute("aria-expanded", String(o)); if (o) S.expanded.add(id); else S.expanded.delete(id); };
    btn.onclick = toggle;
    return box;
  }
  function footerToolbar(timing, copyText_, retryText, branch, turnId) {
    const owner = viewToken();
    const ft = el("div", "chat-footer-toolbar"), tb = el("div", "monaco-toolbar"), ab = el("div", "monaco-action-bar"), ul = el("ul", "actions-container"); ul.setAttribute("role", "toolbar");
    if (retryText) { const lr = el("li", "action-item menu-entry"); const ar = el("a", "action-label codicon codicon-refresh"); ar.setAttribute("role", "button"); ar.tabIndex = 0; ar.title = "重试"; ar.setAttribute("aria-label", "重试"); ar.onclick = () => retryTurn(owner, turnId, retryText); lr.appendChild(ar); ul.appendChild(lr); }
    // r6：复制按钮和电脑上一样是两层图标（复制 / 已复制对勾），.copied 时切换（应用的 CSS 负责动画）
    const li = el("li", "action-item menu-entry chat-copy-action"); const a = el("a", "action-label"); a.setAttribute("role", "button"); a.tabIndex = 0; a.title = "复制"; a.setAttribute("aria-label", "复制");
    const ics = el("div", "chat-copy-action-icons"); ics.appendChild(el("span", "chat-copy-action-icon chat-copy-action-icon-copy codicon codicon-copy")); ics.appendChild(el("span", "chat-copy-action-icon chat-copy-action-icon-copied codicon codicon-check")); a.appendChild(ics);
    a.onclick = () => { copyText(copyText_); li.classList.add("copied"); setTimeout(() => li.classList.remove("copied"), 1200); }; li.appendChild(a); ul.appendChild(li);
    // r6：第三个按钮 = 电脑上的「多模型分支」（用设置好的分支模型重答这个问题，可并行）
    if (branch) { const lb = el("li", "action-item menu-entry"); const abr = el("a", "action-label codicon codicon-git-compare"); abr.setAttribute("role", "button"); abr.tabIndex = 0; abr.title = "用设置好的分支模型重答这个问题（可并行）"; abr.setAttribute("aria-label", "多模型分支"); abr.onclick = () => runBranch(owner, turnId); lb.appendChild(abr); ul.appendChild(lb); }
    ab.appendChild(ul); tb.appendChild(ab);
    if (timing && (timing.at || timing.elapsedMs != null || timing.details || timing.usage)) {
      // allde-footer-duration-20261215：和电脑上 renderChatResponseDetails 一样，默认显示「用时 X」，完成时间（完整日期 + 时间）只在悬停用时时显示
      // （title；手机没有悬停，轻点用时在用时 / 完成时间之间切换）。算不出用时才退回显示完成时间。不再悬停翻转。
      const fd = el("div", "chat-footer-details"); fd.tabIndex = 0;
      const ftm = wrFooterTiming(timing.at, timing.elapsedMs, timing.usage && timing.usage.durationMs);
      if (ftm && ftm.kind === "duration") {
        const du = el("span", "chat-response-elapsed", ftm.text);
        if (ftm.hoverText) {
          du.title = ftm.hoverText; du.dataset.ocCompletedAt = ftm.dateTime;
          du.addEventListener("click", (e) => { e.stopPropagation(); const on = !du.classList.contains("oc-wr-show-time"); du.classList.toggle("oc-wr-show-time", on); du.textContent = on ? ftm.fullText : ftm.text; });
        }
        fd.appendChild(du);
      } else if (ftm) {
        const sp = el("span", "chat-response-timing");
        const tm = el("time", "chat-response-completed-at", ftm.text); tm.setAttribute("datetime", ftm.dateTime); if (ftm.hoverText) tm.title = ftm.hoverText;
        sp.appendChild(tm); fd.appendChild(sp);
      }
      // webui-parity-20261124：和电脑上一样，用时后面是模型说明（result.details）和本轮用量胶囊（悬停 / 轻点看完整清单）
      const sep = () => { if (fd.childElementCount) fd.appendChild(el("span", "chat-response-details-separator", "\u2022")).setAttribute("aria-hidden", "true"); };
      if (timing.details) { sep(); fd.appendChild(el("span", "chat-response-model-details", timing.details)); }
      if (timing.usage) usagePill(fd, timing.usage, sep);
      if (!fd.childElementCount) fd.classList.add("hidden");
      fd.setAttribute("aria-label", [ftm && ftm.elapsed ? "用时 " + ftm.elapsed : "", ftm && ftm.hoverText ? ftm.hoverText : "", timing.model || ""].filter(Boolean).join(", "));
      if (timing.model) fd.title = timing.model;
      tb.appendChild(fd);
    } else { const fd = el("div", "chat-footer-details hidden"); tb.appendChild(fd); }
    ft.appendChild(tb); return ft;
  }
  // 电脑上 formatChatRequestTimestamp：超过一天用相对时间，否则秒级时刻；完整时间用于翻转后的说明
  const RESP_TIME_FMT = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  const RESP_FULL_FMT = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  // allde-footer-duration-20261215：同电脑 formatChatResponseFooterTiming（module-2211）——用时取 elapsedMs，没有用本轮用量的 durationMs，
  // 都没有 / 无效才退回显示完成时间；悬停文字是「完成于 YYYY-MM-DD HH:mm:ss」。用时格式同电脑 formatDshTurnDuration（至少 1 秒）。
  function wrFullTime(ms) {
    if (typeof ms !== "number" || !isFinite(ms) || ms <= 0) return "";
    const d = new Date(ms), z = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + " " + z(d.getHours()) + ":" + z(d.getMinutes()) + ":" + z(d.getSeconds());
  }
  function wrFooterTiming(at, elapsedMs, usageMs) {
    const fin = (v) => typeof v === "number" && isFinite(v);
    const elapsed = fin(elapsedMs) && elapsedMs >= 0 ? dshTurn(elapsedMs) : fin(usageMs) && usageMs > 0 ? dshTurn(usageMs) : "";
    const comp = respTimestamp(at), fullText = comp ? wrFullTime(at) : "", hoverText = fullText ? "完成于 " + fullText : "";
    if (elapsed) return { kind: "duration", text: "用时 " + elapsed, elapsed, fullText, hoverText, dateTime: comp ? comp.dateTime : "" };
    if (comp) return { kind: "time", text: comp.text, elapsed: "", fullText, hoverText, dateTime: comp.dateTime };
    return null;
  }
  function respTimestamp(ms) {
    if (!ms || !isFinite(ms)) return null;
    const d = new Date(ms), isRelative = Date.now() - ms > 864e5;
    return { text: isRelative ? relAgo(ms) : RESP_TIME_FMT.format(d), fullText: RESP_FULL_FMT.format(d), dateTime: d.toISOString(), isRelative };
  }
  const WR_BLOCK_TIME = new Map();
  function wrCacheTs(k, fb) { let v = WR_BLOCK_TIME.get(k); if (!v) { v = fb > 0 ? fb : Date.now(); WR_BLOCK_TIME.set(k, v); } return v; }
  function wrFmtSecondTs(ms) {
    if (!ms || !isFinite(ms) || ms <= 0) return "";
    const d = new Date(ms), now = new Date(), z = (n) => String(n).padStart(2, "0");
    const hms = z(d.getHours()) + ":" + z(d.getMinutes()) + ":" + z(d.getSeconds());
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) return hms;
    return (d.getFullYear() !== now.getFullYear() ? d.getFullYear() + "-" : "") + z(d.getMonth() + 1) + "-" + z(d.getDate()) + " " + hms;
  }
  function wrInstallChatHoverTime() {
    if (document.getElementById("oc-wr-hover-second-time-style")) return;
    const st = document.createElement("style");
    st.id = "oc-wr-hover-second-time-style";
    st.textContent = ".oc-chat-hover-time-badge{position:fixed;pointer-events:none;z-index:10000;height:20px;line-height:18px;padding:0 6px;border-radius:4px;font-family:var(--mono,Consolas,monospace);font-variant-numeric:tabular-nums;font-size:11px;letter-spacing:.2px;white-space:nowrap;box-sizing:border-box;opacity:0;transition:opacity 85ms ease;background:color-mix(in srgb,var(--bg-elev,#252526) 94%,transparent);color:var(--fg-dim,#9da5b4);border:1px solid var(--border,rgba(128,128,128,.32));box-shadow:0 2px 8px rgba(0,0,0,.26)}.oc-chat-hover-time-badge.visible{opacity:1}.interactive-item-container .oc-chat-time-hovered{border-radius:3px;box-shadow:-2px 0 0 0 color-mix(in srgb,var(--accent,#007fd4) 55%,transparent)}";
    document.head.appendChild(st);
    const badge = el("div", "oc-chat-hover-time-badge");
    document.body.appendChild(badge);
    let curEl = null;
    const EXCL = ".interactive-item-container,.interactive-response,.interactive-request,.value,.header,.chat-markdown-part,.rendered-markdown,.chat-thinking-box,.chat-thinking-collapsible,.oc-turn-files,.oc-chat-changes,.oc-chat-changes-list,.allde-chat-card-tool,.allde-chat-activity-body,details[open]";
    const LEAF = "p,h1,h2,h3,h4,h5,h6,li,pre,table,blockquote,hr,.chat-codeblock,.chat-request-text,.chat-thinking-item,details.allde-chat-activity > summary,.allde-chat-activity-item,.oc-chat-changes-header,.oc-chat-changes-row,.chat-notification-widget";
    const hide = () => { if (curEl) { curEl.classList.remove("oc-chat-time-hovered"); curEl = null; } badge.classList.remove("visible"); };
    document.addEventListener("mousemove", (e) => {
      if (e.buttons !== 0 || !e.target || typeof e.target.closest !== "function") return hide();
      const row = e.target.closest(".interactive-item-container");
      if (!row) return hide();
      // A filename's href-less a.label-name is part of the row, not a separate link.
      const action = e.target.closest("button, a[href], a:not(.label-name), [role=button], [role=link], input, textarea, select, [contenteditable=true]");
      if (action && !action.matches(".chat-confirmation-widget-title, .chat-used-context-label > .monaco-button, .allde-chat-activity-item, .oc-chat-changes-row, .oc-chat-changes-header > .oc-chat-changes-toggle")) return hide();
      let hit = e.target.closest("[data-oc-appeared-at]");
      while (hit && row.contains(hit) && hit.matches?.(EXCL)) hit = hit.parentElement?.closest?.("[data-oc-appeared-at]") || null;
      if (!hit || !row.contains(hit)) {
        const lz = e.target.closest(LEAF);
        if (lz && row.contains(lz) && !lz.matches?.(EXCL)) {
          lz.dataset.ocAppearedAt = String(Number(row.dataset.ocRowTs) || Date.now());
          hit = lz;
        }
      }
      if (!hit || !row.contains(hit) || (!(hit.textContent || "").trim() && !hit.matches?.("hr,img"))) return hide();
      const r = hit.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || e.clientX < r.left - 8 || e.clientX > r.right + 16 || e.clientY < r.top - 4 || e.clientY > r.bottom + 4) return hide();
      const label = wrFmtSecondTs(Number(hit.dataset.ocAppearedAt));
      if (!label) return hide();
      if (badge.textContent !== label) badge.textContent = label;
      if (curEl !== hit) { if (curEl) curEl.classList.remove("oc-chat-time-hovered"); curEl = hit; curEl.classList.add("oc-chat-time-hovered"); }
      const bw = Math.max(58, badge.offsetWidth || 62), bh = 20, vw = window.innerWidth || 1280, vh = window.innerHeight || 800, rr = row.getBoundingClientRect();
      const left = (r.right + bw + 10 <= vw && (r.right + bw + 4 <= rr.right + 4 || vw - rr.right >= bw + 8)) ? Math.round(r.right + 6) : (r.left >= bw + 10 && rr.left >= bw + 6) ? Math.round(r.left - bw - 6) : Math.round(Math.max(6, Math.min(vw - bw - 6, r.right - bw - 4)));
      const rawTop = r.height <= 36 ? r.top + (r.height - bh) / 2 : r.height <= 88 ? r.top + 2 : Math.max(r.top + 2, Math.min(r.bottom - bh - 2, e.clientY - bh / 2));
      badge.style.left = left + "px"; badge.style.top = Math.round(Math.max(4, Math.min(vh - bh - 4, rawTop))) + "px";
      badge.classList.add("visible");
    }, { passive: true });
    document.addEventListener("scroll", hide, { capture: true, passive: true });
    document.addEventListener("mousedown", hide, { capture: true, passive: true });
    document.addEventListener("mouseleave", hide, { passive: true });
  }
  function relAgo(ms) {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    const u = [[31536e3, "年"], [2592e3, "个月"], [604800, "周"], [86400, "天"], [3600, "小时"], [60, "分钟"]];
    for (const [n, w] of u) if (s >= n) return Math.floor(s / n) + " " + w;
    return s + " 秒";
  }
  // ---------- webui-parity-20261124：用量与运行中计时，格式照搬电脑上 chatListRenderer / module-2211（dsh 写法） ----------
  const uNum = (v) => typeof v === "number" && isFinite(v) && v > 0 ? v : 0;
  function uCompact(v) { const n = Math.round(uNum(v)); const sc = (c) => c >= 100 ? String(Math.round(c)) : String(Math.round(c * 10) / 10); return n < 1e3 ? String(n) : n < 1e6 ? sc(n / 1e3) + "K" : sc(n / 1e6) + "M"; }
  const uTps = (v) => { const c = Math.max(0, typeof v === "number" && isFinite(v) ? v : 0); return c >= 10 ? String(Math.round(c)) : String(Math.round(c * 10) / 10); };
  const uExact = (v) => Math.round(uNum(v)).toLocaleString("en-US") + " tok";
  const dshRun = (ms) => { const t = Math.max(0, Math.floor((Number(ms) || 0) / 1e3)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60; return (h > 0 ? h + "小时" : "") + (t >= 60 ? m + "分" : "") + (t % 60) + "秒"; };
  const dshTurn = (ms) => dshRun(Math.max(1e3, Number(ms) || 0));
  const dshStats = (ms) => { const x = Math.max(0, Number(ms) || 0) / 1e3; if (x < 60) return Math.round(x * 10) / 10 + "秒"; const w = Math.round(x); return Math.floor(w / 60) + "分" + (w % 60) + "秒"; };
  const dshLive = (ms) => { const d = Math.max(0, Math.floor((Number(ms) || 0) / 100)), t = Math.floor(d / 10), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60; return (h > 0 ? h + "小时" : "") + (t >= 60 ? m + "分" : "") + (t % 60) + "." + (d % 10) + "秒"; };
  // 缓存命中百分比：逐字照搬电脑上的 ocFormatCacheHitPercent（dsh formatCacheHitPercent）
  function ocRoundedPercentUnits(cacheReadTokens, denominator, decimalPlaces) {
    const scale = (decimalPlaces === 0 ? 1 : 10) * 100;
    const doubledScale = scale * 2;
    const denominatorQuotient = Math.floor(denominator / doubledScale);
    const denominatorRemainder = denominator % doubledScale;
    let lower = 0;
    let upper = scale;
    while (lower < upper) {
      const candidate = Math.floor((lower + upper + 1) / 2);
      const factor = candidate * 2 - 1;
      if (cacheReadTokens >= factor * denominatorQuotient + Math.ceil(factor * denominatorRemainder / doubledScale)) lower = candidate;
      else upper = candidate - 1;
    }
    return lower;
  }
  function ocDisplayPercentUnits(units, decimalPlaces) {
    if (decimalPlaces === 0) return String(units);
    const whole = Math.floor(units / 10);
    const tenths = units % 10;
    return tenths === 0 ? String(whole) : `${whole}.${tenths}`;
  }
  function ocFormatCacheHitPercent(cacheReadTokens, promptTokens, decimalPlaces = 0) {
    if (promptTokens === 0) return null;
    const missedInputTokens = promptTokens - cacheReadTokens;
    if (missedInputTokens === 0) return "100";
    const roundedUnits = ocRoundedPercentUnits(cacheReadTokens, promptTokens, decimalPlaces);
    if (roundedUnits < (decimalPlaces === 0 ? 100 : 1e3)) return ocDisplayPercentUnits(roundedUnits, decimalPlaces);
    let distinguishingPlaces = 1;
    let scaledDoubleGap = missedInputTokens * 200;
    const denominatorTens = Math.floor(promptTokens / 10);
    while (scaledDoubleGap <= denominatorTens) {
      scaledDoubleGap *= 10;
      distinguishingPlaces += 1;
    }
    const denominatorOnes = promptTokens % 10;
    let roundedLoss = 5;
    for (let loss = 1; loss < 5; loss += 1) {
      const factor = loss * 2 + 1;
      const threshold = factor * denominatorTens + Math.floor(factor * denominatorOnes / 10);
      if (scaledDoubleGap <= threshold) {
        roundedLoss = loss;
        break;
      }
    }
    return `99.${"9".repeat(distinguishingPlaces - 1)}${10 - roundedLoss}`;
  }
  function uCacheHit(u, places) {
    const p = ocFormatCacheHitPercent(Math.round(uNum(u.cacheRead)), Math.round(uNum(u.input) + uNum(u.cacheRead) + uNum(u.cacheWrite)), places);
    return p === null ? void 0 : p + "%";
  }
  const uHasTokens = (u) => !!u && typeof u === "object" && !u.duty && uNum(u.reportedSteps) > 0 && uNum(u.total) > 0;
  const uValidTps = (u) => {
    if (!u || typeof u !== "object") return void 0;
    const tps = u.tps;
    if (typeof tps !== "number" || !Number.isFinite(tps) || tps <= 0 || tps > 5e3) return void 0;
    if (typeof u.speedMs === "number" && Number.isFinite(u.speedMs) && u.speedMs < 100) return void 0;
    return tps;
  };
  const uSessionTps = (ss) => {
    if (!ss || typeof ss !== "object") return void 0;
    const tok = uNum(ss.speedTokens), ms = uNum(ss.speedMs);
    if (tok <= 0 || ms < 100) return void 0;
    const tps = tok / (ms / 1e3);
    return Number.isFinite(tps) && tps > 0 && tps <= 5e3 ? tps : void 0;
  };
  function usagePanel(u) {
    const panel = el("div", "allde-usage-panel"), reported = uHasTokens(u);
    const rows = (list) => { const dl = el("dl", "allde-usage-panel-details"); for (const [k, v, x] of list) { if (v === void 0 || v === "") continue; dl.appendChild(el("dt", "", k)); const dd = el("dd", "", v); if (x) dd.appendChild(el("span", "allde-usage-panel-sub", x)); dl.appendChild(dd); } return dl; };
    const models = Array.isArray(u.models) ? u.models.join(", ") : "";
    const route = models ? (u.provider ? u.provider + " / " + models : models) : u.provider;
    if (reported) {
      const title = el("div", "allde-usage-panel-title"), tl = el("span", "allde-usage-panel-title-label");
      tl.appendChild(el("span", "codicon codicon-database")); tl.appendChild(el("span", "", "本轮用量")); title.appendChild(tl);
      title.appendChild(el("span", "allde-usage-panel-title-value", (u.estimatedTokens ? "\u2248" : "") + uExact(u.total))); panel.appendChild(title);
      panel.appendChild(el("div", "allde-usage-panel-rule"));
      panel.appendChild(rows([["提供方 / 模型", route], ["Token 回报", u.estimatedTokens ? "网关估算（上游未返回官方计数）" : u.steps > u.reportedSteps ? u.reportedSteps + " / " + u.steps + " 步" : u.partial ? "仅包含已回报的分项" : void 0], ["缓存命中", uCacheHit(u, 1)], ["未缓存输入", uNum(u.input) ? uExact(u.input) : void 0], ["缓存读取", uNum(u.cacheRead) ? uExact(u.cacheRead) : void 0], ["缓存写入", uNum(u.cacheWrite) ? uExact(u.cacheWrite) : void 0], ["输出", uNum(u.output) ? uExact(u.output) : void 0, uNum(u.reasoning) ? "（其中推理 " + uExact(u.reasoning) + "）" : void 0]]));
    }
    const validTps = reported ? uValidTps(u) : void 0;
    const perfRows = [["输出速度", validTps !== void 0 ? uTps(validTps) + " tok/s" : void 0], ["首 token", u.ttftMs != null && uNum(u.ttftMs) ? dshStats(u.ttftMs) + (uNum(u.ttftCount) > 1 ? "（平均）" : "") : void 0], ["模型用时", uNum(u.llmMs) ? dshStats(u.llmMs) : void 0], ["工具调用用时", uNum(u.toolMs) ? dshStats(u.toolMs) : void 0], ["本轮用时", uNum(u.durationMs) ? dshTurn(u.durationMs) : void 0], ["步数", uNum(u.steps) ? String(u.steps) : void 0]];
    if (perfRows.some(([, v]) => v !== void 0 && v !== "")) {
      panel.appendChild(el("div", "allde-usage-panel-section", "性能"));
      panel.appendChild(rows(perfRows));
    }
    const ss = !u.duty ? u.session : null;
    if (ss && uNum(ss.turns)) {
      const rep = uNum(ss.reportedSteps) > 0 && uNum(ss.total) > 0;
      const ssTps = rep ? uSessionTps(ss) : void 0;
      panel.appendChild(el("div", "allde-usage-panel-section", "会话统计"));
      panel.appendChild(rows([["轮次", uNum(ss.steps) ? ss.turns + " 轮 · " + uNum(ss.steps) + " 步" : ss.turns + " 轮"], ["Token 用量", rep ? uExact(ss.total) : void 0], ["缓存命中", rep ? uCacheHit(ss, 0) : void 0], ["输出", rep && uNum(ss.output) ? uExact(ss.output) : void 0], ["输出速度", ssTps !== void 0 ? uTps(ssTps) + " tok/s" : void 0], ["首 token", uNum(ss.ttftCount) && uNum(ss.ttftMsTotal) ? dshStats(uNum(ss.ttftMsTotal) / ss.ttftCount) + "（平均）" : void 0], ["模型用时", uNum(ss.llmMs) ? dshStats(ss.llmMs) : void 0], ["工具调用用时", uNum(ss.toolMs) ? dshStats(ss.toolMs) : void 0]]));
    }
    return panel;
  }
  // 悬停卡片：电脑上是 workbench hover，这里一个浮层（悬停或轻点打开，移开 / 点别处关闭）
  let uHover = null;
  function hideUsageHover() { if (uHover) { uHover.remove(); uHover = null; } }
  function attachUsageHover(anchor, getUsage) {
    const show = () => {
      hideUsageHover();
      const cur = getUsage();
      if (!uHasTokens(cur)) return;
      const h = el("div", "monaco-hover workbench-hover oc-wr-usage-hover"); const hc = el("div", "monaco-hover-content"); hc.appendChild(usagePanel(cur)); h.appendChild(hc);
      document.body.appendChild(h); uHover = h; h._a = anchor;
      const r = anchor.getBoundingClientRect(), hw = h.offsetWidth, hh = h.offsetHeight;
      h.style.left = Math.max(6, Math.min(window.innerWidth - hw - 6, r.left)) + "px";
      h.style.top = (r.top - hh - 6 >= 6 ? r.top - hh - 6 : r.bottom + 6) + "px";
    };
    let tm = 0;
    anchor.addEventListener("mouseenter", () => { clearTimeout(tm); tm = setTimeout(show, 300); });
    anchor.addEventListener("mouseleave", () => { clearTimeout(tm); tm = setTimeout(() => { if (uHover && uHover._a === anchor && !uHover.matches(":hover")) hideUsageHover(); }, 200); });
    anchor.addEventListener("click", (e) => { e.stopPropagation(); if (uHover && uHover._a === anchor) hideUsageHover(); else show(); });
    anchor.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); } else if (e.key === "Escape") hideUsageHover(); });
  }
  document.addEventListener("pointerdown", (e) => { if (uHover && !uHover.contains(e.target) && !(uHover._a && uHover._a.contains(e.target))) hideUsageHover(); }, true);
  document.addEventListener("mouseover", (e) => { if (uHover && !uHover.contains(e.target) && !(uHover._a && uHover._a.contains(e.target))) { clearTimeout(uHover._t); uHover._t = setTimeout(() => { if (uHover && !uHover.matches(":hover") && !(uHover._a && uHover._a.matches(":hover"))) hideUsageHover(); }, 250); } });
  function usagePill(fd, u, sep) {
    if (!u || typeof u !== "object") return;
    const reported = uHasTokens(u);
    if (!reported) {
      if (uNum(u.durationMs) && !fd.querySelector?.(".chat-response-elapsed")) { sep(); fd.appendChild(el("span", "allde-usage-meta", dshTurn(u.durationMs))); }
      if (!u.duty && u.cost && u.cost.text) { if (!fd.childElementCount) sep(); const cp = el("span", "allde-usage-pill allde-turn-cost", "\u00b7 " + (u.cost.approx ? "\u2248" : "") + u.cost.text); if (u.cost.source) cp.title = (u.cost.title || "实际消耗") + "\n" + u.cost.source; fd.appendChild(cp); }
      return;
    }
    sep();
    const pill = el("span", "allde-usage-pill"); pill.tabIndex = 0; pill.setAttribute("role", "button");
    pill.appendChild(el("span", "codicon codicon-database")); pill.appendChild(el("span", "allde-usage-pill-label", (u.partial ? "已回报 " : "用量 ") + (u.estimatedTokens ? "\u2248" : "") + uCompact(u.total) + " tok"));
    pill.setAttribute("aria-label", "本轮用量 " + uExact(u.total));
    fd.appendChild(pill);
    if (!u.duty && u.cost && u.cost.text) { const cp = el("span", "allde-usage-pill allde-turn-cost", "\u00b7 " + (u.cost.approx ? "\u2248" : "") + u.cost.text); if (u.cost.source) cp.title = (u.cost.title || "实际消耗") + "\n" + u.cost.source; fd.appendChild(cp); }
    const meta = [];
    if (typeof u.tps === "number" && Number.isFinite(u.tps) && u.tps > 0 && u.tps <= 5e3 && !(typeof u.speedMs === "number" && Number.isFinite(u.speedMs) && u.speedMs < 100)) meta.push(uTps(u.tps) + " tok/s");
    if (uNum(u.durationMs) && !fd.querySelector?.(".chat-response-elapsed")) meta.push(dshTurn(u.durationMs)); // allde-footer-duration-20261215：用时已在最前面就不重复
    if (meta.length) fd.appendChild(el("span", "allde-usage-meta", meta.join(" \u00b7 ")));
    attachUsageHover(pill, () => u);
  }
  // 运行中那一行：只有拿到真实 token 用量时才显示「· 1.2K tok」及悬停清单，未返回/值守时不显示 0 tok
  const RC = { label: null, tok: null, pill: null, showTok: false, start: 0, id: "", raf: 0, last: "" };
  function runClock(t) {
    const c = el("div", "allde-run-clock active"); c.appendChild(el("span", "allde-run-clock-dot")).setAttribute("aria-hidden", "true");
    const label = el("span", "allde-run-clock-label"); c.appendChild(label);
    const tok = el("span", "allde-usage-pill allde-run-clock-tokens"); tok.tabIndex = 0; tok.setAttribute("role", "button");
    const tl = el("span", "allde-usage-pill-label"); tok.appendChild(tl); c.appendChild(tok);
    const isDutyTurn = String(t.model || "").includes("oc-duty:");
    const lu = !isDutyTurn && S.live && S.live.id === t.id ? S.live.usage : null;
    const showTok = uHasTokens(lu);
    tok.style.display = showTok ? "" : "none";
    tl.textContent = showTok ? ((lu.estimatedTokens || uNum(lu.estimatedOutput)) ? "\u2248" : "") + uCompact(lu.total) + " tok" : "";
    const start = t.time && t.time <= Date.now() + 5e3 ? t.time : Date.now();
    attachUsageHover(tok, () => S.live && S.live.id === t.id && uHasTokens(S.live.usage) ? { ...S.live.usage, durationMs: Math.max(uNum(S.live.usage.durationMs), Date.now() - start) } : null);
    Object.assign(RC, { label, tok: tl, pill: tok, showTok, start, id: t.id, last: "", made: Date.now() });
    const phase = performance.now(); c.style.setProperty("--oc-run-phase", -(phase % 1500) + "ms"); c.style.setProperty("--oc-dot-phase", -(phase % 1200) + "ms");
    paintClock(); if (!RC.raf) RC.raf = requestAnimationFrame(clockTick);
    return { el: c, label };
  }
  function paintClock() { const txt = "运行中，用时 " + dshLive(Date.now() - RC.start) + (RC.showTok ? " \u00b7" : ""); if (txt !== RC.last) { RC.last = txt; RC.label.textContent = txt; } }
  let rcPaint = 0;
  function clockTick(now) {
    RC.raf = 0;
    // 新建的这一行可能还没挂进文档（换对话 / 首屏时列表稍后才插入）：再等一会儿，确实被移除了才停
    if (!RC.label || (!RC.label.isConnected && Date.now() - RC.made > 3e3)) { RC.label = null; return; }
    if (now - rcPaint >= 50) {
      rcPaint = now; paintClock();
      const seconds = RC.label.ocThinkingSeconds;
      if (seconds) {
        const value = thinkingSeconds(Date.now() - Number(seconds.dataset.since));
        if (seconds.textContent !== value) seconds.textContent = value;
      }
    }
    RC.raf = requestAnimationFrame(clockTick);
  }
  function setLiveUsage(d) {
    if (!d || !d.usage) return;
    S.live = d;
    if (RC.tok && RC.tok.isConnected && RC.id === d.id) {
      RC.showTok = uHasTokens(d.usage);
      if (RC.pill) RC.pill.style.display = RC.showTok ? "" : "none";
      RC.tok.textContent = RC.showTok ? ((d.usage.estimatedTokens || uNum(d.usage.estimatedOutput)) ? "\u2248" : "") + uCompact(d.usage.total) + " tok" : "";
      paintClock();
    }
  }
  // 电脑上的用时写法：「45秒」「2分5秒」
  const secText = (ms) => !ms ? "" : ms < 1e3 ? Math.round(ms) + "毫秒" : dshRun(ms);
  // 聊天：原生结构 .interactive-item-container.interactive-request / .interactive-response > .header + .value > 各内容部分
  function renderChat(c) {
    const prevSig = S.chat && S.chat.key === c.key ? S.chat.revision + ":" + S.chat.active : "";
    S.chat = c;
    $("chat-session").classList.remove("oc-wr-welcome-visible");
    $("chat-title").textContent = c.title;
    $("chat-sub").textContent = (c.own ? "" : (c.workspace.name || "其它工作区") + " · 只读 · ") + (c.active ? "正在生成" : timeText(c.lastMessageAt));
    $("chat-status").className = "oc-wr-status-dot" + (c.active ? " running" : "");
    if (prevSig === c.revision + ":" + c.active && $("chat-body").childElementCount && !S.chatForce) { updateComposer(); return; }
    S.chatForce = false;
    if (!pendingChat) S.chatLive = c;
    const open = S.expanded;
    const body = $("chat-body");
    // webui-smooth-20261124：不再清空整个列表再逐个挂回去（每次流式更新都会让整列重排）；按顺序就地对齐，只换掉变了的节点
    const want = [];
    let fastOnly = true;
    // M3：内容没变的轮次直接复用旧 DOM（展开状态、闪光/入场动画都不重播）；只重画有变化的轮次。新出现的轮次用应用的 chatSmoothRise 入场。
    const prevCache = S.turnDom && S.turnDom.key === S.chatKey ? S.turnDom.map : null;
    const cache = new Map(); let added = false;
    if (!c.turns.length) { want.push(chatWelcome()); fastOnly = false; }
    // r6：电脑上「还原检查点」后，检查点这一轮及之后的轮次在聊天里隐藏（下次发送时才真正删除）；上一轮回复下面显示「已还原检查点 · 恢复」
    const ctl = ctlFor(c);
    const ckIdx = ctl && ctl.checkpoint ? c.turns.findIndex((t) => t.id === ctl.checkpoint) : -1;
    const turns = ckIdx >= 0 ? c.turns.slice(0, ckIdx) : c.turns;
    const lastTi = turns.length - 1;
    turns.forEach((t, ti) => {
      const flags = "|" + (ti === lastTi) + "|" + c.own + "|" + c.active + "|" + S.ctlSig + "|" + (ckIdx >= 0);
      const sig = JSON.stringify(t) + flags;
      const old = prevCache && prevCache.get(t.id);
      if (old && old.sig === sig) { want.push(old.rq, old.rs); cache.set(t.id, old); return; }
      // 流式快路径：这一轮只有最后一段正文 / 思考在变长 → 不重建这一轮，只把新文字平滑地续上
      const loading0 = t.state === "pending", lp = t.parts.length - 1, lpart = t.parts[lp];
      const tailable = loading0 && lpart && (lpart.type === "md" || lpart.type === "thinking");
      const shape = tailable ? JSON.stringify(Object.assign({}, t, { parts: t.parts.map((p, i) => (i === lp ? Object.assign({}, p, { text: "" }) : p)) })) + flags : "";
      if (old && shape && old.shape === shape && old.tail && old.tail.pi === lp && old.tail.el.isConnected) {
        setTail(old.tail, lpart.text);
        if (old.clockLabel && RC.label !== old.clockLabel) { RC.label = old.clockLabel; RC.made = Date.now(); RC.last = ""; }
        if (RC.label && !RC.raf) RC.raf = requestAnimationFrame(clockTick);
        want.push(old.rq, old.rs); cache.set(t.id, Object.assign({}, old, { sig })); return;
      }
      fastOnly = false;
      const fresh = prevCache && !old;
      let tail = null, clockLabel = null;
      wrInstallChatHoverTime();
      const [rq, rqc] = chatRow("request");
      const req = el("div", "interactive-item-container interactive-request");
      req.dataset.ocRowTs = String(t.time || Date.now());
      req.appendChild(itemHeader(false));
      const rv = el("div", "value");
      const userLong = t.user.length > 900 || t.user.split("\n").length > 14;
      const bubble = el("div", "chat-markdown-part rendered-markdown"); const ptxt = el("p", "chat-request-text"); ptxt.textContent = t.user; ptxt.dataset.ocAppearedAt = String(t.time || Date.now()); bubble.appendChild(ptxt);
      rv.appendChild(clampable(bubble, S.chatKey + ":u:" + t.id, userLong));
      req.appendChild(rv);
      const tsc = el("div", "chat-request-timestamp-container"); const ts = el("span", "chat-request-timestamp", timeText(t.time)); ts.tabIndex = 0; tsc.appendChild(ts); req.appendChild(tsc);
      req.appendChild(requestHover(t, ti === lastTi));
      rqc.appendChild(req); want.push(rq);

      const [rs, rsc] = chatRow("response");
      const loading = t.state === "pending";
      const resp = el("div", "interactive-item-container interactive-response" + (ti === lastTi ? " chat-most-recent-response" : "") + (loading ? " chat-response-loading" : ""));
      const respBaseTs = t.time || Date.now();
      resp.dataset.ocRowTs = String(respBaseTs);
      resp.appendChild(itemHeader(true));
      const value = el("div", "value");
      const edits = [], mdTexts = [];
      let runningRun = [], rtSeq = 0;
      const flushRunningTools = () => {
        if (!runningRun.length) return;
        const rtKey = "rt:" + S.chatKey + ":" + (t.id || ti) + ":" + (rtSeq++);
        const det = el("details", "oc-running-tasks-group");
        det.open = open.has(rtKey);
        const sum = el("summary", "oc-running-tasks-summary");
        sum.appendChild(el("span", "codicon codicon-loading codicon-modifier-spin oc-rt-spin"));
        sum.appendChild(el("span", "oc-rt-label", runningRun.length === 1 ? "1 task running" : runningRun.length + " tasks running"));
        sum.appendChild(el("span", "codicon codicon-chevron-right oc-rt-chev"));
        sum.onclick = (e) => { e.preventDefault(); e.stopPropagation(); det.open = !det.open; if (det.open) S.expanded.add(rtKey); else S.expanded.delete(rtKey); };
        const itemsBox = el("div", "oc-running-tasks-items");
        for (const node of runningRun) itemsBox.appendChild(node);
        det.append(sum, itemsBox);
        value.appendChild(det);
        runningRun = [];
      };
      const wrStampMdBlocks = (mdEl, baseId, blockTimes, listTimes, fallbackTs, streaming) => {
        if (!mdEl) return;
        Array.from(mdEl.children).forEach((ch, bi) => {
          const expTs = Array.isArray(blockTimes) && typeof blockTimes[bi] === "number" && blockTimes[bi] > 0 ? blockTimes[bi] : 0;
          const fbComplete = Array.isArray(blockTimes) && blockTimes.length ? (blockTimes[Math.min(bi, blockTimes.length - 1)] || fallbackTs) : fallbackTs;
          const bTs = expTs || wrCacheTs(baseId + ":b:" + bi, streaming ? Date.now() : fbComplete);
          if (ch.tagName === "UL" || ch.tagName === "OL") {
            const lis = ch.querySelectorAll("li");
            if (lis.length) {
              delete ch.dataset.ocAppearedAt;
              const liArr = listTimes && Array.isArray(listTimes[bi]) ? listTimes[bi] : null;
              lis.forEach((li, liIdx) => {
                const expLi = liArr && typeof liArr[liIdx] === "number" && liArr[liIdx] > 0 ? liArr[liIdx] : 0;
                const liComplete = liArr && liArr.length ? (liArr[Math.min(liIdx, liArr.length - 1)] || bTs) : bTs;
                li.dataset.ocAppearedAt = String(expLi || wrCacheTs(baseId + ":b:" + bi + ":li:" + liIdx, streaming ? Date.now() : liComplete));
              });
              return;
            }
          }
          ch.dataset.ocAppearedAt = String(bTs);
        });
      };
      t.parts.forEach((p, pi) => {
        const id = "part:" + JSON.stringify([S.chatKey, t.id || ti, p.type, pi]);
        const pTs = p.appearedAt || wrCacheTs(id, loading ? Date.now() : respBaseTs);
        if (p.type === "tool" && !p.done) {
          const tp = toolPart(p, id, open.has(id));
          for (const node of tp.querySelectorAll(".chat-confirmation-widget-title, .progress-container, .chat-collapsible-io-part > *")) node.dataset.ocAppearedAt = String(pTs);
          runningRun.push(tp);
          return;
        }
        flushRunningTools();
        if (p.type === "md") { mdTexts.push(p.text); const streaming = loading && pi === t.parts.length - 1; const d = el("div", "chat-markdown-part rendered-markdown"); const tl = makeTail(d, t.id, pi, p.text, streaming, fresh); if (tl) tail = tl; wrStampMdBlocks(d, id, p.blockTimes, p.listTimes, pTs, streaming); value.appendChild(clampable(d, S.chatKey + ":m:" + t.id + ":" + pi, p.text.length > 6000 || p.text.split("\n").length > 80)); }
        else if (p.type === "tool") {
          const tp = toolPart(p, id, open.has(id));
          for (const node of tp.querySelectorAll(".chat-confirmation-widget-title, .progress-container, .chat-collapsible-io-part > *")) node.dataset.ocAppearedAt = String(pTs);
          value.appendChild(tp);
        }
        else if (p.type === "thinking") {
          const streaming = loading && pi === t.parts.length - 1 && !Number.isFinite(p.step?.end);
          const start = p.step?.start || p.appearedAt || (streaming ? pTs : 0);
          const end = p.step?.end ?? t.parts[pi + 1]?.appearedAt;
          const box = thinkingPart(p, id, open.has(id), streaming, start, end);
          for (const node of box.querySelectorAll(".chat-used-context-label > .monaco-button, .chat-thinking-item")) node.dataset.ocAppearedAt = String(pTs);
          const md = box.querySelector(".chat-thinking-item > .rendered-markdown");
          const tl = md && makeTail(md, t.id, pi, p.text, streaming, fresh);
          if (tl) tail = tl;
          wrStampMdBlocks(md, id + ":th", p.blockTimes, p.listTimes, pTs, streaming);
          value.appendChild(box);
        }
        else if (p.type === "edit") edits.push(p);
        else if (p.type === "confirm" || p.type === "warning" || p.type === "progress") {
          const note = noteRow(p.type === "progress" ? "info" : "warning", p.type === "confirm" ? "确认：" + p.text : p.text);
          note.dataset.ocAppearedAt = String(pTs);
          value.appendChild(note);
        }
      });
      flushRunningTools();
      if (loading && !t.parts.length) value.appendChild(progressRow("loading", "正在生成", { shimmer: true, cls: "oc-wr-working" }));
      if (t.state === "cancelled") value.appendChild(noteRow("debug-stop", "已停止"));
      if (t.state === "failed") value.appendChild(errorWidget(t.error || "未知错误"));
      if (t.state === "input") value.appendChild(noteRow("warning", "等待输入或确认"));
      resp.appendChild(value);
      if (edits.length) { const tf = el("div", "oc-turn-files"); tf.appendChild(changesCard(edits, "chg:" + S.chatKey + ":" + (t.id || ti))); resp.appendChild(tf); }
      if (loading) {
        const rc = runClock(t); clockLabel = rc.label;
        clockLabel.ocThinkingSeconds = value.querySelector(".oc-thinking-seconds[data-since]");
        resp.appendChild(rc.el);
      }
      const doneAt = t.completedAt || (t.time && t.elapsedMs ? t.time + t.elapsedMs : 0);
      const showBranch = ti === lastTi && !loading && ckIdx < 0 && canRetry() && branchVisible();
      resp.appendChild(footerToolbar(loading ? null : { at: doneAt, elapsedMs: t.elapsedMs, model: modelNameOf(t.model), details: t.details, usage: t.usage }, mdTexts.join("\n\n"), ti === lastTi && !loading && canRetry() && ckIdx < 0 ? t.user : null, showBranch, t.id));
      if (ckIdx >= 0 && ti === lastTi) resp.appendChild(restoredBar(ctl));
      rsc.appendChild(resp); want.push(rs);
      if (fresh && motionOn()) { added = true; for (const r of [rq, rs]) { r.classList.add("chat-smooth-animate-rise", "oc-wr-enter"); r.addEventListener("animationend", () => r.classList.remove("chat-smooth-animate-rise", "oc-wr-enter"), { once: true }); } }
      cache.set(t.id, { sig, shape, tail, clockLabel, rq, rs });
    });
    S.turnDom = { key: S.chatKey, map: cache };
    // 就地对齐：已经在正确位置的节点一个都不动
    let cur = body.firstChild;
    for (const n of want) { if (n === cur) { cur = cur.nextSibling; continue; } body.insertBefore(n, cur); }
    while (cur) { const nx = cur.nextSibling; body.removeChild(cur); cur = nx; }
    if (!fastOnly) syncInfiniteAnimations(body);
    updateComposer();
    if (stick) scrollBottom(added);
    updateJump();
  }
  // webui-smooth-20261124：正在生成的最后一段文字按帧逐步显示（电脑上的回复是一个字一个字流出来的；共享记录约 0.2 秒一批，
  // 这里把每批新文字在约 0.25 秒内匀速补齐，看起来连续而不是一块一块跳），关掉动效时直接显示
  function makeTail(node, turnId, pi, text, streaming, fresh) {
    const key = turnId + ":" + pi, prev = S.tail && S.tail.key === key ? S.tail : null;
    let shown = text.length;
    if (prev && prev.shown < text.length && text.startsWith(prev.target.slice(0, prev.shown))) shown = prev.shown;
    else if (streaming && fresh && motionOn()) shown = 0;
    if (!streaming && shown >= text.length) { node.innerHTML = markdown(text); return null; }
    const tail = { key, pi, el: node, target: text, shown, raf: 0, at: 0, paintAt: 0, cost: 0 };
    if (prev && prev.raf) { cancelAnimationFrame(prev.raf); prev.raf = 0; }
    S.tail = tail;
    paintTail(tail);
    if (tail.shown < text.length) tail.raf = requestAnimationFrame(() => stepTail(tail));
    return tail;
  }
  function setTail(tail, text) {
    if (S.tail !== tail) { if (S.tail && S.tail.raf) cancelAnimationFrame(S.tail.raf); S.tail = tail; }
    if (text === tail.target) return;
    if (!motionOn() || !text.startsWith(tail.target.slice(0, tail.shown))) { tail.target = text; tail.shown = text.length; paintTail(tail); return; }
    tail.target = text;
    if (!tail.raf) { tail.at = 0; tail.raf = requestAnimationFrame(() => stepTail(tail)); }
  }
  function paintTail(tail) {
    const t0 = performance.now();
    tail.el.innerHTML = markdown(tail.target.slice(0, tail.shown));
    tail.cost = performance.now() - t0; tail.paintAt = t0;
    if (stick) { const s = $("chat-scroll"); if (performance.now() >= smoothUntil) s.scrollTop = s.scrollHeight; }
  }
  function stepTail(tail) {
    tail.raf = 0;
    if (!tail.el.isConnected || S.tail !== tail) return;
    const t = performance.now(), dt = tail.at ? Math.min(100, t - tail.at) : 16; tail.at = t;
    const left = tail.target.length - tail.shown;
    if (left <= 0) return;
    let n = Math.max(1, Math.ceil(left * dt / 250), Math.ceil(dt * 0.03));
    let end = Math.min(tail.target.length, tail.shown + n);
    const cc = tail.target.charCodeAt(end - 1); if (cc >= 0xd800 && cc <= 0xdbff && end < tail.target.length) end++;
    tail.shown = end;
    // 长回复 markdown 重排要时间：按上一次的耗时放慢重画频率，最慢每 4 倍耗时画一次
    if (tail.shown >= tail.target.length || t - tail.paintAt >= Math.max(33, tail.cost * 4)) paintTail(tail);
    if (tail.shown < tail.target.length) tail.raf = requestAnimationFrame(() => stepTail(tail));
  }
  // 整段重画的轮次里，无限循环的动画（闪光、转圈、脉冲）统一对齐到文档时间轴起点，重画前后相位连续，不会跳一下
  function syncInfiniteAnimations(root) {
    if (!root.getAnimations) return;
    try { for (const a of root.getAnimations({ subtree: true })) { const t = a.effect && a.effect.getTiming && a.effect.getTiming(); if (t && t.iterations === Infinity && a.startTime !== 0) a.startTime = 0; } } catch {}
  }
  const canRetry = () => !!(S.chatKey && S.chat?.key === S.chatKey && S.chat.own && !S.chat.active);
  // ---------- r6：电脑上的检查点 / 多模型分支 / 思考强度（GET sessions/control，027 allde.chat.webChatControl） ----------
  // 只对当前打开、本工作区、不在生成中的对话显示检查点；电脑上没加载这个对话时也显示（点了会先在电脑上打开它）
  function ctlFor(c) {
    const k = S.ctl;
    if (!k || !k.supported || k.key !== S.chatKey || !k.checkpoints || !c || !c.own || c.active) return null;
    if (!k.loaded || !k.editing) return null;
    return k;
  }
  function branchVisible() {
    const b = S.ctl && S.ctl.supported && S.ctl.key === S.chatKey ? S.ctl.branch : null;
    if (!b || !b.enabled) return false;
    return b.focused && !!b.eligible && b.models > 0;
  }
  const ctlSigOf = (r) => r && r.supported ? [r.key, r.checkpoints, r.checkpoint, r.canRedo, r.editing, r.loaded, r.branch ? [r.branch.enabled, r.branch.models, r.branch.focused, r.branch.eligible].join(",") : "-"].join("|") : "x";
  let ctlWriteGen = 0, ctlWriting = 0;
  async function loadCtl() {
    const owner = viewToken(), key = owner.key;
    if (!key || S.ctlBusy?.epoch === owner.epoch || ctlWriting > 0) return;
    const wg = ctlWriteGen;
    S.ctlBusy = owner;
    try {
      const r = await api("sessions/control" + (key ? "?key=" + key : ""));
      if (!sameView(owner) || S.ctlBusy !== owner || ctlWriting > 0 || wg !== ctlWriteGen) return;
      r.key = key;
      const sig = ctlSigOf(r), changed = sig !== S.ctlSig;
      S.ctl = r; S.ctlSig = sig;
      updateEffort(); updateModelStatus();
      if (changed && S.chat && S.chatKey) { S.chatForce = true; renderChat(S.chat); }
    } catch (e) { /* 旧版电脑端没有这个接口：不显示这些按钮 */ }
    finally { if (S.ctlBusy === owner) S.ctlBusy = null; }
  }
  // 请求行上方的检查点条（电脑上 .checkpoint-container）：第一轮是「重新开始」，之后是「还原检查点」；点一次进入确认态（再点执行，× 取消）
  function checkpointBar(t, first) {
    const owner = viewToken();
    const ck = el("div", "checkpoint-container" + (S.ckTap === t.id ? " group-hovered" : "")); ck.dataset.turn = t.id; ck.appendChild(el("div", "checkpoint-line-left"));
    const tb = el("div", "monaco-toolbar"), ab = el("div", "monaco-action-bar"), ul = el("ul", "actions-container"); ul.setAttribute("role", "toolbar");
    const li = el("li", "action-item menu-entry chat-restore-checkpoint-item");
    const label = first ? "重新开始" : "还原检查点", aria = first ? "清除聊天并撤销所有更改" : "将工作区和聊天还原到此点";
    const a = el("a", "action-label", label); a.setAttribute("role", "button"); a.tabIndex = 0; a.setAttribute("aria-label", aria); a.title = aria;
    const x = el("a", "action-label chat-restore-checkpoint-cancel hidden"); x.setAttribute("role", "button"); x.tabIndex = -1; x.title = first ? "取消重新开始" : "取消还原检查点"; x.setAttribute("aria-label", x.title); x.appendChild(el("span", "codicon codicon-close-compact"));
    const reset = () => { li.classList.remove("confirming"); x.classList.add("hidden"); a.textContent = label; };
    a.onclick = (e) => {
      e.stopPropagation();
      if (!li.classList.contains("confirming")) { li.classList.add("confirming"); x.classList.remove("hidden"); a.textContent = first ? "确认重新开始" : "确认还原"; a.insertBefore(el("span", "codicon codicon-discard"), a.firstChild); return; }
      reset(); restoreCheckpoint(owner, t);
    };
    x.onclick = (e) => { e.stopPropagation(); reset(); };
    li.append(a, x); ul.appendChild(li); ab.appendChild(ul); tb.appendChild(ab); ck.appendChild(tb);
    ck.appendChild(el("div", "checkpoint-line-right"));
    return ck;
  }
  // 还原后最后一轮回复下面的「已还原检查点 · 恢复」（电脑上 .checkpoint-restore-container，恢复 = 重做）
  function restoredBar(ctl) {
    const owner = viewToken();
    const rc = el("div", "checkpoint-restore-container"); rc.appendChild(el("div", "checkpoint-line-left"));
    rc.appendChild(el("span", "checkpoint-label-text", "已还原检查点"));
    const dot = el("span", "checkpoint-dot-separator", "\u00B7"); dot.setAttribute("aria-hidden", "true"); rc.appendChild(dot);
    const tb = el("div", "monaco-toolbar"), ab = el("div", "monaco-action-bar"), ul = el("ul", "actions-container"); ul.setAttribute("role", "toolbar");
    const off = !ctl.canRedo;
    const li = el("li", "action-item menu-entry" + (off ? " disabled" : "")); const a = el("a", "action-label" + (off ? " disabled" : ""), "恢复"); a.setAttribute("role", "button"); a.tabIndex = 0; a.setAttribute("aria-label", "重新应用放弃的工作区更改和聊天"); a.title = "重新应用放弃的工作区更改和聊天"; if (off) a.setAttribute("aria-disabled", "true");
    a.onclick = () => { if (!off) redoCheckpoint(owner); };
    li.appendChild(a); ul.appendChild(li); ab.appendChild(ul); tb.appendChild(ab); rc.appendChild(tb); rc.appendChild(el("div", "checkpoint-line-right"));
    return rc;
  }
  async function restoreCheckpoint(owner, t) {
    if (!actionView(owner) || !ctlFor(S.chat) || !S.chat.turns.some((x) => x.id === t.id)) return;
    const key = owner.key;
    try {
      status("正在电脑上还原检查点…");
      await api("sessions/" + key + "/checkpoint", { method: "POST", body: { action: "restore", requestId: t.id } });
      if (!sameView(owner)) return;
      // 和电脑上一样：输入框是空的就把这条请求的文字放回去
      const input = $("composer-input"); if (!input.value.trim()) { input.value = t.user; autosize(); updateComposer(); }
      status("已还原检查点"); S.ctlSig = ""; await loadCtl();
    } catch (e) { if (sameView(owner)) fail(e); }
  }
  async function redoCheckpoint(owner) {
    if (!actionView(owner) || !ctlFor(S.chat)?.canRedo) return;
    const key = owner.key;
    try {
      await api("sessions/" + key + "/checkpoint", { method: "POST", body: { action: "redo" } });
      if (!sameView(owner)) return;
      const ck = S.chat && S.ctl && S.chat.turns.find((x) => x.id === S.ctl.checkpoint), input = $("composer-input");
      if (ck && input.value === ck.user) { input.value = ""; autosize(); updateComposer(); }
      status("已恢复"); S.ctlSig = ""; await loadCtl();
    } catch (e) { if (sameView(owner)) fail(e); }
  }
  async function runBranch(owner, turnId) {
    if (!actionView(owner) || !branchVisible() || S.chat.turns.at(-1)?.id !== turnId) return;
    const key = owner.key;
    try { status("正在电脑上用分支模型重答…"); await api("sessions/" + key + "/branch", { method: "POST", body: { requestId: turnId } }); if (!sameView(owner)) return; status("已在电脑上开始多模型分支"); setTimeout(loadCtl, 1500); }
    catch (e) { if (sameView(owner)) fail(e); }
  }
  // 输入框里的模型配置（电脑上 .model-picker-config）：显示电脑上当前模型的思考强度与额外配置，点开切换（写回电脑上的输入框）
  function modelConfigInfo() {
    if (!S.chatKey || S.ctl?.key !== S.chatKey || !S.ctl.supported) return null;
    const mc = S.ctl.modelConfig;
    const fb = S.ctl.effort;
    const cfg = mc && mc.model ? mc : (fb && fb.key && fb.options?.length ? { model: fb.model, modelName: fb.modelName, effort: fb, speed: null, tokens: null, toggles: [], params: [] } : null);
    if (!cfg) return null;
    const hasAny = !!(cfg.effort?.options?.length || cfg.speed?.options?.length || cfg.tokens?.options?.length || cfg.toggles?.length || cfg.params?.length);
    if (!hasAny) return null;
    const m = chosenModel();
    if (m && (m.vendor + "/" + m.id) !== cfg.model) return null;
    return cfg;
  }
  function effortInfo() { return modelConfigInfo()?.effort || null; }
  function updateEffort() {
    const a = $("effort-picker"); if (!a) return;
    const cfg = modelConfigInfo();
    a.classList.toggle("hidden", !cfg);
    a.parentElement.style.columnGap = cfg ? "0px" : "";
    if (!cfg) return;
    const parts = [];
    if (cfg.effort?.options?.length) {
      const o = cfg.effort.options.find((x) => x.value === cfg.effort.value);
      parts.push(o ? o.label : String(cfg.effort.value ?? ""));
    }
    if (cfg.speed?.options?.length && cfg.speed.value != null && (cfg.speed.value !== cfg.speed.defaultValue || !parts.length)) {
      const o = cfg.speed.options.find((x) => x.value === cfg.speed.value);
      parts.push(o ? o.label : String(cfg.speed.value));
    }
    for (const t of cfg.toggles || []) {
      if (t.on) parts.push(t.title || t.key);
    }
    if (!cfg.effort) {
      for (const p of cfg.params || []) {
        if (p.shown) parts.push(p.shown);
      }
    }
    if (cfg.tokens?.options?.length && cfg.tokens.value != null && !parts.length) {
      const o = cfg.tokens.options.find((x) => x.value === cfg.tokens.value);
      parts.push(o ? o.label : String(cfg.tokens.value));
    }
    const lab = parts.filter(Boolean).slice(0, 3).join(" · ") || "额外配置";
    $("effort-label").textContent = lab;
    const t = "模型配置: " + (parts.filter(Boolean).join(", ") || lab);
    a.setAttribute("aria-label", t); a.title = t;
  }
  function showEffortMenu() {
    const owner = viewToken(), cfg = modelConfigInfo(), a = $("effort-picker"); if (!cfg) return;
    const r = a.getBoundingClientRect();
    const items = [];
    const addSection = (sec, fallback, grp) => {
      if (!sec || !sec.options || !sec.options.length) return;
      if (items.length) items.push("-");
      items.push({ label: sec.title || fallback, disabled: true, run: () => {} });
      for (const o of sec.options) {
        items.push({
          label: o.label,
          group: grp,
          checked: o.value === sec.value,
          key: o.value === sec.defaultValue ? "默认" : "",
          title: o.description || "",
          run: () => setModelCfg(owner, cfg.model, sec.key, o.value, (sec.title || fallback) + "：" + o.label)
        });
      }
    };
    addSection(cfg.effort, "思考强度", "mc:effort");
    addSection(cfg.speed, "速度", "mc:speed");
    if (cfg.toggles && cfg.toggles.length) {
      if (items.length) items.push("-");
      items.push({ label: "额外配置", disabled: true, run: () => {} });
      for (const t of cfg.toggles) {
        let on = !!t.on;
        items.push({
          label: t.title || t.key,
          group: "mc:toggle:" + t.key,
          checked: on,
          title: t.description || "",
          run: () => { on = !on; setModelCfg(owner, cfg.model, t.key, on ? "on" : "off", (t.title || t.key) + "：" + (on ? "开" : "关")); }
        });
      }
    }
    for (const p of cfg.params || []) {
      const title = (p.title || p.key) + (p.required ? "（必填）" : "");
      const cur = String(p.value ?? "");
      if (items.length) items.push("-");
      if (p.control === "switch") {
        let on = cur === "true";
        items.push({
          label: title,
          group: "mc:param:" + p.key,
          checked: on,
          title: p.description || "",
          run: () => { on = !on; setModelCfg(owner, cfg.model, p.key, on ? "true" : "false", title + "：" + (on ? "开" : "关")); }
        });
        continue;
      }
      items.push({ label: title, disabled: true, run: () => {} });
      if ((p.control === "single" || p.control === "number") && p.options && p.options.length) {
        for (const o of p.options) {
          items.push({
            label: o.label,
            group: "mc:param:" + p.key,
            checked: cur === String(o.value),
            key: String(o.value) === String(p.defaultValue ?? "") && String(o.value) !== "" ? "默认" : "",
            run: () => setModelCfg(owner, cfg.model, p.key, String(o.value), title + "：" + o.label)
          });
        }
        if (cur && !p.required && p.control === "number") {
          items.push({ label: "清除（不发送）", close: true, run: () => setModelCfg(owner, cfg.model, p.key, "", title + "：已清除") });
        }
        continue;
      }
      if (p.control === "multi" && p.options && p.options.length) {
        let sel = [];
        try { sel = JSON.parse(cur || "[]"); } catch {}
        for (const o of p.options) {
          items.push({
            label: o.label,
            group: "mc:param:" + p.key + ":" + o.value,
            checked: sel.includes(o.value),
            run: () => {
              const has = sel.includes(o.value);
              sel = p.options.map((x) => x.value).filter((v) => v === o.value ? !has : sel.includes(v));
              setModelCfg(owner, cfg.model, p.key, sel.length ? JSON.stringify(sel) : "", title);
            }
          });
        }
        continue;
      }
      items.push({
        label: cur ? (p.shown || cur.slice(0, 20)) + "（点此修改…）" : "未设置（点此输入…）",
        close: true,
        run: async () => {
          const next = await wrPrompt(title + (p.description ? "\n" + p.description : "") + "\n（留空 = 不发送）", cur);
          if (next == null) return;
          setModelCfg(owner, cfg.model, p.key, String(next).trim(), title);
        }
      });
      if (cur && !p.required) {
        items.push({ label: "清除（不发送）", close: true, run: () => setModelCfg(owner, cfg.model, p.key, "", title + "：已清除") });
      }
    }
    addSection(cfg.tokens, "上下文窗口", "mc:tokens");
    a.setAttribute("aria-expanded", "true");
    showMenu(r.left, r.top, items, a);
    const m = $("ctxmenu"), h = m.getBoundingClientRect().height; m.style.top = Math.max(4, r.top - h - 4) + "px";
    m.classList.add("oc-wr-effort-menu");
  }
  async function setModelCfg(owner, model, cfgKey, v, msg) {
    const cfg = modelConfigInfo(); if (!actionView(owner) || cfg?.model !== model) return;
    ctlWriteGen++;
    ctlWriting++;
    try {
      const r = await api("sessions/control/model-config", { method: "POST", body: { key: owner.key, model, cfgKey, value: v } });
      if (!sameView(owner) || modelConfigInfo()?.model !== model) return;
      if (r && S.ctl) {
        if (r.modelConfig) S.ctl.modelConfig = r.modelConfig;
        if (r.effort !== void 0) S.ctl.effort = r.effort;
        updateEffort();
      }
      status((msg || "模型配置已更新") + "（电脑上已同步）");
    } catch (er) { if (sameView(owner)) { fail(er); loadCtl(); } }
    finally { ctlWriting = Math.max(0, ctlWriting - 1); }
  }
  async function setEffort(owner, model, v) {
    const e = effortInfo(); if (!e) return;
    return setModelCfg(owner, model, e.key, v, "思考强度：" + v);
  }
  // VS Code 请求行的悬停工具栏 .request-hover（这里放「复制」和「重试」）
  function requestHover(t, last) {
    const owner = viewToken();
    const h = el("div", "request-hover"), tb = el("div", "monaco-toolbar"), ab = el("div", "monaco-action-bar"), ul = el("ul", "actions-container"); ul.setAttribute("role", "toolbar");
    const add = (icon, title, fn) => { const li = el("li", "action-item"); const a = el("a", "action-label codicon codicon-" + icon); a.setAttribute("role", "button"); a.tabIndex = 0; a.title = title; a.setAttribute("aria-label", title); a.onclick = (e) => { e.stopPropagation(); fn(); }; li.appendChild(a); ul.appendChild(li); };
    add("copy", "复制", () => copyText(t.user));
    if (last && canRetry()) add("refresh", "重新发送", () => retryTurn(owner, t.id, t.user));
    ab.appendChild(ul); tb.appendChild(ab); h.appendChild(tb); return h;
  }
  function retryTurn(owner, id, text) { if (!actionView(owner) || S.chat.turns.at(-1)?.id !== id || !text || !canRetry()) return; sendText(text, false); }
  // r5：失败的回复和电脑上一样是 .chat-notification-widget（红色错误图标 + 带边框的说明），不加「失败：」前缀
  function errorWidget(text) {
    const w = el("div", "chat-notification-widget"); const ic = el("div", "chat-error-codicon"); ic.appendChild(el("span", "codicon codicon-error")); w.appendChild(ic);
    const md = el("div", "rendered-markdown"); const p = el("p"); p.textContent = text; md.appendChild(p); w.appendChild(md); return w;
  }
  function noteRow(icon, text) { return progressRow(icon, text, { cls: "oc-wr-note oc-wr-note-" + icon }); }
  // AllDe「N files changed」卡片（默认折叠 + 汇总 +/-，点击展开文件列表）
  function changesCard(rawEdits, cardKey) {
    const byPath = new Map();
    for (const item of rawEdits) {
      const abs = typeof item === "string" ? item : String(item && item.text || "");
      if (!abs) continue;
      const prev = byPath.get(abs) || { abs, added: 0, removed: 0 };
      if (item && typeof item === "object") {
        prev.added += Number(item.added) || 0;
        prev.removed += Number(item.removed) || 0;
      }
      byPath.set(abs, prev);
    }
    const items = [...byPath.values()];
    let totalAdded = 0, totalRemoved = 0;
    for (const x of items) { totalAdded += x.added; totalRemoved += x.removed; }
    let expanded = !!(cardKey && S.expanded.has(cardKey));
    const box = el("div", "oc-chat-changes" + (expanded ? " is-expanded" : ""));
    const h = el("div", "oc-chat-changes-header");
    const toggle = el("button", "oc-chat-changes-toggle"); toggle.type = "button"; toggle.setAttribute("aria-expanded", String(expanded));
    toggle.appendChild(el("span", "oc-chat-changes-title", items.length === 1 ? "1 file changed" : items.length + " files changed"));
    if (totalAdded > 0 || totalRemoved > 0) {
      const tot = el("span", "oc-chat-changes-totals");
      if (totalAdded > 0) tot.appendChild(el("span", "insertions", "+" + totalAdded));
      if (totalRemoved > 0) tot.appendChild(el("span", "deletions", "-" + totalRemoved));
      toggle.appendChild(tot);
    }
    toggle.appendChild(el("span", "codicon codicon-chevron-right oc-chat-changes-chev"));
    h.appendChild(toggle);
    box.appendChild(h);
    const list = el("div", "oc-chat-changes-list" + (expanded ? "" : " hidden"));
    for (const item of items) {
      const abs = item.abs;
      const rel = relFromAbs(abs);
      const row = el("div", "oc-chat-changes-row"); row.tabIndex = 0;
      const nm = el("div", "oc-chat-changes-name"); const lab = el("div", "monaco-icon-label file-icon");
      lab.appendChild(fileIcon(baseName(rel || abs), false));
      const lc = el("div", "monaco-icon-label-container"), nc = el("span", "monaco-icon-name-container"); nc.appendChild(el("a", "label-name", baseName(rel || abs))); lc.appendChild(nc);
      const dc = el("span", "monaco-icon-description-container"); dc.appendChild(el("span", "label-description", dirName(rel || String(abs).replace(/\\/g, "/")))); lc.appendChild(dc);
      lab.appendChild(lc); nm.appendChild(lab); row.appendChild(nm);
      if (item.added || item.removed) {
        const cnt = el("div", "oc-chat-changes-counts");
        if (item.added) cnt.appendChild(el("span", "insertions", "+" + item.added));
        if (item.removed) cnt.appendChild(el("span", "deletions", "-" + item.removed));
        row.appendChild(cnt);
      }
      if (rel) row.onclick = () => { if (S.gitMap.has(rel)) openDiff(rel, false); else openFile(S.root, rel); };
      list.appendChild(row);
    }
    box.appendChild(list);
    toggle.onclick = (e) => {
      e.preventDefault(); e.stopPropagation();
      expanded = !expanded;
      box.classList.toggle("is-expanded", expanded);
      list.classList.toggle("hidden", !expanded);
      toggle.setAttribute("aria-expanded", String(expanded));
      if (cardKey) { if (expanded) S.expanded.add(cardKey); else S.expanded.delete(cardKey); }
    };
    return box;
  }
  // 聊天里「修改了 <绝对路径>」→ 工作区内相对路径（按打开过的文件名尾部匹配，不猜绝对根）
  function relFromAbs(abs) {
    const norm = String(abs).replace(/\\/g, "/");
    const root = S.roots[S.root]; if (!root) return null;
    const i = norm.toLowerCase().lastIndexOf("/" + root.name.toLowerCase() + "/");
    return i >= 0 ? norm.slice(i + root.name.length + 2) : null;
  }
  // 新消息出现时平滑滚到底（流式增长时直接跟随，和应用一样不做动画）
  let smoothUntil = 0;
  function scrollBottom(smooth) { const s = $("chat-scroll"); if ((smooth || performance.now() < smoothUntil) && motionOn()) { smoothUntil = performance.now() + 700; s.scrollTo({ top: s.scrollHeight, behavior: "smooth" }); } else s.scrollTop = s.scrollHeight; }
  function updateJump() { const s = $("chat-scroll"); if (performance.now() < smoothUntil) { stick = true; $("jump-bottom").style.display = "none"; return; } const away = s.scrollHeight - s.scrollTop - s.clientHeight >= 80; stick = !away; $("jump-bottom").style.display = away ? "flex" : "none"; }
  function updateComposer() {
    const c = S.chat, note = $("composer-note"), input = $("composer-input");
    let disabled = false, msg = "";
    if (S.chatKey && !c) disabled = true;
    else if (c && !c.own) { disabled = true; msg = "其它工作区的对话，只读"; }
    input.disabled = disabled;
    const working = !!(c && c.active);
    const hasText = !!input.value.trim();
    const canSteer = working && !!(c && c.own) && hasText;
    const sendOff = disabled || sendsInFlight.has(flightKey()) || (working && !canSteer) || !hasText;
    $("send-btn").disabled = sendOff;
    $("send-btn").classList.toggle("disabled", sendOff);
    $("send-btn").parentElement.classList.toggle("disabled", sendOff);
    $("send-btn").parentElement.classList.toggle("hidden", working && !!(c && c.own) && !hasText);
    $("stop-item").classList.toggle("hidden", !(working && c.own));
    $("composer-box").classList.toggle("working", working);
    $("composer-part").classList.toggle("oc-wr-working", working);
    note.textContent = msg;
  }
  // model-picker-unify-20261218：选中的模型只存在 S.modelSel（JSON {vendor,id}，空 = 自动），页面里没有模型下拉；列表是 oc-model-picker.js（Chat 模型列表的同一份实现）
  function modelValueOf(m) { return JSON.stringify({ vendor: m.vendor, id: m.id }); }
  function parseModelSel(v) {
    if (!v || typeof v !== "string") return null;
    try {
      const parsed = JSON.parse(v);
      if (parsed && typeof parsed.vendor === "string" && parsed.vendor && typeof parsed.id === "string" && parsed.id) {
        return { vendor: parsed.vendor, id: parsed.id };
      }
    } catch {}
    return null;
  }
  function validModelValue(v) {
    const p = parseModelSel(v);
    return p ? JSON.stringify(p) : "";
  }
  function selectedModelEntry() {
    const v = S.modelSel || "";
    if (!v) return undefined;
    const hit = (S.models || []).find((m) => modelValueOf(m) === v);
    if (hit) {
      store.set("modelMeta:" + (S.chatKey || "draft"), JSON.stringify({ vendor: hit.vendor, id: hit.id, name: hit.name || hit.id, identifier: hit.identifier || modelValueOf(hit) }));
      return hit;
    }
    const p = parseModelSel(v);
    if (!p) return undefined;
    let savedName = "";
    try {
      const meta = JSON.parse(store.get("modelMeta:" + (S.chatKey || "draft"), "") || "null");
      if (meta && meta.vendor === p.vendor && meta.id === p.id && meta.name) savedName = String(meta.name);
    } catch {}
    if (!savedName) savedName = modelNameOf(`${p.vendor}/${p.id}`) || p.id;
    return { vendor: p.vendor, id: p.id, name: savedName, identifier: modelValueOf(p), _gone: Boolean(S.models && S.models.length) };
  }
  function canPickModel() { return !!PERMS.list && permHas("chat.view") && permHas("chat.mode"); }
  function canManageProviders() { return !!PERMS.list && ["webviews", "ide.commands", "ide.settings"].every(permHas); }
  function chosenModel() { const v = canPickModel() && S.modelSel; if (!v) return undefined; try { return JSON.parse(v); } catch { return undefined; } }
  async function send() { return sendText($("composer-input").value.trim(), true); }
  async function sendText(text, fromComposer) {
    const input = $("composer-input");
    const owner = viewToken(), flight = flightKey();
    if (!text || sendsInFlight.has(flight) || (owner.key && !actionView(owner))) return;
    const isSteer = !!(owner.key && S.chat && S.chat.active && S.chat.own);
    { const kind = secretKind(text); if (kind && !(await wrConfirm("要发送的内容里像有" + kind + "。\n对话会保存在电脑上并发给模型服务商；密钥/令牌一旦发出就应当视为已泄露。\n\n仍然发送？"))) { status("已取消发送：请先删掉里面的密钥/令牌"); return; } }
    sendsInFlight.add(flight); updateComposer();
    const model = chosenModel();
    try {
      if (S.chatKey) {
        const key = S.chatKey;
        if (fromComposer) { input.value = ""; autosize(); }
        let r;
        try { r = await api("sessions/" + key + "/send", { method: "POST", body: { text, model, ...(isSteer ? { steer: true } : {}) } }); }
        catch (e) { if (fromComposer && sameView(owner) && !input.value) { input.value = text; autosize(); } throw e; }
        if (!sameView(owner)) return;
        stick = true; status(isSteer ? "已插话发送，等待当前步骤交接" : r?.key ? "已发送到电脑" : "已发送；目标会话标识尚未同步，未切换对话。");
        // 电脑上接着生成的是另一个会话（例如另起的「· 恢复」会话）：跟过去，停在聊天里
        if (r && r.key && r.key !== key && S.chatKey === key) { openChat(r.key, { keep: true }); loadChats(); }
      } else {
        status("正在电脑上新建对话…");
        const intent = S.newSince = Date.now();
        if (fromComposer) { input.value = ""; autosize(); }
        showPendingNew(text);
        let r;
        try { r = await api("sessions/new", { method: "POST", body: { text, model } }); }
        catch (e) { if (sameView(owner) && S.newSince === intent && !S.chatKey) { S.newSince = 0; renderChatEmpty(); if (fromComposer && !input.value) { input.value = text; autosize(); } } throw e; }
        // 先进入新对话再刷新列表（列表里暂时没有它也不会退出）
        if (sameView(owner) && S.newSince === intent && !S.chatKey) { S.newSince = 0; if (r.key) openChat(r.key, { keep: true }); else status("已发送；目标标识尚未同步，请稍后从列表选择。 "); loadChats(); }
      }
    } catch (e) {
      if (sameView(owner)) fail(e);
      else if (fromComposer && owner.key && !composerDrafts.has(owner.key)) composerDrafts.set(owner.key, text);
    } finally { sendsInFlight.delete(flight); updateComposer(); }
  }
  // r5：新对话发出去后马上进入对话视图（和电脑上一样先显示自己的消息 + 正在生成），不再停在列表上等电脑建好对话
  function showPendingNew(text) {
    if (S.chatKey) return;
    $("chat-view").classList.remove("oc-wr-list-mode"); $("chat-list").classList.add("hidden"); $("chat-session").classList.remove("oc-wr-welcome-visible");
    $("chat-title").textContent = text.split("\n")[0].slice(0, 120);
    const body = $("chat-body"); body.textContent = "";
    const [rq, rqc] = chatRow("request"); const req = el("div", "interactive-item-container interactive-request"); req.appendChild(itemHeader(false));
    const rv = el("div", "value"), bubble = el("div", "chat-markdown-part rendered-markdown"), pt = el("p", "chat-request-text"); pt.textContent = text; bubble.appendChild(pt); rv.appendChild(bubble); req.appendChild(rv); rqc.appendChild(req); body.appendChild(rq);
    const [rs, rsc] = chatRow("response"); const resp = el("div", "interactive-item-container interactive-response chat-most-recent-response chat-response-loading"); resp.appendChild(itemHeader(true));
    const value = el("div", "value"); value.appendChild(progressRow("loading", "正在生成", { shimmer: true, cls: "oc-wr-working" })); resp.appendChild(value); rsc.appendChild(resp); body.appendChild(rs);
    S.turnDom = null; S.pendingNew = true; stick = true; scrollBottom(false);
  }
  function autosize() { const t = $("composer-input"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, window.innerHeight * 0.4) + "px"; }
  let modelListRevision = 0;
  async function loadModels() {
    if (!canPickModel()) return;
    const revision = ++modelListRevision;
    try {
      const r = await api("models");
      if (revision !== modelListRevision || !canPickModel()) return;
      S.models = r.models || [];
      S.modelSel = validModelValue(store.get("model:" + (S.chatKey || "draft"), ""));
      if (window.OcModelPicker?.isOpen()) showModelMenu(true);
      updateModelStatus();
    } catch (e) { if (!e.silent) outputLocal("读取模型列表失败：" + e.message); }
  }
  // 回复底部的模型：记录里是「vendor/id」，换成模型名（和电脑上一样显示 swe-2 而不是内部 id）
  function modelNameOf(mid) {
    if (!mid) return "";
    const m = (S.models || []).find((x) => mid === x.vendor + "/" + x.id || mid === x.id);
    if (m) return m.name || m.id;
    const i = mid.lastIndexOf("::"); let tail = i >= 0 ? mid.slice(i + 2) : mid.replace(/^[^/]*\//, "");
    try { tail = decodeURIComponent(tail); } catch {}
    return tail;
  }
  function sessionModelName() { return S.ctl?.key === S.chatKey && S.ctl?.effort?.modelName || modelNameOf(S.chat?.turns?.at(-1)?.model) || ""; }
  function showModelMenu(refresh) {
    if (!canPickModel()) return;
    const a = $("model-picker"), dm = sessionModelName();
    if (!refresh && window.OcModelPicker.isOpen()) { window.OcModelPicker.close(); return; }
    if (!refresh) void loadModels();
    const owner = viewToken();
    const pick = (v, mObj) => {
      if (!sameView(owner)) return;
      S.modelSel = v;
      store.set("model:" + (owner.key || "draft"), v);
      if (mObj && mObj.vendor && mObj.id) {
        store.set("modelMeta:" + (owner.key || "draft"), JSON.stringify({ vendor: mObj.vendor, id: mObj.id, name: mObj.name || mObj.id, identifier: mObj.identifier || v }));
      }
      updateModelStatus();
      updateEffort();
    };
    const cur = selectedModelEntry();
    const pickerModels = (S.models || []).map((m) => ({ ...m, identifier: m.identifier || modelValueOf(m) }));
    const curIdent = cur ? (modelValueOf(cur)) : "";
    const curInPool = cur ? pickerModels.find((m) => modelValueOf(m) === curIdent) : null;
    window.OcModelPicker.open({
      anchor: a,
      models: pickerModels,
      selected: curInPool ? curInPool.identifier : (cur ? cur.identifier : ""),
      ...(cur && !curInPool ? { selectedModel: { identifier: cur.identifier, vendor: cur.vendor, id: cur.id, name: cur.name || cur.id } } : {}),
      extras: [{ key: "auto", label: "自动", description: "本对话模型或默认模型" + (dm ? "：" + dm : "") }],
      extraSelected: S.modelSel ? undefined : "auto",
      onSelect: (m) => pick(modelValueOf(m), m),
      onExtra: () => pick(""),
      onManage: canManageProviders()
        ? () => openManagePanel("allde.manageProviders", "allde.providers", "模型提供商", "server") : undefined
    });
  }
  function updateModelStatus() {
    const m = selectedModelEntry(), name = m ? (m.name || m.id) : "";
    const gone = Boolean(m && m._gone);
    $("model-label").textContent = name ? (gone ? name + "（不可用）" : name) : (sessionModelName() || "自动");
    $("model-label").parentElement.title = gone ? ("该模型已不存在或已下线（未自动切换）：" + name) : ("选择模型（" + (name || "本对话模型或默认模型") + "）");
    $("sb-model").innerHTML = ICO.chat;
    $("sb-model").appendChild(el("span", "", name ? (gone ? name + "（不可用）" : name) : "默认模型"));
  }
  function showAux(which) {
    if (which === "bridge") which = "chat";
    S.aux = which; store.set("aux", which);
    if (DOCK.shown) dockActivate(which, dockMovedAway(which)); else $("chat-view").classList.toggle("hidden", which !== "chat");
    if (which === "chat") onChatShown();
  }
  function initChat() {
    $("composer").addEventListener("submit", (e) => { e.preventDefault(); send(); });
    $("composer-input").addEventListener("input", () => { autosize(); updateComposer(); });
    $("composer-input").addEventListener("paste", (e) => { let t = ""; try { t = (e.clipboardData || window.clipboardData).getData("text") || ""; } catch {} const kind = secretKind(t); if (kind) toast("粘贴的内容看起来像" + kind + "。别把它发进对话；真要发送时会再确认一次。", true); });
    $("composer-input").addEventListener("focus", () => $("composer-box").classList.add("focused"));
    $("composer-input").addEventListener("blur", () => $("composer-box").classList.remove("focused"));
    $("composer-box").addEventListener("mousedown", (e) => { if (!e.target.closest(".chat-input-toolbars")) setTimeout(() => $("composer-input").focus(), 0); });
    $("send-btn").onclick = () => { if (!$("send-btn").classList.contains("disabled")) send(); };
    $("composer-input").addEventListener("keydown", (e) => { if (e.key === "Escape" && S.chat && S.chat.active && S.chat.own) $("stop-btn").click(); });
    // r6：手机（没有悬停）轻点一条消息显示它的检查点条 / 回复底部（电脑上悬停才显示；.group-hovered 用电脑上的样式），再点一次收起
    $("chat-body").addEventListener("pointerup", (e) => {
      if (e.pointerType === "mouse" || e.target.closest("a, button, input, textarea, select, .monaco-toolbar")) return;
      const item = e.target.closest(".interactive-item-container"); if (!item) return;
      const ck = item.classList.contains("interactive-request") ? item.querySelector(".checkpoint-container") : null;
      const on = !(ck || item).classList.contains("group-hovered");
      for (const x of $("chat-body").querySelectorAll(".group-hovered")) x.classList.remove("group-hovered");
      S.ckTap = ck && on ? ck.dataset.turn : null;
      if (on) (ck || item).classList.add("group-hovered");
    });
    // 代码块工具栏「复制」（事件委托，聊天列表和确认卡片通用）
    $("chat-session").addEventListener("click", (e) => { const b = e.target.closest(".oc-wr-copy-code"); if (!b) return; const code = b.closest(".interactive-result-code-block").querySelector(".interactive-result-editor code"); copyText(code ? code.textContent : ""); b.classList.replace("codicon-copy", "codicon-check"); setTimeout(() => b.classList.replace("codicon-check", "codicon-copy"), 1200); });
    window.addEventListener("message", (ev) => {
      const m = ev && ev.data; if (!m || typeof m !== "object" || !m.widgetId) return;
      const box = document.querySelector('.oc-inline-widget[data-oc-wid="' + CSS.escape(String(m.widgetId)) + '"]');
      if (!box) return;
      if (m.type === "oc-widget-resize") {
        const maxH = Number(box.dataset.ocMaxH) || 1200;
        const h = Math.max(64, Math.min(maxH, Math.ceil(Number(m.height) || 0)));
        const st = box.querySelector(".oc-inline-widget-stage"); if (st && h >= 64) st.style.height = h + "px";
      } else if (m.type === "oc-widget-copy" && typeof m.text === "string") { copyText(m.text); }
    });
    $("composer-input").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(); } });
    $("stop-btn").onclick = async () => {
      const key = S.chatKey, chat = S.chat;
      if (!key || !chat || chat.key !== key || !chat.own || !chat.active) return;
      try { await api("sessions/" + key + "/stop", { method: "POST" }); if (S.chatKey === key) status("已请求停止当前对话"); }
      catch (e) { if (S.chatKey === key) fail(e); }
    };
    $("chat-scroll").addEventListener("scroll", updateJump, { passive: true });
    $("jump-bottom").onclick = () => { stick = true; $("chat-scroll").scrollTo({ top: $("chat-scroll").scrollHeight, behavior: motionOn() ? "smooth" : "auto" }); $("jump-bottom").style.display = "none"; };
    $("chat-history").onclick = () => toggleChatList();
    $("chat-title").onclick = () => toggleChatList();
    $("chat-back").onclick = () => newChat();
    $("new-chat").onclick = newChat;
    $("model-picker").onclick = (e) => { e.preventDefault(); e.stopPropagation(); showModelMenu(); };
    $("effort-picker").onclick = (e) => { e.preventDefault(); e.stopPropagation(); showEffortMenu(); };
    $("effort-picker").onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); showEffortMenu(); } };
    // r6：每 4 秒读一次电脑上的检查点 / 分支 / 思考强度（只在聊天视图可见时）
    setInterval(() => { if (!document.hidden && chatVisible()) loadCtl(); }, 4000);
    $("model-picker").onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); showModelMenu(); } };
    $("sb-model").onclick = () => { if (isPhone()) setMobile("chat"); else toggleChat(true); showModelMenu(); };
    initComposerToolbar();
    for (const b of document.querySelectorAll("#aux-tabs .action-item")) b.onclick = () => showAux(b.dataset.aux);
    setInterval(() => { if (!document.hidden && chatVisible()) loadChats(); }, 8000);
  }
  function newChat() { switchComposer(null, true); updateEffort(); updateModelStatus(); S.newSince = 0; if (S.aux !== "chat") showAux("chat"); stopStream(); S.chatKey = null; store.set("chatKey", null); renderChatEmpty(); loadChats(); if (isPhone()) setMobile("chat"); else toggleChat(true); setTimeout(() => $("composer-input").focus(), 50); }

  // ---------- webui-live-fix-20261123：电脑上工作台的实时状态（/web/api/workbench） ----------
  // 打开的编辑器标签、Bridge 任务（任务面板）、状态栏（问题 / AI 队列 / MCP 模式）、当前对话模型、Bridge 状态。每 5 秒刷新一次（页面可见时）。
  const WB = { data: null, busy: false, seg: null, shelfOpen: store.get("shelfOpen", true), cardOpen: new Set(), deskApplied: false };
  async function loadWorkbench(first) {
    const owner = S.me;
    if (!owner || WB.busy === owner) return;
    WB.busy = owner;
    try {
      const d = await api("workbench");
      if (S.me !== owner) return;
      LINK.ok = true;
      // webui-live-fix r4：内容没变就不重画（每 5 秒一次的轮询以前每次都重建任务面板 / 标签 / 状态栏）
      const sig = JSON.stringify(d);
      if (!first && sig === WB.sig) return;
      WB.sig = sig;
      if (d && Array.isArray(d.perms)) applyPerms(d.perms);
      if (d && d.supported !== false) {
        WB.data = d;
        renderWorkbenchStatus(); renderTaskShelf(); updateModelStatus(); renderComposerChips();
        if (first || !WB.deskApplied) applyDesktopTabs(d.editors || []); else syncDeskTabs(d.editors || []);
        syncPageToggles();
        if (PANEL.which === "problems") renderProblems();
        const at = activeTab(); if (at && at.kind === "desk") renderDeskTab(at);
      }
    } catch (e) { if (e.network) LINK.ok = false; }
    finally { if (WB.busy === owner) { WB.busy = false; setConn(CONN.state); } }
  }
  function renderWorkbenchStatus() {
    const st = (WB.data && WB.data.status) || {}, pr = st.problems || { errors: 0, warnings: 0 };
    $("sb-err").textContent = String(pr.errors || 0); $("sb-warn").textContent = String(pr.warnings || 0);
    $("sb-problems").title = pr.errors || pr.warnings ? (pr.errors || 0) + " 个错误，" + (pr.warnings || 0) + " 个警告" : "没有问题";
    const n = (pr.errors || 0) + (pr.warnings || 0); $("problems-count").textContent = String(n); $("problems-badge").classList.toggle("hidden", !n);
    $("sb-ai-item").classList.toggle("hidden", !st.ai);
    if (st.ai) { $("sb-ai-text").textContent = "AI " + st.ai.active + " | 队列 " + st.ai.waiting; $("sb-ai").title = st.ai.tooltip || ""; }
    $("sb-tabai-item").classList.toggle("hidden", st.tabAi === false);
  }
  function renderProblems() {
    const list = $("problems-list"); list.textContent = "";
    const pr = (WB.data && WB.data.status && WB.data.status.problems) || { items: [] };
    if (!pr.items || !pr.items.length) { list.appendChild(el("div", "oc-wr-empty oc-wr-problems-empty", "未在工作区检测到问题。")); return; }
    const rows = el("div", "monaco-list-rows"); const byFile = new Map();
    for (const it of pr.items) { const k = (it.path || it.file || "?") + "|" + (it.root || 0); if (!byFile.has(k)) byFile.set(k, []); byFile.get(k).push(it); }
    for (const [k, items] of byFile) {
      const f = items[0], name = f.path || f.file || "?";
      const head = el("div", "monaco-list-row oc-wr-problem-file"); const lab = el("div", "monaco-icon-label file-icon"); lab.appendChild(fileIcon(baseName(name), false));
      const lc = el("div", "monaco-icon-label-container"), nc = el("span", "monaco-icon-name-container"); nc.appendChild(el("a", "label-name", baseName(name))); lc.appendChild(nc);
      const dc = el("span", "monaco-icon-description-container"); dc.appendChild(el("span", "label-description", dirName(name))); lc.appendChild(dc); lab.appendChild(lc); head.appendChild(lab);
      head.appendChild(el("span", "monaco-count-badge", String(items.length))); rows.appendChild(head);
      for (const it of items) {
        const r = el("div", "monaco-list-row oc-wr-problem");
        r.appendChild(el("span", "codicon codicon-" + (it.severity === 0 ? "error" : it.severity === 1 ? "warning" : "info")));
        r.appendChild(el("span", "oc-wr-problem-msg", it.message || ""));
        r.appendChild(el("span", "oc-wr-problem-src", (it.source ? it.source + " " : "") + "[" + it.line + ", " + it.col + "]"));
        if (it.path) r.onclick = () => openFile(it.root || 0, it.path, { line: it.line, col: (it.col || 1) - 1 });
        rows.appendChild(r);
      }
    }
    list.appendChild(rows);
  }
  // 电脑上打开的编辑器 → 网页端标签（文本文件直接打开；Bridge「MCP」页 / webview / 其它编辑器作为「电脑上的页面」标签）
  function deskIcon(e) { const l = String(e.label || ""); if (/^MCP$|Bridge/i.test(l)) return "settings-gear"; if (e.kind === "terminal") return "terminal"; if (e.kind === "webview") return "preview"; if (e.kind === "notebook") return "notebook"; return "window"; }
  function openDeskTab(e, activate) {
    const id = "d:" + (e.viewType || "") + ":" + e.label;
    let t = S.tabs.find((x) => x.id === id);
    if (!t) { t = { id, kind: "desk", title: e.label || "编辑器", path: e.label || "", desk: e, icon: deskIcon(e), preview: false, dirty: false }; S.tabs.push(t); makeEditorShell(t); }
    else t.desk = e;
    if (activate) activateTab(id); else renderTabs();
    return t;
  }
  function applyDesktopTabs(editors) {
    WB.deskApplied = true;
    editors = editors.filter((e) => !isMcpDesk(e));
    if (!editors.length) return;
    const groups = [...new Set(editors.map((e) => e.group))];
    const order = editors.filter((e) => e.groupActive).concat(editors.filter((e) => !e.groupActive));
    let activeId = null; const before = new Set(S.tabs.map((t) => t.id));
    for (const e of order) {
      let id = null;
      if ((e.kind === "text" || e.kind === "diff" || e.kind === "custom" || e.kind === "notebook") && typeof e.path === "string" && e.root < S.roots.length) {
        id = "f:" + e.root + ":" + e.path;
        if (!S.tabs.some((t) => t.id === id)) {
          const t = { id, kind: "file", root: e.root, path: e.path, title: baseName(e.path), preview: false, dirty: false };
          S.tabs.push(t); makeEditorShell(t).appendChild(el("div", "ed-msg", "正在打开…"));
          api("files/read?root=" + e.root + "&path=" + encodeURIComponent(e.path)).then((f) => { t.file = f; renderEditor(t); }).catch((x) => { t.el.textContent = ""; t.el.appendChild(el("div", "ed-msg", x.message)); });
        }
      } else id = openDeskTab(e, false).id;
      if (e.active && (e.groupActive || groups.length === 1) && !activeId) activeId = id;
    }
    // 电脑上的标签排在前面（和电脑上的顺序一致），网页端自己恢复的标签跟在后面
    const deskIds = order.map((e) => (e.kind === "text" || e.kind === "diff" || e.kind === "custom" || e.kind === "notebook") && typeof e.path === "string" ? "f:" + e.root + ":" + e.path : "d:" + (e.viewType || "") + ":" + e.label);
    S.tabs.sort((a, b) => { const ia = deskIds.indexOf(a.id), ib = deskIds.indexOf(b.id); return (ia < 0 ? 1e6 : ia) - (ib < 0 ? 1e6 : ib); });
    if (activeId) activateTab(activeId); else if (!S.active && S.tabs.length) activateTab(S.tabs[0].id); else renderTabs();
    void before;
  }
  // 这里只镜像允许在网页打开的编辑器和扩展页面。
  function renderDeskTab(t) {
    if (!t.el) return; const host = t.el;
    const e = t.desk || {};
    // webui-live-fix r4：扩展的 webview 页面 —— iframe 显示同一份页面
    if (e.kind === "webview" && /^mainThreadWebview-/.test(String(e.viewType || ""))) {
      if (t.wv && t.wv.alive) { wvLoop(t.wv); return; }
      if (t.wvMounting) return;
      if (!host.querySelector(".oc-wr-desk-msg")) { host.textContent = ""; host.appendChild(el("div", "oc-wr-empty", "正在载入电脑上的页面…")); }
      mountWebview(t).then((ok) => { if (!ok && !t.wv) host.replaceChildren(wvPlaceholder(t, "无法显示这个页面，在电脑上重新打开后可见。")); });
      return;
    }
    host.textContent = ""; host.classList.add("oc-wr-desk");
    const box = el("div", "oc-wr-desk-msg");
    box.appendChild(el("span", "codicon codicon-" + (t.icon || "window")));
    box.appendChild(el("h3", "", t.title));
    box.appendChild(el("p", "", e.kind === "terminal" ? "请使用下方面板的「终端」。" : "这个页面只在电脑上显示。"));
    // 电脑上的 Markdown / 文件预览（webview 标签只有文件名）：网页端可以直接打开同名文件
    const fname = String(e.label || "");
    if (e.kind !== "terminal" && /^[^\\/:*?"<>|]+\.[A-Za-z0-9]{1,8}$/.test(fname)) {
      const btn = el("a", "monaco-button monaco-text-button oc-wr-desk-open", "在网页端打开 " + fname); btn.setAttribute("role", "button"); btn.tabIndex = 0;
      btn.onclick = async () => { try { await api("files/read?root=0&path=" + encodeURIComponent(fname)); openFile(0, fname); } catch { openQuick(fname); } };
      box.appendChild(btn);
    }
    host.appendChild(box);
  }
  // ---------- webui-live-fix r4：电脑上的 webview 页面（规则中心 / 市场 / 记忆库 / 团队协作 / 工作 / 自动化 …）——同一份页面放进 iframe，消息经服务器转发给扩展 ----------
  const WV = { byId: new Map() };
  const wvSleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const wvBaseType = (vt) => String(vt || "").replace(/^mainThreadWebview-/, "");
  async function mountWebview(t) {
    const host = t.el, e = t.desk || {};
    if (t.wv && t.wv.alive && t.wv.iframe && t.wv.iframe.isConnected) { wvLoop(t.wv); return true; }
    if (t.wvMounting) return true;
    t.wvMounting = true;
    try {
      const r = await api("webviews");
      const want = wvBaseType(e.viewType);
      const cands = (r.webviews || []).filter((w) => w.kind === "panel" && w.viewType === want);
      const w = cands.find((x) => x.title === e.label) || cands.find((x) => x.active) || cands[0];
      if (!w) return false;
      if (t.wv) t.wv.stopped = true;
      host.textContent = ""; host.classList.add("oc-wr-desk", "oc-wr-desk-webview");
      const ifr = document.createElement("iframe");
      ifr.className = "oc-wr-webview"; ifr.title = e.label || w.title || "页面";
      ifr.setAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-popups allow-downloads");
      ifr.setAttribute("allow", "clipboard-read; clipboard-write");
      const st = { id: w.id, doc: w.doc, seq: w.seq, sig: "", iframe: ifr, tab: t, alive: true, stopped: false, loaded: false, queue: [] };
      ifr.addEventListener("load", () => { st.loaded = true; const q = st.queue.splice(0); for (const m of q) { try { ifr.contentWindow.postMessage(m, "*"); } catch {} } wvLoop(st); });
      ifr.src = w.doc;
      host.appendChild(ifr);
      t.wv = st; WV.byId.set(w.id, st);
      return true;
    } catch (x) { return false; }
    finally { t.wvMounting = false; }
  }
  function wvDeliver(st, m) { if (!st.loaded) { st.queue.push(m); return; } try { st.iframe.contentWindow.postMessage(m, "*"); } catch {} }
  function wvReload(st) { st.loaded = false; st.queue = []; st.iframe.src = st.doc + "?r=" + Date.now(); }
  async function wvLoop(st) {
    if (st.looping) return; st.looping = true;
    try {
      while (st.alive && !st.stopped) {
        if (document.hidden || activeTab() !== st.tab || !st.loaded) { await wvSleep(800); continue; }
        try {
          const r = await api("webviews/" + st.id + "/events?since=" + st.seq + (st.sig ? "&sig=" + st.sig : ""));
          if (st.stopped) break;
          if (r.disposed) { st.alive = false; wvClosed(st); break; }
          if (st.sig && r.sig !== st.sig) { st.sig = r.sig; st.seq = r.seq; wvReload(st); continue; }
          st.sig = r.sig;
          if (r.gap) { st.seq = r.seq; wvReload(st); continue; }
          for (const m of r.events || []) wvDeliver(st, m);
          st.seq = r.seq;
        } catch (x) {
          if (x.status === 404) { st.alive = false; wvClosed(st); break; }
          await wvSleep(3000);
        }
      }
    } finally { st.looping = false; }
  }
  function wvClosed(st) {
    WV.byId.delete(st.id);
    const t = st.tab; if (!t || !t.el) return;
    t.wv = null; t.el.textContent = ""; t.el.classList.remove("oc-wr-desk-webview");
    const box = el("div", "oc-wr-desk-msg"); box.appendChild(el("span", "codicon codicon-" + (t.icon || "window"))); box.appendChild(el("h3", "", t.title)); box.appendChild(el("p", "", "这个页面在电脑上已经关闭。")); t.el.appendChild(box);
  }
  window.addEventListener("message", (ev) => {
    const d = ev.data; if (!d || d.__ocwv !== 1) return;
    let st = null; for (const s of WV.byId.values()) if (s.iframe.contentWindow === ev.source) { st = s; break; }
    if (!st || !st.alive) return;
    if (d.t === "msg") api("webviews/" + st.id + "/post", { method: "POST", body: { message: d.v } }).catch((x) => { if (x.status === 404) { st.alive = false; wvClosed(st); } else toast("页面消息没有送到电脑：" + x.message, true); });
    else if (d.t === "state") api("webviews/" + st.id + "/state", { method: "POST", body: { state: d.v } }).catch(() => {});
    else if (d.t === "link" && /^(https?|mailto):/i.test(String(d.v || ""))) window.open(String(d.v), "_blank", "noopener,noreferrer");
  });
  function wvPlaceholder(t, note) {
    const host = t.el, e = t.desk || {}; host.textContent = ""; host.classList.add("oc-wr-desk"); host.classList.remove("oc-wr-desk-webview");
    const box = el("div", "oc-wr-desk-msg");
    box.appendChild(el("span", "codicon codicon-" + (t.icon || "window")));
    box.appendChild(el("h3", "", t.title));
    box.appendChild(el("p", "", note));
    const pg = pageOf(String(e.label || t.title));
    if (pg) {
      const btn = el("a", "monaco-button monaco-text-button oc-wr-desk-open", "在电脑上重新打开「" + pg.title + "」"); btn.setAttribute("role", "button"); btn.tabIndex = 0;
      btn.onclick = async () => { btn.classList.add("disabled"); await deskCommand("allde.pageToggle." + pg.name); await wvSleep(900); await deskCommand("allde.pageToggle." + pg.name); for (const ms of [600, 1200, 2000]) { await wvSleep(ms); await loadWorkbench(); if (await mountWebview(t)) return; } btn.classList.remove("disabled"); };
      box.appendChild(btn);
    }
    return box;
  }

  // ---------- 任务面板（和电脑上 Bridge / 聊天视图顶部同一套 DOM：.allde-bridge-task-shelf.oc-p39.oc-p44-seg-mode） ----------
  const TASK_STATE = { running: "进行中", completed: "已完成", blocked: "已阻塞", cancelled: "已取消", awaiting_sync: "已停滞", interrupted: "已中断", waiting_plan: "规划中", awaiting_user: "等待用户确认" };
  function syncTaskToggle() { const a = $("toggle-tasks"); if (!a) return; const on = !$("task-shelf-host").classList.contains("hidden"); a.classList.toggle("checked", on); a.title = on ? "隐藏任务面板" : "显示任务面板"; a.setAttribute("aria-pressed", on ? "true" : "false"); }
  function taskTitle(t) { const x = (t.title || "").trim(); if (x && x !== "当前任务" && x !== "任务进度") return x.slice(0, 80); const st = (t.todos.find((d) => d.status === "in_progress") || t.todos[0] || {}).title; return (st || x || "当前任务").slice(0, 80); }
  function renderTaskShelf() {
    const host = $("task-shelf"); if (!host) return;
    const tasks = (WB.data && WB.data.tasks) || [];
    const lists = { running: [], unfinished: [], completed: [] };
    for (const t of tasks) { if (t.state === "completed") lists.completed.push(t); else if (["running", "waiting_plan", "awaiting_user"].includes(t.state) && !t.executionUnverified) lists.running.push(t); else lists.unfinished.push(t); }
    const seg = WB.seg === "" ? null : WB.seg || (lists.running.length ? null : lists.unfinished.length ? null : lists.completed.length ? "completed" : null);
    host.textContent = "";
    const shelf = el("div", "allde-bridge-task-shelf oc-p39 oc-p44-seg-mode");
    const head = el("div", "allde-bridge-task-shelf-heading"); head.appendChild(el("strong", "", "任务"));
    const tog = el("button", "allde-bridge-task-shelf-toggle codicon codicon-chevron-" + (WB.shelfOpen ? "down" : "right")); tog.type = "button"; tog.setAttribute("aria-label", WB.shelfOpen ? "收起任务" : "展开任务"); tog.setAttribute("aria-expanded", WB.shelfOpen ? "true" : "false");
    head.appendChild(tog); head.appendChild(el("span", "oc-p39-badge", String(tasks.length)));
    head.onclick = () => { WB.shelfOpen = !WB.shelfOpen; store.set("shelfOpen", WB.shelfOpen); renderTaskShelf(); };
    shelf.appendChild(head);
    const body = el("div", "allde-bridge-task-shelf-body"); body.hidden = !WB.shelfOpen;
    const region = el("div", "allde-bridge-session-todos-region");
    const bar = el("div", "oc-p44-seg"); bar.setAttribute("role", "radiogroup"); bar.setAttribute("aria-label", "按任务状态筛选");
    const defs = [["running", "进行中", lists.running.length ? "sync codicon-modifier-spin" : "sync"], ["unfinished", "未完成", "circle-large-outline"], ["completed", "已完成", "pass"]];
    for (const [key, label, icon] of defs) {
      const b = el("button", seg === key ? "active" : ""); b.type = "button"; b.setAttribute("role", "radio"); b.dataset.seg = key; b.setAttribute("aria-checked", seg === key ? "true" : "false");
      b.title = label + "：" + lists[key].length + " 个任务\n" + (seg === key ? "再点一次取消筛选" : "点击只看此类任务");
      b.appendChild(el("span", "codicon codicon-" + icon)); b.lastChild.setAttribute("aria-hidden", "true");
      b.appendChild(el("span", "oc-p44-seg-label", label)); b.appendChild(el("span", "oc-p44-seg-n", String(lists[key].length)));
      b.onclick = (ev) => { ev.stopPropagation(); WB.seg = seg === key ? "" : key; renderTaskShelf(); };
      bar.appendChild(b);
    }
    region.appendChild(bar);
    const colors = { running: "var(--vscode-charts-yellow,#d7ba7d)", unfinished: "var(--vscode-errorForeground,#f48771)", completed: "var(--vscode-charts-green,#89d185)" };
    for (const [key, label, icon] of defs) {
      const g = el("details", "allde-bridge-task-group" + (lists[key].length ? "" : " oc-p42-empty") + (seg && seg !== key ? " oc-p44-seg-hidden" : "")); g.dataset.taskGroup = key; g.open = true;
      const sm = el("summary", "allde-task-group-heading"); sm.style.setProperty("--allde-task-group-color", colors[key]);
      sm.appendChild(el("span", "oc-p39-twistie codicon codicon-chevron-right")); sm.appendChild(el("span", "oc-p39-icon codicon codicon-" + icon)); sm.appendChild(el("span", "allde-task-group-dot"));
      sm.appendChild(el("span", "allde-task-group-label", label)); sm.appendChild(el("span", "allde-task-group-count", String(lists[key].length))); sm.appendChild(el("span", "oc-p39-badge", String(lists[key].length)));
      g.appendChild(sm);
      for (const t of lists[key]) g.appendChild(taskCard(t));
      region.appendChild(g);
    }
    if (!tasks.length) region.appendChild(el("div", "oc-wr-empty oc-wr-task-empty", "暂无任务"));
    body.appendChild(region); shelf.appendChild(body); host.appendChild(shelf);
  }
  function taskCard(t) {
    const todos = t.todos || [];
    const completedCount = todos.filter((d) => d.status === "completed").length, cur = todos.find((d) => d.status === "in_progress"), curIdx = cur ? todos.indexOf(cur) : completedCount, remaining = todos.filter((d) => d.status !== "completed").length;
    const card = el("details", "allde-bridge-todos allde-bridge-task-card"); card.dataset.taskShortCode = t.id.slice(0, 8); card.dataset.taskId = t.id; card.open = WB.cardOpen.has(t.id);
    card.addEventListener("toggle", () => { if (card.open) WB.cardOpen.add(t.id); else WB.cardOpen.delete(t.id); });
    const sm = el("summary", "allde-bridge-todos-summary");
    sm.appendChild(el("span", "oc-p39-twistie codicon codicon-chevron-right")); sm.appendChild(el("span", "allde-bridge-todos-icon codicon codicon-checklist"));
    const labs = el("div", "allde-bridge-task-summary-labels"); const st = el("strong", "allde-bridge-task-title", taskTitle(t));
    if (t.state !== "running") st.appendChild(el("span", "allde-bridge-task-state-pill", TASK_STATE[t.state] || "已清除"));
    labs.appendChild(st); sm.appendChild(labs);
    const detail = cur ? "第 " + (curIdx + 1) + " / " + todos.length + " 步 · " + cur.title : remaining ? "已完成 " + completedCount + " / " + todos.length + " 步 · 待处理 " + remaining + " 步" : "已完成 " + completedCount + " / " + todos.length + " 步" + (t.title ? " · " + t.title : "");
    const det = el("span", "allde-bridge-task-summary-detail", cur ? cur.title : detail); det.title = detail; sm.appendChild(det);
    sm.appendChild(el("span", "allde-bridge-task-pill", !todos.length ? "无计划" : cur ? "第 " + (curIdx + 1) + "/" + todos.length + " 步" : remaining ? "待处理 " + remaining + " 步" : "已完成 " + completedCount + "/" + todos.length));
    card.appendChild(sm);
    const body = el("div", "allde-bridge-todos-body");
    const c = el("div", "allde-bridge-task-current");
    c.appendChild(el("span", "allde-bridge-task-current-icon codicon codicon-" + (cur && t.state === "running" ? "loading codicon-modifier-spin" : remaining ? "circle-large-outline" : "check-all")));
    const cb = el("div", "allde-bridge-task-current-body");
    const eyebrow = cur && t.state !== "running" ? TASK_STATE[t.state] || "" : cur ? "当前步骤" : remaining ? (t.state === "blocked" ? "已阻塞 · 待处理步骤" : "待处理步骤") : "任务完成";
    const title = cur ? cur.title : remaining ? ((todos.find((d) => d.status === "pending") || {}).title || "仍有未完成步骤") : "全部步骤已完成";
    const meta = cur ? (t.state === "running" ? "等待步骤更新" : TASK_STATE[t.state] || "") : remaining ? "尚有 " + remaining + " 步未完成" : "所有计划步骤均已完成";
    cb.appendChild(el("span", "allde-bridge-task-current-eyebrow", eyebrow)); cb.appendChild(el("strong", "allde-bridge-task-current-title", title)); cb.appendChild(el("span", "allde-bridge-task-current-meta", meta));
    c.appendChild(cb); body.appendChild(c);
    todos.forEach((d, i) => {
      const r = el("div", "allde-bridge-todo " + String(d.status || "pending").replace("_", "-"));
      const time = d.status === "completed" ? d.completedAt : d.status === "pending" ? undefined : d.startedAt;
      if (Number.isFinite(time) && time > 0) r.title = wrFmtSecondTs(time);
      r.appendChild(el("span", "allde-bridge-todo-step-index", String(i + 1)));
      r.appendChild(el("span", "allde-bridge-todo-icon codicon codicon-" + (d.status === "completed" ? "check" : d.status === "in_progress" && t.state === "running" ? "loading codicon-modifier-spin" : "circle-large-outline")));
      const l = el("div", "allde-bridge-todo-labels"); l.appendChild(el("span", "allde-bridge-todo-title", d.title)); r.appendChild(l);
      body.appendChild(r);
    });
    card.appendChild(body);
    return card;
  }
  // ---------- 聊天输入框工具栏（和电脑上一样：＋ 添加上下文 / 模型 / 子代理 / … | 听写 / 发送；下一行 工作区 / 权限） ----------
  function insertMention(path) {
    const ta = $("composer-input"), tok = "#file:" + path + " ";
    const s0 = ta.selectionStart ?? ta.value.length, s1 = ta.selectionEnd ?? s0;
    const pre = ta.value.slice(0, s0), sp = pre && !/\s$/.test(pre) ? " " : "";
    ta.value = pre + sp + tok + ta.value.slice(s1); const pos = (pre + sp + tok).length;
    ta.focus(); ta.setSelectionRange(pos, pos); autosize(); updateComposer();
  }
  function renderComposerChips() {
    // webui-live-fix r3：和电脑上的芯片一致 —— 打开的对话有自己的工作区就显示它，否则显示默认工作区（打开的文件夹，否则最近使用）+「（默认）」
    const d = WB.data || {}, cw = d.chatWorkspace, item = S.chatKey && (S.chats || []).find((c) => c.key === S.chatKey);
    const own = item && item.workspace ? item.workspace : "";
    const ws = own || (cw && cw.name) || d.workspaceName || (S.me && S.me.workspaceName) || "";
    // 电脑上：没有默认工作区时显示「用户目录（默认）」
    $("ws-chip-label").textContent = own ? own : (ws || "用户目录") + "（默认）";
    $("ws-chip").title = "当前对话的工作区：" + (ws || "用户目录") + (cw && cw.path && !own ? "（" + cw.path + "）" : "") + "";
    $("perm-chip").title = "对话工具权限：" + (d.permission || "每次询问") + "\n终端命令、文件修改和 MCP 工具调用前的确认会显示在聊天里，网页端可以直接允许 / 跳过";
  }
  const MIC = { rec: null, chunks: [], busy: false, timer: 0 };
  const MIC_DEV_KEY = "oc.web.micDevice";
  function micDev() { try { return localStorage.getItem(MIC_DEV_KEY) || ""; } catch { return ""; } }
  function micSetDev(id, label) {
    try { if (id) localStorage.setItem(MIC_DEV_KEY, id); else localStorage.removeItem(MIC_DEV_KEY); } catch {}
    try { if (label) localStorage.setItem(MIC_DEV_KEY + ".label", label); else localStorage.removeItem(MIC_DEV_KEY + ".label"); } catch {}
    micUi(!!MIC.rec, MIC.busy);
    toast("麦克风：" + (label || "系统默认"));
  }
  function micDevLabel() { try { return localStorage.getItem(MIC_DEV_KEY + ".label") || ""; } catch { return ""; } }
  function micUi(on, busy) {
    const b = $("mic-btn"); if (!b) return;
    b.classList.toggle("checked", !!on); b.setAttribute("aria-pressed", on ? "true" : "false");
    b.title = (busy ? "正在识别…" : on ? "正在听，再点一次结束" : "语音输入") + "（麦克风：" + (micDevLabel() || "系统默认") + "；右键打开设置）";
  }
  function micInsert(txt) {
    const ta = $("composer-input"); if (!ta || !txt) return;
    const last = ta.value.slice(-1);
    ta.value += (ta.value && last.trim() ? " " : "") + txt; autosize(); updateComposer(); try { ta.focus(); } catch {}
  }
  async function micTranscribe(blob, loop) {
    let res;
    const src = micPref("source", "mic");
    const q = "?lang=" + encodeURIComponent(micPref("lang", "zh")) + (loop && src !== "mic" ? "&source=" + src + "&loop=" + encodeURIComponent(loop) : "");
    try { res = await fetch("api/asr" + q, { method: "POST", credentials: "same-origin", headers: { "X-OC-Web": "1", "Content-Type": (blob.type || "audio/webm").split(";")[0] }, body: blob }); }
    catch (e) { throw new Error("连不上电脑（隧道或 Bridge 可能已停止）。"); }
    let d = {}; try { d = await res.json(); } catch {}
    if (res.status === 401 && d.login) { showLogin(); throw new Error("请先登录。"); }
    if (!res.ok) throw new Error(d.error || ("请求失败 " + res.status));
    return String(d.text || "").trim();
  }
  async function micOpen(md) {
    const base = { echoCancellation: true, noiseSuppression: true, channelCount: 1 };
    const id = micDev();
    if (id) {
      try { return await md.getUserMedia({ audio: Object.assign({ deviceId: { exact: id } }, base) }); }
      catch (e) {
        if (!e || (e.name !== "OverconstrainedError" && e.name !== "NotFoundError")) throw e;
        toast("选的麦克风现在不可用，已改用系统默认。", true);
      }
    }
    return md.getUserMedia({ audio: base });
  }
  function micPref(k, d) { try { const v = localStorage.getItem("oc.web.asr." + k); return v === null ? d : v; } catch { return d; } }
  function micSetPref(k, v, msg) { try { localStorage.setItem("oc.web.asr." + k, v); } catch {} if (msg) toast(msg); }
  async function micPick(anchor) {
    const md = navigator.mediaDevices;
    let list = [];
    if (md && md.enumerateDevices) {
      try {
        list = (await md.enumerateDevices()).filter((d) => d.kind === "audioinput");
        if (list.length && !list.some((d) => d.label)) {
          const s = await md.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop());
          list = (await md.enumerateDevices()).filter((d) => d.kind === "audioinput");
        }
      } catch (e) {}
    }
    const cur = micDev();
    const devs = [{ label: "系统默认", checked: !cur, run: () => micSetDev("", "") }];
    const seen = new Set();
    for (const d of list) {
      if (!d.deviceId || d.deviceId === "default" || d.deviceId === "communications" || seen.has(d.deviceId)) continue;
      seen.add(d.deviceId);
      const label = d.label || ("麦克风 " + (seen.size));
      devs.push({ label, checked: cur === d.deviceId, run: () => micSetDev(d.deviceId, label) });
    }
    const src = micPref("source", "mic"), lang = micPref("lang", "zh");
    // hark-webfix: same three submenus as the desktop dictation menu
    const items = [
      { label: "麦克风", sub: devs, run: () => {} },
      { label: "识别声音", sub: [["mic", "只识别麦克风"], ["mix", "麦克风 + 电脑声音"], ["system", "只识别电脑声音"]].map(([v, l]) => ({ label: l, checked: src === v, run: () => micSetPref("source", v, "识别声音：" + l) })), run: () => {} },
      { label: "识别语言", sub: [["zh", "中文"], ["auto", "自动识别"], ["en", "英文"], ["ja", "日语"], ["ko", "韩语"]].map(([v, l]) => ({ label: l, checked: lang === v, run: () => micSetPref("lang", v, "识别语言：" + l) })), run: () => {} }
    ];
    menuAt(anchor, items, true);
  }
  function micInitPicker() {
    const b = $("mic-btn"); if (!b || b.dataset.ocPicker) return; b.dataset.ocPicker = "1";
    b.addEventListener("contextmenu", (e) => { e.preventDefault(); micPick(b); });
    micUi(false, false);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", micInitPicker); else setTimeout(micInitPicker, 0);
  async function toggleMic() {
    if (MIC.busy) { toast("上一段还在识别…"); return; }
    if (MIC.rec) { try { MIC.rec.stop(); } catch {} return; }
    const src = micPref("source", "mic");
    let stream, loop = "";
    if (src !== "mic") {
      try { const r = await fetch("api/asr/loopback", { method: "POST", credentials: "same-origin", headers: { "X-OC-Web": "1" } }); const d = await r.json(); if (r.ok && d.id && !d.error) loop = d.id; else toast("电脑声音录不了：" + ((d && (d.error || d.detail)) || r.status), true); } catch (e) { toast("电脑声音录不了。", true); }
      if (src === "system") {
        if (!loop) return;
        const sysRec = {
          stop: async () => {
            clearTimeout(MIC.timer); MIC.rec = null;
            MIC.busy = true; micUi(false, true);
            try { const txt = await micTranscribe(new Blob([], { type: "audio/webm" }), loop); if (txt) micInsert(txt); else toast("没听清，再说一次试试。"); }
            catch (e) { toast("语音识别失败：" + ((e && e.message) || e), true); }
            finally { MIC.busy = false; micUi(false, false); }
          }
        };
        MIC.rec = sysRec;
        micUi(true);
        MIC.timer = setTimeout(() => { if (MIC.rec === sysRec) { void sysRec.stop(); } }, 120000);
        return;
      }
    }
    const md = navigator.mediaDevices;
    if (!md || !md.getUserMedia || !window.MediaRecorder) { toast("这个页面用不了麦克风：需要 https 或本机地址打开，并允许麦克风权限。", true); return; }
    try { stream = await micOpen(md); }
    catch (e) { toast("拿不到麦克风：" + (e && e.name === "NotAllowedError" ? "浏览器没有允许麦克风权限" : e && e.name === "NotFoundError" ? "没有找到麦克风" : (e && e.message) || e), true); return; }
    const types = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
    const mime = types.find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || "";
    let rec;
    try { rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); }
    catch (e) { stream.getTracks().forEach((t) => t.stop()); fail(e); return; }
    MIC.chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) MIC.chunks.push(e.data); };
    rec.onstop = async () => {
      clearTimeout(MIC.timer); stream.getTracks().forEach((t) => t.stop()); MIC.rec = null;
      const blob = new Blob(MIC.chunks, { type: rec.mimeType || mime || "audio/webm" }); MIC.chunks = [];
      if (blob.size < 1500) { micUi(false); return; }
      MIC.busy = true; micUi(false, true);
      try { const txt = await micTranscribe(blob, loop); if (txt) micInsert(txt); else toast("没听清，再说一次试试。"); }
      catch (e) { toast("语音识别失败：" + ((e && e.message) || e), true); }
      finally { MIC.busy = false; micUi(false, false); }
    };
    MIC.rec = rec;
    try { rec.start(250); } catch (e) { MIC.rec = null; stream.getTracks().forEach((t) => t.stop()); fail(e); return; }
    micUi(true);
    MIC.timer = setTimeout(() => { if (MIC.rec === rec) { try { rec.stop(); } catch {} } }, 120000);
  }
  function menuAt(a, items, up) {
    const r = a.getBoundingClientRect(); showMenu(r.left, r.bottom + 2, items, a);
    if (up) { const m = $("ctxmenu"), h = m.getBoundingClientRect().height; m.style.top = Math.max(4, r.top - h - 4) + "px"; }
  }
  function initComposerToolbar() {
    $("composer-add").onclick = (e) => { e.preventDefault(); const files = S.tabs.filter((t) => t.kind === "file").slice(0, 8);
      menuAt(e.currentTarget, [{ label: "文件…", key: K("Ctrl+P"), run: () => openQuick("", { insert: true }) }].concat(files.length ? ["-"] : [], files.map((t) => ({ label: "#file:" + t.path, run: () => insertMention(t.path) }))), true); };
    $("subagent-chip").onclick = (e) => { e.preventDefault(); menuAt(e.currentTarget, [{ label: "子代理：跟随电脑上的设置", disabled: true, run: () => {} }], true); };
    $("mic-btn").onclick = (e) => { e.preventDefault(); toggleMic(); };
    $("ws-chip").onclick = (e) => { e.preventDefault(); openWsMenu(e.currentTarget); };
    $("perm-chip").onclick = (e) => { e.preventDefault(); openPermMenu(e.currentTarget); };
    $("composer-input").addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "/") { e.preventDefault(); openQuick("", { insert: true }); } });
  }

  // ---------- webui-full r1：权限菜单（和电脑上同一份：模式 / 沙箱 / 类别 / 工具 / MCP）、对话工作区 ----------
  function deskMenuItems(list, onRun) {
    const out = [];
    for (const it of list || []) {
      if (it.sep) { if (out.length && out[out.length - 1] !== "-") out.push("-"); continue; }
      if (it.children) out.push({ label: it.label, title: it.tooltip, sub: deskMenuItems(it.children, onRun), run: () => {} });
      // dropdown-unify-20261210：电脑上的单选 / 开关项（有 checked）选完不关；标了 keepOpen 的设置项（恢复跟随等）也不关；其余一次性操作照常关闭
      else out.push({ label: it.label, title: it.tooltip, checked: typeof it.checked === "boolean" ? it.checked : void 0, keep: it.keepOpen === true && typeof it.checked !== "boolean", disabled: !it.enabled, run: () => onRun(it) });
    }
    while (out[out.length - 1] === "-") out.pop();
    return out;
  }
  async function openPermMenu(anchor) {
    const owner = viewToken();
    if (!actionView(owner)) { menuAt(anchor, [{ label: "请先打开一个可编辑的对话", disabled: true, run: () => {} }], true); return; }
    let r; try { r = await api("ide/chatmenu?key=" + owner.key); } catch (e) { if (sameView(owner)) fail(e); return; }
    if (!actionView(owner)) return;
    menuAt(anchor, deskMenuItems(r.items, async (it) => {
      if (!actionView(owner)) return;
      try { await api("ide/chatmenu", { method: "POST", body: { key: owner.key, id: it.id } }); if (!sameView(owner)) return; status("已设置「" + it.label + "」"); loadWorkbench(); } catch (e) { fail(e); }
    }), true);
  }
  async function openWsMenu(anchor) {
    const owner = viewToken(), key = owner.key;
    if (!key) { menuAt(anchor, [{ label: "先打开或新建一个对话，再选择它的工作区", disabled: true, run: () => {} }], true); return; }
    let r; try { r = await api("sessions/" + key + "/workspace"); } catch (e) { fail(e); return; }
    if (!sameView(owner)) return;
    const set = async (body, okText) => { if (!actionView(owner)) return; try { await api("sessions/" + key + "/workspace", { method: "POST", body }); if (!sameView(owner)) return; status(okText); loadWorkbench(); } catch (x) { if (sameView(owner)) fail(x); } };
    const cur = r.current, curKey = cur && cur.kind !== "home" ? String(cur.path || "").toLowerCase() : "";
    const items = [{ label: cur ? "当前：" + cur.name + (cur.path ? "（" + cur.path + "）" : "") + (r.isDefault ? "（默认）" : "") : "当前对话未选择工作区", disabled: true, run: () => {} }];
    if ((r.entries || []).length) { items.push("-"); for (const en of r.entries.slice(0, 12)) items.push({ group: "ws", label: en.name, title: [en.open ? "当前打开" : "", en.path].filter(Boolean).join(" · "), checked: en.path.toLowerCase() === curKey, run: () => set({ action: "set", entry: { kind: "folder", path: en.path, name: en.name } }, "对话工作区：" + en.name) }); }
    items.push("-");
    items.push({ label: "输入文件夹路径…", run: () => {
      const tm = { hint: "按 Enter 设为这个对话的工作区（电脑上的绝对路径），Esc 取消", accept: async (v) => { const pth = String(v || "").trim().replace(/^"(.*)"$/, "$1"); if (!pth) return; hideQuickBox(); QI.textMode = null; await set({ action: "set", entry: { kind: "folder", path: pth } }, "对话工作区：" + pth); } };
      openQuick(cur && cur.path ? cur.path : "", { textMode: tm, title: "选择对话工作区", placeholder: "例如 E:\\project" });
    } });
    items.push({ group: "ws", label: "无工作区 / 用户目录", checked: !!cur && cur.kind === "home", run: () => set({ action: "set", entry: { kind: "home" } }, "对话工作区：用户目录") });
    if (cur && cur.path) items.push("-", { label: "当前工作区", sub: [{ label: "复制路径", run: () => copyText(cur.path) }, { label: "在资源管理器中显示", run: () => activityClick("explorer") }], run: () => {} });
    const rem = (r.entries || []).filter((en) => en.saved && en.path.toLowerCase() !== curKey);
    if (rem.length) items.push({ label: "从最近使用中移除", sub: rem.map((en) => ({ label: en.name, title: en.path, run: () => set({ action: "forget", path: en.path }, "已移除「" + en.name + "」") })), run: () => {} });
    menuAt(anchor, items, true);
  }

  // ---------- webui-ide-20261124：设置 / 键盘快捷方式 / 任务 / 运行和调试，网页端直接操作 ----------
  // ---------- hark-web-desktop：电脑画面（实时查看 + 直接操控 / 叫 AI 操控） ----------
  function toggleDesktopPage() {
    if (!permHas("desktop.view")) { toast("没有「查看电脑画面」权限。", true); return; }
    const existing = S.tabs.find((x) => x.id === "ide:desktop");
    if (existing) { closeTab(existing.id, true); return; }
    openDesktopTab();
  }
  function openDesktopTab() {
    if (!permHas("desktop.view")) { toast("没有「查看电脑画面」权限。", true); return null; }
    if (isPhone()) setMobile("editor");
    const id = "ide:desktop";
    let t = S.tabs.find((x) => x.id === id);
    if (!t) {
      t = { id, kind: "ide", ide: "desktop", title: "电脑画面", path: "", icon: "vm", preview: false, dirty: false };
      S.tabs.push(t); makeEditorShell(t);
      buildDesktopView(t);
    }
    syncChatOnlyClass();
    activateTab(id);
    syncPageToggles();
    return t;
  }
  function mapBrowserKeyToWinctl(e) {
    const k = String(e.key || "");
    const special = {
      Enter: "enter", Tab: "tab", Escape: "esc", Backspace: "backspace", Delete: "delete", Insert: "insert",
      Home: "home", End: "end", PageUp: "pageup", PageDown: "pagedown",
      ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", " ": "space",
      PrintScreen: "printscreen", Pause: "pause", ContextMenu: "apps"
    };
    if (/^F([1-9]|1[0-9]|2[0-4])$/.test(k)) return k.toLowerCase();
    if (special[k]) return special[k];
    if (k.length === 1 && /^[a-zA-Z0-9]$/.test(k)) return k.toLowerCase();
    return "";
  }
  function buildDesktopView(t) {
    const st = {
      monitor: store.get("desk.monitor", "primary"),
      fps: Number(store.get("desk.fps", 2)),
      quality: Number(store.get("desk.quality", 72)) || 72,
      maxWidth: Number(store.get("desk.maxWidth", 1280)) || 1280,
      fit: store.get("desk.fit", "fit"),
      paused: false,
      directOn: true,
      kbdOn: false,
      tapMode: "left",
      busy: false,
      disposed: false,
      timer: null,
      blobUrl: "",
      meta: null,
      monitorsSig: ""
    };
    const root = el("div", "oc-desk-view");
    const bar = el("div", "oc-desk-bar");
    const gLeft = el("div", "oc-desk-bar-group");
    const dot = el("span", "oc-desk-dot");
    const stText = el("span", "oc-desk-status", "连接中…");
    const metaText = el("span", "oc-desk-meta", "");
    const permPill = el("span", "oc-desk-pill", "");
    gLeft.append(dot, stText, metaText, permPill);

    const monSel = el("select", "oc-desk-select"); monSel.title = "选择显示器";
    monSel.append(new Option("主屏", "primary"), new Option("全部屏幕", "all"));
    monSel.value = st.monitor;
    monSel.onchange = () => { st.monitor = monSel.value; store.set("desk.monitor", st.monitor); pullFrame(true); };

    const fpsSel = el("select", "oc-desk-select"); fpsSel.title = "刷新频率";
    for (const [v, lbl] of [["4", "4 fps"], ["2", "2 fps"], ["1", "1 fps"], ["0.5", "0.5 fps"], ["0", "手动"]]) fpsSel.append(new Option(lbl, v));
    fpsSel.value = String(st.fps);
    fpsSel.onchange = () => { st.fps = Number(fpsSel.value) || 0; store.set("desk.fps", st.fps); scheduleNext(0); };

    const qualSel = el("select", "oc-desk-select"); qualSel.title = "画质";
    for (const [v, lbl] of [["960:60", "流畅"], ["1280:72", "均衡"], ["1920:82", "高清"]]) qualSel.append(new Option(lbl, v));
    qualSel.value = `${st.maxWidth}:${st.quality}`;
    if (!qualSel.value) qualSel.value = "1280:72";
    qualSel.onchange = () => { const [w, q] = qualSel.value.split(":").map(Number); st.maxWidth = w || 1280; st.quality = q || 72; store.set("desk.maxWidth", st.maxWidth); store.set("desk.quality", st.quality); pullFrame(true); };

    const mkBtn = (icon, label, title, onClick) => {
      const b = el("button", "oc-desk-btn"); b.type = "button"; b.title = title || label;
      b.innerHTML = CI(icon) + (label ? "<span>" + esc(label) + "</span>" : "");
      b.onclick = onClick;
      return b;
    };
    const pauseBtn = mkBtn("debug-pause", "暂停", "暂停 / 继续刷新", () => {
      st.paused = !st.paused;
      controls.syncView();
      if (!st.paused) pullFrame(true); else { dot.className = "oc-desk-dot paused"; stText.textContent = "已暂停"; }
    });
    const refreshBtn = mkBtn("refresh", "", "立即刷新画面", () => pullFrame(true));
    const fitBtn = mkBtn("screen-normal", st.fit === "actual" ? "原始" : "适应", "切换适应窗口 / 原始尺寸", () => {
      st.fit = st.fit === "actual" ? "fit" : "actual";
      store.set("desk.fit", st.fit);
      stage.classList.toggle("fit-actual", st.fit === "actual");
      controls.syncView();
    });
    const shotBtn = mkBtn("device-camera", "", "保存当前画面截图", () => {
      if (!st.blobUrl) return;
      const a = document.createElement("a"); a.href = st.blobUrl; a.download = "desktop-" + new Date().toISOString().replace(/[:.]/g, "-") + ".jpg"; a.click();
    });
    const fullBtn = mkBtn("screen-full", "", "全屏查看", () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else root.requestFullscreen?.().catch(() => {});
    });
    const ctlBtn = mkBtn("remote", "直接操控", "开启后点击/拖动/滚轮画面可直接操作电脑", () => {
      if (!permHas("desktop.control")) return;
      st.directOn = !st.directOn;
      syncCtlUI();
    });
    const kbdBtn = mkBtn("keyboard", "键盘直传", "聚焦画面时将键盘按键直接传到电脑", () => {
      if (!permHas("desktop.control")) return;
      st.kbdOn = !st.kbdOn;
      syncCtlUI();
      if (st.kbdOn) stage.focus();
    });

    // 快捷按键与触控辅助栏（仅拥有控制权限时显示）
    const keysBar = el("div", "oc-desk-keys-bar");
    const modeChips = [];
    for (const [m, lbl] of [["left", "单击"], ["dbl", "双击"], ["right", "右键"]]) {
      const b = el("button", "oc-desk-keychip" + (st.tapMode === m ? " on" : ""), lbl);
      b.type = "button"; b.title = "点击画面时的鼠标模式：" + lbl;
      b.onclick = () => { st.tapMode = m; for (const x of modeChips) x.btn.classList.toggle("on", x.m === m); };
      modeChips.push({ m, btn: b }); keysBar.appendChild(b);
    }
    const quickKeys = [
      ["Win", "win"], ["Alt+Tab", "alt+tab"], ["Win+D", "win+d"], ["Esc", "esc"], ["Enter", "enter"], ["Backspace", "backspace"],
      ["Ctrl+C", "ctrl+c"], ["Ctrl+V", "ctrl+v"], ["Ctrl+Z", "ctrl+z"], ["Ctrl+A", "ctrl+a"], ["Ctrl+S", "ctrl+s"],
      ["↑", "up"], ["↓", "down"], ["←", "left"], ["→", "right"], ["任务管理器", "ctrl+shift+esc"]
    ];
    for (const [lbl, seq] of quickKeys) {
      const b = el("button", "oc-desk-keychip", lbl); b.type = "button"; b.title = "发送快捷键 " + seq;
      b.onclick = () => sendInput({ action: "shortcut", keys: seq });
      keysBar.appendChild(b);
    }
    const scUp = el("button", "oc-desk-keychip", "上滚"); scUp.type = "button"; scUp.onclick = () => sendInput({ action: "scroll", direction: "up", amount: 5 });
    const scDn = el("button", "oc-desk-keychip", "下滚"); scDn.type = "button"; scDn.onclick = () => sendInput({ action: "scroll", direction: "down", amount: 5 });
    keysBar.append(scUp, scDn);

    // 主画面区域
    const stage = el("div", "oc-desk-stage" + (st.fit === "actual" ? " fit-actual" : ""));
    stage.tabIndex = 0;
    const wrap = el("div", "oc-desk-wrap");
    const img = el("img", "oc-desk-img"); img.alt = "电脑画面"; img.draggable = false;
    wrap.appendChild(img);
    const overlay = el("div", "oc-desk-overlay");
    const ovMsg = el("div", "oc-desk-overlay-msg", "正在获取电脑画面…");
    const ovRetry = mkBtn("refresh", "重试", "重新获取画面", () => pullFrame(true));
    ovRetry.classList.add("primary", "hidden");
    overlay.append(ovMsg, ovRetry);
    stage.append(wrap, overlay);

    // Text entry lives in the keyboard menu; the temporary chat owns its own composer.
    const dock = el("div", "oc-desk-dock");
    const typeRow = el("form", "oc-desk-dock-row");
    const typeLbl = el("span", "oc-desk-dock-label"); typeLbl.innerHTML = CI("keyboard") + "<span>直接输入</span>";
    const typeInput = el("input", "oc-desk-input"); typeInput.type = "text"; typeInput.placeholder = "向电脑当前焦点输入文字（支持中文 / 符号）…"; typeInput.autocomplete = "off";
    const typeSend = mkBtn("send", "输入", "发送到电脑", () => submitType(false));
    const typeEnter = mkBtn("newline", "输入+回车", "发送文字并按回车", () => submitType(true));
    typeRow.append(typeLbl, typeInput, typeSend, typeEnter);
    typeRow.onsubmit = (e) => { e.preventDefault(); submitType(true); };

    const roNote = el("div", "oc-desk-ro-note hidden");
    roNote.innerHTML = CI("lock") + "<span>当前账号只能查看。可在电脑端「网页端 → 访问账号与权限」中开启「控制电脑」。</span>";

    const controls = window.AllDeDesktopControls({
      root, state: st, bar, info: gLeft, dot, stText, metaText, pill: permPill, stage, ro: roNote,
      monSel, fpsSel, quality: qualSel, pauseBtn, refreshBtn, fitBtn, shotBtn, fullBtn,
      ctlBtn, kbdBtn, keysBar, modes: modeChips, dock, typeRow, typeInput, typeSend, typeEnter,
      img, wrap, cancelDrag: () => { dragStart = null; },
      viewerChat: body => api("desktop/temporary", { method: "POST", body }),
      panelUrl: "panel.html#viewer", canVoice: () => permHas("voice"),
      canChat: () => permHas("chat.view") && permHas("chat.send"),
      canChoose: () => canPickModel(), canApprove: () => permHas("chat.approve")
    });
    t.el.appendChild(root);

    function syncCtlUI() {
      controls.syncControl(permHas("desktop.view") && permHas("desktop.control"));
    }
    syncCtlUI();
    t.onPermsChanged = () => syncCtlUI();

    function mapCoords(clientX, clientY) {
      if (!st.meta || !st.meta.width || !st.meta.height) return null;
      const r = img.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const rx = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
      const ry = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
      return {
        x: st.meta.x + Math.min(st.meta.width - 1, Math.floor(rx * st.meta.width)),
        y: st.meta.y + Math.min(st.meta.height - 1, Math.floor(ry * st.meta.height)),
        px: rx * r.width,
        py: ry * r.height
      };
    }
    function ripple(px, py, right) {
      const dotEl = el("div", "oc-desk-ripple" + (right ? " right" : ""));
      dotEl.style.left = px + "px"; dotEl.style.top = py + "px";
      wrap.appendChild(dotEl);
      setTimeout(() => dotEl.remove(), 480);
    }
    async function sendInput(payload) {
      if (!permHas("desktop.control")) { toast("没有「控制电脑」权限。", true); return false; }
      try {
        await api("desktop/input", { method: "POST", body: payload });
        setTimeout(() => { if (!st.disposed && !st.paused) pullFrame(true); }, 140);
        return true;
      } catch (e) { fail(e); return false; }
    }
    async function submitType(pressEnter) {
      const text = typeInput.value;
      if (!text && !pressEnter) return;
      typeSend.disabled = typeEnter.disabled = true;
      try {
        const ok = await sendInput({ action: "type", text, press_enter: pressEnter });
        if (ok) typeInput.value = "";
      } finally { typeSend.disabled = typeEnter.disabled = false; }
    }

    // 鼠标 / 触控直接操控
    let dragStart = null;
    img.addEventListener("pointerdown", (e) => {
      if (!permHas("desktop.control") || !st.directOn) return;
      if (e.button === 2) return;
      const pt = mapCoords(e.clientX, e.clientY);
      if (!pt) return;
      e.preventDefault();
      stage.focus({ preventScroll: true });
      dragStart = { ...pt, clientX: e.clientX, clientY: e.clientY, button: e.button === 1 ? "middle" : "left", at: Date.now(), pointerId: e.pointerId };
      try { img.setPointerCapture(e.pointerId); } catch {}
    });
    img.addEventListener("pointerup", (e) => {
      if (!dragStart || dragStart.pointerId !== e.pointerId) return;
      const s0 = dragStart; dragStart = null;
      try { img.releasePointerCapture(e.pointerId); } catch {}
      if (!permHas("desktop.control") || !st.directOn) return;
      const pt = mapCoords(e.clientX, e.clientY) || s0;
      const dist = Math.hypot(e.clientX - s0.clientX, e.clientY - s0.clientY);
      if (dist > 8) {
        ripple(pt.px, pt.py, false);
        sendInput({ action: "drag", from: [s0.x, s0.y], to: [pt.x, pt.y], button: s0.button, duration_ms: Math.min(800, Math.max(120, Date.now() - s0.at)) });
        return;
      }
      const mods = [];
      if (e.ctrlKey) mods.push("ctrl");
      if (e.shiftKey) mods.push("shift");
      if (e.altKey) mods.push("alt");
      const btn = s0.button !== "left" ? s0.button : (st.tapMode === "right" ? "right" : "left");
      const clicks = st.tapMode === "dbl" ? 2 : 1;
      ripple(pt.px, pt.py, btn === "right");
      sendInput({ action: "click", x: pt.x, y: pt.y, button: btn, clicks, modifiers: mods });
      if (st.tapMode !== "left" && e.pointerType === "touch") {
        st.tapMode = "left"; for (const x of modeChips) x.btn.classList.toggle("on", x.m === "left");
        controls.syncMode();
      }
    });
    img.addEventListener("pointercancel", () => { dragStart = null; });
    img.addEventListener("dblclick", e => e.preventDefault());
    img.addEventListener("contextmenu", (e) => {
      if (!permHas("desktop.control") || !st.directOn) return;
      const pt = mapCoords(e.clientX, e.clientY);
      if (!pt) return;
      e.preventDefault(); e.stopPropagation();
      ripple(pt.px, pt.py, true);
      sendInput({ action: "click", x: pt.x, y: pt.y, button: "right", clicks: 1 });
    });
    let wheelTimer = null, wheelAccY = 0, wheelAccX = 0, wheelPt = null;
    img.addEventListener("wheel", (e) => {
      if (!permHas("desktop.control") || !st.directOn) return;
      const pt = mapCoords(e.clientX, e.clientY);
      if (!pt) return;
      e.preventDefault();
      wheelPt = pt; wheelAccY += e.deltaY; wheelAccX += e.deltaX;
      if (!wheelTimer) {
        wheelTimer = setTimeout(() => {
          wheelTimer = null;
          const p0 = wheelPt, dy = wheelAccY, dx = wheelAccX;
          wheelAccY = 0; wheelAccX = 0;
          if (!p0) return;
          if (Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) > 1) {
            sendInput({ action: "scroll", x: p0.x, y: p0.y, direction: dy > 0 ? "down" : "up", amount: Math.max(1, Math.min(12, Math.round(Math.abs(dy) / 80) || 3)) });
          } else if (Math.abs(dx) > 1) {
            sendInput({ action: "scroll", x: p0.x, y: p0.y, direction: dx > 0 ? "right" : "left", amount: Math.max(1, Math.min(12, Math.round(Math.abs(dx) / 80) || 3)) });
          }
        }, 90);
      }
    }, { passive: false });

    // 键盘直传（当「键盘直传」开启且聚焦在画面上时）
    stage.addEventListener("keydown", (e) => {
      if (!permHas("desktop.control") || !st.directOn || !st.kbdOn) return;
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT")) return;
      if (e.key === "Control" || e.key === "Shift" || e.key === "Alt" || e.key === "Meta") return;
      e.preventDefault(); e.stopPropagation();
      const mods = [];
      if (e.ctrlKey) mods.push("ctrl");
      if (e.altKey) mods.push("alt");
      if (e.shiftKey && (mods.length > 0 || e.key.length > 1)) mods.push("shift");
      const mapped = mapBrowserKeyToWinctl(e);
      if (mods.length > 0 && mapped) {
        sendInput({ action: "shortcut", keys: mods.concat([mapped]).join("+") });
      } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        sendInput({ action: "type", text: e.key, press_enter: false });
      } else if (mapped) {
        sendInput({ action: "shortcut", keys: mapped });
      }
    });

    function syncMonitors(mons) {
      if (!Array.isArray(mons) || !mons.length) return;
      const sig = mons.map((m) => `${m.index}:${m.width}x${m.height}:${m.primary}`).join("|");
      if (sig === st.monitorsSig) return;
      st.monitorsSig = sig;
      const cur = st.monitor;
      monSel.textContent = "";
      monSel.append(new Option("主屏", "primary"));
      if (mons.length > 1) monSel.append(new Option("全部屏幕", "all"));
      for (const m of mons) {
        const lbl = `显示器 ${Number(m.index) + 1}${m.primary ? " (主)" : ""} · ${m.width}×${m.height}`;
        monSel.append(new Option(lbl, String(m.index)));
      }
      monSel.value = [...monSel.options].some((o) => o.value === cur) ? cur : "primary";
    }

    function scheduleNext(overrideMs) {
      clearTimeout(st.timer); st.timer = null;
      if (st.disposed || st.paused || !(st.fps > 0) || !visible()) return;
      const delay = typeof overrideMs === "number" ? overrideMs : Math.max(180, Math.round(1000 / st.fps));
      st.timer = setTimeout(() => pullFrame(false), delay);
    }

    const visible = () => S.me && !document.hidden && S.active === t.id && (!isPhone() || S.mobile === "editor");
    function stopFrames() {
      clearTimeout(st.timer); st.timer = null;
      st.request?.abort(); st.request = null;
    }
    function syncFrames() {
      if (!visible()) stopFrames();
      else if (!st.blobUrl) pullFrame(true);
      else scheduleNext(0);
    }
    async function pullFrame(manual) {
      if (st.disposed || st.request || !visible() || (!manual && st.paused)) return;
      if (!permHas("desktop.view")) {
        dot.className = "oc-desk-dot err"; stText.textContent = "无查看权限";
        ovMsg.textContent = "当前账号没有「查看电脑画面」权限。"; ovRetry.classList.add("hidden"); overlay.classList.remove("hidden");
        return;
      }
      const request = st.request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 20000);
      const t0 = Date.now();
      try {
        const q = new URLSearchParams({ monitor: st.monitor, maxWidth: String(st.maxWidth), quality: String(st.quality), cursor: "1", _: String(t0) });
        const res = await fetch("api/desktop/screen?" + q.toString(), { credentials: "same-origin", headers: { "X-OC-Web": "1" }, cache: "no-store", signal: request.signal });
        if (st.request !== request) return;
        if (res.status === 401) { showLogin(); return; }
        if (!res.ok) {
          let errMsg = "获取画面失败（HTTP " + res.status + "）";
          try { const j = await res.json(); if (j && j.error) errMsg = j.error; } catch {}
          dot.className = "oc-desk-dot err"; stText.textContent = "画面暂不可用";
          ovMsg.textContent = errMsg; ovRetry.classList.remove("hidden"); overlay.classList.remove("hidden");
          if (res.status === 403) { loadWorkbench(true); return; }
          scheduleNext(2000);
          return;
        }
        const metaHdr = res.headers.get("X-OC-Screen-Meta");
        if (metaHdr) {
          try {
            st.meta = JSON.parse(decodeURIComponent(metaHdr));
            syncMonitors(st.meta.monitors);
            const parts = [];
            if (st.meta.width && st.meta.height) parts.push(`${st.meta.width}×${st.meta.height}`);
            if (st.meta.foreground) parts.push(st.meta.foreground);
            metaText.textContent = parts.join(" · ");
            metaText.title = metaText.textContent;
          } catch {}
        }
        const blob = await res.blob();
        if (st.request !== request || !visible()) return;
        const nextUrl = URL.createObjectURL(blob);
        const prevUrl = st.blobUrl;
        st.blobUrl = nextUrl;
        img.src = nextUrl;
        if (prevUrl) setTimeout(() => { try { URL.revokeObjectURL(prevUrl); } catch {} }, 100);
        overlay.classList.add("hidden");
        dot.className = st.paused ? "oc-desk-dot paused" : "oc-desk-dot live";
        stText.textContent = st.paused ? "已暂停" : (st.fps > 0 ? `实时 · ${Date.now() - t0}ms` : "手动刷新");
        scheduleNext();
      } catch (e) {
        if (st.request !== request) return;
        dot.className = "oc-desk-dot err"; stText.textContent = "连接中断";
        ovMsg.textContent = "无法连接电脑画面：" + (e && e.message || e);
        ovRetry.classList.remove("hidden"); overlay.classList.remove("hidden");
        scheduleNext(2500);
      } finally {
        clearTimeout(timeout);
        if (st.request === request) st.request = null;
      }
    }

    document.addEventListener("visibilitychange", syncFrames);
    const visibility = new ResizeObserver(syncFrames);
    visibility.observe(t.el);
    t.onClose = () => {
      st.disposed = true;
      controls.dispose();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", syncFrames);
      stopFrames();
      clearTimeout(wheelTimer);
      if (st.blobUrl) { try { URL.revokeObjectURL(st.blobUrl); } catch {} st.blobUrl = ""; }
    };
  }

  function openIdeTab(kind) {
    if (isPhone()) setMobile("editor");
    const id = "ide:" + kind;
    let t = S.tabs.find((x) => x.id === id);
    if (!t) {
      t = { id, kind: "ide", ide: kind, title: kind === "settings" ? "设置" : "键盘快捷方式", path: "", icon: kind === "settings" ? "settings-gear" : "keyboard", preview: false, dirty: false };
      S.tabs.push(t); makeEditorShell(t);
      if (kind === "settings") buildSettings(t); else buildKeybindings(t);
    }
    activateTab(id);
    const q = t.el.querySelector(".oc-ide-search"); if (q && !isPhone()) setTimeout(() => q.focus(), 0);
    return t;
  }
  async function openManagePanel(cmd, viewType, title, icon) {
    if (cmd === "allde.manageProviders" && !canManageProviders()) return;
    if (isPhone()) setMobile("editor");
    document.documentElement.classList.remove("oc-perm-chatonly");
    const deskVt = "mainThreadWebview-" + viewType;
    const existingDesk = S.tabs.find((x) => x.kind === "desk" && x.desk && x.desk.viewType === deskVt);
    if (existingDesk) { activateTab(existingDesk.id); return existingDesk; }
    const id = "ide:" + viewType;
    let t = S.tabs.find((x) => x.id === id);
    if (!t) {
      t = { id, kind: "ide", ide: viewType, title, path: "", icon: icon || "settings-gear", preview: false, dirty: false, desk: { kind: "webview", viewType: deskVt, label: title } };
      S.tabs.push(t); makeEditorShell(t);
      t.el.appendChild(el("div", "oc-wr-empty", "正在打开「" + title + "」…"));
    }
    activateTab(id);
    try { await api("desk/command", { method: "POST", body: { id: cmd } }); } catch (e) { fail(e); return t; }
    for (const ms of [80, 200, 420, 800, 1400]) {
      await wvSleep(ms);
      await loadWorkbench().catch(() => {});
      const de = ((WB.data && WB.data.editors) || []).find((x) => x.viewType === deskVt);
      if (de) { S.deskClosed.delete(deskTabId(de)); closeTab(id, true); openDeskTab(de, true); return; }
      if (await mountWebview(t)) { if (cmd === "allde.manageThemes") setTimeout(() => loadTheme().catch(() => {}), 1200); return t; }
    }
    renderDeskTab(t);
    return t;
  }
  const ideDebounce = (fn, ms) => { let h; return (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); }; };
  const jsonText = (v) => (v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v, null, 2));
  const settingLabel = (key) => { const parts = key.split("."); const name = parts.pop(); const human = (s) => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()); return { cat: parts.map(human).join(" › "), name: human(name) }; };

  // ----- 设置 -----
  function buildSettings(t) {
    const st = { q: "", scope: "user", limit: 150, seq: 0, data: null };
    t.ideState = st;
    const root = el("div", "oc-ide oc-ide-settings");
    const head = el("div", "oc-ide-head");
    const search = el("input", "oc-ide-search"); search.placeholder = "搜索设置（@modified 只看已修改的）"; search.spellcheck = false;
    const scopes = el("div", "oc-ide-scopes");
    const mk = (k, label) => { const b = el("a", "oc-ide-scope" + (st.scope === k ? " on" : ""), label); b.onclick = () => { st.scope = k; for (const x of scopes.children) x.classList.toggle("on", x === b); draw(); }; return b; };
    scopes.append(mk("user", "用户"), mk("workspace", "工作区"));
    const count = el("span", "oc-ide-count");
    head.append(search, scopes, count);
    const body = el("div", "oc-ide-body"); const side = el("div", "oc-ide-side"); const list = el("div", "oc-ide-list");
    body.append(side, list); root.append(head, body); t.el.appendChild(root);
    const load = async () => {
      const seq = ++st.seq;
      try { const r = await api("ide/settings?limit=" + st.limit + "&q=" + encodeURIComponent(st.q)); if (seq !== st.seq) return; st.data = r; draw(); }
      catch (e) { if (seq === st.seq) { list.textContent = ""; list.appendChild(el("div", "oc-wr-empty", "读取设置失败：" + e.message)); } }
    };
    t.reloadIde = load;
    search.addEventListener("input", ideDebounce(() => { st.q = search.value; st.limit = 150; load(); }, 180));
    const save = async (it, value, remove) => {
      try { await api("ide/settings/set", { method: "POST", body: { key: it.key, value, remove: !!remove, target: st.scope } }); status(remove ? "已重置 " + it.key : "已保存 " + it.key); load(); }
      catch (e) { fail(e); }
    };
    function control(it) {
      const scoped = st.scope === "workspace" ? it.workspace : it.user;
      const cur = scoped !== undefined ? scoped : st.scope === "workspace" ? it.value : (it.user !== undefined ? it.user : it.def);
      const box = el("div", "oc-ide-ctl");
      if (it.type === "boolean") {
        const lab = el("label", "oc-ide-check"); const cb = el("input"); cb.type = "checkbox"; cb.checked = cur === true;
        cb.onchange = () => save(it, cb.checked); lab.append(cb, el("span", "", it.desc ? it.desc.split("\n")[0].slice(0, 160) : "启用")); box.appendChild(lab); return box;
      }
      if (it.enum && it.enum.length) {
        const sel = el("select", "oc-ide-select");
        it.enum.forEach((v, i) => { const o = el("option", "", String(v) + (it.enumDescriptions && it.enumDescriptions[i] ? " — " + it.enumDescriptions[i].slice(0, 80) : "")); o.value = JSON.stringify(v); if (JSON.stringify(v) === JSON.stringify(cur)) o.selected = true; sel.appendChild(o); });
        sel.onchange = () => save(it, JSON.parse(sel.value)); box.appendChild(sel); return box;
      }
      if (it.type === "number" || it.type === "integer" || it.type === "string") {
        const inp = el("input", "oc-ide-input"); inp.value = cur === undefined || cur === null ? "" : String(cur); inp.spellcheck = false;
        if (it.type !== "string") { inp.type = "number"; if (it.min !== undefined) inp.min = it.min; if (it.max !== undefined) inp.max = it.max; }
        const commit = () => { const raw = inp.value; let v = raw; if (it.type !== "string") { if (raw.trim() === "") return; v = Number(raw); if (!Number.isFinite(v)) { toast("请输入数字", true); return; } } if (JSON.stringify(v) !== JSON.stringify(cur)) save(it, v); };
        inp.onchange = commit; inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } };
        box.appendChild(inp); return box;
      }
      const ta = el("textarea", "oc-ide-json"); ta.value = jsonText(cur === undefined ? it.def : cur); ta.spellcheck = false; ta.rows = Math.min(10, Math.max(3, ta.value.split("\n").length));
      const ok = el("a", "monaco-button monaco-text-button oc-ide-btn", "保存");
      ok.onclick = () => { let v; try { v = JSON.parse(ta.value); } catch (e) { toast("不是有效的 JSON：" + e.message, true); return; } save(it, v); };
      box.append(ta, ok); return box;
    }
    function draw() {
      const r = st.data; if (!r) return;
      count.textContent = (r.total || 0) + " 个设置";
      side.textContent = "";
      for (const g of r.groups || []) { const a = el("a", "oc-ide-group" + (st.q.trim() === g.name + "." ? " on" : ""), g.name); a.title = g.n + " 个设置"; a.onclick = () => { search.value = st.q = g.name + "."; st.limit = 150; load(); }; side.appendChild(a); }
      list.textContent = "";
      if (st.scope === "workspace" && !r.folderOpen) list.appendChild(el("div", "oc-ide-note", "电脑上没有打开文件夹，工作区设置不可用。"));
      if (!r.items.length) { list.appendChild(el("div", "oc-wr-empty", "没有匹配的设置")); return; }
      const frag = document.createDocumentFragment();
      for (const it of r.items) {
        const row = el("div", "oc-ide-setting");
        const scoped = st.scope === "workspace" ? it.workspace : it.user;
        if (scoped !== undefined) row.classList.add("modified");
        const lb = settingLabel(it.key);
        const title = el("div", "oc-ide-stitle"); if (lb.cat) title.appendChild(el("span", "oc-ide-cat", lb.cat + ": ")); title.appendChild(el("span", "oc-ide-name", lb.name));
        if (scoped !== undefined) { const rs = el("a", "oc-ide-reset", "重置"); rs.title = "删除" + (st.scope === "workspace" ? "工作区" : "用户") + "设置，恢复默认值"; rs.onclick = () => save(it, undefined, true); title.appendChild(rs); }
        if (st.scope === "user" && it.workspace !== undefined) title.appendChild(el("span", "oc-ide-also", "（工作区中也已修改）"));
        row.appendChild(title);
        const key = el("div", "oc-ide-key", it.key); key.title = "复制设置 ID"; key.onclick = () => copyText(it.key); row.appendChild(key);
        if (it.type !== "boolean" && it.desc) row.appendChild(el("div", "oc-ide-desc", it.desc));
        row.appendChild(control(it));
        frag.appendChild(row);
      }
      list.appendChild(frag);
      if (r.total > r.items.length) { const more = el("a", "monaco-button monaco-text-button oc-ide-more", "显示更多（共 " + r.total + " 个）"); more.onclick = () => { st.limit += 300; load(); }; list.appendChild(more); }
    }
    load();
  }

  // ----- 键盘快捷方式 -----
  const KB_MODS = ["ctrl", "shift", "alt", "meta"];
  function kbFromEvent(e) {
    const k = e.key; if (["Control", "Shift", "Alt", "Meta"].includes(k)) return "";
    const parts = []; if (e.ctrlKey) parts.push("ctrl"); if (e.shiftKey) parts.push("shift"); if (e.altKey) parts.push("alt"); if (e.metaKey) parts.push(isMac ? "cmd" : "win");
    let name = e.code && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.code && /^Digit\d$/.test(e.code) ? e.code.slice(5) : k.length === 1 ? k.toLowerCase() : k.toLowerCase();
    const map = { arrowup: "up", arrowdown: "down", arrowleft: "left", arrowright: "right", " ": "space", escape: "escape", "`": "`", backquote: "`" };
    name = map[name] || name;
    parts.push(name); return parts.join("+");
  }
  const kbPretty = (k) => String(k || "").split(" ").map((c) => c.split("+").map((p) => (p.length === 1 ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1))).join("+")).join(" ");
  function recordKey(onDone) {
    const ov = el("div", "oc-ide-rec"); const box = el("div", "oc-ide-rec-box");
    box.append(el("div", "", "按下想要的组合键，然后按 Enter"), el("div", "oc-ide-rec-key", "…"), el("div", "oc-wr-muted", "Esc 取消 · 可以连按两组（和弦）"));
    ov.appendChild(box); document.body.appendChild(ov);
    let chords = [];
    const keyEl = box.querySelector(".oc-ide-rec-key");
    const done = (v) => { document.removeEventListener("keydown", on, true); ov.remove(); if (v) onDone(v); };
    const on = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey) return done(null);
      if (e.key === "Enter" && !e.ctrlKey && !e.altKey && !e.shiftKey && chords.length) return done(chords.join(" "));
      const s = kbFromEvent(e); if (!s) return;
      if (chords.length >= 2) chords = [];
      chords.push(s); keyEl.textContent = kbPretty(chords.join(" "));
    };
    document.addEventListener("keydown", on, true);
    ov.onclick = (e) => { if (e.target === ov) done(null); };
  }
  function buildKeybindings(t) {
    const st = { q: "", limit: 200, seq: 0, data: null };
    t.ideState = st;
    const root = el("div", "oc-ide oc-ide-kb");
    const head = el("div", "oc-ide-head");
    const search = el("input", "oc-ide-search"); search.placeholder = "搜索命令、按键或条件"; search.spellcheck = false;
    const rec = el("a", "action-label codicon codicon-record-keys oc-ide-iconbtn"); rec.title = "按按键搜索";
    rec.onclick = () => recordKey((k) => { search.value = st.q = k; load(); });
    const add = el("a", "monaco-button monaco-text-button oc-ide-btn", "添加快捷键");
    add.onclick = async () => { const cmd = await wrPrompt("命令 ID（例如 workbench.action.files.save）"); if (!cmd) return; recordKey(async (k) => { const when = (await wrPrompt("条件（when，可留空）", "")) || ""; kbSet({ action: "add", command: cmd.trim(), key: k, when }); }); };
    const count = el("span", "oc-ide-count");
    head.append(search, rec, add, count);
    const list = el("div", "oc-ide-list oc-ide-kblist");
    root.append(head, list); t.el.appendChild(root);
    const load = async () => {
      const seq = ++st.seq;
      try { const r = await api("ide/keybindings?limit=" + st.limit + "&q=" + encodeURIComponent(st.q)); if (seq !== st.seq) return; st.data = r; draw(); }
      catch (e) { if (seq === st.seq) { list.textContent = ""; list.appendChild(el("div", "oc-wr-empty", "读取快捷键失败：" + e.message)); } }
    };
    t.reloadIde = load;
    const kbSet = async (body) => { try { await api("ide/keybindings/set", { method: "POST", body }); status("已更新快捷键"); load(); } catch (e) { fail(e); } };
    search.addEventListener("input", ideDebounce(() => { st.q = search.value; st.limit = 200; load(); }, 180));
    function draw() {
      const r = st.data; if (!r) return;
      count.textContent = r.total + " 条";
      list.textContent = "";
      if (r.userError) list.appendChild(el("div", "oc-ide-note", "keybindings.json 读不了：" + r.userError));
      const tbl = el("div", "oc-ide-kbtable");
      const hdr = el("div", "oc-ide-kbrow oc-ide-kbhdr"); for (const h of ["命令", "按键", "条件", "来源", ""]) hdr.appendChild(el("div", "", h)); tbl.appendChild(hdr);
      for (const it of r.items) {
        const row = el("div", "oc-ide-kbrow" + (it.removed ? " removed" : "") + (it.source === "user" ? " user" : ""));
        const c = el("div", "oc-ide-kbcmd"); c.appendChild(el("div", "", it.title || it.command)); if (it.title) c.appendChild(el("div", "oc-wr-muted", it.command));
        const k = el("div", "oc-ide-kbkey"); for (const p of kbPretty(it.key).split(" ")) k.appendChild(el("span", "monaco-keybinding-key", p));
        row.append(c, k, el("div", "oc-ide-kbwhen", it.when || ""), el("div", "", it.removed ? "默认（已移除）" : it.source === "user" ? "用户" : "默认"));
        const acts = el("div", "oc-ide-kbacts");
        const btn = (icon, title, fn) => { const a = el("a", "action-label codicon codicon-" + icon); a.title = title; a.onclick = (e) => { e.stopPropagation(); fn(); }; acts.appendChild(a); };
        btn("edit", "更改按键", () => recordKey(async (key) => {
          if (it.source === "user") { await kbSet({ action: "remove", userIndex: it.userIndex }); await kbSet({ action: "add", command: it.command, key, when: it.when }); }
          else { await kbSet({ action: "disable", command: it.command, key: it.key, when: it.when }); await kbSet({ action: "add", command: it.command, key, when: it.when }); }
        }));
        if (it.removed) btn("discard", "恢复默认", () => kbSet({ action: "restore", command: it.command, key: it.key }));
        else btn("trash", it.source === "user" ? "删除" : "移除默认快捷键", () => it.source === "user" ? kbSet({ action: "remove", userIndex: it.userIndex }) : kbSet({ action: "disable", command: it.command, key: it.key, when: it.when }));
        row.appendChild(acts); row.ondblclick = () => acts.firstChild.click();
        tbl.appendChild(row);
      }
      list.appendChild(tbl);
      if (r.total > r.items.length) { const more = el("a", "monaco-button monaco-text-button oc-ide-more", "显示更多（共 " + r.total + " 条）"); more.onclick = () => { st.limit += 400; load(); }; list.appendChild(more); }
    }
    load();
  }

  // ----- 任务 -----
  const TASKS = { list: [], loading: null };
  async function loadTasks() {
    if (TASKS.loading) return TASKS.loading;
    TASKS.loading = (async () => { try { const r = await api("ide/tasks"); TASKS.list = r.tasks || []; } catch (e) { fail(e); } finally { TASKS.loading = null; } renderRunTasks(); return TASKS.list; })();
    return TASKS.loading;
  }
  async function runTask(tk, desk) {
    try {
      const r = await api("ide/tasks/run", { method: "POST", body: { id: tk.id, desk: !!desk, root: S.root, cols: 100, rows: 30 } });
      if (r.terminal) { const term = attachTerminal(r.terminal); TERM.show(term.id); if (isPhone()) setMobile("terminal"); else { togglePanel(true); showPanel("terminal"); } status("已在网页端终端运行任务「" + tk.name + "」"); }
      else status("已在电脑上运行任务「" + tk.name + "」");
      setTimeout(loadTasks, 800);
    } catch (e) { fail(e); }
  }
  async function pickTask(group) {
    const list = await loadTasks();
    const items = (group ? list.filter((x) => x.group === group) : list).map((x) => ({ label: x.name, desc: [x.source, x.detail].filter(Boolean).join(" · "), run: () => runTask(x) }));
    if (!items.length) { toast(group ? "没有生成任务" : "没有找到任务", true); return; }
    if (group && items.length === 1) { items[0].run(); return; }
    openQuick("", { items, placeholder: group ? "选择要运行的生成任务" : "选择要运行的任务" });
  }

  // ----- 运行和调试 -----
  const DBG = { seq: 0, data: null, timer: null, stack: null, frame: 0, session: "", expanded: new Map(), vars: new Map(), lines: [], busy: false, cfg: store.get("debugConfig", "") };
  const debugActive = () => !!(DBG.data && DBG.data.sessions && DBG.data.sessions.length);
  const debugStopped = () => !!(DBG.data && DBG.data.sessions && DBG.data.sessions.some((s) => s.stopped));
  async function pollDebug(force) {
    clearTimeout(DBG.timer);
    if (document.hidden || !S.me || !permHas("ide.run")) return;
    if (!DBG.busy) {
      DBG.busy = true;
      try {
        const prevSig = DBG.sig;
        const r = await api("ide/debug?since=" + DBG.seq);
        if (r.lines && r.lines.length) appendDebugLines(r.lines);
        DBG.seq = r.seq;
        const { lines, seq, ...rest } = r; const sig = JSON.stringify(rest);
        DBG.data = r;
        if (sig !== prevSig) { DBG.sig = sig; onDebugChanged(); }
      } catch (e) { /* 断线时下次再试 */ }
      finally { DBG.busy = false; }
    }
    const want = debugActive() ? 600 : (S.view === "run" || PANEL.which === "debug") ? 2500 : 6000;
    clearTimeout(DBG.timer);
    DBG.timer = setTimeout(pollDebug, want);
  }
  function onDebugChanged() {
    const d = DBG.data;
    if (!d.sessions.some((s) => s.id === DBG.session)) DBG.session = (d.sessions.find((s) => s.stopped) || d.sessions.find((s) => s.active) || d.sessions[0] || {}).id || "";
    if (debugStopped()) loadStack(); else { DBG.stack = null; DBG.frame = 0; DBG.vars.clear(); }
    renderRunView(); refreshGutters();
    $("sb-debug-item") && $("sb-debug-item").classList.toggle("hidden", !debugActive());
    document.body.classList.toggle("oc-debugging", debugActive());
  }
  async function loadStack() {
    try {
      const st = await api("ide/debug/stack?session=" + encodeURIComponent(DBG.session));
      DBG.stack = st;
      const th = (st.threads || []).find((x) => x.stopped && x.frames.length);
      const top = th && th.frames.find((f) => f.root >= 0) || (th && th.frames[0]);
      if (top && (!DBG.frame || !th.frames.some((f) => f.id === DBG.frame))) { DBG.frame = top.id; DBG.vars.clear(); if (top.root >= 0 && top.path) openFile(top.root, top.path, { line: top.line, col: Math.max(0, top.column - 1), len: 0 }); }
      await loadScopes();
      renderRunView(); refreshGutters();
    } catch (e) { DBG.stack = null; renderRunView(); }
  }
  async function loadScopes() {
    if (!DBG.frame) return;
    try { const r = await api("ide/debug/variables?session=" + encodeURIComponent(DBG.session) + "&ref=" + (-DBG.frame)); DBG.vars.set("scopes", r.items || []);
      for (const s of r.items || []) if (!s.expensive && s.ref && !DBG.expanded.has("s:" + s.name)) DBG.expanded.set("s:" + s.name, true);
      for (const s of r.items || []) if (s.ref && DBG.expanded.get("s:" + s.name)) await loadVars(s.ref);
    } catch {}
  }
  async function loadVars(ref) { try { const r = await api("ide/debug/variables?session=" + encodeURIComponent(DBG.session) + "&ref=" + ref); DBG.vars.set(ref, r.items || []); } catch { DBG.vars.set(ref, []); } }
  async function debugCall(path, body, okText) {
    try { await api("ide/" + path, { method: "POST", body }); if (okText) status(okText); setTimeout(() => pollDebug(true), 150); return true; } catch (e) { fail(e); return false; }
  }
  function toggleBpAtCursor() {
    const t = activeTab(); if (!t || t.kind !== "file" || !t.input) return;
    const line = t.input.value.slice(0, t.input.selectionStart).split("\n").length;
    if (DBG.data) { const bps = DBG.data.breakpoints; const i = bps.findIndex((b) => b.root === t.root && b.path === t.path && b.line === line); if (i >= 0) bps.splice(i, 1); else bps.push({ id: "tmp", root: t.root, path: t.path, line, enabled: true }); syncGutter(t, true, true); }
    toggleBreakpoint(t.root, t.path, line);
  }
  async function debugStart(noDebug) {
    noDebug = noDebug === true;
    const d = DBG.data; const cfgs = (d && d.configs) || [];
    const pick = cfgs.find((c) => c.name + "|" + c.folder === DBG.cfg) || cfgs[0];
    if (!pick) { if (!S.roots.length) { toast("没有打开的工作区", true); return; } if (await wrConfirm("没有 launch.json 启动配置。用电脑上的默认方式启动调试？")) debugCall("debug/start", { name: "", noDebug }, "已开始" + (noDebug ? "运行" : "调试")); return; }
    showPanel("debug"); togglePanel(true);
    debugCall("debug/start", { name: pick.name, folder: pick.folder, noDebug }, (noDebug ? "已开始运行：" : "已开始调试：") + pick.name);
  }
  const debugControl = (action) => debugCall("debug/control", { action, session: DBG.session });
  function toggleBreakpoint(root, path, line) { return debugCall("debug/breakpoint", { action: "toggle", root, path, line }); }
  function renderRunView() {
    const host = $("run-body"); if (!host) return;
    if (S.view !== "run" && !isPhone()) { DBG.dirtyView = true; return; }
    DBG.dirtyView = false;
    const d = DBG.data || { configs: [], sessions: [], breakpoints: [] };
    const sc = host.scrollTop; host.textContent = "";
    // 顶部：启动配置 + 开始；调试中显示调试工具栏
    const bar = el("div", "oc-dbg-bar");
    const sel = el("select", "oc-dbg-config");
    if (!d.configs.length) sel.appendChild(el("option", "", "没有启动配置"));
    for (const c of d.configs) { const o = el("option", "", c.name + (S.roots.length > 1 ? " (" + c.folderName + ")" : "")); o.value = c.name + "|" + c.folder; if (o.value === DBG.cfg) o.selected = true; sel.appendChild(o); }
    sel.onchange = () => { DBG.cfg = sel.value; store.set("debugConfig", DBG.cfg); };
    const go = el("a", "action-label codicon codicon-debug-start oc-dbg-go"); go.title = "开始调试 (F5)"; go.onclick = () => debugStart();
    const cfgBtn = el("a", "action-label codicon codicon-gear"); cfgBtn.title = "打开 launch.json"; cfgBtn.onclick = () => openLaunchJson();
    bar.append(go, sel, cfgBtn); host.appendChild(bar);
    if (debugActive()) {
      const tb = el("div", "oc-dbg-toolbar");
      const stopped = debugStopped();
      const b = (icon, title, fn, dis) => { const a = el("a", "action-label codicon codicon-" + icon + (dis ? " disabled" : "")); a.title = title; if (!dis) a.onclick = fn; tb.appendChild(a); };
      if (stopped) b("debug-continue", "继续 (F5)", () => debugControl("continue")); else b("debug-pause", "暂停 (F6)", () => debugControl("pause"));
      b("debug-step-over", "单步跳过 (F10)", () => debugControl("stepOver"), !stopped);
      b("debug-step-into", "单步调试 (F11)", () => debugControl("stepInto"), !stopped);
      b("debug-step-out", "单步跳出 (Shift+F11)", () => debugControl("stepOut"), !stopped);
      b("debug-restart", "重启 (Ctrl+Shift+F5)", () => debugControl("restart"));
      b("debug-stop", "停止 (Shift+F5)", () => debugControl("stop"));
      host.appendChild(tb);
    }
    const section = (key, title, fill, actions) => {
      const open = store.get("dbgSec." + key, true);
      const sec = el("div", "oc-dbg-sec" + (open ? "" : " collapsed"));
      const h = el("div", "oc-dbg-sechead"); h.appendChild(el("span", "codicon codicon-chevron-" + (open ? "down" : "right"))); h.appendChild(el("span", "oc-dbg-sectitle", title));
      if (actions) { const as = el("span", "oc-dbg-secacts"); for (const [icon, tip, fn] of actions) { const a = el("a", "action-label codicon codicon-" + icon); a.title = tip; a.onclick = (e) => { e.stopPropagation(); fn(); }; as.appendChild(a); } h.appendChild(as); }
      h.onclick = () => { store.set("dbgSec." + key, !open); renderRunView(); };
      sec.appendChild(h); if (open) { const b = el("div", "oc-dbg-secbody"); fill(b); sec.appendChild(b); }
      host.appendChild(sec);
    };
    section("vars", "变量", (b) => {
      const scopes = DBG.vars.get("scopes");
      if (!debugStopped() || !scopes) { b.appendChild(el("div", "oc-dbg-empty", debugActive() ? "程序运行中" : "未在调试")); return; }
      for (const s of scopes) varNode(b, { name: s.name, value: "", ref: s.ref, scope: true }, 0, "s:" + s.name);
    });
    section("stack", "调用堆栈", (b) => {
      if (!debugActive()) { b.appendChild(el("div", "oc-dbg-empty", "未在调试")); return; }
      for (const s of d.sessions) {
        const sr = el("div", "oc-dbg-row oc-dbg-session" + (s.id === DBG.session ? " on" : "")); sr.appendChild(el("span", "codicon codicon-" + (s.stopped ? "debug-pause" : "debug-start")));
        sr.appendChild(el("span", "", s.name)); sr.appendChild(el("span", "oc-dbg-state", s.stopped ? "已暂停" + (s.stopped.reason ? "（" + s.stopped.reason + "）" : "") : "正在运行"));
        sr.onclick = () => { DBG.session = s.id; DBG.frame = 0; DBG.vars.clear(); loadStack(); }; b.appendChild(sr);
        if (s.id !== DBG.session || !DBG.stack) continue;
        for (const th of DBG.stack.threads || []) {
          if ((DBG.stack.threads || []).length > 1) { const tr = el("div", "oc-dbg-row oc-dbg-thread"); tr.append(el("span", "", th.name), el("span", "oc-dbg-state", th.stopped ? "已暂停" : "正在运行")); b.appendChild(tr); }
          for (const f of th.frames || []) {
            const fr = el("div", "oc-dbg-row oc-dbg-frame" + (f.id === DBG.frame ? " on" : "") + (f.presentation === "subtle" || f.presentation === "deemphasize" ? " subtle" : ""));
            fr.append(el("span", "oc-dbg-fname", f.name), el("span", "oc-dbg-floc", (f.path ? baseName(f.path) : f.source) + ":" + f.line));
            fr.title = (f.path || f.source) + ":" + f.line;
            fr.onclick = async () => { DBG.frame = f.id; DBG.vars.clear(); if (f.root >= 0 && f.path) openFile(f.root, f.path, { line: f.line, col: Math.max(0, f.column - 1), len: 0 }); else toast("这个位置不在工作区里：" + (f.path || f.source)); await loadScopes(); renderRunView(); refreshGutters(); };
            b.appendChild(fr);
          }
        }
      }
    });
    section("bps", "断点", (b) => {
      if (!d.breakpoints.length) { b.appendChild(el("div", "oc-dbg-empty", "在编辑器行号上单击即可添加断点")); return; }
      for (const bp of d.breakpoints) {
        const r = el("div", "oc-dbg-row oc-dbg-bp");
        const cb = el("input"); cb.type = "checkbox"; cb.checked = bp.enabled; cb.onclick = (e) => { e.stopPropagation(); debugCall("debug/breakpoint", { action: "enable", id: bp.id, enabled: cb.checked }); };
        r.append(cb, el("span", "oc-dbg-fname", bp.root >= 0 ? baseName(bp.path) : bp.path), el("span", "oc-dbg-floc", (bp.root >= 0 ? dirName(bp.path) + " " : "") + bp.line));
        if (bp.condition) r.appendChild(el("span", "oc-dbg-cond", "条件：" + bp.condition));
        const ed = el("a", "action-label codicon codicon-edit"); ed.title = "编辑条件"; ed.onclick = async (e) => { e.stopPropagation(); const c = await wrPrompt("断点条件（表达式为真时才暂停，留空去掉条件）", bp.condition || ""); if (c !== null) debugCall("debug/breakpoint", { action: "condition", id: bp.id, condition: c }); };
        const rm = el("a", "action-label codicon codicon-close"); rm.title = "删除断点"; rm.onclick = (e) => { e.stopPropagation(); debugCall("debug/breakpoint", { action: "remove", id: bp.id }); };
        r.append(ed, rm);
        r.onclick = () => { if (bp.root >= 0) openFile(bp.root, bp.path, { line: bp.line, col: 0, len: 0 }); };
        b.appendChild(r);
      }
    }, d.breakpoints.length ? [["close-all", "删除所有断点", async () => { if (await wrConfirm("删除所有断点？")) debugCall("debug/breakpoint", { action: "clear" }); }]] : null);
    section("tasks", "任务", (b) => { DBG.taskBody = b; fillTasks(b); }, [["refresh", "刷新任务", () => loadTasks()]]);
    host.scrollTop = sc;
  }
  function fillTasks(b) {
    b.textContent = "";
    if (!TASKS.list.length) { b.appendChild(el("div", "oc-dbg-empty", TASKS.loading ? "正在读取任务…" : "没有找到任务（tasks.json、npm 脚本等）")); if (!TASKS.loaded) { TASKS.loaded = true; loadTasks(); } return; }
    for (const tk of TASKS.list) {
      const r = el("div", "oc-dbg-row oc-dbg-task" + (tk.running ? " running" : ""));
      r.append(el("span", "codicon codicon-" + (tk.running ? "loading codicon-modifier-spin" : tk.group === "build" ? "tools" : tk.group === "test" ? "beaker" : "play")), el("span", "oc-dbg-fname", tk.name), el("span", "oc-dbg-floc", tk.source + (tk.detail ? " · " + tk.detail : "")));
      r.title = tk.detail || tk.name;
      const run = el("a", "action-label codicon codicon-run"); run.title = "在网页端终端运行"; run.onclick = (e) => { e.stopPropagation(); runTask(tk); };
      const more = el("a", "action-label codicon codicon-ellipsis"); more.title = "更多";
      more.onclick = (e) => { e.stopPropagation(); const rc = more.getBoundingClientRect(); showMenu(rc.left, rc.bottom, [{ label: "在网页端终端运行", run: () => runTask(tk) }, { label: "在电脑上运行（原生任务）", run: () => runTask(tk, true) }].concat(tk.running ? [{ label: "终止任务", run: () => api("ide/tasks/terminate", { method: "POST", body: { id: tk.id } }).then(() => { status("已终止「" + tk.name + "」"); loadTasks(); }, fail) }] : []), more); };
      r.append(run, more); r.ondblclick = () => runTask(tk);
      b.appendChild(r);
    }
  }
  function renderRunTasks() { if (DBG.taskBody && DBG.taskBody.isConnected) fillTasks(DBG.taskBody); }
  function varNode(parent, v, depth, key) {
    const row = el("div", "oc-dbg-row oc-dbg-var"); row.style.paddingLeft = (8 + depth * 12) + "px";
    const k = key || (depth + ":" + v.name + ":" + v.ref);
    const open = v.ref ? !!DBG.expanded.get(k) : false;
    row.appendChild(el("span", "codicon " + (v.ref ? "codicon-chevron-" + (open ? "down" : "right") : "oc-dbg-nochev")));
    row.appendChild(el("span", v.scope ? "oc-dbg-scope" : "oc-dbg-vname", v.name));
    if (!v.scope) { row.appendChild(el("span", "oc-dbg-colon", ": ")); const val = el("span", "oc-dbg-vval", v.value); val.title = (v.type ? v.type + " " : "") + v.value; row.appendChild(val); }
    if (v.ref) row.onclick = async () => { DBG.expanded.set(k, !open); if (!open && !DBG.vars.has(v.ref)) await loadVars(v.ref); renderRunView(); };
    parent.appendChild(row);
    if (open) { const kids = DBG.vars.get(v.ref); if (!kids) { parent.appendChild(el("div", "oc-dbg-empty", "…")); loadVars(v.ref).then(renderRunView); } else for (const c of kids.slice(0, 300)) varNode(parent, c, depth + 1, k + "/" + c.name); }
  }
  async function openLaunchJson() {
    if (!S.roots.length) { toast("没有打开的工作区", true); return; }
    try { await api("files/read?root=" + S.root + "&path=" + encodeURIComponent(".vscode/launch.json")); openFile(S.root, ".vscode/launch.json"); }
    catch (e) {
      if (e.status !== 404) { fail(e); return; }
      if (!(await wrConfirm("工作区还没有 .vscode/launch.json，现在创建一个？"))) return;
      try { await api("files/create", { method: "POST", body: { root: S.root, path: ".vscode", dir: true } }); } catch {}
      try { await api("files/create", { method: "POST", body: { root: S.root, path: ".vscode/launch.json", text: '{\n  "version": "0.2.0",\n  "configurations": [\n    {\n      "type": "node",\n      "request": "launch",\n      "name": "启动程序",\n      "program": "${workspaceFolder}/index.js"\n    }\n  ]\n}\n' } }); openFile(S.root, ".vscode/launch.json"); }
      catch (e2) { fail(e2); }
    }
  }
  // 调试控制台
  function appendDebugLines(lines) {
    const box = $("debug-out"); if (!box) return;
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
    const frag = document.createDocumentFragment();
    for (const l of lines) { const s = el("span", "oc-dbg-line " + l.category, l.text.endsWith("\n") || l.category === "input" || l.category === "result" || l.category === "console" ? l.text.replace(/\n?$/, "\n") : l.text); frag.appendChild(s); }
    box.appendChild(frag);
    while (box.childNodes.length > 5000) box.removeChild(box.firstChild);
    if (atBottom) box.scrollTop = box.scrollHeight;
  }
  function initDebugConsole() {
    const inp = $("debug-input"); if (!inp) return;
    const hist = []; let hi = 0;
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); const v = inp.value.trim(); if (!v) return; hist.push(v); hi = hist.length; inp.value = ""; api("ide/debug/evaluate", { method: "POST", body: { expression: v, session: DBG.session, frameId: DBG.frame } }).then(() => pollDebug(true), fail); }
      else if (e.key === "ArrowUp" && !inp.value.includes("\n")) { if (hi > 0) { hi--; inp.value = hist[hi]; e.preventDefault(); } }
      else if (e.key === "ArrowDown" && !inp.value.includes("\n")) { if (hi < hist.length) { hi++; inp.value = hist[hi] || ""; e.preventDefault(); } }
    });
    $("debug-clear") && ($("debug-clear").onclick = () => { $("debug-out").textContent = ""; });
  }
  // 编辑器行号：断点和当前暂停的行
  function gutterMarks(t) {
    const m = new Map(); if (!t || t.kind !== "file" || !DBG.data) return m;
    for (const bp of DBG.data.breakpoints || []) if (bp.root === t.root && bp.path === t.path) m.set(bp.line, bp.enabled ? (bp.condition ? "bp cond" : "bp") : "bp off");
    if (DBG.stack && debugStopped()) for (const th of DBG.stack.threads || []) for (const f of th.frames || []) if (f.id === DBG.frame && f.root === t.root && f.path === t.path) m.set(f.line, ((m.get(f.line) || "") + " cur").trim());
    return m;
  }
  function refreshGutters() { for (const t of S.tabs) if (t.kind === "file" && t.gutter) syncGutter(t, true, true); }
  function gutterClick(t, e) {
    if (!t.input || !S.roots.length) return;
    const cs = getComputedStyle(t.input); const lh = parseFloat(cs.lineHeight) || 19; const pt = parseFloat(cs.paddingTop) || 0;
    const r = t.gutter.getBoundingClientRect();
    const line = Math.floor((e.clientY - r.top + t.input.scrollTop - pt) / lh) + 1;
    if (line < 1 || line > t.lines) return;
    // 先在本地画出来，减少等待感
    if (DBG.data) { const bps = DBG.data.breakpoints; const i = bps.findIndex((b) => b.root === t.root && b.path === t.path && b.line === line); if (i >= 0) bps.splice(i, 1); else bps.push({ id: "tmp", root: t.root, path: t.path, line, enabled: true }); syncGutter(t, true, true); }
    toggleBreakpoint(t.root, t.path, line);
  }

  // ---------- webui-full r1：电脑上所有扩展命令 + 扩展弹出的选择框 / 输入框 / 提示同步到网页端 ----------
  const DCMD = { list: [], loaded: false };
  async function loadDeskCommands() {
    DCMD.loaded = true;
    try { const r = await api("ide/commands"); DCMD.list = r.commands || []; if (!$("quickinput").classList.contains("hidden") && $("qi-input").value.startsWith(">")) renderQuick(); }
    catch { DCMD.loaded = false; }
  }
  async function runDeskCmd(c) {
    try { await api("ide/command", { method: "POST", body: { id: c.id } }); status("已执行「" + c.title + "」"); setTimeout(() => { loadWorkbench(); promptKick(); }, 600); }
    catch (e) { fail(e); }
  }
  const PR = { ver: -1, notes: 0, list: [], shown: null, running: false, typeT: null, kickT: null };
  function promptKick() { clearTimeout(PR.kickT); PR.kickT = setTimeout(() => { PR.ver = -2; }, 0); }
  async function promptLoop() {
    if (PR.running || !permHas("ide.commands")) return; PR.running = true;
    let first = true;
    while (S.me && !document.hidden && permHas("ide.commands")) {
      try {
        const r = await api("ide/prompts?since=" + PR.ver + "&notes=" + PR.notes + "&wait=" + (first ? 0 : 20000));
        if (!S.me || r.unsupported) break;
        if (!first) for (const n of r.notes || []) toast(n.text, n.sev === "error");
        PR.notes = Math.max(PR.notes, r.noteSeq || 0); first = false;
        PR.ver = r.ver; PR.list = r.prompts || []; syncPrompt();
      } catch (e) { if (e.status === 401 || e.status === 403) break; await new Promise((res) => setTimeout(res, e && e.status === 404 ? 60000 : 3000)); }
    }
    PR.running = false;
  }
  function syncPrompt() {
    const cur = PR.shown && PR.list.find((x) => x.id === PR.shown.id);
    if (PR.shown && !cur) { if (QI.prompt && QI.prompt.id === PR.shown.id) { QI.prompt = null; QI.textMode = null; hideQuickBox(); } PR.shown = null; }
    const p = PR.list[PR.list.length - 1];
    if (!p) return;
    if (PR.shown && PR.shown.id === p.id) { if (JSON.stringify(PR.shown) !== JSON.stringify(p)) { PR.shown = p; showPrompt(p, true); } return; }
    PR.shown = p; showPrompt(p, false);
  }
  async function promptAnswer(p, a) {
    try { const r = await api("ide/prompts/answer", { method: "POST", body: Object.assign({ id: p.id }, a) }); return r || {}; }
    catch (e) { fail(e); return {}; }
  }
  function promptType(p, v) { clearTimeout(PR.typeT); PR.typeT = setTimeout(() => promptAnswer(p, { value: v, typing: true }), 220); }
  function showPrompt(p, update) {
    const keepVal = update && QI.prompt && QI.prompt.id === p.id ? $("qi-input").value : null;
    if (p.kind === "pick") {
      const sel = new Set(update && QI.prompt && QI.prompt.id === p.id && QI.prompt.sel ? QI.prompt.sel : (p.items || []).filter((x) => x.picked).map((x) => x.i));
      let group = null; const items = [];
      for (const it of p.items || []) {
        if (it.sep) { group = it.label || " "; continue; }
        items.push({ label: (p.many ? (sel.has(it.i) ? "☑ " : "☐ ") : "") + it.label, desc: [it.description, it.detail].filter(Boolean).join(" · "), group, keep: p.many,
          run: p.many ? () => { sel.has(it.i) ? sel.delete(it.i) : sel.add(it.i); showPrompt(Object.assign({}, p), true); } : () => promptAnswer(p, { picks: [it.i], value: $("qi-input").value }) });
        group = null;
      }
      if (p.many) items.unshift({ label: "确定（已选 " + sel.size + " 项）", keep: false, run: () => promptAnswer(p, { picks: [...sel] }) });
      const st = Object.assign({}, p, { sel: [...sel] });
      openQuick(keepVal !== null ? keepVal : (p.widget ? p.value || "" : ""), { items, prompt: st, title: p.title || "", placeholder: p.placeholder || "输入以筛选", message: p.busy ? "正在加载…" : "" });
      if (keepVal !== null) { const i = $("qi-input"); i.setSelectionRange(i.value.length, i.value.length); }
    } else if (p.kind === "input") {
      const st = Object.assign({}, p);
      const tm = { hint: "按 Enter 确认" + (p.prompt ? "（" + p.prompt + "）" : "") + "，Esc 取消", accept: async (v) => {
        const r = await promptAnswer(p, { value: v });
        if (r.error) { openQuick(v, { textMode: tm, prompt: st, title: p.title, placeholder: p.placeholder, password: p.password, message: r.error, messageErr: true }); }
        else { QI.prompt = null; QI.textMode = null; hideQuickBox(); }
      } };
      if (update && QI.prompt && QI.prompt.id === p.id && !p.error) return;
      openQuick(keepVal !== null ? keepVal : p.value || "", { textMode: tm, prompt: st, title: p.title, placeholder: p.placeholder || p.prompt || "", password: p.password, message: p.error || p.prompt || "", messageErr: !!p.error });
    } else if (p.kind === "message") {
      const items = (p.buttons || []).map((b) => ({ label: b.label, run: () => promptAnswer(p, { button: b.i }) }));
      if (!p.modal) items.push({ label: "关闭", run: () => promptAnswer(p, { cancel: true }) });
      openQuick("", { items, prompt: Object.assign({}, p), title: (p.sev === "error" ? "错误：" : p.sev === "warning" ? "注意：" : "") + p.message, message: p.detail || "", placeholder: "选择一个操作" });
    }
  }

  // ---------- quick open (Ctrl+P) / command palette (Ctrl+Shift+P) ----------
  const K = (s) => (isMac ? s.replace(/Ctrl/g, "⌘") : s);
  const COMMANDS = [
    { label: "文件: 新建文件…", run: () => startCreate("file") },
    { label: "文件: 新建文件夹…", run: () => startCreate("folder") },
    { label: "文件: 保存", key: K("Ctrl+S"), run: () => saveTab() },
    { label: "文件: 全部保存", run: () => S.tabs.filter((t) => t.dirty).forEach((t) => saveTab(t)) },
    { label: "文件: 从磁盘重新加载", run: () => reloadTab() },
    { label: "文件: 与磁盘上的版本比较", run: () => { const t = activeTab(); if (t && t.input) compareWithDisk(t); } },
    { label: "文件: 复制当前文件的相对路径", run: () => { const t = activeTab(); if (t) copyText(t.path); } },
    { label: "文件: 在资源管理器中显示当前文件", run: () => { const t = activeTab(); if (t) { activityClick("explorer"); revealInExplorer(t.path); } } },
    { label: "视图: 关闭编辑器", key: "Alt+W", run: () => S.active && closeTab(S.active) },
    { label: "视图: 关闭所有编辑器", run: () => [...S.tabs].forEach((t) => closeTab(t.id)) },
    { label: "视图: 切换自动换行", key: "Alt+Z", run: toggleWrap },
    { label: "视图: 显示资源管理器", key: K("Ctrl+Shift+E"), run: () => activityClick("explorer") },
    { label: "视图: 显示搜索", key: K("Ctrl+Shift+F"), run: () => { $("workbench").classList.remove("no-sidebar"); showView("search"); } },
    { label: "视图: 显示源代码管理", key: K("Ctrl+Shift+G"), run: () => { $("workbench").classList.remove("no-sidebar"); showView("git"); } },
    { label: "视图: 切换主侧边栏", key: K("Ctrl+B"), run: () => toggleSidebar() },
    { label: "视图: 切换面板", key: K("Ctrl+`"), run: () => togglePanel() },
    { label: "视图: 切换聊天", key: K("Ctrl+Alt+B"), run: () => toggleChat() },
    { label: "视图: 最大化面板", run: () => { togglePanel(true); $("center").classList.toggle("max-panel"); } },
    { label: "转到行…", key: K("Ctrl+G"), run: gotoLine },
    { label: "转到文件…", key: K("Ctrl+P"), run: () => openQuick("") },
    { label: "终端: 新建终端", key: K("Ctrl+Shift+`"), run: newTerminal },
    { label: "终端: 终止当前终端", run: () => killTerminal() },
    { label: "终端: 聚焦终端", run: () => { togglePanel(true); showPanel("terminal"); ensureTerminal(); } },
    { label: "输出: 显示输出", run: () => { togglePanel(true); showPanel("output"); } },
    { label: "Git: 刷新", run: refreshGit },
    { label: "Git: 提交已暂存的更改", run: () => { $("workbench").classList.remove("no-sidebar"); showView("git"); gitCommit(); } },
    { label: "Git: 暂存所有更改", run: () => { const f = (S.git && S.git.files) || []; if (f.length) gitOp("stage", f.map((x) => x.path)); } },
    { label: "Git: 取消暂存所有更改", run: () => { const f = ((S.git && S.git.files) || []).filter((x) => x.x !== " " && x.x !== "?"); if (f.length) gitOp("unstage", f.map((x) => x.path)); } },
    { label: "Git: 打开当前文件的更改", run: () => { const t = activeTab(); if (t && S.gitMap.has(t.path)) openDiff(t.path, false); } },
    { label: "首选项: 打开设置", key: K("Ctrl+,"), run: () => openIdeTab("settings") },
    { label: "首选项: 打开键盘快捷方式", key: K("Ctrl+K Ctrl+S"), run: () => openIdeTab("keybindings") },
    { label: "主题", run: () => openManagePanel("allde.manageThemes", "allde.themes", "主题", "symbol-color") },
    { label: "工具", run: () => openManagePanel("allde.manageTools", "allde.tools", "工具", "tools") },
    { label: "指令", run: () => openManagePanel("allde.manageCommands", "allde.commands", "指令", "symbol-keyword") },
    { label: "Skill", run: () => openManagePanel("allde.manageSkills", "allde.skills", "Skill", "book") },
    { label: "插件", run: () => openManagePanel("allde.managePlugins", "allde.plugins", "插件", "extensions") },
    { label: "子代理", run: () => openManagePanel("allde.manageSubagents", "allde.subagents", "子代理", "type-hierarchy-sub") },
    { label: "模型提供商", run: () => openManagePanel("allde.manageProviders", "allde.providers", "模型提供商", "server") },
    { label: "软件", run: () => openManagePanel("allde.manageSoftware", "allde.software", "软件", "package") },
    { label: "任务: 运行任务", run: () => pickTask("") },
    { label: "任务: 运行生成任务", key: K("Ctrl+Shift+B"), run: () => pickTask("build") },
    { label: "任务: 运行测试任务", run: () => pickTask("test") },
    { label: "调试: 开始调试", key: "F5", run: () => debugStart() },
    { label: "调试: 以非调试模式运行", key: K("Ctrl+F5"), run: () => debugStart(true) },
    { label: "调试: 停止", key: "Shift+F5", run: () => debugControl("stop") },
    { label: "调试: 重启", key: K("Ctrl+Shift+F5"), run: () => debugControl("restart") },
    { label: "调试: 切换断点", key: "F9", run: () => toggleBpAtCursor() },
    { label: "调试: 删除所有断点", run: () => debugCall("debug/breakpoint", { action: "clear" }, "已删除所有断点") },
    { label: "调试: 打开 launch.json", run: () => openLaunchJson() },
    { label: "视图: 显示运行和调试", key: K("Ctrl+Shift+D"), run: () => activityClick("run") },
    { label: "视图: 显示调试控制台", key: K("Ctrl+Shift+Y"), run: () => { showPanel("debug"); togglePanel(true); } },
    { label: "聊天: 新对话", run: newChat },
    { label: "聊天: 对话列表", run: () => { toggleChat(true); toggleChatList(true); } },
    { label: "聊天: 停止生成", run: () => $("stop-btn").click() },
    { label: "聊天: 选择模型…", run: () => openQuick("@") },
    { label: "主题: 重新读取电脑上的颜色和图标主题", run: () => loadTheme().then(() => { renderTree(); renderTabs(); renderGit(); }) },
    { label: "网页端: 退出登录", run: () => logout() }
  ];
  const QI = { items: [], index: 0, seq: 0, timer: null };
  function openQuick(prefix, opts) {
    hideMenu(); QI.insert = !!(opts && opts.insert); QI.custom = (opts && opts.items) || null; QI.prompt = (opts && opts.prompt) || null; QI.textMode = (opts && opts.textMode) || null;
    setQuickChrome(opts && opts.title, opts && opts.message, opts && opts.messageErr); const pwd = !!(opts && opts.password); $("qi-input").type = pwd ? "password" : "text";
    const box = $("quickinput"), input = $("qi-input");
    clearTimeout(QI.closeT); box.classList.remove("hidden", "quick-input-widget-closing"); input.value = prefix || ""; QI.index = 0; input.focus();
    input.placeholder = (opts && opts.placeholder) || "按名称搜索文件（输入 > 运行命令，: 转到行，@ 选择模型）";
    renderQuick(); setTimeout(() => { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }, 0);
  }
  // modern-ui + 动效时和应用一样播 quick-input-widget-close（150ms）再隐藏；否则立即隐藏（经典界面没有动画）
  function hideQuickBox() {
    const box = $("quickinput"); if (box.classList.contains("hidden") || box.classList.contains("quick-input-widget-closing")) return;
    if (modernMotion()) { box.classList.add("quick-input-widget-closing"); clearTimeout(QI.closeT); QI.closeT = setTimeout(() => { box.classList.add("hidden"); box.classList.remove("quick-input-widget-closing"); }, 150); }
    else box.classList.add("hidden");
  }
  function setQuickChrome(title, message, err) {
    const box = $("quickinput"), tb = box.querySelector(".quick-input-titlebar");
    if (tb) { tb.textContent = ""; tb.classList.toggle("hidden", !title); if (title) tb.appendChild(el("div", "quick-input-title", title)); }
    let m = box.querySelector(".oc-wr-qi-msg"); if (!m) { m = el("div", "quick-input-message oc-wr-qi-msg"); box.querySelector(".quick-input-header").after(m); }
    m.textContent = message || ""; m.classList.toggle("hidden", !message); m.classList.toggle("err", !!err);
  }
  function closeQuick() { if (QI.prompt) { const p = QI.prompt; QI.prompt = null; QI.textMode = null; promptAnswer(p, { cancel: true }); } hideQuickBox(); const t = activeTab(); if (t && t.input && !isPhone()) t.input.focus({ preventScroll: true }); }
  function quickOpen() { openQuick(""); }
  function commandPalette() { openQuick(">"); }
  function renderQuick() {
    const v = $("qi-input").value;
    clearTimeout(QI.timer);
    if (QI.textMode) { const tm = QI.textMode; QI.items = [{ label: tm.hint || "按 Enter 确认，Esc 取消", keep: true, run: () => tm.accept($("qi-input").value) }]; drawQuick(""); if (QI.textMode.onType) QI.textMode.onType(v); return; }
    if (QI.custom) { const q = v.trim(); if (QI.prompt && QI.prompt.dynamic) promptType(QI.prompt, v); QI.items = QI.custom.filter((x) => !q || fuzzy(q, x.label + " " + (x.desc || ""))); drawQuick("没有匹配项"); return; }
    { const need = v.startsWith(">") ? "ide.commands" : v.startsWith("@") ? "chat.mode" : "files.read"; // hark-webacl-ui4
      if (!permHas(need)) { QI.items = []; drawQuick("这个访问账号没有这项权限"); return; } }
    if (v.startsWith(">")) {
      const q = v.slice(1).trim();
      if (permHas("ide.commands") && !DCMD.loaded) loadDeskCommands();
      const local = new Set(COMMANDS.map((c) => c.label));
      const desk = permHas("ide.commands") ? DCMD.list.filter((c) => {
        if (c.id === "allde.manageProviders" && !canManageProviders()) return false;
        if ((c.id === "allde.chat.pickModel" || c.id === "allde.chat.listModels") && !canPickModel()) return false;
        return !local.has(c.title);
      }) : [];
      const all = permFilter(COMMANDS.concat(desk.map((c) => ({ label: c.title, desc: c.own ? "" : c.ext, run: () => runDeskCmd(c) }))));
      QI.items = all.map((c) => [fuzzy(q, c.label), c]).filter((x) => x[0] > 0).sort((a, b) => (q ? b[0] - a[0] : 0)).map((x) => ({ label: x[1].label, key: x[1].key, desc: x[1].desc, run: x[1].run }));
      drawQuick(q ? "没有匹配的命令" : "");
    } else if (v.startsWith(":")) {
      const t = activeTab(), n = parseInt(v.slice(1), 10);
      QI.items = t && t.input ? [{ label: Number.isFinite(n) ? "转到第 " + n + " 行" : "输入行号（当前文件共 " + t.lines + " 行）", run: () => { if (Number.isFinite(n)) revealLine(t, Math.max(1, Math.min(n, t.lines)), 0, 0); } }] : [];
      drawQuick("先打开一个文件");
    } else if (v.startsWith("@")) {
      // model-picker-unify-20261218：「@」不再自己列模型，直接打开 Chat 的模型列表
      QI.items = canPickModel() ? [{ label: "选择模型…", desc: "打开模型列表（与 Chat 相同）", run: () => setTimeout(() => showModelMenu(), 0) }] : [];
      drawQuick(canPickModel() ? "" : "当前账号没有切换模型的权限");
    } else {
      const q = v.trim(), seq = ++QI.seq;
      const ins = QI.insert, pickF = (root, f) => (ins ? insertMention(f) : openFile(root, f));
      const recent = S.tabs.filter((t) => t.kind === "file" && (!q || fuzzy(q, t.path))).map((t) => ({ label: t.title, desc: dirName(t.path), icon: t.title, run: () => pickF(t.root, t.path), group: "最近打开" }));
      QI.items = recent; drawQuick("");
      if (!S.roots.length) return;
      QI.timer = setTimeout(async () => {
        try {
          const r = await api("files/find?root=" + S.root + "&q=" + encodeURIComponent(q));
          if (seq !== QI.seq) return;
          const seen = new Set(recent.map((x) => joinPath(x.desc, x.label)));
          QI.items = recent.concat(r.files.filter((f) => !seen.has(f)).map((f) => ({ label: baseName(f), desc: dirName(f), icon: baseName(f), run: () => pickF(S.root, f) })));
          drawQuick("没有匹配的文件");
        } catch (e) { if (seq === QI.seq) { QI.items = recent; drawQuick(e.message); } }
      }, q ? 90 : 0);
    }
  }
  function drawQuick(emptyText) {
    const list = $("qi-list"); list.textContent = "";
    QI.index = Math.min(QI.index, Math.max(0, QI.items.length - 1));
    $("qi-list-host").classList.toggle("hidden", !QI.items.length && !emptyText);
    if (!QI.items.length) { if (emptyText) { const m = el("div", "quick-input-message oc-wr-qi-empty", emptyText); list.appendChild(m); } return; }
    const rows = el("div", "monaco-list-rows");
    let lastGroup = null;
    QI.items.slice(0, 200).forEach((it, i) => {
      const d = el("div", "monaco-list-row" + (i === QI.index ? " focused selected" : "")); d.setAttribute("role", "option"); d.setAttribute("aria-selected", i === QI.index ? "true" : "false");
      const entry = el("div", "quick-input-list-entry" + (it.group && it.group !== lastGroup && i ? " quick-input-list-separator-border" : ""));
      const rowsEl = el("div", "quick-input-list-label"); const r1 = el("div", "quick-input-list-rows"); const r = el("div", "quick-input-list-row");
      const lab = el("div", "monaco-icon-label" + (it.icon ? " file-icon" : ""));
      if (it.icon) lab.appendChild(fileIcon(it.icon, false));
      const lc = el("div", "monaco-icon-label-container"), nc = el("span", "monaco-icon-name-container"); nc.appendChild(el("a", "label-name", it.label)); lc.appendChild(nc);
      if (it.desc) { const dc = el("span", "monaco-icon-description-container"); dc.appendChild(el("span", "label-description", it.desc)); lc.appendChild(dc); }
      lab.appendChild(lc); r.appendChild(lab);
      if (it.key) { const k = el("div", "quick-input-list-entry-keybinding"); const kb = el("div", "monaco-keybinding"); it.key.split("+").forEach((part, j) => { if (j) kb.appendChild(el("span", "monaco-keybinding-key-separator", "+")); kb.appendChild(el("span", "monaco-keybinding-key", part)); }); k.appendChild(kb); r.appendChild(k); }
      r1.appendChild(r); rowsEl.appendChild(r1); entry.appendChild(rowsEl);
      if (it.group && it.group !== lastGroup) { const sep = el("div", "quick-input-list-separator", it.group); entry.appendChild(sep); }
      lastGroup = it.group || null;
      d.appendChild(entry);
      d.onmousedown = (e) => { e.preventDefault(); QI.index = i; acceptQuick(); };
      d.onmousemove = () => { if (QI.index !== i) { QI.index = i; for (const [j, c] of [...rows.children].entries()) c.classList.toggle("focused", j === i), c.classList.toggle("selected", j === i); } };
      rows.appendChild(d);
    });
    list.appendChild(rows);
  }
  function acceptQuick() { const it = QI.items[QI.index]; if (it && it.keep) { it.run(); return; } if (QI.prompt) { QI.prompt = null; QI.textMode = null; hideQuickBox(); if (it) it.run(); return; } closeQuick(); if (it) it.run(); }
  function initQuick() {
    const input = $("qi-input");
    input.addEventListener("input", () => { QI.index = 0; renderQuick(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); QI.index = Math.max(0, Math.min(QI.items.length - 1, QI.index + (e.key === "ArrowDown" ? 1 : -1))); const list = $("qi-list").querySelector(".monaco-list-rows"); if (!list) return; [...list.children].forEach((c, i) => { c.classList.toggle("focused", i === QI.index); c.classList.toggle("selected", i === QI.index); }); const a = list.children[QI.index]; if (a) a.scrollIntoView({ block: "nearest" }); }
      else if (e.key === "Enter") { e.preventDefault(); acceptQuick(); }
      else if (e.key === "Escape") { e.preventDefault(); closeQuick(); }
    });
    input.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== input && !QI.prompt) hideQuickBox(); }, 120));

  }

  // ---------- keyboard ----------
  function isGlobalShortcut(e) {
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && !e.altKey && (k === "p" || k === "`" || (e.shiftKey && (k === "e" || k === "f" || k === "g")))) return true;
    if (e.key === "F1") return true;
    if (mod && e.altKey && (k === "b" || k === "i")) return true;
    return false;
  }
  function onKey(e) {
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if ($("main").classList.contains("hidden")) return;
    if (e.key === "Escape") { const hadMenu = !$("ctxmenu").classList.contains("hidden") && !$("ctxmenu").classList.contains("context-view-menu-motion-closing"); hideMenu(); if (hadMenu) return; if (!$("quickinput").classList.contains("hidden")) closeQuick(); if (!$("chat-list").classList.contains("hidden")) toggleChatList(false); return; }
    const inTerm = e.target && e.target.classList && e.target.classList.contains("term-ime");
    if ((mod && e.shiftKey && k === "p") || e.key === "F1") { e.preventDefault(); commandPalette(); return; }
    if (mod && !e.shiftKey && !e.altKey && k === "p") { e.preventDefault(); quickOpen(); return; }
    if (mod && e.shiftKey && (e.code === "Backquote" || k === "`" || k === "~")) { e.preventDefault(); newTerminal(); return; }
    if (mod && !e.shiftKey && (e.code === "Backquote" || k === "`")) { e.preventDefault(); togglePanel(); return; }
    if (mod && !e.shiftKey && !e.altKey && k === "j" && !inTerm) { e.preventDefault(); togglePanel(); return; }
    if (mod && e.altKey && (k === "b" || e.code === "KeyB")) { e.preventDefault(); toggleChat(); return; }
    // Ctrl+Alt+I：应用里的「打开聊天」(workbench.action.chat.open)，打开并聚焦输入框
    if (mod && e.altKey && !e.shiftKey && (k === "i" || e.code === "KeyI")) { e.preventDefault(); if (isPhone()) setMobile("chat"); else { toggleChat(true); showAux("chat"); } setTimeout(() => $("composer-input").focus(), 30); return; }
    if (mod && e.shiftKey && k === "e") { e.preventDefault(); activityClick("explorer"); return; }
    if (mod && e.shiftKey && k === "f") { e.preventDefault(); $("workbench").classList.remove("no-sidebar"); showView("search"); const t = activeTab(); if (t && t.input && t.input.selectionEnd > t.input.selectionStart) { $("search-q").value = t.input.value.slice(t.input.selectionStart, t.input.selectionEnd).split("\n")[0]; searchSoon(0); } return; }
    if (mod && e.shiftKey && k === "g") { e.preventDefault(); $("workbench").classList.remove("no-sidebar"); showView("git"); return; }
    // webui-ide：调试 / 任务 / 设置快捷键（终端里也可用的 F 键）
    if (e.key === "F5" && !mod && !e.altKey) { e.preventDefault(); if (e.shiftKey) debugControl("stop"); else if (debugStopped()) debugControl("continue"); else debugStart(); return; }
    if (e.key === "F5" && mod && !e.altKey) { e.preventDefault(); if (e.shiftKey) debugControl("restart"); else debugStart(true); return; }
    if (e.key === "F6" && !mod && debugActive()) { e.preventDefault(); debugControl("pause"); return; }
    if (e.key === "F10" && !mod && debugStopped()) { e.preventDefault(); debugControl("stepOver"); return; }
    if (e.key === "F11" && !mod && debugStopped()) { e.preventDefault(); debugControl(e.shiftKey ? "stepOut" : "stepInto"); return; }
    if (e.key === "F9" && !mod && !inTerm) { e.preventDefault(); toggleBpAtCursor(); return; }
    if (mod && e.shiftKey && k === "d" && !e.altKey) { e.preventDefault(); activityClick("run"); return; }
    if (mod && e.shiftKey && k === "y" && !e.altKey) { e.preventDefault(); showPanel("debug"); togglePanel(true); return; }
    if (mod && e.shiftKey && k === "b" && !e.altKey) { e.preventDefault(); pickTask("build"); return; }
    if (mod && !e.shiftKey && !e.altKey && (k === "," || e.code === "Comma")) { e.preventDefault(); openIdeTab("settings"); return; }
    if (mod && !e.shiftKey && !e.altKey && k === "k" && !inTerm) { e.preventDefault(); S.chordK = Date.now(); return; }
    if (mod && !e.shiftKey && !e.altKey && k === "s" && S.chordK && Date.now() - S.chordK < 1500) { e.preventDefault(); S.chordK = 0; openIdeTab("keybindings"); return; }
    if (inTerm) return; // 其它组合键交给终端里的程序
    if (mod && !e.shiftKey && k === "s") { e.preventDefault(); saveTab(); return; }
    // Ctrl+W / Ctrl+F4 关闭编辑器（浏览器标签页里 Ctrl+W 会被浏览器先拿走；安装成应用 / 全屏时可用，Alt+W 一直可用）
    if (mod && !e.shiftKey && !e.altKey && (k === "w" || e.key === "F4")) { if (S.active) { e.preventDefault(); closeTab(S.active); } return; }
    if (mod && !e.shiftKey && !e.altKey && k === "b") { e.preventDefault(); toggleSidebar(); return; }
    if (mod && !e.shiftKey && k === "g") { e.preventDefault(); gotoLine(); return; }
    if (e.altKey && !mod && (k === "z" || e.code === "KeyZ")) { e.preventDefault(); toggleWrap(); return; }
    if (e.altKey && !mod && (k === "w" || e.code === "KeyW")) { e.preventDefault(); if (S.active) closeTab(S.active); return; }
  }

  // ---------- 标题栏：菜单栏 + 命令中心里的页面开关（和电脑上一样放在正中间） ----------
  // 页面开关对应电脑上的 MCP / 市场 / 记忆库 / 规则中心 / 多智能体协作 / 工作 / 自动化 页面；这些页面只在电脑上有，网页端点了给提示。
  const PAGE_TOGGLES = [
    { name: "market", title: "市场", icon: "cloud-download" }, { name: "memory", title: "记忆库", icon: "database" },
    { name: "rules", title: "规则中心", icon: "law" }, { name: "collaboration", title: "多智能体协作", icon: "organization", alt: ["团队协作"] },
    { name: "work", title: "工作", icon: "allde-work" }, { name: "automations", title: "自动化", icon: "allde-automations" },
    { name: "desktop", title: "电脑画面", icon: "vm", local: true },
    { name: "tasks", title: "任务面板", icon: "checklist" }
  ];
  const PAGE_PENDING = new Set();
  // webui-live-fix r3：菜单栏按电脑上的菜单结构；网页端能做的直接做，调试 / 任务这类只能在电脑上跑的转给电脑执行
  const sep = "-";
  const MENUS = () => permFilter(MENUS0());
  const MENUS0 = () => {
    const t = activeTab(), file = t && t.kind === "file";
    return [
      { label: "文件(F)", items: [
        { label: "新建文本文件", key: K("Ctrl+N"), run: () => startCreate("file") }, { label: "新建文件...", run: () => startCreate("file") }, { label: "新建文件夹...", run: () => startCreate("folder") }, sep,
        { label: "打开文件...", key: K("Ctrl+P"), run: quickOpen }, { label: "在电脑上打开文件夹...", run: () => deskCommand("workbench.action.files.openFolder", "已在电脑上弹出「打开文件夹」") }, { label: "在电脑上新建窗口", key: K("Ctrl+Shift+N"), run: () => deskCommand("workbench.action.newWindow", "已在电脑上新建窗口") }, sep,
        { label: "保存", key: K("Ctrl+S"), disabled: !file, run: () => saveTab() }, { label: "全部保存", disabled: !S.tabs.some((x) => x.dirty), run: () => S.tabs.filter((x) => x.dirty).forEach((x) => saveTab(x)) }, sep,
        { label: "还原文件", disabled: !file, run: () => t && reloadTab(t, true) }, { label: "关闭编辑器", key: "Alt+W", disabled: !t, run: () => S.active && closeTab(S.active) }, { label: "关闭所有编辑器", disabled: !S.tabs.length, run: async () => { for (const x of [...S.tabs]) await closeTab(x.id); } }, sep,
        { label: "首选项: 设置", key: K("Ctrl+,"), run: () => openIdeTab("settings") }, { label: "首选项: 键盘快捷方式", key: K("Ctrl+K Ctrl+S"), run: () => openIdeTab("keybindings") }, sep,
        { label: S.local ? "退出网页端登录（本机访问免密码）" : "退出网页端登录", run: async () => { if (await wrConfirm("退出网页端登录？")) logout(); } }] },
      { label: "编辑(E)", items: [
        { label: "撤消", key: K("Ctrl+Z"), run: () => editOp("undo") }, { label: "恢复", key: K("Ctrl+Y"), run: () => editOp("redo") }, sep,
        { label: "剪切", key: K("Ctrl+X"), run: () => editOp("cut") }, { label: "复制", key: K("Ctrl+C"), run: () => editOp("copy") }, { label: "粘贴", key: K("Ctrl+V"), run: () => editOp("paste") }, sep,
        { label: "查找", key: K("Ctrl+F"), run: () => { activityClick("search"); const q = $("search-q"); const sel = selectedText(); if (sel && !sel.includes("\n")) { q.value = sel; searchSoon(0); } q.focus(); } },
        { label: "在文件中查找", key: K("Ctrl+Shift+F"), run: () => { $("workbench").classList.remove("no-sidebar"); showView("search"); syncLayoutToggles(); $("search-q").focus(); } }, sep,
        { label: "切换自动换行", key: "Alt+Z", run: toggleWrap }] },
      { label: "选择(S)", items: [
        { label: "全选", key: K("Ctrl+A"), run: () => editOp("selectAll") },
        { label: "复制行", disabled: !file, run: () => lineOp("copyLine") }, { label: "删除行", key: K("Ctrl+Shift+K"), disabled: !file, run: () => lineOp("deleteLine") },
        { label: "向上移动行", key: "Alt+↑", disabled: !file, run: () => lineOp("up") }, { label: "向下移动行", key: "Alt+↓", disabled: !file, run: () => lineOp("down") }] },
      { label: "查看(V)", items: [
        { label: "命令面板...", key: K("Ctrl+Shift+P"), run: commandPalette }, sep,
        { label: "资源管理器", key: K("Ctrl+Shift+E"), run: () => activityClick("explorer") }, { label: "搜索", key: K("Ctrl+Shift+F"), run: () => activityClick("search") }, { label: "源代码管理", key: K("Ctrl+Shift+G"), run: () => activityClick("git") }, { label: "运行和调试", key: K("Ctrl+Shift+D"), run: () => activityClick("run") }, sep,
        { label: "聊天", key: K("Ctrl+Alt+I"), run: () => { toggleChat(true); showAux("chat"); } }, sep,
        { label: "问题", key: K("Ctrl+Shift+M"), run: () => { togglePanel(true); showPanel("problems"); } }, { label: "输出", key: K("Ctrl+Shift+U"), run: () => { togglePanel(true); showPanel("output"); } }, { label: "调试控制台", key: K("Ctrl+Shift+Y"), run: () => { showPanel("debug"); togglePanel(true); } }, { label: "终端", key: K("Ctrl+`"), run: () => { togglePanel(true); showPanel("terminal"); ensureTerminal(); } }, sep,
        { close: true, label: "主侧边栏", key: K("Ctrl+B"), checked: !$("workbench").classList.contains("no-sidebar"), run: () => toggleSidebar() }, { close: true, label: "辅助侧边栏", key: K("Ctrl+Alt+B"), checked: !$("workbench").classList.contains("no-chat"), run: () => toggleChat() }, { close: true, label: "面板", key: K("Ctrl+J"), checked: !$("center").classList.contains("no-panel"), run: () => togglePanel() },
        { label: "重置布局（尺寸、标签顺序和停靠位置）", run: resetLayout }, { label: "按电脑上的布局排列窗口", run: () => dockFollowDesk() }, sep,
        { close: true, label: "自动换行", key: "Alt+Z", checked: S.wrap, run: toggleWrap }] },
      { label: "转到(G)", items: [
        { label: "转到文件...", key: K("Ctrl+P"), run: quickOpen }, { label: "转到行/列...", key: K("Ctrl+G"), disabled: !file, run: gotoLine }, sep,
        { label: "下一个编辑器", key: K("Ctrl+PageDown"), disabled: S.tabs.length < 2, run: () => cycleTab(1) }, { label: "上一个编辑器", key: K("Ctrl+PageUp"), disabled: S.tabs.length < 2, run: () => cycleTab(-1) }, sep,
        { label: "转到问题", key: "F8", run: () => { togglePanel(true); showPanel("problems"); } }] },
      { label: "运行(R)", items: [
        { label: "启动调试", key: "F5", run: () => (debugStopped() ? debugControl("continue") : debugStart()) }, { label: "以非调试模式运行", key: K("Ctrl+F5"), run: () => debugStart(true) },
        { label: "停止调试", key: "Shift+F5", disabled: !debugActive(), run: () => debugControl("stop") }, { label: "重启调试", key: K("Ctrl+Shift+F5"), disabled: !debugActive(), run: () => debugControl("restart") }, sep,
        { label: "单步跳过", key: "F10", disabled: !debugStopped(), run: () => debugControl("stepOver") }, { label: "单步调试", key: "F11", disabled: !debugStopped(), run: () => debugControl("stepInto") }, { label: "单步跳出", key: "Shift+F11", disabled: !debugStopped(), run: () => debugControl("stepOut") }, sep,
        { label: "切换断点", key: "F9", disabled: !(activeTab() && activeTab().kind === "file"), run: toggleBpAtCursor }, { label: "删除所有断点", run: () => debugCall("debug/breakpoint", { action: "clear" }, "已删除所有断点") }, { label: "打开配置", run: openLaunchJson }, sep,
        { label: "在网页端终端里运行命令", run: () => { togglePanel(true); showPanel("terminal"); ensureTerminal(); } }] },
      { label: "终端(T)", items: [
        { label: "新建终端", key: K("Ctrl+Shift+`"), run: newTerminal }, { label: "终止终端", disabled: !TERM.active, run: () => killTerminal() }, { label: "清除终端", disabled: !TERM.active, run: clearTerminal }, sep,
        { label: "运行任务...", run: () => pickTask("") }, { label: "运行生成任务...", key: K("Ctrl+Shift+B"), run: () => pickTask("build") }, { label: "运行测试任务...", run: () => pickTask("test") }] },
      { label: "帮助(H)", items: [
        { label: "显示所有命令", key: K("Ctrl+Shift+P"), run: commandPalette }, { label: "键盘快捷方式", run: () => openIdeTab("keybindings") }, sep,
        { label: "关于 AllDe 网页端", run: () => toast("AllDe 网页端：经 Bridge 访问电脑上的工作区与聊天。" + (S.local ? "当前为本机访问（免密码）。" : "")) }] }
    ];
  };
  // ---------- webui-live-fix r3：转给电脑执行 / 标题栏页面按钮 / 电脑上的页面标签同步 ----------
  async function deskCommand(id, okText) {
    try { await api("desk/command", { method: "POST", body: { id } }); if (okText) status(okText); setTimeout(() => loadWorkbench(), 700); return true; }
    catch (e) { fail(e); return false; }
  }
  const pageOf = (label) => PAGE_TOGGLES.find((pg) => pg.name !== "tasks" && !pg.local && (label === pg.title || (pg.alt && pg.alt.includes(label))));
  function syncPageToggles() {
    const eds = (WB.data && WB.data.editors) || [];
    if (!isPhone()) loadDeskDock().then((d) => { if (d !== DESKDOCK.synced) { DESKDOCK.synced = d; syncPageToggles(); } });
    for (const a of document.querySelectorAll("#page-toggles .action-label[data-page]")) {
      const pg = PAGE_TOGGLES.find((x) => x.name === a.dataset.page); if (!pg || pg.name === "tasks" || PAGE_PENDING.has(pg.name)) continue;
      if (pg.name === "desktop") {
        const open = S.tabs.some((x) => x.id === "ide:desktop");
        a.classList.toggle("checked", open); a.title = (open ? "关闭" : "") + pg.title; a.setAttribute("aria-pressed", open ? "true" : "false");
        continue;
      }
      const open = eds.some((e) => pageOf(String(e.label || "")) === pg) || deskPageDocked(pg);
      a.classList.toggle("checked", open); a.title = (open ? "关闭" : "") + pg.title; a.setAttribute("aria-pressed", open ? "true" : "false");
    }
  }
  // webui-parity r2：点了立刻切换按钮状态，后台等电脑上打开 / 关闭；连点只算一次
  async function togglePage(pg) {
    if (PAGE_PENDING.has(pg.name)) return;
    await loadDeskDock(true);
    const docked = deskPageDocked(pg);
    const wasOpen = ((WB.data && WB.data.editors) || []).some((e) => pageOf(String(e.label || "")) === pg) || docked;
    const btn = document.querySelector('#page-toggles .action-label[data-page="' + pg.name + '"]');
    if (btn) { btn.classList.toggle("checked", !wasOpen); btn.setAttribute("aria-pressed", wasOpen ? "false" : "true"); }
    if (wasOpen) { const t = S.tabs.find((x) => x.kind === "desk" && pageOf(String((x.desk && x.desk.label) || "")) === pg); if (t) closeTab(t.id, true); }
    PAGE_PENDING.add(pg.name);
    try {
      let ok = true;
      try { await api("desk/command", { method: "POST", body: { id: "allde.pageToggle." + pg.name } }); } catch (e) { ok = false; fail(e); }
      if (!ok) { syncPageToggles(); return; }
      for (const ms of [120, 250, 400, 700, 1200]) {
        await new Promise((r) => setTimeout(r, ms));
        while (WB.busy) await new Promise((r) => setTimeout(r, 40));
        await loadWorkbench();
        const e = ((WB.data && WB.data.editors) || []).find((x) => pageOf(String(x.label || "")) === pg);
        if (!wasOpen && e) { S.deskClosed.delete(deskTabId(e)); openDeskTab(e, true); return; }
        if (wasOpen && !e) { await loadDeskDock(true); if (!deskPageDocked(pg)) return; }
        if (!wasOpen && !e) { await loadDeskDock(true); if (deskPageDocked(pg)) return; }
      }
    } finally { PAGE_PENDING.delete(pg.name); syncPageToggles(); }
  }
  const deskTabId = (e) => "d:" + (e.viewType || "") + ":" + e.label;
  const isFileEditor = (e) => (e.kind === "text" || e.kind === "diff" || e.kind === "custom" || e.kind === "notebook") && typeof e.path === "string";
  // 电脑上新开 / 关掉的页面（MCP、市场、记忆库 …、webview）跟着出现 / 消失；网页端自己关掉的不再自动打开
  // webui-parity r2：电脑上的 MCP（Bridge）页不在网页端显示
  function isMcpDesk(e) { return /^MCP$|Bridge/i.test(String((e && e.label) || "")); }
  function syncDeskTabs(editors) {
    editors = editors.filter((e) => !isMcpDesk(e));
    const ids = new Set();
    for (const e of editors) {
      if (isFileEditor(e) && e.root < S.roots.length) continue;
      if (e.kind === "webview" && S.tabs.some((t) => t.kind === "ide" && t.desk && t.desk.viewType === e.viewType)) continue;
      const id = deskTabId(e); ids.add(id);
      if (!S.tabs.some((t) => t.id === id) && !S.deskClosed.has(id)) openDeskTab(e, false);
    }
    for (const id of [...S.deskClosed]) if (!ids.has(id)) S.deskClosed.delete(id);
    for (const t of [...S.tabs]) if (t.kind === "desk" && !ids.has(t.id)) closeTab(t.id, true);
  }
  function cycleTab(d) { if (!S.tabs.length) return; const i = S.tabs.findIndex((t) => t.id === S.active); activateTab(S.tabs[(i + d + S.tabs.length) % S.tabs.length].id); }
  function clearTerminal() { const t = TERM.byId(TERM.active); if (t && t.term) { t.term.write("\x1b[H\x1b[2J\x1b[3J"); } }
  function selectedText() { const a = document.activeElement; if (a && (a.tagName === "TEXTAREA" || a.tagName === "INPUT") && a.selectionStart !== a.selectionEnd) return a.value.slice(a.selectionStart, a.selectionEnd); return String(window.getSelection() || ""); }
  // 编辑操作（菜单栏 / 右键菜单）：作用在当前输入框 / 编辑器；剪贴板用 Clipboard API（https 或本机地址可用）
  const editableOf = (x) => x && (x.tagName === "TEXTAREA" || (x.tagName === "INPUT" && /^(text|search|url|email|password|number|)$/i.test(x.type))) ? x : null;
  let lastEditable = null;
  document.addEventListener("focusin", (e) => { const x = editableOf(e.target); if (x) lastEditable = x; });
  async function editOp(op, target) {
    const t = target || editableOf(document.activeElement) || (activeTab() && activeTab().input) || (lastEditable && lastEditable.isConnected ? lastEditable : null);
    if (op === "undo" || op === "redo") { if (t) { t.focus(); document.execCommand(op); } return; }
    if (op === "selectAll") { if (t) { t.focus(); t.select(); } else { const r = document.createRange(); r.selectNodeContents(document.querySelector(".interactive-session") || document.body); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); } return; }
    if (op === "copy" || op === "cut") {
      const text = t && t.selectionStart !== t.selectionEnd ? t.value.slice(t.selectionStart, t.selectionEnd) : String(window.getSelection() || "");
      if (!text) return;
      try { await navigator.clipboard.writeText(text); status("已复制"); } catch { if (t) t.focus(); if (!document.execCommand("copy")) { toast("浏览器不允许写剪贴板：请用 Ctrl+C。", true); return; } }
      if (op === "cut" && t && !t.readOnly && !t.disabled) { t.focus(); t.setRangeText("", t.selectionStart, t.selectionEnd, "end"); t.dispatchEvent(new Event("input", { bubbles: true })); }
      return;
    }
    if (op === "paste") {
      let text;
      try { text = await navigator.clipboard.readText(); } catch { toast("浏览器不允许读取剪贴板：请直接按 Ctrl+V 粘贴。", true); return; }
      if (target === "terminal") { const tt = TERM.byId(TERM.active); if (tt) sendInput(tt, text.replace(/\r?\n/g, "\r")); return; }
      if (t && !t.readOnly && !t.disabled) { t.focus(); t.setRangeText(text, t.selectionStart, t.selectionEnd, "end"); t.dispatchEvent(new Event("input", { bubbles: true })); }
    }
  }
  function lineOp(op) {
    const t = activeTab(); if (!t || !t.input) return; const ta = t.input, v = ta.value;
    const s0 = ta.selectionStart, s1 = ta.selectionEnd;
    const ls = v.lastIndexOf("\n", s0 - 1) + 1; let le = v.indexOf("\n", Math.max(s0, s1 - (s1 > s0 && v[s1 - 1] === "\n" ? 1 : 0))); if (le < 0) le = v.length;
    const block = v.slice(ls, le);
    if (op === "copyLine") { ta.setRangeText(block + "\n", ls, ls, "preserve"); ta.setSelectionRange(s0 + block.length + 1, s1 + block.length + 1); }
    else if (op === "deleteLine") { ta.setRangeText("", ls, Math.min(v.length, le + 1), "start"); }
    else if (op === "up" && ls > 0) { const ps = v.lastIndexOf("\n", ls - 2) + 1, prev = v.slice(ps, ls - 1); ta.setRangeText(block + "\n" + prev, ps, le, "preserve"); ta.setSelectionRange(s0 - prev.length - 1, s1 - prev.length - 1); }
    else if (op === "down" && le < v.length) { let ne = v.indexOf("\n", le + 1); if (ne < 0) ne = v.length; const next = v.slice(le + 1, ne); ta.setRangeText(next + "\n" + block, ls, ne, "preserve"); ta.setSelectionRange(s0 + next.length + 1, s1 + next.length + 1); }
    ta.focus(); ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
  // ---------- webui-live-fix r3：AllDe 风格右键菜单（替代浏览器菜单） ----------
  const editItems = (t) => { const ro = !t || t.readOnly || t.disabled, has = t ? t.selectionStart !== t.selectionEnd : !!String(window.getSelection() || ""); return [{ label: "剪切", key: K("Ctrl+X"), disabled: ro || !has, run: () => editOp("cut", t) }, { label: "复制", key: K("Ctrl+C"), disabled: !has, run: () => editOp("copy", t) }, { label: "粘贴", key: K("Ctrl+V"), disabled: ro, run: () => editOp("paste", t) }, sep, { label: "全选", key: K("Ctrl+A"), run: () => editOp("selectAll", t) }]; };
  function sessionMenu(x, y, c) {
    showMenu(x, y, [{ label: "打开", run: () => { openChat(c.key); } }, { label: "复制标题", run: () => copyText(c.title || "") }, sep, { label: "新建聊天", run: newChat }, { label: "刷新", run: () => loadChats() },
      sep, { label: c.pinned ? "取消置顶" : "置顶", run: () => sessionOp(c, c.pinned ? "unpin" : "pin") },
      { label: c.archived ? "取消归档" : "归档", run: () => sessionOp(c, c.archived ? "unarchive" : "archive") },
      { label: "重命名…", run: () => { const tm = { hint: "按 Enter 重命名，Esc 取消", accept: async (v) => { const t = String(v || "").trim(); if (!t) return; hideQuickBox(); QI.textMode = null; await sessionOp(c, "rename", { title: t }); } }; openQuick(c.title || "", { textMode: tm, title: "重命名对话" }); } },
      { label: "删除…", run: () => openQuick("", { title: "删除对话「" + (c.title || "未命名") + "」？", message: "删除后无法恢复。", placeholder: "选择", items: [{ label: "删除", run: () => sessionOp(c, "delete") }, { label: "取消", run: () => {} }] }) }]);
  }
  // webui-full r1：对话的置顶 / 归档 / 重命名 / 删除（电脑上对话列表的同一组操作）
  async function sessionOp(c, op, extra) {
    try {
      await api("sessions/" + c.key + "/op", { method: "POST", body: Object.assign({ op }, extra || {}) });
      status(({ pin: "已置顶", unpin: "已取消置顶", archive: "已归档", unarchive: "已取消归档", rename: "已重命名", delete: "已删除" })[op] || "已完成");
      // 和电脑上一样：归档 / 删除当前对话后回到新对话
      if ((op === "delete" || op === "archive") && S.chatKey === c.key) newChat();
      S.chatsSig = ""; loadChats();
    } catch (e) { fail(e); }
  }
  function chatTurnText(node) { const v = node.querySelector(".value") || node; return (v.innerText || v.textContent || "").trim(); }
  function chatTranscript() { if (!S.chat) return ""; return S.chat.turns.map((t) => "## 用户\n" + t.user + "\n\n## 助手\n" + (t.parts || []).filter((p) => p.type === "md").map((p) => p.text).join("\n")).join("\n\n"); }
  function onContextMenu(e) {
    if (e.defaultPrevented || $("main").classList.contains("hidden")) return;
    if (e.shiftKey && e.ctrlKey) return; // Ctrl+Shift+右键：保留浏览器菜单（调试用）
    const tg = e.target;
    if (tg.closest && tg.closest("#ctxmenu")) { e.preventDefault(); return; }
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    const ed = editableOf(tg);
    const tab = activeTab();
    if (ed && tab && ed === tab.input) {
      showMenu(x, y, editItems(ed).concat([sep, { label: "转到行/列...", key: K("Ctrl+G"), run: gotoLine }, { label: "保存", key: K("Ctrl+S"), run: () => saveTab() }, { close: true, label: "切换自动换行", key: "Alt+Z", checked: S.wrap, run: toggleWrap }, sep, { label: "命令面板...", key: K("Ctrl+Shift+P"), run: commandPalette }]));
      return;
    }
    if (ed) { showMenu(x, y, editItems(ed)); return; }
    if (tg.closest("#panel-terminal")) {
      const has = !!String(window.getSelection() || "");
      showMenu(x, y, [{ label: "复制", key: K("Ctrl+Shift+C"), disabled: !has, run: () => editOp("copy") }, { label: "粘贴", key: K("Ctrl+Shift+V"), disabled: !TERM.active, run: () => editOp("paste", "terminal") }, sep, { label: "清除", run: clearTerminal }, sep, { label: "新建终端", key: K("Ctrl+Shift+`"), run: newTerminal }, { label: "终止终端", disabled: !TERM.active, run: () => killTerminal() }]);
      return;
    }
    const turn = tg.closest("#chat-body .interactive-item-container");
    if (turn) {
      const has = !!String(window.getSelection() || "");
      const code = tg.closest(".interactive-result-code-block");
      const linkEl = tg.closest("a[data-href], a[href]");
      const linkHref = linkEl ? (linkEl.getAttribute("data-href") || linkEl.getAttribute("href") || "").trim() : "";
      const linkItems = linkHref && linkHref !== "#" && !/^javascript:/i.test(linkHref) ? [{ label: "复制链接", run: () => copyText(linkHref) }].concat(/^https?:|^mailto:/i.test(linkHref) ? [{ label: "打开链接", run: () => window.open(linkHref, "_blank", "noopener") }] : []).concat([sep]) : [];
      showMenu(x, y, linkItems.concat([{ label: "复制", key: K("Ctrl+C"), disabled: !has, run: () => editOp("copy") }]).concat(code ? [{ label: "复制代码块", run: () => { const c = code.querySelector(".interactive-result-editor code"); copyText(c ? c.textContent : code.textContent); } }] : [])
        .concat([{ label: turn.classList.contains("interactive-request") ? "复制提问" : "复制回复", run: () => copyText(chatTurnText(turn)) }, { label: "复制全部对话", disabled: !S.chat, run: () => copyText(chatTranscript()) }, sep, { label: "全选", run: () => editOp("selectAll") }, sep, { label: "新建聊天", run: newChat }, { label: "显示聊天记录", run: () => toggleChatList(true) }]));
      return;
    }
    if (tg.closest("#chat-list")) { showMenu(x, y, [{ label: "新建聊天", run: newChat }, { label: "刷新", run: () => loadChats() }]); return; }
    const has = !!String(window.getSelection() || "");
    if (has) { showMenu(x, y, [{ label: "复制", key: K("Ctrl+C"), run: () => editOp("copy") }]); return; }
    if (tg.closest("#panel-tabs, #aux-tabs, #activitybar")) {
      const bar = tg.closest("#panel-tabs, #aux-tabs, #activitybar");
      showMenu(x, y, [{ label: "重置顺序", run: () => { try { localStorage.removeItem("ocwb.order." + bar.id); } catch {} const pk = bar.id === "panel-tabs" ? "panel" : bar.id === "aux-tabs" ? "aux" : "sidebar"; DOCK.L.parts[pk].sort((a, b) => DOCK_IDS.indexOf(a) - DOCK_IDS.indexOf(b)); dockRender(DOCK.L); dockSave(); } }, sep].concat(bar.id === "panel-tabs" ? [{ label: "隐藏面板", key: K("Ctrl+J"), run: () => togglePanel(false) }] : bar.id === "aux-tabs" ? [{ label: "隐藏辅助侧边栏", key: K("Ctrl+Alt+B"), run: () => toggleChat(false) }] : [{ label: "隐藏主侧边栏", key: K("Ctrl+B"), run: () => toggleSidebar(false) }]));
      return;
    }
    if (tg.closest("#editor-area .editor-group-watermark-wrapper, #tabs")) { showMenu(x, y, [{ label: "转到文件...", key: K("Ctrl+P"), run: quickOpen }, { label: "命令面板...", key: K("Ctrl+Shift+P"), run: commandPalette }, sep, { label: "关闭所有编辑器", disabled: !S.tabs.length, run: () => [...S.tabs].forEach((t) => closeTab(t.id)) }]); return; }
    // 其它地方和电脑上一样没有菜单
  }
  // ---------- webui-dock-20261124：拖动停靠 —— 和电脑上 AllDe 的 ae-dock / dock-unify（module-1476 AllDeAeDockGuide）同一套规则、同样的样式类 ----------
  // 拖源：侧栏 / 面板 / 辅助侧边栏的图标（标签）、外沿格子的图标排和标题行、浮窗标签、编辑器标签（停靠成页面的窗口按窗口拖，其余只在标签栏里换位置）。
  // 判定顺序（ocDockResolveTarget）：0 中央方块（中 = 浮动窗口，上下左右 = 外沿）→ 1 窗口最外沿（收起区域的白线 / 新开一列或一行）→ 2 外沿格子
  // → 3 编辑器标签栏（插入为标签）→ 4 图标排（插入到这一排标签）→ 5 编辑区（放进这个区域 = 页面）→ 6 区域内容（作为单独一个图标放进这块区域）。
  // 有预览就一定有动作；放下不会变化（ae14-noop）就不显示预览、光标显示不能放。布局存 localStorage ocwb.dock；手机上始终是默认布局（不覆盖保存的布局）。
  const DOCK_ITEMS = {
    explorer: { home: "sidebar", el: "view-explorer", title: "资源管理器", icon: "explorer-view-icon", desk: "workbench.view.explorer", show: () => showView("explorer") },
    search: { home: "sidebar", el: "view-search", title: "搜索", icon: "search-view-icon", desk: "workbench.view.search", show: () => showView("search") },
    git: { home: "sidebar", el: "view-git", title: "源代码管理", icon: "source-control-view-icon", desk: "workbench.view.scm", show: () => showView("git") },
    run: { home: "sidebar", el: "view-run", title: "运行和调试", icon: "run-view-icon", desk: "workbench.view.debug", show: () => showView("run") },
    problems: { home: "panel", el: "panel-problems", title: "问题", icon: "warning", desk: "workbench.panel.markers", show: () => showPanel("problems") },
    output: { home: "panel", el: "panel-output", title: "输出", icon: "output", desk: "workbench.panel.output", show: () => showPanel("output") },
    debug: { home: "panel", el: "panel-debug", title: "调试控制台", icon: "debug-console", desk: "workbench.panel.repl", show: () => showPanel("debug") },
    terminal: { home: "panel", el: "panel-terminal", title: "终端", icon: "terminal", desk: "terminal", show: () => { showPanel("terminal"); ensureTerminal(); } },
    ports: { home: "panel", el: "panel-ports", title: "端口", icon: "plug", desk: "~remote.forwardedPortsContainer", show: () => showPanel("ports") },
    chat: { home: "aux", el: "chat-view", title: "聊天", icon: "chat-view-icon", desk: "workbench.panel.chat", show: () => showAux("chat") },
  };
  const DOCK_IDS = Object.keys(DOCK_ITEMS);
  const DOCK_PARTS = {
    sidebar: { el: "sidebar", bar: "activitybar", style: "icon", side: "left", name: "侧栏", hideCls: ["workbench", "no-sidebar"], store: "sidebar" },
    panel: { el: "panel", bar: "panel-tabs", style: "icon", side: "bottom", name: "面板", hideCls: ["center", "no-panel"], store: "panelOpen" },
    aux: { el: "chatbar", bar: "aux-tabs", style: "icon", side: "right", name: "右侧栏", hideCls: ["workbench", "no-chat"], store: "chatOpen" }
  };
  const DOCK_CSS_LABEL_EDGE = { left: "在最左侧新开一列", right: "在最右侧新开一列", top: "在最上方新开一行", bottom: "在最下方新开一行" };
  const DOCK = { L: null, shown: null, seq: 0, kind: null, id: null, target: null, wa: null, rects: [], zone: null, on: false, built: false };
  const dockItem = (id) => DOCK_ITEMS[id];
  const dockEl = (id) => DOCK_ITEMS[id].node || (DOCK_ITEMS[id].node = $(DOCK_ITEMS[id].el));
  const dockLi = (id) => DOCK_ITEMS[id].li;
  const partContent = (p) => $(DOCK_PARTS[p].el).querySelector(":scope > .content");
  function dockDefault() {
    const L = { v: 1, parts: { sidebar: [], panel: [], aux: [] }, active: {}, cells: [], floats: [], pages: [] };
    // 默认顺序 = 页面上原来的顺序（含 r3 起保存的拖动排序 ocwb.order.*）
    for (const p of Object.keys(DOCK_PARTS)) {
      const attr = p === "sidebar" ? "view" : p === "panel" ? "panel" : "aux";
      const dom = [...document.querySelectorAll("#" + DOCK_PARTS[p].bar + " > li[data-" + attr + "]")].map((li) => li.dataset[attr]).filter((id) => DOCK_ITEMS[id]);
      const saved = store.get("order." + DOCK_PARTS[p].bar, null);
      const ids = Array.isArray(saved) ? saved.filter((id) => dom.includes(id)).concat(dom.filter((id) => !saved.includes(id))) : dom;
      L.parts[p] = ids;
    }
    L.active = { sidebar: S.view && DOCK_ITEMS[S.view] ? S.view : "explorer", panel: PANEL.which || "terminal", aux: "chat" };
    return L;
  }
  function dockValid(L) {
    if (!L || L.v !== 1 || !L.parts) return false;
    // Drop the retired pane without resetting unrelated user dock positions.
    const withoutBridge = ids => Array.isArray(ids) ? ids.filter(id => id !== "bridge") : ids;
    for (const key of Object.keys(DOCK_PARTS)) L.parts[key] = withoutBridge(L.parts[key]);
    for (const cell of L.cells || []) if (cell) cell.items = withoutBridge(cell.items);
    L.floats = (L.floats || []).filter(f => f?.id !== "bridge");
    L.pages = withoutBridge(L.pages);
    for (const key of Object.keys(L.active || {})) if (L.active[key] === "bridge") L.active[key] = L.parts[key]?.[0];
    const seen = new Set(), add = (id) => { if (!DOCK_ITEMS[id] || seen.has(id)) return false; seen.add(id); return true; };
    for (const p of Object.keys(DOCK_PARTS)) { if (!Array.isArray(L.parts[p])) return false; if (!L.parts[p].every(add)) return false; }
    for (const c of L.cells || []) { if (!c || !["left", "right", "top", "bottom"].includes(c.side) || !Array.isArray(c.items) || !c.items.every(add)) return false; }
    for (const f of L.floats || []) if (!f || !add(f.id)) return false;
    for (const id of L.pages || []) if (!add(id)) return false;
    for (const id of DOCK_IDS) if (!seen.has(id)) L.parts[DOCK_ITEMS[id].home].push(id); // 新增的窗口放回老家
    L.active = L.active || {}; L.cells = (L.cells || []).filter((c) => c.items.length); L.floats = L.floats || []; L.pages = L.pages || [];
    return true;
  }
  function dockSave() { if (DOCK.L && !isPhone()) store.set("dock", DOCK.L); }
  // 一个窗口现在在哪：{ type: part|cell|float|page, key, cell? }
  function dockSlot(id, L) {
    L = L || DOCK.shown || DOCK.L;
    for (const p of Object.keys(DOCK_PARTS)) if (L.parts[p].includes(id)) return { type: "part", key: p };
    for (const c of L.cells) if (c.items.includes(id)) return { type: "cell", key: "cell:" + c.id, cell: c };
    for (const f of L.floats) if (f.id === id) return { type: "float", key: "float:" + id, float: f };
    if (L.pages.includes(id)) return { type: "page", key: "page:" + id };
    return { type: "part", key: DOCK_ITEMS[id].home };
  }
  function dockSlotItems(slot, L) {
    L = L || DOCK.shown;
    if (slot.type === "part") return L.parts[slot.key];
    if (slot.type === "cell") return slot.cell.items;
    return [slot.type === "float" ? slot.float.id : slot.key.slice(5)];
  }
  function partHidden(p) { const d = DOCK_PARTS[p]; return $(d.hideCls[0]).classList.contains(d.hideCls[1]); }
  function setPartHidden(p, hide) {
    const d = DOCK_PARTS[p]; $(d.hideCls[0]).classList.toggle(d.hideCls[1], hide); store.set(d.store, !hide); syncLayoutToggles();
    if (!hide) requestAnimationFrame(() => TERM.fitAll());
  }
  // 图标排里的样式：侧栏 / 右侧栏是图标，面板是文字标签（和电脑上 panel.showLabels 一样）
  function styleLi(id, style) {
    const it = DOCK_ITEMS[id], li = it.li; if (!li) return;
    const a = li.querySelector(":scope > .action-label"); if (!a) return;
    li.classList.toggle("icon", style === "icon");
    if (style === "icon") { a.className = "action-label codicon codicon-" + it.icon; a.textContent = ""; a.setAttribute("aria-label", it.title); if (!li.title) li.title = it.title; }
    else { a.className = "action-label"; a.textContent = it.title; }
  }
  // ---- 渲染：把布局搬到 DOM 上（幂等，手机 / 电脑切换时整体重排）
  function dockRender(L) {
    DOCK.shown = L;
    const stash = $("oc-wr-dock-stash"), park = $("oc-wr-dock-park");
    // 先把所有窗口和图标收回暂存处，再拆掉旧的格子 / 浮窗（否则窗口会跟着被删掉）
    for (const id of DOCK_IDS) { const e = dockEl(id); if (e.closest(".oc-ae9-edge, .oc-ae-float, .oc-view-page-host")) park.appendChild(e); if (dockLi(id).closest(".oc-ae9-edge, .oc-ae-float")) stash.appendChild(dockLi(id)); }
    for (const n of document.querySelectorAll(".oc-ae9-edge[data-oc-ae14-cell], .oc-ae-float[data-oc-dock], .oc-wr-cell-sash")) n.remove();
    for (const id of DOCK_IDS) dockEl(id).classList.remove("oc-wr-dock-moved");
    for (const p of Object.keys(DOCK_PARTS)) {
      const bar = $(DOCK_PARTS[p].bar), content = partContent(p);
      for (const id of L.parts[p]) { bar.appendChild(dockLi(id)); styleLi(id, DOCK_PARTS[p].style); const e = dockEl(id); if (e.parentElement !== content) content.appendChild(e); e.classList.toggle("oc-wr-dock-moved", DOCK_ITEMS[id].home !== p); }
      $(DOCK_PARTS[p].el).classList.toggle("oc-wr-dock-empty", !L.parts[p].length);
    }
    syncSnapSashes();
    // 外沿格子：最外侧的排在数组前面
    const wb = $("workbench"), main = $("main"), title = $("titlebar"), status = $("statusbar");
    const bySide = (s) => L.cells.filter((c) => c.side === s).slice().reverse();
    for (const c of bySide("left")) wb.insertBefore(dockCell(c), wb.firstChild);
    for (const c of bySide("right")) wb.appendChild(dockCell(c));
    for (const c of bySide("top")) main.insertBefore(dockCell(c), title.nextSibling);
    for (const c of bySide("bottom")) main.insertBefore(dockCell(c), status);
    for (const f of L.floats) dockFloat(f, f.id === DOCK.flyId ? DOCK.flyFrom : null);
    // 页面（编辑器标签）
    const want = new Set(L.pages.map((id) => "dock:" + id));
    for (const t of [...S.tabs]) if (t.kind === "dock" && !want.has(t.id)) { if (t.el) t.el.remove(); S.tabs.splice(S.tabs.indexOf(t), 1); }
    for (const id of L.pages) dockPage(id);
    for (const id of DOCK_IDS) { const s = dockSlot(id, L); if (s.type !== "part") stash.appendChild(dockLi(id)); }
    // 每处显示它当前的窗口
    for (const p of Object.keys(DOCK_PARTS)) { const ids = L.parts[p]; if (ids.length) dockShowIn({ type: "part", key: p }, ids.includes(L.active[p]) ? L.active[p] : ids[0], true); }
    for (const c of L.cells) dockShowIn({ type: "cell", key: "cell:" + c.id, cell: c }, c.items.includes(c.active) ? c.active : c.items[0], true);
    for (const f of L.floats) dockEl(f.id).classList.remove("hidden");
    for (const id of L.pages) dockEl(id).classList.remove("hidden");
    if (S.active && !S.tabs.some((t) => t.id === S.active)) S.active = (S.tabs[0] || {}).id || null;
    renderTabs(); for (const t of S.tabs) if (t.el) t.el.classList.toggle("hidden", t.id !== S.active);
    requestAnimationFrame(() => TERM.fitAll());
  }
  // 在一处（区域 / 格子）切到某个窗口：只显示它那一份，图标高亮，标题换成它的
  function dockShowIn(slot, id, quiet) {
    const ids = dockSlotItems(slot);
    for (const x of ids) dockEl(x).classList.toggle("hidden", x !== id);
    if (slot.type === "part") {
      DOCK.shown.active[slot.key] = id;
      for (const x of ids) { const li = dockLi(x); li.classList.toggle("checked", x === id); li.setAttribute("aria-selected", x === id ? "true" : "false"); }
      if (slot.key === "sidebar") {
        $("sidebar-title-text").textContent = DOCK_ITEMS[id].title;
        for (const a of document.querySelectorAll("#sidebar-actions .action-item")) a.classList.toggle("hidden", a.dataset.for !== id && a.dataset.for !== "*");
      }
      if (slot.key === "panel") {
        const w = id;
        if ($("panel-title-text") && DOCK_ITEMS[id]) $("panel-title-text").textContent = DOCK_ITEMS[id].title;
        $("debug-clear-item").classList.toggle("hidden", w !== "debug");
        for (const x of ["term-new", "term-kill"]) $(x).parentElement.classList.toggle("hidden", w !== "terminal");
        $("term-select-item").classList.toggle("hidden", w !== "terminal" || TERM.list.length < 2);
        $("output-clear-item").classList.toggle("hidden", w !== "output");
      }
    } else if (slot.type === "cell") {
      slot.cell.active = id;
      const host = document.querySelector('.oc-ae9-edge[data-oc-ae14-cell="' + slot.cell.id + '"]');
      if (host) { for (const tab of host.querySelectorAll(".oc-dock-host-tab")) tab.classList.toggle("active", tab.dataset.ocAe14Cid === id); host.querySelector(".oc-dock-host-name").textContent = DOCK_ITEMS[id].title; }
    }
    if (!quiet && DOCK.L === DOCK.shown) dockSave();
  }
  // 原来的 showView / showPanel / showAux 调这个：在它现在所在的地方显示出来（必要时打开那块区域 / 切到那个页面 / 显示浮窗）
  function dockActivate(id, reveal) {
    if (!DOCK.shown) return;
    const slot = dockSlot(id);
    if (slot.type === "part" || slot.type === "cell") dockShowIn(slot, id);
    if (slot.type === "page") { const t = S.tabs.find((x) => x.id === "dock:" + id); if (t && S.active !== t.id && reveal) activateTab(t.id); }
    if (reveal && slot.type === "part" && partHidden(slot.key) && !isPhone()) setPartHidden(slot.key, false);
    if (slot.type === "float") { const fr = document.querySelector('.oc-ae-float[data-oc-dock="' + id + '"]'); if (fr) fr.style.display = ""; }
  }
  // 窗口不在老家区域（被拖到别的区域或浮窗）：原来的 showView / showPanel / showAux 顺带把它所在的地方显示出来
  const dockMovedAway = (id) => { const s = dockSlot(id); return (s.type === "part" && s.key !== DOCK_ITEMS[id].home) || s.type === "float" || s.type === "cell"; };
  const dockVisible = (id) => { const e = dockEl(id); return !!(e && !e.classList.contains("hidden") && e.getClientRects().length); };
  // ---- 宿主（和电脑上 ocDockHostCreate 同一套类名）：外沿格子 = 图标一排 + 名字/工具栏一行 + 内容；页面 = 只有名字/工具栏一行
  function dockHost(opts) {
    const host = el("div", "oc-dock-host" + (opts.cls ? " " + opts.cls : ""));
    const tabs = opts.tabs ? el("div", "oc-dock-host-tabs") : null;
    const title = el("div", "oc-dock-host-title"), name = el("h2", "oc-dock-host-name"), actions = el("div", "oc-dock-host-actions"), body = el("div", "oc-dock-host-body");
    title.append(name, actions); if (tabs) host.appendChild(tabs); host.append(title, body);
    title.draggable = !isPhone();
    return { host, tabs, title, name, actions, body };
  }
  function dockCell(c) {
    const h = dockHost({ tabs: true, cls: "oc-ae9-edge oc-ae9-" + c.side });
    h.host.dataset.ocAe14Cell = String(c.id); h.host.__ocCell = c;
    const horiz = c.side === "left" || c.side === "right";
    h.host.style[horiz ? "width" : "height"] = Math.round(c.size || (horiz ? 300 : 250)) + "px";
    for (const id of c.items) {
      const tab = el("div", "oc-dock-host-tab"); tab.dataset.ocAe14Cid = id; tab.draggable = !isPhone(); tab.title = DOCK_ITEMS[id].title;
      tab.appendChild(el("span", "codicon codicon-" + DOCK_ITEMS[id].icon));
      tab.onclick = (e) => { e.stopPropagation(); dockShowIn({ type: "cell", key: "cell:" + c.id, cell: c }, id); DOCK_ITEMS[id].show(); };
      h.tabs.appendChild(tab);
      const e = dockEl(id); h.body.appendChild(e); e.classList.add("oc-wr-dock-moved");
    }
    // 「…」菜单：放回原处（电脑上格子没有 ×，放回原处在「…」里）
    const more = actionItem("toolbar-more", "视图和更多操作...", (ev) => { const r = ev.currentTarget.getBoundingClientRect(); showMenu(r.left, r.bottom + 2, [{ label: "放回原处", run: () => dockGoHome(c.active || c.items[0]) }]); });
    const tb = actionBar([more]); h.actions.appendChild(tb);
    const onDrag = (ev) => { if (ev.target.closest && ev.target.closest(".monaco-action-bar")) { ev.preventDefault(); return; } const tab = ev.target.closest && ev.target.closest(".oc-dock-host-tab"); dockStart("view", tab ? tab.dataset.ocAe14Cid : (c.active || c.items[0]), ev); };
    h.title.addEventListener("dragstart", onDrag); h.tabs.addEventListener("dragstart", onDrag);
    // 格子和里侧之间的 sash（和区域之间的 sash 同一套 .monaco-sash）
    const sashEl = el("div", "monaco-sash oc-wr-cell-sash " + (horiz ? "vertical" : "horizontal")); sashEl.id = "oc-cell-sash-" + c.id; sashEl.dataset.side = c.side;
    h.host.appendChild(sashEl);
    setTimeout(() => {
      if (!sashEl.isConnected) return;
      sash(sashEl.id, {
        start: () => ({ r: h.host.getBoundingClientRect() }),
        move: (e, st) => {
          const W = window.innerWidth, H = window.innerHeight;
          const v = c.side === "left" ? e.clientX - st.r.left : c.side === "right" ? st.r.right - e.clientX : c.side === "top" ? e.clientY - st.r.top : st.r.bottom - e.clientY;
          const [n, lim] = clampSize(v, horiz ? 120 : 80, horiz ? W * 0.7 : H * 0.7); c.size = n; h.host.style[horiz ? "width" : "height"] = Math.round(n) + "px"; TERM.fitAll(); return lim;
        },
        end: () => { dockSave(); TERM.fitAll(); }, reset: () => { c.size = horiz ? 300 : 250; h.host.style[horiz ? "width" : "height"] = c.size + "px"; dockSave(); }
      });
    }, 0);
    return h.host;
  }
  // ---- 窗内浮窗（ocAeFloatContainer 同一套 .oc-ae-float 类名、动画与按钮）
  function dockFloat(f, from) {
    const it = DOCK_ITEMS[f.id];
    const frame = el("div", "oc-ae-float"); frame.dataset.ocDock = f.id;
    const head = el("div", "oc-ae-float-head"), tab = el("div", "oc-ae-float-tab", it.title), fill = el("div", "oc-ae-float-fill");
    const dockBtn = el("div", "oc-ae-float-btn codicon codicon-pinned"); dockBtn.title = "停靠回原处";
    const closeBtn = el("div", "oc-ae-float-btn codicon codicon-close"); closeBtn.title = "关闭（回到原处）";
    head.append(tab, fill, dockBtn, closeBtn);
    const body = el("div", "oc-ae-float-body"); frame.append(head, body);
    for (const d of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) { const rz = el("div", "oc-ae-float-rz oc-ae-float-rz-" + d); rz.dataset.ocRz = d; frame.appendChild(rz); }
    const goal = { left: f.x + "px", top: f.y + "px", width: f.w + "px", height: f.h + "px" };
    if (from && from.width > 40 && from.height > 40) {
      Object.assign(frame.style, { left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px" });
      frame.classList.add("oc-fly"); requestAnimationFrame(() => requestAnimationFrame(() => { Object.assign(frame.style, goal); setTimeout(() => { frame.classList.remove("oc-fly"); TERM.fitAll(); }, 240); }));
    } else { Object.assign(frame.style, goal); if (from) { frame.classList.add("oc-enter"); requestAnimationFrame(() => requestAnimationFrame(() => frame.classList.remove("oc-enter"))); } }
    $("main").appendChild(frame);
    const e = dockEl(f.id); body.appendChild(e); e.classList.add("oc-wr-dock-moved"); e.classList.remove("hidden");
    frame.addEventListener("pointerdown", () => { for (const x of document.querySelectorAll(".oc-ae-float.oc-focused")) x.classList.remove("oc-focused"); frame.classList.add("oc-focused"); }, true);
    dockBtn.onclick = closeBtn.onclick = (ev) => { ev.stopPropagation(); dockGoHome(f.id); };
    tab.draggable = !isPhone(); tab.title = "拖动标签停靠；拖标题栏空白处移动浮窗";
    tab.addEventListener("dragstart", (ev) => dockStart("view", f.id, ev));
    // 拖标题栏空白处 = 移动浮窗；边和角 = 改大小
    const drag = (ev, mode) => {
      ev.preventDefault(); const sx = ev.clientX, sy = ev.clientY, r = frame.getBoundingClientRect(); const t = ev.currentTarget; t.setPointerCapture(ev.pointerId);
      frame.classList.add(mode === "move" ? "oc-moving" : "oc-resizing");
      const mv = (e2) => {
        const dx = e2.clientX - sx, dy = e2.clientY - sy; let { left: l, top: tp, width: w, height: h } = r;
        if (mode === "move") { l += dx; tp += dy; } else { if (mode.includes("e")) w += dx; if (mode.includes("s")) h += dy; if (mode.includes("w")) { w -= dx; l += dx; } if (mode.includes("n")) { h -= dy; tp += dy; } }
        w = Math.max(80, w); h = Math.max(80, h); tp = Math.max(0, Math.min(window.innerHeight - 30, tp)); l = Math.max(-w + 60, Math.min(window.innerWidth - 60, l));
        Object.assign(frame.style, { left: l + "px", top: tp + "px", width: w + "px", height: h + "px" }); Object.assign(f, { x: Math.round(l), y: Math.round(tp), w: Math.round(w), h: Math.round(h) });
      };
      const up = () => { t.removeEventListener("pointermove", mv); t.removeEventListener("pointerup", up); t.removeEventListener("pointercancel", up); frame.classList.remove("oc-moving", "oc-resizing"); dockSave(); TERM.fitAll(); };
      t.addEventListener("pointermove", mv); t.addEventListener("pointerup", up); t.addEventListener("pointercancel", up);
    };
    head.addEventListener("pointerdown", (ev) => { if (ev.button !== 0 || ev.target.closest(".oc-ae-float-btn, .oc-ae-float-tab")) return; drag(ev, "move"); });
    for (const rz of frame.querySelectorAll(".oc-ae-float-rz")) rz.addEventListener("pointerdown", (ev) => { if (ev.button === 0) { ev.stopPropagation(); drag(ev, rz.dataset.ocRz); } });
    return frame;
  }
  // ---- 页面（窗口放进编辑区：.oc-view-page-host > .oc-dock-host，只有标题行；关掉页面 = 放回原处）
  function dockPage(id, index) {
    const tid = "dock:" + id; let t = S.tabs.find((x) => x.id === tid);
    if (!t) {
      t = { id: tid, kind: "dock", item: id, title: DOCK_ITEMS[id].title, icon: DOCK_ITEMS[id].icon, path: "", preview: false, dirty: false };
      if (index === undefined || index < 0 || index > S.tabs.length) S.tabs.push(t); else S.tabs.splice(index, 0, t);
      const ed = makeEditorShell(t); ed.classList.add("oc-view-page-host");
      const h = dockHost({}); h.name.textContent = DOCK_ITEMS[id].title; ed.appendChild(h.host); t.body = h.body;
      h.title.addEventListener("dragstart", (ev) => { if (ev.target.closest && ev.target.closest(".monaco-action-bar")) { ev.preventDefault(); return; } dockStart("view", id, ev); });
    }
    const e = dockEl(id); if (e.parentElement !== t.body) t.body.appendChild(e); e.classList.add("oc-wr-dock-moved"); e.classList.remove("hidden");
    return t;
  }
  // ---- 布局变更
  function dockRemove(L, id) {
    for (const p of Object.keys(DOCK_PARTS)) { const i = L.parts[p].indexOf(id); if (i >= 0) { L.parts[p].splice(i, 1); if (L.active[p] === id) L.active[p] = L.parts[p][Math.max(0, i - 1)]; } }
    for (const c of L.cells) { const i = c.items.indexOf(id); if (i >= 0) { c.items.splice(i, 1); if (c.active === id) c.active = c.items[Math.max(0, i - 1)]; } }
    L.cells = L.cells.filter((c) => c.items.length);
    L.floats = L.floats.filter((f) => f.id !== id);
    L.pages = L.pages.filter((x) => x !== id);
  }
  function dockCommit(id, reveal) {
    const L = DOCK.L;
    // 被搬空的区域收起（和电脑上一样：原区域没有别的窗口就收起那一栏）
    for (const p of Object.keys(DOCK_PARTS)) if (!L.parts[p].length && !partHidden(p)) setPartHidden(p, true);
    dockRender(L); dockSave();
    if (reveal !== false) { const s = dockSlot(id); if (s.type === "part" && partHidden(s.key)) setPartHidden(s.key, false); DOCK_ITEMS[id].show(); }
    if (dockSlot(id).type === "page") activateTab("dock:" + id);
    dockCleanupSoon();
    syncPageToggles();
  }
  function dockGoHome(id) { const L = DOCK.L; dockRemove(L, id); const home = DOCK_ITEMS[id].home; L.parts[home].push(id); L.active[home] = id; dockCommit(id); }
  function dockApply(t) {
    const L = DOCK.L, id = DOCK.id, kind = DOCK.kind;
    if (kind === "editor") { // 编辑器标签：只在标签栏里换位置
      const from = S.tabs.findIndex((x) => x.id === id); if (from < 0) return;
      const [m] = S.tabs.splice(from, 1); let to = t.beforeId ? S.tabs.findIndex((x) => x.id === t.beforeId) : S.tabs.length; if (to < 0) to = S.tabs.length;
      S.tabs.splice(to, 0, m); renderTabs(); saveTabs(); return;
    }
    const fromRect = (() => { const e = dockEl(id); const r = e && e.getClientRects().length ? e.getBoundingClientRect() : null; return r; })();
    const pageIndex = t.type === "ae-tab" ? (t.beforeId ? S.tabs.filter((x) => x.id !== "dock:" + id).findIndex((x) => x.id === t.beforeId) : S.tabs.filter((x) => x.id !== "dock:" + id).length) : -1;
    dockRemove(L, id);
    if (t.type === "ae-strip" && t.part) { const a = L.parts[t.part]; let i = t.beforeId ? a.indexOf(t.beforeId) : a.length; if (i < 0) i = a.length; a.splice(i, 0, id); L.active[t.part] = id; if (partHidden(t.part)) setPartHidden(t.part, false); }
    else if (t.type === "ae-strip" && t.cell) { const c = L.cells.find((x) => x.id === t.cell); if (c) { let i = t.beforeId ? c.items.indexOf(t.beforeId) : c.items.length; if (i < 0) i = c.items.length; c.items.splice(i, 0, id); c.active = id; } else L.parts[DOCK_ITEMS[id].home].push(id); }
    else if (t.type === "part") { L.parts[t.part].push(id); L.active[t.part] = id; if (partHidden(t.part)) setPartHidden(t.part, false); }
    else if (t.type === "ae14-cell") { const c = L.cells.find((x) => x.id === t.cell); if (c) { c.items.push(id); c.active = id; } else L.parts[DOCK_ITEMS[id].home].push(id); }
    else if (t.type === "ae9-edge-col") { const c = { id: ++DOCK.seq, side: t.side, size: t.size, items: [id], active: id }; const i = L.cells.findIndex((x) => x.side === t.side); if (i < 0) L.cells.push(c); else L.cells.splice(i, 0, c); }
    else if (t.type === "float") {
      const W = window.innerWidth, H = window.innerHeight;
      const w = Math.round(Math.max(80, Math.min(fromRect && fromRect.width >= 80 ? fromRect.width : 360, W - 16))), h = Math.round(Math.max(80, Math.min(fromRect && fromRect.height >= 80 ? fromRect.height : 420, H - 16)));
      L.floats.push({ id, x: Math.round((W - w) / 2), y: Math.round((H - h) / 3), w, h, fly: true });
    }
    else if (t.type === "ae-tab" || t.type === "group") { L.pages.splice(L.pages.length, 0, id); DOCK.pageIndex = pageIndex; }
    DOCK.seq = Math.max(DOCK.seq, ...L.cells.map((c) => c.id), 0);
    // 浮窗从原位置飞出（.oc-fly），其它直接到位
    const fl = L.floats.find((f) => f.id === id && f.fly); if (fl) { delete fl.fly; DOCK.flyFrom = fromRect; DOCK.flyId = id; }
    if (t.type === "ae-tab" || t.type === "group") {
      const tid = "dock:" + id, old = S.tabs.findIndex((x) => x.id === tid);
      if (old >= 0) { const [m] = S.tabs.splice(old, 1); S.tabs.splice(Math.max(0, Math.min(S.tabs.length, pageIndex)), 0, m); } else dockPage(id, pageIndex);
    }
    dockCommit(id);
    DOCK.flyFrom = null; DOCK.flyId = null;
  }
  // ---- 拖动覆盖层（.oc-ae-dock / .oc-ae-dock-preview / .oc-ae-dock-label / .oc-ae-dock-bar / .oc-ae-dock-compass，样式取自 module-1476）
  function dockOverlay() {
    let root = document.querySelector("#main > .oc-ae-dock"); if (root) return root;
    root = el("div", "oc-ae-dock");
    root.appendChild(el("div", "oc-ae-dock-preview")); root.appendChild(el("div", "oc-ae-dock-label")); root.appendChild(el("div", "oc-ae-dock-bar"));
    root.appendChild(el("div", "oc-ae-strip-clip"));
    const compass = el("div", "oc-ae-dock-compass");
    for (const zone of ["top", "left", "float", "right", "bottom"]) { const tile = el("div", "oc-ae-dock-tile"); tile.dataset.zone = zone; tile.appendChild(el("div", "oc-ae-dock-glyph")); compass.appendChild(tile); }
    root.appendChild(compass); $("main").appendChild(root); return root;
  }
  // 工作区 = 工作台去掉标题栏和状态栏（ocAe2WorkArea）
  function dockWorkArea() {
    const r = $("main").getBoundingClientRect(); let t = r.top, b = r.bottom;
    const tb = $("titlebar"), sb = $("statusbar");
    if (tb.offsetHeight) t = Math.max(t, tb.getBoundingClientRect().bottom);
    if (sb.offsetHeight) b = Math.min(b, sb.getBoundingClientRect().top);
    return { l: r.left, r: r.right, t, b };
  }
  const rectOf = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
  const winDrag = () => DOCK.kind === "view";
  function wrCollectWorkAreaRows(a) {
    if (DOCK.edgeRowSnap) return DOCK.edgeRowSnap;
    const main = $("main"), out = [];
    if (main) {
      for (const ch of main.children) {
        if (ch.id === "titlebar" || ch.id === "statusbar" || ch.classList.contains("oc-ae-dock") || ch.classList.contains("oc-ae-float") || ch.hidden) continue;
        const b = wrNaturalBox(ch);
        if (b.width < 20 || b.height < 20 || b.bottom <= a.t + 4 || b.top >= a.b - 4) continue;
        out.push({ el: ch, box: [b.left, b.top, b.width, b.height] });
      }
    }
    DOCK.edgeRowSnap = out;
    return out;
  }
  function wrBuildEdgeLiveSplit(side, a, size, label) {
    const gap = 4, W = a.r - a.l, H = a.b - a.t;
    const sz = side === "left" || side === "right" ? Math.min(Math.max(120, size), Math.round(W * 0.5)) : Math.min(Math.max(96, size), Math.round(H * 0.5));
    let ghostRect, remL = a.l, remT = a.t, remR = a.r, remB = a.b;
    if (side === "left") { ghostRect = [a.l, a.t, sz, H]; remL = a.l + sz + gap; }
    else if (side === "right") { ghostRect = [a.r - sz, a.t, sz, H]; remR = a.r - sz - gap; }
    else if (side === "top") { ghostRect = [a.l, a.t, W, sz]; remT = a.t + sz + gap; }
    else { ghostRect = [a.l, a.b - sz, W, sz]; remB = a.b - sz - gap; }
    return { mode: "edge", side, size: sz, workArea: a, ghostRect, remBox: [remL, remT, Math.max(80, remR - remL), Math.max(60, remB - remT)], label, edgeRows: wrCollectWorkAreaRows(a) };
  }
  function edgeColTarget(side, a) {
    if (!winDrag()) return undefined;
    const W = a.r - a.l, H = a.b - a.t;
    let size;
    if (side === "left" || side === "right") size = Math.round(Math.min(300, W * 0.35));
    else { let ph = $("panel").offsetHeight || 0; if (!(ph >= 120)) ph = 250; size = Math.round(Math.min(ph, H * 0.4)); }
    const label = DOCK_CSS_LABEL_EDGE[side];
    const liveSplit = wrBuildEdgeLiveSplit(side, a, size, label);
    return { type: "ae9-edge-col", side, rect: liveSplit.ghostRect, label, size, liveSplit };
  }
  function edgeTarget(a, x, y, inStrip) {
    if (!(x >= a.l && x <= a.r && y >= a.t && y <= a.b)) return false;
    const wd = winDrag();
    const ES = wd && !inStrip ? 32 : 8, ET = wd && !inStrip ? 20 : 8;
    const side = x - a.l < ES ? "left" : a.r - x < ES ? "right" : y - a.t < ET ? "top" : a.b - y < ES ? "bottom" : undefined;
    if (side && wd) return edgeColTarget(side, a) || "native";
    if (side) return undefined;
    return false;
  }
  // 拖的是不是已经在这一处
  function dockIsIn(slot) { if (DOCK.kind !== "view") return false; const s = dockSlot(DOCK.id); return s.key === slot; }
  function wrNaturalBox(node) {
    if (!node) return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    const r = node.getBoundingClientRect();
    let dx = 0, dy = 0;
    try {
      const tf = window.getComputedStyle(node).transform;
      if (tf && tf !== "none") {
        const m = new DOMMatrixReadOnly(tf); dx = m.m41 || 0; dy = m.m42 || 0;
        if (Math.abs((m.a || 1) - 1) > 0.01 || Math.abs((m.d || 1) - 1) > 0.01) {
          const w = node.offsetWidth || r.width, h = node.offsetHeight || r.height;
          const l0 = r.left - dx, t0 = r.top - dy;
          return { left: l0, top: t0, right: l0 + w, bottom: t0 + h, width: w, height: h };
        }
      }
    } catch {}
    return { left: r.left - dx, top: r.top - dy, right: r.right - dx, bottom: r.bottom - dy, width: r.width, height: r.height };
  }
  function wrDragMeta() {
    if (DOCK.kind === "view" && DOCK_ITEMS[DOCK.id]) {
      const it = DOCK_ITEMS[DOCK.id];
      return { title: it.title, icon: it.icon };
    }
    const tb = S.tabs.find((x) => x.id === DOCK.id);
    return { title: (tb && tb.title) || String(DOCK.id || "页面"), icon: (tb && tb.icon) || "file" };
  }
  function wrGetStripSnap(stripKind, stripEl, clipEl, domItems) {
    DOCK.stripCache = DOCK.stripCache || new Map();
    let snap = DOCK.stripCache.get(stripEl);
    if (!snap || snap.items.length !== domItems.length || snap.items.some((n, i) => n !== domItems[i])) {
      const rects = domItems.map(wrNaturalBox);
      const stripBox = wrNaturalBox(stripEl);
      const clipBox = wrNaturalBox(clipEl || stripEl);
      let gap = stripKind === "cell-strip" ? 2 : 0;
      if (rects.length > 1) {
        const g0 = rects[1].left - rects[0].right;
        if (Number.isFinite(g0) && g0 > -2 && g0 < 24) gap = Math.max(0, g0);
      }
      snap = { stripKind, stripEl, clipEl: clipEl || stripEl, items: domItems, rects, stripBox, clipBox, gap };
      DOCK.stripCache.set(stripEl, snap);
    }
    return snap;
  }
  function wrResolveStripSlot(stripKind, stripEl, clipEl, domItems, x, sameIdx, isTextStyle) {
    const snap = wrGetStripSnap(stripKind, stripEl, clipEl, domItems);
    const R = snap.rects, N = R.length, same = sameIdx >= 0 && sameIdx < N;
    const meta = wrDragMeta();
    let gw = 28, gh = (R[0] && R[0].height) || snap.stripBox.height || 35;
    if (same) { gw = R[sameIdx].width; gh = R[sameIdx].height; }
    else if (stripKind === "tab-strip") {
      gw = Math.round(Math.min(190, Math.max(84, 48 + [...(meta.title || "")].reduce((s, ch) => s + (ch.charCodeAt(0) > 127 ? 12.5 : 7), 0))));
    } else if (isTextStyle) {
      gw = Math.round(Math.min(150, Math.max(46, 22 + [...(meta.title || "")].reduce((s, ch) => s + (ch.charCodeAt(0) > 127 ? 11.5 : 6.8), 0))));
    } else {
      gw = Math.round((R[0] && R[0].width) || (stripKind === "cell-strip" ? 28 : 32));
      gh = Math.round((R[0] && R[0].height) || (stripKind === "cell-strip" ? 28 : 32));
    }
    let slot = 0;
    if (same) {
      const grab = DOCK.origin && DOCK.origin.stripEl === stripEl ? DOCK.origin.grabDx : gw / 2;
      const dStart = x - grab, dEnd = dStart + gw;
      slot = sameIdx;
      for (let i = 0; i < sameIdx; i++) { if (dStart < R[i].left + R[i].width * 0.55) { slot = i; break; } }
      if (slot === sameIdx) { for (let i = N - 1; i > sameIdx; i--) { if (dEnd > R[i].left + R[i].width * 0.45) { slot = i; break; } } }
    } else {
      slot = N;
      for (let i = 0; i < N; i++) { if (x < R[i].left + R[i].width / 2) { slot = i; break; } }
    }
    const applyIndex = same ? (slot > sameIdx ? slot + 1 : slot) : slot;
    let gx = N === 0 ? snap.stripBox.left + 4 : (same ? (() => { let acc = R[0].left; for (let i = 0; i < N; i++) { if (i === sameIdx) continue; if (i < slot || (i === slot && slot > sameIdx)) acc += R[i].width + snap.gap; } return acc; })() : (slot < N ? R[slot].left : R[N - 1].right + snap.gap));
    const gy = N > 0 ? R[Math.min(slot, N - 1)].top : snap.stripBox.top + Math.max(0, (snap.stripBox.height - gh) / 2);
    return {
      slot,
      applyIndex,
      barRect: [gx, gy, gw, gh],
      liveStrip: { snap, same, fromIdx: sameIdx, slot, gw, gh, gx, gy, isTextStyle: !!isTextStyle }
    };
  }
  function wrSetShift(node, dx, immediate) {
    if (!node) return;
    const key = String(Math.round(dx * 10) / 10);
    if (node.__wrCleanup) { clearTimeout(node.__wrCleanup); node.__wrCleanup = 0; }
    if (immediate) {
      node.classList.remove("oc-ae-shift-item", "oc-ae-shift-direct", "oc-ae-shift-collapsed");
      node.style.transform = ""; node.style.opacity = ""; node.__wrKey = undefined; return;
    }
    node.classList.add("oc-ae-shift-item");
    if (node.__wrKey === key) return;
    node.__wrKey = key;
    if (Math.abs(dx) < 0.2) {
      node.style.transform = "translate3d(0px, 0px, 0px)";
      node.__wrCleanup = setTimeout(() => { node.__wrCleanup = 0; node.classList.remove("oc-ae-shift-item"); if (node.__wrKey === "0") { node.style.transform = ""; node.__wrKey = undefined; } }, 205);
    } else {
      node.style.transform = "translate3d(" + dx.toFixed(1) + "px, 0px, 0px)";
    }
  }
  function dockClearLiveStrip(immediate) {
    const st = DOCK.activeStrip; DOCK.activeStrip = null;
    if (st) {
      for (let i = 0; i < st.snap.items.length; i++) {
        const n = st.snap.items[i];
        n.classList.remove("oc-ae-shift-direct");
        wrSetShift(n, 0, immediate);
      }
      if (st.ghostEl) {
        if (immediate) { st.ghostEl.remove(); st.clipEl && st.clipEl.classList.remove("visible"); }
        else {
          st.ghostEl.classList.add("oc-leaving");
          st.ghostEl.style.transform = (st.ghostEl.style.transform || "translate3d(0,0,0)") + " scale(0.86)";
          setTimeout(() => { st.ghostEl.remove(); if (st.clipEl && !st.clipEl.children.length) st.clipEl.classList.remove("visible"); }, 175);
        }
      }
    }
    if (DOCK.origin && DOCK.srcCollapsed) {
      DOCK.srcCollapsed = false;
      const o = DOCK.origin;
      if (o.itemEl) { o.itemEl.classList.remove("oc-ae-shift-collapsed", "oc-ae-shift-direct"); wrSetShift(o.itemEl, 0, immediate); }
      for (let i = 0; i < o.items.length; i++) if (i !== o.fromIdx) wrSetShift(o.items[i], 0, immediate);
    }
  }
  function dockClearLiveSplit(immediate) {
    const st = DOCK.activeSplit; DOCK.activeSplit = null;
    if (!st) return;
    for (const item of st.edgeRows || []) {
      const n = item.el; if (!n) continue;
      if (n.__wrEdgeT) { clearTimeout(n.__wrEdgeT); n.__wrEdgeT = 0; }
      if (immediate) { n.classList.remove("oc-ae-edge-row-shift"); n.style.transform = ""; }
      else {
        n.style.transform = "translate3d(0px, 0px, 0px) scale(1, 1)";
        n.__wrEdgeT = setTimeout(() => { n.__wrEdgeT = 0; n.classList.remove("oc-ae-edge-row-shift"); if (n.style.transform === "translate3d(0px, 0px, 0px) scale(1, 1)") n.style.transform = ""; }, 210);
      }
    }
    if (st.ghostEl) {
      if (immediate) st.ghostEl.remove();
      else { st.ghostEl.classList.add("oc-leaving"); setTimeout(() => st.ghostEl.remove(), 180); }
    }
  }
  function dockUpdateLiveSplit(liveSplit) {
    if (!liveSplit) { if (DOCK.activeSplit) dockClearLiveSplit(false); return; }
    const root = dockOverlay(), [gx, gy, gw, gh] = liveSplit.ghostRect, [rx, ry, rw, rh] = liveSplit.remBox;
    const a = liveSplit.workArea, W = Math.max(1, a.r - a.l), H = Math.max(1, a.b - a.t), sx = rw / W, sy = rh / H;
    for (const item of liveSplit.edgeRows || []) {
      const n = item.el, [bx, by, bw, bh] = item.box;
      if (!n || bw < 10 || bh < 10) continue;
      if (n.__wrEdgeT) { clearTimeout(n.__wrEdgeT); n.__wrEdgeT = 0; }
      const tx = rx + (bx - a.l) * sx, ty = ry + (by - a.t) * sy, tw = bw * sx, th = bh * sy;
      n.classList.add("oc-ae-edge-row-shift");
      n.style.transform = "translate3d(" + (tx - bx).toFixed(1) + "px, " + (ty - by).toFixed(1) + "px, 0px) scale(" + (tw / bw).toFixed(4) + ", " + (th / bh).toFixed(4) + ")";
    }
    let st = DOCK.activeSplit;
    if (!st || !st.ghostEl || st.ghostEl.classList.contains("oc-leaving")) {
      if (st && st.ghostEl) st.ghostEl.remove();
      const meta = wrDragMeta();
      const ghostEl = el("div", "oc-ae-split-ghost oc-edge-kind");
      const tabsRow = el("div", "oc-ae-split-ghost-edge-tabs");
      const ct = el("div", "oc-dock-host-tab active"); ct.appendChild(el("span", "codicon codicon-" + meta.icon)); tabsRow.appendChild(ct);
      const head = el("div", "oc-ae-split-ghost-head"); head.textContent = meta.title;
      const body = el("div", "oc-ae-split-ghost-body"), pill = el("div", "oc-ae-split-ghost-pill", liveSplit.label || "");
      body.appendChild(pill); ghostEl.append(tabsRow, head, body);
      Object.assign(ghostEl.style, { left: gx + "px", top: gy + "px", width: gw + "px", height: gh + "px", opacity: "0", transform: "scale(.96)" });
      root.appendChild(ghostEl); void ghostEl.offsetWidth;
      ghostEl.style.opacity = "1"; ghostEl.style.transform = "scale(1)";
      st = DOCK.activeSplit = { ghostEl, pillEl: pill, edgeRows: liveSplit.edgeRows, side: liveSplit.side };
    } else {
      st.side = liveSplit.side;
      if (st.pillEl) st.pillEl.textContent = liveSplit.label || "";
      Object.assign(st.ghostEl.style, { left: gx + "px", top: gy + "px", width: gw + "px", height: gh + "px" });
    }
    if (DOCK.origin && DOCK.origin.fromIdx >= 0) {
      DOCK.srcCollapsed = true;
      const o = DOCK.origin, oSz = -(o.rects[o.fromIdx].width + o.gap);
      if (o.itemEl) o.itemEl.classList.add("oc-ae-shift-item", "oc-ae-shift-collapsed");
      for (let i = 0; i < o.items.length; i++) if (i !== o.fromIdx) wrSetShift(o.items[i], i > o.fromIdx ? oSz : 0, false);
    }
  }
  function dockUpdateLiveStrip(liveStrip, x, hasSplit) {
    const root = dockOverlay(), comp = root.querySelector(".oc-ae-dock-compass");
    comp.classList.toggle("oc-compass-quiet", !!(liveStrip || hasSplit));
    if (!liveStrip) { if (DOCK.activeStrip || DOCK.srcCollapsed) dockClearLiveStrip(false); return; }
    const { snap, same, fromIdx, slot, gw, gh, gx, gy, isTextStyle } = liveStrip;
    if (DOCK.activeStrip && DOCK.activeStrip.snap.stripEl !== snap.stripEl) dockClearLiveStrip(false);
    const R = snap.rects, N = R.length;
    if (same) {
      if (DOCK.origin && DOCK.srcCollapsed) {
        DOCK.srcCollapsed = false;
        if (DOCK.origin.itemEl) DOCK.origin.itemEl.classList.remove("oc-ae-shift-collapsed");
        for (let i = 0; i < DOCK.origin.items.length; i++) if (i !== DOCK.origin.fromIdx) wrSetShift(DOCK.origin.items[i], 0, false);
      }
      const selfR = R[fromIdx], selfSz = selfR.width + snap.gap;
      for (let i = 0; i < N; i++) {
        if (i === fromIdx) continue;
        const shift = slot < fromIdx && i >= slot && i < fromIdx ? selfSz : (slot > fromIdx && i > fromIdx && i <= slot ? -selfSz : 0);
        wrSetShift(snap.items[i], shift, false);
      }
      const dragEl = snap.items[fromIdx];
      if (dragEl) {
        if (dragEl.__wrCleanup) { clearTimeout(dragEl.__wrCleanup); dragEl.__wrCleanup = 0; }
        dragEl.classList.remove("oc-ae-shift-item", "oc-ae-shift-collapsed");
        dragEl.classList.add("oc-ae-shift-direct");
        const grab = DOCK.origin && DOCK.origin.stripEl === snap.stripEl ? DOCK.origin.grabDx : selfR.width / 2;
        const minX = N > 0 ? R[0].left - 4 : snap.stripBox.left;
        const maxX = N > 0 ? R[N - 1].right - selfR.width + 4 : minX;
        const dx = Math.max(minX, Math.min(maxX, (typeof x === "number" ? x : selfR.left + grab) - grab)) - selfR.left;
        dragEl.style.transform = "translate3d(" + dx.toFixed(1) + "px, 0px, 0px)";
        dragEl.__wrKey = dx.toFixed(1);
      }
      DOCK.activeStrip = { snap, same: true, fromIdx };
      return;
    }
    const shiftAmt = gw + snap.gap;
    for (let i = 0; i < N; i++) wrSetShift(snap.items[i], i >= slot ? shiftAmt : 0, false);
    const clipEl = root.querySelector(".oc-ae-strip-clip");
    const cb = snap.clipBox, clL = cb.left, clT = cb.top - 6, clW = Math.max(cb.width, gw + 8), clH = Math.max(cb.height, gh + 8) + 12;
    Object.assign(clipEl.style, { left: clL + "px", top: clT + "px", width: clW + "px", height: clH + "px" });
    clipEl.classList.add("visible");
    let ghostEl = DOCK.activeStrip && DOCK.activeStrip.ghostEl;
    const gKey = snap.stripKind + ":" + DOCK.kind + ":" + DOCK.id + ":" + gw + "x" + gh;
    if (!ghostEl || ghostEl.dataset.gkey !== gKey || ghostEl.classList.contains("oc-leaving")) {
      if (ghostEl) ghostEl.remove();
      ghostEl = el("div", "oc-ae-strip-ghost"); ghostEl.dataset.gkey = gKey;
      const meta = wrDragMeta();
      if (snap.stripKind === "tab-strip") {
        const sh = el("div", "oc-ae-strip-ghost-tab-shell"); sh.style.width = gw + "px"; sh.style.height = gh + "px";
        sh.appendChild(el("span", "codicon codicon-" + meta.icon));
        const tx = el("span", ""); tx.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"; tx.textContent = meta.title;
        sh.appendChild(tx); ghostEl.appendChild(sh);
      } else if (snap.stripKind === "cell-strip") {
        const ct = el("div", "oc-dock-host-tab active"); ct.style.width = gw + "px"; ct.style.height = gh + "px";
        ct.appendChild(el("span", "codicon codicon-" + meta.icon)); ghostEl.appendChild(ct);
      } else {
        const bt = el("div", "oc-ae-strip-ghost-btn" + (isTextStyle ? " oc-text" : "")); bt.style.width = gw + "px"; bt.style.height = gh + "px";
        if (isTextStyle) { const tx = el("span", ""); tx.textContent = meta.title; bt.appendChild(tx); }
        else bt.appendChild(el("span", "codicon codicon-" + meta.icon));
        ghostEl.appendChild(bt);
      }
      clipEl.appendChild(ghostEl);
      ghostEl.style.opacity = "0";
      ghostEl.style.transform = "translate3d(" + (gx - clL).toFixed(1) + "px, " + (gy - clT).toFixed(1) + "px, 0px) scale(0.9)";
      void ghostEl.offsetWidth;
      ghostEl.style.transition = "transform .17s cubic-bezier(.2,.8,.2,1), opacity .13s ease";
      ghostEl.style.opacity = "1";
      ghostEl.style.transform = "translate3d(" + (gx - clL).toFixed(1) + "px, " + (gy - clT).toFixed(1) + "px, 0px) scale(1)";
    } else {
      ghostEl.style.transition = "transform .16s cubic-bezier(.2,.8,.2,1), opacity .13s ease";
      ghostEl.style.transform = "translate3d(" + (gx - clL).toFixed(1) + "px, " + (gy - clT).toFixed(1) + "px, 0px) scale(1)";
    }
    DOCK.activeStrip = { snap, same: false, fromIdx: -1, clipEl, ghostEl };
    if (DOCK.origin && DOCK.origin.stripEl !== snap.stripEl && DOCK.origin.fromIdx >= 0) {
      DOCK.srcCollapsed = true;
      const o = DOCK.origin, oSz = -(o.rects[o.fromIdx].width + o.gap);
      if (o.itemEl) o.itemEl.classList.add("oc-ae-shift-item", "oc-ae-shift-collapsed");
      for (let i = 0; i < o.items.length; i++) if (i !== o.fromIdx) wrSetShift(o.items[i], i > o.fromIdx ? oSz : 0, false);
    }
  }
  function stripTarget(hit, x, y) {
    let items, owner, clipEl, cell = null, part = null, isText = false;
    const cellEl = hit.closest(".oc-ae9-edge[data-oc-ae14-cell]");
    if (cellEl && hit.closest(".oc-dock-host-tabs, .oc-dock-host-title")) {
      cell = Number(cellEl.dataset.ocAe14Cell); owner = cellEl.querySelector(".oc-dock-host-tabs"); clipEl = owner;
      items = [...owner.querySelectorAll(".oc-dock-host-tab")].map((e) => ({ id: e.dataset.ocAe14Cid, el: e }));
    } else {
      const hdr = hit.closest("#sidebar > .header-or-footer, #sidebar > #sidebar-title, #panel > .header-or-footer, #panel > .composite.title, #panel > #panel-title, #chatbar > .header-or-footer");
      if (!hdr) return false;
      part = hdr.closest("#sidebar") ? "sidebar" : hdr.closest("#panel") ? "panel" : "aux";
      owner = $(DOCK_PARTS[part].bar); clipEl = hdr; isText = DOCK_PARTS[part].style === "label";
      items = DOCK.shown.parts[part].map((id) => ({ id, el: dockLi(id) })).filter((e) => e.el && (e.el.getClientRects().length || (DOCK.origin && e.el === DOCK.origin.itemEl)));
    }
    if (DOCK.kind !== "view") return undefined;
    const cur = items.findIndex((e) => e.id === DOCK.id);
    const rs = wrResolveStripSlot(cell ? "cell-strip" : "composite-strip", owner, clipEl, items.map((e) => e.el), x, cur, isText);
    const ai = rs.applyIndex;
    return { type: "ae-strip", part, cell, index: ai, slot: rs.slot, beforeId: items[ai] && items[ai].id, rect: rs.barRect, liveStrip: rs.liveStrip, noop: cur >= 0 && rs.slot === cur };
  }
  function dockResolve(e) {
    const x = e.clientX, y = e.clientY;
    // 0. 中央方块
    const zone = compassZoneAt(x, y); compassHighlight(zone);
    if (zone) return compassTarget(zone) || "native";
    const hit = document.elementFromPoint(x, y); if (!hit) return undefined;
    if (hit.closest(".part.titlebar, .part.statusbar, #ctxmenu, .quick-input-widget")) return undefined;
    // 1. 窗口最外沿
    const a = DOCK.wa || (DOCK.wa = dockWorkArea());
    const inStrip = !!hit.closest("#sidebar > .header-or-footer, #sidebar-title, #panel > .header-or-footer, #panel > .composite.title, #panel-title, #chatbar > .header-or-footer, #editor-title, .oc-dock-host-tabs, .oc-dock-host-title");
    const te = edgeTarget(a, x, y, inStrip); if (te !== false) return te;
    // 浮窗里：不在浮窗上停靠（和电脑上一样，浮窗不是停靠目标）
    if (hit.closest(".oc-ae-float")) return undefined;
    // 2. 外沿格子
    const cellEl = hit.closest(".oc-ae9-edge[data-oc-ae14-cell]");
    if (cellEl) {
      const ts = stripTarget(hit, x, y); if (ts !== false) return ts;
      if (DOCK.kind !== "view") return undefined;
      const cid = Number(cellEl.dataset.ocAe14Cell);
      if (dockIsIn("cell:" + cid)) return { type: "ae14-noop" };
      return { type: "ae14-cell", cell: cid, rect: rectOf(cellEl), label: "作为单独一个图标放进这里" };
    }
    // 3. 编辑器标签栏（实时入位与让位动画）
    const titleEl = hit.closest("#editor-title");
    if (titleEl) {
      const tabs = [...titleEl.querySelectorAll("#tabs > .tab")].filter((t) => t.getClientRects().length || (DOCK.origin && t === DOCK.origin.itemEl));
      const strip = titleEl.querySelector("#tabs") || titleEl;
      const ids = tabs.map((t) => t.dataset.id);
      const selfId = DOCK.kind === "editor" ? DOCK.id : "dock:" + DOCK.id, cur = ids.indexOf(selfId);
      const rs = wrResolveStripSlot("tab-strip", strip, titleEl, tabs, x, cur, false);
      const ai = rs.applyIndex;
      return { type: "ae-tab", index: ai, slot: rs.slot, beforeId: ids[ai], rect: rs.barRect, liveStrip: rs.liveStrip, noop: cur >= 0 && rs.slot === cur };
    }
    // 4. 图标排 / 区域标题行
    const ts = stripTarget(hit, x, y); if (ts !== false) return ts;
    if (DOCK.kind !== "view") return undefined;
    // 5. 编辑区（蓝框：放进这个区域 = 变成页面）
    const group = hit.closest("#editor-group");
    if (group) { if (dockIsIn("page:" + DOCK.id)) return { type: "ae14-noop" }; return { type: "group", side: "center", rect: rectOf(group), label: "放进这个区域" }; }
    // 6. 区域内容（蓝框：作为单独一个图标放进这块区域）
    const partEl = hit.closest("#sidebar, #panel, #chatbar");
    if (partEl) {
      const p = partEl.id === "sidebar" ? "sidebar" : partEl.id === "panel" ? "panel" : "aux";
      if (dockIsIn(p)) return undefined;
      // 在区域里某个视图分区（.pane）或整块内容上：蓝框画在那一块上「叠放为标签」（电脑上 ae-model-v3 的中间判定；网页端没有分区拆分，四边也按叠放）；
      // 不在内容上（区域标题行以外的空白）：整块区域「作为单独一个图标放进这块区域」（ocAe14PartContentTarget）
      const content = partContent(p), pane = hit.closest(".pane");
      if (content && content.contains(hit)) { const box = pane && content.contains(pane) && pane.offsetHeight > 30 ? pane : content; return { type: "part", part: p, rect: rectOf(box), label: "叠放为标签" }; }
      return { type: "part", part: p, rect: rectOf(partEl), label: "作为单独一个图标放进这块区域" };
    }
    return undefined;
  }
  // ---- 中央方块（dock-compass）
  function compassShow() {
    const c = dockOverlay().querySelector(".oc-ae-dock-compass"); DOCK.rects = []; DOCK.zone = null;
    const a = dockWorkArea(), on = {};
    for (const z of ["top", "left", "float", "right", "bottom"]) on[z] = z === "float" ? dockCanFloat() : !!compassEdge(z, a);
    for (const tile of c.children) { tile.classList.remove("active"); tile.classList.toggle("oc-off", !on[tile.dataset.zone]); }
    if (!Object.values(on).some(Boolean)) { c.classList.remove("visible"); return; }
    c.style.left = (a.l + a.r) / 2 + "px"; c.style.top = (a.t + a.b) / 2 + "px"; c.classList.add("visible");
    for (const tile of c.children) { if (!on[tile.dataset.zone]) continue; const r = tile.getBoundingClientRect(); DOCK.rects.push({ zone: tile.dataset.zone, l: r.left, t: r.top, r: r.right, b: r.bottom }); }
  }
  function compassZoneAt(x, y) { for (const r of DOCK.rects) if (x >= r.l && x <= r.r && y >= r.t && y <= r.b) return r.zone; return null; }
  function compassHighlight(zone) { if (DOCK.zone === zone) return; DOCK.zone = zone; for (const tile of dockOverlay().querySelector(".oc-ae-dock-compass").children) tile.classList.toggle("active", !!zone && tile.dataset.zone === zone); }
  function compassEdge(side, a) {
    const mx = (a.l + a.r) / 2, my = (a.t + a.b) / 2;
    const t = edgeTarget(a, side === "left" ? a.l + 1 : side === "right" ? a.r - 1 : mx, side === "top" ? a.t + 1 : side === "bottom" ? a.b - 1 : my, false);
    return t && t !== "native" && t.type !== "ae14-noop" ? t : undefined;
  }
  function compassTarget(zone) {
    if (zone === "float") { if (!dockCanFloat()) return undefined; const cr = dockOverlay().querySelector(".oc-ae-dock-compass").getBoundingClientRect(); return { type: "float", compass: true, rect: [cr.left - 40, cr.top - 40, cr.width + 80, cr.height + 80], label: "弹出为浮动窗口" }; }
    return compassEdge(zone, DOCK.wa || (DOCK.wa = dockWorkArea()));
  }
  const dockCanFloat = () => DOCK.kind === "view" && dockSlot(DOCK.id).type !== "float";
  // ---- 预览（setTarget：白线 + 提示 / 蓝框 + 提示）
  function dockSetTarget(t, x) {
    const root = dockOverlay(), preview = root.querySelector(".oc-ae-dock-preview"), label = root.querySelector(".oc-ae-dock-label"), bar = root.querySelector(".oc-ae-dock-bar");
    dockUpdateLiveStrip(t && t.liveStrip, x, !!(t && t.liveSplit));
    dockUpdateLiveSplit(t && t.liveSplit);
    const same = (p, q) => p === q || (p && q && p.type === q.type && p.side === q.side && p.slot === q.slot && p.noop === q.noop && Boolean(p.liveStrip) === Boolean(q.liveStrip) && Boolean(p.liveSplit) === Boolean(q.liveSplit) && String(p.rect) === String(q.rect) && p.label === q.label);
    if (same(DOCK.target, t)) return; DOCK.target = t;
    if (t && (t.liveStrip || t.liveSplit)) { preview.classList.remove("visible"); label.classList.remove("visible"); bar.classList.remove("visible"); bar.style.width = "0px"; bar.style.height = "0px"; return; }
    const W = window.innerWidth || 1e4, H = window.innerHeight || 1e4;
    if (t && t.bar) {
      preview.classList.remove("visible");
      const [l, tp, w, h] = t.rect;
      Object.assign(bar.style, { left: l + "px", top: tp + "px", width: Math.max(2, w) + "px", height: Math.max(2, h) + "px" }); bar.classList.add("visible");
      label.textContent = t.label || "";
      const lx = Math.min(Math.max(l + w / 2, 80), W - 80);
      const ly = h > w ? Math.min(tp + h / 2, H - 40) : tp + h + 8 > H - 40 ? tp - 30 : tp + h + 8;
      Object.assign(label.style, { left: (h > w ? (l + w + 10 > W - 160 ? l - 150 : l + w + 10) : lx) + "px", top: ly + "px", transform: h > w ? "none" : "translateX(-50%)" });
      label.classList.add("visible"); return;
    }
    bar.classList.remove("visible");
    bar.style.width = "0px"; bar.style.height = "0px";
    if (!t || !t.rect) { preview.classList.remove("visible"); label.classList.remove("visible"); return; }
    const [l, tp, w, h] = t.rect;
    Object.assign(preview.style, { left: l + 3 + "px", top: tp + 3 + "px", width: Math.max(0, w - 6) + "px", height: Math.max(0, h - 6) + "px" }); preview.classList.add("visible");
    label.textContent = t.label || "";
    const c = root.querySelector(".oc-ae-dock-compass");
    if (t.compass && c.classList.contains("visible")) { const cr = c.getBoundingClientRect(); Object.assign(label.style, { left: cr.left + cr.width / 2 + "px", top: cr.bottom + 14 + "px", transform: "translateX(-50%)" }); }
    else Object.assign(label.style, { left: l + w / 2 + "px", top: tp + h / 2 - 12 + "px", transform: "translateX(-50%)" });
    label.classList.add("visible");
  }
  // ---- 拖动开始 / 经过 / 放下 / 结束
  function dockStart(kind, id, ev) {
    if (isPhone()) { ev.preventDefault(); return; }
    ev.stopPropagation();
    DOCK.kind = kind; DOCK.id = id; DOCK.target = undefined; DOCK.wa = null; DOCK.dropped = false; DOCK.t0 = Date.now();
    try { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", kind === "view" ? DOCK_ITEMS[id].title : ((S.tabs.find((x) => x.id === id) || {}).title || id)); } catch {}
    const root = dockOverlay(); hideMenu();
    // 拖动图像先由浏览器截好，下一帧再显示覆盖层（否则截图里会带上覆盖层）
    requestAnimationFrame(() => { if (!DOCK.kind) return; root.classList.add("visible"); document.body.classList.add("oc-ae-dragging"); compassShow(); dockSetTarget(undefined); });
    DOCK.stripCache = new Map(); DOCK.edgeRowSnap = null; DOCK.origin = null; DOCK.srcCollapsed = false;
    const src = ev.target && ev.target.closest && ev.target.closest(".action-item, .oc-dock-host-tab, .tab");
    if (src) {
      src.classList.add("dragged"); DOCK.src = src;
      const stripEl = src.closest("#tabs, #activitybar, #panel-tabs, #aux-tabs, .oc-dock-host-tabs");
      if (stripEl) {
        const items = [...stripEl.children].filter((c) => c.getClientRects().length);
        const rects = items.map(wrNaturalBox);
        const fromIdx = items.indexOf(src);
        if (fromIdx >= 0) {
          const sr = rects[fromIdx];
          const gap = rects.length > 1 ? Math.max(0, Math.min(24, rects[1].left - rects[0].right)) : 0;
          const grabDx = typeof ev.clientX === "number" && ev.clientX > 0 ? Math.max(4, Math.min(sr.width - 4, ev.clientX - sr.left)) : sr.width / 2;
          DOCK.origin = { itemEl: src, stripEl, items, rects, fromIdx, grabDx, gap };
        }
      }
    }
  }
  function dockHide() {
    dockClearLiveStrip(!!DOCK.dropped);
    dockClearLiveSplit(!!DOCK.dropped);
    DOCK.stripCache = null; DOCK.edgeRowSnap = null; DOCK.origin = null;
    DOCK.kind = null; DOCK.id = null; DOCK.wa = null; DOCK.rects = []; DOCK.zone = null;
    const root = document.querySelector("#main > .oc-ae-dock");
    if (root) { dockSetTarget(undefined); DOCK.target = undefined; root.classList.remove("visible"); const c = root.querySelector(".oc-ae-dock-compass"); c.classList.remove("visible", "oc-compass-quiet"); for (const tile of c.children) tile.classList.remove("active"); }
    document.body.classList.remove("oc-ae-dragging");
    if (DOCK.src) { DOCK.src.classList.remove("dragged"); DOCK.src = null; }
  }
  // 一个清理入口（ocDockCleanup）：拖动结束 / 放下 / Esc / 失焦 / 离开窗口后再收一次残留
  function dockCleanupSoon() {
    for (const ms of [0, 150, 450]) setTimeout(() => {
      if (!DOCK.kind) {
        dockHide();
        for (const x of document.querySelectorAll(".dragged, .drop-target-left, .drop-target-right, .oc-wr-drop-before, .oc-wr-drop-after")) x.classList.remove("dragged", "drop-target-left", "drop-target-right", "oc-wr-drop-before", "oc-wr-drop-after");
        for (const x of document.querySelectorAll(".oc-ae-strip-ghost, .oc-ae-split-ghost")) x.remove();
        for (const x of document.querySelectorAll(".oc-ae-edge-row-shift, .oc-ae-shift-item, .oc-ae-shift-direct, .oc-ae-shift-collapsed")) {
          x.classList.remove("oc-ae-edge-row-shift", "oc-ae-shift-item", "oc-ae-shift-direct", "oc-ae-shift-collapsed");
          x.style.transform = ""; x.style.opacity = "";
        }
      }
    }, ms);
  }
  function dockOnOver(e) {
    if (!DOCK.kind) return;
    const t = dockResolve(e);
    const real = t && t !== "native" && t.type !== "ae14-noop" ? t : undefined;
    dockSetTarget(real, e.clientX);
    if (real) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }
    else { e.preventDefault(); e.dataTransfer.dropEffect = "none"; }
  }
  function dockOnDrop(e) {
    if (!DOCK.kind) return;
    e.preventDefault(); e.stopPropagation();
    const t = dockResolve(e); const real = t && t !== "native" && t.type !== "ae14-noop" ? t : undefined;
    const kind = DOCK.kind, id = DOCK.id;
    if (real && !real.noop) {
      DOCK.dropped = true;
      dockClearLiveStrip(true);
      dockClearLiveSplit(true);
      try { dockApply(real); } catch (err) { console.error("[AllDe] web dock apply failed", err); }
    } else {
      DOCK.dropped = false;
      dockClearLiveStrip(false);
      dockClearLiveSplit(false);
    }
    DOCK.kind = kind; dockHide(); dockCleanupSoon();
    void id;
  }
  function dockInit() {
    for (const id of DOCK_IDS) {
      const it = DOCK_ITEMS[id], p = it.home, attr = p === "sidebar" ? "view" : p === "panel" ? "panel" : "aux";
      it.li = document.querySelector("#" + DOCK_PARTS[p].bar + " > li[data-" + attr + '="' + id + '"]');
      const li = it.li; li.dataset.dock = id; li.draggable = !isPhone();
      li.addEventListener("dragstart", (e) => dockStart("view", id, e));
      li.onclick = () => dockClick(id);
    }
    for (const [tid, pk] of [["sidebar-title", "sidebar"], ["panel-title", "panel"]]) {
      const te = $(tid); if (!te) continue;
      te.draggable = !isPhone();
      te.addEventListener("dragstart", (ev) => {
        if (ev.target && ev.target.closest && ev.target.closest(".monaco-action-bar, select")) { ev.preventDefault(); return; }
        const cur = DOCK.shown && DOCK.shown.active[pk];
        if (cur && DOCK_ITEMS[cur]) dockStart("view", cur, ev); else ev.preventDefault();
      });
    }
    const stash = el("ul", "oc-wr-dock-stash"); stash.id = "oc-wr-dock-stash"; stash.hidden = true; document.body.appendChild(stash);
    const park = el("div", "oc-wr-dock-park"); park.id = "oc-wr-dock-park"; park.hidden = true; $("main").appendChild(park);
    for (const id of DOCK_IDS) dockEl(id);
    document.addEventListener("dragover", dockOnOver, true);
    document.addEventListener("drop", dockOnDrop, true);
    document.addEventListener("dragend", () => { if (DOCK.kind) { dockHide(); dockCleanupSoon(); } }, true);
    document.addEventListener("dragleave", (e) => { if (DOCK.kind && !e.relatedTarget && (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight)) dockSetTarget(undefined); }, true);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && DOCK.kind) { dockHide(); } }, true);
    window.addEventListener("blur", () => { if (DOCK.kind) setTimeout(() => { if (DOCK.kind && Date.now() - DOCK.t0 > 500 && !document.hasFocus()) { /* 拖动中窗口失焦是正常的（拖动由系统接管），只在拖动结束后清理 */ } }, 500); });
    let saved = store.get("dock", null);
    if (saved && !dockValid(saved)) saved = null;
    DOCK.L = saved || dockDefault();
    DOCK.seq = Math.max(0, ...DOCK.L.cells.map((c) => c.id));
    DOCK.fresh = !saved;
    dockApplyMode();
    mq.addEventListener("change", dockApplyMode);
    // 第一次打开（没有保存的网页端布局）：跟电脑上的停靠位置一致
    if (DOCK.fresh && !isPhone()) setTimeout(() => dockFollowDesk(true), 0);
  }
  // 手机：始终默认布局（不写回保存的布局）；电脑：保存的布局
  function dockApplyMode() {
    const phone = isPhone();
    for (const id of DOCK_IDS) dockLi(id).draggable = !phone;
    for (const tid of ["sidebar-title", "panel-title"]) if ($(tid)) $(tid).draggable = !phone;
    if (phone) { const H = dockDefault(); for (const p of Object.keys(DOCK_PARTS)) H.active[p] = (DOCK.L.active || {})[p] && H.parts[p].includes(DOCK.L.active[p]) ? DOCK.L.active[p] : H.active[p]; dockRender(H); }
    else dockRender(DOCK.L);
  }
  // 点图标：侧栏 / 面板 / 右侧栏统一为图标栏，点当前激活图标 = 收起这一栏
  function dockClick(id) {
    const s = dockSlot(id);
    if (s.type === "part" && !isPhone() && DOCK.shown.active[s.key] === id && !partHidden(s.key) && dockVisible(id)) { setPartHidden(s.key, true); return; }
    if (s.type === "part" && partHidden(s.key) && !isPhone()) setPartHidden(s.key, false);
    DOCK_ITEMS[id].show();
  }
  function dockReset() { store.set("dock", null); try { localStorage.removeItem("ocwb.dock"); } catch {} }
  // ---- 电脑上的停靠状态（allde.automation.views.list / parts.state，经 /web/api/desk/dock）
  const DESKDOCK = { data: null, at: 0, busy: false };
  async function loadDeskDock(force) {
    if (DESKDOCK.busy || (!force && Date.now() - DESKDOCK.at < 4000)) return DESKDOCK.data;
    DESKDOCK.busy = true;
    try { const r = await api("desk/dock"); DESKDOCK.data = r && r.supported ? r : null; DESKDOCK.at = Date.now(); } catch { DESKDOCK.data = null; } finally { DESKDOCK.busy = false; }
    return DESKDOCK.data;
  }
  // 顶部页面按钮：电脑上这个页面停靠成窗口并且正显示着（区域没收起、视图可见）也算打开（ae-fix13b）
  function deskPageDocked(pg) {
    const d = DESKDOCK.data; if (!d || !Array.isArray(d.containers)) return false;
    const partOn = (loc) => { const k = loc === "sidebar" ? "sidebar" : loc === "panel" ? "panel" : loc === "auxiliarybar" ? "auxiliarybar" : null; const pt = d.parts && d.parts.parts && k ? d.parts.parts[k] : null; return !pt || pt.visible !== false; };
    for (const c of d.containers) for (const v of c.views || []) if (/^allde\.pageDock\.\d+$/.test(v.id) && (v.name === pg.title || (pg.alt && pg.alt.includes(v.name))) && v.visible && partOn(c.location)) return true;
    return false;
  }
  // 按电脑上的布局排列：侧栏 / 面板 / 右侧栏里各放哪些窗口、顺序，跟电脑上 views.list 的容器位置一致
  async function dockFollowDesk(quiet) {
    const d = await loadDeskDock(true);
    if (!d || !Array.isArray(d.containers)) { if (!quiet) toast("读不到电脑上的布局"); return false; }
    const loc = { sidebar: "sidebar", panel: "panel", auxiliarybar: "aux" };
    const L = { v: 1, parts: { sidebar: [], panel: [], aux: [] }, active: Object.assign({}, DOCK.L.active), cells: [], floats: [], pages: [] };
    const byDesk = {}; for (const id of DOCK_IDS) byDesk[DOCK_ITEMS[id].desk] = id;
    const seen = new Set();
    for (const c of d.containers) {
      const id = byDesk[c.id] || (c.views || []).map((v) => byDesk[v.id]).find(Boolean); const p = loc[c.location];
      if (!id || !p || seen.has(id)) continue; seen.add(id); L.parts[p].push(id);
      if ((c.views || []).some((v) => v.visible)) L.active[p] = L.active[p] && L.parts[p].includes(L.active[p]) ? L.active[p] : id;
    }
    if (!seen.size) { if (!quiet) toast("电脑上的布局里没有可对应的窗口"); return false; }
    dockValid(L);
    DOCK.L = L; dockRender(L); dockSave();
    const pt = d.parts && d.parts.parts;
    if (pt) for (const [p, k] of [["sidebar", "sidebar"], ["panel", "panel"], ["aux", "auxiliarybar"]]) if (pt[k] && typeof pt[k].visible === "boolean" && L.parts[p].length) setPartHidden(p, !pt[k].visible);
    if (!quiet) status("已按电脑上的布局排列窗口");
    return true;
  }
  function resetLayout() {
    dockReset();
    for (const k of ["sizes", "order.panel-tabs", "order.aux-tabs", "order.activitybar"]) { try { localStorage.removeItem("ocwb." + k); } catch {} }
    location.reload();
  }
  function initTitlebar() {
    const mb = $("menubar"); mb.textContent = "";
    MENUS0().forEach((m, i) => {
      const b = el("div", "menubar-menu-button"); b.setAttribute("role", "menuitem"); b.tabIndex = i ? -1 : 0;
      b.appendChild(el("div", "menubar-menu-title", m.label));
      const openIt = () => { hideMenu(); const r = b.getBoundingClientRect(); showMenu(r.left, r.bottom, MENUS0()[i].items, b); MENU.open = b; b.classList.add("open"); };
      b.onmousedown = (e) => { e.preventDefault(); if (MENU.open === b) hideMenu(); else openIt(); };
      b.onmouseenter = () => { if (MENU.open && MENU.open !== b) openIt(); };
      if (PERMS.list && !permFilter([m]).length) b.style.display = "none";
      mb.appendChild(b);
    });
    const ul = $("page-toggles"); ul.textContent = "";
    for (const pg of PAGE_TOGGLES) {
      // webui-live-fix r3：和电脑上同一个命令（allde.pageToggle.<页面>）—— 点开 / 再点关；页面在电脑上打开，网页端同步出对应标签
      // hark-web-desktop：电脑画面（desktop）在网页端本地打开，按钮与协作等同排同款，仅在有查看电脑权限时显示
      const li = actionItem(pg.icon, pg.name === "tasks" ? "隐藏任务面板" : pg.title, () => {
        if (pg.name === "tasks") { const hide = !$("task-shelf-host").classList.contains("hidden"); $("task-shelf-host").classList.toggle("hidden", hide); store.set("taskShelf", !hide); syncTaskToggle(); }
        else if (pg.name === "desktop") toggleDesktopPage();
        else togglePage(pg);
      });
      li.classList.add("menu-entry"); li.dataset.pageItem = pg.name; li.firstChild.dataset.page = pg.name; if (pg.name === "tasks") li.firstChild.id = "toggle-tasks";
      ul.appendChild(li);
    }
    syncTaskToggle();
    $("manage").onclick = (e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); showMenu(r.right - 220, r.bottom + 2, [
      { label: "命令面板...", key: K("Ctrl+Shift+P"), run: commandPalette }, "-",
      { label: "设置", key: K("Ctrl+,"), run: () => openIdeTab("settings") },
      { label: "键盘快捷方式", key: K("Ctrl+K Ctrl+S"), run: () => openIdeTab("keybindings") }, "-",
      { label: "主题", run: () => openManagePanel("allde.manageThemes", "allde.themes", "主题", "symbol-color") },
      { label: "工具", run: () => openManagePanel("allde.manageTools", "allde.tools", "工具", "tools") },
      { label: "指令", run: () => openManagePanel("allde.manageCommands", "allde.commands", "指令", "symbol-keyword") },
      { label: "Skill", run: () => openManagePanel("allde.manageSkills", "allde.skills", "Skill", "book") },
      { label: "插件", run: () => openManagePanel("allde.managePlugins", "allde.plugins", "插件", "extensions") },
      { label: "子代理", run: () => openManagePanel("allde.manageSubagents", "allde.subagents", "子代理", "type-hierarchy-sub") },
      { label: "模型提供商", run: () => openManagePanel("allde.manageProviders", "allde.providers", "模型提供商", "server") },
      { label: "软件", run: () => openManagePanel("allde.manageSoftware", "allde.software", "软件", "package") }, "-",
      { close: true, label: "主侧边栏", key: K("Ctrl+B"), checked: !$("workbench").classList.contains("no-sidebar"), run: () => toggleSidebar() },
      { close: true, label: "面板", key: K("Ctrl+J"), checked: !$("center").classList.contains("no-panel"), run: () => togglePanel() },
      { close: true, label: "辅助侧边栏", key: K("Ctrl+Alt+B"), checked: !$("workbench").classList.contains("no-chat"), run: () => toggleChat() }], e.currentTarget); };
    $("ws-icon").onclick = () => toast("AllDe 网页端");
    const wl = $("watermark-list"); wl.textContent = "";
    for (const [label, keys] of [["显示所有命令", "Ctrl+Shift+P"], ["转到文件", "Ctrl+P"], ["在文件中查找", "Ctrl+Shift+F"], ["切换终端", "Ctrl+`"], ["切换聊天", "Ctrl+Alt+B"]]) {
      const entry = el("dl"); const dt = el("dt", "", label); const dd = el("dd");
      const kb = el("div", "monaco-keybinding"); K(keys).split("+").forEach((part, j) => { if (j) kb.appendChild(el("span", "monaco-keybinding-key-separator", "+")); kb.appendChild(el("span", "monaco-keybinding-key", part)); });
      dd.appendChild(kb); entry.append(dt, dd); wl.appendChild(entry);
    }
  }
  // 侧栏标题栏的按钮（随当前视图切换）
  function initSidebarActions() {
    const ul = $("sidebar-actions"); ul.textContent = "";
    const add = (view, icon, title, id) => { const li = actionItem(icon, title, () => {}); li.dataset.for = view; li.firstChild.id = id; ul.appendChild(li); };
    add("search", "refresh", "刷新", "search-refresh"); add("search", "collapse-all", "全部折叠", "search-collapse");
    add("git", "check", "提交 (Ctrl+Enter)", "git-commit-btn2"); add("git", "refresh", "刷新", "git-refresh");
    for (const a of ul.querySelectorAll(".action-label")) a.onclick = null;
    // 和电脑上一样，侧栏标题栏最右边是 "..."（视图和更多操作）
    const more = actionItem("toolbar-more", "视图和更多操作...", (e) => { const r = e.currentTarget.getBoundingClientRect(); showMenu(r.left, r.bottom + 2, [
      { close: true, label: "资源管理器", checked: S.view === "explorer", run: () => activityClick("explorer") }, { close: true, label: "搜索", checked: S.view === "search", run: () => activityClick("search") }, { close: true, label: "源代码管理", checked: S.view === "git", run: () => activityClick("git") }, "-",
      { label: "刷新", run: () => { if (S.view === "explorer") refreshExplorer(); else if (S.view === "git") refreshGit(); else searchSoon(0); } }, { label: "全部折叠", run: () => { S.ex.open.clear(); saveExOpen(); renderTree(); } }]); });
    more.dataset.for = "*"; ul.appendChild(more);
  }

  // ---------- boot ----------
  /* impl-remote-20261210: Web Locks 防睡眠（CursorWeb keepAwake 思路）。登录后一直持有一把共享锁：Edge/Chrome 不会让持锁的
     标签页进入睡眠/冻结，后台或锁屏回来时实时流、待确认提醒还在。浏览器不支持时只在状态栏提示里说明。退出登录时释放。 */
  const AWAKE = { release: null, asking: false, warned: false };
  function keepAwake(on) {
    if (!on) { const r = AWAKE.release; AWAKE.release = null; if (r) r(); return; }
    if (AWAKE.release || AWAKE.asking) return;
    if (!navigator.locks || typeof navigator.locks.request !== "function") {
      if (!AWAKE.warned) { AWAKE.warned = true; try { $("sb-remote").title = "网页端：这个浏览器不支持 Web Locks，标签页在后台可能被休眠（回来后会自动重连）"; } catch {} }
      return;
    }
    AWAKE.asking = true;
    navigator.locks.request("allde-web-remote-keepawake", { mode: "shared" }, () => new Promise((resolve) => { AWAKE.asking = false; AWAKE.release = resolve; })).catch(() => { AWAKE.asking = false; AWAKE.release = null; });
  }
  /* impl-remote-20261210: 「● 待你确认 N」胶囊：任何页面顶部都浮着，有工具确认/提问等你处理时出现，点一下直达那个对话的确认卡片 */
  function initPendingPill() {
    if ($("pending-pill")) return;
    const b = el("button", "oc-wr-pending-pill hidden"); b.id = "pending-pill"; b.type = "button";
    b.appendChild(el("span", "oc-wr-pending-dot")); b.appendChild(el("span", "oc-wr-pending-text", ""));
    b.onclick = openPending;
    $("main").appendChild(b);
    setInterval(() => { if (!document.hidden && !$("main").classList.contains("hidden") && !chatVisible()) refreshPending(); }, 8000);
  }
  function pendingTargets() {
    const here = chatVisible() ? S.chatKey : null;
    return [...S.pendingKeys].filter((k) => k && k !== here);
  }
  function updatePendingPill() {
    const b = $("pending-pill"); if (!b) return;
    const all = S.pendingKeys.size, others = pendingTargets();
    b.classList.toggle("hidden", !others.length);
    if (!others.length) return;
    b.querySelector(".oc-wr-pending-text").textContent = "待你确认 " + all;
    const titles = others.map((k) => (S.chats.find((c) => c.key === k) || {}).title || "对话").slice(0, 5);
    b.title = "有 " + all + " 个对话在等你确认：" + titles.join("、") + (others.length > titles.length ? "…" : "") + "（点击打开）";
  }
  function openPending() {
    const key = pendingTargets()[0] || [...S.pendingKeys][0];
    if (!key) { updatePendingPill(); return; }
    if (isPhone()) setMobile("chat"); else toggleChat(true);
    if (S.chatKey !== key) openChat(key);
    setTimeout(() => { const box = $("approvals"); if (box && box.childElementCount) box.scrollIntoView({ block: "nearest", behavior: motionOn() ? "smooth" : "auto" }); updatePendingPill(); }, 400);
  }
  /* impl-remote-20261210: 粘贴/发送前拦截像密钥、令牌的内容（含 Bridge 连接地址里的路由令牌），防止把它发进对话 */
  const SECRET_PATTERNS = [
    [/\/(?:mcp|healthz)\/[A-Za-z0-9_-]{16,}/, "Bridge 连接地址（含路由令牌）"],
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "私钥"],
    [/\bsk-(?:proj-|ant-[a-z0-9]+-)?[A-Za-z0-9_-]{20,}/, "API 密钥（sk-…）"],
    [/\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}/, "GitHub 令牌"],
    [/\bxox[abposr]-[A-Za-z0-9-]{10,}/, "Slack 令牌"],
    [/\bAKIA[0-9A-Z]{16}\b/, "AWS 访问密钥"],
    [/\bAIza[0-9A-Za-z_-]{35}/, "Google API 密钥"],
    [/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, "JWT 令牌"],
    [/\b(?:bearer|authorization)\s*[:=]?\s*[A-Za-z0-9._~+\/-]{24,}/i, "Authorization 令牌"],
    [/(?:api[_-]?key|secret|token|password|passwd|access[_-]?key|auth[_-]?token)\s*["']?\s*[:=]\s*["']?[A-Za-z0-9._~+\/-]{16,}/i, "密钥/令牌赋值"]
  ];
  function secretKind(text) { const t = String(text || ""); for (const [re, label] of SECRET_PATTERNS) if (re.test(t)) return label; return ""; }
  function showLogin() {
    keepAwake(false);
    S.me = null;
    PERMS.list = null;
    modelListRevision++;
    S.models = [];
    S.modelSel = "";
    window.OcModelPicker?.close();
    stopStream();
    if (S.tabs.some((t) => t.id === "ide:desktop")) closeTab("ide:desktop", true);
    for (const t of TERM.list) { detachTerminal(t); clearTimeout(t.timer); clearTimeout(t.rt); t.wrap.remove(); }
    TERM.list.length = 0; TERM.active = null;
    if (wired) TERM.renderSelect();
    clearTimeout(DBG.timer); clearTimeout(PANEL.timer);
    $("boot-retry")?.classList.add("hidden");
    $("app").classList.remove("booting");
    $("main").classList.add("hidden");
    $("login").classList.remove("hidden");
    setTimeout(() => $("login-password").focus(), 50);
  }
  function showMain() {
    $("app").classList.remove("booting");
    $("login").classList.add("hidden");
    $("main").classList.remove("hidden");
    keepAwake(true);
  }
  async function logout() { try { await api("logout", { method: "POST" }); } catch {} showLogin(); }
  let wired = false;
  function wireOnce() {
    if (wired) return; wired = true;
    initSidebarActions(); initLayout(); initExplorer(); initSearch(); initGit(); initPanel(); initChat(); initQuick(); initTitlebar(); dockInit();
    initPendingPill();
    for (const b of document.querySelectorAll("#activitybar .action-item[data-view]")) b.onclick = () => activityClick(b.dataset.view);
    for (const b of document.querySelectorAll("#mobilebar .action-item")) b.onclick = () => setMobile(b.dataset.m);
    $("logout").onclick = (e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); showMenu(r.right - 220, r.bottom + 2, [{ label: "网页端已登录" + (S.me && S.me.workspaceName ? "（" + S.me.workspaceName + "）" : ""), disabled: true, run: () => {} }, "-", { label: "退出网页端登录", run: async () => { if (await wrConfirm("退出网页端登录？")) logout(); } }], e.currentTarget); };
    initDebugConsole();
    for (const id of ["outline-pane", "timeline-pane"]) { const pane = $(id), h = pane.querySelector(".pane-header"); h.onclick = () => { const open = !pane.classList.contains("expanded"); pane.classList.toggle("expanded", open); pane.classList.toggle("collapsed", !open); h.classList.toggle("expanded", open); h.setAttribute("aria-expanded", open ? "true" : "false"); h.firstElementChild.className = "codicon codicon-view-pane-container-" + (open ? "expanded" : "collapsed"); }; }
    $("sb-problems").onclick = () => { togglePanel(true); showPanel("problems"); };
    $("sb-ai").onclick = () => toast("请在电脑上查看 AI 调度详情");

    $("sb-tabai").onclick = () => runDeskCmd({ id: "allde.inlineAi.toggleTab", title: "开关 AI Tab 补全" });
    $("sb-bell").onclick = () => { togglePanel(true); showPanel("output"); };
    if (store.get("taskShelf", true) === false) $("task-shelf-host").classList.add("hidden");
    showAux("chat");
    setInterval(() => { if (!document.hidden && !$("main").classList.contains("hidden")) loadWorkbench(); }, 5000);
    window.addEventListener("blur", () => $("titlebar").classList.add("inactive"));
    window.addEventListener("focus", () => $("titlebar").classList.remove("inactive"));
    applyMotion(); matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => applyMotion());
    $("sb-pos").onclick = gotoLine;
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("contextmenu", onContextMenu);
    mq.addEventListener("change", () => { if (isPhone()) setMobile(S.mobile || "explorer"); else { showView(S.view, true); if (!$("workbench").classList.contains("no-chat")) onChatShown(); } requestAnimationFrame(() => TERM.fitAll()); });
    window.addEventListener("beforeunload", (e) => { if (S.tabs.some((t) => t.dirty)) { e.preventDefault(); e.returnValue = ""; } });
    document.addEventListener("visibilitychange", () => {
      syncTerminalStream();
      if (document.hidden || !S.me || $("main").classList.contains("hidden")) return;
      if (chatVisible()) loadChats();
      reconnectNow(); promptLoop(); pollDebug(true);
      if (PANEL.which === "output" && dockVisible("output")) pollOutput();
    });
    window.addEventListener("online", () => reconnectNow());
    window.addEventListener("offline", () => { if (S.chatKey) setConn("off"); });
    window.addEventListener("pageshow", (e) => { if (e.persisted) reconnectNow(); });
  }
  async function boot() {
    try {
      const me = await api("me");
      if (!me.ok || !Array.isArray(me.perms)) throw new Error("未收到有效的登录状态，请重新连接。");
      wireOnce();
      S.me = me;
      applyPerms(me.perms);
      if (me.account) document.title = me.account + " — " + document.title;
      if (me.workspaceName) { $("explorer-root-name").textContent = me.workspaceName; document.title = me.workspaceName + " — AllDe 网页端"; }
      S.temporary = me.temporary === true; S.platform = me.platform || "";
      $("main").classList.toggle("oc-wr-nofolder", S.temporary); S.local = me.local === true;
      // 并行启动样式、主题、工作区、工作台状态与对话列表加载，避免串行瀑布阻塞首屏
      const vendorCssP = loadVendorCss();
      const themeP = loadTheme().then(() => { renderTree(); renderTabs(); });
      const rootsP = permHas("files.read") ? loadRoots().catch((e) => { if (e.status !== 403) fail(e); }) : Promise.resolve();
      const wbP = loadWorkbench(true);
      await Promise.race([vendorCssP, new Promise((r) => setTimeout(r, 1500))]);
      if (S.me !== me) return;
      showMain();
      permLayout();
      if (isPhone()) setMobile(permHas("files.read") ? "explorer" : permHas("chat.view") ? "chat" : "terminal");
      renderTaskShelf();
      if (!S.chatKey) { renderChatEmpty(); if (permHas("chat.view")) loadCtl(); }
      if (chatVisible()) onChatShown();
      // applyPerms loads the catalog on grant; reopen also revalidates it.
      if (permHas("terminal")) loadTerminals();
      pollDebug(true); promptLoop();
      if (permHas("terminal")) showPanel(DOCK.shown && DOCK.shown.parts.panel.length ? DOCK.shown.active.panel || DOCK.shown.parts.panel[0] : "terminal");
      await rootsP;
      if (S.me !== me) return;
      showView(permHas("files.read") || !permHas("ide.run") ? S.view : "run", true);
      if (permHas("files.read")) {
        if (S.view !== "git") refreshGit();
        Promise.resolve().then(() => refreshExplorer()).catch(permSkip);
      }
      restoreTabs();
      void themeP; void wbP;
    } catch (e) {
      showLogin();
      if (e.status !== 401) { $("login-error").textContent = e.message; $("boot-retry")?.classList.remove("hidden"); }
    }
  }
  $("boot-retry")?.addEventListener("click", () => location.reload());
  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("login-submit"), err = $("login-error");
    btn.disabled = true; err.textContent = "";
    try { await api("login", { method: "POST", body: { password: $("login-password").value } }); $("login-password").value = ""; await boot(); }
    catch (x) { err.textContent = x.message; }
    finally { btn.disabled = false; }
  });
  function wrDialog(opts) {
    return new Promise((resolve) => {
      const backdrop = el("div", "ad-wr-modal-backdrop");
      const box = el("div", "ad-wr-modal");
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-modal", "true");
      box.appendChild(el("p", "ad-wr-modal-msg", String(opts.message || "")));
      let input = null;
      if (opts.prompt) {
        input = el("input", "ad-wr-modal-input");
        input.type = "text";
        input.value = opts.defaultValue != null ? String(opts.defaultValue) : "";
        box.appendChild(input);
      }
      const actions = el("div", "ad-wr-modal-actions");
      const cancelBtn = el("button", "ad-wr-modal-btn", opts.cancelLabel || "取消");
      cancelBtn.type = "button";
      const okBtn = el("button", "ad-wr-modal-btn primary", opts.okLabel || "确定");
      okBtn.type = "button";
      actions.append(cancelBtn, okBtn);
      box.appendChild(actions);
      backdrop.appendChild(box);
      const done = (val) => {
        document.removeEventListener("keydown", onKey, true);
        backdrop.remove();
        resolve(val);
      };
      const onKey = (ev) => {
        if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); done(opts.prompt ? null : false); }
        else if (ev.key === "Enter") { ev.preventDefault(); ev.stopPropagation(); done(opts.prompt ? input.value : true); }
      };
      cancelBtn.onclick = () => done(opts.prompt ? null : false);
      okBtn.onclick = () => done(opts.prompt ? input.value : true);
      backdrop.addEventListener("mousedown", (ev) => { if (ev.target === backdrop) done(opts.prompt ? null : false); });
      document.addEventListener("keydown", onKey, true);
      document.body.appendChild(backdrop);
      if (input) { input.focus(); input.select(); } else okBtn.focus();
    });
  }
  function wrConfirm(message) { return wrDialog({ message, prompt: false }); }
  function wrPrompt(message, defaultValue) { return wrDialog({ message, prompt: true, defaultValue }); }
  (function installWrTooltips() {
    let tipEl = null, activeEl = null, pendingHit = null, showTimer = 0, watchTimer = 0, lx = 0, ly = 0, lastMoveAt = 0;
    const observedRoots = new WeakSet();
    const hide = () => {
      if (showTimer) { clearTimeout(showTimer); showTimer = 0; }
      if (watchTimer) { clearInterval(watchTimer); watchTimer = 0; }
      pendingHit = null; activeEl = null;
      if (tipEl) {
        tipEl.classList.remove("is-visible");
        try { if (typeof tipEl.hidePopover === "function" && tipEl.matches(":popover-open")) tipEl.hidePopover(); } catch {}
      }
    };
    const isOccluded = (hit) => {
      try { if (document.querySelector("select:open")) return true; } catch {}
      try {
        for (const pop of document.querySelectorAll("#ctxmenu:not(.hidden), .oc-mp, .oc-themed-select-menu, .ad-wr-modal-backdrop, :popover-open:not(.ad-wr-tip)")) {
          if (pop.offsetWidth > 2 && pop.offsetHeight > 2) {
            const cs = getComputedStyle(pop);
            if (cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.05) {
              if (!hit || !pop.contains(hit)) return true;
            }
          }
        }
      } catch {}
      return false;
    };
    const dismiss = () => { lastMoveAt = 0; hide(); };
    const isSvgTitle = (n) => !!n && n.nodeType === 1 && String(n.tagName || "").toLowerCase() === "title" && (n.namespaceURI === "http://www.w3.org/2000/svg" || (typeof n.closest === "function" && !!n.closest("svg")));
    const stripSvgTitle = (tNode) => {
      if (!isSvgTitle(tNode)) return "";
      const txt = String(tNode.textContent || "").trim();
      const parent = tNode.parentElement;
      try { tNode.remove(); } catch {}
      if (parent && txt) {
        parent.setAttribute("data-ad-tip", txt);
        if (!parent.hasAttribute("aria-label")) parent.setAttribute("aria-label", txt);
      }
      return txt;
    };
    const strip = (hit) => {
      if (!hit || typeof hit.hasAttribute !== "function") return "";
      const tg = String(hit.tagName || "").toLowerCase();
      if (tg === "title") return isSvgTitle(hit) ? stripSvgTitle(hit) : "";
      if (tg === "style" || tg === "script") return "";
      if (tg === "iframe" || tg === "webview") {
        if (hit.hasAttribute("title")) {
          const t = String(hit.getAttribute("title") || "").trim();
          if (t && !hit.hasAttribute("aria-label")) hit.setAttribute("aria-label", t);
          hit.removeAttribute("title");
        }
        return "";
      }
      if (hit.hasAttribute("title")) {
        const txt = String(hit.getAttribute("title") || "").trim();
        hit.removeAttribute("title");
        if (!txt) { hit.removeAttribute("data-ad-tip"); return ""; }
        hit.setAttribute("data-ad-tip", txt);
        if (!hit.hasAttribute("aria-label") && !String(hit.textContent || "").trim()) hit.setAttribute("aria-label", txt);
        return txt;
      }
      return String(hit.getAttribute("data-ad-tip") || "").trim();
    };
    const pendingNodes = new Set();
    let sanitizeRaf = 0;
    const flushPendingSanitize = () => {
      sanitizeRaf = 0;
      if (!pendingNodes.size) return;
      const batch = [];
      for (const node of pendingNodes) {
        if (!node || !node.isConnected) continue;
        let covered = false;
        for (let p = node.parentElement; p; p = p.parentElement) {
          if (pendingNodes.has(p)) { covered = true; break; }
        }
        if (!covered) batch.push(node);
      }
      pendingNodes.clear();
      for (const node of batch) sanitize(node);
    };
    const queueSanitize = (node) => {
      if (!node || node.nodeType !== 1) return;
      pendingNodes.add(node);
      if (!sanitizeRaf) {
        sanitizeRaf = typeof requestAnimationFrame === "function"
          ? requestAnimationFrame(flushPendingSanitize)
          : setTimeout(flushPendingSanitize, 16);
      }
    };
    const observeRoot = (root) => {
      if (!root || observedRoots.has(root)) return;
      observedRoots.add(root);
      sanitize(root);
      if (typeof MutationObserver === "function") {
        const mut = new MutationObserver((records) => {
          for (const m of records) {
            if (m.type === "attributes" && m.target && m.target.nodeType === 1 && m.target.hasAttribute?.("title")) {
              const nx = strip(m.target);
              if (m.target === activeEl) {
                if (nx && tipEl?.classList.contains("is-visible")) placeTip(m.target, nx);
                else if (!nx) hide();
              }
            }
          }
        });
        try { mut.observe(root, { subtree: true, attributes: true, attributeFilter: ["title"] }); } catch {}
      }
    };
    const sanitize = (root) => {
      if (!root || (root.nodeType !== 1 && root.nodeType !== 11)) return;
      try {
        if (root.nodeType === 1) {
          if (isSvgTitle(root)) { stripSvgTitle(root); return; }
          if (root.hasAttribute?.("title")) strip(root);
          if (root.shadowRoot) observeRoot(root.shadowRoot);
          if (!root.firstElementChild) return;
        }
        if (typeof root.querySelectorAll === "function") {
          for (const n of root.querySelectorAll("[title], title")) {
            if (isSvgTitle(n)) stripSvgTitle(n);
            else if (n.hasAttribute?.("title")) strip(n);
          }
        }
      } catch {}
    };
    observeRoot(document.documentElement);
    let lastAnchorLeft = 0, lastAnchorTop = 0;
    const placeTip = (hit, s) => {
      if (!document.body || !hit.isConnected || !s || document.visibilityState === "hidden" || isOccluded(hit)) { hide(); return; }
      const r = hit.getBoundingClientRect();
      if (r.width <= 0 && r.height <= 0) { hide(); return; }
      lastAnchorLeft = r.left;
      lastAnchorTop = r.top;
      if (!tipEl) {
        tipEl = document.createElement("div");
        tipEl.className = "ad-wr-tip";
        tipEl.setAttribute("role", "tooltip");
        try { tipEl.setAttribute("popover", "manual"); } catch {}
        document.body.appendChild(tipEl);
      }
      try {
        if (typeof tipEl.hidePopover === "function" && tipEl.matches(":popover-open")) tipEl.hidePopover();
        if (typeof tipEl.showPopover === "function") tipEl.showPopover();
      } catch {}
      tipEl.textContent = s;
      tipEl.style.left = "0px"; tipEl.style.top = "0px";
      const tw = tipEl.offsetWidth || 150, th = tipEl.offsetHeight || 26;
      const cw = document.documentElement?.clientWidth || 0;
      const ch = document.documentElement?.clientHeight || 0;
      const vw = cw > 0 ? Math.min(window.innerWidth || cw, cw) : (window.innerWidth || 800);
      const vh = ch > 0 ? Math.min(window.innerHeight || ch, ch) : (window.innerHeight || 600);
      const ax = r.width > 240 && lx >= r.left && lx <= r.right ? lx : r.left + r.width / 2;
      const left = Math.max(8, Math.min(Math.round(ax - tw / 2), vw - tw - 8));
      const tall = r.height > 120 && ly >= r.top && ly <= r.bottom;
      let top = tall ? Math.round(ly + 14) : Math.round(r.bottom + 6);
      if (top + th + 8 > vh) {
        const alt = tall ? Math.round(ly - th - 10) : Math.round(r.top - th - 6);
        top = alt >= 6 ? alt : Math.max(8, Math.min(top, vh - th - 8));
      } else {
        top = Math.max(8, Math.min(top, vh - th - 8));
      }
      tipEl.style.left = left + "px"; tipEl.style.top = top + "px";
      tipEl.classList.add("is-visible");
      if (!watchTimer) {
        watchTimer = setInterval(() => {
          if (!activeEl || !activeEl.isConnected || document.visibilityState === "hidden" || isOccluded(activeEl)) { hide(); return; }
          const cr = activeEl.getBoundingClientRect();
          if (cr.width <= 0 && cr.height <= 0) { hide(); return; }
          if (Math.abs(cr.left - lastAnchorLeft) > 4 || Math.abs(cr.top - lastAnchorTop) > 4) {
            const curText = String(activeEl.getAttribute("data-ad-tip") || "").trim();
            if (curText) placeTip(activeEl, curText);
            else hide();
          }
        }, 220);
      }
    };
    const arm = (hit) => {
      const txt = strip(hit);
      if (!txt) return;
      activeEl = hit;
      showTimer = setTimeout(() => {
        showTimer = 0;
        if (activeEl !== hit) return;
        const s = String(hit.getAttribute("data-ad-tip") || txt).trim();
        if (s) placeTip(hit, s);
      }, 260);
    };
    document.addEventListener("pointermove", (ev) => {
      lx = ev.clientX; ly = ev.clientY; lastMoveAt = Date.now();
      if (pendingHit && ev.buttons === 0) { const h = pendingHit; pendingHit = null; if (h.isConnected && !activeEl) arm(h); }
    }, { capture: true, passive: true });
    document.addEventListener("pointerover", (ev) => {
      if (ev.buttons !== 0) { hide(); return; }
      let hit = null;
      const path = typeof ev.composedPath === "function" ? ev.composedPath() : null;
      if (path) {
        for (const n of path) {
          if (!n || n === document || n === window || n === document.documentElement || n === document.body) break;
          if (n.nodeType === 11 && n.host) { observeRoot(n); continue; }
          if (n.nodeType === 1) {
            if (n.namespaceURI === "http://www.w3.org/2000/svg") {
              for (let ch = n.firstElementChild; ch;) { const nx = ch.nextElementSibling; if (isSvgTitle(ch)) stripSvgTitle(ch); ch = nx; }
            }
            if (typeof n.hasAttribute === "function" && (n.hasAttribute("title") || n.hasAttribute("data-ad-tip"))) { hit = n; break; }
          }
        }
      } else {
        hit = ev.target && ev.target.closest ? ev.target.closest("[title], [data-ad-tip]") : null;
      }
      if (!hit || hit === document.documentElement || hit === document.body) { if (activeEl || pendingHit) hide(); return; }
      const tg = String(hit.tagName || "").toLowerCase();
      if (tg === "iframe" || tg === "title") return;
      if (hit === activeEl) return;
      hide();
      const txt = strip(hit);
      if (!txt) return;
      lx = ev.clientX; ly = ev.clientY;
      if (!lastMoveAt || Date.now() - lastMoveAt > 800) { pendingHit = hit; return; }
      arm(hit);
    }, { capture: true, passive: true });
    document.addEventListener("pointerout", (ev) => {
      const rel = ev.relatedTarget;
      if (pendingHit && (!rel || !pendingHit.contains || !pendingHit.contains(rel))) pendingHit = null;
      if (!activeEl) return;
      if (rel && activeEl.contains && activeEl.contains(rel)) return;
      hide();
    }, { capture: true, passive: true });
    for (const evt of ["pointerdown", "pointerup", "click", "keydown", "contextmenu"]) document.addEventListener(evt, dismiss, { capture: true, passive: true });
    for (const evt of ["wheel", "scroll"]) document.addEventListener(evt, hide, { capture: true, passive: true });
    document.addEventListener("visibilitychange", dismiss, { passive: true });
    window.addEventListener("blur", dismiss, { passive: true });
    window.addEventListener("resize", hide, { passive: true });
  })();
  boot();
  // PWA：service worker 只在 https（隧道）或本机地址下注册；只缓存静态外壳
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "127.0.0.1" || location.hostname === "localhost")) {
    window.addEventListener("load", () => { navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(() => {}); });
  }
})();
