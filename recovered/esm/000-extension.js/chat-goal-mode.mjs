// User opt-in and durable state belong to the native chat resource, never the last focused widget.
const statuses = new Set(['active', 'paused', 'blocked', 'completed']);
const storageKey = resource => `allde.chat.goal.v1:${resource}`;

function stripAttachedContext(prompt) {
  return String(prompt ?? '')
    .split('<allde_attached_context>')[0]
    .replace(/<(?:memory_delta|workspace_tasks|background_jobs|project_rules|hook_context|tools_changed)>[\s\S]*?<\/(?:memory_delta|workspace_tasks|background_jobs|project_rules|hook_context|tools_changed)>/g, ' ')
    .trim();
}

// Detect explicit user instructions asking the AI to set/define/enable a session goal even when
// the user did not manually toggle "+ -> 目标模式" beforehand.
export function hasExplicitGoalSetIntent(prompt) {
  const clean = stripAttachedContext(prompt);
  if (!clean || clean.length > 2000) return false;
  if (/^(?:什么是|介绍一下|解释一下)目标模式/.test(clean)) return false;
  return /(?:开启|打开|启用|进入)目标模式|(?:把|将)?(?:你的|当前|本(?:次|轮|对话|会话))?(?:总)?目标(?:模式)?(?:就|先)?(?:设为|设成|定为|改成|设置为|设定为|立为)|(?:先|帮我|给我|请)?(?:正式)?(?:定|设|设置|设定|立|改|修改|更新)(?:一下|好|一?个)?(?:你的|当前|本(?:次|对话|会话)|项目|唯一)?(?:总)?目标(?:吧|呀|啊|[：:，,。！!\s]|$)/.test(clean);
}

// Detect prompts that ONLY ask to set, check, or confirm the goal without starting code execution yet
// (e.g. "那你先定目标" / "先把目标设好，等我确认再开始").
export function isGoalSetupOnlyPrompt(prompt) {
  const clean = stripAttachedContext(prompt);
  if (!clean || clean.length > 240) return false;
  if (/(?:等|待|经)(?:我|你)?[^\n。！？!?]{0,12}(?:确认|同意|指示|命令|通知|看完)(?:之?后)?再/.test(clean)) {
    return /(?:目标|goal)/i.test(clean);
  }
  if (/(?:然后|接着|再|并|立即|马上|直接)(?:开始|继续|动手|开发|执行|写|做|修|清理)/.test(clean)) return false;
  return /^(?:那|好[的吧]?[，,\s]*)?(?:你)?(?:先)+[^\n。！？!?]{0,24}(?:定|设|设置|设定|确认)(?:一下|好|一?个)?(?:你的|当前|本(?:次|对话)|总)?目标[吧呀啊。！!？?\s]*$/i.test(clean) ||
    /(?:只|仅)(?:先)?(?:定|设|设置|设定)(?:一下)?目标|(?:定|设|设置|设定)(?:好)?目标后(?:先)?(?:停下|别动|不要动|等我)/.test(clean);
}

