'use strict';

const crypto = require('node:crypto');
const { PROVIDER_GROUPS, SERVER_PRESETS } = require('./profiles.js');

/* Pure 16x16 1.3px-stroke monochrome vector icons (parity with AllDe work.css .wk-vi) */
const ICONS = {
	cloud: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 12.5h7.2a2.7 2.7 0 0 0 .45-5.36A3.95 3.95 0 0 0 4.4 6.25 2.7 2.7 0 0 0 4.5 12.5z"/></svg>',
	server: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="2.6" width="11.6" height="4.4" rx="1"/><rect x="2.2" y="9" width="11.6" height="4.4" rx="1"/><path d="M4.6 4.8h.01M4.6 11.2h.01"/></svg>',
	github: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 12.6c-2.4.7-2.4-1.2-3.4-1.5m6.8 3v-2.1c0-.6.2-1 .5-1.3 1.7-.2 3.4-.8 3.4-3.7 0-.8-.3-1.5-.8-2 .2-.6.2-1.3-.1-2 0 0-.7-.2-2.1.8a7.2 7.2 0 0 0-4.6 0C4.3 2.8 3.6 3 3.6 3c-.3.7-.3 1.4-.1 2-.5.5-.8 1.2-.8 2 0 2.9 1.7 3.5 3.4 3.7.3.3.5.7.5 1.3v2.1"/></svg>',
	play: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><polygon points="4.8,3.3 12.6,8 4.8,12.7"/></svg>',
	stop: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.8" y="3.8" width="8.4" height="8.4" rx="1.2"/></svg>',
	refresh: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.4-3.5M13 2.8v2.8h-2.8"/></svg>',
	plus: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>',
	trash: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 4.5h9.6M6 4.5V3h4v1.5M4.6 4.5l.6 8.8h5.6l.6-8.8"/></svg>',
	terminal: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.2" y="3" width="11.6" height="10" rx="1.2"/><path d="M4.8 6.2L7 8l-2.2 1.8M8.2 10h2.8"/></svg>',
	external: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.8h3.7v3.7M13.2 2.8L7.6 8.4M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3"/></svg>',
	sync: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M12.6 6.6a4.8 4.8 0 0 0-8.4-1.8M12.6 3.6v3h-3M3.4 9.4a4.8 4.8 0 0 0 8.4 1.8M3.4 12.4v-3h3"/></svg>',
	upload: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 11.5V3.5M4.8 6.7L8 3.5l3.2 3.2M3.2 13h9.6"/></svg>',
	download: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v8M4.8 8.3L8 11.5l3.2-3.2M3.2 13h9.6"/></svg>',
	key: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.6" cy="6.4" r="2.4"/><path d="M7.4 8.2L12.8 13.6M10.4 11.2l1.4-1.4"/></svg>',
	laptop: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.6" y="3.2" width="10.8" height="7.6" rx="1.2"/><path d="M1.4 12.6h13.2"/></svg>',
	log: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 4.2h9.6M3.2 8h6.8M3.2 11.8h8.4"/></svg>',
	bolt: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8.8 2L4 8.8h3.8L7.2 14 12 7.2H8.2z"/></svg>',
	shield: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2l4.8 1.9v3.7c0 3-2 5.1-4.8 6-2.8-.9-4.8-3-4.8-6V4.1z"/></svg>',
	layers: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5L2.5 5.4 8 8.3l5.5-2.9zm-5.5 5.6L8 11l5.5-2.9M2.5 10.6L8 13.5l5.5-2.9"/></svg>',
	close: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/></svg>'
};

function safeBootJson(v) {
	return JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, (ch) => ({ '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029' })[ch]);
}

