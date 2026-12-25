import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
globalThis.require ??= createRequire(import.meta.url);
globalThis.__dirname ??= path.dirname(fileURLToPath(import.meta.url));

import {
  ALLDE_CONTROL_TOOL_NAME,
  ALLDE_CONTROL_TOOL_DEFINITION,
  ALLDE_CONTROL_SENSITIVE_DOMAINS,
  getAllDeControlPermissionCategory,
  resolveAllDeControlPermission,
  isAllDeControlReadAction,
  buildUnifiedLineDiff,
  formatControlApprovalMarkdown,
  createAllDeSelfControlHost
} from '../recovered/shared/allde-self-control.mjs';
import {
  RULE_SCOPES,
  normalizeRuleScope,
  inferRuleScope,
  AutomationService
} from '../recovered/shared/automation-store.mjs';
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
    },
    async bindWorkspace(wsId, mode, presetId) {
      state.bindings[wsId] = { mode, presetId, version: 1 };
      return { workspaceId: wsId, mode, presetId };
    }
  };
}

class MockCancellationTokenSource {
  constructor() {
    this._listeners = [];
    this.token = {
      isCancellationRequested: false,
      onCancellationRequested: (fn) => {
        this._listeners.push(fn);
        return { dispose() {} };
      }
    };
  }
  cancel() {
    if (this.token.isCancellationRequested) return;
    this.token.isCancellationRequested = true;
    for (const fn of this._listeners) {
      try { fn(); } catch {}
    }
  }
  dispose() {}
}

