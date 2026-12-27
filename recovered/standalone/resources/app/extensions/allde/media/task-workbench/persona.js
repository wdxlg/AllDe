(() => {
'use strict';
// rules-ws-v2: 人设库页面——AllDe 默认（只读，可复制）+ 自己的人设；在各入口（Chat / Bridge / 协作成员）选择使用
const vscode=acquireVsCodeApi(),$=id=>document.getElementById(id),pending=new Map();let sequence=0,data,current='__default',dirty=false,isNew=false,editorMode='plain',stEditor=null,stLoadSeq=0;
const DEFAULT='__default';
function __ocArenaToast(el,msg,forceErr){
  const text=String(msg??"").trim();
  if(text)vscode.postMessage({type:"allde.notice",text,error:!!forceErr});
}
function notice(text,error=false){__ocArenaToast(null,text,error);}
function api(action,input={}){return new Promise((resolve,reject)=>{const id='persona_'+(++sequence);pending.set(id,{resolve,reject});vscode.postMessage({type:'action',id,action,input});});}
async function act(action,input={},button){if(button)button.disabled=true;try{const value=await api(action,input);notice('已保存');return value;}catch(error){notice(error.message,true);throw error;}finally{if(button)button.disabled=false;}}
function element(tag,text,className){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;}
const ICONS={add:'<path d="M8 3v10M3 8h10"/>',edit:'<path d="M10.5 2.5l3 3-8 8h-3v-3z"/><path d="M9 4l3 3"/>',folder:'<path d="M1.5 3.5h4.5l1.5 1.5h7v8h-13z"/><path d="M11 7.5v4M9 9.5h4"/>',refresh:'<path d="M13.5 2.5v3.5H10"/><path d="M13.2 6A5.5 5.5 0 1 0 13.5 9"/>',import:'<path d="M8 10.5V2M4.8 5.2L8 2l3.2 3.2"/><path d="M2.5 11v2.5h11V11"/>',export:'<path d="M8 2v8.5M4.8 7.5L8 10.7l3.2-3.2"/><path d="M2.5 11v2.5h11V11"/>',copy:'<rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M10.5 5.5v-3h-8v8h3"/>',trash:'<path d="M2.5 4h11M6 4V2.5h4V4M3.8 4l.7 9.5h7l.7-9.5M6.5 6.5v4.5M9.5 6.5v4.5"/>',star:'<path d="M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3 4.3 13.3l.8-4.1L2 6.3l4.2-.5z"/>',save:'<path d="M2.5 2.5h9l2 2v9h-11z"/><path d="M5 2.5V6h5V2.5M5 13.5V9.5h6v4"/>'};
function fillIcons(root=document){for(const node of root.querySelectorAll('[data-icon]')){if(node.querySelector(':scope > .rv-ic')||!ICONS[node.dataset.icon])continue;const span=document.createElement('span');span.className='rv-ic';span.setAttribute('aria-hidden','true');span.innerHTML='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">'+ICONS[node.dataset.icon]+'</svg>';node.prepend(span);}}
const NAMES={chat:'Chat',mcp:'外部 MCP',collab:'协作默认'};
function lib(){return data?.personaLibrary||[];}
function byId(id){return lib().find(x=>x.id===id);}
function usedBy(id){if(!id)return [];const sel=data?.personaSelection||{};return Object.keys(NAMES).filter(k=>(sel[k]||'')===id).map(k=>NAMES[k]);}
function list(){const box=$('persona-list');box.replaceChildren();const items=lib();
 if(!items.length&&!isNew){const empty=element('div','暂无人设（默认不注入；点击新建添加）','rv-empty');box.append(empty);return;}
 for(const item of items){const row=element('button',undefined,'rv-item');row.classList.toggle('selected',!isNew&&item.id===current);row.append(element('span',item.name,'rv-item-name'));const u=usedBy(item.id);if(u.length)row.append(element('span',u.join('、'),'rv-badge'));row.addEventListener('click',()=>{if(dirty){notice('先保存或放弃当前修改。',true);return;}load(item.id);});box.append(row);}
 if(isNew){const row=element('button',undefined,'rv-item selected');row.append(element('span',$('persona-name').value||'新人设','rv-item-name'),element('span','未保存','rv-badge rv-badge-muted'));box.append(row);}}
function usage(){const sel=data?.personaSelection||{};$('usage').textContent=Object.keys(NAMES).map(k=>NAMES[k]+'：'+(byId(sel[k])?.name||'无')).join('　');}
function editorEl(){return document.querySelector('.rv-editor');}
function syncModeUI(mode,ro){
  editorMode=mode==='st'?'st':'plain';
  const ed=editorEl();if(ed)ed.classList.toggle('st-mode-active',editorMode==='st');
  const seg=$('persona-mode-seg');
  if(seg){seg.hidden=Boolean(ro);for(const b of seg.querySelectorAll('button'))b.classList.toggle('active',b.dataset.mode===editorMode);}
  const panel=$('st-preset-panel');if(panel)panel.hidden=editorMode!=='st';
  const exp=$('export-persona');if(exp)exp.hidden=editorMode!=='st'||isNew||Boolean(ro);
}
function mountStEditor(rawJson,stConfig,userPrefix,userSuffix,name){
  const box=$('st-preset-panel');if(!box)return;
  box.removeAttribute('style');
  stEditor=window.AllDeStPresetEditor.createEditor(box,{
    rawJson,stConfig,userPrefix,userSuffix,name,
    onDirty:()=>{dirty=true;foot();if(isNew)list();},
    onUserWrapChange:(up,us)=>{if($('persona-user-prefix'))$('persona-user-prefix').value=up;if($('persona-user-suffix'))$('persona-user-suffix').value=us;}
  });
}
async function loadStPreset(item){
  const box=$('st-preset-panel');if(!box)return;
  const seq=++stLoadSeq;
  stEditor=null;
  box.replaceChildren(element('div','正在加载预设结构…','st-empty-state'));
  syncModeUI('st',false);
  try{
    const res=await api('getPersonaStPreset',{id:item.id});
    if(seq!==stLoadSeq)return;
    const raw=res?.rawJson||window.AllDeStPresetEditor.createDefaultPreset(item.text,item.name);
    mountStEditor(raw,res?.stConfig||item.stConfig,item.userPrefix||'',item.userSuffix||'',item.name);
  }catch(err){
    if(seq!==stLoadSeq)return;
    box.replaceChildren(element('div','加载预设失败：'+(err?.message||err),'st-empty-state'));
  }
}
function load(id){isNew=false;dirty=false;const item=(id&&byId(id))||lib()[0]||null;current=item?item.id:'';const ro=!item;$('persona-name').value=item?item.name:'';$('persona-text').value=item?item.text:'';$('persona-name').placeholder=ro?'暂无人设，点「新建」创建':'人设名称';$('persona-text').placeholder=ro?'默认不注入任何内置人设；新建自定义人设后可在各入口选用':'输入自定义人设提示词…';$('persona-name').readOnly=ro;$('persona-text').readOnly=ro;$('delete-persona').disabled=ro;if($('copy-persona'))$('copy-persona').disabled=ro;
 if($('persona-user-prefix')){$('persona-user-prefix').value=item?.userPrefix||'';$('persona-user-prefix').readOnly=ro;}
 if($('persona-user-suffix')){$('persona-user-suffix').value=item?.userSuffix||'';$('persona-user-suffix').readOnly=ro;}
 if($('persona-wrap-details'))$('persona-wrap-details').open=Boolean(item?.userPrefix||item?.userSuffix);
 const badges=$('persona-badges');badges.replaceChildren();if(item?.format==='sillytavern_card')badges.append(element('span','ST 角色卡','rv-badge'));if(item?.userPrefix)badges.append(element('span','前缀','rv-badge'));if(item?.userSuffix)badges.append(element('span','后缀','rv-badge'));const u=usedBy(current);if(u.length)badges.append(element('span','正在用于：'+u.join('、'),'rv-badge'));
 if(item?.format==='sillytavern_preset'){loadStPreset(item);}else{stLoadSeq++;stEditor=null;$('st-preset-panel')?.replaceChildren();syncModeUI('plain',ro);}
 list();foot();}
function startNew(name,text,opts={}){isNew=true;current='';dirty=true;stLoadSeq++;$('persona-name').readOnly=false;$('persona-text').readOnly=false;$('persona-name').value=name;$('persona-text').value=text;if($('persona-user-prefix')){$('persona-user-prefix').value=opts.userPrefix||'';$('persona-user-prefix').readOnly=false;}if($('persona-user-suffix')){$('persona-user-suffix').value=opts.userSuffix||'';$('persona-user-suffix').readOnly=false;}if($('persona-wrap-details'))$('persona-wrap-details').open=Boolean(opts.userPrefix||opts.userSuffix);$('delete-persona').disabled=true;$('persona-badges').replaceChildren();
 if(opts.stPayload){syncModeUI('st',false);mountStEditor(opts.stPayload.rawJson,opts.stPayload.stConfig,opts.stPayload.userPrefix,opts.stPayload.userSuffix,name);}
 else{stEditor=null;$('st-preset-panel')?.replaceChildren();syncModeUI('plain',false);}
 list();foot();$('persona-name').focus();}
function foot(){$('save').hidden=$('discard').hidden=!dirty;document.body.classList.toggle('rv-dirty',dirty);}
function uniqueName(base){let name=base,n=2;while(lib().some(x=>x.name===name))name=base+' '+(n++);return name;}
$('persona-mode-seg')?.addEventListener('click',(ev)=>{
  const btn=ev.target.closest('button[data-mode]');if(!btn)return;
  const target=btn.dataset.mode;if(target===editorMode)return;
  if(target==='st'){
    const raw=window.AllDeStPresetEditor.createDefaultPreset($('persona-text').value,$('persona-name').value.trim()||'自定义预设');
    syncModeUI('st',false);
    mountStEditor(raw,null,$('persona-user-prefix')?.value||'',$('persona-user-suffix')?.value||'',$('persona-name').value.trim());
    dirty=true;foot();
  }else{
    if(stEditor){const flat=stEditor.flattenToPlainText();if(flat)$('persona-text').value=flat;}
    stEditor=null;$('st-preset-panel')?.replaceChildren();
    syncModeUI('plain',false);
    dirty=true;foot();
  }
});
$('new-persona').addEventListener('click',()=>{if(dirty){notice('先保存或放弃当前修改。',true);return;}startNew(uniqueName('新人设'),'');});
$('import-persona')?.addEventListener('click',async()=>{if(dirty){notice('先保存或放弃当前修改。',true);return;}try{const res=await act('importPersonaFile',{},$('import-persona'));if(res?.saved?.id){current=res.saved.id;isNew=false;dirty=false;await api('refresh');notice(`已导入人设「${res.saved.name}」`);}}catch{}});
$('export-persona')?.addEventListener('click',async()=>{if(dirty){notice('请先保存当前修改后再导出。',true);return;}const item=byId(current);if(!item)return;try{const res=await api('exportPersonaStPreset',{id:item.id});if(res?.path)notice('已导出 SillyTavern 预设 JSON');}catch(err){notice(err.message,true);}});
$('copy-persona').addEventListener('click',()=>{if(dirty){notice('先保存或放弃当前修改。',true);return;}const baseName=uniqueName(($('persona-name').value||'人设')+' 副本');if(editorMode==='st'&&stEditor){startNew(baseName,'',{stPayload:stEditor.getPayload()});return;}startNew(baseName,$('persona-text').value,{userPrefix:$('persona-user-prefix')?.value,userSuffix:$('persona-user-suffix')?.value});});
for(const id of ['persona-name','persona-text','persona-user-prefix','persona-user-suffix'])$(id)?.addEventListener('input',()=>{if($(id).readOnly)return;dirty=true;foot();if(isNew)list();});
$('discard').addEventListener('click',()=>{dirty=false;load(isNew?DEFAULT:current);notice('');});
$('save').addEventListener('click',async()=>{const name=$('persona-name').value.trim();if(!name){notice('先填人设名称。',true);return;}const item=isNew?null:byId(current);if(!item&&lib().some(x=>x.name===name)){notice('已有同名人设。',true);return;}
 if(editorMode==='st'&&stEditor){
   const pl=stEditor.getPayload();
   try{const saved=await act('savePersonaStPreset',{id:item?.id,name,rawJson:pl.rawJson,stConfig:pl.stConfig,userPrefix:pl.userPrefix,userSuffix:pl.userSuffix,expected_version:item?.version},$('save'));if(saved?.id){current=saved.id;isNew=false;dirty=false;foot();await api('refresh');}}catch{}
   return;
 }
 const text=$('persona-text').value;if(!text.trim()){notice('人设正文不能为空。',true);return;}
 try{const saved=await act('savePersonaPreset',{id:item?.id,name,text,format:'plain',userPrefix:$('persona-user-prefix')?.value||'',userSuffix:$('persona-user-suffix')?.value||'',expected_version:item?.version},$('save'));if(saved?.id){current=saved.id;isNew=false;dirty=false;foot();await api('refresh');}}catch{}});
$('delete-persona').addEventListener('click',async()=>{const item=byId(current);if(!item)return;try{await act('deletePersonaPreset',{id:item.id,expected_version:item.version},$('delete-persona'));current=DEFAULT;dirty=false;await api('refresh');}catch{}});
$('refresh').addEventListener('click',()=>act('refresh',{},$('refresh')).catch(()=>{}));
document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='s'){event.preventDefault();if(dirty)$('save').click();}});
let lastSig='';
function render(next){data=next;usage();if(!dirty){if(isNew)isNew=false;load(current||DEFAULT);}else list();}
window.addEventListener('message',event=>{const message=event.data;if(!message||typeof message!=='object')return;if(message.type==='state'){const sig=JSON.stringify(message.value);if(sig===lastSig)return;lastSig=sig;render(message.value);}else if(message.type==='error')notice(message.message,true);else if(message.type==='result'){const request=pending.get(message.id);if(!request)return;pending.delete(message.id);if(message.error)request.reject(Error(message.error));else request.resolve(message.value);}});
fillIcons();foot();
if(window.__ALLDE_BOOT__?.state){try{lastSig=JSON.stringify(window.__ALLDE_BOOT__.state);render(window.__ALLDE_BOOT__.state);}catch{}}
vscode.postMessage({type:'ready'});
})();
