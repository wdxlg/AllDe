// hark-winctl: OpenCode 原生桌面控制工具（取代外部 MCP「Windows-MCP」）。
// 底层是随扩展发布的 runtime/winctl/opencode-winctl.exe（源码 vendor/opencode-winctl，C#/.NET Framework 4.x，JSON 行协议走 stdin/stdout）。
// 工具与 see_now 一样登记在文件工具表（module-0030）里，因此编辑器原生对话与 Bridge 共用同一套定义、门禁与权限类别。
// 不再提供的旧工具：PowerShell/FileSystem/Process/Registry/Scrape/Screenshot/Snapshot/Notification
// （分别用 run_command、read_files/apply_patch、browser_open、see_now 代替）；ControlStatus 与 DisplayInventory 合并为 desktop_status。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const WINDOW_PARAM = { type: 'string', description: '目标窗口："hwnd:<id>"（来自 desktop_windows）、标题或进程名的一部分；不填 = 当前前台窗口。' };
const TARGET_PARAM = { type: 'string', description: '控件：上一次 desktop_inspect 的标签（如 12 或 "#12"），或控件名字。' };
const ALLOW_SELF_PARAM = { type: 'boolean', description: '允许操作 OpenCode 自己的窗口（默认拒绝；仅在用户明确要求时设为 true）。' };
const POINT_X = { type: 'integer', description: '屏幕 X（物理像素）。' };
const POINT_Y = { type: 'integer', description: '屏幕 Y（物理像素）。' };
const GATE_NOTE = '用户正在用键鼠时，每一步先等用户静止 3 秒（60 秒仍未静止返回 USER_ACTIVE）；用户按 Ctrl+Shift+Alt+Backspace 关闭 AI 桌面控制时返回 CONTROL_OFF，不要重试。';

function tool(name, title, description, properties, required, annotations) {
  return {
    name,
    title,
    description,
    inputSchema: { type: 'object', properties, ...(required?.length ? { required } : {}), additionalProperties: false },
    annotations: { title, readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false, ...annotations }
  };
}

