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
  let id, serial = 0;
  const content = doc.createElement('div');
  content.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;max-width:min(360px,70vw);max-height:50vh;overflow:auto;line-height:1.5';
  // Keep a single live hover per widget. A late goal update must not detach a pending hover.
  const hover = hoverService?.setupDelayedHover?.(chip, () => ({
    content, appearance: { showPointer: false, compact: true }, persistence: { hideOnHover: false }
  }));
  function show(state) {
    chip.hidden = !state;
    if (!state) {
      content.textContent = '';
      chip.removeAttribute('title');
      chip.removeAttribute('aria-description');
      return;
    }
    const glyph = { paused: 'debug-pause', completed: 'check', blocked: 'circle-slash' }[state.status] || 'target';
    icon.className = `codicon codicon-${glyph}`;
    const empty = state.pending ? 'AI 正在整理目标' : 'AI 尚未设定目标';
    const text = state.objective || (state.origin ? `${empty}\n\n原始要求：${state.origin}` : empty);
    if (content.textContent !== text) content.textContent = text;
    chip.setAttribute('aria-description', text);
    if (!hover) chip.title = text;
  }
  async function refresh(resource = id) {
    if (!id || id !== resource) return;
    const version = ++serial;
    let state;
    try { state = await commands.executeCommand('allde.chat.goalStatus', { sessionResource: id }); }
    catch { return; } // A transient extension restart is not a close event.
    if (version !== serial || id !== resource) return;
    show(state);
  }
  chip.onmouseenter = chip.onfocusin = () => { void refresh(); };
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
      chip.onmouseenter = chip.onfocusin = null;
      content.textContent = '';
      hover?.dispose();
      chip.remove();
      if (!listeners.size) { subscription?.dispose(); subscription = undefined; }
    }
  };
}
