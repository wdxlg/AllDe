import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("host webview pre/index.html injects single canonical _alldeUiStyles after _defaultStyles (CSP-safe)", () => {
  const html = read("assets/resources/app/out/vs/workbench/contrib/webview/browser/pre/index.html");
  const scriptMatch = html.match(/<script\b[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, "missing inline <script> in pre/index.html");
  const expectedHash = crypto.createHash("sha256").update(scriptMatch[1].replace(/\r\n/g, "\n"), "utf8").digest("base64");
  const cspMatch = html.match(/script-src[^;]*'sha256-([^']+)'/);
  assert.ok(cspMatch, "missing script-src sha256 CSP hash in pre/index.html");
  assert.equal(cspMatch[1], expectedHash, "pre/index.html CSP script-src sha256 hash is out of date — recalculate it after editing pre/index.html or all Webviews will render blank!");
  assert.match(html, /alldeUiStyles\.id\s*=\s*'_alldeUiStyles'/, "missing #_alldeUiStyles definition in pre/index.html");
  assert.match(html, /defaultEl\.insertAdjacentElement\('afterend',\s*alldeUiStyles\.cloneNode\(true\)\)/, "alldeUiStyles must be injected right after #_defaultStyles (before CSP meta)");
  assert.match(html, /:root\[data-allde-ui="1"\]/, "_alldeUiStyles must be scoped to data-allde-ui=1");
  assert.match(html, /@supports\s*\(\s*appearance:\s*base-select\s*\)/, "host _alldeUiStyles must own base-select picker styling");
  assert.match(html, /::-webkit-inner-spin-button/, "host _alldeUiStyles must own number spin-button suppression");
  assert.match(html, /:root\[data-allde-ui="1"\]\s*\[hidden\]\s*\{\s*display:\s*none\s*!important;/, "host _alldeUiStyles must preserve [hidden] display:none over inline-flex/inline-grid rules");
  assert.match(html, /:indeterminate::before/, "host _alldeUiStyles must style indeterminate checkboxes cleanly in both themes");
  assert.doesNotMatch(html, /input\[type="number"\]:not\(#allde-ui-wv\)/, "number input base styles must not use ID specificity that crushes compact inputs and canvas widgets");
  assert.doesNotMatch(html, /input\[type="checkbox"\][^\n{]*:not\(#allde-ui-wv\)/, "checkbox base styles must not use ID specificity that overrides page-level #id visibility rules (e.g. Memory panel .mem-sel)");
  assert.match(html, /--ad-surface-stroke:/, "host _alldeUiStyles must expose --ad-surface-stroke token");
  assert.match(html, /--ad-ease:\s*140ms\s+cubic-bezier\(0\.2,\s*0,\s*0,\s*1\)/, "host _alldeUiStyles must use 140ms Fluent deceleration curve");
  assert.match(html, /@starting-style/, "host _alldeUiStyles must animate base-select picker popover entrance");
});

test("Windows 11 Mica material, variable font stack, smooth scrolling, and calm workbench chrome are active", () => {
  const winMod = read("recovered/esm/006-main.js/module-0101.mjs");
  assert.match(winMod, /function resolveAllDeWindowMaterial\(/, "module-0101.mjs must define resolveAllDeWindowMaterial");
  assert.match(winMod, /options\.backgroundMaterial\s*=\s*winMaterial/, "module-0101.mjs must enable native backgroundMaterial on Win11");

  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-0312.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-0312.mjs"
  ]) {
    assert.match(read(rel), /Segoe UI Variable Text/, `${rel} must prioritize Segoe UI Variable Text`);
    assert.match(read(rel), /Microsoft YaHei UI/, `${rel} must include Microsoft YaHei UI for Chinese rendering`);
  }

  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-1496.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-1495.mjs"
  ]) {
    assert.match(read(rel), /\["workbench\.experimental\.modernUI"[^\]]*\]:\s*\{\s*"type":\s*"boolean",\s*"default":\s*true/, `${rel} must default workbench.experimental.modernUI to true for floating Bento layout & pill tabs`);
  }

  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-0636.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-0636.mjs"
  ]) {
    assert.match(read(rel), /\[listSmoothScrolling\]:\s*\{\s*type:\s*"boolean",\s*default:\s*true/, `${rel} must default workbench.list.smoothScrolling to true`);
  }

  for (const rel of [
    "assets/resources/app/out/vs/workbench/workbench.desktop.main.css",
    "assets/resources/app/out/vs/sessions/sessions.desktop.main.css"
  ]) {
    const css = read(rel);
    assert.match(css, /allde-fluent-polish-20261221/, `${rel} must include allde-fluent-polish-20261221`);
    assert.doesNotMatch(css, /\.part\.titlebar:hover:not\(#allde-ui-hover2\)/, `${rel} must not flash bright hover borders on macro titlebar chrome`);
    assert.doesNotMatch(css, /\.part\.statusbar:hover::after/, `${rel} must not flash bright hover borders on macro statusbar chrome`);
  }

  const darkTheme = JSON.parse(read("assets/resources/app/extensions/theme-defaults/themes/2026-dark.json"));
  assert.equal(darkTheme.colors["menu.selectionBorder"], "#00000000", "2026-dark.json must not draw a solid cyan border box around hovered menu items");
  const lightTheme = JSON.parse(read("assets/resources/app/extensions/theme-defaults/themes/2026-light.json"));
  assert.equal(lightTheme.colors["menu.selectionBorder"], "#00000000", "2026-light.json must not draw a solid blue border box around hovered menu items");
});

test("both workbench and sessions webview hosts whitelist AllDe UI viewTypes", () => {
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-4041.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-4152.mjs"
  ]) {
    const src = read(rel);
    assert.match(src, /alldeCloudPanel/, `${rel} must whitelist alldeCloudPanel`);
    assert.match(src, /alldeUi/, `${rel} must pass alldeUi flag to webview pre/index.html`);
    assert.match(src, /providers\|tools\|commands\|attachContext\|skills\|plugins\|market\|memory\|themes\|subagents\|work\|automations\|workflows\|rules\|collaboration\|personas\|usage\|software/, `${rel} must whitelist all AllDe UI viewTypes including software`);
  }
});

test("cloud server panel has no legacy inline CSS and console.css is the sole stylesheet", () => {
  const panelJs = read("recovered/cloud-extension/lib/panel.js");
  const styleMatches = [...panelJs.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)];
  assert.equal(styleMatches.length, 1, "panel.js must have exactly one <style> tag loading console.css");
  assert.match(styleMatches[0][1].trim(), /^\$\{require\('node:fs'\)\.readFileSync\(require\('node:path'\)\.join\(__dirname,\s*'console\.css'\),\s*'utf8'\)\}$/, "panel.js <style> must only inline console.css with zero legacy inline rules");
  assert.doesNotMatch(panelJs, /border-radius:\s*2px/i, "panel.js must not contain legacy 2px rules");
  assert.doesNotMatch(panelJs, /\bstyle="/i, "panel.js must not contain inline style attributes");
  assert.doesNotMatch(panelJs, /fill="currentColor"/i, "panel.js icons must use uniform 1.3px monochrome stroke SVGs like work.css");

  const consoleCss = read("recovered/cloud-extension/lib/console.css");
  assert.doesNotMatch(consoleCss, /--vscode-button-border/, "console.css must not use --vscode-button-border");
  assert.doesNotMatch(consoleCss, /::-webkit-inner-spin-button/, "console.css must rely on host _alldeUiStyles for spin-button suppression");
  assert.doesNotMatch(consoleCss, /appearance:\s*base-select/, "console.css must rely on host _alldeUiStyles for base-select");
  assert.doesNotMatch(consoleCss, /backdrop-filter:\s*blur/i, "console.css must use flat IDE toolbar rather than web blur header");
  assert.doesNotMatch(consoleCss, /var\(--border\)/, "console.css must not reference undefined --border variable");
  assert.match(consoleCss, /\.cw-toolbar\s*\{/, "console.css must implement native 38px .cw-toolbar");
  assert.match(consoleCss, /\.cw-master\s*\{/, "console.css must implement native master-detail split .cw-master");
});

test("settings modals and shared provider insights have no legacy override layers or duplicate base-select", () => {
  const mod161 = read("recovered/esm/000-extension.js/module-0161.mjs");
  assert.doesNotMatch(mod161, /\bOC_VSC_CSS\b/, "legacy OC_VSC_CSS must stay deleted");
  assert.doesNotMatch(mod161, /oc-unified-ui-v1/, "legacy oc-unified-ui-v1 patch must stay deleted");
  assert.doesNotMatch(mod161, /appearance:\s*base-select/, "module-0161 must not duplicate base-select CSS");
  assert.doesNotMatch(mod161, /::-webkit-inner-spin-button/, "module-0161 must not duplicate number spin-button CSS");
  assert.doesNotMatch(mod161, /::-webkit-scrollbar/, "module-0161 must not define legacy scrollbar hacks");
  assert.doesNotMatch(mod161, /--vscode-button-border/, "module-0161 must not use --vscode-button-border");
  assert.doesNotMatch(mod161, /\.sw span:before\{/, "OC_PROV_CSS must not define a competing .sw span:before knob alongside OC_UI_CSS .sw span:after");
  assert.match(mod161, /#left:not\(\.picking\) \.mem-row:not\(\.pk\):hover \.mem-sel\{display:inline-grid\}/, "Memory panel hover checkbox must use inline-grid to align with _alldeUiStyles");

  const insights = read("recovered/shared/provider-insights-ui.mjs");
  assert.doesNotMatch(insights, /appearance:\s*base-select/, "provider-insights-ui must not duplicate base-select CSS");
  assert.doesNotMatch(insights, /border-radius:\s*2px/, "provider-insights-ui must not use 2px control radii");
  assert.doesNotMatch(insights, /--vscode-button-border/, "provider-insights-ui must not use --vscode-button-border");
});

test("task workbench, collaboration, floatball, and web-remote-ui have no legacy competing styles", () => {
  const controlsCss = read("assets/resources/app/extensions/allde/media/task-workbench/controls.css");
  assert.doesNotMatch(controlsCss, /@supports\s*\(\s*appearance:\s*base-select\s*\)/, "controls.css must not duplicate base-select");
  assert.doesNotMatch(controlsCss, /::-webkit-inner-spin-button/, "controls.css must not duplicate number spin-button suppression");
  assert.doesNotMatch(controlsCss, /::-webkit-scrollbar/, "controls.css must not define legacy webkit scrollbars");

  for (const rel of [
    "assets/resources/app/extensions/allde/media/task-workbench/controls.css",
    "assets/resources/app/extensions/allde/media/task-workbench/work.css",
    "assets/resources/app/extensions/allde/media/task-workbench/automation.css",
    "assets/resources/app/extensions/allde/media/task-workbench/collaboration-native.css",
    "assets/resources/app/extensions/allde/media/floatball/panel.css",
    "recovered/standalone/resources/app/extensions/allde/media/task-workbench/collaboration.js",
    "recovered/esm/027-workbench.desktop.main.js/allde-tunnel-proxy-section.mjs",
    "recovered/web-remote-ui/app.css"
  ]) {
    const css = read(rel);
    assert.doesNotMatch(css, /--vscode-button-border/, `${rel} must not use --vscode-button-border (causes blue borders in Dark 2026)`);
  }

  const workCss = read("assets/resources/app/extensions/allde/media/task-workbench/work.css");
  assert.doesNotMatch(workCss, /2px 锐利几何/, "work.css must not carry stale 2px design comments");
  assert.match(workCss, /\.wk-divider\s*\{[^}]*14%,\s*transparent/, "work.css .wk-divider must use visible 14% foreground contrast");
  assert.match(workCss, /\.work-page\s+\.wk-detail-pane\s*\{[^}]*border-left:\s*1px solid var\(--wk-border-subtle\)/, "work.css .work-page .wk-detail-pane must use visible --wk-border-subtle");

  const autoCss = read("assets/resources/app/extensions/allde/media/task-workbench/automation.css");
  assert.match(autoCss, /body\.tc-body\s*\{[^}]*--tc-line:\s*var\(--oc-border-subtle\)/, "automation.css --tc-line must reference visible --oc-border-subtle (not transparent --oc-border)");

  const collabCss = read("assets/resources/app/extensions/allde/media/task-workbench/collaboration-native.css");
  assert.doesNotMatch(collabCss, /border-radius:\s*2px/, "collaboration-native.css must not use legacy 2px control radii");
  const collabHtml = read("assets/resources/app/extensions/allde/media/task-workbench/collaboration.html");
  assert.match(collabHtml, /<allde-select\b[^>]*id="workspace"/, "collaboration.html #workspace must use unified <allde-select> component");
  assert.match(collabCss, /allde-select#workspace\s*\{[^}]*border-radius:\s*6px/, "collaboration-native.css must style allde-select#workspace with 6px radius");

  const collabJs = read("recovered/standalone/resources/app/extensions/allde/media/task-workbench/collaboration.js");
  assert.doesNotMatch(collabJs, /\.tcx\s+(?:\.sb|button)\{[^}]*border-radius:\s*2px/, "collaboration.js .tcx popup must not use 2px control radii");
});

test("retired orphan legacy UI files are deleted and registered in static-assets.json", () => {
  for (const rel of [
    "assets/resources/app/extensions/allde/media/workspace-hub.html",
    "assets/resources/app/extensions/allde/media/workspace-hub.css"
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `${rel} must remain deleted`);
  }

  const manifest = JSON.parse(read("reports/static-assets.json"));
  const activePaths = new Set((manifest.files || []).map((f) => f.path));
  const retiredPaths = new Set((manifest.retiredArtifacts || []).map((f) => f.path));
  for (const rel of [
    "resources/app/extensions/allde/media/workspace-hub.html",
    "resources/app/extensions/allde/media/workspace-hub.css"
  ]) {
    assert.equal(activePaths.has(rel), false, `${rel} must not be in static-assets.json files`);
    assert.equal(retiredPaths.has(rel), true, `${rel} must be registered in static-assets.json retiredArtifacts`);
  }
});

test("UI design system doc and agent redline guardrail exist", () => {
  const spec = read("docs/ui-design-system.md");
  assert.match(spec, /_alldeUiStyles/);
  assert.match(spec, /--vscode-button-border/);
  assert.match(spec, /test:ui-system/);

  const agents = read(".allde-project/AGENTS.md");
  assert.match(agents, /docs\/ui-design-system\.md/);
  assert.match(agents, /test:ui-system/);
});

test("first-paint anti-FOUC and anti-jump boot hydration invariants hold across all panels", () => {
  const preHtml = read("assets/resources/app/out/vs/workbench/contrib/webview/browser/pre/index.html");
  assert.match(preHtml, /data-allde-boot="1"/, "pre/index.html must suppress initial CSS transitions via data-allde-boot=1");
  assert.match(preHtml, /removeAttribute\('data-allde-boot'\)/, "pre/index.html must release data-allde-boot after initial frame");

  const workAuto = read("recovered/shared/work-automation.mjs");
  assert.match(workAuto, /window\.__ALLDE_BOOT__=/, "work-automation.mjs must inject synchronous __ALLDE_BOOT__ snapshot for work and automations");
  assert.match(workAuto, /readAsset\('rich-content\.css'\)/, "work-automation.mjs must inline rich-content.css for workflows");

  const autoHtml = read("assets/resources/app/extensions/allde/media/task-workbench/automations.html");
  assert.match(autoHtml, /id="editor-form"\s+class="wk-content wk-hidden"/, "automations.html must keep #editor-form hidden until populated");

  const autoWb = read("recovered/shared/automation-workbench.mjs");
  assert.match(autoWb, /window\.__ALLDE_BOOT__=/, "automation-workbench.mjs must inject synchronous __ALLDE_BOOT__ payload");
  assert.match(autoWb, /readAsset\('collaboration-native\.css'\)/, "automation-workbench.mjs must inline collaboration-native.css");
  assert.doesNotMatch(autoWb, /body\.oc-boot\{visibility:hidden\}/, "automation-workbench.mjs must not hide collaboration body behind async state round-trip");

  const rulesJs = read("recovered/standalone/resources/app/extensions/allde/media/task-workbench/rules.js");
  assert.doesNotMatch(rulesJs, /borderRadius:\s*'2px'/, "rules.js .rv-select must not use legacy 2px borderRadius");
  assert.match(rulesJs, /__ALLDE_BOOT__/, "rules.js must hydrate synchronously from __ALLDE_BOOT__");

  const mod161 = read("recovered/esm/000-extension.js/module-0161.mjs");
  assert.match(mod161, /function ocPanelHtml\(webview,\s*bootState\s*=\s*null\)/, "ocPanelHtml must support synchronous bootState hydration");
  assert.match(mod161, /function ocWinHtml\(title,\s*body,\s*script,\s*pageCss\s*=\s*"",\s*bootMessages\s*=\s*null\)/, "ocWinHtml must support synchronous bootMessages hydration");
  assert.match(mod161, /font-family:oc-codicon;font-display:block/, "allDeAttachContextWindow codicon font must use font-display:block");
  assert.doesNotMatch(mod161, /document\.body\.classList\.add\("oc-enter"\)/, "ocWinHtml must not trigger 700ms oc-enter stagger replay");

  const cloudPanel = read("recovered/cloud-extension/lib/panel.js");
  assert.match(cloudPanel, /const bootState = \$\{initialState \? safeBootJson\(initialState\) : 'null'\}/, "cloud panel.js must hydrate synchronously from initialState");
});

test("rendered webview inline scripts and UI media scripts parse with zero JS syntax errors", () => {
  // 1. Cloud Server console rendered HTML <script>
  const { buildPanelHtml } = require(path.join(ROOT, "recovered/cloud-extension/lib/panel.js"));
  const panelHtml = buildPanelHtml("test-nonce", { profileId: "default", profiles: [] });
  const panelScripts = [...panelHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(panelScripts.length >= 1, "panel.js must emit a <script> block");
  panelScripts.forEach((m, i) => {
    assert.doesNotThrow(() => new vm.Script(m[1], { filename: `panel.js#script${i + 1}` }), `panel.js rendered <script> #${i + 1} has a JS syntax error`);
  });

  // 2. Host pre/index.html inline <script>
  const preHtml = read("assets/resources/app/out/vs/workbench/contrib/webview/browser/pre/index.html");
  const preScript = preHtml.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i);
  assert.ok(preScript, "pre/index.html must contain an inline script");
  assert.doesNotThrow(() => new vm.Script(preScript[1], { filename: "pre/index.html#script" }));

  // 3. web-remote-ui/app.js
  assert.doesNotThrow(() => new vm.Script(read("recovered/web-remote-ui/app.js"), { filename: "web-remote-ui/app.js" }));

  // 4. All standalone media JS/HTML scripts under assets & recovered/standalone
  const walk = (dir, out = []) => {
    if (!fs.existsSync(dir)) return out;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p, out);
      else if (/\.(html|js)$/i.test(ent.name)) out.push(p);
    }
    return out;
  };
  for (const relDir of [
    "assets/resources/app/extensions/allde/media",
    "recovered/standalone/resources/app/extensions/allde/media"
  ]) {
    for (const file of walk(path.join(ROOT, relDir))) {
      const rel = path.relative(ROOT, file);
      const src = fs.readFileSync(file, "utf8");
      if (file.endsWith(".html")) {
        for (const m of src.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
          if (!m[2].trim() || /application\/json/i.test(m[1])) continue;
          assert.doesNotThrow(() => new vm.Script(m[2], { filename: rel }), `${rel} inline <script> syntax error`);
        }
      } else {
        try {
          new vm.Script(src, { filename: rel });
        } catch (err) {
          if (!/Cannot use import statement|Unexpected token 'export'/.test(err.message)) {
            assert.fail(`${rel} JS syntax error: ${err.message}`);
          }
        }
      }
    }
  }
});

test("FloatBall live theme synchronization covers workbench IThemeService, IPC push, panel, picker, and screenshot overlay", () => {
  const wb2592 = read("recovered/esm/027-workbench.desktop.main.js/module-2592.mjs");
  assert.match(wb2592, /function ocFbLiveThemeSnapshot\(themeService\)/, "module-2592.mjs must resolve live theme colors directly from IThemeService");
  assert.match(wb2592, /FloatBallThemeBridgeContribution/, "module-2592.mjs must push live theme updates on onDidColorThemeChange");
  assert.match(wb2592, /allde\.floatball\.pushTheme/, "module-2592.mjs must push theme snapshots via allde.floatball.pushTheme");

  const extFb = read("recovered/esm/000-extension.js/floatball.mjs");
  assert.match(extFb, /registerCommand\("allde\.floatball\.pushTheme"/, "floatball.mjs must register allde.floatball.pushTheme");
  assert.match(extFb, /affectsConfiguration\("workbench\.colorCustomizations"\)/, "floatball.mjs must resync theme on workbench.colorCustomizations changes");
  assert.match(extFb, /readThemeJsonColors/, "floatball.mjs fallback JSON reader must resolve recursive include chains");

  const mainFb = read("recovered/esm/006-main.js/allde-floatball.mjs");
  assert.match(mainFb, /panel\.webContents\.send\("ocfb:theme"/, "allde-floatball.mjs must push live ocfb:theme updates to preloaded/open panel");
  assert.match(mainFb, /overlay\.webContents\.send\("ocfb:theme"/, "allde-floatball.mjs must push live ocfb:theme updates to screenshot overlay");

  const panelJs = read("recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js");
  assert.match(panelJs, /function applyPanelTheme\(kind,\s*tc\)/, "panel.js must apply comprehensive theme variables in applyPanelTheme");
  assert.match(panelJs, /fb\.on\("ocfb:theme"/, "panel.js must listen for live ocfb:theme IPC updates");
  assert.match(panelJs, /--vscode-quickInput-background/, "panel.js must bridge --vscode-* tokens for oc-model-picker and ink-editor");

  const panelCss = read("assets/resources/app/extensions/allde/media/floatball/panel.css");
  assert.match(panelCss, /\.ctxm\s*\{[^}]*outline:\s*none;/, "panel.css .ctxm must suppress Chromium default UA focus outline when openDrillMenu calls m.focus()");
  assert.match(panelCss, /\.ctxm:focus-visible[^{]*\{\s*outline:\s*none;\s*\}/, "panel.css must suppress :focus-visible UA ring on .ctxm popup menu containers");
});

test("split-preview drag recovery and floating Bento card margins never clobber SplitView widths or trap fixed overlays", () => {
  const dock1476 = read("recovered/esm/027-workbench.desktop.main.js/module-1476.mjs");
  assert.match(dock1476, /ocSaveOrigSplitStyle\(item\.el,\s*false\)/, "edge split preview must not save/clobber .split-view-view width/height");
  assert.match(dock1476, /__ocPreviewW/, "existingEl split restore must guard against clobbering post-drag SplitView relayout widths");

  for (const rel of [
    "assets/resources/app/out/vs/workbench/workbench.desktop.main.css",
    "assets/resources/app/out/vs/sessions/sessions.desktop.main.css"
  ]) {
    const css = read(rel);
    assert.match(css, /--modern-ui-floating-card-margin:\s*4px;/, `${rel} floating card margin must match FLOATING_PANEL_MARGIN = 4 in JS`);
    assert.match(css, /--ad-orig-sidebar-bg:\s*var\(--vscode-sideBar-background/, `${rel} must preserve theme-native colored sidebars on Bento cards`);
    assert.doesNotMatch(css, /alldePaneGlideIn[^;]*\bboth\b/, `${rel} must not leave transform fill-mode:both on .composite (traps position:fixed drag ghosts)`);
    assert.match(css, /\.monaco-workbench\.floating-panels:not\(\.modern-ui-compact\)\s+\.monaco-sash\.vertical:not\(\.part\s+\.monaco-sash\)::before\s*\{[^}]*border-radius:\s*999px;/, `${rel} must render Bento vertical sash as rounded pill inset away from 11px card corners`);
  }
});

test("runtime stability guards prevent disposed-webview crashes, closed-channel throws, EBUSY log-cleaner exceptions, and idle FloatBall IPC spam", () => {
  // 1. Central Webview postMessage & OutputChannel closed-IPC guard in module-0023.mjs
  const mod23 = read("recovered/esm/000-extension.js/module-0023.mjs");
  assert.match(mod23, /Object\.defineProperty\(webview,\s*"postMessage"/, "module-0023.mjs must wrap webview.postMessage against post-dispose rejections");
  assert.match(mod23, /const output2 = new Proxy\(rawOutput2/, "module-0023.mjs must proxy OutputChannel methods to absorb shutdown 'Channel has been closed' errors");

  // 2. Zero unguarded panel.webview.postMessage calls in module-0161.mjs, automation-workbench, work-automation, rich-media, module-0184
  const mod161 = read("recovered/esm/000-extension.js/module-0161.mjs");
  for (const line of mod161.split(/\r?\n/)) {
    if (line.includes(".webview.postMessage(")) {
      assert.match(line, /try\s*\{|Promise\.resolve\(/, `module-0161.mjs has unguarded webview.postMessage: ${line.trim()}`);
    }
  }
  for (const rel of [
    "recovered/shared/automation-workbench.mjs",
    "recovered/shared/work-automation.mjs",
    "recovered/shared/rich-media.mjs"
  ]) {
    const src = read(rel);
    assert.match(src, /safePost/, `${rel} must guard async webview.postMessage responses with safePost`);
  }
  const mod184 = read("recovered/esm/000-extension.js/module-0184.mjs");
  assert.doesNotMatch(mod184, /^\s*await this\.panel\.webview\.postMessage/m, "module-0184.mjs must guard async refresh postMessage against disposed panels");

  // 3. SharedProcess LogsDataCleaner EBUSY/EPERM resilience on Windows
  const mod61 = read("recovered/esm/008-sharedProcessMain.js/module-0061.mjs");
  assert.match(mod61, /code === "EBUSY"/, "LogsDataCleaner must gracefully skip locked EBUSY log folders on Windows");
  assert.match(mod61, /code === "EPERM"/, "LogsDataCleaner must gracefully skip EPERM log folders on Windows");

  // 4. FloatBall idle 15s ocfb:busy deduplication
  const panelJs = read("recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js");
  assert.match(panelJs, /S\.running !== lastSentBusy/, "panel.js must deduplicate unchanged setBusy IPC calls during background polling");
  const mainFb = read("recovered/esm/006-main.js/allde-floatball.mjs");
  assert.match(mainFb, /on\("ocfb:busy",\s*\(v\)\s*=>\s*\{\s*const next = !!v;\s*if \(next === busy\) return;/, "allde-floatball.mjs must ignore unchanged ocfb:busy ticks without disk log or IPC spam");
});

test("Layout Density is configured as a Settings option rather than a gear menu item", () => {
  const modernUiContrib = read("recovered/esm/027-workbench.desktop.main.js/module-3462.mjs");
  assert.doesNotMatch(modernUiContrib, /MenuRegistry\.appendMenuItem\(\s*MenuId\.GlobalActivity/, "module-3462.mjs must not append LayoutDensityMenu into the GlobalActivity gear menu");
  assert.doesNotMatch(modernUiContrib, /submenu:\s*LayoutDensityMenu/, "module-3462.mjs must not expose LayoutDensityMenu submenu in gear menu");

  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-1496.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-1495.mjs"
  ]) {
    const src = read(rel);
    assert.match(src, /\["window\.density\.layout"[^\]]*\]:\s*\{[\s\S]*?"enumItemLabels":\s*\[/, `${rel} must define window.density.layout with enumItemLabels in Settings`);
    assert.match(src, /\["window\.density\.layout"[^\]]*\]:\s*\{[\s\S]*?布局密度/, `${rel} must include Chinese search keywords on window.density.layout`);
  }

  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-1847.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-1823.mjs"
  ]) {
    const src = read(rel);
    assert.match(src, /COMMONLY_USED_SETTINGS\s*=\s*\[[\s\S]*?"window\.density\.layout"/, `${rel} must surface window.density.layout in COMMONLY_USED_SETTINGS`);
  }

  const zhPack = JSON.parse(read("assets/resources/app/extensions/vscode-language-pack-zh-hans/translations/main.i18n.json"));
  const wbContribZh = zhPack.contents?.["vs/workbench/browser/workbench.contribution"] || {};
  assert.ok(wbContribZh.windowDensityLayout, "zh-hans language pack must translate windowDensityLayout");
  assert.ok(wbContribZh["windowDensityLayout.default"], "zh-hans language pack must translate windowDensityLayout.default");
  assert.ok(wbContribZh["windowDensityLayout.compact"], "zh-hans language pack must translate windowDensityLayout.compact");
});

test("FloatBall animations eliminate hidden-window rAF stalls, double-appear races, blur-reopen menu bounce, and opacity clobbering", () => {
  const mainFb = read("recovered/esm/006-main.js/allde-floatball.mjs");
  const panelJs = read("recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js");
  const panelCss = read("assets/resources/app/extensions/allde/media/floatball/panel.css");

  // 1. Validate all generated inline <script> blocks in ocfbBallHtml, ocfbMenuHtml, ocfbTipHtml, ocfbWaitHtml parse cleanly
  const startIdx = mainFb.indexOf("var OCFB_PAD =");
  const endIdx = mainFb.indexOf("var ocfbStarted = false;");
  assert.ok(startIdx >= 0 && endIdx > startIdx, "failed to slice floatball HTML generators");
  const snippet = mainFb.slice(startIdx, endIdx);
  const sandbox = {
    installRichEditor: function () { return { reset() {}, save() {} }; },
    Buffer
  };
  vm.runInNewContext(
    snippet +
      "\nthis.ballHtml = ocfbBallHtml(2, null);" +
      "\nthis.menuHtml = ocfbMenuHtml(2, null);" +
      "\nthis.tipHtml = ocfbTipHtml(2, null);" +
      "\nthis.waitHtml = ocfbWaitHtml(2, 'loading', null);",
    sandbox
  );
  for (const [label, html] of [
    ["ocfbBallHtml", sandbox.ballHtml],
    ["ocfbMenuHtml", sandbox.menuHtml],
    ["ocfbTipHtml", sandbox.tipHtml],
    ["ocfbWaitHtml", sandbox.waitHtml]
  ]) {
    const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
    assert.ok(scripts.length >= 1, `${label} must emit inline <script>`);
    scripts.forEach((m, i) => {
      assert.doesNotThrow(() => new vm.Script(m[1], { filename: `${label}#script${i + 1}` }), `${label} script #${i + 1} syntax error`);
    });
  }

  // 2. Ball renderer uses ticket-guarded cancellable 2-rAF staging and ocfb:ensure-visible
  assert.match(mainFb, /let motionTicket=0,appearTimer=0,appearRaf1=0,appearRaf2=0;/, "ball renderer must track cancellable motionTicket and rAF/timer handles");
  assert.match(mainFb, /window\.ocfb\.on\("ocfb:ensure-visible"/, "ball renderer must handle ocfb:ensure-visible without re-staging .stage");
  assert.match(mainFb, /ballStaged:\s*\(seq\)\s*=>\s*ipcRenderer\.send\("ocfb:ball-staged",\s*seq\)/, "preload must forward seq in ballStaged(seq)");
  assert.match(mainFb, /openStaged:\s*\(seq\)\s*=>\s*ipcRenderer\.send\("ocfb:open-staged",\s*seq\)/, "preload must forward seq in openStaged(seq)");

  // 3. Main-process state machine invariants
  assert.doesNotMatch(mainFb, /if\s*\(!panelVisible\(\)\)\s*\{\s*panelOpening = false;\s*panelClosing = false;\s*\}/, "showBall must never clear panelClosing mid-collapse");
  assert.match(mainFb, /const ballPendingShow = \(\) => !!\(ballShowTimer \|\| ballStageTimer \|\| ballOpening\);/, "main process must track ballPendingShow across staging");
  assert.match(mainFb, /if\s*\(!st\.hidden && !ballPendingShow\(\) && !ballVisible\(\)\)\s*showBall\(\);/, "hidePanelNow must not double-trigger showBall while ball is already staging");
  assert.match(mainFb, /if\s*\(b\.isVisible\(\) && !wasHiding && !wasOpening\)\s*\{[\s\S]*?ocfb:ensure-visible/, "showBall must not flash an already visible healthy ball with ocfb:appear");
  assert.match(mainFb, /if\s*\(!ball\.isAlwaysOnTop\(\) \|\| why === "window"\)/, "healBall('window') must raise z-order without hide/reshow flicker");
  assert.doesNotMatch(mainFb, /if\s*\(why === "window"\)\s*reshowBall\(\);/, "healBall('window') must not call reshowBall()");
  assert.match(mainFb, /if\s*\(ballVisible\(\) && !capturing && Math\.abs\(ball\.getOpacity\(\) - cfg\.opacity\) > 0\.005\)\s*ball\.setOpacity\(cfg\.opacity\);/, "applyCfg must not override staging/hidden ball opacity");
  assert.match(mainFb, /if\s*\(panelVisible\(\) && !capturing && Math\.abs\(panel\.getOpacity\(\) - cfg\.panelOpacity\) > 0\.005\)\s*panel\.setOpacity\(cfg\.panelOpacity\);/, "applyCfg must not override staging/hidden panel opacity");
  assert.match(mainFb, /if\s*\(menuClosing \|\| Date\.now\(\) - menuBlurCloseAt < 260\)\s*return;/, "showMenu must suppress blur-then-reopen bounce when right-clicking ball to dismiss menu");

  // 4. Panel renderer & CSS layer stability
  assert.match(panelJs, /function cancelExpandRaf\(\)/, "panel.js must cancel pending expand rAFs on collapse/reset/re-expand");
  assert.match(panelJs, /fb\?\.openStaged\?\.\(ackSeq\)/, "panel.js must pass ackSeq to openStaged");
  assert.match(panelCss, /#app\s*\{[\s\S]*?will-change:\s*transform,\s*opacity;[\s\S]*?transform:\s*translate3d\(0,\s*0,\s*0\)\s*scale\(1\);/, "panel.css #app must maintain consistent 3D GPU compositing layer");
});

test("full-stack 38px toolbar unification, 5-way oc-mp model picker parity, tab hover pill cleanups, and Fluent [title] tooltips hold", () => {
  // 1. Settings & Management modals unified 38px .oc-topbar + full-width attachContext
  const mod161 = read("recovered/esm/000-extension.js/module-0161.mjs");
  assert.match(mod161, /\.oc-topbar\{[^}]*height:38px;/, "module-0161.mjs must define canonical 38px .oc-topbar");
  assert.doesNotMatch(mod161, /max-width:640px/, "attachContext must fill its modal cleanly without legacy 640px narrow wrapper");
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-1306.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-1305.mjs"
  ]) {
    const src = read(rel);
    assert.match(src, /allde\.attachContext/, `${rel} must configure modal editor dimensions for allde.attachContext`);
    assert.match(src, /subagents\|software\)\$/, `${rel} MODAL_GROUP regex must include software in both $createWebviewPanel and $reveal`);
  }

  // 2. 5-way .oc-mp Model Picker synchronization (v8, 11px outer, 6px search & pill rows)
  const fbMp = read("recovered/standalone/resources/app/extensions/allde/media/floatball/oc-model-picker.js");
  const wrMp = read("recovered/web-remote-ui/oc-model-picker.js");
  assert.equal(fbMp, wrMp, "floatball/oc-model-picker.js and web-remote-ui/oc-model-picker.js must stay byte-identical");
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-2192.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-2167.mjs",
    "recovered/standalone/resources/app/extensions/allde/media/floatball/oc-model-picker.js",
    "recovered/web-remote-ui/oc-model-picker.js"
  ]) {
    const src = read(rel);
    assert.match(src, /oc-model-picker-style-v9/, `${rel} must use oc-model-picker-style-v9`);
    assert.match(src, /border-radius:11px/, `${rel} .oc-mp must use 11px outer radius`);
    assert.match(src, /\.oc-mp-row\{[^}]*border-radius:6px/, `${rel} .oc-mp-row must use 6px inset pill rows`);
  }
  const wrAppCss = read("recovered/web-remote-ui/app.css");
  assert.match(wrAppCss, /\.oc-mp\{[\s\S]*?border-radius:11px/, "web-remote-ui/app.css .oc-mp must match 11px outer radius");
  assert.match(wrAppCss, /\.oc-mp-row\{[^}]*border-radius:6px/, "web-remote-ui/app.css .oc-mp-row must match 6px inset pill rows");

  const ctxDrop = read("recovered/esm/027-workbench.desktop.main.js/module-2554.mjs");
  assert.match(ctxDrop, /oc-ctx-dropdown-style-v2/, "module-2554.mjs .oc-cx attach context dropdown must use oc-ctx-dropdown-style-v2");
  assert.doesNotMatch(ctxDrop, /--vscode-button-border/, "module-2554.mjs .oc-cx must not use --vscode-button-border");

  // 3. Modern pill tabs: outer .tab must not paint square hover/session-tint backgrounds or opaque .tab-actions cutout
  const badgeMjs = read("recovered/esm/027-workbench.desktop.main.js/allde-chat-taskbar-badge.mjs");
  assert.match(badgeMjs, /:not\(\.modern-ui-tabs\)/, "allde-chat-taskbar-badge.mjs must scope outer .tab session tints away from .modern-ui-tabs");
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-1572.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-2007.mjs"
  ]) {
    assert.match(read(rel), /\.monaco-workbench:not\(\.modern-ui-tabs\)/, `${rel} must scope outer .tab hover background away from .modern-ui-tabs`);
  }

  // 4. Fluent Acrylic [title] tooltip upgrader in Workbench/Sessions, Webview pre/index.html, and FloatBall
  const bridgeMjs = read("recovered/shared/allde-workbench-bridge.mjs");
  assert.match(bridgeMjs, /function installAllDeFluentTooltips\(/, "allde-workbench-bridge.mjs must provide installAllDeFluentTooltips");
  assert.match(bridgeMjs, /\.ad-fluent-tooltip/, "allde-workbench-bridge.mjs must style .ad-fluent-tooltip");
  assert.match(read("assets/resources/app/out/vs/workbench/contrib/webview/browser/pre/index.html"), /\.ad-wv-tip/, "pre/index.html must upgrade [title] tooltips via .ad-wv-tip");
  assert.match(read("assets/resources/app/extensions/allde/media/floatball/panel.css"), /\.fb-tip/, "floatball/panel.css must style .fb-tip");
  assert.match(read("recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js"), /installFbTooltips/, "floatball/panel.js must upgrade [title] tooltips via installFbTooltips");

  // 5. Canonical 38px headers across Blueprint, Collaboration, Rules, Test Station, and Desktop Controls
  assert.match(read("assets/resources/app/extensions/allde/media/task-workbench/blueprint.css"), /\.bp-bar\s*\{\s*height:38px;/, "blueprint.css .bp-bar must be 38px");
  assert.match(read("assets/resources/app/extensions/allde/media/task-workbench/collaboration-native.css"), /html body\.tc-body\.oc-rd \.tc-head\s*\{\s*height:\s*38px;/, "collaboration-native.css .tc-head must be 38px");
  assert.match(read("assets/resources/app/extensions/allde/media/task-workbench/automation.css"), /body\.rv \.rv-bar\s*\{[^}]*height:\s*(?:32|38)px;/, "automation.css .rv-bar must be 32px or 38px");
  const tsSrc = read("recovered/esm/000-extension.js/test-station.mjs");
  assert.match(tsSrc, /header\{[^}]*height:38px;/, "test-station.mjs header must be 38px");
  assert.match(tsSrc, /@media \(prefers-color-scheme:light\)/, "test-station.mjs must support light color-scheme");
  assert.match(read("recovered/esm/000-extension.js/web-remote.mjs"), /@media \(prefers-color-scheme:light\)/, "web-remote.mjs status pages must support light color-scheme");
  assert.match(read("recovered/web-shim/overlay/desktop-controls.css"), /--dc-bar-height:\s*38px;/, "desktop-controls.css must use 38px bar height");

  // 6. Deep audit regressions: Light Mica 91% tint, action-widget 6px pills, tooltip anti-ghosting, inline tabs, rules pill switch, and 12px file preview
  for (const rel of [
    "assets/resources/app/out/vs/workbench/workbench.desktop.main.css",
    "assets/resources/app/out/vs/sessions/sessions.desktop.main.css"
  ]) {
    const css = read(rel);
    assert.match(css, /var\(--ad-zone-side-solid\)\s*91%,\s*transparent/, `${rel} must use >=91% solid tint on Light themes so Mica never turns muddy gray`);
    assert.match(css, /\.monaco-workbench\s+\.action-widget\s+\.monaco-list\s+\.monaco-list-row[\s\S]*?border-radius:\s*6px\s*!important/, `${rel} must style .action-widget .monaco-list-row as 6px inset pills`);
    assert.match(css, /\.session-chat-tabs-bar\s+\.chat-composite-bar-tab\s*>\s*\.chat-composite-bar-tab-actions[\s\S]*?background:\s*transparent\s*!important/, `${rel} must keep .chat-composite-bar-tab-actions transparent on hover`);
  }
  assert.match(read("recovered/shared/allde-reply-enhance.mjs"), /ensureAllDeBridgeStyles/, "allde-reply-enhance.mjs must bootstrap ensureAllDeBridgeStyles so 018-sessions gets Fluent tooltips too");
  assert.match(bridgeMjs, /let watchTimer = 0;/, "installAllDeFluentTooltips must watch detached/hidden targets so tooltips never stick");
  assert.match(bridgeMjs, /let lastMoveAt = 0;/, "installAllDeFluentTooltips must ignore synthetic stationary-cursor pointerover after modal close");
  assert.match(read("assets/resources/app/extensions/allde/media/task-workbench/work.html"), /id="view-mode"\s+class="wk-tabs-inline"/, "work.html #view-mode must use inline 2px underline tabs");
  assert.match(mod161, /\.mem-seg\{[^}]*height:38px;padding:0;border:0;border-radius:0;background:transparent/, "Memory panel #memFilt must use 38px inline underline tabs");
  assert.match(read("assets/resources/app/extensions/allde/media/task-workbench/automation.css"), /body\.rv\s+\.rule-entry-header\s+\.checkbox-label\s+input\[type="checkbox"\][\s\S]*?width:\s*(?:26|28)px\s*!important/, "Rules entry toggle must render as a 26-28px pill switch");
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/allde-file-preview.mjs",
    "recovered/esm/018-sessions.desktop.main.js/allde-file-preview.mjs"
  ]) {
    assert.doesNotMatch(read(rel), /\.oc-fp-panel\{border-radius:6px/, `${rel} .oc-fp-panel must preserve 12px modal border-radius`);
  }

  // 7. Custom Fluent DOM window controls (no native Win32 titleBarOverlay z-order bleed or OS square white-border tooltips)
  assert.match(read("recovered/esm/006-main.js/module-0096.mjs"), /if\s*\(isWindows2\s*\|\|\s*style\s*===\s*"custom"/, "006-main.js must use custom DOM window controls on Windows instead of native titleBarOverlay");
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-0515.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-0515.mjs"
  ]) {
    assert.match(read(rel), /if\s*\(isWindows\s*\|\|\s*style\s*===\s*"custom"/, `${rel} must use custom DOM window controls on Windows`);
  }
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-3779.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-3886.mjs"
  ]) {
    assert.match(read(rel), /"window\.controlsStyle":\s*\{[\s\S]*?"default":\s*"custom"/, `${rel} must default window.controlsStyle to custom`);
  }
  for (const rel of [
    "assets/resources/app/out/vs/workbench/workbench.desktop.main.css",
    "assets/resources/app/out/vs/sessions/sessions.desktop.main.css"
  ]) {
    const css = read(rel);
    assert.match(css, /\.monaco-workbench\s+\.part\.titlebar\s*\{\s*position:\s*relative;\s*isolation:\s*isolate;\s*z-index:\s*20;/, `${rel} must isolate .part.titlebar stacking context so window controls never pierce modals`);
    assert.match(css, /\.window-controls-container\s*>\s*\.window-icon\.window-close:hover[\s\S]*?#C42B1C/, `${rel} must style Fluent rounded window-close button`);
  }
  assert.doesNotMatch(bridgeMjs, /restoreTitle/, "allde-workbench-bridge.mjs must never restore native [title] attributes");
  assert.match(bridgeMjs, /sanitizeSubtree/, "allde-workbench-bridge.mjs must proactively sanitize [title] attributes across the DOM");
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-1757.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-1700.mjs"
  ]) {
    const hoverSrc = read(rel);
    const fnBlock = hoverSrc.slice(hoverSrc.indexOf("function setupNativeHover"));
    assert.doesNotMatch(fnBlock, /targetElement\.setAttribute\("title"/, `${rel} setupNativeHover must use data-ad-tip instead of native title attribute`);
  }
});

test("collaboration members view uses Master-Detail split, minimal single-card form, and Chat-parity subagent menu", () => {
  const collabHtml = read("assets/resources/app/extensions/allde/media/task-workbench/collaboration.html");
  const collabCss = read("assets/resources/app/extensions/allde/media/task-workbench/collaboration-native.css");
  const collabJs = read("recovered/standalone/resources/app/extensions/allde/media/task-workbench/collaboration.js");

  assert.match(collabHtml, /class="tc-mfilter"/, "collaboration.html must render dedicated search & filter strip in member master sidebar");
  assert.match(collabHtml, /class="tc-form-body"/, "collaboration.html #tc-form must separate scrollable .tc-form-body from sticky header & footer");
  assert.match(collabHtml, /class="tc-mcard tc-member-sheet"/, "collaboration.html must group minimal member settings into a single .tc-member-sheet card");
  assert.match(collabHtml, /class="tc-chatlike-bar"[\s\S]*?id="tc-model-btn"[\s\S]*?id="tc-model-cfg"[\s\S]*?id="tc-sub-btn"/, "collaboration.html must render Chat-parity model + config + subagent bar");
  assert.match(collabHtml, /id="tc-prompt"/, "collaboration.html must use a single unified responsibility & prompt textarea");
  assert.match(collabHtml, /id="tc-readonly"/, "collaboration.html must expose a lightweight read-only mode switch");
  assert.doesNotMatch(collabHtml, /id="tc-custom"|id="tc-allow-sub"|id="tc-paths"|id="tc-shell"|id="tc-enabled"/, "collaboration.html must not render legacy bloated member accordions or duplicate permission fields");

  assert.match(collabCss, /#page-members\s+\.tc-mmain\s*\{[\s\S]*?flex:\s*0\s+0\s+clamp\(296px,\s*32%,\s*384px\)/, "collaboration-native.css must size .tc-mmain as a responsive Master-Detail sidebar");
  assert.match(collabCss, /#page-members\s+\.tc-chatlike-bar\s*\{/, "collaboration-native.css must style the unified Chat-parity model & subagent bar");
  assert.match(collabCss, /\.tc-menu-switch\s*\{/, "collaboration-native.css must style inline toggle switches inside tcMenu for Chat-parity subagent controls");
  assert.match(collabCss, /#page-members\s+\.tc-drawer-actions\s*\{[\s\S]*?flex:\s*none/, "collaboration-native.css .tc-drawer-actions must stay pinned at the bottom of .tc-mpanel");

  assert.match(collabJs, /async function openSubagentMenu\(anchor/, "collaboration.js must provide shared Chat-parity openSubagentMenu");
  const subMenuFn = collabJs.slice(collabJs.indexOf("async function openSubagentMenu("), collabJs.indexOf("// ---------- 成员编辑"));
  for (const label of ["允许使用子代理", "最大递归深度", "同时运行上限", "子代理模型", "子代理模型配置", "模型工具", "配置", "管理子代理…"]) {
    assert.ok(subMenuFn.includes(label), `openSubagentMenu must expose Main Chat subagent menu item: ${label}`);
  }
  assert.match(collabJs, /function isMemberReadOnly\(m\)/, "collaboration.js must map lightweight read-only toggle cleanly");
  assert.match(collabJs, /function memberModelInfo\(m\)/, "collaboration.js member list must display full model names and availability status without 22-char hard truncation");
});

test("titlebar CommandCenter page buttons preload custom AllDe icon glyphs synchronously on frame 0", () => {
  const mod1476 = read("recovered/esm/027-workbench.desktop.main.js/module-1476.mjs");
  assert.ok(mod1476.includes("OC_INLINE_PAGE_ICONS_WOFF_B64"), "module-1476 must inline allde-icons.woff as base64 so Work/Automations/Blueprint icons never start blank");
  assert.ok(mod1476.includes(".codicon-allde-work:before") && mod1476.includes(".codicon-allde-automations:before") && mod1476.includes(".codicon-allde-workflows:before"), "module-1476 must inject synchronous ::before rules for custom AllDe page icons");
  assert.ok(mod1476.includes("ocPageToggleEnsureStyles();\nfor (const page of OC_PAGE_TOGGLES)"), "module-1476 must invoke ocPageToggleEnsureStyles() at module load rather than waiting for AfterRestored");
  assert.ok(mod1476.includes("registerWorkbenchContribution2(AllDePageToggleController.ID, AllDePageToggleController, WorkbenchPhase.BlockRestore)"), "AllDePageToggleController must initialize at BlockRestore");
  assert.ok(mod1476.includes('menu: [{ id: MenuId.CommandCenter, group: "navigation", order: 12, when: ContextKeyExpr.notEquals("config.allde.titleBar.buttons.tasks", false) }]'), "Tasks CommandCenter button must appear immediately alongside the other 8 page buttons without waiting for ChatContextKeys.enabled");
});

test("AllDe tooltips use Top-Layer popover and suppress behind open selects/menus with consistent z-index hierarchy", () => {
  const preHtml = read("assets/resources/app/out/vs/workbench/contrib/webview/browser/pre/index.html");
  const bridgeMjs = read("recovered/shared/allde-workbench-bridge.mjs");
  const fbJs = read("recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js");
  const fbCss = read("assets/resources/app/extensions/allde/media/floatball/panel.css");
  const mpJs = read("recovered/standalone/resources/app/extensions/allde/media/floatball/oc-model-picker.js");
  const autoCss = read("assets/resources/app/extensions/allde/media/task-workbench/automation.css");
  const collabCss = read("assets/resources/app/extensions/allde/media/task-workbench/collaboration-native.css");

  assert.match(preHtml, /tipEl\.setAttribute\('popover',\s*'manual'\)/, "webview .ad-wv-tip must use popover='manual' Top Layer");
  assert.match(preHtml, /select:open/, "webview tooltip must suppress when a select picker is open");
  assert.match(preHtml, /\.ad-wv-tip:popover-open/, "webview tooltip CSS must style :popover-open");

  assert.match(bridgeMjs, /tipNode\.setAttribute\("popover",\s*"manual"\)/, "workbench .ad-fluent-tooltip must use popover='manual' Top Layer");
  assert.match(bridgeMjs, /select:open/, "workbench tooltip must suppress when a select picker is open");
  assert.match(bridgeMjs, /\.ad-fluent-tooltip:popover-open/, "workbench tooltip CSS must style :popover-open");

  assert.match(fbJs, /tipEl\.setAttribute\("popover",\s*"manual"\)/, "floatball .fb-tip must use popover='manual' Top Layer");
  assert.match(fbJs, /select:open/, "floatball tooltip must suppress when a select picker is open");
  assert.match(fbCss, /\.fb-tip:popover-open/, "floatball tooltip CSS must style :popover-open");

  const zOf = (src, re, name) => {
    const m = src.match(re);
    assert.ok(m, `missing z-index for ${name}`);
    return Number(m[1]);
  };
  const zMenu = zOf(collabCss, /\.tc-menu\s*\{[^}]*z-index:\s*(\d+)/, ".tc-menu");
  const zCmenu = zOf(autoCss, /\.tc-cmenu,\s*\.tc-search\s*\{[^}]*z-index:\s*(\d+)/, ".tc-cmenu/.tc-search");
  const zWpop = zOf(autoCss, /\.tc-wpop\s*\{[^}]*z-index:\s*(\d+)/, ".tc-wpop");
  const zModal = zOf(collabCss, /\.tc-modal-backdrop\s*\{[^}]*z-index:\s*(\d+)/, ".tc-modal-backdrop");
  const zPicker = zOf(mpJs, /position:fixed;z-index:(\d+)/, ".oc-mp");
  const zFeedback = zOf(autoCss, /body\.tc-body \.tc-feedback:not\(:empty\)\s*\{[^}]*z-index:\s*(\d+)/, ".tc-feedback");
  assert.ok(zCmenu > 80 && zWpop > 80, "canvas context menus & popups must stack above dragging canvas nodes (z-index: 80)");
  assert.ok(zPicker > zModal && zModal > zMenu, "model picker must stack above modals and menus");
  assert.ok(zFeedback > zModal, "feedback toasts must stack above modals and menus");
});

test("collaboration chat removes redundant mode/review/popout/session-persona/session-subagent controls while preserving member-level settings", () => {
  const collabHtml = read("assets/resources/app/extensions/allde/media/task-workbench/collaboration.html");
  const collabJs = read("recovered/standalone/resources/app/extensions/allde/media/task-workbench/collaboration.js");
  const collabCss = read("assets/resources/app/extensions/allde/media/task-workbench/collaboration-native.css");
  const autoCss = read("assets/resources/app/extensions/allde/media/task-workbench/automation.css");
  const workbenchMjs = read("recovered/shared/automation-workbench.mjs");
  const portsMjs = read("recovered/shared/collab-ports.mjs");

  assert.doesNotMatch(collabHtml, /id="tc-popout"/, "collaboration.html must remove the #tc-popout button (keeping @team backend intact)");
  assert.doesNotMatch(collabJs, /sel\.id='tc-mode'|cb\.id='tc-review-req'|sb\.id='tc-chip-sub'|pe\.id='tc-chip-persona'/, "collaboration.js must not inject removed mode, review-req, or session-level subagent/persona buttons");
  assert.doesNotMatch(collabJs, /function personaMenu\b|function convSubagentsOf\b|function personaOf\b/, "collaboration.js must not keep dead session-level persona/subagent helper functions");
  assert.doesNotMatch(workbenchMjs, /async function teamBest\b|async function teamAll\b|async function teamCouncil\b|case 'teamMode':/, "automation-workbench.mjs must completely delete dead reply-mode handlers and teamMode action");
  assert.doesNotMatch(collabCss, /#tc-mode\b|#tc-popout::before|\.tc-chip-sub\.is-off/, "collaboration-native.css must not keep dead CSS selectors for removed controls");
  assert.doesNotMatch(autoCss, /\.tc-mode-sel\b|\.tc-review-sw\b/, "automation.css must not keep dead CSS selectors for removed controls");
  const drawHeadIdx = collabJs.indexOf("function drawChatHead()");
  const drawHeadEnd = collabJs.indexOf("let tcMenuRoot=", drawHeadIdx);
  const drawHeadFn = drawHeadIdx >= 0 && drawHeadEnd > drawHeadIdx ? collabJs.slice(drawHeadIdx, drawHeadEnd) : "";
  assert.ok(drawHeadFn.length > 0, "collaboration.js must define drawChatHead");
  assert.doesNotMatch(drawHeadFn, /位成员/, "collaboration.js drawChatHead must not render the 'X 位成员' subtitle");
  assert.match(collabHtml, /id="tc-chat-slot"/, "collaboration.html must mount the unified native ChatWidget slot");
  assert.match(collabJs, /api\('teamChatSlot'/, "collaboration.js must delegate chat UI/workspace/permission controls to native ChatWidget via teamChatSlot");
  assert.match(portsMjs, /ADDABLE_PROVIDER_TYPES\s*=\s*\[\s*'doc',\s*'board',\s*'note'\s*\]/, "collab-ports.mjs must expose streamlined addable provider types (共享资料, 共享看板, 便签)");
});

test("all AllDe voice surfaces unify onto local Voice Engine v2 with v2 upgrade, mic-less system mode, and aligned VAD", () => {
  const wbStt = read("recovered/esm/027-workbench.desktop.main.js/module-1348.mjs");
  const ssStt = read("recovered/esm/018-sessions.desktop.main.js/module-1347.mjs");
  const localMain = read("recovered/esm/014-localTranscriptionMain.js/module-0041.mjs");
  const pyServer = read("vendor/hark-asr/hark_asr_server.py");
  const webRemote = read("recovered/esm/000-extension.js/web-remote.mjs");
  const seeNowAsr = read("recovered/shared/see-now/asr.js");

  for (const [name, src] of [["workbench", wbStt], ["sessions", ssStt]]) {
    assert.match(src, /_getBackend\(\)\s*\{\s*return "nemo";\s*\}/, `${name} ChatSpeechToTextService must always route to AllDe local Voice Engine v2`);
    assert.match(src, /if \(harkSource !== "system"\)/, `${name} ChatSpeechToTextService must allow system-audio mode without a microphone`);
    assert.doesNotMatch(src, /_startMaiSession|_cleanupWithLanguageModel|_getGitHubToken|_awaitVoiceConnected/, `${name} ChatSpeechToTextService must not retain dead MAI cloud voice or Copilot LLM cleanup code`);
  }
  assert.doesNotMatch(localMain, /module-0040\.mjs/, "localTranscriptionMain must not import unused Foundry Local ONNX LocalTranscriptionService");
  for (const deadMod of ["module-0035.mjs", "module-0036.mjs", "module-0037.mjs", "module-0038.mjs", "module-0039.mjs", "module-0040.mjs"]) {
    assert.ok(!fs.existsSync(path.join(ROOT, "recovered/esm/014-localTranscriptionMain.js", deadMod)), `dead Foundry Local module ${deadMod} must be deleted`);
  }
  assert.match(localMain, /stopLegacyOnPort/, "localTranscriptionMain must auto-upgrade legacy v1 ASR processes to v2");
  assert.match(localMain, /start-asr\.cmd/, "localTranscriptionMain must support start-asr.cmd fallback matching FloatBall");
  assert.match(localMain, /ALLDE_SEE_NOW_ASR_KEY/, "localTranscriptionMain must forward ALLDE_SEE_NOW_ASR_KEY auth header");
  assert.match(pyServer, /self\.vad = _new_vad\(min_silence=0\.26, min_speech=0\.11, threshold=0\.35\)/, "Stream VAD must match FloatBall _shared_vad sensitivity");
  assert.match(pyServer, /if not self\.committed and not self\.partial:/, "Stream.finish must apply fallback recognition for system-only and short utterances");
  assert.match(webRemote, /loopback\/start-cancellable/, "web-remote ASR must use cancellable loopback matching FloatBall");
  assert.match(webRemote, /qSource === "system" && hasLoop/, "web-remote ASR must allow empty audio payload in system-only mode");
  assert.match(seeNowAsr, /ALLDE_VOICE_ENGINE_V2/, "see-now/asr.js must verify v2 engine and HARK_ASR_HOME matching FloatBall");
});

test("collapsed right/left/bottom edge sashes remain inside viewport, preserve edgeSnapping, and resist boot/shutdown auto-hide races", () => {
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-0625.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-0625.mjs"
  ]) {
    const src = read(rel);
    assert.match(src, /el\.classList\.toggle\("oc-edge-start"/, `${rel} must mark collapsed start-edge sashes with oc-edge-start`);
    assert.match(src, /el\.classList\.toggle\("oc-edge-end"/, `${rel} must mark collapsed end-edge sashes with oc-edge-end`);
  }

  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-1515.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-1507.mjs"
  ]) {
    const src = read(rel);
    assert.match(src, /this\._edgeSnapping = !!edgeSnapping;/, `${rel} BranchNode constructor must honor edgeSnapping argument`);
    assert.match(src, /this\.updateChildrenEvents\(\);\s*this\.updateSplitviewEdgeSnappingEnablement\(\);/, `${rel} BranchNode constructor must sync splitview edge snapping immediately`);
    assert.match(src, /if \(node instanceof _BranchNode && this\._edgeSnapping\)/, `${rel} BranchNode.addChild must propagate edgeSnapping to newly added child branches`);
    assert.doesNotMatch(src, /set edgeSnapping\(edgeSnapping\)\s*\{\s*if \(this\._edgeSnapping === edgeSnapping\)/, `${rel} BranchNode.set edgeSnapping must not short-circuit propagation to nested child branches`);
  }

  for (const rel of [
    "assets/resources/app/out/vs/workbench/workbench.desktop.main.css",
    "assets/resources/app/out/vs/sessions/sessions.desktop.main.css"
  ]) {
    const css = read(rel);
    assert.match(css, /\.monaco-sash\.vertical\.oc-edge-end:not\(\.part \.monaco-sash\)\s*\{[\s\S]*?width:\s*max\(var\(--vscode-sash-size,\s*4px\),\s*8px\)\s*!important;[\s\S]*?transform:\s*translateX\(calc\(var\(--vscode-sash-size,\s*4px\)\s*\/\s*2\s*-\s*100%\)\)\s*!important;/, `${rel} must keep collapsed right-edge vertical sash inside the viewport`);
    assert.match(css, /\.monaco-sash\.vertical\.oc-edge-start:not\(\.part \.monaco-sash\)\s*\{[\s\S]*?transform:\s*translateX\(calc\(var\(--vscode-sash-size,\s*4px\)\s*\/\s*2\)\)\s*!important;/, `${rel} must keep collapsed left-edge vertical sash inside the viewport`);
    assert.match(css, /\.monaco-sash\.horizontal\.oc-edge-end:not\(\.part \.monaco-sash\)\s*\{[\s\S]*?transform:\s*translateY\(calc\(var\(--vscode-sash-size,\s*4px\)\s*\/\s*2\s*-\s*100%\)\)\s*!important;/, `${rel} must keep collapsed bottom-edge horizontal sash inside the viewport`);
  }

  const mod3720 = read("recovered/esm/027-workbench.desktop.main.js/module-3720.mjs");
  assert.match(mod3720, /lifecycleService\?\.onWillShutdown[\s\S]*?\(globalThis\.__ocDockState \?\?= \{\}\)\.closing = true;/, "module-3720 must mark __ocDockState.closing on lifecycleService.onWillShutdown");
  const mod1602 = read("recovered/esm/027-workbench.desktop.main.js/module-1602.mjs");
  assert.match(mod1602, /else if \(!globalThis\.__ocDockState\?\.closing\)\s*\{\s*this\.layoutService\.setPartHidden\(true,\s*this\.partId\);/, "module-1602 must not hide parts during shutdown view deregistration");
  const mod1476 = read("recovered/esm/027-workbench.desktop.main.js/module-1476.mjs");
  assert.match(mod1476, /if \(globalThis\.__ocSashDragging > 0\)/, "module-1476 must defer empty-part auto-hide while user is dragging a sash");
  assert.match(mod1476, /typeof this\.layoutService\.isRestored === "function" && !this\.layoutService\.isRestored\(\)/, "module-1476 must wait for layoutService.whenRestored before auto-hiding empty parts on cold post-update boot");
});

test("Arena notifications, web-remote toasts, file preview, floatball, collaboration, and web-shim follow active light/dark themes", () => {
  for (const rel of [
    "assets/resources/app/out/vs/workbench/workbench.desktop.main.css",
    "assets/resources/app/out/vs/sessions/sessions.desktop.main.css"
  ]) {
    const css = read(rel);
    const m = css.match(/\/\* allde-arena-notifications-begin \*\/[\s\S]*?\/\* allde-arena-notifications-end \*\//);
    assert.ok(m, `${rel} must contain allde-arena-notifications block`);
    const block = m[0];
    assert.match(block, /--vscode-notifications-background/, `${rel} Arena notifications must use --vscode-notifications-background`);
    assert.match(block, /--vscode-notifications-foreground/, `${rel} Arena notifications must use --vscode-notifications-foreground`);
    assert.match(block, /--vscode-notificationCenterHeader-background/, `${rel} Arena notification center header must use --vscode-notificationCenterHeader-background`);
    assert.match(block, /--vscode-progressBar-background/, `${rel} Arena notification progress must use --vscode-progressBar-background`);
    assert.doesNotMatch(block, /rgba\(\s*(?:30,\s*31,\s*35|36,\s*37,\s*41|45,\s*47,\s*53)/, `${rel} Arena notifications must not hardcode dark slate backgrounds`);
    assert.doesNotMatch(block, /#(?:f2f2f4|a8aab2|40424a|dcebff)\b/i, `${rel} Arena notifications must not hardcode dark-only text/track hex colors`);
  }

  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-3460.mjs",
    "recovered/esm/027-workbench.desktop.main.js/module-3718.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-3454.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-3460.mjs"
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /#(?:40424a|242529)\b/i, `${rel} notification SVG icons must use theme CSS classes instead of hardcoded dark hex`);
    assert.match(src, /arena-icon-badge-bg/, `${rel} must apply theme-aware arena-icon-badge-bg class`);
  }

  const wrCss = read("recovered/web-remote-ui/app.css");
  assert.doesNotMatch(wrCss, /\.oc-at-pill\{[^}]*rgba\(36,37,41/, "web-remote .oc-at-pill must not hardcode dark background");
  assert.doesNotMatch(wrCss, /\.oc-at-tx\{[^}]*#f2f2f4/i, "web-remote .oc-at-tx must not hardcode light-on-dark text color");
  assert.match(wrCss, /\.oc-at-pill\{[^}]*--vscode-notifications-background/, "web-remote .oc-at-pill must derive background from --vscode-notifications-background");

  for (const rel of [
    "recovered/web-remote-ui/app.js",
    "recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js"
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /stroke:"#40424a"|stroke:"#242529"|fill:"#242529"/, `${rel} __ocArenaToast SVG must use theme CSS variables`);
  }

  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/allde-file-preview.mjs",
    "recovered/esm/018-sessions.desktop.main.js/allde-file-preview.mjs"
  ]) {
    const src = read(rel);
    assert.match(src, /body:has\(\.monaco-workbench\.vs,\s*\.monaco-workbench\.hc-light\)\s*\.oc-hl-kw/, `${rel} code preview must provide light-theme syntax colors`);
    assert.doesNotMatch(src, /background-color:#161618;/, `${rel} media preview backdrop must use --vscode-editor-background`);
    assert.doesNotMatch(src, /html,body\{margin:0;background:#323639;/, `${rel} PDF preview must follow --vscode-editor-background`);
  }

  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-2259.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-2234.mjs"
  ]) {
    assert.doesNotMatch(read(rel), /\.oc-art-html-stage\s*\{[^}]*background:\s*#141417;/, `${rel} .oc-art-html-stage must use --vscode-editor-background`);
  }

  const fbCss = read("assets/resources/app/extensions/allde/media/floatball/panel.css");
  assert.doesNotMatch(fbCss, /\.fb-tip\s*\{[\s\S]*?#0b0d12/, "floatball .fb-tip must not mix hardcoded dark #0b0d12");
  assert.match(fbCss, /body\.light \.lv-pill\.hearing/, "floatball .lv-pill must provide readable light-theme status colors");

  const collabCss = read("assets/resources/app/extensions/allde/media/task-workbench/collaboration-native.css");
  assert.match(collabCss, /body\.tc-body\.oc-rd:is\(\.vscode-light,\s*\.vscode-high-contrast-light\)\s*#page-members \.tc-avatar-chip\.tc-avatar-big::after/, "collaboration avatar camera badge must adapt stroke in light theme");

  const webShimCss = read("recovered/web-shim/overlay/web.css");
  assert.doesNotMatch(webShimCss, /\.oc-ws-desk-ov\s*\{[\s\S]*?background:\s*rgba\(12,\s*13,\s*15/, "web-shim .oc-ws-desk-ov must not render dark foreground on hardcoded dark overlay");
  assert.match(webShimCss, /\.oc-ws-desk-chip\.on\s*\{[^}]*--vscode-button-secondaryBackground/, "web-shim .oc-ws-desk-chip.on must use theme secondary background");
  assert.doesNotMatch(webShimCss, /\.oc-ws-desk-chip\.on\s*\{[^}]*28%,\s*#313131/, "web-shim .oc-ws-desk-chip.on must not mix directly with hardcoded #313131");
  assert.match(read("recovered/web-shim/web/index.html"), /@media\s*\(prefers-color-scheme:\s*light\)/, "web-shim boot splash must adapt to light color scheme");
  assert.match(read("recovered/web-shim/server.cjs"), /@media\s*\(prefers-color-scheme:\s*light\)/, "web-shim login page must adapt to light color scheme");
});

test("Chat, Blueprint, and Collaboration share one native ChatWidget host and turn engine, decode model labels, keep group chat all-visible, and support multi-select pinned @ chips", () => {
  const wbHost = read("recovered/esm/027-workbench.desktop.main.js/module-2565.mjs");
  const wbUsage = read("recovered/esm/027-workbench.desktop.main.js/module-2372.mjs");
  const ssUsage = read("recovered/esm/018-sessions.desktop.main.js/module-2347.mjs");
  const extTurn = read("recovered/esm/000-extension.js/module-0177.mjs");
  const autoWb = read("recovered/shared/automation-workbench.mjs");
  const collabHtml = read("assets/resources/app/extensions/allde/media/task-workbench/collaboration.html");
  const collabJs = read("recovered/standalone/resources/app/extensions/allde/media/task-workbench/collaboration.js");
  const collabCss = read("assets/resources/app/extensions/allde/media/task-workbench/collaboration-native.css");

  // 1. Unified native ChatWidget host for Blueprint & Collaboration
  assert.match(wbHost, /alldeInCollabChat/, "module-2565 must bind alldeInCollabChat context key for collaboration slots");
  assert.match(wbHost, /allde\.collab\.bindSessionResource/, "module-2565 must bind collaboration session resources");
  assert.match(wbHost, /allde\.collab\.sessionState/, "module-2565 must emit collaboration session state updates");
  assert.match(wbHost, /spec\.surface === "collab"/, "module-2565 must unify collab surface onto mountBlueprintEditor");

  // 2. Clean decoded model labels in usage panels (no managed-<id>: or URL-encoded mojibake)
  for (const [name, src] of [["workbench", wbUsage], ["sessions", ssUsage]]) {
    assert.match(src, /function cleanAllDeModelLabel\(/, `${name} usage panel must define cleanAllDeModelLabel`);
    assert.match(src, /decodeURIComponent/, `${name} usage panel must URL-decode encoded model labels`);
  }

  // 3. Native allde chat participant handles Collaboration turns through the shared runRequest engine
  assert.match(extTurn, /chatTaskBridge\.collabChat\s*=/, "module-0177 must expose collabChat bridge");
  assert.match(extTurn, /const handleCollabTurn\s*=/, "module-0177 must route collaboration sessions through handleCollabTurn");
  assert.match(extTurn, /const surfaceTurn\s*=\s*bpTurn\s*\?\?\s*collabTurn/, "module-0177 must unify bpTurn and collabTurn hooks inside runRequest");
  assert.match(extTurn, /const mergeCollabTurnUsages\s*=/, "module-0177 must aggregate multi-speaker turn usage metadata");

  // 4. Backend: all-visible group chat, pinned @ targets, direct TEAM_TOOL_DEFINITIONS, dead fake-chat branches deleted
  assert.match(autoWb, /case 'teamChatSlot':/, "automation-workbench must serve teamChatSlot");
  assert.match(autoWb, /case 'teamPinTargets':/, "automation-workbench must serve teamPinTargets");
  assert.match(autoWb, /function visibleTo\(team,memberId,channel\)\{\s*return team\.chat\.filter\(m=>\(m\.channel\|\|'group'\)===channel&&\(!m\.privateTo\|\|m\.from===memberId\|\|m\.privateTo===memberId\)\);/, "group chat messages must be visible to all employees by default");
  assert.match(autoWb, /directCaller=\{kind:'member',teamId:tid,memberId:eff\.id,channel:ch\}/, "buildCollabSpeakerSpec must bind directCaller for team_* tools");
  assert.doesNotMatch(autoWb, /case 'teamMsgAction':|case 'teamVoice':|case 'teamReadImage':|case 'teamOpenDiff':|case 'teamAttachContext':/, "automation-workbench must delete obsolete fake-chat UI action branches");

  // 5. Frontend: native #tc-chat-slot + multi-select pinned @ chips, all duplicate fake-chat UI branches deleted
  assert.match(collabHtml, /<div id="tc-chat-slot" class="tc-chat-slot"/, "collaboration.html must contain #tc-chat-slot");
  assert.doesNotMatch(collabHtml, /id="tc-messages"|id="tc-input"|id="tc-usage-pill"|class="tc-composer/, "collaboration.html must delete legacy hand-rolled fake chat DOM");
  assert.match(collabJs, /function syncChatSlot\(/, "collaboration.js must synchronize #tc-chat-slot bounds to native ChatWidget");
  assert.match(collabJs, /function togglePinTarget\(/, "collaboration.js must support toggling multi-select pinned @ members");
  assert.match(collabJs, /chip\.onclick=e=>\{e\.stopPropagation\(\);togglePinTarget\(m\.id\);\};/, "clicking top member chip must toggle pinned @ instead of jumping to DM");
  assert.doesNotMatch(collabJs, /function traceStepsGroup\(|function renderMsgFooter\(|function buildUsagePanel\(|function drawStreams\(|function drawSubChat\(|__tcCtxOpen/, "collaboration.js must delete all duplicate fake-chat UI code");
  assert.match(collabCss, /#page-chat \.tc-chat-slot\s*\{/, "collaboration-native.css must style .tc-chat-slot");
  assert.match(collabCss, /#page-chat \.tc-schip\.is-pinned\s*\{/, "collaboration-native.css must style pinned @ member chips");
  assert.doesNotMatch(collabCss, /\.tc-steps-disclosure\s*\{|\.tc-msg-footer\s*\{|\.tc-usage-popover\s*\{/, "collaboration-native.css must delete obsolete fake-chat CSS");

  // 6. Surface differentiation: Collaboration hides employee-owned ChatWidget controls (model picker, subagent picker, persona chip, single-model quota badge, fork-to-blueprint)
  const wbModelAct = read("recovered/esm/027-workbench.desktop.main.js/module-2062.mjs");
  const wbSubAct = read("recovered/esm/027-workbench.desktop.main.js/module-2203.mjs");
  const wbForkAct = read("recovered/esm/027-workbench.desktop.main.js/module-2212.mjs");
  const wbSessCtrl = read("recovered/esm/027-workbench.desktop.main.js/module-2765.mjs");
  const bpJs = read("recovered/standalone/resources/app/extensions/allde/media/task-workbench/blueprint.js");
  assert.match(wbModelAct, /ContextKeyExpr\.has\("alldeInCollabChat"\)\.negate\(\)/, "OpenModelPickerAction must hide model picker & config inside alldeInCollabChat");
  assert.match(wbSubAct, /ContextKeyExpr\.has\("alldeInCollabChat"\)\.negate\(\)/, "OcSubagentOptionsAction must hide subagent picker inside alldeInCollabChat");
  assert.match(wbForkAct, /ContextKeyExpr\.has\("alldeInCollabChat"\)\.negate\(\)/, "ForkToBlueprintAction must hide inside alldeInCollabChat");
  assert.match(wbSessCtrl, /const hidePersona = !!options\?\.hidePersona;/, "installAllDeChatSessionControls must support options.hidePersona");
  assert.match(wbHost, /installAllDeChatSessionControls\(owner, widget, host, \{ hidePersona: isCollabPanel\b/, "module-2565 must hide persona chip in collaboration ChatWidget");
  assert.match(wbHost, /\.allde-collab-chat-host \.allde-quota-chip\s*\{\s*display:\s*none !important;/, "module-2565 must hide single-model quota badge in collaboration ChatWidget");
  assert.match(extTurn, /const last = globalThis\.__ocLastChatModel;/, "resolveCollabSpeakerModel must resolve allde-follow-chat from Main Chat's last active model");

  // 7. Layering: webview hover tooltips (.ad-wv-tip) & popups cut out cleanly over native ChatWidget in both Collaboration & Blueprint
  assert.match(collabJs, /\.ad-wv-tip\.is-visible/, "collaboration.js collectSlotCutouts must include .ad-wv-tip.is-visible");
  assert.match(collabJs, /const tipAttrObs=new MutationObserver\(/, "collaboration.js must observe .ad-wv-tip visibility & position mutations");
  assert.match(bpJs, /\.ad-wv-tip\.is-visible/, "blueprint.js collectOverlayCutouts must include .ad-wv-tip.is-visible");
  assert.match(bpJs, /const tipAttrObs = new MutationObserver\(/, "blueprint.js must observe .ad-wv-tip visibility & position mutations");

  // 8. Concise DM header: hide #tc-status pill in DM/subagent and show status dot on DM avatar + concise role/state subtitle
  assert.match(collabJs, /if\(!isGroupCh\(channel\)\)\{\s*const key=channel\+'#hidden';/, "drawStatus must hide #tc-status bar in DM and subagent channels");
  assert.match(collabJs, /\$\('tc-chat-avatar'\)\.replaceChildren\(dmId\?withDot\(headAv,channel\):headAv\);/, "drawChatHead must attach live status dot to DM avatar");
  assert.match(collabJs, /\$\('tc-chat-sub'\)\.textContent=`\$\{roleName\(m\.roleId\)\} · \$\{st\.t\}`;/, "drawChatHead must render concise DM subtitle without verbose model path");
  assert.match(collabCss, /#page-chat \.tc-chat-head #tc-chat-avatar \.tc-av-wrap\s*\{/, "collaboration-native.css must position status dot on DM header avatar");
});

test("MCP tunnel proxy node table keeps vertical scrolling enabled in both workbench and sessions CSS", () => {
  for (const rel of [
    "assets/resources/app/out/vs/workbench/workbench.desktop.main.css",
    "assets/resources/app/out/vs/sessions/sessions.desktop.main.css"
  ]) {
    const css = read(rel);
    assert.doesNotMatch(
      css,
      /\.allde-bridge-tunnel-proxy-table\s*\{[^}]*overflow\s*:\s*hidden\s*;/,
      `${rel} must not set overflow: hidden on .allde-bridge-tunnel-proxy-table (blocks vertical scrolling)`
    );
    assert.match(
      css,
      /\.monaco-workbench\s+\.allde-bridge\.allde-bridge\s+\.allde-bridge-tunnel-proxy-table\s*\{[^}]*overflow-x\s*:\s*hidden\s*;[^}]*overflow-y\s*:\s*auto\s*;/,
      `${rel} must keep overflow-x: hidden and overflow-y: auto on .allde-bridge-tunnel-proxy-table`
    );
  }
  const proxySection = read("recovered/esm/027-workbench.desktop.main.js/allde-tunnel-proxy-section.mjs");
  assert.match(
    proxySection,
    /\$\{T\}\s*\{[^\n]*overflow-x:\s*hidden;\s*overflow-y:\s*auto;\s*max-height:/,
    "allde-tunnel-proxy-section.mjs must keep fixed-height vertical scroll on .allde-bridge-tunnel-proxy-table"
  );
});

test("zero native SVG <title> tooltips, Shadow DOM title leaks, or browser alert/confirm/prompt dialogs remain across AllDe UI", () => {
  // 1. AllDe canvas, charts, and flowchart surfaces must never create native SVG <title> children (which trigger Win32 white-bordered OS tooltips)
  for (const rel of [
    "recovered/standalone/resources/app/extensions/allde/media/task-workbench/unified-canvas.js",
    "recovered/standalone/resources/app/extensions/allde/media/task-workbench/collaboration.js",
    "recovered/shared/provider-insights-ui.mjs",
    "recovered/esm/000-extension.js/provider-insights-ui.mjs",
    "recovered/esm/027-workbench.desktop.main.js/module-2613.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-2588.mjs"
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /svg\(\s*['"]title['"]\s*\)/, `${rel} must use data-ad-tip instead of svg('title')`);
    assert.doesNotMatch(src, /createElementNS\([^)]*['"]title['"]\)/, `${rel} must use data-ad-tip instead of createElementNS(..., 'title')`);
    assert.doesNotMatch(src, /<(?:g|circle|rect|path)\b[^>]*>\s*<title>/i, `${rel} must use data-ad-tip instead of inline SVG <title>`);
  }

  // 2. All global tooltip interceptors (Webview, Workbench/Sessions, FloatBall, Web Remote) must sanitize SVG <title>, traverse open Shadow DOM, and respect .oc-themed-select-menu
  for (const [name, rel] of [
    ["pre/index.html", "assets/resources/app/out/vs/workbench/contrib/webview/browser/pre/index.html"],
    ["allde-workbench-bridge.mjs", "recovered/shared/allde-workbench-bridge.mjs"],
    ["floatball/panel.js", "recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js"],
    ["web-remote-ui/app.js", "recovered/web-remote-ui/app.js"]
  ]) {
    const src = read(rel);
    assert.match(src, /stripSvgTitle/, `${name} tooltip interceptor must strip and migrate SVG <title> child elements`);
    assert.match(src, /\.shadowRoot/, `${name} tooltip interceptor must traverse and observe open Shadow DOM roots`);
    assert.match(src, /\.oc-themed-select-menu/, `${name} tooltip occlusion check must include .oc-themed-select-menu`);
    assert.match(src, /composedPath/, `${name} tooltip pointerover handler must use composedPath() to pierce Shadow DOM`);
  }

  // 3. Shadow DOM ink-editor must use data-ad-tip instead of native .title assignments
  for (const rel of [
    "recovered/shared/ink-editor.mjs",
    "recovered/esm/027-workbench.desktop.main.js/ink-editor.mjs",
    "recovered/standalone/resources/app/extensions/allde/media/floatball/ink-editor.js"
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /\.\s*title\s*=/, `${rel} must use data-ad-tip instead of setting native .title inside Shadow DOM`);
    assert.match(src, /data-ad-tip/, `${rel} must populate data-ad-tip for unified Fluent tooltips`);
  }

  // 4. Web Remote, Test Station, and Desktop Controls must use unified Fluent tooltips/dialogs and 6px input radii
  const wrJs = read("recovered/web-remote-ui/app.js");
  assert.match(wrJs, /installWrTooltips/, "web-remote-ui/app.js must install Fluent tooltips");
  assert.match(wrJs, /function wrConfirm\(/, "web-remote-ui/app.js must provide themed wrConfirm modal");
  assert.doesNotMatch(wrJs, /(?<!\.)\b(?:confirm|prompt)\s*\(|window\.(?:confirm|prompt)\s*\(/, "web-remote-ui/app.js must not call native confirm()/prompt()");

  const wrCss = read("recovered/web-remote-ui/app.css");
  assert.match(wrCss, /\.ad-wr-tip\s*\{/, "web-remote-ui/app.css must style .ad-wr-tip");
  assert.match(wrCss, /\.ad-wr-modal\s*\{[^}]*border-radius:\s*12px/, "web-remote-ui/app.css must style 12px .ad-wr-modal");
  assert.doesNotMatch(wrCss, /\.monaco-inputbox\s*\{[^}]*border-radius:\s*2px/, "web-remote-ui/app.css .monaco-inputbox must not use legacy 2px radius");
  assert.doesNotMatch(wrCss, /\.oc-p40-filter-box\s*\{[^}]*border-radius:\s*2px/, "web-remote-ui/app.css .oc-p40-filter-box must not use legacy 2px radius");

  const tsMjs = read("recovered/esm/000-extension.js/test-station.mjs");
  assert.match(tsMjs, /installTsTips/, "test-station.mjs must install Fluent tooltips");
  assert.match(tsMjs, /function tsConfirm\(/, "test-station.mjs must provide themed tsConfirm dialog");
  assert.doesNotMatch(tsMjs, /if\s*\(\s*!confirm\(/, "test-station.mjs must not call native confirm()");

  const dcJs = read("recovered/web-shim/overlay/desktop-controls.js");
  assert.match(dcJs, /function dcConfirm\(/, "desktop-controls.js must provide themed dcConfirm dialog");
  assert.doesNotMatch(dcJs, /window\.(?:confirm|prompt)\s*\(/, "desktop-controls.js must not call native window.confirm()/window.prompt()");
});

test("all AllDe UI surfaces enforce single canonical pill scrollbar with zero scrollbar-width:thin or rogue overrides", () => {
  const { runUiUnifyCheck } = require("./check-ui-unify.cjs");
  const errors = runUiUnifyCheck();
  assert.deepEqual(errors, [], `UI scrollbar unification violations:\n${errors.join("\n")}`);
});
