#!/usr/bin/env node
'use strict';
// 从 <source>/opencode 同步更新到外部运行目录（默认 E:\opencode），绝不使用或创建 .opencode-packages。
const path = require('node:path');
const cp = require('node:child_process');

const repo = path.resolve(__dirname, '..');
const rawArgs = process.argv.slice(2);
const hasTarget = rawArgs.includes('--target');
const hasSource = rawArgs.includes('--source');
const forwarded = [
  ...(hasSource ? [] : ['--source', path.join(repo, 'opencode')]),
  ...(hasTarget ? [] : ['--target', process.env.OPENCODE_EXTERNAL_DIR || 'E:\\opencode']),
  ...rawArgs.filter((a) => a !== '--apply-when-idle' && a !== '--apply-pending')
];
const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'apply-live-update.cjs'), ...forwarded], {
  cwd: repo,
  stdio: 'inherit'
});
process.exit(r.status ?? 1);
