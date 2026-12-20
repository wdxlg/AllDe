import * as http from 'node:http';
import * as http2 from 'node:http2';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { validateUrl } from './arena-client.mjs';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const sessions = new Map();
let hubServer, hubPortPromise;

function ensureHub() {
  if (hubPortPromise) return hubPortPromise;
  hubPortPromise = new Promise((resolve, reject) => {
    const srv = http.createServer((_req, res) => { res.writeHead(404); res.end(); });
    srv.on('upgrade', (req, socket) => {
      try {
        const addr = socket.remoteAddress || '';
        if (addr !== '127.0.0.1' && addr !== '::ffff:127.0.0.1') { socket.destroy(); return; }
        const u = new URL(req.url || '/', 'http://127.0.0.1');
        const id = u.searchParams.get('id') || '';
        const token = u.searchParams.get('token') || '';
        const sess = sessions.get(id);
        const key = req.headers['sec-websocket-key'];
        if (!sess || !key || token.length !== sess.token.length ||
            !timingSafeEqual(Buffer.from(token), Buffer.from(sess.token))) {
          socket.destroy(); return;
        }
        const accept = createHash('sha1').update(key + WS_GUID).digest('base64');
        socket.setNoDelay(true);
        socket.write(
          'HTTP/1.1 101 Switching Protocols\r\n' +
          'Upgrade: websocket\r\n' +
          'Connection: Upgrade\r\n' +
          `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
        );
        attachWsClient(sess, socket);
      } catch {
        try { socket.destroy(); } catch {}
      }
    });
    srv.on('error', err => { hubPortPromise = undefined; reject(err); });
    srv.listen(0, '127.0.0.1', () => {
      hubServer = srv;
      srv.unref?.();
      resolve(srv.address().port);
    });
  });
  return hubPortPromise;
}

function wsSend(socket, opcode, payload) {
  if (socket.destroyed || !socket.writable) return false;
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const len = buf.length;
  if (opcode === 0x02 && socket.writableLength > Math.max(262144, len)) return false;
  let head;
  if (len < 126) {
    head = Buffer.allocUnsafe(2);
    head[0] = 0x80 | opcode;
    head[1] = len;
  } else if (len < 65536) {
    head = Buffer.allocUnsafe(4);
    head[0] = 0x80 | opcode;
    head[1] = 126;
    head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.allocUnsafe(10);
    head[0] = 0x80 | opcode;
    head[1] = 127;
    head.writeUInt32BE(0, 2);
    head.writeUInt32BE(len >>> 0, 6);
  }
  try {
    socket.cork?.();
    socket.write(head);
    socket.write(buf);
    socket.uncork?.();
    return true;
  } catch {
    try { socket.uncork?.(); } catch {}
    return false;
  }
}

function wsSendJson(socket, obj) {
  return wsSend(socket, 0x01, JSON.stringify(obj));
}

function attachWsClient(sess, socket) {
  const client = {
    socket,
    width: 0,
    height: 0,
    dpr: 1,
    zoomFactor: 1,
    sendJson: obj => wsSendJson(socket, obj),
    sendBinary: buf => wsSend(socket, 0x02, buf),
    close: () => { try { wsSend(socket, 0x08, Buffer.alloc(0)); socket.destroy(); } catch {} }
  };
  sess.clients.add(client);
  let rx = Buffer.alloc(0);
  const cleanup = () => {
    if (!sess.clients.delete(client)) return;
    try { socket.destroy(); } catch {}
    sess.onClientsChanged?.();
  };
  socket.on('error', cleanup);
  socket.on('close', cleanup);
  socket.on('end', cleanup);
  socket.on('data', chunk => {
    rx = rx.length ? Buffer.concat([rx, chunk]) : chunk;
    while (rx.length >= 2) {
      const b0 = rx[0], b1 = rx[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (rx.length < 4) return;
        len = rx.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (rx.length < 10) return;
        const hi = rx.readUInt32BE(2), lo = rx.readUInt32BE(6);
        if (hi > 0 || lo > 4 * 1024 * 1024) { cleanup(); return; }
        len = lo;
        offset = 10;
      }
      if (len > 4 * 1024 * 1024) { cleanup(); return; }
      const total = offset + (masked ? 4 : 0) + len;
      if (rx.length < total) return;
      const body = Buffer.from(rx.subarray(offset + (masked ? 4 : 0), total));
      if (masked) {
        const mask = rx.subarray(offset, offset + 4);
        for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
      }
      rx = rx.subarray(total);
      if (opcode === 0x08) { cleanup(); return; }
      if (opcode === 0x09) { wsSend(socket, 0x0a, body); continue; }
      if (opcode === 0x01) {
        let msg;
        try { msg = JSON.parse(body.toString('utf8')); } catch { continue; }
        if (msg && typeof msg === 'object') {
          if (msg.type !== 'layout' && msg.type !== 'attach') sess.onActivity?.();
          Promise.resolve(sess.onMessage?.(client, msg)).catch(() => {});
        }
      }
    }
  });
  sess.onClientConnected?.(client);
  sess.onClientsChanged?.();
}

function broadcastJson(sess, obj) {
  const payload = JSON.stringify(obj);
  for (const c of sess.clients) wsSend(c.socket, 0x01, payload);
}

function broadcastBinary(sess, buf) {
  for (const c of sess.clients) c.sendBinary(buf);
}

function encodeImageFrame(kind, width, height, extraByte, bytes) {
  const headerLen = (kind === 0x02 || kind === 0x03) ? 6 : 5;
  const out = Buffer.allocUnsafe(headerLen + bytes.length);
  out[0] = kind;
  out.writeUInt16BE(Math.max(0, Math.min(65535, width | 0)), 1);
  out.writeUInt16BE(Math.max(0, Math.min(65535, height | 0)), 3);
  if (kind === 0x02 || kind === 0x03) {
    out[5] = extraByte & 0xff;
    bytes.copy(out, 6);
  } else {
    bytes.copy(out, 5);
  }
  return out;
}

const KEY_VK = {
  Backspace: 8, Tab: 9, Enter: 13, Shift: 16, Control: 17, Alt: 18, Pause: 19, CapsLock: 20,
  Escape: 27, ' ': 32, Space: 32, PageUp: 33, PageDown: 34, End: 35, Home: 36,
  ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Insert: 45, Delete: 46,
  F1: 112, F2: 113, F3: 114, F4: 115, F5: 116, F6: 117, F7: 118, F8: 119, F9: 120, F10: 121, F11: 122, F12: 123
};

function vkFor(key, code) {
  if (KEY_VK[key]) return KEY_VK[key];
  if (typeof key === 'string' && key.length === 1) {
    const ch = key.toUpperCase().charCodeAt(0);
    if ((ch >= 48 && ch <= 57) || (ch >= 65 && ch <= 90)) return ch;
  }
  if (typeof code === 'string') {
    if (/^Key[A-Z]$/.test(code)) return code.charCodeAt(3);
    if (/^Digit[0-9]$/.test(code)) return code.charCodeAt(5);
  }
  return 0;
}

// ---------- 1. Browser CDP Real-Time Streamer ----------
export async function createBrowserStream(pageRecord, cdpDriver, onActivity) {
  const port = await ensureHub();
  const token = randomBytes(24).toString('hex');
  const streamUrl = `ws://127.0.0.1:${port}/?id=${encodeURIComponent(pageRecord.id)}&token=${token}`;
  const { send } = cdpDriver;
  let screencastRunning = false;
  let lastMetricsKey = '';
  let latestJpegBuf = null;
  let latestWidth = 1366, latestHeight = 860;
  let meta = { url: pageRecord.url || '', title: '', favicon: '', canGoBack: false, canGoForward: false, loading: false, cursor: 'default' };
  let lastCursorProbe = 0, cursorBusy = false, faviconHost = '';

  const sess = {
    id: pageRecord.id,
    token,
    clients: new Set(),
    onActivity,
    get latestJpegBase64() { return latestJpegBuf ? latestJpegBuf.toString('base64') : null; },
    get width() { return latestWidth; },
    get height() { return latestHeight; },
    dispose() {
      sessions.delete(pageRecord.id);
      unsub?.();
      void send('Page.stopScreencast', {}, AbortSignal.timeout(1500)).catch(() => {});
      void send('Emulation.clearDeviceMetricsOverride', {}, AbortSignal.timeout(1500)).catch(() => {});
      for (const c of [...sess.clients]) c.close();
      sess.clients.clear();
    }
  };
  sessions.set(pageRecord.id, sess);

  async function refreshMeta(fetchIcon = false) {
    try {
      const { currentIndex, entries } = await send('Page.getNavigationHistory', {}, AbortSignal.timeout(4000));
      const cur = entries?.[currentIndex];
      const info = await send('Runtime.evaluate', {
        expression: `({title:document.title||'',url:location.href||'',icon:(()=>{const l=document.querySelector('link[rel*="icon"][href]');return l?l.href:location.origin+'/favicon.ico';})()})`,
        returnByValue: true
      }, AbortSignal.timeout(4000)).catch(() => null);
      const val = info?.result?.value || {};
      const nextUrl = val.url || cur?.url || meta.url;
      const nextTitle = (val.title || cur?.title || meta.title || '').slice(0, 180);
      meta = {
        ...meta,
        url: nextUrl,
        title: nextTitle,
        canGoBack: currentIndex > 0,
        canGoForward: currentIndex + 1 < (entries?.length || 0)
      };
      if (nextUrl) pageRecord.url = nextUrl;
      broadcastJson(sess, { type: 'meta', ...meta });
      let host = '';
      try { host = new URL(nextUrl).host; } catch {}
      if (fetchIcon && host && host !== faviconHost && /^https?:\/\//i.test(val.icon || '')) {
        faviconHost = host;
        const iconData = await send('Runtime.evaluate', {
          expression: `(async u=>{try{const r=await fetch(u,{credentials:'same-origin'});if(!r.ok)return '';const b=await r.blob();if(!b.type.startsWith('image/')||b.size>262144)return '';return await new Promise(ok=>{const fr=new FileReader();fr.onload=()=>ok(String(fr.result||''));fr.onerror=()=>ok('');fr.readAsDataURL(b);});}catch{return '';}})(${JSON.stringify(val.icon)})`,
          awaitPromise: true,
          returnByValue: true
        }, AbortSignal.timeout(5000)).catch(() => null);
        const dataUri = iconData?.result?.value;
        if (typeof dataUri === 'string' && dataUri.startsWith('data:image/')) {
          meta.favicon = dataUri;
          broadcastJson(sess, { type: 'meta', ...meta });
        }
      }
    } catch {}
  }

  async function syncViewport() {
    if (!sess.clients.size) {
      if (screencastRunning) {
        screencastRunning = false;
        lastMetricsKey = '';
        await send('Page.stopScreencast', {}, AbortSignal.timeout(3000)).catch(() => {});
        await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 860, deviceScaleFactor: 1, mobile: false }, AbortSignal.timeout(3000)).catch(() => {});
      }
      return;
    }
    const active = [...sess.clients].reverse().find(c => c.width >= 64 && c.height >= 64) || [...sess.clients][0];
    const z = Math.max(0.25, Math.min(5, Number(active?.zoomFactor) || 1));
    const dpr = Math.max(1, Math.min(2.5, Number(active?.dpr) || 1));
    const cssW = Math.max(320, Math.min(2560, Math.round((active?.width || 1280) / z)));
    const cssH = Math.max(200, Math.min(1800, Math.round((active?.height || 800) / z)));
    const scale = Math.max(1, Math.min(2.5, Number((dpr * z).toFixed(2))));
    const maxW = Math.min(2560, Math.round(cssW * scale));
    const maxH = Math.min(1800, Math.round(cssH * scale));
    const key = `${cssW}x${cssH}@${scale}`;
    if (key === lastMetricsKey && screencastRunning) return;
    lastMetricsKey = key;
    await send('Emulation.setFocusEmulationEnabled', { enabled: true }, AbortSignal.timeout(3000)).catch(() => {});
    await send('Emulation.setDeviceMetricsOverride', {
      width: cssW,
      height: cssH,
      deviceScaleFactor: scale,
      mobile: Boolean(active?.mobile)
    }, AbortSignal.timeout(3000)).catch(() => {});
    if (screencastRunning) await send('Page.stopScreencast', {}, AbortSignal.timeout(2000)).catch(() => {});
    screencastRunning = true;
    await send('Page.startScreencast', {
      format: 'jpeg',
      quality: 84,
      maxWidth: maxW,
      maxHeight: maxH,
      everyNthFrame: 1
    }, AbortSignal.timeout(4000)).catch(() => { screencastRunning = false; });
  }

  const unsub = cdpDriver.onEvent?.((method, params) => {
    if (method === 'Page.screencastFrame' && params?.data) {
      void send('Page.screencastFrameAck', { sessionId: params.sessionId }, AbortSignal.timeout(2000)).catch(() => {});
      try {
        const bytes = Buffer.from(params.data, 'base64');
        const w = Math.round(params.metadata?.deviceWidth || latestWidth);
        const h = Math.round(params.metadata?.deviceHeight || latestHeight);
        latestJpegBuf = bytes;
        if (w > 0) latestWidth = w;
        if (h > 0) latestHeight = h;
        if (sess.clients.size) broadcastBinary(sess, encodeImageFrame(0x01, latestWidth, latestHeight, 0, bytes));
      } catch {}
    } else if (method === 'Page.frameStartedLoading') {
      if (!meta.loading) { meta.loading = true; broadcastJson(sess, { type: 'meta', ...meta }); }
    } else if (method === 'Page.frameStoppedLoading' || method === 'Page.loadEventFired') {
      meta.loading = false;
      void refreshMeta(true);
    } else if (method === 'Page.frameNavigated' && !params?.frame?.parentId) {
      if (params?.frame?.url && /^https?:\/\//i.test(params.frame.url)) {
        meta.url = params.frame.url;
        faviconHost = '';
      }
      void refreshMeta(true);
    } else if (method === 'Page.navigatedWithinDocument') {
      void refreshMeta(false);
    }
  });

  sess.onClientConnected = client => {
    client.sendJson({ type: 'meta', ...meta });
    if (latestJpegBuf) client.sendBinary(encodeImageFrame(0x01, latestWidth, latestHeight, 0, latestJpegBuf));
  };
  sess.onClientsChanged = () => { void syncViewport(); };

  sess.onMessage = async (client, msg) => {
    const t = msg.type;
    if (t === 'layout' || t === 'attach') {
      client.width = Number(msg.width) || 1280;
      client.height = Number(msg.height) || 800;
      client.dpr = Number(msg.dpr) || 1;
      client.zoomFactor = Number(msg.zoomFactor) || 1;
      client.mobile = Boolean(msg.mobile);
      await syncViewport();
      return;
    }
    if (t === 'mouse') {
      const x = Math.round(Number(msg.x) || 0), y = Math.round(Number(msg.y) || 0);
      const button = msg.button === 'right' ? 'right' : msg.button === 'middle' ? 'middle' : msg.button === 'none' ? 'none' : 'left';
      const buttons = Number(msg.buttons) || 0;
      const modifiers = Number(msg.modifiers) || 0;
      if (msg.eventType === 'mouseWheel') {
        await send('Input.dispatchMouseEvent', {
          type: 'mouseWheel', x, y, button: 'none', buttons, modifiers,
          deltaX: Number(msg.deltaX) || 0, deltaY: Number(msg.deltaY) || 0
        }, AbortSignal.timeout(3000));
        return;
      }
      await send('Input.dispatchMouseEvent', {
        type: msg.eventType, x, y, button, buttons, modifiers,
        clickCount: Number(msg.clickCount) || (msg.eventType === 'mouseMoved' ? 0 : 1)
      }, AbortSignal.timeout(3000));
      if (msg.eventType === 'mouseMoved' && !buttons && !cursorBusy && Date.now() - lastCursorProbe > 110) {
        lastCursorProbe = Date.now();
        cursorBusy = true;
        send('Runtime.evaluate', {
          expression: `(()=>{const e=document.elementFromPoint(${x},${y});if(!e)return 'default';const c=getComputedStyle(e).cursor;if(c&&c!=='auto')return c;return e.closest('a,button,[role=button],summary')?'pointer':e.matches('input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]')?'text':'default';})()`,
          returnByValue: true
        }, AbortSignal.timeout(1500)).then(r => {
          const cur = String(r?.result?.value || 'default').slice(0, 32);
          if (cur && cur !== meta.cursor) { meta.cursor = cur; client.sendJson({ type: 'cursor', cursor: cur }); }
        }).catch(() => {}).finally(() => { cursorBusy = false; });
      }
      return;
    }
    if (t === 'key') {
      const key = String(msg.key || '');
      const code = String(msg.code || '');
      const modifiers = Number(msg.modifiers) || 0;
      const vk = Number(msg.windowsVirtualKeyCode) || vkFor(key, code);
      const commands = Array.isArray(msg.commands) ? msg.commands.filter(c => ['selectAll', 'undo', 'redo'].includes(c)) : undefined;
      if (msg.eventType === 'rawKeyDown') {
        await send('Input.dispatchKeyEvent', {
          type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers,
          ...(commands?.length ? { commands } : {})
        }, AbortSignal.timeout(3000));
        if (msg.text && ! (modifiers & 6)) {
          await send('Input.dispatchKeyEvent', {
            type: 'char', text: String(msg.text).slice(0, 8), unmodifiedText: String(msg.text).slice(0, 8),
            key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers
          }, AbortSignal.timeout(3000));
        } else if (key === 'Enter' && !(modifiers & 6)) {
          await send('Input.dispatchKeyEvent', {
            type: 'char', text: '\r', unmodifiedText: '\r', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, modifiers
          }, AbortSignal.timeout(3000));
        }
      } else if (msg.eventType === 'keyUp') {
        await send('Input.dispatchKeyEvent', {
          type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers
        }, AbortSignal.timeout(3000));
      }
      return;
    }
    if (t === 'ime') {
      const text = String(msg.text || '').slice(0, 500);
      if (msg.phase === 'update') {
        await send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }, AbortSignal.timeout(3000)).catch(() => {});
      } else if (msg.phase === 'commit') {
        if (text) await send('Input.insertText', { text }, AbortSignal.timeout(3000));
      } else if (msg.phase === 'cancel') {
        await send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 }, AbortSignal.timeout(3000)).catch(() => {});
      }
      return;
    }
    if (t === 'paste' && msg.text) {
      await send('Input.insertText', { text: String(msg.text).slice(0, 16000) }, AbortSignal.timeout(4000));
      return;
    }
    if (t === 'copy' || t === 'cut') {
      const copied = await send('Runtime.evaluate', {
        expression: `(()=>{const a=document.activeElement;if(a&&(a.tagName==='INPUT'||a.tagName==='TEXTAREA')&&a.type!=='password'&&typeof a.selectionStart==='number'){const s=a.value.slice(a.selectionStart,a.selectionEnd);${t === 'cut' ? 'if(!a.readOnly&&s){a.setRangeText("",a.selectionStart,a.selectionEnd,"end");a.dispatchEvent(new Event("input",{bubbles:true}));}' : ''}return s;}const sel=String(window.getSelection?.()||'');${t === 'cut' ? 'if(sel)try{document.execCommand("delete");}catch{}' : ''}return sel;})()`,
        returnByValue: true
      }, AbortSignal.timeout(3000)).catch(() => null);
      const text = String(copied?.result?.value || '');
      if (text) client.sendJson({ type: 'clipboard', text });
      return;
    }
    if (t === 'navigate' && msg.url) {
      const href = await validateUrl(pageRecord.chat, pageRecord.id, String(msg.url));
      meta.loading = true;
      broadcastJson(sess, { type: 'meta', ...meta, url: href });
      await send('Page.navigate', { url: href }, AbortSignal.timeout(15000));
      await refreshMeta(true);
      return;
    }
    if (t === 'back' || t === 'forward') {
      const { currentIndex, entries } = await send('Page.getNavigationHistory', {}, AbortSignal.timeout(4000));
      const target = entries?.[currentIndex + (t === 'back' ? -1 : 1)];
      if (target?.url) {
        await validateUrl(pageRecord.chat, pageRecord.id, target.url);
        await send('Page.navigateToHistoryEntry', { entryId: target.id }, AbortSignal.timeout(8000));
        await refreshMeta(true);
      }
      return;
    }
    if (t === 'reload') {
      meta.loading = true;
      broadcastJson(sess, { type: 'meta', ...meta });
      await send('Page.reload', { ignoreCache: Boolean(msg.hard) }, AbortSignal.timeout(8000));
      return;
    }
    if (t === 'stop') {
      await send('Page.stopLoading', {}, AbortSignal.timeout(3000)).catch(() => {});
      meta.loading = false;
      broadcastJson(sess, { type: 'meta', ...meta });
      return;
    }
    if (t === 'find') {
      const needle = String(msg.text || '');
      if (!needle) return;
      const found = await send('Runtime.evaluate', {
        expression: `(q=>{try{const ok=window.find(q,${Boolean(msg.matchCase)},${!msg.forward},true,false,true,false);const body=(document.body?.innerText||'');const src=${Boolean(msg.matchCase)}?body:body.toLowerCase();const sub=${Boolean(msg.matchCase)}?q:q.toLowerCase();let n=0,at=0;while(sub&&(at=src.indexOf(sub,at))>=0){n++;at+=sub.length;if(n>=999)break;}return {matches:n,activeMatchOrdinal:ok&&n?1:0};}catch{return {matches:0,activeMatchOrdinal:0};}})(${JSON.stringify(needle)})`,
        returnByValue: true
      }, AbortSignal.timeout(3000)).catch(() => null);
      if (found?.result?.value) client.sendJson({ type: 'findResult', ...found.result.value });
      return;
    }
    if (t === 'stopFind') {
      await send('Runtime.evaluate', { expression: `window.getSelection?.()?.removeAllRanges?.()`, returnByValue: true }, AbortSignal.timeout(1500)).catch(() => {});
      return;
    }
    if (t === 'devtools') {
      await send('Runtime.evaluate', { expression: 'void 0' }, AbortSignal.timeout(1000)).catch(() => {});
    }
  };

  await send('Emulation.setFocusEmulationEnabled', { enabled: true }, AbortSignal.timeout(3000)).catch(() => {});
  await refreshMeta(true);
  return { streamUrl, session: sess, refreshMeta };
}

