'use strict';

const crypto = require('node:crypto');

function escapeHtml(s) {
	return String(s ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function buildPanelHtml(nonce) {
	return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>OpenCode 云服务器控制台</title>
<style>
  :root {
    --bg: var(--vscode-editor-background, #1e1e1e);
    --fg: var(--vscode-editor-foreground, #cccccc);
    --muted: var(--vscode-descriptionForeground, #999999);
    --card: var(--vscode-sideBar-background, #252526);
    --border: var(--vscode-panel-border, #3c3c3c);
    --input-bg: var(--vscode-input-background, #3c3c3c);
    --input-fg: var(--vscode-input-foreground, #cccccc);
    --btn-bg: var(--vscode-button-background, #0e639c);
    --btn-fg: var(--vscode-button-foreground, #ffffff);
    --btn-hover: var(--vscode-button-hoverBackground, #1177bb);
    --btn2-bg: var(--vscode-button-secondaryBackground, #3a3d41);
    --btn2-fg: var(--vscode-button-secondaryForeground, #ffffff);
    --ok: #3fb950;
    --warn: #d29922;
    --err: #f85149;
    --accent: #3794ff;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 18px 24px 40px;
    background: var(--bg); color: var(--fg);
    font-family: var(--vscode-font-family, system-ui, -apple-system, "Segoe UI", sans-serif);
    font-size: 13px; line-height: 1.5;
  }
  .wrap { max-width: 940px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 16px 18px; }
  .hero { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
  .badge {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 3px 10px; border-radius: 999px; font-weight: 600; font-size: 12px;
  }
  .badge.cloud { background: rgba(63,185,80,0.16); color: var(--ok); border: 1px solid rgba(63,185,80,0.4); }
  .badge.local { background: rgba(55,148,255,0.16); color: var(--accent); border: 1px solid rgba(55,148,255,0.4); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
  h1 { margin: 6px 0 4px; font-size: 18px; font-weight: 600; }
  h2 { margin: 0 0 12px; font-size: 14px; font-weight: 600; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .muted { color: var(--muted); }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
  .grid3 { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 10px; }
  @media (max-width: 680px) { .grid3 { grid-template-columns: 1fr; } }
  .field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px; }
  .field label { font-size: 12px; color: var(--muted); }
  input[type="text"], input[type="password"], input[type="number"], select {
    width: 100%; padding: 7px 10px; border-radius: 6px;
    border: 1px solid var(--border); background: var(--input-bg); color: var(--input-fg);
    font-family: inherit; font-size: 13px;
  }
  button {
    cursor: pointer; border: none; border-radius: 6px; padding: 7px 14px;
    font-family: inherit; font-size: 13px; font-weight: 500;
    background: var(--btn-bg); color: var(--btn-fg);
  }
  button:hover { background: var(--btn-hover); }
  button.secondary { background: var(--btn2-bg); color: var(--btn2-fg); }
  button.secondary:hover { filter: brightness(1.12); }
  button.danger { background: rgba(248,81,73,0.18); color: var(--err); border: 1px solid rgba(248,81,73,0.4); }
  button.chip { padding: 3px 9px; font-size: 11px; background: rgba(128,128,128,0.16); color: var(--fg); border: 1px solid var(--border); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  .tabs { display: flex; gap: 6px; border-bottom: 1px solid var(--border); margin-bottom: 14px; padding-bottom: 8px; flex-wrap: wrap; }
  .tab { background: transparent; color: var(--muted); border: 1px solid transparent; padding: 6px 12px; }
  .tab.active { background: rgba(55,148,255,0.14); color: var(--accent); border-color: rgba(55,148,255,0.35); }
  .pane { display: none; }
  .pane.active { display: block; }
  .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
  .metric { background: rgba(128,128,128,0.08); border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; }
  .metric .k { font-size: 11px; color: var(--muted); }
  .metric .v { font-size: 14px; font-weight: 600; margin-top: 2px; word-break: break-word; }
  .log {
    max-height: 200px; overflow: auto; font-family: var(--vscode-editor-font-family, monospace);
    font-size: 12px; background: rgba(0,0,0,0.24); border: 1px solid var(--border);
    border-radius: 6px; padding: 8px 10px; white-space: pre-wrap; word-break: break-word;
  }
  .log-item { padding: 2px 0; border-bottom: 1px dashed rgba(128,128,128,0.15); }
  .log-item:last-child { border-bottom: none; }
  .ok { color: var(--ok); }
  .warn { color: var(--warn); }
  .err { color: var(--err); }
  .notice { padding: 8px 12px; border-radius: 6px; font-size: 12px; margin-top: 10px; display: none; }
  .notice.show { display: block; }
  .notice.ok { background: rgba(63,185,80,0.12); border: 1px solid rgba(63,185,80,0.35); color: var(--ok); }
  .notice.err { background: rgba(248,81,73,0.12); border: 1px solid rgba(248,81,73,0.35); color: var(--err); }
  .hidden { display: none !important; }
  details { margin: 8px 0 12px; }
  summary { cursor: pointer; color: var(--muted); font-size: 12px; user-select: none; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card hero">
    <div>
      <span id="modeBadge" class="badge local"><span class="dot"></span><span id="modeText">本地运行</span></span>
      <h1 id="heroTitle">OpenCode 当前运行在本地电脑</h1>
      <div class="muted" id="heroSub">全程在 OpenCode 内部一键部署并托管到云服务器；开启云端后，AI、MCP、终端与项目构建全在云端执行，本机仅做界面控制与项目改动实时同步。</div>
    </div>
    <div class="row">
      <button id="btnToggle">切换到云服务器运行</button>
    </div>
  </div>

  <div class="card">
    <div class="tabs">
      <button class="tab active" data-tab="ssh">一键部署与托管（SSH，全自动）</button>
      <button class="tab" data-tab="direct">直连已有服务器（URL + Token）</button>
      <button class="tab" data-tab="localtest">本机内置云端试跑（免服务器体验）</button>
    </div>

    <!-- Pane 1: All-in-one SSH deploy & encrypted tunnel -->
    <div id="pane-ssh" class="pane active">
      <div class="grid3">
        <div class="field">
          <label for="sshHost">云服务器 IP 或域名</label>
          <input id="sshHost" type="text" placeholder="例如 1.2.3.4 或 dev.example.com">
        </div>
        <div class="field">
          <label for="sshUser">SSH 用户名</label>
          <input id="sshUser" type="text" placeholder="root" value="root">
        </div>
        <div class="field">
          <label for="sshPort">SSH 端口</label>
          <input id="sshPort" type="number" value="22" min="1" max="65535">
        </div>
      </div>

      <div class="grid2">
        <div class="field">
          <label for="sshAuthType">登录方式</label>
          <select id="sshAuthType">
            <option value="password">SSH 密码（OpenCode 内部加密保存，自动登录）</option>
            <option value="key">SSH 私钥文件</option>
          </select>
        </div>
        <div class="field" id="passField">
          <label for="sshPassword">SSH 密码</label>
          <input id="sshPassword" type="password" placeholder="输入服务器登录密码">
        </div>
        <div class="field hidden" id="keyField">
          <label for="sshKeyPath">SSH 私钥路径</label>
          <div class="row" style="flex-wrap:nowrap;">
            <input id="sshKeyPath" type="text" placeholder="例如 C:\\Users\\...\\.ssh\\id_ed25519">
            <button id="btnPickKey" class="secondary" type="button" style="white-space:nowrap;">浏览</button>
          </div>
          <div id="detectedKeys" class="row" style="margin-top:4px;"></div>
        </div>
      </div>

      <div class="grid2">
        <div class="field">
          <label for="sshTransport">连接通道</label>
          <select id="sshTransport">
            <option value="ssh-tunnel">内建 SSH 加密隧道（免开 8760 防火墙、免配 HTTPS，推荐）</option>
            <option value="direct">直接连接服务器 8760 端口</option>
          </select>
        </div>
        <div class="field">
          <label for="syncMode">项目同步策略</label>
          <select id="syncMode">
            <option value="bidirectional">实时双向增量同步（推荐：云端与本地改动互相同步，冲突自动备份）</option>
            <option value="pull-only">以云端为主（实时拉回云端改动，本地修改手动推送）</option>
            <option value="manual">手动同步（仅在切换或手动点击时同步）</option>
          </select>
        </div>
      </div>

      <details>
        <summary>高级部署参数（远端安装目录、服务端口）</summary>
        <div class="grid2" style="margin-top:8px;">
          <div class="field">
            <label for="remoteDir">云服务器安装目录</label>
            <input id="remoteDir" type="text" value="/opt/opencode-cloud">
          </div>
          <div class="field">
            <label for="remotePort">云端服务端口</label>
            <input id="remotePort" type="number" value="8760" min="1024" max="65530">
          </div>
        </div>
      </details>

      <div class="row">
        <button id="btnDeploy">一键部署并连接</button>
        <button id="btnSaveSsh" class="secondary">仅保存配置</button>
        <button id="btnTestSsh" class="secondary">测试连接</button>
        <button id="btnRestartRemote" class="secondary">重启云端</button>
        <button id="btnStopRemote" class="secondary">停止云端</button>
        <button id="btnLogsRemote" class="secondary">查看云端日志</button>
      </div>

      <div id="deployLogWrap" class="hidden" style="margin-top:12px;">
        <div class="muted" style="font-size:12px;margin-bottom:4px;">云端部署 / 远端日志输出</div>
        <div id="deployLog" class="log"></div>
      </div>
    </div>

    <!-- Pane 2: Direct URL + Token -->
    <div id="pane-direct" class="pane">
      <div class="grid2">
        <div class="field">
          <label for="serverUrl">云服务器地址（HTTPS 域名 / IP / Tailscale / Cloudflare）</label>
          <input id="serverUrl" type="text" placeholder="https://cloud.example.com 或 http://1.2.3.4:8760">
        </div>
        <div class="field">
          <label for="token">连接令牌（Token）</label>
          <input id="token" type="password" placeholder="occ_...">
        </div>
      </div>
      <div class="grid2">
        <div class="field">
          <label for="syncModeDirect">项目同步策略</label>
          <select id="syncModeDirect">
            <option value="bidirectional">实时双向增量同步（推荐）</option>
            <option value="pull-only">以云端为主（实时拉回云端改动）</option>
            <option value="manual">手动同步</option>
          </select>
        </div>
        <div class="field" style="justify-content:flex-end;">
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;color:var(--fg);">
            <input id="allowInsecureTls" type="checkbox"> 允许自签名 HTTPS 证书
          </label>
        </div>
      </div>
      <div class="row">
        <button id="btnSaveDirect">保存直连配置</button>
        <button id="btnTestDirect" class="secondary">测试连接并刷新状态</button>
      </div>
    </div>

    <!-- Pane 3: Local sandbox cloud test -->
    <div id="pane-localtest" class="pane">
      <div class="muted" style="margin-bottom:10px;">
        还没有买云服务器？点击下方按钮可直接在本机后台拉起一个独立的 OpenCode Cloud Server 并自动填好连接信息，随后点击上方「切换到云服务器运行」即可立刻体验完整的云端模式与实时双向同步。
      </div>
      <div class="row">
        <button id="btnStartLocalTest">启动本机内置云端并自动连接</button>
        <button id="btnStopLocalTest" class="secondary">停止内置测试云端</button>
      </div>
      <div id="localTestStatus" class="muted" style="margin-top:8px;font-size:12px;">状态：未启动</div>
    </div>

    <div id="cfgNotice" class="notice"></div>
  </div>

  <div class="card">
    <h2>
      <span>云服务器实时状态</span>
      <span class="muted" id="healthMeta" style="font-weight:400;font-size:12px;">未连接</span>
    </h2>
    <div class="metrics">
      <div class="metric"><div class="k">系统平台 / 通道</div><div class="v" id="mPlatform">-</div></div>
      <div class="metric"><div class="k">云端内存占用</div><div class="v" id="mMem">-</div></div>
      <div class="metric"><div class="k">云端 OpenCode 宿主</div><div class="v" id="mVscode">-</div></div>
      <div class="metric"><div class="k">活跃远程隧道</div><div class="v" id="mTunnels">-</div></div>
    </div>
  </div>

  <div class="card">
    <h2>
      <span>本机项目实时同步引擎</span>
      <span class="muted" id="syncMeta" style="font-weight:400;font-size:12px;">待机</span>
    </h2>
    <div class="muted" id="mappingInfo" style="margin-bottom:10px;">当前工作区：-</div>
    <div class="row" style="margin-bottom:10px;">
      <button id="btnSyncNow" class="secondary">立即双向同步</button>
      <button id="btnPushAll" class="secondary">全部推送到云端</button>
      <button id="btnPullAll" class="secondary">全部从云端拉取</button>
    </div>
    <div class="log" id="syncLog"><div class="muted">暂无同步记录</div></div>
  </div>
</div>

<script nonce="${nonce}">
(function(){
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  let activeTab = 'ssh';
  let userSelectedTab = false;
  let deploying = false;

  function fmtTime(ts) { return ts ? new Date(ts).toLocaleTimeString() : '-'; }

  function switchTab(name, byUser) {
    activeTab = name;
    if (byUser) userSelectedTab = true;
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('active', p.id === 'pane-' + name));
  }
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab, true)));

  function updateAuthVisibility() {
    const isKey = $('sshAuthType').value === 'key';
    $('keyField').classList.toggle('hidden', !isKey);
    $('passField').classList.toggle('hidden', isKey);
  }
  $('sshAuthType').addEventListener('change', updateAuthVisibility);

  function showNotice(kind, text) {
    const el = $('cfgNotice');
    el.className = 'notice show ' + (kind === 'err' ? 'err' : 'ok');
    el.textContent = text;
  }

  function appendDeployLog(line, clear) {
    $('deployLogWrap').classList.remove('hidden');
    const el = $('deployLog');
    if (clear) el.textContent = '';
    el.textContent += (el.textContent ? '\\n' : '') + line;
    el.scrollTop = el.scrollHeight;
  }

  function setBusy(busy) {
    deploying = busy;
    $('btnDeploy').disabled = busy;
    $('btnDeploy').textContent = busy ? '正在部署到云服务器...' : '一键部署并连接';
    $('btnRestartRemote').disabled = busy;
    $('btnStopRemote').disabled = busy;
    $('btnLogsRemote').disabled = busy;
  }

  function collectSshForm() {
    return {
      transport: $('sshTransport').value,
      sshHost: $('sshHost').value.trim(),
      sshUser: $('sshUser').value.trim() || 'root',
      sshPort: Number($('sshPort').value) || 22,
      sshAuthType: $('sshAuthType').value,
      sshPassword: $('sshPassword').value,
      sshKeyPath: $('sshKeyPath').value.trim(),
      remoteDir: $('remoteDir').value.trim() || '/opt/opencode-cloud',
      remotePort: Number($('remotePort').value) || 8760,
      syncMode: $('syncMode').value
    };
  }

  function render(state) {
    if (!state) return;
    const isCloud = !!state.isCloudMode;
    $('modeBadge').className = 'badge ' + (isCloud ? 'cloud' : 'local');
    $('modeText').textContent = isCloud ? '云服务器运行中' : '本地运行';
    $('heroTitle').textContent = isCloud ? 'OpenCode 与项目正在云服务器上运行' : 'OpenCode 当前运行在本地电脑';
    $('heroSub').textContent = isCloud
      ? 'AI 对话、协作画布、MCP、终端与项目运行均在云端执行；当前电脑仅负责界面显示与项目文件实时同步。'
      : '全程在 OpenCode 内部一键部署并托管到云服务器；开启云端后，AI、MCP、终端与项目构建全在云端执行，本机仅做界面控制与项目改动实时同步。';
    $('btnToggle').textContent = isCloud ? '切回本地运行（自动拉取最新改动）' : '切换到云服务器运行';
    $('btnToggle').className = isCloud ? 'danger' : '';

    if (!userSelectedTab && state.transport === 'direct' && !state.sshHost && state.serverUrl) {
      switchTab('direct', false);
    }

    if (document.activeElement !== $('sshHost')) $('sshHost').value = state.sshHost || '';
    if (document.activeElement !== $('sshUser')) $('sshUser').value = state.sshUser || 'root';
    if (document.activeElement !== $('sshPort')) $('sshPort').value = state.sshPort || 22;
    if (document.activeElement !== $('sshAuthType')) $('sshAuthType').value = state.sshAuthType || 'password';
    if (document.activeElement !== $('sshKeyPath')) $('sshKeyPath').value = state.sshKeyPath || '';
    if (document.activeElement !== $('remoteDir')) $('remoteDir').value = state.remoteDir || '/opt/opencode-cloud';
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
      btn.textContent = '使用 ' + k.split(/[\\\\/]/).pop();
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

    const lt = state.localTest;
    $('localTestStatus').textContent = lt && lt.running
      ? ('运行中：' + lt.serverUrl + '（已自动填入直连配置，点上方「切换到云服务器运行」即可体验）')
      : '状态：未启动';

    const h = state.health;
    if (h && h.ok) {
      const via = state.sshTunnelActive ? 'SSH 加密隧道' : '直连';
      $('healthMeta').textContent = '在线（' + via + '）· 运行 ' + (h.uptimeSec || 0) + 's';
      $('mPlatform').textContent = (h.platform || '?') + '/' + (h.arch || '?') + ' · ' + via;
      $('mMem').textContent = h.memory ? (h.memory.usedPercent + '% (' + (h.memory.usedBytes / 1073741824).toFixed(1) + '/' + (h.memory.totalBytes / 1073741824).toFixed(1) + ' GB)') : '-';
      $('mVscode').textContent = h.vscodeServer && h.vscodeServer.ready ? ('就绪 v' + (h.vscodeServer.version || '')) : (h.vscodeServer && h.vscodeServer.running ? '正在准备...' : '未启用');
      $('mTunnels').textContent = String(h.activeTunnels ?? 0);
    } else {
      $('healthMeta').textContent = state.healthError ? ('未连接：' + state.healthError) : '未连接';
    }

    const m = state.mapping;
    $('mappingInfo').textContent = m
      ? ('本地目录：' + m.localPath + '  ⇄  云端目录：' + m.remotePath + '（项目 ID：' + m.projectId + '）')
      : ('当前工作区：' + (state.currentWorkspace || '未打开文件夹'));

    const s = state.sync;
    const canSync = !!(s && s.projectId);
    $('btnSyncNow').disabled = !canSync || (s && s.syncing);
    $('btnPushAll').disabled = !canSync || (s && s.syncing);
    $('btnPullAll').disabled = !canSync || (s && s.syncing);

    if (s && s.running) {
      $('syncMeta').textContent = (s.syncing ? '同步中...' : '实时监听中') + ' · 已追踪 ' + (s.syncedFileCount || 0) + ' 个文件 · 上次 ' + fmtTime(s.lastSyncAt);
    } else if (s && s.lastSyncAt) {
      $('syncMeta').textContent = '已同步 ' + (s.syncedFileCount || 0) + ' 个文件 · 上次 ' + fmtTime(s.lastSyncAt);
    } else {
      $('syncMeta').textContent = isCloud ? '等待建立本地目录映射' : '待机（切换到云端后自动开启）';
    }

    const logEl = $('syncLog');
    const items = (s && Array.isArray(s.history)) ? s.history : [];
    if (!items.length) {
      logEl.innerHTML = '<div class="muted">暂无同步记录</div>';
    } else {
      logEl.innerHTML = items.map((it) => {
        const cls = it.action === 'error' ? 'err' : it.action === 'conflict' ? 'warn' : 'ok';
        const label = it.action === 'push' ? '↑ 推送' : it.action === 'pull' ? '↓ 拉取' : it.action === 'conflict' ? '⚠ 冲突备份' : it.action === 'delete-cloud' ? '✕ 云端删除' : it.action === 'delete-local' ? '✕ 本地删除' : '✕ 错误';
        const detail = it.rel ? (it.rel + (it.backup ? ' -> ' + it.backup : '')) : (it.message || '');
        return '<div class="log-item"><span class="muted">[' + fmtTime(it.ts) + ']</span> <span class="' + cls + '">' + label + '</span> ' + detail.replace(/</g, '&lt;') + '</div>';
      }).join('');
    }
  }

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
			'opencodeCloudPanel',
			'OpenCode 云服务器',
			vscode.ViewColumn.Active,
			{ enableScripts: true, retainContextWhenHidden: true }
		);
		panel.webview.html = buildPanelHtml(nonce);
		panel.onDidDispose(() => { panel = null; });
		panel.webview.onDidReceiveMessage(async (msg) => {
			try {
				if (msg.type === 'ready') await handlers.pushState();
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
