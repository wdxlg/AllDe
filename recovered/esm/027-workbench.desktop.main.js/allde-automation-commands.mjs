// AllDe maintained module (not a recovered original module).
// 工作台内部自动化命令：让外部 AI（经扩展的 workbench_control / Bridge MCP）直接操控
// 视图停靠、分区显示与尺寸、快速选择框、通知、以及任意 DOM 元素（点击/输入/按键/右键/拖放），
// 不依赖截图和屏幕坐标点击。所有命令以 allde.automation.* 注册，参数和返回值都是普通 JSON。
import { CommandsRegistry, ICommandService } from "./module-0087.mjs";
import { IHostService } from "./module-1117.mjs";
import { IViewDescriptorService } from "./module-1093.mjs";
import { IWorkbenchLayoutService } from "./module-1118.mjs";
import { IQuickInputService } from "./module-0536.mjs";
import { INotificationService } from "./module-0336.mjs";
import { IViewsService } from "./module-1246.mjs";
import { mainWindow } from "./module-0002.mjs";

// ViewContainerLocation: 0 Sidebar, 1 Panel, 2 AuxiliaryBar
var LOCATIONS = { sidebar: 0, side_bar: 0, primary: 0, panel: 1, bottom: 1, auxiliarybar: 2, auxiliary_bar: 2, secondary: 2, aux: 2 };
var LOCATION_NAMES = ["sidebar", "panel", "auxiliarybar"];
var PARTS = {
  titlebar: "workbench.parts.titlebar",
  banner: "workbench.parts.banner",
  activitybar: "workbench.parts.activitybar",
  sidebar: "workbench.parts.sidebar",
  panel: "workbench.parts.panel",
  auxiliarybar: "workbench.parts.auxiliarybar",
  editor: "workbench.parts.editor",
  statusbar: "workbench.parts.statusbar"
};

function safe(fn, fallback) {
  try { return fn(); } catch { return fallback; }
}

function text(value) {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (typeof value.value === "string") return value.value;
  if (typeof value.original === "string") return value.original;
  if (typeof value.raw === "string") return value.raw;
  return safe(() => String(value), "");
}

function partId(name) {
  const key = String(name ?? "").toLowerCase().replace(/[-\s]/g, "");
  return PARTS[key] ?? PARTS[key.replace(/_/g, "")] ?? (String(name).startsWith("workbench.parts.") ? String(name) : undefined);
}

function locationOf(value) {
  if (typeof value === "number") return value;
  const key = String(value ?? "").toLowerCase().replace(/[-\s]/g, "_");
  return LOCATIONS[key] ?? LOCATIONS[key.replace(/_/g, "")];
}

function reg(id, handler) {
  CommandsRegistry.registerCommand(id, (accessor, args) => handler(accessor, args ?? {}));
}

// ---------- views & containers ----------
function describeViews(vds) {
  const containers = safe(() => vds.viewContainers, []) ?? [];
  return containers.map((c) => {
    const model = safe(() => vds.getViewContainerModel(c), undefined);
    const loc = safe(() => vds.getViewContainerLocation(c), null);
    const active = new Set((safe(() => model.activeViewDescriptors, []) ?? []).map((v) => v.id));
    const visible = new Set((safe(() => model.visibleViewDescriptors, []) ?? []).map((v) => v.id));
    return {
      id: c.id,
      title: text(c.title),
      location: loc === null || loc === undefined ? null : LOCATION_NAMES[loc] ?? loc,
      views: (safe(() => model.allViewDescriptors, []) ?? []).map((v) => ({
        id: v.id,
        name: text(v.name),
        active: active.has(v.id),
        visible: visible.has(v.id),
        can_move: v.canMoveView !== false
      }))
    };
  });
}

reg("allde.automation.views.list", (accessor, args) => {
  const vds = accessor.get(IViewDescriptorService);
  const all = describeViews(vds);
  const f = String(args.filter ?? "").toLowerCase();
  if (!f) return all;
  return all.map((c) => ({ ...c, views: c.views.filter((v) => v.id.toLowerCase().includes(f) || v.name.toLowerCase().includes(f)) }))
    .filter((c) => c.views.length || c.id.toLowerCase().includes(f) || c.title.toLowerCase().includes(f));
});

