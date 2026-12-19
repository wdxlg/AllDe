import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  callableAgentProfilesOf,
  buildAgentToolCatalog
} from '../recovered/esm/002-agent-host.js/agent-tool-catalog.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const DESKTOP_TOOLS = [
  'desktop_see', 'desktop_inspect', 'desktop_guide', 'desktop_wait',
  'desktop_act', 'desktop_uia', 'desktop_send_text', 'desktop_app'
];

const DESKTOP_PROFILE = {
  name: 'desktop-dive',
  displayName: '桌面操控（Skydive）',
  description: '自主执行多步 Windows 电脑看屏定位、复合点击输入与屏幕透明标注引导。',
  kind: 'agent',
  toolsMode: 'custom',
  tools: DESKTOP_TOOLS,
  canCall: [],
  maxActive: 1,
  reasoningEffort: 'low',
  runtime: {
    protocol: 'chat-completions',
    baseUrl: 'https://example.invalid/v1',
    apiKey: 'sk-test',
    model: 'fast-vision-v1'
  }
};

function makeMockClient() {
  const names = [
    'read_files', 'apply_patch', 'list_directory', 'find_files', 'search_files', 'run_command',
    'get_command_output', 'send_command_input', 'cancel_command', 'list_commands', 'wait',
    'get_diagnostics', 'lsp', 'present_files', 'read_image', 'see_now', 'send_notification',
    ...Array.from({ length: 12 }, (_, i) => `mcp_demo_tool_${i}`),
    ...DESKTOP_TOOLS
  ];
  return {
    async listTools() {
      return {
        tools: names.map(name => ({
          name,
          description: name.startsWith('desktop_') ? `Desktop tool ${name}` : `Workspace tool ${name}`,
          inputSchema: { type: 'object', properties: {} }
        }))
      };
    }
  };
}

test('4 subagent model modes: follow / custom_only / custom_and_follow / auto', async () => {
  const client = makeMockClient();

  // 1. follow: no custom profiles exposed, no explicit provider/model
  assert.deepEqual(callableAgentProfilesOf({ subagentModelMode: 'follow', subagentProfiles: [DESKTOP_PROFILE] }), []);
  const catFollow = await buildAgentToolCatalog({
    model: 'main-model',
    subagentModelMode: 'follow',
    subagentProfiles: [DESKTOP_PROFILE]
  }, client);
  const subFollow = catFollow.availableTools.find(t => t.name === 'subagent');
  assert.ok(subFollow);
  assert.equal(subFollow.inputSchema.properties.agent, undefined);
  assert.equal(subFollow.inputSchema.properties.provider, undefined);
  assert.ok(!catFollow.toolInstructions.some(line => line.includes('desktop-dive')));

  // 2. custom_only: agent param is required enum, no provider/model
  const catCustomOnly = await buildAgentToolCatalog({
    model: 'main-model',
    subagentModelMode: 'custom_only',
    subagentProfiles: [DESKTOP_PROFILE]
  }, client);
  const subCustomOnly = catCustomOnly.availableTools.find(t => t.name === 'subagent');
  assert.deepEqual(subCustomOnly.inputSchema.properties.agent.enum, ['desktop-dive']);
  assert.ok(subCustomOnly.inputSchema.required.includes('agent'));
  assert.equal(subCustomOnly.inputSchema.properties.provider, undefined);

  // 3. custom_and_follow: agent param is optional enum, no provider/model
  const catCustomAndFollow = await buildAgentToolCatalog({
    model: 'main-model',
    subagentModelMode: 'custom_and_follow',
    subagentProfiles: [DESKTOP_PROFILE]
  }, client);
  const subBoth = catCustomAndFollow.availableTools.find(t => t.name === 'subagent');
  assert.deepEqual(subBoth.inputSchema.properties.agent.enum, ['desktop-dive']);
  assert.ok(!subBoth.inputSchema.required.includes('agent'));
  assert.equal(subBoth.inputSchema.properties.provider, undefined);

  // 4. auto: agent param is optional enum + provider/model/reasoning_effort + list_subagent_models enabled
  const catAuto = await buildAgentToolCatalog({
    model: 'main-model',
    subagentModelMode: 'auto',
    subagentProfiles: [DESKTOP_PROFILE],
    subagentModelChoices: [
      { provider: 'allde', model: 'fast-vision-v1', name: 'Fast Vision', runtime: DESKTOP_PROFILE.runtime },
      { provider: 'allde', model: 'pro-reasoner-v1', name: 'Pro Reasoner', runtime: DESKTOP_PROFILE.runtime }
    ]
  }, client);
  const subAuto = catAuto.availableTools.find(t => t.name === 'subagent');
  assert.deepEqual(subAuto.inputSchema.properties.agent.enum, ['desktop-dive']);
  assert.ok(!subAuto.inputSchema.required.includes('agent'));
  assert.ok(subAuto.inputSchema.properties.provider);
  assert.ok(subAuto.inputSchema.properties.model);
  assert.ok(catAuto.availableTools.some(t => t.name === 'list_subagent_models'));
});