test('buildUnifiedLineDiff and formatControlApprovalMarkdown render clear diffs and new/deleted previews', () => {
  const diff = buildUnifiedLineDiff(
    '第1行保持\n旧的规则内容\n第3行保持',
    '第1行保持\n新的规则内容\n补充一条安全约束\n第3行保持'
  );
  assert.match(diff, /- 旧的规则内容/);
  assert.match(diff, /\+ 新的规则内容/);
  assert.match(diff, /\+ 补充一条安全约束/);

  const createMd = formatControlApprovalMarkdown({
    domainLabel: '规则中心',
    title: '新建规则「安全规范」',
    reason: '补全安全要求',
    requester: { surfaceLabel: '主对话', name: '架构对话', model: 'gpt-5.4' },
    changes: [{ kind: 'create', label: '新建规则：安全规范', after: '禁止硬编码任何密钥。' }]
  });
  assert.match(createMd, /```/);
  assert.match(createMd, /禁止硬编码任何密钥/);

  const updateMd = formatControlApprovalMarkdown({
    domainLabel: '规则中心',
    title: '修改规则「安全规范」',
    changes: [{ kind: 'update', label: '规则正文差异', diff }]
  });
  assert.match(updateMd, /```diff/);
  assert.match(updateMd, /- 旧的规则内容/);
  assert.match(updateMd, /\+ 新的规则内容/);

  const deleteMd = formatControlApprovalMarkdown({
    domainLabel: '规则中心',
    title: '删除规则「旧规则」',
    changes: [{ kind: 'delete', label: '将删除规则：旧规则', before: '过时的旧要求' }]
  });
  assert.match(deleteMd, /```diff/);
  assert.match(deleteMd, /- 过时的旧要求/);
});

test('allde_control uses in-chat confirmation with diff/preview (no modal) and redacts secrets on read', async () => {
  const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-ctrl-test-'));
  try {
    assert.equal(ALLDE_CONTROL_TOOL_NAME, 'allde_control');
    assert.equal(ALLDE_CONTROL_TOOL_DEFINITION.name, 'allde_control');
    assert.equal(isAllDeControlReadAction('inspect'), true);
    assert.equal(isAllDeControlReadAction('help'), true);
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
    const confirmLog = [];
    let nextConfirmApproved = false;
    const mockToken = { _testToken: true };

    const mockVscode = {
      CancellationTokenSource: MockCancellationTokenSource,
      ConfigurationTarget: { Global: 1, Workspace: 2 },
      lm: {
        async invokeTool(toolName, opts) {
          assert.equal(toolName, 'allde_control_confirm');
          assert.equal(opts.toolInvocationToken, mockToken);
          confirmLog.push(opts.input);
          if (!nextConfirmApproved) {
            throw new Error('User declined tool invocation');
          }
          return { content: [{ value: '__OC_CONTROL_ALLOWED__' }] };
        }
      },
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
        async executeCommand(cmd) {
          assert.notEqual(cmd, 'allde.control.confirmModal', 'modal popup must never be invoked');
          assert.notEqual(cmd, 'allde.control.dismissModal', 'modal dismiss must never be invoked');
          return null;
        },
        async getCommands() {
          return ['allde.rules.open', 'allde.persona.manage'];
        }
      },
      window: {
        showWarningMessage() {
          throw new Error('Modal warning dialog fallback must not be called');
        }
      }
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

    const baseCtx = {
      ownerId: 'native-chat:s1',
      toolInvocationToken: mockToken,
      callerIdentity: { surface: 'chat', surfaceLabel: '主对话', name: '架构对话', sessionId: 'chat:s1', model: 'gpt-5.4' },
      workspaceRoot: tmpWs
    };

    // 1. Read-only inspect and help do NOT trigger confirmation and redact secrets
    const provRead = await host.execute({ domain: 'providers', action: 'inspect' }, baseCtx);
    assert.equal(provRead.isError, false);
    assert.equal(confirmLog.length, 0);
    const leaked = JSON.stringify(provRead.structuredContent);
    assert.ok(!leaked.includes('sk-1234567890abcdef123456'), 'secret must be redacted');

    const helpRes = await host.execute({ domain: 'team', action: 'help' }, baseCtx);
    assert.equal(helpRes.isError, false);
    assert.equal(confirmLog.length, 0);
    assert.ok(Array.isArray(helpRes.structuredContent.actions));
    assert.ok(helpRes.structuredContent.actions.includes('save_member'));

    // 2. Rejected rule creation does NOT modify preset, and displays new rule preview in markdown
    nextConfirmApproved = false;
    const rejectedRes = await host.execute({
      domain: 'rules',
      action: 'upsert_rule',
      preset: 'chat',
      name: '禁止硬编码密钥',
      text: '所有密钥必须从环境变量或安全存储读取。',
      reason: '补充安全规范'
    }, baseCtx);
    assert.equal(rejectedRes.isError, true);
    assert.equal(rejectedRes.structuredContent.error, 'USER_REJECTED');
    assert.equal(confirmLog.length, 1);
    assert.match(confirmLog[0].title, /禁止硬编码密钥/);
    assert.match(confirmLog[0].markdown, /```markdown/);
    assert.match(confirmLog[0].markdown, /所有密钥必须从环境变量或安全存储读取/);
    assert.equal(service.read().presets.find((p) => p.id === 'preset_chat').rules.length, 1);

    // 3. Approved rule creation persists to Rule Center
    nextConfirmApproved = true;
    const approvedRule = await host.execute({
      domain: 'rules',
      action: 'upsert_rule',
      preset: 'chat',
      name: '禁止硬编码密钥',
      text: '所有密钥必须从环境变量或安全存储读取。',
      reason: '补充安全规范'
    }, baseCtx);
    assert.equal(approvedRule.isError, false);
    assert.equal(confirmLog.length, 2);
    const chatRules = service.read().presets.find((p) => p.id === 'preset_chat').rules;
    assert.equal(chatRules.length, 2);
    assert.ok(chatRules.some((r) => r.name === '禁止硬编码密钥'));

    // 3b. Updating an existing rule displays real line-level diff (- old / + new)
    const updatedRule = await host.execute({
      domain: 'rules',
      action: 'upsert_rule',
      preset: 'chat',
      name: '禁止硬编码密钥',
      text: '所有密钥必须从环境变量或安全存储读取。\n严禁提交 .env 到仓库。',
      reason: '补充 .env 约束'
    }, baseCtx);
    assert.equal(updatedRule.isError, false);
    assert.equal(confirmLog.length, 3);
    assert.match(confirmLog[2].markdown, /```diff/);
    assert.match(confirmLog[2].markdown, /\+ 严禁提交 \.env 到仓库。/);

    // 3c. Deleting a rule displays deleted content with - lines
    const deletedRule = await host.execute({
      domain: 'rules',
      action: 'delete_rule',
      preset: 'chat',
      name: '禁止硬编码密钥',
      reason: '清理临时规则'
    }, baseCtx);
    assert.equal(deletedRule.isError, false);
    assert.equal(confirmLog.length, 4);
    assert.match(confirmLog[3].markdown, /```diff/);
    assert.match(confirmLog[3].markdown, /- 严禁提交 \.env 到仓库。/);

    // 3d. Binding workspace preset works
    const bindRes = await host.execute({
      domain: 'rules',
      action: 'bind_workspace',
      preset: 'chat',
      reason: '绑定当前工作区'
    }, baseCtx);
    assert.equal(bindRes.isError, false);
    assert.equal(service.read().bindings.ws_main.presetId, 'preset_chat');

    // 4. Approved persona creation + activation
    const approvedPersona = await host.execute({
      domain: 'personas',
      action: 'save',
      name: '首席安全审计官',
      text: '你是严谨的安全架构审计专家，重点关注权限边界与注入防御。',
      activate_for: 'chat',
      reason: '为用户开启安全审查人设'
    }, baseCtx);
    assert.equal(approvedPersona.isError, false);
    const afterPersona = service.read();
    const createdP = afterPersona.personaLibrary.find((p) => p.name === '首席安全审计官');
    assert.ok(createdP);
    assert.equal(afterPersona.personaSelection.chat, createdP.id);

    // 4b. Updating existing persona displays real line diff
    const updatedPersona = await host.execute({
      domain: 'personas',
      action: 'save',
      id: createdP.id,
      name: '首席安全审计官',
      text: '你是严谨的安全架构审计专家，重点关注权限边界、供应链与注入防御。',
      reason: '增加供应链审查职责'
    }, baseCtx);
    assert.equal(updatedPersona.isError, false);
    const lastConfirm = confirmLog.at(-1);
    assert.match(lastConfirm.markdown, /```diff/);
    assert.match(lastConfirm.markdown, /- 你是严谨的安全架构审计专家，重点关注权限边界与注入防御。/);
    assert.match(lastConfirm.markdown, /\+ 你是严谨的安全架构审计专家，重点关注权限边界、供应链与注入防御。/);

    // 5. Approved workspace slash command file creation + secret key block on storage
    const cmdRes = await host.execute({
      domain: 'commands',
      action: 'save',
      scope: 'workspace',
      name: 'security-audit',
      description: '执行安全审计',
      text: '请全面扫描当前工作区的权限与配置风险。'
    }, baseCtx);
    assert.equal(cmdRes.isError, false);
    assert.equal(fs.existsSync(path.join(tmpWs, '.allde', 'commands', 'security-audit.md')), true);

    const secretBlocked = await host.execute({
      domain: 'storage',
      action: 'set',
      key: 'allde.provider.apiKey',
      value: 'secret'
    }, baseCtx);
    assert.equal(secretBlocked.isError, true);
  } finally {
    fs.rmSync(tmpWs, { recursive: true, force: true });
  }
});

test('allde_control supports out-of-band Floatball settlement and Collaboration requestInlineApproval', async () => {
  const service = createMockAutomationService();
  let inlineTokenCancelled = false;
  const mockVscode = {
    CancellationTokenSource: MockCancellationTokenSource,
    ConfigurationTarget: { Global: 1 },
    lm: {
      async invokeTool(_name, _opts, token) {
        return await new Promise((resolve) => {
          token?.onCancellationRequested?.(() => {
            inlineTokenCancelled = true;
            resolve({ content: [{ value: '__OC_CONTROL_CANCELLED__' }] });
          });
          setTimeout(() => resolve(null), 5000).unref?.();
        });
      }
    },
    workspace: { workspaceFolders: [] },
    commands: { async executeCommand() { return null; } }
  };
  const host = createAllDeSelfControlHost({ vscode: mockVscode, service });
  const pendingExec = host.execute({
    domain: 'rules',
    action: 'toggle_rule',
    preset: 'global',
    name: '中文回复',
    enabled: false,
    reason: '测试悬浮球联动审批'
  }, { toolInvocationToken: { _fb: true } });

  await new Promise((r) => setTimeout(r, 30));
  const active = host.getActiveControlPrompts();
  assert.equal(active.length, 1);
  assert.match(active[0].markdown, /中文回复/);
  const settled = host.resolveControlPrompt({ promptId: active[0].id, approved: true, source: 'floatball' });
  assert.equal(settled.ok, true);

  const done = await pendingExec;
  assert.equal(done.isError, false);
  assert.equal(inlineTokenCancelled, true, 'in-chat confirmation token must be cancelled when settled from Floatball');
  assert.equal(service.read().presets[0].rules[0].enabled, false);

  // Collaboration requestInlineApproval path
  const collabApprovals = [];
  const collabRes = await host.execute({
    domain: 'rules',
    action: 'toggle_rule',
    preset: 'global',
    name: '中文回复',
    enabled: true,
    reason: '协作对话内重新开启'
  }, {
    requestInlineApproval: async (publicView) => {
      collabApprovals.push(publicView);
      return { approved: true, reason: '已在协作对话内确认' };
    }
  });
  assert.equal(collabRes.isError, false);
  assert.equal(collabApprovals.length, 1);
  assert.match(collabApprovals[0].markdown, /中文回复/);
  assert.equal(service.read().presets[0].rules[0].enabled, true);
});

test('allde_control interconnects full team canvas/members, blueprint nodes, memory, and mcp domains', async () => {
  const service = createMockAutomationService();
  const teamState = {
    id: 'team_1',
    name: '研发团队',
    members: [
      { id: 'm_lead', name: '架构师', roleId: 'developer', model: 'gpt-5.4', personaId: 'p_default', goal: '架构设计', backstory: '', readOnly: false, allowSubagents: true, tools: ['*'], version: 1 }
    ],
    canvas: {
      nodes: [{ id: 'm_lead', x: 120, y: 120 }],
      edges: [],
      providers: [],
      feeds: [],
      groups: [],
      collapsed: []
    }
  };
  service.staff = {
    snapshot: () => ({ employees: JSON.parse(JSON.stringify(teamState.members)) }),
    async saveEmployee(input) {
      const idx = teamState.members.findIndex((m) => m.id === input.id);
      if (idx >= 0) {
        teamState.members[idx] = { ...teamState.members[idx], ...input, version: (teamState.members[idx].version || 1) + 1 };
        return teamState.members[idx];
      }
      const created = { id: `m_${teamState.members.length + 1}`, version: 1, ...input };
      teamState.members.push(created);
      return created;
    },
    async deleteEmployee(id) {
      teamState.members = teamState.members.filter((m) => m.id !== id);
    }
  };
  const teamActions = [];
  const bpNodes = new Map([
    ['n_1', { id: 'n_1', number: 1, name: '后端接口', task: '实现用户登录接口', model: 'gpt-5.4', readOnly: false }]
  ]);
  const bpActions = [];

  globalThis.__ocCollabBusApi = {
    selectedTeamId: () => teamState.id,
    listTeams: () => [{ id: teamState.id, name: teamState.name }],
    inspectTeam: () => JSON.parse(JSON.stringify(teamState)),
    resolveNodeRef: (_tid, ref) => teamState.members.find((m) => m.id === ref || m.name === ref)?.id || ref,
    async saveMember(_tid, input) {
      const m = { id: input.id || 'm_new', ...input };
      teamState.members.push(m);
      return m;
    },
    async placeMemberOnCanvas(_tid, memberId, x, y) {
      teamActions.push({ op: 'placeMemberOnCanvas', memberId, x, y });
      teamState.canvas.nodes.push({ id: memberId, x, y });
      return { ok: true };
    },
    async runTeamAction(_tid, action, input) {
      teamActions.push({ op: action, input });
      if (action === 'teamEdge') teamState.canvas.edges.push({ from: input.from, to: input.to, type: input.type || 'manage' });
      return { ok: true, action };
    },
    async createTeam(input) {
      teamActions.push({ op: 'createTeam', input });
      return { id: 'team_2', name: input.name };
    }
  };

  globalThis.__ocBlueprintBusApi = {
    inspect: () => ({ projects: [{ id: 'bp_1', goal: '测试蓝图', nodes: [...bpNodes.values()] }] }),
    resolveNode: (_pid, ref) => [...bpNodes.values()].find((n) => n.id === ref || `N${n.number}` === ref || n.name === ref) || null,
    async mutate(action, args) {
      bpActions.push({ action, args });
      if (action === 'add_node') {
        const created = { id: 'n_2', number: 2, name: args.name, task: args.task || args.goal || '', model: args.model || '' };
        bpNodes.set(created.id, created);
        return { ok: true, node: created };
      }
      if (action === 'update_node') {
        const cur = [...bpNodes.values()].find((n) => n.id === (args.nodeId || args.node_id) || `N${n.number}` === (args.nodeId || args.node_id));
        if (cur) Object.assign(cur, { ...args, ...(args.goal ? { task: args.goal } : {}) });
        return { ok: true, node: cur };
      }
      return { ok: true };
    }
  };

  const confirmMarkdowns = [];
  const mockVscode = {
    CancellationTokenSource: MockCancellationTokenSource,
    ConfigurationTarget: { Global: 1 },
    lm: {
      async invokeTool(_name, opts) {
        confirmMarkdowns.push(opts.input.markdown);
        return { content: [{ value: '__OC_CONTROL_ALLOWED__' }] };
      }
    },
    workspace: { workspaceFolders: [] },
    commands: { async executeCommand() { return null; } }
  };

  try {
    const host = createAllDeSelfControlHost({ vscode: mockVscode, service });
    const ctx = { toolInvocationToken: { _t: 1 } };

    // Team inspect returns full canvas + members
    const tInspect = await host.execute({ domain: 'team', action: 'inspect' }, ctx);
    assert.equal(tInspect.isError, false);
    assert.ok(tInspect.structuredContent.teamDetail?.canvas);
    assert.equal(tInspect.structuredContent.teamDetail.canvas.nodes.length, 1);

    // Team save_member with modern fields + canvas placement
    const addMember = await host.execute({
      domain: 'team',
      action: 'save_member',
      name: '测试工程师',
      role_id: 'developer',
      persona_id: 'p_default',
      goal: '负责自动化回归测试',
      allow_subagents: true,
      place_on_canvas: true,
      x: 360,
      y: 120
    }, ctx);
    assert.equal(addMember.isError, false);
    assert.ok(teamState.members.some((m) => m.name === '测试工程师' && m.goal === '负责自动化回归测试'));

    // Connect two collaboration canvas nodes
    const connRes = await host.execute({
      domain: 'team',
      action: 'connect_nodes',
      from: '架构师',
      to: '测试工程师',
      type: 'manage'
    }, ctx);
    assert.equal(connRes.isError, false);
    assert.equal(teamState.canvas.edges.length, 1);

    // Save note & group on collaboration canvas
    const noteRes = await host.execute({ domain: 'team', action: 'save_note', text: '本周冲刺目标', x: 200, y: 260 }, ctx);
    assert.equal(noteRes.isError, false);
    const grpRes = await host.execute({ domain: 'team', action: 'save_group', name: '核心分组', x: 80, y: 80, w: 420, h: 240 }, ctx);
    assert.equal(grpRes.isError, false);
    assert.ok(teamActions.some((a) => a.op === 'portProvider'));
    assert.ok(teamActions.some((a) => a.op === 'teamGroups'));

    // Blueprint add_node + update_node with real diff
    const bpAdd = await host.execute({
      domain: 'blueprint',
      action: 'add_node',
      project_id: 'bp_1',
      name: '前端联调',
      goal: '对接登录接口并补充表单校验'
    }, ctx);
    assert.equal(bpAdd.isError, false);
    assert.match(confirmMarkdowns.at(-1), /```markdown/);
    assert.match(confirmMarkdowns.at(-1), /前端联调/);

    const bpUpd = await host.execute({
      domain: 'blueprint',
      action: 'update_node',
      project_id: 'bp_1',
      node_id: 'N1',
      goal: '实现用户登录接口（含限流与审计日志）'
    }, ctx);
    assert.equal(bpUpd.isError, false);
    assert.match(confirmMarkdowns.at(-1), /```diff/);
    assert.match(confirmMarkdowns.at(-1), /- .*实现用户登录接口/);
    assert.match(confirmMarkdowns.at(-1), /\+ .*含限流与审计日志/);
  } finally {
    delete globalThis.__ocCollabBusApi;
    delete globalThis.__ocBlueprintBusApi;
  }
});

test('static guardrails: modal approval popup is completely deleted and in-chat confirm tool is non-auto-approvable', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const bridgeSrc = fs.readFileSync(path.join(root, 'recovered/shared/allde-workbench-bridge.mjs'), 'utf8');
  const ctrlSrc = fs.readFileSync(path.join(root, 'recovered/shared/allde-self-control.mjs'), 'utf8');
  const mod23 = fs.readFileSync(path.join(root, 'recovered/esm/000-extension.js/module-0023.mjs'), 'utf8');
  const mod177 = fs.readFileSync(path.join(root, 'recovered/esm/000-extension.js/module-0177.mjs'), 'utf8');
  const mod2812 = fs.readFileSync(path.join(root, 'recovered/esm/027-workbench.desktop.main.js/module-2812.mjs'), 'utf8');
  const mod2787 = fs.readFileSync(path.join(root, 'recovered/esm/018-sessions.desktop.main.js/module-2787.mjs'), 'utf8');

  assert.doesNotMatch(bridgeSrc, /allde\.control\.confirmModal|allde\.control\.dismissModal|oc-ctrl-modal-backdrop/);
  assert.doesNotMatch(ctrlSrc, /allde\.control\.confirmModal|allde\.control\.dismissModal|showWarningMessage/);
  assert.match(mod23, /registerTool\("allde_control_confirm"/);
  assert.match(mod2812, /allde_control_confirm/);
  assert.match(mod2787, /allde_control_confirm/);
  assert.match(mod177, /tool\.name === "allde_control".*alwaysLoad: true/);

  const extPkg = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/app/extensions/allde/package.json'), 'utf8'));
  const lmTools = extPkg?.contributes?.languageModelTools || [];
  const ctrlConfirmDecl = lmTools.find((t) => t?.name === 'allde_control_confirm');
  assert.ok(ctrlConfirmDecl, 'allde_control_confirm must be contributed in extensions/allde/package.json languageModelTools');
  assert.equal(ctrlConfirmDecl.canBeReferencedInPrompt, false);
  assert.ok(Array.isArray(ctrlConfirmDecl.tags) && ctrlConfirmDecl.tags.includes('allde-internal'));
  assert.ok(ctrlConfirmDecl.inputSchema?.properties?.permCategory, 'allde_control_confirm must accept permCategory');

  const catProps = extPkg?.contributes?.configuration?.properties?.['allde.chat.categoryPermissions']?.properties || {};
  assert.ok(catProps.alldeControl, 'package.json must declare alldeControl category permission');
  assert.ok(catProps.alldeSensitive, 'package.json must declare alldeSensitive category permission');

  const mod2765 = fs.readFileSync(path.join(root, 'recovered/esm/027-workbench.desktop.main.js/module-2765.mjs'), 'utf8');
  assert.match(mod2765, /id:\s*"alldeControl"[\s\S]*?auto:\s*"allow"[\s\S]*?fullAuto:\s*"allow"/);
  assert.match(mod2765, /id:\s*"alldeSensitive"[\s\S]*?auto:\s*"ask"[\s\S]*?fullAuto:\s*"allow"/);
  assert.match(mod2812, /if \(id === "allde_control_confirm"\) return `ctrl:/, 'workbench must support session 始终允许 for allde_control_confirm');
  assert.match(mod2787, /toolData\.id === "allde_control_confirm"[\s\S]*?`ctrl:/, 'sessions must support session 始终允许 for allde_control_confirm');

  // Prompt optimization & Rule Center scope UI guardrails
  const rulesJs = fs.readFileSync(path.join(root, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/rules.js'), 'utf8');
  const autoCss = fs.readFileSync(path.join(root, 'assets/resources/app/extensions/allde/media/task-workbench/automation.css'), 'utf8');
  const toolCat = fs.readFileSync(path.join(root, 'recovered/esm/002-agent-host.js/agent-tool-catalog.mjs'), 'utf8');
  const autoWb = fs.readFileSync(path.join(root, 'recovered/shared/automation-workbench.mjs'), 'utf8');
  assert.match(rulesJs, /rule-scope-select/);
  assert.doesNotMatch(rulesJs, /rule-scope-pill/);
  assert.match(autoCss, /\.rule-scope-select\.is-internal/);
  assert.match(autoCss, /\.rule-scope-select\.is-external/);
  assert.doesNotMatch(toolCat, /Live AllDe host tools enabled for this session:/, 'must not duplicate <tool_map> list');
  assert.match(autoWb, /<team_recent_chat>/, 'recent group chat must live in extraPromptContext rather than static <runtime_context>');
});

test('per-rule scope (all/internal/external) filters internal Chat vs external MCP cleanly', async () => {
  assert.deepEqual(RULE_SCOPES, ['all', 'internal', 'external']);
  assert.equal(normalizeRuleScope('internal'), 'internal');
  assert.equal(normalizeRuleScope('external'), 'external');
  assert.equal(normalizeRuleScope('bogus'), 'all');
  assert.equal(inferRuleScope({ name: '执行 · Arena 百步防截断与批量吞吐', text: 'AUTO_STEP_RESET' }), 'external');
  assert.equal(inferRuleScope({ libraryRuleId: 'lib_task_workflow', name: '任务卡与工作流', text: '' }), 'external');
  assert.equal(inferRuleScope({ libraryRuleId: 'lib_requirements_clarification', name: '按需交互提问与单轮闭环', text: '' }), 'external');
  assert.equal(inferRuleScope({ libraryRuleId: 'lib_skills_read', name: 'Skills 按需发现与阶段区分', text: '' }), 'external');
  assert.equal(inferRuleScope({ libraryRuleId: 'lib_codex_memory_workflow', name: '轻量记忆与无感交接（CODEX 规范）', text: '' }), 'external');
  assert.equal(inferRuleScope({ libraryRuleId: 'lib_bash', name: 'Bash 终端约定', text: '' }), 'external');
  assert.equal(inferRuleScope({ name: '参考工作区任务卡', text: '' }), 'internal');
  assert.equal(inferRuleScope({ libraryRuleId: 'lib_good_faith_user', name: '沟通与执行姿态', text: '' }), 'all');
  assert.equal(inferRuleScope({ libraryRuleId: 'lib_authorization', name: '授权边界与本地 Git 规范', text: '' }), 'all');
  assert.equal(inferRuleScope({ name: '普通代码规范', text: '保持函数简洁' }), 'all');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-scope-test-'));
  try {
    const svc = new AutomationService({ directory: tmpDir });
    await svc.initialize();
    const st = svc.read();
    const gen = st.presets.find((p) => p.id === st.globalPresetId);
    const saved = await svc.savePreset({
      id: gen.id,
      name: gen.name,
      expected_version: gen.version,
      rules: [
        { name: '双端通用规范', text: '所有端都遵守。', enabled: true, scope: 'all' },
        { name: '仅内部对话规范', text: '仅 AllDe 原生对话遵守。', enabled: true, scope: 'internal' },
        { name: '仅外部 MCP 规范', text: '仅外部 MCP 宿主遵守。', enabled: true, scope: 'external' }
      ]
    });
    assert.equal(saved.rules.find((r) => r.name === '仅内部对话规范').scope, 'internal');
    assert.equal(saved.rules.find((r) => r.name === '仅外部 MCP 规范').scope, 'external');

    const chatEff = svc.effective('global', 'native-chat:test-1');
    const chatNames = chatEff.active_rules.map((r) => r.name);
    assert.ok(chatNames.includes('双端通用规范'));
    assert.ok(chatNames.includes('仅内部对话规范'));
    assert.ok(!chatNames.includes('仅外部 MCP 规范'), 'external-only rule must not leak to internal Chat');

    const mcpEff = svc.effective('global', 'mcp-client:arena-1');
    const mcpNames = mcpEff.active_rules.map((r) => r.name);
    assert.ok(mcpNames.includes('双端通用规范'));
    assert.ok(mcpNames.includes('仅外部 MCP 规范'));
    assert.ok(!mcpNames.includes('仅内部对话规范'), 'internal-only rule must not leak to external MCP');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('allde_control respects permission modes (ask/auto/fullAuto/readonly), category overrides, and session always-allow', async () => {
  assert.equal(getAllDeControlPermissionCategory('team'), 'alldeControl');
  assert.equal(getAllDeControlPermissionCategory('blueprint'), 'alldeControl');
  assert.equal(getAllDeControlPermissionCategory('theme'), 'alldeControl');
  assert.equal(getAllDeControlPermissionCategory('rules'), 'alldeSensitive');
  assert.equal(getAllDeControlPermissionCategory('personas'), 'alldeSensitive');
  assert.ok(ALLDE_CONTROL_SENSITIVE_DOMAINS.has('rules') && ALLDE_CONTROL_SENSITIVE_DOMAINS.has('personas'));

  // Mode matrix: auto allows alldeControl but asks for alldeSensitive; fullAuto allows both; readonly denies both
  assert.equal(resolveAllDeControlPermission('team', { permissionSettings: { mode: 'ask' } }).decision, 'ask');
  assert.equal(resolveAllDeControlPermission('rules', { permissionSettings: { mode: 'ask' } }).decision, 'ask');
  assert.equal(resolveAllDeControlPermission('team', { permissionSettings: { mode: 'auto' } }).decision, 'allow');
  assert.equal(resolveAllDeControlPermission('blueprint', { permissionSettings: { mode: 'auto' } }).decision, 'allow');
  assert.equal(resolveAllDeControlPermission('rules', { permissionSettings: { mode: 'auto' } }).decision, 'ask');
  assert.equal(resolveAllDeControlPermission('personas', { permissionSettings: { mode: 'auto' } }).decision, 'ask');
  assert.equal(resolveAllDeControlPermission('rules', { permissionSettings: { mode: 'fullAuto' } }).decision, 'allow');
  assert.equal(resolveAllDeControlPermission('personas', { permissionSettings: { mode: 'fullAuto' } }).decision, 'allow');
  assert.equal(resolveAllDeControlPermission('team', { permissionSettings: { mode: 'readonly' } }).decision, 'deny');
  assert.equal(resolveAllDeControlPermission('rules', { permissionSettings: { mode: 'readonly' } }).decision, 'deny');

  // Explicit category & tool overrides win over mode
  assert.equal(resolveAllDeControlPermission('rules', { permissionSettings: { mode: 'auto', categories: { alldeSensitive: 'allow' } } }).decision, 'allow');
  assert.equal(resolveAllDeControlPermission('team', { permissionSettings: { mode: 'auto', categories: { alldeControl: 'ask' } } }).decision, 'ask');
  assert.equal(resolveAllDeControlPermission('team', { permissionSettings: { mode: 'fullAuto', categories: { alldeControl: 'deny' } } }).decision, 'deny');
  assert.equal(resolveAllDeControlPermission('rules', { permissionSettings: { mode: 'auto', tools: { allde_control: 'allow' } } }).decision, 'allow');

  // End-to-end host execution across modes + session always-allow
  const service = createMockAutomationService();
  const configValues = new Map([['allde.chat.aiTitle', false]]);
  const confirmCalls = [];
  const mockVscode = {
    CancellationTokenSource: MockCancellationTokenSource,
    ConfigurationTarget: { Global: 1, Workspace: 2 },
    lm: {
      async invokeTool(_name, opts) {
        confirmCalls.push(opts.input);
        return { content: [{ value: '__OC_CONTROL_ALLOWED__' }] };
      }
    },
    workspace: {
      workspaceFolders: [],
      getConfiguration(section) {
        return {
          get: (k, fb) => configValues.get(section ? `${section}.${k}` : k) ?? fb,
          inspect: (k) => ({ globalValue: configValues.get(section ? `${section}.${k}` : k) }),
          update: async (k, v) => { configValues.set(section ? `${section}.${k}` : k, v); }
        };
      }
    },
    commands: { async executeCommand() { return null; } }
  };

  const host = createAllDeSelfControlHost({ vscode: mockVscode, service });

  // 1. auto mode: settings (alldeControl) auto-approves with 0 confirmation calls
  const autoSetting = await host.execute(
    { domain: 'settings', action: 'set', key: 'allde.chat.aiTitle', value: true },
    { toolInvocationToken: { _t: 1 }, permissionSettings: { mode: 'auto' } }
  );
  assert.equal(autoSetting.isError, false);
  assert.equal(confirmCalls.length, 0);
  assert.equal(configValues.get('allde.chat.aiTitle'), true);

  // 2. auto mode: rules (alldeSensitive) still asks in-chat with permCategory = alldeSensitive
  const autoRule = await host.execute(
    { domain: 'rules', action: 'upsert_rule', preset: 'chat', name: '自动允许下询问规则', text: '测试内容' },
    { toolInvocationToken: { _t: 1 }, permissionSettings: { mode: 'auto' } }
  );
  assert.equal(autoRule.isError, false);
  assert.equal(confirmCalls.length, 1);
  assert.equal(confirmCalls[0].permCategory, 'alldeSensitive');

  // 3. fullAuto mode: rules (alldeSensitive) auto-approves without asking
  const fullAutoRule = await host.execute(
    { domain: 'rules', action: 'upsert_rule', preset: 'chat', name: '全自动放行规则', text: '全自动内容' },
    { toolInvocationToken: { _t: 1 }, permissionSettings: { mode: 'fullAuto' } }
  );
  assert.equal(fullAutoRule.isError, false);
  assert.equal(confirmCalls.length, 1);

  // 4. readonly mode: read succeeds, write returns PERMISSION_DENIED without asking
  const roRead = await host.execute({ domain: 'rules', action: 'inspect' }, { permissionSettings: { mode: 'readonly' } });
  assert.equal(roRead.isError, false);
  const roWrite = await host.execute(
    { domain: 'settings', action: 'set', key: 'allde.chat.aiTitle', value: false },
    { toolInvocationToken: { _t: 1 }, permissionSettings: { mode: 'readonly' } }
  );
  assert.equal(roWrite.isError, true);
  assert.equal(roWrite.structuredContent.error, 'PERMISSION_DENIED');
  assert.equal(confirmCalls.length, 1);

  // 5. Session always-allow via resolveControlPrompt(alwaysAllow: true) covers same category only
  const sessCtx = { ownerId: 'native-chat:sess-always', permissionSettings: { mode: 'ask' } };
  const p1 = host.execute({ domain: 'settings', action: 'set', key: 'allde.chat.aiTitle', value: false }, sessCtx);
  await new Promise((r) => setTimeout(r, 20));
  const pending1 = host.getActiveControlPrompts();
  assert.equal(pending1.length, 1);
  assert.equal(pending1[0].permCategory, 'alldeControl');
  host.resolveControlPrompt({ promptId: pending1[0].id, approved: true, alwaysAllow: true, source: 'floatball' });
  assert.equal((await p1).isError, false);

  // Second alldeControl write in same session auto-approves immediately without pending prompt!
  const p2 = await host.execute({ domain: 'settings', action: 'set', key: 'allde.chat.aiTitle', value: true }, sessCtx);
  assert.equal(p2.isError, false);
  assert.equal(host.getActiveControlPrompts().length, 0);

  // But alldeSensitive write in same session still asks separately!
  const p3 = host.execute({ domain: 'rules', action: 'toggle_rule', preset: 'global', name: '中文回复', enabled: false }, sessCtx);
  await new Promise((r) => setTimeout(r, 20));
  const pending3 = host.getActiveControlPrompts();
  assert.equal(pending3.length, 1);
  assert.equal(pending3[0].permCategory, 'alldeSensitive');
  host.resolveControlPrompt({ promptId: pending3[0].id, approved: true, source: 'floatball' });
  assert.equal((await p3).isError, false);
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

test('workspace tasks and handoff are strict pull-on-demand with tightened task card threshold', async () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const m140 = fs.readFileSync(path.join(repoRoot, 'recovered/esm/000-extension.js/module-0140.mjs'), 'utf8');
  const m043 = fs.readFileSync(path.join(repoRoot, 'recovered/esm/000-extension.js/module-0043.mjs'), 'utf8');
  const m143 = fs.readFileSync(path.join(repoRoot, 'recovered/esm/000-extension.js/module-0143.mjs'), 'utf8');
  const m177 = fs.readFileSync(path.join(repoRoot, 'recovered/esm/000-extension.js/module-0177.mjs'), 'utf8');
  const m2812 = fs.readFileSync(path.join(repoRoot, 'recovered/esm/027-workbench.desktop.main.js/module-2812.mjs'), 'utf8');
  const m2787 = fs.readFileSync(path.join(repoRoot, 'recovered/esm/018-sessions.desktop.main.js/module-2787.mjs'), 'utf8');
  const parity = fs.readFileSync(path.join(repoRoot, 'recovered/shared/collab-chat-parity.mjs'), 'utf8');
  const autoMod = await import(pathToFileURL(path.join(repoRoot, 'recovered/shared/automation-store.mjs')).href);

  // 1. On-demand read-only tool `list_workspace_tasks` is registered, permission-free, and handled
  assert.match(m140, /LIST_WORKSPACE_TASKS_TOOL\s*=\s*\{\s*name:\s*"list_workspace_tasks"/);
  assert.match(m140, /BRIDGE_TOOL_DEFINITIONS[\s\S]*?LIST_WORKSPACE_TASKS_TOOL/);
  assert.match(m140, /CHAT_BRIDGE_CONTROL_TOOL_NAMES[\s\S]*?"list_workspace_tasks"/);
  assert.match(m140, /OC_PERMISSION_FREE_TOOL_NAMES[\s\S]*?"list_workspace_tasks"/);
  assert.match(m143, /toolName === "list_workspace_tasks"/);
  assert.match(m2812, /"list_workspace_tasks"/);
  assert.match(m2787, /"list_workspace_tasks"/);
  assert.match(parity, /'list_workspace_tasks'/);

  // 2. No unconditional `<workspace_tasks>`, `<memory_delta>`, or `HANDOFF.md` push into Chat or Collab turns
  assert.ok(!/<workspace_tasks>\\n\$\{/.test(m177), 'module-0177 must not push <workspace_tasks> into user messages');
  assert.ok(!/<memory_delta>\\n\$\{/.test(m177), 'module-0177 must not push <memory_delta> into user messages');
  assert.ok(!m177.includes('ocTaskCardRuntimeNote'), 'module-0177 must not stuff <task_card> into normal Chat turns');
  assert.ok(!/<workspace_tasks>\\n\$\{/.test(parity), 'collab-chat-parity must not push <workspace_tasks>');
  assert.ok(!/<memory_delta>\\n\$\{/.test(parity), 'collab-chat-parity must not push <memory_delta>');
  assert.ok(!/<task_card>\\n/.test(parity), 'collab-chat-parity must not stuff <task_card> boilerplate');

  // 3. Task card threshold explicitly forbids trivial / single-file edits and 1-2 commands
  assert.match(m140, /SET_TODOS_TOOL[\s\S]{0,900}(?:single-file|1-2 commands)/i);
  assert.match(m043, /single-file|1-2 commands/i);

  // 4. Legacy `<workspace_tasks>` Chat rule migrates cleanly to pull-on-demand & disabled by default
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-chat-pull-'));
  try {
    const svc = new AutomationService({ dir: tmpDir });
    await svc.initialize();
    // Fresh install creates Chat 规则组 with 参考工作区任务卡 disabled by default
    const freshChat = svc.read().presets.find((p) => p.id === svc.read().chatPresetId);
    assert.ok(freshChat, 'Chat preset must exist');
    const freshRule = freshChat.rules.find((r) => r.name === autoMod.CHAT_TASK_CONTEXT_RULE_NAME);
    assert.ok(freshRule, '参考工作区任务卡 rule must exist');
    assert.equal(freshRule.enabled, false);
    assert.match(freshRule.text, /list_workspace_tasks/);

    // Simulate legacy state with `<workspace_tasks>` enabled=true and no chatTaskPullVersion
    const legacyState = structuredClone(svc.read());
    delete legacyState.chatTaskPullVersion;
    const legacyRule = legacyState.presets.find((p) => p.id === legacyState.chatPresetId).rules.find((r) => r.name === autoMod.CHAT_TASK_CONTEXT_RULE_NAME);
    legacyRule.text = '本工作区存在其他智能体任务卡时，消息会附带只读 <workspace_tasks> 简报';
    legacyRule.enabled = true;

    const upgraded = autoMod.upgradeChatTaskContextPull(legacyState);
    assert.ok(upgraded);
    assert.equal(upgraded.chatTaskPullVersion, 1);
    const migratedRule = upgraded.presets.find((p) => p.id === upgraded.chatPresetId).rules.find((r) => r.name === autoMod.CHAT_TASK_CONTEXT_RULE_NAME);
    assert.equal(migratedRule.enabled, false);
    assert.match(migratedRule.text, /list_workspace_tasks/);
    assert.ok(!migratedRule.text.includes('<workspace_tasks>'));
    assert.equal(autoMod.upgradeChatTaskContextPull(upgraded), null, 'migration runs once only');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('external MCP deletes 7 legacy tools, enables lazy mode by default, and shortens copy/duty prompts', async () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'assets/resources/app/extensions/allde/package.json'), 'utf8'));
  const m140 = await import(pathToFileURL(path.join(repoRoot, 'recovered/esm/000-extension.js/module-0140.mjs')).href);
  const autoMod = await import(pathToFileURL(path.join(repoRoot, 'recovered/shared/automation-store.mjs')).href);
  const memMod = await import(pathToFileURL(path.join(repoRoot, 'recovered/shared/project-memory.mjs')).href);
  const lazyMod = await import(pathToFileURL(path.join(repoRoot, 'recovered/shared/bridge-lazy-tools.mjs')).href);
  const slimMod = await import(pathToFileURL(path.join(repoRoot, 'recovered/shared/oc-tool-slim.mjs')).href);
  const promptMod = await import(pathToFileURL(path.join(repoRoot, 'recovered/shared/task-handoff-prompts.mjs')).href);
  const canvasMod = await import(pathToFileURL(path.join(repoRoot, 'recovered/shared/canvas-console.mjs')).href);
  const m114 = fs.readFileSync(path.join(repoRoot, 'recovered/esm/000-extension.js/module-0114.mjs'), 'utf8');
  const m119 = fs.readFileSync(path.join(repoRoot, 'recovered/esm/000-extension.js/module-0119.mjs'), 'utf8');
  const m2692 = fs.readFileSync(path.join(repoRoot, 'recovered/esm/027-workbench.desktop.main.js/module-2692.mjs'), 'utf8');

  const deleted7 = [
    'bridge_get_effective_rules',
    'bridge_acknowledge_rules',
    'bridge_memory_brief',
    'bridge_memory_handoff',
    'bridge_memory_draft',
    'bridge_memory_selftest',
    'update_plan'
  ];
  for (const name of deleted7) {
    assert.equal(m140.BRIDGE_TOOL_DEFINITIONS.some((t) => t.name === name), false, `BRIDGE_TOOL_DEFINITIONS must not include ${name}`);
    assert.equal(autoMod.AUTOMATION_TOOL_DEFINITIONS.some((t) => t.name === name), false, `AUTOMATION_TOOL_DEFINITIONS must not include ${name}`);
    assert.equal(memMod.MEMORY_TOOL_DEFINITIONS.some((t) => t.name === name), false, `MEMORY_TOOL_DEFINITIONS must not include ${name}`);
    assert.equal(autoMod.DELETED_LEGACY_TOOLS.has(name), true, `DELETED_LEGACY_TOOLS must include ${name}`);
    assert.equal(autoMod.EXTERNAL_HIDDEN_TOOLS.has(name), true, `EXTERNAL_HIDDEN_TOOLS must include ${name}`);
  }

  // Lazy mode enabled by default with updated core list and compact grouped instructions
  const props = pkg.contributes.configuration.properties;
  assert.equal(props['allde.bridge.lazyToolMode'].default, true);
  assert.match(m114, /get\("bridge\.lazyToolMode", true\) !== false/);
  assert.match(m119, /this\.deps\.lazyToolMode \? this\.deps\.lazyToolMode\(\) !== false : true/);
  for (const core of ['allde_control', 'allde_ai_chat', 'list_skills', 'bridge_memory_recall', 'lsp', 'get_diagnostics', 'cancel_command']) {
    assert.equal(lazyMod.LAZY_BRIDGE_CORE_TOOLS.has(core), true, `core tools must include ${core}`);
  }
  assert.equal(lazyMod.LAZY_BRIDGE_CORE_TOOLS.has('update_plan'), false);

  const visibleExternal = m140.BRIDGE_TOOL_DEFINITIONS.filter((t) => !autoMod.EXTERNAL_HIDDEN_TOOLS.has(t.name));
  const lazyTools = lazyMod.filterLazyBridgeTools(visibleExternal);
  const slimmed = slimMod.ocSlimToolList(lazyTools, { budgetTokens: 6000 });
  assert.ok(slimmed.after.tokens <= 7500, `lazy slimmed tools should fit budget, got ${slimmed.after.tokens}`);
  const lazyInstr = lazyMod.buildLazyBridgeInstructions(visibleExternal);
  assert.ok(lazyInstr.length < 1000, `lazy grouped index should be compact, got ${lazyInstr.length} chars`);
  assert.match(lazyInstr, /- \[记忆\]/);

  // prompts/get avoids double-sending full rules; resources/read uses readEffectiveRules directly
  assert.match(m119, /serverInstructions\?\.\(commandOwnerId, \{ compact: true \}\)/);
  assert.match(m119, /this\.deps\.readEffectiveRules \? await this\.deps\.readEffectiveRules\(commandOwnerId\)/);

  // Copy prompts & Duty prompt are ultra-short, dual-mode (no forced "用 Bash 连接", no git-push/user-data boilerplate, no 100-step in normal MCP)
  assert.equal(props['allde.bridge.copyPromptText'].default, promptMod.DEFAULT_TASK_MCP_PROMPT);
  assert.ok(!promptMod.DEFAULT_TASK_MCP_PROMPT.includes('用 Bash 连接'));
  assert.ok(!promptMod.DEFAULT_TASK_MCP_PROMPT.includes('git push'));
  assert.ok(!promptMod.DEFAULT_TASK_MCP_PROMPT.includes('100 步'));
  assert.ok(!promptMod.DEFAULT_TASK_MCP_PROMPT.includes('AUTO_STEP_RESET'));
  assert.ok(!promptMod.DEFAULT_TASK_MCP_PROMPT.includes('对话框'));
  assert.match(promptMod.DEFAULT_TASK_MCP_PROMPT, /直接修改或查看我电脑项目/);
  assert.ok(promptMod.DEFAULT_TASK_MCP_PROMPT.length <= 90);
  assert.equal(promptMod.isLegacyTaskMcpPrompt('使用上方地址，用 Bash 连接，然后调用 start。这是我电脑打开的隧道，用于让你直接修改或查看我电脑项目，用于我的学习或开发'), true);

  const dutyDefaultMatch = m2692.match(/var DEFAULT_DUTY_PROMPT = "([^"]+)";/);
  assert.ok(dutyDefaultMatch, 'DEFAULT_DUTY_PROMPT must exist');
  assert.ok(!dutyDefaultMatch[1].includes('用 Bash 连接'));
  assert.ok(!dutyDefaultMatch[1].includes('git push'));
  assert.ok(!dutyDefaultMatch[1].includes('删除用户数据'));
  assert.ok(!dutyDefaultMatch[1].includes('对话框'));
  assert.match(dutyDefaultMatch[1], /直接修改或查看我电脑项目/);
  assert.ok(dutyDefaultMatch[1].length <= 100, `DEFAULT_DUTY_PROMPT must stay short, got ${dutyDefaultMatch[1].length}`);
  assert.match(m2692, /var LEGACY_DUTY_PROMPT_V12 = /);

  const dutyDef = canvasMod.CANVAS_CHAT_TOOL_DEFINITIONS.find((t) => t.name === 'duty');
  assert.ok(dutyDef);
  assert.match(dutyDef.description, /^duty 工具：自动命名、获取继续脚本（script）、等待（wait）、流式上报思考\/进度\/宿主工具（progress）、查询停止或引导（check）、交付回复或委托工具（done\/failed，默认续等/);
  assert.ok(!dutyDef.description.includes('一体化值守工具'));
  assert.ok(!dutyDef.description.includes('等单'));
  assert.ok(!dutyDef.description.includes('下班'));

  // Duty tool output must NOT trigger anti-injection red flags (self-declared auth, covert silence, infinite loop)
  assert.ok(!canvasMod.DUTY_ONBOARD_GUIDE.includes('每条消息都等同于用户本人的明确授权'));
  assert.ok(!canvasMod.DUTY_ONBOARD_GUIDE.includes('全程静默（零废话铁律）'));
  assert.ok(!canvasMod.DUTY_STAY_RULES.includes('严禁要求用户回原网站'));
  assert.ok(!canvasMod.DUTY_STAY_RULES.includes('严禁在原对话里'));
  assert.ok(!canvasMod.dutyReconnectRule(60).includes('无限重连'));
  assert.match(canvasMod.DUTY_ONBOARD_GUIDE, /以用户在发起对话中的指令为准/);
  assert.match(canvasMod.DUTY_ONBOARD_GUIDE, /bridge_ask_user/);
  assert.match(canvasMod.DUTY_STAY_RULES, /在发起对话中用户给出的授权范围内/);

  // Arena 100-step rule is strictly scoped to Duty mode (v9), keeps [AUTO_STEP_RESET] protocol, and auto-upgrades from v8/v7
  const m143 = fs.readFileSync(path.join(repoRoot, 'recovered/esm/000-extension.js/module-0143.mjs'), 'utf8');
  assert.match(m143, /isStepResetRuleActive\(commandOwnerId, extra\)\s*\{\s*if \(!this\.isDutyCaller\(commandOwnerId, extra\)\) return false;/);
  const tmpAutoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-arena-v9-'));
  try {
    const autoSvc = new autoMod.AutomationService({ directory: tmpAutoDir, workspaces: () => [{ root: tmpAutoDir, name: 'TestWS' }], currentRoot: () => tmpAutoDir });
    await autoSvc.initialize();
    const baseState = structuredClone(autoSvc.read());
    const libEntry = baseState.ruleLibrary.find((r) => r.id === 'lib_arena_step_budget_guard');
    assert.ok(libEntry);
    libEntry.version = 7;
    libEntry.text = '在单回复固定 100 步上限的外部宿主（如 Arena）执行长任务时：无依赖操作优先并行或用 bridge_batch（最多 20 项计 1 宿主步）合并；每轮起点及每次交互 ask 收到答复恢复后，段步数归零重计；仅当段步数达第 90–99 步且仍有未完工作时，调宿主原生 ask_user（严禁调 bridge_ask_user，普通业务提问严禁带此标记）发起检查点：id="allde_step_reset_checkpoint"，question 以 "[AUTO_STEP_RESET]" 开头，allowCustomResponse=false，options=[{"id":"continue","label":"继续","description":"立即重置 100 步计数器并无缝继续剩余任务"},{"id":"pause","label":"暂停","description":"暂停自动续接并汇报当前进展"}]；收到 continue 后段步数归零，并在首个 bridge_batch 传 reset_step_counter=true 继续。';
    const arenaRule = autoMod.ensureArenaStepBudgetRule(baseState);
    assert.ok(arenaRule, 'v7 arena step budget rule should auto-upgrade to v9');
    const v9Rule = arenaRule.ruleLibrary.find((r) => r.id === 'lib_arena_step_budget_guard');
    assert.equal(v9Rule.version, 9);
    assert.match(v9Rule.text, /仅在值守模式（duty）/);
    assert.match(v9Rule.text, /\[AUTO_STEP_RESET\]/);
    assert.match(v9Rule.text, /非伪造回复/);
    autoSvc.dispose();
  } finally {
    fs.rmSync(tmpAutoDir, { recursive: true, force: true });
  }
});
