// Capture the browser selection before the virtual list moves focus on right click.
// The saved value is single use, local to a list, and bound to the mounted VM.
const captures = new WeakMap();
const rowSelector = '.interactive-item-container';
const ignored = '.allde-quote-card, .chat-request-timestamp-container, [aria-hidden="true"]:not(.view-lines), .monaco-toolbar, script, style';
const tight = text => text.replace(/[\s\u200b\ufeff]/gu, '');

function selectionOffset(root, range) {
  if (!root?.contains(range.startContainer)) return;
  const prefix = root.ownerDocument.createRange();
  prefix.selectNodeContents(root);
  prefix.setEnd(range.startContainer, range.startOffset);
  const copy = prefix.cloneContents();
  for (const el of copy.querySelectorAll(ignored)) el.remove();
  return tight(copy.textContent).length;
}

// Split a drag across mounted messages without copying timestamps, tool output
// or unselected DOM. Recover line breaks from the browser's actual selection.
function selectedMessages(widget, row, selection, range) {
  const list = row.closest('.monaco-list');
  const outside = { outside: true };
  if (!list?.contains(range.startContainer) || !list.contains(range.endContainer)) return outside;
  const raw = selection.toString().replace(/\r\n?/g, '\n');
  const flat = tight(raw), parts = [];
  let cursor = 0, hit = false;
  for (const item of widget?.viewModel?.getItems() ?? []) {
    const template = widget.getTemplateDataForRequestId(item.id);
    if (template?.currentElement !== item || !list.contains(template.rowContainer) || !range.intersectsNode(template.rowContainer)) continue;
    const value = template.value;
    const excerpts = [];
    let offset;
    for (const block of value?.querySelectorAll('.rendered-markdown') ?? []) {
      if (block.parentElement.closest('.rendered-markdown') || block.closest(ignored) || !range.intersectsNode(block)) continue;
      const clip = range.cloneRange();
      if (!block.contains(range.startContainer)) clip.setStart(block, 0);
      if (!block.contains(range.endContainer)) clip.setEnd(block, block.childNodes.length);
      const text = tight(clip.toString());
      if (!text) continue;
      const at = flat.indexOf(text, cursor);
      if (at < 0) return outside;
      cursor = at + text.length;
      offset ??= selectionOffset(value, clip);
      excerpts.push(raw.slice(position(raw, at), position(raw, cursor - 1) + 1));
    }
    if (excerpts.length) {
      if (template.rowContainer === row) hit = true;
      parts.push({ item, excerpt: excerpts.join('\n'), offset });
    }
  }
  return hit ? { parts } : outside;
}

function selectedText(row, widget) {
  const doc = row.ownerDocument;
  const selection = doc.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return;
  const range = selection.getRangeAt(0);
  if (!range.intersectsNode(row)) return;
  // A range crossing a message boundary must never fall back to the entire message.
  if (!row.contains(range.startContainer) || !row.contains(range.endContainer)) return selectedMessages(widget, row, selection, range);
  const excerpt = selection.toString().replace(/\r\n?/g, '\n');
  if (!excerpt.trim()) return { outside: true };
  return { excerpt, offset: selectionOffset(row.querySelector('.value'), range) };
}

export function watchQuoteSelection(container, getWidget) {
  let captured;
  function capture(event) {
    captured = undefined;
    if (event.button !== 2 && !(event.button === 0 && event.ctrlKey)) return;
    const row = event.target?.closest?.(rowSelector);
    const widget = getWidget?.();
    if (!widget || !row || !container.contains(row)) return;
    const selection = selectedText(row, widget);
    if (!selection) return;
    captured = { row, item: widget.listWidget?.getElementFromNode(row), selection, at: Date.now() };
  }
  container.addEventListener('pointerdown', capture, true);
  captures.set(container, (row, item) => {
    const previous = captured;
    captured = undefined;
    if (previous?.row === row && previous.item === item && Date.now() - previous.at < 3000) return previous.selection;
  });
  return { dispose() {
    container.removeEventListener('pointerdown', capture, true);
    captures.delete(container);
    captured = undefined;
  } };
}

export function takeQuoteSelection(container, row, item, widget) {
  return captures.get(container)?.(row, item) ?? selectedText(row, widget);
}