test('3-layer routing awareness: static specialist prompt, tool_search delegation tip, and applyToolIntent redirect', async () => {
  const client = makeMockClient();
  const cat = await buildAgentToolCatalog({
    model: 'main-model',
    subagentModelMode: 'custom_and_follow',
    subagentProfiles: [DESKTOP_PROFILE]
  }, client);

  // Layer 1: static system instruction highlights specialist desktop tools & delegation rule
  const subInstruction = cat.toolInstructions.find(line => line.includes('Configured subagents'));
  assert.ok(subInstruction, 'Configured subagents instruction should exist');
  assert.match(subInstruction, /desktop-dive.*\[specialist desktop tools: desktop_see/);
  assert.match(subInstruction, /Specialist delegation rule:/);

  // Layer 2a: tool_search on root agent emits [Delegation tip] pointing to desktop-dive
  const searchOut = cat.searchDeferredTools({ query: 'desktop' });
  assert.match(searchOut, /\[Delegation tip\].*"desktop-dive"/);

  // Layer 2b: applyToolIntent redirects desktop intent to desktop-dive instead of dumping desktop_* into root chat
  const msg = { role: 'user', content: '帮我操作一下我的电脑打开微信' };
  const preloaded = cat.applyToolIntent(msg, msg.content);
  assert.deepEqual(preloaded, [], 'desktop_* should not be preloaded into root chat when desktop-dive owns them');
  assert.match(msg.content, /Prefer delegating via subagent\(agent="desktop-dive"/);
});

test('Layer 3 & UI starter template presence across source files', () => {
  const m0014 = fs.readFileSync(path.join(root, 'recovered/esm/002-agent-host.js/module-0014.mjs'), 'utf8');
  assert.match(m0014, /subagentAllowedTools:/);
  assert.match(m0014, /"custom_only",\s*"custom_and_follow"/);

  const m0029 = fs.readFileSync(path.join(root, 'recovered/esm/002-agent-host.js/module-0029.mjs'), 'utf8');
  assert.match(m0029, /input2\.subagentAllowedTools/);

  const m0161 = fs.readFileSync(path.join(root, 'recovered/esm/000-extension.js/module-0161.mjs'), 'utf8');
  assert.match(m0161, /桌面操控（Skydive）/);
  assert.match(m0161, /name:\s*"desktop-dive"/);

  // Verify #fEffort (hardcoded 推理强度) is completely removed and replaced by Chat-style #fModelCfg dropdown
  const saBlockStart = m0161.indexOf('function manageAllDeSubagents(');
  const saBlock = m0161.slice(saBlockStart);
  assert.ok(!saBlock.includes('fEffort'), '#fEffort must be completely removed from manageAllDeSubagents');
  assert.ok(!saBlock.includes('推理强度'), 'hardcoded 推理强度 label must be removed from manageAllDeSubagents');
  assert.ok(saBlock.includes('id="fModelCfg"'), '#fModelCfg Chat-style model config dropdown button must exist');
  assert.ok(saBlock.includes('pickModelConfig') && saBlock.includes('inspectModelConfig'), 'subagents form must wire inspectModelConfig and pickModelConfig');
  assert.ok(m0161.includes('allde.chat.modelConfig'), 'extension must invoke shared allde.chat.modelConfig command');

  // Extract ocNormalizeSubagentProfile and verify modelConfig persistence & legacy reasoningEffort migration
  const normStart = m0161.indexOf('var OC_SUBAGENT_EFFORT_CHOICES =');
  const normEnd = m0161.indexOf('function ocLoadSubagentProfiles()');
  assert.ok(normStart > 0 && normEnd > normStart);
  const normSandbox = {};
  vm.runInNewContext(m0161.slice(normStart, normEnd) + '\nthis.normalize = ocNormalizeSubagentProfile;', normSandbox);
  const pWithCfg = normSandbox.normalize({
    name: 'desktop-dive',
    description: 'desc',
    model: { vendor: 'allde', id: 'gpt-5.4', name: 'GPT-5.4' },
    modelConfig: { reasoningEffort: 'low', 'extra:fast': 'on', 'param:temp': 0.2 },
    modelConfigSummary: '低 · Fast'
  });
  assert.deepEqual(JSON.parse(JSON.stringify(pWithCfg.modelConfig)), { reasoningEffort: 'low', 'extra:fast': 'on', 'param:temp': 0.2 });
  assert.equal(pWithCfg.modelConfigSummary, '低 · Fast');
  assert.equal(pWithCfg.reasoningEffort, '');

  const pLegacy = normSandbox.normalize({
    name: 'legacy-agent',
    description: 'desc',
    model: { vendor: 'allde', id: 'gpt-5.4', name: 'GPT-5.4' },
    reasoningEffort: 'high'
  });
  assert.deepEqual(JSON.parse(JSON.stringify(pLegacy.modelConfig)), { reasoningEffort: 'high' });
  assert.equal(pLegacy.reasoningEffort, '');

  const pFollow = normSandbox.normalize({
    name: 'follow-agent',
    description: 'desc',
    model: null,
    modelConfig: { reasoningEffort: 'low', 'extra:fast': 'on' },
    modelConfigSummary: '低 · Fast'
  });
  assert.deepEqual(JSON.parse(JSON.stringify(pFollow.modelConfig)), {});
  assert.equal(pFollow.modelConfigSummary, '');

  // Extract manageAllDeSubagents inline webview script template and compile it with vm.Script to catch any template-literal quote/newline bugs
  const startIdx = m0161.indexOf('const ocSubagentStarters = [');
  const endIdx = m0161.indexOf('body{max-width:960px', startIdx);
  assert.ok(startIdx > 0 && endIdx > startIdx, 'manageAllDeSubagents block found');
  const snippet = m0161.slice(startIdx, endIdx);
  const scriptTplStart = snippet.indexOf('`let S={profiles:[]');
  const scriptTplEnd = snippet.lastIndexOf('vs.postMessage({type:"ready"});`') + 'vs.postMessage({type:"ready"});`'.length;
  assert.ok(scriptTplStart > 0 && scriptTplEnd > scriptTplStart);
  const startersBlock = snippet.slice(0, snippet.indexOf('panel.webview.html ='));
  const evalFn = new Function('ocToolTypes', `${startersBlock}\nreturn ${snippet.slice(scriptTplStart, scriptTplEnd)};`);
  const renderedJs = evalFn(new Map([['custom', { label: '自定义', group: '其他', description: '' }]]));
  assert.doesNotThrow(() => new vm.Script(renderedJs), 'Rendered subagent webview script must have zero syntax errors');
  assert.match(renderedJs, /"desktop-dive"/);

  const m2203 = fs.readFileSync(path.join(root, 'recovered/esm/027-workbench.desktop.main.js/module-2203.mjs'), 'utf8');
  assert.match(m2203, /key:\s*"custom_only",\s*label:\s*"仅自定义"/);
  assert.match(m2203, /key:\s*"custom_and_follow",\s*label:\s*"自定义和跟随"/);
  assert.match(m2203, /registerCommand\("allde\.chat\.modelConfig"/);

  const m2178 = fs.readFileSync(path.join(root, 'recovered/esm/018-sessions.desktop.main.js/module-2178.mjs'), 'utf8');
  assert.match(m2178, /registerCommand\("allde\.chat\.modelConfig"/);

  const m0177 = fs.readFileSync(path.join(root, 'recovered/esm/000-extension.js/module-0177.mjs'), 'utf8');
  assert.match(m0177, /ocResolveSubagentRuntime\(p\.model,\s*modelProviders,\s*context,\s*cfg\)/);
  assert.match(m0177, /provider\.resolveRuntimeModel\(ref\.id,\s*cfg\)/);

  const collabParity = fs.readFileSync(path.join(root, 'recovered/shared/collab-chat-parity.mjs'), 'utf8');
  assert.match(collabParity, /engine\.resolveModel\(p\.model,\s*cfg\)/);
});
