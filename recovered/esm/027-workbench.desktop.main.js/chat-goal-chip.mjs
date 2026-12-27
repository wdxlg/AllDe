// Commands cross the workbench/extension boundary. Only invalidate the session that changed.
const STYLE_ID = 'allde-chat-goal-style';
const SVG_NS = 'http://www.w3.org/2000/svg';
const listeners = new Set();
let subscription;

const GOAL_CHIP_CSS = `
.allde-chat-goal[hidden],.allde-chat-goal .is-hidden,.allde-goal-details .is-hidden{display:none!important}
.allde-chat-goal{display:inline-flex;flex:none;align-items:center;gap:5px;height:22px;padding:0 5px;margin:0 2px 0 0;border-radius:var(--ad-radius-s,6px);color:var(--vscode-descriptionForeground);white-space:nowrap;font-size:12px;line-height:22px;font-variant-numeric:tabular-nums;user-select:none;cursor:pointer;transition:background 80ms ease-out,color 80ms ease-out}
.allde-chat-goal:hover{background:var(--vscode-toolbar-hoverBackground);color:var(--vscode-foreground)}
.allde-chat-goal:focus{outline:none}
.allde-chat-goal:focus-visible{outline:1px solid var(--ad-line-hover,rgba(255,255,255,0.18));outline-offset:-1px}
.allde-chat-goal.tone-active{color:var(--vscode-foreground)}
.allde-chat-goal.tone-warn .agc-icon,.allde-chat-goal.tone-warn .agc-label{color:var(--vscode-editorWarning-foreground,#cca700)}
.allde-chat-goal.tone-ok .agc-icon{color:var(--vscode-charts-green,#3fb950)}
.allde-chat-goal .agc-icon{font-size:13px;flex:none;color:var(--vscode-icon-foreground,currentColor)}
.allde-chat-goal .agc-vis{display:inline-flex;align-items:center}
.allde-chat-goal .agc-vis:empty{display:none}
.allde-chat-goal .agc-meter{display:block;width:22px;height:4px;flex:none;overflow:visible}
.allde-chat-goal .agc-label{max-width:132px;overflow:hidden;text-overflow:ellipsis}
.allde-chat-goal > button.codicon-close{display:grid;place-items:center;width:16px;height:16px;padding:0;border:0;border-radius:var(--ad-radius-s,6px);font-size:13px;background:transparent;color:inherit;cursor:pointer;opacity:0;pointer-events:none;transition:opacity 80ms ease-out,background 80ms ease-out}
.allde-chat-goal:is(:hover,:focus-within) > button.codicon-close{opacity:1;pointer-events:auto}
.allde-chat-goal > button.codicon-close:hover{background:var(--vscode-toolbar-hoverBackground)}
.allde-chat-goal > button.codicon-close:focus-visible{outline:1px solid var(--ad-line-hover,rgba(255,255,255,0.18))}
@media (hover:none){.allde-chat-goal > button.codicon-close{opacity:1;pointer-events:auto}}
.allde-chat-goal .ag-track,.allde-goal-details .ag-track{stroke:color-mix(in srgb,var(--vscode-foreground) 16%,transparent)}
.allde-chat-goal .ag-fill,.allde-goal-details .ag-fill{stroke:var(--vscode-charts-blue,#58a6ff)}
.allde-chat-goal .ag-fill.ok,.allde-goal-details .ag-fill.ok{stroke:var(--vscode-charts-green,#3fb950)}
.allde-chat-goal .ag-fill.warn,.allde-goal-details .ag-fill.warn{stroke:var(--vscode-editorWarning-foreground,#cca700)}
.monaco-hover.workbench-hover.allde-goal-menu{background:var(--vscode-menu-background,var(--vscode-editorWidget-background))!important;color:var(--vscode-menu-foreground,var(--vscode-foreground));border:1px solid var(--vscode-menu-border,var(--vscode-editorWidget-border,color-mix(in srgb,var(--vscode-foreground) 12%,transparent)))!important;outline:none!important;border-radius:var(--ad-radius-m,8px)!important;box-shadow:var(--vscode-shadow-lg,0 6px 18px var(--vscode-widget-shadow))!important;overflow:hidden}
.monaco-hover.allde-goal-menu .monaco-scrollable-element{display:flex;flex-direction:column;max-height:100%}
.monaco-hover.allde-goal-menu .monaco-scrollable-element>.scrollbar{display:none!important}
.monaco-hover.allde-goal-menu .monaco-hover-content{display:flex!important;flex-direction:column!important;overflow:hidden!important;padding-right:0!important}
.monaco-hover.allde-goal-menu .hover-row,.monaco-hover.allde-goal-menu .hover-row .hover-contents{display:flex!important;flex-direction:column!important;flex:1 1 auto;min-height:0;max-height:100%;overflow:hidden;padding:0!important}
.monaco-workbench .monaco-hover.allde-goal-menu:focus,.monaco-workbench .monaco-hover.allde-goal-menu:focus-within,.monaco-workbench .monaco-hover.allde-goal-menu:focus-visible{outline:none!important}
.allde-goal-details{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;max-height:min(72vh,560px);overflow:hidden;box-sizing:border-box;width:min(384px,calc(100vw - 32px));max-width:100%;padding:6px;font:12.5px/1.45 var(--vscode-font-family,inherit);color:var(--vscode-menu-foreground,var(--vscode-foreground));white-space:normal}
.allde-goal-details .agd-body{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin}
.allde-goal-details .agd-body:focus{outline:none}
.allde-goal-details .agd-top{display:flex;flex:none;align-items:center;gap:6px;padding:3px 4px 6px 8px}
.allde-goal-details .agd-top-icon{font-size:14px;flex:none;color:var(--vscode-charts-blue,#58a6ff)}
.allde-goal-details .agd-top-icon.ok{color:var(--vscode-charts-green,#3fb950)}
.allde-goal-details .agd-top-icon.warn{color:var(--vscode-editorWarning-foreground,#cca700)}
.allde-goal-details .agd-title{font-size:13px;font-weight:600;color:var(--vscode-foreground)}
.allde-goal-details .agd-badge{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:999px;font-size:11px;font-weight:500;background:color-mix(in srgb,var(--vscode-charts-blue,#58a6ff) 14%,transparent);color:var(--vscode-charts-blue,#58a6ff)}
.allde-goal-details .agd-badge.ok{background:color-mix(in srgb,var(--vscode-charts-green,#3fb950) 15%,transparent);color:var(--vscode-charts-green,#3fb950)}
.allde-goal-details .agd-badge.warn{background:color-mix(in srgb,var(--vscode-editorWarning-foreground,#cca700) 16%,transparent);color:var(--vscode-editorWarning-foreground,#cca700)}
.allde-goal-details .agd-spacer{flex:1;min-width:4px}
.allde-goal-details .agd-pill-btn{display:inline-flex;align-items:center;gap:3px;height:22px;padding:0 8px;border:1px solid color-mix(in srgb,var(--vscode-foreground) 14%,transparent);border-radius:var(--ad-radius-s,6px);background:color-mix(in srgb,var(--vscode-foreground) 6%,transparent);color:var(--vscode-foreground);font-size:11.5px;cursor:pointer}
.allde-goal-details .agd-pill-btn:hover{background:var(--vscode-toolbar-hoverBackground)}
.allde-goal-details .agd-pill-btn:focus-visible,.allde-goal-details .agd-act:focus-visible{outline:1px solid var(--ad-line-hover,rgba(255,255,255,0.18));outline-offset:-1px}
.allde-goal-details .agd-act{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:var(--ad-radius-s,6px);cursor:pointer;color:var(--vscode-descriptionForeground);font-size:13px}
.allde-goal-details .agd-act:hover{color:var(--vscode-foreground);background:var(--vscode-toolbar-hoverBackground)}
.allde-goal-details .agd-goal{display:flex;flex:none;flex-direction:column;gap:5px;padding:2px 8px 8px}
.allde-goal-details .agd-subhead{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--vscode-descriptionForeground)}
.allde-goal-details .agd-sublabel{font-weight:600;letter-spacing:.02em;color:var(--vscode-descriptionForeground)}
.allde-goal-details .agd-objective{color:var(--vscode-foreground);line-height:1.5;overflow-wrap:anywhere;white-space:pre-wrap}
.allde-goal-details .agd-objective.is-muted{color:var(--vscode-descriptionForeground)}
.allde-goal-details .agd-reason{padding:5px 8px;border-radius:var(--ad-radius-s,6px);background:color-mix(in srgb,var(--vscode-foreground) 6%,transparent);border-left:2px solid var(--vscode-descriptionForeground);font-size:11.5px;line-height:1.45;color:var(--vscode-descriptionForeground);overflow-wrap:anywhere;white-space:pre-wrap}
.allde-goal-details .agd-reason.warn{border-left-color:var(--vscode-editorWarning-foreground,#cca700)}
.allde-goal-details .agd-reason.ok{border-left-color:var(--vscode-charts-green,#3fb950)}
.allde-goal-details .agd-task{display:flex;flex-direction:column;flex:none;gap:6px;border-top:1px solid var(--vscode-menu-separatorBackground,color-mix(in srgb,var(--vscode-foreground) 12%,transparent));padding:8px 4px 2px}
.allde-goal-details .agd-task-head{display:flex;flex:none;align-items:center;gap:6px;padding:0 4px}
.allde-goal-details .agd-task-icon{font-size:13px;color:var(--vscode-descriptionForeground);flex:none}
.allde-goal-details .agd-task-title{flex:1;min-width:0;font-size:12px;font-weight:600;color:var(--vscode-foreground);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.allde-goal-details .agd-task-count{flex:none;font-size:11.5px;font-variant-numeric:tabular-nums;color:var(--vscode-descriptionForeground)}
.allde-goal-details .agd-task-count.ok{color:var(--vscode-charts-green,#3fb950);font-weight:600}
.allde-goal-details .agd-task-count.warn{color:var(--vscode-editorWarning-foreground,#cca700);font-weight:600}
.allde-goal-details .agd-meter-wrap{flex:none;padding:0 4px}
.allde-goal-details .agd-meter{display:block;width:100%;height:4px;overflow:visible}
.allde-goal-details .agd-steps{display:flex;flex-direction:column;gap:1px}
.allde-goal-details .agd-step{display:grid;grid-template-columns:15px minmax(0,1fr);column-gap:7px;align-items:start;padding:5px 6px;border-radius:var(--ad-radius-s,6px)}
.allde-goal-details .agd-step:hover{background:var(--vscode-list-hoverBackground,var(--vscode-toolbar-hoverBackground))}
.allde-goal-details .agd-step.is-active{background:color-mix(in srgb,var(--vscode-charts-blue,#58a6ff) 9%,transparent)}
.allde-goal-details .agd-step-ic{font-size:13px;line-height:18px;flex:none}
.allde-goal-details .agd-step.is-done .agd-step-ic{color:var(--vscode-charts-green,#3fb950)}
.allde-goal-details .agd-step.is-active .agd-step-ic{color:var(--vscode-charts-blue,#58a6ff)}
.allde-goal-details .agd-step.is-pending .agd-step-ic{color:color-mix(in srgb,var(--vscode-foreground) 38%,transparent)}
.allde-goal-details .agd-step-text{min-width:0;font-size:12px;line-height:1.45;color:var(--vscode-foreground);overflow-wrap:anywhere;white-space:normal}
.allde-goal-details .agd-step.is-done .agd-step-text{opacity:.76}
.allde-goal-details .agd-step.is-active .agd-step-text{font-weight:500}
.allde-goal-details .agd-step.is-pending .agd-step-text{color:color-mix(in srgb,var(--vscode-foreground) 86%,transparent)}
.allde-goal-details .agd-empty{padding:4px 6px 6px;font-size:11.5px;color:var(--vscode-descriptionForeground)}
@container chat-sec-bar (max-width: 520px){
  .allde-chat-goal .agc-label{max-width:84px}
}
@container chat-sec-bar (max-width: 460px){
  .allde-chat-goal{padding:0 4px;gap:4px}
  .allde-chat-goal .agc-vis{display:none}
}
@container chat-sec-bar (max-width: 360px){
  .allde-chat-goal{padding:0;width:22px;justify-content:center;gap:0}
  .allde-chat-goal .agc-icon{font-size:14px}
  .allde-chat-goal .agc-label,.allde-chat-goal .agc-vis,.allde-chat-goal > button.codicon-close{display:none!important}
}
`;

