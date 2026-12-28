// AllDe 悬浮对话面板（floatball-20261125，fb-redo-20261126 精简重做）。页面由扩展 floatball.mjs 提供，窗口由主进程 allde-floatball.mjs 管理。
// window.ocfb（预加载脚本）= 截图 / 剪贴板 / 隐藏面板 / 打开主窗口；/fb/api/* = 发消息、读回复、审批（复用电脑上的聊天）。
(() => {
  "use strict";
  // Same document and renderer in the viewer, with a per-frame host instead of
  // Electron. Never inherit a native token, opener, draft or session key.
  const embedded = location.hash === "#viewer";
  const viewer = embedded && window.frameElement?.alldeConversation?.(window);
  if (embedded && !viewer) return;
  const q = new URLSearchParams(embedded ? "" : location.search);
  const T = embedded ? "" : q.get("t") || sessionStorage.getItem("ocfbT") || "";
  if (q.get("t")) { sessionStorage.setItem("ocfbT", T); history.replaceState(null, "", location.pathname); }
  const fb = viewer || window.ocfb || null;
  const draftId = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, "0")).join("");
  const $ = (id) => document.getElementById(id);
  const IC = { add: "\uea60", folder: "\uea83", folderOpened: "\ueaf7", rootFolder: "\ueaf7", goToFile: "\uea94", files: "\ueaf0", selection: "\ueb85", terminal: "\uea85", symbol: "\ueb5b", symMethod: "\uea8c", check: "\ueab2", error: "\uea87", warning: "\uea6c", loading: "\ueb19", file: "\uea7b", media: "\ueaea", close: "\uea76", sparkle: "\uec4f", send: "\uec0f", stop: "\uead7", text: "\uea93", think: "\uec10", edit: "\uea73", chevron: "\ueab4" };
  const VI = {
    bot: '<span class="vi"><svg viewBox="0 0 18 18"><path d="M6.4 5.5L3 9l3.4 3.5M11.6 5.5L15 9l-3.4 3.5"/><path d="M10.1 4.6L7.9 13.4"/></svg></span>',
    chevR: '<svg class="chev-s" viewBox="0 0 16 16"><path d="M6 4.2L9.8 8 6 11.8"/></svg>',
    think: '<span class="vi"><svg viewBox="0 0 16 16"><circle cx="8" cy="6.6" r="4"/><path d="M6.3 12.2h3.4M6.9 14h2.2"/></svg></span>',
    check: '<span class="vi ok"><svg viewBox="0 0 16 16"><path d="M3.3 8.4l3 3 6.4-6.6"/></svg></span>',
    checkRaw: '<svg viewBox="0 0 16 16"><path d="M3.3 8.4l3 3 6.4-6.6"/></svg>',
    error: '<span class="vi bad"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.8"/><path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"/></svg></span>',
    warn: '<span class="vi"><svg viewBox="0 0 16 16"><path d="M8 2.4l6 10.8H2z"/><path d="M8 6.4v3.1M8 11.5h.01"/></svg></span>',
    spin: '<span class="vi"><svg class="spin" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.6" stroke-opacity=".26"/><path d="M8 2.4a5.6 5.6 0 0 1 5.6 5.6"/></svg></span>',
    edit: '<span class="vi"><svg viewBox="0 0 16 16"><path d="M11.4 2.6l2 2-7.8 7.8-2.8.8.8-2.8z"/></svg></span>',
    copy: '<svg viewBox="0 0 16 16"><rect x="5.2" y="5.2" width="8" height="8" rx="1.2"/><path d="M3.6 10.8H3a1.2 1.2 0 0 1-1.2-1.2V3A1.2 1.2 0 0 1 3 1.8h6.6A1.2 1.2 0 0 1 10.8 3v.6"/></svg><span>复制</span>',
    copied: '<svg viewBox="0 0 16 16"><path d="M3.3 8.4l3 3 6.4-6.6"/></svg><span>已复制</span>',
    close: '<svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
    send: '<svg viewBox="0 0 16 16"><path d="M8 12.6V3.6M4.3 7.2L8 3.5l3.7 3.7"/></svg>',
    stop: '<svg viewBox="0 0 16 16"><rect x="4.3" y="4.3" width="7.4" height="7.4" rx="1.2" fill="currentColor" stroke="none"/></svg>',
    sendSpin: '<svg class="spin" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.6" stroke-opacity=".26"/><path d="M8 2.4a5.6 5.6 0 0 1 5.6 5.6"/></svg>',
    chat: '<svg class="m-ic" viewBox="0 0 16 16"><path d="M2.5 3.2h11a1 1 0 0 1 1 1v6.4a1 1 0 0 1-1 1H6.6L3.4 14v-2.4H2.5a1 1 0 0 1-1-1V4.2a1 1 0 0 1 1-1z"/></svg>',
    search: '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.3"/><path d="M10.3 10.3l3.2 3.2"/></svg>',
    sliders: '<svg viewBox="0 0 16 16"><path d="M2.4 4.5h11.2M2.4 8h11.2M2.4 11.5h11.2"/><circle cx="5.6" cy="4.5" r="1.35" fill="var(--surface)"/><circle cx="10.4" cy="8" r="1.35" fill="var(--surface)"/><circle cx="6.6" cy="11.5" r="1.35" fill="var(--surface)"/></svg>',
    chevSub: '<svg viewBox="0 0 16 16"><path d="M6.2 4.2L10 8l-3.8 3.8"/></svg>'
  };
  const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function showPopEl(node) {
    if (!node) return;
    clearTimeout(node.__leaveT);
    node.classList.remove("hidden", "pop-leave");
  }
  function hidePopEl(node) {
    if (!node || node.classList.contains("hidden") || node.classList.contains("pop-leave")) return;
    clearTimeout(node.__leaveT);
    node.classList.add("pop-leave");
    node.__leaveT = setTimeout(() => {
      node.classList.remove("pop-leave");
      node.classList.add("hidden");
    }, reduceMotion() ? 0 : 125);
  }
  function isPopOpen(node) {
    return !!node && !node.classList.contains("hidden") && !node.classList.contains("pop-leave");
  }
  function removePopEl(node) {
    if (!node || node.__leaving) return;
    node.__leaving = true;
    node.classList.add("pop-leave");
    setTimeout(() => { try { node.remove(); } catch {} }, reduceMotion() ? 0 : 125);
  }
  const IMG_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;
  const S = {
    key: "",
    chat: null, running: false, sig: "", approvals: [], desktopPrompts: [], controlPrompts: [], sessionResource: "",
    atts: [], st: null,
    sending: false, connFails: 0, timer: 0, visible: true, scrolledUp: false
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

  // ---------- 接口 ----------
  async function api(path, body) {
    if (viewer) return viewer.api(path, body);
    let r;
    try {
      r = await fetch(path, { method: body ? "POST" : "GET", headers: { "x-ocfb-token": T, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    } catch (e) { connFailed(); const x = new Error("与 AllDe 的连接断开了，正在重连…"); x.conn = true; throw x; }
    let j = {};
    try { j = await r.json(); } catch {}
    if (r.status === 403 && /令牌/.test(j.error || "")) { connFailed(true); }
    if (!r.ok) { const x = new Error(j.error || ("请求失败（" + r.status + "）")); x.status = r.status; throw x; }
    S.connFails = 0;
    if (S.bannerConn) { S.bannerConn = false; banner(""); }
    return j;
  }
  function connFailed(hard) {
    S.connFails++;
    if (!S.bannerConn) { S.bannerConn = true; banner("warn", "与 AllDe 的连接断开了（AllDe 可能在重启或重载窗口），正在重连…"); }
    if ((hard || S.connFails >= 3) && fb) { S.connFails = 0; fb.reconnect(); }
  }

  // ---------- 提示 ----------
  function __ocArenaToast(el,msg,forceErr){if(!el)return;const s=String(msg??"").trim();if(!s){clearTimeout(el.__atT);el.classList.remove("show","is-wrap");el.replaceChildren();el.hidden=true;el.classList.add("hidden");return;}const neg=/(?:无|零|没有|未发现|0\s*个?)\s*(?:错误|异常|失败|告警|警告)|\b(?:no|zero|0|without)\s+(?:errors?|failures?|exceptions?|warnings?)\b/gi;const cl=s.replace(neg," ");let k="info";if(forceErr)k="error";else if(!/成功|失败|已完成|错误|超时|出错|无法|未能|已取消|已停止|已结束|已保存|已复制|已删除|已恢复/.test(cl)&&(/^(?:正在|等待|请稍候|稍候|准备)/.test(s)||/加载中|下载中|处理中|登录中|验证中|同步中|扫描中|测试中|重试中|限流中|请稍候/.test(s)||/(?:\.\.\.|…)$/.test(s)))k="spinner";else if(/失败|错误|无法|不能|异常|出错|超时|被拒|无效|损坏|\b(?:failed|failure|error|exception|invalid|denied|timeout)\b/i.test(cl))k="error";else if(/成功|已完成|完成|已保存|已复制|已更新|已应用|已连接|已创建|已删除|已导出|已导入|已同步|已添加|已移除|已启用|已禁用|已开启|已关闭|已恢复|已发送|已清理|\b(?:saved|copied|completed|succeeded|updated|created|deleted|done)\b/i.test(s))k="success";else if(/注意|警告|限流|受限|跳过|未找到|未配置|缺少|先填|\b(?:warning|warn|skipped|deprecated|missing)\b/i.test(cl))k="warning";const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 16 16");const mk=(t,a)=>{const n=document.createElementNS(ns,t);for(const[x,y]of Object.entries(a))n.setAttribute(x,String(y));svg.appendChild(n);};const tk="color-mix(in srgb,var(--vscode-foreground,var(--fg,currentColor)) 18%,transparent)",ac="var(--vscode-progressBar-background,var(--vscode-notificationsInfoIcon-foreground,var(--vscode-textLink-foreground,var(--focus,#0078d4))))",bg="var(--vscode-notifications-background,var(--menu,var(--widget-bg,#ffffff)))";if(k==="spinner"){svg.classList.add("is-spin");mk("circle",{cx:8,cy:8,r:6.5,fill:"none",stroke:tk,"stroke-width":2});mk("circle",{cx:8,cy:8,r:6.5,fill:"none",stroke:ac,"stroke-width":2,"stroke-linecap":"round","stroke-dasharray":"10.2 40.84"});}else{mk("circle",{cx:8,cy:8,r:8,fill:k==="success"?"var(--vscode-testing-iconPassed,var(--ok,#3fb950))":k==="error"?"var(--vscode-notificationsErrorIcon-foreground,var(--vscode-errorForeground,var(--err,#f14c4c)))":k==="warning"?"var(--vscode-notificationsWarningIcon-foreground,var(--vscode-editorWarning-foreground,var(--warn,#cca700)))":ac});if(k==="success")mk("path",{d:"M4.5 8.3L7 10.85L11.65 5.45",fill:"none",stroke:bg,"stroke-width":1.85,"stroke-linecap":"round","stroke-linejoin":"round"});else if(k==="error")mk("path",{d:"M5.35 5.35L10.65 10.65M10.65 5.35L5.35 10.65",fill:"none",stroke:bg,"stroke-width":1.85,"stroke-linecap":"round"});else if(k==="warning"){mk("path",{d:"M8 4.35L8 8.75",fill:"none",stroke:bg,"stroke-width":1.9,"stroke-linecap":"round"});mk("circle",{cx:8,cy:11.55,r:1.08,fill:bg});}else{mk("circle",{cx:8,cy:4.65,r:1.08,fill:bg});mk("path",{d:"M8 7.45L8 11.65",fill:"none",stroke:bg,"stroke-width":1.85,"stroke-linecap":"round"});}}const ic=document.createElement("span");ic.className="oc-at-ic";ic.setAttribute("aria-hidden","true");ic.appendChild(svg);const tx=document.createElement("span");tx.className="oc-at-tx";tx.textContent=s;el.replaceChildren(ic,tx);el.classList.add("oc-at-pill");el.classList.remove("hidden","error","err","tc-out","is-wrap");el.hidden=false;void el.offsetWidth;el.classList.add("show");requestAnimationFrame(()=>{const ov=tx.scrollWidth>tx.clientWidth+1;tx.classList.toggle("is-faded",ov);el.classList.toggle("is-wrap",tx.scrollWidth>Math.max(120,window.innerWidth-76));});const life=k==="error"?6500:k==="warning"?5500:k==="spinner"?8000:3800;const hide=()=>{clearTimeout(el.__atT);el.classList.remove("show");el.__atT=setTimeout(()=>{if(!el.classList.contains("show")){el.replaceChildren();el.hidden=true;el.classList.add("hidden");}},180);};const arm=(ms)=>{clearTimeout(el.__atT);el.__atRem=ms;el.__atAt=Date.now();el.__atT=setTimeout(()=>{if(!el.__atHov)hide();},ms);};if(!el.__atBound){el.__atBound=true;el.addEventListener("mouseenter",()=>{el.__atHov=true;if(el.__atT){el.__atRem=Math.max(1200,(el.__atRem||1200)-(Date.now()-(el.__atAt||Date.now())));clearTimeout(el.__atT);}});el.addEventListener("mouseleave",()=>{el.__atHov=false;if(el.classList.contains("show"))arm(1200);});el.addEventListener("click",hide);}if(!el.__atHov)arm(life);}
  function toast(msg, err) { __ocArenaToast($("toast"), msg, !!err); }
  function banner(kind, html, actions) {
    const b = $("banner");
    if (!kind) { b.className = "hidden"; b.innerHTML = ""; return; }
    b.className = "";
    b.innerHTML = `<div class="note ${kind === "err" ? "err" : "warn"}">${kind === "err" ? VI.error : VI.warn}<div style="flex:1"><div>${html}</div><div class="btns" style="display:flex;gap:6px;margin-top:4px"></div></div></div>`;
    const bt = b.querySelector(".btns");
    for (const a of actions || []) { const x = el("button", "btn sec", esc(a.label)); x.onclick = a.run; bt.appendChild(x); }
    if (!(actions || []).length) bt.remove();
  }

  // ---------- Markdown（只做聊天里常见的写法；全部先转义） ----------
  function inline(src) {
    const codes = [];
    let s = String(src).replace(/`([^`\n]+)`/g, (_, c) => { codes.push(c); return "\u0000" + (codes.length - 1) + "\u0000"; });
    s = esc(s);
    s = s.replace(/\[([^\]\n]+)\]\(((?:https?|file|vscode):[^)\s]+)\)/g, (_, t, u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`);
    s = s.replace(/(^|[\s(（])(https?:\/\/[^\s<>()（）]+[^\s<>()（）.,;:!?。，；：！？])/g, (_, p, u) => `${p}<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?!\*)/g, "$1<em>$2</em>");
    s = s.replace(/(^|[^_\w/="'.:-])_([^_\s][^_\n]*?)_(?![_\w/])/g, "$1<em>$2</em>");
    s = s.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[+i])}</code>`);
  }
  const cjk = /[\u3000-\u9fff\uff00-\uffef]/;
  function joinLines(lines) { let out = ""; for (const l of lines) { const t = l.trim(); if (!out) out = t; else out += (cjk.test(out.slice(-1)) && cjk.test(t[0] || "") ? "" : " ") + t; } return out; }
  function md(src) {
    const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n");
    const out = [];
    let i = 0;
    const isBlockStart = (l) => /^\s*(```|~~~)/.test(l) || /^#{1,6}\s/.test(l) || /^\s*([-*+]|\d+[.)])\s+/.test(l) || /^\s*>/.test(l) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(l);
    while (i < lines.length) {
      const l = lines[i];
      const fence = l.match(/^\s*(```+|~~~+)\s*([\w+#.\-]*)/);
      if (fence) {
        const f = fence[1], buf = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(f)) buf.push(lines[i++]);
        i++;
        out.push(`<div class="code"><div class="code-h"><span class="lang">${esc(fence[2] || "")}</span><button data-copy="1">${VI.copy}</button></div><pre><code>${esc(buf.join("\n"))}</code></pre></div>`);
        continue;
      }
      if (!l.trim()) { i++; continue; }
      const h = l.match(/^(#{1,6})\s+(.*)$/);
      if (h) { const n = Math.min(6, h[1].length + 2); out.push(`<h${n}>${inline(h[2])}</h${n}>`); i++; continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push("<hr>"); i++; continue; }
      if (/^\s*>/.test(l)) { const buf = []; while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, "")); out.push(`<blockquote>${md(buf.join("\n"))}</blockquote>`); continue; }
      const li = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
      if (li) {
        const ordered = /\d/.test(li[2]);
        const items = [];
        while (i < lines.length) {
          const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
          if (m) { items.push({ ind: m[1].length, text: [m[3]] }); i++; continue; }
          if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) { items[items.length - 1].text.push(lines[i]); i++; continue; }
          break;
        }
        out.push(`<${ordered ? "ol" : "ul"}>${items.map((it) => `<li${it.ind >= 2 ? ' style="margin-left:' + Math.min(4, Math.floor(it.ind / 2)) * 14 + 'px"' : ""}>${inline(joinLines(it.text))}</li>`).join("")}</${ordered ? "ol" : "ul"}>`);
        continue;
      }
      if (l.includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
        const cells = (x) => x.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        const head = cells(l); i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) rows.push(cells(lines[i++]));
        out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
        continue;
      }
      const buf = [];
      while (i < lines.length && lines[i].trim() && !(buf.length && isBlockStart(lines[i]))) buf.push(lines[i++]);
      out.push(`<p>${buf.map((x) => inline(x.trim())).join("<br>")}</p>`);
    }
    return out.join("");
  }

  // ---------- 渲染对话 ----------
  const fmtTime = (t) => { if (!t) return ""; const d = new Date(t), n = new Date(); const z = (x) => String(x).padStart(2, "0"); return d.toDateString() === n.toDateString() ? `${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}` : `${d.getMonth() + 1}/${d.getDate()} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; };
  const modelName = (id) => { const m = (S.st?.models || []).find((x) => x.identifier === id || x.id === id || `${x.vendor}/${x.id}` === id); return m ? m.name : (id ? String(id).split("/").pop() : ""); };
  const stepSeconds = (ms) => `${Math.max(0, Math.floor(ms / 1000))}秒`;
  function stepLabel(ms, live, now) {
    const since = live ? ` data-since="${now - ms}"` : "";
    return `<span class="step-time"${since}>${stepSeconds(ms)}</span>`;
  }
  // 普通进度消息没有完成事件，以下一段内容的出现时间为界；并行工具各自计时。
  function stepDuration(p, next, turn, now, ranges) {
    const clock = p.step;
    const start = clock?.start ?? p.appearedAt;
    if (!Number.isFinite(start) || start <= 0) return;
    const boundary = !clock || p.type === "thinking" ? next?.appearedAt ?? next?.step?.start : undefined;
    const stop = clock?.end ?? clock?.pausedAt ?? boundary ?? turn.completedAt;
    const live = stop == null && (turn.state === "pending" || (turn.state === "input" && p.type === "tool" && !!clock));
    if (!live && !Number.isFinite(stop)) return;
    const end = Math.min(stop ?? now, turn.completedAt ?? now);
    let cursor = start, ms = 0;
    for (const [pause, resume] of clock?.pauses || []) {
      const until = Math.min(end, pause);
      if (until > cursor) {
        ranges.push({ start: cursor, end: until });
        ms += until - cursor;
      }
      cursor = Math.max(cursor, resume);
    }
    ranges.push({ start: Math.min(cursor, end), end, live });
    return stepLabel(ms + Math.max(0, end - cursor), live, now);
  }
  function partHtml(p, time) {
    if (p.type === "md") return md(p.text);
    if (p.type === "thinking") return `<details class="think"><summary>${VI.chevR}${VI.think}<span>思考过程</span>${time}</summary><div class="tx">${esc(p.text)}</div></details>`;
    if (p.type === "tool") return `<div class="tool" title="${esc(p.tool)}">${p.failed ? VI.error : p.done ? VI.check : VI.spin}<span class="tt">${esc(p.title)}</span>${time}</div>`;
    if (p.type === "edit") return `<div class="tool">${VI.edit}<span class="tt">已修改 ${esc(p.text)}</span>${time}</div>`;
    if (p.type === "warning") return `<div class="note warn">${VI.warn}<div>${esc(p.text)}</div></div>`;
    if (p.type === "progress" || p.type === "confirm") return `<div class="prog">${esc(p.text)}${time}</div>`;
    return "";
  }
  // fix37：节点签名（FNV-1a + 长度），用来判断一轮 / 一块内容有没有变
  function ocHash(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + "." + str.length.toString(36); }
  function renderTurn(t, last) {
    const d = el("div", "turn");
    d.dataset.k = ocHash(JSON.stringify([t, modelName(t.model)]));
    d.dataset.id = String(t.id || "");
    const user = String(t.user || "");
    const req = el("div", t.fromAi ? "req ai-peer" : "req");
    req.dataset.k = ocHash(JSON.stringify([user, t.attachments || null, t.fromAi || null]));
    if (t.fromAi && typeof t.fromAi === "object") {
      const surf = String(t.fromAi.surfaceLabel || "AI").trim();
      const sName = String(t.fromAi.name || "AllDe AI").trim();
      const whoLabel = sName.startsWith(surf) ? sName : `${surf} · ${sName}`;
      const peerId = String(t.fromAi.sessionId || "");
      const qCard = el("div", "fb-ai-quote-card");
      qCard.innerHTML = `<button type="button" class="fb-ai-quote-btn"${peerId ? ` data-open-peer="${esc(peerId)}"` : ""} title="${esc(`来自 AI 会话「${whoLabel}」· 点击跳转`)}"><span class="fb-aiq-tag">AI</span><span class="fb-aiq-who">${esc(whoLabel)}</span><span class="fb-aiq-arr">↗</span></button>`;
      req.appendChild(qCard);
    }
    const b = el("div", "b");
    if (user.length > 600) {
      b.textContent = user.slice(0, 600) + "…";
      const more = el("div", "more", "展开全部");
      more.onclick = () => { b.textContent = user; };
      b.appendChild(more);
    } else b.textContent = user;
    if (Array.isArray(t.attachments) && t.attachments.length) {
      const at = el("div", "ratt");
      for (const a of t.attachments) at.appendChild(el("span", "att", `<span class="ci k">${a.kind === "image" ? IC.media : IC.file}</span><span class="n">${esc(a.name)}</span>`));
      b.appendChild(at);
    }
    req.appendChild(b);
    d.appendChild(req);
    const res = el("div", "res");
    const doneTime = t.state !== "pending" && (t.completedAt || t.time) ? fmtTime(t.completedAt || t.time) : "";
    res.appendChild(el("div", "who", `${VI.bot}<span>AllDe</span>${t.model ? `<span class="m">· ${esc(modelName(t.model))}</span>` : ""}${doneTime ? `<span class="tm">${esc(doneTime)}</span>` : ""}`));
    const body = el("div", "md");
    const parts = t.parts || [];
    const lastMd = parts.map((p) => p.type).lastIndexOf("md");
    const isStep = (p) => p.type === "thinking" || p.type === "tool" || p.type === "progress" || p.type === "edit";
    const now = Date.now();
    for (let i = 0; i < parts.length;) {
      if (!isStep(parts[i])) {
        body.insertAdjacentHTML("beforeend", partHtml(parts[i++], ""));
        continue;
      }
      const first = i, ranges = [], box = el("div", "in");
      while (i < parts.length && isStep(parts[i])) {
        const time = stepDuration(parts[i], parts[i + 1], t, now, ranges);
        box.insertAdjacentHTML("beforeend", partHtml(parts[i], time || ""));
        i++;
      }
      // 折叠时显示这组步骤的总用时，重叠区间只算一次。
      let total = 0, until = 0;
      for (const r of ranges.sort((a, b) => a.start - b.start)) {
        total += Math.max(0, r.end - Math.max(until, r.start));
        until = Math.max(until, r.end);
      }
      const live = ranges.some((r) => r.live);
      const time = ranges.length ? stepLabel(total, live, now) : "";
      const det = el("details", "steps");
      const waiting = t.state === "input" && parts.slice(first, i).some((p) => p.step?.pausedAt);
      det.open = live || waiting || (t.state === "pending" && first > lastMd);
      const label = (waiting ? "等待确认 · " : live ? "进行中 · " : "已完成 ") + (i - first) + " 个步骤";
      det.append(el("summary", "", `${VI.chevR}<span class="st">${label}</span>${time}`), box);
      body.appendChild(det);
    }
    if (t.state === "pending") body.insertAdjacentHTML("beforeend", `<div class="gen">${VI.spin}<span>正在生成…</span></div>`);
    if (t.state === "failed") body.insertAdjacentHTML("beforeend", `<div class="note err">${VI.error}<div>${esc(t.error || "这一轮回复失败了。")}</div></div>`);
    if (t.state === "cancelled") body.insertAdjacentHTML("beforeend", `<div class="muted">已停止</div>`);
    if (t.state === "input") body.insertAdjacentHTML("beforeend", `<div class="muted">等待你的回答 / 确认…</div>`);
    hydrateFbAiExchanges(body);
    res.appendChild(body);
    d.appendChild(res);
    return d;
  }
  function hydrateFbAiExchanges(mdRoot) {
    if (!mdRoot) return;
    const JUMP_PRE = "https://allde-ai-bus.local/jump";
    const END_HREF = "https://allde-ai-bus.local/end";
    for (const a of Array.from(mdRoot.querySelectorAll("a"))) {
      if (String(a.getAttribute("href") || "").startsWith(END_HREF) && !a.closest("blockquote")) {
        const p = a.parentElement;
        if (p && p.tagName === "P" && p.textContent.replace(/\u200b/g, "").trim() === "") p.dataset.fbAxEnd = "1";
      }
    }
    for (const bq of Array.from(mdRoot.querySelectorAll(":scope > blockquote"))) {
      const firstA = bq.querySelector("a");
      const href = firstA ? String(firstA.getAttribute("href") || "") : "";
      if (!href.startsWith(JUMP_PRE)) continue;
      let exId = "", phaseMode = "full", target = "", surface = "AI", name = "目标会话", isNew = false, waited = true, qFallback = "";
      try {
        const u = new URL(href);
        exId = u.searchParams.get("id") || "";
        phaseMode = u.searchParams.get("phase") || "full";
        target = u.searchParams.get("target") || "";
        surface = u.searchParams.get("surface") || "AI";
        name = u.searchParams.get("name") || target;
        isNew = u.searchParams.get("new") === "1";
        waited = u.searchParams.get("waited") !== "0";
        qFallback = u.searchParams.get("q") || "";
      } catch { continue; }
      if (!target) continue;
      const clone = bq.cloneNode(true);
      clone.querySelector("a")?.remove();
      const sentText = String(clone.textContent || "").trim() || qFallback;
      const replyNodes = [];
      let cur = bq.nextSibling;
      while (cur) {
        const nxt = cur.nextSibling;
        if (cur.nodeType === 1) {
          if (cur.dataset?.fbAxEnd === "1") { cur.remove(); break; }
          if (cur.tagName === "BLOCKQUOTE" && String(cur.querySelector("a")?.getAttribute("href") || "").startsWith(JUMP_PRE)) break;
          const endIn = Array.from(cur.querySelectorAll("a")).find((x) => String(x.getAttribute("href") || "").startsWith(END_HREF));
          if (endIn) {
            endIn.remove();
            if (cur.textContent.replace(/\u200b/g, "").trim()) replyNodes.push(cur); else cur.remove();
            break;
          }
        }
        replyNodes.push(cur);
        cur = nxt;
      }
      const whoLabel = name.startsWith(surface) ? name : `${surface} · ${name}`;
      const mkQuote = (showWait) => {
        const qWrap = el("div", "fb-ai-exchange-quote");
        qWrap.innerHTML = `<button type="button" class="fb-ax-quote-btn" data-open-peer="${esc(target)}" title="${esc(`跳转到「${whoLabel}」`)}"><span class="fb-ax-top"><span class="fb-aiq-tag">发往 AI</span><span class="fb-aiq-who">${esc(whoLabel)}</span>${isNew ? '<span class="fb-aiq-new">新建</span>' : ""}<span class="fb-ax-hint">查看 ↗</span></span>${sentText ? `<span class="fb-ax-sent">${esc(sentText)}</span>` : ""}${showWait ? `<span class="fb-ax-wait">${VI.spin}<span>等待「${esc(name)}」回复…</span></span>` : ""}</button>`;
        return qWrap;
      };
      const mkReply = () => {
        const rWrap = el("div", "fb-ai-exchange-reply");
        const spk = el("button", "fb-ax-speaker");
        spk.type = "button";
        spk.dataset.openPeer = target;
        spk.innerHTML = `<strong>${esc(name)}</strong><span class="fb-ax-surf">· ${esc(surface)}</span><span class="fb-aiq-arr">↗</span>`;
        const rBody = el("div", "fb-ax-body");
        for (const n of replyNodes) rBody.appendChild(n);
        rWrap.append(spk, rBody);
        return rWrap;
      };
      if (phaseMode === "sent") {
        const card = el("div", waited ? "fb-ai-exchange-card is-sending" : "fb-ai-exchange-card is-settled");
        if (exId) card.dataset.exchangeId = exId;
        card.appendChild(mkQuote(waited));
        bq.replaceWith(card);
        continue;
      }
      if (phaseMode === "reply") {
        let prevEl = bq.previousElementSibling;
        while (prevEl && prevEl.tagName === "P" && !prevEl.textContent.replace(/\u200b/g, "").trim()) {
          const rm = prevEl;
          prevEl = prevEl.previousElementSibling;
          rm.remove();
        }
        if (exId && prevEl?.classList?.contains("fb-ai-exchange-card") && prevEl.dataset.exchangeId === exId && !prevEl.querySelector(".fb-ai-exchange-reply")) {
          prevEl.classList.remove("is-sending", "is-settled");
          prevEl.querySelector(".fb-ax-wait")?.remove();
          prevEl.appendChild(mkReply());
          bq.remove();
          continue;
        }
        if (exId) {
          for (const earlier of Array.from(mdRoot.querySelectorAll(`.fb-ai-exchange-card[data-exchange-id="${exId}"]`))) {
            earlier.classList.remove("is-sending");
            earlier.classList.add("is-settled");
            earlier.querySelector(".fb-ax-wait")?.remove();
          }
        }
      }
      const card = el("div", "fb-ai-exchange-card");
      if (exId) card.dataset.exchangeId = exId;
      card.append(mkQuote(false), mkReply());
      bq.replaceWith(card);
    }
    for (const left of Array.from(mdRoot.querySelectorAll('[data-fb-ax-end="1"]'))) left.remove();
  }
  function renderApprovals() {
    const owner = panelOwner();
    const box = el("div", "appr-box");
    box.dataset.k = ocHash(JSON.stringify(S.approvals));
    for (const a of S.approvals) {
      const c = el("div", "appr");
      c.appendChild(el("div", "t", esc(a.title || "需要确认")));
      if (a.message) c.appendChild(el("div", "md", md(a.message)));
      let detail = a.detail || "";
      try { const j = JSON.parse(detail); if (j && typeof j === "object" && !Array.isArray(j)) detail = typeof j.detail === "string" ? j.detail : typeof j.command === "string" ? j.command : detail; } catch {}
      if (detail && !(a.message || "").includes(detail.trim().split("\n")[0])) c.appendChild(el("pre", "", esc(detail)));
      const bt = el("div", "btns");
      const send = async (allow, option) => { if (!onPanel(owner) || !owner.key || a.sessionResource !== S.sessionResource || !S.approvals.some((it) => it.id === a.id && it.sessionResource === a.sessionResource)) return; try { const r = await api("/fb/api/approve", { key: owner.key, sessionResource: a.sessionResource, id: a.id, allow, ...(option ? { option } : {}) }); if (!r.ok) toast("这条确认已经处理过了。"); } catch (e) { toast(e.message, true); } poll(true); };
      if (a.customOptions && a.options && a.options.length) {
        for (const o of a.options) { const x = el("button", "btn" + (o.kind === "deny" ? " sec" : ""), esc(o.label)); x.onclick = () => send(o.kind !== "deny", o.id); bt.appendChild(x); }
      } else {
        const y = el("button", "btn", "允许"); y.onclick = () => send(true);
        const n = el("button", "btn sec", "拒绝"); n.onclick = () => send(false);
        bt.append(y, n);
      }
      c.appendChild(bt);
      box.appendChild(c);
    }
    return box;
  }
  let dpSig = "";
  async function resolveDp(promptId, optionId, customText, cancelled, source) {
    try {
      const r = await api("/fb/api/prompt-resolve", { promptId, optionId, customText, cancelled: !!cancelled, source: source || "panel" });
      if (!r.ok) toast("该确认浮窗已处理完毕。");
    } catch (e) { toast(e.message, true); }
    S.desktopPrompts = S.desktopPrompts.filter((x) => x.id !== promptId);
    renderDesktopPrompts();
    if (S.key) poll(true);
  }
  async function resolveCtrlPrompt(promptId, approved, alwaysAllow = false) {
    try {
      const r = await api("/fb/api/control-approve", { promptId, approved: !!approved, alwaysAllow: !!alwaysAllow });
      if (!r.ok) toast("该配置审批已在主窗口处理。");
    } catch (e) { toast(e.message, true); }
    S.controlPrompts = S.controlPrompts.filter((x) => x.id !== promptId);
    renderDesktopPrompts();
    if (S.key) poll(true);
  }
  function renderDesktopPrompts() {
    const mount = $("dpMount");
    if (!mount) return;
    const list = Array.isArray(S.desktopPrompts) ? S.desktopPrompts : [];
    const ctrls = Array.isArray(S.controlPrompts) ? S.controlPrompts : [];
    const sig = JSON.stringify([list, ctrls]);
    if (sig === dpSig) return;
    dpSig = sig;
    if (!list.length && !ctrls.length) {
      mount.classList.add("hidden");
      mount.replaceChildren();
      return;
    }
    mount.classList.remove("hidden");
    const frag = document.createDocumentFragment();
    for (const c of ctrls) {
      const card = el("div", "dp-card risk-high ctrl-card");
      const who = c.requester || {};
      const hd = el("div", "dp-hd", `<span class="dp-dot"></span><span>AI 请求修改 AllDe 配置 · ${esc(c.domainLabel || c.domain || "配置")}</span>`);
      card.appendChild(hd);
      card.appendChild(el("div", "dp-ttl", esc(c.title || "确认修改 AllDe 配置")));
      card.appendChild(el("div", "dp-msg", `发起方：${esc((who.surfaceLabel || "AI") + " · " + (who.name || "AllDe AI"))}${c.reason ? " — " + esc(c.reason) : ""}`));
      for (const ch of (c.changes || []).slice(0, 4)) {
        const diff = el("div", "ctrl-diff");
        const kind = String(ch.kind || (ch.diff ? "update" : ch.after !== undefined && ch.before === undefined ? "create" : ch.before !== undefined && ch.after === undefined ? "delete" : "update"));
        const badgeText = kind === "create" ? "✚ 新建" : kind === "delete" ? "✕ 删除" : kind === "toggle" ? "⇄ 切换" : "✎ 修改";
        const hdRow = el("div", "ctrl-diff-lbl");
        hdRow.innerHTML = `<span class="ctrl-diff-badge is-${esc(kind)}">${esc(badgeText)}</span><span>${esc(ch.label || "变更预览")}</span>`;
        diff.appendChild(hdRow);
        const renderDiffLines = (rawText, forcePrefix) => {
          const pre = el("pre", "ctrl-diff-pre");
          const lines = String(rawText || "").replace(/\r\n/g, "\n").split("\n").slice(0, 40);
          for (const ln of lines) {
            const lineEl = el("div", "ctrl-diff-line");
            const text = forcePrefix ? `${forcePrefix}${ln}` : ln;
            if (text.startsWith("+") && !text.startsWith("+++")) lineEl.classList.add("add");
            else if (text.startsWith("-") && !text.startsWith("---")) lineEl.classList.add("del");
            else if (text.startsWith("@@")) lineEl.classList.add("hunk");
            lineEl.textContent = text;
            pre.appendChild(lineEl);
          }
          return pre;
        };
        if (typeof ch.diff === "string" && ch.diff.trim()) {
          diff.appendChild(renderDiffLines(ch.diff, ""));
        } else if (kind === "create" && ch.after !== undefined) {
          diff.appendChild(renderDiffLines(String(ch.after).slice(0, 1200), "+ "));
        } else if (kind === "delete" && ch.before !== undefined) {
          diff.appendChild(renderDiffLines(String(ch.before).slice(0, 1200), "- "));
        } else if (ch.before !== undefined && ch.after !== undefined) {
          diff.appendChild(renderDiffLines(`- ${String(ch.before).slice(0, 500)}\n+ ${String(ch.after).slice(0, 500)}`, ""));
        } else if (ch.after !== undefined) {
          diff.appendChild(el("pre", "ctrl-diff-pre", esc(String(ch.after).slice(0, 1200))));
        }
        card.appendChild(diff);
      }
      const btns = el("div", "dp-btns");
      const bOk = el("button", "btn", "允许");
      bOk.type = "button";
      bOk.onclick = () => resolveCtrlPrompt(c.id, true, false);
      const bAlways = el("button", "btn", "始终允许");
      bAlways.type = "button";
      bAlways.title = "本对话内同类 AllDe 操控始终允许";
      bAlways.onclick = () => resolveCtrlPrompt(c.id, true, true);
      const bNo = el("button", "btn sec", "拒绝");
      bNo.type = "button";
      bNo.onclick = () => resolveCtrlPrompt(c.id, false, false);
      btns.append(bOk, bAlways, bNo);
      card.appendChild(btns);
      frag.appendChild(card);
    }
    for (const p of list) {
      const risk = p.risk === "high" || p.risk === "medium" ? p.risk : "low";
      const card = el("div", "dp-card risk-" + risk);
      const badge = risk === "high" ? "高风险确认" : (p.kind === "ask" ? "AI 询问" : "需要确认");
      const hd = el("div", "dp-hd", `<span class="dp-dot"></span><span>${esc(badge + (p.target_label ? " · " + p.target_label : ""))}</span>`);
      const closeBtn = el("button", "dp-x", VI.close);
      closeBtn.type = "button";
      closeBtn.title = "取消 / 关闭";
      closeBtn.onclick = () => resolveDp(p.id, "", "", true, "panel");
      hd.appendChild(closeBtn);
      card.appendChild(hd);
      card.appendChild(el("div", "dp-ttl", esc(p.title || "请选择")));
      if (p.message) card.appendChild(el("div", "dp-msg", esc(p.message)));
      const btns = el("div", "dp-btns");
      for (const o of p.options || []) {
        const cls = "btn" + (o.style === "danger" ? " danger" : o.style === "primary" ? "" : " sec");
        const b = el("button", cls, esc(o.label));
        b.type = "button";
        b.onclick = () => resolveDp(p.id, o.id, "", false, "panel");
        btns.appendChild(b);
      }
      card.appendChild(btns);
      if (p.kind === "ask") {
        const rp = el("div", "dp-reply");
        const inp = el("input");
        inp.type = "text";
        inp.placeholder = "或输入你的其他说明，Enter 提交…";
        const sub = el("button", "btn sec", "确定");
        sub.type = "button";
        const go = () => { const v = inp.value.trim(); if (v) resolveDp(p.id, "custom", v, false, "panel"); };
        sub.onclick = go;
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); go(); } });
        rp.append(inp, sub);
        card.appendChild(rp);
      }
      frag.appendChild(card);
    }
    mount.replaceChildren(frag);
  }
  function renderChat(force) {
    const list = $("list"), turnsEl = $("turns");
    const turns = S.chat ? S.chat.turns || [] : [];
    $("empty").classList.toggle("hidden", turns.length > 0);
    $("ttl").textContent = "临时对话";
    $("ttl").title = "临时对话";
    const sig = JSON.stringify([turns, S.approvals.map((a) => a.id), S.st && S.st.models && S.st.models.length]);
    if (!force && sig === S.sig) {
      // 流式内容不变时复用面板轮询，只刷新数字，不重建对话或另开计时器。
      const now = Date.now();
      for (const node of turnsEl.querySelectorAll(".step-time[data-since]")) {
        const text = stepSeconds(now - Number(node.dataset.since));
        if (node.textContent !== text) node.textContent = text;
      }
      return;
    }
    S.sig = sig;
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    // fix37：生成中每次轮询（约 0.7 秒）都整块 innerHTML="" 重建会让所有气泡重播 .turn 的入场动画（闪）、
    // 收起已展开的「思考过程 / N 个步骤」、清掉选中文字，并在没贴底时把滚动位置清零。
    // 现在先在内存里渲染新内容，再按节点对比只改变化的部分（data-k 相同的整轮 / 问题 / 审批直接保留原节点）。
    const next = el("div");
    turns.forEach((t, i) => next.appendChild(renderTurn(t, i === turns.length - 1)));
    if (S.approvals.length) next.appendChild(renderApprovals());
    if (force) { turnsEl.replaceChildren(...next.childNodes); }
    else { const keep = list.scrollTop; ocMorphChildren(turnsEl, next); if (!atBottom) list.scrollTop = keep; }
    if (atBottom || force) list.scrollTop = list.scrollHeight;
  }
  // 节点对比：标签相同就原地更新属性 / 文字 / 子节点，不同才替换；带 data-k 且相同的节点整棵保留（连同上面的事件和展开状态）。
  // <details> 的展开状态一旦被用户点过（data-u）就不再跟着新渲染改。
  function ocMorph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b); return; }
    if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    if (a.nodeType !== 1) return;
    if (a.dataset.k !== undefined && a.dataset.k === b.dataset.k) return;
    if (a.dataset.k !== undefined && b.dataset.id !== undefined && a.dataset.id !== b.dataset.id) { a.replaceWith(b); return; }
    if (a.dataset.k !== undefined && b.dataset.k === undefined || a.dataset.k === undefined && b.dataset.k !== undefined) { a.replaceWith(b); return; }
    if (a.nodeName === "DIV" && a.classList.contains("req") || a.classList.contains("appr-box")) { a.replaceWith(b); return; }
    const userOpen = a.nodeName === "DETAILS" && a.dataset.u === "1";
    for (const at of Array.from(a.attributes)) if (!b.hasAttribute(at.name) && !(userOpen && (at.name === "open" || at.name === "data-u"))) a.removeAttribute(at.name);
    for (const at of Array.from(b.attributes)) if (a.getAttribute(at.name) !== at.value && !(userOpen && at.name === "open")) a.setAttribute(at.name, at.value);
    ocMorphChildren(a, b);
  }
  function ocMorphChildren(a, b) {
    const nb = Array.from(b.childNodes);
    for (let i = 0; i < nb.length; i++) {
      const cur = a.childNodes[i];
      if (!cur) a.appendChild(nb[i]); else ocMorph(cur, nb[i]);
    }
    while (a.childNodes.length > nb.length) a.lastChild.remove();
  }
  $("turns").addEventListener("click", (e) => {
    const peerBtn = e.target.closest("[data-open-peer]");
    if (peerBtn) {
      e.preventDefault();
      e.stopPropagation();
      const target = peerBtn.dataset.openPeer || "";
      if (target) api("/fb/api/open-session", { target }).catch((err) => toast(err.message, true));
      return;
    }
    const busLink = e.target.closest('a[href^="https://allde-ai-bus.local/"]');
    if (busLink) {
      e.preventDefault();
      e.stopPropagation();
      try {
        const t = new URL(busLink.getAttribute("href")).searchParams.get("target");
        if (t) api("/fb/api/open-session", { target: t }).catch((err) => toast(err.message, true));
      } catch {}
      return;
    }
    const sm = e.target.closest("summary");
    if (sm && sm.parentElement && sm.parentElement.nodeName === "DETAILS") sm.parentElement.dataset.u = "1";
    const b = e.target.closest("button[data-copy]");
    if (!b) return;
    const code = b.closest(".code")?.querySelector("code")?.textContent || "";
    // The LAN viewer can be served over HTTP, without the async Clipboard API.
    const copy = async () => {
      if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(code);
      const field = document.createElement("textarea"), focused = document.activeElement;
      field.value = code; field.style.cssText = "position:fixed;left:-10000px;top:0";
      document.body.appendChild(field);
      try {
        field.select();
        if (!document.execCommand("copy")) throw Error("复制失败");
      } finally { field.remove(); focused?.focus({ preventScroll: true }); }
    };
    copy().then(() => {
      b.classList.add("copied");
      b.innerHTML = VI.copied;
      setTimeout(() => { b.classList.remove("copied"); b.innerHTML = VI.copy; }, 1200);
    }, () => toast("复制失败", true));
  });

  // ---------- 轮询 ----------
  let lastSentBusy = null;
  function setRunning(v) {
    S.running = !!v;
    const dot = $("runDot");
    if (dot) dot.classList.toggle("on", S.running);
    if (fb && S.running !== lastSentBusy) { lastSentBusy = S.running; fb.setBusy(S.running); }
    updateSend();
  }
  let panelEpoch = 0, pollSeq = 0, stateSeq = 0;
  const flights = new Set();
  let draftKey;
  const panelOwner = () => ({ key: S.key || "", epoch: panelEpoch });
  const onPanel = (owner) => owner.epoch === panelEpoch && owner.key === (S.key || "");
  const panelFlight = () => S.key || "draft:" + panelEpoch;
  let draftOptions = new Map();
  async function poll(now) {
    const owner = panelOwner(), seq = ++pollSeq;
    clearTimeout(S.timer);
    if (typeof viewer !== "undefined" && viewer && !viewer.visible()) { S.visible = false; return; }
    if (S.key) {
      try {
        const j = await api("/fb/api/chat?key=" + S.key);
        if (seq !== pollSeq || !onPanel(owner)) return;
        if (j.chat?.key !== owner.key) throw new Error("会话标识暂未同步");
        S.chat = j.chat; S.approvals = j.approvals || []; S.sessionResource = j.sessionResource || "";
        if (Array.isArray(j.desktopPrompts)) S.desktopPrompts = j.desktopPrompts;
        if (Array.isArray(j.controlPrompts)) S.controlPrompts = j.controlPrompts;
        renderDesktopPrompts();
        setRunning(j.chat.running);
        renderChat(false);
        if (typeof onPollSynced === "function") onPollSynced(j);
      } catch (e) {
        if (seq !== pollSeq || !onPanel(owner)) return;
        if (typeof viewer !== "undefined" && viewer) viewer.readError(e.message);
        if (e.status === 404 || e.status === 400) { if (!S.bannerConn) banner(""); toast(e.message, true); newChat(); return; }
      }
    } else {
      setRunning(false);
      if (S.visible && !S.sending) void loadState();
    }
    if (!S.visible && !S.running && !(typeof LV !== "undefined" && LV.enabled)) {
      return;
    }
    const baseRunWait = viewer ? 320 : 240;
    const wait = S.running ? (typeof LV !== "undefined" && LV.enabled && !viewer ? 140 : baseRunWait) : (S.visible ? 4000 : 2500);
    S.timer = setTimeout(() => poll(), now ? 60 : wait);
  }
  function releaseChat(key) {
    if (!key) return;
    if (viewer) return viewer.release(key);
    void fetch("/fb/api/release", { method: "POST", keepalive: true, headers: { "x-ocfb-token": T, "content-type": "application/json" }, body: JSON.stringify({ key }) }).catch(() => {});
  }
  // 收起只是隐藏窗口；新建或卸载才结束对话。首轮发送中也能按草稿标识释放。
  addEventListener("pagehide", () => releaseChat(S.key || draftKey));
  function openChat(key) {
    if (!S.bannerConn) banner("");
    if (!key) {
      if (S.key || S.sending) releaseChat(S.key || draftKey);
      draftKey = draftId();
      if (viewer) viewer.begin(draftKey);
      cancelVoice();
      $("input").value = ""; S.atts = []; renderAtts(); autosize();
    }
    draftOptions.clear();
    panelEpoch++; ++cfgSeq; S.cfg = null; S.st = null; S.sessionResource = "";
    S.key = key || ""; S.chat = null; S.sig = ""; S.approvals = [];
    S.sending = flights.has(panelFlight()); setRunning(false); renderCfg(); renderChat(true);
    loadState(); poll(true);
  }
  function newChat() { openChat(""); $("input").focus(); }

  // ---------- 主题（全量实时跟随 AllDe 主窗口主题、彩色侧栏与自定义槽位） ----------
  let stateWriteGen = 0, stateWriting = 0;
  function parseHexRgba(v) {
    let h = String(v || "").trim().replace(/^#/, "");
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(h)) return null;
    return [0, 2, 4, 6].map((i) => (i < h.length ? parseInt(h.slice(i, i + 2), 16) : 255));
  }
  function nonZeroHex(v) {
    const a = parseHexRgba(v);
    return a && a[3] > 1 ? String(v).trim() : "";
  }
  function flattenHex(c, under) {
    const a = parseHexRgba(c);
    if (!a || a[3] <= 1) return "";
    if (a[3] >= 254) return "#" + [0, 1, 2].map((i) => a[i].toString(16).padStart(2, "0")).join("");
    const u = parseHexRgba(under) || [0, 0, 0, 255];
    const t = a[3] / 255;
    return "#" + [0, 1, 2].map((i) => Math.round(a[i] * t + u[i] * (1 - t)).toString(16).padStart(2, "0")).join("");
  }
  function applyPanelTheme(kind, tc) {
    const isLight = kind === 1 || kind === 4;
    document.body.className = isLight ? "light" : "dark";
    document.documentElement.style.colorScheme = isLight ? "light" : "dark";
    const s = document.documentElement.style;
    const bs = document.body.style;
    const basePage = flattenHex(tc?.page, isLight ? "#ffffff" : "#191d27") || (isLight ? "#ffffff" : "#191d27");
    const baseSurface = flattenHex(tc?.bg, basePage) || (isLight ? "#f6f8fc" : "#141720");
    const baseMenu = flattenHex(tc?.menu || tc?.bg, basePage) || (isLight ? "#ffffff" : "#1e2330");
    const baseInp = flattenHex(tc?.inp, basePage) || (isLight ? "#f5f7fb" : "#1e222e");
    const baseCode = flattenHex(tc?.code, basePage) || (isLight ? "#f1f4f9" : "#161922");
    const fg = nonZeroHex(tc?.fg);
    const fgStrong = nonZeroHex(tc?.fgStrong) || fg;
    const mu = nonZeroHex(tc?.mu);
    const bd = nonZeroHex(tc?.bd);
    const inpBd = nonZeroHex(tc?.inpBd) || bd;
    const hv = nonZeroHex(tc?.hv);
    const ac = flattenHex(tc?.ac, basePage) || nonZeroHex(tc?.ac);
    const acHv = flattenHex(tc?.acHv, basePage) || (ac ? `color-mix(in srgb, ${ac} 88%, ${isLight ? "#000000" : "#ffffff"})` : "");
    const acFg = nonZeroHex(tc?.acFg);
    const focus = flattenHex(tc?.focus, basePage) || ac;
    const link = nonZeroHex(tc?.link) || focus;
    const req = nonZeroHex(tc?.req);
    const sel = nonZeroHex(tc?.sel) || (focus ? `color-mix(in srgb, ${focus} 20%, transparent)` : "");
    const selFg = nonZeroHex(tc?.selFg) || fgStrong;
    const map = [
      ["--bg", tc ? basePage : ""],
      ["--surface", tc ? baseSurface : ""],
      ["--surface-subtle", fg ? `color-mix(in srgb, ${fg} 4%, transparent)` : ""],
      ["--fg", fg],
      ["--fg-strong", fgStrong],
      ["--muted", mu],
      ["--border", bd],
      ["--border-subtle", bd ? `color-mix(in srgb, ${bd} 72%, transparent)` : ""],
      ["--border-hover", fg ? `color-mix(in srgb, ${fg} 18%, transparent)` : ""],
      ["--hover", hv],
      ["--input", tc?.inp ? baseInp : ""],
      ["--input-bg", tc?.inp ? baseInp : ""],
      ["--input-border", inpBd],
      ["--btn", ac],
      ["--btn-hover", acHv],
      ["--btn-fg", acFg],
      ["--focus", focus],
      ["--link", link],
      ["--menu", tc ? baseMenu : ""],
      ["--code-bg", tc?.code ? baseCode : ""],
      ["--code-border", bd ? `color-mix(in srgb, ${bd} 78%, transparent)` : ""],
      ["--req-bg", req],
      ["--chip", fg ? `color-mix(in srgb, ${fg} 7%, transparent)` : ""],
      ["--cx-sel", sel],
      ["--cx-sel-fg", selFg],
      ["--sw-bg", fg ? `color-mix(in srgb, ${fg} 16%, ${baseSurface})` : ""],
      ["--sw-knob", fg],
      ["--err", nonZeroHex(tc?.err)],
      ["--warn", nonZeroHex(tc?.warn)],
      ["--ok", nonZeroHex(tc?.ok)],
      ["--vscode-editor-background", tc ? basePage : ""],
      ["--vscode-editorWidget-background", tc ? baseSurface : ""],
      ["--vscode-quickInput-background", tc ? baseMenu : ""],
      ["--vscode-menu-background", tc ? baseMenu : ""],
      ["--vscode-foreground", fg],
      ["--vscode-descriptionForeground", mu],
      ["--vscode-widget-border", bd],
      ["--vscode-toolbar-hoverBackground", hv],
      ["--vscode-list-hoverBackground", hv],
      ["--vscode-focusBorder", focus],
      ["--vscode-input-background", tc?.inp ? baseInp : ""],
      ["--vscode-input-foreground", nonZeroHex(tc?.inpFg) || fg],
      ["--vscode-input-border", inpBd],
      ["--vscode-button-background", ac],
      ["--vscode-button-hoverBackground", acHv],
      ["--vscode-button-foreground", acFg],
      ["--vscode-errorForeground", nonZeroHex(tc?.err)],
      ["--vscode-scrollbarSlider-background", nonZeroHex(tc?.scrollbar)],
      ["--vscode-scrollbarSlider-hoverBackground", nonZeroHex(tc?.scrollbarHover)],
      ["--vscode-scrollbarSlider-activeBackground", nonZeroHex(tc?.scrollbarActive)]
    ];
    for (const [k, v] of map) {
      if (typeof v === "string" && v.trim()) {
        const val = v.trim();
        s.setProperty(k, val);
        bs.setProperty(k, val);
      } else {
        s.removeProperty(k);
        bs.removeProperty(k);
      }
    }
  }
  async function loadState() {
    if (stateWriting > 0) return;
    const owner = panelOwner(), seq = ++stateSeq, wg = stateWriteGen;
    try {
      const st = await api("/fb/api/state" + (owner.key ? "?key=" + owner.key : ""));
      if (!onPanel(owner) || seq !== stateSeq || stateWriting > 0 || wg !== stateWriteGen) return;
      if (!S.bannerConn) banner("");
      if (st.sessionEnded && owner.key && !S.sending) { newChat(); return; }
      S.st = st;
      if (Array.isArray(st.desktopPrompts)) S.desktopPrompts = st.desktopPrompts;
      if (Array.isArray(st.controlPrompts)) S.controlPrompts = st.controlPrompts;
      renderDesktopPrompts();
      if (!owner.key && !S.key && st.activeKey && !S.sending) {
        S.key = st.activeKey;
        poll(true);
      }
      renderModel();
      renderSessionBtn();
      applyPanelTheme(st.themeKind, st.themeColors);
    } catch (e) { if (!e.conn) banner("err", esc(e.message)); }
  }

  // ---------- 附件 ----------
  function renderAtts() {
    if (viewer) viewer.attachments(S.atts);
    const box = $("atts"); box.innerHTML = "";
    S.atts.forEach((a, i) => {
      const c = el("span", "att");
      c.title = a.tip || a.title || a.path || a.name;
      if (a.kind === "image" && a.thumb) { const im = el("img"); im.src = a.thumb; im.alt = ""; c.appendChild(im); }
      else c.appendChild(el("span", "ci k" + (a.cls ? " " + a.cls : ""), a.icon || (a.kind === "image" ? IC.media : a.kind === "text" ? IC.text : IC.file)));
      c.appendChild(el("span", "n", esc(a.name)));
      if (a.kind === 'image') {
        c.style.cursor = 'pointer'; c.title = '预览并标注 · ' + a.name;
        c.tabIndex = 0;
        c.onclick = e => { if (!e.target.closest('button')) drawImage(a); };
        c.onkeydown = e => { if (e.target === c && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); drawImage(a); } };
      }
      const x = el("button", "x", VI.close); x.title = "移除";
      x.onclick = () => { S.atts.splice(i, 1); renderAtts(); };
      c.appendChild(x);
      box.appendChild(c);
    });
    updateSend();
  }
  async function addPath(p, name) {
    if (!p) return;
    if (S.atts.some((a) => a.path === p)) return;
    const isImg = IMG_EXT.test(p);
    const a = { kind: isImg ? "image" : "file", path: p, name: name || p.split(/[\\/]/).pop() };
    S.atts.push(a);
    renderAtts();
    if (isImg && fb) { try { a.thumb = await fb.thumb(p); renderAtts(); } catch {} }
  }
  function addImage(r) { if (!r || !r.path) return; S.atts.push({ kind: "image", path: r.path, name: r.name || "截图.png", thumb: r.thumb, title: `${r.name}（${r.width}×${r.height}）` }); renderAtts(); }
  function addText(text, name, title) { S.atts.push({ kind: "text", text, name, title: title || text.slice(0, 300) }); renderAtts(); }
  async function doCapture() {
    if (!fb) return toast("这里不能截图。", true);
    const b = $("aShot"), owner = panelOwner();
    if (b.disabled) return;
    b.disabled = true;
    try {
      if (viewer) return viewer.capture();
      const shot = await fb.capture('region');
      if (shot?.path && onPanel(owner)) addImage(shot);
    } catch (e) { toast('截图失败：' + (e.message || e), true); }
    finally { b.disabled = false; }
  }
  async function doClipboard() {
    if (!fb) return;
    try {
      const c = await fb.clipboard();
      if (!c) return;
      let n = 0;
      if (c.image) { addImage({ ...c.image, name: "剪贴板图片.png" }); n++; }
      for (const f of c.files || []) { await addPath(f); n++; }
      if (!n && c.text && c.text.trim()) { const t = $("input"); t.setRangeText(c.text, t.selectionStart, t.selectionEnd, "end"); autosize(); n++; }
    } catch (e) { toast("读取剪贴板失败：" + (e.message || e), true); }
  }
  function drawImage(old, capture) {
    if (viewer) return viewer.draw(old);
    if (!fb) return toast('面板不可用。',true);
    const owner = panelOwner(), file = old || capture;
    function check() {
      if (!onPanel(owner) || (old && !S.atts.includes(old))) throw Error('原会话或附件已变化。');
      if (!old && S.atts.filter(a => a.kind === 'image').length >= 8) throw Error('每次最多发送 8 张图片。');
    }
    window.allDeInk.open({ bindTitle:bindPanelDrag, doneLabel:'完成', title:old?.name || '截图标注', source:() => fb.editImage(file.path), async commit(blob) {
      check();
      const saved = await fb.pasteImage(new Uint8Array(await blob.arrayBuffer()));
      check();
      if (!saved?.path) throw Error('未能保存图片。');
      const next = {kind:'image',name:'标注.png',path:saved.path,thumb:saved.thumb};
      if (old) S.atts.splice(S.atts.indexOf(old),1,next); else S.atts.push(next);
      renderAtts();
      requestAnimationFrame(() => $('input').focus());
    }});
  }
  $("aShot").onclick = () => doCapture();
  // ---------- 添加上下文（与聊天输入栏 "+" 下拉同一套：文件 / 符号 / 问题 / 终端，可多选） ----------
  const CX = { open: false, data: null, remote: { q: "", files: [], folders: [], symbols: [], pending: false }, checked: new Map(), rows: [], focus: -1, nav: false, timer: 0, seq: 0, busy: false };
  const SYM_IC = { 0: "\ueb60", 1: "\uea8b", 2: "\uea8b", 3: "\uea8b", 4: "\ueb5b", 5: "\uea8c", 6: "\ueb65", 7: "\ueb5f", 8: "\uea8c", 9: "\uea95", 10: "\ueb61", 11: "\uea8c", 12: "\uea88", 13: "\ueb5d", 14: "\ueb8d", 15: "\uea90", 16: "\uea8f", 17: "\uea8a", 18: "\uea8b", 19: "\uea93", 20: "\uea8f", 21: "\ueb5e", 22: "\uea91", 23: "\uea86", 24: "\ueb64", 25: "\uea92" };
  const cxMatch = (q, ...parts) => !q || parts.some((p) => p && String(p).toLowerCase().includes(q));
  function ctxChip(it) {
    const c = it.item;
    const key = it.key;
    if (S.atts.some((a) => a.key === key)) return;
    S.atts.push({ kind: "ctx", key, ctx: c, name: c.name || it.chip || it.name, icon: it.ic, cls: it.cls || "", tip: it.tip || (it.path ? it.name + " — " + it.path : it.name) });
  }
  function cxFoot(msg) {
    const n = CX.checked.size, cur = CX.rows[CX.focus];
    if (viewer) {
      $("cxSum").textContent = cur ? "Enter 执行当前操作" : "";
      $("cxAdd").disabled = !cur;
      $("cxAdd").textContent = "确定";
      return;
    }
    $("cxSum").textContent = msg ?? (n ? "已选 " + n + " 项" : "未选择（Enter 添加当前行）");
    $("cxAdd").disabled = !n && !(cur && !cur._it.action);
    $("cxAdd").textContent = n ? "添加 (" + n + ")" : "添加";
  }
  function cxFocus(i, reveal) {
    if (!CX.rows.length) { CX.focus = -1; cxFoot(); return; }
    CX.focus = Math.max(0, Math.min(CX.rows.length - 1, i));
    CX.rows.forEach((r, k) => r.classList.toggle("focused", k === CX.focus));
    if (reveal) CX.rows[CX.focus].scrollIntoView({ block: "nearest" });
    cxFoot();
  }
  function cxToggle(row) {
    const it = row._it; if (it.action) return;
    if (CX.checked.has(it.key)) CX.checked.delete(it.key); else CX.checked.set(it.key, it);
    row.classList.toggle("checked", CX.checked.has(it.key));
    row.setAttribute("aria-selected", String(CX.checked.has(it.key)));
    cxFoot();
  }
  function cxRender() {
    const list = $("cxList"), q = $("cxQ").value.trim().toLowerCase();
    const prev = CX.rows[CX.focus]?._it.key;
    list.innerHTML = ""; CX.rows = [];
    const header = (ic, label, n) => { const h = el("div", "cx-h", `<span class="ci">${ic}</span><span>${esc(label)}</span><span class="cnt">${n}</span>`); list.appendChild(h); };
    const empty = (t) => list.appendChild(el("div", "cx-empty", esc(t)));
    const addRow = (it) => {
      const row = el("div", "cx-row" + (it.action ? " action" : "") + (CX.checked.has(it.key) ? " checked" : ""));
      row.setAttribute("role", "option");
      if (!it.action) row.setAttribute("aria-selected", String(CX.checked.has(it.key)));
      row.title = it.tip || (it.path ? it.name + " — " + it.path : it.name);
      row.innerHTML = `<span class="cx-cb"><span class="ci">${IC.check}</span></span><span class="ci${it.cls ? " " + it.cls : ""}">${it.ic}</span><span class="nm">${esc(it.name)}</span><span class="pt">${esc(it.path || "")}</span>`;
      row._it = it;
      row.addEventListener("mousedown", (e) => e.preventDefault());
      row.addEventListener("click", () => { cxFocus(CX.rows.indexOf(row), false); if (it.action) it.action(); else cxToggle(row); $("cxQ").focus(); });
      row.addEventListener("mousemove", () => { if (CX.rows[CX.focus] !== row) cxFocus(CX.rows.indexOf(row), false); });
      list.appendChild(row); CX.rows.push(row);
    };
    if (viewer) {
      // Same picker and keyboard navigation, with browser-owned inputs only.
      const actions = [
        [IC.goToFile, '选择文件…', () => viewer.pick(false)],
        [IC.folderOpened, '选择文件夹…', () => viewer.pick(true)],
        [IC.media, '区域截图', () => doCapture()],
        [IC.edit, '绘制', () => viewer.draw()],
        [IC.text, '从剪贴板添加', () => doClipboard()]
      ].filter(([, label]) => cxMatch(q, label));
      header(IC.files, '添加上下文', actions.length);
      for (const [ic, name, run] of actions) addRow({ key: name, name, ic, action: () => { closeCx(); void run(); } });
      if (!actions.length) empty('没有匹配的操作');
      else cxFocus(Math.max(0, CX.rows.findIndex(row => row._it.key === prev)), false);
      cxFoot();
      return;
    }
    const d = CX.data || {}, R = CX.remote;
    const fileIt = (f, tag) => ({ key: "file:" + f.uri, item: { type: "file", uri: f.uri, name: f.name }, ic: IC.file, name: f.name, path: (tag ? tag + " · " : "") + f.path });
    const rows = [], shown = new Set();
    if (d.current && cxMatch(q, d.current.name, d.current.path, "当前文件")) { rows.push(fileIt(d.current, "当前文件")); shown.add(d.current.uri); }
    if (d.selection) {
      const s = d.selection, [sl, , el2] = s.range, nm = s.name + ":" + sl + (el2 !== sl ? "-" + el2 : "");
      if (cxMatch(q, nm, s.path, "选区")) rows.push({ key: "sel:" + s.uri + ":" + s.range.join(","), item: { type: "file", uri: s.uri, range: s.range, name: nm }, ic: IC.selection, name: nm, path: "当前选区 · " + s.path });
    }
    for (const f of d.openEditors || []) if (cxMatch(q, f.name, f.path)) { rows.push(fileIt(f, "已打开")); shown.add(f.uri); }
    if (q && R.q === q) for (const f of R.files) if (!shown.has(f.uri)) { shown.add(f.uri); rows.push(fileIt(f, "")); }
    const fseen = new Set();
    for (const r of d.roots || []) if (cxMatch(q, r.name, r.path)) { fseen.add(r.uri); rows.push({ key: "folder:" + r.uri, item: { type: "folder", uri: r.uri, name: r.name }, ic: IC.rootFolder, name: r.name, path: "工作区文件夹" }); }
    if (q && R.q === q) for (const f of R.folders) if (!fseen.has(f.uri)) { fseen.add(f.uri); rows.push({ key: "folder:" + f.uri, item: { type: "folder", uri: f.uri, name: f.name }, ic: IC.folder, name: f.name, path: f.path }); }
    const acts = [
      { key: "act:file", action: () => cxPick(false), ic: IC.goToFile, name: "选择文件…", path: "" },
      { key: "act:folder", action: () => cxPick(true), ic: IC.folderOpened, name: "选择文件夹…", path: "" }
    ].filter((a) => cxMatch(q, a.name, "选择", "file", "folder", "文件"));
    header(IC.files, "文件", rows.length);
    rows.forEach(addRow);
    if (q && R.pending && R.q !== q) empty("正在搜索…");
    acts.forEach(addRow);
    if (q.length >= 2) {
      const syms = R.q === q ? R.symbols : [];
      header(IC.symbol, "符号", syms.length);
      for (const s of syms) addRow({ key: "sym:" + s.uri + ":" + (s.range ? s.range.join(",") : "") + ":" + s.name, item: { type: "file", uri: s.uri, range: s.range, name: s.name }, ic: SYM_IC[s.kind] || IC.symbol, name: s.name, path: (s.container ? s.container + " · " : "") + s.path + (s.line ? ":" + s.line : "") });
      if (!syms.length) empty(R.q === q && !R.pending ? "没有匹配的符号" : "正在查找符号…");
    }
    const probs = (d.problems || []).filter((p) => cxMatch(q, p.msg, p.name, p.path, p.src));
    if (probs.length || !q) {
      header(IC.warning, "问题", probs.length);
      for (const p of probs.slice(0, 100)) addRow({ key: "prob:" + p.uri + ":" + p.range.join(",") + ":" + p.msg, item: { type: "file", uri: p.uri, range: p.range, name: (p.name + ":" + p.line + " " + p.msg).slice(0, 160) }, ic: p.err ? IC.error : IC.warning, cls: p.err ? "err" : "warn", name: p.msg || p.name, path: p.path + ":" + p.line + (p.src ? " · " + p.src : ""), tip: (p.err ? "错误" : "警告") + "：" + p.msg + "\n" + p.path + ":" + p.line, chip: p.name + ":" + p.line });
      if (!probs.length) empty("没有错误或警告");
    }
    const terms = (d.terminals || []).filter((t) => cxMatch(q, t.title, t.lastCommand, "终端", "terminal"));
    if (terms.length || !q) {
      header(IC.terminal, "终端", terms.length);
      for (const t of terms) addRow({ key: "term:" + t.id, item: { type: "terminal", id: t.id, name: t.title || "终端 " + t.id }, ic: IC.terminal, name: t.title || "终端 " + t.id, path: t.hasSelection ? "含选中内容" : t.lastCommand ? "$ " + t.lastCommand : "" });
      if (!terms.length) empty("没有打开的终端");
    }
    if (!CX.rows.length && q) empty("没有匹配「" + $("cxQ").value.trim() + "」的内容");
    const keep = prev ? CX.rows.findIndex((r) => r._it.key === prev) : -1;
    cxFocus(keep >= 0 ? keep : 0, false);
  }
  function cxRemote(raw) {
    const q = raw.trim().toLowerCase(), seq = ++CX.seq;
    if (!q) { CX.remote = { q: "", files: [], folders: [], symbols: [], pending: false }; return; }
    api("/fb/api/ctx-search?q=" + encodeURIComponent(raw.trim())).then((r) => {
      if (seq !== CX.seq || !CX.open) return;
      CX.remote = { q, files: r.files || [], folders: r.folders || [], symbols: r.symbols || [], pending: false };
      cxRender();
    }).catch(() => { if (seq === CX.seq) { CX.remote = { q, files: [], folders: [], symbols: [], pending: false }; if (CX.open) cxRender(); } });
  }
  function cxAddItems(items) {
    if (!items.length) return;
    for (const it of items) ctxChip(it);
    renderAtts(); closeCx(); $("input").focus();
  }
  function cxAddSelected() {
    if (CX.checked.size) return cxAddItems([...CX.checked.values()]);
    const row = CX.rows[CX.focus]; if (!row) return;
    if (row._it.action) return row._it.action();
    cxAddItems([row._it]);
  }
  async function cxPick(folder) {
    const keep = [...CX.checked.values()];
    closeCx();
    for (const it of keep) ctxChip(it);
    if (!fb || !fb.pick) { renderAtts(); return toast("这里不能选择文件。", true); }
    let paths = [];
    try { paths = await fb.pick(!!folder); } catch (e) { toast("选择失败：" + (e.message || e), true); }
    for (const p of paths || []) {
      const nm = p.split(/[\\/]/).pop() || p;
      if (folder) ctxChip({ key: "folder:" + p, item: { type: "folder", path: p, name: nm }, ic: IC.folder, name: nm, path: p });
      else if (IMG_EXT.test(p)) await addPath(p, nm);
      else ctxChip({ key: "file:" + p, item: { type: "file", path: p, name: nm }, ic: IC.file, name: nm, path: p });
    }
    renderAtts(); $("input").focus();
  }
  async function openCx() {
    const box = $("cx");
    CX.open = true; CX.checked.clear(); CX.nav = false; CX.remote = { q: "", files: [], folders: [], symbols: [], pending: false };
    $("cxQ").value = ""; $("aAdd").classList.add("on"); $("aAdd").setAttribute("aria-expanded", "true");
    closeCtxm(); closeModelPicker();
    const appRect = $("app").getBoundingClientRect(), r = $("aAdd").getBoundingClientRect();
    box.style.left = Math.max(8, Math.min(r.left - appRect.left, appRect.width - Math.min(340, appRect.width - 20) - 8)) + "px";
    box.style.bottom = (appRect.bottom - r.top + 5) + "px";
    box.style.maxHeight = Math.max(160, Math.min(340, r.top - appRect.top - 48)) + "px";
    showPopEl(box);
    CX.data = CX.data || {};
    cxRender(); $("cxQ").focus();
    if (viewer) return;
    try { CX.data = await api("/fb/api/ctx"); } catch (e) { cxFoot("读取上下文失败：" + e.message); return; }
    if (CX.open) cxRender();
  }
  function closeCx() {
    if (!CX.open) return;
    CX.open = false; CX.seq++; clearTimeout(CX.timer);
    hidePopEl($("cx")); $("aAdd").classList.remove("on"); $("aAdd").setAttribute("aria-expanded", "false");
  }
  $("aAdd").onclick = (e) => { e.stopPropagation(); if (CX.open) closeCx(); else openCx(); };
  $("cxAdd").addEventListener("mousedown", (e) => e.preventDefault());
  $("cxAdd").onclick = () => cxAddSelected();
  $("cxQ").addEventListener("input", () => {
    CX.nav = false; clearTimeout(CX.timer);
    if (viewer) { cxRender(); $("cxList").scrollTop = 0; return; }
    const v = $("cxQ").value;
    if (v.trim()) { CX.remote = { ...CX.remote, pending: true }; CX.timer = setTimeout(() => cxRemote(v), 150); }
    else { CX.seq++; CX.remote = { q: "", files: [], folders: [], symbols: [], pending: false }; }
    cxRender(); $("cxList").scrollTop = 0;
  });
  $("cx").addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    const k = e.key;
    if (k === "Escape") { e.preventDefault(); e.stopPropagation(); closeCx(); $("input").focus(); }
    else if (k === "ArrowDown") { e.preventDefault(); CX.nav = true; cxFocus(CX.focus + 1, true); }
    else if (k === "ArrowUp") { e.preventDefault(); CX.nav = true; cxFocus(CX.focus - 1, true); }
    else if (k === "PageDown") { e.preventDefault(); CX.nav = true; cxFocus(CX.focus + 10, true); }
    else if (k === "PageUp") { e.preventDefault(); CX.nav = true; cxFocus(CX.focus - 10, true); }
    else if (k === " " && (CX.nav || !$("cxQ").value) && CX.rows[CX.focus]) { e.preventDefault(); const row = CX.rows[CX.focus]; if (row._it.action) row._it.action(); else cxToggle(row); }
    else if (k === "Enter") { e.preventDefault(); cxAddSelected(); }
  });
  document.addEventListener("mousedown", (e) => { if (CX.open && !e.target.closest("#cx") && !e.target.closest("#aAdd")) closeCx(); }, true);
  addEventListener("blur", () => closeCx());
  let dragDepth = 0;
  addEventListener("dragenter", (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { dragDepth++; $("drop").classList.remove("hidden"); e.preventDefault(); } });
  addEventListener("dragleave", () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $("drop").classList.add("hidden"); });
  addEventListener("dragover", (e) => { e.preventDefault(); });
  addEventListener("drop", async (e) => {
    e.preventDefault(); dragDepth = 0; $("drop").classList.add("hidden");
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) { const t = e.dataTransfer?.getData("text/plain"); if (t) addText(t, `拖入文本 · ${t.length} 字`); return; }
    if (viewer) return viewer.importFiles(files);
    for (const f of files) { const p = fb ? fb.pathForFile(f) : ""; if (p) await addPath(p, f.name); else toast("拿不到文件路径：" + f.name, true); }
  });
  $("input").addEventListener("paste", async (e) => {
    const dt=e.clipboardData;if(!dt||!fb)return;
    const files=[...dt.files]; if(!files.length)for(const it of dt.items){const f=it.kind==="file"&&it.getAsFile();if(f)files.push(f);}
    if(!files.length)return;e.preventDefault();const text=dt.getData("text/plain"),input=$("input");
    if(text){input.setRangeText(text,input.selectionStart,input.selectionEnd,"end");input.dispatchEvent(new Event("input",{bubbles:true}));}
    if(files.length>8){toast("一次最多粘贴 8 个文件",true);return;}
    if (viewer) return viewer.importFiles(files);
    for(const f of files){try{const p=fb.pathForFile(f);if(p){await addPath(p,f.name);continue;}
      if(!/^image\/(png|jpeg|gif|webp|bmp)$/.test(f.type))throw Error("此剪贴板附件没有可用的文件路径，请用选择文件");
      if(f.size>12*1024*1024)throw Error("图片超过 12 MiB");let png=f;
      if(f.type!=="image/png"){const bm=await createImageBitmap(f);try{if(bm.width*bm.height>16e6)throw Error("图片尺寸过大");const c=document.createElement("canvas");c.width=bm.width;c.height=bm.height;c.getContext("2d").drawImage(bm,0,0);png=await new Promise(resolve=>c.toBlob(resolve,"image/png"));}finally{bm.close();}}
      if(!png)throw Error("图片无法解码");const r=await fb.pasteImage(new Uint8Array(await png.arrayBuffer()));addImage({...r,name:f.name||"剪贴板图片.png"});
    }catch(err){toast("粘贴失败："+(err?.message||err),true);}}
  });

  // ---------- 语音输入（录音后交给电脑上的语音识别服务） ----------
  const V = { active: null };
  function micUi() {
    const phase = V.active?.phase || "idle", b = $("bMic");
    b.classList.toggle("rec", phase === "starting" || phase === "recording");
    b.classList.toggle("busy", phase === "stopping" || phase === "recognizing");
    b.setAttribute("aria-pressed", String(phase === "recording"));
    b.title = ({ idle:"语音输入", starting:"正在打开，点击取消", recording:"正在听，点击结束录音", stopping:"正在停止，点击取消", recognizing:"正在识别，点击取消" })[phase];
  }
  function stopTracks(stream) { for (const t of stream?.getTracks() || []) { try { t.stop(); } catch {} } }
  async function loopAction(id, action) {
    const url = "/fb/api/asr-loop?action=" + action + "&loop=" + encodeURIComponent(id);
    const r = await fetch(url, {method:"POST", headers:{"x-ocfb-token":T}, cache:"no-store", keepalive:action === "cancel"});
    if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || "无法停止系统录音");
  }
  function discardLoop(s) {
    const id = s.loop; s.loop = "";
    if (id) void loopAction(id, "cancel").catch(e => { if (!document.hidden) toast(e.message, true); });
  }
  function cancelVoice(s = V.active) {
    if (!s) return;
    if (V.active === s) V.active = null;
    s.ctrl.abort(); clearTimeout(s.limit); clearTimeout(s.stopTimer);
    if (s.vizStop) { try { s.vizStop(); } catch {} s.vizStop = null; }
    if (s.rec) { s.rec.onstop = s.rec.ondataavailable = s.rec.onerror = null; try { if (s.rec.state !== "inactive") s.rec.stop(); } catch {} }
    stopTracks(s.stream); s.stream = null; s.chunks.length = 0;
    s.stopped?.(); s.stopped = null; if (!viewer) discardLoop(s); micUi();
  }
  async function finishVoice(s) {
    if (s !== V.active || s.phase !== "recording") return;
    s.phase = "stopping"; clearTimeout(s.limit); micUi();
    try {
      const flushed = new Promise((resolve, reject) => {
        if (!s.rec || s.rec.state === "inactive") return resolve();
        s.stopped = resolve;
        s.stopTimer = setTimeout(() => reject(Error("录音结束超时，请重试")), 2500);
        s.rec.stop();
      });
      stopTracks(s.stream);  // do not wait for onstop, an upload or a model before releasing the microphone
      await Promise.all([flushed, !viewer && s.loop ? loopAction(s.loop, "stop") : Promise.resolve()]);
      clearTimeout(s.stopTimer);
      if (s !== V.active) return;
      const type = s.rec?.mimeType || "audio/webm", blob = new Blob(s.chunks, {type}); s.chunks.length = 0;
      if (s.src !== "system" && blob.size < 1200) return;
      s.phase = "recognizing"; micUi();
      let j;
      if (viewer) {
        j = await viewer.asr(blob, type.split(";")[0], s.lang, s.ctrl.signal);
        if (s !== V.active) return;
      } else {
        const qs = new URLSearchParams({lang:s.lang}); if (s.loop) { qs.set("source", s.src); qs.set("loop", s.loop); }
        const r = await fetch("/fb/api/asr?" + qs, {method:"POST", headers:{"x-ocfb-token":T,"content-type":type.split(";")[0]}, body:s.src === "system" ? null : blob, signal:s.ctrl.signal, cache:"no-store"});
        j = await r.json().catch(() => ({})); if (s !== V.active) return;
        if (!r.ok) throw Error(j.error || ("识别失败（" + r.status + "）"));
      }
      const text = String(j?.text || "").trim();
      if (text) { const input = $("input"); input.setRangeText(text,input.selectionStart,input.selectionEnd,"end"); autosize(); input.focus(); }
      else toast("没有听清，再说一次。");
    } catch (e) { if (s === V.active) toast("语音输入：" + (e.message || e), true); }
    finally { if (s === V.active) cancelVoice(s); }
  }
  async function micToggle() {
    if (viewer && !viewer.canVoice()) { toast("当前访问账号没有语音权限。", true); return; }
    const old = V.active;
    if (old) { if (old.phase === "recording") void finishVoice(old); else cancelVoice(old); return; }
    const s = {phase:"starting", ctrl:new AbortController(), chunks:[], loop:"", rec:null, stream:null};
    V.active = s; micUi(); // claim button ownership before the first await
    void api("/fb/api/voice-warm", {}).catch(() => {});
    try {
      const d = await loadDict(); if (s !== V.active) return;
      s.src = !viewer && ["mix","system"].includes(d.source) ? d.source : "mic"; s.lang = d.language || "zh";
      if (s.src !== "system") {
        const md = navigator.mediaDevices; if (!md?.getUserMedia || !window.MediaRecorder) throw Error(window.isSecureContext ? "用不了麦克风。" : "浏览器要求 HTTPS 或 localhost 才能调用麦克风。");
        const audio = {echoCancellation:true,noiseSuppression:true};
        if (d.micLabel) { const m = (await listMics(false)).find(x => x.label === d.micLabel); if (m) audio.deviceId = {exact:m.deviceId}; }
        if (s !== V.active) return;
        const stream = await md.getUserMedia({audio}); if (s !== V.active) { stopTracks(stream); return; }
        s.stream = stream;
        for (const t of stream.getAudioTracks()) t.addEventListener("ended", () => { if (s === V.active && (s.phase === "starting" || s.phase === "recording")) cancelVoice(s); }, {once:true});
      }
      if (!viewer && s.src !== "mic") {
        const result = await api("/fb/api/asr-loop", {}); s.loop = result.id || "";
        if (s !== V.active) { discardLoop(s); return; }
        if (!s.loop || result.error) throw Error(result.error || "无法打开系统声音。");
      }
      if (s.stream) {
        s.vizStop = attachDictationViz(s.stream);
        const mime = ["audio/webm;codecs=opus","audio/webm","audio/ogg;codecs=opus"].find(t => MediaRecorder.isTypeSupported(t));
        const rec = s.rec = new MediaRecorder(s.stream, mime ? {mimeType:mime} : undefined);
        rec.ondataavailable = e => { if (s === V.active && e.data?.size) s.chunks.push(e.data); };
        rec.onerror = () => { if (s === V.active) { toast("录音设备出错，录音已停止。", true); cancelVoice(s); } };
        rec.onstop = () => { stopTracks(s.stream); if (s.stopped) s.stopped(); else if (s === V.active) cancelVoice(s); };
        rec.start();
      }
      s.phase = "recording"; micUi();
      if (s.loop) s.limit = setTimeout(() => { void finishVoice(s); }, 165000);
    } catch (e) { if (s === V.active) { toast("无法开始语音输入：" + (e.message || e), true); cancelVoice(s); } }
  }
  let syncMic = () => {
    if (!viewer) return;
    const enabled = viewer.canVoice();
    $("bMic").style.display = enabled ? "" : "none";
    if (!enabled) {
      if (V.active) cancelVoice(V.active);
      if (typeof LV !== "undefined" && LV.enabled) void setLiveVoice(false, true);
    }
  };
  if (viewer) syncMic();
  $("bMic").onclick = () => { void micToggle(); };
  addEventListener("pagehide", () => cancelVoice());
  // ---------- 麦克风右键菜单（与聊天麦克风右键菜单相同：麦克风 / 识别声音 / 识别语言，设置共用） ----------
  const MIC_SRC = [["mic", "只识别麦克风"], ["mix", "麦克风 + 电脑声音"], ["system", "只识别电脑声音"]];
  const MIC_LANG = [["zh", "中文"], ["auto", "自动识别"], ["en", "英文"], ["ja", "日语"], ["ko", "韩语"]];
  V.dict = { mic: "", micLabel: "", source: "mic", language: "zh" };
  async function loadDict() { try { V.dict = await api("/fb/api/dictation"); } catch {} return V.dict; }
  async function setDict(key, value) { try { V.dict = await api("/fb/api/dictation", { key, value }); } catch (e) { toast(e.message, true); } }
  async function listMics(probe) {
    const md = navigator.mediaDevices; if (!md || !md.enumerateDevices) return [];
    let ds = await md.enumerateDevices().catch(() => []);
    if (probe && ds.some((d) => d.kind === "audioinput") && !ds.some((d) => d.kind === "audioinput" && d.label)) {
      try { const s = await md.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); ds = await md.enumerateDevices(); } catch {}
    }
    const seen = new Set();
    return ds.filter((d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications" && !seen.has(d.deviceId) && seen.add(d.deviceId));
  }
  // ---------- 模型选择与思考强度/额外配置（在悬浮球中统一收纳进 #bSession 菜单；LAN viewer 保留独立按钮） ----------
  function rememberFbModelMeta(m) {
    if (!m || !m.identifier) return;
    const snap = { identifier: m.identifier, vendor: m.vendor || "allde", id: m.id || "", name: m.name || m.id || m.identifier, detail: m.detail || "" };
    if (viewer) viewer.selectionMeta = snap;
    else { try { localStorage.setItem("ocfb.modelMeta:draft", JSON.stringify(snap)); } catch {} }
  }
  function buildFbGoneModel(identifier) {
    if (!identifier) return null;
    let saved = viewer ? viewer.selectionMeta : null;
    if (!saved && !viewer) {
      try { saved = JSON.parse(localStorage.getItem("ocfb.modelMeta:draft") || "null"); } catch { saved = null; }
    }
    if (saved && saved.identifier === identifier) {
      return { ...saved, _gone: true };
    }
    const slash = identifier.indexOf("/");
    const vendor = slash > 0 ? identifier.slice(0, slash) : "allde";
    const rawId = slash > 0 ? identifier.slice(slash + 1) : identifier;
    const sep = rawId.indexOf("::");
    let tail = sep >= 0 ? rawId.slice(sep + 2) : rawId;
    try { tail = decodeURIComponent(tail); } catch {}
    return { identifier, vendor, id: rawId, name: tail || identifier, detail: "", _gone: true };
  }
  function curModel() {
    const ms = (S.st && S.st.models) || [];
    const sessionWant = S.key && S.st && S.st.model ? String(S.st.model) : "";
    const draftWant = (viewer ? viewer.selection : localStorage.getItem("ocfb.model:draft")) || "";
    const targetId = draftWant || sessionWant;
    if (targetId) {
      const hit = ms.find((m) => m.identifier === targetId);
      if (hit) { rememberFbModelMeta(hit); return hit; }
      return buildFbGoneModel(targetId);
    }
    return ms[0] || null;
  }
  function renderModel() {
    const b = $("bModel");
    const m = curModel();
    if (b) {
      b.querySelector(".nm").textContent = m ? (m._gone ? m.name + "（已下线）" : m.name) : "模型";
      b.title = m ? (m._gone ? m.name + " · 该模型已不存在或已下线（未自动切换）" : m.name + (m.detail ? " · " + m.detail : "")) : "选择模型";
      b.style.display = "none";
    }
    renderSessionBtn();
    loadCfg();
  }
  let cfgSeq = 0, cfgWriteGen = 0, cfgWriting = 0;
  async function loadCfg() {
    if (cfgWriting > 0) return;
    const m = curModel(), seq = ++cfgSeq, wg = cfgWriteGen, owner = panelOwner();
    if (!m) { S.cfg = null; renderCfg(); return; }
    try {
      const r = await api("/fb/api/model-config?model=" + encodeURIComponent(m.identifier) + (owner.key ? "&key=" + owner.key : ""));
      if (!onPanel(owner) || seq !== cfgSeq || cfgWriting > 0 || wg !== cfgWriteGen) return;
      S.cfg = r && r.model === m.identifier ? r : null;
      if (viewer && !owner.key && S.cfg) applyDraftOptions(S.cfg);
    } catch { if (seq === cfgSeq && cfgWriting === 0 && wg === cfgWriteGen) S.cfg = null; }
    renderCfg();
  }
  function cfgLabel(sec) { const o = (sec.options || []).find((x) => String(x.value) === String(sec.value)); return o ? o.label : (sec.value == null ? "" : String(sec.value)); }
  function summarizeCfgSections(secs) {
    if (!Array.isArray(secs) || !secs.length) return { visible: false, rowTitle: "思考强度", summary: "", detail: "" };
    const eff = secs.find((s) => s.group === "navigation" && s.value != null);
    const extras = [];
    for (const s of secs) {
      if (s.group === "speed" && s.value != null && String(s.value) !== String(s.defaultValue)) extras.push(cfgLabel(s));
      else if (s.group === "ocToggle") { for (const t of s.toggles || []) if (t.value === "on") extras.push(t.title); }
      else if (s.group === "ocParam" && s.shown && (!eff || String(s.value) !== String(s.defaultValue))) extras.push(s.shown);
      else if (s.group === "tokens" && s.value != null && !eff) extras.push(cfgLabel(s));
    }
    const baseText = eff ? cfgLabel(eff) : "";
    const summary = baseText
      ? (extras.length ? baseText + " · " + extras.slice(0, 2).join("+") : baseText)
      : (extras.join(" · ") || (secs.find((s) => s.title) || {}).title || "默认");
    const rowTitle = eff ? (eff.title || "思考强度") : "额外配置";
    const detail = secs.map((s) => {
      if (s.group === "ocToggle") return s.title + "：" + ((s.toggles || []).filter((t) => t.value === "on").map((t) => t.title).join("、") || "无");
      if (s.group === "ocParam") return (s.rawTitle || s.title) + "：" + (s.shown || "未设置");
      return s.title + "：" + cfgLabel(s);
    }).join("\n");
    return { visible: true, rowTitle, summary, detail };
  }
  function renderCfg() {
    const b = $("bCfg");
    if (b) b.style.display = "none";
    renderSessionBtn();
  }
  function applyDraftOptions(cfg) {
    const values = draftOptions.get(cfg.model) || {};
    for (const s of cfg.sections || []) for (const row of s.group === "ocToggle" ? s.toggles || [] : [s]) {
      if (Object.hasOwn(values, row.key)) row.value = values[row.key];
    }
  }
  async function setCfg(owner, model, key, value) {
    const m = curModel(); if (!onPanel(owner) || !m || m.identifier !== model || S.cfg?.model !== model) return false;
    const seq = ++cfgSeq;
    cfgWriteGen++;
    cfgWriting++;
    try {
      const r = await api("/fb/api/setting", { what: "modelConfig", chatKey: owner.key || "", model, key, value });
      if (!onPanel(owner) || seq !== cfgSeq) return false;
      if (r.config && r.config.model === curModel()?.identifier) { S.cfg = r.config; renderCfg(); }
      return true;
    } catch (e) { toast(e.message, true); loadCfg(); return false; }
    finally { cfgWriting = Math.max(0, cfgWriting - 1); }
  }
  function askInlineInput(anchor, opts) {
    closeCtxm();
    const pop = el("div", "ctxm");
    pop.style.cssText = "padding:8px 10px;min-width:248px;max-width:310px";
    const hd = el("div", "gh", esc(opts.title || "输入"));
    hd.style.padding = "0 0 5px";
    const inp = el("input");
    inp.type = opts.numeric ? "number" : "text";
    if (opts.min != null) inp.min = String(opts.min);
    inp.value = String(opts.value ?? "");
    inp.placeholder = opts.placeholder || "";
    inp.spellcheck = false;
    inp.style.cssText = "width:100%;height:26px;padding:0 8px;border-radius:4px;border:1px solid var(--input-border);background:var(--input-bg);color:var(--fg);font:12px inherit;outline:none";
    const actRow = el("div", "", "");
    actRow.style.cssText = "display:flex;justify-content:flex-end;gap:6px;margin-top:7px";
    const bClear = opts.allowClear ? el("button", "btn sec", "清空") : null;
    const bCancel = el("button", "btn sec", "取消");
    const bOk = el("button", "btn", "确定");
    for (const btn of [bClear, bCancel, bOk]) if (btn) btn.style.cssText = "height:22px;padding:0 9px;font-size:11.5px";
    const commit = (val) => { closeCtxm(); opts.onCommit && opts.onCommit(val); };
    if (bClear) bClear.onclick = () => commit("");
    bCancel.onclick = () => closeCtxm();
    bOk.onclick = () => commit(inp.value.trim());
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); commit(inp.value.trim()); }
      else if (e.key === "Escape") { e.preventDefault(); closeCtxm(); }
    });
    if (bClear) actRow.appendChild(bClear);
    actRow.append(bCancel, bOk);
    pop.append(hd, inp, actRow);
    document.body.appendChild(pop);
    const rect = (anchor || $("bSession") || $("bCfg")).getBoundingClientRect(), ab = $("app").getBoundingClientRect();
    pop.style.top = Math.max(ab.top + 6, rect.top - pop.offsetHeight - 5) + "px";
    pop.style.left = Math.max(ab.left + 6, Math.min(rect.left, ab.right - pop.offsetWidth - 6)) + "px";
    setTimeout(() => { inp.focus(); inp.select(); }, 0);
  }
  function buildCfgMenuItems(getSections, onSet, anchor) {
    const secs = getSections() || [];
    const items = [];
    for (const s of secs) {
      if (items.length) items.push("-");
      if (s.group === "ocParam" && s.control === "switch") {
        items.push({ label: s.title, desc: s.description || "", checked: s.value === "true", toggle: async (next) => {
          if (!(await onSet(s.key, next ? "true" : "false"))) return !next;
          const now = (getSections() || []).find((x) => x.key === s.key);
          return now ? now.value === "true" : next;
        } });
        continue;
      }
      items.push({ header: s.title });
      if (s.group === "ocToggle") {
        for (const t of s.toggles || []) items.push({ label: t.title, desc: t.description || "", checked: t.value === "on", toggle: async (next) => {
          if (!(await onSet(t.key, next))) return !next;
          const cur = ((getSections() || []).find((x) => x.group === "ocToggle") || {}).toggles || [];
          const now = cur.find((x) => x.key === t.key);
          return now ? now.value === "on" : next;
        } });
      } else if (s.group === "ocParam") {
        if (s.control === "single" || (s.control === "number" && Array.isArray(s.options) && s.options.length)) {
          for (const o of s.options || []) items.push({ label: o.label + (String(o.value) === String(s.defaultValue) && String(o.value) !== "" ? "（默认）" : ""), checked: String(o.value) === String(s.value), run: () => onSet(s.key, o.value) });
          if (s.control === "number" && s.value && !s.required) items.push({ label: "清除（不发送）", keepOpen: true, run: () => onSet(s.key, "") });
        } else if (s.control === "multi") {
          let sel = [];
          try { sel = JSON.parse(s.value || "[]"); } catch {}
          for (const o of s.options || []) {
            items.push({ label: o.label, checked: sel.includes(o.value), toggle: async (next) => {
              let curArr = [];
              const latest = (getSections() || []).find((x) => x.key === s.key);
              try { curArr = JSON.parse((latest ? latest.value : s.value) || "[]"); } catch {}
              const nextArr = (s.options || []).map((x) => x.value).filter((v) => v === o.value ? next : curArr.includes(v));
              const ok = await onSet(s.key, nextArr.length ? JSON.stringify(nextArr) : "");
              return ok ? next : !next;
            } });
          }
        } else {
          items.push({ label: s.value ? `${s.shown || s.value}（点此修改…）` : "未设置（点此输入…）", run: () => askInlineInput(anchor, {
            title: s.title, value: s.value || "", placeholder: s.description || "留空表示不发送该参数", allowClear: !!s.value && !s.required,
            onCommit: (v) => void onSet(s.key, v)
          }) });
        }
      } else {
        for (const o of s.options || []) items.push({ label: o.label + (String(o.value) === String(s.defaultValue) ? "（默认）" : ""), checked: String(o.value) === String(s.value), run: () => onSet(s.key, o.value) });
      }
    }
    return items;
  }
  function cfgMenu() {
    if (document.querySelector(".ctxm.cfgm:not(.pop-leave)")) { closeCtxm(); return; }
    closeCtxm(); closeCx(); closeModelPicker();
    const secs = (S.cfg && S.cfg.sections) || [];
    if (!secs.length) return;
    const owner = panelOwner(), model = S.cfg.model;
    const a = $("bCfg");
    const items = buildCfgMenuItems(() => (S.cfg && S.cfg.sections) || [], (k, v) => setCfg(owner, model, k, v), a);
    const rect = a.getBoundingClientRect(), ab = $("app").getBoundingClientRect();
    const m = ctxmBuild(items, rect.left, rect.top, null);
    m.classList.add("cfgm");
    m.style.top = Math.max(ab.top + 6, rect.top - m.offsetHeight - 5) + "px";
    m.style.left = Math.max(ab.left + 6, Math.min(rect.left, ab.right - m.offsetWidth - 6)) + "px";
    a.classList.add("open"); a.setAttribute("aria-expanded", "true");
    const obs = new MutationObserver(() => {
      if (!m.isConnected || m.classList.contains("pop-leave")) {
        a.classList.remove("open"); a.setAttribute("aria-expanded", "false"); obs.disconnect();
      }
    });
    obs.observe(document.body, { childList: true });
    obs.observe(m, { attributes: true, attributeFilter: ["class"] });
  }
  $("bCfg").addEventListener("mousedown", (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); cfgMenu(); });
  $("bCfg").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cfgMenu(); } });
  // model-picker-unify-20261218：模型列表就是 Chat 的那一个（oc-model-picker.js）
  function closeModelPicker() { window.OcModelPicker?.close(); }
  function modelMenu(anchorOverride, pickerOpts) {
    const owner = panelOwner();
    const anchor = anchorOverride || $("bSession") || $("bModel");
    if (window.OcModelPicker.isOpen()) { closeModelPicker(); return; }
    closeCtxm(); closeCx();
    const cur = curModel();
    const selId = pickerOpts && Object.hasOwn(pickerOpts, "selected") ? pickerOpts.selected : (cur ? cur.identifier : "");
    const selModelObj = pickerOpts && Object.hasOwn(pickerOpts, "selectedModel") ? pickerOpts.selectedModel : (cur && cur._gone ? cur : null);
    anchor.classList.add("open");
    window.OcModelPicker.open({
      anchor,
      models: (S.st && S.st.models) || [],
      selected: selId,
      ...(selModelObj ? { selectedModel: selModelObj } : {}),
      bounds: () => $("app").getBoundingClientRect(),
      onSelect: pickerOpts?.onSelect || ((m) => { if (!onPanel(owner)) { closeModelPicker(); return; } if (viewer) viewer.selection = m.identifier; else localStorage.setItem("ocfb.model:draft", m.identifier); rememberFbModelMeta(m); renderModel(); }),
      ...(pickerOpts?.extras ? { extras: pickerOpts.extras, extraSelected: pickerOpts.extraSelected, onExtra: pickerOpts.onExtra } : {}),
      onManage: () => { api("/fb/api/manage-providers", {}).catch((e) => toast(e.message, true)); },
      loadAgents: () => api("/fb/api/subagents").then((r) => r && r.agents),
      openAgent: (id) => { api("/fb/api/subagent-open", { id }).catch((e) => toast(e.message, true)); },
      onClose: () => { anchor.classList.remove("open"); pickerOpts?.onClose?.(); }
    });
  }
  $("bModel").addEventListener("mousedown", (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); void modelMenu($("bModel")); });
  $("bModel").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void modelMenu($("bModel")); } });
  function closeCtxm() { document.querySelectorAll(".ctxm").forEach((m) => removePopEl(m)); }
  function ctxmBuild(items, x, y, parent) {
    const m = el("div", "ctxm"); m.setAttribute("role", "menu");
    for (const it of items) {
      if (it === "-") { m.appendChild(el("div", "sep")); continue; }
      if (it.header) { m.appendChild(el("div", "gh", esc(it.header))); continue; }
      if (it.toggle) {
        const r = el("div", "it sw-row", `<span class="lb">${esc(it.label)}</span><span class="oc-sw" role="switch" tabindex="0"></span>`);
        const sw = r.querySelector(".oc-sw");
        r.setAttribute("role", "menuitemcheckbox"); sw.title = it.label; if (it.desc) r.title = it.desc;
        const paint = (on) => { sw.classList.toggle("checked", !!on); sw.setAttribute("aria-checked", String(!!on)); r.setAttribute("aria-checked", String(!!on)); };
        paint(it.checked);
        let seq = 0;
        const flip = async (e) => { e.preventDefault(); e.stopPropagation(); const next = !sw.classList.contains("checked"); paint(next); const my = ++seq; const on = await it.toggle(next); if (my === seq && r.isConnected) paint(on); };
        r.addEventListener("mousedown", (e) => e.preventDefault());
        r.addEventListener("mouseenter", () => m.querySelectorAll(":scope > .it.open").forEach((o) => { o.classList.remove("open"); if (o._sub) removePopEl(o._sub); o._sub = null; }));
        r.addEventListener("click", flip);
        sw.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") flip(e); });
        m.appendChild(r); continue;
      }
      const r = el("div", "it" + (it.sub ? " has-sub" : ""));
      const radio = typeof it.checked === "boolean" && !it.sub;
      r.setAttribute("role", radio ? "menuitemradio" : "menuitem");
      if (radio) { r.setAttribute("aria-checked", String(!!it.checked)); r._radio = true; }
      r.innerHTML = `<span class="ck">${it.checked ? VI.checkRaw : ""}</span><span class="lb">${esc(it.label)}</span>${it.right ? `<span class="rt">${esc(it.right)}</span>` : ""}${it.sub ? `<span class="ar">${VI.chevSub}</span>` : ""}`;
      if (it.sub) {
        const open = () => {
          m.querySelectorAll(":scope > .it.open").forEach((o) => { if (o !== r) { o.classList.remove("open"); if (o._sub) removePopEl(o._sub); o._sub = null; } });
          if (r._sub) return;
          const rb = r.getBoundingClientRect();
          r.classList.add("open");
          m._openRow = r;
          r._sub = ctxmBuild(it.sub, rb.right - 2, rb.top - 4, m);
        };
        r.addEventListener("mouseenter", open);
        r.addEventListener("click", (e) => { e.stopPropagation(); open(); });
      } else {
        r.addEventListener("mouseenter", () => m.querySelectorAll(":scope > .it.open").forEach((o) => { o.classList.remove("open"); if (o._sub) removePopEl(o._sub); o._sub = null; }));
        r.addEventListener("click", (e) => {
          e.stopPropagation();
          if (!radio) { closeCtxm(); it.run && it.run(); return; }
          let a = r; while (a.previousElementSibling && a.previousElementSibling._radio) a = a.previousElementSibling;
          for (let x = a; x && x._radio; x = x.nextElementSibling) { const on = x === r; x.setAttribute("aria-checked", String(on)); const ck = x.querySelector(".ck"); if (ck) ck.innerHTML = on ? VI.checkRaw : ""; }
          if (parent && parent._openRow && it.parentLabel) { const lb = parent._openRow.querySelector(".lb"); if (lb) lb.textContent = it.parentLabel; }
          it.run && it.run();
        });
      }
      m.appendChild(r);
    }
    document.body.appendChild(m);
    const ab = $("app").getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    let left = x, top = y;
    if (left + w > ab.right - 6) left = parent ? Math.max(ab.left + 6, parent.getBoundingClientRect().left - w + 2) : Math.max(ab.left + 6, ab.right - w - 6);
    if (left < ab.left + 6) left = ab.left + 6;
    if (top + h > ab.bottom - 6) top = Math.max(ab.top + 6, ab.bottom - h - 6);
    if (top < ab.top + 6) top = ab.top + 6;
    m.style.left = left + "px"; m.style.top = top + "px";
    return m;
  }
  async function micMenu(x, y) {
    closeCtxm(); closeCx(); closeModelPicker();
    const [d, mics] = await Promise.all([loadDict(), listMics(true)]);
    const curLabel = d.micLabel || "";
    const micItems = [{ label: "系统默认", parentLabel: "麦克风：系统默认", checked: !curLabel, run: () => setDict("mic", "") }].concat(mics.map((m, i) => ({ label: m.label || "麦克风 " + (i + 1), parentLabel: "麦克风：" + (m.label || "麦克风 " + (i + 1)), checked: !!curLabel && m.label === curLabel, run: () => setDict("mic", m.label || "") })));
    const srcItems = MIC_SRC.map(([v, l]) => ({ label: l, parentLabel: "识别声音：" + l, checked: d.source === v, run: () => setDict("source", v) }));
    const langItems = MIC_LANG.map(([v, l]) => ({ label: l, parentLabel: "识别语言：" + l, checked: d.language === v, run: () => setDict("language", v) }));
    const srcLabel = (MIC_SRC.find(([v]) => v === d.source) || MIC_SRC[0])[1];
    const langLabel = (MIC_LANG.find(([v]) => v === d.language) || MIC_LANG[0])[1];
    const curVoice = getTtsVoice();
    const voiceShort = (TTS_VOICES.find(([v]) => v === curVoice) || TTS_VOICES[0])[1].split(" · ")[0];
    const voiceItems = TTS_VOICES.map(([v, l]) => ({
      label: l,
      parentLabel: "播报音色：" + l.split(" · ")[0],
      checked: curVoice === v,
      run: () => setTtsVoice(v)
    }));
    ctxmBuild([
      ...(!viewer || viewer.canVoice() ? [
        { label: "实时语音对话", desc: "开启后实时收音与 AI 自然语音对话，支持边说边干与开口插话", checked: LV.enabled, toggle: async (next) => { await setLiveVoice(next, true); return LV.enabled; } },
        "-"
      ] : []),
      { label: "麦克风：" + (curLabel || "系统默认"), sub: micItems },
      ...(viewer ? [] : [{ label: "识别声音：" + srcLabel, sub: srcItems }]),
      { label: "识别语言：" + langLabel, sub: langItems },
      { label: "播报音色：" + voiceShort, sub: voiceItems }
    ], x, y, null);
  }
  // ---------- 统一对话选项菜单（模型 / 思考强度与额外配置 / 权限 / 人设 / 子代理 / 工作区，与主对话 Chat 完全一致） ----------
  const PERM_MODES = [["ask", "每次询问"], ["auto", "自动允许"], ["fullAuto", "全自动"], ["readonly", "只读"]];
  const SUB_MODES = [
    ["follow", "跟随", "当前对话模型", "仅使用通用子代理，跟随当前对话的模型与思考强度"],
    ["custom_only", "仅自定义", "仅限已配置", "仅允许调用已启用的自定义子代理，使用各自配置的模型"],
    ["custom_and_follow", "自定义和跟随", "自定义 + 跟随", "可调用自定义子代理，也可创建跟随当前对话模型的通用子代理"],
    ["auto", "自选", "全部模型可选", "包含自定义与跟随子代理，并允许从全部可用模型中自选"]
  ];
  const SUB_DEPTHS = [1, 2, 3, 4, 5];
  const SUB_MAX_LIST = [1, 2, 3, 4, 5, 6, 8, 10, 16];
  const MENU_ICONS = {
    model: '<svg viewBox="0 0 16 16"><path d="M8 2.1l5.1 2.8v6.2L8 13.9l-5.1-2.8V4.9z"/><path d="M2.9 4.9L8 7.8l5.1-2.9M8 7.8v6.1"/></svg>',
    cfg: '<svg viewBox="0 0 16 16"><path d="M2.3 4.8h3.1M8.2 4.8h5.5M2.3 11.2h5.5M10.6 11.2h3.1"/><circle cx="6.8" cy="4.8" r="1.4"/><circle cx="9.2" cy="11.2" r="1.4"/></svg>',
    perm: '<svg viewBox="0 0 16 16"><rect x="3.2" y="7.2" width="9.6" height="6.6" rx="1.5"/><path d="M5.2 7.2V5.1a2.8 2.8 0 0 1 5.6 0v2.1"/></svg>',
    persona: '<svg viewBox="0 0 16 16"><circle cx="8" cy="5.2" r="2.5"/><path d="M3.2 13.4c.5-2.4 2.4-3.8 4.8-3.8s4.3 1.4 4.8 3.8"/></svg>',
    subagent: '<svg viewBox="0 0 16 16"><circle cx="8" cy="3.5" r="1.7"/><circle cx="3.6" cy="12.2" r="1.6"/><circle cx="12.4" cy="12.2" r="1.6"/><path d="M8 5.2v2.7M3.6 10.6V7.9h8.8v2.7"/></svg>',
    workspace: '<svg viewBox="0 0 16 16"><path d="M2 4.2h4.1l1.4 1.5H14v7.1a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/></svg>',
    back: '<svg viewBox="0 0 16 16"><path d="M10.2 3.6L5.8 8l4.4 4.4"/></svg>'
  };
  function effectiveSessionView() {
    const st = S.st || {}, started = !!S.key;
    const permMode = st.permission || "ask";
    const sandbox = !!st.sandbox;
    const persona = st.persona || "";
    const personaLib = Array.isArray(st.personaLibrary) ? st.personaLibrary : [];
    const personaName = persona ? ((personaLib.find((p) => p.id === persona) || {}).name || persona) : "无";
    const sub = st.subagents || { enabled: true, maxDepth: 1, maxActive: 0, modelMode: "follow", model: null, modelConfig: {}, modelConfigSummary: "", toolRoutes: {}, profileEnabled: {} };
    const subEnabled = sub.enabled !== false;
    const subModel = sub.model && sub.model.id ? sub.model : null;
    const subMode = subModel ? "fixed" : (sub.modelMode || "follow");
    const subMaxDepth = Number(sub.maxDepth) || 1;
    const subMaxActive = Number(sub.maxActive) || 0;
    const subModelCfgSummary = String(sub.modelConfigSummary || "");
    const subToolRoutes = sub.toolRoutes && typeof sub.toolRoutes === "object" ? sub.toolRoutes : {};
    const subProfiles = sub.profileEnabled && typeof sub.profileEnabled === "object" ? sub.profileEnabled : {};
    const wsCur = st.workspace?.current || null;
    return { started, permMode, sandbox, persona, personaLib, personaName, subEnabled, subModel, subMode, subMaxDepth, subMaxActive, subModelCfgSummary, subToolRoutes, subProfiles, wsCur };
  }
  function subSummaryText(v) {
    if (!v.subEnabled) return "已关";
    if (v.subModel) return v.subModel.name || v.subModel.id;
    const hit = SUB_MODES.find(([k]) => k === v.subMode);
    return hit ? hit[1] : "跟随";
  }
  function renderSessionBtn() {
    const b = $("bSession");
    if (!b) return;
    b.style.display = "";
    const m = curModel();
    const cfgInfo = summarizeCfgSections((S.cfg && S.cfg.sections) || []);
    const v = effectiveSessionView();
    const pmName = (PERM_MODES.find(([k]) => k === v.permMode) || PERM_MODES[0])[1];
    b.title = [
      "模型：" + (m ? (m._gone ? m.name + "（已不可用）" : m.name) : "未选"),
      cfgInfo.visible ? (cfgInfo.rowTitle + "：" + cfgInfo.summary) : "",
      "权限：" + pmName + (v.sandbox ? " · 沙箱" : ""),
      "人设：" + v.personaName,
      "子代理：" + subSummaryText(v),
      v.wsCur ? ("工作区：" + (v.wsCur.name || v.wsCur.path || "默认")) : ""
    ].filter(Boolean).join("\n");
  }
  function openDrillMenu(anchor, rootBuilder) {
    closeCtxm(); closeCx(); closeModelPicker();
    const m = el("div", "ctxm sessm");
    m.setAttribute("role", "menu");
    m.tabIndex = -1;
    const stack = [{ title: "", getItems: rootBuilder }];
    const place = () => {
      const rect = anchor.getBoundingClientRect(), ab = $("app").getBoundingClientRect();
      m.style.left = Math.max(ab.left + 8, Math.min(rect.left, ab.right - m.offsetWidth - 8)) + "px";
      m.style.top = Math.max(ab.top + 8, rect.top - m.offsetHeight - 6) + "px";
    };
    const renderLevel = () => {
      const prevScroll = m.scrollTop;
      m.innerHTML = "";
      const cur = stack[stack.length - 1];
      if (stack.length > 1) {
        const back = el("div", "it back-row", `<span class="ic-slot">${MENU_ICONS.back}</span><span class="lb">${esc(cur.title || "返回")}</span>`);
        back.setAttribute("role", "menuitem");
        back.addEventListener("mousedown", (e) => e.preventDefault());
        back.addEventListener("click", (e) => { e.stopPropagation(); stack.pop(); renderLevel(); });
        m.appendChild(back);
        m.appendChild(el("div", "sep"));
      }
      const items = cur.getItems() || [];
      for (const it of items) {
        if (!it) continue;
        if (it === "-" || it.sep) { m.appendChild(el("div", "sep")); continue; }
        if (it.header) { m.appendChild(el("div", "gh", esc(it.header))); continue; }
        if (it.toggle) {
          const r = el("div", "it sw-row" + (it.disabled ? " disabled" : ""), `<span class="lb">${esc(it.label)}</span><span class="oc-sw" role="switch" tabindex="0"></span>`);
          const sw = r.querySelector(".oc-sw");
          r.setAttribute("role", "menuitemcheckbox");
          if (it.desc) r.title = it.desc;
          const paint = (on) => { sw.classList.toggle("checked", !!on); sw.setAttribute("aria-checked", String(!!on)); r.setAttribute("aria-checked", String(!!on)); };
          paint(it.checked);
          const flip = async (e) => {
            e.preventDefault(); e.stopPropagation();
            if (it.disabled) return;
            const next = !sw.classList.contains("checked");
            paint(next);
            const on = await it.toggle(next);
            if (!m.isConnected) return;
            paint(on);
            renderLevel();
          };
          r.addEventListener("mousedown", (e) => e.preventDefault());
          r.addEventListener("click", flip);
          sw.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") flip(e); });
          m.appendChild(r);
          continue;
        }
        const hasSub = !!(it.getSub || (Array.isArray(it.sub) && it.sub.length));
        const showArrow = hasSub || it.arrow === true;
        const radio = typeof it.checked === "boolean" && !hasSub;
        const r = el("div", "it" + (showArrow ? " has-sub" : "") + (it.disabled ? " disabled" : ""));
        r.setAttribute("role", radio ? "menuitemradio" : "menuitem");
        if (radio) r.setAttribute("aria-checked", String(!!it.checked));
        if (it.desc) r.title = it.desc;
        const leftSlot = it.icon
          ? `<span class="ic-slot">${it.icon}</span>`
          : `<span class="ck">${it.checked ? VI.checkRaw : ""}</span>`;
        r.innerHTML = `${leftSlot}<span class="lb">${esc(it.label)}</span>${it.right ? `<span class="rt">${esc(it.right)}</span>` : ""}${showArrow ? `<span class="ar">${VI.chevSub}</span>` : ""}`;
        r.addEventListener("mousedown", (e) => e.preventDefault());
        r.addEventListener("click", async (e) => {
          e.stopPropagation();
          if (it.disabled) return;
          if (hasSub) {
            stack.push({ title: it.subTitle || it.label, getItems: it.getSub || (() => it.sub) });
            m.scrollTop = 0;
            renderLevel();
            return;
          }
          if (radio || it.keepOpen) {
            if (it.run) await it.run();
            if (m.isConnected) renderLevel();
            return;
          }
          closeCtxm();
          if (it.run) it.run();
        });
        m.appendChild(r);
      }
      place();
      if (prevScroll) m.scrollTop = prevScroll;
    };
    m.addEventListener("keydown", (e) => {
      if ((e.key === "ArrowLeft" || e.key === "Backspace") && stack.length > 1) {
        e.preventDefault(); e.stopPropagation(); stack.pop(); renderLevel();
      }
    });
    document.body.appendChild(m);
    renderLevel();
    anchor.classList.add("open"); anchor.setAttribute("aria-expanded", "true");
    const obs = new MutationObserver(() => {
      if (!m.isConnected || m.classList.contains("pop-leave")) {
        anchor.classList.remove("open"); anchor.setAttribute("aria-expanded", "false"); obs.disconnect();
      }
    });
    obs.observe(document.body, { childList: true });
    obs.observe(m, { attributes: true, attributeFilter: ["class"] });
    m.focus({ preventScroll: true });
    return { el: m, refresh: renderLevel };
  }
  function convertPermWebMenu(nodes, onRun) {
    const out = [];
    for (const n of nodes || []) {
      if (!n) continue;
      if (n.sep) { out.push("-"); continue; }
      if (n.enabled === false && !Array.isArray(n.children)) {
        out.push({ header: n.label });
        continue;
      }
      if (Array.isArray(n.children) && n.children.length) {
        const m = /^(.+?)（([^（）]+)）$/.exec(n.label || "");
        out.push({
          label: m ? m[1] : n.label,
          right: m ? m[2] : "",
          desc: n.tooltip || "",
          subTitle: m ? m[1] : n.label,
          getSub: () => convertPermWebMenu(findPermChildren(S.st?.permMenu || nodes, n.id) || n.children, onRun)
        });
        continue;
      }
      if (n.keepOpen && typeof n.checked === "boolean") {
        out.push({
          label: n.label,
          desc: n.tooltip || "",
          checked: !!n.checked,
          toggle: async () => {
            await onRun(n.id);
            const latest = findPermNode(S.st?.permMenu || [], n.id);
            return latest ? !!latest.checked : !n.checked;
          }
        });
        continue;
      }
      out.push({
        label: n.label,
        desc: n.tooltip || "",
        ...(typeof n.checked === "boolean" ? { checked: n.checked } : {}),
        keepOpen: !!n.keepOpen,
        run: () => onRun(n.id)
      });
    }
    return out;
  }
  function findPermNode(list, id) {
    for (const n of list || []) {
      if (!n || n.sep) continue;
      if (n.id === id) return n;
      if (Array.isArray(n.children)) { const f = findPermNode(n.children, id); if (f) return f; }
    }
    return null;
  }
  function findPermChildren(list, id) {
    const f = findPermNode(list, id);
    return f && Array.isArray(f.children) ? f.children : null;
  }
  async function runSessionPermItem(owner, id) {
    stateWriteGen++; stateWriting++;
    try {
      const r = await api("/fb/api/setting", { what: "permMenu", chatKey: owner.key, id });
      if (!onPanel(owner)) return;
      if (S.st && r) {
        S.st.permission = r.mode || S.st.permission;
        S.st.sandbox = !!r.sandbox;
        if (Array.isArray(r.items)) S.st.permMenu = r.items;
      }
      renderSessionBtn();
    } catch (e) { toast(e.message, true); await loadState(); }
    finally { stateWriting = Math.max(0, stateWriting - 1); }
  }
  async function setSessionPersona(owner, pid) {
    stateWriteGen++; stateWriting++;
    try {
      await api("/fb/api/setting", { what: "persona", chatKey: owner.key, value: pid });
      if (S.st) S.st.persona = pid;
      renderSessionBtn();
    } catch (e) { toast(e.message, true); await loadState(); }
    finally { stateWriting = Math.max(0, stateWriting - 1); }
  }
  async function setSessionSubagent(owner, patch) {
    stateWriteGen++; stateWriting++;
    try {
      const r = await api("/fb/api/setting", { what: "subagents", chatKey: owner.key, patch });
      if (S.st && r?.subagents) S.st.subagents = r.subagents;
      renderSessionBtn();
    } catch (e) { toast(e.message, true); await loadState(); }
    finally { stateWriting = Math.max(0, stateWriting - 1); }
  }
  async function setSessionWorkspace(owner, entry) {
    stateWriteGen++; stateWriting++;
    try {
      const r = await api("/fb/api/setting", { what: "workspace", key: owner.key, value: entry });
      if (S.st && r?.workspace) S.st.workspace = r.workspace;
      renderSessionBtn();
    } catch (e) { toast(e.message, true); await loadState(); }
    finally { stateWriting = Math.max(0, stateWriting - 1); }
  }
  let subFixedCfgCache = { model: "", sections: [] };
  async function ensureSubFixedCfg(modelRef, curCfg) {
    const id = modelRef ? `${modelRef.vendor}/${modelRef.id}` : "";
    if (!id) { subFixedCfgCache = { model: "", sections: [] }; return subFixedCfgCache; }
    const cfgObj = curCfg && typeof curCfg === "object" ? curCfg : ((S.st?.subagents?.modelConfig && typeof S.st.subagents.modelConfig === "object") ? S.st.subagents.modelConfig : {});
    try {
      const r = await api("/fb/api/setting", { what: "subagentModelConfig", model: id, config: cfgObj });
      subFixedCfgCache = { model: id, sections: Array.isArray(r?.sections) ? r.sections : [] };
    } catch { subFixedCfgCache = { model: id, sections: [] }; }
    return subFixedCfgCache;
  }
  function sessionMenu() {
    if (document.querySelector(".ctxm.sessm:not(.pop-leave)")) { closeCtxm(); return; }
    const owner = panelOwner(), anchor = $("bSession");
    if (!anchor) return;
    const curSub = effectiveSessionView();
    if (curSub.subModel) void ensureSubFixedCfg(curSub.subModel);
    // 若还没有加载到权限菜单，后台拉取一次并在打开状态下无感刷新
    let menuHandle = null;
    if (!Array.isArray(S.st?.permMenu) || !S.st.permMenu.length) {
      api("/fb/api/setting", { what: "permMenu", chatKey: owner.key }).then((r) => {
        if (!onPanel(owner) || !S.st || !r) return;
        S.st.permission = r.mode || S.st.permission;
        S.st.sandbox = !!r.sandbox;
        if (Array.isArray(r.items)) S.st.permMenu = r.items;
        renderSessionBtn();
        menuHandle?.refresh?.();
      }).catch(() => {});
    }
    menuHandle = openDrillMenu(anchor, () => {
      const m = curModel();
      const cfgInfo = summarizeCfgSections((S.cfg && S.cfg.sections) || []);
      const v = effectiveSessionView();
      const pmName = (PERM_MODES.find(([k]) => k === v.permMode) || PERM_MODES[0])[1];

      // 1. 权限子菜单（100% 复用 Chat 原生 ocPermissionActions：模式 / 文件访问范围 / 上下文编辑 / 隔离沙箱 / 更多全部类别、单工具与 MCP）
      const buildPermSub = () => {
        const raw = S.st?.permMenu;
        if (Array.isArray(raw) && raw.length) {
          return convertPermWebMenu(raw, (id) => runSessionPermItem(owner, id));
        }
        return PERM_MODES.map(([id, lb]) => ({ label: lb, checked: v.permMode === id, run: () => runSessionPermItem(owner, "allde.permission.mode." + id) }));
      };

      // 2. 人设子菜单
      const buildPersonaSub = () => {
        const cur = effectiveSessionView();
        return [
          { label: "无（不加人设）", checked: !cur.persona, run: () => setSessionPersona(owner, "") },
          ...cur.personaLib.map((p) => ({ label: p.name, checked: cur.persona === p.id, run: () => setSessionPersona(owner, p.id) })),
          "-",
          { label: "管理人设…", run: () => void api("/fb/api/setting", { what: "openManagePersonas", value: cur.persona }).catch((e) => toast(e.message, true)) }
        ];
      };

      // 3. 子代理与模型工具子菜单（与 Chat 输入栏「子代理」下拉完全一致：运行限制、子代理模型、模型工具路由、配置开关）
      const buildSubagentSub = () => {
        const cur = effectiveSessionView();
        const profiles = Array.isArray(S.st?.subagentProfiles) ? S.st.subagentProfiles : [];
        const profOn = (p) => Object.hasOwn(cur.subProfiles, p.id) ? !!cur.subProfiles[p.id] : p.enabled !== false;
        const toolGroups = new Map();
        for (const p of profiles) {
          if (p.kind !== "tool" || !p.toolKey || !profOn(p)) continue;
          if (!toolGroups.has(p.toolKey)) toolGroups.set(p.toolKey, []);
          toolGroups.get(p.toolKey).push(p);
        }
        const toolRouteRows = [];
        for (const [tKey, list] of toolGroups) {
          const route = cur.subToolRoutes[tKey];
          const sel = list.find((p) => route === "profile:" + p.id || (route?.vendor && p.model?.vendor === route.vendor && p.model?.id === route.id)) || list[0];
          const selKey = route === "none" ? "none" : "profile:" + sel.id;
          const tName = sel.displayName || sel.name;
          const label = sel.toolKind === "custom" ? tName : (sel.toolLabel || tName);
          const right = route === "none" ? "无" : (sel.toolKind === "custom" ? "已选用" : tName);
          toolRouteRows.push({
            label,
            right,
            subTitle: label,
            getSub: () => {
              const latest = effectiveSessionView();
              const rNow = latest.subToolRoutes[tKey];
              const sNow = list.find((p) => rNow === "profile:" + p.id || (rNow?.vendor && p.model?.vendor === rNow.vendor && p.model?.id === rNow.id)) || list[0];
              const kNow = rNow === "none" ? "none" : "profile:" + sNow.id;
              return [
                ...list.map((p) => ({
                  label: p.displayName || p.name,
                  right: p.modelName || "跟随对话",
                  checked: kNow === "profile:" + p.id,
                  run: () => setSessionSubagent(owner, { toolRoutes: { ...effectiveSessionView().subToolRoutes, [tKey]: "profile:" + p.id } })
                })),
                "-",
                {
                  label: "无（使用当前模型自身能力）",
                  checked: kNow === "none",
                  run: () => setSessionSubagent(owner, { toolRoutes: { ...effectiveSessionView().subToolRoutes, [tKey]: "none" } })
                }
              ];
            }
          });
        }
        const fixedId = cur.subModel ? `${cur.subModel.vendor}/${cur.subModel.id}` : "";
        const fixedCfgInfo = fixedId && subFixedCfgCache.model === fixedId ? summarizeCfgSections(subFixedCfgCache.sections) : { visible: false, summary: "" };
        return [
          { header: owner.key ? "仅当前对话" : "新对话默认设置" },
          { label: "允许使用子代理", checked: cur.subEnabled, toggle: async (next) => { await setSessionSubagent(owner, { enabled: next }); return next; } },
          {
            label: "最大递归深度",
            right: String(cur.subMaxDepth),
            subTitle: "最大递归深度",
            getSub: () => {
              const d = effectiveSessionView().subMaxDepth;
              return [
                ...SUB_DEPTHS.map((n) => ({ label: n === 1 ? "1（仅主 Agent 创建）" : String(n), checked: d === n, run: () => setSessionSubagent(owner, { maxDepth: n }) })),
                ...(SUB_DEPTHS.includes(d) ? [] : [{ label: String(d), checked: true, run: () => {} }]),
                "-",
                { label: "自定义…", run: () => askInlineInput(anchor, { title: "最大递归深度（≥ 1）", value: d, numeric: true, min: 1, onCommit: (val) => { const n = Math.max(1, Math.trunc(Number(val) || 1)); void setSessionSubagent(owner, { maxDepth: n }); } }) }
              ];
            }
          },
          {
            label: "同时运行上限",
            right: cur.subMaxActive ? cur.subMaxActive + " 个" : "不限",
            subTitle: "同时运行上限",
            getSub: () => {
              const mx = effectiveSessionView().subMaxActive;
              return [
                { label: "不限", checked: !mx, run: () => setSessionSubagent(owner, { maxActive: 0 }) },
                ...SUB_MAX_LIST.map((n) => ({ label: n + " 个", checked: mx === n, run: () => setSessionSubagent(owner, { maxActive: n }) })),
                ...(mx && !SUB_MAX_LIST.includes(mx) ? [{ label: mx + " 个", checked: true, run: () => {} }] : []),
                "-",
                { label: "自定义…", run: () => askInlineInput(anchor, { title: "同时运行上限（留空或 0 = 不限）", value: mx || "", numeric: true, min: 0, allowClear: !!mx, onCommit: (val) => { const n = Math.max(0, Math.trunc(Number(val) || 0)); void setSessionSubagent(owner, { maxActive: n }); } }) }
              ];
            }
          },
          {
            label: "子代理模型",
            right: cur.subModel ? (cur.subModel.name || cur.subModel.id) : ((SUB_MODES.find(([k]) => k === cur.subMode) || SUB_MODES[0])[1]),
            arrow: true,
            run: () => {
              const ms = (S.st && S.st.models) || [];
              const hit = cur.subModel ? ms.find((x) => x.vendor === cur.subModel.vendor && x.id === cur.subModel.id) : null;
              const subIdent = cur.subModel ? (hit ? hit.identifier : `${cur.subModel.vendor}/${cur.subModel.id}`) : "";
              const subGone = cur.subModel && !hit ? { identifier: subIdent, vendor: cur.subModel.vendor, id: cur.subModel.id, name: cur.subModel.name || cur.subModel.id } : null;
              modelMenu(anchor, {
                selected: subIdent,
                selectedModel: subGone,
                extras: SUB_MODES.map(([key, label, badge, description]) => ({ key, label, badge, description })),
                extraSelected: cur.subModel ? undefined : cur.subMode,
                onExtra: async (key) => {
                  await setSessionSubagent(owner, { modelMode: key, model: null, modelConfig: {}, modelConfigSummary: "" });
                  closeModelPicker();
                },
                onSelect: async (picked) => {
                  const ref = { vendor: picked.vendor, id: picked.id, name: picked.name || picked.id };
                  await setSessionSubagent(owner, { modelMode: "fixed", model: ref, modelConfig: {}, modelConfigSummary: "" });
                  await ensureSubFixedCfg(ref, {});
                  closeModelPicker();
                }
              });
            }
          },
          ...(cur.subModel && fixedCfgInfo.visible ? [{
            label: "子代理模型配置",
            right: fixedCfgInfo.summary || "默认",
            subTitle: "子代理模型配置",
            getSub: () => buildCfgMenuItems(
              () => subFixedCfgCache.sections,
              async (k, val) => {
                try {
                  const baseCfg = (S.st?.subagents?.modelConfig && typeof S.st.subagents.modelConfig === "object") ? S.st.subagents.modelConfig : {};
                  const r = await api("/fb/api/setting", { what: "subagentModelConfig", model: fixedId, config: baseCfg, set: { key: k, value: val } });
                  subFixedCfgCache = { model: fixedId, sections: Array.isArray(r?.sections) ? r.sections : [] };
                  const sum = summarizeCfgSections(subFixedCfgCache.sections).summary;
                  const cfgMap = {};
                  for (const s of subFixedCfgCache.sections) {
                    if (s.group === "ocToggle") { for (const t of s.toggles || []) cfgMap[t.key] = t.value; }
                    else if (s.key && s.value != null) cfgMap[s.key] = s.value;
                  }
                  await setSessionSubagent(owner, { modelConfig: cfgMap, modelConfigSummary: sum });
                  return true;
                } catch (e) { toast(e.message, true); return false; }
              },
              anchor
            )
          }] : []),
          ...(toolRouteRows.length ? ["-", { header: "模型工具" }, ...toolRouteRows] : []),
          ...(profiles.length ? ["-", {
            label: "配置",
            right: profiles.filter(profOn).length + "/" + profiles.length,
            subTitle: "已配置条目启停",
            getSub: () => profiles.map((p) => {
              const on = profOn(p);
              const globalOn = p.enabled !== false;
              const kText = p.kind === "tool" ? (p.toolLabel || "工具") : "子代理";
              return {
                label: `${p.displayName || p.name}（${kText}）`,
                desc: [p.description, "模型：" + (p.modelName || "跟随对话")].filter(Boolean).join("\n"),
                checked: on,
                toggle: async (next) => {
                  const map = { ...effectiveSessionView().subProfiles };
                  if (next === globalOn) delete map[p.id]; else map[p.id] = next;
                  await setSessionSubagent(owner, { profileEnabled: map });
                  return next;
                }
              };
            })
          }] : []),
          "-",
          { label: "管理子代理…", run: () => void api("/fb/api/setting", { what: "openManageSubagents" }).catch((e) => toast(e.message, true)) }
        ];
      };

      // 4. 工作区子菜单
      const buildWorkspaceSub = () => {
        const cur = effectiveSessionView();
        const wsEntries = Array.isArray(S.st?.workspace?.entries) ? S.st.workspace.entries : [];
        const curWsPath = String(cur.wsCur?.path || "").toLowerCase();
        return [
          ...wsEntries.slice(0, 12).map((w) => ({
            label: w.name || w.path,
            right: w.tag || "",
            desc: w.path || "",
            checked: !!curWsPath && String(w.path || "").toLowerCase() === curWsPath,
            run: () => setSessionWorkspace(owner, { kind: "folder", path: w.path, name: w.name })
          })),
          ...(wsEntries.length ? ["-"] : []),
          { label: "打开文件夹…", run: async () => {
            const picked = await fb?.pick?.(true);
            const dir = Array.isArray(picked) ? picked[0] : "";
            if (dir) await setSessionWorkspace(owner, { kind: "folder", path: dir, name: dir.split(/[\\/]/).filter(Boolean).pop() || dir });
          } },
          { label: "无工作区 / 用户目录", checked: cur.wsCur?.kind === "home", run: () => setSessionWorkspace(owner, { kind: "home", path: "", name: "用户目录" }) }
        ];
      };

      return [
        {
          icon: MENU_ICONS.model,
          label: "模型",
          right: m ? (m._gone ? m.name + " · 不可用" : m.name) : "选择模型",
          desc: m ? (m._gone ? m.name + " · 该模型已不存在或已下线（未自动切换）" : m.name + (m.detail ? " · " + m.detail : "")) : "选择当前对话模型",
          arrow: true,
          run: () => modelMenu(anchor)
        },
        ...(cfgInfo.visible ? [{
          icon: MENU_ICONS.cfg,
          label: cfgInfo.rowTitle,
          right: cfgInfo.summary,
          desc: cfgInfo.detail,
          subTitle: cfgInfo.rowTitle,
          getSub: () => {
            const curM = curModel();
            return curM && S.cfg?.model === curM.identifier
              ? buildCfgMenuItems(() => (S.cfg && S.cfg.sections) || [], (k, val) => setCfg(owner, curM.identifier, k, val), anchor)
              : [];
          }
        }] : []),
        "-",
        { icon: MENU_ICONS.perm, label: "权限", right: pmName + (v.sandbox ? " · 沙箱" : ""), subTitle: "对话工具权限", getSub: buildPermSub },
        { icon: MENU_ICONS.persona, label: "人设", right: v.personaName, subTitle: "人设", getSub: buildPersonaSub },
        { icon: MENU_ICONS.subagent, label: "子代理", right: subSummaryText(v), subTitle: "子代理与模型工具", getSub: buildSubagentSub },
        { icon: MENU_ICONS.workspace, label: "工作区", right: v.wsCur?.name || "默认", subTitle: "工作区", getSub: buildWorkspaceSub }
      ];
    });
  }
  if ($("bSession")) {
    $("bSession").addEventListener("mousedown", (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); sessionMenu(); });
    $("bSession").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sessionMenu(); } });
  }

  $("bMic").addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); void micMenu(e.clientX, e.clientY); });
  document.addEventListener("mousedown", (e) => { if (!e.target.closest(".ctxm, #bModel, #bCfg, #bSession")) closeCtxm(); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.querySelector(".ctxm:not(.pop-leave)")) { e.stopPropagation(); closeCtxm(); } }, true);
  addEventListener("blur", () => closeCtxm());

  // ---------- 发送 ----------
  function composeText() {
    const typed = $("input").value.trim();
    const texts = S.atts.filter((a) => a.kind === "text").map((a) => a.text);
    return [typed, ...texts].filter(Boolean).join("\n\n") || (S.atts.some((a) => a.kind === "image") ? "（见附图）" : S.atts.some((a) => a.kind === "file" || a.kind === "ctx") ? "（见附件）" : "");
  }
  function updateSend() {
    const b = $("bSend");
    const can = (!S.key || S.chat?.key === S.key && S.chat.own) && !!($("input").value.trim() || S.atts.length);
    // fix37：轮询时每次都会调到这里；状态没变就不动按钮，免得按钮里的图标节点每 0.7 秒重建一次
    const canSteer = S.running && can && !S.sending;
    const want = canSteer ? "steer" : S.running ? "stop" : (can && !S.sending ? "ready" : "") + (S.sending ? "sending" : "");
    if (b.dataset.st === want) return;
    b.dataset.st = want;
    if (canSteer) { b.className = "send ready"; b.title = "插话发送（Enter）"; b.innerHTML = VI.send; }
    else if (S.running) { b.className = "send stop"; b.title = "停止生成"; b.innerHTML = VI.stop; }
    else { b.className = "send" + (can && !S.sending ? " ready" : ""); b.title = "发送（Enter）"; b.innerHTML = S.sending ? VI.sendSpin : VI.send; }
  }
  async function send(fromEnter = false) {
    const owner = panelOwner(), flight = panelFlight();
    const text = composeText();
    if (S.running) {
      if (!text.trim()) return fromEnter ? void 0 : stop();
      if (flights.has(flight) || (owner.key && (S.chat?.key !== owner.key || !S.chat.own))) return;
    } else {
      if (flights.has(flight) || (owner.key && (S.chat?.key !== owner.key || !S.chat.own))) return;
      if (!text.trim()) return;
    }
    const isSteer = !!S.running;
    const mSel = curModel();
    const body = { key: owner.key, text, ...(isSteer ? { steer: true } : {}), ...(viewer && !owner.key && mSel ? { draftConfig: draftOptions.get(mSel.identifier) } : {}), ...(mSel ? { model: { vendor: mSel.vendor, id: mSel.id } } : {}), attachments: S.atts.filter((a) => a.kind === "image" || a.kind === "file").map((a) => ({ path: a.path, name: a.name, kind: a.kind })), contexts: S.atts.filter((a) => a.kind === "ctx").map((a) => a.ctx) };
    flights.add(flight); S.sending = true; updateSend();
    const keepText = $("input").value, keepAtts = S.atts.slice();
    $("input").value = ""; S.atts = []; renderAtts(); autosize();
    try {
      if (!owner.key) body.draftKey = draftKey;
      if (viewer && mSel) body.model.id = mSel.identifier;
      const r = await api("/fb/api/send", body);
      if (!onPanel(owner)) { releaseChat(r.key); return; }
      if (!r.key) throw new Error(viewer ? "对话不可用。" : "临时对话不可用。");
      if (r.key !== S.key) { openChat(r.key); return; }
      setRunning(true); poll(true);
    } catch (e) {
      if (!onPanel(owner)) return;
      if (!$("input").value) $("input").value = keepText;
      S.atts = [...keepAtts, ...S.atts]; renderAtts(); autosize(); toast("发送失败：" + e.message, true);
    } finally { flights.delete(flight); S.sending = flights.has(panelFlight()); updateSend(); }
  }
  async function stop() {
    stopTts();
    releaseVoiceHold();
    if (!S.bannerConn) banner("");
    if (typeof LV !== "undefined" && LV.caption?.active) {
      syncVoiceCaption({ active: true, phase: "user", userText: LV.lastUserText, status: "已停止生成" }, 2200);
    }
    if (!S.running && !S.sending && !S.key) return;
    const stopKey = S.key;
    setRunning(false);
    if (!stopKey) {
      if (S.sending) {
        panelEpoch++;
        S.sending = false;
        updateSend();
        void api("/fb/api/stop", { key: "" }).catch(() => {});
      }
      return;
    }
    try {
      const r = await api("/fb/api/stop", { key: stopKey });
      if (r?.ended && S.key === stopKey) { newChat(); return; }
    } catch (e) {
      if (e.status === 404) { if (S.key === stopKey) newChat(); return; }
      toast(e.message, true);
    }
    poll(true);
  }
  function autosize() { const t = $("input"); t.style.height = "auto"; t.style.height = Math.min(180, t.scrollHeight) + "px"; updateSend(); }
  $("input").addEventListener("input", autosize);
  $("input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(true); }
  });
  $("bSend").onclick = () => send(false);

  // ---------- 标题栏拖动（光标显示为移动） ----------
  function bindPanelDrag(title, surface) {
    if (embedded || !fb?.panelDown) return;
    const events = new AbortController(), options = {signal:events.signal};
    let gesture, resizeRaf = 0, pendingResize = null;
    const flushResize = () => {
      if (resizeRaf) { cancelAnimationFrame(resizeRaf); resizeRaf = 0; }
      if (pendingResize) {
        const { dx, dy } = pendingResize;
        pendingResize = null;
        fb.resize(dx, dy);
      }
    };
    const end = e => {
      if (!gesture || (e?.pointerId != null && e.pointerId !== gesture.id)) return;
      flushResize();
      const {edge, handle, id} = gesture; gesture = null;
      title.classList.remove('dragging');
      if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
      if (edge) fb.resizeEnd(); else fb.panelUp();
    };
    function bind(handle, edge) {
      handle.addEventListener('pointerdown', e => {
        if (gesture || !e.isPrimary || e.button !== 0 || e.target.closest('button,input,select,a')) return;
        e.preventDefault(); e.stopPropagation();
        try { handle.setPointerCapture(e.pointerId); } catch { return; }
        gesture = {edge, handle, id:e.pointerId, x:e.screenX, y:e.screenY};
        if (edge) fb.resizeStart(edge);
        else { title.classList.add('dragging'); fb.panelDown(); }
      }, options);
      if (edge) handle.addEventListener('pointermove', e => {
        if (gesture?.id === e.pointerId && gesture.handle === handle) {
          pendingResize = { dx: e.screenX - gesture.x, dy: e.screenY - gesture.y };
          if (!resizeRaf) {
            resizeRaf = requestAnimationFrame(() => {
              resizeRaf = 0;
              if (gesture && pendingResize) {
                const { dx, dy } = pendingResize;
                pendingResize = null;
                fb.resize(dx, dy);
              }
            });
          }
        }
      }, options);
      for (const name of ['pointerup','pointercancel','lostpointercapture']) handle.addEventListener(name,end,options);
    }
    bind(title);
    for (const edge of ['n','e','s','w','ne','nw','se','sw']) {
      const handle = document.createElement('div');
      handle.className = 'ocfb-edge ' + edge;
      handle.setAttribute('aria-hidden','true');
      surface.append(handle); bind(handle,edge);
    }
    addEventListener('blur', end, options);
    addEventListener('pagehide', end, options);
    return () => { end(); events.abort(); };
  }
  bindPanelDrag($('title'), $('app'));
  // 面板透明留白区（阴影边）鼠标穿透，避免挡住其他软件点击
  if (!embedded && fb?.setIgnoreMouse) {
    let ignoreMouse = null;
    const setIgnore = (v) => {
      const next = !!v;
      if (next === ignoreMouse) return;
      ignoreMouse = next;
      fb.setIgnoreMouse(next);
    };
    const hitPanel = (x, y) => {
      const appEl = $("app");
      if (!appEl || appEl.classList.contains("closed")) return false;
      if (document.querySelector("#title.dragging")) return true;
      const elAt = document.elementFromPoint(x, y);
      return !!elAt && elAt !== document.documentElement && elAt !== document.body && !elAt.classList.contains("ocfb-viz");
    };
    window.addEventListener("mousemove", (e) => setIgnore(!hitPanel(e.clientX, e.clientY)), { passive: true });
    document.addEventListener("mouseleave", () => { if (!document.querySelector("#title.dragging")) setIgnore(true); });
  }
  // ---------- 标题栏 / 空状态快捷操作 ----------
  $("bNew").onclick = () => { closeCx(); closeCtxm(); closeModelPicker(); newChat(); };
  $("bHide").onclick = () => collapse();
  if ($("bMain")) {
    $("bMain").onclick = () => {
      if (viewer) { viewer.toggleDock?.(); return; }
      if (fb && fb.openMain) fb.openMain();
      else { if (fb && fb.showMain) fb.showMain(); collapse(); }
    };
  }
  document.querySelectorAll("[data-empty-act]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const act = btn.dataset.emptyAct;
      if (act === "ctx") openCx();
      else if (act === "shot") doCapture();
    });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (CX.open || isPopOpen($("cx"))) { closeCx(); return; }
    collapse();
  });

  // ---------- Skydive 按需音频边框可视化 + 准全双工实时语音对话（热帧池 + 流式 VAD 边说边干 + 开口插话改道） ----------
  function installPanelPerimeterViz(targetEl) {
    if (viewer || embedded || !targetEl) return { push() {} };
    const cvs = document.createElement("canvas");
    cvs.className = "ocfb-viz";
    cvs.setAttribute("aria-hidden", "true");
    cvs.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:45;opacity:0;transition:opacity .2s ease";
    document.body.appendChild(cvs);
    const ctx = cvs.getContext("2d");
    let active = false, mode = "user", curLv = 0, tgtLv = 0, prevInLv = 0, raf = 0, vPhase = 0, lastAt = 0, lastSpawnAt = 0;
    let bLow = 0, bMid = 0, bHigh = 0, tLow = 0, tMid = 0, tHigh = 0;
    const ripples = [];

    const rrPath = (g, x, y, w, h, rad) => {
      const r = Math.max(0, Math.min(rad, w / 2, h / 2));
      g.beginPath();
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
    };

    const sampleRoundedPerim = (x, y, w, h, rad, u) => {
      const r = Math.max(0, Math.min(rad, w / 2, h / 2));
      const sw = Math.max(0, w - 2 * r), sh = Math.max(0, h - 2 * r);
      const arc = 0.5 * Math.PI * r;
      const total = 2 * (sw + sh) + 4 * arc;
      if (total <= 0.001) return [x + w / 2, y, 0, -1];
      let d = (((u % 1) + 1) % 1) * total;
      if (d < sw) return [x + r + d, y, 0, -1];
      d -= sw;
      if (d < arc) { const a = -Math.PI / 2 + (d / arc) * (Math.PI / 2); return [x + w - r + Math.cos(a) * r, y + r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }
      d -= arc;
      if (d < sh) return [x + w, y + r + d, 1, 0];
      d -= sh;
      if (d < arc) { const a = (d / arc) * (Math.PI / 2); return [x + w - r + Math.cos(a) * r, y + h - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }
      d -= arc;
      if (d < sw) return [x + w - r - d, y + h, 0, 1];
      d -= sw;
      if (d < arc) { const a = Math.PI / 2 + (d / arc) * (Math.PI / 2); return [x + r + Math.cos(a) * r, y + h - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }
      d -= arc;
      if (d < sh) return [x, y + h - r - d, -1, 0];
      d -= sh;
      const a = Math.PI + (arc > 0 ? (d / arc) * (Math.PI / 2) : 0);
      return [x + r + Math.cos(a) * r, y + r + Math.sin(a) * r, Math.cos(a), Math.sin(a)];
    };

    const traceWaveRing = (g, rect, rad, baseDist, waveAmp, k1, k2, ph, seed) => {
      const N = 220;
      g.beginPath();
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const w1 = Math.sin(u * Math.PI * 2 * k1 + ph + seed);
        const w2 = Math.sin(u * Math.PI * 2 * k2 - ph * 1.35 + seed * 1.7);
        const disp = baseDist + waveAmp * (w1 * 0.62 + w2 * 0.38);
        const [bx, by, nx, ny] = sampleRoundedPerim(rect.left, rect.top, rect.width, rect.height, rad, u);
        const px = bx + nx * disp, py = by + ny * disp;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
    };

    const spawnRipple = (now, strength) => {
      if (ripples.length >= 5) ripples.shift();
      ripples.push({
        born: now,
        life: 920,
        strength: Math.min(1, Math.max(0.22, strength)),
        seed: Math.random() * Math.PI * 2
      });
      lastSpawnAt = now;
    };

    const tick = () => {
      raf = 0;
      const now = performance.now();
      if (Date.now() - lastAt > 620) { active = false; tgtLv = 0; tLow = tMid = tHigh = 0; }
      curLv += (tgtLv - curLv) * 0.26;
      bLow += (tLow - bLow) * 0.28;
      bMid += (tMid - bMid) * 0.28;
      bHigh += (tHigh - bHigh) * 0.28;
      vPhase += 0.045 + curLv * 0.075;

      for (let i = ripples.length - 1; i >= 0; i--) {
        if (now - ripples[i].born >= ripples[i].life) ripples.splice(i, 1);
      }
      if (active && curLv > 0.035) {
        const interval = Math.max(160, 320 - curLv * 145);
        if (now - lastSpawnAt >= interval) spawnRipple(now, curLv);
      }

      const hidden = !S.visible || targetEl.classList.contains("closed");
      if ((!active && curLv < 0.01 && ripples.length === 0) || hidden) {
        curLv = 0;
        ripples.length = 0;
        cvs.style.opacity = "0";
        ctx.clearRect(0, 0, cvs.width, cvs.height);
        if (active && !hidden) raf = requestAnimationFrame(tick);
        return;
      }

      cvs.style.opacity = "1";
      const dpr = window.devicePixelRatio || 1;
      const W = Math.max(1, Math.round(window.innerWidth * dpr)), H = Math.max(1, Math.round(window.innerHeight * dpr));
      if (cvs.width !== W || cvs.height !== H) { cvs.width = W; cvs.height = H; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      const rect = targetEl.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) { raf = 0; return; }
      const rad = 12;
      const cMain = mode === "ai" ? [116, 158, 255] : [58, 152, 250];
      const cSoft = mode === "ai" ? [178, 198, 255] : [132, 206, 255];

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, window.innerWidth, window.innerHeight);
      const ix = rect.left + 1, iy = rect.top + 1, iw = Math.max(2, rect.width - 2), ih = Math.max(2, rect.height - 2), ir = Math.max(0, rad - 1);
      ctx.moveTo(ix + ir, iy);
      ctx.arcTo(ix, iy, ix, iy + ih, ir);
      ctx.arcTo(ix, iy + ih, ix + iw, iy + ih, ir);
      ctx.arcTo(ix + iw, iy + ih, ix + iw, iy, ir);
      ctx.arcTo(ix + iw, iy, ix, iy, ir);
      ctx.closePath();
      ctx.clip("evenodd");

      const maxSpread = 12.2;
      // 1. 向外层层荡开消散的圆角声波水波纹环
      for (let i = 0; i < ripples.length; i++) {
        const rp = ripples[i];
        const p = Math.min(1, Math.max(0, (now - rp.born) / rp.life));
        const easeOut = 1 - Math.pow(1 - p, 2.35);
        const dist = 0.6 + easeOut * maxSpread * (0.65 + 0.35 * rp.strength);
        const fadeIn = Math.min(1, p * 5.5);
        const fadeOut = Math.pow(1 - p, 1.65);
        const alpha = fadeIn * fadeOut * (0.26 + rp.strength * 0.56);
        if (alpha < 0.012) continue;
        const wobble = (1 - p) * rp.strength * 1.45;
        traceWaveRing(ctx, rect, rad, dist, wobble, 8, 13, vPhase * 0.9, rp.seed);
        ctx.strokeStyle = `rgba(${cMain[0]},${cMain[1]},${cMain[2]},${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.95, (1.9 - p * 0.95) * (0.85 + rp.strength * 0.3));
        ctx.stroke();
      }

      // 2. 贴合面板边缘的丝滑双层流体声波线
      if (curLv > 0.012) {
        const glowA = Math.min(0.34, 0.06 + curLv * 0.28);
        ctx.strokeStyle = `rgba(${cMain[0]},${cMain[1]},${cMain[2]},${glowA.toFixed(3)})`;
        ctx.lineWidth = 1.8 + curLv * 4.2;
        rrPath(ctx, rect.left, rect.top, rect.width, rect.height, rad);
        ctx.stroke();

        const waveAmp1 = (0.35 + bLow * 1.5 + bMid * 0.9) * Math.min(1, curLv * 1.35);
        const waveAmp2 = (0.25 + bMid * 1.15 + bHigh * 1.2) * Math.min(1, curLv * 1.25);

        traceWaveRing(ctx, rect, rad, 1.2 + curLv * 1.6, waveAmp2, 10, 16, -vPhase * 1.25, 1.9);
        ctx.strokeStyle = `rgba(${cSoft[0]},${cSoft[1]},${cSoft[2]},${Math.min(0.62, 0.16 + curLv * 0.48).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        traceWaveRing(ctx, rect, rad, 0.5 + curLv * 0.9, waveAmp1, 8, 13, vPhase, 0);
        ctx.strokeStyle = `rgba(${cSoft[0]},${cSoft[1]},${cSoft[2]},${Math.min(0.92, 0.35 + curLv * 0.58).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      ctx.restore();
      raf = requestAnimationFrame(tick);
    };

    return {
      push(v) {
        const now = performance.now();
        lastAt = Date.now();
        active = !!(v && v.active && Number(v.level) > 0.01);
        if (v && v.mode) mode = v.mode === "ai" ? "ai" : "user";
        const lv = active ? Math.min(1, Math.max(0, Number(v.level) || 0)) : 0;
        if (active && ((lv - prevInLv > 0.075 && now - lastSpawnAt > 95) || (ripples.length === 0 && lv > 0.04))) {
          spawnRipple(now, lv);
        }
        prevInLv = lv;
        tgtLv = lv;
        const arr = v && Array.isArray(v.bands) ? v.bands : null;
        if (active && arr && arr.length >= 4) {
          tLow = Math.min(1, ((Number(arr[0]) || 0) + (Number(arr[1]) || 0)) / 2);
          tMid = Math.min(1, ((Number(arr[2]) || 0) + (Number(arr[3]) || 0) + (Number(arr[4]) || 0)) / 3);
          tHigh = Math.min(1, ((Number(arr[5]) || 0) + (Number(arr[6]) || 0) + (Number(arr[7]) || 0)) / 3);
        } else {
          tLow = tMid = tHigh = active ? lv * 0.65 : 0;
        }
        if (!raf) raf = requestAnimationFrame(tick);
      }
    };
  }

  let panelViz = { push() {} };
  let lastVizPushAt = 0, lastVizActive = false;
  function broadcastAudioViz(payload) {
    const now = Date.now();
    const active = !!(payload && payload.active && payload.level > 0.012);
    if (!active && !lastVizActive) return;
    if (active && now - lastVizPushAt < 36) return;
    lastVizPushAt = now;
    lastVizActive = active;
    const msg = active ? payload : { active: false, level: 0, bands: [], mode: "user" };
    panelViz.push(msg);
    fb?.pushAudioViz?.(msg);
  }

  function attachDictationViz(stream) {
    if (!stream || !(window.AudioContext || window.webkitAudioContext)) return () => {};
    let closed = false, timer = 0, ac = null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ac = new AC();
      const src = ac.createMediaStreamSource(stream);
      const an = ac.createAnalyser();
      an.fftSize = 128;
      an.smoothingTimeConstant = 0.72;
      src.connect(an);
      const td = new Uint8Array(an.fftSize);
      const fd = new Uint8Array(an.frequencyBinCount);
      timer = setInterval(() => {
        if (closed) return;
        an.getByteTimeDomainData(td);
        an.getByteFrequencyData(fd);
        let sum = 0;
        for (let i = 0; i < td.length; i++) { const v = (td[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / td.length);
        const lv = Math.min(1, Math.max(0, (rms - 0.012) * 5.2));
        if (lv > 0.02) {
          const bands = [];
          for (let b = 0; b < 8; b++) bands.push(Math.min(1, fd[2 + b * 4] / 215));
          broadcastAudioViz({ active: true, level: Math.max(0.12, lv), bands, mode: "user" });
        } else {
          broadcastAudioViz({ active: false, level: 0 });
        }
      }, 40);
    } catch {}
    return () => {
      closed = true;
      clearInterval(timer);
      broadcastAudioViz({ active: false, level: 0 });
      if (ac) { try { void ac.close(); } catch {} }
    };
  }

  function encodeWav16k(samples) {
    const n = samples.length;
    const buf = new ArrayBuffer(44 + n * 2);
    const dv = new DataView(buf);
    const wr = (off, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(off + i, str.charCodeAt(i)); };
    wr(0, "RIFF");
    dv.setUint32(4, 36 + n * 2, true);
    wr(8, "WAVE");
    wr(12, "fmt ");
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true);
    dv.setUint32(24, 16000, true);
    dv.setUint32(28, 32000, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    wr(36, "data");
    dv.setUint32(40, n * 2, true);
    let p = 44;
    for (let i = 0; i < n; i++, p += 2) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      dv.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([buf], { type: "audio/wav" });
  }

  const TTS_VOICES = [
    ["zh-CN-XiaoxiaoNeural", "晓晓 · 温暖自然女声"],
    ["zh-CN-YunxiNeural", "云希 · 清朗阳光男声"],
    ["zh-CN-XiaoyiNeural", "晓伊 · 灵动轻快女声"],
    ["zh-CN-YunjianNeural", "云健 · 沉稳磁性男声"],
    ["en-US-AvaMultilingualNeural", "Ava · 多语种自然女声"]
  ];
  const getTtsVoice = () => localStorage.getItem("ocfb.ttsVoice") || "zh-CN-XiaoxiaoNeural";
  const setTtsVoice = (v) => { try { localStorage.setItem("ocfb.ttsVoice", v); } catch {} };

  const LV = {
    enabled: false,
    starting: false,
    warming: false,
    warmingNote: "",
    recognizing: 0,
    hearing: false,
    aiSpeaking: false,
    holdActive: false,
    sessionSeq: 0,
    stream: null,
    ac: null,
    ttsAc: null,
    ttsSource: null,
    ttsSources: new Set(),
    ttsAnalyser: null,
    ttsCancelResolvers: new Set(),
    ttsGen: 0,
    ttsQueue: [],
    ttsPumping: false,
    ttsCtrls: new Set(),
    timer: 0,
    warmTimer: 0,
    ttsTimer: 0,
    pendingClause: "",
    pendingTimer: 0,
    spokenTurnId: "",
    streamTurnId: "",
    spokenOffset: 0,
    spokenChars: 0,
    ignoreTurnIds: new Set(),
    spokenPromptIds: new Set(),
    sendChain: Promise.resolve(),
    lastUserText: "",
    lastAiText: "",
    captionHideTimer: 0,
    caption: null
  };

  function syncVoiceCaption(next, autoHideMs) {
    clearTimeout(LV.captionHideTimer);
    LV.captionHideTimer = 0;
    if (!next || !next.active || !LV.enabled) {
      LV.caption = null;
      fb?.pushVoiceCaption?.({ active: false });
      return;
    }
    const payload = {
      active: true,
      phase: String(next.phase || "hearing"),
      status: String(next.status || ""),
      userText: String(next.userText || ""),
      aiText: String(next.aiText || "")
    };
    LV.caption = payload;
    fb?.pushVoiceCaption?.(payload);
    if (autoHideMs && autoHideMs > 0) {
      LV.captionHideTimer = setTimeout(() => {
        if (!LV.hearing && LV.recognizing === 0 && !LV.aiSpeaking && !S.running) {
          syncVoiceCaption({ active: false });
        }
      }, autoHideMs);
    }
  }

  function scheduleVoiceCaptionIdleFade(ms) {
    if (!LV.caption?.active) return;
    clearTimeout(LV.captionHideTimer);
    LV.captionHideTimer = setTimeout(() => {
      if (!LV.hearing && LV.recognizing === 0 && !LV.aiSpeaking && !S.running) {
        syncVoiceCaption({ active: false });
      }
    }, ms || 4200);
  }

  function updateLiveVoiceBadge() {
    const b = $("bLiveVoice"), tx = $("lvTx");
    if (!b || !tx) return;
    b.classList.toggle("hidden", !LV.enabled);
    b.classList.toggle("hearing", LV.enabled && (LV.hearing || LV.recognizing > 0));
    b.classList.toggle("speaking", LV.enabled && LV.aiSpeaking && !LV.hearing);
    tx.textContent = LV.hearing
      ? "正在听…"
      : LV.recognizing > 0
        ? "识别中…"
        : LV.aiSpeaking
          ? "播报中…"
          : LV.warming
            ? (LV.warmingNote || "唤醒语音…")
            : "语音中";
  }

  function pollAsrWarmup(mySeq) {
    clearInterval(LV.warmTimer);
    LV.warmTimer = setInterval(async () => {
      if (!LV.enabled || mySeq !== LV.sessionSeq) { clearInterval(LV.warmTimer); LV.warmTimer = 0; return; }
      try {
        const st = await api("/fb/api/asr-status");
        if (!LV.enabled || mySeq !== LV.sessionSeq) return;
        if (st.state === "ready") {
          LV.warming = false;
          LV.warmingNote = "";
          clearInterval(LV.warmTimer);
          LV.warmTimer = 0;
          updateLiveVoiceBadge();
        } else if (st.state === "downloading") {
          LV.warming = true;
          LV.warmingNote = "下载语音模型 " + Math.round(st.percent || 0) + "%";
          updateLiveVoiceBadge();
        } else if (st.state === "failed") {
          LV.warming = false;
          LV.warmingNote = "";
          clearInterval(LV.warmTimer);
          LV.warmTimer = 0;
          updateLiveVoiceBadge();
          if (S.visible) toast("语音模型准备失败：" + (st.error || ""), true);
        }
      } catch {}
    }, 900);
  }

  function stopTts() {
    LV.ttsGen++;
    LV.ttsQueue.length = 0;
    LV.ttsPumping = false;
    for (const c of LV.ttsCtrls) { try { c.abort(); } catch {} }
    LV.ttsCtrls.clear();
    if (LV.ttsSource) {
      try { LV.ttsSource.onended = null; LV.ttsSource.stop(); LV.ttsSource.disconnect(); } catch {}
      LV.ttsSource = null;
    }
    for (const src of LV.ttsSources) {
      try { src.onended = null; src.stop(); src.disconnect(); } catch {}
    }
    LV.ttsSources.clear();
    if (LV.ttsAnalyser) {
      try { LV.ttsAnalyser.disconnect(); } catch {}
      LV.ttsAnalyser = null;
    }
    clearInterval(LV.ttsTimer);
    LV.ttsTimer = 0;
    for (const resolve of LV.ttsCancelResolvers) {
      try { resolve(); } catch {}
    }
    LV.ttsCancelResolvers.clear();
    if (LV.aiSpeaking) {
      LV.aiSpeaking = false;
      updateLiveVoiceBadge();
      if (!LV.hearing) broadcastAudioViz({ active: false, level: 0 });
    }
  }

  function cleanSpeechText(raw) {
    return String(raw || "")
      .replace(/```[\s\S]*?```/g, "，代码已生成，")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/[*_`#>~|]/g, " ")
      .replace(/[ \t]+/g, " ")
      .trim();
  }

  function ensureTtsAudioContext() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!LV.ttsAc || LV.ttsAc.state === "closed") LV.ttsAc = new AC();
    if (LV.ttsAc.state === "suspended") { try { void LV.ttsAc.resume(); } catch {} }
    return LV.ttsAc;
  }

  function startTtsClauseStream(text, gen) {
    const state = {
      kind: "pending",
      sampleRate: 24000,
      audioBuf: null,
      chunks: [],
      queuedSamples: 0,
      done: false,
      failed: false,
      onChunk: null,
      readyResolve: null,
      readyPromise: null
    };
    state.readyPromise = new Promise((res) => { state.readyResolve = res; });
    const notifyReady = () => {
      if (state.readyResolve) {
        const r = state.readyResolve;
        state.readyResolve = null;
        r(state);
      }
      if (state.onChunk) state.onChunk();
    };
    (async () => {
      const ac = ensureTtsAudioContext();
      if (!ac) { state.failed = true; state.done = true; notifyReady(); return; }
      const ctrl = new AbortController();
      LV.ttsCtrls.add(ctrl);
      try {
        if (viewer) {
          const arr = await viewer.tts(text, getTtsVoice(), ctrl.signal);
          if (!arr || !arr.byteLength || gen !== LV.ttsGen) { state.failed = true; state.done = true; notifyReady(); return; }
          state.kind = "buffer";
          state.audioBuf = await ac.decodeAudioData(arr.slice(0));
          state.done = true;
          notifyReady();
          return;
        }
        const r = await fetch("/fb/api/tts", {
          method: "POST",
          headers: { "x-ocfb-token": T, "content-type": "application/json" },
          body: JSON.stringify({ text, voice: getTtsVoice(), format: "pcm" }),
          signal: ctrl.signal,
          cache: "no-store"
        });
        if (!r.ok || gen !== LV.ttsGen) { state.failed = true; state.done = true; notifyReady(); return; }
        const ct = String(r.headers.get("content-type") || "").toLowerCase();
        if (!ct.includes("audio/pcm") || !r.body?.getReader) {
          const arr = await r.arrayBuffer();
          if (!arr.byteLength || gen !== LV.ttsGen) { state.failed = true; state.done = true; notifyReady(); return; }
          state.kind = "buffer";
          state.audioBuf = await ac.decodeAudioData(arr.slice(0));
          state.done = true;
          notifyReady();
          return;
        }
        state.kind = "pcm";
        state.sampleRate = Math.max(8000, Math.min(96000, Number(r.headers.get("x-sample-rate")) || 24000));
        const reader = r.body.getReader();
        let carry = -1;
        const acc = new Float32Array(2160); // 90ms @ 24kHz
        let accLen = 0;
        let firstFlushed = false;
        const flushAcc = () => {
          if (!accLen) return;
          const slice = acc.slice(0, accLen);
          accLen = 0;
          state.chunks.push(slice);
          state.queuedSamples += slice.length;
          if (!firstFlushed && state.queuedSamples >= 1440) {
            firstFlushed = true;
            notifyReady();
          } else if (state.onChunk) {
            state.onChunk();
          }
        };
        while (gen === LV.ttsGen) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!value || !value.byteLength) continue;
          let idx = 0;
          if (carry >= 0) {
            const u16 = carry | (value[0] << 8);
            acc[accLen++] = (u16 >= 0x8000 ? u16 - 0x10000 : u16) / 32768;
            if (accLen >= acc.length) flushAcc();
            carry = -1;
            idx = 1;
          }
          const endEven = value.byteLength - ((value.byteLength - idx) & 1);
          for (; idx < endEven; idx += 2) {
            const u16 = value[idx] | (value[idx + 1] << 8);
            acc[accLen++] = (u16 >= 0x8000 ? u16 - 0x10000 : u16) / 32768;
            if (accLen >= acc.length) flushAcc();
          }
          if (idx < value.byteLength) carry = value[idx];
        }
        flushAcc();
        state.done = true;
        if (!state.queuedSamples && !firstFlushed) state.failed = true;
        notifyReady();
      } catch {
        state.failed = true;
        state.done = true;
        notifyReady();
      } finally {
        LV.ttsCtrls.delete(ctrl);
      }
    })();
    return state;
  }

  function startTtsAnalyserLoop(an, gen) {
    const td = new Uint8Array(an.fftSize);
    const fd = new Uint8Array(an.frequencyBinCount);
    clearInterval(LV.ttsTimer);
    LV.ttsTimer = setInterval(() => {
      if (!LV.enabled || LV.hearing || gen !== LV.ttsGen) { clearInterval(LV.ttsTimer); LV.ttsTimer = 0; return; }
      an.getByteTimeDomainData(td);
      an.getByteFrequencyData(fd);
      let sum = 0;
      for (let i = 0; i < td.length; i++) { const v = (td[i] - 128) / 128; sum += v * v; }
      const rms = Math.sqrt(sum / td.length);
      const lv = Math.min(1, Math.max(0.08, rms * 4.4));
      const bands = [];
      for (let b = 0; b < 8; b++) bands.push(Math.min(1, fd[2 + b * 4] / 195));
      broadcastAudioViz({ active: true, level: lv, bands, mode: "ai" });
    }, 40);
  }

  function playAudioBufferClause(audioBuf, gen) {
    return new Promise((resolve) => {
      if (!LV.enabled || LV.hearing || gen !== LV.ttsGen) { resolve(); return; }
      const ac = ensureTtsAudioContext();
      if (!ac) { resolve(); return; }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        LV.ttsCancelResolvers.delete(finish);
        if (LV.ttsSource === src) LV.ttsSource = null;
        if (LV.ttsAnalyser === an) {
          try { an.disconnect(); } catch {}
          LV.ttsAnalyser = null;
        }
        clearInterval(LV.ttsTimer);
        LV.ttsTimer = 0;
        resolve();
      };
      LV.ttsCancelResolvers.add(finish);
      const src = ac.createBufferSource();
      const an = ac.createAnalyser();
      an.fftSize = 128;
      an.smoothingTimeConstant = 0.68;
      src.buffer = audioBuf;
      src.connect(an);
      an.connect(ac.destination);
      LV.ttsSource = src;
      LV.ttsAnalyser = an;
      LV.aiSpeaking = true;
      if (LV.enabled && LV.currentClauseText) {
        LV.lastAiText = LV.currentClauseText;
        syncVoiceCaption({ active: true, phase: "speaking", userText: LV.lastUserText, aiText: LV.currentClauseText });
      }
      updateLiveVoiceBadge();
      startTtsAnalyserLoop(an, gen);

      src.onended = finish;
      try { src.start(0); } catch { finish(); }
    });
  }

  function playPcmClauseStream(stream, gen) {
    return new Promise((resolve) => {
      if (!LV.enabled || LV.hearing || gen !== LV.ttsGen || stream.failed) { resolve(); return; }
      const ac = ensureTtsAudioContext();
      if (!ac) { resolve(); return; }
      const an = ac.createAnalyser();
      an.fftSize = 128;
      an.smoothingTimeConstant = 0.68;
      an.connect(ac.destination);
      LV.ttsAnalyser = an;
      LV.aiSpeaking = true;
      if (LV.enabled && LV.currentClauseText) {
        LV.lastAiText = LV.currentClauseText;
        syncVoiceCaption({ active: true, phase: "speaking", userText: LV.lastUserText, aiText: LV.currentClauseText });
      }
      updateLiveVoiceBadge();
      startTtsAnalyserLoop(an, gen);

      let nextTime = ac.currentTime + 0.016;
      let activeNodes = 0;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        stream.onChunk = null;
        LV.ttsCancelResolvers.delete(finish);
        if (LV.ttsAnalyser === an) {
          try { an.disconnect(); } catch {}
          LV.ttsAnalyser = null;
        }
        clearInterval(LV.ttsTimer);
        LV.ttsTimer = 0;
        resolve();
      };
      LV.ttsCancelResolvers.add(finish);

      const checkDone = () => {
        if (settled) return;
        if (!LV.enabled || LV.hearing || gen !== LV.ttsGen) { finish(); return; }
        if (stream.done && stream.chunks.length === 0 && activeNodes === 0) finish();
      };

      const schedulePending = () => {
        if (settled || !LV.enabled || LV.hearing || gen !== LV.ttsGen) { checkDone(); return; }
        while (stream.chunks.length > 0) {
          const pcm = stream.chunks.shift();
          if (!pcm || !pcm.length) continue;
          const buf = ac.createBuffer(1, pcm.length, stream.sampleRate);
          buf.getChannelData(0).set(pcm);
          const src = ac.createBufferSource();
          src.buffer = buf;
          src.connect(an);
          LV.ttsSources.add(src);
          LV.ttsSource = src;
          activeNodes++;
          const startAt = Math.max(ac.currentTime + 0.010, nextTime);
          nextTime = startAt + buf.duration;
          src.onended = () => {
            LV.ttsSources.delete(src);
            if (LV.ttsSource === src) LV.ttsSource = null;
            activeNodes = Math.max(0, activeNodes - 1);
            checkDone();
          };
          try {
            src.start(startAt);
          } catch {
            LV.ttsSources.delete(src);
            activeNodes = Math.max(0, activeNodes - 1);
          }
        }
      };

      stream.onChunk = () => {
        schedulePending();
        checkDone();
      };
      schedulePending();
      checkDone();
    });
  }

  async function pumpTtsQueue(gen) {
    if (LV.ttsPumping || gen !== LV.ttsGen) return;
    LV.ttsPumping = true;
    try {
      while (LV.ttsQueue.length && LV.enabled && !LV.hearing && gen === LV.ttsGen) {
        const item = LV.ttsQueue[0];
        if (!item.stream) item.stream = startTtsClauseStream(item.text, gen);
        // 同步预取下一句流式音频，实现句子间 0ms 无缝衔接
        const next = LV.ttsQueue[1];
        if (next && !next.stream) next.stream = startTtsClauseStream(next.text, gen);
        const ready = await item.stream.readyPromise;
        if (!LV.enabled || LV.hearing || gen !== LV.ttsGen) break;
        LV.ttsQueue.shift();
        LV.currentClauseText = item.text;
        if (ready && !ready.failed) {
          if (ready.kind === "pcm") await playPcmClauseStream(ready, gen);
          else if (ready.audioBuf) await playAudioBufferClause(ready.audioBuf, gen);
        }
      }
    } finally {
      if (gen === LV.ttsGen) {
        LV.ttsPumping = false;
        LV.aiSpeaking = false;
        LV.currentClauseText = "";
        updateLiveVoiceBadge();
        if (!LV.hearing) broadcastAudioViz({ active: false, level: 0 });
        if (!LV.hearing && LV.recognizing === 0 && !S.running) scheduleVoiceCaptionIdleFade(4200);
      }
    }
  }

  function enqueueTtsClause(raw, resetFirst) {
    if (!LV.enabled || LV.hearing) return;
    let clean = cleanSpeechText(raw);
    if (!clean) return;
    if (clean.length > 180) clean = clean.slice(0, 178) + "。";
    if (resetFirst) stopTts();
    const gen = LV.ttsGen;
    const entry = { text: clean, stream: null };
    if (LV.ttsQueue.length < 2) entry.stream = startTtsClauseStream(clean, gen);
    LV.ttsQueue.push(entry);
    void pumpTtsQueue(gen);
  }

  function speakConcise(raw) {
    enqueueTtsClause(raw, true);
  }

  function releaseVoiceHold() {
    if (!LV.holdActive) return;
    LV.holdActive = false;
    void api("/fb/api/voice-hold", { hold: false }).catch(() => {});
  }

  function tryVoiceResolvePrompt(text) {
    const norm = text.replace(/[。，！？、.!?,~\s]/g, "").toLowerCase();
    if (!norm) return false;
    const ordMap = [["第一", 0], ["第1", 0], ["选一", 0], ["第二", 1], ["第2", 1], ["选二", 1], ["第三", 2], ["第3", 2], ["第四", 3], ["第4", 3]];
    const yesRe = /^(确认|确定|允许|同意|继续|执行|是的|好的|好|可以|没问题|ok|yes)$/i;
    const noRe = /^(取消|拒绝|不要|算了|停|关闭|不|否|no|cancel)$/i;

    if (S.desktopPrompts.length) {
      const p = S.desktopPrompts[S.desktopPrompts.length - 1];
      const opts = p.options || [];
      if (noRe.test(norm)) { void resolveDp(p.id, "cancel", "", true, "voice"); return true; }
      for (const [k, idx] of ordMap) {
        if (norm.includes(k) && opts[idx]) { void resolveDp(p.id, opts[idx].id, "", false, "voice"); return true; }
      }
      for (const o of opts) {
        const ol = String(o.label || "").replace(/[。，！？、.!?,~\s]/g, "").toLowerCase();
        if (ol && (norm === ol || (ol.length >= 2 && norm.includes(ol)))) {
          void resolveDp(p.id, o.id, "", false, "voice");
          return true;
        }
      }
      if (yesRe.test(norm) && opts[0]) { void resolveDp(p.id, opts[0].id, "", false, "voice"); return true; }
      if (p.kind === "ask" && text.trim().length >= 2) {
        void resolveDp(p.id, "custom", text.trim(), false, "voice");
        return true;
      }
    }
    if (S.approvals.length && S.key) {
      const a = S.approvals[0];
      if (yesRe.test(norm)) {
        void api("/fb/api/approve", { key: S.key, sessionResource: a.sessionResource, id: a.id, allow: true }).then(() => poll(true)).catch(() => {});
        return true;
      }
      if (noRe.test(norm)) {
        void api("/fb/api/approve", { key: S.key, sessionResource: a.sessionResource, id: a.id, allow: false }).then(() => poll(true)).catch(() => {});
        return true;
      }
    }
    return false;
  }

  async function runVoiceClauseSerial(text) {
    const clean = String(text || "").trim();
    if (!clean) return;
    LV.lastUserText = clean;
    LV.lastAiText = "";
    releaseVoiceHold();
    if (tryVoiceResolvePrompt(clean)) {
      syncVoiceCaption({ active: true, phase: "user", userText: clean, status: "已执行你的选择" }, 2600);
      return;
    }
    if (S.running && /^(停下|停止|暂停|别点了|别动了|停一下|取消操作)[。！!.,]?$/.test(clean)) {
      syncVoiceCaption({ active: true, phase: "user", userText: clean, status: "已停止当前执行" }, 2600);
      await stop();
      return;
    }
    syncVoiceCaption({ active: true, phase: "thinking", userText: clean, status: S.running ? "已补充指令 · 正在调整…" : "正在思考并执行…" });
    const owner = panelOwner();
    const mSel = curModel();
    const isBargeCorrection = S.running && /(不对|不是|错了|算了|改成|换成|别点|不要|停|等一下|等下|重新)/.test(clean);
    const body = {
      key: owner.key,
      ...(!owner.key ? { draftKey: draftKey || (draftKey = draftId()) } : {}),
      text: clean,
      voiceTurn: true,
      hotFrame: true,
      ...(isBargeCorrection ? { interrupt: true, steer: true } : (S.running ? { steer: true } : {})),
      ...(!owner.key && mSel ? { draftConfig: draftOptions.get(mSel.identifier) } : {}),
      ...(mSel ? { model: { vendor: mSel.vendor, id: viewer ? mSel.identifier : mSel.id } } : {}),
      attachments: [],
      contexts: []
    };
    try {
      const r = await api("/fb/api/send", body);
      if (!r.key) return;
      if (r.key !== S.key) { openChat(r.key); setRunning(true); return; }
      setRunning(true);
      poll(true);
    } catch (e) {
      toast("语音发送：" + (e.message || e), true);
      syncVoiceCaption({ active: true, phase: "user", userText: clean, status: "发送失败：" + (e.message || e) }, 3800);
    }
  }

  function sendVoiceClause(text) {
    const run = LV.sendChain.then(() => runVoiceClauseSerial(text), () => runVoiceClauseSerial(text));
    LV.sendChain = run.catch(() => {});
    return run;
  }

  function schedulePendingClauseFlush(mySeq) {
    clearTimeout(LV.pendingTimer);
    LV.pendingTimer = setTimeout(() => {
      LV.pendingTimer = 0;
      if (mySeq !== LV.sessionSeq || !LV.enabled) return;
      if (LV.hearing || LV.recognizing > 0) {
        schedulePendingClauseFlush(mySeq);
        return;
      }
      const pending = LV.pendingClause;
      LV.pendingClause = "";
      if (pending) void sendVoiceClause(pending);
    }, 560);
  }

  async function queueOrSendVoiceClause(tx, mySeq) {
    clearTimeout(LV.pendingTimer);
    LV.pendingTimer = 0;
    let combined = tx;
    if (LV.pendingClause) {
      const lead = LV.pendingClause.replace(/[。！!？?，,、\s]+$/, "");
      LV.pendingClause = "";
      combined = lead ? (lead + "，" + tx) : tx;
    } else {
      const isIncompleteLead = !S.running
        && !S.desktopPrompts.length
        && !S.approvals.length
        && tx.length <= 7
        && /^(呃|嗯|啊|那个|就是|然后|然后你|那你|那你现在|你现在|帮我|请帮我|把|把我|给|给我)[，,。！!？?、\s]*$/.test(tx);
      if (isIncompleteLead) {
        LV.pendingClause = tx;
        syncVoiceCaption({ active: true, phase: "hearing", userText: tx, status: "继续说…" });
        schedulePendingClauseFlush(mySeq);
        return;
      }
    }
    await sendVoiceClause(combined);
  }

  async function transcribeLiveChunk(samples, lang, mySeq) {
    if (samples.length < 2600 || mySeq !== LV.sessionSeq || !LV.enabled) {
      if (LV.pendingClause) schedulePendingClauseFlush(mySeq);
      else if (LV.caption?.phase === "hearing") scheduleVoiceCaptionIdleFade(600);
      return;
    }
    const blob = encodeWav16k(samples);
    LV.recognizing++;
    updateLiveVoiceBadge();
    syncVoiceCaption({ active: true, phase: "recognizing", userText: LV.pendingClause || "", status: "正在识别…" });
    try {
      let j, ok = true;
      if (viewer) {
        try { j = await viewer.asr(blob, "audio/wav", lang || "zh", undefined, { skipVad: true }); }
        catch (err) { ok = false; j = { error: err?.message || String(err) }; }
      } else {
        const r = await fetch("/fb/api/asr?lang=" + encodeURIComponent(lang || "zh") + "&skip_vad=1", {
          method: "POST",
          headers: { "x-ocfb-token": T, "content-type": "audio/wav" },
          body: blob,
          cache: "no-store"
        });
        ok = r.ok;
        j = await r.json().catch(() => ({}));
      }
      if (mySeq !== LV.sessionSeq || !LV.enabled) return;
      if (!ok) {
        if (S.visible) toast(j.error || "实时语音识别不可用", true);
        syncVoiceCaption({ active: true, phase: "user", userText: "", status: j.error || "语音识别暂不可用" }, 3200);
        return;
      }
      if (LV.warming) { LV.warming = false; LV.warmingNote = ""; }
      const tx = String(j.text || "").trim();
      const isKanaNoise = (lang || "zh") !== "ja" && /^[\u3040-\u30ff\u31f0-\u31ff\uac00-\ud7af。、.,!?\s]+$/.test(tx);
      const isIdleFillerWhileRunning = S.running && !S.desktopPrompts.length && !S.approvals.length && /^([嗯啊呃哦噢唉唔哈嘿诶]+)[。，！？!?,.\s]*$/.test(tx);
      if (!tx || isKanaNoise || isIdleFillerWhileRunning || (tx.length < 2 && !/[好行是否对停]/.test(tx))) {
        if (LV.pendingClause) {
          schedulePendingClauseFlush(mySeq);
        } else if (LV.lastUserText && (S.running || LV.aiSpeaking)) {
          syncVoiceCaption({ active: true, phase: LV.aiSpeaking ? "speaking" : "thinking", userText: LV.lastUserText, aiText: LV.lastAiText, status: S.running ? "正在思考并执行…" : "" });
        } else {
          syncVoiceCaption({ active: false });
        }
        return;
      }
      await queueOrSendVoiceClause(tx, mySeq);
    } catch {
      syncVoiceCaption({ active: false });
    } finally {
      LV.recognizing = Math.max(0, LV.recognizing - 1);
      updateLiveVoiceBadge();
    }
  }

  function stopLiveVoiceLoop() {
    LV.sessionSeq++;
    LV.starting = false;
    LV.warming = false;
    LV.warmingNote = "";
    LV.recognizing = 0;
    LV.hearing = false;
    LV.lastUserText = "";
    LV.lastAiText = "";
    LV.pendingClause = "";
    clearTimeout(LV.pendingTimer);
    LV.pendingTimer = 0;
    clearTimeout(LV.captionHideTimer);
    LV.captionHideTimer = 0;
    LV.caption = null;
    fb?.pushVoiceCaption?.({ active: false });
    stopTts();
    releaseVoiceHold();
    clearInterval(LV.timer);
    clearInterval(LV.warmTimer);
    LV.timer = 0;
    LV.warmTimer = 0;
    stopTracks(LV.stream);
    LV.stream = null;
    if (LV.ac) { try { void LV.ac.close(); } catch {} LV.ac = null; }
    broadcastAudioViz({ active: false, level: 0 });
    updateLiveVoiceBadge();
  }

  async function startLiveVoiceLoop() {
    if (LV.starting || LV.stream) return;
    if (viewer && !viewer.canVoice()) return;
    const mySeq = ++LV.sessionSeq;
    LV.starting = true;
    try {
      if (V.active) cancelVoice(V.active);
      const d = await loadDict();
      if (mySeq !== LV.sessionSeq || !LV.enabled) return;
      const md = navigator.mediaDevices;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!md?.getUserMedia || !AC) throw new Error(window.isSecureContext ? "当前环境不支持麦克风实时收音。" : "浏览器要求 HTTPS 或 localhost 才能开启实时语音麦克风。");
      const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
      if (d.micLabel) {
        const found = (await listMics(false)).find((x) => x.label === d.micLabel);
        if (found) audio.deviceId = { exact: found.deviceId };
      }
      const stream = await md.getUserMedia({ audio });
      if (mySeq !== LV.sessionSeq || !LV.enabled) { stopTracks(stream); return; }
      LV.stream = stream;
      const ac = LV.ac = new AC();
      const src = ac.createMediaStreamSource(stream);
      const an = ac.createAnalyser();
      an.fftSize = 512;
      an.smoothingTimeConstant = 0.66;
      const proc = ac.createScriptProcessor(2048, 1, 1);
      const mute = ac.createGain();
      mute.gain.value = 0;
      src.connect(an);
      src.connect(proc);
      proc.connect(mute);
      mute.connect(ac.destination);

      const inRate = ac.sampleRate || 48000;
      const binHz = inRate / an.fftSize;
      const vLoBin = Math.max(2, Math.floor(240 / binHz));
      const vHiBin = Math.min(an.frequencyBinCount - 1, Math.ceil(3600 / binHz));
      const cLoBin = Math.min(an.frequencyBinCount - 1, Math.floor(4800 / binHz));
      const cHiBin = Math.min(an.frequencyBinCount - 1, Math.ceil(9800 / binHz));
      const PRE_MAX = 5600; // 350ms @ 16kHz 预录缓冲，不丢句首字音
      const preRing = new Float32Array(PRE_MAX);
      let prePos = 0, preFilled = 0;
      let speechChunks = [];
      let speechSamples = 0;
      let noiseFloor = 0.013;
      let hotFrames = 0;
      let silenceMs = 0;
      let speechMs = 0;
      let partialBusy = false;
      let lastPartialAt = 0;
      let lastPartialSamples = 0;
      const TICK_MS = 30;

      proc.onaudioprocess = (ev) => {
        if (mySeq !== LV.sessionSeq || !LV.enabled) return;
        const ch = ev.inputBuffer.getChannelData(0);
        const step = inRate / 16000;
        const outLen = Math.max(1, Math.floor(ch.length / step));
        const down = new Float32Array(outLen);
        for (let i = 0; i < outLen; i++) down[i] = ch[Math.min(ch.length - 1, Math.floor(i * step))];
        if (LV.hearing) {
          speechChunks.push(down);
          speechSamples += down.length;
        } else {
          for (let i = 0; i < down.length; i++) {
            preRing[prePos] = down[i];
            prePos = (prePos + 1) % PRE_MAX;
            if (preFilled < PRE_MAX) preFilled++;
          }
        }
      };

      const maybePreviewHearingText = () => {
        if (viewer || LV.warming || partialBusy || !LV.hearing) return;
        if (speechSamples < 8800 || (speechSamples - lastPartialSamples) < 4800) return;
        const nowTs = performance.now();
        if (nowTs - lastPartialAt < 480) return;
        lastPartialAt = nowTs;
        lastPartialSamples = speechSamples;
        partialBusy = true;
        const maxSnap = 64000;
        const snapLen = Math.min(speechSamples, maxSnap);
        const snap = new Float32Array(snapLen);
        let skip = speechSamples - snapLen;
        let off = 0;
        for (const c of speechChunks) {
          if (skip >= c.length) { skip -= c.length; continue; }
          const sub = skip > 0 ? c.subarray(skip) : c;
          skip = 0;
          const take = Math.min(sub.length, snapLen - off);
          if (take > 0) { snap.set(sub.subarray(0, take), off); off += take; }
          if (off >= snapLen) break;
        }
        const wav = encodeWav16k(snap);
        const lang = V.dict?.language || "zh";
        void fetch("/fb/api/asr?lang=" + encodeURIComponent(lang) + "&skip_vad=1&prewarm_tts=0&partial=1", {
          method: "POST",
          headers: { "x-ocfb-token": T, "content-type": "audio/wav" },
          body: wav,
          cache: "no-store"
        }).then((r) => r.ok ? r.json() : null).then((j) => {
          if (!j || !LV.hearing || mySeq !== LV.sessionSeq || !LV.enabled) return;
          const pTx = String(j.text || "").trim();
          const isKana = lang !== "ja" && /^[\u3040-\u30ff\u31f0-\u31ff\uac00-\ud7af。、.,!?\s]+$/.test(pTx);
          if (pTx && !isKana) {
            const lead = LV.pendingClause ? LV.pendingClause.replace(/[。！!？?，,、\s]+$/, "") + "，" : "";
            syncVoiceCaption({ active: true, phase: "hearing", userText: lead + pTx, status: "正在听…" });
          }
        }).catch(() => {}).finally(() => { partialBusy = false; });
      };

      const td = new Uint8Array(an.fftSize);
      const fd = new Uint8Array(an.frequencyBinCount);
      const flushClause = () => {
        const chunks = speechChunks;
        const total = speechSamples;
        speechChunks = [];
        speechSamples = 0;
        lastPartialSamples = 0;
        LV.hearing = false;
        hotFrames = 0;
        silenceMs = 0;
        speechMs = 0;
        updateLiveVoiceBadge();
        broadcastAudioViz({ active: false, level: 0 });
        if (total < 2600) {
          releaseVoiceHold();
          if (LV.pendingClause) {
            schedulePendingClauseFlush(mySeq);
          } else if (LV.lastUserText && (S.running || LV.aiSpeaking)) {
            syncVoiceCaption({ active: true, phase: LV.aiSpeaking ? "speaking" : "thinking", userText: LV.lastUserText, aiText: LV.lastAiText, status: S.running ? "正在思考并执行…" : "" });
          } else {
            syncVoiceCaption({ active: false });
          }
          return;
        }
        const merged = new Float32Array(total);
        let off = 0;
        for (const c of chunks) { merged.set(c, off); off += c.length; }
        void transcribeLiveChunk(merged, V.dict?.language || "zh", mySeq);
      };

      LV.timer = setInterval(() => {
        if (mySeq !== LV.sessionSeq || !LV.enabled) return;
        an.getByteTimeDomainData(td);
        an.getByteFrequencyData(fd);
        let sum = 0;
        for (let i = 0; i < td.length; i++) { const v = (td[i] - 128) / 128; sum += v * v; }
        const rms = Math.sqrt(sum / td.length);

        let vocalSum = 0, clickSum = 0;
        for (let i = vLoBin; i <= vHiBin; i++) vocalSum += fd[i];
        for (let i = cLoBin; i <= cHiBin; i++) clickSum += fd[i];
        const vocalAvg = vocalSum / Math.max(1, vHiBin - vLoBin + 1);
        const clickAvg = clickSum / Math.max(1, cHiBin - cLoBin + 1);
        const isVoiceLike = vocalAvg >= 18 && vocalAvg >= clickAvg * 0.72;

        const baseThresh = Math.max(0.019, Math.min(0.062, noiseFloor * 2.35));
        const thresh = LV.aiSpeaking ? Math.max(0.050, baseThresh * 1.85) : baseThresh;

        if (rms > thresh && (LV.hearing || isVoiceLike)) {
          hotFrames++;
          silenceMs = 0;
          speechMs += TICK_MS;
          const lv = Math.min(1, Math.max(0.14, (rms - thresh * 0.6) * 5.8));
          const bands = [];
          const bandStep = Math.max(1, Math.floor((vHiBin - vLoBin) / 8));
          for (let b = 0; b < 8; b++) bands.push(Math.min(1, fd[vLoBin + b * bandStep] / 205));
          broadcastAudioViz({ active: true, level: lv, bands, mode: "user" });

          if (!LV.hearing && hotFrames >= (LV.aiSpeaking ? 5 : 2)) {
            LV.hearing = true;
            clearTimeout(LV.pendingTimer);
            LV.pendingTimer = 0;
            lastPartialAt = performance.now();
            lastPartialSamples = 0;
            stopTts();
            void api("/fb/api/voice-warm", {}).catch(() => {});
            updateLiveVoiceBadge();
            syncVoiceCaption({ active: true, phase: "hearing", userText: LV.pendingClause || "", status: "正在听你说话…" });
            if (preFilled > 0) {
              const pre = new Float32Array(preFilled);
              if (preFilled < PRE_MAX) pre.set(preRing.subarray(0, preFilled));
              else {
                const tail = PRE_MAX - prePos;
                pre.set(preRing.subarray(prePos), 0);
                pre.set(preRing.subarray(0, prePos), tail);
              }
              speechChunks = [pre];
              speechSamples = pre.length;
              preFilled = 0;
              prePos = 0;
            }
          }
          if (LV.hearing) maybePreviewHearingText();
          if (LV.hearing && S.running && !LV.holdActive && speechMs >= 360) {
            LV.holdActive = true;
            void api("/fb/api/voice-hold", { hold: true, maxMs: 9000 }).catch(() => {});
          }
          if (LV.hearing && speechMs >= 14000) flushClause();
        } else {
          if (!LV.hearing) {
            hotFrames = Math.max(0, hotFrames - 1);
            if (!isVoiceLike) noiseFloor = noiseFloor * 0.96 + rms * 0.04;
            if (!LV.aiSpeaking) broadcastAudioViz({ active: false, level: 0 });
          } else {
            silenceMs += TICK_MS;
            const endSilenceMs = speechMs < 900 ? 360 : 310;
            if (silenceMs < 180) {
              broadcastAudioViz({ active: true, level: 0.1, bands: [0.12, 0.16, 0.14, 0.12, 0.1, 0.12, 0.1, 0.08], mode: "user" });
            } else if (silenceMs >= endSilenceMs) {
              flushClause();
            }
          }
        }
      }, TICK_MS);

      for (const trk of stream.getAudioTracks()) {
        trk.addEventListener("ended", () => { if (mySeq === LV.sessionSeq && LV.enabled) void setLiveVoice(false, true); }, { once: true });
      }
      // 开启瞬间给予一次简短轻盈的边框唤醒脉冲确认
      broadcastAudioViz({ active: true, level: 0.48, bands: [0.45, 0.65, 0.55, 0.75, 0.5, 0.65, 0.55, 0.4], mode: "user" });
      setTimeout(() => { if (LV.enabled && !LV.hearing && !LV.aiSpeaking) broadcastAudioViz({ active: false, level: 0 }); }, 420);
    } catch (e) {
      toast("实时语音无法开启：" + (e.message || e), true);
      LV.enabled = false;
      fb?.setLiveVoice?.(false);
      stopLiveVoiceLoop();
    } finally {
      LV.starting = false;
      updateLiveVoiceBadge();
    }
  }

  async function setLiveVoice(on, notifyMain) {
    if (viewer && on && !viewer.canVoice()) { toast("当前访问账号没有语音权限。", true); return; }
    const next = !!on;
    if (LV.enabled === next && (next ? !!LV.stream || LV.starting : true)) {
      updateLiveVoiceBadge();
      return;
    }
    LV.enabled = next;
    updateLiveVoiceBadge();
    if (notifyMain) fb?.setLiveVoice?.(next);
    if (next) {
      ensureTtsAudioContext();
      // 记录开启时已有的历史轮次，避免一开语音就把旧消息重新念一遍
      for (const t of S.chat?.turns || []) {
        if (t?.id && t.state === "complete") LV.ignoreTurnIds.add(t.id);
      }
      api("/fb/api/voice-mode", { enabled: true }).then((r) => {
        if (!LV.enabled) return;
        const st = r?.asr?.state;
        if (st && st !== "ready") {
          LV.warming = true;
          LV.warmingNote = st === "downloading" ? ("下载语音模型 " + Math.round(r.asr.percent || 0) + "%") : "唤醒语音…";
          updateLiveVoiceBadge();
          pollAsrWarmup(LV.sessionSeq);
        }
      }).catch(() => {});
      await startLiveVoiceLoop();
    } else {
      void api("/fb/api/voice-mode", { enabled: false }).catch(() => {});
      stopLiveVoiceLoop();
    }
  }

  function feedStreamingTurnTts(turn) {
    if (!turn || !turn.id || LV.ignoreTurnIds.has(turn.id) || turn.id === LV.spokenTurnId) return;
    const rawMd = (turn.parts || []).filter((p) => p.type === "md" && p.text).map((p) => p.text).join(" ");
    if (!rawMd) return;
    if (LV.streamTurnId !== turn.id) {
      LV.streamTurnId = turn.id;
      LV.spokenOffset = 0;
      LV.spokenChars = 0;
    }
    const clean = cleanSpeechText(rawMd);
    if (!clean) return;
    const MAX_TURN_SPEECH = 220;
    while (LV.spokenChars < MAX_TURN_SPEECH && LV.spokenOffset < clean.length) {
      const rest = clean.slice(LV.spokenOffset);
      const isFirstClause = LV.spokenOffset === 0;
      const m = /[。！？!?；;，,：:、\n]/.exec(rest);
      const minCut = isFirstClause ? 2 : (m && /[，,：:、]/.test(m[0]) ? 10 : 5);
      if (m && m.index + 1 >= minCut) {
        const clause = rest.slice(0, m.index + 1).trim();
        LV.spokenOffset += m.index + 1;
        if (clause) {
          const take = clause.slice(0, MAX_TURN_SPEECH - LV.spokenChars);
          LV.spokenChars += take.length;
          enqueueTtsClause(take, false);
        }
        continue;
      }
      if (isFirstClause && turn.state !== "complete" && rest.length >= 18) {
        let cut = 16;
        while (cut < rest.length && cut < 24 && /[A-Za-z0-9]/.test(rest[cut - 1]) && /[A-Za-z0-9]/.test(rest[cut])) cut++;
        const clause = rest.slice(0, cut).trim();
        if (clause.length >= 6) {
          LV.spokenOffset += cut;
          const take = clause.slice(0, MAX_TURN_SPEECH - LV.spokenChars);
          LV.spokenChars += take.length;
          enqueueTtsClause(take, false);
          continue;
        }
      }
      if (turn.state === "complete") {
        const tail = rest.trim().slice(0, MAX_TURN_SPEECH - LV.spokenChars);
        LV.spokenOffset = clean.length;
        if (tail) {
          LV.spokenChars += tail.length;
          enqueueTtsClause(tail, false);
        }
      }
      break;
    }
    if (turn.state === "complete" || LV.spokenChars >= MAX_TURN_SPEECH) {
      LV.spokenTurnId = turn.id;
    }
  }

  function onPollSynced(j) {
    renderDesktopPrompts();
    if (!LV.enabled) return;
    for (const p of S.desktopPrompts) {
      if (!LV.spokenPromptIds.has(p.id)) {
        LV.spokenPromptIds.add(p.id);
        const opts = (p.options || []).map((o) => o.label).join("，或 ");
        speakConcise((p.title || "需要你确认") + (opts ? "。可选：" + opts : ""));
        return;
      }
    }
    const turns = j?.chat?.turns || [];
    const last = turns[turns.length - 1];
    if (last) {
      feedStreamingTurnTts(last);
      if (LV.lastUserText && !LV.hearing && LV.recognizing === 0 && !LV.aiSpeaking) {
        const rawMd = (last.parts || []).filter((p) => p.type === "md" && p.text).map((p) => p.text).join(" ");
        const preview = cleanSpeechText(rawMd).slice(0, 120);
        if (preview) {
          LV.lastAiText = preview;
          syncVoiceCaption({ active: true, phase: "speaking", userText: LV.lastUserText, aiText: preview });
        } else if (last.state === "failed") {
          syncVoiceCaption({ active: true, phase: "user", userText: LV.lastUserText, status: "失败：" + String(last.error || "本轮请求出错").slice(0, 68) }, 5500);
          return;
        } else if (j?.chat?.running) {
          syncVoiceCaption({ active: true, phase: "thinking", userText: LV.lastUserText, status: "正在思考并执行…" });
        }
        if (!j?.chat?.running && !LV.aiSpeaking) {
          scheduleVoiceCaptionIdleFade(4500);
        }
      }
    }
  }

  // 主窗口或子代理触发 desktop_prompt 时（即使当前未创建临时对话），面板也实时同步显示选择浮窗
  setInterval(async () => {
    if ((!S.visible && !LV.enabled) || (S.key && S.running)) return;
    if (viewer && !viewer.canApprove()) return;
    try {
      const r = await api("/fb/api/prompts");
      if (Array.isArray(r.prompts)) {
        S.desktopPrompts = r.prompts;
        if (Array.isArray(r.controlPrompts)) S.controlPrompts = r.controlPrompts;
        renderDesktopPrompts();
        if (LV.enabled) {
          for (const p of S.desktopPrompts) {
            if (!LV.spokenPromptIds.has(p.id)) {
              LV.spokenPromptIds.add(p.id);
              const opts = (p.options || []).map((o) => o.label).join("，或 ");
              speakConcise((p.title || "需要你确认") + (opts ? "。可选：" + opts : ""));
              break;
            }
          }
        }
      }
    } catch {}
  }, 1200);
  if ($("bLiveVoice")) {
    $("bLiveVoice").onclick = (e) => { e.stopPropagation(); void setLiveVoice(false, true); };
  }

  // ---------- 展开 / 收起动画（球 ⇄ 面板双向锚点形变，无闪烁预置帧） ----------
  const app = $("app");
  panelViz = installPanelPerimeterViz(app);
  let phase = "closed", epoch = 0, closeFallback = 0, expandRaf1 = 0, expandRaf2 = 0;
  function cancelExpandRaf() {
    if (expandRaf1) { cancelAnimationFrame(expandRaf1); expandRaf1 = 0; }
    if (expandRaf2) { cancelAnimationFrame(expandRaf2); expandRaf2 = 0; }
  }
  function resetClosed() {
    cancelVoice();
    cancelExpandRaf();
    epoch++; phase = "closed"; clearTimeout(closeFallback);
    app.inert = true; app.style.transition = "none"; app.classList.add("closed");
    void app.offsetWidth; app.style.transition = "";
  }
  function endCollapse(ticket) {
    if (ticket !== epoch || phase !== "closing") return;
    clearTimeout(closeFallback); phase = "closed"; S.visible = false;
    fb?.hidePanel();
  }
  app.addEventListener("transitionend", e => {
    if (e.target === app && e.propertyName === "clip-path") endCollapse(epoch);
  });
  function collapse() {
    if (viewer) return viewer.hidePanel();
    if (phase === "closing" || phase === "closed") return;
    cancelExpandRaf();
    const ticket = ++epoch; phase = "closing";
    fb?.panelClosing?.(); closeCtxm(); closeCx(); closeModelPicker();
    cancelVoice();
    app.inert = true; app.classList.add("closed");
    closeFallback = setTimeout(() => endCollapse(ticket), reduceMotion() ? 0 : 210);
  }
  function expand(o, sendAck) {
    const ackSeq = o && typeof o.seq === "number" ? o.seq : undefined;
    if (phase === "open") { if (sendAck) fb?.openStaged?.(ackSeq); return; }
    const reverse = phase === "closing", ticket = ++epoch;
    cancelExpandRaf();
    clearTimeout(closeFallback); phase = "opening"; app.inert = false;
    if (o) {
      app.style.setProperty("--ox", o.ox + "px"); app.style.setProperty("--oy", o.oy + "px");
      app.style.setProperty("--r", (o.radius || 20) + "px");
      $("grip").className = (o.right ? "l" : "r") + (o.bottom ? " t" : " b");
    }
    const reveal = () => {
      if (ticket !== epoch) return;
      app.classList.remove("closed"); phase = "open"; S.visible = true;
      if (!app.contains(document.activeElement)) $("input").focus({ preventScroll: true });
      poll(true); loadState();
    };
    if (reverse || reduceMotion()) { if (sendAck) fb?.openStaged?.(ackSeq); app.style.transition = ""; reveal(); return; }
    app.style.transition = "none"; app.classList.add("closed"); void app.offsetWidth;
    expandRaf1 = requestAnimationFrame(() => {
      expandRaf1 = 0;
      if (ticket !== epoch) return;
      app.style.transition = "";
      expandRaf2 = requestAnimationFrame(() => {
        expandRaf2 = 0;
        if (ticket !== epoch) return;
        if (sendAck) fb?.openStaged?.(ackSeq);
        reveal();
      });
    });
  }
  if (fb && !viewer) {
    fb.on("ocfb:prepare-open", (o) => expand(o, true));
    fb.on("ocfb:shown", (o) => expand(o, false));
    fb.on("ocfb:reset-closed", () => resetClosed());
    fb.on("ocfb:collapse", () => collapse());
    fb.on("ocfb:theme", (t) => {
      if (!t || typeof t !== "object") return;
      if ("themeColors" in t || "themeKind" in t) applyPanelTheme(t.themeKind ?? S.st?.themeKind ?? 2, t.themeColors || null);
      else applyPanelTheme(S.st?.themeKind ?? 2, t);
    });
    fb.on("ocfb:live-voice", (v) => { void setLiveVoice(!!(v && v.enabled), false); });
    if (typeof fb.getLiveVoice === "function") {
      fb.getLiveVoice().then((v) => { if (v && v.enabled) void setLiveVoice(true, false); }).catch(() => {});
    }
  } else { phase = "open"; app.classList.remove("closed"); }

  document.addEventListener("visibilitychange", () => { S.visible = document.visibilityState === "visible"; if (S.visible) poll(true); else cancelVoice(); });
  addEventListener("pagehide", () => { if (LV.enabled) stopLiveVoiceLoop(); });
  window.__ocfbPanel = { S, LV, md, send, loadState, poll, openChat, newChat, addImage, addPath, addText, renderAtts, collapse, expand, setLiveVoice, applyPanelTheme };
  if (viewer) {
    document.title = "临时对话";
    $("ttl").title = "临时对话";
    $("grip").style.display = "none";
    const bMain = $("bMain");
    const syncDockBtn = (docked) => {
      if (!bMain) return;
      bMain.title = docked ? "切换为自由浮动面板" : "停靠在右侧栏";
      bMain.innerHTML = docked
        ? '<svg viewBox="0 0 16 16"><rect x="4.5" y="2.5" width="9" height="7.5" rx="1.2"/><rect x="2.2" y="5.5" width="9" height="8" rx="1.2" fill="var(--bg)"/></svg>'
        : '<svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="1.3"/><path d="M9.5 2.5v11"/></svg>';
    };
    syncDockBtn(false);
    // Only the native window needs the 14px gutter for its drop shadow; outer dock draws perimeter ripples.
    Object.assign(app.style, { inset: "0", boxShadow: "none", border: "none", borderRadius: "0", clipPath: "none" });
    app.inert = false;
    S.visible = viewer.visible();
    viewer.mount(window.__ocfbPanel, { toast, cancelVoice, syncMic, closeModelPicker, closeCx, closeCtxm, autosize, syncDockBtn, titleEl: $("title") });
  }
  (function installFbTooltips() {
    let tipEl = null, curTarget = null, pendingTarget = null, showTimer = 0, watchTimer = 0, lastMoveAt = 0, lx = 0, ly = 0, lastAnchorLeft = 0, lastAnchorTop = 0;
    const observedRoots = new WeakSet();
    const hideTip = () => {
      clearTimeout(showTimer);
      showTimer = 0;
      if (watchTimer) { clearInterval(watchTimer); watchTimer = 0; }
      curTarget = null;
      pendingTarget = null;
      if (tipEl) {
        tipEl.classList.remove("is-open");
        try { if (typeof tipEl.hidePopover === "function" && tipEl.matches(":popover-open")) tipEl.hidePopover(); } catch {}
      }
    };
    const isFbOccluded = (node) => {
      try { if (document.querySelector("select:open")) return true; } catch {}
      try {
        for (const pop of document.querySelectorAll(".ctxm, .oc-mp, .oc-themed-select-menu, .cx, :popover-open:not(.fb-tip)")) {
          if (pop.offsetWidth > 2 && pop.offsetHeight > 2) {
            const cs = getComputedStyle(pop);
            if (cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.05) {
              if (!node || !pop.contains(node)) return true;
            }
          }
        }
      } catch {}
      return false;
    };
    const dismissTip = () => {
      lastMoveAt = 0;
      hideTip();
    };
    const isSvgTitle = (n) => !!n && n.nodeType === 1 && String(n.tagName || "").toLowerCase() === "title" && (n.namespaceURI === "http://www.w3.org/2000/svg" || (typeof n.closest === "function" && !!n.closest("svg")));
    const stripSvgTitle = (tNode) => {
      if (!isSvgTitle(tNode)) return "";
      const txt = String(tNode.textContent || "").trim();
      const parent = tNode.parentElement;
      try { tNode.remove(); } catch {}
      if (parent && txt) {
        parent.setAttribute("data-fb-tip", txt);
        if (!parent.getAttribute("aria-label")) parent.setAttribute("aria-label", txt);
      }
      return txt;
    };
    const stripTitle = (t) => {
      if (!t || typeof t.getAttribute !== "function") return "";
      const tg = String(t.tagName || "").toLowerCase();
      if (tg === "title") return isSvgTitle(t) ? stripSvgTitle(t) : "";
      const raw = t.getAttribute("title");
      if (raw !== null) {
        const trimmed = raw.trim();
        t.removeAttribute("title");
        if (trimmed) {
          t.setAttribute("data-fb-tip", trimmed);
          if (!t.getAttribute("aria-label")) t.setAttribute("aria-label", trimmed);
        } else {
          t.removeAttribute("data-fb-tip");
        }
      }
      return (t.getAttribute("data-fb-tip") || t.getAttribute("data-ad-tip") || "").trim();
    };
    const pendingFbNodes = new Set();
    let fbSanitizeRaf = 0;
    const flushPendingFbSanitize = () => {
      fbSanitizeRaf = 0;
      if (!pendingFbNodes.size) return;
      const batch = [];
      for (const node of pendingFbNodes) {
        if (!node || !node.isConnected) continue;
        let covered = false;
        for (let p = node.parentElement; p; p = p.parentElement) {
          if (pendingFbNodes.has(p)) { covered = true; break; }
        }
        if (!covered) batch.push(node);
      }
      pendingFbNodes.clear();
      for (const node of batch) sanitizeFbSubtree(node);
    };
    const queueFbSanitize = (node) => {
      if (!node || node.nodeType !== 1) return;
      pendingFbNodes.add(node);
      if (!fbSanitizeRaf) {
        fbSanitizeRaf = typeof requestAnimationFrame === "function"
          ? requestAnimationFrame(flushPendingFbSanitize)
          : setTimeout(flushPendingFbSanitize, 16);
      }
    };
    const observeFbRoot = (root) => {
      if (!root || observedRoots.has(root)) return;
      observedRoots.add(root);
      sanitizeFbSubtree(root);
      if (typeof MutationObserver === "function") {
        const fbMut = new MutationObserver((records) => {
          for (const m of records) {
            if (m.type === "attributes" && m.target && m.target.nodeType === 1 && m.target.hasAttribute("title")) {
              const nx = stripTitle(m.target);
              if (m.target === curTarget && tipEl && tipEl.classList.contains("is-open")) {
                if (nx) showFor(m.target);
                else hideTip();
              }
            }
          }
        });
        try { fbMut.observe(root, { subtree: true, attributes: true, attributeFilter: ["title"] }); } catch {}
      }
    };
    const sanitizeFbSubtree = (root) => {
      if (!root || (root.nodeType !== 1 && root.nodeType !== 11)) return;
      try {
        if (root.nodeType === 1) {
          if (isSvgTitle(root)) { stripSvgTitle(root); return; }
          if (root.hasAttribute("title")) stripTitle(root);
          if (root.shadowRoot) observeFbRoot(root.shadowRoot);
          if (!root.firstElementChild) return;
        }
        if (root.querySelectorAll) {
          for (const n of root.querySelectorAll("[title], title")) {
            if (isSvgTitle(n)) stripSvgTitle(n);
            else if (n.hasAttribute?.("title")) stripTitle(n);
          }
        }
      } catch {}
    };
    observeFbRoot(document.documentElement);
    const showFor = (node) => {
      const txt = (node.getAttribute("data-fb-tip") || node.getAttribute("data-ad-tip") || "").trim();
      if (!txt || document.visibilityState === "hidden" || isFbOccluded(node)) { hideTip(); return; }
      const r = node.getBoundingClientRect();
      if (r.width <= 0 && r.height <= 0) { hideTip(); return; }
      lastAnchorLeft = r.left;
      lastAnchorTop = r.top;
      if (!tipEl) {
        tipEl = el("div", "fb-tip");
        tipEl.setAttribute("role", "tooltip");
        try { tipEl.setAttribute("popover", "manual"); } catch {}
        document.body.appendChild(tipEl);
      }
      try {
        if (typeof tipEl.hidePopover === "function" && tipEl.matches(":popover-open")) tipEl.hidePopover();
        if (typeof tipEl.showPopover === "function") tipEl.showPopover();
      } catch {}
      tipEl.textContent = txt;
      tipEl.style.left = "0px";
      tipEl.style.top = "0px";
      tipEl.classList.add("is-open");
      const tw = tipEl.offsetWidth || 120;
      const th = tipEl.offsetHeight || 26;
      const cw = document.documentElement.clientWidth || 0;
      const ch = document.documentElement.clientHeight || 0;
      const vw = cw > 0 ? Math.min(window.innerWidth || cw, cw) : (window.innerWidth || 400);
      const vh = ch > 0 ? Math.min(window.innerHeight || ch, ch) : (window.innerHeight || 600);
      const ax = r.width > 240 && lx >= r.left && lx <= r.right ? lx : r.left + r.width / 2;
      let left = Math.round(ax - tw / 2);
      left = Math.max(8, Math.min(vw - tw - 8, left));
      const tall = r.height > 120 && ly >= r.top && ly <= r.bottom;
      let top = tall ? Math.round(ly + 14) : Math.round(r.bottom + 6);
      if (top + th + 8 > vh) {
        const alt = tall ? Math.round(ly - th - 10) : Math.round(r.top - th - 6);
        top = alt >= 6 ? alt : Math.max(8, Math.min(top, vh - th - 8));
      } else {
        top = Math.max(8, Math.min(top, vh - th - 8));
      }
      tipEl.style.left = left + "px";
      tipEl.style.top = top + "px";
      if (!watchTimer) {
        watchTimer = setInterval(() => {
          if (!curTarget || !curTarget.isConnected || document.visibilityState === "hidden" || isFbOccluded(curTarget)) { hideTip(); return; }
          const cr = curTarget.getBoundingClientRect();
          if (cr.width <= 0 && cr.height <= 0) { hideTip(); return; }
          if (Math.abs(cr.left - lastAnchorLeft) > 4 || Math.abs(cr.top - lastAnchorTop) > 4) showFor(curTarget);
        }, 220);
      }
    };
    const armFor = (t) => {
      curTarget = t;
      showTimer = setTimeout(() => { if (curTarget === t && t.isConnected) showFor(t); }, 280);
    };
    document.addEventListener("pointermove", (ev) => {
      lx = ev.clientX;
      ly = ev.clientY;
      lastMoveAt = Date.now();
      if (pendingTarget && ev.buttons === 0) {
        const t = pendingTarget;
        pendingTarget = null;
        if (t.isConnected && !curTarget) armFor(t);
      }
    }, true);
    document.addEventListener("pointerover", (ev) => {
      if (ev.buttons !== 0) { hideTip(); return; }
      let t = null;
      const path = typeof ev.composedPath === "function" ? ev.composedPath() : null;
      if (path) {
        for (const n of path) {
          if (!n || n === document || n === window || n === document.documentElement || n === document.body) break;
          if (n.nodeType === 11 && n.host) { observeFbRoot(n); continue; }
          if (n.nodeType === 1) {
            if (n.namespaceURI === "http://www.w3.org/2000/svg") {
              for (let ch = n.firstElementChild; ch;) { const nx = ch.nextElementSibling; if (isSvgTitle(ch)) stripSvgTitle(ch); ch = nx; }
            }
            if (typeof n.hasAttribute === "function" && (n.hasAttribute("title") || n.hasAttribute("data-fb-tip") || n.hasAttribute("data-ad-tip"))) {
              t = n;
              break;
            }
          }
        }
      } else {
        t = ev.target && ev.target.closest ? ev.target.closest("[title],[data-fb-tip],[data-ad-tip]") : null;
      }
      if (!t) { if (curTarget || pendingTarget) hideTip(); return; }
      const txt = stripTitle(t);
      if (!txt) { if (curTarget) hideTip(); return; }
      if (t === curTarget) return;
      hideTip();
      lx = ev.clientX;
      ly = ev.clientY;
      if (!lastMoveAt || Date.now() - lastMoveAt > 800) { pendingTarget = t; return; }
      armFor(t);
    }, true);
    document.addEventListener("pointerout", (ev) => {
      const rel = ev.relatedTarget;
      if (pendingTarget && (!rel || !pendingTarget.contains || !pendingTarget.contains(rel))) pendingTarget = null;
      if (!curTarget) return;
      if (rel && curTarget.contains && curTarget.contains(rel)) return;
      hideTip();
    }, true);
    for (const evt of ["pointerdown", "pointerup", "click", "keydown", "contextmenu"]) {
      document.addEventListener(evt, dismissTip, true);
    }
    document.addEventListener("wheel", hideTip, true);
    document.addEventListener("scroll", hideTip, true);
    document.addEventListener("visibilitychange", dismissTip);
    window.addEventListener("blur", dismissTip);
    window.addEventListener("resize", hideTip);
  })();
  openChat(S.key);
  autosize();
  if (fb) fb.panelReady();
})();
