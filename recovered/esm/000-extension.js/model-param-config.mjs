// AllDe model-param-config-20261208: 模型「参数配置」系统（取代原来的「增加配置」）。
// 每个模型有若干分组，每组若干配置项。一项 = 一个控件 + 发送位置：
//   控件 control：single 单选 / multi 多选 / switch 开关 / number 数字（滑块或步进）/ text 文本 / textarea 多行文本 / json JSON / file 图片或文件
//   发送位置 target：{ in: body | header | query, path: "a.b"（请求体可嵌套）}
//   其余：显示名 label、说明 help、默认值 default（统一存成字符串）、必填 required、显示在聊天框快捷栏 quick、显示条件 when
// 存在模型元数据 paramGroups 里；旧的 paramOptions（显示名/参数名/下拉|输入）读取时自动转换。
// 同一份代码用于：提供商编辑页（module-0161，保存时清洗、导入时按接口声明生成）、请求组装（module-0171 / module-0177）。
import * as ocFsParam from "node:fs";
import * as ocPathParam from "node:path";

export const OC_PARAM_KEY_PREFIX = "ocp:";
export const OC_PARAM_CONTROLS = ["single", "multi", "switch", "number", "text", "textarea", "json", "file"];
const VALUE_TYPES = ["string", "number", "boolean", "json", "lines"];
const WHEN_OPS = ["eq", "ne", "in", "nin", "set", "unset"];
const BODY_PATH_RE = /^[A-Za-z_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*$/;
const HEADER_RE = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,80}$/;
const QUERY_RE = /^[A-Za-z0-9_.\-\[\]]{1,80}$/;
const PROTECTED_HEADERS = new Set(["content-type", "content-length", "accept", "host", "connection", "transfer-encoding"]);
const MAX_GROUPS = 20, MAX_ITEMS = 80, MAX_OPTIONS = 60, MAX_FILE_BYTES = 20 * 1024 * 1024;

const str = (v, n) => String(v ?? "").trim().slice(0, n);
const num = (v) => {
  if (v === "" || v === null || v === void 0) return void 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : void 0;
};
const rid = () => Math.random().toString(36).slice(2, 10);

export function ocParamPathValid(where, path) {
  if (!path) return false;
  if (where === "header") return HEADER_RE.test(path) && !PROTECTED_HEADERS.has(path.toLowerCase());
  if (where === "query") return QUERY_RE.test(path);
  return BODY_PATH_RE.test(path) && path.length <= 120;
}

function optionList(raw) {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" && raw.trim() ? raw.split(/[,，\n]/) : [];
  const out = [], seen = new Set();
  for (const x of list) {
    const o = x && typeof x === "object"
      ? { label: str(x.label ?? x.title ?? x.name ?? x.value, 60), value: str(x.value ?? x.label ?? x.name, 2000) }
      : { label: str(x, 60), value: str(x, 2000) };
    if (!o.label) o.label = o.value.slice(0, 60);
    if (!o.label || seen.has(o.label)) continue;
    seen.add(o.label);
    out.push(o);
    if (out.length >= MAX_OPTIONS) break;
  }
  return out;
}

function whenList(raw) {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
  const out = [];
  for (const c of list) {
    if (!c || typeof c !== "object") continue;
    const ref = str(c.ref, 40);
    const op = WHEN_OPS.includes(c.op) ? c.op : "eq";
    if (!ref) continue;
    out.push({ ref, op, value: str(Array.isArray(c.value) ? c.value.join(",") : c.value, 400) });
    if (out.length >= 6) break;
  }
  return out;
}

/** 清洗一项（也接受旧格式 {label,key,mode,type,options,default,min,max} 和接口声明的参数）。 */
export function ocNormalizeParamItem(raw, seenIds = new Set()) {
  if (!raw || typeof raw !== "object") return null;
  const options = optionList(raw.options ?? raw.items ?? raw.enum);
  let control = OC_PARAM_CONTROLS.includes(raw.control) ? raw.control : void 0;
  if (!control) {
    if (raw.mode === "select" || raw.mode !== "input" && options.length) control = "single";
    else if (raw.type === "boolean") control = "switch";
    else if (raw.type === "number" || raw.type === "integer") control = "number";
    else control = "text";
  }
  const label = str(raw.label ?? raw.title ?? raw.key ?? raw.name, 40);
  if (!label) return null;
  const t = raw.target && typeof raw.target === "object" ? raw.target : {};
  const where = ["body", "header", "query"].includes(t.in) ? t.in : "body";
  const path = str(t.path ?? raw.key ?? raw.name, 120);
  let id = str(raw.id, 24).replace(/[^A-Za-z0-9_-]/g, "");
  if (!id || seenIds.has(id)) id = rid();
  seenIds.add(id);
  const legacyType = raw.type === "integer" ? "number" : raw.type;
  const valueType = VALUE_TYPES.includes(raw.valueType) ? raw.valueType
    : control === "number" ? "number"
    : control === "switch" ? "boolean"
    : control === "json" ? "json"
    : ["number", "boolean"].includes(legacyType) ? legacyType : "string";
  const item = {
    id, label, key: path,
    help: str(raw.help ?? raw.description, 300),
    control,
    target: { in: where, path },
    valueType,
    required: raw.required === true,
    quick: raw.quick !== false,
    when: whenList(raw.when),
    default: ""
  };
  if (control === "single" || control === "multi") item.options = options;
  if (control === "number") {
    item.min = num(raw.min ?? raw.minimum);
    item.max = num(raw.max ?? raw.maximum);
    const step = num(raw.step);
    item.step = step !== void 0 && step > 0 ? step : raw.type === "integer" ? 1 : void 0;
    item.unit = str(raw.unit, 12);
    item.numberStyle = raw.numberStyle === "slider" || raw.numberStyle === "stepper" ? raw.numberStyle : item.min !== void 0 && item.max !== void 0 ? "slider" : "stepper";
    if (item.min !== void 0 && item.max !== void 0 && item.min > item.max) [item.min, item.max] = [item.max, item.min];
  }
  if (control === "switch") {
    item.onValue = raw.onValue === void 0 ? "true" : str(raw.onValue, 200);
    item.offValue = raw.offValue === void 0 ? "false" : str(raw.offValue, 200);
  }
  if (control === "file") {
    item.accept = raw.accept === void 0 ? "image/*" : str(raw.accept, 100);
    item.fileAs = ["dataUrl", "base64", "path"].includes(raw.fileAs) ? raw.fileAs : "dataUrl";
  }
  // 默认值统一存成字符串
  let def = raw.default;
  if (control === "multi") {
    const arr = Array.isArray(def) ? def : typeof def === "string" && def.trim().startsWith("[") ? (() => { try { return JSON.parse(def); } catch { return []; } })() : typeof def === "string" && def.trim() ? def.split(/[,，]/) : [];
    const vals = arr.map((x) => String(x ?? "").trim()).filter((v) => item.options.some((o) => o.value === v));
    item.default = vals.length ? JSON.stringify(vals) : "";
  } else if (control === "switch") {
    const sd = String(def ?? "").trim();
    item.default = def === true || /^(true|1|on|yes|是|开)$/i.test(sd) ? "true" : def === false || /^(false|0|off|no|否|关)$/i.test(sd) ? "false" : "";
  } else if (control === "json") {
    item.default = def === void 0 || def === null ? "" : typeof def === "string" ? def.trim().slice(0, 20000) : JSON.stringify(def).slice(0, 20000);
  } else {
    item.default = def === void 0 || def === null ? "" : str(def, 20000);
    if (control === "single" && item.default && !item.options.some((o) => o.value === item.default)) {
      const byLabel = item.options.find((o) => o.label === item.default);
      item.default = byLabel ? byLabel.value : "";
    }
  }
  return item;
}

/** 读取模型元数据里的分组：paramGroups（新）或 paramOptions（旧，整体转成一个分组）。 */
export function ocNormalizeParamGroups(meta) {
  const m = meta && typeof meta === "object" ? meta : {};
  let rawGroups = Array.isArray(m.paramGroups) ? m.paramGroups : [];
  if (!rawGroups.length && Array.isArray(m.paramOptions) && m.paramOptions.length) rawGroups = [{ name: "配置", items: m.paramOptions }];
  const out = [], ids = new Set(), gids = new Set(), labels = new Set();
  let total = 0;
  for (const g of rawGroups) {
    if (!g || typeof g !== "object") continue;
    let gid = str(g.id, 24).replace(/[^A-Za-z0-9_-]/g, "");
    if (!gid || gids.has(gid)) gid = rid();
    gids.add(gid);
    const items = [];
    for (const raw of Array.isArray(g.items) ? g.items : []) {
      if (total >= MAX_ITEMS) break;
      const it = ocNormalizeParamItem(raw, ids);
      if (!it || labels.has(it.label) || !ocParamPathValid(it.target.in, it.target.path)) continue;
      if ((it.control === "single" || it.control === "multi") && !it.options.length) continue;
      labels.add(it.label);
      items.push(it);
      total++;
    }
    out.push({ id: gid, name: str(g.name, 40) || "配置", collapsed: g.collapsed === true, items });
    if (out.length >= MAX_GROUPS) break;
  }
  return out.filter((g) => g.items.length || Array.isArray(m.paramGroups));
}

