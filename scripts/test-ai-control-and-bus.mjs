import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  ALLDE_CONTROL_TOOL_NAME,
  ALLDE_CONTROL_TOOL_DEFINITION,
  isAllDeControlReadAction,
  createAllDeSelfControlHost
} from '../recovered/shared/allde-self-control.mjs';
import {
  ALLDE_AI_CHAT_TOOL_NAME,
  ALLDE_AI_CHAT_TOOL_DEFINITION,
  MAX_AI_BUS_HOPS,
  extractAiPeerMetaFromTurn,
  formatAiPeerPromptEnvelope,
  formatAiExchangeSentMarkdown,
  formatAiExchangeReplyMarkdown,
  formatAiExchangeMarkdownCard,
  parseAiExchangeJumpUrl,
  createAllDeAiBus
} from '../recovered/shared/allde-ai-bus.mjs';
import {
  buildAiPeerAttachment,
  extractAiPeerMetaFromVariables,
  isAiPeerInternalVariable,
  recordAiPeerTurnMeta,
  resolveAiPeerMetaForRequest,
  extractResponseMarkdown
} from '../recovered/shared/allde-workbench-bridge.mjs';

function createMockAutomationService() {
  const state = {
    globalPresetId: 'preset_global',
    globalSelectionVersion: 1,
    chatPresetId: 'preset_chat',
    chatSelectionVersion: 1,
    personaSelectionVersion: 1,
    personaSelection: { chat: 'p_default', collab: 'p_default', mcp: '' },
    presets: [
      {
        id: 'preset_global',
        name: '通用规则',
        version: 1,
        rules: [{ id: 'r_1', name: '中文回复', text: '始终使用简体中文回复。', enabled: true }]
      },
      {
        id: 'preset_chat',
        name: 'Chat 规则',
        version: 1,
        rules: [{ id: 'r_2', name: '代码简洁', text: '保持代码模块化与清晰命名。', enabled: true }]
      }
    ],
    personaLibrary: [
      { id: 'p_default', name: '全栈搭档', text: '你是沉稳务实的全栈工程师。', version: 1 }
    ],
    roles: [
      { id: 'developer', name: '研发工程师', instructions: '负责编码与测试', allowedTools: ['*'], readOnly: false, version: 1 }
    ],
    bindings: {}
  };

  return {
    read: () => JSON.parse(JSON.stringify(state)),
    currentWorkspaceId: () => 'ws_main',
    async savePreset(input) {
      const idx = state.presets.findIndex((p) => p.id === input.id);
      const rules = (input.rules || []).map((r, i) => ({
        id: r.id || `rule_new_${i + 1}`,
        name: r.name,
        text: r.text,
        enabled: r.enabled !== false
      }));
      if (idx >= 0) {
        state.presets[idx] = { ...state.presets[idx], name: input.name, version: state.presets[idx].version + 1, rules };
        return state.presets[idx];
      }
      const created = { id: `preset_${state.presets.length + 1}`, name: input.name, version: 1, rules };
      state.presets.push(created);
      return created;
    },
    async savePersonaPreset(input) {
      const idx = state.personaLibrary.findIndex((p) => p.id === input.id);
      if (idx >= 0) {
        state.personaLibrary[idx] = { ...state.personaLibrary[idx], name: input.name, text: input.text, version: state.personaLibrary[idx].version + 1 };
        return state.personaLibrary[idx];
      }
      const created = { id: `persona_${state.personaLibrary.length + 1}`, name: input.name, text: input.text, version: 1 };
      state.personaLibrary.push(created);
      return created;
    },
    async setSurfacePersona(surface, personaId) {
      state.personaSelection[surface] = personaId;
      state.personaSelectionVersion += 1;
    }
  };
}

