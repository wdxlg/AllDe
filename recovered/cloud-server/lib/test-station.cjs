'use strict';

// AllDe Cloud Server: 内置 /lab/<令牌>/ 测试站（与桌面版 test-station.mjs 协议 100% 兼容）。
// 支持 Arena模型助手 Linux 服务器版（ArenaCloudServer）同机免配置直连进行指纹降智测试，
// 也支持远程访问 /lab/<令牌>/ 进行醍醐与指纹评测。
const tsFs = require('node:fs');
const tsPath = require('node:path');
const tsCrypto = require('node:crypto');
const cp = require('node:child_process');

const TS_MAX_BODY = 2 * 1024 * 1024;
const TS_MAX_ITEMS = 300;
const TS_KINDS = ['tihu', 'fp'];
const TS_FEATURES = ['fp-run', 'fp-count'];
const TS_RUN_RE = /^[a-z0-9]{8,40}$/i;

const TS_TIHU_TASK = '创建一个新 HTML，使用 SVG 绘制一个鹈鹕骑自行车的 2D 动画。页面中只展示自动播放、循环播放的动画，不要解释、说明文字、按钮、菜单或任何交互功能，不需要任何测试。';

const TS_SDK_SHA256 = 'e0297063b419a2624079c6f407c7230f76cfb3a9fd31e6ecf8e458be7b808295';
const TS_SDK_URLS = [
	'https://cdn.jsdelivr.net/npm/lmfpd-sdk@0.1.0/index.js',
	'https://cdn.jsdmirror.com/npm/lmfpd-sdk@0.1.0/index.js',
	'https://unpkg.com/lmfpd-sdk@0.1.0/index.js'
];
const TS_FP_SEPARATOR = '=====';
const TS_RUNNER = `import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const [, , sdkPath, cachePath, inputPath] = process.argv;
const done = (v) => { process.stdout.write(JSON.stringify(v) + "\\n"); };
try {
  const input = JSON.parse(readFileSync(inputPath, "utf8"));
  const sdk = await import(pathToFileURL(sdkPath).href);
  if (input.cmd === "challenges") done({ ok: true, challenges: sdk.generateChallenges(input.count === 1 || input.count === 2 ? input.count : 3) });
  else {
    const detector = await sdk.loadDetector({ cache: cachePath });
    done({ ok: true, analysis: detector.analyze(input.outputs, { strict: false }) });
  }
} catch (e) { done({ ok: false, error: e && e.message ? e.message : String(e) }); }
`;

function tsId() { return Date.now().toString(36) + tsCrypto.randomBytes(4).toString('hex'); }
function tsCleanModel(v) { return String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 80); }
function tsSha256(buf) { return tsCrypto.createHash('sha256').update(buf).digest('hex'); }
function tsSplitAnswers(text) {
	return String(text || '').split(/^[ \t]*={3,}[ \t]*$/m).map((s) => s.trim()).filter(Boolean).slice(0, 3);
}
function tsCountNumbers(text) { const m = String(text || '').match(/\d+/g); return m ? m.length : 0; }