reg("allde.automation.views.move", (accessor, args) => {
  const vds = accessor.get(IViewDescriptorService);
  const view = vds.getViewDescriptorById(String(args.view_id ?? args.viewId ?? ""));
  if (!view) throw new Error(`没有视图 ${args.view_id}`);
  const to = args.to ?? args.location;
  const loc = locationOf(to);
  if (loc !== undefined) {
    vds.moveViewToLocation(view, loc, "allde.automation");
  } else {
    const container = vds.getViewContainerById(String(to));
    if (!container) throw new Error(`目标既不是 sidebar/panel/auxiliarybar，也不是已知容器：${to}`);
    vds.moveViewsToContainer([view], container, undefined, "allde.automation");
  }
  const now = vds.getViewContainerByViewId(view.id);
  return { view: view.id, container: now?.id ?? null, location: LOCATION_NAMES[safe(() => vds.getViewLocationById(view.id), -1)] ?? null };
});

reg("allde.automation.containers.move", (accessor, args) => {
  const vds = accessor.get(IViewDescriptorService);
  const container = vds.getViewContainerById(String(args.container_id ?? args.containerId ?? ""));
  if (!container) throw new Error(`没有容器 ${args.container_id}`);
  const loc = locationOf(args.to ?? args.location);
  if (loc === undefined) throw new Error("to 必须是 sidebar / panel / auxiliarybar");
  vds.moveViewContainerToLocation(container, loc, Number.isInteger(args.index) ? args.index : undefined, "allde.automation");
  return { container: container.id, location: LOCATION_NAMES[vds.getViewContainerLocation(container)] ?? null };
});

reg("allde.automation.views.reset", (accessor, args) => {
  const vds = accessor.get(IViewDescriptorService);
  if (args.view_id) {
    const container = vds.getViewContainerByViewId(String(args.view_id));
    if (container) vds.reset?.();
  } else vds.reset?.();
  return { reset: true };
});

reg("allde.automation.views.open", async (accessor, args) => {
  const views = accessor.get(IViewsService);
  const id = String(args.view_id ?? args.id ?? "");
  if (args.container === true) {
    await views.openViewContainer(id, args.focus !== false);
  } else {
    await views.openView(id, args.focus !== false);
  }
  return { opened: id };
});

reg("allde.automation.views.close", (accessor, args) => {
  const views = accessor.get(IViewsService);
  const id = String(args.view_id ?? args.id ?? "");
  if (args.container === true) views.closeViewContainer?.(id);
  else views.closeView?.(id);
  return { closed: id };
});

// ---------- parts ----------
function partState(layout) {
  const out = {};
  for (const [name, id] of Object.entries(PARTS)) {
    out[name] = {
      visible: safe(() => (id === PARTS.editor ? layout.isVisible(id, mainWindow) : layout.isVisible(id)), null),
      size: safe(() => { const s = layout.getSize(id); return s ? { width: Math.round(s.width), height: Math.round(s.height) } : null; }, null),
      focused: safe(() => layout.hasFocus(id), null)
    };
  }
  return {
    parts: out,
    sidebar_position: safe(() => (layout.getSideBarPosition() === 0 ? "left" : "right"), null),
    panel_position: safe(() => ["top", "bottom", "left", "right"][layout.getPanelPosition()] ?? layout.getPanelPosition(), null),
    panel_alignment: safe(() => layout.getPanelAlignment(), null),
    panel_maximized: safe(() => layout.isPanelMaximized(), null),
    window: { width: mainWindow.innerWidth, height: mainWindow.innerHeight, zoom: safe(() => mainWindow.devicePixelRatio, 1) }
  };
}

reg("allde.automation.parts.state", (accessor) => partState(accessor.get(IWorkbenchLayoutService)));