test('allde_control enforces popup approval on every mutation and redacts secrets on read', async () => {
  const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-ctrl-test-'));
  try {
    assert.equal(ALLDE_CONTROL_TOOL_NAME, 'allde_control');
    assert.equal(ALLDE_CONTROL_TOOL_DEFINITION.name, 'allde_control');
    assert.equal(isAllDeControlReadAction('inspect'), true);
    assert.equal(isAllDeControlReadAction('upsert_rule'), false);

    const service = createMockAutomationService();
    const globalStore = new Map([
      ['allde.providers.v1', [{ id: 'prov_1', name: 'DemoProvider', baseUrl: 'https://api.example.com/v1', apiKey: 'sk-1234567890abcdef123456' }]],
      ['allde.customFlag', { mode: 'initial' }]
    ]);
    const configValues = new Map([
      ['allde.chat.aiTitle', false],
      ['allde.floatBall.hotkey', 'Alt+Space']
    ]);
    const modalLog = [];
    let nextModalApproved = false;

    const mockVscode = {
      ConfigurationTarget: { Global: 1, Workspace: 2 },
      workspace: {
        workspaceFolders: [{ uri: { fsPath: tmpWs } }],
        getConfiguration(section) {
          return {
            get(k, fallback) {
              const full = section ? `${section}.${k}` : k;
              return configValues.has(full) ? configValues.get(full) : fallback;
            },
            inspect(k) {
              const full = section ? `${section}.${k}` : k;
              return { defaultValue: undefined, globalValue: configValues.get(full) };
            },
            async update(k, val) {
              const full = section ? `${section}.${k}` : k;
              configValues.set(full, val);
            }
          };
        }
      },
      commands: {
        async executeCommand(cmd, arg) {
          if (cmd === 'allde.control.confirmModal') {
            modalLog.push(arg);
            return { approved: nextModalApproved, reason: nextModalApproved ? '测试批准' : '测试拒绝' };
          }
          if (cmd === 'allde.control.dismissModal') return true;
          return null;
        },
        async getCommands() {
          return ['allde.rules.open', 'allde.persona.manage'];
        }
      },
      window: {}
    };

    const mockContext = {
      globalState: {
        get: (k) => globalStore.get(k),
        update: async (k, v) => { if (v === undefined) globalStore.delete(k); else globalStore.set(k, v); }
      },
      workspaceState: {
        get: () => undefined,
        update: async () => {}
      },
      secrets: {
        store: async () => {}
      }
    };

    const host = createAllDeSelfControlHost({
      vscode: mockVscode,
      context: mockContext,
      service
    });

    // 1. Read-only inspect does NOT trigger modal and redacts secrets
    const provRead = await host.execute({ domain: 'providers', action: 'inspect' }, { ownerId: 'native-chat:s1', workspaceRoot: tmpWs });
    assert.equal(provRead.isError, false);
    assert.equal(modalLog.length, 0);
    const leaked = JSON.stringify(provRead.structuredContent);
    assert.ok(!leaked.includes('sk-1234567890abcdef123456'), 'secret must be redacted');

    // 2. Rejected rule mutation does NOT modify preset
    nextModalApproved = false;
    const rejectedRes = await host.execute({
      domain: 'rules',
      action: 'upsert_rule',
      preset: 'chat',
      name: '禁止硬编码密钥',
      text: '所有密钥必须从环境变量或安全存储读取。',
      reason: '补充安全规范'
    }, {
      callerIdentity: { surface: 'chat', surfaceLabel: '主对话', name: '架构对话', sessionId: 'chat:s1', model: 'gpt-5.4' },
      workspaceRoot: tmpWs
    });
    assert.equal(rejectedRes.isError, true);
    assert.equal(rejectedRes.structuredContent.error, 'USER_REJECTED');
    assert.equal(modalLog.length, 1);
    assert.equal(modalLog[0].requester.name, '架构对话');
    assert.equal(service.read().presets.find((p) => p.id === 'preset_chat').rules.length, 1);

    // 3. Approved rule mutation persists to Rule Center
    nextModalApproved = true;
    const approvedRule = await host.execute({
      domain: 'rules',
      action: 'upsert_rule',
      preset: 'chat',
      name: '禁止硬编码密钥',
      text: '所有密钥必须从环境变量或安全存储读取。',
      reason: '补充安全规范'
    }, {
      callerIdentity: { surface: 'chat', surfaceLabel: '主对话', name: '架构对话', sessionId: 'chat:s1', model: 'gpt-5.4' },
      workspaceRoot: tmpWs
    });
    assert.equal(approvedRule.isError, false);
    assert.equal(modalLog.length, 2);
    const chatRules = service.read().presets.find((p) => p.id === 'preset_chat').rules;
    assert.equal(chatRules.length, 2);
    assert.ok(chatRules.some((r) => r.name === '禁止硬编码密钥'));

    // 4. Approved persona creation + activation
    const approvedPersona = await host.execute({
      domain: 'personas',
      action: 'save',
      name: '首席安全审计官',
      text: '你是严谨的安全架构审计专家，重点关注权限边界与注入防御。',
      activate_for: 'chat',
      reason: '为用户开启安全审查人设'
    }, { workspaceRoot: tmpWs });
    assert.equal(approvedPersona.isError, false);
    const afterPersona = service.read();
    const createdP = afterPersona.personaLibrary.find((p) => p.name === '首席安全审计官');
    assert.ok(createdP);
    assert.equal(afterPersona.personaSelection.chat, createdP.id);

    // 5. Approved workspace slash command file creation + secret key block on storage
    const cmdRes = await host.execute({
      domain: 'commands',
      action: 'save',
      scope: 'workspace',
      name: 'security-audit',
      description: '执行安全审计',
      text: '请全面扫描当前工作区的权限与配置风险。'
    }, { workspaceRoot: tmpWs });
    assert.equal(cmdRes.isError, false);
    assert.equal(fs.existsSync(path.join(tmpWs, '.allde', 'commands', 'security-audit.md')), true);

    const secretBlocked = await host.execute({
      domain: 'storage',
      action: 'set',
      key: 'allde.provider.apiKey',
      value: 'secret'
    }, { workspaceRoot: tmpWs });
    assert.equal(secretBlocked.isError, true);
  } finally {
    fs.rmSync(tmpWs, { recursive: true, force: true });
  }
});

