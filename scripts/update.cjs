'use strict';
// 唯一打包目标：<source>/allde；构建结束后清理 generated 临时目录，不产生任何其它打包目录。
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const os = require('node:os');

const root = path.resolve(__dirname, '..');
const lock = path.join(os.tmpdir(), 'allde-build-lock');
const sourceOnly = process.argv.slice(2).includes('--source-only');

{
  const end = Date.now() + 10 * 60 * 1000;
  let told = false;
  for (;;) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try {
        const o = JSON.parse(fs.readFileSync(path.join(lock, 'owner.json'), 'utf8'));
        if (o && o.pid) {
          try { process.kill(o.pid, 0); } catch (pe) { if (pe.code !== 'EPERM') { fs.rmSync(lock, { recursive: true, force: true }); continue; } }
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
  const steps = [
    'rebrand.cjs',
    'brand-icons.cjs',
    'embed-legacy-migration.cjs',
    'sync-shared.cjs',
    'prepare-rea.cjs',
    'build-recovered.cjs',
    'copy-static-assets.cjs',
    'brand-icons.cjs',
    'build-standalone.cjs',
    'copy-defaults.cjs',
    'verify-rea-assets.cjs',
    'verify-build.cjs',
    'copy-web-shim.cjs',
    ...(fs.existsSync(path.join(root, 'scripts', 'copy-cloud-runtime.cjs')) ? ['copy-cloud-runtime.cjs'] : []),
    ...(sourceOnly ? [] : ['publish-runtime.cjs'])
  ];
  for (const n of steps) {
    cp.execFileSync(process.execPath, [path.join(root, 'scripts', n)], { cwd: root, stdio: 'inherit' });
  }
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
