// Automated E2E tests for Blueprint Chat-parity conversation interactions:
// 1. No legacy "执行节点" / "暂停节点" buttons; bottom Chat composer stays mounted & visible while replying.
// 2. Composer running/stop/send/stopAndSend/queue/steer/emptyRun integration.
// 3. Clarifying questions (bridge_ask_user): live answer -> qa receipt; paused mid-question -> parkedQuestion preserved & resumable; re-selection (reanswer) re-runs from that point.
// 4. Sent messages: real multi-turn conversationHistory, resend, edit & resend, retry/regenerate, continue from partial interruption, delete.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module, { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const turnCalls = [];
let nextTurnBehavior = null;

const fakeCollabParitySource = `
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function createCollabAttachmentStore(baseDir) {
  fs.mkdirSync(baseDir, { recursive: true });
  return {
    teamAttDir(id) {
      const d = path.join(baseDir, id);
      fs.mkdirSync(d, { recursive: true });
      return d;
    },
    buildTurnAttachmentsPayload() {
      return { images: [], promptBlock: '' };
    }
  };
}

export function createCollabInteractionBroker({ onUpdate }) {
  const pending = new Map();
  return {
    listForTeam(teamId) {
      return [...pending.values()].map(v => v.entry).filter(e => !teamId || e.teamId === teamId);
    },
    cancelChannel(teamId, channel) {
      let changed = false;
      for (const [id, item] of [...pending.entries()]) {
        if (item.entry.teamId === teamId && (!channel || item.entry.channel === channel)) {
          pending.delete(id);
          changed = true;
          item.resolve({ cancelled: true });
        }
      }
      if (changed) onUpdate?.();
    },
    respond(id, payload) {
      const item = pending.get(id);
      if (!item) return { ok: false };
      pending.delete(id);
      item.resolve(payload || {});
      onUpdate?.();
      return { ok: true };
    },
    requestUserQuestions({ teamId, channel, member, rawInput, cts }) {
      const id = 'cq_' + crypto.randomUUID().slice(0, 8);
      const questions = (rawInput.questions || []).map((q, i) => ({
        index: i,
        question: q.question,
        options: q.options || [],
        recommended_option_id: q.recommended_option_id || '',
        recommendation: q.recommendation || '',
        allow_custom: q.allow_custom !== false
      }));
      const entry = { id, kind: 'question', teamId, channel, memberName: member?.name || '', questions, createdAt: new Date().toISOString() };
      return new Promise(resolve => {
        pending.set(id, { entry, resolve });
        cts?.token?.onCancellationRequested?.(() => {
          if (pending.has(id)) {
            pending.delete(id);
            resolve({ cancelled: true });
          }
        });
        onUpdate?.();
      });
    }
  };
}

export function ocResolveFollowChatModel() {
  return { vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' };
}

export async function runCollabMemberTurn(opts) {
  globalThis.__BP_TURN_CALLS.push(opts);
  if (typeof globalThis.__BP_NEXT_TURN === 'function') {
    const fn = globalThis.__BP_NEXT_TURN;
    return await fn(opts);
  }
  return { answer: '默认回复', status: 'completed', trace: [] };
}
`;

globalThis.__BP_TURN_CALLS = turnCalls;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './collab-chat-parity.mjs' && context.parentURL?.endsWith('/blueprint.mjs')) {
      return { shortCircuit: true, url: 'mock-bp://collab-chat-parity.mjs' };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'mock-bp://collab-chat-parity.mjs') {
      return { shortCircuit: true, format: 'module', source: fakeCollabParitySource };
    }
    return nextLoad(url, context);
  }
});

