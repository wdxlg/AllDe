'use strict';

const cp = require('node:child_process');
const crypto = require('node:crypto');

const API_BASE = 'https://api.github.com';
const WORKFLOW_FILE = 'opencode-agent.yml';
const SECRET_KEY = 'opencode.cloud.github.token';

function execFileText(cmd, args, { cwd, timeout = 10000 } = {}) {
	return new Promise((resolve, reject) => {
		cp.execFile(cmd, args, { cwd, timeout, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
			if (err) reject(new Error(String(stderr || err.message || err).trim()));
			else resolve(String(stdout || '').trim());
		});
	});
}

function parseGitHubRepo(raw) {
	const s = String(raw || '').trim();
	if (!s) return null;
	if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s)) {
		const [owner, repoRaw] = s.split('/');
		const repo = repoRaw.replace(/\.git$/i, '');
		return { owner, repo, fullName: `${owner}/${repo}` };
	}
	let m = /^(?:[\w.-]+@)?github\.com:(?!\/)([^\s]+?)$/.exec(s);
	let pathname = m ? m[1] : '';
	if (!pathname) {
		try {
			const u = new URL(s);
			if (!/^(?:www\.)?github\.com$/i.test(u.hostname)) return null;
			pathname = u.pathname;
		} catch {
			return null;
		}
	}
	const parts = String(pathname).replace(/^\/+/, '').replace(/\/+$/, '').replace(/\.git$/i, '').split('/').filter(Boolean);
	if (parts.length < 2) return null;
	const owner = parts[0];
	const repo = parts[1];
	if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return null;
	return { owner, repo, fullName: `${owner}/${repo}` };
}