function ensureGoalStyle(doc) {
  if (!doc) return;
  let style = doc.getElementById?.(STYLE_ID);
  if (!style) {
    style = doc.createElement('style');
    style.id = STYLE_ID;
    (doc.head || doc.documentElement || doc.body)?.appendChild(style);
  }
  if (style.textContent !== GOAL_CHIP_CSS) style.textContent = GOAL_CHIP_CSS;
}

function el(doc, tag, cls, text) {
  const node = doc.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null && text !== '') node.textContent = String(text);
  return node;
}

function meter(doc, ratio, tone, cls, w = 100, h = 4) {
  if (!doc?.createElementNS) return null;
  const pct = Math.max(0, Math.min(1, Number(ratio) || 0));
  const node = doc.createElementNS(SVG_NS, 'svg');
  node.setAttribute('class', cls);
  node.setAttribute('viewBox', `0 0 ${w} ${h}`);
  node.setAttribute('preserveAspectRatio', 'none');
  node.setAttribute('aria-hidden', 'true');
  const pad = h / 2;
  const y = h / 2;
  const track = doc.createElementNS(SVG_NS, 'line');
  track.setAttribute('x1', String(pad));
  track.setAttribute('x2', String(w - pad));
  track.setAttribute('y1', String(y));
  track.setAttribute('y2', String(y));
  track.setAttribute('stroke-width', String(h));
  track.setAttribute('stroke-linecap', 'round');
  track.setAttribute('class', 'ag-track');
  node.appendChild(track);
  if (pct > 0) {
    const fill = doc.createElementNS(SVG_NS, 'line');
    fill.setAttribute('x1', String(pad));
    fill.setAttribute('x2', String(pad + Math.max(0.001, (w - 2 * pad) * pct)));
    fill.setAttribute('y1', String(y));
    fill.setAttribute('y2', String(y));
    fill.setAttribute('stroke-width', String(h));
    fill.setAttribute('stroke-linecap', 'round');
    fill.setAttribute('class', ('ag-fill ' + (tone === 'ok' || tone === 'warn' ? tone : '')).trim());
    node.appendChild(fill);
  }
  return node;
}

