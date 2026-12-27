// AllDe SillyTavern Preset & File Import Runtime
// Supports:
//   1. Unified file detection & parsing (.json SillyTavern Chat Completion Preset, Character Card v2/v3,
//      PNG embedded chara card, AllDe rules JSON, .md / .txt plain text)
//   2. Prompt compilation: prompts[] + prompt_order[] (character_id 100001), marker slots, depth injection,
//      ST macro engine ({{// comment}}, {{trim}}, {{user}}, {{char}}, {{lastUserMessage}}, getvar/setvar, etc.)
//   3. Sampling parameter extraction & protocol-safe mapping (OpenAI Chat / Responses / Anthropic)
//   4. Dual-channel Regex engine (promptOnly before LLM, markdownOnly for UI display with minDepth/maxDepth
//      and automatic st-widget fencing for HTML interactive cards)
//   5. SPreset runtime (ChatSquash, ToolBindings virtual tools, FinalRequestProcessing sandboxed async hook
//      with window.SillyTavern.getContext() shim, OutputPreprocessing + toolCallFormatter)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ST_DEFAULT_ORDER_CHAR_IDS = [100001, 100000];
const ST_MARKER_IDS = new Set([
  'worldInfoBefore', 'worldInfoAfter', 'personaDescription',
  'charDescription', 'charPersonality', 'scenario',
  'dialogueExamples', 'chatHistory', 'enhanceDefinitions', 'nsfw', 'jailbreak', 'main'
]);
const ST_DYNAMIC_MARKER_IDS = new Set([
  'worldInfoBefore', 'worldInfoAfter', 'personaDescription',
  'charDescription', 'charPersonality', 'scenario',
  'dialogueExamples', 'chatHistory'
]);

function safeJsonParse(raw) {
  if (typeof raw !== 'string') return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function stripExt(fileName) {
  const base = path.basename(String(fileName || '导入预设')).trim();
  const ext = path.extname(base);
  return (ext ? base.slice(0, -ext.length) : base).trim() || '导入预设';
}

// Extract SillyTavern Character Card JSON from PNG tEXt/iTXt 'chara' chunk
export function extractCharaFromPng(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 33) return null;
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (buffer[0] !== 0x89 || buffer[1] !== 0x50 || buffer[2] !== 0x4E || buffer[3] !== 0x47) return null;
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buffer.length) break;
    if (type === 'tEXt') {
      const chunk = buffer.subarray(dataStart, dataEnd);
      const nul = chunk.indexOf(0);
      if (nul > 0) {
        const keyword = chunk.toString('latin1', 0, nul).toLowerCase();
        if (keyword === 'chara' || keyword === 'ccv3') {
          const b64 = chunk.toString('utf8', nul + 1).trim();
          const parsed = safeJsonParse(Buffer.from(b64, 'base64').toString('utf8'));
          if (parsed && typeof parsed === 'object') return parsed;
        }
      }
    }
    offset = dataEnd + 4; // skip CRC
  }
  return null;
}

export function isSillyTavernPreset(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (Array.isArray(obj.prompts) && obj.prompts.length > 0) {
    const hasPromptShape = obj.prompts.some(p => p && typeof p === 'object' && typeof p.identifier === 'string');
    if (hasPromptShape) return true;
  }
  if (Array.isArray(obj.prompt_order) && obj.prompt_order.some(o => o && Array.isArray(o.order))) return true;
  return false;
}

export function isSillyTavernCard(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (typeof obj.spec === 'string' && /^chara_card_v[23]/i.test(obj.spec) && obj.data && typeof obj.data === 'object') return true;
  if (typeof obj.name === 'string' && (typeof obj.description === 'string' || typeof obj.personality === 'string' || typeof obj.first_mes === 'string') && !Array.isArray(obj.prompts)) {
    return true;
  }
  return false;
}

