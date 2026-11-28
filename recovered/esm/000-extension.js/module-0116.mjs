// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/opencode/dist/extension.js
// Original module marker: extensions/opencode/src/bridge-route-token-storage.ts
import { init_define_OPENCODE_BUILD_INFO } from "./module-0000.mjs";
import { DurableBridgeRouteToken } from "./module-0117.mjs";
import { acquireBridgeTunnelLease, isBridgeTunnelLeaseConflict } from "./module-0118.mjs";


// extensions/opencode/src/bridge-route-token-storage.ts
init_define_OPENCODE_BUILD_INFO();

var import_node_crypto16 = require("node:crypto");


// extensions/opencode/src/bridge-route-token-storage.ts
var ROUTE_TOKEN_SECRET = "opencode.bridge.routeToken";

// hark-routekeep: every tunnel mode keeps its own /mcp/<token> in a file shared by all OpenCode copies,
// so switching versions or reopening never changes an address; only the refresh button (after a confirm) does.
var OC_ROUTE_PROVIDERS = ["cloudflare", "cloudflare-named", "ngrok", "tailscale"];
function ocRouteTokenFile() {
  return require("node:path").join(require("node:os").homedir(), ".opencode", "bridge-route-tokens.json");
}
// hark-routekeep2: 读失败（文件被另一个副本替换中、被占用、半截 JSON）绝不当成「没有地址」，重试后改读 .bak，仍失败就报错且不改写；
// 读改写全程加跨进程文件锁，只改当前模式那一项；每次保存同时留一份 .bak。
function ocRouteSleep(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch {}
}
function ocRouteTokensParse(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || !data.tokens || typeof data.tokens !== "object") throw new Error("地址文件格式不对");
  return data;
}
function ocRouteTokensLoad() {
  const fs = require("node:fs"), file = ocRouteTokenFile();
  let lastError;
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      return ocRouteTokensParse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      if (error && error.code === "ENOENT") {
        try {
          return ocRouteTokensParse(fs.readFileSync(file + ".bak", "utf8"));
        } catch (backupError) {
          if (backupError && backupError.code === "ENOENT") return { version: 1, tokens: {} };
          lastError = backupError;
        }
      } else lastError = error;
    }
    ocRouteSleep(50);
  }
  try { return ocRouteTokensParse(fs.readFileSync(file + ".bak", "utf8")); } catch {}
  throw new Error("读不了 MCP 固定地址文件 " + file + "：" + (lastError instanceof Error ? lastError.message : String(lastError)) + "。为避免地址变化，没有改写它。");
}
function ocRouteTokensSave(data) {
  const fs = require("node:fs"), file = ocRouteTokenFile();
  fs.mkdirSync(require("node:path").dirname(file), { recursive: true });
  const text = JSON.stringify(data, null, 2);
  const tmp = file + "." + process.pid + "." + Date.now() + ".tmp";
  fs.writeFileSync(tmp, text, "utf8");
  for (let attempt = 0; ; attempt++) {
    try { fs.renameSync(tmp, file); break; } catch (error) {
      if (attempt >= 40) { try { fs.unlinkSync(tmp); } catch {} throw error; }
      ocRouteSleep(50);
    }
  }
  try { fs.writeFileSync(file + ".bak", text, "utf8"); } catch {}
}
function ocRouteTokensUpdate(change) {
  const fs = require("node:fs"), lock = ocRouteTokenFile() + ".lock";
  fs.mkdirSync(require("node:path").dirname(lock), { recursive: true });
  let fd;
  for (let attempt = 0; fd === void 0; attempt++) {
    try { fd = fs.openSync(lock, "wx"); } catch (error) {
      if (!error || error.code !== "EEXIST") throw error;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 10e3) { fs.unlinkSync(lock); continue; } } catch {}
      if (attempt >= 200) throw new Error("MCP 固定地址文件被占用（" + lock + "）。");
      ocRouteSleep(50);
    }
  }
  try {
    const data = ocRouteTokensLoad();
    const result = change(data) || {};
    if (result.changed) ocRouteTokensSave(data);
    return result.value;
  } finally {
    try { fs.closeSync(fd); } catch {}
    try { fs.unlinkSync(lock); } catch {}
  }
}
var ocRouteTokenValid = (t) => typeof t === "string" && /^[0-9a-f]{32}$/.test(t);
function ocRouteProvider(getProvider) {
  const p = typeof getProvider === "function" ? getProvider() : void 0;
  return OC_ROUTE_PROVIDERS.includes(p) ? p : "cloudflare";
}
function rotateBridgeRouteTokenForProvider(provider) {
  if (!OC_ROUTE_PROVIDERS.includes(provider)) throw new Error("Unknown tunnel provider: " + provider);
  const token = (0, import_node_crypto16.randomBytes)(16).toString("hex");
  return ocRouteTokensUpdate((data) => { data.tokens[provider] = token; return { changed: true, value: token }; });
}
/* hark-indep-tunnels-20261127: 读某个模式自己的固定地址（额外隧道也用它，开关顺序不同地址也不变）。 */
function readBridgeRouteTokenForProvider(provider) {
  if (!OC_ROUTE_PROVIDERS.includes(provider)) return void 0;
  const current = ocRouteTokensLoad();
  if (ocRouteTokenValid(current.tokens[provider])) return current.tokens[provider];
  return ocRouteTokensUpdate((data) => {
    if (ocRouteTokenValid(data.tokens[provider])) return { changed: false, value: data.tokens[provider] };
    const seed = OC_ROUTE_PROVIDERS.map((p) => data.tokens[p]).find(ocRouteTokenValid) ?? (0, import_node_crypto16.randomBytes)(16).toString("hex");
    data.tokens[provider] = seed;
    return { changed: true, value: seed };
  });
}
function createWindowsBridgeRouteIdentity(context, getProvider) {
  return new DurableBridgeRouteToken({
    read: async () => {
      const provider = ocRouteProvider(getProvider);
      const current = ocRouteTokensLoad();
      if (ocRouteTokenValid(current.tokens[provider])) return current.tokens[provider];
      // first run with this file: every mode starts from the address this copy already had, so nothing changes now
      const secret = await context.secrets.get(ROUTE_TOKEN_SECRET);
      return ocRouteTokensUpdate((data) => {
        if (ocRouteTokenValid(data.tokens[provider])) return { changed: false, value: data.tokens[provider] };
        let seed = ocRouteTokenValid(secret) ? secret : OC_ROUTE_PROVIDERS.map((p) => data.tokens[p]).find(ocRouteTokenValid);
        if (!ocRouteTokenValid(seed)) return { changed: false, value: void 0 };
        for (const p of OC_ROUTE_PROVIDERS) if (!ocRouteTokenValid(data.tokens[p])) data.tokens[p] = seed;
        return { changed: true, value: data.tokens[provider] };
      });
    },
    write: async (token) => {
      const provider = ocRouteProvider(getProvider);
      ocRouteTokensUpdate((data) => { data.tokens[provider] = token; return { changed: true }; });
      await context.secrets.store(ROUTE_TOKEN_SECRET, token);
    },
    generate: () => (0, import_node_crypto16.randomBytes)(16).toString("hex"),
    withLock: async (action) => {
      const resource = `route-identity:${context.globalStorageUri.toString()}:${ROUTE_TOKEN_SECRET}`;
      for (let attempt = 0; ; attempt++) {
        let release;
        try {
          release = await acquireBridgeTunnelLease([resource]);
        } catch (error2) {
          if (!isBridgeTunnelLeaseConflict(error2) || attempt >= 49) throw error2;
          await new Promise((resolve) => setTimeout(resolve, 100));
          continue;
        }
        try {
          return await action();
        } finally {
          await release();
        }
      }
    }
  });
}
export { createWindowsBridgeRouteIdentity, import_node_crypto16, ROUTE_TOKEN_SECRET, rotateBridgeRouteTokenForProvider, readBridgeRouteTokenForProvider };
