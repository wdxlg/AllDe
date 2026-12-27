(() => {
'use strict';
// rules-ws-v2: 人设区——修改即自动保存，保存按钮锁定检查点（保存后无法撤销），撤销恢复到上次保存点
const vscode=window.__ocVs||(window.__ocVs=acquireVsCodeApi()),$=id=>document.getElementById(id),pending=new Map();
let sequence=0,data,current='__default',hasUndo=false,isNew=false,editorMode='plain',stEditor=null,stLoadSeq=0,checkpoint=null,autoSaveTimer=0,savingPromise=null,pendingSave=false,loadedId='',stCachedPayload=null;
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
const NAMES={chat:'Chat',collab:'协作默认'};const TUN={cloudflare:'Cloudflare 快速隧道','cloudflare-named':'Cloudflare 命名隧道',tailscale:'Tailscale',ngrok:'ngrok'};
function lib(){return data?.personaLibrary||[];}
function byId(id){return lib().find(x=>x.id===id);}
function usedBy(id){if(!id)return [];const sel=data?.personaSelection||{},out=Object.keys(NAMES).filter(k=>(sel[k]||'')===id).map(k=>NAMES[k]);for(const t of Object.keys(TUN))if((sel.mcpTunnels?.[t]||'')===id)out.push('MCP·'+TUN[t]);return out;}
function editorEl(){return $('persona-editor');}
function captureSnapshot(){
  return {
    mode:editorMode,
    name:$('persona-name').value,
    text:$('persona-text').value,
    userPrefix:$('persona-user-prefix')?.value||'',
    userSuffix:$('persona-user-suffix')?.value||'',
    stPayload:(editorMode==='st'&&stEditor)?structuredClone(stEditor.getPayload()):null
  };
}
function upsertLocal(saved){
  if(!saved?.id||!data)return;
  if(!Array.isArray(data.personaLibrary))data.personaLibrary=[];
  const idx=data.personaLibrary.findIndex(x=>x.id===saved.id);
  if(idx>=0)data.personaLibrary[idx]=saved;else data.personaLibrary.push(saved);
}
async function flushAutoSave(opts={}){
  if(autoSaveTimer){clearTimeout(autoSaveTimer);autoSaveTimer=0;}
  if(savingPromise){pendingSave=true;try{await savingPromise;}catch{}if(pendingSave){pendingSave=false;return flushAutoSave(opts);}return true;}
  const name=$('persona-name').value.trim();
  if(!name){if(opts.explicit)notice('先填人设名称。',true);return false;}
  const item=isNew?null:byId(current);
  if(!item&&lib().some(x=>x.name===name)){if(opts.explicit)notice('已有同名人设。',true);return false;}
  const run=async()=>{
    if(editorMode==='st'){
      if(!stEditor)return false;
      const pl=stEditor.getPayload();
      const saved=await api('savePersonaStPreset',{id:item?.id,name,rawJson:pl.rawJson,stConfig:pl.stConfig,userPrefix:pl.userPrefix,userSuffix:pl.userSuffix,expected_version:item?.version,autoSave:true});
      if(saved?.id){current=saved.id;loadedId=saved.id;isNew=false;upsertLocal(saved);syncModeUI('st',false);list();}
      return true;
    }
    const text=$('persona-text').value;
    if(!text.trim()){if(opts.explicit)notice('人设正文不能为空。',true);return false;}
    const saved=await api('savePersonaPreset',{id:item?.id,name,text,format:'plain',userPrefix:$('persona-user-prefix')?.value||'',userSuffix:$('persona-user-suffix')?.value||'',expected_version:item?.version,autoSave:true});
    if(saved?.id){current=saved.id;loadedId=saved.id;isNew=false;upsertLocal(saved);syncModeUI('plain',false);list();}
    return true;
  };
  savingPromise=run();
  try{return await savingPromise;}
  catch(err){if(opts.explicit)notice(err.message,true);return false;}
  finally{savingPromise=null;}
}
function scheduleAutoSave(immediate=false){
  hasUndo=true;foot();if(isNew)list();
  if(autoSaveTimer){clearTimeout(autoSaveTimer);autoSaveTimer=0;}
  if(immediate){void flushAutoSave();}
  else{autoSaveTimer=setTimeout(()=>{autoSaveTimer=0;void flushAutoSave();},400);}
}
function list(){const box=$('persona-list');box.replaceChildren();const items=lib();
 if(!items.length&&!isNew){const empty=element('div','暂无人设（默认不注入；点击新建添加）','rv-empty');box.append(empty);return;}
 for(const item of items){const row=element('button',undefined,'rv-item');row.classList.toggle('selected',window.__ocMode?.()==='persona'&&!isNew&&item.id===current);row.append(element('span',item.name,'rv-item-name'));row.addEventListener('click',async()=>{if(window.__ocMode?.()!=='persona'){await window.__ocFlushRules?.();window.__ocSetMode('persona');}else if(item.id===current&&!isNew){return;}else if(hasUndo||autoSaveTimer){await flushAutoSave();}load(item.id);});box.append(row);}
 if(isNew){const row=element('button',undefined,'rv-item selected');row.append(element('span',$('persona-name').value||'新人设','rv-item-name'),element('span','新建','rv-badge rv-badge-muted'));box.append(row);}}
function usage(){const sel=data?.personaSelection||{};$('usage').textContent='新对话默认：'+Object.keys(NAMES).map(k=>NAMES[k]+' '+(byId(sel[k])?.name||'无')).join('，')+'　MCP：'+Object.keys(TUN).map(t=>TUN[t]+' '+(byId(sel.mcpTunnels?.[t])?.name||'无')).join('，');}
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
    onDirty:()=>scheduleAutoSave(false),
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
    checkpoint=captureSnapshot();
  }catch(err){
    if(seq!==stLoadSeq)return;
    box.replaceChildren(element('div','加载预设失败：'+(err?.message||err),'st-empty-state'));
  }
}
function load(id){if(autoSaveTimer){clearTimeout(autoSaveTimer);autoSaveTimer=0;}isNew=false;hasUndo=false;stCachedPayload=null;const item=(id&&byId(id))||lib()[0]||null;current=item?item.id:'';loadedId=current;const ro=!item;$('persona-name').value=item?item.name:'';$('persona-text').value=item?item.text:'';$('persona-name').placeholder=ro?'暂无人设，点「新建」创建':'人设名称';$('persona-text').placeholder=ro?'默认不注入任何内置人设；新建自定义人设后可在各入口选用':'输入自定义人设提示词…';$('persona-name').readOnly=ro;$('persona-text').readOnly=ro;$('delete-persona').disabled=ro;if($('copy-persona'))$('copy-persona').disabled=ro;
 if($('persona-user-prefix')){$('persona-user-prefix').value=item?.userPrefix||'';$('persona-user-prefix').readOnly=ro;}
 if($('persona-user-suffix')){$('persona-user-suffix').value=item?.userSuffix||'';$('persona-user-suffix').readOnly=ro;}
 if($('persona-wrap-details'))$('persona-wrap-details').open=Boolean(item?.userPrefix||item?.userSuffix);if($('persona-text-details')&&!($('persona-wrap-details')?.open))$('persona-text-details').open=true;
 const badges=$('persona-badges');badges.replaceChildren();if(item?.format==='sillytavern_card')badges.append(element('span','ST 角色卡','rv-badge'));if(item?.userPrefix)badges.append(element('span','前缀','rv-badge'));if(item?.userSuffix)badges.append(element('span','后缀','rv-badge'));const u=usedBy(current);if(u.length)badges.append(element('span','正在用于：'+u.join('、'),'rv-badge'));
 if(item?.format==='sillytavern_preset'){loadStPreset(item);}else{stLoadSeq++;stEditor=null;$('st-preset-panel')?.replaceChildren();syncModeUI('plain',ro);checkpoint=item?captureSnapshot():null;}
 list();foot();}
