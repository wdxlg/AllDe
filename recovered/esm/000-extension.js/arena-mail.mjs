import * as vscode from 'vscode';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promises as fs } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const actions = new Set([
  'mailboxes', 'mail_search', 'mail_read', 'mail_wait', 'mail_attachment',
  'totp', 'twofa_accounts',
  'verification_status', 'verification_wait'
]);
export const isInboxAction = action => actions.has(action);

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function computeLocalTotp(rawText, nowMs = Date.now()) {
  let digits = 6, period = 30, algorithm = 'SHA1';
  let secret = String(rawText ?? '').trim();
  if (!secret) throw Error('请提供 2FA 密钥（Base32 或 otpauth:// 链接）');
  if (/^otpauth:\/\//i.test(secret)) {
    const q = secret.indexOf('?');
    if (q < 0) throw Error('otpauth 链接里缺少 secret 参数');
    let found = '';
    for (const part of secret.slice(q + 1).split('&')) {
      const eq = part.indexOf('=');
      if (eq <= 0) continue;
      const name = part.slice(0, eq).toLowerCase();
      const value = decodeURIComponent(part.slice(eq + 1).replace(/\+/g, ' '));
      if (name === 'secret') found = value;
      else if (name === 'digits') {
        const n = Number(value);
        if (Number.isInteger(n) && n >= 6 && n <= 8) digits = n;
      } else if (name === 'period') {
        const n = Number(value);
        if (Number.isInteger(n) && n >= 10 && n <= 300) period = n;
      } else if (name === 'algorithm') {
        const a = value.trim().toUpperCase().replace(/-/g, '');
        if (a === 'SHA1' || a === 'SHA256' || a === 'SHA512') algorithm = a;
        else throw Error('不支持的 TOTP 算法：' + value);
      }
    }
    if (!found.trim()) throw Error('otpauth 链接里缺少 secret 参数');
    secret = found;
  }
  let clean = '';
  for (const ch of secret) {
    if (ch === ' ' || ch === '-' || ch === '=' || ch === '\t' || ch === '\r' || ch === '\n') continue;
    const c = ch.toUpperCase();
    if (!BASE32_ALPHABET.includes(c)) throw Error('2FA 密钥只能包含字母 A–Z 和数字 2–7');
    clean += c;
  }
  if (clean.length < 16) throw Error('2FA 密钥长度不足（至少 16 位 Base32 字符）');
  const key = Buffer.alloc(Math.floor(clean.length * 5 / 8));
  let buffer = 0, bits = 0, index = 0;
  for (const c of clean) {
    buffer = (buffer << 5) | BASE32_ALPHABET.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      if (index < key.length) key[index++] = (buffer >> bits) & 0xff;
    }
  }
  if (key.length < 10) throw Error('2FA 密钥长度无效');
  const hmacAlg = algorithm === 'SHA256' ? 'sha256' : algorithm === 'SHA512' ? 'sha512' : 'sha1';
  const codeAt = counter => {
    const msg = Buffer.alloc(8);
    let c = BigInt(counter);
    for (let i = 7; i >= 0; i--) {
      msg[i] = Number(c & 0xffn);
      c >>= 8n;
    }
    const hash = createHmac(hmacAlg, key).update(msg).digest();
    const offset = hash[hash.length - 1] & 0x0f;
    const binary = ((hash[offset] & 0x7f) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
    return String(binary % (10 ** digits)).padStart(digits, '0');
  };
  const formatCode = code => (code.length === 6 || code.length === 7)
    ? code.slice(0, 3) + ' ' + code.slice(3)
    : code.length === 8 ? code.slice(0, 4) + ' ' + code.slice(4) : code;
  const nowSec = Math.floor(nowMs / 1000);
  const counter = Math.floor(nowSec / period);
  const remainingSeconds = period - (nowSec % period);
  const code = codeAt(counter);
  const nextCode = codeAt(counter + 1);
  return {
    code,
    formatted: formatCode(code),
    nextCode,
    recommendedCode: remainingSeconds <= 2 ? nextCode : code,
    remainingSeconds,
    period,
    digits,
    algorithm,
    source: 'secret',
    issuedAtUtc: new Date(nowMs).toISOString()
  };
}

// Store opaque per-conversation handles so mail_read / mail_attachment work reliably even if mailbox is omitted or aliased.
const handles = new Map();
const mailboxScopes = new Map();