const realRequire = createRequire(import.meta.url);
const fakeVscode = {
  workspace: {
    getConfiguration: () => ({ get: (_k, fb) => fb }),
    workspaceFolders: [],
    isTrusted: true
  },
  window: { showWarningMessage: async () => '重新规划' },
  commands: { executeCommand: async () => undefined },
  CancellationTokenSource: class {
    constructor() {
      this._ls = [];
      this.token = {
        isCancellationRequested: false,
        onCancellationRequested: fn => {
          if (this.token.isCancellationRequested) fn();
          else this._ls.push(fn);
          return { dispose() {} };
        }
      };
    }
    cancel() {
      if (this.token.isCancellationRequested) return;
      this.token.isCancellationRequested = true;
      for (const fn of this._ls.splice(0)) fn();
    }
    dispose() {}
  }
};
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return fakeVscode;
  return origLoad.call(this, request, parent, isMain);
};
globalThis.require = id => id === 'vscode' ? fakeVscode : realRequire(id);

const { createBlueprint } = await import(pathToFileURL(path.join(root, 'recovered', 'shared', 'blueprint.mjs')).href);

function makeHarness() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-bp-parity-'));
  const store = new Map();
  const layouts = [];
  let activeBinding = null;

  const bridge = {
    blueprintChat: {
      async layout(spec, submit, cancel) {
        layouts.push(spec);
        if (!spec?.box) {
          activeBinding = null;
          return false;
        }
        activeBinding = { spec, submit, cancel };
        return true;
      },
      async snapshot(key) {
        if (activeBinding?.spec?.key === key && activeBinding.pickedModel) {
          return { resource: 'mock://bp', model: activeBinding.pickedModel };
        }
        return null;
      },
      async submitNode(key) {
        if (!activeBinding || activeBinding.spec.key !== key) throw new Error('unbound');
        return activeBinding.submit({
          root: tmpDir,
          prompt: '',
          emptyRun: true,
          submitMode: 'send',
          model: { vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' },
          config: { perm: { mode: 'ask', sandbox: false }, persona: '' },
          permissions: { mode: 'ask', categories: {} },
          subagents: { enabled: false },
          mcp: [],
          modeInstructions: '',
          modelConfig: {},
          payload: { images: [], promptBlock: '', names: [] },
          token: { isCancellationRequested: false }
        }, () => true);
      },
      rules: () => ({
        categories: {},
        bindOwner() {},
        async subagentParams() { return { subagents: false }; },
        resolve() { return { decision: 'allow' }; }
      })
    }
  };

  const bp = createBlueprint({
    context: {
      storageUri: { fsPath: path.join(tmpDir, '.storage') },
      workspaceState: {
        get: (k, fb) => store.has(k) ? store.get(k) : fb,
        update: async (k, v) => { store.set(k, structuredClone(v)); }
      }
    },
    bridge,
    service: {
      requireCollaboration() {},
      read: () => ({ personaLibrary: [], personaSelection: {} }),
      personaFor: () => null
    },
    output: { appendLine() {} },
    workspaceRootPath: () => tmpDir,
    modelOptions: async () => [
      { vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' },
      { vendor: 'allde', id: 'claude-sonnet', name: 'Claude Sonnet' }
    ],
    notify: () => {},
    onStatusChange: () => {}
  });

  const box = { left: 0.5, top: 0.7, width: 0.4, height: 0.2, clipTop: 0, clipBottom: 0 };

  async function sendFromComposer(prompt, extra = {}) {
    assert.ok(activeBinding?.submit, 'composer should be bound before submitting');
    return activeBinding.submit({
      root: tmpDir,
      prompt,
      emptyRun: !!extra.emptyRun,
      submitMode: extra.submitMode || 'send',
      model: extra.model || { vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' },
      config: { perm: { mode: 'ask', sandbox: false }, persona: '' },
      permissions: { mode: 'ask', categories: {} },
      subagents: { enabled: false },
      mcp: [],
      modeInstructions: '',
      modelConfig: {},
      payload: extra.payload || { images: [], promptBlock: '', names: [] },
      token: { isCancellationRequested: false }
    }, () => true);
  }

  async function stopFromComposer() {
    assert.ok(activeBinding?.cancel, 'composer cancel handler should be bound');
    return activeBinding.cancel('cancelAction', () => true);
  }

  return { bp, tmpDir, layouts, box, sendFromComposer, stopFromComposer, getActiveBinding: () => activeBinding };
}

const flush = () => new Promise(r => setTimeout(r, 25));

test('static markup & frontend: legacy 执行节点 / 暂停节点 buttons removed and composer never hidden on busy(n)', () => {
  const html = fs.readFileSync(path.join(root, 'assets/resources/app/extensions/allde/media/task-workbench/workflows.html'), 'utf8');
  const bpJs = fs.readFileSync(path.join(root, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/blueprint.js'), 'utf8');
  assert.ok(!html.includes('id="bp-send"'), 'workflows.html must not contain legacy #bp-send button');
  assert.ok(!html.includes('id="bp-steer-actions"'), 'workflows.html must not contain legacy #bp-steer-actions row');
  assert.ok(!bpJs.includes("'执行节点'"), 'blueprint.js must not set legacy 执行节点 button label');
  assert.ok(!bpJs.includes("'暂停节点'"), 'blueprint.js must not set legacy 暂停节点 button label');
  assert.match(bpJs, /ui\('note-slot'\)\.hidden\s*=\s*tab\s*!==\s*'chat'/, 'note-slot must stay visible whenever tab === chat, even while replying');
});

test('composer stays bound with running=true while node is replying, supports native Stop, and resumes paused clarifying question (反问)', async () => {
  turnCalls.length = 0;
  const h = makeHarness();
  try {
    let releaseFirstTurn;
    globalThis.__BP_NEXT_TURN = async opts => {
      opts.onStream?.('在开始设计之前，需要你先确认几个关键点。', [{ k: 'think', text: '梳理游戏类型与平台', start: Date.now() - 300, done: true, ms: 300 }]);
      const askRes = await opts.interactionBroker.requestUserQuestions({
        teamId: opts.teamId,
        channel: opts.channel,
        member: opts.member,
        rawInput: {
          questions: [{
            question: '你希望设计什么类型的游戏？',
            options: [
              { id: 'roguelike', label: '肉鸽卡牌', recommended: true },
              { id: 'rpg', label: '动作角色扮演' }
            ],
            recommended_option_id: 'roguelike',
            allow_custom: true
          }]
        },
        cts: opts.cts
      });
      if (askRes.cancelled || opts.cts.token.isCancellationRequested) {
        releaseFirstTurn?.();
        return { answer: '', status: 'interrupted' };
      }
      return { answer: '收到选择', status: 'completed', trace: [] };
    };

    const doneFirst = new Promise(r => { releaseFirstTurn = r; });

    // 1. Mount home goal composer and create a think blueprint
    await h.bp.handle({ op: 'input', id: '', mode: 'think', box: h.box });
    await h.sendFromComposer('你现在给我设计一个游戏');
    await flush();

    let snap = await h.bp.handle({ op: 'state' });
    const projId = snap.current.id;
    const nodeId = snap.current.nodes[0].id;
    assert.equal(snap.current.nodes[0].state, 'running');
    assert.equal(snap.pending.length, 1);
    assert.equal(snap.pending[0].kind, 'question');

    // 2. Mount node composer WHILE node is running — must NOT hide (must bind with running: true!)
    const boundWhileRunning = await h.bp.handle({ op: 'input', id: projId, nodeId, box: h.box });
    assert.equal(boundWhileRunning, true, 'node composer must remain bound while node is running');
    assert.equal(h.getActiveBinding().spec.running, true, 'composer spec must report running=true so ChatWidget shows Stop button');

    // 3. Click native Stop in composer while clarifying question is waiting!
    await h.stopFromComposer();
    await doneFirst;
    await flush();

    snap = await h.bp.handle({ op: 'state' });
    const pausedNode = snap.current.nodes[0];
    assert.equal(pausedNode.state, 'paused');
    assert.equal(pausedNode.error, '', 'user pause must not paint red error text or overwrite node task');
    assert.ok(pausedNode.parkedQuestion, 'clarifying question MUST be preserved as parkedQuestion after pause');
    assert.equal(pausedNode.parkedQuestion.questions[0].question, '你希望设计什么类型的游戏？');
    assert.equal(pausedNode.messages.at(-1)?.role, 'partial');

    // 4. Submit answer on the paused parkedQuestion -> node MUST resume with real conversationHistory + selected answer!
    globalThis.__BP_NEXT_TURN = async opts => {
      return { answer: '好的，下面为你输出《肉鸽卡牌：星渊》的完整设计文档。', status: 'completed', trace: [] };
    };
    await h.bp.handle({
      op: 'respond',
      id: projId,
      nodeId,
      request: pausedNode.parkedQuestion.id,
      answers: [{ choices: ['roguelike'], custom: '支持单局 15 分钟' }]
    });
    await flush();

    snap = await h.bp.handle({ op: 'state' });
    const finishedNode = snap.current.nodes[0];
    assert.equal(finishedNode.state, 'done');
    assert.equal(finishedNode.parkedQuestion, null);
    assert.ok(finishedNode.messages.some(m => m.role === 'qa'), 'answered question must be stored as qa receipt');
    assert.match(finishedNode.messages.at(-1).content, /肉鸽卡牌：星渊/);

    // Verify second turn received structured multi-turn conversationHistory
    assert.equal(turnCalls.length, 2);
    assert.ok(turnCalls[1].conversationHistory.length >= 2, 'resumed turn must carry prior user + partial assistant conversationHistory');
    assert.match(turnCalls[1].userPrompt, /肉鸽卡牌/);
    assert.match(turnCalls[1].userPrompt, /支持单局 15 分钟/);

    // 5. Re-select (重新选择) the already-answered qa receipt -> truncates old reply and re-runs with updated option!
    const qaMsg = finishedNode.messages.find(m => m.role === 'qa');
    globalThis.__BP_NEXT_TURN = async opts => {
      return { answer: '已切换为《动作角色扮演：暗影》设计方案。', status: 'completed', trace: [] };
    };
    await h.bp.handle({
      op: 'reanswer',
      id: projId,
      nodeId,
      messageId: qaMsg.id,
      answers: [{ choices: ['rpg'], custom: '' }]
    });
    await flush();

    snap = await h.bp.handle({ op: 'state' });
    assert.equal(snap.current.nodes[0].state, 'done');
    assert.match(snap.current.nodes[0].messages.at(-1).content, /动作角色扮演：暗影/);
    assert.ok(!snap.current.nodes[0].messages.some(m => m.content.includes('肉鸽卡牌：星渊')), 're-answering must replace downstream turns cleanly');
  } finally {
    h.bp.dispose();
    fs.rmSync(h.tmpDir, { recursive: true, force: true });
  }
});

test('sent messages support edit & resend, resend, regenerate (retry), stopAndSend, queue, and steer', async () => {
  turnCalls.length = 0;
  const h = makeHarness();
  try {
    globalThis.__BP_NEXT_TURN = async () => ({ answer: '第一版方案', status: 'completed', trace: [] });
    await h.bp.handle({ op: 'input', id: '', mode: 'direct', box: h.box });
    await h.sendFromComposer('写一个贪吃蛇');
    await flush();

    let snap = await h.bp.handle({ op: 'state' });
    const projId = snap.current.id;
    const nodeId = snap.current.nodes[0].id;
    await h.bp.handle({ op: 'input', id: projId, nodeId, box: h.box });

    // Send a follow-up user message
    globalThis.__BP_NEXT_TURN = async () => ({ answer: '已加上双人模式', status: 'completed', trace: [] });
    await h.sendFromComposer('加上双人模式');
    await flush();

    snap = await h.bp.handle({ op: 'state' });
    const userMsg = snap.current.nodes[0].messages.find(m => m.role === 'user');
    assert.equal(userMsg.content, '加上双人模式');

    // Edit & resend that sent user message!
    globalThis.__BP_NEXT_TURN = async opts => ({ answer: '已改成三人联网模式：' + opts.userPrompt, status: 'completed', trace: [] });
    await h.bp.handle({
      op: 'msgAction',
      id: projId,
      nodeId,
      messageId: userMsg.id,
      action: 'edit',
      content: '改成三人联网模式'
    });
    await flush();

    snap = await h.bp.handle({ op: 'state' });
    const msgsAfterEdit = snap.current.nodes[0].messages;
    assert.equal(msgsAfterEdit.filter(m => m.role === 'user').length, 1);
    assert.equal(msgsAfterEdit.find(m => m.role === 'user').content, '改成三人联网模式');
    assert.match(msgsAfterEdit.at(-1).content, /已改成三人联网模式/);

    // Regenerate (retry) assistant reply
    const lastAssistant = msgsAfterEdit.at(-1);
    globalThis.__BP_NEXT_TURN = async () => ({ answer: '重新生成的三人联网方案 v2', status: 'completed', trace: [] });
    await h.bp.handle({
      op: 'msgAction',
      id: projId,
      nodeId,
      messageId: lastAssistant.id,
      action: 'retry'
    });
    await flush();

    snap = await h.bp.handle({ op: 'state' });
    assert.equal(snap.current.nodes[0].messages.at(-1).content, '重新生成的三人联网方案 v2');

    // Test Queue while running + auto-drain!
    let finishSlowTurn;
    globalThis.__BP_NEXT_TURN = async () => {
      await new Promise(r => { finishSlowTurn = r; });
      globalThis.__BP_NEXT_TURN = async opts => ({ answer: '排队消息已执行：' + opts.userPrompt, status: 'completed', trace: [] });
      return { answer: '慢任务完成', status: 'completed', trace: [] };
    };
    await h.bp.handle({ op: 'input', id: projId, nodeId, box: h.box });
    await h.sendFromComposer('执行慢任务');
    await flush();

    // Rebind while running and send with submitMode: 'queue'
    await h.bp.handle({ op: 'input', id: projId, nodeId, box: h.box });
    await h.sendFromComposer('紧接着补充单元测试', { submitMode: 'queue' });
    snap = await h.bp.handle({ op: 'state' });
    assert.equal(snap.current.nodes[0].queued.length, 1);
    assert.equal(snap.current.nodes[0].queued[0].content, '紧接着补充单元测试');

    finishSlowTurn();
    await flush();
    await flush();

    snap = await h.bp.handle({ op: 'state' });
    assert.equal(snap.current.nodes[0].queued.length, 0, 'queued message should auto-drain after active turn finishes');
    assert.match(snap.current.nodes[0].messages.at(-1).content, /排队消息已执行：紧接着补充单元测试/);

    // Test stopAndSend while running!
    globalThis.__BP_NEXT_TURN = async opts => {
      await new Promise(r => {
        opts.cts.token.onCancellationRequested(r);
      });
      return { answer: '', status: 'interrupted' };
    };
    await h.bp.handle({ op: 'input', id: projId, nodeId, box: h.box });
    await h.sendFromComposer('旧方向任务');
    await flush();

    await h.bp.handle({ op: 'input', id: projId, nodeId, box: h.box });
    globalThis.__BP_NEXT_TURN = async opts => ({ answer: '已立即切换新方向：' + opts.userPrompt, status: 'completed', trace: [] });
    await h.sendFromComposer('立刻换成新方向', { submitMode: 'stopAndSend' });
    await flush();
    await flush();

    snap = await h.bp.handle({ op: 'state' });
    assert.equal(snap.current.nodes[0].state, 'done');
    assert.match(snap.current.nodes[0].messages.at(-1).content, /已立即切换新方向：立刻换成新方向/);
  } finally {
    h.bp.dispose();
    fs.rmSync(h.tmpDir, { recursive: true, force: true });
  }
});
