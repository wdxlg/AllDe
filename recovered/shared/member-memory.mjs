// member-memory.mjs — Per-employee unified persistent long-term memory for 团队协作.
// When an employee has `longTermMemory === true`, they operate as a single persistent individual
// across DM, group chat, topic threads, cross-AI messages, and background worker tasks,
// maintaining their own concise Markdown memory file.

import fs from 'node:fs';
import path from 'node:path';

export const MEMBER_MEMORY_TOOL_NAME = 'member_memory';
export const MEMBER_MEMORY_MAX_CHARS = 24000;

export const MEMBER_MEMORY_TOOL_DEFINITION = {
  name: MEMBER_MEMORY_TOOL_NAME,
  title: '维护个人长期记忆',
  description:
    '读写与自维护你自己的统一长期记忆（跨私聊、群聊、话题、跨 AI 消息与后台任务全域共享）。' +
    '支持 read（读取全文）、append（追加一条简明要点/反馈/经验/偏好）、save（用整理去重后的完整 Markdown 覆盖保存，用于精简与维护）、clear（清空）。',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    required: ['action'],
    properties: {
      action: {
        type: 'string',
        enum: ['read', 'append', 'save', 'clear'],
        description: 'read=读取当前记忆；append=追加新要点；save=整理/更新后覆盖全文；clear=清空记忆。'
      },
      content: {
        type: 'string',
        maxLength: MEMBER_MEMORY_MAX_CHARS,
        description: 'append 时为新增的一条或多条要点；save 时为整理后的完整 Markdown 记忆正文。'
      },
      section: {
        type: 'string',
        maxLength: 80,
        description: '可选分组标题（append 时如「用户反馈」「协作约定」「项目经验」）。'
      }
    }
  },
  annotations: {
    title: '个人长期记忆',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false
  }
};

export function canonicalMemberId(memberOrId) {
  const raw = typeof memberOrId === 'string'
    ? memberOrId
    : (memberOrId?.memberId || memberOrId?.id || '');
  return String(raw || '').split('~')[0].trim();
}

export function memberMemoryFilePath(baseDir, memberOrId) {
  const cid = canonicalMemberId(memberOrId);
  if (!baseDir || !cid) return '';
  const safe = cid.replace(/[^a-zA-Z0-9._-]/g, '_');
  return path.join(baseDir, 'member-memory', `${safe}.md`);
}

export function readMemberMemory(baseDir, memberOrId) {
  const fp = memberMemoryFilePath(baseDir, memberOrId);
  if (!fp) return { exists: false, content: '', chars: 0, updatedAt: null, path: '' };
  try {
    const st = fs.statSync(fp);
    const content = fs.readFileSync(fp, 'utf8');
    return {
      exists: true,
      content,
      chars: content.length,
      updatedAt: st.mtime ? st.mtime.toISOString() : null,
      path: fp
    };
  } catch {
    return { exists: false, content: '', chars: 0, updatedAt: null, path: fp };
  }
}

