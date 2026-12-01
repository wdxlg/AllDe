import test from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

const req = createRequire(import.meta.url);
const origLoad = Module._load;
const vscodeStub = {
  Uri: {
    file(fsPath) {
      const resolved = path.resolve(String(fsPath || ''));
      return { scheme: 'file', fsPath: resolved, path: resolved.replace(/\\/g, '/'), toString: () => 'file://' + resolved.replace(/\\/g, '/') };
    },
    parse(str) {
      const s = String(str || '');
      if (s.startsWith('file://')) {
        const p = s.replace(/^file:\/\/\/?/, '');
        return vscodeStub.Uri.file(process.platform === 'win32' && /^[A-Za-z]:/.test(p) ? p : '/' + p);
      }
      return { scheme: 'https', fsPath: '', path: s, toString: () => s };
    },
    joinPath(base, ...segs) {
      return vscodeStub.Uri.file(path.join(base.fsPath, ...segs));
    }
  },
  Position: class { constructor(line, character) { this.line = line; this.character = character; } },
  Range: class { constructor(start, end) { this.start = start; this.end = end; } },
  Location: class { constructor(uri, range) { this.uri = uri; this.range = range; } },
  workspace: { getConfiguration: () => ({ get: (_k, def) => def }), workspaceFolders: [] }
};
Module._load = function(request, parent, isMain) {
  if (request === 'vscode') return vscodeStub;
  return origLoad.call(this, request, parent, isMain);
};
globalThis.require = req;

const { CanvasConsole, buildDutyRunnerScript } = await import('../recovered/shared/canvas-console.mjs');
const { createToolPresentation, relativeResource } = await import('../recovered/esm/000-extension.js/module-0180.mjs');

function makeBackend() {
  const msgs = [];
  const defaultProject = { id: 'proj-main', name: 'OpenCode', root: path.resolve('.') };
  return {
    projects: () => [defaultProject],
    resolveProject: () => defaultProject,
    currentProjectId: () => 'proj-main',
    post: (project, msg) => {
      const rec = { id: 'm_' + (msgs.length + 1), cursor: 'c_' + (msgs.length + 1), project, ...msg };
      msgs.push(rec);
      return rec;
    },
    read: () => ({ messages: msgs, nextCursor: null })
  };
}