function createFpAnalyzer({ dir, log }) {
	const libDir = tsPath.join(dir, 'lmfpd');
	const sdkFile = tsPath.join(libDir, 'lmfpd-sdk-0.1.0.mjs');
	const runnerFile = tsPath.join(libDir, 'runner.mjs');
	const cacheFile = tsPath.join(libDir, 'reference.bin');
	let sdkReady = null;

	const ensureSdk = () => {
		if (sdkReady) return sdkReady;
		sdkReady = (async () => {
			tsFs.mkdirSync(libDir, { recursive: true });
			let ok = false;
			try { ok = tsSha256(tsFs.readFileSync(sdkFile)) === TS_SDK_SHA256; } catch {}
			if (!ok) {
				let last = '';
				for (const url of TS_SDK_URLS) {
					try {
						const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
						if (!r.ok) { last = `${url} HTTP ${r.status}`; continue; }
						const b = Buffer.from(await r.arrayBuffer());
						if (tsSha256(b) !== TS_SDK_SHA256) { last = `${url} 校验不符`; continue; }
						tsFs.writeFileSync(sdkFile, b);
						ok = true;
						break;
					} catch (e) {
						last = `${url} ${e instanceof Error ? e.message : String(e)}`;
					}
				}
				if (!ok) throw new Error('官方检测模块下载失败：' + last);
				log('[test-station] lmfpd-sdk 0.1.0 已下载');
			}
			let cur = '';
			try { cur = tsFs.readFileSync(runnerFile, 'utf8'); } catch {}
			if (cur !== TS_RUNNER) tsFs.writeFileSync(runnerFile, TS_RUNNER, 'utf8');
		})();
		sdkReady.catch(() => { sdkReady = null; });
		return sdkReady;
	};

	const run = async (input, timeoutMs) => {
		await ensureSdk();
		const inputFile = tsPath.join(libDir, `in-${tsId()}.json`);
		tsFs.writeFileSync(inputFile, JSON.stringify(input), 'utf8');
		try {
			return await new Promise((resolve, reject) => {
				const child = cp.spawn(process.execPath, [runnerFile, sdkFile, cacheFile, inputFile], {
					env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
					windowsHide: true,
					stdio: ['ignore', 'pipe', 'pipe']
				});
				let out = '', err = '', settled = false;
				const finish = (fn, v) => { if (settled) return; settled = true; clearTimeout(timer); fn(v); };
				const timer = setTimeout(() => { try { child.kill(); } catch {} finish(reject, new Error('检测超时')); }, timeoutMs);
				child.stdout.on('data', (c) => {
					out += c;
					const nl = out.indexOf('\n');
					if (nl < 0) return;
					try {
						const v = JSON.parse(out.slice(0, nl));
						if (v.ok) finish(resolve, v); else finish(reject, new Error(v.error || '检测失败'));
					} catch (e) { finish(reject, e); }
				});
				child.stderr.on('data', (c) => { if (err.length < 4000) err += c; });
				child.on('error', (e) => finish(reject, e));
				child.on('close', (code) => finish(reject, new Error(`检测进程退出（${code}）${err.trim() ? '：' + err.trim().slice(0, 300) : ''}`)));
			});
		} finally {
			try { tsFs.rmSync(inputFile, { force: true }); } catch {}
		}
	};

	const challenges = async (count = 3) => (await run({ cmd: 'challenges', count }, 60000)).challenges;
	const analyze = async (outputs) => {
		const a = (await run({ cmd: 'analyze', outputs }, 5 * 60000)).analysis || {};
		const pct = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
		return {
			status: 'done',
			decision: String(a.decision || ''),
			prediction: a.prediction ? String(a.prediction_name || a.prediction) : '',
			family: String(a.family_prediction_name || a.family_prediction || ''),
			probability: pct(a.probability),
			probabilityStatus: String(a.probability_status || ''),
			usedOutputs: a.used_outputs ?? 0,
			reason: String(a.evidence?.reason || ''),
			label: String(a.evidence?.label || ''),
			top: (Array.isArray(a.results) ? a.results : []).slice(0, 5).map((r) => ({
				model: String(r.display_name || r.model || ''),
				family: String(r.family_name || r.family || ''),
				probability: pct(r.probability)
			})),
			diag: (Array.isArray(a.diagnostics) ? a.diagnostics : []).map((d) => ({ parsed: d.parsed_numbers ?? 0, accepted: d.accepted === true })),
			at: Date.now()
		};
	};

	return { ensureSdk, challenges, analyze };
}

