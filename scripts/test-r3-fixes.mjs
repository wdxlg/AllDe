// Round-3 regression tests (collaboration, workflow, web). Run: node --test scripts/test-r3-fixes.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shared = (f) => pathToFileURL(path.join(root, 'recovered', 'shared', f)).href;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oc-r3-'));

const { readJsonGuardedSync, withFileLockSync, mergeThreeWay } = await import(shared('concurrency-runtime.mjs'));
const { capCollaborationState } = await import(shared('collaboration-runtime.mjs'));
const { StaffStore, capStaffState } = await import(shared('collaboration-staff-store.mjs'));
const { ocJobCleanOutput, ocJobProgressKind } = await import(shared('oc-command-jobs.mjs'));

// ---------- b/d: team files ----------
test('readJsonGuardedSync tells missing, unreadable and ok apart', () => {
  const d = tmp();
  assert.equal(readJsonGuardedSync(path.join(d, 'none.json')).state, 'missing');
  fs.writeFileSync(path.join(d, 'bad.json'), '{"chat":[');
  assert.equal(readJsonGuardedSync(path.join(d, 'bad.json'), { retries: 1 }).state, 'bad');
  fs.writeFileSync(path.join(d, 'empty.json'), '');
  assert.equal(readJsonGuardedSync(path.join(d, 'empty.json'), { retries: 1 }).state, 'bad');
  fs.writeFileSync(path.join(d, 'ok.json'), '{"a":1}');
  assert.deepEqual(readJsonGuardedSync(path.join(d, 'ok.json')), { state: 'ok', value: { a: 1 } });
});

test('withFileLockSync is exclusive and cleans up its lock file', () => {
  const d = tmp(), f = path.join(d, 'team.json');
  const inner = withFileLockSync(f, () => { assert.ok(fs.existsSync(f + '.lock')); let ran = false; withFileLockSync(f, () => { ran = true; }, { timeoutMs: 100, onTimeout: () => {} }); return ran; });
  assert.equal(inner, true, 'second writer runs after the timeout instead of failing');
  assert.equal(fs.existsSync(f + '.lock'), false);
});

const msg = (id, text, extra = {}) => ({ id, time: new Date(Date.UTC(2026, 10, 29, 0, 0, Number(id.replace(/\D/g, '')) || 0)).toISOString(), channel: 'group', to: [], from: 'user', text, ...extra });

test('two windows replying to the same team keep both messages (three-way merge)', () => {
  const base = { chat: [msg('m1', 'hi')], chatPersona: {}, threads: [] };
  const winA = structuredClone(base); winA.chat.push(msg('m2', 'from A'));
  const disk = structuredClone(base); disk.chat.push(msg('m3', 'from B'));
  const merged = mergeThreeWay(base, winA, disk);
  assert.deepEqual(merged.chat.map((m) => m.id).sort(), ['m1', 'm2', 'm3']);
});

test('persona edit saved over a stale snapshot does not drop messages written meanwhile', () => {
  const base = { chat: [msg('m1', 'hi')], chatPersona: { group: 'p1' } };
  const ours = structuredClone(base); delete ours.chatPersona.group;
  const disk = structuredClone(base); disk.chat.push(msg('m2', 'arrived while the persona dialog was open'));
  const merged = mergeThreeWay(base, ours, disk);
  assert.deepEqual(merged.chat.map((m) => m.id), ['m1', 'm2']);
  assert.equal('group' in merged.chatPersona, false);
});

test('a deliberate delete survives the merge; edits elsewhere to untouched items win', () => {
  const base = { chat: [msg('m1', 'a'), msg('m2', 'b')], threads: [{ id: 'aaaaaa', title: '' }] };
  const ours = structuredClone(base); ours.chat = ours.chat.filter((m) => m.id !== 'm1');
  const disk = structuredClone(base); disk.chat[1].text = 'b (edited elsewhere)'; disk.threads.push({ id: 'bbbbbb', title: 'new' });
  const merged = mergeThreeWay(base, ours, disk);
  assert.deepEqual(merged.chat.map((m) => [m.id, m.text]), [['m2', 'b (edited elsewhere)']]);
  assert.deepEqual(merged.threads.map((t) => t.id), ['aaaaaa', 'bbbbbb']);
});

// ---------- d: trimming keeps unread ----------
test('collaboration message cap drops read messages before unread ones', () => {
  const messages = [];
  for (let i = 0; i < 1100; i++) messages.push({ id: 'x' + i, sequence: i + 1, state: i < 50 ? 'sent' : 'processed' });
  const state = capCollaborationState({ messages, tasks: [] });
  assert.equal(state.messages.length, 1000);
  assert.equal(state.messages.filter((m) => m.state === 'sent').length, 50, 'the 50 oldest messages are unread and must survive');
});

