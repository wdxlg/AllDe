import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const realRequire = createRequire(import.meta.url);

const vscodeMock = {
  workspace: {
    isTrusted: true,
    workspaceFolders: [],
    getConfiguration: () => ({ get: (_k, d) => d }),
    onDidChangeConfiguration: () => ({ dispose() {} })
  },
  window: {
    state: { focused: true },
    showInformationMessage: async () => undefined,
    showWarningMessage: async () => undefined,
    showErrorMessage: async () => undefined,
    onDidChangeWindowState: () => ({ dispose() {} })
  },
  commands: {
    registerCommand: () => ({ dispose() {} }),
    executeCommand: async () => undefined
  },
  Uri: {
    file: p => ({ fsPath: p, scheme: 'file', path: p.replace(/\\/g, '/'), toString: () => `file://${p}` }),
    parse: s => ({ fsPath: s, toString: () => s })
  }
};

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return vscodeMock;
  return origLoad.call(this, request, parent, isMain);
};
globalThis.require = id => (id === 'vscode' ? vscodeMock : realRequire(id));

const { createBlueprint, PROPOSE_NODES_TOOL_NAME } = await import(
  pathToFileURL(path.join(ROOT, 'recovered/shared/blueprint.mjs')).href
);

test('saved 1-node Blueprint with failed propose_nodes recovers pending nodes from Markdown table, preserves errorMessage in onFinish, and auto-unlocks readOnly on "做吧"', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-bp-recover-unlock-'));
  const projectRoot = path.join(tmpDir, 'workspace');
  fs.mkdirSync(projectRoot, { recursive: true });
  vscodeMock.workspace.workspaceFolders = [{ uri: { fsPath: projectRoot } }];

  const savedGameProj = {
    id: 'bp_46687469-686e-4df8-9235-27bff5411795',
    title: '做游戏',
    goal: '做游戏',
    root: projectRoot,
    nextSeq: 1,
    structSeq: 1,
    nextProposalSeq: 1,
    model: { vendor: 'allde', id: 'gpt-6.3-astra', name: 'gpt-6.3-astra' },
    readOnly: false,
    chat: {
      config: { perm: { mode: 'readonly', sandbox: false }, persona: '' },
      permissions: { mode: 'readonly', categories: {} }
    },
    proposals: [],
    nodes: [
      {
        id: 'n0-game',
        number: 'N0',
        name: '帮我分工',
        task: '做游戏\n\n（理解目标与项目现状，明确后调用 propose_nodes 摆出精炼的分工节点。）',
        readOnly: true,
        state: 'done',
        requestCount: 2,
        messages: [
          { role: 'user', content: '做游戏', at: 1797914400000 },
          {
            role: 'assistant',
            content: [
              '这套分工按单文件 HTML5 霓虹打砖块来拆：',
              '',
              '| 节点 | 名称 | 只读 | 任务与验收 |',
              '|---|---|---|---|',
              '| N1 | 定玩法规格 | 是 | 新游戏《霓虹打砖块 Roguelite》玩法与关卡数值定义 |',
              '| N2 | 实现单文件游戏 | 否 | 按 N1 规格写 `霓虹打砖块.html` 单文件游戏并支持键盘鼠标 |',
              '| N3 | 校验并交付 | 否 | 通读校验 `霓虹打砖块.html` 无语法错误并给出试玩说明 |'
            ].join('\n'),
            at: 1797914535000
          },
          { role: 'user', content: '做吧', at: 1797914711000 },
          { role: 'assistant', content: '这一轮会话权限是只读，落盘动作没放行。', at: 1797914929000 }
        ],
        files: [],
        tools: [{ name: PROPOSE_NODES_TOOL_NAME, running: false, error: true, ms: 4 }]
      }
    ]
  };

  const stateStore = new Map([['allde.blueprint.projects.v1', [savedGameProj]]]);
  const context = {
    storageUri: { fsPath: path.join(tmpDir, 'storage') },
    globalStorageUri: { fsPath: path.join(tmpDir, 'global-storage') },
    workspaceState: {
      get: (k, def) => (stateStore.has(k) ? stateStore.get(k) : def),
      update: async (k, v) => { stateStore.set(k, v); }
    }
  };

  let turnHooks = null;
  const sessionCalls = [];
  const bp = createBlueprint({
    context,
    workspaceRootPath: () => projectRoot,
    bridge: {
      blueprintChat: {
        setNodeTurnHooks(h) { turnHooks = h; },
        async layout() { return true; },
        async nodeSession(args) {
          sessionCalls.push(args);
          return { ok: true };
        }
      }
    },
    attachmentStore: {
      teamAttDir(id) {
        const d = path.join(tmpDir, 'att', id);
        fs.mkdirSync(d, { recursive: true });
        return d;
      }
    },
    modelOptions: async () => [{ vendor: 'allde', id: 'gpt-6.3-astra', name: 'gpt-6.3-astra' }],
    service: { read: () => ({}), requireCollaboration() {} },
    output: { appendLine() {} },
    notify: () => {}
  });

  try {
    const snap = await bp.handle({ op: 'open' });
    assert.equal(snap.current.proposals.length, 1, 'Saved 1-node Blueprint with failed propose_nodes must auto-recover proposal from Markdown table');
    const propNodes = snap.current.proposals[0].nodes;
    assert.equal(propNodes.length, 3, 'Must recover N1, N2, N3');
    assert.deepEqual(propNodes.map(x => [x.number, x.name, x.readOnly, x.afterNumber]), [
      ['N1', '定玩法规格', true, 'N0'],
      ['N2', '实现单文件游戏', false, 'N1'],
      ['N3', '校验并交付', false, 'N2']
    ]);
    assert.equal(snap.current.nodes[0].tools.length, 0, 'Stale legacy propose_nodes error without errorMessage must be cleared upon recovery');

    const n0Key = `${snap.current.id}:n0-game`;
    const execTurn = turnHooks.beginTurn(n0Key, {
      request: { prompt: '做吧', model: { vendor: 'allde', id: 'gpt-6.3-astra' } }
    });
    assert.equal(execTurn.readOnly, false, 'Follow-up "做吧" must unlock readOnly on N0');
    assert.equal(execTurn.permissionMode, 'ask', 'Follow-up "做吧" must upgrade permissionMode from readonly to ask');
    assert.ok(!execTurn.instructions.includes('只读约束'), 'Unlocked turn instructions must not carry read-only constraint');

    execTurn.onTrace({ type: 'tool_call', data: { id: 'tc_err', name: 'run_in_terminal', arguments: {} } });
    execTurn.onTrace({ type: 'tool_result', data: { id: 'tc_err', name: 'run_in_terminal', duration_ms: 12, isError: true, errorMessage: '命令退出码 1' } });
    await execTurn.onFinish({ canceled: false, error: '', answer: '已尝试执行。' });

    const afterTurn = await bp.handle({ op: 'state' });
    assert.equal(afterTurn.current.nodes[0].readOnly, false);
    assert.equal(afterTurn.current.nodes[0].tools[0]?.errorMessage, '命令退出码 1', 'onFinish must preserve tool errorMessage');
  } finally {
    bp.dispose();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