export function writeMemberMemory(baseDir, memberOrId, text) {
  const fp = memberMemoryFilePath(baseDir, memberOrId);
  if (!fp) throw new Error('无效的成员标识或记忆目录。');
  const clean = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!clean) {
    try { fs.rmSync(fp, { force: true }); } catch {}
    return { exists: false, content: '', chars: 0, updatedAt: null, path: fp };
  }
  const clipped = clean.slice(0, MEMBER_MEMORY_MAX_CHARS);
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  const tmp = `${fp}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, clipped + '\n', 'utf8');
  fs.renameSync(tmp, fp);
  return {
    exists: true,
    content: clipped,
    chars: clipped.length,
    updatedAt: new Date().toISOString(),
    path: fp
  };
}

export function clearMemberMemory(baseDir, memberOrId) {
  return writeMemberMemory(baseDir, memberOrId, '');
}

export function executeMemberMemoryTool(baseDir, memberOrId, memberName, rawArgs = {}) {
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
  const action = String(args.action || 'read').trim();
  const cid = canonicalMemberId(memberOrId);
  const label = String(memberName || cid || '成员');

  if (action === 'read') {
    const cur = readMemberMemory(baseDir, cid);
    const payload = { ok: true, action: 'read', member: label, chars: cur.chars, updatedAt: cur.updatedAt, content: cur.content };
    return {
      isError: false,
      structuredContent: payload,
      content: [{ type: 'text', text: cur.content ? `【${label} 的个人长期记忆（${cur.chars} 字）】\n\n${cur.content}` : `【${label} 的个人长期记忆当前为空】` }]
    };
  }

  if (action === 'clear') {
    clearMemberMemory(baseDir, cid);
    const payload = { ok: true, action: 'clear', member: label, chars: 0 };
    return {
      isError: false,
      structuredContent: payload,
      content: [{ type: 'text', text: `已清空「${label}」的个人长期记忆。` }]
    };
  }

  if (action === 'save') {
    const body = String(args.content ?? '').replace(/\r\n/g, '\n').trim();
    if (!body) {
      clearMemberMemory(baseDir, cid);
      const payload = { ok: true, action: 'save', member: label, chars: 0 };
      return {
        isError: false,
        structuredContent: payload,
        content: [{ type: 'text', text: `已将「${label}」的个人长期记忆置空。` }]
      };
    }
    const saved = writeMemberMemory(baseDir, cid, body);
    const payload = { ok: true, action: 'save', member: label, chars: saved.chars, updatedAt: saved.updatedAt };
    return {
      isError: false,
      structuredContent: payload,
      content: [{ type: 'text', text: `已整理并保存「${label}」的个人长期记忆（共 ${saved.chars} 字）。` }]
    };
  }

  if (action === 'append') {
    const entry = String(args.content ?? '').replace(/\r\n/g, '\n').trim();
    if (!entry) {
      return { isError: true, content: [{ type: 'text', text: 'append 时 content 不能为空。' }] };
    }
    const cur = readMemberMemory(baseDir, cid).content.trim();
    const sec = String(args.section || '').trim();
    const stamp = new Date().toISOString().slice(0, 10);
    const formatted = entry.startsWith('-') || entry.startsWith('#')
      ? entry
      : `- [${stamp}] ${entry}`;
    let next = cur;
    if (sec) {
      const heading = `## ${sec}`;
      if (next.includes(heading)) {
        const idx = next.indexOf(heading);
        const afterHead = idx + heading.length;
        const nextHead = next.indexOf('\n## ', afterHead);
        if (nextHead >= 0) {
          next = next.slice(0, nextHead).trimEnd() + '\n' + formatted + '\n\n' + next.slice(nextHead + 1);
        } else {
          next = next.trimEnd() + '\n' + formatted;
        }
      } else {
        next = (next ? next + '\n\n' : '') + `${heading}\n${formatted}`;
      }
    } else {
      next = (next ? next + '\n' : '') + formatted;
    }
    const nearLimit = next.length > MEMBER_MEMORY_MAX_CHARS * 0.85;
    const saved = writeMemberMemory(baseDir, cid, next);
    const payload = { ok: true, action: 'append', member: label, chars: saved.chars, updatedAt: saved.updatedAt, compactRecommended: nearLimit };
    return {
      isError: false,
      structuredContent: payload,
      content: [{
        type: 'text',
        text: `已追加到「${label}」的个人长期记忆（当前共 ${saved.chars} 字）${nearLimit ? '。记忆较长，建议下次用 action="save" 合并去重、精简过时条目。' : '。'}`
      }]
    };
  }

  return { isError: true, content: [{ type: 'text', text: `不支持的 member_memory action：${action}` }] };
}

export function formatMemberMemoryPromptBlock(memberName, content) {
  const body = String(content || '').trim();
  const nearLimit = body.length > MEMBER_MEMORY_MAX_CHARS * 0.8;
  return [
    `<member_long_term_memory member=${JSON.stringify(String(memberName || '成员'))} enabled="true">`,
    `你已开启「独立长期记忆」：无论当前在私聊、群聊、话题、跨 AI 对话还是后台任务中，你都是同一个独立个体，共享这份持久化记忆。`,
    `自维护规范：每当你收到用户或同事的明确反馈、偏好要求、重要决定、经验教训或需要以后记住的事项时，请主动调用 \`member_memory\` 工具记录（新增用 \`action="append"\`，修正/去重/精简过时条目用 \`action="save"\`），不要只在回复里口头说“已记住”却不落盘。${nearLimit ? '（当前记忆已较长，请适时用 action="save" 合并精简。）' : ''}`,
    body ? `当前已保存的个人记忆：\n${body}` : '当前已保存的个人记忆：（暂无记录）',
    `</member_long_term_memory>`
  ].join('\n');
}
