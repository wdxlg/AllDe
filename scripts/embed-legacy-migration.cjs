#!/usr/bin/env node
// 把 scripts/legacy-brand-migration.cjs 的源码嵌进主进程模块（静态资源不允许带 .cjs，主进程运行时写到临时目录执行）。幂等。
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.resolve(process.env.ALLDE_RECOVERY_ROOT || path.join(__dirname, '..'));
const src = fs.readFileSync(path.join(root, 'scripts', 'legacy-brand-migration.cjs'), 'utf8');
const mod = path.join(root, 'recovered', 'esm', '006-main.js', 'module-0394.mjs');
let t = fs.readFileSync(mod, 'utf8');
const line = 'const OC_LEGACY_MIGRATION = ' + JSON.stringify({ hash: crypto.createHash('sha256').update(src).digest('hex').slice(0, 12), source: src }) + ';';
const re = /^const OC_LEGACY_MIGRATION = .*;$/m;
const next = re.test(t) ? t.replace(re, () => line) : t.replace('// 旧品牌（OpenCode）数据一次性迁移', () => line + '\n// 旧品牌（OpenCode）数据一次性迁移');
if (next !== t) { fs.writeFileSync(mod, next); console.log('[embed-legacy-migration] updated'); } else console.log('[embed-legacy-migration] up to date');
