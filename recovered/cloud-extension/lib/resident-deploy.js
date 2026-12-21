'use strict';
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const fssync = require('node:fs');
const net = require('node:net');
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

// Persistent local SSH port-forward for `打开工作台` (127.0.0.1:17891 -> remote 127.0.0.1:17891)
let residentTunnel = null;

const quote = (s) => "'" + String(s || '').replace(/'/g, "'\\''") + "'";

function checkPortListening(port, timeoutMs = 450) {
	return new Promise((resolve) => {
		const sock = net.connect({ host: '127.0.0.1', port });
		const done = (ok) => {
			sock.removeAllListeners();
			sock.on('error', () => {});
			try { sock.destroy(); } catch {}
			resolve(ok);
		};
		sock.setTimeout(timeoutMs, () => done(false));
		sock.once('connect', () => done(true));
		sock.once('error', () => done(false));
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

/**
 * Shared POSIX preamble that supports BOTH:
 *  - Standard VPS `root` SSH login: automatically creates/ensures dedicated non-root user `allde`,
 *    enables systemd lingering + user@<uid>.service, and runs Resident Workbench strictly under `allde`!
 *  - Dedicated ordinary Linux SSH account: runs directly under that account (using `sudo -n` only if needed for system deps).
 */
function buildResidentUserEnvSetup({ ensureDeps = false, preferCn = false } = {}) {
	const nodeMirrors = preferCn
		? 'https://npmmirror.com/mirrors/node https://nodejs.org/dist'
		: 'https://nodejs.org/dist https://npmmirror.com/mirrors/node';

	const lines = [
		'set -eu',
		'umask 077',
		'if [ "$(uname -s)" != "Linux" ]; then echo "常驻工作台 SSH 一键部署仅支持 Linux 服务器；Windows 云服务器请使用下方「导出部署包」" >&2; exit 2; fi',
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
			'node_ge_2214 /usr/bin/node || { echo "需要 /usr/bin/node 22.14+（当前账号无 sudo 权限自动安装，请先在服务器安装 Node.js 22.14+）" >&2; exit 2; }',
			'',
			'NEED_SYS_DEPS=0',
			'for cmd in tar sha256sum mktemp flock systemctl xauth Xvfb xvfb-run curl; do command -v "$cmd" >/dev/null 2>&1 || NEED_SYS_DEPS=1; done',
			'if command -v ldconfig >/dev/null 2>&1; then',
			'  ldconfig -p 2>/dev/null | grep -q "libnss3\\.so" || NEED_SYS_DEPS=1',
			'  ldconfig -p 2>/dev/null | grep -q "libgbm\\.so" || NEED_SYS_DEPS=1',
			'  ldconfig -p 2>/dev/null | grep -q "libgtk-3\\.so" || NEED_SYS_DEPS=1',
			'fi',
			'if [ "$NEED_SYS_DEPS" = "1" ] && { [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; }; then',
			'  if command -v apt-get >/dev/null 2>&1; then',
			'    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get update -y >/dev/null',
			'    GTK_P=$(apt-cache show libgtk-3-0t64 >/dev/null 2>&1 && echo libgtk-3-0t64 || echo libgtk-3-0)',
			'    ASOUND_P=$(apt-cache show libasound2t64 >/dev/null 2>&1 && echo libasound2t64 || echo libasound2)',
			'    ATK_P=$(apt-cache show libatk1.0-0t64 >/dev/null 2>&1 && echo libatk1.0-0t64 || echo libatk1.0-0)',
			'    ATKB_P=$(apt-cache show libatk-bridge2.0-0t64 >/dev/null 2>&1 && echo libatk-bridge2.0-0t64 || echo libatk-bridge2.0-0)',
			'    CUPS_P=$(apt-cache show libcups2t64 >/dev/null 2>&1 && echo libcups2t64 || echo libcups2)',
			'    $SUDO env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates curl tar util-linux xvfb xauth dbus-x11 libnss3 libgbm1 libxkbcommon0 libdrm2 libxcomposite1 libxdamage1 libxrandr2 libxfixes3 libxshmfence1 libpango-1.0-0 libcairo2 "$GTK_P" "$ASOUND_P" "$ATK_P" "$ATKB_P" "$CUPS_P" >/dev/null',
			'  elif command -v dnf >/dev/null 2>&1; then',
			'    $SUDO dnf install -y ca-certificates curl tar util-linux xorg-x11-server-Xvfb xorg-x11-xauth dbus-x11 gtk3 nss mesa-libgbm alsa-lib libXScrnSaver libXtst at-spi2-atk cups-libs libdrm libxkbcommon >/dev/null',
			'  elif command -v yum >/dev/null 2>&1; then',
			'    $SUDO yum install -y ca-certificates curl tar util-linux xorg-x11-server-Xvfb xorg-x11-xauth dbus-x11 gtk3 nss mesa-libgbm alsa-lib libXScrnSaver libXtst at-spi2-atk cups-libs libdrm libxkbcommon >/dev/null',
			'  fi',
			'fi',
			'for cmd in tar sha256sum mktemp flock systemctl xauth Xvfb; do command -v "$cmd" >/dev/null || { echo "服务器缺少依赖命令: $cmd" >&2; exit 2; }; done',
			'test -x /usr/bin/xvfb-run || command -v xvfb-run >/dev/null || { echo "需要 xvfb-run" >&2; exit 2; }'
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
		'    echo "服务器尚未准备 Linux 桌面基础目录 ($BASE_DIR)，且当前账号无 sudo 权限自动下载" >&2; exit 6;',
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
		'  if [ "$DL_OK" != "1" ]; then rm -rf "$TMP_BASE"; echo "自动下载 Linux 桌面基础包 (1.136.1) 失败，请检查服务器外网连通性" >&2; exit 6; fi',
		'  $SUDO mkdir -p "$(dirname "$BASE_DIR")"',
		'  $SUDO rm -rf "$BASE_DIR"',
		'  $SUDO mv "$TMP_BASE/extracted" "$BASE_DIR"',
		'  $SUDO chmod -R a+rX "$BASE_DIR"',
		'  rm -rf "$TMP_BASE" 2>/dev/null || true',
		'fi',
		'if [ ! -d "$PROJ_DIR" ]; then',
		'  run_as_resident mkdir -p "$PROJ_DIR" 2>/dev/null || { $SUDO mkdir -p "$PROJ_DIR" && $SUDO chown "$R_USER:$R_GID" "$PROJ_DIR"; }',
		'fi',
		'run_as_resident systemctl --user show-environment >/dev/null',
		'HAS_REA=0; [ -s /opt/allde-cloud/extensions/allde/defaults/rea-backend/catalog.json ] && HAS_REA=1',
		'echo "OC_RESIDENT_PREFLIGHT_OK R_USER=$R_USER R_HOME=$R_HOME HAS_REA=$HAS_REA"'
	].join('\n');
}

function buildAssembleAndInstallScript({ base, project, digest, origin, uploadedPartPath }) {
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
		'if test -e "$HOME/.allde-resident/host.json"; then',
		'  /usr/bin/node -e \'const fs=require("fs"); const c=JSON.parse(fs.readFileSync(".allde-resident/host.json","utf8")); if(fs.realpathSync(process.argv[1])!==fs.realpathSync(c.folder)) throw Error("与已绑定项目目录不一致（当前已绑定: "+c.folder+"）"); if(process.argv[2] && c.origin!==process.argv[2]) throw Error("已绑定的 HTTPS 来源不一致，请先核对服务器配置");\' "$3" "$4"',
		'else',
		'  /usr/bin/node "$stage/new/cloud-server/resident/host.cjs" init "$3" 17891 "$4"',
		'fi',
		'WAS_ACTIVE=0',
		`if [ "$(systemctl --user is-active ${service} 2>/dev/null || true)" = "active" ]; then WAS_ACTIVE=1; systemctl --user stop ${service}; fi`,
		'/usr/bin/node "$stage/new/cloud-server/resident/install.cjs" "$stage/new"',
		'echo "OC_WAS_ACTIVE=$WAS_ACTIVE"'
	].join('\n');

	return [
		`PART_FILE=${quote(uploadedPartPath)}`,
		'chmod 644 "$PART_FILE" 2>/dev/null || true',
		`OUT_ASM="$(run_as_resident /bin/sh -c ${quote(innerUserScript)} -- "$PART_FILE" ${quote(base)} ${quote(project)} ${quote(origin)})"`,
		'printf "%s\\n" "$OUT_ASM"',
		'rm -f "$PART_FILE" 2>/dev/null || true',
		'if [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; then',
		'  if [ -f "$R_HOME/allde-resident/chrome-sandbox" ]; then',
		'    $SUDO chown root:root "$R_HOME/allde-resident/chrome-sandbox" && $SUDO chmod 4755 "$R_HOME/allde-resident/chrome-sandbox" || true',
		'  fi',
		'  if [ -d /etc/apparmor.d ] && command -v apparmor_parser >/dev/null 2>&1; then',
		'    $SUDO tee /etc/apparmor.d/allde-resident >/dev/null <<\'EOF_AA\' || true',
		'abi <abi/4.0>,',
		'include <tunables/global>',
		'profile allde-resident /home/*/allde-resident/allde flags=(unconfined) {',
		'  userns,',
		'}',
		'EOF_AA',
		'    $SUDO apparmor_parser -r /etc/apparmor.d/allde-resident >/dev/null 2>&1 || true',
		'  fi',
		'fi',
		`case "$OUT_ASM" in *OC_WAS_ACTIVE=1*) run_as_resident systemctl --user start ${service} || true ;; esac`,
		'echo "OC_RESIDENT_INSTALL_OK R_USER=$R_USER R_HOME=$R_HOME"'
	].join('\n');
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
		throw Error('请先在「服务器」页填写并保存有效的 Linux 云服务器 IP、SSH 用户名与密码/密钥（支持 root 一键自动创建隔离账号）');
	}
	return { profile: p, parsed };
}

async function queryExistingResidentConfig(sshCfg, password) {
	const script = [
		buildResidentUserEnvSetup({ ensureDeps: false }),
		'if run_as_resident test -f "$R_HOME/.allde-resident/host.json"; then',
		'  run_as_resident /usr/bin/node -e \'const c=JSON.parse(require("fs").readFileSync(process.env.HOME+"/.allde-resident/host.json","utf8")); console.log("OC_RES_CFG="+JSON.stringify({folder:c.folder||"",origin:c.origin||"",port:c.port||17891,user:process.env.USER||""}))\' 2>/dev/null || true',
		'else',
		'  echo "OC_RES_NONE R_USER=$R_USER R_HOME=$R_HOME"',
		'fi'
	].join('\n');
	try {
		const r = await runSshCommand(sshCfg, password, script, { timeoutMs: 25000, retries: 2 });
		const m = /OC_RES_CFG=(\{[^\r\n]+\})/.exec(r.stdout);
		if (m) return JSON.parse(m[1]);
		const nm = /OC_RES_NONE R_USER=(\S+) R_HOME=(\S+)/.exec(r.stdout);
		if (nm) return { user: nm[1], defaultFolder: `${nm[2]}/workspace`, port: 17891 };
	} catch {}
	return null;
}

async function manage(v, store, id, action, { resolveFastestNodeCfg = null } = {}) {
	const root = path.resolve(v.env.appRoot, '../..');
	if (busy.has(id)) throw Error('当前节点正在处理，请稍后重试');
	busy.add(id);
	try {
		if (action === 'residentKit') {
			const platform = await v.window.showQuickPick(['windows', 'linux'], { title: '选择目标平台' });
			if (!platform) return '未导出';
			const [dir] = (await v.window.showOpenDialog({
				title: '选择父目录（将新建 AllDe-' + platform + '）',
				canSelectFolders: true,
				canSelectFiles: false,
				canSelectMany: false
			})) || [];
			if (!dir) return '未导出';
			if (dir.scheme !== 'file') throw Error('请选择本地目录');
			const dest = path.join(dir.fsPath, 'AllDe-' + platform);
			await exportKit(root, platform, dest);
			return '已导出：' + dest;
		}

		const { profile: p, parsed } = validateResidentProfile(store, id);
		const isRootLogin = parsed.user === 'root';
		const targetAccountLabel = isRootLogin ? 'allde（由 root 自动创建并隔离）' : parsed.user;
		const label = `${parsed.user}@${parsed.host}:${parsed.port || 22}`;
		const preferCn = isCnMirrorPreferred(p);

		const askDir = async (prompt, value) => v.window.showInputBox({
			title: label,
			prompt,
			value,
			ignoreFocusOut: true,
			validateInput: (x) => (/^\/[^\x00-\x1f]*$/.test(String(x || '').trim()) && String(x || '').trim().length > 1 ? undefined : '请输入服务器 Linux 绝对目录路径（以 / 开头）')
		});

		let base = '/opt/allde-linux-base';
		let project = '';
		let origin = '';

		if (action === 'residentDeploy') {
			const defaultProj = isRootLogin ? '/home/allde/workspace' : `/home/${parsed.user}/workspace`;
			base = await askDir('Linux 桌面基础目录（若服务器尚不存在，将自动下载匹配的 1.136.1 官方 Linux 基础包）', '/opt/allde-linux-base');
			if (!base) return '已取消';
			base = base.trim();

			project = await askDir('常驻工作台打开的服务器项目目录（不存在将自动创建；更新时保持原目录）', defaultProj);
			if (!project) return '已取消';
			project = project.trim();

			const site = await v.window.showInputBox({
				title: label,
				prompt: '手机和电脑共用的独立 HTTPS 域名（可选）。留空则默认使用本机 SSH 加密隧道一键打开。',
				value: '',
				placeHolder: 'https://ide.example.com（可留空直接回车）',
				ignoreFocusOut: true,
				validateInput: (value) => {
					if (!value.trim()) return;
					try {
						const url = new URL(value.trim());
						if (url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) return;
					} catch {}
					return '请填写专用 HTTPS 站点根地址（如 https://ide.example.com），或留空使用 SSH 隧道';
				}
			});
			if (site === undefined) return '已取消';
			if (site.trim()) origin = new URL(site.trim()).origin;
		}

		const verb = action === 'residentStatus' ? '检查状态' : action === 'residentEnable' ? '启用常驻' : '部署或更新';
		const detail = project
			? `运行账号：${targetAccountLabel}\n程序目录：~/allde-resident\n项目目录：${project}\n若缺少 Node 22.14+、Xvfb 或 1.136.1 基础运行时将自动补齐，不会强行中断正在运行的任务。`
			: action === 'residentEnable'
				? `为账号 ${targetAccountLabel} 注册并启动 systemd 常驻守护服务（Xvfb 虚拟显示 + 自动开启 linger 离线保活）。`
				: `通过 SSH 查询服务器常驻工作台（账号 ${targetAccountLabel}）就绪状态。`;
		const siteNote = project && origin ? `\n反代域名：${origin}（需在服务器将 /web/ 反代至 127.0.0.1:17891）。` : '';
		if ((await v.window.showWarningMessage(`${verb} · ${label}`, { modal: true, detail: detail + siteNote }, verb)) !== verb) {
			return '已取消';
		}

		const latest = store.getProfile(id);
		if (!latest || latest.sshHost !== p.sshHost || latest.sshUser !== p.sshUser) {
			throw Error('SSH 连接配置已变化，请重新操作');
		}

		const password = await store.getSshPassword(id);
		const baseCfg = { ...p, sshHost: parsed.host, sshUser: parsed.user, sshPort: parsed.port || 22 };
		const sshCfg = typeof resolveFastestNodeCfg === 'function'
			? await resolveFastestNodeCfg(baseCfg)
			: baseCfg;

		const ssh = (cmd, timeoutMs = 600000, marker = '') =>
			runSshCommand(sshCfg, password, cmd, { timeoutMs, retries: 3, successMarker: marker });

		if (action === 'residentStatus') {
			const statusScript = [
				buildResidentUserEnvSetup({ ensureDeps: false }),
				`run_as_resident /usr/bin/node "$R_HOME/${host}" status`,
				'echo "OC_RESIDENT_STATUS_OK R_USER=$R_USER"'
			].join('\n');
			const r = await ssh(statusScript, 45000, 'OC_RESIDENT_STATUS_OK');
			const um = /R_USER=(\S+)/.exec(r.stdout);
			return `${label}（账号 ${um ? um[1] : targetAccountLabel}）· 常驻工作台已在线就绪！点击下方「打开工作台」即可连接。`;
		}

		if (action === 'residentEnable') {
			const enableScript = [
				buildResidentUserEnvSetup({ ensureDeps: true, preferCn }),
				`run_as_resident /bin/sh -c ${quote([
					'set -eu',
					'cd "$HOME"',
					`test -f ${host} || { echo "尚未部署常驻工作台，请先点击上方「SSH 部署 / 更新」" >&2; exit 4; }`,
					'mkdir -p .config/systemd/user',
					`src=allde-resident/cloud-server/resident/${service}`,
					`if test -L ${unit}; then exit 5; elif test -e ${unit}; then cmp -s "$src" ${unit} || cp -f "$src" ${unit}; else (set -C; cat "$src" >${unit}); fi`,
					'systemctl --user daemon-reload',
					`systemctl --user enable --now ${service}`,
					`for _i in 1 2 3 4 5 6 7 8 9 10 11 12; do if /usr/bin/node ${host} status >/dev/null 2>&1; then echo "OC_READY_NOW=1"; break; fi; sleep 1.5; done`
				].join('\n'))}`,
				'echo "OC_RESIDENT_ENABLED R_USER=$R_USER"'
			].join('\n');
			const r = await v.window.withProgress(
				{ location: v.ProgressLocation.Notification, title: 'AllDe：正在启用服务器常驻工作台...', cancellable: false },
				async () => await ssh(enableScript, 180000, 'OC_RESIDENT_ENABLED')
			);
			const readyNow = r.stdout.includes('OC_READY_NOW=1');
			return readyNow
				? '常驻工作台 systemd 服务已启动并就绪（离线保活已开启）！现在点击下方「打开工作台」即可连接。'
				: '常驻工作台 systemd 服务已启动（首次初始化约需 10–15 秒），稍后可点「检查状态」或「打开工作台」。';
		}

		// residentDeploy: full automated preflight + resumable kit upload + non-root assembly
		return await v.window.withProgress(
			{ location: v.ProgressLocation.Notification, title: `AllDe：正在部署常驻工作台到 ${parsed.host}...`, cancellable: false },
			async (progress) => {
				progress.report({ message: '[1/3] 正在准备服务器隔离账号、Node 22.14+、Xvfb 与 Linux 桌面运行库（首次约需 1–2 分钟）...' });
				const preRes = await ssh(
					buildResidentUserEnvSetup({ ensureDeps: true, preferCn }) + buildProvisionBaseAndProjectScript(base, project, preferCn),
					600000,
					'OC_RESIDENT_PREFLIGHT_OK'
				);
				const hm = /OC_RESIDENT_PREFLIGHT_OK R_USER=(\S+) R_HOME=(\S+)(?: HAS_REA=(\d))?/.exec(preRes.stdout);
				const remoteUser = hm ? hm[1] : (isRootLogin ? 'allde' : parsed.user);
				const hasRemoteRea = Boolean(hm && hm[3] === '1');

				progress.report({ message: '[2/3] 正在打包精简 Linux 常驻套件并校验 SHA-256...' });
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

					progress.report({ message: `[2/3] 正在通过自适应断点续传上传常驻套件 (${(archiveStat.size / 1048576).toFixed(1)} MB)...` });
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
						onProgress: (line) => progress.report({ message: line.trim() })
					});

					progress.report({ message: `[3/3] 正在账号 ${remoteUser} 下校验并原子组装 ~/allde-resident...` });
					await ssh(
						buildResidentUserEnvSetup({ ensureDeps: false }) +
							buildAssembleAndInstallScript({
								base,
								project,
								digest,
								origin,
								uploadedPartPath: `${remoteTmpDir}/${partName}`
							}),
						300000,
						'OC_RESIDENT_INSTALL_OK'
					);

					return `已成功部署到 ${label}（隔离运行账号：${remoteUser}，目录：~/allde-resident，项目：${project}）。请点击下方「启用常驻」启动后台常驻服务，随后点「打开工作台」即可连接！`;
				} finally {
					await fs.rm(tmp, { recursive: true, force: true, maxRetries: 3 });
				}
			}
		);
	} finally {
		busy.delete(id);
	}
}

