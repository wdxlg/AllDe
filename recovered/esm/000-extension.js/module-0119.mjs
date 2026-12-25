// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: extensions/allde/src/bridge-mcp-transport.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";
import { BridgeSessionRegistry } from "./module-0137.mjs";
import { BridgeRejoin, claimToolCalls, fallbackHandshakeOf, handshakeOf, routeScope } from './bridge-rejoin.mjs';
import { bridgeManagedCommandOwnerId } from "./module-0138.mjs";
import { createBridgeHttpRoutes, handleBridgeHttpRequest, writeBridgeJsonError, writeBridgeJsonRpcError } from "./module-0132.mjs";
import { ocSlimToolList } from './oc-tool-slim.mjs';
import { DELETED_LEGACY_TOOLS, EXTERNAL_HIDDEN_TOOLS } from './automation-store.mjs';
import { BRIDGE_SERVER_INSTRUCTIONS, BRIDGE_TOOL_DEFINITIONS, MAX_REQUEST_BYTES, MAX_SESSIONS, SESSION_EVENT_STORE_LIMIT, SESSION_IDLE_TIMEOUT_MS, SESSION_KEEPALIVE_INTERVAL_MS, SESSION_PRUNE_INTERVAL_MS, SESSION_RETRY_INTERVAL_MS } from "./module-0140.mjs";
import { isInitializeRequest2 } from "./module-0122.mjs";
import { handleModernPost, isModernRequest } from "./module-0129.mjs";
import { JsonRpcRequestIdRegistry, requestIdsOfRequest } from "./module-0136.mjs";
import { BoundedInMemoryEventStore } from "./module-0131.mjs";
import { NodeStreamableHTTPServerTransport } from "./module-0127.mjs";
import { ALLDE_BEHAVIOR_VERSION } from "./module-0134.mjs";
import { Server } from "./module-0121.mjs";
import { CUSTOM_TOOL_OUTPUT_SCHEMA } from "./module-0029.mjs";
// Multica-inspired ops layer (design borrowed from multica-ai/multica, code self-implemented): wraps every
// tools/call (task-card sync, run records, steer, …) and adds the allde_ops tool. See docs/multica-borrow.md.
import { multicaRuntime } from "./multica/hooks.mjs";
// duty-watch-20261210: early return with call_id + wait_result, watch keep-alive responses, per-client auto-degrade.
import { BridgeLongCallRegistry, LONG_CALL_TOOL_NAME, isWaitLikeTool, isUpdateNonBlockingTool, longCallToolDefinition, startWatchResponse, watchRequestOf } from "./bridge-long-call.mjs";
// workbench-control: 让外部 AI 通过 MCP 直接操控工作台（命令/布局/标签/设置/终端），不必屏幕控制。
import { WORKBENCH_CONTROL_TOOL_NAME, workbenchControlToolDefinition, workbenchControlEnabled, callWorkbenchControl } from "./workbench-control.mjs";
import {
  GEMINI_GATEWAY_CAP_MS,
  clampBridgeWaitArgs,
  describeLazyBridgeTools,
  filterLazyBridgeTools,
  hideLegacyMcpTools,
  isShortDeadlineClient,
  searchLazyBridgeTools
} from "./bridge-lazy-tools.mjs";


// extensions/allde/src/bridge-mcp-transport.ts
init_define_ALLDE_BUILD_INFO();

var import_node_crypto19 = require("node:crypto");

var import_node_http4 = require("node:http");
var import_node_path19 = require("node:path");

var { AsyncLocalStorage: BridgeRequestAsyncStorage } = require("node:async_hooks");
var bridgeRequestContext = new BridgeRequestAsyncStorage();
function extractDutyHeader(headers, key) {
  const raw = headers?.[key];
  const val = Array.isArray(raw) ? raw[0] : raw;
  return typeof val === "string" && val.trim() ? val.trim().slice(0, 128) : void 0;
}


// extensions/allde/src/bridge-mcp-transport.ts
function bridgeMethodOf(body) {
  const list = Array.isArray(body) ? body : [body];
  return list.map((message2) => {
    if (!message2 || typeof message2 !== "object") return "(non-object)";
    const method = message2.method;
    return typeof method === "string" ? method : "(no method)";
  }).join(",");
}

