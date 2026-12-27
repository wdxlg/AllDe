(() => {
'use strict';

const MARKER_LABELS = {
  worldInfoBefore: '世界书 (前)',
  worldInfoAfter: '世界书 (后)',
  personaDescription: '用户设定',
  charDescription: '角色设定',
  charPersonality: '角色性格',
  scenario: '场景背景',
  dialogueExamples: '对话示例',
  chatHistory: '聊天记录'
};

const ROLE_LABELS = { system: 'SYS', user: 'USR', assistant: 'AST' };

const PARAM_SPECS = [
  { key: 'temperature', label: 'Temperature', sub: '随机度 / 创造性', min: 0, max: 2, step: 0.01, def: 1.0 },
  { key: 'top_p', label: 'Top P', sub: '核采样阈值', min: 0, max: 1, step: 0.01, def: 0.95 },
  { key: 'top_k', label: 'Top K', sub: '候选词上限（0 为不限）', min: 0, max: 500, step: 1, def: 0 },
  { key: 'openai_max_tokens', label: 'Max Tokens', sub: '单次回复最大 Token', min: 64, max: 65535, step: 64, def: 4096 },
  { key: 'frequency_penalty', label: 'Frequency Penalty', sub: '频率惩罚', min: -2, max: 2, step: 0.01, def: 0 },
  { key: 'presence_penalty', label: 'Presence Penalty', sub: '存在惩罚', min: -2, max: 2, step: 0.01, def: 0 },
  { key: 'repetition_penalty', label: 'Repetition Penalty', sub: '重复惩罚', min: 0.5, max: 2, step: 0.01, def: 1 }
];

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
}

function makeSwitch(checked, label, onChange) {
  const btn = el('button', '', 'st-switch');
  btn.type = 'button';
  btn.setAttribute('role', 'switch');
  btn.setAttribute('aria-checked', checked ? 'true' : 'false');
  if (label) btn.setAttribute('aria-label', label);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const next = btn.getAttribute('aria-checked') !== 'true';
    btn.setAttribute('aria-checked', next ? 'true' : 'false');
    onChange(next);
  });
  return btn;
}

function makeSwitchRow(checked, text, onChange) {
  const wrap = el('label', undefined, 'st-switch-row');
  const sw = makeSwitch(checked, text, onChange);
  const sp = el('span', text);
  wrap.addEventListener('click', (e) => {
    if (e.target === sw) return;
    e.preventDefault();
    sw.click();
  });
  wrap.append(sw, sp);
  return wrap;
}

function fmtLen(n) {
  if (!n) return '0';
  return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);
}

function uid(prefix) {
  return prefix + '_' + Math.random().toString(36).slice(2, 10);
}

function createDefaultPreset(initialText, name) {
  const prompts = [
    { identifier: 'main', name: '主系统提示词', role: 'system', content: String(initialText || ''), system_prompt: true, marker: false, injection_position: 0, injection_depth: 4, injection_order: 100 },
    { identifier: 'worldInfoBefore', name: MARKER_LABELS.worldInfoBefore, role: 'system', content: '', marker: true },
    { identifier: 'personaDescription', name: MARKER_LABELS.personaDescription, role: 'system', content: '', marker: true },
    { identifier: 'charDescription', name: MARKER_LABELS.charDescription, role: 'system', content: '', marker: true },
    { identifier: 'scenario', name: MARKER_LABELS.scenario, role: 'system', content: '', marker: true },
    { identifier: 'chatHistory', name: MARKER_LABELS.chatHistory, role: 'system', content: '', marker: true },
    { identifier: 'post_history', name: '历史后置指令', role: 'system', content: '', marker: false, injection_position: 0, injection_depth: 4, injection_order: 100 }
  ];
  return {
    name: name || '自定义预设',
    temperature: 1.0,
    top_p: 0.95,
    top_k: 0,
    openai_max_tokens: 4096,
    frequency_penalty: 0,
    presence_penalty: 0,
    repetition_penalty: 1,
    squash_system_messages: false,
    assistant_prefill: '',
    prompts,
    prompt_order: [{
      character_id: 100001,
      order: [
        { identifier: 'main', enabled: true },
        { identifier: 'worldInfoBefore', enabled: true },
        { identifier: 'personaDescription', enabled: true },
        { identifier: 'charDescription', enabled: true },
        { identifier: 'scenario', enabled: true },
        { identifier: 'chatHistory', enabled: true },
        { identifier: 'post_history', enabled: false }
      ]
    }],
    extensions: { regex_scripts: [] }
  };
}

