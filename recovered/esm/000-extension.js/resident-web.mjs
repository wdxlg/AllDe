import * as http from 'node:http';
import { attachResidentRecovery } from './resident-recovery.mjs';
import * as fs from 'node:fs';
import * as path from 'node:path';

// This capability only exists on requests accepted by our own listener. It
// can't be asserted by adding a header to the normal Bridge or a proxy.
const clients = new WeakSet();
export const isResidentRequest = req => clients.has(req);

function privateRead(dir, name) {
  const file = path.join(dir, name);
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.size > 16384 || (process.getuid && (st.uid !== process.getuid() || (st.mode & 0o077)))) {
    throw Error('常驻配置不是当前账号的私有文件：' + name);
  }
  return fs.readFileSync(file, 'utf8').trim();
}

function formatHostBracket(host) {
  const h = String(host || '').trim().replace(/^\[|\]$/g, '');
  return h.includes(':') ? `[${h}]` : h;
}

function readHost(home) {
  const st = fs.lstatSync(home);
  if (!st.isDirectory() || !path.isAbsolute(home) || (process.getuid && (!process.getuid() || st.uid !== process.getuid() || (st.mode & 0o077)))) throw Error('常驻目录或权限无效');
  const cfg = JSON.parse(privateRead(home, 'host.json'));
  if (cfg.format !== 1 || !Number.isInteger(cfg.port) || cfg.port < 1024 || cfg.port > 65535 || !path.isAbsolute(cfg.folder)) throw Error('常驻配置无效');
  if (typeof cfg.origin !== 'string' || (cfg.origin && (new URL(cfg.origin).origin !== cfg.origin || !cfg.origin.startsWith('https://')))) throw Error('仅支持独立 HTTPS 站点');
  const publicHost = typeof cfg.publicHost === 'string' ? cfg.publicHost.trim().replace(/^\[|\]$/g, '') : '';
  if (publicHost && !/^[a-zA-Z0-9.:-]+$/.test(publicHost)) throw Error('常驻公网主机格式无效');
  const key = privateRead(home, 'web.key');
  if (!/^[a-f0-9]{48}$/.test(key)) throw Error('常驻访问口令格式无效');
  return { ...cfg, publicHost, publicAccess: Boolean(cfg.publicAccess || publicHost), key, folder: fs.realpathSync(cfg.folder) };
}

function sameWorkspace(v, cfg) {
  const roots = v.workspace.workspaceFolders;
  if (!v.workspace.isTrusted || v.env.remoteName || roots?.length !== 1 || roots[0].uri.scheme !== 'file') return false;
  try { return path.relative(cfg.folder, fs.realpathSync(roots[0].uri.fsPath)) === ''; } catch { return false; }
}

function buildAllowedOrigins(cfg) {
  const set = new Set([
    `http://127.0.0.1:${cfg.port}`,
    `http://localhost:${cfg.port}`,
    `http://[::1]:${cfg.port}`
  ]);
  if (cfg.origin) set.add(cfg.origin);
  if (cfg.publicHost) {
    const fh = formatHostBracket(cfg.publicHost);
    set.add(`http://${fh}:${cfg.port}`);
    set.add(`https://${fh}:${cfg.port}`);
  }
  return set;
}

function isReadyHostAllowed(hostHeader, cfg) {
  const h = String(hostHeader || '').trim().toLowerCase();
  if (h === `127.0.0.1:${cfg.port}` || h === `localhost:${cfg.port}` || h === `[::1]:${cfg.port}`) return true;
  if (cfg.publicHost && h === `${formatHostBracket(cfg.publicHost).toLowerCase()}:${cfg.port}`) return true;
  return false;
}

function checkOrigin(req, cfg) {
  const h = req.headers;
  const hostHdr = String(h.host || '').trim();
  if (!hostHdr) return false;
  if (cfg.origin && hostHdr === new URL(cfg.origin).host) {
    if (h['x-forwarded-proto'] !== 'https') return false;
    if (h.origin && h.origin !== cfg.origin) return false;
    if (req.method !== 'GET' && req.method !== 'HEAD' && h.origin !== cfg.origin) return false;
    return true;
  }
  const allowedOrigins = buildAllowedOrigins(cfg);
  const matchedOrigin = [...allowedOrigins].find((o) => {
    try { return new URL(o).host.toLowerCase() === hostHdr.toLowerCase(); } catch { return false; }
  });
  if (!matchedOrigin) return false;
  if (!cfg.origin && Object.keys(h).some(k => /^(?:forwarded$|x-forwarded-|x-real-ip$|cf-|via$)/.test(k))) return false;
  if (h.origin && !allowedOrigins.has(h.origin)) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD' && (!h.origin || !allowedOrigins.has(h.origin))) return false;
  return true;
}

