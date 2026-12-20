import { Disposable } from './module-0012.mjs';
import { Emitter } from './module-0017.mjs';
import { getZoomFactor } from './module-0018.mjs';
import { VSBuffer } from './module-0038.mjs';
import { URI } from './module-0032.mjs';
import { BrowserHistoryStore } from './module-1235.mjs';
import { BrowserPermissionStore } from './module-1236.mjs';
import { browserZoomDefaultIndex, browserZoomFactors } from './module-1237.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';

function modifiersMask(e) {
  return (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);
}

export class ArenaBrowserViewModel extends Disposable {
  constructor(options) {
    super();
    this.id = options.id;
    this.owner = { type: 'agent' };
    this.associatedResource = undefined;
    this.isArenaRemote = true;
    this.isArenaDevice = Boolean(options.isDevice);
    this._filter = options.filter;
    this._onUserClose = options.onUserClose;
    this._onTouchIdle = options.onTouchIdle;

    this._url = options.url || (this.isArenaDevice ? `emulator://${options.deviceName || 'device'}` : '');
    this._title = options.title || '';
    this._favicon = undefined;
    this._screenshot = undefined;
    this._loading = false;
    this._focused = false;
    this._visible = false;
    this._isDevToolsOpen = false;
    this._canGoBack = this.isArenaDevice;
    this._canGoForward = false;
    this._error = undefined;
    this._certificateError = undefined;
    this._storageScope = 'global';
    this._isRemoteSession = false;
    this._arenaFollowLatestState = { enabled: true, generating: false };
    this._sharedWithAgent = true;
    this._browserZoomIndex = browserZoomDefaultIndex;
    this._elementSelectionState = { active: false, options: {} };
    this._isAreaSelectionActive = false;
    this._device = undefined;
    this._cursor = 'default';
    this._streamUrl = '';
    this._ws = null;
    this._wsOpen = false;
    this._pendingMessages = [];
    this._surfaces = new Set();
    this._frameListeners = new Set();
    this._cursorListeners = new Set();
    this._markListeners = new Set();
    this._workingListeners = new Set();
    this._lastFrame = null;
    this._lastMark = null;
    this._aiWorking = false;
    this._thumbBlob = null;
    this._thumbAt = 0;
    this._disposed = false;

    this.history = this._register(new BrowserHistoryStore());
    this.permissions = this._register(new BrowserPermissionStore());

    this._onDidChangeArenaFollowLatest = this._register(new Emitter());
    this.onDidChangeArenaFollowLatest = this._onDidChangeArenaFollowLatest.event;
    this._onDidChangeDevice = this._register(new Emitter());
    this.onDidChangeDevice = this._onDidChangeDevice.event;
    this._onDidChangeSharingState = this._register(new Emitter());
    this.onDidChangeSharingState = this._onDidChangeSharingState.event;
    this._onDidChangeZoom = this._register(new Emitter());
    this.onDidChangeZoom = this._onDidChangeZoom.event;
    this._onWillDispose = this._register(new Emitter());
    this.onWillDispose = this._onWillDispose.event;
    this._onWillNavigate = this._register(new Emitter());
    this.onWillNavigate = this._onWillNavigate.event;
    this._onDidNavigate = this._register(new Emitter());
    this.onDidNavigate = this._onDidNavigate.event;
    this._onDidChangeLoadingState = this._register(new Emitter());
    this.onDidChangeLoadingState = this._onDidChangeLoadingState.event;
    this._onDidChangeFocus = this._register(new Emitter());
    this.onDidChangeFocus = this._onDidChangeFocus.event;
    this._onDidChangeDevToolsState = this._register(new Emitter());
    this.onDidChangeDevToolsState = this._onDidChangeDevToolsState.event;
    this._onDidKeyCommand = this._register(new Emitter());
    this.onDidKeyCommand = this._onDidKeyCommand.event;
    this._onDidUserActivity = this._register(new Emitter());
    this.onDidUserActivity = this._onDidUserActivity.event;
    this._onDidChangeTitle = this._register(new Emitter());
    this.onDidChangeTitle = this._onDidChangeTitle.event;
    this._onDidChangeFavicon = this._register(new Emitter());
    this.onDidChangeFavicon = this._onDidChangeFavicon.event;
    this._onDidFindInPage = this._register(new Emitter());
    this.onDidFindInPage = this._onDidFindInPage.event;
    this._onDidChangeVisibility = this._register(new Emitter());
    this.onDidChangeVisibility = this._onDidChangeVisibility.event;
    this._onDidClose = this._register(new Emitter());
    this.onDidClose = this._onDidClose.event;
    this._onDidChangeRemoteStatus = this._register(new Emitter());
    this.onDidChangeRemoteStatus = this._onDidChangeRemoteStatus.event;
    this._onDidRequestPermission = this._register(new Emitter());
    this.onDidRequestPermission = this._onDidRequestPermission.event;
    this._onDidSelectElement = this._register(new Emitter());
    this.onDidSelectElement = this._onDidSelectElement.event;
    this._onDidRemoveElementComment = this._register(new Emitter());
    this.onDidRemoveElementComment = this._onDidRemoveElementComment.event;
    this._onDidChangeElementSelectionState = this._register(new Emitter());
    this.onDidChangeElementSelectionState = this._onDidChangeElementSelectionState.event;
    this._onDidPickArea = this._register(new Emitter());
    this.onDidPickArea = this._onDidPickArea.event;
    this._onDidChangeAreaSelectionActive = this._register(new Emitter());
    this.onDidChangeAreaSelectionActive = this._onDidChangeAreaSelectionActive.event;
  }

  get url() { return this._url; }
  get arenaFollowLatestState() { return this._arenaFollowLatestState; }
  async setArenaFollowLatestEnabled(enabled) {
    this._arenaFollowLatestState = { ...this._arenaFollowLatestState, enabled: Boolean(enabled) };
    this._onDidChangeArenaFollowLatest.fire(this._arenaFollowLatestState);
  }
  get title() { return this._title; }
  get favicon() { return this._favicon; }
  get loading() { return this._loading; }
  get focused() { return this._focused; }
  get visible() { return this._visible; }
  get isDevToolsOpen() { return this._isDevToolsOpen; }
  get canGoBack() { return this._canGoBack; }
  get canGoForward() { return this._canGoForward; }
  get screenshot() { return this._screenshot; }
  get error() { return this._error; }
  get certificateError() { return this._certificateError; }
  get storageScope() { return this._storageScope; }
  get isRemoteSession() { return this._isRemoteSession; }
  get sharingState() { return this._sharedWithAgent ? 'shared' : 'notShared'; }
  get zoomFactor() { return browserZoomFactors[this._browserZoomIndex]; }
  get canZoomIn() { return this._browserZoomIndex < browserZoomFactors.length - 1; }
  get canZoomOut() { return this._browserZoomIndex > 0; }
  get elementSelectionState() { return this._elementSelectionState; }
  get isAreaSelectionActive() { return this._isAreaSelectionActive; }
  get device() { return this._device; }
  get cursor() { return this._cursor; }
  get hasLiveFrame() { return Boolean(this._lastFrame); }

