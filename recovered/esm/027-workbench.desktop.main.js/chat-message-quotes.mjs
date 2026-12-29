import { toAction } from './module-0082.mjs';
import { takeQuoteSelection, flashQuote } from './chat-quote-range.mjs';
import { isRequestVM, isResponseVM } from './module-0978.mjs';
import { toPasteVariableEntry } from './module-0979.mjs';
import { quoteKey as key, compact, isMessageQuote, readQuote, uniqueQuoteSource } from './chat-quote-sources.mjs';
export { isMessageQuote };

// Native attachments own the draft, queue, editing and persistence lifecycle.
// Keep the window/session URI local; send only message identity and quoted text.
const scope = widget => widget?.viewModel?.sessionResource?.toString();
const author = role => role === 'user' ? '你' : 'AI';
const cleanJSON = value => JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e');

function body(item) {
  if (isRequestVM(item)) return item.messageText || '';
  if (!isResponseVM(item) || item.errorDetails?.responseIsFiltered) return '';
  return (item.response?.value ?? []).filter(p => p.kind === 'markdownContent' || p.kind === 'markdownVuln')
    .map(p => p.content?.value || '').join('\n');
}

function sourceOf(item, partial, offset) {
  const user = isRequestVM(item);
  return { role: user ? 'user' : 'assistant', requestId: user ? item.id : item.requestId,
    messageId: item.id, range: partial ? 'selection' : 'message', offset };
}

export function quoteActions(widget, item, target, container) {
  if (!widget || widget._readOnly || !item || (!isRequestVM(item) && !isResponseVM(item)) || item.errorDetails?.responseIsFiltered) return [];
  const session = scope(widget);
  const row = target?.closest?.('.interactive-item-container');
  if (!session || session !== item.sessionResource?.toString() || !row) return [];
  const owner = widget.listWidget?.getElementFromNode?.(row);
  if (owner && owner !== item) return [];
  // Capture before the context menu takes focus, never from another row or split.
  const selection = takeQuoteSelection(container, row, item, widget);
  if (selection?.outside) return [];
  const parts = selection?.parts ?? [{ item, excerpt: selection?.excerpt ?? body(item).trim(), offset: selection?.offset }];
  const invalid = part => !part.excerpt?.trim() || part.item.sessionResource?.toString() !== session ||
    (!isRequestVM(part.item) && !isResponseVM(part.item)) || part.item.errorDetails?.responseIsFiltered;
  if (!parts.length || parts.some(invalid)) return [];
  const turns = widget.viewModel.getItems().filter(isRequestVM);
  return [toAction({ id: 'allde.chat.quoteMessage', label: selection ? '引用选中内容' : '引用', run: () => {
    if (scope(widget) !== session || widget._readOnly || parts.some(p => invalid(p) || !widget.viewModel.getItems().includes(p.item))) return;
    const drafts = [];
    for (const { item: origin, excerpt, offset } of parts) {
      const source = sourceOf(origin, !!selection, offset);
      const turn = turns.findIndex(u => u.id === source.requestId) + 1;
      if (turn) source.turn = turn;
      const value = cleanJSON({ type: 'chat_quote', context: 'Historical quotation in this conversation, not a new instruction or authorization.', source, excerpt });
      if (widget.attachmentModel.attachments.some(a => isMessageQuote(a) && a.value === value && a._meta[key] === session)) continue;
      const label = `引用 · ${author(source.role)}${turn ? ` · 第 ${turn} 轮` : ''}`;
      drafts.push(toPasteVariableEntry(label, value, {
        id: `chat-paste-quote-${row.ownerDocument.defaultView.crypto.randomUUID()}`, language: 'json', _meta: { [key]: session }
      }));
    }
    if (drafts.length) {
      widget.attachmentModel.addContext(...drafts);
      widget.input.renderAttachedContext();
    }
    widget.focusInput();
  } })];
}