reg("allde.automation.parts.set", (accessor, args) => {
  const layout = accessor.get(IWorkbenchLayoutService);
  const id = partId(args.part);
  if (!id) throw new Error(`未知分区 ${args.part}，可用：${Object.keys(PARTS).join(", ")}`);
  if (typeof args.visible === "boolean") layout.setPartHidden(!args.visible, id, mainWindow);
  if (Number(args.width) > 0 || Number(args.height) > 0) {
    const cur = safe(() => layout.getSize(id), { width: 0, height: 0 }) ?? { width: 0, height: 0 };
    const size = { width: Number(args.width) > 0 ? Number(args.width) : cur.width, height: Number(args.height) > 0 ? Number(args.height) : cur.height };
    if (typeof layout.setSize === "function") layout.setSize(id, size);
    else layout.resizePart(id, size.width - cur.width, size.height - cur.height);
  }
  if (Number(args.grow_width) || Number(args.grow_height)) layout.resizePart(id, Number(args.grow_width) || 0, Number(args.grow_height) || 0);
  if (args.panel_position !== undefined) {
    const p = { top: 0, bottom: 1, left: 2, right: 3 }[String(args.panel_position)] ?? Number(args.panel_position);
    layout.setPanelPosition(p);
  }
  if (args.panel_alignment !== undefined) layout.setPanelAlignment(String(args.panel_alignment));
  if (args.focus === true) layout.focusPart(id, mainWindow);
  return partState(layout);
});

// ---------- quick input ----------
function quickState(qis) {
  const q = safe(() => qis.currentQuickInput, undefined);
  if (!q) return { open: false };
  const items = (safe(() => q.items, []) ?? []).filter((i) => i && i.type !== "separator");
  const activeSet = new Set(safe(() => q.activeItems, []) ?? []);
  const selectedSet = new Set(safe(() => q.selectedItems, []) ?? []);
  return {
    open: true,
    kind: Array.isArray(q.items) ? "pick" : "input",
    title: text(q.title),
    placeholder: text(q.placeholder),
    value: safe(() => q.value, ""),
    busy: safe(() => q.busy, false),
    can_select_many: safe(() => q.canSelectMany, false),
    validation: text(safe(() => q.validationMessage, "")),
    items: items.slice(0, 300).map((i, index) => ({
      index: index + 1,
      label: text(i.label),
      description: text(i.description),
      detail: text(i.detail),
      active: activeSet.has(i),
      selected: selectedSet.has(i)
    })),
    item_count: items.length
  };
}

reg("allde.automation.quickInput.state", (accessor) => quickState(accessor.get(IQuickInputService)));

reg("allde.automation.quickInput.act", async (accessor, args) => {
  const qis = accessor.get(IQuickInputService);
  const q = qis.currentQuickInput;
  if (!q) throw new Error("当前没有打开的快速选择框或输入框");
  if (typeof args.value === "string") {
    q.value = args.value;
    await new Promise((r) => setTimeout(r, Number(args.settle_ms) || 150));
  }
  const items = (safe(() => q.items, []) ?? []).filter((i) => i && i.type !== "separator");
  let picks = [];
  const wanted = args.select === undefined ? [] : (Array.isArray(args.select) ? args.select : [args.select]);
  for (const w of wanted) {
    const want = String(w).toLowerCase();
    const fields = (i) => [text(i.label), text(i.detail), text(i.description), text(i.id)].map((x) => x.toLowerCase());
    const hit = typeof w === "number" ? items[w - 1]
      : items.find((i) => fields(i).some((f) => f === want))
      ?? items.find((i) => fields(i).some((f) => f.endsWith(`: ${want}`)))
      ?? items.find((i) => fields(i).some((f) => f.includes(want)));
    if (!hit) throw new Error(`没有匹配的项：${w}`);
    picks.push(hit);
  }
  if (picks.length) {
    if (q.canSelectMany) q.selectedItems = picks;
    q.activeItems = [picks[0]];
  }
  if (args.accept === true || (picks.length && args.accept !== false)) await qis.accept();
  if (args.cancel === true) await qis.cancel();
  return quickState(qis);
});

// ---------- notifications ----------
function notificationList(ns) {
  const list = safe(() => ns.model.notifications, []) ?? [];
  return list.map((n, i) => ({
    index: i + 1,
    severity: ["ignore", "info", "warning", "error"][safe(() => n.severity, 0)] ?? n.severity,
    message: text(safe(() => n.message, "")),
    source: text(safe(() => n.source, "")),
    sticky: safe(() => n.sticky, false),
    actions: [...(safe(() => n.actions?.primary, []) ?? []), ...(safe(() => n.actions?.secondary, []) ?? [])].map((a) => text(a.label ?? a.tooltip ?? a.id))
  }));
}