export const DESKTOP_TOOL_DEFINITIONS = Object.freeze([
  tool('desktop_status', '桌面状态',
    'Windows 桌面控制状态：AI 桌面控制是否开启、用户是否正在操作键鼠、前台窗口、光标位置、各显示器范围与缩放（物理像素坐标）、可用 OCR 语言。看屏幕内容请用 see_now。',
    {}, [], { readOnlyHint: true, idempotentHint: true }),
  tool('desktop_windows', '列出窗口',
    '列出顶层窗口（前面的在上层），只读 Win32，毫秒级：hwnd、进程、标题、位置、状态，以及是否前台、无响应、被模态框挡住、管理员窗口（UIPI_BLOCKED，无法操作）、是否 OpenCode 自身。hwnd 用作其他桌面工具的 window="hwnd:<id>"。',
    { query: { type: 'string', description: '按标题或进程名过滤（子串）。' }, include_minimized: { type: 'boolean', description: '包含最小化窗口，默认 true。' } },
    [], { readOnlyHint: true, idempotentHint: true }),
  tool('desktop_inspect', '读取窗口',
    '不截图读取一个窗口（省图像 token）。view="controls"（默认）列出可操作控件及标签 #n、类型、名字、automation id、中心坐标和支持的操作，标签供 desktop_uia / desktop_click / desktop_type 的 target 使用；"text" 返回窗口可读文字（聊天/日志窗口最新内容在末尾）；"tree" 返回缩进的控件树；"ocr" 用 Windows 自带离线 OCR 读自绘界面（微信、启动器、游戏），即使被遮挡也读窗口自身像素，给出屏幕坐标供 desktop_click_text 使用。',
    {
      window: WINDOW_PARAM,
      view: { type: 'string', enum: ['controls', 'text', 'tree', 'ocr'], description: '默认 controls。' },
      max_controls: { type: 'integer', minimum: 1, maximum: 1000, description: 'controls 最多列出几个，默认 150。' },
      include_disabled: { type: 'boolean', description: 'controls 是否包含禁用控件，默认 true。' },
      max_chars: { type: 'integer', minimum: 200, maximum: 20000, description: 'text / ocr 最多返回字数，默认 3500。' },
      max_nodes: { type: 'integer', minimum: 10, maximum: 5000, description: 'tree 最多节点数，默认 400。' },
      depth: { type: 'integer', minimum: 1, maximum: 60, description: 'tree 最大深度，默认 12。' },
      lang: { type: 'string', description: 'ocr 语言，默认 zh-Hans-CN。' },
      timeout: { type: 'number', minimum: 1, maximum: 60, description: '秒，默认 15。' }
    }, [], { readOnlyHint: true, idempotentHint: true }),
  tool('desktop_uia', '控件操作',
    '通过 UI Automation 在后台操作控件，不动鼠标、不按键：invoke（按按钮/菜单/链接）、set_value（需要 value）、toggle、select、expand、collapse、scroll（direction，可选 amount="page"）、scroll_into_view、focus。target 用 desktop_inspect 的标签或控件名，automation_id 可进一步限定。宁可拒绝也不猜：AMBIGUOUS_TARGET、STALE_SNAPSHOT、CONTROL_DISABLED、MODAL_BLOCKED、UIPI_BLOCKED、SELF_TARGET_BLOCKED。invoke 返回 ACTION_TIMEOUT 多半是弹出了模态框：先 desktop_windows，不要重复操作。AI 桌面控制关闭时返回 CONTROL_OFF。',
    {
      action: { type: 'string', enum: ['invoke', 'set_value', 'toggle', 'select', 'expand', 'collapse', 'scroll', 'scroll_into_view', 'focus'] },
      window: WINDOW_PARAM, target: TARGET_PARAM,
      automation_id: { type: 'string', description: '控件的 AutomationId。' },
      value: { type: 'string', description: 'set_value 的值。' },
      direction: { type: 'string', enum: ['up', 'down', 'left', 'right'], description: 'scroll 方向，默认 down。' },
      amount: { type: 'string', enum: ['line', 'page'], description: 'scroll 幅度，默认 line。' },
      timeout: { type: 'number', minimum: 1, maximum: 30, description: '秒，默认 6。' },
      allow_self: ALLOW_SELF_PARAM
    }, ['action'], { destructiveHint: true }),
  tool('desktop_click_text', '按文字点击',
    '用离线 OCR 在窗口里找到文字并点击：用于没有 UIA 控件的自绘应用（微信、QQ、启动器）。会把窗口切到前台，并确认该点没有被其他窗口挡住（OCR_OCCLUDED）。多处匹配返回 AMBIGUOUS_TARGET 并列出，用 occurrence（从上到下 1 开始）选一个。desktop_inspect 能看到控件时优先用 desktop_uia。' + GATE_NOTE,
    {
      text: { type: 'string', minLength: 1, description: '要点击的文字。' }, window: WINDOW_PARAM,
      occurrence: { type: 'integer', minimum: 1, description: '第几处匹配（从上到下）。' },
      button: { type: 'string', enum: ['left', 'right'] }, clicks: { type: 'integer', minimum: 1, maximum: 3 },
      lang: { type: 'string', description: 'OCR 语言，默认 zh-Hans-CN。' }, allow_self: ALLOW_SELF_PARAM
    }, ['text'], { destructiveHint: true }),
  tool('desktop_send_text', '发文字到窗口',
    '一次调用把文字安全地输入窗口的输入框（中文、emoji、代码都可以）：切到前台，聚焦输入框（target 指定，否则用当前焦点或最下面的输入框），经私有剪贴板粘贴（不进 Win+V 历史和云剪贴板，之后恢复用户剪贴板），回读核对，确认一致后才按 submit_key 提交（submit=true）。PASTE_UNVERIFIED 表示无法回读确认，未提交，请用 see_now 检查。clear=true 先清空原有内容。返回 SUBMITTED 后不要重复发送。' + GATE_NOTE,
    {
      text: { type: 'string', minLength: 1 }, window: WINDOW_PARAM, target: TARGET_PARAM,
      clear: { type: 'boolean' }, submit: { type: 'boolean' },
      submit_key: { type: 'string', enum: ['enter', 'ctrl+enter', 'shift+enter', 'alt+s'], description: '默认 enter。' },
      submit_unverified: { type: 'boolean', description: '回读无法确认时仍然提交（默认 false）。' },
      restore_focus: { type: 'boolean', description: '完成后把焦点还给原来的前台窗口。' },
      allow_self: ALLOW_SELF_PARAM
    }, ['text'], { destructiveHint: true, openWorldHint: true }),
  tool('desktop_click', '点击',
    '用鼠标点击：x、y 屏幕坐标；或 window + target（desktop_inspect 的标签/名字，会先切到前台并确认没被遮挡）；或 points=[[x,y],…] 依次点多处（配合 modifiers=["ctrl"] 多选）。点击处会短暂显示一个小圆点。' + GATE_NOTE,
    {
      x: POINT_X, y: POINT_Y, window: WINDOW_PARAM, target: TARGET_PARAM,
      automation_id: { type: 'string' },
      points: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'integer' } }, description: '多个 [x, y]。' },
      button: { type: 'string', enum: ['left', 'right', 'middle'] }, clicks: { type: 'integer', minimum: 1, maximum: 3, description: '2 = 双击。' },
      modifiers: { type: 'array', items: { type: 'string', enum: ['ctrl', 'shift', 'alt', 'win'] }, description: '点击时按住的修饰键。' },
      allow_self: ALLOW_SELF_PARAM
    }, [], { destructiveHint: true }),
  tool('desktop_type', '键入文字',
    '逐字键入文字到当前焦点（支持中文、emoji；\\n 为回车、\\t 为 Tab）。可先点击 x、y 或 window + target 处再输入；clear=true 先全选删除；press_enter=true 最后按回车。往聊天/表单发送整段文字并需要核对时用 desktop_send_text。' + GATE_NOTE,
    {
      text: { type: 'string' }, x: POINT_X, y: POINT_Y, window: WINDOW_PARAM, target: TARGET_PARAM,
      automation_id: { type: 'string' }, clear: { type: 'boolean' }, press_enter: { type: 'boolean' }, allow_self: ALLOW_SELF_PARAM,
      caret_position: { type: 'string', enum: ['start', 'idle', 'end'], description: '输入前把光标移到行首/行尾（Home/End），默认 idle 不动。' },
      edits: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'array', minItems: 3, maxItems: 3 }, description: '一次改多处：[[x, y, text], …]，依次点击、清空并输入（给了 edits 就不需要 text；建议同时给 window，先切到该窗口，避免点到盖在上面的别的窗口）。' } /* hark-winctl-fix5 */ /* hark-winctl-typeparity */
    }, [], { destructiveHint: true }),
  tool('desktop_scroll', '滚动',
    '鼠标滚轮滚动：在 x、y（或 window + target 的控件处，或当前光标处）向 up/down/left/right 滚 amount 格（默认 3）。控件支持时也可用 desktop_uia action="scroll" 在后台滚动。' + GATE_NOTE,
    {
      x: POINT_X, y: POINT_Y, window: WINDOW_PARAM, target: TARGET_PARAM,
      direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] }, amount: { type: 'integer', minimum: 1, maximum: 30 },
      allow_self: ALLOW_SELF_PARAM
    }, [], { destructiveHint: true }),
  tool('desktop_move', '移动/拖动',
    '移动鼠标到 x、y（或 window + target）；drag=true 时从 from（默认当前光标位置）按住 button 拖到目标。' + GATE_NOTE,
    {
      x: POINT_X, y: POINT_Y, window: WINDOW_PARAM, target: TARGET_PARAM,
      drag: { type: 'boolean' }, from: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'integer' }, description: '[x, y]。' },
      button: { type: 'string', enum: ['left', 'right', 'middle'] }, duration_ms: { type: 'integer', minimum: 50, maximum: 5000 },
      allow_self: ALLOW_SELF_PARAM
    }, [], { destructiveHint: true }),
  tool('desktop_shortcut', '快捷键',
    '按快捷键或单个键，用 + 连接：如 "ctrl+s"、"alt+tab"、"win+r"、"ctrl+shift+esc"、"enter"、"f5"。repeat 重复次数。给 window 时先切到该窗口再按（找不到窗口就报错，不会按到别的窗口）。' + GATE_NOTE /* hark-winctl-shortcutwin */,
    { keys: { type: 'string', minLength: 1 }, window: WINDOW_PARAM, repeat: { type: 'integer', minimum: 1, maximum: 50 } },
    ['keys'], { destructiveHint: true }),
  tool('desktop_app', '应用与窗口',
    '启动应用或管理窗口：mode="launch" 按开始菜单里的应用名启动（name）；"launch_executable" 严格启动一个程序路径（executable、args 数组、cwd）；"switch" 把窗口切到前台；"resize" 移动/调整大小（x、y、width、height）；"minimize"/"maximize"/"restore"。' + GATE_NOTE,
    {
      mode: { type: 'string', enum: ['launch', 'launch_executable', 'switch', 'resize', 'minimize', 'maximize', 'restore'] },
      name: { type: 'string', description: 'launch：应用名；其他模式可代替 window。' }, window: WINDOW_PARAM,
      executable: { type: 'string' }, args: { type: 'array', items: { type: 'string' } }, cwd: { type: 'string' },
      x: { type: 'integer' }, y: { type: 'integer' }, width: { type: 'integer', minimum: 50 }, height: { type: 'integer', minimum: 50 },
      allow_self: ALLOW_SELF_PARAM
    }, ['mode'], { destructiveHint: true }),
  tool('desktop_clipboard', '剪贴板',
    '读写系统剪贴板文字：mode="get" 读取，"set" 写入 text。',
    { mode: { type: 'string', enum: ['get', 'set'] }, text: { type: 'string' }, max_chars: { type: 'integer', minimum: 100, maximum: 200000 } },
    ['mode']),
  tool('desktop_wait', '等待',
    '等待：只给 seconds 时直接等（最多 60 秒）；给 condition 时在工具内轮询直到满足或超时（timeout 默认 10 秒，最多 120），避免反复读取界面。condition：window_exists / window_gone / foreground（需 window）、text_exists（window 里的 UIA 文字含 text；ocr=true 改用 OCR）、element_exists / element_enabled（window + target 或 automation_id）、focused（焦点控件名含 text）、user_idle（用户已静止 3 秒）。',
    {
      seconds: { type: 'number', minimum: 0, maximum: 60 },
      condition: { type: 'string', enum: ['window_exists', 'window_gone', 'foreground', 'text_exists', 'element_exists', 'element_enabled', 'focused', 'user_idle'] },
      window: WINDOW_PARAM, text: { type: 'string' }, target: TARGET_PARAM, automation_id: { type: 'string' },
      ocr: { type: 'boolean' }, lang: { type: 'string' },
      timeout: { type: 'number', minimum: 0.1, maximum: 120 }, interval: { type: 'number', minimum: 0.1, maximum: 5 }
    }, [], { readOnlyHint: true, idempotentHint: true })
]);

