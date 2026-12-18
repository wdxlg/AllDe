'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const cp = require('node:child_process');
const crypto = require('node:crypto');

function findLocalSshKeys() {
	const sshDir = path.join(os.homedir(), '.ssh');
	const names = ['id_ed25519', 'id_rsa', 'id_ecdsa', 'id_dsa'];
	const found = [];
	for (const n of names) {
		const full = path.join(sshDir, n);
		try {
			if (fs.existsSync(full) && fs.statSync(full).isFile()) found.push(full);
		} catch { }
	}
	return found;
}

function findSshBinary() {
	if (process.platform === 'win32') {
		const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe');
		if (fs.existsSync(sys)) return sys;
	}
	return 'ssh';
}

function findTarBinary() {
	if (process.platform === 'win32') {
		const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
		if (fs.existsSync(sys)) return sys;
	}
	return 'tar';
}

function pickFreePort() {
	return new Promise((resolve, reject) => {
		const s = net.createServer();
		s.unref();
		s.on('error', reject);
		s.listen(0, '127.0.0.1', () => {
			const p = s.address().port;
			s.close(() => resolve(p));
		});
	});
}

function waitPortOpen(port, timeoutMs = 15000, isAlive = () => true) {
	const started = Date.now();
	return new Promise((resolve, reject) => {
		const probe = () => {
			if (!isAlive()) return reject(new Error('SSH 隧道进程提前退出，请检查服务器地址、用户名、密码或密钥'));
			const sock = net.connect(port, '127.0.0.1');
			sock.once('connect', () => {
				sock.destroy();
				resolve();
			});
			sock.once('error', () => {
				sock.destroy();
				if (Date.now() - started > timeoutMs) {
					return reject(new Error('等待 SSH 加密隧道就绪超时'));
				}
				setTimeout(probe, 120);
			});
		};
		probe();
	});
}

/**
 * Create an ephemeral SSH_ASKPASS helper script that prints process.env.ALLDE_SSH_PASS
 * using Node.js — handles every special character cleanly and never writes the password to disk.
 */
function createAskpassHelper(nodeExe = process.execPath) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-askpass-'));
	const isWin = process.platform === 'win32';
	const file = path.join(dir, isWin ? 'askpass.cmd' : 'askpass.sh');
	if (isWin) {
		const script = `@echo off\r\n"${nodeExe}" -e "process.stdout.write((process.env.ALLDE_SSH_PASS||'')+'\\n')"\r\n`;
		fs.writeFileSync(file, script, { mode: 0o700 });
	} else {
		const script = `#!/bin/sh\nexec "${nodeExe}" -e "process.stdout.write((process.env.ALLDE_SSH_PASS||'')+'\\n')"\n`;
		fs.writeFileSync(file, script, { mode: 0o700 });
	}
	return {
		file,
		cleanup() {
			try { fs.rmSync(dir, { recursive: true, force: true }); } catch { }
		}
	};
}

function buildSshArgs(cfg, extra = []) {
	const host = String(cfg.sshHost || '').trim();
	const user = String(cfg.sshUser || 'root').trim();
	const port = Math.max(1, Math.min(65535, Number(cfg.sshPort) || 22));
	if (!host) throw new Error('请填写云服务器 IP 或域名');
	const args = [
		'-p', String(port),
		'-o', cfg.requireKnownHost === true ? 'StrictHostKeyChecking=yes' : 'StrictHostKeyChecking=accept-new',
		'-o', 'ServerAliveInterval=15',
		'-o', 'ServerAliveCountMax=3',
		'-o', 'ConnectTimeout=15'
	];
	if (cfg.sshAuthType === 'key') {
		args.push('-o', 'BatchMode=yes');
		if (cfg.sshKeyPath) args.push('-i', String(cfg.sshKeyPath).trim());
	} else {
		args.push('-o', 'PreferredAuthentications=password,keyboard-interactive,publickey');
		args.push('-o', 'PubkeyAuthentication=no');
	}
	args.push(...extra);
	args.push(`${user}@${host}`);
	return args;
}