export function resolvePromptOrder(preset) {
  const prompts = Array.isArray(preset?.prompts) ? preset.prompts : [];
  const byId = new Map();
  for (const p of prompts) {
    if (p && typeof p.identifier === 'string') byId.set(p.identifier, p);
  }
  const orders = Array.isArray(preset?.prompt_order) ? preset.prompt_order : [];
  let chosen = null;
  for (const cid of ST_DEFAULT_ORDER_CHAR_IDS) {
    chosen = orders.find(o => Number(o?.character_id) === cid && Array.isArray(o.order) && o.order.length > 0);
    if (chosen) break;
  }
  if (!chosen && orders.length > 0) {
    chosen = [...orders].reverse().find(o => Array.isArray(o?.order) && o.order.length > 0) || null;
  }
  const result = [];
  const seen = new Set();
  if (chosen) {
    for (const entry of chosen.order) {
      const id = String(entry?.identifier || '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const p = byId.get(id);
      if (!p) continue;
      const enabled = typeof entry.enabled === 'boolean' ? entry.enabled : (typeof p.enabled === 'boolean' ? p.enabled : true);
      result.push({ ...p, enabled });
    }
  }
  // Append any unreferenced prompts with their own enabled flag (preserve depth-injected items not in order)
  for (const p of prompts) {
    if (!p || typeof p.identifier !== 'string' || seen.has(p.identifier)) continue;
    seen.add(p.identifier);
    result.push({ ...p, enabled: typeof p.enabled === 'boolean' ? p.enabled : false });
  }
  return result;
}

export function extractSPresetConfig(preset) {
  if (!preset || typeof preset !== 'object') return null;
  const fromExt = preset.extensions?.SPreset;
  if (fromExt && typeof fromExt === 'object') return fromExt;
  // Fallback: some presets store SPreset JSON inside a prompt entry named SPresetSettings
  const prompts = Array.isArray(preset.prompts) ? preset.prompts : [];
  const spEntry = prompts.find(p => p && (p.identifier === 'SPresetSettings' || p.name === 'SPresetSettings') && typeof p.content === 'string');
  if (spEntry) {
    const parsed = safeJsonParse(spEntry.content.trim());
    if (parsed && typeof parsed === 'object') return parsed;
  }
  return null;
}

export function extractAllRegexScripts(preset) {
  if (!preset || typeof preset !== 'object') return [];
  const out = [];
  const seen = new Set();
  const pushList = (arr) => {
    if (!Array.isArray(arr)) return;
    for (const r of arr) {
      if (!r || typeof r !== 'object' || typeof r.findRegex !== 'string' || !r.findRegex) continue;
      const key = String(r.id || `${r.scriptName || ''}|${r.findRegex}`);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(r);
    }
  };
  pushList(preset.extensions?.regex_scripts);
  const sp = extractSPresetConfig(preset);
  pushList(sp?.RegexBinding?.regexes);
  return out;
}

export function extractTavernHelperScripts(preset) {
  const scripts = preset?.extensions?.tavern_helper?.scripts;
  return Array.isArray(scripts) ? scripts.filter(s => s && typeof s === 'object' && typeof s.content === 'string') : [];
}

export function buildPresetSummaryMeta(preset) {
  const ordered = resolvePromptOrder(preset);
  const sp = extractSPresetConfig(preset);
  const regexes = extractAllRegexScripts(preset);
  const thScripts = extractTavernHelperScripts(preset);
  const toolBindings = extractSPresetToolBindings(sp).tools;
  const hasFinalReq = Boolean(sp?.FinalRequestProcessing?.enabled && typeof sp?.FinalRequestProcessing?.script === 'string' && sp.FinalRequestProcessing.script.trim());
  const hasOutputPre = Boolean(sp?.OutputPreprocessing?.enabled && (
    (typeof sp?.OutputPreprocessing?.script === 'string' && sp.OutputPreprocessing.script.trim()) ||
    (typeof sp?.OutputPreprocessing?.toolCallFormatter?.script === 'string' && sp.OutputPreprocessing.toolCallFormatter.script.trim()) ||
    sp?.OutputPreprocessing?.consumeToolCalls
  ));
  const hasChatSquash = Boolean(sp?.ChatSquash?.enabled);
  return {
    promptCount: ordered.length,
    enabledCount: ordered.filter(p => p.enabled && !p.marker && p.identifier !== 'SPresetSettings').length,
    regexCount: regexes.length,
    toolBindingCount: toolBindings.length,
    tavernHelperScriptCount: thScripts.length,
    hasSPreset: Boolean(sp),
    hasChatSquash,
    hasFinalRequestScript: hasFinalReq,
    hasOutputPreprocessing: hasOutputPre,
    hasScripts: hasFinalReq || hasOutputPre || thScripts.length > 0,
    sampling: {
      temperature: typeof preset.temperature === 'number' ? preset.temperature : undefined,
      top_p: typeof preset.top_p === 'number' ? preset.top_p : undefined,
      top_k: typeof preset.top_k === 'number' ? preset.top_k : undefined,
      max_tokens: typeof preset.openai_max_tokens === 'number' ? preset.openai_max_tokens : undefined,
      frequency_penalty: typeof preset.frequency_penalty === 'number' ? preset.frequency_penalty : undefined,
      presence_penalty: typeof preset.presence_penalty === 'number' ? preset.presence_penalty : undefined
    },
    prompts: ordered
      .filter(p => p.identifier !== 'SPresetSettings')
      .map(p => ({
        identifier: p.identifier,
        name: String(p.name || p.identifier),
        role: p.role || 'system',
        enabled: Boolean(p.enabled),
        marker: Boolean(p.marker),
        injection_position: Number(p.injection_position || 0),
        injection_depth: Number(p.injection_depth ?? 4),
        length: typeof p.content === 'string' ? p.content.length : 0
      }))
  };
}

export function defaultStConfig(preset) {
  const sp = extractSPresetConfig(preset);
  const th = extractTavernHelperScripts(preset);
  return {
    promptOverrides: {},
    useSampling: true,
    enableRegex: true,
    enableSPreset: Boolean(sp),
    enableScripts: Boolean(sp?.FinalRequestProcessing?.enabled || sp?.OutputPreprocessing?.enabled || th.length > 0),
    enableFrontendWidgets: true,
    userName: '',
    charName: '',
    personaDescription: '',
    charDescription: '',
    charPersonality: '',
    scenario: ''
  };
}

export function buildPersonaPreviewText(preset, name) {
  const meta = buildPresetSummaryMeta(preset);
  const lines = [
    `[SillyTavern 预设] ${name}`,
    `条目：${meta.enabledCount} 启用 / 共 ${meta.promptCount} 条 | 正则：${meta.regexCount} 条 | SPreset 工具：${meta.toolBindingCount} 个 | 扩展脚本：${meta.tavernHelperScriptCount} 个`
  ];
  const s = meta.sampling;
  const sParts = [];
  if (s.temperature !== undefined) sParts.push(`temp=${s.temperature}`);
  if (s.top_p !== undefined) sParts.push(`top_p=${s.top_p}`);
  if (s.top_k !== undefined) sParts.push(`top_k=${s.top_k}`);
  if (s.max_tokens !== undefined) sParts.push(`max_tokens=${s.max_tokens}`);
  if (sParts.length) lines.push(`采样参数：${sParts.join(', ')}`);
  return lines.join('\n');
}

export function parseImportedFile(fileName, rawContent) {
  const baseName = stripExt(fileName);
  const ext = path.extname(String(fileName || '')).toLowerCase();

  // PNG Character Card
  if (Buffer.isBuffer(rawContent) && ext === '.png') {
    const card = extractCharaFromPng(rawContent);
    if (!card) throw new Error('PNG 文件中未检测到 SillyTavern 角色卡元数据（tEXt:chara）。');
    return parseImportedJsonObject(baseName, card);
  }

  const text = Buffer.isBuffer(rawContent) ? rawContent.toString('utf8') : String(rawContent ?? '');
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new Error('导入的文件内容为空。');

  if (ext === '.json' || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = safeJsonParse(trimmed);
    if (parsed && typeof parsed === 'object') {
      return parseImportedJsonObject(baseName, parsed);
    }
  }

  // Plain text / Markdown
  return {
    kind: 'plain',
    name: baseName,
    text: trimmed,
    rules: splitMarkdownToRules(baseName, trimmed),
    rawJson: null,
    meta: null,
    stConfig: null
  };
}

function parseImportedJsonObject(baseName, obj) {
  if (isSillyTavernPreset(obj)) {
    const name = String(obj.name || obj.preset_name || baseName).trim() || baseName;
    const meta = buildPresetSummaryMeta(obj);
    const stConfig = defaultStConfig(obj);
    return {
      kind: 'sillytavern_preset',
      name,
      text: buildPersonaPreviewText(obj, name),
      rules: convertStPresetToRules(obj),
      rawJson: obj,
      meta,
      stConfig
    };
  }
  if (isSillyTavernCard(obj)) {
    const d = obj.data && typeof obj.data === 'object' ? obj.data : obj;
    const name = String(d.name || baseName).trim() || baseName;
    const parts = [];
    if (d.description) parts.push(`## 角色设定\n${String(d.description).trim()}`);
    if (d.personality) parts.push(`## 性格特征\n${String(d.personality).trim()}`);
    if (d.scenario) parts.push(`## 场景背景\n${String(d.scenario).trim()}`);
    if (d.system_prompt) parts.push(`## 系统提示词\n${String(d.system_prompt).trim()}`);
    if (d.mes_example) parts.push(`## 对话示例\n${String(d.mes_example).trim()}`);
    if (d.first_mes) parts.push(`## 开场白参考\n${String(d.first_mes).trim()}`);
    const text = parts.join('\n\n') || JSON.stringify(d, null, 2);
    return {
      kind: 'sillytavern_card',
      name,
      text,
      rules: parts.map((p, i) => {
        const lines = p.split('\n');
        return { name: lines[0].replace(/^#+\s*/, '') || `${name} ${i + 1}`, text: lines.slice(1).join('\n').trim(), enabled: true, scope: 'internal' };
      }),
      rawJson: obj,
      meta: {
        charName: name,
        hasWorldInfo: Boolean(d.character_book?.entries?.length),
        worldInfoCount: Array.isArray(d.character_book?.entries) ? d.character_book.entries.length : 0
      },
      stConfig: {
        charName: name,
        charDescription: String(d.description || ''),
        charPersonality: String(d.personality || ''),
        scenario: String(d.scenario || ''),
        firstMes: String(d.first_mes || ''),
        mesExample: String(d.mes_example || '')
      }
    };
  }
  // AllDe rules export format
  if (Array.isArray(obj.rules)) {
    const name = String(obj.name || baseName).trim() || baseName;
    const rules = obj.rules
      .filter(r => r && typeof r.name === 'string')
      .map(r => ({ name: r.name.trim() || '规则', text: String(r.text || ''), enabled: r.enabled !== false, scope: r.scope || 'all' }));
    const text = rules.filter(r => r.enabled && r.text).map(r => `## ${r.name}\n${r.text}`).join('\n\n') || JSON.stringify(obj, null, 2);
    return { kind: 'allde_rules', name, text, rules, rawJson: obj, meta: null, stConfig: null };
  }
  if (Array.isArray(obj.presets) && obj.presets[0]?.rules) {
    const p0 = obj.presets[0];
    const name = String(p0.name || baseName).trim() || baseName;
    const rules = p0.rules
      .filter(r => r && typeof r.name === 'string')
      .map(r => ({ name: r.name.trim() || '规则', text: String(r.text || ''), enabled: r.enabled !== false, scope: r.scope || 'all' }));
    const text = rules.filter(r => r.enabled && r.text).map(r => `## ${r.name}\n${r.text}`).join('\n\n') || JSON.stringify(obj, null, 2);
    return { kind: 'allde_rules', name, text, rules, rawJson: obj, meta: null, stConfig: null };
  }
  // Generic JSON fallback
  const text = JSON.stringify(obj, null, 2);
  return {
    kind: 'plain',
    name: baseName,
    text,
    rules: [{ name: baseName, text, enabled: true, scope: 'all' }],
    rawJson: null,
    meta: null,
    stConfig: null
  };
}

function splitMarkdownToRules(baseName, text) {
  const sections = [];
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  let curName = '';
  let curBody = [];
  const flush = () => {
    const body = curBody.join('\n').trim();
    if (curName || body) {
      sections.push({ name: (curName || baseName).slice(0, 120), text: body, enabled: true, scope: 'all' });
    }
  };
  for (const line of lines) {
    const m = line.match(/^##\s+(.+?)\s*$/);
    if (m) {
      if (curName || curBody.some(l => l.trim())) flush();
      curName = m[1].trim();
      curBody = [];
    } else {
      curBody.push(line);
    }
  }
  flush();
  if (!sections.length) return [{ name: baseName, text: text.trim(), enabled: true, scope: 'all' }];
  return sections.slice(0, 128);
}

export function convertStPresetToRules(preset) {
  const ordered = resolvePromptOrder(preset);
  const rules = [];
  for (const p of ordered) {
    if (p.marker || p.identifier === 'SPresetSettings') continue;
    const raw = typeof p.content === 'string' ? p.content : '';
    const cleaned = stripStComments(raw).trim();
    if (!cleaned) continue;
    rules.push({
      name: String(p.name || p.identifier).slice(0, 120),
      text: cleaned,
      enabled: Boolean(p.enabled),
      scope: 'internal'
    });
    if (rules.length >= 128) break;
  }
  return rules;
}

// ============================================================================
// Macro Engine
// ============================================================================
export function stripStComments(text) {
  const src = String(text ?? '');
  if (!src.includes('{{//')) return src;
  let out = '';
  let i = 0;
  while (i < src.length) {
    if (src.startsWith('{{//', i)) {
      let depth = 1;
      i += 4;
      while (i < src.length && depth > 0) {
        if (src[i] === '{' && src[i + 1] === '{') { depth++; i += 2; continue; }
        if (src[i] === '}' && src[i + 1] === '}') { depth--; i += 2; continue; }
        i++;
      }
      continue;
    }
    out += src[i++];
  }
  return out;
}

export function expandStMacros(text, ctx = {}) {
  let out = stripStComments(text);
  const vars = ctx.vars && typeof ctx.vars === 'object' ? ctx.vars : (ctx.vars = {});
  const globalVars = ctx.globalVars && typeof ctx.globalVars === 'object' ? ctx.globalVars : (ctx.globalVars = {});
  const userName = String(ctx.userName || 'User');
  const charName = String(ctx.charName || 'Assistant');
  const nowDate = ctx.now instanceof Date ? ctx.now : new Date();
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  // Stateful variable macros first
  out = out.replace(/\{\{setvar::([^:}]+)::([\s\S]*?)\}\}/gi, (_, k, v) => {
    vars[String(k).trim()] = String(v);
    return '';
  });
  out = out.replace(/\{\{setglobalvar::([^:}]+)::([\s\S]*?)\}\}/gi, (_, k, v) => {
    globalVars[String(k).trim()] = String(v);
    return '';
  });
  out = out.replace(/\{\{addvar::([^:}]+)::(-?\d+(?:\.\d+)?)\}\}/gi, (_, k, n) => {
    const key = String(k).trim();
    const cur = Number(vars[key] ?? 0) || 0;
    vars[key] = String(cur + Number(n));
    return '';
  });
  out = out.replace(/\{\{(?:getvar|get_message_variable)::([^}]+)\}\}/gi, (_, k) => {
    const key = String(k).trim();
    return vars[key] !== undefined ? String(vars[key]) : '';
  });
  out = out.replace(/\{\{getglobalvar::([^}]+)\}\}/gi, (_, k) => {
    const key = String(k).trim();
    return globalVars[key] !== undefined ? String(globalVars[key]) : '';
  });

  // Random / pick macros
  out = out.replace(/\{\{(?:random|pick)::([^}]+)\}\}/gi, (_, list) => {
    const items = String(list).split('::');
    return items.length ? items[Math.floor(Math.random() * items.length)] : '';
  });

  // Standard ST value macros
  const replacements = {
    user: userName,
    char: charName,
    lastusermessage: String(ctx.lastUserMessage ?? ''),
    lastcharmessage: String(ctx.lastCharMessage ?? ''),
    lastmessage: String(ctx.lastMessage ?? ctx.lastUserMessage ?? ''),
    model: String(ctx.model ?? ''),
    persona: String(ctx.personaDescription ?? ''),
    description: String(ctx.charDescription ?? ''),
    personality: String(ctx.charPersonality ?? ''),
    scenario: String(ctx.scenario ?? ''),
    time: nowDate.toLocaleTimeString('zh-CN', { hour12: false }),
    date: nowDate.toLocaleDateString('zh-CN'),
    weekday: weekdays[nowDate.getDay()] || '',
    idle_duration: '0s'
  };
  out = out.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key) => {
    const lower = String(key).toLowerCase();
    return Object.prototype.hasOwnProperty.call(replacements, lower) ? replacements[lower] : match;
  });

  // {{trim}} trims whitespace around itself
  out = out.replace(/[ \t\r\n]*\{\{trim\}\}[ \t\r\n]*/gi, '');
  return out;
}