export const DESKTOP_TOOL_NAMES = Object.freeze(DESKTOP_TOOL_DEFINITIONS.map(item => item.name));
// 只读工具（不改变桌面）：权限归入「屏幕查看」；其余归入「桌面控制」
export const DESKTOP_READ_TOOL_NAMES = Object.freeze(['desktop_status', 'desktop_windows', 'desktop_inspect', 'desktop_wait']);
export const DESKTOP_ACT_TOOL_NAMES = Object.freeze(DESKTOP_TOOL_NAMES.filter(name => !DESKTOP_READ_TOOL_NAMES.includes(name)));
// 旧 Windows-MCP 工具 → 新工具（用于说明与迁移提示）
export const DESKTOP_LEGACY_TOOL_MAP = Object.freeze({
  ControlStatus: 'desktop_status', DisplayInventory: 'desktop_status', ListWindows: 'desktop_windows', InspectWindow: 'desktop_inspect',
  UiaAction: 'desktop_uia', ClickText: 'desktop_click_text', SendToWindow: 'desktop_send_text', Click: 'desktop_click', MultiSelect: 'desktop_click',
  Type: 'desktop_type', MultiEdit: 'desktop_type', Scroll: 'desktop_scroll', Move: 'desktop_move', Shortcut: 'desktop_shortcut', App: 'desktop_app',
  Clipboard: 'desktop_clipboard', Wait: 'desktop_wait', WaitFor: 'desktop_wait',
  PowerShell: 'run_command', FileSystem: 'read_files / apply_patch', Process: 'run_command', Registry: 'run_command',
  Scrape: 'browser_open', Screenshot: 'see_now', Snapshot: 'desktop_inspect + see_now', Notification: null
});
export const DESKTOP_ROUTING_NOTE = '看屏幕、截图、看视频用 see_now（单张截图 action:"peek"）；操作 Windows 窗口优先 desktop_windows → desktop_inspect → desktop_uia（后台不动鼠标），发文字用 desktop_send_text（回读核对后才提交）；微信等自绘界面用 desktop_inspect view:"ocr" 读字、desktop_click_text 按文字点击；必要时才用 desktop_click / desktop_type / desktop_shortcut 等键鼠工具。';

