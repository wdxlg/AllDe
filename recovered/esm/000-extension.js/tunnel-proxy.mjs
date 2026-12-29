// AllDe: 隧道代理（tunnel-proxy-step01）。
// 参照 Arena 模型助手的做法：内置 mihomo 内核，导入订阅链接 / 节点分享链接 / Clash YAML，
// 选择节点（或系统代理 / 直连）只给隧道程序（cloudflared、tailscaled）使用，不改系统代理、不接管其它流量。
// 测速与 Arena v1046 同口径：mihomo unified-delay，经本机 external-controller（仅 127.0.0.1、随机密钥）
// 调 /proxies/{name}/delay，分别测到 Cloudflare 边缘、Tailscale 控制面、Tailscale DERP 的延迟。
import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import * as path from "node:path";
import * as net from "node:net";
import * as tls from "node:tls";
import * as http from "node:http";
import * as https from "node:https";
import * as crypto from "node:crypto";
import * as os from "node:os";
import { spawn, execFileSync } from "node:child_process";

export const TUNNEL_PROXY_GROUP = "ALLDE-TUNNEL";
export const CLOUD_PROXY_GROUP = "ALLDE-CLOUD";
export const TUNNEL_PROXY_SYSTEM = "系统代理";
export const TUNNEL_PROXY_DIRECT = "DIRECT";
const CLOUD_PROBE_SLOTS = 6;
const CLOUD_WINNER_TTL_MS = 5 * 60 * 1000;
const V2RAYN_SCHEMA_VER = 3;
const UPLOAD_PROBE_BYTES = 262144;
const UPLOAD_PROBE_BUF = crypto.randomBytes(UPLOAD_PROBE_BYTES);
const UPLOAD_PROBE_HEAD = Buffer.from(
  `POST /__up HTTP/1.1\r\nHost: speed.cloudflare.com\r\nContent-Length: ${UPLOAD_PROBE_BYTES}\r\nContent-Type: application/octet-stream\r\nConnection: close\r\n\r\n`,
  "utf8"
);
const SS_CIPHER_RE = /^(aes-(128|192|256)-(gcm|cfb|ctr|ocb)|chacha20-ietf-poly1305|xchacha20-ietf-poly1305|chacha20-ietf|2022-blake3-(aes-128-gcm|aes-192-gcm|aes-256-gcm|chacha20-poly1305)|rc4-md5|none|plain)$/i;
const DUMMY_NODE_RE = /剩余流量|套餐到期|到期时间|距离下次重置|流量重置|官网|网址|过期|expire|traffic\s*left/i;
const NEARBY_REGION_RE = /香港|台湾|台灣|台北|日本|东京|東京|大阪|新加坡|狮城|獅城|韩国|韓國|首尔|首爾|\b(HK|TW|JP|SG|KR|Hong[\s-]?Kong|Taiwan|Tokyo|Osaka|Singapore|Seoul)\b/i;
// tunnel-proxy-import-step01: 列出隧道代理实际影响的全部连接（ngrok 不走隧道代理，不列）。
export const TUNNEL_PROXY_TARGETS = [
  { key: "cloudflare", label: "Cloudflare 边缘", usedBy: "cloudflared（快速隧道、命名隧道）连到 Cloudflare 边缘", url: "https://cp.cloudflare.com/generate_204" },
  { key: "trycloudflare", label: "快速隧道 API", usedBy: "cloudflared 快速隧道向 api.trycloudflare.com 申请临时地址", url: "https://api.trycloudflare.com/" },
  { key: "tailscale", label: "Tailscale 控制面", usedBy: "tailscaled 登录、一键连接与节点协调（controlplane.tailscale.com）", url: "https://controlplane.tailscale.com/" },
  { key: "derp", label: "Tailscale DERP", usedBy: "tailscaled 经代理时 Funnel 流量走 DERP 中继", url: "https://derp17b.tailscale.com/derp/latency-check" }
];
export const TUNNEL_PROXY_SOURCE_TYPES = ["subscription", "text", "http", "https", "socks5", "clash", "v2rayn", "arena"];
const MODES = new Set(["system", "direct", "node"]);
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const DELAY_TIMEOUT_MS = 5000;
const DELAY_CONCURRENCY = 32;

function yamlString(value) { return JSON.stringify(String(value)); }

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => { const { port } = server.address(); server.close(() => resolve(port)); });
  });
}

function portOpen(port, timeoutMs = 300) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    const done = (value) => { socket.destroy(); resolve(value); };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

async function uniqueFreePort(usedSet) {
  for (let i = 0; i < 16; i++) {
    const p = await freePort();
    if (!usedSet.has(p)) {
      usedSet.add(p);
      return p;
    }
  }
  const fallback = await freePort();
  usedSet.add(fallback);
  return fallback;
}

function probeSshBannerViaMixedPort(localProxyPort, targetHost, targetPort, timeoutMs = 2800) {
  return new Promise((resolve) => {
    const started = Date.now();
    const sock = net.connect({ host: "127.0.0.1", port: localProxyPort });
    let done = false;
    let stage = "hdr";
    let buf = Buffer.alloc(0);
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sock.removeAllListeners();
      sock.on("error", () => {});
      try { sock.destroy(); } catch { }
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, reason: "timeout" }), timeoutMs);
    timer.unref?.();
    sock.once("connect", () => {
      const fmtHost = targetHost.includes(":") && !targetHost.startsWith("[") ? `[${targetHost}]` : targetHost;
      sock.write(`CONNECT ${fmtHost}:${targetPort} HTTP/1.1\r\nHost: ${fmtHost}:${targetPort}\r\nProxy-Connection: keep-alive\r\n\r\n`);
    });
    sock.on("data", (chunk) => {
      if (done) return;
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      if (stage === "hdr") {
        const idx = buf.indexOf("\r\n\r\n");
        if (idx === -1) {
          if (buf.length > 16384) finish({ ok: false, reason: "header_overflow" });
          return;
        }
        const head = buf.subarray(0, idx).toString("utf8");
        buf = buf.subarray(idx + 4);
        const statusLine = head.split("\r\n")[0] || "";
        if (!/^HTTP\/1\.[01]\s+200\b/i.test(statusLine)) {
          finish({ ok: false, reason: statusLine || "connect_rejected" });
          return;
        }
        stage = "banner";
      }
      if (stage === "banner" && buf.length >= 4) {
        const txt = buf.toString("utf8", 0, Math.min(buf.length, 256));
        if (txt.includes("SSH-")) {
          finish({ ok: true, latencyMs: Math.max(1, Date.now() - started) });
        } else if (buf.length > 512) {
          finish({ ok: false, reason: "non_ssh_banner" });
        }
      }
    });
    sock.once("end", () => finish({ ok: false, reason: "eof_before_banner" }));
    sock.once("close", () => finish({ ok: false, reason: "closed" }));
    sock.once("error", (err) => finish({ ok: false, reason: err?.code || err?.message || "error" }));
  });
}

function probeDirectSshBanner(targetHost, targetPort, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const started = Date.now();
    const sock = net.connect({ host: targetHost, port: targetPort });
    let done = false;
    let buf = Buffer.alloc(0);
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sock.removeAllListeners();
      sock.on("error", () => {});
      try { sock.destroy(); } catch { }
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, reason: "timeout" }), timeoutMs);
    timer.unref?.();
    sock.on("data", (chunk) => {
      if (done) return;
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      if (buf.length >= 4) {
        const txt = buf.toString("utf8", 0, Math.min(buf.length, 256));
        if (txt.includes("SSH-")) {
          finish({ ok: true, latencyMs: Math.max(1, Date.now() - started) });
        } else if (buf.length > 512) {
          finish({ ok: false, reason: "non_ssh_banner" });
        }
      }
    });
    sock.once("end", () => finish({ ok: false, reason: "eof" }));
    sock.once("error", (err) => finish({ ok: false, reason: err?.code || err?.message || "error" }));
  });
}

const isVlessNode = (node) => String(node?.type ?? "").toLowerCase() === "vless";

function probeProxyUploadBps(localProxyPort, timeoutMs = 2400) {
  return new Promise((resolve) => {
    const sock = net.connect({ host: "127.0.0.1", port: localProxyPort });
    let tlsSock = null;
    let done = false;
    let buf = Buffer.alloc(0);
    const finish = (bps) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (tlsSock) {
        tlsSock.removeAllListeners();
        tlsSock.on("error", () => {});
        try { tlsSock.destroy(); } catch { }
      }
      sock.removeAllListeners();
      sock.on("error", () => {});
      try { sock.destroy(); } catch { }
      resolve(bps);
    };
    const timer = setTimeout(() => finish(0), timeoutMs);
    timer.unref?.();
    sock.once("connect", () => {
      sock.write("CONNECT speed.cloudflare.com:443 HTTP/1.1\r\nHost: speed.cloudflare.com:443\r\nProxy-Connection: keep-alive\r\n\r\n");
    });
    const onProxyData = (chunk) => {
      if (done) return;
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      const idx = buf.indexOf("\r\n\r\n");
      if (idx === -1) {
        if (buf.length > 16384) finish(0);
        return;
      }
      sock.removeListener("data", onProxyData);
      const statusLine = buf.subarray(0, idx).toString("utf8").split("\r\n")[0] || "";
      const rest = buf.subarray(idx + 4);
      buf = Buffer.alloc(0);
      if (!/^HTTP\/1\.[01]\s+200\b/i.test(statusLine)) {
        finish(0);
        return;
      }
      if (rest.length) sock.unshift(rest);
      let uploadStarted = 0;
      let respBuf = "";
      tlsSock = tls.connect({
        socket: sock,
        servername: "speed.cloudflare.com",
        ALPNProtocols: ["http/1.1"]
      });
      tlsSock.on("error", () => finish(0));
      tlsSock.once("secureConnect", () => {
        if (done) return;
        uploadStarted = Date.now();
        tlsSock.write(UPLOAD_PROBE_HEAD);
        tlsSock.write(UPLOAD_PROBE_BUF);
      });
      tlsSock.on("data", (d) => {
        if (done) return;
        respBuf += d.toString("utf8");
        const nl = respBuf.indexOf("\r\n");
        if (nl !== -1) {
          const ok = /^HTTP\/1\.[01]\s+20\d\b/i.test(respBuf.slice(0, nl));
          if (ok && uploadStarted > 0) {
            const sec = Math.max(0.05, (Date.now() - uploadStarted) / 1000);
            finish(Math.round(UPLOAD_PROBE_BYTES / sec));
          } else {
            finish(0);
          }
        } else if (respBuf.length > 512) {
          finish(0);
        }
      });
      tlsSock.once("close", () => finish(0));
    };
    sock.on("data", onProxyData);
    sock.once("error", () => finish(0));
    sock.once("end", () => finish(0));
    sock.once("close", () => { if (!tlsSock) finish(0); });
  });
}

function canonicalSourceKey(source) {
  if (!source || typeof source !== "object") return "";
  const kind = String(source.kind ?? "").trim();
  if (kind === "arena" && source.directory) {
    const base = `arena:${path.resolve(String(source.directory)).toLowerCase()}`;
    return source.arenaSourceId ? `${base}#${String(source.arenaSourceId).trim().toLowerCase()}` : base;
  }
  if ((kind === "v2rayn" || kind === "clash") && source.directory) {
    return `${kind}:${path.resolve(String(source.directory)).toLowerCase()}`;
  }
  if (kind === "subscription" && source.url) {
    return `subscription:${String(source.url).trim()}`;
  }
  if ((kind === "http" || kind === "https" || kind === "socks5") && source.endpoint) {
    return `${kind}:${String(source.endpoint).trim().toLowerCase()}`;
  }
  return "";
}

function latestDirectoryMtimeMs(source) {
  if (!source || !source.directory) return 0;
  let maxMs = 0;
  const bump = (p) => {
    try {
      const ms = fs.statSync(p).mtimeMs;
      if (ms > maxMs) maxMs = ms;
    } catch { }
  };
  if (source.kind === "v2rayn") {
    for (const rel of ["guiConfigs/guiNDB.db", "guiConfigs/guiNDB.db-wal", "guiNDB.db", "guiNDB.db-wal"]) {
      bump(path.join(source.directory, rel));
    }
    return maxMs;
  }
  if (source.kind === "clash") {
    for (const sub of [source.directory, path.join(source.directory, "profiles")]) {
      bump(sub);
      try {
        for (const f of fs.readdirSync(sub)) {
          if (/\.(ya?ml|json)$/i.test(f)) bump(path.join(sub, f));
        }
      } catch { }
    }
  }
  if (source.kind === "arena") {
    bump(path.join(source.directory, "节点源.dpapi"));
  }
  return maxMs;
}