function buildSshEnv(cfg, password, askpassFile) {
	const env = { ...process.env };
	// Ensure Electron's app binary acts as plain Node when invoked by askpass
	if (process.versions && process.versions.electron) {
		env.ELECTRON_RUN_AS_NODE = '1';
	}
	if (cfg.sshAuthType !== 'key' && password && askpassFile) {
		env.SSH_ASKPASS = askpassFile;
		env.SSH_ASKPASS_REQUIRE = 'force';
		env.DISPLAY = env.DISPLAY || 'allde:0';
		env.ALLDE_SSH_PASS = password;
	}
	return env;
}

function runSshCommand(cfg, password, remoteCommand, { stdinStream = null, onStdout = null, onStderr = null, timeoutMs = 180000 } = {}) {
	return new Promise((resolve, reject) => {
		const sshExe = findSshBinary();
		const useAskpass = cfg.sshAuthType !== 'key' && !!password;
		const askpass = useAskpass ? createAskpassHelper() : null;
		const args = buildSshArgs(cfg, ['-T']);
		args.push(remoteCommand);
		const env = buildSshEnv(cfg, password, askpass ? askpass.file : '');

		const child = cp.spawn(sshExe, args, {
			env,
			stdio: [stdinStream ? 'pipe' : 'ignore', 'pipe', 'pipe'],
			windowsHide: true
		});

		let stdout = '';
		let stderr = '';
		let done = false;
		const finish = (err, res) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			if (askpass) askpass.cleanup();
			if (err) reject(err);
			else resolve(res);
		};

		const timer = setTimeout(() => {
			try { child.kill(); } catch { }
			finish(new Error(`SSH 命令超时（${Math.round(timeoutMs / 1000)} 秒）`));
		}, timeoutMs);
		timer.unref?.();

		child.stdout.on('data', (c) => {
			const txt = c.toString('utf8');
			stdout += txt;
			if (onStdout) onStdout(txt);
		});
		child.stderr.on('data', (c) => {
			const txt = c.toString('utf8');
			stderr += txt;
			if (onStderr) onStderr(txt);
		});
		child.on('error', (err) => finish(new Error(`无法启动 ssh：${err.message}`)));
		child.on('close', (code) => {
			if (code === 0) finish(null, { code, stdout, stderr });
			else finish(new Error(`SSH 执行失败（退出码 ${code}）：${(stderr || stdout).trim().slice(-500)}`));
		});

		if (stdinStream) {
			stdinStream.pipe(child.stdin);
			stdinStream.on('error', (e) => {
				try { child.kill(); } catch { }
				finish(e);
			});
			child.stdin.on('error', () => { });
		}
	});
}

function locateLocalCloudAssets(appRoot) {
	const installRoot = path.resolve(appRoot, '..', '..');
	const cloudCandidates = [
		path.join(installRoot, 'cloud-server'),
		path.join(installRoot, '..', 'recovered', 'cloud-server')
	];
	const cloudDir = cloudCandidates.find((d) => fs.existsSync(path.join(d, 'server.cjs'))) || '';
	const extDir = path.join(appRoot, 'extensions', 'allde');
	return {
		cloudDir,
		extDir: fs.existsSync(path.join(extDir, 'dist', 'extension.js')) ? extDir : ''
	};
}

/**
 * Create a clean temporary staging directory combining cloud-server + compiled allde extension
 * (excluding Windows-only runtime/git & temporary files) ready to stream as .tar.gz over SSH.
 */
function buildTempDeployBundle({ appRoot, onLog = () => {} }) {
	const { cloudDir, extDir } = locateLocalCloudAssets(appRoot);
	if (!cloudDir) throw new Error('未找到内置 cloud-server 组件，请先重新打包 AllDe');
	const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-cloud-stage-'));
	let count = 0;
	const filterBase = (s) => {
		const b = path.basename(s);
		const keep = !/^(node_modules|\.git|data)$/.test(b) && !/\.(log|bak|orig|tmp)$/i.test(b) && !fs.lstatSync(s).isSymbolicLink();
		if (keep && fs.statSync(s).isFile()) count++;
		return keep;
	};
	fs.cpSync(cloudDir, stageDir, { recursive: true, filter: filterBase });
	const release = require('./releases.js').desktopRelease(appRoot);
	if (release.id) fs.writeFileSync(path.join(stageDir, 'desktop-build.txt'), release.id, 'utf8');
	fs.writeFileSync(path.join(stageDir, 'desktop-built-at.txt'), String(release.builtAt), 'utf8');
	if (extDir) {
		fs.cpSync(extDir, path.join(stageDir, 'extensions', 'allde'), {
			recursive: true,
			filter: (s) => {
				const rel = path.relative(extDir, s).replace(/\\/g, '/');
				const b = path.basename(s);
				if (/^(\.git|node_modules\.cache)$/.test(b) || fs.lstatSync(s).isSymbolicLink()) return false;
				if (rel.startsWith('runtime/git/') || rel.startsWith('proxy-core/')) return false;
				if (fs.statSync(s).isFile()) count++;
				return true;
			}
		});
	}
	onLog(`已准备好云端部署包（共 ${count} 个文件）`);
	return {
		stageDir,
		count,
		cleanup() {
			try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch { }
		}
	};
}