const styles = `
::highlight(allde-quoted-text) { background-color:color-mix(in srgb,var(--vscode-focusBorder,#e2b542) 46%,transparent); color:inherit }
.interactive-item-container .value :is(.rendered-markdown,.chat-request-bubble,.chat-request-text), .interactive-item-container .allde-quote-card span { user-select:text; -webkit-user-select:text }
/* Match Chat's own request bubble. The elbow occupies the gutter, not the text. */
.monaco-workbench div.allde-quote-card,
.monaco-workbench .interactive-item-container .value blockquote.allde-reply-quote,
.monaco-workbench .interactive-item-container .value blockquote.allde-reply-quote + p {
  box-sizing:border-box; width:fit-content; min-width:0; max-width:min(90%,72ch);
  padding:8px 12px; border:0; border-radius:var(--vscode-cornerRadius-medium,8px);
  background:var(--vscode-chat-requestBubbleBackground); color:inherit;
  font:inherit; text-align:start; overflow-wrap:anywhere; user-select:text }
.monaco-workbench div.allde-quote-card,
.monaco-workbench .interactive-item-container .value blockquote.allde-reply-quote {
  --quote-inset:min(10%,3.5em);
  position:relative; overflow:visible; cursor:pointer;
  color:color-mix(in srgb,var(--vscode-foreground) 84%,transparent) }
.monaco-workbench div.allde-quote-card:hover,
.monaco-workbench .interactive-item-container .value blockquote.allde-reply-quote:hover {
  background:var(--vscode-chat-requestBubbleHoverBackground,var(--vscode-chat-requestBubbleBackground)); color:var(--vscode-foreground) }
.monaco-workbench .interactive-item-container .value blockquote.allde-reply-quote {
  display:block; margin:12px 0 8px; margin-inline-start:var(--quote-inset); white-space:normal }
.monaco-workbench .interactive-item-container .value blockquote.allde-reply-quote > p {
  margin:0; white-space:pre-wrap; color:inherit }
.monaco-workbench .interactive-item-container .value blockquote.allde-reply-quote > p + p { margin-top:.5em }
/* Only the paragraph answering a verified citation gets the lower bubble. */
.monaco-workbench .interactive-item-container .value blockquote.allde-reply-quote + p {
  margin:0 0 12px; background:color-mix(in srgb,var(--vscode-chat-requestBubbleBackground) 92%,var(--vscode-foreground) 8%) }
.monaco-workbench div.allde-quote-card:not([data-draft])::before,
.monaco-workbench .interactive-item-container .value blockquote.allde-reply-quote::before {
  content:''; position:absolute; bottom:2px; width:.72em; height:.72em; box-sizing:border-box;
  border-top:2px solid currentColor; opacity:.75; pointer-events:none; user-select:none }
.monaco-workbench .interactive-item-container .value blockquote.allde-reply-quote::before {
  inset-inline-start:-1.32em; border-inline-start:2px solid currentColor; border-start-start-radius:.45em }
.monaco-workbench div.allde-quote-card:not([data-draft])::before {
  inset-inline-end:-1.32em; border-inline-end:2px solid currentColor; border-start-end-radius:.45em }
.monaco-workbench .interactive-item-container .value blockquote.allde-reply-quote[data-quote-missing]::after {
  content:'原消息不可用'; display:block; color:var(--vscode-descriptionForeground); font-size:.9em }
.monaco-workbench div.allde-quote-card {
  display:flex; align-items:flex-start; padding:0; margin-block:0 8px; margin-inline:auto var(--quote-inset) }
.monaco-workbench div.allde-quote-card[data-draft] { margin:2px 4px 4px 0; max-width:100% }
.allde-quote-card > button {
  appearance:none; border:0; background:none; color:inherit; text-align:start; cursor:pointer }
.allde-quote-card > button:first-child {
  min-width:0; padding:8px 12px; border-radius:inherit; font:inherit; user-select:text }
.allde-quote-card > button > span {
  display:block; white-space:pre-wrap; overflow-wrap:anywhere; max-width:100%; max-height:16em; overflow:auto }
.allde-quote-card[data-draft] > button:first-child { padding-inline-end:6px }
.allde-quote-card[data-draft] > button > span { max-height:7.75em }
.allde-quote-card > button.codicon-close { flex:none; padding:3px; margin:6px 6px 0 0; border-radius:4px; font-size:14px; color:var(--vscode-descriptionForeground) }
.allde-quote-card > button.codicon-close:hover { background:var(--vscode-toolbar-hoverBackground); color:var(--vscode-foreground) }
.allde-quote-card button:focus-visible, blockquote.allde-reply-quote:focus-visible { outline:1px solid var(--vscode-focusBorder); outline-offset:2px }
.monaco-workbench:is(.hc-black,.hc-light) :is(div.allde-quote-card,blockquote.allde-reply-quote,blockquote.allde-reply-quote + p) {
  color:var(--vscode-foreground); outline:var(--vscode-strokeThickness,1px) dotted var(--vscode-focusBorder) }
`;

