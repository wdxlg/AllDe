'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const os = require('node:os');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const { parseSshEndpointInput, isPlaceholderHost } = require('./profiles.js');

const TUNNEL_PROXY_GROUP = 'ALLDE-TUNNEL';
const CLOUD_PROXY_GROUP = 'ALLDE-CLOUD';
const TUNNEL_PROXY_DIRECT = 'DIRECT';
const CLOUD_PROBE_SLOTS = 6;
const CLOUD_WINNER_TTL_MS = 5 * 60 * 1000;
const DUMMY_NODE_RE = /剩余流量|套餐到期|到期时间|距离下次重置|流量重置|官网|网址|过期|expire|traffic\s*left/i;
const NEARBY_REGION_RE = /香港|台湾|台灣|台北|日本|东京|東京|大阪|新加坡|狮城|獅城|韩国|韓國|首尔|首爾|\b(HK|TW|JP|SG|KR|Hong[\s-]?Kong|Taiwan|Tokyo|Osaka|Singapore|Seoul)\b/i;

function freePort() {
	return new Promise((resolve, reject) => {
		const s = net.createServer();
		s.unref();
		s.on('error', reject);
		s.listen(0, '127.0.0.1', () => {
			const { port } = s.address();
			s.close(() => resolve(port));
		});
	});
}

function portOpen(port, timeoutMs = 300) {
	return new Promise((resolve) => {
		const sock = net.connect({ host: '127.0.0.1', port });
		const done = (v) => {
			sock.removeAllListeners();
			sock.on('error', () => {});
			try { sock.destroy(); } catch {}
			resolve(v);
		};
		sock.setTimeout(timeoutMs, () => done(false));
		sock.once('connect', () => done(true));
		sock.once('error', () => done(false));
	});
}

async function uniqueFreePort(usedSet) {
	for (let i = 0; i < 16; i++) {
		const p = await freePort();
		if (!usedSet.has(p)) {
			usedSet.add(p);
			return p;
		}
	}
	const fallback = await freePort();
	usedSet.add(fallback);
	return fallback;
}

function probeSshBannerViaMixedPort(localProxyPort, targetHost, targetPort, timeoutMs = 2800) {
	return new Promise((resolve) => {
		const started = Date.now();
		const sock = net.connect({ host: '127.0.0.1', port: localProxyPort });
		let done = false;
		let stage = 'hdr';
		let buf = Buffer.alloc(0);
		const finish = (res) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			sock.removeAllListeners();
			sock.on('error', () => {});
			try { sock.destroy(); } catch {}
			resolve(res);
		};
		const timer = setTimeout(() => finish({ ok: false, reason: 'timeout' }), timeoutMs);
		timer.unref?.();
		sock.once('connect', () => {
			const fmtHost = targetHost.includes(':') && !targetHost.startsWith('[') ? `[${targetHost}]` : targetHost;
			sock.write(`CONNECT ${fmtHost}:${targetPort} HTTP/1.1\r\nHost: ${fmtHost}:${targetPort}\r\nProxy-Connection: keep-alive\r\n\r\n`);
		});
		sock.on('data', (chunk) => {
			if (done) return;
			buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
			if (stage === 'hdr') {
				const idx = buf.indexOf('\r\n\r\n');
				if (idx === -1) {
					if (buf.length > 16384) finish({ ok: false, reason: 'header_overflow' });
					return;
				}
				const head = buf.subarray(0, idx).toString('utf8');
				buf = buf.subarray(idx + 4);
				const statusLine = head.split('\r\n')[0] || '';
				if (!/^HTTP\/1\.[01]\s+200\b/i.test(statusLine)) {
					finish({ ok: false, reason: statusLine || 'connect_rejected' });
					return;
				}
				stage = 'banner';
			}
			if (stage === 'banner' && buf.length >= 4) {
				const txt = buf.toString('utf8', 0, Math.min(buf.length, 256));
				if (txt.includes('SSH-')) finish({ ok: true, latencyMs: Math.max(1, Date.now() - started) });
				else if (buf.length > 512) finish({ ok: false, reason: 'non_ssh_banner' });
			}
		});
		sock.once('end', () => finish({ ok: false, reason: 'eof_before_banner' }));
		sock.once('close', () => finish({ ok: false, reason: 'closed' }));
		sock.once('error', (err) => finish({ ok: false, reason: err?.code || err?.message || 'error' }));
	});
}

