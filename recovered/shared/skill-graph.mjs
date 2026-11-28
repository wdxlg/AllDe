// Skill → 节点图。把 SKILL.md 正文转换成和「工作流」同形的步骤列表（steps[{ id, type, name, …, next }]），
// 供工作流页面画成节点画布，并在 AI 使用这个 Skill 时按步骤显示进度。
// 1) 正文里有 ```flow（或 ```workflow）JSON 代码块时，按它精确画图；
// 2) 否则按标题结构推断：同级标题依次是步骤，某一步下有两个以上子标题时画成「按情况选一种」的分支；
// 3) 没有标题时用顶层编号列表；都没有就画成一个「按 Skill 说明执行」的节点。
const STEP_TYPES = new Set(['ai', 'command', 'tool', 'approval', 'condition', 'choice']);
const NOTE_RE = /(说明|注意事项|注意|备注|须知|边界|参考|附录|适配|变更|更新日志|常见问题|faq|notes?|references?|license|changelog|troubleshoot)/i;
const APPROVAL_RE = /(征得|请用户确认|让用户确认|询问用户|问用户|用户确认|人工确认|审批|ask (the )?user|confirm with|user approval)/i;
const CMD_LANG_RE = /^(bash|sh|shell|zsh|powershell|pwsh|ps1?|cmd|bat|console|terminal)$/i;
const MAX_STEPS = 30;
const clip = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

export function stripFrontmatter(md) { return String(md ?? '').replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n?/, ''); }

function cleanTitle(t) {
  return String(t).replace(/[`*_~]/g, '').replace(/\s+#+\s*$/, '')
    .replace(/^\s*(第\s*[一二三四五六七八九十百\d]+\s*[步章节部分]\s*[:：、.．]?|[一二三四五六七八九十]+\s*[、.．:：]|\(?\d+(\.\d+)*\)?\s*[.、)）:：]?|step\s*\d+\s*[:：.-]?)\s*/i, '')
    .trim() || String(t).trim();
}
function firstPara(text) {
  const out = []; let fence = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) { fence = !fence; if (out.length) break; continue; }
    if (fence || /^\s*#/.test(line) || /^\s*[-|>]{3,}\s*$/.test(line)) continue;
    const t = line.trim(); if (!t) { if (out.length) break; continue; }
    out.push(t.replace(/^[-*+]\s+|^\d+[.)]\s+/, ''));
  }
  return out.join(' ').replace(/[*_`]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
}
function codeBlocks(text) {
  const blocks = [], re = /```([^\n`]*)\n([\s\S]*?)```/g; let m;
  while ((m = re.exec(text))) blocks.push({ lang: m[1].trim().split(/\s+/)[0] || '', code: m[2] });
  return blocks;
}
function firstCommand(code) { return code.split(/\r?\n/).map(l => l.trim()).find(l => l && !/^(#|\/\/|rem\s|::)/i.test(l) && !/^[A-Z_][A-Z0-9_]*=/.test(l)) || code.trim().split(/\r?\n/)[0] || ''; }
function classify(title, text) {
  const blocks = codeBlocks(text), cmd = blocks.find(b => CMD_LANG_RE.test(b.lang) || (!b.lang && /^\s*(\$\s|npm |node |python|git |cd |\.\/|"?\$)/m.test(b.code)));
  const lead = title + ' ' + text.slice(0, 400);
  const base = { detail: clip(text.trim(), 4000), code: cmd ? clip(cmd.code.trim(), 1500) : blocks[0] ? clip(blocks[0].code.trim(), 1500) : '' };
  if (APPROVAL_RE.test(lead)) return { type: 'approval', message: clip(firstPara(text) || title, 200), ...base };
  if (cmd) return { type: 'command', command: clip(firstCommand(cmd.code), 200), commandCount: blocks.filter(b => CMD_LANG_RE.test(b.lang) || !b.lang).length, ...base };
  return { type: 'ai', prompt: clip(firstPara(text) || title, 200), ...base };
}

function explicitFlow(body) {
  const m = body.match(/```(?:flow|workflow)[^\n]*\n([\s\S]*?)```/i);
  if (!m) return null;
  let v; try { v = JSON.parse(m[1]); } catch { return null; }
  const list = Array.isArray(v) ? v : Array.isArray(v?.steps) ? v.steps : null;
  if (!list || !list.length) return null;
  const ids = new Set();
  const steps = list.slice(0, MAX_STEPS).map((s, i) => {
    let id = String(s?.id || 's' + (i + 1)).replace(/[^\w-]/g, '_').slice(0, 40) || 's' + (i + 1);
    while (ids.has(id)) id += '_'; ids.add(id);
    const type = STEP_TYPES.has(s?.type) ? s.type : 'ai';
    const out = { ...s, id, type, name: clip(s?.name || s?.title || id, 80) };
    if (type === 'condition') { out.then = s.then || 'next'; out.else = s.else || 'fail'; } else if (type !== 'choice') out.next = s.next || 'next';
    if (type === 'choice') { out.options = Array.isArray(s.options) ? s.options.map(String) : []; out.next = s.next || 'next'; }
    return out;
  });
  const known = new Set(steps.map(s => s.id));
  for (const s of steps) {
    for (const k of ['next', 'then', 'else']) if (s[k] && !['next', 'end', 'fail'].includes(s[k]) && !known.has(s[k])) s[k] = 'next';
    if (s.options) s.options = s.options.filter(o => known.has(o));
  }
  return steps;
}

function headingsOf(body) {
  const lines = body.split(/\r?\n/), hs = []; let fence = false;
  lines.forEach((line, i) => {
    if (/^\s*```/.test(line)) { fence = !fence; return; }
    if (fence) return;
    const m = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (m) hs.push({ level: m[1].length, text: m[2], line: i });
  });
  return { lines, hs };
}
const sliceText = (lines, from, to) => lines.slice(from, to).join('\n');

