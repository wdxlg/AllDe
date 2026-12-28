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

function schemaWantsType(schema, typeName) {
  if (!schema || typeof schema !== "object") return false;
  return schema.type === typeName || (Array.isArray(schema.type) && schema.type.includes(typeName));
}

function shouldStripOptionalEmptyString(schema) {
  if (!schema || typeof schema !== "object") return false;
  if (schema.type && !schemaWantsType(schema, "string")) return true;
  if (Array.isArray(schema.enum) && !schema.enum.includes("")) return true;
  if (typeof schema.minLength === "number" && schema.minLength > 0) return true;
  if (typeof schema.pattern === "string") return true;
  return false;
}

function coerceValueForSchema(schema, value) {
  if (!schema || typeof schema !== "object" || value === void 0 || value === null) return value;
  let next = value;
  const wantsBool = schemaWantsType(schema, "boolean");
  const wantsInt = schemaWantsType(schema, "integer");
  const wantsNum = schemaWantsType(schema, "number");
  const wantsStr = schemaWantsType(schema, "string");
  const wantsArr = schemaWantsType(schema, "array");
  if (wantsBool && !wantsStr && typeof next === "string") {
    const low = next.trim().toLowerCase();
    if (low === "true") next = true;
    else if (low === "false") next = false;
  } else if ((wantsInt || wantsNum) && !wantsStr && typeof next === "string") {
    const trimmed = next.trim();
    if (trimmed) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        if (wantsInt && !wantsNum) {
          if (/^[+-]?\d+(?:\.0+)?$/.test(trimmed)) next = Math.trunc(parsed);
        } else {
          next = parsed;
        }
      }
    }
  } else if (wantsStr && !wantsNum && !wantsInt && !wantsBool) {
    if ((typeof next === "number" && Number.isFinite(next)) || typeof next === "boolean") {
      next = String(next);
    }
  } else if (wantsArr && !Array.isArray(next)) {
    const itemSchema = schemaObject(schema.items);
    if (itemSchema && (typeof next === "string" || typeof next === "number" || typeof next === "boolean")) {
      const coercedItem = coerceValueForSchema(itemSchema, next);
      const itemType = itemSchema.type;
      if (!itemType || (Array.isArray(itemType) ? itemType.some((t) => matchesSingleType(t, coercedItem)) : matchesSingleType(itemType, coercedItem))) {
        next = [coercedItem];
      }
    }
  }
  if (typeof next === "string" && Array.isArray(schema.enum) && !schema.enum.some((allowed) => sameJsonValue2(allowed, next))) {
    const trimmed = next.trim();
    const exactTrim = schema.enum.find((allowed) => typeof allowed === "string" && allowed === trimmed);
    if (exactTrim !== void 0) {
      next = exactTrim;
    } else {
      const lower = trimmed.toLowerCase();
      const ciMatches = schema.enum.filter((allowed) => typeof allowed === "string" && allowed.toLowerCase() === lower);
      if (ciMatches.length === 1) next = ciMatches[0];
    }
  }
  if (typeof next === "number" && Number.isFinite(next)) {
    if (typeof schema.minimum === "number" && next < schema.minimum) next = schema.minimum;
    if (typeof schema.maximum === "number" && next > schema.maximum) next = schema.maximum;
  }
  return next;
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
    if (itemSchema) {
      for (let index = 0; index < value.length; index += 1) {
        const coercedItem = coerceValueForSchema(itemSchema, value[index]);
        if (coercedItem !== value[index]) value[index] = coercedItem;
        validateSchema(itemSchema, coercedItem, `${path8}[${index}]`);
      }
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const row = value;
    const properties = schemaObject(schema.properties) ?? {};
    const requiredSet = new Set(Array.isArray(schema.required) ? schema.required.filter((key) => typeof key === "string") : []);
    const additionalSchema = schemaObject(schema.additionalProperties);
    for (const key of Object.keys(row)) {
      if (requiredSet.has(key)) continue;
      const val = row[key];
      const propertySchema = schemaObject(properties[key]);
      if (!propertySchema && schema.additionalProperties === false) {
        delete row[key];
        continue;
      }
      if (val === void 0) {
        delete row[key];
        continue;
      }
      if (val === null) {
        if (propertySchema) {
          if (!schemaAllowsNull(propertySchema)) delete row[key];
        } else if (additionalSchema && !schemaAllowsNull(additionalSchema)) {
          delete row[key];
        }
        continue;
      }
      if (val === "" && propertySchema && shouldStripOptionalEmptyString(propertySchema)) {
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
        const coerced = coerceValueForSchema(propertySchema, item);
        if (coerced !== item) row[key] = coerced;
        validateSchema(propertySchema, coerced, `${path8}.${key}`);
        continue;
      }
      if (additionalSchema) {
        const coerced = coerceValueForSchema(additionalSchema, item);
        if (coerced !== item) row[key] = coerced;
        validateSchema(additionalSchema, coerced, `${path8}.${key}`);
      }
    }
  }
}

function validateToolInput(toolName, inputSchema, input) {
  const schema = schemaObject(inputSchema);
  if (!schema) throw new Error(`Invalid input schema for tool ${toolName}.`);
  validateSchema(schema, input, toolName);
}
export { schemaObject, valueType, sameJsonValue2, fail, validateType, validateSchema, validateToolInput };