test('multi-seat concurrent duty sessions forward 100% of tool cards to the right liveChat without collision or bridge:<uuid> loss', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-duty-trace-'));
  let cc = null;
  try {
    let now = 1_796_034_800_000;
    cc = new CanvasConsole({ now: () => now });
    cc.dutyPublishSeats = () => {}; // never announce fixture seats in the real shared hub
    cc.configure({ storeDir: tmpDir, backend: makeBackend() });
    const liveMap = new Map();
    globalThis.__ocDutyLiveChats = liveMap;

    const eventsA = [];
    const eventsB = [];
    const mkLive = (arr, label) => ({
      usageLabel: label,
      getChatTaskId: () => '',
      isSteerRequested: () => false,
      onThinking: (t) => arr.push({ type: 'thinking', t }),
      onProgressText: (t) => arr.push({ type: 'progress', t }),
      onHostTools: (ht) => arr.push({ type: 'host_tools', count: ht.length }),
      onToolStart: (id, name, args) => arr.push({ type: 'tool_start', id, name, args }),
      onToolEnd: (id, name, args, out, isErr) => arr.push({ type: 'tool_end', id, name, isErr, out }),
      flushStream: () => arr.push({ type: 'flush' })
    });

    const sessA = 'ac2e1045-62b5-4921-b4c9-08e3bd4c16bd';
    const sessB = 'f4981111-2222-4333-8444-555555555555';
    const ownerA = 'bridge:' + sessA;
    const ownerB = 'bridge:' + sessB;

    // Register seat A and seat B with shared client label "opencode-duty" (reproducing previous collision)
    const regA = await cc.handleChatTool('duty', { action: 'script', name: 'opencode-duty-8c81' }, {
      owner: ownerA,
      actor: { kind: 'remote', label: 'opencode-duty', client: 'opencode-duty', sessionId: sessA, mcpSession: sessA }
    });
    const tokA = regA.structuredContent.seat_token;
    // Simulate legacy persisted "bridge:<uuid>" stored in mcpSession before upgrade
    cc.ids.get('ai:opencode-duty-8c81').duty.mcpSession = 'bridge:' + sessA;

    const regB = await cc.handleChatTool('duty', { action: 'script', name: 'opencode-duty-f498' }, {
      owner: ownerB,
      actor: { kind: 'remote', label: 'opencode-duty', client: 'opencode-duty', sessionId: sessB, mcpSession: sessB }
    });
    const tokB = regB.structuredContent.seat_token;

    const liveA = mkLive(eventsA, '对话 A');
    const liveB = mkLive(eventsB, '对话 B');
    liveMap.set('opencode-duty-8c81', liveA);
    liveMap.set('opencode-duty-f498', liveB);

    const askPromiseA = cc.dutyAsk('opencode-duty-8c81', '请修复显示问题', { liveChat: liveA });
    const askPromiseB = cc.dutyAsk('opencode-duty-f498', '另一个并行任务', { liveChat: liveB });

    // Both seats claim their respective requests concurrently!
    const claimA = await cc.handleChatTool('duty', { action: 'wait', name: 'opencode-duty-8c81', seat_token: tokA, timeout_ms: 1000 }, {
      owner: ownerA,
      actor: { kind: 'remote', label: 'opencode-duty', client: 'opencode-duty', sessionId: sessA, mcpSession: sessA }
    });
    const claimB = await cc.handleChatTool('duty', { action: 'wait', name: 'opencode-duty-f498', seat_token: tokB, timeout_ms: 1000 }, {
      owner: ownerB,
      actor: { kind: 'remote', label: 'opencode-duty', client: 'opencode-duty', sessionId: sessB, mcpSession: sessB }
    });
    const taskIdA = claimA.structuredContent.task.task_id;
    const taskIdB = claimB.structuredContent.task.task_id;
    assert.ok(taskIdA && taskIdB && taskIdA !== taskIdB);

    // Seat A calls set_todos over stateful session A while Seat B is ALSO claimed!
    const recTodos = cc.begin(ownerA, { kind: 'remote', label: 'opencode-duty', client: 'opencode-duty', sessionId: sessA, mcpSession: sessA }, 'set_todos', {
      task_title: '修复值守富文本轨迹',
      todos: [{ id: '1', title: '定位根因', status: 'in_progress' }]
    });
    cc.end(recTodos, {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: { card_id: 'card-uuid-8c81', overview_session_id: 'ov-uuid-8c81' }
    });

    // Seat A reconnects on a fresh stateless connection (new random bridge:<uuid>, no sessionId) carrying X-Opencode-Duty-Seat -> dutySeatToken
    const ephemeralOwner = 'bridge:99999999-8888-4777-a666-555555555555';
    const recRead = cc.begin(ephemeralOwner, { kind: 'remote', label: 'opencode-duty', client: 'opencode-duty', dutySeatToken: tokA }, 'read_files', {
      files: [{ path: 'OpenCode-Source/recovered/shared/canvas-console.mjs' }]
    });
    cc.end(recRead, { content: [{ type: 'text', text: '=== READ_FILES BEGIN ===' }] });

    // A card label/reference alone must never inject a tool or its output into another live chat.
    const ephemeralOwner2 = 'bridge:77777777-6666-4555-a444-333333333333';
    const recPatch = cc.begin(ephemeralOwner2, { kind: 'remote', label: 'opencode-duty', client: 'opencode-duty' }, 'apply_patch', {
      patch: '*** Begin Patch\n*** Update File: OpenCode-Source/recovered/shared/canvas-console.mjs\n*** End Patch'
    }, { task_id: 'card-uuid-8c81', overview_session_id: 'ov-uuid-8c81' });
    cc.end(recPatch, { content: [{ type: 'text', text: 'status: success' }] });

    // Seat B runs its own command concurrently
    const recCmdB = cc.begin(ownerB, { kind: 'remote', label: 'opencode-duty', client: 'opencode-duty', sessionId: sessB, mcpSession: sessB }, 'run_command', {
      command: 'git status'
    });
    cc.end(recCmdB, { content: [{ type: 'text', text: 'status: completed\nexit_code: 0\n--- OUTPUT BEGIN ---\nclean\n--- OUTPUT END ---' }] });

    assert.deepEqual(
      eventsA.filter((e) => e.type === 'tool_start').map((e) => e.name),
      ['set_todos', 'read_files'],
      'Only authenticated seat A calls reach the originating liveChat A'
    );
    assert.deepEqual(
      eventsA.filter((e) => e.type === 'tool_end').map((e) => e.name),
      ['set_todos', 'read_files']
    );
    assert.deepEqual(
      eventsB.filter((e) => e.type === 'tool_start').map((e) => e.name),
      ['run_command'],
      'Seat B must only receive its own run_command card'
    );

    await cc.handleChatTool('duty', { action: 'done', name: 'opencode-duty-8c81', seat_token: tokA, task_id: taskIdA, text: 'A 完成', wait_next: false }, {
      owner: ownerA, actor: { kind: 'remote', sessionId: sessA }
    });
    await cc.handleChatTool('duty', { action: 'done', name: 'opencode-duty-f498', seat_token: tokB, task_id: taskIdB, text: 'B 完成', wait_next: false }, {
      owner: ownerB, actor: { kind: 'remote', sessionId: sessB }
    });
    const resA = await askPromiseA;
    const resB = await askPromiseB;
    assert.equal(resA.text, 'A 完成');
    assert.equal(resA._liveChat, liveA);
    assert.equal(resB.text, 'B 完成');
    assert.equal(resB._liveChat, liveB);
  } finally {
    if (cc?.dutyModelTimer) clearInterval(cc.dutyModelTimer);
    if (cc?.saveTimer) clearTimeout(cc.saveTimer);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
});

