// collab-on-chat-engine: 协作成员与协作对话复用 Chat 的 agent-host 引擎（runtime.runAgent）。
// 共用的是代码层：行为契约、工具目录与延迟加载、Skill 工具、工具钩子、AGENTS.md、上下文压缩、换模型交接、子代理与多模态图片。
// 不共用的是配置层：人设与规则来自成员/协作对话自己的设定和岗位规则（persona / memberPersona / systemRules），
// 不读 Chat 规则中心的人设；工具一律交回协作执行器，租约、写入范围、对话权限确认、回执都照旧。

import crypto from 'node:crypto';

function clip(text, max) {
  const value = String(text ?? '');
  return value.length <= max ? value : value.slice(0, max) + `…[${value.length - max} chars omitted]`;
}

function extractResultImages(result) {
  const out = [];
  if (!result || typeof result !== 'object') return out;
  if (Array.isArray(result.images)) {
    for (const img of result.images) {
      if (img && typeof img.data === 'string' && img.data) {
        out.push({ mimeType: String(img.mimeType || 'image/png'), data: img.data.replace(/^data:[^,]+,/, '') });
      }
    }
  }
  if (Array.isArray(result.content)) {
    for (const part of result.content) {
      if (!part || typeof part !== 'object') continue;
      if (part.type === 'image' && typeof part.data === 'string' && part.data) {
        out.push({ mimeType: String(part.mimeType || 'image/png'), data: part.data.replace(/^data:[^,]+,/, '') });
      } else if (part.type === 'image_url' && typeof part.image_url?.url === 'string' && part.image_url.url.startsWith('data:image/')) {
        const m = part.image_url.url.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
        if (m) out.push({ mimeType: m[1], data: m[2] });
      }
    }
  }
  return out;
}

// 协作分发器返回 MCP 形状 { content, structuredContent, isError }；agent-host 外部工具支持 { text, isError, images? }。
export function collabToolResultText(result, { forwardImages = false } = {}) {
  if (result == null) return { text: '(no output)', isError: false };
  const extractedImages = extractResultImages(result);
  if (typeof result.text === 'string' && !Array.isArray(result.content)) {
    return {
      text: result.text || '(no output)',
      isError: result.isError === true,
      ...(forwardImages && extractedImages.length ? { images: extractedImages } : {})
    };
  }
  const parts = Array.isArray(result.content) ? result.content.filter(part => part && part.type === 'text' && typeof part.text === 'string').map(part => part.text) : [];
  let text = parts.join('\n');
  if (!text && result.structuredContent !== undefined) text = JSON.stringify(result.structuredContent);
  if (extractedImages.length && !forwardImages) {
    text += `${text ? '\n' : ''}[${extractedImages.length} image(s) returned; images are not forwarded to collaboration members]`;
  } else if (extractedImages.length && forwardImages && !text) {
    text = `[Returned ${extractedImages.length} image(s)]`;
  }
  if (!text) text = result.isError ? '(tool failed without details)' : '(no output)';
  return {
    text,
    isError: result.isError === true,
    ...(forwardImages && extractedImages.length ? { images: extractedImages } : {})
  };
}

export function collabToolSummary(result, max = 400) {
  return clip(collabToolResultText(result).text.replace(/\s+/g, ' ').trim(), max);
}

const COLLAB_MODE_INSTRUCTIONS = [
  'Collaboration task execution: follow your member profile and role rules in the system prompt over generic defaults.',
  'Operate strictly inside your assigned execution directory and write scope; every tool call is enforced by the collaboration executor (lease, role, write scope, confirmations)—a rejected call did not run.',
  'Deliver the exact output format requested by the task, backed by real tool evidence; never claim tests or checks passed unless a tool result in this run shows it.'
].join('\n');

/**
 * deps: { runtime, output, resolveModel(ref) -> runtime params, prepareSkillTool(root, log),
 *         buildAgentsInstructions(root, dedupeAgainst), loadHookConfig(root), runHook(config, event, payload, root) }
 */
