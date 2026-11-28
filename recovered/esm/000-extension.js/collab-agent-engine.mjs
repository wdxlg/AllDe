// collab-on-chat-engine: 协作成员复用 Chat 的 agent-host 引擎（runtime.runAgent），不再自己维护一套 vscode.lm 循环。
// 共用的是代码层：行为契约、工具目录与延迟加载、Skill 工具、工具钩子、AGENTS.md、上下文压缩、换模型交接。
// 不共用的是配置层：人设与规则来自成员自己的设定和岗位规则（memberPersona / systemRules），
// 不读 Chat 规则中心的人设；工具一律交回协作执行器，租约、写入范围、确认、回执都照旧。

function clip(text, max) {
  const value = String(text ?? '');
  return value.length <= max ? value : value.slice(0, max) + `…[${value.length - max} chars omitted]`;
}

// 协作分发器返回 MCP 形状 { content, structuredContent, isError }；agent-host 外部工具要 { text, isError }。
export function collabToolResultText(result) {
  if (result == null) return { text: '(no output)', isError: false };
  if (typeof result.text === 'string' && !Array.isArray(result.content)) return { text: result.text || '(no output)', isError: result.isError === true };
  const parts = Array.isArray(result.content) ? result.content.filter(part => part && part.type === 'text' && typeof part.text === 'string').map(part => part.text) : [];
  const images = Array.isArray(result.content) ? result.content.filter(part => part && (part.type === 'image' || part.type === 'image_url')).length : 0;
  let text = parts.join('\n');
  if (!text && result.structuredContent !== undefined) text = JSON.stringify(result.structuredContent);
  if (images) text += `${text ? '\n' : ''}[${images} image(s) returned; images are not forwarded to collaboration members]`;
  if (!text) text = result.isError ? '(tool failed without details)' : '(no output)';
  return { text, isError: result.isError === true };
}

export function collabToolSummary(result, max = 400) {
  return clip(collabToolResultText(result).text.replace(/\s+/g, ' ').trim(), max);
}

const COLLAB_MODE_INSTRUCTIONS = [
  'Selected mode: Code (collaboration member).',
  'You are executing one collaboration task on behalf of the local user. Your member profile and role rules are in the system message; follow them over generic defaults.',
  'Work only inside the task\'s actual execution directory. Every tool call is checked by the collaboration executor (lease, role, write scope, confirmations); a rejected call means nothing ran.',
  'Finish with the result format the task asks for. Do not claim tests passed or work is done unless a tool result in this run shows it.'
].join('\n');

/**
 * deps: { runtime, output, resolveModel(ref) -> runtime params, prepareSkillTool(root, log),
 *         buildAgentsInstructions(root, dedupeAgainst), loadHookConfig(root), runHook(config, event, payload, root) }
 */
export function createCollabAgentEngine(deps) {
  const log = line => { try { deps.output?.appendLine('[collab-engine] ' + line); } catch {} };
  return {
    available() { return Boolean(deps.runtime && typeof deps.runtime.runAgent === 'function' && typeof deps.resolveModel === 'function'); },
    /**
     * options: { model: {vendor,id,name}, prompt, history, workspaceRoot, tools: [{name,description,inputSchema}],
     *   executeTool(name, args) -> MCP-shaped result, memberPersona, systemRules, cancellationToken,
     *   requestConfiguration, onTrace(item) }
     */
    async run(options) {
      const { label, ...runtimeModel } = await deps.resolveModel(options.model);
      const configuration = options.requestConfiguration || {};
      if (configuration.reasoningEffort) runtimeModel.reasoningEffort = configuration.reasoningEffort;
      if (Number.isInteger(configuration.maxOutputTokens) && configuration.maxOutputTokens > 0) runtimeModel.maxOutputTokens = configuration.maxOutputTokens;
      const root = options.workspaceRoot;
      const definitions = [];
      const executors = new Map();
      for (const tool of options.tools || []) {
        if (!tool?.name || executors.has(tool.name)) continue;
        definitions.push({ name: tool.name, description: tool.description ?? '', inputSchema: tool.inputSchema ?? { type: 'object' }, ...(String(tool.name).startsWith('ext__') ? { contextCategory: 'mcp' } : {}) });
        executors.set(tool.name, async args => collabToolResultText(await options.executeTool(tool.name, args && typeof args === 'object' ? args : {})));
      }
      // Chat 的 skill 工具（只读：列出已启用的 Skill，按名字读 SKILL.md），协作成员同样可用。
      try {
        const skill = deps.prepareSkillTool?.(root, log);
        if (skill?.definition?.name && !executors.has(skill.definition.name)) {
          definitions.push(skill.definition);
          executors.set(skill.definition.name, skill.execute);
        }
      } catch (error) { log('skill tool unavailable: ' + (error?.message || error)); }
      let agentsInstructions;
      try { agentsInstructions = deps.buildAgentsInstructions?.(root, options.systemRules || '') || undefined; }
      catch (error) { log('AGENTS.md unavailable: ' + (error?.message || error)); }
      let hooks;
      try { hooks = deps.loadHookConfig?.(root); } catch (error) { log('hooks unavailable: ' + (error?.message || error)); }
      const hookEvents = (hooks?.events || []).filter(event => event === 'beforeToolUse' || event === 'afterToolUse');
      const result = await deps.runtime.runAgent({
        ...runtimeModel,
        prompt: options.prompt,
        history: Array.isArray(options.history) ? options.history : [],
        workspaceRoot: root,
        workspaceRoots: [root],
        allowedTools: definitions.map(tool => tool.name),
        externalTools: definitions,
        // 所有工具都走协作执行器，agent-host 不再用自己的工作区工具绕过租约和写入范围。
        externalToolsOnly: true,
        // rules-ws-persona: 人设按入口选择——协作用规则中心「人设」页给协作选的人设，员工单独指定的优先；没选则保留代码层行为契约。
        persona: options.persona || '',
        memberPersona: options.memberPersona || '',
        systemRules: options.systemRules || '',
        modeInstructions: COLLAB_MODE_INSTRUCTIONS,
        ...(agentsInstructions ? { agentsInstructions } : {}),
        hookEvents,
        // 子智能体会在同一租约下并行发起工具调用，协作回执按顺序记账，先不开放。
        subagents: false
      }, options.onTrace, undefined, {
        cancellationToken: options.cancellationToken,
        background: true,
        customToolExecutors: executors,
        ...(hookEvents.length ? { onHook: (event, payload) => deps.runHook?.(hooks, event, payload, root) } : {})
      });
      return { ...(result && typeof result === 'object' ? result : {}), modelLabel: label };
    }
  };
}