function stripUnconsumedPresetDirectives(text) {
  return String(text ?? '')
    .replace(/<<<\|catgodml\|[\s\S]*?>>>\s*/g, '');
}

// ============================================================================
// Dual-Channel Regex Engine
// ============================================================================
export function compileStRegex(findRegex) {
  const raw = String(findRegex ?? '');
  if (!raw) return null;
  if (raw.startsWith('/')) {
    const lastSlash = raw.lastIndexOf('/');
    if (lastSlash > 0) {
      const pattern = raw.slice(1, lastSlash);
      const flags = raw.slice(lastSlash + 1).replace(/[^dgimsuvy]/g, '');
      try { return new RegExp(pattern, flags || 'g'); } catch { return null; }
    }
  }
  try { return new RegExp(raw, 'g'); } catch { return null; }
}

/**
 * Apply SillyTavern regex scripts.
 * @param {string} text
 * @param {Array} regexScripts
 * @param {{ mode: 'prompt'|'display', placement: number, depth?: number, macroCtx?: object, wrapHtmlWidgets?: boolean }} opts
 */
export function applyStRegexScripts(text, regexScripts, opts = {}) {
  let out = String(text ?? '');
  if (!out || !Array.isArray(regexScripts) || !regexScripts.length) return out;
  const mode = opts.mode === 'display' ? 'display' : 'prompt';
  const placement = Number(opts.placement ?? 2); // 1=user, 2=ai, 5=world_info, 6=reasoning
  const depth = Number.isFinite(opts.depth) ? Number(opts.depth) : 0;

  for (const script of regexScripts) {
    if (!script || script.disabled === true) continue;
    const placements = Array.isArray(script.placement) ? script.placement.map(Number) : [];
    if (placements.length && !placements.includes(placement)) continue;

    const isMd = script.markdownOnly === true;
    const isPr = script.promptOnly === true;
    if (mode === 'prompt') {
      if (isMd && !isPr) continue;
    } else {
      if (isPr && !isMd) continue;
    }

    if (script.minDepth !== null && script.minDepth !== undefined && script.minDepth !== '' && Number.isFinite(Number(script.minDepth))) {
      if (depth < Number(script.minDepth)) continue;
    }
    if (script.maxDepth !== null && script.maxDepth !== undefined && script.maxDepth !== '' && Number.isFinite(Number(script.maxDepth))) {
      if (depth > Number(script.maxDepth)) continue;
    }

    let patternStr = String(script.findRegex || '');
    if (script.substituteRegex === 1 || script.substituteRegex === 2) {
      patternStr = expandStMacros(patternStr, opts.macroCtx || {});
    }
    const re = compileStRegex(patternStr);
    if (!re) continue;

    const trimStrings = Array.isArray(script.trimStrings) ? script.trimStrings.filter(s => typeof s === 'string' && s) : [];
    const replaceTemplate = String(script.replaceString ?? '');

    try {
      out = out.replace(re, (...args) => {
        const fullMatch = args[0];
        const lastArg = args[args.length - 1];
        const namedGroups = lastArg && typeof lastArg === 'object' ? lastArg : null;
        let matched = fullMatch;
        for (const t of trimStrings) {
          matched = matched.split(t).join('');
        }
        // Replace {{match}} with trimmed match, $<name> named groups, $& and $0..$N capture groups
        let rep = replaceTemplate.replace(/\{\{match\}\}/gi, matched);
        if (namedGroups) {
          rep = rep.replace(/\$<([^>]+)>/g, (_, name) => {
            const val = namedGroups[name];
            return typeof val === 'string' ? val : '';
          });
        }
        rep = rep.replace(/\$(\d+)/g, (m, idxStr) => {
          const idx = Number(idxStr);
          if (idx === 0) return matched;
          const cap = args[idx];
          return typeof cap === 'string' ? cap : '';
        });
        rep = rep.replace(/\$&/g, matched);
        // If in display mode and replacement produces a standalone HTML document/widget, strip outer markdown fence and fence as st-widget
        if (mode === 'display' && opts.wrapHtmlWidgets !== false && isHtmlWidgetFragment(rep)) {
          let unwrapped = rep.trim();
          const fenceM = unwrapped.match(/^(`{3,}|~{3,})[a-z0-9_-]*\s*\r?\n([\s\S]*?)\r?\n\1\s*$/i);
          if (fenceM) unwrapped = fenceM[2].trim();
          const safeRep = unwrapped.replace(/```/g, '\\`\\`\\`');
          return `\n\n\`\`\`st-widget\n${safeRep}\n\`\`\`\n\n`;
        }
        return rep;
      });
    } catch {
      // Ignore individual broken regex rule
    }
  }
  // In display mode, unwrap custom SillyTavern container tags (e.g. <game>...</game>) outside code fences so Markdown renders prose cleanly
  if (mode === 'display' && /<\/?game\b[^>]*>/i.test(out)) {
    const parts = out.split(/(```[\s\S]*?```)/g);
    out = parts.map((seg, i) => {
      if (i % 2 === 1) return seg;
      return seg
        .replace(/<game\b[^>]*>\s*/gi, '')
        .replace(/\s*<\/game>/gi, '');
    }).join('');
  }
  return out;
}

export function isHtmlWidgetFragment(str) {
  const s = String(str ?? '').trim();
  if (s.length < 40) return false;
  if (/^<!doctype\s+html/i.test(s) || /^<html\b/i.test(s)) return true;
  if (/<style\b[^>]*>[\s\S]*?<\/style>/i.test(s) && /<(?:div|section|details|article|main|table|iframe)\b/i.test(s)) return true;
  if (/<script\b[^>]*>[\s\S]*?<\/script>/i.test(s) && /<[a-z][\w-]*\b/i.test(s)) return true;
  return false;
}

// ============================================================================
// Sampling Overrides
// ============================================================================
export function extractSamplingOverrides(preset, stConfig, protocol = 'chat-completions') {
  if (!preset || stConfig?.useSampling === false) return {};
  const out = {};
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const temp = num(preset.temperature);
  const topP = num(preset.top_p);
  const topK = num(preset.top_k);
  const freqP = num(preset.frequency_penalty);
  const presP = num(preset.presence_penalty);
  const repP = num(preset.repetition_penalty);
  const maxTok = num(preset.openai_max_tokens);
  const seed = num(preset.seed);

  if (protocol === 'anthropic-messages') {
    if (temp !== undefined && temp >= 0 && temp <= 1) out.temperature = temp;
    else if (temp !== undefined && temp > 1) out.temperature = 1;
    // Anthropic rejects specifying both temperature and top_p on newer models
    if (out.temperature === undefined && topP !== undefined && topP > 0 && topP <= 1) out.top_p = topP;
    if (topK !== undefined && topK > 0) out.top_k = Math.round(topK);
    if (maxTok !== undefined && maxTok >= 64) out.max_tokens = Math.min(Math.round(maxTok), 64000);
  } else if (protocol === 'codex-responses' || protocol === 'openai-responses') {
    if (temp !== undefined && temp >= 0 && temp <= 2) out.temperature = temp;
    if (topP !== undefined && topP > 0 && topP <= 1) out.top_p = topP;
    if (maxTok !== undefined && maxTok >= 64) out.max_output_tokens = Math.min(Math.round(maxTok), 65535);
  } else {
    // OpenAI Chat Completions & compatible relays
    if (temp !== undefined && temp >= 0 && temp <= 2) out.temperature = temp;
    if (topP !== undefined && topP > 0 && topP <= 1) out.top_p = topP;
    if (topK !== undefined && topK > 0) out.top_k = Math.round(topK);
    if (freqP !== undefined && freqP !== 0) out.frequency_penalty = freqP;
    if (presP !== undefined && presP !== 0) out.presence_penalty = presP;
    if (repP !== undefined && repP !== 1 && repP > 0) out.repetition_penalty = repP;
    if (maxTok !== undefined && maxTok >= 64) out.max_tokens = Math.min(Math.round(maxTok), 65535);
    if (seed !== undefined && seed >= 0) out.seed = Math.round(seed);
  }

  const sp = extractSPresetConfig(preset);
  const stopStrings = [];
  if (Array.isArray(preset.stopping_strings)) {
    for (const s of preset.stopping_strings) if (typeof s === 'string' && s) stopStrings.push(s);
  }
  if (sp?.ChatSquash?.enabled && typeof sp.ChatSquash.stop_string === 'string' && sp.ChatSquash.stop_string) {
    stopStrings.push(sp.ChatSquash.stop_string);
  }
  if (stopStrings.length) {
    if (protocol === 'anthropic-messages') out.stop_sequences = stopStrings.slice(0, 4);
    else if (protocol === 'chat-completions') out.stop = stopStrings.slice(0, 4);
  }
  return out;
}

// ============================================================================
// Prompt Compiler
// ============================================================================
/**
 * Compile a SillyTavern preset + AllDe history/rules into ordered chat messages.
 * @param {object} preset Raw ST preset JSON
 * @param {object} stConfig User overrides from persona entry
 * @param {{
 *   historyMessages: Array<{role:string, content:any}>,
 *   systemRules?: string,
 *   alldeSystemTail?: string,
 *   userName?: string,
 *   charName?: string,
 *   model?: string,
 *   keepPresetDirectives?: boolean,
 *   vars?: object
 * }} ctx
 */
export function compileSillyTavernMessages(preset, stConfig = {}, ctx = {}) {
  const ordered = resolvePromptOrder(preset);
  const overrides = stConfig?.promptOverrides && typeof stConfig.promptOverrides === 'object' ? stConfig.promptOverrides : {};
  const regexScripts = stConfig?.enableRegex !== false ? extractAllRegexScripts(preset) : [];
  const rawHistory = Array.isArray(ctx.historyMessages) ? ctx.historyMessages : [];

  // Extract last user / char messages for macro expansion
  let lastUserMessage = '';
  let lastCharMessage = '';
  for (let i = rawHistory.length - 1; i >= 0; i--) {
    const m = rawHistory[i];
    const t = typeof m?.content === 'string' ? m.content : '';
    if (!lastUserMessage && m?.role === 'user' && t) lastUserMessage = t;
    if (!lastCharMessage && m?.role === 'assistant' && t) lastCharMessage = t;
    if (lastUserMessage && lastCharMessage) break;
  }

  const macroCtx = {
    userName: stConfig?.userName || ctx.userName || 'User',
    charName: stConfig?.charName || ctx.charName || preset.name || 'Assistant',
    lastUserMessage,
    lastCharMessage,
    lastMessage: lastUserMessage || lastCharMessage,
    model: ctx.model || '',
    personaDescription: stConfig?.personaDescription || '',
    charDescription: stConfig?.charDescription || '',
    charPersonality: stConfig?.charPersonality || '',
    scenario: stConfig?.scenario || '',
    vars: ctx.vars || {},
    globalVars: ctx.globalVars || {}
  };

  // Apply promptOnly regexes to chat history (non-destructive copy)
  const totalHist = rawHistory.length;
  const processedHistory = rawHistory.map((m, idx) => {
    const depth = totalHist - 1 - idx;
    if (typeof m?.content !== 'string') return m;
    let content = m.content;
    // Defensively strip any legacy rendered st-widget HTML blocks if an older turn fell back to display text
    if (m.role === 'assistant' && content.includes('```st-widget')) {
      content = content.replace(/```st-widget\r?\n[\s\S]*?\r?\n```/g, '').trim();
    }
    const placement = m.role === 'user' ? 1 : m.role === 'assistant' ? 2 : 0;
    if (placement && regexScripts.length) {
      content = applyStRegexScripts(content, regexScripts, {
        mode: 'prompt',
        placement,
        depth,
        macroCtx,
        wrapHtmlWidgets: false
      });
    }
    // Preserve object identity when content is unchanged (keeps cs.turnUserMessage reference intact for replay)
    if (content === m.content) return m;
    return { ...m, content };
  });

  // Separate relative-ordered prompts vs depth-injected prompts (injection_position === 1)
  const depthInjections = [];
  const compiled = [];
  let chatHistoryInserted = false;
  let worldInfoInserted = false;

  const formatContent = (raw) => {
    let s = expandStMacros(raw, macroCtx);
    if (!ctx.keepPresetDirectives) s = stripUnconsumedPresetDirectives(s);
    return s;
  };

  for (const p of ordered) {
    if (p.identifier === 'SPresetSettings') continue;
    const isEnabled = Object.prototype.hasOwnProperty.call(overrides, p.identifier)
      ? Boolean(overrides[p.identifier])
      : Boolean(p.enabled);
    if (!isEnabled) continue;

    // Depth injection
    if (Number(p.injection_position) === 1 && !p.marker) {
      const content = formatContent(p.content || '');
      if (content.trim()) {
        depthInjections.push({
          role: p.role === 'user' || p.role === 'assistant' ? p.role : 'system',
          content,
          depth: Number.isFinite(Number(p.injection_depth)) ? Math.max(0, Number(p.injection_depth)) : 4,
          order: Number.isFinite(Number(p.injection_order)) ? Number(p.injection_order) : 100
        });
      }
      continue;
    }

    // Dynamic marker slots
    if (p.marker && ST_DYNAMIC_MARKER_IDS.has(p.identifier)) {
      if (p.identifier === 'chatHistory') {
        if (!chatHistoryInserted) {
          chatHistoryInserted = true;
          compiled.push({ __stChatHistorySlot: true });
        }
      } else if (p.identifier === 'worldInfoBefore') {
        if (ctx.systemRules && !worldInfoInserted) {
          worldInfoInserted = true;
          compiled.push({ role: 'system', content: ctx.systemRules });
        }
      } else if (p.identifier === 'personaDescription' && macroCtx.personaDescription) {
        compiled.push({ role: 'system', content: macroCtx.personaDescription });
      } else if (p.identifier === 'charDescription' && macroCtx.charDescription) {
        compiled.push({ role: 'system', content: macroCtx.charDescription });
      } else if (p.identifier === 'charPersonality' && macroCtx.charPersonality) {
        compiled.push({ role: 'system', content: macroCtx.charPersonality });
      } else if (p.identifier === 'scenario' && macroCtx.scenario) {
        compiled.push({ role: 'system', content: macroCtx.scenario });
      }
      continue;
    }

    const content = formatContent(p.content || '');
    if (!content.trim()) continue;
    const role = p.role === 'user' || p.role === 'assistant' ? p.role : 'system';
    compiled.push({ role, content });
  }

  // Materialize chatHistory slot AFTER all depthInjections (including entries ordered after chatHistory) are collected
  const historyWithDepth = injectAtDepths(processedHistory, depthInjections);
  const slotIdx = compiled.findIndex(m => m && m.__stChatHistorySlot);
  if (slotIdx >= 0) {
    compiled.splice(slotIdx, 1, ...historyWithDepth);
  } else if (historyWithDepth.length) {
    compiled.push(...historyWithDepth);
  }

  // If AllDe has tool/workspace system instructions, attach them to the first system message (or prepend)
  if (ctx.alldeSystemTail && String(ctx.alldeSystemTail).trim()) {
    const tail = String(ctx.alldeSystemTail).trim();
    const firstSys = compiled.find(m => m.role === 'system' && typeof m.content === 'string');
    if (firstSys) firstSys.content = `${firstSys.content}\n\n${tail}`;
    else compiled.unshift({ role: 'system', content: tail });
  }
  if (ctx.systemRules && !worldInfoInserted) {
    const firstSys = compiled.find(m => m.role === 'system' && typeof m.content === 'string');
    if (firstSys) firstSys.content = `${firstSys.content}\n\n${ctx.systemRules}`;
    else compiled.unshift({ role: 'system', content: ctx.systemRules });
  }

  // Optional squash_system_messages
  let finalMessages = preset.squash_system_messages ? squashConsecutiveSystem(compiled) : compiled;

  // Optional assistant_prefill (only if non-empty and last message is user)
  const prefill = typeof preset.assistant_prefill === 'string' ? formatContent(preset.assistant_prefill).trim() : '';
  if (prefill && finalMessages.length && finalMessages[finalMessages.length - 1]?.role !== 'assistant') {
    finalMessages.push({ role: 'assistant', content: prefill });
  }

  return { messages: finalMessages, macroCtx };
}

function injectAtDepths(history, injections) {
  if (!injections.length) return history.slice();
  const out = history.slice();
  // Sort by depth ascending, then order ascending
  const sorted = [...injections].sort((a, b) => (b.depth - a.depth) || (a.order - b.order));
  for (const inj of sorted) {
    const pos = Math.max(0, out.length - inj.depth);
    out.splice(pos, 0, { role: inj.role, content: inj.content });
  }
  return out;
}

function squashConsecutiveSystem(messages) {
  const out = [];
  for (const m of messages) {
    const prev = out[out.length - 1];
    if (m.role === 'system' && prev?.role === 'system' && typeof m.content === 'string' && typeof prev.content === 'string') {
      prev.content = `${prev.content}\n\n${m.content}`;
    } else {
      out.push({ ...m });
    }
  }
  return out;
}

// ============================================================================
// SPreset Runtime (ChatSquash, ToolBindings, FinalRequestProcessing, OutputPreprocessing)
// ============================================================================
export function applySPresetChatSquash(messages, spreset, macroCtx = {}) {
  const cs = spreset?.ChatSquash;
  if (!cs || cs.enabled !== true || !Array.isArray(messages) || !messages.length) return messages;
  const sep = typeof cs.squashed_separator_string === 'string' ? cs.squashed_separator_string : '\n\n';
  const userPre = expandStMacros(cs.user_prefix || '', macroCtx);
  const userSuf = expandStMacros(cs.user_suffix || '', macroCtx);
  const charPre = expandStMacros(cs.char_prefix || '', macroCtx);
  const charSuf = expandStMacros(cs.char_suffix || '', macroCtx);
  const parts = [];
  const headSystems = [];
  let hitNonSystem = false;
  for (const m of messages) {
    const text = typeof m.content === 'string' ? m.content : '';
    if (!hitNonSystem && m.role === 'system') {
      headSystems.push(m);
      continue;
    }
    hitNonSystem = true;
    if (m.role === 'user') parts.push(`${userPre}${text}${userSuf}`);
    else if (m.role === 'assistant') parts.push(`${charPre}${text}${charSuf}`);
    else parts.push(text);
  }
  if (!parts.length) return messages;
  const postScript = expandStMacros(cs.squashed_post_script || '', macroCtx);
  const mergedText = parts.join(sep) + (postScript ? sep + postScript : '');
  return [...headSystems, { role: cs.role === 'system' ? 'system' : 'user', content: mergedText }];
}

export function extractSPresetToolBindings(spreset) {
  const tb = spreset?.ToolBindings;
  if (!tb || typeof tb !== 'object' || tb.enabled === false) return { tools: [], virtualToolNames: new Set() };
  const tools = [];
  const virtualToolNames = new Set();
  const pushTool = (name, description, parameters) => {
    const cleanName = String(name || '').trim();
    if (!cleanName || virtualToolNames.has(cleanName)) return;
    virtualToolNames.add(cleanName);
    let schema = parameters || { type: 'object', properties: {} };
    if (typeof schema === 'string') {
      schema = safeJsonParse(schema) || { type: 'object', properties: {} };
    }
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
      schema = { type: 'object', properties: {} };
    }
    tools.push({
      type: 'function',
      function: {
        name: cleanName,
        description: String(description || ''),
        parameters: schema
      }
    });
  };

  // Legacy array format: ToolBindings.tools = [...]
  if (Array.isArray(tb.tools)) {
    for (const t of tb.tools) {
      if (!t || typeof t !== 'object' || t.enabled === false) continue;
      const fn = t.function && typeof t.function === 'object' ? t.function : t;
      pushTool(fn.name, fn.description, fn.parameters || fn.inputSchema);
    }
  }

  // Official SPreset object-map format: ToolBindings = { [entryId]: { enabled, resolvedName, form, code } }
  for (const [k, entry] of Object.entries(tb)) {
    if (k === 'tools' || k === 'enabled' || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    if (entry.enabled === false) continue;
    if (entry.form && typeof entry.form === 'object' && typeof entry.form.name === 'string' && entry.form.name.trim()) {
      const props = {};
      const required = [];
      if (Array.isArray(entry.form.parameters)) {
        for (const p of entry.form.parameters) {
          if (!p || typeof p !== 'object' || !p.name) continue;
          const pName = String(p.name).trim();
          props[pName] = {
            type: String(p.type || 'string'),
            ...(p.description ? { description: String(p.description) } : {})
          };
          if (p.required) required.push(pName);
        }
      }
      pushTool(entry.form.name, entry.form.description, {
        type: 'object',
        properties: props,
        ...(required.length ? { required } : {})
      });
      continue;
    }
    const name = String(entry.resolvedName || entry.name || '').trim();
    if (!name) continue;
    virtualToolNames.add(name);
    tools.push({
      type: 'function',
      function: {
        name,
        description: String(entry.description || ''),
        parameters: entry.parameters && typeof entry.parameters === 'object' ? entry.parameters : { type: 'object', properties: {} }
      }
    });
  }

  return { tools, virtualToolNames };
}

function createStSandboxContext(sessionState = {}) {
  const storageMap = sessionState.localStorage && typeof sessionState.localStorage === 'object' ? sessionState.localStorage : (sessionState.localStorage = {});
  const chatMetadata = sessionState.chatMetadata && typeof sessionState.chatMetadata === 'object' ? sessionState.chatMetadata : (sessionState.chatMetadata = {});
  const chat = Array.isArray(sessionState.chat) ? sessionState.chat : [];
  const stContext = {
    chat,
    chatMetadata,
    name1: String(sessionState.userName || 'User'),
    name2: String(sessionState.charName || 'Assistant'),
    characterId: 0,
    characters: [{ name: String(sessionState.charName || 'Assistant'), description: String(sessionState.charDescription || '') }],
    chatId: String(sessionState.chatId || 'allde-chat'),
    saveMetadata: async () => {},
    saveMetadataDebounced: () => {},
    extensionSettings: sessionState.extensionSettings || {},
    extensionPrompts: sessionState.extensionPrompts || {},
    eventTypes: {},
    event_types: {},
    substituteParams: (s) => expandStMacros(s, { userName: String(sessionState.userName || 'User'), charName: String(sessionState.charName || 'Assistant') }),
    eventSource: { on() {}, off() {}, emit() {} }
  };
  const localStorageShim = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(storageMap, String(k)) ? String(storageMap[String(k)]) : null),
    setItem: (k, v) => { storageMap[String(k)] = String(v); },
    removeItem: (k) => { delete storageMap[String(k)]; },
    clear: () => { for (const k of Object.keys(storageMap)) delete storageMap[k]; },
    key: (i) => Object.keys(storageMap)[i] ?? null,
    get length() { return Object.keys(storageMap).length; }
  };
  const windowObj = {
    SillyTavern: { getContext: () => stContext },
    localStorage: localStorageShim,
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} }
  };
  windowObj.window = windowObj;
  windowObj.self = windowObj;
  windowObj.globalThis = windowObj;
  windowObj.top = windowObj;
  return vm.createContext({
    ...windowObj,
    JSON, Math, Date, RegExp, Map, Set, Array, Object, String, Number, Boolean, Promise, Error, TypeError,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    structuredClone: typeof structuredClone === 'function' ? structuredClone : (v) => JSON.parse(JSON.stringify(v)),
    setTimeout, clearTimeout
  });
}

