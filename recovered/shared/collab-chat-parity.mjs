// collab-chat-parity.mjs — Full Main Chat feature parity for Collaboration actual conversations (group / t:<id> / dm:<id> / sub:<id>).
const vscode = require('vscode');
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import cp from 'node:child_process';
import {
  OC_APPROVAL_RISKY_COMMAND,
  ocApprovalMatch,
  ocApprovalLearn,
  ocApprovalRefreshOwn,
  ocApprovalEnabled
} from './oc-approval-rules.mjs';
import {
  memberWriteViolation,
  memberRequestOptions,
  withFallbackModel,
  toolError,
  patchTargets,
  toolCategory,
  mcpServerOf
} from './member-custom.mjs';
import { claimFiles } from './collab-ports.mjs';
import { formatAiExchangeMarkdownCard, formatAiExchangeReplyMarkdown, formatAiExchangeSentMarkdown } from './allde-ai-bus.mjs';

const MENTION_KEYWORD_RE = /(?:^|[\s(（,，])[@#](codebase|git|changes|diff|problems|errors)(?=$|[\s,，.。:：;；!?！？)）])/gi;
const MENTION_FILE_RE = /(?:^|[\s(（,，])@((?:[\w.\-\u3400-\u9fff]+[\\/])*[\w.\-\u3400-\u9fff]+\.[A-Za-z0-9]{1,10})(?=$|[\s,，。:：;；!?！？)）])/g;

function runGitSilent(root, args) {
  return new Promise(resolve => {
    cp.execFile('git', args, { cwd: root, maxBuffer: 16 * 1024 * 1024, timeout: 15000, windowsHide: true }, (err, stdout) => {
      resolve(err ? '' : String(stdout || ''));
    });
  });
}

function findFileInRootSync(root, relOrBase, maxVisited = 2500) {
  const normalized = relOrBase.replace(/\\/g, '/');
  const direct = path.resolve(root, normalized);
  try {
    if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  } catch {}
  const wantBase = path.basename(normalized).toLowerCase();
  const skip = new Set(['.git', 'node_modules', 'dist', 'out', 'out-build', 'build', '.next', '.venv', '__pycache__']);
  const queue = [root];
  let visited = 0;
  while (queue.length && visited < maxVisited) {
    const dir = queue.shift();
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      visited++;
      if (ent.isDirectory()) {
        if (!skip.has(ent.name)) queue.push(path.join(dir, ent.name));
      } else if (ent.isFile() && ent.name.toLowerCase() === wantBase) {
        const full = path.join(dir, ent.name);
        if (full.replace(/\\/g, '/').toLowerCase().endsWith(normalized.toLowerCase())) return full;
      }
    }
  }
  return '';
}

export async function expandCollabMentions(prompt, root, { bridge, owner, log } = {}) {
  const text = String(prompt ?? '');
  const kinds = new Set();
  for (const m of text.matchAll(MENTION_KEYWORD_RE)) {
    const k = m[1].toLowerCase();
    kinds.add(k === 'changes' || k === 'diff' ? 'git' : k === 'errors' ? 'problems' : k);
  }
  const files = [];
  for (const m of text.matchAll(MENTION_FILE_RE)) {
    if (!files.includes(m[1])) files.push(m[1]);
  }
  if (!kinds.size && !files.length) return '';
  const query = text.replace(MENTION_KEYWORD_RE, ' ').replace(MENTION_FILE_RE, ' ').replace(/\s+/g, ' ').trim();
  const parts = [];

  if (kinds.has('codebase') && root) {
    try {
      if (globalThis.__ocCodebaseIndex?.search) {
        const out = await globalThis.__ocCodebaseIndex.search(root, { query: query || text, limit: 8 });
        const body = (out?.results || []).map(r => `### ${r.rel}:${r.start}-${r.end}\n${r.snippet?.text || ''}`).join('\n\n');
        parts.push(`<codebase_search_results query="${query.replace(/"/g, "'").slice(0, 180)}">\n${body || '（未找到匹配代码片段）'}\n</codebase_search_results>`);
      } else if (bridge?.dispatcher?.dispatch) {
        const res = await bridge.dispatcher.dispatch('codebase_search', { query: query || text, path: root, limit: 8 }, { commandOwnerId: owner, taskOwnerId: owner });
        const body = (res?.content || []).filter(p => p?.type === 'text').map(p => p.text).join('\n');
        if (body) parts.push(`<codebase_search_results>\n${clipText(body, 20000)}\n</codebase_search_results>`);
      }
    } catch (err) { log?.(`[mentions] codebase: ${err?.message || err}`); }
  }

  if (kinds.has('git') && root) {
    const [branch, status, stat, diff, logTxt] = await Promise.all([
      runGitSilent(root, ['rev-parse', '--abbrev-ref', 'HEAD']),
      runGitSilent(root, ['status', '--short']),
      runGitSilent(root, ['diff', 'HEAD', '--stat']),
      runGitSilent(root, ['diff', 'HEAD', '--unified=2']),
      runGitSilent(root, ['log', '--oneline', '-8'])
    ]);
    if (status || diff.trim() || logTxt) {
      parts.push(`<git_context branch="${branch.trim()}">\n## status\n${clipText(status.trim() || '（干净）', 6000)}\n## 未提交改动\n${clipText((stat + '\n' + diff).trim() || '（无）', 28000)}\n## 最近提交\n${logTxt.trim()}\n</git_context>`);
    } else {
      parts.push('<git_context>当前工作区无 Git 仓库或无可读状态。</git_context>');
    }
  }

  if (kinds.has('problems')) {
    const rows = [];
    try {
      for (const [uri, diags] of vscode.languages.getDiagnostics()) {
        if (root && uri.scheme === 'file' && !isInsideRoot(root, uri.fsPath)) continue;
        for (const d of diags) {
          if (d.severity > vscode.DiagnosticSeverity.Warning) continue;
          const rel = root && uri.scheme === 'file' ? path.relative(root, uri.fsPath).replace(/\\/g, '/') : vscode.workspace.asRelativePath(uri);
          rows.push(`${d.severity === vscode.DiagnosticSeverity.Error ? '错误' : '警告'} ${rel}:${d.range.start.line + 1}:${d.range.start.character + 1} ${String(d.message || '').split('\n')[0]}`);
          if (rows.length >= 80) break;
        }
        if (rows.length >= 80) break;
      }
    } catch {}
    parts.push(`<editor_problems count="${rows.length}">\n${rows.join('\n') || '（当前工作区没有错误或警告）'}\n</editor_problems>`);
  }

  let total = parts.join('').length;
  for (const name of files.slice(0, 6)) {
    if (total > 55000 || !root) break;
    const found = findFileInRootSync(root, name);
    if (!found) {
      parts.push(`<mentioned_file mention="@${name}">未在当前对话工作区找到该文件。</mentioned_file>`);
      continue;
    }
    try {
      const st = fs.statSync(found);
      const rel = path.relative(root, found).replace(/\\/g, '/');
      if (st.size > 512 * 1024) {
        parts.push(`<mentioned_file path="${rel}" size="${st.size}">文件较大（${Math.round(st.size / 1024)} KB），请使用 read_files 按行分段读取。</mentioned_file>`);
        continue;
      }
      const raw = fs.readFileSync(found, 'utf8');
      const numbered = raw.split(/\r?\n/).map((l, i) => `${i + 1}: ${l}`).join('\n');
      const blk = `<mentioned_file path="${rel}">\n${clipText(numbered, Math.min(18000, 60000 - total))}\n</mentioned_file>`;
      parts.push(blk);
      total += blk.length;
    } catch {}
  }

  return parts.length ? `<allde_mentions>\n用户在消息中通过 @ 引用了以下上下文：\n${parts.join('\n\n')}\n</allde_mentions>` : '';
}

const IMAGE_EXT_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml'
};

const MIME_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/bmp': '.bmp',
  'image/svg+xml': '.svg'
};

