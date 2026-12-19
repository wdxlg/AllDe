// Commands cross the workbench/extension boundary. Only invalidate the session that changed.
const listeners = new Set();
let subscription;
export function createGoalChip(container, commands, registry, hoverService) {
  if (!subscription) subscription = registry.registerCommand('allde.chat.goalChanged', (_, resource) => {
    for (const listener of listeners) listener(resource);
  });
  const doc = container.ownerDocument;
  const chip = doc.createElement('span');
  chip.className = 'allde-chat-goal';
  chip.hidden = true;
  chip.setAttribute('role', 'group');
  chip.setAttribute('aria-label', '目标');
  const style = doc.createElement('style');
  style.textContent = `
    .allde-chat-goal[hidden] { display:none !important }
    .allde-chat-goal { display:inline-flex; flex:none; align-items:center; gap:3px; height:22px;
      color:var(--vscode-foreground); white-space:nowrap; font-size:12px; cursor:default }
    .allde-chat-goal > .codicon { font-size:15px; color:var(--vscode-icon-foreground,currentColor) }
    .allde-chat-goal > button.codicon-close { display:grid; place-items:center; width:16px; height:16px;
      padding:0; border:0; border-radius:var(--vscode-cornerRadius-small,4px); font-size:13px;
      background:transparent; color:inherit; cursor:pointer; opacity:0; pointer-events:none }
    .allde-chat-goal:is(:hover,:focus-within) > button.codicon-close { opacity:1; pointer-events:auto }
    .allde-chat-goal > button.codicon-close:hover { background:var(--vscode-toolbar-hoverBackground) }
    .allde-chat-goal > button.codicon-close:focus-visible { outline:1px solid var(--vscode-focusBorder) }
    @media (hover:none) { .allde-chat-goal > button.codicon-close { opacity:1; pointer-events:auto } }
  `;
  const icon = doc.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'codicon codicon-close';
  close.setAttribute('aria-label', '关闭目标模式');
  chip.append(style, icon, '目标', close);
  container.prepend(chip);
  let id, hover, serial = 0;
  function show(state) {
    hover?.dispose();
    hover = undefined;
    chip.removeAttribute('title');
    chip.removeAttribute('aria-description');
    chip.hidden = !state;
    if (!state) return;
    const glyph = { paused: 'debug-pause', completed: 'check', blocked: 'circle-slash' }[state.status] || 'target';
    icon.className = `codicon codicon-${glyph}`;
    if (!state.objective) return;
    chip.setAttribute('aria-description', state.objective);
    // Render model text literally, preserving line breaks and never interpreting links or commands.
    const content = doc.createElement('div');
    content.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;max-width:min(360px,70vw);line-height:1.5';
    content.textContent = state.objective;
    hover = hoverService?.setupDelayedHover?.(chip, { content });
    if (!hover) chip.title = state.objective;
  }
  async function refresh(resource = id) {
    if (!id || id !== resource) return;
    const version = ++serial;
    const state = await commands.executeCommand('allde.chat.goalStatus', { sessionResource: id }).catch(() => undefined);
    if (version !== serial || id !== resource) return;
    show(state);
  }
  close.onmousedown = event => { event.preventDefault(); event.stopPropagation(); };
  close.onclick = event => {
    event.preventDefault();
    event.stopPropagation();
    if (id && !chip.hidden) void commands.executeCommand('allde.chat.closeGoal', { sessionResource: id }).catch(console.error);
  };
  listeners.add(refresh);
  return {
    bind(resource) {
      if (id === resource) return;
      id = resource;
      serial++;
      show(undefined);
      void refresh(resource);
    },
    dispose() {
      id = undefined;
      serial++;
      listeners.delete(refresh);
      hover?.dispose();
      chip.remove();
      if (!listeners.size) { subscription?.dispose(); subscription = undefined; }
    }
  };
}