function startNew(name,text,opts={}){if(autoSaveTimer){clearTimeout(autoSaveTimer);autoSaveTimer=0;}isNew=true;current='';loadedId='';hasUndo=false;stLoadSeq++;stCachedPayload=null;$('persona-name').readOnly=false;$('persona-text').readOnly=false;$('persona-name').value=name;$('persona-text').value=text;if($('persona-user-prefix')){$('persona-user-prefix').value=opts.userPrefix||'';$('persona-user-prefix').readOnly=false;}if($('persona-user-suffix')){$('persona-user-suffix').value=opts.userSuffix||'';$('persona-user-suffix').readOnly=false;}if($('persona-wrap-details'))$('persona-wrap-details').open=Boolean(opts.userPrefix||opts.userSuffix);$('delete-persona').disabled=true;$('persona-badges').replaceChildren();
 if(opts.stPayload){syncModeUI('st',false);mountStEditor(opts.stPayload.rawJson,opts.stPayload.stConfig,opts.stPayload.userPrefix,opts.stPayload.userSuffix,name);checkpoint=captureSnapshot();scheduleAutoSave(true);}
 else{stEditor=null;$('st-preset-panel')?.replaceChildren();syncModeUI('plain',false);checkpoint=captureSnapshot();if(text.trim())scheduleAutoSave(true);}
 list();foot();$('persona-name').focus();}