/** 把 http(s)/socks 代理地址转成 mihomo 的出站节点定义；不支持的形式返回 undefined。 */
export function systemProxyToMihomo(proxyUrl) {
  if (!proxyUrl) return void 0;
  let url;
  try { url = new URL(proxyUrl); } catch { return void 0; }
  const scheme = url.protocol.replace(/:$/, "").toLowerCase();
  const type = scheme === "http" || scheme === "https" ? "http" : scheme === "socks5" || scheme === "socks5h" || scheme === "socks" ? "socks5" : void 0;
  const port = Number(url.port || (scheme === "https" ? 443 : scheme === "http" ? 80 : 1080));
  if (!type || !url.hostname || !Number.isInteger(port) || port <= 0) return void 0;
  const entry = { name: TUNNEL_PROXY_SYSTEM, type, server: url.hostname.replace(/^\[|\]$/g, ""), port };
  if (scheme === "https") entry.tls = true;
  if (url.username) { entry.username = decodeURIComponent(url.username); entry.password = decodeURIComponent(url.password); }
  return entry;
}

/** 识别导入内容：单个 http(s) 链接 = 订阅；否则当作节点分享链接 / Base64 / Clash YAML 原文。 */
export function classifyImport(text) {
  const value = String(text ?? "").trim();
  if (!value) throw new Error("导入内容为空。");
  if (/^https?:\/\/\S+$/i.test(value)) return { kind: "subscription", url: value };
  if (Buffer.byteLength(value, "utf8") > MAX_SOURCE_BYTES) throw new Error("导入内容超过 8 MB。");
  return { kind: "text", content: value };
}

/** 订阅地址只显示主机名，不在界面露出令牌。 */
function safeUrlText(value) {
  try { return new URL(value).host; } catch { return ""; }
}

/** 节点源目录：选到文件就用它所在目录；必须存在。 */
function resolveSourceDirectory(value) {
  const raw = String(value ?? "").trim().replace(/^"(.*)"$/, "$1");
  if (!raw) throw new Error("请选择节点源目录。");
  let dir = path.resolve(raw);
  try { if (fs.statSync(dir).isFile()) dir = path.dirname(dir); } catch { throw new Error(`目录不存在：${dir}`); }
  return dir;
}

