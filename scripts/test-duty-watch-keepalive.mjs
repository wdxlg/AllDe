// duty-watch-20261210 self-test: watch keep-alive responses, early return + wait_result, per-client auto-degrade,
// and inline steering. Uses only loopback HTTP servers, isolated registries and stubbed deps; no live Bridge,
// no credentials, no running AllDe.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BridgeLongCallRegistry, startWatchResponse, sseToJson, watchRequestOf, isWaitLikeTool, readLongCallConfig } from '../recovered/esm/000-extension.js/bridge-long-call.mjs';
import { CanvasConsole } from '../recovered/shared/canvas-console.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const real = createRequire(import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Raw HTTP client that records when each chunk arrived. */
function rawPost(port, pathName, body, headers = {}, { abortAfterMs } = {}) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now(), chunks = [];
    const req = http.request({ host: '127.0.0.1', port, path: pathName, method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers } }, (res) => {
      res.on('data', (c) => chunks.push({ at: Date.now() - t0, s: c.toString('utf8') }));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, chunks, text: chunks.map((c) => c.s).join(''), aborted: false }));
      res.on('error', () => resolve({ status: res.statusCode, headers: res.headers, chunks, text: chunks.map((c) => c.s).join(''), aborted: true }));
    });
    req.on('error', (e) => { if (abortAfterMs) resolve({ chunks, text: chunks.map((c) => c.s).join(''), aborted: true }); else reject(e); });
    if (abortAfterMs) setTimeout(() => { req.destroy(); resolve({ chunks, text: chunks.map((c) => c.s).join(''), aborted: true }); }, abortAfterMs);
    req.end(JSON.stringify(body));
  });
}

test('config: defaults, 0 disables early return, no upper bound anywhere', () => {
  assert.deepEqual(readLongCallConfig({}), { returnAfterMs: 85000, keepAliveMs: 15000, orphanMs: 30000, resultRetentionMs: 1800000, watch: true });
  assert.equal(readLongCallConfig({ returnAfterMs: 0 }).returnAfterMs, 0);
  assert.equal(readLongCallConfig({ returnAfterMs: 1e12, keepAliveMs: 1e12 }).returnAfterMs, 1e12);
  assert.equal(isWaitLikeTool('duty', { action: 'wait' }), true);
  assert.equal(isWaitLikeTool('duty', { task_id: 'x', text: 'y' }), false);
  assert.equal(isWaitLikeTool('run_command', {}), false);
  assert.equal(watchRequestOf({ method: 'tools/call', id: 1, params: { name: 'duty', arguments: { watch: true } } }).name, 'duty');
  assert.equal(watchRequestOf({ method: 'tools/call', id: 1, params: { name: 'run_command', arguments: { watch: true } } }), null);
  assert.equal(watchRequestOf({ method: 'tools/call', id: 1, params: { name: 'duty', arguments: {} } }), null);
  assert.equal(sseToJson('event: message\ndata: {"jsonrpc":"2.0","id":3,"result":{"ok":1}}\n\n'), '{"jsonrpc":"2.0","id":3,"result":{"ok":1}}');
});

test('watch response: one space at once, whitespace keep-alive, JSON body appended last (plain http server)', async () => {
  let finishBody;
  const server = http.createServer((req, res) => {
    startWatchResponse(res, { keepAliveMs: 80, requestId: 7 });
    finishBody = (asSse) => {
      // What an MCP transport does later: its own writeHead + body.
      if (asSse) { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write('event: message\ndata: {"jsonrpc":"2.0","id":7,"result":{"x":1}}\n\n'); res.end(); }
      else res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"jsonrpc":"2.0","id":7,"result":{"x":1}}');
    };
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    for (const asSse of [false, true]) {
      const p = rawPost(server.address().port, '/', {});
      await sleep(450); finishBody(asSse);
      const r = await p;
      assert.equal(r.status, 200);
      assert.match(r.headers['content-type'], /application\/json/);
      assert.ok(r.chunks[0].at < 200, 'first byte must be flushed immediately');
      assert.equal(r.chunks[0].s[0], ' ');
      const spaces = r.text.length - r.text.trimStart().length;
      assert.ok(spaces >= 4, `expected several keep-alive bytes, got ${spaces}`);
      assert.deepEqual(JSON.parse(r.text), { jsonrpc: '2.0', id: 7, result: { x: 1 } });
    }
  } finally { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); }
});

