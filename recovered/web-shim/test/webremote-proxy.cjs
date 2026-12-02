// Test harness: the OpenCode web remote's full-web proxy (ocWrCreateFullWeb in
// recovered/esm/000-extension.js/web-remote.mjs) on its own port, in front of a running web-shim test instance.
//   node recovered/web-shim/test/webremote-proxy.cjs --port 8795 [--host 127.0.0.2] --shim-home <home of the web-shim instance> --root <scratch dir>
// <scratch dir> becomes a fake OpenCode root: web-shim/server.cjs = a stub (no auto-start in tests), data/web-shim -> the
// instance home (junction; its web-shim.json must carry the instance's port).
// /web/ answers "LITE-UI" (stands in for the hand-written phone UI); everything else goes through the real proxy code.
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const PORT = Number(arg('port', '8795'));
const HOST = arg('host', '127.0.0.1');
const SHIM_HOME = path.resolve(arg('shim-home'));
const ROOT = path.resolve(arg('root'));
const SRC = path.resolve(__dirname, '..', '..', 'esm', '000-extension.js', 'web-remote.mjs');

fs.mkdirSync(path.join(ROOT, 'resources', 'app'), { recursive: true });
fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
const link = (target, at) => { if (!fs.existsSync(at)) { fs.symlinkSync(target, at, 'junction'); } };
// a stub launcher: the proxy may only use the already running test instance, never start one with default paths
fs.mkdirSync(path.join(ROOT, 'web-shim'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'web-shim', 'server.cjs'), "console.error('test stub: start the web-shim instance yourself'); process.exit(1);\n");
link(SHIM_HOME, path.join(ROOT, 'data', 'web-shim'));

const text = fs.readFileSync(SRC, 'utf8');
const pick = (name) => { const i = text.indexOf('function ' + name + '('); if (i < 0) { throw new Error(name + ' not found'); } let d = 0, j = text.indexOf('{', i); for (; j < text.length; j++) { if (text[j] === '{') { d++; } else if (text[j] === '}' && --d === 0) { break; } } return text.slice(i, j + 1); };
// ocWrCreateFullWeb runs up to the module's export line; ocWrStripJsonc (regex-heavy) is replaced by JSON.parse
const fw = text.slice(text.indexOf('function ocWrCreateFullWeb('), text.lastIndexOf('\nexport {'));
const body = 'const OC_WR_FORWARD_HEADERS = ["x-forwarded-for","x-forwarded-host","x-forwarded-proto","x-forwarded-port","x-forwarded-server","x-forwarded-ssl","x-real-ip","forwarded","via","cf-connecting-ip","cf-connecting-ipv6","cf-ray","cf-visitor","cf-ipcountry","cf-warp-tag-id","cdn-loop","true-client-ip","x-client-ip","x-cluster-client-ip","fastly-client-ip","ngrok-trace-id","x-ngrok-trace-id","tailscale-user-login","tailscale-user-name","tailscale-funnel-request","x-original-forwarded-for","x-envoy-external-address"];\n' +
	pick('ocWrIsLoopbackAddress') + '\n' + pick('ocWrIsLoopbackHostname') + '\n' + pick('ocWrIsDirectLocal') + '\n' + pick('ocWrClientIp') + '\nconst ocWrStripJsonc = (t) => t;\n' + fw + '\nreturn ocWrCreateFullWeb;';
const ocWrCreateFullWeb = new Function('require', 'ocWrPath', 'ocWrFs', body)(require, path, fs);
const lines = [];
const fullWeb = ocWrCreateFullWeb({ env: { appRoot: path.join(ROOT, 'resources', 'app') } }, { appendLine: (s) => { lines.push(s); console.log(s); } }, () => true);
const handle = (req, res) => fullWeb.redirectWeb(req, res) || ((req.url === '/web' || req.url.startsWith('/web/')) ? (res.writeHead(200, { 'Content-Type': 'text/plain' }), res.end('LITE-UI'), true) : false) || fullWeb.handle(req, res) || (res.writeHead(404), res.end('bridge 404'));
const server = http.createServer(handle);
server.on('upgrade', (req, sock, head) => { if (!fullWeb.upgrade(req, sock, head)) { sock.destroy(); } });
server.listen(PORT, HOST, () => console.log(`proxy on http://${HOST}:${PORT}/ -> web-shim (home ${SHIM_HOME})`));
process.on('SIGTERM', () => process.exit(0));