/** Clash 目录：读 *.yaml / *.yml / *.json（含 profiles 子目录）里带 proxies 的配置，每个文件一份。 */
export function readClashDirectory(dir) {
  const pick = (folder) => { try { return fs.readdirSync(folder).filter((n) => /\.(ya?ml|json)$/i.test(n)).map((n) => path.join(folder, n)); } catch { return []; } };
  const files = [...pick(dir), ...pick(path.join(dir, "profiles"))];
  const parts = [];
  for (const file of files) {
    let text;
    try { if (fs.statSync(file).size > MAX_SOURCE_BYTES) continue; text = fs.readFileSync(file, "utf8"); } catch { continue; }
    if (/(^|\n)proxies\s*:\s*(\n\s*-|\[)/.test(text) || /"proxies"\s*:\s*\[\s*\{/.test(text)) parts.push(text);
  }
  if (!parts.length) throw new Error(`目录里没有带 proxies 的 Clash 配置（*.yaml / *.yml / *.json，含 profiles 子目录）：${dir}`);
  return parts;
}

function v2rayNProtocol(configType) {
  const value = String(configType ?? "").trim();
  // v2rayN EConfigType: 1=VMess, 2=Custom(compat SS), 3=Shadowsocks, 4=SOCKS, 5=VLESS, 6=Trojan, 7=Hysteria2, 8=TUIC, 9=WireGuard, 10=HTTP, 11=AnyTLS
  const map = { 1: "vmess", 2: "ss", 3: "ss", 4: "socks5", 5: "vless", 6: "trojan", 7: "hysteria2", 8: "tuic", 9: "wireguard", 10: "http", 11: "anytls" };
  if (map[value]) return map[value];
  const s = value.toLowerCase();
  if (s === "shadowsocks") return "ss";
  if (s === "socks" || s === "socks5") return "socks5";
  if (s === "hy2" || s === "hysteria2") return "hysteria2";
  if (s === "hy" || s === "hysteria") return "hysteria";
  return ["vmess", "vless", "trojan", "ss", "http", "https", "socks5", "hysteria2", "hysteria", "tuic", "wireguard", "anytls"].includes(s) ? s : void 0;
}

/** v2rayN 节点（ProfileItem 行）转 mihomo 节点；不支持的协议 / 传输返回 undefined。与 Arena 模型助手 ToClash 同口径。 */
export function v2rayNToMihomo(row, name) {
  const rawType = v2rayNProtocol(row.ConfigType);
  const port = Number(row.Port);
  const str = (key) => (row[key] === null || row[key] === void 0 ? "" : String(row[key]).trim());
  if (!rawType || !str("Address") || !(port > 0 && port < 65536)) return void 0;
  const type = rawType === "https" ? "http" : rawType;
  const entry = { name, type, server: str("Address"), port, udp: rawType === "wireguard" };
  const extraRaw = str("Extra");
  let extraObj = null;
  if (extraRaw.startsWith("{") && extraRaw.endsWith("}")) {
    try { extraObj = JSON.parse(extraRaw); } catch { }
  }
  if (type === "http" || type === "socks5") {
    if (str("Id")) entry.username = str("Id");
    if (str("Security")) entry.password = str("Security");
    if (rawType === "https") {
      entry.tls = true;
      entry["skip-cert-verify"] = /^(true|1)$/i.test(str("AllowInsecure"));
      if (str("Sni")) entry.sni = str("Sni");
    }
  } else if (type === "ss") {
    const cipher = str("Security");
    const pwd = str("Id");
    if (!pwd || !SS_CIPHER_RE.test(cipher)) return void 0;
    entry.cipher = cipher.toLowerCase();
    entry.password = pwd;
  } else if (type === "trojan" || type === "hysteria2" || type === "anytls") {
    if (!str("Id")) return void 0;
    entry.password = str("Id");
    if (type === "hysteria2") {
      if (str("Ports")) entry.ports = str("Ports");
      const hyObfs = str("HeaderType").toLowerCase();
      if (hyObfs === "salamander" && str("Path")) {
        entry.obfs = "salamander";
        entry["obfs-password"] = str("Path");
      }
    }
  } else if (type === "hysteria") {
    if (str("Id")) entry["auth-str"] = str("Id");
    entry.up = "50 Mbps";
    entry.down = "100 Mbps";
    if (str("Path")) entry.obfs = str("Path");
  } else if (type === "tuic") {
    if (!str("Id")) return void 0;
    entry.uuid = str("Id");
    if (str("Security") && str("Security").toLowerCase() !== "none") entry.password = str("Security");
    const cc = str("HeaderType").toLowerCase();
    entry["congestion-controller"] = ["cubic", "new_reno", "bbr"].includes(cc) ? cc : "bbr";
    entry["udp-relay-mode"] = "native";
  } else if (type === "wireguard") {
    if (!str("Id") || !str("PublicKey")) return void 0;
    entry["private-key"] = str("Id");
    entry["public-key"] = str("PublicKey");
    const localAddrs = str("RequestHost").split(",").map((s) => s.trim()).filter(Boolean);
    const ipv4 = localAddrs.find((a) => !a.includes(":"));
    const ipv6 = localAddrs.find((a) => a.includes(":"));
    entry.ip = ipv4 || "10.0.0.2/32";
    if (ipv6) entry.ipv6 = ipv6;
    const mtu = Number(str("HeaderType"));
    if (mtu > 0) entry.mtu = mtu;
    if (str("ShortId")) {
      const res = str("ShortId").split(",").map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n >= 0 && n <= 255);
      if (res.length === 3) entry.reserved = res;
    }
    return entry;
  } else {
    if (!str("Id")) return void 0;
    entry.uuid = str("Id");
    if (type === "vmess") {
      entry.alterId = Number(row.AlterId) || 0;
      const c = str("Security").toLowerCase();
      entry.cipher = ["auto", "aes-128-gcm", "chacha20-poly1305", "none", "zero"].includes(c) ? c : "auto";
    }
    if (str("Flow")) entry.flow = str("Flow");
  }
  const security = str("StreamSecurity").toLowerCase();
  const alwaysTls = type === "hysteria2" || type === "hysteria" || type === "tuic" || type === "anytls" || type === "trojan";
  if (security === "tls" || security === "reality" || alwaysTls) {
    if (security === "reality" && !str("PublicKey")) return void 0;
    if (!alwaysTls || security === "tls" || security === "reality") entry.tls = true;
    entry["skip-cert-verify"] = /^(true|1)$/i.test(str("AllowInsecure"));
    if (str("Sni")) entry[type === "vmess" || type === "vless" ? "servername" : "sni"] = str("Sni");
    if (str("Alpn")) entry.alpn = str("Alpn").split(",").map((s) => s.trim()).filter(Boolean);
    if (str("Fingerprint")) entry["client-fingerprint"] = str("Fingerprint");
  }
  if (security === "reality") entry["reality-opts"] = { "public-key": str("PublicKey"), "short-id": str("ShortId") };
  if (type === "hysteria2" || type === "hysteria" || type === "tuic" || type === "anytls" || type === "http" || type === "socks5") {
    return entry;
  }
  const network = str("Network").toLowerCase();
  if (network === "ws") { entry.network = "ws"; entry["ws-opts"] = { path: str("Path") || "/", ...(str("RequestHost") ? { headers: { Host: str("RequestHost") } } : {}) }; }
  else if (network === "httpupgrade") { entry.network = "ws"; entry["ws-opts"] = { path: str("Path") || "/", "v2ray-http-upgrade": true, ...(str("RequestHost") ? { headers: { Host: str("RequestHost") } } : {}) }; }
  else if (network === "xhttp" || network === "splithttp") {
    entry.network = "xhttp";
    const xOpts = { path: str("Path") || "/" };
    if (str("RequestHost")) xOpts.host = str("RequestHost");
    const mode = str("HeaderType") || (typeof extraObj?.mode === "string" ? extraObj.mode.trim() : "");
    if (mode && mode.toLowerCase() !== "none") xOpts.mode = mode;
    entry["xhttp-opts"] = xOpts;
  }
  else if (network === "h2" || network === "http") { entry.network = "h2"; entry["h2-opts"] = { path: str("Path") || "/", ...(str("RequestHost") ? { host: str("RequestHost").split(",").map((s) => s.trim()).filter(Boolean) } : {}) }; }
  else if (network === "grpc") { entry.network = "grpc"; entry["grpc-opts"] = { "grpc-service-name": str("Path") }; }
  else if ((network === "tcp" || network === "raw" || !network) && str("HeaderType").toLowerCase() === "http") {
    entry.network = "http";
    entry["http-opts"] = {
      path: [str("Path") || "/"],
      ...(str("RequestHost") ? { headers: { Host: str("RequestHost").split(",").map((s) => s.trim()).filter(Boolean) } } : {})
    };
  }
  else if (network && network !== "tcp" && network !== "raw") return void 0;
  return entry;
}

/** v2rayN 目录：只读 guiConfigs/guiNDB.db（SQLite）的 ProfileItem + ProfileExItem 测速缓存，过滤停用订阅并按实测低延迟优先排序。 */
export async function readV2rayNDirectory(dir) {
  let db = path.join(dir, "guiConfigs", "guiNDB.db");
  if (!fs.existsSync(db)) db = path.join(dir, "guiNDB.db");
  if (!fs.existsSync(db)) throw new Error(`没找到 v2rayN 节点库：${path.join(dir, "guiConfigs", "guiNDB.db")}（请选 v2rayN 程序目录）`);
  let sqlite;
  try { sqlite = await import("node:sqlite"); } catch (error) { throw new Error(`当前运行环境不能读取 SQLite：${error instanceof Error ? error.message : String(error)}`); }
  const columns = ["IndexId", "Subid", "Remarks", "ConfigType", "Address", "Port", "Ports", "Security", "Network", "HeaderType", "StreamSecurity", "AllowInsecure", "Path", "RequestHost", "Sni", "Alpn", "Flow", "Fingerprint", "PublicKey", "ShortId", "SpiderX", "Extra", "Id", "AlterId"];
  const query = (file) => {
    const database = new sqlite.DatabaseSync(file, { readOnly: true });
    try {
      const tables = new Set(database.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
      const present = new Set(database.prepare("PRAGMA table_info(ProfileItem)").all().map((r) => r.name));
      if (!present.size) throw new Error("v2rayN 节点库里没有 ProfileItem 表。");
      const hasEx = present.has("IndexId") && tables.has("ProfileExItem");
      const exCols = hasEx ? new Set(database.prepare("PRAGMA table_info(ProfileExItem)").all().map((r) => r.name)) : new Set();
      const hasSpeed = hasEx && exCols.has("Speed");
      const hasSub = present.has("Subid") && tables.has("SubItem");
      const selectCols = columns.map((c) => (present.has(c) ? `p."${c}" AS "${c}"` : `NULL AS "${c}"`)).join(", ");
      const delayCol = hasEx ? `, ex."Delay" AS "_ExDelay"${hasSpeed ? ', ex."Speed" AS "_ExSpeed"' : ', NULL AS "_ExSpeed"'}` : ", NULL AS \"_ExDelay\", NULL AS \"_ExSpeed\"";
      const joins = `${hasEx ? " LEFT JOIN ProfileExItem ex ON p.\"IndexId\" = ex.\"IndexId\"" : ""}${hasSub ? " LEFT JOIN SubItem s ON p.\"Subid\" = s.\"Id\"" : ""}`;
      const where = hasSub ? " WHERE (s.\"Enabled\" IS NULL OR s.\"Enabled\" != 0)" : "";
      const orderBy = hasEx
        ? " ORDER BY CASE WHEN ex.\"Delay\" > 0 AND ex.\"Delay\" < 5000 THEN 0 ELSE 1 END ASC, CASE WHEN ex.\"Delay\" > 0 THEN ex.\"Delay\" ELSE 999999 END ASC"
        : "";
      return database.prepare(`SELECT ${selectCols}${delayCol} FROM ProfileItem p${joins}${where}${orderBy}`).all();
    } finally { database.close(); }
  };
  let rows;
  try { rows = query(db); } catch (error) {
    // v2rayN 正在运行、库被锁时：复制一份（连同 -wal）到临时目录再读，读完删除。
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "allde-v2rayn-"));
    try {
      const copy = path.join(tmp, "guiNDB.db");
      fs.copyFileSync(db, copy);
      if (fs.existsSync(db + "-wal")) fs.copyFileSync(db + "-wal", copy + "-wal");
      rows = query(copy);
    } catch { throw error; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  const used = new Map();
  const entries = [];
  const seededDelays = {};
  const seededSpeeds = {};
  let skipped = 0;
  for (const row of rows) {
    const base = String(row.Remarks ?? "").trim() || `${row.Address}:${row.Port}`;
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    const finalName = n > 1 ? `${base} (${n})` : base;
    const entry = v2rayNToMihomo(row, finalName);
    if (entry) {
      entries.push(entry);
      const exDelay = Number(row._ExDelay);
      if (exDelay > 0 && exDelay < 5000) seededDelays[finalName] = { cloudflare: exDelay };
      const exSpeed = Number(row._ExSpeed);
      if (exSpeed > 0) seededSpeeds[finalName] = exSpeed;
    } else {
      skipped++;
    }
  }
  if (!entries.length) throw new Error(`v2rayN 节点库里没有可转换的节点${skipped ? `（${skipped} 个协议 / 传输暂不支持，可改用订阅导入）` : ""}。`);
  return { content: "proxies:\n" + entries.map((e) => `  - ${JSON.stringify(e)}`).join("\n") + "\n", skipped, seededDelays, seededSpeeds };
}

/** 自动定位 Arena 模型助手代理池文件（节点源.dpapi），支持传入自定义目录或文件路径。 */
export function discoverArenaProxyPool(customPath = "") {
  const tryRoot = (candidate) => {
    if (!candidate) return null;
    const resolved = path.resolve(String(candidate).trim().replace(/^"(.*)"$/, "$1"));
    try {
      const st = fs.statSync(resolved);
      if (st.isFile()) return resolved;
    } catch { return null; }
    for (const rel of [
      "节点源.dpapi",
      path.join("数据", "代理池", "节点源.dpapi"),
      path.join("代理池", "节点源.dpapi")
    ]) {
      const file = path.join(resolved, rel);
      try { if (fs.statSync(file).isFile()) return file; } catch { }
    }
    return null;
  };

  const explicit = String(customPath ?? "").trim();
  if (explicit) {
    const hit = tryRoot(explicit);
    if (hit) return hit;
    throw new Error(`指定路径下未找到 Arena 模型助手节点源（节点源.dpapi）：${explicit}`);
  }

  const roots = [];
  const seen = new Set();
  const addRoot = (dir) => {
    const value = String(dir ?? "").trim();
    if (!value) return;
    const norm = path.resolve(value).toLowerCase();
    if (seen.has(norm)) return;
    seen.add(norm);
    roots.push(path.resolve(value));
  };

  if (process.env.ARENA_DATA_ROOT) addRoot(process.env.ARENA_DATA_ROOT);
  const localAppData = process.env.LOCALAPPDATA || (process.platform === "win32" ? path.join(os.homedir(), "AppData", "Local") : "");
  if (localAppData) {
    try {
      const configDirs = fs.readdirSync(localAppData)
        .filter((name) => name.endsWith("-配置"))
        .sort((a, b) => (a === "Arena模型助手-配置" ? -1 : b === "Arena模型助手-配置" ? 1 : a.localeCompare(b)));
      for (const dirName of configDirs) {
        const marker = path.join(localAppData, dirName, "data-root.txt");
        try {
          const text = fs.readFileSync(marker, "utf8").trim();
          if (text) addRoot(text);
        } catch { }
      }
    } catch { }
    addRoot(path.join(localAppData, "Arena模型助手"));
  }
  addRoot(path.join(os.homedir(), "ArenaCompanion数据"));

  for (const root of roots) {
    const hit = tryRoot(root);
    if (hit) return hit;
  }
  throw new Error("未找到 Arena 模型助手节点源（节点源.dpapi）。请先在模型助手中导入节点源，或在「添加 → 模型助手」中手动选择数据目录。");
}

/** 将 Arena 模型助手中多行 YAML 格式的 RawClashProxy 规范化为 proxies: 下的单个列表项并重写 name。 */
function normalizeRawClashProxyYaml(raw, finalName) {
  const rawLines = raw.replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim().length > 0);
  if (!rawLines.length) return void 0;
  if (/^\s*proxies\s*:\s*$/i.test(rawLines[0])) rawLines.shift();
  if (!rawLines.length) return void 0;
  const joined = rawLines.join("\n");
  if (!/(?:^|\n)\s*(?:-\s*)?server\s*:/m.test(joined) || !/(?:^|\n)\s*(?:-\s*)?type\s*:/m.test(joined)) return void 0;
  const firstDash = rawLines[0].match(/^(\s*)-\s*(.*)$/);
  let baseIndent;
  if (firstDash) {
    const restIndents = rawLines.slice(1).map((l) => l.match(/^(\s*)/)?.[1].length ?? 0);
    baseIndent = restIndents.length ? Math.min(...restIndents) : firstDash[1].length + 2;
  } else {
    baseIndent = Math.min(...rawLines.map((l) => l.match(/^(\s*)/)?.[1].length ?? 0));
  }
  const bodyLines = [];
  if (firstDash) {
    if (firstDash[2].trim()) bodyLines.push(firstDash[2].trim());
    for (let i = 1; i < rawLines.length; i++) {
      const line = rawLines[i];
      const indent = line.match(/^(\s*)/)?.[1].length ?? 0;
      const rel = Math.max(0, indent - baseIndent);
      bodyLines.push(" ".repeat(rel) + line.trimStart());
    }
  } else {
    for (const line of rawLines) {
      const indent = line.match(/^(\s*)/)?.[1].length ?? 0;
      const rel = Math.max(0, indent - baseIndent);
      bodyLines.push(" ".repeat(rel) + line.trimStart());
    }
  }
  let replacedName = false;
  for (let i = 0; i < bodyLines.length; i++) {
    if (/^name\s*:/.test(bodyLines[i])) {
      bodyLines[i] = `name: ${JSON.stringify(finalName)}`;
      replacedName = true;
      break;
    }
  }
  if (!replacedName) bodyLines.unshift(`name: ${JSON.stringify(finalName)}`);
  return bodyLines.map((l, idx) => (idx === 0 ? `  - ${l}` : `    ${l}`)).join("\n");
}

/** 将 Arena 模型助手代理池中的单个节点转为 mihomo 出站对象。 */
function arenaNodeToMihomo(node, finalName) {
  if (!node || typeof node !== "object") return void 0;
  const raw = typeof node.RawClashProxy === "string" ? node.RawClashProxy.trim() : "";
  if (raw) {
    const jsonPart = raw.replace(/^-\s*/, "").trim();
    if (jsonPart.startsWith("{") && jsonPart.endsWith("}")) {
      try {
        const parsed = JSON.parse(jsonPart);
        if (parsed && typeof parsed === "object" && parsed.type && parsed.server) {
          parsed.name = finalName;
          return parsed;
        }
      } catch { }
    }
    const yamlBlock = normalizeRawClashProxyYaml(raw, finalName);
    if (yamlBlock) return { __rawYaml: yamlBlock };
  }
  return v2rayNToMihomo({
    ConfigType: node.Kind,
    Address: node.Server,
    Port: node.Port,
    Id: node.Id,
    AlterId: node.AlterId,
    Security: node.Security,
    Network: node.Network,
    HeaderType: node.HeaderType,
    StreamSecurity: node.StreamSecurity,
    AllowInsecure: node.AllowInsecure,
    Path: node.Path,
    RequestHost: node.RequestHost,
    Sni: node.Sni,
    Alpn: node.Alpn,
    Flow: node.Flow,
    Fingerprint: node.Fingerprint,
    PublicKey: node.PublicKey,
    ShortId: node.ShortId,
    Ports: node.Ports,
    Extra: node.Extra
  }, finalName);
}

/** 只读解密 Arena 模型助手代理池（节点源.dpapi），按模型助手内各个节点源分别拆出（支持按 targetSourceId 单源刷新）。 */
export function readArenaProxyPool(customPath = "", targetSourceId = "") {
  if (process.platform !== "win32") throw new Error("自动读取 Arena 模型助手加密节点源（DPAPI）目前仅支持 Windows。");
  const dpapiPath = discoverArenaProxyPool(customPath);
  let jsonText = "";
  try {
    const ps = [
      "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
      "Add-Type -AssemblyName System.Security",
      "$b64 = [System.IO.File]::ReadAllText($env:ALLDE_ARENA_DPAPI_PATH, [System.Text.Encoding]::UTF8).Trim()",
      "$raw = [Convert]::FromBase64String($b64)",
      "$ent = [System.Text.Encoding]::UTF8.GetBytes('ArenaCompanion.ProxyPool.v1')",
      "$plain = [System.Security.Cryptography.ProtectedData]::Unprotect($raw, $ent, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)",
      "[Console]::Out.Write([System.Text.Encoding]::UTF8.GetString($plain))"
    ].join("; ");
    jsonText = execFileSync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", ps], {
      encoding: "utf8",
      timeout: 10000,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, ALLDE_ARENA_DPAPI_PATH: dpapiPath }
    });
  } catch (error) {
    throw new Error(`解密 Arena 模型助手节点源失败（请确认与模型助手在同一 Windows 用户下运行）：${error instanceof Error ? error.message : String(error)}`);
  }
  let data;
  try { data = JSON.parse(jsonText); } catch { throw new Error("Arena 模型助手节点源内容解析失败（JSON 格式无效）。"); }
  const sources = Array.isArray(data?.Sources) ? data.Sources : [];
  const originLabels = { subscription: "订阅", v2rayn: "v2rayN", clash: "Clash", http: "HTTP", https: "HTTPS", socks5: "SOCKS5", text: "手动" };
  const used = new Map();
  const items = [];
  let totalSkipped = 0;
  const wantedId = String(targetSourceId ?? "").trim();
  for (const src of sources) {
    const srcId = String(src?.Id ?? "").trim();
    if (wantedId && srcId !== wantedId) continue;
    if (!wantedId && src?.Enabled === false) continue;
    const nodes = Array.isArray(src?.Nodes) ? src.Nodes : [];
    const entries = [];
    const seededDelays = {};
    let skipped = 0;
    for (const item of nodes) {
      if (item?.Enabled === false) continue;
      const node = item?.Node ?? item;
      const base = String(node?.Name ?? "").trim() || `${node?.Server ?? "node"}:${node?.Port ?? 0}`;
      const n = (used.get(base) ?? 0) + 1;
      used.set(base, n);
      const finalName = n > 1 ? `${base} (${n})` : base;
      const entry = arenaNodeToMihomo(node, finalName);
      if (entry) {
        entries.push(entry);
        const delayMs = Number(item?.DelayMs);
        if (delayMs > 0 && delayMs < 5000) seededDelays[finalName] = { cloudflare: delayMs };
      } else {
        skipped++;
        totalSkipped++;
      }
    }
    if (!entries.length) continue;
    const originType = String(src?.Type ?? "").trim().toLowerCase();
    const originLabel = originLabels[originType] || originType || "节点源";
    const detail = src?.Url ? safeUrlText(src.Url)
      : src?.Directory ? String(src.Directory).trim()
      : (src?.Host && Number(src?.Port) > 0) ? `${String(src.Host).trim()}:${Number(src.Port)}`
      : `来自模型助手 · ${originLabel}`;
    items.push({
      arenaSourceId: srcId || crypto.createHash("sha1").update(String(src?.Name ?? "")).digest("hex").slice(0, 12),
      name: String(src?.Name ?? "").trim() || `模型助手 · ${originLabel}`,
      originType,
      detail,
      content: "proxies:\n" + entries.map((e) => (e && typeof e.__rawYaml === "string" ? e.__rawYaml : `  - ${JSON.stringify(e)}`)).join("\n") + "\n",
      count: entries.length,
      skipped,
      seededDelays,
      note: skipped ? `另有 ${skipped} 个节点的协议 / 传输暂不支持，未导入` : ""
    });
  }
  if (!items.length) {
    if (wantedId) throw new Error("模型助手中已找不到该节点源，或该来源当前没有已启用的可用节点。");
    throw new Error(`Arena 模型助手代理池里没有可用的已启用节点（共 ${sources.length} 个来源${totalSkipped ? `，${totalSkipped} 个暂不支持` : ""}）。`);
  }
  return {
    dpapiPath,
    directory: path.dirname(dpapiPath),
    items,
    totalSources: sources.length,
    skipped: totalSkipped
  };
}

