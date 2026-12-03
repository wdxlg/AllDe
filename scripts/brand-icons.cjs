#!/usr/bin/env node
// AllDe branding: put the AllDe icon on the parts of the runtime that come from the fixed base
// (vendor/base is not tracked): the root .ico, the .exe's embedded icon and the Start tile colour.
// Everything else (letterpress, logos, web icons, code.ico, tiles) is a tracked asset under assets/.
// Runs after copy-static-assets.cjs. Idempotent: an exe already patched with this .ico is skipped.
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const root = process.env.OPENCODE_RECOVERY_ROOT || path.resolve(__dirname, '..');
const target = path.join(root, 'generated', 'source-build');
const branding = path.join(root, 'assets', 'branding');
const ico = path.join(branding, 'OpenCode.ico');
const exe = path.join(target, 'OpenCode.exe');
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
if (!fs.existsSync(exe)) throw Error('Run build-recovered first: ' + exe);
if (!fs.existsSync(ico)) throw Error('Branding icon missing: ' + ico);

fs.copyFileSync(ico, path.join(target, 'OpenCode.ico'));

const ve = path.join(target, 'OpenCode.VisualElementsManifest.xml');
if (fs.existsSync(ve)) {
  const text = fs.readFileSync(ve, 'utf8'), next = text.replace(/BackgroundColor="#[0-9A-Fa-f]{6}"/, 'BackgroundColor="#0F172A"');
  if (next !== text) fs.writeFileSync(ve, next);
}

const stateFile = path.join(root, 'generated', 'brand-icons.json');
const icoHash = sha(ico);
let state = {};
try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch {}
if (state.icoHash === icoHash && state.exeHash === sha(exe)) {
  console.log('[brand-icons] exe icon already AllDe');
} else {
  if (process.platform !== 'win32') throw Error('Patching the exe icon needs Windows');
  const tool = path.join(root, 'generated', 'tools', 'set-exe-icon.exe');
  const src = path.join(branding, 'set-exe-icon.cs');
  if (!fs.existsSync(tool) || fs.statSync(tool).mtimeMs < fs.statSync(src).mtimeMs) {
    fs.mkdirSync(path.dirname(tool), { recursive: true });
    const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    cp.execFileSync(csc, ['/nologo', '/optimize', '/out:' + tool, src], { stdio: 'inherit' });
  }
  cp.execFileSync(tool, [exe, ico], { stdio: 'inherit' });
  fs.writeFileSync(stateFile, JSON.stringify({ icoHash, exeHash: sha(exe), at: new Date().toISOString() }, null, 2) + '\n');
}
console.log('[brand-icons] done');
