/* AllDe web-shim overlay: web-only behaviour. Runs after the workbench has been started.
 * Keep it to DOM-level tweaks; anything deeper belongs in the desktop source so both stay in sync. */
(function () {
	'use strict';
	function addBadge() {
		const right = document.querySelector('.monaco-workbench .part.statusbar .right-items');
		if (!right) { return false; }
		if (!document.querySelector('.oc-web-badge')) {
			const b = document.createElement('div');
			b.className = 'statusbar-item oc-web-badge';
			b.textContent = 'WEB';
			b.title = 'AllDe desktop workbench running in the browser (web-shim)';
			right.appendChild(b);
		}
		return true;
	}
	// hark-webfix2: like the desktop app, no browser context menu on empty workbench areas. The workbench's own menus
	// (they cancel the event themselves), text fields and selected text keep theirs.
	window.addEventListener('contextmenu', (e) => {
		if (e.defaultPrevented) { return; }
		const t = e.target;
		if (t && t.closest && t.closest('input, textarea, [contenteditable=""], [contenteditable="true"]')) { return; }
		const sel = window.getSelection && window.getSelection();
		if (sel && !sel.isCollapsed && String(sel).trim()) { return; }
		e.preventDefault();
	});
	addBadge();

	// ---------- hark-web-desktop: 电脑画面按钮（与协作等同排同款）与查看/操控页面 ----------
	const el = (tag, cls, text) => {
		const e = document.createElement(tag);
		if (cls) { e.className = cls; }
		if (text !== undefined) { e.textContent = text; }
		return e;
	};
	const CI = (name) => `<span class="codicon codicon-${name}"></span>`;
	const store = {
		get(k, d) { try { const v = localStorage.getItem('ocws.desk.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
		set(k, v) { try { localStorage.setItem('ocws.desk.' + k, JSON.stringify(v)); } catch { } }
	};
	const mapKey = (e) => {
		const k = String(e.key || '');
		const sp = { Enter: 'enter', Tab: 'tab', Escape: 'esc', Backspace: 'backspace', Delete: 'delete', Insert: 'insert', Home: 'home', End: 'end', PageUp: 'pageup', PageDown: 'pagedown', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ' ': 'space', PrintScreen: 'printscreen', Pause: 'pause', ContextMenu: 'apps' };
		if (/^F([1-9]|1[0-9]|2[0-4])$/.test(k)) { return k.toLowerCase(); }
		if (sp[k]) { return sp[k]; }
		if (k.length === 1 && /^[a-zA-Z0-9]$/.test(k)) { return k.toLowerCase(); }
		return '';
	};

	const D = {
		perms: { supported: false, canView: false, canControl: false },
		open: false,
		host: null,
		ui: null,
		monitor: store.get('monitor', 'primary'),
		fps: Number(store.get('fps', 2)),
		quality: Number(store.get('quality', 72)) || 72,
		maxWidth: Number(store.get('maxWidth', 1280)) || 1280,
		fit: store.get('fit', 'fit'),
		paused: false,
		directOn: true,
		kbdOn: false,
		tapMode: 'left',
		frameRequest: null,
		timer: null,
		blobUrl: '',
		meta: null,
		monitorsSig: ''
	};

	function syncToggleBtn() {
		if (D.open && (!D.perms.canView || !D.perms.supported)) { closeDesktopPage(); return; }
		const ul = document.querySelector('.monaco-workbench .part.titlebar .command-center .monaco-toolbar .actions-container');
		if (!ul) { return; }
		let li = ul.querySelector('li[data-oc-web-desktop="1"]');
		if (!D.perms.canView || !D.perms.supported || !window.__ocShim?.viewerPage) {
			if (li) { li.remove(); }
			return;
		}
		if (!li) {
			li = el('li', 'action-item menu-entry');
			li.setAttribute('role', 'presentation');
			li.setAttribute('data-oc-web-desktop', '1');
			const a = el('a', 'action-label codicon codicon-vm');
			a.setAttribute('role', 'button');
			a.tabIndex = 0;
			a.title = '电脑画面';
			a.setAttribute('aria-label', '电脑画面');
			a.onclick = (e) => { e.preventDefault(); e.stopPropagation(); toggleDesktopPage(); };
			a.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleDesktopPage(); } };
			li.appendChild(a);
			ul.appendChild(li);
		}
		const a = li.querySelector('a.action-label');
		if (a) {
			a.classList.toggle('checked', D.open);
			a.title = D.open ? '关闭电脑画面' : '电脑画面';
			a.setAttribute('aria-pressed', D.open ? 'true' : 'false');
		}
	}

	async function sendInput(payload) {
		if (!D.visible || document.hidden || !D.perms.canView || !D.perms.canControl) { return false; }
		try {
			const res = await fetch('/__shim/desktop/input', {
				method: 'POST', credentials: 'same-origin',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			});
			if (!res.ok) { return false; }
			setTimeout(() => { if (D.open && !D.paused) { pullFrame(true); } }, 140);
			return true;
		} catch { return false; }
	}

	function viewerChat(args) {
		const invoke = window.__ocShim?.viewerChat;
		if (!invoke) throw new Error('工作台正在加载，请稍后重试。');
		return invoke(args);
	}

	function buildPage() {
		const host = el('div', 'oc-ws-desk-host');
		const bar = el('div', 'oc-ws-desk-bar');
		const gL = el('div', 'oc-ws-desk-grp');
		const dot = el('span', 'oc-ws-desk-dot');
		const stText = el('span', '', '连接中…');
		const metaText = el('span', 'oc-ws-desk-meta', '');
		const pill = el('span', 'oc-ws-desk-pill', '');
		gL.append(dot, stText, metaText, pill);

		const monSel = el('select', 'oc-ws-desk-sel'); monSel.title = '选择显示器';
		monSel.append(new Option('主屏', 'primary'), new Option('全部屏幕', 'all'));
		monSel.value = D.monitor;
		monSel.onchange = () => { D.monitor = monSel.value; store.set('monitor', D.monitor); pullFrame(true); };

		const fpsSel = el('select', 'oc-ws-desk-sel'); fpsSel.title = '刷新频率';
		for (const [v, l] of [['4', '4 fps'], ['2', '2 fps'], ['1', '1 fps'], ['0.5', '0.5 fps'], ['0', '手动']]) { fpsSel.append(new Option(l, v)); }
		fpsSel.value = String(D.fps);
		fpsSel.onchange = () => { D.fps = Number(fpsSel.value) || 0; store.set('fps', D.fps); scheduleNext(0); };

		const qSel = el('select', 'oc-ws-desk-sel'); qSel.title = '画质';
		for (const [v, l] of [['960:60', '流畅'], ['1280:72', '均衡'], ['1920:82', '高清']]) { qSel.append(new Option(l, v)); }
		qSel.value = `${D.maxWidth}:${D.quality}`;
		if (!qSel.value) { qSel.value = '1280:72'; }
		qSel.onchange = () => { const [w, q] = qSel.value.split(':').map(Number); D.maxWidth = w || 1280; D.quality = q || 72; store.set('maxWidth', D.maxWidth); store.set('quality', D.quality); pullFrame(true); };

		const mkBtn = (icon, label, title, onClick) => {
			const b = el('button', 'oc-ws-desk-btn'); b.type = 'button'; b.title = title || label;
			b.innerHTML = CI(icon) + (label ? `<span>${label}</span>` : '');
			b.onclick = onClick;
			return b;
		};
		const pauseBtn = mkBtn('debug-pause', '暂停', '暂停 / 继续刷新', () => {
			D.paused = !D.paused;
			controls.syncView();
			if (!D.paused) { pullFrame(true); } else { dot.className = 'oc-ws-desk-dot paused'; stText.textContent = '已暂停'; }
		});
		const refBtn = mkBtn('refresh', '', '立即刷新', () => pullFrame(true));
		const fitBtn = mkBtn('screen-normal', D.fit === 'actual' ? '原始' : '适应', '切换适应窗口 / 原始尺寸', () => {
			D.fit = D.fit === 'actual' ? 'fit' : 'actual';
			store.set('fit', D.fit);
			stage.classList.toggle('fit-actual', D.fit === 'actual');
			controls.syncView();
		});
		const shotBtn = mkBtn('device-camera', '', '保存截图', () => {
			if (!D.blobUrl) { return; }
			const a = document.createElement('a'); a.href = D.blobUrl; a.download = 'desktop-' + new Date().toISOString().replace(/[:.]/g, '-') + '.jpg'; a.click();
		});
		const fullBtn = mkBtn('screen-full', '', '全屏查看', () => {
			if (document.fullscreenElement) { document.exitFullscreen().catch(() => { }); }
			else if (host.requestFullscreen) { host.requestFullscreen().catch(() => { }); }
		});
		const ctlBtn = mkBtn('remote', '直接操控', '开启后点击/拖动/滚轮画面可直接操控电脑', () => {
			if (!D.perms.canControl) { return; }
			D.directOn = !D.directOn;
			syncUiPerms();
		});
		const kbdBtn = mkBtn('keyboard', '键盘直传', '聚焦画面时将键盘按键直接传到电脑', () => {
			if (!D.perms.canControl) { return; }
			D.kbdOn = !D.kbdOn;
			syncUiPerms();
			if (D.kbdOn) { stage.focus(); }
		});

		const keysBar = el('div', 'oc-ws-desk-keys');
		const modes = [];
		for (const [m, l] of [['left', '单击'], ['dbl', '双击'], ['right', '右键']]) {
			const b = el('button', 'oc-ws-desk-chip' + (D.tapMode === m ? ' on' : ''), l); b.type = 'button';
			b.onclick = () => { D.tapMode = m; for (const x of modes) { x.btn.classList.toggle('on', x.m === m); } };
			modes.push({ m, btn: b }); keysBar.appendChild(b);
		}
		for (const [l, seq] of [['Win', 'win'], ['Alt+Tab', 'alt+tab'], ['Win+D', 'win+d'], ['Esc', 'esc'], ['Enter', 'enter'], ['Backspace', 'backspace'], ['Ctrl+C', 'ctrl+c'], ['Ctrl+V', 'ctrl+v'], ['Ctrl+Z', 'ctrl+z'], ['Ctrl+A', 'ctrl+a'], ['Ctrl+S', 'ctrl+s'], ['↑', 'up'], ['↓', 'down'], ['←', 'left'], ['→', 'right'], ['任务管理器', 'ctrl+shift+esc']]) {
			const b = el('button', 'oc-ws-desk-chip', l); b.type = 'button';
			b.onclick = () => sendInput({ action: 'shortcut', keys: seq });
			keysBar.appendChild(b);
		}

		const stage = el('div', 'oc-ws-desk-stage' + (D.fit === 'actual' ? ' fit-actual' : ''));
		stage.tabIndex = 0;
		const wrap = el('div', 'oc-ws-desk-wrap');
		const img = el('img', 'oc-ws-desk-img'); img.alt = '电脑画面'; img.draggable = false;
		wrap.appendChild(img);
		const ov = el('div', 'oc-ws-desk-ov');
		const ovMsg = el('div', '', '正在获取电脑画面…');
		const ovRetry = mkBtn('refresh', '重试', '重新获取画面', () => pullFrame(true));
		ovRetry.classList.add('primary', 'hidden');
		ov.append(ovMsg, ovRetry);
		stage.append(wrap, ov);

		const dock = el('div', 'oc-ws-desk-dock');
		const typeRow = el('form', 'oc-ws-desk-row');
		const typeLbl = el('span', 'oc-ws-desk-lbl'); typeLbl.innerHTML = CI('keyboard') + '<span>直接输入</span>';
		const typeIn = el('input', 'oc-ws-desk-in'); typeIn.type = 'text'; typeIn.placeholder = '向电脑当前焦点输入文字（支持中文 / 符号）…'; typeIn.autocomplete = 'off';
		const doType = async (enter) => {
			const text = typeIn.value; if (!text && !enter) { return; }
			if (await sendInput({ action: 'type', text, press_enter: enter })) { typeIn.value = ''; }
		};
		const typeSend = mkBtn('send', '输入', '发送到电脑', () => doType(false));
		const typeEnter = mkBtn('newline', '输入+回车', '发送并回车', () => doType(true));
		typeRow.append(typeLbl, typeIn, typeSend, typeEnter);
		typeRow.onsubmit = (e) => { e.preventDefault(); doType(true); };

		const ro = el('div', 'oc-ws-desk-ro hidden');
		ro.innerHTML = CI('lock') + '<span>当前账号只能查看。可在电脑端「网页端 → 访问账号与权限」中开启「控制电脑」。</span>';

		const controls = window.AllDeDesktopControls({
			root: host, state: D, bar, info: gL, dot, stText, metaText, pill, stage, ro,
			monSel, fpsSel, quality: qSel, pauseBtn, refreshBtn: refBtn, fitBtn, shotBtn, fullBtn,
			ctlBtn, kbdBtn, keysBar, modes, dock, typeRow, typeInput: typeIn, typeSend, typeEnter,
			img, wrap, viewerChat, cancelDrag: () => { drag0 = null; }
		});

		const mapPt = (cx, cy) => {
			if (!D.meta || !D.meta.width || !D.meta.height) { return null; }
			const r = img.getBoundingClientRect();
			if (!r.width || !r.height) { return null; }
			const rx = Math.max(0, Math.min(1, (cx - r.left) / r.width));
			const ry = Math.max(0, Math.min(1, (cy - r.top) / r.height));
			return { x: D.meta.x + Math.min(D.meta.width - 1, Math.floor(rx * D.meta.width)), y: D.meta.y + Math.min(D.meta.height - 1, Math.floor(ry * D.meta.height)), px: rx * r.width, py: ry * r.height };
		};
		const rip = (px, py, right) => {
			const d = el('div', 'oc-ws-desk-rip' + (right ? ' right' : ''));
			d.style.left = px + 'px'; d.style.top = py + 'px';
			wrap.appendChild(d);
			setTimeout(() => d.remove(), 480);
		};

		let drag0 = null;
		img.addEventListener('pointerdown', (e) => {
			if (!D.perms.canControl || !D.directOn || e.button === 2) { return; }
			const pt = mapPt(e.clientX, e.clientY); if (!pt) { return; }
			e.preventDefault();
			stage.focus({ preventScroll: true });
			drag0 = { ...pt, cx: e.clientX, cy: e.clientY, btn: e.button === 1 ? 'middle' : 'left', at: Date.now(), pid: e.pointerId };
			try { img.setPointerCapture(e.pointerId); } catch { }
		});
		img.addEventListener('pointerup', (e) => {
			if (!drag0 || drag0.pid !== e.pointerId) { return; }
			const s0 = drag0; drag0 = null;
			try { img.releasePointerCapture(e.pointerId); } catch { }
			if (!D.perms.canControl || !D.directOn) { return; }
			const pt = mapPt(e.clientX, e.clientY) || s0;
			if (Math.hypot(e.clientX - s0.cx, e.clientY - s0.cy) > 8) {
				rip(pt.px, pt.py, false);
				sendInput({ action: 'drag', from: [s0.x, s0.y], to: [pt.x, pt.y], button: s0.btn, duration_ms: Math.min(800, Math.max(120, Date.now() - s0.at)) });
				return;
			}
			const mods = [];
			if (e.ctrlKey) { mods.push('ctrl'); }
			if (e.shiftKey) { mods.push('shift'); }
			if (e.altKey) { mods.push('alt'); }
			const btn = s0.btn !== 'left' ? s0.btn : (D.tapMode === 'right' ? 'right' : 'left');
			const clicks = D.tapMode === 'dbl' ? 2 : 1;
			rip(pt.px, pt.py, btn === 'right');
			sendInput({ action: 'click', x: pt.x, y: pt.y, button: btn, clicks, modifiers: mods });
		});
		img.addEventListener('pointercancel', () => { drag0 = null; });
		// Both pointer releases have already been forwarded.
		img.addEventListener('dblclick', e => e.preventDefault());
		img.addEventListener('contextmenu', (e) => {
			if (!D.perms.canControl || !D.directOn) { return; }
			const pt = mapPt(e.clientX, e.clientY); if (!pt) { return; }
			e.preventDefault(); e.stopPropagation(); rip(pt.px, pt.py, true);
			sendInput({ action: 'click', x: pt.x, y: pt.y, button: 'right', clicks: 1 });
		});
		let wt = null, wy = 0, wx = 0, wp = null;
		img.addEventListener('wheel', (e) => {
			if (!D.perms.canControl || !D.directOn) { return; }
			const pt = mapPt(e.clientX, e.clientY); if (!pt) { return; }
			e.preventDefault(); wp = pt; wy += e.deltaY; wx += e.deltaX;
			if (!wt) {
				wt = setTimeout(() => {
					wt = null; const p0 = wp, dy = wy, dx = wx; wy = 0; wx = 0; if (!p0) { return; }
					if (Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) > 1) { sendInput({ action: 'scroll', x: p0.x, y: p0.y, direction: dy > 0 ? 'down' : 'up', amount: Math.max(1, Math.min(12, Math.round(Math.abs(dy) / 80) || 3)) }); }
					else if (Math.abs(dx) > 1) { sendInput({ action: 'scroll', x: p0.x, y: p0.y, direction: dx > 0 ? 'right' : 'left', amount: Math.max(1, Math.min(12, Math.round(Math.abs(dx) / 80) || 3)) }); }
				}, 90);
			}
		}, { passive: false });

		stage.addEventListener('keydown', (e) => {
			if (!D.perms.canControl || !D.directOn || !D.kbdOn) { return; }
			if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { return; }
			if (e.key === 'Control' || e.key === 'Shift' || e.key === 'Alt' || e.key === 'Meta') { return; }
			e.preventDefault(); e.stopPropagation();
			const mods = [];
			if (e.ctrlKey) { mods.push('ctrl'); }
			if (e.altKey) { mods.push('alt'); }
			if (e.shiftKey && (mods.length > 0 || e.key.length > 1)) { mods.push('shift'); }
			const m = mapKey(e);
			if (mods.length > 0 && m) { sendInput({ action: 'shortcut', keys: mods.concat([m]).join('+') }); }
			else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) { sendInput({ action: 'type', text: e.key, press_enter: false }); }
			else if (m) { sendInput({ action: 'shortcut', keys: m }); }
		});

		D.ui = { host, dot, stText, metaText, monSel, stage, img, ov, ovMsg, ovRetry, controls };
		syncUiPerms();
		return host;
	}

	function syncUiPerms() {
		if (!D.ui) { return; }
		D.ui.controls.syncControl(!!D.perms.canControl && !!D.perms.canView);
	}

	function scheduleNext(ms) {
		clearTimeout(D.timer); D.timer = null;
		if (!D.visible || document.hidden || D.paused || !(D.fps > 0)) { return; }
		D.timer = setTimeout(() => pullFrame(false), typeof ms === 'number' ? ms : Math.max(180, Math.round(1000 / D.fps)));
	}

	function stopFrames() {
		clearTimeout(D.timer); D.timer = null;
		D.frameRequest?.abort(); D.frameRequest = null;
	}
	async function pullFrame(manual) {
		if (!D.visible || !D.ui || D.frameRequest || document.hidden || (!manual && D.paused)) { return; }
		if (!D.perms.canView) { closeDesktopPage(); return; }
		const request = D.frameRequest = new AbortController();
		const timeout = setTimeout(() => request.abort(), 20000);
		const t0 = Date.now();
		try {
			const q = new URLSearchParams({ monitor: D.monitor, maxWidth: String(D.maxWidth), quality: String(D.quality), cursor: '1', _: String(t0) });
			const res = await fetch('/__shim/desktop/screen?' + q.toString(), { credentials: 'same-origin', cache: 'no-store', signal: request.signal });
			if (D.frameRequest !== request) { return; }
			if (!res.ok) {
				let msg = '获取电脑画面失败（HTTP ' + res.status + '）';
				try { const j = await res.json(); if (j && j.error) { msg = j.error; } } catch { }
				if (D.frameRequest !== request) { return; }
				D.ui.dot.className = 'oc-ws-desk-dot err'; D.ui.stText.textContent = '画面暂不可用';
				D.ui.ovMsg.textContent = msg; D.ui.ovRetry.classList.remove('hidden'); D.ui.ov.classList.remove('hidden');
				if (res.status === 403 || res.status === 401) { closeDesktopPage(); void pollPerms(); return; }
				scheduleNext(2000);
				return;
			}
			const mh = res.headers.get('X-OC-Screen-Meta');
			if (mh) {
				try {
					D.meta = JSON.parse(decodeURIComponent(mh));
					if (typeof D.meta.canControl === 'boolean' && D.perms.canControl !== D.meta.canControl) {
						D.perms.canControl = D.meta.canControl; syncUiPerms();
					}
					if (Array.isArray(D.meta.monitors) && D.meta.monitors.length) {
						const sig = D.meta.monitors.map((m) => `${m.index}:${m.width}x${m.height}:${m.primary}`).join('|');
						if (sig !== D.monitorsSig) {
							D.monitorsSig = sig;
							const cur = D.monitor;
							D.ui.monSel.textContent = '';
							D.ui.monSel.append(new Option('主屏', 'primary'));
							if (D.meta.monitors.length > 1) { D.ui.monSel.append(new Option('全部屏幕', 'all')); }
							for (const m of D.meta.monitors) { D.ui.monSel.append(new Option(`显示器 ${Number(m.index) + 1}${m.primary ? ' (主)' : ''} · ${m.width}×${m.height}`, String(m.index))); }
							D.ui.monSel.value = [...D.ui.monSel.options].some((o) => o.value === cur) ? cur : 'primary';
						}
					}
					const parts = [];
					if (D.meta.width && D.meta.height) { parts.push(`${D.meta.width}×${D.meta.height}`); }
					if (D.meta.foreground) { parts.push(D.meta.foreground); }
					D.ui.metaText.textContent = parts.join(' · ');
					D.ui.metaText.title = D.ui.metaText.textContent;
				} catch { }
			}
			const blob = await res.blob();
			if (D.frameRequest !== request) { return; }
			const nextUrl = URL.createObjectURL(blob);
			const prevUrl = D.blobUrl;
			D.blobUrl = nextUrl;
			D.ui.img.src = nextUrl;
			if (prevUrl) { setTimeout(() => { try { URL.revokeObjectURL(prevUrl); } catch { } }, 100); }
			D.ui.ov.classList.add('hidden');
			D.ui.dot.className = D.paused ? 'oc-ws-desk-dot paused' : 'oc-ws-desk-dot live';
			D.ui.stText.textContent = D.paused ? '已暂停' : (D.fps > 0 ? `实时 · ${Date.now() - t0}ms` : '手动刷新');
			scheduleNext();
		} catch (e) {
			if (D.frameRequest !== request) { return; }
			D.ui.dot.className = 'oc-ws-desk-dot err'; D.ui.stText.textContent = '连接中断';
			D.ui.ovMsg.textContent = '无法连接电脑画面：' + ((e && e.message) || e);
			D.ui.ovRetry.classList.remove('hidden'); D.ui.ov.classList.remove('hidden');
			scheduleNext(2500);
		} finally {
			clearTimeout(timeout);
			if (D.frameRequest === request) { D.frameRequest = null; }
		}
	}

	function openDesktopPage() {
		if (D.open || !D.perms.canView || !window.__ocShim?.viewerPage) return;
		if (!D.host) { D.host = buildPage(); }
		D.open = true;
		const page = D.page = {
			host: D.host,
			visible(on) {
				if (D.page !== page) return;
				D.visible = on && D.perms.canView && !D.closing;
				D.host.classList.toggle('hidden', !D.visible);
				if (!D.visible) { stopFrames(); D.ui.controls.dismiss(); return; }
				if (!D.paused || !D.blobUrl) void pullFrame(true);
			},
			closed() { if (D.page === page) releaseDesktopPage(); }
		};
		syncUiPerms();
		syncToggleBtn();
		window.__ocShim.viewerPage(page).catch(e => { page.closed(); console.warn('无法打开电脑页面', e); });
	}

	function closeDesktopPage() {
		if (!D.open || D.closing) return;
		const page = D.page;
		D.closing = true;
		page.visible(false);
		Promise.resolve(window.__ocShim?.viewerPage?.()).catch(e => console.warn('无法关闭电脑页面', e)).finally(page.closed);
	}

	function releaseDesktopPage() {
		D.open = D.visible = D.closing = false;
		D.page = undefined;
		D.ui?.controls.close();
		stopFrames();
		if (D.host) { D.host.classList.add('hidden'); }
		if (D.ui) { D.ui.img.removeAttribute('src'); }
		D.meta = null;
		if (D.blobUrl) { try { URL.revokeObjectURL(D.blobUrl); } catch { } D.blobUrl = ''; }
		syncToggleBtn();
	}

	function toggleDesktopPage() {
		if (D.open) { closeDesktopPage(); } else { openDesktopPage(); }
	}

	let polling;
	function pollPerms() {
		if (!polling) { polling = readPerms().finally(() => { polling = null; }); }
		return polling;
	}
	async function readPerms() {
		const ctl = new AbortController(), timeout = setTimeout(() => ctl.abort(), 10000);
		try {
			const res = await fetch('/__shim/desktop/me', { credentials: 'same-origin', cache: 'no-store', signal: ctl.signal });
			if (!res.ok && res.status !== 401 && res.status !== 403) { return false; }
			const data = res.ok ? await res.json() : {};
			D.perms = { supported: !!data.supported, canView: !!data.canView, canControl: !!data.canControl };
			syncToggleBtn();
			syncUiPerms();
			return res.ok;
		} catch { return false; }
		finally { clearTimeout(timeout); }
	}

	window.addEventListener('allde-viewer-ready', syncToggleBtn);
	let pollTimer;
	function refresh() {
		clearTimeout(pollTimer);
		if (document.hidden) { stopFrames(); return; }
		void pollPerms();
		pollTimer = setTimeout(refresh, D.open ? 4000 : 15000);
	}
	document.addEventListener('visibilitychange', () => { refresh(); if (!document.hidden) { scheduleNext(0); } });
	refresh();
})();

/* impl-remote-20261210: keep this tab awake while it is open. The AllDe extension in the remote host checks that the
 * page still answers (allde.bridge.clientGoneStopSeconds); a frozen/sleeping background tab would not answer and
 * would look closed. Edge/Chrome do not put a tab holding a Web Lock to sleep. */
(function () {
	'use strict';
	if (!navigator.locks || typeof navigator.locks.request !== 'function') { console.info('[AllDe web] Web Locks unavailable: a background tab may sleep and look closed to AllDe'); return; }
	navigator.locks.request('allde-web-shim-keepawake', { mode: 'shared' }, () => new Promise(() => { })).catch(() => { });
})();
