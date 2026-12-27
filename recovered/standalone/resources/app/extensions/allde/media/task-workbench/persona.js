(() => {
'use strict';
// rules-ws-v2: 人设库页面——AllDe 默认（只读，可复制）+ 自己的人设；在各入口（Chat / Bridge / 协作成员）选择使用
const vscode=acquireVsCodeApi(),$=id=>document.getElementById(id),pending=new Map();let sequence=0,data,current='__default',dirty=false,isNew=false;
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
function renderStPresetPanel(item){
  const box=$('st-preset-panel');if(!box)return;
  const isSt=item&&(item.format==='sillytavern_preset'||item.format==='sillytavern_card');
  box.replaceChildren();box.hidden=!isSt;if(!isSt)return;
  Object.assign(box.style,{display:'flex',flexDirection:'column',gap:'8px',padding:'10px 12px',marginBottom:'10px',border:'1px solid var(--ad-line-rest, rgba(128,128,128,.22))',borderRadius:'8px',background:'var(--ad-bg-input, rgba(128,128,128,.06))',fontSize:'12px'});
  const meta=item.stMeta||{},cfg=item.stConfig||{};
  const top=element('div');Object.assign(top.style,{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'8px'});
  top.append(element('span',item.format==='sillytavern_preset'?'SillyTavern 预设':'SillyTavern 角色卡','rv-badge'));
  const stats=[];
  if(typeof meta.promptCount==='number')stats.push(`提示词 ${meta.enabledCount??0}/${meta.promptCount}`);
  if(meta.regexCount)stats.push(`Regex ${meta.regexCount}`);
  if(meta.hasSPreset)stats.push('SPreset');
  if(meta.hasScripts)stats.push('脚本');
  if(meta.sampling&&typeof meta.sampling.temperature==='number')stats.push(`T=${meta.sampling.temperature}`);
  if(stats.length)top.append(element('span',stats.join(' · '),'hint'));
  box.append(top);
  const applyPatch=async(patch,el)=>{if(el)el.disabled=true;try{const updated=await api('updatePersonaStConfig',{id:item.id,expected_version:item.version,patch});if(updated?.version)item.version=updated.version;notice('已更新预设配置');await api('refresh');}catch(err){notice(err.message,true);}finally{if(el)el.disabled=false;}};
  if(item.format==='sillytavern_preset'){
    const toggles=element('div');Object.assign(toggles.style,{display:'flex',flexWrap:'wrap',gap:'12px',alignItems:'center'});
    const flags=[['useSampling','采样参数',cfg.useSampling!==false],['enableRegex','双向 Regex',cfg.enableRegex!==false],['enableSPreset','SPreset 增强',cfg.enableSPreset!==false],['enableScripts','脚本沙箱',Boolean(cfg.enableScripts)],['enableFrontendWidgets','交互卡片',cfg.enableFrontendWidgets!==false]];
    for(const [key,label,val] of flags){
      const lbl=element('label');Object.assign(lbl.style,{display:'inline-flex',alignItems:'center',gap:'4px',cursor:'pointer'});
      const cb=element('input');cb.type='checkbox';cb.checked=val;
      cb.addEventListener('change',()=>applyPatch({[key]:cb.checked},cb));
      lbl.append(cb,element('span',label));toggles.append(lbl);
    }
    box.append(toggles);
    const prompts=(meta.prompts||[]).filter(p=>!p.marker);
    if(prompts.length){
      const ov=cfg.promptOverrides&&typeof cfg.promptOverrides==='object'?cfg.promptOverrides:{};
      const det=element('details');const enabledNow=prompts.filter(p=>ov[p.identifier]!==undefined?Boolean(ov[p.identifier]):Boolean(p.enabled)).length;
      const sum=element('summary',`条目开关 (${enabledNow}/${prompts.length})`);sum.style.cursor='pointer';sum.style.userSelect='none';det.append(sum);
      const grid=element('div');Object.assign(grid.style,{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(190px,1fr))',gap:'4px 10px',maxHeight:'200px',overflowY:'auto',marginTop:'6px',paddingTop:'6px',borderTop:'1px solid var(--ad-line-rest, rgba(128,128,128,.16))'});
      for(const p of prompts){
        const lbl=element('label');Object.assign(lbl.style,{display:'inline-flex',alignItems:'center',gap:'5px',cursor:'pointer',minWidth:'0',overflow:'hidden'});
        const cb=element('input');cb.type='checkbox';cb.checked=ov[p.identifier]!==undefined?Boolean(ov[p.identifier]):Boolean(p.enabled);
        cb.addEventListener('change',()=>applyPatch({promptOverrides:{[p.identifier]:cb.checked}},cb));
        const sp=element('span',p.name||p.identifier);Object.assign(sp.style,{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'});sp.title=`${p.name||p.identifier} (${p.role}, ${p.length}字)`;
        lbl.append(cb,sp);grid.append(lbl);
      }
      det.append(grid);box.append(det);
    }
  }
}
function load(id){isNew=false;dirty=false;const item=(id&&byId(id))||lib()[0]||null;current=item?item.id:'';const ro=!item;$('persona-name').value=item?item.name:'';$('persona-text').value=item?item.text:'';$('persona-name').placeholder=ro?'暂无人设，点「新建」创建':'人设名称';$('persona-text').placeholder=ro?'默认不注入任何内置人设；新建自定义人设后可在各入口选用':'输入自定义人设提示词…';$('persona-name').readOnly=ro;$('persona-text').readOnly=ro;$('delete-persona').disabled=ro;if($('copy-persona'))$('copy-persona').disabled=ro;
 if($('persona-raw-system')){$('persona-raw-system').checked=item?.rawSystem===true;$('persona-raw-system').disabled=ro;}
 if($('persona-user-prefix')){$('persona-user-prefix').value=item?.userPrefix||'';$('persona-user-prefix').readOnly=ro;}
 if($('persona-user-suffix')){$('persona-user-suffix').value=item?.userSuffix||'';$('persona-user-suffix').readOnly=ro;}
 if($('persona-wrap-details'))$('persona-wrap-details').open=Boolean(item?.userPrefix||item?.userSuffix);
 const badges=$('persona-badges');badges.replaceChildren();if(item?.format==='sillytavern_preset')badges.append(element('span','ST 预设','rv-badge'));else if(item?.format==='sillytavern_card')badges.append(element('span','ST 角色卡','rv-badge'));if(item?.rawSystem)badges.append(element('span','裸 Sys','rv-badge'));if(item?.userPrefix)badges.append(element('span','前缀','rv-badge'));if(item?.userSuffix)badges.append(element('span','后缀','rv-badge'));const u=usedBy(current);if(u.length)badges.append(element('span','正在用于：'+u.join('、'),'rv-badge'));renderStPresetPanel(item);list();foot();}
function startNew(name,text,opts={}){isNew=true;current='';dirty=true;$('persona-name').readOnly=false;$('persona-text').readOnly=false;$('persona-name').value=name;$('persona-text').value=text;if($('persona-raw-system')){$('persona-raw-system').checked=Boolean(opts.rawSystem);$('persona-raw-system').disabled=false;}if($('persona-user-prefix')){$('persona-user-prefix').value=opts.userPrefix||'';$('persona-user-prefix').readOnly=false;}if($('persona-user-suffix')){$('persona-user-suffix').value=opts.userSuffix||'';$('persona-user-suffix').readOnly=false;}if($('persona-wrap-details'))$('persona-wrap-details').open=Boolean(opts.userPrefix||opts.userSuffix);$('delete-persona').disabled=true;$('persona-badges').replaceChildren();renderStPresetPanel(null);list();foot();$('persona-name').focus();}
function foot(){$('save').hidden=$('discard').hidden=!dirty;document.body.classList.toggle('rv-dirty',dirty);}
function uniqueName(base){let name=base,n=2;while(lib().some(x=>x.name===name))name=base+' '+(n++);return name;}
$('new-persona').addEventListener('click',()=>{if(dirty){notice('先保存或放弃当前修改。',true);return;}startNew(uniqueName('新人设'),'');});
$('import-persona')?.addEventListener('click',async()=>{if(dirty){notice('先保存或放弃当前修改。',true);return;}try{const res=await act('importPersonaFile',{},$('import-persona'));if(res?.saved?.id){current=res.saved.id;isNew=false;dirty=false;await api('refresh');notice(`已导入人设「${res.saved.name}」`);}}catch{}});
$('copy-persona').addEventListener('click',()=>{if(dirty){notice('先保存或放弃当前修改。',true);return;}startNew(uniqueName(($('persona-name').value||'人设')+' 副本'),$('persona-text').value,{rawSystem:$('persona-raw-system')?.checked,userPrefix:$('persona-user-prefix')?.value,userSuffix:$('persona-user-suffix')?.value});});
for(const id of ['persona-name','persona-text','persona-user-prefix','persona-user-suffix'])$(id)?.addEventListener('input',()=>{if($(id).readOnly)return;dirty=true;foot();if(isNew)list();});
$('persona-raw-system')?.addEventListener('change',()=>{if($('persona-raw-system').disabled)return;dirty=true;foot();});
$('discard').addEventListener('click',()=>{dirty=false;load(isNew?DEFAULT:current);notice('');});
$('save').addEventListener('click',async()=>{const name=$('persona-name').value.trim(),text=$('persona-text').value;if(!name){notice('先填人设名称。',true);return;}if(!text.trim()){notice('人设正文不能为空。',true);return;}const item=isNew?null:byId(current);if(!item&&lib().some(x=>x.name===name)){notice('已有同名人设。',true);return;}
 try{const saved=await act('savePersonaPreset',{id:item?.id,name,text,userPrefix:$('persona-user-prefix')?.value||'',userSuffix:$('persona-user-suffix')?.value||'',rawSystem:Boolean($('persona-raw-system')?.checked),expected_version:item?.version},$('save'));if(saved?.id){current=saved.id;isNew=false;dirty=false;foot();await api('refresh');}}catch{}});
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