export function ocParamItemsOf(groups) {
  const out = [];
  for (const g of Array.isArray(groups) ? groups : []) for (const it of g.items || []) out.push(it);
  return out;
}

/** 模型选择器用的配置 schema（每项一个属性，键 ocp:<id>，值一律是字符串）。 */
export function ocParamGroupSchemaProps(groups) {
  const props = {};
  for (const g of Array.isArray(groups) ? groups : []) for (const it of g.items || []) {
    const s = {
      type: "string",
      title: it.label,
      group: "ocParam",
      description: it.help || (it.target.in === "body" ? "请求体 " : it.target.in === "header" ? "请求头 " : "URL 参数 ") + it.target.path,
      default: it.default || "",
      ocControl: it.control,
      ocGroup: g.name,
      ocQuick: it.quick,
      ocRequired: it.required,
      ocWhen: it.when,
      ocItemId: it.id
    };
    if (it.control === "single") {
      s.enum = it.options.map((o) => o.value);
      s.enumItemLabels = it.options.map((o) => o.label);
    }
    if (it.control === "multi") s.ocOptions = it.options.map((o) => ({ label: o.label, value: o.value }));
    if (it.control === "number") Object.assign(s, { ocMin: it.min, ocMax: it.max, ocStep: it.step, ocUnit: it.unit, ocNumberStyle: it.numberStyle });
    if (it.control === "switch") Object.assign(s, { ocOn: it.onValue, ocOff: it.offValue });
    if (it.control === "file") Object.assign(s, { ocAccept: it.accept, ocFileAs: it.fileAs });
    props[OC_PARAM_KEY_PREFIX + it.id] = s;
  }
  return props;
}

/** 条件判断：ref 为 "reasoning"（推理档位，按显示名或参数值比较）或另一项的 id。 */
export function ocParamWhenMet(when, lookup) {
  for (const c of Array.isArray(when) ? when : []) {
    const vals = lookup(c.ref);
    const have = (Array.isArray(vals) ? vals : [vals]).map((v) => String(v ?? "")).filter((v) => v !== "");
    const want = String(c.value ?? "").split(/[,，]/).map((v) => v.trim()).filter(Boolean);
    const hit = have.some((v) => want.includes(v));
    const ok = c.op === "set" ? have.length > 0
      : c.op === "unset" ? have.length === 0
      : c.op === "ne" || c.op === "nin" ? !hit
      : hit;
    if (!ok) return false;
  }
  return true;
}

function typed(v, valueType, errors, label) {
  const s = String(v);
  if (valueType === "number") {
    const n = Number(s.trim());
    if (!Number.isFinite(n)) { errors.push(`「${label}」不是数字：${s.slice(0, 40)}`); return void 0; }
    return n;
  }
  if (valueType === "boolean") return /^(true|1|on|yes|是|开)$/i.test(s.trim());
  if (valueType === "json") {
    try { return JSON.parse(s); } catch { errors.push(`「${label}」不是合法 JSON`); return void 0; }
  }
  if (valueType === "lines") return s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  return s;
}

const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", svg: "image/svg+xml", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", flac: "audio/flac", pdf: "application/pdf", txt: "text/plain", json: "application/json" };

function fileValue(item, raw, errors) {
  const v = String(raw).trim();
  if (item.fileAs === "path" || /^https?:\/\//i.test(v)) return v;
  if (/^data:[^;,]+;base64,/i.test(v)) return item.fileAs === "base64" ? v.replace(/^data:[^;,]+;base64,/i, "") : v;
  try {
    const st = ocFsParam.statSync(v);
    if (!st.isFile()) throw new Error("不是文件");
    if (st.size > MAX_FILE_BYTES) { errors.push(`「${item.label}」的文件超过 20MB`); return void 0; }
    const b64 = ocFsParam.readFileSync(v).toString("base64");
    if (item.fileAs === "base64") return b64;
    const ext = ocPathParam.extname(v).slice(1).toLowerCase();
    return `data:${MIME[ext] || "application/octet-stream"};base64,${b64}`;
  } catch (error) {
    errors.push(`「${item.label}」的文件读不到：${v}（${error instanceof Error ? error.message : String(error)}）`);
    return void 0;
  }
}

function setPath(obj, path, value) {
  const parts = path.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (!cur[k] || typeof cur[k] !== "object" || Array.isArray(cur[k])) cur[k] = {};
    cur = cur[k];
  }
  cur[parts[parts.length - 1]] = value;
}

export function ocDeepMerge(a, b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return b === void 0 ? a : b;
  const out = a && typeof a === "object" && !Array.isArray(a) ? { ...a } : {};
  for (const [k, v] of Object.entries(b)) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k]) ? ocDeepMerge(out[k], v) : v;
  }
  return out;
}

/**
 * 按当前选择算出要发送的参数。
 * ctx.reasoning：{ label, value } 当前推理档位（没有档位时为空）。
 * 快捷栏里的项取用户在模型选择器里选的值，其余项用默认值；不满足显示条件的项不发送；必填但没有值的项记入 missing。
 */
export function ocResolveParamRequest(groups, modelConfiguration, ctx = {}) {
  const items = ocParamItemsOf(groups);
  const out = { body: {}, headers: {}, query: {}, labels: [], missing: [], errors: [] };
  if (!items.length) return out;
  const byId = new Map(items.map((it) => [it.id, it]));
  const rawOf = (it) => {
    const user = it.quick ? modelConfiguration?.[OC_PARAM_KEY_PREFIX + it.id] : void 0;
    return user === void 0 || user === null ? it.default ?? "" : String(user);
  };
  const visiting = new Set();
  const visible = (it) => {
    if (!it.when?.length) return true;
    if (visiting.has(it.id)) return true;
    visiting.add(it.id);
    try {
      return ocParamWhenMet(it.when, (ref) => {
        if (ref === "reasoning") return [ctx.reasoning?.label, ctx.reasoning?.value].filter((v) => v !== void 0 && v !== null && v !== "");
        const other = byId.get(ref);
        if (!other || !visible(other)) return [];
        const r = rawOf(other);
        if (other.control === "multi") { try { return JSON.parse(r || "[]"); } catch { return []; } }
        if (other.control === "switch") return r === "true" ? ["true", "on", "开"] : ["false", "off", "关"];
        return [r];
      });
    } finally {
      visiting.delete(it.id);
    }
  };
  for (const it of items) {
    if (!visible(it)) continue;
    const raw = rawOf(it);
    let value;
    let shown = "";
    if (it.control === "switch") {
      const on = raw === "true";
      const send = on ? it.onValue : it.offValue;
      if (send !== "") value = typed(send, it.valueType === "boolean" && !/^(true|false)$/i.test(send) ? "string" : it.valueType, out.errors, it.label);
      shown = on ? it.label : "";
    } else if (!String(raw).trim()) {
      value = void 0;
    } else if (it.control === "multi") {
      let arr = [];
      try { arr = JSON.parse(raw); } catch { arr = String(raw).split(/[,，]/); }
      arr = (Array.isArray(arr) ? arr : []).map((x) => String(x).trim()).filter(Boolean);
      if (arr.length) {
        value = arr.map((x) => typed(x, it.valueType === "lines" ? "string" : it.valueType, out.errors, it.label)).filter((x) => x !== void 0);
        shown = arr.map((x) => it.options.find((o) => o.value === x)?.label ?? x).join("、");
      }
    } else if (it.control === "number") {
      let n = Number(String(raw).trim());
      if (!Number.isFinite(n)) out.errors.push(`「${it.label}」不是数字：${String(raw).slice(0, 40)}`);
      else {
        if (it.min !== void 0) n = Math.max(it.min, n);
        if (it.max !== void 0) n = Math.min(it.max, n);
        if (it.step && Number.isInteger(it.step)) n = Math.round(n);
        value = n;
        shown = String(n) + (it.unit || "");
      }
    } else if (it.control === "json") {
      value = typed(raw, "json", out.errors, it.label);
    } else if (it.control === "file") {
      value = fileValue(it, raw, out.errors);
      shown = /^data:/i.test(raw) ? "已选文件" : ocPathParam.basename(String(raw));
    } else {
      value = typed(raw, it.control === "single" && it.valueType === "lines" ? "string" : it.valueType, out.errors, it.label);
      shown = it.control === "single" ? it.options.find((o) => o.value === raw)?.label ?? raw : String(raw).slice(0, 16);
    }
    if (value === void 0) {
      if (it.required) out.missing.push(it.label);
      continue;
    }
    const { in: where, path } = it.target;
    if (where === "header") out.headers[path] = typeof value === "string" ? value : JSON.stringify(value);
    else if (where === "query") out.query[path] = Array.isArray(value) ? value.map((x) => typeof x === "string" ? x : JSON.stringify(x)) : typeof value === "string" ? value : JSON.stringify(value);
    else setPath(out.body, path, value);
    if (it.quick && shown) out.labels.push(shown);
  }
  return out;
}

