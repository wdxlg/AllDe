#!/usr/bin/env node
'use strict';
// 从 <source>/allde 同步更新到外部运行目录（默认 E:\allde），绝不使用或创建 .allde-packages。
const path = require('node:path');
const cp = require('node:child_process');

const repo = path.resolve(__dirname, '..');
const rawArgs = process.argv.slice(2);
const hasTarget = rawArgs.includes('--target');
const hasSource = rawArgs.includes('--source');
const forwarded = [
  ...(hasSource ? [] : ['--source', path.join(repo, 'allde')]),
  ...(hasTarget ? [] : ['--target', process.env.ALLDE_EXTERNAL_DIR || 'E:\\allde']),
  ...rawArgs.filter((a) => a !== '--apply-when-idle' && a !== '--apply-pending')
];
const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'apply-live-update.cjs'), ...forwarded], {
  cwd: repo,
  stdio: 'inherit'
});
process.exit(r.status ?? 1);
