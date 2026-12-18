// Shared by the full workbench overlay and the embedded lite shell. The caller
// owns capture, permission checks, input transport and Chat dispatch.
(() => {
	'use strict';
	const paths = {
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
	window.AllDeDesktopControls = function ({
		root, state, bar, info, dot, stText, metaText, pill, stage, ro,
		monSel, fpsSel, quality, pauseBtn, refreshBtn, fitBtn, shotBtn, fullBtn, closeBtn,
		ctlBtn, kbdBtn, keysBar, modes, dock, typeRow, typeInput, typeSend, typeEnter,
		aiRow, aiInput, aiSend, aiModeBtn, aiChatBtn, aiStatus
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
		viewTools.append(pauseBtn, refreshBtn, fitBtn, shotBtn);
		inputTools.append(ctlBtn, kbdBtn, keysBtn);
		bar.replaceChildren(info, viewTools, settingsBtn, inputTools, fullBtn);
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
		root.addEventListener('fullscreenchange', syncView);
		// On narrow panes move secondary actions, not copies, into the settings panel.
		const observer = new ResizeObserver(([entry]) => {
			if (!entry.contentRect.width) return dismiss();
			if (entry.contentRect.width < 580) {
				if (viewTools.parentNode !== settings) settings.append(viewTools);
			} else if (viewTools.parentNode !== bar) bar.insertBefore(viewTools, settingsBtn);
		});
		observer.observe(root);
		dock.className = 'dc-dock';
		const tabs = make('div', 'dc-segment');
		const textTab = action(make('button', ''), 'text', '直接输入文字', '文字');
		const aiTab = action(make('button', ''), 'ai', 'AI 操控', 'AI 操控');
		tabs.append(textTab, aiTab);
		typeRow.className = aiRow.className = 'dc-row';
		typeInput.className = aiInput.className = 'dc-input';
		typeInput.placeholder = '输入到电脑当前焦点，Enter 发送并回车';
		aiInput.placeholder = '描述要让 AI 执行的操作';
		typeInput.setAttribute('aria-label', '直接输入到电脑');
		aiInput.setAttribute('aria-label', 'AI 操控指令');
		typeRow.replaceChildren(typeInput, action(typeSend, 'send', '只发送文字', '发送'), action(typeEnter, 'enter', '发送并回车'));
		aiRow.replaceChildren(aiInput);
		if (aiModeBtn) aiRow.append(aiModeBtn);
		if (aiChatBtn) aiRow.append(action(aiChatBtn, 'chat', '查看聊天进度'));
		aiRow.append(action(aiSend, 'send', '发送 AI 操控指令', '发送'));
		if (aiStatus) {
			aiStatus.className = 'dc-feedback';
			aiStatus.setAttribute('role', 'status');
			aiRow.append(aiStatus);
		}
		dock.replaceChildren(tabs, typeRow, aiRow);
		function selectRow(ai) {
			pressed(textTab, !ai); pressed(aiTab, ai);
			typeRow.hidden = ai; aiRow.hidden = !ai;
		}
		textTab.onclick = () => { selectRow(false); typeInput.focus(); };
		aiTab.onclick = () => { selectRow(true); aiInput.focus(); };
		selectRow(false);
		ro.className = 'dc-readonly-note';
		ro.replaceChildren(icon('lock'), '仅查看 · 如需操控，请在 AllDe 本体中授权');
		root.append(bar, backdrop, settings, keysBar, stage, dock, ro);
		function syncView() {
			action(pauseBtn, state.paused ? 'play' : 'pause', state.paused ? '继续刷新' : '暂停刷新');
			const actual = state.fit === 'actual';
			action(fitBtn, actual ? 'fit' : 'actual', actual ? '适应窗口' : '原始尺寸');
			const full = document.fullscreenElement === root;
			action(fullBtn, full ? 'exit' : 'full', full ? '退出全屏' : '全屏');
			if (aiModeBtn) action(aiModeBtn, state.aiNewChat ? 'add' : 'chat', '切换发送目标：' + (state.aiNewChat ? '新对话' : '当前对话'), state.aiNewChat ? '新对话' : '当前对话');
		}
		function syncMode() {
			for (const { btn, m } of modes) pressed(btn, m === state.tapMode);
			const mode = modes.find(x => x.m === state.tapMode)?.btn.textContent || '单击';
			action(keysBtn, 'shortcuts', `鼠标模式：${mode} · 快捷键`, state.tapMode === 'left' ? '快捷键' : mode);
			keysBtn.classList.toggle('dc-special', state.tapMode !== 'left');
		}
		function syncControl(canControl) {
			const direct = canControl && state.directOn;
			if (!canControl && !dock.hidden) selectRow(false);
			if (!direct) {
				state.kbdOn = false;
				if (openButton === keysBtn) dismiss();
			}
			pill.hidden = ro.hidden = canControl;
			dock.hidden = inputTools.hidden = !canControl;
			kbdBtn.disabled = keysBtn.disabled = !direct;
			stage.classList.toggle('ctl-on', direct);
			action(ctlBtn, 'cursor', direct ? '关闭鼠标操控' : '开启鼠标操控', '操控');
			action(kbdBtn, 'keyboard', state.kbdOn ? '关闭键盘直传' : '开启键盘直传');
			pressed(ctlBtn, direct); pressed(kbdBtn, state.kbdOn);
		}
		dismiss(); syncMode(); syncView(); syncControl(false);
		return { syncView, syncControl, syncMode, dismiss, dispose() { observer.disconnect(); dismiss(); } };
	};
})();