function probeDirectSshBanner(targetHost, targetPort, timeoutMs = 1200) {
	return new Promise((resolve) => {
		const started = Date.now();
		const sock = net.connect({ host: targetHost, port: targetPort });
		let done = false;
		let buf = Buffer.alloc(0);
		const finish = (res) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			sock.removeAllListeners();
			sock.on('error', () => {});
			try { sock.destroy(); } catch {}
			resolve(res);
		};
		const timer = setTimeout(() => finish({ ok: false, reason: 'timeout' }), timeoutMs);
		timer.unref?.();
		sock.on('data', (chunk) => {
			if (done) return;
			buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
			if (buf.length >= 4) {
				const txt = buf.toString('utf8', 0, Math.min(buf.length, 256));
				if (txt.includes('SSH-')) finish({ ok: true, latencyMs: Math.max(1, Date.now() - started) });
				else if (buf.length > 512) finish({ ok: false, reason: 'non_ssh_banner' });
			}
		});
		sock.once('end', () => finish({ ok: false, reason: 'eof' }));
		sock.once('error', (err) => finish({ ok: false, reason: err?.code || err?.message || 'error' }));
	});
}

/**
 * Local UI-host fallback Mihomo coordinator so Cloud Server fastest-node selection
 * works identically even when the window is in Cloud Mode (`vscode-remote://allde-cloud+...`),
 * where `allde.allde` runs on the remote server while `allde-cloud` runs on the local PC!
 */