// ---------- 2. Android Emulator gRPC (HTTP/2 h2c) Real-Time Streamer ----------
class Pb {
  constructor() { this.parts = []; }
  varint(v) {
    let n = BigInt.asUintN(64, BigInt(v));
    const b = [];
    while (n >= 0x80n) { b.push(Number((n & 0x7fn) | 0x80n)); n >>= 7n; }
    b.push(Number(n));
    this.parts.push(Buffer.from(b));
    return this;
  }
  tag(field, wire) { return this.varint((BigInt(field) << 3n) | BigInt(wire)); }
  int(field, value) { if (!value) return this; return this.tag(field, 0).varint(value); }
  str(field, value) { if (!value) return this; return this.bytes(field, Buffer.from(String(value), 'utf8')); }
  bytes(field, buf) { if (!buf?.length) return this; this.tag(field, 2).varint(buf.length); this.parts.push(buf); return this; }
  finish() {
    const body = Buffer.concat(this.parts);
    const frame = Buffer.allocUnsafe(5 + body.length);
    frame[0] = 0;
    frame.writeUInt32BE(body.length, 1);
    body.copy(frame, 5);
    return frame;
  }
}

function readVarint(buf, state) {
  let v = 0n, shift = 0n;
  while (state.at < buf.length) {
    const b = buf[state.at++];
    v |= BigInt(b & 0x7f) << shift;
    if (b < 0x80) break;
    shift += 7n;
    if (shift > 63n) break;
  }
  return Number(v);
}

