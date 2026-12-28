import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PLATFORM_DOMAINS = {
  'bilibili.com': 'bilibili',
  'b23.tv': 'bilibili',
  'douyin.com': 'douyin',
  'iesdouyin.com': 'douyin',
  'kuaishou.com': 'kuaishou',
  'xiaohongshu.com': 'xiaohongshu',
  'xhslink.com': 'xiaohongshu',
  'zhihu.com': 'zhihu',
  'weibo.com': 'weibo',
  'weibo.cn': 'weibo',
  'youtube.com': 'youtube',
  'youtu.be': 'youtube',
  'tiktok.com': 'tiktok',
  'bing.com': 'bing',
  'x.com': 'x',
  'twitter.com': 'x',
  'goofish.com': 'xianyu',
  'github.com': 'github',
};

const PLATFORM_DEFAULT_SITES = {
  bilibili: 'bilibili.com',
  douyin: 'douyin.com',
  kuaishou: 'kuaishou.com',
  xiaohongshu: 'xiaohongshu.com',
  zhihu: 'zhihu.com',
  weibo: 'weibo.com',
  youtube: 'youtube.com',
  tiktok: 'tiktok.com',
  bing: 'cn.bing.com',
  x: 'x.com',
  xianyu: 'goofish.com',
  github: 'github.com',
};

// Known non-empty, non-expired session/auth cookie names per platform.
// Cookie values are inspected only in memory and NEVER persisted.
const PLATFORM_AUTH_COOKIES = {
  bilibili: new Set(['sessdata', 'dedeuserid']),
  xiaohongshu: new Set(['web_session', 'customer-sso-sid']),
  douyin: new Set(['sessionid', 'sessionid_ss', 'sid_tt', 'uid_tt']),
  kuaishou: new Set(['passtoken', 'userid', 'kuaishou.server.web_st']),
  zhihu: new Set(['z_c0']),
  weibo: new Set(['sub', 'subp']),
  youtube: new Set(['sapisid', '__secure-3papisid', 'sid', 'login_info']),
  tiktok: new Set(['sessionid', 'sessionid_ss', 'sid_tt', 'uid_tt']),
  x: new Set(['auth_token', 'twid']),
  xianyu: new Set(['unb', 'cookie2', 'sgcookie']),
  github: new Set(['user_session', '__host-user_session_same_site']),
};

const GENERIC_AUTH_COOKIE_RE = /^(?:__secure-|__host-)?(?:auth[_-]?token|access[_-]?token|refresh[_-]?token|session[_-]?id|user[_-]?session|logged[_-]?in|remember[_-]?me|login[_-]?info|sso[_-]?token|passport[_-]?token|connect\.sid|phpsessid|jsessionid|sid|sessdata)$/i;

export function resolveLoginRegistryPath(env = process.env) {
  const override = String(env.INFO_COLLECTOR_HOME || '').trim();
  if (override) return path.join(path.resolve(override), 'config.json');
  const hub = String(env.ALLDE_DATA_ROOT || env.VSCODE_PORTABLE || '').trim();
  if (hub) return path.join(path.resolve(hub), 'info-collector', 'config.json');
  if (process.platform === 'win32') {
    const base = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'AllDe', 'Data', 'info-collector', 'config.json');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'AllDe', 'Data', 'info-collector', 'config.json');
  }
  const base = env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(base, 'allde', 'info-collector', 'config.json');
}

export function normalizeSiteHost(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  let host = '';
  try {
    const u = new URL(s.includes('://') ? s : `https://${s.replace(/^\.+/, '')}`);
    host = (u.hostname || '').trim().toLowerCase().replace(/\.+$/, '');
  } catch {
    host = s.replace(/^\.+/, '').split('/')[0].split(':')[0].trim().toLowerCase().replace(/\.+$/, '');
  }
  if (!host) return '';
  for (const prefix of ['www.', 'm.']) {
    if (host.startsWith(prefix) && host.split('.').length >= 3) {
      host = host.slice(prefix.length);
      break;
    }
  }
  return host;
}

export function inferTargetFromHost(rawHost) {
  const host = normalizeSiteHost(rawHost);
  if (!host) return '';
  for (const [domain, plat] of Object.entries(PLATFORM_DOMAINS)) {
    if (host === domain || host.endsWith('.' + domain)) return plat;
  }
  return host;
}

function hostMatchesDomain(host, domain) {
  if (!host || !domain) return false;
  return host === domain || host.endsWith('.' + domain) || domain.endsWith('.' + host);
}