/** 自动探测本机正在运行的 v2rayN / Clash 客户端节点库目录（处理中文目录 UTF-8 编码，只读不修改外部客户端）。 */
export function discoverRunningLocalProxyClient(excludeDir = "") {
  if (process.platform === "win32") {
    try {
      const out = execFileSync("powershell.exe", [
        "-NoLogo", "-NoProfile", "-NonInteractive", "-Command",
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(v2rayN|xray|sing-box|clash|verge|mihomo)' } | ForEach-Object { try { $_.Path } catch {} } | Where-Object { $_ } | Select-Object -Unique; exit 0"
      ], { encoding: "utf8", timeout: 4000, windowsHide: true });
      const excl = excludeDir ? path.resolve(excludeDir).toLowerCase() : "";
      for (const raw of out.split(/\r?\n/)) {
        let cur = raw.trim();
        if (!cur) continue;
        cur = path.dirname(cur);
        for (let depth = 0; depth < 4 && cur; depth++) {
          const norm = path.resolve(cur).toLowerCase();
          if (excl && norm.startsWith(excl)) break;
          if (fs.existsSync(path.join(cur, "guiConfigs", "guiNDB.db")) || fs.existsSync(path.join(cur, "guiNDB.db"))) {
            return { kind: "v2rayn", directory: cur, name: `v2rayN · ${path.basename(cur)}` };
          }
          if (fs.existsSync(path.join(cur, "profiles")) && !fs.existsSync(path.join(cur, "state.json"))) {
            try { if (readClashDirectory(cur).length > 0) return { kind: "clash", directory: cur, name: `Clash · ${path.basename(cur)}` }; } catch { }
          }
          const parent = path.dirname(cur);
          if (parent === cur) break;
          cur = parent;
        }
      }
    } catch { }
  }
  const home = os.homedir();
  for (const cand of [
    path.join(home, ".config", "clash"),
    path.join(home, ".config", "mihomo"),
    process.env.APPDATA ? path.join(process.env.APPDATA, "io.github.clash-verge-rev.clash-verge-rev") : ""
  ]) {
    if (!cand || !fs.existsSync(cand)) continue;
    try { if (readClashDirectory(cand).length > 0) return { kind: "clash", directory: cand, name: `Clash · ${path.basename(cand)}` }; } catch { }
  }
  return null;
}

/** HTTP / HTTPS / SOCKS5 单个代理转 mihomo 节点。 */
export function hostProxyToMihomo(type, spec, name) {
  const host = String(spec?.host ?? "").trim().replace(/^\[|\]$/g, "");
  const port = Number(String(spec?.port ?? "").trim());
  if (!host || /[\s/]/.test(host)) throw new Error("请填写主机地址（IP 或主机名）。");
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error("端口必须是 1–65535 的整数。");
  const entry = { name, type: type === "socks5" ? "socks5" : "http", server: host, port };
  if (type === "socks5") entry.udp = true;
  if (type === "https") { entry.tls = true; entry["skip-cert-verify"] = false; }
  const username = String(spec?.username ?? "");
  const password = String(spec?.password ?? "");
  if (username) entry.username = username;
  if (password) entry.password = password;
  return "proxies:\n  - " + JSON.stringify(entry) + "\n";
}

export class TunnelProxyManager {
  constructor(options) {
    this.corePath = options.corePath;
    this.root = options.storagePath;
    this.log = options.log ?? (() => void 0);
    this.resolveSystemProxy = options.resolveSystemProxy ?? (() => void 0);
    this.fetchText = options.fetchText ?? defaultFetchText;
    this.getProvider = options.getProvider; // hark-proxy-per-mode
    this.stateFile = path.join(this.root, "state.json");
    this.configFile = path.join(this.root, "config.yaml");
    this.providerDir = path.join(this.root, "providers");
    this.state = this.loadState();
    this.activeProvider = this.state.activeProvider || ""; // hark-proxy-per-mode
    this.child = void 0;
    this.starting = void 0;
    this.testing = void 0;
    this.lastError = "";
    this.cloudWinners = new Map();
    this.cloudResolving = new Map();
    this.cloudHttpRtt = new Map();
    this.cloudKnownSpeed = new Map();
    this.cloudActiveNode = "";
    this.cloudUsedRecently = 0;
    this._lastAutoDiscoverAt = 0;
  }

  loadState() {
    let value = {};
    try { value = JSON.parse(fs.readFileSync(this.stateFile, "utf8")); } catch { }
    const rawSources = Array.isArray(value.sources) ? value.sources.filter((s) => s && typeof s.id === "string") : [];
    const byKey = new Map();
    const dedupedSources = [];
    for (const s of rawSources) {
      const k = canonicalSourceKey(s);
      if (!k) {
        dedupedSources.push(s);
        continue;
      }
      if (byKey.has(k)) {
        const prevIdx = byKey.get(k);
        const prev = dedupedSources[prevIdx];
        const prevTs = Date.parse(prev.updatedAt || "") || 0;
        const curTs = Date.parse(s.updatedAt || "") || 0;
        const drop = curTs >= prevTs ? prev : s;
        if (curTs >= prevTs) dedupedSources[prevIdx] = s;
        for (let p = 0; p < Math.max(1, Number(drop.parts) || 1); p++) {
          try { fs.rmSync(path.join(this.providerDir, p ? `${drop.id}-${p}.txt` : `${drop.id}.txt`), { force: true }); } catch { }
        }
      } else {
        byKey.set(k, dedupedSources.length);
        dedupedSources.push(s);
      }
    }
    return {
      mode: MODES.has(value.mode) ? value.mode : "system",
      node: typeof value.node === "string" ? value.node : "",
      sources: dedupedSources,
      mixedPort: Number(value.mixedPort) || 0,
      cloudMixedPort: Number(value.cloudMixedPort) || 0,
      probePorts: Array.isArray(value.probePorts) ? value.probePorts.map((p) => Number(p) || 0).filter((p) => p > 0) : [],
      controllerPort: Number(value.controllerPort) || 0,
      secret: typeof value.secret === "string" && value.secret ? value.secret : crypto.randomBytes(16).toString("hex"),
      delays: value.delays && typeof value.delays === "object" ? value.delays : {},
      testedAt: typeof value.testedAt === "string" ? value.testedAt : "",
      // hark-node-delete: 用户在节点表里删掉的节点（按名称），不再列出、不测速、不能选；来源更新后仍保持删除。
      hiddenNodes: Array.isArray(value.hiddenNodes) ? value.hiddenNodes.filter((n) => typeof n === "string") : [],
      // hark-proxy-per-mode: 每种隧道模式各自的「系统代理 / 直连 / 节点」选择
      perProvider: value.perProvider && typeof value.perProvider === "object" ? value.perProvider : {},
      activeProvider: typeof value.activeProvider === "string" ? value.activeProvider : "",
      userClearedSources: Boolean(value.userClearedSources)
    };
  }

  async saveState() {
    if (this.activeProvider) { this.state.perProvider[this.activeProvider] = { mode: this.state.mode, node: this.state.node }; this.state.activeProvider = this.activeProvider; } // hark-proxy-per-mode
    await fsp.mkdir(this.root, { recursive: true });
    const tmp = this.stateFile + ".tmp";
    await fsp.writeFile(tmp, JSON.stringify(this.state, null, 2), "utf8");
    await fsp.rename(tmp, this.stateFile);
  }

  coreAvailable() { return Boolean(this.corePath) && fs.existsSync(this.corePath); }

  /** system = 调用方沿用原有的系统代理逻辑；direct = 不走代理；node = 本机 mihomo 混合端口。 */
  /** hark-proxy-per-mode: 隧道模式变了就换成那个模式自己保存的代理选择（没设过的模式默认系统代理）。 */
  syncProvider() {
    const p = String(this.getProvider?.() ?? "");
    if (!p || p === this.activeProvider) return;
    const per = this.state.perProvider;
    const saved = this.activeProvider ? per[p] : { mode: this.state.mode, node: this.state.node };
    if (this.activeProvider) per[this.activeProvider] = { mode: this.state.mode, node: this.state.node };
    const hidden = new Set(this.state.hiddenNodes ?? []);
    if (saved && MODES.has(saved.mode) && !(saved.mode === "node" && (!saved.node || hidden.has(saved.node)))) { this.state.mode = saved.mode; this.state.node = typeof saved.node === "string" ? saved.node : ""; }
    else { this.state.mode = "system"; this.state.node = ""; }
    this.activeProvider = p;
    void this.saveState().catch(() => void 0);
    if (this.state.mode === "node" && this.child) void this.applySelection().catch(() => void 0);
  }
  tunnelProxyMode() { this.syncProvider(); return this.state.mode; }
  nodeProxyUrl() { return this.state.mixedPort ? `http://127.0.0.1:${this.state.mixedPort}` : void 0; }
  isCloudProxyActive() { return this.cloudWinners.size > 0 || (this.cloudUsedRecently > 0 && Date.now() - this.cloudUsedRecently < 30 * 60 * 1000); }
  invalidateCloudWinners() { this.cloudWinners.clear(); this.cloudHttpRtt.clear(); }

  /** 隧道启动前调用：node 模式下确保内核在跑、已选中节点；云服务器使用导入节点时同步保活。 */
  async ensureForTunnels() {
    this.syncProvider();
    const needTunnel = this.state.mode === "node";
    const needCloud = this.isCloudProxyActive() && this.state.sources.length > 0 && this.coreAvailable();
    if (!needTunnel && !needCloud) return;
    await this.ensureCore();
    if (needTunnel) await this.applySelection();
    if (needCloud && this.cloudActiveNode) {
      await this.controller("PUT", `/proxies/${encodeURIComponent(CLOUD_PROXY_GROUP)}`, { name: this.cloudActiveNode }).catch(() => void 0);
    }
  }

