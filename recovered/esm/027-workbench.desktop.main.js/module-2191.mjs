// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widget/input/modelPicker/modelPickerConfiguration.ts
import { localize } from "./module-0001.mjs";
import { formatTokenCount } from "./module-0040.mjs";
import { renderIcon } from "./module-0467.mjs";
import { Codicon } from "./module-0085.mjs";
import { $, getActiveElement, isHTMLElement, reset } from "./module-0075.mjs";
import { withChatInputPickerMotion } from "./module-2096.mjs";
import { createKeepOpenPickerDelegate } from "./module-2058.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { TelemetryTrustedValue } from "./module-0885.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IActionWidgetService } from "./module-0553.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { IQuickInputService } from "./module-0536.mjs";
import { IFileDialogService } from "./module-0267.mjs";



// src/vs/workbench/contrib/chat/browser/widget/input/modelPicker/modelPickerConfiguration.ts
var ModelPickerConfiguration = class {
  constructor(_host, _actionWidgetService, _telemetryService, _quickInputService, _fileDialogService) {
    this._fileDialogService = _fileDialogService;
    this._host = _host;
    this._actionWidgetService = _actionWidgetService;
    this._telemetryService = _telemetryService;
    this._quickInputService = _quickInputService;
  }
  renderButton(button, compact2, noModelsAvailable) {
    const model = this._host.getSelectedModel();
    const effortConfig = this._getConfigProperty("navigation");
    const speedConfig = this._getConfigProperty("speed");
    const tokensConfig = this._getConfigProperty("tokens");
    const ocToggles = this._ocToggleProperties();
    const ocParams = this._ocParamProperties();
    if (!model || noModelsAvailable || !effortConfig && !speedConfig && !tokensConfig && !ocToggles.length && !ocParams.length) {
      button.style.display = "none";
      return;
    }
    const labelParts = [];
    const ariaParts = [];
    if (effortConfig && effortConfig.value !== void 0) {
      const enumIndex = effortConfig.schema.enum?.indexOf(effortConfig.value) ?? -1;
      const effortLabel = enumIndex >= 0 && effortConfig.schema.enumItemLabels?.[enumIndex] ? effortConfig.schema.enumItemLabels[enumIndex] : String(effortConfig.value);
      labelParts.push(compact2 || !!effortConfig.schema.title ? effortLabel : localize(12556, null, effortLabel));
      ariaParts.push(effortConfig.schema.title ? localize(12557, null, effortConfig.schema.title, effortLabel) : localize(12555, null, effortLabel));
    }
    if (speedConfig && speedConfig.value !== void 0) {
      const enumIndex = speedConfig.schema.enum?.indexOf(speedConfig.value) ?? -1;
      const speedLabel = enumIndex >= 0 && speedConfig.schema.enumItemLabels?.[enumIndex] ? speedConfig.schema.enumItemLabels[enumIndex] : String(speedConfig.value);
      labelParts.push(compact2 ? speedLabel : localize(12559, null, speedLabel));
      ariaParts.push(localize(12558, null, speedLabel));
    }
    for (const t of ocToggles) {
      if (t.value !== "on") continue;
      labelParts.push(t.schema.title ?? t.key);
      ariaParts.push(t.schema.title ?? t.key);
    }
    // AllDe model-param-config-20261208: 快捷栏配置的当前值（没有思考强度时显示在按钮上）
    for (const p of ocParams) {
      const v = this._ocParamShown(p);
      if (!v) continue;
      ariaParts.push((p.schema.title ?? p.key) + " " + v);
      if (!effortConfig) labelParts.push(v);
    }
    if (tokensConfig && tokensConfig.value !== void 0 && !compact2) {
      const enumIndex = tokensConfig.schema.enum?.indexOf(tokensConfig.value) ?? -1;
      const tokensLabel = enumIndex >= 0 && tokensConfig.schema.enumItemLabels?.[enumIndex] ? tokensConfig.schema.enumItemLabels[enumIndex] : formatTokenCount(Number(tokensConfig.value));
      labelParts.push(tokensLabel);
      ariaParts.push(localize(12560, null, tokensLabel));
    }
    if (!labelParts.length) {
      const fallbackLabel = effortConfig?.schema.title ?? speedConfig?.schema.title ?? tokensConfig?.schema.title ?? localize(12554, null);
      labelParts.push(fallbackLabel);
      ariaParts.push(fallbackLabel);
    }
    const ocEffortText = effortConfig && effortConfig.value !== void 0 ? labelParts[0] : labelParts.join(" ");
    const nextLabelText = ocEffortText || "额外配置";
    const firstChild = button.firstElementChild;
    if (firstChild && button.childNodes.length === 1 && firstChild.classList?.contains("chat-input-picker-label")) {
      if (firstChild.textContent !== nextLabelText) {
        firstChild.textContent = nextLabelText;
      }
    } else {
      reset(button, $("span.chat-input-picker-label", void 0, nextLabelText));
    }
    button.style.width = "auto";
    button.style.minWidth = "0";
    button.style.padding = "0 6px";
    if (button.parentElement) button.parentElement.style.columnGap = "0px";
    button.style.display = "";
    button.ariaLabel = ariaParts.join(", ");
  }
  show(button, focusGroup) {
    if (this._host.isDisabled() || !button || !this._host.getSelectedModel()) {
      return;
    }
    if (!focusGroup && button.getAttribute("aria-expanded") === "true" && this._actionWidgetService.isVisible) {
      this._actionWidgetService.hide(true);
      return;
    }
    const items = this._buildItems();
    if (!items.length) {
      return;
    }
    const previouslyFocusedElement = getActiveElement();
    // AllDe dropdown-unify-20261210: 「思考强度」就是统一下拉行为的基准（module-2058 createKeepOpenPickerDelegate）：选完不关、原位刷新；
    // 这里每一项都保持打开（选择文件 / 填写内容的项在自己的 run 里先关掉下拉再弹输入框）
    let open = true;
    const delegate = createKeepOpenPickerDelegate(this._actionWidgetService, {
      rebuild: () => this._buildItems(),
      isOpen: () => open,
      keepOpen: () => true,
      onHide: () => {
        open = false;
        button.setAttribute("aria-expanded", "false");
        if (isHTMLElement(previouslyFocusedElement)) {
          previouslyFocusedElement.focus();
        }
      }
    });
    button.setAttribute("aria-expanded", "true");
    const showCacheBreakHint = this._host.shouldShowCacheBreakHint();
    this._actionWidgetService.show(
      "ChatModelConfigPicker",
      false,
      items,
      delegate,
      button,
      void 0,
      [],
      {
        isChecked: (element) => element.kind === "action" /* Action */ ? !!element.item?.checked : void 0,
        getRole: (element) => element.kind === "action" /* Action */ ? "menuitemradio" : "separator",
        getWidgetRole: () => "menu"
      },
      withChatInputPickerMotion({
        headerText: showCacheBreakHint ? localize(12552, null) : void 0,
        headerIcon: showCacheBreakHint ? Codicon.info : void 0,
        headerLink: showCacheBreakHint ? this._host.getCacheBreakLearnMoreLink() : void 0,
        headerDismiss: showCacheBreakHint ? this._host.dismissCacheBreakHint : void 0,
        reserveSubmenuSpace: false
      })
    );
    if (focusGroup) {
      const groupItem = items.find((item) => item.kind === "action" /* Action */ && item.item?.id?.startsWith(`${focusGroup}.`));
      if (groupItem?.kind === "action" /* Action */ && groupItem.item) {
        this._actionWidgetService.focusItemById(groupItem.item.id);
      }
    }
  }
  // AllDe model-param-config-20261208: 参数配置（group=ocParam）。快捷栏只显示勾了「显示在聊天框快捷栏」且满足显示条件的项；
  // 控件：单选（列表）、多选 / 开关（滑块）、数字（档位少时列表，否则输入框）、文本 / 多行 / JSON（输入框）、图片或文件（选择文件 / 填网址）
  _ocParamAll() {
    const model = this._host.getSelectedModel();
    const props = model?.metadata.configurationSchema?.properties;
    if (!props) return [];
    const currentConfig = this._host.getConfigurationAccess().getModelConfiguration(model.identifier) ?? {};
    const all = [];
    for (const [key3, propSchema] of Object.entries(props)) {
      if (propSchema.group !== "ocParam") continue;
      all.push({ key: key3, value: propSchema.ocQuick === false ? propSchema.default : currentConfig[key3] ?? propSchema.default, schema: propSchema });
    }
    const eff = props.reasoningEffort;
    let reasoning = [];
    if (eff) {
      const v = currentConfig.reasoningEffort ?? eff.default;
      const ix = eff.enum?.indexOf(v) ?? -1;
      reasoning = [v, ix >= 0 ? eff.enumItemLabels?.[ix] : void 0, ix >= 0 ? eff.ocTierValues?.[ix] : void 0].filter((x) => x !== void 0 && x !== null && x !== "").map(String);
    }
    const byId = new Map(all.map((p) => [p.schema.ocItemId, p]));
    const visiting = new Set();
    const visible = (p) => {
      const when = p.schema.ocWhen;
      if (!Array.isArray(when) || !when.length || visiting.has(p.key)) return true;
      visiting.add(p.key);
      try {
        for (const c of when) {
          let have;
          if (c.ref === "reasoning") have = reasoning;
          else {
            const o = byId.get(c.ref);
            if (!o || !visible(o)) have = [];
            else {
              const r = String(o.value ?? "");
              if (o.schema.ocControl === "multi") {
                try { have = JSON.parse(r || "[]").map(String); } catch { have = []; }
              } else if (o.schema.ocControl === "switch") have = r === "true" ? ["true", "on", "\u5f00"] : ["false", "off", "\u5173"];
              else have = r ? [r] : [];
            }
          }
          const want = String(c.value ?? "").split(/[,，]/).map((x) => x.trim()).filter(Boolean);
          const hit = have.some((x) => want.includes(x));
          const ok = c.op === "set" ? have.length > 0 : c.op === "unset" ? have.length === 0 : c.op === "ne" || c.op === "nin" ? !hit : hit;
          if (!ok) return false;
        }
        return true;
      } finally {
        visiting.delete(p.key);
      }
    };
    return all.map((p) => ({ ...p, visible: visible(p) }));
  }
  _ocParamProperties() {
    return this._ocParamAll().filter((p) => p.visible && p.schema.ocQuick !== false);
  }
  _ocParamShown(p) {
    const s = p.schema, raw = String(p.value ?? "");
    if (s.ocControl === "switch") return raw === "true" ? s.title ?? p.key : "";
    if (!raw) return "";
    if (s.ocControl === "single") {
      const ix = s.enum?.indexOf(raw) ?? -1;
      return ix >= 0 && s.enumItemLabels?.[ix] ? String(s.enumItemLabels[ix]) : raw;
    }
    if (s.ocControl === "multi") {
      try { return JSON.parse(raw).map((v) => s.ocOptions?.find((o) => o.value === v)?.label ?? v).join("\u3001"); } catch { return raw; }
    }
    if (s.ocControl === "number") return raw + (s.ocUnit || "");
    if (s.ocControl === "file") return /^data:/i.test(raw) ? "\u5df2\u9009\u6587\u4ef6" : raw.split(/[\\/]/).pop();
    if (s.ocControl === "json") return "";
    return raw.length > 12 ? raw.slice(0, 12) + "\u2026" : raw;
  }
  async _ocSetParam(p, value) {
    const model = this._host.getSelectedModel();
    if (!model) return;
    await this._host.getConfigurationAccess().setModelConfiguration(model.identifier, { [p.key]: value });
  }
  async _ocPromptParam(p) {
    const s = p.schema;
    const ctl = s.ocControl;
    const range = ctl === "number" && (s.ocMin !== void 0 || s.ocMax !== void 0) ? `\uff08${s.ocMin ?? ""} \u2013 ${s.ocMax ?? ""}${s.ocUnit ? " " + s.ocUnit : ""}\uff09` : "";
    const multiline = ctl === "textarea";
    const value = await this._quickInputService?.input({
      title: (s.title ?? p.key) + range,
      value: multiline ? String(p.value ?? "").replace(/\n/g, "\\n") : String(p.value ?? ""),
      prompt: (s.description ? s.description + "\uff1b" : "") + (multiline ? "\u7528 \\n \u8868\u793a\u6362\u884c\uff1b" : "") + (ctl === "file" ? "\u586b\u672c\u5730\u8def\u5f84\u6216\u7f51\u5740\uff1b" : "") + "\u7559\u7a7a = \u4e0d\u53d1\u9001\u8fd9\u4e2a\u53c2\u6570",
      validateInput: async (v) => {
        const t = String(v ?? "").trim();
        if (!t) return s.ocRequired ? "\u8fd9\u4e00\u9879\u662f\u5fc5\u586b\u7684" : void 0;
        if (ctl === "number") {
          const n = Number(t);
          if (!Number.isFinite(n)) return "\u8bf7\u8f93\u5165\u6570\u5b57";
          if (s.ocMin !== void 0 && n < s.ocMin) return "\u4e0d\u80fd\u5c0f\u4e8e " + s.ocMin;
          if (s.ocMax !== void 0 && n > s.ocMax) return "\u4e0d\u80fd\u5927\u4e8e " + s.ocMax;
        }
        if (ctl === "json") {
          try { JSON.parse(t); } catch { return "\u4e0d\u662f\u5408\u6cd5\u7684 JSON"; }
        }
        return void 0;
      }
    });
    if (value === void 0) return;
    await this._ocSetParam(p, multiline ? String(value).replace(/\\n/g, "\n").trim() : String(value).trim());
  }
  async _ocPickFile(p) {
    const s = p.schema;
    const acc = String(s.ocAccept || "");
    const exts = /image/.test(acc) ? ["png", "jpg", "jpeg", "webp", "gif", "bmp"] : /video/.test(acc) ? ["mp4", "webm", "mov"] : /audio/.test(acc) ? ["mp3", "wav", "ogg", "m4a", "flac"] : void 0;
    const uris = await this._fileDialogService?.showOpenDialog({ canSelectFiles: true, canSelectFolders: false, canSelectMany: false, title: s.title ?? p.key, filters: exts ? [{ name: s.title ?? p.key, extensions: exts }] : void 0 });
    const uri = uris?.[0];
    if (uri) await this._ocSetParam(p, uri.fsPath || uri.path);
  }
  // AllDe model-tiers: 额外配置开关（每项一个滑块，可同时开多个）
  _ocToggleProperties() {
    const model = this._host.getSelectedModel();
    const props = model?.metadata.configurationSchema?.properties;
    if (!props) return [];
    const currentConfig = this._host.getConfigurationAccess().getModelConfiguration(model.identifier) ?? {};
    const out = [];
    for (const [key3, propSchema] of Object.entries(props)) {
      if (propSchema.group !== "ocToggle") continue;
      out.push({ key: key3, value: currentConfig[key3] ?? propSchema.default, schema: propSchema });
    }
    return out;
  }
  _getConfigProperty(group2) {
    const model = this._host.getSelectedModel();
    if (!model) {
      return void 0;
    }
    const schema10 = model.metadata.configurationSchema;
    if (!schema10?.properties) {
      return void 0;
    }
    const configurationAccess = this._host.getConfigurationAccess();
    const currentConfig = configurationAccess.getModelConfiguration(model.identifier) ?? {};
    for (const [key3, propSchema] of Object.entries(schema10.properties)) {
      if (propSchema.group !== group2 || !propSchema.enum?.length) {
        continue;
      }
      return { key: key3, value: currentConfig[key3] ?? propSchema.default, schema: propSchema };
    }
    return void 0;
  }
  _buildItems() {
    const model = this._host.getSelectedModel();
    if (!model) {
      return [];
    }
    const modelIdentifier = model.identifier;
    const configurationAccess = this._host.getConfigurationAccess();
    const items = [];
    const defaultLabel = localize(12563, null);
    const appendConfigSection = (group2, fallbackHeaderLabel, formatValueLabel, logChange) => {
      const config = this._getConfigProperty(group2);
      if (!config) {
        return;
      }
      const previousValue = String(config.value ?? "");
      const enumValues = config.schema.enum ?? [];
      if (items.length) {
        items.push({ kind: "separator" /* Separator */ });
      }
      items.push({ kind: "header" /* Header */, label: config.schema.title ?? fallbackHeaderLabel });
      for (let index2 = 0; index2 < enumValues.length; index2++) {
        const value2 = enumValues[index2];
        const isDefault = value2 === config.schema.default;
        const displayLabel = formatValueLabel(value2, config.schema.enumItemLabels?.[index2]);
        const enumDescription = config.schema.enumDescriptions?.[index2];
        const ariaDescriptionParts = [isDefault ? defaultLabel : void 0, enumDescription].filter((part) => !!part);
        const checked = config.value === value2;
        items.push({
          item: {
            id: `${group2}.${value2}`,
            enabled: true,
            checked,
            class: void 0,
            tooltip: enumDescription ?? "",
            label: displayLabel,
            run: () => {
              logChange(value2, previousValue, config.key);
              return configurationAccess.setModelConfiguration(modelIdentifier, { [config.key]: value2 });
            }
          },
          kind: "action" /* Action */,
          className: "chat-model-picker-config-option",
          label: displayLabel,
          description: isDefault ? defaultLabel : void 0,
          ariaDescription: ariaDescriptionParts.length ? ariaDescriptionParts.join(", ") : void 0,
          hover: enumDescription ? { content: enumDescription } : void 0,
          group: { title: "", icon: ThemeIcon.fromId(checked ? Codicon.check.id : Codicon.blank.id) },
          hideIcon: false
        });
      }
    };
    appendConfigSection(
      "navigation",
      localize(12553, null),
      (value2, enumLabel) => enumLabel ?? String(value2),
      (value2, previousValue, key3) => this._telemetryService.publicLog2("chat.thinkingEffortChange", {
        model: model.metadata.vendor === "copilot" ? new TelemetryTrustedValue(modelIdentifier) : "unknown",
        // Third-party providers choose their own property keys, so only
        // first-party ones are reported as a controlled vocabulary.
        property: model.metadata.vendor === "copilot" ? key3 : "unknown",
        fromValue: previousValue,
        toValue: String(value2)
      })
    );
    appendConfigSection(
      "speed",
      localize(12561, null),
      (value2, enumLabel) => enumLabel ?? String(value2),
      (value2, previousValue) => this._telemetryService.publicLog2("chat.speedTierChange", {
        model: model.metadata.vendor === "copilot" ? new TelemetryTrustedValue(modelIdentifier) : "unknown",
        fromValue: previousValue,
        toValue: String(value2)
      })
    );
    const ocToggles = this._ocToggleProperties();
    if (ocToggles.length) {
      if (items.length) items.push({ kind: "separator" /* Separator */ });
      items.push({ kind: "header" /* Header */, label: "额外配置" });
      for (const t of ocToggles) {
        const label = t.schema.title ?? t.key;
        const isOn = t.value === "on";
        const flip = (next) => configurationAccess.setModelConfiguration(modelIdentifier, { [t.key]: next ? "on" : "off" });
        items.push({
          item: { id: `ocToggle.${t.key}`, enabled: true, class: void 0, tooltip: t.schema.description ?? "", label, run: () => flip(!isOn) },
          kind: "action" /* Action */,
          className: "chat-model-picker-config-option",
          label,
          hover: t.schema.description ? { content: t.schema.description } : void 0,
          group: { title: "", icon: ThemeIcon.fromId(Codicon.blank.id) },
          hideIcon: true,
          standaloneToggle: { label, checked: isOn, onChange: async (checked) => { try { const p = flip(checked); if (p && typeof p.then === "function") { this._actionWidgetService.updateItems?.(this._buildItems(), `ocToggle.${t.key}`, true); await p; } } finally { this._actionWidgetService.updateItems?.(this._buildItems(), `ocToggle.${t.key}`, true); } } }
        });
      }
    }
    // AllDe model-param-config-20261208: 参数配置的各类控件
    for (const p of this._ocParamProperties()) {
      const s = p.schema, ctl = s.ocControl;
      const title = (s.title ?? p.key) + (s.ocRequired ? "\uff08\u5fc5\u586b\uff09" : "");
      const cur = String(p.value ?? "");
      const hover = s.description ? { content: s.description } : void 0;
      const hide = () => this._actionWidgetService.hide?.();
      const act = (id, label, run, icon, description) => items.push({
        item: { id: `ocParam.${p.key}.${id}`, enabled: true, class: void 0, tooltip: s.description ?? "", label, run },
        kind: "action" /* Action */,
        className: "chat-model-picker-config-option",
        label,
        description,
        hover,
        group: { title: "", icon: ThemeIcon.fromId(icon) },
        hideIcon: false
      });
      const toggleItem = (id, label, checked, onChange, tooltip) => items.push({
        item: { id: `ocParam.${p.key}.${id}`, enabled: true, class: void 0, tooltip: tooltip ?? s.description ?? "", label, run: () => onChange(!checked) },
        kind: "action" /* Action */,
        className: "chat-model-picker-config-option",
        label,
        hover,
        group: { title: "", icon: ThemeIcon.fromId(Codicon.blank.id) },
        hideIcon: true,
        standaloneToggle: { label, checked, onChange: async (on) => { try { const p = onChange(on); if (p && typeof p.then === "function") { this._actionWidgetService.updateItems?.(this._buildItems(), `ocParam.${p.key}.${id}`, true); await p; } } finally { this._actionWidgetService.updateItems?.(this._buildItems(), `ocParam.${p.key}.${id}`, true); } } }
      });
      if (items.length) items.push({ kind: "separator" /* Separator */ });
      if (ctl === "switch") {
        toggleItem("switch", title, cur === "true", (on) => this._ocSetParam(p, on ? "true" : "false"));
        continue;
      }
      items.push({ kind: "header" /* Header */, label: title });
      const listValues = (vals) => {
        for (const [v, shown] of vals) {
          const checked = cur === String(v);
          act(`v.${v}`, shown, () => this._ocSetParam(p, String(v)), checked ? Codicon.check.id : Codicon.blank.id, String(v) === String(s.default ?? "") && String(v) !== "" ? defaultLabel : void 0);
        }
      };
      if (ctl === "single") {
        listValues((s.enum ?? []).map((v, i) => [v, String(s.enumItemLabels?.[i] ?? v)]));
        continue;
      }
      if (ctl === "multi") {
        let sel = [];
        try { sel = JSON.parse(cur || "[]"); } catch {}
        for (const o of s.ocOptions ?? []) {
          toggleItem(`m.${o.value}`, o.label, sel.includes(o.value), async (on) => {
            const next = (s.ocOptions ?? []).map((x) => x.value).filter((v) => v === o.value ? on : sel.includes(v));
            await this._ocSetParam(p, next.length ? JSON.stringify(next) : "");
          }, "\u53c2\u6570\u503c " + o.value);
        }
        continue;
      }
      if (ctl === "number" && s.ocMin !== void 0 && s.ocMax !== void 0 && s.ocStep > 0 && (s.ocMax - s.ocMin) / s.ocStep <= 11) {
        const vals = [];
        for (let k = 0, v = s.ocMin; v <= s.ocMax + 1e-9 && k < 12; k++, v = Math.round((s.ocMin + s.ocStep * k) * 1e6) / 1e6) vals.push([String(v), String(v) + (s.ocUnit || "")]);
        listValues(vals);
        if (cur && !s.ocRequired) act("clear", "\u6e05\u9664\uff08\u4e0d\u53d1\u9001\uff09", () => this._ocSetParam(p, ""), Codicon.close.id);
        continue;
      }
      if (ctl === "file") {
        act("pick", cur ? `${this._ocParamShown(p)}\uff08\u91cd\u65b0\u9009\u62e9\uff09` : "\u9009\u62e9\u6587\u4ef6\u2026", async () => { hide(); await this._ocPickFile(p); }, (Codicon.folder ?? Codicon.edit).id);
        act("url", "\u586b\u5199\u8def\u5f84\u6216\u7f51\u5740\u2026", async () => { hide(); await this._ocPromptParam(p); }, (Codicon.link ?? Codicon.edit).id);
        if (cur) act("clear", "\u6e05\u9664", () => this._ocSetParam(p, ""), Codicon.close.id);
        continue;
      }
      const shown = this._ocParamShown(p) || (ctl === "json" && cur ? cur.slice(0, 24) : "");
      act("edit", cur ? `${shown}\uff08\u70b9\u6b64\u4fee\u6539\uff09` : "\u672a\u8bbe\u7f6e\uff08\u70b9\u6b64\u8f93\u5165\uff09", async () => { hide(); await this._ocPromptParam(p); }, Codicon.edit.id);
      if (cur && !s.ocRequired) act("clear", "\u6e05\u9664\uff08\u4e0d\u53d1\u9001\uff09", () => this._ocSetParam(p, ""), Codicon.close.id);
    }
    appendConfigSection(
      "tokens",
      localize(12562, null),
      (value2, enumLabel) => enumLabel ?? formatTokenCount(Number(value2)),
      (value2, previousValue) => this._telemetryService.publicLog2("chat.contextSizeChange", {
        model: model.metadata.vendor === "copilot" ? new TelemetryTrustedValue(modelIdentifier) : "unknown",
        fromValue: previousValue,
        toValue: String(value2)
      })
    );
    return items;
  }
};

ModelPickerConfiguration = __decorateClass([
  __decorateParam(1, IActionWidgetService),
  __decorateParam(2, ITelemetryService),
  __decorateParam(3, IQuickInputService),
  __decorateParam(4, IFileDialogService)
], ModelPickerConfiguration);
export { ModelPickerConfiguration };