function normalizeDisplaySteps(rawSteps) {
  if (!Array.isArray(rawSteps)) return [];
  const out = [];
  for (let i = 0; i < rawSteps.length && out.length < 64; i++) {
    const raw = rawSteps[i];
    if (!raw || typeof raw !== 'object') continue;
    const title = String(raw.title ?? raw.step ?? '').replace(/\s+/g, ' ').trim();
    if (!title) continue;
    const status = raw.status === 'completed' || raw.status === 'in_progress' ? raw.status : 'pending';
    out.push({ id: String(raw.id || `step-${out.length + 1}`), title, status });
  }
  return out;
}

export function formatGoalChipPresentation(state) {
  if (!state) return null;
  const status = state.status;
  const objective = String(state.objective || '').trim();
  const origin = String(state.origin || '').trim();
  const reason = String(state.reason || '').trim();
  const steps = normalizeDisplaySteps(state.steps);
  const completedSteps = steps.filter(s => s.status === 'completed').length;
  const totalSteps = steps.length;
  const allStepsCompleted = totalSteps > 0 && completedSteps === totalSteps;
  const unverifiedAllDone = status !== 'completed' && allStepsCompleted;
  const stepCountTag = totalSteps > 0 ? (unverifiedAllDone ? ' · 待验收' : ` ${completedSteps}/${totalSteps}`) : '';
  const glyph = { paused: 'debug-pause', completed: 'check', blocked: 'circle-slash' }[status] || 'target';
  const tone = status === 'completed' ? 'ok' : (status === 'paused' || status === 'blocked' ? 'warn' : 'active');

  let baseLabel = '目标';
  if (status === 'paused') baseLabel = '目标·已暂停';
  else if (status === 'blocked') baseLabel = '目标·待确认';
  else if (status === 'completed') baseLabel = '目标·已完成';
  else if (!objective) baseLabel = state.pending ? '目标·整理中' : '目标·待定';
  const label = !objective && status === 'active' && !totalSteps ? baseLabel : `${baseLabel}${stepCountTag}`;

  const statusBadge = {
    active: objective ? '进行中' : (state.pending ? '整理中' : '待定'),
    paused: '已暂停',
    blocked: '待确认',
    completed: '已完成'
  }[status] || '进行中';

  const statusSubtitle = {
    active: objective ? '未达全部标准前将持续推进' : (state.pending ? 'AI 正在整理目标与整体任务…' : '下一轮将自动设定目标与整体任务'),
    paused: '发消息将自动恢复推进',
    blocked: '等待确认或补充条件',
    completed: '全部目标已达成并验收'
  }[status] || '';

  const reasonLabel = status === 'completed' ? '验收依据' : status === 'blocked' ? '受阻原因' : status === 'paused' ? '暂停说明' : '说明';
  const taskTitle = String(state.taskTitle || '').trim() || '整体任务';
  const ratio = totalSteps > 0 ? (unverifiedAllDone ? 0.9 : completedSteps / totalSteps) : null;

  const bodyLines = [`状态：${statusBadge}${statusSubtitle ? `（${statusSubtitle}）` : ''}`];
  if (objective) bodyLines.push(`目标：${objective}`);
  else if (origin) bodyLines.push(`原始要求：${origin}`);
  if (reason && (status !== 'active' || !objective)) bodyLines.push(`${reasonLabel}：${reason}`);
  if (totalSteps > 0) {
    const stepLines = steps.map((s, idx) => `${idx + 1}. [${s.status === 'completed' ? '✓' : s.status === 'in_progress' ? '进行中' : '待办'}] ${s.title}`);
    const progressLabel = unverifiedAllDone ? `${completedSteps}/${totalSteps}，总目标尚未验收` : `${completedSteps}/${totalSteps}`;
    bodyLines.push(`${taskTitle}（${progressLabel}）：\n${stepLines.join('\n')}`);
  }

  return {
    status,
    glyph,
    tone,
    label,
    statusBadge,
    statusSubtitle,
    objective,
    origin,
    reason,
    reasonLabel,
    taskTitle,
    steps,
    completedSteps,
    totalSteps,
    ratio,
    unverifiedAllDone,
    pending: Boolean(state.pending),
    resumable: status === 'paused',
    tooltip: bodyLines.join('\n\n')
  };
}

