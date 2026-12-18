// An expiring receipt is issued only for a formerly confirmed session. Never
// trust an unknown UUID, the client name or the source link alone as identity.
import { createHash } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest('hex');
const graceMs = 10 * 60 * 1000;
const maxReceipts = 16;
const maxToolIds = 2048;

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
  constructor(now, release) { this.now = now; this.release = release; }
  drop(id) {
    const receipt = this.receipts.get(id);
    if (!receipt) return;
    this.receipts.delete(id);
    this.release(receipt.owner);
  }
  clear() { for (const id of this.receipts.keys()) this.drop(id); }
  prune() {
    const now = this.now();
    for (const [id, receipt] of this.receipts) if (now >= receipt.expires) this.drop(id);
  }
  remember(s, reason) {
    if (!['idle-prune', 'capacity-eviction', 'transport-close'].includes(reason) ||
        !s.confirmed || s.superseded || !s.handshake || !s.routeScope || s.activeRequests) return false;
    this.prune();
    if (this.receipts.size >= maxReceipts) {
      const free = [...this.receipts].find(([, r]) => !r.pending);
      if (!free) return false;
      this.drop(free[0]);
    }
    const { id, owner, assistantBindingId, routeScope, handshake, eventStore, toolIds } = s;
    this.receipts.set(id, { id, owner, assistantBindingId, routeScope, handshake, eventStore, toolIds, expires: this.now() + graceMs });
    return true;
  }
  lookup(id) {
    const r = this.receipts.get(id);
    if (r && r.expires <= this.now()) { this.drop(id); return; }
    return r;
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
      candidate = undefined;
      return session;
    } finally {
      clearTimeout(timer);
      if (candidate) void Promise.resolve(candidate.server.close()).catch(() => {});
    }
  }
}