export function isDesktopToolName(name) {
  return DESKTOP_TOOL_NAMES.includes(name);
}

// ---------------------------------------------------------------- 助手进程
let configuredExe;
let controlEnabled = true;
let client;

/** 扩展激活时告知扩展目录，用来定位 runtime/winctl/opencode-winctl.exe。 */
export function configureDesktopControl({ extensionPath } = {}) {
  if (extensionPath) configuredExe = path.join(extensionPath, 'runtime', 'winctl', 'opencode-winctl.exe');
}

export function desktopControlExecutable() {
  const candidates = [process.env.OPENCODE_WINCTL_EXE, configuredExe];
  // 打包后本模块位于 extensions/opencode/dist/extension.js
  if (typeof __dirname === 'string') candidates.push(path.join(__dirname, '..', 'runtime', 'winctl', 'opencode-winctl.exe'));
  for (const item of candidates) if (item && fs.existsSync(item)) return item;
  return undefined;
}

class WinctlClient {
  constructor(exe) {
    this.exe = exe;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = '';
    this.idleTimer = undefined;
    this.ready = new Promise((resolve, reject) => { this.readyResolve = resolve; this.readyReject = reject; });
    const hostExe = path.basename(process.execPath || '');
    const env = { ...process.env, OPENCODE_WINCTL_HOST_EXE: /^node(\.exe)?$/i.test(hostExe) ? '' : hostExe };
    delete env.ELECTRON_RUN_AS_NODE;
    this.child = spawn(exe, ['--enabled', controlEnabled ? '1' : '0'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env });
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', chunk => this.onData(chunk));
    this.child.stderr.on('data', () => {});
    this.child.on('error', error => this.fail(error));
    this.child.on('exit', code => this.fail(new Error('桌面控制助手已退出（' + code + '）')));
    this.readyTimer = setTimeout(() => this.fail(new Error('桌面控制助手 10 秒内没有就绪')), 10000);
  }

