// hark-winctl: 外部 MCP「Windows-MCP」已退役，桌面控制改由 OpenCode 原生 desktop_* 工具提供（desktop-control.mjs）。
// 本文件只保留：①迁移——把未被用户改过的内置默认 windows_mcp 从 MCP 目录移除并清理其密钥，用户自定义过的保留；
// ②旧命令 opencode.mcp.windows.setup 改为无害的说明；③向桌面工具告知扩展目录。不再注册任何默认外部 MCP。
import { configureDesktopControl, DESKTOP_ROUTING_NOTE } from './desktop-control.mjs';

// 仅用于识别旧的内置默认项；不再用于注册。
export const WINDOWS_MCP_RELEASE = Object.freeze({
  id: 'windows_mcp',
  version: '0.8.8+opencode.1',
  upstreamVersion: '0.8.8',
  retired: true,
  replacement: 'desktop_* native tools (runtime/winctl/opencode-winctl.exe)',
  runtimeDir: 'runtime/windows-mcp',
  license: 'MIT'
});
export const WINDOWS_MCP_SETUP_COMMAND = 'opencode.mcp.windows.setup';
// 路由说明：指向新的原生工具（保留旧导出名，供引用处使用）
export const WINDOWS_MCP_ROUTING_NOTE = DESKTOP_ROUTING_NOTE;
export { DESKTOP_ROUTING_NOTE };

const LEGACY_ARGS = ['--python', '3.14', '--from', 'windows-mcp==0.8.8', 'windows-mcp', 'serve'];
const BUNDLED_LABEL = /^Windows-MCP 0\.8\.8(?:\+opencode)? \(bundled default\)$/;

// OpenCode 自己写入的 args：旧的 PyPI 默认，或某次安装的 runtime/windows-mcp 路径
export function isManagedWindowsMcpArgs(args) {
  if (!Array.isArray(args)) return false;
  if (JSON.stringify(args) === JSON.stringify(LEGACY_ARGS)) return true;
  return args.length === 6 && args[0] === '--python' && args[1] === '3.14' && args[2] === '--from' && args[4] === 'windows-mcp' && args[5] === 'serve'
    && /[\\/]runtime[\\/]windows-mcp$/i.test(String(args[3]));
}

/** 目录里的 windows_mcp 是否为未被用户改过的内置默认项（label、命令、传输、args 都是 OpenCode 写的）。 */
export async function isUntouchedBundledWindowsMcp(catalog, server) {
  if (!server || server.id !== WINDOWS_MCP_RELEASE.id) return false;
  if (server.transport !== 'stdio' || server.command !== 'uvx' || !server.argsRef) return false;
  if (!BUNDLED_LABEL.test(server.label || '')) return false;
  if (server.cwd || server.proxyMode === 'custom' || Object.keys(server.headerRefs ?? {}).length) return false;
  let args;
  try { args = JSON.parse(await catalog.readSecret(server, server.argsRef)); } catch { return false; }
  return isManagedWindowsMcpArgs(args);
}

/**
 * 启动时迁移（在默认项初始化器里调用；使用目录的跨进程锁与正常密钥存储）：
 * 未改过的内置默认 windows_mcp → 移除（catalog.remove 同时删除其密钥）；用户自定义的保留；不再新增。
 */
export async function initializeBundledWindowsMcp(context, catalog, log) {
  if (process.platform !== 'win32') return;
  // 旧版本用这个标记表示“已初始化过默认项”；设为 true 防止任何旧逻辑再次注册
  await context.globalState.update('bundledWindowsMcpInitialized', true);
  const server = catalog.snapshot().servers.find(item => item.id === WINDOWS_MCP_RELEASE.id);
  if (!server) return;
  if (!(await isUntouchedBundledWindowsMcp(catalog, server))) {
    log('[defaults] Windows-MCP custom configuration preserved (built-in desktop_* tools replace the bundled default)');
    return;
  }
  try {
    await catalog.remove(WINDOWS_MCP_RELEASE.id);
    await context.globalState.update('bundledWindowsMcpRetired', true);
    log('[defaults] Windows-MCP bundled default removed; desktop control is now the built-in desktop_* tools');
  } catch (error) {
    log('[defaults] Windows-MCP removal skipped: ' + (error?.message || error));
  }
}

// 旧导出：迁移到 runtime 路径的逻辑已不需要，保留空实现以兼容引用
export async function migrateBundledWindowsMcp() {}

export function registerWindowsMcpIntegration({ vscode, extensionPath }) {
  configureDesktopControl({ extensionPath });
  return vscode.commands.registerCommand(WINDOWS_MCP_SETUP_COMMAND, async () => {
    await vscode.window.showInformationMessage('Windows-MCP 已退役：桌面控制现在由 OpenCode 自带的 desktop_* 工具提供（desktop_windows、desktop_inspect、desktop_uia、desktop_click 等），无需安装 Python 或配置 MCP。按 Ctrl+Shift+Alt+Backspace 可随时关闭/恢复 AI 桌面控制。');
    return { configured: false, retired: true, changed: false };
  });
}