  connectStream(streamUrl) {
    if (this._disposed || !streamUrl || streamUrl === this._streamUrl) return;
    this._streamUrl = streamUrl;
    this._openSocket();
  }

  _openSocket() {
    if (this._disposed || !this._streamUrl) return;
    try { this._ws?.close(); } catch {}
    const ws = new WebSocket(this._streamUrl);
    ws.binaryType = 'arraybuffer';
    this._ws = ws;
    this._wsOpen = false;
    ws.onopen = () => {
      if (this._ws !== ws || this._disposed) { try { ws.close(); } catch {} return; }
      this._wsOpen = true;
      while (this._pendingMessages.length) {
        const msg = this._pendingMessages.shift();
        try { ws.send(msg); } catch {}
      }
      this._pushSurfaceLayout();
    };
    ws.onmessage = ev => {
      if (this._ws !== ws || this._disposed) return;
      if (ev.data instanceof ArrayBuffer) {
        const bytes = new Uint8Array(ev.data);
        if (bytes.length < 6) return;
        const kind = bytes[0];
        const width = (bytes[1] << 8) | bytes[2];
        const height = (bytes[3] << 8) | bytes[4];
        if (kind === 0x01) {
          const imgBytes = bytes.slice(5);
          this._screenshot = VSBuffer.wrap(imgBytes);
          const frame = { kind: 1, width, height, bytes: imgBytes };
          this._lastFrame = frame;
          for (const fn of [...this._frameListeners]) fn(frame);
        } else if (kind === 0x02 && bytes.length >= 6 + width * height * 3) {
          const rotation = bytes[5];
          const rgb = bytes.subarray(6, 6 + width * height * 3);
          const frame = { kind: 2, width, height, rotation, rgb };
          this._lastFrame = frame;
          for (const fn of [...this._frameListeners]) fn(frame);
        } else if (kind === 0x03 && bytes.length >= 6 + width * height * 4) {
          const rotation = bytes[5];
          const rgba = bytes.subarray(6, 6 + width * height * 4);
          const frame = { kind: 3, width, height, rotation, rgba };
          this._lastFrame = frame;
          for (const fn of [...this._frameListeners]) fn(frame);
        }
        return;
      }
      if (typeof ev.data === 'string') {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.type === 'meta') {
          this.applyMeta(msg);
        } else if (msg.type === 'cursor' && msg.cursor) {
          this._cursor = msg.cursor;
          for (const fn of [...this._cursorListeners]) fn(msg.cursor);
        } else if (msg.type === 'findResult') {
          this._onDidFindInPage.fire({
            activeMatchOrdinal: Number(msg.activeMatchOrdinal) || 0,
            matches: Number(msg.matches) || 0,
            finalUpdate: true
          });
        } else if (msg.type === 'clipboard' && typeof msg.text === 'string') {
          void navigator.clipboard?.writeText?.(msg.text).catch(() => {});
        }
      }
    };
    ws.onclose = () => {
      if (this._ws !== ws || this._disposed) return;
      this._wsOpen = false;
      setTimeout(() => { if (!this._disposed && this._ws === ws) this._openSocket(); }, 800);
    };
    ws.onerror = () => {};
  }

  sendStream(obj) {
    if (this._disposed) return;
    const raw = JSON.stringify(obj);
    if (this._ws && this._wsOpen && this._ws.readyState === WebSocket.OPEN) {
      try { this._ws.send(raw); } catch {}
    } else if (this._pendingMessages.length < 32) {
      this._pendingMessages.push(raw);
    }
  }

  noteUserActivity() {
    this._onTouchIdle?.();
    this._onDidUserActivity.fire();
  }

  applyMeta(data) {
    if (this._disposed || !data) return;
    let navChanged = false;
    if (typeof data.url === 'string' && data.url && data.url !== this._url) {
      this._url = data.url;
      navChanged = true;
    }
    if (typeof data.title === 'string' && data.title && data.title !== this._title) {
      this._title = data.title;
      this._onDidChangeTitle.fire({ title: this._title });
      navChanged = true;
    }
    if (typeof data.favicon === 'string' && data.favicon && data.favicon !== this._favicon) {
      this._favicon = data.favicon;
      this._onDidChangeFavicon.fire({ favicon: this._favicon });
    }
    if (typeof data.canGoBack === 'boolean' && data.canGoBack !== this._canGoBack) {
      this._canGoBack = data.canGoBack;
      navChanged = true;
    }
    if (typeof data.canGoForward === 'boolean' && data.canGoForward !== this._canGoForward) {
      this._canGoForward = data.canGoForward;
      navChanged = true;
    }
    if (typeof data.loading === 'boolean' && data.loading !== this._loading) {
      this._loading = data.loading;
      this._onDidChangeLoadingState.fire({ loading: this._loading, error: this._error });
    }
    if (navChanged) {
      this._onDidNavigate.fire({
        url: this._url,
        title: this._title,
        canGoBack: this._canGoBack,
        canGoForward: this._canGoForward,
        certificateError: undefined
      });
    }
  }

  applyBase64Frame(b64) {
    if (this._disposed || typeof b64 !== 'string') return;
    try {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      this._screenshot = VSBuffer.wrap(bytes);
      if (!this._wsOpen || !this._lastFrame) {
        const frame = { kind: 1, width: 0, height: 0, bytes };
        this._lastFrame = frame;
        for (const fn of [...this._frameListeners]) fn(frame);
      }
    } catch {}
  }

  indicateAction(caption, facts, action) {
    const roleSuffix = facts?.role && !String(caption || '').endsWith(facts.role) ? facts.role : '';
    this._lastMark = caption ? {
      caption: caption + roleSuffix,
      rect: facts?.rect,
      point: facts?.point,
      from: facts?.from,
      to: facts?.to,
      up: facts?.up,
      action,
      time: Date.now()
    } : null;
    for (const fn of [...this._markListeners]) fn(this._lastMark);
  }

  setAiWorking(working) {
    const next = Boolean(working);
    if (this._aiWorking === next) return;
    this._aiWorking = next;
    for (const fn of [...this._workingListeners]) fn(next);
  }

  get aiWorking() { return this._aiWorking; }

  registerSurface(surface) {
    this._surfaces.add(surface);
    this._pushSurfaceLayout();
    if (this._lastFrame) surface.onFrame(this._lastFrame);
    if (this._lastMark) surface.onMark(this._lastMark);
    surface.onWorking?.(this._aiWorking);
    const frameSub = frame => surface.onFrame(frame);
    const cursorSub = cur => surface.onCursor(cur);
    const markSub = mark => surface.onMark(mark);
    const workSub = working => surface.onWorking?.(working);
    this._frameListeners.add(frameSub);
    this._cursorListeners.add(cursorSub);
    this._markListeners.add(markSub);
    this._workingListeners.add(workSub);
    return () => {
      this._surfaces.delete(surface);
      this._frameListeners.delete(frameSub);
      this._cursorListeners.delete(cursorSub);
      this._markListeners.delete(markSub);
      this._workingListeners.delete(workSub);
      this._pushSurfaceLayout();
    };
  }

  _pushSurfaceLayout() {
    const active = [...this._surfaces].reverse().find(s => s.width >= 32 && s.height >= 32);
    if (!active) return;
    this.sendStream({
      type: 'layout',
      width: Math.round(active.width),
      height: Math.round(active.height),
      dpr: active.dpr || 1,
      zoomFactor: this.zoomFactor,
      mobile: Boolean(this._device?.mobile)
    });
  }

  setFocused(focused) {
    if (this._focused === focused) return;
    this._focused = focused;
    this._onDidChangeFocus.fire({ focused });
  }

  async layout(bounds) {
    this._lastBounds = bounds;
    this._pushSurfaceLayout();
  }

  async setVisible(visible) {
    const next = Boolean(visible) && !this._disposed;
    if (this._visible === next) return;
    this._visible = next;
    this._onDidChangeVisibility.fire({ visible: next });
    this._pushSurfaceLayout();
  }

  async loadURL(url) {
    if (!url) return;
    let target = String(url).trim();
    if (/^localhost(:|\/|$)/i.test(target)) target = 'http://' + target;
    else if (!URL.parse(target)?.protocol) target = 'https://' + target;
    if (this._filter && !this._filter.isUriAllowed(URI.parse(target))) {
      throw new Error('当前工作区不允许访问该网址');
    }
    this.noteUserActivity();
    this._onWillNavigate.fire(target);
    this._url = target;
    this._loading = true;
    this._onDidChangeLoadingState.fire({ loading: true, error: undefined });
    this.sendStream({ type: 'navigate', url: target });
  }

  async goBack() { this.noteUserActivity(); this.sendStream({ type: 'back' }); }
  async goForward() { this.noteUserActivity(); this.sendStream({ type: 'forward' }); }
  async reload(hard) { this.noteUserActivity(); this.sendStream({ type: 'reload', hard: Boolean(hard) }); }
  async stop() { this.noteUserActivity(); this.sendStream({ type: 'stop' }); }
  async toggleDevTools() { this.sendStream({ type: 'devtools' }); }

  async captureThumbnailBlob(quality = 62) {
    const now = Date.now();
    if (this._thumbBlob && now - this._thumbAt < 1100) return this._thumbBlob;
    const active = [...this._surfaces].at(-1);
    const blob = await active?.captureJpegBlob?.(quality);
    if (blob) {
      this._thumbBlob = blob;
      this._thumbAt = now;
      return blob;
    }
    return null;
  }

  async captureScreenshot(options) {
    const blob = await this.captureThumbnailBlob(options?.quality);
    if (blob) {
      const ab = await blob.arrayBuffer();
      if (ab?.byteLength) {
        this._screenshot = VSBuffer.wrap(new Uint8Array(ab));
        return this._screenshot;
      }
    }
    return this._screenshot ?? VSBuffer.alloc(0);
  }

  async focus() {
    const active = [...this._surfaces].at(-1);
    active?.focus();
  }

  async findInPage(text, options) {
    this.sendStream({
      type: 'find',
      text: String(text || ''),
      forward: options?.forward !== false,
      recompute: Boolean(options?.recompute),
      matchCase: Boolean(options?.matchCase)
    });
  }

  async stopFindInPage() {
    this.sendStream({ type: 'stopFind' });
  }

  async getSelectedText() { return ''; }
  async clearStorage() {}
  async trustCertificate() {}
  async untrustCertificate() {}
  async deleteHistory(entryIds) {
    if (entryIds === undefined) this.history.clear();
    else for (const id of entryIds) this.history.entries.delete(id);
  }
  async setPermissions(origin, grants) { this.permissions.setMany(origin, grants); }
  async selectDevice() {}

  async setBrowserZoomIndex(zoomIndex, forceApply = false) {
    const clamped = Math.max(0, Math.min(zoomIndex, browserZoomFactors.length - 1));
    if (!forceApply && clamped === this._browserZoomIndex) return;
    this._browserZoomIndex = clamped;
    this._onDidChangeZoom.fire();
    this._pushSurfaceLayout();
  }

  async zoomIn() { if (this.canZoomIn) await this.setBrowserZoomIndex(this._browserZoomIndex + 1); }
  async zoomOut() { if (this.canZoomOut) await this.setBrowserZoomIndex(this._browserZoomIndex - 1); }
  async resetZoom() { await this.setBrowserZoomIndex(browserZoomDefaultIndex, true); }

  async getConsoleLogs() { return ''; }
  async toggleElementSelection() {}
  async setElementComments() {}
  async toggleAreaSelection() {}

  async setDevice(device) {
    this._device = device;
    this._onDidChangeDevice.fire(device);
    this._pushSurfaceLayout();
  }

  async setSharedWithAgent(shared) {
    this._sharedWithAgent = Boolean(shared);
    this._onDidChangeSharingState.fire(this.sharingState);
    return true;
  }

  closeFromBackend() {
    if (this._disposed) return;
    this._disposed = true;
    try { this._ws?.close(); } catch {}
    this._onDidClose.fire();
  }

  dispose() {
    if (!this._disposed) {
      this._disposed = true;
      try { this._ws?.close(); } catch {}
      this._onWillDispose.fire();
      this._onUserClose?.();
    }
    super.dispose();
  }
}