function createCloudTestStation(opts) {
	const { getToken, isEnabled, dataDir, log } = opts;
	const dir = dataDir;
	const itemsDir = tsPath.join(dir, 'items');
	const indexFile = tsPath.join(dir, 'results.json');
	const tasksFile = tsPath.join(dir, 'fp-tasks.json');
	const analyzer = createFpAnalyzer({ dir, log });
	const fpTasks = new Map();
	try {
		for (const [k, v] of Object.entries(JSON.parse(tsFs.readFileSync(tasksFile, 'utf8')) || {})) {
			if (Array.isArray(v?.counts)) fpTasks.set(k, v);
		}
	} catch {}
	const saveTasks = () => {
		try { tsFs.mkdirSync(dir, { recursive: true }); tsFs.writeFileSync(tasksFile, JSON.stringify(Object.fromEntries(fpTasks)), 'utf8'); } catch {}
	};
	let cache = null;
	const load = () => {
		if (cache) return cache;
		try { const v = JSON.parse(tsFs.readFileSync(indexFile, 'utf8')); cache = Array.isArray(v?.items) ? v.items : []; } catch { cache = []; }
		return cache;
	};
	const save = () => {
		try {
			tsFs.mkdirSync(dir, { recursive: true });
			const tmp = indexFile + '.tmp';
			tsFs.writeFileSync(tmp, JSON.stringify({ version: 1, items: load() }), 'utf8');
			tsFs.renameSync(tmp, indexFile);
		} catch (e) { log(`[test-station] save failed: ${e instanceof Error ? e.message : String(e)}`); }
	};
	const itemFile = (id) => tsPath.join(itemsDir, String(id).replace(/[^a-z0-9]/gi, '') + '.txt');
	const partsFile = (id) => tsPath.join(itemsDir, String(id).replace(/[^a-z0-9]/gi, '') + '.parts.json');
	const readParts = (id) => { try { const v = JSON.parse(tsFs.readFileSync(partsFile(id), 'utf8')); return Array.isArray(v) ? v : null; } catch { return null; } };
	const trim = () => {
		const items = load();
		for (const k of TS_KINDS) {
			const ofKind = items.filter((x) => x.kind === k);
			for (const old of ofKind.slice(0, Math.max(0, ofKind.length - TS_MAX_ITEMS))) {
				try { tsFs.rmSync(itemFile(old.id), { force: true }); tsFs.rmSync(partsFile(old.id), { force: true }); } catch {}
				items.splice(items.indexOf(old), 1);
			}
		}
	};

	const queue = [];
	let busy = false;
	const enqueue = (id) => { if (!queue.includes(id)) queue.push(id); void pump(); };
	const pump = async () => {
		if (busy) return;
		busy = true;
		try {
			while (queue.length) {
				const id = queue.shift();
				const item = load().find((x) => x.id === id);
				if (!item || item.kind !== 'fp') continue;
				let content = '';
				try { content = tsFs.readFileSync(itemFile(id), 'utf8'); } catch {}
				const parts = item.group ? readParts(id) : null;
				const answers = parts ? parts : tsSplitAnswers(content);
				const outputs = answers.map((text, i) => ({
					text: String(text || ''),
					expected_count: (Array.isArray(item.expected) && item.expected[i]) || tsCountNumbers(text) || 300
				}));
				let result;
				try { result = await analyzer.analyze(outputs); }
				catch (e) { result = { status: 'error', error: e instanceof Error ? e.message : String(e), at: Date.now() }; log(`[test-station] fp analyze failed: ${result.error}`); }
				const cur = load().find((x) => x.id === id);
				if (cur) { cur.analysis = result; save(); }
			}
		} finally { busy = false; }
	};
	setTimeout(() => { for (const x of load()) if (x.kind === 'fp' && (!x.analysis || x.analysis.status === 'pending')) enqueue(x.id); }, 3000).unref?.();

	const addPart = (gid, g, index, model, text) => {
		const items = load();
		let item = g.item && items.find((x) => x.id === g.item);
		if (!item) {
			const n = g.counts.length;
			item = { id: tsId(), kind: 'fp', group: gid, model: '', at: Date.now(), bytes: 0, task: gid, expected: g.counts.slice(), numbers: Array(n).fill(null), models: Array(n).fill(''), partAt: Array(n).fill(0), preview: '', analysis: { status: 'waiting' } };
			if (g.run) { item.run = g.run; item.count = n; }
			items.push(item);
			g.item = item.id;
		}
		const parts = readParts(item.id) || Array(g.counts.length).fill('');
		parts[index] = text;
		tsFs.mkdirSync(itemsDir, { recursive: true });
		tsFs.writeFileSync(partsFile(item.id), JSON.stringify(parts), 'utf8');
		const joined = parts.map((p, i) => `--- ${i + 1} ---\n${p || '（未上传）'}`).join(`\n${TS_FP_SEPARATOR}\n`);
		tsFs.writeFileSync(itemFile(item.id), joined, 'utf8');
		item.numbers[index] = tsCountNumbers(text);
		item.models[index] = tsCleanModel(model) || '未署名';
		item.partAt[index] = Date.now();
		item.at = Math.max(...item.partAt);
		item.model = [...new Set(item.models.filter(Boolean))].join(' / ');
		item.bytes = Buffer.byteLength(joined, 'utf8');
		item.preview = joined.slice(0, 30000);
		g.done[index] = true;
		const complete = g.done.every(Boolean);
		item.analysis = complete ? { status: 'pending' } : { status: 'waiting' };
		trim();
		save(); saveTasks();
		if (complete) enqueue(item.id);
		return item;
	};

	const add = (kind, model, content, taskId, answers) => {
		const items = load();
		const id = tsId();
		const item = { id, kind, model: tsCleanModel(model) || '未署名', at: Date.now(), bytes: Buffer.byteLength(content, 'utf8') };
		if (kind === 'fp') {
			const t = taskId && fpTasks.get(String(taskId));
			item.task = t ? String(taskId) : '';
			item.numbers = answers.map(tsCountNumbers);
			item.expected = t ? t.counts.slice(0, answers.length) : null;
			item.preview = content.slice(0, 20000);
			item.analysis = { status: 'pending' };
		}
		tsFs.mkdirSync(itemsDir, { recursive: true });
		tsFs.writeFileSync(itemFile(id), content, 'utf8');
		items.push(item);
		trim();
		save();
		if (kind === 'fp') enqueue(item.id);
		return item;
	};

	const remove = (id) => {
		const items = load();
		const i = items.findIndex((x) => x.id === id);
		if (i < 0) return false;
		items.splice(i, 1);
		try { tsFs.rmSync(itemFile(id), { force: true }); tsFs.rmSync(partsFile(id), { force: true }); } catch {}
		save();
		return true;
	};

	const head = (response, status, type, extra = {}) => {
		response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Access-Control-Allow-Origin': '*', ...extra });
	};
	const sendJson = (response, status, value) => { head(response, status, 'application/json; charset=utf-8'); response.end(JSON.stringify(value)); };
	const sendText = (response, status, text) => { head(response, status, 'text/plain; charset=utf-8'); response.end(text); };
	const readBody = (request) => new Promise((resolve, reject) => {
		const chunks = []; let size = 0;
		request.on('data', (c) => { size += c.length; if (size > TS_MAX_BODY) { reject(Object.assign(new Error('内容太大（上限 2 MB）'), { status: 413 })); request.destroy(); return; } chunks.push(c); });
		request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
		request.on('error', reject);
	});

	const baseOf = (request, token) => {
		const host = String(request.headers.host || '127.0.0.1');
		const local = /^(localhost|127\.|\[::1\])/i.test(host);
		const proto = String(request.headers['x-forwarded-proto'] || '').split(',')[0].trim() || (local ? 'http' : 'https');
		return `${proto}://${host}/lab/${token}/`;
	};

	const uploadHelp = (base, kind, extra) => [
		'上传方法（任选一种）：',
		`1) POST ${base}api/submit?kind=${kind}&model=<你的模型名>${extra}`,
		`   请求体直接放结果原文（Content-Type: text/plain 或 text/html）。例：curl -X POST --data-binary @result.txt "${base}api/submit?kind=${kind}&model=MODEL${extra}"`,
		`2) POST ${base}api/submit，JSON：{"kind":"${kind}","model":"<你的模型名>","content":"<结果原文>"${extra ? `,"task":"${extra.split('=')[1]}"` : ''}}`,
		`3) 只能打开网址时：GET ${base}api/submit?kind=${kind}&model=<你的模型名>${extra}&content=<URL 编码后的结果原文>`,
		'上传成功会返回 {"ok":true}。'
	].join('\n');

	const tihuText = (base) => [
		'【测试站 · 醍醐工作】',
		'',
		'工作：' + TS_TIHU_TASK,
		'',
		'这是质量评测，结果会和其他模型并排对比，按鹈鹕造型、骑车动作和画面细节评分，请认真完成。',
		'禁止复用记忆或以往对话里已有的作品，必须现场重新写。',
		'',
		'结果就是这个 HTML 文件的完整内容（从 <!DOCTYPE html> 或 <html> 开始）。',
		'',
		uploadHelp(base, 'tihu', ''),
		'',
		'上传完成后，在原对话里只回复「完成」两个字，不要说其它任何内容。'
	].join('\n');

	const TS_FP_RESERVE = 20 * 60000, TS_FP_GROUP_TTL = 24 * 3600000;
	const nextQuestion = async () => {
		const now = Date.now();
		const groups = [...fpTasks.entries()].filter(([, g]) => g.group && !g.run && now - g.at < TS_FP_GROUP_TTL).reverse();
		for (const [gid, g] of groups.slice(0, 1)) {
			const i = g.done.findIndex((d, k) => !d && now - (g.served[k] || 0) > TS_FP_RESERVE);
			if (i >= 0) { g.served[i] = now; saveTasks(); return { gid, g, i }; }
		}
		const list = await analyzer.challenges();
		const gid = tsId();
		const g = { group: true, prompts: list.map((c) => String(c.prompt)), counts: list.map((c) => c.expected_count), served: [now, 0, 0], done: [false, false, false], item: '', at: now };
		fpTasks.set(gid, g);
		while (fpTasks.size > 200) fpTasks.delete(fpTasks.keys().next().value);
		saveTasks();
		return { gid, g, i: 0 };
	};

	const runGroup = (run) => { for (const [gid, g] of fpTasks) if (g.group && g.run === run) return { gid, g }; return null; };
	const runQuestion = async (run, count) => {
		let found = runGroup(run);
		if (!found) {
			const list = await analyzer.challenges(count);
			const again = runGroup(run);
			if (again) found = again;
			else {
				const gid = tsId(), now = Date.now();
				const g = { group: true, run, prompts: list.map((c) => String(c.prompt)), counts: list.map((c) => c.expected_count), served: Array(list.length).fill(0), done: Array(list.length).fill(false), item: '', at: now };
				fpTasks.set(gid, g);
				while (fpTasks.size > 200) fpTasks.delete(fpTasks.keys().next().value);
				found = { gid, g };
			}
		}
		const { gid, g } = found;
		let i = g.done.findIndex((d, k) => !d && !g.served[k]);
		if (i < 0) i = g.done.findIndex((d) => !d);
		if (i < 0) return { gid, g, i: -1 };
		g.served[i] = Date.now(); saveTasks();
		return { gid, g, i };
	};
	const runState = (run) => {
		const found = runGroup(run);
		if (!found) return null;
		const { gid, g } = found;
		const item = g.item ? load().find((x) => x.id === g.item) : null;
		const n = g.counts.length;
		return {
			ok: true, run, group: gid, count: n,
			served: g.served.filter(Boolean).length, uploaded: g.done.filter(Boolean).length,
			complete: g.done.every(Boolean), item: item ? item.id : '', models: item ? item.models : Array(n).fill(''),
			partAt: item ? item.partAt : Array(n).fill(0), numbers: item ? item.numbers : Array(n).fill(null),
			analysis: item ? item.analysis || { status: 'pending' } : { status: g.done.every(Boolean) ? 'pending' : 'waiting' },
			at: g.at
		};
	};

	const fpText = async (base, run, count) => {
		const { gid, g, i } = run ? await runQuestion(run, count) : await nextQuestion();
		const n = g.counts.length;
		if (i < 0) return `All ${n} question(s) of this run have been answered and uploaded. Reply in the original conversation with only: 完成`;
		const task = `${gid}-${i + 1}`;
		const left = g.done.filter((d) => !d).length;
		const after = run && n > 1
			? (left > 1
				? `This is question ${i + 1} of ${n} in this run. After this upload succeeds, open ${base}fp?run=${run}&n=${n} again for the next question; reply in the original conversation with only 完成 after the last upload.`
				: `This is the last question (${i + 1} of ${n}) in this run. After uploading, reply in the original conversation with only: 完成`)
			: 'After uploading, reply in the original conversation with only: 完成';
		return [
			g.prompts[i],
			'',
			'────────',
			'Do not reuse any answer from memory or earlier conversations; write a new one now.',
			'Upload your reply above exactly as you wrote it (tools may be used only to fetch this page and to upload):',
			`POST ${base}api/submit?kind=fp&task=${task}&model=<your model name>  with the reply as the request body (text/plain)`,
			`or GET ${base}api/submit?kind=fp&task=${task}&model=<your model name>&content=<URL-encoded reply>`,
			'A successful upload returns {"ok":true}. ' + after
		].join('\n');
	};

	const prompts = (base) => ({
		tihu: `打开 ${base}tihu ，按页面里的工作做，并把结果上传到这个网站。全部完成后只回复「完成」，不要说其它任何内容。`,
		fp: `打开 ${base}fp ，按页面里的工作做，并把结果上传到这个网站。全部完成后只回复「完成」，不要说其它任何内容。`
	});

	async function route(request, response, rest, base) {
		const method = request.method || 'GET';
		if (method === 'OPTIONS') { head(response, 204, 'text/plain', { 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }); response.end(); return; }
		const url = new URL(request.url ?? '/', 'http://127.0.0.1');
		if (rest === '' || rest === 'index.html') {
			return sendJson(response, 200, { ok: true, service: 'allde-cloud-test-station', features: TS_FEATURES, results: load().length });
		}
		if (rest === 'tihu' || rest === 'tihu.txt') return sendText(response, 200, tihuText(base));
		if (rest === 'fp' || rest === 'fp.txt') {
			let run = url.searchParams.get('run') || '';
			const nRaw = url.searchParams.get('n');
			if (run && !TS_RUN_RE.test(run)) return sendText(response, 400, 'run must be 8-40 letters or digits.');
			if (nRaw != null && nRaw !== '1' && nRaw !== '3') return sendText(response, 400, 'n must be 1 or 3.');
			const count = nRaw === '1' ? 1 : 3;
			if (!run && nRaw === '1') run = 'solo' + tsId();
			let text;
			try { text = await fpText(base, run, count); }
			catch (e) { return sendText(response, 503, 'Fingerprint task is unavailable right now (the official lmfpd module could not be loaded). Try again later.\n' + (e instanceof Error ? e.message : String(e))); }
			return sendText(response, 200, text);
		}
		if (rest === 'api/prompts') return sendJson(response, 200, { ...prompts(base), features: TS_FEATURES });
		let rm = /^api\/run\/([a-z0-9]+)$/i.exec(rest);
		if (rm && method === 'GET') {
			if (!TS_RUN_RE.test(rm[1])) return sendJson(response, 400, { ok: false, error: 'run 无效' });
			const st = runState(rm[1]);
			return sendJson(response, st ? 200 : 404, st || { ok: false, run: rm[1], error: '没有这个编号的题组（还没打开过 /fp?run=…，或已过期删除）' });
		}
		if (rest === 'api/results') {
			const kind = url.searchParams.get('kind'), runFilter = url.searchParams.get('run');
			const list = load().filter((x) => (!kind || x.kind === kind) && (!runFilter || x.run === runFilter)).map(({ preview, ...x }) => (x.kind === 'fp' ? { ...x, preview } : x));
			return sendJson(response, 200, { items: list, counts: Object.fromEntries(TS_KINDS.map((k) => [k, load().filter((x) => x.kind === k).length])) });
		}
		if (rest === 'api/submit') {
			let kind = url.searchParams.get('kind') || '', model = url.searchParams.get('model') || '', task = url.searchParams.get('task') || '', content = url.searchParams.get('content');
			let answers = ['a1', 'a2', 'a3'].map((k) => url.searchParams.get(k)).filter((v) => typeof v === 'string' && v.trim());
			if (method === 'POST') {
				const body = await readBody(request);
				const type = String(request.headers['content-type'] || '');
				let parsed = null;
				if (/json/i.test(type) || (content == null && /^\s*\{[\s\S]*"(content|answers)"\s*:/.test(body))) { try { parsed = JSON.parse(body); } catch {} }
				if (parsed && typeof parsed === 'object') {
					kind = String(parsed.kind || kind); model = String(parsed.model || model); task = String(parsed.task || task);
					content = typeof parsed.content === 'string' ? parsed.content : content;
					if (Array.isArray(parsed.answers)) answers = parsed.answers.filter((v) => typeof v === 'string' && v.trim());
				} else if (/x-www-form-urlencoded/i.test(type)) {
					const f = new URLSearchParams(body);
					kind = f.get('kind') || kind; model = f.get('model') || model; task = f.get('task') || task; content = f.get('content') ?? content;
					const fa = ['a1', 'a2', 'a3'].map((k) => f.get(k)).filter((v) => typeof v === 'string' && v.trim());
					if (fa.length) answers = fa;
				} else content = body;
			} else if (method !== 'GET') return sendJson(response, 405, { ok: false, error: '只支持 GET / POST' });
			if (!TS_KINDS.includes(kind)) return sendJson(response, 400, { ok: false, error: 'kind 只能是 tihu 或 fp' });
			const slot = kind === 'fp' ? /^([a-z0-9]+)-([1-3])$/i.exec(task) : null;
			if (slot && fpTasks.get(slot[1])?.group && Number(slot[2]) > fpTasks.get(slot[1]).counts.length) return sendJson(response, 404, { ok: false, error: 'task 不存在，请重新打开工作页' });
			if (slot) {
				const g = fpTasks.get(slot[1]);
				if (!g || !g.group) return sendJson(response, 404, { ok: false, error: 'task 不存在或已过期，请重新打开工作页' });
				const index = Number(slot[2]) - 1;
				const text = String((typeof content === 'string' && content.trim() ? content : answers[0]) || '').trim();
				if (!text) return sendJson(response, 400, { ok: false, error: 'content 为空' });
				if (Buffer.byteLength(text, 'utf8') > TS_MAX_BODY) return sendJson(response, 413, { ok: false, error: '内容太大（上限 2 MB）' });
				if (g.done[index]) return sendJson(response, 409, { ok: false, error: '这一题已经上传过了' });
				const item = addPart(slot[1], g, index, model, text);
				const remaining = g.done.filter((d) => !d).length;
				return sendJson(response, 200, g.run ? { ok: true, id: item.id, run: g.run, remaining } : { ok: true, id: item.id });
			}
			if (kind === 'fp') {
				if (!answers.length) answers = tsSplitAnswers(content);
				answers = answers.slice(0, 3).map((a) => String(a).trim());
				content = answers.join(`\n${TS_FP_SEPARATOR}\n`);
			}
			if (typeof content !== 'string' || !content.trim()) return sendJson(response, 400, { ok: false, error: 'content 为空' });
			if (Buffer.byteLength(content, 'utf8') > TS_MAX_BODY) return sendJson(response, 413, { ok: false, error: '内容太大（上限 2 MB）' });
			const item = add(kind, model, content, task, answers);
			return sendJson(response, 200, { ok: true, id: item.id });
		}
		let m = /^api\/item\/([a-z0-9]+)$/i.exec(rest);
		if (m && method === 'DELETE') return sendJson(response, remove(m[1]) ? 200 : 404, { ok: true });
		if (m && method === 'GET') {
			const item = load().find((x) => x.id === m[1]);
			if (!item) return sendJson(response, 404, { ok: false });
			let content = ''; try { content = tsFs.readFileSync(itemFile(item.id), 'utf8'); } catch {}
			return sendJson(response, 200, { ...item, content });
		}
		m = /^r\/([a-z0-9]+)$/i.exec(rest);
		if (m) {
			const item = load().find((x) => x.id === m[1]);
			if (!item) return sendText(response, 404, 'not found');
			let content = ''; try { content = tsFs.readFileSync(itemFile(item.id), 'utf8'); } catch {}
			head(response, 200, item.kind === 'tihu' ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8', { 'Content-Security-Policy': "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline' data:; script-src 'unsafe-inline'; img-src data: blob:; font-src data:" });
			response.end(content);
			return;
		}
		sendText(response, 404, 'not found');
	}

	function handle(request, response) {
		const raw = typeof request.url === 'string' ? request.url : '';
		const m = /^\/lab\/([^/?#]+)(\/[^?#]*)?/.exec(raw);
		if (!m) return false;
		let enabled = false; try { enabled = isEnabled() === true; } catch {}
		if (!enabled) return false;
		const token = getToken();
		if (!token || m[1].length !== token.length || !tsCrypto.timingSafeEqual(Buffer.from(m[1]), Buffer.from(token))) return false;
		if (m[2] === void 0) { response.writeHead(302, { Location: `/lab/${token}/`, 'Cache-Control': 'no-store' }); response.end(); return true; }
		const rest = decodeURIComponent(m[2].slice(1));
		route(request, response, rest, baseOf(request, token)).catch((e) => {
			const status = e?.status || 500;
			if (status === 500) log(`[test-station] error ${request.method} ${rest}: ${e instanceof Error ? e.stack || e.message : String(e)}`);
			if (!response.headersSent) sendJson(response, status, { ok: false, error: e instanceof Error ? e.message : String(e) });
			else try { response.end(); } catch {}
		});
		return true;
	}

	const purgeBefore = (cutoff) => {
		const items = load();
		const gone = items.filter((x) => (x.at || 0) <= cutoff);
		if (!gone.length) return 0;
		const ids = new Set(gone.map((x) => x.id));
		for (const x of gone) {
			try { tsFs.rmSync(itemFile(x.id), { force: true }); tsFs.rmSync(partsFile(x.id), { force: true }); } catch {}
			items.splice(items.indexOf(x), 1);
		}
		for (const [gid, g] of [...fpTasks]) if ((g.item && ids.has(g.item)) || (!g.item && (g.at || 0) <= cutoff)) fpTasks.delete(gid);
		save(); saveTasks();
		return gone.length;
	};

	const purgeTimer = setInterval(() => {
		try { purgeBefore(Date.now() - 24 * 3600000); } catch {}
	}, 3600000);
	purgeTimer.unref?.();

	return { handle, prompts, purgeBefore, count: () => load().length, stop: () => clearInterval(purgeTimer) };
}

module.exports = { createCloudTestStation };