async function detectWorkspaceRepo(cwd) {
	if (!cwd) return null;
	try {
		const remotesRaw = await execFileText('git', ['remote'], { cwd, timeout: 4000 });
		const remotes = remotesRaw.split(/\s+/).filter(Boolean);
		const order = remotes.includes('origin') ? ['origin', ...remotes.filter((r) => r !== 'origin')] : remotes;
		for (const r of order) {
			const url = await execFileText('git', ['remote', 'get-url', r], { cwd, timeout: 4000 }).catch(() => '');
			const parsed = parseGitHubRepo(url);
			if (parsed) {
				let branch = '';
				try {
					branch = await execFileText('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd, timeout: 4000 });
					if (branch === 'HEAD') branch = '';
				} catch { }
				return { ...parsed, branch: branch || 'main', remote: r };
			}
		}
	} catch { }
	return null;
}

function newRunId() {
	const d = new Date();
	const p = (n) => String(n).padStart(2, '0');
	const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
	const rand = crypto.randomBytes(2).toString('hex');
	return `${stamp}-${rand}`;
}

function createGitHubCloudClient({ vscode, secrets, log = () => {} } = {}) {
	let cachedAuth = null;

	async function getStoredToken() {
		if (secrets && typeof secrets.get === 'function') {
			try {
				const v = await secrets.get(SECRET_KEY);
				if (v && v.trim()) return v.trim();
			} catch { }
		}
		return '';
	}

	async function saveToken(token) {
		const val = String(token || '').trim();
		if (secrets && typeof secrets.store === 'function') {
			if (val) await secrets.store(SECRET_KEY, val);
			else await secrets.delete(SECRET_KEY);
		}
		cachedAuth = null;
	}

	async function resolveToken({ interactive = false } = {}) {
		const saved = await getStoredToken();
		if (saved) return { token: saved, source: 'token' };

		if (vscode && vscode.authentication && typeof vscode.authentication.getSession === 'function') {
			const opts = interactive ? { createIfNone: true } : { silent: true };
			try {
				const sess = await vscode.authentication.getSession('github', ['repo', 'workflow', 'codespace'], opts);
				if (sess && sess.accessToken) return { token: sess.accessToken, source: 'vscode' };
			} catch {
				try {
					const sess = await vscode.authentication.getSession('github', ['repo', 'workflow'], opts);
					if (sess && sess.accessToken) return { token: sess.accessToken, source: 'vscode' };
				} catch { }
			}
		}

		try {
			const cliTok = await execFileText('gh', ['auth', 'token'], { timeout: 3000 });
			if (cliTok) return { token: cliTok, source: 'gh-cli' };
		} catch { }

		return { token: '', source: '' };
	}

	async function api(pathname, { method = 'GET', body, tokenOverride, interactive = false } = {}) {
		const auth = tokenOverride ? { token: tokenOverride, source: 'token' } : await resolveToken({ interactive });
		if (!auth.token) {
			const e = new Error('未登录 GitHub，请先点击「登录 GitHub」或填写 Personal Access Token');
			e.code = 'NO_AUTH';
			throw e;
		}
		const url = pathname.startsWith('http') ? pathname : `${API_BASE}${pathname}`;
		const res = await fetch(url, {
			method,
			headers: {
				Authorization: `Bearer ${auth.token}`,
				Accept: 'application/vnd.github+json',
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'OpenCode-Cloud',
				...(body ? { 'Content-Type': 'application/json' } : {})
			},
			body: body ? JSON.stringify(body) : undefined
		});
		const text = await res.text();
		const scopes = String(res.headers.get('x-oauth-scopes') || '');
		if (!res.ok) {
			let msg = text;
			try { msg = JSON.parse(text).message || text; } catch { }
			const e = new Error(`GitHub API ${res.status}: ${String(msg).slice(0, 260)}`);
			e.status = res.status;
			throw e;
		}
		let data = null;
		if (text) {
			try { data = JSON.parse(text); } catch { data = text; }
		}
		return { data, scopes, source: auth.source };
	}

	async function getStatus({ workspaceDir = '', repoOverride = '' } = {}) {
		const detected = await detectWorkspaceRepo(workspaceDir);
		const targetRepo = parseGitHubRepo(repoOverride) || detected;
		const auth = await resolveToken({ interactive: false });
		if (!auth.token) {
			return {
				authenticated: false,
				authSource: '',
				user: null,
				scopes: '',
				detectedRepo: detected,
				activeRepo: targetRepo ? targetRepo.fullName : '',
				activeBranch: detected ? detected.branch : 'main',
				codespaces: [],
				codespacesError: '',
				repos: [],
				runs: [],
				runsError: '',
				workflowMissing: false
			};
		}

		let user = null;
		let scopes = '';
		try {
			const u = await api('/user', { tokenOverride: auth.token });
			user = u.data ? { login: u.data.login, name: u.data.name || u.data.login } : null;
			scopes = u.scopes;
			cachedAuth = { user, source: auth.source, scopes };
		} catch (err) {
			return {
				authenticated: false,
				authSource: auth.source,
				authError: err.message,
				user: null,
				scopes: '',
				detectedRepo: detected,
				activeRepo: targetRepo ? targetRepo.fullName : '',
				activeBranch: detected ? detected.branch : 'main',
				codespaces: [],
				codespacesError: '',
				repos: [],
				runs: [],
				runsError: '',
				workflowMissing: false
			};
		}

		let codespaces = [];
		let codespacesError = '';
		try {
			const cs = await api('/user/codespaces?per_page=30', { tokenOverride: auth.token });
			const list = Array.isArray(cs.data?.codespaces) ? cs.data.codespaces : [];
			codespaces = list.map((c) => ({
				name: c.name,
				displayName: c.display_name || c.name,
				repo: c.repository?.full_name || '',
				branch: c.git_status?.ref || '',
				state: c.state || 'Unknown',
				machine: c.machine?.display_name || (c.machine?.cpus ? `${c.machine.cpus} 核` : ''),
				cpus: c.machine?.cpus || 0,
				webUrl: c.web_url || '',
				lastUsedAt: c.last_used_at || c.updated_at || ''
			}));
		} catch (err) {
			codespacesError = err.status === 403 || err.status === 401
				? '当前令牌缺少 codespace 权限（请使用带 codespace 权限的 Token 或重新登录 GitHub）'
				: err.message;
		}

		let repos = [];
		try {
			const rp = await api('/user/repos?sort=updated&per_page=25&affiliation=owner,collaborator', { tokenOverride: auth.token });
			if (Array.isArray(rp.data)) {
				repos = rp.data.map((r) => ({
					fullName: r.full_name,
					defaultBranch: r.default_branch || 'main',
					private: !!r.private
				}));
			}
		} catch { }

		let runs = [];
		let runsError = '';
		let workflowMissing = false;
		if (targetRepo) {
			try {
				const rn = await api(`/repos/${encodeURIComponent(targetRepo.owner)}/${encodeURIComponent(targetRepo.repo)}/actions/workflows/${encodeURIComponent(WORKFLOW_FILE)}/runs?per_page=12`, { tokenOverride: auth.token });
				const list = Array.isArray(rn.data?.workflow_runs) ? rn.data.workflow_runs : [];
				runs = list.map((r) => ({
					id: r.id,
					title: r.display_title || r.name || `#${r.run_number}`,
					status: r.status || '',
					conclusion: r.conclusion || '',
					branch: r.head_branch || '',
					htmlUrl: r.html_url || '',
					createdAt: r.created_at || '',
					updatedAt: r.updated_at || ''
				}));
			} catch (err) {
				if (err.status === 404) {
					workflowMissing = true;
					runsError = `仓库 ${targetRepo.fullName} 尚未安装 .github/workflows/${WORKFLOW_FILE}`;
				} else {
					runsError = err.message;
				}
			}
		}

		return {
			authenticated: true,
			authSource: auth.source,
			user,
			scopes,
			detectedRepo: detected,
			activeRepo: targetRepo ? targetRepo.fullName : (repos[0]?.fullName || ''),
			activeBranch: detected ? detected.branch : (repos[0]?.defaultBranch || 'main'),
			codespaces,
			codespacesError,
			repos,
			runs,
			runsError,
			workflowMissing
		};
	}

	async function createCodespace({ repo, branch = '', machine = '' } = {}) {
		const parsed = parseGitHubRepo(repo);
		if (!parsed) throw new Error('请选择或输入有效的 GitHub 仓库（owner/repo）');
		const body = {};
		if (branch && branch.trim()) body.ref = branch.trim();
		if (machine && machine.trim()) body.machine = machine.trim();
		log(`[github-cloud] creating codespace for ${parsed.fullName} (${body.ref || 'default'})`);
		const res = await api(`/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/codespaces`, {
			method: 'POST',
			body
		});
		return res.data;
	}

	async function startCodespace(name) {
		if (!name) throw new Error('缺少 Codespace 名称');
		const res = await api(`/user/codespaces/${encodeURIComponent(name)}/start`, { method: 'POST' });
		return res.data;
	}

	async function stopCodespace(name) {
		if (!name) throw new Error('缺少 Codespace 名称');
		const res = await api(`/user/codespaces/${encodeURIComponent(name)}/stop`, { method: 'POST' });
		return res.data;
	}

	async function deleteCodespace(name) {
		if (!name) throw new Error('缺少 Codespace 名称');
		await api(`/user/codespaces/${encodeURIComponent(name)}`, { method: 'DELETE' });
		return { ok: true };
	}

	async function dispatchAction({ repo, branch = 'main', task, model = '' } = {}) {
		const parsed = parseGitHubRepo(repo);
		if (!parsed) throw new Error('请输入有效的 GitHub 仓库（owner/repo）');
		const t = String(task || '').trim();
		if (!t) throw new Error('请输入要派发给云端代理的任务描述');
		const runId = newRunId();
		await api(`/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/actions/workflows/${encodeURIComponent(WORKFLOW_FILE)}/dispatches`, {
			method: 'POST',
			body: {
				ref: String(branch || 'main').trim() || 'main',
				inputs: {
					task: t,
					base: String(branch || 'main').trim() || 'main',
					model: String(model || '').trim(),
					run_id: runId,
					secret_name: 'OPENCODE_API_KEY'
				}
			}
		});
		return { ok: true, runId, repo: parsed.fullName };
	}

	async function cancelAction({ repo, runId } = {}) {
		const parsed = parseGitHubRepo(repo);
		if (!parsed || !runId) throw new Error('缺少仓库或运行 ID');
		await api(`/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/actions/runs/${encodeURIComponent(runId)}/cancel`, {
			method: 'POST'
		});
		return { ok: true };
	}

	async function signIn() {
		const auth = await resolveToken({ interactive: true });
		if (!auth.token) throw new Error('未完成 GitHub 登录');
		return auth;
	}

	return {
		parseGitHubRepo,
		detectWorkspaceRepo,
		saveToken,
		signIn,
		getStatus,
		createCodespace,
		startCodespace,
		stopCodespace,
		deleteCodespace,
		dispatchAction,
		cancelAction
	};
}

module.exports = {
	createGitHubCloudClient,
	parseGitHubRepo
};
