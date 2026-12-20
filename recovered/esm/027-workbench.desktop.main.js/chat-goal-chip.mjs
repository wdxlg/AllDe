// Commands cross the workbench/extension boundary. Only invalidate the session that changed.
const listeners = new Set();
let subscription;

export function formatGoalChipPresentation(state) {
  if (!state) return null;
  const status = state.status;
  const objective = String(state.objective || '').trim();
  const origin = String(state.origin || '').trim();
  const reason = String(state.reason || '').trim();
  const glyph = { paused: 'debug-pause', completed: 'check', blocked: 'circle-slash' }[status] || 'target';

  let label = '目标';
  if (status === 'paused') label = '目标·已暂停';
  else if (status === 'blocked') label = '目标·待确认';
  else if (status === 'completed') label = '目标·已完成';
  else if (!objective) label = state.pending ? '目标·整理中' : '目标·待定';

  const statusHeader = {
    active: objective ? '状态：进行中（未达全部标准前将持续推进）' : (state.pending ? '状态：AI 正在整理并设定目标…' : '状态：尚未写入正式目标（下一轮将由 AI 设定）'),
    paused: '状态：已暂停（发送新消息会自动恢复推进，也可点击恢复）',
    blocked: '状态：等待你的确认或补充条件',
    completed: '状态：已完成全部目标并验收'
  }[status] || '状态：进行中';

  const bodyLines = [statusHeader];
  if (objective) bodyLines.push(`目标：${objective}`);
  else if (origin) bodyLines.push(`原始要求：${origin}`);
  if (reason) bodyLines.push(`${status === 'completed' ? '验收依据' : status === 'blocked' ? '受阻原因' : '说明'}：${reason}`);

  return {
    glyph,
    label,
    resumable: status === 'paused',
    tooltip: bodyLines.join('\n\n')
  };
}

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
    .allde-chat-goal { display:inline-flex; flex:none; align-items:center; gap:4px; height:22px; padding:0 4px;
      border-radius:var(--ad-radius-s,6px); color:var(--vscode-foreground); white-space:nowrap; font-size:12px;
      cursor:default; transition:background 80ms ease-out }
    .allde-chat-goal[data-resumable="1"] { cursor:pointer }
    .allde-chat-goal[data-resumable="1"]:hover { background:var(--vscode-toolbar-hoverBackground) }
    .allde-chat-goal > .codicon { font-size:14px; color:var(--vscode-icon-foreground,currentColor) }
    .allde-chat-goal > button.codicon-close { display:grid; place-items:center; width:16px; height:16px;
      padding:0; border:0; border-radius:var(--ad-radius-s,6px); font-size:13px;
      background:transparent; color:inherit; cursor:pointer; opacity:0; pointer-events:none;
      transition:opacity 80ms ease-out, background 80ms ease-out }
    .allde-chat-goal:is(:hover,:focus-within) > button.codicon-close { opacity:1; pointer-events:auto }
    .allde-chat-goal > button.codicon-close:hover { background:var(--vscode-toolbar-hoverBackground) }
    .allde-chat-goal > button.codicon-close:focus-visible { outline:1px solid var(--ad-line-hover,rgba(255,255,255,0.18)) }
    @media (hover:none) { .allde-chat-goal > button.codicon-close { opacity:1; pointer-events:auto } }
  `;
  const icon = doc.createElement('span');
  icon.setAttribute('aria-hidden', 'true');
  const labelEl = doc.createElement('span');
  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'codicon codicon-close';
  close.setAttribute('aria-label', '关闭目标模式');
  chip.append(style, icon, labelEl, close);
  container.prepend(chip);
  let id, serial = 0, currentStatus = '';
  const content = doc.createElement('div');
  content.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;max-width:min(380px,70vw);max-height:50vh;overflow:auto;line-height:1.5';
  // Keep a single live hover per widget. A late goal update must not detach a pending hover.
  const hover = hoverService?.setupDelayedHover?.(chip, () => ({
    content, appearance: { showPointer: false, compact: true }, persistence: { hideOnHover: false }
  }));
  function show(state) {
    const view = formatGoalChipPresentation(state);
    chip.hidden = !view;
    currentStatus = state?.status || '';
    if (!view) {
      content.textContent = '';
      labelEl.textContent = '';
      chip.removeAttribute('data-resumable');
      chip.removeAttribute('title');
      chip.removeAttribute('aria-description');
      return;
    }
    icon.className = `codicon codicon-${view.glyph}`;
    if (labelEl.textContent !== view.label) labelEl.textContent = view.label;
    if (view.resumable) chip.setAttribute('data-resumable', '1');
    else chip.removeAttribute('data-resumable');
    if (content.textContent !== view.tooltip) content.textContent = view.tooltip;
    chip.setAttribute('aria-description', view.tooltip);
    if (!hover) chip.title = view.tooltip;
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
  chip.onclick = event => {
    if (event.target === close || close.contains(event.target)) return;
    if (id && !chip.hidden && currentStatus === 'paused') {
      event.preventDefault();
      event.stopPropagation();
      void commands.executeCommand('allde.chat.enableGoal', { sessionResource: id }).catch(console.error);
    }
  };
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
      chip.onmouseenter = chip.onfocusin = chip.onclick = null;
      content.textContent = '';
      hover?.dispose();
      chip.remove();
      if (!listeners.size) { subscription?.dispose(); subscription = undefined; }
    }
  };
}
