// Commands cross the workbench/extension boundary. Only invalidate the session that changed.
const listeners = new Set();
let subscription;
export function createGoalChip(container, commands, registry) {
  if (!subscription) subscription = registry.registerCommand('allde.chat.goalChanged', (_, resource) => {
    for (const listener of listeners) listener(resource);
  });
  const chip = container.ownerDocument.createElement('button');
  chip.className = 'allde-chat-goal';
  chip.type = 'button';
  chip.style.cssText = 'display:none;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:clamp(76px,14vw,182px);height:22px;padding:0 7px;border:1px solid var(--vscode-contrastBorder,transparent);border-radius:11px;background:var(--vscode-badge-background);color:var(--vscode-badge-foreground);font:inherit;font-size:11px;line-height:18px';
  container.prepend(chip);
  let id, serial = 0;
  async function refresh(resource = id) {
    if (!id || id !== resource) return;
    const version = ++serial;
    const state = await commands.executeCommand('allde.chat.goalStatus', { sessionResource: id }).catch(() => undefined);
    if (version !== serial || id !== resource) return;
    chip.style.display = state ? 'inline-block' : 'none';
    if (!state) return;
    chip.textContent = `◎ 目标 · ${state.label}${state.objective ? '  ' + state.objective : ''}`;
    chip.title = [state.objective || '直接在对话中描述目标', state.reason, '点击管理本对话目标'].filter(Boolean).join('\n');
    chip.setAttribute('aria-label', `管理目标：${state.label} ${state.objective || ''}`);
  }
  chip.onclick = event => {
    event.stopPropagation();
    if (id) void commands.executeCommand('allde.chat.manageGoal', { sessionResource: id }).catch(console.error);
  };
  listeners.add(refresh);
  return {
    bind(resource) {
      if (id === resource) return;
      id = resource;
      serial++;
      chip.style.display = 'none';
      chip.textContent = chip.title = '';
      void refresh(resource);
    },
    dispose() {
      id = undefined;
      serial++;
      listeners.delete(refresh);
      chip.remove();
      if (!listeners.size) { subscription?.dispose(); subscription = undefined; }
    }
  };
}