// ---------- a: staff ledger capping ----------
test('staff ledger over its limits is trimmed (finished teams only) instead of failing every write', () => {
  const d = tmp(), dir = path.join(d, 'staff');
  fs.mkdirSync(dir, { recursive: true });
  const employee = { id: 'employee_' + crypto.randomUUID(), kind: 'api', version: 1, allowedPaths: ['.'], name: 'e', enabled: true };
  const runs = [], tasks = [];
  for (let i = 0; i < 130; i++) {
    const id = 'team_' + crypto.randomUUID();
    runs.push({ id, memberIds: [employee.id], version: 1, nativeRequests: 0, integrations: [], phase: i === 0 ? 'active' : 'completed', updatedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() });
    tasks.push({ id: 'staffjob_' + crypto.randomUUID(), status: 'completed', attempts: [], dependencies: [], staff: { runId: id, employeeId: employee.id } });
  }
  const messages = []; for (let i = 0; i < 1200; i++) messages.push({ id: 'm' + i, sequence: i + 1, state: 'processed' });
  const file = path.join(dir, 'employees-and-teams.v1.json');
  fs.writeFileSync(file, JSON.stringify({ format: 'opencode.employees-and-teams', schemaVersion: 1, revision: 1, employees: [employee], runs, tasks, messages, messageSequence: 1200, events: [] }));
  const store = new StaffStore({ directory: d, file: path.join(d, 'rules.json'), atomic: async (f, v) => fs.writeFileSync(f, JSON.stringify(v)), emit: () => {} });
  const data = store.read();
  assert.ok(data.runs.length <= 100 && data.messages.length <= 1000);
  assert.ok(data.runs.some((r) => r.phase === 'active'), 'the active team is never trimmed');
  assert.ok(data.tasks.every((t) => data.runs.some((r) => r.id === t.staff.runId)), 'no task is left pointing at a trimmed team');
  const capped = capStaffState(structuredClone(data));
  assert.equal(capped.runs.length, data.runs.length);
});

// ---------- g: progress collapsing ----------
test('coverage rows with numeric file names and runs of # are kept; real progress redraws collapse', () => {
  const coverage = ['File       | % Stmts | % Branch', '1.js       |   85.5% |    90%', '2.js       |   70.1% |    60%', 'test10.js  85%', 'test11.js  86%'].join('\n');
  assert.equal(ocJobCleanOutput(coverage).text, coverage);
  const hashes = ['####', '####', '####', '## Title', '############'].join('\n');
  assert.equal(ocJobCleanOutput(hashes).text, hashes);
  const separators = ['------', '------', '| a | b |', '|---|---|'].join('\n');
  assert.equal(ocJobCleanOutput(separators).text, separators);
  const bar = ['[####      ] 40%', '[#######   ] 70%', '[##########] 100%', 'done'].join('\n');
  const cleaned = ocJobCleanOutput(bar).text;
  assert.ok(cleaned.includes('[##########] 100%') && !cleaned.includes('40%') && cleaned.includes('done'));
  assert.equal(ocJobCleanOutput('downloading\r10%\r55%\r100%\nok').text, '100%\nok');
  assert.equal(ocJobProgressKind('src/1.js | 85.5% | 90%'), null);
  assert.equal(ocJobProgressKind('######'), null);
  assert.equal(ocJobProgressKind('████████░░ 80%'), 'bar');
});

// ---------- i: UTF-8 page boundaries (helpers from module-0165) ----------
test('command output pages never split a UTF-8 character', () => {
  const src = fs.readFileSync(path.join(root, 'recovered', 'esm', '000-extension.js', 'module-0165.mjs'), 'utf8');
  const pick = (name) => { const i = src.indexOf('function ' + name); assert.ok(i >= 0, name + ' present'); let depth = 0, j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') depth++; else if (src[j] === '}' && --depth === 0) break; } return src.slice(i, j + 1); };
  const lib = new Function(pick('ocUtf8LeadSkip') + '\n' + pick('ocUtf8CompleteLength') + '\nreturn { ocUtf8LeadSkip, ocUtf8CompleteLength };')();
  const buf = Buffer.from('进度：完成 ✓ 😀 ok 中文', 'utf8');
  for (let limit = 4; limit < buf.length; limit++) {
    let off = 0, text = '';
    while (off < buf.length) {
      let page = buf.subarray(off, off + limit);
      assert.equal(lib.ocUtf8LeadSkip(page), 0, 'every page starts on a character boundary');
      if (off + page.length < buf.length) { const whole = lib.ocUtf8CompleteLength(page); if (whole > 0) page = page.subarray(0, whole); }
      const piece = page.toString('utf8'); assert.ok(!piece.includes('\uFFFD'), 'limit ' + limit + ' page ' + JSON.stringify(piece));
      text += piece; off += page.length;
    }
    assert.equal(text, buf.toString('utf8'));
  }
  assert.equal(lib.ocUtf8CompleteLength(Buffer.from([0x61, 0xE4, 0xB8])), 1, 'an unfinished trailing character is held back');
});

