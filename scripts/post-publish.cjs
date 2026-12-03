'use strict';
// 清理任何历史残留的非 allde 打包目录，保证源码下仅保留 <source>/allde。
const fs = require('node:fs');
const path = require('node:path');
module.exports = function postPublish(root) {
  for (const extra of ['.allde-packages', '.update-stage', '.update-backup', '.pending-update.json', 'allde.next']) {
    try { fs.rmSync(path.join(root, extra), { recursive: true, force: true }); } catch {}
  }
};
