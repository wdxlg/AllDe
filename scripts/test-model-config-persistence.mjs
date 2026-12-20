import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  OC_PARAM_KEY_PREFIX,
  ocNormalizeParamGroups,
  ocParamGroupSchemaProps,
  ocParamItemsFromDeclared,
  ocResolveParamRequest,
  ocStableGroupId,
  ocStableParamId
} from "../recovered/esm/000-extension.js/model-param-config.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("declared params and legacy paramOptions produce deterministic stable IDs across repeated syncs", () => {
  const card = {
    id: "gpt-5.4",
    arena_params: [
      {
        label: "速度档位",
        key: "service_tier",
        control: "single",
        options: ["default", "priority", "fast"],
        default: "default",
        quick: true
      },
      {
        label: "清晰度",
        key: "resolution",
        control: "single",
        options: ["720p", "1080p"],
        default: "720p",
        quick: true
      }
    ]
  };
  const firstItems = ocParamItemsFromDeclared(card);
  const secondItems = ocParamItemsFromDeclared(card);
  assert.equal(firstItems.length, 2);
  assert.deepEqual(firstItems, secondItems);
  assert.ok(firstItems[0].id && /^[A-Za-z0-9_-]{1,24}$/.test(firstItems[0].id));

  const g1 = ocNormalizeParamGroups({ paramGroups: [{ name: "接口参数", items: firstItems }] });
  const g2 = ocNormalizeParamGroups({ paramGroups: [{ name: "接口参数", items: secondItems }] });
  assert.deepEqual(g1, g2);
  assert.equal(g1[0].id, "g1");

  const legacy1 = ocNormalizeParamGroups({
    paramOptions: [{ label: "速度档位", key: "service_tier", mode: "select", options: ["default", "priority", "fast"], default: "default" }]
  });
  const legacy2 = ocNormalizeParamGroups({
    paramOptions: [{ label: "速度档位", key: "service_tier", mode: "select", options: ["default", "priority", "fast"], default: "default" }]
  });
  assert.deepEqual(legacy1, legacy2);

  const schema1 = ocParamGroupSchemaProps(g1);
  const schema2 = ocParamGroupSchemaProps(g2);
  assert.deepEqual(Object.keys(schema1), Object.keys(schema2));
  const speedKey = OC_PARAM_KEY_PREFIX + g1[0].items[0].id;
  assert.equal(schema1[speedKey].default, "default");

  const resolved = ocResolveParamRequest(g2, { [speedKey]: "priority" });
  assert.equal(resolved.body.service_tier, "priority");
});

test("ocStableParamId and ocStableGroupId handle collisions deterministically", () => {
  const seen = new Set();
  const a = ocStableParamId("body", "service_tier", "速度档位", seen);
  seen.add(a);
  const b = ocStableParamId("body", "service_tier", "速度档位", seen);
  assert.notEqual(a, b);
  assert.ok(a.length <= 24 && b.length <= 24);

  const seen2 = new Set();
  const a2 = ocStableParamId("body", "service_tier", "速度档位", seen2);
  seen2.add(a2);
  const b2 = ocStableParamId("body", "service_tier", "速度档位", seen2);
  assert.equal(a, a2);
  assert.equal(b, b2);

  const gseen = new Set(["g1"]);
  assert.notEqual(ocStableGroupId(0, "配置", gseen), "g1");
});

test("module-0161 ocApplyCapsMeta preserves existing param item IDs and group IDs", () => {
  const src = read("recovered/esm/000-extension.js/module-0161.mjs");
  assert.match(src, /prevItemIdByTarget/);
  assert.match(src, /prevItemIdByLabel/);
  assert.match(src, /id:\s*prevGroupId/);
  assert.match(src, /Array\.isArray\(x\.options\)\s*\?\s*\{\s*options:\s*\[\.\.\.x\.options\]\s*\}\s*:\s*\{\}/);
});