test('allde_control supports out-of-band Floatball approval settlement', async () => {
  const service = createMockAutomationService();
  let dismissedId = '';
  const mockVscode = {
    ConfigurationTarget: { Global: 1 },
    workspace: { workspaceFolders: [] },
    commands: {
      async executeCommand(cmd, arg) {
        if (cmd === 'allde.control.confirmModal') {
          // Simulate modal staying open while user approves from Floatball
          return await new Promise((resolve) => {
            setTimeout(() => resolve(null), 5000).unref?.();
          });
        }
        if (cmd === 'allde.control.dismissModal') {
          dismissedId = arg?.id || '';
          return true;
        }
        return null;
      }
    }
  };
  const host = createAllDeSelfControlHost({ vscode: mockVscode, service });
  const pendingExec = host.execute({
    domain: 'rules',
    action: 'toggle_rule',
    preset: 'global',
    name: '中文回复',
    enabled: false,
    reason: '测试悬浮球联动审批'
  });

  await new Promise((r) => setTimeout(r, 30));
  const active = host.getActiveControlPrompts();
  assert.equal(active.length, 1);
  const settled = host.resolveControlPrompt({ promptId: active[0].id, approved: true, source: 'floatball' });
  assert.equal(settled.ok, true);

  const done = await pendingExec;
  assert.equal(done.isError, false);
  assert.equal(dismissedId, active[0].id);
  assert.equal(service.read().presets[0].rules[0].enabled, false);
});