function readConfigSafe(cfgPath) {
  try {
    if (!fs.existsSync(cfgPath)) return {};
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeConfigSafe(cfgPath, data) {
  try {
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    const content = JSON.stringify(data, null, 2) + '\n';
    const tmp = `${cfgPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, content, 'utf8');
    try {
      fs.renameSync(tmp, cfgPath);
    } catch {
      fs.writeFileSync(cfgPath, content, 'utf8');
      try { fs.unlinkSync(tmp); } catch {}
    }
    return true;
  } catch {
    return false;
  }
}

export function detectLoggedInTargetsFromCookies(cookies, visitedUrls = [], nowSec = Date.now() / 1000) {
  if (!Array.isArray(cookies) || !cookies.length) return [];
  const visitedHosts = new Set();
  for (const u of visitedUrls || []) {
    const h = normalizeSiteHost(u);
    if (h) visitedHosts.add(h);
  }
  const found = new Map();
  for (const c of cookies) {
    if (!c || typeof c !== 'object') continue;
    const name = String(c.name || '').trim();
    const val = String(c.value ?? '').trim();
    const domain = normalizeSiteHost(c.domain || c.url || '');
    if (!name || !val || !domain) continue;
    const exp = Number(c.expirationDate ?? c.expires ?? 0);
    if (Number.isFinite(exp) && exp > 0 && exp < nowSec) continue;

    const target = inferTargetFromHost(domain);
    if (!target) continue;
    const lowerName = name.toLowerCase();

    const platformCookies = PLATFORM_AUTH_COOKIES[target];
    if (platformCookies) {
      if (platformCookies.has(lowerName)) {
        if (!found.has(target)) {
          found.set(target, {
            target,
            site: PLATFORM_DEFAULT_SITES[target] || domain,
            reason: 'platform_cookie',
          });
        }
      }
      continue;
    }

    if (visitedHosts.size > 0 && GENERIC_AUTH_COOKIE_RE.test(lowerName)) {
      let matchedVisited = false;
      for (const vh of visitedHosts) {
        if (hostMatchesDomain(vh, domain)) {
          matchedVisited = true;
          break;
        }
      }
      if (matchedVisited && !found.has(target)) {
        found.set(target, {
          target,
          site: domain,
          reason: 'auth_cookie',
        });
      }
    }
  }
  return Array.from(found.values());
}

export function syncLoginStatesFromCookies({
  cookies,
  instanceName = '',
  instanceId = '',
  mode = 'instance',
  openInEditor = true,
  visitedUrls = [],
  detectedBy = 'visible_browser_cookie_sync',
  env = process.env,
} = {}) {
  if (mode === 'isolated') return [];
  const inst = String(instanceName || instanceId || '').trim();
  if (mode === 'instance' && !inst) return [];

  const detected = detectLoggedInTargetsFromCookies(cookies, visitedUrls);
  if (!detected.length) return [];

  const cfgPath = resolveLoginRegistryPath(env);
  const cfg = readConfigSafe(cfgPath);
  const states = cfg.login_states && typeof cfg.login_states === 'object' && !Array.isArray(cfg.login_states)
    ? { ...cfg.login_states }
    : {};

  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const updated = [];
  let dirty = false;

  for (const item of detected) {
    const existing = states[item.target] && typeof states[item.target] === 'object' ? states[item.target] : {};
    const sameBinding =
      (existing.tool || 'visible_browser') === 'visible_browser' &&
      existing.mode === mode &&
      (existing.instance || '') === (mode === 'instance' ? inst : '') &&
      (existing.instance_id || '') === (mode === 'instance' ? String(instanceId || '') : '');

    // Avoid excessive disk writes if already recorded as logged_in for the exact same binding within the last 60s
    if (sameBinding && existing.status === 'logged_in' && existing.updated_at) {
      const prevTs = Date.parse(existing.updated_at);
      if (Number.isFinite(prevTs) && Date.now() - prevTs < 60_000) {
        continue;
      }
    }

    const rec = {
      target: item.target,
      site: item.site || existing.site || item.target,
      tool: 'visible_browser',
      mode,
      open_in_editor: Boolean(openInEditor),
      status: 'logged_in',
      detected_by: detectedBy,
      updated_at: nowIso,
    };
    if (mode === 'instance' && inst) {
      rec.instance = inst;
      if (instanceId) rec.instance_id = String(instanceId);
    }
    if (sameBinding && existing.account) rec.account = existing.account;
    if (sameBinding && existing.note) rec.note = existing.note;

    states[item.target] = rec;
    updated.push(rec);
    dirty = true;
  }

  if (dirty) {
    cfg.login_states = states;
    writeConfigSafe(cfgPath, cfg);
  }
  return updated;
}

export function lookupSiteLoginState(url, env = process.env) {
  const host = normalizeSiteHost(url);
  if (!host) return null;
  const cfgPath = resolveLoginRegistryPath(env);
  const cfg = readConfigSafe(cfgPath);
  const states = cfg.login_states;
  if (!states || typeof states !== 'object' || Array.isArray(states)) return null;

  const candidates = [];
  const inferred = inferTargetFromHost(host);
  if (inferred) candidates.push(inferred);
  if (!candidates.includes(host)) candidates.push(host);
  const parts = host.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join('.');
    if (parent && !candidates.includes(parent)) candidates.push(parent);
  }
  for (const key of candidates) {
    const rec = states[key];
    if (rec && typeof rec === 'object') {
      return { ...rec, target: rec.target || key };
    }
  }
  return null;
}
