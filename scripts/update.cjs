'use strict';
// 唯一打包目标：<source>/allde；构建结束后清理 generated 临时目录，不产生任何其它打包目录。
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const os = require('node:os');

const root = path.resolve(__dirname, '..');
const lock = path.join(os.tmpdir(), 'allde-build-lock');
const sourceOnly = process.argv.slice(2).includes('--source-only');

const DRIFT_PREFIXES = [
  'Source changed since build:',
  'Standalone source changed:',
  'Static asset differs:',
  'Bundled default mismatch:'
];

function isRecoverableMidBuildDrift(errors) {
  return Array.isArray(errors) && errors.length > 0 && errors.every((err) => typeof err === 'string' && DRIFT_PREFIXES.some((p) => err.startsWith(p)));
}

function runScriptStep(name) {
  cp.execFileSync(process.execPath, [path.join(root, 'scripts', name)], { cwd: root, stdio: 'inherit' });
}

function runVerifyWithCatchup(maxRetries = 3) {
  for (let attempt = 0; ; attempt++) {
    try {
      runScriptStep('verify-build.cjs');
      return;
    } catch (verifyErr) {
      if (attempt >= maxRetries) throw verifyErr;
      let report = null;
      try {
        report = JSON.parse(fs.readFileSync(path.join(root, 'reports', 'build-verification.json'), 'utf8'));
      } catch {}
      const errors = Array.isArray(report?.errors) ? report.errors : [];
      if (!isRecoverableMidBuildDrift(errors)) throw verifyErr;
      const needDefaults = errors.some((e) => e.startsWith('Bundled default mismatch:'));
      console.log(`[update] mid-build source change detected (${errors.join('; ')}); running incremental catch-up #${attempt + 1}/${maxRetries}...`);
      const catchupSteps = [
        'sync-shared.cjs',
        'build-recovered.cjs',
        'copy-static-assets.cjs',
        'brand-icons.cjs',
        'build-standalone.cjs',
        ...(needDefaults ? ['copy-defaults.cjs'] : [])
      ];
      for (const step of catchupSteps) runScriptStep(step);
    }
  }
}

function main() {
  {
    const end = Date.now() + 10 * 60 * 1000;
    let told = false;
    for (;;) {
      try { fs.mkdirSync(lock); break; } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        try {
          const ownerFile = path.join(lock, 'owner.json');
          if (fs.existsSync(ownerFile)) {
            const o = JSON.parse(fs.readFileSync(ownerFile, 'utf8'));
            if (o && o.pid) {
              try { process.kill(o.pid, 0); } catch (pe) { if (pe.code !== 'EPERM') { fs.rmSync(lock, { recursive: true, force: true }); continue; } }
            }
          } else if (Date.now() - fs.statSync(lock).mtimeMs > 120 * 1000) {
            fs.rmSync(lock, { recursive: true, force: true });
            continue;
          }
        } catch {}
        if (Date.now() > end) throw Error('Build lock still held; inspect owner.json before retrying.');
        if (!told) { console.log('[update] waiting for the existing build lock (up to ten minutes)'); told = true; }
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
      }
    }
  }
  fs.writeFileSync(path.join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));

  fs.rmSync(path.join(root, 'generated'), { recursive: true, force: true });
  try {
    const preVerifySteps = [
      'rebrand.cjs',
      'brand-icons.cjs',
      'embed-legacy-migration.cjs',
      'sync-shared.cjs',
      'check-ui-unify.cjs',
      'prepare-rea.cjs',
      'build-recovered.cjs',
      'copy-static-assets.cjs',
      'brand-icons.cjs',
      'build-standalone.cjs',
      'copy-defaults.cjs',
      'verify-rea-assets.cjs'
    ];
    for (const n of preVerifySteps) runScriptStep(n);
    runVerifyWithCatchup(3);
    const postVerifySteps = [
      'copy-web-shim.cjs',
      ...(fs.existsSync(path.join(root, 'scripts', 'copy-cloud-runtime.cjs')) ? ['copy-cloud-runtime.cjs'] : []),
      ...(sourceOnly ? [] : ['publish-runtime.cjs'])
    ];
    for (const n of postVerifySteps) runScriptStep(n);
    fs.rmSync(path.join(root, 'generated'), { recursive: true, force: true });
    if (sourceOnly) {
      console.log('[update] source-only: compiled and verified');
    } else {
      const r = JSON.parse(fs.readFileSync(path.join(root, 'reports', 'runtime-update.json'), 'utf8'));
      if (!r.success) throw Error('Publish failed');
      console.log('[update] published directly to: ' + r.destination + ' (changed=' + r.changedFiles + ', unchanged=' + r.unchangedFiles + ')');
    }
  } finally {
    try { fs.rmSync(path.join(root, 'generated'), { recursive: true, force: true }); } catch {}
    try { fs.rmSync(lock, { recursive: true, force: true }); } catch {}
  }
}

if (require.main === module) {
  main();
}

module.exports = { isRecoverableMidBuildDrift };
