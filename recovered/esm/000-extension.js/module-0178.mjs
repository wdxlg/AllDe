// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: extensions/allde/src/agent-checkpoint-store.ts
import { __toESM, init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";


// extensions/allde/src/agent-checkpoint-store.ts
init_define_ALLDE_BUILD_INFO();

var vscode17 = __toESM(require("vscode"));
var fsCp = require("node:fs/promises");
var pathCp = require("node:path");

var CHECKPOINT_INDEX_KEY = "allde.agentCheckpoints.v1";

var CHECKPOINT_DIRECTORY = "agent-checkpoints";

var MAX_CHECKPOINTS = 16;

var MAX_CHECKPOINT_AGE_MS = 7 * 24 * 60 * 60 * 1e3;

var MAX_CHECKPOINT_BYTES = 32 * 1024 * 1024;

var ALLDE_CHECKPOINT_ID_METADATA_KEY = "agentCheckpointId";

var ALLDE_CHECKPOINT_RECOVERABLE_METADATA_KEY = "agentCheckpointRecoverable";

var ALLDE_CHECKPOINT_REASON_METADATA_KEY = "agentCheckpointReason";

function validId(id) {
  return /^[A-Za-z0-9_-]{8,128}$/.test(id);
}

function asIndex(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((entry) => Boolean(
    entry && typeof entry === "object" && !Array.isArray(entry) && typeof entry.id === "string" && validId(entry.id) && typeof entry.model === "string" && typeof entry.workspaceRoot === "string" && typeof entry.savedAt === "number"
  ));
}

function validCheckpoint(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value;
  return row.version === 1 && typeof row.model === "string" && typeof row.workspaceRoot === "string" && Number.isInteger(row.nextStep) && row.nextStep >= 1 && Array.isArray(row.toolNames) && row.toolNames.every((name) => typeof name === "string") && Array.isArray(row.messages) && row.messages.every((message2) => Boolean(message2) && typeof message2 === "object" && !Array.isArray(message2)) && typeof row.createdAt === "string";
}

var AgentCheckpointStore = class {
  constructor(context, output2) {
    this.context = context;
    this.output = output2;
  }
  context;
  output;
  // All turns in this workspace share one retention index. Serialize mutations
  // so that a late save cannot evict a newer entry or resurrect a deleted one.
  mutations = Promise.resolve();
  waitIdle() {
    return this.mutations;
  }
  change(fn) {
    const result = this.mutations.then(fn);
    this.mutations = result.catch(() => {});
    return result;
  }
  save(id, checkpoint) {
    return this.change(() => this.saveNow(id, checkpoint));
  }
  async saveNow(id, checkpoint) {
    if (!validId(id) || !validCheckpoint(checkpoint)) throw new Error("Invalid AllDe agent checkpoint.");
    const savedAt = Date.now();
    const envelope = {
      version: 1,
      id,
      model: checkpoint.model,
      workspaceRoot: checkpoint.workspaceRoot,
      savedAt,
      checkpoint
    };
    const bytes = Buffer.from(JSON.stringify(envelope), "utf8");
    if (bytes.byteLength > MAX_CHECKPOINT_BYTES) {
      throw new Error(`Agent checkpoint exceeds ${MAX_CHECKPOINT_BYTES} bytes.`);
    }
    const localRoot = this.context.globalStorageUri?.scheme === "file" ? this.context.globalStorageUri.fsPath : "";
    if (localRoot) {
      const dirPath = pathCp.join(localRoot, CHECKPOINT_DIRECTORY);
      const targetPath = pathCp.join(dirPath, `${id}.json`);
      const tempPath = pathCp.join(dirPath, `${id}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`);
      await fsCp.mkdir(dirPath, { recursive: true });
      try {
        await fsCp.writeFile(tempPath, bytes, (globalThis.__ocSourceUpdateDraining || globalThis.__ocUpdatingShutdown) ? { flush: true } : void 0);
        for (let attempt = 0; ; attempt += 1) {
          try {
            await fsCp.rename(tempPath, targetPath);
            break;
          } catch (renameErr) {
            if (attempt >= 4 || !["EPERM", "EBUSY", "EACCES"].includes(String(renameErr?.code || ""))) throw renameErr;
            await new Promise((r) => setTimeout(r, 40 * (attempt + 1)));
          }
        }
      } catch (error2) {
        try { await fsCp.rm(tempPath, { force: true }); } catch {}
        throw error2;
      }
    } else {
      const directory = vscode17.Uri.joinPath(this.context.globalStorageUri, CHECKPOINT_DIRECTORY);
      const target = vscode17.Uri.joinPath(directory, `${id}.json`);
      const temporary = vscode17.Uri.joinPath(directory, `${id}.${process.pid}.tmp`);
      await vscode17.workspace.fs.createDirectory(directory);
      try {
        await vscode17.workspace.fs.writeFile(temporary, bytes);
        await vscode17.workspace.fs.rename(temporary, target, { overwrite: true });
      } catch (error2) {
        try {
          await vscode17.workspace.fs.delete(temporary);
        } catch {
        }
        throw error2;
      }
    }
    const cutoff = savedAt - MAX_CHECKPOINT_AGE_MS;
    const current = asIndex(this.context.workspaceState.get(CHECKPOINT_INDEX_KEY));
    const expired = current.filter((entry) => entry.id !== id && entry.savedAt < cutoff);
    const ordered = [
      { id, model: checkpoint.model, workspaceRoot: checkpoint.workspaceRoot, savedAt },
      ...current.filter((entry) => entry.id !== id && entry.savedAt >= cutoff)
    ].sort((a, b) => b.savedAt - a.savedAt);
    const retained = ordered.slice(0, MAX_CHECKPOINTS);
    const indexWrite = Promise.resolve(this.context.workspaceState.update(CHECKPOINT_INDEX_KEY, retained)).catch(() => {});
    const indexTimeoutMs = (globalThis.__ocSourceUpdateDraining || globalThis.__ocUpdatingShutdown) ? 250 : 1500;
    await Promise.race([indexWrite, new Promise((r) => setTimeout(r, indexTimeoutMs))]);
    for (const stale of [...expired, ...ordered.slice(MAX_CHECKPOINTS)]) {
      await this.deleteFile(stale.id);
    }
  }
  async load(id, model, workspaceRoot3) {
    if (!validId(id)) return void 0;
    await this.mutations;
    const envelope = await this.readEnvelope(id);
    const normRoot = (v) => {
      if (typeof v !== "string" || !v) return "";
      const trimmed = v.replace(/[\\/]+$/, "");
      return process.platform === "win32" ? trimmed.replace(/\//g, "\\").toLowerCase() : trimmed;
    };
    if (!envelope || envelope.model !== model || normRoot(envelope.workspaceRoot) !== normRoot(workspaceRoot3)) return void 0;
    if (Date.now() - envelope.savedAt > MAX_CHECKPOINT_AGE_MS) {
      await this.delete(id);
      return void 0;
    }
    return { id, checkpoint: envelope.checkpoint };
  }
  delete(id) {
    return this.change(() => this.deleteNow(id));
  }
  async deleteNow(id) {
    if (!validId(id)) return;
    await this.deleteFile(id);
    const current = asIndex(this.context.workspaceState.get(CHECKPOINT_INDEX_KEY));
    const next = current.filter((entry) => entry.id !== id);
    if (next.length !== current.length) {
      const indexWrite = Promise.resolve(this.context.workspaceState.update(CHECKPOINT_INDEX_KEY, next)).catch((error2) => {
        this.output.appendLine(`[checkpoint] failed to update index after deleting ${id}: ${error2 instanceof Error ? error2.message : String(error2)}`);
      });
      const indexTimeoutMs = (globalThis.__ocSourceUpdateDraining || globalThis.__ocUpdatingShutdown) ? 250 : 1500;
      await Promise.race([indexWrite, new Promise((r) => setTimeout(r, indexTimeoutMs))]);
    }
  }
  async readEnvelope(id) {
    try {
      const localRoot = this.context.globalStorageUri?.scheme === "file" ? this.context.globalStorageUri.fsPath : "";
      let bytes;
      if (localRoot) {
        bytes = await fsCp.readFile(pathCp.join(localRoot, CHECKPOINT_DIRECTORY, `${id}.json`));
      } else {
        const uri = vscode17.Uri.joinPath(this.context.globalStorageUri, CHECKPOINT_DIRECTORY, `${id}.json`);
        bytes = await vscode17.workspace.fs.readFile(uri);
      }
      if (bytes.byteLength > MAX_CHECKPOINT_BYTES) return void 0;
      const value = JSON.parse(Buffer.from(bytes).toString("utf8"));
      if (!value || typeof value !== "object" || Array.isArray(value)) return void 0;
      const row = value;
      if (row.version !== 1 || row.id !== id || !validCheckpoint(row.checkpoint)) return void 0;
      if (typeof row.model !== "string" || typeof row.workspaceRoot !== "string" || typeof row.savedAt !== "number") return void 0;
      return row;
    } catch (error2) {
      if (error2?.code === "ENOENT" || (error2 instanceof vscode17.FileSystemError && error2.code === "FileNotFound")) return void 0;
      this.output.appendLine(`[checkpoint] failed to read ${id}: ${error2 instanceof Error ? error2.message : String(error2)}`);
      return void 0;
    }
  }
  async deleteFile(id) {
    try {
      const localRoot = this.context.globalStorageUri?.scheme === "file" ? this.context.globalStorageUri.fsPath : "";
      if (localRoot) {
        await fsCp.rm(pathCp.join(localRoot, CHECKPOINT_DIRECTORY, `${id}.json`), { force: true });
        return;
      }
      const uri = vscode17.Uri.joinPath(this.context.globalStorageUri, CHECKPOINT_DIRECTORY, `${id}.json`);
      await vscode17.workspace.fs.delete(uri);
    } catch (error2) {
      if (error2?.code === "ENOENT" || (error2 instanceof vscode17.FileSystemError && error2.code === "FileNotFound")) return;
      this.output.appendLine(`[checkpoint] failed to delete ${id}: ${error2 instanceof Error ? error2.message : String(error2)}`);
    }
  }
};
export { validId, asIndex, validCheckpoint, vscode17, CHECKPOINT_INDEX_KEY, CHECKPOINT_DIRECTORY, MAX_CHECKPOINTS, MAX_CHECKPOINT_AGE_MS, MAX_CHECKPOINT_BYTES, ALLDE_CHECKPOINT_ID_METADATA_KEY, ALLDE_CHECKPOINT_RECOVERABLE_METADATA_KEY, ALLDE_CHECKPOINT_REASON_METADATA_KEY, AgentCheckpointStore };
