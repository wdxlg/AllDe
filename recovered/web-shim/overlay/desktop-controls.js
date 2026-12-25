// Shared by the full workbench overlay and the embedded lite shell. The caller
// owns capture, permission checks, input transport and Chat dispatch.
(() => {
	'use strict';
	const paths = {
		ink: 'M3 14 14 3l3 3L6 17H3z M12 5l3 3',
		clearInk: 'M2.5 5h15M7.5 5V2.5h5V5M4 5l1 12.5h10L16 5M8.5 8v6m3-6v6',
		mark: 'M2 14V3h16v11h-6 M3 18 13 8 M7 8h6v6',
		float: 'M6 4V2h12v10h-2 M2 6h12v12H2z M2 9h12',
		dock: 'M2 3h16v14H2z M2 7h16 M6 7v10',
		grip: 'M5 17 17 5 M11 17l6-6 M16 17l1-1',
		minus: 'M4 10h12', stop: 'M4 4h12v12H4Z',
		monitor: 'M2 3.5h16v11H2z M10 14.5V17 M6 17h8',
		pause: 'M7 4v12 M13 4v12', play: 'M6 3.5 16 10 6 16.5Z',
		refresh: 'M16 8a6.5 6.5 0 1 0 .2 4 M16 3v5h-5',
		fit: 'M2 7V3h4 M14 3h4v4 M18 13v4h-4 M6 17H2v-4 M6 7h8v6H6z',
		actual: 'M2 6l2-1v10 M16 6l2-1v10 M10 8h.1 M10 12h.1',
		camera: 'M2 6h4l2-3h4l2 3h4v10H2z M13.3 10.8a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 1 1 6.6 0Z',
		settings: 'M2 6h4 M10 6h8 M2 14h8 M14 14h4 M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M14 14a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
		cursor: 'M4 2.5 17 10l-6 1.5L8.5 17Z M11 11.5l5.5 6',
		keyboard: 'M1.5 4h17v12h-17z M5 7h.2 M8 7h.2 M11 7h.2 M14 7h.2 M5 10h.2 M8 10h.2 M11 10h.2 M14 10h.2 M7 13h6',
		shortcuts: 'M7.5 7.5H5a2.5 2.5 0 1 1 2.5-2.5v10a2.5 2.5 0 1 1-2.5-2.5h10a2.5 2.5 0 1 1-2.5 2.5V5A2.5 2.5 0 1 1 15 7.5Z',
		full: 'M2 8V3h5 M13 3h5v5 M18 12v5h-5 M7 17H2v-5',
		exit: 'M7 3v5H2 M18 8h-5V3 M13 17v-5h5 M2 12h5v5',
		close: 'M4 4l12 12 M16 4 4 16', down: 'M5 8l5 5 5-5',
		text: 'M3 6V4h14v2 M10 4v12 M7 16h6',
		ai: 'M8 4q.6 6.4 7 7-6.4.6-7 7-.6-6.4-7-7 6.4-.6 7-7Z M15 1v6 M12 4h6',
		send: 'M2 3l16 7-16 7 2-7Z M4 10h7', enter: 'M17 5v7H3 M7 8l-4 4 4 4',
		chat: 'M2 3h16v11H9l-5 3v-3H2z M6 7h8 M6 10h5', add: 'M10 3v14 M3 10h14',
		copy: 'M7 7h10v11H7z M13 5V2H3v11h2', reuse: 'M8 4 2 10l6 6 M2 10h10q5 0 5 6',
		image: 'M2 3h16v14H2z M2 14l5-5 4 4 3-3 4 4 M14 6.5a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
		check: 'M3 10l5 5 9-10',
		lock: 'M4 9h12v8H4z M6 9V6a4 4 0 1 1 8 0v3 M10 12v2'
	};
	function icon(name) {
		const ns = 'http://www.w3.org/2000/svg';
		const svg = document.createElementNS(ns, 'svg');
		svg.setAttribute('viewBox', '0 0 20 20');
		svg.setAttribute('aria-hidden', 'true');
		const path = document.createElementNS(ns, 'path');
		path.setAttribute('d', paths[name]);
		svg.append(path);
		return svg;
	}
	function make(tag, cls, text) {
		const node = document.createElement(tag);
		node.className = cls;
		if (text) node.textContent = text;
		if (tag === 'button') node.type = 'button';
		return node;
	}
	function action(button, glyph, title, caption) {
		button.title = title;
		button.setAttribute('aria-label', title);
		button.replaceChildren(icon(glyph));
		if (caption) button.append(make('span', 'dc-caption', caption));
		return button;
	}
	function pressed(button, on) { button.setAttribute('aria-pressed', String(on)); }
	const clamp = (v, max, min = 0) => Math.min(max, Math.max(min, v));

	// Drag the header, not the remote image. Keep the title and resize grip
	// reachable after a rotation, editor split or virtual keyboard resize.
	function movable(node, title, bounds, onFloat) {
		const grip = action(make('button', 'dc-grip'), 'grip', '拖动或按方向键调整大小');
		node.append(grip);
		let box, drag;
		const floating = () => document.fullscreenElement === node;
		function place(next) {
			if (floating()) return;
			const b = bounds();
			if (b.w < 1 || b.h < 1) return;
			const w = clamp(next.w, b.w, 300), h = clamp(next.h, b.h, 205);
			const x = b.x + clamp(next.x - b.x, b.w - w), y = b.y + clamp(next.y - b.y, b.h - h);
			box = { x, y, w, h };
			node.classList.add('dc-placed');
			for (const [k, v] of Object.entries(box)) node.style.setProperty('--dc-' + k, v + 'px');
			onFloat?.(true);
		}
		function reset() {
			drag = box = undefined;
			node.classList.remove('dc-placed');
			for (const k of 'xywh') node.style.removeProperty('--dc-' + k);
			onFloat?.(false);
		}
		function startBox() {
			const r = node.getBoundingClientRect(), b = bounds();
			return box || { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height };
		}
		function change(initial, dx, dy, resize) {
			const b = bounds();
			if (resize) place({ ...initial, w: Math.min(initial.w + dx, b.x + b.w - initial.x), h: Math.min(initial.h + dy, b.y + b.h - initial.y) });
			else {
				const next = { ...initial };
				if (initial.w >= b.w - 1) next.w = Math.max(300, b.w * .8);
				if (initial.h >= b.h - 1) next.h = Math.max(205, b.h * .76);
				place({ ...next, x: initial.x + dx, y: initial.y + dy });
			}
		}
		function bindHandle(handle, resize) {
			handle.onpointerdown = e => {
				if (drag || floating() || e.button !== 0 || !e.isPrimary || (!resize && e.target.closest('button,input,select,a'))) return;
				e.preventDefault(); e.stopPropagation();
				drag = { id: e.pointerId, x: e.clientX, y: e.clientY, initial: startBox() };
				handle.setPointerCapture(e.pointerId);
			};
			handle.onpointermove = e => {
				if (drag?.id !== e.pointerId) return;
				const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
				if (Math.abs(dx) + Math.abs(dy) > 3) change(drag.initial, dx, dy, resize);
			};
			handle.onlostpointercapture = handle.onpointercancel = handle.onpointerup = e => { if (drag?.id === e.pointerId) drag = undefined; };
			handle.onkeydown = e => {
				if (e.target !== handle) return;
				const delta = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
				if (!delta || floating()) return;
				e.preventDefault(); e.stopPropagation(); change(startBox(), ...delta, resize || e.shiftKey);
			};
			return () => {
				drag = undefined;
				handle.onpointerdown = handle.onpointermove = handle.onpointerup = null;
				handle.onlostpointercapture = handle.onpointercancel = handle.onkeydown = null;
			};
		}
		bindHandle(title, false); bindHandle(grip, true);
		title.tabIndex = 0;
		title.title = '拖动移动 · 双击复位 · 方向键移动 · Shift + 方向键调整大小';
		title.ondblclick = reset;
		return { place, reset, bindTitle: handle => bindHandle(handle, false),
			constrain() { if (box) place(box); }, get placed() { return !!box; } };
	}

	// Size the wrapper itself rather than stretching an object-fit letterbox:
	// both input adapters map against the actual image's bounding rectangle.
	function viewport(stage, img, wrap, state, fitBtn, settings, cancelDrag, isDirect) {
		let zoom, width = 0, height = 0, x = 0, y = 0, monitor;
		const row = make('div', 'dc-zoom');
		const less = action(make('button', ''), 'minus', '缩小画面');
		const more = action(make('button', ''), 'add', '放大画面');
		const ratio = make('button', 'dc-ratio', '适应');
		ratio.title = '恢复适应窗口';
		row.append(make('span', '', '画面缩放'), less, ratio, more);
		settings.append(row, make('div', 'dc-help', '双指缩放或平移 · Ctrl + 滚轮缩放 · 关闭操控后拖动画面'));
		function layout() {
			const w = stage.clientWidth, h = stage.clientHeight;
			if (!w || !h || !img.naturalWidth || !img.naturalHeight) return;
			if (monitor !== state.monitor) { monitor = state.monitor; zoom = undefined; x = y = 0; }
			const fit = Math.min(w / img.naturalWidth, h / img.naturalHeight);
			const scale = zoom ?? (state.fit === 'actual' ? 1 : fit);
			width = img.naturalWidth * scale; height = img.naturalHeight * scale;
			x = clamp(x, Math.abs(w - width) / 2, -Math.abs(w - width) / 2);
			y = clamp(y, Math.abs(h - height) / 2, -Math.abs(h - height) / 2);
			wrap.style.width = width + 'px'; wrap.style.height = height + 'px';
			wrap.style.transform = `translate3d(${(w - width) / 2 + x}px,${(h - height) / 2 + y}px,0)`;
			ratio.textContent = Math.round(scale * 100) + '%';
		}
		function scaleBy(factor, cx, cy, dx = 0, dy = 0) {
			if (!width || !img.naturalWidth) return;
			const r = stage.getBoundingClientRect(), start = width / img.naturalWidth;
			zoom = clamp(start * factor, Math.max(5, start), Math.min(.1, start));
			const k = zoom / start;
			x = x * k + (1 - k) * (cx == null ? 0 : cx - r.left - r.width / 2) + dx;
			y = y * k + (1 - k) * (cy == null ? 0 : cy - r.top - r.height / 2) + dy;
			layout();
		}
		function reset() { zoom = undefined; x = y = 0; layout(); }
		less.onclick = () => scaleBy(.8); more.onclick = () => scaleBy(1.25);
		ratio.onclick = () => { state.fit = 'actual'; fitBtn.click(); };
		fitBtn.addEventListener('click', reset);
		img.addEventListener('load', layout);
		const watch = new ResizeObserver(layout); watch.observe(stage);
		const points = new Map();
		let local = false, suppressUntil = 0;
		function geometry() {
			const [a, b = a] = points.values();
			return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)) };
		}
		const block = e => { e.preventDefault(); e.stopImmediatePropagation(); };
		stage.addEventListener('pointerdown', e => {
			if (e.target !== stage && !wrap.contains(e.target)) return;
			points.set(e.pointerId, { x: e.clientX, y: e.clientY });
			if (points.size > 1 || !isDirect() || e.target !== img || e.altKey && e.button === 0) local = true;
			if (!local) return;
			cancelDrag(); block(e);
			for (const id of points.keys()) { try { stage.setPointerCapture(id); } catch {} }
		}, true);
		stage.addEventListener('pointermove', e => {
			if (!points.has(e.pointerId)) return;
			const old = geometry();
			points.set(e.pointerId, { x: e.clientX, y: e.clientY });
			if (!local) return;
			block(e);
			const next = geometry();
			scaleBy(next.d / old.d, old.x, old.y, next.x - old.x, next.y - old.y);
		}, true);
		for (const kind of ['pointerup', 'pointercancel']) stage.addEventListener(kind, e => {
			if (!points.delete(e.pointerId)) return;
			if (local) { block(e); suppressUntil = Date.now() + 450; }
			if (!points.size) local = false;
		}, true);
		stage.addEventListener('contextmenu', e => { if (local || !isDirect() || Date.now() < suppressUntil) block(e); }, true);
		stage.addEventListener('wheel', e => {
			if (!e.ctrlKey && !e.metaKey && isDirect() && e.target === img) return;
			block(e); cancelDrag();
			scaleBy(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), 200, -200) / 420), e.clientX, e.clientY);
		}, { capture: true, passive: false });
		return { reset, cancel() { points.clear(); local = false; cancelDrag(); }, dispose() { watch.disconnect(); } };
	}

	// Render untrusted model and tool output as text. Only a deliberate button
	// press may submit the native confirmation / question carousel.
	function confirmation(item, respond) {
		const card = make('form', 'dc-check');
		card.append(make('strong', '', item.title || '需要确认'));
		for (const text of [item.message, item.detail]) if (text) card.append(make('div', 'dc-detail', text));
		const fields = [];
		for (const q of item.questions || []) {
			const multi = q.type === 'multiSelect';
			const field = make('fieldset', '');
			if (q.title && q.title !== item.title) field.append(make('legend', '', q.title));
			if (q.detail) field.append(make('div', 'dc-detail', q.detail));
			const choices = (q.options || []).map(o => {
				const input = make('input', '');
				input.type = multi ? 'checkbox' : 'radio'; input.name = 'question-' + fields.length;
				const label = make('label', '');
				label.append(input, o.label || o.id);
				if (o.description) label.title = o.description;
				field.append(label);
				return { input, value: o.value === undefined ? o.label : o.value };
			});
			const extra = make('input', 'dc-free');
			extra.placeholder = choices.length ? '其他回答' : '输入回答';
			extra.setAttribute('aria-label', q.title || extra.placeholder);
			extra.maxLength = 2000;
			if (q.allowFreeform || !choices.length) field.append(extra);
			if (!multi) {
				extra.oninput = () => { if (extra.value.trim()) for (const c of choices) c.input.checked = false; };
				for (const c of choices) c.input.onchange = () => { extra.value = ''; };
			}
			card.append(field);
			fields.push(answers => {
				const selected = choices.filter(c => c.input.checked).map(c => c.value);
				const freeformValue = extra.value.trim() || undefined;
				if (!freeformValue && !selected.length) {
					if (!q.required) return true;
					(choices[0]?.input || extra).focus(); return false;
				}
				answers[q.id] = !choices.length ? freeformValue : multi ? { selectedValues: selected, freeformValue }
					: selected.length ? { selectedValue: selected[0] } : { freeformValue };
				return true;
			});
		}
		const buttons = make('div', 'dc-choices');
		function choice(label, allow, option) {
			const button = make('button', allow ? 'dc-allow' : '', label);
			button.onclick = () => {
				const answers = Object.create(null);
				if (allow && !fields.every(read => read(answers))) return;
				respond({ id: item.id, allow, option, answers: fields.length && allow ? answers : undefined });
			};
			buttons.append(button);
		}
		if (item.customOptions && item.options?.length) {
			for (const o of item.options) choice(o.label || o.id, o.kind !== 'deny', o.id);
		} else choice(fields.length ? '提交回答' : '允许', true);
		if (!item.options?.some(o => o.kind === 'deny')) choice(fields.length ? '跳过' : '拒绝', false);
		card.onsubmit = e => e.preventDefault();
		card.append(buttons);
		return card;
	}

	function dcConfirm(message) {
		return new Promise(resolve => {
			const bg = make('div', 'dc-dlg-bg'), box = make('div', 'dc-dlg');
			box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
			box.append(make('p', '', String(message || '')));
			const act = make('div', 'dc-dlg-act');
			const cancel = make('button', 'dc-dlg-btn', '取消'); cancel.type = 'button';
			const ok = make('button', 'dc-dlg-btn pri', '确定'); ok.type = 'button';
			act.append(cancel, ok); box.append(act); bg.append(box);
			const done = v => { document.removeEventListener('keydown', onK, true); bg.remove(); resolve(v); };
			const onK = e => { if (e.key === 'Escape') { e.preventDefault(); done(false); } else if (e.key === 'Enter') { e.preventDefault(); done(true); } };
			cancel.onclick = () => done(false); ok.onclick = () => done(true);
			bg.onclick = e => { if (e.target === bg) done(false); };
			document.addEventListener('keydown', onK, true);
			document.body.append(bg); ok.focus();
		});
	}
	function copyButton(text) {
		const button = action(make('button', ''), 'copy', '复制');
		button.onclick = async () => {
			try {
				await navigator.clipboard.writeText(text);
				action(button, 'check', '已复制');
				setTimeout(() => action(button, 'copy', '复制'), 1300);
			} catch {
				const ta = document.createElement('textarea');
				ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
				document.body.append(ta); ta.select();
				try { document.execCommand('copy'); action(button, 'check', '已复制'); setTimeout(() => action(button, 'copy', '复制'), 1300); } catch {}
				ta.remove();
			}
		};
		return button;
	}
	// Render text nodes only. In particular, never inject model HTML into the workbench.
	function replyText(node, text) {
		const blocks = text.split(/^```([^\n`]*)\n?/gm);
		for (let i = 0; i < blocks.length; i += 4) {
			for (const part of blocks[i].split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g)) {
				if (part.startsWith('`') && part.endsWith('`') && part.length > 2) node.append(make('code', '', part.slice(1, -1)));
				else if (part.startsWith('**') && part.endsWith('**') && part.length > 4) node.append(make('strong', '', part.slice(2, -2)));
				else node.append(part);
			}
			if (i + 2 < blocks.length) {
				const code = blocks[i + 2], bar = make('div', 'dc-code-head', blocks[i + 1].trim());
				bar.append(copyButton(code));
				node.append(bar, make('pre', '', code));
			}
		}
	}
	function updateReply(reply, parts) {
		// Reuse each disclosure across polls so reading earlier steps remains undisturbed.
		let index = 0, group, steps;
		for (const p of parts) {
			const prose = p.type === 'md' || p.type === 'warning';
			if (!prose && group) { steps.push(p); continue; }
			group = null;
			const type = prose ? p.type : 'steps';
			let item = reply.children[index++];
			if (item?.dataset.kind !== type) {
				const next = make(prose ? 'div' : 'details', 'dc-' + type);
				next.dataset.kind = type;
				if (item) item.replaceWith(next); else reply.append(next);
				item = next;
			}
			if (prose) {
				if (item.source !== p.text) { item.source = p.text; item.replaceChildren(); replyText(item, p.text); }
			} else {
				group = item; steps = group.steps = [p];
			}
		}
		while (reply.children.length > index) reply.lastChild.remove();
		for (const block of reply.querySelectorAll('.dc-steps')) {
			const list = block.steps, key = JSON.stringify(list);
			if (block.source === key) continue;
			block.source = key;
			const current = list.find(p => !p.done) || list.at(-1);
			const label = p => p.type === 'thinking' ? (p.done ? '思考' : '思考中…') : p.text;
			const time = p => Number.isFinite(p.seconds) ? ` · ${p.seconds}秒` : '';
			const summary = make('summary', '', list.length > 1 && list.every(p => p.done) ? `${list.length} 个步骤` : label(current) + time(current));
			if (list.some(p => p.type === 'failed')) summary.classList.add('dc-error');
			block.replaceChildren(summary);
			for (const p of list) {
				block.append(make('div', p.type === 'failed' ? 'dc-error' : '', label(p) + time(p)));
				if (p.type === 'thinking' && p.text) block.append(make('div', 'dc-detail', p.text));
			}
		}
	}
	// This controller deliberately has no chat, session or upload dependencies.
	// Keep the alpha layer in the same transformed wrapper as the live image.
	function screenInk({ root, stage, img, wrap, state, markBtn, dismiss, view, monSel }) {
		const layer = make('canvas', 'dc-screen-ink');
		layer.width = layer.height = 0;
		layer.setAttribute('aria-hidden', 'true'); wrap.append(layer);
		const clear = action(make('button', 'dc-ink-clear'), 'clearInk', '清空画面标注');
		clear.hidden = true; markBtn.after(clear);
		let editing, monitor, aspect;
		function placement() {
			const b = root.getBoundingClientRect(), s = stage.getBoundingClientRect(), r = img.getBoundingClientRect();
			const edges = [s.top-r.top, r.right-s.right, r.bottom-s.bottom, s.left-r.left];
			return { x:r.left-b.left-root.clientLeft, y:r.top-b.top-root.clientTop, w:r.width, h:r.height,
				clip:'inset(' + edges.map(n => Math.max(0,n)+'px').join(' ') + ')' };
		}
		function reset() {
			editing?.abort(); layer.width = layer.height = 0;
			clear.hidden = true; markBtn.classList.remove('dc-has-ink');
		}
		function loaded() {
			markBtn.disabled = !img.naturalWidth;
			if (monitor !== state.monitor || Math.abs(img.naturalWidth / img.naturalHeight - aspect) > .01) reset();
			monitor = state.monitor; aspect = img.naturalWidth / img.naturalHeight;
		}
		function finish() {
			editing = null; layer.hidden = false; clear.hidden = !layer.width;
			markBtn.classList.toggle('dc-has-ink', !!layer.width); root.classList.remove('dc-marking');
		}
		clear.onclick = () => { reset(); dismiss(true); };
		markBtn.onclick = () => {
			if (editing || !img.naturalWidth || root.querySelector('[data-allde-ink]')) return;
			dismiss(); view.cancel(); loaded();
			try {
				const source = window.allDeInk.snapshot(img);
				editing = new AbortController(); layer.hidden = true; root.classList.add('dc-marking');
				if (!window.allDeInk.open({ mount:root, source, placement, liveLayer:layer, title:'画面标注',
					doneLabel:'完成', signal:editing.signal, onClose:finish })) finish();
			} catch (error) { finish(); markBtn.title = error.message || '请等待电脑画面加载后再标注'; }
		};
		img.addEventListener('load', loaded); monSel.addEventListener('change', reset); loaded();
		return { reset, dispose() {
			img.removeEventListener('load', loaded); monSel.removeEventListener('change', reset);
			layer.remove(); clear.remove(); markBtn.onclick = null;
		} };
	}

	// Freeze only the remote desktop, never the chat or the surrounding page.
	// On release, give the editor a new canvas containing *only* the selected
	// pixels. Undo and resize must not be able to reveal the rest of the screen.
	function selectDesktopRegion({ root, img, signal, commit, onClose, report }) {
		if (signal.aborted || root.querySelector('[data-allde-ink]')) return false;
		const frame = window.allDeInk.snapshot(img);
		const cover = make('div','dc-region'); cover.tabIndex = -1;
		cover.dataset.alldeInk = 'region'; cover.setAttribute('role','dialog');
		cover.setAttribute('aria-label','拖动框选截图区域，Esc 取消');
		const hint = make('div','dc-region-tip','拖动框选截图区域 · Esc 或右键取消');
		const cancel = make('button','dc-region-cancel','取消');
		const box = make('div','dc-region-box'); box.hidden = true;
		const siblings = [...root.children].filter(el => !el.inert);
		const previous = document.activeElement;
		for (const el of siblings) el.inert = true;
		cover.append(frame, box, hint, cancel); root.append(cover);
		let start, editing = false, closed = false;
		function layout() {
			const k = Math.min(cover.clientWidth/frame.width,cover.clientHeight/frame.height);
			const w = frame.width*k, h = frame.height*k;
			const x = (cover.clientWidth-w)/2, y = (cover.clientHeight-h)/2;
			Object.assign(frame.style,{width:w+'px',height:h+'px',left:x+'px',top:y+'px'});
			return { x,y,k };
		}
		let lastSize;
		const observer = new ResizeObserver(() => {
			const size = cover.clientWidth + ':' + cover.clientHeight;
			if (lastSize && lastSize !== size && !editing) { start = null; box.hidden = true; hint.hidden = false; }
			lastSize = size; layout();
		});
		function close() {
			if (closed) return;
			closed = true; signal.removeEventListener('abort',close); observer.disconnect(); cover.remove(); frame.width = 0;
			for (const el of siblings) el.inert = false;
			if (previous?.isConnected) previous.focus({preventScroll:true});
			onClose();
		}
		function point(e) {
			const r = frame.getBoundingClientRect();
			return { x:clamp(Math.round((e.clientX-r.left)*frame.width/r.width),frame.width),
				y:clamp(Math.round((e.clientY-r.top)*frame.height/r.height),frame.height) };
		}
		function selection(e) {
			const p = point(e);
			return { x:Math.min(start.x,p.x),y:Math.min(start.y,p.y),w:Math.abs(start.x-p.x),h:Math.abs(start.y-p.y) };
		}
		function place(rect) {
			const {x,y,k} = layout();
			return { x:x+rect.x*k, y:y+rect.y*k, w:rect.w*k, h:rect.h*k };
		}
		frame.onpointerdown = e => {
			if (editing || start || e.button !== 0 || !e.isPrimary) return;
			e.preventDefault(); frame.setPointerCapture(e.pointerId);
			start = { ...point(e), id:e.pointerId }; hint.hidden = true;
		};
		frame.onpointermove = e => {
			if (start?.id !== e.pointerId) return;
			const rect = selection(e), {x,y,w,h} = place(rect);
			box.hidden = false; box.dataset.size = rect.w+' × '+rect.h;
			Object.assign(box.style,{ left:x+'px',top:y+'px',width:w+'px',height:h+'px' });
		};
		frame.onlostpointercapture = frame.onpointercancel = e => {
			if (start?.id === e.pointerId) { start = null; box.hidden = true; hint.hidden = false; }
		};
		frame.onpointerup = e => {
			if (start?.id !== e.pointerId) return;
			const rect = selection(e); start = null; box.hidden = true;
			if (rect.w < 4 || rect.h < 4) { hint.hidden = false; return; }
			const source = make('canvas',''); source.width = rect.w; source.height = rect.h;
			source.getContext('2d').drawImage(frame,rect.x,rect.y,rect.w,rect.h,0,0,rect.w,rect.h);
			editing = true; cancel.hidden = true; frame.style.filter = 'brightness(.5)';
			try {
				if (!window.allDeInk.open({mount:cover,source,signal,placement:() => place(rect),title:'区域截图',
					doneLabel:'完成',maxBytes:6*1024*1024,commit,onClose:close})) close();
			} catch (error) { close(); report(error); }
		};
		cancel.onclick = close;
		cover.onkeydown = e => { e.stopPropagation(); if (!editing && e.key === 'Escape') { e.preventDefault(); close(); } };
		cover.oncontextmenu = e => { e.preventDefault(); if (!editing) close(); };
		for (const name of ['pointerdown','pointermove','pointerup','click','dblclick','wheel','keyup']) cover.addEventListener(name,e=>e.stopPropagation());
		signal.addEventListener('abort',close,{once:true}); layout(); observer.observe(cover); cover.focus({preventScroll:true});
		return true;
	}
	function installDcAudioViz(root, getTarget) {
		const cvs = make('canvas', 'dc-audio-viz');
		cvs.setAttribute('aria-hidden', 'true');
		const ctx = cvs.getContext('2d');
		let active = false, mode = 'user', curLv = 0, tgtLv = 0, prevInLv = 0, raf = 0, phase = 0, lastAt = 0, lastSpawnAt = 0;
		let bLow = 0, bMid = 0, bHigh = 0, tLow = 0, tMid = 0, tHigh = 0;
		const ripples = [];

		function rrPath(g, x, y, w, h, rad) {
			const r = Math.max(0, Math.min(rad, w / 2, h / 2));
			g.beginPath();
			g.moveTo(x + r, y);
			g.arcTo(x + w, y, x + w, y + h, r);
			g.arcTo(x + w, y + h, x, y + h, r);
			g.arcTo(x, y + h, x, y, r);
			g.arcTo(x, y, x + w, y, r);
			g.closePath();
		}
		function sampleRoundedPerim(x, y, w, h, rad, u) {
			const r = Math.max(0, Math.min(rad, w / 2, h / 2));
			const sw = Math.max(0, w - 2 * r), sh = Math.max(0, h - 2 * r);
			const arc = 0.5 * Math.PI * r;
			const total = 2 * (sw + sh) + 4 * arc;
			if (total <= 0.001) return [x + w / 2, y, 0, -1];
			let d = (((u % 1) + 1) % 1) * total;
			if (d < sw) return [x + r + d, y, 0, -1];
			d -= sw;
			if (d < arc) { const a = -Math.PI / 2 + (d / arc) * (Math.PI / 2); return [x + w - r + Math.cos(a) * r, y + r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }
			d -= arc;
			if (d < sh) return [x + w, y + r + d, 1, 0];
			d -= sh;
			if (d < arc) { const a = (d / arc) * (Math.PI / 2); return [x + w - r + Math.cos(a) * r, y + h - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }
			d -= arc;
			if (d < sw) return [x + w - r - d, y + h, 0, 1];
			d -= sw;
			if (d < arc) { const a = Math.PI / 2 + (d / arc) * (Math.PI / 2); return [x + r + Math.cos(a) * r, y + h - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }
			d -= arc;
			if (d < sh) return [x, y + h - r - d, -1, 0];
			d -= sh;
			const a = Math.PI + (arc > 0 ? (d / arc) * (Math.PI / 2) : 0);
			return [x + r + Math.cos(a) * r, y + r + Math.sin(a) * r, Math.cos(a), Math.sin(a)];
		}
		function traceWaveRing(g, rect, circle, rad, baseDist, waveAmp, k1, k2, ph, seed) {
			const N = circle ? 96 : 180;
			g.beginPath();
			for (let i = 0; i <= N; i++) {
				const u = i / N;
				const w1 = Math.sin(u * Math.PI * 2 * k1 + ph + seed);
				const w2 = Math.sin(u * Math.PI * 2 * k2 - ph * 1.35 + seed * 1.7);
				const disp = baseDist + waveAmp * (w1 * 0.62 + w2 * 0.38);
				if (circle) {
					const ang = u * Math.PI * 2 - Math.PI / 2;
					const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
					const r0 = Math.min(rect.width, rect.height) / 2 + disp;
					const px = cx + Math.cos(ang) * r0, py = cy + Math.sin(ang) * r0;
					if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
				} else {
					const [bx, by, nx, ny] = sampleRoundedPerim(rect.left, rect.top, rect.width, rect.height, rad, u);
					const px = bx + nx * disp, py = by + ny * disp;
					if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
				}
			}
			g.closePath();
		}
		function spawnRipple(now, strength, circle) {
			if (ripples.length >= 5) ripples.shift();
			ripples.push({ born: now, life: circle ? 820 : 900, strength: Math.min(1, Math.max(0.22, strength)), seed: Math.random() * Math.PI * 2 });
			lastSpawnAt = now;
		}
		function tick() {
			raf = 0;
			const now = performance.now();
			if (Date.now() - lastAt > 620) { active = false; tgtLv = 0; tLow = tMid = tHigh = 0; }
			curLv += (tgtLv - curLv) * 0.26;
			bLow += (tLow - bLow) * 0.28;
			bMid += (tMid - bMid) * 0.28;
			bHigh += (tHigh - bHigh) * 0.28;
			phase += 0.045 + curLv * 0.075;
			for (let i = ripples.length - 1; i >= 0; i--) {
				if (now - ripples[i].born >= ripples[i].life) ripples.splice(i, 1);
			}
			const target = getTarget();
			const circle = target?.shape === 'circle';
			if (active && curLv > 0.035 && target) {
				const interval = Math.max(155, 315 - curLv * 145);
				if (now - lastSpawnAt >= interval) spawnRipple(now, curLv, circle);
			}
			if ((!active && curLv < 0.01 && ripples.length === 0) || !target || !root.isConnected) {
				curLv = 0; ripples.length = 0;
				cvs.style.opacity = '0';
				ctx.clearRect(0, 0, cvs.width, cvs.height);
				if (active && target && root.isConnected) raf = requestAnimationFrame(tick);
				return;
			}
			const rootRect = root.getBoundingClientRect();
			const rawRect = target.el.getBoundingClientRect();
			if (rootRect.width < 20 || rootRect.height < 20 || rawRect.width < 8 || rawRect.height < 8) {
				raf = requestAnimationFrame(tick); return;
			}
			cvs.style.opacity = '1';
			const dpr = window.devicePixelRatio || 1;
			const W = Math.max(1, Math.round(rootRect.width * dpr)), H = Math.max(1, Math.round(rootRect.height * dpr));
			if (cvs.width !== W || cvs.height !== H) { cvs.width = W; cvs.height = H; }
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, rootRect.width, rootRect.height);

			const rect = { left: rawRect.left - rootRect.left, top: rawRect.top - rootRect.top, width: rawRect.width, height: rawRect.height };
			const rad = circle ? Math.min(rect.width, rect.height) / 2 : (target.radius || 10);
			const cMain = mode === 'ai' ? [116, 158, 255] : [58, 152, 250];
			const cSoft = mode === 'ai' ? [178, 198, 255] : [132, 206, 255];

			ctx.save();
			ctx.beginPath();
			ctx.rect(0, 0, rootRect.width, rootRect.height);
			if (circle) {
				ctx.moveTo(rect.left + rect.width - 1, rect.top + rect.height / 2);
				ctx.arc(rect.left + rect.width / 2, rect.top + rect.height / 2, Math.max(1, Math.min(rect.width, rect.height) / 2 - 1), 0, Math.PI * 2, true);
			} else {
				const ix = rect.left + 1, iy = rect.top + 1, iw = Math.max(2, rect.width - 2), ih = Math.max(2, rect.height - 2), ir = Math.max(0, rad - 1);
				ctx.moveTo(ix + ir, iy);
				ctx.arcTo(ix, iy, ix, iy + ih, ir);
				ctx.arcTo(ix, iy + ih, ix + iw, iy + ih, ir);
				ctx.arcTo(ix + iw, iy + ih, ix + iw, iy, ir);
				ctx.arcTo(ix + iw, iy, ix, iy, ir);
				ctx.closePath();
			}
			ctx.clip('evenodd');

			const k1 = circle ? 3 : 8, k2 = circle ? 5 : 13;
			const maxSpread = 12.2;
			for (let i = 0; i < ripples.length; i++) {
				const rp = ripples[i];
				const p = Math.min(1, Math.max(0, (now - rp.born) / rp.life));
				const easeOut = 1 - Math.pow(1 - p, 2.35);
				const dist = 0.6 + easeOut * maxSpread * (0.65 + 0.35 * rp.strength);
				const alpha = Math.min(1, p * 5.5) * Math.pow(1 - p, 1.65) * (0.26 + rp.strength * 0.56);
				if (alpha < 0.012) continue;
				const wobble = (1 - p) * rp.strength * (circle ? 1.55 : 1.42);
				traceWaveRing(ctx, rect, circle, rad, dist, wobble, k1, k2, phase * 0.9, rp.seed);
				ctx.strokeStyle = `rgba(${cMain[0]},${cMain[1]},${cMain[2]},${alpha.toFixed(3)})`;
				ctx.lineWidth = Math.max(0.92, (1.88 - p * 0.95) * (0.85 + rp.strength * 0.3));
				ctx.stroke();
			}
			if (curLv > 0.012) {
				const glowA = Math.min(0.35, 0.06 + curLv * 0.29);
				ctx.strokeStyle = `rgba(${cMain[0]},${cMain[1]},${cMain[2]},${glowA.toFixed(3)})`;
				ctx.lineWidth = 1.8 + curLv * 4.2;
				if (circle) {
					ctx.beginPath();
					ctx.arc(rect.left + rect.width / 2, rect.top + rect.height / 2, Math.min(rect.width, rect.height) / 2, 0, Math.PI * 2);
					ctx.stroke();
				} else {
					rrPath(ctx, rect.left, rect.top, rect.width, rect.height, rad);
					ctx.stroke();
				}
				const waveAmp1 = (0.35 + bLow * 1.48 + bMid * 0.9) * Math.min(1, curLv * 1.35);
				const waveAmp2 = (0.25 + bMid * 1.12 + bHigh * 1.18) * Math.min(1, curLv * 1.25);
				traceWaveRing(ctx, rect, circle, rad, 1.15 + curLv * 1.6, waveAmp2, k1 + 2, k2 + 3, -phase * 1.25, 1.9);
				ctx.strokeStyle = `rgba(${cSoft[0]},${cSoft[1]},${cSoft[2]},${Math.min(0.62, 0.16 + curLv * 0.48).toFixed(3)})`;
				ctx.lineWidth = 1.18;
				ctx.stroke();
				traceWaveRing(ctx, rect, circle, rad, 0.5 + curLv * 0.9, waveAmp1, k1, k2, phase, 0);
				ctx.strokeStyle = `rgba(${cSoft[0]},${cSoft[1]},${cSoft[2]},${Math.min(0.92, 0.35 + curLv * 0.58).toFixed(3)})`;
				ctx.lineWidth = 1.58;
				ctx.stroke();
			}
			ctx.restore();
			raf = requestAnimationFrame(tick);
		}
		return {
			el: cvs,
			push(v) {
				const now = performance.now();
				lastAt = Date.now();
				active = !!(v && v.active && Number(v.level) > 0.01);
				if (v && v.mode) mode = v.mode === 'ai' ? 'ai' : 'user';
				const lv = active ? Math.min(1, Math.max(0, Number(v.level) || 0)) : 0;
				const t = getTarget();
				if (active && t && ((lv - prevInLv > 0.075 && now - lastSpawnAt > 95) || (ripples.length === 0 && lv > 0.04))) {
					spawnRipple(now, lv, t.shape === 'circle');
				}
				prevInLv = lv; tgtLv = lv;
				const arr = v && Array.isArray(v.bands) ? v.bands : null;
				if (active && arr && arr.length >= 4) {
					tLow = Math.min(1, ((Number(arr[0]) || 0) + (Number(arr[1]) || 0)) / 2);
					tMid = Math.min(1, ((Number(arr[2]) || 0) + (Number(arr[3]) || 0) + (Number(arr[4]) || 0)) / 3);
					tHigh = Math.min(1, ((Number(arr[5]) || 0) + (Number(arr[6]) || 0) + (Number(arr[7]) || 0)) / 3);
				} else {
					tLow = tMid = tHigh = active ? lv * 0.65 : 0;
				}
				if (!raf) raf = requestAnimationFrame(tick);
			}
		};
	}

	// The viewer owns the outer window and the draggable Skydive Floating Ball.
	// Inside the panel we mount the exact desktop floatball document (`panel.html#viewer`).
	function conversationPanel({ root, dock, chatBtn, dismiss, viewerChat, canChoose, canApprove, canVoice, panelUrl, screenBounds, img, view }) {
		dock.className = 'dc-dock dc-assistant dc-collapsed';
		dock.setAttribute('role', 'region'); dock.setAttribute('aria-label', '临时对话');
		const dragAnchor = make('div', 'dc-drag-proxy'); dragAnchor.hidden = true;
		const checks = make('div', 'dc-checks');
		const notice = make('div', 'dc-panel-status'); notice.setAttribute('role', 'status');
		dock.replaceChildren(dragAnchor, notice, checks);

		const bounds = () => {
			const r = root.getBoundingClientRect(), v = screenBounds();
			const x = Math.max(0, v.x - r.left), y = Math.max(root.querySelector('.dc-bar')?.offsetHeight || 0, v.y - r.top);
			return { x, y, w: Math.max(0, Math.min(r.right, v.x + v.w) - r.left - x), h: Math.max(0, Math.min(r.bottom, v.y + v.h) - r.top - y), left: r.left, top: r.top };
		};
		let dockedMode = false, collapsed = true, ballHidden = false, liveVoiceOn = false;
		const panel = movable(dock, dragAnchor, bounds, on => {
			dockedMode = !on;
			tools?.syncDockBtn?.(dockedMode);
		});

		// ---- 桌面同款可拖拽悬浮球 + 实时语音字幕气泡 + 右键菜单 ----
		const ballWrap = make('div', 'dc-floatball-wrap');
		ballWrap.hidden = true;
		const ballBtn = make('button', 'dc-floatball');
		ballBtn.setAttribute('aria-label', 'AllDe 悬浮球（单击展开对话 · 右键菜单）');
		ballBtn.title = 'AllDe 悬浮球 · 单击展开对话 · 右键菜单';
		ballBtn.innerHTML = '<svg class="dc-fb-ic" viewBox="0 0 18 18" aria-hidden="true"><path d="M6.4 5.5L3 9l3.4 3.5M11.6 5.5L15 9l-3.4 3.5"/><path d="M10.1 4.6L7.9 13.4"/></svg><svg class="dc-fb-ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="tr" cx="20" cy="20" r="18.6"/><circle class="ar" cx="20" cy="20" r="18.6"/></svg><span class="dc-fb-vdot" aria-hidden="true"></span>';
		const ballCap = make('div', 'dc-ball-caption');
		ballCap.hidden = true;
		ballWrap.append(ballCap, ballBtn);

		const ballMenu = make('div', 'dc-ball-menu');
		ballMenu.setAttribute('role', 'menu');
		ballMenu.hidden = true;

		let ballPos = null;
		try {
			const saved = JSON.parse(localStorage.getItem('allde.dc.ballPos') || 'null');
			if (saved && typeof saved.rx === 'number' && typeof saved.ry === 'number') ballPos = saved;
		} catch {}

		function placeBall() {
			const b = bounds();
			if (b.w < 48 || b.h < 48) return;
			const size = 40, pad = 16;
			const defX = b.x + Math.max(pad, b.w - size - 22);
			const defY = b.y + Math.max(pad, b.h - size - 24);
			const x = ballPos ? clamp(b.x + ballPos.rx * Math.max(1, b.w - size), b.x + b.w - size - 10, b.x + 10) : defX;
			const y = ballPos ? clamp(b.y + ballPos.ry * Math.max(1, b.h - size), b.y + b.h - size - 10, b.y + 10) : defY;
			ballWrap.style.left = Math.round(x) + 'px';
			ballWrap.style.top = Math.round(y) + 'px';
			ballCap.classList.toggle('align-right', (x - b.x) < Math.min(280, b.w * 0.45));
		}

		let ballDrag = null;
		ballBtn.addEventListener('pointerdown', e => {
			if (e.button !== 0 || !e.isPrimary) return;
			e.preventDefault(); e.stopPropagation();
			closeBallMenu();
			const x0 = parseFloat(ballWrap.style.left) || 0, y0 = parseFloat(ballWrap.style.top) || 0;
			ballDrag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0, y0, moved: false };
			ballBtn.classList.add('dragging');
			try { ballBtn.setPointerCapture(e.pointerId); } catch {}
		});
		ballBtn.addEventListener('pointermove', e => {
			if (!ballDrag || ballDrag.id !== e.pointerId) return;
			const dx = e.clientX - ballDrag.sx, dy = e.clientY - ballDrag.sy;
			if (!ballDrag.moved && Math.hypot(dx, dy) > 5) ballDrag.moved = true;
			if (!ballDrag.moved) return;
			const b = bounds(), size = 40;
			const nx = clamp(ballDrag.x0 + dx, b.x + b.w - size - 8, b.x + 8);
			const ny = clamp(ballDrag.y0 + dy, b.y + b.h - size - 8, b.y + 8);
			ballWrap.style.left = Math.round(nx) + 'px';
			ballWrap.style.top = Math.round(ny) + 'px';
			ballPos = { rx: (nx - b.x) / Math.max(1, b.w - size), ry: (ny - b.y) / Math.max(1, b.h - size) };
			ballCap.classList.toggle('align-right', (nx - b.x) < Math.min(280, b.w * 0.45));
		});
		const endBallDrag = e => {
			if (!ballDrag || (e?.pointerId != null && ballDrag.id !== e.pointerId)) return;
			const wasMoved = ballDrag.moved;
			ballDrag = null;
			ballBtn.classList.remove('dragging');
			if (wasMoved && ballPos) {
				try { localStorage.setItem('allde.dc.ballPos', JSON.stringify(ballPos)); } catch {}
			} else if (e?.type === 'pointerup') {
				openFromBall();
			}
		};
		ballBtn.addEventListener('pointerup', endBallDrag);
		ballBtn.addEventListener('pointercancel', endBallDrag);
		ballBtn.addEventListener('lostpointercapture', endBallDrag);

		function closeBallMenu() {
			if (ballMenu.hidden) return;
			ballMenu.hidden = true;
			ballBtn.classList.remove('menu-open');
		}
		async function toggleLiveVoiceFromHost(next) {
			if (!canVoice()) return;
			ensureFrameLoaded();
			for (let i = 0; i < 40 && !ui; i++) await new Promise(r => setTimeout(r, 40));
			if (ui?.setLiveVoice) await ui.setLiveVoice(next, true);
		}
		function openBallMenu(cx, cy) {
			if (!allowed) return;
			ballMenu.replaceChildren();
			const addRow = (svgHtml, label, onClick, swState) => {
				const row = make('div', 'dc-bm-item' + (typeof swState === 'boolean' ? ' sw-item' + (swState ? ' on' : '') : ''));
				row.setAttribute('role', typeof swState === 'boolean' ? 'menuitemcheckbox' : 'menuitem');
				if (typeof swState === 'boolean') row.setAttribute('aria-checked', String(swState));
				row.innerHTML = `${svgHtml}<span class="lb"></span>${typeof swState === 'boolean' ? '<span class="oc-sw" aria-hidden="true"></span>' : ''}`;
				row.querySelector('.lb').textContent = label;
				row.onclick = async ev => {
					ev.stopPropagation();
					if (typeof swState === 'boolean') {
						const next = !row.classList.contains('on');
						row.classList.toggle('on', next);
						row.setAttribute('aria-checked', String(next));
						await onClick(next);
						row.classList.toggle('on', liveVoiceOn);
						row.setAttribute('aria-checked', String(liveVoiceOn));
						return;
					}
					closeBallMenu();
					onClick();
				};
				ballMenu.appendChild(row);
			};
			if (canVoice()) {
				addRow('<svg viewBox="0 0 16 16"><path d="M8 2.3v11.4M5 4.8v6.4M11 4.8v6.4M2.4 6.8v2.4M13.6 6.8v2.4"/></svg>', '语音', next => toggleLiveVoiceFromHost(next), liveVoiceOn);
				ballMenu.appendChild(make('div', 'dc-bm-sep'));
			}
			addRow('<svg viewBox="0 0 16 16"><path d="M2.5 3.2h11a1 1 0 0 1 1 1v6.4a1 1 0 0 1-1 1H6.6L3.4 14v-2.4H2.5a1 1 0 0 1-1-1V4.2a1 1 0 0 1 1-1z"/></svg>', collapsed ? '展开对话面板' : '收起对话面板', () => collapsed ? openFromBall() : hide());
			addRow('<svg viewBox="0 0 16 16"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>', '新建临时对话', () => { openFromBall(); ui?.newChat?.(); });
			addRow('<svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="1.3"/><path d="M9.5 2.5v11"/></svg>', dockedMode ? '切换为自由浮动面板' : '停靠在右侧栏', () => { toggleDockMode(); if (collapsed) open(); });
			ballMenu.appendChild(make('div', 'dc-bm-sep'));
			addRow('<svg viewBox="0 0 16 16"><path d="M2.1 8s2.2-3.8 5.9-3.8S13.9 8 13.9 8s-2.2 3.8-5.9 3.8S2.1 8 2.1 8z"/><circle cx="8" cy="8" r="1.7"/><path d="M3 13L13 3"/></svg>', '隐藏悬浮球（顶栏「对话」可重开）', () => { ballHidden = true; sync(); });

			ballMenu.hidden = false;
			ballBtn.classList.add('menu-open');
			const b = bounds(), rr = root.getBoundingClientRect();
			const mw = ballMenu.offsetWidth || 214, mh = ballMenu.offsetHeight || 168;
			let lx = cx - rr.left, ty = cy - rr.top;
			if (lx + mw > b.x + b.w - 8) lx = Math.max(b.x + 8, lx - mw);
			if (ty + mh > b.y + b.h - 8) ty = Math.max(b.y + 8, ty - mh);
			ballMenu.style.left = Math.round(lx) + 'px';
			ballMenu.style.top = Math.round(ty) + 'px';
		}
		ballBtn.addEventListener('contextmenu', e => {
			e.preventDefault(); e.stopPropagation();
			openBallMenu(e.clientX, e.clientY);
		});
		root.addEventListener('pointerdown', e => {
			if (!ballMenu.hidden && !ballMenu.contains(e.target) && !ballBtn.contains(e.target)) closeBallMenu();
		}, true);

		const audioViz = installDcAudioViz(root, () => {
			if (!allowed) return null;
			if (!ballMenu.hidden) return { el: ballMenu, shape: 'rect', radius: 6 };
			if (!collapsed && !dockedMode) return { el: dock, shape: 'rect', radius: 10 };
			if (!ballWrap.hidden) return { el: ballBtn, shape: 'circle', radius: 20 };
			return null;
		});

		let allowed = false, frame, ui, tools, session, editor, lastCheck, permissions, iframeDragCleanup;
		const visible = () => allowed && !collapsed && !!dock.getClientRects().length && !document.hidden;
		const valid = s => !!s && allowed && s === session;
		const stale = () => Error('对话已变更，请重新操作。');

		function placeFloatingNearBall() {
			const b = bounds();
			if (b.w < 200 || b.h < 200) return;
			const w = Math.min(404, Math.max(320, b.w - 20));
			const h = Math.min(568, Math.max(320, b.h - 20));
			const bx = parseFloat(ballWrap.style.left) || (b.x + b.w - 62);
			const by = parseFloat(ballWrap.style.top) || (b.y + b.h - 64);
			const x = clamp(bx + 40 - w, b.x + b.w - w - 10, b.x + 10);
			const y = clamp(by + 40 - h, b.y + b.h - h - 10, b.y + 10);
			panel.place({ x, y, w, h });
		}
		function toggleDockMode() {
			if (dockedMode) {
				dockedMode = false;
				placeFloatingNearBall();
			} else {
				dockedMode = true;
				panel.reset();
			}
			tools?.syncDockBtn?.(dockedMode);
		}
		function bindIframeHeaderDrag(titleEl) {
			iframeDragCleanup?.();
			iframeDragCleanup = null;
			if (!titleEl) return;
			let drag = null;
			const onDown = e => {
				if (dockedMode || e.button !== 0 || !e.isPrimary || e.target.closest('button,input,select,a')) return;
				e.preventDefault();
				const fr = frame.getBoundingClientRect(), b = bounds(), dr = dock.getBoundingClientRect();
				drag = {
					id: e.pointerId,
					sx: fr.left + e.clientX,
					sy: fr.top + e.clientY,
					box: { x: dr.left - b.left, y: dr.top - b.top, w: dr.width, h: dr.height }
				};
				titleEl.classList.add('dragging');
				try { titleEl.setPointerCapture(e.pointerId); } catch {}
			};
			const onMove = e => {
				if (!drag || drag.id !== e.pointerId || !frame) return;
				const fr = frame.getBoundingClientRect();
				const cx = fr.left + e.clientX, cy = fr.top + e.clientY;
				const dx = cx - drag.sx, dy = cy - drag.sy;
				if (Math.abs(dx) + Math.abs(dy) > 2) {
					panel.place({ ...drag.box, x: drag.box.x + dx, y: drag.box.y + dy });
				}
			};
			const onEnd = e => {
				if (!drag || (e?.pointerId != null && drag.id !== e.pointerId)) return;
				drag = null;
				titleEl.classList.remove('dragging');
			};
			titleEl.addEventListener('pointerdown', onDown);
			titleEl.addEventListener('pointermove', onMove);
			titleEl.addEventListener('pointerup', onEnd);
			titleEl.addEventListener('pointercancel', onEnd);
			titleEl.addEventListener('lostpointercapture', onEnd);
			iframeDragCleanup = () => {
				titleEl.removeEventListener('pointerdown', onDown);
				titleEl.removeEventListener('pointermove', onMove);
				titleEl.removeEventListener('pointerup', onEnd);
				titleEl.removeEventListener('pointercancel', onEnd);
				titleEl.removeEventListener('lostpointercapture', onEnd);
			};
		}

		function updateVoiceCaption(payload) {
			if (!payload || !payload.active || !liveVoiceOn || !collapsed) {
				ballCap.hidden = true;
				ballCap.replaceChildren();
				return;
			}
			ballCap.replaceChildren();
			if (payload.userText) {
				const u = make('div', 'dc-cap-row dc-cap-u');
				u.append(make('span', 'dc-cap-tag', '你'), make('span', 'dc-cap-tx', payload.userText));
				ballCap.appendChild(u);
			}
			const sub = payload.aiText || payload.status || '';
			if (sub) {
				const a = make('div', 'dc-cap-row dc-cap-a');
				a.append(make('span', 'dc-cap-tag', payload.aiText ? 'AI' : '·'), make('span', 'dc-cap-tx', sub));
				ballCap.appendChild(a);
			}
			ballCap.hidden = !ballCap.childElementCount;
		}

		function constrain() {
			placeBall();
			if (collapsed) return;
			const r = root.getBoundingClientRect(), v = screenBounds();
			dock.style.setProperty('--dc-lift', Math.max(0, r.bottom - v.y - v.h) + 'px');
			if (!dockedMode) {
				if (!panel.placed) placeFloatingNearBall();
				else panel.constrain();
			}
			if (ui && visible() && !ui.S.visible) { ui.S.visible = true; ui.poll(true); tools.autosize(); }
		}
		function sync() {
			const busy = !!ui?.S.running;
			chatBtn.classList.toggle('dc-running', busy);
			chatBtn.setAttribute('aria-expanded', String(!collapsed));
			dock.classList.toggle('dc-collapsed', collapsed);
			ballBtn.classList.toggle('busy', busy);
			ballBtn.classList.toggle('voice-on', liveVoiceOn);
			ballBtn.title = liveVoiceOn ? 'AllDe 悬浮球 · 实时语音已开启（直接说话即可操控 · 右键菜单）' : 'AllDe 悬浮球 · 单击展开对话 · 右键菜单';
			ballWrap.hidden = !allowed || ballHidden || !collapsed;
			if (!ballWrap.hidden) placeBall();
			if (!collapsed) updateVoiceCaption(null);
		}
		function focus() {
			if (visible() && !editor && !matchMedia('(pointer: coarse)').matches) frame?.contentDocument?.getElementById('input')?.focus({ preventScroll: true });
		}
		function release(key) {
			const s = session;
			if (!s || s.key !== key) return;
			session = undefined; editor?.abort(); editor = null;
			checks.replaceChildren(); lastCheck = ''; notice.textContent = '';
			if (s.handle) void viewerChat({ action: 'release', handle: s.handle }).catch(() => {});
		}
		function begin(key) {
			release(session?.key);
			session = { key, options: new Map(), sent: [], models: [], readSeq: 0 };
		}
		async function request(s, action, data = {}) {
			if (!valid(s)) throw stale();
			if (!s.handle) {
				s.opening ??= Promise.resolve().then(() => viewerChat({ action: 'open' })).then(({ handle }) => {
					if (!handle) throw Error('暂时无法创建对话。');
					if (!valid(s)) { void viewerChat({ action: 'release', handle }).catch(() => {}); throw stale(); }
					s.handle = handle;
				}).finally(() => { s.opening = undefined; });
				await s.opening;
			}
			if (!valid(s)) throw stale();
			if (action === 'answer' && !canApprove() || (action === 'models' || action === 'modelConfig' || data.modelId) && !canChoose()) throw Error('对话权限已变更。');
			const result = await viewerChat({ ...data, action, handle: s.handle });
			if (!valid(s)) throw stale();
			return result;
		}
		function theme() {
			const css = getComputedStyle(root), color = key => css.getPropertyValue('--vscode-' + key).trim() || undefined;
			const light = root.closest('.vs, .hc-light, [data-theme="light"], .light') || css.colorScheme === 'light';
			return { themeKind: light ? 1 : 2, themeColors: { page: color('editor-background'), fg: color('foreground'),
				mu: color('descriptionForeground'), bd: color('panel-border'), hv: color('toolbar-hoverBackground'),
				menu: color('menu-background'), inp: color('input-background'), inpBd: color('input-border'),
				ac: color('button-background'), acFg: color('button-foreground'), link: color('textLink-foreground') } };
		}
		function questions(s, items) {
			const signature = JSON.stringify(items);
			if (lastCheck === signature) return;
			lastCheck = signature;
			checks.replaceChildren(...items.map(item => confirmation(item, async answer => {
				if (!valid(s) || !canApprove() || signature !== lastCheck) return;
				try { await request(s, 'answer', answer); if (valid(s)) ui.poll(true); }
				catch (e) { if (valid(s)) tools.toast(e.message, true); }
			})));
		}
		async function read(s) {
			const seq = ++s.readSeq, data = await request(s, 'read');
			if (seq !== s.readSeq) throw stale();
			const pending = canApprove() ? data.approvals || [] : [];
			questions(s, pending.filter(a => a.questions?.length));
			const approvals = pending.filter(a => !a.questions?.length).map(a => ({ ...a, sessionResource: s.key }));
			const desktopPrompts = canApprove() && Array.isArray(data.desktopPrompts) ? data.desktopPrompts : [];
			const controlPrompts = canApprove() && Array.isArray(data.controlPrompts) ? data.controlPrompts : [];
			const turns = (data.turns || []).map((turn, i, all) => {
				const state = turn.cancelled ? 'cancelled' : turn.error ? 'failed' : i !== all.length - 1 ? 'complete' :
					pending.length || desktopPrompts.length || controlPrompts.length || data.awaitingApproval ? 'input' : data.busy ? 'pending' : 'complete';
				const localSent = s.sent[i] || {};
				return {
					...localSent,
					...turn,
					model: turn.model || localSent.model || '',
					attachments: turn.attachments?.length ? turn.attachments : localSent.attachments,
					id: turn.id || String(i + 1),
					state
				};
			});
			notice.textContent = data.awaitingApproval ? '等待有权限的用户确认' : '';
			return { chat: { key: s.key, own: true, turns, running: !!data.busy }, sessionResource: s.key, approvals, desktopPrompts, controlPrompts };
		}
		async function api(path, body = {}) {
			const s = session, url = new URL(path, location.origin);
			const p = url.pathname;
			const key = p === '/fb/api/setting' ? (body.chatKey || body.key) : (body.key || body.draftKey || url.searchParams.get('key'));
			if (!valid(s) || (key && key !== s.key)) throw stale();
			switch (p) {
				case '/fb/api/state': {
					const fallbackTheme = theme();
					try {
						const st = await request(s, 'state', { model: url.searchParams.get('model') || '' });
						s.models = canChoose() && Array.isArray(st.models) ? st.models : [];
						return {
							...fallbackTheme,
							...st,
							themeColors: st.themeColors || fallbackTheme.themeColors,
							models: s.models,
							model: canChoose() ? (host.selection || st.model || '') : ''
						};
					} catch (e) {
						if (!valid(s)) throw e;
						return { ...fallbackTheme, settings: { quickPrompts: [] }, models: s.models, model: canChoose() ? host.selection : '' };
					}
				}
				case '/fb/api/chat': return read(s);
				case '/fb/api/prompts': return canApprove() ? request(s, 'prompts') : { prompts: [], controlPrompts: [] };
				case '/fb/api/prompt-resolve':
					if (!canApprove()) throw Error('没有审批权限。');
					return request(s, 'promptResolve', { body });
				case '/fb/api/control-approve':
					if (!canApprove()) throw Error('没有审批权限。');
					return request(s, 'controlApprove', { body });
				case '/fb/api/model-config': {
					if (!canChoose()) return { sections: [] };
					const model = url.searchParams.get('model') || '';
					const cfg = await request(s, 'modelConfig', { model });
					const saved = s.options.get(model);
					if (saved && Array.isArray(cfg?.sections)) {
						for (const sec of cfg.sections) for (const row of sec.group === 'ocToggle' ? sec.toggles || [] : [sec]) {
							if (Object.hasOwn(saved, row.key)) row.value = saved[row.key];
						}
					}
					return cfg;
				}
				case '/fb/api/setting': {
					if (body.what === 'modelConfig') {
						if (!canChoose()) throw Error('没有模型配置权限。');
						const v = typeof body.value === 'boolean' ? (body.value ? 'on' : 'off') : body.value;
						if (body.model && body.key) s.options.set(body.model, { ...s.options.get(body.model), [body.key]: v });
					}
					return request(s, 'setting', { body });
				}
				case '/fb/api/send': {
					const selected = canChoose() && body.model && s.models.find(m => m.identifier === body.model.id || `${m.vendor}/${m.id}` === `${body.model.vendor}/${body.model.id}` || m.id === body.model.id);
					if (body.model && canChoose() && s.models.length && !selected) throw Error('请重新选择可用模型。');
					const modelId = selected?.identifier || '';
					const files = body.attachments || [];
					if (body.contexts?.length || files.some(a => a.kind !== 'image' || !/^data:image\/(?:png|jpeg|webp|gif);base64,/.test(a.path || ''))) throw Error('请通过浏览器选择要附加的图片或文本文件。');
					if (files.length > 8 || files.reduce((n, a) => n + a.path.length, 0) > 16777260) throw Error('最多附加 8 张图片，合计不超过 12 MB。');
					if (modelId && body.draftConfig) s.options.set(modelId, body.draftConfig);
					await request(s, 'send', {
						text: body.text,
						modelId,
						config: modelId ? s.options.get(modelId) : undefined,
						images: files.map(a => a.path),
						interrupt: body.interrupt === true,
						steer: body.steer === true,
						voiceTurn: body.voiceTurn === true,
						hotFrame: body.hotFrame === true
					});
					s.sent.push({ model: modelId, attachments: files.map(({ kind, name }) => ({ kind, name })) });
					return { ok: true, key: s.key };
				}
				case '/fb/api/stop': return request(s, 'stop');
				case '/fb/api/release': release(body.key || s.key); return { ok: true };
				case '/fb/api/approve':
					if (!canApprove() || body.sessionResource !== s.key) throw Error('没有审批权限。');
					return request(s, 'answer', { id: body.id, allow: body.allow === true, option: body.option });
				case '/fb/api/voice-mode':
					if (!canVoice()) throw Error('没有语音权限。');
					return request(s, 'voiceMode', { enabled: body.enabled === true });
				case '/fb/api/voice-warm':
					if (!canVoice()) return { ok: false };
					return request(s, 'voiceWarm', {});
				case '/fb/api/voice-hold':
					if (!canVoice()) return { ok: false };
					return request(s, 'voiceHold', { hold: body.hold !== false, maxMs: body.maxMs });
				case '/fb/api/asr-status':
					return canVoice() ? request(s, 'asrStatus') : { ok: false, state: 'disabled' };
				case '/fb/api/dictation':
					if (!canVoice()) return { mic: '', micLabel: '', source: 'mic', language: 'zh' };
					return request(s, 'dictation', body?.key ? { set: { key: body.key, value: body.value } } : {});
				case '/fb/api/subagents':
					return canChoose() ? request(s, 'subagents') : { agents: [] };
				case '/fb/api/subagent-open':
					if (!canChoose()) throw Error('没有子代理配置权限。');
					return request(s, 'subagentOpen', { id: body.id });
				case '/fb/api/open-session':
					return request(s, 'openSession', { target: body.target });
				case '/fb/api/manage-providers':
					return request(s, 'manageProviders');
				default: throw Error('不支持的悬浮球接口：' + p);
			}
		}
		async function blobToBase64(blob) {
			const dataUrl = await new Promise((resolve, reject) => {
				const reader = new FileReader();
				reader.onload = () => resolve(String(reader.result || ''));
				reader.onerror = () => reject(reader.error || Error('读取音频失败'));
				reader.readAsDataURL(blob);
			});
			const idx = dataUrl.indexOf(',');
			return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
		}
		async function imageData(blob, name) {
			if (!blob || blob.size > 12 * 1024 * 1024) throw Error('图片不可用或超过 12 MB。');
			const path = await new Promise((resolve, reject) => {
				const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob);
			});
			const image = new Image(); image.src = path; await image.decode();
			const { naturalWidth: width, naturalHeight: height } = image;
			if (width > 8192 || height > 8192 || width * height > 16000000) throw Error('图片尺寸过大。');
			return { path, name, thumb: path, width, height };
		}
		function editAttachment(old, region) {
			const s = session;
			if (!valid(s) || editor) return;
			if (!old && ui.S.atts.filter(a => a.kind === 'image').length >= 8) return tools.toast('每次最多发送 8 张图片。', true);
			dismiss(); view.cancel();
			const controller = editor = new AbortController();
			try {
				const options = { signal:controller.signal,
					onClose() { if (editor === controller) editor = null; focus(); },
					async commit(blob) {
						const result = await imageData(blob, old?.name || (region ? '截图.png' : '绘图.png'));
						if (!valid(s) || controller.signal.aborted || (old && !ui.S.atts.includes(old))) throw stale();
						if (!old && ui.S.atts.filter(a => a.kind === 'image').length >= 8) throw Error('每次最多发送 8 张图片。');
						if (old) { Object.assign(old, result); ui.renderAtts(); } else ui.addImage(result);
					}
				};
				const opened = region ? selectDesktopRegion({ root,img,...options,report:e=>tools.toast(e.message,true) })
					: window.allDeInk.open({ ...options, mount:dock, bindTitle:panel.bindTitle, maxBytes:6*1024*1024,
						source:old ? Uint8Array.from(atob(old.path.split(',')[1]), c=>c.charCodeAt(0)) : null,
						title:old?.name || '绘制' });
				if (!opened) editor = null;
			} catch (e) { editor = null; tools.toast(e.message, true); }
		}
		function capture() { editAttachment(null,true); }
		function draw(old) { editAttachment(old,false); }
		async function importFiles(files) {
			const s = session;
			if (files.length > 8) return tools.toast('请一次选择不超过 8 个文件。', true);
			for (const file of files) {
				if (!valid(s)) return;
				try {
					if (/^image\/(png|jpeg|gif|webp|bmp)$/.test(file.type)) {
						if (file.size > 12 * 1024 * 1024 || ui.S.atts.filter(a => a.kind === 'image').length >= 8) throw Error('最多附加 8 张图片，单个源文件不超过 12 MB。');
						const bitmap = await createImageBitmap(file);
						let blob;
						try {
							if (bitmap.width * bitmap.height > 16000000) throw Error('图片尺寸过大。');
							const canvas = make('canvas', ''); canvas.width = bitmap.width; canvas.height = bitmap.height;
							canvas.getContext('2d').drawImage(bitmap, 0, 0);
							blob = await new Promise(resolve => canvas.toBlob(resolve, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92));
						} finally { bitmap.close(); }
						const item = await imageData(blob, file.name);
						if (valid(s)) ui.addImage(item);
					} else {
						if (file.size > 48000) throw Error('只支持图片和短文本文件。');
						const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
						if (!text.trim() || text.includes('\0') || text.length > 12000) throw Error('需要非空的 UTF-8 短文本文件。');
						if (valid(s)) ui.addText('【' + file.name + '】\n' + text, file.name);
					}
				} catch (e) { if (valid(s)) tools.toast(file.name + '：' + e.message, true); }
			}
		}
		const host = {
			api, begin, release, visible, draw, capture, importFiles, canVoice, canApprove, canChoose, selection: '',
			toggleDock: toggleDockMode,
			pushAudioViz: msg => audioViz.push(msg),
			pushVoiceCaption: payload => updateVoiceCaption(payload),
			setLiveVoice(on) { liveVoiceOn = !!on; sync(); },
			getLiveVoice: () => Promise.resolve({ enabled: liveVoiceOn }),
			async asr(blob, mimeType, lang, signal, opts) {
				if (!canVoice()) throw Error('没有语音权限。');
				if (signal?.aborted) throw Error('已取消');
				const audioBase64 = await blobToBase64(blob);
				if (signal?.aborted) throw Error('已取消');
				return request(session, 'asr', {
					audioBase64,
					mimeType: mimeType || blob.type || 'audio/wav',
					lang: lang || 'zh',
					skipVad: opts?.skipVad === true,
					prewarmTts: opts?.prewarmTts !== false
				});
			},
			async tts(text, voice, signal) {
				if (!canVoice() || signal?.aborted) return null;
				const r = await request(session, 'tts', { text, voice });
				if (signal?.aborted || !r?.audioBase64) return null;
				const bin = atob(r.audioBase64);
				const out = new Uint8Array(bin.length);
				for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
				return out.buffer;
			},
			mount(renderer, helpers) {
				ui = renderer; tools = helpers;
				tools.syncDockBtn?.(dockedMode);
				if (helpers.titleEl) bindIframeHeaderDrag(helpers.titleEl);
			},
			panelReady() {
				notice.textContent = ''; sync();
				focus();
			},
			setBusy: sync, hidePanel: hide,
			readError(message) { notice.textContent = message || '读取对话失败。'; },
			reconnect() { if (visible()) notice.textContent = '连接中断，请重新打开对话。'; },
			attachments() { sync(); },
			async pick(folder) {
				const input = make('input', ''); input.type = 'file'; input.multiple = true;
				if (folder) input.webkitdirectory = true;
				const s = session;
				input.onchange = () => { if (valid(s)) { tools.closeCx(); void importFiles(Array.from(input.files)); } };
				input.click(); return [];
			},
			async clipboard() {
				if (!navigator.clipboard?.read) throw Error('请直接粘贴到输入框。');
				const s = session;
				for (const item of await navigator.clipboard.read()) {
					if (!valid(s)) return;
					if (item.types.includes('image/png')) {
						const image = await imageData(await item.getType('image/png'), '剪贴板图片.png');
						if (valid(s)) return { image };
					} else if (item.types.includes('text/plain')) {
						const text = await (await item.getType('text/plain')).text(); if (valid(s)) return { text };
					}
				}
			}
		};
		function ensureFrameLoaded() {
			if (frame || !allowed) return;
			notice.textContent = '正在加载悬浮对话…';
			const child = frame = make('iframe', 'dc-ball-frame'); child.title = '临时对话';
			child.allow = 'microphone; autoplay; clipboard-read; clipboard-write';
			child.src = new URL(panelUrl, location.href).href;
			child.alldeConversation = win => {
				if (!allowed || child !== frame || win !== child.contentWindow || win.location.href !== child.src) return;
				delete child.alldeConversation;
				return host;
			};
			child.onload = () => {
				if (child !== frame || ui) return;
				notice.textContent = '对话加载失败，收起后重试。'; child.remove(); frame = null;
			};
			dock.insertBefore(child, checks);
		}
		function hide() {
			closeBallMenu();
			collapsed = true; sync();
			if (ui) {
				ui.S.visible = false;
				if (!liveVoiceOn) clearTimeout(ui.S.timer);
				tools.cancelVoice();
				tools.closeModelPicker(); tools.closeCx(); tools.closeCtxm();
			}
		}
		function end() {
			liveVoiceOn = false;
			if (ui?.LV?.enabled) void ui.setLiveVoice(false, false);
			hide(); release(session?.key);
			iframeDragCleanup?.(); iframeDragCleanup = null;
			frame?.remove(); frame = ui = tools = undefined;
			notice.textContent = ''; host.selection = ''; sync();
		}
		function openFromBall() {
			if (!allowed) return;
			ballHidden = false;
			if (!dockedMode && !panel.placed) placeFloatingNearBall();
			open();
		}
		function open() {
			if (!allowed) return;
			closeBallMenu();
			dismiss();
			collapsed = false;
			if (!dockedMode && !panel.placed) placeFloatingNearBall();
			constrain(); sync();
			if (ui) { ui.S.visible = true; tools.autosize(); ui.poll(true); ui.loadState(); focus(); return; }
			ensureFrameLoaded();
		}
		chatBtn.onclick = () => {
			if (!allowed) return;
			ballHidden = false;
			if (collapsed) openFromBall(); else hide();
		};
		dock.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' && !e.isComposing) hide(); });
		sync();
		return { ballWrap, ballMenu, audioVizEl: audioViz.el, end, constrain, access(value) {
			chatBtn.hidden = !value;
			const revoked = allowed && !value;
			allowed = value;
			if (revoked) end();
			const next = [canChoose(), canApprove(), canVoice()].join(':');
			if (ui && permissions !== next) {
				tools.syncMic();
				if (!canChoose()) { host.selection = ''; session?.options.clear(); tools.closeModelPicker(); tools.closeCtxm(); }
				if (!canApprove()) { checks.replaceChildren(); lastCheck = ''; }
				ui.loadState(); ui.poll(true);
			}
			permissions = next;
			sync();
		} };
	}

	function legacyConversationPanel({ root, dock, chatBtn, dismiss, viewerChat, canChoose, canApprove, screenBounds, img, view }) {
		dock.className = 'dc-dock dc-assistant';
		dock.setAttribute('role', 'region'); dock.setAttribute('aria-label', '对话');
		const head = make('div', 'dc-chat-head');
		const title = make('strong', 'dc-chat-title');
		title.append(icon('chat'), '对话');
		const fresh = action(make('button', ''), 'add', '新建对话');
		const fold = action(make('button', ''), 'minus', '收起，保留对话');
		const pin = action(make('button', ''), 'float', '浮动对话');
		head.append(title, fresh, pin, fold);
		const log = make('div', 'dc-log'); log.tabIndex = 0;
		log.setAttribute('aria-label', '对话内容');
		const history = make('div', 'dc-history');
		const latest = action(make('button', 'dc-latest'), 'down', '回到最新消息');
		latest.hidden = true;
		const atEnd = () => log.scrollHeight - log.clientHeight - log.scrollTop < 36;
		log.onscroll = () => { latest.hidden = atEnd(); };
		latest.onclick = () => { log.scrollTop = log.scrollHeight; latest.hidden = true; };
		history.append(log, latest);
		const checks = make('div', 'dc-checks');
		const notice = make('div', 'dc-notice'); notice.setAttribute('role', 'status');
		const retry = action(make('button', ''), 'refresh', '重试连接（不会重发消息）');
		const feedback = make('div', 'dc-status'); feedback.append(notice, retry);
		const composer = make('div', 'dc-composer');
		const attachment = make('div', 'dc-attachment');
		const file = make('input', ''); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/webp'; file.hidden = true;
		const upload = action(make('button', ''), 'image', '添加图片，也可粘贴或拖入');
		const capture = action(make('button', ''), 'camera', '区域截图');
		const footer = make('div', 'dc-chat-footer');
		const model = make('select', 'dc-model'); model.setAttribute('aria-label', '选择对话模型');
		const options = action(make('button', ''), 'settings', '模型选项');
		const config = make('div', 'dc-config');
		let models = [], drafts = new Map(), importing = false;
		function showOptions(on) {
			config.hidden = !on; options.setAttribute('aria-expanded', String(on));
		}
		function modelChanged() {
			config.replaceChildren(); showOptions(false);
			const selected = models.find(m => m.id === model.value);
			model.title = selected?.name || '默认模型';
			if (selected && canChoose()) {
				const draft = drafts.get(selected.id) || Object.create(null);
				drafts.set(selected.id, draft);
				for (const section of selected.sections || []) {
					for (const field of section.toggles || [section]) {
						const row = make('label', 'dc-field', field.title);
						const select = make('select', 'dc-select');
						for (const opt of field.options || [{ value: 'on', label: '开启' }, { value: 'off', label: '关闭' }]) {
							const option = new Option(opt.label, String(opt.value)); option.title = opt.description || ''; select.append(option);
						}
						select.value = String(draft[field.key] ?? field.value);
						select.onchange = () => { draft[field.key] = select.value; };
						row.title = field.description || ''; row.append(select, icon('down')); config.append(row);
					}
				}
			}
			options.hidden = !config.childElementCount;
		}
		model.onchange = modelChanged;
		options.onclick = () => showOptions(config.hidden);
		const input = make('textarea', 'dc-prompt');
		input.placeholder = '发消息，或让 AI 操作电脑'; input.maxLength = 12000; input.rows = 1;
		input.setAttribute('aria-label', '发送消息，Shift + Enter 换行');
		function grow() {
			if (!input.clientWidth) return;
			input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px';
		}
		const send = make('button', 'dc-submit');
		const thumb = action(make('button', ''), 'ink', '编辑待发图片');
		const remove = action(make('button', ''), 'close', '移除待发图片');
		let picture, editor;
		function setPicture(next) {
			picture = next;
			attachment.hidden = !picture;
			thumb.replaceChildren();
			if (picture) {
				const preview = make('img',''); preview.alt = '待发图片'; preview.src = picture;
				thumb.append(preview, '编辑图片');
			}
		}
		function editPicture(kind) {
			if (!allowed || working || importing || editor) return;
			if (picture && kind !== 'edit') { void open(); status('请先发送或移除待发图片',true); return; }
			const n = epoch;
			try {
				const source = kind === 'edit' ? ocInkBytes(picture) : null;
				dismiss(); view.cancel();
				const controller = editor = new AbortController();
				// A sibling of the input stage: pointer capture, touch and keyboard
				// shortcuts must never enter the remote input listeners.
				const options = { signal:controller.signal,
					onClose() { editor = null; if (picture && !dock.hidden && !matchMedia('(pointer: coarse)').matches) input.focus({preventScroll:true}); },
					async commit(blob) {
						const data = await new Promise((resolve,reject) => {
							const reader = new FileReader();
							reader.onload = () => resolve(reader.result);
							reader.onerror = () => reject(reader.error);
							reader.readAsDataURL(blob);
						});
						if (controller.signal.aborted || !allowed || epoch !== n || working) throw Error('对话已变化，请重新打开。');
						setPicture(data); sync(); void open();
					}
				};
				const opened = kind === 'region' ? selectDesktopRegion({root,img,...options,report:e=>status(e.message,true)})
					: window.allDeInk.open({mount:root,source,...options,maxBytes:6*1024*1024,title:kind === 'edit' ? '图片预览' : '绘制'});
				if (!opened) editor = null;
			} catch (err) { editor?.abort(); editor = null; void open(); status(err.message || '无法读取画面',true); }
		}
		function ocInkBytes(data) { return Uint8Array.from(atob(data.split(',')[1]), s => s.charCodeAt(0)); }
		remove.onclick = () => { setPicture(null); sync(); }; thumb.onclick = () => editPicture('edit');
		async function attach(blob) {
			if (!blob || !allowed || importing || working) return;
			if (picture) return status('请先发送或移除待发图片');
			if (!file.accept.split(',').includes(blob.type) || blob.size > 12 * 1024 * 1024) return status('请选择 12 MB 以内的 PNG、JPEG 或 WebP 图片');
			const n = epoch;
			importing = true; sync();
			try {
				const bitmap = await createImageBitmap(blob);
				const canvas = document.createElement('canvas');
				try {
					if (n !== epoch) return;
					const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
					canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
					canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
				} finally { bitmap.close(); }
				const data = canvas.toDataURL('image/png');
				if (data.length > 8388630) return status('转换后的 PNG 超过 6 MB，请缩小图片');
				setPicture(data); status(''); input.focus({ preventScroll: true });
			} catch { if (n === epoch) status('图片读取失败，请换一张'); }
			finally { if (n === epoch) { importing = false; sync(); } }
		}
		upload.onclick = () => file.click(); capture.onclick = () => editPicture('region');
		file.onchange = () => { void attach(file.files[0]); file.value = ''; };
		input.onpaste = e => {
			const image = e.clipboardData?.files[0];
			if (image) { e.preventDefault(); e.stopPropagation(); void attach(image); }
		};
		dock.ondragover = dock.ondrop = e => {
			if (!e.dataTransfer.types.includes('Files')) return;
			e.preventDefault(); e.stopPropagation();
			if (e.type === 'drop') void attach(e.dataTransfer.files[0]);
		};
		attachment.append(thumb, remove); footer.append(file, upload, capture, model, options, send);
		composer.append(attachment, input, footer);
		dock.replaceChildren(head, history, checks, feedback, config, composer);
		dock.addEventListener('keydown', e => {
			e.stopPropagation();
			if (e.key === 'Escape' && !e.isComposing && e.target.tagName !== 'SELECT') {
				e.preventDefault(); if (!config.hidden) showOptions(false); else hide();
			}
		});
		const bounds = () => {
			const r = root.getBoundingClientRect(), v = screenBounds();
			const x = Math.max(0, v.x - r.left), y = Math.max(root.querySelector('.dc-bar')?.offsetHeight || 0, v.y - r.top);
			return { x, y, w: Math.min(r.right, v.x + v.w) - r.left - x, h: Math.min(r.bottom, v.y + v.h) - r.top - y, left: r.left, top: r.top };
		};
		const panel = movable(dock, title, bounds, on => action(pin, on ? 'dock' : 'float', on ? '停靠对话' : '浮动对话'));
		pin.onclick = () => {
			if (panel.placed) return panel.reset();
			const b = bounds(), w = Math.min(372, b.w - 24), h = Math.min(460, b.h - 24);
			panel.place({ x: b.x + b.w - w - 12, y: b.y + b.h - h - 12, w, h });
		};
		let allowed = false, epoch = 0, handle, timer, busy = false, working = false, lastCheck = '', reading;
		const request = async (action, data = {}) => viewerChat({ action, handle, ...data });
		function status(message, error = false) {
			feedback.hidden = !message;
			notice.textContent = message; notice.title = message;
			notice.classList.toggle('dc-error', error); retry.hidden = !error;
		}
		function sync() {
			model.hidden = !canChoose() || model.options.length < 2;
			model.disabled = options.disabled = working || busy;
			if (working || busy) showOptions(false);
			action(send, busy ? 'stop' : 'send', busy ? '停止回复' : '发送消息');
			send.disabled = !allowed || working || !handle || (!busy && (importing || !input.value.trim() && !picture));
			thumb.disabled = remove.disabled = capture.disabled = working || importing;
			upload.disabled = capture.disabled = working || importing || !!picture;
			chatBtn.classList.toggle('dc-running', busy);
			chatBtn.setAttribute('aria-expanded', String(!dock.hidden));
		}
		function render(data) {
			const turns = data.turns || [];
			const follow = atEnd();
			if (!turns.length) {
				const empty = make('div', 'dc-empty');
				const mark = action(make('button', ''), 'camera', '区域截图', '区域截图');
				const draw = action(make('button', ''), 'ink', '绘制图片', '绘图');
				mark.onclick = capture.onclick; draw.onclick = () => editPicture('draw');
				empty.append(make('span', '', '收起可续聊，关闭电脑页面后不保留记录。'), mark, draw);
				log.replaceChildren(empty);
			} else {
				if (log.firstChild?.classList.contains('dc-empty')) log.replaceChildren();
				turns.forEach((turn, i) => {
					let pair = log.children[i];
					if (!pair) {
						pair = make('div', 'dc-turn');
						const reuse = action(make('button', ''), 'reuse', '将这条消息填回输入框');
						reuse.onclick = () => {
							const text = input.value ? input.value + '\n' + turn.user : turn.user;
							if (text.length > input.maxLength) return status('消息超过 12000 字');
							input.value = text; input.focus(); grow(); sync();
						};
						const user = make('div', 'dc-user'); user.append(reuse, make('span', '', turn.user));
						pair.append(user, make('div', 'dc-reply'), make('div', 'dc-step'), make('div', 'dc-reply-actions'));
						log.append(pair);
					}
					const [, reply, step, actions] = pair.children;
					const parts = turn.parts || (turn.reply ? [{ type: 'md', text: turn.reply }] : []);
					updateReply(reply, parts);
					step.textContent = turn.error || (turn.cancelled ? '已停止' : '');
					step.classList.toggle('dc-error', !!turn.error);
					if (!actions.childElementCount && (!data.busy || i < turns.length - 1)) {
						const text = parts.filter(p => p.type === 'md').map(p => p.text).join('\n');
						if (text) actions.append(copyButton(text));
					}
				});
				while (log.children.length > turns.length) log.lastChild.remove();
			}
			const pending = data.approvals || [];
			const checkKey = JSON.stringify([canApprove(), pending]);
			if (checkKey !== lastCheck) {
				lastCheck = checkKey;
				checks.replaceChildren(...(canApprove() ? pending.map(item => confirmation(item, args => void change('answer', args))) : []));
			}
			busy = !!data.busy;
			status(data.awaitingApproval || pending.length ? '等待确认' : busy ? '回复中…' : '');
			sync();
			if (follow) log.scrollTop = log.scrollHeight;
			latest.hidden = atEnd();
		}
		async function read() {
			if (!handle || working || reading) return;
			clearTimeout(timer);
			const token = reading = {};
			try {
				const data = await request('read');
				if (reading !== token) return;
				render(data);
				if (busy) timer = setTimeout(read, data.approvals?.length ? 1400 : 550);
			} catch (e) { if (reading === token) status(e.message || '读取失败', true); }
			finally { if (reading === token) reading = null; }
		}
		async function change(actionName, args) {
			if (!allowed || working || !handle) return;
			const n = epoch;
			working = true; reading = null; clearTimeout(timer); sync();
			status(actionName === 'stop' ? '停止中…' : '发送中…');
			try {
				await request(actionName, args);
				if (n !== epoch) return;
				if (actionName === 'send' && input.value.trim() === args.text) { input.value = ''; grow(); }
				if (actionName === 'send' && args.image && args.image === picture) setPicture(null);
				working = false; busy = actionName !== 'stop'; sync();
				void read();
			} catch (e) {
				if (n === epoch) { working = false; status(e.message || '请求失败', true); sync(); }
			}
		}
		function hide() { dock.hidden = true; showOptions(false); sync(); if (allowed) chatBtn.focus({ preventScroll: true }); }
		function end() {
			editor?.abort(); editor = null; setPicture(null);
			++epoch; clearTimeout(timer); reading = null;
			if (handle) void request('release').catch(() => {});
			handle = undefined; working = busy = false; dock.hidden = true;
			lastCheck = input.value = ''; model.replaceChildren(); checks.replaceChildren(); log.replaceChildren();
			importing = false; models = []; drafts.clear(); modelChanged();
			status(''); sync();
		}
		async function open() {
			if (!allowed) return;
			dismiss(); dock.hidden = false; constrain(); grow(); sync();
			if (!matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true });
			if (working) return;
			if (handle) return read();
			const n = ++epoch;
			working = true; render({}); status('连接中…');
			try {
				const session = await request('open');
				if (n !== epoch) { void request('release', { handle: session.handle }).catch(() => {}); return; }
				if (!session?.handle) throw new Error('暂时无法创建对话。');
				handle = session.handle;
				working = false; status(''); sync();
				if (canChoose()) {
					const data = await request('models');
					if (n !== epoch || !canChoose()) return;
					models = data.models;
					model.replaceChildren(new Option('默认模型', ''), ...models.map(m => new Option(m.name, m.identifier || m.id)));
					modelChanged();
					sync();
				}
			} catch (e) {
				if (n === epoch && !handle) { working = false; status(e.message || '连接失败', true); sync(); }
			}
		}
		function constrain() {
			if (dock.hidden) return;
			const r = root.getBoundingClientRect(), v = screenBounds();
			dock.style.setProperty('--dc-lift', Math.max(0, r.bottom - v.y - v.h) + 'px');
			panel.constrain();
		}
		function submit() {
			if (send.disabled) return;
			if (busy) return void change('stop');
			const modelId = canChoose() ? model.value : '';
			void change('send', { text: input.value.trim() || '请看附图。', image: picture || undefined, modelId, config: modelId ? drafts.get(modelId) : undefined });
		}
		send.onclick = submit;
		input.oninput = () => { grow(); sync(); };
		input.onkeydown = e => {
			if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
			if (matchMedia('(pointer: coarse)').matches && !e.ctrlKey && !e.metaKey) return;
			e.preventDefault(); if (!busy) submit();
		};
		chatBtn.onclick = () => dock.hidden ? open() : hide();
		retry.onclick = () => open(); fold.onclick = hide;
		fresh.onclick = async () => {
			if ((working || busy || picture || input.value || log.querySelector('.dc-turn')) && !(await dcConfirm('新建对话会停止当前回复，并清除消息和草稿。继续吗？'))) return;
			end(); void open();
		};
		end();
		return { end, constrain, access(value) {
			chatBtn.hidden = !value;
			if (allowed && !value) end();
			allowed = value;
			if (!canChoose()) { model.replaceChildren(); models = []; drafts.clear(); modelChanged(); }
			if (!canApprove()) { checks.replaceChildren(); lastCheck = ''; }
			sync();
		} };
	}

	window.AllDeDesktopControls = function ({
		root, state, bar, info, dot, stText, metaText, pill, stage, ro,
		monSel, fpsSel, quality, pauseBtn, refreshBtn, fitBtn, shotBtn, fullBtn,
		ctlBtn, kbdBtn, keysBar, modes, dock, typeRow, typeInput, typeSend, typeEnter,
		img, wrap, cancelDrag, viewerChat, canChat = () => true, canChoose = () => true, canApprove = () => true,
		panelUrl = '/__overlay/floatball/panel.html#viewer', canVoice = () => true
	}) {
		root.classList.add('allde-dc');
		bar.className = 'dc-bar';
		bar.setAttribute('role', 'group');
		bar.setAttribute('aria-label', '电脑控制');
		info.className = 'dc-info';
		dot.dataset.signal = '';
		stText.className = 'dc-live';
		metaText.className = 'dc-meta';
		pill.className = 'dc-readonly';
		pill.textContent = '只读';
		info.replaceChildren(icon('monitor'), dot, stText, pill, metaText);
		stage.setAttribute('aria-label', '远程电脑画面');
		const viewTools = make('div', 'dc-tools');
		const inputTools = make('div', 'dc-tools dc-input-tools');
		const settingsBtn = action(make('button', ''), 'settings', '画面设置');
		const keysBtn = make('button', 'dc-keys-toggle');
		const markBtn = action(make('button','dc-ink-trigger'), 'ink', '在当前画面上标注');
		viewTools.append(pauseBtn, fitBtn);
		inputTools.append(ctlBtn, kbdBtn, keysBtn);
		const chatBtn = action(make('button', 'dc-chat-btn'), 'chat', '对话');
		const floatBtn = action(make('button', 'dc-float-btn'), 'float', '浮动窗口');
		bar.replaceChildren(info, viewTools, settingsBtn, inputTools, markBtn, chatBtn, floatBtn, fullBtn);
		const backdrop = make('div', 'dc-backdrop');
		const settings = make('div', 'dc-popup dc-settings');
		settings.append(make('strong', 'dc-heading', '画面设置'));
		const secondary = make('div','dc-tools');
		secondary.append(action(refreshBtn,'refresh','刷新画面','刷新'),action(shotBtn,'camera','保存截图','保存截图'));
		settings.append(secondary);
		for (const [control, label] of [[monSel, '显示器'], [quality, '画质'], [fpsSel, '刷新频率']]) {
			const field = make('label', 'dc-field', label);
			control.className = 'dc-select';
			control.setAttribute('aria-label', label);
			field.append(control, icon('down'));
			settings.append(field);
		}
		// Reuse the original shortcut handlers (including the lite touch scroll buttons).
		keysBar.className = 'dc-popup dc-keys';
		const modeRow = make('div', 'dc-segment');
		for (const { btn } of modes) {
			btn.className = '';
			btn.addEventListener('click', () => { syncMode(); dismiss(true); });
			modeRow.append(btn);
		}
		const shortcuts = make('div', 'dc-grid');
		for (const key of [...keysBar.children]) {
			key.className = '';
			key.title ||= '发送按键：' + key.textContent;
			shortcuts.append(key);
		}
		keysBar.append(make('strong', 'dc-heading', '鼠标模式'), modeRow, make('strong', 'dc-heading', '快捷键'), shortcuts);
		let openButton;
		function dismiss(restoreFocus = false) {
			const previous = openButton;
			previous?.setAttribute('aria-expanded', 'false');
			openButton = undefined;
			backdrop.hidden = keysBar.hidden = settings.hidden = true;
			if (restoreFocus && previous && !previous.disabled) previous.focus({ preventScroll: true });
		}
		for (const [trigger, panel, label] of [[settingsBtn, settings, '画面设置'], [keysBtn, keysBar, '鼠标模式与快捷键']]) {
			trigger.setAttribute('aria-expanded', 'false');
			trigger.setAttribute('aria-haspopup', 'dialog');
			panel.setAttribute('role', 'dialog');
			panel.setAttribute('aria-label', label);
			trigger.onclick = () => {
				const opening = openButton !== trigger;
				dismiss();
				if (!opening) return;
				openButton = trigger;
				trigger.setAttribute('aria-expanded', 'true');
				backdrop.hidden = panel.hidden = false;
				panel.querySelector('select,button')?.focus({ preventScroll: true });
			};
			panel.addEventListener('focusout', e => {
				if (e.relatedTarget && e.relatedTarget !== trigger && !panel.contains(e.relatedTarget)) dismiss();
			});
		}
		backdrop.onclick = () => dismiss(true);
		root.addEventListener('keydown', e => {
			if (openButton && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismiss(true); }
		}, true);
		const screenBounds = () => {
			const v = window.visualViewport;
			return { x: v?.offsetLeft || 0, y: v?.offsetTop || 0, w: v?.width || innerWidth, h: v?.height || innerHeight, left: 0, top: 0 };
		};
		const frame = movable(root, info, screenBounds, on => action(floatBtn, on ? 'dock' : 'float', on ? '还原停靠' : '浮动窗口'));
		floatBtn.onclick = () => {
			if (frame.placed) return frame.reset();
			const b = screenBounds();
			frame.place({ x: b.x + b.w * .12, y: b.y + b.h * .12, w: b.w * .76, h: b.h * .76 });
		};
		let direct = false;
		const view = viewport(stage, img, wrap, state, fitBtn, settings, cancelDrag, () => direct);
		const annotations = screenInk({root,stage,img,wrap,state,markBtn,dismiss,view,monSel});
		const assistant = conversationPanel({ root, dock, chatBtn, dismiss, viewerChat, canChoose, canApprove, canVoice, panelUrl, screenBounds, img, view });
		function resize() { frame.constrain(); assistant.constrain(); }
		window.addEventListener('resize', resize);
		window.visualViewport?.addEventListener('resize', resize);
		window.addEventListener('pagehide', close);
		root.addEventListener('fullscreenchange', syncView);
		// On narrow panes move secondary actions, not copies, into the settings panel.
		const observer = new ResizeObserver(([entry]) => {
			if (!entry.contentRect.width) return dismiss();
			assistant.constrain();
			if (entry.contentRect.width < 680) {
				if (viewTools.parentNode !== settings) settings.append(viewTools);
			} else if (viewTools.parentNode !== bar) bar.insertBefore(viewTools, settingsBtn);
		});
		observer.observe(root);
		typeRow.className = 'dc-row';
		typeInput.className = 'dc-input';
		typeInput.placeholder = '输入到电脑当前焦点';
		typeInput.setAttribute('aria-label', '直接输入到电脑');
		typeRow.replaceChildren(typeInput, action(typeSend, 'send', '只发送文字', '发送'), action(typeEnter, 'enter', '发送并回车'));
		typeRow.onsubmit = e => { e.preventDefault(); if (!e.isComposing) typeSend.click(); };
		keysBar.prepend(make('strong', 'dc-heading', '输入文字'), typeRow);
		ro.className = 'dc-readonly-note';
		ro.replaceChildren(icon('lock'), '仅查看 · 如需操控，请在 AllDe 本体中授权');
		const split = make('div', 'dc-split'); split.append(stage, dock);
		root.append(bar, backdrop, settings, keysBar, split, assistant.audioVizEl, assistant.ballWrap, assistant.ballMenu, ro);
		function syncView() {
			action(pauseBtn, state.paused ? 'play' : 'pause', state.paused ? '继续刷新' : '暂停刷新');
			const actual = state.fit === 'actual';
			action(fitBtn, actual ? 'fit' : 'actual', actual ? '适应窗口' : '原始尺寸');
			const full = document.fullscreenElement === root;
			action(fullBtn, full ? 'exit' : 'full', full ? '退出全屏' : '全屏');
			floatBtn.hidden = full;
			resize();
		}
		function syncMode() {
			for (const { btn, m } of modes) pressed(btn, m === state.tapMode);
			const mode = modes.find(x => x.m === state.tapMode)?.btn.textContent || '单击';
			action(keysBtn, 'shortcuts', `鼠标模式：${mode} · 快捷键`);
			keysBtn.classList.toggle('dc-special', state.tapMode !== 'left');
		}
		function syncControl(canControl) {
			const next = canControl && state.directOn;
			if (next !== direct && stage.isConnected) view.cancel();
			direct = next;
			assistant.access(canControl && canChat());
			if (!canControl) typeInput.value = '';
			if (!direct) {
				state.kbdOn = false;
				if (openButton === keysBtn) dismiss();
			}
			pill.hidden = ro.hidden = canControl;
			inputTools.hidden = !canControl;
			kbdBtn.disabled = keysBtn.disabled = !direct;
			stage.classList.toggle('ctl-on', direct);
			action(ctlBtn, 'cursor', direct ? '关闭鼠标操控' : '开启鼠标操控');
			action(kbdBtn, 'keyboard', state.kbdOn ? '关闭键盘直传' : '开启键盘直传');
			pressed(ctlBtn, direct); pressed(kbdBtn, state.kbdOn);
		}
		dismiss(); syncMode(); syncView(); syncControl(false);
		function close() { dismiss(); annotations.reset(); assistant.end(); view.cancel(); view.reset(); typeInput.value = ''; state.kbdOn = false; }
		return { syncView, syncControl, syncMode, dismiss, close, dispose() {
			close(); observer.disconnect(); annotations.dispose(); view.dispose();
			window.removeEventListener('resize', resize);
			window.visualViewport?.removeEventListener('resize', resize);
			window.removeEventListener('pagehide', close);
		} };
	};
})();