// Map visible non-space UTF-16 offsets back to text nodes. Browser Selection
// adds newlines at paragraph and list boundaries that Range.toString omits.
function textIndex(root) {
  const nodes = [];
  const walker = root.ownerDocument.createTreeWalker(root, 4 /* SHOW_TEXT */);
  let text = '';
  for (let node; (node = walker.nextNode()); ) {
    const parent = node.parentElement;
    if (!parent || parent.closest(ignored) || !parent.getClientRects().length) continue;
    const part = tight(node.data);
    if (!part) continue;
    nodes.push({ node, start: text.length, end: text.length + part.length });
    text += part;
  }
  return { text, nodes };
}

function position(node, index) {
  const data = typeof node === 'string' ? node : node.data;
  for (let i = 0; i < data.length; i++) {
    if (tight(data[i]) && !index--) return i;
  }
  return data.length;
}

function locate(root, ref) {
  const needle = tight(ref.text);
  if (!needle) return;
  const { text, nodes } = textIndex(root);
  let start = text.indexOf(needle);
  if (start < 0) return;
  if (Number.isFinite(ref.offset)) {
    for (let i = text.indexOf(needle, start + 1); i >= 0; i = text.indexOf(needle, i + 1)) {
      if (Math.abs(i - ref.offset) < Math.abs(start - ref.offset)) start = i;
    }
  }
  const end = start + needle.length;
  const ranges = [];
  for (const part of nodes) {
    if (part.start >= end) break;
    if (part.end <= start) continue;
    const range = root.ownerDocument.createRange();
    range.setStart(part.node, position(part.node, Math.max(0, start - part.start)));
    range.setEnd(part.node, position(part.node, Math.min(end, part.end) - part.start - 1) + 1);
    ranges.push(range);
  }
  return ranges;
}

function highlightText(win, ranges) {
  const registry = win.CSS?.highlights;
  if (!registry || !win.Highlight || !ranges?.length) return;
  const name = 'allde-quoted-text';
  let layer = registry.get(name);
  if (!layer) { layer = new win.Highlight(); registry.set(name, layer); }
  for (const range of ranges) layer.add(range);
  let timer = win.setTimeout(cancel, 1700);
  function cancel() {
    if (timer === undefined) return;
    win.clearTimeout(timer);
    timer = undefined;
    for (const range of ranges) layer.delete(range);
    if (!layer.size && registry.get(name) === layer) registry.delete(name);
  }
  return { cancel };
}

export function flashQuote(widget, template, ref, user) {
  const value = template.value;
  if (!value) return false;
  const win = value.ownerDocument.defaultView;
  const bubble = user && (value.querySelector('.chat-request-bubble') || value.querySelector('.rendered-markdown') || value.querySelector('.chat-request-text'));
  const whole = ref.range === 'message';
  if (whole && bubble) {
    const base = win.getComputedStyle(bubble).backgroundColor;
    const tint = 'color-mix(in srgb, var(--vscode-focusBorder, #dfb73c) 32%, ' + base + ')';
    template.alldeQuoteFlash = bubble.animate([{ backgroundColor:tint }, { backgroundColor:tint, offset:.35 }, { backgroundColor:base }], { duration:1700, easing:'ease-out' });
    return true;
  }
  let ranges;
  if (whole) {
    // Assistant replies have several Markdown parts, not a row-wide bubble.
    ranges = [...value.querySelectorAll('.rendered-markdown')].filter(el => !el.closest('.allde-quote-card')).map(el => {
      const range = value.ownerDocument.createRange();
      range.selectNodeContents(el);
      return range;
    });
  } else ranges = locate(value, ref);
  if (!ranges?.length) return false;
  const bounds = value.closest('.monaco-list')?.getBoundingClientRect();
  const first = ranges[0].getBoundingClientRect();
  if (bounds && widget.listWidget && (first.top < bounds.top || first.bottom > bounds.bottom)) {
    widget.listWidget.scrollTop += first.top - bounds.top - bounds.height * .3;
  }
  template.alldeQuoteFlash = highlightText(win, ranges);
  return !!template.alldeQuoteFlash;
}
