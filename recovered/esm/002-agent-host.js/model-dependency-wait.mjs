// A dependency probe must never be a completion, follow a redirect or leave a
// timer alive for the lifetime of a cancelled conversation.
import { networkInterfaces } from 'node:os';
import { createConnection } from 'node:net';
import { request as localGet } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { recognizeProvider } from './provider-catalog.mjs';

const probes = new Map();
function shared(key, check) {
  if (!probes.has(key)) {
    const result = Promise.resolve().then(check).finally(() => probes.delete(key));
    probes.set(key, result);
  }
  return probes.get(key);
}

function offline() {
  try {
    return !Object.values(networkInterfaces()).flat().some(n => n && !n.internal &&
      !/^(?:169\.254\.|fe[89ab][0-9a-f]:|::1$)/i.test(n.address));
  } catch { return false; }
}

function local(host) {
  return /^(?:localhost|127\.0\.0\.1|\[?::1\]?)$/i.test(host);
}

function listening(host, port) {
  return shared(`tcp:${host}:${port}`, () => new Promise(resolve => {
    const socket = createConnection({ host: host.replace(/^\[|\]$/g, ''), port });
    const timer = setTimeout(() => finish(null), 2200);
    const finish = state => { clearTimeout(timer); socket.destroy(); resolve(state); };
    socket.once('connect', () => finish(true));
    socket.once('error', e => finish(e.code === 'ECONNREFUSED' ? false : null));
    socket.setTimeout(1800, () => finish(null));
  }));
}

// Only the configured proxy implicated by this transport failure. An unused
// HTTP_PROXY (or a NO_PROXY bypass) is not evidence of a dependency.
function failedProxy(url, err) {
  if (local(url.hostname)) return;
  const env = process.env;
  const candidates = [err?.proxyHost, url.protocol === 'https:' && (env.https_proxy || env.HTTPS_PROXY),
    env.http_proxy || env.HTTP_PROXY, env.all_proxy || env.ALL_PROXY];
  const cause = err?.cause || err;
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const proxy = new URL(candidate);
      const port = Number(proxy.port || (proxy.protocol.startsWith('socks') ? 1080 : proxy.protocol === 'https:' ? 443 : 80));
      const match = e => Number(e?.port) === port && (e.address === proxy.hostname ||
        e.hostname === proxy.hostname || local(proxy.hostname) && local(e.address));
      const target = url.hostname === proxy.hostname && Number(url.port || (url.protocol === 'https:' ? 443 : 80)) === port;
      if (!target && (match(cause) || cause?.errors?.some(match) || cause?.socket && match({
        port: cause.socket.remotePort, address: cause.socket.remoteAddress
      }))) return { host: proxy.hostname, port };
    } catch { /* malformed environment setting */ }
  }
}

// Only talk to the original loopback endpoint. Never send a model credential
// until the assistant has identified itself at /health. Bound time AND size.
function readLocal(url, path, key) {
  return new Promise(resolve => {
    let timer;
    const finish = value => { clearTimeout(timer); resolve(value); };
    const endpoint = new URL(url.origin);
    endpoint.pathname = path;
    const req = localGet(endpoint, {
      method: 'GET', agent: false, headers: key ? { Authorization: `Bearer ${key}` } : {}
    }, response => {
      let raw = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        raw += chunk;
        if (raw.length > 1024 * 1024) { finish({ status: 413 }); req.destroy(); }
      });
      response.on('error', () => finish(null));
      response.on('end', () => {
        let json;
        try { json = JSON.parse(raw); } catch { /* startup page */ }
        finish({ status: response.statusCode, json });
      });
    });
    timer = setTimeout(() => { finish(null); req.destroy(); }, 3500);
    req.on('error', () => finish(null));
  });
}

async function assistantState(url, input) {
  const health = await shared('health:' + url.origin, () => readLocal(url, '/health'));
  if (!health) return '模型助手已关闭或正在重启';
  const info = health.json;
  if (health.status === 503 || health.status === 502) return '模型助手正在启动';
  if (!/-global-api$/i.test(String(info?.service || ''))) return null;
  if (info.ready === false || info.initializing === true || /^(?:starting|restarting|initializing|loading)$/i.test(info.status)) return '模型助手正在启动';
  if (health.status !== 200) return null;
  const base = url.pathname.replace(/\/+$/, '').replace(/\/(?:chat\/completions|responses|messages)$/i, '');
  const path = (base || '/v1') + '/models';
  const models = await shared(['models', url.origin, path, input.apiKey].join('\n'), () => readLocal(url, path, input.apiKey));
  if (!models || [502, 503].includes(models.status)) return '模型助手正在启动';
  if (models.status !== 200 || !Array.isArray(models.json?.data)) return null;
  if (!models.json.data.length) return '模型助手正在加载模型';
  // A populated catalog without this model can indicate a configuration
  // change. Do not silently substitute a different model or run forever.
  return models.json.data.some(m => (m?.id ?? m) === input.model) ? '' : null;
}

export async function waitForModelDependency(input, error, notify, stopped) {
  const signal = input.signal;
  const status = Number(error?.status || 0);
  if (signal?.aborted || stopped() || error?.name === 'AbortError' || error?.quotaExhausted ||
      (status && ![502, 503, 504].includes(status))) return false;
  let url;
  try { url = new URL(input.baseUrl); } catch { return false; }
  // Match the same local provider identity as the AllDe model catalog. Do not
  // infer a helper outage from a generic fetch failure or a random local URL.
  const assistant = local(url.hostname) && url.protocol === 'http:' && recognizeProvider({
    id: String(input.providerKey || '').replace(/^managed-/, ''), name: input.providerName,
    apiKey: input.apiKey, baseUrl: input.baseUrl, models: [input.model]
  }).isArena;
  const proxy = failedProxy(url, error);
  const transport = /fetch failed|network|socket|connect|terminated|timeout|timed out|ECONN|ENET|EHOST|EAI_AGAIN|ENOTFOUND|UND_ERR|断流|断开|超时|网络/i.test(
    [error?.name, error?.code, error?.cause?.code, error?.message].join(' '));
  if (!transport && !proxy && !(assistant && (status || /启动|重启|starting|initializing/i.test(error?.message)))) return false;
  if (!assistant && local(url.hostname)) return false;
  const started = Date.now();
  let reason = '', delay = 1500;
  while (!stopped()) {
    signal?.throwIfAborted();
    let next = '';
    if ((!status || assistant) && offline()) next = '电脑网络已断开';
    else if (proxy) {
      const alive = await listening(proxy.host, proxy.port);
      if (alive === false || alive === null && reason) next = '依赖的代理服务已关闭';
    }
    else if (assistant) {
      next = await assistantState(url, input);
      if (next === null) return false;
    }
    signal?.throwIfAborted();
    if (stopped()) return false;
    if (!next) {
      if (reason) notify('', Date.now() - started);
      return Boolean(reason);
    }
    if (reason !== next) notify(next, Date.now() - started);
    reason = next;
    await sleep(delay, undefined, { signal });
    delay = Math.min(8000, delay * 1.5);
  }
  return false;
}
