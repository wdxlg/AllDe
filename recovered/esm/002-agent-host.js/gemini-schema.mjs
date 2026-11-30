// gemini-schema-20261125 (shared; first drafted 20261123): Gemini / Antigravity 的 function_declarations 只接受 OpenAPI 3.0 的一个子集
// （type/description/enum/items/properties/required/nullable/format/minimum/maximum…）。OpenCode 的工具
// JSON Schema 里有 uniqueItems、$ref/$defs、additionalProperties、const、非字符串 enum、["x","null"] 类型数组等，
// 直接发给 Gemini 系端点（包括把 OpenAI Chat Completions 转成 Gemini 请求的代理，如 反重力/Antigravity）会被 400 拒收。
// 这里把 schema 递归改写成 Gemini 能接受的形式；扩展（语言模型提供器）和 agent-host（对话运行时）共用。

const GEMINI_TYPES = new Set(["string", "number", "integer", "boolean", "array", "object"]);
const GEMINI_STRING_FORMATS = new Set(["enum", "date-time"]);
const GEMINI_NUMBER_FORMATS = new Set(["float", "double", "int32", "int64"]);
const MAX_DEPTH = 24;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function hintText(value) {
  try {
    const text = typeof value === "string" ? value : JSON.stringify(value);
    return text.length > 120 ? `${text.slice(0, 117)}...` : text;
  } catch {
    return String(value);
  }
}
function withHints(description, hints) {
  const base = typeof description === "string" ? description.trim() : "";
  if (!hints.length) return base || void 0;
  const extra = hints.join("; ");
  return base ? `${base} (${extra})` : extra;
}
function resolveRef(ref, root) {
  if (typeof ref !== "string" || !ref.startsWith("#/")) return void 0;
  let node = root;
  for (const raw of ref.slice(2).split("/")) {
    const key = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!isPlainObject(node) || !(key in node)) return void 0;
    node = node[key];
  }
  return isPlainObject(node) ? node : void 0;
}
function jsonType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "number";
  return typeof value;
}
// allOf：合并属性/必填，其余取第一个出现的
function mergeAllOf(schema, root, seen) {
  const out = { ...schema };
  delete out.allOf;
  for (const part of schema.allOf) {
    const piece = isPlainObject(part) && typeof part.$ref === "string" ? resolveRef(part.$ref, root) ?? {} : part;
    if (!isPlainObject(piece)) continue;
    for (const [key, value] of Object.entries(piece)) {
      if (key === "properties" && isPlainObject(value)) out.properties = { ...out.properties ?? {}, ...value };
      else if (key === "required" && Array.isArray(value)) out.required = [.../* @__PURE__ */ new Set([...out.required ?? [], ...value])];
      else if (!(key in out)) out[key] = value;
    }
  }
  return out;
}
function convert(schema, root, depth, seen) {
  if (schema === true || schema === void 0 || schema === null || !isPlainObject(schema)) return { type: "string" };
  if (depth > MAX_DEPTH) return { type: "string", description: "JSON value" };
  let source = schema;
  // $ref：就地展开（循环引用时退化为字符串说明）
  if (typeof source.$ref === "string") {
    const target = resolveRef(source.$ref, root);
    if (!target || seen.has(source.$ref)) return { type: "object", description: withHints(source.description, ["JSON object"]) , properties: { value: { type: "string" } } };
    const next = new Set(seen);
    next.add(source.$ref);
    const { $ref: _ref, ...rest } = source;
    return convert({ ...target, ...rest }, root, depth + 1, next);
  }
  if (Array.isArray(source.allOf) && source.allOf.length) source = mergeAllOf(source, root, seen);
  const hints = [];
  let nullable = source.nullable === true;
  // anyOf / oneOf：去掉 null 分支 → nullable；只剩一个分支直接用；多个对象分支合并属性；否则取第一个分支并在说明里列出其余
  const union = Array.isArray(source.anyOf) ? source.anyOf : Array.isArray(source.oneOf) ? source.oneOf : void 0;
  if (union) {
    const branches = union.filter((item) => !(isPlainObject(item) && (item.type === "null" || Array.isArray(item.enum) && item.enum.length === 1 && item.enum[0] === null)));
    if (branches.length !== union.length) nullable = true;
    const { anyOf: _a, oneOf: _o, ...rest } = source;
    if (branches.length === 0) return { type: "string", nullable: true, ...rest.description ? { description: rest.description } : {} };
    const resolved = branches.map((item) => isPlainObject(item) && typeof item.$ref === "string" ? resolveRef(item.$ref, root) ?? item : item);
    let chosen;
    if (resolved.length === 1) chosen = resolved[0];
    else if (resolved.every((item) => isPlainObject(item) && (item.type === "object" || isPlainObject(item.properties)))) {
      chosen = { type: "object", properties: {} };
      for (const item of resolved) Object.assign(chosen.properties, item.properties ?? {});
    } else if (resolved.every((item) => isPlainObject(item) && Array.isArray(item.enum) && item.enum.every((v) => typeof v === "string"))) {
      chosen = { type: "string", enum: [...new Set(resolved.flatMap((item) => item.enum))] };
    } else {
      chosen = resolved[0];
      const kinds = resolved.map((item) => isPlainObject(item) ? item.type ?? (item.properties ? "object" : "value") : "value");
      hints.push(`accepts ${[...new Set(kinds.flat())].join(" | ")}`);
    }
    const merged = isPlainObject(chosen) ? { ...chosen, ...rest } : { ...rest };
    if (!rest.description && isPlainObject(chosen) && chosen.description) merged.description = chosen.description;
    const out = convert(merged, root, depth + 1, seen);
    if (nullable) out.nullable = true;
    if (hints.length) out.description = withHints(out.description, hints);
    return out;
  }
  // type 数组：["string","null"] → string + nullable；多个非 null 类型取 string 优先
  let type = source.type;
  if (Array.isArray(type)) {
    const kinds = type.filter((item) => item !== "null");
    if (kinds.length !== type.length) nullable = true;
    if (kinds.length > 1) hints.push(`accepts ${kinds.join(" | ")}`);
    type = kinds.includes("string") && kinds.length > 1 ? "string" : kinds[0];
  }
  // const → enum
  let enumValues = Array.isArray(source.enum) ? source.enum : "const" in source ? [source.const] : void 0;
  if (enumValues) {
    if (enumValues.some((value) => value === null)) nullable = true;
    enumValues = enumValues.filter((value) => value !== null);
  }
  if (typeof type !== "string" || !GEMINI_TYPES.has(type)) {
    if (enumValues?.length) type = jsonType(enumValues[0]);
    else if (isPlainObject(source.properties)) type = "object";
    else if (source.items !== void 0) type = "array";
    else type = "string";
    if (!GEMINI_TYPES.has(type)) type = "string";
  }
  const out = { type };
  if (enumValues?.length) {
    if (enumValues.every((value) => typeof value === "string")) {
      out.type = "string";
      out.enum = [...new Set(enumValues)];
    } else if (type === "string") {
      out.enum = [...new Set(enumValues.map((value) => typeof value === "string" ? value : hintText(value)))];
    } else {
      // 非字符串枚举（数字 / 布尔）Gemini 不接受；保留原类型，取值写进说明，避免模型发字符串导致工具参数校验失败
      hints.push(`one of: ${enumValues.map(hintText).join(", ")}`);
    }
  }
  if (type === "object") {
    const properties = {};
    if (isPlainObject(source.properties)) {
      for (const [name, value] of Object.entries(source.properties)) properties[name] = convert(value, root, depth + 1, seen);
    }
    if (Object.keys(properties).length) {
      out.properties = properties;
      const required = Array.isArray(source.required) ? source.required.filter((name) => typeof name === "string" && name in properties) : [];
      if (required.length) out.required = [...new Set(required)];
    } else if (depth > 0) {
      // Gemini 要求 OBJECT 的 properties 非空；无固定字段的对象（additionalProperties 自由键值）改成 JSON 字符串说明
      out.type = "string";
      hints.push("JSON object encoded as a string");
    }
  } else if (type === "array") {
    out.items = convert(source.items === void 0 || Array.isArray(source.items) ? Array.isArray(source.items) ? source.items[0] : { type: "string" } : source.items, root, depth + 1, seen);
    if (Number.isInteger(source.minItems) && source.minItems > 0) hints.push(`at least ${source.minItems} item${source.minItems === 1 ? "" : "s"}`);
    if (Number.isInteger(source.maxItems)) hints.push(`at most ${source.maxItems} items`);
  } else if (type === "number" || type === "integer") {
    if (typeof source.minimum === "number") out.minimum = source.minimum;
    else if (typeof source.exclusiveMinimum === "number") hints.push(`> ${source.exclusiveMinimum}`);
    if (typeof source.maximum === "number") out.maximum = source.maximum;
    else if (typeof source.exclusiveMaximum === "number") hints.push(`< ${source.exclusiveMaximum}`);
    if (typeof source.format === "string" && GEMINI_NUMBER_FORMATS.has(source.format)) out.format = source.format;
  } else if (type === "string") {
    if (typeof source.format === "string" && GEMINI_STRING_FORMATS.has(source.format) && source.format !== "enum") out.format = source.format;
    if (Number.isInteger(source.minLength) && source.minLength > 1) hints.push(`min length ${source.minLength}`);
    if (Number.isInteger(source.maxLength)) hints.push(`max length ${source.maxLength}`);
  }
  if ("default" in source && source.default !== void 0) hints.push(`default: ${hintText(source.default)}`);
  const description = withHints(source.description ?? source.title, hints);
  if (description) out.description = description;
  if (nullable) out.nullable = true;
  return out;
}
// 顶层：function_declarations.parameters 必须是 OBJECT；没有参数时给空 properties 的对象（各 Gemini 代理都会把它省略/接受）
function sanitizeGeminiToolSchema(schema) {
  const root = isPlainObject(schema) ? schema : {};
  const out = convert(isPlainObject(schema) ? schema : { type: "object" }, root, 0, /* @__PURE__ */ new Set());
  if (out.type !== "object") return { type: "object", properties: { value: out }, required: ["value"] };
  if (!out.properties) out.properties = {};
  delete out.nullable;
  return out;
}
const sanitizedCache = /* @__PURE__ */ new WeakMap();
function geminiToolSchema(schema) {
  if (!isPlainObject(schema)) return sanitizeGeminiToolSchema(schema);
  let cached = sanitizedCache.get(schema);
  if (!cached) {
    cached = sanitizeGeminiToolSchema(schema);
    sanitizedCache.set(schema, cached);
  }
  return cached;
}
// 回程：发给 Gemini 时无固定字段的对象被改成了「JSON 字符串」，模型按字符串传回；按原始 schema 把这些字符串还原成对象/数组再交给工具
function expectsStructured(schema, root, depth) {
  if (!isPlainObject(schema) || depth > MAX_DEPTH) return false;
  if (typeof schema.$ref === "string") return expectsStructured(resolveRef(schema.$ref, root), root, depth + 1);
  const union = Array.isArray(schema.anyOf) ? schema.anyOf : Array.isArray(schema.oneOf) ? schema.oneOf : void 0;
  if (union) return union.some((item) => expectsStructured(item, root, depth + 1)) && !union.some((item) => isPlainObject(item) && item.type === "string");
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (types.includes("string")) return false;
  return types.includes("object") || types.includes("array") || isPlainObject(schema.properties) || schema.additionalProperties !== void 0 && schema.type === void 0;
}
function restoreValue(schema, value, root, depth) {
  if (!isPlainObject(schema) || depth > MAX_DEPTH) return value;
  if (typeof schema.$ref === "string") {
    const target = resolveRef(schema.$ref, root);
    return target ? restoreValue(target, value, root, depth + 1) : value;
  }
  if (Array.isArray(schema.allOf) && schema.allOf.length) schema = mergeAllOf(schema, root, /* @__PURE__ */ new Set());
  if (typeof value === "string" && expectsStructured(schema, root, depth)) {
    const text = value.trim();
    if (/^[[{]/.test(text)) {
      try {
        value = JSON.parse(text);
      } catch {
        return value;
      }
    }
  }
  const union = Array.isArray(schema.anyOf) ? schema.anyOf : Array.isArray(schema.oneOf) ? schema.oneOf : void 0;
  if (union) {
    const branch = union.find((item) => isPlainObject(item) && (Array.isArray(value) ? item.type === "array" || item.items : isPlainObject(value) ? item.type === "object" || item.properties : false));
    return branch ? restoreValue(branch, value, root, depth + 1) : value;
  }
  if (isPlainObject(value) && isPlainObject(schema.properties)) {
    let out = value;
    for (const [key, child] of Object.entries(schema.properties)) {
      if (!(key in value)) continue;
      const next = restoreValue(child, value[key], root, depth + 1);
      if (next !== value[key]) {
        if (out === value) out = { ...value };
        out[key] = next;
      }
    }
    return out;
  }
  if (Array.isArray(value) && isPlainObject(schema.items)) {
    let changed = false;
    const out = value.map((item) => {
      const next = restoreValue(schema.items, item, root, depth + 1);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? out : value;
  }
  return value;
}
function restoreGeminiArguments(schema, args) {
  if (!isPlainObject(schema) || !isPlainObject(args)) return args;
  return restoreValue(schema, args, schema, 0);
}
// 目标是否 Gemini 系：模型名含 gemini/gemma/antigravity/反重力（反重力 的 Claude 也走 Gemini 请求格式），或 Google 官方主机
function isGeminiStyleTarget(target = {}) {
  const text = [target.model, target.upstreamModel, target.arenaKind, target.providerName, target.provider].filter((item) => typeof item === "string").join(" ").toLowerCase();
  if (/gemini|gemma|antigravity|\u53cd\u91cd\u529b/.test(text)) return true;
  try {
    const host = new URL(String(target.baseUrl ?? "")).hostname.toLowerCase();
    return /(^|\.)generativelanguage\.googleapis\.com$|(^|\.)aiplatform\.googleapis\.com$|(^|\.)cloudcode-pa\.googleapis\.com$|vertexai|antigravity/.test(host);
  } catch {
    return false;
  }
}
// 上游按 Gemini 规则拒收工具定义时的报错（代理会把它包进 502/400 的说明里）
function isGeminiSchemaError(error) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /function_?declarations|functionDeclarations/i.test(message) && /Invalid JSON payload|Unknown name|Cannot find field|Invalid value|should be non-empty|INVALID_ARGUMENT|TYPE_STRING/i.test(message);
}
// 更宽的判断：代理（如 Arena 模型助手）常把 Google 的 400 包成「Model endpoint error 502: 上游返回 HTTP 400」而不带细节，
// 带工具的请求遇到这种上游 400 也值得用 Gemini 兼容 schema 重试一次（调用方保证只重试一次且只在发了工具时）。
function isToolSchemaRejection(error) {
  if (isGeminiSchemaError(error)) return true;
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (/uniqueItems|additionalProperties|\$schema|\$ref|exclusiveMinimum|enum\[\d+\]|TYPE_STRING|Proto field is not repeating/i.test(message) && /400|INVALID_ARGUMENT|invalid/i.test(message)) return true;
  return /(\u4E0A\u6E38|upstream)[^\n]{0,40}\b400\b|\b400\b[^\n]{0,40}(\u4E0A\u6E38|upstream)|INVALID_ARGUMENT/i.test(message);
}
export { sanitizeGeminiToolSchema, geminiToolSchema, restoreGeminiArguments, isGeminiStyleTarget, isGeminiSchemaError, isToolSchemaRejection };
