(() => {
  'use strict';
  const vscode = acquireVsCodeApi();
  const $ = id => document.getElementById(id);
  const pending = new Map();
  const saved = vscode.getState() || {};
  const canvasViews = saved.canvasViews || {};
  let seq = 0, opening = true, queuedPage, queuedBoard, queuedOpenNode;

  const persist = () => vscode.setState({ canvasViews });
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  };
  const svg = (tag, a) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in a || {}) n.setAttribute(k, a[k]);
    return n;
  };
  const icon = name => {
    const s = el('span', 'codicon codicon-' + name);
    s.setAttribute('aria-hidden', 'true');
    return s;
  };
  const toast = (msg, isErr) => {
    const text = String(msg ?? '').trim();
    if (text) vscode.postMessage({ type: 'allde.notice', text, error: !!isErr });
  };

  function call(action, input = {}) {
    return new Promise((resolve, reject) => {
      const id = 'bp_' + (++seq);
      const nativePicker = action === 'pickModel' || action === 'pickFolder' || (action === 'modelConfig' && input?.mode === 'pick');
      const timer = nativePicker ? undefined : setTimeout(() => {
        if (pending.delete(id)) reject(new Error('请求超时'));
      }, 30000);
      pending.set(id, { resolve, reject, timer });
      vscode.postMessage({ type: 'action', id, action, input });
    });
  }

  function openFile(path) {
    return call('openFile', { path }).catch(e => toast(e.message, true));
  }

  function renderApprovals(list) {
    let box = $('wf-approvals');
    if (!Array.isArray(list) || !list.length) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = el('section', 'wf-approvals');
      box.id = 'wf-approvals';
      box.setAttribute('aria-label', '工作流审批');
      document.querySelector('.bp-bar')?.after(box);
    }
    box.replaceChildren();
    for (const a of list) {
      const card = el('div', 'wk-row wf-approval');
      const textWrap = el('div', 'wk-grow wk-wrap-any');
      const title = el('h3', '', a.workflowName + ' · ' + a.stepName);
      const msg = el('div', 'bp-text', a.message || '');
      const due = el('div', 'wk-field-hint', (a.deadline ? '截止 ' + new Date(a.deadline).toLocaleString('zh-CN', { hour12: false }) + '，' : '') + '超时自动拒绝');
      textWrap.append(title, msg, due);
      card.append(textWrap);
      const btn = (label, decision, primary) => {
        const b = el('button', primary ? 'wk-btn primary' : 'wk-btn', label);
        b.type = 'button';
        b.onclick = async () => {
          for (const x of card.querySelectorAll('button')) x.disabled = true;
          try {
            await call(decision === 'cancel' ? 'cancelFlow' : 'approvalDecide', { runId: a.runId, decision });
            card.remove();
          } catch (e) {
            for (const x of card.querySelectorAll('button')) x.disabled = false;
            due.textContent = String(e.message || e);
          }
        };
        return b;
      };
      card.append(btn('批准', 'approve', true), btn('拒绝', 'reject'), btn('取消运行', 'cancel'));
      box.append(card);
    }
  }

  function selectTab(active) {
    if (!active?.parentElement) return;
    for (const button of active.parentElement.querySelectorAll('[role="tab"]')) {
      button.setAttribute('aria-selected', String(button === active));
      button.tabIndex = button === active ? 0 : -1;
    }
  }

  for (const list of document.querySelectorAll('[role="tablist"]')) {
    list.onkeydown = e => {
      const tabs = [...list.querySelectorAll('[role="tab"]')];
      const index = tabs.indexOf(e.target);
      if (index < 0) return;
      const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (next == null) return;
      e.preventDefault();
      const target = tabs[(next + tabs.length) % tabs.length];
      target.focus();
      target.click();
    };
  }

  window.addEventListener('message', ev => {
    const m = ev.data;
    if (!m || typeof m !== 'object') return;
    if (m.type === 'result') {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      clearTimeout(p.timer);
      if (m.error) p.reject(new Error(m.error));
      else p.resolve(m.value);
      return;
    }
    if (m.type === 'state') {
      if (opening) queuedPage = m.value;
      else renderApprovals(m.value?.approvals);
    }
    if (m.type === 'blueprint') {
      if (opening) queuedBoard = m.value;
      else board?.receive(m.value);
    }
    if (m.type === 'openBlueprintNode' && m.projectId && m.nodeId) {
      if (opening) {
        if (m.board) queuedBoard = m.board;
        queuedOpenNode = { projectId: m.projectId, nodeId: m.nodeId };
      } else {
        if (m.board) board?.receive(m.board);
        board?.returnToNode(m.projectId, m.nodeId);
      }
    }
  });

  async function openBlueprint() {
    opening = true;
    try {
      const { board: initial, page, openNode } = await call('blueprintOpen');
      renderApprovals((queuedPage || page)?.approvals);
      if (openNode && !queuedOpenNode) queuedOpenNode = openNode;
      return queuedBoard && queuedBoard.revision >= initial.revision ? queuedBoard : initial;
    } finally {
      const targetNode = queuedOpenNode;
      opening = false;
      queuedBoard = queuedPage = queuedOpenNode = undefined;
      document.body.removeAttribute('data-bp-opening');
      if (targetNode?.projectId && targetNode?.nodeId) {
        requestAnimationFrame(() => board?.returnToNode(targetNode.projectId, targetNode.nodeId));
      }
    }
  }

  const board = window.mountBlueprint?.({
    openBlueprint,
    $, el, svg, icon, call, toast, openFile, selectTab, canvasViews, persist
  });

  if (!board) {
    document.body.removeAttribute('data-bp-opening');
    $('bp-app')?.removeAttribute('aria-busy');
    const retry = el('button', 'wk-btn ghost', '蓝图未能初始化，重新加载');
    retry.type = 'button';
    retry.onclick = () => location.reload();
    $('bp-create')?.replaceChildren(retry);
  }
})();