export function createCollabAgentEngine(deps) {
  const log = line => { try { deps.output?.appendLine('[collab-engine] ' + line); } catch {} };
  return {
    available() { return Boolean(deps.runtime && typeof deps.runtime.runAgent === 'function' && typeof deps.resolveModel === 'function'); },
    async resolveModel(ref, modelConfig) { return deps.resolveModel(ref, modelConfig); },
    async runBeforeSubmitHook(root, prompt) {
      if (!root || typeof deps.loadHookConfig !== 'function' || typeof deps.runHook !== 'function') return { decision: 'allow' };
      try {
        const cfg = deps.loadHookConfig(root);
        if (!cfg?.events?.includes?.('beforeSubmitPrompt')) return { decision: 'allow' };
        return await deps.runHook(cfg, 'beforeSubmitPrompt', { prompt, workspace: root }, root);
      } catch (error) {
        log('beforeSubmitPrompt hook failed: ' + (error?.message || error));
        return { decision: 'allow' };
      }
    },
    async runStopHook(root, status) {
      if (!root || typeof deps.loadHookConfig !== 'function' || typeof deps.runHook !== 'function') return;
      try {
        const cfg = deps.loadHookConfig(root);
        if (!cfg?.events?.includes?.('stop')) return;
        await deps.runHook(cfg, 'stop', { status, workspace: root }, root);
      } catch (error) {
        log('stop hook failed: ' + (error?.message || error));
      }
    },
    /**
     * options: { model: {vendor,id,name}, prompt, images, history, workspaceRoot, workspaceRoots,
     *   tools: [{name,description,inputSchema}], executeTool(name, args) -> MCP-shaped result,
     *   persona, memberPersona, systemRules, modeInstructions, subagentParams, contextCompaction,
     *   contextCheckpoint, compactOnly, tokenOpt, deferTools, checkpoint, onCheckpoint,
     *   forwardImages, isYieldRequested, cancellationToken, requestConfiguration, onTrace(item) }
     */
    async run(options) {
      const configuration = options.requestConfiguration || {};
      const { label, ...runtimeModel } = await deps.resolveModel(options.model, configuration);
      if (configuration.reasoningEffort && !runtimeModel.reasoningEffort && runtimeModel.thinking !== 'disabled') {
        const rawEff = String(configuration.reasoningEffort).trim();
        if (rawEff === 'disabled' || rawEff === 'off' || rawEff === 't:off') {
          runtimeModel.thinking = 'disabled';
          runtimeModel.reasoningEffort = void 0;
        } else if (rawEff && !rawEff.startsWith('t:')) {
          runtimeModel.reasoningEffort = rawEff;
        }
      }
      if (Number.isInteger(configuration.maxOutputTokens) && configuration.maxOutputTokens > 0) runtimeModel.maxOutputTokens = configuration.maxOutputTokens;
      // Only the project root may supply local skills, AGENTS.md or hooks.
      // A runtime-only target satisfies runAgent's directory contract, not trust.
      const root = options.workspaceRoot;
      const runtimeRoot = root ?? options.runtimeRoot;
      const sameRootPath = (a, b) => process.platform === 'win32'
        ? String(a).replace(/[\\/]+$/, '').toLowerCase() === String(b).replace(/[\\/]+$/, '').toLowerCase()
        : String(a).replace(/[\\/]+$/, '') === String(b).replace(/[\\/]+$/, '');
      const rawRoots = Array.isArray(options.workspaceRoots) && options.workspaceRoots.length ? options.workspaceRoots : (runtimeRoot ? [runtimeRoot] : []);
      const roots = [];
      const pushRoot = (candidate) => {
        if (typeof candidate !== 'string' || !candidate.trim()) return;
        if (!roots.some((existing) => sameRootPath(existing, candidate))) roots.push(candidate);
      };
      if (runtimeRoot) pushRoot(runtimeRoot);
      for (const candidate of rawRoots) pushRoot(candidate);
      if (roots.length > 40) roots.length = 40;
      const forwardImages = options.forwardImages === true;
      const definitions = [];
      const executors = new Map();
      for (const tool of options.tools || []) {
        if (!tool?.name || executors.has(tool.name)) continue;
        definitions.push({
          name: tool.name,
          description: tool.description ?? '',
          inputSchema: tool.inputSchema ?? { type: 'object' },
          ...(String(tool.name).startsWith('ext__') || tool.contextCategory === 'mcp' ? { contextCategory: 'mcp' } : {})
        });
        executors.set(tool.name, async (args, token) => collabToolResultText(await options.executeTool(tool.name, args && typeof args === 'object' ? args : {}, token), { forwardImages }));
      }
      // Chat 的 skill 工具（只读：列出已启用的 Skill，按名字读 SKILL.md），协作成员同样可用。
      if (options.enableSkillTool !== false) {
        try {
          const skill = deps.prepareSkillTool?.(root, log);
          if (skill?.definition?.name && !executors.has(skill.definition.name)) {
            definitions.push(skill.definition);
            executors.set(skill.definition.name, skill.execute);
          }
        } catch (error) { log('skill tool unavailable: ' + (error?.message || error)); }
      }
      let agentsInstructions = options.agentsInstructions;
      if (agentsInstructions === undefined && root) {
        try { agentsInstructions = deps.buildAgentsInstructions?.(root, [options.systemRules, options.modeInstructions].filter(Boolean).join('\n\n')) || undefined; }
        catch (error) { log('AGENTS.md unavailable: ' + (error?.message || error)); }
      }
      let hooks;
      try { if (root) hooks = deps.loadHookConfig?.(root); } catch (error) { log('hooks unavailable: ' + (error?.message || error)); }
      const hookEvents = (hooks?.events || []).filter(event => event === 'beforeToolUse' || event === 'afterToolUse' || event === 'stop' /* loop-hardening-20261204:collabstop */);
      const subagentBlock = options.subagentParams && typeof options.subagentParams === 'object'
        ? options.subagentParams
        : { subagents: false };
      const allowedTools = definitions.map(tool => tool.name);
      const approveTools = [];
      for (const profile of subagentBlock.subagentProfiles || []) {
        if (profile.kind !== 'tool' || executors.has(profile.name)) continue;
        const decision = deps.modelToolPermission?.(profile.name, options.chatTaskOwnerId);
        if (!['ask', 'allow', 'own'].includes(decision)) continue;
        allowedTools.push(profile.name);
        if (decision === 'ask') approveTools.push(profile.name);
      }
      const isDutyModel = runtimeModel.dutyModel === true || runtimeModel.providerKey === 'oc-duty' || options.model?.vendor === 'oc-duty' || String(options.model?.id || '').includes('oc-duty:');
      const effectiveCompaction = isDutyModel
        ? { auto: false }
        : (options.contextCompaction && typeof options.contextCompaction === 'object' ? options.contextCompaction : runtimeModel.contextCompaction);
      const isDutyLoopback = isDutyModel && runtimeModel.providerKey === 'oc-duty' && /^http:\/\/127\.0\.0\.1:\d+\/v1\/?$/.test(String(runtimeModel.baseUrl || ''));
      let dutyTurnEntry = null;
      if (isDutyLoopback) {
        const provided = options.dutyLiveEntry && typeof options.dutyLiveEntry === 'object' ? options.dutyLiveEntry : null;
        const routeId = String(provided?.routeId || '').trim() || crypto.randomUUID();
        const agentName = String(runtimeModel.model || provided?.agentName || '').trim();
        dutyTurnEntry = provided ? {
          ...provided,
          routeId,
          agentName,
          chatSessionKey: String(provided.chatSessionKey || options.chatSessionKey || options.chatTaskOwnerId || ''),
          isCancelled: typeof provided.isCancelled === 'function' ? provided.isCancelled : () => Boolean(options.cancellationToken?.isCancellationRequested),
          onCancel: typeof provided.onCancel === 'function' ? provided.onCancel : (notify) => options.cancellationToken?.onCancellationRequested?.(notify)
        } : {
          routeId,
          agentName,
          usageLabel: String(options.usageLabel || '协作任务'),
          chatTaskOwnerId: String(options.chatTaskOwnerId || ''),
          chatSessionKey: String(options.chatSessionKey || options.chatTaskOwnerId || ''),
          isCancelled: () => Boolean(options.cancellationToken?.isCancellationRequested),
          onCancel: (notify) => options.cancellationToken?.onCancellationRequested?.(notify),
          isSteerRequested: () => Boolean(options.isYieldRequested?.())
        };
        (globalThis.__ocDutyChatTurns ??= new Map()).set(routeId, dutyTurnEntry);
      }
      let result;
      try {
      result = await deps.runtime.runAgent({
        ...runtimeModel,
        ...(dutyTurnEntry ? {
          extraBody: {
            ...(runtimeModel.extraBody && typeof runtimeModel.extraBody === 'object' ? runtimeModel.extraBody : {}),
            oc_duty_turn: dutyTurnEntry.routeId
          }
        } : {}),
        dutyModel: isDutyModel,
        prompt: options.prompt,
        ...(Array.isArray(options.images) && options.images.length ? { images: options.images } : {}),
        history: Array.isArray(options.history) ? options.history : [],
        workspaceRoot: runtimeRoot,
        workspaceRoots: roots,
        ...(!root && runtimeRoot ? { writeRoots: [], skipProjectHandoff: true } : {}),
        allowedTools, approveTools,
        externalTools: definitions,
        // 所有工具都走协作执行器，agent-host 不再用自己的工作区工具绕过租约、写入范围和对话权限。
        externalToolsOnly: true,
        persona: options.persona || '',
        ...(options.personaUserPrefix ? { personaUserPrefix: options.personaUserPrefix } : {}),
        ...(options.personaUserSuffix ? { personaUserSuffix: options.personaUserSuffix } : {}),
        ...(options.personaRawSystem === true ? { personaRawSystem: true } : {}),
        ...(options.stPreset ? { stPreset: options.stPreset } : {}),
        memberPersona: options.memberPersona || '',
        systemRules: options.systemRules || '',
        modeInstructions: typeof options.modeInstructions === 'string' && options.modeInstructions ? options.modeInstructions : COLLAB_MODE_INSTRUCTIONS,
        ...(agentsInstructions ? { agentsInstructions } : {}),
        ...(effectiveCompaction && typeof effectiveCompaction === 'object' ? { contextCompaction: effectiveCompaction } : {}),
        ...(!isDutyModel && options.contextCheckpoint && typeof options.contextCheckpoint === 'object' ? { contextCheckpoint: options.contextCheckpoint } : {}),
        ...(options.compactOnly === true ? { compactOnly: true } : {}),
        ...(options.tokenOpt && typeof options.tokenOpt === 'object' ? { tokenOpt: options.tokenOpt } : {}),
        ...(typeof options.deferTools === 'boolean' ? { deferTools: options.deferTools } : {}),
        ...(options.checkpoint && typeof options.checkpoint === 'object' ? { checkpoint: options.checkpoint } : {}),
        hookEvents,
        ...subagentBlock
      }, options.onTrace, options.onCheckpoint, {
        cancellationToken: options.cancellationToken,
        background: true,
        ...(typeof options.isYieldRequested === 'function' ? { isYieldRequested: options.isYieldRequested } : {}),
        customToolExecutors: executors,
        ...(options.chatTaskOwnerId ? { chatTaskOwnerId: options.chatTaskOwnerId } : {}),
        ...(hookEvents.length ? { onHook: (event, payload) => deps.runHook?.(hooks, event, payload, root) } : {})
      });
      } finally {
        if (dutyTurnEntry) {
          try { globalThis.__ocDutyChatTurns?.delete(dutyTurnEntry.routeId); } catch {}
        }
      }
      return { ...(result && typeof result === 'object' ? result : {}), modelLabel: label };
    }
  };
}