export function skillGraph(markdown) {
  const body = stripFrontmatter(markdown);
  const exp = explicitFlow(body);
  if (exp) return { steps: exp, notes: [], explicit: true };
  const { lines, hs } = headingsOf(body), notes = [];
  const counts = new Map(); for (const h of hs) counts.set(h.level, (counts.get(h.level) || 0) + 1);
  const levels = [...counts.keys()].sort((a, b) => a - b);
  const base = levels.find(l => counts.get(l) >= 2) ?? levels.find(l => l > 1) ?? levels[0];
  const raw = [];
  if (base !== undefined) {
    const tops = hs.filter(h => h.level === base);
    tops.forEach((h, i) => {
      const end = (hs.find(x => x.line > h.line && x.level <= base) || { line: lines.length }).line;
      const title = cleanTitle(h.text), text = sliceText(lines, h.line + 1, end);
      if (NOTE_RE.test(title)) { notes.push({ title, text: clip(text.trim(), 3000) }); return; }
      const subs = hs.filter(x => x.line > h.line && x.line < end && x.level === base + 1);
      if (subs.length >= 2) {
        const intro = sliceText(lines, h.line + 1, subs[0].line);
        const opts = subs.map((s, k) => { const e = (hs.find(x => x.line > s.line && x.level <= base + 1) || { line: end }).line; const t = cleanTitle(s.text); return { title: t, ...classify(t, sliceText(lines, s.line + 1, Math.min(e, end))) }; });
        raw.push({ title, type: 'choice', prompt: clip(firstPara(intro) || `按情况选 ${opts.length} 种做法之一`, 200), detail: clip(intro.trim(), 2000), opts });
      } else raw.push({ title, ...classify(title, text) });
    });
    // 只有一个 H1 标题而正文另有内容时，H1 之前的引言不成步骤
  }
  if (!raw.length) {
    const items = []; let fence = false, cur = null;
    for (const line of lines) {
      if (/^\s*```/.test(line)) fence = !fence;
      const m = !fence && /^\s{0,2}(\d+)[.)、]\s+(.+)$/.exec(line);
      if (m) { cur = { title: cleanTitle(m[2]).replace(/[:：]$/, ''), text: m[2] }; items.push(cur); }
      else if (cur) cur.text += '\n' + line;
    }
    for (const it of items) raw.push({ title: clip(it.title, 60), ...classify(it.title, it.text) });
  }
  if (!raw.length) raw.push({ title: '按 Skill 说明执行', type: 'ai', prompt: clip(firstPara(body), 200), detail: clip(body.trim(), 4000), code: '' });

  // 编号与连线：顺序执行；选择节点的各个选项都接到下一步
  const steps = []; let n = 0;
  const top = raw.slice(0, MAX_STEPS).map(r => ({ r, id: 's' + (++n) }));
  top.forEach(({ r, id }, i) => {
    const after = top[i + 1]?.id || 'end';
    const { opts, title, ...rest } = r;
    if (r.type === 'choice') {
      const optIds = opts.map((_, k) => id + String.fromCharCode(97 + k));
      steps.push({ id, name: clip(title, 80), ...rest, options: optIds, next: 'next' });
      opts.forEach((o, k) => { const { title: t, ...orest } = o; steps.push({ id: optIds[k], name: clip(t, 80), ...orest, next: after, optionOf: id }); });
    } else steps.push({ id, name: clip(title, 80), ...rest, next: 'next' });
  });
  return { steps, notes, explicit: false };
}

// 给 AI 看的步骤清单（它按这些 ID 汇报进度）
export function stepOutline(steps) {
  const label = { ai: '', command: '（命令）', tool: '（工具）', approval: '（需用户确认）', condition: '（判断）', choice: '（按情况选一种）' };
  return steps.map(s => `${s.optionOf ? '  - ' : '- '}${s.id} · ${s.name}${label[s.type] || ''}`).join('\n');
}
