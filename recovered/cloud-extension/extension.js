'use strict';

const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const vscode = require('vscode');
const { createProfileStore, normalizeServerUrl, deriveProjectId, isPlaceholderHost, SERVER_PRESETS } = require('./lib/profiles.js');
const { cloudJson, createLocalTunnelBridge } = require('./lib/tunnel-client.js');
const { createSyncEngine } = require('./lib/sync-engine.js');
const { createPanelController } = require('./lib/panel.js');
const { createGitHubCloudClient } = require('./lib/github-cloud.js');
const { pushLocalEnvToCloud, pullCloudEnvToLocal } = require('./lib/env-sync-client.js');
const { createCloudNodeSelector } = require('./lib/cloud-node-selector.js');
const { stopResidentTunnel } = require('./lib/resident-deploy.js');
const {
	findLocalSshKeys,
	clearKnownHostEntry,
	buildWindowsBootstrapCommand,
	openWindowsRdpSession,
	deployCloudServerOverSsh,
	controlRemoteService,
	createSshTunnelManager
} = require('./lib/ssh-manager.js');

const AUTHORITY_PREFIX = 'allde-cloud';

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
	const c = vscode.workspace.getConfiguration('allde.cloud');
	return {
		serverUrl: normalizeServerUrl(c.get('serverUrl', '')),
		allowInsecureTls: !!c.get('allowInsecureTls', false),
		syncMode: String(c.get('syncMode', 'bidirectional') || 'bidirectional'),
		syncIntervalMs: Math.max(3000, Number(c.get('syncIntervalMs', 15000)) || 15000),
		respectGitignore: c.get('respectGitignore', true) !== false,
		autoSyncEnvOnDeploy: c.get('autoSyncEnvOnDeploy', true) !== false,
		ignoreDirs: Array.isArray(c.get('ignoreDirs')) ? c.get('ignoreDirs') : undefined
	};
}

