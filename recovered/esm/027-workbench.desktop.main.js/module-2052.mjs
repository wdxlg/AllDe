// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widget/input/chatModelConfigurationStore.ts
import { Disposable } from "./module-0012.mjs";
import { Emitter } from "./module-0017.mjs";
import { computeStoredConfiguration, extractSchemaDefaults, filterConfigurationToSchema, resolveModelConfiguration } from "./module-2051.mjs";
import { equals4 } from "./module-0098.mjs";
import { createModelConfigurationActions } from "./module-0967.mjs";


// src/vs/workbench/contrib/chat/browser/widget/input/chatModelConfigurationStore.ts
var ChatModelConfigurationStore = class extends Disposable {
  constructor(getStorageKey, languageModelsService, storageService, sessionModel = () => undefined, isSessionScoped = () => false) {
    super();
    this.sessionModel = sessionModel;
    this.isSessionScoped = isSessionScoped;
    this.sessionOnly = new WeakMap();
    this._fallbackSessionHolder = {};
    this.getStorageKey = getStorageKey;
    this.languageModelsService = languageModelsService;
    this.storageService = storageService;
    this._overrides = /* @__PURE__ */ new Map();
    this._onDidChange = this._register(new Emitter());
    this.onDidChange = this._onDidChange.event;
    this._register(this.languageModelsService.onDidChangeLanguageModels(() => {
      const holder = this.sessionModel();
      const sessionMap = holder ? this.sessionOnly.get(holder) : void 0;
      if (sessionMap) {
        for (const [modelId, entry] of [...sessionMap]) {
          const metadata = this.languageModelsService.lookupLanguageModel(modelId);
          if (!metadata) continue;
          const schemaDefaults = this._schemaDefaults(modelId);
          const filtered = filterConfigurationToSchema(entry, metadata.configurationSchema);
          const nextScoped = { ...schemaDefaults, ...filtered };
          if (!equals4(entry, nextScoped)) {
            sessionMap.set(modelId, nextScoped);
            this._onDidChange.fire(modelId);
          }
        }
      }
      if (this._overrides.size === 0) {
        return;
      }
      const bucket = this._readBucket();
      for (const [modelId, override] of [...this._overrides]) {
        const metadata = this.languageModelsService.lookupLanguageModel(modelId);
        const schemaDefaults = this._schemaDefaults(modelId);
        const filteredOverride = metadata?.configurationSchema ? filterConfigurationToSchema(override, metadata.configurationSchema) : override;
        const nextOverride = Object.keys(filteredOverride).length === 0 ? resolveModelConfiguration(bucket[modelId], schemaDefaults, this.languageModelsService.getModelConfiguration(modelId)) : { ...schemaDefaults, ...filteredOverride };
        if (!equals4(override, nextOverride)) {
          this._overrides.set(modelId, nextOverride);
          if (!this.isSessionScoped()) {
            this._onDidChange.fire(modelId);
          }
        }
      }
    }));
  }
  _seedExternalSnapshot(modelId) {
    const metadata = this.languageModelsService.lookupLanguageModel(modelId);
    const schema = metadata?.configurationSchema;
    const rawBucket = this._readBucket()[modelId];
    const bucketEntry = rawBucket ? (schema ? filterConfigurationToSchema(rawBucket, schema) : rawBucket) : void 0;
    const schemaDefaults = this._schemaDefaults(modelId);
    const rawGlobal = this.languageModelsService.getModelConfiguration(modelId);
    const globalConfig = rawGlobal ? (schema ? filterConfigurationToSchema(rawGlobal, schema) : rawGlobal) : void 0;
    return resolveModelConfiguration(bucketEntry, schemaDefaults, globalConfig);
  }
  snapshotSessionModel(modelId) {
    const holder = this.sessionModel();
    if (!holder || !modelId) return;
    let map = this.sessionOnly.get(holder);
    if (!map) this.sessionOnly.set(holder, map = new Map());
    if (!map.has(modelId)) {
      const current = this._overrides.get(modelId) ?? this._seedExternalSnapshot(modelId);
      map.set(modelId, { ...current });
    }
  }
  getModelConfiguration(modelId) {
    const holder = this.sessionModel() ?? (this.isSessionScoped?.() ? this._fallbackSessionHolder : void 0);
    if (holder) {
      const existing = this.sessionOnly.get(holder)?.get(modelId);
      if (existing) {
        return Object.keys(existing).length > 0 ? existing : void 0;
      }
      if (this.isSessionScoped()) {
        let map = this.sessionOnly.get(holder);
        if (!map) this.sessionOnly.set(holder, map = new Map());
        const seeded = this._seedExternalSnapshot(modelId);
        map.set(modelId, seeded);
        return Object.keys(seeded).length > 0 ? seeded : void 0;
      }
    }
    let override = this._overrides.get(modelId);
    if (!override) {
      override = this._seedExternalSnapshot(modelId);
      this._overrides.set(modelId, override);
    }
    return Object.keys(override).length > 0 ? override : void 0;
  }
  setSessionOnly(modelId, values) {
    const metadata = this.languageModelsService.lookupLanguageModel(modelId);
    const next = metadata ? filterConfigurationToSchema(values, metadata.configurationSchema) : { ...values };
    const holder = this.sessionModel();
    if (!holder) return false;
    let map = this.sessionOnly.get(holder);
    if (!map) this.sessionOnly.set(holder, map = new Map());
    const merged = { ...this._schemaDefaults(modelId), ...next };
    if (equals4(map.get(modelId), merged)) return true;
    map.set(modelId, merged);
    this._onDidChange.fire(modelId);
    return true;
  }
  async setModelConfiguration(modelId, values) {
    if (this.isSessionScoped()) {
      const holder = this.sessionModel() ?? this._fallbackSessionHolder;
      const schemaDefaults = this._schemaDefaults(modelId);
      const current = this.getModelConfiguration(modelId) ?? {};
      const stored = computeStoredConfiguration(current, values, schemaDefaults);
      const nextScoped = { ...schemaDefaults, ...stored };
      let map = this.sessionOnly.get(holder);
      if (!map) this.sessionOnly.set(holder, map = new Map());
      if (equals4(map.get(modelId), nextScoped)) {
        return;
      }
      map.set(modelId, nextScoped);
      this._onDidChange.fire(modelId);
      return;
    }
    const holder = this.sessionModel();
    const sessionMap = holder ? this.sessionOnly.get(holder) : void 0;
    const hadSessionEntry = Boolean(sessionMap?.has(modelId));
    const baseCurrent = hadSessionEntry ? sessionMap.get(modelId) : void 0;
    if (hadSessionEntry) {
      sessionMap.delete(modelId);
    }
    const changed = this._applyLocalModelConfiguration(modelId, values, baseCurrent);
    if (!changed) {
      if (hadSessionEntry) {
        this._onDidChange.fire(modelId);
      }
      return;
    }
    await this.languageModelsService.setModelConfiguration(modelId, values);
  }
  _applyLocalModelConfiguration(modelId, values, baseCurrent) {
    const schemaDefaults = this._schemaDefaults(modelId);
    const current = baseCurrent ?? this._overrides.get(modelId) ?? this._seedExternalSnapshot(modelId);
    const stored = computeStoredConfiguration(current, values, schemaDefaults);
    const nextOverride = { ...schemaDefaults, ...stored };
    const bucket = this._readBucket();
    if (equals4(this._overrides.get(modelId), nextOverride) && equals4(bucket[modelId], stored)) {
      return false;
    }
    this._overrides.set(modelId, nextOverride);
    bucket[modelId] = stored;
    this._writeBucket(bucket);
    this._onDidChange.fire(modelId);
    return true;
  }
  getModelConfigurationActions(modelId) {
    return createModelConfigurationActions(
      this.languageModelsService.lookupLanguageModel(modelId)?.configurationSchema,
      this.getModelConfiguration(modelId) ?? {},
      (key3, value2) => this.setModelConfiguration(modelId, { [key3]: value2 })
    );
  }
  restoreModelConfiguration(modelId, values) {
    const metadata = this.languageModelsService.lookupLanguageModel(modelId);
    const filtered = metadata ? filterConfigurationToSchema(values, metadata.configurationSchema) : { ...values };
    const holder = this.sessionModel();
    if (holder) {
      let map = this.sessionOnly.get(holder);
      if (!map) this.sessionOnly.set(holder, map = new Map());
      const nextScoped = { ...this._schemaDefaults(modelId), ...filtered };
      if (!equals4(map.get(modelId), nextScoped)) {
        map.set(modelId, nextScoped);
        this._onDidChange.fire(modelId);
      }
      return;
    }
    this._applyLocalModelConfiguration(modelId, filtered);
  }
  /**
   * Drops all in-memory snapshots so the next read re-seeds from the (now
   * different) scoped storage bucket. Call when the owning editor's scope
   * (e.g. session type) changes.
   */
  clear() {
    this._overrides.clear();
  }
  _schemaDefaults(modelId) {
    return extractSchemaDefaults(this.languageModelsService.lookupLanguageModel(modelId)?.configurationSchema);
  }
  _readBucket() {
    const result = /* @__PURE__ */ Object.create(null);
    const raw = this.storageService.get(this.getStorageKey(), -1 /* APPLICATION */);
    if (!raw) {
      return result;
    }
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const [modelId, entry] of Object.entries(parsed)) {
          if (entry && typeof entry === "object" && !Array.isArray(entry)) {
            result[modelId] = entry;
          }
        }
      }
    } catch {
    }
    return result;
  }
  _writeBucket(bucket) {
    const key3 = this.getStorageKey();
    if (Object.keys(bucket).length === 0) {
      this.storageService.remove(key3, -1 /* APPLICATION */);
    } else {
      this.storageService.store(key3, JSON.stringify(bucket), -1 /* APPLICATION */, 0 /* USER */);
    }
  }
};
export { ChatModelConfigurationStore };