function foot(){const on=window.__ocMode?.()==='persona';$('save').hidden=$('discard').hidden=!(on&&hasUndo);if(on)document.body.classList.toggle('rv-dirty',hasUndo);}
window.__ocPersonaDirty=()=>false;window.__ocFlushPersona=()=>flushAutoSave();window.__ocPersonaFoot=()=>{foot();list();};
function uniqueName(base){let name=base,n=2;while(lib().some(x=>x.name===name))name=base+' '+(n++);return name;}
$('persona-mode-seg')?.addEventListener('click',async(ev)=>{
  const btn=ev.target.closest('button[data-mode]');if(!btn)return;
  const target=btn.dataset.mode;if(target===editorMode)return;
  if(!checkpoint)checkpoint=captureSnapshot();
  if(target==='st'){
    const item=isNew?null:byId(current);
    let raw=null,cfg=null;
    if(stCachedPayload&&stCachedPayload.id===(item?.id||'')){
      raw=structuredClone(stCachedPayload.rawJson);
      cfg=stCachedPayload.stConfig?structuredClone(stCachedPayload.stConfig):null;
    }else if(item?.id){
      try{
        const res=await api('getPersonaStPreset',{id:item.id});
        if(res?.rawJson){raw=res.rawJson;cfg=res.stConfig||item.stConfig||null;}
      }catch{}
    }
    if(!raw)raw=window.AllDeStPresetEditor.createDefaultPreset($('persona-text').value,$('persona-name').value.trim()||'自定义预设');
    syncModeUI('st',false);
    mountStEditor(raw,cfg,$('persona-user-prefix')?.value||'',$('persona-user-suffix')?.value||'',$('persona-name').value.trim());
    scheduleAutoSave(true);
  }else{
    if(stEditor){
      stCachedPayload={id:isNew?'':current,...structuredClone(stEditor.getPayload())};
      const flat=stEditor.flattenToPlainText();if(flat)$('persona-text').value=flat;
    }
    stEditor=null;$('st-preset-panel')?.replaceChildren();
    syncModeUI('plain',false);
    scheduleAutoSave(true);
    if(stCachedPayload)notice('已切到普通人设（原 ST 预设数据已保留，切回「SillyTavern 预设」可恢复）');
  }
});
$('new-persona').addEventListener('click',async()=>{if(window.__ocMode?.()!=='persona'){await window.__ocFlushRules?.();window.__ocSetMode('persona');}else if(hasUndo||autoSaveTimer){await flushAutoSave();}startNew(uniqueName('新人设'),'');});
$('import-persona')?.addEventListener('click',async()=>{if(window.__ocMode?.()!=='persona'){await window.__ocFlushRules?.();}else if(hasUndo||autoSaveTimer){await flushAutoSave();}try{const res=await act('importPersonaFile',{},$('import-persona'));if(res?.saved?.id){window.__ocSetMode?.('persona');current=res.saved.id;loadedId='';isNew=false;hasUndo=false;await api('refresh');notice(`已导入人设「${res.saved.name}」`);}}catch{}});
$('export-persona')?.addEventListener('click',async()=>{if(hasUndo||autoSaveTimer)await flushAutoSave();const item=byId(current);if(!item)return;try{const res=await api('exportPersonaStPreset',{id:item.id});if(res?.path)notice('已导出 SillyTavern 预设 JSON');}catch(err){notice(err.message,true);}});
$('copy-persona').addEventListener('click',async()=>{if(hasUndo||autoSaveTimer)await flushAutoSave();const baseName=uniqueName(($('persona-name').value||'人设')+' 副本');if(editorMode==='st'&&stEditor){startNew(baseName,'',{stPayload:stEditor.getPayload()});return;}startNew(baseName,$('persona-text').value,{userPrefix:$('persona-user-prefix')?.value,userSuffix:$('persona-user-suffix')?.value});});
for(const id of ['persona-name','persona-text','persona-user-prefix','persona-user-suffix'])$(id)?.addEventListener('input',()=>{if($(id).readOnly)return;scheduleAutoSave(false);});
$('discard').addEventListener('click',async()=>{
  if(autoSaveTimer){clearTimeout(autoSaveTimer);autoSaveTimer=0;}
  if(!checkpoint){hasUndo=false;load(isNew?DEFAULT:current);return;}
  const cp=structuredClone(checkpoint);
  $('persona-name').value=cp.name;$('persona-text').value=cp.text;
  if($('persona-user-prefix'))$('persona-user-prefix').value=cp.userPrefix||'';
  if($('persona-user-suffix'))$('persona-user-suffix').value=cp.userSuffix||'';
  if(cp.mode==='st'&&cp.stPayload){syncModeUI('st',false);mountStEditor(cp.stPayload.rawJson,cp.stPayload.stConfig,cp.stPayload.userPrefix,cp.stPayload.userSuffix,cp.name);}
  else{stEditor=null;$('st-preset-panel')?.replaceChildren();syncModeUI('plain',false);}
  hasUndo=false;foot();await flushAutoSave();notice('已撤销修改');
});
$('save').addEventListener('click',async()=>{const ok=await flushAutoSave({explicit:true});if(!ok)return;checkpoint=captureSnapshot();hasUndo=false;foot();notice('已彻底保存');});
$('delete-persona').addEventListener('click',async()=>{const item=byId(current);if(!item)return;if(autoSaveTimer){clearTimeout(autoSaveTimer);autoSaveTimer=0;}try{await act('deletePersonaPreset',{id:item.id,expected_version:item.version},$('delete-persona'));current=DEFAULT;loadedId='';hasUndo=false;checkpoint=null;await api('refresh');}catch{}});
document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='s'){if(window.__ocMode?.()!=='persona')return;event.preventDefault();if(hasUndo)$('save').click();}});
let lastSig='';
function render(next){data=next;if(isNew){list();return;}const stillExists=current&&byId(current);if(!loadedId||!stillExists){load(current||DEFAULT);}else list();}
window.addEventListener('message',async event=>{const message=event.data;if(!message||typeof message!=='object')return;if(message.type==='state'){const sig=JSON.stringify(message.value);if(sig===lastSig)return;lastSig=sig;render(message.value);}else if(message.type==='showPersona'){await window.__ocFlushRules?.();if(hasUndo||autoSaveTimer)await flushAutoSave();window.__ocSetMode('persona');load(message.id||DEFAULT);}else if(message.type==='error'&&window.__ocMode?.()==='persona')notice(message.message,true);else if(message.type==='result'){const request=pending.get(message.id);if(!request)return;pending.delete(message.id);if(message.error)request.reject(Error(message.error));else request.resolve(message.value);}});
fillIcons();foot();
if(window.__ALLDE_BOOT__?.state){try{lastSig=JSON.stringify(window.__ALLDE_BOOT__.state);render(window.__ALLDE_BOOT__.state);}catch{}}
})();

