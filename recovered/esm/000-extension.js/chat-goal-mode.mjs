// User opt-in and durable state belong to the native chat resource, never the last focused widget.
const statuses = new Set(['active', 'paused', 'blocked', 'completed']);
const storageKey = resource => `allde.chat.goal.v1:${resource}`;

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
  const enabled = id => ['active', 'blocked'].includes(read(id)?.status);
  const describe = id => {
    const state = read(id);
    if (!state) return;
    // Legacy turns may only have the user's opening request. It is not an AI-authored goal.
    const objective = String(state.objective || '').trim();
    const origin = objective ? '' : String(state.origin || '').split('<allde_attached_context>')[0].trim();
    return { status: state.status, objective, origin, pending: !objective && running.has(id) };
  };
  const notify = id => { void api.commands.executeCommand('allde.chat.goalChanged', id).then(undefined, () => {}); };
  function save(id, state) {
    current.set(id, state);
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
    if (!id || typeof id !== 'string' || closing.has(id) || running.has(id) || enabled(id)) return;
    const state = read(id);
    // Only the agent supplies the objective. Selecting the mode again resumes a paused goal.
    return save(id, state?.status === 'paused' ? { ...state, status: 'active' }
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
  return { enabled, begin(id, prompt, token) {
    if (!enabled(id) || token.isCancellationRequested) return;
    if (running.has(id)) throw new Error('本对话正在推进目标，请先停止当前执行。');
    const source = new api.CancellationTokenSource();
    const listener = token.onCancellationRequested(() => source.cancel());
    const state = read(id);
    const run = { source };
    running.set(id, run);
    const initial = { ...state, status: 'active', started: true, origin: state.origin || String(prompt || '').trim().slice(0, 8000) };
    void save(id, initial);
    return {
      token: source.token,
      get input() { return { ...read(id), enabled: true }; },
      trace(data) {
        if (running.get(id) !== run || source.token.isCancellationRequested || !statuses.has(data?.status) || data.detail === 'continue') return;
        const previous = read(id);
        const objective = typeof data.objective === 'string' ? data.objective.trim().slice(0, 4000) : '';
        const next = { ...previous, objective: objective || previous.objective, status: data.status, reason: String(data.reason || '').slice(0, 1500) };
        void save(id, next);
      },
      async release() {
        listener.dispose();
        if (running.get(id) === run) {
          running.delete(id);
          if (token.isCancellationRequested && !globalThis.__ocUpdatingShutdown && !globalThis.__ocSourceUpdateDraining && read(id)?.status === 'active') {
            void save(id, { ...read(id), status: 'paused', reason: '用户已停止执行。' });
          } else if (!read(id)?.objective) notify(id);
        }
        source.dispose();
        await writes.get(id);
      }
    };
  } };
}