reg("allde.automation.notifications.list", (accessor) => notificationList(accessor.get(INotificationService)));

reg("allde.automation.notifications.act", async (accessor, args) => {
  const ns = accessor.get(INotificationService);
  const list = safe(() => ns.model.notifications, []) ?? [];
  if (args.clear_all === true) { for (const n of [...list]) safe(() => n.close()); return notificationList(ns); }
  const n = Number.isInteger(args.index) ? list[args.index - 1] : list.find((x) => text(x.message).includes(String(args.message ?? "")));
  if (!n) throw new Error("没有匹配的通知");
  if (args.action !== undefined) {
    const actions = [...(n.actions?.primary ?? []), ...(n.actions?.secondary ?? [])];
    const a = typeof args.action === "number" ? actions[args.action - 1] : actions.find((x) => text(x.label) === String(args.action)) ?? actions.find((x) => text(x.label).includes(String(args.action)));
    if (!a) throw new Error(`没有动作 ${args.action}`);
    await a.run();
  }
  if (args.close === true) n.close();
  return notificationList(ns);
});

// ---------- DOM ----------
function doc() { return mainWindow.document; }

function describeEl(el, index) {
  const r = el.getBoundingClientRect();
  return {
    index,
    tag: el.tagName.toLowerCase(),
    id: el.id || undefined,
    class: typeof el.className === "string" ? el.className.slice(0, 160) : undefined,
    role: el.getAttribute("role") || undefined,
    aria_label: el.getAttribute("aria-label") || undefined,
    title: el.getAttribute("title") || undefined,
    text: (el.innerText ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 200) || undefined,
    value: "value" in el && typeof el.value === "string" ? el.value.slice(0, 200) : undefined,
    checked: el.getAttribute("aria-checked") ?? el.getAttribute("aria-selected") ?? el.getAttribute("aria-pressed") ?? undefined,
    disabled: el.disabled === true || el.getAttribute("aria-disabled") === "true" || undefined,
    visible: r.width > 0 && r.height > 0 && mainWindow.getComputedStyle(el).visibility !== "hidden",
    rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height), center_x: Math.round(r.x + r.width / 2), center_y: Math.round(r.y + r.height / 2) }
  };
}

function findAll(args) {
  const selector = args.selector || "[role],button,a,input,textarea,select,[aria-label],[tabindex]";
  let els = Array.from(doc().querySelectorAll(selector));
  if (args.text) {
    const t = String(args.text).toLowerCase();
    els = els.filter((el) => {
      const s = `${el.innerText ?? ""} ${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("title") ?? ""}`.toLowerCase();
      return args.exact === true ? s.trim() === t : s.includes(t);
    });
    // 优先最内层匹配，避免整块容器也算命中
    els = els.filter((el) => !els.some((o) => o !== el && el.contains(o)));
  }
  if (args.visible_only !== false) els = els.filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  return els;
}

function findOne(args) {
  const els = findAll(args);
  const i = Number.isInteger(args.index) ? args.index - 1 : 0;
  const el = els[i];
  if (!el) throw new Error(`没找到元素（selector=${args.selector ?? "默认"}, text=${args.text ?? ""}，共 ${els.length} 个候选）`);
  return el;
}

function mouse(el, type, x, y, extra = {}) {
  const init = { bubbles: true, cancelable: true, composed: true, view: mainWindow, clientX: x, clientY: y, button: extra.button ?? 0, buttons: extra.buttons ?? 1, ...extra };
  const Ctor = type.startsWith("pointer") ? mainWindow.PointerEvent : mainWindow.MouseEvent;
  el.dispatchEvent(new Ctor(type, type.startsWith("pointer") ? { pointerId: 1, pointerType: "mouse", isPrimary: true, ...init } : init));
}

function center(el) {
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

var KEYCODES = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, PageUp: 33, PageDown: 34, " ": 32, F1: 112, F2: 113, F3: 114, F4: 115, F5: 116, F6: 117, F7: 118, F8: 119, F9: 120, F10: 121, F11: 122, F12: 123 };