(() => {
'use strict';
const vscode=window.__ocVs||(window.__ocVs=acquireVsCodeApi()),$=id=>document.getElementById(id),pending=new Map();let sequence=0,data,selectedGroup,groupVersion,libraryViewVersion,draft=[],dirty=false,scope,offs=new Map();
let noticeTimer=0,ruleCheckpoint=null,ruleSaveTimer=0,ruleSavingPromise=null,rulePendingSave=false;function notice(text,error=false){$('feedback').textContent=text||'';$('feedback').classList.toggle('error',error);clearTimeout(noticeTimer);if(text&&!error)noticeTimer=setTimeout(()=>{$('feedback').textContent='';},3000);}
function api(action,input={}){return new Promise((resolve,reject)=>{const id='rules_'+(++sequence);pending.set(id,{resolve,reject});vscode.postMessage({type:'action',id,action,input});});}
async function act(action,input={},button){if(button)button.disabled=true;try{const value=await api(action,input);notice('已保存 / 已处理');return value;}catch(error){notice(error.message,true);throw error;}finally{if(button)button.disabled=false;}}
function element(tag,text,className){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;}
function option(value,text){const node=element('option',text);node.value=value;return node;}
// rules-flicker-step01: 选项没变就不重建下拉框（每 3 秒的状态推送不再让下拉框闪、也不丢当前选择）
function options(select,items,value){const sig=JSON.stringify(items.map(item=>[item.id,item.name]));if(select.dataset.sig!==sig){select.replaceChildren(...items.map(item=>option(item.id,item.name)));select.dataset.sig=sig;}if(items.some(item=>item.id===value)&&select.value!==value)select.value=value;}
async function flushRulesAutoSave(opts={}){
  if(ruleSaveTimer){clearTimeout(ruleSaveTimer);ruleSaveTimer=0;}
  if(!data)return false;
  if(ruleSavingPromise){rulePendingSave=true;try{await ruleSavingPromise;}catch{}if(rulePendingSave){rulePendingSave=false;return flushRulesAutoSave(opts);}return true;}
  if(draft.some(rule=>rule.editingLibrary)){if(opts.explicit)notice('先保存编辑中的库正文，或改名成为独立规则。',true);return false;}
  const name=$('scope-title').value.trim();
  if(!name){if(opts.explicit)notice('先填规则组名称。',true);return false;}
  const g=data.presets.find(p=>p.id===scope);
  const run=async()=>{
    const saved=await api('savePreset',g?{id:g.id,expected_version:groupVersion,name,rules:draft}:{name,rules:draft});
    if(saved?.id){scope=saved.id;selectedGroup=saved.id;groupVersion=saved.version;const idx=data.presets.findIndex(p=>p.id===saved.id);if(idx>=0)data.presets[idx]={...data.presets[idx],...saved};groupsSig='';groups();}
    return true;
  };
  ruleSavingPromise=run();
  try{return await ruleSavingPromise;}
  catch(err){if(opts.explicit)notice(err.message,true);return false;}
  finally{ruleSavingPromise=null;}
}
function markDirty(){dirty=true;syncFoot();try{generalView();}catch{}if(ruleSaveTimer)clearTimeout(ruleSaveTimer);ruleSaveTimer=setTimeout(()=>{ruleSaveTimer=0;void flushRulesAutoSave();},400);}
const uiState=Object.assign({scope:'general'},vscode.getState?.()||{});
function keepState(){try{vscode.setState?.(uiState);}catch{}}
// rules-ws-v2: 规则中心只有「通用规则 + 每个工作区」；工作区规则叠加在通用之上，规则组概念对用户隐藏
const WS_PREFIX='工作区：';
function generalGroup(){return data?.presets.find(group=>group.id===data.globalPresetId);}
function generalNames(){return new Set((generalGroup()?.rules||[]).map(rule=>String(rule.name||'').trim()));}
function wsBinding(id){const b=data?.bindings?.[id];return b?.mode==='preset'&&b.presetId!==data.globalPresetId&&data.presets.some(p=>p.id===b.presetId)?b:null;}
function scopeItems(){return [{id:'general',name:'通用规则',kind:'general'},...(data?.workspaces||[]).map(w=>({id:w.id,name:w.name,root:w.root,kind:'workspace'}))];}
let groupsSig='';
let ocMode='rules';window.__ocMode=()=>ocMode;window.__ocRulesDirty=()=>false;window.__ocFlushRules=()=>flushRulesAutoSave();window.__ocSetMode=m=>{ocMode=m==='persona'?'persona':'rules';$('rules-editor').hidden=ocMode!=='rules';$('persona-editor').hidden=ocMode!=='persona';groupsSig='';groups();syncFoot();window.__ocPersonaFoot?.();};
/* rules-ws-v5: 左侧「规则组」自由编辑；「使用」里给通用和每个工作区选规则组 */
function groupUses(id){const out=[];if(data.globalPresetId===id)out.push('通用');if(data.chatPresetId&&data.chatPresetId===id&&id!==data.globalPresetId)out.push('Chat');for(const w of data.workspaces||[]){const b=data.bindings?.[w.id];if(b?.mode==='preset'&&b.presetId===id&&id!==data.globalPresetId)out.push(w.name);}return out;}
function groups(){if(!data)return;const list=$('group-list');{const sig=JSON.stringify([scope,ocMode,data.presets.map(g=>[g.id,g.name,g.rules.length,g.rules.filter(r=>r.enabled).length]),data.bindings,data.globalPresetId,data.chatPresetId||'',(data.workspaces||[]).map(w=>w.id)]);if(sig===groupsSig&&list.childElementCount)return;groupsSig=sig;}list.replaceChildren();
 for(const g of data.presets){const row=element('button',undefined,'rv-item');row.classList.toggle('selected',ocMode==='rules'&&g.id===scope);row.append(element('span',g.name,'rv-item-name'),element('span',`${g.rules.filter(r=>r.enabled).length}/${g.rules.length}`,'rv-count'));
  row.addEventListener('click',async()=>{if(ocMode==='persona'){await window.__ocFlushPersona?.();window.__ocSetMode('rules');groupsSig='';loadScope(g.id);return;}if(g.id===scope)return;if(dirty||ruleSaveTimer)await flushRulesAutoSave();loadScope(g.id);});list.append(row);}
 applyList();}
function applyList(){const box=$('apply-list');box.replaceChildren();const rows=[{id:'general',name:'通用'},{id:'__chat__',name:'Chat'},...(data.workspaces||[]).map(w=>({id:w.id,name:w.name,root:w.root}))];/* chat-rules-20261210: Chat 行只对 AllDe 自带对话生效 */
 for(const item of rows){const row=element('div',undefined,'rv-item');Object.assign(row.style,{cursor:'default',display:'flex',alignItems:'center',gap:'6px'});row.title=item.id==='__chat__'?'只对 AllDe 自带的 Chat 对话生效；优先级 Chat > 工作区 > 通用。外部 MCP 和协作不受影响。':item.root||'所有工作区';const nm=element('span',item.name,'rv-item-name');Object.assign(nm.style,{flex:'1 1 auto',minWidth:'0',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'});row.append(nm);const sel=document.createElement('allde-select');sel.className='rv-select';Object.assign(sel.style,{flex:'0 0 auto',width:'54%',height:'22px',padding:'0 5px',background:'var(--ad-bg-input, var(--vscode-dropdown-background))',color:'var(--ad-fg-1, var(--vscode-dropdown-foreground))',border:'1px solid var(--ad-line-rest, transparent)',borderRadius:'var(--ad-radius-s, 6px)',fontSize:'12px',outline:'none'});
  if(item.id!=='general'){const o=document.createElement('option');o.value='';o.textContent='—';sel.append(o);}
  for(const g of data.presets){if(item.id!=='general'&&g.id===data.globalPresetId)continue;const o=document.createElement('option');o.value=g.id;o.textContent=g.name;sel.append(o);}
  const b=data.bindings?.[item.id];sel.value=item.id==='__chat__'?(data.chatPresetId&&data.chatPresetId!==data.globalPresetId&&data.presets.some(p=>p.id===data.chatPresetId)?data.chatPresetId:''):item.id==='general'?data.globalPresetId:(b?.mode==='preset'&&b.presetId!==data.globalPresetId?b.presetId:'');
  sel.addEventListener('change',async()=>{try{if(item.id==='__chat__')await act('selectChat',{presetId:sel.value||'',expected_version:data.chatSelectionVersion||0},sel);else if(item.id==='general')await act('selectGlobal',{presetId:sel.value,expected_version:data.globalSelectionVersion},sel);else await act('bindWorkspace',{workspaceId:item.id,mode:sel.value?'preset':'global',presetId:sel.value||undefined,expected_version:b?.version||0},sel);await api('refresh');}catch{groupsSig='';groups();}});
  row.append(sel);box.append(row);}}
function loadScope(id){if(!data)return;if(ruleSaveTimer){clearTimeout(ruleSaveTimer);ruleSaveTimer=0;}if(!data.presets.some(p=>p.id===id))id=data.globalPresetId;scope=id;offs=new Map();const group=data.presets.find(p=>p.id===id);
 selectedGroup=group?.id??null;groupVersion=group?.version;libraryViewVersion=data.ruleLibraryVersion;dirty=false;
 draft=structuredClone(group?.rules||[]).map(rule=>resolveLink(rule));
 ruleCheckpoint={name:group?.name||'',rules:structuredClone(draft)};
 uiState.scope=id;keepState();head();groups();rules();generalView();syncFoot();}
function resolveLink(rule){const preset=data?.ruleLibrary?.find(item=>item.name===rule.name);if(preset){rule.libraryRuleId=preset.id;rule.libraryVersion=preset.version;rule.text=preset.text;}else{delete rule.libraryRuleId;delete rule.libraryVersion;}delete rule.editingLibrary;return rule;}
function head(){if(!data)return;const g=data.presets.find(p=>p.id===scope);const t=$('scope-title');if(document.activeElement!==t||!dirty)t.value=g?.name||'';const badges=$('group-badges');badges.replaceChildren();const u=g?groupUses(g.id):[];if(u.length)badges.append(element('span',u.join('、'),'rv-badge'));$('scope-hint').textContent='';$('delete-group').hidden=false;$('delete-group').disabled=!g||u.length>0;$('delete-group').title=u.length?'正在使用，不能删除':'删除规则组';}
function generalView(){$('general-section').hidden=true;return;const section=$('general-section');if(scope==='general'||!data){section.hidden=true;return;}section.hidden=false;const list=$('general-list');list.replaceChildren();const g=generalGroup();const own=new Set(draft.map(r=>String(r.name||'').trim()));
 const rows=(g?.rules||[]).filter(r=>r.enabled);if(!rows.length){list.append(element('p','通用规则里没有启用的条目。','empty'));return;}
 for(const rule of rows){const key=String(rule.name||'').trim(),row=element('label',undefined,'rv-layer');const cb=element('input');cb.type='checkbox';const replaced=own.has(key);cb.checked=!offs.has(key)&&!replaced;cb.disabled=replaced;cb.title=replaced?'被同名的工作区规则替换':(cb.checked?'在这个工作区生效，点击关闭':'已在这个工作区关闭，点击恢复');
  cb.addEventListener('change',()=>{if(cb.checked)offs.delete(key);else offs.set(key,{name:key,text:'',enabled:false});markDirty();generalView();});
  row.classList.toggle('off',!cb.checked);row.append(cb,element('span',key,'rv-layer-target'));if(replaced)row.append(element('span','已被工作区规则替换','rv-count'));list.append(row);}}
function ruleCount(){}
function render(next){const previous=data;data=next;if(scope===undefined||scope==='general')scope=(uiState.scope&&uiState.scope!=='general'?uiState.scope:null)||data.globalPresetId;
 if(!dirty){const group=data.presets.find(p=>p.id===scope);if(!previous||!group||group.id!==selectedGroup||group.version!==groupVersion||libraryViewVersion!==data.ruleLibraryVersion)loadScope(scope);else groups();}else groups();head();syncFoot();}
function syncFoot(){if(typeof ocMode!=='undefined'&&ocMode==='persona'){$('save-group').hidden=$('discard-group').hidden=true;return;}$('save-group').hidden=$('discard-group').hidden=!dirty;document.body.classList.toggle('rv-dirty',!!dirty);}
$('add-workspace').addEventListener('click',()=>act('addWorkspace',{},$('add-workspace')).catch(()=>{}));
$('refresh').addEventListener('click',()=>act('refresh',{},$('refresh')).catch(()=>{}));
$('add-rule').addEventListener('click',()=>{if(draft.length>=128)return;draft.push({name:'新规则 '+(draft.length+1),text:'',enabled:true,scope:'all'});markDirty();rules();generalView();});
$('discard-group').addEventListener('click',async()=>{if(ruleSaveTimer){clearTimeout(ruleSaveTimer);ruleSaveTimer=0;}if(!ruleCheckpoint){dirty=false;loadScope(scope);return;}$('scope-title').value=ruleCheckpoint.name;draft=structuredClone(ruleCheckpoint.rules);dirty=false;syncFoot();rules();generalView();await flushRulesAutoSave();notice('已撤销修改');});
$('save-group').addEventListener('click',async()=>{const ok=await flushRulesAutoSave({explicit:true});if(!ok)return;ruleCheckpoint={name:$('scope-title').value.trim(),rules:structuredClone(draft)};dirty=false;syncFoot();notice('已彻底保存');});
$('delete-group').addEventListener('click',async()=>{const g=data?.presets.find(p=>p.id===scope);if(!g)return;if(dirty||ruleSaveTimer)await flushRulesAutoSave();try{await act('deletePreset',{presetId:g.id,expected_version:groupVersion||g.version},$('delete-group'));scope=data.globalPresetId;await api('refresh');}catch{}});
$('new-group').addEventListener('click',async()=>{if(ocMode==='persona'){await window.__ocFlushPersona?.();window.__ocSetMode('rules');}else if(dirty||ruleSaveTimer){await flushRulesAutoSave();}let name='新规则组',n=2;while(data.presets.some(p=>p.name===name))name='新规则组 '+(n++);try{const g=await act('savePreset',{name,rules:[]},$('new-group'));if(g?.id)scope=g.id;await api('refresh');}catch{}});
$('import-rules')?.addEventListener('click',async()=>{if(ocMode==='persona'){await window.__ocFlushPersona?.();}else if(dirty||ruleSaveTimer){await flushRulesAutoSave();}try{const res=await act('importRulesFile',{},$('import-rules'));if(res?.saved?.id){window.__ocSetMode?.('rules');scope=res.saved.id;dirty=false;selectedGroup=undefined;await api('refresh');notice(`已导入规则组「${res.saved.name}」（${res.ruleCount||0} 条）`);}}catch{}});
$('scope-title').addEventListener('input',()=>{markDirty();});
$('export-rules').addEventListener('click',()=>act('exportRules',{},$('export-rules')).catch(()=>{}));
const ruleExpanded=new WeakMap();let draggedRule=null,pickerSequence=0;
function closeRulePickers(){for(const popup of document.querySelectorAll('.rule-name-options'))popup.hidden=true;for(const input of document.querySelectorAll('.rule-name-input')){input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}}
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.rule-name-picker'))closeRulePickers();});
const RULE_SCOPES=[
  {id:'all',label:'全部',tip:'全部（内部对话与外部 MCP 均生效）'},
  {id:'internal',label:'仅内部',tip:'仅内部（仅 AllDe 原生 Chat / 协作 / 蓝图生效）'},
  {id:'external',label:'仅外部',tip:'仅外部（仅外部 MCP 客户端生效，不影响内部对话）'}
];
function normScope(v){return v==='internal'||v==='external'?v:'all';}
function scopeMeta(v){return RULE_SCOPES.find(s=>s.id===normScope(v))||RULE_SCOPES[0];}
function rules(){
$('rule-list').replaceChildren();void 0;
for(const [index,rule]of draft.entries()){
 rule.scope=normScope(rule.scope);
 const card=element('article',undefined,'rule-entry'),header=element('div',undefined,'rule-entry-header'),body=element('div',undefined,'rule-entry-body');
 const grip=element('span','⠿','rule-drag-handle');grip.draggable=true;grip.title='拖动规则排序';grip.setAttribute('aria-label','拖动排序');header.append(grip);
 grip.addEventListener('dragstart',event=>{draggedRule=rule;closeRulePickers();event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain','allde-rule');card.classList.add('dragging');});
 grip.addEventListener('dragend',()=>{draggedRule=null;for(const item of document.querySelectorAll('.rule-entry'))item.classList.remove('dragging','drop-before','drop-after');});
 card.addEventListener('dragover',event=>{if(!draggedRule||draggedRule===rule)return;event.preventDefault();event.dataTransfer.dropEffect='move';const after=event.clientY>card.getBoundingClientRect().top+card.getBoundingClientRect().height/2;for(const item of document.querySelectorAll('.rule-entry'))if(item!==card)item.classList.remove('drop-before','drop-after');card.classList.toggle('drop-after',after);card.classList.toggle('drop-before',!after);});
 card.addEventListener('dragleave',event=>{if(!card.contains(event.relatedTarget))card.classList.remove('drop-before','drop-after');});
 card.addEventListener('drop',event=>{if(!draggedRule||draggedRule===rule)return;event.preventDefault();const from=draft.indexOf(draggedRule),target=draft.indexOf(rule);if(from<0||target<0)return;const after=event.clientY>card.getBoundingClientRect().top+card.getBoundingClientRect().height/2;let destination=target+(after?1:0);const moved=draft.splice(from,1)[0];if(from<destination)destination--;draft.splice(destination,0,moved);draggedRule=null;markDirty();rules();});
 const label=element('label',undefined,'checkbox-label'),enabled=element('input');enabled.type='checkbox';enabled.checked=rule.enabled;enabled.setAttribute('aria-label','启用规则 '+rule.name);enabled.addEventListener('change',()=>{rule.enabled=enabled.checked;markDirty();});label.append(enabled,element('span','启用'));header.append(label);
 const picker=element('div',undefined,'rule-name-picker'),name=element('input'),popup=element('div',undefined,'rule-name-options');
 const listId='rule-options-'+(++pickerSequence);popup.id=listId;popup.hidden=true;popup.setAttribute('role','listbox');name.value=rule.name;name.maxLength=200;name.className='rule-name-input';name.setAttribute('aria-label','规则名称，可搜索库内预设');name.setAttribute('role','combobox');name.setAttribute('aria-autocomplete','list');name.setAttribute('aria-haspopup','listbox');name.setAttribute('aria-expanded','false');name.setAttribute('aria-controls',listId);name.autocomplete='off';
 let candidates=[],activeOption=-1;
 function choose(preset){rule.name=preset.name;rule.text=preset.text;rule.libraryRuleId=preset.id;rule.libraryVersion=preset.version;rule.editingLibrary=false;name.value=preset.name;refreshBody();expand(true);markDirty();popup.hidden=true;name.setAttribute('aria-expanded','false');name.removeAttribute('aria-activedescendant');name.focus();}
 function paintActive(){const nodes=[...popup.children];for(const [number,node]of nodes.entries()){const active=number===activeOption;node.classList.toggle('selected',active);node.setAttribute('aria-selected',String(active));}if(activeOption>=0&&nodes[activeOption]){name.setAttribute('aria-activedescendant',nodes[activeOption].id);nodes[activeOption].scrollIntoView({block:'nearest'});}else name.removeAttribute('aria-activedescendant');}
 function showOptions(){
   closeRulePickers();const value=name.value.trim(),library=data?.ruleLibrary||[],exact=library.some(item=>item.name===value);candidates=!value||exact?library:library.filter(item=>item.name.toLocaleLowerCase().includes(value.toLocaleLowerCase()));activeOption=-1;popup.replaceChildren();
   for(const [number,preset]of candidates.entries()){const item=element('div',preset.name,'rule-name-option');item.id=listId+'-'+number;item.setAttribute('role','option');item.setAttribute('aria-selected','false');item.addEventListener('pointerdown',event=>{event.preventDefault();choose(preset);});popup.append(item);}
   if(!candidates.length)popup.append(element('div','没有匹配预设；当前名称作为独立规则。','rule-name-empty'));popup.hidden=false;name.setAttribute('aria-expanded','true');
 }
 name.addEventListener('focus',showOptions);name.addEventListener('click',showOptions);
 name.addEventListener('input',()=>{const previousName=rule.name,previousLibrary=rule.libraryRuleId;rule.name=name.value;const match=(data.ruleLibrary||[]).find(item=>item.name===rule.name.trim());if(match){rule.name=match.name;rule.text=match.text;rule.libraryRuleId=match.id;rule.libraryVersion=match.version;rule.editingLibrary=false;}else{delete rule.libraryRuleId;delete rule.libraryVersion;rule.editingLibrary=false;}refreshBody();if(!match||previousLibrary!==match.id||previousName!==rule.name)expand(true);markDirty();showOptions();});
 name.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();popup.hidden=true;name.setAttribute('aria-expanded','false');name.removeAttribute('aria-activedescendant');return;}if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(popup.hidden)showOptions();if(!candidates.length)return;activeOption=event.key==='ArrowDown'?(activeOption+1)%candidates.length:(activeOption<0?candidates.length-1:(activeOption+candidates.length-1)%candidates.length);paintActive();return;}if(event.key==='Enter'&&!popup.hidden&&activeOption>=0&&candidates[activeOption]){event.preventDefault();choose(candidates[activeOption]);}});
 name.addEventListener('blur',()=>{popup.hidden=true;name.setAttribute('aria-expanded','false');name.removeAttribute('aria-activedescendant');});picker.append(name,popup);header.append(picker);
 const scopeSel=document.createElement('allde-select');
 scopeSel.setAttribute('aria-label','规则生效范围 '+rule.name);
 for(const opt of RULE_SCOPES){const o=document.createElement('option');o.value=opt.id;o.textContent=opt.label;scopeSel.append(o);}
 function syncScopeUi(){
   const cur=scopeMeta(rule.scope);
   if(scopeSel.value!==cur.id)scopeSel.value=cur.id;
   scopeSel.className='rv-select rule-scope-select is-'+cur.id;
   scopeSel.title='生效范围：'+cur.tip;
 }
 scopeSel.addEventListener('change',()=>{rule.scope=normScope(scopeSel.value);syncScopeUi();markDirty();});
 syncScopeUi();
 header.append(scopeSel);
 const remove=element('button','','rv-icon');remove.dataset.icon='trash';remove.setAttribute('aria-label','删除这条规则');remove.classList.add('rule-del');remove.title='删除这条规则';remove.addEventListener('click',()=>{draft.splice(draft.indexOf(rule),1);markDirty();rules();});header.append(remove);
 const fold=element('button','▸','secondary rule-fold-toggle');fold.type='button';fold.setAttribute('aria-label','展开规则');header.append(fold);
 function expand(value){ruleExpanded.set(rule,value);body.hidden=!value;fold.textContent=value?'▾':'▸';fold.title=value?'折叠规则':'展开规则';fold.setAttribute('aria-label',fold.title);fold.setAttribute('aria-expanded',String(value));card.classList.toggle('collapsed',!value);}
 fold.addEventListener('click',()=>{closeRulePickers();expand(!ruleExpanded.get(rule));});card.append(header,body);
 const text=element('textarea');text.rows=2;text.spellcheck=false;text.value=rule.text;text.readOnly=Boolean(rule.libraryRuleId)&&!rule.editingLibrary;text.setAttribute('aria-label','规则正文 '+rule.name);text.addEventListener('input',()=>{rule.text=text.value;markDirty();});body.append(text);
 const foot=element('div',undefined,'rule-entry-foot');
 const source=element('p',rule.libraryRuleId?'引用库预设：正文随库规则同步':'独立规则：正文只属于当前规则组','hint');foot.append(source);const controls=element('div',undefined,'actions');
 const edit=element('button','编辑库正文','secondary');edit.disabled=!rule.libraryRuleId;edit.addEventListener('click',()=>{if(!rule.libraryRuleId)return;rule.editingLibrary=true;text.readOnly=false;expand(true);text.focus();notice('修改库正文后，使用“保存到规则库”；或改名成为独立规则。');});controls.append(edit);
 const save=element('button','保存到规则库','secondary');save.addEventListener('click',async()=>{try{const preset=data.ruleLibrary.find(item=>item.name===rule.name.trim());const saved=await act('saveLibraryRule',{id:preset?.id,name:rule.name,text:rule.text,expected_version:rule.libraryVersion??preset?.version},save);if(saved){rule.name=saved.name;rule.text=saved.text;rule.libraryRuleId=saved.id;rule.libraryVersion=saved.version;rule.editingLibrary=false;ruleExpanded.set(rule,true);markDirty();rules();await api('refresh');}}catch{}});controls.append(save);
 const removePreset=element('button','从库移除','secondary');removePreset.disabled=!rule.libraryRuleId;removePreset.addEventListener('click',async()=>{if(!rule.libraryRuleId)return;try{await act('deleteLibraryRule',{libraryId:rule.libraryRuleId,expected_version:rule.libraryVersion},removePreset);delete rule.libraryRuleId;delete rule.libraryVersion;rule.editingLibrary=false;ruleExpanded.set(rule,true);markDirty();rules();await api('refresh');}catch{}});controls.append(removePreset);foot.append(controls);body.append(foot);
 function refreshBody(){text.value=rule.text;text.readOnly=Boolean(rule.libraryRuleId)&&!rule.editingLibrary;source.textContent=rule.libraryRuleId?'引用库预设：正文随库规则同步':'独立规则：正文只属于当前规则组';edit.disabled=!rule.libraryRuleId;removePreset.disabled=!rule.libraryRuleId;}
 expand(ruleExpanded.get(rule)===true);$('rule-list').append(card);
}
$('add-rule').disabled=draft.length>=128;ruleCount();fillIcons($('rule-list'));
}
let lastStateSig='';
window.addEventListener('message',event=>{const message=event.data;if(!message||typeof message!=='object')return;if(message.type==='state'){const sig=JSON.stringify(message.value);if(sig===lastStateSig)return;lastStateSig=sig;render(message.value);}else if(message.type==='error')notice(message.message,true);else if(message.type==='result'){const request=pending.get(message.id);if(!request)return;pending.delete(message.id);if(message.error)request.reject(Error(message.error));else request.resolve(message.value);}});
// rules-ui-v2: VS Code 风格布局——视图页签、子页签、底栏保存（Ctrl+S）、通用组/工作区绑定即时生效、矢量图标
const ICONS={add:'<path d="M8 3v10M3 8h10"/>',edit:'<path d="M10.5 2.5l3 3-8 8h-3v-3z"/><path d="M9 4l3 3"/>',folder:'<path d="M1.5 3.5h4.5l1.5 1.5h7v8h-13z"/><path d="M11 7.5v4M9 9.5h4"/>',refresh:'<path d="M13.5 2.5v3.5H10"/><path d="M13.2 6A5.5 5.5 0 1 0 13.5 9"/>',import:'<path d="M8 10.5V2M4.8 5.2L8 2l3.2 3.2"/><path d="M2.5 11v2.5h11V11"/>',export:'<path d="M8 2v8.5M4.8 7.5L8 10.7l3.2-3.2"/><path d="M2.5 11v2.5h11V11"/>',copy:'<rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M10.5 5.5v-3h-8v8h3"/>',trash:'<path d="M2.5 4h11M6 4V2.5h4V4M3.8 4l.7 9.5h7l.7-9.5M6.5 6.5v4.5M9.5 6.5v4.5"/>',star:'<path d="M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3 4.3 13.3l.8-4.1L2 6.3l4.2-.5z"/>',save:'<path d="M2.5 2.5h9l2 2v9h-11z"/><path d="M5 2.5V6h5V2.5M5 13.5V9.5h6v4"/>'};
function fillIcons(root=document){for(const node of root.querySelectorAll('[data-icon]')){if(node.querySelector(':scope > .rv-ic')||!ICONS[node.dataset.icon])continue;const span=document.createElement('span');span.className='rv-ic';span.setAttribute('aria-hidden','true');span.innerHTML='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">'+ICONS[node.dataset.icon]+'</svg>';node.prepend(span);}}
document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='s'){event.preventDefault();if(ocMode==='rules'&&dirty)$('save-group').click();}});
$('scope-hint').hidden=true;for(const id of ['group-list','apply-list','persona-list'])$(id).style.flex='0 0 auto';{const side=document.querySelector('.rv-side');if(side){Object.assign(side.style,{overflowY:'auto',overflowX:'hidden',minHeight:'0',maxHeight:'100%'});}for(const id of ['rules-editor','persona-editor']){$(id).style.overflowY='auto';$(id).style.minHeight='0';}}
fillIcons();syncFoot();
if(window.__ALLDE_BOOT__?.state){try{lastStateSig=JSON.stringify(window.__ALLDE_BOOT__.state);render(window.__ALLDE_BOOT__.state);}catch{}}
vscode.postMessage({type:'ready'});
})();
/* oc-unified-ui-v2: 矢量图标——把界面里的符号字符换成 codicon 风格的线性 SVG（不碰输入框与代码） */
(()=>{const P={add:'<path d="M8 3v10M3 8h10"/>',close:'<path d="M4 4l8 8M12 4l-8 8"/>',down:'<path d="M4.5 6.5L8 10l3.5-3.5"/>',up:'<path d="M4.5 9.5L8 6l3.5 3.5"/>',right:'<path d="M6.5 4.5L10 8l-3.5 3.5"/>',check:'<path d="M3 8.5l3 3 7-7"/>',star:'<path d="M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3 4.3 13.3l.8-4.1L2 6.3l4.2-.5z"/>',search:'<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5l3 3"/>',ext:'<path d="M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5"/>'};
const MAP={'＋':'add','✕':'close','▾':'down','▴':'up','▸':'right','✓':'check','★':'star','⌕':'search','↗':'ext'};const RE=/(＋|✕|▾|▴|▸|✓|★|⌕|↗)/u;
const SKIP='textarea,input,select,allde-select,option,script,style,svg,pre,code,.no-vec';
const icon=n=>{const s=document.createElement('span');s.className='oc-vi oc-vi-'+n;s.setAttribute('aria-hidden','true');s.innerHTML='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">'+P[n]+'</svg>';return s};
const fix=root=>{const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>RE.test(n.nodeValue)&&!(n.parentElement&&n.parentElement.closest(SKIP))?1:2});const ns=[];while(w.nextNode())ns.push(w.currentNode);
for(const node of ns){let t=node.nodeValue;const f=document.createDocumentFragment();let m;while((m=t.match(RE))){const b=t.slice(0,m.index).replace(/\s+$/,'');if(b)f.append(b+' ');f.append(icon(MAP[m[1]]));t=t.slice(m.index+m[0].length).replace(/^\s+/,'');if(t)t=' '+t}if(t)f.append(t);node.replaceWith(f)}};
let q=false;const run=()=>{q=false;fix(document.body)};const start=()=>{run();new MutationObserver(()=>{if(!q){q=true;requestAnimationFrame(run)}}).observe(document.body,{childList:true,subtree:true,characterData:true})};
if(document.body)start();else document.addEventListener('DOMContentLoaded',start)})();