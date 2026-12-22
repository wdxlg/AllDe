// Additive publish step (update.cjs, after verify-build): ships the web version next to the desktop build.
//   recovered/web-shim            -> <build>/web-shim            (server, shim, overlay, test)
//   recovered/web-shim/launch/*.cmd -> <build>/Start-AllDe-Web.cmd, Stop-AllDe-Web.cmd
// Only source files are copied; runtime state stays in allde/data/web-shim (user data, never published).
'use strict';
const fs = require('fs'), path = require('path');
const root = process.env.ALLDE_RECOVERY_ROOT || path.resolve(__dirname, '..');
const target = path.join(root, 'generated', 'source-build');
const src = path.join(root, 'recovered', 'web-shim');
if (!fs.existsSync(path.join(src, 'server.cjs'))) { throw new Error('Missing web-shim server'); }
// Do not ship a working shell with no usable AllDe extension behind it.
require(path.join(src, 'lib', 'extension-profile.cjs')).readAllDe(path.join(target, 'resources', 'app', 'extensions', 'allde'));
const dst = path.join(target, 'web-shim');
fs.rmSync(dst, { recursive: true, force: true });
let n = 0;
fs.cpSync(src, dst, { recursive: true, filter: (s) => { const b = path.basename(s); const keep = !/^(node_modules|\.git)$/.test(b) && !/\.(log|bak|orig|tmp)$/i.test(b) && !fs.lstatSync(s).isSymbolicLink(); if (keep && fs.statSync(s).isFile()) { n++; } return keep; } });
for (const f of ['Start-AllDe-Web.cmd', 'Stop-AllDe-Web.cmd']) { fs.copyFileSync(path.join(src, 'launch', f), path.join(target, f)); n++; }
console.log(`[web-shim] copied ${n} files into ${path.relative(root, target)} (web-shim/, Start-AllDe-Web.cmd, Stop-AllDe-Web.cmd)`);

// Shift the large, repeated first-visit transform out of the request path.
// Only the installed workbench is used here, never configuration or user data.
const zlib = require('node:zlib'), crypto = require('node:crypto');
const esbuild = require(path.join(root, 'toolchain', 'node_modules', 'esbuild'));
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
const compiler = path.join(dst, 'lib', 'workbench-bundle.cjs');
const desktop = fs.readFileSync(path.join(target, 'resources', 'app', 'out', 'vs', 'workbench', 'workbench.desktop.main.js'));
const warnings = [];
const patchedStr = require(compiler).patchWorkbench(desktop.toString('utf8'), 'workbench.desktop.main', warnings);
for (const warning of warnings) console.warn('[web-shim] ' + warning);
// Minify the web-only prebuilt bundle (preserving class/function names via keepNames:true) to cut
// plain-HTTP gzip transfer size by ~30% and browser JS parse size by ~46% without touching desktop files.
const minJs = esbuild.transformSync(patchedStr, {
  loader: 'js',
  minify: true,
  keepNames: true,
  legalComments: 'none',
  target: 'es2022',
  format: 'esm'
});
const web = Buffer.from(minJs.code, 'utf8');
const dir = path.join(dst, 'prebuilt');
fs.mkdirSync(dir, { recursive: true });
const manifest = { compiler: digest(fs.readFileSync(compiler)), source: digest(desktop), patched: digest(web) };
for (const encoding of ['br', 'gzip']) {
  const bytes = encoding === 'br'
    ? zlib.brotliCompressSync(web, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT } })
    : zlib.gzipSync(web, { level: 9 });
  fs.writeFileSync(path.join(dir, 'workbench.js.' + encoding), bytes);
  manifest[encoding] = digest(bytes);
  console.log(`[web-shim] prebuilt js ${encoding}: ${desktop.length} -> ${web.length} (min) -> ${bytes.length} bytes`);
}
const desktopCssPath = path.join(target, 'resources', 'app', 'out', 'vs', 'workbench', 'workbench.desktop.main.css');
if (fs.existsSync(desktopCssPath)) {
  const desktopCss = fs.readFileSync(desktopCssPath);
  const minCss = Buffer.from(esbuild.transformSync(desktopCss.toString('utf8'), { loader: 'css', minify: true, legalComments: 'none' }).code, 'utf8');
  manifest.cssSource = digest(desktopCss);
  for (const encoding of ['br', 'gzip']) {
    const bytes = encoding === 'br'
      ? zlib.brotliCompressSync(minCss, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT } })
      : zlib.gzipSync(minCss, { level: 9 });
    fs.writeFileSync(path.join(dir, 'workbench.css.' + encoding), bytes);
    manifest[encoding === 'br' ? 'cssBr' : 'cssGzip'] = digest(bytes);
    console.log(`[web-shim] prebuilt css ${encoding}: ${desktopCss.length} -> ${minCss.length} (min) -> ${bytes.length} bytes`);
  }
}
fs.writeFileSync(path.join(dir, 'workbench.json'), JSON.stringify(manifest) + '\n');
