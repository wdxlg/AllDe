// Private desktop <-> full Web extension host. The browser only receives
// LanguageModelChatInformation. Provider secrets and upstream URLs stay here.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const loopback = '127.0.0.1';
const nonce = () => randomBytes(32).toString('hex');
const discovery = home => path.join(home, 'desktop-models.json');
function readPrivate(file) {
  try {
    const stat = fs.lstatSync(file);
    if (stat.isFile() && stat.size < 4096) return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch { /* not connected */ }
}
function authorized(req, key) {
  const supplied = Buffer.from(req.headers.authorization || '');
  const expected = Buffer.from('Bearer ' + key);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
function fail(res, status) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify({ error: { message: '桌面模型连接不可用，请检查本机 AllDe 和网页访问权限。' } }));
}

// Only the protocol endpoints and model IDs selected on the desktop can be
// used. Never forward a caller-supplied destination, cookies or auth headers.
async function forward(req, res, entry, endpoint, query, stillAllowed) {
  const target = new URL(entry.route[endpoint]);
  if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password) return fail(res, 400);
  for (const [k, v] of query) {
    if (!/^(?:key|token|api[-_]?key|access_token|authorization)$/i.test(k)) target.searchParams.set(k, v);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024 * 1024) return fail(res, 413);
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  let model;
  try { model = JSON.parse(body.toString('utf8')).model; } catch { return fail(res, 400); }
  if (model !== entry.model || res.destroyed || !stillAllowed()) return fail(res, 403);
  const headers = { 'content-type': 'application/json' };
  for (const name of ['accept', 'anthropic-version', 'anthropic-beta', 'openai-beta', 'x-session-id', 'x-conversation-id', 'x-grok-conv-id', 'x-allde-quota-turn', 'x-allde-route']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }
  if (entry.apiKey) {
    headers.authorization = 'Bearer ' + entry.apiKey;
    if (endpoint === 'messages') headers['x-api-key'] = entry.apiKey;
  }
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  const upstream = await fetch(target, { method: 'POST', headers, body, redirect: 'error', signal: controller.signal });
  const responseHeaders = { 'cache-control': 'no-store' };
  for (const name of ['content-type', 'retry-after', 'x-request-id']) {
    if (upstream.headers.has(name)) responseHeaders[name] = upstream.headers.get(name);
  }
  res.writeHead(upstream.status, responseHeaders);
  if (!upstream.body) return res.end();
  await pipeline(Readable.fromWeb(upstream.body), res);
}