export function ocWithParamQuery(url, query) {
  if (!query || typeof query !== "object" || !Object.keys(query).length) return url;
  try {
    const u = new URL(url);
    for (const [k, v] of Object.entries(query)) {
      u.searchParams.delete(k);
      for (const x of Array.isArray(v) ? v : [v]) u.searchParams.append(k, String(x));
    }
    return u.toString();
  } catch {
    return url;
  }
}

/** 原生 Chat / 后台分支交给 agent-host 的字段：额外配置 + 参数配置的请求体、请求头、URL 参数；必填没填或值不对时直接报错，不发送请求。 */
export function ocParamRunFields(runtime) {
  if (!runtime) return {};
  if (runtime.ocParamMissing?.length) throw new Error(`还没填写必填配置：${runtime.ocParamMissing.join("、")}。请在对话框的模型配置（模型名旁边）里填写，或在提供商设置里给它设默认值。`);
  if (runtime.ocParamErrors?.length) throw new Error(`模型参数配置有误：${runtime.ocParamErrors.join("；")}`);
  const out = {};
  if (!runtime.codex) {
    const body = ocDeepMerge(runtime.ocExtraBody ?? void 0, runtime.ocParamBody && Object.keys(runtime.ocParamBody).length ? runtime.ocParamBody : void 0);
    if (body && Object.keys(body).length) out.extraBody = body;
  }
  if (runtime.ocParamHeaders && Object.keys(runtime.ocParamHeaders).length) out.extraHeaders = runtime.ocParamHeaders;
  if (runtime.ocParamQuery && Object.keys(runtime.ocParamQuery).length) out.extraQuery = runtime.ocParamQuery;
  return out;
}

// ---------------- 预设 ----------------
const opt = (...vals) => vals.map((v) => Array.isArray(v) ? { label: v[0], value: v[1] } : { label: String(v), value: String(v) });
export const OC_PARAM_PRESETS = {
  video: { name: "视频", items: [
    { label: "时长", control: "number", target: { in: "body", path: "duration" }, min: 1, max: 20, step: 1, unit: "秒", numberStyle: "slider", default: "5", quick: true },
    { label: "比例", control: "single", target: { in: "body", path: "aspect_ratio" }, options: opt("16:9", "9:16", "1:1", "4:3", "3:4", "21:9"), default: "16:9", quick: true },
    { label: "清晰度", control: "single", target: { in: "body", path: "resolution" }, options: opt("480p", "720p", "1080p"), default: "720p", quick: true },
    { label: "帧率", control: "single", valueType: "number", target: { in: "body", path: "fps" }, options: opt(["24 帧", "24"], ["30 帧", "30"], ["60 帧", "60"]), default: "24", quick: false },
    { label: "种子", control: "number", target: { in: "body", path: "seed" }, min: 0, max: 2147483647, step: 1, numberStyle: "stepper", default: "", quick: false, help: "留空 = 随机" },
    { label: "负向提示词", control: "textarea", target: { in: "body", path: "negative_prompt" }, default: "", quick: false },
    { label: "首帧图", control: "file", target: { in: "body", path: "image" }, accept: "image/*", fileAs: "dataUrl", default: "", quick: true, help: "本地图片会转成 data URL 发送；也可以填图片网址" }
  ] },
  image: { name: "图片", items: [
    { label: "尺寸", control: "single", target: { in: "body", path: "size" }, options: opt(["自动", "auto"], "1024x1024", "1024x1536", "1536x1024"), default: "auto", quick: true },
    { label: "张数", control: "number", target: { in: "body", path: "n" }, min: 1, max: 10, step: 1, numberStyle: "stepper", default: "1", quick: true },
    { label: "质量", control: "single", target: { in: "body", path: "quality" }, options: opt(["自动", "auto"], ["低", "low"], ["中", "medium"], ["高", "high"]), default: "auto", quick: true },
    { label: "风格", control: "single", target: { in: "body", path: "style" }, options: opt(["鲜明", "vivid"], ["自然", "natural"]), default: "", quick: false }
  ] },
  audio: { name: "音频", items: [
    { label: "音色", control: "single", target: { in: "body", path: "voice" }, options: opt("alloy", "ash", "coral", "echo", "fable", "onyx", "nova", "sage", "shimmer"), default: "alloy", quick: true },
    { label: "语速", control: "number", target: { in: "body", path: "speed" }, min: 0.25, max: 4, step: 0.05, unit: "x", numberStyle: "slider", default: "1", quick: true },
    { label: "格式", control: "single", target: { in: "body", path: "response_format" }, options: opt("mp3", "opus", "aac", "flac", "wav", "pcm"), default: "mp3", quick: false }
  ] },
  chat: { name: "对话", items: [
    { label: "temperature", control: "number", target: { in: "body", path: "temperature" }, min: 0, max: 2, step: 0.1, numberStyle: "slider", default: "", quick: true, help: "留空 = 用模型默认值" },
    { label: "top_p", control: "number", target: { in: "body", path: "top_p" }, min: 0, max: 1, step: 0.05, numberStyle: "slider", default: "", quick: false },
    { label: "max_tokens", control: "number", target: { in: "body", path: "max_tokens" }, min: 1, step: 1, numberStyle: "stepper", default: "", quick: false },
    { label: "presence_penalty", control: "number", target: { in: "body", path: "presence_penalty" }, min: -2, max: 2, step: 0.1, numberStyle: "slider", default: "", quick: false },
    { label: "frequency_penalty", control: "number", target: { in: "body", path: "frequency_penalty" }, min: -2, max: 2, step: 0.1, numberStyle: "slider", default: "", quick: false },
    { label: "repetition_penalty", control: "number", target: { in: "body", path: "repetition_penalty" }, min: 0, max: 2, step: 0.05, numberStyle: "slider", default: "", quick: false },
    { label: "stop", control: "textarea", valueType: "lines", target: { in: "body", path: "stop" }, default: "", quick: false, help: "每行一个停止词" },
    { label: "响应格式", control: "single", valueType: "json", target: { in: "body", path: "response_format" }, options: opt(["文本", '{"type":"text"}'], ["JSON 对象", '{"type":"json_object"}']), default: "", quick: false }
  ] }
};

