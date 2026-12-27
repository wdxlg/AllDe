'use strict';
// AllDe UI unification build gate (ui-unify-gate-20261227):
// Runs in update.cjs (after sync-shared.cjs) and test-ui-system.mjs so rogue/legacy
// scrollbar overrides (scrollbar-width:thin, non-auto scrollbar-color, or divergent
// ::-webkit-scrollbar rules) can never creep back into packaged builds.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const SCAN_DIRS = [
  'recovered/shared',
  'recovered/esm/000-extension.js',
  'recovered/esm/006-main.js',
  'recovered/esm/027-workbench.desktop.main.js',
  'recovered/esm/018-sessions.desktop.main.js',
  'recovered/web-remote-ui',
  'recovered/cloud-extension',
  'assets/resources/app/extensions/allde/media'
];

// External-page Playwright screenshot helper (not AllDe UI).
const EXTERNAL_BROWSER_ALLOW = new Set([
  'recovered/esm/027-workbench.desktop.main.js/visible-browser.mjs'
]);

// Canonical scrollbar owner + isolated documents / Shadow DOM replicas that host CSS cannot pierce.
const CANONICAL_SCROLLBAR_FILES = new Set([
  'recovered/esm/027-workbench.desktop.main.js/module-0471.mjs',
  'recovered/esm/018-sessions.desktop.main.js/module-0471.mjs',
  'recovered/shared/allde-reply-enhance.mjs',
  'recovered/esm/027-workbench.desktop.main.js/allde-reply-enhance.mjs',
  'recovered/esm/018-sessions.desktop.main.js/allde-reply-enhance.mjs',
  'recovered/shared/ink-editor.mjs',
  'recovered/esm/027-workbench.desktop.main.js/ink-editor.mjs',
  'recovered/shared/rich-media.mjs',
  'recovered/esm/000-extension.js/rich-media.mjs',
  'recovered/esm/000-extension.js/web-remote.mjs',
  'recovered/esm/006-main.js/allde-floatball.mjs',
  'recovered/web-remote-ui/app.css',
  'assets/resources/app/extensions/allde/media/floatball/panel.css'
]);

function walk(dir, out = []) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'web-remote-ui.mjs') continue;
    const rel = dir + '/' + ent.name;
    if (ent.isDirectory()) walk(rel, out);
    else if (/\.(mjs|js|css|html)$/.test(ent.name)) out.push(rel);
  }
  return out;
}

function stripCssComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

function hasNonHideWebkitScrollbar(stripped) {
  const re = /::-webkit-scrollbar(?:\b|-[a-z-]+)[^{};]*\{([^}]*)\}/g;
  let m;
  while ((m = re.exec(stripped)) !== null) {
    const body = m[1].trim().replace(/\s+/g, ' ');
    if (!/^display\s*:\s*none\s*;?$/i.test(body)) {
      return m[0].slice(0, 100);
    }
  }
  return null;
}

function runUiUnifyCheck() {
  const errors = [];
  const files = [];
  for (const dir of SCAN_DIRS) walk(dir, files);

  for (const rel of files) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const stripped = stripCssComments(text);

    if (!EXTERNAL_BROWSER_ALLOW.has(rel)) {
      if (/scrollbar-width\s*:\s*thin\b/i.test(stripped)) {
        errors.push(`${rel}: forbidden "scrollbar-width: thin" (disables unified ::-webkit-scrollbar pill in Chromium)`);
      }
      if (/scrollbar-color\s*:\s*(?!auto\b)\S[^;}"']*/i.test(stripped)) {
        errors.push(`${rel}: forbidden non-auto "scrollbar-color" (disables unified ::-webkit-scrollbar pill in Chromium)`);
      }
    }

    if (CANONICAL_SCROLLBAR_FILES.has(rel)) {
      if (!/width\s*:\s*10px/i.test(stripped) || !/border-radius\s*:\s*999px/i.test(stripped) || !/background-clip\s*:\s*padding-box/i.test(stripped)) {
        errors.push(`${rel}: canonical/isolated scrollbar replica drifted from 10px pill spec (width:10px, border-radius:999px, background-clip:padding-box)`);
      }
    } else {
      const rogue = hasNonHideWebkitScrollbar(stripped);
      if (rogue) {
        errors.push(`${rel}: rogue ::-webkit-scrollbar styling outside canonical scrollbar owners (${rogue})`);
      }
    }
  }

  return errors;
}

if (require.main === module) {
  const errors = runUiUnifyCheck();
  if (errors.length) {
    console.error('[check-ui-unify] FAILED:\n' + errors.map((e) => '  - ' + e).join('\n'));
    process.exit(1);
  }
  const cp = require('node:child_process');
  const testRes = cp.spawnSync(process.execPath, ['--test', path.join(ROOT, 'scripts', 'test-ui-system.mjs')], {
    cwd: ROOT,
    stdio: 'inherit'
  });
  if (testRes.status !== 0) {
    console.error('[check-ui-unify] FAILED: test-ui-system.mjs detected UI unification regressions.');
    process.exit(testRes.status || 1);
  }
  console.log('[check-ui-unify] OK (all 27 UI unification & scrollbar invariants verified)');
}

module.exports = { runUiUnifyCheck };