export function serveDesktopModels({ home, provider, verifyLease, log }) {
  const file = discovery(home);
  const access = path.join(home, 'full-model-access.json');
  const activeEpoch = () => {
    try { return verifyLease(readPrivate(access) || {}); } catch { return undefined; }
  };
  let active;
  function stop() {
    if (!active) return;
    const { server, key } = active;
    active = undefined;
    server.close();
    server.closeAllConnections?.();
    try { if (readPrivate(file)?.key === key) fs.unlinkSync(file); } catch {}
  }
  function publish(state) {
    if (active !== state || !state.server.listening) return;
    const { key, revision, epoch } = state;
    const tmp = file + '.' + process.pid + '.tmp';
    try {
      // A short-lived local catalog capability, not a provider key. It is
      // invalidated on disconnect and never placed in the web profile.
      fs.writeFileSync(tmp, JSON.stringify({ port: state.server.address().port, pid: process.pid, key, revision, epoch }), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch { log('无法发布本机模型目录。'); stop(); }
  }
  async function catalog(state) {
    const revision = state.revision;
    const rows = await provider.desktopModelCatalog();
    if (active !== state || revision !== state.revision) throw Error('catalog changed');
    const models = [];
    for (const { info, runtime, route, group } of rows) {
      if (group) { models.push({ info, group }); continue; }
      const { apiKey, baseUrl, ...options } = runtime;
      const id = nonce();
      const key = nonce();
      state.routes.set(id, { key, apiKey, route, model: runtime.model });
      models.push({ info, runtime: { ...options, apiKey: key, baseUrl: `http://${loopback}:${state.server.address().port}/${id}/v1` } });
    }
    return JSON.stringify({ revision, models });
  }
  async function handle(state, req, res) {
    const allowed = () => state === active && state.epoch === activeEpoch();
    if (req.headers.origin || req.headers.host !== `${loopback}:${state.server.address().port}` || !allowed()) return fail(res, 403);
    if (req.method === 'GET' && req.url === '/catalog' && authorized(req, state.key)) {
      const pending = state.catalog ??= catalog(state);
      let payload;
      try { payload = await pending; }
      catch (err) { if (state.catalog === pending) state.catalog = undefined; throw err; }
      if (!allowed() || pending !== state.catalog) return fail(res, 403);
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(payload);
    }
    const url = new URL(req.url, `http://${loopback}`);
    const match = /^\/([a-f0-9]{64})\/v1\/(chat\/completions|responses|messages)$/.exec(url.pathname);
    const entry = match && state.routes.get(match[1]);
    if (req.method !== 'POST' || !entry?.route[match[2]] || !authorized(req, entry.key)) return fail(res, 403);
    await forward(req, res, entry, match[2], url.searchParams, () => allowed() && state.routes.get(match[1]) === entry);
  }
  function update() {
    const epoch = activeEpoch();
    if (active && epoch !== active.epoch) stop();
    if (!epoch || active) return;
    const other = readPrivate(file);
    if (other?.epoch === epoch && Number.isInteger(other.pid) && other.pid > 0 && other.pid !== process.pid) {
      try { process.kill(other.pid, 0); return; } catch { /* previous owner exited */ }
    }
    const state = { epoch, revision: nonce(), key: nonce(), routes: new Map() };
    active = state;
    const server = state.server = http.createServer((req, res) => {
      handle(state, req, res).catch(() => fail(res, 502));
    });
    server.on('error', () => { if (active === state) stop(); });
    server.listen(0, loopback, () => publish(state));
    server.unref();
  }
  const changes = provider.onDidChangeLanguageModelChatInformation(() => {
    if (!active) return;
    active.revision = nonce();
    active.catalog = undefined;
    active.routes.clear();
    publish(active);
  });
  let watcher = null, watchDebounce = null;
  const scheduleUpdate = () => {
    if (watchDebounce) return;
    watchDebounce = setTimeout(() => { watchDebounce = null; update(); }, 80);
    watchDebounce.unref?.();
  };
  try {
    fs.mkdirSync(home, { recursive: true });
    watcher = fs.watch(home, { persistent: false }, (_ev, name) => {
      if (!name || /full-model-access|desktop-models/i.test(String(name))) scheduleUpdate();
    });
    watcher.on('error', () => {});
  } catch {}
  const timer = setInterval(update, 15000);
  timer.unref();
  update();
  return { dispose() { clearInterval(timer); if (watchDebounce) clearTimeout(watchDebounce); try { watcher?.close(); } catch {} changes.dispose(); stop(); } };
}

export function desktopModelClient(home, refresh) {
  const file = discovery(home);
  const current = () => {
    const d = readPrivate(file);
    if (d && Number.isInteger(d.port) && d.port > 0 && d.port < 65536 && /^[a-f0-9]{64}$/.test(d.key) && /^[a-f0-9]{64}$/.test(d.revision)) return d;
  };
  let seen, retry = false, disposed = false;
  const timer = setInterval(() => {
    const revision = current()?.revision;
    if (!retry && revision === seen) return;
    retry = false;
    refresh();
    seen = revision;
  }, 2500);
  timer.unref();
  return {
    get revision() { return current()?.revision; },
    async read() {
      const d = current();
      if (!d) { seen = undefined; return; }
      try {
        const response = await fetch(`http://${loopback}:${d.port}/catalog`, {
          headers: { authorization: 'Bearer ' + d.key }, redirect: 'error', signal: AbortSignal.timeout(8000)
        });
        if (!response.ok) throw Error('catalog unavailable');
        const data = await response.json();
        if (data.revision !== d.revision || !Array.isArray(data.models) || current()?.revision !== d.revision) throw Error('catalog invalidated');
        seen = data.revision;
        retry = false;
        if (!disposed) return data;
      } catch { retry = true; }
    },
    dispose() { disposed = true; clearInterval(timer); }
  };
}