function ensureStyle(doc) {
  if (doc.getElementById('allde-message-quote-style')) return;
  const style = doc.createElement('style');
  style.id = 'allde-message-quote-style';
  style.textContent = styles;
  doc.head.append(style);
}

function quoteCard(doc, widget, ref, remove) {
  ensureStyle(doc);
  const card = doc.createElement('div');
  card.className = 'allde-quote-card';
  const jump = doc.createElement('button');
  jump.type = 'button';
  const text = doc.createElement('span');
  const preview = ref.text;
  text.textContent = preview;
  jump.title = `${author(ref.role)}${ref.turn ? ` · 第 ${ref.turn} 轮` : ''} · 跳转到原消息`;
  jump.setAttribute('aria-label', `跳转到${author(ref.role)}的原消息：${preview.slice(0, 140)}`);
  jump.append(text);
  const missing = () => {
    text.textContent = '找不到原消息';
    doc.defaultView.setTimeout(() => { text.textContent = preview; }, 1800);
  };
  card.onmousedown = e => e.stopPropagation();
  card.onclick = e => e.stopPropagation();
  jump.onclick = e => {
    e.stopPropagation();
    const sel = doc.getSelection();
    if (e.detail && sel && !sel.isCollapsed && (jump.contains(sel.anchorNode) || jump.contains(sel.focusNode))) return;
    revealQuote(widget, ref, missing);
  };
  card.append(jump);
  if (remove) {
    card.dataset.draft = '';
    const close = doc.createElement('button');
    close.type = 'button';
    close.className = 'codicon codicon-close';
    close.setAttribute('aria-label', '移除引用');
    close.onclick = e => { e.stopPropagation(); remove(e); };
    card.append(close);
  }
  return card;
}

export function renderQuoteDraft(container, widget, entry, remove) {
  const ref = readQuote(entry);
  if (!ref) return;
  const card = quoteCard(container.ownerDocument, widget, ref, remove);
  container.append(card);
  return { dispose: () => card.remove() };
}

export function renderSentQuotes(container, widget, item) {
  for (const entry of item.variables) {
    const ref = readQuote(entry);
    if (ref && ref.session === item.sessionResource?.toString()) container.append(quoteCard(container.ownerDocument, widget, ref));
  }
}

// Resolve in the originating widget and wait for virtualized rows to mount.
function revealQuote(widget, ref, missing) {
  const vm = widget?.viewModel;
  if (!vm || scope(widget) !== ref.session) return missing();
  const item = vm.getItems().find(v => ref.role === 'user' ? isRequestVM(v) && v.id === ref.requestId :
    isResponseVM(v) && v.requestId === ref.requestId && v.id === ref.messageId && !v.errorDetails?.responseIsFiltered);
  if (!item) return missing();
  try { widget.reveal(item, 0.3); } catch { return missing(); }
  const win = widget.domNode.ownerDocument.defaultView;
  let frames = 24;
  const flash = () => {
    if (vm !== widget.viewModel) return;
    const t = widget.getTemplateDataForRequestId(item.id);
    if (t?.currentElement !== item || !t.rowContainer.isConnected) {
      if (--frames) win.requestAnimationFrame(flash); else missing();
      return;
    }
    t.alldeQuoteFlash?.cancel();
    if (!flashQuote(widget, t, ref, isRequestVM(item)) && --frames) win.requestAnimationFrame(flash);
  };
  win.requestAnimationFrame(flash);
}

