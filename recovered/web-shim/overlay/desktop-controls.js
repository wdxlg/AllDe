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

	function copyButton(text) {
		const button = action(make('button', ''), 'copy', '复制');
		button.onclick = async () => {
			try {
				await navigator.clipboard.writeText(text);
				action(button, 'check', '已复制');
				setTimeout(() => action(button, 'copy', '复制'), 1300);
			} catch { window.prompt('请复制以下内容', text); }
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
	// The viewer owns the outer window. Inside it use the actual floatball
	// document, not a second implementation of its composer or turn renderer.
	function conversationPanel({ root, dock, chatBtn, dismiss, viewerChat, canChoose, canApprove, canVoice, panelUrl, screenBounds, img, view }) {
		dock.className = 'dc-dock dc-assistant';
		dock.setAttribute('role', 'region'); dock.setAttribute('aria-label', '对话');
		const head = make('div', 'dc-chat-head'), title = make('strong', 'dc-chat-title');
		title.append(icon('chat'), '对话');
		const fresh = action(make('button', ''), 'add', '新建对话');
		const pin = action(make('button', ''), 'float', '浮动对话');
		const fold = action(make('button', ''), 'minus', '收起，保留对话');
		head.append(title, fresh, pin, fold);
		const checks = make('div', 'dc-checks');
		const notice = make('div', 'dc-panel-status'); notice.setAttribute('role', 'status');
		dock.replaceChildren(head, notice, checks);
		const bounds = () => {
			const r = root.getBoundingClientRect(), v = screenBounds();
			const x = Math.max(0, v.x - r.left), y = Math.max(root.querySelector('.dc-bar')?.offsetHeight || 0, v.y - r.top);
			return { x, y, w: Math.min(r.right, v.x + v.w) - r.left - x, h: Math.min(r.bottom, v.y + v.h) - r.top - y, left: r.left, top: r.top };
		};
		const panel = movable(dock, title, bounds, on => action(pin, on ? 'dock' : 'float', on ? '停靠对话' : '浮动对话'));
		pin.onclick = () => {
			if (panel.placed) return panel.reset();
			const b = bounds(), w = Math.min(420, b.w - 24), h = Math.min(570, b.h - 24);
			panel.place({ x: b.x + b.w - w - 12, y: b.y + b.h - h - 12, w, h });
		};
		let allowed = false, frame, ui, tools, session, editor, lastCheck, permissions;
		const visible = () => allowed && !dock.hidden && !!dock.getClientRects().length && !document.hidden;
		const valid = s => !!s && allowed && s === session;
		const stale = () => Error('对话已变更，请重新操作。');
		function constrain() {
			if (dock.hidden) return;
			const r = root.getBoundingClientRect(), v = screenBounds();
			dock.style.setProperty('--dc-lift', Math.max(0, r.bottom - v.y - v.h) + 'px');
			panel.constrain();
			if (ui && visible() && !ui.S.visible) { ui.S.visible = true; ui.poll(true); tools.autosize(); }
		}
		function sync() {
			chatBtn.classList.toggle('dc-running', !!ui?.S.running);
			chatBtn.setAttribute('aria-expanded', String(!dock.hidden));
			fresh.disabled = !ui;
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
		// Only the host holds the actual desktop handle. The draft, the first
		// model lookup and the first send all share a single pending open.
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
			if (action === 'answer' && !canApprove() || (action === 'models' || data.modelId) && !canChoose()) throw Error('对话权限已变更。');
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
		function config(s, model) {
			const sections = structuredClone(s.models.find(m => m.identifier === model)?.sections || []);
			const values = s.options.get(model) || {};
			for (const part of sections) for (const row of part.group === 'ocToggle' ? part.toggles || [] : [part]) {
				if (Object.hasOwn(values, row.key)) row.value = values[row.key];
			}
			return { model, sections };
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
			const turns = (data.turns || []).map((turn, i, all) => {
				const state = turn.cancelled ? 'cancelled' : turn.error ? 'failed' : i !== all.length - 1 ? 'complete' :
					pending.length || data.awaitingApproval ? 'input' : data.busy ? 'pending' : 'complete';
				return { ...turn, ...s.sent[i], id: turn.id || String(i + 1), state };
			});
			notice.textContent = data.awaitingApproval ? '等待有权限的用户确认' : '';
			return { chat: { key: s.key, own: true, turns, running: !!data.busy }, sessionResource: s.key, approvals };
		}
		async function api(path, body = {}) {
			const s = session, url = new URL(path, location.origin);
			// For model settings, `key` is the option name, not the session id.
			const key = url.pathname === '/fb/api/setting' ? body.chatKey : body.key || body.draftKey || url.searchParams.get('key');
			if (!valid(s) || (key && key !== s.key)) throw stale();
			switch (url.pathname) {
				case '/fb/api/state': {
					if (canChoose()) {
						try {
							const result = await request(s, 'models');
							s.models = canChoose() ? result.models || [] : [];
						} catch (e) { if (!valid(s)) throw e; s.models = []; tools.toast(e.message, true); }
					} else s.models = [];
					return { ...theme(), settings: { quickPrompts: [] }, models: s.models, model: canChoose() ? host.selection : '' };
				}
				case '/fb/api/chat': return read(s);
				case '/fb/api/model-config': return canChoose() ? config(s, url.searchParams.get('model')) : null;
				case '/fb/api/setting': {
					if (!canChoose() || body.what !== 'modelConfig' || !s.models.some(m => m.identifier === body.model)) throw stale();
					const value = typeof body.value === 'boolean' ? (body.value ? 'on' : 'off') : body.value;
					s.options.set(body.model, { ...s.options.get(body.model), [body.key]: value });
					return { config: config(s, body.model) };
				}
				case '/fb/api/send': {
					const selected = canChoose() && body.model && s.models.find(m => m.identifier === body.model.id);
					if (body.model && !selected) throw Error('请重新选择可用模型。');
					const modelId = selected?.identifier;
					const files = body.attachments || [];
					if (body.contexts?.length || files.some(a => a.kind !== 'image' || !a.path?.startsWith('data:image/png;base64,'))) throw Error('请通过浏览器选择要附加的图片或文本文件。');
					if (files.length > 8 || files.reduce((n, a) => n + a.path.length - 22, 0) > 8388640) throw Error('最多附加 8 张图片，合计不超过 6 MB。');
					if (modelId && body.draftConfig) s.options.set(modelId, body.draftConfig);
					await request(s, 'send', { text: body.text, modelId: modelId || '', config: modelId ? s.options.get(modelId) : undefined, images: files.map(a => a.path) });
					s.sent.push({ model: modelId, attachments: files.map(({ kind, name }) => ({ kind, name })) });
					return { key: s.key };
				}
				case '/fb/api/stop': return request(s, 'stop');
				case '/fb/api/approve':
					if (!canApprove() || body.sessionResource !== s.key) throw Error('没有审批权限。');
					return request(s, 'answer', { id: body.id, allow: body.allow === true, option: body.option });
				default: throw Error('此操作仅在桌面悬浮球中可用。');
			}
		}
		async function imageData(blob, name) {
			if (!blob || blob.size > 6 * 1024 * 1024) throw Error('图片不可用或超过 6 MB。');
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
							blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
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
			api, begin, release, visible, draw, capture, importFiles, canVoice, selection: '',
			mount(renderer, helpers) { ui = renderer; tools = helpers; },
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
		function hide() {
			dock.hidden = true; sync();
			if (ui) { ui.S.visible = false; clearTimeout(ui.S.timer); tools.cancelVoice(); tools.closeModelPicker(); tools.closeCx(); tools.closeCtxm(); }
			if (allowed) chatBtn.focus({ preventScroll: true });
		}
		function end() {
			hide(); release(session?.key);
			frame?.remove(); frame = ui = tools = undefined;
			notice.textContent = ''; host.selection = ''; sync();
		}
		function open() {
			if (!allowed) return;
			dismiss(); dock.hidden = false; constrain(); sync();
			if (ui) { ui.S.visible = true; tools.autosize(); ui.poll(true); ui.loadState(); focus(); return; }
			if (frame) return;
			notice.textContent = '正在加载对话…';
			const child = frame = make('iframe', 'dc-ball-frame'); child.title = '对话';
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
		chatBtn.onclick = () => dock.hidden ? open() : hide();
		fold.onclick = hide;
		fresh.onclick = () => { if (!ui) return; tools.closeModelPicker(); tools.closeCx(); tools.closeCtxm(); ui.newChat(); };
		dock.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' && !e.isComposing) hide(); });
		dock.hidden = true; sync();
		return { end, constrain, access(value) {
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
					model.replaceChildren(new Option('默认模型', ''), ...models.map(m => new Option(m.name, m.id)));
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
		fresh.onclick = () => {
			if ((working || busy || picture || input.value || log.querySelector('.dc-turn')) && !window.confirm('新建对话会停止当前回复，并清除消息和草稿。继续吗？')) return;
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
		root.append(bar, backdrop, settings, keysBar, split, ro);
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