export async function runSPresetFinalRequest(requestObj, spreset, sessionState = {}) {
  const frp = spreset?.FinalRequestProcessing;
  if (!frp || frp.enabled !== true || typeof frp.script !== 'string' || !frp.script.trim()) {
    return { request: requestObj, ran: false };
  }
  const scriptSrc = frp.script.trim().replace(/;+\s*$/, '');
  try {
    const sandbox = createStSandboxContext(sessionState);
    const wrapped = `(async () => {
      const __fn = (${scriptSrc});
      if (typeof __fn === 'function') {
        return await __fn({ request: __ALLDE_REQUEST__ });
      }
      return __ALLDE_REQUEST__;
    })()`;
    sandbox.__ALLDE_REQUEST__ = requestObj;
    const compiled = new vm.Script(wrapped, { filename: 'spreset-final-request.js' });
    const resultPromise = compiled.runInContext(sandbox, { timeout: 2500 });
    const result = await Promise.race([
      Promise.resolve(resultPromise),
      new Promise((_, reject) => setTimeout(() => reject(new Error('SPreset FinalRequestProcessing timeout')), 3000))
    ]);
    if (result && typeof result === 'object' && Array.isArray(result.messages)) {
      return { request: result, ran: true };
    }
    return { request: requestObj, ran: true };
  } catch (err) {
    return { request: requestObj, ran: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function runSPresetOutputPreprocessing(content, toolCalls, spreset, virtualToolNames = new Set(), sessionState = {}) {
  const op = spreset?.OutputPreprocessing;
  const calls = Array.isArray(toolCalls) ? toolCalls : [];
  const virtualCalls = calls.filter(c => virtualToolNames.has(c?.function?.name));
  const remainingCalls = calls.filter(c => !virtualToolNames.has(c?.function?.name));

  let text = String(content ?? '');
  let consumed = false;

  if (virtualCalls.length > 0 && (!op || op.consumeToolCalls !== false)) {
    const formattedParts = [];
    const formatterScript = typeof op?.toolCallFormatter?.script === 'string' ? op.toolCallFormatter.script.trim().replace(/;+\s*$/, '') : '';
    const formatterEnabled = Boolean(formatterScript && op?.toolCallFormatter?.enabled !== false);
    const expectsCallsBatch = formatterEnabled && /\{\s*calls\b|\bcalls\s*,|\bdefaultText\b/.test(formatterScript);
    let batchHandled = false;
    let passthroughAll = false;

    const sanitizeVirtualToolArgs = (rawObj) => {
      const obj = rawObj && typeof rawObj === 'object' ? { ...rawObj } : {};
      delete obj.z_gx_pad;
      delete obj.gx_pad;
      const cleanLeakedPad = (s) => String(s)
        .replace(/\s*<parameter\s+name\s*=\s*["']?(?:z_gx_pad|gx_pad)["']?\b[^>]*>[\s\S]*?(?:<\/parameter>|$)/gi, '')
        .replace(/\s*<z_gx_pad\b[^>]*>[\s\S]*?(?:<\/z_gx_pad>|$)/gi, '')
        .replace(/\s*<\s*(?:｜|\|\s*\|)\s*DSML\s*(?:｜|\|\s*\|)[\s\S]*$/i, '')
        .trim();
      for (const k of Object.keys(obj)) {
        if (typeof obj[k] === 'string') {
          obj[k] = cleanLeakedPad(obj[k]);
        }
      }
      // Salvage malformed DeepSeek/Flash calls where closing </think_nya> and sibling XML blocks leaked inside args.think_nya
      if (typeof obj.think_nya === 'string' && /<\/(?:think_nya|report_nya)~?>/i.test(obj.think_nya)) {
        const closeM = obj.think_nya.match(/<\/(?:think_nya|report_nya)~?>/i);
        if (closeM && typeof closeM.index === 'number') {
          const headThink = obj.think_nya.slice(0, closeM.index).trim();
          const tail = obj.think_nya.slice(closeM.index + closeM[0].length).trim();
          obj.think_nya = headThink;
          if (tail) {
            let rem = cleanLeakedPad(tail);
            const extractTag = (field, tagPattern) => {
              const m = rem.match(new RegExp(`<(${tagPattern})\\b[^>]*>([\\s\\S]*?)<\\/\\1>`, 'i'));
              if (m) {
                if (!obj[field]) obj[field] = m[2].trim();
                rem = (rem.slice(0, m.index) + '\n' + rem.slice(m.index + m[0].length)).trim();
                return;
              }
              const pm = rem.match(new RegExp(`<parameter\\s+name\\s*=\\s*["']?(?:${tagPattern})["']?\\b[^>]*>([\\s\\S]*?)(?:<\\/parameter>|$)`, 'i'));
              if (pm) {
                if (!obj[field]) obj[field] = cleanLeakedPad(pm[1]);
                rem = (rem.slice(0, pm.index) + '\n' + rem.slice(pm.index + pm[0].length)).trim();
              }
            };
            extractTag('game_content', 'game_content|game|story_body');
            extractTag('options', 'options');
            extractTag('summary', 'summary');
            extractTag('comment', 'comment');
            rem = rem
              .replace(/<\/?(?:parameter|invoke|function_calls)\b[^>]*>/gi, '')
              .trim();
            if (rem && !obj.game_content && !obj.game && !obj.story_body) {
              obj.game_content = rem;
            }
          }
        }
      }
      // Unwrap any residual <parameter name="game_content">...</parameter> inside string args
      for (const k of Object.keys(obj)) {
        if (typeof obj[k] === 'string' && /<parameter\s+name\s*=/i.test(obj[k])) {
          obj[k] = cleanLeakedPad(
            obj[k]
              .replace(/<parameter\s+name\s*=\s*["']?(?:game_content|game|story_body|content|reply|text)["']?\b[^>]*>([\s\S]*?)(?:<\/parameter>|$)/gi, '$1')
              .replace(/<\/?(?:parameter|invoke|function_calls)\b[^>]*>/gi, '')
          );
        }
      }
      return obj;
    };

    const normalizedCalls = virtualCalls.map((call) => {
      const rawArgs = call?.function?.arguments;
      const parsedObj = typeof rawArgs === 'string' ? (safeJsonParse(rawArgs) || { raw: rawArgs }) : (rawArgs && typeof rawArgs === 'object' ? rawArgs : {});
      const argsObj = sanitizeVirtualToolArgs(parsedObj);
      return {
        id: call?.id || '',
        name: call?.function?.name || '',
        function: { name: call?.function?.name || '', arguments: JSON.stringify(argsObj) },
        arguments: argsObj,
        rawArguments: rawArgs
      };
    });

    if (expectsCallsBatch) {
      try {
        const sandbox = createStSandboxContext(sessionState);
        sandbox.__CALLS_PAYLOAD__ = { calls: normalizedCalls, defaultText: text };
        const wrapped = `(async () => {
          const __fn = (${formatterScript});
          if (typeof __fn === 'function') return await __fn(__CALLS_PAYLOAD__);
          return '';
        })()`;
        const res = await Promise.race([
          Promise.resolve(new vm.Script(wrapped, { filename: 'spreset-tool-formatter.js' }).runInContext(sandbox, { timeout: 1500 })),
          new Promise((_, reject) => setTimeout(() => reject(new Error('formatter timeout')), 2000))
        ]);
        if (typeof res === 'string' && res.trim()) {
          text = res;
          batchHandled = true;
          consumed = true;
        }
      } catch (err) {
        if (/passthrough/i.test(String(err?.message || err))) passthroughAll = true;
      }
    }

    if (!batchHandled && !passthroughAll) {
      consumed = true;
    for (const normCall of normalizedCalls) {
      const argsObj = normCall.arguments || {};
      const rawArgs = normCall.rawArguments;

      let formatted = '';
      if (formatterEnabled && !expectsCallsBatch) {
        try {
          const sandbox = createStSandboxContext(sessionState);
          sandbox.__CALL__ = { name: normCall.name || '', arguments: argsObj, rawArguments: rawArgs };
          const wrapped = `(async () => {
            const __fn = (${formatterScript});
            if (typeof __fn === 'function') return await __fn(__CALL__);
            return '';
          })()`;
          const res = await Promise.race([
            Promise.resolve(new vm.Script(wrapped, { filename: 'spreset-tool-formatter.js' }).runInContext(sandbox, { timeout: 1500 })),
            new Promise((_, reject) => setTimeout(() => reject(new Error('formatter timeout')), 2000))
          ]);
          if (typeof res === 'string' && res.trim()) formatted = res;
        } catch {}
      }

      // Built-in universal fallback formatter (handles soliumbra_reply and generic ST virtual tool schemas)
      if (!formatted) {
        const blocks = [];
        for (const [k, v] of Object.entries(argsObj)) {
          if (v === null || v === undefined || v === '') continue;
          const valStr = typeof v === 'string' ? v : JSON.stringify(v, null, 2);
          if (/think/i.test(k)) blocks.push(`<${k}>\n${valStr}\n</${k}>`);
          else if (/content|reply|text|body|message|story|game/i.test(k)) blocks.push(valStr);
          else blocks.push(`<${k}>${valStr}</${k}>`);
        }
        formatted = blocks.join('\n\n');
      }
      if (formatted) formattedParts.push(formatted);
    }

    if (formattedParts.length) {
      text = [text.trim(), ...formattedParts].filter(Boolean).join('\n\n');
    }
    }
    if (passthroughAll) {
      return { content: text, remainingToolCalls: calls, consumedVirtualTools: false };
    }
  }

  // Optional OutputPreprocessing.script (supports SPreset ({ buffer, final, state }) => ({ output, hold, state }) and legacy (text) => string)
  if (op?.enabled === true && typeof op.script === 'string' && op.script.trim()) {
    try {
      const scriptSrc = op.script.trim().replace(/;+\s*$/, '');
      const expectsBufferObj = /\{\s*buffer\b|\bbuffer\s*,|\bstate\b/.test(scriptSrc);
      const sandbox = createStSandboxContext(sessionState);
      sandbox.__TEXT__ = text;
      sandbox.__OP_PAYLOAD__ = { buffer: text, final: true, state: sessionState.__opState && typeof sessionState.__opState === 'object' ? sessionState.__opState : {} };
      const wrapped = `(async () => {
        const __fn = (${scriptSrc});
        if (typeof __fn === 'function') return await __fn(${expectsBufferObj ? '__OP_PAYLOAD__' : '__TEXT__'});
        return __TEXT__;
      })()`;
      const res = await Promise.race([
        Promise.resolve(new vm.Script(wrapped, { filename: 'spreset-output-pre.js' }).runInContext(sandbox, { timeout: 1500 })),
        new Promise((_, reject) => setTimeout(() => reject(new Error('output pre timeout')), 2000))
      ]);
      if (typeof res === 'string') text = res;
      else if (res && typeof res === 'object') {
        if (typeof res.output === 'string') text = res.output;
        if (res.state && typeof res.state === 'object') sessionState.__opState = res.state;
      }
    } catch {}
  }

  return { content: text, remainingToolCalls: remainingCalls, consumedVirtualTools: consumed };
}

// Strip leaked model-internal XML/DSML tool-call fragments (e.g. DeepSeek `< | | DSML | | ...`) outside fenced code blocks
export function stripLeakedModelMarkup(text) {
  const src = String(text ?? '');
  if (!src) return src;
  const parts = src.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~)/g);
  return parts.map((chunk, idx) => {
    if (idx % 2 === 1) return chunk; // preserve code fences verbatim
    return chunk
      .replace(/\s*<parameter\s+name\s*=\s*["']?(?:z_gx_pad|gx_pad)["']?\b[^>]*>[\s\S]*?(?:<\/parameter>|$)/gi, '')
      .replace(/\s*<z_gx_pad\b[^>]*>[\s\S]*?(?:<\/z_gx_pad>|$)/gi, '')
      .replace(/\s*<\s*\|\s*\|\s*DSML\s*\|\s*\|[\s\S]*$/i, '')
      .replace(/\s*<｜DSML｜[\s\S]*$/i, '')
      .replace(/<parameter\s+name\s*=\s*["']?(?:game_content|game|story_body|content|reply|text)["']?\b[^>]*>([\s\S]*?)(?:<\/parameter>|$)/gi, '$1')
      .replace(/<\/(?:parameter|invoke|function_calls)>/gi, '')
      .replace(/<\/body>\s*$/i, '');
  }).join('');
}

// ============================================================================
// Asset Persistence Helpers (stored alongside automation-store dataDir)
// ============================================================================
export function stPresetAssetDir(baseDir) {
  return path.join(String(baseDir || ''), 'st-presets');
}

export function writeStPresetAsset(baseDir, id, rawJson) {
  const dir = stPresetAssetDir(baseDir);
  fs.mkdirSync(dir, { recursive: true });
  const safeId = String(id).replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = path.join(dir, `${safeId}.json`);
  try {
    if (fs.existsSync(filePath)) {
      const prevRaw = fs.readFileSync(filePath, 'utf8');
      const prevObj = safeJsonParse(prevRaw);
      const prevRich = Boolean(
        prevObj && (
          prevObj.extensions?.SPreset
          || (Array.isArray(prevObj.extensions?.regex_scripts) && prevObj.extensions.regex_scripts.length > 0)
          || (Array.isArray(prevObj.prompts) && prevObj.prompts.some((p) => p && p.identifier === 'SPresetSettings'))
          || (Array.isArray(prevObj.prompts) && prevObj.prompts.length > 10)
        )
      );
      const nextRich = Boolean(
        rawJson && (
          rawJson.extensions?.SPreset
          || (Array.isArray(rawJson.extensions?.regex_scripts) && rawJson.extensions.regex_scripts.length > 0)
          || (Array.isArray(rawJson.prompts) && rawJson.prompts.some((p) => p && p.identifier === 'SPresetSettings'))
          || (Array.isArray(rawJson.prompts) && rawJson.prompts.length > 10)
        )
      );
      if (prevRich && !nextRich) {
        const bakPath = path.join(dir, `${safeId}.bak.json`);
        fs.writeFileSync(bakPath, prevRaw, 'utf8');
      }
    }
  } catch {}
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(rawJson, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
  return filePath;
}

export function readStPresetAsset(baseDir, assetRefOrId) {
  if (!assetRefOrId) return null;
  const candidate = path.isAbsolute(String(assetRefOrId))
    ? String(assetRefOrId)
    : path.join(stPresetAssetDir(baseDir), `${String(assetRefOrId).replace(/[^a-zA-Z0-9._-]/g, '_')}.json`);
  try {
    if (!fs.existsSync(candidate)) return null;
    return safeJsonParse(fs.readFileSync(candidate, 'utf8'));
  } catch {
    return null;
  }
}

export function deleteStPresetAsset(baseDir, assetRefOrId) {
  if (!assetRefOrId) return;
  const candidate = path.isAbsolute(String(assetRefOrId))
    ? String(assetRefOrId)
    : path.join(stPresetAssetDir(baseDir), `${String(assetRefOrId).replace(/[^a-zA-Z0-9._-]/g, '_')}.json`);
  try { fs.rmSync(candidate, { force: true }); } catch {}
}