function resolveEditableEntries(rawJson, promptOverrides) {
  const prompts = Array.isArray(rawJson?.prompts) ? rawJson.prompts : [];
  const byId = new Map();
  for (const p of prompts) {
    if (p && typeof p.identifier === 'string') byId.set(p.identifier, p);
  }
  const orders = Array.isArray(rawJson?.prompt_order) ? rawJson.prompt_order : [];
  let chosen = orders.find(o => Number(o?.character_id) === 100001 && Array.isArray(o.order) && o.order.length)
    || orders.find(o => Number(o?.character_id) === 100000 && Array.isArray(o.order) && o.order.length)
    || [...orders].reverse().find(o => Array.isArray(o?.order) && o.order.length)
    || null;
  const ov = promptOverrides && typeof promptOverrides === 'object' ? promptOverrides : {};
  const list = [];
  const seen = new Set();
  const pushEntry = (p, enabled) => {
    if (!p || !p.identifier || seen.has(p.identifier)) return;
    seen.add(p.identifier);
    if (p.identifier === 'SPresetSettings') return;
    const finalEnabled = ov[p.identifier] !== undefined ? Boolean(ov[p.identifier]) : Boolean(enabled);
    list.push({
      ...structuredClone(p),
      identifier: String(p.identifier),
      name: String(p.name || MARKER_LABELS[p.identifier] || p.identifier),
      role: p.role === 'user' || p.role === 'assistant' ? p.role : 'system',
      content: typeof p.content === 'string' ? p.content : '',
      marker: Boolean(p.marker),
      injection_position: Number(p.injection_position || 0),
      injection_depth: Number(p.injection_depth ?? 4),
      injection_order: Number(p.injection_order ?? 100),
      enabled: finalEnabled
    });
  };
  if (chosen) {
    for (const ent of chosen.order) {
      const p = byId.get(String(ent?.identifier || ''));
      if (p) pushEntry(p, typeof ent.enabled === 'boolean' ? ent.enabled : (p.enabled !== false));
    }
  }
  for (const p of prompts) {
    if (p && typeof p.identifier === 'string' && !seen.has(p.identifier)) {
      pushEntry(p, Boolean(p.enabled));
    }
  }
  return list;
}

