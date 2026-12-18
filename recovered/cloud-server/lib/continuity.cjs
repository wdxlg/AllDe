'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');

exports.createContinuity = home => {
  const dir = path.join(home, 'private-archives');
  const current = path.join(dir, 'current.aes');
  let desktopBuild = '';
  let desktopBuiltAt = 0;
  try { desktopBuiltAt = Number(fs.readFileSync(path.join(__dirname, '..', 'desktop-built-at.txt'), 'utf8')) || 0; } catch {}
  try { desktopBuild = fs.readFileSync(path.join(__dirname, '..', 'desktop-build.txt'), 'utf8').trim(); } catch {}
  const jobs = path.join(process.env.ALLDE_DATA_ROOT || path.join(home, 'allde-data'), 'cloud-turns');
  function status() {
    let activeTurns = 0;
    try {
      for (const name of fs.readdirSync(jobs)) {
        if (!name.endsWith('.lease')) continue;
        if (Date.now() - fs.statSync(path.join(jobs, name)).mtimeMs < 90000) activeTurns++;
      }
    } catch (err) { if (err.code !== 'ENOENT') activeTurns = -1; }
    return { desktopBuild, desktopBuiltAt, activeTurns, continuityVersion: 1 };
  }
  // Only authenticated ciphertext. No client-supplied paths or executable content.
  function vault(body) {
    if (body === null) {
      if (!fs.existsSync(current)) throw new Error('此服务器尚无备份');
      return JSON.parse(fs.readFileSync(current, 'utf8'));
    }
    const { payload, digest } = body;
    if (typeof payload !== 'string' || payload.length < 64 || createHash('sha256').update(payload).digest('hex') !== digest) throw new Error('备份不完整');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = path.join(dir, randomUUID());
    try {
      fs.writeFileSync(tmp, JSON.stringify({payload, digest}), {mode: 0o600, flag: 'wx'});
      if (fs.existsSync(current)) fs.copyFileSync(current, path.join(dir, 'previous.aes'));
      fs.renameSync(tmp, current);
    } finally { fs.rmSync(tmp, {force: true}); }
    return { digest };
  }
  return { status, vault };
};