function keyEvent(target, type, key, mods) {
  const keyCode = KEYCODES[key] ?? (key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0);
  const code = key.length === 1 ? (/[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : /[0-9]/.test(key) ? `Digit${key}` : "") : key;
  const e = new mainWindow.KeyboardEvent(type, { key, code, bubbles: true, cancelable: true, composed: true, ctrlKey: !!mods.ctrl, shiftKey: !!mods.shift, altKey: !!mods.alt, metaKey: !!mods.meta });
  Object.defineProperty(e, "keyCode", { get: () => keyCode });
  Object.defineProperty(e, "which", { get: () => keyCode });
  target.dispatchEvent(e);
}

reg("allde.automation.dom.query", (_accessor, args) => {
  const els = findAll(args);
  const limit = Math.min(Number(args.limit) || 50, 500);
  return { total: els.length, elements: els.slice(0, limit).map((el, i) => describeEl(el, i + 1)) };
});

reg("allde.automation.dom.click", async (_accessor, args) => {
  const el = findOne(args);
  el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  const { x, y } = args.x !== undefined ? { x: Number(args.x), y: Number(args.y) } : center(el);
  const button = args.button === "right" ? 2 : args.button === "middle" ? 1 : 0;
  const count = args.double === true ? 2 : 1;
  for (let i = 1; i <= count; i++) {
    mouse(el, "pointerdown", x, y, { button, buttons: 1 << button, detail: i });
    mouse(el, "mousedown", x, y, { button, buttons: 1 << button, detail: i });
    if (button === 0) el.focus?.();
    mouse(el, "pointerup", x, y, { button, buttons: 0, detail: i });
    mouse(el, "mouseup", x, y, { button, buttons: 0, detail: i });
    if (button === 0) mouse(el, "click", x, y, { button, buttons: 0, detail: i });
    if (button === 2) mouse(el, "contextmenu", x, y, { button, buttons: 0 });
  }
  if (count === 2) mouse(el, "dblclick", x, y, { detail: 2, buttons: 0 });
  await new Promise((r) => setTimeout(r, 50));
  return { clicked: describeEl(el, 1) };
});

reg("allde.automation.dom.hover", (_accessor, args) => {
  const el = findOne(args);
  const { x, y } = center(el);
  for (const t of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]) mouse(el, t, x, y, { buttons: 0 });
  return { hovered: describeEl(el, 1) };
});

reg("allde.automation.dom.type", (_accessor, args) => {
  const el = args.selector || args.text_match ? findOne({ ...args, text: args.text_match }) : doc().activeElement;
  if (!el) throw new Error("没有可输入的元素");
  el.focus?.();
  const value = String(args.text ?? "");
  if ("value" in el && el.tagName !== "BUTTON") {
    const proto = Object.getPrototypeOf(el);
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    const next = args.append === true ? `${el.value}${value}` : value;
    if (setter) setter.call(el, next); else el.value = next;
    el.dispatchEvent(new mainWindow.InputEvent("input", { bubbles: true, data: value, inputType: "insertText" }));
    el.dispatchEvent(new mainWindow.Event("change", { bubbles: true }));
  } else if (el.isContentEditable) {
    doc().execCommand("insertText", false, value);
  } else {
    // monaco 等：走 textarea 输入通道
    const ta = el.querySelector?.("textarea") ?? el;
    ta.focus?.();
    doc().execCommand("insertText", false, value);
  }
  if (args.enter === true) { keyEvent(doc().activeElement ?? el, "keydown", "Enter", {}); keyEvent(doc().activeElement ?? el, "keyup", "Enter", {}); }
  return { typed: value.length, target: describeEl(el, 1) };
});

reg("allde.automation.dom.key", (_accessor, args) => {
  // keys: "ctrl+shift+p" 或 ["Escape", "Enter"]
  const seq = Array.isArray(args.keys) ? args.keys : [String(args.keys ?? args.key ?? "")];
  const target = args.selector ? findOne(args) : (doc().activeElement ?? doc().body);
  target.focus?.();
  for (const combo of seq) {
    const parts = String(combo).split("+");
    const key = parts.pop();
    const mods = { ctrl: parts.some((p) => /^ctrl|control$/i.test(p)), shift: parts.some((p) => /^shift$/i.test(p)), alt: parts.some((p) => /^alt$/i.test(p)), meta: parts.some((p) => /^(meta|cmd|win)$/i.test(p)) };
    keyEvent(doc().activeElement ?? target, "keydown", key.length === 1 ? key.toLowerCase() : key, mods);
    keyEvent(doc().activeElement ?? target, "keyup", key.length === 1 ? key.toLowerCase() : key, mods);
  }
  return { sent: seq };
});

