// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/runtime/mcp-server.js
// Original module marker: src/tool-input-validation.ts



// src/tool-input-validation.ts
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

function fail(path8, message) {
  throw new Error(`INVALID_ARGUMENT: ${path8} ${message}`);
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

function validateType(path8, expected, value) {
  if (Array.isArray(expected)) {
    const valid2 = expected.some((item) => typeof item === "string" && matchesSingleType(item, value));
    if (!valid2) fail(path8, `must be ${expected.join(" or ")}; received ${valueType(value)}.`);
    return;
  }
  if (typeof expected !== "string") return;
  const valid = matchesSingleType(expected, value);
  if (!valid) fail(path8, `must be ${expected}; received ${valueType(value)}.`);
}

function validateSchema(schema, value, path8) {
  validateType(path8, schema.type, value);
  if (Array.isArray(schema.enum) && !schema.enum.some((allowed) => sameJsonValue2(allowed, value))) {
    fail(path8, `must be one of ${schema.enum.map((item) => JSON.stringify(item)).join(", ")}.`);
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      fail(path8, `must contain at least ${schema.minLength} characters.`);
    }
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) {
      fail(path8, `must contain at most ${schema.maxLength} characters.`);
    }
    if (typeof schema.pattern === "string") {
      let regex;
      try {
        regex = new RegExp(schema.pattern);
      } catch (error51) {
        throw new Error(`Invalid tool input schema pattern at ${path8}: ${error51.message}`);
      }
      if (!regex.test(value)) fail(path8, `must match pattern ${JSON.stringify(schema.pattern)}.`);
    }
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      fail(path8, `must be >= ${schema.minimum}.`);
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      fail(path8, `must be <= ${schema.maximum}.`);
    }
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) {
      fail(path8, `must contain at least ${schema.minItems} items.`);
    }
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) {
      fail(path8, `must contain at most ${schema.maxItems} items.`);
    }
    if (schema.uniqueItems === true) {
      for (let index = 0; index < value.length; index += 1) {
        for (let previous = 0; previous < index; previous += 1) {
          if (sameJsonValue2(value[index], value[previous])) fail(`${path8}[${index}]`, "must be unique within the array.");
        }
      }
    }
    const itemSchema = schemaObject(schema.items);
    if (itemSchema) value.forEach((item, index) => validateSchema(itemSchema, item, `${path8}[${index}]`));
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
      for (const key of schema.required) {
        if (typeof key === "string" && (!Object.prototype.hasOwnProperty.call(row, key) || row[key] === void 0)) {
          fail(`${path8}.${key}`, "is required.");
        }
      }
    }
    for (const [key, item] of Object.entries(row)) {
      const propertySchema = schemaObject(properties[key]);
      if (propertySchema) {
        validateSchema(propertySchema, item, `${path8}.${key}`);
        continue;
      }
      if (schema.additionalProperties === false) fail(`${path8}.${key}`, "is not an allowed property.");
      if (additionalSchema) validateSchema(additionalSchema, item, `${path8}.${key}`);
    }
  }
}

function validateToolInput(toolName, inputSchema, input) {
  const schema = schemaObject(inputSchema);
  if (!schema) throw new Error(`Invalid input schema for tool ${toolName}.`);
  validateSchema(schema, input, toolName);
}
export { schemaObject, valueType, sameJsonValue2, fail, validateType, validateSchema, validateToolInput };