function inboxScope(scope) {
  const effective = scope || 'default';
  const key = typeof effective === 'string' ? effective : JSON.stringify(effective);
  const nonce = mailboxScopes.get(key) ?? randomUUID();
  mailboxScopes.delete(key);
  if (mailboxScopes.size >= 256) mailboxScopes.delete(mailboxScopes.keys().next().value);
  mailboxScopes.set(key, nonce);
  return nonce;
}

function remember(scope, kind, parent, value, mailbox) {
  if (!value || typeof value !== 'string') throw Error('后台缺少有效引用');
  if (value.startsWith(kind + '-') && handles.has(value)) return value;
  const now = Date.now();
  for (const [k, v] of handles) if (v.until <= now) handles.delete(k);
  for (const [k, v] of handles) {
    if (v.scope === scope && v.kind === kind && v.value === value && (!parent || v.parent === parent)) {
      v.until = now + 1800000;
      if (mailbox) v.mailbox = mailbox;
      return k;
    }
  }
  while (handles.size >= 2048) handles.delete(handles.keys().next().value);
  const key = kind + '-' + randomUUID();
  handles.set(key, { scope, kind, parent, mailbox: mailbox || parent, value, until: now + 1800000 });
  return key;
}

function restore(scope, kind, parent, key) {
  if (!key || typeof key !== 'string') throw Error(kind === 'file' ? '请提供附件标识 attachment' : '请提供邮件标识 entry');
  const h = handles.get(key);
  if (h && h.scope === scope && h.kind === kind && h.until > Date.now()) {
    if (kind === 'file' && parent && h.parent && h.parent !== parent) {
      throw Error('该附件不属于所选邮件，请重新读取邮件详情');
    }
    return { value: h.value, mailbox: h.mailbox || parent };
  }
  if (/^[a-f0-9]{64}$/i.test(key)) return { value: key.toLowerCase(), mailbox: parent };
  throw Error('引用已过期或不属于当前对话，请重新执行 mail_search');
}

function check(signal) {
  signal?.throwIfAborted();
  if (vscode.workspace.isTrusted === false || vscode.env.remoteName) throw Error('需要受信任的本机环境');
}

function timestamp(raw) {
  if (raw == null || raw === '') return undefined;
  const s = String(raw).trim();
  if (/^\d{10,13}$/.test(s)) {
    const n = Number(s);
    return new Date(s.length === 10 ? n * 1000 : n).toISOString();
  }
  const parsed = Date.parse(s);
  if (!Number.isFinite(parsed)) throw Error('时间格式无效，请使用 ISO 8601 格式（如 2026-12-20T01:30:00Z）');
  return new Date(parsed).toISOString();
}

const ALLOWED_ATTACHMENT_EXT = /^\.(?:png|jpg|jpeg|gif|webp|pdf|txt|csv|json|md|html|htm|xml|log|zip|docx|xlsx)$/i;

async function resolveAttachmentDir() {
  const folder = vscode.workspace.workspaceFolders?.find(f => f.uri?.scheme === 'file');
  if (folder?.uri?.fsPath) return folder.uri.fsPath;
  const fallback = join(tmpdir(), 'allde-mail-attachments');
  await fs.mkdir(fallback, { recursive: true });
  return fallback;
}

async function saveAttachment(data, signal) {
  check(signal);
  const ext = String(data?.extension ?? '').toLowerCase();
  if (!ALLOWED_ATTACHMENT_EXT.test(ext) || !Number.isSafeInteger(data?.size) || data.size < 1 || data.size > 8388608 || typeof data.content !== 'string') {
    throw Error('附件类型或大小超出允许范围（最大 8 MiB）');
  }
  const buffer = Buffer.from(data.content, 'base64');
  if (buffer.length !== data.size) throw Error('附件数据不完整');
  const root = await resolveAttachmentDir();
  const safeBase = String(data.name ?? '')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9\u4e00-\u9fa5._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  const filename = (safeBase ? `mail-${safeBase}-${randomUUID().slice(0, 8)}` : `mail-${randomUUID()}`) + ext;
  const targetPath = join(root, filename);
  let file;
  try {
    file = await fs.open(targetPath, 'wx', 0o600);
    await file.writeFile(buffer, { signal });
    await file.close();
    check(signal);
    return {
      path: targetPath,
      name: data.name || filename,
      bytes: buffer.length,
      sha256: createHash('sha256').update(buffer).digest('hex')
    };
  } catch {
    if (file) {
      await file.close().catch(() => {});
      await fs.unlink(targetPath).catch(() => {});
    }
    throw Error('保存附件失败或操作已取消');
  }
}