/** 导入模型时按接口声明生成配置项：arena_params / parameters（数组或 JSON Schema）/ OpenRouter 的 supported_parameters。 */
export function ocParamItemsFromDeclared(card) {
  const m = card && typeof card === "object" ? card : {};
  const items = [];
  const push = (it) => { if (it && items.length < MAX_ITEMS && !items.some((x) => x.label === it.label)) items.push(it); };
  const fromDecl = (x, keyHint) => {
    if (!x || typeof x !== "object") return null;
    const key = str(x.key ?? x.name ?? keyHint, 120);
    if (!key) return null;
    const enumVals = Array.isArray(x.options) ? x.options : Array.isArray(x.enum) ? x.enum : Array.isArray(x.items?.enum) ? x.items.enum : [];
    const t = String(x.type ?? "").toLowerCase();
    const fmt = String(x.format ?? x.contentMediaType ?? x.widget ?? "").toLowerCase();
    let control = OC_PARAM_CONTROLS.includes(x.control) ? x.control : void 0;
    if (!control) {
      if (t === "array" && enumVals.length) control = "multi";
      else if (enumVals.length || x.mode === "select") control = "single";
      else if (t === "boolean") control = "switch";
      else if (t === "number" || t === "integer") control = "number";
      else if (/image|file|binary|uri-reference|video|audio/.test(fmt) || /image|file/.test(t)) control = "file";
      else if (t === "object" || t === "json") control = "json";
      else if (/textarea|multiline/.test(fmt) || x.multiline === true) control = "textarea";
      else control = "text";
    }
    const valueType = control === "single" || control === "multi" ? (enumVals.every((v) => typeof v === "number") && enumVals.length ? "number" : enumVals.every((v) => typeof v === "boolean") && enumVals.length ? "boolean" : "string") : void 0;
    const it = ocNormalizeParamItem({
      label: x.label ?? x.title ?? key, help: x.help ?? x.description, control, valueType,
      target: { in: ["header", "query"].includes(x.in) ? x.in : "body", path: key },
      options: enumVals.map((v) => v && typeof v === "object" ? v : { label: String(v), value: typeof v === "object" ? JSON.stringify(v) : String(v) }),
      default: Array.isArray(x.default) || x.default && typeof x.default === "object" && control !== "json" ? JSON.stringify(x.default) : x.default,
      min: x.min ?? x.minimum, max: x.max ?? x.maximum, step: x.step ?? x.multipleOf ?? (t === "integer" ? 1 : void 0), unit: x.unit,
      type: t === "integer" ? "integer" : void 0,
      required: x.required === true, quick: x.quick !== false,
      accept: x.accept ?? (fmt.includes("image") ? "image/*" : fmt.includes("video") ? "video/*" : fmt.includes("audio") ? "audio/*" : void 0)
    });
    return it && ocParamPathValid(it.target.in, it.target.path) ? it : null;
  };
  const decl = Array.isArray(m.arena_params) ? m.arena_params : Array.isArray(m.parameters) ? m.parameters : null;
  if (decl) for (const x of decl) push(fromDecl(x));
  const schema = !decl && m.parameters && typeof m.parameters === "object" && m.parameters.properties && typeof m.parameters.properties === "object" ? m.parameters : m.input_schema && typeof m.input_schema === "object" && m.input_schema.properties ? m.input_schema : null;
  if (schema) {
    const req = new Set(Array.isArray(schema.required) ? schema.required : []);
    for (const [k, v] of Object.entries(schema.properties)) push(fromDecl({ ...v, required: v?.required === true || req.has(k) }, k));
  }
  if (Array.isArray(m.supported_parameters)) {
    const chat = OC_PARAM_PRESETS.chat.items;
    const map = { temperature: "temperature", top_p: "top_p", max_tokens: "max_tokens", presence_penalty: "presence_penalty", frequency_penalty: "frequency_penalty", repetition_penalty: "repetition_penalty", stop: "stop", response_format: "response_format" };
    for (const p of m.supported_parameters) {
      const preset = chat.find((x) => x.target.path === map[p]);
      if (preset) push(ocNormalizeParamItem({ ...preset, quick: p === "temperature" || p === "max_tokens" }));
    }
  }
  return items;
}

// ---------------- 提供商编辑页（Webview）----------------
export const OC_PARAM_WEBVIEW_CSS = String.raw`
.pgwrap{margin-top:10px}
.pgbar{display:flex;align-items:center;gap:6px;font-weight:600}
.pgbar .oca{font-weight:400}
.pgg{border:1px solid var(--vscode-widget-border,rgba(128,128,128,.25));border-radius:6px;margin-top:6px;background:var(--vscode-editorWidget-background,transparent)}
.pgg.pgdrop,.pgi.pgdrop{outline:1px dashed var(--vscode-focusBorder,#3794ff);outline-offset:-1px}
.pggh{display:flex;align-items:center;gap:6px;padding:4px 6px;cursor:pointer;user-select:none}
.pggh .pggn{flex:1;min-width:0;background:transparent;border:1px solid transparent;padding:2px 4px;font-weight:600;color:inherit}
.pggh .pggn:hover,.pggh .pggn:focus{border-color:var(--vscode-input-border,rgba(128,128,128,.35));background:var(--vscode-input-background)}
.pggh .muted{font-size:11px;white-space:nowrap}
.pgib{background:transparent;border:0;color:var(--vscode-descriptionForeground);cursor:pointer;padding:2px 4px;border-radius:4px;font-size:12px;line-height:1}
.pgib:hover{background:var(--vscode-toolbar-hoverBackground,rgba(128,128,128,.2));color:var(--vscode-foreground)}
.pghandle{cursor:grab;color:var(--vscode-descriptionForeground);font-size:12px;letter-spacing:-2px;padding:0 2px;user-select:none}
.pgfd{display:inline-flex;width:14px;height:14px;transition:transform .12s}
.pgfd.c{transform:rotate(-90deg)}
.pgfd svg{width:14px;height:14px}
.pgis{display:flex;flex-direction:column;gap:0;padding:0 6px 6px}
.pgi{border-top:1px solid var(--vscode-widget-border,rgba(128,128,128,.18))}
.pgi:first-child{border-top:0}
.pgir{display:flex;align-items:center;gap:8px;padding:6px 2px;cursor:pointer;min-height:30px}
.pgir:hover{background:var(--vscode-list-hoverBackground,rgba(128,128,128,.08))}
.pgi.open>.pgir{background:var(--vscode-list-inactiveSelectionBackground,rgba(128,128,128,.12))}
.pgil{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.pgil b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pgit{font-size:11px;color:var(--vscode-descriptionForeground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pgbd{display:inline-block;font-size:10px;padding:0 5px;border-radius:8px;margin-left:4px;background:var(--vscode-badge-background);color:var(--vscode-badge-foreground);vertical-align:1px;font-weight:400}
.pgbd.req{background:var(--vscode-inputValidation-errorBackground,#5a1d1d);color:var(--vscode-errorForeground,#f88)}
.pgprev{flex:0 0 46%;max-width:46%;display:flex;align-items:center;gap:6px;justify-content:flex-end;cursor:default}
.pgprev select,.pgprev input:not([type=range]):not([type=checkbox]),.pgprev textarea{width:100%;min-width:0;box-sizing:border-box}
.pgprev textarea{resize:vertical;min-height:24px;height:24px;font-family:var(--vscode-editor-font-family,monospace);font-size:12px}
.pgprev input[type=range]{flex:1;min-width:0}
.pgprev .pgnum{min-width:44px;text-align:right;font-variant-numeric:tabular-nums;font-size:12px;white-space:nowrap}
.pgprev .pgstep{display:flex;align-items:center;gap:2px;width:100%}
.pgprev .pgstep input{text-align:center}
.pgchips{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end}
.pgchip{font-size:11px;padding:1px 7px;border-radius:10px;border:1px solid var(--vscode-input-border,rgba(128,128,128,.4));cursor:pointer;user-select:none;white-space:nowrap}
.pgchip.on{background:var(--vscode-button-background);color:var(--vscode-button-foreground);border-color:transparent}
.pgmono{font-family:var(--vscode-editor-font-family,monospace);font-size:12px}
.pgdet{padding:6px 4px 10px 22px;display:flex;flex-direction:column;gap:8px}
.pgdet .pgf{display:grid;grid-template-columns:88px minmax(0,1fr);gap:6px;align-items:center}
.pgdet .pgf>span:first-child{color:var(--vscode-descriptionForeground);font-size:12px}
.pgdet .pgf2{display:flex;gap:6px;align-items:center;min-width:0}
.pgdet .pgf2>*{min-width:0}
.pgdet input:not([type=checkbox]),.pgdet select,.pgdet textarea{width:100%;box-sizing:border-box}
.pgdet .pgf2 select{width:auto;flex:0 0 auto}
.pgdet .pgf2 input{flex:1}
.pgdet .pgsub{display:flex;flex-direction:column;gap:4px}
.pgdet .pgrow3{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 24px;gap:4px}
.pgdet .pgwhen{display:grid;grid-template-columns:minmax(0,1.2fr) 92px minmax(0,1fr) 24px;gap:4px}
.pgdet .pgchk{display:flex;gap:14px;flex-wrap:wrap}
.pgdet .pgchk label{display:flex;align-items:center;gap:4px;cursor:pointer}
.pgdet .pgfoot{display:flex;gap:6px;justify-content:flex-end}
.pgdet .pgerr{color:var(--vscode-errorForeground,#f14c4c);font-size:12px}
.pgaddi{padding:4px 2px 0;position:relative}
.pgmenuwrap{position:relative;display:inline-block}
.pgmenuwrap .ocmenu{min-width:160px}
.pgempty{padding:8px 4px;color:var(--vscode-descriptionForeground);font-size:12px}
`;

