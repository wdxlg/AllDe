'use strict';
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const fssync = require('node:fs');
const net = require('node:net');
const http = require('node:http');
const zlib = require('node:zlib');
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

function formatHostForUrl(rawHost) {
	const h = String(rawHost || '').trim().replace(/^\[|\]$/g, '');
	return h.includes(':') ? `[${h}]` : h;
}

function isPubliclyRoutableHost(rawHost) {
	const h = String(rawHost || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
	if (!h || h === 'localhost' || h === '0.0.0.0' || h === '::1' || h === '127.0.0.1' || h.startsWith('127.')) return false;
	return true;
}

function probeResidentHttpReady(host, port, timeoutMs = 2500) {
	return new Promise((resolve) => {
		const fmt = formatHostForUrl(host);
		const req = http.get({
			host: String(host || '').replace(/^\[|\]$/g, ''),
			port,
			path: '/ready',
			headers: { Host: `${fmt}:${port}` },
			timeout: timeoutMs,
			agent: false
		}, (res) => {
			let body = '';
			res.on('data', (c) => { if (body.length < 512) body += c.toString('utf8'); });
			res.on('end', () => resolve(res.statusCode === 200 && body.trim() === 'allde-resident-v1'));
		});
		req.on('timeout', () => { req.destroy(); resolve(false); });
		req.on('error', () => resolve(false));
	});
}

function probeLocalResidentHttpReady(port, timeoutMs = 2500) {
	return probeResidentHttpReady('127.0.0.1', port, timeoutMs);
}

function buildOpenResidentPortFirewallSnippet(port = 17891) {
	const p = Math.max(1024, Math.min(65535, Number(port) || 17891));
	return [
		'if [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; then',
		'  if command -v ufw >/dev/null 2>&1 && $SUDO ufw status 2>/dev/null | grep -q "Status: active"; then',
		`    $SUDO ufw allow ${p}/tcp >/dev/null 2>&1 || true`,
		'  fi',
		'  if command -v firewall-cmd >/dev/null 2>&1 && $SUDO firewall-cmd --state >/dev/null 2>&1; then',
		`    $SUDO firewall-cmd --add-port=${p}/tcp --permanent >/dev/null 2>&1 || true`,
		'    $SUDO firewall-cmd --reload >/dev/null 2>&1 || true',
		'  fi',
		'fi'
	].join('\n');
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
		'run_as_resident /usr/bin/node -e \'const fs=require("fs"),path=require("path"),crypto=require("crypto"),zlib=require("zlib"),root=process.env.HOME+"/allde-resident"; if(!fs.existsSync(root+"/resident-kit.json"))process.exit(0); const map={}; function walk(rel){const full=path.join(root,rel); let st; try{st=fs.lstatSync(full);}catch{return;} if(st.isSymbolicLink())return; if(st.isDirectory()){for(const e of fs.readdirSync(full))walk(rel?rel+"/"+e:e);}else if(st.isFile()){map[rel]=crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");}} for(const p of ["resident-kit.json","cloud-server/resident","web-shim/lib/data-root.cjs","resources/app/product.json","resources/app/package.json","resources/app/out","resources/app/extensions/allde","resources/app/extensions/allde-cloud"])walk(p); console.log("OC_RES_MANIFEST_GZ="+zlib.gzipSync(Buffer.from(JSON.stringify(map))).toString("base64"));\' 2>/dev/null || true',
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
		'/usr/bin/node -e \'const fs=require("fs"),h=process.env.HOME+"/.allde-resident"; const c=JSON.parse(fs.readFileSync(h+"/host.json","utf8")); const k=fs.readFileSync(h+"/web.key","utf8").trim(); console.log("OC_RES_LIVE="+JSON.stringify({port:c.port||17891,folder:c.folder||"",origin:c.origin||"",publicHost:c.publicHost||"",key:k,user:process.env.USER||""}));\'',
		'EOF_START_RES',
		')',
		'run_as_resident /bin/sh -c "$START_USER_SH"'
	].join('\n');
}

