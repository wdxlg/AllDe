// AllDe: 写入时密钥脱敏 + 持久化原子写（写临时文件 → fsync → rename）。
// 无外部依赖，供项目记忆（project-memory）、交接卡、压缩交接（agent-handoff-hook）等所有写盘路径共用。
// - 只处理 AllDe 自己的持久记忆/交接/经验记录；不要拿它改用户源码文件或对话原文。
// - 替换结果形如 [REDACTED:<规则名>]，可重复执行（幂等），且不会跨越 JSON 字符串边界（值字符集排除引号与反斜杠）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const CJK_RE = /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/;

// 「看起来像随机串」才算凭据值，避免把「password: 至少8位」「secret=见文档」之类的说明误打码。
function looksLikeSecretValue(value) {
  const v = String(value || '');
  if (!v || v.startsWith('[REDACTED') || v.startsWith('${') || v.startsWith('<') || CJK_RE.test(v)) return false;
  if (/^(?:true|false|null|undefined|none|xxx+|\*+|\.+|<[^>]*>|example|changeme|your[_-].*|env:.*|process\.env.*)$/i.test(v)) return false;
  if (/^[A-Z][A-Z0-9_]*$/.test(v)) return false; // 引用环境变量名，如 ALLDE_MEMORY_EMBED_KEY
  const hasLetter = /[A-Za-z]/.test(v);
  const hasDigit = /\d/.test(v);
  if (v.length >= 8 && hasLetter && hasDigit) return true;
  return v.length >= 16 && /^[A-Za-z0-9+/=_.~-]+$/.test(v) && hasLetter;
}

/**
 * 规则表（非全局正则，可直接 .test()）。
 * keep: 保留前 keep 个捕获组原文，只替换其后的值；accept(m): 返回 false 时保留原文。
 */
