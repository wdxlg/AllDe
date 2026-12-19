'use strict';

const crypto = require('node:crypto');

function escapeHtml(s) {
	return String(s ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

const ICONS = {
	cloud: '<svg class="ico" viewBox="0 0 16 16"><path d="M4.5 12.5h7.25a2.75 2.75 0 0 0 .45-5.46A4 4 0 0 0 4.4 6.2 2.75 2.75 0 0 0 4.5 12.5z"/></svg>',
	server: '<svg class="ico" viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="4.5" rx="1"/><rect x="2" y="9" width="12" height="4.5" rx="1"/><circle cx="4.5" cy="4.75" r="0.6" fill="currentColor"/><circle cx="4.5" cy="11.25" r="0.6" fill="currentColor"/></svg>',
	github: '<svg class="ico" viewBox="0 0 16 16"><path d="M8 1.75a6.25 6.25 0 0 0-1.98 12.18c.31.06.43-.13.43-.3v-1.15c-1.74.38-2.11-.74-2.11-.74-.28-.72-.7-.91-.7-.91-.57-.39.04-.38.04-.38.63.04.96.65.96.65.56.96 1.47.68 1.83.52.06-.4.22-.68.4-.84-1.39-.16-2.85-.7-2.85-3.1 0-.68.24-1.24.65-1.68-.07-.16-.28-.8.06-1.66 0 0 .53-.17 1.72.64a6 6 0 0 1 3.14 0c1.19-.81 1.72-.64 1.72-.64.34.86.13 1.5.06 1.66.4.44.65 1 .65 1.68 0 2.41-1.46 2.94-2.86 3.1.22.19.42.57.42 1.15v1.7c0 .17.12.36.43.3A6.25 6.25 0 0 0 8 1.75z" fill="currentColor" stroke="none"/></svg>',
	play: '<svg class="ico" viewBox="0 0 16 16"><polygon points="4.5,3 13,8 4.5,13" fill="currentColor" stroke="none"/></svg>',
	stop: '<svg class="ico" viewBox="0 0 16 16"><rect x="3.5" y="3.5" width="9" height="9" rx="1" fill="currentColor" stroke="none"/></svg>',
	refresh: '<svg class="ico" viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.46-3.54M13 2.5v2.5h-2.5"/></svg>',
	plus: '<svg class="ico" viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>',
	trash: '<svg class="ico" viewBox="0 0 16 16"><path d="M3 4.5h10M6 4.5V3h4v1.5M5 4.5l.5 8.5h5l.5-8.5"/></svg>',
	terminal: '<svg class="ico" viewBox="0 0 16 16"><rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1"/><path d="M4.5 6l2.5 2-2.5 2M8.5 10h3"/></svg>',
	external: '<svg class="ico" viewBox="0 0 16 16"><path d="M9.5 2.5h4v4M13.5 2.5L7.5 8.5M12 9.5v3a1 1 0 0 1-1 1h-7.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3"/></svg>',
	sync: '<svg class="ico" viewBox="0 0 16 16"><path d="M12.5 6.5A4.75 4.75 0 0 0 4 4.8M12.5 3.5v3h-3M3.5 9.5A4.75 4.75 0 0 0 12 11.2M3.5 12.5v-3h3"/></svg>',
	upload: '<svg class="ico" viewBox="0 0 16 16"><path d="M8 11.5V3.5M4.5 7L8 3.5 11.5 7M3 13h10"/></svg>',
	download: '<svg class="ico" viewBox="0 0 16 16"><path d="M8 3.5v8M4.5 8L8 11.5 11.5 8M3 13h10"/></svg>',
	key: '<svg class="ico" viewBox="0 0 16 16"><circle cx="5.5" cy="6.5" r="2.5"/><path d="M7.5 8.5L13 14M10.5 11.5l1.5-1.5"/></svg>',
	laptop: '<svg class="ico" viewBox="0 0 16 16"><rect x="2.5" y="3" width="11" height="8" rx="1"/><path d="M1 12.5h14"/></svg>',
	log: '<svg class="ico" viewBox="0 0 16 16"><path d="M3 4h10M3 8h7M3 12h9"/></svg>',
	bolt: '<svg class="ico" viewBox="0 0 16 16"><polygon points="9,1.5 3.5,9 7.8,9 7,14.5 12.5,7 8.2,7" fill="currentColor" stroke="none"/></svg>'
};

function buildPanelHtml(nonce) {
	return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AllDe 云服务器</title>
<style>
  :root {
    --bg: var(--vscode-editor-background, #1e1e1e);
    --surface: var(--vscode-sideBar-background, #252526);
    --fg: var(--vscode-foreground, #cccccc);
    --muted: var(--vscode-descriptionForeground, #8c8c8c);
    --border: var(--vscode-panel-border, rgba(128,128,128,0.28));
    --hover: var(--vscode-list-hoverBackground, rgba(255,255,255,0.05));
    --selected: var(--vscode-list-activeSelectionBackground, rgba(0,122,204,0.22));
    --input-bg: var(--vscode-input-background, #3c3c3c);
    --input-fg: var(--vscode-input-foreground, #cccccc);
    --input-border: var(--vscode-input-border, rgba(128,128,128,0.35));
    --focus: var(--vscode-focusBorder, #007fd4);
    --btn-bg: var(--vscode-button-background, #0e639c);
    --btn-fg: var(--vscode-button-foreground, #ffffff);
    --btn-hover: var(--vscode-button-hoverBackground, #1177bb);
    --btn2-bg: var(--vscode-button-secondaryBackground, #3a3d41);
    --btn2-fg: var(--vscode-button-secondaryForeground, #ffffff);
    --btn2-hover: var(--vscode-button-secondaryHoverBackground, #45494e);
    --ok: var(--vscode-testing-iconPassed, #73c991);
    --warn: var(--vscode-editorWarning-foreground, #cca700);
    --err: var(--vscode-testing-iconFailed, #f14c4c);
    --font: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    --mono: var(--vscode-editor-font-family, Consolas, "Courier New", monospace);
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: var(--bg); color: var(--fg); font-family: var(--font); font-size: 13px; line-height: 1.45; }
  .ico { width: 14px; height: 14px; stroke: currentColor; stroke-width: 1.35; fill: none; stroke-linecap: round; stroke-linejoin: round; flex-shrink: 0; vertical-align: -2px; }

  /* Top bar */
  .topbar {
    position: sticky; top: 0; z-index: 10;
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 10px 20px; background: var(--bg); border-bottom: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .brand-title { font-size: 13px; font-weight: 600; white-space: nowrap; }
  .sep { width: 1px; height: 14px; background: var(--border); flex-shrink: 0; }
  .status-inline { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; background: var(--muted); }
  .dot.ok { background: var(--ok); }
  .dot.warn { background: var(--warn); }
  .dot.err { background: var(--err); }
  .dot.accent { background: var(--focus); }

  /* Tabs - VS Code native underline tabs */
  .tabbar {
    display: flex; align-items: center; gap: 2px;
    padding: 0 20px; border-bottom: 1px solid var(--border); background: var(--bg);
  }
  .tab {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 9px 12px; border: none; border-bottom: 2px solid transparent;
    background: transparent; color: var(--muted); font-family: inherit; font-size: 12px; font-weight: 500;
    cursor: pointer; border-radius: 0; margin-bottom: -1px;
  }
  .tab:hover { color: var(--fg); background: transparent; }
  .tab.active { color: var(--fg); border-bottom-color: var(--focus); }

  /* Main container */
  .main { max-width: 920px; margin: 0 auto; padding: 16px 20px 36px; }
  .pane { display: none; }
  .pane.active { display: block; }

  /* Notice bar */
  .notice {
    display: none; align-items: center; justify-content: space-between; gap: 10px;
    margin-bottom: 14px; padding: 7px 12px; font-size: 12px;
    background: var(--surface); border: 1px solid var(--border); border-left: 3px solid var(--focus);
  }
  .notice.show { display: flex; }
  .notice.ok { border-left-color: var(--ok); }
  .notice.err { border-left-color: var(--err); color: var(--err); }

  /* Sections */
  .section { margin-bottom: 18px; }
  .section-head {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding-bottom: 6px; margin-bottom: 10px; border-bottom: 1px solid var(--border);
  }
  .section-title {
    display: inline-flex; align-items: center; gap: 6px;
    font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted);
  }

  /* Buttons */
  .row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .row-between { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  button {
    display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    height: 26px; padding: 0 10px; border: 1px solid transparent; border-radius: 2px;
    background: var(--btn-bg); color: var(--btn-fg); font-family: inherit; font-size: 12px; font-weight: 400;
    cursor: pointer; white-space: nowrap;
  }
  button:hover:not(:disabled) { background: var(--btn-hover); }
  button.secondary { background: var(--btn2-bg); color: var(--btn2-fg); }
  button.secondary:hover:not(:disabled) { background: var(--btn2-hover); }
  button.ghost { background: transparent; color: var(--fg); border-color: transparent; padding: 0 6px; }
  button.ghost:hover:not(:disabled) { background: var(--hover); }
  button.outline { background: transparent; color: var(--fg); border-color: var(--border); }
  button.outline:hover:not(:disabled) { background: var(--hover); }
  button.danger-text { background: transparent; color: var(--err); border-color: transparent; padding: 0 6px; }
  button.danger-text:hover:not(:disabled) { background: var(--hover); }
  button.danger-btn { background: transparent; color: var(--err); border: 1px solid var(--err); }
  button.danger-btn:hover:not(:disabled) { background: rgba(241,76,76,0.12); }
  button.icon-only { width: 26px; padding: 0; }
  button:disabled { opacity: 0.45; cursor: not-allowed; }

  /* Segmented control */
  .seg { display: inline-flex; border: 1px solid var(--border); border-radius: 2px; overflow: hidden; }
  .seg button { height: 24px; border: none; border-radius: 0; background: transparent; color: var(--muted); padding: 0 10px; }
  .seg button.active { background: var(--selected); color: var(--fg); }

  /* Forms */
  .grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 14px; }
  .grid3 { display: grid; grid-template-columns: 2fr 1fr 90px; gap: 10px 14px; }
  @media (max-width: 640px) { .grid2, .grid3 { grid-template-columns: 1fr; } }
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .field label { font-size: 11px; color: var(--muted); }
  input[type="text"], input[type="password"], input[type="number"], select {
    height: 26px; width: 100%; padding: 0 8px; border-radius: 2px;
    border: 1px solid var(--input-border); background: var(--input-bg); color: var(--input-fg);
    font-family: inherit; font-size: 12px; outline: none;
  }
  input:focus, select:focus { border-color: var(--focus); }
  .input-row { display: flex; gap: 6px; }
  .input-row input { flex: 1; min-width: 0; }
  .check-row { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--fg); cursor: pointer; height: 26px; }
  .chip { height: 22px; padding: 0 7px; font-size: 11px; background: var(--surface); color: var(--muted); border: 1px solid var(--border); border-radius: 2px; }
  .chip:hover { color: var(--fg); background: var(--hover); }

  /* VS Code native list */
  .list { border: 1px solid var(--border); border-radius: 2px; background: var(--surface); }
  .list-row {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 7px 10px; border-bottom: 1px solid var(--border);
  }
  .list-row:last-child { border-bottom: none; }
  .list-row.clickable { cursor: pointer; }
  .list-row.clickable:hover { background: var(--hover); }
  .list-row.selected { background: var(--selected); }
  .list-main { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; }
  .list-text { min-width: 0; flex: 1; }
  .list-title { font-size: 12px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .list-sub { font-size: 11px; color: var(--muted); font-family: var(--mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tag {
    display: inline-block; padding: 1px 6px; font-size: 11px; border-radius: 2px;
    border: 1px solid var(--border); color: var(--muted); white-space: nowrap;
  }
  .tag.ok { color: var(--ok); border-color: rgba(115,201,145,0.4); }
  .tag.warn { color: var(--warn); border-color: rgba(204,167,0,0.4); }
  .tag.err { color: var(--err); border-color: rgba(241,76,76,0.4); }

  /* Telemetry strip */
  .telemetry {
    display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
    border: 1px solid var(--border); border-radius: 2px; background: var(--surface);
  }
  @media (max-width: 640px) { .telemetry { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .tel-cell { padding: 8px 10px; border-right: 1px solid var(--border); min-width: 0; }
  .tel-cell:last-child { border-right: none; }
  .tel-k { font-size: 11px; color: var(--muted); margin-bottom: 2px; }
  .tel-v { font-size: 12px; font-weight: 500; font-family: var(--mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  /* Log viewer */
  .logbox {
    max-height: 210px; overflow: auto; padding: 8px 10px;
    font-family: var(--mono); font-size: 11.5px; line-height: 1.5;
    background: var(--surface); border: 1px solid var(--border); border-radius: 2px;
    white-space: pre-wrap; word-break: break-word;
  }
  .log-line { display: flex; align-items: baseline; gap: 6px; padding: 1px 0; }
  .muted { color: var(--muted); }
  .ok { color: var(--ok); }
  .warn { color: var(--warn); }
  .err { color: var(--err); }
  .mono { font-family: var(--mono); }
  .empty { padding: 14px 12px; text-align: center; font-size: 12px; color: var(--muted); }
  .hidden { display: none !important; }
  details summary { cursor: pointer; font-size: 12px; color: var(--muted); user-select: none; margin: 8px 0; }
  .subpanel { padding: 10px 12px; border: 1px solid var(--border); border-radius: 2px; background: var(--surface); margin-bottom: 10px; }
  ${require('node:fs').readFileSync(require('node:path').join(__dirname, 'console.css'), 'utf8')}
</style>
</head>
<body>

<!-- Sticky Top Bar -->
<div class="topbar">
  <div class="brand">
    ${ICONS.cloud}
    <span class="brand-title">云工作区</span>
    <span class="sep"></span>
    <span class="status-inline">
      <span id="topDot" class="dot accent"></span>
      <span id="topModeText">本地运行</span>
      <span id="topTarget" class="mono"></span>
    </span>
  </div>
  <div class="row">
    <button id="btnToggle">${ICONS.play}<span>切换到云端</span></button>
    <button id="btnTopRefresh" class="ghost icon-only" title="刷新状态">${ICONS.refresh}</button>
  </div>
</div>

<div class="console-shell">
<nav class="tabbar" aria-label="云工作区导航">
  <small>环境</small>
  <button class="tab active" data-tab="servers" aria-current="page">${ICONS.server}<span>服务器</span></button>
  <button class="tab" data-tab="github">${ICONS.github}<span>GitHub</span></button>
  <button class="tab" data-tab="local">${ICONS.laptop}<span>本机试跑</span></button>
  <small>管理</small>
  <button class="tab" data-tab="continuity">${ICONS.cloud}<span>云端托管</span></button>
  <button class="tab" data-tab="sync">${ICONS.sync}<span>同步与日志</span></button>
</nav>

<div class="main">
  <div id="notice" class="notice" role="status">
    <span id="noticeText"></span>
    <button id="btnCloseNotice" class="ghost icon-only" title="关闭">&times;</button>
  </div>

  <div id="pane-continuity" class="pane">
    <div class="section">
      <div class="section-head"><span class="section-title">${ICONS.server}常驻工作台</span><button class="ghost" data-cloud-action="residentHelp">部署说明</button></div>
      <div class="setting-line"><div><strong>安装与更新</strong><p>使用已保存的 Linux SSH 节点。首次部署后在服务器确认项目信任和模型，再启用常驻。更新不会停止工作中的实例。</p></div><div class="row"><button data-cloud-action="residentDeploy">SSH 部署 / 更新</button><button class="outline" data-cloud-action="residentEnable">启用常驻</button><button class="outline" data-cloud-action="residentStatus">检查状态</button></div></div>
      <div class="setting-line"><div><strong>离线部署包</strong><p>可导出 Windows 完整桌面或 Linux 组装包。不包含本机账号、项目和聊天记录。</p></div><button class="outline" data-cloud-action="residentKit">导出部署包</button></div>
      <div class="setting-line"><div><strong>连接服务器上的 AllDe</strong><p>电脑和手机打开同一个项目，使用服务器的原生对话、工具和子智能体。关闭浏览器不退出服务器工作台。</p></div><button class="secondary" data-cloud-action="residentOpen">打开工作台</button></div>
      <p class="continuity-hint">请从这个入口发起任务。不会接续本机进行中的回合，也不会把 SSH 文件服务当成完整工作台。</p>
    </div>
    <div class="section">
      <div class="section-head"><span class="section-title">${ICONS.cloud}仅文字托管</span><button class="ghost" data-cloud-action="jobs">${ICONS.log}记录与停止</button></div>
      <div class="setting-line"><div><strong>离线托管</strong><p>在云端工作区启用。指定模型接收纯文字对话后可关闭电脑。工具与附件仍需在线。</p></div><button class="secondary" data-cloud-action="chat">管理托管</button></div>
      <p class="continuity-hint">重连后，在原对话发送「取回云端答复」即可查看最近一次结果，不重复调用模型。要终止生成，请使用「记录与停止」。</p>
    </div>
    <div class="section">
      <div class="section-head"><span class="section-title">${ICONS.sync}迁移与恢复</span></div>
      <div class="setting-line"><div><strong>聊天库与偏好设置</strong><p>在本地窗口加密备份聊天、设置和快捷键。可选模型、MCP 和任务配置。换机后用同一口令恢复。</p></div>
      <div class="row"><button class="secondary" data-cloud-action="backup">加密备份</button><button class="outline" data-cloud-action="restore">恢复</button></div></div>
    </div>
    <div class="section">
      <div class="section-head"><span class="section-title">${ICONS.server}服务版本</span></div>
      <div class="setting-line"><div><strong>跟随桌面版升级</strong><p>仅限已授权的 SSH 托管节点。切入云端前自动检查，有活动连接或托管任务时暂缓。</p><code id="releasePair"></code></div><button class="outline" id="followBuild" data-cloud-action="follow">开启</button></div>
    </div>
    <div id="jobSummary" class="ledger" role="status" aria-live="polite"></div>
  </div>
  <!-- TAB 1: SSH & Direct Servers -->
  <div id="pane-servers" class="pane active">
    <div class="section">
      <div class="section-head">
        <span class="section-title">${ICONS.server}<span>我的服务器</span></span>
        <div class="row">
          <button id="btnAddServer" class="outline">${ICONS.plus}<span>新建服务器</span></button>
        </div>
      </div>
      <div id="profileList" class="list">
        <div class="empty">暂无已保存的服务器，请在下方填写并一键部署</div>
      </div>
    </div>

    <div class="section">
      <div class="section-head">
        <span class="section-title"><span>连接与部署</span></span>
        <div class="seg">
          <button id="segSsh" class="active" type="button">SSH 托管</button>
          <button id="segDirect" type="button">直连</button>
        </div>
      </div>

      <!-- SSH Form -->
      <div id="formSsh">
        <div class="grid2" style="margin-bottom:10px;">
          <div class="field">
            <label for="profileName">服务器名称</label>
            <input id="profileName" type="text" placeholder="例如 阿里云开发机">
          </div>
          <div class="field">
            <label for="sshTransport">连接通道</label>
            <select id="sshTransport">
              <option value="ssh-tunnel">内建 SSH 加密隧道（免开端口/免 HTTPS，推荐）</option>
              <option value="direct">直连服务器 8760 端口</option>
            </select>
          </div>
        </div>

        <div class="grid3" style="margin-bottom:10px;">
          <div class="field">
            <label for="sshHost">IP 或域名</label>
            <input id="sshHost" type="text" placeholder="1.2.3.4 或 dev.example.com">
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

        <div class="grid2" style="margin-bottom:10px;">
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
              <button id="btnPickKey" class="secondary" type="button">浏览</button>
            </div>
            <div id="detectedKeys" class="row" style="margin-top:4px;"></div>
          </div>
        </div>

        <details>
          <summary>高级参数（远端目录、端口、同步策略）</summary>
          <div class="grid3" style="margin-top:6px;">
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

        <div class="row form-actions">
          <button id="btnDeploy">${ICONS.bolt}<span>一键部署并连接</span></button>
          <button id="btnSaveSsh" class="secondary">保存</button>
          <button id="btnTestSsh" class="outline">测试连接</button>
          <button id="btnRestartRemote" class="outline">${ICONS.refresh}<span>重启</span></button>
          <button id="btnStopRemote" class="outline">${ICONS.stop}<span>停止</span></button>
          <button id="btnLogsRemote" class="outline">${ICONS.log}<span>远端日志</span></button>
        </div>
      </div>

      <!-- Direct URL + Token Form -->
      <div id="formDirect" class="hidden">
        <div class="grid2" style="margin-bottom:10px;">
          <div class="field">
            <label for="serverUrl">服务器地址</label>
            <input id="serverUrl" type="text" placeholder="https://cloud.example.com 或 http://1.2.3.4:8760">
          </div>
          <div class="field">
            <label for="token">连接令牌（Token）</label>
            <input id="token" type="password" placeholder="occ_...">
          </div>
        </div>
        <div class="grid2" style="margin-bottom:10px;">
          <div class="field">
            <label for="syncModeDirect">同步策略</label>
            <select id="syncModeDirect">
              <option value="bidirectional">实时双向同步</option>
              <option value="pull-only">以云端为主</option>
              <option value="manual">手动同步</option>
            </select>
          </div>
          <div class="field" style="justify-content:flex-end;">
            <label class="check-row"><input id="allowInsecureTls" type="checkbox"> 允许自签名 HTTPS 证书</label>
          </div>
        </div>
        <div class="row">
          <button id="btnSaveDirect">保存直连配置</button>
          <button id="btnTestDirect" class="outline">测试连接</button>
        </div>
      </div>
    </div>

    <!-- Telemetry -->
    <div class="section">
      <div class="section-head">
        <span class="section-title"><span>运行状态</span></span>
      </div>
      <div id="healthMeta" class="status-banner">未连接</div>
      <div class="telemetry">
        <div class="tel-cell"><div class="tel-k">平台 / 通道</div><div class="tel-v" id="mPlatform">-</div></div>
        <div class="tel-cell"><div class="tel-k">内存占用</div><div class="tel-v" id="mMem">-</div></div>
        <div class="tel-cell"><div class="tel-k">云端宿主</div><div class="tel-v" id="mVscode">-</div></div>
        <div class="tel-cell"><div class="tel-k">活跃隧道</div><div class="tel-v" id="mTunnels">-</div></div>
      </div>
    </div>

    <!-- Deploy / Remote Log -->
    <div id="deployLogWrap" class="section hidden">
      <div class="section-head">
        <span class="section-title">${ICONS.terminal}<span>部署与远端输出</span></span>
        <button id="btnClearDeployLog" class="ghost" style="height:22px;font-size:11px;">清空</button>
      </div>
      <div id="deployLog" class="logbox"></div>
    </div>
  </div>

  <!-- TAB 2: GitHub Cloud (Codespaces + Actions) -->
  <div id="pane-github" class="pane">
    <!-- Auth bar -->
    <div class="subpanel">
      <div class="row-between">
        <div class="row">
          ${ICONS.github}
          <span id="ghAuthStatus" style="font-size:12px;">正在检测 GitHub 登录状态...</span>
        </div>
        <div class="row">
          <button id="btnGhSignIn" class="secondary">${ICONS.key}<span>登录 GitHub</span></button>
          <button id="btnGhToggleToken" class="outline">Token 设置</button>
          <button id="btnGhRefresh" class="ghost icon-only" title="刷新 GitHub 状态">${ICONS.refresh}</button>
        </div>
      </div>
      <div id="ghTokenBox" class="hidden" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);">
        <div class="input-row">
          <input id="ghTokenInput" type="password" placeholder="粘贴 GitHub Personal Access Token（需勾选 codespace、repo、workflow 权限）">
          <button id="btnGhSaveToken">保存 Token</button>
          <button id="btnGhClearToken" class="outline">清除</button>
        </div>
      </div>
    </div>

    <!-- Codespaces -->
    <div class="section">
      <div class="section-head">
        <span class="section-title">${ICONS.cloud}<span>GitHub Codespaces（免费云端 Linux 开发机）</span></span>
        <div class="row">
          <button id="btnToggleCreateCs" class="outline">${ICONS.plus}<span>新建云机</span></button>
        </div>
      </div>

      <div id="createCsBox" class="subpanel hidden">
        <div class="grid3" style="margin-bottom:8px;">
          <div class="field">
            <label for="csRepo">GitHub 仓库（owner/repo）</label>
            <input id="csRepo" type="text" list="ghRepoList" placeholder="owner/repo">
            <datalist id="ghRepoList"></datalist>
          </div>
          <div class="field">
            <label for="csBranch">分支（留空为默认分支）</label>
            <input id="csBranch" type="text" placeholder="main">
          </div>
          <div class="field">
            <label for="csMachine">规格</label>
            <select id="csMachine">
              <option value="">自动（默认免费 2 核）</option>
              <option value="basicLinux32gb">2 核 · 8 GB</option>
              <option value="standardLinux32gb">4 核 · 16 GB</option>
            </select>
          </div>
        </div>
        <div class="row">
          <button id="btnCreateCs">${ICONS.plus}<span>创建 Codespace</span></button>
          <button id="btnCancelCreateCs" class="ghost">取消</button>
        </div>
      </div>

      <div id="csError" class="muted hidden" style="font-size:12px;margin-bottom:8px;"></div>
      <div id="csList" class="list">
        <div class="empty">登录后可一键创建、启停和连接 GitHub Codespaces 云端开发机（个人免费版每月 120 核时）</div>
      </div>
    </div>

    <!-- GitHub Actions Cloud Agent -->
    <div class="section">
      <div class="section-head">
        <span class="section-title">${ICONS.bolt}<span>GitHub Actions 离线云端代理</span></span>
        <div class="row">
          <button id="btnInstallWf" class="outline hidden">${ICONS.download}<span>安装工作流</span></button>
        </div>
      </div>

      <div class="subpanel">
        <div class="grid2" style="margin-bottom:8px;">
          <div class="field">
            <label for="actRepo">目标仓库（自动识别当前工作区 git remote）</label>
            <input id="actRepo" type="text" list="ghRepoList" placeholder="owner/repo">
          </div>
          <div class="field">
            <label for="actBranch">基准分支</label>
            <input id="actBranch" type="text" value="main" placeholder="main">
          </div>
        </div>
        <div class="field" style="margin-bottom:8px;">
          <label for="actTask">离线任务描述（关机继续执行，完成后自动推分支并开 Draft PR）</label>
          <div class="input-row">
            <input id="actTask" type="text" placeholder="例如：修复登录页样式并补齐单元测试">
            <button id="btnDispatchAct">${ICONS.play}<span>派发任务</span></button>
          </div>
        </div>
        <div id="actHint" class="muted" style="font-size:11px;"></div>
      </div>

      <div id="runsList" class="list">
        <div class="empty">暂无 Actions 云端代理运行记录</div>
      </div>
    </div>
  </div>

  <!-- TAB 3: Local Built-in Cloud Test -->
  <div id="pane-local" class="pane">
    <div class="section">
      <div class="section-head">
        <span class="section-title">${ICONS.laptop}<span>本机内置云端试跑</span></span>
        <span id="localTestBadge" class="tag">未启动</span>
      </div>
      <div class="subpanel">
        <div class="muted" style="font-size:12px;margin-bottom:10px;">
          无需购买 VPS，直接在本机后台启动内置 AllDe Cloud Server 并自动写入连接令牌，可用于完整体验云端模式与文件双向同步。
        </div>
        <div id="localTestStatus" class="mono muted" style="font-size:12px;margin-bottom:10px;">状态：未启动</div>
        <div class="row">
          <button id="btnStartLocalTest">${ICONS.play}<span>启动并自动连接</span></button>
          <button id="btnStopLocalTest" class="outline">${ICONS.stop}<span>停止试跑服务</span></button>
        </div>
      </div>
    </div>
  </div>

  <!-- TAB 4: Sync & Logs -->
  <div id="pane-sync" class="pane">
    <div class="section">
      <div class="section-head">
        <span class="section-title">${ICONS.sync}<span>项目文件实时同步</span></span>
        <span id="syncMeta" class="muted" style="font-size:11px;">待机</span>
      </div>
      <div class="subpanel">
        <div id="mappingInfo" class="mono" style="font-size:12px;margin-bottom:10px;word-break:break-all;">当前工作区：-</div>
        <div class="row">
          <button id="btnSyncNow" class="secondary">${ICONS.sync}<span>立即同步</span></button>
          <button id="btnPushAll" class="outline">${ICONS.upload}<span>全部推送到云端</span></button>
          <button id="btnPullAll" class="outline">${ICONS.download}<span>全部从云端拉取</span></button>
        </div>
      </div>
      <div class="logbox" id="syncLog"><div class="muted">暂无同步记录</div></div>
    </div>
  </div>
</div>

</div>
<script nonce="${nonce}">
(function(){
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  let activeTab = 'servers';
  let connMode = 'ssh';
  let userSelectedMode = false;
  let lastState = null;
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
    document.querySelectorAll('.tab').forEach(b => b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false'));
    window.scrollTo(0, 0);
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('active', p.id === 'pane-' + name));
  }
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  function setConnMode(mode, byUser) {
    connMode = mode;
    if (byUser) userSelectedMode = true;
    $('segSsh').classList.toggle('active', mode === 'ssh');
    $('segDirect').classList.toggle('active', mode === 'direct');
    $('formSsh').classList.toggle('hidden', mode !== 'ssh');
    $('formDirect').classList.toggle('hidden', mode !== 'direct');
  }
  $('segSsh').addEventListener('click', () => setConnMode('ssh', true));
  $('segDirect').addEventListener('click', () => setConnMode('direct', true));

  function updateAuthVisibility() {
    const isKey = $('sshAuthType').value === 'key';
    $('keyField').classList.toggle('hidden', !isKey);
    $('passField').classList.toggle('hidden', isKey);
  }
  $('sshAuthType').addEventListener('change', updateAuthVisibility);

  function showNotice(kind, text) {
    const el = $('notice');
    el.className = 'notice show ' + (kind === 'err' ? 'err' : 'ok');
    $('noticeText').textContent = text;
  }
  $('btnCloseNotice').addEventListener('click', () => { $('notice').className = 'notice'; });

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
    return {
      profileId: lastState ? lastState.profileId : 'default',
      profileName: $('profileName').value.trim(),
      transport: $('sshTransport').value,
      sshHost: $('sshHost').value.trim(),
      sshUser: $('sshUser').value.trim() || 'root',
      sshPort: Number($('sshPort').value) || 22,
      sshAuthType: $('sshAuthType').value,
      sshPassword: $('sshPassword').value,
      sshKeyPath: $('sshKeyPath').value.trim(),
      remoteDir: $('remoteDir').value.trim() || '/opt/allde-cloud',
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
    if (!profiles.length) {
      listEl.innerHTML = '<div class="empty">暂无已保存的服务器，请在下方填写并一键部署</div>';
      return;
    }
    listEl.innerHTML = profiles.map((p) => {
      const selected = p.id === state.profileId;
      const endpoint = p.transport === 'direct' ? (p.serverUrl || '-') : ((p.sshUser || 'root') + '@' + (p.sshHost || '-') + ':' + (p.sshPort || 22));
      const modeTag = p.transport === 'direct' ? '直连' : 'SSH 隧道';
      const dotCls = selected && state.health && state.health.ok ? 'ok' : selected ? 'accent' : '';
      return '<div class="list-row clickable ' + (selected ? 'selected' : '') + '" data-select-profile="' + esc(p.id) + '" tabindex="0" aria-current="' + (selected ? 'true' : 'false') + '">'
        + '<div class="list-main">'
        + '<span class="dot ' + dotCls + '"></span>'
        + '<div class="list-text"><div class="list-title">' + esc(p.name || p.id) + '</div><div class="list-sub">' + esc(endpoint) + '</div></div>'
        + '</div>'
        + '<div class="row">'
        + '<span class="tag">' + modeTag + '</span>'
        + (profiles.length > 1 ? '<button type="button" class="danger-text icon-only" data-delete-profile="' + esc(p.id) + '" title="删除">${ICONS.trash}</button>' : '')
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
      return;
    }
    const repoList = $('ghRepoList');
    const repos = Array.isArray(gh.repos) ? gh.repos : [];
    repoList.innerHTML = repos.map((r) => '<option value="' + esc(r.fullName) + '"></option>').join('');

    if (gh.authenticated && gh.user) {
      const srcLabel = gh.authSource === 'token' ? 'Token' : gh.authSource === 'gh-cli' ? 'gh CLI' : 'VS Code';
      $('ghAuthStatus').innerHTML = '<span class="dot ok" style="display:inline-block;margin-right:6px;"></span>已登录 <strong class="mono">@' + esc(gh.user.login) + '</strong> <span class="muted">(' + srcLabel + ')</span>';
      $('btnGhSignIn').classList.add('hidden');
    } else {
      $('ghAuthStatus').innerHTML = '<span class="dot" style="display:inline-block;margin-right:6px;"></span>未登录 GitHub' + (gh.authError ? ' <span class="err">(' + esc(gh.authError) + ')</span>' : '');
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
              ? '<button type="button" class="outline" data-cs-stop="' + esc(c.name) + '" title="停止">${ICONS.stop}<span>停止</span></button>'
              : '<button type="button" class="secondary" data-cs-start="' + esc(c.name) + '" title="启动">${ICONS.play}<span>启动</span></button>')
          + (c.webUrl ? '<button type="button" class="ghost icon-only" data-cs-open="' + esc(c.webUrl) + '" title="浏览器打开">${ICONS.external}</button>' : '')
          + '<button type="button" class="ghost icon-only" data-cs-ssh="' + esc(c.name) + '" title="终端 SSH 连接">${ICONS.terminal}</button>'
          + '<button type="button" class="danger-text icon-only" data-cs-del="' + esc(c.name) + '" title="删除">${ICONS.trash}</button>'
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
    const runs = Array.isArray(gh.runs) ? gh.runs : [];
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
          + (running ? '<button type="button" class="outline" data-act-cancel="' + esc(r.id) + '">取消</button>' : '')
          + (r.htmlUrl ? '<button type="button" class="ghost icon-only" data-open-url="' + esc(r.htmlUrl) + '" title="查看详情">${ICONS.external}</button>' : '')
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
    $('releasePair').textContent = (state.profileName || '当前节点') + '    ·    桌面  ' + (state.localBuild || '未标记') + '    /    云端  ' + (String(state.health?.desktopBuild || '').slice(0, 10) || '未识别');
    $('followBuild').textContent = state.followBuild ? '已开启 · 关闭' : '开启';
    $('followBuild').setAttribute('aria-pressed', String(!!state.followBuild));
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

    if (document.activeElement !== $('profileName')) $('profileName').value = state.profileName || '默认云服务器';
    if (document.activeElement !== $('sshHost')) $('sshHost').value = state.sshHost || '';
    if (document.activeElement !== $('sshUser')) $('sshUser').value = state.sshUser || 'root';
    if (document.activeElement !== $('sshPort')) $('sshPort').value = state.sshPort || 22;
    if (document.activeElement !== $('sshAuthType')) $('sshAuthType').value = state.sshAuthType || 'password';
    if (document.activeElement !== $('sshKeyPath')) $('sshKeyPath').value = state.sshKeyPath || '';
    if (document.activeElement !== $('remoteDir')) $('remoteDir').value = state.remoteDir || '/opt/allde-cloud';
    if (document.activeElement !== $('remotePort')) $('remotePort').value = state.remotePort || 8760;
    if (document.activeElement !== $('sshTransport')) $('sshTransport').value = state.transport || 'ssh-tunnel';
    if (state.hasSshPassword && !$('sshPassword').value) $('sshPassword').placeholder = '已加密保存（留空保持不变）';
    updateAuthVisibility();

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

    if (document.activeElement !== $('serverUrl')) $('serverUrl').value = state.serverUrl || '';
    if (document.activeElement !== $('token') && state.hasToken && !$('token').value) {
      $('token').placeholder = '已保存（留空保持不变）';
    }
    $('syncMode').value = state.syncMode || 'bidirectional';
    $('syncModeDirect').value = state.syncMode || 'bidirectional';
    $('allowInsecureTls').checked = !!state.allowInsecureTls;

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

  window.addEventListener('message', (ev) => {
    const msg = ev.data || {};
    if (msg.type === 'state') render(msg.payload);
    if (msg.type === 'notice') showNotice(msg.kind, msg.text);
    if (msg.type === 'deployLog') appendDeployLog(msg.line, !!msg.clear);
    if (msg.type === 'deployDone') setBusy(false);
    if (msg.type === 'pickedKey' && msg.path) { $('sshKeyPath').value = msg.path; }
  });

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
			'AllDe 云服务器',
			vscode.ViewColumn.Active,
			{ enableScripts: true, retainContextWhenHidden: true }
		);
		panel.webview.html = buildPanelHtml(nonce);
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

module.exports = { createPanelController, escapeHtml };
