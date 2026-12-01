// User-initiated clipboard operations. Only app-managed files are written; no network/OCR service.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';

const MiB = 1024 * 1024, MAX_FILE = 12 * MiB, MAX_TOTAL = 24 * MiB, MAX_FILES = 8, MAX_TEXT = 256 * 1024;
const imageType = {png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',bmp:'image/bmp'};
const ext = n => path.extname(n).slice(1).toLowerCase();
const mime = (n,t) => imageType[ext(n)] || (/^image\/(png|jpeg|gif|webp|bmp)$/.test(t) ? t : /^(md|markdown)$/.test(ext(n)) ? 'text/markdown' : ext(n)==='txt' ? 'text/plain' : 'application/octet-stream');
const escaped = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function safeName(n) {
  const value=path.win32.basename(String(n||'附件')).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim().slice(0,120).replace(/[. ]+$/,'')||'附件';
  return /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value) ? '_'+value : value;
}
function checkedText(v) { if(typeof v!=='string' || v.length>MAX_TEXT) throw Error('文本超过 256K 字符或格式不正确'); return v; }
function parts(list) {
  if(!Array.isArray(list)||list.length>MAX_FILES) throw Error('一次最多 8 个附件');
  let total=0; return list.map(x=>{
    if(!x || !(x.data instanceof Uint8Array || x.data instanceof ArrayBuffer)) throw Error('附件数据不可用，请重新粘贴');
    if(x.data.byteLength>MAX_FILE||(total+=x.data.byteLength)>MAX_TOTAL) throw Error('每个文件限 12 MiB，合计限 24 MiB');
    const name=safeName(x.name); return {name,type:mime(name,x.type),data:Buffer.from(x.data)};
  });
}
function readPicked(paths) {
  if(paths.length>MAX_FILES) throw Error('一次最多 8 个文件');
  let total=0;return paths.map(p=>{
    if(typeof p!=='string'||!path.isAbsolute(p)||/^(?:\\\\|\/\/)/.test(p))throw Error('请选择本机磁盘上的普通文件');
    const st=fs.statSync(p);if(!st.isFile()||st.size>MAX_FILE||(total+=st.size)>MAX_TOTAL)throw Error('请选择普通文件；每个限 12 MiB，合计限 24 MiB');
    const name=safeName(p);return {name,type:mime(name,''),data:fs.readFileSync(p)};
  });
}
// A single Windows clipboard transaction is needed for a real Explorer FileDrop *and* text/bitmap.
// Static scripts only. Content and selected filenames arrive as UTF-8 JSON on stdin, never as code.
const psPrelude = "$ErrorActionPreference='Stop';[Console]::InputEncoding=[Text.UTF8Encoding]::new($false);[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);$j=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd());\n";
const psRead = `Add-Type -AssemblyName System.Windows.Forms
$files=@([Windows.Forms.Clipboard]::GetFileDropList() | Select-Object -First 9)
[Console]::Write((ConvertTo-Json -Compress -InputObject $files))`;
const psWrite = `Add-Type -AssemblyName System.Windows.Forms;Add-Type -AssemblyName System.Drawing
$d=[Windows.Forms.DataObject]::new();$files=[Collections.Specialized.StringCollection]::new()
$effect=$null
foreach($f in $j.paths){[void]$files.Add([string]$f)}
if($files.Count){$d.SetFileDropList($files);$effect=[IO.MemoryStream]::new([byte[]](1,0,0,0));$d.SetData('Preferred DropEffect',$false,$effect)}
if($j.text){$d.SetText([string]$j.text,[Windows.Forms.TextDataFormat]::UnicodeText)}
if($j.html){$d.SetData([Windows.Forms.DataFormats]::Html,[string]$j.html)}
$bmp=$null;$im=$null;$mem=$null
try { if($j.png){$mem=[IO.MemoryStream]::new([Convert]::FromBase64String([string]$j.png));$im=[Drawing.Image]::FromStream($mem);$bmp=[Drawing.Bitmap]::new($im);$d.SetImage($bmp);$mem.Position=0;$d.SetData('PNG',$false,$mem)};[Windows.Forms.Clipboard]::SetDataObject($d,$true,6,60) } finally {if($bmp){$bmp.Dispose()};if($im){$im.Dispose()};if($mem){$mem.Dispose()};if($effect){$effect.Dispose()}}`;
const psOCR = `Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime];$null=[Windows.Storage.Streams.IRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime];$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime];$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {$_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetGenericArguments().Length -eq 1 -and $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'} | Select-Object -First 1
function AwaitOp($op,$type){$t=$asTask.MakeGenericMethod($type).Invoke($null,@($op));$t.Wait();$t.Result}
$engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages();if(!$engine){throw 'No local OCR language installed'}
$file=AwaitOp ([Windows.Storage.StorageFile]::GetFileFromPathAsync([string]$j.path)) ([Windows.Storage.StorageFile]);$stream=AwaitOp ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream]);$bitmap=$null
try {$decoder=AwaitOp ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder]);$bitmap=AwaitOp ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,[Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied)) ([Windows.Graphics.Imaging.SoftwareBitmap]);$res=AwaitOp ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult]);[Console]::Write((($res.Lines | ForEach-Object {$_.Text}) -join [Environment]::NewLine))} finally {if($bitmap){$bitmap.Dispose()};$stream.Dispose()}`;
function windows(script, payload, message, timeout=12000) {
  if(process.platform!=='win32') return Promise.reject(Error(message));
  return new Promise((resolve,reject)=>{
    const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    const p=spawn(exe,['-NoLogo','-NoProfile','-NonInteractive','-STA','-Command',psPrelude+script],{windowsHide:true,stdio:['pipe','pipe','pipe']});
    let out=[],n=0;const timer=setTimeout(()=>{p.kill();reject(Error(message+'（超时）'));},timeout);
    p.stdout.on('data',b=>{n+=b.length;if(n>2*MiB){p.kill();reject(Error('输出过大'));}else out.push(b);});p.stderr.resume();p.stdin.on('error',()=>{});
    p.on('error',()=>{clearTimeout(timer);reject(Error(message));});p.on('close',code=>{clearTimeout(timer);if(code===0)resolve(Buffer.concat(out).toString('utf8'));else reject(Error(message));});
    p.stdin.end(JSON.stringify(payload),'utf8');
  });
}
function cfHtml(fragment){
  const a='<html><body><!--StartFragment-->',b='<!--EndFragment--></body></html>';
  const h=(s,e,f,g)=>`Version:1.0\r\nStartHTML:${s}\r\nEndHTML:${e}\r\nStartFragment:${f}\r\nEndFragment:${g}\r\n`;
  const z='0000000000', start=Buffer.byteLength(h(z,z,z,z)), first=start+Buffer.byteLength(a),last=first+Buffer.byteLength(fragment),end=last+Buffer.byteLength(b);
  return h(...[start,end,first,last].map(n=>String(n).padStart(10,'0')))+a+fragment+b;
}
export function makeRichClipboard({dir,temp,clipboard,nativeImage}) {
  const assets=path.join(dir,'prompt-files'),scratch=path.join(temp,'OpenCode-floatball-clipboard');
  fs.mkdirSync(assets,{recursive:true});fs.mkdirSync(scratch,{recursive:true});
  // Only our time-limited conversion exports. Saved prompts never expire.
  try{for(const e of fs.readdirSync(scratch,{withFileTypes:true})){if(!e.isDirectory()||!/^export-[A-Za-z0-9]{6}$/.test(e.name))continue;const d=path.join(scratch,e.name);if(Date.now()-fs.statSync(d).mtimeMs>7*864e5)fs.rmSync(d,{recursive:true,force:true});}}catch{}
  const knownText=new Map();
  function pngSource(bytes){
    if(!(bytes instanceof Uint8Array || bytes instanceof ArrayBuffer)||bytes.byteLength>MAX_FILE)throw Error('PNG 图片超过大小限制');
    const b=Buffer.from(bytes);if(b.length<24 || !b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('不是有效的 PNG 图片');
    const width=b.readUInt32BE(16),height=b.readUInt32BE(20);if(!width||!height||width>16384||height>16384||width*height>16e6)throw Error('图片尺寸过大');
    const im=nativeImage.createFromBuffer(b);if(im.isEmpty())throw Error('图片无法解码');return im;
  }
  const bitmapKey=im=>{const s=im.getSize();return createHash('sha256').update(`${s.width}x${s.height}:`).update(im.toBitmap()).digest('hex');};
  const idOk=id=>/^rich_[0-9a-f-]{36}$/.test(id);
  function refs(id,list){if(!idOk(id)||!Array.isArray(list))return [];return list.slice(0,MAX_FILES).filter(x=>x && typeof x.name==='string'&&safeName(x.name)===x.name&&Number.isSafeInteger(x.size)&&x.size>=0&&x.size<=MAX_FILE).map(x=>({name:x.name,size:x.size,type:mime(x.name,x.type)}));}
  function store(id,list){
    const ps=parts(list);if(!ps.length)return [];if(!idOk(id))throw Error('无效的提示词编号');const dest=path.join(assets,id);fs.mkdirSync(dest);
    try{const occupied=new Set();return ps.map(p=>{let n=p.name;for(let i=2;occupied.has(n.toLowerCase());i++)n=path.basename(p.name,path.extname(p.name)).slice(0,92)+' ('+i+')'+path.extname(p.name);occupied.add(n.toLowerCase());fs.writeFileSync(path.join(dest,n),p.data,{flag:'wx'});return {name:n,size:p.data.length,type:p.type};});}catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e;}
  }
  function remove(id,list){if(!idOk(id))return;const dest=path.join(assets,id);for(const p of refs(id,list)){try{fs.unlinkSync(path.join(dest,p.name));}catch{}}try{fs.rmdirSync(dest);}catch{}}
  async function input(){
    const text=checkedText(clipboard.readText()||'');const image=clipboard.readImage();let list=[];
    if(process.platform==='win32'){
      let diskPaths=[];try{diskPaths=JSON.parse(await windows(psRead,{},'无法读取剪贴板文件列表'));}catch(e){if(!text&&image.isEmpty())throw e;}
      if(Array.isArray(diskPaths)&&diskPaths.length)list=readPicked(diskPaths);
    }
    if(!image.isEmpty()&&!list.some(p=>p.type.startsWith('image/'))){const size=image.getSize();if(size.width*size.height>16e6)throw Error('剪贴板图片尺寸过大');list.push({name:'剪贴板图片.png',type:'image/png',data:image.toPNG()});}
    return {text,parts:parts(list)};
  }
  async function write(text,entries){
    checkedText(text);if(!entries.length){if(!text)throw Error('没有可复制的内容');clipboard.writeText(text);return;}
    let first=null;let html='<div style="white-space:pre-wrap">'+escaped(text)+'</div>';let budget=0;
    for(const e of entries){if(!fs.statSync(e.path).isFile())throw Error('保存的附件已丢失：'+e.name);
      if(e.type.startsWith('image/')&&fs.statSync(e.path).size<=MAX_FILE){const im=nativeImage.createFromPath(e.path);if(!im.isEmpty()&&im.getSize().width*im.getSize().height<=16e6){if(!first)first=im;const preview=im.getSize().width>1024?im.resize({width:1024}):im;const b=preview.toPNG();if((budget+=b.length)<=4*MiB){html+='<p><img alt="'+escaped(e.name)+'" src="data:image/png;base64,'+b.toString('base64')+'"></p>';continue;}}}html+='<p>'+escaped(e.name)+'</p>';}
    if(process.platform!=='win32')throw Error('复制原文件需要 Windows 系统剪贴板');
    await windows(psWrite,{paths:entries.map(e=>e.path),text,html:cfHtml(html),png:first?first.toPNG().toString('base64'):''},'未能写入系统剪贴板，请重试');
  }
  async function copyPrompt(p){const files=refs(p.id,p.parts).map(x=>({...x,path:path.join(assets,p.id,x.name)}));await write(p.text||'',files);}
  // Explorer consumes CF_HDROP; image editors consume Bitmap/PNG. Neither receives a path as UnicodeText.
  async function copyExport(name, bytes, image) {
    if(process.platform!=='win32')throw Error('复制文件或图片需要 Windows 系统剪贴板');
    const dest=fs.mkdtempSync(path.join(scratch,'export-')), file=path.join(dest,name);
    try {
      fs.writeFileSync(file,bytes,{flag:'wx'});
      await windows(psWrite,{paths:[file],text:'',html:'',png:image?bytes.toString('base64'):''},name+' 未能复制到剪贴板，请重试');
    } catch(e) { try{fs.unlinkSync(file);}catch{} try{fs.rmdirSync(dest);}catch{} throw e; }
  }
  async function copyResult(v){
    const text=checkedText(v.text??'');if(v.target==='text'){if(!text.trim())throw Error('没有可复制的文字');clipboard.writeText(text);return;}
    if(v.target==='md'){if(!text.trim())throw Error('没有可写入 Markdown 的文字');await copyExport('转换结果.md',Buffer.from(text,'utf8'),false);return;}
    if(v.target!=='image')throw Error('未知目标格式');
    const im=pngSource(v.data);
    await copyExport('转换结果.png',Buffer.from(v.data),true);
    if(text){try{knownText.set(bitmapKey(im),text);while(knownText.size>12)knownText.delete(knownText.keys().next().value);}catch{ /* Clipboard write has already succeeded. */ }}
  }
  async function imageText(data){const im=pngSource(data);const exact=knownText.get(bitmapKey(im));if(exact!==undefined)return exact;
    const s=im.getSize(),scale=Math.min(1,3000/Math.max(s.width,s.height)),ocrImage=scale<1?im.resize({width:Math.max(1,Math.round(s.width*scale)),height:Math.max(1,Math.round(s.height*scale))}):im;
    const f=path.join(scratch,randomUUID()+'.png');fs.writeFileSync(f,ocrImage.toPNG(),{flag:'wx'});try{const t=await windows(psOCR,{path:f},'本机 OCR 不可用，请确认 Windows 已安装对应语言的文字识别功能',30000);if(!t.trim())throw Error('图片中没有识别到文字');return checkedText(t);}finally{try{fs.unlinkSync(f);}catch{}}}
  return {newId:()=> 'rich_'+randomUUID(),readPicked,input,refs,store,remove,copyPrompt,copyResult,imageText,checkedText,pngSource};
}