const EMU_BUTTONS = [
  { id: 'back', tip: '返回', path: 'M15 6.2 L8.2 12 L15 17.8 Z', fill: true },
  { id: 'home', tip: '主页', path: 'M12 5.6 A6.4 6.4 0 1 1 11.99 5.6 Z' },
  { id: 'recents', tip: '多任务', path: 'M7 6.5 H17 A1.2 1.2 0 0 1 18.2 7.7 V16.3 A1.2 1.2 0 0 1 17 17.5 H7 A1.2 1.2 0 0 1 5.8 16.3 V7.7 A1.2 1.2 0 0 1 7 6.5 Z', sep: true },
  { id: 'volup', tip: '音量 +', path: 'M4.5 9.6 L7.6 9.6 L11.6 6.2 L11.6 17.8 L7.6 14.4 L4.5 14.4 Z M18 9.4 L18 14.6 M15.4 12 L20.6 12' },
  { id: 'voldown', tip: '音量 −', path: 'M4.5 9.6 L7.6 9.6 L11.6 6.2 L11.6 17.8 L7.6 14.4 L4.5 14.4 Z M15.4 12 L20.6 12', sep: true },
  { id: 'rotate', tip: '旋转屏幕', path: 'M18.6 12 A6.6 6.6 0 1 1 12 5.4 L16.2 5.4 M13.9 3.1 L16.2 5.4 L13.9 7.7' },
  { id: 'power', tip: '电源', path: 'M8.3 7 A7.5 7.5 0 1 0 15.7 7 M12 4 L12 12' }
];