// ---------- f: bridge_batch cannot smuggle automation/workflow tools ----------
test('tool filter looks inside bridge_batch (recursively)', () => {
  const src = fs.readFileSync(path.join(root, 'recovered', 'shared', 'work-automation.mjs'), 'utf8');
  const start = src.indexOf('  function toolCallBlocked('), end = src.indexOf('  async function agentLoop(');
  assert.ok(start > 0 && end > start);
  const AUTOPILOT_TOOL_NAMES = new Set(['automation_list', 'automation_run_now']);
  const WORKFLOW_TOOL_NAMES = new Set(['workflow_list', 'workflow_get', 'workflow_save', 'workflow_delete', 'workflow_run', 'workflow_status']);
  const toolAllowed = (n) => !['bridge_ask_user', 'configure_mcp'].includes(n);
  const blocked = new Function('AUTOPILOT_TOOL_NAMES', 'WORKFLOW_TOOL_NAMES', 'toolAllowed', src.slice(start, end) + '\nreturn toolCallBlocked;')(AUTOPILOT_TOOL_NAMES, WORKFLOW_TOOL_NAMES, toolAllowed);
  assert.equal(blocked('read_files', {}), null);
  assert.equal(blocked('bridge_batch', { calls: [{ tool: 'read_files', arguments: {} }] }), null);
  assert.match(blocked('bridge_batch', { calls: [{ tool: 'automation_run_now', arguments: { id: 'x' } }] }), /自动化/);
  assert.match(blocked('bridge_batch', { calls: [{ tool: 'workflow_run', arguments: {} }] }), /工作流/);
  assert.match(blocked('bridge_batch', { calls: [{ tool: 'bridge_batch', arguments: { calls: [{ tool: 'automation_run_now' }] } }] }), /自动化/);
  assert.match(blocked('bridge_batch', { calls: [{ tool: 'bridge_ask_user', arguments: {} }] }), /不可用/);
});

// ---------- j/l: web-shim auth ----------
test('web-shim: direct sign-in uses the current tunnel password, never the legacy global one; sessions without a password hash are refused', async () => {
  let sqlite; try { sqlite = await import('node:sqlite'); } catch { return; }
  const ocRoot = tmp(), home = tmp();
  const dbDir = path.join(ocRoot, 'data', 'user-data', 'User', 'globalStorage'); fs.mkdirSync(dbDir, { recursive: true });
  const db = new sqlite.DatabaseSync(path.join(dbDir, 'state.vscdb'));
  db.exec('CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)');
  db.prepare('INSERT INTO ItemTable VALUES (?, ?)').run('opencode.opencode', JSON.stringify({ 'opencode.webRemote.password': 'legacy-global-1', 'opencode.webRemote.password.ngrok': 'ngrok-pass-22', 'opencode.webRemote.password.cloudflare': 'cf-pass-333' }));
  db.close();
  fs.writeFileSync(path.join(ocRoot, 'data', 'web-remote-tunnel.json'), JSON.stringify({ mode: 'ngrok' }));
  const require = createRequire(import.meta.url);
  const { createAuth } = require(path.join(root, 'recovered', 'web-shim', 'lib', 'auth.cjs'));
  const auth = createAuth({ home, token: 'tok', opencodeRoot: ocRoot, loopbackAutoLogin: false, log: () => {} });
  const req = { headers: { host: 'pc:8750' }, socket: { remoteAddress: '192.168.1.5' } };
  assert.equal(auth.passwordOk('legacy-global-1', ''), false);
  assert.equal(auth.passwordOk('ngrok-pass-22', ''), true);
  assert.equal(auth.passwordOk('cf-pass-333', ''), false);
  const headers = {}; const res = { getHeader: (k) => headers[k], setHeader: (k, v) => { headers[k] = v; } };
  assert.equal(auth.login(req, res, 'ngrok-pass-22').status, 200);
  const cookie = String([].concat(headers['Set-Cookie'])[0]).split(';')[0];
  const req2 = { headers: { host: 'pc:8750', cookie }, socket: { remoteAddress: '192.168.1.5' } };
  assert.equal(auth.check(req2, null), true);
  const key = auth.sessionKey(req2); assert.ok(key && auth.validKey(key));
  // a session saved by an older version (no pwh) is no longer accepted
  const legacyHome = tmp(), sid = 'x'.repeat(43), k = crypto.createHash('sha256').update(sid).digest('hex');
  fs.writeFileSync(path.join(legacyHome, 'sessions.json'), JSON.stringify({ [k]: { created: Date.now(), last: Date.now(), kind: 'password', tunnel: '' } }));
  const auth2 = createAuth({ home: legacyHome, token: 'tok', opencodeRoot: ocRoot, loopbackAutoLogin: false, log: () => {} });
  assert.equal(auth2.check({ headers: { host: 'pc', cookie: 'oc_shim_sid=' + sid }, socket: { remoteAddress: '192.168.1.5' } }, null), false);
});