test('registry: early return with call_id, wait_result chains, result once, unknown id answers safely', async () => {
  const reg = new BridgeLongCallRegistry({ config: () => ({ returnAfterMs: 150 }) });
  let release; const gate = new Promise((r) => { release = r; });
  const first = await reg.run({ tool: 'run_command', args: {} }, async () => { await gate; return { content: [{ type: 'text', text: 'built' }] }; });
  assert.equal(first.structuredContent.status, 'running');
  const id = first.structuredContent.call_id; assert.match(id, /^call_[0-9a-f]{32}$/);
  assert.match(first.content[0].text, /wait_result/);
  const again = await reg.waitResult({ call_id: id, wait_ms: 30 });
  assert.equal(again.structuredContent.call_id, id);
  setTimeout(() => release(), 50);
  const done = await reg.waitResult({ call_id: id });
  assert.equal(done.content[0].text, 'built');
  const gone = await reg.waitResult({ call_id: id, wait_ms: 0 });
  assert.equal(gone.structuredContent.status, 'unknown');
  // Fast calls are untouched; errors keep isError.
  assert.equal((await reg.run({ tool: 'x', args: {} }, async () => ({ content: [{ type: 'text', text: 'fast' }] }))).content[0].text, 'fast');
  const failed = await reg.run({ tool: 'x', args: {} }, async () => { throw new Error('boom'); });
  assert.equal(failed.isError, true);
  // A detached call is not aborted when the original request goes away; commands always run to the end.
  const ac = new AbortController(); let seen;
  const slow = await reg.run({ tool: 'run_command', args: {}, signal: ac.signal }, async (sig) => { seen = sig; await sleep(300); return { content: [{ type: 'text', text: 'late' }] }; });
  ac.abort(); assert.equal(seen.aborted, false);
  assert.equal((await reg.waitResult({ call_id: slow.structuredContent.call_id })).content[0].text, 'late');
  // returnAfterMs=0 disables early return.
  const off = new BridgeLongCallRegistry({ config: () => ({ returnAfterMs: 0 }) });
  assert.equal((await off.run({ tool: 'x', args: {} }, async () => { await sleep(120); return { content: [{ type: 'text', text: 'held' }] }; })).content[0].text, 'held');
});

// ---------- real Bridge transport (module-0119) with stubbed deps ----------
async function loadTransport() {
  const stub = new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : stub), apply: () => stub, construct: () => stub });
  globalThis.require = Object.assign((id) => (id === 'vscode' ? stub : real(id)), real);
  globalThis.__dirname ??= here; globalThis.__filename ??= path.join(here, 'x.js');
  return (await import('../recovered/esm/000-extension.js/module-0119.mjs')).BridgeMcpTransport;
}
async function bridgeFixture(longCall) {
  const BridgeMcpTransport = await loadTransport();
  const calls = [];
  const t = new BridgeMcpTransport({
    log: () => {}, diag: () => {}, longCall: () => longCall,
    beginRemoteConversation: () => {}, endRemoteConversation: () => {}, releaseCommandOwner: () => {},
    jsonResponse: () => true, serverInstructions: () => 'test',
    dispatchToolCall: (name, args, extra) => { const c = { name, args, signal: extra.signal }; calls.push(c); return c.handler ? c.handler() : new Promise((resolve) => { c.resolve = resolve; }); }
  });
  await t.start({ routeToken: 'tok', provider: 'local' });
  const port = t.localPort; let sid = '';
  const post = async (body, opts, extraHeaders = {}) => {
    const r = await rawPost(port, '/mcp/tok', { jsonrpc: '2.0', ...body }, { ...(sid ? { 'mcp-session-id': sid, 'mcp-protocol-version': '2025-03-26', 'user-agent': 'watch-test/1' } : { 'user-agent': 'watch-test/1' }), ...extraHeaders }, opts);
    if (r.headers?.['mcp-session-id']) sid = r.headers['mcp-session-id'];
    return r;
  };
  const init = await post({ id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'watch-test', version: '1' } } });
  assert.equal(init.status, 200, init.text);
  await post({ method: 'notifications/initialized' });
  let nextId = 10;
  const call = (name, args, opts, extraHeaders) => post({ id: nextId++, method: 'tools/call', params: { name, arguments: args } }, opts, extraHeaders);
  return { t, calls, call, post, close: async () => { t.destroySessionsAndStopPruning(); await t.closeListener(); } };
}
const sc = (r) => JSON.parse(r.text).result?.structuredContent;
const txt = (r) => JSON.parse(r.text).result?.content?.map((c) => c.text).join('\n');