function escapeAttr(s) {
	return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderPresetRowsHtml() {
	const visible = Object.values(SERVER_PRESETS).filter((p) => !p.hidden);
	return PROVIDER_GROUPS.map((grp) => {
		const items = visible.filter((p) => p.group === grp.id);
		const btns = items.map((p) =>
			`<button type="button" class="chip" data-preset="${escapeAttr(p.id)}" title="${escapeAttr(p.label)}">${escapeAttr(p.shortLabel)}</button>`
		).join('');
		return `<div class="preset-group-row"><span class="preset-group-k">${escapeAttr(grp.label)}</span><div class="preset-group-v">${btns}</div></div>`;
	}).join('\n');
}

function buildPanelHtml(nonce, initialState = null) {
	const presetMapJson = safeBootJson(SERVER_PRESETS);
	return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>云服务器</title>
<style>
${require('node:fs').readFileSync(require('node:path').join(__dirname, 'console.css'), 'utf8')}
</style>
</head>
<body>

<!-- Single-row 38px native AllDe toolbar -->
<div class="cw-toolbar" role="toolbar" aria-label="云服务器工具栏">
  <div class="cw-title">
    ${ICONS.cloud}
    <span class="cw-h1">云服务器</span>
    <span class="cw-mode-meta">
      <span id="topDot" class="dot accent"></span>
      <span id="topModeText">本地运行</span>
      <span id="topTarget" class="cw-top-target mono"></span>
    </span>
  </div>
  <span class="cw-divider"></span>
  <nav class="cw-tabs" role="tablist" aria-label="功能分区">
    <button class="tab active" role="tab" type="button" data-tab="servers" aria-selected="true" aria-current="page"><span>服务器</span><span id="cntServers" class="cw-count"></span></button>
    <button class="tab" role="tab" type="button" data-tab="sync" aria-selected="false"><span>同步与迁移</span></button>
    <button class="tab" role="tab" type="button" data-tab="resident" aria-selected="false"><span>常驻工作台</span></button>
  </nav>
  <span class="cw-spacer"></span>
  <button id="btnTopRefresh" class="icon-btn" type="button" title="刷新状态" aria-label="刷新状态">${ICONS.refresh}</button>
  <button id="btnToggle" type="button">${ICONS.play}<span>切换到云端</span></button>
</div>

<div class="cw-main">
  <!-- ======================================================================
       TAB 1: 服务器（统一管理自有云服务器 + GitHub 云端算力）
       ====================================================================== -->
  <div id="pane-servers" class="pane active" role="tabpanel">
    <div class="cw-master">
      <div class="cw-pane-head">
        <span class="cw-sec-label">我的云服务器</span>
        <span class="cw-spacer"></span>
        <button id="btnAddServer" class="sm ghost" type="button">${ICONS.plus}<span>新建</span></button>
      </div>

      <div class="cw-scroll">
        <div id="profileList" class="master-list">
          <div class="empty">暂无已保存的服务器，请在右侧选择厂商并一键部署</div>
        </div>

        <div class="master-group-head">
          <span class="cw-sec-label">GitHub 云端算力</span>
        </div>
        <div class="master-list">
          <div id="githubEntry" class="list-row clickable" tabindex="0" role="button" aria-current="false">
            <div class="list-main">
              <span id="ghEntryDot" class="dot"></span>
              <div class="list-text">
                <div class="list-title">GitHub 云主机</div>
                <div id="ghEntrySub" class="list-sub">Codespaces · Actions 代理</div>
              </div>
            </div>
            <div class="row">
              <span id="cntGithub" class="cw-count live hidden"></span>
              <span class="tag">GitHub</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Telemetry Dock: switches between selected Own Server vs GitHub -->
      <div id="serverTelemetry" class="cw-telemetry-dock" aria-label="当前节点运行状态">
        <div id="healthMeta" class="status-banner">未连接</div>
        <div class="telemetry">
          <div class="tel-cell"><div class="tel-k">平台 / 通道</div><div class="tel-v" id="mPlatform">-</div></div>
          <div class="tel-cell"><div class="tel-k">内存占用</div><div class="tel-v" id="mMem">-</div></div>
          <div class="tel-cell"><div class="tel-k">云端宿主</div><div class="tel-v" id="mVscode">-</div></div>
          <div class="tel-cell"><div class="tel-k">活跃隧道</div><div class="tel-v" id="mTunnels">-</div></div>
        </div>
      </div>

      <div id="githubTelemetry" class="cw-telemetry-dock hidden" aria-label="GitHub 云端算力状态">
        <div id="ghDockMeta" class="status-banner">等待检测 GitHub 状态</div>
        <div class="telemetry">
          <div class="tel-cell"><div class="tel-k">当前账号</div><div class="tel-v" id="ghTelUser">-</div></div>
          <div class="tel-cell"><div class="tel-k">运行中云机</div><div class="tel-v" id="ghTelRunning">0</div></div>
          <div class="tel-cell"><div class="tel-k">全部云机</div><div class="tel-v" id="ghTelTotal">0</div></div>
          <div class="tel-cell"><div class="tel-k">活跃任务</div><div class="tel-v" id="ghTelRuns">0</div></div>
        </div>
      </div>
    </div>

    <!-- Right Detail Mode A: Own Cloud Server Configuration & Deployment -->
    <div id="detailServer" class="cw-detail">
      <div class="cw-pane-head">
        <span class="cw-pane-title">${ICONS.server}<span id="detailTitle" class="ellipsis">连接与部署</span></span>
        <div class="seg" role="group" aria-label="连接方式">
          <button id="segSsh" class="active" type="button">SSH 一键托管</button>
          <button id="segDirect" type="button">URL 直连</button>
        </div>
        <span class="cw-spacer"></span>
        <div id="sshQuickActions" class="row">
          <button id="btnTestSsh" class="sm ghost" type="button">测试连接</button>
          <button id="btnRestartRemote" class="sm ghost" type="button">${ICONS.refresh}<span>重启</span></button>
          <button id="btnStopRemote" class="sm ghost" type="button">${ICONS.stop}<span>停止</span></button>
          <button id="btnLogsRemote" class="sm ghost" type="button">${ICONS.log}<span>日志</span></button>
        </div>
      </div>

      <div class="cw-pane-body">
        <div class="cw-form-max">
          <!-- Section 1: Provider & System Quick Setup -->
          <div class="cw-section">
            <div class="cw-section-head">
              <span class="cw-sec-label">选择云厂商与系统环境</span>
              <div id="osSwitchWrap" class="os-switch-row" role="group" aria-label="目标系统环境">
                <span class="os-label">系统：</span>
                <div class="seg os-seg">
                  <button type="button" data-os="auto" class="active">自动</button>
                  <button type="button" data-os="linux">Linux</button>
                  <button type="button" data-os="windows">Windows</button>
                  <button type="button" data-os="macos">macOS</button>
                </div>
              </div>
            </div>

            <div id="presetBar" class="preset-groups" role="group" aria-label="各大云厂商快捷预设">
              ${renderPresetRowsHtml()}
            </div>

            <div id="vendorTip" class="vendor-tip">选择上方云厂商或系统类型，将自动填充默认用户名、认证方式与目录；填写 IP 与密码/私钥即可一键部署。</div>

            <div id="winBootstrapCard" class="win-guide hidden">
              <div class="win-guide-title">Windows Server 首次接入引导（仅需 1 次，之后均在 AllDe 内一键管理）</div>
              <p class="win-guide-desc">新开机的 Windows 云服务器默认未启用 22 端口。先填好下方 IP 与密码，点「打开远程桌面并复制初始化命令」，进入桌面在 <strong>PowerShell（管理员）</strong> 粘贴回车（约 3 秒开启 OpenSSH 并设为自启），回来点「一键部署并连接」即可。</p>
              <div class="row">
                <button type="button" id="btnWinRdpBootstrap" class="sm">${ICONS.laptop}<span>打开远程桌面并复制初始化命令</span></button>
                <button type="button" id="btnCopyWinCmd" class="sm ghost"><span>仅复制初始化命令</span></button>
              </div>
              <details class="cw-details">
                <summary>查看初始化 PowerShell 命令（支持 Windows Server 2016–2025 中英文版）</summary>
                <div id="winBootstrapPreview" class="win-cmd"></div>
              </details>
            </div>
          </div>

          <!-- Section 2A: SSH Form -->
          <div id="formSsh" class="cw-section">
            <div class="cw-sec-label">连接地址与认证</div>

            <div class="grid2">
              <div class="field">
                <label for="profileName">节点名称</label>
                <input id="profileName" type="text" placeholder="例如 阿里云上海 / LightNode 台北 / 公司开发机">
              </div>
              <div class="field">
                <label for="sshTransport">连接通道</label>
                <allde-select id="sshTransport">
                  <option value="ssh-tunnel">内建 SSH 加密隧道（免开防火墙/免 HTTPS，推荐）</option>
                  <option value="direct">直连服务器 8760 端口（自动放行系统防火墙）</option>
                </allde-select>
              </div>
            </div>

            <div class="grid3">
              <div class="field">
                <label for="sshHost">IP 或域名</label>
                <input id="sshHost" type="text" placeholder="1.2.3.4 或直接粘贴 ssh user@host -p 22">
              </div>
              <div class="field">
                <label for="sshUser">SSH 用户</label>
                <input id="sshUser" type="text" value="root">
              </div>
              <div class="field">
                <label for="sshPort">端口</label>
                <input id="sshPort" type="number" value="22" min="1" max="65535">
              </div>
            </div>

            <div class="grid2">
              <div class="field">
                <label for="sshAuthType">认证方式</label>
                <allde-select id="sshAuthType">
                  <option value="password">SSH 密码（系统密钥库加密保存）</option>
                  <option value="key">SSH 私钥文件（.pem / id_ed25519 / id_rsa）</option>
                </allde-select>
              </div>
              <div class="field" id="passField">
                <label for="sshPassword">SSH 密码</label>
                <input id="sshPassword" type="password" placeholder="输入登录密码">
              </div>
              <div class="field hidden" id="keyField">
                <label for="sshKeyPath">私钥路径</label>
                <div class="input-row">
                  <input id="sshKeyPath" type="text" placeholder="C:\\Users\\...\\.ssh\\id_ed25519">
                  <button id="btnPickKey" type="button">浏览…</button>
                </div>
                <div id="detectedKeys" class="row detected-keys"></div>
              </div>
            </div>

            <div class="setting-line compact-line" id="nodeAccelBar">
              <div>
                <strong><span id="nodeAccelTitle">跨境节点自动择优</span></strong>
                <p id="nodeAccelDesc">自动同步节点池并选用最快线路，抖动自动切换。</p>
              </div>
              <div class="row">
                <button id="btnRetestFastNode" class="sm ghost hidden" type="button">${ICONS.refresh}<span>重新择优</span></button>
                <button id="btnImportNodes" class="sm" type="button">${ICONS.bolt}<span>导入/管理节点</span></button>
              </div>
            </div>

            <details class="cw-details cw-adv-details">
              <summary>高级选项（远端目录、服务端口、同步策略与自动升级）</summary>
              <div class="cw-details-body">
                <div class="grid3">
                  <div class="field">
                    <label for="remoteDir">远端安装目录</label>
                    <input id="remoteDir" type="text" value="/opt/allde-cloud">
                  </div>
                  <div class="field">
                    <label for="syncMode">默认同步策略</label>
                    <allde-select id="syncMode">
                      <option value="bidirectional">实时双向同步（推荐）</option>
                      <option value="pull-only">以云端为主</option>
                      <option value="manual">手动同步</option>
                    </allde-select>
                  </div>
                  <div class="field">
                    <label for="remotePort">服务端口</label>
                    <input id="remotePort" type="number" value="8760" min="1024" max="65530">
                  </div>
                </div>
                <div class="setting-line compact-line">
                  <div>
                    <strong>跟随本机桌面版自动升级</strong>
                    <p>切入此 SSH 节点前自动检查版本，节点空闲时将本机新版程序同步更新至云端。</p>
                    <code id="releasePair"></code>
                  </div>
                  <button type="button" id="followBuild" data-cloud-action="follow">开启</button>
                </div>
              </div>
            </details>
          </div>

          <!-- Section 2B: Direct URL + Token Form -->
          <div id="formDirect" class="cw-section hidden">
            <div class="cw-sec-label">直连端点配置（Docker / Nginx / Cloudflare Tunnel / Tailscale）</div>
            <div class="grid2">
              <div class="field">
                <label for="directProfileName">节点名称</label>
                <input id="directProfileName" type="text" placeholder="例如 Docker 云主机 / Cloudflare 隧道">
              </div>
              <div class="field">
                <label for="syncModeDirect">默认同步策略</label>
                <allde-select id="syncModeDirect">
                  <option value="bidirectional">实时双向同步（推荐）</option>
                  <option value="pull-only">以云端为主</option>
                  <option value="manual">手动同步</option>
                </allde-select>
              </div>
            </div>
            <div class="grid2">
              <div class="field">
                <label for="serverUrl">服务器地址</label>
                <input id="serverUrl" type="text" placeholder="https://cloud.example.com 或 http://1.2.3.4:8760">
              </div>
              <div class="field">
                <label for="token">连接令牌（Token）</label>
                <input id="token" type="password" placeholder="occ_...">
              </div>
            </div>
            <div class="field">
              <label class="check-row"><input id="allowInsecureTls" type="checkbox"><span>允许自签名 HTTPS 证书</span></label>
            </div>
          </div>

          <!-- Deploy / Remote Log -->
          <div id="deployLogWrap" class="cw-section hidden">
            <div class="cw-section-head">
              <span class="cw-sec-label">${ICONS.terminal}<span>部署与远端输出</span></span>
              <button id="btnClearDeployLog" class="sm ghost" type="button">清空</button>
            </div>
            <div id="deployLog" class="logbox"></div>
          </div>
        </div>
      </div>

      <div id="footSsh" class="cw-pane-foot">
        <button id="btnDeploy" class="primary" type="button">${ICONS.bolt}<span>一键部署并连接</span></button>
        <button id="btnSaveSsh" type="button">保存配置</button>
        <span class="cw-spacer"></span>
        <button id="btnClearHostKey" class="sm ghost" type="button" title="服务器重装系统后若提示主机指纹变化，点此一键清除旧指纹">重置主机指纹</button>
      </div>
      <div id="footDirect" class="cw-pane-foot hidden">
        <button id="btnSaveDirect" class="primary" type="button">保存直连配置</button>
        <button id="btnTestDirect" type="button">测试连接</button>
      </div>
    </div>

    <!-- Right Detail Mode B: GitHub Cloud Compute (Codespaces + Actions) -->
    <div id="detailGithub" class="cw-detail hidden">
      <div class="cw-pane-head subtle">
        <div class="gh-auth-text">
          ${ICONS.github}
          <span id="ghAuthStatus">正在检测 GitHub 登录状态...</span>
        </div>
        <span class="cw-spacer"></span>
        <div class="row">
          <button id="btnGhSignIn" class="sm primary" type="button">${ICONS.key}<span>登录 GitHub</span></button>
          <button id="btnGhToggleToken" class="sm ghost" type="button">Token 设置</button>
          <button id="btnGhRefresh" class="icon-btn sm" type="button" title="刷新 GitHub 状态" aria-label="刷新 GitHub 状态">${ICONS.refresh}</button>
        </div>
      </div>

      <div id="ghTokenBox" class="gh-token-drawer hidden">
        <div class="input-row">
          <input id="ghTokenInput" type="password" placeholder="粘贴 GitHub Personal Access Token（需勾选 codespace、repo、workflow 权限）">
          <button id="btnGhSaveToken" class="primary sm" type="button">保存 Token</button>
          <button id="btnGhClearToken" class="sm ghost" type="button">清除</button>
        </div>
      </div>

      <div class="cw-gh-split">
        <!-- Left: Codespaces -->
        <div class="cw-gh-col">
          <div class="cw-pane-head">
            <span class="cw-pane-title">${ICONS.cloud}<span>Codespaces 云端开发机</span></span>
            <span class="cw-spacer"></span>
            <button id="btnToggleCreateCs" class="sm" type="button">${ICONS.plus}<span>新建云机</span></button>
          </div>

          <div id="createCsBox" class="gh-inline-form hidden">
            <div class="grid3">
              <div class="field">
                <label for="csRepo">仓库（owner/repo）</label>
                <input id="csRepo" type="text" list="ghRepoList" placeholder="owner/repo">
                <datalist id="ghRepoList"></datalist>
              </div>
              <div class="field">
                <label for="csBranch">分支</label>
                <input id="csBranch" type="text" placeholder="默认分支">
              </div>
              <div class="field">
                <label for="csMachine">规格</label>
                <allde-select id="csMachine">
                  <option value="">自动（2 核免费）</option>
                  <option value="basicLinux32gb">2 核 · 8 GB</option>
                  <option value="standardLinux32gb">4 核 · 16 GB</option>
                </allde-select>
              </div>
            </div>
            <div class="row">
              <button id="btnCreateCs" class="primary sm" type="button">${ICONS.plus}<span>创建 Codespace</span></button>
              <button id="btnCancelCreateCs" class="sm ghost" type="button">取消</button>
            </div>
          </div>

          <div id="csError" class="gh-err-line hidden"></div>
          <div class="cw-scroll">
            <div id="csList" class="master-list">
              <div class="empty">登录后可一键创建、启停和连接 GitHub Codespaces 云端开发机（个人免费版每月 120 核时）</div>
            </div>
          </div>
        </div>

        <!-- Right: GitHub Actions Cloud Agent -->
        <div class="cw-gh-col">
          <div class="cw-pane-head">
            <span class="cw-pane-title">${ICONS.bolt}<span>Actions 离线云端代理</span></span>
            <span class="cw-spacer"></span>
            <button id="btnInstallWf" class="sm hidden" type="button">${ICONS.download}<span>安装工作流</span></button>
          </div>

          <div class="gh-inline-form">
            <div class="grid2">
              <div class="field">
                <label for="actRepo">目标仓库</label>
                <input id="actRepo" type="text" list="ghRepoList" placeholder="owner/repo">
              </div>
              <div class="field">
                <label for="actBranch">基准分支</label>
                <input id="actBranch" type="text" value="main" placeholder="main">
              </div>
            </div>
            <div class="field">
              <label for="actTask">离线任务描述（关机继续执行，完成后自动推分支并创建 Draft PR）</label>
              <div class="input-row">
                <input id="actTask" type="text" placeholder="例如：修复登录页样式并补齐单元测试">
                <button id="btnDispatchAct" class="primary" type="button">${ICONS.play}<span>派发任务</span></button>
              </div>
            </div>
            <div id="actHint" class="field-hint"></div>
          </div>

          <div class="cw-scroll">
            <div id="runsList" class="master-list">
              <div class="empty">暂无 Actions 离线代理运行记录</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- ======================================================================
       TAB 2: 同步与迁移（项目代码同步 + 本机 AllDe 环境同步 + 跨机加密备份）
       ====================================================================== -->
  <div id="pane-sync" class="pane pane-col" role="tabpanel">
    <div class="cw-pane-head">
      <span class="cw-pane-title">${ICONS.sync}<span>项目代码实时同步</span></span>
      <span id="syncMeta" class="muted tabular">待机</span>
      <span class="cw-spacer"></span>
      <div class="row">
        <button id="btnSyncNow" class="primary sm" type="button">${ICONS.sync}<span>立即同步</span></button>
        <button id="btnPushAll" class="sm" type="button">${ICONS.upload}<span>全部推送</span></button>
        <button id="btnPullAll" class="sm" type="button">${ICONS.download}<span>全部拉取</span></button>
      </div>
    </div>
    <div id="mappingInfo" class="sync-map-bar">当前工作区：-</div>

    <div class="sync-env-strip">
      <div class="sync-env-grid">
        <div class="sync-env-card">
          <div class="sync-env-head">
            <span class="cw-pane-title">${ICONS.layers}<span>本机 AllDe 环境同步</span></span>
            <div class="row">
              <button class="sm primary" type="button" data-cloud-action="envPush">${ICONS.upload}<span>推送到云端</span></button>
              <button class="sm ghost" type="button" data-cloud-action="envPull">${ICONS.download}<span>拉回本机</span></button>
            </div>
          </div>
          <p class="sync-env-desc">同步本机规则、人设、Skills 与模型配置到云端。</p>
          <code id="envSyncInfo" class="sync-env-code">云端环境：未连接</code>
        </div>

        <div class="sync-env-card">
          <div class="sync-env-head">
            <span class="cw-pane-title">${ICONS.shield}<span>跨机加密备份与恢复</span></span>
            <div class="row">
              <button class="sm" type="button" data-cloud-action="backup">加密备份</button>
              <button class="sm ghost" type="button" data-cloud-action="restore">从云端恢复</button>
            </div>
          </div>
          <p class="sync-env-desc">使用自定义口令（AES-256-GCM）加密备份全局对话与偏好设置。</p>
          <code id="vaultNodeHint" class="sync-env-code">目标节点：未选择</code>
        </div>
      </div>
      <div id="syncLedger" class="ledger" role="status" aria-live="polite"></div>
    </div>

    <div class="cw-pane-head subtle">
      <span class="cw-sec-label">实时同步记录</span>
      <span class="cw-spacer"></span>
      <span id="gitignoreBadge" class="tag">.gitignore 生效中</span>
    </div>
    <div id="syncLog" class="logbox fill"><div class="muted">暂无同步记录</div></div>
  </div>

  <!-- ======================================================================
       TAB 3: 常驻工作台（启动/关闭开关 + 一键配置 + 口令复制/重置/打开）
       ====================================================================== -->
  <div id="pane-resident" class="pane pane-col" role="tabpanel">
    <div class="cw-pane-head">
      <span class="cw-pane-title">${ICONS.cloud}<span>常驻工作台</span></span>
      <span id="resStatusTag" class="tag">待检测</span>
      <span id="resTargetNode" class="muted mono"></span>
      <span class="cw-spacer"></span>
      <div class="row">
        <button id="btnResToggle" class="primary sm" type="button" data-cloud-action="residentToggle">${ICONS.play}<span id="btnResToggleText">启动</span></button>
        <button id="btnResDeploy" class="sm" type="button" data-cloud-action="residentDeploy">${ICONS.bolt}<span>一键配置</span></button>
        <button id="btnResCheck" class="icon-btn sm" type="button" data-cloud-action="residentStatus" title="刷新状态" aria-label="刷新状态">${ICONS.refresh}</button>
      </div>
    </div>

    <div class="cw-pane-body">
      <div class="cw-form-max">
        <div class="sync-env-card">
          <div class="grid2">
            <div class="field">
              <label for="resProjectDir">远端项目目录</label>
              <input id="resProjectDir" type="text" value="/home/allde/workspace" placeholder="/home/allde/workspace">
            </div>
            <div class="field">
              <label for="resAccessKeyHint">访问口令与网站入口（启动后关掉电脑也可直接在浏览器访问）</label>
              <div class="input-row">
                <input id="resAccessKeyHint" type="text" readonly value="启动后生成访问地址与 48 位口令">
                <button id="btnResCopyKey" class="sm" type="button" data-cloud-action="residentCopyKey">复制</button>
                <button id="btnResResetKey" class="sm" type="button" data-cloud-action="residentResetKey">重置</button>
                <button id="btnResOpen" class="primary sm" type="button" data-cloud-action="residentOpen">打开</button>
              </div>
            </div>
          </div>

          <details class="cw-details">
            <summary>高级选项（独立 HTTPS 域名 / 导出离线包）</summary>
            <div class="cw-details-body">
              <div class="grid2">
                <div class="field">
                  <label for="resHttpsOrigin">独立 HTTPS 域名（可选，留空默认使用服务器 IP 网站直连）</label>
                  <input id="resHttpsOrigin" type="text" placeholder="https://ide.example.com">
                </div>
                <div class="field">
                  <label>离线工具</label>
                  <div class="row">
                    <button class="sm" type="button" data-cloud-action="residentKit">导出离线包</button>
                    <button class="sm ghost" type="button" data-cloud-action="residentHelp">部署文档</button>
                  </div>
                </div>
              </div>
            </div>
          </details>
        </div>

        <div id="resLogWrap" class="cw-section">
          <div class="cw-section-head">
            <span class="cw-sec-label">${ICONS.terminal}<span>执行输出</span></span>
          </div>
          <div id="jobSummary" class="logbox" role="status" aria-live="polite">就绪。点「一键配置」部署或更新；日常使用点「启动 / 关闭」开关，点下方「打开」直接在浏览器访问（电脑关机不断连）。</div>
        </div>
      </div>
    </div>
  </div>
</div>

<!-- Floating Toast Notice (zero layout shift) -->
<div id="notice" class="notice" role="status" aria-live="polite">
  <span id="noticeText"></span>
  <button id="btnCloseNotice" class="icon-btn sm" type="button" title="关闭" aria-label="关闭">${ICONS.close}</button>
</div>

<script nonce="${nonce}">
(function(){
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const PRESET_DEFS = ${presetMapJson};

  let activeTab = 'servers';
  let serverDetailView = 'server'; // 'server' | 'github'
  let connMode = 'ssh';
  let userSelectedMode = false;
  let currentPreset = '';
  let currentPlatform = 'auto';
  let hydratedFormSig = '';
  let lastState = null;
  let noticeTimer = 0;

  const cloudActions = [...document.querySelectorAll('[data-cloud-action]')];
  let resStatusFetchedForProfile = '';
  cloudActions.forEach((button) => button.addEventListener('click', () => {
    const action = button.dataset.cloudAction;
    cloudActions.forEach((b) => { b.disabled = true; });
    if (action === 'envPush' || action === 'envPull' || action === 'backup' || action === 'restore') {
      $('syncLedger').textContent = '处理中…';
    } else if (action && action.startsWith('resident') && action !== 'residentOpen' && action !== 'residentCopyKey') {
      $('jobSummary').textContent = '正在执行…';
    }
    vscode.postMessage({
      type: 'continuity',
      action,
      profileId: lastState?.profileId,
      projectDir: $('resProjectDir') ? $('resProjectDir').value.trim() : '',
      httpsOrigin: $('resHttpsOrigin') ? $('resHttpsOrigin').value.trim() : ''
    });
  }));
  window.addEventListener('message', (event) => {
    if (event.data?.type !== 'continuityDone') return;
    cloudActions.forEach((b) => { b.disabled = false; });
    if (!event.data.profileId || event.data.profileId === lastState?.profileId) {
      const act = event.data.action || '';
      const txt = event.data.summary || '';
      const errTxt = event.data.error || '';
      if (act === 'envPush' || act === 'envPull' || act === 'backup' || act === 'restore') {
        $('syncLedger').textContent = errTxt || txt;
      } else if (act.startsWith('resident')) {
        if (txt) {
          if (act !== 'residentOpen' && act !== 'residentCopyKey') $('jobSummary').textContent = txt;
          showNotice('ok', txt);
        }
      } else if (txt) {
        showNotice('ok', txt);
      }
    }
  });

  function esc(s) {
    return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function fmtTime(ts) { return ts ? new Date(ts).toLocaleTimeString() : '-'; }

  function switchTab(name) {
    activeTab = name;
    document.querySelectorAll('.tab').forEach((b) => {
      const on = b.dataset.tab === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('active', p.id === 'pane-' + name));
    if (name === 'resident' && lastState?.sshHost && resStatusFetchedForProfile !== lastState.profileId) {
      resStatusFetchedForProfile = lastState.profileId;
      vscode.postMessage({ type: 'continuity', action: 'residentStatus', profileId: lastState.profileId });
    }
  }
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  function setServerDetailView(view) {
    serverDetailView = view === 'github' ? 'github' : 'server';
    const isGh = serverDetailView === 'github';
    $('detailServer').classList.toggle('hidden', isGh);
    $('detailGithub').classList.toggle('hidden', !isGh);
    $('serverTelemetry').classList.toggle('hidden', isGh);
    $('githubTelemetry').classList.toggle('hidden', !isGh);
    $('githubEntry').classList.toggle('selected', isGh);
    $('githubEntry').setAttribute('aria-current', isGh ? 'true' : 'false');
    document.querySelectorAll('#profileList [data-select-profile]').forEach((row) => {
      const on = !isGh && lastState && row.dataset.selectProfile === lastState.profileId;
      row.classList.toggle('selected', !!on);
      row.setAttribute('aria-current', on ? 'true' : 'false');
    });
  }

  $('githubEntry').addEventListener('click', () => {
    setServerDetailView('github');
    vscode.postMessage({ type: 'ghRefresh', repo: $('actRepo').value.trim() });
  });
  $('githubEntry').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      $('githubEntry').click();
    }
  });

  function setConnMode(mode, byUser) {
    connMode = mode === 'direct' ? 'direct' : 'ssh';
    if (byUser) userSelectedMode = true;
    const isSsh = connMode === 'ssh';
    $('segSsh').classList.toggle('active', isSsh);
    $('segDirect').classList.toggle('active', !isSsh);
    $('formSsh').classList.toggle('hidden', !isSsh);
    $('formDirect').classList.toggle('hidden', isSsh);
    $('footSsh').classList.toggle('hidden', !isSsh);
    $('footDirect').classList.toggle('hidden', isSsh);
    $('sshQuickActions').classList.toggle('hidden', !isSsh);
    $('osSwitchWrap').classList.toggle('hidden', !isSsh);
    if (!isSsh) {
      $('winBootstrapCard').classList.add('hidden');
      if (!$('directProfileName').value && $('profileName').value) {
        $('directProfileName').value = $('profileName').value;
      }
    } else {
      updatePlatformUi();
    }
  }
  $('segSsh').addEventListener('click', () => setConnMode('ssh', true));
  $('segDirect').addEventListener('click', () => setConnMode('direct', true));

  function updateAuthVisibility() {
    const isKey = $('sshAuthType').value === 'key';
    $('keyField').classList.toggle('hidden', !isKey);
    $('passField').classList.toggle('hidden', isKey);
  }
  $('sshAuthType').addEventListener('change', updateAuthVisibility);

  function isWindowsSelected() {
    const u = ($('sshUser').value || '').trim();
    const d = ($('remoteDir').value || '').trim();
    return currentPlatform === 'windows' || /^administrator$/i.test(u) || /^[A-Za-z]:[\\\\/]/.test(d);
  }

  function updateVendorTip() {
    const def = PRESET_DEFS[currentPreset];
    if (def && def.tip) {
      $('vendorTip').textContent = def.tip;
      return;
    }
    if (connMode === 'direct') {
      $('vendorTip').textContent = PRESET_DEFS['direct-https'].tip;
    } else if (currentPlatform === 'windows') {
      $('vendorTip').textContent = PRESET_DEFS['windows-admin'].tip;
    } else if (currentPlatform === 'macos') {
      $('vendorTip').textContent = PRESET_DEFS['macos-server'].tip;
    } else {
      $('vendorTip').textContent = '选择上方云厂商或系统类型，将自动填充默认用户名、认证方式与目录；填写 IP 与密码/私钥即可一键部署。';
    }
  }

  function updatePlatformUi() {
    const win = connMode === 'ssh' && isWindowsSelected();
    $('winBootstrapCard').classList.toggle('hidden', !win);
    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === currentPreset);
    });
    const effOs = currentPlatform === 'windows' || win ? 'windows' : currentPlatform === 'macos' ? 'macos' : currentPlatform === 'linux' ? 'linux' : 'auto';
    document.querySelectorAll('[data-os]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.os === effOs);
    });
    updateVendorTip();
  }

  function applyOsChoice(osKind) {
    currentPlatform = osKind;
    const def = PRESET_DEFS[currentPreset];
    const curUser = ($('sshUser').value || '').trim();
    const curDir = ($('remoteDir').value || '').trim();
    const isDefaultDir = !curDir || curDir === '/opt/allde-cloud' || curDir === '~/allde-cloud' || /^C:[\\\\/]AllDe-Cloud$/i.test(curDir);
    const isDefaultUser = !curUser || /^(root|ubuntu|opc|admin|azureuser|administrator)$/i.test(curUser);

    if (osKind === 'windows') {
      if (isDefaultUser) $('sshUser').value = (def && def.winUser) || 'Administrator';
      if (isDefaultDir) $('remoteDir').value = 'C:/AllDe-Cloud';
      $('sshAuthType').value = 'password';
    } else if (osKind === 'macos') {
      if (isDefaultUser) $('sshUser').value = 'admin';
      if (isDefaultDir) $('remoteDir').value = '~/allde-cloud';
      $('sshAuthType').value = 'key';
    } else if (osKind === 'linux') {
      if (isDefaultUser) $('sshUser').value = (def && def.serverPlatform !== 'windows' && def.sshUser) || 'root';
      if (isDefaultDir) $('remoteDir').value = '/opt/allde-cloud';
      if (def && def.sshAuthType) $('sshAuthType').value = def.sshAuthType;
    }
    updateAuthVisibility();
    updatePlatformUi();
  }

  document.querySelectorAll('[data-os]').forEach((btn) => {
    btn.addEventListener('click', () => applyOsChoice(btn.dataset.os));
  });

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.preset;
      const def = PRESET_DEFS[key];
      if (!def) return;
      currentPreset = key;
      if (def.transport === 'direct') {
        currentPlatform = 'auto';
        setConnMode('direct', true);
        updatePlatformUi();
        return;
      }
      setConnMode('ssh', true);
      currentPlatform = def.serverPlatform || 'linux';
      $('sshUser').value = def.sshUser || 'root';
      $('sshAuthType').value = def.sshAuthType || 'password';
      if (def.sshPort) $('sshPort').value = def.sshPort;
      const curDir = ($('remoteDir').value || '').trim();
      if (!curDir || curDir === '/opt/allde-cloud' || curDir === '~/allde-cloud' || /^C:[\\\\/]AllDe-Cloud$/i.test(curDir)) {
        $('remoteDir').value = def.remoteDir || '/opt/allde-cloud';
      }
      const curName = ($('profileName').value || '').trim();
      const isPresetName = Object.values(PRESET_DEFS).some((p) => p && p.shortLabel === curName);
      if (!curName || curName === '默认云服务器' || curName === '新云服务器' || /^云服务器\\s*\\d*$/.test(curName) || isPresetName) {
        $('profileName').value = def.shortLabel;
      }
      updateAuthVisibility();
      updatePlatformUi();
    });
  });

  $('sshUser').addEventListener('input', () => {
    if (/^administrator$/i.test($('sshUser').value.trim())) {
      currentPlatform = 'windows';
      if (($('remoteDir').value || '').trim() === '/opt/allde-cloud') $('remoteDir').value = 'C:/AllDe-Cloud';
    }
    updatePlatformUi();
  });

  $('sshHost').addEventListener('change', () => {
    let raw = $('sshHost').value.trim();
    if (/^ssh\\s+/i.test(raw)) {
      raw = raw.replace(/^ssh\\s+/i, '').trim();
      const pf = /(?:^|\\s)-p\\s*(\\d{1,5})(?:\\s|$)/.exec(raw);
      if (pf) {
        $('sshPort').value = pf[1];
        raw = raw.replace(pf[0], ' ').trim();
      }
      const toks = raw.split(/\\s+/).filter((t) => t && !t.startsWith('-'));
      raw = toks[toks.length - 1] || raw;
    }
    const at = raw.lastIndexOf('@');
    if (at > 0 && !/^https?:\\/\\//i.test(raw)) {
      const u = raw.slice(0, at).trim();
      let rest = raw.slice(at + 1).trim();
      const m = /^([^:[\\]]+):(\\d{1,5})$/.exec(rest);
      if (m) {
        rest = m[1];
        $('sshPort').value = m[2];
      }
      if (u && !u.includes(' ')) $('sshUser').value = u;
      $('sshHost').value = rest;
      if (/^administrator$/i.test($('sshUser').value.trim())) currentPlatform = 'windows';
      updatePlatformUi();
    } else if (raw !== $('sshHost').value.trim()) {
      $('sshHost').value = raw;
    }
  });

  function showNotice(kind, text) {
    const el = $('notice');
    el.className = 'notice show ' + (kind === 'err' ? 'err' : 'ok');
    $('noticeText').textContent = text;
    if (typeof clearTimeout === 'function' && noticeTimer) clearTimeout(noticeTimer);
    if (kind !== 'err' && typeof setTimeout === 'function') {
      noticeTimer = setTimeout(() => { el.className = 'notice'; }, 4500);
    }
  }
  $('btnCloseNotice').addEventListener('click', () => {
    if (typeof clearTimeout === 'function' && noticeTimer) clearTimeout(noticeTimer);
    $('notice').className = 'notice';
  });

  function appendDeployLog(line, clear) {
    $('deployLogWrap').classList.remove('hidden');
    const el = $('deployLog');
    if (clear) {
      el.textContent = line;
    } else if (String(line || '').startsWith('  [上传进度]') && el.textContent) {
      const lines = el.textContent.split('\\n');
      if (lines.length && lines[lines.length - 1].startsWith('  [上传进度]')) {
        lines[lines.length - 1] = line;
        el.textContent = lines.join('\\n');
      } else {
        el.textContent += '\\n' + line;
      }
    } else {
      el.textContent += (el.textContent ? '\\n' : '') + line;
    }
    el.scrollTop = el.scrollHeight;
  }
  $('btnClearDeployLog').addEventListener('click', () => {
    $('deployLog').textContent = '';
    $('deployLogWrap').classList.add('hidden');
  });

  function setBusy(busy) {
    $('btnDeploy').disabled = busy;
    $('btnDeploy').lastElementChild.textContent = busy ? '部署中...' : '一键部署并连接';
    $('btnRestartRemote').disabled = busy;
    $('btnStopRemote').disabled = busy;
    $('btnLogsRemote').disabled = busy;
  }

  function collectSshForm() {
    const win = isWindowsSelected();
    return {
      profileId: lastState ? lastState.profileId : 'default',
      profileName: $('profileName').value.trim(),
      providerPreset: currentPreset,
      serverPlatform: win ? 'windows' : (currentPlatform === 'windows' ? 'auto' : currentPlatform),
      transport: $('sshTransport').value,
      sshHost: $('sshHost').value.trim(),
      sshUser: $('sshUser').value.trim() || (win ? 'Administrator' : 'root'),
      sshPort: Number($('sshPort').value) || 22,
      sshAuthType: $('sshAuthType').value,
      sshPassword: $('sshPassword').value,
      sshKeyPath: $('sshKeyPath').value.trim(),
      remoteDir: $('remoteDir').value.trim() || (win ? 'C:/AllDe-Cloud' : currentPlatform === 'macos' ? '~/allde-cloud' : '/opt/allde-cloud'),
      remotePort: Number($('remotePort').value) || 8760,
      syncMode: $('syncMode').value
    };
  }

  function badgeTextOfProfile(p) {
    if (p.transport === 'direct') return '直连';
    const preset = p.providerPreset && PRESET_DEFS[p.providerPreset];
    if (preset && preset.shortLabel) return preset.shortLabel;
    if (p.serverPlatform === 'windows') return 'Win';
    if (p.serverPlatform === 'macos') return 'macOS';
    return 'SSH';
  }

  function renderProfiles(state) {
    const listEl = $('profileList');
    listEl.onkeydown = (event) => {
      if (event.target.matches('[data-select-profile]') && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        event.target.click();
      }
    };
    const profiles = Array.isArray(state.profiles) ? state.profiles : [];
    $('cntServers').textContent = profiles.length ? String(profiles.length) : '';
    if (!profiles.length) {
      listEl.innerHTML = '<div class="empty">暂无已保存的服务器，请在右侧选择厂商并一键部署</div>';
      return;
    }
    listEl.innerHTML = profiles.map((p) => {
      const selected = serverDetailView === 'server' && p.id === state.profileId;
      const endpoint = p.transport === 'direct' ? (p.serverUrl || '未填写直连地址') : ((p.sshUser || 'root') + '@' + (p.sshHost || '未填主机') + ':' + (p.sshPort || 22));
      const modeTag = badgeTextOfProfile(p);
      const dotCls = p.id === state.profileId && state.health && state.health.ok ? 'ok' : selected ? 'accent' : '';
      return '<div class="list-row clickable ' + (selected ? 'selected' : '') + '" data-select-profile="' + esc(p.id) + '" tabindex="0" aria-current="' + (selected ? 'true' : 'false') + '">'
        + '<div class="list-main">'
        + '<span class="dot ' + dotCls + '"></span>'
        + '<div class="list-text"><div class="list-title">' + esc(p.name || p.id) + '</div><div class="list-sub">' + esc(endpoint) + '</div></div>'
        + '</div>'
        + '<div class="row">'
        + '<span class="tag">' + esc(modeTag) + '</span>'
        + (profiles.length > 1 ? '<button type="button" class="danger-text icon-btn sm row-del" data-delete-profile="' + esc(p.id) + '" title="删除">${ICONS.trash}</button>' : '')
        + '</div>'
        + '</div>';
    }).join('');

    listEl.querySelectorAll('[data-select-profile]').forEach((row) => {
      row.addEventListener('click', (ev) => {
        if (ev.target.closest('[data-delete-profile]')) return;
        setServerDetailView('server');
        vscode.postMessage({ type: 'selectProfile', profileId: row.dataset.selectProfile });
      });
    });
    listEl.querySelectorAll('[data-delete-profile]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        vscode.postMessage({ type: 'deleteProfile', profileId: btn.dataset.deleteProfile });
      });
    });
  }

  function renderGitHub(gh) {
    if (!gh) {
      $('ghAuthStatus').textContent = '正在检测 GitHub 登录状态...';
      $('ghDockMeta').textContent = '正在检测 GitHub 登录状态...';
      $('cntGithub').classList.add('hidden');
      return;
    }
    const repoList = $('ghRepoList');
    const repos = Array.isArray(gh.repos) ? gh.repos : [];
    repoList.innerHTML = repos.map((r) => '<option value="' + esc(r.fullName) + '"></option>').join('');

    const list = Array.isArray(gh.codespaces) ? gh.codespaces : [];
    const runs = Array.isArray(gh.runs) ? gh.runs : [];
    const runningCs = list.filter((c) => c.state === 'Available').length;
    const activeRuns = runs.filter((r) => r.status !== 'completed').length;
    const liveCount = runningCs + activeRuns;

    $('cntGithub').textContent = liveCount ? String(liveCount) : '';
    $('cntGithub').classList.toggle('hidden', !liveCount);
    $('ghTelRunning').textContent = String(runningCs);
    $('ghTelTotal').textContent = String(list.length);
    $('ghTelRuns').textContent = String(activeRuns);

    if (gh.authenticated && gh.user) {
      const srcLabel = gh.authSource === 'token' ? 'Token' : gh.authSource === 'gh-cli' ? 'gh CLI' : 'VS Code';
      $('ghAuthStatus').innerHTML = '<span class="dot ok"></span><span>已登录 <strong class="mono">@' + esc(gh.user.login) + '</strong> <span class="muted">(' + srcLabel + ')</span></span>';
      $('btnGhSignIn').classList.add('hidden');
      $('ghEntryDot').className = 'dot ok';
      $('ghEntrySub').textContent = '@' + gh.user.login + ' · ' + list.length + ' 台云机';
      $('ghDockMeta').textContent = '已登录 @' + gh.user.login + ' (' + srcLabel + ')';
      $('ghDockMeta').className = 'status-banner is-ok';
      $('ghTelUser').textContent = '@' + gh.user.login;
    } else {
      $('ghAuthStatus').innerHTML = '<span class="dot"></span><span>未登录 GitHub' + (gh.authError ? ' <span class="err">(' + esc(gh.authError) + ')</span>' : '') + '</span>';
      $('btnGhSignIn').classList.remove('hidden');
      $('ghEntryDot').className = 'dot';
      $('ghEntrySub').textContent = 'Codespaces · Actions 代理';
      $('ghDockMeta').textContent = gh.authError ? ('未登录：' + gh.authError) : '未登录 GitHub';
      $('ghDockMeta').className = 'status-banner' + (gh.authError ? ' is-err' : '');
      $('ghTelUser').textContent = '未登录';
    }

    if (gh.activeRepo && document.activeElement !== $('csRepo') && !$('csRepo').value) $('csRepo').value = gh.activeRepo;
    if (gh.activeRepo && document.activeElement !== $('actRepo') && !$('actRepo').value) $('actRepo').value = gh.activeRepo;
    if (gh.activeBranch && document.activeElement !== $('actBranch')) $('actBranch').value = gh.activeBranch;

    const csErr = $('csError');
    if (gh.codespacesError) {
      csErr.textContent = gh.codespacesError;
      csErr.classList.remove('hidden');
    } else {
      csErr.classList.add('hidden');
    }

    const csList = $('csList');
    if (!gh.authenticated) {
      csList.innerHTML = '<div class="empty">请先点击上方「登录 GitHub」或配置 Token，即可一键创建和管理免费云端 Linux 开发机</div>';
    } else if (!list.length) {
      csList.innerHTML = '<div class="empty">当前账号暂无 Codespaces，点击右上角「新建云机」即可创建</div>';
    } else {
      csList.innerHTML = list.map((c) => {
        const st = String(c.state || '');
        const running = st === 'Available';
        const busy = st === 'Starting' || st === 'Stopping' || st === 'Queued' || st === 'Rebuilding';
        const dotCls = running ? 'ok' : busy ? 'warn' : '';
        const stText = running ? '运行中' : st === 'Shutdown' ? '已关机' : busy ? '处理中' : st;
        const tagCls = running ? 'ok' : busy ? 'warn' : '';
        return '<div class="list-row">'
          + '<div class="list-main">'
          + '<span class="dot ' + dotCls + '"></span>'
          + '<div class="list-text">'
          + '<div class="list-title">' + esc(c.displayName || c.name) + '</div>'
          + '<div class="list-sub">' + esc(c.repo) + (c.branch ? ' · ' + esc(c.branch) : '') + (c.machine ? ' · ' + esc(c.machine) : '') + '</div>'
          + '</div>'
          + '</div>'
          + '<div class="row">'
          + '<span class="tag ' + tagCls + '">' + esc(stText) + '</span>'
          + (running
              ? '<button type="button" class="sm ghost" data-cs-stop="' + esc(c.name) + '" title="停止">${ICONS.stop}<span>停止</span></button>'
              : '<button type="button" class="sm" data-cs-start="' + esc(c.name) + '" title="启动">${ICONS.play}<span>启动</span></button>')
          + (c.webUrl ? '<button type="button" class="icon-btn sm" data-cs-open="' + esc(c.webUrl) + '" title="浏览器打开">${ICONS.external}</button>' : '')
          + '<button type="button" class="icon-btn sm" data-cs-ssh="' + esc(c.name) + '" title="终端 SSH 连接">${ICONS.terminal}</button>'
          + '<button type="button" class="danger-text icon-btn sm" data-cs-del="' + esc(c.name) + '" title="删除">${ICONS.trash}</button>'
          + '</div>'
          + '</div>';
      }).join('');

      csList.querySelectorAll('[data-cs-start]').forEach((b) => b.addEventListener('click', () => vscode.postMessage({ type: 'ghStartCodespace', name: b.dataset.csStart })));
      csList.querySelectorAll('[data-cs-stop]').forEach((b) => b.addEventListener('click', () => vscode.postMessage({ type: 'ghStopCodespace', name: b.dataset.csStop })));
      csList.querySelectorAll('[data-cs-open]').forEach((b) => b.addEventListener('click', () => vscode.postMessage({ type: 'ghAllDespace', webUrl: b.dataset.csOpen })));
      csList.querySelectorAll('[data-cs-ssh]').forEach((b) => b.addEventListener('click', () => vscode.postMessage({ type: 'ghSshCodespace', name: b.dataset.csSsh })));
      csList.querySelectorAll('[data-cs-del]').forEach((b) => b.addEventListener('click', () => vscode.postMessage({ type: 'ghDeleteCodespace', name: b.dataset.csDel })));
    }

    $('btnInstallWf').classList.toggle('hidden', !gh.workflowMissing);
    $('actHint').textContent = gh.runsError ? gh.runsError : (gh.activeRepo ? ('当前监控仓库：' + gh.activeRepo) : '请输入 owner/repo 后派发任务');

    const runsEl = $('runsList');
    if (!runs.length) {
      runsEl.innerHTML = '<div class="empty">' + (gh.workflowMissing ? '该仓库尚未安装 allde-agent.yml，点击右上角「安装工作流」即可一键配置' : '暂无 Actions 离线代理运行记录') + '</div>';
    } else {
      runsEl.innerHTML = runs.map((r) => {
        const done = r.status === 'completed';
        const ok = done && r.conclusion === 'success';
        const running = !done;
        const dotCls = ok ? 'ok' : running ? 'warn' : 'err';
        const label = running ? (r.status === 'in_progress' ? '运行中' : '排队中') : (ok ? '成功' : (r.conclusion || '失败'));
        const tagCls = ok ? 'ok' : running ? 'warn' : 'err';
        return '<div class="list-row">'
          + '<div class="list-main">'
          + '<span class="dot ' + dotCls + '"></span>'
          + '<div class="list-text"><div class="list-title">' + esc(r.title) + '</div><div class="list-sub">#' + esc(r.id) + ' · ' + esc(r.branch) + ' · ' + fmtTime(r.createdAt) + '</div></div>'
          + '</div>'
          + '<div class="row">'
          + '<span class="tag ' + tagCls + '">' + esc(label) + '</span>'
          + (running ? '<button type="button" class="sm ghost" data-act-cancel="' + esc(r.id) + '">取消</button>' : '')
          + (r.htmlUrl ? '<button type="button" class="icon-btn sm" data-open-url="' + esc(r.htmlUrl) + '" title="查看详情">${ICONS.external}</button>' : '')
          + '</div>'
          + '</div>';
      }).join('');

      runsEl.querySelectorAll('[data-open-url]').forEach((b) => b.addEventListener('click', () => vscode.postMessage({ type: 'ghOpenUrl', url: b.dataset.openUrl })));
      runsEl.querySelectorAll('[data-act-cancel]').forEach((b) => b.addEventListener('click', () => vscode.postMessage({ type: 'ghCancelAction', repo: $('actRepo').value.trim(), runId: b.dataset.actCancel })));
    }
  }

  function render(state) {
    if (!state) return;
    lastState = state;
    if ($('jobSummary').dataset.profile !== state.profileId) {
      $('jobSummary').dataset.profile = state.profileId;
      $('jobSummary').textContent = '就绪。点「一键配置」部署或更新；日常使用点「启动 / 关闭」开关，点下方「打开」直接在浏览器访问（电脑关机不断连）。';
      $('syncLedger').textContent = '';
      const defUser = (state.sshUser || 'root') === 'root' ? 'allde' : state.sshUser;
      if (document.activeElement !== $('resProjectDir')) {
        $('resProjectDir').value = '/home/' + defUser + '/workspace';
      }
    }
    $('resTargetNode').textContent = state.sshHost ? ((state.sshUser || 'root') + '@' + state.sshHost + ':' + (state.sshPort || 22)) : '未配置服务器';
    const rs = state.resident;
    const defaultWebUrl = state.sshHost ? ('http://' + state.sshHost + ':17891/') : '';
    if (rs && rs.profileId === state.profileId) {
      if (rs.running) {
        $('resStatusTag').textContent = '运行中 · :' + (rs.port || 17891);
        $('resStatusTag').className = 'tag ok';
        $('btnResToggle').className = 'danger-btn sm';
        $('btnResToggle').innerHTML = '${ICONS.stop}<span id="btnResToggleText">关闭</span>';
        $('btnResToggle').dataset.cloudAction = 'residentStop';
      } else {
        $('resStatusTag').textContent = rs.installed ? '已关闭' : '未配置';
        $('resStatusTag').className = rs.installed ? 'tag warn' : 'tag';
        $('btnResToggle').className = 'primary sm';
        $('btnResToggle').innerHTML = '${ICONS.play}<span id="btnResToggleText">启动</span>';
        $('btnResToggle').dataset.cloudAction = rs.installed ? 'residentEnable' : 'residentToggle';
      }
      if (rs.folder && document.activeElement !== $('resProjectDir')) $('resProjectDir').value = rs.folder;
      if (rs.origin && document.activeElement !== $('resHttpsOrigin')) $('resHttpsOrigin').value = rs.origin;
      const showUrl = rs.webUrl || defaultWebUrl;
      if (showUrl) {
        $('resAccessKeyHint').value = showUrl;
        $('resAccessKeyHint').title = rs.hasKey ? (showUrl + '（48 位口令已就绪）') : showUrl;
      } else if (rs.hasKey) {
        $('resAccessKeyHint').value = '48 位口令已就绪';
      }
    } else {
      $('resStatusTag').textContent = state.sshHost ? '待检测' : '未配置';
      $('resStatusTag').className = 'tag';
      $('btnResToggle').className = 'primary sm';
      $('btnResToggle').innerHTML = '${ICONS.play}<span id="btnResToggleText">启动</span>';
      $('btnResToggle').dataset.cloudAction = 'residentToggle';
      if (defaultWebUrl) $('resAccessKeyHint').value = defaultWebUrl;
    }
    $('releasePair').textContent = (state.profileName || '当前节点') + '  ·  桌面 ' + (state.localBuild || '未标记') + '  /  云端 ' + (String(state.health?.desktopBuild || '').slice(0, 10) || '未识别');
    $('followBuild').textContent = state.followBuild ? '已开启 · 关闭' : '开启';
    $('followBuild').setAttribute('aria-pressed', String(!!state.followBuild));
    $('detailTitle').textContent = state.profileName || '连接与部署';
    $('vaultNodeHint').textContent = '目标节点：' + (state.profileName || '当前节点') + (state.sshHost ? (' (' + state.sshHost + ')') : (state.serverUrl ? (' (' + state.serverUrl + ')') : ''));

    const isCloud = !!state.isCloudMode;
    $('topDot').className = 'dot ' + (isCloud ? 'ok' : 'accent');
    $('topModeText').textContent = isCloud ? '云端运行' : '本地运行';
    $('topTarget').textContent = state.sshHost ? ('· ' + state.sshHost) : (state.serverUrl ? ('· ' + state.serverUrl) : '');
    $('btnToggle').className = isCloud ? 'danger-btn' : '';
    $('btnToggle').innerHTML = isCloud ? '${ICONS.stop}<span>切回本地</span>' : '${ICONS.play}<span>切换到云端</span>';

    if (!userSelectedMode && state.transport === 'direct' && !state.sshHost && state.serverUrl) {
      setConnMode('direct', false);
    }

    renderProfiles(state);

    const formSig = JSON.stringify([
      state.profileId || '',
      state.profileName || '',
      state.providerPreset || '',
      state.serverPlatform || '',
      state.transport || '',
      state.sshHost || '',
      state.sshPort || 22,
      state.sshUser || '',
      state.sshAuthType || '',
      state.sshKeyPath || '',
      state.remoteDir || '',
      state.remotePort || 8760,
      state.serverUrl || '',
      !!state.allowInsecureTls,
      state.syncMode || ''
    ]);
    if (formSig !== hydratedFormSig) {
      const profileChanged = !hydratedFormSig || !hydratedFormSig.startsWith('[' + JSON.stringify(state.profileId || ''));
      hydratedFormSig = formSig;
      if (profileChanged) userSelectedMode = false;
      currentPreset = state.providerPreset || '';
      currentPlatform = state.serverPlatform || 'auto';
      if (!userSelectedMode) {
        setConnMode(state.transport === 'direct' && !state.sshHost ? 'direct' : 'ssh', false);
      }
      if (document.activeElement !== $('profileName')) $('profileName').value = state.profileName || '默认云服务器';
      if (document.activeElement !== $('directProfileName')) $('directProfileName').value = state.profileName || '默认云服务器';
      if (document.activeElement !== $('sshHost')) $('sshHost').value = state.sshHost || '';
      if (document.activeElement !== $('sshUser')) $('sshUser').value = state.sshUser || 'root';
      if (document.activeElement !== $('sshPort')) $('sshPort').value = state.sshPort || 22;
      if (document.activeElement !== $('sshAuthType')) $('sshAuthType').value = state.sshAuthType || 'password';
      if (document.activeElement !== $('sshKeyPath')) $('sshKeyPath').value = state.sshKeyPath || '';
      if (document.activeElement !== $('remoteDir')) $('remoteDir').value = state.remoteDir || '/opt/allde-cloud';
      if (document.activeElement !== $('remotePort')) $('remotePort').value = state.remotePort || 8760;
      if (document.activeElement !== $('sshTransport')) $('sshTransport').value = state.transport || 'ssh-tunnel';
      if (document.activeElement !== $('serverUrl')) $('serverUrl').value = state.serverUrl || '';
      $('syncMode').value = state.syncMode || 'bidirectional';
      $('syncModeDirect').value = state.syncMode || 'bidirectional';
      $('allowInsecureTls').checked = !!state.allowInsecureTls;
      updateAuthVisibility();
      updatePlatformUi();
    }
    if (state.hasSshPassword && !$('sshPassword').value) $('sshPassword').placeholder = '已加密保存（留空保持不变）';
    else if (!state.hasSshPassword) $('sshPassword').placeholder = '输入登录密码';
    if (state.windowsBootstrapCmd) $('winBootstrapPreview').textContent = state.windowsBootstrapCmd;

    const keysWrap = $('detectedKeys');
    const keys = Array.isArray(state.detectedSshKeys) ? state.detectedSshKeys : [];
    keysWrap.innerHTML = '';
    for (const k of keys) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.textContent = k.split(/[\\\\/]/).pop();
      btn.addEventListener('click', () => { $('sshKeyPath').value = k; });
      keysWrap.appendChild(btn);
    }

    if (document.activeElement !== $('token') && state.hasToken && !$('token').value) {
      $('token').placeholder = '已保存（留空保持不变）';
    } else if (!state.hasToken) {
      $('token').placeholder = 'occ_...';
    }

    const pa = state.proxyAccel;
    if (pa && pa.hasImportedNodes) {
      $('btnRetestFastNode').classList.remove('hidden');
      if (pa.selectedNode) {
        const latTxt = pa.selectedLatencyMs ? (pa.selectedLatencyMs + ' ms') : '';
        const upTxt = pa.selectedUploadBps > 0 ? ('上传 ' + (pa.selectedUploadBps / 1048576).toFixed(2) + ' MB/s') : '';
        const metricTxt = [latTxt, upTxt].filter(Boolean).join(' · ');
        $('nodeAccelTitle').textContent = '最快节点已就绪 · 「' + pa.selectedNode + '」' + (metricTxt ? (' (' + metricTxt + ')') : '');
        $('nodeAccelDesc').textContent = '已全量扫描 ' + (pa.importedNodeCount || 0) + ' 个节点 · 自动多路加速，抖动自动切换。';
      } else {
        $('nodeAccelTitle').textContent = '已就绪 ' + (pa.importedNodeCount || 0) + ' 个节点 · 连接自动择优';
        $('nodeAccelDesc').textContent = '部署或连接时自动全量扫描 SSH 延迟与真实上传带宽并锁定最快节点。';
      }
    } else {
      $('btnRetestFastNode').classList.add('hidden');
      $('nodeAccelTitle').textContent = '跨境节点自动择优（当前走系统代理）';
      $('nodeAccelDesc').textContent = '支持一键导入 v2rayN / Clash / 订阅节点，自动避开慢线路。';
    }

    // Telemetry & Environment Sync status
    const h = state.health;
    if (h && h.ok) {
      const via = state.sshTunnelActive ? 'SSH 隧道' : '直连';
      $('healthMeta').textContent = '在线 · ' + via + ' · 运行 ' + (h.uptimeSec || 0) + 's';
      $('healthMeta').className = 'status-banner is-ok';
      $('mPlatform').textContent = (h.platform || '?') + '/' + (h.arch || '?') + ' (' + via + ')';
      $('mMem').textContent = h.memory ? (h.memory.usedPercent + '% · ' + (h.memory.usedBytes / 1073741824).toFixed(1) + '/' + (h.memory.totalBytes / 1073741824).toFixed(1) + 'G') : '-';
      const vs = h.vscodeServer || {};
      const vsLabel = vs.ready
        ? ('就绪 v' + (vs.version || '') + (vs.proposedApiReady ? ' · 完整能力' : ''))
        : vs.phase === 'downloading'
          ? '下载宿主中…'
          : vs.phase === 'extracting'
            ? '解压配置中…'
            : vs.phase === 'error'
              ? '启动异常'
              : (vs.running || vs.phase === 'starting' ? '启动中…' : '未启用');
      $('mVscode').textContent = vsLabel;
      $('mTunnels').textContent = String(h.activeTunnels ?? 0);
      const es = h.envSync;
      if (es) {
        const parts = [];
        if (es.hasRulesAndPersonas) parts.push('规则组 ' + (es.rulesGroupsCount || 0) + ' · 人设 ' + (es.personasCount || 0));
        if (es.userSkillsCount) parts.push('Skills ' + es.userSkillsCount);
        if (es.globalRulesCount) parts.push('全局规则 ' + es.globalRulesCount);
        if (es.hasMcpJson) parts.push('MCP');
        $('envSyncInfo').textContent = parts.length
          ? ('云端已就绪：' + parts.join(' / ') + (es.lastSyncedAt ? ' · ' + fmtTime(es.lastSyncedAt) : ''))
          : '云端尚未同步规则、人设或 Skills，点右上角一键推送';
      } else {
        $('envSyncInfo').textContent = '云端版本较旧，请重新部署以启用环境同步';
      }
    } else {
      $('healthMeta').textContent = state.healthError ? ('未连接：' + state.healthError) : '未连接';
      $('healthMeta').className = 'status-banner' + (state.healthError ? ' is-err' : '');
      $('mPlatform').textContent = '-';
      $('mMem').textContent = '-';
      $('mVscode').textContent = '-';
      $('mTunnels').textContent = '-';
      $('envSyncInfo').textContent = '云端环境：未连接';
    }

    // Sync
    $('gitignoreBadge').textContent = state.respectGitignore === false ? '未启用 .gitignore 过滤' : '.gitignore 生效中';
    const m = state.mapping;
    $('mappingInfo').textContent = m
      ? (m.localPath + '  ->  ' + m.remotePath + ' (' + m.projectId + ')')
      : ('当前工作区：' + (state.currentWorkspace || '未打开文件夹'));

    const s = state.sync;
    const canSync = !!(s && s.projectId);
    $('btnSyncNow').disabled = !canSync || (s && s.syncing);
    $('btnPushAll').disabled = !canSync || (s && s.syncing);
    $('btnPullAll').disabled = !canSync || (s && s.syncing);

    if (s && s.running) {
      $('syncMeta').textContent = (s.syncing ? '同步中...' : '实时监听中') + ' · ' + (s.syncedFileCount || 0) + ' 个文件 · ' + fmtTime(s.lastSyncAt);
    } else if (s && s.lastSyncAt) {
      $('syncMeta').textContent = '已同步 ' + (s.syncedFileCount || 0) + ' 个文件 · ' + fmtTime(s.lastSyncAt);
    } else {
      $('syncMeta').textContent = isCloud ? '等待建立本地目录映射' : '待机（切换云端后自动开启）';
    }

    const logEl = $('syncLog');
    const items = (s && Array.isArray(s.history)) ? s.history : [];
    if (!items.length) {
      logEl.innerHTML = '<div class="muted">暂无同步记录</div>';
    } else {
      logEl.innerHTML = items.map((it) => {
        const cls = it.action === 'error' ? 'err' : it.action === 'conflict' ? 'warn' : 'ok';
        const label = it.action === 'push' ? 'PUSH' : it.action === 'pull' ? 'PULL' : it.action === 'conflict' ? 'CONFLICT' : it.action === 'delete-cloud' ? 'DEL-CLOUD' : it.action === 'delete-local' ? 'DEL-LOCAL' : 'ERR';
        const detail = it.rel ? (it.rel + (it.backup ? ' -> ' + it.backup : '')) : (it.message || '');
        return '<div class="log-line"><span class="muted">[' + fmtTime(it.ts) + ']</span><span class="' + cls + '">[' + label + ']</span><span>' + esc(detail) + '</span></div>';
      }).join('');
    }

    renderGitHub(state.github);
  }

  // Events
  $('btnTopRefresh').addEventListener('click', () => {
    vscode.postMessage({ type: 'ready' });
  });
  $('btnAddServer').addEventListener('click', () => {
    setServerDetailView('server');
    vscode.postMessage({ type: 'createProfile', name: '云服务器 ' + ((lastState?.profiles?.length || 0) + 1) });
  });
  $('btnDeploy').addEventListener('click', () => {
    setBusy(true);
    appendDeployLog('开始一键部署到云服务器...', true);
    vscode.postMessage({ type: 'deployCloud', ...collectSshForm() });
  });
  $('btnSaveSsh').addEventListener('click', () => vscode.postMessage({ type: 'saveSshConfig', ...collectSshForm() }));
  $('btnTestSsh').addEventListener('click', () => vscode.postMessage({ type: 'testSshConnection', ...collectSshForm() }));
  $('btnRestartRemote').addEventListener('click', () => vscode.postMessage({ type: 'controlRemote', action: 'restart', ...collectSshForm() }));
  $('btnStopRemote').addEventListener('click', () => vscode.postMessage({ type: 'controlRemote', action: 'stop', ...collectSshForm() }));
  $('btnLogsRemote').addEventListener('click', () => {
    appendDeployLog('正在拉取云服务器日志...', true);
    vscode.postMessage({ type: 'controlRemote', action: 'logs', ...collectSshForm() });
  });
  $('btnPickKey').addEventListener('click', () => vscode.postMessage({ type: 'pickSshKey' }));
  $('btnCopyWinCmd').addEventListener('click', () => vscode.postMessage({ type: 'copyWinBootstrap', ...collectSshForm() }));
  $('btnWinRdpBootstrap').addEventListener('click', () => vscode.postMessage({ type: 'openWinRdpBootstrap', ...collectSshForm() }));
  $('btnClearHostKey').addEventListener('click', () => vscode.postMessage({ type: 'clearHostKey', ...collectSshForm() }));
  $('btnRetestFastNode').addEventListener('click', () => vscode.postMessage({ type: 'retestFastNode', ...collectSshForm() }));
  $('btnImportNodes').addEventListener('click', () => vscode.postMessage({ type: 'importProxyNodes', ...collectSshForm() }));

  $('btnSaveDirect').addEventListener('click', () => {
    vscode.postMessage({
      type: 'saveDirectConfig',
      profileId: lastState ? lastState.profileId : 'default',
      profileName: $('directProfileName').value.trim() || $('profileName').value.trim(),
      serverUrl: $('serverUrl').value.trim(),
      token: $('token').value.trim(),
      syncMode: $('syncModeDirect').value,
      allowInsecureTls: $('allowInsecureTls').checked
    });
  });
  $('btnTestDirect').addEventListener('click', () => {
    vscode.postMessage({
      type: 'testDirectConnection',
      serverUrl: $('serverUrl').value.trim(),
      token: $('token').value.trim(),
      allowInsecureTls: $('allowInsecureTls').checked
    });
  });

  $('btnToggle').addEventListener('click', () => vscode.postMessage({ type: 'toggleCloud' }));
  $('btnSyncNow').addEventListener('click', () => vscode.postMessage({ type: 'syncNow' }));
  $('btnPushAll').addEventListener('click', () => vscode.postMessage({ type: 'pushAll' }));
  $('btnPullAll').addEventListener('click', () => vscode.postMessage({ type: 'pullAll' }));

  // GitHub events
  $('btnGhSignIn').addEventListener('click', () => vscode.postMessage({ type: 'ghSignIn' }));
  $('btnGhToggleToken').addEventListener('click', () => $('ghTokenBox').classList.toggle('hidden'));
  $('btnGhSaveToken').addEventListener('click', () => {
    const tok = $('ghTokenInput').value.trim();
    if (!tok) return;
    $('ghTokenInput').value = '';
    $('ghTokenBox').classList.add('hidden');
    vscode.postMessage({ type: 'ghSaveToken', token: tok });
  });
  $('btnGhClearToken').addEventListener('click', () => vscode.postMessage({ type: 'ghClearToken' }));
  $('btnGhRefresh').addEventListener('click', () => vscode.postMessage({ type: 'ghRefresh', repo: $('actRepo').value.trim() }));

  $('btnToggleCreateCs').addEventListener('click', () => $('createCsBox').classList.toggle('hidden'));
  $('btnCancelCreateCs').addEventListener('click', () => $('createCsBox').classList.add('hidden'));
  $('btnCreateCs').addEventListener('click', () => {
    vscode.postMessage({
      type: 'ghCreateCodespace',
      repo: $('csRepo').value.trim(),
      branch: $('csBranch').value.trim(),
      machine: $('csMachine').value
    });
    $('createCsBox').classList.add('hidden');
  });

  $('btnDispatchAct').addEventListener('click', () => {
    const task = $('actTask').value.trim();
    if (!task) { showNotice('err', '请输入离线任务描述'); return; }
    vscode.postMessage({
      type: 'ghDispatchAction',
      repo: $('actRepo').value.trim(),
      branch: $('actBranch').value.trim() || 'main',
      task
    });
    $('actTask').value = '';
  });
  $('btnInstallWf').addEventListener('click', () => vscode.postMessage({ type: 'ghInstallWorkflow' }));
  $('actRepo').addEventListener('change', () => {
    vscode.postMessage({ type: 'ghRefresh', repo: $('actRepo').value.trim() });
  });

  let lastStateSig = '';
  function applyState(payload) {
    const sig = JSON.stringify(payload || null);
    if (sig === lastStateSig) return;
    lastStateSig = sig;
    render(payload);
  }

  window.addEventListener('message', (ev) => {
    const msg = ev.data || {};
    if (msg.type === 'state') applyState(msg.payload);
    if (msg.type === 'notice') showNotice(msg.kind, msg.text);
    if (msg.type === 'deployLog') appendDeployLog(msg.line, !!msg.clear);
    if (msg.type === 'residentLog') {
      const el = $('jobSummary');
      if (String(msg.line || '').startsWith('[上传进度]') && el.textContent) {
        const lines = el.textContent.split('\\n');
        if (lines.length && lines[lines.length - 1].startsWith('[上传进度]')) {
          lines[lines.length - 1] = msg.line;
          el.textContent = lines.join('\\n');
        } else {
          el.textContent += '\\n' + msg.line;
        }
      } else if (el.textContent === '正在执行…' || el.textContent.startsWith('就绪。')) {
        el.textContent = msg.line;
      } else {
        el.textContent += (el.textContent ? '\\n' : '') + msg.line;
      }
      el.scrollTop = el.scrollHeight;
    }
    if (msg.type === 'deployDone') setBusy(false);
    if (msg.type === 'pickedKey' && msg.path) { $('sshKeyPath').value = msg.path; }
  });

  const bootState = ${initialState ? safeBootJson(initialState) : 'null'};
  if (bootState) { try { applyState(bootState); } catch { } }
  vscode.postMessage({ type: 'ready' });
})();