test("module-0171 ocApplyParamSelection promotes service_tier out of protected extraBody", () => {
  const src = read("recovered/esm/000-extension.js/module-0171.mjs");
  const idx = src.indexOf("function ocApplyParamSelection");
  assert.ok(idx > 0);
  const body = src.slice(idx, idx + 1500);
  assert.match(body, /Object\.prototype\.hasOwnProperty\.call\(paramBody,\s*"service_tier"\)/);
  assert.match(body, /delete paramBody\.service_tier/);
  assert.match(body, /serviceTier:\s*paramServiceTier,\s*ocExtraServiceTier:\s*paramServiceTier/);
  assert.match(body, /rawTier\s*&&\s*rawTier\s*!==\s*"default"/);
});

test("LanguageModelsService serializes setModelConfiguration and guards _resolveAllLanguageModels", () => {
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-0967.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-0968.mjs"
  ]) {
    const src = read(rel);
    assert.match(src, /this\._setModelConfigQueue = Promise\.resolve\(\)/, rel);
    assert.match(src, /this\._pendingModelConfigWrites = \/\* @__PURE__ \*\/ new Map\(\)/, rel);
    assert.match(src, /async _setModelConfigurationSerialized\(modelId, values\)/, rel);
    assert.match(src, /const latestGroups = this\._languageModelsConfigurationService\.getLanguageModelsProviderGroups\(\)/, rel);
    assert.match(src, /for \(const \[pendingId, pendingEntry\] of this\._pendingModelConfigWrites\)/, rel);
    assert.match(src, /const ocRequired = Array\.isArray\(vendor\.configuration\?\.required\)/, rel);
  }
});

test("Floatball, remote target, and subagent modelConfig eliminate polling races and cross-pollution", () => {
  const m2592 = read("recovered/esm/027-workbench.desktop.main.js/module-2592.mjs");
  assert.match(m2592, /\.\.\.\(st\?\.selectedModel\?\.identifier === id \? st\.modelConfiguration : undefined\),\s*\n\s*\.\.\.ocRemoteModelOptions\.get\(model\)\?\.get\(id\)/);
  assert.match(m2592, /action === "modelConfig" && a\.virtualConfig/);
  assert.match(m2592, /defaultValue:\s*s\.default === "on" \? "on" : "off"/);

  const fb = read("recovered/esm/000-extension.js/floatball.mjs");
  assert.match(fb, /const cKey = typeof body\.chatKey === "string" \? body\.chatKey : ""/);
  assert.match(fb, /virtualConfig,\s*\.\.\.\(body\.set \? \{ set: body\.set \} : \{\}\)/);

  const panel = read("recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js");
  assert.match(panel, /let cfgSeq = 0, cfgWriteGen = 0, cfgWriting = 0;/);
  assert.match(panel, /if \(cfgWriting > 0\) return;/);
  assert.match(panel, /cfgWriteGen\+\+;\s*\n\s*cfgWriting\+\+;/);
  assert.match(panel, /let stateWriteGen = 0, stateWriting = 0;/);
  assert.match(panel, /what:\s*"subagentModelConfig",\s*model:\s*fixedId,\s*config:\s*baseCfg/);
});

test("Web Remote ctlModelConfig normalizes ocFbModelConfig sections and unwraps POST response", () => {
  const wr = read("recovered/esm/000-extension.js/web-remote.mjs");
  assert.match(wr, /const secs = Array\.isArray\(mc\.sections\) \? mc\.sections : null;/);
  assert.match(wr, /secs\?\.find\(\(s\) => s && s\.group === "navigation"\)/);
  assert.match(wr, /secs\.filter\(\(s\) => s && s\.group === "ocParam"\)/);
  assert.match(wr, /const rawMc = ctrlRes\?\.modelConfig && typeof ctrlRes\.modelConfig === "object" \? ctrlRes\.modelConfig : ctrlRes;/);

  const app = read("recovered/web-remote-ui/app.js");
  assert.match(app, /let ctlWriteGen = 0, ctlWriting = 0;/);
  assert.match(app, /ctlWriteGen\+\+;\s*\n\s*ctlWriting\+\+;/);
});
