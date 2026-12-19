// A dependency probe must never be a completion, follow a redirect or leave a
// timer alive for the lifetime of a cancelled conversation.
import { networkInterfaces } from 'node:os';
import { createConnection } from 'node:net';
import { request as localRequest } from 'node:http';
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

// A waiter may be cancelled while another conversation is using the same probe.
// Detach just this listener; the underlying socket has its own deadline.
async function observeProbe(probe, signal) {
  if (!signal) return probe;
  signal.throwIfAborted();
  let abort;
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  try { return await Promise.race([probe, cancelled]); }
  finally { signal.removeEventListener('abort', abort); }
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
      const sameHost = host => !!host && (host === proxy.hostname || local(proxy.hostname) && local(host));
      const match = e => Number(e?.port) === port && (sameHost(e.address) || sameHost(e.hostname));
      const target = sameHost(url.hostname) && Number(url.port || (url.protocol === 'https:' ? 443 : 80)) === port;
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
    const req = localRequest(endpoint, {
      method: 'GET', agent: false, headers: key ? { Authorization: `Bearer ${key}` } : {}
    }, response => {
      let raw = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        raw += chunk;
        if (raw.length > 1024 * 1024) { finish({ status: 413 }); req.destroy(); }
      });
      response.once('aborted', () => finish(null));
      response.on('error', () => finish(null));
      response.on('end', () => {
        let json;
        try { json = JSON.parse(raw); } catch { /* startup page */ }
        finish({ status: response.statusCode, json });
      });
    });
    // Arena can refresh the catalog synchronously. Use the same 20 s allowance
    // as model discovery; /health is independent and should remain fast.
    timer = setTimeout(() => { finish(null); req.destroy(); }, path === '/health' ? 3500 : 20000);
    req.on('error', e => finish(e.code === 'ECONNREFUSED' || e.errors?.length && e.errors.every(c => c.code === 'ECONNREFUSED') ? { refused: true } : null));
    // http.request (unlike http.get) does not send a bodyless GET on its own.
    req.end();
  });
}

const helperDown = '模型助手已关闭或正在重启';
const helperStarting = '模型助手正在启动';
async function assistantState(url, input) {
  const health = await observeProbe(shared('health:' + url.origin, () => readLocal(url, '/health')), input.signal);
  if (health?.refused) return helperDown;
  if (!health) return '模型助手健康检查暂未响应';
  const info = health.json;
  if ([502, 503, 504].includes(health.status) && !/-global-api$/i.test(String(info?.service || ''))) return '模型助手健康检查暂不可用';
  if (!/-global-api$/i.test(String(info?.service || ''))) return null;
  if (info.ready === false || info.initializing === true || /^(?:starting|restarting|initializing|loading)$/i.test(info.status)) return helperStarting;
  if (health.status !== 200) return null;
  input.signal?.throwIfAborted();
  const base = url.pathname.replace(/\/+$/, '').replace(/\/(?:chat\/completions|responses|messages)$/i, '');
  const path = (base || '/v1') + '/models';
  const models = await observeProbe(shared(['models', url.origin, path, input.apiKey].join('\n'), () => readLocal(url, path, input.apiKey)), input.signal);
  if (models?.refused) return helperDown;
  if (!models || [502, 503, 504].includes(models.status)) return '模型助手已响应，模型目录暂不可用';
  if (models.status !== 200 || !Array.isArray(models.json?.data)) return null;
  if (!models.json.data.length) return '模型助手正在加载模型';
  const model = models.json.data.find(m => (m?.id ?? m) === input.model);
  if (!model) return null;
  // Older helpers do not send arena_ready. Only an explicit false means cold.
  return model.arena_ready === false ? '模型助手已响应，原模型尚未就绪' : '';
}

function isLocalAssistant(input, url) {
  return local(url.hostname) && url.protocol === 'http:' && recognizeProvider({
    id: String(input.providerKey || '').replace(/^managed-/, ''), name: input.providerName,
    apiKey: input.apiKey, baseUrl: input.baseUrl, models: [input.model]
  }).isArena;
}

// Some gateways end ordinary streams at EOF. Only enforce explicit stream
// termination for the local assistant; never reissue a completed JSON reply.
export function requireAssistantStreamEnd(input, completion) {
  if (!completion?.streamUnfinished || input.dutyModel === true) return;
  input.signal?.throwIfAborted();
  let url;
  try { url = new URL(input.baseUrl); } catch { return; }
  if (!isLocalAssistant(input, url)) return;
  const error = new Error('模型助手的响应流在结束标记前断开');
  error.code = 'OC_UNFINISHED_STREAM';
  if (typeof completion.message?.content === 'string') error.partialAnswer = completion.message.content;
  throw error;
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
  const assistant = isLocalAssistant(input, url);
  const premature = error?.code === 'OC_UNFINISHED_STREAM';
  const proxy = failedProxy(url, error);
  const transport = /fetch failed|network|socket|connect|terminated|timeout|timed out|ECONN|ENET|EHOST|EAI_AGAIN|ENOTFOUND|UND_ERR|断流|断开|超时|网络/i.test(
    [error?.name, error?.code, error?.cause?.code, error?.message].join(' '));
  if (!transport && !proxy && !(assistant && (premature || status || /启动|重启|starting|initializing/i.test(error?.message)))) return false;
  if (!assistant && local(url.hostname)) return false;
  const started = Date.now();
  let reason = '', delay = 1500, uncertainSince;
  while (!stopped()) {
    signal?.throwIfAborted();
    let next = '';
    // When the network comes back, also check the dependency that failed.
    // A reachable loopback endpoint by itself says nothing about the network.
    if (!status && offline()) next = '电脑网络已断开';
    if (!next && assistant) {
      next = await assistantState(url, input);
      // An incomplete frame alone is not proof the service is down. A healthy
      // service or an ambiguous first probe uses the normal bounded retry path.
      if (premature && !reason && next !== helperDown && next !== helperStarting) return false;
      if (next === null) return false;
      // A missing catalog, a slow health endpoint or an unready account is
      // not proof of shutdown. Let normal bounded error handling take over.
      if (next && next !== helperDown && next !== helperStarting) {
        // Give the helper time to refresh its catalog after startup. Do not
        // make this depend on how fast the helper returns empty results.
        uncertainSince ??= Date.now();
        if (Date.now() - uncertainSince >= 60000) return false;
      } else uncertainSince = undefined;
    }
    if (!next && proxy) {
      const alive = await observeProbe(listening(proxy.host, proxy.port), signal);
      if (alive === false) next = '依赖的代理服务已关闭';
      // DNS failures/timeouts do not prove refusal, even after an offline wait.
      if (alive === null) return false;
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
    delay = Math.min(4000, delay * 1.5);
  }
  return false;
}
