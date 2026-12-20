'use strict';

const crypto = require('node:crypto');

function escapeHtml(s) {
	return String(s ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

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
	close: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/></svg>'
};

function safeBootJson(v) {
	return JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, (ch) => ({ '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029' })[ch]);
}

function buildPanelHtml(nonce, initialState = null) {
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

<!-- Single-row 38px native AllDe toolbar (parity with work.html & automations.html) -->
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
  <nav class="cw-tabs" role="tablist" aria-label="云服务器视图">
    <button class="tab active" role="tab" type="button" data-tab="servers" aria-selected="true" aria-current="page"><span>服务器</span><span id="cntServers" class="cw-count"></span></button>
    <button class="tab" role="tab" type="button" data-tab="github" aria-selected="false"><span>GitHub</span><span id="cntGithub" class="cw-count live hidden"></span></button>
    <button class="tab" role="tab" type="button" data-tab="continuity" aria-selected="false"><span>云端托管</span></button>
    <button class="tab" role="tab" type="button" data-tab="sync" aria-selected="false"><span>同步与日志</span></button>
    <button class="tab" role="tab" type="button" data-tab="local" aria-selected="false"><span>本机试跑</span></button>
  </nav>
  <span class="cw-spacer"></span>
  <button id="btnTopRefresh" class="icon-btn" type="button" title="刷新状态" aria-label="刷新状态">${ICONS.refresh}</button>
  <button id="btnToggle" type="button">${ICONS.play}<span>切换到云端</span></button>
</div>

<div class="cw-main">
  <!-- TAB 1: Servers (Master-Detail Split: Left Server List + Telemetry Dock | Right Persistent Flat Config Editor) -->
  <div id="pane-servers" class="pane active" role="tabpanel">
    <div class="cw-master">
      <div class="cw-pane-head">
        <span class="cw-sec-label">服务器节点</span>
        <span class="cw-spacer"></span>
        <button id="btnAddServer" class="sm ghost" type="button">${ICONS.plus}<span>新建</span></button>
      </div>
      <div class="cw-scroll">
        <div id="profileList" class="master-list">
          <div class="empty">暂无已保存的服务器，请在右侧填写并一键部署</div>
        </div>
      </div>
      <div class="cw-telemetry-dock" aria-label="当前节点运行状态">
        <div id="healthMeta" class="status-banner">未连接</div>
        <div class="telemetry">
          <div class="tel-cell"><div class="tel-k">平台 / 通道</div><div class="tel-v" id="mPlatform">-</div></div>
          <div class="tel-cell"><div class="tel-k">内存占用</div><div class="tel-v" id="mMem">-</div></div>
          <div class="tel-cell"><div class="tel-k">云端宿主</div><div class="tel-v" id="mVscode">-</div></div>
          <div class="tel-cell"><div class="tel-k">活跃隧道</div><div class="tel-v" id="mTunnels">-</div></div>
        </div>
      </div>
    </div>

    <div class="cw-detail">
      <div class="cw-pane-head">
        <span class="cw-pane-title">${ICONS.server}<span id="detailTitle" class="ellipsis">连接与部署</span></span>
        <div class="seg" role="group" aria-label="连接方式">
          <button id="segSsh" class="active" type="button">SSH 托管</button>
          <button id="segDirect" type="button">直连</button>
        </div>
        <span class="cw-spacer"></span>
        <div id="sshQuickActions" class="row">
          <button id="btnTestSsh" class="sm ghost" type="button">测试连接</button>
          <button id="btnRestartRemote" class="sm ghost" type="button">${ICONS.refresh}<span>重启</span></button>
          <button id="btnStopRemote" class="sm ghost" type="button">${ICONS.stop}<span>停止</span></button>
          <button id="btnLogsRemote" class="sm ghost" type="button">${ICONS.log}<span>远端日志</span></button>
        </div>
      </div>

      <div class="cw-pane-body">
        <div class="cw-form-max">
          <!-- SSH Form -->
          <div id="formSsh" class="cw-section">
            <div class="cw-section">
              <div class="cw-sec-label">基本信息与环境预设</div>
              <div id="presetBar" class="preset-bar" role="group" aria-label="服务器环境快捷预设">
                <span class="preset-label">快速适配：</span>
                <button type="button" class="chip" data-preset="linux-root" title="LightNode / 腾讯云 / 阿里云 / Vultr 等标准 Linux 服务器">Linux 通用</button>
                <button type="button" class="chip" data-preset="windows-admin" title="LightNode / 腾讯云 / 阿里云等 Windows Server 2019/2022/2025">Windows 云服务器</button>
                <button type="button" class="chip" data-preset="linux-ubuntu" title="腾讯云 Ubuntu / GCP 等默认非 root 账号">Ubuntu (ubuntu)</button>
                <button type="button" class="chip" data-preset="aws-ec2" title="AWS EC2 / Lightsail 私钥登录">AWS EC2</button>
                <button type="button" class="chip" data-preset="oracle-oci" title="Oracle 甲骨文云 opc 私钥登录（x64 / ARM64）">甲骨文 OCI</button>
              </div>

              <div id="winBootstrapCard" class="win-guide hidden">
                <div class="win-guide-title">Windows 云服务器首次接入引导（仅需 1 次，之后均在 AllDe 内一键完成）</div>
                <p class="win-guide-desc">新开机的 Windows Server 默认未开启 22 端口。先填好下方 IP 与密码，点击「打开远程桌面并复制初始化命令」，进入远程桌面打开 <strong>PowerShell（管理员）</strong> 粘贴回车一次（约 3 秒启用 OpenSSH 并设为开机自启），随后返回此处点「一键部署并连接」即可。</p>
                <div class="row">
                  <button type="button" id="btnWinRdpBootstrap" class="sm">${ICONS.laptop}<span>打开远程桌面并复制初始化命令</span></button>
                  <button type="button" id="btnCopyWinCmd" class="sm ghost"><span>仅复制初始化命令</span></button>
                </div>
                <details class="cw-details">
                  <summary>查看初始化 PowerShell 命令（支持 Windows Server 2016/2019/2022/2025 中英文版）</summary>
                  <div id="winBootstrapPreview" class="win-cmd"></div>
                </details>
              </div>

              <div class="grid2">
                <div class="field">
                  <label for="profileName">服务器名称</label>
                  <input id="profileName" type="text" placeholder="例如 LightNode 台北 / 腾讯云服务器">
                </div>
                <div class="field">
                  <label for="sshTransport">连接通道</label>
                  <select id="sshTransport">
                    <option value="ssh-tunnel">内建 SSH 加密隧道（免开端口/免 HTTPS，推荐）</option>
                    <option value="direct">直连服务器 8760 端口（自动放行系统防火墙）</option>
                  </select>
                </div>
              </div>
            </div>

            <div class="cw-section">
              <div class="cw-sec-label">SSH 地址与认证</div>
              <div class="grid3">
                <div class="field">
                  <label for="sshHost">IP 或域名</label>
                  <input id="sshHost" type="text" placeholder="1.2.3.4 或 user@host:22">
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
                  <select id="sshAuthType">
                    <option value="password">SSH 密码（加密保存）</option>
                    <option value="key">SSH 私钥文件</option>
                  </select>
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
            </div>

            <div class="cw-section">
              <details class="cw-details">
                <summary>高级参数（远端目录、服务端口与同步策略）</summary>
                <div class="grid3 cw-details-body">
                  <div class="field">
                    <label for="remoteDir">远端安装目录</label>
                    <input id="remoteDir" type="text" value="/opt/allde-cloud">
                  </div>
                  <div class="field">
                    <label for="syncMode">同步策略</label>
                    <select id="syncMode">
                      <option value="bidirectional">实时双向同步（推荐）</option>
                      <option value="pull-only">以云端为主</option>
                      <option value="manual">手动同步</option>
                    </select>
                  </div>
                  <div class="field">
                    <label for="remotePort">服务端口</label>
                    <input id="remotePort" type="number" value="8760" min="1024" max="65530">
                  </div>
                </div>
              </details>
            </div>
          </div>

          <!-- Direct URL + Token Form -->
          <div id="formDirect" class="cw-section hidden">
            <div class="cw-sec-label">直连端点配置</div>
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
            <div class="grid2">
              <div class="field">
                <label for="syncModeDirect">同步策略</label>
                <select id="syncModeDirect">
                  <option value="bidirectional">实时双向同步</option>
                  <option value="pull-only">以云端为主</option>
                  <option value="manual">手动同步</option>
                </select>
              </div>
              <div class="field field-check">
                <label class="check-row"><input id="allowInsecureTls" type="checkbox"><span>允许自签名 HTTPS 证书</span></label>
              </div>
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
  </div>

  <!-- TAB 2: GitHub Cloud (Subbar + Two-Column Native Split: Codespaces | Actions) -->
  <div id="pane-github" class="pane pane-col" role="tabpanel">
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
              <select id="csMachine">
                <option value="">自动（2 核免费）</option>
                <option value="basicLinux32gb">2 核 · 8 GB</option>
                <option value="standardLinux32gb">4 核 · 16 GB</option>
              </select>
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

  <!-- TAB 3: Cloud Continuity & Hosting (Flat Settings Sheet matching automations.html panel-sched) -->
  <div id="pane-continuity" class="pane pane-scroll" role="tabpanel">
    <div class="cw-sheet">
      <div class="cw-section">
        <div class="cw-section-head">
          <span class="cw-sec-label">常驻工作台</span>
          <button class="sm ghost" type="button" data-cloud-action="residentHelp">部署说明</button>
        </div>
        <div class="setting-line">
          <div>
            <strong>安装与更新</strong>
            <p>使用当前选中的 Linux SSH 节点。首次部署后在服务器确认项目信任和模型，再启用常驻；更新不会中断运行中的实例。</p>
          </div>
          <div class="row">
            <button class="primary" type="button" data-cloud-action="residentDeploy">SSH 部署 / 更新</button>
            <button type="button" data-cloud-action="residentEnable">启用常驻</button>
            <button class="ghost" type="button" data-cloud-action="residentStatus">检查状态</button>
          </div>
        </div>
        <div class="setting-line">
          <div>
            <strong>离线部署包</strong>
            <p>导出 Windows 完整桌面或 Linux 组装包，不包含本机账号、项目与聊天记录。</p>
          </div>
          <button type="button" data-cloud-action="residentKit">导出部署包</button>
        </div>
        <div class="setting-line">
          <div>
            <strong>连接服务器上的 AllDe</strong>
            <p>电脑和手机打开同一项目，共享服务器的原生对话、工具与子智能体；关闭浏览器不退出服务器工作台。</p>
          </div>
          <button type="button" data-cloud-action="residentOpen">打开工作台</button>
        </div>
        <p class="continuity-hint">请从该入口发起常驻任务；不会接续本机进行中的回合，也不会把 SSH 文件同步服务当作完整工作台。</p>
      </div>

      <div class="cw-section">
        <div class="cw-section-head">
          <span class="cw-sec-label">仅文字托管</span>
          <button class="sm ghost" type="button" data-cloud-action="jobs">${ICONS.log}<span>记录与停止</span></button>
        </div>
        <div class="setting-line">
          <div>
            <strong>离线纯文字对话托管</strong>
            <p>在云端工作区启用后，指定模型接收纯文字消息即可关闭电脑；工具与附件仍需在线窗口。</p>
          </div>
          <button type="button" data-cloud-action="chat">管理托管</button>
        </div>
        <p class="continuity-hint">重连后在原对话发送「取回云端答复」即可查看最近一次结果，不重复调用模型；终止生成请使用「记录与停止」。</p>
      </div>

      <div class="cw-section">
        <div class="cw-sec-label">迁移与服务版本</div>
        <div class="setting-line">
          <div>
            <strong>聊天库与偏好设置加密迁移</strong>
            <p>在本地窗口加密备份聊天记录、设置与快捷键（可选模型、MCP 与任务配置），换机后凭同一口令恢复。</p>
          </div>
          <div class="row">
            <button type="button" data-cloud-action="backup">加密备份</button>
            <button class="ghost" type="button" data-cloud-action="restore">恢复</button>
          </div>
        </div>
        <div class="setting-line">
          <div>
            <strong>跟随桌面版自动升级</strong>
            <p>仅限已授权的 SSH 托管节点。切入云端前自动核对版本，有活动连接或托管任务时自动暂缓。</p>
            <code id="releasePair"></code>
          </div>
          <button type="button" id="followBuild" data-cloud-action="follow">开启</button>
        </div>
      </div>

      <div id="jobSummary" class="ledger" role="status" aria-live="polite"></div>
    </div>
  </div>

  <!-- TAB 4: Sync & Logs (Subbar + Mapping Strip + Full-Height Terminal Log) -->
  <div id="pane-sync" class="pane pane-col" role="tabpanel">
    <div class="cw-pane-head">
      <span class="cw-pane-title">${ICONS.sync}<span>项目文件实时同步</span></span>
      <span id="syncMeta" class="muted tabular">待机</span>
      <span class="cw-spacer"></span>
      <div class="row">
        <button id="btnSyncNow" class="primary sm" type="button">${ICONS.sync}<span>立即同步</span></button>
        <button id="btnPushAll" class="sm" type="button">${ICONS.upload}<span>全部推送</span></button>
        <button id="btnPullAll" class="sm" type="button">${ICONS.download}<span>全部拉取</span></button>
      </div>
    </div>
    <div id="mappingInfo" class="sync-map-bar">当前工作区：-</div>
    <div id="syncLog" class="logbox fill"><div class="muted">暂无同步记录</div></div>
  </div>

  <!-- TAB 5: Local Built-in Cloud Test -->
  <div id="pane-local" class="pane pane-scroll" role="tabpanel">
    <div class="cw-sheet">
      <div class="cw-section">
        <div class="cw-section-head">
          <span class="cw-sec-label">本机内置云端试跑</span>
          <span id="localTestBadge" class="tag">未启动</span>
        </div>
        <div class="setting-line">
          <div>
            <strong>免 VPS 本地云端回路体验</strong>
            <p>直接在本机后台启动内置 AllDe Cloud Server 并自动填入连接令牌，用于完整验证云端模式切换与文件实时双向同步。</p>
            <code id="localTestStatus">状态：未启动</code>
          </div>
          <div class="row">
            <button id="btnStartLocalTest" class="primary" type="button">${ICONS.play}<span>启动并自动填入</span></button>
            <button id="btnStopLocalTest" type="button">${ICONS.stop}<span>停止试跑</span></button>
          </div>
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
  let activeTab = 'servers';
  let connMode = 'ssh';
  let userSelectedMode = false;
  let currentPreset = '';
  let currentPlatform = 'auto';
  let hydratedFormSig = '';
  let lastState = null;
  let noticeTimer = 0;

  const cloudActions = [...document.querySelectorAll('[data-cloud-action]')];
  cloudActions.forEach(button => button.addEventListener('click', () => {
    cloudActions.forEach(b => b.disabled = true);
    $('jobSummary').textContent = '处理中…';
    vscode.postMessage({ type: 'continuity', action: button.dataset.cloudAction, profileId: lastState?.profileId });
  }));
  window.addEventListener('message', event => {
    if (event.data?.type !== 'continuityDone') return;
    cloudActions.forEach(b => b.disabled = false);
    if (event.data.profileId === lastState?.profileId) $('jobSummary').textContent = event.data.summary || '';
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
  }
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  function setConnMode(mode, byUser) {
    connMode = mode;
    if (byUser) userSelectedMode = true;
    const isSsh = mode === 'ssh';
    $('segSsh').classList.toggle('active', isSsh);
    $('segDirect').classList.toggle('active', !isSsh);
    $('formSsh').classList.toggle('hidden', !isSsh);
    $('formDirect').classList.toggle('hidden', isSsh);
    $('footSsh').classList.toggle('hidden', !isSsh);
    $('footDirect').classList.toggle('hidden', isSsh);
    $('sshQuickActions').classList.toggle('hidden', !isSsh);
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

  function updatePlatformUi() {
    const win = isWindowsSelected();
    $('winBootstrapCard').classList.toggle('hidden', !win);
    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === currentPreset);
    });
  }

  const PRESET_DEFS = {
    'linux-root': { platform: 'linux', user: 'root', auth: 'password', dir: '/opt/allde-cloud' },
    'windows-admin': { platform: 'windows', user: 'Administrator', auth: 'password', dir: 'C:/AllDe-Cloud' },
    'linux-ubuntu': { platform: 'linux', user: 'ubuntu', auth: 'password', dir: '/opt/allde-cloud' },
    'aws-ec2': { platform: 'linux', user: 'ubuntu', auth: 'key', dir: '/opt/allde-cloud' },
    'oracle-oci': { platform: 'linux', user: 'opc', auth: 'key', dir: '/opt/allde-cloud' }
  };

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.preset;
      const def = PRESET_DEFS[key];
      if (!def) return;
      currentPreset = key;
      currentPlatform = def.platform;
      $('sshUser').value = def.user;
      $('sshAuthType').value = def.auth;
      const curDir = ($('remoteDir').value || '').trim();
      if (!curDir || curDir === '/opt/allde-cloud' || /^C:[\\\\/]AllDe-Cloud$/i.test(curDir)) {
        $('remoteDir').value = def.dir;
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
    const raw = $('sshHost').value.trim();
    const at = raw.lastIndexOf('@');
    if (at > 0 && !/^https?:\\/\\//i.test(raw)) {
      const u = raw.slice(0, at).replace(/^ssh\\s+/i, '').trim();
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
    if (clear) el.textContent = '';
    el.textContent += (el.textContent ? '\\n' : '') + line;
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
      remoteDir: $('remoteDir').value.trim() || (win ? 'C:/AllDe-Cloud' : '/opt/allde-cloud'),
      remotePort: Number($('remotePort').value) || 8760,
      syncMode: $('syncMode').value
    };
  }

  function renderProfiles(state) {
    const listEl = $('profileList');
    listEl.onkeydown = event => {
      if (event.target.matches('[data-select-profile]') && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        event.target.click();
      }
    };
    const profiles = Array.isArray(state.profiles) ? state.profiles : [];
    $('cntServers').textContent = profiles.length ? String(profiles.length) : '';
    if (!profiles.length) {
      listEl.innerHTML = '<div class="empty">暂无已保存的服务器，请在右侧填写并一键部署</div>';
      return;
    }
    listEl.innerHTML = profiles.map((p) => {
      const selected = p.id === state.profileId;
      const hostDisp = p.sshHost && p.sshHost !== '0.0.0.0' ? p.sshHost : '待配置地址';
      const endpoint = p.transport === 'direct' ? (p.serverUrl || '待配置地址') : ((p.sshUser || 'root') + '@' + hostDisp + ':' + (p.sshPort || 22));
      const modeTag = p.transport === 'direct' ? '直连' : 'SSH';
      const dotCls = selected && state.health && state.health.ok ? 'ok' : selected ? 'accent' : '';
      return '<div class="list-row clickable ' + (selected ? 'selected' : '') + '" data-select-profile="' + esc(p.id) + '" tabindex="0" aria-current="' + (selected ? 'true' : 'false') + '">'
        + '<div class="list-main">'
        + '<span class="dot ' + dotCls + '"></span>'
        + '<div class="list-text"><div class="list-title">' + esc(p.name || p.id) + '</div><div class="list-sub">' + esc(endpoint) + '</div></div>'
        + '</div>'
        + '<div class="row">'
        + '<span class="tag">' + modeTag + '</span>'
        + (profiles.length > 1 ? '<button type="button" class="danger-text icon-btn sm row-del" data-delete-profile="' + esc(p.id) + '" title="删除">${ICONS.trash}</button>' : '')
        + '</div>'
        + '</div>';
    }).join('');

    listEl.querySelectorAll('[data-select-profile]').forEach((row) => {
      row.addEventListener('click', (ev) => {
        if (ev.target.closest('[data-delete-profile]')) return;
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
      $('cntGithub').classList.add('hidden');
      return;
    }
    const repoList = $('ghRepoList');
    const repos = Array.isArray(gh.repos) ? gh.repos : [];
    repoList.innerHTML = repos.map((r) => '<option value="' + esc(r.fullName) + '"></option>').join('');

    if (gh.authenticated && gh.user) {
      const srcLabel = gh.authSource === 'token' ? 'Token' : gh.authSource === 'gh-cli' ? 'gh CLI' : 'VS Code';
      $('ghAuthStatus').innerHTML = '<span class="dot ok"></span><span>已登录 <strong class="mono">@' + esc(gh.user.login) + '</strong> <span class="muted">(' + srcLabel + ')</span></span>';
      $('btnGhSignIn').classList.add('hidden');
    } else {
      $('ghAuthStatus').innerHTML = '<span class="dot"></span><span>未登录 GitHub' + (gh.authError ? ' <span class="err">(' + esc(gh.authError) + ')</span>' : '') + '</span>';
      $('btnGhSignIn').classList.remove('hidden');
    }

    if (gh.activeRepo && document.activeElement !== $('csRepo') && !$('csRepo').value) $('csRepo').value = gh.activeRepo;
    if (gh.activeRepo && document.activeElement !== $('actRepo') && !$('actRepo').value) $('actRepo').value = gh.activeRepo;
    if (gh.activeBranch && document.activeElement !== $('actBranch')) $('actBranch').value = gh.activeBranch;

    // Codespaces
    const csErr = $('csError');
    if (gh.codespacesError) {
      csErr.textContent = gh.codespacesError;
      csErr.classList.remove('hidden');
    } else {
      csErr.classList.add('hidden');
    }

    const csList = $('csList');
    const list = Array.isArray(gh.codespaces) ? gh.codespaces : [];
    const runs = Array.isArray(gh.runs) ? gh.runs : [];
    const liveCount = list.filter((c) => c.state === 'Available').length + runs.filter((r) => r.status !== 'completed').length;
    $('cntGithub').textContent = liveCount ? String(liveCount) : '';
    $('cntGithub').classList.toggle('hidden', !liveCount);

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

    // Actions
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
      $('jobSummary').textContent = '';
    }
    $('releasePair').textContent = (state.profileName || '当前节点') + '  ·  桌面 ' + (state.localBuild || '未标记') + '  /  云端 ' + (String(state.health?.desktopBuild || '').slice(0, 10) || '未识别');
    $('followBuild').textContent = state.followBuild ? '已开启 · 关闭' : '开启';
    $('followBuild').setAttribute('aria-pressed', String(!!state.followBuild));
    $('detailTitle').textContent = state.profileName || '连接与部署';

    const isCloud = !!state.isCloudMode;
    const cleanHost = state.sshHost && state.sshHost !== '0.0.0.0' ? state.sshHost : '';
    $('topDot').className = 'dot ' + (isCloud ? 'ok' : 'accent');
    $('topModeText').textContent = isCloud ? '云端运行' : '本地运行';
    $('topTarget').textContent = cleanHost ? ('· ' + cleanHost) : (state.serverUrl ? ('· ' + state.serverUrl) : '');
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
      hydratedFormSig = formSig;
      currentPreset = state.providerPreset || '';
      currentPlatform = state.serverPlatform || 'auto';
      if (document.activeElement !== $('profileName')) $('profileName').value = state.profileName || '默认云服务器';
      if (document.activeElement !== $('sshHost')) $('sshHost').value = cleanHost;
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

    // Local test
    const lt = state.localTest;
    $('localTestBadge').textContent = lt && lt.running ? '运行中' : '未启动';
    $('localTestBadge').className = 'tag ' + (lt && lt.running ? 'ok' : '');
    $('localTestStatus').textContent = lt && lt.running
      ? ('服务地址：' + lt.serverUrl + '（令牌已自动填入，点击右上角「切换到云端」即可体验）')
      : '状态：未启动';

    // Telemetry
    const h = state.health;
    if (h && h.ok) {
      const via = state.sshTunnelActive ? 'SSH 隧道' : '直连';
      $('healthMeta').textContent = '在线 · ' + via + ' · 运行 ' + (h.uptimeSec || 0) + 's';
      $('healthMeta').className = 'status-banner is-ok';
      $('mPlatform').textContent = (h.platform || '?') + '/' + (h.arch || '?') + ' (' + via + ')';
      $('mMem').textContent = h.memory ? (h.memory.usedPercent + '% · ' + (h.memory.usedBytes / 1073741824).toFixed(1) + '/' + (h.memory.totalBytes / 1073741824).toFixed(1) + 'G') : '-';
      $('mVscode').textContent = h.vscodeServer && h.vscodeServer.ready ? ('就绪 v' + (h.vscodeServer.version || '')) : (h.vscodeServer && h.vscodeServer.running ? '准备中' : '未启用');
      $('mTunnels').textContent = String(h.activeTunnels ?? 0);
    } else {
      $('healthMeta').textContent = state.healthError ? ('未连接：' + state.healthError) : '未连接';
      $('healthMeta').className = 'status-banner' + (state.healthError ? ' is-err' : '');
      $('mPlatform').textContent = '-';
      $('mMem').textContent = '-';
      $('mVscode').textContent = '-';
      $('mTunnels').textContent = '-';
    }

    // Sync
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

  $('btnSaveDirect').addEventListener('click', () => {
    vscode.postMessage({
      type: 'saveDirectConfig',
      profileId: lastState ? lastState.profileId : 'default',
      profileName: $('profileName').value.trim(),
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

  $('btnStartLocalTest').addEventListener('click', () => vscode.postMessage({ type: 'startLocalTest' }));
  $('btnStopLocalTest').addEventListener('click', () => vscode.postMessage({ type: 'stopLocalTest' }));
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
    if (msg.type === 'deployDone') setBusy(false);
    if (msg.type === 'pickedKey' && msg.path) { $('sshKeyPath').value = msg.path; }
  });

  const bootState = ${initialState ? safeBootJson(initialState) : 'null'};
  if (bootState) { try { applyState(bootState); } catch { } }
  vscode.postMessage({ type: 'ready' });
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
					try { summary = await handlers.continuity(msg); }
					finally { post({ type: 'continuityDone', summary, profileId: msg.profileId }); }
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
				else if (msg.type === 'saveDirectConfig') await handlers.saveDirectConfig(msg);
				else if (msg.type === 'testDirectConnection') await handlers.testDirectConnection(msg);
				else if (msg.type === 'startLocalTest') await handlers.startLocalTest();
				else if (msg.type === 'stopLocalTest') await handlers.stopLocalTest();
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
		post,
		updateState: (payload) => post({ type: 'state', payload }),
		notify: (kind, text) => post({ type: 'notice', kind, text }),
		deployLog: (line, clear = false) => post({ type: 'deployLog', line, clear }),
		deployDone: () => post({ type: 'deployDone' }),
		dispose: () => { try { panel?.dispose(); } catch { } panel = null; }
	};
}

module.exports = { createPanelController, buildPanelHtml, escapeHtml };