function shQuote(s) {
	return "'" + String(s || '').replace(/'/g, "'\\''") + "'";
}

/**
 * One-click fully automated cloud server deployment over SSH — all inside AllDe.
 * 1) Checks remote OS/arch and auto-installs Node.js 22 LTS on Linux if Node 20+ is missing.
 * 2) Streams cloud-server + compiled allde extension as tar.gz directly over SSH.
 * 3) Installs/starts systemd service (or background nohup fallback for non-root/container).
 * 4) Reads back the generated Bearer token and verifies /healthz on remote 127.0.0.1:<port>.
 */
async function deployCloudServerOverSsh({ appRoot, cfg, password, onProgress = () => {}, beforeUpload }) {
	const remoteDir = String(cfg.remoteDir || '/opt/allde-cloud').trim() || '/opt/allde-cloud';
	const remoteDataDir = String(cfg.remoteDataDir || `${remoteDir}/data`).trim();
	const remotePort = Math.max(1024, Math.min(65530, Number(cfg.remotePort) || 8760));
	const bindHost = cfg.transport === 'ssh-tunnel' ? '127.0.0.1' : '0.0.0.0';

	onProgress('[1/5] 正在连接云服务器并检测系统环境...');
	const probeScript = [
		'set -e',
		'OS=$(uname -s 2>/dev/null || echo unknown)',
		'ARCH=$(uname -m 2>/dev/null || echo unknown)',
		'NODE_BIN=$(command -v node 2>/dev/null || true)',
		'NODE_VER=""',
		'if [ -n "$NODE_BIN" ]; then NODE_VER=$("$NODE_BIN" -v 2>/dev/null || true); fi',
		'echo "OC_PROBE OS=$OS ARCH=$ARCH NODE=$NODE_BIN VER=$NODE_VER UID=$(id -u 2>/dev/null || echo 1000)"'
	].join('; ');
	const probe = await runSshCommand(cfg, password, probeScript, { timeoutMs: 30000 });
	const m = /OC_PROBE OS=(\S+) ARCH=(\S+) NODE=(\S*) VER=(\S*) UID=(\S+)/.exec(probe.stdout);
	if (!m) throw new Error('无法识别远端服务器环境（当前一键自动部署支持 Linux/macOS SSH 服务器）');
	const [, remoteOs, remoteArch, remoteNode, remoteNodeVer, remoteUid] = m;
	onProgress(`已连接服务器：${remoteOs} / ${remoteArch}（Node: ${remoteNodeVer || '未安装'}）`);

	const major = remoteNodeVer ? Number(remoteNodeVer.replace(/^v/, '').split('.')[0]) : 0;
	let nodeBinExpr = 'node';
	if (!major || major < 20) {
		if (remoteOs !== 'Linux') {
			throw new Error(`远端需要 Node.js 20+（当前 ${remoteNodeVer || '未安装'}），请先在远端安装 Node.js 20+`);
		}
		onProgress('[1.5/5] 远端缺少 Node.js 20+，正在自动下载安装 Node.js 22 LTS 到云端目录...');
		const archSlug = /^(aarch64|arm64)$/i.test(remoteArch) ? 'arm64' : 'x64';
		const nodeInstallCmd = [
			'set -e',
			`NODE_HOME=${shQuote(remoteDir + '/node-runtime')}`,
			'mkdir -p "$NODE_HOME"',
			'if [ ! -x "$NODE_HOME/bin/node" ]; then',
			`  URL="https://nodejs.org/dist/v22.14.0/node-v22.14.0-linux-${archSlug}.tar.xz"`,
			'  echo "Downloading $URL ..."',
			'  if command -v curl >/dev/null 2>&1; then curl -fsSL "$URL" | tar -xJ --strip-components=1 -C "$NODE_HOME";',
			'  elif command -v wget >/dev/null 2>&1; then wget -qO- "$URL" | tar -xJ --strip-components=1 -C "$NODE_HOME";',
			'  else echo "ERROR: neither curl nor wget is installed" >&2; exit 1; fi',
			'fi',
			'"$NODE_HOME/bin/node" -v'
		].join('\n');
		const ni = await runSshCommand(cfg, password, nodeInstallCmd, {
			timeoutMs: 240000,
			onStdout: (s) => { const t = s.trim(); if (t) onProgress(`  ${t}`); }
		});
		onProgress(`云端 Node.js 已就绪：${ni.stdout.trim().split(/\r?\n/).pop()}`);
		nodeBinExpr = `${remoteDir}/node-runtime/bin/node`;
	}

	onProgress('[2/5] 正在打包本机最新版云端服务与 AllDe 扩展...');
	const bundle = buildTempDeployBundle({ appRoot, onLog: (msg) => onProgress(`  ${msg}`) });

	try {
		onProgress(`[3/5] 正在通过 SSH 上传并解压到 ${remoteDir} ...`);
		const tarExe = findTarBinary();
		if (beforeUpload) await beforeUpload();
		const tarProc = cp.spawn(tarExe, ['-czf', '-', '-C', bundle.stageDir, '.'], {
			stdio: ['ignore', 'pipe', 'pipe'],
			windowsHide: true
		});
		let tarErr = '';
		tarProc.stderr.on('data', (c) => { tarErr += c.toString('utf8'); });

		// Never delete the running server before receiving and validating the full archive.
		const extractCmd = [
			'set -eu', `dir=${shQuote(remoteDir)}`, `mkdir -p "$dir" ${shQuote(remoteDataDir)}`,
			'cd "$dir"', 'mkdir .allde-install-lock',
			`trap 'rmdir .allde-install-lock 2>/dev/null || :' EXIT`,
			'stage=$(mktemp -d ./.allde-stage.XXXXXXXX)',
			'tar -xzf - -C "$stage"',
			'test -s "$stage/server.cjs" && test -s "$stage/lib/turn-worker.cjs" && test -s "$stage/extensions/allde/dist/extension.js" || exit 40',
			'old=$(mktemp -d ./.allde-previous.XXXXXXXX)',
			'mkdir -p extensions "$old/extensions"',
			'for part in lib extensions/allde desktop-build.txt desktop-built-at.txt server.cjs; do',
			'  if [ -e "$part" ]; then mv "$part" "$old/$part"; fi',
			'  if [ -e "$stage/$part" ]; then mv "$stage/$part" "$part"; fi',
			'done',
			'for item in "$stage"/*; do if [ -f "$item" ]; then mv "$item" ./; fi; done',
			'rmdir "$stage/extensions" "$stage" 2>/dev/null || :',
			'echo OC_UPLOAD_OK'
		].join('\n');
		const uploadRes = await runSshCommand(cfg, password, extractCmd, {
			stdinStream: tarProc.stdout,
			timeoutMs: 300000
		});
		if (!uploadRes.stdout.includes('OC_UPLOAD_OK')) {
			throw new Error(`上传解压未确认成功：${tarErr || uploadRes.stderr}`);
		}
		onProgress('上传与解压完成。');
	} finally {
		bundle.cleanup();
	}

	onProgress('[4/5] 正在启动云端常驻服务并获取连接令牌...');
	const startScript = [
		'set -e',
		`DIR=${shQuote(remoteDir)}`,
		`DATA=${shQuote(remoteDataDir)}`,
		`PROJ=${shQuote(remoteDataDir + '/projects')}`,
		`PORT=${remotePort}`,
		`BIND=${shQuote(bindHost)}`,
		`NODE_BIN=${nodeBinExpr === 'node' ? '$(command -v node)' : shQuote(nodeBinExpr)}`,
		'mkdir -p "$DATA" "$PROJ"',
		'if command -v systemctl >/dev/null 2>&1 && [ "$(id -u)" -eq 0 ] && [ -d /run/systemd/system ]; then',
		'  cat >/etc/systemd/system/allde-cloud.service <<EOF',
		'[Unit]',
		'Description=AllDe Cloud Server',
		'After=network-online.target',
		'Wants=network-online.target',
		'[Service]',
		'Type=simple',
		'WorkingDirectory=$DIR',
		'Environment=ALLDE_CLOUD_HOME=$DATA',
		'Environment=ALLDE_CLOUD_PROJECTS=$PROJ',
		'Environment=ALLDE_CLOUD_HOST=$BIND',
		'Environment=ALLDE_CLOUD_PORT=$PORT',
		'ExecStart=$NODE_BIN $DIR/server.cjs',
		'Restart=always',
		'RestartSec=3',
		'[Install]',
		'WantedBy=multi-user.target',
		'EOF',
		'  systemctl daemon-reload',
		'  systemctl enable allde-cloud.service >/dev/null 2>&1 || true',
		'  systemctl restart allde-cloud.service',
		'  MODE=systemd',
		'else',
		'  ALLDE_CLOUD_HOME="$DATA" "$NODE_BIN" "$DIR/server.cjs" --stop >/dev/null 2>&1 || true',
		'  sleep 1',
		'  nohup env ALLDE_CLOUD_HOME="$DATA" ALLDE_CLOUD_PROJECTS="$PROJ" ALLDE_CLOUD_HOST="$BIND" ALLDE_CLOUD_PORT="$PORT" "$NODE_BIN" "$DIR/server.cjs" >"$DATA/stdout.log" 2>&1 </dev/null &',
		'  MODE=nohup',
		'fi',
		'for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do',
		'  if "$NODE_BIN" -e "fetch(\'http://127.0.0.1:\'+process.argv[1]+\'/healthz\').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" "$PORT"; then break; fi',
		'  sleep 1',
		'done',
		'TOKEN=$(ALLDE_CLOUD_HOME="$DATA" "$NODE_BIN" "$DIR/server.cjs" --print-token)',
		'echo "OC_DEPLOY_RESULT MODE=$MODE PORT=$PORT TOKEN=$TOKEN"'
	].join('\n');

	const started = await runSshCommand(cfg, password, startScript, { timeoutMs: 90000 });
	const resMatch = /OC_DEPLOY_RESULT MODE=(\S+) PORT=(\d+) TOKEN=(\S+)/.exec(started.stdout);
	if (!resMatch) {
		throw new Error('云端服务启动未返回有效回执，请检查服务器日志');
	}
	const [, serviceMode, deployedPort, token] = resMatch;
	onProgress(`[5/5] 云端服务已启动（模式：${serviceMode}，端口：${deployedPort}），正在建立本机加密连接...`);

	return {
		serviceMode,
		remotePort: Number(deployedPort),
		remoteDir,
		remoteDataDir,
		token,
		remoteOs,
		remoteArch,
		remoteUid
	};
}

async function controlRemoteService({ cfg, password, action }) {
	const remoteDir = String(cfg.remoteDir || '/opt/allde-cloud').trim() || '/opt/allde-cloud';
	const remoteDataDir = String(cfg.remoteDataDir || `${remoteDir}/data`).trim();
	const remotePort = Math.max(1024, Math.min(65530, Number(cfg.remotePort) || 8760));
	const bindHost = cfg.transport === 'ssh-tunnel' ? '127.0.0.1' : '0.0.0.0';

	if (action === 'logs') {
		const cmd = `if [ -f ${shQuote(remoteDataDir + '/cloud-server.log')} ]; then tail -n 120 ${shQuote(remoteDataDir + '/cloud-server.log')}; elif [ -f ${shQuote(remoteDataDir + '/stdout.log')} ]; then tail -n 120 ${shQuote(remoteDataDir + '/stdout.log')}; else echo "(暂无日志)"; fi`;
		const r = await runSshCommand(cfg, password, cmd, { timeoutMs: 25000 });
		return r.stdout;
	}
	if (action === 'stop') {
		const cmd = [
			'if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files allde-cloud.service >/dev/null 2>&1; then systemctl stop allde-cloud.service || true; fi',
			`NODE_BIN=$( [ -x ${shQuote(remoteDir + '/node-runtime/bin/node')} ] && echo ${shQuote(remoteDir + '/node-runtime/bin/node')} || command -v node || true )`,
			`if [ -n "$NODE_BIN" ] && [ -f ${shQuote(remoteDir + '/server.cjs')} ]; then ALLDE_CLOUD_HOME=${shQuote(remoteDataDir)} "$NODE_BIN" ${shQuote(remoteDir + '/server.cjs')} --stop || true; fi`,
			'echo STOPPED'
		].join('\n');
		await runSshCommand(cfg, password, cmd, { timeoutMs: 25000 });
		return '云端服务已停止';
	}
	if (action === 'restart') {
		const cmd = [
			'set -e',
			`DIR=${shQuote(remoteDir)}`,
			`DATA=${shQuote(remoteDataDir)}`,
			`PROJ=${shQuote(remoteDataDir + '/projects')}`,
			'if command -v systemctl >/dev/null 2>&1 && [ "$(id -u)" -eq 0 ] && [ -f /etc/systemd/system/allde-cloud.service ]; then',
			'  systemctl restart allde-cloud.service',
			'else',
			`  NODE_BIN=$( [ -x "$DIR/node-runtime/bin/node" ] && echo "$DIR/node-runtime/bin/node" || command -v node )`,
			'  ALLDE_CLOUD_HOME="$DATA" "$NODE_BIN" "$DIR/server.cjs" --stop >/dev/null 2>&1 || true',
			'  sleep 1',
			`  nohup env ALLDE_CLOUD_HOME="$DATA" ALLDE_CLOUD_PROJECTS="$PROJ" ALLDE_CLOUD_HOST=${shQuote(bindHost)} ALLDE_CLOUD_PORT=${remotePort} "$NODE_BIN" "$DIR/server.cjs" >"$DATA/stdout.log" 2>&1 </dev/null &`,
			'fi',
			'echo RESTARTED'
		].join('\n');
		await runSshCommand(cfg, password, cmd, { timeoutMs: 30000 });
		return '云端服务已重启';
	}
	throw new Error(`Unknown action: ${action}`);
}

/**
 * Maintains an encrypted SSH local port forward:
 *   127.0.0.1:<localPort> -> remote 127.0.0.1:<remotePort>
 * Zero extra cloud firewall ports required! Auto-reconnects on transient drops.
 */
function createSshTunnelManager({ log = () => {} } = {}) {
	let active = null; // { key, localPort, child, askpass, stopped, stderr }

	function tunnelKey(cfg) {
		return JSON.stringify([cfg.sshHost, cfg.sshPort || 22, cfg.sshUser || 'root', cfg.sshAuthType, cfg.sshKeyPath || '', cfg.remotePort || 8760]);
	}

	async function ensureTunnel(cfg, password) {
		const key = tunnelKey(cfg);
		if (active && active.key === key && active.child && !active.stopped && active.child.exitCode === null) {
			return `http://127.0.0.1:${active.localPort}`;
		}
		stopTunnel();

		const localPort = await pickFreePort();
		const remotePort = Math.max(1, Math.min(65535, Number(cfg.remotePort) || 8760));
		const sshExe = findSshBinary();
		const useAskpass = cfg.sshAuthType !== 'key' && !!password;
		const askpass = useAskpass ? createAskpassHelper() : null;
		const args = buildSshArgs(cfg, [
			'-N',
			'-T',
			'-o', 'ExitOnForwardFailure=yes',
			'-L', `127.0.0.1:${localPort}:127.0.0.1:${remotePort}`
		]);
		const env = buildSshEnv(cfg, password, askpass ? askpass.file : '');

		log(`[ssh-tunnel] starting 127.0.0.1:${localPort} -> ${cfg.sshHost}:${remotePort}`);
		const child = cp.spawn(sshExe, args, { env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
		const rec = { key, localPort, child, askpass, stopped: false, stderr: '' };
		active = rec;

		child.stderr.on('data', (c) => {
			rec.stderr = (rec.stderr + c.toString('utf8')).slice(-1000);
		});
		child.on('exit', (code, signal) => {
			log(`[ssh-tunnel] exited code=${code} signal=${signal || ''} ${rec.stderr.trim()}`);
			if (rec.askpass) { rec.askpass.cleanup(); rec.askpass = null; }
			if (active === rec) {
				rec.stopped = true;
			}
		});

		try {
			await waitPortOpen(localPort, 18000, () => !rec.stopped && child.exitCode === null);
			// Once the tunnel has authenticated & bound, clean up the ephemeral askpass script immediately
			if (rec.askpass) { rec.askpass.cleanup(); rec.askpass = null; }
			log(`[ssh-tunnel] ready on http://127.0.0.1:${localPort}`);
			return `http://127.0.0.1:${localPort}`;
		} catch (err) {
			const detail = rec.stderr.trim();
			stopTunnel();
			throw new Error(detail ? `${err.message}（${detail.slice(-300)}）` : err.message);
		}
	}

	function stopTunnel() {
		if (!active) return;
		const rec = active;
		active = null;
		rec.stopped = true;
		try { rec.child.kill(); } catch { }
		if (rec.askpass) { rec.askpass.cleanup(); rec.askpass = null; }
	}

	function getStatus() {
		if (!active || active.stopped || active.child.exitCode !== null) {
			return { active: false, localPort: 0 };
		}
		return { active: true, localPort: active.localPort };
	}

	return { ensureTunnel, stopTunnel, getStatus };
}

/**
 * Built-in local sandbox cloud server so users can experience & test Cloud Mode in 1 click
 * directly inside AllDe without even provisioning a remote VPS first.
 * Runs detached so it survives VS Code's window reload when switching Local -> Cloud!
 */
function createLocalTestServerManager({ appRoot, stateDir, log = () => {} }) {
	const home = path.join(stateDir, 'local-test-cloud');
	const metaFile = path.join(home, 'running.json');

	function isAlive(pid) {
		if (!pid || !Number.isInteger(Number(pid))) return false;
		try { process.kill(Number(pid), 0); return true; } catch { return false; }
	}

	function readRunning() {
		try {
			const data = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
			if (data && isAlive(data.pid) && data.serverUrl) return data;
		} catch { }
		return null;
	}

	async function start({ extraArgs = [] } = {}) {
		const existing = readRunning();
		if (existing) return existing;
		const { cloudDir } = locateLocalCloudAssets(appRoot);
		if (!cloudDir) throw new Error('未找到内置 cloud-server');
		fs.mkdirSync(home, { recursive: true });
		const port = await pickFreePort();
		const serverScript = path.join(cloudDir, 'server.cjs');
		const env = { ...process.env };
		if (process.versions && process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1';

		log(`[local-test-cloud] starting detached on 127.0.0.1:${port}`);
		const logFd = fs.openSync(path.join(home, 'stdout.log'), 'a');
		const proc = cp.spawn(process.execPath, [serverScript, '--home', home, '--host', '127.0.0.1', '--port', String(port), ...extraArgs], {
			env,
			detached: true,
			stdio: ['ignore', logFd, logFd],
			windowsHide: true
		});
		try { fs.closeSync(logFd); } catch { }
		proc.unref();

		await waitPortOpen(port, 15000, () => isAlive(proc.pid));
		let token = '';
		try {
			const cfg = JSON.parse(fs.readFileSync(path.join(home, 'cloud-server.json'), 'utf8'));
			token = String(cfg.token || '');
		} catch { }
		const info = { pid: proc.pid, serverUrl: `http://127.0.0.1:${port}`, port, token, home };
		fs.writeFileSync(metaFile, JSON.stringify(info, null, 2));
		return info;
	}

	function stop() {
		const cur = readRunning();
		if (cur && cur.pid) {
			try {
				if (process.platform === 'win32') {
					cp.spawnSync('taskkill', ['/F', '/T', '/PID', String(cur.pid)], { stdio: 'ignore', windowsHide: true });
				} else {
					process.kill(cur.pid, 'SIGTERM');
				}
			} catch { }
		}
		try { fs.rmSync(metaFile, { force: true }); } catch { }
	}

	return {
		start,
		stop,
		getStatus: () => {
			const cur = readRunning();
			return cur ? { running: true, ...cur } : { running: false };
		}
	};
}

module.exports = {
	runSshCommand,
	findLocalSshKeys,
	findSshBinary,
	findTarBinary,
	createAskpassHelper,
	buildSshArgs,
	locateLocalCloudAssets,
	buildTempDeployBundle,
	deployCloudServerOverSsh,
	controlRemoteService,
	createSshTunnelManager,
	createLocalTestServerManager
};
