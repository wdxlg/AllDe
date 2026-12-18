import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';

// A checkpoint notification can still be in flight when side effects start.
// The host owns the permit, the extension owns the matching saved receipt.
// Recovery requires both; neither process can authorize it by itself.
export function openResidentGate(epoch) {
  const home = process.env.ALLDE_RESIDENT_HOME;
  if (!home || !path.isAbsolute(home) || typeof epoch !== 'string' || !/^[a-f0-9]{32}$/.test(epoch)) return;
  const dir = path.join(home, 'recovery');
  const permit = path.join(dir, epoch + '.permit');
  let armed = false, held = false;
  function flushDirectory() {
    if (process.platform === 'win32') return;
    const fd = fs.openSync(dir,'r');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  }
  function revoke() {
    if (!armed) return;
    fs.unlinkSync(permit);
    flushDirectory();
    armed = false;
  }
  return {
    atBoundary(cp) {
      revoke();
      if (!cp || held || cp.pendingQuestions?.length) return cp;
      const nonce = randomUUID();
      fs.writeFileSync(permit, JSON.stringify({nonce, pid:process.pid}), {mode:0o600, flag:'wx',flush:true});
      armed = true;
      flushDirectory();
      return { ...cp, residentNonce:nonce };
    },
    beforeBatch(calls) {
      revoke();
      // A returned launcher receipt does not prove independent work has ended.
      // After such a call conservatively require manual reconciliation.
      // Unknown tools (including external MCP and nested batches) may spawn
      // independent jobs. Re-arm only after known synchronous calls return.
      if (!Array.isArray(calls) || calls.some(c => !/^(?:read_files|read_image|search_files|find_files|list_directory|get_diagnostics|list_skills|lsp|tool_search|apply_patch|write_files|set_todos|update_plan|handoff)$/.test(c?.toolName))) held = true;
    },
    finish:revoke
  };
}