function createEditor(container, opts = {}) {
  const baseRaw = opts.rawJson && typeof opts.rawJson === 'object' ? structuredClone(opts.rawJson) : createDefaultPreset('', opts.name);
  const stConfig = Object.assign({
    useSampling: true,
    enableRegex: true,
    enableSPreset: Boolean(baseRaw.extensions?.SPreset || (Array.isArray(baseRaw.prompts) && baseRaw.prompts.some(p => p && p.identifier === 'SPresetSettings'))),
    enableScripts: false,
    enableFrontendWidgets: true,
    userName: '',
    charName: '',
    personaDescription: '',
    charDescription: '',
    charPersonality: '',
    scenario: ''
  }, opts.stConfig && typeof opts.stConfig === 'object' ? structuredClone(opts.stConfig) : {});

  const preservedHiddenPrompts = (Array.isArray(baseRaw.prompts) ? baseRaw.prompts : [])
    .filter(p => p && p.identifier === 'SPresetSettings')
    .map(p => structuredClone(p));

  const entries = resolveEditableEntries(baseRaw, stConfig.promptOverrides);
  if (!baseRaw.extensions || typeof baseRaw.extensions !== 'object') baseRaw.extensions = {};
  const regexList = Array.isArray(baseRaw.extensions.regex_scripts)
    ? structuredClone(baseRaw.extensions.regex_scripts)
    : [];

  let userPrefix = String(opts.userPrefix || '');
  let userSuffix = String(opts.userSuffix || '');
  let activeTab = 'prompts';
  let searchQuery = '';
  let expandedPromptId = null;
  let expandedRegexIdx = -1;
  let draggedEntry = null;

  const markDirty = () => {
    if (typeof opts.onDirty === 'function') opts.onDirty();
  };

  function getPayload() {
    const out = structuredClone(baseRaw);
    out.prompts = [
      ...entries.map(e => {
        const copy = structuredClone(e);
        copy.enabled = Boolean(e.enabled);
        return copy;
      }),
      ...preservedHiddenPrompts.map(p => structuredClone(p))
    ];
    const orderItems = entries.map(e => ({ identifier: e.identifier, enabled: Boolean(e.enabled) }));
    const existingOrders = Array.isArray(out.prompt_order) ? out.prompt_order.filter(o => Number(o?.character_id) !== 100001) : [];
    existingOrders.push({ character_id: 100001, order: orderItems });
    out.prompt_order = existingOrders;
    if (!out.extensions || typeof out.extensions !== 'object') out.extensions = {};
    out.extensions.regex_scripts = structuredClone(regexList);
    const nextCfg = structuredClone(stConfig);
    nextCfg.promptOverrides = {};
    return { rawJson: out, stConfig: nextCfg, userPrefix, userSuffix };
  }

  function flattenToPlainText() {
    return entries
      .filter(e => e.enabled && !e.marker && String(e.content || '').trim())
      .map(e => String(e.content).trim())
      .join('\n\n');
  }

  function renderTabs(root) {
    const bar = el('div', undefined, 'st-tabs');
    bar.setAttribute('role', 'tablist');
    const enabledPrompts = entries.filter(e => e.enabled && !e.marker).length;
    const totalPrompts = entries.filter(e => !e.marker).length;
    const tabs = [
      { id: 'prompts', label: '提示词编排', count: `${enabledPrompts}/${totalPrompts}` },
      { id: 'sampling', label: '采样参数', count: typeof baseRaw.temperature === 'number' ? `T ${baseRaw.temperature}` : '' },
      { id: 'regex', label: '正则规则', count: String(regexList.length) },
      { id: 'advanced', label: '角色与高级', count: '' }
    ];
    for (const t of tabs) {
      const btn = el('button', undefined, 'st-tab' + (activeTab === t.id ? ' active' : ''));
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', activeTab === t.id ? 'true' : 'false');
      btn.append(el('span', t.label));
      if (t.count) btn.append(el('span', t.count, 'st-tab-cnt'));
      btn.addEventListener('click', () => { activeTab = t.id; render(); });
      bar.append(btn);
    }
    bar.append(el('span', '', 'st-tabs-spacer'));
    const totalChars = entries.filter(e => e.enabled && !e.marker).reduce((s, e) => s + (e.content?.length || 0), 0);
    bar.append(el('span', `已启用约 ${fmtLen(totalChars)} 字`, 'st-tabs-meta'));
    root.append(bar);
  }

  function renderPromptsPane(pane) {
    const tb = el('div', undefined, 'st-toolbar');
    const search = el('input', undefined, 'st-search');
    search.type = 'search';
    search.placeholder = '筛选条目名称或内容…';
    search.value = searchQuery;
    search.addEventListener('input', () => {
      searchQuery = search.value;
      renderPromptList(listBox);
    });
    tb.append(search);

    const addBtn = el('button', '+ 新建条目', 'st-btn st-btn-accent');
    addBtn.type = 'button';
    addBtn.addEventListener('click', () => {
      const id = uid('prompt');
      const entry = {
        identifier: id,
        name: '新提示词 ' + (entries.filter(e => !e.marker).length + 1),
        role: 'system',
        content: '',
        marker: false,
        injection_position: 0,
        injection_depth: 4,
        injection_order: 100,
        enabled: true
      };
      const chatIdx = entries.findIndex(e => e.identifier === 'chatHistory');
      if (chatIdx >= 0) entries.splice(chatIdx, 0, entry);
      else entries.push(entry);
      expandedPromptId = id;
      markDirty();
      render();
    });
    tb.append(addBtn);

    const missingMarkers = Object.keys(MARKER_LABELS).filter(k => !entries.some(e => e.identifier === k));
    if (missingMarkers.length) {
      const sel = el('select', undefined, 'st-select-mini');
      sel.setAttribute('aria-label', '插入占位槽');
      const ph = el('option', '+ 插入槽位…');
      ph.value = '';
      sel.append(ph);
      for (const mk of missingMarkers) {
        const o = el('option', MARKER_LABELS[mk]);
        o.value = mk;
        sel.append(o);
      }
      sel.addEventListener('change', () => {
        const mk = sel.value;
        if (!mk) return;
        entries.push({ identifier: mk, name: MARKER_LABELS[mk], role: 'system', content: '', marker: true, enabled: true });
        markDirty();
        render();
      });
      tb.append(sel);
    }

    pane.append(tb);
    const listBox = el('div', undefined, 'st-prompt-list');
    renderPromptList(listBox);
    pane.append(listBox);
  }

  function renderPromptList(listBox) {
    listBox.replaceChildren();
    const q = searchQuery.trim().toLowerCase();
    const visible = q
      ? entries.filter(e => (e.name || '').toLowerCase().includes(q) || (e.content || '').toLowerCase().includes(q) || (e.identifier || '').toLowerCase().includes(q))
      : entries;

    if (!visible.length) {
      listBox.append(el('div', q ? '没有匹配的条目。' : '还没有提示词条目，点上方「+ 新建条目」开始编排。', 'st-empty-state'));
      return;
    }

    for (const entry of visible) {
      const isExp = expandedPromptId === entry.identifier && !entry.marker;
      const card = el('div', undefined, 'st-prompt-item'
        + (entry.enabled ? '' : ' disabled')
        + (entry.marker ? ' is-marker' : '')
        + (isExp ? ' expanded' : ''));

      const head = el('div', undefined, 'st-prompt-head');
      const grip = el('span', '⠿', 'st-drag');
      grip.draggable = true;
      grip.title = '拖动调整发送顺序';
      grip.addEventListener('click', e => e.stopPropagation());
      grip.addEventListener('dragstart', (ev) => {
        draggedEntry = entry;
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', entry.identifier);
        card.classList.add('dragging');
      });
      grip.addEventListener('dragend', () => {
        draggedEntry = null;
        for (const n of listBox.querySelectorAll('.st-prompt-item')) n.classList.remove('dragging', 'drop-before', 'drop-after');
      });
      card.addEventListener('dragover', (ev) => {
        if (!draggedEntry || draggedEntry === entry) return;
        ev.preventDefault();
        const rect = card.getBoundingClientRect();
        const after = ev.clientY > rect.top + rect.height / 2;
        for (const n of listBox.querySelectorAll('.st-prompt-item')) if (n !== card) n.classList.remove('drop-before', 'drop-after');
        card.classList.toggle('drop-after', after);
        card.classList.toggle('drop-before', !after);
      });
      card.addEventListener('dragleave', (ev) => {
        if (!card.contains(ev.relatedTarget)) card.classList.remove('drop-before', 'drop-after');
      });
      card.addEventListener('drop', (ev) => {
        if (!draggedEntry || draggedEntry === entry) return;
        ev.preventDefault();
        const from = entries.indexOf(draggedEntry);
        const to = entries.indexOf(entry);
        if (from < 0 || to < 0) return;
        const rect = card.getBoundingClientRect();
        const after = ev.clientY > rect.top + rect.height / 2;
        let dest = to + (after ? 1 : 0);
        const [moved] = entries.splice(from, 1);
        if (from < dest) dest--;
        entries.splice(dest, 0, moved);
        draggedEntry = null;
        markDirty();
        render();
      });

      const roleTag = entry.marker
        ? el('span', '槽位', 'st-role st-role-marker')
        : el('span', ROLE_LABELS[entry.role] || 'SYS', 'st-role st-role-' + (entry.role || 'system'));

      const title = el('span', entry.name || entry.identifier, 'st-prompt-title');
      head.append(grip, roleTag, title);

      if (!entry.marker && entry.injection_position === 1) {
        head.append(el('span', `@深度 ${entry.injection_depth ?? 4}`, 'st-depth-tag'));
      }
      if (!entry.marker) {
        head.append(el('span', fmtLen(entry.content?.length || 0) + ' 字', 'st-len'));
      }

      const sw = makeSwitch(entry.enabled, '启用 ' + entry.name, (val) => {
        entry.enabled = val;
        card.classList.toggle('disabled', !val);
        markDirty();
        const cntEl = container.querySelector('.st-tab.active .st-tab-cnt');
        if (cntEl) cntEl.textContent = `${entries.filter(e => e.enabled && !e.marker).length}/${entries.filter(e => !e.marker).length}`;
      });
      head.append(sw);

      if (!entry.marker) {
        const del = el('button', '×', 'st-row-del');
        del.type = 'button';
        del.title = '删除条目';
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = entries.indexOf(entry);
          if (idx >= 0) entries.splice(idx, 1);
          if (expandedPromptId === entry.identifier) expandedPromptId = null;
          markDirty();
          render();
        });
        head.append(del);

        head.addEventListener('click', () => {
          expandedPromptId = isExp ? null : entry.identifier;
          renderPromptList(listBox);
        });
      } else {
        head.append(el('span', '', 'st-row-del-spacer'));
        head.style.cursor = 'default';
      }

      card.append(head);

      if (isExp) {
        const drawer = el('div', undefined, 'st-prompt-drawer');
        const grid = el('div', undefined, 'st-drawer-grid');

        const fName = el('label', undefined, 'st-field');
        fName.append(el('span', '条目名称'));
        const inpName = el('input');
        inpName.value = entry.name;
        inpName.addEventListener('input', () => {
          entry.name = inpName.value;
          title.textContent = entry.name || entry.identifier;
          markDirty();
        });
        fName.append(inpName);

        const fRole = el('label', undefined, 'st-field');
        fRole.append(el('span', '消息角色'));
        const selRole = el('select');
        for (const [rv, rl] of [['system', 'System'], ['user', 'User'], ['assistant', 'Assistant']]) {
          const o = el('option', rl); o.value = rv; selRole.append(o);
        }
        selRole.value = entry.role;
        selRole.addEventListener('change', () => {
          entry.role = selRole.value;
          roleTag.textContent = ROLE_LABELS[entry.role] || 'SYS';
          roleTag.className = 'st-role st-role-' + entry.role;
          markDirty();
        });
        fRole.append(selRole);

        const fPos = el('label', undefined, 'st-field');
        fPos.append(el('span', '注入位置'));
        const selPos = el('select');
        const o0 = el('option', '相对顺序'); o0.value = '0';
        const o1 = el('option', '聊天内深度'); o1.value = '1';
        selPos.append(o0, o1);
        selPos.value = String(entry.injection_position === 1 ? 1 : 0);
        fPos.append(selPos);

        const depthPair = el('div', undefined, 'st-depth-pair');
        depthPair.hidden = entry.injection_position !== 1;
        const fDepth = el('label', undefined, 'st-field');
        fDepth.append(el('span', '深度'));
        const inpDepth = el('input'); inpDepth.type = 'number'; inpDepth.min = '0'; inpDepth.max = '999';
        inpDepth.value = String(entry.injection_depth ?? 4);
        inpDepth.addEventListener('input', () => { entry.injection_depth = Number(inpDepth.value) || 0; markDirty(); });
        fDepth.append(inpDepth);

        const fOrd = el('label', undefined, 'st-field');
        fOrd.append(el('span', '顺序'));
        const inpOrd = el('input'); inpOrd.type = 'number'; inpOrd.min = '0'; inpOrd.max = '9999';
        inpOrd.value = String(entry.injection_order ?? 100);
        inpOrd.addEventListener('input', () => { entry.injection_order = Number(inpOrd.value) || 0; markDirty(); });
        fOrd.append(inpOrd);
        depthPair.append(fDepth, fOrd);

        selPos.addEventListener('change', () => {
          entry.injection_position = Number(selPos.value) === 1 ? 1 : 0;
          depthPair.hidden = entry.injection_position !== 1;
          markDirty();
          renderPromptList(listBox);
        });

        grid.append(fName, fRole, fPos, depthPair);
        drawer.append(grid);

        const ta = el('textarea', undefined, 'st-prompt-textarea');
        ta.spellcheck = false;
        ta.value = entry.content;
        ta.placeholder = '输入该条目的提示词正文… 支持 SillyTavern 宏：{{char}}、{{user}}、{{lastUserMessage}}、{{// 注释}}';
        ta.addEventListener('input', () => {
          entry.content = ta.value;
          markDirty();
          lenInfo.textContent = `${entry.content.length} 字`;
        });
        drawer.append(ta);

        const foot = el('div', undefined, 'st-drawer-foot');
        const lenInfo = el('span', `${entry.content.length} 字`, 'hint');
        const acts = el('div', undefined, 'st-drawer-actions');
        const idxNow = entries.indexOf(entry);

        const bUp = el('button', '上移', 'st-btn'); bUp.type = 'button'; bUp.disabled = idxNow <= 0;
        bUp.addEventListener('click', () => {
          const i = entries.indexOf(entry); if (i <= 0) return;
          [entries[i - 1], entries[i]] = [entries[i], entries[i - 1]];
          markDirty(); renderPromptList(listBox);
        });
        const bDown = el('button', '下移', 'st-btn'); bDown.type = 'button'; bDown.disabled = idxNow >= entries.length - 1;
        bDown.addEventListener('click', () => {
          const i = entries.indexOf(entry); if (i < 0 || i >= entries.length - 1) return;
          [entries[i + 1], entries[i]] = [entries[i], entries[i + 1]];
          markDirty(); renderPromptList(listBox);
        });
        const bDup = el('button', '复制', 'st-btn'); bDup.type = 'button';
        bDup.addEventListener('click', () => {
          const copy = structuredClone(entry);
          copy.identifier = uid('prompt');
          copy.name = (entry.name || '条目') + ' 副本';
          entries.splice(entries.indexOf(entry) + 1, 0, copy);
          expandedPromptId = copy.identifier;
          markDirty(); render();
        });
        const bClose = el('button', '收起', 'st-btn'); bClose.type = 'button';
        bClose.addEventListener('click', () => { expandedPromptId = null; renderPromptList(listBox); });

        acts.append(bUp, bDown, bDup, bClose);
        foot.append(lenInfo, acts);
        drawer.append(foot);
        card.append(drawer);
      }

      listBox.append(card);
    }
  }

  function renderSamplingPane(pane) {
    const scroll = el('div', undefined, 'st-scroll-pane');

    const card1 = el('div', undefined, 'st-section-card');
    const head1 = el('div', undefined, 'st-section-head');
    head1.append(makeSwitchRow(stConfig.useSampling !== false, '对话时启用采样参数覆盖', (v) => {
      stConfig.useSampling = v;
      markDirty();
    }));
    const resetBtn = el('button', '恢复默认', 'st-btn');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      for (const sp of PARAM_SPECS) baseRaw[sp.key] = sp.def;
      delete baseRaw.seed;
      markDirty();
      render();
    });
    head1.append(resetBtn);
    card1.append(head1);

    const grid = el('div', undefined, 'st-param-grid');
    for (const sp of PARAM_SPECS) {
      const box = el('div', undefined, 'st-param-card');
      const top = el('div', undefined, 'st-param-top');
      const lbl = el('div');
      lbl.append(el('div', sp.label, 'st-param-name'), el('div', sp.sub, 'st-param-sub'));
      const cur = typeof baseRaw[sp.key] === 'number' ? baseRaw[sp.key] : sp.def;
      const num = el('input', undefined, 'st-param-num');
      num.type = 'number'; num.min = String(sp.min); num.max = String(sp.max); num.step = String(sp.step);
      num.value = String(cur);
      const rng = el('input', undefined, 'st-slider');
      rng.type = 'range'; rng.min = String(sp.min); rng.max = String(sp.max); rng.step = String(sp.step);
      rng.value = String(Math.min(sp.max, Math.max(sp.min, cur)));

      rng.addEventListener('input', () => {
        const v = Number(rng.value);
        num.value = String(v);
        baseRaw[sp.key] = v;
        markDirty();
      });
      num.addEventListener('input', () => {
        const v = Number(num.value);
        if (!Number.isFinite(v)) return;
        rng.value = String(Math.min(sp.max, Math.max(sp.min, v)));
        baseRaw[sp.key] = v;
        markDirty();
      });

      top.append(lbl, num);
      box.append(top, rng);
      grid.append(box);
    }

    // Seed card
    const seedBox = el('div', undefined, 'st-param-card');
    const seedTop = el('div', undefined, 'st-param-top');
    const seedLbl = el('div');
    seedLbl.append(el('div', 'Seed', 'st-param-name'), el('div', '固定随机种子（留空则随机）', 'st-param-sub'));
    const seedInp = el('input', undefined, 'st-param-num');
    seedInp.type = 'number'; seedInp.placeholder = '随机';
    if (typeof baseRaw.seed === 'number' && baseRaw.seed >= 0) seedInp.value = String(baseRaw.seed);
    seedInp.addEventListener('input', () => {
      const s = seedInp.value.trim();
      if (!s) delete baseRaw.seed;
      else if (Number.isFinite(Number(s))) baseRaw.seed = Math.floor(Number(s));
      markDirty();
    });
    seedTop.append(seedLbl, seedInp);
    seedBox.append(seedTop);
    grid.append(seedBox);

    card1.append(grid);
    scroll.append(card1);

    // Message shaping card
    const card2 = el('div', undefined, 'st-section-card');
    card2.append(el('div', '消息编排与输出控制', 'st-section-title'));
    card2.append(makeSwitchRow(Boolean(baseRaw.squash_system_messages), '合并连续系统消息（squash_system_messages）', (v) => {
      baseRaw.squash_system_messages = v;
      markDirty();
    }));

    const fPre = el('label', undefined, 'st-field');
    fPre.append(el('span', '助手预填（assistant_prefill，留空不启用）'));
    const taPre = el('textarea'); taPre.rows = 2; taPre.spellcheck = false;
    taPre.value = String(baseRaw.assistant_prefill || '');
    taPre.placeholder = '例如：好的，我将直接开始…';
    taPre.addEventListener('input', () => { baseRaw.assistant_prefill = taPre.value; markDirty(); });
    fPre.append(taPre);

    const fStop = el('label', undefined, 'st-field');
    fStop.append(el('span', '停止词（stop，多个用英文逗号分隔）'));
    const inpStop = el('input');
    inpStop.value = Array.isArray(baseRaw.stop) ? baseRaw.stop.join(', ') : '';
    inpStop.placeholder = '例如：</s>, [END]';
    inpStop.addEventListener('input', () => {
      const parts = inpStop.value.split(',').map(s => s.trim()).filter(Boolean);
      if (parts.length) baseRaw.stop = parts; else delete baseRaw.stop;
      markDirty();
    });
    fStop.append(inpStop);

    card2.append(fPre, fStop);
    scroll.append(card2);
    pane.append(scroll);
  }

  function renderRegexPane(pane) {
    const tb = el('div', undefined, 'st-toolbar');
    tb.append(makeSwitchRow(stConfig.enableRegex !== false, '启用双向 Regex（发送前清理 / 展示前重写）', (v) => {
      stConfig.enableRegex = v;
      markDirty();
    }));
    tb.append(el('span', '', 'st-tabs-spacer'));
    const addBtn = el('button', '+ 新建正则', 'st-btn st-btn-accent');
    addBtn.type = 'button';
    addBtn.addEventListener('click', () => {
      regexList.push({
        id: uid('rx'),
        scriptName: '新正则 ' + (regexList.length + 1),
        findRegex: '',
        replaceString: '',
        disabled: false,
        markdownOnly: true,
        promptOnly: false,
        placement: [2],
        minDepth: null,
        maxDepth: null
      });
      expandedRegexIdx = regexList.length - 1;
      markDirty();
      render();
    });
    tb.append(addBtn);
    pane.append(tb);

    const scroll = el('div', undefined, 'st-scroll-pane');
    if (!regexList.length) {
      scroll.append(el('div', '暂无正则规则。可点右上角「+ 新建正则」清理思考标签、改写展示卡片或过滤历史消息。', 'st-empty-state'));
      pane.append(scroll);
      return;
    }

    const list = el('div', undefined, 'st-regex-list');
    regexList.forEach((rx, idx) => {
      const card = el('div', undefined, 'st-regex-card');
      const head = el('div', undefined, 'st-regex-head');
      const sw = makeSwitch(!rx.disabled, '启用正则', (v) => { rx.disabled = !v; markDirty(); });
      const title = el('span', rx.scriptName || `正则 #${idx + 1}`, 'st-prompt-title');
      head.append(sw, title);
      if (rx.promptOnly) head.append(el('span', '发送前', 'st-pill-tag'));
      if (rx.markdownOnly) head.append(el('span', '展示前', 'st-pill-tag'));
      if (!rx.promptOnly && !rx.markdownOnly) head.append(el('span', '双向', 'st-pill-tag'));

      const del = el('button', '×', 'st-row-del');
      del.type = 'button'; del.title = '删除正则'; del.style.opacity = '1';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        regexList.splice(idx, 1);
        if (expandedRegexIdx === idx) expandedRegexIdx = -1;
        markDirty(); render();
      });
      head.append(del);

      head.addEventListener('click', () => {
        expandedRegexIdx = expandedRegexIdx === idx ? -1 : idx;
        render();
      });
      card.append(head);

      if (expandedRegexIdx === idx) {
        const body = el('div', undefined, 'st-regex-body');
        const fName = el('label', undefined, 'st-field');
        fName.append(el('span', '规则名称'));
        const iName = el('input'); iName.value = rx.scriptName || '';
        iName.addEventListener('input', () => { rx.scriptName = iName.value; title.textContent = rx.scriptName || `正则 #${idx + 1}`; markDirty(); });
        fName.append(iName);

        const row2 = el('div', undefined, 'st-regex-row2');
        const fFind = el('label', undefined, 'st-field');
        fFind.append(el('span', '查找正则（支持 /pattern/flags 或纯正则）'));
        const iFind = el('input'); iFind.value = rx.findRegex || ''; iFind.placeholder = '/<think>[\\s\\S]*?<\\/think>/g';
        iFind.addEventListener('input', () => { rx.findRegex = iFind.value; markDirty(); });
        fFind.append(iFind);

        const fRep = el('label', undefined, 'st-field');
        fRep.append(el('span', '替换为（支持 $1、{{match}}）'));
        const iRep = el('input'); iRep.value = rx.replaceString || ''; iRep.placeholder = '留空表示删除匹配内容';
        iRep.addEventListener('input', () => { rx.replaceString = iRep.value; markDirty(); });
        fRep.append(iRep);
        row2.append(fFind, fRep);

        const flags = el('div', undefined, 'st-adv-toggles');
        flags.append(
          makeSwitchRow(Boolean(rx.promptOnly), '仅发送前（promptOnly）', (v) => { rx.promptOnly = v; markDirty(); }),
          makeSwitchRow(Boolean(rx.markdownOnly), '仅展示前（markdownOnly）', (v) => { rx.markdownOnly = v; markDirty(); })
        );

        body.append(fName, row2, flags);
        card.append(body);
      }
      list.append(card);
    });
    scroll.append(list);
    pane.append(scroll);
  }

  function renderAdvancedPane(pane) {
    const scroll = el('div', undefined, 'st-scroll-pane');

    // User prefix / suffix card
    const cWrap = el('div', undefined, 'st-section-card');
    cWrap.append(el('div', '用户消息前后缀槽位（发送时紧贴用户正文，不改聊天显示）', 'st-section-title'));
    const gWrap = el('div', undefined, 'st-adv-grid');
    const fUp = el('label', undefined, 'st-field');
    fUp.append(el('span', '用户消息前缀'));
    const taUp = el('textarea'); taUp.rows = 2; taUp.spellcheck = false; taUp.value = userPrefix;
    taUp.placeholder = '留空表示不加前缀';
    taUp.addEventListener('input', () => {
      userPrefix = taUp.value;
      if (typeof opts.onUserWrapChange === 'function') opts.onUserWrapChange(userPrefix, userSuffix);
      markDirty();
    });
    fUp.append(taUp);

    const fUs = el('label', undefined, 'st-field');
    fUs.append(el('span', '用户消息后缀'));
    const taUs = el('textarea'); taUs.rows = 2; taUs.spellcheck = false; taUs.value = userSuffix;
    taUs.placeholder = '留空表示不加后缀';
    taUs.addEventListener('input', () => {
      userSuffix = taUs.value;
      if (typeof opts.onUserWrapChange === 'function') opts.onUserWrapChange(userPrefix, userSuffix);
      markDirty();
    });
    fUs.append(taUs);
    gWrap.append(fUp, fUs);
    cWrap.append(gWrap);
    scroll.append(cWrap);

    // Character & macro variables
    const cChar = el('div', undefined, 'st-section-card');
    cChar.append(el('div', '角色与宏变量（填充 {{char}} / {{user}} 及占位槽）', 'st-section-title'));
    const gNames = el('div', undefined, 'st-adv-grid');
    for (const [key, label, ph] of [
      ['charName', '角色名 ({{char}})', '例如：Assistant'],
      ['userName', '用户名 ({{user}})', '例如：User']
    ]) {
      const f = el('label', undefined, 'st-field');
      f.append(el('span', label));
      const inp = el('input'); inp.value = String(stConfig[key] || ''); inp.placeholder = ph;
      inp.addEventListener('input', () => { stConfig[key] = inp.value; markDirty(); });
      f.append(inp);
      gNames.append(f);
    }
    cChar.append(gNames);

    const gDesc = el('div', undefined, 'st-adv-grid');
    for (const [key, label] of [
      ['personaDescription', '用户人设 (personaDescription)'],
      ['charDescription', '角色设定 (charDescription)'],
      ['charPersonality', '角色性格 (charPersonality)'],
      ['scenario', '场景背景 (scenario)']
    ]) {
      const f = el('label', undefined, 'st-field');
      f.append(el('span', label));
      const ta = el('textarea'); ta.rows = 2; ta.value = String(stConfig[key] || '');
      ta.addEventListener('input', () => { stConfig[key] = ta.value; markDirty(); });
      f.append(ta);
      gDesc.append(f);
    }
    cChar.append(gDesc);
    scroll.append(cChar);

    // Extensions & runtime switches
    const cExt = el('div', undefined, 'st-section-card');
    cExt.append(el('div', '扩展运行时开关', 'st-section-title'));
    const tRow = el('div', undefined, 'st-adv-toggles');
    tRow.append(
      makeSwitchRow(stConfig.enableSPreset !== false, 'SPreset 增强', (v) => { stConfig.enableSPreset = v; markDirty(); }),
      makeSwitchRow(Boolean(stConfig.enableScripts), '脚本沙箱', (v) => { stConfig.enableScripts = v; markDirty(); }),
      makeSwitchRow(stConfig.enableFrontendWidgets !== false, '交互卡片渲染 (st-widget)', (v) => { stConfig.enableFrontendWidgets = v; markDirty(); })
    );
    cExt.append(tRow);
    const hasSp = Boolean(baseRaw.extensions?.SPreset || preservedHiddenPrompts.length);
    const thCnt = Array.isArray(baseRaw.extensions?.tavern_helper?.scripts) ? baseRaw.extensions.tavern_helper.scripts.length : 0;
    if (hasSp || thCnt) {
      cExt.append(el('div', `已保留导入的扩展配置：${hasSp ? 'SPreset 配置' : ''}${hasSp && thCnt ? ' · ' : ''}${thCnt ? `${thCnt} 个 TavernHelper 脚本` : ''}（保存时原样保留）。`, 'hint'));
    }
    scroll.append(cExt);
    pane.append(scroll);
  }

  function render() {
    container.replaceChildren();
    const root = el('div', undefined, 'st-ed');
    renderTabs(root);
    const pane = el('div', undefined, 'st-pane');
    if (activeTab === 'prompts') renderPromptsPane(pane);
    else if (activeTab === 'sampling') renderSamplingPane(pane);
    else if (activeTab === 'regex') renderRegexPane(pane);
    else renderAdvancedPane(pane);
    root.append(pane);
    container.append(root);
  }

  render();
  return { getPayload, flattenToPlainText, render };
}

window.AllDeStPresetEditor = { createDefaultPreset, createEditor };
})();