export function mountArenaSurface(container, model) {
  const doc = container.ownerDocument;
  const win = doc.defaultView;
  const isDevice = model.isArenaDevice;

  const root = doc.createElement('div');
  root.className = 'oc-arena-live-root';
  root.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;overflow:hidden;user-select:none;outline:none;background:var(--vscode-editor-background);';

  const stage = doc.createElement('div');
  stage.style.cssText = isDevice
    ? 'position:relative;flex:1;min-width:0;min-height:0;display:grid;place-items:center;overflow:hidden;padding:8px;'
    : 'position:relative;flex:1;min-width:0;min-height:0;overflow:hidden;';

  const viewport = doc.createElement('div');
  viewport.style.cssText = isDevice
    ? 'position:relative;overflow:hidden;border-radius:16px;box-shadow:0 8px 28px rgba(0,0,0,.28),0 0 0 2px color-mix(in srgb,var(--vscode-foreground) 16%,transparent);background:#0d0f13;'
    : 'position:absolute;inset:0;overflow:hidden;background:#ffffff;';

  const canvas = doc.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;';
  const ctx = canvas.getContext('2d', { alpha: false });
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  }

  const hint = doc.createElement('div');
  hint.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;font:12px var(--vscode-font-family);color:var(--vscode-descriptionForeground);';
  hint.textContent = isDevice ? '正在连接模拟器实时画面…' : '正在连接网页…';

  // Full AllDe-standard AI visual overlay (blue SVG cursor + target frame + touch bullseye/ripple + swipe vector trail + high-contrast status pill)
  const overlay = doc.createElement('div');
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;display:none;z-index:8;';
  const accent = '#328bf2';
  const aiTopScan = doc.createElement('div');
  aiTopScan.style.cssText = `position:absolute;top:0;left:0;height:2.5px;width:45%;background:linear-gradient(90deg,transparent,${accent},#7ac0ff,transparent);display:none;`;
  const aiTrailSvg = doc.createElementNS(SVG_NS, 'svg');
  aiTrailSvg.setAttribute('width', '100%');
  aiTrailSvg.setAttribute('height', '100%');
  aiTrailSvg.style.cssText = 'position:absolute;inset:0;pointer-events:none;display:none;filter:drop-shadow(0 1px 3px rgba(0,0,0,.35));';
  const aiTrailLine = doc.createElementNS(SVG_NS, 'line');
  aiTrailLine.setAttribute('stroke', accent);
  aiTrailLine.setAttribute('stroke-width', '3');
  aiTrailLine.setAttribute('stroke-linecap', 'round');
  aiTrailLine.setAttribute('stroke-dasharray', '6 4');
  const aiTrailHead = doc.createElementNS(SVG_NS, 'circle');
  aiTrailHead.setAttribute('r', '5');
  aiTrailHead.setAttribute('fill', accent);
  aiTrailHead.setAttribute('stroke', '#ffffff');
  aiTrailHead.setAttribute('stroke-width', '1.8');
  aiTrailSvg.append(aiTrailLine, aiTrailHead);

  const aiBox = doc.createElement('div');
  aiBox.style.cssText = `position:absolute;border:2.5px solid ${accent};border-radius:6px;background:rgba(50,139,242,.13);box-shadow:0 0 0 1.5px rgba(255,255,255,.88),0 2px 10px rgba(50,139,242,.28);box-sizing:border-box;overflow:hidden;display:none;`;
  const aiBoxScan = doc.createElement('span');
  aiBoxScan.style.cssText = `position:absolute;bottom:0;left:0;height:2.5px;width:45%;background:${accent};display:none;`;
  aiBox.append(aiBoxScan);

  const aiRipple = doc.createElement('div');
  aiRipple.style.cssText = `position:absolute;width:38px;height:38px;border:2.5px solid ${accent};border-radius:50%;background:rgba(50,139,242,.22);box-shadow:0 0 0 1px rgba(255,255,255,.7);display:none;`;
  const aiTouchDot = doc.createElement('div');
  aiTouchDot.style.cssText = `position:absolute;width:12px;height:12px;border-radius:50%;background:${accent};border:2px solid #ffffff;box-shadow:0 1px 5px rgba(0,0,0,.42);box-sizing:border-box;display:none;`;

  const aiPtr = doc.createElement('div');
  aiPtr.style.cssText = 'position:absolute;width:19px;height:23px;filter:drop-shadow(0 2px 4px rgba(10,20,38,.55));transform-origin:0 0;display:none;';
  const ptrSvg = doc.createElementNS(SVG_NS, 'svg');
  ptrSvg.setAttribute('viewBox', '0 0 18 22');
  ptrSvg.setAttribute('width', '19');
  ptrSvg.setAttribute('height', '23');
  const ptrPath = doc.createElementNS(SVG_NS, 'path');
  ptrPath.setAttribute('d', 'M1 1L16 12L9.7 13L13 19L9.6 21L6.2 14.8L1.6 19Z');
  ptrPath.setAttribute('fill', accent);
  ptrPath.setAttribute('stroke', 'white');
  ptrPath.setAttribute('stroke-width', '1.5');
  ptrPath.setAttribute('stroke-linejoin', 'round');
  ptrSvg.append(ptrPath);
  aiPtr.append(ptrSvg);

  const aiPill = doc.createElement('div');
  aiPill.style.cssText = 'position:absolute;display:none;align-items:center;gap:6px;width:max-content;max-width:calc(100% - 14px);white-space:nowrap;overflow:hidden;color:#f8fafc;background:rgba(24,29,37,.94);border:1px solid rgba(255,255,255,.28);border-radius:999px;box-shadow:0 4px 14px rgba(0,0,0,.38);padding:4px 11px;font:600 12px/17px system-ui,sans-serif;';
  const aiPillDot = doc.createElement('span');
  aiPillDot.style.cssText = `width:7px;height:7px;border-radius:50%;flex:none;background:#4da3ff;box-shadow:0 0 6px ${accent};`;
  const aiPillText = doc.createElement('span');
  aiPillText.style.cssText = 'min-width:0;overflow:hidden;text-overflow:ellipsis;';
  const aiPillArrow = doc.createElement('span');
  aiPillArrow.style.cssText = 'font:700 14px/16px system-ui;color:#9ed2ff;display:none;';
  aiPill.append(aiPillDot, aiPillText, aiPillArrow);
  overlay.append(aiTopScan, aiTrailSvg, aiBox, aiRipple, aiTouchDot, aiPtr, aiPill);

  // Invisible IME textarea sink for full keyboard + Chinese/CJK IME composition
  const ime = doc.createElement('textarea');
  ime.setAttribute('autocapitalize', 'off');
  ime.setAttribute('autocomplete', 'off');
  ime.setAttribute('autocorrect', 'off');
  ime.spellcheck = false;
  ime.tabIndex = 0;
  ime.setAttribute('aria-label', isDevice ? '模拟器输入区' : '网页输入区');
  ime.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;opacity:0;padding:0;border:0;margin:0;resize:none;overflow:hidden;pointer-events:none;z-index:-1;';

  viewport.append(canvas, hint, overlay, ime);
  stage.append(viewport);
  root.append(stage);

  if (isDevice) {
    const barWrap = doc.createElement('div');
    barWrap.style.cssText = 'flex:none;height:44px;display:flex;align-items:center;justify-content:center;padding:0 8px 6px;box-sizing:border-box;';
    const pill = doc.createElement('div');
    pill.style.cssText = 'display:inline-flex;align-items:center;gap:2px;height:34px;padding:0 8px;border-radius:999px;background:color-mix(in srgb,var(--vscode-foreground) 7%,var(--vscode-sideBar-background));border:1px solid var(--vscode-widget-border,var(--vscode-panel-border));';
    for (const b of EMU_BUTTONS) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.title = b.tip;
      btn.setAttribute('aria-label', b.tip);
      btn.style.cssText = 'display:inline-grid;place-items:center;width:28px;height:26px;padding:0;border:0;border-radius:999px;background:transparent;color:var(--vscode-icon-foreground,var(--vscode-foreground));cursor:pointer;';
      const svg = doc.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('width', '16');
      svg.setAttribute('height', '16');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', b.fill ? 'currentColor' : 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.8');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      const p = doc.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', b.path);
      svg.append(p);
      btn.append(svg);
      btn.onmouseenter = () => { btn.style.background = 'var(--vscode-toolbar-hoverBackground)'; };
      btn.onmouseleave = () => { btn.style.background = 'transparent'; };
      btn.onclick = e => {
        e.stopPropagation();
        model.noteUserActivity();
        model.sendStream({ type: 'emuAction', action: b.id });
        focusSink();
      };
      pill.append(btn);
      if (b.sep) {
        const sep = doc.createElement('span');
        sep.style.cssText = 'width:1px;height:14px;margin:0 3px;background:var(--vscode-panel-border);opacity:.7;';
        pill.append(sep);
      }
    }
    barWrap.append(pill);
    root.append(barWrap);
  }

  container.append(root);

  let disposed = false, composing = false, decodeSeq = 0, markTimer, fadeTimer, rawRaf = 0, pendingRawFrame = null;
  let frameAspect = isDevice ? 1080 / 2400 : 16 / 10;
  let imgData = null, imgData32 = null;
  let lastCurX = NaN, lastCurY = NaN, paintedMarkRef = null, aiWorking = false;
  const reduceMotion = win.matchMedia('(prefers-reduced-motion: reduce)');
  const cancelAnims = (...nodes) => {
    for (const n of nodes) {
      try { n?.getAnimations?.().forEach(a => a.cancel()); } catch {}
    }
  };
  const motion = (node, frames, duration, extra = {}) => {
    if (!reduceMotion.matches) node.animate?.(frames, { duration, easing: 'cubic-bezier(.2,.75,.25,1)', ...extra });
  };

  function updateViewportRing() {
    if (!isDevice || disposed) return;
    if (aiWorking || activeMark) {
      viewport.style.boxShadow = `0 8px 28px rgba(0,0,0,.32), 0 0 0 2.5px ${accent}, 0 0 18px rgba(50,139,242,.34)`;
    } else if (model.focused) {
      viewport.style.boxShadow = `0 8px 28px rgba(0,0,0,.30), 0 0 0 2px ${accent}`;
    } else {
      viewport.style.boxShadow = '0 8px 28px rgba(0,0,0,.28), 0 0 0 2px color-mix(in srgb,var(--vscode-foreground) 16%,transparent)';
    }
  }

  function focusSink() {
    if (disposed) return;
    try { ime.focus({ preventScroll: true }); } catch {}
  }

  function effectiveDpr() {
    return (win.devicePixelRatio || 1) * (getZoomFactor(win) || 1);
  }

  function layoutViewport() {
    if (disposed) return;
    const sr = stage.getBoundingClientRect();
    surfaceHandle.dpr = effectiveDpr();
    if (isDevice) {
      const availW = Math.max(64, sr.width - 16);
      const availH = Math.max(64, sr.height - 16);
      const z = model.zoomFactor || 1;
      let w = Math.min(availW, availH * frameAspect) * Math.min(1.4, Math.max(0.5, z));
      let h = w / frameAspect;
      if (w > availW) { w = availW; h = w / frameAspect; }
      if (h > availH) { h = availH; w = h * frameAspect; }
      w = Math.max(90, Math.round(w));
      h = Math.max(90, Math.round(h));
      viewport.style.width = `${w}px`;
      viewport.style.height = `${h}px`;
      surfaceHandle.width = w;
      surfaceHandle.height = h;
    } else {
      surfaceHandle.width = Math.max(0, sr.width);
      surfaceHandle.height = Math.max(0, sr.height);
    }
    positionMark(false);
  }

  let activeMark = null;
  function scheduleMarkFade() {
    clearTimeout(markTimer);
    clearTimeout(fadeTimer);
    if (!activeMark || aiWorking) return;
    markTimer = setTimeout(() => {
      if (disposed || aiWorking || !activeMark) return;
      cancelAnims(overlay);
      if (!reduceMotion.matches && overlay.animate) {
        const anim = overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: 'ease-out' });
        fadeTimer = setTimeout(() => {
          anim.cancel();
          overlay.style.opacity = '1';
          activeMark = null;
          positionMark(false);
          updateViewportRing();
        }, 390);
      } else {
        activeMark = null;
        positionMark(false);
        updateViewportRing();
      }
    }, 1550);
  }

  function positionMark(animateNow = false) {
    const vr = viewport.getBoundingClientRect();
    const w = vr.width, h = vr.height;
    if (!activeMark || w < 16 || h < 16) {
      overlay.style.display = 'none';
      overlay.style.opacity = '1';
      return;
    }
    if (animateNow && paintedMarkRef !== activeMark) {
      cancelAnims(overlay, aiTopScan, aiBox, aiBoxScan, aiRipple, aiTouchDot, aiPtr, aiPill, aiPillArrow);
      overlay.style.opacity = '1';
    }
    overlay.style.display = 'block';
    const act = activeMark.action || '';
    aiPillText.textContent = activeMark.caption || '';
    if (activeMark.caption) {
      aiPill.style.display = 'flex';
      if (act === 'scroll') {
        aiPillArrow.textContent = activeMark.up ? '↑' : '↓';
        aiPillArrow.style.display = 'inline';
      } else {
        aiPillArrow.style.display = 'none';
      }
    } else {
      aiPill.style.display = 'none';
    }

    const rect = activeMark.rect;
    const ptNorm = activeMark.point;
    const from = activeMark.from, to = activeMark.to;
    aiTopScan.style.display = 'none';
    aiBoxScan.style.display = 'none';
    aiRipple.style.display = 'none';
    aiTouchDot.style.display = 'none';
    aiTrailSvg.style.display = 'none';

    if (Array.isArray(rect) && rect.length === 4) {
      const [lx, ty, rw, rh] = rect;
      const left = Math.max(3, lx * w - 3), top = Math.max(3, ty * h - 3);
      const right = Math.min(w - 3, (lx + rw) * w + 3), bottom = Math.min(h - 3, (ty + rh) * h + 3);
      const bw = Math.max(14, right - left), bh = Math.max(14, bottom - top);
      aiBox.style.display = 'block';
      Object.assign(aiBox.style, { left: `${Math.round(left)}px`, top: `${Math.round(top)}px`, width: `${Math.round(bw)}px`, height: `${Math.round(bh)}px` });
      const cx = Array.isArray(ptNorm) && ptNorm.length === 2 ? ptNorm[0] * w : (left + right) / 2;
      const cy = Array.isArray(ptNorm) && ptNorm.length === 2 ? ptNorm[1] * h : (top + bottom) / 2;
      const px = Math.max(4, Math.min(w - 18, Math.round(cx)));
      const py = Math.max(4, Math.min(h - 22, Math.round(cy)));
      aiPtr.style.display = 'block';
      aiPtr.style.left = `${px}px`;
      aiPtr.style.top = `${py}px`;
      if (act === 'click') {
        aiTouchDot.style.display = 'block';
        aiTouchDot.style.left = `${Math.round(cx - 6)}px`;
        aiTouchDot.style.top = `${Math.round(cy - 6)}px`;
      }
      if (animateNow && paintedMarkRef !== activeMark) {
        paintedMarkRef = activeMark;
        const dx = Number.isFinite(lastCurX) ? lastCurX - px : 18;
        const dy = Number.isFinite(lastCurY) ? lastCurY - py : 20;
        motion(aiPtr, [{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }], 230);
        motion(aiBox, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'scale(1)' }], 210);
        if (act === 'click') {
          aiRipple.style.display = 'block';
          aiRipple.style.left = `${Math.round(cx - 19)}px`;
          aiRipple.style.top = `${Math.round(cy - 19)}px`;
          motion(aiPtr, [{ scale: '1' }, { scale: '.75' }, { scale: '1' }], 220, { delay: 140 });
          motion(aiTouchDot, [{ transform: 'scale(.4)', opacity: 0.5 }, { transform: 'scale(1)', opacity: 1 }], 200);
          motion(aiRipple, [{ transform: 'scale(.25)', opacity: 0.95 }, { transform: 'scale(1.65)', opacity: 0 }], 560, { delay: 120, iterations: 2 });
        } else if (act === 'fill' || act === 'read' || act === 'open_url') {
          aiBoxScan.style.display = 'block';
          motion(aiBoxScan, [{ transform: 'translateX(-100%)' }, { transform: 'translateX(250%)' }], 620, { iterations: 3 });
        }
        motion(aiPill, [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }], 175);
      }
      lastCurX = px; lastCurY = py;
      const pillW = aiPill.offsetWidth || 136, pillH = aiPill.offsetHeight || 26;
      const pillY = top > pillH + 12 ? top - pillH - 8 : bottom + 10;
      aiPill.style.left = `${Math.max(6, Math.min(w - pillW - 6, cx - pillW / 2))}px`;
      aiPill.style.top = `${Math.max(6, Math.min(h - pillH - 6, pillY))}px`;
    } else if (Array.isArray(from) && Array.isArray(to)) {
      aiBox.style.display = 'none';
      const sx = from[0] * w, sy = from[1] * h, ex = to[0] * w, ey = to[1] * h;
      aiTrailSvg.style.display = 'block';
      aiTrailLine.setAttribute('x1', String(Math.round(sx)));
      aiTrailLine.setAttribute('y1', String(Math.round(sy)));
      aiTrailLine.setAttribute('x2', String(Math.round(ex)));
      aiTrailLine.setAttribute('y2', String(Math.round(ey)));
      aiTrailHead.setAttribute('cx', String(Math.round(ex)));
      aiTrailHead.setAttribute('cy', String(Math.round(ey)));
      aiPtr.style.display = 'block';
      aiPtr.style.left = `${Math.round(ex)}px`;
      aiPtr.style.top = `${Math.round(ey)}px`;
      if (animateNow && paintedMarkRef !== activeMark) {
        paintedMarkRef = activeMark;
        motion(aiPtr, [{ transform: `translate(${sx - ex}px,${sy - ey}px)` }, { transform: 'translate(0,0)' }], 380);
        if (aiPillArrow.style.display !== 'none') {
          motion(aiPillArrow, [{ transform: 'translateY(0)' }, { transform: `translateY(${activeMark.up ? -4 : 4}px)` }, { transform: 'translateY(0)' }], 420, { iterations: 3 });
        }
        motion(aiPill, [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }], 175);
      }
      lastCurX = ex; lastCurY = ey;
      const pillW = aiPill.offsetWidth || 136;
      aiPill.style.left = `${Math.max(8, Math.round((w - pillW) / 2))}px`;
      aiPill.style.top = '12px';
    } else {
      aiBox.style.display = 'none';
      aiPtr.style.display = 'none';
      aiTopScan.style.display = 'block';
      const pillW = aiPill.offsetWidth || 136;
      aiPill.style.left = `${Math.max(8, Math.round((w - pillW) / 2))}px`;
      aiPill.style.top = '12px';
      if (animateNow && paintedMarkRef !== activeMark) {
        paintedMarkRef = activeMark;
        motion(aiTopScan, [{ transform: 'translateX(-100%)' }, { transform: 'translateX(240%)' }], 760, { iterations: 3 });
        motion(aiPill, [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }], 175);
      }
    }
  }

  function flushRawFrame() {
    rawRaf = 0;
    const frame = pendingRawFrame;
    pendingRawFrame = null;
    if (disposed || !frame || !ctx) return;
    const { width, height } = frame;
    if (width <= 0 || height <= 0) return;
    const aspect = width / height;
    if (isDevice && Math.abs(aspect - frameAspect) > 0.01) {
      frameAspect = aspect;
      layoutViewport();
    }
    if (canvas.width !== width || canvas.height !== height || !imgData) {
      canvas.width = width;
      canvas.height = height;
      imgData = ctx.createImageData(width, height);
      imgData32 = new Uint32Array(imgData.data.buffer);
      imgData32.fill(0xff000000);
    }
    if (frame.kind === 3) {
      imgData.data.set(frame.rgba);
    } else {
      const rgb = frame.rgb, dst32 = imgData32;
      for (let s = 0, p = 0, count = width * height; p < count; s += 3, p++) {
        dst32[p] = 0xff000000 | (rgb[s + 2] << 16) | (rgb[s + 1] << 8) | rgb[s];
      }
    }
    ctx.putImageData(imgData, 0, 0);
    if (hint.style.display !== 'none') hint.style.display = 'none';
  }

  const surfaceHandle = {
    width: 0,
    height: 0,
    dpr: effectiveDpr(),
    focus: focusSink,
    captureJpegBlob(quality) {
      if (!canvas.width || !canvas.height || typeof canvas.toBlob !== 'function') return Promise.resolve(null);
      const q = Math.max(0.25, Math.min(0.92, (Number(quality) || 65) / 100));
      return new Promise(resolve => {
        try { canvas.toBlob(blob => resolve(blob || null), 'image/jpeg', q); }
        catch { resolve(null); }
      });
    },
    onCursor(cur) {
      if (!isDevice && !disposed) viewport.style.cursor = cur || 'default';
    },
    onWorking(working) {
      if (disposed) return;
      aiWorking = Boolean(working);
      updateViewportRing();
      scheduleMarkFade();
    },
    onMark(mark) {
      if (disposed) return;
      clearTimeout(markTimer);
      clearTimeout(fadeTimer);
      activeMark = mark || null;
      positionMark(true);
      updateViewportRing();
      scheduleMarkFade();
    },
    onFrame(frame) {
      if (disposed || !frame) return;
      if (frame.kind === 2 || frame.kind === 3) {
        pendingRawFrame = frame;
        if (!rawRaf) rawRaf = win.requestAnimationFrame(flushRawFrame);
        return;
      }
      const seq = ++decodeSeq;
      const mime = frame.bytes[0] === 0x89 ? 'image/png' : 'image/jpeg';
      const blob = new Blob([frame.bytes], { type: mime });
      if (typeof win.createImageBitmap === 'function') {
        win.createImageBitmap(blob).then(bmp => {
          if (disposed || seq !== decodeSeq) { bmp.close(); return; }
          if (isDevice && bmp.width > 0 && bmp.height > 0) {
            const aspect = bmp.width / bmp.height;
            if (Math.abs(aspect - frameAspect) > 0.01) { frameAspect = aspect; layoutViewport(); }
          }
          if (canvas.width !== bmp.width) canvas.width = bmp.width;
          if (canvas.height !== bmp.height) canvas.height = bmp.height;
          ctx?.drawImage(bmp, 0, 0);
          bmp.close();
          if (hint.style.display !== 'none') hint.style.display = 'none';
        }).catch(() => {});
      }
    }
  };

  function mapMouse(e) {
    const r = viewport.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    const cx = e.clientX - r.left, cy = e.clientY - r.top;
    if (isDevice) {
      return {
        normalized: true,
        u: Math.max(0, Math.min(1, cx / r.width)),
        v: Math.max(0, Math.min(1, cy / r.height))
      };
    }
    const z = model.zoomFactor || 1;
    return {
      x: Math.max(0, Math.round(cx / z)),
      y: Math.max(0, Math.round(cy / z))
    };
  }

  const buttonName = b => b === 2 ? 'right' : b === 1 ? 'middle' : b === 0 ? 'left' : 'none';

  stage.addEventListener('pointerdown', e => {
    if (e.target === stage) {
      e.preventDefault();
      focusSink();
    }
  });

  viewport.addEventListener('pointerdown', e => {
    if (e.button > 2) return;
    e.preventDefault();
    focusSink();
    try { viewport.setPointerCapture(e.pointerId); } catch {}
    ime.style.left = `${Math.max(0, e.offsetX)}px`;
    ime.style.top = `${Math.max(0, e.offsetY)}px`;
    const pt = mapMouse(e);
    if (!pt) return;
    model.noteUserActivity();
    model.sendStream({
      type: 'mouse',
      eventType: 'mousePressed',
      ...pt,
      button: buttonName(e.button),
      buttons: e.buttons || 1,
      clickCount: Math.min(3, Math.max(1, e.detail || 1)),
      modifiers: modifiersMask(e)
    });
  });

  viewport.addEventListener('pointermove', e => {
    const pt = mapMouse(e);
    if (!pt) return;
    if (isDevice && !(e.buttons & 1)) return;
    model.sendStream({
      type: 'mouse',
      eventType: 'mouseMoved',
      ...pt,
      button: e.buttons & 1 ? 'left' : e.buttons & 2 ? 'right' : 'none',
      buttons: e.buttons || 0,
      modifiers: modifiersMask(e)
    });
  });

  const releasePointer = e => {
    try { if (viewport.hasPointerCapture(e.pointerId)) viewport.releasePointerCapture(e.pointerId); } catch {}
    const pt = mapMouse(e);
    if (!pt) return;
    model.sendStream({
      type: 'mouse',
      eventType: 'mouseReleased',
      ...pt,
      button: buttonName(e.button),
      buttons: e.buttons || 0,
      clickCount: Math.min(3, Math.max(1, e.detail || 1)),
      modifiers: modifiersMask(e)
    });
  };
  viewport.addEventListener('pointerup', releasePointer);
  viewport.addEventListener('pointercancel', releasePointer);
  viewport.addEventListener('contextmenu', e => e.preventDefault());

  viewport.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      if (e.deltaY < 0) void model.zoomIn();
      else if (e.deltaY > 0) void model.zoomOut();
      return;
    }
    const pt = mapMouse(e);
    if (!pt) return;
    model.noteUserActivity();
    model.sendStream({
      type: 'mouse',
      eventType: 'mouseWheel',
      ...pt,
      buttons: e.buttons || 0,
      modifiers: modifiersMask(e),
      deltaX: Math.round(e.deltaX),
      deltaY: Math.round(e.deltaY)
    });
  }, { passive: false });

  ime.addEventListener('focus', () => { model.setFocused(true); updateViewportRing(); });
  ime.addEventListener('blur', () => { model.setFocused(false); updateViewportRing(); });

  ime.addEventListener('compositionstart', () => { composing = true; });
  ime.addEventListener('compositionupdate', e => {
    composing = true;
    model.noteUserActivity();
    model.sendStream({ type: 'ime', phase: 'update', text: e.data || '' });
  });
  ime.addEventListener('compositionend', e => {
    composing = false;
    const committed = e.data || ime.value || '';
    ime.value = '';
    if (committed) {
      model.noteUserActivity();
      model.sendStream({ type: 'ime', phase: 'commit', text: committed });
    }
  });

  ime.addEventListener('keydown', e => {
    if (composing || e.isComposing || e.keyCode === 229) return;
    const ctrlOrCmd = e.ctrlKey || e.metaKey;
    const lower = (e.key || '').toLowerCase();
    if (ctrlOrCmd && !e.altKey) {
      if (lower === 'v') return; // let native paste event fire cleanly
      if (lower === 'c') {
        e.preventDefault(); e.stopPropagation();
        model.sendStream({ type: 'copy' });
        return;
      }
      if (lower === 'x') {
        e.preventDefault(); e.stopPropagation();
        model.sendStream({ type: 'cut' });
        return;
      }
      if (lower === 'a') {
        e.preventDefault(); e.stopPropagation();
        model.sendStream({ type: 'key', eventType: 'rawKeyDown', key: 'a', code: 'KeyA', modifiers: modifiersMask(e), commands: ['selectAll'] });
        model.sendStream({ type: 'key', eventType: 'keyUp', key: 'a', code: 'KeyA', modifiers: modifiersMask(e) });
        return;
      }
      if (lower === 'z' || lower === 'y') {
        e.preventDefault(); e.stopPropagation();
        const cmd = lower === 'y' || e.shiftKey ? 'redo' : 'undo';
        model.sendStream({ type: 'key', eventType: 'rawKeyDown', key: e.key, code: e.code, modifiers: modifiersMask(e), commands: [cmd] });
        model.sendStream({ type: 'key', eventType: 'keyUp', key: e.key, code: e.code, modifiers: modifiersMask(e) });
        return;
      }
      if (lower === '=' || lower === '+') { e.preventDefault(); void model.zoomIn(); return; }
      if (lower === '-') { e.preventDefault(); void model.zoomOut(); return; }
      if (lower === '0') { e.preventDefault(); void model.resetZoom(); return; }
      if (lower === 'r') { e.preventDefault(); void model.reload(e.shiftKey); return; }
    }
    e.preventDefault();
    e.stopPropagation();
    ime.value = '';
    model.noteUserActivity();
    const text = e.key && e.key.length === 1 && !ctrlOrCmd && !e.altKey ? e.key : '';
    model.sendStream({
      type: 'key',
      eventType: 'rawKeyDown',
      key: e.key,
      code: e.code,
      text,
      modifiers: modifiersMask(e)
    });
  });

  ime.addEventListener('keyup', e => {
    if (composing || e.isComposing) return;
    model.sendStream({
      type: 'key',
      eventType: 'keyUp',
      key: e.key,
      code: e.code,
      modifiers: modifiersMask(e)
    });
  });

  ime.addEventListener('paste', e => {
    const clip = e.clipboardData?.getData('text/plain');
    ime.value = '';
    if (!clip) return;
    e.preventDefault();
    e.stopPropagation();
    model.noteUserActivity();
    model.sendStream({ type: 'paste', text: clip });
  });

  let resizeRaf = 0;
  const ro = new win.ResizeObserver(() => {
    if (resizeRaf || disposed) return;
    resizeRaf = win.requestAnimationFrame(() => {
      resizeRaf = 0;
      layoutViewport();
      model._pushSurfaceLayout();
    });
  });
  ro.observe(stage);
  const zoomSub = model.onDidChangeZoom(() => layoutViewport());
  layoutViewport();
  const unregister = model.registerSurface(surfaceHandle);

  return {
    focus: focusSink,
    dispose() {
      if (disposed) return;
      disposed = true;
      win.cancelAnimationFrame(resizeRaf);
      win.cancelAnimationFrame(rawRaf);
      clearTimeout(markTimer);
      clearTimeout(fadeTimer);
      ro.disconnect();
      zoomSub.dispose();
      unregister();
      root.remove();
    }
  };
}
