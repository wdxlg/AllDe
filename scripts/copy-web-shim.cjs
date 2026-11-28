// Additive publish step (update.cjs, after verify-build): ships the web version next to the desktop build.
//   recovered/web-shim            -> <build>/web-shim            (server, shim, overlay, test)
//   recovered/web-shim/launch/*.cmd -> <build>/Start-OpenCode-Web.cmd, Stop-OpenCode-Web.cmd
// Only source files are copied; runtime state stays in opencode/data/web-shim (user data, never published).
'use strict';
const fs = require('fs'), path = require('path');
const root = process.env.OPENCODE_RECOVERY_ROOT || path.resolve(__dirname, '..');
const target = path.join(root, 'generated', 'source-build');
const src = path.join(root, 'recovered', 'web-shim');
if (!fs.existsSync(target) || !fs.existsSync(path.join(src, 'server.cjs'))) { console.log('[web-shim] nothing to copy (no generated/source-build or recovered/web-shim)'); process.exit(0); }
const dst = path.join(target, 'web-shim');
fs.rmSync(dst, { recursive: true, force: true });
let n = 0;
fs.cpSync(src, dst, { recursive: true, filter: (s) => { const b = path.basename(s); const keep = !/^(node_modules|\.git)$/.test(b) && !/\.(log|bak|orig|tmp)$/i.test(b) && !fs.lstatSync(s).isSymbolicLink(); if (keep && fs.statSync(s).isFile()) { n++; } return keep; } });
for (const f of ['Start-OpenCode-Web.cmd', 'Stop-OpenCode-Web.cmd']) { fs.copyFileSync(path.join(src, 'launch', f), path.join(target, f)); n++; }
console.log(`[web-shim] copied ${n} files into ${path.relative(root, target)} (web-shim/, Start-OpenCode-Web.cmd, Stop-OpenCode-Web.cmd)`);
