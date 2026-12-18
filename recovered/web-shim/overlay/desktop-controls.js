// Shared by the full workbench overlay and the embedded lite shell. The caller
// owns capture, permission checks, input transport and Chat dispatch.
(() => {
	'use strict';
	const paths = {
		ink: 'M3 14 14 3l3 3L6 17H3z M12 5l3 3',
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
		for (const handle of [title, grip]) {
			const resize = handle === grip;
			handle.onpointerdown = e => {
				if (drag || floating() || e.button !== 0 || !e.isPrimary) return;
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
				const delta = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
				if (!delta || floating()) return;
				e.preventDefault(); e.stopPropagation(); change(startBox(), ...delta, resize || e.shiftKey);
			};
		}
		title.tabIndex = 0;
		title.title = '拖动移动 · 双击复位 · 方向键移动 · Shift + 方向键调整大小';
		title.ondblclick = reset;
		return { place, reset, constrain() { if (box) place(box); }, get placed() { return !!box; } };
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

	function temporaryPanel({ root, dock, chatBtn, dismiss, viewerChat, canChoose, canApprove, screenBounds, img, markBtn, drawBtn }) {
		dock.className = 'dc-dock dc-assistant';
		dock.setAttribute('role', 'region'); dock.setAttribute('aria-label', '临时对话');
		const head = make('div', 'dc-chat-head');
		const title = make('strong', 'dc-chat-title');
		title.append(icon('ai'), '临时对话');
		const fresh = action(make('button', ''), 'add', '结束当前对话并新建');
		const fold = action(make('button', ''), 'minus', '收起，保留对话');
		const exit = action(make('button', ''), 'close', '停止并结束临时对话');
		head.append(title, fresh, fold, exit);
		const log = make('div', 'dc-log'); log.tabIndex = 0;
		log.setAttribute('aria-label', '对话内容');
		const checks = make('div', 'dc-checks');
		const notice = make('div', 'dc-notice'); notice.setAttribute('role', 'status');
		const retry = action(make('button', ''), 'refresh', '重试连接（不会重发消息）');
		const footer = make('div', 'dc-chat-footer');
		const model = make('select', 'dc-model'); model.setAttribute('aria-label', '临时对话模型');
		const input = make('textarea', 'dc-prompt');
		input.placeholder = '发消息，或请 AI 帮你操作电脑'; input.maxLength = 12000; input.rows = 2;
		input.setAttribute('aria-label', '给临时对话发消息');
		const send = make('button', 'dc-submit');
		const thumb = action(make('button', ''), 'ink', '编辑待发图片');
		const remove = action(make('button', ''), 'close', '移除待发图片');
		let picture, editor;
		function setPicture(next) {
			picture = next;
			thumb.hidden = remove.hidden = !picture;
			thumb.replaceChildren();
			if (picture) {
				const preview = make('img',''); preview.alt = '待发图片'; preview.src = picture;
				preview.style.cssText = 'width:28px;height:24px;object-fit:contain'; thumb.append(preview);
			}
		}
		function editPicture(kind) {
			if (!allowed || working) return;
			if (picture && kind !== 'edit') { void open(); status('请先发送或移除待发图片',true); return; }
			const n = epoch;
			try {
				const source = kind === 'mark' ? window.allDeInk.snapshot(img) : kind === 'edit' ? ocInkBytes(picture) : null;
				dismiss(); editor = new AbortController();
				window.allDeInk.open({ source, signal:editor.signal, maxBytes:6*1024*1024, async commit(blob, now) {
					const data = await new Promise((resolve,reject) => {
						const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob);
					});
					if (!allowed || epoch !== n || working) throw Error('对话已变化，请重新打开。');
					if (now && busy) throw Error('回复中，请先加入附件。');
					setPicture(data); sync();
					const connecting = open(), target = epoch;
					await connecting;
					if (now && allowed && epoch === target && handle && !working && !busy && picture === data) submit();
				}});
			} catch (err) { void open(); status(err.message || '无法读取画面',true); }
		}
		function ocInkBytes(data) { return Uint8Array.from(atob(data.split(',')[1]), s => s.charCodeAt(0)); }
		markBtn.onclick = () => editPicture('mark'); drawBtn.onclick = () => editPicture('draw');
		remove.onclick = () => { setPicture(null); sync(); }; thumb.onclick = () => editPicture('edit');
		footer.append(thumb, remove, model, notice, retry, send);
		dock.replaceChildren(head, log, checks, input, footer);
		dock.addEventListener('keydown', e => {
			e.stopPropagation();
			if (e.key === 'Escape' && !e.isComposing && e.target !== model) { e.preventDefault(); hide(); }
		});
		const panel = movable(dock, title, () => {
			const r = root.getBoundingClientRect(), v = screenBounds();
			const x = Math.max(0, v.x - r.left), y = Math.max(root.querySelector('.dc-bar')?.offsetHeight || 0, v.y - r.top);
			return { x, y, w: Math.min(r.right, v.x + v.w) - r.left - x, h: Math.min(r.bottom, v.y + v.h) - r.top - y, left: r.left, top: r.top };
		});
		let allowed = false, epoch = 0, handle, timer, busy = false, working = false, lastCheck = '', reading;
		const request = async (action, data = {}) => viewerChat({ action, handle, ...data });
		function status(message, error = false) {
			notice.textContent = message; notice.title = message;
			notice.classList.toggle('dc-error', error); retry.hidden = !error;
		}
		function sync() {
			model.hidden = !canChoose() || model.options.length < 2;
			model.disabled = working || busy;
			action(send, busy ? 'stop' : 'send', busy ? '停止回复' : '发送消息');
			send.disabled = !allowed || working || !handle || (!busy && !input.value.trim() && !picture);
			thumb.disabled = remove.disabled = markBtn.disabled = drawBtn.disabled = working;
			chatBtn.classList.toggle('dc-running', busy);
			chatBtn.setAttribute('aria-expanded', String(!dock.hidden));
		}
		function render(data) {
			const turns = data.turns || [];
			const follow = log.scrollHeight - log.clientHeight - log.scrollTop < 36;
			if (!turns.length) {
				log.replaceChildren(make('div', 'dc-empty', '可以直接聊天，也可以明确告诉我需要在电脑上做什么。\n\n不加入聊天历史。收起可续聊，关闭窗口即结束。'));
			} else {
				if (log.firstChild?.classList.contains('dc-empty')) log.replaceChildren();
				turns.forEach((turn, i) => {
					let pair = log.children[i];
					if (!pair) {
						pair = make('div', 'dc-turn');
						pair.append(make('div', 'dc-user'), make('div', 'dc-reply'), make('div', 'dc-step'));
						log.append(pair);
					}
					const step = turn.error || (turn.cancelled ? '已停止' : turn.progress || (data.busy && i === turns.length - 1 && !turn.reply ? '正在思考…' : ''));
					[turn.user, turn.reply, step].forEach((value, j) => {
						const line = pair.children[j];
						if (line.textContent !== (value || '')) line.textContent = value || '';
					});
					pair.lastChild.classList.toggle('dc-error', !!turn.error);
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
				if (actionName === 'send' && input.value.trim() === args.text) input.value = '';
				if (actionName === 'send' && args.image && args.image === picture) setPicture(null);
				working = false; busy = actionName !== 'stop'; sync();
				void read();
			} catch (e) {
				if (n === epoch) { working = false; status(e.message || '请求失败', true); sync(); }
			}
		}
		function hide() { dock.hidden = true; sync(); if (allowed) chatBtn.focus({ preventScroll: true }); }
		function end() {
			editor?.abort(); editor = null; setPicture(null);
			++epoch; clearTimeout(timer); reading = null;
			if (handle) void request('release').catch(() => {});
			handle = undefined; working = busy = false; dock.hidden = true;
			lastCheck = input.value = ''; model.replaceChildren(); checks.replaceChildren(); log.replaceChildren();
			status(''); sync();
		}
		async function open() {
			if (!allowed) return;
			dismiss(); dock.hidden = false; constrain(); sync();
			if (!matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true });
			if (working) return;
			if (handle) return read();
			const n = ++epoch;
			working = true; render({}); status('连接中…');
			try {
				const session = await request('open');
				if (n !== epoch) { void request('release', { handle: session.handle }).catch(() => {}); return; }
				if (!session?.handle) throw new Error('暂时无法创建临时对话。');
				handle = session.handle;
				working = false; status(''); sync();
				if (canChoose()) {
					const data = await request('models');
					if (n !== epoch || !canChoose()) return;
					model.replaceChildren(new Option('默认模型', ''), ...data.models.map(m => new Option(m.name, m.id)));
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
			void change('send', { text: input.value.trim() || '请看附图。', image:picture || undefined, modelId: canChoose() ? model.value : '' });
		}
		send.onclick = submit;
		input.oninput = sync;
		input.onkeydown = e => {
			if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
			if (matchMedia('(pointer: coarse)').matches && !e.ctrlKey && !e.metaKey) return;
			e.preventDefault(); if (!busy) submit();
		};
		chatBtn.onclick = () => dock.hidden ? open() : hide();
		retry.onclick = () => open(); fold.onclick = hide;
		exit.onclick = () => { end(); chatBtn.focus(); };
		fresh.onclick = () => { end(); void open(); };
		end();
		return { end, constrain, access(value) {
			chatBtn.hidden = !value;
			markBtn.hidden = drawBtn.hidden = !value;
			if (allowed && !value) end();
			allowed = value;
			if (!canChoose()) model.replaceChildren();
			if (!canApprove()) { checks.replaceChildren(); lastCheck = ''; }
			sync();
		} };
	}

	window.AllDeDesktopControls = function ({
		root, state, bar, info, dot, stText, metaText, pill, stage, ro,
		monSel, fpsSel, quality, pauseBtn, refreshBtn, fitBtn, shotBtn, fullBtn, closeBtn,
		ctlBtn, kbdBtn, keysBar, modes, dock, typeRow, typeInput, typeSend, typeEnter,
		img, wrap, cancelDrag, viewerChat, canChat = () => true, canChoose = () => true, canApprove = () => true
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
		info.replaceChildren(icon('monitor'), make('span', 'dc-title', '电脑控制'), dot, stText, pill, metaText);
		stage.setAttribute('aria-label', '远程电脑画面');
		const viewTools = make('div', 'dc-tools');
		const inputTools = make('div', 'dc-tools dc-input-tools');
		const settingsBtn = action(make('button', ''), 'settings', '画面设置');
		const keysBtn = make('button', 'dc-keys-toggle');
		action(refreshBtn, 'refresh', '刷新画面');
		action(shotBtn, 'camera', '保存截图');
		const markBtn = action(make('button',''), 'mark', '标注当前画面并发给 AI', '标注');
		const drawBtn = action(make('button',''), 'ink', '绘制并发给 AI');
		viewTools.append(pauseBtn, refreshBtn, fitBtn, shotBtn, markBtn, drawBtn);
		inputTools.append(ctlBtn, kbdBtn, keysBtn);
		const chatBtn = action(make('button', 'dc-chat-btn'), 'chat', '临时对话', '临时对话');
		const floatBtn = action(make('button', 'dc-float-btn'), 'float', '浮动窗口');
		bar.replaceChildren(info, viewTools, settingsBtn, inputTools, chatBtn, floatBtn, fullBtn);
		if (closeBtn) bar.append(action(closeBtn, 'close', '关闭电脑画面'));
		const backdrop = make('div', 'dc-backdrop');
		const settings = make('div', 'dc-popup dc-settings');
		settings.append(make('strong', 'dc-heading', '画面设置'));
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
		const assistant = temporaryPanel({ root, dock, chatBtn, dismiss, viewerChat, canChoose, canApprove, screenBounds, img, markBtn, drawBtn });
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
		root.append(bar, backdrop, settings, keysBar, stage, dock, ro);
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
			action(keysBtn, 'shortcuts', `鼠标模式：${mode} · 快捷键`, state.tapMode === 'left' ? '快捷键' : mode);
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
			action(ctlBtn, 'cursor', direct ? '关闭鼠标操控' : '开启鼠标操控', '操控');
			action(kbdBtn, 'keyboard', state.kbdOn ? '关闭键盘直传' : '开启键盘直传');
			pressed(ctlBtn, direct); pressed(kbdBtn, state.kbdOn);
		}
		dismiss(); syncMode(); syncView(); syncControl(false);
		function close() { dismiss(); assistant.end(); view.cancel(); view.reset(); typeInput.value = ''; state.kbdOn = false; }
		return { syncView, syncControl, syncMode, dismiss, close, dispose() {
			close(); observer.disconnect(); view.dispose();
			window.removeEventListener('resize', resize);
			window.visualViewport?.removeEventListener('resize', resize);
			window.removeEventListener('pagehide', close);
		} };
	};
})();