test('Bridge transport: >threshold call returns call_id, wait_result continues it; wait_result is listed', async () => {
  const f = await bridgeFixture({ returnAfterMs: 200, keepAliveMs: 100, orphanMs: 300 });
  try {
    const p = f.call('run_command', { command: 'slow' });
    const r = await p; assert.equal(sc(r).status, 'running');
    const id = sc(r).call_id;
    const r2 = await f.call('wait_result', { call_id: id, wait_ms: 20 }); assert.equal(sc(r2).call_id, id);
    f.calls[0].resolve({ content: [{ type: 'text', text: 'command finished' }] });
    const r3 = await f.call('wait_result', { call_id: id }); assert.equal(txt(r3), 'command finished');
    const list = await f.post({ id: 99, method: 'tools/list' });
    assert.ok(JSON.parse(list.text).result.tools.some((x) => x.name === 'wait_result'));
  } finally { await f.close(); }
});

test('Bridge transport: duty watch holds one response with keep-alive bytes until the task arrives (no cap)', async () => {
  const f = await bridgeFixture({ returnAfterMs: 200, keepAliveMs: 100, orphanMs: 300 });
  try {
    const p = f.call('duty', { action: 'wait', watch: true, timeout_ms: 1000 });
    await sleep(700); // far beyond returnAfterMs: watch is never cut by the early-return threshold
    assert.equal(f.calls.length, 1); assert.equal(f.calls[0].signal.aborted, false);
    f.calls[0].resolve({ content: [{ type: 'text', text: '新任务（task_id=mreq_1）' }], structuredContent: { task: { task_id: 'mreq_1' } } });
    const r = await p;
    assert.equal(r.status, 200); assert.equal(r.headers['x-allde-watch'], '1');
    assert.ok(r.chunks[0].at < 150 && r.chunks[0].s.startsWith(' '));
    assert.ok(r.text.length - r.text.trimStart().length >= 5);
    assert.equal(sc(r).task.task_id, 'mreq_1');
  } finally { await f.close(); }
});

test('Bridge transport: watch keep-alive is not buffered by the gzip layer when the client (e.g. Cloudflare) sends Accept-Encoding: gzip', async () => {
  const f = await bridgeFixture({ returnAfterMs: 200, keepAliveMs: 100, orphanMs: 300 });
  try {
    const p = f.call('duty', { action: 'wait', watch: true }, undefined, { 'accept-encoding': 'gzip' });
    await sleep(700);
    f.calls[0].resolve({ content: [{ type: 'text', text: 'x'.repeat(4000) }], structuredContent: { task: { task_id: 'mreq_gz' } } });
    const r = await p;
    assert.equal(r.status, 200); assert.equal(r.headers['x-allde-watch'], '1');
    assert.equal(r.headers['content-encoding'], undefined, 'watch responses must never be gzip-buffered');
    assert.ok(r.chunks[0].at < 150 && r.chunks[0].s.startsWith(' '), `first byte at ${r.chunks[0]?.at}ms`);
    assert.ok(r.chunks.length >= 3, `expected streamed keep-alive chunks, got ${r.chunks.length}`);
    assert.equal(sc(r).task.task_id, 'mreq_gz');
    // Ordinary large JSON responses are still compressed for gzip clients.
    const big = await f.post({ id: 98, method: 'tools/list' }, undefined, { 'accept-encoding': 'gzip' });
    assert.equal(big.headers['content-encoding'], 'gzip');
  } finally { await f.close(); }
});