const observations = new Map();
async function verification(a, scope, request, signal) {
  if (!a.instance) throw Error('请指定实例 ID 或唯一名称（instance）');
  const wait = a.action === 'verification_wait';
  let identity, instance;
  const observed = {
    offline: '实例未运行',
    idle: '当前无进行中的自动登录/验证任务',
    not_ready: '实例尚未就绪',
    stale: '运行快照不可用',
    unsupported: '实例为纯浏览器外壳模式，未运行自动登录流程',
    unavailable: '实例状态暂时不可用',
    uncorrelated: '无法关联当前登录流程标识',
    paused: '登录流程已暂停',
    failed: '登录验证失败',
    cancelled: '登录验证已取消',
    unknown: '后台未报告活动验证流程'
  };
  for (;;) {
    const r = await request('/verification_status', { instance: instance ?? a.instance });
    if (!r?.instance || (instance && instance !== r.instance)) return { state: 'instance_changed', confirmed: false };
    instance = r.instance;
    if (r.state === 'browser_active') {
      return {
        instance,
        state: 'browser_active',
        ready: !!r.ready,
        uiOnly: !!r.uiOnly,
        lastCheckOk: r.lastCheckOk ?? null,
        lastCheckUtc: r.lastCheckUtc ?? null,
        confirmed: r.lastCheckOk === true,
        reason: '实例已作为浏览器窗口就绪，可直接通过 visible_browser 操作或使用 totp / mail_search 获取验证码'
      };
    }
    const key = JSON.stringify([scope, r.instance]);
    const previous = observations.get(key);
    if (wait && !identity && previous?.pending && previous.until > Date.now()) identity = previous.run;
    if (identity && r.run && identity !== r.run) {
      observations.delete(key);
      return { instance, state: 'flow_changed', confirmed: false };
    }
    if (Object.hasOwn(observed, r.state)) {
      const transient = ['stale', 'unavailable', 'not_ready'].includes(r.state);
      if (!transient) observations.delete(key);
      if (wait && (transient || (r.state === 'idle' && !identity))) {
        await sleep(2000, undefined, { signal });
        continue;
      }
      return { instance, state: r.state, confirmed: false, reason: observed[r.state] };
    }
    if (typeof r.run !== 'string' || !r.run || !['running', 'pending', 'complete'].includes(r.state)) {
      observations.delete(key);
      return { instance, state: 'uncorrelated', confirmed: false, reason: observed.uncorrelated };
    }
    identity = r.run;
    if (r.state === 'complete') {
      observations.delete(key);
      return { instance: r.instance, state: 'confirmed', confirmed: true };
    }
    if (!previous && observations.size >= 256) observations.delete(observations.keys().next().value);
    const pending = r.state === 'pending' || (previous?.run === identity && previous.until > Date.now() && previous.pending === true);
    observations.set(key, { run: identity, pending, until: Date.now() + 120000 });
    if (!wait) return { instance: r.instance, state: r.state, confirmed: false };
    await sleep(2000, undefined, { signal });
  }
}

