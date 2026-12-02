'use strict';
// 清理任何历史残留的非 opencode 打包目录，保证源码下仅保留 <source>/opencode。
const fs = require('node:fs');
const path = require('node:path');
module.exports = function postPublish(root) {
  for (const extra of ['.opencode-packages', '.update-stage', '.update-backup', '.pending-update.json', 'opencode.next']) {
    try { fs.rmSync(path.join(root, extra), { recursive: true, force: true }); } catch {}
  }
};
