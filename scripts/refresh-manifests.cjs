#!/usr/bin/env node
// 改名（rebrand）后刷新所有带 sha256 的清单：条目里的文件内容/路径变了，就重算哈希与字节数。
// 只更新能在磁盘上找到对应文件的条目；找不到的原样保留。defaults/manifest.json 变化时
// 把旧清单的哈希登记进 copy-defaults.cjs 的 TRUSTED_RETIREMENTS（改名等于退役旧路径）。
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const root = path.resolve(process.env.ALLDE_REBRAND_ROOT || path.join(__dirname, '..'));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const files = cp.execFileSync('git', ['ls-files', '-z', '--', '*.json'], { cwd: root, maxBuffer: 1 << 28 }).toString('utf8').split('\0').filter(Boolean);
if (fs.existsSync(path.join(root, 'reports', 'baseline-manifest.json')) && !files.includes('reports/baseline-manifest.json')) files.push('reports/baseline-manifest.json');
const cache = new Map();
const hashOf = f => { if (!cache.has(f)) { const b = fs.readFileSync(f); cache.set(f, { sha256: sha(b), bytes: b.length }); } return cache.get(f); };
let total = 0; const changedManifests = [];
for (const rel of files) {
  const abs = path.join(root, rel);
  let text; try { text = fs.readFileSync(abs, 'utf8'); } catch { continue; }
  if (/(^|\/)modules\.json$/.test(rel)) continue; // 模块来源清单记录的是原始哈希，不刷新
  if (!/"sha256"\s*:/.test(text) || text.length > 60 << 20) continue;
  let json; try { json = JSON.parse(text); } catch { continue; }
  const bases = [path.dirname(abs), root, path.join(root, 'vendor', 'base'), path.join(root, 'defaults'), path.join(root, 'assets')];
  let n = 0;
  (function walk(o) {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== 'object') return;
    const pk = ['path', 'file', 'rel'].find(k => typeof o[k] === 'string');
    if (pk && typeof o.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(o.sha256)) {
      for (const b of bases) {
        const f = path.resolve(b, ...o[pk].split(/[\\/]/));
        if (!f.startsWith(path.resolve(b)) || !fs.existsSync(f) || !fs.statSync(f).isFile()) continue;
        const h = hashOf(f);
        if (h.sha256 !== o.sha256.toLowerCase()) { o.sha256 = h.sha256; if (typeof o.bytes === 'number') o.bytes = h.bytes; if (typeof o.size === 'number') o.size = h.bytes; n++; }
        break;
      }
    }
    for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v);
  })(json);
  if (n) {
    const indent = /^\{\n( +)"/.exec(text); const out = JSON.stringify(json, null, indent ? indent[1].length : 0) + (text.endsWith('\n') ? '\n' : '');
    fs.writeFileSync(abs, out); total += n; changedManifests.push(rel + ' (' + n + ')');
    if (rel === 'defaults/manifest.json') {
      const cd = path.join(root, 'scripts', 'copy-defaults.cjs');
      let t = fs.readFileSync(cd, 'utf8');
      const olds = [sha(Buffer.from(text, 'utf8'))];
      try { olds.push(sha(cp.execFileSync('git', ['show', 'HEAD:defaults/manifest.json'], { cwd: root }))); } catch {}
      for (const h of olds) if (!t.includes(h)) t = t.replace("const TRUSTED_RETIREMENTS = new Set([", `const TRUSTED_RETIREMENTS = new Set(['${h}',`);
      fs.writeFileSync(cd, t);
    }
  }
}
console.log('[refresh-manifests]', total, 'entries', JSON.stringify(changedManifests));