export const OC_PARAM_WEBVIEW_JS = "const PG_PRESETS=" + JSON.stringify(OC_PARAM_PRESETS) + ";\n" + String.raw`
// AllDe model-param-config-20261208: 参数配置（分组 + 卡片式配置项，点开编辑细节；预设、拖动排序、复制、显示条件、发送位置）
const PG_CONTROLS=[["single","单选"],["multi","多选"],["switch","开关"],["number","数字"],["text","文本"],["textarea","多行文本"],["json","JSON"],["file","图片 / 文件"]];
const PG_CTRL_NAME=Object.fromEntries(PG_CONTROLS);
const PG_IN_NAME={body:"请求体",header:"请求头",query:"URL 参数"};
const PG_VT=[["string","文本"],["number","数字"],["boolean","布尔"],["json","JSON"],["lines","按行拆成数组"]];
const PG_OPS=[["eq","等于"],["ne","不等于"],["in","属于（逗号分隔）"],["nin","不属于"],["set","已设置"],["unset","未设置"]];
const PG_BODY_RE=/^[A-Za-z_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*$/,PG_HEADER_RE=/^[A-Za-z0-9!#$%&'*+.^_|~-]{1,80}$/,PG_QUERY_RE=/^[A-Za-z0-9_.\-\[\]]{1,80}$/;
const PG_PROT_H=["content-type","content-length","accept","host","connection","transfer-encoding"];
let PGDRAG=null,PGFILE=0;
function pgRid(){return Math.random().toString(36).slice(2,10);}
function pgOpts(raw){const list=Array.isArray(raw)?raw:typeof raw==="string"&&raw.trim()?raw.split(/[,，\n]/):[];const out=[],seen=new Set();list.forEach(x=>{const o=x&&typeof x==="object"?{label:String(x.label??x.title??x.value??"").trim(),value:String(x.value??x.label??"").trim()}:{label:String(x??"").trim(),value:String(x??"").trim()};if(!o.label)o.label=o.value;if(!o.label||seen.has(o.label))return;seen.add(o.label);out.push(o);});return out;}
function pgNormItem(x){x=x||{};const options=pgOpts(x.options??x.items??x.enum);let control=PG_CTRL_NAME[x.control]?x.control:"";if(!control){if(x.mode==="select"||(x.mode!=="input"&&options.length))control="single";else if(x.type==="boolean")control="switch";else if(x.type==="number"||x.type==="integer")control="number";else control="text";}
const t=x.target&&typeof x.target==="object"?x.target:{};const it={id:String(x.id||"")||pgRid(),label:String(x.label??x.key??"").trim(),help:String(x.help??x.description??""),control,target:{in:["header","query"].includes(t.in)?t.in:"body",path:String(t.path??x.key??"")},valueType:x.valueType||(control==="number"?"number":control==="switch"?"boolean":control==="json"?"json":["number","boolean"].includes(x.type)?x.type:"string"),required:x.required===true,quick:x.quick!==false,when:Array.isArray(x.when)?x.when.map(c=>({ref:String(c.ref||""),op:c.op||"eq",value:String(c.value??"")})):[],default:x.default===undefined||x.default===null?"":String(x.default)};
it.options=options.length?options:(control==="single"||control==="multi"?[{label:"选项 1",value:""}]:[]);
it.min=x.min===undefined||x.min===null?"":String(x.min);it.max=x.max===undefined||x.max===null?"":String(x.max);it.step=x.step===undefined||x.step===null?"":String(x.step);it.unit=String(x.unit||"");it.numberStyle=x.numberStyle||(it.min!==""&&it.max!==""?"slider":"stepper");
it.onValue=x.onValue===undefined?"true":String(x.onValue);it.offValue=x.offValue===undefined?"false":String(x.offValue);it.accept=x.accept===undefined?"image/*":String(x.accept);it.fileAs=x.fileAs||"dataUrl";return it;}
function pgMigrate(m){if(!Array.isArray(m.paramGroups)||!m.paramGroups.length){const legacy=Array.isArray(m.paramOptions)?m.paramOptions:[];m.paramGroups=legacy.length?[{id:pgRid(),name:"配置",collapsed:false,items:legacy.map(pgNormItem)}]:[];}else m.paramGroups=m.paramGroups.map(g=>({id:g.id||pgRid(),name:String(g.name||"配置"),collapsed:g.collapsed===true,items:(g.items||[]).map(pgNormItem)}));delete m.paramOptions;}
function pgFromCap(list){return [{id:pgRid(),name:"接口参数",collapsed:false,items:(list||[]).map(pgNormItem)}];}
function pgAllItems(m){const out=[];(m.paramGroups||[]).forEach((g,gi)=>(g.items||[]).forEach((it,ii)=>out.push({g,gi,it,ii})));return out;}
function pgSummary(m){const a=pgAllItems(m).map(x=>x.it.label);return a.length?"配置 "+a.slice(0,6).join(" / ")+(a.length>6?" 等 "+a.length+" 项":""):"";}
function pgPathOk(where,p){if(!p)return false;if(where==="header")return PG_HEADER_RE.test(p)&&!PG_PROT_H.includes(p.toLowerCase());if(where==="query")return PG_QUERY_RE.test(p);return PG_BODY_RE.test(p);}
function pgCheck(m){const seen=new Set();for(const {it} of pgAllItems(m)){const l=String(it.label||"").trim();if(!l)return "有配置项没填显示名";if(seen.has(l))return "配置项「"+l+"」重复";seen.add(l);const p=String(it.target.path||"").trim();
if(!pgPathOk(it.target.in,p))return "配置项「"+l+"」的发送字段不对："+(it.target.in==="header"?"请求头名只能是字母、数字和 - _ 等，不能是 Content-Type 等保留头":it.target.in==="query"?"URL 参数名只能是字母、数字和 _ . - [ ]":"请求体字段只能是字母、数字、_ -，嵌套用点，例如 video.ratio");
if((it.control==="single"||it.control==="multi")&&!pgOpts(it.options).filter(o=>o.value!=="").length)return "配置项「"+l+"」至少要有一个选项（参数值不能都为空）";
if(it.control==="number"){const a=it.min===""?NaN:Number(it.min),b=it.max===""?NaN:Number(it.max);if((it.min!==""&&!isFinite(a))||(it.max!==""&&!isFinite(b)))return "配置项「"+l+"」的最小值 / 最大值不是数字";if(isFinite(a)&&isFinite(b)&&a>b)return "配置项「"+l+"」的最小值大于最大值";if(it.step!==""&&!(Number(it.step)>0))return "配置项「"+l+"」的步长要大于 0";if(it.default!==""&&!isFinite(Number(it.default)))return "配置项「"+l+"」的默认值不是数字";}
if((it.control==="json"||it.valueType==="json")&&it.default!==""&&it.control!=="single"&&it.control!=="multi"){try{JSON.parse(it.default);}catch{return "配置项「"+l+"」的默认值不是合法 JSON";}}
for(const c of it.when||[]){if(c.ref!=="reasoning"&&!pgAllItems(m).some(x=>x.it.id===c.ref))return "配置项「"+l+"」的显示条件引用了不存在的配置项";}}return "";}
function pgExport(m){return (m.paramGroups||[]).map(g=>({id:g.id,name:String(g.name||"配置").trim()||"配置",collapsed:!!g.collapsed,items:(g.items||[]).map(it=>{const o={id:it.id,label:String(it.label||"").trim(),help:String(it.help||"").trim(),control:it.control,target:{in:it.target.in,path:String(it.target.path||"").trim()},valueType:it.valueType,required:!!it.required,quick:!!it.quick,when:(it.when||[]).filter(c=>c.ref),default:String(it.default??"")};
if(it.control==="single"||it.control==="multi")o.options=pgOpts(it.options).filter(x=>x.value!==""||it.control==="single");
if(it.control==="number"){o.min=it.min===""?undefined:Number(it.min);o.max=it.max===""?undefined:Number(it.max);o.step=it.step===""?undefined:Number(it.step);o.unit=it.unit;o.numberStyle=it.numberStyle;}
if(it.control==="switch"){o.onValue=it.onValue;o.offValue=it.offValue;}if(it.control==="file"){o.accept=it.accept;o.fileAs=it.fileAs;}return o;})}));}
function pgSel(name,cur,list){return '<select '+name+'>'+list.map(x=>'<option value="'+esc(x[0])+'"'+(String(cur)===String(x[0])?' selected':'')+'>'+esc(x[1])+'</option>').join('')+'</select>';}
function pgMulti(it){try{const v=JSON.parse(it.default||"[]");return Array.isArray(v)?v.map(String):[];}catch{return [];}}
// 卡片右侧的预览控件：直接改它 = 改默认值
function pgPreview(it,ref){const d=it.default??"";switch(it.control){
case "single":return '<select data-pgdef="'+ref+'"><option value="">（不设默认）</option>'+pgOpts(it.options).map(o=>'<option value="'+esc(o.value)+'"'+(o.value===d&&d!==""?' selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select>';
case "multi":{const on=pgMulti(it);return '<div class="pgchips">'+pgOpts(it.options).filter(o=>o.value!=="").map(o=>'<span class="pgchip'+(on.includes(o.value)?' on':'')+'" data-pgchip="'+ref+'" data-v="'+esc(o.value)+'">'+esc(o.label)+'</span>').join('')+'</div>';}
case "switch":return '<label class="sw" title="默认开 / 关"><input type="checkbox" data-pgdefsw="'+ref+'"'+(d==="true"?' checked':'')+'><span></span></label>';
case "number":{const u=it.unit?'<span class="pgnum">'+esc(it.unit)+'</span>':'';if(it.numberStyle==="slider"&&it.min!==""&&it.max!=="")return '<input type="range" data-pgdef="'+ref+'" min="'+esc(it.min)+'" max="'+esc(it.max)+'" step="'+esc(it.step||"any")+'" value="'+esc(d===""?it.min:d)+'"><span class="pgnum" data-pgnum="'+ref+'">'+(d===""?"未设置":esc(d)+esc(it.unit||""))+'</span>'+(d!==""?'<button class="pgib" data-pgclr="'+ref+'" title="清除默认值（不发送）">✕</button>':'');
return '<div class="pgstep"><button class="pgib" data-pgstep="'+ref+'" data-d="-1">－</button><input type="number" data-pgdef="'+ref+'" placeholder="未设置" '+(it.min!==""?'min="'+esc(it.min)+'" ':'')+(it.max!==""?'max="'+esc(it.max)+'" ':'')+'step="'+esc(it.step||"any")+'" value="'+esc(d)+'"><button class="pgib" data-pgstep="'+ref+'" data-d="1">＋</button>'+u+'</div>';}
case "textarea":return '<textarea data-pgdef="'+ref+'" placeholder="默认值（可留空）">'+esc(d)+'</textarea>';
case "json":return '<input class="pgmono" data-pgdef="'+ref+'" placeholder="{ } 默认 JSON（可留空）" value="'+esc(d)+'">';
case "file":return '<input data-pgdef="'+ref+'" placeholder="本地路径或网址（可留空）" value="'+esc(d)+'"><button class="pgib" data-pgfile="'+ref+'" title="选择文件">📁</button>';
default:return '<input data-pgdef="'+ref+'" placeholder="默认值（可留空）" value="'+esc(d)+'">';}}
function pgItemMeta(it){const p=String(it.target.path||"").trim();return esc(PG_CTRL_NAME[it.control]||it.control)+' · '+esc(PG_IN_NAME[it.target.in])+' '+(p?esc(p):'<span class="pgerr">未填字段</span>')+(it.when&&it.when.length?' · 有显示条件':'');}
function pgRefOpts(m,it){const list=[["reasoning","推理档位"]];pgAllItems(m).forEach(x=>{if(x.it.id!==it.id)list.push([x.it.id,x.it.label||"（未命名）"]);});return list;}
function pgDetail(m,it,ref){const c=it.control;let h='<div class="pgdet">';
h+='<div class="pgf"><span>显示名</span><input data-pgf="label" data-r="'+ref+'" value="'+esc(it.label)+'" placeholder="例如 时长"></div>';
h+='<div class="pgf"><span>说明提示</span><input data-pgf="help" data-r="'+ref+'" value="'+esc(it.help||"")+'" placeholder="鼠标停在这一项上时显示（可留空）"></div>';
h+='<div class="pgf"><span>控件类型</span>'+pgSel('data-pgf="control" data-r="'+ref+'"',c,PG_CONTROLS)+'</div>';
h+='<div class="pgf"><span>发送位置</span><div class="pgf2">'+pgSel('data-pgf="in" data-r="'+ref+'"',it.target.in,[["body","请求体"],["header","请求头"],["query","URL 参数"]])+'<input class="pgmono" data-pgf="path" data-r="'+ref+'" value="'+esc(it.target.path)+'" placeholder="'+(it.target.in==="header"?"例如 X-Video-Quality":it.target.in==="query"?"例如 duration":"例如 duration 或 video.ratio（点号 = 嵌套）")+'"></div></div>';
if(c==="single"||c==="multi"||c==="text"||c==="textarea")h+='<div class="pgf"><span>发送类型</span>'+pgSel('data-pgf="valueType" data-r="'+ref+'"',it.valueType,c==="textarea"||c==="text"?PG_VT:PG_VT.filter(x=>x[0]!=="lines"))+'</div>';
if(c==="single"||c==="multi"){h+='<div class="pgf"><span>选项</span><div class="pgsub"><div class="pgrow3 och"><span>显示名</span><span>参数值</span><span></span></div>';pgOpts(it.options).forEach((o,k)=>{h+='<div class="pgrow3"><input data-pgo="'+ref+':'+k+':label" value="'+esc(o.label)+'" placeholder="名称"><input class="pgmono" data-pgo="'+ref+':'+k+':value" value="'+esc(o.value)+'" placeholder="参数值"><button class="pgib" data-pgodel="'+ref+':'+k+'" title="删除">✕</button></div>';});h+='<div><button class="oca" data-pgoadd="'+ref+'">＋ 添加选项</button></div></div></div>';}
if(c==="number"){h+='<div class="pgf"><span>样式</span>'+pgSel('data-pgf="numberStyle" data-r="'+ref+'"',it.numberStyle,[["slider","滑块（需要最小值和最大值）"],["stepper","步进"]])+'</div>';
h+='<div class="pgf"><span>范围</span><div class="pgf2"><input data-pgf="min" data-r="'+ref+'" value="'+esc(it.min)+'" placeholder="最小值"><input data-pgf="max" data-r="'+ref+'" value="'+esc(it.max)+'" placeholder="最大值"><input data-pgf="step" data-r="'+ref+'" value="'+esc(it.step)+'" placeholder="步长"><input data-pgf="unit" data-r="'+ref+'" value="'+esc(it.unit)+'" placeholder="单位，如 秒"></div></div>';}
if(c==="switch")h+='<div class="pgf"><span>发送的值</span><div class="pgf2"><input class="pgmono" data-pgf="onValue" data-r="'+ref+'" value="'+esc(it.onValue)+'" placeholder="开时（默认 true）"><input class="pgmono" data-pgf="offValue" data-r="'+ref+'" value="'+esc(it.offValue)+'" placeholder="关时（留空 = 不发送）"></div></div>';
if(c==="file")h+='<div class="pgf"><span>文件</span><div class="pgf2"><input data-pgf="accept" data-r="'+ref+'" value="'+esc(it.accept)+'" placeholder="类型，如 image/*">'+pgSel('data-pgf="fileAs" data-r="'+ref+'"',it.fileAs,[["dataUrl","转成 data URL"],["base64","转成 base64"],["path","原样发送路径 / 网址"]])+'</div></div>';
h+='<div class="pgf"><span>选项</span><div class="pgchk"><label><input type="checkbox" data-pgf="required" data-r="'+ref+'"'+(it.required?' checked':'')+'>必填</label><label title="在对话框模型旁边的配置菜单里显示，可随时修改；不勾选时只发送默认值"><input type="checkbox" data-pgf="quick" data-r="'+ref+'"'+(it.quick?' checked':'')+'>显示在聊天框快捷栏</label></div></div>';
const refs=pgRefOpts(m,it);h+='<div class="pgf"><span>显示条件</span><div class="pgsub">';(it.when||[]).forEach((w,k)=>{h+='<div class="pgwhen">'+pgSel('data-pgw="'+ref+':'+k+':ref"',w.ref,refs)+pgSel('data-pgw="'+ref+':'+k+':op"',w.op,PG_OPS)+(w.op==="set"||w.op==="unset"?'<span></span>':'<input data-pgw="'+ref+':'+k+':value" value="'+esc(w.value)+'" placeholder="'+(w.ref==="reasoning"?"档位显示名或参数值，如 high":"值，多个用逗号")+'">')+'<button class="pgib" data-pgwdel="'+ref+':'+k+'" title="删除条件">✕</button></div>';});
h+='<div><button class="oca" data-pgwadd="'+ref+'">＋ 添加条件</button>'+(it.when&&it.when.length?' <span class="muted">全部满足时才显示和发送</span>':' <span class="muted">没有条件 = 一直显示</span>')+'</div></div></div>';
h+='<div class="pgfoot"><button class="oca" data-pgidup="'+ref+'">复制此项</button><button class="oca" data-pgidel="'+ref+'">删除此项</button><button class="oca" data-pgiopen="'+ref+'">收起</button></div>';return h+'</div>';}
function pgItemCard(m,it,gi,ii){const ref=gi+':'+ii;const open=m._pgOpen===it.id;return '<div class="pgi'+(open?' open':'')+'" data-pgi="'+ref+'"><div class="pgir" data-pgiopen="'+ref+'" title="'+esc(it.help||"点击编辑这一项")+'"><span class="pghandle" draggable="true" data-pgdrag="i:'+ref+'" title="拖动排序">⋮⋮</span><span class="pgil"><b>'+esc(it.label||"（未命名）")+(it.required?'<span class="pgbd req">必填</span>':'')+(it.quick?'<span class="pgbd">快捷栏</span>':'')+'</b><span class="pgit">'+pgItemMeta(it)+'</span></span><span class="pgprev">'+pgPreview(it,ref)+'</span></div>'+(open?pgDetail(m,it,ref):'')+'</div>';}
function pgEditor(m,i){const gs=m.paramGroups||(m.paramGroups=[]);let h='<div class="pgwrap"><div class="row msec pgbar"><span class="grow">参数配置</span><span class="pgmenuwrap"><button class="oca" data-pgpre>套用预设 ▾</button></span><button class="oca" data-pgadd>＋ 新建分组</button></div>';
if(!gs.length)h+='<div class="pgempty">还没有配置。套用一个预设（视频 / 图片 / 音频 / 对话），或新建分组后逐项添加；导入模型时会按接口声明的参数自动生成。</div>';
gs.forEach((g,gi)=>{h+='<div class="pgg" data-pgg="'+gi+'"><div class="pggh" data-pgfold="'+gi+'"><span class="pghandle" draggable="true" data-pgdrag="g:'+gi+'" title="拖动排序">⋮⋮</span><span class="pgfd'+(g.collapsed?' c':'')+'">'+P_FOLD_SVG+'</span><input class="pggn" data-pggn="'+gi+'" value="'+esc(g.name)+'" title="分组名（可改）"><span class="muted">'+(g.items||[]).length+' 项</span><button class="pgib" data-pggdup="'+gi+'" title="复制分组">⧉</button><button class="pgib" data-pggdel="'+gi+'" title="删除分组">✕</button></div>';
if(!g.collapsed){h+='<div class="pgis">';(g.items||[]).forEach((it,ii)=>{h+=pgItemCard(m,it,gi,ii);});h+='<div class="pgaddi"><span class="pgmenuwrap"><button class="oca" data-pgiadd="'+gi+'">＋ 添加配置项 ▾</button></span></div></div>';}h+='</div>';});
return h+'</div>';}
function pgRef(s){const a=String(s).split(":");return {gi:+a[0],ii:+a[1],k:a[2]===undefined?undefined:+a[2],f:a[3]};}
function pgItem(m,ref){const r=pgRef(ref);const g=(m.paramGroups||[])[r.gi];return g&&g.items[r.ii];}
function pgModel(t){const row=t.closest&&t.closest("[data-mi]");return row?PE[+row.dataset.mi]:null;}
function pgMenu(btn,items){pCloseMenu();const el=document.createElement("div");el.className="ocmenu";el.innerHTML=items.map(x=>'<div class="ocmi" '+x[0]+'>'+esc(x[1])+'</div>').join('');btn.parentElement.appendChild(el);}
function pgCopyItem(m,it){const c=JSON.parse(JSON.stringify(it));c.id=pgRid();const labels=new Set(pgAllItems(m).map(x=>x.it.label));let l=c.label+" 副本",k=2;while(labels.has(l))l=c.label+" 副本 "+(k++);c.label=l;return c;}
function pgNewItem(m,control){const it=pgNormItem({label:pNewLabel(pgAllItems(m).map(x=>x.it),PG_CTRL_NAME[control]||"新配置项"),control,quick:true});if(control==="single"||control==="multi")it.options=[{label:"选项 1",value:"a"},{label:"选项 2",value:"b"}];if(control==="number"){it.min="0";it.max="100";it.step="1";it.numberStyle="slider";}return it;}
function pgApplyPreset(m,key){const p=PG_PRESETS[key];if(!p)return;const have=new Set(pgAllItems(m).map(x=>x.it.label));const names=new Set((m.paramGroups||[]).map(g=>g.name));let name=p.name,k=2;while(names.has(name))name=p.name+" "+(k++);const items=p.items.map(pgNormItem).map(it=>{let l=it.label,j=2;while(have.has(l))l=it.label+" "+(j++);have.add(l);it.label=l;return it;});m.paramGroups=m.paramGroups||[];m.paramGroups.push({id:pgRid(),name,collapsed:false,items});toast("已套用「"+p.name+"」预设："+items.length+" 项");}
const PGL=$("fModelList");
PGL.addEventListener("input",e=>{const t=e.target;const m=pgModel(t);if(!m)return;const ds=t.dataset;
if(ds.pggn!==undefined){m.auto=false;m.paramGroups[+ds.pggn].name=t.value;return;}
if(ds.pgdef!==undefined){m.auto=false;const it=pgItem(m,ds.pgdef);it.default=t.value;if(t.type==="range"){const n=PGL.querySelector('[data-pgnum="'+ds.pgdef+'"]');if(n)n.textContent=t.value+(it.unit||"");}return;}
if(ds.pgf!==undefined&&t.type!=="checkbox"&&t.tagName!=="SELECT"){m.auto=false;const it=pgItem(m,ds.r);const f=ds.pgf;if(f==="path")it.target.path=t.value;else it[f]=t.value;if(f==="label"){const b=t.closest(".pgi")&&t.closest(".pgi").querySelector(".pgil b");if(b&&b.firstChild)b.firstChild.textContent=t.value||"（未命名）";}if(f==="path"){const s=t.closest(".pgi")&&t.closest(".pgi").querySelector(".pgit");if(s)s.innerHTML=pgItemMeta(it);}return;}
if(ds.pgo!==undefined){m.auto=false;const r=pgRef(ds.pgo);const it=m.paramGroups[r.gi].items[r.ii];it.options=pgOpts(it.options);if(it.options[r.k])it.options[r.k][r.f]=t.value;return;}
if(ds.pgw!==undefined&&t.tagName!=="SELECT"){m.auto=false;const r=pgRef(ds.pgw);m.paramGroups[r.gi].items[r.ii].when[r.k][r.f]=t.value;return;}});
PGL.addEventListener("change",e=>{const t=e.target;const m=pgModel(t);if(!m)return;const ds=t.dataset;
if(ds.pgdef!==undefined){m.auto=false;const it=pgItem(m,ds.pgdef);it.default=t.value;if(it.control==="number"&&t.type==="number"&&t.value!==""){let n=Number(t.value);if(it.min!=="")n=Math.max(Number(it.min),n);if(it.max!=="")n=Math.min(Number(it.max),n);it.default=String(n);}return renderModels();}
if(ds.pgdefsw!==undefined){m.auto=false;pgItem(m,ds.pgdefsw).default=t.checked?"true":"false";return;}
if(ds.pgf!==undefined&&(t.type==="checkbox"||t.tagName==="SELECT")){m.auto=false;const it=pgItem(m,ds.r);const f=ds.pgf;
if(t.type==="checkbox")it[f]=t.checked;else if(f==="in")it.target.in=t.value;else if(f==="control"){const old=it.control;it.control=t.value;if((t.value==="single"||t.value==="multi")&&!pgOpts(it.options).length)it.options=[{label:"选项 1",value:"a"}];if(t.value==="number"){it.valueType="number";if(it.min===""&&it.max===""){it.min="0";it.max="100";it.step="1";it.numberStyle="slider";}}else if(t.value==="switch")it.valueType="boolean";else if(t.value==="json")it.valueType="json";else if(old==="number"||old==="switch"||old==="json")it.valueType="string";if(old!==t.value)it.default="";}else it[f]=t.value;return renderModels();}
if(ds.pgw!==undefined&&t.tagName==="SELECT"){m.auto=false;const r=pgRef(ds.pgw);m.paramGroups[r.gi].items[r.ii].when[r.k][r.f]=t.value;return renderModels();}
if(ds.pgf!==undefined||ds.pgo!==undefined)return renderModels();});
PGL.addEventListener("click",e=>{const t=e.target;const m=pgModel(t);if(!m)return;
const b=t.closest&&t.closest("[data-pgpre],[data-pgpreset],[data-pgadd],[data-pggdup],[data-pggdel],[data-pgiadd],[data-pgnewc],[data-pgidup],[data-pgidel],[data-pgoadd],[data-pgodel],[data-pgwadd],[data-pgwdel],[data-pgchip],[data-pgstep],[data-pgclr],[data-pgfile]");
if(b){const ds=b.dataset;e.stopPropagation();
if(ds.pgpre!==undefined){if(b.parentElement.querySelector(".ocmenu"))return pCloseMenu();return pgMenu(b,Object.keys(PG_PRESETS).map(k=>['data-pgpreset="'+k+'"',PG_PRESETS[k].name+"："+PG_PRESETS[k].items.map(x=>x.label).join("、")]));}
if(ds.pgpreset!==undefined){m.auto=false;pCloseMenu();pgApplyPreset(m,ds.pgpreset);return renderModels();}
if(ds.pgadd!==undefined){m.auto=false;m.paramGroups=m.paramGroups||[];const names=new Set(m.paramGroups.map(g=>g.name));let n="新分组",k=2;while(names.has(n))n="新分组 "+(k++);m.paramGroups.push({id:pgRid(),name:n,collapsed:false,items:[]});return renderModels();}
if(ds.pggdup!==undefined){m.auto=false;const g=m.paramGroups[+ds.pggdup];const c={id:pgRid(),name:g.name+" 副本",collapsed:false,items:[]};g.items.forEach(it=>c.items.push(pgCopyItem({paramGroups:[...m.paramGroups,c]},it)));m.paramGroups.splice(+ds.pggdup+1,0,c);return renderModels();}
if(ds.pggdel!==undefined){const g=m.paramGroups[+ds.pggdel];if(g.items.length&&b.dataset.armed!=="1"){b.dataset.armed="1";b.textContent="确认删除 "+g.items.length+" 项？";b.title="再点一次删除整个分组";setTimeout(()=>{if(b.isConnected){b.dataset.armed="";b.textContent="✕";b.title="删除分组";}},3000);return;}m.auto=false;m.paramGroups.splice(+ds.pggdel,1);return renderModels();}
if(ds.pgiadd!==undefined){if(b.parentElement.querySelector(".ocmenu"))return pCloseMenu();return pgMenu(b,PG_CONTROLS.map(x=>['data-pgnewc="'+x[0]+'" data-g="'+ds.pgiadd+'"',x[1]]));}
if(ds.pgnewc!==undefined){m.auto=false;pCloseMenu();const it=pgNewItem(m,ds.pgnewc);m.paramGroups[+ds.g].items.push(it);m._pgOpen=it.id;return renderModels();}
if(ds.pgidup!==undefined){m.auto=false;const r=pgRef(ds.pgidup);const g=m.paramGroups[r.gi];const c=pgCopyItem(m,g.items[r.ii]);g.items.splice(r.ii+1,0,c);m._pgOpen=c.id;return renderModels();}
if(ds.pgidel!==undefined){m.auto=false;const r=pgRef(ds.pgidel);const id=m.paramGroups[r.gi].items[r.ii].id;m.paramGroups[r.gi].items.splice(r.ii,1);pgAllItems(m).forEach(x=>{x.it.when=(x.it.when||[]).filter(c=>c.ref!==id);});return renderModels();}
if(ds.pgoadd!==undefined){m.auto=false;const it=pgItem(m,ds.pgoadd);it.options=pgOpts(it.options);it.options.push({label:pNewLabel(it.options,"选项 "+(it.options.length+1)),value:""});return renderModels();}
if(ds.pgodel!==undefined){m.auto=false;const r=pgRef(ds.pgodel);const it=m.paramGroups[r.gi].items[r.ii];it.options=pgOpts(it.options);it.options.splice(r.k,1);return renderModels();}
if(ds.pgwadd!==undefined){m.auto=false;const it=pgItem(m,ds.pgwadd);it.when=it.when||[];const other=pgAllItems(m).find(x=>x.it.id!==it.id);it.when.push({ref:"reasoning",op:"eq",value:""});return renderModels();}
if(ds.pgwdel!==undefined){m.auto=false;const r=pgRef(ds.pgwdel);m.paramGroups[r.gi].items[r.ii].when.splice(r.k,1);return renderModels();}
if(ds.pgchip!==undefined){m.auto=false;const it=pgItem(m,ds.pgchip);const on=pgMulti(it);const v=ds.v;const i=on.indexOf(v);if(i>=0)on.splice(i,1);else on.push(v);it.default=on.length?JSON.stringify(pgOpts(it.options).map(o=>o.value).filter(x=>on.includes(x))):"";return renderModels();}
if(ds.pgstep!==undefined){m.auto=false;const it=pgItem(m,ds.pgstep);const st=Number(it.step)||1;let n=(it.default===""?(it.min!==""?Number(it.min):0):Number(it.default))+st*Number(ds.d);if(it.min!=="")n=Math.max(Number(it.min),n);if(it.max!=="")n=Math.min(Number(it.max),n);it.default=String(Math.round(n*1e6)/1e6);return renderModels();}
if(ds.pgclr!==undefined){m.auto=false;pgItem(m,ds.pgclr).default="";return renderModels();}
if(ds.pgfile!==undefined){const tok="f"+(++PGFILE);window.__pgFileWait={tok,m,ref:ds.pgfile};vs.postMessage({type:"pgPickFile",token:tok,accept:pgItem(m,ds.pgfile).accept||""});return;}
return;}
if(t.closest&&t.closest(".pgprev,.pgdet,input,select,textarea,label,.ocmenu"))return;
const f=t.closest&&t.closest("[data-pgfold]");if(f){m.paramGroups[+f.dataset.pgfold].collapsed=!m.paramGroups[+f.dataset.pgfold].collapsed;return renderModels();}
const o=t.closest&&t.closest("[data-pgiopen]");if(o){const it=pgItem(m,o.dataset.pgiopen);m._pgOpen=m._pgOpen===it.id?null:it.id;return renderModels();}});
// 详情区里的「收起」按钮也带 data-pgiopen，但在 .pgdet 内被上面跳过，这里单独处理
PGL.addEventListener("click",e=>{const t=e.target;const b=t.closest&&t.closest(".pgfoot [data-pgiopen]");if(!b)return;const m=pgModel(b);if(!m)return;m._pgOpen=null;renderModels();});
window.addEventListener("message",e=>{const d=e.data;if(!d||d.type!=="pgFile")return;const w=window.__pgFileWait;if(!w||w.tok!==d.token)return;window.__pgFileWait=null;if(!d.path)return;const it=pgItem(w.m,w.ref);if(!it)return;w.m.auto=false;it.default=d.path;renderModels();});
// 拖动排序：分组拖到分组上；配置项拖到配置项上（可跨分组）或拖到分组标题上（放到该组末尾）
PGL.addEventListener("dragstart",e=>{const h=e.target.closest&&e.target.closest("[data-pgdrag]");if(!h)return;const row=h.closest("[data-mi]");PGDRAG={mi:+row.dataset.mi,kind:h.dataset.pgdrag[0],ref:h.dataset.pgdrag.slice(2)};try{e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","pg");const card=h.closest(PGDRAG.kind==="g"?".pgg":".pgi");if(card)e.dataTransfer.setDragImage(card,10,10);}catch{}});
function pgDropTarget(t){if(!PGDRAG)return null;const row=t.closest&&t.closest("[data-mi]");if(!row||+row.dataset.mi!==PGDRAG.mi)return null;if(PGDRAG.kind==="g")return t.closest(".pgg");return t.closest(".pgi")||t.closest(".pggh");}
PGL.addEventListener("dragover",e=>{const el=pgDropTarget(e.target);if(!el)return;e.preventDefault();PGL.querySelectorAll(".pgdrop").forEach(x=>x!==el&&x.classList.remove("pgdrop"));(el.classList.contains("pggh")?el.parentElement:el).classList.add("pgdrop");});
PGL.addEventListener("dragleave",e=>{const el=e.target.closest&&e.target.closest(".pgdrop");if(el&&!el.contains(e.relatedTarget))el.classList.remove("pgdrop");});
PGL.addEventListener("dragend",()=>{PGDRAG=null;PGL.querySelectorAll(".pgdrop").forEach(x=>x.classList.remove("pgdrop"));});
PGL.addEventListener("drop",e=>{const el=pgDropTarget(e.target);const d=PGDRAG;PGDRAG=null;PGL.querySelectorAll(".pgdrop").forEach(x=>x.classList.remove("pgdrop"));if(!el||!d)return;e.preventDefault();const m=PE[d.mi];m.auto=false;
if(d.kind==="g"){const from=+d.ref,to=+el.dataset.pgg;if(from===to)return;const [g]=m.paramGroups.splice(from,1);m.paramGroups.splice(to,0,g);return renderModels();}
const s=pgRef(d.ref);const [it]=m.paramGroups[s.gi].items.splice(s.ii,1);
if(el.classList.contains("pggh")){m.paramGroups[+el.dataset.pgfold].items.push(it);return renderModels();}
const r=pgRef(el.dataset.pgi);let ii=r.ii;if(r.gi===s.gi&&s.ii<r.ii)ii=r.ii;m.paramGroups[r.gi].items.splice(ii,0,it);renderModels();});
`;
