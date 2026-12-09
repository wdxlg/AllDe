// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: src/managed-terminal-lifecycle.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";


// src/managed-terminal-lifecycle.ts
init_define_ALLDE_BUILD_INFO();

// terminal-cap-20261210: 2 小时太长——并行会话多时每个会话各留一个空闲 bash，几十个一起挂着；改为 10 分钟回收
var MANAGED_TERMINAL_IDLE_TIMEOUT_MS = 10 * 60 * 1e3;

function managedTerminalIdleDelay(lastUsedAt, now = Date.now()) {
  return Math.max(0, lastUsedAt + MANAGED_TERMINAL_IDLE_TIMEOUT_MS - now);
}

function isManagedTerminalIdleExpired(lastUsedAt, now = Date.now()) {
  return managedTerminalIdleDelay(lastUsedAt, now) === 0;
}
export { managedTerminalIdleDelay, isManagedTerminalIdleExpired, MANAGED_TERMINAL_IDLE_TIMEOUT_MS };
