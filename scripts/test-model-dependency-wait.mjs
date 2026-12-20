import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

globalThis.__filename = fileURLToPath(import.meta.url);
globalThis.__dirname = path.dirname(globalThis.__filename);
globalThis.require = createRequire(import.meta.url);

const { waitForModelDependency } = await import('../recovered/esm/002-agent-host.js/model-dependency-wait.mjs');
const { runOpenAICompatibleAgent } = await import('../recovered/esm/002-agent-host.js/module-0029.mjs');

function listen(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, close: () => new Promise(r => server.close(() => r())) });
    });
    server.on('error', reject);
  });
}

async function freeClosedPort() {
  const s = await listen((_req, res) => res.end());
  const port = s.port;
  await s.close();
  return port;
}

function makeAssistantServer({ apiKey, models, service = 'arena-companion-global-api', name = 'Arena 模型助手', chatReply = 'ok from new port' }) {
  const seenAuth = [];
  return listen((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, service, name }));
      return;
    }
    if (req.url === '/v1/models') {
      seenAuth.push(req.headers.authorization || '');
      if (apiKey && req.headers.authorization !== `Bearer ${apiKey}`) {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { code: 'invalid_api_key' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: models.map(m => typeof m === 'string' ? { id: m, arena_ready: true } : m) }));
      return;
    }
    if (req.url === '/v1/chat/completions' && req.method === 'POST') {
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({
          id: 'chatcmpl-test',
          object: 'chat.completion',
          choices: [{ index: 0, message: { role: 'assistant', content: chatReply }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
        }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  }).then(srv => ({ ...srv, seenAuth }));
}

test('waitForModelDependency immediately relocates when local assistant restarted on a new port', async () => {
  const deadPort = await freeClosedPort();
  const key = 'sk-arena-gpt-test123456';
  const modelId = 'GPT：gx/gpt-6.3-astra';
  const live = await makeAssistantServer({ apiKey: key, models: [modelId] });
  try {
    const notices = [];
    let relocatedTo = '';
    const err = Object.assign(new Error('fetch failed'), { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });
    const recovered = await waitForModelDependency(
      { baseUrl: `http://127.0.0.1:${deadPort}/v1`, apiKey: key, model: modelId, providerName: 'Arena 模型助手 · GPT2API' },
      err,
      (reason) => notices.push(reason),
      () => false,
      {
        initialDelayMs: 25,
        discoverAssistants: () => [{ raw: 'Arena模型助手', brandKey: 'arena模型助手', ports: [live.port] }],
        onRelocate: (nextUrl) => { relocatedTo = nextUrl; }
      }
    );
    assert.equal(recovered, true);
    assert.equal(relocatedTo, `http://127.0.0.1:${live.port}/v1`);
    assert.deepEqual(notices, [], 'immediate relocation should not emit helperDown notice');
  } finally {
    await live.close();
  }
});

test('waitForModelDependency waits while down then relocates once assistant starts on a new port', async () => {
  const deadPort = await freeClosedPort();
  const key = 'sk-arena-gpt-test654321';
  const modelId = 'GPT：gx/gpt-6.3-astra';
  let live = null;
  let currentPorts = [deadPort];
  try {
    const notices = [];
    let relocatedTo = '';
    const err = Object.assign(new Error('fetch failed'), { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });
    const waitPromise = waitForModelDependency(
      { baseUrl: `http://127.0.0.1:${deadPort}/v1`, apiKey: key, model: modelId, providerName: 'Arena 模型助手 · GPT2API' },
      err,
      (reason) => notices.push(reason),
      () => false,
      {
        initialDelayMs: 30,
        discoverAssistants: () => [{ raw: 'Arena模型助手', brandKey: 'arena模型助手', ports: currentPorts }],
        onRelocate: (nextUrl) => { relocatedTo = nextUrl; }
      }
    );
    await new Promise(r => setTimeout(r, 90));
    assert.equal(notices[0], '模型助手已关闭或正在重启');
    live = await makeAssistantServer({ apiKey: key, models: [modelId] });
    currentPorts = [live.port];
    const recovered = await waitPromise;
    assert.equal(recovered, true);
    assert.equal(relocatedTo, `http://127.0.0.1:${live.port}/v1`);
    assert.deepEqual(notices, ['模型助手已关闭或正在重启', '']);
  } finally {
    if (live) await live.close();
  }
});

test('waitForModelDependency never leaks credentials to non-assistant servers or relocates to wrong brand/key', async () => {
  const deadPort = await freeClosedPort();
  const key = 'sk-arena-gpt-secretkey';
  const modelId = 'GPT：gx/gpt-6.3-astra';
  let nonAssistantAuth = null;
  const nonAssistant = await listen((req, res) => {
    if (req.headers.authorization) nonAssistantAuth = req.headers.authorization;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'unrelated-local-app' }));
  });
  const wrongBrand = await makeAssistantServer({ apiKey: 'sk-arena-gpt-other', models: [modelId], name: 'GPT助手' });
  const rightLive = await makeAssistantServer({ apiKey: key, models: [modelId], name: 'Arena 模型助手' });
  try {
    let relocatedTo = '';
    const err = Object.assign(new Error('fetch failed'), { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });
    const recovered = await waitForModelDependency(
      { baseUrl: `http://127.0.0.1:${deadPort}/v1`, apiKey: key, model: modelId, providerName: 'Arena 模型助手 · GPT2API' },
      err,
      () => {},
      () => false,
      {
        initialDelayMs: 25,
        discoverAssistants: () => [
          { raw: 'GPT助手', brandKey: 'gpt助手', ports: [wrongBrand.port] },
          { raw: 'Arena模型助手', brandKey: 'arena模型助手', ports: [nonAssistant.port, rightLive.port] }
        ],
        onRelocate: (nextUrl) => { relocatedTo = nextUrl; }
      }
    );
    assert.equal(recovered, true);
    assert.equal(relocatedTo, `http://127.0.0.1:${rightLive.port}/v1`);
    assert.equal(nonAssistantAuth, null, 'must never send apiKey to non-assistant server');
    assert.equal(wrongBrand.seenAuth.length, 0, 'must never send apiKey to mismatched brand');
  } finally {
    await nonAssistant.close();
    await wrongBrand.close();
    await rightLive.close();
  }
});

