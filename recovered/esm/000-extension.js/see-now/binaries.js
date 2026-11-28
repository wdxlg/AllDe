// Modified for OpenCode (2026-11-10): DSH paths removed. See SOURCE.json.
/**
 * binaries.js — 找 ffmpeg 在哪（OpenCode 取用版）。
 *
 * 取自 dsh-see-now src/binaries.js（Apache-2.0）。改动：去掉 DSH_FFMPEG_PATH / DSH_FFMPEG_DIR /
 * $DSH_HOME/tools/ffmpeg 等 DSH 路径，改为 OpenCode 自己的环境变量；找不到时由 ensureManagedFfmpeg 下载一份固定版本（ffmpeg 6.1.1 essentials，约 30 MB，校验 sha256）到
 * %LOCALAPPDATA%\OpenCode\tools\ffmpeg（OpenCode 2026-11-27）。
 *
 * 优先级：
 *  1. OPENCODE_SEE_NOW_FFMPEG（ffmpeg 可执行文件绝对路径）
 *  2. FFMPEG_PATH（同上，通用写法）
 *  3. OPENCODE_SEE_NOW_FFMPEG_DIR（含 ffmpeg 的目录）
 *  4. OpenCode 自己下载的那份（%LOCALAPPDATA%\OpenCode\tools\ffmpeg\ffmpeg.exe，存在时）
 *  5. 裸 `ffmpeg`，交给 PATH
 *
 * 注意：OpenCode 安装目录里的 ffmpeg.dll 是 Electron 的媒体解码库，不是 ffmpeg 命令行，不能代替 ffmpeg.exe。
 */

import { join } from 'node:path';
import { existsSync, statSync, mkdirSync, createWriteStream, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import https from 'node:https';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const exe = (platform) => (platform === 'win32' ? '.exe' : '');

/**
 * @param {{env?:NodeJS.ProcessEnv, platform?:NodeJS.Platform}} [opts]
 * @returns {{path:string, source:string}}
 */
export function resolveFfmpeg({ env = process.env, platform = process.platform } = {}) {
  const name = `ffmpeg${exe(platform)}`;
  if (env.OPENCODE_SEE_NOW_FFMPEG) return { path: env.OPENCODE_SEE_NOW_FFMPEG, source: 'OPENCODE_SEE_NOW_FFMPEG' };
  if (env.FFMPEG_PATH) return { path: env.FFMPEG_PATH, source: 'FFMPEG_PATH' };
  if (env.OPENCODE_SEE_NOW_FFMPEG_DIR) return { path: join(env.OPENCODE_SEE_NOW_FFMPEG_DIR, name), source: 'OPENCODE_SEE_NOW_FFMPEG_DIR' };
  if (platform === 'win32') {
    const managed = managedFfmpegPath(env);
    try { if (existsSync(managed) && statSync(managed).size > 0) return { path: managed, source: 'OpenCode' }; } catch { /* unreadable */ }
  }
  return { path: name, source: 'PATH' };
}

// ---- OpenCode: first-use download (Windows) ----
// ffmpeg-static b6.1.1 = gyan.dev ffmpeg 6.1.1 essentials (gdigrab, ddagrab, dshow), gzip of ffmpeg.exe.
// npmmirror first (reachable in mainland China), then the upstream GitHub release. Pinned by sha256.
export const MANAGED_FFMPEG = Object.freeze({
  version: '6.1.1 essentials (gyan.dev, via ffmpeg-static b6.1.1)',
  sha256: '04e1307997530f9cf2fe35cba2ca7e8875ca91da02f89d6c7243df819c94ad00',
  sources: Object.freeze([
    'https://registry.npmmirror.com/-/binary/ffmpeg-static/b6.1.1/ffmpeg-win32-x64.gz',
    'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-win32-x64.gz',
  ]),
});

export function managedFfmpegPath(env = process.env) {
  const base = env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
  return join(base, 'OpenCode', 'tools', 'ffmpeg', 'ffmpeg.exe');
}

function fetchGunzipTo(url, file, { signal, onProgress, redirects = 5 } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'opencode-see-now' }, timeout: 30_000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        resolve(fetchGunzipTo(new URL(res.headers.location, url).toString(), file, { signal, onProgress, redirects: redirects - 1 }));
        return;
      }
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`HTTP ${res.statusCode}`)); return; }
      const total = Number(res.headers['content-length']) || 0;
      let got = 0;
      const hash = crypto.createHash('sha256');
      const gunzip = zlib.createGunzip();
      const out = createWriteStream(file);
      res.on('data', (c) => { got += c.length; onProgress?.(got, total); });
      gunzip.on('data', (c) => hash.update(c));
      const fail = (e) => { req.destroy(); out.destroy(); reject(e); };
      res.on('error', fail); gunzip.on('error', fail); out.on('error', fail);
      out.on('finish', () => resolve(hash.digest('hex')));
      res.pipe(gunzip).pipe(out);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    signal?.addEventListener?.('abort', () => req.destroy(new Error('aborted')), { once: true });
  });
}

let managedDownload = null;
/** Download the pinned ffmpeg.exe once (shared by concurrent callers). Resolves to its path. */
export function ensureManagedFfmpeg({ env = process.env, platform = process.platform, signal, onProgress } = {}) {
  if (platform !== 'win32') return Promise.reject(new Error('automatic ffmpeg download is Windows-only'));
  const target = managedFfmpegPath(env);
  if (existsSync(target)) return Promise.resolve(target);
  if (!managedDownload) {
    managedDownload = (async () => {
      mkdirSync(join(target, '..'), { recursive: true });
      const part = `${target}.part`;
      const errors = [];
      for (const url of MANAGED_FFMPEG.sources) {
        try {
          const sha = await fetchGunzipTo(url, part, { signal, onProgress });
          if (sha !== MANAGED_FFMPEG.sha256) throw new Error(`sha256 mismatch (${sha.slice(0, 12)}…)`);
          renameSync(part, target);
          return target;
        } catch (e) {
          errors.push(`${new URL(url).host}: ${e?.message ?? e}`);
          try { rmSync(part, { force: true }); } catch { /* ignore */ }
          if (signal?.aborted) break;
        }
      }
      throw new Error(`ffmpeg 下载失败（${errors.join('；')}）`);
    })().finally(() => { managedDownload = null; });
  }
  return managedDownload;
}
