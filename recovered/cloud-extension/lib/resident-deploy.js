'use strict';
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const fssync = require('node:fs');
const net = require('node:net');
const http = require('node:http');
const cp = require('node:child_process');
const { execFile } = cp;
const exec = require('node:util').promisify(execFile);
const { createHash } = require('node:crypto');
const {
	runSshCommand,
	findTarBinary,
	findSshBinary,
	createAskpassHelper,
	prepareSshProxyHelper,
	buildSshArgs,
	transferArchiveWithReconnects,
	isCnMirrorPreferred
} = require('./ssh-manager.js');
const { parseSshEndpointInput, isPlaceholderHost } = require('./profiles.js');

const OFFICIAL_DESKTOP_COMMIT = 'a44adf7f53e00964ab890f9f8758a334f1fc15bc'; // VS Code 1.136.1
const NODE_LTS_VERSION = 'v22.14.0';
const service = 'allde-resident.service';
const unit = '.config/systemd/user/' + service;
const host = 'allde-resident/cloud-server/resident/host.cjs';
const busy = new Set();

let residentTunnel = null;

const quote = (s) => "'" + String(s || '').replace(/'/g, "'\\''") + "'";

function probeLocalResidentHttpReady(port, timeoutMs = 2500) {
	return new Promise((resolve) => {
		const req = http.get({ host: '127.0.0.1', port, path: '/ready', timeout: timeoutMs, agent: false }, (res) => {
			let body = '';
			res.on('data', (c) => { if (body.length < 512) body += c.toString('utf8'); });
			res.on('end', () => resolve(res.statusCode === 200 && body.trim() === 'allde-resident-v1'));
		});
		req.on('timeout', () => { req.destroy(); resolve(false); });
		req.on('error', () => resolve(false));
	});
}

function sha256File(filePath) {
	return new Promise((resolve, reject) => {
		const h = createHash('sha256');
		const s = fssync.createReadStream(filePath);
		s.on('data', (c) => h.update(c));
		s.on('end', () => resolve(h.digest('hex')));
		s.on('error', reject);
	});
}

function loadBundledResidentRuntimeSources(appRoot) {
	const installRoot = path.resolve(appRoot, '../..');
	const candidates = [
		path.join(installRoot, 'cloud-server', 'resident'),
		path.join(installRoot, '..', 'recovered', 'cloud-server', 'resident')
	];
	const dir = candidates.find((d) => fssync.existsSync(path.join(d, 'host.cjs'))) || '';
	if (!dir) return { hostB64: '', serviceB64: '' };
	return {
		hostB64: Buffer.from(fssync.readFileSync(path.join(dir, 'host.cjs'), 'utf8').replace(/\r\n/g, '\n'), 'utf8').toString('base64'),
		serviceB64: fssync.existsSync(path.join(dir, service))
			? Buffer.from(fssync.readFileSync(path.join(dir, service), 'utf8').replace(/\r\n/g, '\n'), 'utf8').toString('base64')
			: ''
	};
}

function buildResidentUserEnvSetup({ ensureDeps = false, preferCn = false } = {}) {
	const nodeMirrors = preferCn
		? 'https://npmmirror.com/mirrors/node https://nodejs.org/dist'
		: 'https://nodejs.org/dist https://npmmirror.com/mirrors/node';

	const lines = [
		'set -eu',
		'umask 077',
		'if [ "$(uname -s)" != "Linux" ]; then echo "常驻工作台 SSH 部署仅支持 Linux 服务器；Windows 服务器请使用离线导出包" >&2; exit 2; fi',
		'SUDO=""',
		'if [ "$(id -u)" -eq 0 ]; then',
		'  R_USER="allde"',
		'  if ! id -u "$R_USER" >/dev/null 2>&1; then',
		'    useradd -m -s /bin/bash "$R_USER" 2>/dev/null || adduser -D -s /bin/sh "$R_USER"',
		'  fi',
		'else',
		'  R_USER="$(id -un)"',
		'  if command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1; then SUDO="sudo -n"; fi',
		'fi',
		'R_UID="$(id -u "$R_USER")"',
		'R_GID="$(id -g "$R_USER")"',
		'R_HOME="$(getent passwd "$R_USER" 2>/dev/null | cut -d: -f6 || true)"',
		'[ -n "$R_HOME" ] || R_HOME="/home/$R_USER"',
		'run_as_resident() {',
		'  if [ "$(id -u)" -eq 0 ]; then',
		'    if command -v runuser >/dev/null 2>&1; then',
		'      runuser -u "$R_USER" -- env HOME="$R_HOME" USER="$R_USER" LOGNAME="$R_USER" XDG_RUNTIME_DIR="/run/user/$R_UID" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$R_UID/bus" PATH="/usr/local/bin:/usr/bin:/bin:$PATH" "$@"',
		'    else',
		'      su - "$R_USER" -s /bin/sh -c \'HOME="$1" USER="$2" LOGNAME="$2" XDG_RUNTIME_DIR="/run/user/$3" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$3/bus" PATH="/usr/local/bin:/usr/bin:/bin:$PATH"; shift 3; exec "$@"\' -- "$R_HOME" "$R_USER" "$R_UID" "$@"',
		'    fi',
		'  else',
		'    env HOME="$R_HOME" XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$R_UID}" DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$R_UID/bus}" PATH="/usr/local/bin:/usr/bin:/bin:$PATH" "$@"',
		'  fi',
		'}'
	];

	if (ensureDeps) {
		lines.push(
			'node_ge_2214() { [ -x "$1" ] && "$1" -e \'const [m,n]=process.versions.node.split(".").map(Number);process.exit((m>22||(m===22&&n>=14))?0:1)\' >/dev/null 2>&1; }',
			'if ! node_ge_2214 /usr/bin/node; then',
			'  FOUND_NODE=""',
			'  for cand in /opt/allde-cloud/node-runtime/bin/node /usr/local/bin/node "$R_HOME/.allde-cloud/node-runtime/bin/node"; do',
			'    if node_ge_2214 "$cand"; then FOUND_NODE="$cand"; break; fi',
			'  done',
			'  if [ -z "$FOUND_NODE" ] && { [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; }; then',
			'    ARCH_M="$(uname -m)"; N_ARCH="x64"; [ "$ARCH_M" = "aarch64" ] || [ "$ARCH_M" = "arm64" ] && N_ARCH="arm64"',
			'    $SUDO mkdir -p /opt/allde-cloud',
			'    TMP_N="$(mktemp -d /tmp/allde-node.XXXXXX)"',
			`    for base_u in ${nodeMirrors}; do`,
			`      u="$base_u/${NODE_LTS_VERSION}/node-${NODE_LTS_VERSION}-linux-$N_ARCH.tar.xz"`,
			'      if curl -fSL --connect-timeout 15 --max-time 240 -o "$TMP_N/node.tar.xz" "$u" 2>/dev/null; then',
			'        tar -xJf "$TMP_N/node.tar.xz" -C "$TMP_N"',
			'        SUB_N="$(find "$TMP_N" -mindepth 1 -maxdepth 1 -type d | head -n 1)"',
			'        if [ -n "$SUB_N" ] && [ -x "$SUB_N/bin/node" ]; then',
			'          $SUDO rm -rf /opt/allde-cloud/node-runtime',
			'          $SUDO mv "$SUB_N" /opt/allde-cloud/node-runtime',
			'          FOUND_NODE="/opt/allde-cloud/node-runtime/bin/node"',
			'          break',
			'        fi',
			'      fi',
			'    done',
			'    rm -rf "$TMP_N" 2>/dev/null || true',
			'  fi',
			'  if [ -n "$FOUND_NODE" ] && { [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; }; then',
			'    $SUDO ln -sf "$FOUND_NODE" /usr/bin/node',
			'    $SUDO ln -sf "$FOUND_NODE" /usr/local/bin/node 2>/dev/null || true',
			'  fi',
			'fi',
			'node_ge_2214 /usr/bin/node || { echo "服务器缺少 /usr/bin/node 22.14+" >&2; exit 2; }',
			'',
			'NEED_SYS_DEPS=0',
			'for cmd in tar sha256sum mktemp flock systemctl xauth Xvfb xvfb-run curl dbus-run-session; do command -v "$cmd" >/dev/null 2>&1 || NEED_SYS_DEPS=1; done',
			'if command -v ldconfig >/dev/null 2>&1; then',
			'  for lib_re in "libnss3\\.so" "libgbm\\.so" "libgtk-3\\.so" "libxkbfile\\.so" "libsecret-1\\.so" "libXss\\.so" "libXtst\\.so" "libasound\\.so"; do',
			'    ldconfig -p 2>/dev/null | grep -q "$lib_re" || NEED_SYS_DEPS=1',
			'  done',
			'fi',
			'if [ -x "$R_HOME/allde-resident/allde" ] && command -v ldd >/dev/null 2>&1; then',
			'  ldd "$R_HOME/allde-resident/allde" 2>/dev/null | grep -q "not found" && NEED_SYS_DEPS=1 || true',
			'fi',
			'if [ "$NEED_SYS_DEPS" = "1" ] && { [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; }; then',
			'  if command -v apt-get >/dev/null 2>&1; then',
			'    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get update -y >/dev/null',
			'    GTK_P=$(apt-cache show libgtk-3-0t64 >/dev/null 2>&1 && echo libgtk-3-0t64 || echo libgtk-3-0)',
			'    ASOUND_P=$(apt-cache show libasound2t64 >/dev/null 2>&1 && echo libasound2t64 || echo libasound2)',
			'    ATK_P=$(apt-cache show libatk1.0-0t64 >/dev/null 2>&1 && echo libatk1.0-0t64 || echo libatk1.0-0)',
			'    ATKB_P=$(apt-cache show libatk-bridge2.0-0t64 >/dev/null 2>&1 && echo libatk-bridge2.0-0t64 || echo libatk-bridge2.0-0)',
			'    CUPS_P=$(apt-cache show libcups2t64 >/dev/null 2>&1 && echo libcups2t64 || echo libcups2)',
			'    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates curl tar util-linux xvfb xauth dbus-x11 dbus-user-session libnss3 libgbm1 libxkbcommon0 libxkbfile1 libsecret-1-0 libxss1 libxtst6 libx11-xcb1 libxcb-dri3-0 libnotify4 libdrm2 libxcomposite1 libxdamage1 libxrandr2 libxfixes3 libxshmfence1 libpango-1.0-0 libcairo2 "$GTK_P" "$ASOUND_P" "$ATK_P" "$ATKB_P" "$CUPS_P" >/dev/null',
			'  elif command -v dnf >/dev/null 2>&1; then',
			'    $SUDO dnf install -y ca-certificates curl tar util-linux xorg-x11-server-Xvfb xorg-x11-xauth dbus-x11 dbus-daemon gtk3 nss mesa-libgbm alsa-lib libXScrnSaver libXtst libxkbfile libsecret at-spi2-atk cups-libs libdrm libxkbcommon >/dev/null',
			'  elif command -v yum >/dev/null 2>&1; then',
			'    $SUDO yum install -y ca-certificates curl tar util-linux xorg-x11-server-Xvfb xorg-x11-xauth dbus-x11 gtk3 nss mesa-libgbm alsa-lib libXScrnSaver libXtst libxkbfile libsecret at-spi2-atk cups-libs libdrm libxkbcommon >/dev/null',
			'  fi',
			'fi',
			'for cmd in tar sha256sum mktemp flock xauth Xvfb; do command -v "$cmd" >/dev/null || { echo "服务器缺少命令: $cmd" >&2; exit 2; }; done',
			'test -x /usr/bin/xvfb-run || command -v xvfb-run >/dev/null || { echo "服务器缺少 xvfb-run" >&2; exit 2; }'
		);
	}

	lines.push(
		'if [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; then',
		'  $SUDO loginctl enable-linger "$R_USER" >/dev/null 2>&1 || true',
		'  $SUDO systemctl start "user@${R_UID}.service" >/dev/null 2>&1 || true',
		'  for _w in 1 2 3 4 5; do [ -d "/run/user/$R_UID" ] && break; sleep 1; done',
		'fi'
	);

	return lines.join('\n') + '\n';
}

function buildProvisionBaseAndProjectScript(base, project, preferCn = false) {
	const dlUrls = preferCn
		? [
			`https://vscode.cdn.azure.cn/stable/${OFFICIAL_DESKTOP_COMMIT}/code-stable-$V_ARCH.tar.gz`,
			`https://update.code.visualstudio.com/commit:${OFFICIAL_DESKTOP_COMMIT}/linux-$V_ARCH/stable`
		]
		: [
			`https://update.code.visualstudio.com/commit:${OFFICIAL_DESKTOP_COMMIT}/linux-$V_ARCH/stable`,
			`https://vscode.cdn.azure.cn/stable/${OFFICIAL_DESKTOP_COMMIT}/code-stable-$V_ARCH.tar.gz`
		];

	return [
		`BASE_DIR=${quote(base)}`,
		`PROJ_DIR=${quote(project)}`,
		'if [ ! -f "$BASE_DIR/resources/app/package.json" ]; then',
		'  if [ "$(id -u)" -ne 0 ] && [ -z "$SUDO" ]; then',
		'    echo "服务器缺少 Linux 基础运行时 ($BASE_DIR)，且当前账号无 sudo 权限自动下载" >&2; exit 6;',
		'  fi',
		'  ARCH_M="$(uname -m)"; V_ARCH="x64"',
		'  if [ "$ARCH_M" = "aarch64" ] || [ "$ARCH_M" = "arm64" ]; then V_ARCH="arm64"; fi',
		'  TMP_BASE="$(mktemp -d /tmp/allde-linux-base.XXXXXX)"',
		'  DL_OK=0',
		`  for url in "${dlUrls[0]}" "${dlUrls[1]}"; do`,
		'    if curl -fSL --connect-timeout 15 --max-time 360 -o "$TMP_BASE/vscode.tar.gz" "$url" 2>/dev/null; then',
		'      mkdir -p "$TMP_BASE/extracted"',
		'      if tar -xzf "$TMP_BASE/vscode.tar.gz" --strip-components=1 -C "$TMP_BASE/extracted" 2>/dev/null && [ -f "$TMP_BASE/extracted/resources/app/package.json" ]; then',
		'        DL_OK=1; break',
		'      fi',
		'      rm -rf "$TMP_BASE/extracted" && mkdir -p "$TMP_BASE/extracted"',
		'    fi',
		'  done',
		'  if [ "$DL_OK" != "1" ]; then rm -rf "$TMP_BASE"; echo "下载 Linux 1.136.1 基础运行时失败，请检查服务器外网连通性" >&2; exit 6; fi',
		'  $SUDO mkdir -p "$(dirname "$BASE_DIR")"',
		'  $SUDO rm -rf "$BASE_DIR"',
		'  $SUDO mv "$TMP_BASE/extracted" "$BASE_DIR"',
		'  $SUDO chmod -R a+rX "$BASE_DIR"',
		'  rm -rf "$TMP_BASE" 2>/dev/null || true',
		'fi',
		'if [ ! -d "$PROJ_DIR" ]; then',
		'  run_as_resident mkdir -p "$PROJ_DIR" 2>/dev/null || { $SUDO mkdir -p "$PROJ_DIR" && $SUDO chown "$R_USER:$R_GID" "$PROJ_DIR"; }',
		'fi',
		'HAS_REA=0; [ -s /opt/allde-cloud/extensions/allde/defaults/rea-backend/catalog.json ] && HAS_REA=1',
		'echo "OC_RESIDENT_PREFLIGHT_OK R_USER=$R_USER R_HOME=$R_HOME HAS_REA=$HAS_REA"'
	].join('\n');
}

function buildStartAndVerifyResidentSnippet() {
	return [
		'START_USER_SH=$(cat <<\'EOF_START_RES\'',
		'set -eu',
		'cd "$HOME"',
		`test -f ${host} || { echo "尚未部署常驻工作台" >&2; exit 4; }`,
		'mkdir -p "$HOME/.allde-resident" "$HOME/.config/systemd/user"',
		'chmod 700 "$HOME/.allde-resident"',
		`cp -f "allde-resident/cloud-server/resident/${service}" "${unit}"`,
		'USED_SYSTEMD=0',
		'if systemctl --user show-environment >/dev/null 2>&1; then',
		'  systemctl --user daemon-reload',
		`  systemctl --user enable ${service} >/dev/null 2>&1 || true`,
		`  systemctl --user restart ${service}`,
		'  USED_SYSTEMD=1',
		'else',
		'  pkill -u "$(id -u)" -f "cloud-server/resident/host.cjs" 2>/dev/null || true',
		'  sleep 1',
		'  cd "$HOME/allde-resident"',
		'  if command -v dbus-run-session >/dev/null 2>&1; then',
		'    nohup env ELECTRON_OZONE_PLATFORM_HINT=x11 NO_AT_BRIDGE=1 dbus-run-session -- /usr/bin/xvfb-run -a -s "-screen 0 1600x1000x24 -nolisten tcp" /usr/bin/node cloud-server/resident/host.cjs watch >"$HOME/.allde-resident/resident.log" 2>&1 </dev/null &',
		'  else',
		'    nohup env ELECTRON_OZONE_PLATFORM_HINT=x11 NO_AT_BRIDGE=1 /usr/bin/xvfb-run -a -s "-screen 0 1600x1000x24 -nolisten tcp" /usr/bin/node cloud-server/resident/host.cjs watch >"$HOME/.allde-resident/resident.log" 2>&1 </dev/null &',
		'  fi',
		'fi',
		'READY_OK=0',
		'for _i in $(seq 1 28); do',
		'  if /usr/bin/node "$HOME/allde-resident/cloud-server/resident/host.cjs" status >/dev/null 2>&1; then',
		'    READY_OK=1; break',
		'  fi',
		'  sleep 1.5',
		'done',
		'if [ "$READY_OK" != "1" ]; then',
		'  echo "=== 常驻工作台启动诊断日志 ===" >&2',
		'  if [ "$USED_SYSTEMD" = "1" ]; then',
		`    journalctl --user -u ${service} -n 45 --no-pager >&2 2>/dev/null || systemctl --user status ${service} --no-pager >&2 2>/dev/null || true`,
		'  fi',
		'  [ -f "$HOME/.allde-resident/resident.log" ] && tail -n 45 "$HOME/.allde-resident/resident.log" >&2 || true',
		'  if command -v ldd >/dev/null 2>&1; then ldd "$HOME/allde-resident/allde" 2>&1 | grep "not found" >&2 || true; fi',
		'  exit 9',
		'fi',
		'/usr/bin/node -e \'const fs=require("fs"),h=process.env.HOME+"/.allde-resident"; const c=JSON.parse(fs.readFileSync(h+"/host.json","utf8")); const k=fs.readFileSync(h+"/web.key","utf8").trim(); console.log("OC_RES_LIVE="+JSON.stringify({port:c.port||17891,folder:c.folder||"",origin:c.origin||"",key:k,user:process.env.USER||""}));\'',
		'EOF_START_RES',
		')',
		'run_as_resident /bin/sh -c "$START_USER_SH"'
	].join('\n');
}

function buildAssembleAndInstallScript({ base, project, digest, origin, uploadedPartPath, autoStart = true }) {
	const innerUserScript = [
		'set -eu',
		'umask 077',
		'cd "$HOME"',
		'test ! -L .allde-resident.deploy.lock && test ! -L .allde-resident || { echo "配置目录或锁不能是符号链接" >&2; exit 3; }',
		'exec 9>> .allde-resident.deploy.lock',
		'flock -n 9 || { echo "另一个部署正在进行" >&2; exit 3; }',
		'stage="$(mktemp -d "$HOME/.allde-kit.XXXXXXXX")"',
		'trap \'rm -rf -- "$stage"\' EXIT',
		'cp -f "$1" "$stage/kit.tgz"',
		`echo '${digest}  kit.tgz' | (cd "$stage" && sha256sum -c -)`,
		'mkdir "$stage/source"',
		'tar --no-same-owner -xzf "$stage/kit.tgz" -C "$stage/source"',
		'if [ ! -d "$stage/source/resources/app/extensions/allde/defaults/rea-backend" ] && [ -d /opt/allde-cloud/extensions/allde/defaults/rea-backend ]; then',
		'  mkdir -p "$stage/source/resources/app/extensions/allde/defaults"',
		'  cp -R /opt/allde-cloud/extensions/allde/defaults/rea-backend "$stage/source/resources/app/extensions/allde/defaults/rea-backend"',
		'fi',
		'/usr/bin/node "$stage/source/cloud-server/resident/assemble-linux.cjs" "$2" "$stage/new"',
		'test -x "$stage/new/allde" && test -s "$stage/new/cloud-server/resident/host.cjs" || exit 4',
		'target="$HOME/allde-resident"',
		'if test -L "$target" || { test -e "$target" && ! test -f "$target/resident-kit.json"; }; then echo "目标并非受管部署目录" >&2; exit 5; fi',
		`if systemctl --user is-active ${service} >/dev/null 2>&1; then systemctl --user stop ${service} || true; fi`,
		'pkill -u "$(id -u)" -f "cloud-server/resident/host.cjs" 2>/dev/null || true',
		'sleep 0.5',
		'if test -e "$HOME/.allde-resident/host.json"; then',
		'  /usr/bin/node -e \'const fs=require("fs"),p=".allde-resident/host.json"; const c=JSON.parse(fs.readFileSync(p,"utf8")); const nf=fs.realpathSync(process.argv[1]); const no=process.argv[2]||""; if(c.folder!==nf || (process.argv[3]==="1" && c.origin!==no)){ c.folder=nf; if(process.argv[3]==="1") c.origin=no; fs.writeFileSync(p,JSON.stringify(c,null,2)+"\\n",{mode:0o600}); }\' "$3" "$4" "1"',
		'else',
		'  /usr/bin/node "$stage/new/cloud-server/resident/host.cjs" init "$3" 17891 "$4"',
		'fi',
		'/usr/bin/node "$stage/new/cloud-server/resident/install.cjs" "$stage/new"'
	].join('\n');

	const steps = [
		`PART_FILE=${quote(uploadedPartPath)}`,
		'chmod 644 "$PART_FILE" 2>/dev/null || true',
		`run_as_resident /bin/sh -c ${quote(innerUserScript)} -- "$PART_FILE" ${quote(base)} ${quote(project)} ${quote(origin)}`,
		'rm -f "$PART_FILE" 2>/dev/null || true',
		'if [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; then',
		'  if [ -f "$R_HOME/allde-resident/chrome-sandbox" ]; then',
		'    $SUDO chown root:root "$R_HOME/allde-resident/chrome-sandbox" && $SUDO chmod 4755 "$R_HOME/allde-resident/chrome-sandbox" || true',
		'  fi',
		'fi'
	];
	if (autoStart) {
		steps.push(buildStartAndVerifyResidentSnippet());
	}
	steps.push('echo "OC_RESIDENT_INSTALL_OK R_USER=$R_USER R_HOME=$R_HOME"');
	return steps.join('\n');
}

async function exportKit(root, platform, dest, { omitRea = false } = {}) {
	const file = path.join(root, 'cloud-server/resident/export.cjs');
	const args = [file, platform, dest, ...(omitRea ? ['--omit-rea'] : [])];
	await exec(process.execPath, args, {
		cwd: root,
		windowsHide: true,
		env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
		timeout: 600000
	});
}

function validateResidentProfile(store, id) {
	const p = store.getProfile(id);
	const parsed = parseSshEndpointInput(p?.sshHost || '', p?.sshUser || 'root', p?.sshPort || 22);
	if (
		!p ||
		p.transport !== 'ssh-tunnel' ||
		!parsed.host ||
		isPlaceholderHost(parsed.host) ||
		!/^[a-zA-Z0-9[\]][a-zA-Z0-9.:[\]-]*$/.test(parsed.host) ||
		!/^[a-zA-Z_][a-zA-Z0-9._-]*$/.test(parsed.user || '')
	) {
		throw Error('请先在「服务器」页填写并保存有效的 Linux 云服务器 IP、用户名与密码/密钥');
	}
	return { profile: p, parsed };
}

async function openVerifiedLocalResidentTunnel({ sshCfg, password, localPort, remotePort }) {
	// If an existing forward (e.g. from before window reload) already reaches healthy /ready, reuse it directly!
	if (await probeLocalResidentHttpReady(localPort, 1800)) {
		return;
	}
	if (residentTunnel) {
		residentTunnel.stop();
		residentTunnel = null;
	}
	// Clean up any orphaned ssh.exe port-forward left on localPort from a prior session reload
	if (process.platform === 'win32') {
		try {
			cp.execFileSync('powershell.exe', [
				'-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
				`Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*-L 127.0.0.1:${localPort}:127.0.0.1:*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; exit 0`
			], { stdio: 'ignore', timeout: 3500, windowsHide: true });
		} catch {}
	}
	const parsed = parseSshEndpointInput(sshCfg.sshHost, sshCfg.sshUser || 'root', sshCfg.sshPort || 22);
	const targetKey = `${parsed.user}@${parsed.host}:${parsed.port || 22}:${localPort}:${remotePort}`;

	const sshExe = findSshBinary();
	const askpass = sshCfg.sshAuthType !== 'key' && password ? createAskpassHelper() : null;
	const proxyHelper = prepareSshProxyHelper(sshCfg);
	const args = buildSshArgs(sshCfg, [
		'-N',
		'-T',
		'-o', 'ExitOnForwardFailure=yes',
		'-L', `127.0.0.1:${localPort}:127.0.0.1:${remotePort}`
	], { proxyCommand: proxyHelper ? proxyHelper.proxyCommand : '' });
	const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
	if (proxyHelper && proxyHelper.proxyAuth) env.ALLDE_PROXY_AUTH = proxyHelper.proxyAuth;
	if (askpass && password) {
		env.SSH_ASKPASS = askpass.file;
		env.SSH_ASKPASS_REQUIRE = 'force';
		env.DISPLAY = env.DISPLAY || 'allde:0';
		env.ALLDE_SSH_PASS = password;
	}
	const child = cp.spawn(sshExe, args, { env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
	let stderr = '';
	child.stderr?.on('data', (c) => { stderr = (stderr + c.toString('utf8')).slice(-600); });
	const stop = () => {
		try { child.kill(); } catch {}
		if (askpass) askpass.cleanup();
		if (proxyHelper) proxyHelper.cleanup();
	};
	child.on('exit', () => {
		if (askpass) askpass.cleanup();
		if (proxyHelper) proxyHelper.cleanup();
		if (residentTunnel && residentTunnel.child === child) residentTunnel = null;
	});
	residentTunnel = { key: targetKey, child, stop };

	const deadline = Date.now() + 25000;
	let verified = false;
	while (Date.now() < deadline && child.exitCode === null) {
		if (await probeLocalResidentHttpReady(localPort, 1800)) {
			verified = true;
			break;
		}
		await new Promise((r) => setTimeout(r, 300));
	}
	if (askpass) askpass.cleanup();
	if (!verified) {
		stop();
		residentTunnel = null;
		throw Error(`常驻工作台隧道校验未通过（127.0.0.1:${localPort}/ready 无响应${stderr.trim() ? '：' + stderr.trim() : ''}）`);
	}
}

async function queryResidentStatus(v, store, id, { resolveFastestNodeCfg = null } = {}) {
	const p = store.getProfile(id);
	if (!p || p.transport !== 'ssh-tunnel' || isPlaceholderHost(p.sshHost)) {
		return { installed: false, running: false, account: '', folder: '/home/allde/workspace', origin: '', port: 17891, hasKey: false };
	}
	const parsed = parseSshEndpointInput(p.sshHost, p.sshUser || 'root', p.sshPort || 22);
	const password = await store.getSshPassword(id);
	const baseCfg = { ...p, sshHost: parsed.host, sshUser: parsed.user, sshPort: parsed.port || 22 };
	const sshCfg = typeof resolveFastestNodeCfg === 'function' ? await resolveFastestNodeCfg(baseCfg) : baseCfg;

	const script = [
		buildResidentUserEnvSetup({ ensureDeps: false }),
		'run_as_resident /usr/bin/node -e \'const fs=require("fs"),http=require("http"),home=process.env.HOME; const installed=fs.existsSync(home+"/allde-resident/cloud-server/resident/host.cjs"); let cfg={port:17891,folder:home+"/workspace",origin:""}; try{cfg=Object.assign(cfg,JSON.parse(fs.readFileSync(home+"/.allde-resident/host.json","utf8")));}catch{} let key=""; try{key=fs.readFileSync(home+"/.allde-resident/web.key","utf8").trim();}catch{} if(!installed){console.log("OC_RES_SNAP="+JSON.stringify({installed:false,running:false,account:process.env.USER||"",folder:cfg.folder,origin:cfg.origin,port:cfg.port,hasKey:false}));process.exit(0);} const req=http.get({host:"127.0.0.1",port:cfg.port||17891,path:"/ready",timeout:2200},res=>{let b="";res.on("data",c=>b+=c);res.on("end",()=>{console.log("OC_RES_SNAP="+JSON.stringify({installed:true,running:res.statusCode===200&&b.trim()==="allde-resident-v1",account:process.env.USER||"",folder:cfg.folder,origin:cfg.origin,port:cfg.port||17891,hasKey:/^[a-f0-9]{48}$/.test(key)}));});}); req.on("timeout",()=>req.destroy(new Error("timeout"))); req.on("error",()=>{console.log("OC_RES_SNAP="+JSON.stringify({installed:true,running:false,account:process.env.USER||"",folder:cfg.folder,origin:cfg.origin,port:cfg.port||17891,hasKey:/^[a-f0-9]{48}$/.test(key)}));});\''
	].join('\n');
	const r = await runSshCommand(sshCfg, password, script, { timeoutMs: 30000, retries: 2, successMarker: 'OC_RES_SNAP=' });
	const m = /OC_RES_SNAP=(\{[^\r\n]+\})/.exec(r.stdout);
	if (!m) throw Error('未能解析常驻工作台状态');
	return JSON.parse(m[1]);
}

async function manage(v, store, id, action, { resolveFastestNodeCfg = null, projectDir = '', httpsOrigin = '', onLog = () => {} } = {}) {
	const root = path.resolve(v.env.appRoot, '../..');
	if (busy.has(id)) throw Error('当前节点正在处理，请稍候');
	busy.add(id);
	try {
		if (action === 'residentKit') {
			const platform = await v.window.showQuickPick(['windows', 'linux'], { title: '选择导出离线包目标平台' });
			if (!platform) return '已取消导出';
			const [dir] = (await v.window.showOpenDialog({
				title: '选择父目录（将创建 AllDe-' + platform + '）',
				canSelectFolders: true,
				canSelectFiles: false,
				canSelectMany: false
			})) || [];
			if (!dir || dir.scheme !== 'file') return '已取消导出';
			const dest = path.join(dir.fsPath, 'AllDe-' + platform);
			await exportKit(root, platform, dest);
			return '已导出离线部署包：' + dest;
		}

		const { profile: p, parsed } = validateResidentProfile(store, id);
		const isRootLogin = parsed.user === 'root';
		const defaultProj = isRootLogin ? '/home/allde/workspace' : `/home/${parsed.user}/workspace`;
		const preferCn = isCnMirrorPreferred(p);
		const password = await store.getSshPassword(id);
		const baseCfg = { ...p, sshHost: parsed.host, sshUser: parsed.user, sshPort: parsed.port || 22 };
		const sshCfg = typeof resolveFastestNodeCfg === 'function' ? await resolveFastestNodeCfg(baseCfg) : baseCfg;
		const ssh = (cmd, timeoutMs = 600000, marker = '') =>
			runSshCommand(sshCfg, password, cmd, { timeoutMs, retries: 3, successMarker: marker });

		if (action === 'residentStatus') {
			const snap = await queryResidentStatus(v, store, id, { resolveFastestNodeCfg });
			const stateTxt = snap.running ? `运行中（127.0.0.1:${snap.port}）` : snap.installed ? '已部署但未运行（点「打开工作台」或「重启」即可拉起）' : '尚未部署';
			return { ...snap, summary: `状态：${stateTxt} · 账号：${snap.account || (isRootLogin ? 'allde' : parsed.user)} · 目录：${snap.folder}` };
		}

		if (action === 'residentCopyKey') {
			const keyRes = await ssh([
				buildResidentUserEnvSetup({ ensureDeps: false }),
				'run_as_resident /usr/bin/node -e \'const fs=require("fs"),f=process.env.HOME+"/.allde-resident/web.key"; if(!fs.existsSync(f)) throw Error("尚未生成访问口令，请先部署常驻工作台"); console.log("OC_RES_KEY="+fs.readFileSync(f,"utf8").trim());\''
			].join('\n'), 25000, 'OC_RES_KEY=');
			const km = /OC_RES_KEY=([a-f0-9]{48})/.exec(keyRes.stdout);
			if (!km) throw Error('未能读取常驻访问口令');
			await v.env.clipboard.writeText(km[1]);
			return '已复制 48 位常驻访问口令到剪贴板';
		}

		if (action === 'residentStop') {
			stopResidentTunnel();
			await ssh([
				buildResidentUserEnvSetup({ ensureDeps: false }),
				`run_as_resident /bin/sh -c ${quote(`systemctl --user stop ${service} 2>/dev/null || true; pkill -u "$(id -u)" -f "cloud-server/resident/host.cjs" 2>/dev/null || true`)}`,
				'echo "OC_RESIDENT_STOPPED=1"'
			].join('\n'), 30000, 'OC_RESIDENT_STOPPED=1');
			return { installed: true, running: false, summary: '常驻工作台已停止' };
		}

		if (action === 'residentEnable' || action === 'residentRestart' || action === 'residentOpen') {
			const cleanOriginInput = String(httpsOrigin || '').trim();
			let desiredExternalOrigin = '';
			if (cleanOriginInput) {
				let u;
				try { u = new URL(cleanOriginInput); } catch { throw Error('独立 HTTPS 域名格式无效（示例：https://ide.example.com）'); }
				if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) {
					throw Error('独立 HTTPS 域名必须是纯 https:// 站点地址');
				}
				desiredExternalOrigin = u.origin;
			}

			// Self-healing start/verify: sync latest host.cjs & service unit onto server, ensure missing .so deps, start & verify /ready === 200!
			const { hostB64, serviceB64 } = loadBundledResidentRuntimeSources(v.env.appRoot);
			onLog('正在检查并唤醒服务器常驻工作台...');
			const syncRuntimeSnippet = [
				'run_as_resident test -d "$R_HOME/allde-resident/cloud-server/resident" || { echo "尚未部署常驻工作台，请先点击「一键部署并启动」" >&2; exit 4; }',
				...(hostB64 ? [`run_as_resident /usr/bin/node -e 'require("fs").writeFileSync(process.env.HOME+"/allde-resident/cloud-server/resident/host.cjs", Buffer.from("${hostB64}","base64"))'`] : []),
				...(serviceB64 ? [`run_as_resident /usr/bin/node -e 'require("fs").writeFileSync(process.env.HOME+"/allde-resident/cloud-server/resident/${service}", Buffer.from("${serviceB64}","base64"))'`] : []),
				buildStartAndVerifyResidentSnippet()
			].join('\n');

			const liveRes = await ssh(
				buildResidentUserEnvSetup({ ensureDeps: true, preferCn }) + syncRuntimeSnippet,
				240000,
				'OC_RES_LIVE='
			);
			const lm = /OC_RES_LIVE=(\{[^\r\n]+\})/.exec(liveRes.stdout);
			if (!lm) throw Error('常驻工作台未返回就绪信息');
			const live = JSON.parse(lm[1]);
			if (live.key && /^[a-f0-9]{48}$/.test(live.key)) {
				await v.env.clipboard.writeText(live.key);
			}

			if (action !== 'residentOpen') {
				return {
					installed: true,
					running: true,
					port: live.port,
					folder: live.folder,
					origin: live.origin,
					account: live.user,
					hasKey: true,
					summary: `常驻工作台已就绪（127.0.0.1:${live.port}）！访问口令已复制到剪贴板，点击「打开工作台」即可使用。`
				};
			}

			const openOrigin = desiredExternalOrigin || live.origin || `http://127.0.0.1:${live.port || 17891}`;
			if (openOrigin.startsWith('http://127.0.0.1:')) {
				const localPort = Number(new URL(openOrigin).port) || 17891;
				onLog(`正在建立并校验本机 127.0.0.1:${localPort} 加密隧道...`);
				await openVerifiedLocalResidentTunnel({
					sshCfg,
					password,
					localPort,
					remotePort: live.port || 17891
				});
			}
			const targetWebUrl = `${openOrigin}/web/?lite=1`;
			await v.env.openExternal(v.Uri.parse(targetWebUrl));
			return {
				installed: true,
				running: true,
				port: live.port,
				folder: live.folder,
				origin: live.origin,
				account: live.user,
				hasKey: true,
				summary: `已打开 ${targetWebUrl}（访问口令已复制到剪贴板，直接粘贴即可登录）`
			};
		}

		// residentDeploy: One-click Deploy + Start + Tunnel Verify!
		const project = String(projectDir || '').trim() || defaultProj;
		if (!/^\/[^\x00-\x1f]+$/.test(project)) {
			throw Error('远端项目目录必须是 Linux 绝对路径（例如 /home/allde/workspace）');
		}
		let origin = '';
		const rawOrigin = String(httpsOrigin || '').trim();
		if (rawOrigin) {
			let u;
			try { u = new URL(rawOrigin); } catch { throw Error('独立 HTTPS 域名格式无效（示例：https://ide.example.com）'); }
			if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) {
				throw Error('独立 HTTPS 域名必须是纯 https:// 站点根地址，或留空使用默认 SSH 隧道');
			}
			origin = u.origin;
		}
		const base = '/opt/allde-linux-base';

		return await v.window.withProgress(
			{ location: v.ProgressLocation.Notification, title: `正在部署并启动常驻工作台 (${parsed.host})...`, cancellable: false },
			async (progress) => {
				const step = (msg) => {
					progress.report({ message: msg });
					onLog(msg);
				};
				step('[1/3] 正在检查隔离账号、Node 22.14+、Xvfb 与 Linux 运行库...');
				const preRes = await ssh(
					buildResidentUserEnvSetup({ ensureDeps: true, preferCn }) + buildProvisionBaseAndProjectScript(base, project, preferCn),
					600000,
					'OC_RESIDENT_PREFLIGHT_OK'
				);
				const hm = /OC_RESIDENT_PREFLIGHT_OK R_USER=(\S+) R_HOME=(\S+)(?: HAS_REA=(\d))?/.exec(preRes.stdout);
				const remoteUser = hm ? hm[1] : (isRootLogin ? 'allde' : parsed.user);
				const hasRemoteRea = Boolean(hm && hm[3] === '1');

				step('[2/3] 正在打包精简常驻套件...');
				const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'allde-resident-'));
				try {
					const kit = path.join(tmp, 'kit');
					const archive = path.join(tmp, 'kit.tgz');
					await exportKit(root, 'linux', kit, { omitRea: hasRemoteRea });
					await exec(findTarBinary(), ['-czf', 'kit.tgz', '-C', 'kit', '.'], { cwd: tmp, windowsHide: true, timeout: 600000 });
					const archiveStat = await fs.stat(archive);
					const digest = await sha256File(archive);
					const partName = `.allde-resident-kit-${digest.slice(0, 16)}.tgz.part`;
					const remoteTmpDir = '/tmp/allde-resident-upload';

					step(`[2/3] 正在断点续传常驻套件 (${(archiveStat.size / 1048576).toFixed(1)} MB)...`);
					await transferArchiveWithReconnects({
						archivePath: archive,
						archiveSize: archiveStat.size,
						archiveSha256: digest,
						partName,
						labelPrefix: '常驻套件',
						cfg: sshCfg,
						password,
						targetKind: 'posix',
						remoteDir: remoteTmpDir,
						chunkBytes: 1024 * 1024,
						onProgress: (line) => step(line.trim())
					});

					step(`[3/3] 正在组装并启动常驻服务（账号 ${remoteUser}），等待 /ready 就绪...`);
					const instRes = await ssh(
						buildResidentUserEnvSetup({ ensureDeps: false }) +
							buildAssembleAndInstallScript({
								base,
								project,
								digest,
								origin,
								uploadedPartPath: `${remoteTmpDir}/${partName}`,
								autoStart: true
							}),
						300000,
						'OC_RESIDENT_INSTALL_OK'
					);
					const lm = /OC_RES_LIVE=(\{[^\r\n]+\})/.exec(instRes.stdout);
					const live = lm ? JSON.parse(lm[1]) : { port: 17891, folder: project, origin, key: '', user: remoteUser };
					if (live.key && /^[a-f0-9]{48}$/.test(live.key)) {
						await v.env.clipboard.writeText(live.key);
					}
					const openOrigin = origin || live.origin || `http://127.0.0.1:${live.port || 17891}`;
					if (openOrigin.startsWith('http://127.0.0.1:')) {
						const localPort = Number(new URL(openOrigin).port) || 17891;
						step(`[3/3] 正在建立本机 127.0.0.1:${localPort} 加密隧道并打开工作台...`);
						await openVerifiedLocalResidentTunnel({
							sshCfg,
							password,
							localPort,
							remotePort: live.port || 17891
						});
					}
					const targetWebUrl = `${openOrigin}/web/?lite=1`;
					await v.env.openExternal(v.Uri.parse(targetWebUrl));
					return {
						installed: true,
						running: true,
						port: live.port || 17891,
						folder: live.folder || project,
						origin: live.origin || origin,
						account: remoteUser,
						hasKey: true,
						summary: `部署并启动成功！已自动打开 ${targetWebUrl}，访问口令已复制到剪贴板，粘贴即可登录。`
					};
				} finally {
					await fs.rm(tmp, { recursive: true, force: true, maxRetries: 3 });
				}
			}
		);
	} finally {
		busy.delete(id);
	}
}

function stopResidentTunnel() {
	if (residentTunnel) {
		residentTunnel.stop();
		residentTunnel = null;
	}
}

module.exports = {
	manage,
	queryResidentStatus,
	stopResidentTunnel,
	buildResidentUserEnvSetup,
	buildProvisionBaseAndProjectScript,
	buildAssembleAndInstallScript
};