function* pbFields(buf, start, length) {
  const state = { at: start }, end = start + length;
  while (state.at < end) {
    const key = readVarint(buf, state);
    const num = key >>> 3, wire = key & 7;
    if (wire === 0) {
      const value = readVarint(buf, state);
      if (state.at > end) return;
      yield { num, wire, value };
    } else if (wire === 1) {
      state.at += 8;
    } else if (wire === 2) {
      const len = readVarint(buf, state);
      const offset = state.at;
      state.at += len;
      if (state.at > end) return;
      yield { num, wire, offset, length: len };
    } else if (wire === 5) {
      state.at += 4;
    } else {
      return;
    }
  }
}

function parseGrpcImage(buf) {
  let imgFmt = 2, width = 0, height = 0, rotation = 0, offset = 0, length = 0, w2 = 0, h2 = 0;
  for (const f of pbFields(buf, 0, buf.length)) {
    if (f.num === 1 && f.wire === 2) {
      for (const g of pbFields(buf, f.offset, f.length)) {
        if (g.num === 1 && g.wire === 0) imgFmt = g.value;
        else if (g.num === 3 && g.wire === 0) width = g.value;
        else if (g.num === 4 && g.wire === 0) height = g.value;
        else if (g.num === 2 && g.wire === 2) {
          for (const r of pbFields(buf, g.offset, g.length)) {
            if (r.num === 1 && r.wire === 0) rotation = r.value;
          }
        }
      }
    } else if (f.num === 2 && f.wire === 0) w2 = f.value;
    else if (f.num === 3 && f.wire === 0) h2 = f.value;
    else if (f.num === 4 && f.wire === 2) { offset = f.offset; length = f.length; }
  }
  if (!width) width = w2;
  if (!height) height = h2;
  const bpp = imgFmt === 1 ? 4 : 3;
  if (width <= 0 || height <= 0 || length < width * height * bpp) return null;
  return { width, height, rotation, bpp, pixels: buf.subarray(offset, offset + width * height * bpp) };
}