var BridgeMcpTransport = class {
  constructor(deps) {
    this.deps = deps;
    const rejoinFile = deps.storageDir ? import_node_path19.join(deps.storageDir, "bridge-rejoin-receipts.json") : "";
    this.rejoin = new BridgeRejoin(() => this.now(), owner => this.releaseDisconnectedOwner(owner), rejoinFile);
    deps.log("[bridge] session continuity: bounded-retention-v1 (capacity bounded; explicit close/shutdown still apply)");
    this.sessions = new BridgeSessionRegistry({
      closeSession: (session) => {
        try {
          void session.transport.close();
        } catch {
        }
        try {
          void session.server.close();
        } catch {
        }
      },
      onSessionDestroyed: (sessionId, _session, reason) => {
        const commandOwnerId = _session.owner || bridgeManagedCommandOwnerId(sessionId);
        if (this.deleteInFlightSessionIds.has(sessionId) || !this.rejoin.remember(_session, reason)) this.releaseDisconnectedOwner(commandOwnerId);
        this.revision_ += 1;
        this.deps.log(`[bridge] session destroyed: ${sessionId} reason=${reason}`);
      }
    });
    this.longCalls = new BridgeLongCallRegistry({ config: () => this.deps.longCall?.(), now: () => this.now(), log: (m) => { try { this.deps.log(m); } catch {} } });
  }
  deps;
  sessions;
  httpServer;
  localPort;
  sessionPruneTimer;
  activeRequests = 0;
  // HTTP lifetime is not execution lifetime: a call_id can outlive the POST.
  executingForUpdate = 0;
  hasUpdateWork() {
    if (this.executingForUpdate) return true;
    for (const rec of this.longCalls.calls.values()) {
      if (rec.waitLike || rec.updateNonBlocking) continue;
      if (!rec.done) return true;
    }
    return false;
  }
  revision_ = 0;
  connectionEpoch = (0, import_node_crypto19.randomUUID)();
  modernConnections = new Map();
  presenceLeaseMs = 120000;
  /**
   * DELETE can cause the SDK to emit both onsessionclosed and onclose. Retain
   * the request context only while its handler is in flight so either callback
   * preserves the client-requested reason without mislabeling other closes.
   */
  deleteInFlightSessionIds = /* @__PURE__ */ new Set();
  lifecycle = "idle";
  startInFlight;
  closeInFlight;
  startOptions;
  /** Transport-side revision; the facade adds this to its own for getStatus(). */
  get revision() {
    return this.revision_;
  }
  snapshot() {
    let lastSessionActivityAt;
    for (const session of this.sessions.values()) {
      lastSessionActivityAt = Math.max(lastSessionActivityAt ?? 0, session.lastActivity);
    }
    return {
      localPort: this.localPort,
      activeRequests: this.activeRequests,
      connected: this.currentConnections().length > 0,
      revision: this.revision_,
      sessions: this.sessions.size,
      lastSessionActivityAt
    };
  }
  /** Internal (non-snapshot) predicate for facade lifecycle/tunnel-recovery reads. */
  isListening() {
    return this.lifecycle === "listening";
  }
  now() {
    return this.deps.now ? this.deps.now() : Date.now();
  }
  // ---- Lifecycle (segmented; never a single reordering stop()) --------------
  /**
   * Start the local HTTP/MCP listener. Idempotent and concurrency-safe: a second
   * call while `starting` reuses the in-flight promise (only one listen), a call
   * while `listening` resolves immediately, and a call while `closing` waits for
   * the close to finish before starting fresh.
   */
  async start(options) {
    if (this.lifecycle === "listening") return;
    if (this.lifecycle === "starting" && this.startInFlight) return this.startInFlight;
    if (this.lifecycle === "closing" && this.closeInFlight) {
      await this.closeInFlight;
      return this.start(options);
    }
    this.lifecycle = "starting";
    const startOptions = { ...options };
    this.startOptions = startOptions;
    const run = (async () => {
      try {
        await this.startHttpServer(startOptions);
        this.lifecycle = "listening";
      } catch (error2) {
        const server = this.httpServer;
        this.httpServer = void 0;
        if (server) {
          await new Promise((resolve) => server.close(() => resolve()));
        }
        if (this.sessionPruneTimer) {
          this.sessionPruneTimer.clear();
          this.sessionPruneTimer = void 0;
        }
        this.localPort = void 0;
        this.startOptions = void 0;
        this.lifecycle = "idle";
        throw error2;
      }
    })();
    this.startInFlight = run;
    try {
      await run;
    } finally {
      this.startInFlight = void 0;
    }
  }
  /**
   * First stop segment: stop pruning and destroy all sessions. Intentionally
   * does NOT zero `activeRequests` — that happens in closeListener(), preserving
   * the original ordering (sessions/prune → tunnel kill → activeRequests/listener).
   */
  destroySessionsAndStopPruning() {
    if (this.sessionPruneTimer) {
      this.sessionPruneTimer.clear();
      this.sessionPruneTimer = void 0;
    }
    this.sessions.destroyAll("bridge-shutdown");
    this.rejoin.shutdown();
    this.modernConnections.clear();
  }
  /**
   * Third stop segment: zero active requests, close the listener and clear the
   * local port. Idempotent and concurrency-safe. If a start is still in flight,
   * wait for it to settle first — swallowing any startup error so cleanup still
   * completes — then close.
   */
  async closeListener() {
    if (this.lifecycle === "closing" && this.closeInFlight) return this.closeInFlight;
    if (this.lifecycle === "starting" && this.startInFlight) {
      try {
        await this.startInFlight;
      } catch {
      }
      return this.closeListener();
    }
    if (this.lifecycle === "idle") {
      this.activeRequests = 0;
      this.localPort = void 0;
      this.startOptions = void 0;
      return;
    }
    this.lifecycle = "closing";
    const run = (async () => {
      this.activeRequests = 0;
      const server = this.httpServer;
      this.httpServer = void 0;
      if (server) {
        /* bridge-stop-fix: server.close() 会一直等长连接（SSE 流、隧道的 keep-alive）自己断开——关闭 Bridge 就卡住。
           主动断开所有连接，最多再等 3 秒。 */
        const closed = new Promise((resolve) => server.close(() => resolve()));
        try { server.closeIdleConnections?.(); server.closeAllConnections?.(); } catch {}
        await Promise.race([closed, new Promise((resolve) => { const t = setTimeout(resolve, 3e3); t.unref?.(); })]);
      }
      this.localPort = void 0;
      this.startOptions = void 0;
    })();
    this.closeInFlight = run;
    try {
      await run;
    } finally {
      this.lifecycle = "idle";
      this.closeInFlight = void 0;
    }
  }
  // ---- HTTP listener -------------------------------------------------------
  async startHttpServer(options) {
    this.connectionEpoch = (0, import_node_crypto19.randomUUID)();
    this.modernConnections.clear();
    const routes = createBridgeHttpRoutes(options.routeToken);
    const handler = (request, response) => {
      let activeRoutes = routes;
      {
        const m = typeof request.url === "string" ? /^\/(mcp|healthz)\/([^/?#]+)([\s\S]*)$/.exec(request.url) : null;
        if (m) {
          const token = m[2];
          try {
            request.ocTunnel = globalThis.__ocBridgeTunnelForHost?.(request.headers?.host) ?? globalThis.__ocBridgeTunnelForToken?.(token);
          } catch {}
          const ocExtra = globalThis.__ocBridgeExtraRoutes;
          const allowed = this.deps.isActiveRouteToken
            ? this.deps.isActiveRouteToken(token, m[1])
            : (token === options.routeToken || Boolean(ocExtra && ocExtra.size && ocExtra.has(token)));
          if (allowed) {
            activeRoutes = token === options.routeToken ? routes : createBridgeHttpRoutes(token);
          } else if (this.deps.isActiveRouteToken) {
            activeRoutes = { endpointPath: "", healthPath: "" };
          }
        }
      }
      if (globalThis.__ocTestStation?.handle(request, response)) return; // hark-test-station-20261212: /lab/<令牌>/ 测试站，未启用时不接管
      if (globalThis.__ocWebRemote?.handle(request, response)) return; // AllDe web-remote-20261122: /web/ 网页端，未启用时不接管
      void handleBridgeHttpRequest(
        {
          routes: activeRoutes,
          maxRequestBytes: MAX_REQUEST_BYTES,
          // Keep the optional Streamable HTTP GET/SSE channel available for every
          // provider. Some remote MCP clients open it immediately after initialize;
          // rejecting it only for Quick Tunnel made otherwise healthy servers look
          // disconnected even though POST JSON responses were working.
          standaloneGetEnabled: true
        },
        {
          getSessionCount: () => this.sessions.size,
          handlePost: (incoming, outgoing, body, sessionId) => this.handlePost(incoming, outgoing, body, sessionId),
          handleGet: (incoming, outgoing, sessionId) => this.handleGet(incoming, outgoing, sessionId),
          handleDelete: (incoming, outgoing, sessionId) => this.handleDelete(incoming, outgoing, sessionId)
        },
        request,
        response
      ).catch((error2) => {
        const message2 = error2 instanceof Error ? error2.message : String(error2);
        this.deps.log(`[bridge] HTTP error: ${message2}`);
        this.deps.log(`[bridge] HTTP error STACK: ${error2 instanceof Error ? error2.stack : "n/a"}`);
        writeBridgeJsonError(response, 500, message2);
      });
    };
    const server = this.deps.createHttpServer ? this.deps.createHttpServer(handler) : (0, import_node_http4.createServer)(handler);
    this.httpServer = server;
    // web-ui-parity-20261125：网页端（桌面同款 web-shim）经同一隧道走 WebSocket；未启用 / 不归网页端的升级请求照旧关掉
    server.on("upgrade", (request, socket, head) => { try { if (globalThis.__ocWebRemote?.upgrade?.(request, socket, head)) return; } catch {} socket.destroy(); });
    server.keepAliveTimeout = 75e3; server.headersTimeout = 76e3; // AllDe: Tailscale Funnel/Cloudflare reuse idle upstream connections longer than Node default 5s; a socket closed mid-reuse shows as intermittent 502 Bad Gateway
    await new Promise((resolve, reject) => {
      const onError = (error2) => {
        server.off("listening", onListening);
        if (options.provider === "cloudflare-named" && error2.code === "EADDRINUSE") {
          reject(new Error(`Cloudflare Named Tunnel local port ${options.namedTunnelLocalPort} is already in use. Choose another port and update the Cloudflare published application Service URL.`));
          return;
        }
        reject(error2);
      };
      const onListening = () => {
        server.off("error", onError);
        resolve();
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(options.provider === "cloudflare-named" ? options.namedTunnelLocalPort : 0, "127.0.0.1");
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Bridge local HTTP server did not expose a TCP port.");
    this.localPort = address.port;
    this.sessionPruneTimer = this.deps.createTimer ? this.deps.createTimer(() => this.pruneSessions(), SESSION_PRUNE_INTERVAL_MS) : createUnrefInterval(() => this.pruneSessions(), SESSION_PRUNE_INTERVAL_MS);
  }
  // ---- Request handlers ----------------------------------------------------
  commandOwner(scope, binding) {
    // Each MCP dialogue keeps its own owner; one assistant source link may carry several parallel dialogues.
    if (!binding?.bindingId) return bridgeManagedCommandOwnerId(scope);
    const sourceTag = ":assistant-source:" + binding.bindingId;
    return bridgeManagedCommandOwnerId(String(scope || "").includes(sourceTag) ? scope : scope + sourceTag);
  }
  releaseDisconnectedOwner(owner) {
    if (!this.hasOwnerPeer(owner)) {
      this.deps.endRemoteConversation(owner);
      this.deps.releaseCommandOwner(owner);
    }
  }
  hasOwnerPeer(owner) {
    if (this.sessions.values().some(session => session.owner === owner && session.confirmed && !session.superseded)) return true;
    const peer = this.modernConnections.get(owner);
    return !!peer && (peer.activeRequests > 0 || this.now() - peer.lastSeen <= this.presenceLeaseMs);
  }
  noteModern(owner, binding, delta = 0) {
    const at = this.now(), previous = this.modernConnections.get(owner);
    this.modernConnections.set(owner, { owner, sourceBindingId: binding?.bindingId || null, confirmedAt: previous?.confirmedAt || at, lastSeen: at, activeRequests: Math.max(0, (previous?.activeRequests || 0) + delta) });
    for (const [key, peer] of this.modernConnections) if (!peer.activeRequests && at - peer.lastSeen > this.presenceLeaseMs) this.modernConnections.delete(key);
    if(this.modernConnections.size>256){const oldest=[...this.modernConnections].filter(([,peer])=>!peer.activeRequests).sort((a,b)=>a[1].lastSeen-b[1].lastSeen)[0];if(oldest)this.modernConnections.delete(oldest[0]);}
  }
  currentConnections() {
    if (this.lifecycle !== "listening") return [];
    const at = this.now(), peers = new Map();
    const add = peer => {
      const previous = peers.get(peer.owner);
      if (!previous) { peers.set(peer.owner,peer); return; }
      const latest=peer.lastSeen>=previous.lastSeen?peer:previous;
      const activeRequests=(peer.activeRequests||0)+(previous.activeRequests||0),activeStreams=(peer.activeStreams||0)+(previous.activeStreams||0);
      peers.set(peer.owner,{...latest,lastSeen:Math.max(peer.lastSeen,previous.lastSeen),confirmedAt:Math.max(peer.confirmedAt,previous.confirmedAt),activeRequests,activeStreams,connectionState:activeStreams?"stream-open":activeRequests?"request-active":"confirmed-recent"});
    };
    for (const session of this.sessions.values()) {
      if (!session.confirmed || session.superseded) continue;
      if (!session.activeRequests && !session.activeStreams && at - session.lastConfirmedAt > this.presenceLeaseMs) continue;
      add({ owner: session.owner, sourceBindingId: session.assistantBindingId, confirmed: true, confirmedAt: session.confirmedAt, lastSeen: session.lastConfirmedAt, activeRequests: session.activeRequests, activeStreams: session.activeStreams, connectionState: session.activeStreams ? "stream-open" : session.activeRequests ? "request-active" : "confirmed-recent", protocol: "session", epoch: this.connectionEpoch });
    }
    for (const peer of this.modernConnections.values()) {
      if (!peer.activeRequests && at - peer.lastSeen > this.presenceLeaseMs) continue;
      add({ ...peer, confirmed: true, activeStreams: 0, connectionState: peer.activeRequests ? "request-active" : "confirmed-recent", protocol: "stateless", epoch: this.connectionEpoch });
    }
    return [...peers.values()];
  }
  confirmSession(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session || session.superseded) return;
    session.lastConfirmedAt = this.now();
    if (session.confirmed) return;
    session.confirmed = true; session.confirmedAt = session.lastConfirmedAt;
    void this.deps.recordAssistantConnection?.(session.assistantConnectionBinding);
    this.deps.beginRemoteConversation(session.owner);
    this.rejoin.checkpoint(session);
    // Only an authenticated source binding can identify a real dialogue. Never use
    // a nickname, shared URL, IP, or client-supplied overview UUID to evict a peer.
    // Parallel dialogues may share one source link: never supersede a sibling session (each has its own owner).
    if (false) for (const previous of this.sessions.values()) {
      if (previous === session || previous.assistantBindingId !== session.assistantBindingId || previous.superseded) continue;
      previous.superseded = true;
      this.retireSuperseded(previous.id);
    }
    this.revision_++;
  }
  retireSuperseded(sessionId) {
    const session = this.sessions.get(sessionId);
    // Drain already-accepted RPCs; closing a notification stream is not permission
    // to cancel a shell command or an external operation.
    if (session?.superseded && !session.activeRequests) this.sessions.destroy(sessionId, "source-superseded");
  }
  assistantBinding(request,response) {
    try { return {ok:true,binding:this.deps.resolveAssistantSource?.(request)||null}; }
    catch { writeBridgeJsonError(response,403,"Assistant source capability is invalid, revoked or outside its original route.");return {ok:false}; }
  }
  sameAssistantBinding(session,binding,response) {
    if((session.assistantBindingId||null)!==(binding?.bindingId||null)){writeBridgeJsonError(response,403,"The MCP session belongs to another assistant source.");return false;}return true;
  }
  acceptsSession(session, binding, request, response) {
    if (!this.sameAssistantBinding(session, binding, response)) return false;
    if (session.routeScope && session.routeScope !== routeScope(request)) {
      writeBridgeJsonError(response, 403, 'MCP session route changed.');
      return false;
    }
    return true;
  }
  async rejoinSession(id, binding, request, response) {
    if (this.deleteInFlightSessionIds.has(id) || !this.isListening()) return;
    let receipt = this.rejoin.lookup(id);
    let autoRevived = false;
    if (!receipt) {
      if (typeof id !== "string" || id.length < 8 || id.length > 128 || /[\r\n\0]/.test(id)) return;
      receipt = this.rejoin.registerFallback({
        id,
        owner: this.commandOwner(id, binding),
        assistantBindingId: binding?.bindingId || null,
        routeScope: routeScope(request),
        handshake: fallbackHandshakeOf(request)
      });
      autoRevived = true;
    }
    if (!receipt) return;
    if (!this.acceptsSession(receipt, binding, request, response)) return false;
    // A waiter may lose its capability while another request negotiates.
    const stillAuthorized = () => {
      const token = /^\/mcp\/([^/?#]+)/.exec(request.url || '')?.[1];
      if (token && this.deps.isActiveRouteToken && !this.deps.isActiveRouteToken(token, 'mcp')) return false;
      const fresh = this.deps.resolveAssistantSource?.(request) || null;
      return (fresh?.bindingId || null) === receipt.assistantBindingId && routeScope(request) === receipt.routeScope;
    };
    this.activeRequests += 1;
    try {
      const restored = await this.rejoin.reconnect(receipt,
        () => this.createSession(binding, request.ocTunnel, receipt), candidate => {
          if (!this.isListening() || this.sessions.has(id) || this.deleteInFlightSessionIds.has(id)) return;
          if (!stillAuthorized()) return;
          if (!this.sessions.makeRoom(MAX_SESSIONS) || this.rejoin.lookup(id) !== receipt) return;
          return candidate.publish();
        });
      if (!restored || this.sessions.get(id) !== restored || this.deleteInFlightSessionIds.has(id) || !this.isListening()) return;
      if (request.aborted || response.destroyed || response.writableEnded) return false;
      if (!stillAuthorized()) {
        writeBridgeJsonError(response, 403, 'MCP session authorization changed.');
        return false;
      }
      this.deps.diag(autoRevived ? `MCP session auto-revived in place sid=${id.slice(0, 8)}` : `MCP session rejoined in place sid=${id.slice(0, 8)}`);
      return restored;
    } catch {
      this.deps.diag('MCP session rejoin unavailable; client must initialize');
      return;
    } finally { this.activeRequests -= 1; }
  }
  async handlePost(request, response, body, sessionId) {
    const source=this.assistantBinding(request,response);if(!source.ok)return;
    const reqDutyCtx = {
      dutyTaskId: extractDutyHeader(request.headers, "x-allde-duty-task"),
      dutySeatToken: extractDutyHeader(request.headers, "x-allde-duty-seat"),
      dutyName: extractDutyHeader(request.headers, "x-allde-duty-name"),
      clientUa: extractDutyHeader(request.headers, "user-agent"),
      clientBinding: source.binding?.bindingId || "",
      clientTunnel: typeof request.ocTunnel === "string" ? request.ocTunnel : ""
    };
    if (!sessionId && !isInitializeRequest2(body) && await isModernRequest(request, body, this.deps.diag)) {
      this.deps.diag(`POST modern-era method=${bridgeMethodOf(body)}`);
      this.ocStartWatch(response, body, reqDutyCtx);
      await bridgeRequestContext.run(reqDutyCtx, () => handleModernPost(request, response, body, this.modernDeps(source.binding, request.ocTunnel)));
      return;
    }
    if (sessionId) {
      const session = this.sessions.get(sessionId) ?? await this.rejoinSession(sessionId, source.binding, request, response);
      if (session === false) return;
      if (!session) {
        this.deps.diag(`POST no-session sid=${sessionId.slice(0, 8)} -> 404`);
        writeBridgeJsonError(response, 404, "Session not found. The MCP session may have expired.");
        return;
      }
      if (!this.acceptsSession(session, source.binding, request, response)) return;
      if (this.deleteInFlightSessionIds.has(sessionId) || this.sessions.get(sessionId) !== session) {
        writeBridgeJsonError(response, 404, 'MCP session closed.');
        return;
      }
      if (session.superseded) { writeBridgeJsonError(response,409,"This dialogue already has a newer confirmed MCP connection. Reuse its current connection instead of opening duplicates."); return; }
      session.lastActivity = this.now();
      const requestIds = requestIdsOfRequest(body);
      const claim = session.requestIds.claim(requestIds);
      if (!claim.ok) {
        this.deps.diag(`POST duplicate request id sid=${sessionId.slice(0, 8)} id=${String(claim.conflictId)}`);
        writeBridgeJsonRpcError(
          response,
          409,
          -32009,
          "Duplicate JSON-RPC request id is already in flight for this MCP session.",
          claim.conflictId
        );
        return;
      }
      const replay = claimToolCalls(session, body);
      if (replay) {
        session.requestIds.release(requestIds);
        writeBridgeJsonRpcError(response, 409, -32009, 'Tool request already accepted. Check its outcome before sending a new request.', replay.duplicate);
        return;
      }
      session.activeRequests += 1;
      this.activeRequests += 1;
      this.ocStartWatch(response, body, reqDutyCtx);
      try {
        await bridgeRequestContext.run(reqDutyCtx, () => session.transport.handleRequest(request, response, body));
        if(session.confirmed && response.statusCode < 400) await this.deps.recordAssistantConnection?.(source.binding);
      } finally {
        session.requestIds.release(requestIds);
        session.activeRequests = Math.max(0, session.activeRequests - 1);
        session.lastActivity = this.now();
        if (session.confirmed && response.statusCode < 400) session.lastConfirmedAt = session.lastActivity;
        this.activeRequests = Math.max(0, this.activeRequests - 1);
        this.retireSuperseded(sessionId);
      }
      return;
    }
    if (!isInitializeRequest2(body)) {
      this.deps.diag(`POST no-sid non-initialize -> 400 method=${bridgeMethodOf(body)}`);
      writeBridgeJsonError(response, 400, "Bad Request: a POST without Mcp-Session-Id must be an MCP initialize request.");
      return;
    }
    this.sessions.makeRoom(MAX_SESSIONS);
    if (this.sessions.size >= MAX_SESSIONS) {
      writeBridgeJsonError(response, 503, "Bridge session capacity reached. Close an existing MCP session and retry.");
      return;
    }
    const { transport, server } = this.createSession(source.binding, request.ocTunnel, { routeScope: routeScope(request), handshake: handshakeOf(body) });
    this.activeRequests += 1;
    try {
      await server.connect(transport);
      await bridgeRequestContext.run(reqDutyCtx, () => transport.handleRequest(request, response, body));
    } catch (error2) {
      const newSessionId = transport.sessionId;
      if (newSessionId) this.sessions.destroy(newSessionId, "initialize-error");
      throw error2;
    } finally {
      this.activeRequests = Math.max(0, this.activeRequests - 1);
    }
  }
  /** duty-watch-20261210: duty(watch=true) / wait_result(watch=true): answer now with a space, keep the response alive, append the JSON body when the call finishes. */
  ocStartWatch(response, body, reqDutyCtx) {
    try {
      const w = this.longCalls.watchEnabled() ? watchRequestOf(body) : null;
      if (!w) return;
      const accept = String(response.req?.headers?.accept || "");
      if (accept && !/application\/json|\*\/\*/i.test(accept)) return;
      reqDutyCtx.watch = startWatchResponse(response, { keepAliveMs: this.longCalls.cfg().keepAliveMs, requestId: w.id, now: () => this.now() });
      this.deps.diag?.(`POST watch keep-alive tool=${w.name}`);
    } catch (error2) {
      this.deps.diag?.(`watch start skipped: ${error2?.message ?? error2}`);
    }
  }
  async handleGet(request, response, sessionId) {
    const source=this.assistantBinding(request,response);if(!source.ok)return;
    const session = this.sessions.get(sessionId) ?? await this.rejoinSession(sessionId, source.binding, request, response);
    if (session === false) return;
    if (!session) {
      this.deps.diag(`GET no-session sid=${sessionId.slice(0, 8)} -> 404`);
      writeBridgeJsonError(response, 404, "Session not found. The MCP session may have expired.");
      return;
    }
    if (!this.acceptsSession(session, source.binding, request, response)) return;
    if (this.deleteInFlightSessionIds.has(sessionId) || this.sessions.get(sessionId) !== session) {
      writeBridgeJsonError(response, 404, 'MCP session closed.');
      return;
    }
    if (session.superseded) { writeBridgeJsonError(response,409,"This dialogue has a newer MCP connection."); return; }
    const getStartedAt = this.now();
    this.deps.diag(`GET stream open sid=${sessionId.slice(0, 8)}`);
    response.once("close", () => {
      this.deps.diag(`GET stream closed sid=${sessionId.slice(0, 8)} after ${this.now() - getStartedAt}ms aborted=${request.aborted === true} destroyed=${response.destroyed === true} finished=${response.writableFinished === true}`);
    });
    session.lastActivity = this.now();
    session.activeStreams += 1;
    if (session.confirmed) session.lastConfirmedAt = this.now();
    let released = false;
    const releaseStream = () => {
      if (released) return;
      released = true;
      session.activeStreams = Math.max(0, session.activeStreams - 1);
      session.lastActivity = this.now();
    };
    response.once("close", releaseStream);
    try {
      await session.transport.handleRequest(request, response);
    } finally {
      if (response.writableEnded || response.destroyed) {
        response.off("close", releaseStream);
        releaseStream();
      }
    }
  }
  async handleDelete(request, response, sessionId) {
    const source=this.assistantBinding(request,response);if(!source.ok)return;
    const existing = this.sessions.get(sessionId) ?? this.rejoin.lookup(sessionId);
    if (existing && !this.acceptsSession(existing, source.binding, request, response)) return;
    if (existing && !this.sessions.has(sessionId)) {
      this.rejoin.drop(sessionId);
      response.writeHead(204); response.end(); return;
    }
    this.deleteInFlightSessionIds.add(sessionId);
    try {
      const destroyed = await this.sessions.destroyAfter(
        sessionId,
        async (session) => {
          await session.transport.handleRequest(request, response);
        },
        "delete"
      );
      if (!destroyed) {
        writeBridgeJsonError(response, 404, "Session not found.");
      }
    } finally {
      this.deleteInFlightSessionIds.delete(sessionId);
    }
  }
  // ---- Session assembly (always performed here; never bypassed by tests) ----
  /** hark-tunnel-persona-20261128: 记下每个 MCP 对话来自哪条隧道 */
  ocNoteOwnerTunnel(owner, tunnel) {
    if (typeof owner !== "string" || !owner || typeof tunnel !== "string" || !tunnel) return;
    const map = globalThis.__ocOwnerTunnel ??= new Map();
    map.delete(owner);
    map.set(owner, tunnel);
    if (map.size > 2000) map.delete(map.keys().next().value);
  }
  createSession(sourceBinding=null, tunnel, seed = {}) {
    const initialSessionId = seed.id ?? (0, import_node_crypto19.randomUUID)();
    const initialOwner = this.commandOwner(initialSessionId, sourceBinding);
    this.ocNoteOwnerTunnel(initialOwner, tunnel);
    const server = this.instantiateMcpServer(initialOwner);
    let transport, staged, closed = false;
    const eventStore = seed.eventStore ?? new BoundedInMemoryEventStore(SESSION_EVENT_STORE_LIMIT);
    const closeCurrent = sid => {
      closed = true;
      if (sid && this.sessions.get(sid)?.transport === transport) this.destroyClosedSession(sid);
    };
    const publish = () => {
      if (closed || !staged || this.sessions.has(initialSessionId)) return;
      this.deps.bindAssistantSource?.(staged.owner, sourceBinding);
      this.sessions.set(staged.id, staged);
      this.revision_ += 1;
      return staged;
    };
    const options = {
      sessionIdGenerator: () => initialSessionId,
      // perf-unify T1: plain JSON responses for every tunnel provider (Tailscale Funnel, Cloudflare named and ngrok stalled or buffered SSE); allde.bridge.jsonResponse=false restores SSE.
      enableJsonResponse: this.jsonResponseMode(),
      eventStore,
      keepAliveMs: SESSION_KEEPALIVE_INTERVAL_MS,
      retryInterval: SESSION_RETRY_INTERVAL_MS,
      onsessioninitialized: (sid) => {
        const owner = this.commandOwner(sid, sourceBinding);
        if (sid !== initialSessionId || (seed.id && owner !== seed.owner)) throw new Error('Session identity mismatch');
        const at = seed.id ? this.now() : 0;
        staged = {
          id: sid, owner, confirmed: !!seed.id, confirmedAt: at, lastConfirmedAt: at, superseded: false,
          handshake: seed.handshake, routeScope: seed.routeScope, eventStore, toolIds: seed.toolIds ?? new Set(),
          transport,
          server,
          requestIds: new JsonRpcRequestIdRegistry(),
          lastActivity: this.now(),
          activeRequests: 0,
          activeStreams: 0,
          assistantBindingId: sourceBinding?.bindingId||null,
          assistantConnectionBinding: sourceBinding
        };
        if (!seed.id) publish();
      },
      onsessionclosed: closeCurrent
    };
    transport = this.deps.createSessionTransport ? this.deps.createSessionTransport(options) : new NodeStreamableHTTPServerTransport(options);
    server.oninitialized = () => { if (!closed && this.sessions.get(transport.sessionId)?.transport === transport) this.confirmSession(transport.sessionId); };
    this.registerToolHandlers(server, () => transport.sessionId, undefined, sourceBinding, false, tunnel);
    transport.onclose = () => closeCurrent(transport.sessionId);
    return { transport, server, publish, initialize: async () => {
      await server.connect(transport);
      await transport.resumeHandshake(seed.handshake, initialSessionId);
    } };
  }
  /**
   * Build a bare MCP server carrying the Bridge identity, capabilities and instructions.
   * Shared by both protocol eras so the two paths can never drift apart.
   */
  instantiateMcpServer(ownerId) {
    const serverInfo = { name: "allde-bridge", version: ALLDE_BEHAVIOR_VERSION };
    const serverOptions = {
      capabilities: { tools: { listChanged: true }, logging: {}, prompts: {}, resources: {} },
      // Upstream tools can disappear immediately after stop/trust revocation;
      // the old public/60s tool cache must not continue exposing stale names.
      cacheHints: {
        "tools/list": { ttlMs: 0, cacheScope: "private" },
        "server/discover": { ttlMs: 3e5, cacheScope: "public" }
      },
      // Keep this connection-specific rule beside the MCP metadata it must reach;
      // BRIDGE_SERVER_INSTRUCTIONS remains the shared base prompt.
      instructions: this.deps.serverInstructions?.(ownerId, { compact: true }) ?? BRIDGE_SERVER_INSTRUCTIONS
    };
    return this.deps.createMcpServer ? this.deps.createMcpServer(serverInfo, serverOptions) : new Server(serverInfo, serverOptions);
  }
  /**
   * Dependencies handed to the modern-era path. Deliberately narrow: it can mint a
   * per-request server, bracket an in-flight request and log — nothing session-shaped
   * is reachable from there.
   */
  modernDeps(sourceBinding=null, tunnel) {
    return {
      createServer: (scopeId, taskOwnerId) => {
        const sourceScope=sourceBinding?scopeId+":assistant-source:"+sourceBinding.bindingId:scopeId;
        const sourceOwner=sourceBinding&&taskOwnerId?taskOwnerId+":assistant-source:"+sourceBinding.bindingId:taskOwnerId;
        this.ocNoteOwnerTunnel(this.commandOwner(sourceScope, sourceBinding), tunnel);
        this.ocNoteOwnerTunnel(sourceOwner, tunnel);
        const server = this.instantiateMcpServer(this.commandOwner(sourceScope, sourceBinding));
        this.registerToolHandlers(server, () => sourceScope, sourceOwner, sourceBinding, true, tunnel);
        return server;
      },
      trackRequest: async (run) => {
        this.activeRequests += 1;
        try {
          return await run();
        } finally {
          this.activeRequests = Math.max(0, this.activeRequests - 1);
        }
      },
      diag: (message2) => this.deps.diag(message2)
    };
  }
  /**
   * Register the Bridge tool surface on `server`.
   *
   * `resolveSessionId` supplies the command-owner scope: the legacy path passes the
   * transport's session id, while the modern path passes the stable owner derived
   * from the modern client envelope because it has no Mcp-Session-Id.
   */
  registerToolHandlers(server, resolveSessionId, taskOwnerId, sourceBinding=null, modern=false, tunnel) {
    const observe = async action => {
      const commandOwnerId = this.commandOwner(resolveSessionId(), sourceBinding);
      const resolvedTaskOwner = sourceBinding ? commandOwnerId : taskOwnerId;
      this.ocNoteOwnerTunnel(commandOwnerId, tunnel); this.ocNoteOwnerTunnel(resolvedTaskOwner, tunnel); // hark-tunnel-persona-20261128
      this.deps.bindAssistantSource?.(commandOwnerId,sourceBinding);
      if (resolvedTaskOwner) this.deps.bindAssistantSource?.(resolvedTaskOwner,sourceBinding);
      if (modern) { this.noteModern(commandOwnerId,sourceBinding,1); void Promise.resolve(this.deps.recordAssistantConnection?.(sourceBinding)).catch(() => void 0); /* perf-unify T4: receipt no longer blocks each request */ }
      try { return await action(commandOwnerId,resolvedTaskOwner); }
      finally { if (modern) this.noteModern(commandOwnerId,sourceBinding,-1); }
    };
    const collectAllTools = async () => {
      const builtin = (this.deps.listBuiltinTools?.() ?? BRIDGE_TOOL_DEFINITIONS).filter((tool) => !EXTERNAL_HIDDEN_TOOLS.has(tool.name)); // hark-trim
      const compactList = this.compactToolListMode();
      const shortDescription = (text) => String(text ?? "");
      const custom = this.deps.listCustomTools?.() ?? [];
      const reserved = /* @__PURE__ */ new Set([...BRIDGE_TOOL_DEFINITIONS.map((tool) => tool.name), ...custom.map((tool) => tool.name)]);
      let external = [];
      try {
        external = await this.externalToolsFast(reserved);
      } catch {
      }
      return hideLegacyMcpTools([
        ...builtin.map((tool) => ({
          name: tool.name,
          title: tool.title ?? tool.name,
          description: shortDescription(tool.description),
          inputSchema: tool.inputSchema,
          ...(compactList ? {} : { outputSchema: tool.outputSchema }),
          annotations: tool.annotations
        })),
        ...custom.map((tool) => ({
          name: tool.name,
          title: tool.title,
          description: shortDescription(tool.description),
          inputSchema: tool.inputSchema,
          ...(compactList ? {} : { outputSchema: CUSTOM_TOOL_OUTPUT_SCHEMA }),
          annotations: {
            title: tool.title,
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: false
          }
        })),
        ...external.map(({ serverId: _source, upstreamName: _upstream, ...tool }) => compactList ? { ...tool, description: shortDescription(tool.description), outputSchema: void 0 } : tool),
        ...(workbenchControlEnabled() && !reserved.has(WORKBENCH_CONTROL_TOOL_NAME) && !builtin.some((tool) => tool.name === WORKBENCH_CONTROL_TOOL_NAME) ? [workbenchControlToolDefinition()] : []),
        ...(multicaRuntime().opsToolVisible() && !reserved.has("allde_ops") ? [multicaRuntime().opsTool()] : []),
        ...(!reserved.has(LONG_CALL_TOOL_NAME) && !builtin.some((tool) => tool.name === LONG_CALL_TOOL_NAME) ? [longCallToolDefinition()] : [])
      ]);
    };
    server.setRequestHandler("tools/list", async () => observe(async () => {
      const ocAllTools = await collectAllTools(); /*meow:slimret*/
      const advertised = this.lazyToolMode() ? filterLazyBridgeTools(hideLegacyMcpTools(ocAllTools)) : ocAllTools;
      return { tools: this.ocSlimTools(advertised) }; /*meow:slimend*/
    }));
    // Clients that ignore initialize instructions can still discover onboarding through prompts/resources.
    server.setRequestHandler("prompts/list", async () => ({ prompts: [{ name: "allde-start", title: "开始使用 AllDe", description: "接入说明：先调用 start；实际执行任务时再建立任务卡并按需读取 Skills。" }] }));
    server.setRequestHandler("prompts/get", async (request) => observe(async (commandOwnerId) => {
      if (request.params?.name !== "allde-start") throw new Error(`Unknown prompt: ${request.params?.name}`);
      const text = `${this.deps.serverInstructions?.(commandOwnerId, { compact: true }) ?? BRIDGE_SERVER_INSTRUCTIONS}\n\n现在先调用 start，再按其返回的规则与 next_steps 继续。`;
      return { description: "AllDe 接入说明", messages: [{ role: "user", content: { type: "text", text } }] };
    }));
    server.setRequestHandler("resources/list", async () => ({ resources: [{ uri: "allde://rules/effective", name: "effective-rules", title: "当前有效规则", description: "当前工作区的完整有效规则（JSON）。读取不等于确认；确认请调用 start。", mimeType: "application/json" }] }));
    server.setRequestHandler("resources/read", async (request, extra) => observe(async (commandOwnerId, resolvedTaskOwner) => {
      const uri = request.params?.uri;
      if (uri !== "allde://rules/effective") throw new Error(`Unknown resource: ${uri}`);
      const rulesPayload = this.deps.readEffectiveRules ? await this.deps.readEffectiveRules(commandOwnerId) : null;
      const text = rulesPayload != null ? JSON.stringify(rulesPayload, null, 2) : "{}";
      return { contents: [{ uri, mimeType: "application/json", text }] };
    }));
    server.setRequestHandler("tools/call", async (request, extra) => observe(async (commandOwnerId,resolvedTaskOwner) => {
      let toolName = request.params.name;
      let args = request.params.arguments ?? {};
      if (globalThis.__ocUpdatingShutdown) return { isError: true, content: [{ type: 'text', text: 'UPDATE_IN_PROGRESS: 正在切换版本，本次调用未执行。请等待重新连接。' }] };
      if (toolName === "tool_search") {
        const all = await collectAllTools();
        const hits = searchLazyBridgeTools(hideLegacyMcpTools(all), args?.query, args?.limit);
        const text = hits.length
          ? hits.map((h) => `- ${h.name}${h.listed ? " [已直列]" : " [按需]"}：${h.summary}`).join("\n")
          : "未找到匹配的工具；可省略 query 列出全部工具。";
        return { content: [{ type: "text", text }], structuredContent: { count: hits.length, tools: hits } };
      }
      if (toolName === "tool_describe") {
        const names = Array.isArray(args?.names) ? args.names : typeof args?.name === "string" ? [args.name] : [];
        if (!names.length) return { isError: true, content: [{ type: "text", text: "INVALID_ARGUMENTS: tool_describe 需要 names 数组。" }] };
        const all = await collectAllTools();
        const desc = describeLazyBridgeTools(hideLegacyMcpTools(all), names);
        const lines = desc.tools.map((t) => `### ${t.name}\n${t.description}\n参数 Schema：\n${JSON.stringify(t.inputSchema, null, 2)}`);
        if (desc.missing.length) lines.push(`未找到的工具：${desc.missing.join(", ")}`);
        return { content: [{ type: "text", text: lines.join("\n\n") || "未找到对应工具。" }], structuredContent: desc };
      }
      if (toolName === "tool_call") {
        const target = typeof args?.name === "string" ? args.name.trim() : "";
        if (!target || target === "tool_call") return { isError: true, content: [{ type: "text", text: "INVALID_ARGUMENTS: tool_call 需要有效的目标工具名 name。" }] };
        toolName = target;
        args = args?.arguments && typeof args.arguments === "object" && !Array.isArray(args.arguments) ? args.arguments : {};
      }
      if (EXTERNAL_HIDDEN_TOOLS.has(toolName)) {
        const replacement = DELETED_LEGACY_TOOLS.has(toolName) ? ({
          bridge_get_effective_rules: "start",
          bridge_acknowledge_rules: "start",
          bridge_memory_brief: 'handoff(action="start")',
          bridge_memory_handoff: 'handoff(action="save")',
          bridge_memory_draft: 'handoff(action="save")',
          update_plan: "set_todos"
        }[toolName] || "") : "";
        return { isError: true, content: [{ type: "text", text: replacement ? `${toolName} 已删除，请改用 ${replacement}。` : `${toolName} 已删除。` }] };
      } // hark-trim
      const reqCtx = bridgeRequestContext.getStore();
      const clientName = (() => { try { return (server.getClientVersion?.() ?? server.server?.getClientVersion?.())?.name || ""; } catch { return ""; } })();
      const shortDeadline = this.autoClampWebWaitMode() && isShortDeadlineClient({ clientName, userAgent: reqCtx?.clientUa || "" });
      const maxHoldMs = shortDeadline ? GEMINI_GATEWAY_CAP_MS : void 0;
      if (shortDeadline) {
        args = clampBridgeWaitArgs(toolName, args, GEMINI_GATEWAY_CAP_MS);
      }
      const effectiveSessionId = !modern && typeof resolveSessionId === "function" ? resolveSessionId() : void 0;
      const dispatch = (callSignal = extra.signal) => toolName === WORKBENCH_CONTROL_TOOL_NAME && workbenchControlEnabled() ? callWorkbenchControl(args) : this.deps.dispatchToolCall(toolName, args, {
        signal: callSignal,
        commandOwnerId,
        taskOwnerId: resolvedTaskOwner,
        sessionId: effectiveSessionId,
        dutyTaskId: reqCtx?.dutyTaskId,
        dutySeatToken: reqCtx?.dutySeatToken,
        dutyName: reqCtx?.dutyName,
        clientName: clientName || void 0,
        // 建议11：只有 legacy 有状态会话能把 elicitation/create 推给客户端；modern 路径与未开启时为 undefined。
        elicit: modern ? void 0 : this.elicitorFor(server, extra)
      });
      // duty-watch-20261210: calls still running after allde.bridge.longCallReturnSeconds answer with a call_id
      // (wait_result continues them); watch requests keep one response open with whitespace keep-alives.
      const watch = reqCtx?.watch || null;
      const clientKey = [reqCtx?.clientTunnel || "local", reqCtx?.clientBinding || "", clientName, reqCtx?.clientUa || ""].join("|");
      if (watch) watch.clientKey = clientKey;
      const notice = () => {
        const cc = globalThis.__ocCanvasConsole;
        return cc?.dutyPostCallNotice?.(commandOwnerId, { kind: "remote", client: clientName || void 0, sessionId: effectiveSessionId, mcpSession: effectiveSessionId, ...(reqCtx?.dutySeatToken ? { dutySeatToken: reqCtx.dutySeatToken } : {}), ...(reqCtx?.dutyName ? { dutyName: reqCtx.dutyName } : {}) }, LONG_CALL_TOOL_NAME) || null;
      };
      if (toolName === LONG_CALL_TOOL_NAME) return await this.longCalls.waitResult(args, { signal: extra.signal, watch, clientKey, notice, maxHoldMs });
      // The ops layer never blocks or alters the call unless a feature that defaults to off is enabled.
      const tracked = !isUpdateNonBlockingTool(toolName, args);
      const result = await this.longCalls.run({ tool: toolName, args, signal: extra.signal, watch, clientKey, notice, maxHoldMs }, async callSignal => {
        if (tracked) this.executingForUpdate++;
        try {
          return await multicaRuntime().runToolCall({ toolName, args, ownerId: commandOwnerId, taskOwnerId: resolvedTaskOwner, signal: callSignal }, () => dispatch(callSignal));
        } finally {
          if (tracked) this.executingForUpdate--;
        }
      });
      let outContent = result.content;
      if (result._stepBudgetWarning && Array.isArray(outContent) && outContent.length > 0 && outContent[0]?.type === "text") {
        outContent = [{ ...outContent[0], text: `${outContent[0].text}\n\n${result._stepBudgetWarning}` }, ...outContent.slice(1)];
      }
      const heavyDataTool = /^(?:read_files|search_files|find_files|apply_patch|write_files|list_directory|run_command|get_command_output|lsp|get_diagnostics)$/.test(String(toolName || ""));
      const isLongCallStub = Boolean(result.structuredContent && typeof result.structuredContent === "object" && typeof result.structuredContent.call_id === "string" && result.structuredContent.status === "running");
      const omitStructured = this.compactToolListMode() && heavyDataTool && !isLongCallStub && result.isError !== true;
      return {
        content: outContent,
        isError: result.isError,
        ...(!omitStructured && result.structuredContent !== void 0 ? { structuredContent: result.structuredContent } : {}),
        ...(result._meta ? { _meta: result._meta } : {})
      };
    }));
  }
  /**
   * 建议11：bridge_ask_user 的 MCP elicitation 通道。默认关闭，设置 allde.bridge.elicitation=true 才启用。
   * 仅当客户端在 initialize 声明了 elicitation（form，或旧版空对象）时返回发问函数，否则 undefined，
   * 调用方照常只走任务板提问。表单回答来自远端客户端界面，不等同于本地任务板，故默认关闭。
   */
  jsonResponseMode() {
    try { const value = this.deps.jsonResponse?.(); if (typeof value === "boolean") return value; } catch {}
    return true;
  }
  /** meow-borrow-20261125 item2: keep the advertised tool list near allde.bridge.slimToolSchemasBudget tokens (default 6000 real tokens): every name and required parameter stays, prose goes first. */ /*meow:slimm*/
  ocSlimTools(tools) {
    try {
      const cfg = this.deps.slimToolSchemas?.() ?? { enabled: true, budgetTokens: 6e3 };
      if (!cfg || cfg.enabled === false) return tools;
      const key = cfg.budgetTokens + "|" + tools.map((tool) => `${tool.name}:${String(tool.description ?? "").length}:${JSON.stringify(tool.inputSchema ?? {}).length}`).join(",");
      if (this.ocSlimCache?.key === key) return this.ocSlimCache.tools;
      const result = ocSlimToolList(tools, { budgetTokens: cfg.budgetTokens });
      this.ocSlimCache = { key, tools: result.tools, result };
      try { this.deps.diag?.(`tools/list slimmed: ${result.before.tools} tools, ~${result.before.tokens} -> ~${result.after.tokens} tokens, ${result.before.chars} -> ${result.after.chars} chars (tier ${result.level}${result.withinBudget ? "" : ", still over budget"})`); } catch {}
      return result.tools;
    } catch (error) {
      try { this.deps.diag?.(`tools/list slimming skipped: ${error?.message ?? error}`); } catch {}
      return tools;
    }
  }
  compactToolListMode() {
    try { const value = this.deps.compactToolList?.(); if (typeof value === "boolean") return value; } catch {}
    return true;
  }
  lazyToolMode() {
    try { return this.deps.lazyToolMode ? this.deps.lazyToolMode() !== false : true; } catch { return true; }
  }
  autoClampWebWaitMode() {
    try { const value = this.deps.autoClampWebWait?.(); if (typeof value === "boolean") return value; } catch {}
    return true;
  }
  /** perf-unify T3: answer tools/list from the last external-tool snapshot when upstream discovery takes longer than 300 ms; the refresh keeps running and replaces the snapshot. */
  async externalToolsFast(reserved) {
    if (!this.extToolsInflight) {
      this.extToolsInflight = Promise.resolve(this.deps.listExternalTools?.(reserved) ?? []).then((tools) => {
        this.extToolsCache = { at: this.now(), tools: Array.isArray(tools) ? tools : [] };
        return this.extToolsCache.tools;
      }).finally(() => { this.extToolsInflight = void 0; });
    }
    const pending = this.extToolsInflight;
    if (!this.extToolsCache) return await pending;
    pending.catch(() => void 0);
    const timer = new Promise((resolve) => { const t = setTimeout(() => resolve(null), 300); t.unref?.(); });
    const fresh = await Promise.race([pending.catch(() => null), timer]);
    if (fresh) return fresh;
    return this.extToolsCache.tools.filter((tool) => !reserved.has(tool.name));
  }
  elicitorFor(server, extra) {
    if (this.deps.elicitationEnabled?.() !== true) return void 0;
    // JSON responses have no per-request stream that could carry a server-to-client elicitation.
    if (this.jsonResponseMode()) return void 0;
    let caps;
    try { caps = server.getClientCapabilities?.(); } catch { return void 0; }
    const el = caps?.elicitation;
    if (!el || typeof el !== "object") return void 0;
    const formDeclared = Boolean(el.form);
    if (!formDeclared && Object.keys(el).length !== 0) return void 0;
    const relatedRequestId = extra?.requestId ?? extra?.mcpReq?.id;
    return (params, signal) => {
      const options = { signal, timeout: 6 * 60 * 60 * 1e3, ...relatedRequestId !== void 0 ? { relatedRequestId } : {} };
      const formParams = { ...params, mode: "form" };
      return formDeclared ? server.elicitInput(formParams, options) : server._sendElicitationLeg(formParams, options);
    };
  }
  /** Notify all legacy sessions; modern per-request sessions rely on private, zero-TTL list hints. */
  /**
   * recovered.33 push delivery: stateful (legacy Streamable HTTP) sessions whose owner is the message
   * recipient get an MCP `notifications/message` (logger allde.bridge.inbox). The modern per-request
   * path has no server→client channel, so those clients use bridge_wait_messages long-polling instead.
   * Metadata only; the text is read through bridge_list_messages / bridge_wait_messages. Never throws.
   */
  notifyInbox(message, agentIdFor) {
    if (!message?.recipient || typeof agentIdFor !== "function") return 0;
    let sent = 0;
    for (const session of this.sessions.values()) {
      let id;
      try { id = agentIdFor(session.owner); } catch { continue; }
      if (!session.owner || id !== message.recipient || session.superseded) continue;
      sent++;
      void session.server.notification?.({ method: "notifications/message", params: { level: "info", logger: "allde.bridge.inbox", data: { type: "bridge_inbox_message", message_id: message.id, sequence: message.sequence, task_id: message.taskId, workspace_id: message.workspaceId, kind: message.kind, sender: message.sender, hint: "新协作消息：调用 bridge_wait_messages 或 bridge_list_messages(after_sequence) 读取；通知不等于已读或已处理。" } } })?.catch?.(() => void 0);
    }
    return sent;
  }
  notifyToolsChanged() {
    this.revision_++;
    for (const session of this.sessions.values()) {
      void session.server.notification?.({ method: "notifications/tools/list_changed" }).catch(() => void 0);
    }
  }
  pruneSessions() {
    this.rejoin.prune();
    this.sessions.prune(this.now(), SESSION_IDLE_TIMEOUT_MS, MAX_SESSIONS);
  }
  /** Attribute a close to DELETE only while that request is actively handled. */
  destroyClosedSession(sessionId) {
    const reason = this.deleteInFlightSessionIds.has(sessionId) ? "delete" : "transport-close";
    this.sessions.destroy(sessionId, reason);
  }
};

function createUnrefInterval(callback, ms) {
  const timer = setInterval(callback, ms);
  timer.unref?.();
  return { clear: () => clearInterval(timer) };
}
export { bridgeMethodOf, createUnrefInterval, import_node_crypto19, import_node_http4, BridgeMcpTransport };
