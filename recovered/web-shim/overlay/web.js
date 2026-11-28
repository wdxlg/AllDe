/* OpenCode web-shim overlay: web-only behaviour. Runs after the workbench has been started.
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
			b.title = 'OpenCode desktop workbench running in the browser (web-shim)';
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
	const t = setInterval(() => { if (addBadge()) { clearInterval(t); } }, 250);
	setTimeout(() => clearInterval(t), 60000);
})();