// Safe read-only shell commands auto-approved in 'ask' mode (matching Main Chat read-only command auto-approval)
const SAFE_READONLY_CMD_RE = /^\s*(?:git\s+(?:status|diff|log|show|branch|rev-parse|ls-files|remote\s+-v|tag\s+-l)\b|ls\b|dir\b|pwd\b|echo\b|type\b|cat\b|head\b|tail\b|wc\b|which\b|where\b|whoami\b|uname\b|node\s+(?:-v|--version)\b|npm\s+(?:-v|--version|ls|list|outdated)\b|pnpm\s+(?:-v|--version|ls|list)\b|python3?\s+--version\b|rg\b|grep\b|findstr\b)/i;
const SHELL_CHAIN_OR_REDIRECT_RE = /[;&|`$<>]|\b(?:rm|del|erase|mv|move|cp|copy|mkdir|rmdir|rd|touch|chmod|chown|sed\s+-i|perl\s+-i|powershell|pwsh|cmd\s+\/c|bash\s+-c|sh\s+-c)\b/i;

const EXCLUDED_COLLAB_CHAT_TOOLS = new Set([
  'desktop_prompt',
  'start',
  'handoff',
  'bridge_create_task',
  'bridge_claim_task',
  'bridge_update_task',
  'bridge_join_collaboration',
  'bridge_leave_collaboration',
  'bridge_checkpoint_task',
  'bridge_resume_task',
  'bridge_send_message',
  'bridge_list_messages',
  'bridge_ack_message',
  'bridge_wait_messages',
  'bridge_get_collaboration',
  'bridge_get_execution',
  'bridge_get_tool_gates',
  'bridge_wait_team',
  'D',
  'duty',
  'duty_wait',
  'duty_report',
  'duty_leave',
  'duty_takeover',
  'chat_join',
  'chat_read',
  'chat_post',
  'chat_wait'
]);

const PRESENT_FILES_DEFINITION = {
  name: 'present_files',
  description: '在对话产物栏展示本轮生成或修改的关键交付文件（文档、图片、脚本、报告等），供用户直接预览或打开。',
  inputSchema: {
    type: 'object',
    properties: {
      files: {
        type: 'array',
        description: '文件路径列表（绝对路径或工作区相对路径）',
        items: {
          type: 'object',
          properties: {
            path: { type: 'string', description: '文件路径' },
            title: { type: 'string', description: '展示标题（可选）' }
          },
          required: ['path']
        }
      }
    },
    required: ['files']
  }
};

const WAIT_FOR_EVENT_DEFINITION = {
  name: 'wait_for_event',
  description: '挂起等待定时（timer）或文件变更（file_change）事件后再继续（挂起期间零 token 消耗）。',
  inputSchema: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ['timer', 'file_change'], description: 'timer（定时）或 file_change（文件修改）' },
      seconds: { type: 'number', description: '等待秒数（timer 必填；file_change 超时上限，最大 300）' },
      path: { type: 'string', description: 'file_change 监听的文件或目录路径' }
    },
    required: ['kind']
  }
};

const BRIDGE_ASK_USER_DEFINITION = {
  name: 'bridge_ask_user',
  description: '在协作对话中展示交互式提问卡片（支持推荐项与自定义回答），等待用户确认后同轮继续。',
  inputSchema: {
    type: 'object',
    properties: {
      question: { type: 'string', description: '单个问题正文（当不使用 questions 数组时）' },
      questions: {
        type: 'array',
        description: '结构化问题列表（最多 4 题）',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            options: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  label: { type: 'string' },
                  description: { type: 'string' },
                  recommended: { type: 'boolean' }
                },
                required: ['id', 'label']
              }
            },
            recommended_option_id: { type: 'string' },
            recommendation: { type: 'string' },
            allow_custom: { type: 'boolean' }
          },
          required: ['question']
        }
      }
    }
  }
};

export function deterministicOwnerUuid(seed) {
  const h = crypto.createHash('sha256').update(String(seed || '')).digest('hex');
  return `native-chat:${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function clipText(value, max = 4000) {
  let s;
  try { s = typeof value === 'string' ? value : JSON.stringify(value, null, 2); }
  catch { s = String(value ?? ''); }
  s = String(s ?? '');
  return s.length > max ? `${s.slice(0, max)}\n…（已截断 ${s.length - max} 字）` : s;
}

function isInsideRoot(root, targetPath) {
  if (!root || !targetPath) return false;
  const a = path.resolve(root);
  const b = path.resolve(targetPath);
  const win = process.platform === 'win32';
  const A = win ? a.toLowerCase() : a;
  const B = win ? b.toLowerCase() : b;
  return B === A || B.startsWith(A.endsWith(path.sep) ? A : A + path.sep);
}

export function isSafeReadOnlyShellCommand(command) {
  const cmd = String(command ?? '').trim();
  if (!cmd || cmd.length > 400) return false;
  if (OC_APPROVAL_RISKY_COMMAND.test(cmd)) return false;
  if (SHELL_CHAIN_OR_REDIRECT_RE.test(cmd)) return false;
  return SAFE_READONLY_CMD_RE.test(cmd);
}

export function dangerousOperationReason(toolName, args, root) {
  const bare = String(toolName || '').split('__').pop();
  if (bare === 'run_command' || bare === 'send_command_input') {
    const cmd = String(args?.command ?? args?.input ?? '');
    if (OC_APPROVAL_RISKY_COMMAND.test(cmd)) return '命令包含删除、强制覆盖、提权或重写历史等高风险操作';
    if (root && typeof args?.cwd === 'string' && args.cwd.trim()) {
      const abs = path.isAbsolute(args.cwd) ? path.resolve(args.cwd) : path.resolve(root, args.cwd);
      if (!isInsideRoot(root, abs)) return `命令执行目录（${abs}）在当前对话工作区之外`;
    }
  }
  if (bare === 'apply_patch' && typeof args?.patch === 'string') {
    const targets = patchTargets(args.patch);
    const deleted = targets.filter(t => t.action === 'delete');
    if (deleted.length) return `补丁将删除文件：${deleted.map(d => d.path).slice(0, 4).join('、')}`;
    if (root) {
      const outside = targets.filter(t => {
        const abs = path.isAbsolute(t.path) ? path.resolve(t.path) : path.resolve(root, t.path);
        return !isInsideRoot(root, abs);
      });
      if (outside.length) return `补丁将修改当前对话工作区之外的文件：${outside.map(o => o.path).slice(0, 3).join('、')}`;
    }
  }
  return '';
}

// ---------------------------------------------------------------------------
// 1. Attachments & Multimodal Image Store
// ---------------------------------------------------------------------------
export function createCollabAttachmentStore(teamDir) {
  const baseDir = path.join(teamDir, 'attachments');

  function teamAttDir(teamId) {
    const safe = String(teamId || 'global').replace(/[^a-zA-Z0-9_-]/g, '_');
    const dir = path.join(baseDir, safe);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  function guessMime(name, explicitMime) {
    if (typeof explicitMime === 'string' && explicitMime.includes('/')) return explicitMime.toLowerCase();
    const ext = path.extname(String(name || '')).toLowerCase();
    if (IMAGE_EXT_MIME[ext]) return IMAGE_EXT_MIME[ext];
    if (['.md', '.txt', '.json', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.css', '.html', '.py', '.yml', '.yaml', '.toml', '.xml', '.csv', '.sh', '.bat', '.cmd', '.ps1', '.rs', '.go', '.java', '.c', '.cpp', '.h'].includes(ext)) return 'text/plain';
    return 'application/octet-stream';
  }

  /**
   * Saves uploaded/pasted/dropped attachments to disk and returns normalized attachment descriptors:
   * [{ id, name, path, size, mimeType, kind: 'image'|'text'|'binary', lines?, previewDataUrl? }]
   */
  function saveIncomingAttachments(teamId, rawList, workspaceRoot) {
    if (!Array.isArray(rawList) || !rawList.length) return [];
    const out = [];
    const dir = teamAttDir(teamId);
    for (const item of rawList.slice(0, 24)) {
      if (!item || typeof item !== 'object') continue;
      const name = path.basename(String(item.name || 'attachment')).slice(0, 140) || 'attachment';
      let buffer = null;
      let filePath = typeof item.path === 'string' && item.path.trim() ? item.path.trim() : '';
      let mimeType = guessMime(name, item.mimeType || item.type);

      if (typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:')) {
        const m = item.dataUrl.match(/^data:([^;,]+)?(?:;base64)?,([\s\S]*)$/);
        if (m) {
          if (m[1]) mimeType = m[1].toLowerCase();
          buffer = Buffer.from(m[2], 'base64');
        }
      } else if (typeof item.base64 === 'string' && item.base64) {
        buffer = Buffer.from(item.base64.replace(/^data:[^,]+,/, ''), 'base64');
      } else if (typeof item.text === 'string') {
        buffer = Buffer.from(item.text, 'utf8');
        if (mimeType === 'application/octet-stream') mimeType = 'text/plain';
      } else if (filePath) {
        const abs = path.isAbsolute(filePath) ? filePath : (workspaceRoot ? path.resolve(workspaceRoot, filePath) : '');
        if (abs && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
          filePath = abs;
          mimeType = guessMime(abs, item.mimeType);
          const stat = fs.statSync(abs);
          if (mimeType.startsWith('image/') && stat.size <= 25 * 1024 * 1024) {
            buffer = fs.readFileSync(abs);
          } else {
            const isNullBin = (() => {
              try {
                const fd = fs.openSync(abs, 'r');
                const probe = Buffer.alloc(Math.min(4096, stat.size));
                fs.readSync(fd, probe, 0, probe.length, 0);
                fs.closeSync(fd);
                return probe.includes(0);
              } catch { return true; }
            })();
            out.push({
              id: 'att_' + crypto.createHash('sha1').update(abs + ':' + stat.mtimeMs).digest('hex').slice(0, 14),
              name: path.basename(abs),
              path: abs,
              size: stat.size,
              mimeType,
              kind: mimeType.startsWith('image/') ? 'image' : (isNullBin ? 'binary' : 'text'),
              ...(typeof item.range === 'string' && item.range ? { range: item.range } : {})
            });
            continue;
          }
        }
      }

      if (!buffer || !buffer.length) continue;
      const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
      const ext = path.extname(name) || MIME_EXT[mimeType] || '.bin';
      const baseName = path.basename(name, path.extname(name)).replace(/[^a-zA-Z0-9_\u4e00-\u9fa5.-]/g, '_').slice(0, 48) || 'file';
      const savedPath = filePath && fs.existsSync(filePath) ? filePath : path.join(dir, `${baseName}-${hash}${ext}`);
      if (savedPath !== filePath && !fs.existsSync(savedPath)) {
        fs.writeFileSync(savedPath, buffer);
      }
      const isImg = mimeType.startsWith('image/') && mimeType !== 'image/svg+xml'
        || ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'].includes(ext.toLowerCase());
      const isText = !isImg && !buffer.subarray(0, Math.min(4096, buffer.length)).includes(0);
      out.push({
        id: 'att_' + hash,
        name,
        path: savedPath,
        size: buffer.length,
        mimeType: isImg && !mimeType.startsWith('image/') ? (IMAGE_EXT_MIME[ext.toLowerCase()] || 'image/png') : mimeType,
        kind: isImg ? 'image' : (isText ? 'text' : 'binary')
      });
    }
    return out;
  }

  /**
   * Builds multimodal images array + prompt attachment block from message attachments.
   */
  function buildTurnAttachmentsPayload(attachments) {
    if (!Array.isArray(attachments) || !attachments.length) return { images: [], promptBlock: '' };
    const images = [];
    const blocks = [];
    for (const att of attachments) {
      if (!att || typeof att !== 'object' || !att.path) continue;
      let stat = null;
      try { stat = fs.statSync(att.path); } catch {}
      if (!stat || !stat.isFile()) {
        blocks.push(`<attachment name="${att.name || path.basename(att.path)}" path="${att.path}" status="missing" />`);
        continue;
      }
      if (att.kind === 'image' || String(att.mimeType || '').startsWith('image/')) {
        try {
          if (stat.size <= 25 * 1024 * 1024 && att.mimeType !== 'image/svg+xml') {
            const bytes = fs.readFileSync(att.path);
            images.push({
              mimeType: att.mimeType || IMAGE_EXT_MIME[path.extname(att.path).toLowerCase()] || 'image/png',
              data: bytes.toString('base64'),
              name: att.name || path.basename(att.path)
            });
          }
          blocks.push(`<attached_image name="${att.name || path.basename(att.path)}" path="${att.path}" size="${stat.size}" />`);
        } catch {}
        continue;
      }
      if (att.kind === 'text') {
        try {
          if (stat.size <= 128 * 1024) {
            const content = fs.readFileSync(att.path, 'utf8');
            blocks.push(`<attached_file name="${att.name || path.basename(att.path)}" path="${att.path}" size="${stat.size}">\n${content}\n</attached_file>`);
          } else {
            const fd = fs.openSync(att.path, 'r');
            const headBuf = Buffer.alloc(16 * 1024);
            const bytesRead = fs.readSync(fd, headBuf, 0, headBuf.length, 0);
            fs.closeSync(fd);
            const preview = headBuf.subarray(0, bytesRead).toString('utf8');
            blocks.push(`<attached_file name="${att.name || path.basename(att.path)}" path="${att.path}" size="${stat.size}" partial="true" note="文件较大（${Math.round(stat.size / 1024)} KB），以下为前 16KB 预览；如需完整或指定行内容请调用 read_files 按 start_line/end_line 分段读取">\n${preview}\n</attached_file>`);
          }
        } catch {
          blocks.push(`<attached_file name="${att.name || path.basename(att.path)}" path="${att.path}" size="${stat.size}" />`);
        }
        continue;
      }
      blocks.push(`<attached_binary name="${att.name || path.basename(att.path)}" path="${att.path}" mime="${att.mimeType || 'application/octet-stream'}" size="${stat.size}" note="二进制/大文件已就绪，可通过工具按路径直接读取或处理" />`);
    }
    return {
      images,
      promptBlock: blocks.length ? `\n\n<attachments>\n${blocks.join('\n\n')}\n</attachments>` : ''
    };
  }

  function readImageDataUrl(targetPath, workspaceRoot, maxBytes = 8 * 1024 * 1024) {
    if (!targetPath || typeof targetPath !== 'string') return null;
    let raw = targetPath.trim();
    if (/^data:image\//i.test(raw)) return raw;
    if (/^file:\/\//i.test(raw)) {
      try { raw = vscode.Uri.parse(raw).fsPath; } catch {}
    }
    const abs = path.isAbsolute(raw) ? path.resolve(raw) : (workspaceRoot ? path.resolve(workspaceRoot, raw) : '');
    if (!abs) return null;
    try {
      const stat = fs.statSync(abs);
      if (!stat.isFile() || stat.size <= 0 || stat.size > maxBytes) return null;
      const ext = path.extname(abs).toLowerCase();
      const mime = IMAGE_EXT_MIME[ext];
      if (!mime) return null;
      const b64 = fs.readFileSync(abs).toString('base64');
      return `data:${mime};base64,${b64}`;
    } catch {
      return null;
    }
  }

  return { teamAttDir, saveIncomingAttachments, buildTurnAttachmentsPayload, readImageDataUrl };
}

// ---------------------------------------------------------------------------
// 2. Custom Commands (.allde/commands/*.md), Project Rules (.allde/rules/*.md), Custom Tools (.allde/tools/*.json)
// ---------------------------------------------------------------------------
function customAllDeDirs(workspaceRoot) {
  const dirs = [];
  if (workspaceRoot && fs.existsSync(workspaceRoot)) {
    dirs.push({ scope: 'workspace', dir: path.join(workspaceRoot, '.allde') });
  }
  const homeDir = path.join(os.homedir(), '.allde');
  if (fs.existsSync(homeDir)) {
    dirs.push({ scope: 'user', dir: homeDir });
  }
  return dirs;
}

function parseFrontmatter(markdown) {
  const text = String(markdown ?? '');
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    let val = kv[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    else if (val === 'true') val = true;
    else if (val === 'false') val = false;
    meta[kv[1]] = val;
  }
  return { meta, body: m[2] };
}

export function listCollabSlashCommands(workspaceRoot) {
  const builtins = [
    { name: 'compact', label: '/compact', hint: '[重点说明]', description: '立即压缩当前对话历史上下文，释放上下文窗口', builtin: true },
    { name: 'goal', label: '/goal', hint: '<目标> [--check 命令] [--max N]', description: '目标循环：每轮自动运行验收检查，未通过自动继续直到达成', builtin: true },
    { name: 'clear', label: '/clear', hint: '', description: '清空当前对话消息与上下文摘要', builtin: true },
    { name: 'tools', label: '/tools', hint: '', description: '打开工具管理与开关面板', builtin: true },
    { name: 'commands', label: '/commands', hint: '', description: '管理自定义斜杠命令（.allde/commands）', builtin: true },
    { name: 'skills', label: '/skills', hint: '', description: '查看或管理已安装的 Skills', builtin: true },
    { name: 'memory', label: '/memory', hint: '', description: '打开或查看当前项目记忆', builtin: true }
  ];
  const custom = [];
  const seen = new Set(builtins.map(b => b.name));
  for (const { scope, dir } of customAllDeDirs(workspaceRoot)) {
    const cmdDir = path.join(dir, 'commands');
    if (!fs.existsSync(cmdDir)) continue;
    let entries = [];
    try { entries = fs.readdirSync(cmdDir); } catch { continue; }
    for (const entry of entries.sort()) {
      if (!entry.toLowerCase().endsWith('.md')) continue;
      const name = entry.slice(0, -3).trim();
      if (!name || seen.has(name)) continue;
      const file = path.join(cmdDir, entry);
      try {
        const raw = fs.readFileSync(file, 'utf8');
        const { meta, body } = parseFrontmatter(raw);
        seen.add(name);
        custom.push({
          name,
          label: '/' + name,
          hint: String(meta['argument-hint'] || meta.argumentHint || ''),
          description: String(meta.description || body.split(/\r?\n/).find(Boolean) || '自定义命令').slice(0, 140),
          scope,
          file,
          tools: typeof meta.tools === 'string' ? meta.tools.split(',').map(s => s.trim()).filter(Boolean) : null,
          subtask: meta.subtask === true
        });
      } catch {}
    }
  }
  return [...builtins, ...custom];
}

export function expandCustomSlashCommand(text, workspaceRoot) {
  const m = String(text || '').trim().match(/^\/([A-Za-z0-9_\u4e00-\u9fa5-]+)(?:\s+([\s\S]*))?$/);
  if (!m) return null;
  const cmdName = m[1];
  const rawArgs = (m[2] || '').trim();
  for (const { dir } of customAllDeDirs(workspaceRoot)) {
    const file = path.join(dir, 'commands', cmdName + '.md');
    if (!fs.existsSync(file)) continue;
    try {
      const raw = fs.readFileSync(file, 'utf8');
      const { meta, body } = parseFrontmatter(raw);
      const parts = rawArgs ? (rawArgs.match(/"[^"]*"|'[^']*'|\S+/g) || []).map(s => s.replace(/^["']|["']$/g, '')) : [];
      let expanded = body.replace(/\$ARGUMENTS\b/g, () => rawArgs);
      expanded = expanded.replace(/\$([1-9])/g, (_, idx) => parts[Number(idx) - 1] ?? '');
      // Expand !`shell command` snippets inside custom command markdown (bounded 8s)
      expanded = expanded.replace(/!`([^`\r\n]{1,300})`/g, (_, shCmd) => {
        if (!workspaceRoot || vscode.workspace.isTrusted === false) return '';
        try {
          return cp.execSync(shCmd, { cwd: workspaceRoot, encoding: 'utf8', timeout: 8000, windowsHide: true, maxBuffer: 256 * 1024 }).trim();
        } catch (err) {
          return `[命令失败: ${String(err?.message || err).slice(0, 120)}]`;
        }
      });
      if (!body.includes('$ARGUMENTS') && !/\$[1-9]/.test(body) && rawArgs) {
        expanded = `${expanded.trim()}\n\n用户输入参数：${rawArgs}`;
      }
      return {
        name: cmdName,
        expandedPrompt: expanded.trim(),
        tools: typeof meta.tools === 'string' ? meta.tools.split(',').map(s => s.trim()).filter(Boolean) : null,
        model: typeof meta.model === 'string' ? meta.model.trim() : '',
        subtask: meta.subtask === true
      };
    } catch {}
  }
  return null;
}

export function parseCollabGoalCommand(text) {
  const m = String(text || '').trim().match(/^\/goal(?:\s+([\s\S]*))?$/i);
  if (!m) return null;
  let rest = String(m[1] || '').trim();
  if (!rest) {
    return { error: '用法：`/goal <目标描述> [--check <验收命令>] [--max <最大轮数>]`\n示例：`/goal 修复所有单测报错 --check "npm test" --max 5`' };
  }
  let maxRounds = 6;
  let checkCmd = '';
  const maxMatch = rest.match(/(?:^|\s)--max(?:\s+|=)(\d+)/i);
  if (maxMatch) {
    maxRounds = Math.min(20, Math.max(1, Number(maxMatch[1]) || 6));
    rest = rest.replace(maxMatch[0], ' ').trim();
  }
  const checkMatch = rest.match(/(?:^|\s)--check(?:\s+|=)(?:"([^"]+)"|'([^']+)'|(\S+))/i);
  if (checkMatch) {
    checkCmd = (checkMatch[1] || checkMatch[2] || checkMatch[3] || '').trim();
    rest = rest.replace(checkMatch[0], ' ').trim();
  }
  if (!rest) {
    return { error: '请在 `/goal` 后填写具体目标描述。' };
  }
  return { goal: rest, check: checkCmd, maxRounds };
}

export async function runCollabGoalCheck(checkCmd, cwd, token) {
  return new Promise(resolve => {
    if (!checkCmd) { resolve({ ok: true, summary: '无外部命令检查' }); return; }
    const child = cp.spawn(checkCmd, { cwd: cwd || process.cwd(), shell: true, windowsHide: true });
    let out = '';
    const sub = token?.onCancellationRequested?.(() => { try { child.kill(); } catch {} });
    const timer = null; /* no-caps-20261210: 目标检查命令不设 5 分钟上限，取消时才停止 */
    child.stdout?.on('data', d => { if (out.length < 16000) out += String(d); });
    child.stderr?.on('data', d => { if (out.length < 16000) out += String(d); });
    child.on('close', code => {
      clearTimeout(timer);
      sub?.dispose?.();
      if (token?.isCancellationRequested) { resolve({ ok: false, canceled: true, summary: '已取消' }); return; }
      resolve({
        ok: code === 0,
        code,
        output: out.slice(-4000),
        summary: code === 0 ? `验收命令通过（exit 0）` : `验收命令未通过（exit ${code ?? 'null'}）`
      });
    });
    child.on('error', err => {
      clearTimeout(timer);
      sub?.dispose?.();
      resolve({ ok: false, output: String(err?.message || err), summary: `验收命令执行失败：${err?.message || err}` });
    });
  });
}

function globToRegExp(glob) {
  const esc = String(glob || '').trim().replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '<<GLOBSTAR>>')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/<<GLOBSTAR>>/g, '.*');
  return new RegExp('^' + esc + '$', 'i');
}

export function loadCollabProjectRules(workspaceRoot, candidatePaths = []) {
  if (!workspaceRoot || vscode.workspace.isTrusted === false) return '';
  const relCandidates = candidatePaths
    .filter(Boolean)
    .map(p => {
      const abs = path.isAbsolute(p) ? p : path.resolve(workspaceRoot, p);
      return path.relative(workspaceRoot, abs).replace(/\\/g, '/');
    })
    .filter(r => r && !r.startsWith('..'));

  const sections = [];
  for (const { scope, dir } of customAllDeDirs(workspaceRoot)) {
    if (scope === 'workspace' && vscode.workspace.isTrusted === false) continue;
    const rulesDir = path.join(dir, 'rules');
    if (!fs.existsSync(rulesDir)) continue;
    let files = [];
    try { files = fs.readdirSync(rulesDir).filter(f => f.toLowerCase().endsWith('.md')).sort(); } catch { continue; }
    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(rulesDir, file), 'utf8');
        const { meta, body } = parseFrontmatter(raw);
        if (!body.trim()) continue;
        const globs = typeof meta.globs === 'string' ? meta.globs.split(',').map(s => s.trim()).filter(Boolean) : [];
        const always = meta.alwaysApply === true || globs.length === 0;
        const matched = always || globs.some(g => {
          const re = globToRegExp(g);
          return relCandidates.some(rc => re.test(rc) || re.test(path.basename(rc)));
        });
        if (matched) {
          sections.push(`### ${file.slice(0, -3)}\n${body.trim()}`);
        }
      } catch {}
    }
  }
  return sections.join('\n\n').slice(0, 32000);
}

export function loadCollabCustomTools(workspaceRoot) {
  if (vscode.workspace.isTrusted === false) return [];
  const list = [];
  const seen = new Set();
  for (const { scope, dir } of customAllDeDirs(workspaceRoot)) {
    const toolsDir = path.join(dir, 'tools');
    if (!fs.existsSync(toolsDir)) continue;
    let files = [];
    try { files = fs.readdirSync(toolsDir).filter(f => f.toLowerCase().endsWith('.json')).sort(); } catch { continue; }
    for (const f of files) {
      try {
        const cfg = JSON.parse(fs.readFileSync(path.join(toolsDir, f), 'utf8'));
        const rawName = String(cfg?.name || f.slice(0, -5)).trim();
        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(rawName)) continue;
        const toolName = rawName.startsWith('custom__') ? rawName : `custom__${rawName}`;
        if (seen.has(toolName) || !cfg?.run) continue;
        seen.add(toolName);
        list.push({
          toolName,
          displayName: rawName,
          description: `${String(cfg.description || rawName)}（项目自定义工具）`,
          inputSchema: cfg.parameters && typeof cfg.parameters === 'object' ? cfg.parameters : { type: 'object', properties: {} },
          confirm: cfg.confirm || 'first',
          timeoutMs: Math.max(1000, Number(cfg.timeoutMs) || 60000), /* no-caps-20261210: 配置值不再封顶 5 分钟 */
          run: cfg.run,
          scope,
          file: path.join(toolsDir, f)
        });
      } catch {}
    }
  }
  return list;
}