function iconAction(doc, cls, label, onActivate) {
  const node = el(doc, 'span', cls);
  node.setAttribute('role', 'button');
  node.setAttribute('tabindex', '0');
  node.setAttribute('aria-label', label);
  node.title = label;
  const fire = event => {
    event.preventDefault();
    event.stopPropagation();
    onActivate();
  };
  node.addEventListener('click', fire);
  node.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') fire(event);
  });
  return node;
}

export function renderGoalHoverDetails(doc, box, view, actions = {}) {
  while (box.firstChild) box.removeChild(box.firstChild);
  if (!view) return;
  const toneCls = view.tone === 'ok' || view.tone === 'warn' ? ` ${view.tone}` : '';

  // 1. Header bar
  const top = el(doc, 'div', 'agd-top');
  top.appendChild(el(doc, 'span', `agd-top-icon codicon codicon-${view.glyph}${toneCls}`));
  top.appendChild(el(doc, 'span', 'agd-title', '目标模式'));
  top.appendChild(el(doc, 'span', `agd-badge${toneCls}`, view.statusBadge));
  top.appendChild(el(doc, 'span', 'agd-spacer'));
  if (view.resumable && typeof actions.resume === 'function') {
    const resumeBtn = iconAction(doc, 'agd-pill-btn', '恢复目标推进', actions.resume);
    resumeBtn.appendChild(el(doc, 'span', 'codicon codicon-play'));
    resumeBtn.appendChild(el(doc, 'span', '', '恢复'));
    top.appendChild(resumeBtn);
  }
  if (typeof actions.removeGoal === 'function') {
    top.appendChild(iconAction(doc, 'agd-act codicon codicon-trash', '关闭目标模式', actions.removeGoal));
  }
  if (typeof actions.hidePopup === 'function') {
    top.appendChild(iconAction(doc, 'agd-act codicon codicon-close', '收起详情', actions.hidePopup));
  }
  box.appendChild(top);

  const body = el(doc, 'div', 'agd-body');
  body.tabIndex = 0;
  body.addEventListener('wheel', event => {
    if (body.scrollHeight > body.clientHeight + 1) event.stopPropagation();
  }, { passive: true });
  box.appendChild(body);

  // 2. Goal section (目标)
  const goalSec = el(doc, 'div', 'agd-goal');
  const subhead = el(doc, 'div', 'agd-subhead');
  subhead.appendChild(el(doc, 'span', 'agd-sublabel', view.objective ? '总目标' : (view.origin ? '原始要求' : '总目标')));
  if (view.statusSubtitle) subhead.appendChild(el(doc, 'span', '', view.statusSubtitle));
  goalSec.appendChild(subhead);

  const goalText = view.objective || view.origin || (view.pending ? 'AI 正在根据当前对话整理正式目标与验收标准…' : '发送消息后将由 AI 自动写入目标与整体任务。');
  goalSec.appendChild(el(doc, 'div', `agd-objective${view.objective ? '' : ' is-muted'}`, goalText));

  if (view.reason && (view.status === 'blocked' || view.status === 'paused' || view.status === 'completed')) {
    goalSec.appendChild(el(doc, 'div', `agd-reason${toneCls}`, `${view.reasonLabel}：${view.reason}`));
  }
  body.appendChild(goalSec);

  // 3. Overall Task section right beneath Goal (整体任务)
  const taskSec = el(doc, 'div', 'agd-task');
  const taskHead = el(doc, 'div', 'agd-task-head');
  taskHead.appendChild(el(doc, 'span', 'agd-task-icon codicon codicon-checklist'));
  taskHead.appendChild(el(doc, 'span', 'agd-task-title', view.taskTitle || '整体任务'));
  if (view.totalSteps > 0) {
    const allDone = view.status === 'completed' && view.completedSteps === view.totalSteps;
    const countCls = allDone ? ' ok' : (view.unverifiedAllDone ? ' warn' : '');
    const countText = view.unverifiedAllDone
      ? `${view.completedSteps} / ${view.totalSteps} · 未验收`
      : `${view.completedSteps} / ${view.totalSteps}`;
    taskHead.appendChild(el(doc, 'span', `agd-task-count${countCls}`, countText));
  }
  taskSec.appendChild(taskHead);

  if (view.totalSteps > 0) {
    const meterTone = view.status === 'completed' ? 'ok' : (view.unverifiedAllDone ? 'warn' : view.tone);
    const barSvg = meter(doc, view.ratio, meterTone, 'agd-meter', 320, 4);
    if (barSvg) {
      const wrap = el(doc, 'div', 'agd-meter-wrap');
      wrap.appendChild(barSvg);
      taskSec.appendChild(wrap);
    }
    if (view.unverifiedAllDone) {
      taskSec.appendChild(el(doc, 'div', 'agd-reason warn', '所有步骤均已勾选，但总目标尚未验收完成；继续对话时将要求校正未完成项或正式验收。'));
    }
    const list = el(doc, 'div', 'agd-steps');
    view.steps.forEach((step, idx) => {
      const stateCls = step.status === 'completed' ? 'is-done' : step.status === 'in_progress' ? 'is-active' : 'is-pending';
      const iconCls = step.status === 'completed'
        ? 'codicon-pass-filled'
        : step.status === 'in_progress'
          ? 'codicon-play-circle'
          : 'codicon-circle-large-outline';
      const row = el(doc, 'div', `agd-step ${stateCls}`);
      row.setAttribute('data-step-status', step.status);
      row.appendChild(el(doc, 'span', `agd-step-ic codicon ${iconCls}`));
      row.appendChild(el(doc, 'span', 'agd-step-text', `${idx + 1}. ${step.title}`));
      list.appendChild(row);
    });
    taskSec.appendChild(list);
  } else {
    taskSec.appendChild(el(doc, 'div', 'agd-empty', view.pending ? '正在生成整体任务步骤…' : 'AI 将在推进过程中建立并随时调整整体任务步骤'));
  }
  body.appendChild(taskSec);
}