export async function createEmulatorStream(pageRecord, deviceMeta, callBackend, onActivity) {
  const port = await ensureHub();
  const token = randomBytes(24).toString('hex');
  const streamUrl = `ws://127.0.0.1:${port}/?id=${encodeURIComponent(pageRecord.id)}&token=${token}`;
  const mScreen = String(deviceMeta?.screen || '').match(/(\d+)\s*[×xX]\s*(\d+)/);
  let naturalW = mScreen ? Number(mScreen[1]) : 1080;
  let naturalH = mScreen ? Number(mScreen[2]) : 2400;
  let grpcPort = Number(deviceMeta?.grpcPort || 0);
  let streamH2 = null, inputH2 = null, streamReq = null, streamKey = '', pollTimer = null;
  let latestBinaryFrame = null, currentRotation = 0, disposed = false;
  let pendingMove = null, moveSending = false;
  const route = '/emulators/' + encodeURIComponent(pageRecord.device) + '/';

  const sess = {
    id: pageRecord.id,
    token,
    clients: new Set(),
    onActivity,
    dispose() {
      disposed = true;
      sessions.delete(pageRecord.id);
      clearInterval(pollTimer);
      try { streamReq?.close(); } catch {}
      try { streamH2?.close(); } catch {}
      try { inputH2?.close(); } catch {}
      for (const c of [...sess.clients]) c.close();
      sess.clients.clear();
    }
  };
  sessions.set(pageRecord.id, sess);

  // Separate HTTP/2 connections for video stream vs low-latency touch/key input
  // (eliminates TCP head-of-line blocking behind multi-MB frame chunks).
  function ensureStreamH2() {
    if (disposed || grpcPort <= 0) return null;
    if (streamH2 && !streamH2.closed && !streamH2.destroyed) return streamH2;
    try {
      const c = http2.connect(`http://127.0.0.1:${grpcPort}`);
      c.on('connect', () => { try { c.socket?.setNoDelay?.(true); } catch {} });
      c.on('error', () => { if (streamH2 === c) { streamH2 = null; streamReq = null; streamKey = ''; } });
      c.on('close', () => { if (streamH2 === c) { streamH2 = null; streamReq = null; streamKey = ''; } });
      c.unref?.();
      streamH2 = c;
      return c;
    } catch {
      return null;
    }
  }

  function ensureInputH2() {
    if (disposed || grpcPort <= 0) return null;
    if (inputH2 && !inputH2.closed && !inputH2.destroyed) return inputH2;
    try {
      const c = http2.connect(`http://127.0.0.1:${grpcPort}`);
      c.on('connect', () => { try { c.socket?.setNoDelay?.(true); } catch {} });
      c.on('error', () => { if (inputH2 === c) inputH2 = null; });
      c.on('close', () => { if (inputH2 === c) inputH2 = null; });
      c.unref?.();
      inputH2 = c;
      return c;
    } catch {
      return null;
    }
  }

  function grpcUnary(method, pbFrame, collectResponse = false, timeoutMs = 2500) {
    const c = ensureInputH2();
    if (!c) return Promise.resolve(null);
    return new Promise(resolve => {
      try {
        const req = c.request({
          ':method': 'POST',
          ':scheme': 'http',
          ':path': '/android.emulation.control.EmulatorController/' + method,
          'content-type': 'application/grpc',
          'te': 'trailers'
        });
        const chunks = collectResponse ? [] : null;
        let total = 0;
        const timer = setTimeout(() => { try { req.close(); } catch {} resolve(null); }, timeoutMs);
        req.on('error', () => { clearTimeout(timer); resolve(null); });
        req.on('data', chunk => {
          if (chunks && total < 16 * 1024 * 1024) { chunks.push(chunk); total += chunk.length; }
        });
        req.on('end', () => {
          clearTimeout(timer);
          if (!collectResponse) { resolve(true); return; }
          const raw = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, total);
          if (raw.length >= 5) {
            const mlen = raw.readUInt32BE(1);
            if (raw.length >= 5 + mlen) { resolve(raw.subarray(5, 5 + mlen)); return; }
          }
          resolve(null);
        });
        req.end(pbFrame);
      } catch {
        resolve(null);
      }
    });
  }

  function sendMouse(x, y, buttons) {
    const cx = Math.max(0, Math.min(naturalW - 1, Math.round(x)));
    const cy = Math.max(0, Math.min(naturalH - 1, Math.round(y)));
    return grpcUnary('sendMouse', new Pb().int(1, cx).int(2, cy).int(3, buttons).finish());
  }

  function sendKey(keyName, eventType = 2) {
    return grpcUnary('sendKey', new Pb().int(2, eventType).str(4, keyName).finish());
  }

  function sendTextChar(ch) {
    return grpcUnary('sendKey', new Pb().int(2, 2).str(5, ch).finish());
  }

  async function pasteText(text) {
    const clean = String(text || '').slice(0, 2000);
    if (!clean) return false;
    if (ensureInputH2()) {
      const ok = await grpcUnary('setClipboard', new Pb().str(1, clean).finish());
      if (ok) {
        await sendKey('Control', 0);
        await sendTextChar('v');
        await sendKey('Control', 1);
        return true;
      }
    }
    await callBackend(route + 'text', { text: clean, method: 'auto' }, AbortSignal.timeout(8000)).catch(() => {});
    return true;
  }

  async function fastTap(x, y, durationMs = 70) {
    if (!ensureInputH2()) return false;
    const ok1 = await sendMouse(x, y, 1);
    if (!ok1) return false;
    await new Promise(r => setTimeout(r, Math.max(35, Math.min(220, durationMs))));
    await sendMouse(x, y, 0);
    return true;
  }

  async function fastLongPress(x, y, durationMs = 700) {
    if (!ensureInputH2()) return false;
    const ok1 = await sendMouse(x, y, 1);
    if (!ok1) return false;
    await new Promise(r => setTimeout(r, Math.max(400, Math.min(5000, durationMs))));
    await sendMouse(x, y, 0);
    return true;
  }

  async function fastSwipe(x1, y1, x2, y2, durationMs = 280) {
    if (!ensureInputH2()) return false;
    const steps = Math.max(6, Math.min(18, Math.round(durationMs / 22)));
    const stepWait = Math.max(10, Math.round(durationMs / steps));
    const ok1 = await sendMouse(x1, y1, 1);
    if (!ok1) return false;
    for (let i = 1; i <= steps; i++) {
      await new Promise(r => setTimeout(r, stepWait));
      const sx = x1 + ((x2 - x1) * i) / steps;
      const sy = y1 + ((y2 - y1) * i) / steps;
      await sendMouse(sx, sy, 1);
    }
    await sendMouse(x2, y2, 0);
    return true;
  }

  async function fastKey(key) {
    if (!ensureInputH2()) return false;
    const map = {
      home: 'GoHome', back: 'GoBack', recents: 'AppSwitch',
      enter: 'Enter', del: 'Backspace', tab: 'Tab', space: ' ',
      up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
      volume_up: 'AudioVolumeUp', volume_down: 'AudioVolumeDown'
    };
    const grpcKey = map[key];
    if (!grpcKey) return false;
    if (grpcKey === ' ') return Boolean(await sendTextChar(' '));
    return Boolean(await sendKey(grpcKey));
  }

  async function fastScreenshotPng() {
    if (!ensureInputH2()) return null;
    // Request at naturalW x naturalH so PNG dimensions match uiautomator coordinates 1:1
    const msg = await grpcUnary('getScreenshot', new Pb().int(3, naturalW).int(4, naturalH).finish(), true, 3500);
    if (!msg) return null;
    for (const f of pbFields(msg, 0, msg.length)) {
      if (f.num === 4 && f.wire === 2 && f.length > 24) {
        const png = msg.subarray(f.offset, f.offset + f.length);
        if (png[0] === 0x89 && png[1] === 0x50) {
          return png.toString('base64');
        }
      }
    }
    return null;
  }

  function mapNormalizedToDevice(u, v) {
    const cu = Math.max(0, Math.min(1, Number(u) || 0));
    const cv = Math.max(0, Math.min(1, Number(v) || 0));
    let dx = cu, dy = cv;
    if (currentRotation === 1) { dx = 1 - cv; dy = cu; }
    else if (currentRotation === 2) { dx = 1 - cu; dy = 1 - cv; }
    else if (currentRotation === 3) { dx = cv; dy = 1 - cu; }
    return {
      x: Math.round(dx * (naturalW - 1)),
      y: Math.round(dy * (naturalH - 1))
    };
  }

  function syncStream() {
    clearInterval(pollTimer);
    if (disposed || !sess.clients.size) {
      if (streamReq) { try { streamReq.close(); } catch {} streamReq = null; streamKey = ''; }
      return;
    }
    const active = [...sess.clients].reverse().find(c => c.width >= 64 && c.height >= 64) || [...sess.clients][0];
    const dpr = Math.max(1, Math.min(2, Number(active?.dpr) || 1));
    const maxDim = Math.max(naturalW, naturalH);
    const rawH = Math.round((active?.height || 820) * dpr);
    // Quantize to 16px steps so tiny flex jitter doesn't restart gRPC stream
    const targetH = Math.max(540, Math.min(maxDim, (rawH + 8) & ~15));
    const targetW = Math.max(270, Math.min(maxDim, Math.round(targetH * (naturalW / Math.max(1, naturalH)))));
    const c = ensureStreamH2();
    if (!c) {
      pollTimer = setInterval(async () => {
        if (disposed || !sess.clients.size) return;
        try {
          const shot = await callBackend(route + 'screenshot', undefined, AbortSignal.timeout(5000));
          if (shot?.base64) {
            const bytes = Buffer.from(shot.base64, 'base64');
            if (shot.width > 0 && shot.height > 0) { naturalW = shot.width; naturalH = shot.height; }
            latestBinaryFrame = encodeImageFrame(0x01, shot.width || naturalW, shot.height || naturalH, 0, bytes);
            broadcastBinary(sess, latestBinaryFrame);
          }
        } catch {}
      }, 350);
      pollTimer.unref?.();
      return;
    }
    const key = `${targetW}x${targetH}`;
    if (streamReq && streamKey === key) return;
    if (streamReq) { try { streamReq.close(); } catch {} streamReq = null; }
    streamKey = key;
    try {
      ensureInputH2();
      const req = c.request({
        ':method': 'POST',
        ':scheme': 'http',
        ':path': '/android.emulation.control.EmulatorController/streamScreenshot',
        'content-type': 'application/grpc',
        'te': 'trailers'
      });
      streamReq = req;
      // Zero-Buffer.concat pre-allocated frame reader (eliminates GB/s V8 GC churn!)
      const hdr = Buffer.allocUnsafe(5);
      let hdrPos = 0, msgBuf = null, msgLen = 0, msgPos = 0;
      req.on('data', chunk => {
        if (disposed || streamReq !== req) return;
        let off = 0;
        while (off < chunk.length) {
          if (hdrPos < 5) {
            const need = Math.min(5 - hdrPos, chunk.length - off);
            chunk.copy(hdr, hdrPos, off, off + need);
            hdrPos += need;
            off += need;
            if (hdrPos < 5) break;
            msgLen = hdr.readUInt32BE(1);
            if (msgLen <= 0 || msgLen > 32 * 1024 * 1024) { hdrPos = 0; msgBuf = null; break; }
            msgBuf = Buffer.allocUnsafe(6 + msgLen);
            msgPos = 0;
          }
          const copyLen = Math.min(msgLen - msgPos, chunk.length - off);
          chunk.copy(msgBuf, 6 + msgPos, off, off + copyLen);
          msgPos += copyLen;
          off += copyLen;
          if (msgPos === msgLen) {
            const body = msgBuf.subarray(6, 6 + msgLen);
            const parsed = parseGrpcImage(body);
            if (parsed) {
              currentRotation = parsed.rotation;
              const kind = parsed.bpp === 4 ? 0x03 : 0x02;
              const pixLen = parsed.width * parsed.height * parsed.bpp;
              // Write 6-byte WS frame header directly in front of pixel payload in-place (zero copy!)
              const rawStart = 6 + (parsed.pixels.byteOffset - body.byteOffset) - 6;
              msgBuf[rawStart] = kind;
              msgBuf.writeUInt16BE(parsed.width, rawStart + 1);
              msgBuf.writeUInt16BE(parsed.height, rawStart + 3);
              msgBuf[rawStart + 5] = parsed.rotation & 0xff;
              latestBinaryFrame = msgBuf.subarray(rawStart, rawStart + 6 + pixLen);
              if (sess.clients.size) broadcastBinary(sess, latestBinaryFrame);
            }
            hdrPos = 0;
            msgBuf = null;
            msgPos = 0;
          }
        }
      });
      const restart = () => {
        if (streamReq === req) {
          streamReq = null; streamKey = '';
          if (!disposed && sess.clients.size) setTimeout(syncStream, 500).unref?.();
        }
      };
      req.on('end', restart);
      req.on('close', restart);
      req.on('error', restart);
      // RGB888 = 2 (25% smaller payload than RGBA8888; Android screen has no alpha channel)
      req.end(new Pb().int(1, 2).int(3, targetW).int(4, targetH).finish());
    } catch {
      streamReq = null; streamKey = '';
    }
  }

  sess.onClientConnected = client => {
    client.sendJson({
      type: 'meta',
      url: `emulator://${pageRecord.device}`,
      title: `模拟器 · ${pageRecord.device}`,
      canGoBack: true,
      canGoForward: false,
      loading: false,
      deviceWidth: naturalW,
      deviceHeight: naturalH
    });
    if (latestBinaryFrame) client.sendBinary(latestBinaryFrame);
  };
  sess.onClientsChanged = syncStream;

  sess.onMessage = async (client, msg) => {
    const t = msg.type;
    if (t === 'layout' || t === 'attach') {
      client.width = Number(msg.width) || 480;
      client.height = Number(msg.height) || 880;
      client.dpr = Number(msg.dpr) || 1;
      syncStream();
      return;
    }
    if (t === 'mouse') {
      const pt = msg.normalized ? mapNormalizedToDevice(msg.u, msg.v) : { x: Math.round(msg.x || 0), y: Math.round(msg.y || 0) };
      if (msg.eventType === 'mousePressed') {
        if (ensureInputH2()) await sendMouse(pt.x, pt.y, 1);
        else await callBackend(route + 'tap', { x: pt.x, y: pt.y, durationMs: 90 }, AbortSignal.timeout(5000)).catch(() => {});
      } else if (msg.eventType === 'mouseMoved' && (Number(msg.buttons) & 1)) {
        if (!ensureInputH2()) return;
        pendingMove = pt;
        if (!moveSending) {
          moveSending = true;
          while (pendingMove && !disposed) {
            const cur = pendingMove; pendingMove = null;
            await sendMouse(cur.x, cur.y, 1);
          }
          moveSending = false;
        }
      } else if (msg.eventType === 'mouseReleased') {
        pendingMove = null;
        if (ensureInputH2()) await sendMouse(pt.x, pt.y, 0);
      } else if (msg.eventType === 'mouseWheel') {
        const down = (Number(msg.deltaY) || 0) > 0;
        const dist = (down ? -0.18 : 0.18);
        let dx = 0, dy = 0;
        if (currentRotation === 1) dx = -dist * naturalW;
        else if (currentRotation === 2) dy = -dist * naturalH;
        else if (currentRotation === 3) dx = dist * naturalW;
        else dy = dist * naturalH;
        if (ensureInputH2()) {
          await sendMouse(pt.x, pt.y, 1);
          for (let i = 1; i <= 6; i++) {
            await new Promise(r => setTimeout(r, 12));
            const sx = pt.x + (dx * i) / 6, sy = pt.y + (dy * i) / 6;
            await sendMouse(sx, sy, i === 6 ? 0 : 1);
          }
        } else {
          await callBackend(route + 'swipe', { x1: pt.x, y1: pt.y, x2: Math.round(pt.x + dx), y2: Math.round(pt.y + dy), durationMs: 220 }, AbortSignal.timeout(5000)).catch(() => {});
        }
      }
      return;
    }
    if (t === 'key' && msg.eventType === 'rawKeyDown') {
      const k = String(msg.key || '');
      const special = ({ Backspace: 'Backspace', Enter: 'Enter', Tab: 'Tab', Escape: 'GoBack', Delete: 'Delete',
        ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown',
        Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown' })[k];
      if (special) {
        if (ensureInputH2()) await sendKey(special);
        else await callBackend(route + 'key', { key: special === 'GoBack' ? 'back' : k.toLowerCase() }, AbortSignal.timeout(4000)).catch(() => {});
      } else if (msg.text && msg.text.length === 1 && msg.text.charCodeAt(0) >= 0x20 && msg.text.charCodeAt(0) < 0x7f && !(Number(msg.modifiers) & 6)) {
        if (ensureInputH2()) await sendTextChar(msg.text);
        else await callBackend(route + 'text', { text: msg.text, method: 'auto' }, AbortSignal.timeout(4000)).catch(() => {});
      } else if (msg.text && !(Number(msg.modifiers) & 6)) {
        await pasteText(msg.text);
      }
      return;
    }
    if (t === 'ime' && msg.phase === 'commit' && msg.text) {
      await pasteText(msg.text);
      return;
    }
    if (t === 'paste' && msg.text) {
      await pasteText(msg.text);
      return;
    }
    if (t === 'back') {
      if (ensureInputH2()) await sendKey('GoBack');
      else await callBackend(route + 'key', { key: 'back' }, AbortSignal.timeout(4000)).catch(() => {});
      return;
    }
    if (t === 'reload') {
      streamKey = ''; syncStream();
      return;
    }
    if (t === 'navigate' && msg.url) {
      const raw = String(msg.url).trim();
      if (/^https?:\/\//i.test(raw)) {
        const href = await validateUrl(pageRecord.chat, pageRecord.id, raw);
        await callBackend(route + 'open-url', { url: href }, AbortSignal.timeout(8000)).catch(() => {});
      }
      return;
    }
    if (t === 'emuAction') {
      const act = msg.action;
      const grpcKeys = { back: 'GoBack', home: 'GoHome', recents: 'AppSwitch', volup: 'AudioVolumeUp', voldown: 'AudioVolumeDown', power: 'Power' };
      if (grpcKeys[act]) {
        if (ensureInputH2()) await sendKey(grpcKeys[act]);
        else await callBackend(route + 'key', { key: act === 'volup' ? 'volume_up' : act === 'voldown' ? 'volume_down' : act }, AbortSignal.timeout(4000)).catch(() => {});
      } else if (act === 'rotate') {
        await callBackend(route + 'rotate', {}, AbortSignal.timeout(5000)).catch(() => {});
      } else if (act === 'fold') {
        await callBackend(route + 'fold', {}, AbortSignal.timeout(5000)).catch(() => {});
      }
    }
  };

  ensureInputH2();
  return {
    streamUrl,
    session: sess,
    get naturalWidth() { return naturalW; },
    get naturalHeight() { return naturalH; },
    hasGrpc: () => grpcPort > 0,
    fastTap,
    fastLongPress,
    fastSwipe,
    fastKey,
    fastText: pasteText,
    fastScreenshotPng
  };
}