test('Bridge transport: a client that drops the watch response is remembered; next watch degrades to call_id + wait_result; nothing consumed', async () => {
  const f = await bridgeFixture({ returnAfterMs: 60000, keepAliveMs: 100, orphanMs: 300 });
  try {
    const dropped = await f.call('duty', { action: 'wait', watch: true }, { abortAfterMs: 1400 });
    assert.equal(dropped.aborted, true);
    const firstWait = f.calls[0];
    await sleep(100); assert.equal(firstWait.signal.aborted, false, 'kept briefly for wait_result');
    await sleep(400); assert.equal(firstWait.signal.aborted, true, 'orphaned wait is aborted so it cannot claim a task');
    firstWait.resolve({ content: [{ type: 'text', text: '当前轮询已中断，没有领取新请求。' }], structuredContent: { task: null, interrupted: true } });
    // Remembered ~1.4 s tolerance -> next watch answers at ~1 s with a call_id instead of being dropped again.
    const t0 = Date.now();
    const r = await f.call('duty', { action: 'wait', watch: true });
    const took = Date.now() - t0;
    assert.ok(took >= 900 && took < 1400, `degraded answer after ${took}ms`);
    assert.equal(sc(r).status, 'running'); const id = sc(r).call_id;
    assert.equal(f.calls[1].signal.aborted, false);
    setTimeout(() => f.calls[1].resolve({ content: [{ type: 'text', text: 'task arrived' }], structuredContent: { task: { task_id: 'mreq_2' } } }), 300);
    const r2 = await f.call('wait_result', { call_id: id, watch: true });
    assert.equal(sc(r2).task.task_id, 'mreq_2');
    // A held response longer than the remembered limit clears the degrade.
    const reg = f.t.longCalls; const key = [...reg.tolerance.keys()][0];
    reg.noteHeld(key, 5000); assert.equal(reg.clientLimitMs(key), 0);
  } finally { await f.close(); }
});

// ---------- duty seat + watch + inline steering on the real CanvasConsole ----------
function fixture() {
  let now = Date.now();
  const cc = new CanvasConsole({ now: () => now }); cc.dutyPublishSeats = () => {};
  const project = { id: 'fixture', name: 'fixture', root: process.cwd() };
  cc.backend = { projects: () => [project], currentProjectId: () => project.id, resolveProject: () => project, read: () => [], post: () => ({}) };
  const session = crypto.randomUUID(); let token;
  const ctx = (signal) => ({ owner: 'bridge:' + session, actor: { kind: 'remote', client: 'fixture', sessionId: session, mcpSession: session, dutySeatToken: token }, signal });
  const rpc = (action, args = {}, signal) => cc.handleChatTool('duty', { action, name: 'watch-seat', seat_token: token, wait_next: false, timeout_ms: 1000, ...args }, ctx(signal));
  return { cc, ctx, rpc, async register() { token = (await rpc('script')).structuredContent.seat_token; assert.ok(token); } };
}
function live(key = 'chat-1') {
  let steer = false; const progress = [];
  return { agentName: 'watch-seat', chatSessionKey: key, progress, isCancelled: () => false, onCancel: () => ({ dispose() {} }), isSteerRequested: () => steer, steer() { steer = true; }, onProgressText: (s) => progress.push(s) };
}
const body = (r) => r.content.map((c) => c.text).join('\n');
const taskOf = (r) => r.structuredContent?.task?.task_id;

test('duty watch=true ignores timeout_ms and returns only when a real task arrives', async () => {
  const f = fixture(); await f.register();
  let settled = false;
  const w = f.rpc('wait', { watch: true, timeout_ms: 1000 }).then((r) => { settled = true; return r; });
  await sleep(1500); assert.equal(settled, false, 'watch wait must outlive timeout_ms');
  const asked = f.cc.dutyAsk('watch-seat', 'hello from chat');
  const r = await w; assert.match(body(r), /hello from chat/);
  await f.rpc('done', { task_id: taskOf(r), text: 'ok' }); assert.equal(await asked, 'ok');
  // Non-watch keeps its normal idle timeout.
  const idle = await f.rpc('wait', { timeout_ms: 1000 }); assert.equal(idle.structuredContent.task, null);
});