export const SECRET_RULES = Object.freeze([
  { name: 'private_key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/ },
  { name: 'private_tag', re: /<private>[\s\S]*?<\/private>/i },
  { name: 'api_key', re: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'github_token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { name: 'slack_token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'google_api_key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'aws_key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'jwt_token', re: /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b/ },
  // scheme://user:password@host（postgres/mysql/mongodb/redis/amqp/https 等连接串），只替换密码段
  { name: 'url_credential', re: /\b([a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@"'`<>\\]+:)([^\s@/"'`<>\\]+)(?=@)/i, keep: 1, accept: m => !String(m[2]).startsWith('[REDACTED') },
  { name: 'bearer_token', re: /\b(Bearer\s+)([A-Za-z0-9._~+/-]{16,}=*)/, keep: 1 },
  // password=xxx / "api_key": "xxx" / client_secret: xxx 等赋值，只替换值
  { name: 'credential_assignment', re: /\b((?:[A-Za-z0-9]+[_-])?(?:password|passwd|pwd|passphrase|secret|client[_-]?secret|api[_-]?key|apikey|access[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|private[_-]?key)["']?\s*[:=]\s*["']?)([^\s"'`,;<>\\]{6,})/i, keep: 1, accept: m => looksLikeSecretValue(m[2]) },
  { name: 'ephemeral_tunnel', re: /\b[a-z0-9-]+\.(?:ngrok-free\.app|ngrok\.io|trycloudflare\.com)\b/i }
]);

const globalRe = re => new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
const GLOBAL_RULES = SECRET_RULES.map(rule => ({ ...rule, gre: globalRe(rule.re) }));

/** 脱敏并返回命中的规则名：{ text, hits: { [name]: count } }。 */
export function redactSecretsDetailed(input) {
  let text = typeof input === 'string' ? input : String(input ?? '');
  const hits = {};
  if (!text) return { text, hits };
  for (const rule of GLOBAL_RULES) {
    rule.gre.lastIndex = 0;
    text = text.replace(rule.gre, (...args) => {
      // 规则里没有命名捕获组，回调参数为 (match, p1..pn, offset, string)
      const m = args.slice(0, -2);
      if (rule.accept && !rule.accept(m)) return m[0];
      hits[rule.name] = (hits[rule.name] || 0) + 1;
      const kept = rule.keep ? m.slice(1, rule.keep + 1).join('') : '';
      return `${kept}[REDACTED:${rule.name}]`;
    });
  }
  return { text, hits };
}

/** 对一段文本做写入前脱敏。非字符串会先转成字符串。 */
export function redactSecrets(input) {
  return redactSecretsDetailed(input).text;
}

/** 递归脱敏对象/数组中的所有字符串（键名不动），返回新值。 */
export function redactSecretsDeep(value, seen = new WeakSet()) {
  if (typeof value === 'string') return redactSecrets(value);
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return value;
  seen.add(value);
  if (Array.isArray(value)) return value.map(v => redactSecretsDeep(v, seen));
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = redactSecretsDeep(v, seen);
  return out;
}

/** 返回文本中命中的规则名列表（用于体检扫描），已脱敏的占位符不算。 */
export function findSecretNames(input) {
  return Object.keys(redactSecretsDetailed(input).hits);
}

export function containsSecret(input) {
  return findSecretNames(input).length > 0;
}

// ---- 持久化写入 ---------------------------------------------------------------

function fsyncDir(dir) {
  // Windows 不能以只读方式打开目录做 fsync；NTFS 的 rename 元数据由日志保证。
  if (process.platform === 'win32') return;
  let fd;
  try { fd = fs.openSync(dir, 'r'); fs.fsyncSync(fd); } catch {} finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch {} } }
}

const REPLACE_FALLBACK_CODES = new Set(['EPERM', 'EACCES', 'EEXIST', 'EBUSY', 'ENOTEMPTY']);

/**
 * 用 tmp 文件替换 target。
 * Node 在 Windows 上 renameSync 本身就会覆盖已有文件（MoveFileEx + REPLACE_EXISTING）；
 * 目标被其他进程占用（杀毒/索引/编辑器未带共享删除打开）时会报 EPERM/EACCES/EBUSY。
 * 兜底：先把旧文件改名为同目录备份，再把新文件改名到位；第二步失败就把备份改回原名。
 * 全程不存在「目标文件被删掉、新文件还没到位」的窗口（崩溃时至多留下一个 .old 备份）。
 */
function replaceFile(tmp, target) {
  try {
    fs.renameSync(tmp, target);
    return;
  } catch (err) {
    if (!err || !REPLACE_FALLBACK_CODES.has(err.code)) throw err;
  }
  const backup = `${target}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.old`;
  try {
    fs.renameSync(target, backup);
  } catch (err) {
    if (err && err.code === 'ENOENT') { fs.renameSync(tmp, target); return; }
    throw err;
  }
  try {
    fs.renameSync(tmp, target);
  } catch (err) {
    try { fs.renameSync(backup, target); } catch {}
    throw err;
  }
  try { fs.rmSync(backup, { force: true }); } catch {}
}

/**
 * 原子持久写：同目录随机 tmp → 写入 → fsync → close → rename 覆盖（Windows 兜底见 replaceFile）→ fsync 目录。
 * options.redact=true 时写盘前先做密钥脱敏；options.mode 传给新文件（如 0o600）。
 */
export function writeFileDurable(filePath, content, options = {}) {
  const target = path.resolve(String(filePath));
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  let data = content;
  if (options.redact) data = redactSecrets(Buffer.isBuffer(data) ? data.toString('utf8') : String(data ?? ''));
  const tmp = path.join(dir, `.${path.basename(target)}.${process.pid}.${crypto.randomUUID().slice(0, 8)}.tmp`);
  let fd;
  try {
    fd = fs.openSync(tmp, 'w', options.mode);
    fs.writeFileSync(fd, data, Buffer.isBuffer(data) ? undefined : 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    replaceFile(tmp, target);
    fsyncDir(dir);
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch {} }
    if (fs.existsSync(tmp)) { try { fs.rmSync(tmp, { force: true }); } catch {} }
  }
}

export function writeJsonDurable(filePath, value, options = {}) {
  const space = options.space === undefined ? 2 : options.space;
  writeFileDurable(filePath, JSON.stringify(options.redact ? redactSecretsDeep(value) : value, null, space) + '\n', { ...options, redact: false });
}

/**
 * 追加写并 fsync（用于 NOTES/WORKLOG/EVENTS.jsonl/归档这类只追加的日志；追加本身不会截断已有内容，
 * 断电至多丢最后一次未落盘的追加）。options.redact=true 时先脱敏。
 */
export function appendFileDurable(filePath, content, options = {}) {
  const target = path.resolve(String(filePath));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const data = options.redact ? redactSecrets(String(content ?? '')) : content;
  const fd = fs.openSync(target, 'a', options.mode);
  try {
    fs.writeFileSync(fd, data, Buffer.isBuffer(data) ? undefined : 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}
