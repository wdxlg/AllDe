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
.ocpb2 .ocqc{max-width:96px}
.ocqh{flex:none;cursor:grab;color:var(--vscode-descriptionForeground);font-size:11px;letter-spacing:-2px;opacity:.55;padding:0 1px;user-select:none}
.ochd:hover .ocqh{opacity:1}
.msec.ocqdrop{outline:1px dashed var(--vscode-focusBorder);outline-offset:2px}
.ocqb{flex:none;background:transparent;border:0;color:var(--vscode-descriptionForeground);cursor:pointer;width:22px;height:22px;border-radius:3px;font-size:12px}
.ocqb:hover{background:var(--vscode-toolbar-hoverBackground,rgba(128,128,128,.2));color:var(--vscode-foreground)}
.ocqx{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.ocqx label{display:flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap}
.ocqx input[type=checkbox]{margin:0}
.ocqm{display:grid;grid-template-columns:minmax(0,1fr) auto auto minmax(0,1fr);gap:6px;align-items:center}
.ocqm select,.ocqm input{width:100%;min-width:0;box-sizing:border-box;margin:0}
.ocqm .och{white-space:nowrap}
.ocqa{display:flex;gap:6px;position:relative}
.ocqa .ocmenu{left:auto}
`;

export const OC_PARAM_WEBVIEW_JS = "const PG_PRESETS=" + JSON.stringify(OC_PARAM_PRESETS) + ";\n" + String.raw`
// AllDe model-param-config-20261208: 配置段（和推理等级 / 额外配置同一风格）：标题行 = 名称、控件、发送位置、参数名；内容按控件变化；必填 / 快捷栏 / 说明 / 条件收在「更多」里
const PG_CONTROLS=[["single","单选"],["multi","多选"],["switch","开关"],["number","数字"],["text","文本"],["textarea","多行文本"],["json","JSON"],["file","图片/文件"]];
const PG_CTRL_NAME=Object.fromEntries(PG_CONTROLS);
const PG_IN=[["body","请求体"],["header","请求头"],["query","URL 参数"]];
const PG_VT=[["string","文本"],["number","数字"],["boolean","布尔"],["json","JSON"],["lines","按行拆成数组"]];
const PG_OPS=[["eq","等于"],["ne","不等于"],["in","属于"],["nin","不属于"]];
const PG_BODY_RE=/^[A-Za-z_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*$/,PG_HEADER_RE=/^[A-Za-z0-9!#$%&'*+.^_|~-]{1,80}$/,PG_QUERY_RE=/^[A-Za-z0-9_.\-\[\]]{1,80}$/;
const PG_PROT_H=["content-type","content-length","accept","host","connection","transfer-encoding"];
let PGDRAG=null;
function pgRid(){return Math.random().toString(36).slice(2,10);}
function pgOpts(raw){const list=Array.isArray(raw)?raw:typeof raw==="string"&&raw.trim()?raw.split(/[,，\n]/):[];const out=[];list.forEach(x=>{const o=x&&typeof x==="object"?{label:String(x.label??x.title??x.value??""),value:String(x.value??x.label??"")}:{label:String(x??"").trim(),value:String(x??"").trim()};out.push(o);});return out;}
function pgNormItem(x){x=x||{};const options=pgOpts(x.options??x.items??x.enum).filter(o=>o.label||o.value);let control=PG_CTRL_NAME[x.control]?x.control:"";if(!control){if(x.mode==="select"||(x.mode!=="input"&&options.length))control="single";else if(x.type==="boolean")control="switch";else if(x.type==="number"||x.type==="integer")control="number";else control="text";}
const t=x.target&&typeof x.target==="object"?x.target:{};const it={id:String(x.id||"")||pgRid(),label:String(x.label??x.key??"").trim(),help:String(x.help??x.description??""),control,target:{in:["header","query"].includes(t.in)?t.in:"body",path:String(t.path??x.key??"")},valueType:x.valueType||(control==="number"?"number":control==="switch"?"boolean":control==="json"?"json":["number","boolean"].includes(x.type)?x.type:"string"),required:x.required===true,quick:x.quick!==false,when:Array.isArray(x.when)?x.when.map(c=>({ref:String(c.ref||""),op:c.op||"eq",value:String(c.value??"")})):[],default:x.default===undefined||x.default===null?"":String(x.default)};
it.options=options;it.min=x.min===undefined||x.min===null?"":String(x.min);it.max=x.max===undefined||x.max===null?"":String(x.max);it.step=x.step===undefined||x.step===null?"":String(x.step);it.unit=String(x.unit||"");it.numberStyle=x.numberStyle||"";
it.onValue=x.onValue===undefined?"true":String(x.onValue);it.offValue=x.offValue===undefined?"false":String(x.offValue);it.accept=x.accept===undefined?"image/*":String(x.accept);it.fileAs=x.fileAs||"dataUrl";return it;}
// 编辑时用一个平铺列表；模型的 paramGroups 被整体换掉（套用官方能力、清空）时重新读取
function pgList(m){if(m._pgSrc!==m.paramGroups||!m.paramItems){m._pgSrc=m.paramGroups;m.paramItems=(m.paramGroups||[]).flatMap(g=>(g&&g.items)||[]).map(pgNormItem);}return m.paramItems;}
function pgMigrate(m){if((!Array.isArray(m.paramGroups)||!m.paramGroups.length)&&Array.isArray(m.paramOptions)&&m.paramOptions.length)m.paramGroups=[{name:"配置",items:m.paramOptions}];delete m.paramOptions;m.paramItems=null;pgList(m);}
function pgFromCap(list){return [{id:pgRid(),name:"配置",items:(list||[]).map(pgNormItem)}];}
function pgSummary(m){const a=pgList(m).map(x=>x.label);return a.length?"配置 "+a.join(" / "):"";}
function pgPathOk(where,p){if(!p)return false;if(where==="header")return PG_HEADER_RE.test(p)&&!PG_PROT_H.includes(p.toLowerCase());if(where==="query")return PG_QUERY_RE.test(p);return PG_BODY_RE.test(p);}
function pgCheck(m){const seen=new Set(),list=pgList(m);for(const it of list){const l=String(it.label||"").trim();if(!l)return "有配置没填配置名";if(seen.has(l))return "配置「"+l+"」重复";seen.add(l);const p=String(it.target.path||"").trim();
if(!pgPathOk(it.target.in,p))return "配置「"+l+"」的参数名不对"+(it.target.in==="header"?"：请求头名只能是字母、数字和 - _，不能是 Content-Type 等":it.target.in==="query"?"：只能是字母、数字和 _ . - [ ]":"：只能是字母、数字和 _ -，嵌套用点，例如 duration 或 video.ratio");
if((it.control==="single"||it.control==="multi")&&!it.options.some(o=>String(o.value).trim()))return "配置「"+l+"」至少要有一个选项";
if(it.control==="number"){const a=it.min===""?NaN:Number(it.min),b=it.max===""?NaN:Number(it.max);if((it.min!==""&&!isFinite(a))||(it.max!==""&&!isFinite(b)))return "配置「"+l+"」的范围不是数字，例如 1-20";if(isFinite(a)&&isFinite(b)&&a>b)return "配置「"+l+"」的范围写反了";if(it.step!==""&&!(Number(it.step)>0))return "配置「"+l+"」的步长要大于 0";if(it.default!==""&&!isFinite(Number(it.default)))return "配置「"+l+"」的默认值不是数字";}
if(it.control==="json"&&it.default!==""){try{JSON.parse(it.default);}catch{return "配置「"+l+"」的默认值不是合法 JSON";}}
for(const c of it.when||[])if(c.ref&&c.ref!=="reasoning"&&!list.some(x=>x.id===c.ref))return "配置「"+l+"」的显示条件引用的配置已删除";}return "";}
function pgExport(m){const items=pgList(m).map(it=>{const o={id:it.id,label:String(it.label||"").trim(),help:String(it.help||"").trim(),control:it.control,target:{in:it.target.in,path:String(it.target.path||"").trim()},valueType:it.valueType,required:!!it.required,quick:!!it.quick,when:(it.when||[]).filter(c=>c.ref&&(c.value!==""||c.op==="set"||c.op==="unset")),default:String(it.default??"")};
if(it.control==="single"||it.control==="multi")o.options=it.options.map(x=>({label:String(x.label||"").trim()||String(x.value||"").trim(),value:String(x.value||"").trim()})).filter(x=>x.label);
if(it.control==="number"){o.min=it.min===""?undefined:Number(it.min);o.max=it.max===""?undefined:Number(it.max);o.step=it.step===""?undefined:Number(it.step);o.unit=it.unit;if(it.numberStyle)o.numberStyle=it.numberStyle;}
if(it.control==="switch"){o.onValue=it.onValue;o.offValue=it.offValue;}if(it.control==="file"){o.accept=it.accept;o.fileAs=it.fileAs;}return o;});return items.length?[{id:"g1",name:"配置",items}]:[];}
function pgSel(attr,cur,list,title){return '<select '+attr+(title?' title="'+esc(title)+'"':'')+'>'+list.map(x=>'<option value="'+esc(x[0])+'"'+(String(cur)===String(x[0])?' selected':'')+'>'+esc(x[1])+'</option>').join('')+'</select>';}
function pgMulti(it){try{const v=JSON.parse(it.default||"[]");return Array.isArray(v)?v.map(String):[];}catch{return String(it.default||"").split(/[,，]/).map(s=>s.trim()).filter(Boolean);}}
function pgKeyHint(it){return it.target.in==="header"?"请求头名，如 X-Quality":it.target.in==="query"?"URL 参数名":"请求参数名，如 duration";}
function pgTwo(h1,h2,c1,c2){return '<div class="ocr och"><span>'+h1+'</span><span>'+h2+'</span><span></span></div><div class="ocin">'+c1+c2+'<span></span></div>';}
function pgBody(m,it,k){const c=it.control;let h='<div class="ocg">';
if(c==="single"||c==="multi"){h+='<div class="ocr och"><span>显示名</span><span>参数值</span><span></span></div>';it.options.forEach((o,j)=>{h+='<div class="ocr"><input data-qol="'+k+':'+j+'" placeholder="名称" value="'+esc(o.label)+'"><input data-qov="'+k+':'+j+'" placeholder="参数值" value="'+esc(o.value)+'"><button class="ocx" data-qodel="'+k+':'+j+'" title="删除">✕</button></div>';});
h+='<div class="ocf"><button class="oca" data-qoadd="'+k+'">＋ 添加</button><span class="ocdef">默认';
if(c==="single")h+='<select data-qd="'+k+'"><option value="">不发送</option>'+it.options.filter(o=>String(o.value).trim()).map(o=>'<option value="'+esc(o.value)+'"'+(it.default===o.value?' selected':'')+'>'+esc(o.label||o.value)+'</option>').join('')+'</select>';
else{const on=pgMulti(it);h+=it.options.filter(o=>String(o.value).trim()).map(o=>'<label class="chk"><input type="checkbox" data-qdm="'+k+'" value="'+esc(o.value)+'"'+(on.includes(o.value)?' checked':'')+'>'+esc(o.label||o.value)+'</label>').join('');}
h+='</span></div>';}
else if(c==="number"){const r=it.min!==""||it.max!==""?it.min+"-"+it.max:"";h+=pgTwo("默认值","范围",'<input data-qf="'+k+':default" placeholder="留空 = 不发送" value="'+esc(it.default)+'">','<input data-qf="'+k+':range" placeholder="例如 1-20（可留空）" value="'+esc(r)+'">');h+=pgTwo("步长","单位",'<input data-qf="'+k+':step" placeholder="例如 1（可留空）" value="'+esc(it.step)+'">','<input data-qf="'+k+':unit" placeholder="例如 秒（可留空）" value="'+esc(it.unit)+'">');}
else if(c==="switch"){h+=pgTwo("开时发送","关时发送",'<input data-qf="'+k+':onValue" placeholder="true" value="'+esc(it.onValue)+'">','<input data-qf="'+k+':offValue" placeholder="留空 = 不发送" value="'+esc(it.offValue)+'">');h+='<div class="ocf"><span></span><span class="ocdef">默认'+pgSel('data-qf="'+k+':default"',it.default==="true"?"true":"false",[["false","关"],["true","开"]])+'</span></div>';}
else if(c==="file")h+=pgTwo("默认文件","发送方式",'<input data-qf="'+k+':default" placeholder="本地路径或网址（可留空）" value="'+esc(it.default)+'">',pgSel('data-qf="'+k+':fileAs"',it.fileAs,[["dataUrl","data URL"],["base64","base64"],["path","原样发送路径/网址"]]));
else if(c==="json")h+=pgTwo("默认值","",'<input data-qf="'+k+':default" placeholder="{ }（留空 = 不发送）" value="'+esc(it.default)+'">','<span></span>');
else h+=pgTwo("默认值","发送类型",'<input data-qf="'+k+':default" placeholder="留空 = 不发送" value="'+esc(it.default)+'">',pgSel('data-qf="'+k+':valueType"',it.valueType,c==="textarea"?PG_VT:PG_VT.filter(x=>x[0]!=="lines")));
const more=!!(m._pgMore&&m._pgMore[it.id]);const w=(it.when||[])[0]||{ref:"",op:"eq",value:""};
h+='<div class="ocf"><span class="ocqx"><label><input type="checkbox" data-qf="'+k+':required"'+(it.required?' checked':'')+'>必填</label><label title="在对话框模型旁边的配置菜单里显示，可随时改；不勾选 = 一直用默认值"><input type="checkbox" data-qf="'+k+':quick"'+(it.quick?' checked':'')+'>显示在快捷栏</label></span><button class="oca" data-qmore="'+k+'">'+(more?'收起':'说明 / 条件'+(it.help||w.ref?' ●':''))+'</button></div>';
if(more){const refs=[["","一直显示"],["reasoning","推理档位"]].concat(pgList(m).filter(x=>x.id!==it.id).map(x=>[x.id,x.label||"（未命名）"]));
h+='<div class="ocr och"><span>说明（鼠标悬停时显示）</span><span></span><span></span></div><div class="ocin" style="grid-template-columns:minmax(0,1fr) 26px"><input data-qf="'+k+':help" placeholder="可留空" value="'+esc(it.help)+'"><span></span></div>';
h+='<div class="ocqm"><span class="och">仅当</span>'+pgSel('data-qwr="'+k+'"',w.ref,refs)+(w.ref?pgSel('data-qwo="'+k+'"',w.op,PG_OPS)+'<input data-qwv="'+k+'" placeholder="'+(w.ref==="reasoning"?"档位名或参数值，如 high":"值，多个用逗号")+'" value="'+esc(w.value)+'">':'<span></span><span></span>')+'</div>';}
return h+'</div>';}
function pgSec(m,it,k){const fk="q"+it.id,c=pFold(m,fk);
let h='<div class="row msec ochd" data-fold="'+fk+'" data-qsec="'+k+'"><span class="ocqh" draggable="true" data-qdrag="'+k+'" title="拖动排序">⋮⋮</span><span class="ocfd'+(c?' c':'')+'">'+P_FOLD_SVG+'</span><input class="ocsn" data-qn="'+k+'" placeholder="配置名" value="'+esc(it.label)+'" title="配置名（可改）">'
+'<span class="grow"></span><span class="ocpb2">'+pgSel('class="ocqc" data-qc="'+k+'"',it.control,PG_CONTROLS,"控件")+pgSel('data-qw="'+k+'"',it.target.in,PG_IN,"发送位置")
+'<input class="ock" data-qk="'+k+'" placeholder="'+pgKeyHint(it)+'" value="'+esc(it.target.path)+'" title="参数名（请求体可写 a.b 嵌套）"></span><button class="ocqb" data-qdup="'+k+'" title="复制">⧉</button><button class="ocsx" data-qdel="'+k+'" title="删除这个配置">✕</button></div>';
return c?h:h+pgBody(m,it,k);}
function pgEditor(m,i){const list=pgList(m);let h='';list.forEach((it,k)=>{h+=pgSec(m,it,k);});return h+'<div class="ocaddc ocqa"><button class="oca" data-qadd>＋ 添加配置</button><button class="oca" data-qpre>＋ 套用预设 ▾</button></div>';}
function pgModel(t){const row=t.closest&&t.closest("[data-mi]");return row?PE[+row.dataset.mi]:null;}
function pgIx(s){const a=String(s).split(":");return [+a[0],a[1]];}
function pgUniq(list,base){const have=new Set(list.map(x=>x.label));if(!have.has(base))return base;for(let n=2;;n++)if(!have.has(base+" "+n))return base+" "+n;}
const PGL=$("fModelList");
PGL.addEventListener("input",e=>{const t=e.target,m=pgModel(t);if(!m)return;const d=t.dataset;let L;
if(d.qn!==undefined){L=pgList(m);L[+d.qn].label=t.value;}
else if(d.qk!==undefined){L=pgList(m);L[+d.qk].target.path=t.value;}
else if(d.qol!==undefined||d.qov!==undefined){const [k,j]=pgIx(d.qol??d.qov);const o=pgList(m)[k].options[+j];if(d.qol!==undefined)o.label=t.value;else o.value=t.value;}
else if(d.qf!==undefined&&t.tagName==="INPUT"&&t.type!=="checkbox"){const [k,f]=pgIx(d.qf);const it=pgList(m)[k];if(f==="range"){const mm=String(t.value||"").trim().match(/^(-?[0-9.]*)\s*[-~到至]\s*(-?[0-9.]*)$/);it.min=mm?mm[1]:"";it.max=mm?mm[2]:"";}else it[f]=t.value;}
else if(d.qwv!==undefined){const it=pgList(m)[+d.qwv];if(it.when[0])it.when[0].value=t.value;}
else return;m.auto=false;});
PGL.addEventListener("change",e=>{const t=e.target,m=pgModel(t);if(!m)return;const d=t.dataset;
if(d.qc!==undefined){const it=pgList(m)[+d.qc];const old=it.control;it.control=t.value;if((t.value==="single"||t.value==="multi")&&!it.options.length)it.options=[{label:"选项 1",value:""}];it.valueType=t.value==="number"?"number":t.value==="switch"?"boolean":t.value==="json"?"json":(old==="number"||old==="switch"||old==="json"?"string":it.valueType);if(old!==t.value&&!((old==="single"&&t.value==="multi")||(old==="multi"&&t.value==="single")))it.default="";else if(old!==t.value)it.default=t.value==="multi"?(it.default?JSON.stringify([it.default]):""):(pgMulti(it)[0]||"");}
else if(d.qw!==undefined)pgList(m)[+d.qw].target.in=t.value;
else if(d.qd!==undefined)pgList(m)[+d.qd].default=t.value;
else if(d.qdm!==undefined){const it=pgList(m)[+d.qdm];const on=new Set(pgMulti(it));t.checked?on.add(t.value):on.delete(t.value);const vals=it.options.map(o=>o.value).filter(v=>on.has(v));it.default=vals.length?JSON.stringify(vals):"";m.auto=false;return;}
else if(d.qf!==undefined&&(t.type==="checkbox"||t.tagName==="SELECT")){const [k,f]=pgIx(d.qf);const it=pgList(m)[k];it[f]=t.type==="checkbox"?t.checked:t.value;m.auto=false;return;}
else if(d.qwr!==undefined){const it=pgList(m)[+d.qwr];it.when=t.value?[{ref:t.value,op:(it.when[0]&&it.when[0].op)||"eq",value:""}]:[];}
else if(d.qwo!==undefined){const it=pgList(m)[+d.qwo];if(it.when[0])it.when[0].op=t.value;m.auto=false;return;}
else return;m.auto=false;renderModels();});
PGL.addEventListener("click",e=>{const t=e.target,m=pgModel(t);if(!m)return;const b=t.closest&&t.closest("[data-qadd],[data-qpre],[data-qpreset],[data-qdup],[data-qdel],[data-qoadd],[data-qodel],[data-qmore]");if(!b)return;const d=b.dataset;const L=pgList(m);
if(d.qpre!==undefined){if(b.parentElement.querySelector(".ocmenu"))return pCloseMenu();pCloseMenu();const el=document.createElement("div");el.className="ocmenu";el.innerHTML=Object.keys(PG_PRESETS).map(k=>'<div class="ocmi" data-qpreset="'+k+'" title="'+esc(PG_PRESETS[k].items.map(x=>x.label).join("、"))+'">'+esc(PG_PRESETS[k].name)+'</div>').join('');b.parentElement.appendChild(el);return;}
m.auto=false;
if(d.qpreset!==undefined){pCloseMenu();const p=PG_PRESETS[d.qpreset];let n=0;p.items.forEach(x=>{const it=pgNormItem(x);it.id=pgRid();if(L.some(y=>y.label===it.label))return;L.push(it);m._fold=m._fold||{};m._fold["q"+it.id]=true;n++;});toast(n?"已添加「"+p.name+"」预设 "+n+" 项（点标题展开）":"「"+p.name+"」预设的配置都已存在");return renderModels();}
if(d.qadd!==undefined){L.push(pgNormItem({label:pgUniq(L,"新配置"),control:"single",options:[{label:"选项 1",value:""}],quick:true}));return renderModels();}
if(d.qdup!==undefined){const c=JSON.parse(JSON.stringify(L[+d.qdup]));c.id=pgRid();c.label=pgUniq(L,c.label+" 副本");L.splice(+d.qdup+1,0,c);return renderModels();}
if(d.qdel!==undefined){const id=L[+d.qdel].id;L.splice(+d.qdel,1);L.forEach(x=>{x.when=(x.when||[]).filter(c=>c.ref!==id);});return renderModels();}
if(d.qoadd!==undefined){const it=L[+d.qoadd];it.options.push({label:pgUniq(it.options,"选项 "+(it.options.length+1)),value:""});return renderModels();}
if(d.qodel!==undefined){const [k,j]=pgIx(d.qodel);L[k].options.splice(+j,1);return renderModels();}
if(d.qmore!==undefined){const it=L[+d.qmore];m._pgMore=m._pgMore||{};m._pgMore[it.id]=!m._pgMore[it.id];return renderModels();}});
// 拖动配置标题左侧的 ⋮⋮ 排序
PGL.addEventListener("dragstart",e=>{const h=e.target.closest&&e.target.closest("[data-qdrag]");if(!h)return;PGDRAG={mi:+h.closest("[data-mi]").dataset.mi,k:+h.dataset.qdrag};try{e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","q");}catch{}});
function pgDropSec(t){if(!PGDRAG)return null;const s=t.closest&&t.closest("[data-qsec]");const row=s&&s.closest("[data-mi]");return row&&+row.dataset.mi===PGDRAG.mi?s:null;}
PGL.addEventListener("dragover",e=>{const s=pgDropSec(e.target);if(!s)return;e.preventDefault();PGL.querySelectorAll(".ocqdrop").forEach(x=>x!==s&&x.classList.remove("ocqdrop"));s.classList.add("ocqdrop");});
PGL.addEventListener("dragend",()=>{PGDRAG=null;PGL.querySelectorAll(".ocqdrop").forEach(x=>x.classList.remove("ocqdrop"));});
PGL.addEventListener("drop",e=>{const s=pgDropSec(e.target),d=PGDRAG;PGDRAG=null;PGL.querySelectorAll(".ocqdrop").forEach(x=>x.classList.remove("ocqdrop"));if(!s||!d)return;e.preventDefault();const to=+s.dataset.qsec;if(to===d.k)return;const m=PE[d.mi];const L=pgList(m);const [it]=L.splice(d.k,1);L.splice(to,0,it);m.auto=false;renderModels();});
`;