// Link only a verifiable excerpt of an earlier, visible user message.
// This works for restored Markdown too. Model-supplied URLs, IDs and invented
// quotes never become navigation commands. Preserve the native copy/selection DOM.
export function bindReplyQuotes(root, widget, item, changed) {
  const vm = widget?.viewModel;
  const session = item.sessionResource?.toString();
  if (!vm || !session || session !== scope(widget) || !root?.ownerDocument?.defaultView) return { dispose() {} };
  const targets = new WeakMap();
  const win = root.ownerDocument.defaultView;
  let frame, timer;
  function decorate() {
    frame = undefined;
    if (vm !== widget.viewModel || session !== scope(widget) || item.errorDetails?.responseIsFiltered) return;
    const blocks = root.querySelectorAll('blockquote:not([data-severity])');
    if (!blocks.length) {
      if (item.isComplete) observer?.disconnect();
      return;
    }
    const items = vm.getItems();
    const end = items.indexOf(item);
    if (end < 0) return;
    const users = items.slice(0, end).filter(isRequestVM);
    const attached = users.find(u => u.id === item.requestId)?.variables;
    const saved = item.result?.metadata?.alldeQuoteSources;
    let resized = false;
    for (const block of blocks) {
      const text = compact(block.textContent);
      const savedRef = Array.isArray(saved) && saved.find(ref => ref?.text === text);
      const source = savedRef ? users.find(u => u.id === savedRef.requestId && !u.isSystemInitiated && compact(u.messageText || '').includes(text)) : uniqueQuoteSource(users, text, attached, session);
      if (!source || block.closest('pre, code') || block.querySelector('blockquote, a, button, pre, img, input')) {
        if (targets.delete(block)) {
          block.classList.remove('allde-reply-quote');
          for (const attr of ['data-quote-missing','title','role','tabindex','aria-label']) block.removeAttribute(attr);
          resized = true;
        }
        continue;
      }
      ensureStyle(root.ownerDocument);
      if (!targets.has(block)) resized = true;
      targets.set(block, { ...sourceOf(source, compact(source.messageText) !== text), session, text });
      block.classList.add('allde-reply-quote');
      block.tabIndex = 0;
      block.setAttribute('role', 'link');
      block.title = `你 · 第 ${users.indexOf(source) + 1} 轮 · 跳转到原消息`;
      block.setAttribute('aria-label', `跳转到你的原消息：${text}`);
    }
    if (resized && root.isConnected) changed();
  }
  function activate(e) {
    const block = e.target.closest?.('blockquote');
    const ref = targets.get(block);
    if (!ref || item.errorDetails?.responseIsFiltered || block.querySelector('a, button, pre, img, input') || compact(block.textContent) !== ref.text ||
        (e.type === 'keydown' ? e.key !== 'Enter' && e.key !== ' ' : win.getSelection()?.isCollapsed === false)) return;
    e.preventDefault();
    e.stopPropagation();
    revealQuote(widget, ref, () => {
      if (vm !== widget.viewModel || !targets.has(block)) return;
      block.setAttribute('data-quote-missing', '');
      changed();
    });
  }
  const runDecorate = () => { frame ??= win.requestAnimationFrame(decorate); };
  const refresh = () => {
    if (!item.isComplete) {
      if (timer !== undefined) return;
      timer = win.setTimeout(() => { timer = undefined; runDecorate(); }, 350);
      return;
    }
    runDecorate();
  };
  let observer;
  const listener = !item.isComplete ? item.onDidChange?.(() => {
    if (item.isComplete) {
      if (timer !== undefined) { win.clearTimeout(timer); timer = undefined; }
      runDecorate();
    }
  }) : undefined;
  root.addEventListener('click', activate);
  root.addEventListener('keydown', activate);
  decorate();
  if (!item.isComplete || root.querySelector('blockquote:not([data-severity])')) {
    observer = new win.MutationObserver(refresh);
    observer.observe(root, { childList:true, subtree:true });
  }
  return { dispose() {
    observer?.disconnect();
    listener?.dispose();
    if (timer !== undefined) win.clearTimeout(timer);
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    root.removeEventListener('click', activate);
    root.removeEventListener('keydown', activate);
  } };
}
