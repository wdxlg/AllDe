// AllDe 悬浮对话面板（floatball-20261125，fb-redo-20261126 精简重做）。页面由扩展 floatball.mjs 提供，窗口由主进程 allde-floatball.mjs 管理。
// window.ocfb（预加载脚本）= 截图 / 剪贴板 / 隐藏面板 / 打开主窗口；/fb/api/* = 发消息、读回复、审批（复用电脑上的聊天）。
(() => {
  "use strict";
  const q = new URLSearchParams(location.search);
  const T = q.get("t") || sessionStorage.getItem("ocfbT") || "";
  if (q.get("t")) { sessionStorage.setItem("ocfbT", T); history.replaceState(null, "", location.pathname); }
  const fb = window.ocfb || null;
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
    key: localStorage.getItem("ocfb.key") || "",
    chat: null, running: false, sig: "", approvals: [], sessionResource: "",
    atts: [], st: null,
    sending: false, connFails: 0, timer: 0, visible: true, scrolledUp: false
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

  // ---------- 接口 ----------
  async function api(path, body) {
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
  function __ocArenaToast(el,msg,forceErr){if(!el)return;const s=String(msg??"").trim();if(!s){clearTimeout(el.__atT);el.classList.remove("show","is-wrap");el.replaceChildren();el.hidden=true;el.classList.add("hidden");return;}const neg=/(?:无|零|没有|未发现|0\s*个?)\s*(?:错误|异常|失败|告警|警告)|\b(?:no|zero|0|without)\s+(?:errors?|failures?|exceptions?|warnings?)\b/gi;const cl=s.replace(neg," ");let k="info";if(forceErr)k="error";else if(!/成功|失败|已完成|错误|超时|出错|无法|未能|已取消|已停止|已结束|已保存|已复制|已删除|已恢复/.test(cl)&&(/^(?:正在|等待|请稍候|稍候|准备)/.test(s)||/加载中|下载中|处理中|登录中|验证中|同步中|扫描中|测试中|重试中|限流中|请稍候/.test(s)||/(?:\.\.\.|…)$/.test(s)))k="spinner";else if(/失败|错误|无法|不能|异常|出错|超时|被拒|无效|损坏|\b(?:failed|failure|error|exception|invalid|denied|timeout)\b/i.test(cl))k="error";else if(/成功|已完成|完成|已保存|已复制|已更新|已应用|已连接|已创建|已删除|已导出|已导入|已同步|已添加|已移除|已启用|已禁用|已开启|已关闭|已恢复|已发送|已清理|\b(?:saved|copied|completed|succeeded|updated|created|deleted|done)\b/i.test(s))k="success";else if(/注意|警告|限流|受限|跳过|未找到|未配置|缺少|先填|\b(?:warning|warn|skipped|deprecated|missing)\b/i.test(cl))k="warning";const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 16 16");const mk=(t,a)=>{const n=document.createElementNS(ns,t);for(const[x,y]of Object.entries(a))n.setAttribute(x,String(y));svg.appendChild(n);};if(k==="spinner"){svg.classList.add("is-spin");mk("circle",{cx:8,cy:8,r:6.5,fill:"none",stroke:"#40424a","stroke-width":2});mk("circle",{cx:8,cy:8,r:6.5,fill:"none",stroke:"#60aaff","stroke-width":2,"stroke-linecap":"round","stroke-dasharray":"10.2 40.84"});}else{mk("circle",{cx:8,cy:8,r:8,fill:k==="success"?"#54d686":k==="error"?"#ff636e":k==="warning"?"#ffbe3c":"#60aaff"});if(k==="success")mk("path",{d:"M4.5 8.3L7 10.85L11.65 5.45",fill:"none",stroke:"#242529","stroke-width":1.85,"stroke-linecap":"round","stroke-linejoin":"round"});else if(k==="error")mk("path",{d:"M5.35 5.35L10.65 10.65M10.65 5.35L5.35 10.65",fill:"none",stroke:"#242529","stroke-width":1.85,"stroke-linecap":"round"});else if(k==="warning"){mk("path",{d:"M8 4.35L8 8.75",fill:"none",stroke:"#242529","stroke-width":1.9,"stroke-linecap":"round"});mk("circle",{cx:8,cy:11.55,r:1.08,fill:"#242529"});}else{mk("circle",{cx:8,cy:4.65,r:1.08,fill:"#242529"});mk("path",{d:"M8 7.45L8 11.65",fill:"none",stroke:"#242529","stroke-width":1.85,"stroke-linecap":"round"});}}const ic=document.createElement("span");ic.className="oc-at-ic";ic.setAttribute("aria-hidden","true");ic.appendChild(svg);const tx=document.createElement("span");tx.className="oc-at-tx";tx.textContent=s;el.replaceChildren(ic,tx);el.classList.add("oc-at-pill");el.classList.remove("hidden","error","err","tc-out","is-wrap");el.hidden=false;void el.offsetWidth;el.classList.add("show");requestAnimationFrame(()=>{const ov=tx.scrollWidth>tx.clientWidth+1;tx.classList.toggle("is-faded",ov);el.classList.toggle("is-wrap",tx.scrollWidth>Math.max(120,window.innerWidth-76));});const life=k==="error"?6500:k==="warning"?5500:k==="spinner"?8000:3800;const hide=()=>{clearTimeout(el.__atT);el.classList.remove("show");el.__atT=setTimeout(()=>{if(!el.classList.contains("show")){el.replaceChildren();el.hidden=true;el.classList.add("hidden");}},180);};const arm=(ms)=>{clearTimeout(el.__atT);el.__atRem=ms;el.__atAt=Date.now();el.__atT=setTimeout(()=>{if(!el.__atHov)hide();},ms);};if(!el.__atBound){el.__atBound=true;el.addEventListener("mouseenter",()=>{el.__atHov=true;if(el.__atT){el.__atRem=Math.max(1200,(el.__atRem||1200)-(Date.now()-(el.__atAt||Date.now())));clearTimeout(el.__atT);}});el.addEventListener("mouseleave",()=>{el.__atHov=false;if(el.classList.contains("show"))arm(1200);});el.addEventListener("click",hide);}if(!el.__atHov)arm(life);}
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
  function partHtml(p) {
    if (p.type === "md") return md(p.text);
    if (p.type === "thinking") return `<details class="think"><summary>${VI.chevR}${VI.think}<span>思考过程</span></summary><div class="tx">${esc(p.text)}</div></details>`;
    if (p.type === "tool") return `<div class="tool" title="${esc(p.tool)}">${p.failed ? VI.error : p.done ? VI.check : VI.spin}<span class="tt">${esc(p.title)}</span></div>`;
    if (p.type === "edit") return `<div class="tool">${VI.edit}<span class="tt">已修改 ${esc(p.text)}</span></div>`;
    if (p.type === "warning") return `<div class="note warn">${VI.warn}<div>${esc(p.text)}</div></div>`;
    if (p.type === "progress" || p.type === "confirm") return `<div class="prog">${esc(p.text)}</div>`;
    return "";
  }
  // fix37：节点签名（FNV-1a + 长度），用来判断一轮 / 一块内容有没有变
  function ocHash(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + "." + str.length.toString(36); }
  function renderTurn(t, last) {
    const d = el("div", "turn");
    d.dataset.k = ocHash(JSON.stringify([t, modelName(t.model)]));
    d.dataset.id = String(t.id || "");
    const user = String(t.user || "");
    const req = el("div", "req");
    req.dataset.k = ocHash(JSON.stringify([user, t.attachments || null]));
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
    let stepsBox = null;
    const target = (p, i) => {
      if (!isStep(p)) { stepsBox = null; return body; }
      if (!stepsBox) {
        const done = t.state !== "pending" || i < lastMd;
        const det = el("details", "steps");
        if (!done) det.open = true;
        det.appendChild(el("summary", "", `${VI.chevR}<span class="st"></span>`));
        stepsBox = el("div", "in"); det.appendChild(stepsBox); body.appendChild(det);
        stepsBox._sum = det.querySelector(".st"); stepsBox._n = 0; stepsBox._done = done;
      }
      stepsBox._n++;
      stepsBox._sum.textContent = (stepsBox._done ? "已完成 " : "进行中 · ") + stepsBox._n + " 个步骤";
      return stepsBox;
    };
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const box = target(p, i);
      box.insertAdjacentHTML("beforeend", partHtml(p));
    }
    if (t.state === "pending") body.insertAdjacentHTML("beforeend", `<div class="gen">${VI.spin}<span>正在生成…</span></div>`);
    if (t.state === "failed") body.insertAdjacentHTML("beforeend", `<div class="note err">${VI.error}<div>${esc(t.error || "这一轮回复失败了。")}</div></div>`);
    if (t.state === "cancelled") body.insertAdjacentHTML("beforeend", `<div class="muted">已停止</div>`);
    if (t.state === "input") body.insertAdjacentHTML("beforeend", `<div class="muted">等待你的回答 / 确认…</div>`);
    res.appendChild(body);
    d.appendChild(res);
    return d;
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
  function renderChat(force) {
    const list = $("list"), turnsEl = $("turns");
    const turns = S.chat ? S.chat.turns || [] : [];
    $("empty").classList.toggle("hidden", turns.length > 0);
    $("ttl").textContent = S.chat ? (S.chat.title || "新对话") : "新对话";
    $("ttl").title = $("ttl").textContent;
    const sig = JSON.stringify([turns, S.approvals.map((a) => a.id), S.st && S.st.models && S.st.models.length]);
    if (!force && sig === S.sig) return;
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
    const sm = e.target.closest("summary");
    if (sm && sm.parentElement && sm.parentElement.nodeName === "DETAILS") sm.parentElement.dataset.u = "1";
    const b = e.target.closest("button[data-copy]");
    if (!b) return;
    const code = b.closest(".code")?.querySelector("code")?.textContent || "";
    navigator.clipboard.writeText(code).then(() => {
      b.classList.add("copied");
      b.innerHTML = VI.copied;
      setTimeout(() => { b.classList.remove("copied"); b.innerHTML = VI.copy; }, 1200);
    }, () => toast("复制失败", true));
  });

  // ---------- 轮询 ----------
  function setRunning(v) {
    S.running = !!v;
    const dot = $("runDot");
    if (dot) dot.classList.toggle("on", S.running);
    if (fb) fb.setBusy(S.running);
    updateSend();
  }
  let panelEpoch = 0, pollSeq = 0, stateSeq = 0;
  const panelDrafts = new Map(), flights = new Set();
  const panelOwner = () => ({ key: S.key || "", epoch: panelEpoch });
  const onPanel = (owner) => owner.epoch === panelEpoch && owner.key === (S.key || "");
  const panelFlight = () => S.key || "draft:" + panelEpoch;
  let draftOptions = new Map();
  async function poll(now) {
    const owner = panelOwner(), seq = ++pollSeq;
    clearTimeout(S.timer);
    if (S.key) {
      try {
        const j = await api("/fb/api/chat?key=" + S.key);
        if (seq !== pollSeq || !onPanel(owner)) return;
        if (j.chat?.key !== owner.key) throw new Error("会话标识暂未同步");
        S.chat = j.chat; S.approvals = j.approvals || []; S.sessionResource = j.sessionResource || "";
        setRunning(j.chat.running);
        renderChat(false);
      } catch (e) {
        if (seq !== pollSeq || !onPanel(owner)) return;
        if (e.status === 404 || e.status === 400) { toast(e.message, true); newChat(); return; }
      }
    } else setRunning(false);
    const wait = S.running ? 700 : (S.visible ? 3000 : 15000);
    S.timer = setTimeout(() => poll(), now ? 300 : wait);
  }
  function openChat(key) {
    const old = S.key || "", input = $("input");
    if (old !== (key || "") || !key) {
      cancelVoice();
      if (old && (input.value || S.atts.length)) panelDrafts.set(old, { text: input.value, atts: S.atts.slice() }); else panelDrafts.delete(old);
      if (panelDrafts.size > 50) panelDrafts.delete(panelDrafts.keys().next().value);
      const draft = key && panelDrafts.get(key); input.value = draft?.text || ""; S.atts = draft?.atts || [];
      draftOptions = new Map(); renderAtts(); autosize();
    }
    panelEpoch++; ++cfgSeq; S.cfg = null; S.st = null; S.sessionResource = "";
    S.key = key || ""; S.chat = null; S.sig = ""; S.approvals = [];
    if (S.key) localStorage.setItem("ocfb.key", S.key); else localStorage.removeItem("ocfb.key");
    S.sending = flights.has(panelFlight()); setRunning(false); renderCfg(); renderChat(true);
    loadState(); poll(true);
  }
  function newChat() { openChat(""); $("input").focus(); }

  // ---------- 主题（跟随 AllDe） ----------
  async function loadState() {
    const owner = panelOwner(), seq = ++stateSeq;
    try {
      const st = await api("/fb/api/state" + (owner.key ? "?key=" + owner.key : ""));
      if (!onPanel(owner) || seq !== stateSeq) return;
      S.st = st;
      renderModel();
      document.body.className = st.themeKind === 1 || st.themeKind === 4 ? "light" : "dark";
      const tc = st.themeColors;
      const s = document.body.style;
      const map = [["--bg", tc?.page], ["--surface", tc?.menu], ["--fg", tc?.fg], ["--muted", tc?.mu], ["--border", tc?.bd], ["--hover", tc?.hv], ["--input", tc?.inp], ["--input-bg", tc?.inp], ["--input-border", tc?.inpBd], ["--btn", tc?.ac], ["--btn-fg", tc?.acFg], ["--focus", tc?.ac], ["--link", tc?.link], ["--menu", tc?.menu], ["--code-bg", tc?.code], ["--req-bg", tc?.req]];
      for (const [k, v] of map) { if (typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v.trim())) s.setProperty(k, v.trim()); else s.removeProperty(k); }
    } catch (e) { if (!e.conn) banner("err", esc(e.message)); }
  }

  // ---------- 附件 ----------
  function renderAtts() {
    const box = $("atts"); box.innerHTML = "";
    S.atts.forEach((a, i) => {
      const c = el("span", "att");
      c.title = a.tip || a.title || a.path || a.name;
      if (a.kind === "image" && a.thumb) { const im = el("img"); im.src = a.thumb; im.alt = ""; c.appendChild(im); }
      else c.appendChild(el("span", "ci k" + (a.cls ? " " + a.cls : ""), a.icon || (a.kind === "image" ? IC.media : a.kind === "text" ? IC.text : IC.file)));
      c.appendChild(el("span", "n", esc(a.name)));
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
    const b = $("aShot"); b.disabled = true;
    try { const r = await fb.capture("region"); if (r && !r.cancelled) addImage(r); } catch (e) { toast("截图失败：" + (e.message || e), true); }
    finally { b.disabled = false; }
    $("input").focus();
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
    closeHist(); closeCtxm(); closeModelPicker();
    const appRect = $("app").getBoundingClientRect(), r = $("aAdd").getBoundingClientRect();
    box.style.left = Math.max(8, Math.min(r.left - appRect.left, appRect.width - Math.min(340, appRect.width - 20) - 8)) + "px";
    box.style.bottom = (appRect.bottom - r.top + 5) + "px";
    box.style.maxHeight = Math.max(160, Math.min(340, r.top - appRect.top - 48)) + "px";
    showPopEl(box);
    CX.data = CX.data || {};
    cxRender(); $("cxQ").focus();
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
    for (const f of files) { const p = fb ? fb.pathForFile(f) : ""; if (p) await addPath(p, f.name); else toast("拿不到文件路径：" + f.name, true); }
  });
  $("input").addEventListener("paste", async (e) => {
    const dt=e.clipboardData;if(!dt||!fb)return;
    const files=[...dt.files]; if(!files.length)for(const it of dt.items){const f=it.kind==="file"&&it.getAsFile();if(f)files.push(f);}
    if(!files.length)return;e.preventDefault();const text=dt.getData("text/plain"),input=$("input");
    if(text){input.setRangeText(text,input.selectionStart,input.selectionEnd,"end");input.dispatchEvent(new Event("input",{bubbles:true}));}
    if(files.length>8){toast("一次最多粘贴 8 个文件",true);return;}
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
    if (s.rec) { s.rec.onstop = s.rec.ondataavailable = s.rec.onerror = null; try { if (s.rec.state !== "inactive") s.rec.stop(); } catch {} }
    stopTracks(s.stream); s.stream = null; s.chunks.length = 0;
    s.stopped?.(); s.stopped = null; discardLoop(s); micUi();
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
      await Promise.all([flushed, s.loop ? loopAction(s.loop, "stop") : Promise.resolve()]);
      clearTimeout(s.stopTimer);
      if (s !== V.active) return;
      const type = s.rec?.mimeType || "audio/webm", blob = new Blob(s.chunks, {type}); s.chunks.length = 0;
      if (s.src !== "system" && blob.size < 1200) return;
      s.phase = "recognizing"; micUi();
      const qs = new URLSearchParams({lang:s.lang}); if (s.loop) { qs.set("source", s.src); qs.set("loop", s.loop); }
      const r = await fetch("/fb/api/asr?" + qs, {method:"POST", headers:{"x-ocfb-token":T,"content-type":type.split(";")[0]}, body:s.src === "system" ? null : blob, signal:s.ctrl.signal, cache:"no-store"});
      const j = await r.json().catch(() => ({})); if (s !== V.active) return;
      if (!r.ok) throw Error(j.error || ("识别失败（" + r.status + "）"));
      const text = String(j.text || "").trim();
      if (text) { const input = $("input"); input.setRangeText(text,input.selectionStart,input.selectionEnd,"end"); autosize(); input.focus(); }
      else toast("没有听清，再说一次。");
    } catch (e) { if (s === V.active) toast("语音输入：" + (e.message || e), true); }
    finally { if (s === V.active) cancelVoice(s); }
  }
  async function micToggle() {
    const old = V.active;
    if (old) { if (old.phase === "recording") void finishVoice(old); else cancelVoice(old); return; }
    const s = {phase:"starting", ctrl:new AbortController(), chunks:[], loop:"", rec:null, stream:null};
    V.active = s; micUi(); // claim button ownership before the first await
    try {
      const d = await loadDict(); if (s !== V.active) return;
      s.src = ["mix","system"].includes(d.source) ? d.source : "mic"; s.lang = d.language || "zh";
      if (s.src !== "system") {
        const md = navigator.mediaDevices; if (!md?.getUserMedia || !window.MediaRecorder) throw Error("用不了麦克风。");
        const audio = {echoCancellation:true,noiseSuppression:true};
        if (d.micLabel) { const m = (await listMics(false)).find(x => x.label === d.micLabel); if (m) audio.deviceId = {exact:m.deviceId}; }
        if (s !== V.active) return;
        const stream = await md.getUserMedia({audio}); if (s !== V.active) { stopTracks(stream); return; }
        s.stream = stream;
        for (const t of stream.getAudioTracks()) t.addEventListener("ended", () => { if (s === V.active && (s.phase === "starting" || s.phase === "recording")) cancelVoice(s); }, {once:true});
      }
      if (s.src !== "mic") {
        const result = await api("/fb/api/asr-loop", {}); s.loop = result.id || "";
        if (s !== V.active) { discardLoop(s); return; }
        if (!s.loop || result.error) throw Error(result.error || "无法打开系统声音。");
      }
      if (s.stream) {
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
  // ---------- 模型选择（与聊天一样：输入框底部按钮 + 按提供方分组的列表，当前模型打勾） ----------
  function curModel() {
    const ms = (S.st && S.st.models) || [];
    const want = localStorage.getItem("ocfb.model:" + (S.key || "draft")) || "";
    return ms.find((m) => m.identifier === want) || ms.find((m) => m.identifier === (S.st && S.st.model)) || ms[0] || null;
  }
  function renderModel() {
    const b = $("bModel"); if (!b) return;
    const m = curModel();
    b.querySelector(".nm").textContent = m ? m.name : "模型";
    b.title = m ? m.name + (m.detail ? " · " + m.detail : "") : "选择模型";
    b.style.display = (S.st && S.st.models && S.st.models.length) ? "" : "none";
    loadCfg();
  }
  // ---------- 思考强度 / 额外配置（fix37：与聊天输入栏模型旁的配置按钮相同：档位来自模型自己声明的配置，改的是同一份设置，发送时随请求带上） ----------
  let cfgSeq = 0;
  async function loadCfg() {
    const m = curModel(), seq = ++cfgSeq, owner = panelOwner();
    if (!m) { S.cfg = null; renderCfg(); return; }
    try {
      const r = await api("/fb/api/model-config?model=" + encodeURIComponent(m.identifier) + (owner.key ? "&key=" + owner.key : ""));
      if (!onPanel(owner) || seq !== cfgSeq) return;
      S.cfg = r && r.model === m.identifier ? r : null;
      if (!owner.key && S.cfg) applyDraftOptions(S.cfg);
    } catch { if (seq === cfgSeq) S.cfg = null; }
    renderCfg();
  }
  function cfgLabel(sec) { const o = (sec.options || []).find((x) => String(x.value) === String(sec.value)); return o ? o.label : (sec.value == null ? "" : String(sec.value)); }
  function renderCfg() {
    const b = $("bCfg"); if (!b) return;
    const secs = (S.cfg && S.cfg.sections) || [];
    if (!secs.length) { b.style.display = "none"; return; }
    // 与聊天相同：有思考强度就只显示思考强度的当前档；否则把速度、已开的额外配置、上下文长度拼起来；都没有就显示标题
    const eff = secs.find((s) => s.group === "navigation" && s.value != null);
    let text = eff ? cfgLabel(eff) : "";
    if (!text) {
      const parts = [];
      for (const s of secs) {
        if (s.group === "speed" && s.value != null) parts.push(cfgLabel(s));
        if (s.group === "ocToggle") for (const t of s.toggles || []) if (t.value === "on") parts.push(t.title);
        if (s.group === "tokens" && s.value != null) parts.push(cfgLabel(s));
      }
      text = parts.join(" ") || (secs.find((s) => s.title) || {}).title || "额外配置";
    }
    b.querySelector(".nm").textContent = text;
    b.title = secs.map((s) => s.group === "ocToggle" ? s.title + "：" + ((s.toggles || []).filter((t) => t.value === "on").map((t) => t.title).join("、") || "无") : s.title + "：" + cfgLabel(s)).join("\n");
    b.style.display = "";
  }
  function applyDraftOptions(cfg) {
    const values = draftOptions.get(cfg.model) || {};
    for (const s of cfg.sections || []) for (const row of s.group === "ocToggle" ? s.toggles || [] : [s]) {
      if (Object.hasOwn(values, row.key)) row.value = values[row.key];
    }
  }
  async function setCfg(owner, model, key, value) {
    const m = curModel(); if (!onPanel(owner) || !m || m.identifier !== model || S.cfg?.model !== model) return false;
    if (!owner.key) {
      const v = typeof value === "boolean" ? (value ? "on" : "off") : value;
      draftOptions.set(model, { ...draftOptions.get(model), [key]: v }); applyDraftOptions(S.cfg); renderCfg(); return true;
    }
    try {
      const r = await api("/fb/api/setting", { what: "modelConfig", chatKey: owner.key, model, key, value });
      if (!onPanel(owner)) return false;
      if (r.config && r.config.model === curModel()?.identifier) { S.cfg = r.config; renderCfg(); }
      return true;
    } catch (e) { toast(e.message, true); loadCfg(); return false; }
  }
  function cfgMenu() {
    if (document.querySelector(".ctxm.cfgm:not(.pop-leave)")) { closeCtxm(); return; }
    closeCtxm(); closeCx(); closeModelPicker(); closeHist();
    const secs = (S.cfg && S.cfg.sections) || [];
    if (!secs.length) return;
    const owner = panelOwner(), model = S.cfg.model;
    const items = [];
    for (const s of secs) {
      if (items.length) items.push("-");
      items.push({ header: s.title });
      if (s.group === "ocToggle") {
        // fix37b：与聊天的模型下拉「额外配置」相同：每项一行，左边名称、右边滑动开关；点行或开关都切换，菜单不关
        for (const t of s.toggles || []) items.push({ label: t.title, desc: t.description || "", checked: t.value === "on", toggle: async (next) => {
          if (!(await setCfg(owner, model, t.key, next))) return !next;
          const cur = (((S.cfg && S.cfg.sections) || []).find((x) => x.group === "ocToggle") || {}).toggles || [];
          const now = cur.find((x) => x.key === t.key);
          return now ? now.value === "on" : next;
        } });
      } else {
        for (const o of s.options || []) items.push({ label: o.label + (String(o.value) === String(s.defaultValue) ? "（默认）" : ""), checked: String(o.value) === String(s.value), run: () => setCfg(owner, model, s.key, o.value) });
      }
    }
    const a = $("bCfg"), rect = a.getBoundingClientRect(), ab = $("app").getBoundingClientRect();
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
  // 与聊天的模型下拉（modelPickerWidget._showAllDePicker）同样：顶部搜索框、吸顶分组标题、按供应商分组（带数量）、当前模型打勾、底部「配置供应商」
  let MP = null;
  function closeModelPicker() { if (MP) { const h = MP; MP = null; h.close(); } }
  async function modelMenu(initialQuery) {
    const owner = panelOwner();
    const anchor = $("bModel");
    if (MP) { closeModelPicker(); return; }
    closeCtxm(); closeCx(); closeHist();
    const models = (S.st && S.st.models) || [];
    const cur = curModel();
    const groups = new Map();
    for (const m of models) { const g = m.group || m.vendor || "其他"; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(m); }
    const root = el("div", "oc-mp"); root.tabIndex = -1; root.setAttribute("role", "listbox");
    const searchBox = el("div", "oc-mp-search", VI.search);
    const search = el("input"); search.type = "text"; search.placeholder = "搜索模型…"; search.spellcheck = false; search.setAttribute("autocomplete", "off"); search.setAttribute("aria-label", "搜索模型"); search.value = initialQuery || "";
    searchBox.appendChild(search);
    const top = el("div", "oc-mp-top"), list = el("div", "oc-mp-list"), foot = el("div", "oc-mp-foot", `${VI.sliders}<span>配置供应商</span>`);
    root.append(searchBox, top, list, foot);
    const headers = [], rows = []; let visibleRows = rows, selectedRow;
    let focusIndex = -1;
    const focusRow = (index, reveal) => {
      if (!visibleRows.length) { focusIndex = -1; rows.forEach((r) => r.classList.remove("focused")); return; }
      focusIndex = Math.max(0, Math.min(visibleRows.length - 1, index));
      rows.forEach((r) => r.classList.toggle("focused", r === visibleRows[focusIndex]));
      if (reveal) visibleRows[focusIndex].scrollIntoView({ block: "nearest" });
    };
    const close = () => {
      removePopEl(root);
      anchor.setAttribute("aria-expanded", "false"); anchor.classList.remove("open");
      document.removeEventListener("mousedown", onDocDown, true);
      document.removeEventListener("keydown", onDocKey, true);
      removeEventListener("blur", onBlur);
      removeEventListener("resize", onBlur);
    };
    const handle = { close };
    MP = handle;
    for (const [label, gm] of groups) {
      const h = el("div", "oc-mp-h"); const t = el("span"); t.textContent = label; const c = el("span", "oc-mp-count"); c.textContent = String(gm.length); h.append(t, c); list.appendChild(h);
      const header = { el: h, label, count: gm.length, countEl: c, rows: [], hidden: false }; headers.push(header);
      for (const m of gm) {
        const selected = !!cur && m.identifier === cur.identifier;
        const isDuty = !!(m.duty || String(m.id || "").startsWith("oc-duty:"));
        const dutyStatus = isDuty ? String(m.dutyStatus || (String(m.detail || "").includes("断线") ? "断线等待中" : "值守中")).trim() : "";
        const dutyInUse = isDuty && (m.dutyInUse === true || dutyStatus.startsWith("使用中") || dutyStatus.startsWith("断线 · 使用中"));
        const row = el("div", "oc-mp-row" + (selected ? " selected" : "") + (dutyInUse ? " oc-mp-in-use" : ""), `<span class="ck-ic">${selected ? VI.checkRaw : ""}</span><span class="oc-mp-name"></span>`);
        row.querySelector(".oc-mp-name").textContent = m.name;
        if (isDuty && dutyStatus) {
          const cps = Array.from(dutyStatus);
          const dutyEl = el("span", "oc-mp-duty");
          dutyEl.textContent = cps.length > 26 ? cps.slice(0, 26).join("") + "..." : dutyStatus;
          row.appendChild(dutyEl);
        }
        row.setAttribute("role", "option"); row.setAttribute("aria-selected", String(selected)); row.title = m.tooltip || (dutyStatus ? `${m.name} · ${dutyStatus}` : m.name);
        row.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
        // dropdown-unify-20261210：与「思考强度」一致，选完不关（原位改勾选），点外部或 Esc 关闭
        row.addEventListener("click", () => { if (!onPanel(owner)) { closeModelPicker(); return; } markSelected(row); localStorage.setItem("ocfb.model:" + (owner.key || "draft"), m.identifier); renderModel(); });
        row.addEventListener("mousemove", () => focusRow(visibleRows.indexOf(row), false));
        row._ocSearch = [m.name, m.id, m.identifier, dutyStatus].filter(Boolean).join("\n").toLowerCase();
        list.appendChild(row); rows.push(row); header.rows.push(row);
        if (selected) selectedRow = row;
      }
    }
    if (!rows.length) list.appendChild(el("div", "oc-mp-empty", "还没有可用模型，请先在「配置供应商」中添加或导入"));
    const markSelected = (row) => {
      if (selectedRow && selectedRow !== row) { selectedRow.classList.remove("selected"); selectedRow.setAttribute("aria-selected", "false"); const ic = selectedRow.querySelector(".ck-ic"); if (ic) ic.innerHTML = ""; }
      row.classList.add("selected"); row.setAttribute("aria-selected", "true"); const ic = row.querySelector(".ck-ic"); if (ic) ic.innerHTML = VI.checkRaw;
      selectedRow = row;
    };
    let topTarget;
    const updateTop = () => {
      const st = list.scrollTop; let current;
      for (const h of headers) { if (h.hidden) continue; if (h.el.offsetTop < st) current = h; else break; }
      topTarget = current; top.textContent = "";
      const t = el("span"), c = el("span", "oc-mp-count");
      if (current) { t.textContent = current.label; c.textContent = String(current.count); } else { t.textContent = "模型"; c.textContent = String(visibleRows.length); }
      top.classList.toggle("empty", !current); top.append(t, c);
    };
    let noMatch;
    const applyFilter = () => {
      const q = search.value.trim().toLowerCase(); visibleRows = [];
      for (const h of headers) {
        let n = 0;
        for (const r of h.rows) { const show = !q || r._ocSearch.includes(q); r.classList.toggle("oc-mp-hide", !show); if (show) { n++; visibleRows.push(r); } }
        h.hidden = n === 0; h.el.classList.toggle("oc-mp-hide", h.hidden); h.count = n; h.countEl.textContent = q ? n + " / " + h.rows.length : String(h.rows.length);
      }
      if (rows.length && !visibleRows.length) { if (!noMatch) { noMatch = el("div", "oc-mp-empty"); list.appendChild(noMatch); } noMatch.textContent = "没有匹配「" + search.value.trim() + "」的模型"; noMatch.classList.remove("oc-mp-hide"); }
      else noMatch?.classList.add("oc-mp-hide");
    };
    top.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
    top.addEventListener("click", () => { if (topTarget) list.scrollTop = topTarget.el.offsetTop; });
    foot.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
    foot.addEventListener("click", () => { closeModelPicker(); api("/fb/api/manage-providers", {}).catch((e) => toast(e.message, true)); });
    list.addEventListener("scroll", updateTop);
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeModelPicker(); anchor.focus(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); focusRow(focusIndex + 1, true); }
      else if (e.key === "ArrowUp") { e.preventDefault(); focusRow(focusIndex - 1, true); }
      else if (e.key === "Enter" && focusIndex >= 0 && visibleRows[focusIndex]) { e.preventDefault(); visibleRows[focusIndex].click(); }
    });
    search.addEventListener("input", () => {
      applyFilter();
      if (search.value.trim()) { list.scrollTop = 0; focusRow(0, false); }
      else { const sel = selectedRow ? visibleRows.indexOf(selectedRow) : -1; focusRow(sel >= 0 ? sel : 0, true); }
      updateTop();
    });
    const onDocDown = (e) => { if (!root.contains(e.target) && !anchor.contains(e.target)) closeModelPicker(); };
    const onDocKey = (e) => { if (e.key !== "Escape" || root.contains(document.activeElement)) return; e.preventDefault(); e.stopPropagation(); closeModelPicker(); };
    const onBlur = () => { if (MP === handle) closeModelPicker(); };
    document.addEventListener("mousedown", onDocDown, true);
    document.addEventListener("keydown", onDocKey, true);
    addEventListener("blur", onBlur); addEventListener("resize", onBlur);
    document.body.appendChild(root);
    const rect = anchor.getBoundingClientRect(), ab = $("app").getBoundingClientRect();
    const spaceAbove = rect.top - ab.top - 8, spaceBelow = ab.bottom - rect.bottom - 8;
    const above = spaceAbove >= 200 || spaceAbove >= spaceBelow;
    root.classList.toggle("below", !above);
    root.style.maxWidth = Math.max(220, ab.width - 16) + "px";
    root.style.maxHeight = Math.max(120, Math.min(420, above ? spaceAbove : spaceBelow)) + "px";
    const width = Math.min(ab.width - 16, Math.max(250, root.offsetWidth));
    root.style.left = Math.max(ab.left + 8, Math.min(rect.left, ab.right - width - 8)) + "px";
    if (above) root.style.bottom = (innerHeight - rect.top + 5) + "px"; else root.style.top = (rect.bottom + 5) + "px";
    applyFilter();
    if (search.value.trim()) { list.scrollTop = 0; focusRow(0, false); }
    else if (selectedRow) { list.scrollTop = Math.max(0, selectedRow.offsetTop - (list.clientHeight - selectedRow.offsetHeight) / 2); focusRow(visibleRows.indexOf(selectedRow), false); }
    updateTop();
    anchor.setAttribute("aria-expanded", "true"); anchor.classList.add("open");
    search.focus(); search.setSelectionRange(search.value.length, search.value.length);
  }
  $("bModel").addEventListener("mousedown", (e) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); void modelMenu(); });
  $("bModel").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void modelMenu(); } });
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
      // dropdown-unify-20261210：有勾选状态的项（单选）选完不关，与聊天输入栏「思考强度」一致；没有勾选状态的项是一次性操作，选完关闭
      const radio = typeof it.checked === "boolean" && !it.sub;
      r.setAttribute("role", radio ? "menuitemradio" : "menuitem");
      if (radio) { r.setAttribute("aria-checked", String(!!it.checked)); r._radio = true; }
      r.innerHTML = `<span class="ck">${it.checked ? VI.checkRaw : ""}</span><span class="lb">${esc(it.label)}</span>${it.sub ? `<span class="ar">${VI.chevSub}</span>` : ""}`;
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
          // 同一组（两条分隔线 / 标题之间）里只勾这一项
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
    closeCtxm(); closeCx(); closeModelPicker(); closeHist();
    const [d, mics] = await Promise.all([loadDict(), listMics(true)]);
    const curLabel = d.micLabel || "";
    const micItems = [{ label: "系统默认", parentLabel: "麦克风：系统默认", checked: !curLabel, run: () => setDict("mic", "") }].concat(mics.map((m, i) => ({ label: m.label || "麦克风 " + (i + 1), parentLabel: "麦克风：" + (m.label || "麦克风 " + (i + 1)), checked: !!curLabel && m.label === curLabel, run: () => setDict("mic", m.label || "") })));
    const srcItems = MIC_SRC.map(([v, l]) => ({ label: l, parentLabel: "识别声音：" + l, checked: d.source === v, run: () => setDict("source", v) }));
    const langItems = MIC_LANG.map(([v, l]) => ({ label: l, parentLabel: "识别语言：" + l, checked: d.language === v, run: () => setDict("language", v) }));
    const srcLabel = (MIC_SRC.find(([v]) => v === d.source) || MIC_SRC[0])[1];
    const langLabel = (MIC_LANG.find(([v]) => v === d.language) || MIC_LANG[0])[1];
    ctxmBuild([
      { label: "麦克风：" + (curLabel || "系统默认"), sub: micItems },
      { label: "识别声音：" + srcLabel, sub: srcItems },
      { label: "识别语言：" + langLabel, sub: langItems }
    ], x, y, null);
  }
  $("bMic").addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); void micMenu(e.clientX, e.clientY); });
  document.addEventListener("mousedown", (e) => { if (!e.target.closest(".ctxm, #bModel, #bCfg")) closeCtxm(); }, true);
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
    const want = S.running ? "stop" : (can && !S.sending ? "ready" : "") + (S.sending ? "sending" : "");
    if (b.dataset.st === want) return;
    b.dataset.st = want;
    if (S.running) { b.className = "send stop"; b.title = "停止生成"; b.innerHTML = VI.stop; }
    else { b.className = "send" + (can && !S.sending ? " ready" : ""); b.title = "发送（Enter）"; b.innerHTML = S.sending ? VI.sendSpin : VI.send; }
  }
  async function send() {
    if (S.running) return stop();
    const owner = panelOwner(), flight = panelFlight();
    if (flights.has(flight) || (owner.key && (S.chat?.key !== owner.key || !S.chat.own))) return;
    const text = composeText();
    if (!text.trim()) return;
    const mSel = curModel();
    const body = { key: owner.key, text, ...(!owner.key && mSel ? { draftConfig: draftOptions.get(mSel.identifier) } : {}), ...(mSel ? { model: { vendor: mSel.vendor, id: mSel.id } } : {}), attachments: S.atts.filter((a) => a.kind === "image" || a.kind === "file").map((a) => ({ path: a.path, name: a.name, kind: a.kind })), contexts: S.atts.filter((a) => a.kind === "ctx").map((a) => a.ctx) };
    flights.add(flight); S.sending = true; updateSend();
    const keepText = $("input").value, keepAtts = S.atts.slice();
    $("input").value = ""; S.atts = []; renderAtts(); autosize();
    try {
      const r = await api("/fb/api/send", body);
      if (!onPanel(owner)) return;
      if (r.key && r.key !== S.key) { openChat(r.key); return; }
      if (r.key) { setRunning(true); poll(true); }
      else toast("已发送；目标会话还未同步，请稍后从记录中选择。");
    } catch (e) {
      if (!onPanel(owner)) {
        if (owner.key && !panelDrafts.has(owner.key)) panelDrafts.set(owner.key, { text: keepText, atts: keepAtts });
        return;
      }
      if (!$("input").value) $("input").value = keepText;
      S.atts = [...keepAtts, ...S.atts]; renderAtts(); autosize(); toast("发送失败：" + e.message, true);
    } finally { flights.delete(flight); S.sending = flights.has(panelFlight()); updateSend(); }
  }
  async function stop() {
    if (!S.key || S.chat?.key !== S.key || !S.chat.own || !S.running) return;
    try { await api("/fb/api/stop", { key: S.key }); } catch (e) { toast(e.message, true); }
    poll(true);
  }
  function autosize() { const t = $("input"); t.style.height = "auto"; t.style.height = Math.min(180, t.scrollHeight) + "px"; updateSend(); }
  $("input").addEventListener("input", autosize);
  $("input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); }
  });
  $("bSend").onclick = () => send();

  // ---------- 标题栏拖动（光标显示为移动） ----------
  {
    const t = $("title");
    let dragging = false;
    t.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !fb || !fb.panelDown || e.target.closest("button")) return;
      e.preventDefault(); dragging = true; t.classList.add("dragging");
      try { t.setPointerCapture(e.pointerId); } catch {}
      fb.panelDown();
    });
    const end = () => { if (!dragging) return; dragging = false; t.classList.remove("dragging"); try { fb.panelUp(); } catch {} };
    t.addEventListener("pointerup", end);
    t.addEventListener("pointercancel", end);
    t.addEventListener("lostpointercapture", end);
    addEventListener("blur", end);
  }
  // ---------- 标题栏 / 历史 / 空状态快捷操作 ----------
  function closeHist() {
    hidePopEl($("hist"));
    $("bHist")?.classList.remove("on");
    $("bHist")?.setAttribute("aria-expanded", "false");
  }
  $("bNew").onclick = () => { closeHist(); closeCx(); closeCtxm(); closeModelPicker(); newChat(); };
  $("bHide").onclick = () => collapse();
  if ($("bMain")) {
    $("bMain").onclick = () => {
      if (S.key) api("/fb/api/open", { key: S.key }).catch(() => {});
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
      else if (act === "hist") $("bHist").click();
    });
  });
  const ago = (t) => { if (!t) return ""; const s = (Date.now() - t) / 1000; if (s < 60) return "刚刚"; if (s < 3600) return Math.floor(s / 60) + " 分钟前"; if (s < 86400) return Math.floor(s / 3600) + " 小时前"; return Math.floor(s / 86400) + " 天前"; };
  $("bHist").onclick = async (e) => {
    e.stopPropagation();
    const m = $("hist");
    if (isPopOpen(m)) { closeHist(); return; }
    closeCx(); closeCtxm(); closeModelPicker();
    $("bHist").classList.add("on");
    $("bHist").setAttribute("aria-expanded", "true");
    m.innerHTML = `<div class="none">正在读取…</div>`;
    showPopEl(m);
    try {
      const r = await api("/fb/api/sessions");
      m.innerHTML = "";
      if (!r.chats.length) m.innerHTML = `<div class="none">还没有对话。</div>`;
      for (const c of r.chats) {
        const it = el("button", "mi" + (c.key === S.key ? " on" : ""));
        it.type = "button"; it.setAttribute("role", "menuitem");
        it.innerHTML = `${VI.chat}<span class="t">${esc(c.title)}</span>${c.running ? VI.spin : ""}<span class="d">${esc(ago(c.lastMessageAt))}</span>`;
        it.onclick = () => { closeHist(); openChat(c.key); };
        m.appendChild(it);
      }
    } catch (er) { m.innerHTML = `<div class="none">${esc(er.message)}</div>`; }
  };
  document.addEventListener("click", (e) => { if (!e.target.closest("#hist") && !e.target.closest("#bHist")) closeHist(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (CX.open || isPopOpen($("cx"))) { closeCx(); return; }
    if (isPopOpen($("hist"))) { closeHist(); return; }
    collapse();
  });

  // ---------- 展开 / 收起动画（球 ⇄ 面板双向锚点形变，无闪烁预置帧） ----------
  const app = $("app");
  let phase = "closed", epoch = 0, closeFallback = 0;
  function resetClosed() {
    cancelVoice();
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
    if (phase === "closing" || phase === "closed") return;
    const ticket = ++epoch; phase = "closing";
    fb?.panelClosing?.(); closeHist(); closeCtxm(); closeCx(); closeModelPicker();
    cancelVoice();
    app.inert = true; app.classList.add("closed");
    closeFallback = setTimeout(() => endCollapse(ticket), reduceMotion() ? 0 : 210);
  }
  function expand(o, sendAck) {
    if (phase === "open" || phase === "opening") { if (sendAck) fb?.openStaged?.(); return; }
    const reverse = phase === "closing", ticket = ++epoch;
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
    if (reverse || reduceMotion()) { if (sendAck) fb?.openStaged?.(); app.style.transition = ""; reveal(); return; }
    app.style.transition = "none"; app.classList.add("closed"); void app.offsetWidth;
    requestAnimationFrame(() => {
      if (ticket !== epoch) return;
      app.style.transition = ""; if (sendAck) fb?.openStaged?.(); requestAnimationFrame(reveal);
    });
  }
  if (fb) {
    fb.on("ocfb:prepare-open", (o) => expand(o, true));
    fb.on("ocfb:shown", (o) => expand(o, false));
    fb.on("ocfb:reset-closed", () => resetClosed());
    fb.on("ocfb:collapse", () => collapse());
  } else { phase = "open"; app.classList.remove("closed"); }
  // 调整大小：拖面板展开方向那一角的小三角
  (() => {
    const g = $("grip"); let d = null;
    g.addEventListener("pointerdown", (e) => { if (e.button !== 0 || !fb) return; g.setPointerCapture(e.pointerId); d = { x: e.screenX, y: e.screenY }; fb.resizeStart(); e.preventDefault(); });
    g.addEventListener("pointermove", (e) => { if (d) fb.resize(e.screenX - d.x, e.screenY - d.y); });
    const end = () => { if (!d) return; d = null; fb.resizeEnd(); };
    g.addEventListener("pointerup", end); g.addEventListener("pointercancel", end);
  })();

  document.addEventListener("visibilitychange", () => { S.visible = document.visibilityState === "visible"; if (S.visible) poll(true); else cancelVoice(); });
  window.__ocfbPanel = { S, md, send, loadState, poll, openChat, newChat, addImage, addPath, addText, renderAtts, collapse, expand };
  openChat(S.key);
  autosize();
  if (fb) fb.panelReady();
})();