  onData(chunk) {
    this.buffer += chunk;
    let index;
    while ((index = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      if (message.event === 'ready') { clearTimeout(this.readyTimer); this.readyResolve(message); continue; }
      if (message.event === 'control') { controlEnabled = message.enabled !== false; continue; }
      const entry = this.pending.get(message.id);
      if (!entry) continue;
      this.pending.delete(message.id);
      clearTimeout(entry.timer);
      entry.resolve(message);
    }
  }

  fail(error) {
    clearTimeout(this.readyTimer);
    if (client === this) client = undefined;
    this.readyReject(error);
    for (const entry of this.pending.values()) { clearTimeout(entry.timer); entry.reject(error); }
    this.pending.clear();
    clearTimeout(this.idleTimer);
    try { this.child.kill(); } catch {}
  }

  async call(cmd, args, timeoutMs, signal) {
    await this.ready;
    clearTimeout(this.idleTimer);
    const id = this.nextId++;
    const request = { ...args, id, cmd };
    return new Promise((resolve, reject) => {
      const done = () => { signal?.removeEventListener?.('abort', onAbort); this.armIdle(); };
      const onAbort = () => {
        if (!this.pending.has(id)) return;
        clearTimeout(this.pending.get(id).timer);
        this.pending.delete(id);
        done();
        reject(Object.assign(new Error('已取消'), { code: 'CANCELLED' }));
      };
      const timer = setTimeout(() => {
        this.pending.delete(id);
        done();
        reject(Object.assign(new Error('桌面控制助手 ' + Math.round(timeoutMs / 1000) + ' 秒内没有回应'), { code: 'TIMEOUT' }));
      }, timeoutMs);
      this.pending.set(id, { timer, resolve: value => { done(); resolve(value); }, reject: error => { done(); reject(error); } });
      if (signal?.aborted) return onAbort();
      signal?.addEventListener?.('abort', onAbort, { once: true });
      this.child.stdin.write(JSON.stringify(request) + '\n');
    });
  }

  // 闲置 15 分钟后退出（下次调用自动重启，开关状态会带过去）
  armIdle() {
    clearTimeout(this.idleTimer);
    if (this.pending.size) return;
    this.idleTimer = setTimeout(() => this.close(), 15 * 60 * 1000);
    this.idleTimer.unref?.();
  }

  close() {
    if (client === this) client = undefined;
    try { this.child.stdin.end(JSON.stringify({ cmd: 'shutdown' }) + '\n'); } catch {}
    setTimeout(() => { try { this.child.kill(); } catch {} }, 3000).unref?.();
  }
}

function getClient() {
  if (client) return client;
  const exe = desktopControlExecutable();
  if (!exe) {
    const error = new Error('找不到桌面控制助手 runtime/winctl/opencode-winctl.exe（安装不完整，或源码未编译：node vendor/opencode-winctl/build.cjs）。');
    error.code = 'WINCTL_MISSING';
    throw error;
  }
  client = new WinctlClient(exe);
  return client;
}

export function shutdownDesktopControl() {
  client?.close();
}

function timeoutFor(name, args) {
  if (name === 'desktop_wait') return (Math.max(Number(args.timeout) || 10, Number(args.seconds) || 0) + 15) * 1000;
  if (name === 'desktop_status' || name === 'desktop_windows') return 20000;
  if (name === 'desktop_inspect') return ((Number(args.timeout) || 15) + 20) * 1000;
  // 输入类工具可能要等用户静止（最多 60 秒）
  return 150000;
}

function errorResult(code, message) {
  const text = ['=== DESKTOP BEGIN ===', 'status: error', 'error_code: ' + code, 'message: ' + String(message).replace(/[\r\n]+/g, ' '), '=== DESKTOP END ==='].join('\n');
  return { text, structuredContent: { status: 'error', error_code: code, message: String(message) }, isError: true };
}

/** 执行一个桌面工具；返回 { text, structuredContent, isError }（与文件工具相同的结果形状）。 */
export async function invokeDesktopTool(name, args = {}, context = {}) {
  if (!isDesktopToolName(name)) return errorResult('UNKNOWN_TOOL', '未知桌面工具：' + name);
  if (process.platform !== 'win32') return errorResult('UNSUPPORTED_PLATFORM', '桌面控制工具只支持 Windows 10/11。');
  let reply;
  try {
    const helper = getClient();
    reply = await helper.call(name, args && typeof args === 'object' ? args : {}, timeoutFor(name, args || {}), context.signal);
  } catch (error) {
    return errorResult(error?.code || 'WINCTL_FAILED', error?.message || String(error));
  }
  if (reply.ok) {
    return { text: String(reply.text ?? ''), structuredContent: { status: 'ok', ...(reply.data ? { data: reply.data } : {}) } };
  }
  const code = reply.code || 'FAILED';
  return { text: String(reply.text || code), structuredContent: { status: 'error', error_code: code, message: String(reply.text || '') }, isError: true };
}

/** 扩展侧切换 AI 桌面控制开关（与 Ctrl+Shift+Alt+Backspace 相同）。 */
export async function setDesktopControlEnabled(enabled) {
  controlEnabled = Boolean(enabled);
  if (!client) return controlEnabled;
  await client.call('set_enabled', { enabled: controlEnabled, source: 'extension' }, 10000);
  return controlEnabled;
}

export function desktopControlEnabled() {
  return controlEnabled;
}

/** 网页端内部远程查看/操控接口（desktop_capture / remote_input / desktop_status / desktop_windows），不暴露给 AI 工具表。 */
export async function invokeDesktopRemote(cmd, args = {}, context = {}) {
  if (process.platform !== 'win32') return errorResult('UNSUPPORTED_PLATFORM', '远程电脑画面仅支持 Windows 10/11。');
  const allowed = new Set(['desktop_capture', 'remote_input', 'desktop_status', 'desktop_windows', 'desktop_app']);
  if (!allowed.has(cmd)) return errorResult('UNKNOWN_COMMAND', '不支持的远程桌面命令：' + cmd);
  const timeoutMs = cmd === 'desktop_capture' ? 15000 : cmd === 'remote_input' ? 15000 : 20000;
  let reply;
  try {
    const helper = getClient();
    reply = await helper.call(cmd, args && typeof args === 'object' ? args : {}, timeoutMs, context.signal);
  } catch (error) {
    return errorResult(error?.code || 'WINCTL_FAILED', error?.message || String(error));
  }
  if (reply.ok) {
    return { text: String(reply.text ?? ''), structuredContent: { status: 'ok', ...(reply.data ? { data: reply.data } : {}) }, data: reply.data };
  }
  const code = reply.code || 'FAILED';
  return { text: String(reply.text || code), structuredContent: { status: 'error', error_code: code, message: String(reply.text || '') }, isError: true };
}