function buildAssembleAndInstallScript({ base, project, digest, origin, publicHost = '', uploadedPartPath, isDelta = false, skipKitInstall = false, autoStart = true }) {
	const innerUserScript = skipKitInstall
		? [
			'set -eu',
			'umask 077',
			'cd "$HOME"',
			`if systemctl --user is-active ${service} >/dev/null 2>&1; then systemctl --user stop ${service} || true; fi`,
			'pkill -u "$(id -u)" -f "cloud-server/resident/host.cjs" 2>/dev/null || true',
			'sleep 0.3',
			'if test -e "$HOME/.allde-resident/host.json"; then',
			'  /usr/bin/node -e \'const fs=require("fs"),p=".allde-resident/host.json"; const c=JSON.parse(fs.readFileSync(p,"utf8")); const nf=fs.realpathSync(process.argv[1]); const no=process.argv[2]||""; const np=process.argv[3]||""; c.folder=nf; if(no)c.origin=no; if(np){c.publicHost=np;c.publicAccess=true;} fs.writeFileSync(p,JSON.stringify(c,null,2)+"\\n",{mode:0o600});\' "$3" "$4" "$5"',
			'else',
			'  /usr/bin/node "$HOME/allde-resident/cloud-server/resident/host.cjs" init "$3" 17891 "$4" "$5"',
			'fi'
		].join('\n')
		: [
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
			...(isDelta
				? [
					'cp -al "$HOME/allde-resident" "$stage/new"',
					'tar --no-same-owner --unlink-first -xzf "$stage/kit.tgz" -C "$stage/new"',
					'/usr/bin/node -e \'const fs=require("fs"),path=require("path"),d=process.argv[1],mf=path.join(d,"_oc_delta.json"); if(fs.existsSync(mf)){const m=JSON.parse(fs.readFileSync(mf,"utf8")); for(const rel of (m.deleted||[])){if(!rel||rel.includes(".."))continue; try{fs.rmSync(path.join(d,rel),{force:true});}catch{}} fs.rmSync(mf,{force:true});}\' "$stage/new"'
				]
				: [
					'mkdir "$stage/source"',
					'tar --no-same-owner -xzf "$stage/kit.tgz" -C "$stage/source"',
					'if [ ! -d "$stage/source/resources/app/extensions/allde/defaults/rea-backend" ] && [ -d /opt/allde-cloud/extensions/allde/defaults/rea-backend ]; then',
					'  mkdir -p "$stage/source/resources/app/extensions/allde/defaults"',
					'  cp -R /opt/allde-cloud/extensions/allde/defaults/rea-backend "$stage/source/resources/app/extensions/allde/defaults/rea-backend"',
					'fi',
					'/usr/bin/node "$stage/source/cloud-server/resident/assemble-linux.cjs" "$2" "$stage/new"'
				]),
			'test -x "$stage/new/allde" && test -s "$stage/new/cloud-server/resident/host.cjs" || exit 4',
			'target="$HOME/allde-resident"',
			'if test -L "$target" || { test -e "$target" && ! test -f "$target/resident-kit.json"; }; then echo "目标并非受管部署目录" >&2; exit 5; fi',
			`if systemctl --user is-active ${service} >/dev/null 2>&1; then systemctl --user stop ${service} || true; fi`,
			'pkill -u "$(id -u)" -f "cloud-server/resident/host.cjs" 2>/dev/null || true',
			'sleep 0.5',
			'if test -e "$HOME/.allde-resident/host.json"; then',
			'  /usr/bin/node -e \'const fs=require("fs"),p=".allde-resident/host.json"; const c=JSON.parse(fs.readFileSync(p,"utf8")); const nf=fs.realpathSync(process.argv[1]); const no=process.argv[2]||""; const np=process.argv[3]||""; c.folder=nf; c.origin=no; if(np){c.publicHost=np;c.publicAccess=true;} fs.writeFileSync(p,JSON.stringify(c,null,2)+"\\n",{mode:0o600});\' "$3" "$4" "$5"',
			'else',
			'  /usr/bin/node "$stage/new/cloud-server/resident/host.cjs" init "$3" 17891 "$4" "$5"',
			'fi',
			'/usr/bin/node "$stage/new/cloud-server/resident/install.cjs" "$stage/new"'
		].join('\n');

	const steps = [
		...(skipKitInstall
			? [`run_as_resident /bin/sh -c ${quote(innerUserScript)} -- "" ${quote(base)} ${quote(project)} ${quote(origin)} ${quote(publicHost)}`]
			: [
				`PART_FILE=${quote(uploadedPartPath)}`,
				'chmod 644 "$PART_FILE" 2>/dev/null || true',
				`run_as_resident /bin/sh -c ${quote(innerUserScript)} -- "$PART_FILE" ${quote(base)} ${quote(project)} ${quote(origin)} ${quote(publicHost)}`,
				'rm -f "$PART_FILE" 2>/dev/null || true'
			]),
		'if [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; then',
		'  if [ -f "$R_HOME/allde-resident/chrome-sandbox" ]; then',
		'    $SUDO chown root:root "$R_HOME/allde-resident/chrome-sandbox" && $SUDO chmod 4755 "$R_HOME/allde-resident/chrome-sandbox" || true',
		'  fi',
		'fi',
		buildOpenResidentPortFirewallSnippet(17891)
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
		'run_as_resident /usr/bin/node -e \'const fs=require("fs"),http=require("http"),home=process.env.HOME; const installed=fs.existsSync(home+"/allde-resident/cloud-server/resident/host.cjs"); let cfg={port:17891,folder:home+"/workspace",origin:"",publicHost:""}; try{cfg=Object.assign(cfg,JSON.parse(fs.readFileSync(home+"/.allde-resident/host.json","utf8")));}catch{} let key=""; try{key=fs.readFileSync(home+"/.allde-resident/web.key","utf8").trim();}catch{} if(!installed){console.log("OC_RES_SNAP="+JSON.stringify({installed:false,running:false,account:process.env.USER||"",folder:cfg.folder,origin:cfg.origin,publicHost:cfg.publicHost||"",port:cfg.port,hasKey:false}));process.exit(0);} const req=http.get({host:"127.0.0.1",port:cfg.port||17891,path:"/ready",timeout:2200},res=>{let b="";res.on("data",c=>b+=c);res.on("end",()=>{console.log("OC_RES_SNAP="+JSON.stringify({installed:true,running:res.statusCode===200&&b.trim()==="allde-resident-v1",account:process.env.USER||"",folder:cfg.folder,origin:cfg.origin,publicHost:cfg.publicHost||"",port:cfg.port||17891,hasKey:/^[a-f0-9]{48}$/.test(key)}));});}); req.on("timeout",()=>req.destroy(new Error("timeout"))); req.on("error",()=>{console.log("OC_RES_SNAP="+JSON.stringify({installed:true,running:false,account:process.env.USER||"",folder:cfg.folder,origin:cfg.origin,publicHost:cfg.publicHost||"",port:cfg.port||17891,hasKey:/^[a-f0-9]{48}$/.test(key)}));});\''
	].join('\n');
	const r = await runSshCommand(sshCfg, password, script, { timeoutMs: 30000, retries: 2, successMarker: 'OC_RES_SNAP=' });
	const m = /OC_RES_SNAP=(\{[^\r\n]+\})/.exec(r.stdout);
	if (!m) throw Error('未能解析常驻工作台状态');
	const snap = JSON.parse(m[1]);
	const pubUrl = snap.origin
		? `${snap.origin}/web/?lite=1`
		: isPubliclyRoutableHost(parsed.host)
			? `http://${formatHostForUrl(parsed.host)}:${snap.port || 17891}/web/?lite=1`
			: `http://127.0.0.1:${snap.port || 17891}/web/?lite=1`;
	return { ...snap, webUrl: pubUrl };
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

		const publicHost = isPubliclyRoutableHost(parsed.host) ? parsed.host : '';
		const makeWebUrl = (port = 17891, extOrigin = '') => {
			if (extOrigin) return `${extOrigin}/web/?lite=1`;
			if (publicHost) return `http://${formatHostForUrl(publicHost)}:${port}/web/?lite=1`;
			return `http://127.0.0.1:${port}/web/?lite=1`;
		};

		let effectiveAction = action;
		if (effectiveAction === 'residentToggle') {
			const cur = await queryResidentStatus(v, store, id, { resolveFastestNodeCfg });
			if (cur.running) effectiveAction = 'residentStop';
			else if (!cur.installed) effectiveAction = 'residentDeploy';
			else effectiveAction = 'residentEnable';
		}

		if (effectiveAction === 'residentStatus') {
			const snap = await queryResidentStatus(v, store, id, { resolveFastestNodeCfg });
			const stateTxt = snap.running ? `运行中（${snap.webUrl}）` : snap.installed ? '已关闭（点「启动」即可开启）' : '尚未配置';
			return { ...snap, summary: `状态：${stateTxt} · 账号：${snap.account || (isRootLogin ? 'allde' : parsed.user)} · 目录：${snap.folder}` };
		}

		if (effectiveAction === 'residentCopyKey') {
			const keyRes = await ssh([
				buildResidentUserEnvSetup({ ensureDeps: false }),
				'run_as_resident /usr/bin/node -e \'const fs=require("fs"),f=process.env.HOME+"/.allde-resident/web.key"; if(!fs.existsSync(f)) throw Error("尚未生成访问口令，请先点击「一键配置」或「启动」"); console.log("OC_RES_KEY="+fs.readFileSync(f,"utf8").trim());\''
			].join('\n'), 25000, 'OC_RES_KEY=');
			const km = /OC_RES_KEY=([a-f0-9]{48})/.exec(keyRes.stdout);
			if (!km) throw Error('未能读取常驻访问口令');
			await v.env.clipboard.writeText(km[1]);
			return '已复制 48 位常驻访问口令到剪贴板';
		}

		if (effectiveAction === 'residentResetKey') {
			onLog('正在重置常驻工作台访问口令...');
			const resetRes = await ssh([
				buildResidentUserEnvSetup({ ensureDeps: false }),
				'run_as_resident /usr/bin/node -e \'const fs=require("fs"),crypto=require("crypto"),h=process.env.HOME+"/.allde-resident"; fs.mkdirSync(h,{recursive:true,mode:0o700}); fs.chmodSync(h,0o700); const f=h+"/web.key",t=f+".tmp."+process.pid,k=crypto.randomBytes(24).toString("hex"); fs.writeFileSync(t,k+"\\n",{mode:0o600}); fs.renameSync(t,f); fs.chmodSync(f,0o600); console.log("OC_RES_NEW_KEY="+k);\''
			].join('\n'), 25000, 'OC_RES_NEW_KEY=');
			const km = /OC_RES_NEW_KEY=([a-f0-9]{48})/.exec(resetRes.stdout);
			if (!km) throw Error('重置常驻访问口令失败');
			await v.env.clipboard.writeText(km[1]);
			const snap = await queryResidentStatus(v, store, id, { resolveFastestNodeCfg }).catch(() => ({
				installed: true,
				running: false,
				port: 17891,
				folder: String(projectDir || '').trim() || defaultProj,
				origin: String(httpsOrigin || '').trim(),
				account: isRootLogin ? 'allde' : parsed.user,
				webUrl: makeWebUrl(17891, String(httpsOrigin || '').trim())
			}));
			return {
				...snap,
				hasKey: true,
				summary: '已重置 48 位访问口令并复制到剪贴板（旧网页会话已自动失效）'
			};
		}

		if (effectiveAction === 'residentStop') {
			onLog('正在关闭服务器常驻工作台...');
			stopResidentTunnel();
			await ssh([
				buildResidentUserEnvSetup({ ensureDeps: false }),
				`run_as_resident /bin/sh -c ${quote(`systemctl --user stop ${service} 2>/dev/null || true; pkill -u "$(id -u)" -f "cloud-server/resident/host.cjs" 2>/dev/null || true`)}`,
				'echo "OC_RESIDENT_STOPPED=1"'
			].join('\n'), 30000, 'OC_RESIDENT_STOPPED=1');
			return {
				installed: true,
				running: false,
				port: 17891,
				folder: String(projectDir || '').trim() || defaultProj,
				origin: String(httpsOrigin || '').trim(),
				webUrl: makeWebUrl(17891, String(httpsOrigin || '').trim()),
				hasKey: true,
				summary: '常驻工作台已关闭'
			};
		}

		let shouldOpenBrowserAfterDeploy = false;
		if (effectiveAction === 'residentEnable' || effectiveAction === 'residentRestart' || effectiveAction === 'residentOpen') {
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

			// Probe whether server already has resident installed & whether extension.js has public-access listener support
			const probeInstallRes = await ssh([
				buildResidentUserEnvSetup({ ensureDeps: false }),
				'INST=0; PUB_READY=0',
				'if run_as_resident test -f "$R_HOME/allde-resident/cloud-server/resident/host.cjs"; then INST=1; fi',
				'if [ "$INST" = "1" ] && run_as_resident grep -q "常驻公网主机格式无效" "$R_HOME/allde-resident/resources/app/extensions/allde/dist/extension.js" 2>/dev/null; then PUB_READY=1; fi',
				'echo "OC_RES_CHECK INST=$INST PUB_READY=$PUB_READY"'
			].join('\n'), 30000, 'OC_RES_CHECK');
			const cm = /OC_RES_CHECK INST=(\d) PUB_READY=(\d)/.exec(probeInstallRes.stdout);
			const isInstalled = cm && cm[1] === '1';
			const hasPubListenerCode = cm && cm[2] === '1';

			if (!isInstalled) {
				onLog('检测到服务器尚未配置常驻工作台，正在自动执行一键配置并启动...');
				shouldOpenBrowserAfterDeploy = effectiveAction === 'residentOpen';
				effectiveAction = 'residentDeploy';
			} else {
				// If server has an older extension.js without public website listener, hot-sync just extension.js (~1.2 MB gzipped)
				const localExtJs = path.join(v.env.appRoot, 'extensions', 'allde', 'dist', 'extension.js');
				if (!hasPubListenerCode && fssync.existsSync(localExtJs)) {
					onLog('正在同步最新网页直连组件到服务器...');
					const tmpExt = await fs.mkdtemp(path.join(os.tmpdir(), 'allde-resext-'));
					try {
						const gzFile = path.join(tmpExt, 'ext.js.gz');
						await fs.writeFile(gzFile, zlib.gzipSync(await fs.readFile(localExtJs)));
						const gzStat = await fs.stat(gzFile);
						const gzSha = await sha256File(gzFile);
						const partName = `.allde-resext-${gzSha.slice(0, 12)}.gz.part`;
						const remoteTmpDir = '/tmp/allde-resident-upload';
						await transferArchiveWithReconnects({
							archivePath: gzFile,
							archiveSize: gzStat.size,
							archiveSha256: gzSha,
							partName,
							labelPrefix: '网页组件',
							cfg: sshCfg,
							password,
							targetKind: 'posix',
							remoteDir: remoteTmpDir,
							chunkBytes: 512 * 1024,
							onProgress: (l) => onLog(l.trim())
						});
						await ssh([
							buildResidentUserEnvSetup({ ensureDeps: false }),
							`chmod 644 ${quote(`${remoteTmpDir}/${partName}`)} 2>/dev/null || true`,
							`run_as_resident /bin/sh -c ${quote('gzip -dc "$1" > "$HOME/allde-resident/resources/app/extensions/allde/dist/extension.js.tmp" && mv -f "$HOME/allde-resident/resources/app/extensions/allde/dist/extension.js.tmp" "$HOME/allde-resident/resources/app/extensions/allde/dist/extension.js"')} -- ${quote(`${remoteTmpDir}/${partName}`)}`,
							`rm -f ${quote(`${remoteTmpDir}/${partName}`)} 2>/dev/null || true`,
							'echo "OC_RES_EXT_SYNCED=1"'
						].join('\n'), 60000, 'OC_RES_EXT_SYNCED=1');
					} finally {
						await fs.rm(tmpExt, { recursive: true, force: true }).catch(() => {});
					}
				}

				const { hostB64, serviceB64 } = loadBundledResidentRuntimeSources(v.env.appRoot);
				const desiredProj = String(projectDir || '').trim();
				onLog('正在启动服务器常驻工作台并开启网站直连...');
				const syncRuntimeSnippet = [
					...(desiredProj && /^\/[^\x00-\x1f]+$/.test(desiredProj)
						? [`run_as_resident mkdir -p ${quote(desiredProj)} 2>/dev/null || { $SUDO mkdir -p ${quote(desiredProj)} && $SUDO chown "$R_USER:$R_GID" ${quote(desiredProj)}; }`]
						: []),
					...(hostB64 ? [`run_as_resident /usr/bin/node -e 'require("fs").writeFileSync(process.env.HOME+"/allde-resident/cloud-server/resident/host.cjs", Buffer.from("${hostB64}","base64"))'`] : []),
					...(serviceB64 ? [`run_as_resident /usr/bin/node -e 'require("fs").writeFileSync(process.env.HOME+"/allde-resident/cloud-server/resident/${service}", Buffer.from("${serviceB64}","base64"))'`] : []),
					`run_as_resident /usr/bin/node -e 'const fs=require("fs"),p=process.env.HOME+"/.allde-resident/host.json"; if(fs.existsSync(p)){const c=JSON.parse(fs.readFileSync(p,"utf8")); const nf=process.argv[1]; const no=process.argv[2]; const np=process.argv[3]; if(nf&&fs.existsSync(nf))c.folder=fs.realpathSync(nf); if(no)c.origin=no; if(np){c.publicHost=np;c.publicAccess=true;} fs.writeFileSync(p,JSON.stringify(c,null,2)+"\\n",{mode:0o600});}' ${quote(desiredProj)} ${quote(desiredExternalOrigin)} ${quote(publicHost)}`,
					buildOpenResidentPortFirewallSnippet(17891),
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

				const port = live.port || 17891;
				const extOrigin = desiredExternalOrigin || live.origin || '';
				const directWebUrl = makeWebUrl(port, extOrigin);

				if (effectiveAction !== 'residentOpen') {
					return {
						installed: true,
						running: true,
						port,
						folder: live.folder,
						origin: extOrigin,
						webUrl: directWebUrl,
						account: live.user,
						hasKey: true,
						summary: `常驻工作台已启动！网站直连地址：${directWebUrl}（电脑关机后仍可直接访问，访问口令已复制到剪贴板）`
					};
				}

				let openUrl = directWebUrl;
				let fallbackNote = '';
				if (!extOrigin && publicHost) {
					const pubReachable = await probeResidentHttpReady(publicHost, port, 3200);
					if (pubReachable) {
						stopResidentTunnel();
					} else {
						onLog(`公网端口 ${port} 被云厂商安全组拦截，正在自动建立本机隧道打开页面...`);
						await openVerifiedLocalResidentTunnel({ sshCfg, password, localPort: port, remotePort: port });
						openUrl = `http://127.0.0.1:${port}/web/?lite=1`;
						fallbackNote = `（提示：在云厂商控制台安全组放行 TCP ${port} 后，电脑关机也可直连 ${directWebUrl}）`;
					}
				} else if (openUrl.startsWith('http://127.0.0.1:')) {
					await openVerifiedLocalResidentTunnel({ sshCfg, password, localPort: port, remotePort: port });
				}
				await v.env.openExternal(v.Uri.parse(openUrl));
				return {
					installed: true,
					running: true,
					port,
					folder: live.folder,
					origin: extOrigin,
					webUrl: directWebUrl,
					account: live.user,
					hasKey: true,
					summary: `已打开 ${openUrl}（访问口令已复制到剪贴板，直接粘贴登录）${fallbackNote}`
				};
			}
		}

		// residentDeploy: One-click Configure & Start (with smart incremental delta sync!)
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
				throw Error('独立 HTTPS 域名必须是纯 https:// 站点根地址，或留空直接使用服务器 IP 访问');
			}
			origin = u.origin;
		}
		const base = '/opt/allde-linux-base';

		return await v.window.withProgress(
			{ location: v.ProgressLocation.Notification, title: `正在一键配置常驻工作台 (${parsed.host})...`, cancellable: false },
			async (progress) => {
				const step = (msg) => {
					progress.report({ message: msg });
					onLog(msg);
				};
				step('[1/3] 正在检查隔离账号、Node 22.14+、Xvfb 与服务器已装版本...');
				const preRes = await ssh(
					buildResidentUserEnvSetup({ ensureDeps: true, preferCn }) + buildProvisionBaseAndProjectScript(base, project, preferCn),
					600000,
					'OC_RESIDENT_PREFLIGHT_OK'
				);
				const hm = /OC_RESIDENT_PREFLIGHT_OK R_USER=(\S+) R_HOME=(\S+)(?: HAS_REA=(\d))?/.exec(preRes.stdout);
				const remoteUser = hm ? hm[1] : (isRootLogin ? 'allde' : parsed.user);
				const hasRemoteRea = Boolean(hm && hm[3] === '1');
				let remoteManifest = null;
				const mm = /OC_RES_MANIFEST_GZ=([A-Za-z0-9+/=]+)/.exec(preRes.stdout);
				if (mm) {
					try { remoteManifest = JSON.parse(zlib.gunzipSync(Buffer.from(mm[1], 'base64')).toString('utf8')); } catch { remoteManifest = null; }
				}

				step('[2/3] 正在比对并打包常驻套件...');
				const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'allde-resident-'));
				try {
					const kit = path.join(tmp, 'kit');
					await exportKit(root, 'linux', kit, { omitRea: hasRemoteRea });

					// Compute local file hashes & diff against remoteManifest for instant incremental updates!
					let skipKitInstall = false;
					let isDelta = false;
					let archive = path.join(tmp, 'kit.tgz');
					const remoteTmpDir = '/tmp/allde-resident-upload';

					if (remoteManifest && typeof remoteManifest === 'object' && remoteManifest['resident-kit.json']) {
						const localFiles = [];
						const walkLocal = (rel) => {
							const full = path.join(kit, rel);
							if (!fssync.existsSync(full)) return;
							const st = fssync.lstatSync(full);
							if (st.isSymbolicLink()) return;
							if (st.isDirectory()) {
								for (const e of fssync.readdirSync(full)) walkLocal(rel ? `${rel}/${e}` : e);
							} else if (st.isFile()) {
								const sha = createHash('sha256').update(fssync.readFileSync(full)).digest('hex');
								localFiles.push({ rel, full, size: st.size, sha });
							}
						};
						walkLocal('');
						const changed = localFiles.filter((f) => remoteManifest[f.rel] !== f.sha);
						const localSet = new Set(localFiles.map((f) => f.rel));
						const deleted = Object.keys(remoteManifest).filter((k) => !localSet.has(k) && !k.startsWith('resources/app/extensions/allde/defaults/rea-backend/'));
						const changedBytes = changed.reduce((s, f) => s + f.size, 0);
						const totalBytes = localFiles.reduce((s, f) => s + f.size, 0);

						if (changed.length === 0 && deleted.length === 0) {
							skipKitInstall = true;
							step('[2/3] 服务器常驻套件已是最新版本，无需重复上传！');
						} else if (changedBytes < totalBytes * 0.75) {
							isDelta = true;
							const deltaDir = path.join(tmp, 'delta');
							await fs.mkdir(deltaDir, { recursive: true });
							for (const f of changed) {
								const dst = path.join(deltaDir, f.rel);
								await fs.mkdir(path.dirname(dst), { recursive: true });
								await fs.copyFile(f.full, dst);
							}
							// Ensure resident-kit.json is always included with a unique packageId when delta files changed
							const kitMetaPath = path.join(deltaDir, 'resident-kit.json');
							const origMeta = JSON.parse(await fs.readFile(path.join(kit, 'resident-kit.json'), 'utf8'));
							const deltaHash = createHash('sha256').update(changed.map((c) => `${c.rel}:${c.sha}`).join('\n') + '|' + deleted.join(',')).digest('hex').slice(0, 10);
							if (remoteManifest['resident-kit.json'] === createHash('sha256').update(await fs.readFile(path.join(kit, 'resident-kit.json'))).digest('hex')) {
								origMeta.packageId = `${origMeta.packageId}-${deltaHash}`;
							}
							await fs.writeFile(kitMetaPath, JSON.stringify(origMeta, null, 2));
							await fs.writeFile(path.join(deltaDir, '_oc_delta.json'), JSON.stringify({ deleted }));
							archive = path.join(tmp, 'delta.tgz');
							await exec(findTarBinary(), ['-czf', 'delta.tgz', '-C', 'delta', '.'], { cwd: tmp, windowsHide: true, timeout: 600000 });
						}
					}

					let digest = '';
					let partName = '';
					if (!skipKitInstall) {
						if (!isDelta) {
							await exec(findTarBinary(), ['-czf', 'kit.tgz', '-C', 'kit', '.'], { cwd: tmp, windowsHide: true, timeout: 600000 });
						}
						const archiveStat = await fs.stat(archive);
						digest = await sha256File(archive);
						partName = `.allde-resident-${isDelta ? 'delta' : 'kit'}-${digest.slice(0, 16)}.tgz.part`;
						step(`[2/3] 正在高速上传${isDelta ? '增量更新包' : '常驻套件'} (${(archiveStat.size / 1048576).toFixed(1)} MB)...`);
						await transferArchiveWithReconnects({
							archivePath: archive,
							archiveSize: archiveStat.size,
							archiveSha256: digest,
							partName,
							labelPrefix: isDelta ? '增量包' : '常驻套件',
							cfg: sshCfg,
							password,
							targetKind: 'posix',
							remoteDir: remoteTmpDir,
							chunkBytes: 1024 * 1024,
							onProgress: (line) => step(line.trim())
						});
					}

					step(`[3/3] 正在配置并启动常驻服务（账号 ${remoteUser}），开启公网网站直连...`);
					const instRes = await ssh(
						buildResidentUserEnvSetup({ ensureDeps: false }) +
							buildAssembleAndInstallScript({
								base,
								project,
								digest,
								origin,
								publicHost,
								uploadedPartPath: partName ? `${remoteTmpDir}/${partName}` : '',
								isDelta,
								skipKitInstall,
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
					const port = live.port || 17891;
					const extOrigin = origin || live.origin || '';
					const directWebUrl = makeWebUrl(port, extOrigin);

					if (shouldOpenBrowserAfterDeploy) {
						let openUrl = directWebUrl;
						if (!extOrigin && publicHost && !(await probeResidentHttpReady(publicHost, port, 3200))) {
							await openVerifiedLocalResidentTunnel({ sshCfg, password, localPort: port, remotePort: port });
							openUrl = `http://127.0.0.1:${port}/web/?lite=1`;
						} else if (openUrl.startsWith('http://127.0.0.1:')) {
							await openVerifiedLocalResidentTunnel({ sshCfg, password, localPort: port, remotePort: port });
						}
						await v.env.openExternal(v.Uri.parse(openUrl));
					}

					return {
						installed: true,
						running: true,
						port,
						folder: live.folder || project,
						origin: extOrigin,
						webUrl: directWebUrl,
						account: remoteUser,
						hasKey: true,
						summary: `一键配置完成，常驻工作台已启动！直连网站：${directWebUrl}（关闭电脑后依然可直接访问，口令已复制到剪贴板，点「打开」即可进入）`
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