function activate(context) {
	const out = vscode.window.createOutputChannel('AllDe Cloud');
	let isDisposed = false;
	const log = (msg) => {
		if (isDisposed) return;
		try { out.appendLine(`${new Date().toISOString()} ${msg}`); } catch { }
	};

	const store = createProfileStore({ secrets: context.secrets });
	let isDeploying = false;
	let hostWatchTimer = null;
	const sshTunnel = createSshTunnelManager({
		log,
		onReconnected: () => {
			if (!isDeploying) {
				void refreshHealth();
			}
		}
	});
	const githubClient = createGitHubCloudClient({ vscode, secrets: context.secrets, log });
	const clientCommit = readClientCommit();
	let lastProxyAccel = { hasImportedNodes: false, importedNodeCount: 0, sourcesCount: 0, selectedNode: '', selectedLatencyMs: 0, direct: false };
	const cloudNodeSelector = createCloudNodeSelector({
		vscode,
		context,
		isCloudMode: () => currentRemoteInfo().isCloud,
		log,
		onStateUpdated: (res) => {
			if (res && typeof res === 'object') {
				lastProxyAccel = {
					hasImportedNodes: Boolean(res.hasImportedNodes),
					importedNodeCount: Number(res.importedNodeCount) || lastProxyAccel.importedNodeCount || 0,
					sourcesCount: Number(res.sourcesCount) || lastProxyAccel.sourcesCount || 1,
					selectedNode: res.nodeName || lastProxyAccel.selectedNode || '',
					selectedLatencyMs: Number(res.latencyMs) || 0,
					direct: Boolean(res.direct)
				};
			}
		}
	});
	const deployWithFastestNode = async (opts) => {
		const fastCfg = await cloudNodeSelector.resolveFastestNodeCfg(opts.cfg, { onProgress: opts.onProgress });
		return await deployCloudServerOverSsh({ ...opts, cfg: fastCfg });
	};
	const releases = require('./lib/releases.js').createReleases({ vscode, context, store, deployCloudServerOverSsh: deployWithFastestNode, log });

	let activeBridge = null;
	let activeSync = null;
	let lastHealth = null;
	let lastHealthError = '';
	let lastGithub = null;
	let lastGithubRepoOverride = '';

	const statusItem = vscode.window.createStatusBarItem('allde.cloud.status', vscode.StatusBarAlignment.Left, 95);
	statusItem.name = 'AllDe 云服务器';
	statusItem.command = 'allde.cloud.panel';
	statusItem.show();
	context.subscriptions.push(statusItem, out);

	function activeProfileId() {
		const r = currentRemoteInfo();
		if (r.isCloud) return r.profileId;
		return store.load().activeProfileId || 'default';
	}

	/**
	 * Resolve effective endpoint for a profile.
	 * If profile uses built-in SSH encrypted tunnel (`transport === 'ssh-tunnel'`),
	 * transparently ensures the local SSH port forward is alive and returns `http://127.0.0.1:<fwdPort>`.
	 */
	async function resolveEndpoint(profileId, { ensureTunnel = true } = {}) {
		const pid = profileId || activeProfileId();
		const profile = store.getProfile(pid);
		const cfg = getConfig();
		const token = await store.getToken(pid);
		const sshPassword = await store.getSshPassword(pid);

		if (profile && profile.transport === 'ssh-tunnel') {
			if (isPlaceholderHost(profile.sshHost)) {
				return { profileId: pid, profile, serverUrl: '', token, sshPassword, allowInsecureTls: false };
			}
			let serverUrl = '';
			if (ensureTunnel) {
				const fastProfile = await cloudNodeSelector.resolveFastestNodeCfg(profile);
				serverUrl = await sshTunnel.ensureTunnel(fastProfile, sshPassword);
			} else {
				const st = sshTunnel.getStatus();
				if (st.active) serverUrl = `http://127.0.0.1:${st.localPort}`;
			}
			return { profileId: pid, profile, serverUrl, token, sshPassword, allowInsecureTls: false };
		}

		const serverUrl = (profile && profile.serverUrl) || cfg.serverUrl;
		const allowInsecureTls = profile ? !!profile.allowInsecureTls : cfg.allowInsecureTls;
		return { profileId: pid, profile, serverUrl, token, sshPassword, allowInsecureTls };
	}

	function resolveActiveMapping() {
		const info = currentRemoteInfo();
		if (info.isCloud) return store.findMappingByRemote(info.profileId, info.remotePath);
		if (info.localPath) return store.findMappingByLocal(info.localPath);
		return null;
	}

	function renderStatusBar() {
		const info = currentRemoteInfo();
		if (!info.isCloud) {
			statusItem.text = '$(cloud) 本地运行';
			statusItem.tooltip = 'AllDe 当前运行在本机 · 点击打开「云服务器」';
			statusItem.backgroundColor = undefined;
			return;
		}
		const s = activeSync ? activeSync.getStatus() : null;
		if (s && s.syncing) statusItem.text = '$(sync~spin) 云端运行 · 同步中';
		else if (s && s.lastError) statusItem.text = '$(warning) 云端运行 · 同步异常';
		else if (s && s.running) statusItem.text = '$(cloud) 云端运行 · 已同步';
		else statusItem.text = '$(cloud) 云端运行';

		const map = resolveActiveMapping();
		statusItem.tooltip = map
			? `AllDe 与项目正在云端运行\n本地同步目录：${map.localPath}\n云端目录：${map.remotePath}\n点击打开「云服务器」`
			: 'AllDe 与项目正在云端运行 · 点击打开「云服务器」';
	}

	const secretFlags = new Map();
	let cachedSshKeys = null;
	function getCachedSshKeys() {
		if (!cachedSshKeys) cachedSshKeys = findLocalSshKeys();
		return cachedSshKeys;
	}

	function buildSyncUiState() {
		const info = currentRemoteInfo();
		const pid = activeProfileId();
		const profile = store.getProfile(pid) || {};
		const cfg = getConfig();
		const flags = secretFlags.get(pid) || { hasToken: false, hasSshPassword: false };
		const mapping = resolveActiveMapping();
		try {
			cloudNodeSelector.getCloudProxyStatus(profile).then((st) => {
				if (st) lastProxyAccel = st;
			}).catch(() => {});
		} catch { }
		return {
			isCloudMode: info.isCloud,
			profileId: pid,
			profileName: profile.name || '默认云服务器',
			localBuild: releases.build.slice(0, 10),
			followBuild: releases.enabled(profile),
			profiles: store.listProfiles(),
			serverPresets: SERVER_PRESETS,
			providerPreset: profile.providerPreset || '',
			serverPlatform: profile.serverPlatform || 'auto',
			transport: profile.transport || 'ssh-tunnel',
			serverUrl: profile.serverUrl || cfg.serverUrl || '',
			hasToken: flags.hasToken,
			allowInsecureTls: profile.allowInsecureTls !== undefined ? !!profile.allowInsecureTls : cfg.allowInsecureTls,
			sshHost: profile.sshHost || '',
			sshPort: profile.sshPort || 22,
			sshUser: profile.sshUser || 'root',
			sshAuthType: profile.sshAuthType || 'password',
			sshKeyPath: profile.sshKeyPath || '',
			hasSshPassword: flags.hasSshPassword,
			remoteDir: profile.remoteDir || '/opt/allde-cloud',
			remotePort: profile.remotePort || 8760,
			rdpPort: profile.rdpPort || 3389,
			windowsBootstrapCmd: buildWindowsBootstrapCommand({ sshPort: profile.sshPort || 22, mirrorRegion: (SERVER_PRESETS[profile.providerPreset] && SERVER_PRESETS[profile.providerPreset].mirrorRegion) || 'global' }),
			detectedSshKeys: getCachedSshKeys(),
			sshTunnelActive: sshTunnel.getStatus().active,
			proxyAccel: lastProxyAccel,
			syncMode: cfg.syncMode,
			respectGitignore: cfg.respectGitignore,
			currentWorkspace: info.isCloud ? info.remotePath : info.localPath,
			mapping,
			health: lastHealth,
			healthError: lastHealthError,
			sync: activeSync ? activeSync.getStatus() : null,
			github: lastGithub
		};
	}

	async function buildUiState() {
		const info = currentRemoteInfo();
		const pid = activeProfileId();
		const profile = store.getProfile(pid) || {};
		const cfg = getConfig();
		const token = await store.getToken(pid);
		const sshPass = await store.getSshPassword(pid);
		secretFlags.set(pid, { hasToken: !!token, hasSshPassword: !!sshPass });
		cachedSshKeys = findLocalSshKeys();
		const mapping = resolveActiveMapping();
		try {
			lastProxyAccel = await cloudNodeSelector.getCloudProxyStatus(profile);
		} catch { }
		return {
			isCloudMode: info.isCloud,
			profileId: pid,
			profileName: profile.name || '默认云服务器',
			localBuild: releases.build.slice(0, 10),
			followBuild: releases.enabled(profile),
			profiles: store.listProfiles(),
			serverPresets: SERVER_PRESETS,
			providerPreset: profile.providerPreset || '',
			serverPlatform: profile.serverPlatform || 'auto',
			transport: profile.transport || 'ssh-tunnel',
			serverUrl: profile.serverUrl || cfg.serverUrl || '',
			hasToken: !!token,
			allowInsecureTls: profile.allowInsecureTls !== undefined ? !!profile.allowInsecureTls : cfg.allowInsecureTls,
			sshHost: profile.sshHost || '',
			sshPort: profile.sshPort || 22,
			sshUser: profile.sshUser || 'root',
			sshAuthType: profile.sshAuthType || 'password',
			sshKeyPath: profile.sshKeyPath || '',
			hasSshPassword: !!sshPass,
			remoteDir: profile.remoteDir || '/opt/allde-cloud',
			remotePort: profile.remotePort || 8760,
			rdpPort: profile.rdpPort || 3389,
			windowsBootstrapCmd: buildWindowsBootstrapCommand({ sshPort: profile.sshPort || 22, mirrorRegion: (SERVER_PRESETS[profile.providerPreset] && SERVER_PRESETS[profile.providerPreset].mirrorRegion) || 'global' }),
			detectedSshKeys: findLocalSshKeys(),
			sshTunnelActive: sshTunnel.getStatus().active,
			proxyAccel: lastProxyAccel,
			syncMode: cfg.syncMode,
			respectGitignore: cfg.respectGitignore,
			currentWorkspace: info.isCloud ? info.remotePath : info.localPath,
			mapping,
			health: lastHealth,
			healthError: lastHealthError,
			sync: activeSync ? activeSync.getStatus() : null,
			github: lastGithub
		};
	}

	async function pushPanelState() {
		renderStatusBar();
		panel.updateState(await buildUiState());
	}

	async function refreshGithub(repoOverride) {
		if (typeof repoOverride === 'string' && repoOverride.trim()) {
			lastGithubRepoOverride = repoOverride.trim();
		}
		const info = currentRemoteInfo();
		const wsDir = info.localPath || (vscode.workspace.workspaceFolders?.[0]?.uri?.fsPath || '');
		try {
			lastGithub = await githubClient.getStatus({
				workspaceDir: wsDir,
				repoOverride: lastGithubRepoOverride
			});
		} catch (err) {
			lastGithub = { authenticated: false, authError: err && err.message ? err.message : String(err), codespaces: [], repos: [], runs: [] };
		}
		await pushPanelState();
		return lastGithub;
	}

	async function refreshHealth(overrideConn) {
		try {
			const conn = overrideConn || await resolveEndpoint(activeProfileId(), { ensureTunnel: true });
			if (!conn.serverUrl) {
				lastHealth = null;
				const unconfiguredSsh = conn.profile && conn.profile.transport === 'ssh-tunnel' && isPlaceholderHost(conn.profile.sshHost);
				lastHealthError = unconfiguredSsh ? '' : '尚未配置云服务器';
				await pushPanelState();
				return null;
			}
			lastHealth = await cloudJson(conn.serverUrl, '/__oc_cloud/health', {
				token: conn.token,
				allowInsecureTls: conn.allowInsecureTls,
				timeoutMs: 20000,
				resolveServerUrl: async () => (await resolveEndpoint(conn.profileId || activeProfileId(), { ensureTunnel: true })).serverUrl
			});
			lastHealthError = '';
			await pushPanelState();
			scheduleHostPrepareWatch();
			return lastHealth;
		} catch (err) {
			lastHealth = null;
			lastHealthError = err && err.message ? err.message : String(err);
			await pushPanelState();
			return null;
		}
	}

	function scheduleHostPrepareWatch() {
		if (hostWatchTimer || isDeploying) return;
		const vs = lastHealth && lastHealth.vscodeServer;
		const preparing = !!(panel && panel.isOpen && panel.isOpen() && vs && vs.enabled && !vs.ready && vs.phase !== 'error' && vs.phase !== 'disabled');
		if (!preparing) return;
		hostWatchTimer = setTimeout(() => {
			hostWatchTimer = null;
			if (!isDeploying && panel && panel.isOpen && panel.isOpen()) {
				void refreshHealth();
			}
		}, 3500);
		hostWatchTimer.unref?.();
	}

	async function startSyncForMapping(mapping) {
		if (!mapping || !mapping.localPath || !mapping.projectId) return;
		const conn = await resolveEndpoint(mapping.profileId, { ensureTunnel: true });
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
			respectGitignore: cfg.respectGitignore,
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
			let conn;
			try {
				conn = await resolveEndpoint(profileId, { ensureTunnel: true });
			} catch (err) {
				throw vscode.RemoteAuthorityResolverError.TemporarilyNotAvailable(`建立云服务器加密通道失败：${err.message}`);
			}
			if (!conn.serverUrl || !conn.token) {
				throw vscode.RemoteAuthorityResolverError.NotAvailable('请先在「AllDe：云服务器控制台」中一键部署或配置云服务器。');
			}
			let session;
			try {
				session = await cloudJson(conn.serverUrl, '/__oc_cloud/session', {
					token: conn.token,
					allowInsecureTls: conn.allowInsecureTls,
					timeoutMs: 30000
				});
			} catch (err) {
				throw vscode.RemoteAuthorityResolverError.TemporarilyNotAvailable(`无法连接云服务器：${err.message}`);
			}

			if (activeBridge) {
				await activeBridge.close().catch(() => {});
				activeBridge = null;
			}
			activeBridge = createLocalTunnelBridge({
				serverUrl: conn.serverUrl,
				resolveServerUrl: async () => (await resolveEndpoint(profileId, { ensureTunnel: true })).serverUrl,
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

	// ---- 2. Local <-> Cloud switching ----
	async function switchToCloud() {
		const info = currentRemoteInfo();
		if (info.isCloud) {
			void vscode.window.showInformationMessage('当前窗口已经在云服务器上运行。');
			return;
		}
		const pid = activeProfileId();
		const profile = store.getProfile(pid);
		const token = await store.getToken(pid);
		if (!profile || !token) {
			panel.show();
			panel.notify('err', '请先填好服务器信息并点击「一键部署并连接」。');
			return;
		}
		let localDir = info.localPath;
		if (!localDir) {
			const picked = await vscode.window.showOpenDialog({
				canSelectFiles: false,
				canSelectFolders: true,
				canSelectMany: false,
				openLabel: '选择要在云端运行的本地项目文件夹'
			});
			if (!picked || !picked.length) return;
			localDir = picked[0].fsPath;
		}

		await vscode.window.withProgress({
			location: vscode.ProgressLocation.Notification,
			title: 'AllDe：正在切换到云服务器运行...',
			cancellable: false
		}, async (progress) => {
			progress.report({ message: '建立云端连接并检查宿主状态...' });
			let conn = await resolveEndpoint(pid, { ensureTunnel: true });
			let health = await cloudJson(conn.serverUrl, '/__oc_cloud/health', {
				token: conn.token,
				allowInsecureTls: conn.allowInsecureTls,
				timeoutMs: 25000,
				resolveServerUrl: async () => (await resolveEndpoint(pid, { ensureTunnel: true })).serverUrl
			});
			if (!health.vscodeServer || !health.vscodeServer.enabled) {
				throw new Error('云服务器的 VS Code Remote 宿主未启用');
			}
			if (!health.vscodeServer.ready) {
				const waitUntil = Date.now() + 240000;
				let transientErrs = 0;
				while (Date.now() < waitUntil && health && health.vscodeServer && !health.vscodeServer.ready) {
					const vs = health.vscodeServer;
					const ph = vs.phase || 'starting';
					const pct = Number(vs.downloadPct) || 0;
					const label = ph === 'downloading'
						? `云端正在首次下载 VS Code 远程宿主${pct > 0 ? ` (${pct}%)` : ''}...`
						: ph === 'extracting'
							? '云端正在解压远程宿主...'
							: '等待云端远程宿主就绪...';
					progress.report({ message: label });
					if (ph === 'error' && vs.lastError) {
						throw new Error(`云端远程宿主启动失败：${vs.lastError}`);
					}
					await new Promise((r) => setTimeout(r, 1800));
					try {
						conn = await resolveEndpoint(pid, { ensureTunnel: true });
						health = await cloudJson(conn.serverUrl, '/__oc_cloud/health', {
							token: conn.token,
							allowInsecureTls: conn.allowInsecureTls,
							timeoutMs: 25000
						});
						transientErrs = 0;
					} catch (pollErr) {
						transientErrs++;
						if (transientErrs >= 6) throw pollErr;
					}
				}
				if (!health || !health.vscodeServer || !health.vscodeServer.ready) {
					throw new Error('云端远程宿主尚未就绪，请稍候片刻查看远端日志后再切换');
				}
			}

			await releases.beforeSwitch(profile, conn, health, progress);
			if (pid !== activeProfileId()) throw new Error('目标服务器已切换，请重新连接');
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
				respectGitignore: cfg.respectGitignore,
				allowInsecureTls: conn.allowInsecureTls,
				log,
				onProgress: (info) => {
					if (info && info.total > 0) {
						progress.report({ message: `正在同步项目更改到云服务器 (${info.done}/${info.total})...` });
					}
				}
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
				title: 'AllDe：切回本地前正在拉取云端最新更改...',
				cancellable: false
			}, async () => {
				const result = await activeSync.syncNow();
				if (result?.skipped || activeSync.getStatus().lastError) throw new Error('同步尚未完成，请确认同步记录后再切回本地');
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

	async function persistSshFromMsg(msg) {
		const pid = msg.profileId || activeProfileId();
		const profile = store.upsertProfile({
			id: pid,
			name: msg.profileName || undefined,
			providerPreset: msg.providerPreset,
			serverPlatform: msg.serverPlatform,
			transport: msg.transport || 'ssh-tunnel',
			sshHost: msg.sshHost,
			sshPort: msg.sshPort,
			sshUser: msg.sshUser,
			sshAuthType: msg.sshAuthType,
			sshKeyPath: msg.sshKeyPath,
			remoteDir: msg.remoteDir,
			remotePort: msg.remotePort,
			rdpPort: msg.rdpPort,
			serverUrl: msg.transport === 'direct' && msg.sshHost ? `http://${msg.sshHost}:${msg.remotePort || 8760}` : ''
		});
		if (msg.sshPassword) {
			await store.setSshPassword(pid, msg.sshPassword);
		}
		if (msg.syncMode) {
			await vscode.workspace.getConfiguration('allde.cloud').update('syncMode', msg.syncMode, vscode.ConfigurationTarget.Global);
			if (activeSync) activeSync.setMode(msg.syncMode);
		}
		const password = msg.sshPassword || await store.getSshPassword(pid);
		return { pid, profile, password };
	}

	async function exportCloudBundle() {
		const appDir = path.resolve(vscode.env.appRoot, '..', '..');
		const candidates = [
			path.join(appDir, 'cloud-server'),
			path.join(appDir, '..', 'recovered', 'cloud-server')
		];
		const cloudDir = candidates.find((d) => fs.existsSync(path.join(d, 'server.cjs')));
		const extDir = path.join(vscode.env.appRoot, 'extensions', 'allde');
		if (!cloudDir) throw new Error('未找到内置 cloud-server 文件');
		const picked = await vscode.window.showOpenDialog({
			canSelectFiles: false,
			canSelectFolders: true,
			canSelectMany: false,
			openLabel: '选择云服务器部署包导出位置'
		});
		if (!picked || !picked.length) return;
		const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 13);
		const dest = path.join(picked[0].fsPath, `AllDe-Cloud-Server-${stamp}`);
		fs.mkdirSync(dest, { recursive: true });
		fs.cpSync(cloudDir, dest, { recursive: true });
		if (fs.existsSync(extDir)) {
			fs.cpSync(extDir, path.join(dest, 'extensions', 'allde'), { recursive: true });
		}
		void vscode.window.showInformationMessage(`已导出云服务器部署包到：${dest}`, '打开目录').then((act) => {
			if (act === '打开目录') {
				if (process.platform === 'win32') cp.spawn('explorer.exe', [dest], { detached: true, stdio: 'ignore' }).unref();
				else void vscode.env.openExternal(vscode.Uri.file(dest));
			}
		});
	}

	// ---- 3. All-in-One Control Panel ----
	const panel = createPanelController(vscode, {
		getInitialState: () => buildSyncUiState(),
		continuity: async ({ action, profileId }) => {
			if (['residentDeploy', 'residentEnable', 'residentStatus', 'residentKit'].includes(action)) {
				const id = activeProfileId();
				if (profileId && profileId !== id) throw Error('服务器配置已切换，请刷新后重试');
				return require('./lib/resident-deploy.js').manage(vscode, store, id, action, {
					resolveFastestNodeCfg: (c) => cloudNodeSelector.resolveFastestNodeCfg(c)
				});
			}
			if (action === 'residentHelp') {
				const guide = path.resolve(vscode.env.appRoot, '../../cloud-server/resident/RESIDENT.md');
				await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(guide)));
				return '已打开常驻工作台部署说明';
			}
			if (action === 'residentOpen') {
				const pidNow = activeProfileId();
				const key = 'resident.origin.' + pidNow;
				const validate = value => {
					try {
						const u = new URL(value.trim());
						if (!u.username && !u.password && !u.search && !u.hash && ['/', '/web', '/web/'].includes(u.pathname) &&
							(u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname === '127.0.0.1' && u.port))) return;
					} catch {}
					return '请输入独立 HTTPS 站点或本机 127.0.0.1 转发地址，不要包含密码或参数';
				};
				const value = await vscode.window.showInputBox({
					title: '连接服务器常驻工作台',
					prompt: '默认自动建立本机 127.0.0.1:17891 SSH 加密隧道并复制访问口令到剪贴板；若配置了独立 HTTPS 域名也可填写。',
					value: context.globalState.get(key, 'http://127.0.0.1:17891'),
					ignoreFocusOut: true,
					validateInput: validate
				});
				if (!value || validate(value)) return '未连接';
				const origin = new URL(value.trim()).origin;
				const accessNote = await require('./lib/resident-deploy.js').prepareResidentLocalAccess(vscode, store, pidNow, origin, {
					resolveFastestNodeCfg: (c) => cloudNodeSelector.resolveFastestNodeCfg(c)
				});
				if (!await vscode.env.openExternal(vscode.Uri.parse(origin + '/web/?lite=1'))) throw Error('无法打开浏览器');
				await context.globalState.update(key, origin);
				return accessNote || '已请求浏览器打开常驻工作台，请登录并确认项目';
			}
			const pid = activeProfileId();
			if (profileId !== pid) throw new Error('服务器选择已变化，请刷新');
			const profile = store.getProfile(pid);
			if (!profile) throw new Error('请先保存服务器配置');
			if (action === 'follow') {
				const result = await releases.toggle(profile);
				await pushPanelState();
				return result;
			}
			if (action === 'envPush' || action === 'envPull') {
				if (currentRemoteInfo().isCloud) throw new Error('请先切回本地窗口再执行环境同步');
				if (!vscode.workspace.isTrusted) throw new Error('请在受信任的本地窗口执行环境同步');
				const conn = await resolveEndpoint(pid, { ensureTunnel: true });
				if (!conn.token || !conn.serverUrl) throw new Error('请先部署或连接目标服务器');
				const res = action === 'envPush'
					? await pushLocalEnvToCloud({ context, conn, includeVscodeConfig: true })
					: await pullCloudEnvToLocal({ context, conn });
				await refreshHealth(conn);
				return res.message;
			}
			if (action !== 'backup' && action !== 'restore') throw new Error('无效操作');
			if (currentRemoteInfo().isCloud) throw new Error('请先切回本地窗口再迁移');
			if (!vscode.workspace.isTrusted) throw new Error('请在受信任的本地窗口执行迁移');
			const conn = await resolveEndpoint(pid, { ensureTunnel: true });
			if (activeProfileId() !== pid || !conn.profile || conn.profile.transport !== profile.transport || conn.profile.sshHost !== profile.sshHost || conn.profile.serverUrl !== profile.serverUrl) throw new Error('服务器选择已变化，请刷新');
			if (!conn.token || !conn.serverUrl) throw new Error('请先连接目标节点');
			if (profile.transport !== 'ssh-tunnel' && (!conn.serverUrl.startsWith('https:') || conn.allowInsecureTls)) throw new Error('迁移需要 SSH 隧道或可验证的 HTTPS');
			const target = profile.transport === 'ssh-tunnel' ? profile.sshHost : new URL(conn.serverUrl).host;
			return require('./lib/vault.js').transfer({ vscode, context, conn, action, target });
		},
		pushState: async () => {
			await pushPanelState();
			const pid = activeProfileId();
			const profile = store.getProfile(pid);
			const token = await store.getToken(pid);
			if (profile && token && (profile.serverUrl || !isPlaceholderHost(profile.sshHost))) {
				void refreshHealth();
			}
			void refreshGithub();
		},
		selectProfile: async (msg) => {
			if (!msg.profileId) return;
			sshTunnel.stopTunnel();
			store.setActiveProfile(msg.profileId);
			lastHealth = null;
			lastHealthError = '';
			await pushPanelState();
			const profile = store.getProfile(msg.profileId);
			const token = await store.getToken(msg.profileId);
			if (profile && token && (profile.serverUrl || !isPlaceholderHost(profile.sshHost))) {
				void refreshHealth();
			}
		},
		createProfile: async (msg) => {
			const id = 'srv-' + Date.now().toString(36);
			const name = String(msg.name || '').trim() || '新云服务器';
			sshTunnel.stopTunnel();
			store.upsertProfile({
				id,
				name,
				transport: 'ssh-tunnel',
				sshHost: String(msg.sshHost || '').trim(),
				sshUser: 'root',
				sshPort: 22,
				allowEmptyHost: true
			});
			store.setActiveProfile(id);
			lastHealth = null;
			lastHealthError = '';
			await pushPanelState();
		},
		deleteProfile: async (msg) => {
			if (!msg.profileId) return;
			store.deleteProfile(msg.profileId);
			lastHealth = null;
			await pushPanelState();
		},
		deployCloud: async (msg) => {
			isDeploying = true;
			if (hostWatchTimer) { clearTimeout(hostWatchTimer); hostWatchTimer = null; }
			try {
				sshTunnel.stopTunnel();
				lastHealth = null;
				lastHealthError = '';
				const { pid, profile, password } = await persistSshFromMsg(msg);
				await pushPanelState();
				const fastProfile = await cloudNodeSelector.resolveFastestNodeCfg(profile, {
					onProgress: (line) => {
						log(`[deploy] ${line}`);
						panel.deployLog(line);
					}
				});
				const result = await deployCloudServerOverSsh({
					appRoot: vscode.env.appRoot,
					cfg: fastProfile,
					password,
					onProgress: (line) => {
						log(`[deploy] ${line}`);
						panel.deployLog(line);
					}
				});
				await store.setToken(pid, result.token);
				store.upsertProfile({
					id: pid,
					remoteDir: result.remoteDir || profile.remoteDir,
					serverPlatform: result.serverPlatform || profile.serverPlatform,
					...(result.resolvedSshUser && result.resolvedSshUser !== profile.sshUser ? { sshUser: result.resolvedSshUser } : {}),
					...(profile.transport === 'direct' ? { serverUrl: `http://${profile.sshHost}:${result.remotePort}` } : {})
				});
				await pushPanelState();
				let health = await refreshHealth();
				if (health && health.ok && health.vscodeServer && health.vscodeServer.enabled && !health.vscodeServer.ready) {
					panel.deployLog('  云端网关已在线，正在等待远程宿主就绪（首次会自动下载 VS Code Server 并启用 AllDe 完整扩展能力）...');
					const deadline = Date.now() + 300000;
					let lastPhase = '';
					let lastPctBucket = -1;
					let transientMisses = 0;
					while (Date.now() < deadline && health && health.vscodeServer && !health.vscodeServer.ready) {
						const vs = health.vscodeServer;
						const ph = vs.phase || 'starting';
						const pct = Number(vs.downloadPct) || 0;
						const pctBucket = Math.floor(pct / 10);
						if (ph !== lastPhase || (ph === 'downloading' && pct > 0 && pctBucket > lastPctBucket)) {
							lastPhase = ph;
							if (ph === 'downloading') lastPctBucket = pctBucket;
							const mbDone = vs.downloadedBytes ? `${(vs.downloadedBytes / (1024 * 1024)).toFixed(1)} MB` : '';
							const mbTot = vs.totalBytes ? ` / ${(vs.totalBytes / (1024 * 1024)).toFixed(1)} MB` : '';
							const dlDetail = pct > 0 ? ` (${pct}%${mbDone ? ', ' + mbDone + mbTot : ''})` : (mbDone ? ` (${mbDone})` : '');
							const phLabel = ph === 'downloading' ? `正在下载 VS Code Server${dlDetail}...` : ph === 'extracting' ? '正在解压并注入 AllDe API 能力...' : ph === 'starting' ? '正在启动远程扩展宿主...' : ph;
							panel.deployLog(`  [宿主] ${phLabel}`);
						}
						if (ph === 'error') break;
						await new Promise((r) => setTimeout(r, 2000));
						const nextHealth = await refreshHealth();
						if (nextHealth && nextHealth.ok) {
							transientMisses = 0;
							health = nextHealth;
						} else {
							transientMisses++;
							log(`[deploy] transient health poll miss (${transientMisses}/8): ${lastHealthError}`);
							if (transientMisses >= 8) {
								health = null;
								break;
							}
						}
					}
				}
				if (!health || !health.ok) {
					await new Promise((r) => setTimeout(r, 1200));
					health = await refreshHealth();
				}
				let envNote = '';
				if (health && health.ok && getConfig().autoSyncEnvOnDeploy && !currentRemoteInfo().isCloud) {
					try {
						const conn = await resolveEndpoint(pid, { ensureTunnel: true });
						panel.deployLog('  正在同步本机 AllDe 规则、人设与自定义 Skills 到云服务器...');
						const envRes = await pushLocalEnvToCloud({ context, conn, includeVscodeConfig: true });
						panel.deployLog(`  [环境同步] ${envRes.message}`);
						if (!envRes.empty) envNote = '，并已同步本机规则/人设/Skills';
						health = (await refreshHealth(conn)) || health;
					} catch (envErr) {
						panel.deployLog(`  [环境同步跳过] ${envErr && envErr.message ? envErr.message : String(envErr)}`);
					}
				}
				panel.deployDone();
				if (health && health.ok) {
					const vs = health.vscodeServer || {};
					const hostState = vs.ready ? (vs.proposedApiReady ? '远程宿主就绪（完整扩展能力已启用）' : '远程宿主就绪') : (vs.phase === 'downloading' ? '远程宿主仍在后台下载中，稍候即可切换' : (vs.lastError || '远程宿主准备中'));
					panel.deployLog(`[OK] 云服务器部署完成：${hostState}。`);
					panel.notify('ok', `部署并连接成功（${health.platform}/${health.arch}，${profile.transport === 'ssh-tunnel' ? 'SSH 加密隧道' : '直连'}）${envNote}！${vs.ready ? '点击右上角「切换到云端」即可使用。' : hostState}`);
				} else {
					panel.deployLog(`[WARN] 已部署到云端，但连接检查未通过：${lastHealthError}`);
					panel.notify('err', `云端服务已启动，但连接检查失败：${lastHealthError}`);
				}
			} catch (err) {
				await pushPanelState().catch(() => {});
				panel.deployLog('✖ 部署失败：' + (err && err.message ? err.message : String(err)));
				panel.deployDone();
				throw err;
			} finally {
				isDeploying = false;
				scheduleHostPrepareWatch();
			}
		},
		saveSshConfig: async (msg) => {
			sshTunnel.stopTunnel();
			lastHealthError = '';
			await persistSshFromMsg(msg);
			panel.notify('ok', 'SSH 云服务器配置已保存。');
			await pushPanelState();
		},
		testSshConnection: async (msg) => {
			await persistSshFromMsg(msg);
			const h = await refreshHealth();
			if (h && h.ok) {
				panel.notify('ok', `连接成功！服务器 ${h.platform}/${h.arch}，内存占用 ${h.memory?.usedPercent ?? '?'}%`);
			} else {
				panel.notify('err', `连接失败：${lastHealthError || '若尚未部署，请直接点击「一键部署并连接」'}`);
			}
		},
		controlRemote: async (msg) => {
			const { profile, password } = await persistSshFromMsg(msg);
			const fastProfile = await cloudNodeSelector.resolveFastestNodeCfg(profile);
			const res = await controlRemoteService({ cfg: fastProfile, password, action: msg.action });
			if (msg.action === 'logs') {
				panel.deployLog(res || '(暂无日志)', true);
				panel.notify('ok', '已拉取云服务器最近日志。');
			} else {
				panel.deployLog(`[操作] ${res}`);
				panel.notify('ok', res);
				if (msg.action === 'stop') sshTunnel.stopTunnel();
				await refreshHealth();
			}
		},
		retestFastNode: async (msg) => {
			const { profile } = msg && msg.sshHost ? await persistSshFromMsg(msg) : { profile: store.getProfile(activeProfileId()) };
			if (!profile || isPlaceholderHost(profile.sshHost)) {
				panel.notify('err', '请先填写云服务器 IP 或域名后再测速择优。');
				return;
			}
			const resolved = await vscode.window.withProgress(
				{ location: vscode.ProgressLocation.Notification, title: `正在对导入节点池并发测速 (${profile.sshHost})...`, cancellable: false },
				async () => await cloudNodeSelector.resolveFastestNodeCfg(profile, { forceRetest: true })
			);
			if (resolved && resolved.resolvedProxyNode) {
				if (sshTunnel.getStatus().active) {
					sshTunnel.stopTunnel();
					await refreshHealth();
				} else {
					await pushPanelState();
				}
				panel.notify('ok', `已自动测速并切换至最快节点：「${resolved.resolvedProxyNode}」(${resolved.resolvedProxyLatencyMs} ms)`);
			} else {
				await pushPanelState();
				const st = await cloudNodeSelector.getCloudProxyStatus(profile).catch(() => null);
				if (!st || !st.hasImportedNodes) {
					panel.notify('err', '尚未导入任何代理节点，请先点击「导入/管理节点」。');
				} else {
					panel.notify('err', '已导入节点均未能握手该服务器 SSH 端口，当前自动回退系统代理/直连。');
				}
			}
		},
		importProxyNodes: async (msg) => {
			if (currentRemoteInfo().isCloud) {
				void vscode.commands.executeCommand('allde.bridge.openSession');
				panel.notify('ok', '请在本机窗口导入代理节点（已导入的本机节点在云端模式下会自动生效）。');
				return;
			}
			const picked = await vscode.window.showQuickPick(
				[
					{ label: '$(folder-opened) 从本机 v2rayN 目录一键导入（推荐 · 自动读取 guiNDB.db 全部节点）', kind: 'v2rayn' },
					{ label: '$(link) 导入机场订阅链接（HTTP / HTTPS 订阅地址）', kind: 'subscription' },
					{ label: '$(file-code) 从本机 Clash 目录一键导入（*.yaml / profiles）', kind: 'clash' },
					{ label: '$(clippy) 粘贴节点分享链接 / Base64 / Clash YAML', kind: 'text' },
					{ label: '$(settings-gear) 打开完整「隧道代理」节点管理与测速面板', kind: 'panel' }
				],
				{ title: '云服务器跨境节点加速 · 导入或管理节点池', placeHolder: '导入后云服务器将自动并发测速并锁定到目标 VPS 延迟最低的可用节点', ignoreFocusOut: true }
			);
			if (!picked) return;
			if (picked.kind === 'panel') {
				await vscode.commands.executeCommand('allde.bridge.openSession');
				return;
			}
			let importState = null;
			if (picked.kind === 'subscription') {
				const url = await vscode.window.showInputBox({
					title: '导入机场订阅链接',
					prompt: '粘贴 http:// 或 https:// 开头的订阅链接，AllDe 内置 Mihomo 将自动解析全部节点',
					placeHolder: 'https://...',
					ignoreFocusOut: true
				});
				if (!url || !url.trim()) return;
				importState = await vscode.commands.executeCommand('allde.bridge.tunnelProxy.import', { type: 'subscription', url: url.trim() });
			} else if (picked.kind === 'v2rayn' || picked.kind === 'clash') {
				const dir = await vscode.commands.executeCommand('allde.bridge.tunnelProxy.pickDirectory', picked.kind);
				if (!dir) return;
				importState = await vscode.commands.executeCommand('allde.bridge.tunnelProxy.import', { type: picked.kind, directory: dir });
			} else if (picked.kind === 'text') {
				const text = await vscode.window.showInputBox({
					title: '粘贴节点分享链接或订阅内容',
					prompt: '支持 vless://、vmess://、trojan://、ss://、hysteria2://、Base64 订阅内容或 Clash YAML',
					ignoreFocusOut: true
				});
				if (!text || !text.trim()) return;
				importState = await vscode.commands.executeCommand('allde.bridge.tunnelProxy.import', { type: 'text', text: text.trim() });
			}
			const nodeCount = Array.isArray(importState?.rows) ? importState.rows.filter((r) => r.kind === 'node').length : 0;
			const { profile } = msg && msg.sshHost ? await persistSshFromMsg(msg) : { profile: store.getProfile(activeProfileId()) };
			if (profile && !isPlaceholderHost(profile.sshHost)) {
				const resolved = await vscode.window.withProgress(
					{ location: vscode.ProgressLocation.Notification, title: `已导入 ${nodeCount || ''} 个节点，正在自动测速选用最快节点...`, cancellable: false },
					async () => await cloudNodeSelector.resolveFastestNodeCfg(profile, { forceRetest: true })
				);
				if (sshTunnel.getStatus().active) {
					sshTunnel.stopTunnel();
					await refreshHealth();
				} else {
					await pushPanelState();
				}
				if (resolved && resolved.resolvedProxyNode) {
					panel.notify('ok', `节点导入完成（共 ${nodeCount} 个可用节点），已自动选用最快节点：「${resolved.resolvedProxyNode}」(${resolved.resolvedProxyLatencyMs} ms)！`);
					return;
				}
			}
			await pushPanelState();
			panel.notify('ok', `节点导入成功（当前节点池共 ${nodeCount} 个节点），连接云服务器时将自动选用最快节点！`);
		},
		pickSshKey: async () => {
			const picked = await vscode.window.showOpenDialog({
				canSelectFiles: true,
				canSelectFolders: false,
				canSelectMany: false,
				openLabel: '选择 SSH 私钥文件'
			});
			if (picked && picked.length) {
				panel.post({ type: 'pickedKey', path: picked[0].fsPath });
			}
		},
		copyWinBootstrap: async (msg) => {
			const presetDef = msg.providerPreset ? SERVER_PRESETS[msg.providerPreset] : null;
			const cmd = buildWindowsBootstrapCommand({ sshPort: Number(msg.sshPort) || 22, mirrorRegion: (presetDef && presetDef.mirrorRegion) || 'global' });
			await vscode.env.clipboard.writeText(cmd);
			panel.notify('ok', '已复制 Windows OpenSSH 一键初始化命令（PowerShell / CMD 通用）！去服务器管理员终端粘贴回车一次，回来点「一键部署并连接」即可。');
		},
		openWinRdpBootstrap: async (msg) => {
			const { profile, password } = await persistSshFromMsg(msg);
			const presetDef = profile.providerPreset ? SERVER_PRESETS[profile.providerPreset] : null;
			const cmd = buildWindowsBootstrapCommand({ sshPort: profile.sshPort || 22, mirrorRegion: (presetDef && presetDef.mirrorRegion) || 'global' });
			await vscode.env.clipboard.writeText(cmd);
			const rdp = openWindowsRdpSession({
				host: profile.sshHost,
				rdpPort: profile.rdpPort || 3389,
				user: profile.sshUser || 'Administrator',
				password
			});
			await pushPanelState();
			panel.notify('ok', `已启动远程桌面（${rdp.user}@${rdp.target}）并自动复制初始化命令！进入桌面后打开 PowerShell（管理员）粘贴回车，再回此处点「一键部署并连接」。`);
		},
		clearHostKey: async (msg) => {
			sshTunnel.stopTunnel();
			const target = clearKnownHostEntry(msg.sshHost, msg.sshPort);
			panel.notify('ok', `已清除本机保存的 ${target} 旧 SSH 主机指纹，现在可重新部署或连接。`);
		},
		saveDirectConfig: async (msg) => {
			const pid = msg.profileId || activeProfileId();
			sshTunnel.stopTunnel();
			const profile = store.upsertProfile({
				id: pid,
				name: msg.profileName || undefined,
				transport: 'direct',
				serverUrl: msg.serverUrl,
				allowInsecureTls: !!msg.allowInsecureTls
			});
			if (msg.token) await store.setToken(pid, msg.token);
			const cfg = vscode.workspace.getConfiguration('allde.cloud');
			await cfg.update('serverUrl', profile.serverUrl, vscode.ConfigurationTarget.Global);
			await cfg.update('allowInsecureTls', profile.allowInsecureTls, vscode.ConfigurationTarget.Global);
			if (msg.syncMode) {
				await cfg.update('syncMode', msg.syncMode, vscode.ConfigurationTarget.Global);
				if (activeSync) activeSync.setMode(msg.syncMode);
			}
			panel.notify('ok', '直连配置已保存。');
			await refreshHealth();
		},
		testDirectConnection: async (msg) => {
			const pid = activeProfileId();
			const url = normalizeServerUrl(msg.serverUrl || (store.getProfile(pid)?.serverUrl || ''));
			const tok = msg.token || (await store.getToken(pid));
			if (!url) throw new Error('请输入云服务器地址');
			if (!tok) throw new Error('请输入连接令牌 Token');
			const h = await refreshHealth({ profileId: pid, serverUrl: url, token: tok, allowInsecureTls: !!msg.allowInsecureTls });
			if (h && h.ok) panel.notify('ok', `连接成功！服务器 ${h.platform}/${h.arch}`);
			else panel.notify('err', `连接失败：${lastHealthError}`);
		},
		toggleCloud: async () => {
			if (currentRemoteInfo().isCloud) await switchToLocal();
			else await switchToCloud();
		},
		syncAction: async (kind) => {
			if (!activeSync) {
				const mapping = resolveActiveMapping();
				if (!mapping) throw new Error('当前工作区尚未建立云端项目映射');
				await startSyncForMapping(mapping);
			}
			if (!activeSync) throw new Error('同步引擎未就绪，请检查服务器连接');
			const res = kind === 'pushAll'
				? await activeSync.pushAll()
				: kind === 'pullAll'
					? await activeSync.pullAll()
					: await activeSync.syncNow();
			panel.notify('ok', `同步完成：推送 ${res.pushed || 0}，拉取 ${res.pulled || 0}，冲突 ${res.conflicts || 0}`);
			await pushPanelState();
		},
		ghRefresh: async (msg) => {
			await refreshGithub(msg?.repo || '');
		},
		ghSignIn: async () => {
			await githubClient.signIn();
			await refreshGithub();
			panel.notify('ok', 'GitHub 登录成功。');
		},
		ghSaveToken: async (msg) => {
			await githubClient.saveToken(msg.token || '');
			const st = await refreshGithub();
			if (st && st.authenticated) panel.notify('ok', `已登录 GitHub：@${st.user?.login || ''}`);
			else panel.notify('err', st?.authError || 'Token 校验失败');
		},
		ghClearToken: async () => {
			await githubClient.saveToken('');
			await refreshGithub();
			panel.notify('ok', '已清除已保存的 GitHub Token。');
		},
		ghCreateCodespace: async (msg) => {
			const created = await githubClient.createCodespace({
				repo: msg.repo,
				branch: msg.branch,
				machine: msg.machine
			});
			await refreshGithub(msg.repo);
			panel.notify('ok', `Codespace 已创建：${created?.name || ''}`);
		},
		ghStartCodespace: async (msg) => {
			await githubClient.startCodespace(msg.name);
			await refreshGithub();
			panel.notify('ok', `已启动 Codespace：${msg.name}`);
		},
		ghStopCodespace: async (msg) => {
			await githubClient.stopCodespace(msg.name);
			await refreshGithub();
			panel.notify('ok', `已停止 Codespace：${msg.name}`);
		},
		ghDeleteCodespace: async (msg) => {
			const pick = await vscode.window.showWarningMessage(
				`确定要永久删除 GitHub Codespace「${msg.name}」吗？未推送的更改将丢失。`,
				{ modal: true },
				'删除'
			);
			if (pick !== '删除') return;
			await githubClient.deleteCodespace(msg.name);
			await refreshGithub();
			panel.notify('ok', `已删除 Codespace：${msg.name}`);
		},
		ghAllDespace: async (msg) => {
			if (msg.webUrl) {
				await vscode.env.openExternal(vscode.Uri.parse(msg.webUrl));
			}
		},
		ghSshCodespace: async (msg) => {
			if (!msg.name) return;
			const term = vscode.window.createTerminal({ name: `Codespace · ${msg.name}` });
			term.show(true);
			term.sendText(`gh codespace ssh -c "${msg.name}"`);
		},
		ghDispatchAction: async (msg) => {
			const res = await githubClient.dispatchAction({
				repo: msg.repo,
				branch: msg.branch,
				task: msg.task,
				model: msg.model
			});
			panel.notify('ok', `已派发 GitHub Actions 云端任务（run_id: ${res.runId}）`);
			setTimeout(() => { void refreshGithub(msg.repo); }, 2500);
		},
		ghCancelAction: async (msg) => {
			await githubClient.cancelAction({ repo: msg.repo, runId: msg.runId });
			await refreshGithub(msg.repo);
			panel.notify('ok', `已请求取消任务 #${msg.runId}`);
		},
		ghInstallWorkflow: async () => {
			await vscode.commands.executeCommand('allde.cloudAgent.installWorkflow');
			setTimeout(() => { void refreshGithub(); }, 1500);
		},
		ghOpenUrl: async (msg) => {
			if (msg.url) await vscode.env.openExternal(vscode.Uri.parse(msg.url));
		}
	});

	// ---- 4. Commands ----
	const reg = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
		try {
			return await fn(...args);
		} catch (err) {
			const msg = err && err.message ? err.message : String(err);
			log(`[cmd ${id}] error: ${msg}`);
			void vscode.window.showErrorMessage(`AllDe 云服务器：${msg}`);
		}
	}));

	reg('allde.cloud.panel', () => panel.show());
	reg('allde.cloud.deploy', () => panel.show());
	reg('allde.cloud.logs', () => panel.show());
	reg('allde.cloud.toggle', async () => {
		if (currentRemoteInfo().isCloud) await switchToLocal();
		else await switchToCloud();
	});
	reg('allde.cloud.connect', switchToCloud);
	reg('allde.cloud.disconnect', switchToLocal);
	reg('allde.cloud.syncNow', async () => {
		if (!activeSync) {
			const mapping = resolveActiveMapping();
			if (mapping) await startSyncForMapping(mapping);
		}
		if (!activeSync) {
			void vscode.window.showWarningMessage('当前工作区未开启云端同步，请先在云服务器控制台连接。');
			return;
		}
		const res = await activeSync.syncNow();
		void vscode.window.showInformationMessage(`AllDe 云端同步完成：推送 ${res.pushed || 0} 个，拉取 ${res.pulled || 0} 个。`);
	});
	reg('allde.cloud.syncEnv', async () => {
		if (currentRemoteInfo().isCloud) {
			void vscode.window.showWarningMessage('请先切回本地窗口再推送本机 AllDe 环境到云服务器。');
			return;
		}
		const conn = await resolveEndpoint(activeProfileId(), { ensureTunnel: true });
		if (!conn.serverUrl || !conn.token) throw new Error('请先在「云服务器」面板部署或连接服务器');
		const res = await pushLocalEnvToCloud({ context, conn, includeVscodeConfig: true });
		await refreshHealth(conn);
		void vscode.window.showInformationMessage(res.message);
	});
	reg('allde.cloud.exportBundle', exportCloudBundle);

	// ---- 5. Auto-start local sync daemon when running in Cloud Mode ----
	renderStatusBar();
	void buildUiState().catch(() => {});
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
			isDisposed = true;
			if (activeSync) { activeSync.stop(); activeSync = null; }
			if (activeBridge) { void activeBridge.close(); activeBridge = null; }
			sshTunnel.stopTunnel();
			stopResidentTunnel();
			cloudNodeSelector.dispose();
			panel.dispose();
		}
	});
}

function deactivate() { }

module.exports = { activate, deactivate };
