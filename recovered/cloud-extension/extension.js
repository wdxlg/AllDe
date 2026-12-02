'use strict';

const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const vscode = require('vscode');
const { createProfileStore, normalizeServerUrl, deriveProjectId } = require('./lib/profiles.js');
const { cloudJson, createLocalTunnelBridge } = require('./lib/tunnel-client.js');
const { createSyncEngine } = require('./lib/sync-engine.js');
const { createPanelController } = require('./lib/panel.js');

const AUTHORITY_PREFIX = 'opencode-cloud';

function readClientCommit() {
	try {
		const productFile = path.join(vscode.env.appRoot, 'product.json');
		const p = JSON.parse(fs.readFileSync(productFile, 'utf8'));
		return String(p.commit || '');
	} catch {
		return '';
	}
}

function currentRemoteInfo() {
	const name = String(vscode.env.remoteName || '');
	const ws = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
	const uri = ws ? ws.uri : null;
	const isCloud = name === AUTHORITY_PREFIX || !!(uri && uri.scheme === 'vscode-remote' && uri.authority.startsWith(AUTHORITY_PREFIX + '+'));
	let profileId = 'default';
	let remotePath = '';
	if (isCloud && uri) {
		const plus = uri.authority.indexOf('+');
		if (plus >= 0) profileId = uri.authority.slice(plus + 1) || 'default';
		remotePath = uri.path || '';
	}
	return {
		isCloud,
		profileId,
		remotePath,
		localPath: !isCloud && uri && uri.scheme === 'file' ? uri.fsPath : ''
	};
}

function getConfig() {
	const c = vscode.workspace.getConfiguration('opencode.cloud');
	return {
		serverUrl: normalizeServerUrl(c.get('serverUrl', '')),
		allowInsecureTls: !!c.get('allowInsecureTls', false),
		syncMode: String(c.get('syncMode', 'bidirectional') || 'bidirectional'),
		syncIntervalMs: Math.max(3000, Number(c.get('syncIntervalMs', 15000)) || 15000),
		ignoreDirs: Array.isArray(c.get('ignoreDirs')) ? c.get('ignoreDirs') : undefined
	};
}