async function executeCollabCustomTool(tool, args, workspaceRoot, signal, onArtifact) {
  const run = tool.run || {};
  if (run.type === 'http') {
    const fill = val => {
      if (typeof val === 'string') {
        return val
          .replace(/\$\{env:([A-Za-z0-9_.-]+)\}/g, (_, k) => process.env[k] ?? '')
          .replace(/\$\{([A-Za-z0-9_]+)\}/g, (_, k) => String(args?.[k] ?? run.defaults?.[k] ?? ''));
      }
      if (Array.isArray(val)) return val.map(fill);
      if (val && typeof val === 'object') return Object.fromEntries(Object.entries(val).map(([k, v]) => [k, fill(v)]));
      return val;
    };
    const url = fill(String(run.url || ''));
    const method = String(run.method || (run.body ? 'POST' : 'GET')).toUpperCase();
    const headers = fill(run.headers || {});
    let body;
    if (run.body !== undefined && method !== 'GET') {
      const filled = fill(run.body);
      body = typeof filled === 'string' ? filled : JSON.stringify(filled);
      if (!Object.keys(headers).some(h => h.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/json';
    }
    const resp = await fetch(url, { method, headers, body, signal });
    const raw = await resp.text();
    if (!resp.ok) return { isError: true, content: [{ type: 'text', text: `HTTP ${resp.status}: ${raw.slice(0, 4000)}` }] };
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch {}
    if (parsed && run.result) {
      const pickPath = (obj, p) => String(p || '').split('.').filter(Boolean).reduce((acc, k) => acc?.[k], obj);
      let imgBuf = null;
      const imgB64 = run.result.image ? pickPath(parsed, run.result.image) : null;
      const imgUrl = run.result.imageUrl ? pickPath(parsed, run.result.imageUrl) : null;
      if (typeof imgB64 === 'string' && imgB64) {
        imgBuf = Buffer.from(imgB64.replace(/^data:[^,]+,/, ''), 'base64');
      } else if (typeof imgUrl === 'string' && /^https?:\/\//i.test(imgUrl)) {
        const ir = await fetch(imgUrl, { signal });
        if (ir.ok) imgBuf = Buffer.from(await ir.arrayBuffer());
      }
      if (imgBuf && imgBuf.length) {
        const outDir = path.resolve(workspaceRoot || os.tmpdir(), run.result.saveTo || '.allde/images');
        fs.mkdirSync(outDir, { recursive: true });
        const ext = imgBuf[0] === 0xff && imgBuf[1] === 0xd8 ? 'jpg' : imgBuf[0] === 0x52 && imgBuf[1] === 0x49 ? 'webp' : 'png';
        const outFile = path.join(outDir, `${tool.displayName}-${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`);
        fs.writeFileSync(outFile, imgBuf);
        onArtifact?.(outFile, tool.displayName);
        return {
          isError: false,
          content: [
            { type: 'text', text: `图片已生成并保存至 ${outFile}（${Math.round(imgBuf.length / 1024)} KB）。` },
            { type: 'image', mimeType: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`, data: imgBuf.toString('base64') }
          ]
        };
      }
    }
    return { isError: false, content: [{ type: 'text', text: raw.slice(0, 24000) }] };
  }

  // Command custom tool
  const quoteArg = v => {
    const s = v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v);
    return process.platform === 'win32' ? `"${s.replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ')}"` : `'${s.replace(/'/g, `'\\''`)}'`;
  };
  let cmd = String(run.command || '')
    .replace(/\$\{env:([A-Za-z0-9_.-]+)\}/g, (_, k) => quoteArg(process.env[k] ?? ''))
    .replace(/\$\{([A-Za-z0-9_]+)\}/g, (_, k) => quoteArg(args?.[k] ?? run.defaults?.[k] ?? ''));
  return await new Promise(resolve => {
    const child = cp.spawn(cmd, {
      cwd: workspaceRoot || process.cwd(),
      shell: true,
      windowsHide: true,
      env: { ...process.env, ALLDE_TOOL_ARGS: JSON.stringify(args || {}) }
    });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { try { child.kill(); } catch {} }, tool.timeoutMs);
    const onAbort = () => { try { child.kill(); } catch {} };
    signal?.addEventListener?.('abort', onAbort, { once: true });
    child.stdout?.on('data', d => { if (stdout.length < 32000) stdout += String(d); });
    child.stderr?.on('data', d => { if (stderr.length < 16000) stderr += String(d); });
    child.on('close', code => {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      const combined = [stdout.trim(), stderr.trim()].filter(Boolean).join('\n') || `(exit ${code ?? 0})`;
      resolve({ isError: code !== 0, content: [{ type: 'text', text: combined }] });
    });
    child.on('error', err => {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      resolve({ isError: true, content: [{ type: 'text', text: String(err?.message || err) }] });
    });
  });
}

async function executeWaitForEvent(args, cancellationToken, workspaceRoot) {
  const kind = String(args?.kind || 'timer');
  const maxSec = Math.min(300, Math.max(1, Number(args?.seconds) || 10));
  if (kind === 'file_change' && typeof args?.path === 'string' && args.path.trim()) {
    const target = path.isAbsolute(args.path) ? args.path : path.resolve(workspaceRoot || process.cwd(), args.path);
    return await new Promise(resolve => {
      let watcher = null;
      let settled = false;
      const finish = (text, isError = false) => {
        if (settled) return;
        settled = true;
        try { watcher?.close(); } catch {}
        clearTimeout(timer);
        sub?.dispose?.();
        resolve({ isError, content: [{ type: 'text', text }] });
      };
      const timer = setTimeout(() => finish(`等待 ${target} 变更超时（${maxSec}s 未检测到修改）。`), maxSec * 1000);
      const sub = cancellationToken?.onCancellationRequested?.(() => finish('等待已取消。', true));
      try {
        watcher = fs.watch(target, { persistent: false }, (eventType, filename) => {
          finish(`检测到文件事件：${eventType}${filename ? ' (' + filename + ')' : ''} · ${target}`);
        });
      } catch (err) {
        finish(`无法监听路径 ${target}：${err?.message || err}`, true);
      }
    });
  }
  return await new Promise(resolve => {
    const t0 = Date.now();
    const timer = setTimeout(() => {
      sub?.dispose?.();
      resolve({ isError: false, content: [{ type: 'text', text: `已完成定时等待 ${Math.round((Date.now() - t0) / 1000)} 秒。` }] });
    }, maxSec * 1000);
    const sub = cancellationToken?.onCancellationRequested?.(() => {
      clearTimeout(timer);
      resolve({ isError: true, content: [{ type: 'text', text: '定时等待已取消。' }] });
    });
  });
}

// ---------------------------------------------------------------------------
// 3. Inline Interactions Broker (Tool Confirmations + bridge_ask_user Cards)
// ---------------------------------------------------------------------------
export function createCollabInteractionBroker({ onUpdate, osNotify }) {
  // id -> { entry, resolve }
  const pending = new Map();
  // `${teamId}|${channel}|${categoryOrTool}` -> true (session-scoped approvals)
  const sessionApprovals = new Set();
  const customFirstConfirmed = new Set();

  function listForTeam(teamId) {
    const out = [];
    for (const { entry } of pending.values()) {
      if (!teamId || entry.teamId === teamId) out.push(entry);
    }
    return out;
  }

  function cancelChannel(teamId, channel) {
    let changed = false;
    for (const [id, item] of [...pending.entries()]) {
      if (item.entry.teamId === teamId && (!channel || item.entry.channel === channel)) {
        pending.delete(id);
        changed = true;
        try { item.resolve({ cancelled: true }); } catch {}
      }
    }
    if (changed) onUpdate?.();
  }

  function respond(interactionId, payload) {
    const item = pending.get(String(interactionId || ''));
    if (!item) return { ok: false, reason: '该交互请求已处理或已过期。' };
    pending.delete(item.entry.id);
    if (item.entry.cancelKey) {
      try { Promise.resolve(vscode.commands.executeCommand('allde.notify.os.clear', { cancelKey: item.entry.cancelKey })).catch(() => {}); } catch {}
    }
    try { item.resolve(payload || {}); } catch {}
    onUpdate?.();
    return { ok: true };
  }

  async function requestToolApproval({
    teamId,
    channel,
    member,
    toolName,
    category,
    title,
    detail,
    dangerReason,
    workspaceRoot,
    args,
    allowLearn,
    cts
  }) {
    const isCtrlConfirm = toolName === 'allde_control_confirm';
    const sessKeyCat = `${teamId}|${channel}|cat:${category}`;
    const sessKeyTool = `${teamId}|${channel}|tool:${toolName}`;
    // allde-highrisk-same-20261215: session approvals cover high-risk calls too; allde_control_confirm scopes by permCategory (alldeControl / alldeSensitive)
    if (sessionApprovals.has(sessKeyCat) || (!isCtrlConfirm && sessionApprovals.has(sessKeyTool))) {
      return { allowed: true };
    }
    const id = 'ci_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
    const cancelKey = 'collab-ci:' + id;
    const entry = {
      id,
      kind: 'confirm',
      teamId,
      channel,
      memberId: member?.id || '',
      memberName: member?.name || '成员',
      toolName,
      category,
      title: String(title || `调用工具 ${toolName}`),
      detail: String(detail || '').slice(0, isCtrlConfirm ? 6000 : 3000),
      dangerReason: String(dangerReason || ''),
      allowLearn: Boolean(!isCtrlConfirm && allowLearn && workspaceRoot && ocApprovalEnabled()),
      createdAt: new Date().toISOString(),
      cancelKey
    };

    const userPromise = new Promise(resolve => {
      pending.set(id, { entry, resolve });
    });
    const cancelSub = cts?.token?.onCancellationRequested?.(() => {
      respond(id, { decision: 'deny', reason: '已取消' });
    });
    onUpdate?.();

    // Also fire non-blocking OS notification with quick action buttons so background windows alert the user
    const toastChoices = ['允许本次', '本对话同类免问', '拒绝'];
    if (typeof osNotify === 'function') {
      Promise.resolve(osNotify(
        `团队协作 · ${entry.memberName} 请求确认`,
        `${entry.title}${entry.dangerReason ? '（高风险：' + entry.dangerReason + '）' : ''}`,
        'warning',
        'allde.collaboration.open',
        { actions: toastChoices, cancelKey, keepAliveMs: 20 * 60 * 1000 }
      )).then(res => {
        if (!pending.has(id)) return;
        if (res && typeof res === 'object' && typeof res.actionIndex === 'number') {
          const map = ['allow_once', 'allow_session', 'deny'];
          respond(id, { decision: map[res.actionIndex] || 'deny' });
        }
      }).catch(() => {});
    }

    try {
      const reply = await userPromise;
      if (cts?.token?.isCancellationRequested || reply?.cancelled) return { allowed: false, reason: '已停止' };
      const decision = String(reply?.decision || 'deny');
      if (decision === 'allow_once') return { allowed: true };
      if (decision === 'allow_session') {
        sessionApprovals.add(sessKeyCat);
        return { allowed: true };
      }
      if (decision === 'allow_tool') {
        sessionApprovals.add(isCtrlConfirm ? sessKeyCat : sessKeyTool);
        return { allowed: true };
      }
      if (decision === 'allow_learn') {
        if (workspaceRoot && ocApprovalEnabled()) {
          try { ocApprovalLearn(workspaceRoot, toolName, args || {}, { source: 'collab-chat' }); } catch {}
        }
        return { allowed: true };
      }
      return { allowed: false, reason: String(reply?.note || '用户拒绝了此操作').slice(0, 300) };
    } finally {
      cancelSub?.dispose?.();
      pending.delete(id);
    }
  }

  async function requestUserQuestions({ teamId, channel, member, rawInput, permMode, cts, signal }) {
    if (cts?.token?.isCancellationRequested || signal?.aborted) {
      return { isError: true, content: [{ type: 'text', text: '提问已取消。' }], structuredContent: { status: 'cancelled' } };
    }
    const rawQuestions = Array.isArray(rawInput?.questions) && rawInput.questions.length
      ? rawInput.questions.slice(0, 4)
      : [{
          question: String(rawInput?.question || '请确认下一步选项：').slice(0, 1000),
          options: [
            { id: 'confirm', label: '确认继续', recommended: true },
            { id: 'adjust', label: '我有补充说明' }
          ],
          recommended_option_id: 'confirm',
          allow_custom: true
        }];

    const questions = rawQuestions.map((q, idx) => {
      const opts = Array.isArray(q?.options) ? q.options.slice(0, 6).map((o, oi) => ({
        id: String(o?.id || `opt_${oi + 1}`),
        label: String(o?.label || o?.id || `选项 ${oi + 1}`),
        description: String(o?.description || ''),
        recommended: o?.recommended === true || (q?.recommended_option_id && String(o?.id) === String(q.recommended_option_id))
      })) : [];
      return {
        index: idx,
        question: String(q?.question || `问题 ${idx + 1}`).slice(0, 1000),
        options: opts,
        recommended_option_id: String(q?.recommended_option_id || opts.find(o => o.recommended)?.id || opts[0]?.id || ''),
        recommendation: String(q?.recommendation || ''),
        allow_custom: q?.allow_custom !== false
      };
    });

    // Full-Auto mode: auto-select recommended option without blocking, matching Main Chat fullAuto contract
    if (permMode === 'fullAuto') {
      const answers = questions.map(q => {
        const rec = q.options.find(o => o.id === q.recommended_option_id) || q.options.find(o => o.recommended) || q.options[0];
        return {
          question: q.question,
          option_ids: rec ? [rec.id] : [],
          labels: rec ? [rec.label] : [q.recommendation || '继续'],
          custom: rec ? null : (q.recommendation || '按推荐方案继续'),
          skipped: false,
          autoSelected: true
        };
      });
      const text = '全自动模式已自动采用推荐选项：\n' + answers.map((a, i) => `${i + 1}. ${a.question}\n   回答：${a.labels.join('、') || a.custom}`).join('\n');
      return { isError: false, content: [{ type: 'text', text }], structuredContent: { status: 'answered', answers, auto: true } };
    }

    const id = 'cq_' + crypto.randomUUID().replace(/-/g, '').slice(0, 14);
    const cancelKey = 'collab-cq:' + id;
    const entry = {
      id,
      kind: 'question',
      teamId,
      channel,
      memberId: member?.id || '',
      memberName: member?.name || '成员',
      questions,
      createdAt: new Date().toISOString(),
      cancelKey
    };

    const userPromise = new Promise(resolve => {
      pending.set(id, { entry, resolve });
    });
    const cancelSub = cts?.token?.onCancellationRequested?.(() => {
      respond(id, { cancelled: true });
    });
    const onSignalAbort = () => {
      respond(id, { cancelled: true });
    };
    signal?.addEventListener?.('abort', onSignalAbort, { once: true });
    if (cts?.token?.isCancellationRequested || signal?.aborted) {
      respond(id, { cancelled: true });
    }
    onUpdate?.();

    if (typeof osNotify === 'function') {
      Promise.resolve(osNotify(
        `团队协作 · ${entry.memberName} 向你提问`,
        questions[0]?.question || '请在协作对话中查看并选择',
        'info',
        'allde.collaboration.open',
        { cancelKey, keepAliveMs: 30 * 60 * 1000 }
      )).catch(() => {});
    }

    try {
      const reply = await userPromise;
      if (cts?.token?.isCancellationRequested || signal?.aborted || reply?.cancelled) {
        return { isError: true, content: [{ type: 'text', text: '提问已取消。' }], structuredContent: { status: 'cancelled' } };
      }
      if (reply?.skipped) {
        return {
          isError: false,
          content: [{ type: 'text', text: '用户跳过了本次提问，请按最稳妥的默认方案处理或说明需要的条件。' }],
          structuredContent: { status: 'skipped', answers: [] }
        };
      }
      const rawAns = Array.isArray(reply?.answers) ? reply.answers : [];
      const answers = questions.map((q, idx) => {
        const given = rawAns[idx] || {};
        const optIds = Array.isArray(given.option_ids) ? given.option_ids.map(String) : (given.option_id ? [String(given.option_id)] : []);
        const labels = optIds.map(oid => q.options.find(o => o.id === oid)?.label || oid);
        const custom = typeof given.custom === 'string' && given.custom.trim() ? given.custom.trim() : null;
        if (!labels.length && !custom) {
          const rec = q.options.find(o => o.id === q.recommended_option_id) || q.options[0];
          if (rec) { optIds.push(rec.id); labels.push(rec.label); }
        }
        return {
          question: q.question,
          option_ids: optIds,
          labels,
          custom,
          skipped: false
        };
      });
      const summary = '用户已在协作对话内回答：\n' + answers.map((a, i) =>
        `${i + 1}. ${a.question}\n   回答：${[...a.labels.map(l => `「${l}」`), ...(a.custom ? [`补充：${a.custom}`] : [])].join(' ')}`
      ).join('\n') + `\n\nanswers_json: ${JSON.stringify(answers)}`;
      return {
        isError: false,
        content: [{ type: 'text', text: summary }],
        structuredContent: { status: 'answered', text: summary, answers }
      };
    } finally {
      cancelSub?.dispose?.();
      signal?.removeEventListener?.('abort', onSignalAbort);
      pending.delete(id);
    }
  }

  return {
    listForTeam,
    cancelChannel,
    respond,
    requestToolApproval,
    requestUserQuestions,
    customFirstConfirmed
  };
}

// ---------------------------------------------------------------------------
// 4. File Diff Snapshotter & Changed-Files / Artifacts Collector
// ---------------------------------------------------------------------------
export function createTurnDiffTracker(workspaceRoot) {
  // absPath -> { existed: boolean, before: string|null, action: Set<string> }
  const snapshots = new Map();
  const presented = new Map(); // absPath -> { path, title }
  const related = new Set();   // absPath of inspected/read files
  const diffStore = new Map();

  function resolveTarget(rawPath) {
    if (!rawPath || typeof rawPath !== 'string') return '';
    const trimmed = rawPath.trim().replace(/^file:\/\//i, '');
    return path.isAbsolute(trimmed) ? path.resolve(trimmed) : (workspaceRoot ? path.resolve(workspaceRoot, trimmed) : '');
  }

  function noteRelated(rawPath) {
    if (Array.isArray(rawPath)) {
      for (const item of rawPath) noteRelated(typeof item === 'string' ? item : item?.path || item?.filePath || item?.file_path);
      return;
    }
    if (typeof rawPath !== 'string' || !rawPath.trim() || rawPath.length > 500) return;
    const abs = resolveTarget(rawPath);
    if (!abs || related.size >= 40) return;
    related.add(abs);
  }

  function snapshotBeforePatch(patchText) {
    if (typeof patchText !== 'string' || !patchText) return;
    for (const item of patchTargets(patchText)) {
      const abs = resolveTarget(item.path);
      if (!abs) continue;
      if (!snapshots.has(abs)) {
        let existed = false, before = null;
        try {
          const st = fs.statSync(abs);
          if (st.isFile()) {
            existed = true;
            if (st.size <= 2 * 1024 * 1024) before = fs.readFileSync(abs, 'utf8');
          }
        } catch {}
        snapshots.set(abs, { existed, before, actions: new Set([item.action]) });
      } else {
        snapshots.get(abs).actions.add(item.action);
      }
    }
  }

  function noteArtifact(filePath, title = '') {
    const abs = resolveTarget(filePath);
    if (!abs) return;
    presented.set(abs, { path: abs, title: String(title || '').trim() });
  }

  function countLineDiff(beforeText, afterText) {
    const a = typeof beforeText === 'string' ? beforeText.split(/\r?\n/) : [];
    const b = typeof afterText === 'string' ? afterText.split(/\r?\n/) : [];
    if (!beforeText && afterText) return { add: b.length, del: 0 };
    if (beforeText && !afterText) return { add: 0, del: a.length };
    // Fast multiset / prefix-suffix line delta bounded for big files
    let p = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let sa = a.length - 1, sb = b.length - 1;
    while (sa >= p && sb >= p && a[sa] === b[sb]) { sa--; sb--; }
    const remA = a.slice(p, sa + 1);
    const remB = b.slice(p, sb + 1);
    if (remA.length * remB.length <= 40000) {
      const dp = new Uint16Array((remB.length + 1));
      for (let i = 0; i < remA.length; i++) {
        let prev = 0;
        for (let j = 0; j < remB.length; j++) {
          const tmp = dp[j + 1];
          dp[j + 1] = remA[i] === remB[j] ? prev + 1 : Math.max(dp[j + 1], dp[j]);
          prev = tmp;
        }
      }
      const lcs = dp[remB.length];
      return { add: remB.length - lcs, del: remA.length - lcs };
    }
    return { add: remB.length, del: remA.length };
  }

  function finalize() {
    const changedFiles = [];
    for (const [abs, snap] of snapshots.entries()) {
      let afterExists = false, after = null, size = 0;
      try {
        const st = fs.statSync(abs);
        if (st.isFile()) {
          afterExists = true;
          size = st.size;
          if (st.size <= 2 * 1024 * 1024) after = fs.readFileSync(abs, 'utf8');
        }
      } catch {}
      if (!snap.existed && !afterExists) continue;
      if (snap.existed && afterExists && snap.before !== null && after !== null && snap.before === after) continue;
      const { add, del } = countLineDiff(snap.before, after);
      const relPath = workspaceRoot && isInsideRoot(workspaceRoot, abs)
        ? path.relative(workspaceRoot, abs).replace(/\\/g, '/')
        : abs;
      const action = !snap.existed && afterExists ? 'added' : (snap.existed && !afterExists ? 'deleted' : 'modified');
      if (action === 'modified' && add === 0 && del === 0) continue;
      changedFiles.push({ path: abs, relPath, add, del, added: add, removed: del, action, status: action, size });
      diffStore.set(abs, { path: abs, relPath, before: snap.before ?? '', after: after ?? '', action, add, del });
    }

    const artifacts = [];
    const seenArt = new Set();
    const addArt = (abs, title = '', diffEntry = null) => {
      if (!abs || seenArt.has(abs)) return;
      let st = null;
      try { st = fs.statSync(abs); } catch {}
      if (!st || !st.isFile()) return;
      seenArt.add(abs);
      const ext = path.extname(abs).toLowerCase();
      const relPath = workspaceRoot && isInsideRoot(workspaceRoot, abs)
        ? path.relative(workspaceRoot, abs).replace(/\\/g, '/')
        : path.basename(abs);
      artifacts.push({
        path: abs,
        relPath,
        name: path.basename(abs),
        title: title || path.basename(abs),
        ext: ext.replace(/^\./, ''),
        isImage: Boolean(IMAGE_EXT_MIME[ext]),
        size: st.size,
        ...(diffEntry ? { add: diffEntry.add, del: diffEntry.del, action: diffEntry.action } : {})
      });
    };

    for (const [abs, item] of presented.entries()) {
      addArt(abs, item.title, changedFiles.find(c => c.path === abs));
    }
    // Auto-surface newly created deliverables (markdown, html, svg, images, pdf, office) just like Main Chat fallback artifacts
    for (const cf of changedFiles) {
      const ext = path.extname(cf.path).toLowerCase();
      if (cf.action === 'added' && ['.md', '.html', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.docx', '.xlsx', '.pptx', '.csv'].includes(ext)) {
        addArt(cf.path, '', cf);
      }
    }

    const excludeRelated = new Set([...changedFiles.map(f => f.path.toLowerCase()), ...artifacts.map(a => a.path.toLowerCase())]);
    const relatedFiles = [];
    for (const abs of related) {
      if (relatedFiles.length >= 24) break;
      if (excludeRelated.has(abs.toLowerCase())) continue;
      let st = null;
      try { st = fs.statSync(abs); } catch {}
      if (!st || !st.isFile()) continue;
      const relPath = workspaceRoot && isInsideRoot(workspaceRoot, abs)
        ? path.relative(workspaceRoot, abs).replace(/\\/g, '/')
        : path.basename(abs);
      relatedFiles.push({ path: abs, relPath, name: path.basename(abs) });
    }

    return { changedFiles, artifacts, relatedFiles, diffs: diffStore };
  }

  return { snapshotBeforePatch, noteArtifact, noteRelated, finalize };
}

// Keep recent in-memory diffs so clicking "Review / 审查改动" opens rich unified or side-by-side diffs
const recentTurnDiffs = new Map(); // msgKey -> Map<absPath, diffEntry>
export function saveRecentTurnDiffs(key, diffMap) {
  if (!key || !diffMap?.size) return;
  recentTurnDiffs.set(key, diffMap);
  if (recentTurnDiffs.size > 80) recentTurnDiffs.delete(recentTurnDiffs.keys().next().value);
}

export async function openCollabTurnDiff({ msgId, filePath, workspaceRoot }) {
  const map = msgId ? recentTurnDiffs.get(msgId) : null;
  if (filePath && map?.has(filePath)) {
    const entry = map.get(filePath);
    const tmpDir = path.join(os.tmpdir(), 'allde-collab-diff');
    fs.mkdirSync(tmpDir, { recursive: true });
    const baseName = path.basename(filePath);
    const beforeFile = path.join(tmpDir, `before-${msgId.slice(0, 8)}-${baseName}`);
    fs.writeFileSync(beforeFile, entry.before || '', 'utf8');
    const afterUri = fs.existsSync(filePath) ? vscode.Uri.file(filePath) : vscode.Uri.file(beforeFile);
    await vscode.commands.executeCommand('vscode.diff', vscode.Uri.file(beforeFile), afterUri, `${entry.relPath}（本轮修改前 ↔ 当前）`);
    return { ok: true };
  }
  if (map?.size) {
    const chunks = [];
    for (const entry of map.values()) {
      chunks.push(`=== ${entry.action.toUpperCase()}: ${entry.relPath} (+${entry.add} -${entry.del}) ===`);
      if (entry.before) chunks.push('--- 修改前 ---\n' + entry.before.slice(0, 12000));
      if (entry.after) chunks.push('+++ 修改后 +++\n' + entry.after.slice(0, 12000));
      chunks.push('');
    }
    const doc = await vscode.workspace.openTextDocument({ content: chunks.join('\n'), language: 'diff' });
    await vscode.window.showTextDocument(doc, { preview: true });
    return { ok: true };
  }
  if (filePath && fs.existsSync(filePath)) {
    await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(filePath));
    return { ok: true };
  }
  if (workspaceRoot && fs.existsSync(workspaceRoot)) {
    try {
      const diff = cp.execFileSync('git', ['diff', 'HEAD', '--', ...(filePath ? [filePath] : [])], { cwd: workspaceRoot, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, windowsHide: true });
      const doc = await vscode.workspace.openTextDocument({ content: diff || '# 当前 Git 工作树无未提交差异', language: 'diff' });
      await vscode.window.showTextDocument(doc, { preview: true });
      return { ok: true };
    } catch {}
  }
  return { ok: false };
}

// ---------------------------------------------------------------------------
// 5. Full Tool Catalog & Unified Tool Executor for Collaboration Chat
// ---------------------------------------------------------------------------
export function classifyCollabToolCategory(name) {
  const n = String(name || '');
  if (n.startsWith('custom__')) return 'custom';
  if (n.startsWith('ext__') || mcpServerOf(n) || /^mcp_/.test(n)) return 'mcp';
  const bare = n.split('__').pop();
  if (/^see_now$|^desktop_(?:see|inspect|guide|prompt|wait)$/.test(bare)) return 'screen';
  if (/^desktop_/.test(bare)) return 'desktop';
  if (['run_command', 'send_command_input', 'cancel_command'].includes(bare)) return 'command';
  if (['apply_patch', 'write_file', 'edit_file', 'create_file'].includes(bare)) return 'edit';
  if (['team_inspect', 'read_files', 'read_image', 'find_files', 'search_files', 'codebase_search', 'list_directory', 'get_diagnostics', 'lsp', 'get_command_output', 'list_commands', 'present_files', 'list_skills', 'skill', 'tool_search', 'tool_describe', 'web_search', 'web_fetch', 'handoff', 'start', 'bridge_memory_brief', 'bridge_memory_recall', 'bridge_memory_search', 'bridge_memory_status', 'bridge_memory_digest', 'bridge_search_sessions', 'list_workspace_tasks', 'bridge_get_collaboration', 'bridge_get_execution', 'bridge_list_messages', 'bridge_get_tool_gates', 'work_list', 'work_get', 'automation_list', 'workflow_list', 'workflow_get', 'workflow_status'].includes(bare)) return 'read';
  if (['set_todos', 'update_plan', 'report_progress', 'send_notification', 'bridge_ask_user', 'wait', 'wait_for_event', 'subagent', 'subagent_fork', 'send_message', 'list_agents', 'wait_agent', 'interrupt_agent', 'list_subagent_models', 'allde_control', 'allde_ai_chat'].includes(bare)) return 'control';
  return toolCategory(n) || 'other';
}

export async function collectCollabChatTools({ bridge, workspaceRoot, team, member, extraLocalTools = [], permMode = 'ask', permRules = null }) {
  const disabledSet = new Set(Array.isArray(team?.chatToolsOff) ? team.chatToolsOff : []);
  // Also honor Main Chat's global tool picker disabled set if present
  try {
    for (const d of globalThis.__ocDisabledTools || []) disabledSet.add(String(d));
  } catch {}

  const out = [];
  const seen = new Set();
  const add = (tool, meta = {}) => {
    if (!tool?.name || seen.has(tool.name)) return;
    if (EXCLUDED_COLLAB_CHAT_TOOLS.has(tool.name)) return;
    if (disabledSet.has(tool.name)) return;
    const cat = classifyCollabToolCategory(tool.name);
    // Native Chat sessions supply their own capability resolver, including
    // their MCP selection. Ordinary team members keep the team policy.
    const nativeRule = permRules?.resolve?.(tool.name, cat, meta.via);
    if (member && !nativeRule) {
      if (cat === 'mcp' || cat === 'desktop') return;
      if (member.readOnly === true && cat !== 'read' && cat !== 'control' && cat !== 'screen') return;
    }
    // Per-channel permission rules check: explicit 'deny' removes tool from offer list
    const ruleDecision = nativeRule?.decision || permRules?.tools?.[tool.name] || permRules?.categories?.[cat] || '';
    if (ruleDecision === 'deny') return;
    // Read-only mode: only offer read, screen & control tools unless explicitly allowed by rule
    if (permMode === 'readonly' && cat !== 'read' && cat !== 'control' && cat !== 'screen' && ruleDecision !== 'allow' && ruleDecision !== 'ask') {
      return;
    }
    seen.add(tool.name);
    out.push({
      name: tool.name,
      description: String(tool.description || ''),
      inputSchema: tool.inputSchema || { type: 'object', properties: {} },
      category: cat,
      ...meta
    });
  };

  // 1. Native built-in + Bridge control/memory + External MCP tools from BridgeManager
  try {
    const defs = await bridge.nativeWorkerToolDefinitions();
    for (const d of defs || []) {
      add(d, { via: String(d.name).startsWith('ext__') ? 'ext' : 'dispatcher' });
    }
  } catch {}

  // 2. Always offer present_files, bridge_ask_user, wait_for_event
  add(PRESENT_FILES_DEFINITION, { via: 'parity-present' });
  add(BRIDGE_ASK_USER_DEFINITION, { via: 'parity-ask' });
  if (permMode !== 'readonly') {
    add(WAIT_FOR_EVENT_DEFINITION, { via: 'parity-wait-event' });
  }

  // 3. Workspace/User custom tools (.allde/tools/*.json)
  for (const ct of loadCollabCustomTools(workspaceRoot)) {
    add(
      { name: ct.toolName, description: ct.description, inputSchema: ct.inputSchema },
      { via: 'custom', customTool: ct }
    );
  }

  // 4. Extra local tools (e.g. visual canvas subagent tools: subagent / send_message / list_agents)
  for (const lt of extraLocalTools || []) {
    add(lt, { via: 'local', run: lt.run });
  }

  // 5. Any VS Code LM MCP tools not already in bridge
  for (const t of vscode.lm?.tools || []) {
    if (!t?.name || seen.has(t.name) || t.name === 'allde_confirm' || t.name === 'allde_control_confirm') continue;
    if (mcpServerOf(t.name) || /^mcp_/.test(t.name) || t.name === 'allde_github') {
      add({ name: t.name, description: t.description, inputSchema: t.inputSchema }, { via: 'lm' });
    }
  }

  return out;
}

export async function buildCollabToolGroups({ bridge, workspaceRoot, team }) {
  const off = new Set(Array.isArray(team?.chatToolsOff) ? team.chatToolsOff : []);
  const all = await collectCollabChatTools({ bridge, workspaceRoot, team: { ...team, chatToolsOff: [] }, member: null, permMode: 'auto' });
  const labelOf = {
    read: '读取与搜索（内置）',
    edit: '编辑与补丁（内置）',
    command: '终端与命令（内置）',
    control: '计划、提问与记忆（内置）',
    screen: '屏幕与窗口查看（内置）',
    desktop: '屏幕与桌面控制（内置）',
    custom: '项目自定义工具（.allde/tools）',
    other: '其他工具'
  };
  const groups = new Map();
  for (const t of all) {
    const server = t.category === 'mcp' ? (mcpServerOf(t.name) || (t.name.match(/^mcp_([^_]+)_/) || [])[1] || 'MCP') : '';
    const gid = server ? `mcp:${server}` : t.category;
    const label = server ? `MCP · ${server}` : (labelOf[t.category] || '其他工具');
    if (!groups.has(gid)) groups.set(gid, { id: gid, label, kind: server ? 'mcp' : 'builtin', tools: [] });
    groups.get(gid).tools.push({
      name: t.name,
      description: String(t.description || '').slice(0, 240),
      enabled: !off.has(t.name)
    });
  }
  return [...groups.values()].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'builtin' ? -1 : 1) || a.label.localeCompare(b.label));
}

// ---------------------------------------------------------------------------
// 6. AI Auto-Title & Context Compaction Helpers
// ---------------------------------------------------------------------------
export function isAiTitleEnabled() {
  try {
    const collabCfg = vscode.workspace.getConfiguration('allde.collaboration');
    const inspect = collabCfg.inspect?.('aiTitle');
    const explicit = inspect?.workspaceFolderValue ?? inspect?.workspaceValue ?? inspect?.globalValue;
    if (typeof explicit === 'boolean') return explicit;
    return vscode.workspace.getConfiguration('allde.chat').get('aiTitle', false) === true;
  } catch { return false; }
}

export async function toggleAiTitleSetting() {
  const next = !isAiTitleEnabled();
  await vscode.workspace.getConfiguration('allde.collaboration').update('aiTitle', next, vscode.ConfigurationTarget.Global);
  return next;
}

/** chat-collab-20261210: 成员模型「跟随 Chat 当前模型」= {vendor:'allde-follow-chat'}，换成 Chat 最近一次请求用的模型（重启后从 globalState 读） */
export function ocResolveFollowChatModel(ref) {
  if (!ref || ref.vendor !== 'allde-follow-chat') return ref;
  const v = globalThis.__ocLastChatModel;
  if (v && typeof v.vendor === 'string' && typeof v.id === 'string') return { vendor: v.vendor, id: v.id, name: String(v.name || v.id) };
  throw Error('成员设为「跟随 Chat 当前模型」，但 Chat 还没用过模型；先在 Chat 里发一条消息，或给成员选一个具体模型。');
}

export async function generateCollabAiTitle(modelRefOrOpts, userPromptArg) {
  let modelRef = modelRefOrOpts;
  let userPrompt = userPromptArg;
  if (modelRefOrOpts && typeof modelRefOrOpts === 'object' && ('firstMessage' in modelRefOrOpts || 'modelRef' in modelRefOrOpts)) {
    modelRef = modelRefOrOpts.modelRef;
    userPrompt = modelRefOrOpts.firstMessage ?? userPromptArg;
  }
  try { modelRef = ocResolveFollowChatModel(modelRef); } catch { modelRef = null; }
  if (!isAiTitleEnabled() || !modelRef?.vendor || !modelRef?.id) return '';
  const clean = String(userPrompt || '').replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g, '').trim();
  if (!clean) return '';
  try {
    const models = await vscode.lm.selectChatModels({ vendor: modelRef.vendor });
    const lm = models.find(m => m.id === modelRef.id);
    if (!lm) return '';
    const cts = new vscode.CancellationTokenSource();
    const timer = setTimeout(() => cts.cancel(), 18000);
    try {
      const req = await lm.sendRequest([
        vscode.LanguageModelChatMessage.User(
          `给下面这段团队协作对话起一个简短中文标题（不超过 14 个字，概括核心事项）。只输出标题本身，不要引号、句号或任何解释：\n\n${clean.slice(0, 1600)}`
        )
      ], { justification: '生成协作对话标题' }, cts.token);
      let out = '';
      for await (const chunk of req.text) {
        out += chunk;
        if (out.length > 240) break;
      }
      out = out.replace(/<think>[\s\S]*?<\/think>/gi, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean)[0] || '';
      out = out.replace(/^标题\s*[:：]\s*/, '').replace(/^["'“”‘’《「【*#\s]+|["'“”‘’》」】。．.!！*\s]+$/g, '').trim();
      return out.slice(0, 28);
    } finally {
      clearTimeout(timer);
      cts.dispose();
    }
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// 7. Subagent Options Normalization (matching Main Chat dsh-subagents)
// ---------------------------------------------------------------------------
const COLLAB_SUBAGENT_MODE_KEYS = new Set(['follow', 'custom_only', 'custom_and_follow', 'auto']);
function normalizeProfileOverrides(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([id, on]) => /^[A-Za-z0-9_-]{4,64}$/.test(id) && typeof on === 'boolean'));
}
export function normalizeCollabSubagentOptions(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const modeKey = COLLAB_SUBAGENT_MODE_KEYS.has(obj.modelMode) ? obj.modelMode : (!obj.modelMode && !obj.model?.id && obj.allowModelChoice === true ? 'auto' : '');
  const fixed = !modeKey && obj.model?.id;
  const modelConfig = fixed && obj.modelConfig && typeof obj.modelConfig === 'object' && !Array.isArray(obj.modelConfig)
    ? Object.fromEntries(Object.entries(obj.modelConfig).filter(([k, x]) => k && (typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean')).slice(0, 40))
    : {};
  const modelConfigSummary = fixed && typeof obj.modelConfigSummary === 'string' ? obj.modelConfigSummary.trim().slice(0, 120) : '';
  return {
    enabled: obj.enabled !== false,
    maxDepth: Number.isSafeInteger(obj.maxDepth) && obj.maxDepth >= 1 ? Math.min(16, obj.maxDepth) : 1,
    maxActive: Number.isSafeInteger(obj.maxActive) && obj.maxActive >= 0 ? Math.min(64, obj.maxActive) : 0,
    modelMode: modeKey || (fixed ? 'fixed' : 'follow'),
    toolRoutes: obj.toolRoutes && typeof obj.toolRoutes === 'object' && !Array.isArray(obj.toolRoutes) ? obj.toolRoutes : {},
    profileEnabled: normalizeProfileOverrides(obj.profileEnabled),
    model: fixed
      ? { vendor: String(obj.model.vendor || 'allde'), id: String(obj.model.id), name: String(obj.model.name || obj.model.id) }
      : null,
    modelConfig,
    modelConfigSummary,
    allowModelChoice: false,
    allowedModels: Array.isArray(obj.allowedModels)
      ? obj.allowedModels.filter(m => m && typeof m === 'object' && m.id).map(m => ({ vendor: String(m.vendor || 'allde'), id: String(m.id), name: String(m.name || m.id) })).slice(0, 24)
      : []
  };
}

// 与原生对话共享按类型选工具的逻辑；显式选模解析失败时不允许静默回退。
async function buildEngineSubagentProfiles(engine, opts) {
  let list = [];
  try { list = await vscode.commands.executeCommand('allde.subagentProfiles.list', true, opts.toolRoutes, opts.profileEnabled); } catch {}
  if (!Array.isArray(list) || !list.length) return {};
  const out = [];
  const useCustomProfileModels = opts.enabled && (opts.modelMode === 'custom_only' || opts.modelMode === 'custom_and_follow' || opts.modelMode === 'auto');
  for (const p of list.slice(0, 64)) {
    if (!p || typeof p.name !== 'string' || !p.name) continue;
    let runtime;
    if (p.model && (p.kind === 'tool' || useCustomProfileModels)) {
      const cfg = p.modelConfig && typeof p.modelConfig === 'object' && Object.keys(p.modelConfig).length
        ? p.modelConfig
        : p.reasoningEffort ? { reasoningEffort: p.reasoningEffort } : void 0;
      try { runtime = await engine.resolveModel(p.model, cfg); } catch {}
    }
    out.push({ name: p.name, displayName: p.displayName, description: String(p.description || ''), kind: p.kind === 'tool' ? 'tool' : 'agent',
      toolKind: p.toolKind, toolLabel: p.toolLabel, systemPrompt: p.systemPrompt, toolsMode: p.toolsMode, tools: p.tools, canCall: p.canCall,
      maxActive: p.maxActive, timeoutSec: p.timeoutSec, reasoningEffort: p.reasoningEffort,
      ...(runtime || p.model && (p.kind === 'tool' || useCustomProfileModels) ? { runtime, modelRef: p.model } : {}) });
  }
  return out.length ? { subagentProfiles: out } : {};
}

async function buildCollabSubagentModelChoices(engine, defaultModelConfigs) {
  let list = [];
  try { list = await vscode.commands.executeCommand('allde.chat.listModels'); } catch {}
  if (!Array.isArray(list) || !list.length) return [];
  const out = [];
  const seen = new Set();
  for (const m of list.slice(0, 96)) {
    if (!m || typeof m.id !== 'string' || !m.id || m.dutyInUse) continue;
    const provider = String(m.vendor || 'allde');
    const key = `${provider}\0${m.id}`;
    if (seen.has(key)) continue;
    const defCfg = defaultModelConfigs?.[`${provider}/${m.id}`] ?? defaultModelConfigs?.[m.identifier] ?? defaultModelConfigs?.[m.id];
    try {
      const { label, ...rt } = await engine.resolveModel({ vendor: provider, id: m.id, name: m.name || m.id }, defCfg);
      seen.add(key);
      out.push({ provider, model: m.id, name: String(m.name || label || m.id).slice(0, 200), runtime: rt });
    } catch {}
  }
  return out;
}

export async function buildEngineSubagentParams(engine, rawOpts, parentModelRef) {
  const opts = normalizeCollabSubagentOptions(rawOpts);
  const profileParams = await buildEngineSubagentProfiles(engine, opts);
  if (!opts.enabled) return { subagents: false, ...profileParams };
  let subagentModel;
  let subagentModelUnavailable;
  const fixedCfg = opts.modelConfig && Object.keys(opts.modelConfig).length ? opts.modelConfig : void 0;
  if (opts.modelMode === 'fixed' && opts.model && (opts.model.vendor !== parentModelRef?.vendor || opts.model.id !== parentModelRef?.id || (fixedCfg && Object.keys(fixedCfg).length))) {
    try {
      const { label, ...rt } = await engine.resolveModel(opts.model, fixedCfg);
      subagentModel = rt;
    } catch {
      subagentModelUnavailable = opts.model.name || opts.model.id;
    }
  }
  const choices = opts.modelMode === 'auto' ? await buildCollabSubagentModelChoices(engine, {}) : [];
  return {
    ...profileParams,
    subagentModelMode: opts.modelMode,
    ...(opts.maxDepth !== 1 ? { subagentMaxDepth: opts.maxDepth } : {}),
    ...(opts.maxActive ? { subagentMaxActive: opts.maxActive } : {}),
    ...(subagentModel ? { subagentModel } : {}),
    ...(subagentModelUnavailable ? { subagentModelUnavailable } : {}),
    ...(choices.length ? { subagentModelChoices: choices } : {}),
    ...(parentModelRef?.vendor && parentModelRef?.id ? { subagentParentRoute: { provider: parentModelRef.vendor, model: parentModelRef.id } } : {})
  };
}

// ---------------------------------------------------------------------------
// 8. Core Turn Runner for Collaboration Members & Subagents (Engine + Fallback)
// ---------------------------------------------------------------------------
export async function runCollabMemberTurn({
  bridge,
  service,
  output,
  teamId,
  channel,
  team,
  member,
  modelRef,
  systemRules,
  personaText,
  personaUserPrefix,
  personaUserSuffix,
  stPreset,
  memberLayer,
  userPrompt,
  conversationHistory = [],
  attachments = [],
  attachmentPayload,
  nativeModeInstructions,
  requestConfiguration,
  extraLocalTools = [],
  workspaceRoot,
  runtimeRoot,
  workspaceScope = '',
  permMode = 'ask',
  permRules = null,
  sandboxEnabled = false,
  subagentOpts = null,
  contextCheckpoint = null,
  compactOnly = false,
  resumeCheckpoint = null,
  attachmentStore,
  interactionBroker,
  rootFixArgs,
  cts,
  yieldState,
  onStream,
  onUsage,
  onTaskCard,
  onCheckpoint
}) {
  const owner = deterministicOwnerUuid(`${teamId}|${channel}|${member?.id || 'sub'}`);
  permRules?.bindOwner?.(owner);
  // team-tools-20261210: team_* 工具按 owner 认出是哪个团队的哪个成员
  try { const reg = globalThis.__ocCollabOwnerMembers instanceof Map ? globalThis.__ocCollabOwnerMembers : (globalThis.__ocCollabOwnerMembers = new Map()); if (member?.id) reg.set(owner, { teamId, channel, memberId: member.id, memberName: member.name || member.id, model: String(modelRef?.id || '') }); } catch {}
  // chat-collab-20261210: 成员模型选「跟随 Chat 当前模型」时用 Chat 最近一次用的模型
  modelRef = ocResolveFollowChatModel(modelRef);
  // chat-collab-20261210: 记下这个协作身份的名字，Chat 的任务卡简报里显示成「协作成员「名字」」而不是「其他 Chat 对话」
  try { const labels = globalThis.__ocCollabOwnerLabels instanceof Map ? globalThis.__ocCollabOwnerLabels : (globalThis.__ocCollabOwnerLabels = new Map()); labels.delete(owner); labels.set(owner, `协作成员「${String(member?.name || '成员')}」`); if (labels.size > 500) labels.delete(labels.keys().next().value); } catch {}
  const startedAt = Date.now();

  // 1. Register conversation sandbox in globalThis.__ocOwnerSandbox so run_command respects chatSandbox!
  const ownerSandbox = globalThis.__ocOwnerSandbox instanceof Map
    ? globalThis.__ocOwnerSandbox
    : (globalThis.__ocOwnerSandbox = new Map());
  if (workspaceRoot) {
    ownerSandbox.set(owner, {
      collabChat: true,
      sandbox: Boolean(sandboxEnabled),
      roots: [workspaceRoot]
    });
  }

  // 2. Prepare Rule Center + Project Memory Brief + Memory Delta + Background Job Notices
  let nativeCtx = null;
  try {
    nativeCtx = await service.prepareNative(owner, workspaceRoot || undefined, permMode === 'readonly' ? 'ask' : 'code', member?.roleId, {
      stableBrief: true,
      model: String(modelRef?.id || ''),
      surface: nativeModeInstructions ? 'chat' : 'collab'
    });
  } catch {}

  // On-demand task card: do not eagerly create an empty placeholder card on every chat message.
  // Only create/track a task card when the model actually invokes set_todos / update_plan for real task work.
  let chatTask = null;

  // 3. Build attachments, @mentions, .allde/rules/*.md, memory_delta, background_jobs
  const { images, promptBlock: attBlock } = attachmentPayload ?? (attachmentStore
    ? attachmentStore.buildTurnAttachmentsPayload(attachments)
    : { images: [], promptBlock: '' });

  let mentionBlock = '';
  if (!compactOnly && (workspaceRoot || /@(?:problems|errors)\b/i.test(userPrompt))) {
    try {
      const expanded = await expandCollabMentions(userPrompt, workspaceRoot, {
        bridge,
        owner,
        log: line => output?.appendLine?.('[collab-mentions] ' + line)
      });
      if (expanded) mentionBlock = `\n\n${expanded}`;
    } catch {}
  }

  const candidateFiles = attachments.map(a => a?.path).filter(Boolean);
  const projectRulesText = !compactOnly && workspaceRoot ? loadCollabProjectRules(workspaceRoot, candidateFiles) : '';
  let extraContext = '';
  if (attBlock) extraContext += attBlock;
  if (mentionBlock) extraContext += mentionBlock;
  if (projectRulesText) extraContext += `\n\n<project_rules>\n${projectRulesText}\n</project_rules>`;
  // pull-on-demand: 不再无条件拼入 <memory_delta>、<workspace_tasks> 或 <task_card> 念经，由 list_workspace_tasks / handoff / set_todos 按需触发
  try {
    const jobNotices = globalThis.__ocTakeJobNotices?.();
    if (Array.isArray(jobNotices) && jobNotices.length) {
      extraContext += `\n\n<background_jobs>\n以下后台命令已结束：\n${jobNotices.map(l => '- ' + l).join('\n')}\n需要时可用 get_command_output 读取输出。\n</background_jobs>`;
    }
  } catch {}
  if (permMode === 'fullAuto') {
    extraContext += `\n\n<permission_mode>\nFULL-AUTO mode: routine tools are pre-approved; bridge_ask_user auto-selects your recommended option (recommended: true / recommended_option_id), so always include a clear recommendation and drive work to completion.\n</permission_mode>`;
  } else if (permMode === 'readonly') {
    extraContext += `\n\n<permission_mode>\nREAD-ONLY mode: only read/analysis tools are available; do not attempt file edits or write commands.\n</permission_mode>`;
  }

  // 4. Run beforeSubmitPrompt hook if configured in .allde/hooks.json
  const engine = bridge.collabAgentEngine;
  if (!compactOnly && workspaceRoot && engine?.runBeforeSubmitHook) {
    const hookVerdict = await engine.runBeforeSubmitHook(workspaceRoot, userPrompt);
    if (hookVerdict?.decision === 'deny') {
      throw Error(`消息被项目 Hook (beforeSubmitPrompt) 拦截：${hookVerdict.reason || '未提供原因'}`);
    }
    if (hookVerdict?.additionalContext) {
      extraContext += `\n\n<hook_context>\n${hookVerdict.additionalContext}\n</hook_context>`;
    }
  }

  // 5. Collect full tool catalog + diff tracker
  const tools = compactOnly ? [] : await collectCollabChatTools({
    bridge,
    workspaceRoot,
    team,
    member,
    extraLocalTools,
    permMode,
    permRules
  });
  const toolMap = new Map(tools.map(t => [t.name, t]));
  const diffTracker = createTurnDiffTracker(workspaceRoot);
  let latestTaskCard = null;
  let latestContextCheckpoint = null;
  let latestRunCheckpoint = null;
  const usageNum = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  const usageTracker = {
    stepsByKey: new Map(),
    seq: 0,
    used: 0,
    window: 0,
    toolMs: 0,
    duty: false,
    provider: String(modelRef?.vendor || '').trim(),
    modelId: String(modelRef?.id || '').trim()
  };
  const recordUsageEvent = (item, useRef, isDuty) => {
    const d = item?.data && typeof item.data === 'object' ? item.data : {};
    if (isDuty) {
      usageTracker.duty = true;
      return;
    }
    if (useRef?.vendor) usageTracker.provider = String(useRef.vendor);
    if (useRef?.id) usageTracker.modelId = String(useRef.id);
    const used = usageNum(d.contextTokens ?? d.totalTokens ?? d.promptTokens ?? d.input);
    const win = usageNum(d.contextWindow ?? d.window);
    if (used > 0) usageTracker.used = used;
    if (win > 0) usageTracker.window = win;
    if (item?.type !== 'usage') return;
    const stepKey = Number.isFinite(item?.step)
      ? `${d.subagent?.id ?? d.subagent ?? ''}|${d.compaction ? 'c' : ''}|${item.step}`
      : `seq:${++usageTracker.seq}`;
    const u = d.usage && typeof d.usage === 'object' ? d.usage : null;
    const est = d.estimatedUsage && typeof d.estimatedUsage === 'object' ? d.estimatedUsage : null;
    const flatInput = !u ? usageNum(d.input ?? d.promptTokens) : 0;
    const flatOutput = !u ? usageNum(d.output ?? d.completionTokens) : 0;
    const flatCache = !u ? usageNum(d.cacheRead ?? d.cachedTokens) : 0;
    const flatTotal = !u ? usageNum(d.total ?? d.totalTokens) || (flatInput + flatOutput + flatCache) : 0;
    const effUsage = u || (flatTotal > 0 ? { input: flatInput, output: flatOutput, cacheRead: flatCache, total: flatTotal } : null);
    if (effUsage) {
      const promptSum = usageNum(effUsage.input) + usageNum(effUsage.cacheRead) + usageNum(effUsage.cacheWrite);
      if (promptSum > 0) usageTracker.used = promptSum;
    }
    usageTracker.stepsByKey.set(stepKey, {
      model: String(d.model || useRef?.id || ''),
      usage: effUsage,
      est,
      llmMs: usageNum(d.llmMs),
      ttftMs: typeof d.ttftMs === 'number' && Number.isFinite(d.ttftMs) && d.ttftMs >= 0 ? d.ttftMs : null,
      generationMs: typeof d.generationMs === 'number' && Number.isFinite(d.generationMs) && d.generationMs >= 0 ? d.generationMs : null
    });
  };
  const buildTurnUsage = (live = false) => {
    const durationMs = Math.max(0, Date.now() - startedAt);
    if (usageTracker.duty) {
      return { version: 2, duty: true, durationMs, ...(live ? { live: true } : {}), updatedAt: Date.now(), model: usageTracker.modelId };
    }
    let steps = 0, reportedSteps = 0, input = 0, cacheRead = 0, cacheWrite = 0, output = 0, reasoning = 0, total = 0;
    let llmMs = 0, ttftMsTotal = 0, ttftCount = 0, speedTokens = 0, speedMs = 0;
    let partial = false, costUsd = 0, costSteps = 0, credits = 0, creditSteps = 0;
    let estSteps = 0, estInput = 0, estCacheRead = 0, estCacheWrite = 0, estOutput = 0, estReasoning = 0, estTotal = 0, estSpeedTokens = 0, estSpeedMs = 0;
    const models = [];
    for (const rec of usageTracker.stepsByKey.values()) {
      steps += 1;
      llmMs += rec.llmMs;
      if (rec.ttftMs !== null) { ttftMsTotal += rec.ttftMs; ttftCount += 1; }
      if (rec.model && !models.includes(rec.model) && models.length < 8) models.push(rec.model);
      if (rec.est && usageNum(rec.est.total) > 0) {
        estSteps += 1;
        estInput += usageNum(rec.est.input);
        estCacheRead += usageNum(rec.est.cacheRead);
        estCacheWrite += usageNum(rec.est.cacheWrite);
        estOutput += usageNum(rec.est.output);
        estReasoning += usageNum(rec.est.reasoning);
        estTotal += usageNum(rec.est.total);
        const estOut = usageNum(rec.est.output);
        if (rec.generationMs !== null && rec.generationMs >= 100 && estOut > 0 && estOut / (rec.generationMs / 1000) <= 5000) {
          estSpeedTokens += estOut;
          estSpeedMs += rec.generationMs;
        }
      }
      const u = rec.usage;
      if (!u) continue;
      const buckets = usageNum(u.input) + usageNum(u.cacheRead) + usageNum(u.cacheWrite) + usageNum(u.output);
      const uTotal = usageNum(u.total) || buckets;
      if (!u.costOnly && uTotal > 0) {
        reportedSteps += 1;
        total += uTotal;
        if (u.partial) partial = true;
        if (!rec.est) {
          estSteps += 1;
          estInput += usageNum(u.input);
          estCacheRead += usageNum(u.cacheRead);
          estCacheWrite += usageNum(u.cacheWrite);
          estOutput += usageNum(u.output);
          estReasoning += usageNum(u.reasoning);
          estTotal += uTotal;
          if (!u.outputMissing && rec.generationMs !== null && rec.generationMs >= 100 && typeof u.output === 'number' && u.output > 0 && u.output / (rec.generationMs / 1000) <= 5000) {
            estSpeedTokens += u.output;
            estSpeedMs += rec.generationMs;
          }
        }
      }
      input += usageNum(u.input);
      cacheRead += usageNum(u.cacheRead);
      cacheWrite += usageNum(u.cacheWrite);
      output += usageNum(u.output);
      reasoning += usageNum(u.reasoning);
      if (typeof u.costUsd === 'number' && Number.isFinite(u.costUsd) && u.costUsd >= 0) { costUsd += u.costUsd; costSteps += 1; }
      if (typeof u.credits === 'number' && Number.isFinite(u.credits) && u.credits >= 0) { credits += u.credits; creditSteps += 1; }
      if (!u.outputMissing && rec.generationMs !== null && rec.generationMs >= 100 && typeof u.output === 'number' && u.output > 0 && u.output / (rec.generationMs / 1000) <= 5000) {
        speedTokens += u.output;
        speedMs += rec.generationMs;
      }
    }
    let estimatedTokens = false;
    if (estSteps > reportedSteps && estTotal > total) {
      reportedSteps = estSteps;
      input = estInput;
      cacheRead = estCacheRead;
      cacheWrite = estCacheWrite;
      output = estOutput;
      reasoning = estReasoning;
      total = estTotal;
      estimatedTokens = true;
      partial = reportedSteps < steps;
      if (estSpeedMs > speedMs) { speedTokens = estSpeedTokens; speedMs = estSpeedMs; }
    }
    if (!total && !usageTracker.used && !input && !output && !steps) return null;
    return {
      version: 2,
      ...(live ? { live: true } : {}),
      steps,
      reportedSteps,
      partial,
      ...(estimatedTokens ? { estimatedTokens: true } : {}),
      input,
      cacheRead,
      cacheWrite,
      output,
      reasoning,
      total: total || (input + cacheRead + cacheWrite + output),
      used: usageTracker.used || (input + cacheRead + cacheWrite),
      window: usageTracker.window,
      llmMs,
      toolMs: usageTracker.toolMs,
      durationMs,
      ttftMs: ttftCount > 0 ? Math.round(ttftMsTotal / ttftCount) : undefined,
      ttftCount,
      tps: speedMs >= 100 && speedTokens > 0 && speedTokens / (speedMs / 1000) <= 5000 ? speedTokens / (speedMs / 1000) : undefined,
      speedTokens,
      speedMs,
      ...(costSteps > 0 ? { costUsd, costSteps } : {}),
      ...(creditSteps > 0 ? { credits, creditSteps } : {}),
      provider: usageTracker.provider || undefined,
      models,
      model: models[0] || usageTracker.modelId || '',
      updatedAt: Date.now()
    };
  };

  // Unified tool gate & executor shared by both collabAgentEngine and fallback lmText!
  const executeSingleTool = async (name, rawArgs, callToken) => {
    const def = toolMap.get(name);
    if (!def) return { isError: true, content: [{ type: 'text', text: `未启用或未知的工具：${name}` }] };
    const nativeRule = permRules?.resolve?.(name, def.category, def.via);
    if (nativeRule?.decision === 'deny') return toolError('CHAT_DENIED', `当前对话权限禁止 ${name}。`);
    let args = rawArgs && typeof rawArgs === 'object' ? { ...rawArgs } : {};
    if (typeof rootFixArgs === 'function' && def.via !== 'local' && !name.startsWith('parity-')) {
      try {
        args = rootFixArgs({ ...member, __root: workspaceRoot }, def, args);
      } catch (err) {
        return { isError: true, content: [{ type: 'text', text: String(err?.message || err) }] };
      }
    }

    // Intercept special parity tools first
    if (def.via === 'parity-present' || name === 'present_files') {
      const files = Array.isArray(args.files) ? args.files : [];
      const shown = [];
      for (const f of files.slice(0, 20)) {
        const p = typeof f === 'string' ? f : f?.path;
        if (!p) continue;
        diffTracker.noteArtifact(p, typeof f === 'object' ? f?.title : '');
        shown.push(p);
      }
      return { isError: false, content: [{ type: 'text', text: shown.length ? `已在对话产物栏展示：${shown.join('、')}` : '没有可展示的文件路径。' }] };
    }
    if (def.via === 'parity-ask' || name === 'bridge_ask_user') {
      return await interactionBroker.requestUserQuestions({
        teamId,
        channel,
        member,
        rawInput: args,
        permMode,
        cts
      });
    }
    const waitEvent = def.via === 'parity-wait-event' || name === 'wait_for_event';
    if (waitEvent && !nativeRule) {
      return await executeWaitForEvent(args, callToken || cts?.token, workspaceRoot);
    }

    // Member write-scope & shared-workspace file claim check
    if (member && workspaceRoot) {
      const violation = memberWriteViolation(member, name, args, workspaceRoot);
      if (violation) return toolError(violation.code, violation.message);
      if (name === 'apply_patch' && member.sharedWorkspace) {
        const busy = claimFiles(member, args, workspaceRoot);
        if (busy?.length) {
          try { service.teamEvent?.(teamId, { kind: 'conflict', from: member.id, to: busy[0].memberId, text: busy.map(b => `${b.path}（${b.by} 正在改）`).join('、') }); } catch {}
          return toolError('SHARED_FILE_BUSY', `共享工作区里这些文件正被其他成员修改：${busy.map(b => `${b.path}（${b.by}）`).join('、')}。请先协调或稍后再改。`);
        }
      }
    }

    // Permission check (category/tool override -> readonly -> read-only shell auto-approve -> learned approvals.json -> high-risk guard -> inline card)
    const cat = def.category || classifyCollabToolCategory(name);
    if (def.via !== 'local') {
      const ruleDecision = nativeRule?.decision || permRules?.tools?.[name] || permRules?.categories?.[cat] || '';
      if (ruleDecision === 'deny') {
        return { isError: true, content: [{ type: 'text', text: `当前对话权限设置禁止了工具 ${name}。` }] };
      }
      if ((permMode === 'readonly' || member?.readOnly === true) && cat !== 'read' && cat !== 'control' && ruleDecision !== 'allow') {
        return { isError: true, content: [{ type: 'text', text: member?.readOnly === true ? `成员「${member.name || ''}」处于「仅只读」模式，不能执行 ${name}。` : `当前对话处于「只读」模式，不能执行 ${name}。` }] };
      }
      const danger = dangerousOperationReason(name, args, workspaceRoot);
      const isReadOnlyCmd = name === 'run_command' && !danger && isSafeReadOnlyShellCommand(args.command);
      // allde-highrisk-same-20261215: high-risk calls follow the same rules as every other call (remembered approvals, allow rules, mode);
      // only an explicit 危险操作 setting (categories.danger) makes them stricter, and a tool set to 允许 still wins
      const explicitAllow = nativeRule ? nativeRule.source === 'tool' && ruleDecision === 'allow' : permRules?.tools?.[name] === 'allow';
      const dangerRule = danger && !explicitAllow ? (permRules?.categories?.danger || '') : '';
      if (dangerRule === 'deny') {
        return { isError: true, content: [{ type: 'text', text: `当前对话权限设置禁止了危险操作（${danger}），${name} 没有执行。` }] };
      }
      const learnedMatch = workspaceRoot && ocApprovalEnabled() ? ocApprovalMatch(workspaceRoot, name, args) : null;

      let mustAsk = false;
      if (ruleDecision === 'ask' || (dangerRule === 'ask' && !learnedMatch?.rule)) {
        mustAsk = true;
      } else if (ruleDecision === 'allow' || learnedMatch?.rule || isReadOnlyCmd) {
        mustAsk = false;
      } else if (def.via === 'custom') {
        const ck = `${def.customTool.file}|${teamId}|${channel}`;
        if (def.customTool.confirm === 'always') mustAsk = permMode === 'ask';
        else if (def.customTool.confirm === 'first' && !interactionBroker.customFirstConfirmed.has(ck) && permMode === 'ask') mustAsk = true;
      } else if (cat !== 'read' && cat !== 'control') {
        mustAsk = permMode === 'ask';
      }

      if (mustAsk) {
        const whatLabel = { command: '运行终端命令', edit: '修改项目文件', desktop: '桌面/键鼠操作', mcp: '调用外部 MCP 工具', custom: '调用自定义工具' }[cat] || '调用工具';
        const detail = name === 'apply_patch'
          ? patchTargets(args?.patch).map(t => `${t.action.toUpperCase()} ${t.path}`).join('\n') + '\n\n' + String(args?.patch || '').slice(0, 1600)
          : String(args?.command ?? args?.input ?? JSON.stringify(args || {}, null, 2)).slice(0, 1600);
        const verdict = await interactionBroker.requestToolApproval({
          teamId,
          channel,
          member,
          toolName: name,
          category: cat,
          title: `${whatLabel} · ${name}`,
          detail,
          dangerReason: danger,
          workspaceRoot,
          args,
          allowLearn: ['run_command', 'send_command_input', 'apply_patch'].includes(name),
          cts
        });
        if (!verdict.allowed) {
          return { isError: true, content: [{ type: 'text', text: `用户未批准 ${name}（${verdict.reason || '已拒绝'}）。请勿重复尝试相同操作，直接说明情况或询问替代方案。` }] };
        }
        if (def.via === 'custom') {
          interactionBroker.customFirstConfirmed.add(`${def.customTool.file}|${teamId}|${channel}`);
        }
      }
    }

    if (waitEvent) return await executeWaitForEvent(args, callToken || cts?.token, workspaceRoot);
    // Track inspected/read file paths for the Chat-parity "相关文件" card
    if (args && typeof args === 'object') {
      for (const k of ['path', 'filePath', 'file_path', 'file', 'target_file', 'paths', 'files']) {
        if (args[k]) diffTracker.noteRelated(args[k]);
      }
    }
    // Snapshot files before apply_patch so we can compute exact +/- lines & Review diff!
    if (name === 'apply_patch' && typeof args.patch === 'string') {
      diffTracker.snapshotBeforePatch(args.patch);
    }

    const ac = new AbortController();
    const cancelSub = (callToken || cts?.token)?.onCancellationRequested?.(() => ac.abort());
    try {
      if (def.via === 'local' && typeof def.run === 'function') {
        const out = await def.run(args);
        return { isError: false, content: [{ type: 'text', text: String(out ?? '') }] };
      }
      if (def.via === 'custom' && def.customTool) {
        return await executeCollabCustomTool(def.customTool, args, workspaceRoot, ac.signal, (f, title) => diffTracker.noteArtifact(f, title));
      }
      if (def.via === 'ext' && globalThis.__ocExternalMcp?.call) {
        const r = await globalThis.__ocExternalMcp.call(name, args, ac.signal);
        if (!r) return { isError: true, content: [{ type: 'text', text: 'MCP 工具连接不可用或已断开。' }] };
        return r;
      }
      if (def.via === 'lm') {
        const r = await vscode.lm.invokeTool(name, { input: args, toolInvocationToken: undefined }, callToken || cts?.token);
        const text = (r?.content || []).map(c => typeof c?.value === 'string' ? c.value : clipText(c?.value ?? c, 4000)).join('\n');
        return { isError: false, content: [{ type: 'text', text }] };
      }

      // Built-in / control / memory tool via BridgeManager.dispatcher
      if (name === 'set_todos' || name === 'update_plan') {
        if (chatTask) {
          if (!args.task_id && args.new_task !== true) args.task_id = chatTask.id;
          if (args.task_id === chatTask.id && !Number.isSafeInteger(args.expected_revision)) args.expected_revision = chatTask.revision;
        } else if (!args.task_id && args.new_task === undefined) {
          args.new_task = true;
        }
        if (modelRef?.id && !args.overview_model) args.overview_model = String(modelRef.id);
        args.overview_session_id = owner.slice('native-chat:'.length);
      }
      const res = await bridge.dispatcher.dispatch(name, args, {
        signal: ac.signal,
        commandOwnerId: owner,
        taskOwnerId: owner,
        // collab-file-scope: 协作自己的文件访问范围（allde.collab.fileScope）
        ...(workspaceScope ? { fileScope: workspaceScope } : {}),
        ...(name === 'allde_control' ? {
          permissionSettings: {
            mode: permMode,
            categories: permRules?.categories || {},
            tools: permRules?.tools || {}
          },
          ...(interactionBroker?.requestToolApproval ? {
            requestInlineApproval: async (publicView, inlineCts) => {
              const ctrlCat = publicView?.permCategory === 'alldeSensitive' ? 'alldeSensitive' : 'alldeControl';
              const verdict = await interactionBroker.requestToolApproval({
                teamId,
                channel,
                member,
                toolName: 'allde_control_confirm',
                category: ctrlCat,
                title: String(publicView?.title || '确认 AllDe 配置变更'),
                detail: String(publicView?.markdown || publicView?.summary || ''),
                dangerReason: String(publicView?.reason || (ctrlCat === 'alldeSensitive' ? 'AllDe 核心配置变更' : 'AllDe 配置变更')),
                workspaceRoot,
                args,
                allowLearn: false,
                cts: inlineCts || cts
              });
              return { approved: Boolean(verdict?.allowed), reason: verdict?.reason || (verdict?.allowed ? '已在协作对话内确认' : '用户在协作对话内拒绝') };
            }
          } : {})
        } : {})
      });
      if (!res?.isError && name === 'apply_patch' && workspaceRoot) {
        ocApprovalRefreshOwn(workspaceRoot);
      }
      if (!res?.isError && (name === 'set_todos' || name === 'update_plan')) {
        const sc = res?.structuredContent;
        if (sc?.task_id && Number.isSafeInteger(sc?.task_revision)) {
          chatTask = { id: sc.task_id, revision: sc.task_revision };
        }
        const todos = Array.isArray(sc?.todos) ? sc.todos : (Array.isArray(args?.todos) ? args.todos : []);
        latestTaskCard = {
          taskId: sc?.task_id || chatTask?.id || '',
          title: String(sc?.task_title || args?.task_title || args?.title || '').slice(0, 120),
          lifecycle: String(sc?.lifecycle || args?.lifecycle || 'running'),
          todos: todos.map((td, idx) => ({
            id: String(td?.id || `step_${idx + 1}`),
            content: String(td?.content || td?.title || ''),
            status: String(td?.status || 'pending')
          }))
        };
        onTaskCard?.(latestTaskCard);
      }
      return res;
    } catch (err) {
      return { isError: true, content: [{ type: 'text', text: `工具 ${name} 执行异常：${err?.message || err}` }] };
    } finally {
      cancelSub?.dispose?.();
    }
  };

  // Live trace state matching collaboration.js traceView expectations (+ subagent cards & images)
  const traceItems = [];
  let streamedText = '';
  let lastOtherAt = startedAt;
  const closeActiveThink = () => {
    const last = traceItems.at(-1);
    if (last?.k === 'think' && !last.done) {
      const now = Date.now();
      let ms = now - last.start;
      if (ms < 50) ms = now - (last.from || startedAt);
      last.done = true;
      last.ms = Math.max(1, ms);
    }
  };
  const emitLive = () => {
    try {
      onStream?.(streamedText, traceItems.map(x => ({ ...x })));
    } catch {}
  };

  const fullPrompt = userPrompt + extraContext;
  // chat-collab-20261210: 项目记忆简报（和 Chat 同一份：STATE/HANDOFF/AGENTS 等）。以前只带了增量 memory_delta，没带简报本身，
  // 而简报已被记成「已下发」，协作成员实际看不到项目记忆。规则正文已在 systemRules 里，这里替换成占位，避免重复。
  const nativeBrief = typeof nativeCtx?.instructions === 'string' && nativeCtx.instructions.trim()
    ? (typeof nativeCtx?.text === 'string' && nativeCtx.text.trim() ? nativeCtx.instructions.replace(nativeCtx.text, '（规则正文在系统提示词的 <rules> 段）') : nativeCtx.instructions).trim()
    : '';
  const effectiveSystemRules = [
    typeof nativeCtx?.text === 'string' ? nativeCtx.text.trim() : '',
    String(systemRules || '').trim()
  ].filter(Boolean).join('\n\n');

  let finalAnswer = '';
  let turnStatus = 'completed';
  let interruptionInfo = null;
  let usedEngine = false;
  const aiExchanges = [];
  const exMap = globalThis.__ocSenderExchangeHandlers instanceof Map
    ? globalThis.__ocSenderExchangeHandlers
    : (globalThis.__ocSenderExchangeHandlers = new Map());
  exMap.set(owner, (exchange) => {
    if (!exchange) return;
    closeActiveThink();
    lastOtherAt = Date.now();
    if (exchange.phase === 'sent') {
      traceItems.push({
        k: 'ai_exchange',
        id: String(exchange.id || ''),
        phase: 'sent',
        markdown: formatAiExchangeSentMarkdown(exchange)
      });
      mark();
      emitLive();
      return;
    }
    aiExchanges.push(exchange);
    if (exchange.phase === 'reply') {
      const lastTrace = traceItems.at(-1);
      if (lastTrace && lastTrace.k === 'ai_exchange' && lastTrace.id === String(exchange.id || '')) {
        lastTrace.phase = 'full';
        lastTrace.markdown = formatAiExchangeMarkdownCard(exchange);
      } else {
        const earlier = traceItems.find((x) => x.k === 'ai_exchange' && x.id === String(exchange.id || '') && x.phase === 'sent');
        if (earlier) {
          earlier.phase = 'settled';
          earlier.markdown = formatAiExchangeSentMarkdown({ ...exchange, waited: false });
        }
        traceItems.push({
          k: 'ai_exchange',
          id: `${exchange.id || 'ax'}:reply`,
          phase: 'reply',
          markdown: formatAiExchangeReplyMarkdown(exchange)
        });
      }
      mark();
      emitLive();
      return;
    }
    traceItems.push({
      k: 'ai_exchange',
      id: String(exchange.id || ''),
      phase: 'full',
      markdown: formatAiExchangeMarkdownCard(exchange)
    });
    mark();
    emitLive();
  });

  try {
    // Prefer collabAgentEngine (same runtime.runAgent as Main Chat!) when enabled & model is supported
    const engineWanted = (() => {
      try { return vscode.workspace.getConfiguration('allde.collaboration').get('chatEngine', true) !== false; }
      catch { return true; }
    })();

    if (engine?.available?.() && engineWanted) {
      let canResolve = false;
      try {
        await engine.resolveModel(modelRef);
        canResolve = true;
      } catch {
        if (member?.fallbackModel?.vendor && member?.fallbackModel?.id) {
          try { await engine.resolveModel(member.fallbackModel); canResolve = true; } catch { canResolve = false; }
        } else {
          canResolve = false;
        }
      }
      if (canResolve) {
        usedEngine = true;
        const subParams = compactOnly
          ? { subagents: false }
          : permRules?.subagentParams
            ? await permRules.subagentParams(modelRef, toolMap)
            : await buildEngineSubagentParams(engine, subagentOpts, modelRef);

        const ocContextConfig = vscode.workspace.getConfiguration('allde.context');
        const contextCompaction = {
          auto: ocContextConfig.get('autoCompact', true) !== false
        };
        const tokenOpt = (() => {
          try {
            const c = vscode.workspace.getConfiguration('allde.chat.tokenOptimization');
            return {
              readDedup: c.get('readDedup', true) !== false,
              changedFiles: c.get('changedFiles', true) !== false,
              staleDrop: c.get('dropStaleOutputs', true) !== false
            };
          } catch { return undefined; }
        })();

        const modeInstructions = nativeModeInstructions || [
          `Permission mode: ${permMode === 'readonly' ? 'Read-Only (inspect only; file edits and terminal commands disabled)' : permMode} (AllDe Team Collaboration Chat).`,
          `You are speaking and acting directly inside the Team Collaboration conversation as member "${member?.name || '协作成员'}" (${member?.roleName || 'member'}).`,
          workspaceRoot ? `Active conversation workspace directory: ${workspaceRoot}. Use absolute paths inside this workspace or relative paths resolved against it.` : '',
          `You have direct access to the full Main Chat toolset (file read/edit/patch, terminal commands, search, diagnostics, LSP, skills, memory, subagents, custom tools, MCP tools, present_files, bridge_ask_user) subject to this conversation's permission mode (${permMode})${sandboxEnabled ? ' and isolated sandbox' : ''}.`,
          `When asked to inspect, create, edit, build, or verify files in this conversation, use your tools directly instead of claiming you lack permission; for multi-member asynchronous handoffs on the team board you can ALSO emit "#任务 @成员名 标题：要求" lines.`
        ].filter(Boolean).join('\n');

        const ocModeWithBrief = nativeBrief ? `${modeInstructions}\n\n${nativeBrief}` : modeInstructions;
        let result;
        let collabDutyMidText = '';
        await withFallbackModel(modelRef, member, async (useRef, mark) => {
          const isDutyUseRef = useRef?.vendor === 'oc-duty' || String(useRef?.id || '').includes('oc-duty:');
          const dutyNameRaw = isDutyUseRef ? String(useRef?.id || useRef?.name || '').replace(/^.*oc-duty:/i, '').trim() : '';
          const dutyKey = dutyNameRaw.toLowerCase();
          const dutyLiveMap = isDutyUseRef ? (globalThis.__ocDutyLiveChats || (globalThis.__ocDutyLiveChats = new Map())) : null;
          let dutyLastThink = '', dutyAllThink = '', dutyLastProg = '', dutyLastPollPrefix = '', dutyHostSeq = 0;
          const dutySeenThink = new Set();
          const dutyLiveEntry = isDutyUseRef && dutyKey ? {
            routeId: crypto.randomUUID(),
            isCancelled: () => cts.token.isCancellationRequested,
            onCancel: (notify) => cts.token.onCancellationRequested(notify),
            agentName: dutyNameRaw,
            usageLabel: '协作 · ' + (member?.name || '成员'),
            chatTaskOwnerId: owner,
            chatSessionKey: `collab:${teamId}:${channel}:${member?.id || ''}`,
            isSteerRequested: () => Boolean(yieldState?.yieldRequested),
            getChatTaskId: () => chatTask?.id || '',
            getLastDutyThinking: () => dutyLastThink,
            getAllDutyThinking: () => dutyAllThink,
            hasSeenDutyThinking: (s) => dutySeenThink.has(String(s || '').trim()),
            getStreamedMidText: () => collabDutyMidText,
            flushStream: () => {},
            askUser: (askInput, turnSignal) => interactionBroker.requestUserQuestions({ teamId, channel, member, rawInput: askInput, permMode, cts, signal: turnSignal }),
            onThinking: (thText) => {
              const t = String(thText || '').trim();
              if (!t || cts.token.isCancellationRequested || t === dutyLastThink || dutySeenThink.has(t)) return;
              const pollM = t.match(/^(.{2,40}?)（第\s*(\d+)\s*次(?:轮询|检查)[^）]*）/);
              if (pollM && Number(pollM[2]) > 1) { dutyLastThink = t; dutySeenThink.add(t); return; }
              let delta = t + '\n', splitNew = false;
              if (dutyLastThink && t.startsWith(dutyLastThink)) {
                const suf = t.slice(dutyLastThink.length).replace(/^\r?\n+/, '');
                if (!suf.trim()) { dutyLastThink = t; dutySeenThink.add(t); return; }
                delta = suf + '\n';
              } else if (dutyAllThink && t.startsWith(dutyAllThink.trim())) {
                const suf = t.slice(dutyAllThink.trim().length).replace(/^\r?\n+/, '');
                if (!suf.trim()) { dutyLastThink = t; dutySeenThink.add(t); return; }
                delta = suf + '\n';
              } else if (dutyLastThink) {
                splitNew = true;
              }
              dutyLastThink = t;
              dutySeenThink.add(t);
              dutyAllThink += (splitNew && dutyAllThink && !dutyAllThink.endsWith('\n\n') ? '\n' : '') + delta;
              if (splitNew) closeActiveThink();
              let it = traceItems.at(-1);
              if (!it || it.k !== 'think' || it.done) {
                it = { k: 'think', text: '', start: Date.now(), from: lastOtherAt };
                traceItems.push(it);
              }
              it.text += delta;
              mark();
              emitLive();
            },
            onProgressWidget: (spec) => {
              if (!spec || typeof spec !== 'object' || cts.token.isCancellationRequested) return;
              closeActiveThink();
              const wid = 'duty-prog:' + (String(spec.id || spec.todo_id || 'main').trim() || 'main');
              const st = String(spec.status || '').toLowerCase();
              const isErr = st === 'failed' || st === 'error';
              const isDone = isErr || st === 'completed' || st === 'done' || (st !== 'running' && spec.percent === 100);
              let card = traceItems.find((x) => x.k === 'tool' && x.id === wid);
              if (!card) {
                card = { k: 'tool', id: wid, name: 'report_progress', input: '', running: !isDone, start: Date.now() };
                traceItems.push(card);
              }
              card.input = clipText(spec.title || '执行进度', 240);
              card.output = clipText([spec.percent != null ? `${Math.round(spec.percent)}%` : '', spec.message || ''].filter(Boolean).join(' · '), 2000);
              card.running = !isDone;
              if (isDone) card.ms = Date.now() - card.start;
              if (isErr) card.error = true;
              mark();
              emitLive();
            },
            finishProgressWidgets: (succeeded = true) => {
              for (const x of traceItems) {
                if (x.k === 'tool' && String(x.id || '').startsWith('duty-prog:') && x.running) {
                  x.running = false;
                  x.ms = Date.now() - (x.start || Date.now());
                  if (!succeeded) x.error = true;
                }
              }
              emitLive();
            },
            onProgressText: (midText) => {
              const t = String(midText || '').trim();
              if (!t || cts.token.isCancellationRequested || t === dutyLastProg) return;
              closeActiveThink();
              lastOtherAt = Date.now();
              let chunkMd = t + '\n\n';
              if (dutyLastProg && t.startsWith(dutyLastProg)) {
                const suf = t.slice(dutyLastProg.length).replace(/^\r?\n+/, '');
                if (!suf.trim()) { dutyLastProg = t; return; }
                chunkMd = suf + '\n\n';
              }
              dutyLastProg = t;
              collabDutyMidText += chunkMd;
              streamedText += chunkMd;
              mark();
              emitLive();
            },
            onHostTools: (hostTools) => {
              if (cts.token.isCancellationRequested || !Array.isArray(hostTools)) return;
              closeActiveThink();
              lastOtherAt = Date.now();
              for (const ht of hostTools) {
                if (!ht || typeof ht.name !== 'string' || !ht.name.trim()) continue;
                const hName = 'host:' + ht.name.trim().replace(/^host:/i, '');
                const cid = String(ht.id || ('duty-host-' + (++dutyHostSeq)));
                const phase = String(ht.phase || 'done').toLowerCase();
                const inArgs = ht.args && typeof ht.args === 'object' ? ht.args : (ht.input ? { command: ht.input } : {});
                let card = traceItems.find((x) => x.k === 'tool' && x.id === cid);
                if (!card) {
                  card = { k: 'tool', id: cid, name: hName, input: clipText(inArgs, 2000), running: phase === 'start' || phase === 'output', start: Date.now() };
                  traceItems.push(card);
                }
                if (phase === 'output') {
                  card.output = clipText((card.output || '') + String(ht.output || ''), 4000);
                } else if (phase !== 'start') {
                  card.running = false;
                  card.ms = typeof ht.duration_ms === 'number' ? ht.duration_ms : (Date.now() - card.start);
                  card.output = clipText(ht.output ?? '', 4000);
                  if (ht.is_error) card.error = true;
                }
              }
              mark();
              emitLive();
            },
            onToolStart: (callId, toolName, toolArgs) => {
              if (cts.token.isCancellationRequested) return;
              closeActiveThink();
              lastOtherAt = Date.now();
              if (toolArgs && typeof toolArgs === 'object') {
                for (const p of extractTargetPaths(toolName, toolArgs, workspaceRoot)) diffTracker.captureBefore(p);
              }
              traceItems.push({ k: 'tool', id: String(callId || ''), name: String(toolName || ''), input: clipText(toolArgs ?? {}, 2000), running: true, start: Date.now() });
              mark();
              emitLive();
            },
            onToolOutput: (callId, _toolName, _toolArgs, liveOut) => {
              if (cts.token.isCancellationRequested || !liveOut) return;
              const hit = traceItems.find((x) => x.k === 'tool' && x.id === String(callId || ''));
              if (hit) { hit.output = clipText(String(liveOut), 4000); emitLive(); }
            },
            onToolEnd: (callId, toolName, toolArgs, outStr, isErr, durationMs) => {
              if (cts.token.isCancellationRequested) return;
              lastOtherAt = Date.now();
              if (!isErr && toolArgs && typeof toolArgs === 'object') {
                for (const p of extractTargetPaths(toolName, toolArgs, workspaceRoot)) diffTracker.captureAfter(p);
              }
              const hit = traceItems.find((x) => x.k === 'tool' && x.id === String(callId || '')) || traceItems.find((x) => x.k === 'tool' && x.running && x.name === String(toolName || ''));
              if (hit) {
                hit.running = false;
                hit.ms = typeof durationMs === 'number' ? durationMs : (Date.now() - hit.start);
                hit.output = clipText(outStr ?? '', 4000);
                if (isErr) hit.error = true;
              }
              mark();
              emitLive();
            }
          } : null;
          if (dutyLiveMap && dutyLiveEntry) dutyLiveMap.set(dutyKey, dutyLiveEntry);
          let dutyTurnUse = null;
          if (dutyLiveEntry) {
            try {
              dutyTurnUse = globalThis.__ocDuty?.beginUse?.(dutyNameRaw, {
                kind: 'collab',
                label: dutyLiveEntry.usageLabel,
                sessionResource: dutyLiveEntry.chatSessionKey
              });
            } catch {}
          }
          try {
          result = await engine.run({
            model: { vendor: useRef.vendor, id: useRef.id, name: useRef.name || useRef.id },
            ...(dutyLiveEntry ? { dutyLiveEntry } : {}),
            prompt: fullPrompt,
            images,
            history: conversationHistory,
            workspaceRoot,
            runtimeRoot,
            tools,
            executeTool: (tName, tArgs, tToken) => executeSingleTool(tName, tArgs, tToken),
            forwardImages: true,
            persona: personaText || '',
            ...(personaUserPrefix ? { personaUserPrefix } : {}),
            ...(personaUserSuffix ? { personaUserSuffix } : {}),
            ...(stPreset ? { stPreset } : {}),
            memberPersona: memberLayer || '',
            systemRules: effectiveSystemRules,
            modeInstructions: ocModeWithBrief,
            subagentParams: subParams,
            contextCompaction: isDutyUseRef ? { auto: false } : contextCompaction,
            ...(!isDutyUseRef && contextCheckpoint ? { contextCheckpoint } : {}),
            compactOnly,
            ...(tokenOpt ? { tokenOpt } : {}),
            ...(resumeCheckpoint ? { checkpoint: resumeCheckpoint } : {}),
            onCheckpoint: cpData => {
              latestRunCheckpoint = cpData;
              onCheckpoint?.(cpData);
            },
            isYieldRequested: () => Boolean(yieldState?.yieldRequested),
            chatTaskOwnerId: owner,
            cancellationToken: cts.token,
            requestConfiguration: requestConfiguration ?? memberRequestOptions(member).configuration,
            onTrace: item => {
              const d = item?.data && typeof item.data === 'object' ? item.data : {};
              if (item?.type === 'model_thinking_delta') {
                const chunk = typeof d.content === 'string' ? d.content : '';
                if (chunk) {
                  let it = traceItems.at(-1);
                  if (!it || it.k !== 'think' || it.done) {
                    it = { k: 'think', text: '', start: Date.now(), from: lastOtherAt };
                    traceItems.push(it);
                  }
                  it.text += chunk;
                  mark();
                  emitLive();
                }
              } else if (item?.type === 'model_delta') {
                const chunk = typeof d.content === 'string' ? d.content : '';
                if (chunk) {
                  closeActiveThink();
                  lastOtherAt = Date.now();
                  streamedText += chunk;
                  mark();
                  emitLive();
                }
              } else if (item?.type === 'tool_call') {
                closeActiveThink();
                lastOtherAt = Date.now();
                mark();
                if (String(d.name || '') === 'allde_ai_chat' && String(d.arguments?.action || 'list') === 'send') {
                  emitLive();
                  return;
                }
                traceItems.push({
                  k: 'tool',
                  id: String(d.id || ''),
                  name: String(d.name || ''),
                  input: clipText(d.arguments ?? {}, 2000),
                  running: true,
                  start: Date.now()
                });
                emitLive();
              } else if (item?.type === 'tool_result') {
                lastOtherAt = Date.now();
                if (typeof d.duration_ms === 'number' && Number.isFinite(d.duration_ms) && d.duration_ms > 0) {
                  usageTracker.toolMs += d.duration_ms;
                }
                const openTools = traceItems.filter(x => x.k === 'tool' && x.running);
                const hit = (d.id && openTools.find(x => x.id === String(d.id)))
                  || openTools.find(x => x.name === String(d.name || ''))
                  || openTools[0];
                if (hit) {
                  hit.running = false;
                  hit.ms = typeof d.duration_ms === 'number' ? d.duration_ms : (Date.now() - hit.start);
                  hit.output = clipText(d.text ?? '', 4000);
                  if (d.isError) hit.error = true;
                }
                emitLive();
              } else if (typeof item?.type === 'string' && item.type.startsWith('subagent_')) {
                const subId = String(d.id || d.agentId || d.name || 'sub');
                let card = traceItems.find(x => x.k === 'subagent' && x.id === subId);
                if (!card) {
                  card = { k: 'subagent', id: subId, name: String(d.name || d.description || '子代理'), status: 'running', start: Date.now(), output: '' };
                  traceItems.push(card);
                }
                if (d.description) card.description = String(d.description);
                if (typeof d.delta === 'string') card.output = (card.output + d.delta).slice(-4000);
                if (typeof d.answer === 'string' && d.answer) card.output = clipText(d.answer, 4000);
                if (item.type === 'subagent_end' || d.status === 'completed' || d.status === 'error' || d.status === 'aborted') {
                  card.running = false;
                  card.status = d.status || (d.error ? 'error' : 'completed');
                  card.ms = typeof d.durationMs === 'number' ? d.durationMs : (Date.now() - card.start);
                  if (d.error) card.error = String(d.error);
                } else {
                  card.running = true;
                }
                emitLive();
              } else if (item?.type === 'usage' || item?.type === 'context_live') {
                recordUsageEvent(item, useRef, isDutyUseRef);
                const snap = buildTurnUsage(true);
                if (snap) onUsage?.(snap);
              } else if (item?.type === 'context_compaction') {
                if (d.phase === 'end') {
                  traceItems.push({
                    k: 'tool',
                    name: 'context_compaction',
                    input: `自动上下文压缩（原因：${d.reason || 'auto'}）`,
                    output: `上下文已从约 ${d.before || '?'} 压缩至 ${d.after || '?'} tokens（窗口 ${d.window || '?'}）`,
                    ms: 0
                  });
                  emitLive();
                }
              }
            }
          });
          } finally {
            try { dutyTurnUse?.dispose?.(); } catch {}
            if (dutyLiveMap && dutyLiveEntry && dutyLiveMap.get(dutyKey) === dutyLiveEntry) dutyLiveMap.delete(dutyKey);
          }
        }, {
          resolve: async ref => ref,
          isCancelled: () => cts.token.isCancellationRequested,
          onSwitch: (fb, err) => {
            output?.appendLine?.(`[collab-chat] ${member?.name || ''} 切换备用模型 ${fb.vendor}/${fb.id}：${err?.message || err}`);
          }
        });

        closeActiveThink();
        turnStatus = String(result?.status || 'completed');
        if (result?.contextCheckpoint) latestContextCheckpoint = result.contextCheckpoint;
        if (result?.checkpoint) latestRunCheckpoint = result.checkpoint;
        if (turnStatus === 'interrupted') {
          interruptionInfo = result?.interruption || { kind: 'interrupted' };
        }
        finalAnswer = String(result?.answer ?? '').trim() || streamedText.trim();
        if (collabDutyMidText.trim() && finalAnswer && !finalAnswer.startsWith(collabDutyMidText.trim())) {
          finalAnswer = collabDutyMidText.trim() + '\n\n' + finalAnswer;
        }
        if (compactOnly && !finalAnswer) {
          finalAnswer = '已完成当前对话上下文压缩。';
        }
      }
    }

    // Fallback for non-runtime 3rd-party vscode.lm vendors: full tool loop + multimodal images
    if (!usedEngine) {
      const resolveLm = async ref => {
        if (!ref?.vendor) return null;
        const list = await vscode.lm.selectChatModels({ vendor: ref.vendor });
        return list.find(m => m.id === ref.id) || null;
      };
      let lmModel = await resolveLm(modelRef);
      if (!lmModel && member?.fallbackModel) lmModel = await resolveLm(member.fallbackModel);
      if (!lmModel) throw Error(`模型不可用：${modelRef?.vendor || ''}/${modelRef?.id || ''}`);

      finalAnswer = await withFallbackModel(lmModel, member, async (useLm, mark) => {
        const userParts = [
          new vscode.LanguageModelTextPart(
            [personaText, memberLayer, effectiveSystemRules, nativeModeInstructions, nativeBrief, fullPrompt].filter(Boolean).join('\n\n')
          )
        ];
        if (images.length && vscode.LanguageModelDataPart?.image) {
          for (const img of images) {
            try {
              userParts.push(vscode.LanguageModelDataPart.image(Buffer.from(img.data, 'base64'), img.mimeType));
            } catch {}
          }
        }
        const msgs = [vscode.LanguageModelChatMessage.User(userParts)];
        const lmTools = tools.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }));
        let acc = '';
        for (let round = 0; !cts.token.isCancellationRequested && !yieldState?.yieldRequested; round++) {
          const resp = await useLm.sendRequest(msgs, {
            ...(requestConfiguration ? { configuration: requestConfiguration } : memberRequestOptions(member)),
            ...(lmTools.length ? { tools: lmTools } : {})
          }, cts.token);
          let seg = '';
          const calls = [];
          for await (const part of resp.stream) {
            if (part instanceof vscode.LanguageModelTextPart) {
              if (part.value) {
                closeActiveThink();
                lastOtherAt = Date.now();
                seg += part.value;
                acc += part.value;
                streamedText = acc;
                mark();
                emitLive();
              }
            } else if (part instanceof vscode.LanguageModelToolCallPart) {
              closeActiveThink();
              lastOtherAt = Date.now();
              calls.push(part);
              traceItems.push({ k: 'tool', id: part.callId, name: part.name, input: clipText(part.input, 2000), running: true, start: Date.now() });
              mark();
              emitLive();
            } else if (part && /Thinking/i.test(part.constructor?.name || '')) {
              const tv = Array.isArray(part.value) ? part.value.join('') : String(part.value || '');
              if (tv) {
                let it = traceItems.at(-1);
                if (!it || it.k !== 'think' || it.done) {
                  it = { k: 'think', text: '', start: Date.now(), from: lastOtherAt };
                  traceItems.push(it);
                }
                it.text += tv;
                mark();
                emitLive();
              }
            }
          }
          closeActiveThink();
          if (!calls.length) break;
          msgs.push(vscode.LanguageModelChatMessage.Assistant([...(seg ? [new vscode.LanguageModelTextPart(seg)] : []), ...calls]));
          const results = [];
          for (const c of calls) {
            const trItem = traceItems.find(x => x.k === 'tool' && x.running && (x.id === c.callId || x.name === c.name));
            const res = await executeSingleTool(c.name, c.input, cts.token);
            const txt = (res?.content || []).filter(p => p?.type === 'text').map(p => p.text).join('\n')
              || (res?.structuredContent ? clipText(res.structuredContent, 4000) : '');
            if (trItem) {
              trItem.running = false;
              trItem.ms = Date.now() - trItem.start;
              trItem.output = clipText(txt, 4000);
              if (res?.isError) trItem.error = true;
            }
            emitLive();
            results.push(new vscode.LanguageModelToolResultPart(c.callId, [new vscode.LanguageModelTextPart(txt || '(no output)')]));
          }
          msgs.push(vscode.LanguageModelChatMessage.User(results));
          if (acc && !/\n$/.test(acc)) acc += '\n';
        }
        return acc.trim();
      }, {
        resolve: resolveLm,
        isCancelled: () => cts.token.isCancellationRequested
      });
    }
  } catch (err) {
    if (!cts.token.isCancellationRequested) throw err;
    closeActiveThink();
    turnStatus = 'interrupted';
    interruptionInfo = { kind: 'user_canceled' };
    const partial = String(streamedText || '').trim();
    const doneTools = traceItems.filter(x => x.k === 'tool' && !x.running).map(x => `${x.name}${x.error ? '(失败)' : ''}`);
    if (partial) {
      finalAnswer = `${partial}\n\n> *[已手动停止，发送「继续」可从此处续接]*`;
    } else if (doneTools.length) {
      finalAnswer = `> *[已手动停止；此前已完成 ${doneTools.length} 次工具调用：${doneTools.slice(-6).join('、')}，发送「继续」可接着推进]*`;
    }
  } finally {
    exMap.delete(owner);
    if (chatTask) {
      try {
        bridge.finishNativeChatTask(owner, chatTask.id, chatTask.revision, !cts.token.isCancellationRequested && turnStatus === 'completed');
      } catch {}
    }
    if (!compactOnly && workspaceRoot && engine?.runStopHook) {
      void engine.runStopHook(workspaceRoot, cts.token.isCancellationRequested ? 'cancelled' : turnStatus);
    }
  }

  // Finalize trace, diffs, artifacts, duration
  for (const it of traceItems) {
    if (it.running) {
      it.running = false;
      it.ms = Date.now() - (it.start || startedAt);
    }
  }
  const cleanTrace = traceItems.map(x => {
    const y = { ...x };
    if (y.k === 'think') y.text = clipText(y.text, 20000);
    delete y.start;
    delete y.from;
    delete y.done;
    delete y.running;
    return y;
  }).filter(x => x.k !== 'think' || String(x.text || '').trim());

  if (aiExchanges.length && !cleanTrace.some((x) => x.k === 'ai_exchange')) {
    const cardsMd = aiExchanges.map(ex => formatAiExchangeMarkdownCard(ex)).join('');
    finalAnswer = finalAnswer ? `${cardsMd.trim()}\n\n${finalAnswer}` : cardsMd.trim();
  }
  if (!finalAnswer && yieldState?.yieldRequested) {
    const doneTools = cleanTrace.filter(x => x.k === 'tool').map(x => `${x.name}${x.error ? '(失败)' : ''}`);
    if (doneTools.length) {
      finalAnswer = `> *[收到插话，已暂停当前步骤；此前已完成 ${doneTools.length} 次工具调用：${doneTools.slice(-6).join('、')}]*`;
    }
  }

  const { changedFiles, artifacts, relatedFiles, diffs } = diffTracker.finalize();
  const finalUsage = buildTurnUsage(false);
  return {
    answer: finalAnswer,
    aiExchanges,
    status: turnStatus,
    interrupted: turnStatus === 'interrupted',
    interruption: interruptionInfo,
    yielded: Boolean(yieldState?.yieldRequested),
    trace: cleanTrace,
    replyMs: Date.now() - startedAt,
    changedFiles,
    artifacts,
    relatedFiles,
    diffs,
    taskCard: latestTaskCard,
    usage: finalUsage,
    contextCheckpoint: latestContextCheckpoint,
    runCheckpoint: latestRunCheckpoint
  };
}
