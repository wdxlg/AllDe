/* AllDe model-picker-unify-20261218：Chat 输入框模型选择列表（工作台 module-2192 ModelPickerWidget._showAllDePicker）在独立页面里的同一份实现。
 * 悬浮球面板（media/floatball/oc-model-picker.js）和浏览器里的远程网页（web-remote-ui/oc-model-picker.js）用的是同一个文件（两份逐字相同），
 * 结构、类名、样式、键盘操作与 Chat 的列表一致：顶部「子代理 / 值守 / 模型 / 组」切换、搜索框、按供应商分组（吸顶标题 + 数量）、
 * 当前模型打勾、选完不关（点外部 / Esc 关闭）、底部「配置供应商」。模型条目来自工作台的 ocPickerModelEntries（与 Chat 同一数据源、同一分组规则）。
 * 改 Chat 列表时同步改这里。页面里不要再写别的模型下拉。
 *
 * OcModelPicker.open({
 *   anchor, models: [{ identifier, vendor, id, name, family, version, detail, tooltip, group, duty, dutyStatus, dutyInUse }],
 *   selected: identifier, onSelect(model), onManage(), loadAgents?: () => Promise<[{id,name,status,running,source,model,tool,task}]>, openAgent?(id),
 *   multi?: { get(): identifier[], set(ids) }, extras?: [{ key, label, description, badge }], extraSelected?, onExtra?(key), onClose?(),
 *   bounds?: () => DOMRect（可用区域，默认整个窗口）
 * }) → { close(), refresh(models), isOpen() }
 */