export function createGoalChip(container, commands, registry, hoverService) {
  if (!subscription) subscription = registry.registerCommand('allde.chat.goalChanged', (_, resource) => {
    for (const listener of listeners) listener(resource);
  });
  const doc = container.ownerDocument;
  ensureGoalStyle(doc);

  const chip = el(doc, 'span', 'allde-chat-goal');
  chip.hidden = true;
  chip.setAttribute('role', 'button');
  chip.setAttribute('tabindex', '0');
  chip.setAttribute('aria-label', '目标');

  const icon = el(doc, 'span', 'agc-icon codicon');
  icon.setAttribute('aria-hidden', 'true');
  const visHost = el(doc, 'span', 'agc-vis');
  const labelEl = el(doc, 'span', 'agc-label');
  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'codicon codicon-close';
  close.setAttribute('aria-label', '关闭目标模式');
  chip.append(icon, visHost, labelEl, close);
  container.prepend(chip);

  let id;
  let serial = 0;
  let currentView = null;
  let detailsEl = null;
  let pinnedEl = null;

  const hoverOptions = {
    id: 'allde.goalChip',
    additionalClasses: ['allde-goal-menu'],
    appearance: { showPointer: false, compact: true },
    persistence: { hideOnHover: false },
    trapFocus: true
  };

  function fillDetails(box, includeClosePopup = false) {
    const prevBody = box.querySelector?.('.agd-body');
    const prevScroll = prevBody ? prevBody.scrollTop : 0;
    renderGoalHoverDetails(doc, box, currentView, {
      resume: () => {
        if (id) void commands.executeCommand('allde.chat.enableGoal', { sessionResource: id }).catch(console.error);
      },
      removeGoal: () => {
        try { hoverService?.hideHover?.(true); } catch {}
        if (id) void commands.executeCommand('allde.chat.closeGoal', { sessionResource: id }).catch(console.error);
      },
      ...(includeClosePopup ? { hidePopup: () => { pinnedEl = null; try { hoverService?.hideHover?.(true); } catch {} } } : {})
    });
    const nextBody = box.querySelector?.('.agd-body');
    if (nextBody && prevScroll) nextBody.scrollTop = prevScroll;
  }

  function buildHoverDetails(includeClosePopup = false) {
    if (!currentView) return undefined;
    const box = el(doc, 'div', 'allde-goal-details');
    detailsEl = box;
    fillDetails(box, includeClosePopup);
    return box;
  }

  function syncDetails() {
    const activeBox = pinnedEl?.isConnected ? pinnedEl : (detailsEl?.isConnected ? detailsEl : null);
    if (!activeBox) return;
    if (!currentView) {
      pinnedEl = null;
      detailsEl = null;
      try { hoverService?.hideHover?.(true); } catch {}
      return;
    }
    fillDetails(activeBox, activeBox === pinnedEl);
  }

  const hover = hoverService?.setupDelayedHover?.(chip, () => ({
    ...hoverOptions,
    content: buildHoverDetails(false) ?? ''
  }));

  function show(state) {
    const view = formatGoalChipPresentation(state);
    currentView = view;
    chip.hidden = !view;
    chip.classList.remove('tone-active', 'tone-warn', 'tone-ok');
    while (visHost.firstChild) visHost.removeChild(visHost.firstChild);
    if (!view) {
      labelEl.textContent = '';
      chip.removeAttribute('data-resumable');
      chip.removeAttribute('title');
      chip.removeAttribute('aria-description');
      syncDetails();
      return;
    }
    chip.classList.add(`tone-${view.tone}`);
    icon.className = `agc-icon codicon codicon-${view.glyph}`;
    if (view.totalSteps > 0 && view.ratio !== null) {
      const meterTone = view.status === 'completed' ? 'ok' : (view.unverifiedAllDone ? 'warn' : view.tone);
      const m = meter(doc, view.ratio, meterTone, 'agc-meter', 22, 4);
      if (m) visHost.appendChild(m);
    }
    if (labelEl.textContent !== view.label) labelEl.textContent = view.label;
    if (view.resumable) chip.setAttribute('data-resumable', '1');
    else chip.removeAttribute('data-resumable');
    chip.setAttribute('aria-label', view.label);
    chip.setAttribute('aria-description', view.tooltip);
    if (!hover) chip.title = view.tooltip;
    syncDetails();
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

  let openAtDown = false;
  const onPointerDown = event => {
    if (event.target === close || close.contains?.(event.target)) return;
    openAtDown = Boolean(pinnedEl?.isConnected);
  };
  chip.addEventListener?.('pointerdown', onPointerDown, true);

  chip.onmouseenter = chip.onfocusin = () => { void refresh(); };
  chip.onclick = event => {
    if (event.target === close || close.contains?.(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    if (openAtDown) {
      openAtDown = false;
      pinnedEl = null;
      try { hoverService?.hideHover?.(true); } catch {}
      return;
    }
    if (hoverService && typeof hoverService.showInstantHover === 'function' && currentView) {
      const content = buildHoverDetails(true);
      if (content) {
        hoverService.showInstantHover({
          ...hoverOptions,
          content,
          target: chip,
          persistence: { hideOnHover: false, sticky: true }
        }, true);
        pinnedEl = content;
        return;
      }
    }
    if (id && !chip.hidden && currentView?.resumable) {
      void commands.executeCommand('allde.chat.enableGoal', { sessionResource: id }).catch(console.error);
    }
  };
  chip.onkeydown = event => {
    if (event.target === close || close.contains?.(event.target)) return;
    if (event.key === 'Enter' || event.key === ' ') {
      chip.onclick?.(event);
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
      pinnedEl = null;
      detailsEl = null;
      show(undefined);
      void refresh(resource);
    },
    dispose() {
      id = undefined;
      serial++;
      listeners.delete(refresh);
      chip.removeEventListener?.('pointerdown', onPointerDown, true);
      chip.onmouseenter = chip.onfocusin = chip.onclick = chip.onkeydown = null;
      pinnedEl = null;
      detailsEl = null;
      hover?.dispose();
      chip.remove();
      if (!listeners.size) { subscription?.dispose(); subscription = undefined; }
    }
  };
}
