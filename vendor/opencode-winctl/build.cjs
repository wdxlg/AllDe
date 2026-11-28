#!/usr/bin/env node
// hark-winctl: 用 Windows 自带的 .NET Framework 4.x csc.exe 编译 opencode-winctl.exe（不需要安装 SDK）。
// 用法：node vendor/opencode-winctl/build.cjs [--out <exe>]
// 默认输出到 vendor/opencode-winctl/bin/opencode-winctl.exe（预编译产物随源码保存，构建脚本只复制不编译）。
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const here = __dirname;
const argOut = process.argv.indexOf('--out');
const out = argOut > 0 ? path.resolve(process.argv[argOut + 1]) : path.join(here, 'bin', 'opencode-winctl.exe');
if (process.platform !== 'win32') { console.error('[winctl] 只能在 Windows 上编译'); process.exit(2); }
const win = process.env.SystemRoot || 'C:\\Windows';
const fw = path.join(win, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
const csc = path.join(fw, 'csc.exe');
const wpf = path.join(fw, 'WPF');
const winmd = path.join(win, 'System32', 'WinMetadata');
const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
const facadeDirs = ['v4.8.1', 'v4.8', 'v4.7.2', 'v4.7.1', 'v4.7', 'v4.6.2', 'v4.6.1', 'v4.6', 'v4.5.2', 'v4.5']
  .map(v => path.join(pf86, 'Reference Assemblies', 'Microsoft', 'Framework', '.NETFramework', v, 'Facades'));
const facades = facadeDirs.find(d => fs.existsSync(path.join(d, 'System.Runtime.dll')));
for (const need of [csc, path.join(wpf, 'UIAutomationClient.dll'), path.join(winmd, 'Windows.Media.winmd')])
  if (!fs.existsSync(need)) { console.error('[winctl] 缺少 ' + need); process.exit(2); }
if (!facades) { console.error('[winctl] 缺少 .NET Framework 引用程序集 Facades（System.Runtime.dll）；安装 .NET Framework 4.x Developer Pack 或 Build Tools'); process.exit(2); }
const src = fs.readdirSync(path.join(here, 'src')).filter(f => f.endsWith('.cs')).sort().map(f => path.join(here, 'src', f));
const refs = [
  'System.dll', 'System.Core.dll', 'Microsoft.CSharp.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll', 'System.Web.Extensions.dll',
  path.join(wpf, 'UIAutomationClient.dll'), path.join(wpf, 'UIAutomationTypes.dll'), path.join(wpf, 'WindowsBase.dll'),
  path.join(fw, 'System.Runtime.WindowsRuntime.dll'), path.join(facades, 'System.Runtime.dll'), path.join(facades, 'System.Threading.Tasks.dll'),
  ...['Windows.Foundation', 'Windows.Media', 'Windows.Graphics', 'Windows.Storage', 'Windows.Globalization'].map(n => path.join(winmd, n + '.winmd'))
];
fs.mkdirSync(path.dirname(out), { recursive: true });
const tmp = out + '.tmp.exe';
const args = ['-nologo', '-target:winexe', '-platform:anycpu', '-optimize+', '-codepage:65001', '-nowarn:1701,1702', '-out:' + tmp, ...refs.map(r => '-r:' + r), ...src];
const r = cp.spawnSync(csc, args, { encoding: 'buffer', windowsHide: true });
const text = Buffer.concat([r.stdout || Buffer.alloc(0), r.stderr || Buffer.alloc(0)]);
let msg;
try { msg = new TextDecoder('gbk').decode(text); } catch { msg = text.toString('utf8'); }
msg = msg.split(/\r?\n/).filter(l => l.trim() && !/CS1701|CS1702|warning CS0436/.test(l)).join('\n');
if (msg.trim()) console.log(msg);
if (r.status !== 0 || !fs.existsSync(tmp)) { try { fs.rmSync(tmp, { force: true }); } catch {} console.error('[winctl] 编译失败（exit ' + r.status + '）'); process.exit(1); }
fs.renameSync(tmp, out);
const crypto = require('crypto');
const sha = crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex');
console.log('[winctl] 编译成功 ' + out + ' ' + fs.statSync(out).size + ' 字节 sha256=' + sha);