  buildConfig() {
    const lines = [
      `mixed-port: ${this.state.mixedPort}`,
      "allow-lan: false",
      "bind-address: 127.0.0.1",
      "mode: rule",
      "log-level: warning",
      "ipv6: false",
      "unified-delay: true",
      "geo-auto-update: false",
      "find-process-mode: off",
      `external-controller: 127.0.0.1:${this.state.controllerPort}`,
      `secret: ${yamlString(this.state.secret)}`,
      "profile:",
      "  store-selected: false",
      "  store-fake-ip: false"
    ];
    const hasCloudListeners = Number(this.state.cloudMixedPort) > 0;
    const probePorts = Array.isArray(this.state.probePorts) ? this.state.probePorts.filter((p) => Number(p) > 0) : [];
    if (hasCloudListeners) {
      lines.push(
        "listeners:",
        '  - name: "allde-cloud-main"',
        "    type: mixed",
        `    port: ${this.state.cloudMixedPort}`,
        "    listen: 127.0.0.1",
        "    udp: false",
        `    proxy: ${yamlString(CLOUD_PROXY_GROUP)}`
      );
      for (let i = 0; i < probePorts.length; i++) {
        lines.push(
          `  - name: "allde-cloud-probe-${i}"`,
          "    type: mixed",
          `    port: ${probePorts[i]}`,
          "    listen: 127.0.0.1",
          "    udp: false",
          `    proxy: ${yamlString(`${CLOUD_PROXY_GROUP}-PROBE-${i}`)}`
        );
      }
    }
    const system = systemProxyToMihomo(this.resolveSystemProxy());
    const groupProxies = [TUNNEL_PROXY_DIRECT];
    if (system) {
      lines.push("proxies:", `  - ${JSON.stringify(system)}`);
      groupProxies.push(TUNNEL_PROXY_SYSTEM);
    }
    const providers = this.state.sources.filter((s) => fs.existsSync(this.sourceFile(s.id)));
    if (providers.length) {
      lines.push("proxy-providers:");
      for (const source of providers) {
        for (let part = 0; part < this.partCount(source); part++) {
          const file = this.sourceFile(source.id, part);
          if (!fs.existsSync(file)) continue;
          lines.push(`  ${yamlString(this.providerKey(source.id, part))}:`, "    type: file", `    path: ${yamlString(file)}`, "    health-check:", "      enable: false");
        }
      }
    }
    const used = providers.flatMap((s) => Array.from({ length: this.partCount(s) }, (_, part) => part).filter((part) => fs.existsSync(this.sourceFile(s.id, part))).map((part) => this.providerKey(s.id, part)));
    lines.push("proxy-groups:", `  - name: ${yamlString(TUNNEL_PROXY_GROUP)}`, "    type: select", `    proxies: ${JSON.stringify(groupProxies)}`);
    if (used.length) lines.push(`    use: ${JSON.stringify(used)}`);
    if (hasCloudListeners) {
      lines.push(`  - name: ${yamlString(CLOUD_PROXY_GROUP)}`, "    type: select", `    proxies: ${JSON.stringify(groupProxies)}`);
      if (used.length) lines.push(`    use: ${JSON.stringify(used)}`);
      for (let i = 0; i < probePorts.length; i++) {
        lines.push(`  - name: ${yamlString(`${CLOUD_PROXY_GROUP}-PROBE-${i}`)}`, "    type: select", `    proxies: ${JSON.stringify(groupProxies)}`);
        if (used.length) lines.push(`    use: ${JSON.stringify(used)}`);
      }
    }
    lines.push("rules:", `  - MATCH,${TUNNEL_PROXY_GROUP}`, "");
    return lines.join("\n");
  }

  sourceFile(id, part = 0) { return path.join(this.providerDir, part ? `${id}-${part}.txt` : `${id}.txt`); }
  providerKey(id, part = 0) { return part ? `src_${id}_${part}` : `src_${id}`; }
  partCount(source) { return Math.max(1, Number(source?.parts) || 1); }