(function defineAlldeSelect() {
  if (typeof customElements === "undefined" || customElements.get("allde-select")) return;
  const NS = "http://www.w3.org/2000/svg";
  const makeSvg = (vb, d, cls, sw) => {
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", vb); s.setAttribute("fill", "none"); s.setAttribute("aria-hidden", "true");
    if (cls) s.setAttribute("class", cls);
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d); p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", sw || "1.4");
    p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
    s.appendChild(p); return s;
  };
  const ensureStyle = () => {
    if (document.getElementById("oc-themed-select-global-style")) return;
    const st = document.createElement("style");
    st.id = "oc-themed-select-global-style";
    st.textContent = ".oc-themed-select-menu{position:fixed;z-index:2147483000;box-sizing:border-box;padding:4px;border-radius:8px;font-size:12px;line-height:1.4;max-height:300px;overflow-y:auto;overflow-x:hidden;background:var(--vscode-dropdown-background,var(--vscode-editorWidget-background,#252526));color:var(--vscode-dropdown-foreground,var(--vscode-foreground,#cccccc));border:1px solid var(--vscode-dropdown-border,var(--vscode-widget-border,rgba(128,128,128,.35)));font-family:var(--vscode-font-family,system-ui,sans-serif);box-shadow:0 8px 24px var(--vscode-widget-shadow,rgba(0,0,0,.38));outline:none;user-select:none}.oc-themed-select-item{display:flex;align-items:center;gap:6px;min-height:26px;padding:3px 10px 3px 6px;border-radius:5px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background 80ms ease}.oc-themed-select-item:hover,.oc-themed-select-item.active{background:var(--vscode-list-hoverBackground,rgba(255,255,255,.08))}.oc-themed-select-item.selected{color:var(--vscode-textLink-foreground,#4f8cff);font-weight:500}.oc-themed-select-item.disabled{opacity:.45;cursor:default;pointer-events:none}.oc-themed-select-check{flex:none;width:12px;height:12px;display:inline-flex;align-items:center;justify-content:center;opacity:0}.oc-themed-select-item.selected .oc-themed-select-check{opacity:1}.oc-themed-select-label{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}.oc-themed-select-group{padding:6px 8px 2px;font-size:11px;font-weight:600;color:var(--vscode-descriptionForeground,#8c959f);pointer-events:none}";
    (document.head || document.documentElement).appendChild(st);
  };
  let activeMenu = null, activeOwner = null, cleanup = null;
  const closeMenu = () => {
    if (cleanup) { const f = cleanup; cleanup = null; f(); }
    if (activeMenu) { activeMenu.remove(); activeMenu = null; }
    if (activeOwner) { activeOwner.classList.remove("oc-ts-open"); activeOwner._btn?.setAttribute("aria-expanded", "false"); activeOwner = null; }
  };
  class AlldeSelect extends HTMLElement {
    static formAssociated = true;
    static get observedAttributes() { return ["disabled", "aria-label"]; }
    constructor() {
      super();
      this._hasValue = false; this._value = "";
      const root = this.attachShadow({ mode: "open" });
      const st = document.createElement("style");
      st.textContent = ":host{display:inline-flex;align-items:center;position:relative;box-sizing:border-box;cursor:pointer;user-select:none;min-width:0;vertical-align:middle}:host([hidden]){display:none!important}:host([disabled]){opacity:.5;pointer-events:none}.btn{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;height:100%;min-width:0;color:inherit;font:inherit;line-height:inherit;cursor:inherit;text-align:left}.lbl{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.caret{flex:none;width:12px;height:12px;opacity:.72;transition:transform .12s ease}:host(.oc-ts-open) .caret{transform:rotate(180deg)}slot{display:none!important}";
      const btn = document.createElement("button"); btn.type = "button"; btn.className = "btn"; btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-expanded", "false");
      const lbl = document.createElement("span"); lbl.className = "lbl";
      const caret = makeSvg("0 0 12 12", "M3 4.5L6 7.5L9 4.5", "caret", "1.35");
      btn.append(lbl, caret);
      const slot = document.createElement("slot");
      root.append(st, btn, slot);
      this._btn = btn; this._lbl = lbl;
      this._mo = new MutationObserver(() => this._sync());
      slot.addEventListener("slotchange", () => this._sync());
      btn.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); if (!this.disabled) { if (activeOwner === this) closeMenu(); else this._open(); } });
      btn.addEventListener("keydown", (ev) => { if (!this.disabled && (ev.key === "Enter" || ev.key === " " || ev.key === "ArrowDown" || ev.key === "ArrowUp")) { ev.preventDefault(); ev.stopPropagation(); if (activeOwner !== this) this._open(); } });
    }
    connectedCallback() { this._mo.observe(this, { childList: true, subtree: true, characterData: true, attributes: true }); this._syncAttrs(); this._sync(); }
    disconnectedCallback() { this._mo.disconnect(); if (activeOwner === this) closeMenu(); }
    attributeChangedCallback() { this._syncAttrs(); }
    _syncAttrs() { this._btn.disabled = this.hasAttribute("disabled"); const al = this.getAttribute("aria-label"); if (al != null) this._btn.setAttribute("aria-label", al); }
    _opts() { return Array.from(this.querySelectorAll("option")); }
    _oval(o) { return o.hasAttribute("value") ? (o.getAttribute("value") ?? "") : (o.textContent || "").trim(); }
    _sync() {
      const opts = this._opts(); if (!opts.length) { this._lbl.textContent = ""; return; }
      let cur = this._hasValue ? opts.find((o) => this._oval(o) === this._value) : null;
      if (!cur) { cur = opts.find((o) => o.hasAttribute("selected")) || opts.find((o) => !o.hasAttribute("disabled")) || opts[0]; if (cur) this._value = this._oval(cur); }
      this._lbl.textContent = cur ? (cur.textContent || "").trim() : "";
    }
    get options() { return this._opts(); }
    get length() { return this._opts().length; }
    get value() { if (!this._hasValue && this._opts().length) this._sync(); return this._value; }
    set value(v) { this._value = v == null ? "" : String(v); this._hasValue = true; this._sync(); }
    get selectedIndex() { const opts = this._opts(); const v = this.value; return opts.findIndex((o) => this._oval(o) === v); }
    set selectedIndex(i) { const opts = this._opts(); if (i >= 0 && i < opts.length) this.value = this._oval(opts[i]); }
    get disabled() { return this.hasAttribute("disabled"); }
    set disabled(v) { if (v) this.setAttribute("disabled", ""); else this.removeAttribute("disabled"); }
    focus(o) { this._btn.focus(o); }
    _pick(opt) {
      closeMenu(); if (!opt || opt.hasAttribute("disabled")) return;
      const nv = this._oval(opt), ch = this.value !== nv; this.value = nv;
      if (ch) { this.dispatchEvent(new Event("input", { bubbles: true })); this.dispatchEvent(new Event("change", { bubbles: true })); }
      this._btn.focus();
    }
    _open() {
      closeMenu(); ensureStyle();
      const opts = this._opts(); if (!opts.length) return;
      const menu = document.createElement("div"); menu.className = "oc-themed-select-menu"; menu.setAttribute("role", "listbox");
      const items = []; let idx = -1; const curVal = this.value;
      const setAct = (n) => {
        if (!items.length) return;
        let i = ((n % items.length) + items.length) % items.length;
        for (let s = 0; s < items.length; s++) { if (!items[i].disabled) break; i = (i + 1) % items.length; }
        if (idx >= 0 && items[idx]) items[idx].el.classList.remove("active");
        idx = i; items[idx]?.el.classList.add("active"); items[idx]?.el.scrollIntoView({ block: "nearest" });
      };
      const addOpt = (opt) => {
        const isSel = this._oval(opt) === curVal, isDis = opt.hasAttribute("disabled");
        const row = document.createElement("div"); row.className = "oc-themed-select-item" + (isSel ? " selected" : "") + (isDis ? " disabled" : ""); row.setAttribute("role", "option"); row.setAttribute("aria-selected", isSel ? "true" : "false");
        const chk = document.createElement("span"); chk.className = "oc-themed-select-check"; chk.appendChild(makeSvg("0 0 12 12", "M2.5 6.2L5 8.7L9.5 3.5", "", "1.6"));
        const lbl = document.createElement("span"); lbl.className = "oc-themed-select-label"; lbl.textContent = (opt.textContent || "").trim();
        row.append(chk, lbl);
        const myIdx = items.length; items.push({ el: row, opt, disabled: isDis }); if (isSel) idx = myIdx;
        row.addEventListener("mouseenter", () => { if (!isDis) setAct(myIdx); });
        row.addEventListener("mousedown", (ev) => { ev.preventDefault(); ev.stopPropagation(); if (!isDis) this._pick(opt); });
        menu.appendChild(row);
      };
      for (const ch of Array.from(this.children)) {
        if (ch.tagName === "OPTGROUP") { const g = document.createElement("div"); g.className = "oc-themed-select-group"; g.textContent = ch.getAttribute("label") || ""; menu.appendChild(g); for (const o of Array.from(ch.children)) if (o.tagName === "OPTION") addOpt(o); }
        else if (ch.tagName === "OPTION") addOpt(ch);
      }
      const rect = this.getBoundingClientRect(), vw = window.innerWidth || 800, vh = window.innerHeight || 600;
      menu.style.minWidth = Math.max(Math.round(rect.width), 120) + "px";
      menu.style.maxWidth = Math.min(440, Math.max(220, vw - 16)) + "px";
      document.body.appendChild(menu);
      const mw = menu.offsetWidth, mh = menu.offsetHeight;
      menu.style.left = Math.max(6, Math.min(rect.left, vw - mw - 6)) + "px";
      menu.style.top = (rect.bottom + 4 + mh > vh && rect.top - 4 - mh > 6) ? (rect.top - 4 - mh) + "px" : Math.min(rect.bottom + 4, Math.max(6, vh - mh - 6)) + "px";
      activeMenu = menu; activeOwner = this; this.classList.add("oc-ts-open"); this._btn.setAttribute("aria-expanded", "true");
      setAct(idx >= 0 ? idx : 0);
      const onDown = (ev) => { const p = ev.composedPath ? ev.composedPath() : [ev.target]; if (!p.includes(menu) && !p.includes(this)) closeMenu(); };
      const onKey = (ev) => {
        if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closeMenu(); this._btn.focus(); }
        else if (ev.key === "ArrowDown") { ev.preventDefault(); ev.stopPropagation(); setAct(idx + 1); }
        else if (ev.key === "ArrowUp") { ev.preventDefault(); ev.stopPropagation(); setAct(idx - 1); }
        else if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ev.stopPropagation(); if (idx >= 0 && items[idx] && !items[idx].disabled) this._pick(items[idx].opt); }
        else if (ev.key === "Tab") closeMenu();
      };
      const onScroll = (ev) => { if (ev.target && menu.contains(ev.target)) return; closeMenu(); };
      document.addEventListener("mousedown", onDown, true); document.addEventListener("keydown", onKey, true); document.addEventListener("scroll", onScroll, true);
      window.addEventListener("blur", closeMenu); window.addEventListener("resize", closeMenu);
      cleanup = () => { document.removeEventListener("mousedown", onDown, true); document.removeEventListener("keydown", onKey, true); document.removeEventListener("scroll", onScroll, true); window.removeEventListener("blur", closeMenu); window.removeEventListener("resize", closeMenu); };
    }
  }
  customElements.define("allde-select", AlldeSelect);
})();
</script>
</body>
</html>`;
}

function createPanelController(vscode, handlers) {
	let panel = null;

	function post(msg) {
		if (panel) {
			try { void panel.webview.postMessage(msg); } catch { }
		}
	}

	function show() {
		if (panel) {
			panel.reveal();
			void handlers.pushState();
			return;
		}
		const nonce = crypto.randomBytes(16).toString('base64');
		panel = vscode.window.createWebviewPanel(
			'alldeCloudPanel',
			'云服务器',
			vscode.ViewColumn.Active,
			{ enableScripts: true, retainContextWhenHidden: true }
		);
		try {
			if (typeof vscode.ThemeIcon === 'function') {
				panel.iconPath = new vscode.ThemeIcon('cloud');
			}
		} catch { }
		let initialState = null;
		try { if (handlers && typeof handlers.getInitialState === 'function') initialState = handlers.getInitialState(); } catch { }
		panel.webview.html = buildPanelHtml(nonce, initialState);
		panel.onDidDispose(() => { panel = null; });
		panel.webview.onDidReceiveMessage(async (msg) => {
			try {
				if (msg.type === 'ready') await handlers.pushState();
				else if (msg.type === 'continuity') {
					let summary = '';
					let errorText = '';
					try {
						summary = await handlers.continuity(msg);
					} catch (cErr) {
						const rawErr = cErr && cErr.message ? cErr.message : String(cErr);
						errorText = '✖ ' + rawErr;
						if (String(msg.action || '').startsWith('resident')) {
							post({ type: 'residentLog', line: errorText });
						}
						post({ type: 'notice', kind: 'err', text: rawErr });
					} finally {
						post({ type: 'continuityDone', action: msg.action, summary, error: errorText, profileId: msg.profileId });
					}
				}
				else if (msg.type === 'selectProfile') await handlers.selectProfile(msg);
				else if (msg.type === 'createProfile') await handlers.createProfile(msg);
				else if (msg.type === 'deleteProfile') await handlers.deleteProfile(msg);
				else if (msg.type === 'deployCloud') await handlers.deployCloud(msg);
				else if (msg.type === 'saveSshConfig') await handlers.saveSshConfig(msg);
				else if (msg.type === 'testSshConnection') await handlers.testSshConnection(msg);
				else if (msg.type === 'controlRemote') await handlers.controlRemote(msg);
				else if (msg.type === 'pickSshKey') await handlers.pickSshKey();
				else if (msg.type === 'copyWinBootstrap') await handlers.copyWinBootstrap(msg);
				else if (msg.type === 'openWinRdpBootstrap') await handlers.openWinRdpBootstrap(msg);
				else if (msg.type === 'clearHostKey') await handlers.clearHostKey(msg);
				else if (msg.type === 'retestFastNode') await handlers.retestFastNode(msg);
				else if (msg.type === 'importProxyNodes') await handlers.importProxyNodes(msg);
				else if (msg.type === 'saveDirectConfig') await handlers.saveDirectConfig(msg);
				else if (msg.type === 'testDirectConnection') await handlers.testDirectConnection(msg);
				else if (msg.type === 'toggleCloud') await handlers.toggleCloud();
				else if (msg.type === 'syncNow') await handlers.syncAction('syncNow');
				else if (msg.type === 'pushAll') await handlers.syncAction('pushAll');
				else if (msg.type === 'pullAll') await handlers.syncAction('pullAll');
				else if (msg.type === 'ghRefresh') await handlers.ghRefresh(msg);
				else if (msg.type === 'ghSignIn') await handlers.ghSignIn();
				else if (msg.type === 'ghSaveToken') await handlers.ghSaveToken(msg);
				else if (msg.type === 'ghClearToken') await handlers.ghClearToken();
				else if (msg.type === 'ghCreateCodespace') await handlers.ghCreateCodespace(msg);
				else if (msg.type === 'ghStartCodespace') await handlers.ghStartCodespace(msg);
				else if (msg.type === 'ghStopCodespace') await handlers.ghStopCodespace(msg);
				else if (msg.type === 'ghDeleteCodespace') await handlers.ghDeleteCodespace(msg);
				else if (msg.type === 'ghAllDespace') await handlers.ghAllDespace(msg);
				else if (msg.type === 'ghSshCodespace') await handlers.ghSshCodespace(msg);
				else if (msg.type === 'ghDispatchAction') await handlers.ghDispatchAction(msg);
				else if (msg.type === 'ghCancelAction') await handlers.ghCancelAction(msg);
				else if (msg.type === 'ghInstallWorkflow') await handlers.ghInstallWorkflow();
				else if (msg.type === 'ghOpenUrl') await handlers.ghOpenUrl(msg);
			} catch (err) {
				post({ type: 'deployDone' });
				post({ type: 'notice', kind: 'err', text: err && err.message ? err.message : String(err) });
			}
		});
	}

	return {
		show,
		isOpen: () => !!panel,
		post,
		updateState: (payload) => post({ type: 'state', payload }),
		notify: (kind, text) => post({ type: 'notice', kind, text }),
		deployLog: (line, clear = false) => post({ type: 'deployLog', line, clear }),
		residentLog: (line) => post({ type: 'residentLog', line }),
		deployDone: () => post({ type: 'deployDone' }),
		dispose: () => { try { panel?.dispose(); } catch { } panel = null; }
	};
}

module.exports = { buildPanelHtml, createPanelController };
