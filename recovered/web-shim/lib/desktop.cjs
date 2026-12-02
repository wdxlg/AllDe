// OpenCode web-shim: desktop screen viewing & direct remote control via bundled opencode-winctl.exe.
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

function createDesktop({ app, opencodeRoot, log }) {
	let client = null;

	function findExe() {
		const candidates = [
			process.env.OPENCODE_WINCTL_EXE,
			app ? path.join(app, 'extensions', 'opencode', 'runtime', 'winctl', 'opencode-winctl.exe') : '',
			opencodeRoot ? path.join(opencodeRoot, 'resources', 'app', 'extensions', 'opencode', 'runtime', 'winctl', 'opencode-winctl.exe') : '',
			opencodeRoot ? path.join(opencodeRoot, 'vendor', 'opencode-winctl', 'bin', 'opencode-winctl.exe') : ''
		];
		for (const c of candidates) {
			if (c && fs.existsSync(c)) { return c; }
		}
		return '';
	}

	class Client {
		constructor(exe) {
			this.exe = exe;
			this.nextId = 1;
			this.pending = new Map();
			this.buf = '';
			this.idle = null;
			this.ready = new Promise((resolve, reject) => { this.rOk = resolve; this.rErr = reject; });
			const env = { ...process.env };
			delete env.ELECTRON_RUN_AS_NODE;
			this.child = cp.spawn(exe, ['--no-hooks'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env });
			this.child.stdout.setEncoding('utf8');
			this.child.stdout.on('data', (chunk) => this.onData(chunk));
			this.child.stderr.on('data', () => { });
			this.child.on('error', (err) => this.fail(err));
			this.child.on('exit', (code) => this.fail(new Error('winctl exited ' + code)));
			this.readyTimer = setTimeout(() => this.fail(new Error('winctl ready timeout')), 10000);
		}
		onData(chunk) {
			this.buf += chunk;
			for (let idx; (idx = this.buf.indexOf('\n')) >= 0;) {
				const line = this.buf.slice(0, idx).trim();
				this.buf = this.buf.slice(idx + 1);
				if (!line) { continue; }
				let msg;
				try { msg = JSON.parse(line); } catch { continue; }
				if (msg.event === 'ready') { clearTimeout(this.readyTimer); this.rOk(msg); continue; }
				const e = this.pending.get(msg.id);
				if (!e) { continue; }
				this.pending.delete(msg.id);
				clearTimeout(e.timer);
				e.resolve(msg);
			}
		}
		fail(err) {
			clearTimeout(this.readyTimer);
			clearTimeout(this.idle);
			if (client === this) { client = null; }
			try { this.rErr(err); } catch { }
			for (const e of this.pending.values()) { clearTimeout(e.timer); e.reject(err); }
			this.pending.clear();
			try { this.child.kill(); } catch { }
		}
		async call(cmd, args, timeoutMs = 15000) {
			await this.ready;
			clearTimeout(this.idle);
			const id = this.nextId++;
			return new Promise((resolve, reject) => {
				const done = () => this.armIdle();
				const timer = setTimeout(() => {
					this.pending.delete(id);
					done();
					reject(new Error('桌面助手响应超时'));
				}, timeoutMs);
				this.pending.set(id, {
					timer,
					resolve: (v) => { done(); resolve(v); },
					reject: (e) => { done(); reject(e); }
				});
				this.child.stdin.write(JSON.stringify({ ...(args || {}), id, cmd }) + '\n');
			});
		}
		armIdle() {
			clearTimeout(this.idle);
			if (this.pending.size) { return; }
			this.idle = setTimeout(() => this.close(), 5 * 60 * 1000);
			this.idle.unref && this.idle.unref();
		}
		close() {
			if (client === this) { client = null; }
			clearTimeout(this.idle);
			try { this.child.stdin.end(JSON.stringify({ cmd: 'shutdown' }) + '\n'); } catch { }
			setTimeout(() => { try { this.child.kill(); } catch { } }, 1500).unref?.();
		}
	}

	function ensure() {
		if (client) { return client; }
		const exe = findExe();
		if (!exe) { throw new Error('找不到 opencode-winctl.exe'); }
		client = new Client(exe);
		log && log('desktop helper started: ' + exe);
		return client;
	}

	return {
		available: () => process.platform === 'win32' && !!findExe(),
		async capture({ monitor = 'primary', maxWidth = 1280, quality = 72, cursor = true } = {}) {
			const r = await ensure().call('desktop_capture', { monitor, max_width: maxWidth, quality, cursor }, 15000);
			if (!r || !r.ok) { return { error: (r && r.text) || '获取电脑画面失败' }; }
			const d = r.data || {};
			if (typeof d.base64 !== 'string' || !d.base64) { return { error: '未获取到画面数据' }; }
			return {
				buffer: Buffer.from(d.base64, 'base64'),
				monitor: d.monitor || monitor,
				x: Number(d.x) || 0,
				y: Number(d.y) || 0,
				width: Number(d.width) || 0,
				height: Number(d.height) || 0,
				imgW: Number(d.img_w) || 0,
				imgH: Number(d.img_h) || 0,
				cursorX: Number(d.cursor_x) || 0,
				cursorY: Number(d.cursor_y) || 0,
				foreground: String(d.foreground || ''),
				monitors: Array.isArray(d.monitors) ? d.monitors : []
			};
		},
		async input(body) {
			const act = String((body && body.action) || '').trim().toLowerCase();
			const allowed = new Set(['move', 'click', 'down', 'up', 'drag', 'scroll', 'type', 'shortcut', 'key']);
			if (!allowed.has(act)) { throw new Error('不支持的操控动作：' + act); }
			const r = await ensure().call('remote_input', { ...body, action: act }, 15000);
			if (!r || !r.ok) { return { ok: false, error: (r && r.text) || '操控电脑失败' }; }
			return { ok: true };
		},
		close() { if (client) { client.close(); } }
	};
}

module.exports = { createDesktop };