(function () {
  "use strict";
  if (window.OcModelPicker) return;
  const STYLE_ID = "oc-model-picker-style-v9";
  const CSS = `
.oc-mp{
  --oc-bg:var(--ocmp-bg,var(--vscode-quickInput-background,var(--vscode-menu-background,var(--vscode-editorWidget-background,#191d27))));
  --oc-fg:var(--ocmp-fg,var(--vscode-quickInput-foreground,var(--vscode-menu-foreground,var(--vscode-foreground,#e6eaf2))));
  --oc-muted:var(--ocmp-muted,var(--vscode-descriptionForeground,var(--oc-fg)));
  --oc-line:var(--ocmp-line,var(--vscode-menu-separatorBackground,var(--vscode-widget-border,color-mix(in srgb,var(--oc-fg) 9%,transparent))));
  --oc-accent:var(--ocmp-accent,var(--vscode-focusBorder,var(--vscode-button-background,#4daafc)));
  --oc-hover:var(--ocmp-hover,var(--vscode-list-hoverBackground,color-mix(in srgb,var(--oc-fg) 7.5%,transparent)));
  position:fixed;z-index:3300;display:flex;flex-direction:column;overflow:hidden;
  width:min(400px,calc(100vw - 16px));font-family:var(--vscode-font-family,system-ui,-apple-system,"Segoe UI",sans-serif);font-size:13px;line-height:1.4;
  color:var(--oc-fg);background:var(--oc-bg);border:1px solid var(--ocmp-border,var(--vscode-contrastBorder,color-mix(in srgb,var(--oc-fg) 10%,transparent)));
  box-shadow:0 14px 36px var(--ocmp-shadow,var(--vscode-widget-shadow,rgba(0,0,0,.32))),0 2px 8px rgba(0,0,0,.14);border-radius:11px
}
.oc-mp,.oc-mp *{box-sizing:border-box}
.oc-mp .oc-mp-hide,.oc-mp [hidden]{display:none!important}
.oc-mp button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:0;cursor:pointer;font:inherit;color:inherit;background:none;border:0;padding:0;border-radius:6px;transition:background-color 110ms ease,color 110ms ease}
.oc-mp button:hover{background:var(--oc-hover);color:var(--ocmp-hover-fg,var(--vscode-list-hoverForeground,var(--oc-fg)))}
.oc-mp button:focus-visible,.oc-mp-foot:focus-visible{outline:1px solid color-mix(in srgb,var(--oc-fg) 22%,transparent);outline-offset:-1px}
.oc-mp .oc-mp-ic{width:14px;height:14px;flex:none;display:inline-flex;align-items:center;justify-content:center;color:inherit}
.oc-mp .oc-mp-ic svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.25;stroke-linecap:round;stroke-linejoin:round}
.oc-mp-nav{display:flex;align-items:stretch;flex:none;border-bottom:1px solid var(--oc-line);padding:0 8px;gap:2px}
.oc-mp-nav button{flex:1 1 auto;position:relative;height:36px;padding:0 6px;border-radius:0;white-space:nowrap;color:var(--oc-muted);font-size:12px}
.oc-mp-nav button:hover{background:transparent;color:var(--oc-fg)}
.oc-mp-nav small,.oc-mp-count{font-size:11px;opacity:.82;font-weight:400;font-variant-numeric:tabular-nums}
.oc-mp-nav button[aria-pressed=true]{color:var(--oc-fg);font-weight:600}
.oc-mp-nav button[aria-pressed=true]::after{content:"";position:absolute;height:2px;border-radius:999px;bottom:0;left:10px;right:10px;background:var(--ocmp-tab-active,var(--vscode-panelTitle-activeBorder,var(--oc-accent)))}
.oc-mp-search{display:flex;align-items:center;flex:none;gap:6px;margin:8px 8px 6px;padding:0 9px;height:30px;border-radius:6px;
  background:var(--ocmp-input-bg,color-mix(in srgb,var(--oc-fg) 4.5%,var(--oc-bg)));color:var(--ocmp-input-fg,var(--vscode-input-foreground,var(--oc-fg)));border:1px solid var(--ocmp-input-border,color-mix(in srgb,var(--oc-fg) 9%,transparent));transition:border-color 120ms ease,background-color 120ms ease}
.oc-mp-search:hover,.oc-mp-search:focus-within{border-color:color-mix(in srgb,var(--oc-fg) 20%,transparent);background:color-mix(in srgb,var(--oc-fg) 6.5%,var(--oc-bg))}
.oc-mp-search>.oc-mp-ic{color:var(--ocmp-icon,var(--vscode-icon-foreground,var(--oc-muted)))}
.oc-mp-search input,.oc-mp-search input:focus{min-width:0;flex:1;outline:none!important;box-shadow:none;border:0;margin:0;padding:0;background:none;color:inherit;font:inherit;height:auto}
.oc-mp-search input::placeholder{color:var(--ocmp-placeholder,var(--vscode-input-placeholderForeground,var(--oc-muted)))}
.oc-mp-search button{width:20px;height:20px;border-radius:5px}
.oc-mp-list{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;scroll-padding-top:26px;padding:2px 0 6px}
.oc-mp-h{display:flex;align-items:center;position:sticky;top:0;z-index:1;background:var(--oc-bg);height:26px;gap:6px;padding:0 14px;color:var(--ocmp-group-fg,var(--vscode-quickInputList-groupForeground,var(--oc-muted)));font-size:11px;font-weight:600;letter-spacing:.02em}
.oc-mp-h>span:first-child,.oc-mp-name,.oc-mp-duty,.oc-mp-badge{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.oc-mp-count{margin-left:auto}
.oc-mp-row{display:flex;align-items:center;gap:7px;cursor:pointer;height:28px;margin:1px 6px;padding:0 10px;border-radius:6px;transition:background-color 90ms ease,color 90ms ease}
.oc-mp-row:hover{background:var(--oc-hover)}
.oc-mp-duty,.oc-mp-badge,.oc-mp-gone-tag{font-size:11.5px;color:var(--oc-muted);margin-left:auto;flex:none;max-width:44%}
.oc-mp-badge{max-width:24%}
.oc-mp-rate{flex:none;font-size:10.5px;line-height:16px;padding:0 5px;border-radius:4px;font-variant-numeric:tabular-nums;font-weight:500;white-space:nowrap;color:var(--oc-muted);background:color-mix(in srgb,var(--oc-fg) 7%,transparent);border:1px solid color-mix(in srgb,var(--oc-fg) 10%,transparent)}
.oc-mp-rate.is-free{color:var(--ocmp-ok,var(--vscode-charts-green,#4ec990));background:color-mix(in srgb,var(--ocmp-ok,var(--vscode-charts-green,#4ec990)) 14%,transparent);border-color:color-mix(in srgb,var(--ocmp-ok,var(--vscode-charts-green,#4ec990)) 28%,transparent)}
.oc-mp-row.focused .oc-mp-rate{color:inherit;background:color-mix(in srgb,currentColor 12%,transparent);border-color:color-mix(in srgb,currentColor 22%,transparent);opacity:.95}
.oc-mp-row.focused .oc-mp-rate.is-free{color:var(--ocmp-ok,var(--vscode-charts-green,#72cc9c))}
.oc-mp-row.selected{background:var(--ocmp-selected-bg,color-mix(in srgb,var(--oc-accent) 13%,transparent));color:var(--ocmp-selected-fg,var(--vscode-list-inactiveSelectionForeground,inherit));box-shadow:inset 2.5px 0 0 var(--oc-accent)}
.oc-mp-row.selected .oc-mp-name{font-weight:600}
.oc-mp-row.oc-mp-in-use .oc-mp-duty{color:var(--ocmp-warn,var(--vscode-editorWarning-foreground,var(--oc-muted)))}
.oc-mp-row.focused{background:var(--ocmp-focus-bg,var(--vscode-quickInputList-focusBackground,color-mix(in srgb,var(--oc-fg) 11%,transparent)));color:var(--ocmp-focus-fg,var(--vscode-quickInputList-focusForeground,var(--oc-fg)));outline:1px solid var(--vscode-contrastActiveBorder,color-mix(in srgb,var(--oc-fg) 16%,transparent));outline-offset:-1px}
.oc-mp-row.focused :is(.oc-mp-badge,.oc-mp-duty,small,b){color:inherit;opacity:.9}
.oc-mp-agent{height:auto;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 12px;margin:2px 6px;padding:7px 10px;border-radius:7px}
.oc-mp-agent small{grid-column:1/-1;font-size:12px;color:var(--oc-muted);line-height:17px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.oc-mp-agent b{font-size:11.5px;font-weight:400;color:var(--oc-muted)}
.oc-mp-agent.is-running b{color:var(--ocmp-ok,var(--vscode-charts-green,#72cc9c))}
.oc-mp-empty{padding:12px 14px;color:var(--oc-muted)}
.oc-mp .oc-mp-foot{display:flex;flex:none;align-items:center;justify-content:flex-start;gap:7px;height:32px;padding:0 14px;border-radius:0;border-top:1px solid var(--oc-line);font-size:12px}
.oc-mp-footbar{display:flex;flex:none;border-top:1px solid var(--oc-line)}
.oc-mp .oc-mp-footbar .oc-mp-foot{border-top:0;flex:1 1 auto}
.oc-mp .oc-mp-footbar .oc-mp-done{flex:0 0 auto;justify-content:center;padding:0 14px;border-radius:0;font-weight:600;color:var(--ocmp-link,var(--vscode-textLink-foreground,var(--oc-accent)))}
.oc-mp-ord{flex:none;min-width:14px;text-align:center;font-size:11px;color:var(--oc-muted);font-variant-numeric:tabular-nums}
.oc-mp-row.focused .oc-mp-ord{color:inherit}
@media(max-width:395px){.oc-mp-nav .oc-mp-ic{display:none}.oc-mp-nav button{gap:3px;padding-inline:2px}}
@media(max-height:500px){.oc-mp-nav button{height:28px}.oc-mp-search{margin:4px 8px}.oc-mp .oc-mp-foot{height:26px}}
`;
  // 线条图标（与 codicon 同名同形）
  const ICONS = {
    check: '<path d="M3.5 8.5l3 3 6-7"/>',
    blank: "",
    search: '<circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2l3.6 3.6"/>',
    close: '<path d="M4 4l8 8M12 4l-8 8"/>',
    settingsGear: '<circle cx="8" cy="8" r="2"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1"/>',
    organization: '<circle cx="8" cy="3.6" r="1.8"/><circle cx="3.4" cy="12.2" r="1.6"/><circle cx="12.6" cy="12.2" r="1.6"/><path d="M8 5.4v2.6M3.4 10.6V8h9.2v2.6"/>',
    radioTower: '<circle cx="8" cy="6" r="1.2"/><path d="M8 7.2L5.6 14.2M8 7.2l2.4 7M6.4 12h3.2M4.6 3.4a4.6 4.6 0 0 0 0 5.2M11.4 3.4a4.6 4.6 0 0 1 0 5.2M2.9 1.8a7 7 0 0 0 0 8.4M13.1 1.8a7 7 0 0 1 0 8.4"/>',
    hubot: '<rect x="2.5" y="4" width="11" height="8.5" rx="2"/><circle cx="6" cy="8" r="1"/><circle cx="10" cy="8" r="1"/><path d="M8 4V2"/>',
    layers: '<path d="M8 2l6 3-6 3-6-3z"/><path d="M2 8.2l6 3 6-3M2 11.2l6 3 6-3"/>'
  };
  const icon = (doc, name) => {
    const s = doc.createElement("span");
    s.className = "oc-mp-ic";
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = ICONS[name] ? '<svg viewBox="0 0 16 16">' + ICONS[name] + "</svg>" : "";
    return s;
  };
  // 页面 CSP 不允许内联 <style> 时（远程网页），同一段 CSS 已放进页面自己的样式表，页面先设 window.OC_MP_EXTERNAL_CSS = true
  const ensureStyle = (doc) => {
    if (window.OC_MP_EXTERNAL_CSS === true || doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(style);
  };
  // 与 module-2192 的规则相同：分组名已经由工作台按 Chat 的规则算好（entry.group）；值守 / 模型组按版本归类
  const groupLabel = (m) => m.version === "group" ? "模型组" : (m.version === "duty" || String(m.id || "").startsWith("oc-duty:")) ? "值守" : (m.group || m.vendor || "其他");
  let current = null;

  function open(opts) {
    current?.close();
    const doc = document, win = window;
    const anchorElement = opts.anchor;
    ensureStyle(doc);
    const models = Array.isArray(opts.models) ? opts.models : [];
    const ocMulti = opts.multi && typeof opts.multi.get === "function" ? opts.multi : null;
    const ocMultiIds = () => ocMulti ? (ocMulti.get() || []) : [];
    const ocExtras = !ocMulti && Array.isArray(opts.extras) ? opts.extras.filter((ex) => ex && typeof ex.key === "string" && ex.label) : [];
    const selectedId = ocMulti ? null : opts.selected || null;
    const saved = opts._saved || {};
    const groups = new Map();
    const selectedGoneModel = !ocMulti && opts.selectedModel && !models.some((m) => m.identifier === opts.selectedModel.identifier) ? opts.selectedModel : null;
    if (selectedGoneModel) groups.set("当前对话原模型（已不可用）", [selectedGoneModel]);
    for (const model of models) {
      const label3 = groupLabel(model);
      if (!groups.has(label3)) groups.set(label3, []);
      groups.get(label3).push(model);
    }
    // AllDe prefix-order-20261224: 同一提供商里按前缀排序（无前缀在前，gx/ 等同前缀的排在一起），不拆分组
    const ocVendorOrModeRe = /^(?:openai|anthropic|google|deepseek|qwen|zai|xai|x-ai|meta|meta-llama|mistral|mistralai|moonshot|minimax|perplexity|cohere|amazon|aws|azure|nvidia|microsoft|baidu|bytedance|tencent|alibaba|zhipu|stepfun|yi|01-ai|spark|hunyuan|doubao|abacus|serpentai|augment|zed|github|amp|trae|factory|mira|poe|workbuddy|kiro|qoder|lingxi|devin|cursor|infinall|dia|hark|gpt2api|chatgpt2api|antigravity|official|sesame|duck|runninghub|plugin|external|模型池|官方|反重力|豆包|灵犀)$/i;
    const ocVariantPrefix = (raw) => { const vm = /^(?:[^：:/]{1,32}[：:]\s*)?([a-z0-9._-]{1,24})\//i.exec(String(raw || "")); return vm && !/^(?:text|image|video|audio|voice|speech|music|embedding|rerank|chat|vision|code|tts|stt|search|multimodal)$/i.test(vm[1]) && !ocVendorOrModeRe.test(vm[1]) ? vm[1] : ""; };
    { const vpOf = (m) => ocVariantPrefix(m?.metadata?.family || m?.family || m?.metadata?.name || m?.name || ""); for (const [gk, arr] of groups) { const ord = [""]; for (const m of arr) { const p = vpOf(m); if (!ord.includes(p)) ord.push(p); } if (ord.length > 1) groups.set(gk, ord.flatMap((p) => arr.filter((m) => vpOf(m) === p))); } }
    const root = doc.createElement("div");
    root.className = "oc-mp";
    root.tabIndex = -1;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", ocMulti ? "选择多个模型（按勾选顺序）" : "选择模型或子代理");
    const nav = doc.createElement("div"), filters = doc.createElement("div");
    nav.className = "oc-mp-nav";
    filters.className = "oc-mp-filters oc-mp-hide";
    const searchBox = doc.createElement("div");
    searchBox.className = "oc-mp-search";
    const search = doc.createElement("input");
    search.type = "text";
    search.placeholder = "搜索模型";
    search.spellcheck = false;
    search.setAttribute("autocomplete", "off");
    search.setAttribute("aria-label", "搜索模型");
    search.value = saved.query || "";
    searchBox.appendChild(search);
    const list = doc.createElement("div");
    list.className = "oc-mp-list";
    list.setAttribute("role", "listbox");
    const foot = doc.createElement("button");
    foot.className = "oc-mp-foot";
    foot.append(icon(doc, "settingsGear"), doc.createTextNode("配置供应商"));
    let ocDone, footBar = foot;
    if (ocMulti) {
      ocDone = doc.createElement("button");
      ocDone.className = "oc-mp-foot oc-mp-done";
      ocDone.title = "完成选择（Ctrl+Enter）";
      ocDone.append(icon(doc, "check"), doc.createTextNode("完成"));
      footBar = doc.createElement("div");
      footBar.className = "oc-mp-footbar";
      footBar.append(foot, ocDone);
    }
    searchBox.prepend(icon(doc, "search"));
    const clear = doc.createElement("button");
    clear.append(icon(doc, "close"));
    clear.title = "清空搜索";
    clear.setAttribute("aria-label", clear.title);
    clear.onclick = () => { search.value = ""; resetView(); };
    searchBox.append(clear);
    root.append(nav, searchBox, filters, list, footBar);
    const headers = [], rows = [];
    let visibleRows = rows, selectedRow;
    const addHeader = (label3, count) => {
      const h = doc.createElement("div");
      h.className = "oc-mp-h";
      const t = doc.createElement("span");
      t.textContent = label3;
      t.title = label3;
      const c = doc.createElement("span");
      c.className = "oc-mp-count";
      c.textContent = String(count);
      h.append(t, c);
      list.appendChild(h);
      const header = { el: h, label: label3, count, countEl: c, rows: [], hidden: false };
      headers.push(header);
      return header;
    };
    if (ocExtras.length) {
      const header = addHeader("选项", ocExtras.length);
      for (const ex of ocExtras) {
        const row = doc.createElement("div");
        const selected = !selectedId && opts.extraSelected === ex.key;
        row.className = "oc-mp-row" + (selected ? " selected" : "");
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", String(selected));
        row.title = ex.description ? ex.label + "\n" + ex.description : ex.label;
        const name = doc.createElement("span");
        name.className = "oc-mp-name";
        name.textContent = ex.label;
        row.append(icon(doc, selected ? "check" : "blank"), name);
        if (ex.badge) { const b = doc.createElement("small"); b.className = "oc-mp-badge"; b.textContent = ex.badge; row.append(b); }
        row.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
        row.addEventListener("click", () => { close(); opts.onExtra?.(ex.key); });
        row.addEventListener("mousemove", () => focusRow(visibleRows.indexOf(row), false));
        list.appendChild(row); rows.push(row); header.rows.push(row);
        row._kind = "models"; row._type = "选项"; row._provider = "选项";
        row._ocSearch = [ex.label, ex.description, ex.badge].filter(Boolean).join("\n").toLowerCase();
        if (selected) selectedRow = row;
      }
    }
    for (const [label3, groupModels] of groups) {
      const header = addHeader(label3, groupModels.length);
      for (const model of groupModels) {
        const row = doc.createElement("div");
        const selected = ocMulti ? ocMultiIds().includes(model.identifier) : model.identifier === selectedId;
        const isGoneRow = model === selectedGoneModel;
        const isDutyModel = !isGoneRow && (String(model.id || "").startsWith("oc-duty:") || model.version === "duty");
        const rawDutyStatus = isDutyModel ? String(model.dutyStatus || (String(model.detail || "").includes("断线") ? "断线等待中" : "值守中")).trim() : "";
        const dutyInUse = isDutyModel && (rawDutyStatus.startsWith("使用中") || rawDutyStatus.startsWith("断线 · 使用中"));
        const formatDutyShort = (s) => { const cps = Array.from(String(s || "").trim()); return cps.length > 26 ? cps.slice(0, 26).join("") + "..." : cps.join(""); };
        row.className = "oc-mp-row" + (selected ? " selected" : "") + (isGoneRow ? " oc-mp-gone" : "") + (dutyInUse ? " oc-mp-in-use" : "");
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", String(selected));
        row.title = isGoneRow ? `${model.name}（该模型已不存在或已下线；切换到其他模型后此项自动消失）` : (model.tooltip || (rawDutyStatus ? `${model.name} · ${rawDutyStatus}` : model.name));
        const name = doc.createElement("span");
        name.className = "oc-mp-name";
        name.textContent = model.name;
        row.append(icon(doc, selected ? "check" : "blank"), name);
        if (isGoneRow) {
          const tag = doc.createElement("span"); tag.className = "oc-mp-gone-tag"; tag.textContent = "已下线/不存在"; row.appendChild(tag);
        } else if (isDutyModel && rawDutyStatus) {
          const dutyTag = doc.createElement("span"); dutyTag.className = "oc-mp-duty"; dutyTag.textContent = formatDutyShort(rawDutyStatus); row.appendChild(dutyTag);
        }
        row.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
        // 与 Chat 一致：选完不关，原位改勾选，点外部或 Esc 关闭
        row._ocId = model.identifier;
        row.addEventListener("click", () => { if (ocMulti) { ocToggle(model); return; } markSelected(row); opts.onSelect?.(model); });
        row.addEventListener("mousemove", () => focusRow(visibleRows.indexOf(row), false));
        list.appendChild(row); rows.push(row); header.rows.push(row);
        row._kind = isDutyModel ? "duty" : model.version === "group" || label3 === "模型分组" ? "groups" : "models";
        const raw = String(model.family || model.name);
        const prefix = raw.match(/^(?:[^：:]+[：:]\s*)?(text|image|video|audio|voice|speech|music|embedding|rerank|chat|vision|code|tts|stt|search|multimodal)\//i)?.[1]?.toLowerCase();
        const rawHead = raw.match(/^([^：:/]{1,32})[：:/]/)?.[1] || "";
        row._type = ({ text: "文本", chat: "文本", search: "搜索", image: "图片", video: "视频", audio: "音频", voice: "语音", speech: "语音", music: "音乐", embedding: "向量", rerank: "重排", vision: "视觉", code: "代码", tts: "语音合成", stt: "语音识别", multimodal: "多模态" })[prefix] || (rawHead && !ocVendorOrModeRe.test(rawHead) ? rawHead : "通用");
        row._provider = label3;
        const rateBadge = !isGoneRow && !isDutyModel ? String(model.rateBadge || "").trim() : "";
        const rateFree = !isGoneRow && !isDutyModel && model.rateFree === true;
        if (row._kind === "models") {
          if (rateBadge) {
            const rateTag = doc.createElement("span");
            rateTag.className = "oc-mp-rate" + (rateFree ? " is-free" : "");
            rateTag.textContent = rateBadge;
            { const rm = /(\d+(?:\.\d+)?)/.exec(rateBadge); const rn = rateFree ? 0 : (rm ? Number(rm[1]) : NaN); if (Number.isFinite(rn)) { const rh = rn <= 1 ? 120 - 60 * rn : Math.max(0, 60 - 60 * Math.log10(Math.min(rn, 10))); const rc = "hsl(" + Math.round(rh) + " 78% 56%)"; rateTag.style.setProperty("color", rc, "important"); rateTag.style.setProperty("border-color", "color-mix(in srgb, " + rc + " 45%, transparent)", "important"); rateTag.style.setProperty("background", "color-mix(in srgb, " + rc + " 14%, transparent)", "important"); } }
            row.append(rateTag);
          }
          const typeLabel = doc.createElement("small"); typeLabel.className = "oc-mp-badge"; typeLabel.textContent = ocVariantPrefix(raw) || row._type; row.append(typeLabel);
          name.textContent = String(model.name).replace(/^(text|image|video|audio|music|embedding|rerank|voice|speech|chat|code|vision|tts|stt|search|multimodal)\//i, "");
        }
        row._ocSearch = [label3, row._type, raw, model.name, model.id, model.identifier, rawDutyStatus, rateBadge, rateFree ? "免费 free" : ""].filter(Boolean).join("\n").toLowerCase();
        if (selected) selectedRow = row;
      }
    }
    const setIcon = (row, name) => { row.firstChild?.replaceWith(icon(doc, name)); };
    const ocPaintMulti = () => {
      if (!ocMulti) return;
      const ids = ocMultiIds();
      for (const r of rows) {
        const i = ids.indexOf(r._ocId), on = i >= 0;
        r.classList.toggle("selected", on);
        r.setAttribute("aria-selected", String(on));
        setIcon(r, on ? "check" : "blank");
        let ord = r.querySelector(".oc-mp-ord");
        if (on && ids.length > 1) {
          if (!ord) { ord = doc.createElement("small"); ord.className = "oc-mp-ord"; r.children[1]?.after(ord); }
          ord.textContent = String(i + 1);
          ord.title = "第 " + (i + 1) + " 个";
        } else ord?.remove();
      }
      ocDone.lastChild.textContent = ids.length ? "完成（" + ids.length + "）" : "完成";
    };
    const ocToggle = (model) => {
      const ids = ocMultiIds().slice();
      const i = ids.indexOf(model.identifier);
      if (i >= 0) ids.splice(i, 1); else ids.push(model.identifier);
      ocMulti.set(ids);
      ocPaintMulti();
    };
    ocPaintMulti();
    const markSelected = (row) => {
      if (selectedRow && selectedRow !== row) {
        selectedRow.classList.remove("selected");
        selectedRow.setAttribute("aria-selected", "false");
        setIcon(selectedRow, "blank");
      }
      if (selectedRow !== row) {
        row.classList.add("selected");
        row.setAttribute("aria-selected", "true");
        setIcon(row, "check");
      }
      selectedRow = row;
    };
    let focusIndex = -1;
    const focusRow = (index, reveal) => {
      if (!visibleRows.length) { focusIndex = -1; rows.forEach((r) => r.classList.remove("focused")); return; }
      focusIndex = Math.max(0, Math.min(visibleRows.length - 1, index));
      [...rows, ...agentRows].forEach((r) => r.classList.toggle("focused", r === visibleRows[focusIndex]));
      if (reveal) visibleRows[focusIndex].scrollIntoView({ block: "nearest" });
    };
    let noMatch, kind = saved.kind || selectedRow?._kind || "models";
    let agents = [], agentRows = [], agentsReady = false, agentsFailed = false;
    const agentsAvailable = typeof opts.loadAgents === "function";
    const agentCount = () => !agentsAvailable ? "-" : agentsReady ? agents.filter((a) => a.running).length + "/" + agents.length : agentsFailed ? "!" : "…";
    const kindIcons = { agents: "organization", duty: "radioTower", models: "hubot", groups: "layers" };
    const kinds = { agents: "子代理", duty: "值守", models: "模型", groups: "组" };
    const refreshFilters = () => {
      nav.replaceChildren();
      for (const [key, label] of Object.entries(kinds)) {
        const btn = doc.createElement("button"), count = doc.createElement("small");
        btn.append(icon(doc, kindIcons[key]), doc.createTextNode(label));
        btn.title = label + " · Alt+" + (nav.childElementCount + 1);
        count.textContent = String(key === "agents" ? agentCount() : rows.filter((r) => r._kind === key).length);
        if (key === "agents") btn.title += " · 运行中 / 会话总数";
        btn.append(count);
        btn.setAttribute("aria-pressed", String(kind === key));
        btn.onclick = () => { kind = key; search.value = ""; resetView(); };
        nav.append(btn);
      }
      search.placeholder = kind === "agents" ? "搜索名字、任务或模型" : "搜索" + kinds[kind] + "、分类或提供商";
      search.setAttribute("aria-label", search.placeholder);
    };
    const resetView = () => {
      refreshFilters(); applyFilter(); list.scrollTop = 0;
      focusRow(Math.max(0, visibleRows.indexOf(selectedRow)), true); search.focus();
    };
    const applyFilter = () => {
      clear.hidden = !search.value;
      const q = search.value.trim().toLowerCase();
      visibleRows = [];
      for (const h of headers) {
        let n = 0;
        for (const r of h.rows) {
          const show = r._kind === kind && (!q || r._ocSearch.includes(q));
          r.classList.toggle("oc-mp-hide", !show);
          if (show) { n++; visibleRows.push(r); }
        }
        h.hidden = n === 0;
        h.el.classList.toggle("oc-mp-hide", h.hidden);
        h.count = n;
        h.countEl.textContent = String(n);
      }
      for (const row of agentRows) {
        const show = kind === "agents" && (!q || row._ocSearch.includes(q));
        row.classList.toggle("oc-mp-hide", !show);
        if (show) visibleRows.push(row);
      }
      if (!visibleRows.length) {
        if (!noMatch) { noMatch = doc.createElement("div"); noMatch.className = "oc-mp-empty"; list.appendChild(noMatch); }
        noMatch.textContent = q ? "没有匹配的" + kinds[kind] : ({
          agents: !agentsAvailable ? "这个页面不显示子代理会话，请在 AllDe 主窗口查看。" : !agentsReady ? (agentsFailed ? "暂时无法读取子代理，正在重试…" : "正在读取子代理…") : "尚未创建子代理。主对话或协作成员派出任务后，会在这里显示。",
          duty: "暂无值守中的 AI", groups: "暂无模型组，可在配置中创建",
          models: opts.loading ? "正在加载模型…" : "暂无可用模型，请先配置提供商"
        })[kind];
        noMatch.classList.remove("oc-mp-hide");
      } else noMatch?.classList.add("oc-mp-hide");
    };
    let closed = false, timer = 0;
    const listeners = [];
    const on = (target, type, fn, capture) => { target.addEventListener(type, fn, capture); listeners.push(() => target.removeEventListener(type, fn, capture)); };
    const close = () => {
      if (closed) return;
      closed = true;
      if (current === handle) current = null;
      if (timer) win.clearInterval(timer);
      for (const off of listeners) off();
      root.remove();
      anchorElement?.setAttribute?.("aria-expanded", "false");
      opts.onClose?.();
    };
    const handle = {
      close,
      isOpen: () => !closed,
      refresh: (nextModels) => {
        if (closed) return;
        const st = { query: search.value, kind, scroll: list.scrollTop };
        const o = { ...opts, models: nextModels, _saved: st };
        closed = true; if (current === handle) current = null; if (timer) win.clearInterval(timer); for (const off of listeners) off(); root.remove();
        const next = open(o);
        handle.close = next.close; handle.isOpen = next.isOpen; handle.refresh = next.refresh;
      }
    };
    current = handle;
    let polling = false;
    const loadAgents = async () => {
      if (polling || !agentsAvailable) return;
      polling = true;
      try {
        const next = await opts.loadAgents();
        if (closed) return;
        if (!Array.isArray(next)) throw Error("Missing agent list");
        if (agentsReady && JSON.stringify(agents) === JSON.stringify(next)) return;
        agentsReady = true; agentsFailed = false;
        const activeId = visibleRows[focusIndex]?._agentId;
        agents = next;
        for (const r of agentRows) r.remove();
        agentRows = agents.map((a) => {
          const row = doc.createElement("div"), name = doc.createElement("span"), status = doc.createElement("b"), task = doc.createElement("small");
          row.className = "oc-mp-row oc-mp-agent"; row.setAttribute("role", "option");
          name.className = "oc-mp-name"; name.textContent = a.name;
          status.textContent = a.status + "  ›";
          row.classList.toggle("is-running", !!a.running);
          task.textContent = [a.source, a.model, a.tool, a.task].filter(Boolean).join(" · ");
          row.title = name.textContent + " · " + task.textContent + " · 打开对话";
          row._ocSearch = row.title.toLowerCase(); row._agentId = a.id;
          row.append(name, status, task); list.append(row);
          row.onmousemove = () => focusRow(visibleRows.indexOf(row), false);
          row.onclick = () => { close(); opts.openAgent?.(a.id); };
          return row;
        });
        nav.firstChild.lastChild.textContent = agentCount();
        applyFilter();
        if (kind === "agents") focusRow(Math.max(0, visibleRows.findIndex((r) => r._agentId === activeId)), false);
      } catch {
        if (!closed && !agentsReady) { agentsFailed = true; nav.firstChild.lastChild.textContent = agentCount(); applyFilter(); }
      } finally { polling = false; }
    };
    if (agentsAvailable) timer = win.setInterval(loadAgents, 950);
    foot.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
    foot.addEventListener("click", () => { close(); opts.onManage?.(); });
    if (ocDone) {
      ocDone.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
      ocDone.addEventListener("click", () => close());
    }
    root.addEventListener("keydown", (e) => {
      if (e.altKey && /^[1-4]$/.test(e.key)) { e.preventDefault(); nav.children[Number(e.key) - 1].click(); return; }
      if (e.isComposing || (e.key !== "Escape" && ["SELECT", "BUTTON"].includes(e.target.tagName))) return;
      if (ocMulti && e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); close(); return; }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); anchorElement?.focus?.(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); focusRow(focusIndex + 1, true); }
      else if (e.key === "ArrowUp") { e.preventDefault(); focusRow(focusIndex - 1, true); }
      else if ((e.key === "Enter" || (e.key === " " && !search.value)) && focusIndex >= 0 && visibleRows[focusIndex]) { e.preventDefault(); visibleRows[focusIndex].click(); }
    });
    search.addEventListener("input", () => {
      applyFilter();
      if (search.value.trim()) { list.scrollTop = 0; focusRow(0, false); }
      else { const sel = selectedRow && visibleRows.indexOf(selectedRow); focusRow(sel >= 0 ? sel : 0, true); }
    });
    const outside = (e) => { if (!root.contains(e.target) && !anchorElement?.contains?.(e.target)) close(); };
    on(doc, "mousedown", outside, true);
    on(doc, "pointerdown", outside, true);
    on(doc, "keydown", (e) => { if (e.key !== "Escape" || root.contains(doc.activeElement)) return; e.preventDefault(); e.stopPropagation(); close(); }, true);
    on(win, "resize", () => close());
    on(win, "blur", () => close());
    doc.body.appendChild(root);
    const rect = anchorElement.getBoundingClientRect();
    const b = typeof opts.bounds === "function" ? opts.bounds() : { top: 0, left: 0, right: win.innerWidth, bottom: win.innerHeight, width: win.innerWidth };
    const spaceAbove = rect.top - b.top - 8;
    const spaceBelow = b.bottom - rect.bottom - 8;
    // 与 Chat 一致：默认在按钮上方展开（输入框在底部），上方空间不足且下方更大时才向下
    const above = spaceAbove >= 250 || spaceAbove >= spaceBelow;
    root.style.maxWidth = Math.max(220, b.width - 16) + "px";
    root.style.maxHeight = Math.max(180, Math.min(502, above ? spaceAbove : spaceBelow)) + "px";
    const width = root.offsetWidth;
    root.style.left = Math.max(b.left + 8, Math.min(rect.left, b.right - width - 8)) + "px";
    if (above) root.style.bottom = win.innerHeight - rect.top + 4 + "px";
    else root.style.top = rect.bottom + 4 + "px";
    root.style.transformOrigin = above ? "bottom left" : "top left";
    refreshFilters(); applyFilter(); void loadAgents();
    if (search.value.trim()) { list.scrollTop = 0; focusRow(0, false); }
    else if (visibleRows.includes(selectedRow)) {
      list.scrollTop = Math.max(0, selectedRow.offsetTop - (list.clientHeight - selectedRow.offsetHeight) / 2);
      focusRow(visibleRows.indexOf(selectedRow), false);
    }
    if (saved.scroll != null) list.scrollTop = saved.scroll;
    anchorElement?.setAttribute?.("aria-expanded", "true");
    search.focus();
    search.setSelectionRange(search.value.length, search.value.length);
    return handle;
  }
  window.OcModelPicker = { open, close: () => current?.close(), isOpen: () => !!current, css: CSS };
})();