test('Bridge coordination tools render clean Chinese titles in both running and completed states without "running" suffix', () => {
  const todosArgs = {
    task_title: '对齐 Arena 富交互体验',
    todos: [
      { id: '1', title: '取证根因', status: 'completed' },
      { id: '2', title: '修复代码', status: 'in_progress' },
      { id: '3', title: '回归构建', status: 'pending' }
    ]
  };
  const runningTodos = createToolPresentation({ toolName: 'set_todos', args: todosArgs }, '', { isComplete: false, useOpenCodeStyle: true });
  assert.match(runningTodos.title, /更新任务清单 · 对齐 Arena 富交互体验 \(1\/3\)/);
  assert.equal(runningTodos.data.summary, '当前进行中：修复代码');
  assert.match(runningTodos.data.output, /\[✓\] 取证根因/);
  assert.match(runningTodos.data.output, /\[→\] 修复代码/);

  const completedTodos = createToolPresentation({ toolName: 'set_todos', args: todosArgs }, 'ok', { isComplete: true, durationMs: 120, useOpenCodeStyle: true });
  assert.match(completedTodos.title, /已更新任务清单 · 对齐 Arena 富交互体验 \(1\/3\)/);
  assert.doesNotMatch(completedTodos.title, /running/i);

  const handoffDone = createToolPresentation({ toolName: 'handoff', args: { summary: '全部验证通过并已发布 staging' } }, 'ok', { isComplete: true, durationMs: 85, useOpenCodeStyle: true });
  assert.match(handoffDone.title, /已完成阶段交接 · 全部验证通过并已发布 staging/);

  const unknownDone = createToolPresentation({ toolName: 'custom_ tool_xyz'.replace(' ', ''), args: {} }, 'done', { isComplete: true, useOpenCodeStyle: true });
  assert.equal(unknownDone.title, '已完成 · custom_tool_xyz');
  assert.doesNotMatch(unknownDone.title, /running/i);
});

test('relativeResource resolves Bridge-relative paths (OpenCode-Source/...) even when initial root is user homedir', () => {
  const homeUri = vscodeStub.Uri.file(os.homedir());
  const resolved = relativeResource(homeUri, 'OpenCode-Source/recovered/shared/canvas-console.mjs');
  assert.ok(resolved && resolved.fsPath);
  if (fs.existsSync('E:\\OpenCode-Source\\recovered\\shared\\canvas-console.mjs')) {
    assert.equal(resolved.fsPath.toLowerCase(), 'e:\\opencode-source\\recovered\\shared\\canvas-console.mjs');
  }
});