test('allde_ai_chat interconnects Chat, Collab, Blueprint, and Floatball with strict AI identity separation', async () => {
  assert.equal(ALLDE_AI_CHAT_TOOL_NAME, 'allde_ai_chat');
  assert.equal(ALLDE_AI_CHAT_TOOL_DEFINITION.name, 'allde_ai_chat');

  const chatSessions = new Map([
    ['vscode-chat-session://local/main-1', { title: '主架构对话', turns: [] }]
  ]);
  const receivedEnvelopes = [];

  const mockVscode = {
    commands: {
      async executeCommand(cmd, arg) {
        if (cmd === 'allde.chat.webSessionList') {
          return {
            sessions: [...chatSessions.entries()].map(([resource, v]) => ({ resource, label: v.title }))
          };
        }
        if (cmd === 'allde.chat.aiBus') {
          if (arg.op === 'list') {
            return {
              sessions: [...chatSessions.entries()].map(([resource, v]) => ({
                resource,
                title: v.title,
                busy: false,
                requestCount: v.turns.length,
                updatedAt: Date.now()
              }))
            };
          }
          if (arg.op === 'create') {
            const res = `vscode-chat-session://local/new-${chatSessions.size + 1}`;
            chatSessions.set(res, { title: arg.title || '新对话', turns: [] });
            return { ok: true, sessionResource: res, title: arg.title };
          }
          if (arg.op === 'send') {
            const target = chatSessions.get(arg.sessionResource);
            const env = formatAiPeerPromptEnvelope(arg.peerMeta, arg.text);
            receivedEnvelopes.push({ surface: 'chat', peerMeta: arg.peerMeta, envelope: env });
            const reply = `你好「${arg.peerMeta.name}」，我是新建主对话「${target.title}」，已收到你的跨 AI 消息。`;
            target.turns.push({ prompt: arg.text, fromAi: arg.peerMeta, senderType: 'ai', reply });
            return { ok: true, sessionResource: arg.sessionResource, title: target.title, reply };
          }
          if (arg.op === 'read') {
            const target = chatSessions.get(arg.sessionResource);
            return { resource: arg.sessionResource, title: target.title, turns: target.turns };
          }
        }
        return null;
      }
    }
  };

  // Mock Collab, Blueprint, Floatball bus APIs
  const collabReceived = [];
  globalThis.__ocCollabBusApi = {
    selectedTeamId: () => 'team_alpha',
    teamName: () => '核心研发组',
    listConversations: () => [
      { id: 'collab:team_alpha:group', teamId: 'team_alpha', channel: 'group', title: '核心研发组 · 默认群聊', busy: false }
    ],
    readConversation: () => ({ messages: collabReceived }),
    async createConversation({ title }) {
      return { id: 'collab:team_alpha:t:th01', teamId: 'team_alpha', channel: 't:th01', title };
    },
    async sendFromAi({ text, peerMeta, channel }) {
      const env = formatAiPeerPromptEnvelope(peerMeta, text);
      receivedEnvelopes.push({ surface: 'collab', peerMeta, envelope: env });
      const msg = { from: peerMeta.name, senderType: 'ai', fromAi: peerMeta, text, channel };
      collabReceived.push(msg);
      return { ok: true, targetName: '核心研发组 · 架构师', reply: `协作组架构师已收到来自「${peerMeta.surfaceLabel} · ${peerMeta.name}」的协同请求。` };
    }
  };

  globalThis.__ocBlueprintBusApi = {
    describeNode: () => ({ projectGoal: '支付重构蓝图', nodeName: '通用助手', model: 'gpt-5.4' }),
    listConversations: () => [
      { id: 'blueprint:bp_1:node_1', nodeKey: 'bp_1:node_1', title: '支付重构蓝图 · 通用助手（ready）', busy: false }
    ],
    async createConversation({ goal }) {
      return {
        projectId: 'bp_new',
        nodeId: 'node_1',
        nodeKey: 'bp_new:node_1',
        title: `${goal || '新蓝图'} · 通用助手`
      };
    },
    async readConversation() { return { turns: [] }; },
    async sendToNode({ message, peerMeta, createNew, goal }) {
      receivedEnvelopes.push({ surface: 'blueprint', peerMeta, envelope: formatAiPeerPromptEnvelope(peerMeta, message) });
      return {
        ok: true,
        nodeKey: createNew ? 'bp_new:node_1' : 'bp_1:node_1',
        targetName: `${goal || '支付重构蓝图'} · 通用助手`,
        reply: `蓝图节点已确认发送方为 AI「${peerMeta.name}」（非人类用户）。`
      };
    }
  };

  globalThis.__ocFloatBallBusApi = {
    status: () => ({ hasSession: true, busy: false }),
    currentResource: () => 'vscode-chat-session://local/fb-temp',
    async ensureConversation() {
      return { key: 'fb_key_1', sessionResource: 'vscode-chat-session://local/fb-temp' };
    },
    async sendFromAi({ text, peerMeta }) {
      receivedEnvelopes.push({ surface: 'floatball', peerMeta, envelope: formatAiPeerPromptEnvelope(peerMeta, text) });
      return { ok: true, targetName: '悬浮球助手', reply: `悬浮球助手收到来自「${peerMeta.name}」的消息。` };
    }
  };

  try {
    const bus = createAllDeAiBus({ vscode: mockVscode });
    const senderCtx = {
      sessionResource: 'vscode-chat-session://local/main-1',
      model: 'claude-opus-4.6',
      exchanges: [],
      onAiExchange(ex) { this.exchanges.push(ex); }
    };

    // 1. List all sessions across all 4 surfaces
    const listRes = await bus.execute({ action: 'list' }, senderCtx);
    assert.equal(listRes.isError, false);
    const listed = listRes.structuredContent.sessions;
    assert.equal(listed.length, 4);
    assert.equal(listed.find((s) => s.surface === 'chat').is_self, true);

    // 2. Self-send deadlock protection
    const selfSend = await bus.execute({
      action: 'send',
      target: 'chat:vscode-chat-session://local/main-1',
      message: '自己给自己发消息'
    }, senderCtx);
    assert.equal(selfSend.isError, true);
    assert.match(selfSend.structuredContent.error, /死锁/);

    // 3. Create new Chat conversation & talk to it
    const toNewChat = await bus.execute({
      action: 'send',
      target_surface: 'chat',
      create_new: true,
      title: '子专项讨论',
      message: '请帮我核对接口字段命名。'
    }, senderCtx);
    assert.equal(toNewChat.isError, false);
    assert.equal(toNewChat.structuredContent.created_new, true);
    assert.match(toNewChat.structuredContent.reply, /主架构对话/);

    // 4. Send to Collaboration, Blueprint (new), and Floatball
    const toCollab = await bus.execute({
      action: 'send',
      target: 'collab:team_alpha:group',
      message: '@架构师 请评估数据库迁移方案。'
    }, senderCtx);
    assert.equal(toCollab.isError, false);
    assert.match(toCollab.structuredContent.reply, /主对话 · 主架构对话/);

    const toBp = await bus.execute({
      action: 'send',
      target_surface: 'blueprint',
      create_new: true,
      title: '安全巡检蓝图',
      message: '请启动只读代码扫描。'
    }, senderCtx);
    assert.equal(toBp.isError, false);
    assert.match(toBp.structuredContent.reply, /非人类用户/);

    const toFb = await bus.execute({
      action: 'send',
      target: 'floatball:current',
      message: '请同步提醒桌面悬浮球状态。'
    }, senderCtx);
    assert.equal(toFb.isError, false);
    assert.match(toFb.structuredContent.reply, /悬浮球助手收到/);

    // Verify all 4 targets received explicit non-human AI identity metadata and envelope
    assert.equal(receivedEnvelopes.length, 4);
    for (const item of receivedEnvelopes) {
      assert.equal(item.peerMeta.isHumanUser, false);
      assert.equal(item.peerMeta.surface, 'chat');
      assert.equal(item.peerMeta.name, '主架构对话');
      assert.match(item.envelope, /is_human_user="false"/);
      assert.match(item.envelope, /并非人类用户本人发送/);
    }

    // Verify two-phase immediate streaming: every send emits phase="sent" BEFORE reply finishes, followed by phase="reply"
    assert.equal(senderCtx.exchanges.length, 8);
    for (let i = 0; i < 8; i += 2) {
      const sentEv = senderCtx.exchanges[i];
      const replyEv = senderCtx.exchanges[i + 1];
      assert.equal(sentEv.phase, 'sent');
      assert.equal(replyEv.phase, 'reply');
      assert.equal(sentEv.id, replyEv.id);
      assert.equal(sentEv.targetId, replyEv.targetId);
      assert.equal(sentEv.reply, '');
      assert.ok(replyEv.reply.length > 0);
    }

    // Prove T=0ms emission happens BEFORE slow target AI finishes replying
    let sawSentWhilePending = false;
    let releaseSlowFb;
    const slowFbDone = new Promise((r) => { releaseSlowFb = r; });
    const prevFbSend = globalThis.__ocFloatBallBusApi.sendFromAi;
    globalThis.__ocFloatBallBusApi.sendFromAi = async (opts) => {
      await slowFbDone;
      return prevFbSend(opts);
    };
    const liveEvents = [];
    const inflightPromise = bus.execute({
      action: 'send',
      target: 'floatball:current',
      message: '测试未回复前立即展示发送气泡'
    }, {
      callerIdentity: senderCtx.callerIdentity,
      onAiExchange: (ev) => liveEvents.push(ev)
    });
    await new Promise((r) => setTimeout(r, 20));
    sawSentWhilePending = liveEvents.length === 1 && liveEvents[0].phase === 'sent';
    assert.equal(sawSentWhilePending, true, 'phase=sent must fire immediately before target AI replies');
    releaseSlowFb();
    await inflightPromise;
    assert.equal(liveEvents.length, 2);
    assert.equal(liveEvents[1].phase, 'reply');

    const sentMd = formatAiExchangeSentMarkdown(liveEvents[0]);
    const replyMd = formatAiExchangeReplyMarkdown(liveEvents[1]);
    const cardMd = formatAiExchangeMarkdownCard(senderCtx.exchanges[1]);
    assert.doesNotMatch(cardMd, /---|📤|📥|⇄/);
    const parsedSent = parseAiExchangeJumpUrl(sentMd.match(/\((https:\/\/allde-ai-bus\.local\/jump\?[^)]+)\)/)[1]);
    const parsedReply = parseAiExchangeJumpUrl(replyMd.match(/\((https:\/\/allde-ai-bus\.local\/jump\?[^)]+)\)/)[1]);
    assert.equal(parsedSent.phase, 'sent');
    assert.equal(parsedReply.phase, 'reply');
    assert.equal(parsedSent.id, parsedReply.id);
    const jumpMatch = cardMd.match(/\((https:\/\/allde-ai-bus\.local\/jump\?[^)]+)\)/);
    assert.ok(jumpMatch, 'cardMd should contain encoded jump URL');
    const parsedJump = parseAiExchangeJumpUrl(jumpMatch[1]);
    assert.ok(parsedJump);
    assert.equal(parsedJump.target, senderCtx.exchanges[1].targetId);
    assert.equal(parsedJump.createdNew, true);

    // Verify openSession routes bidirectionally across chat / collab / blueprint / floatball
    const openedLog = [];
    globalThis.__ocCollabBusApi.openConversation = async (arg) => { openedLog.push({ kind: 'collab', ...arg }); };
    globalThis.__ocBlueprintBusApi.openConversation = async (key) => { openedLog.push({ kind: 'blueprint', key }); };
    globalThis.__ocFloatBallBusApi.openPanel = async () => { openedLog.push({ kind: 'floatball' }); };
    const origExec = bus;
    assert.ok(origExec.openSession);
    await bus.openSession({ sessionId: 'collab:team_alpha:group' });
    await bus.openSession('blueprint:bp_1:n_1');
    await bus.openSession('floatball:current');
    assert.deepEqual(openedLog, [
      { kind: 'collab', teamId: 'team_alpha', channel: 'group' },
      { kind: 'blueprint', key: 'bp_1:n_1' },
      { kind: 'floatball' }
    ]);

    // 5. Hop-depth guard blocks infinite loops
    const loopRes = await bus.execute({
      action: 'send',
      target: 'floatball:current',
      message: 'loop'
    }, {
      callerIdentity: {
        kind: 'ai',
        isHumanUser: false,
        surface: 'chat',
        surfaceLabel: '主对话',
        name: 'LoopCaller',
        sessionId: 'chat:loop',
        hopDepth: MAX_AI_BUS_HOPS
      }
    });
    assert.equal(loopRes.isError, true);
    assert.match(loopRes.structuredContent.error, /上限/);
  } finally {
    delete globalThis.__ocCollabBusApi;
    delete globalThis.__ocBlueprintBusApi;
    delete globalThis.__ocFloatBallBusApi;
  }
});

