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
    margin: 0; padding: 20px 24px 40px;
    background: var(--bg); color: var(--fg);
    font-family: var(--vscode-font-family, system-ui, -apple-system, "Segoe UI", sans-serif);
    font-size: 13px; line-height: 1.5;
  }
  .wrap { max-width: 920px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
  .card {
    background: var(--card); border: 1px solid var(--border);
    border-radius: 10px; padding: 16px 18px;
  }
  .hero { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
  .badge {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 3px 10px; border-radius: 999px; font-weight: 600; font-size: 12px;
  }
  .badge.cloud { background: rgba(63,185,80,0.16); color: var(--ok); border: 1px solid rgba(63,185,80,0.4); }
  .badge.local { background: rgba(55,148,255,0.16); color: var(--accent); border: 1px solid rgba(55,148,255,0.4); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
  h1 { margin: 6px 0 4px; font-size: 18px; font-weight: 600; }
  h2 { margin: 0 0 12px; font-size: 14px; font-weight: 600; display: flex; align-items: center; justify-content: space-between; }
  .muted { color: var(--muted); }
  .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
  .field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 10px; }
  .field label { font-size: 12px; color: var(--muted); }
  input[type="text"], input[type="password"], select {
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
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
  .metric { background: rgba(128,128,128,0.08); border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; }
  .metric .k { font-size: 11px; color: var(--muted); }
  .metric .v { font-size: 15px; font-weight: 600; margin-top: 2px; }
  .log {
    max-height: 200px; overflow: auto; font-family: var(--vscode-editor-font-family, monospace);
    font-size: 12px; background: rgba(0,0,0,0.22); border: 1px solid var(--border);
    border-radius: 6px; padding: 8px 10px;
  }
  .log-item { padding: 2px 0; border-bottom: 1px dashed rgba(128,128,128,0.15); }
  .log-item:last-child { border-bottom: none; }
  .ok { color: var(--ok); }
  .warn { color: var(--warn); }
  .err { color: var(--err); }
  .code {
    font-family: var(--vscode-editor-font-family, monospace); font-size: 12px;
    background: rgba(0,0,0,0.25); padding: 8px 10px; border-radius: 6px;
    border: 1px solid var(--border); overflow-x: auto; white-space: pre;
  }
  .notice { padding: 8px 12px; border-radius: 6px; font-size: 12px; margin-top: 8px; display: none; }
  .notice.show { display: block; }
  .notice.ok { background: rgba(63,185,80,0.12); border: 1px solid rgba(63,185,80,0.35); color: var(--ok); }
  .notice.err { background: rgba(248,81,73,0.12); border: 1px solid rgba(248,81,73,0.35); color: var(--err); }
</style>
</head>
<body>
<div class="wrap">
  <div class="card hero">
    <div>
      <span id="modeBadge" class="badge local"><span class="dot"></span><span id="modeText">本地运行</span></span>
      <h1 id="heroTitle">OpenCode 当前运行在本地电脑</h1>
      <div class="muted" id="heroSub">开启云服务器后，AI 对话、协作画布、MCP、终端与项目构建将全部在云服务器上执行，本机仅负责界面控制与项目改动同步。</div>
    </div>
    <div class="row">
      <button id="btnToggle">切换到云服务器运行</button>
    </div>
  </div>

  <div class="card">
    <h2>云服务器连接配置</h2>
    <div class="grid2">
      <div class="field">
        <label for="serverUrl">云服务器地址（支持直连 IP/域名、Nginx、Cloudflare / Tailscale HTTPS）</label>
        <input id="serverUrl" type="text" placeholder="https://cloud.example.com 或 http://1.2.3.4:8760">
      </div>
      <div class="field">
        <label for="token">连接令牌（Token，服务端启动时打印）</label>
        <input id="token" type="password" placeholder="occ_...">
      </div>
    </div>
    <div class="grid2">
      <div class="field">
        <label for="syncMode">项目同步策略</label>
        <select id="syncMode">
          <option value="bidirectional">实时双向增量同步（推荐：云端与本地改动互相同步，冲突自动备份）</option>
          <option value="pull-only">以云端为主（实时拉回云端改动到本地，本地修改手动推送）</option>
          <option value="manual">手动同步（仅在切换或手动点击时同步）</option>
        </select>
      </div>
      <div class="field" style="justify-content:flex-end;">
        <label style="display:flex;align-items:center;gap:6px;cursor:pointer;color:var(--fg);">
          <input id="allowInsecureTls" type="checkbox"> 允许自签名 HTTPS 证书
        </label>
      </div>
    </div>
    <div class="row">
      <button id="btnSave">保存配置</button>
      <button id="btnTest" class="secondary">测试连接并刷新状态</button>
    </div>
    <div id="cfgNotice" class="notice"></div>
  </div>

  <div class="card">
    <h2>
      <span>云服务器运行状态</span>
      <span class="muted" id="healthMeta" style="font-weight:400;font-size:12px;">未连接</span>
    </h2>
    <div class="metrics">
      <div class="metric"><div class="k">系统平台</div><div class="v" id="mPlatform">-</div></div>
      <div class="metric"><div class="k">内存占用</div><div class="v" id="mMem">-</div></div>
      <div class="metric"><div class="k">VS Code / OpenCode 宿主</div><div class="v" id="mVscode">-</div></div>
      <div class="metric"><div class="k">活跃远程隧道</div><div class="v" id="mTunnels">-</div></div>
    </div>
  </div>

  <div class="card">
    <h2>
      <span>本机项目同步引擎</span>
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

  <div class="card">
    <h2>云服务器快速部署</h2>
    <div class="muted" style="margin-bottom:8px;">导出独立部署包后上传到任意 Linux（Docker / systemd）或 Windows 云服务器运行即可：</div>
    <div class="code"># Linux Docker 一键常驻
docker compose up -d &amp;&amp; docker logs opencode-cloud-server

# 或 Linux systemd 一键安装
sudo bash install-linux.sh

# 或 Windows 云服务器
Start-Cloud-Server.cmd</div>
    <div class="row" style="margin-top:10px;">
      <button id="btnExport" class="secondary">导出云服务器部署包</button>
    </div>
  </div>
</div>

<script nonce="${nonce}">
(function(){
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);

  function fmtTime(ts) {
    if (!ts) return '-';
    const d = new Date(ts);
    return d.toLocaleTimeString();
  }

  function showNotice(kind, text) {
    const el = $('cfgNotice');
    el.className = 'notice show ' + (kind === 'err' ? 'err' : 'ok');
    el.textContent = text;
  }

  function render(state) {
    if (!state) return;
    const isCloud = !!state.isCloudMode;
    $('modeBadge').className = 'badge ' + (isCloud ? 'cloud' : 'local');
    $('modeText').textContent = isCloud ? '云服务器运行中' : '本地运行';
    $('heroTitle').textContent = isCloud ? 'OpenCode 与项目正在云服务器上运行' : 'OpenCode 当前运行在本地电脑';
    $('heroSub').textContent = isCloud
      ? 'AI 对话、协作画布、MCP、终端与项目运行均在云端执行；当前电脑仅负责界面显示与项目文件实时同步。'
      : '开启云服务器后，AI 对话、协作画布、MCP、终端与项目构建将全部在云服务器上执行，本机仅负责界面控制与项目改动同步。';
    $('btnToggle').textContent = isCloud ? '切回本地运行（自动拉取最新改动）' : '切换到云服务器运行';
    $('btnToggle').className = isCloud ? 'danger' : '';

    if (document.activeElement !== $('serverUrl')) $('serverUrl').value = state.serverUrl || '';
    if (document.activeElement !== $('token') && state.hasToken && !$('token').value) {
      $('token').placeholder = '已保存（留空保持不变，输入新值可替换）';
    }
    $('syncMode').value = state.syncMode || 'bidirectional';
    $('allowInsecureTls').checked = !!state.allowInsecureTls;

    const h = state.health;
    if (h && h.ok) {
      $('healthMeta').textContent = '在线 · 运行 ' + (h.uptimeSec || 0) + 's';
      $('mPlatform').textContent = (h.platform || '?') + ' / ' + (h.arch || '?');
      $('mMem').textContent = h.memory ? (h.memory.usedPercent + '% (' + (h.memory.usedBytes / 1073741824).toFixed(1) + '/' + (h.memory.totalBytes / 1073741824).toFixed(1) + ' GB)') : '-';
      $('mVscode').textContent = h.vscodeServer && h.vscodeServer.ready ? ('就绪 v' + (h.vscodeServer.version || '')) : (h.vscodeServer && h.vscodeServer.running ? '启动中...' : '未启用');
      $('mTunnels').textContent = String(h.activeTunnels ?? 0);
    } else {
      $('healthMeta').textContent = state.healthError ? ('连接失败：' + state.healthError) : '未连接';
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
      $('syncMeta').textContent = isCloud ? '等待建立本地目录映射' : '未启动（切换到云端后自动开启）';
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

  $('btnSave').addEventListener('click', () => {
    vscode.postMessage({
      type: 'saveConfig',
      serverUrl: $('serverUrl').value.trim(),
      token: $('token').value.trim(),
      syncMode: $('syncMode').value,
      allowInsecureTls: $('allowInsecureTls').checked
    });
  });
  $('btnTest').addEventListener('click', () => {
    vscode.postMessage({
      type: 'testConnection',
      serverUrl: $('serverUrl').value.trim(),
      token: $('token').value.trim(),
      allowInsecureTls: $('allowInsecureTls').checked
    });
  });
  $('btnToggle').addEventListener('click', () => vscode.postMessage({ type: 'toggleCloud' }));
  $('btnSyncNow').addEventListener('click', () => vscode.postMessage({ type: 'syncNow' }));
  $('btnPushAll').addEventListener('click', () => vscode.postMessage({ type: 'pushAll' }));
  $('btnPullAll').addEventListener('click', () => vscode.postMessage({ type: 'pullAll' }));
  $('btnExport').addEventListener('click', () => vscode.postMessage({ type: 'exportBundle' }));

  window.addEventListener('message', (ev) => {
    const msg = ev.data || {};
    if (msg.type === 'state') render(msg.payload);
    if (msg.type === 'notice') showNotice(msg.kind, msg.text);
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
				else if (msg.type === 'saveConfig') await handlers.saveConfig(msg);
				else if (msg.type === 'testConnection') await handlers.testConnection(msg);
				else if (msg.type === 'toggleCloud') await handlers.toggleCloud();
				else if (msg.type === 'syncNow') await handlers.syncAction('syncNow');
				else if (msg.type === 'pushAll') await handlers.syncAction('pushAll');
				else if (msg.type === 'pullAll') await handlers.syncAction('pullAll');
				else if (msg.type === 'exportBundle') await handlers.exportBundle();
			} catch (err) {
				post({ type: 'notice', kind: 'err', text: err && err.message ? err.message : String(err) });
			}
		});
	}

	return {
		show,
		updateState: (payload) => post({ type: 'state', payload }),
		notify: (kind, text) => post({ type: 'notice', kind, text }),
		dispose: () => { try { panel?.dispose(); } catch { } panel = null; }
	};
}

module.exports = { createPanelController, escapeHtml };