/**
 * Automatically establishes local SSH port-forward (`127.0.0.1:<localPort> -> 127.0.0.1:<remotePort>`)
 * when opening `http://127.0.0.1:<localPort>` and copies `~/.allde-resident/web.key` to clipboard
 * so headless VPS users can immediately paste & log in without manual SSH commands.
 */
async function prepareResidentLocalAccess(v, store, id, originUrl, { resolveFastestNodeCfg = null } = {}) {
	const u = new URL(originUrl);
	const p = store.getProfile(id);
	if (!p || p.transport !== 'ssh-tunnel' || isPlaceholderHost(p.sshHost)) return '';
	const parsed = parseSshEndpointInput(p.sshHost, p.sshUser || 'root', p.sshPort || 22);
	const password = await store.getSshPassword(id);
	const baseCfg = { ...p, sshHost: parsed.host, sshUser: parsed.user, sshPort: parsed.port || 22 };
	const sshCfg = typeof resolveFastestNodeCfg === 'function' ? await resolveFastestNodeCfg(baseCfg) : baseCfg;

	// Read remote port & web.key from ~/.allde-resident
	let remotePort = Number(u.port) || 17891;
	let webKey = '';
	try {
		const readKeyScript = [
			buildResidentUserEnvSetup({ ensureDeps: false }),
			'run_as_resident /usr/bin/node -e \'const fs=require("fs"),h=process.env.HOME+"/.allde-resident"; const c=JSON.parse(fs.readFileSync(h+"/host.json","utf8")); const k=fs.readFileSync(h+"/web.key","utf8").trim(); console.log("OC_RES_OPEN PORT="+(c.port||17891)+" KEY="+k);\''
		].join('\n');
		const r = await runSshCommand(sshCfg, password, readKeyScript, { timeoutMs: 25000, retries: 2, successMarker: 'OC_RES_OPEN ' });
		const m = /OC_RES_OPEN PORT=(\d+) KEY=([a-f0-9]{48})/.exec(r.stdout);
		if (m) {
			remotePort = Number(m[1]) || remotePort;
			webKey = m[2];
		}
	} catch {}

	if (u.protocol === 'http:' && u.hostname === '127.0.0.1') {
		const localPort = Number(u.port) || 17891;
		const targetKey = `${parsed.user}@${parsed.host}:${parsed.port || 22}:${localPort}:${remotePort}`;
		if (residentTunnel && residentTunnel.key !== targetKey) {
			residentTunnel.stop();
			residentTunnel = null;
		}
		if (!(await checkPortListening(localPort))) {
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
			const deadline = Date.now() + 20000;
			let opened = false;
			while (Date.now() < deadline && child.exitCode === null) {
				if (await checkPortListening(localPort)) { opened = true; break; }
				await new Promise((r) => setTimeout(r, 150));
			}
			if (askpass) askpass.cleanup();
			if (!opened) {
				stop();
				throw Error(`无法建立本机 127.0.0.1:${localPort} 到常驻工作台的 SSH 转发隧道，请确认已点击「启用常驻」`);
			}
		}
	}

	if (webKey) {
		await v.env.clipboard.writeText(webKey);
		return '已自动建立 SSH 加密转发并将 48 位常驻访问口令复制到剪贴板，请在打开的浏览器页面直接粘贴登录！';
	}
	return '已请求浏览器打开常驻工作台，请输入服务器 ~/.allde-resident/web.key 口令登录';
}

function stopResidentTunnel() {
	if (residentTunnel) {
		residentTunnel.stop();
		residentTunnel = null;
	}
}

module.exports = {
	manage,
	prepareResidentLocalAccess,
	stopResidentTunnel,
	buildResidentUserEnvSetup,
	buildProvisionBaseAndProjectScript,
	buildAssembleAndInstallScript
};