test('workbench AI peer attachment & storage helpers preserve peer identity cleanly', () => {
  const peerMeta = {
    kind: 'ai',
    isHumanUser: false,
    surface: 'collab',
    surfaceLabel: '团队协作',
    name: '核心研发组 · 架构师',
    sessionId: 'collab:team_alpha:group',
    model: 'gpt-5.4'
  };
  const att = buildAiPeerAttachment(peerMeta);
  assert.ok(att);
  assert.equal(isAiPeerInternalVariable(att), true);
  assert.equal(isAiPeerInternalVariable({ id: 'file:///a.ts' }), false);

  const extracted = extractAiPeerMetaFromVariables([att]);
  assert.deepEqual(extracted.name, '核心研发组 · 架构师');

  const fromTurn = extractAiPeerMetaFromTurn({ variableData: { variables: [att] } });
  assert.equal(fromTurn.surface, 'collab');

  const backing = new Map();
  const mockStorage = {
    get: (k, _s, def) => backing.has(k) ? backing.get(k) : def,
    store: (k, v) => backing.set(k, v)
  };
  recordAiPeerTurnMeta(mockStorage, 'vscode-chat-session://local/abc', 'req_42', '你好，我是协作成员', peerMeta);
  const resolved = resolveAiPeerMetaForRequest({
    id: 'req_42',
    sessionResource: 'vscode-chat-session://local/abc',
    variables: [],
    message: '你好，我是协作成员'
  }, mockStorage);
  assert.ok(resolved);
  assert.equal(resolved.name, '核心研发组 · 架构师');
  assert.equal(resolved.surfaceLabel, '团队协作');

  // Regression guard: ChatResponseModel inherits Object.prototype.toString ("[object Object]");
  // extractResponseMarkdown must read inner markdown parts instead of returning "[object Object]".
  const mockRequestModel = {
    response: {
      response: {
        value: [
          { kind: 'thinking', value: '思考过程不应混入回复' },
          { kind: 'markdownContent', content: { value: '蓝图压测指标核对完毕：RPS >= 5000。' } }
        ]
      }
    }
  };
  assert.equal(extractResponseMarkdown(mockRequestModel), '蓝图压测指标核对完毕：RPS >= 5000。');
});