function activate(context) {
	const out = vscode.window.createOutputChannel('OpenCode Cloud');
	const log = (msg) => {
		const line = `${new Date().toISOString()} ${msg}`;
		out.appendLine(line);
	};

	const store = createProfileStore({ secrets: context.secrets });
	const clientCommit = readClientCommit();

	let activeBridge = null;
	let activeSync = null;
	let lastHealth = null;
	let lastHealthError = '';

	const statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 95);
	statusItem.command = 'opencode.cloud.panel';
	statusItem.show();
	context.subscriptions.push(statusItem, out);

	function activeProfileId() {
		const r = currentRemoteInfo();
		if (r.isCloud) return r.profileId;
		return store.load().activeProfileId || 'default';
	}

	async function effectiveConnection(profileId) {
		const pid = profileId || activeProfileId();
		const profile = store.getProfile(pid);
		const cfg = getConfig();
		const serverUrl = (profile && profile.serverUrl) || cfg.serverUrl;
		const allowInsecureTls = profile ? !!profile.allowInsecureTls : cfg.allowInsecureTls;
		const token = await store.getToken(pid);
		return { profileId: pid, serverUrl, token, allowInsecureTls };
	}

	function resolveActiveMapping() {
		const info = currentRemoteInfo();
		if (info.isCloud) {
			return store.findMappingByRemote(info.profileId, info.remotePath);
		}
		if (info.localPath) {
			return store.findMappingByLocal(info.localPath);
		}
		return null;
	}

	function renderStatusBar() {
		const info = currentRemoteInfo();
		if (!info.isCloud) {
			statusItem.text = '$(device-desktop) 本地运行';
			statusItem.tooltip = 'OpenCode 当前运行在本机；点击打开云服务器控制台或切换到云端运行';
			statusItem.backgroundColor = undefined;
			return;
		}
		const s = activeSync ? activeSync.getStatus() : null;
		if (s && s.syncing) {
			statusItem.text = '$(sync~spin) 云端运行 · 同步中';
		} else if (s && s.lastError) {
			statusItem.text = '$(warning) 云端运行 · 同步异常';
		} else if (s && s.running) {
			statusItem.text = '$(cloud) 云端运行 · 已同步';
		} else {
			statusItem.text = '$(cloud) 云端运行';
		}
		const map = resolveActiveMapping();
		statusItem.tooltip = map
			? `OpenCode 与项目正在云端运行\n本地同步目录：${map.localPath}\n云端目录：${map.remotePath}\n点击打开云服务器控制台`
			: 'OpenCode 与项目正在云端运行\n点击打开云服务器控制台或配置本地同步目录';
	}

	async function buildUiState() {
		const info = currentRemoteInfo();
		const conn = await effectiveConnection();
		const cfg = getConfig();
		const mapping = resolveActiveMapping();
		return {
			isCloudMode: info.isCloud,
			profileId: conn.profileId,
			serverUrl: conn.serverUrl,
			hasToken: !!conn.token,
			allowInsecureTls: conn.allowInsecureTls,
			syncMode: cfg.syncMode,
			currentWorkspace: info.isCloud ? info.remotePath : info.localPath,
			mapping,
			health: lastHealth,
			healthError: lastHealthError,
			sync: activeSync ? activeSync.getStatus() : null
		};
	}

	async function pushPanelState() {
		renderStatusBar();
		panel.updateState(await buildUiState());
	}

	async function refreshHealth(overrideConn) {
		const conn = overrideConn || await effectiveConnection();
		if (!conn.serverUrl) {
			lastHealth = null;
			lastHealthError = '尚未配置云服务器地址';
			await pushPanelState();
			return null;
		}
		try {
			lastHealth = await cloudJson(conn.serverUrl, '/__oc_cloud/health', {
				token: conn.token,
				allowInsecureTls: conn.allowInsecureTls,
				timeoutMs: 8000
			});
			lastHealthError = '';
			await pushPanelState();
			return lastHealth;
		} catch (err) {
			lastHealth = null;
			lastHealthError = err && err.message ? err.message : String(err);
			await pushPanelState();
			return null;
		}
	}

	async function startSyncForMapping(mapping) {
		if (!mapping || !mapping.localPath || !mapping.projectId) return;
		const conn = await effectiveConnection(mapping.profileId);
		if (!conn.serverUrl || !conn.token) return;
		if (activeSync) {
			activeSync.stop();
			activeSync = null;
		}
		const cfg = getConfig();
		activeSync = createSyncEngine({
			localDir: mapping.localPath,
			serverUrl: conn.serverUrl,
			token: conn.token,
			projectId: mapping.projectId,
			baselineFile: store.baselinePath(mapping.projectId),
			syncMode: cfg.syncMode,
			ignoreDirs: cfg.ignoreDirs,
			reconcileIntervalMs: cfg.syncIntervalMs,
			allowInsecureTls: conn.allowInsecureTls,
			log,
			onStatus: () => { void pushPanelState(); },
			onEvent: (ev) => {
				if (ev.action === 'conflict') {
					void vscode.window.showWarningMessage(`云端同步冲突：${ev.rel}，本地副本已备份到 ${ev.backup}`);
				}
			}
		});
		await activeSync.start({ initialStrategy: 'auto' });
		log(`[cloud-sync] started (${cfg.syncMode}) ${mapping.localPath} <-> ${mapping.projectId}`);
	}

	// ---- 1. Register native Code-OSS Remote Authority Resolver ----
	const resolverDisposable = vscode.workspace.registerRemoteAuthorityResolver(AUTHORITY_PREFIX, {
		async resolve(authority) {
			const plus = authority.indexOf('+');
			const profileId = plus >= 0 ? authority.slice(plus + 1) : 'default';
			log(`[resolver] resolving ${authority} (profile=${profileId})`);
			const conn = await effectiveConnection(profileId);
			if (!conn.serverUrl || !conn.token) {
				throw vscode.RemoteAuthorityResolverError.NotAvailable('请先在「OpenCode：云服务器控制台」中配置服务器地址和 Token。');
			}
			let session;
			try {
				session = await cloudJson(conn.serverUrl, '/__oc_cloud/session', {
					token: conn.token,
					allowInsecureTls: conn.allowInsecureTls,
					timeoutMs: 12000
				});
			} catch (err) {
				throw vscode.RemoteAuthorityResolverError.TemporarilyNotAvailable(`无法连接云服务器 ${conn.serverUrl}：${err.message}`);
			}

			if (activeBridge) {
				await activeBridge.close().catch(() => {});
				activeBridge = null;
			}
			activeBridge = createLocalTunnelBridge({
				serverUrl: conn.serverUrl,
				token: conn.token,
				clientCommit,
				allowInsecureTls: conn.allowInsecureTls,
				log
			});
			const bound = await activeBridge.start();
			log(`[resolver] local tunnel bridge ready on ${bound.host}:${bound.port} -> ${conn.serverUrl}`);
			return new vscode.ResolvedAuthority(bound.host, bound.port, session.connectionToken || undefined);
		}
	});
	context.subscriptions.push(resolverDisposable);

	// ---- 2. Local <-> Cloud switching commands ----
	async function switchToCloud() {
		const info = currentRemoteInfo();
		if (info.isCloud) {
			void vscode.window.showInformationMessage('当前窗口已经在云服务器上运行。');
			return;
		}
		const conn = await effectiveConnection();
		if (!conn.serverUrl || !conn.token) {
			panel.show();
			panel.notify('err', '请先填写云服务器地址和 Token，保存后再切换到云端运行。');
			return;
		}
		let localDir = info.localPath;
		if (!localDir) {
			const picked = await vscode.window.showOpenDialog({
				canSelectFiles: false,
				canSelectFolders: true,
				canSelectMany: false,
				openLabel: '选择要部署并同步到云端的本地项目文件夹'
			});
			if (!picked || !picked.length) return;
			localDir = picked[0].fsPath;
		}

		await vscode.window.withProgress({
			location: vscode.ProgressLocation.Notification,
			title: 'OpenCode：正在切换到云服务器运行...',
			cancellable: false
		}, async (progress) => {
			progress.report({ message: '检查云服务器状态...' });
			const health = await cloudJson(conn.serverUrl, '/__oc_cloud/health', {
				token: conn.token,
				allowInsecureTls: conn.allowInsecureTls,
				timeoutMs: 10000
			});
			if (!health.vscodeServer || !health.vscodeServer.enabled) {
				throw new Error('云服务器的 VS Code Remote 宿主未启用');
			}

			const existing = store.findMappingByLocal(localDir);
			const projectId = (existing && existing.projectId) || deriveProjectId(localDir);
			progress.report({ message: `准备云端项目目录 (${projectId})...` });
			const ensured = await cloudJson(conn.serverUrl, '/__oc_cloud/projects/ensure', {
				method: 'POST',
				token: conn.token,
				allowInsecureTls: conn.allowInsecureTls,
				body: { id: projectId, name: path.basename(localDir), localPath: localDir }
			});
			const remotePath = ensured.project.remotePath;
			const mapping = store.setMapping({
				localPath: localDir,
				profileId: conn.profileId,
				projectId: ensured.project.id,
				remotePath
			});

			progress.report({ message: '正在同步项目更改到云服务器...' });
			const cfg = getConfig();
			const preSync = createSyncEngine({
				localDir,
				serverUrl: conn.serverUrl,
				token: conn.token,
				projectId: mapping.projectId,
				baselineFile: store.baselinePath(mapping.projectId),
				syncMode: 'bidirectional',
				ignoreDirs: cfg.ignoreDirs,
				allowInsecureTls: conn.allowInsecureTls,
				log
			});
			await preSync.syncNow();

			progress.report({ message: '正在打开云端工作区...' });
			const targetUri = vscode.Uri.parse(`vscode-remote://${AUTHORITY_PREFIX}+${conn.profileId}${remotePath}`);
			await vscode.commands.executeCommand('vscode.openFolder', targetUri, { forceReuseWindow: true });
		});
	}

	async function switchToLocal() {
		const info = currentRemoteInfo();
		if (!info.isCloud) {
			void vscode.window.showInformationMessage('当前窗口已经在本地运行。');
			return;
		}
		const mapping = resolveActiveMapping();
		let localDir = mapping ? mapping.localPath : '';
		if (activeSync) {
			await vscode.window.withProgress({
				location: vscode.ProgressLocation.Notification,
				title: 'OpenCode：切回本地前正在拉取云端最新更改...',
				cancellable: false
			}, async () => {
				try { await activeSync.syncNow(); } catch (err) { log(`[cloud] final sync warning: ${err.message}`); }
			});
			activeSync.stop();
			activeSync = null;
		}
		if (!localDir) {
			const picked = await vscode.window.showOpenDialog({
				canSelectFiles: false,
				canSelectFolders: true,
				canSelectMany: false,
				openLabel: '选择要切回的本地项目目录'
			});
			if (!picked || !picked.length) return;
			localDir = picked[0].fsPath;
		}
		await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(localDir), { forceReuseWindow: true });
	}

	async function exportCloudBundle() {
		const appDir = path.resolve(vscode.env.appRoot, '..', '..');
		const candidates = [
			path.join(appDir, 'cloud-server'),
			path.join(appDir, '..', 'recovered', 'cloud-server')
		];
		const cloudDir = candidates.find((d) => fs.existsSync(path.join(d, 'server.cjs')));
		const extDir = path.join(vscode.env.appRoot, 'extensions', 'opencode');
		if (!cloudDir) {
			throw new Error('未找到内置 cloud-server 文件，请先通过打包脚本重新构建。');
		}
		const picked = await vscode.window.showOpenDialog({
			canSelectFiles: false,
			canSelectFolders: true,
			canSelectMany: false,
			openLabel: '选择云服务器部署包导出位置'
		});
		if (!picked || !picked.length) return;
		const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 13);
		const dest = path.join(picked[0].fsPath, `OpenCode-Cloud-Server-${stamp}`);
		fs.mkdirSync(dest, { recursive: true });
		fs.cpSync(cloudDir, dest, { recursive: true });
		if (fs.existsSync(extDir)) {
			fs.cpSync(extDir, path.join(dest, 'extensions', 'opencode'), { recursive: true });
		}
		void vscode.window.showInformationMessage(`已导出云服务器部署包到：${dest}`, '打开目录').then((act) => {
			if (act === '打开目录') {
				if (process.platform === 'win32') cp.spawn('explorer.exe', [dest], { detached: true, stdio: 'ignore' }).unref();
				else void vscode.env.openExternal(vscode.Uri.file(dest));
			}
		});
		panel.notify('ok', `已导出独立云服务器部署包：${dest}`);
	}

	// ---- 3. Control Panel ----
	const panel = createPanelController(vscode, {
		pushState: async () => {
			await pushPanelState();
			const conn = await effectiveConnection();
			if (conn.serverUrl && conn.token) {
				void refreshHealth(conn);
			}
		},
		saveConfig: async (msg) => {
			const pid = activeProfileId();
			const profile = store.upsertProfile({
				id: pid,
				serverUrl: msg.serverUrl,
				allowInsecureTls: !!msg.allowInsecureTls
			});
			if (msg.token) {
				await store.setToken(pid, msg.token);
			}
			const cfg = vscode.workspace.getConfiguration('opencode.cloud');
			await cfg.update('serverUrl', profile.serverUrl, vscode.ConfigurationTarget.Global);
			await cfg.update('allowInsecureTls', profile.allowInsecureTls, vscode.ConfigurationTarget.Global);
			if (msg.syncMode) {
				await cfg.update('syncMode', msg.syncMode, vscode.ConfigurationTarget.Global);
				if (activeSync) activeSync.setMode(msg.syncMode);
			}
			panel.notify('ok', '云服务器配置已保存。');
			await refreshHealth();
		},
		testConnection: async (msg) => {
			const pid = activeProfileId();
			const url = normalizeServerUrl(msg.serverUrl || (await effectiveConnection(pid)).serverUrl);
			const tok = msg.token || (await store.getToken(pid));
			if (!url) throw new Error('请输入云服务器地址');
			if (!tok) throw new Error('请输入连接令牌 Token');
			const h = await refreshHealth({ profileId: pid, serverUrl: url, token: tok, allowInsecureTls: !!msg.allowInsecureTls });
			if (h && h.ok) {
				panel.notify('ok', `连接成功！服务器 ${h.platform}/${h.arch}，内存占用 ${h.memory?.usedPercent ?? '?'}%`);
			} else {
				panel.notify('err', `连接失败：${lastHealthError || '未知错误'}`);
			}
		},
		toggleCloud: async () => {
			const info = currentRemoteInfo();
			if (info.isCloud) await switchToLocal();
			else await switchToCloud();
		},
		syncAction: async (kind) => {
			if (!activeSync) {
				const mapping = resolveActiveMapping();
				if (!mapping) throw new Error('当前工作区尚未建立云端项目映射');
				await startSyncForMapping(mapping);
			}
			if (!activeSync) throw new Error('同步引擎未就绪，请检查服务器配置');
			const res = kind === 'pushAll'
				? await activeSync.pushAll()
				: kind === 'pullAll'
					? await activeSync.pullAll()
					: await activeSync.syncNow();
			panel.notify('ok', `同步完成：推送 ${res.pushed || 0}，拉取 ${res.pulled || 0}，冲突 ${res.conflicts || 0}`);
			await pushPanelState();
		},
		exportBundle: exportCloudBundle
	});

	// ---- 4. Commands ----
	const reg = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
		try {
			return await fn(...args);
		} catch (err) {
			const msg = err && err.message ? err.message : String(err);
			log(`[cmd ${id}] error: ${msg}`);
			void vscode.window.showErrorMessage(`OpenCode 云服务器：${msg}`);
		}
	}));

	reg('opencode.cloud.panel', () => panel.show());
	reg('opencode.cloud.toggle', async () => {
		if (currentRemoteInfo().isCloud) await switchToLocal();
		else await switchToCloud();
	});
	reg('opencode.cloud.connect', switchToCloud);
	reg('opencode.cloud.disconnect', switchToLocal);
	reg('opencode.cloud.syncNow', async () => {
		if (!activeSync) {
			const mapping = resolveActiveMapping();
			if (mapping) await startSyncForMapping(mapping);
		}
		if (!activeSync) {
			void vscode.window.showWarningMessage('当前工作区未开启云端同步，请先在云服务器控制台连接。');
			return;
		}
		const res = await activeSync.syncNow();
		void vscode.window.showInformationMessage(`OpenCode 云端同步完成：推送 ${res.pushed || 0} 个，拉取 ${res.pulled || 0} 个。`);
	});
	reg('opencode.cloud.exportBundle', exportCloudBundle);

	// ---- 5. Auto-start local sync daemon when running in Cloud Mode ----
	renderStatusBar();
	const initInfo = currentRemoteInfo();
	if (initInfo.isCloud) {
		const mapping = store.findMappingByRemote(initInfo.profileId, initInfo.remotePath);
		if (mapping && fs.existsSync(mapping.localPath)) {
			void startSyncForMapping(mapping).catch((err) => {
				log(`[cloud-sync] auto-start failed: ${err.message}`);
			});
		}
	}

	context.subscriptions.push({
		dispose() {
			if (activeSync) { activeSync.stop(); activeSync = null; }
			if (activeBridge) { void activeBridge.close(); activeBridge = null; }
			panel.dispose();
		}
	});
}

function deactivate() { }

module.exports = { activate, deactivate };
