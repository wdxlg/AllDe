// An expiring receipt is issued only for a formerly confirmed session. Never
// trust an unknown UUID, the client name or the source link alone as identity.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_NEGOTIATED_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from './module-0075.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
const graceMs = 24 * 60 * 60 * 1000;
const maxReceipts = 128;
const maxToolIds = 2048;
const maxPersistedToolIds = 256;

export function routeScope(req) {
  const path = String(req.url || '').split(/[?#]/, 1)[0];
  return digest(JSON.stringify([path, req.ocTunnel || '', req.headers?.authorization || '']));
}

export function handshakeOf(body) {
  if (body?.method !== 'initialize' || !body.params?.clientInfo || typeof body.params.protocolVersion !== 'string') return;
  const { clientInfo, capabilities, protocolVersion } = body.params;
  const text = JSON.stringify({ clientInfo, capabilities, protocolVersion });
  return text.length <= 32768 ? JSON.parse(text) : undefined;
}

export function fallbackHandshakeOf(req) {
  const rawVer = req?.headers?.['mcp-protocol-version'];
  const ver = Array.isArray(rawVer) ? rawVer[0] : rawVer;
  const protocolVersion = typeof ver === 'string' && SUPPORTED_PROTOCOL_VERSIONS.includes(ver.trim())
    ? ver.trim()
    : DEFAULT_NEGOTIATED_PROTOCOL_VERSION;
  return {
    protocolVersion,
    capabilities: {},
    clientInfo: { name: 'reconnected-mcp-client', version: '0' }
  };
}

// Keep only fingerprints of accepted tool request IDs, not a queue of calls.
// Unlike the in-flight registry, these survive a lost response and reconnection.
export function claimToolCalls(session, body) {
  const ids = new Set();
  const accepted = session.toolIds ??= new Set();
  for (const item of Array.isArray(body) ? body : [body]) {
    if (item?.method !== 'tools/call' || !['string', 'number'].includes(typeof item.id)) continue;
    const key = digest(JSON.stringify(item.id));
    if (accepted.has(key) || ids.has(key)) return { duplicate: item.id };
    ids.add(key);
  }
  for (const key of ids) {
    accepted.add(key);
    if (accepted.size > maxToolIds) accepted.delete(accepted.values().next().value);
  }
  return null;
}

export class BridgeRejoin {
  receipts = new Map();
  liveCheckpoints = new Map();
  constructor(now, release, storageFile = '') {
    this.now = now;
    this.release = release;
    this.storageFile = typeof storageFile === 'string' ? storageFile : '';
    this.loadFromDisk();
  }
  serializeEntry(r, expires) {
    return {
      id: r.id,
      owner: r.owner,
      assistantBindingId: r.assistantBindingId || null,
      routeScope: r.routeScope,
      handshake: r.handshake,
      toolIds: r.toolIds ? [...r.toolIds].slice(-maxPersistedToolIds) : [],
      expires
    };
  }
  loadFromDisk() {
    if (!this.storageFile) return;
    try {
      if (!fs.existsSync(this.storageFile)) return;
      const raw = JSON.parse(fs.readFileSync(this.storageFile, 'utf8'));
      const list = Array.isArray(raw?.receipts) ? raw.receipts : [];
      const now = this.now();
      for (const item of list) {
        if (!item || typeof item.id !== 'string' || !item.handshake || !item.routeScope) continue;
        if (typeof item.expires !== 'number' || item.expires <= now) continue;
        this.receipts.set(item.id, {
          id: item.id,
          owner: item.owner,
          assistantBindingId: item.assistantBindingId || null,
          routeScope: item.routeScope,
          handshake: item.handshake,
          toolIds: new Set(Array.isArray(item.toolIds) ? item.toolIds : []),
          expires: item.expires
        });
        if (this.receipts.size >= maxReceipts) break;
      }
    } catch {}
  }
  saveToDisk() {
    if (!this.storageFile) return;
    try {
      const now = this.now();
      const merged = new Map();
      for (const [id, r] of this.receipts) {
        if (r && r.expires > now && !r.fallback) merged.set(id, this.serializeEntry(r, r.expires));
      }
      for (const [id, r] of this.liveCheckpoints) {
        if (r) merged.set(id, this.serializeEntry(r, now + graceMs));
      }
      const list = [...merged.values()].slice(-maxReceipts);
      fs.mkdirSync(path.dirname(this.storageFile), { recursive: true });
      const tmp = `${this.storageFile}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, receipts: list }), 'utf8');
      fs.renameSync(tmp, this.storageFile);
    } catch {}
  }
  checkpoint(s) {
    if (!s?.id || !s.confirmed || s.superseded || !s.handshake || !s.routeScope) return;
    const { id, owner, assistantBindingId, routeScope, handshake, toolIds } = s;
    this.liveCheckpoints.set(id, { id, owner, assistantBindingId, routeScope, handshake, toolIds });
    this.saveToDisk();
  }
  drop(id) {
    const hadLive = this.liveCheckpoints.delete(id);
    const receipt = this.receipts.get(id);
    if (receipt) {
      this.receipts.delete(id);
      this.release(receipt.owner);
    }
    if (hadLive || receipt) this.saveToDisk();
  }
  clear() {
    this.liveCheckpoints.clear();
    for (const id of [...this.receipts.keys()]) this.drop(id);
  }
  shutdown() {
    this.saveToDisk();
    this.liveCheckpoints.clear();
    this.receipts.clear();
  }
  prune() {
    const now = this.now();
    let changed = false;
    for (const [id, receipt] of this.receipts) {
      if (now >= receipt.expires) {
        this.receipts.delete(id);
        this.release(receipt.owner);
        changed = true;
      }
    }
    if (changed) this.saveToDisk();
  }
  remember(s, reason) {
    this.liveCheckpoints.delete(s?.id);
    if (!['idle-prune', 'capacity-eviction', 'transport-close', 'bridge-shutdown'].includes(reason) ||
        !s.confirmed || s.superseded || !s.handshake || !s.routeScope) return false;
    if (s.activeRequests && reason !== 'transport-close' && reason !== 'bridge-shutdown') return false;
    this.prune();
    if (this.receipts.size >= maxReceipts) {
      const free = [...this.receipts].find(([, r]) => !r.pending);
      if (!free) return false;
      this.drop(free[0]);
    }
    const { id, owner, assistantBindingId, routeScope, handshake, eventStore, toolIds } = s;
    this.receipts.set(id, { id, owner, assistantBindingId, routeScope, handshake, eventStore, toolIds, expires: this.now() + graceMs });
    this.saveToDisk();
    return true;
  }
  lookup(id) {
    const r = this.receipts.get(id);
    if (r && r.expires <= this.now()) { this.drop(id); return; }
    return r;
  }
  registerFallback(seed) {
    const existing = this.lookup(seed.id);
    if (existing) return existing;
    this.prune();
    if (this.receipts.size >= maxReceipts) {
      const free = [...this.receipts].find(([, r]) => !r.pending);
      if (free) this.drop(free[0]);
    }
    const entry = {
      id: seed.id,
      owner: seed.owner,
      assistantBindingId: seed.assistantBindingId || null,
      routeScope: seed.routeScope,
      handshake: seed.handshake,
      toolIds: new Set(),
      fallback: true,
      expires: this.now() + graceMs
    };
    this.receipts.set(seed.id, entry);
    return entry;
  }
  // Authorization is checked by the caller for every waiter, not just the first.
  reconnect(r, build, publish) {
    if (this.lookup(r.id) !== r) return;
    r.pending ??= Promise.resolve().then(() => this.restore(r, build, publish)).finally(() => { r.pending = undefined; });
    return r.pending;
  }
  async restore(r, build, publish) {
    let candidate, timer;
    try {
      if (this.lookup(r.id) !== r) return;
      candidate = build();
      await Promise.race([
        candidate.initialize(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('MCP rejoin timeout')), 8000); timer.unref?.(); })
      ]);
      // DELETE, shutdown or expiry wins over a late SDK callback.
      if (this.lookup(r.id) !== r) return;
      const session = publish(candidate);
      if (!session) return;
      this.receipts.delete(r.id);
      this.checkpoint(session);
      candidate = undefined;
      return session;
    } finally {
      clearTimeout(timer);
      if (candidate) void Promise.resolve(candidate.server.close()).catch(() => {});
    }
  }
}