export function installChatGoals(context, api) {
  const running = new Map();
  const closing = new Set();
  const current = new Map();
  const writes = new Map();
  const read = id => {
    if (!id || typeof id !== 'string') return;
    if (!current.has(id)) {
      const saved = context.workspaceState.get(storageKey(id));
      if (saved && statuses.has(saved.status)) current.set(id, saved);
    }
    return current.get(id);
  };
  // Any non-completed goal attached to this session stays engaged when the user sends a new turn.
  const enabled = id => ['active', 'blocked', 'paused'].includes(read(id)?.status);
  const describe = id => {
    const state = read(id);
    if (!state) return;
    // Legacy turns may only have the user's opening request. It is not an AI-authored goal.
    const objective = String(state.objective || '').trim();
    const origin = objective ? '' : stripAttachedContext(state.origin || '');
    return {
      status: state.status,
      objective,
      origin,
      reason: String(state.reason || '').trim(),
      pending: !objective && running.has(id) && state.status === 'active'
    };
  };
  const notify = id => { void api.commands.executeCommand('allde.chat.goalChanged', id).then(undefined, () => {}); };
  function save(id, state) {
    if (state === undefined) current.delete(id);
    else current.set(id, state);
    notify(id);
    // Trace events are synchronous. Serialize writes so an old revision cannot win over pause/clear.
    const p = (writes.get(id) || Promise.resolve()).then(() => context.workspaceState.update(storageKey(id), state))
      .catch(error => console.warn('[chat-goal] 保存目标状态失败', error));
    writes.set(id, p);
    void p.then(() => { if (writes.get(id) === p) writes.delete(id); });
    return p;
  }
  function detach(id) {
    const run = running.get(id);
    running.delete(id);
    run?.source.cancel();
  }
  function enable(id) {
    if (!id || typeof id !== 'string' || closing.has(id)) return;
    const state = read(id);
    if (state?.status === 'active' && running.has(id)) return;
    // Selecting Goal Mode on a paused/blocked/completed goal resumes it while keeping its objective.
    return save(id, state && (state.objective || state.origin)
      ? { ...state, status: 'active', reason: state.status === 'paused' ? '' : (state.reason || '') }
      : { status: 'active', objective: '', origin: '', reason: '', started: false });
  }
  async function closeGoal(id) {
    const state = read(id);
    if (!state || closing.has(id)) return;
    const run = running.get(id);
    closing.add(id);
    try {
      // Existing records predate the started flag. An empty, newly enabled mode is disposable.
      if (run || state.started || state.origin || state.objective || state.status !== 'active') {
        const choice = await api.window.showWarningMessage('关闭目标模式？', {
          modal: true,
          detail: run ? '将停止当前执行并移除此对话的目标。' : '将移除此对话的目标。'
        }, '关闭');
        if (choice !== '关闭') return;
        // The dialog can outlive the request. Never cancel a replacement run.
        if (running.has(id) && running.get(id) !== run) return;
        if (!run && read(id) !== state) return;
      }
      detach(id);
      await save(id, undefined);
    } finally {
      closing.delete(id);
    }
  }
  context.subscriptions.push(
    api.commands.registerCommand('allde.chat.enableGoal', args => enable(args?.sessionResource)),
    api.commands.registerCommand('allde.chat.closeGoal', args => closeGoal(args?.sessionResource)),
    api.commands.registerCommand('allde.chat.goalStatus', args => describe(args?.sessionResource)),
    { dispose() { for (const id of running.keys()) detach(id); } }
  );
  // A restored widget can be bound before the extension's commands become available.
  notify(undefined);
  return {
    enabled,
    read,
    begin(id, prompt, token) {
      if (!id || typeof id !== 'string' || closing.has(id) || token.isCancellationRequested) return;
      const cleanPrompt = stripAttachedContext(prompt);
      const explicitSet = hasExplicitGoalSetIntent(cleanPrompt);
      const setupOnly = isGoalSetupOnlyPrompt(cleanPrompt);
      // If a previous turn on the same chat is still winding down (e.g. cancelled/steered right before
      // sending "继续"), supersede its stale lease instead of failing the new turn.
      const prevRun = running.get(id);
      if (prevRun) {
        if (prevRun.outerToken?.isCancellationRequested || prevRun.source.token.isCancellationRequested) {
          detach(id);
        } else {
          detach(id);
        }
      }
      let state = read(id);
      const shouldEngageNow = Boolean(
        explicitSet ||
        (state && (state.status === 'active' || state.status === 'blocked' || state.status === 'paused'))
      );
      const source = new api.CancellationTokenSource();
      const listener = token.onCancellationRequested(() => source.cancel());
      const run = { source, outerToken: token, engaged: shouldEngageNow };
      running.set(id, run);
      if (shouldEngageNow) {
        const initial = {
          status: 'active',
          objective: state?.objective || '',
          origin: state?.origin || cleanPrompt.slice(0, 8000),
          reason: state?.status === 'paused' ? '' : (state?.reason || ''),
          started: true
        };
        state = initial;
        void save(id, initial);
      }
      return {
        token: source.token,
        get engaged() { return run.engaged; },
        get input() {
          const latest = read(id);
          const isActive = Boolean(run.engaged && latest && ['active', 'blocked'].includes(latest.status));
          return {
            enabled: isActive,
            available: true,
            status: latest?.status || 'off',
            origin: latest?.origin || cleanPrompt.slice(0, 8000),
            objective: latest?.objective || '',
            reason: latest?.reason || '',
            routeSet: Boolean((isActive && !(latest?.objective || '').trim()) || explicitSet),
            setupOnly
          };
        },
        trace(data) {
          if (running.get(id) !== run || source.token.isCancellationRequested || !statuses.has(data?.status) || data.detail === 'continue') return;
          const previous = read(id);
          const prevObjective = String(previous?.objective || '').trim();
          const prevStatus = previous?.status;
          const objective = typeof data.objective === 'string' ? data.objective.trim().slice(0, 8000) : '';
          const finalObjective = objective || prevObjective;
          run.engaged = true;
          const next = {
            ...(previous || {}),
            started: true,
            origin: previous?.origin || cleanPrompt.slice(0, 8000),
            objective: finalObjective,
            status: data.status,
            reason: String(data.reason || '').slice(0, 4000)
          };
          void save(id, next);
          return {
            changed: finalObjective !== prevObjective || data.status !== prevStatus,
            objectiveChanged: Boolean(objective && objective !== prevObjective),
            previousObjective: prevObjective,
            previousStatus: prevStatus,
            state: next
          };
        },
        async release() {
          listener.dispose();
          if (running.get(id) === run) {
            running.delete(id);
            const latest = read(id);
            if (latest && token.isCancellationRequested && !globalThis.__ocUpdatingShutdown && !globalThis.__ocSourceUpdateDraining && latest.status === 'active') {
              void save(id, { ...latest, status: 'paused', reason: '用户已停止当前轮次；发送新消息将自动继续推进目标。' });
            } else if (latest && !latest.objective) {
              notify(id);
            }
          }
          source.dispose();
          await writes.get(id);
        }
      };
    }
  };
}
