// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: src/tool-input-validation.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";


// src/tool-input-validation.ts
init_define_ALLDE_BUILD_INFO();

function schemaObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : void 0;
}

function valueType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (Number.isInteger(value)) return "integer";
  return typeof value;
}

function sameJsonValue2(left, right) {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

// When a collector is active (validateToolInput), every problem is recorded and reported in one
// error so callers can fix all fields at once instead of one per round trip.
var activeCollector;
var MAX_REPORTED_INPUT_ERRORS = 20;
function fail(path36, message2) {
  const line = `${path36} ${message2}`;
  if (activeCollector) {
    activeCollector.push(line);
    return;
  }
  throw new Error(`INVALID_ARGUMENT: ${line}`);
}

function matchesSingleType(expected, value) {
  return expected === "object" ? Boolean(value) && typeof value === "object" && !Array.isArray(value) : expected === "array" ? Array.isArray(value) : expected === "integer" ? Number.isInteger(value) : expected === "number" ? typeof value === "number" && Number.isFinite(value) : expected === "string" ? typeof value === "string" : expected === "boolean" ? typeof value === "boolean" : expected === "null" ? value === null : true;
}

function schemaAllowsNull(schema) {
  if (!schema || typeof schema !== "object") return false;
  if (schema.type === "null") return true;
  if (Array.isArray(schema.type) && schema.type.includes("null")) return true;
  if (Array.isArray(schema.enum) && schema.enum.includes(null)) return true;
  return false;
}

function validateType(path36, expected, value) {
  if (Array.isArray(expected)) {
    const valid2 = expected.some((item) => typeof item === "string" && matchesSingleType(item, value));
    if (!valid2) fail(path36, `must be ${expected.join(" or ")}; received ${valueType(value)}.`);
    return valid2;
  }
  if (typeof expected !== "string") return;
  const valid = matchesSingleType(expected, value);
  if (!valid) fail(path36, `must be ${expected}; received ${valueType(value)}.`);
  return valid;
}

function validateSchema(schema, value, path36) {
  if (validateType(path36, schema.type, value) === false) return;
  if (Array.isArray(schema.enum) && !schema.enum.some((allowed) => sameJsonValue2(allowed, value))) {
    fail(path36, `must be one of ${schema.enum.map((item) => JSON.stringify(item)).join(", ")}.`);
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      fail(path36, `must contain at least ${schema.minLength} characters.`);
    }
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) {
      fail(path36, `must contain at most ${schema.maxLength} characters.`);
    }
    if (typeof schema.pattern === "string") {
      let regex;
      try {
        regex = new RegExp(schema.pattern);
      } catch (error2) {
        throw new Error(`Invalid tool input schema pattern at ${path36}: ${error2.message}`);
      }
      if (!regex.test(value)) fail(path36, `must match pattern ${JSON.stringify(schema.pattern)}.`);
    }
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      fail(path36, `must be >= ${schema.minimum}.`);
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      fail(path36, `must be <= ${schema.maximum}.`);
    }
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) {
      fail(path36, `must contain at least ${schema.minItems} items.`);
    }
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) {
      fail(path36, `must contain at most ${schema.maxItems} items.`);
    }
    if (schema.uniqueItems === true) {
      for (let index = 0; index < value.length; index += 1) {
        for (let previous = 0; previous < index; previous += 1) {
          if (sameJsonValue2(value[index], value[previous])) fail(`${path36}[${index}]`, "must be unique within the array.");
        }
      }
    }
    const itemSchema = schemaObject(schema.items);
    if (itemSchema) value.forEach((item, index) => validateSchema(itemSchema, item, `${path36}[${index}]`));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const row = value;
    const properties = schemaObject(schema.properties) ?? {};
    const requiredSet = new Set(Array.isArray(schema.required) ? schema.required.filter((key) => typeof key === "string") : []);
    const additionalSchema = schemaObject(schema.additionalProperties);
    for (const key of Object.keys(row)) {
      if (row[key] !== null || requiredSet.has(key)) continue;
      const propertySchema = schemaObject(properties[key]);
      if (propertySchema) {
        if (!schemaAllowsNull(propertySchema)) delete row[key];
      } else if (schema.additionalProperties === false || (additionalSchema && !schemaAllowsNull(additionalSchema))) {
        delete row[key];
      }
    }
    if (Array.isArray(schema.required)) {
      const missing = [];
      for (const key of schema.required) {
        if (typeof key === "string" && (!Object.prototype.hasOwnProperty.call(row, key) || row[key] === void 0)) {
          missing.push(key);
          fail(`${path36}.${key}`, "is required.");
        }
      }
      if (missing.length && activeCollector) {
        const required = schema.required.filter((key) => typeof key === "string");
        activeCollector.push(`${path36} requires: ${required.join(", ")}.`);
      }
    }
    for (const [key, item] of Object.entries(row)) {
      const propertySchema = schemaObject(properties[key]);
      if (propertySchema) {
        validateSchema(propertySchema, item, `${path36}.${key}`);
        continue;
      }
      if (schema.additionalProperties === false) fail(`${path36}.${key}`, "is not an allowed property.");
      if (additionalSchema) validateSchema(additionalSchema, item, `${path36}.${key}`);
    }
  }
}

function validateToolInput(toolName, inputSchema, input) {
  const schema = schemaObject(inputSchema);
  if (!schema) throw new Error(`Invalid input schema for tool ${toolName}.`);
  const previous = activeCollector;
  const errors = [];
  activeCollector = errors;
  try {
    validateSchema(schema, input, toolName);
  } finally {
    activeCollector = previous;
  }
  if (!errors.length) return;
  const unique = [...new Set(errors)];
  const shown = unique.slice(0, MAX_REPORTED_INPUT_ERRORS);
  const more = unique.length > shown.length ? ` (+${unique.length - shown.length} more)` : "";
  throw new Error(`INVALID_ARGUMENT: ${shown.join(" ")}${more}`);
}
export { schemaObject, valueType, sameJsonValue2, fail, validateType, validateSchema, validateToolInput };