export async function inboxAction(a, parent, scope, callOrFactory) {
  const waiting = a.action.endsWith('_wait');
  const deadline = AbortSignal.timeout(waiting ? 1000 * Math.max(1, Math.min(120, a.timeout_seconds ?? 45)) : 30000);
  const signal = parent ? AbortSignal.any([parent, deadline]) : deadline;
  let resolvedCall = null;
  const getCall = async () => {
    if (!resolvedCall) resolvedCall = typeof callOrFactory === 'function' && callOrFactory.isLazyBackend ? await callOrFactory(signal) : callOrFactory;
    return resolvedCall;
  };
  const request = async (route, body) => {
    check(signal);
    const call = await getCall();
    const payload = route.startsWith('/mail') ? { ...body, conversationGrant: inboxScope(scope) } : body;
    const r = await call(route, payload, signal);
    check(signal);
    return r;
  };
  try {
    if (a.action === 'totp') {
      check(signal);
      if (a.secret?.trim() && !a.account?.trim() && !a.email?.trim() && !a.instance?.trim()) {
        try {
          return await request('/totp', { secret: a.secret.trim() });
        } catch (err) {
          if (signal.aborted) throw err;
          return computeLocalTotp(a.secret);
        }
      }
      return await request('/totp', {
        secret: a.secret?.trim(),
        account: a.account?.trim(),
        email: a.email?.trim(),
        instance: a.instance?.trim()
      });
    }
    if (a.action === 'twofa_accounts') {
      return await request('/twofa_accounts', { query: a.query?.trim(), limit: a.limit, offset: a.offset });
    }
    if (a.action.startsWith('verification_')) return await verification(a, scope, request, signal);
    if (a.action === 'mailboxes') {
      return await request('/mailboxes', {
        query: a.query?.trim(),
        limit: a.limit,
        offset: a.offset,
        verify: a.verify,
        includeBlacklisted: a.includeBlacklisted
      });
    }

    const rawMailbox = a.mailbox?.trim();
    const rawInstance = a.instance?.trim();

    if (a.action === 'mail_read' || a.action === 'mail_attachment') {
      const restored = restore(scope, 'message', rawMailbox, a.entry);
      const effectiveMailbox = rawMailbox || restored.mailbox;
      if (a.action === 'mail_attachment') {
        const fileHandle = restore(scope, 'file', a.entry, a.attachment);
        const data = await request('/mail_attachment', {
          mailbox: effectiveMailbox,
          instance: rawInstance,
          entry: restored.value,
          attachment: fileHandle.value,
          folder: a.folder
        });
        return await saveAttachment(data, signal);
      }
      const mail = await request('/mail_read', {
        mailbox: effectiveMailbox,
        instance: rawInstance,
        entry: restored.value,
        offset: a.offset,
        folder: a.folder
      });
      const outMailbox = mail.address || mail.mailbox || effectiveMailbox;
      return {
        ...mail,
        mailbox: outMailbox,
        entry: a.entry,
        attachments: (mail.attachments || []).map(f => ({
          ...f,
          attachment: remember(scope, 'file', a.entry, f.attachment, outMailbox)
        }))
      };
    }

    if (!['mail_search', 'mail_wait'].includes(a.action)) throw Error('不支持的邮件动作：' + a.action);
    if (!rawMailbox && !rawInstance) throw Error('请提供 mailbox（邮箱地址或 mailboxes 返回的标识）或 instance（实例 ID/名称）');

    const explicitSince = timestamp(a.since);
    const until = timestamp(a.until);
    if (explicitSince && until && explicitSince >= until) throw Error('起始时间 since 必须早于结束时间 until');

    const mapSearchItems = (r) => {
      const box = r.address || r.mailbox || rawMailbox || rawInstance;
      return {
        ...r,
        mailbox: box,
        items: r.items.map(m => ({
          ...m,
          entry: remember(scope, 'message', box, m.entry, m.address || m.mailbox || box)
        }))
      };
    };

    if (!waiting) {
      const r = await request('/mail_search', {
        mailbox: rawMailbox,
        instance: rawInstance,
        folder: a.folder,
        sender: a.sender?.trim(),
        subject: a.subject?.trim(),
        query: a.query?.trim(),
        since: explicitSince,
        until,
        limit: a.limit,
        offset: a.offset
      });
      if (!Array.isArray(r?.items)) throw Error('邮箱服务没有返回邮件列表');
      return { ...mapSearchItems(r), state: 'results' };
    }

    const waitStartedAt = Date.now();
    const recentGraceFloor = waitStartedAt - 90000;
    let baselineEntries = null;

    for (;;) {
      const r = await request('/mail_search', {
        mailbox: rawMailbox,
        instance: rawInstance,
        folder: a.folder,
        sender: a.sender?.trim(),
        subject: a.subject?.trim(),
        query: a.query?.trim(),
        since: explicitSince,
        until,
        limit: a.limit ?? 20,
        offset: 0
      });
      if (!Array.isArray(r?.items)) throw Error('邮箱服务没有返回邮件列表');

      if (explicitSince) {
        if (r.items.length > 0) return { ...mapSearchItems(r), state: 'received' };
      } else if (baselineEntries === null) {
        if (!a.only_new) {
          const fresh = r.items.filter(m => {
            const t = m.received ? Date.parse(m.received) : NaN;
            return Number.isFinite(t) && t >= recentGraceFloor;
          });
          if (fresh.length > 0) {
            return { ...mapSearchItems({ ...r, total: fresh.length, items: fresh }), state: 'received' };
          }
        }
        baselineEntries = new Set(r.items.map(m => m.entry));
      } else {
        const arrivals = r.items.filter(m => !baselineEntries.has(m.entry));
        if (arrivals.length > 0) {
          return { ...mapSearchItems({ ...r, total: arrivals.length, items: arrivals }), state: 'received' };
        }
      }

      if (until && Date.parse(until) <= Date.now()) {
        return { state: 'timeout', items: [], since: explicitSince ?? new Date(waitStartedAt).toISOString() };
      }
      await sleep(3000, undefined, { signal });
    }
  } catch (e) {
    if (parent?.aborted) throw Error('当前任务已取消');
    if (waiting && deadline.aborted) return { state: 'timeout', confirmed: false, items: [] };
    throw e;
  }
}
