// User opt-in and durable state belong to the native chat resource, never the last focused widget.
const labels = { active: '已开启', paused: '已暂停', blocked: '待补充', completed: '已完成' };
const storageKey = resource => `allde.chat.goal.v1:${resource}`;
const brief = (text, n = 100) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, n);

export function installChatGoals(context, api) {
  const running = new Map();
  const current = new Map();
  const writes = new Map();
  const read = id => {
    if (!id || typeof id !== 'string') return;
    if (!current.has(id)) {
      const saved = context.workspaceState.get(storageKey(id));
      if (saved && Object.hasOwn(labels, saved.status)) current.set(id, saved);
    }
    return current.get(id);
  };
  const enabled = id => ['active', 'blocked'].includes(read(id)?.status);
  const describe = id => {
    const state = read(id);
    if (!state) return;
    const label = state.status === 'active' && running.has(id) ? '推进中' : labels[state.status];
    return { label, status: state.status, objective: brief(state.objective, 180), reason: brief(state.reason, 150) };
  };
  const notify = id => { void api.commands.executeCommand('allde.chat.goalChanged', id).then(undefined, () => {}); };
  function save(id, state) {
    current.set(id, state);
    notify(id);
    // Trace events are synchronous. Serialize writes so an old revision cannot win over pause/clear.
    const p = (writes.get(id) || Promise.resolve()).then(() => context.workspaceState.update(storageKey(id), state))
      .catch(() => { void api.window.showWarningMessage('未能持久保存对话目标，本窗口中仍然有效。'); });
    writes.set(id, p);
    void p.then(() => { if (writes.get(id) === p) writes.delete(id); });
    return p;
  }
  function detach(id) {
    const run = running.get(id);
    running.delete(id);
    run?.source.cancel();
  }
  async function manage(id) {
    if (!id || typeof id !== 'string') return api.window.showWarningMessage('请先打开要设置目标的对话。');
    const state = read(id);
    if (!state) {
      await save(id, { status: 'active', objective: '', origin: '', reason: '' });
      void api.window.showInformationMessage('已为本对话开启目标模式。发送目标，或让 AI 根据前文整理目标并开始执行。');
      return;
    }
    const active = enabled(id);
    const choices = [
      { id: 'view', label: '$(target) 查看目标和最近依据', detail: brief(state.objective || '下一条消息将用于设定目标。', 240) },
      active ? { id: 'pause', label: '$(debug-pause) 暂停目标', description: '停止当前推进，保留目标' }
        : { id: 'resume', label: '$(debug-start) 恢复目标', description: '从下一次发送开始推进' },
      { id: 'edit', label: '$(edit) 编辑目标和完成条件', description: '应用后从下一条消息开始' },
      { id: 'new', label: '$(add) 用下一条消息设置新目标' },
      { id: 'clear', label: '$(close) 关闭并移除本对话目标' }
    ];
    const pick = await api.window.showQuickPick(choices, {
      title: `本对话的目标 · ${describe(id).label}`, placeHolder: brief(state.reason) || '也可以在对话中直接告诉 AI 怎样调整目标'
    });
    if (!pick) return;
    if (pick.id === 'view') {
      const fresh = read(id);
      if (fresh) await api.window.showInformationMessage('本对话的目标', { modal: true, detail: [fresh.objective || '等待你描述目标', fresh.reason, fresh.origin && fresh.origin !== fresh.objective ? `原始要求：${fresh.origin}` : ''].filter(Boolean).join('\n\n') });
      return;
    }
    let next;
    if (pick.id === 'edit') {
      const value = await api.window.showInputBox({ title: '编辑本对话目标', prompt: '填写完整目标和完成条件。保存将停止当前推进，下一次发送时生效。', value: state.objective,
        validateInput: s => !s.trim() || s.length > 4000 ? '请填写 1–4000 字的目标' : undefined });
      if (!value?.trim()) return;
      next = { status: 'active', objective: value.trim(), origin: value.trim(), reason: '由你手动编辑' };
    } else if (pick.id === 'pause') next = { ...read(id), status: 'paused', reason: '由你暂停' };
    else if (pick.id === 'resume') next = { ...state, status: 'active' };
    else if (pick.id === 'new') next = { status: 'active', objective: '', origin: '', reason: '' };
    if (pick.id !== 'pause' && state !== read(id)) return api.window.showWarningMessage('目标已经更新，请重新打开目标菜单。');
    if (!read(id)) return;
    detach(id);
    await save(id, next);
  }
  context.subscriptions.push(
    api.commands.registerCommand('allde.chat.manageGoal', args => manage(args?.sessionResource)),
    api.commands.registerCommand('allde.chat.goalStatus', args => describe(args?.sessionResource)),
    { dispose() { for (const id of running.keys()) detach(id); } }
  );
  // A restored widget can be bound before the extension's commands become available.
  notify(undefined);
  return { enabled, begin(id, prompt, token, stream) {
    if (!enabled(id) || token.isCancellationRequested) return;
    if (running.has(id)) throw new Error('本对话正在推进目标，请先停止当前执行。');
    const source = new api.CancellationTokenSource();
    const listener = token.onCancellationRequested(() => source.cancel());
    const state = read(id);
    const run = { source };
    running.set(id, run);
    const initial = { ...state, status: 'active', origin: state.origin || String(prompt || '').trim().slice(0, 8000) };
    void save(id, initial);
    try { stream.progress(initial.objective ? `目标：${brief(initial.objective)}` : '目标模式：正在根据对话整理目标和完成条件'); } catch { /* closed view */ }
    return {
      token: source.token,
      get input() { return { ...read(id), enabled: true }; },
      trace(data) {
        if (running.get(id) !== run || source.token.isCancellationRequested || !data || !Object.hasOwn(labels, data.status)) return;
        if (data.detail === 'continue') {
          stream.progress(`目标尚未验收，继续推进 · 第 ${data.passes} 次衔接`);
          return;
        }
        const next = { ...read(id), objective: String(data.objective || '').slice(0, 4000), status: data.status, reason: String(data.reason || '').slice(0, 1500) };
        void save(id, next);
        stream.progress(next.status === 'active' ? `目标已更新：${brief(next.objective)}` : `目标${labels[next.status]}：${brief(next.reason)}`);
      },
      async release() {
        listener.dispose();
        if (running.get(id) === run) {
          running.delete(id);
          if (token.isCancellationRequested && read(id)?.status === 'active') {
            void save(id, { ...read(id), status: 'paused', reason: '执行已停止，可从目标菜单恢复。' });
          } else notify(id);
        }
        source.dispose();
        await writes.get(id);
      }
    };
  } };
}