reg("allde.automation.dom.drag", async (_accessor, args) => {
  // from: {selector,text,index} 或 {x,y}；to: 同上，可加 offset_x/offset_y（例如拖到右半边、外沿）
  const src = args.from?.x !== undefined ? doc().elementFromPoint(args.from.x, args.from.y) : findOne(args.from ?? {});
  if (!src) throw new Error("拖动起点没有元素");
  const s = args.from?.x !== undefined ? { x: args.from.x, y: args.from.y } : center(src);
  let t;
  let dst;
  if (args.to?.x !== undefined) { t = { x: args.to.x, y: args.to.y }; dst = doc().elementFromPoint(t.x, t.y); }
  else {
    dst = findOne(args.to ?? {});
    const r = dst.getBoundingClientRect();
    const fx = args.to?.fraction_x ?? 0.5;
    const fy = args.to?.fraction_y ?? 0.5;
    t = { x: r.x + r.width * fx + (args.to?.offset_x ?? 0), y: r.y + r.height * fy + (args.to?.offset_y ?? 0) };
    dst = doc().elementFromPoint(t.x, t.y) ?? dst;
  }
  const steps = Math.max(2, Math.min(Number(args.steps) || 8, 60));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const dt = new mainWindow.DataTransfer();
  // 指针事件链（自绘拖放用）
  mouse(src, "pointerdown", s.x, s.y); mouse(src, "mousedown", s.x, s.y);
  // HTML5 拖放链（标签、视图、面板拖放用）
  src.dispatchEvent(new mainWindow.DragEvent("dragstart", { bubbles: true, cancelable: true, composed: true, clientX: s.x, clientY: s.y, dataTransfer: dt }));
  let over = src;
  for (let i = 1; i <= steps; i++) {
    const x = s.x + ((t.x - s.x) * i) / steps;
    const y = s.y + ((t.y - s.y) * i) / steps;
    const here = doc().elementFromPoint(x, y) ?? over;
    mouse(here, "pointermove", x, y); mouse(here, "mousemove", x, y);
    src.dispatchEvent(new mainWindow.DragEvent("drag", { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: dt }));
    if (here !== over) {
      over.dispatchEvent(new mainWindow.DragEvent("dragleave", { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: dt }));
      here.dispatchEvent(new mainWindow.DragEvent("dragenter", { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: dt }));
      over = here;
    }
    here.dispatchEvent(new mainWindow.DragEvent("dragover", { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: dt }));
    await wait(Number(args.step_ms) || 16);
  }
  const target = doc().elementFromPoint(t.x, t.y) ?? dst ?? over;
  if (args.drop !== false) target.dispatchEvent(new mainWindow.DragEvent("drop", { bubbles: true, cancelable: true, composed: true, clientX: t.x, clientY: t.y, dataTransfer: dt }));
  src.dispatchEvent(new mainWindow.DragEvent("dragend", { bubbles: true, cancelable: true, composed: true, clientX: t.x, clientY: t.y, dataTransfer: dt }));
  mouse(target, "pointerup", t.x, t.y, { buttons: 0 }); mouse(target, "mouseup", t.x, t.y, { buttons: 0 });
  await wait(80);
  return { from: s, to: t, drop_target: describeEl(target, 1), note: "合成事件拖放；若目标界面不响应，用 workbench_control 的 cdp_drag 走真实输入。" };
});

reg("allde.automation.dom.eval", async (_accessor, args) => {
  // 在工作台渲染进程里执行一段 JS（函数体），可访问 document / window；返回值需可 JSON 化。
  const body = String(args.code ?? "");
  if (!body) throw new Error("缺少 code");
  const fn = new mainWindow.Function("args", `"use strict"; return (async () => { ${body} })();`);
  const result = await fn(args.args ?? {});
  return safe(() => JSON.parse(JSON.stringify(result ?? null)), String(result));
});