test('steering: the chat turn ends, the steering turn re-attaches to the same task and its text rides on the next tool result', async () => {
  const f = fixture(); await f.register();
  const first = live('chat-1');
  const turn1 = f.cc.dutyAsk('watch-seat', 'build the page', { liveChat: first });
  const claim = await f.rpc('wait'); const id = taskOf(claim); assert.ok(id);
  f.cc.dutyDirectProgress(id, 'working');
  first.steer(); // user sends a steering message in the same chat
  const notice1 = f.cc.dutyPostCallNotice(f.ctx().owner, f.ctx().actor, 'read_files');
  assert.equal(notice1.steerPending, true); assert.doesNotMatch(notice1.text, /done.*交回当前进度/);
  const r1 = await turn1; assert.match(r1.text, /引导/); // turn 1 finished gracefully, claim still running
  assert.equal(f.cc.dutyClaims.get(id).status, 'claimed');
  f.cc.dutyDirectProgress(id, 'buffered while parked');
  const second = live('chat-1');
  const turn2 = f.cc.dutyAsk('watch-seat', () => 'FULL PROMPT (must not become a new task)', { liveChat: second, steerText: () => 'use blue, not red' });
  assert.deepEqual(second.progress, ['buffered while parked']);
  const notice2 = f.cc.dutyPostCallNotice(f.ctx().owner, f.ctx().actor, 'edit_file');
  assert.match(notice2.text, /use blue, not red/); assert.deepEqual(notice2.guidance, ['use blue, not red']);
  assert.equal(f.cc.dutyPostCallNotice(f.ctx().owner, f.ctx().actor, 'edit_file'), null, 'delivered once');
  // Guidance queued by API is delivered on progress; a pending one blocks done until read.
  f.cc.dutySteer(id, 'also add a footer');
  const blocked = await f.rpc('done', { task_id: id, text: 'premature' });
  assert.equal(blocked.structuredContent.error_code, 'STEER_PENDING'); assert.match(body(blocked), /footer/);
  f.cc.dutySteer('watch-seat', 'and a title');
  const prog = await f.rpc('progress', { task_id: id, text: 'adjusting' });
  assert.match(body(prog), /and a title/);
  await f.rpc('done', { task_id: id, text: 'page built in blue with footer and title' });
  const r2 = await turn2; assert.equal(r2.text, 'page built in blue with footer and title');
  assert.equal(f.cc.dutyDirect.length, 0);
  assert.equal(f.cc.dutyClaims.size, 1, 'no second task was created');
});

test('steering off (allde.duty.steerInline=false) keeps the old hand-back instruction', async () => {
  globalThis.__ocDutySteerInline = () => false;
  try {
    const f = fixture(); await f.register(); const ui = live('chat-x');
    const turn = f.cc.dutyAsk('watch-seat', 'task', { liveChat: ui }); const c = await f.rpc('wait'); ui.steer();
    const n = f.cc.dutyPostCallNotice(f.ctx().owner, f.ctx().actor, 'read_files'); assert.equal(n.steer, true); assert.match(n.text, /duty\(action="done"/);
    await f.rpc('done', { task_id: taskOf(c), text: 'x' }); await turn;
  } finally { delete globalThis.__ocDutySteerInline; }
});

test('provider passes the newest user message (runtime_context stripped) as steering text', () => {
  const src = fs.readFileSync(new URL('../recovered/esm/000-extension.js/module-0171.mjs', import.meta.url), 'utf8');
  const lo = src.indexOf('var ocDutySecret ='), hi = src.indexOf('var ocDutyInfoOriginal =', lo); assert.ok(lo >= 0 && hi > lo);
  const box = vm.createContext({ require: real, ocDutyRandom: crypto.randomBytes, ocDutyHttp: http, setInterval, clearInterval, setTimeout, clearTimeout, __ocDuty: {}, __ocDutyChatTurns: new Map() });
  vm.runInContext(src.slice(lo, hi), box);
  assert.equal(box.ocDutySteerText([{ role: 'user', content: 'old' }, { role: 'assistant', content: 'r' }, { role: 'user', content: '<runtime_context>ctx</runtime_context>switch to plan B' }]), 'switch to plan B');
  assert.equal((src.match(/steerText: \(\) => ocDutySteerText\(body\.messages\)/g) || []).length, 2);
});

test('non-watch duty wait: timeout_ms is not capped (no 55 s maximum); waits beyond setTimeout\'s 2^31-1 ms re-arm', async () => {
  const f = fixture(); await f.register();
  const tools = f.cc.tools ? f.cc.tools() : [];
  const flush = () => new Promise((r) => setImmediate(r));
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const total = 3e9; // ~35 days
    let settled = false;
    const w = f.rpc('wait', { timeout_ms: total }).then((r) => { settled = true; return r; });
    await flush(); mock.timers.tick(60000); await flush();
    assert.equal(settled, false, 'wait must outlive the old 55 s cap');
    mock.timers.tick(2147483647 - 60000); await flush(); await flush();
    assert.equal(settled, false, 'a wait longer than setTimeout\'s limit must not fire early');
    mock.timers.tick(total - 2147483647 + 10); await flush(); await flush();
    assert.equal(settled, true);
    assert.equal((await w).structuredContent.task, null);
  } finally { mock.timers.reset(); }
});

test('wait tool schemas carry no timeout_ms maximum', () => {
  const src = fs.readFileSync(new URL('../recovered/shared/canvas-console.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /WAIT_MAX_MS|最大 55000/);
  assert.doesNotMatch(src, /timeout_ms: \{[^}]*maximum/);
});