function createCloudNodeSelector({ vscode, context, isCloudMode = () => false, log = () => {}, onStateUpdated = null }) {
	const tunnelProxyDir = context && context.globalStorageUri
		? path.resolve(context.globalStorageUri.fsPath, '..', 'allde.allde', 'tunnel-proxy')
		: '';
	const stateFile = tunnelProxyDir ? path.join(tunnelProxyDir, 'state.json') : '';
	const providerDir = tunnelProxyDir ? path.join(tunnelProxyDir, 'providers') : '';
	const configFile = tunnelProxyDir ? path.join(tunnelProxyDir, 'config.yaml') : '';
	const mihomoBin = vscode && vscode.env && vscode.env.appRoot
		? path.join(vscode.env.appRoot, 'extensions', 'allde', 'proxy-core', process.platform === 'win32' ? 'mihomo.exe' : 'mihomo')
		: '';

	let localChild = null;
	let startingPromise = null;
	let lastAutoDiscoverAt = 0;
	const winners = new Map();
	const httpRtt = new Map();

	function readDiskState() {
		if (!stateFile || !fs.existsSync(stateFile)) return null;
		try {
			const raw = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
			if (!raw || typeof raw !== 'object') return null;
			return raw;
		} catch {
			return null;
		}
	}

	async function saveDiskState(st) {
		if (!stateFile) return;
		await fsp.mkdir(tunnelProxyDir, { recursive: true });
		await fsp.writeFile(stateFile, JSON.stringify(st, null, 2), 'utf8');
	}

	function sourceFile(id, part = 0) {
		return path.join(providerDir, part ? `${id}-${part}.txt` : `${id}.txt`);
	}
	function providerKey(id, part = 0) {
		return part ? `src_${id}_${part}` : `src_${id}`;
	}
	function partCount(src) {
		return Math.max(1, Number(src?.parts) || 1);
	}

	function controllerCall(st, method, route, body, timeoutMs = 4000) {
		if (!st || !st.controllerPort) return Promise.reject(new Error('no controller port'));
		const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
		return new Promise((resolve, reject) => {
			const req = http.request({
				host: '127.0.0.1',
				port: st.controllerPort,
				method,
				path: route,
				timeout: timeoutMs,
				agent: false,
				headers: {
					Authorization: `Bearer ${st.secret || ''}`,
					...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {})
				}
			}, (res) => {
				const chunks = [];
				res.on('data', (c) => chunks.push(c));
				res.on('end', () => {
					const text = Buffer.concat(chunks).toString('utf8');
					let data;
					try { data = text ? JSON.parse(text) : undefined; } catch {}
					resolve({ status: res.statusCode || 0, data, text });
				});
			});
			req.on('timeout', () => req.destroy(new Error('timeout')));
			req.on('error', reject);
			if (payload) req.write(payload);
			req.end();
		});
	}

	async function isCoreAlive(st) {
		if (!st || !st.controllerPort) return false;
		try {
			const r = await controllerCall(st, 'GET', '/version', undefined, 800);
			return r.status === 200;
		} catch {
			return false;
		}
	}

	function buildFallbackConfig(st) {
		const probePorts = Array.isArray(st.probePorts) ? st.probePorts.filter((p) => Number.isInteger(p) && p > 0) : [];
		const lines = [
			`mixed-port: ${st.mixedPort}`,
			'allow-lan: false',
			'bind-address: 127.0.0.1',
			'mode: rule',
			'log-level: warning',
			'ipv6: false',
			'unified-delay: true',
			'tcp-concurrent: true',
			`external-controller: 127.0.0.1:${st.controllerPort}`,
			`secret: ${JSON.stringify(String(st.secret || ''))}`,
			'profile:',
			'  store-selected: false'
		];
		if (st.cloudMixedPort > 0) {
			lines.push(
				'listeners:',
				'  - name: "allde-cloud-main"',
				'    type: mixed',
				`    port: ${st.cloudMixedPort}`,
				'    listen: 127.0.0.1',
				'    udp: false',
				`    proxy: ${JSON.stringify(CLOUD_PROXY_GROUP)}`
			);
			for (let i = 0; i < probePorts.length; i++) {
				lines.push(
					`  - name: "allde-cloud-probe-${i}"`,
					'    type: mixed',
					`    port: ${probePorts[i]}`,
					'    listen: 127.0.0.1',
					'    udp: false',
					`    proxy: ${JSON.stringify(`${CLOUD_PROXY_GROUP}-PROBE-${i}`)}`
				);
			}
		}
		const sources = Array.isArray(st.sources) ? st.sources : [];
		const providers = sources.filter((s) => fs.existsSync(sourceFile(s.id)));
		if (providers.length) {
			lines.push('proxy-providers:');
			for (const src of providers) {
				for (let p = 0; p < partCount(src); p++) {
					const f = sourceFile(src.id, p);
					if (!fs.existsSync(f)) continue;
					lines.push(
						`  ${JSON.stringify(providerKey(src.id, p))}:`,
						'    type: file',
						`    path: ${JSON.stringify(f)}`,
						'    health-check:',
						'      enable: false'
					);
				}
			}
		}
		const used = providers.flatMap((s) =>
			Array.from({ length: partCount(s) }, (_, p) => p)
				.filter((p) => fs.existsSync(sourceFile(s.id, p)))
				.map((p) => providerKey(s.id, p))
		);
		const groupProxies = [TUNNEL_PROXY_DIRECT];
		lines.push('proxy-groups:', `  - name: ${JSON.stringify(TUNNEL_PROXY_GROUP)}`, '    type: select', `    proxies: ${JSON.stringify(groupProxies)}`);
		if (used.length) lines.push(`    use: ${JSON.stringify(used)}`);
		if (st.cloudMixedPort > 0) {
			lines.push(`  - name: ${JSON.stringify(CLOUD_PROXY_GROUP)}`, '    type: select', `    proxies: ${JSON.stringify(groupProxies)}`);
			if (used.length) lines.push(`    use: ${JSON.stringify(used)}`);
			for (let i = 0; i < probePorts.length; i++) {
				lines.push(`  - name: ${JSON.stringify(`${CLOUD_PROXY_GROUP}-PROBE-${i}`)}`, '    type: select', `    proxies: ${JSON.stringify(groupProxies)}`);
				if (used.length) lines.push(`    use: ${JSON.stringify(used)}`);
			}
		}
		lines.push('rules:', `  - MATCH,${TUNNEL_PROXY_GROUP}`, '');
		return lines.join('\n');
	}

	async function ensureAutoDiscoveredOnDisk() {
		if (!tunnelProxyDir || !mihomoBin || !fs.existsSync(mihomoBin)) return;
		let st = readDiskState();
		if (st && ((Array.isArray(st.sources) && st.sources.length > 0) || st.userClearedSources)) return;
		if (Date.now() - lastAutoDiscoverAt < 30000) return;
		lastAutoDiscoverAt = Date.now();
		if (process.platform !== 'win32') return;
		let v2Dir = '';
		try {
			const out = cp.execFileSync('powershell.exe', [
				'-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
				"[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(v2rayN|xray|sing-box|clash|verge|mihomo)' } | ForEach-Object { try { $_.Path } catch {} } | Where-Object { $_ } | Select-Object -Unique; exit 0"
			], { encoding: 'utf8', timeout: 4000, windowsHide: true });
			const excl = path.resolve(tunnelProxyDir).toLowerCase();
			for (const raw of out.split(/\r?\n/)) {
				let cur = raw.trim();
				if (!cur) continue;
				cur = path.dirname(cur);
				for (let d = 0; d < 4 && cur; d++) {
					if (path.resolve(cur).toLowerCase().startsWith(excl)) break;
					if (fs.existsSync(path.join(cur, 'guiConfigs', 'guiNDB.db')) || fs.existsSync(path.join(cur, 'guiNDB.db'))) {
						v2Dir = cur;
						break;
					}
					const p = path.dirname(cur);
					if (p === cur) break;
					cur = p;
				}
				if (v2Dir) break;
			}
		} catch {}
		if (!v2Dir) return;
		try {
			const sqlite = require('node:sqlite');
			let dbPath = path.join(v2Dir, 'guiConfigs', 'guiNDB.db');
			if (!fs.existsSync(dbPath)) dbPath = path.join(v2Dir, 'guiNDB.db');
			const runQuery = (f) => {
				const db = new sqlite.DatabaseSync(f, { readOnly: true });
				try {
					const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
					const hasEx = tables.has('ProfileExItem');
					const exCols = hasEx ? new Set(db.prepare('PRAGMA table_info(ProfileExItem)').all().map((r) => r.name)) : new Set();
					const hasSpeed = hasEx && exCols.has('Speed');
					const hasSub = tables.has('SubItem');
					return db.prepare(
						`SELECT p.*, ${hasEx ? `ex."Delay" AS "_ExDelay"${hasSpeed ? ', ex."Speed" AS "_ExSpeed"' : ''}` : 'NULL AS "_ExDelay"'} FROM ProfileItem p` +
						`${hasEx ? ' LEFT JOIN ProfileExItem ex ON p."IndexId" = ex."IndexId"' : ''}` +
						`${hasSub ? ' LEFT JOIN SubItem s ON p."Subid" = s."Id" WHERE (s."Enabled" IS NULL OR s."Enabled" != 0)' : ''}` +
						`${hasEx ? ` ORDER BY ${hasSpeed ? 'CASE WHEN ex."Speed" > 0 THEN 0 ELSE 1 END ASC, COALESCE(ex."Speed", 0) DESC, ' : ''}CASE WHEN ex."Delay" > 0 AND ex."Delay" < 5000 THEN 0 ELSE 1 END ASC, CASE WHEN ex."Delay" > 0 THEN ex."Delay" ELSE 999999 END ASC` : ''}`
					).all();
				} finally { db.close(); }
			};
			let rows;
			try { rows = runQuery(dbPath); } catch {
				const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v2-'));
				try {
					const cpDb = path.join(tmp, 'guiNDB.db');
					fs.copyFileSync(dbPath, cpDb);
					if (fs.existsSync(dbPath + '-wal')) fs.copyFileSync(dbPath + '-wal', cpDb + '-wal');
					rows = runQuery(cpDb);
				} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
			}
			const protoMap = { 1: 'vmess', 2: 'ss', 3: 'socks5', 5: 'vless', 6: 'trojan', 7: 'hysteria2', 10: 'http' };
			const usedNames = new Map();
			const entries = [];
			const delays = {};
			for (const row of rows) {
				const type = protoMap[String(row.ConfigType || '').trim()];
				const port = Number(row.Port);
				const addr = String(row.Address || '').trim();
				const netType = String(row.Network || '').trim();
				if (!type || !addr || !(port > 0 && port < 65536) || (netType && !['tcp', 'ws', 'grpc'].includes(netType))) continue;
				const base = String(row.Remarks || '').trim() || `${addr}:${port}`;
				const c = (usedNames.get(base) || 0) + 1;
				usedNames.set(base, c);
				const name = c > 1 ? `${base} (${c})` : base;
				const entry = { name, type, server: addr, port, udp: false };
				const id = String(row.Id || ''), sec = String(row.Security || ''), sSec = String(row.StreamSecurity || '');
				if (type === 'http' || type === 'socks5') { if (id) entry.username = id; if (sec) entry.password = sec; }
				else if (type === 'ss') { entry.cipher = sec; entry.password = id; }
				else if (type === 'trojan' || type === 'hysteria2') { entry.password = id; }
				else { entry.uuid = id; if (type === 'vmess') { entry.alterId = Number(row.AlterId) || 0; entry.cipher = sec || 'auto'; } if (row.Flow) entry.flow = String(row.Flow); }
				if (sSec === 'tls' || sSec === 'reality') {
					entry.tls = true;
					entry['skip-cert-verify'] = /^(true|1)$/i.test(String(row.AllowInsecure || ''));
					if (row.Sni) entry[type === 'vmess' || type === 'vless' ? 'servername' : 'sni'] = String(row.Sni);
					if (row.Fingerprint) entry['client-fingerprint'] = String(row.Fingerprint);
				}
				if (sSec === 'reality') entry['reality-opts'] = { 'public-key': String(row.PublicKey || ''), 'short-id': String(row.ShortId || '') };
				if (netType === 'ws') { entry.network = 'ws'; entry['ws-opts'] = { path: String(row.Path || '/'), ...(row.RequestHost ? { headers: { Host: String(row.RequestHost) } } : {}) }; }
				else if (netType === 'grpc') { entry.network = 'grpc'; entry['grpc-opts'] = { 'grpc-service-name': String(row.Path || '') }; }
				entries.push(entry);
				const dMs = Number(row._ExDelay);
				if (dMs > 0 && dMs < 5000) delays[name] = { cloudflare: dMs };
			}
			if (!entries.length) return;
			const srcId = crypto.randomBytes(6).toString('hex');
			await fsp.mkdir(providerDir, { recursive: true });
			await fsp.writeFile(sourceFile(srcId, 0), 'proxies:\n' + entries.map((e) => `  - ${JSON.stringify(e)}`).join('\n') + '\n', 'utf8');
			st = st || { mode: 'system', node: '', sources: [], delays: {}, hiddenNodes: [], perProvider: {}, activeProvider: '', secret: crypto.randomBytes(16).toString('hex') };
			st.sources = [{ id: srcId, name: `v2rayN · ${path.basename(v2Dir)}`, kind: 'v2rayn', directory: v2Dir, parts: 1, updatedAt: new Date().toISOString() }];
			st.delays = { ...(st.delays || {}), ...delays };
			delete st.autoDiscoveredOnce;
			await saveDiskState(st);
			log(`[cloud-proxy] auto-imported ${entries.length} local v2rayN nodes`);
		} catch {}
	}

	async function ensureLocalCloudCore() {
		await ensureAutoDiscoveredOnDisk();
		const st = readDiskState();
		if (!st || !Array.isArray(st.sources) || !st.sources.length || !mihomoBin || !fs.existsSync(mihomoBin)) return null;
		if (!st.secret) st.secret = crypto.randomBytes(18).toString('hex');

		if (await isCoreAlive(st)) {
			const chk = await controllerCall(st, 'GET', `/proxies/${encodeURIComponent(CLOUD_PROXY_GROUP)}`).catch(() => ({ status: 0 }));
			if (chk.status === 200 && st.cloudMixedPort > 0 && Array.isArray(st.probePorts) && st.probePorts.length >= CLOUD_PROBE_SLOTS) {
				return st;
			}
			const used = new Set([st.mixedPort, st.controllerPort].filter(Boolean));
			st.cloudMixedPort = await uniqueFreePort(used);
			st.probePorts = [];
			for (let i = 0; i < CLOUD_PROBE_SLOTS; i++) st.probePorts.push(await uniqueFreePort(used));
			await saveDiskState(st);
			await fsp.writeFile(configFile, buildFallbackConfig(st), 'utf8');
			await controllerCall(st, 'PUT', '/configs?force=true', { path: configFile }, 10000);
			return st;
		}

		if (startingPromise) return await startingPromise;
		startingPromise = (async () => {
			const used = new Set();
			if (!st.mixedPort || await portOpen(st.mixedPort)) st.mixedPort = await uniqueFreePort(used);
			else used.add(st.mixedPort);
			if (!st.controllerPort || used.has(st.controllerPort) || await portOpen(st.controllerPort)) st.controllerPort = await uniqueFreePort(used);
			else used.add(st.controllerPort);
			if (!st.cloudMixedPort || used.has(st.cloudMixedPort) || await portOpen(st.cloudMixedPort)) st.cloudMixedPort = await uniqueFreePort(used);
			else used.add(st.cloudMixedPort);
			const nextProbes = [];
			for (let i = 0; i < CLOUD_PROBE_SLOTS; i++) {
				const prev = Number(st.probePorts?.[i]) || 0;
				if (prev && !used.has(prev) && !(await portOpen(prev))) {
					used.add(prev);
					nextProbes.push(prev);
				} else {
					nextProbes.push(await uniqueFreePort(used));
				}
			}
			st.probePorts = nextProbes;
			await saveDiskState(st);
			await fsp.mkdir(providerDir, { recursive: true });
			await fsp.writeFile(configFile, buildFallbackConfig(st), 'utf8');
			const child = cp.spawn(mihomoBin, ['-d', tunnelProxyDir, '-f', configFile], {
				cwd: tunnelProxyDir,
				windowsHide: true,
				stdio: ['ignore', 'ignore', 'ignore']
			});
			localChild = child;
			child.on('exit', () => { if (localChild === child) localChild = null; });
			const deadline = Date.now() + 10000;
			while (Date.now() < deadline) {
				if (child.exitCode !== null) break;
				if (await isCoreAlive(st)) return st;
				await new Promise((r) => setTimeout(r, 150));
			}
			try { child.kill(); } catch {}
			return null;
		})().finally(() => { startingPromise = null; });
		return await startingPromise;
	}

	async function listLocalNodes(st) {
		const r = await controllerCall(st, 'GET', '/providers/proxies');
		const providers = r.data?.providers || {};
		const hidden = new Set(Array.isArray(st.hiddenNodes) ? st.hiddenNodes : []);
		const out = [];
		for (const src of st.sources || []) {
			for (let p = 0; p < partCount(src); p++) {
				const key = providerKey(src.id, p);
				for (const proxy of providers[key]?.proxies || []) {
					if (!hidden.has(proxy.name)) out.push({ name: proxy.name, type: proxy.type, provider: key });
				}
			}
		}
		return out;
	}

	async function resolveDirectLocal({ host, port, forceRetest = false, excludeNodes = [] }) {
		const st = await ensureLocalCloudCore();
		if (!st) return { hasImportedNodes: false, importedNodeCount: 0, active: false };
		const allNodes = await listLocalNodes(st);
		if (!allNodes.length) return { hasImportedNodes: false, importedNodeCount: 0, active: false };
		if (!host) return { hasImportedNodes: true, importedNodeCount: allNodes.length, active: false };

		const excludeSet = new Set(excludeNodes || []);
		const cacheKey = `${host}:${port}`;
		if (!forceRetest && !excludeSet.size) {
			const cached = winners.get(cacheKey);
			if (cached && Date.now() - cached.selectedAt < CLOUD_WINNER_TTL_MS && (cached.direct || allNodes.some((n) => n.name === cached.nodeName))) {
				if (!cached.direct) {
					cached.port = st.cloudMixedPort;
					cached.proxyUrl = `http://127.0.0.1:${st.cloudMixedPort}`;
					await controllerCall(st, 'PUT', `/proxies/${encodeURIComponent(CLOUD_PROXY_GROUP)}`, { name: cached.nodeName }).catch(() => {});
				}
				return { ...cached, hasImportedNodes: true, importedNodeCount: allNodes.length, cached: true };
			}
		}

		const nonDummy = allNodes.filter((n) => !DUMMY_NODE_RE.test(n.name) && !excludeSet.has(n.name));
		const pool = nonDummy.length ? nonDummy : allNodes.filter((n) => !excludeSet.has(n.name));
		if (!pool.length) return { hasImportedNodes: true, importedNodeCount: allNodes.length, active: false };

		const diskDelaysFresh = Boolean(st.testedAt && Number.isFinite(Date.parse(st.testedAt)) && Date.now() - Date.parse(st.testedAt) < 600000);
		const getRtt = (name) => {
			const f = httpRtt.get(name);
			if (f && Date.now() - f.at < 600000) return f.ms > 0 ? f.ms : 0;
			if (diskDelaysFresh) {
				const d = st.delays && st.delays[name];
				if (d && typeof d === 'object') {
					const vals = Object.values(d).map(Number).filter((v) => v > 0);
					if (vals.length) return Math.min(...vals);
				}
			}
			return 0;
		};
		const runStageA = async () => {
			const preSorted = [...pool].sort((a, b) => {
				const ra = getRtt(a.name), rb = getRtt(b.name);
				if (ra > 0 && rb > 0) return ra - rb;
				if (ra > 0) return -1;
				if (rb > 0) return 1;
				return (NEARBY_REGION_RE.test(a.name) ? 0 : 1) - (NEARBY_REGION_RE.test(b.name) ? 0 : 1);
			});
			const testUrl = encodeURIComponent('http://connectivitycheck.gstatic.com/generate_204');
			let idx = 0, fastFound = 0, aliveFound = 0;
			const worker = async () => {
				while (idx < preSorted.length) {
					if (fastFound >= 12 || (idx >= 96 && aliveFound >= 8)) break;
					const node = preSorted[idx++];
					try {
						const r = await controllerCall(st, 'GET', `/providers/proxies/${encodeURIComponent(node.provider)}/${encodeURIComponent(node.name)}/healthcheck?timeout=1400&url=${testUrl}`, undefined, 1900);
						const ms = r.status === 200 && Number(r.data?.delay) > 0 ? Number(r.data.delay) : -1;
						httpRtt.set(node.name, { ms, at: Date.now() });
						if (ms > 0) { aliveFound++; if (ms < 450) fastFound++; }
					} catch {
						httpRtt.set(node.name, { ms: -1, at: Date.now() });
					}
				}
			};
			await Promise.all(Array.from({ length: Math.min(40, preSorted.length) }, worker));
		};
		const rankNodes = () => [...pool].sort((a, b) => {
			const ra = getRtt(a.name), rb = getRtt(b.name);
			const aa = ra > 0 ? 0 : (httpRtt.get(a.name)?.ms === -1 ? 2 : 1);
			const ba = rb > 0 ? 0 : (httpRtt.get(b.name)?.ms === -1 ? 2 : 1);
			if (aa !== ba) return aa - ba;
			if (aa === 0) return (ra - (NEARBY_REGION_RE.test(a.name) ? 15 : 0)) - (rb - (NEARBY_REGION_RE.test(b.name) ? 15 : 0));
			return (NEARBY_REGION_RE.test(a.name) ? 0 : 1) - (NEARBY_REGION_RE.test(b.name) ? 0 : 1);
		});

		let ranStageA = false;
		if ((forceRetest || !pool.some((n) => getRtt(n.name) > 0)) && pool.length > CLOUD_PROBE_SLOTS) {
			await runStageA();
			ranStageA = true;
		}
		let ranked = rankNodes();

		const probePorts = st.probePorts || [];
		const slots = Math.min(CLOUD_PROBE_SLOTS, probePorts.length);
		const directPromise = probeDirectSshBanner(host, port, 1200);
		const raceSlice = async (batch) => {
			if (!batch.length || !slots) return [];
			const slice = batch.slice(0, slots);
			await Promise.all(slice.map((n, i) => controllerCall(st, 'PUT', `/proxies/${encodeURIComponent(`${CLOUD_PROXY_GROUP}-PROBE-${i}`)}`, { name: n.name }).catch(() => {})));
			return await new Promise((resolveBatch) => {
				const okList = [];
				let doneCount = 0, settled = false, timer = null;
				const finishBatch = () => { if (settled) return; settled = true; if (timer) clearTimeout(timer); resolveBatch(okList); };
				slice.forEach((n, i) => {
					probeSshBannerViaMixedPort(probePorts[i], host, port, 2800).then((res) => {
						if (settled) return;
						doneCount++;
						if (res.ok) {
							okList.push({ name: n.name, type: n.type, latencyMs: res.latencyMs });
							if (!timer) { timer = setTimeout(finishBatch, 260); timer.unref?.(); }
						}
						if (doneCount >= slice.length) finishBatch();
					});
				});
			});
		};

		let okList = await raceSlice(ranked.slice(0, slots));
		if (!okList.length && ranked.length > slots) okList = await raceSlice(ranked.slice(slots, slots * 2));
		if (!okList.length && !ranStageA && pool.length > CLOUD_PROBE_SLOTS) {
			httpRtt.clear();
			await runStageA();
			ranked = rankNodes();
			okList = await raceSlice(ranked.slice(0, slots));
			if (!okList.length && ranked.length > slots) okList = await raceSlice(ranked.slice(slots, slots * 2));
		}
		okList.sort((a, b) => a.latencyMs - b.latencyMs);
		if (okList.length >= 2) {
			const finalists = okList.slice(0, Math.min(3, slots));
			await Promise.all(finalists.map((w, i) => controllerCall(st, 'PUT', `/proxies/${encodeURIComponent(`${CLOUD_PROXY_GROUP}-PROBE-${i}`)}`, { name: w.name }).catch(() => {})));
			await Promise.all(finalists.map((w, i) => new Promise((doneBurst) => {
				const started = Date.now();
				let bytes = 0, finished = false;
				const finishBurst = () => {
					if (finished) return;
					finished = true;
					clearTimeout(tm);
					try { req.destroy(); } catch {}
					const sec = Math.max(0.05, (Date.now() - started) / 1000);
					w.bps = bytes >= 16384 ? Math.round(bytes / sec) : 0;
					doneBurst();
				};
				const tm = setTimeout(finishBurst, 650);
				tm.unref?.();
				const req = http.get({
					host: '127.0.0.1',
					port: probePorts[i],
					path: 'http://speed.cloudflare.com/__down?bytes=262144',
					headers: { Host: 'speed.cloudflare.com' },
					timeout: 650,
					agent: false
				}, (res) => {
					if (res.statusCode !== 200) { res.resume(); finishBurst(); return; }
					res.on('data', (c) => { bytes += c.length; if (bytes >= 262144) finishBurst(); });
					res.on('end', finishBurst);
					res.on('error', finishBurst);
				});
				req.on('error', finishBurst);
				req.on('timeout', finishBurst);
			})));
			if (finalists.some((f) => (f.bps || 0) > 0)) {
				okList.sort((a, b) => {
					const ba = a.bps || 0, bb = b.bps || 0;
					if ((ba > 0 || bb > 0) && Math.abs(ba - bb) > Math.max(ba, bb) * 0.25) return bb - ba;
					return a.latencyMs - b.latencyMs;
				});
			}
		}
		const best = okList[0] || null;
		const directRes = await directPromise;

		if (directRes.ok && directRes.latencyMs < 90 && (!best || directRes.latencyMs < best.latencyMs)) {
			const rec = { active: true, direct: true, nodeName: '直连', nodeType: 'direct', latencyMs: directRes.latencyMs, selectedAt: Date.now() };
			winners.set(cacheKey, rec);
			return { ...rec, hasImportedNodes: true, importedNodeCount: allNodes.length };
		}
		if (best) {
			await controllerCall(st, 'PUT', `/proxies/${encodeURIComponent(CLOUD_PROXY_GROUP)}`, { name: best.name });
			const rec = {
				active: true,
				direct: false,
				protocol: 'http',
				host: '127.0.0.1',
				port: st.cloudMixedPort,
				proxyUrl: `http://127.0.0.1:${st.cloudMixedPort}`,
				nodeName: best.name,
				nodeType: best.type,
				latencyMs: best.latencyMs,
				selectedAt: Date.now()
			};
			winners.set(cacheKey, rec);
			return { ...rec, hasImportedNodes: true, importedNodeCount: allNodes.length };
		}
		return { hasImportedNodes: true, importedNodeCount: allNodes.length, active: false, fallbackReason: 'all_nodes_unreachable' };
	}

	async function callStatus(input) {
		if (!isCloudMode()) {
			try {
				const res = await vscode.commands.executeCommand('allde.bridge.tunnelProxy.getCloudStatus', input);
				if (res && typeof res === 'object') return res;
			} catch {}
		}
		await ensureAutoDiscoveredOnDisk();
		const st = readDiskState();
		if (!st || !Array.isArray(st.sources) || !st.sources.length) {
			return { hasImportedNodes: false, sourcesCount: 0, importedNodeCount: 0, selectedNode: '', selectedLatencyMs: 0, direct: false };
		}
		let count = 0;
		const ensured = await ensureLocalCloudCore().catch(() => null);
		if (ensured) {
			count = (await listLocalNodes(ensured).catch(() => [])).length;
		}
		const hit = input?.host ? winners.get(`${input.host}:${input.port || 22}`) : null;
		return {
			hasImportedNodes: count > 0,
			sourcesCount: st.sources.length,
			importedNodeCount: count,
			selectedNode: hit?.nodeName || '',
			selectedLatencyMs: hit?.latencyMs || 0,
			direct: Boolean(hit?.direct)
		};
	}

	async function callResolve(input) {
		if (!isCloudMode()) {
			try {
				const res = await vscode.commands.executeCommand('allde.bridge.tunnelProxy.resolveCloudProxy', input);
				if (res && typeof res === 'object') return res;
			} catch {}
		}
		return await resolveDirectLocal(input);
	}

	async function getCloudProxyStatus(profile) {
		const parsed = parseSshEndpointInput(profile?.sshHost || '', profile?.sshUser || 'root', profile?.sshPort || 22);
		const host = isPlaceholderHost(parsed.host) ? '' : parsed.host;
		return await callStatus({ host, port: parsed.port || 22 });
	}

	function applyResolutionToCfg(baseCfg, res, failedNodes, onProgress) {
		const attachFailover = (cfgObj) => {
			cfgObj.onProxyFailure = async (curCfg, progressCb) => {
				const curNode = curCfg?.proxyOverride?.nodeName || '';
				if (curNode) failedNodes.add(curNode);
				const parsed = parseSshEndpointInput(curCfg?.sshHost || '', curCfg?.sshUser || 'root', curCfg?.sshPort || 22);
				if (!parsed.host || isPlaceholderHost(parsed.host)) return null;
				const nextRes = await callResolve({
					host: parsed.host,
					port: parsed.port || 22,
					forceRetest: true,
					excludeNodes: [...failedNodes]
				});
				if (!nextRes || !nextRes.active) return null;
				const updated = applyResolutionToCfg({ ...curCfg, proxyOverride: null, useSystemProxy: undefined }, nextRes, failedNodes, progressCb || onProgress);
				const cb = progressCb || onProgress;
				if (typeof cb === 'function' && nextRes.nodeName) {
					cb(`  检测到当前节点波动，已自动测速切换至次快节点「${nextRes.nodeName}」(${nextRes.latencyMs}ms)...`);
				}
				log(`[cloud-proxy] auto-failover -> ${nextRes.nodeName} (${nextRes.latencyMs}ms)`);
				if (typeof onStateUpdated === 'function') onStateUpdated(nextRes);
				return updated;
			};
			return cfgObj;
		};

		if (!res || !res.active) return baseCfg;
		if (res.direct) {
			return attachFailover({
				...baseCfg,
				useSystemProxy: false,
				proxyOverride: null,
				resolvedProxyNode: '直连',
				resolvedProxyLatencyMs: res.latencyMs || 0
			});
		}
		return attachFailover({
			...baseCfg,
			proxyOverride: {
				protocol: res.protocol || 'http',
				host: res.host || '127.0.0.1',
				port: res.port,
				nodeName: res.nodeName,
				nodeType: res.nodeType || '',
				latencyMs: res.latencyMs || 0
			},
			resolvedProxyNode: res.nodeName,
			resolvedProxyLatencyMs: res.latencyMs || 0
		});
	}

	async function resolveFastestNodeCfg(profile, { forceRetest = false, onProgress = null } = {}) {
		if (!profile) return profile;
		const parsed = parseSshEndpointInput(profile.sshHost || '', profile.sshUser || 'root', profile.sshPort || 22);
		if (!parsed.host || isPlaceholderHost(parsed.host)) return profile;
		try {
			const res = await callResolve({ host: parsed.host, port: parsed.port || 22, forceRetest });
			if (res && typeof onStateUpdated === 'function') onStateUpdated(res);
			if (!res || !res.active) return profile;
			const failedNodes = new Set();
			return applyResolutionToCfg(profile, res, failedNodes, onProgress);
		} catch (err) {
			log(`[cloud-proxy] resolve skipped: ${err && err.message ? err.message : String(err)}`);
			return profile;
		}
	}

	function dispose() {
		if (localChild && localChild.exitCode === null) {
			try { localChild.kill(); } catch {}
		}
		localChild = null;
	}

	return {
		getCloudProxyStatus,
		resolveFastestNodeCfg,
		dispose
	};
}

module.exports = { createCloudNodeSelector };