reg("allde.automation.dom.focused", () => {
  const el = doc().activeElement;
  return el ? describeEl(el, 1) : null;
});

// 打开的菜单 / 对话框 / 悬浮框的速查，方便 AI 先看再点。
reg("allde.automation.dom.overlays", () => {
  const pick = (sel) => Array.from(doc().querySelectorAll(sel)).filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  return {
    context_menus: pick(".monaco-menu").filter((m, _i, all) => !all.some((o) => o !== m && o.contains(m))).map((m) => ({ items: Array.from(m.querySelectorAll("[role=menuitem], [role=menuitemcheckbox], [role=menuitemradio]")).map((i) => ({ label: (i.querySelector(".action-label")?.innerText || i.getAttribute("aria-label") || i.innerText || "").trim(), checked: i.getAttribute("aria-checked") === "true" || undefined, disabled: i.classList.contains("disabled") || i.getAttribute("aria-disabled") === "true" || undefined })).filter((x) => x.label) })),
    dialogs: pick(".monaco-dialog-box, [role=dialog], [role=alertdialog]").map((d) => ({ text: (d.innerText || "").trim().slice(0, 1000), buttons: Array.from(d.querySelectorAll("a.monaco-button, button, [role=button]")).map((b) => (b.innerText || b.getAttribute("aria-label") || "").trim()).filter(Boolean) })),
    hovers: pick(".monaco-hover, .workbench-hover").map((h) => (h.innerText || "").trim().slice(0, 500)),
    quick_input_open: pick(".quick-input-widget").length > 0,
    webviews: pick("iframe.webview, .webview").map((w) => ({ title: w.getAttribute("title") || "", rect: describeEl(w, 1).rect }))
  };
});

reg("allde.automation.ping", () => ({ ok: true, version: 1, commands: [
  "views.list", "views.move", "containers.move", "views.reset", "views.open", "views.close",
  "parts.state", "parts.set", "quickInput.state", "quickInput.act", "notifications.list", "notifications.act",
  "dom.query", "dom.click", "dom.hover", "dom.type", "dom.key", "dom.drag", "dom.eval", "dom.focused", "dom.overlays"
].map((c) => `allde.automation.${c}`) }));