test('module-0177 discrete multi-step thinking splitter separates non-prefix step thoughts and ignores legacy keepalive placeholder', () => {
  const src177 = fs.readFileSync(new URL('../recovered/esm/000-extension.js/module-0177.mjs', import.meta.url), 'utf8');
  assert.ok(src177.includes('seg.kind === "think_break"'), 'module-0177 must support think_break queue segments');
  assert.ok(src177.includes('splitNewThinkingBlock = true'), 'module-0177 onThinking must split discrete non-prefix step thoughts');
  assert.ok(src177.includes('ocRootIsFallbackHome'), 'module-0177 must allow replacing fallback homedir root with real git workspace root');
});

test('buildDutyRunnerScript v2.3 attaches seat headers, uses silent status=check heartbeats, and tracks set_todos card IDs', () => {
  const py = buildDutyRunnerScript('opencode-duty-8c81', 'dseat_testtoken123', 60);
  assert.ok(py.includes('opencode-duty/2.3'));
  assert.ok(py.includes("hdrs['X-Opencode-Duty-Seat'] = str(seat_tok)"));
  assert.ok(py.includes("hdrs['X-Opencode-Duty-Name']"));
  assert.ok(py.includes("'action':'check'"));
  assert.ok(!py.includes('正在执行宿主操作…'), 'v2.3 runner must never pollute thinking blocks with placeholder heartbeat text');
  assert.ok(py.includes("st['active_card_id'] = cid"));
  assert.ok(py.includes('唯一允许在原网站发消息的时机'));
});

test('DEFAULT_DUTY_PROMPT is short (connect + start + duty), duty returns the full guide on first join, V5/V4 auto-migrate', () => {
  const m2692 = fs.readFileSync(new URL('../recovered/esm/027-workbench.desktop.main.js/module-2692.mjs', import.meta.url), 'utf8');
  const m2667 = fs.readFileSync(new URL('../recovered/esm/018-sessions.desktop.main.js/module-2667.mjs', import.meta.url), 'utf8');
  const line = (src, name) => src.split(/\r?\n/).find((l) => l.startsWith('var ' + name + ' = '));
  const val = (l, name) => JSON.parse(l.replace(new RegExp('^var ' + name + ' = '), '').replace(/;$/, ''));
  const d1 = line(m2692, 'DEFAULT_DUTY_PROMPT'), d2 = line(m2667, 'DEFAULT_DUTY_PROMPT');
  assert.ok(d1 && d2);
  assert.equal(d1, d2);
  const promptVal = val(d1, 'DEFAULT_DUTY_PROMPT');
  assert.ok(promptVal.length < 120, 'duty prompt should stay short');
  assert.match(promptVal, /调用 start/);
  assert.match(promptVal, /duty 工具/);
  const v5 = val(line(m2692, 'LEGACY_DUTY_PROMPT_V5'), 'LEGACY_DUTY_PROMPT_V5');
  assert.match(v5, /原网站\/宿主软件全程静默（零废话铁律）/);
  assert.match(v5, /mcp_duty\.py v2\.3/);
  for (const src of [m2692, m2667]) {
    assert.match(src, /var LEGACY_DUTY_PROMPT_V4 = /);
    assert.match(src, /DEFAULT_DUTY_PROMPT_VARIANTS = \[DEFAULT_DUTY_PROMPT, LEGACY_DUTY_PROMPT_V5, LEGACY_DUTY_PROMPT_V4,/);
    assert.match(src, /box \|\| this\.configuredDutyPrompt\(\) \|\| DEFAULT_DUTY_PROMPT\)/);
  }
  for (const rel of ['../recovered/shared/canvas-console.mjs', '../recovered/esm/000-extension.js/canvas-console.mjs']) {
    const cc = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.match(cc, /原网站\/宿主软件全程静默铁律/);
    assert.match(cc, /原网站全程静默与接近 100 步续轮铁律/);
    assert.match(cc, /export const DUTY_ONBOARD_GUIDE = .*原网站\/宿主软件全程静默（零废话铁律）.*接近 100 步/);
    assert.match(cc, /\$\{scriptHint\}\$\{firstGuide\}/);
  }
});
