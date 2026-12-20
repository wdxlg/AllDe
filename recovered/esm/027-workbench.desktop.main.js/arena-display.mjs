import { CommandsRegistry, ICommandService } from './module-0087.mjs';
import { URI } from './module-0032.mjs';
import { IEditorService } from './module-0934.mjs';
import { IBrowserViewWorkbenchService } from './module-1243.mjs';
import { IAgentNetworkFilterService } from './module-1241.mjs';
import { IViewsService } from './module-1246.mjs';
import { companionViewId, registerCompanionPage } from './allde-companion.mjs';
import { ArenaBrowserViewModel } from './arena-live-view.mjs';

const projections = new Map();

function projection(chat, id, title, url, accessor) {
  const views = accessor.get(IBrowserViewWorkbenchService);
  const editors = accessor.get(IEditorService);
  const filter = accessor.get(IAgentNetworkFilterService);
  const viewsService = accessor.get(IViewsService);
  const commandService = accessor.get(ICommandService);

  const isDevice = title.startsWith('模拟器 · ');
  const deviceName = isDevice ? title.slice('模拟器 · '.length).trim() : '';
  let source, closed = false, explicitClose = false, finish, timeout, lastPull = 0, idleMinutes = 10;

  const resetIdle = () => {
    if (closed) return;
    clearTimeout(timeout);
    timeout = setTimeout(() => close(true), idleMinutes * 60000);
  };

  const model = new ArenaBrowserViewModel({
    id,
    title,
    url: url || (isDevice ? `emulator://${deviceName || 'device'}` : ''),
    isDevice,
    deviceName,
    filter,
    onTouchIdle: resetIdle,
    onUserClose: () => close(true)
  });

  const input = views._getOrCreateLazy({
    id,
    url: model.url,
    title
  }, model);
  input.arenaDevice = isDevice;

  // When the user closes only the Editor tab while Companion is visible, keep
  // the session alive so live rendering seamlessly returns to Companion.
  const vetoSub = input.onBeforeDispose(({ veto }) => {
    if (!explicitClose && !closed && viewsService.isViewVisible(companionViewId)) {
      veto();
    }
  });
  const disposeSub = input.onWillDispose(() => {
    if (!closed) close(true);
  });

  const io = {
    editors,
    valid: () => !closed,
    frame: async () => {
      lastPull = Date.now();
      if (model.hasLiveFrame) {
        const blob = await model.captureThumbnailBlob?.(62);
        if (blob) return blob;
        const buf = await model.captureScreenshot({ quality: 62 });
        if (buf?.byteLength) return new Blob([buf.buffer], { type: 'image/jpeg' });
      }
      return source;
    },
    reveal: () => editors.openEditor(input, { pinned: true, revealIfOpened: true }),
    touch: resetIdle,
    idleMinutes: () => idleMinutes
  };

  const view = registerCompanionPage(chat, input, () => close(true), io);
  resetIdle();

  function close(notifyBackend = false) {
    if (closed) return;
    closed = true;
    explicitClose = true;
    clearTimeout(timeout);
    projections.delete(id);
    source = undefined;
    vetoSub.dispose();
    disposeSub.dispose();
    finish?.();
    view.dispose();
    if (!notifyBackend) model.closeFromBackend();
    try { input.dispose(true); } catch {}
    if (notifyBackend && commandService) {
      void commandService.executeCommand('_allde.arenaInteract', id, { type: 'close' }).catch(() => {});
    }
  }

  return {
    chat,
    close: () => close(false),
    update(data) {
      if (data.probe) return Date.now() - lastPull < 4500 || model.visible ? 'active' : 'idle';
      if (Number.isInteger(data.idleMinutes) && data.idleMinutes >= 1 && data.idleMinutes <= 1440) {
        idleMinutes = data.idleMinutes;
        view.updateIdleHint?.();
      }
      if (!data.passive) {
        resetIdle();
        if ((data.create || data.action) && !editors.visibleEditors.includes(input) && !viewsService.isViewVisible(companionViewId)) {
          void viewsService.openView(companionViewId, false).catch(() => {});
        }
      }
      if (typeof data.streamUrl === 'string' && data.streamUrl) {
        model.connectStream(data.streamUrl);
      }
      model.applyMeta({
        url: typeof data.pageUrl === 'string' && data.pageUrl ? data.pageUrl : undefined,
        title: typeof data.title === 'string' && data.title ? data.title.slice(0, 180) : undefined,
        canGoBack: typeof data.canGoBack === 'boolean' ? data.canGoBack : undefined,
        canGoForward: typeof data.canGoForward === 'boolean' ? data.canGoForward : undefined,
        loading: typeof data.loading === 'boolean' ? data.loading : undefined
      });
      if (data.create || data.caption !== undefined) {
        finish?.();
        const cap = view.describe(data.caption || '', data.operator);
        finish = view.start(cap, data.turn, data.action);
        model.setAiWorking?.(Boolean(cap || data.action));
        if (data.facts) {
          const baseCap = view.describe(data.indicateCaption || data.caption || '', data.operator);
          view.indicate(baseCap, data.facts, data.action);
          model.indicateAction(baseCap, data.facts, data.action);
        }
      } else if (data.facts && data.indicateCaption) {
        const cap = view.describe(data.indicateCaption, data.operator);
        model.setAiWorking?.(true);
        view.indicate(cap, data.facts, data.action);
        model.indicateAction(cap, data.facts, data.action);
      }
      if (data.jpeg) {
        if (typeof data.jpeg !== 'string' || data.jpeg.length > 16000000 || !/^(?:\/9j\/|iVBORw0KGgo)/.test(data.jpeg)) {
          throw Error('画面格式不支持');
        }
        if (!model.hasLiveFrame) {
          source = data.jpeg.startsWith('/') ? data.jpeg : new Blob([Uint8Array.from(atob(data.jpeg), c => c.charCodeAt(0))], { type: 'image/png' });
          model.applyBase64Frame(data.jpeg);
        }
        view.refresh?.();
      }
      if (data.done) {
        model.setAiWorking?.(false);
        finish?.();
        finish = undefined;
      }
      return true;
    }
  };
}

CommandsRegistry.registerCommand('_allde.arenaDisplay', (accessor, chat, id, data) => {
  if (typeof chat !== 'string' || !chat || !/^arena-[0-9a-f-]{36}$/.test(id)) return false;
  let p = projections.get(id);
  if (p && p.chat !== chat) return false;
  if (data?.close) { p?.close(); return true; }
  const filter = accessor.get(IAgentNetworkFilterService);
  if (data?.url && !filter.isUriAllowed(URI.parse(data.url))) throw Error('当前工作区不允许访问该网址');
  if (data?.checkUrl) return true;
  if (!accessor.get(IBrowserViewWorkbenchService).isSharingAvailable) { p?.close(); return false; }
  if (!p && data?.create) {
    if (projections.size >= 16) throw Error('可视会话已满，请先释放页面');
    p = projection(chat, id, String(data.title).slice(0, 100), typeof data.pageUrl === 'string' ? data.pageUrl : '', accessor);
    projections.set(id, p);
  }
  return p?.update(data) ?? false;
});