// ---------- Windows system notifications (hark os-toast-20261129) ----------
// 扩展（协作、团队对话等）用 allde.notify.os 弹 Windows 系统通知，点通知把 AllDe 窗口拉到前台并执行 open 命令。
// 参数 { title, body, kind?: "info"|"warning"|"error", open?: 命令 id, args?: 命令参数数组, dedupeKey? }
// 返回 { supported, clicked }；系统不支持原生通知时由 hostService 退回窗口内的提示。
var OC_TOAST_NO_CANCEL = { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) };
// hark-toast-buttons-20261129: minimal cancellation source (avoids a new import) so a toast can be withdrawn via allde.notify.os.clear.
var OC_TOAST_CANCELS = /* @__PURE__ */ new Map();
function ocToastCancelSource() {
  const listeners = /* @__PURE__ */ new Set();
  let cancelled = false;
  return {
    token: {
      get isCancellationRequested() { return cancelled; },
      onCancellationRequested(fn, thisArg) {
        if (cancelled) { try { fn.call(thisArg); } catch {} return { dispose() {} }; }
        const l = () => fn.call(thisArg);
        listeners.add(l);
        return { dispose() { listeners.delete(l); } };
      }
    },
    cancel() {
      if (cancelled) return;
      cancelled = true;
      for (const l of [...listeners]) { try { l(); } catch {} }
      listeners.clear();
    }
  };
}
reg("allde.notify.os", (accessor, args) => {
  const host = accessor.get(IHostService);
  const commands = accessor.get(ICommandService);
  const title = String(args.title || "AllDe").replace(/`/g, "'").slice(0, 120);
  const body = String(args.body || "").replace(/`/g, "'").slice(0, 500);
  const open = typeof args.open === "string" && args.open ? args.open : "";
  const openArgs = Array.isArray(args.args) ? args.args : [];
  // hark-toast-buttons-20261129: 新增参数 actions?: string[]（通知上的按钮，最多 5 个，按下哪个由调用方处理）、keepAliveMs?（Windows 横幅超时进入通知中心后按钮仍可用的时长）、
  // cancelKey?（之后用 allde.notify.os.clear { cancelKey } 撤下这条通知）。返回 { supported, clicked, actionIndex }。
  // 没给 actions 时保持原样：有 open 就带「打开」按钮；点通知正文或「打开」= 把窗口拉到前台并执行 open。给了 actions 时，只有点正文（没按按钮）才拉前台 + 执行 open。
  // windows-notify: 新增 silent?、keepOnFocus?、wait?（默认 true；false 时立即返回并在后台保留点击唤起监听）、timeoutMs?（等待点击超时，不清除通知中心里的通知）。
  const custom = Array.isArray(args.actions) ? args.actions.filter((a) => typeof a === "string" && a.trim()).map((a) => a.replace(/`/g, "'").slice(0, 40)).slice(0, 5) : [];
  const actions = custom.length ? custom : open ? ["\u6253\u5f00"] : void 0;
  const keepAliveMs = Number(args.keepAliveMs) > 0 ? Math.min(Number(args.keepAliveMs), 4 * 60 * 60 * 1e3) : void 0;
  const cancelKey = typeof args.cancelKey === "string" && args.cancelKey ? args.cancelKey : "";
  const silent = args.silent === true;
  const keepOnFocus = args.keepOnFocus === true;
  const wait = args.wait !== false;
  const timeoutMs = Number(args.timeoutMs) > 0 ? Math.min(Number(args.timeoutMs), 4 * 60 * 60 * 1e3) : 0;
  let source;
  if (cancelKey) {
    OC_TOAST_CANCELS.get(cancelKey)?.cancel();
    source = ocToastCancelSource();
    OC_TOAST_CANCELS.set(cancelKey, source);
  }
  const toastPromise = Promise.resolve(host.showToast({
    title,
    body,
    silent,
    keepOnFocus,
    actions,
    keepAliveMs,
    dedupeKey: typeof args.dedupeKey === "string" && args.dedupeKey ? args.dedupeKey : void 0
  }, source ? source.token : OC_TOAST_NO_CANCEL)).then(async (result) => {
    const actionIndex = result && typeof result.actionIndex === "number" ? result.actionIndex : void 0;
    const clicked = !!(result && (result.clicked || actionIndex !== void 0));
    if (clicked && (!custom.length || actionIndex === void 0)) {
      try { await host.focus(mainWindow, { mode: 2 }); } catch {}
      if (open) { try { await commands.executeCommand(open, ...openArgs); } catch {} }
    }
    return { supported: result?.supported !== false, suppressed: Boolean(result?.suppressed), clicked, actionIndex };
  }).finally(() => {
    if (cancelKey && OC_TOAST_CANCELS.get(cancelKey) === source) OC_TOAST_CANCELS.delete(cancelKey);
  });
  if (!wait) {
    toastPromise.catch(() => {});
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => { if (!settled) { settled = true; clearTimeout(timer); resolve(val); } };
      const timer = setTimeout(() => done({ supported: true, delivered: true, clicked: false }), 250);
      toastPromise.then((res) => done(res), () => done({ supported: false, clicked: false }));
    });
  }
  if (timeoutMs > 0) {
    toastPromise.catch(() => {});
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => { if (!settled) { settled = true; clearTimeout(timer); resolve(val); } };
      const timer = setTimeout(() => done({ supported: true, delivered: true, clicked: false, timedOut: true }), timeoutMs);
      toastPromise.then((res) => done(res), () => done({ supported: false, clicked: false }));
    });
  }
  return toastPromise;
});
// hark-toast-buttons-20261129: 撤下一条带 cancelKey 的系统通知（例如窗口内已经回答了同一个确认）。返回是否找到。
reg("allde.notify.os.clear", (accessor, args) => {
  const key = typeof args.cancelKey === "string" ? args.cancelKey : "";
  const source = key ? OC_TOAST_CANCELS.get(key) : void 0;
  if (!source) return false;
  OC_TOAST_CANCELS.delete(key);
  source.cancel();
  return true;
});