  async controller(method, route, body, timeoutMs = 4000) {
    const port = this.state.controllerPort;
    if (!port) throw new Error("代理内核未启动。");
    const payload = body === void 0 ? void 0 : Buffer.from(JSON.stringify(body));
    return await new Promise((resolve, reject) => {
      const request = http.request({ host: "127.0.0.1", port, method, path: route, timeout: timeoutMs, agent: false,
        headers: { Authorization: `Bearer ${this.state.secret}`, ...(payload ? { "Content-Type": "application/json", "Content-Length": payload.length } : {}) } }, (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let data;
          try { data = text ? JSON.parse(text) : void 0; } catch { data = void 0; }
          resolve({ status: response.statusCode ?? 0, data, text });
        });
      });
      request.on("timeout", () => request.destroy(new Error("timeout")));
      request.on("error", reject);
      if (payload) request.write(payload);
      request.end();
    });
  }

  async coreAlive() {
    if (!this.state.controllerPort) return false;
    try { const r = await this.controller("GET", "/version", void 0, 800); return r.status === 200; } catch { return false; }
  }

  async ensureCore() {
    if (this.starting) return await this.starting;
    this.starting = this.startCore().finally(() => { this.starting = void 0; });
    return await this.starting;
  }

  async allocateCloudPorts(usedSet) {
    if (!this.state.cloudMixedPort || usedSet.has(this.state.cloudMixedPort) || await portOpen(this.state.cloudMixedPort)) {
      this.state.cloudMixedPort = await uniqueFreePort(usedSet);
    } else {
      usedSet.add(this.state.cloudMixedPort);
    }
    const nextProbes = [];
    for (let i = 0; i < CLOUD_PROBE_SLOTS; i++) {
      const prev = Number(this.state.probePorts?.[i]) || 0;
      if (prev && !usedSet.has(prev) && !(await portOpen(prev))) {
        usedSet.add(prev);
        nextProbes.push(prev);
      } else {
        nextProbes.push(await uniqueFreePort(usedSet));
      }
    }
    this.state.probePorts = nextProbes;
  }

  async startCore() {
    if (await this.coreAlive()) return; // 本窗口或另一个 AllDe 窗口已在跑同一份配置
    if (!this.coreAvailable()) throw new Error(`缺少内置代理内核：${this.corePath || "mihomo"}`);
    const usedPorts = new Set();
    if (!this.state.mixedPort || await portOpen(this.state.mixedPort)) this.state.mixedPort = await uniqueFreePort(usedPorts);
    else usedPorts.add(this.state.mixedPort);
    if (!this.state.controllerPort || usedPorts.has(this.state.controllerPort) || await portOpen(this.state.controllerPort)) this.state.controllerPort = await uniqueFreePort(usedPorts);
    else usedPorts.add(this.state.controllerPort);
    await this.allocateCloudPorts(usedPorts);
    await this.saveState();
    await fsp.mkdir(this.providerDir, { recursive: true });
    await fsp.writeFile(this.configFile, this.buildConfig(), "utf8");
    const output = [];
    const child = spawn(this.corePath, ["-d", this.root, "-f", this.configFile], { cwd: this.root, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    this.child = child;
    const keep = (chunk) => { for (const line of String(chunk).split(/\r?\n/)) if (line.trim() && output.length < 20) output.push(line.trim()); };
    child.stdout?.on("data", keep);
    child.stderr?.on("data", keep);
    child.on("exit", (code) => {
      if (this.child === child) this.child = void 0;
      this.log(`[tunnel-proxy] mihomo exited (code=${code})`);
    });
    child.on("error", (error) => this.log(`[tunnel-proxy] mihomo failed to start: ${error.message}`));
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) break;
      if (await this.coreAlive()) {
        this.log(`[tunnel-proxy] mihomo ready: mixed 127.0.0.1:${this.state.mixedPort}`);
        return;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    try { child.kill(); } catch { }
    throw new Error(`代理内核启动失败：${output.slice(-5).join(" | ") || "控制接口未就绪"}`);
  }

  async reloadCore() {
    if (!(await this.coreAlive())) return;
    await fsp.writeFile(this.configFile, this.buildConfig(), "utf8");
    const r = await this.controller("PUT", "/configs?force=true", { path: this.configFile }, 10000);
    if (r.status >= 300) throw new Error(`代理内核重新加载失败：${r.data?.message ?? r.status}`);
    if (this.state.mode === "node" && this.state.node) {
      try {
        await this.applySelection();
      } catch {
        this.state.mode = "system";
        this.state.node = "";
        await this.saveState().catch(() => void 0);
      }
    }
    if (this.cloudActiveNode) {
      await this.controller("PUT", `/proxies/${encodeURIComponent(CLOUD_PROXY_GROUP)}`, { name: this.cloudActiveNode }).catch(() => void 0);
    }
  }

  async ensureCloudCore() {
    await this.ensureCore();
    const hasProbes = Array.isArray(this.state.probePorts) && this.state.probePorts.length >= CLOUD_PROBE_SLOTS;
    const chk = await this.controller("GET", `/proxies/${encodeURIComponent(CLOUD_PROXY_GROUP)}`).catch(() => ({ status: 0 }));
    if (chk.status !== 200 || !this.state.cloudMixedPort || !hasProbes) {
      const usedPorts = new Set([this.state.mixedPort, this.state.controllerPort].filter(Boolean));
      this.state.cloudMixedPort = 0;
      this.state.probePorts = [];
      await this.allocateCloudPorts(usedPorts);
      await this.saveState();
      await this.reloadCore();
    }
  }

  async applySelection() {
    if (this.state.mode !== "node" || !this.state.node) return;
    const r = await this.controller("PUT", `/proxies/${encodeURIComponent(TUNNEL_PROXY_GROUP)}`, { name: this.state.node });
    if (r.status >= 300) throw new Error(`节点「${this.state.node}」不存在或无法选中：${r.data?.message ?? r.status}`);
  }

  async listNodes() {
    if (!(await this.coreAlive())) return [];
    const r = await this.controller("GET", "/providers/proxies");
    const providers = r.data?.providers ?? {};
    const nodes = [];
    const hidden = new Set(this.state.hiddenNodes ?? []);
    for (const source of this.state.sources) {
      for (let part = 0; part < this.partCount(source); part++) {
        const provider = providers[this.providerKey(source.id, part)];
        for (const proxy of provider?.proxies ?? []) if (!hidden.has(proxy.name)) nodes.push({ name: proxy.name, type: proxy.type, sourceId: source.id, provider: this.providerKey(source.id, part) });
      }
    }
    return nodes;
  }

  async getState() {
    this.syncProvider();
    if (this.state.sources.some((s) => (s.kind === "v2rayn" || s.kind === "clash" || s.kind === "arena") && s.directory && Number(s.schemaVer) !== V2RAYN_SCHEMA_VER)) {
      await this.refreshModifiedDirectorySources(false).catch(() => void 0);
    }
    const system = this.resolveSystemProxy();
    let nodes = [];
    if (this.state.sources.length && this.coreAvailable()) {
      try { await this.ensureCore(); nodes = await this.listNodes(); this.lastError = ""; }
      catch (error) { this.lastError = error instanceof Error ? error.message : String(error); }
    }
    const counts = new Map();
    for (const node of nodes) counts.set(node.sourceId, (counts.get(node.sourceId) ?? 0) + 1);
    const delayOf = (name) => this.state.delays[name] ?? {};
    return {
      provider: this.activeProvider,
      providerLabel: ({ cloudflare: "Cloudflare 快速隧道", "cloudflare-named": "Cloudflare 命名隧道", tailscale: "Tailscale Funnel", ngrok: "ngrok" })[this.activeProvider] ?? "",
      mode: this.state.mode,
      node: this.state.node,
      coreAvailable: this.coreAvailable(),
      coreRunning: await this.coreAlive(),
      proxyUrl: this.state.mode === "node" ? this.nodeProxyUrl() ?? "" : this.state.mode === "direct" ? "" : system ?? "",
      systemProxy: system ?? "",
      targets: TUNNEL_PROXY_TARGETS.map(({ key, label, usedBy }) => ({ key, label, usedBy })),
      rows: [
        { id: "system", name: "系统代理", detail: system || "未检测到", kind: "system", delays: delayOf(TUNNEL_PROXY_SYSTEM) },
        { id: "direct", name: "直连", detail: "不经过代理", kind: "direct", delays: delayOf(TUNNEL_PROXY_DIRECT) },
        ...nodes.map((n) => ({ id: "node:" + n.name, name: n.name, detail: n.type, kind: "node", sourceId: n.sourceId, delays: delayOf(n.name) }))
      ],
      sources: this.state.sources.map((s) => ({ id: s.id, name: s.name, kind: s.kind, detail: s.url ? safeUrlText(s.url) : s.arenaDetail ?? s.directory ?? s.endpoint ?? "", updatable: s.kind === "subscription" || s.kind === "clash" || s.kind === "v2rayn" || s.kind === "arena", note: s.note ?? "", updatedAt: s.updatedAt, count: counts.get(s.id) ?? 0 })),
      testing: Boolean(this.testing),
      progress: this.testing ? { ...this.progress } : void 0,
      testedAt: this.state.testedAt,
      lastError: this.testError || this.lastError
    };
  }

  async setMode(mode, node) {
    this.syncProvider();
    if (!MODES.has(mode)) throw new Error("隧道代理模式必须是 system、direct 或 node。");
    if (mode === "node") {
      if (typeof node !== "string" || !node) throw new Error("请选择一个节点。");
      await this.ensureCore();
      const names = new Set((await this.listNodes()).map((n) => n.name));
      if (!names.has(node)) throw new Error(`没有找到节点「${node}」。`);
      this.state.node = node;
    }
    this.state.mode = mode;
    await this.saveState();
    if (mode === "node") await this.applySelection();
    return await this.getState();
  }

  async importSource(text, name) {
    const parsed = classifyImport(text);
    if (parsed.kind === "subscription") {
      const existing = this.state.sources.find((s) => s.kind === "subscription" && String(s.url ?? "").trim() === parsed.url);
      if (existing) {
        if (name && String(name).trim()) existing.name = String(name).trim();
        return await this.updateSource(existing.id);
      }
    }
    const id = crypto.randomBytes(6).toString("hex");
    let content;
    let label = String(name ?? "").trim();
    if (parsed.kind === "subscription") {
      content = await this.fetchText(parsed.url);
      if (!label) { try { label = new URL(parsed.url).hostname; } catch { label = "订阅"; } }
    } else {
      content = parsed.content;
      if (!label) label = "手动导入";
    }
    const source = { id, name: label, kind: parsed.kind, url: parsed.kind === "subscription" ? parsed.url : void 0, updatedAt: new Date().toISOString() };
    return await this.addSource(source, [content]);
  }

  /** tunnel-proxy-import-step01: 按导入方式导入（同 Arena 模型助手的节点源类型，另保留粘贴分享链接 / 文本）。 */
  async importSpec(spec) {
    const type = String(spec?.type ?? "");
    if (!TUNNEL_PROXY_SOURCE_TYPES.includes(type)) throw new Error("不支持的导入方式。");
    const name = String(spec?.name ?? "").trim();
    if (type === "subscription") {
      const url = String(spec?.url ?? "").trim();
      if (!/^https?:\/\/\S+$/i.test(url)) throw new Error("订阅链接必须是 http:// 或 https:// 开头的完整地址。");
      return await this.importSource(url, name);
    }
    if (type === "text") {
      const text = String(spec?.text ?? "").trim();
      if (!text) throw new Error("请粘贴节点分享链接、Base64 订阅内容或 Clash YAML。");
      const parsed = classifyImport(text);
      if (parsed.kind === "subscription") return await this.importSource(text, name);
      const id = crypto.randomBytes(6).toString("hex");
      return await this.addSource({ id, name: name || "手动导入", kind: "text", updatedAt: new Date().toISOString() }, [parsed.content]);
    }
    const id = crypto.randomBytes(6).toString("hex");
    if (type === "http" || type === "https" || type === "socks5") {
      const host = String(spec?.host ?? "").trim();
      const label = name || `${type.toUpperCase()} ${host}:${String(spec?.port ?? "").trim()}`;
      const endpoint = `${host}:${String(spec?.port ?? "").trim()}`;
      const content = hostProxyToMihomo(type, spec, label);
      const candKey = canonicalSourceKey({ kind: type, endpoint });
      const existing = candKey ? this.state.sources.find((s) => canonicalSourceKey(s) === candKey) : void 0;
      if (existing) {
        existing.name = label;
        existing.updatedAt = new Date().toISOString();
        await this.writeParts(existing, [content]);
        this.invalidateCloudWinners();
        await this.saveState();
        if (await this.coreAlive()) await this.reloadCore(); else if (this.coreAvailable()) await this.ensureCore();
        return await this.getState();
      }
      return await this.addSource({ id, name: label, kind: type, endpoint, updatedAt: new Date().toISOString() }, [content]);
    }
    if (type === "arena") {
      const pool = readArenaProxyPool(spec?.directory || "");
      const directory = pool.directory;
      // 清理旧版合并成单个「Arena 模型助手」来源的残留记录，避免与逐源导入重复
      const legacyKey = `arena:${path.resolve(directory).toLowerCase()}`;
      const legacySources = this.state.sources.filter((s) => s.kind === "arena" && !s.arenaSourceId && canonicalSourceKey(s) === legacyKey);
      for (const leg of legacySources) {
        await this.removeParts(leg);
      }
      if (legacySources.length) {
        const legacyIds = new Set(legacySources.map((s) => s.id));
        this.state.sources = this.state.sources.filter((s) => !legacyIds.has(s.id));
      }
      const now = new Date().toISOString();
      for (const item of pool.items) {
        const candKey = canonicalSourceKey({ kind: "arena", directory, arenaSourceId: item.arenaSourceId });
        let target = this.state.sources.find((s) => canonicalSourceKey(s) === candKey);
        if (target) {
          target.name = name && pool.items.length === 1 ? name : item.name;
          target.arenaDetail = item.detail;
          target.arenaOriginType = item.originType;
          target.note = item.note;
          target.schemaVer = V2RAYN_SCHEMA_VER;
          target.updatedAt = now;
        } else {
          target = {
            id: crypto.randomBytes(6).toString("hex"),
            name: name && pool.items.length === 1 ? name : item.name,
            kind: "arena",
            arenaSourceId: item.arenaSourceId,
            arenaOriginType: item.originType,
            arenaDetail: item.detail,
            directory,
            note: item.note,
            schemaVer: V2RAYN_SCHEMA_VER,
            updatedAt: now
          };
          this.state.sources.push(target);
        }
        await this.writeParts(target, [item.content]);
        if (item.seededDelays) {
          for (const [k, v] of Object.entries(item.seededDelays)) {
            if (!this.state.delays[k]) this.state.delays[k] = v;
          }
        }
      }
      this.state.userClearedSources = false;
      this.invalidateCloudWinners();
      await this.saveState();
      if (await this.coreAlive()) await this.reloadCore();
      else if (this.coreAvailable()) await this.ensureCore();
      return await this.getState();
    }
    const directory = resolveSourceDirectory(spec?.directory);
    const candKey = canonicalSourceKey({ kind: type, directory });
    const existing = candKey ? this.state.sources.find((s) => canonicalSourceKey(s) === candKey) : void 0;
    if (existing) {
      if (name) existing.name = name;
      return await this.updateSource(existing.id);
    }
    const source = { id, name: name || `${type === "clash" ? "Clash" : "v2rayN"} · ${path.basename(directory)}`, kind: type, directory, schemaVer: V2RAYN_SCHEMA_VER, updatedAt: new Date().toISOString() };
    const parts = await this.readDirectorySource(source);
    return await this.addSource(source, parts);
  }

  async readDirectorySource(source) {
    if (source.kind === "clash") { source.note = ""; source.schemaVer = V2RAYN_SCHEMA_VER; return readClashDirectory(source.directory); }
    if (source.kind === "arena") {
      const pool = readArenaProxyPool(source.directory, source.arenaSourceId || "");
      source.schemaVer = V2RAYN_SCHEMA_VER;
      const picked = source.arenaSourceId ? pool.items[0] : null;
      const seeded = picked ? picked.seededDelays : Object.assign({}, ...pool.items.map((i) => i.seededDelays));
      if (seeded) {
        for (const [k, v] of Object.entries(seeded)) {
          if (!this.state.delays[k]) this.state.delays[k] = v;
        }
      }
      if (picked) {
        source.name = picked.name;
        source.arenaDetail = picked.detail;
        source.note = picked.note || "";
        return [picked.content];
      }
      source.note = pool.skipped ? `另有 ${pool.skipped} 个节点的协议 / 传输暂不支持，未导入` : "";
      return pool.items.map((i) => i.content);
    }
    const result = await readV2rayNDirectory(source.directory);
    source.schemaVer = V2RAYN_SCHEMA_VER;
    if (result.seededDelays) {
      for (const [k, v] of Object.entries(result.seededDelays)) {
        if (!this.state.delays[k]) this.state.delays[k] = v;
      }
    }
    if (result.seededSpeeds) {
      for (const [k, v] of Object.entries(result.seededSpeeds)) {
        if (Number(v) > 0) this.cloudKnownSpeed.set(k, Number(v));
      }
    }
    source.note = result.skipped ? `另有 ${result.skipped} 个节点的协议 / 传输暂不支持，未导入` : "";
    return [result.content];
  }

  async ensureAutoDiscoveredLocalSource() {
    if (this.state.sources.length > 0 || this.state.userClearedSources || !this.coreAvailable()) return;
    if (Date.now() - this._lastAutoDiscoverAt < 30000) return;
    if (this._autoDiscovering) return await this._autoDiscovering;
    this._autoDiscovering = (async () => {
      this._lastAutoDiscoverAt = Date.now();
      const found = discoverRunningLocalProxyClient(this.root);
      if (!found) return;
      try {
        await this.importSpec({ type: found.kind, directory: found.directory, name: found.name });
        this.log(`[cloud-proxy] 已自动同步本机代理客户端节点池：${found.name}`);
      } catch (err) {
        this.log(`[cloud-proxy] 自动同步本机节点池跳过：${err instanceof Error ? err.message : String(err)}`);
      }
    })().finally(() => { this._autoDiscovering = void 0; });
    await this._autoDiscovering;
  }

  async writeParts(source, parts) {
    await fsp.mkdir(this.providerDir, { recursive: true });
    const old = this.partCount(source);
    for (let part = 0; part < parts.length; part++) await fsp.writeFile(this.sourceFile(source.id, part), parts[part], "utf8");
    for (let part = parts.length; part < old; part++) await fsp.rm(this.sourceFile(source.id, part), { force: true });
    source.parts = parts.length;
  }

  async removeParts(source) {
    for (let part = 0; part < this.partCount(source); part++) await fsp.rm(this.sourceFile(source.id, part), { force: true });
  }

  async addSource(source, parts) {
    const id = source.id;
    await this.writeParts(source, parts);
    this.state.sources.push(source);
    this.state.userClearedSources = false;
    this.invalidateCloudWinners();
    await this.saveState();
    try {
      if (await this.coreAlive()) await this.reloadCore(); else await this.ensureCore();
      const count = (await this.listNodes()).filter((n) => n.sourceId === id).length;
      if (!count) throw new Error("没有识别出任何节点（支持订阅链接、ss/vmess/vless/trojan/hysteria2 等分享链接、Base64 订阅内容、Clash YAML、HTTP/HTTPS/SOCKS5、Clash 目录、v2rayN 目录、Arena 模型助手）。");
    } catch (error) {
      this.state.sources = this.state.sources.filter((s) => s.id !== id);
      await this.saveState();
      await this.removeParts(source);
      try { await this.reloadCore(); } catch { }
      throw error;
    }
    return await this.getState();
  }

  async updateSource(id) {
    const source = this.state.sources.find((s) => s.id === id);
    if (!source) throw new Error("没有这个节点来源。");
    if (source.kind === "clash" || source.kind === "v2rayn" || source.kind === "arena") {
      await this.writeParts(source, await this.readDirectorySource(source));
    } else {
      if (source.kind !== "subscription" || !source.url) throw new Error("这个节点源没有订阅地址或目录，无法更新。");
      const content = await this.fetchText(source.url);
      await this.writeParts(source, [content]);
    }
    source.updatedAt = new Date().toISOString();
    this.invalidateCloudWinners();
    await this.saveState();
    if (await this.coreAlive()) await this.reloadCore(); else if (this.coreAvailable()) await this.ensureCore();
    return await this.getState();
  }

  async removeSource(id) {
    const before = this.state.sources.length;
    const source = this.state.sources.find((s) => s.id === id);
    this.state.sources = this.state.sources.filter((s) => s.id !== id);
    if (this.state.sources.length === before) throw new Error("没有这个节点来源。");
    if (!this.state.sources.length) this.state.userClearedSources = true;
    await this.removeParts(source);
    this.invalidateCloudWinners();
    const remaining = new Set();
    try { await this.reloadCore(); for (const n of await this.listNodes()) remaining.add(n.name); } catch { }
    if (this.state.mode === "node" && !remaining.has(this.state.node)) { this.state.mode = "system"; this.state.node = ""; }
    await this.saveState();
    return await this.getState();
  }

  /** hark-node-delete: 删除指定节点（只从列表隐藏，不改订阅 / 目录本身）。删掉的是正在用的节点时退回系统代理。 */
  async removeNodes(names) {
    const list = (Array.isArray(names) ? names : [names]).filter((n) => typeof n === "string" && n);
    if (!list.length) return await this.getState();
    const hidden = new Set(this.state.hiddenNodes ?? []);
    for (const name of list) { hidden.add(name); delete this.state.delays[name]; }
    this.state.hiddenNodes = [...hidden];
    this.invalidateCloudWinners();
    if (this.state.mode === "node" && hidden.has(this.state.node)) { this.state.mode = "system"; this.state.node = ""; }
    await this.saveState();
    return await this.getState();
  }

  /** hark-node-delete: 一键清理——上次测速里到每个目标都超时的节点全部删除（没测过的不动）。 */
  async removeTimedOutNodes() {
    if (this.testing) throw new Error("正在测速，测完再清理。");
    const keys = TUNNEL_PROXY_TARGETS.map((t) => t.key);
    const dead = [];
    for (const node of await this.listNodes().catch(() => [])) {
      const d = this.state.delays[node.name];
      if (d && keys.every((k) => k in d && !(Number(d[k]) > 0))) dead.push(node.name);
    }
    if (!dead.length) throw new Error("没有全超时的节点（先点「测速」）。");
    return await this.removeNodes(dead);
  }

  /** 测速：系统代理、直连和全部节点，各自到每个目标。tunnel-proxy-stream-step01：后台进行、立即返回，
   *  结果边测边写进 state.delays，界面轮询 getState 流式刷新。 */
  async testLatency(options) {
    if (!this.testing) {
      this.progress = { done: 0, total: 0 };
      this.testError = "";
      this.testing = this.runLatency(options)
        .catch((error) => { this.testError = `测速失败：${error instanceof Error ? error.message : String(error)}`; this.log(`[tunnel-proxy] ${this.testError}`); })
        .finally(() => { this.testing = void 0; });
      await new Promise((r) => setTimeout(r, 50));
    }
    return await this.getState();
  }

  async runLatency(options = {}) {
    await this.ensureCore();
    await this.reloadCore().catch(() => void 0); // 系统代理地址可能变了
    // tunnel-proxy-latency-fix-step01: 订阅 / 目录里的节点属于 proxy-provider，mihomo 的 /proxies/{name}/delay 找不到它们（404，
    // 以前因此全部显示超时）；改走 /providers/proxies/{provider}/{name}/healthcheck。DIRECT 与系统代理仍走 /proxies。
    const fixedItems = [{ name: TUNNEL_PROXY_DIRECT }];
    if (systemProxyToMihomo(this.resolveSystemProxy())) fixedItems.push({ name: TUNNEL_PROXY_SYSTEM });
    const seen = new Set(fixedItems.map((i) => i.name));
    const rawNodes = [];
    for (const node of await this.listNodes()) {
      if (!seen.has(node.name)) {
        seen.add(node.name);
        rawNodes.push({ name: node.name, provider: node.provider, sourceId: node.sourceId });
      }
    }
    // 优先测当前选择的节点源与当前页面（从上到下），再测同节点源其余节点，最后测其它节点源。
    const selectedSourceId = typeof options?.sourceId === "string" ? options.sourceId.trim() : "";
    const priorityRank = new Map();
    if (Array.isArray(options?.priorityNames)) {
      for (const n of options.priorityNames) {
        if (typeof n === "string" && n && !priorityRank.has(n)) priorityRank.set(n, priorityRank.size);
      }
    }
    const nodeItems = rawNodes.map((n, idx) => ({ n, idx })).sort((a, b) => {
      const pa = priorityRank.has(a.n.name) ? priorityRank.get(a.n.name) : Number.POSITIVE_INFINITY;
      const pb = priorityRank.has(b.n.name) ? priorityRank.get(b.n.name) : Number.POSITIVE_INFINITY;
      if (pa !== pb) return pa - pb;
      if (selectedSourceId) {
        const sa = a.n.sourceId === selectedSourceId ? 0 : 1;
        const sb = b.n.sourceId === selectedSourceId ? 0 : 1;
        if (sa !== sb) return sa - sb;
      }
      return a.idx - b.idx;
    }).map((x) => x.n);
    const items = [...fixedItems, ...nodeItems];
    const delays = {};
    this.state.delays = delays; // 边测边显示：新结果直接进状态
    this.progress = { done: 0, total: items.length * TUNNEL_PROXY_TARGETS.length };
    const measure = async (item, target) => {
      const query = `timeout=${DELAY_TIMEOUT_MS}&url=${encodeURIComponent(target.url)}`;
      const route = item.provider
        ? `/providers/proxies/${encodeURIComponent(item.provider)}/${encodeURIComponent(item.name)}/healthcheck?${query}`
        : `/proxies/${encodeURIComponent(item.name)}/delay?${query}`;
      let value = -1;
      // tunnel-proxy-direct-retry-step01: 直连 / 系统代理不在节点池里抢并发，失败重试一次，并把原因写进日志。
      for (let attempt = 0; attempt < (item.provider ? 1 : 2) && value < 0; attempt++) {
        let reason = "";
        try {
          const r = await this.controller("GET", route, void 0, DELAY_TIMEOUT_MS + 3000);
          if (r.status === 200 && Number(r.data?.delay) > 0) value = Number(r.data.delay);
          else reason = `HTTP ${r.status} ${r.data?.message ?? ""}`.trim();
        } catch (error) { reason = error instanceof Error ? error.message : String(error); }
        if (value < 0 && !item.provider) this.log(`[tunnel-proxy] ${item.name} → ${target.key} 测速失败（第 ${attempt + 1} 次）：${reason}`);
      }
      (delays[item.name] ??= {})[target.key] = value;
      this.progress.done++;
      return value;
    };
    // 先测直连与系统代理，再按当前节点源 / 当前页面从上到下逐个节点测完所有目标（首个目标不通则其余目标直接记超时）。
    const [first, ...rest] = TUNNEL_PROXY_TARGETS;
    await Promise.all(fixedItems.map(async (item) => {
      for (const target of TUNNEL_PROXY_TARGETS) await measure(item, target);
    }));
    let next = 0;
    const worker = async () => {
      while (next < nodeItems.length) {
        const item = nodeItems[next++];
        const firstMs = await measure(item, first);
        if (firstMs > 0) {
          for (const target of rest) await measure(item, target);
        } else {
          for (const target of rest) {
            (delays[item.name] ??= {})[target.key] = -1;
            this.progress.done++;
          }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(DELAY_CONCURRENCY, nodeItems.length) }, worker));
    this.state.testedAt = new Date().toISOString();
    await this.saveState();
    return await this.getState();
  }

  async refreshModifiedDirectorySources(force = false) {
    if (!this.state.sources.length) return false;
    let updatedAny = false;
    for (const source of this.state.sources) {
      if ((source.kind !== "v2rayn" && source.kind !== "clash" && source.kind !== "arena") || !source.directory) continue;
      const diskMs = latestDirectoryMtimeMs(source);
      if (!diskMs) continue;
      const savedMs = Date.parse(source.updatedAt || "") || 0;
      const needUpgrade = Number(source.schemaVer) !== V2RAYN_SCHEMA_VER;
      if (!force && !needUpgrade && diskMs <= savedMs + 1000) continue;
      try {
        const parts = await this.readDirectorySource(source);
        await this.writeParts(source, parts);
        source.updatedAt = new Date(Math.max(Date.now(), Math.ceil(diskMs))).toISOString();
        updatedAny = true;
      } catch { }
    }
    if (updatedAny) {
      this.invalidateCloudWinners();
      await this.saveState();
      if (await this.coreAlive()) {
        await this.reloadCore().catch(() => void 0);
      }
    }
    return updatedAny;
  }

  /** 云服务器面板状态快照：不触发全量网络测速，若本机运行着 v2rayN / Clash 且尚未导入则自动同步节点池。 */
  async getCloudProxyStatus(input = {}) {
    if (!this.state.sources.length && !this.state.userClearedSources) {
      await this.ensureAutoDiscoveredLocalSource();
    } else {
      await this.refreshModifiedDirectorySources(false);
    }
    const sourcesCount = this.state.sources.length;
    if (!sourcesCount || !this.coreAvailable()) {
      return { hasImportedNodes: false, sourcesCount: 0, importedNodeCount: 0, selectedNode: "", selectedLatencyMs: 0, selectedUploadBps: 0, direct: false };
    }
    let importedNodeCount = 0;
    if (await this.coreAlive()) {
      try { importedNodeCount = (await this.listNodes()).length; } catch { }
    } else {
      try {
        await this.ensureCloudCore();
        importedNodeCount = (await this.listNodes()).length;
      } catch { }
    }
    const host = String(input?.host ?? "").trim().replace(/^\[|\]$/g, "");
    const port = Math.max(1, Math.min(65535, Number(input?.port) || 22));
    const hit = host ? this.cloudWinners.get(`${host}:${port}`) : void 0;
    return {
      hasImportedNodes: importedNodeCount > 0,
      sourcesCount,
      importedNodeCount,
      selectedNode: hit?.nodeName || "",
      selectedLatencyMs: hit?.latencyMs || 0,
      selectedUploadBps: hit?.uploadBps || 0,
      direct: Boolean(hit?.direct)
    };
  }

  /**
   * 云服务器专用智能最快节点选择器：
   * 全量并发扫描所有导入节点 + 目标 SSH 握手竞速 + 真实 TLS 上传带宽实测，
   * 选出上传带宽最高且延迟最低的节点，并挂载最多 4 路高速上传通道供并行分块上传加速。
   */
  async resolveCloudProxy(input = {}) {
    const forceRetest = Boolean(input?.forceRetest);
    if (!this.state.sources.length && !this.state.userClearedSources) {
      await this.ensureAutoDiscoveredLocalSource();
    } else {
      await this.refreshModifiedDirectorySources(forceRetest);
    }
    if (!this.state.sources.length || !this.coreAvailable()) {
      return { hasImportedNodes: false, importedNodeCount: 0, active: false };
    }
    this.cloudUsedRecently = Date.now();
    await this.ensureCloudCore();
    const allNodes = await this.listNodes();
    if (!allNodes.length) {
      return { hasImportedNodes: false, importedNodeCount: 0, active: false };
    }
    const targetHost = String(input?.host ?? "").trim().replace(/^\[|\]$/g, "");
    const targetPort = Math.max(1, Math.min(65535, Number(input?.port) || 22));
    if (!targetHost) {
      return { hasImportedNodes: true, importedNodeCount: allNodes.length, active: false };
    }
    const excludeList = Array.isArray(input?.excludeNodes) ? input.excludeNodes.filter((x) => typeof x === "string" && x) : [];
    const excludeSet = new Set(excludeList);
    const cacheKey = `${targetHost}:${targetPort}`;

    if (!forceRetest && !excludeSet.size) {
      const cached = this.cloudWinners.get(cacheKey);
      if (cached && Date.now() - cached.selectedAt < CLOUD_WINNER_TTL_MS && (cached.direct || allNodes.some((n) => n.name === cached.nodeName))) {
        if (!cached.direct) {
          this.cloudActiveNode = cached.nodeName;
          cached.port = this.state.cloudMixedPort;
          cached.proxyUrl = `http://127.0.0.1:${this.state.cloudMixedPort}`;
          await this.controller("PUT", `/proxies/${encodeURIComponent(CLOUD_PROXY_GROUP)}`, { name: cached.nodeName }).catch(() => void 0);
          const probePorts = this.state.probePorts || [];
          if (Array.isArray(cached.stripeProxies) && probePorts.length >= cached.stripeProxies.length) {
            cached.stripeProxies = cached.stripeProxies.map((sp, i) => ({ ...sp, port: probePorts[i] }));
            await Promise.all(cached.stripeProxies.map((sp, i) =>
              this.controller("PUT", `/proxies/${encodeURIComponent(`${CLOUD_PROXY_GROUP}-PROBE-${i}`)}`, { name: sp.nodeName }).catch(() => void 0)
            ));
          }
        }
        return { ...cached, hasImportedNodes: true, importedNodeCount: allNodes.length, cached: true };
      }
    }

    const inflightKey = `${cacheKey}|${forceRetest ? 1 : 0}|${[...excludeSet].sort().join(",")}`;
    if (this.cloudResolving.has(inflightKey)) {
      return await this.cloudResolving.get(inflightKey);
    }
    const task = this._raceCloudNodesForTarget(targetHost, targetPort, allNodes, excludeSet, forceRetest, cacheKey)
      .finally(() => { this.cloudResolving.delete(inflightKey); });
    this.cloudResolving.set(inflightKey, task);
    return await task;
  }

  async _raceCloudNodesForTarget(targetHost, targetPort, allNodes, excludeSet, forceRetest, cacheKey) {
    const nonDummy = allNodes.filter((n) => !DUMMY_NODE_RE.test(n.name) && !excludeSet.has(n.name));
    const pool = nonDummy.length ? nonDummy : allNodes.filter((n) => !excludeSet.has(n.name));
    if (!pool.length) {
      return { hasImportedNodes: true, importedNodeCount: allNodes.length, active: false, fallbackReason: "all_excluded" };
    }

    const getLiveRtt = (nodeName) => {
      const fast = this.cloudHttpRtt.get(nodeName);
      if (fast && Date.now() - fast.at < 8 * 60 * 1000) return fast.ms;
      return 0;
    };

    // Stage A: Two-phase high-concurrency Mihomo healthcheck:
    //   Phase 1 scans ALL non-VLESS dedicated nodes (VMess/SS/Hysteria2/Trojan/Socks5/HTTP) to completion first;
    //   Phase 2 sweeps VLESS nodes within remaining budget (64 concurrent workers).
    const runStageAHealthcheck = async () => {
      const testUrl = encodeURIComponent("http://connectivitycheck.gstatic.com/generate_204");
      const sortByNearby = (arr) => [...arr].sort((a, b) => (NEARBY_REGION_RE.test(a.name) ? 0 : 1) - (NEARBY_REGION_RE.test(b.name) ? 0 : 1));
      const dedicated = sortByNearby(pool.filter((n) => !isVlessNode(n)));
      const vlessNodes = sortByNearby(pool.filter((n) => isVlessNode(n)));
      const sweepList = async (list, deadlineMs) => {
        if (!list.length) return;
        const scanCap = Math.min(list.length, 1600);
        let idx = 0;
        const worker = async () => {
          while (idx < scanCap && Date.now() < deadlineMs) {
            const node = list[idx++];
            const route = `/providers/proxies/${encodeURIComponent(node.provider)}/${encodeURIComponent(node.name)}/healthcheck?timeout=1150&url=${testUrl}`;
            try {
              const r = await this.controller("GET", route, void 0, 1600);
              const ms = r.status === 200 && Number(r.data?.delay) > 0 ? Number(r.data.delay) : -1;
              this.cloudHttpRtt.set(node.name, { ms, at: Date.now() });
            } catch {
              this.cloudHttpRtt.set(node.name, { ms: -1, at: Date.now() });
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(64, scanCap) }, worker));
      };
      if (dedicated.length) {
        await sweepList(dedicated, Date.now() + 2600);
      }
      if (vlessNodes.length) {
        await sweepList(vlessNodes, Date.now() + 2400);
      }
    };

    const buildShortlist = () => {
      if (pool.length <= CLOUD_PROBE_SLOTS) return [...pool];
      const alive = pool.filter((n) => getLiveRtt(n.name) > 0);
      const sortByRtt = (arr) => [...arr].sort((a, b) => {
        const ra = getLiveRtt(a.name);
        const rb = getLiveRtt(b.name);
        const sa = (ra > 0 ? ra : 9999) - (NEARBY_REGION_RE.test(a.name) ? 20 : 0);
        const sb = (rb > 0 ? rb : 9999) - (NEARBY_REGION_RE.test(b.name) ? 20 : 0);
        return sa - sb;
      });
      if (!alive.length) return sortByRtt(pool).slice(0, CLOUD_PROBE_SLOTS * 2);
      // Protocol-diverse shortlist: ensure top non-VLESS dedicated nodes (VMess/SS/Hysteria2/Trojan/Socks5) AND top VLESS nodes both enter SSH + upload race!
      const dedAlive = sortByRtt(alive.filter((n) => !isVlessNode(n)));
      const allAlive = sortByRtt(alive);
      const picked = [];
      const seen = new Set();
      for (const n of dedAlive.slice(0, CLOUD_PROBE_SLOTS)) {
        picked.push(n);
        seen.add(n.name);
      }
      for (const n of allAlive) {
        if (picked.length >= CLOUD_PROBE_SLOTS * 2) break;
        if (!seen.has(n.name)) {
          picked.push(n);
          seen.add(n.name);
        }
      }
      return picked;
    };

    const hasFreshScan = !forceRetest && pool.filter((n) => getLiveRtt(n.name) !== 0).length >= Math.min(pool.length, 64);
    let ranStageA = false;
    if (!hasFreshScan && pool.length > CLOUD_PROBE_SLOTS) {
      await runStageAHealthcheck();
      ranStageA = true;
    }

    let shortlist = buildShortlist();

    // Stage B: Parallel Real SSH-Banner Race against targetHost:targetPort across probe slots
    const probePorts = this.state.probePorts || [];
    const slotCount = Math.min(CLOUD_PROBE_SLOTS, probePorts.length);
    const directPromise = probeDirectSshBanner(targetHost, targetPort, 1200);

    const raceBatch = async (batch) => {
      if (!batch.length || !slotCount) return [];
      const slice = batch.slice(0, slotCount);
      await Promise.all(slice.map((node, i) =>
        this.controller("PUT", `/proxies/${encodeURIComponent(`${CLOUD_PROXY_GROUP}-PROBE-${i}`)}`, { name: node.name }).catch(() => void 0)
      ));
      return await new Promise((resolveBatch) => {
        const batchWinners = [];
        let completed = 0;
        let resolved = false;
        let settleTimer = null;
        const finishBatch = () => {
          if (resolved) return;
          resolved = true;
          if (settleTimer) clearTimeout(settleTimer);
          resolveBatch(batchWinners);
        };
        slice.forEach((node, i) => {
          probeSshBannerViaMixedPort(probePorts[i], targetHost, targetPort, 2400).then((res) => {
            if (resolved) return;
            completed++;
            if (res.ok) {
              batchWinners.push({ name: node.name, type: node.type, latencyMs: res.latencyMs, probePort: probePorts[i], uploadBps: 0 });
              if (!settleTimer) {
                settleTimer = setTimeout(finishBatch, 380);
                settleTimer.unref?.();
              }
            }
            if (completed >= slice.length) finishBatch();
          });
        });
      });
    };

    let winners = await raceBatch(shortlist.slice(0, slotCount));
    if (shortlist.length > slotCount && (winners.length < 4 || shortlist.slice(slotCount, slotCount * 2).some((n) => !isVlessNode(n)))) {
      const more = await raceBatch(shortlist.slice(slotCount, slotCount * 2));
      const seenW = new Set(winners.map((w) => w.name));
      for (const m of more) if (!seenW.has(m.name)) winners.push(m);
    }
    if (!winners.length && !ranStageA && pool.length > CLOUD_PROBE_SLOTS) {
      this.cloudHttpRtt.clear();
      await runStageAHealthcheck();
      shortlist = buildShortlist();
      winners = await raceBatch(shortlist.slice(0, slotCount));
      if (!winners.length && shortlist.length > slotCount) {
        winners = await raceBatch(shortlist.slice(slotCount, slotCount * 2));
      }
    }

    // Stage C: Parallel 256 KB incompressible TLS POST upload benchmark so high-upload nodes always beat throttled CF-Worker nodes!
    winners.sort((a, b) => a.latencyMs - b.latencyMs);
    const isLoopbackTarget = targetHost === "127.0.0.1" || targetHost === "::1" || targetHost.toLowerCase() === "localhost";
    if (!isLoopbackTarget && winners.length >= 1 && slotCount > 0) {
      const finalists = winners.slice(0, Math.min(slotCount, winners.length));
      await Promise.all(finalists.map((w, i) =>
        this.controller("PUT", `/proxies/${encodeURIComponent(`${CLOUD_PROXY_GROUP}-PROBE-${i}`)}`, { name: w.name }).catch(() => void 0)
      ));
      await Promise.all(finalists.map(async (w, i) => {
        w.uploadBps = await probeProxyUploadBps(probePorts[i], 2400);
      }));
      if (finalists.some((f) => (f.uploadBps || 0) > 0)) {
        winners.sort((a, b) => {
          const ua = a.uploadBps || 0;
          const ub = b.uploadBps || 0;
          if ((ua > 0) !== (ub > 0)) return ua > 0 ? -1 : 1;
          if (ua > 0 && ub > 0 && Math.abs(ua - ub) > Math.max(ua, ub) * 0.15) return ub - ua;
          return a.latencyMs - b.latencyMs;
        });
      }
    }
    const bestNode = winners[0] || null;
    const directRes = await directPromise;

    if (directRes.ok && directRes.latencyMs < 90 && (!bestNode || directRes.latencyMs < bestNode.latencyMs)) {
      const record = {
        active: true,
        direct: true,
        nodeName: "直连",
        nodeType: "direct",
        latencyMs: directRes.latencyMs,
        uploadBps: 0,
        selectedAt: Date.now()
      };
      this.cloudWinners.set(cacheKey, record);
      this.log(`[cloud-proxy] ${cacheKey} 实测直连最快 (${directRes.latencyMs}ms)`);
      return { ...record, hasImportedNodes: true, importedNodeCount: allNodes.length };
    }

    if (bestNode) {
      this.cloudActiveNode = bestNode.name;
      await this.controller("PUT", `/proxies/${encodeURIComponent(CLOUD_PROXY_GROUP)}`, { name: bestNode.name });

      // Pin up to 4 verified high-upload nodes onto ALLDE-CLOUD-PROBE-0..3 for multi-node work-stealing parallel upload!
      const maxStripes = Math.min(4, slotCount);
      const fastPeers = (bestNode.uploadBps || 0) > 0
        ? winners.filter((w) => (w.uploadBps || 0) >= Math.max(180 * 1024, bestNode.uploadBps * 0.30))
        : winners.filter((w) => w.latencyMs <= bestNode.latencyMs * 2.2);
      const bondPool = (fastPeers.length ? fastPeers : [bestNode]).slice(0, maxStripes);
      const stripeProxies = [];
      if (maxStripes > 0) {
        const assignPromises = [];
        for (let i = 0; i < maxStripes; i++) {
          const peer = bondPool[i % bondPool.length];
          assignPromises.push(
            this.controller("PUT", `/proxies/${encodeURIComponent(`${CLOUD_PROXY_GROUP}-PROBE-${i}`)}`, { name: peer.name }).catch(() => void 0)
          );
          stripeProxies.push({
            protocol: "http",
            host: "127.0.0.1",
            port: probePorts[i],
            nodeName: peer.name,
            nodeType: peer.type,
            latencyMs: peer.latencyMs,
            uploadBps: peer.uploadBps || 0
          });
        }
        await Promise.all(assignPromises);
      }

      const record = {
        active: true,
        direct: false,
        protocol: "http",
        host: "127.0.0.1",
        port: this.state.cloudMixedPort,
        proxyUrl: `http://127.0.0.1:${this.state.cloudMixedPort}`,
        nodeName: bestNode.name,
        nodeType: bestNode.type,
        latencyMs: bestNode.latencyMs,
        uploadBps: bestNode.uploadBps || 0,
        stripeProxies,
        selectedAt: Date.now()
      };
      this.cloudWinners.set(cacheKey, record);
      const upLabel = bestNode.uploadBps ? `，实测上传 ${(bestNode.uploadBps / 1048576).toFixed(2)} MB/s` : "";
      this.log(`[cloud-proxy] ${cacheKey} 已全量扫描 ${pool.length} 个节点，选用最快节点「${bestNode.name}」(${bestNode.latencyMs}ms${upLabel}，多节点加速池 ${bondPool.length} 个)`);
      return { ...record, hasImportedNodes: true, importedNodeCount: allNodes.length };
    }

    this.log(`[cloud-proxy] ${cacheKey} 已导入的 ${allNodes.length} 个节点均未能握手 SSH 端口，回退系统代理/直连`);
    return { hasImportedNodes: true, importedNodeCount: allNodes.length, active: false, fallbackReason: "all_nodes_unreachable" };
  }

  async dispose() {
    const child = this.child;
    this.child = void 0;
    if (child && child.exitCode === null) { try { child.kill(); } catch { } }
  }
}

function defaultFetchText(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith("https:") ? https : http;
    const request = lib.get(url, { timeout: 20000, headers: { "User-Agent": "clash.meta/mihomo AllDe", Accept: "*/*" } }, (response) => {
      const status = response.statusCode ?? 0;
      if (status >= 300 && status < 400 && response.headers.location && redirects < 5) {
        response.resume();
        resolve(defaultFetchText(new URL(response.headers.location, url).toString(), redirects + 1));
        return;
      }
      if (status !== 200) { response.resume(); reject(new Error(`订阅下载失败：HTTP ${status}`)); return; }
      const chunks = []; let total = 0;
      response.on("data", (chunk) => {
        total += chunk.length;
        if (total > MAX_SOURCE_BYTES) { request.destroy(new Error("订阅内容超过 8 MB。")); return; }
        chunks.push(chunk);
      });
      response.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
    request.on("timeout", () => request.destroy(new Error("订阅下载超时（20 秒）。")));
    request.on("error", (error) => reject(new Error(`订阅下载失败：${error.message}`)));
  });
}