test('waitForModelDependency relocates after premature stream EOF when assistant restarted on a new port', async () => {
  const deadPort = await freeClosedPort();
  const key = 'sk-arena-gpt-premature';
  const modelId = 'GPT：gx/gpt-6.3-astra';
  const live = await makeAssistantServer({ apiKey: key, models: [modelId] });
  try {
    let relocatedTo = '';
    const err = Object.assign(new Error('模型助手的响应流在结束标记前断开'), { code: 'OC_UNFINISHED_STREAM' });
    const recovered = await waitForModelDependency(
      { baseUrl: `http://127.0.0.1:${deadPort}/v1`, apiKey: key, model: modelId, providerName: 'Arena 模型助手 · GPT2API' },
      err,
      () => {},
      () => false,
      {
        initialDelayMs: 25,
        discoverAssistants: () => [{ raw: 'Arena模型助手', brandKey: 'arena模型助手', ports: [live.port] }],
        onRelocate: (nextUrl) => { relocatedTo = nextUrl; }
      }
    );
    assert.equal(recovered, true);
    assert.equal(relocatedTo, `http://127.0.0.1:${live.port}/v1`);
  } finally {
    await live.close();
  }
});

test('runOpenAICompatibleAgent seamlessly switches endpoint and completes when local assistant port changes mid-turn', async () => {
  const deadPort = await freeClosedPort();
  const key = 'sk-arena-gpt-e2e';
  const modelId = 'GPT：gx/gpt-6.3-astra';
  const live = await makeAssistantServer({ apiKey: key, models: [modelId], chatReply: 'recovered-after-port-change' });
  try {
    const requestedUrls = [];
    const result = await runOpenAICompatibleAgent({
      baseUrl: `http://127.0.0.1:${deadPort}/v1`,
      apiKey: key,
      model: modelId,
      providerName: 'Arena 模型助手 · GPT2API',
      protocol: 'openai-chat-completions',
      prompt: 'hi',
      history: [],
      workspaceRoot: process.cwd(),
      externalToolsOnly: true,
      externalTools: [],
      contextCompaction: { auto: false }
    }, {
      workspaceToolClient: { listTools: async () => ({ tools: [] }), close: async () => {} },
      fetch: (url, init) => {
        requestedUrls.push(String(url));
        return globalThis.fetch(url, init);
      },
      dependencyWaitOptions: {
        initialDelayMs: 25,
        discoverAssistants: () => [{ raw: 'Arena模型助手', brandKey: 'arena模型助手', ports: [live.port] }]
      }
    });
    assert.equal(result.status, 'completed');
    assert.equal(result.answer, 'recovered-after-port-change');
    assert.ok(requestedUrls.some(u => u.startsWith(`http://127.0.0.1:${deadPort}/`)), 'initial request should hit old port');
    assert.ok(requestedUrls.some(u => u.startsWith(`http://127.0.0.1:${live.port}/`)), 'retry should hit relocated port');
  } finally {
    await live.close();
  }
});

test('discoverAssistantConfigs reads *-配置/data-root.txt and global-api.json ports', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const { discoverAssistantConfigs } = await import('../recovered/esm/002-agent-host.js/model-dependency-wait.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-depwait-'));
  const prevLocalAppData = process.env.LOCALAPPDATA;
  try {
    const dataRoot = path.join(tmp, 'ArenaData');
    const cfgDir = path.join(tmp, 'Arena模型助手-配置');
    fs.mkdirSync(path.join(dataRoot, '数据', '第三方'), { recursive: true });
    fs.mkdirSync(cfgDir, { recursive: true });
    fs.writeFileSync(path.join(cfgDir, 'data-root.txt'), '\uFEFF' + dataRoot + '\n', 'utf8');
    fs.writeFileSync(path.join(dataRoot, '数据', '第三方', 'global-api.json'), JSON.stringify({ enabled: true, port: 55529, webLanPort: 51402 }), 'utf8');
    process.env.LOCALAPPDATA = tmp;
    const found = discoverAssistantConfigs();
    assert.equal(found.length, 1);
    assert.equal(found[0].raw, 'Arena模型助手');
    assert.equal(found[0].brandKey, 'arena模型助手');
    assert.deepEqual(found[0].ports, [55529, 51402, 18426]);
  } finally {
    if (prevLocalAppData === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = prevLocalAppData;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