export function registerResidentListener(v, out, dispatch) {
  const home = process.env.ALLDE_RESIDENT_HOME;
  if (!home || v.env.remoteName) return;
  const log = line => out.appendLine('[常驻工作台] ' + line);
  let cfg;
  try { cfg = readHost(home); } catch (e) { log(e.message); return; }
  let keyMtimeMs = 0;
  let keyCheckedAt = 0;
  let keyVersion = 1;
  try { keyMtimeMs = fs.statSync(path.join(home, 'web.key')).mtimeMs; } catch {}
  const currentPassword = () => {
    if (disposed) return '';
    const now = Date.now();
    if (now - keyCheckedAt >= 400) {
      keyCheckedAt = now;
      try {
        const keyPath = path.join(home, 'web.key');
        const st = fs.lstatSync(keyPath);
        if (st.mtimeMs !== keyMtimeMs) {
          const nextKey = privateRead(home, 'web.key');
          if (/^[a-f0-9]{48}$/.test(nextKey) && nextKey !== cfg.key) {
            cfg.key = nextKey;
            keyVersion++;
            log('已热加载重置后的常驻访问口令，旧网页会话已失效。');
          }
          keyMtimeMs = st.mtimeMs;
        }
      } catch {}
    }
    return cfg.key;
  };
  let disposed = false, bound = false, commandsReady = false, timer, starting = false;
  const available = () => !disposed && bound && commandsReady && sameWorkspace(v, cfg);
  let recovery;
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    const end = (code, body = '') => { res.writeHead(code, { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' }); res.end(body); };
    if (!available()) return end(503, '工作台尚未就绪');
    if (req.url === '/ready' && req.method === 'GET' && isReadyHostAllowed(req.headers.host, cfg)) return end(200, 'allde-resident-v1');
    if (!checkOrigin(req, cfg)) return end(403);
    if (req.url === '/' || req.url === '/web') { res.writeHead(302, { Location: '/web/?lite=1', 'Cache-Control': 'no-store' }); return res.end(); }
    if (!req.url?.startsWith('/web/')) return end(404);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    // No model proxy, generic Bridge tools, local auto-login or second workbench.
    clients.add(req);
    try {
      if (!dispatch(req, res) && !res.headersSent) end(404);
    } catch { if (res.headersSent) res.destroy(); else end(500); }
  });
  server.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
  server.on('error', e => {
    bound = false;
    const message = '常驻工作台监听失败：' + (e.code || e.message) + '。请核对端口和同账号的其他工作台。';
    log(message);
    void v.window.showErrorMessage(message);
  });
  function dispose() {
    if (disposed) return;
    disposed = true;
    recovery?.dispose();
    clearTimeout(timer);
    if (server.listening) server.close();
    for (const s of sockets) s.destroy();
    cfg.key = '';
  }
  async function ready() {
    if (starting || disposed || bound || !sameWorkspace(v, cfg)) return;
    starting = true;
    try {
      const commands = await v.commands.getCommands(true);
      commandsReady = ['allde.chat.floatBall','allde.chat.resolveConfirmation'].every(id => commands.includes(id));
    } catch { commandsReady = false; }
    if (disposed || !sameWorkspace(v, cfg)) return;
    if (!commandsReady) {
      starting = false;
      timer = setTimeout(ready, 2500);
      return;
    }
    const listenHost = cfg.publicAccess ? '0.0.0.0' : '127.0.0.1';
    server.listen(cfg.port, listenHost, () => {
      if (disposed) return server.close();
      bound = true;
      if (cfg.autoResume !== false) {
        try { recovery = attachResidentRecovery(v,home,cfg.folder,available,out); }
        catch (e) { log('未启用检查点恢复：' + e.message); }
      }
      log(`原生会话入口已启用 (${listenHost}:${cfg.port})，浏览器退出或电脑关机不会关闭工作台。`);
    });
  }
  const change = v.workspace.onDidChangeWorkspaceFolders(() => { if (!sameWorkspace(v, cfg)) dispose(); });
  const trust = v.workspace.onDidGrantWorkspaceTrust(() => { if (!bound && !timer) void ready(); });
  if (sameWorkspace(v, cfg)) void ready();
  else log('等待在服务器上打开并信任配置的单个项目目录。');
  return { available, password: currentPassword, passwordVersion: () => keyVersion, dispose: () => { change.dispose(); trust.dispose(); dispose(); } };
}
