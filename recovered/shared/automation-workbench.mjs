// Maintained native-theme workbench and explicitly started model workers.
// No model requests, terminals, tests or external instances start merely by opening it.
const vscode=require('vscode');
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';


import { NativeTaskWorkers } from './collaboration-workers.mjs';
import { inspectFileMerge, executeFileMerge } from './collaboration-merge.mjs';
import { removeTaskWorktree, pruneWorktrees } from './collaboration-workspaces.mjs';
import { MCP_TUNNELS, MCP_TUNNEL_NAMES } from './automation-store.mjs';
import { canvasConsole, argPaths as cvArgPaths, toolKind as cvToolKind, describeCall as cvDescribeCall } from './canvas-console.mjs';
import { richAction, richLocalRoots, richCsp, richInjectAssets, richCodiconDir, richCodiconFace, pdfjsDir, resolveBrowserUrl } from './rich-media.mjs';
import { readJsonGuardedSync, withFileLockSync, mergeThreeWay, applyTeamTombstones, addTeamTombstone, capTeamChat, acquireFileLeaseSync, readFileLeaseSync } from './concurrency-runtime.mjs';
import { memberPromptLayer, memberRequestOptions, withFallbackModel, memberEffectiveParallel, memberParallelInfo, configureMemberLimitStore, MEMBER_REASONING_EFFORTS, mcpServerOf, toolCategory } from './member-custom.mjs';
import { loadPortsState, normalizeProviderConfig, checkFeed, effectiveMember, portsSnapshot, boardWrites, boardAppend, pushEvent, linked as portsLinked, reviewVerdicts, PROVIDER_TYPES, isProviderId, cleanVia as portsCleanVia } from './collab-ports.mjs';
import { cleanGraphGroups, mutateGraphPorts, buildMemberCatalog } from './node-graph-core.mjs';
import {
  createCollabAttachmentStore,
  createCollabInteractionBroker,
  listCollabSlashCommands,
  expandCustomSlashCommand,
  parseCollabGoalCommand,
  runCollabGoalCheck,
  buildCollabToolGroups,
  normalizeCollabSubagentOptions,
  isAiTitleEnabled,
  toggleAiTitleSetting,
  generateCollabAiTitle,
  openCollabTurnDiff,
  saveRecentTurnDiffs,
  runCollabMemberTurn
} from './collab-chat-parity.mjs';
import { formatAiPeerPromptEnvelope, extractAiPeerMetaFromTurn } from './allde-ai-bus.mjs';
import { TEAM_TOOL_DEFINITIONS } from './team-tools.mjs';
import { MEMBER_MEMORY_TOOL_NAME, MEMBER_MEMORY_TOOL_DEFINITION, readMemberMemory, clearMemberMemory, executeMemberMemoryTool, formatMemberMemoryPromptBlock } from './member-memory.mjs';

export function registerAutomationWorkbench(context,bridge,output){
  const service=bridge.automation,workers=new NativeTaskWorkers(service,bridge,output),staff=service.staff,panels=new Map(),standaloneCollabPanels=new Map();
  const allCollabPanels=()=>[panels.get('collaboration'),...[...standaloneCollabPanels.values()].map(x=>x.panel)].filter(Boolean);
  const allActivePanels=()=>[...panels.values(),...[...standaloneCollabPanels.values()].map(x=>x.panel)].filter(Boolean);
  /* rules-ws-v3: MCP 人设按当前隧道模式取 */
  service.tunnelProviderReader=()=>vscode.workspace.getConfiguration('allde').get('bridge.tunnelProvider','cloudflare');
  const taskService=id=>typeof id==='string'&&id.startsWith('staffjob_')?staff.facade:service;
  let rulesRecentRoots=null;
  const selected={rules:service.currentWorkspaceId(),collaboration:service.currentWorkspaceId(),persona:service.currentWorkspaceId()};
  const screens={rules:{viewType:'allde.rules',title:'规则中心',html:'rules.html',script:'rules.js'},collaboration:{viewType:'allde.collaboration',title:'团队协作',html:'collaboration.html',script:'collaboration.js'},persona:{viewType:'allde.personas',title:'人设库',html:'persona.html',script:'persona.js'}};
  const sharedActions=new Set(['refresh','selectWorkspace','addWorkspace']);
  const pageActions={rules:new Set(['selectGlobal','selectChat','savePreset','deletePreset','bindWorkspace','clearWorkspaceRules','exportRules','saveLibraryRule','deleteLibraryRule','savePersonaPreset','deletePersonaPreset','importPersonaFile','importRulesFile','updatePersonaStConfig','getPersonaStPreset','savePersonaStPreset','exportPersonaStPreset','previewRules']),persona:new Set(['savePersonaPreset','deletePersonaPreset','importPersonaFile','updatePersonaStConfig','getPersonaStPreset','savePersonaStPreset','exportPersonaStPreset','setSurfacePersona']),collaboration:new Set(['pickModelShared','modelConfigShared','teamOpenStandaloneChat','teamOpenPeerSession','teamChatSlot','teamPinTargets','teamMoreCmd','teamChatPersona','teamThreadNew','teamThreadRename','teamThreadDelete','teamCreate','teamRename','teamRemove','teamSetRoot','teamChatRoot','teamChatPerm','teamSandbox','teamRevealRoot','teamPermScope','teamSubView','teamSubSend','teamSubStop','teamOpenChat','saveEmployee','teamMemberMemory','setNativeTaskReviewRequired','resumeNative','openTaskDiff','previewLocalMerge','confirmLocalMerge','mergeTaskFiles','cleanupWorktrees','refreshCatalog','saveRole','startNative','confirmTask','cancelTask','teamLayout','teamEdge','teamDeleteMember','teamSend','teamStop','teamClearChat','teamDismissBlockedTasks','teamMemberSettings','teamMemberAvatar','teamDeleteSubagent','teamEdges','teamRules','portProvider','portProviderMove','portProviderDelete','portFeed','portUnfeed','portFeedMode','portBoardClear','portBoardAdd','teamGroups','teamCollapse','portProviderFlags','portFeedVia'])};
  // member-custom: what the 成员 page / canvas 「更多」 panel offers (MCP servers the host knows, reasoning efforts).
  function memberCatalog(){let servers=[];try{servers=(bridge.externalMcpHealth?.()||[]).map(h=>({id:String(h.id),state:h.state||''})).filter(h=>/^[a-z0-9_-]{1,64}$/i.test(h.id));}catch{}return buildMemberCatalog(servers);}
  function resolveCollabConvTitle(tid,ch,fallback='',teamObj=null,agentsList=null){
    try{
      const c=String(ch||'group'),t=teamObj||teamPeek(tid);
      if(c==='group')return String(t.groupTitle||'默认对话').trim()||'默认对话';
      if(c.startsWith('t:')){const th=(t.threads||[]).find(x=>'t:'+x.id===c);return String(th?.title||fallback||'新对话').trim()||'新对话';}
      if(c.startsWith('sub:')){const sa=(t.subagents||[]).find(x=>'sub:'+x.id===c);return String(sa?.name||fallback||'子代理').trim()||'子代理';}
      if(c.startsWith('dm:')){
        const raw=c.slice(3),ag=(agentsList||teamAgents(tid,t)).find(x=>x.id===raw||x.memberId===raw);
        if(ag?.name)return String(ag.name).trim();
        const mem=(staff.snapshot(tid)?.employees||[]).find(x=>x.id===raw||x.id===raw.split('~')[0]);
        if(mem?.name)return String(mem.name).trim();
      }
    }catch{}
    return String(fallback||'对话').trim()||'对话';
  }
  const snapshot=(page,wsOverride,standaloneChannel)=>{const wsId=(page==='collaboration'&&wsOverride)?wsOverride:selected[page];const base=service.snapshot(wsId);if(Array.isArray(base?.workspaces))base.workspaces=base.workspaces.filter(w=>!teamIsHome(w?.root));if(page==='rules'&&rulesRecentRoots&&Array.isArray(base?.workspaces))base.workspaces=base.workspaces.filter(w=>{try{return rulesRecentRoots.has(path.resolve(w.root).toLowerCase())||!!base.bindings?.[w.id];}catch{return false;}});const people=page==='collaboration'?staff.snapshot(wsId):null;if(people&&!people.error)people.employees=[...(people.employees||[]).map(normalizeLegacyChatMember),...tempMembers(people.employees)];if(people&&!people.error)for(const agent of base.agents){const employee=people.employees.find(item=>item.agentId===agent.id);if(employee){agent.employeeId=employee.id;agent.roleId=employee.roleId;}}const modelGroups=page==='rules'?(()=>{try{const list=context.globalState.get('allde.modelGroups.v1');return Array.isArray(list)?list.filter(g=>g&&typeof g.id==='string').map(g=>({id:g.id,name:String(g.alias||g.name||g.id)})):[];}catch{return [];}})():undefined;const teamSnap=people&&!people.error?teamSnapshot(wsId,standaloneChannel):null;const scopedTasks=(page==='collaboration'&&standaloneChannel&&teamSnap?(()=>{const tids=new Set((teamSnap.chat||[]).filter(m=>m.kind==='task'&&m.taskId).map(m=>m.taskId));return (base.tasks||[]).filter(t=>tids.has(t.id));})():base?.tasks);return {...base,...(scopedTasks!==undefined?{tasks:scopedTasks}:{}),nativeWorkers:workers.snapshot(),routingCatalog:workers.catalog,staff:people,team:teamSnap,page,...(page==='collaboration'?{workspaceId:wsId||'',teamCaps:ocTeamCaps,memberCatalog:memberCatalog(),teams:standaloneChannel?teamsList().filter(t=>t.id===wsId):teamsList(),teamId:wsId||''}:{}),...(modelGroups?{modelGroups}:{})};}; // AllDe p31: 把语音/MCP 可用状态带给协作页面
  const safePost=(p,m)=>{if(!p)return false;try{void Promise.resolve(p.webview.postMessage(m)).catch(()=>{});return true;}catch{return false;}};
  const postCollabScoped=(teamId,channel,msg)=>{const main=panels.get('collaboration');if(main&&(!teamId||selected.collaboration===teamId))safePost(main,msg);for(const entry of standaloneCollabPanels.values()){if(entry?.panel&&(!teamId||entry.teamId===teamId)&&(!channel||entry.channel===channel))safePost(entry.panel,msg);}};
  const dirtyPages=new Set();
  const postStandaloneCollab=(entry,force=false)=>{if(!entry?.panel)return;if(!force&&entry.panel.visible===false){entry.dirty=true;return;}entry.dirty=false;try{const nextTitle=resolveCollabConvTitle(entry.teamId,entry.channel,entry.title);if(nextTitle&&entry.panel.title!==nextTitle){entry.title=nextTitle;entry.panel.title=nextTitle;}safePost(entry.panel,{type:'state',value:snapshot('collaboration',entry.teamId,entry.channel)});safePost(entry.panel,{type:'canvasState',value:scopedCanvasSnapshot(entry.teamId,entry.channel,false)});}catch(error){safePost(entry.panel,{type:'error',message:error.message});}};
  const post=(page,force=false)=>{const panel=panels.get(page);if(panel){if(!force&&panel.visible===false){dirtyPages.add(page);}else{dirtyPages.delete(page);try{safePost(panel,{type:'state',value:snapshot(page)});if(page==='collaboration')safePost(panel,{type:'canvasState',value:canvasSnapshot(false)});}catch(error){safePost(panel,{type:'error',message:error.message});}}}if(page==='collaboration'){for(const entry of standaloneCollabPanels.values())postStandaloneCollab(entry,force);syncCollabSurfaceStatus();}};
  let postAllTimer=null;
  const postAll=()=>{if(postAllTimer){clearTimeout(postAllTimer);postAllTimer=null;}const pages=new Set(panels.keys());if(standaloneCollabPanels.size)pages.add('collaboration');for(const page of pages)post(page);if(!pages.has('collaboration'))syncCollabSurfaceStatus();};
  const schedulePostAll=(delay=120)=>{if((!panels.size&&!standaloneCollabPanels.size)||postAllTimer)return;postAllTimer=setTimeout(()=>{postAllTimer=null;postAll();},Math.max(120,Number(delay)||0));postAllTimer.unref?.();};
  let ocTeamCaps={voice:true,voiceTip:'',checked:true};
  const mergeTickets=new Map();
  // Team canvas + group chat + private chats + temporary subagents. Stored per workspace under globalStorage.
  // chat message: {id,time,from:'user'|'system'|memberId|'sub:<id>',kind,text,channel:'group'|'dm:<memberId>',to:[memberId] (private @, empty = everyone)}
  const teamDir=path.join(context.globalStorageUri.fsPath,'collab-team');const teamBusy=new Map(),teamCancel=new Map(),teamYield=new Map();
  workers.memberMemoryDir=teamDir;
  const collabAttStore=createCollabAttachmentStore(teamDir);
  const collabInteractions=createCollabInteractionBroker({onUpdate:()=>{syncCollabSurfaceStatus();postAll();},osNotify:ocOsNotify});
  const COLLAB_LAUNCH_AT=Date.now(),COLLAB_ST_FAILED=0,COLLAB_ST_COMPLETED=1,COLLAB_ST_IN_PROGRESS=2,COLLAB_ST_NEEDS_INPUT=3;
  const collabConvActivity=new Map(),collabPanelViews=new Map();
  const collabResourceByKey=new Map(),collabNativePendingByKey=new Map();
  function extractCollabFollowUpQuestion(rawText){
    const s=String(rawText||'').trim();if(!s)return '';
    const withoutCode=s.replace(/```[\s\S]*?```/g,'\n');
    const lines=withoutCode.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);if(!lines.length)return '';
    const candidates=[];
    for(const rawLine of lines.slice(-8)){
      const line=rawLine.replace(/[`*_#>]+/g,'').replace(/\s+/g,' ').trim();
      if(!line)continue;
      const parts=line.split(/(?<=[。！？!?])\s*/).map(x=>x.trim()).filter(Boolean);
      for(const part of parts){
        if(/https?:\/\/\S*\?/.test(part)&&!/[？]$/.test(part))continue;
        if(/[?？]["”’'）)\]]*$/.test(part)||/^(?:反问|询问|请问|请确认|需要确认)[:：]/.test(part)){
          candidates.push(part.replace(/^(?:反问|询问)[:：]\s*/,'').trim()||part);
        }
      }
    }
    if(!candidates.length)return '';
    return candidates[candidates.length-1].slice(0,200);
  }
  function resolveCollabResource(tid,ch,hintRes){
    const mk=tid+'|'+ch;
    if(typeof hintRes==='string'&&hintRes){collabResourceByKey.set(mk,hintRes);return hintRes;}
    const cached=collabResourceByKey.get(mk);if(cached)return cached;
    const map=globalThis.__ocCollabChatResourceMap;
    if(map&&typeof map.entries==='function'){
      const want=`collab:${tid}:${ch}`;
      for(const [res,k] of map.entries()){if(k===want){collabResourceByKey.set(mk,res);return res;}}
    }
    return '';
  }
  function refreshCollabNativePending(tid,ch,hintRes,attempt=0){
    const mk=tid+'|'+ch;
    const resStr=resolveCollabResource(tid,ch,hintRes);
    void Promise.resolve(vscode.commands.executeCommand('allde.chat.pendingConfirmations')).then(resp=>{
      const rec=collabConvActivity.get(collabConvMapKey(tid,ch));
      if(rec?.status!==COLLAB_ST_NEEDS_INPUT){collabNativePendingByKey.delete(mk);return;}
      const items=Array.isArray(resp?.items)?resp.items:[];
      const matched=resStr?items.filter(it=>String(it?.sessionResource||'')===resStr):[];
      if(!matched.length&&attempt<5){
        setTimeout(()=>refreshCollabNativePending(tid,ch,hintRes||resStr,attempt+1),220);
        return;
      }
      const busyHere=teamBusy.get(tid);
      const busyMatch=Boolean(busyHere&&String(busyHere.channel||'group')===String(ch||'group'));
      const memberId=(busyMatch&&(busyHere.memberId||busyHere.memberIds?.[0]||busyHere.members?.[0]?.id))||(String(ch).startsWith('dm:')?String(ch).slice(3):'');
      const memberName=(busyMatch&&(busyHere.name||busyHere.members?.[0]?.name))||'';
      const normalized=matched.map(it=>({
        id:String(it.id||''),
        source:'native',
        kind:it.kind==='question'?'question':'confirm',
        rawKind:String(it.kind||'confirm'),
        sessionResource:String(it.sessionResource||resStr),
        teamId:tid,
        channel:ch,
        memberId,
        memberName:memberName||'成员',
        title:String(it.title||'等待确认'),
        message:String(it.message||''),
        detail:String(it.detail||''),
        questions:Array.isArray(it.questions)?it.questions:[],
        customOptions:Boolean(it.customOptions),
        options:Array.isArray(it.options)?it.options:[],
        canAlwaysAllow:Boolean(it.canAlwaysAllow)
      }));
      const prevSig=JSON.stringify(collabNativePendingByKey.get(mk)||[]);
      const nextSig=JSON.stringify(normalized);
      if(normalized.length)collabNativePendingByKey.set(mk,normalized);else collabNativePendingByKey.delete(mk);
      if(prevSig!==nextSig){syncCollabSurfaceStatus();schedulePostAll(40);}
    }).catch(()=>{});
  }
  let lastCollabSurfaceSig='';
  const collabConvMapKey=(tid,ch)=>`${String(tid||'global')}::${String(ch||'group')}`;
  const collabConvResource=(tid,ch)=>`allde-collab://${encodeURIComponent(String(tid||'global'))}/${encodeURIComponent(String(ch||'group'))}`;
  const parseCollabResource=res=>{if(typeof res!=='string'||!res.startsWith('allde-collab://'))return null;const rest=res.slice('allde-collab://'.length);const slash=rest.indexOf('/');if(slash<=0)return null;try{return {teamId:decodeURIComponent(rest.slice(0,slash)),channel:decodeURIComponent(rest.slice(slash+1))};}catch{return null;}};
  function ensureCollabConvAct(tid,ch){
    const mk=collabConvMapKey(tid,ch);
    let rec=collabConvActivity.get(mk);
    if(!rec){rec={teamId:String(tid||'global'),channel:String(ch||'group'),createdAt:0,startedAt:0,endedAt:0,seq:0,status:undefined,hadReply:false,hadError:false,seenReqId:''};collabConvActivity.set(mk,rec);}
    return rec;
  }
  function touchCollabConvStart(tid,ch){
    const rec=ensureCollabConvAct(tid,ch),now=Date.now();
    rec.startedAt=now;rec.endedAt=0;rec.seq=(rec.seq||0)+1;rec.status=COLLAB_ST_IN_PROGRESS;rec.hadReply=false;rec.hadError=false;rec.seenReqId='';
    syncCollabSurfaceStatus();
  }
  function noteCollabConvMessage(tid,message){
    if(!message)return;
    const ch=String(message.channel||'group');
    const rec=ensureCollabConvAct(tid,ch);
    if(message.from==='user'){rec.seenReqId='';return;}
    if(message.from!=='system'&&message.kind==='chat'){rec.hadReply=true;return;}
    if(message.from==='system'&&/(回复失败|对话中断|执行中断|继续执行失败|压缩失败|失败：|卡住了，需要你处理)/.test(String(message.text||''))){
      rec.hadError=true;
      if(rec.status!==COLLAB_ST_IN_PROGRESS){
        const now=Date.now();rec.startedAt=rec.startedAt||now;rec.endedAt=now;rec.seq=(rec.seq||0)+1;rec.status=COLLAB_ST_FAILED;rec.seenReqId='';
      }
    }
  }
  function effectiveCollabConvState(tid,ch,teamObj=null,agentsList=null){
    const mk=collabConvMapKey(tid,ch),rec=collabConvActivity.get(mk);
    const busy=teamBusy.get(tid);
    const nativePend=(collabNativePendingByKey.get(tid+'|'+String(ch||'group'))||[]).length>0;
    const pend=rec?.status===COLLAB_ST_NEEDS_INPUT||nativePend||(collabInteractions.listForTeam(tid)||[]).some(p=>String(p?.channel||'group')===String(ch||'group'));
    const isBusyHere=!pend&&(Boolean(busy&&String(busy.channel||'group')===String(ch||'group'))||rec?.status===COLLAB_ST_IN_PROGRESS);
    const status=pend?COLLAB_ST_NEEDS_INPUT:isBusyHere?COLLAB_ST_IN_PROGRESS:rec?.status;
    const startedAt=rec?.startedAt||(isBusyHere||pend?Date.now():0);
    const endedAt=rec?.endedAt||0;
    const createdAt=rec?.createdAt||0;
    const seq=rec?.seq||0;
    const lastRequestId=`${tid}:${ch}:${seq}:${status??''}`;
    const live=status===COLLAB_ST_IN_PROGRESS||status===COLLAB_ST_NEEDS_INPUT||[createdAt,startedAt,endedAt].some(t=>typeof t==='number'&&t>=COLLAB_LAUNCH_AT);
    let color='';
    if(live){
      if(status===COLLAB_ST_NEEDS_INPUT){if(rec)rec.seenReqId='';color='amber';}
      else if(status===COLLAB_ST_IN_PROGRESS){if(rec)rec.seenReqId='';color='yellow';}
      else if(status===COLLAB_ST_FAILED||status===COLLAB_ST_COMPLETED){
        if(rec?.seenReqId!==lastRequestId)color=status===COLLAB_ST_FAILED?'red':'green';
      }
    }
    return {
      resource:collabConvResource(tid,ch),
      id:`collab:${tid}:${ch}`,
      label:resolveCollabConvTitle(tid,ch,'团队协作',teamObj,agentsList),
      phase:color||'',
      status,
      color,
      running:color==='yellow',
      timing:{created:createdAt,lastRequestStarted:startedAt,lastRequestEnded:endedAt},
      lastRequestId
    };
  }
  function isCollabConvForegroundLocal(tid,ch){
    if(!vscode.window?.state?.focused)return false;
    for(const [vt,v] of collabPanelViews){
      if(!v?.visible||v.page!=='chat')continue;
      if(String(v.teamId||'')===String(tid||'')&&String(v.channel||'group')===String(ch||'group')){
        const pnl=vt==='allde.collaboration'?panels.get('collaboration'):[...standaloneCollabPanels.values()].find(e=>e.viewType===vt)?.panel;
        if(pnl?.visible)return true;
      }
    }
    return false;
  }
  function finishCollabConvTurn(tid,ch,cancelled=false){
    const rec=ensureCollabConvAct(tid,ch),now=Date.now();
    rec.startedAt=rec.startedAt||now;rec.endedAt=now;rec.seq=(rec.seq||0)+1;
    if(rec.hadError)rec.status=COLLAB_ST_FAILED;
    else if(!cancelled)rec.status=COLLAB_ST_COMPLETED;
    else rec.status=undefined;
    if(isCollabConvForegroundLocal(tid,ch)){
      const st=effectiveCollabConvState(tid,ch);
      rec.seenReqId=st.lastRequestId;
    }
    syncCollabSurfaceStatus();
  }
  function setTeamBusyState(tid,info){
    const prev=teamBusy.get(tid);
    const ch=String(info?.channel||prev?.channel||'group');
    if(!prev||String(prev.channel||'group')!==ch){
      const curRec=collabConvActivity.get(collabConvMapKey(tid,ch));
      if(curRec?.status!==COLLAB_ST_NEEDS_INPUT)touchCollabConvStart(tid,ch);
    }
    teamBusy.set(tid,{...info,channel:ch});
    syncCollabSurfaceStatus();
  }
  function clearTeamBusyState(tid,cancelled=false){
    const prev=teamBusy.get(tid);
    teamBusy.delete(tid);
    if(prev?.channel){
      finishCollabConvTurn(tid,prev.channel,cancelled);
    }else{
      syncCollabSurfaceStatus();
    }
  }
  function buildCollabConvStatesForTeam(tid,value,cachedAgents=null){
    const out={};
    const chSet=new Set(['group',...(value?.threads||[]).map(t=>'t:'+t.id),...(value?.subagents||[]).map(s=>'sub:'+s.id)]);
    const agents=cachedAgents||(()=>{try{return teamAgents(tid,value);}catch{return [];}})();
    for(const a of agents)if(a?.id)chSet.add('dm:'+a.id);
    for(const rec of collabConvActivity.values())if(rec.teamId===tid)chSet.add(rec.channel);
    const busy=teamBusy.get(tid);if(busy?.channel)chSet.add(busy.channel);
    for(const p of collabInteractions.listForTeam(tid)||[])if(p?.channel)chSet.add(p.channel);
    for(const [mk,list] of collabNativePendingByKey.entries()){
      if(mk.startsWith(tid+'|')&&Array.isArray(list)&&list.length)chSet.add(mk.slice(tid.length+1));
    }
    for(const ch of chSet){
      const st=effectiveCollabConvState(tid,ch,value,agents);
      if(st.color||st.running)out[ch]={color:st.color,running:st.running,status:st.status};
    }
    return out;
  }
  function getCollabSurfaceStatus(){
    const anyPanelOpen=panels.has('collaboration')||standaloneCollabPanels.size>0;
    const keys=new Set();
    for(const [mk] of collabConvActivity)keys.add(mk);
    for(const [tid,b] of teamBusy)keys.add(collabConvMapKey(tid,b?.channel||'group'));
    for(const t of (() => { try { return teamsList(); } catch { return []; } })()){
      for(const p of collabInteractions.listForTeam(t.id)||[])keys.add(collabConvMapKey(t.id,p.channel||'group'));
    }
    for(const [mk,list] of collabNativePendingByKey.entries()){
      if(!Array.isArray(list)||!list.length)continue;
      const sep=mk.indexOf('|');if(sep<0)continue;
      keys.add(collabConvMapKey(mk.slice(0,sep),mk.slice(sep+1)));
    }
    for(const entry of standaloneCollabPanels.values())keys.add(collabConvMapKey(entry.teamId,entry.channel));
    const sessions=[];
    const allRes=[];
    const teamCache=new Map(),agentsCache=new Map();
    for(const mk of keys){
      const sep=mk.indexOf('::');if(sep<0)continue;
      const tid=mk.slice(0,sep),ch=mk.slice(sep+2);
      let tObj=teamCache.get(tid);
      if(tObj===undefined){try{tObj=teamPeek(tid);}catch{tObj=null;}teamCache.set(tid,tObj);}
      let aList=agentsCache.get(tid);
      if(aList===undefined){try{aList=tObj?teamAgents(tid,tObj):[];}catch{aList=[];}agentsCache.set(tid,aList);}
      const st=effectiveCollabConvState(tid,ch,tObj,aList);
      allRes.push(st.resource);
      if(st.status!==undefined)sessions.push(st);
    }
    const mainView=collabPanelViews.get('allde.collaboration');
    const mainActive=(mainView?.visible&&mainView.page==='chat'&&mainView.channel)?[collabConvResource(mainView.teamId||selected.collaboration,mainView.channel)]:[];
    const bindings={
      'allde.collaboration':{resources:allRes,activeResources:mainActive}
    };
    for(const entry of standaloneCollabPanels.values()){
      if(!entry?.viewType)continue;
      const res=collabConvResource(entry.teamId,entry.channel);
      const sv=collabPanelViews.get(entry.viewType);
      const active=(!sv||sv.page==='chat')?[res]:[];
      bindings[entry.viewType]={resources:[res],activeResources:active};
    }
    return {source:'collaboration',panelOpen:anyPanelOpen,sessions,bindings};
  }
  function syncCollabSurfaceStatus(force=false){
    try{
      const payload=getCollabSurfaceStatus();
      const sig=JSON.stringify(payload);
      if(!force&&sig===lastCollabSurfaceSig)return;
      lastCollabSurfaceSig=sig;
      Promise.resolve(vscode.commands.executeCommand('allde.workbench.syncSurfaceStatus',payload)).catch(()=>{});
    }catch{}
  }
  globalThis.__ocMarkCollabSurfaceSeen=(items=[])=>{
    if(!Array.isArray(items)||!items.length)return false;
    let changed=false;
    for(const it of items){
      const parsed=parseCollabResource(it?.resource);
      if(!parsed)continue;
      const rec=collabConvActivity.get(collabConvMapKey(parsed.teamId,parsed.channel));
      const reqId=typeof it?.lastRequestId==='string'?it.lastRequestId:'';
      if(rec&&reqId&&rec.seenReqId!==reqId){rec.seenReqId=reqId;changed=true;}
    }
    if(changed)schedulePostAll(20);
    return changed;
  };
  function yieldStateOf(id){let y=teamYield.get(id);if(!y){y={yieldRequested:false};teamYield.set(id,y);}return y;}
  /* member-parallel-unlimited-20261124: 成员并行上限默认不限；只有模型真的拒绝并发（429 / 并发 / 限流）时才学到上限，按模型存这里（source=detected + 时间），不改成员自己的设置 */
  const memberLimitFile=path.join(teamDir,'member-limits.json');try{configureMemberLimitStore({load:()=>{try{return JSON.parse(fs.readFileSync(memberLimitFile,'utf8'));}catch{return null;}},save:v=>{try{fs.mkdirSync(teamDir,{recursive:true});const tmp=memberLimitFile+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(v,null,2));fs.renameSync(tmp,memberLimitFile);}catch{}},onDetect:info=>{try{output.appendLine(info.relaxed?`[team] 模型 ${info.key} 一段时间没再被限流，实测并行上限放宽到 ${info.limit}。`:`[team] 模型 ${info.key} 拒绝了并发请求（429/限流），实测并行上限记为 ${info.limit}；超出的调用排队重试。`);}catch{}try{setTimeout(()=>postAll(),0);}catch{}}});}catch{}
  const SUB_DEFAULT_MAX=3;/* unlimit-2: 不限每轮回复次数（原 16）、点名链深度（原 5）、子代理数量上限（原 8） */
  const teamFile=id=>path.join(teamDir,String(id||'global').replace(/[^a-zA-Z0-9_-]/g,'_')+'.json');
  /* hark-r4-20261129: 跨窗口运行租约——同一团队同一时间只在一个窗口里跑（文件里记 窗口令牌+进程号+心跳时间；没心跳 30 秒或进程已退出即视为释放）。
     另一个窗口发消息时先进聊天记录，等那边跑完再处理；直接启动则拒绝。 */
  const teamLeaseFile=id=>teamFile(id).replace(/\.json$/,'.run-lease'),teamLeaseToken='w'+process.pid+'-'+crypto.randomUUID().slice(0,8),teamLeases=new Map(),teamLeaseRefs=new Map(),TEAM_LEASE_TTL=30000;
  function teamLeaseElsewhere(id){try{const h=readFileLeaseSync(teamLeaseFile(id),{ttlMs:TEAM_LEASE_TTL});return h&&h.token!==teamLeaseToken?h:null;}catch{return null;}}
  function teamBusyAny(id){const local=teamBusy.get(id);if(local)return local;if(teamLeases.has(id))return {memberId:null,name:'团队',channel:teamLeases.get(id).channel||''};const h=teamLeaseElsewhere(id);return h?{memberId:null,name:'另一个窗口',channel:h.channel||'',remote:true}:null;}
  function teamLeaseTake(id,channel){if(teamLeases.has(id)){teamLeaseRefs.set(id,(teamLeaseRefs.get(id)||1)+1);return;}const got=acquireFileLeaseSync(teamLeaseFile(id),{token:teamLeaseToken,ttlMs:TEAM_LEASE_TTL,info:{team:String(id),channel:String(channel||'')}});if(!got.ok)throw Error('这个团队正在另一个 AllDe 窗口里运行，等那边这一轮结束（或在那个窗口点「停止」）再发。');got.channel=String(channel||'');teamLeases.set(id,got);teamLeaseRefs.set(id,1);}
  function teamLeaseDrop(id){const next=(teamLeaseRefs.get(id)||1)-1;if(next>0){teamLeaseRefs.set(id,next);return;}teamLeaseRefs.delete(id);const l=teamLeases.get(id);teamLeases.delete(id);try{l?.release();}catch{}}
  /* collab-v4: 团队是独立的清单 collab-team/teams.json = {v:2,list:[{id,name,root,createdAt}],current}，跟规则中心的工作区无关。
     团队可以随便新建、改名、换工作区、删除；工作区只是「默认在哪个文件夹干活」，改它不影响别的。
     内部每个新团队仍挂一个空目录 collab-team/homes/<id>（成员/任务按它记），规则中心里不显示这些目录。 */
  const teamsMetaFile=path.join(teamDir,'teams.json'),homesDir=path.join(teamDir,'homes');
  function teamIsHome(root){try{const r=path.resolve(String(root||''));return r.toLowerCase().startsWith(path.resolve(homesDir).toLowerCase()+path.sep);}catch{return false;}}
  function teamsRegSave(v){fs.mkdirSync(teamDir,{recursive:true});const tmp=teamsMetaFile+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(v));fs.renameSync(tmp,teamsMetaFile);}
  let teamsRegCache=null;
  function teamsReg(){let st=null;try{st=fs.statSync(teamsMetaFile);}catch{}if(st&&teamsRegCache&&teamsRegCache.m===st.mtimeMs)return teamsRegCache.v;
    /* hark-teams-busy-20261129: 文件被占用（杀软/同步盘/另一窗口正在替换）时读失败不能当成「没有清单」——那样会按工作区重建并覆盖团队列表。
       只有文件确实不存在才迁移重建；其他读/解析失败先短暂重试，仍失败就用上次缓存（没有缓存时只在内存里给一份临时列表，不写盘）。 */
    let v={},readFailed=false;for(let attempt=0;attempt<4;attempt++){try{v=JSON.parse(fs.readFileSync(teamsMetaFile,'utf8'))||{};readFailed=false;break;}catch(error){if(error?.code==='ENOENT'){v={};readFailed=false;break;}readFailed=true;if(attempt<3)try{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,40*(attempt+1));}catch{}}}
    if(readFailed){if(teamsRegCache)return teamsRegCache.v;let cur='global';try{cur=service.currentWorkspaceId()||'global';}catch{}return {v:2,list:[{id:cur,name:'默认团队',root:'',createdAt:''}],current:cur,unreadable:true};}
    if(v&&v.v===2&&Array.isArray(v.list)){const list=v.list.filter(t=>t&&typeof t.id==='string'&&t.id).map(t=>({id:t.id,name:String(t.name||'团队').slice(0,60),root:typeof t.root==='string'?t.root:'',createdAt:typeof t.createdAt==='string'?t.createdAt:''}));const out={v:2,list,current:list.some(t=>t.id===v.current)?v.current:(list[0]?.id||'')};teamsRegCache={m:st?.mtimeMs,v:out};return out;}
    // 迁移：旧清单（names/roots/hidden）或没有清单 → 之前所有没隐藏的团队都保留（当前的排第一）
    const o=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{},names=o(v.names),roots=o(v.roots),hidden=new Set(Array.isArray(v.hidden)?v.hidden:[]);let ws=[];try{ws=service.workspaces()||[];}catch{}
    const list=[],now=new Date().toISOString(),add=(id,name,root)=>{if(!id||hidden.has(id)||list.some(t=>t.id===id))return;list.push({id,name:String(name||'团队').slice(0,60),root:root||'',createdAt:now});};
    let cur='global';try{cur=service.currentWorkspaceId()||'global';}catch{}const cw=ws.find(x=>x.id===cur);
    add(cur,names[cur]||'默认团队',roots[cur]||(cw&&!teamIsHome(cw.root)?String(cw.root):''));
    for(const w of ws)if(w?.id)add(w.id,names[w.id]||w.name,roots[w.id]||(teamIsHome(w.root)||!w.root?'':String(w.root)));
    if(!list.length)list.push({id:'global',name:'默认团队',root:'',createdAt:now});
    const out={v:2,list,current:list[0].id};try{teamsRegSave(out);}catch{}teamsRegCache=null;return out;}
  function teamsRegUpdate(fn){/* hark-r3-20261129: 在文件锁里重新读盘再改（不用可能过期的缓存），读不出就不写 */return withFileLockSync(teamsMetaFile,()=>{teamsRegCache=null;if(readJsonGuardedSync(teamsMetaFile).state==='bad')throw Error('团队列表文件暂时读不出（可能被其他程序占用），为避免覆盖已有团队，本次未保存；请稍后重试。');const cur=teamsReg();if(cur.unreadable)throw Error('团队列表文件暂时读不出（可能被其他程序占用），为避免覆盖已有团队，本次未保存；请稍后重试。');const reg=JSON.parse(JSON.stringify(cur));fn(reg);teamsRegSave(reg);teamsRegCache=null;return reg;});}
  function teamsList(){return teamsReg().list.map(t=>({...t,hasData:fs.existsSync(teamFile(t.id))}));}
  function teamSelect(id){if(!teamsReg().list.some(t=>t.id===id))throw Error('团队不存在（可能已删除）。');selected.collaboration=id;try{teamsRegUpdate(r=>{r.current=id;});}catch{}}
  try{const reg=teamsReg();selected.collaboration=reg.current||'';}catch{}
  const avatarFile=path.join(teamDir,'avatars.json');let avatarCache=null;
  function teamAvatars(){try{const st=fs.statSync(avatarFile);if(avatarCache&&avatarCache.mtime===st.mtimeMs)return avatarCache.map;const v=JSON.parse(fs.readFileSync(avatarFile,'utf8'));const map=v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).filter(([k,u])=>typeof u==='string'&&u.startsWith('data:image/'))):{};avatarCache={mtime:st.mtimeMs,map};return map;}catch{return {};}}
  function teamAvatarSet(memberId,url){/* hark-r3-20261129: 头像文件读不出时 teamAvatars() 会返回空表，不能拿它覆盖 */const cur=readJsonGuardedSync(avatarFile);if(cur.state==='bad')throw Error('头像文件暂时读不出（'+avatarFile+'），为避免覆盖其他成员头像本次未保存；请稍后重试。');avatarCache=null;const map={...teamAvatars()};if(url)map[memberId]=url;else{if(!(memberId in map))return;delete map[memberId];}fs.mkdirSync(teamDir,{recursive:true});const tmp=avatarFile+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(map));fs.renameSync(tmp,avatarFile);avatarCache=null;}
  /* collab-nodes: 画布节点全部平级、互相独立。value.nodes = {节点ID:{x,y,memberId}}，成员只决定节点长什么样、用什么配置。
     老数据（nodes[成员ID] + copies['成员ID~xxxx']，连线 from/to=成员ID）在 teamNodesMigrate 里原样搬过来：节点 ID 不变、副本变成普通节点、连线补上 fromNode/toNode。 */
  const teamCopyKey=k=>typeof k==='string'&&/^[^~]+~[A-Za-z0-9_-]{1,24}$/.test(k);
  const teamBaseId=k=>String(k).split('~')[0];
  const teamEndKey=(e,side)=>e[side+'Node']||e[side];
  const teamNodeKeyOk=k=>typeof k==='string'&&k.length>0&&k.length<=120;
  /** 老格式 → 新格式（不丢数据）：nodes[k] 补 memberId；copies 并进 nodes；连线 fromNode/toNode 必填（缺省 = 那位成员的节点）。 */
  function teamNodesMigrate(rawNodes,rawCopies,rawEdges){const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{},nodes={};
    for(const src of [obj(rawNodes),obj(rawCopies)])for(const [k,p] of Object.entries(src)){if(!teamNodeKeyOk(k)||nodes[k]||!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;nodes[k]={x:p.x,y:p.y,memberId:typeof p.memberId==='string'&&p.memberId?p.memberId:teamBaseId(k)};}
    const firstOf=mid=>nodes[mid]&&nodes[mid].memberId===mid?mid:Object.keys(nodes).find(k=>nodes[k].memberId===mid);
    const edges=(Array.isArray(rawEdges)?rawEdges:[]).filter(e=>e&&typeof e==='object').map(e=>{const fn=e.fromNode&&nodes[e.fromNode]?e.fromNode:(firstOf(e.from)||e.fromNode||e.from),tn=e.toNode&&nodes[e.toNode]?e.toNode:(firstOf(e.to)||e.toNode||e.to);return {...e,from:nodes[fn]?.memberId||e.from,to:nodes[tn]?.memberId||e.to,fromNode:fn,toNode:tn};});
    return {nodes,edges};}
  const teamNodeMember=(value,k)=>value.nodes?.[k]?.memberId||teamBaseId(k);
  function teamNodeExists(value,k){return !!value.nodes?.[k];}
  /** 这位成员在画布上的所有节点 */
  function teamMemberNodes(value,memberId){return Object.keys(value.nodes||{}).filter(k=>value.nodes[k].memberId===memberId);}
  function teamOnCanvas(value,memberId){return !!value.nodes?.[memberId]||teamMemberNodes(value,memberId).length>0;}
  /** 成员的位置 = 它最靠上（同高最靠左）的节点，用来挑组长 */
  function teamMemberPos(value,memberId){if(value.nodes?.[memberId])return value.nodes[memberId];let best=null;for(const k of teamMemberNodes(value,memberId)){const p=value.nodes[k];if(!best||p.y<best.y||p.y===best.y&&p.x<best.x)best=p;}return best;}
  /** 接收方传成员 ID（老接口 / MCP）时，落到这位成员的第一个节点 */
  function teamResolveNode(value,k){k=String(k||'');if(value.nodes?.[k])return k;const ks=teamMemberNodes(value,k);return ks.includes(k)?k:ks[0]||'';}
  /* 删一个节点只删它自己和接在它上面的线；同一成员的其他节点、成员本身都不动 */
  function teamDropNode(value,k){value.edges=value.edges.filter(e=>teamEndKey(e,'from')!==k&&teamEndKey(e,'to')!==k);if(value.feeds)value.feeds=value.feeds.filter(f=>f.to!==k&&f.from!==k);delete value.nodes[k];}
  function teamEdgeRecord(value,fromKey,toKey,type){return {from:teamNodeMember(value,fromKey),to:teamNodeMember(value,toKey),type,fromNode:fromKey,toNode:toKey};}
  /** 两个节点之间已有的线（不分方向） */
  const teamSamePair=(e,a,b)=>{const f=teamEndKey(e,'from'),t=teamEndKey(e,'to');return f===a&&t===b||f===b&&t===a;};
  /** 管理关系按节点判环（同一成员的两个节点可以互为上下级，但节点之间不能成环） */
  function teamManageReach(edges,a,b,seen=new Set()){return a===b||!seen.has(a)&&(seen.add(a),edges.some(e=>e.type==='manage'&&teamEndKey(e,'from')===a&&teamManageReach(edges,teamEndKey(e,'to'),b,seen)));}
  const teamPeekCache=new Map();
  function teamPeek(id){
    const file=teamFile(id);
    let mtimeMs=-1,size=-1;
    try{const st=fs.statSync(file);mtimeMs=st.mtimeMs;size=st.size;}catch{}
    const cached=teamPeekCache.get(id);
    if(cached&&cached.file===file&&cached.mtimeMs===mtimeMs&&cached.size===size)return cached.value;
    const value=teamLoadRaw(id);
    if(!value?.__unreadable)teamPeekCache.set(id,{file,mtimeMs,size,value});
    return value;
  }
  function teamLoad(id){const out=teamLoadRaw(id);Object.defineProperty(out,'__id',{value:id,enumerable:false});teamSetBase(out,out);return out;}
  /* hark-r3-20261129: 每次读团队数据都记下「读到时的样子」（__base），保存时在文件锁里重新读盘、三方合并：别的窗口/别的代码路径在这期间写进来的消息、对话、设置都保留；
     读不出（被占用/损坏）时标记 __unreadable，teamSave 拒绝写，绝不把读失败当成空团队覆盖聊天。 */
  function teamSetBase(value,src){try{Object.defineProperty(value,'__base',{value:JSON.parse(JSON.stringify(src)),enumerable:false,configurable:true,writable:true});}catch{}}
  function teamUnreadableError(id,error){return Error('团队数据文件暂时读不出（'+(error?.code||error?.message||'未知错误')+'：'+teamFile(id)+'），为避免覆盖已有聊天记录，本次未保存；请稍后重试，或检查文件是否被其他程序占用/损坏。');}
  function teamLoadRaw(id,read){const got=read||readJsonGuardedSync(teamFile(id));let v={};if(got.state==='ok'&&got.value&&typeof got.value==='object')v=got.value;else if(got.state==='bad'){try{output.appendLine('[team] '+teamUnreadableError(id,got.error).message);}catch{}}const out=teamLoadRawFrom(v);if(got.state==='bad')Object.defineProperty(out,'__unreadable',{value:got.error||true,enumerable:false,configurable:true});return out;}
  function teamLoadRawFrom(v){
    const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)?x:{};
    const mig=teamNodesMigrate(v.nodes,v.copies,v.edges);
    /* collab-instances: 老会话（按成员 ID 记的发言 / 私聊 / @）归到这位成员最早的那个节点；成员 ID 本身就是节点时不用动 */
    const firstNode={};for(const [k,n] of Object.entries(mig.nodes))if(n&&n.memberId&&!(n.memberId in firstNode))firstNode[n.memberId]=k;
    const adopt=x=>typeof x==='string'&&!mig.nodes[x]&&firstNode[x]?firstNode[x]:x;
    const chatIn=(Array.isArray(v.chat)?v.chat:[]).map(m=>{const ch=m.channel||'group';return {...m,from:adopt(m.from),channel:ch.startsWith('dm:')?'dm:'+adopt(ch.slice(3)):ch,to:Array.isArray(m.to)?m.to.map(adopt):[]};});
    return {nodes:mig.nodes,edges:mig.edges,chat:chatIn,taskSeen:obj(v.taskSeen),rules:typeof v.rules==='string'?v.rules.slice(0,4000):'',settings:obj(v.settings),chatPerms:Object.fromEntries(Object.entries(obj(v.chatPerms)).filter(([k,m])=>typeof k==='string'&&k.length<120&&CHAT_PERM_MODES.includes(m)).slice(0,400)),chatRoots:Object.fromEntries(Object.entries(obj(v.chatRoots)).filter(([k,r])=>typeof k==='string'&&k.length<120&&typeof r==='string'&&r.length<1000).slice(0,400)),chatTools:Array.isArray(v.chatTools)?v.chatTools.filter(x=>typeof x==='string'&&x.length<200).slice(0,800):[],chatToolsOff:Array.isArray(v.chatToolsOff)?v.chatToolsOff.filter(x=>typeof x==='string'&&x.length<200).slice(0,800):[],subagents:Array.isArray(v.subagents)?v.subagents.map(x=>x&&typeof x==='object'?{...x,parentId:adopt(x.parentId)}:x):[],mode:['leader','all','council','best'].includes(v.mode)?v.mode:'leader',groups:teamGroupsClean(v.groups),threads:teamThreadsClean(v.threads),groupTitle:typeof v.groupTitle==='string'?v.groupTitle.slice(0,80):'',groupHidden:!!v.groupHidden,collapsed:(Array.isArray(v.collapsed)?v.collapsed:[]).filter(x=>typeof x==='string'&&x.length<120).slice(0,500),...loadPortsState(v),
      /* session-cfg-20261127: 对话配置快照（工作区 chatRoots / 权限 chatPerms 已有；新增 隔离沙箱 chatSandbox、人设 chatPersona、固定时间 chatCfgAt）与团队的「外部」配置 draft */
      chatSandbox:Object.fromEntries(Object.entries(obj(v.chatSandbox)).filter(([k,b])=>typeof k==='string'&&k.length<120&&typeof b==='boolean').slice(0,400)),
      chatPersona:Object.fromEntries(Object.entries(obj(v.chatPersona)).filter(([k,p])=>typeof k==='string'&&k.length<120&&typeof p==='string'&&p.length<200).slice(0,400)),
      chatPermRules:Object.fromEntries(Object.entries(obj(v.chatPermRules)).filter(([k,r])=>typeof k==='string'&&k.length<120&&r&&typeof r==='object'&&!Array.isArray(r)).slice(0,400)),
      chatSubagents:Object.fromEntries(Object.entries(obj(v.chatSubagents)).filter(([k,s])=>typeof k==='string'&&k.length<120&&s&&typeof s==='object'&&!Array.isArray(s)).map(([k,s])=>[k,normalizeCollabSubagentOptions(s)]).slice(0,400)),
      chatUsage:Object.fromEntries(Object.entries(obj(v.chatUsage)).filter(([k,u])=>typeof k==='string'&&k.length<120&&u&&typeof u==='object'&&!Array.isArray(u)).slice(0,400)),
      chatContextCheckpoints:Object.fromEntries(Object.entries(obj(v.chatContextCheckpoints)).filter(([k,c])=>typeof k==='string'&&k.length<120&&c&&typeof c==='object').slice(0,200)),
      chatCheckpoints:Object.fromEntries(Object.entries(obj(v.chatCheckpoints)).filter(([k,c])=>typeof k==='string'&&k.length<120&&c&&typeof c==='object').slice(0,120)),
      chatCollabCfg:Object.fromEntries(Object.entries(obj(v.chatCollabCfg)).filter(([k,c])=>typeof k==='string'&&k.length<120&&c&&typeof c==='object'&&!Array.isArray(c)).slice(0,400)),
      chatCfgAt:Object.fromEntries(Object.entries(obj(v.chatCfgAt)).filter(([k,t])=>typeof k==='string'&&k.length<120&&Number.isFinite(t)).slice(0,600)),
      draft:(d=>({root:typeof d.root==='string'&&d.root.length<1000?d.root:'',perm:CHAT_PERM_MODES.includes(d.perm)?d.perm:'',...(typeof d.sandbox==='boolean'?{sandbox:d.sandbox}:{}),...(d.subagents&&typeof d.subagents==='object'?{subagents:normalizeCollabSubagentOptions(d.subagents)}:{})}))(obj(v.draft)),
      cfgFrozenV1:v.cfgFrozenV1===1?1:0,
      /* hark-r4-20261129: 删除记录（已删对话/清空的频道/已删子代理），合并时用来挡住别的窗口带回的旧数据 */
      ...(obj(v.tombstones)&&Object.keys(obj(v.tombstones)).length?{tombstones:JSON.parse(JSON.stringify(obj(v.tombstones)))}:{})};}
  /* collab-v3: 一个团队可以开多个对话（像 Chat 一样）。默认对话的频道是 'group'，其余是 't:<id>'。 */
  function teamThreadsClean(list){if(!Array.isArray(list))return [];const out=[],seen=new Set();for(const t of list.slice(0,300)){if(!t||typeof t!=='object')continue;const id=String(t.id||'');if(!/^[a-z0-9]{6,24}$/.test(id)||seen.has(id))continue;seen.add(id);out.push({id,title:String(t.title||'').trim().slice(0,80),createdAt:typeof t.createdAt==='string'?t.createdAt:new Date().toISOString()});}return out;}
  const isGroupCh=ch=>ch==='group'||/^t:[a-z0-9]{6,24}$/.test(String(ch||''));
  /** 画布分组（ComfyUI 式 Group）：只存框的位置、大小、标题和颜色。 */
  function teamGroupsClean(list){return cleanGraphGroups(list);}
  function teamSave(id,value){if(value?.__unreadable)throw teamUnreadableError(id,value.__unreadable);fs.mkdirSync(teamDir,{recursive:true});const file=teamFile(id);
    withFileLockSync(file,()=>{
      const disk=readJsonGuardedSync(file);if(disk.state==='bad')throw teamUnreadableError(id,disk.error);
      let merged=value;
      if(disk.state==='ok'&&disk.value&&typeof disk.value==='object'){const theirs=teamLoadRawFrom(disk.value),base=value.__base||{};const plain=JSON.parse(JSON.stringify(value));merged=mergeThreeWay(base,plain,theirs)||plain;if(!Array.isArray(merged.chat))merged.chat=plain.chat||[];if(!Array.isArray(merged.subagents))merged.subagents=plain.subagents||[];}
      if(merged===value)merged=JSON.parse(JSON.stringify(value));applyTeamTombstones(merged);/* hark-r4-20261129: 已删的对话/子代理、清空前的消息不会被旧快照带回来 */
      if(Array.isArray(merged.edges)&&merged.edges.length>1){const dedup=[];for(let i=merged.edges.length-1;i>=0;i--){const e=merged.edges[i],fn=e?.fromNode||e?.from,tn=e?.toNode||e?.to;if(!fn||!tn||dedup.some(x=>teamSamePair(x,fn,tn)))continue;dedup.push(e);}merged.edges=dedup.reverse();}
      teamCapChat(id,merged);for(const s of merged.subagents||[])if(Array.isArray(s?.history)){const h=[];for(const item of s.history){const prev=h.at(-1);if(prev&&prev.role===item?.role&&prev.text===item?.text){h[h.length-1]={...prev,...item};continue;}h.push(item);}s.history=h.length>40?h.slice(-40):h;}
      const tmp=file+'.'+process.pid+'.'+crypto.randomUUID().slice(0,8)+'.tmp';fs.writeFileSync(tmp,JSON.stringify(merged));fs.renameSync(tmp,file);
      if(merged!==value){for(const k of Object.keys(value))if(!(k in merged))delete value[k];Object.assign(value,merged);}
      teamSetBase(value,value);
      teamPeekCache.delete(id);
    },{onTimeout:()=>{try{output.appendLine('[team] 团队数据锁等待超时，按合并方式继续写入：'+file);}catch{}}});
    try{canvasConsole.notifyChat(id);}catch{}}
  /* hark-r3-20261129: 聊天裁剪保留「未读」：群聊里还有 MCP 成员（chat_read/chat_wait 游标）没读到的消息不删，优先删已读/非群聊的老消息；
     只有积压超过硬上限（3000）才不得不删最老的。 */
  function teamCapChat(id,value){const chat=value.chat;if(!Array.isArray(chat)||chat.length<=1500)return;
    /* hark-r4-20261129: 认领了还没做完的（值守接单）、值守还没接的用户消息永不裁剪；MCP 成员还没读到的群聊只在超过硬上限时才删 */
    let unreadAfter=null,held=new Set();try{unreadAfter=canvasConsole.oldestReaderCursorTime?.(id)??null;}catch{}try{held=new Set(canvasConsole.protectedMessageIds?.(id)||[]);}catch{}
    const isGroup=m=>(m.channel||'group')==='group'&&!(m.to||[]).length&&!m.fold&&m.kind!=='stream';
    value.chat=capTeamChat(chat,{soft:1500,hard:3000,keep:m=>held.has(m.id),unread:m=>unreadAfter!==null&&isGroup(m)&&Date.parse(m.time)>unreadAfter});}
  /* collab-parity-20261224: 原生聊天之外写进团队记录的消息（外部 AI / AI 总线发言、它们叫醒的成员回复、系统提示、任务回执、子代理结果）
     追加到该对话的原生会话里显示；对话正在回复时先排队，空闲后再追加（打开着的聊天面板原地刷新） */
  const collabMirrorQ=new Map(),collabMirrorTimers=new Map();
  function collabMirrorEnqueue(id,msg){
    const ch=String(msg?.channel||'group');
    if(!bridge.collabChat||!msg||msg.native||ch.startsWith('sub:')||msg.kind==='stream'||msg.fold)return;
    if(!String(msg.text||'').trim())return;
    const k=id+'|'+ch,q=collabMirrorQ.get(k)||[];
    q.push(msg);collabMirrorQ.set(k,q);
    collabMirrorSchedule(id,ch,300);
  }
  function collabMirrorSchedule(id,ch,ms){
    const k=id+'|'+ch;
    if(!collabMirrorQ.get(k)?.length)return;
    clearTimeout(collabMirrorTimers.get(k));
    collabMirrorTimers.set(k,setTimeout(()=>{collabMirrorTimers.delete(k);void collabMirrorFlush(id,ch);},ms));
  }
  const collabNativeActive=new Set();
  function collabMirrorBusy(id,ch){return collabNativeActive.has(id+'|'+ch);}
  async function collabMirrorFlush(id,ch){
    const k=id+'|'+ch;
    if(!collabMirrorQ.get(k)?.length)return;
    if(collabMirrorBusy(id,ch)){collabMirrorSchedule(id,ch,2000);return;}
    const key=`collab:${id}:${ch}`;
    try{
      let data=null,live=false;
      try{const got=await bridge.collabChat.session({op:'export',key});if(typeof got==='string'&&got.trim()){data=got;live=true;}}catch{}
      if(!live)data=readCollabNativeSessions(id)[ch];
      const q=collabMirrorQ.get(k)||[];collabMirrorQ.delete(k);
      if(typeof data!=='string'||!data.trim())return;/* 还没有原生会话：第一次打开时会从团队记录导入 */
      const obj=JSON.parse(data);if(!Array.isArray(obj.requests))obj.requests=[];
      const team=teamLoad(id),agents=teamAgents(id,team),dm=ch.startsWith('dm:');
      const nm=x=>agents.find(a=>a.id===x||a.memberId===x)?.name||x;
      const mk=(text,ts)=>({requestId:'mirror_'+crypto.randomUUID(),responseId:'mirrorr_'+crypto.randomUUID(),timestamp:ts,message:{text,parts:[]},variableData:{variables:[]},response:[],modelState:{value:1,completedAt:ts},result:{metadata:{allde:true,collab:true}}});
      for(const m of q){
        const ts=Date.parse(m.time)||Date.now(),text=String(m.text||'');
        if(m.from==='user'&&!m.aiPeerIncoming){obj.requests.push(mk(text,ts));continue;}
        let last=obj.requests.at(-1);
        if(!last){last=mk('（团队消息）',ts);obj.requests.push(last);}
        if(!Array.isArray(last.response))last.response=[];
        const who=dm&&m.from!=='system'?'':speaker(m,nm,team);
        last.response.push({value:(last.response.length?'\n\n---\n\n':'')+(who?`**${who}**\n\n`:'')+text});
      }
      const out=JSON.stringify(obj);
      if(live){
        if(collabMirrorBusy(id,ch)){for(const m of q.reverse())(collabMirrorQ.get(k)||collabMirrorQ.set(k,[]).get(k)).unshift(m);collabMirrorSchedule(id,ch,2000);return;}
        await bridge.collabChat.session({op:'reset',key,recreate:true,serializedData:out,root:chatRoot(id,ch,team)||teamRoot(id)||void 0});
      }
      writeCollabNativeSession(id,ch,out);
    }catch(err){try{output.appendLine('[collab-mirror] '+(err?.message||err));}catch{}}
  }
  function teamPush(id,message){
    const msgId=message?.id||crypto.randomUUID();
    message=parityMetaClaim(replyClaim(traceClaim({...message,id:msgId})));
    const value=teamLoad(id);
    /* session-cfg-20261127: 用户在一个对话里第一次发言时，把外部配置（工作区 / 权限 / 隔离沙箱 / 人设）固定进这个对话 */
    try{if(message&&message.from==='user'){const ch0=message.channel||'group';if(!String(ch0).startsWith('sub:'))teamFreezeChannel(id,value,ch0);}}catch(error){output.appendLine('[team-cfg] '+error.message);}
    const pushedMsg={id:msgId,time:new Date().toISOString(),channel:'group',to:[],...message};
    value.chat.push(pushedMsg);
    try{noteCollabConvMessage(id,pushedMsg);}catch{}
    try{collabMirrorEnqueue(id,pushedMsg);}catch{}
    try{portsOnMessage(id,value,value.chat.at(-1));}catch(error){output.appendLine('[ports] '+error.message);}teamSave(id,value);postAll();return value;}
  // collab-ports: 每条消息顺手记协作事件（派活 / 点名 / AI 临时协作 / 受阻上报），成员写的 #看板 行进共享看板
  function portsOnMessage(id,value,m){const from=m.from,ch=m.channel||'group';if(!from||from==='user'||from==='system'||from==='chat'||String(from).startsWith('sub:')||String(from).startsWith('ai:'))return;
    if(m.kind==='task'&&m.assignee){if((m.assigneeNode||m.assignee)!==from)pushEvent(value,{kind:'dispatch',from,to:m.assigneeNode||m.assignee,taskId:m.taskId,channel:ch,text:String(m.text||'').split('\n')[0]});return;}
    if(m.kind!=='chat'||m.fold)return;
    for(const to of m.to||[])if(to!=='user'&&to!==from)pushEvent(value,{kind:portsLinked(value.edges,from,to)?'message':'adhoc',from,to,channel:ch,text:m.text});
    if(/^\s*#受阻/m.test(m.text||'')){const up=value.edges.find(e=>e.type==='manage'&&e.to===from&&e.from!==from);pushEvent(value,{kind:'escalate',from,to:up?up.from:'user',channel:ch,text:(String(m.text).match(/#受阻\s*(.+)/)||[])[1]||''});}
    const writes=boardWrites(m.text);if(writes.length){const f=value.feeds.find(x=>x.port==='board'&&teamBaseId(x.to)===from);if(f&&boardAppend(value,f.from,from,writes))pushEvent(value,{kind:'board',from,to:f.from,channel:ch,text:writes.join('；')});}}
  function portsCtx(id,value,members){let tasks=[];try{tasks=service.snapshot(id).tasks||[];}catch{}const who={};for(const m of value.chat)if(m.kind==='task'&&m.taskId&&m.assignee)who[m.taskId]=m.assignee;return {members,chat:value.chat,tasks:tasks.map(t=>({...t,assigneeMemberId:who[t.id]||null}))};}
  /** 成员叠加画布接线后的生效设置（模型 / 人设 / 权限 / 工具 / 工作区 / 知识 / 规范 / 看板）。 */
  function portsEffective(id,member,value,members){if(!member)return member;try{value=value||teamLoad(id);if(!value.feeds?.length)return member;return effectiveMember(member,value,portsCtx(id,value,members||teamMembers(id)));}catch(error){output.appendLine('[ports] '+error.message);return member;}}
  service.teamEvent=(id,ev)=>{try{const v=teamLoad(id);if(pushEvent(v,ev)){teamSave(id,v);postAll();}}catch{}};
  // collab-ports: 任务状态变化 → 交付 / 上报事件；派活的成员（不是用户）自动审查交付，通过就验收，打回就按意见派返工（不限返工次数）
  function portsUpOf(value,memberId){return value.edges.find(e=>e.type==='manage'&&e.to===memberId&&e.from!==memberId)?.from||null;}
  function portsOnTask(id,value,m,t,seen){const assignee=m.assignee,creator=m.from,ch=m.channel||'group';if(!assignee)return;
    if(t.status==='cancelled')return;
    if(t.status==='blocked'){pushEvent(value,{kind:'escalate',from:assignee,to:portsUpOf(value,assignee)||(creator&&creator!=='user'&&creator!=='system'?creator:'user'),taskId:t.id,channel:ch,text:t.output||t.title});return;}
    if(seen==='review'&&t.status==='completed')return;
    pushEvent(value,{kind:'deliver',from:assignee,to:creator&&creator!=='system'?creator:'user',taskId:t.id,channel:ch,text:t.title});
    const writes=boardWrites(t.output);if(writes.length){const f=value.feeds.find(x=>x.port==='board'&&teamBaseId(x.to)===assignee);if(f&&boardAppend(value,f.from,assignee,writes))pushEvent(value,{kind:'board',from:assignee,to:f.from,channel:ch,text:writes.join('；')});}
    if(!creator||creator==='user'||creator==='system'||creator===assignee)return;
    const r=value.reviews[t.id]||{round:0};if(r.state&&r.state!=='waiting')return;
    value.reviews[t.id]={...r,state:'pending',reviewer:r.reviewer||creator,assignee,title:t.title,goal:String(t.goal||'').slice(0,4000),channel:ch};}
  const portsReviewing=new Set();
  async function portsReviewKick(id,tries=0){if(portsReviewing.has(id))return;if(teamBusy.get(id)){if(tries<40)setTimeout(()=>{void portsReviewKick(id,tries+1);},15000);return;}
    const value=teamLoad(id),pend=Object.entries(value.reviews||{}).filter(([,r])=>r.state==='pending');if(!pend.length)return;
    const agents=teamAgents(id,value),groups=new Map(),name=x=>agents.find(m=>m.id===x||m.memberId===x)?.name||x;portsReviewing.add(id);
    try{for(const [taskId,r] of pend){const rev=agents.find(x=>x.id===r.reviewer)||agents.find(x=>x.memberId===r.reviewer&&x.onBoard);
        if(!rev||!rev.enabled||rev.kind!=='api'||!rev.model||!rev.onBoard){r.state='skipped';continue;}/* 审查人不能自己说话（外部 MCP / 不在画布上）：保持原来的人工验收 */
        r.state='asked';pushEvent(value,{kind:'review',from:rev.id,to:r.assignee,taskId,channel:r.channel||'group',text:r.title});if(!groups.has(rev.id))groups.set(rev.id,[]);groups.get(rev.id).push([taskId,r]);}
      teamSave(id,value);postAll();const tasks=service.snapshot(id).tasks||[];
      for(const [rid,list] of groups){const channel=list[0][1].channel||'group';
        const body=list.map(([taskId,r])=>{const t=tasks.find(x=>x.id===taskId);return `任务 \`${taskId}\`「${r.title}」由 ${name(r.assignee)} 交付${r.round?`（第 ${r.round} 次返工）`:''}：\n${String(t?.output||'（没有写交付说明）').slice(0,3000)}`;}).join('\n\n');
        sysMsg(id,channel,`请 ${name(rid)} 审查下面的交付，对照派活时的要求判断：\n\n${body}\n\n请优先直接调用 \`team_review\` 工具提交结构化审查结论（\`verdict: "pass"\` 验收通过，或 \`verdict: "reject"\` 附具体修改要求 \`note\` 自动返工）；若无法调用工具，也可单独一行写「#通过 任务标题」或「#打回 任务标题：具体要改什么」。`,{to:[rid]});
        try{await teamRun(id,channel,[rid]);}catch(error){output.appendLine('[ports] review run '+error.message);const v=teamLoad(id);for(const [taskId] of list)if(v.reviews[taskId]?.state==='asked')v.reviews[taskId].state='pending';teamSave(id,v);setTimeout(()=>{void portsReviewKick(id,tries+1);},15000);}}}
    catch(error){output.appendLine('[ports] review '+error.message);}finally{portsReviewing.delete(id);try{if(Object.values(teamLoad(id).reviews||{}).some(r=>r.state==='pending'))setTimeout(()=>{void portsReviewKick(id);},1000);}catch{}}}
  const portsBase=t=>String(t||'').replace(/（返工 \d+）$/,'').trim();
  async function portsVerdict(id,member,v,channel,members){const value=teamLoad(id);
    const hit=Object.entries(value.reviews||{}).filter(([,r])=>r.reviewer===member.id&&r.state==='asked'&&(r.title===v.title||portsBase(r.title)===portsBase(v.title))).at(-1);
    if(!hit){sysMsg(id,channel,`${member.name} 的「${v.verdict==='pass'?'#通过':'#打回'} ${v.title}」没对上待审查的任务，已忽略。`,{to:[member.id]});return;}
    const [taskId,r]=hit;
    if(v.verdict==='pass'){r.state='passed';pushEvent(value,{kind:'approve',from:member.id,to:r.assignee,taskId,channel,text:r.title});teamSave(id,value);
      try{const t=(service.snapshot(id).tasks||[]).find(x=>x.id===taskId);if(t&&t.status==='review')await taskService(taskId).confirmTask(taskId,t.revision);}catch(error){sysMsg(id,channel,`「${r.title}」已由 ${member.name} 审查通过，但自动验收失败：${error.message}`);}
      return;}
    const round=(r.round||0)+1;r.state='rejected';
    pushEvent(value,{kind:'reject',from:member.id,to:r.assignee,taskId,channel,text:v.note});teamSave(id,value);
    const target=(members||[]).find(x=>x.id===r.assignee)||teamMembers(id).find(x=>x.id===r.assignee);if(!target)return;
    await teamCreateTask(id,target,`${portsBase(r.title)}（返工 ${round}）`,`${v.note}\n\n原要求：${r.goal||portsBase(r.title)}`,member.id,channel,{review:{round,reviewer:member.id,reworkOf:taskId}});}
  const sysMsg=(id,channel,text,extra={})=>teamPush(id,{from:'system',kind:'system',text,channel,...extra});
  // 临时成员：当前正在连接 Bridge 的 MCP 对话（未绑定为正式成员的），断开即消失；和外部 MCP 成员一样可上画布、被 @、派任务。
  function tempMembers(employees){const state=service.read(),bound=new Set((employees||[]).map(e=>e.agentId).filter(Boolean)),seen=new Set(),out=[];
    for(const peer of service.currentMcpConnections()){const agentId=service.agentIdFor(peer.owner);if(!agentId||bound.has(agentId)||seen.has(agentId))continue;/* hark-duty-20261127: 只连了 MCP、没用 chat_join/duty_wait 加入的不算成员 */try{if(!canvasConsole.isJoinedOwner(peer.owner))continue;}catch{}seen.add(agentId);
      const saved=state.agents?.[agentId]||{},name=String(service.connections?.get?.(peer.owner)?.name||saved.name||saved.clientReportedName||'外部 AI').slice(0,60);
      const roleId=saved.roleId&&state.roles.some(r=>r.id===saved.roleId)?saved.roleId:(state.roles.some(r=>r.id==='developer')?'developer':'observer');
      // collab-subagent: a connection that marked itself a subagent (chat_join/set_todos parent_task_id or subagent=true) carries parentId/subagent so it never shows as its own conversation.
      let sub=null;try{sub=canvasConsole.subagentOfOwner(peer.owner);}catch{}
      out.push({id:'tmp_'+agentId,agentId,name:name+'（临时）',kind:'mcp',temporary:true,enabled:true,roleId,model:null,...(sub?{parentId:sub.parentId,subagent:true}:{})});}
    return out;}
  function normalizeLegacyChatMember(e){return e&&e.kind==='chat'?{...e,kind:'api',model:e.model||{vendor:'allde-follow-chat',id:'follow-chat',name:'跟随 Chat 当前模型'}}:e;}
  function teamMembers(id){const people=staff.snapshot(id),roles=service.read().roles;return [...(people.employees||[]).map(normalizeLegacyChatMember),...tempMembers(people.employees)].map(e=>({...e,roleName:roles.find(r=>r.id===e.roleId)?.name||e.roleId,roleInstructions:roles.find(r=>r.id===e.roleId)?.instructions||''}));}
  function teamRelations(team,memberId){const up=new Set(),down=new Set(),peers=new Set();for(const e of team.edges){if(e.from===e.to)continue;if(e.type==='manage'){if(e.to===memberId)up.add(e.from);if(e.from===memberId)down.add(e.to);}else if(e.from===memberId)peers.add(e.to);else if(e.to===memberId)peers.add(e.from);}return {up:[...up],down:[...down],peers:[...peers]};}
  /** collab-instances: 实例（节点）按节点算上下级 / 同级；不在画布上的成员按成员算 */
  function teamAgentRelations(team,agent){return agent?.nodeId?teamNodeRelations(team,agent.nodeId):teamRelations(team,agent?.memberId||agent?.id);}
  /** 节点级关系（给画布 / 调试用）：这个节点的上级、下级、同级节点，可以是同一成员的其他节点 */
  function teamNodeRelations(team,nodeId){const up=[],down=[],peers=[];for(const e of team.edges){const f=teamEndKey(e,'from'),t=teamEndKey(e,'to');if(e.type==='manage'){if(t===nodeId)up.push(f);if(f===nodeId)down.push(t);}else if(f===nodeId)peers.push(t);else if(t===nodeId)peers.push(f);}return {up,down,peers};}
  function subSettings(team,memberId){const s=team.settings[memberId]||team.settings[team.nodes?.[memberId]?.memberId]||{};const rawMax=s.subagentOptions&&Number.isSafeInteger(s.subagentOptions.maxActive)&&s.subagentOptions.maxActive>=0?s.subagentOptions.maxActive:s.maxSubagents;return {subagentOptions:s.subagentOptions||null,allowSubagents:s.allowSubagents===true,maxSubagents:Number.isSafeInteger(rawMax)&&rawMax>=0?Math.min(64,rawMax):0};}
  function syncTeamTaskTransitions(id,loadedValue=null){
    // Report finished chat tasks once in the conversation that created them and wake the reviewer even if no panel is open.
    try{if(!id||!fs.existsSync(teamFile(id)))return false;const value=loadedValue||teamLoad(id);if(!value||value.__unreadable)return false;const tasks=service.snapshot(id).tasks||[];let changed=false;for(const m of [...(value.chat||[])])if(m.kind==='task'&&m.taskId){const t=tasks.find(x=>x.id===m.taskId);if(!t)continue;const seen=value.taskSeen[m.taskId];if(['completed','blocked','cancelled','review'].includes(t.status)&&seen!==t.status){value.taskSeen[m.taskId]=t.status;changed=true;try{portsOnTask(id,value,m,t,seen);}catch(error){output.appendLine('[ports] '+error.message);}const label={completed:'已完成',blocked:'⚠ 受阻，需要你处理',cancelled:'已取消',review:'待验收（点「验收通过」才算完成）'}[t.status];value.chat.push({id:crypto.randomUUID(),time:new Date().toISOString(),from:'system',text:`任务「${t.title}」${label}${t.output?'：'+String(t.output).slice(0,600):''}`,kind:'system',taskId:t.id,channel:m.channel||'group',to:[]});}}if(changed)teamSave(id,value);if(Object.values(value.reviews||{}).some(r=>r.state==='pending'))setTimeout(()=>{void portsReviewKick(id);},50);return changed;}catch{return false;}
  }
  let taskTransitionTimer=null;
  function scheduleTeamTaskSync(){if(taskTransitionTimer)return;taskTransitionTimer=setTimeout(()=>{taskTransitionTimer=null;try{const ids=new Set((service.read().tasks||[]).filter(t=>t?.workspaceId&&['completed','blocked','cancelled','review'].includes(t.status)).map(t=>t.workspaceId));let any=false;for(const tid of ids)if(syncTeamTaskTransitions(tid))any=true;if(any)schedulePostAll();}catch{}},80);taskTransitionTimer.unref?.();}
  function teamSnapshot(id,standaloneChannel=''){
    // collab-v4: 预设已去掉，新团队从空画布开始
    if(!id){const empty=teamLoadRawFrom({});return {agents:[],limits:{},limitInfo:{},ports:null,taskLive:{},convStates:{},pinnedTargets:{},threads:[],groupTitle:'',groupHidden:true,groups:[],collapsed:[],nodes:{},avatars:teamAvatars(),edges:[],chat:[],settings:{},rules:'',chatRoots:{},chatPerms:{},chatFileScope:{},chatPermRules:{},chatSubagents:{},chatToolsOff:[],chatUsage:{},hasCheckpoints:[],pendingInteractions:[],memberFollowUps:{},slashCommands:[],aiTitle:isAiTitleEnabled(),permGlobal:chatPermGlobal(),chatSandbox:{},chatPersona:{},draft:{root:'',perm:'',permEffective:teamDraftPerm(empty),sandbox:teamDraftSandbox(empty),sandboxCustom:false,fileScope:teamDraftFileScope(empty),persona:'',subagents:normalizeCollabSubagentOptions(null)},startedChannels:[],personas:(()=>{try{const st=service.read(),lib=Array.isArray(st.personaLibrary)?st.personaLibrary:[];return {library:lib.map(x=>({id:x.id,name:x.name})),draft:''};}catch{return {library:[],draft:''};}})(),sandbox:teamDraftSandbox(empty),recentRoots:[],rootDefault:'',rootOpen:'',permScope:teamDraftFileScope(empty),mode:'leader',subagents:[],busy:null,presets:[]};}
    const value=subSweepOrSchedule(id,teamLoad(id));
    try{if(teamFreezeOld(id,value))teamSave(id,value);}catch(error){output.appendLine('[team-cfg] '+error.message);}
    syncTeamTaskTransitions(id,value);
    const chFilter=typeof standaloneChannel==='string'&&standaloneChannel?standaloneChannel:'';
    const isSubStandalone=chFilter.startsWith('sub:');
    const isDmStandalone=chFilter.startsWith('dm:');
    const subTarget=isSubStandalone?value.subagents.find(s=>'sub:'+s.id===chFilter)||null:null;
    const allSubagents=value.subagents.map(s=>{const lv=subLive.get(s.id);return {id:s.id,parentId:s.parentId,channel:s.channel||'',name:s.name,task:s.task,status:s.status,createdAt:s.createdAt,turns:(s.history||[]).length,last:(s.history||[]).at(-1)?.text?.slice(0,120)||'',...(lv?{live:{text:lv.text.slice(-6000),trace:slimTrace(lv.trace).slice(-20),at:lv.at}}:{})};});
    const subagents=!chFilter?allSubagents:isSubStandalone?allSubagents.filter(s=>'sub:'+s.id===chFilter):allSubagents.filter(s=>(s.channel||'group')===chFilter);
    const chatList=!chFilter?value.chat:isSubStandalone?value.chat.filter(m=>(m.channel||'group')===chFilter||m.from===chFilter):value.chat.filter(m=>(m.channel||'group')===chFilter);
    const channelTaskIds=chFilter?new Set(chatList.filter(m=>m.kind==='task'&&m.taskId).map(m=>m.taskId)):null;
    let nodesOut=value.nodes,edgesOut=value.edges,groupsOut=value.groups||[],portsState=value;
    if(isSubStandalone){
      nodesOut={};edgesOut=[];groupsOut=[];
      portsState={...value,providers:{},feeds:[],board:{},events:[]};
    }else if(isDmStandalone){
      const dmRaw=chFilter.slice(3);
      const dmNodeKeys=Object.keys(value.nodes||{}).filter(k=>k===dmRaw||(!value.nodes[dmRaw]&&value.nodes[k]?.memberId===dmRaw));
      const dmKeySet=new Set(dmNodeKeys),dmBase=teamBaseId(dmRaw);
      nodesOut=Object.fromEntries(dmNodeKeys.map(k=>[k,value.nodes[k]]));
      edgesOut=[];groupsOut=[];
      const dmFeeds=(value.feeds||[]).filter(f=>dmKeySet.has(f.to)||(dmKeySet.size>0&&!value.nodes?.[f.to]&&teamBaseId(f.to)===dmBase));
      const dmProvIds=new Set(dmFeeds.map(f=>f.from).filter(isProviderId));
      const dmProviders=Object.fromEntries(Object.entries(value.providers||{}).filter(([pid])=>dmProvIds.has(pid)));
      const dmBoard=Object.fromEntries(Object.entries(value.board||{}).filter(([bid])=>dmProvIds.has(bid)));
      portsState={...value,providers:dmProviders,feeds:dmFeeds,board:dmBoard};
    }
    let cachedMembers=null;try{cachedMembers=teamMembers(id);}catch{}
    let ports=null;try{const members=cachedMembers||teamMembers(id);const c=portsCtx(id,value,members);ports=portsSnapshot(portsState,members,c.chat,c.tasks,chFilter?{channelFilter:chFilter,channelTaskIds}:{});}catch(error){output.appendLine('[ports] '+error.message);}
    let fullAgents=[],agents=[],limits={},limitInfo={};try{const members=cachedMembers||teamMembers(id);fullAgents=teamAgents(id,value,members);agents=fullAgents.map(a=>({id:a.id,memberId:a.memberId,nodeId:a.nodeId,name:a.name,index:a.nodeIndex,count:a.nodeCount}));for(const m of members){/* null = 不限 */limits[m.id]=memberEffectiveParallel(m);limitInfo[m.id]=memberParallelInfo(m);}}catch{}
    const taskLive={};for(const m of chatList)if(m.kind==='task'&&m.taskId&&!taskLive[m.taskId]){const l=slimTaskLive(taskLiveOf(m.taskId));if(l)taskLive[m.taskId]=l;}
    let slashCommands=[];try{slashCommands=listCollabSlashCommands((chFilter?chatRoot(id,chFilter,value):'')||teamDraftRoot(id,value)||teamRoot(id));}catch{}
    const allConvStates=buildCollabConvStatesForTeam(id,value,fullAgents);
    const convStates=chFilter?(allConvStates[chFilter]?{[chFilter]:allConvStates[chFilter]}:{}):allConvStates;
    const rawBusy=teamBusy.get(id)||null;
    const scopedBusy=!chFilter?rawBusy:(isSubStandalone?(rawBusy?.subId===chFilter.slice(4)?rawBusy:null):(String(rawBusy?.channel||'group')===chFilter?rawBusy:null));
    const brokerPend=collabInteractions.listForTeam(id).map(p=>({source:'broker',...p}));
    const nativePend=[];
    for(const [mk,list] of collabNativePendingByKey.entries()){
      if(mk.startsWith(id+'|')&&Array.isArray(list))nativePend.push(...list);
    }
    const coveredCh=new Set([...brokerPend,...nativePend].map(p=>String(p?.channel||'group')));
    const fallbackPend=[];
    for(const [mk,rec] of collabConvActivity.entries()){
      if(rec?.status!==COLLAB_ST_NEEDS_INPUT)continue;
      const sep=mk.indexOf('::');if(sep<0)continue;
      const rTid=mk.slice(0,sep),rCh=mk.slice(sep+2);
      if(rTid!==id||coveredCh.has(rCh))continue;
      const busyMatch=Boolean(rawBusy&&String(rawBusy.channel||'group')===rCh);
      const mId=(busyMatch&&(rawBusy.memberId||rawBusy.memberIds?.[0]||rawBusy.members?.[0]?.id))||(rCh.startsWith('dm:')?rCh.slice(3):'');
      const mName=(busyMatch&&(rawBusy.name||rawBusy.members?.[0]?.name))||'成员';
      fallbackPend.push({
        id:`native-pending:${id}:${rCh}`,
        source:'native',
        kind:'confirm',
        rawKind:'confirm',
        sessionResource:resolveCollabResource(id,rCh,''),
        teamId:id,
        channel:rCh,
        memberId:mId,
        memberName:mName,
        title:'等待你的确认或回复',
        message:'请在对话中完成授权或回复后继续。',
        detail:'',
        questions:[],
        customOptions:false,
        options:[],
        canAlwaysAllow:false
      });
    }
    const allPend=[...brokerPend,...nativePend,...fallbackPend];
    const pendingInteractions=!chFilter?allPend:allPend.filter(p=>p.channel===chFilter||(isSubStandalone&&subTarget?.channel&&p.channel===subTarget.channel));
    const memberFollowUps={};
    const threadsOut=!chFilter?(value.threads||[]):(chFilter.startsWith('t:')?(value.threads||[]).filter(t=>'t:'+t.id===chFilter):[]);
    const pinnedTargets={};
    for(const [pk,list] of pinnedTargetsByKey){if(pk.startsWith(id+'|'))pinnedTargets[pk.slice(id.length+1)]=[...list];}
    return {agents,limits,limitInfo,ports,taskLive,convStates,pinnedTargets,threads:threadsOut,groupTitle:value.groupTitle||'',groupHidden:!chFilter&&!!value.groupHidden,groups:groupsOut,collapsed:value.collapsed||[],nodes:nodesOut,avatars:teamAvatars(),edges:edgesOut,chat:chatList,settings:value.settings,rules:value.rules||'',chatRoots:value.chatRoots||{},chatPerms:value.chatPerms||{},chatFileScope:value.chatFileScope||{},chatPermRules:value.chatPermRules||{},chatSubagents:value.chatSubagents||{},chatToolsOff:value.chatToolsOff||[],chatUsage:value.chatUsage||{},hasCheckpoints:Object.keys(value.chatCheckpoints||{}),pendingInteractions,memberFollowUps,slashCommands,aiTitle:isAiTitleEnabled(),permGlobal:chatPermGlobal(),chatSandbox:value.chatSandbox||{},chatPersona:value.chatPersona||{},draft:{root:value.draft?.root||'',perm:value.draft?.perm||'',permEffective:teamDraftPerm(value),sandbox:teamDraftSandbox(value),sandboxCustom:typeof value.draft?.sandbox==='boolean',fileScope:teamDraftFileScope(value),persona:teamDraftPersona(value),subagents:normalizeCollabSubagentOptions(value.draft?.subagents)},startedChannels:[...new Set([...Object.keys(value.chatCfgAt||{}),...(value.chat||[]).map(m=>m.channel||'group')])].filter(ch=>!String(ch).startsWith('sub:')),personas:(()=>{try{const st=service.read(),lib=Array.isArray(st.personaLibrary)?st.personaLibrary:[];return {library:lib.map(x=>({id:x.id,name:x.name})),draft:teamDraftPersona(value)};}catch{return {library:[],draft:''};}})(),sandbox:teamDraftSandbox(value),recentRoots:recentRoots(id,value),rootDefault:teamDraftRoot(id,value),rootOpen:teamRoot(id),permScope:teamDraftFileScope(value),mode:value.mode,subagents,busy:scopedBusy,presets:[]};}
  /* collab-instances: 每个画布节点是一个独立的人（实例）。同一成员有多个节点时叫「名字#n」（n 按节点创建顺序）；
     实例 id = 节点 ID，memberId 指回成员模板（模型 / 提示词 / 工具 / 设置都从成员来）。不在画布上的成员仍以成员 ID 出现，只能私聊。 */
  function teamAgents(id,team,members){team=team||teamPeek(id);const out=[];for(const m of (members||teamMembers(id))){const ks=teamMemberNodes(team,m.id);if(!ks.length){out.push({...m,memberId:m.id,nodeId:null,onBoard:false,baseName:m.name,nodeIndex:0,nodeCount:0});continue;}ks.forEach((k,i)=>out.push({...m,id:k,memberId:m.id,nodeId:k,onBoard:true,baseName:m.name,nodeIndex:i+1,nodeCount:ks.length,name:ks.length>1?m.name+'#'+(i+1):m.name}));}return out;}
  /** 名字 → 实例：「名字#n」精确命中；只写「名字」时落到这位成员的第 1 个节点 */
  function teamAgentByName(list,name){name=String(name||'').trim();return list.find(a=>a.name===name)||list.find(a=>a.baseName===name&&a.nodeIndex<=1)||null;}
  function teamMentions(text,members){const tags=[];for(const m of members){tags.push(['@'+m.name,m]);if(m.baseName&&m.baseName!==m.name&&m.nodeIndex===1)tags.push(['@'+m.baseName,m]);}tags.sort((a,b)=>b[0].length-a[0].length);const found=[];let rest=String(text);for(const [tag,m] of tags){if(!rest.includes(tag))continue;/* 「@名字」不能吃掉「@名字#2」 */const re=new RegExp(tag.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?!#\\d)','g');if(!re.test(rest))continue;if(!found.includes(m))found.push(m);rest=rest.replace(re,' ');}return found;}
  async function teamModel(ref){if(ref?.vendor==='allde-follow-chat'){const v=globalThis.__ocLastChatModel;if(!v)return null;ref=v;}/* chat-collab-20261210 */const list=await vscode.lm.selectChatModels({vendor:ref.vendor});return list.find(m=>m.id===ref.id)||null;}
  // member-custom: per-member model params ride on the request configuration; fallbackModel retries once when the provider fails before any output.
  /* collab-chatui: 协作对话里的工具 = Chat 的工具选择器。按 MCP 服务器分组（另有「读取项目」只读组），团队级开关，默认全关；
     成员自定义了工具清单（member.tools 是数组）时还要它包含这一类。写文件 / 跑命令仍然只通过 #任务 交给原生 worker。 */
  function chatToolGroup(t){const n=String(t?.name||''),s=mcpServerOf(n)||(n.match(/^mcp_([^_]+)_/)||[])[1];if(s)return {id:'mcp:'+s,label:s,kind:'mcp'};if(toolCategory(n)==='read')return {id:'read',label:'读取项目（只读）',kind:'builtin'};return null;}
  /* collab-chatui v3: MCP 工具 = AllDe 的 MCP 中心（bridge 里的 ExternalMcpRegistry，工具名 ext__服务器__工具）+ VS Code 里注册的 MCP 工具 */
  let mcpDiag={bridge:false,ext:0,lm:0,err:''};async function mcpToolsAll(){const out=[],seen=new Set();const ext=globalThis.__ocExternalMcp;const d={bridge:!!ext?.list,ext:0,lm:0,err:''};mcpDiag=d;
    if(ext?.list){try{const list=await Promise.race([ext.list(new Set()),new Promise((_,rej)=>setTimeout(()=>rej(Error('连接 MCP 服务器超时')),25000))]);for(const t of list||[]){if(!t?.name||seen.has(t.name))continue;seen.add(t.name);out.push({name:t.name,description:String(t.description||t.title||''),inputSchema:t.inputSchema||{type:'object',properties:{}},via:'ext',server:t.serverId||mcpServerOf(t.name)});d.ext++;}}catch(error){d.err=String(error?.message||error).slice(0,160);try{output.appendLine('[team] 读取 MCP 中心工具失败：'+String(error?.message||error).slice(0,200));}catch{}}}
    for(const t of (vscode.lm?.tools||[])){const g=chatToolGroup(t);if(g?.kind!=='mcp'||seen.has(t.name))continue;seen.add(t.name);out.push({name:t.name,description:t.description,inputSchema:t.inputSchema,via:'lm',server:g.label});d.lm++;}
    return out;}
  /* 协作聊天不再有 MCP 开关（按钮已删除）：MCP 工具和其他工具一样一直提供，按成员的工具白名单走——
     成员没限定工具（tools 为空 = 全部）时给全部 MCP 工具；限定了时只给勾选的 MCP 服务器。工具列表缓存 60 秒，避免每条消息都去连 MCP 中心 */
  let chatMcpToolsCache={at:0,list:null};
  async function chatToolsFor(team,member){const restricted=Array.isArray(member?.tools);const lim=restricted?member.tools.filter(x=>String(x).startsWith('mcp:')).map(x=>String(x).slice(4)):[];if(restricted&&!lim.length)return [];
    let all=chatMcpToolsCache.list;if(!all||Date.now()-chatMcpToolsCache.at>60000){all=await mcpToolsAll();chatMcpToolsCache={at:Date.now(),list:all};}
    return restricted?all.filter(t=>lim.includes(t.server)):all;}
  /* collab-trace: 和 Chat 一样把「思考」和「工具调用」留下来——回复正文保持干净（别的成员、外部 AI 只看正文），
     过程放在消息的 trace 字段里，协作页面用低不透明度的可展开行显示。teamPush 按正文把刚生成的 trace 认领到消息上。 */
  const traceBox=[];
  const clip=(v,n)=>{let s;try{s=typeof v==='string'?v:JSON.stringify(v,null,2);}catch{s=String(v);}s=String(s??'');return s.length>n?s.slice(0,n)+'\n…（已截断 '+(s.length-n)+' 字）':s;};
  function traceClaim(msg){if(!traceBox.length||!msg||msg.trace)return msg;const now=Date.now();for(let i=traceBox.length-1;i>=0;i--){const e=traceBox[i];if(now-e.at>30*60e3){traceBox.splice(i,1);continue;}const head=e.text.slice(0,60);if(head&&String(msg.text||'').includes(head)){traceBox.splice(i,1);return {...msg,trace:e.trace};}}return msg;}
  /* collab-stream（恢复 dsh-timing-ui）: 记下每次成员回复的真实用时（发出请求到回复结束），teamPush 按正文认领到消息的 replyMs，协作页面像 Chat 一样显示「用时 X」 */
  const replyBox=[];
  function replyClaim(msg){if(!replyBox.length||!msg||typeof msg.replyMs==='number')return msg;const now=Date.now();for(let i=replyBox.length-1;i>=0;i--){const e=replyBox[i];if(now-e.at>30*60e3){replyBox.splice(i,1);continue;}const head=e.text.slice(0,60);if(head&&String(msg.text||'').includes(head)){replyBox.splice(i,1);return {...msg,replyMs:e.ms};}}return msg;}
  const parityMetaBox=[];
  function parityMetaPush(entry){parityMetaBox.push({...entry,at:Date.now()});if(parityMetaBox.length>40)parityMetaBox.shift();}
  function parityMetaClaim(msg){
    if(!parityMetaBox.length||!msg||msg.from==='user'||msg.from==='system')return msg;
    const now=Date.now();
    for(let i=parityMetaBox.length-1;i>=0;i--){
      const e=parityMetaBox[i];
      if(now-e.at>30*60e3){parityMetaBox.splice(i,1);continue;}
      const head=(e.text||'').slice(0,60);
      const matchMember=!e.memberId||e.memberId===msg.from;
      const matchText=head?String(msg.text||'').includes(head):(e.memberId===msg.from&&e.channel===(msg.channel||'group'));
      if(matchMember&&matchText){
        parityMetaBox.splice(i,1);
        if(e.diffs&&msg.id)saveRecentTurnDiffs(msg.id,e.diffs);
        return {
          ...msg,
          ...(e.changedFiles?.length?{changedFiles:e.changedFiles}:{}),
          ...(e.artifacts?.length?{artifacts:e.artifacts}:{}),
          ...(e.relatedFiles?.length?{relatedFiles:e.relatedFiles}:{}),
          ...(e.taskCard?{taskCard:e.taskCard}:{}),
          ...(e.usage?{usage:e.usage}:{}),
          ...(e.interrupted?{interrupted:true,interruption:e.interruption}:{})
        };
      }
    }
    return msg;
  }
  /* rules-ws-persona: 协作对话成员的人设完全遵从各成员自身设置（员工指定 > 规则中心给「协作」选的默认人设），不再被会话级按钮覆盖 */
  function collabPersonaBlock(member){try{const p=service.personaFor('collab',member?.personaId);
      if(!p.text||p.text==='<<allde:no-persona>>')return '';
      return p.text;}catch{return '';}}
  function collabPersonaOpts(member){try{const p=service.personaFor('collab',member?.personaId);return {stPreset:p?.stPreset||null,personaUserPrefix:p?.userPrefix||'',personaUserSuffix:p?.userSuffix||''};}catch{return {stPreset:null,personaUserPrefix:'',personaUserSuffix:''};}}
  // 协作聊天流式输出：成员回复过程中按 50ms 合并推给协作页面（子代理在自己的对话里另有 subLive 实时输出）
  function ocTeamStreamer(teamId,memberId,channel,quiet){let last=0,timer=null,latest='',latestTrace=[],latestCard=null;/* dsh-timing-ui: 带上回复开始时间，协作页面显示实时用时；一开始就推一条空的，状态行立即出现 */const startedAt=Date.now(),liveKey=`${teamId||''}|${memberId}`;const L=globalThis.__ocTeamStreamListeners||(globalThis.__ocTeamStreamListeners=new Set());const send=(done)=>{try{const LM=globalThis.__ocTeamLive||(globalThis.__ocTeamLive=new Map());if(done){LM.delete(liveKey);LM.delete(memberId);}else LM.set(liveKey,{teamId,memberId,text:latest,trace:latestTrace,taskCard:latestCard,at:startedAt,channel});}catch{}for(const fn of L){try{fn({teamId,memberId,channel,text:latest,done:!!done,quiet:!!quiet});}catch{}}postCollabScoped(teamId,channel,{type:'stream',teamId,memberId,channel,startedAt,text:done?'':latest,trace:done?[]:latestTrace,taskCard:done?null:latestCard,done:!!done});};postCollabScoped(teamId,channel,{type:'stream',teamId,memberId,channel,startedAt,text:'',trace:[],taskCard:null,done:false});return {part(t,tr,card){latest=t;latestTrace=Array.isArray(tr)?tr:[];if(card!==undefined)latestCard=card;/* collab-stream: 50ms 合并一次（原 120ms），和 Chat 的逐段渲染一样跟手 */const now=Date.now();if(now-last>=50){last=now;send(false);}else if(!timer){timer=setTimeout(()=>{timer=null;last=Date.now();send(false);},50-(now-last));}},done(){if(timer){clearTimeout(timer);timer=null;}send(true);}};}
  // Group chat is visible to ALL employees by default; @mention targets who replies, never hiding messages unless explicitly privateTo.
  function visibleTo(team,memberId,channel){
    return team.chat.filter(m=>(m.channel||'group')===channel&&(!m.privateTo||m.from===memberId||m.privateTo===memberId));
  }
  const pinnedTargetsByKey=new Map();
  const teamSessionsFile=id=>path.join(teamDir,String(id||'global').replace(/[^a-z0-9._-]/gi,'_')+'.native-sessions.json');
  function readCollabNativeSessions(id){
    const got=readJsonGuardedSync(teamSessionsFile(id));
    return got.state==='ok'&&got.value&&typeof got.value==='object'&&!Array.isArray(got.value)?got.value:{};
  }
  function writeCollabNativeSession(id,ch,serializedData){
    if(!id||!ch||typeof serializedData!=='string'||!serializedData.trim())return;
    try{
      fs.mkdirSync(teamDir,{recursive:true});
      const file=teamSessionsFile(id);
      withFileLockSync(file,()=>{
        const map=readCollabNativeSessions(id);
        map[ch]=serializedData;
        const keys=Object.keys(map);
        if(keys.length>120)for(const k of keys.slice(0,keys.length-120))delete map[k];
        const tmp=file+'.'+process.pid+'.'+crypto.randomUUID().slice(0,8)+'.tmp';
        fs.writeFileSync(tmp,JSON.stringify(map));
        fs.renameSync(tmp,file);
      });
    }catch(err){try{output.appendLine('[collab-session] save failed: '+(err?.message||err));}catch{}}
  }
  function deleteCollabNativeSession(id,ch){
    if(!id||!ch)return;
    try{
      const file=teamSessionsFile(id);
      if(!fs.existsSync(file))return;
      withFileLockSync(file,()=>{
        const map=readCollabNativeSessions(id);
        if(!(ch in map))return;
        delete map[ch];
        const tmp=file+'.'+process.pid+'.'+crypto.randomUUID().slice(0,8)+'.tmp';
        fs.writeFileSync(tmp,JSON.stringify(map));
        fs.renameSync(tmp,file);
      });
    }catch{}
  }
  function buildSeedCollabSession(id,team,ch){
    const requests=[];
    let cur=null;
    const flush=()=>{if(cur){requests.push(cur);cur=null;}};
    if(String(ch).startsWith('sub:')){
      const sub=(team.subagents||[]).find(s=>'sub:'+s.id===ch);
      const hist=Array.isArray(sub?.history)?sub.history:[];
      if(!hist.length)return void 0;
      for(const h of hist.slice(-80)){
        const ts=Date.parse(h.at||sub.createdAt||'')||Date.now();
        if(h.role!=='sub'){
          flush();
          cur={requestId:'seed_'+crypto.randomUUID(),responseId:'seedr_'+crypto.randomUUID(),timestamp:ts,message:{text:String(h.text||''),parts:[]},variableData:{variables:[]},response:[],modelState:{value:1,completedAt:ts},result:{metadata:{allde:true,collab:true}}};
        }else{
          if(!cur)cur={requestId:'seed_'+crypto.randomUUID(),responseId:'seedr_'+crypto.randomUUID(),timestamp:ts,message:{text:'（任务交代）',parts:[]},variableData:{variables:[]},response:[],modelState:{value:1,completedAt:ts},result:{metadata:{allde:true,collab:true}}};
          cur.response.push({value:String(h.text||'')});
          cur.modelState={value:1,completedAt:ts};
        }
      }
      flush();
      if(!requests.length)return void 0;
      return JSON.stringify({version:3,sessionId:crypto.randomUUID(),creationDate:requests[0].timestamp,responderUsername:'AllDe',initialLocation:'panel',requests});
    }
    const msgs=(team.chat||[]).filter(m=>(m.channel||'group')===ch&&m.kind!=='task'&&m.from!=='system'&&String(m.text||'').trim());
    if(!msgs.length)return void 0;
    const agents=teamAgents(id,team),dm=String(ch).startsWith('dm:');
    const nm=x=>agents.find(a=>a.id===x||a.memberId===x)?.name||x;
    for(const m of msgs.slice(-80)){
      const ts=Date.parse(m.time)||Date.now();
      if(m.from==='user'){
        flush();
        cur={
          requestId:'seed_'+crypto.randomUUID(),
          responseId:'seedr_'+crypto.randomUUID(),
          timestamp:ts,
          message:{text:String(m.text||''),parts:[]},
          variableData:{variables:[]},
          response:[],
          modelState:{value:1,completedAt:ts},
          result:{metadata:{allde:true,collab:true}}
        };
      }else{
        if(!cur){
          cur={
            requestId:'seed_'+crypto.randomUUID(),
            responseId:'seedr_'+crypto.randomUUID(),
            timestamp:ts,
            message:{text:'（历史记录）',parts:[]},
            variableData:{variables:[]},
            response:[],
            modelState:{value:1,completedAt:ts},
            result:{metadata:{allde:true,collab:true}}
          };
        }
        const prefix=!dm&&m.from?`**${nm(m.from)}**\n\n`:'';
        cur.response.push({value:prefix+String(m.text||'')});
        cur.modelState={value:1,completedAt:ts};
      }
    }
    flush();
    if(!requests.length)return void 0;
    return JSON.stringify({
      version:3,
      sessionId:crypto.randomUUID(),
      creationDate:requests[0].timestamp,
      responderUsername:'AllDe',
      initialLocation:'panel',
      requests
    });
  }
  const collabSlotMemo=new Map();
  function readCollabSessionDataOrSeed(id,ch){
    const saved=readCollabNativeSessions(id)[ch];
    if(typeof saved==='string'&&saved.trim())return saved;
    try{return buildSeedCollabSession(id,teamLoad(id),ch);}catch{return void 0;}
  }
  function collabSessionPlaceholder(id,ch){
    if(String(ch).startsWith('sub:')){
      const sub=(teamLoad(id).subagents||[]).find(s=>'sub:'+s.id===ch);
      return sub?`发给子代理 ${sub.name}…`:'发给子代理…';
    }
    const dm=String(ch).startsWith('dm:');
    if(dm){
      const raw=String(ch).slice(3),ag=teamAgents(id).find(a=>a.id===raw||a.memberId===raw);
      return ag?`私聊 ${ag.name}…`:'输入消息…';
    }
    const names=collabPinnedMentions(id,ch);
    if(names.length)return `${names.map(n=>'@'+n).join(' ')} …`;
    return '发给团队…';
  }
  function collabPinnedMentions(id,ch){
    if(String(ch).startsWith('sub:')||String(ch).startsWith('dm:'))return [];
    const pinned=pinnedTargetsByKey.get(id+'|'+ch)||[];
    if(!pinned.length)return [];
    const ags=teamAgents(id);
    return pinned.map(pid=>ags.find(a=>a.id===pid||a.memberId===pid)?.name).filter(Boolean);
  }
  // collab-avatar-20261224: 原生聊天里成员发言头部的小头像（自定义头像裁成圆形，没设的用与画布一致的颜色 + 首字），写成 svg 文件引用
  const COLLAB_AV_PALETTE=['#4f8cff','#22b8a6','#f0a030','#e0607e','#9b7bf2','#4cbb5e','#e07a3c','#3fa7d6'];
  function collabAvatarMd(member){
    try{
      const base=String(member?.memberId||member?.id||'').split('~')[0];
      if(!base)return '';
      const url=String((teamAvatars()||{})[base]||'');
      let h=0;for(const c of base)h=(h*31+c.charCodeAt(0))>>>0;
      const color=COLLAB_AV_PALETTE[h%COLLAB_AV_PALETTE.length];
      const ch=[...String(member?.baseName||member?.name||'?').trim()][0]||'?';
      const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
      const svg=/^data:image\//.test(url)
        ?'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="20" height="20" viewBox="0 0 20 20"><defs><clipPath id="c"><circle cx="10" cy="10" r="10"/></clipPath></defs><image width="20" height="20" preserveAspectRatio="xMidYMid slice" clip-path="url(#c)" href="'+esc(url)+'" xlink:href="'+esc(url)+'"/></svg>'
        :'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="10" fill="'+color+'"/><text x="10" y="14" text-anchor="middle" font-size="11" font-family="Segoe UI, Microsoft YaHei, sans-serif" fill="#fff">'+esc(ch)+'</text></svg>';
      const dir=path.join(teamDir,'avatars-md');
      fs.mkdirSync(dir,{recursive:true});
      const file=path.join(dir,crypto.createHash('sha1').update(svg).digest('hex').slice(0,16)+'.svg');
      if(!fs.existsSync(file))fs.writeFileSync(file,svg);
      return '!['+ch.replace(/[\[\]]/g,'')+']('+vscode.Uri.file(file).toString()+')';
    }catch{return '';}
  }
  function collabAvatarInfo(member){
    try{
      const base=String(member?.memberId||member?.id||'').split('~')[0];
      if(!base)return null;
      const rawUrl=String((teamAvatars()||{})[base]||'');
      let h=0;for(const c of base)h=(h*31+c.charCodeAt(0))>>>0;
      const color=COLLAB_AV_PALETTE[h%COLLAB_AV_PALETTE.length];
      const initial=[...String(member?.baseName||member?.name||'?').trim()][0]||'?';
      return {url:/^data:image\//.test(rawUrl)&&rawUrl.length<=262144?rawUrl:'',color,initial};
    }catch{return null;}
  }
  // collab-config-20261224: 「AI 自动改对话名」按团队存（settings.aiTitle），没设过时沿用全局设置；起名直接调模型，不受全局开关影响
  function collabTeamDefaultCfg(team){
    const s=team?.settings&&typeof team.settings==='object'?team.settings:{};
    const jc=s.judgeConfig&&typeof s.judgeConfig==='object'&&!Array.isArray(s.judgeConfig)?{...s.judgeConfig}:(s.judgeEffort?{reasoningEffort:String(s.judgeEffort)}:{});
    return {aiTitle:typeof s.aiTitle==='boolean'?s.aiTitle:isAiTitleEnabled(),judgeModel:s.judgeModel||'',judgeConfig:jc};
  }
  function collabChannelCfg(team,ch){
    const raw=ch&&team?.chatCollabCfg&&typeof team.chatCollabCfg==='object'?team.chatCollabCfg[ch]:null;
    if(!raw||typeof raw!=='object')return collabTeamDefaultCfg(team);
    const def=collabTeamDefaultCfg(team);
    const jc=raw.judgeConfig&&typeof raw.judgeConfig==='object'&&!Array.isArray(raw.judgeConfig)?{...raw.judgeConfig}:(raw.judgeEffort?{reasoningEffort:String(raw.judgeEffort)}:{});
    return {aiTitle:typeof raw.aiTitle==='boolean'?raw.aiTitle:def.aiTitle,judgeModel:raw.judgeModel!==void 0?raw.judgeModel:def.judgeModel,judgeConfig:raw.judgeConfig!==void 0||raw.judgeEffort!==void 0?jc:def.judgeConfig};
  }
  function collabFreezeChannelCfg(team,ch){
    if(!ch||String(ch).startsWith('sub:'))return false;
    if(!team.chatCollabCfg||typeof team.chatCollabCfg!=='object')team.chatCollabCfg={};
    if(team.chatCollabCfg[ch]&&typeof team.chatCollabCfg[ch]==='object')return false;
    team.chatCollabCfg[ch]=collabTeamDefaultCfg(team);
    return true;
  }
  function collabAiTitleOn(team,ch){
    if(ch&&team?.chatCollabCfg&&typeof team.chatCollabCfg[ch]?.aiTitle==='boolean')return team.chatCollabCfg[ch].aiTitle;
    const v=team?.settings?.aiTitle;return typeof v==='boolean'?v:isAiTitleEnabled();
  }
  async function collabGenTitle(modelRef,text){try{const lm=await collabPickLm(modelRef);const clean=String(text||'').replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g,'').trim();if(!lm||!clean)return '';let out=await collabLmShort(lm,'给下面这段团队协作对话起一个简短中文标题（不超过 14 个字，概括核心事项）。只输出标题本身，不要引号、句号或任何解释：\n\n'+clean.slice(0,1600),'',null,18000);out=out.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)[0]||'';return out.replace(/^标题\s*[:：]\s*/,'').replace(/^["'“”‘’《「【*#\s]+|["'“”‘’》」】。．.!！*\s]+$/g,'').trim().slice(0,28);}catch{return '';}}
  // collab-judge-20261224: 「判断回复模型」——没点名的群聊消息先判断谁需要回（无 = 关闭；follow = 每位成员用自己的模型判断；{vendor,id} = 指定模型一次判断全员）
  function collabTalkOrder(team,talk,managed,EF,ET){
    const pos=Object.fromEntries(talk.map(x=>[x.id,teamMemberPos(team,x.id)]));
    const byPos=(a,b)=>(pos[a.id]?.y??0)-(pos[b.id]?.y??0)||(pos[a.id]?.x??0)-(pos[b.id]?.x??0);
    const top=talk.filter(x=>!managed.has(x.id)&&team.edges.some(e=>e.type==='manage'&&EF(e)===x.id&&ET(e)!==x.id)).sort(byPos);
    return [...top,...talk.filter(x=>!top.includes(x)).sort(byPos)];
  }
  async function collabPickLm(ref){
    try{
      if(ref?.vendor==='allde-follow-chat'){const v=globalThis.__ocLastChatModel;ref=v&&v.vendor&&v.id?{vendor:v.vendor,id:v.id}:null;}
      if(!ref?.vendor||!ref?.id)return null;
      const list=await vscode.lm.selectChatModels({vendor:ref.vendor});
      return list.find(m=>m.id===ref.id)||null;
    }catch{return null;}
  }
  async function collabLmShort(lm,prompt,effort,token,maxMs=20000){
    const cts=new vscode.CancellationTokenSource();const t=setTimeout(()=>cts.cancel(),maxMs);const d=token?.onCancellationRequested?.(()=>cts.cancel());
    try{
      const r=await lm.sendRequest([vscode.LanguageModelChatMessage.User(prompt)],{justification:'判断协作成员是否需要回复',...(effort&&typeof effort==='object'&&Object.keys(effort).length?{configuration:effort}:typeof effort==='string'&&effort?{configuration:{reasoningEffort:effort}}:{})},cts.token);
      let out='';for await(const c of r.text){out+=c;if(out.length>400)break;}
      return out.replace(/<think>[\s\S]*?<\/think>/gi,'').trim();
    }finally{clearTimeout(t);try{d?.dispose?.();}catch{}cts.dispose();}
  }
  async function collabJudgeTargets(tid,ch,ord,members,team,text,judgeCfg,effort,token){
    const msg=String(text||'').slice(0,1200);
    const nmOf=x=>members.find(m=>m.id===x)?.name||x;
    const recent=(team.chat||[]).filter(m=>(m.channel||'group')===ch&&m.kind!=='task'&&String(m.text||'').trim()).slice(-8);
    if(!recent.length||String(recent.at(-1).text||'').trim()!==String(text||'').trim())recent.push({from:'user',text:msg});
    const hist=recent.map(m=>'['+(m.from==='user'?'用户':m.from==='system'?'系统':speaker(m,nmOf,team))+'] '+String(m.text||'').replace(/\s+/g,' ').slice(0,300)).join('\n');
    if(judgeCfg==='follow'){
      const flags=await Promise.all(ord.map(async x=>{
        try{
          const eff=portsEffective(tid,x,team,members);
          const lm=await collabPickLm(eff.model);if(!lm)return true;
          const out=await collabLmShort(lm,'你是团队成员「'+eff.name+'」（'+(eff.roleName||'成员')+'）。下面是团队群聊最近的记录，最后一条是用户刚发的（没有点名）：\n'+hist+'\n\n你自己判断要不要回复这条。只回答：是 或 否。',memberRequestOptions(eff).configuration||'',token);
          return !/^\s*(否|不|no\b)/i.test(out);
        }catch{return true;}
      }));
      return ord.filter((x,i)=>flags[i]).map(x=>x.id);
    }
    const lm=await collabPickLm(judgeCfg);
    if(!lm)return ord.map(x=>x.id);
    try{
      const out=await collabLmShort(lm,'团队成员：'+ord.map(x=>x.name+'（'+(x.roleName||'成员')+'）').join('、')+'。\n下面是团队群聊最近的记录，最后一条是用户刚发的（没有点名）：\n'+hist+'\n\n你来分析哪些成员需要回复这条。只输出成员名，用顿号分隔；都不需要就输出「无」。',effort,token);
      if(/^\s*无\s*$/.test(out))return [];
      const hit=ord.filter(x=>out.includes(x.name));
      return hit.length?hit.map(x=>x.id):ord.map(x=>x.id);
    }catch{return ord.map(x=>x.id);}
  }
  // collab-owner-20261224: 与旧引擎 deterministicOwnerUuid 相同的算法与种子（团队|频道|成员），规则中心只认 native-chat: 身份
  function collabNativeOwner(seed){const h=crypto.createHash('sha256').update(String(seed||'')).digest('hex');return `native-chat:${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;}
  // collab-relay-20261224: 协调者点名的成员还没回报完的集合（tid|频道|协调者 → 成员 id）
  const collabRelayPending=new Map();
  function buildCollabSpeakerSpec(tid,ch,member,allMembers,team,isLeader,dm,opts={}){
    const eff=portsEffective(tid,member,team,allMembers);
    if(isLeader&&!dm&&!opts.callback)collabRelayPending.delete(tid+'|'+ch+'|'+eff.id);
    const wsRoot=team.chatRoots?.[ch]||'';
    const permMode=chatPerm(tid,ch,team);
    const rel=teamAgentRelations(team,eff);
    const name=x=>allMembers.find(m=>m.id===x)?.name||x;
    const roster=allMembers.filter(m=>m.enabled).map(m=>`- @${m.name}（${m.roleName}）${m.id===eff.id?' 【你自己】':rel.up.includes(m.id)?' 【你的上级】':rel.down.includes(m.id)?' 【你的下级】':rel.peers.includes(m.id)?' 【同级】':''}${m.roleInstructions?'：'+String(m.roleInstructions).replace(/\s+/g,' ').slice(0,80):''}`).join('\n');
    const vis=visibleTo(team,eff.id,ch);
    const recentHist=vis.slice(-14).map(m=>{
      const toNote=m.to?.length?`（@ ${m.to.map(x=>x==='user'?'用户':name(x)).join('、')}）`:'';
      return `[${speaker(m,name,team)}]${toNote} ${String(m.text||'').slice(0,600)}`;
    }).join('\n');
    const delegatable=[...rel.peers,...rel.down].map(x=>allMembers.find(m=>m.id===x)).filter(m=>m&&m.enabled&&m.kind==='api').map(m=>'@'+m.name+'（'+m.roleName+'）').join('、')||'无';
    const rules=dm
      ? `私聊规则：仅以「${eff.name}」身份简洁作答，直接调用可用工具完成工作；给其他成员发消息、转达通知、沟通或同步反馈时，必须使用 \`allde_ai_chat\`（action="send"，传 member="对方名字" 或 target），消息会直接送达对方真实聊天窗口并拿到对方真实回复，禁止用 \`team_assign\` 代替发消息；需要查看群聊或话题记录时可按需调用 \`team_inspect(channel="group")\`。`
      : `群聊规则：\n- 仅以「${eff.name}」身份简洁作答，不替他人发言；直接使用可用工具完成工作。\n- 本群/话题内指派同团队 API 成员执行开发/设计/审查/测试/文档等任务，统一用 \`team_assign\`（或 @名字）并在派工后直接结束本轮回复，被指派成员会立即在当前群/话题内并行执行并自动唤回你；禁止用 \`allde_ai_chat\` 私聊同团队成员来派发或催促任务。\n- \`allde_ai_chat\` 仅用于跨模块联系主对话/蓝图/悬浮球，或用户明确要求给某成员发私信传话时使用。${isLeader?`\n- 你负责统筹与收尾：简单问答或单人可直接处理的事直接完成；涉及多环节的研发/创作任务，按团队规则与岗位职责把必要环节分别交给对应专职成员（可指派：${delegatable}，互不依赖的环节可同轮并行指派），不要自己代劳专职环节，也不必硬派无关岗位。`:''}`;
    // 静态身份与团队结构留在 instructions（<runtime_context>），保证多轮前缀缓存稳定；
    // 会每轮变化的近期群聊/本轮指派/回调说明放进 extraPromptContext（附在本轮 user 消息末尾）。
    const instructions=[
      `<team_member>`,
      `身份：${eff.name}（${eff.roleName}）${eff.roleInstructions?'\n职责：'+eff.roleInstructions:''}`,
      `关系：上级=${rel.up.map(name).join('、')||'无'} | 下级=${rel.down.map(name).join('、')||'无'} | 伙伴=${rel.peers.map(name).join('、')||'无'}`,
      `花名册：\n${roster}`,
      rules,
      isLeader&&team.rules?`团队规则：\n${team.rules}`:'',
      `</team_member>`
    ].filter(Boolean).join('\n\n');
    const assignedBlock=opts.assignedTask?`<assigned_task>\n派发人：${opts.assignedTask.by||'负责人'}\n任务：${opts.assignedTask.title}\n要求：${opts.assignedTask.goal}\n请直接用工具完成并简明汇报改动与结果。\n</assigned_task>`:'';
    const callbackBlock=isLeader&&!dm&&opts.callback?`<collab_callback>\n被指派成员已在本轮汇报（见近期群聊）：请先核对真实产物与当前进度。\n- 若当前阶段有缺漏或问题，继续指派对应成员返工；\n- 若还有必要的下游专职环节未完成（例如代码审查、测试/验收、文档同步等，按团队流程与任务实际需要决定，无关岗位无需硬派），请继续用 \`team_assign\` 推进下一环节（互不依赖的可同轮并行指派），不要自己跳过或代劳专职工作；\n- 仅当所有必要环节都已闭环达标时，再向用户给出简洁最终答复。\n</collab_callback>`:'';
    const judgedBlock=opts.judged?`<collab_parallel_reply>\n本消息未点名，大家并行回复：仅简短回答与你岗位相关的部分，非必要勿 @ 他人。\n</collab_parallel_reply>`:'';
    const memberMemBlock=eff.longTermMemory===true?formatMemberMemoryPromptBlock(eff.name,readMemberMemory(teamDir,eff).content):'';
    const extraPromptContext=[
      memberMemBlock,
      assignedBlock,
      callbackBlock,
      judgedBlock,
      !dm&&recentHist?`<team_recent_chat>\n${recentHist}\n</team_recent_chat>`:''
    ].filter(Boolean).join('\n\n');
    const personaParts=[collabPersonaBlock(eff).trim(),memberPromptLayer(eff).trim()].filter(Boolean);
    const personaOverride=personaParts.join('\n\n');
    const directCaller={kind:'member',teamId:tid,memberId:eff.id,channel:ch};
    const turnDelegations=[];
    const customTools=TEAM_TOOL_DEFINITIONS.map(def=>({
      definition:def,
      execute:async(args)=>{
        if(!dm&&def.name==='team_assign'){
          const tCur=teamLoad(tid),curAgents=teamAgents(tid,tCur);
          const rawMember=String(args?.member||'').replace(/^@/,'').trim();
          const pool=curAgents.filter(a=>a.onBoard||a.kind==='mcp');
          let target=pool.find(a=>a.name===rawMember)||null;
          if(!target){
            const sameBase=pool.filter(a=>a.baseName===rawMember&&a.enabled&&a.kind==='api');
            target=sameBase.find(a=>!turnDelegations.some(d=>d.target.id===a.id))||teamAgentByName(pool,rawMember);
          }
          if(target&&target.enabled&&target.kind==='api'){
            if(target.id!==eff.id&&!teamToolLeader(tCur,eff)){
              const rNow=teamAgentRelations(tCur,eff);
              if(!rNow.down.includes(target.id))throw Error(`${eff.name} 不是 ${target.name} 的上级，不能派任务。`);
            }
            const title=String(args?.title||'协作任务').trim().slice(0,200);
            const goal=String(args?.goal||title).trim();
            const existing=turnDelegations.find(d=>d.target.id===target.id);
            if(existing){existing.title+=' / '+title;existing.goal+='\n\n补充任务「'+title+'」：'+goal;}
            else turnDelegations.push({target,title,goal});
            try{const tdMap=globalThis.__ocCollabTurnDelegations||(globalThis.__ocCollabTurnDelegations=new Map());const tdKey=`${tid}|${ch}|${eff.id}`;const tdSet=tdMap.get(tdKey)||new Set();tdSet.add(target.id);tdMap.set(tdKey,tdSet);}catch{}
            try{pushEvent(tCur,{kind:'dispatch',from:eff.id,to:target.id,channel:ch,text:`${title}`});teamSave(tid,tCur);}catch{}
            const payload={ok:true,mode:'in_turn_parallel',assignee:target.name,title,note:'已加入本轮同对话并行执行队列：请勿再调用 allde_ai_chat 给对方发私信或催促，现在直接结束本轮回复即可立即触发被指派成员在当前群聊/话题内并行开工并实时展示完整过程；全部完成后会自动在同一轮内唤回你核对进度，决定继续派下一环节、返工或最终收尾。'};
            return {content:[{type:'text',text:JSON.stringify(payload,null,1)}],structuredContent:payload};
          }
        }
        return teamToolCall(def.name,args,{owner:`collab:${tid}:${eff.id}`,directCaller});
      }
    }));
    if(eff.longTermMemory===true){
      customTools.push({
        definition:MEMBER_MEMORY_TOOL_DEFINITION,
        execute:async(args)=>executeMemberMemoryTool(teamDir,eff,eff.name,args)
      });
    }
    const isReadOnlyMember=eff.readOnly===true;
    const allowTool=(tName)=>{
      if(tName==='allde_ai_chat')return true;
      if(eff.longTermMemory===true&&tName===MEMBER_MEMORY_TOOL_NAME)return true;
      if(isReadOnlyMember&&['apply_patch','write_files','run_command','send_command_input','desktop_act','desktop_uia','desktop_send_text','desktop_app'].includes(tName))return false;
      return true;
    };
    const mRef=eff.model&&eff.model.vendor&&eff.model.vendor!=='allde-follow-chat'?eff.model:null;
    const speakerOwnerId=collabNativeOwner(`${tid}|${ch}|${eff.id}`);
    try{
      const ownerMap=globalThis.__ocCollabOwnerMembers||(globalThis.__ocCollabOwnerMembers=new Map());
      ownerMap.set(speakerOwnerId,{teamId:tid,memberId:eff.id,memberName:eff.name,channel:ch,model:mRef?.id||''});
    }catch{}
    const turnStartedAt=Date.now();
    const turnTrace=[];
    const turnTraceById=new Map();
    const liveKey=`${tid}|${eff.id}`;
    const syncCollabLiveTrace=()=>{
      try{
        const LM=globalThis.__ocTeamLive||(globalThis.__ocTeamLive=new Map());
        LM.set(liveKey,{teamId:tid,memberId:eff.id,text:'',trace:turnTrace.slice(-60),taskCard:null,at:turnStartedAt,channel:ch});
      }catch{}
      schedulePostAll(120);
    };
    const onTrace=(item)=>{
      if(!item||typeof item!=='object')return;
      const d=item.data&&typeof item.data==='object'?item.data:{};
      if(item.type==='tool_call'){
        const cid=String(d.call_id||d.id||`tc_${turnTrace.length+1}`);
        const rawArgs=d.raw_input!==undefined?d.raw_input:d.arguments;
        const inputStr=typeof rawArgs==='string'?rawArgs:(()=>{try{return JSON.stringify(rawArgs??{});}catch{return '{}';}})();
        const rec=turnTraceById.get(cid);
        if(rec){
          if(d.name)rec.name=String(d.name);
          if(inputStr)rec.input=inputStr;
          rec.status='running';
        }else{
          const nextRec={k:'tool',id:cid,name:String(d.name||'tool'),input:inputStr,status:'running',at:Date.now()};
          turnTraceById.set(cid,nextRec);
          turnTrace.push(nextRec);
        }
        syncCollabLiveTrace();
      }else if(item.type==='tool_result'){
        const cid=String(d.call_id||d.id||'');
        const rawArgs=d.raw_input!==undefined?d.raw_input:d.arguments;
        const inputStr=typeof rawArgs==='string'?rawArgs:(()=>{try{return JSON.stringify(rawArgs??{});}catch{return '{}';}})();
        const isErr=Boolean(d.isError||d.is_error);
        const outStr=String(d.output??d.text??'');
        let rec=cid?turnTraceById.get(cid):null;
        if(!rec){
          rec={k:'tool',id:cid||`tr_${turnTrace.length+1}`,name:String(d.name||'tool'),input:inputStr,at:Date.now()};
          if(cid)turnTraceById.set(cid,rec);
          turnTrace.push(rec);
        }else{
          if(d.name&&!rec.name)rec.name=String(d.name);
          if(inputStr&&(!rec.input||rec.input==='{}'))rec.input=inputStr;
        }
        rec.status=isErr?'error':'ok';
        if(isErr)rec.error=outStr.slice(0,600)||'调用失败';
        if(typeof d.duration_ms==='number')rec.ms=d.duration_ms;
        else if(rec.at)rec.ms=Math.max(0,Date.now()-rec.at);
        syncCollabLiveTrace();
      }
    };
    return {
      member:eff,
      memberId:eff.id,
      memberName:eff.name,
      roleName:eff.roleName||'',
      assignedTask:opts.assignedTask||null,
      isLeader:Boolean(isLeader),
      coordinatorId:typeof opts.coordinatorId==='string'?opts.coordinatorId:'',
      relayDepth:Number.isInteger(opts.relayDepth)?opts.relayDepth:0,
      callback:Boolean(opts.callback),
      isDelegatedWorker:Boolean(!dm&&!isLeader&&(opts.assignedTask||opts.coordinatorId)),
      avatarMd:collabAvatarMd(eff),
      avatarInfo:collabAvatarInfo(eff),
      parallel:!!opts.parallel,
      ownerId:speakerOwnerId,
      root:wsRoot||void 0,
      readOnly:isReadOnlyMember,
      permissionMode:permMode,
      modelRef:mRef,
      modelConfig:eff.modelConfig||void 0,
      personaOverride,
      instructions,
      extraPromptContext,
      customTools,
      allowTool,
      onTrace,
      onFinish:async({answer,canceled,error,result})=>{
        try{globalThis.__ocCollabTurnDelegations?.delete(`${tid}|${ch}|${eff.id}`);}catch{}
        try{const LM=globalThis.__ocTeamLive;if(LM instanceof Map){LM.delete(liveKey);LM.delete(eff.id);}}catch{}
        for(const tr of turnTrace){if(tr.status==='running')tr.status=error?'error':'ok';}
        const editFiles=Array.isArray(result?.metadata?.alldeEditStats?.files)?result.metadata.alldeEditStats.files:[];
        const changedFiles=[];
        const seenCf=new Set();
        for(const ef of editFiles){
          const fp=String(ef?.absolutePath||ef?.path||'').trim();
          if(!fp)continue;
          const fk=collabNormPath(fp);
          if(seenCf.has(fk))continue;
          seenCf.add(fk);
          changedFiles.push({path:fp,relPath:String(ef?.path||fp),added:ef?.added,removed:ef?.removed});
        }
        // collab-parity-20261224: 回复失败写进团队记录并发系统通知（原群聊引擎的行为）
        if(!canceled&&error){sysMsg(tid,ch,`${eff.name} 回复失败：${error}`);void ocOsNotify('团队协作：'+eff.name+' 回复失败',String(error),'error');}
        // collab-judge-20261224: 判断后需要回复的成员依次发言（轮到时再生成，能看到前面成员的回复）
        const chainNext=()=>{const rest=opts.chainRest||[];if(canceled||!rest.length)return [];const nx=allMembers.find(x=>x.id===rest[0]);if(!nx)return [];const sp=buildCollabSpeakerSpec(tid,ch,nx,allMembers,teamLoad(tid),false,false,{judged:true,chainRest:rest.slice(1)});setTeamBusyState(tid,{memberId:sp.memberId,name:sp.memberName,channel:ch});return [sp];};
        if(canceled)return [];
        if(!answer&&!turnDelegations.length&&!turnTrace.length&&!changedFiles.length)return chainNext();
        const tNow=teamLoad(tid);
        const body=String(answer||'').replace(/^\s*#任务.*$/gm,'').replace(/^\s*#子代理.*$/gm,'');
        const mentioned=dm?[]:teamMentions(body,allMembers).filter(x=>x.id!==eff.id);
        if(answer||turnTrace.length||changedFiles.length){
          teamPush(tid,{
            from:eff.id,kind:'chat',text:answer||'',channel:ch,to:dm?[]:mentioned.map(x=>x.id),native:true,
            replyMs:Math.max(0,Date.now()-turnStartedAt),
            ...(turnTrace.length?{trace:turnTrace.slice(-80)}:{}),
            ...(changedFiles.length?{changedFiles}:{})
          });
          if(answer)for(const rv of reviewVerdicts(answer))try{await portsVerdict(tid,eff,rv,ch,allMembers);}catch{}
        }
        // collab-parity-20261224: #受阻 提醒用户、#子代理 行创建子代理（原群聊引擎的约定）
        for(const line of answer.split(/\r?\n/)){const bl=line.match(/^\s*#受阻\s*(.+)$/);if(!bl)continue;const why=bl[1].trim().slice(0,300);sysMsg(tid,ch,`⚠ ${eff.name} 卡住了，需要你处理：${why}`);void ocOsNotify('团队协作：'+eff.name+' 卡住了',why,'warning');}
        try{teamSpawnSubs(tid,eff,answer,ch,new vscode.CancellationTokenSource(),dm?null:(mentioned.length?mentioned.map(x=>x.id):null));}catch(errSub){output.appendLine('[collab] #子代理 '+(errSub?.message||errSub));}
        const relNow=teamAgentRelations(tNow,eff);
        for(const line of answer.split(/\r?\n/)){
          const tm=line.match(TASK_LINE);if(!tm)continue;
          const target=teamAgentByName(allMembers,tm[1]);if(!target)continue;
          if(target.id!==eff.id&&!relNow.down.includes(target.id))continue;
          if(!dm&&target.enabled&&target.kind==='api'){
            const title=tm[2].trim(),goal=tm[3].trim();
            const existing=turnDelegations.find(d=>d.target.id===target.id);
            if(existing){existing.title+=' / '+title;existing.goal+='\n\n补充任务「'+title+'」：'+goal;}
            else turnDelegations.push({target,title,goal});
          }else{
            try{await teamCreateTask(tid,target,tm[2].trim(),tm[3].trim(),eff.id,ch);}catch{}
          }
        }
        if(dm)return [];
        // collab-relay-20261224: 被点名的成员接着在群里回复；都回报完后再叫协调者汇总（原群聊引擎的行为，迁到原生引擎时丢了）
        const coord=opts.coordinatorId||((isLeader||turnDelegations.length)?eff.id:'');
        const pk=tid+'|'+ch+'|'+coord;
        const latest=teamLoad(tid);
        const delegatedById=new Map(turnDelegations.map(d=>[d.target.id,d]));
        const nextCandidates=[];
        const seenNext=new Set();
        for(const d of turnDelegations){
          if(!d.target.enabled||d.target.kind!=='api'||d.target.id===eff.id||seenNext.has(d.target.id))continue;
          seenNext.add(d.target.id);
          nextCandidates.push({member:d.target,assignedTask:{title:d.title,goal:d.goal,by:eff.name}});
        }
        for(const x of mentioned){
          if(!x.enabled||x.kind!=='api'||x.id===coord||seenNext.has(x.id)||(opts.chainRest||[]).includes(x.id)||(opts.turnSeen&&opts.turnSeen.has(x.id)))continue;
          seenNext.add(x.id);
          const d=delegatedById.get(x.id);
          nextCandidates.push({member:x,assignedTask:d?{title:d.title,goal:d.goal,by:eff.name}:null});
        }
        const next=nextCandidates.map(item=>buildCollabSpeakerSpec(tid,ch,item.member,allMembers,latest,false,false,{coordinatorId:coord,relayDepth:opts.relayDepth||0,turnSeen:opts.turnSeen,assignedTask:item.assignedTask}));
        if(opts.turnSeen)for(const s of next)opts.turnSeen.add(s.memberId);
        if(next.length>1){
          for(const s of next)s.parallel=true;/* collab-parallel-20261224: 同时点名/指派的几位成员并行执行 */
          const activeList=next.map(s=>({id:s.memberId,name:s.memberName,task:s.assignedTask?.title||''}));
          setTeamBusyState(tid,{memberId:next[0].memberId,nodeId:next[0].memberId,memberIds:activeList.map(x=>x.id),members:activeList,name:activeList.map(x=>x.name).join('、'),channel:ch});
          postAll();
          for(const s of next){
            s.onParallelDone=()=>{
              const cur=teamBusy.get(tid);
              if(!cur||!Array.isArray(cur.members))return;
              const rem=cur.members.filter(x=>x.id!==s.memberId);
              if(rem.length){
                setTeamBusyState(tid,{...cur,memberId:rem[0].id,nodeId:rem[0].id,memberIds:rem.map(x=>x.id),members:rem,name:rem.map(x=>x.name).join('、')});
                postAll();
              }
            };
          }
        }else if(next[0]){
          setTeamBusyState(tid,{memberId:next[0].memberId,nodeId:next[0].memberId,memberIds:[next[0].memberId],members:[{id:next[0].memberId,name:next[0].memberName,task:next[0].assignedTask?.title||''}],name:next[0].memberName,channel:ch});
          postAll();
        }
        if(!coord)return [...next,...chainNext()];
        const pend=collabRelayPending.get(pk)||new Set();
        if(!isLeader)pend.delete(eff.id);
        for(const s of next)pend.add(s.memberId);
        if(pend.size){collabRelayPending.set(pk,pend);return next;}
        collabRelayPending.delete(pk);
        if(!isLeader){
          const lead=allMembers.find(x=>x.id===coord);
          if(lead&&lead.enabled&&lead.kind==='api'){
            setTeamBusyState(tid,{memberId:lead.id,nodeId:lead.id,memberIds:[lead.id],members:[{id:lead.id,name:lead.name,task:''}],name:lead.name,channel:ch});
            postAll();
            next.push(buildCollabSpeakerSpec(tid,ch,lead,allMembers,latest,true,false,{coordinatorId:coord,callback:true,relayDepth:(opts.relayDepth||0)+1,turnSeen:opts.turnSeen}));
          }
        }
        return next;
      }
    };
  }
  const collabTurnHooks=({
    planTurn:async(collabKey,ctx)=>{
      const m=String(collabKey||'').match(/^collab:([^:]+):(.+)$/);
      if(!m)return null;
      const tid=m[1],ch=m[2];
      const text=String(ctx?.request?.prompt||'').trim();
      const updateTicket=ctx?.updateTicket&&ctx.updateTicket.surface==='collab'?ctx.updateTicket:null;
      const team=teamLoad(tid);
      const allAgents=teamAgents(tid,team);
      if(ch.startsWith('sub:')){
        const subId=ch.slice(4);
        const sub=(team.subagents||[]).find(s=>s.id===subId);
        const parent=sub?allAgents.find(a=>a.id===sub.parentId||a.memberId===sub.parentId):null;
        if(!sub||!parent)return {error:'子代理或父成员已不存在。'};
        subCancelCleanup(tid,sub.id);delete sub.finishedAt;
        if(text&&!updateTicket)sub.history=[...(sub.history||[]),{role:'user',text,at:new Date().toISOString()}];
        sub.status='running';
        teamSave(tid,team);
        setTeamBusyState(tid,{memberId:parent.id,subId:sub.id,name:`${parent.name} 的子代理 ${sub.name}`,channel:ch});
        postAll();
        const eff=portsEffective(tid,parent,team,allAgents);
        const mRef=eff.model&&eff.model.vendor&&eff.model.vendor!=='allde-follow-chat'?eff.model:null;
        return {
          isDm:true,
          speakers:[{
            member:eff,
            memberId:sub.id,
            memberName:sub.name,
            roleName:`${parent.name} 的子代理`,
            ownerId:collabNativeOwner(`${tid}|${ch}|sub`),
            root:team.chatRoots?.[ch]||void 0,
            readOnly:eff.readOnly===true,
            permissionMode:chatPerm(tid,ch,team),
            modelRef:mRef,
            modelConfig:eff.modelConfig||void 0,
            instructions:`你是 ${parent.name}（${parent.roleName}）创建的临时子代理「${sub.name}」。直接完成用户/父成员交代的任务，给出准确简洁的结果。`,
            onFinish:async({answer,canceled})=>{
              const v=teamLoad(tid),s=(v.subagents||[]).find(x=>x.id===subId);
              if(s){
                if(!canceled&&answer)s.history=[...(s.history||[]),{role:'sub',text:answer,at:new Date().toISOString()}];
                s.status='idle';s.finishedAt=Date.now();
                teamSave(tid,v);subScheduleCleanup(tid,s.id);
              }
              return [];
            }
          }],
          onTurnComplete:async({canceled,updateSuspended})=>{
            if(!updateSuspended)clearTeamBusyState(tid,!!canceled);
            postAll();
          }
        };
      }
      const dm=ch.startsWith('dm:');
      const members=dm?allAgents:allAgents.filter(a=>a.onBoard);
      // update-lossless-20261226: resume exact interrupted collab speaker(s) & coordinator queue without duplicating user message or re-running judge.
      const savedSpeakers=Array.isArray(updateTicket?.collabState?.speakers)?updateTicket.collabState.speakers.filter(s=>s&&s.memberId):[];
      if(updateTicket&&savedSpeakers.length>0){
        if(teamCancel.get(tid))return {directMessage:'团队还在回复上一条消息，请稍等或点「停止」。'};
        try{teamLeaseTake(tid,ch);}catch(errLease){return {directMessage:String(errLease?.message||errLease)};}
        const latestTeam=teamLoad(tid);
        const turnSeen=new Set(savedSpeakers.map(s=>s.memberId));
        const restoredSpeakers=[];
        for(const s of savedSpeakers){
          const mem=members.find(x=>x.id===s.memberId)||allAgents.find(x=>x.id===s.memberId);
          if(!mem||!mem.enabled||mem.kind!=='api')continue;
          const sp=buildCollabSpeakerSpec(tid,ch,mem,members,latestTeam,Boolean(s.isLeader),dm,{
            parallel:Boolean(s.parallel),
            coordinatorId:typeof s.coordinatorId==='string'?s.coordinatorId:'',
            relayDepth:Number.isInteger(s.relayDepth)?s.relayDepth:0,
            assignedTask:s.assignedTask||null,
            callback:Boolean(s.callback),
            turnSeen
          });
          if(s.coordinatorId&&!s.isLeader){
            const pk=tid+'|'+ch+'|'+s.coordinatorId;
            const pend=collabRelayPending.get(pk)||new Set();
            pend.add(mem.id);
            collabRelayPending.set(pk,pend);
          }
          restoredSpeakers.push(sp);
        }
        if(restoredSpeakers.length){
          const activeList=restoredSpeakers.map(s=>({id:s.memberId,name:s.memberName,task:s.assignedTask?.title||''}));
          setTeamBusyState(tid,{memberId:restoredSpeakers[0].memberId,nodeId:restoredSpeakers[0].memberId,memberIds:activeList.map(x=>x.id),members:activeList,name:activeList.map(x=>x.name).join('、'),channel:ch});
          if(restoredSpeakers.length>1){
            for(const s of restoredSpeakers){
              s.onParallelDone=()=>{const cur=teamBusy.get(tid);if(!cur||!Array.isArray(cur.members))return;const rem=cur.members.filter(x=>x.id!==s.memberId);if(rem.length){setTeamBusyState(tid,{...cur,memberId:rem[0].id,nodeId:rem[0].id,memberIds:rem.map(x=>x.id),members:rem,name:rem.map(x=>x.name).join('、')});postAll();}};
            }
          }
          postAll();
          collabNativeActive.add(tid+'|'+ch);
          return {
            isDm:dm,
            speakers:restoredSpeakers,
            onTurnComplete:async({canceled,updateSuspended})=>{
              collabNativeActive.delete(tid+'|'+ch);
              teamLeaseDrop(tid);
              if(!updateSuspended){
                clearTeamBusyState(tid,!!canceled);
                collabMirrorSchedule(tid,ch,300);
              }
              postAll();
            }
          };
        }
        teamLeaseDrop(tid);
      }
      const body=text.replace(/^\s*#任务.*$/gm,'');
      let targets=[];
      let dmTarget=null;
      if(dm){
        const raw=ch.slice(3);
        dmTarget=allAgents.find(a=>a.id===raw||a.memberId===raw)||null;
        if(!dmTarget)return {error:'私聊对象不存在。'};
        targets=[dmTarget.id];
      }else{
        const typed=teamMentions(body,members).map(x=>x.id);
        const pinned=(pinnedTargetsByKey.get(tid+'|'+ch)||[]).filter(pid=>members.some(x=>x.id===pid));
        targets=[...new Set([...pinned,...typed])];
      }
      if(text&&!updateTicket){
        if(!ch.startsWith('sub:')){const vf=teamLoad(tid);if(collabFreezeChannelCfg(vf,ch))teamSave(tid,vf);}
        const peerMeta=extractAiPeerMetaFromTurn(ctx?.request);
        if(peerMeta){
          const senderBadge=`${peerMeta.surfaceLabel||'AI'} · ${peerMeta.name||'AllDe AI'}`;
          teamPush(tid,{from:`ai:${senderBadge}`,aiName:senderBadge,aiPeerIncoming:true,aiSender:peerMeta,kind:'chat',text,channel:ch,to:dm?[]:targets,native:true});
        }else{
          teamPush(tid,{from:'user',kind:'chat',text,channel:ch,to:dm?[]:targets,native:true});
        }
        if(ch==='group'&&collabAiTitleOn(teamLoad(tid),ch)){try{const v0=teamLoad(tid);if(!v0.groupTitle&&(v0.chat||[]).filter(x=>(x.channel||'group')==='group'&&x.from==='user').length===1){const pickM=members.find(x=>x.enabled&&x.kind==='api'&&x.model);void collabGenTitle(pickM?.model,body).then(aiT=>{if(!aiT)return;const v2=teamLoad(tid);if(!v2.groupTitle){v2.groupTitle=aiT;teamSave(tid,v2);postAll();}}).catch(()=>{});}}catch{}}
        if(ch.startsWith('t:')){
          try{
            const v=teamLoad(tid),th=(v.threads||[]).find(x=>'t:'+x.id===ch);
            if(th&&!th.title){
              th.title=body.replace(/(^|\s)@\S+/g,' ').replace(/\s+/g,' ').trim().slice(0,28)||'新对话';
              /* collab-config-20261224: 开了「AI 自动改对话名」就让 AI 起名 */const quickT=th.title;if(collabAiTitleOn(v,ch)){const pickM=members.find(x=>x.enabled&&x.kind==='api'&&x.model);void collabGenTitle(pickM?.model,body).then(aiT=>{if(!aiT)return;const v2=teamLoad(tid),t2=(v2.threads||[]).find(x=>'t:'+x.id===ch);if(t2&&(!t2.title||t2.title===quickT)){t2.title=aiT;teamSave(tid,v2);postAll();}}).catch(()=>{});}
              teamSave(tid,v);
            }
          }catch{}
        }
      }
      let leaders=[],judged=false;
      if(!targets.length&&!dm){
        const curTeam=teamLoad(tid),EF=e=>teamEndKey(e,'from'),ET=e=>teamEndKey(e,'to');
        const managed=new Set(curTeam.edges.filter(e=>e.type==='manage'&&EF(e)!==ET(e)).map(ET));
        const talk=members.filter(x=>x.enabled&&x.kind==='api'&&teamOnCanvas(curTeam,x.id));
        // collab-parity-20261224: 受阻恢复——上一条成员发言标了 #受阻，用户直接回复（没 @ 人）时交回那位成员继续
        {const prior=(curTeam.chat||[]).filter(m=>(m.channel||'group')===ch&&m.from!=='user'&&m.from!=='system').slice(-3).reverse();const hit=prior.find(m=>/^\s*#受阻\b/m.test(String(m.text||''))&&talk.some(x=>x.id===m.from));if(hit)targets=[hit.from];}
        // collab-judge-20261224: 设了「判断回复模型」时，没点名的群聊消息先判断谁需要回，不需要的不回
        {const chCfg=collabChannelCfg(curTeam,ch),judgeCfg=chCfg.judgeModel;
        if(!targets.length&&judgeCfg==='all'){targets=collabTalkOrder(curTeam,talk,managed,EF,ET).map(x=>x.id);judged=true;}
        else if(!targets.length&&judgeCfg&&judgeCfg!=='leader'){
          const ord=collabTalkOrder(curTeam,talk,managed,EF,ET);
          try{ctx?.stream?.progress?.('成员正在判断要不要回复…');}catch{}
          targets=await collabJudgeTargets(tid,ch,ord,members,curTeam,text,judgeCfg,chCfg.judgeConfig,ctx?.token);
          judged=true;
          if(!targets.length)return {directMessage:'> 成员都判断这条不需要自己回复。'};
        }}
        if(judged&&targets.length<=1)judged=false;
        if(!targets.length)targets=talk.filter(x=>!managed.has(x.id)&&curTeam.edges.some(e=>e.type==='manage'&&EF(e)===x.id&&ET(e)!==x.id)).map(x=>x.id);
        if(targets.length)leaders=judged?[]:targets.slice();
        if(!targets.length){
          const pos=Object.fromEntries(talk.map(x=>[x.id,teamMemberPos(curTeam,x.id)]));
          const lead=talk.slice().sort((a,b)=>(pos[a.id]?.y??0)-(pos[b.id]?.y??0)||(pos[a.id]?.x??0)-(pos[b.id]?.x??0))[0];
          if(lead){targets=[lead.id];leaders=[lead.id];}
        }
        if(!targets.length){
          return {directMessage:members.length?'画布上没有可对话的 API 成员（外部 MCP 成员仅接收任务）。':'画布上还没有成员。先在「画布」添加成员，或切到「成员」页新建成员。'};
        }
      }else if(!dm){
        leaders=targets.slice();
      }
      // collab-parity-20261224: 原生回合也拿团队运行租约（同一团队同时只跑一轮，跨窗口同样互斥），回合结束释放
      if(collabNativeActive.has(tid+'|'+ch))return {directMessage:'当前对话还在回复上一条消息，请稍等或点「停止」。'};
      if(teamCancel.get(tid))return {directMessage:'团队还在回复上一条消息，请稍等或点「停止」。'};
      try{teamLeaseTake(tid,ch);}catch(errLease){return {directMessage:String(errLease?.message||errLease)};}
      const latestTeam=teamLoad(tid);
      const leaderSet=new Set(leaders);
      const speakers=[],chainRest=[],turnSeen=new Set(targets);let chainStarted=false;
      for(const targetId of targets){
        const mem=members.find(x=>x.id===targetId);
        if(!mem)continue;
        if(!mem.enabled){speakers.push({memberId:mem.id,noteMessage:`> ${mem.name} 已停用，未回复。`});continue;}
        if(mem.kind!=='api'){speakers.push({memberId:mem.id,noteMessage:`> ${mem.name} 是外部 MCP 成员，不能直接聊天；可派任务给它。`});continue;}
        speakers.push(buildCollabSpeakerSpec(tid,ch,mem,members,latestTeam,!dm&&leaderSet.has(mem.id),dm,judged&&targets.length>1?{judged:true,parallel:true,turnSeen}:{turnSeen}));
      }
      if(!speakers.length){teamLeaseDrop(tid);return {directMessage:'当前没有可回复的成员。'};}
      const activeSps=speakers.filter(s=>!s.noteMessage);
      if(activeSps.length>1&&activeSps.every(s=>s.parallel)){
        const activeList=activeSps.map(s=>({id:s.memberId,name:s.memberName,task:s.assignedTask?.title||''}));
        setTeamBusyState(tid,{memberId:activeSps[0].memberId,nodeId:activeSps[0].memberId,memberIds:activeList.map(x=>x.id),members:activeList,name:activeList.map(x=>x.name).join('、'),channel:ch});
        for(const s of activeSps){
          s.onParallelDone=()=>{const cur=teamBusy.get(tid);if(!cur||!Array.isArray(cur.members))return;const rem=cur.members.filter(x=>x.id!==s.memberId);if(rem.length){setTeamBusyState(tid,{...cur,memberId:rem[0].id,nodeId:rem[0].id,memberIds:rem.map(x=>x.id),members:rem,name:rem.map(x=>x.name).join('、')});postAll();}};
        }
      }else if(activeSps[0]){
        setTeamBusyState(tid,{memberId:activeSps[0].memberId,nodeId:activeSps[0].memberId,memberIds:[activeSps[0].memberId],members:[{id:activeSps[0].memberId,name:activeSps[0].memberName,task:activeSps[0].assignedTask?.title||''}],name:activeSps[0].memberName,channel:ch});
      }
      postAll();
      collabNativeActive.add(tid+'|'+ch);
      return {
        isDm:dm,
        speakers,
        onTurnComplete:async({canceled,updateSuspended})=>{
          collabNativeActive.delete(tid+'|'+ch);
          teamLeaseDrop(tid);
          if(!updateSuspended){
            collabMirrorSchedule(tid,ch,300);
            clearTeamBusyState(tid,!!canceled);
          }
          postAll();
        }
      };
    },
    onStateChange:(info)=>{
      const m=String(info?.key||'').match(/^collab:([^:]+):(.+)$/);
      if(!m)return;
      const tid=m[1],ch=m[2];
      if(typeof info.serializedData==='string'&&info.serializedData.trim()){
        writeCollabNativeSession(tid,ch,info.serializedData);
      }else if(info.cleared===true&&info.requestCount===0){
        deleteCollabNativeSession(tid,ch);
      }
      const rec=ensureCollabConvAct(tid,ch);
      const mk=tid+'|'+ch;
      if(typeof info.resource==='string'&&info.resource)collabResourceByKey.set(mk,info.resource);
      if(info.needsInput){
        rec.status=COLLAB_ST_NEEDS_INPUT;rec.seenReqId='';
        refreshCollabNativePending(tid,ch,info.resource,0);
      }else if(info.inProgress){
        if(rec.status!==COLLAB_ST_IN_PROGRESS){
          collabNativePendingByKey.delete(mk);
          touchCollabConvStart(tid,ch);
        }else{
          collabNativePendingByKey.delete(mk);
        }
      }else if(rec.status===COLLAB_ST_IN_PROGRESS||rec.status===COLLAB_ST_NEEDS_INPUT){
        collabNativePendingByKey.delete(mk);
        finishCollabConvTurn(tid,ch,false);
      }
      syncCollabSurfaceStatus();
      schedulePostAll(80);
    }
  });
  // collab-hooks-20261224: 原生聊天（registerAllDeNativeChat）比本模块晚注册，bridge.collabChat 就绪后再装钩子
  let installCollabHooks = () => false;
  {
    let hookedTo=null,hookTimer=null;
    installCollabHooks=()=>{const cc=bridge.collabChat;if(!cc?.setTurnHooks)return false;if(hookedTo!==cc){cc.setTurnHooks(collabTurnHooks);hookedTo=cc;try{output.appendLine('[collab] turn hooks installed');}catch{}}if(hookTimer){clearInterval(hookTimer);hookTimer=null;}return true;};
    globalThis.__ocInstallCollabHooks=installCollabHooks;
    if(!installCollabHooks()){
      hookTimer=setInterval(installCollabHooks,250);
      hookTimer.unref?.();
    }
    context.subscriptions.push({dispose(){if(hookTimer){clearInterval(hookTimer);hookTimer=null;}if(globalThis.__ocInstallCollabHooks===installCollabHooks)delete globalThis.__ocInstallCollabHooks;}});
  }
  // collab-config-20261224: 协作聊天输入框下的「配置」下拉（AI 自动改对话名 / 判断回复模型 / 判断思考强度）
  context.subscriptions.push(vscode.commands.registerCommand('allde.collab.config',async(arg)=>{
    const km=String(arg?.key||'').match(/^collab:([^:]+):(.+)$/);const tid=km?.[1]||selected.collaboration;const ch=km?.[2]||'';if(!tid)return null;
    const v0=teamLoad(tid);
    const started=typeof arg?.started==='boolean'?arg.started:(ch?teamChannelStarted(v0,ch):false);
    if(arg?.op==='set'){
      if(arg.name==='aiTitle'||arg.name==='judgeModel'||arg.name==='judgeEffort'||arg.name==='judgeConfig'){
        const v=teamLoad(tid);
        const normVal=arg.name==='aiTitle'
          ?!!arg.value
          :arg.name==='judgeModel'
            ?(['follow','all','leader'].includes(arg.value)?arg.value:arg.value&&typeof arg.value==='object'&&arg.value.vendor&&arg.value.id?{vendor:String(arg.value.vendor),id:String(arg.value.id),name:String(arg.value.name||arg.value.id)}:'')
            :arg.name==='judgeConfig'
              ?(arg.value&&typeof arg.value==='object'&&!Array.isArray(arg.value)?Object.fromEntries(Object.entries(arg.value).filter(([k,x])=>typeof k==='string'&&k.length<80&&(typeof x==='string'||typeof x==='number'||typeof x==='boolean'))):{})
              :String(arg.value||'');
        if(started&&ch&&!ch.startsWith('sub:')){
          collabFreezeChannelCfg(v,ch);
          v.chatCollabCfg[ch]={...v.chatCollabCfg[ch],[arg.name]:normVal};
        }else{
          v.settings={...(v.settings&&typeof v.settings==='object'?v.settings:{}),[arg.name]:normVal};
          if(ch&&v.chatCollabCfg)delete v.chatCollabCfg[ch];
        }
        teamSave(tid,v);postAll();
      }
    }
    const vNow=teamLoad(tid);
    const out=started&&ch&&!ch.startsWith('sub:')?collabChannelCfg(vNow,ch):collabTeamDefaultCfg(vNow);
    if(out.judgeModel&&typeof out.judgeModel==='object'){try{await vscode.lm.selectChatModels({vendor:out.judgeModel.vendor});}catch{}}
    return out;
  }));
  function speaker(m,name,team){if(m.aiPeerIncoming&&m.aiSender)return `来自 AI（非用户本人）· ${m.aiSender.surfaceLabel||'AI'} · ${m.aiSender.name||'AllDe AI'}`;if(m.from==='user')return '用户';if(m.from==='system')return '系统';if(String(m.from).startsWith('ai:'))return `外部 AI ${m.aiName||String(m.from).slice(3)}`;if(String(m.from).startsWith('sub:')){const s=team.subagents.find(x=>'sub:'+x.id===m.from);return `子代理 ${s?.name||'已删除'}`;}return name(m.from);}
  // ---------- canvas-console: 画布控制台（AI 身份/状态/活动/等你），数据只来自真实记录 ----------
  const canvasProjects=()=>{try{return teamsList().map(t=>({id:t.id,name:t.name,root:teamRoot(t.id)}));}catch{return [];}};
  const canvasFromName=(id,m)=>{if(m.from==='user')return '用户';if(m.from==='system')return '系统';if(String(m.from).startsWith('ai:'))return m.aiName||String(m.from).slice(3);if(String(m.from).startsWith('sub:')){const s=teamLoad(id).subagents.find(x=>'sub:'+x.id===m.from);return '子代理 '+(s?.name||'已删除');}try{return teamAgents(id).find(x=>x.id===m.from)?.name||teamMembers(id).find(x=>x.id===m.from)?.name||m.from;}catch{return m.from;}};
  canvasConsole.configure({storeDir:teamDir,backend:{
    projects:canvasProjects,
    currentProjectId:()=>selected.collaboration&&selected.collaboration!=='global'?selected.collaboration:service.currentWorkspaceId(),
    // 外部 AI 群聊与任务线：按 channel 过滤（默认 group），保留私聊/回执/引用元数据交由 GroupChatSidecar 做按身份可见性隔离
    read:(id,channel='group')=>teamLoad(id).chat.filter(m=>(m.channel||'group')===(channel||'group')&&(!m.to||!m.to.length||m.privateTo)&&!m.fold&&m.kind!=='stream').map(m=>({id:m.id,time:m.time,cursor:m.time+'|'+m.id,from:m.from,fromName:canvasFromName(id,m),text:String(m.text||''),privateTo:m.privateTo||null,replyTo:m.replyTo||null,receipt:m.receipt===true,eventKind:m.eventKind||null})),
    post:(id,message)=>{const msg={id:message?.id||crypto.randomUUID(),time:message?.time||new Date().toISOString(),channel:message?.channel||'group',to:message?.privateTo?[message.privateTo]:[],...message};teamPush(id,msg);if(msg.kind==='ai'&&(msg.channel||'group')==='group'&&!msg.privateTo&&!msg.receipt&&!/^接单：/.test(String(msg.text||'')))setTimeout(()=>teamWakeFromAi(id,msg.text),0);/* team-tools-20261210 */return {...msg,cursor:msg.time+'|'+msg.id,fromName:canvasFromName(id,msg)};},
    browser:canvasBrowser(),
    // duty-takeover-20261128: 值守接班和任务卡接班一致——切工作区、确认规则、列出上一位没完成的任务卡
    tasks:()=>{try{return bridge.dispatcher?.taskStore?.snapshot?.().tasks||[];}catch{return [];}},
    takeoverWorkspace:(owners,root)=>service.setTakeoverWorkspace?.(owners,root),
    startForOwner:(owner,wsId)=>{try{return owner?service.start?.(owner,wsId?{workspace_id:wsId}:{}):null;}catch{return null;}}
  }});
  /** AllDe 内置浏览器（VS Code browser 提案 API + CDP 截图）。API 不可用时如实报告，不显示假预览。 */
  function canvasBrowser(){
    const api=()=>{try{const tabs=vscode.window.browserTabs;return Array.isArray(tabs)?tabs:null;}catch(error){canvasBrowserReason=String(error?.message||error).slice(0,200);return null;}};
    const ids=new WeakMap();let n=0;const idOf=t=>{let id=ids.get(t);if(!id){id='tab'+(++n);ids.set(t,id);}return id;};
    return {
      available:()=>!!api(),
      reason:()=>canvasBrowserReason||'browser API 未开放',
      list:()=>(api()||[]).map(t=>({id:idOf(t),title:String(t.title||''),url:String(t.url||''),tab:t})),
      open:async url=>{const resolved=await resolveBrowserUrl(url);const t=await vscode.window.openBrowserTab(resolved.url);return {id:idOf(t),title:String(t.title||''),url:String(t.url||resolved.url),localPath:resolved.localPath||null};},
      close:async id=>{const t=(api()||[]).find(x=>idOf(x)===id);if(t)await t.close();},
      /* allde-browser-20261210：切到同一个浏览器标签（AI 正在用的页面），用户可以直接接手操作；不另开副本。 */
      show:async (id,opts)=>{const t=(api()||[]).find(x=>idOf(x)===id);if(!t)throw Error('这个浏览器标签已经关闭。');if(typeof t.show!=='function')throw Error('当前版本的浏览器 API 不支持切换标签。');await t.show({viewColumn:opts?.beside?vscode.ViewColumn.Beside:undefined,preserveFocus:!!opts?.preserveFocus});return {ok:true,via:'browserTab'};},
      find:id=>(api()||[]).find(x=>idOf(x)===id)||null
    };
  }
  let canvasBrowserReason='';const canvasShots=new Map();let canvasShotBusy=false,canvasWanted=0;
  async function canvasCdp(tab){let entry=canvasShots.get(tab.id);if(entry?.session&&!entry.closed)return entry;
    const session=await tab.tab.startCDPSession();let seq=0;const waiters=new Map();entry={...(entry||{}),session,closed:false,send:(method,params,sessionId)=>new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{waiters.delete(id);reject(Error('CDP 超时：'+method));},8000);waiters.set(id,{resolve,reject,timer});session.sendMessage({id,method,params:params||{},...(sessionId?{sessionId}:{})}).catch(error=>{clearTimeout(timer);waiters.delete(id);reject(error);});})};
    session.onDidReceiveMessage(m=>{const w=m&&waiters.get(m.id);if(!w)return;waiters.delete(m.id);clearTimeout(w.timer);if(m.error)w.reject(Error(m.error.message||'CDP 错误'));else w.resolve(m.result||{});});
    session.onDidClose(()=>{entry.closed=true;});canvasShots.set(tab.id,entry);return entry;}
  /** 画布可见且处于浏览器预览页签时，约每 2.5 秒给每个标签截一张小图（最多 6 个），只在内存里保留最新一张（allde-browser-20261210：5 秒 → 2.5 秒）。 */
  async function canvasShootAll(){if(canvasShotBusy||Date.now()-canvasWanted>12000)return;const anyVisible=panels.get('collaboration')?.visible===true||[...standaloneCollabPanels.values()].some(e=>e?.panel?.visible===true);if(!anyVisible)return;canvasShotBusy=true;let changed=false;try{const br=canvasConsole.backend?.browser;if(!br?.available())return;
    const ownedTabs=br.list().filter(t=>{const o=canvasConsole.tabOwner(t.id);return Boolean(o&&!String(o).startsWith('local:'));});
    for(const t of ownedTabs.slice(0,6)){const prev=canvasShots.get(t.id);if(prev?.at&&Date.now()-prev.at<2200)continue;
      try{const c=await canvasCdp(t);let r;try{r=await c.send('Page.captureScreenshot',{format:'jpeg',quality:45,fromSurface:true});}catch(first){/* 会话组可能是浏览器级：先附加到页面 target 再截图 */if(!c.pageSession){const targets=await c.send('Target.getTargets');const page=(targets.targetInfos||[]).find(x=>x.type==='page');if(!page)throw first;const att=await c.send('Target.attachToTarget',{targetId:page.targetId,flatten:true});c.pageSession=att.sessionId;}r=await c.send('Page.captureScreenshot',{format:'jpeg',quality:45,fromSurface:true},c.pageSession);}
        if(r?.data){c.shot='data:image/jpeg;base64,'+r.data;c.at=Date.now();c.error='';changed=true;}}
      catch(error){const c=canvasShots.get(t.id)||{};c.error=String(error?.message||error).slice(0,160);c.at=Date.now();canvasShots.set(t.id,c);}}
    const live=new Set(ownedTabs.map(t=>t.id));for(const [id,c] of canvasShots)if(!live.has(id)){try{c.session?.close();}catch{}canvasShots.delete(id);changed=true;}}finally{canvasShotBusy=false;}
    if(changed){const mainP=panels.get('collaboration');if(mainP&&mainP.visible!==false)safePost(mainP,{type:'canvasState',value:canvasSnapshot(false)});for(const entry of standaloneCollabPanels.values()){if(entry?.panel&&entry.panel.visible!==false)safePost(entry.panel,{type:'canvasState',value:scopedCanvasSnapshot(entry.teamId,entry.channel,false)});}}}
  const canvasShotTimer=setInterval(()=>{void canvasShootAll();},2500);context.subscriptions.push({dispose:()=>{clearInterval(canvasShotTimer);for(const c of canvasShots.values()){try{c.session?.close();}catch{}}}});
  function canvasBrowserView(){const br=canvasConsole.backend?.browser;if(!br)return {available:false,tabs:[]};if(!br.available())return {available:false,reason:br.reason(),tabs:[]};
    return {available:true,tabs:br.list().map(t=>{const c=canvasShots.get(t.id)||{};return {id:t.id,title:t.title,url:t.url,ai:canvasConsole.tabOwner(t.id),shot:c.shot||null,shotAt:c.shot?c.at:null,shotError:c.shot?'':c.error||''};})};}
  const canvasLayoutFile=path.join(teamDir,'canvas-layout.json');
  function canvasLayoutLoad(){try{const v=JSON.parse(fs.readFileSync(canvasLayoutFile,'utf8'));return {groups:v?.groups&&typeof v.groups==='object'?v.groups:{},cards:v?.cards&&typeof v.cards==='object'?v.cards:{}};}catch{return {groups:{},cards:{}};}}
  function canvasLayoutSave(v){fs.mkdirSync(teamDir,{recursive:true});if(readJsonGuardedSync(canvasLayoutFile).state==='bad')throw Error('画布布局文件暂时读不出（'+canvasLayoutFile+'），为避免覆盖本次未保存；请稍后重试。');const tmp=canvasLayoutFile+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(v));fs.renameSync(tmp,canvasLayoutFile);}
  const collabNormPath=p=>String(p||'').replace(/\\/g,'/').replace(/\/+$/,'').toLowerCase();
  const parseCollabToolInput=raw=>{
    if(raw&&typeof raw==='object'&&!Array.isArray(raw))return raw;
    if(typeof raw!=='string')return {};
    const t=raw.replace(/\r?\n…（已截断 \d+ 字）$/,'').trim();
    if(!t||(t[0]!=='{'&&t[0]!=='['))return {};
    try{const v=JSON.parse(t);return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}
  };
  /** 提取协作对话消息（m.trace / m.changedFiles / 系统报错 / 子代理 / 实时流 / 派发任务）的真实活动与文件变更；传 channelFilter 时严格限定到该单一对话。 */
  function extractCollabTeamActivity(teamId,value,agents,channelFilter=null){
    const activity=[],changes=new Map();
    const agentById=new Map((agents||[]).map(a=>[a.id,a]));
    const members=teamMembers(teamId),memberById=new Map(members.map(m=>[m.id,m]));
    const subById=new Map((value?.subagents||[]).map(s=>[s.id,s]));
    const resolveActor=from=>{
      const f=String(from||'');
      if(f.startsWith('sub:')){const sid=f.slice(4),s=subById.get(sid);return {key:'sub:'+sid,name:channelFilter===f?(s?.name||'子代理'):('子代理 '+(s?.name||sid))};}
      if(f.startsWith('ai:')){const raw=f.slice(3);return {key:'ai:'+raw.toLowerCase(),name:raw};}
      const ag=agentById.get(f)||(agents||[]).find(a=>a.memberId===f),mem=memberById.get(f)||memberById.get(teamBaseId(f));
      const rid=ag?.id||f;
      return {key:'member:'+rid,name:ag?.name||mem?.name||f};
    };
    const noteFileChange=(filePath,aiKey,at,tool)=>{
      const p=String(filePath||'').trim();if(!p)return;
      const k=collabNormPath(p),cur=changes.get(k)||{path:p,ais:[],count:0,at:0,tool:tool||'edit_file',project:teamId,lastStatus:'ok'};
      cur.count+=1;cur.at=Math.max(cur.at,at||0);if(aiKey&&!cur.ais.includes(aiKey))cur.ais.push(aiKey);if(tool)cur.tool=tool;
      changes.set(k,cur);
    };
    const buildTraceEntry=(it,{id,at,aiKey,whoName,taskCard,taskId,running=false})=>{
      const argsObj=parseCollabToolInput(it.input);
      const bareTool=it.k==='subagent'?'subagent':String(it.name||'tool').replace(/^host:/i,'').split('__').pop().replace(/^mcp_[^_]+_/,'');
      const kind=it.k==='subagent'?'other':cvToolKind(bareTool,argsObj);
      const paths=it.k==='subagent'?[]:cvArgPaths(bareTool,argsObj);
      const isErr=Boolean(it.error||it.status==='error');
      const st=running?'running':isErr?'error':'ok';
      const detail=it.k==='subagent'
        ?String(it.description||it.name||'').replace(/\s+/g,' ').trim().slice(0,140)
        :(cvDescribeCall(bareTool,argsObj)||String(typeof it.input==='string'?it.input:'').replace(/\s+/g,' ').trim().slice(0,140));
      const errText=isErr?String(typeof it.error==='string'?it.error:(it.output||detail||'调用失败')).slice(0,600):'';
      if(kind==='file'&&!isErr&&!running){for(const p of paths)noteFileChange(p,aiKey,at,bareTool);}
      const cardInfo=taskCard?.id?{id:taskCard.id,title:String(taskCard.title||'').slice(0,120),state:taskCard.state||''}:undefined;
      return {
        id,at,ai:aiKey,name:whoName,tool:bareTool,kind,status:st,
        ...(typeof it.ms==='number'?{durationMs:it.ms}:{}),
        detail,
        ...(errText?{error:errText}:{}),
        paths,
        project:teamId,
        ...(cardInfo?{task:String(cardInfo.id).toLowerCase(),card:cardInfo}:taskId?{task:String(taskId).toLowerCase()}:{})
      };
    };
    const isSubFilter=typeof channelFilter==='string'&&channelFilter.startsWith('sub:');
    const chatSlice=isSubFilter?[]:(Array.isArray(value?.chat)?value.chat:[]).filter(m=>!channelFilter||(m.channel||'group')===channelFilter).slice(-240);
    for(const m of chatSlice){
      const msgAt=Date.parse(m.time)||0;
      if(m.from==='user')continue;
      if(m.from==='system'){
        const txt=String(m.text||'').trim();
        if(/(回复失败|失败：|对话中断|执行中断|继续执行失败|压缩失败|未启动：)/.test(txt)){
          const hitSub=txt.startsWith('子代理 ')?(value.subagents||[]).find(s=>txt.startsWith('子代理 '+s.name+' ')):null;
          const hitAg=!hitSub?(agents||[]).slice().sort((a,b)=>(b.name||'').length-(a.name||'').length).find(a=>a.name&&txt.startsWith(a.name+' ')):null;
          const aiKey=hitSub?('sub:'+hitSub.id):hitAg?('member:'+hitAg.id):'system';
          const whoName=hitSub?('子代理 '+hitSub.name):hitAg?hitAg.name:'系统';
          const detail=hitAg?txt.slice(hitAg.name.length).replace(/^\s*(?:回复失败|继续执行失败)[：:]\s*/,'').trim()||txt:txt;
          activity.push({id:'sys:'+m.id,at:msgAt,ai:aiKey,name:whoName,tool:'模型回复',kind:'other',status:'error',detail:detail.slice(0,200),error:txt.slice(0,600),paths:[],project:teamId});
        }
        continue;
      }
      if(String(m.from||'').startsWith('sub:'))continue;
      const {key:aiKey,name:whoName}=resolveActor(m.from);
      const traceList=Array.isArray(m.trace)?m.trace.filter(it=>it&&(it.k==='tool'||it.k==='subagent')):[];
      const replyMs=Number(m.replyMs)||0;
      const spanMs=Math.max(traceList.length+1,replyMs>0?replyMs:traceList.length*10);
      const startAt=msgAt>spanMs?msgAt-spanMs:Math.max(1,msgAt-traceList.length-1);
      const touchedInTrace=new Set();
      traceList.forEach((it,idx)=>{
        const stepAt=startAt+Math.floor(((idx+1)/(traceList.length+1))*Math.max(1,msgAt-startAt));
        const ev=buildTraceEntry(it,{id:`tr:${m.id}:${idx}`,at:stepAt,aiKey,whoName,taskCard:m.taskCard,running:false});
        if(ev.kind==='file'&&ev.status!=='error'){for(const p of ev.paths||[])touchedInTrace.add(collabNormPath(p));}
        activity.push(ev);
      });
      if(Array.isArray(m.changedFiles)&&m.changedFiles.length){
        const extra=[];
        for(const cf of m.changedFiles){
          const fp=cf?.path||cf?.relPath;if(!fp)continue;
          const tool=cf.status==='added'?'create_file':cf.status==='deleted'?'delete_file':'edit_file';
          if(!touchedInTrace.has(collabNormPath(fp))){noteFileChange(fp,aiKey,msgAt,tool);extra.push({fp,tool});}
        }
        if(extra.length)activity.push({id:'cf:'+m.id,at:Math.max(1,msgAt-1),ai:aiKey,name:whoName,tool:extra[0].tool,kind:'file',status:'ok',detail:'',paths:extra.map(x=>x.fp),project:teamId});
      }
      if(!m.fold&&(m.kind==='task'||String(m.text||'').trim())){
        const speechTool=m.kind==='task'?'派任务':String(m.channel||'group').startsWith('dm:')?'私聊发言':'群聊发言';
        activity.push({id:'c:'+m.id,at:msgAt,ai:aiKey,name:whoName,tool:speechTool,kind:'chat',status:'ok',detail:String(m.text||'').replace(/\s+/g,' ').slice(0,160),project:teamId,...(m.taskId?{task:String(m.taskId).toLowerCase()}:{})});
      }
    }
    const subSlice=(value?.subagents||[]).filter(s=>!channelFilter?true:(isSubFilter?'sub:'+s.id===channelFilter:(s.channel||'group')===channelFilter));
    for(const s of subSlice){
      const subKey='sub:'+s.id,parentName=resolveActor(s.parentId).name;
      const subName=isSubFilter?(s.name||subKey):(parentName?`${parentName} · 子代理 ${s.name||s.id}`:`子代理 ${s.name||s.id}`);
      (s.history||[]).forEach((h,hi)=>{
        if(!h||h.role!=='sub')return;
        const hAt=Date.parse(h.at||s.createdAt||'')||Date.now();
        const tr=Array.isArray(h.trace)?h.trace.filter(it=>it&&(it.k==='tool'||it.k==='subagent')):[];
        tr.forEach((it,idx)=>{
          const stepAt=Math.max(1,hAt-tr.length+idx);
          activity.push(buildTraceEntry(it,{id:`subtr:${s.id}:${hi}:${idx}`,at:stepAt,aiKey:subKey,whoName:subName,running:false}));
        });
        if(String(h.text||'').trim()){
          activity.push({id:`subc:${s.id}:${hi}`,at:hAt,ai:subKey,name:subName,tool:isSubFilter?'私聊发言':'子代理汇报',kind:'chat',status:'ok',detail:String(h.text||'').replace(/\s+/g,' ').slice(0,160),project:teamId});
        }
      });
      const lv=subLive.get(s.id);
      if(lv&&Array.isArray(lv.trace)){
        lv.trace.filter(it=>it&&(it.k==='tool'||it.k==='subagent')).forEach((it,idx)=>{
          activity.push(buildTraceEntry(it,{id:`sublv:${s.id}:${idx}`,at:Number(it.start||lv.at)||Date.now(),aiKey:subKey,whoName:subName,running:it.running!==false&&!it.error&&it.status!=='error'}));
        });
      }
    }
    if(!isSubFilter&&globalThis.__ocTeamLive instanceof Map){
      for(const [lk,lv] of globalThis.__ocTeamLive.entries()){
        if(!lv)continue;
        if(lv.teamId?lv.teamId!==teamId:teamId!==selected.collaboration)continue;
        if(channelFilter&&String(lv.channel||'group')!==channelFilter)continue;
        const mid=lv.memberId||String(lk).split('|').pop();
        const {key:aiKey,name:whoName}=resolveActor(mid);
        (lv.trace||[]).filter(it=>it&&(it.k==='tool'||it.k==='subagent')).forEach((it,idx)=>{
          activity.push(buildTraceEntry(it,{id:`lv:${teamId}:${mid}:${idx}`,at:Number(it.start||lv.at)||Date.now(),aiKey,whoName,taskCard:lv.taskCard,running:Boolean(it.running)}));
        });
      }
    }
    if(!isSubFilter){
      for(const m of chatSlice){
        if(m.kind!=='task'||!m.taskId)continue;
        const lv=taskLiveOf(m.taskId);if(!lv?.items?.length)continue;
        const {key:aiKey,name:whoName}=resolveActor(m.assigneeNode||m.assignee||m.from);
        lv.items.filter(it=>it&&it.k==='tool').forEach((it,idx)=>{
          activity.push(buildTraceEntry(it,{id:`tl:${m.taskId}:${idx}`,at:Number(it.start||lv.at)||Date.parse(m.time)||0,aiKey,whoName,taskId:m.taskId,running:Boolean(it.running&&!lv.done)}));
        });
      }
    }
    return {activity,changes:[...changes.values()]};
  }
  /** 内部 API 成员：在哪个项目画布上、是否在发言/执行任务（来自 teamBusy 与原生协作 worker）。 */
  function canvasMembers(onlyPid=null){const out=[],seen=new Set(),projects=canvasProjects(),order=(onlyPid?[onlyPid]:[selected.collaboration,...projects.map(p=>p.id)]).filter((x,i,a)=>x&&a.indexOf(x)===i);const chat=[],extraChanges=[],teamKeys=new Set();
    const activeTasks=new Set([...(workers.active?.keys?.()||[])]);const teamsByPid=new Map();
    for(const pid of order){let team,members,agents;try{team=teamPeek(pid);teamsByPid.set(pid,team);members=teamMembers(pid);agents=teamAgents(pid,team,members);}catch{continue;}
      for(const m of members)if(m?.id)teamKeys.add('member:'+m.id);
      for(const a of agents)if(a?.id)teamKeys.add('member:'+a.id);
      for(const sa of team.subagents||[])if(sa?.id){teamKeys.add('member:sub:'+sa.id);teamKeys.add('sub:'+sa.id);}
      if(Object.keys(team.nodes||{}).length){
        const busy=teamBusy.get(pid);
        for(const m of members){if(m.kind!=='api'||!teamOnCanvas(team,m.id)||seen.has(m.id))continue;seen.add(m.id);
          const runningTask=team.chat.find(x=>x.kind==='task'&&x.assignee===m.id&&x.taskId&&activeTasks.has(x.taskId));
          const speaking=Boolean(busy&&!busy.subId&&(Array.isArray(busy.memberIds)?busy.memberIds.some(x=>x===m.id||teamBaseId(x)===m.id):(busy.memberId===m.id||busy.templateId===m.id)));
          const last=[...team.chat].reverse().find(x=>x.from===m.id||teamBaseId(x.from)===m.id);
          out.push({id:m.id,name:m.name,project:pid,model:m.model?.id||'',status:!m.enabled?'offline':speaking||runningTask?'working':'idle',detail:speaking?'正在回复':runningTask?'执行任务：'+String(runningTask.title||runningTask.text||'').slice(0,60):'',lastAt:last?Date.parse(last.time)||0:0});
          // collab-subagent: the member's #子代理 helpers are its children (team.subagents[].parentId), marked so they stay under the parent.
          for(const sa of team.subagents||[])if(sa&&(sa.parentId===m.id||teamBaseId(sa.parentId)===m.id)&&sa.id&&!seen.has('sub:'+sa.id)){seen.add('sub:'+sa.id);const lastSub=[...team.chat].reverse().find(x=>x.from==='sub:'+sa.id);
            out.push({id:'sub:'+sa.id,name:m.name+' 的子代理 '+String(sa.name||sa.id),project:pid,model:m.model?.id||'',status:busy&&busy.subId===sa.id||sa.status==='running'?'working':sa.status==='queued'?'idle':'offline',detail:String(sa.task||'').replace(/\s+/g,' ').slice(0,60),lastAt:lastSub?Date.parse(lastSub.time)||0:Date.parse(sa.createdAt||'')||0,parentId:'member:'+m.id,subagent:true});}}
      }
      if((team.chat&&team.chat.length)||(team.subagents&&team.subagents.length)||(globalThis.__ocTeamLive instanceof Map&&globalThis.__ocTeamLive.size)){
        const ext=extractCollabTeamActivity(pid,team,agents,null);
        chat.push(...ext.activity);
        extraChanges.push(...ext.changes);
      }
    }
    return {members:out,chat,extraChanges,links:canvasMemberLinks(order,teamsByPid),teamKeys};}
  function canvasMemberLinks(order,teamsByPid=null){const links=[];for(const pid of order){let team;try{team=teamsByPid?.get(pid)||teamPeek(pid);}catch{continue;}if(!Object.keys(team.nodes||{}).length)continue;
    for(const e of team.edges||[])if(e.type==='manage'&&e.from!==e.to&&teamOnCanvas(team,e.from)&&teamOnCanvas(team,e.to)&&!links.some(l=>l.from==='member:'+e.from&&l.to==='member:'+e.to))links.push({from:'member:'+e.from,to:'member:'+e.to,kind:'manage',count:1,at:0});
    for(const m of team.chat.slice(-300))if(m.kind==='task'&&(m.assigneeNode||m.assignee)&&m.from&&m.from!==(m.assigneeNode||m.assignee)&&m.from!=='user'&&m.from!=='system')links.push({from:'member:'+m.from,to:'member:'+(m.assigneeNode||m.assignee),kind:'dispatch',count:1,at:Date.parse(m.time)||0});}
    return links;}
  function mergeChangeRecords(baseList,extraList){
    const map=new Map();
    for(const c of [...(baseList||[]),...(extraList||[])]){
      if(!c?.path)continue;
      const k=collabNormPath(c.path),cur=map.get(k);
      if(!cur){map.set(k,{...c,ais:[...(c.ais||[])]});continue;}
      cur.count=(cur.count||1)+(c.count||1);
      if((c.at||0)>=cur.at){cur.at=c.at||cur.at;if(c.tool)cur.tool=c.tool;if(c.project)cur.project=c.project;}
      for(const a of c.ais||[])if(!cur.ais.includes(a))cur.ais.push(a);
    }
    return [...map.values()].sort((a,b)=>(b.at||0)-(a.at||0)).slice(0,300);
  }
  function canvasSnapshot(wantBrowser=false){
    let tasks=[];try{tasks=bridge.dispatcher?.taskStore?.snapshot?.().tasks||[];}catch{}
    const curPid=selected.collaboration||null;
    const {members,chat,extraChanges,links,teamKeys}=canvasMembers(curPid);
    const view=canvasConsole.view({tasks,members,chat,links});
    const allowedKeys=new Set(teamKeys||[]);
    for(const a of view.ais||[]){
      if(!a||!a.key||a.kind==='local'||a.duty)continue;
      if(a.kind==='api'||allowedKeys.has(a.key)){allowedKeys.add(a.key);continue;}
      if(a.kind==='mcp'&&a.explicit&&(!curPid||a.project===curPid))allowedKeys.add(a.key);
    }
    let expanded=true;
    while(expanded){
      expanded=false;
      for(const a of view.ais||[]){
        if(!a||!a.key||a.kind==='local'||a.duty||allowedKeys.has(a.key))continue;
        if(a.parentId&&allowedKeys.has(a.parentId)){allowedKeys.add(a.key);expanded=true;}
      }
    }
    view.ais=(view.ais||[]).filter(a=>a&&a.kind!=='local'&&!a.duty&&allowedKeys.has(a.key));
    view.activity=(view.activity||[]).filter(e=>e&&(e.ai==='user'||e.ai==='system'||allowedKeys.has(e.ai))&&(!curPid||!e.project||e.project===curPid));
    const scopedBaseChanges=(view.changes||[]).map(c=>{
      const ais=(c.ais||[]).filter(k=>allowedKeys.has(k));
      return ais.length&&(!curPid||!c.project||c.project===curPid)?{...c,ais}:null;
    }).filter(Boolean);
    view.changes=extraChanges?.length?mergeChangeRecords(scopedBaseChanges,extraChanges):scopedBaseChanges;
    view.needs=(view.needs||[]).filter(n=>n&&allowedKeys.has(n.ai));
    if(curPid){
      const rawBusyNow=teamBusy.get(curPid)||null;
      for(const [mk,rec] of collabConvActivity.entries()){
        if(rec?.status!==COLLAB_ST_NEEDS_INPUT)continue;
        const sep=mk.indexOf('::');if(sep<0)continue;
        const rTid=mk.slice(0,sep),rCh=mk.slice(sep+2);
        if(rTid!==curPid)continue;
        const nid=`native-need:${rTid}:${rCh}`;
        if(view.needs.some(n=>n.id===nid))continue;
        const aiKey=rawBusyNow&&String(rawBusyNow.channel||'group')===rCh&&rawBusyNow.memberId?'member:'+rawBusyNow.memberId:(rCh.startsWith('dm:')?'member:'+rCh.slice(3):'system');
        view.needs.push({id:nid,at:rec.startedAt||rec.createdAt||Date.now(),ai:aiKey,project:curPid,text:'正在等你确认或回复',source:'question'});
      }
      for(const a of view.ais||[])a.needs=view.needs.filter(n=>n.ai===a.key).length;
    }
    view.links=(view.links||[]).filter(l=>l&&allowedKeys.has(l.from)&&allowedKeys.has(l.to));
    view.failed=(view.activity||[]).filter(e=>e.status==='error').length;
    if(wantBrowser)canvasWanted=Date.now();
    const browser=canvasBrowserView();
    if(browser&&Array.isArray(browser.tabs))browser.tabs=browser.tabs.filter(t=>t.ai&&allowedKeys.has(t.ai));
    return {...view,current:selected.collaboration,layout:canvasLayoutLoad(),browser,teamBusy:[...teamBusy.keys()]};
  }
  /** 独立协作对话页专用画布/活动快照：100% 仅包含 (teamId, channel) 自身的参与者、活动、文件变更、待处理与网页标签，杜绝全局/其他会话串扰。 */
  function scopedCanvasSnapshot(teamId,channel,wantBrowser=false){
    const tid=String(teamId||selected.collaboration||'global'),ch=String(channel||'group'),now=Date.now();
    if(wantBrowser)canvasWanted=now;
    let team,agents=[],members=[];
    try{team=teamLoad(tid);members=teamMembers(tid);agents=teamAgents(tid,team);}catch{team={nodes:{},edges:[],chat:[],subagents:[]};}
    const isSub=ch.startsWith('sub:'),isDm=ch.startsWith('dm:');
    const activeTasks=new Set([...(workers.active?.keys?.()||[])]);
    const chChat=isSub?[]:(team.chat||[]).filter(m=>(m.channel||'group')===ch);
    const chTaskIds=new Set(chChat.filter(m=>m.kind==='task'&&m.taskId).map(m=>String(m.taskId).toLowerCase()));
    const rawBusy=teamBusy.get(tid)||null;
    const busyHere=isSub?(rawBusy?.subId===ch.slice(4)?rawBusy:null):(rawBusy&&String(rawBusy.channel||'group')===ch?rawBusy:null);
    const ais=[];
    const allowedOwnerKeys=new Set();
    if(isSub){
      const sub=(team.subagents||[]).find(s=>'sub:'+s.id===ch);
      if(sub){
        const parent=agents.find(a=>a.id===sub.parentId||a.memberId===sub.parentId)||members.find(m=>m.id===teamBaseId(sub.parentId));
        const running=Boolean(busyHere||sub.status==='running'||subLive.has(sub.id));
        const lastH=(sub.history||[]).at(-1);
        ais.push({
          key:ch,name:sub.name||ch,explicit:true,client:parent?.model?.id||'子代理',kind:'api',
          project:tid,projectSource:'canvas',status:running?'working':sub.status==='queued'?'waiting':'idle',
          stuck:false,stuckReason:'',lastAt:Date.parse(lastH?.at||sub.createdAt||'')||0,lastTool:'',calls:(sub.history||[]).length,
          running:[],card:null,questions:[],blocked:[],needs:0,detail:running?'正在执行子任务':String(sub.task||'').slice(0,60)
        });
        allowedOwnerKeys.add(ch);
      }
    }else if(isDm){
      const dmRaw=ch.slice(3);
      const ag=agents.find(a=>a.id===dmRaw)||agents.find(a=>a.memberId===dmRaw)||members.find(m=>m.id===teamBaseId(dmRaw));
      if(ag){
        const aid=ag.id||dmRaw;
        const liveKey=`${tid}|${aid}`;
        const lv=globalThis.__ocTeamLive?.get?.(liveKey)||globalThis.__ocTeamLive?.get?.(aid);
        const speaking=Boolean((busyHere&&!busyHere.subId&&(Array.isArray(busyHere.memberIds)?busyHere.memberIds.includes(aid):(busyHere.memberId===aid||busyHere.nodeId===aid||busyHere.templateId===ag.memberId)))||(lv&&String(lv.channel||'group')===ch));
        const runningTask=chChat.find(x=>x.kind==='task'&&(x.assigneeNode===aid||x.assignee===aid||x.assignee===ag.memberId)&&x.taskId&&activeTasks.has(x.taskId));
        const last=[...chChat].reverse().find(x=>x.from===aid||x.from===ag.memberId);
        const aiKey='member:'+aid;
        ais.push({
          key:aiKey,name:ag.name,explicit:true,client:ag.model?.id||'API 模型',kind:ag.kind==='mcp'?'mcp':'api',
          project:tid,projectSource:'canvas',status:ag.enabled===false?'offline':(speaking||runningTask)?'working':'idle',
          stuck:false,stuckReason:'',lastAt:last?Date.parse(last.time)||0:0,lastTool:'',calls:0,
          running:[],card:lv?.taskCard||null,questions:[],blocked:[],needs:0,
          detail:speaking?'正在回复':runningTask?'执行任务：'+String(runningTask.title||runningTask.text||'').slice(0,60):''
        });
        allowedOwnerKeys.add(aiKey);
        for(const sa of (team.subagents||[]).filter(s=>(s.channel||'group')===ch)){
          ais.push({key:'sub:'+sa.id,name:sa.name||sa.id,parentId:aiKey,subagent:true,explicit:true,client:ag.model?.id||'',kind:'api',project:tid,projectSource:'canvas',status:sa.status==='running'?'working':'idle',stuck:false,stuckReason:'',lastAt:Date.parse(sa.createdAt||'')||0,lastTool:'',calls:0,running:[],card:null,questions:[],blocked:[],needs:0,detail:String(sa.task||'').slice(0,60)});
          allowedOwnerKeys.add('sub:'+sa.id);
        }
      }
    }else{
      const boardAgents=agents.filter(a=>a.onBoard);
      for(const ag of boardAgents){
        const liveKey=`${tid}|${ag.id}`;
        const lv=globalThis.__ocTeamLive?.get?.(liveKey)||globalThis.__ocTeamLive?.get?.(ag.id);
        const speaking=Boolean((busyHere&&!busyHere.subId&&(Array.isArray(busyHere.memberIds)?busyHere.memberIds.includes(ag.id):(busyHere.nodeId?busyHere.nodeId===ag.id:(busyHere.memberId===ag.id||busyHere.templateId===ag.memberId))))||(lv&&String(lv.channel||'group')===ch));
        const runningTask=chChat.find(x=>x.kind==='task'&&(x.assigneeNode?x.assigneeNode===ag.id:(x.assignee===ag.id||x.assignee===ag.memberId))&&x.taskId&&activeTasks.has(x.taskId));
        const last=[...chChat].reverse().find(x=>x.from===ag.id||(!ag.nodeIndex||ag.nodeIndex===1)&&x.from===ag.memberId);
        const aiKey='member:'+ag.id;
        ais.push({
          key:aiKey,name:ag.name,explicit:true,client:ag.model?.id||(ag.kind==='mcp'?'外部 MCP':'API 模型'),kind:ag.kind==='mcp'?'mcp':'api',
          project:tid,projectSource:'canvas',status:ag.enabled===false?'offline':(speaking||runningTask)?'working':'idle',
          stuck:false,stuckReason:'',lastAt:last?Date.parse(last.time)||0:0,lastTool:'',calls:0,
          running:[],card:lv?.taskCard||null,questions:[],blocked:[],needs:0,
          detail:speaking?'正在回复':runningTask?'执行任务：'+String(runningTask.title||runningTask.text||'').slice(0,60):''
        });
        allowedOwnerKeys.add(aiKey);
        if(ag.memberId)allowedOwnerKeys.add('member:'+ag.memberId);
      }
      for(const sa of (team.subagents||[]).filter(s=>(s.channel||'group')===ch)){
        ais.push({key:'sub:'+sa.id,name:sa.name||sa.id,parentId:'member:'+sa.parentId,subagent:true,explicit:true,client:'',kind:'api',project:tid,projectSource:'canvas',status:sa.status==='running'?'working':'idle',stuck:false,stuckReason:'',lastAt:Date.parse(sa.createdAt||'')||0,lastTool:'',calls:0,running:[],card:null,questions:[],blocked:[],needs:0,detail:String(sa.task||'').slice(0,60)});
        allowedOwnerKeys.add('sub:'+sa.id);
      }
      // 若外部 MCP AI 真实参与了本群聊（发过消息或承接了本对话的任务），仅纳入该外部 AI
      const extSenders=new Set(chChat.filter(m=>String(m.from||'').startsWith('ai:')).map(m=>'ai:'+String(m.from).slice(3).toLowerCase()));
      if(extSenders.size||chTaskIds.size){
        let allTasks=[];try{allTasks=bridge.dispatcher?.taskStore?.snapshot?.().tasks||[];}catch{}
        const baseView=canvasConsole.view({tasks:allTasks.filter(t=>chTaskIds.has(String(t.id).toLowerCase())),members:[],chat:[],links:[]});
        for(const extAi of baseView.ais||[]){
          if(extAi.kind!=='mcp'||extAi.duty)continue;
          const hasChTask=Boolean(extAi.card&&chTaskIds.has(String(extAi.card.id).toLowerCase()));
          if(extSenders.has(extAi.key)||hasChTask){ais.push(extAi);allowedOwnerKeys.add(extAi.key);}
        }
      }
    }
    const {activity,changes:ownChanges}=extractCollabTeamActivity(tid,team,agents,ch);
    let mergedChanges=ownChanges;
    if(chTaskIds.size||(!isSub&&!isDm&&ch==='group')){
      let allTasks=[];try{allTasks=bridge.dispatcher?.taskStore?.snapshot?.().tasks||[];}catch{}
      const baseView=canvasConsole.view({tasks:allTasks.filter(t=>chTaskIds.has(String(t.id).toLowerCase())),members:[],chat:[],links:[]});
      const mcpAct=(baseView.activity||[]).filter(e=>{
        if(!e||String(e.ai||'').startsWith('local')||String(e.ai||'').startsWith('member:'))return false;
        if(e.task&&chTaskIds.has(String(e.task).toLowerCase()))return true;
        if(ch==='group'&&e.project===tid&&allowedOwnerKeys.has(e.ai)&&e.kind!=='wait'&&!e.collapsed)return true;
        return false;
      });
      activity.push(...mcpAct);
      const mcpChg=(baseView.changes||[]).filter(c=>c.project===tid&&(c.ais||[]).some(k=>allowedOwnerKeys.has(k)));
      if(mcpChg.length)mergedChanges=mergeChangeRecords(ownChanges,mcpChg);
    }
    activity.sort((a,b)=>(b.lastAt||b.at||0)-(a.lastAt||a.at||0));
    mergedChanges.sort((a,b)=>(b.at||0)-(a.at||0));
    const pendHere=(collabInteractions.listForTeam(tid)||[]).filter(p=>p.channel===ch);
    const needs=pendHere.map(p=>({
      id:p.id,at:p.createdAt||now,ai:p.memberId?'member:'+p.memberId:'system',project:tid,
      text:String(p.title||p.brief||'等待确认').slice(0,240),source:p.kind==='ask'?'question':'blocked'
    }));
    const nativeRecHere=collabConvActivity.get(collabConvMapKey(tid,ch));
    if(nativeRecHere?.status===COLLAB_ST_NEEDS_INPUT){
      const aiKey=busyHere?.memberId?'member:'+busyHere.memberId:(isDm?'member:'+ch.slice(3):'system');
      needs.push({id:`native-need:${tid}:${ch}`,at:nativeRecHere.startedAt||nativeRecHere.createdAt||now,ai:aiKey,project:tid,text:'正在等你确认或回复',source:'question'});
    }
    for(const a of ais)a.needs=needs.filter(n=>n.ai===a.key).length;
    const links=[];
    if(!isSub&&!isDm){
      for(const e of team.edges||[]){
        const fk=teamEndKey(e,'from'),tk=teamEndKey(e,'to');
        if(e.type==='manage'&&fk!==tk&&team.nodes?.[fk]&&team.nodes?.[tk]&&!links.some(l=>l.from==='member:'+fk&&l.to==='member:'+tk)){
          links.push({from:'member:'+fk,to:'member:'+tk,kind:'manage',count:1,at:0,label:'上下级'});
        }
      }
      for(const m of chChat){
        if(m.kind==='task'&&(m.assigneeNode||m.assignee)&&m.from&&m.from!=='user'&&m.from!=='system'){
          const toKey='member:'+(m.assigneeNode||m.assignee),fromKey='member:'+m.from;
          if(fromKey!==toKey)links.push({from:fromKey,to:toKey,kind:'dispatch',count:1,at:Date.parse(m.time)||0,label:'派任务'});
        }
      }
    }
    const rawBr=canvasBrowserView();
    const scopedTabs=(rawBr.tabs||[]).filter(t=>t.ai&&allowedOwnerKeys.has(t.ai));
    const wsRoot=chatRoot(tid,ch,team)||teamRoot(tid)||null;
    return {
      now,
      revision:canvasConsole.revision,
      projects:[{id:tid,name:ocTeamName(tid),root:wsRoot}],
      current:tid,
      ais,
      needs,
      activity:activity.slice(0,400),
      changes:mergedChanges.slice(0,300),
      failed:activity.filter(e=>e.status==='error').length,
      links,
      layout:canvasLayoutLoad(),
      browser:{...rawBr,tabs:scopedTabs},
      teamBusy:busyHere?[tid]:[]
    };
  }
  /* rungraph-20261126: 运行图读取协作成员的回复过程（团队聊天消息里的 trace，正在回复的取 __ocTeamLive） */
  globalThis.__ocRunGraphMember=(key)=>{const id=String(key||'').replace(/^member:/,'');const pid=selected.collaboration;if(!pid||!id)return null;let v;try{v=teamLoad(pid);}catch{return null;}const m=teamMembers(pid).find(x=>x.id===id);const chat=Array.isArray(v.chat)?v.chat:[],out=[];
    for(let i=0;i<chat.length;i++){const x=chat[i];if(x.from!==id)continue;let prompt='';for(let j=i-1;j>=0&&j>=i-30;j--){const y=chat[j];if(y.from!==id&&y.from!=='system'&&(y.channel||'group')===(x.channel||'group')){prompt=(y.from==='user'?'用户：':'')+String(y.text||'');break;}}
      out.push({id:x.id,time:Date.parse(x.time)||0,text:String(x.text||''),trace:Array.isArray(x.trace)?x.trace:[],replyMs:x.replyMs||null,channel:x.channel||'group',prompt});}
    const lv=globalThis.__ocTeamLive?.get?.(`${pid}|${id}`)||globalThis.__ocTeamLive?.get?.(id);if(!m&&!out.length&&!lv)return null;
    return {title:m?.name||id,client:typeof m?.model==='string'?m.model:'',messages:out.slice(-60),live:lv?{text:lv.text,trace:lv.trace,at:lv.at,channel:lv.channel}:null};};
  globalThis.__ocRunGraphMembers=()=>{const pid=selected.collaboration;if(!pid)return [];let v;try{v=teamLoad(pid);}catch{return [];}const live=globalThis.__ocTeamLive,chat=Array.isArray(v.chat)?v.chat:[];
    return teamMembers(pid).map(m=>{const mine=chat.filter(x=>x.from===m.id),last=mine.at(-1);return {key:'member:'+m.id,title:m.name||m.id,client:'成员 · '+(typeof m.model==='string'&&m.model?m.model:'API 模型'),running:Boolean(live?.has?.(`${pid}|${m.id}`)||live?.has?.(m.id)),at:last?Date.parse(last.time)||0:0,count:mine.length};}).filter(x=>x.count||x.running);};
  // duty-takeover-20261128: 模型配置页（语言模型管理）里的值守模型「接班」走这个命令
  // duty-stop-20261130: 模型提供商页「断开」值守（弹窗确认在页面所在的扩展端做）
  try{context.subscriptions.push(vscode.commands.registerCommand('allde.duty.stop',async name=>{const n=String(name||'').trim();if(!n)return false;const ok=await vscode.window.showWarningMessage(`断开值守「${n}」？它手上没做完的单和排队的请求会退回给请求方，原来的 AI 会收到停止通知。`,{modal:true},'断开');if(ok!=='断开')return false;try{const r=canvasConsole.dutyStop('ai:'+n.toLowerCase());vscode.window.showInformationMessage(`已断开值守「${r.name}」。`);return true;}catch(e){vscode.window.showWarningMessage(String(e?.message||e));return false;}}));}catch{}
  try{context.subscriptions.push(vscode.commands.registerCommand('allde.duty.handoff',async name=>{const n=String(name||'').trim();if(!n)return;return canvasAction('dutyHandoff',{ai:'ai:'+n.toLowerCase()});}));}catch{}
  try{context.subscriptions.push(vscode.commands.registerCommand('allde.duty.setSeatModel',async payload=>{try{return canvasConsole.dutySetSeatModel(payload||{});}catch{return {ok:false};}}));}catch{}
  async function canvasAction(action,input,targetPanel,standaloneEntry=null){
    const se=standaloneEntry||[...standaloneCollabPanels.values()].find(e=>e.panel===targetPanel)||null;
    const snapNow=wb=>se?scopedCanvasSnapshot(se.teamId,se.channel,!!wb):canvasSnapshot(!!wb);
    const resolveProjRoot=(projId,chHint)=>{
      const effTid=projId||se?.teamId||selected.collaboration;
      const effCh=chHint||se?.channel||'';
      if(effTid&&effCh){const cr=chatRoot(effTid,effCh);if(cr)return cr;}
      const proj=canvasProjects().find(p=>p.id===effTid)||canvasProjects().find(p=>p.id===selected.collaboration);
      return proj?.root||'';
    };
    switch(action){
      case 'snapshot':return snapNow(input?.wantBrowser);
      case 'seen':canvasConsole.markSeen(Array.isArray(input.ids)?input.ids.filter(x=>typeof x==='string').slice(0,2000):[]);return snapNow(false);
      case 'layout':{const v=canvasLayoutLoad();if(input.groups&&typeof input.groups==='object')for(const [k,p] of Object.entries(input.groups)){if(p===null)delete v.groups[k];else if(Number.isFinite(p?.x)&&Number.isFinite(p?.y))v.groups[k]={x:Math.round(p.x),y:Math.round(p.y)};}
        if(input.cards&&typeof input.cards==='object')for(const [k,p] of Object.entries(input.cards)){if(p===null)delete v.cards[k];else if(Number.isFinite(p?.x)&&Number.isFinite(p?.y))v.cards[k]={x:Math.round(p.x),y:Math.round(p.y)};}
        if(input.reset===true){v.groups={};v.cards={};}canvasLayoutSave(v);return {ok:true};}
      case 'openFile':{const raw=String(input.path||'');if(!raw)throw Error('缺少路径。');const baseRoot=resolveProjRoot(input.project,input.channel);const full=path.isAbsolute(raw)||/^[a-zA-Z]:[\\/]/.test(raw)?raw:baseRoot?path.join(baseRoot,raw):raw;await vscode.window.showTextDocument(vscode.Uri.file(full),{preview:true});return {ok:true};}
      case 'previewFile':{/* hark-file-preview: 协作里左键点文件 = 工作台预览层 */const raw=String(input.path||'');if(!raw)throw Error('缺少路径。');const projectRoot=resolveProjRoot(input.project,input.channel);let uri;if(/^file:\/\//i.test(raw))uri=vscode.Uri.parse(raw);else{const full=path.isAbsolute(raw)||/^[a-zA-Z]:[\\/]/.test(raw)?raw:projectRoot?path.join(projectRoot,raw):raw;uri=vscode.Uri.file(full);}const base=path.dirname(uri.fsPath);const list=[];
        // Only explicitly displayed local peers, in the selected file's directory or the active project. No enumeration.
        if(uri.scheme==='file'&&!uri.authority&&Array.isArray(input.list)){
          const same=(root,file)=>{const rel=path.relative(root,file);return rel===''||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel));};
          for(const s of input.list.slice(0,128)){if(typeof s!=='string'||!s||s.length>4096||s.includes('\0')||/^(?:\\\\|\/\/)/.test(s))continue;
            try{const u=/^file:/i.test(s)?vscode.Uri.parse(s):path.isAbsolute(s)?vscode.Uri.file(s):null;
              if(u&&u.scheme==='file'&&!u.authority&&!u.query&&!u.fragment&&!/^(?:\\\\|\/\/)/.test(u.fsPath)&&(path.dirname(u.fsPath).toLowerCase()===base.toLowerCase()||projectRoot&&same(projectRoot,uri.fsPath)&&same(projectRoot,u.fsPath)))list.push(u);
            }catch{}}
        }
        const ok=await vscode.commands.executeCommand('allde.previewFile',uri,list);if(ok===false)await vscode.window.showTextDocument(uri,{preview:true});return {ok:true};}
      case 'openChat':{if(typeof input.project==='string'&&input.project!==selected.collaboration)teamSelect(input.project);post('collaboration');return {ok:true};}
      case 'dutyHandoff':{let url='';try{const st=bridge.getStatus?.();if(st?.state==='running'&&st?.publicUrl)url=String(st.publicUrl).trim();}catch{}let r;try{r=canvasConsole.dutyHandoffCreate(String(input.ai||''),url);}catch(e){vscode.window.showWarningMessage(String(e?.message||e));throw e;}try{await vscode.env.clipboard.writeText(r.prompt);}catch{}vscode.window.showInformationMessage(`「${r.name}」的接班提示已复制（${r.minutes} 分钟内有效${r.task?'，有 1 单没做完':''}${r.queued?'，排队 '+r.queued+' 条':''}）。${r.online?'已通知原值守写交班记录，':''}发给接班的 AI 即可。`);return {ok:true,prompt:r.prompt};} // duty-takeover-20261128
      // allde-media-20261210：消息与浏览器预览里的图片 / 音视频 / PDF / 文档 / 网页实时预览（共享渲染器 rich-content.js）
      case 'rich':{const pnl=targetPanel||panels.get('collaboration');if(!pnl)throw Error('协作页已关闭。');
        /* allde-browser-20261210：画布上的浏览器标签「在内置浏览器中操作」= 切到同一个标签；标签不在了再按网址新开 */
        if(input?.op==='browserTab'){const br=canvasConsole.backend?.browser;try{if(br?.available()&&br.find(String(input.id||'')))return await br.show(String(input.id||''),{beside:!!input.beside});}catch(error){const u=String(input.url||'').trim();if(!/^(?:https?|file):\/\//i.test(u)&&!/^[A-Za-z]:[\\/]/.test(u)&&!u.startsWith('/'))throw error;}return await richAction(context,pnl.webview,{op:'browser',url:String(input.url||'')});}
        return await richAction(context,pnl.webview,input);}
      case 'openRunGraph':{const k=String(input.ai||'');if(!k)throw Error('缺少 AI。');await vscode.commands.executeCommand('allde.runGraph.open',{kind:'ai',key:k});return {ok:true};}
      default:throw Error('不支持此操作。');
    }
  }
  /* dsh-subagent：和 dsh 一样，子代理是成员能直接调用的工具。subagent 启动后立刻返回 id，子代理在后台用父成员同一套工具干活，
     完成后结果自动送回父成员并叫醒它；send_message 继续交代（运行中也行，做完接着做）；list_agents 查看。
     不限数量；成员设置里的数字是「同时运行」上限，超出的排队等空位，不报错。子代理不能再建子代理（深度 1）。 */
  const subRt=new Map(),subSlots=new Map(),subUserCts=new Map();
  const SUB_CLEANUP_DELAY_MS=60_000,subCleanupTimers=new Map();
  context.subscriptions.push({dispose(){for(const t of subCleanupTimers.values())clearTimeout(t);subCleanupTimers.clear();}});
  function subFinishedAt(s){const n=Number(s?.finishedAt);if(Number.isFinite(n)&&n>0)return n;const lastAt=Date.parse(s?.history?.at?.(-1)?.at||'');if(Number.isFinite(lastAt)&&lastAt>0)return lastAt;const createdAt=Date.parse(s?.createdAt||'');return Number.isFinite(createdAt)&&createdAt>0?createdAt:0;}
  function subCancelCleanup(id,subId){const k=id+'|'+subId,t=subCleanupTimers.get(k);if(t){clearTimeout(t);subCleanupTimers.delete(k);}}
  function subScheduleCleanup(id,subId,delay=SUB_CLEANUP_DELAY_MS){subCancelCleanup(id,subId);const k=id+'|'+subId,t=setTimeout(()=>{subCleanupTimers.delete(k);subEvictExpired(id,subId);},Math.max(0,Number.isFinite(delay)?delay:SUB_CLEANUP_DELAY_MS));t.unref?.();subCleanupTimers.set(k,t);}
  const isSubPinnedOpen=(id,subId)=>[...standaloneCollabPanels.values()].some(e=>e?.panel&&e.teamId===id&&e.channel==='sub:'+subId);
  function subEvictExpired(id,onlySubId,{post=true}={}){let v;try{v=teamLoad(id);}catch{return false;}if(!v||v.__unreadable||!Array.isArray(v.subagents)||!v.subagents.length)return false;const busy=teamBusy.get(id),now=Date.now();const gone=v.subagents.filter(s=>{if(!s||(onlySubId&&s.id!==onlySubId))return false;if(s.status==='running'||s.status==='queued'||busy?.subId===s.id||isSubPinnedOpen(id,s.id))return false;const fin=subFinishedAt(s);return !fin||now-fin>=SUB_CLEANUP_DELAY_MS-50;});if(!gone.length)return false;const goneIds=new Set(gone.map(s=>s.id));v.subagents=v.subagents.filter(s=>!goneIds.has(s.id));for(const s of gone)if(s?.id){addTeamTombstone(v,'subagents',String(s.id));subCancelCleanup(id,s.id);subLive.delete(s.id);subLastTrace.delete(s.id);}try{teamSave(id,v);}catch{return false;}if(post)try{postAll();}catch{}return true;}
  function subSweepOrSchedule(id,value){if(!value||value.__unreadable||!Array.isArray(value.subagents)||!value.subagents.length)return value;const busy=teamBusy.get(id),now=Date.now();let hasExpired=false;for(const s of value.subagents){if(!s||s.status==='running'||s.status==='queued'||busy?.subId===s.id||isSubPinnedOpen(id,s.id))continue;const fin=subFinishedAt(s),age=fin?now-fin:Infinity;if(age>=SUB_CLEANUP_DELAY_MS)hasExpired=true;else if(!subCleanupTimers.has(id+'|'+s.id))subScheduleCleanup(id,s.id,SUB_CLEANUP_DELAY_MS-age);}if(hasExpired&&subEvictExpired(id,null,{post:false}))return teamLoad(id);return value;}
  function subRtOf(id){let r=subRt.get(id);if(!r){r={pending:new Set(),wake:[]};subRt.set(id,r);}return r;}
  async function subSlot(key,limit,token){let q=subSlots.get(key);if(!q){q={running:0,waiters:[]};subSlots.set(key,q);}while(q.running>=limit&&!token.isCancellationRequested)await new Promise(res=>{q.waiters.push(res);token.onCancellationRequested(res);});q.running++;}
  function subFree(key){const q=subSlots.get(key);if(!q)return;q.running=Math.max(0,q.running-1);const w=q.waiters.shift();if(w)w();}
  const subBusyOf=(id,parentId)=>teamLoad(id).subagents.some(s=>s.parentId===parentId&&(s.status==='running'||s.status==='queued'));
  function subLaunch(id,parent,subId,channel,audience,cts,quiet=false){const r=subRtOf(id),key=id+'|'+parent.id,limit=subSettings(teamLoad(id),parent.id).maxSubagents||Infinity;
    subCancelCleanup(id,subId);
    const p=(async()=>{await subSlot(key,limit,cts.token);try{let done=0;
      for(;;){if(cts.token.isCancellationRequested)return;
        let sub;{const v=teamLoad(id);sub=v.subagents.find(x=>x.id===subId);if(!sub)return;subCancelCleanup(id,subId);sub.status='running';delete sub.finishedAt;done=(sub.history||[]).length;teamSave(id,v);postAll();}
        let answer;try{answer=await subAsk(parent,sub,cts,id);}catch(error){const v=teamLoad(id),x=v.subagents.find(y=>y.id===subId);if(x){x.status='error';x.finishedAt=Date.now();teamSave(id,v);subScheduleCleanup(id,subId);}if(cts.token.isCancellationRequested)return;teamPush(id,{from:'sub:'+subId,kind:'chat',text:'（失败）'+String(error?.message||error).slice(0,600),channel,to:[parent.id]});r.wake.push({parent:parent.id,audience});postAll();return;}
        const v=teamLoad(id),x=v.subagents.find(y=>y.id===subId);if(!x)return;const more=(x.history||[]).slice(done).filter(h=>h.role==='parent'||h.role==='user');
        x.history=[...(x.history||[]),{role:'sub',text:answer,trace:slimTrace(subLastTrace.get(subId)),at:new Date().toISOString()}];subLastTrace.delete(subId);x.status=more.length?'queued':'idle';if(more.length)delete x.finishedAt;else x.finishedAt=Date.now();teamSave(id,v);
        if(!more.length)subScheduleCleanup(id,subId);
        if(!quiet)teamPush(id,{from:'sub:'+subId,kind:'chat',text:answer||'（没有输出）',channel,to:[parent.id]});postAll();
        if(more.length){const v2=teamLoad(id),y=v2.subagents.find(z=>z.id===subId);if(y){const last=more.at(-1);y.history=[...y.history,{role:last.role,text:more.map(h=>h.text).join('\n\n')}];teamSave(id,v2);}continue;}
        if(!quiet)r.wake.push({parent:parent.id,audience});return;}
    }finally{subFree(key);}})();
    r.pending.add(p);p.finally(()=>{r.pending.delete(p);r.tick?.();});return p;}
  function subCreate(id,parent,name,task,channel){const v=teamLoad(id);name=String(name||'').trim().slice(0,30)||('子代理'+(v.subagents.filter(s=>s.parentId===parent.id).length+1));
    let sub=v.subagents.find(s=>s.parentId===parent.id&&s.name===name&&s.status!=='running'&&s.status!=='queued');
    if(sub&&(sub.history||[]).length){name=name+'-'+crypto.randomUUID().slice(0,4);sub=null;}/* 同名旧的已有记忆：另起一个，避免串台 */
    if(!sub&&v.subagents.some(s=>s.name===name))name+='-'+crypto.randomUUID().slice(0,5);
    if(!sub){sub={id:crypto.randomUUID().slice(0,8),parentId:parent.id,name,task,status:'queued',createdAt:new Date().toISOString(),history:[]};v.subagents.push(sub);}
    subCancelCleanup(id,sub.id);delete sub.finishedAt;
    if(channel&&!sub.channel)sub.channel=String(channel);sub.task=task;sub.history=[...(sub.history||[]),{role:'parent',text:task}];sub.status='queued';teamSave(id,v);postAll();return sub;}
  function subTools(id,parent,channel,cts,audience){
    const fmt=s=>`${s.id}（${s.name}）：${{running:'运行中',queued:'排队中',idle:'已完成',error:'失败'}[s.status]||s.status}`;
    return [
      {name:'subagent',via:'local',description:'把一项独立的工作交给一个新的子代理去做。子代理看不到这段对话，只看到 task 里写的内容，所以要把目标、路径、要求、交付形式写完整。它拥有和你相同的工具（读写文件、执行操作），在后台运行；本调用立即返回子代理 id，不等结果。完成后结果会自动送回给你，你会被再次叫起来整合，不需要等待或轮询。可以一次调用多次让几个子代理并行。数量不限。',
        inputSchema:{type:'object',properties:{name:{type:'string',description:'简短名称，例如「写测试」'},task:{type:'string',description:'完整、自足的任务说明'}},required:['task']},
        run:async inp=>{const task=String(inp.task||inp.prompt||'').trim().slice(0,12000);if(!task)return '出错：task 不能为空。';const sub=subCreate(id,parent,inp.name||inp.description,task,channel);subLaunch(id,parent,sub.id,channel,audience,cts);const q=subSlots.get(id+'|'+parent.id),lim=subSettings(teamLoad(id),parent.id).maxSubagents||Infinity;return `started subagent ${sub.id}（${sub.name}）`+(q&&q.running>=lim?'，同时运行已满，排队中，有空位自动开始':'')+'。完成后结果会自动交给你。';}},
      {name:'send_message',via:'local',description:'给已有的子代理追加交代或继续工作。它记得之前和你的往来；正在运行时，会在当前工作做完后接着处理这条。',
        inputSchema:{type:'object',properties:{id:{type:'string',description:'子代理 id 或名称'},message:{type:'string'}},required:['id','message']},
        run:async inp=>{const v=teamLoad(id),key=String(inp.id||'').trim(),text=String(inp.message||'').trim().slice(0,12000);const s=v.subagents.find(x=>x.parentId===parent.id&&(x.id===key||x.name===key));if(!s)return '出错：没有这个子代理，用 list_agents 查看。';if(!text)return '出错：message 不能为空。';
          subCancelCleanup(id,s.id);delete s.finishedAt;
          const active=s.status==='running'||s.status==='queued';s.history=[...(s.history||[]),{role:'parent',text}];if(!active)s.status='queued';teamSave(id,v);postAll();if(!active)subLaunch(id,parent,s.id,channel,audience,cts);return active?`已转给 ${s.name}，它做完当前工作后接着处理。`:`${s.name} 已继续工作，完成后结果会自动交给你。`;}},
      {name:'list_agents',via:'local',description:'列出你的子代理及状态。',inputSchema:{type:'object',properties:{}},
        run:async()=>{const l=teamLoad(id).subagents.filter(s=>s.parentId===parent.id);return l.length?l.map(fmt).join('\n'):'你还没有子代理。';}},
    ];}
  async function teamAsk(member,members,team,channel,cts,leader=false,extra='',subCtx=null,parityOpts={}){
    const tid=team.__id||selected.collaboration;
    member=portsEffective(tid,member,team,members);
    const wsRoot=chatRoot(tid,channel,team),permMode=chatPerm(tid,channel,team),sbOn=chatSandbox(tid,channel,team);
    const mcpTools=await chatToolsFor(team,member);
    const localTools=(subCtx&&subSettings(team,member.id).allowSubagents)?subTools(tid,member,channel,cts,subCtx.audience):[];
    member={...member,__tools:[...mcpTools,...localTools],__root:wsRoot,__perm:permMode,__channel:channel,__teamId:tid};
    const name=x=>members.find(m=>m.id===x)?.name||x,rel=teamAgentRelations(team,member),dm=String(channel).startsWith('dm:'),sub=subSettings(team,member.id);
    const chSubOpts=chatSubagentsOf(tid,channel,team,sub);
    const roster=members.filter(m=>m.enabled).map(m=>`- @${m.name}（${m.roleName}）${m.id===member.id?' 【你自己】':rel.up.includes(m.id)?' 【你的上级】':rel.down.includes(m.id)?' 【你的下级】':rel.peers.includes(m.id)?' 【同级】':''}${m.roleInstructions?'：'+String(m.roleInstructions).replace(/\s+/g,' ').slice(0,80):''}`).join('\n');
    const vis=visibleTo(team,member.id,channel);
    const lastUser=[...vis].reverse().find(m=>m.from==='user');
    const recentAttachments=Array.isArray(parityOpts.attachments)?parityOpts.attachments:(Array.isArray(lastUser?.attachments)?lastUser.attachments:[]);
    const lastSelf=[...vis].reverse().find(m=>m.from===member.id&&m.kind==='chat');
    const blockedResume=(!extra&&vis.at(-1)?.from==='user'&&lastSelf&&/^\s*#受阻\b/m.test(String(lastSelf.text||'')))
      ? '【受阻恢复】你上一轮因缺少信息标记了 #受阻，用户刚刚补充了说明。请直接结合用户最新回复继续推进或完成任务；信息已足够时不要再重复 #受阻。'
      : '';
    if(blockedResume)extra=blockedResume;
    const history=vis.slice(-40).map(m=>{const priv=m.to?.length?`（私密，仅 ${m.to.map(x=>x==='user'?'用户':name(x)).join('、')} 可见）`:'';const attNote=Array.isArray(m.attachments)&&m.attachments.length?` [附件: ${m.attachments.map(a=>a.name||a.path).join(', ')}]`:'';return `[${speaker(m,name,team)}]${priv}${attNote} ${m.text}`;}).join('\n');
    const convHist=vis.slice(-24).filter(m=>m.from!=='system').map(m=>({role:m.from===member.id?'assistant':'user',content:m.from===member.id?String(m.text||''):`[${speaker(m,name,team)}] ${String(m.text||'')}`}));
    const mySubs=team.subagents.filter(s=>s.parentId===member.id);
    const subCap=chSubOpts.maxActive||sub.maxSubagents||0;
    const subRule=(sub.allowSubagents||chSubOpts.enabled)?`\n${dm?4:5}. 你可以调用子代理工具把独立子任务并行交给临时子代理（${subCap?`同时最多 ${subCap} 个`:'同时运行数量不限'}），完成后结果会自动汇回。${mySubs.length?'\n现有团队子代理：'+mySubs.slice(-12).map(s=>s.id+'（'+s.name+'，'+({running:'运行中',queued:'排队中',idle:'已完成',error:'失败'}[s.status]||s.status)+'）').join('、'):''}`:'';
    const rules=dm?`这是用户和你的私聊，其他成员看不到。规则：
1. 只以「${member.name}」的身份回复，简洁直接。
2. 你可以直接在当前对话中调用全部可用工具（读取/搜索代码、编辑/补丁修改文件、运行终端命令、执行技能与自定义工具、向用户结构化提问 bridge_ask_user、展示生成文件 present_files 等）把事情真正做完；若要把独立任务异步派成任务卡，调用 \`team_assign\` 工具（支持 \`depends_on\` 前置任务依赖）。
3. 私聊里点名别人不会转达；需要跨面联系主对话或其他 AI 可调用 \`allde_ai_chat\`，需要多人协作时建议去群聊安排。${subRule}`
:`这是一个群聊。规则：
1. 只以「${member.name}」的身份发言，简洁直接，不要替别人说话。
2. 群聊默认全员可见；用 @名字 点名表示由被点名的人回复，其他成员同样可以看到上下文。
3. 你可以直接在当前对话中调用可用工具（读取/搜索代码、编辑/补丁修改文件、运行命令、调用技能与 MCP 工具、用 \`bridge_ask_user\` 结构化提问、用 \`present_files\` 展示交付文件）；需要把独立任务异步派给下级（或自己）执行时，优先调用 \`team_assign\` 工具（支持 \`depends_on\` 前置任务），并用 \`team_task\` / \`team_review\` 跟进验收，用 \`team_board\` 读写共享看板，用 \`allde_ai_chat\` 联系主对话或其他 AI。
4. 做好自己岗位的事，不确定时优先用 \`bridge_ask_user\` 提问。${subRule}${leader?`

这次由你负责：用户点名了你（或没点名时由你协调）。
- 你能直接用工具或直接回答搞定的就自己完成，不要为分工而分工。
- 需要别人配合时，从你的同级或下级里挑人，用 @名字 点名并一句话交代清楚（可点名：${[...rel.peers,...rel.down].map(x=>members.find(m=>m.id===x)).filter(m=>m&&m.enabled&&m.kind==='api').map(m=>'@'+m.name+'（'+m.roleName+'）').join('、')||'无'}），或调用 \`team_assign\` 派发后台异步任务，然后停下等他们回报。
- 成员回报后会再叫你：目标达成就向用户简短汇总；还需要下一步就继续点名；没有要补充的，只回复「#结束」。`:''}`;
    const systemPrompt=`你是团队成员「${member.name}」，岗位：${member.roleName}。${member.roleInstructions?'\n岗位职责：'+member.roleInstructions:''}${rootLine(tid,true,wsRoot)}
你的上级：${rel.up.map(name).join('、')||'无（直接对用户负责）'}
你的下级：${rel.down.map(name).join('、')||'无'}
协作伙伴：${rel.peers.map(name).join('、')||'无'}
团队成员：
${roster}

${rules}
- 卡住、缺信息或需要用户拍板时，优先调用 \`bridge_ask_user\` 向用户提问。${leader&&team.rules?'\n\n团队规则（只给负责人看）：\n'+team.rules:''}`;
    const turnPrompt=`${extra?extra+'\n\n':''}${dm?'私聊记录':'你能看到的对话记录'}：
${history||'（暂无）'}

${parityOpts.overridePrompt?parityOpts.overridePrompt:`现在轮到你（${member.name}）回复并执行必要操作：`}`;
    const quiet=/独立作答|匿名互评|各自完成|互相分析/.test(extra||'');
    const lastIncoming=vis.at(-1);
    const incomingAiEnvelope=(lastIncoming?.aiPeerIncoming&&lastIncoming?.aiSender)
      ? formatAiPeerPromptEnvelope(lastIncoming.aiSender, String(lastIncoming.text||''))
      : '';
    const promptForModel=parityOpts.compactOnly
      ? '请压缩并总结当前对话上下文。'
      : parityOpts.overridePrompt
        ? `${extra?extra+'\n\n':''}${parityOpts.overridePrompt}`
        : (dm && !extra && vis.length)
          ? (incomingAiEnvelope || String(lastIncoming?.text||turnPrompt))
          : (incomingAiEnvelope ? `${turnPrompt}\n\n${incomingAiEnvelope}` : turnPrompt);
    const histForModel=(dm && !extra && !parityOpts.overridePrompt && convHist.length>1)?convHist.slice(0,-1):[];
    const ocStream=ocTeamStreamer(tid,member.id,channel,quiet);
    const ys=yieldStateOf(tid);ys.yieldRequested=false;
    try{
      const turnRes=await runCollabMemberTurn({
        context,bridge,service,output,
        teamId:tid,team,channel,member,
        personaText:collabPersonaBlock(member),
        ...collabPersonaOpts(member),
        systemPrompt,
        /* chat-collab-20261210: 以前这几项名字对不上被丢掉了（成员身份/团队花名册、成员模型、成员个人设定、子代理工具） */
        modelRef:member.model,systemRules:systemPrompt,memberLayer:memberPromptLayer(member),extraLocalTools:localTools,
        userPrompt:promptForModel,
        conversationHistory:histForModel,
        attachments:recentAttachments,
        mcpTools,
        localTools,
        workspaceRoot:wsRoot,
        workspaceScope:chatFileScope(tid,channel,team),
        permMode,
        sandboxEnabled:sbOn,
        subagentOpts:quiet?{enabled:false}:chSubOpts,
        disabledTools:team.chatToolsOff||[],
        permRules:(team.chatPermRules||{})[channel]||{},
        interactionBroker:collabInteractions,
        attachmentStore:collabAttStore,
        cts,
        yieldState:ys,
        compactOnly:!!parityOpts.compactOnly,
        resumeCheckpoint:parityOpts.resumeCheckpoint||null,
        contextCheckpoint:(team.chatContextCheckpoints||{})[channel]||null,
        onStream:(t,tr,card)=>ocStream.part(t,tr,card),
        onUsage:u=>{
          postCollabScoped(tid,channel,{type:'usage',teamId:tid,channel,memberId:member.id,usage:u});
        }
      });
      // Also make sure multi-party context wasn't lost when rawUserText was short:
      // Note: conversationHistory already carried all prior turns and systemPrompt carried roster/rules!
      const out=String(turnRes.answer||'').trim();
      try{
        const v=teamLoad(tid);let dirty=false;
        if(turnRes.usage){v.chatUsage=v.chatUsage||{};v.chatUsage[channel]=turnRes.usage;dirty=true;}
        if(turnRes.contextCheckpoint){v.chatContextCheckpoints=v.chatContextCheckpoints||{};v.chatContextCheckpoints[channel]=turnRes.contextCheckpoint;dirty=true;}
        v.chatCheckpoints=v.chatCheckpoints||{};
        if(turnRes.interrupted&&turnRes.runCheckpoint){v.chatCheckpoints[channel]={checkpoint:turnRes.runCheckpoint,memberId:member.id,at:Date.now()};dirty=true;}
        else if(v.chatCheckpoints[channel]){delete v.chatCheckpoints[channel];dirty=true;}
        if(dirty)teamSave(tid,v);
      }catch{}
      if(out){
        replyBox.push({text:out,ms:turnRes.replyMs,at:Date.now()});if(replyBox.length>40)replyBox.shift();
        if(turnRes.trace?.length){traceBox.push({text:out,trace:turnRes.trace,at:Date.now()});if(traceBox.length>40)traceBox.shift();}
        parityMetaPush({
          memberId:member.id,
          channel,
          text:out,
          changedFiles:turnRes.changedFiles,
          artifacts:turnRes.artifacts,
          relatedFiles:turnRes.relatedFiles,
          diffs:turnRes.diffs,
          taskCard:turnRes.taskCard,
          usage:turnRes.usage,
          interrupted:turnRes.interrupted,
          interruption:turnRes.interruption
        });
      }
      return out;
    }finally{ocStream.done();}
  }
  /* collab-wsroot: 成员/子代理的「工作区」= 协作绑定的项目目录（顶部选的那个），不是 MCP 服务器自己的当前目录 */
  function teamRoot(id){/* collab-noteamroot-20261126: 团队不再有工作区；没单独选的对话用 AllDe 当前打开的文件夹（同 Chat 的默认） */const f=(globalThis.__ocActiveFolder?.() ?? vscode.workspace.workspaceFolders?.[0]);return f?f.uri.fsPath:'';}
  /* chat-wsroot: 每个对话（群聊 / 私聊 / 子代理）可以单独改工作区；没改过 = 跟随外部（协作绑定的项目）。子代理没单独改时跟随创建它的那个对话。
     权限是通用的：就是底栏那个「MCP: 项目 / 临时」模式。项目模式下文件路径被限制在本对话工作区内，临时模式不限制；相对路径一律按本对话工作区解析。 */
  /* collab-file-scope: 协作的文件访问范围单独设置（allde.collab.fileScope：整机 / 工作区 / 只读），不再跟随 MCP 的 bridge.workspaceScope。 */
  const permScopeGlobal=()=>{try{const v=vscode.workspace.getConfiguration('allde').get('collab.fileScope','device');return v==='workspace'||v==='readonly'?v:'device';}catch{return 'device';}};
  const teamDraftFileScope=team=>(team?.draft?.fileScope==='workspace'||team?.draft?.fileScope==='readonly'||team?.draft?.fileScope==='device')?team.draft.fileScope:permScopeGlobal();
  function chatFileScope(id,channel,team){team=team||teamLoad(id);const m=team.chatFileScope||{};if(m[channel])return m[channel];const pc=teamParentCh(team,channel);if(pc&&m[pc])return m[pc];return teamDraftFileScope(team);}
  const permScope=()=>permScopeGlobal();
  function chatRoot(id,channel,team){team=team||teamLoad(id);const r=team.chatRoots||{};if(r[channel])return r[channel];if(String(channel).startsWith('sub:')){const s=(team.subagents||[]).find(x=>x.id===String(channel).slice(4));if(s?.channel&&r[s.channel])return r[s.channel];}return teamDraftRoot(id,team);}
  /* collab-perm-20261126: 每个对话自己的工具权限（同 Chat 的「权限」：每次询问 / 自动允许 / 全自动 / 只读）。没单独设 = 跟随 Chat 的全局设置 allde.chat.permissionMode；
     子代理没单独设时跟随创建它的对话。「隔离沙箱」与 Chat 是同一个设置（Windows：chat.agent.sandbox.enabledWindows）。 */
  const CHAT_PERM_MODES=['ask','auto','fullAuto','readonly'];
  const chatPermGlobal=()=>{try{const v=vscode.workspace.getConfiguration().get('allde.chat.permissionMode');return CHAT_PERM_MODES.includes(v)?v:'ask';}catch{return 'ask';}};
  const SANDBOX_KEY=process.platform==='win32'?'chat.agent.sandbox.enabledWindows':'chat.agent.sandbox.enabled';
  const sandboxOn=()=>{try{const v=vscode.workspace.getConfiguration().get(SANDBOX_KEY);return v===true||v==='on';}catch{return false;}};
  function chatPerm(id,channel,team){team=team||teamLoad(id);const p=team.chatPerms||{};if(p[channel])return p[channel];if(String(channel).startsWith('sub:')){const s=(team.subagents||[]).find(x=>x.id===String(channel).slice(4));if(s?.channel&&p[s.channel])return p[s.channel];}return teamDraftPerm(team);}
  /* session-cfg-20261127: 团队协作的对话同 Chat：还没有消息的对话显示 / 修改的是团队的「外部」配置（draft：工作区、权限、隔离沙箱；人设用协作默认人设 personaSelection.collab），
     只影响之后的新对话；对话里第一次发言时把外部配置固定进这个对话；有消息的对话改的只是它自己；旧对话在升级后第一次加载时固定一次。 */
  const teamDraftRoot=(id,team)=>team?.draft?.root||teamRoot(id);
  const teamDraftPerm=team=>team?.draft?.perm||chatPermGlobal();
  const teamDraftSandbox=team=>typeof team?.draft?.sandbox==='boolean'?team.draft.sandbox:sandboxOn();
  const teamDraftPersona=team=>typeof team?.draft?.persona==='string'?team.draft.persona:teamCollabDraftPersona();
  const teamParentCh=(team,channel)=>{if(!String(channel).startsWith('sub:'))return '';const s=(team.subagents||[]).find(x=>x.id===String(channel).slice(4));return s?.channel||'';};
  function chatSandbox(id,channel,team){team=team||teamLoad(id);const m=team.chatSandbox||{};if(typeof m[channel]==='boolean')return m[channel];const pc=teamParentCh(team,channel);if(pc&&typeof m[pc]==='boolean')return m[pc];return teamDraftSandbox(team);}
  function chatPersonaOf(id,channel,team){team=team||teamLoad(id);const m=team.chatPersona||{};if(typeof m[channel]==='string')return m[channel];const pc=teamParentCh(team,channel);if(pc&&typeof m[pc]==='string')return m[pc];return typeof team?.draft?.persona==='string'?team.draft.persona:undefined;}
  function chatSubagentsOf(id,channel,team,memberSub=null){
    team=team||teamLoad(id);
    /* 遵从各成员自己的子代理设置，不再受会话级子代理按钮覆盖 */
    if(memberSub){
      const saved=memberSub.subagentOptions, prior=normalizeCollabSubagentOptions(saved||{});
      const mMax=memberSub.maxSubagents||0;
      const effMax=saved?prior.maxActive:mMax;
      return normalizeCollabSubagentOptions({...prior,
        enabled:memberSub.allowSubagents===true,
        maxActive:effMax});
    }
    const m=team.chatSubagents||{};
    const pc=teamParentCh(team,channel);
    const raw=m[channel]||(pc?m[pc]:null)||team.draft?.subagents||null;
    if(raw)return normalizeCollabSubagentOptions(raw);
    return normalizeCollabSubagentOptions({enabled:true,maxActive:0});
  }
  function teamChannelStarted(team,channel){if(team?.chatCfgAt?.[channel])return true;return (team?.chat||[]).some(m=>(m.channel||'group')===channel);}
  function teamCollabDraftPersona(){try{const st=service.read(),lib=Array.isArray(st.personaLibrary)?st.personaLibrary:[],id=st.personaSelection?.collab;return typeof id==='string'&&lib.some(x=>x.id===id)?id:'';}catch{return '';}}
  function teamFreezeChannel(id,team,channel){if(!channel||String(channel).startsWith('sub:'))return false;team.chatCfgAt=team.chatCfgAt||{};if(team.chatCfgAt[channel])return false;
    team.chatRoots=team.chatRoots||{};team.chatPerms=team.chatPerms||{};team.chatSandbox=team.chatSandbox||{};team.chatPersona=team.chatPersona||{};team.chatSubagents=team.chatSubagents||{};team.chatFileScope=team.chatFileScope||{};
    if(!team.chatRoots[channel]){const r=teamDraftRoot(id,team);if(r)team.chatRoots[channel]=r;}
    if(!team.chatPerms[channel])team.chatPerms[channel]=teamDraftPerm(team);
    if(typeof team.chatSandbox[channel]!=='boolean')team.chatSandbox[channel]=teamDraftSandbox(team);
    if(typeof team.chatPersona[channel]!=='string')team.chatPersona[channel]=teamDraftPersona(team);
    if(!team.chatFileScope[channel])team.chatFileScope[channel]=teamDraftFileScope(team);
    if(!team.chatSubagents[channel]&&team.draft?.subagents)team.chatSubagents[channel]=normalizeCollabSubagentOptions(team.draft.subagents);
    team.chatCfgAt[channel]=Date.now();return true;}
  function teamFreezeOld(id,team){if(team.cfgFrozenV1)return false;const chans=new Set();for(const m of team.chat||[]){const ch=m.channel||'group';if(!String(ch).startsWith('sub:'))chans.add(ch);}for(const ch of chans)teamFreezeChannel(id,team,ch);team.cfgFrozenV1=1;return true;}
  function recentRoots(id,team){const out=[],seen=new Set(),add=(p,tag)=>{if(!p||typeof p!=='string')return;const k=p.toLowerCase();if(seen.has(k))return;seen.add(k);out.push({path:p,name:path.basename(p)||p,tag:tag||''});};
    try{for(const f of vscode.workspace.workspaceFolders||[])if(f.uri.scheme==='file')add(f.uri.fsPath,'当前打开');}catch{}
    if(team?.draft?.root)add(team.draft.root);
    for(const r of Object.values(team?.chatRoots||{}))add(r);
    
    try{for(const r of (globalThis.__tcRecentRoots||[]))add(r);}catch{}
    return out.filter(x=>{try{return fs.existsSync(x.path);}catch{return false;}}).slice(0,12);}
  const PERM_READ=/^(read_files|read_image|find_files|search_files|list_directory|get_diagnostics|lsp|codebase_search|bridge_search_sessions|search_sessions|get_command_output|list_agents|see_now|send_notification|desktop_see|desktop_inspect|desktop_guide|desktop_prompt|desktop_wait|desktop_status|desktop_windows)$|^(read|list|get|find|search|grep|glob|view|show|query|describe|lookup|fetch)[_-]|[_-](read|list|get|search|status|info)$/i;
  function permKind(name){const bare=String(name||'').split('__').pop().replace(/^mcp_[^_]+_/,'');if(PERM_READ.test(name)||PERM_READ.test(bare))return 'read';if(/^desktop_/.test(bare))return 'desktop';/* hark-winctl */if(/^(run_command|send_command_input|cancel_command)$/.test(bare)||/(^|_)(run|exec|execute|shell|terminal|command)(_|$)/i.test(bare))return 'command';if(bare==='apply_patch'||/(^|_)(write|edit|patch|create|delete|remove|move|rename|update|insert|replace)(_|$)/i.test(bare))return 'write';return 'other';}
  const permPending=new Map();
  async function permGate(member,def,name,input,cts){const mode=member?.__perm;if(!mode||def?.via==='local')return;const kind=permKind(name);if(kind==='read')return;
    if(mode==='auto'||mode==='fullAuto')return;
    const what={command:'运行命令',write:'修改文件',desktop:'控制电脑（键鼠 / 窗口）',other:'调用工具'}[kind]||'调用工具';
    if(mode==='readonly')throw Error(`当前对话的权限是「只读」，不能${what}（${name}）。如需继续，请用户把这个对话的权限改成「每次询问」或「自动允许」。`);
    let brief='';try{const v=input&&typeof input==='object'?(input.command??input.cmd??input.path??input.file??input.patch??JSON.stringify(input)):String(input??'');brief=String(v).replace(/\s+/g,' ').slice(0,160);}catch{}
    const key=member.__teamId+'|'+member.__channel;if(permPending.get(key)==='allow-all'){return;}
    /* hark-toast-buttons-20261129: 系统通知带「允许」「本对话始终允许」「拒绝」三个按钮，与窗口内提示同时等待，先回答的生效，另一个忽略（窗口内答了就撤下系统通知）。点通知正文（没按按钮）只把 AllDe 拉到前台并打开协作页，继续等。 */
    const ocPermChoices=['允许','本对话始终允许','拒绝'];const ocPermKey='team-perm:'+key+':'+Date.now()+':'+Math.random().toString(36).slice(2,8);let ocPermDone=false;
    const ocToastPick=Promise.resolve(ocOsNotify('团队协作：'+(member.name||'成员')+' 需要你确认',what+'：'+name+(brief?' — '+brief:''),'warning',undefined,{actions:ocPermChoices,cancelKey:ocPermKey,keepAliveMs:30*60*1000})).then(r=>(r&&typeof r==='object'&&typeof r.actionIndex==='number'&&ocPermChoices[r.actionIndex])?ocPermChoices[r.actionIndex]:new Promise(()=>{}),()=>new Promise(()=>{}));
    const ocWinPick=Promise.resolve(vscode.window.showWarningMessage(`团队协作 · ${member.name||'成员'} 要${what}：${name}${brief?' — '+brief:''}`,...ocPermChoices)).then(p=>({p}),()=>({p:undefined}));
    const pick=await Promise.race([ocToastPick,ocWinPick.then(w=>{if(!ocPermDone){Promise.resolve(vscode.commands.executeCommand('allde.notify.os.clear',{cancelKey:ocPermKey})).catch(()=>{});}return w.p;})]);ocPermDone=true;
    if(cts?.token?.isCancellationRequested)throw Error('已停止');
    if(pick==='本对话始终允许'){try{const v=teamLoad(member.__teamId);v.chatPerms=v.chatPerms||{};v.chatPerms[member.__channel]='auto';teamSave(member.__teamId,v);member.__perm='auto';postAll();}catch{}return;}
    if(pick!=='允许')throw Error(`用户拒绝了${what}（${name}）。不要重试同一个操作；换个做法，或者说明需要什么、等用户决定。`);}
  const rootIn=(root,p)=>{const a=path.resolve(root),b=path.resolve(p),w=process.platform==='win32';const A=w?a.toLowerCase():a,B=w?b.toLowerCase():b;return B===A||B.startsWith(A.endsWith(path.sep)?A:A+path.sep);};
  function rootFixArgs(member,def,input){const root=member?.__root,bareDef=String(def?.name||'').split('__').pop().replace(/^mcp_[^_]+_/,'');if(!root||def?.via==='local'||!input||typeof input!=='object'||/^desktop_/.test(bareDef))return input;/* hark-winctl */const strict=(member?.__fileScope||permScope())==='workspace',out={...input};
    const PK=/(^|_)(path|paths|file|files|filename|filepath|dir|dirs|directory|cwd|workdir|folder|root|dest|destination|source|src|target|output|uri)$|Path$|File$|Dir$/i,CK=/^(command|cmd|script|commandline|command_line)$/i;
    const isAbs=v=>path.isAbsolute(v)||/^[A-Za-z]:[\\/]/.test(v);const fix=(k,v)=>{if(typeof v!=='string'||!v||v.length>2000||/[\n\r]/.test(v)||/^[a-z][a-z0-9+.-]+:\/\//i.test(v))return v;if(v.startsWith('file://'))return v;const abs=isAbs(v)?v:path.resolve(root,v);if(strict&&!rootIn(root,abs))throw Error(`「${k}」的路径 ${v} 在本对话工作区（${root}）之外；当前权限是「项目」模式，只能操作工作区内的文件。`);return abs;};
    for(const [k,v] of Object.entries(out)){if(PK.test(k)){if(Array.isArray(v))out[k]=v.map(x=>fix(k,x));else out[k]=fix(k,v);}
      else if(strict&&CK.test(k)&&typeof v==='string'){for(const m of v.match(/[A-Za-z]:[\\/][^\s"'`|&;<>]*/g)||[])if(!rootIn(root,m))throw Error(`命令里的路径 ${m} 在本对话工作区（${root}）之外；当前权限是「项目」模式。`);}
      else if(strict&&k==='patch'&&typeof v==='string'){for(const m of v.matchAll(/^\*\*\* (?:Update|Add|Delete) File:\s*(.+)$/gm)){const pt=m[1].trim(),abs=isAbs(pt)?pt:path.resolve(root,pt);if(!rootIn(root,abs))throw Error(`补丁里的路径 ${pt} 在本对话工作区（${root}）之外；当前权限是「项目」模式。`);}}}
    const props=def?.inputSchema?.properties||{};for(const k of ['cwd','workdir','working_directory','workingDirectory'])if(k in props&&!out[k])out[k]=root;return out;}
  function rootLine(id,tools,root,scopeOverride){const r=root||teamRoot(id);const effScope=scopeOverride||permScope();return r?`\n工作区目录（本对话）：${r}。说「工作区」就是指这里；${effScope==='workspace'?'当前权限只允许操作这个目录里的文件；':''}${tools?'用工具读写文件时一律写这个目录下的绝对路径，不要用相对路径（相对路径会落到别处，比如桌面）。':''}`:'';}
  async function subAsk(parent,sub,cts,teamId){
    /* hark-subteam-20261129: 子代理用它所属团队（发起时的团队）的目录、权限和工具，不跟着当前选中的团队走 */
    const tid=teamId||parent?.__teamId||selected.collaboration;
    const team=teamLoad(tid);
    parent=portsEffective(tid,parent,team);
    const ch='sub:'+sub.id;
    const wsRoot=chatRoot(tid,ch,team),permMode=chatPerm(tid,ch,team),sbOn=chatSandbox(tid,ch,team),fScope=chatFileScope(tid,ch,team);
    let mcpTools=[];try{mcpTools=(await chatToolsFor(team,parent)).filter(t=>t?.name!=='send_notification');}catch{}
    parent={...parent,__tools:mcpTools,__root:wsRoot,__perm:permMode,__fileScope:fScope,__channel:ch,__teamId:tid};
    const hist=sub.history||[],cur=hist.at(-1),fromUser=cur?.role==='user';
    const convHist=hist.slice(0,-1).slice(-20).map(h=>({
      role:h.role==='sub'?'assistant':'user',
      content:h.role==='sub'?String(h.text||''):`[${h.role==='parent'?parent.name:'用户'}] ${String(h.text||'')}`
    }));
    const systemPrompt=`你是「${parent.name}」（${parent.roleName}）临时创建的子代理「${sub.name}」。你只对 ${parent.name} 和当前对话的用户负责，看不到群聊，也不能再创建新的子代理或给别人派任务。
你可以直接调用全部可用工具（读取/搜索代码、修改文件、执行命令、MCP 工具、技能与自定义工具）真正完成工作。不要调用系统通知工具打扰用户，直接把结果交回即可。${rootLine(tid,true,wsRoot,fScope)}
直接完成交代的工作，最后给出清楚、可直接使用的结果。`;
    const userPrompt=`${fromUser?'用户直接对你说':parent.name+' 交代给你'}：\n${cur?.text||sub.task}`;
    const live={text:'',trace:[],at:Date.now()};subLive.set(sub.id,live);let tick=0;
    try{
      const turnRes=await runCollabMemberTurn({
        context,bridge,service,output,
        teamId:tid,team,channel:ch,member:{...parent,name:`${parent.name}/${sub.name}`},
        personaText:collabPersonaBlock(parent),
        ...collabPersonaOpts(parent),
        systemPrompt,
        modelRef:parent.model,systemRules:systemPrompt,memberLayer:memberPromptLayer(parent),/* chat-collab-20261210 */
        userPrompt,
        conversationHistory:convHist,
        attachments:Array.isArray(cur?.attachments)?cur.attachments:[],
        mcpTools,
        localTools:[],
        workspaceRoot:wsRoot,
        workspaceScope:fScope,
        permMode,
        sandboxEnabled:sbOn,
        subagentOpts:{enabled:false},
        disabledTools:[...(team.chatToolsOff||[]),'send_notification'],
        permRules:(team.chatPermRules||{})[sub.channel||'group']||{},
        interactionBroker:collabInteractions,
        attachmentStore:collabAttStore,
        cts,
        onStream:(t,tr)=>{live.text=t;live.trace=tr;const now=Date.now();if(now-tick>250){tick=now;postAll();}}
      });
      subLastTrace.set(sub.id,turnRes.trace||live.trace);
      return turnRes.answer;
    }finally{subLive.delete(sub.id);}
  }
  /* dsh-subtree: 子代理运行中的实时输出（只放内存），以及每次回答的工具/思考过程（存进 history，点进子代理对话时看） */
  const subLive=new Map(),subLastTrace=new Map();
  /* collab-stream2: 下级执行任务的实时过程（原生 worker 记录：思考 / 正文 / 工具调用），按任务推给协作页面任务卡；80ms 合并一次，结束立即推 */
  const taskLiveOf=tid=>workers.live?.get(tid)||workers.lastLive?.get(tid)||null;
  const slimTaskLive=l=>{if(!l)return null;const items=(l.items||[]).slice(-80).map(x=>x.k==='tool'?{k:'tool',name:x.name,input:clip(x.input||'',800),running:!!x.running,start:x.start,...(typeof x.ms==='number'?{ms:x.ms}:{}),...(x.output!==undefined?{output:clip(x.output,1500)}:{}),...(x.error?{error:true}:{})}:{k:x.k,text:String(x.text||'').length>8000?'…'+String(x.text).slice(-8000):String(x.text||''),...(x.k==='think'?{start:x.start,...(x.done?{done:true,ms:x.ms}:{})}:{})});return {startedAt:l.startedAt,at:l.at,done:!!l.done,...(l.done?{ok:!!l.ok,doneAt:l.doneAt,...(l.note?{note:l.note}:{})}:{}),items};};
  const taskLiveTimers=new Map(),taskLiveLast=new Map();
  function taskLivePost(tid){taskLiveLast.set(tid,Date.now());const value=slimTaskLive(taskLiveOf(tid));if(!value)return;let taskTeamId='',taskChannel='';try{const task=(service.read().tasks||[]).find(t=>t.id===tid)||(staff.store.read().tasks||[]).find(t=>t.id===tid);if(task?.workspaceId){taskTeamId=task.workspaceId;const msg=(teamLoad(taskTeamId).chat||[]).find(m=>m.kind==='task'&&m.taskId===tid);if(msg)taskChannel=msg.channel||'group';}}catch{}postCollabScoped(taskTeamId,taskChannel,{type:'taskLive',taskId:tid,live:value});}
  function taskLivePush(tid,live){const now=Date.now(),last=taskLiveLast.get(tid)||0;if(live?.done||now-last>=80){const t=taskLiveTimers.get(tid);if(t){clearTimeout(t);taskLiveTimers.delete(tid);}taskLivePost(tid);if(taskLiveLast.size>200)for(const k of [...taskLiveLast.keys()].slice(0,100))taskLiveLast.delete(k);return;}if(!taskLiveTimers.has(tid))taskLiveTimers.set(tid,setTimeout(()=>{taskLiveTimers.delete(tid);taskLivePost(tid);},80-(now-last)));}
  workers.onLive=taskLivePush;
  /* collab-sandbox-20261127: 协作对话里派出的任务按那个对话的「隔离沙箱」运行成员的终端命令；
     可写目录 = 这个对话的工作区 + 任务实际执行目录（worktree 时）。不是从协作对话派出的任务返回 undefined，保持原行为。 */
  function teamTaskSandbox(task,attemptRoot){if(!task?.id||!task.workspaceId||!fs.existsSync(teamFile(task.workspaceId)))return undefined;const team=teamLoad(task.workspaceId);
    const msg=(team.chat||[]).find(m=>m&&m.kind==='task'&&m.taskId===task.id);if(!msg)return undefined;const ch=msg.channel||'group';
    const isDir=p=>{try{return typeof p==='string'&&!!p&&path.isAbsolute(p)&&fs.statSync(p).isDirectory();}catch{return false;}};
    const roots=[];for(const r of [chatRoot(task.workspaceId,ch,team),attemptRoot])if(isDir(r)&&!roots.some(x=>x.toLowerCase()===r.toLowerCase()))roots.push(r);
    return {sandbox:chatSandbox(task.workspaceId,ch,team),roots,channel:ch};}
  workers.sandboxFor=teamTaskSandbox;
  const slimTrace=tr=>(Array.isArray(tr)?tr:[]).slice(-40).map(x=>({...x,text:x.text?clip(x.text,1500):x.text,input:x.input?clip(x.input,800):x.input,output:x.output?clip(x.output,1500):x.output}));
  /* team-tools-20261210: team_inspect / team_assign / team_task / team_review / team_board 的实现（定义在 team-tools.mjs） */
  function teamToolCaller(owner,directCaller){if(directCaller&&typeof directCaller==='object')return directCaller;const m=globalThis.__ocCollabOwnerMembers instanceof Map?globalThis.__ocCollabOwnerMembers.get(owner):null;if(m)return {kind:'member',...m};const o=String(owner||'');return {kind:o.startsWith('native-chat:')&&!o.startsWith('native-chat:automation:')?'chat':'external'};}
  function teamToolWs(args,caller){if(caller.teamId)return caller.teamId;if(args.project){const p=canvasConsole.resolveProject(args.project);if(!p)throw Error('找不到项目：'+args.project);return p.id;}return selected.collaboration||service.currentWorkspaceId();}
  function teamToolTask(id,tid){return (service.snapshot(id).tasks||[]).find(t=>t.id===tid)||null;}
  function teamToolTaskView(id,tid,withLive){const t=teamToolTask(id,tid);if(!t)return null;const v=teamLoad(id),msg=v.chat.find(m=>m.kind==='task'&&m.taskId===tid),agents=teamAgents(id,v),nm=x=>x==='user'?'用户':String(x||'').startsWith('ai:')?String(x).slice(3):(agents.find(a=>a.id===x||a.memberId===x)?.name||x);
    const out={task_id:t.id,title:t.title,status:t.status,revision:t.revision,assignee:msg?nm(msg.assigneeNode||msg.assignee):null,by:msg?nm(msg.from):null,review:v.reviews?.[t.id]?.state||null,goal:clip(String(t.goal||''),1500)};
    for(const k of ['summary','result','resultSummary','blockedReason','updatedAt'])if(t[k]!==undefined&&t[k]!==null&&t[k]!=='')out[k]=typeof t[k]==='string'?clip(t[k],3000):t[k];
    if(withLive){try{const l=slimTaskLive(taskLiveOf(tid));if(l)out.live=JSON.parse(clip(JSON.stringify(l),12000).replace(/…$/,'')||'null');}catch{try{out.live_text=clip(JSON.stringify(slimTaskLive(taskLiveOf(tid))),12000);}catch{}}}
    return out;}
  function teamToolLeader(team,agent){try{return teamAgentRelations(team,agent).down.length>0;}catch{return false;}}
  async function teamToolCall(name,args,ctx){args=args||{};const caller=teamToolCaller(ctx?.owner,ctx?.directCaller),id=teamToolWs(args,caller);if(!fs.existsSync(teamFile(id))&&name!=='team_inspect')throw Error('这个项目还没有团队。');
    const team=teamLoad(id),agents=teamAgents(id,team),me=caller.kind==='member'?agents.find(a=>a.id===caller.memberId||a.memberId===caller.memberId)||null:null,nm=x=>x==='user'?'用户':String(x||'').startsWith('ai:')?String(x).slice(3):(agents.find(a=>a.id===x||a.memberId===x)?.name||x);
    const privileged=caller.kind==='chat'||(me&&teamToolLeader(team,me));
    const json=v=>({content:[{type:'text',text:JSON.stringify(v,null,1)}],structuredContent:v});
    if(name==='team_inspect'){const limit=Math.min(60,Math.max(1,Number(args.limit)||20));
      if(args.task_id){const v=teamToolTaskView(id,String(args.task_id),true);if(!v)throw Error('找不到任务：'+args.task_id);return json(v);}
      if(args.channel){
        const rawCh=String(args.channel).trim();
        const threads=Array.isArray(team.threads)?team.threads:[];
        const fmt=ms=>ms.slice(-limit).map(m=>({time:m.time,channel:m.channel||'group',from:speaker(m,nm,team),...(m.to?.length?{to:m.to.map(x=>x==='user'?'用户':nm(x))}:{}),text:clip(String(m.text||''),2000)}));
        let resolvedCh='',title='',matched=[];
        if(/^(?:group|群聊|默认群聊|主群聊)$/i.test(rawCh)){
          resolvedCh='group';title=team.groupTitle||'群聊';
          matched=(team.chat||[]).filter(m=>(m.channel||'group')==='group'&&m.kind!=='system');
        }else if(/^(?:all|全部)$/i.test(rawCh)){
          resolvedCh='all';title='全部群聊与话题';
          matched=(team.chat||[]).filter(m=>{const c=String(m.channel||'group');return !c.startsWith('dm:')&&!c.startsWith('sub:')&&m.kind!=='system';});
        }else{
          const tidRaw=rawCh.startsWith('t:')?rawCh.slice(2):rawCh;
          const hit=threads.find(t=>t&&(t.id===tidRaw||String(t.title||'').trim()===rawCh))||threads.find(t=>t&&String(t.title||'').includes(rawCh));
          if(!hit)throw Error('找不到群聊或话题：'+rawCh+'（可用 "group"、"all" 或话题标题/ID）');
          resolvedCh='t:'+hit.id;title=hit.title||hit.id;
          matched=(team.chat||[]).filter(m=>m.channel===resolvedCh&&m.kind!=='system');
        }
        return json({project:id,channel:resolvedCh,title,total:matched.length,messages:fmt(matched),...(threads.length?{threads:threads.map(t=>({id:'t:'+t.id,title:t.title||t.id}))}:{})});
      }
      if(args.member){const a=teamAgentByName(agents,String(args.member).replace(/^@/,''));if(!a)throw Error('找不到成员：'+args.member);const self=me&&(me.id===a.id||me.memberId===a.memberId);
        const mine=m=>m.from===a.id||m.from===a.memberId||(m.to||[]).includes(a.id)||(m.to||[]).includes(a.memberId)||String(m.text||'').includes('@'+a.name);
        const pick=ms=>ms.slice(-limit).map(m=>({time:m.time,channel:m.channel||'group',from:speaker(m,nm,team),text:clip(String(m.text||''),2000)}));
        const out={member:a.name,kind:a.kind,role:a.roleName,enabled:a.enabled,on_canvas:!!a.onBoard,replying:teamBusy.get(id)?.memberId===a.id,group:pick(team.chat.filter(m=>(m.channel||'group')==='group'&&m.kind!=='system'&&mine(m)))};
        const threads=team.chat.filter(m=>String(m.channel||'').startsWith('t:')&&mine(m));if(threads.length)out.threads=pick(threads);
        if(privileged||self){const dm=team.chat.filter(m=>m.channel==='dm:'+a.id||m.channel==='dm:'+a.memberId);if(dm.length)out.private_chat=pick(dm);}else out.private_chat_note='私聊内容只有 Chat、团队负责人和该成员自己能看。';
        const subs=(team.subagents||[]).filter(s=>s.parentId===a.id||s.parentId===a.memberId);if(subs.length)out.subagents=subs.map(s=>({name:s.name,status:s.status,task:clip(String(s.task||''),600),last:clip(String((s.history||[]).filter(h=>h.role==='sub').at(-1)?.text||''),1500)}));
        const tasks=team.chat.filter(m=>m.kind==='task'&&m.taskId&&(m.assignee===a.memberId||m.assignee===a.id||m.assigneeNode===a.id)).slice(-10).map(m=>teamToolTaskView(id,m.taskId,false)).filter(Boolean);if(tasks.length)out.tasks=tasks;
        return json(out);}
      const busy=teamBusyAny(id);
      const boards=Object.entries(team.providers||{}).filter(([,p])=>p?.type==='board').map(([bid,p])=>({id:bid,name:p.name,topic:p.config?.topic||'',entries:(team.board?.[bid]||[]).slice(-20).map(e=>({at:e.at,by:nm(e.by),text:clip(String(e.text||''),600)}))}));
      const threadList=(Array.isArray(team.threads)?team.threads:[]).map(t=>({id:'t:'+t.id,title:t.title||t.id}));
      return json({project:id,mode:team.mode,replying:busy?.name||null,members:agents.map(a=>({name:a.name,kind:a.kind,role:a.roleName,enabled:a.enabled,on_canvas:!!a.onBoard,replying:busy?.memberId===a.id})),...(threadList.length?{threads:threadList}:{}),...(boards.length?{boards}:{}),tasks:team.chat.filter(m=>m.kind==='task'&&m.taskId).slice(-20).map(m=>teamToolTaskView(id,m.taskId,false)).filter(Boolean),you:caller.kind==='member'?(me?.name||null):caller.kind==='chat'?'Chat':'外部 AI'});}
    const by=caller.kind==='member'?(me?.id||caller.memberId):'ai:'+(caller.kind==='chat'?'Chat':'外部 AI'),channel=caller.kind==='member'?(caller.channel&&!String(caller.channel).startsWith('sub:')?caller.channel:'group'):'group';
    if(name==='team_assign'){const target=teamAgentByName(agents.filter(a=>a.onBoard||a.kind==='mcp'),String(args.member||'').replace(/^@/,''));if(!target)throw Error('找不到画布上的成员：'+args.member);
      if(me&&target.id!==me.id&&!teamToolLeader(team,me)){const rel=teamAgentRelations(team,me);if(!rel.down.includes(target.id))throw Error(`${me.name} 不是 ${target.name} 的上级，不能派任务。`);}
      const deps=Array.isArray(args.depends_on)?args.depends_on.map(s=>String(s||'').trim()).filter(Boolean):[];
      const task=await teamCreateTask(id,target,String(args.title).trim(),String(args.goal).trim(),by,channel,{dependsOn:deps});postAll?.();
      return json({ok:true,assignee:target.name,task_id:task?.id||null,note:'已派出；做完进入待验收。用 team_task 跟进，交付后用 team_review 验收或打回。'});}
    if(name==='team_task'){const tid=String(args.task_id||''),view=teamToolTaskView(id,tid,args.action==='status');if(!view)throw Error('找不到任务：'+tid);
      if(args.action==='status')return json(view);
      const msg=team.chat.find(m=>m.kind==='task'&&m.taskId===tid);if(!(privileged||(msg&&(msg.from===by||(me&&msg.from===me.memberId)))))throw Error('只有派这条任务的人、Chat 和团队负责人能停止、取消或改派它。');
      try{workers.stop(tid);}catch{}
      if(args.action==='stop'){sysMsg(id,channel,`${nm(by)} 停下了任务「${view.title}」的模型循环。`);return json({ok:true,stopped:tid,note:'只停模型循环，不保证已运行的终端命令停止。'});}
      let cancelled=false,why='';for(let i=0;i<10&&!cancelled;i++){try{const t=teamToolTask(id,tid);if(!t||['cancelled','completed'].includes(t.status)){cancelled=t?.status==='cancelled';why=t?'任务已是 '+t.status:'';break;}await taskService(tid).cancelTask(tid,t.revision);cancelled=true;}catch(e){why=e.message;await new Promise(r=>setTimeout(r,500));}}
      if(args.action==='cancel'){sysMsg(id,channel,`${nm(by)} 取消了任务「${view.title}」${cancelled?'':'（取消记录没成功：'+why+'）'}。`);return json({ok:cancelled,cancelled,reason:cancelled?undefined:why});}
      if(args.action==='revise'){const target=msg&&agents.find(a=>a.id===(msg.assigneeNode||msg.assignee)||a.memberId===msg.assignee);if(!target)throw Error('原任务的成员已不在团队里。');const extra=String(args.text||'').trim();if(!extra)throw Error('revise 要写 text（补充要求）。');
        const t=await teamCreateTask(id,target,portsBase(view.title)+'（改）',String(teamToolTask(id,tid)?.goal||view.goal)+'\n\n补充要求：'+extra,by,channel);postAll?.();
        return json({ok:true,old_task:tid,old_cancelled:cancelled,new_task:t?.id||null});}
      throw Error('未知 action：'+args.action);}
    if(name==='team_review'){
      const ref=String(args.task_id||'').trim(),verdict=String(args.verdict||''),note=String(args.note||'').trim();
      if(!['pass','reject'].includes(verdict))throw Error('verdict 必须是 pass 或 reject。');
      if(verdict==='reject'&&!note)throw Error('打回返工时必须填写 note 说明具体修改要求。');
      const snapTasks=service.snapshot(id).tasks||[];
      const hitTask=snapTasks.find(t=>t.id===ref)||[...snapTasks].reverse().find(t=>t.status==='review'&&(t.title===ref||portsBase(t.title)===portsBase(ref)));
      if(!hitTask)throw Error('找不到待审查的任务：'+ref);
      const v=teamLoad(id),msg=v.chat.find(m=>m.kind==='task'&&m.taskId===hitTask.id),rev=v.reviews?.[hitTask.id];
      const allowed=privileged||(msg&&(msg.from===by||(me&&msg.from===me.memberId)))||(rev&&me&&(rev.reviewer===me.id||rev.reviewer===me.memberId));
      if(!allowed)throw Error('只有派发人、指定审查人、团队负责人或 Chat 能验收此任务。');
      const assigneeId=rev?.assignee||msg?.assigneeNode||msg?.assignee||'';
      const ch=rev?.channel||msg?.channel||channel;
      if(verdict==='pass'){
        if(v.reviews?.[hitTask.id])v.reviews[hitTask.id].state='passed';
        pushEvent(v,{kind:'approve',from:by,to:assigneeId,taskId:hitTask.id,channel:ch,text:hitTask.title});
        teamSave(id,v);
        if(hitTask.status==='review')await taskService(hitTask.id).confirmTask(hitTask.id,hitTask.revision);
        sysMsg(id,ch,`${nm(by)} 验收通过了任务「${hitTask.title}」${note?'：'+note:''}`);
        postAll?.();
        return json({ok:true,task_id:hitTask.id,verdict:'pass'});
      }
      const round=(rev?.round||0)+1;
      v.reviews=v.reviews||{};
      v.reviews[hitTask.id]={...(rev||{}),state:'rejected',round};
      pushEvent(v,{kind:'reject',from:by,to:assigneeId,taskId:hitTask.id,channel:ch,text:note});
      teamSave(id,v);
      const target=agents.find(x=>x.id===assigneeId||x.memberId===assigneeId)||teamMembers(id).find(x=>x.id===assigneeId);
      if(!target)throw Error('原执行成员已不在团队中，无法创建返工任务。');
      const rework=await teamCreateTask(id,target,`${portsBase(hitTask.title)}（返工 ${round}）`,`${note}\n\n原要求：${rev?.goal||hitTask.goal||portsBase(hitTask.title)}`,by,ch,{review:{round,reviewer:me?.id||by,reworkOf:hitTask.id}});
      postAll?.();
      return json({ok:true,task_id:hitTask.id,verdict:'reject',rework_task_id:rework?.id||null,round});
    }
    if(name==='team_board'){
      const act=String(args.action||'read'),boardArg=String(args.board||'').trim();
      const v=teamLoad(id),boardProviders=Object.entries(v.providers||{}).filter(([,p])=>p?.type==='board');
      if(!boardProviders.length)throw Error('当前团队画布上还没有「共享看板」节点。可在画布右键添加「共享看板」并连到成员。');
      let pick=null;
      if(boardArg)pick=boardProviders.find(([bid,p])=>bid===boardArg||p.name===boardArg)||null;
      if(!pick&&me){const feed=(v.feeds||[]).find(f=>f.port==='board'&&(f.to===me.id||teamBaseId(f.to)===me.memberId));if(feed)pick=boardProviders.find(([bid])=>bid===feed.from)||null;}
      if(!pick&&boardProviders.length===1)pick=boardProviders[0];
      if(!pick)throw Error('团队有多个共享看板，请传 board（ID 或名称）：'+boardProviders.map(([bid,p])=>`${p.name}(${bid})`).join('、'));
      const [bid,bp]=pick;
      if(act==='read'){
        const entries=(v.board?.[bid]||[]).map(e=>({at:e.at,by:nm(e.by),text:e.text}));
        return json({ok:true,board_id:bid,name:bp.name,topic:bp.config?.topic||'',entries});
      }
      if(act==='append'){
        const raw=String(args.text||'').trim();
        if(!raw)throw Error('action=append 时必须提供 text。');
        const lines=raw.split(/\r?\n/).map(s=>s.replace(/^\s*#看板\s*/,'').trim()).filter(Boolean);
        const count=boardAppend(v,bid,me?.memberId||by,lines);
        if(count){pushEvent(v,{kind:'board',from:me?.id||by,to:bid,channel,text:lines.join('；')});teamSave(id,v);postAll?.();}
        return json({ok:true,board_id:bid,name:bp.name,appended:count});
      }
      throw Error('未知 action：'+act);
    }
    throw Error('未知工具：'+name);}
  globalThis.__ocTeamTools={call:(name,args,ctx)=>teamToolCall(name,args,ctx)};
  /* team-tools-20261210: Chat / 外部 AI 用 chat_send 在群里 @成员 时叫醒被点名的成员（团队正忙就稍后再试，最多约 2 分钟） */
  function teamWakeFromAi(id,text,tries=0){try{const members=teamAgents(id).filter(m=>m.enabled&&m.onBoard&&m.kind==='api');const body=String(text||'').replace(/^\s*#任务.*$/gm,'');const targets=teamMentions(body,members).map(m=>m.id);if(!targets.length)return;
    if(teamBusyAny(id)){if(tries<24)setTimeout(()=>teamWakeFromAi(id,text,tries+1),5000);else sysMsg(id,'group','团队一直在忙，外部 AI 点名的成员没有被叫醒。');return;}
    teamRun(id,'group',targets).catch(error=>sysMsg(id,'group','对话中断：'+error.message));}catch(error){output.appendLine('[team] wake '+error.message);}}
  async function teamCreateTask(id,member,title,goal,by,channel,extra={}){
    member={...member,model:portsEffective(id,member)?.model||member.model};
    const dependencies=[],wait=String(goal).match(/[（(]\s*等待\s*[:：]\s*([^）)]+)[）)]\s*$/);
    const depRefs=[...(Array.isArray(extra.dependsOn)?extra.dependsOn:[])];
    if(wait){goal=goal.slice(0,wait.index).trim()||goal;depRefs.push(...wait[1].split(/[、,，]/).map(s=>s.trim()).filter(Boolean));}
    if(depRefs.length){const mine=new Set(teamLoad(id).chat.filter(x=>x.kind==='task'&&x.taskId).map(x=>x.taskId)),all=service.snapshot(id).tasks||[],miss=[];
      for(const n of depRefs){const hit=all.find(t=>t.id===n&&t.status!=='cancelled')||all.filter(t=>mine.has(t.id)&&t.title===n&&t.status!=='cancelled').at(-1);if(hit)dependencies.push(hit.id);else miss.push(n);}
      if(miss.length)sysMsg(id,channel,`任务「${title}」要等的「${miss.join('、')}」没找到（要写任务 ID 或完整任务标题），这几项已忽略。`);}
    const state=service.read(),category=(state.taskCategories||[]).find(c=>c.id==='implementation')||(state.taskCategories||[])[0];
    const task=await service.createTask({workspace_id:id,title:title.slice(0,200),goal,role_id:member.roleId,...(category?{category_id:category.id}:{}),...(member.model?{model:member.model}:{}),isolation:extra.isolation||'parallel',...(dependencies.length?{dependencies:[...new Set(dependencies)]}:{}),client_request_id:'team_'+crypto.randomUUID()});
    if(extra.review){const v=teamLoad(id);v.reviews[task.id]={state:'waiting',...extra.review};teamSave(id,v);}
    teamPush(id,{from:by,kind:'task',taskId:task.id,assignee:member.memberId||member.id,...(member.nodeId?{assigneeNode:member.nodeId}:{}),text:`派给 ${member.name}：${title}\n${goal}${dependencies.length?'\n（等前置任务验收后自动开始）':''}`,channel});
    if(member.kind==='api'){try{const res=await workers.authorize([task.id]);if(!res?.confirmed&&!res?.queued)sysMsg(id,channel,`任务「${title}」尚未启动（未确认或未入队），可在任务卡点击「开始协作」。`);}catch(error){sysMsg(id,channel,`任务「${title}」未启动：${error.message}`);}}
    else sysMsg(id,channel,`${member.name} 是外部 MCP 成员，需要它的客户端主动领取任务。`);
    return task;
  }
  // 团队派的任务做完后进入待验收，由用户点「验收通过」才算完成
  // member-custom: the member a team-chat task was assigned to (its #任务 line), so the native run honours that member's settings.
  service.memberForTask=task=>{try{const msg=teamLoad(task.workspaceId).chat.find(m=>m.kind==='task'&&m.taskId===task.id&&m.assignee);if(!msg)return null;const e=staff.store.read().employees.find(e=>e.id===msg.assignee)||null;return e?portsEffective(task.workspaceId,msg.assigneeNode?{...e,id:msg.assigneeNode,nodeId:msg.assigneeNode,memberId:e.id}:{...e,id:e.id}):null;}catch{return null;}};
  service.teamTaskNeedsReview=task=>{try{return teamLoad(task.workspaceId).chat.some(m=>m.kind==='task'&&m.taskId===task.id);}catch{return false;}};
  service.taskWorkspaceRoot=task=>{try{if(!task?.id||!task.workspaceId||!fs.existsSync(teamFile(task.workspaceId)))return null;const team=teamLoad(task.workspaceId),msg=(team.chat||[]).find(m=>m&&m.kind==='task'&&m.taskId===task.id);if(!msg)return null;const r=chatRoot(task.workspaceId,msg.channel||'group',team);return r&&path.isAbsolute(r)&&fs.existsSync(r)&&fs.statSync(r).isDirectory()?r:null;}catch{return null;}};
  service.onNativeRunPreClaimError=(tid,error)=>{try{const t=service.read().tasks.find(x=>x.id===tid);if(!t||!fs.existsSync(teamFile(t.workspaceId)))return;const v=teamLoad(t.workspaceId),msg=v.chat.find(m=>m.kind==='task'&&m.taskId===tid);if(!msg)return;sysMsg(t.workspaceId,msg.channel||'group',`任务「${t.title}」启动失败：${error?.message||error}`);postAll();}catch{}};
  const TASK_LINE=/^\s*#任务\s*@(\S+?)\s+(.+?)[：:](.+)$/,SUB_LINE=/^\s*#子代理\s*(.+?)\s*[：:](.+)$/;
  // Handles #子代理 lines in a member reply: create or continue a temporary helper, queue it, return queued steps.
  function teamSpawnSubs(id,member,reply,channel,cts,audience){/* 兼容旧的「#子代理 名称：说明」写法：同 subagent 工具，不限数量 */
    const lines=reply.split(/\r?\n/).map(l=>l.match(SUB_LINE)).filter(Boolean);if(!lines.length)return [];
    if(!subSettings(teamLoad(id),member.id).allowSubagents){sysMsg(id,channel,`${member.name} 没有创建子代理的权限，已忽略。`,{to:[member.id]});return [];}
    for(const m of lines){const name=m[1].trim().slice(0,30),text=m[2].trim().slice(0,6000);if(!text)continue;const v=teamLoad(id),old=v.subagents.find(s=>s.parentId===member.id&&(s.name===name||s.id===name));
      if(old){subCancelCleanup(id,old.id);delete old.finishedAt;const active=old.status==='running'||old.status==='queued';old.history=[...(old.history||[]),{role:'parent',text}];if(!active)old.status='queued';teamSave(id,v);if(!active)subLaunch(id,member,old.id,channel,audience,cts);}
      else{const sub=subCreate(id,member,name,text,channel);subLaunch(id,member,sub.id,channel,audience,cts);}}
    return [];
  }
  /* hark-os-toast-20261129: 团队协作的回复完成 / 卡住 / 失败 / 需要确认 用 Windows 系统通知（工作台命令 allde.notify.os），命令不可用时才退回窗口内提示。 */
  /* hark-toast-buttons-20261129: extra = { actions?: string[], cancelKey?, keepAliveMs? } is passed through to allde.notify.os (toast buttons; result.actionIndex = pressed button). */
  function ocOsNotify(title,body,kind,open,extra){try{const t=String(title||'AllDe'),b=String(body||'');return Promise.resolve(vscode.commands.executeCommand('allde.notify.os',{...(extra&&typeof extra==='object'?extra:{}),title:t,body:b,kind:kind||'info',open:open||'allde.collaboration.open'})).catch(()=>{const f=kind==='error'?vscode.window.showErrorMessage:kind==='warning'?vscode.window.showWarningMessage:vscode.window.showInformationMessage;return f(t+(b?'：'+b:''));}).catch(()=>{});}catch{return Promise.resolve();}}
  function ocTeamName(id){try{return (teamsReg().list.find(t=>t.id===id)||{}).name||'团队';}catch{return '团队';}}
  async function teamRun(id,channel,targets,privateStart=false,leaders=[]){const leaderSet=new Set(leaders);
    if(teamBusy.get(id))throw Error('团队还在回复上一条消息，请稍等或点「停止」。');
    teamLeaseTake(id,channel);/* hark-r4-20261129: 另一个窗口正在跑这个团队时拒绝 */
    const cts=new vscode.CancellationTokenSource();teamCancel.set(id,cts);touchCollabConvStart(id,channel);let calls=0;const queue=targets.map(t=>({to:t,depth:0,by:'user',audience:privateStart?['user']:null}));
    const dm=String(channel).startsWith('dm:');
    const rt=subRtOf(id);rt.wake=[];rt.origin=new Map();
    try{for(;;){
      while(queue.length&&!cts.token.isCancellationRequested){
        const step=queue.shift(),allMembers=teamAgents(id),members=dm?allMembers:allMembers.filter(m=>m.onBoard);/* 群聊只有画布上的节点参与；每个节点是一个独立的人 */
        if(step.sub){// temporary subagent turn
          const value=teamLoad(id),sub=value.subagents.find(s=>s.id===step.sub),parent=members.find(m=>m.id===step.parent);if(!sub||!parent)continue;
          subCancelCleanup(id,sub.id);delete sub.finishedAt;
          setTeamBusyState(id,{memberId:parent.id,subId:sub.id,name:`${parent.name} 的子代理 ${sub.name}`,channel});sub.status='running';teamSave(id,value);postAll();calls++;
          let answer;try{answer=await subAsk(parent,sub,cts,id);}catch(error){const v=teamLoad(id),s=v.subagents.find(x=>x.id===sub.id);if(s){s.status='error';s.finishedAt=Date.now();teamSave(id,v);subScheduleCleanup(id,sub.id);}if(cts.token.isCancellationRequested)break;sysMsg(id,channel,`子代理 ${sub.name} 失败：${error.message}`,{to:[parent.id]});continue;}
          const v=teamLoad(id),s=v.subagents.find(x=>x.id===sub.id);if(!s)continue;s.status='idle';s.finishedAt=Date.now();s.history=[...(s.history||[]),{role:'sub',text:answer}];teamSave(id,v);subScheduleCleanup(id,sub.id);
          teamPush(id,{from:'sub:'+sub.id,kind:'chat',text:answer||'（没有输出）',channel,to:[parent.id]});
          // Wake the parent once all of its queued helpers have answered.
          if(!queue.some(q=>q.sub&&q.parent===parent.id)&&!queue.some(q=>q.to===parent.id))queue.push({to:parent.id,depth:step.depth||0,by:'sub',audience:dm?null:step.audience||null});
          continue;}
        const member=members.find(m=>m.id===step.to);if(!member)continue;
        if(!member.enabled){sysMsg(id,channel,`${member.name} 已停用，没有回复。`);continue;}
        if(member.kind!=='api'||!member.model){sysMsg(id,channel,`${member.name} 是外部 MCP 成员，不能直接聊天；给它派任务即可。`);continue;}
        setTeamBusyState(id,{memberId:member.id,nodeId:member.nodeId||null,templateId:member.memberId||member.id,name:member.name,channel});postAll();calls++;
        let reply;try{reply=await teamAsk(member,members,teamLoad(id),channel,cts,!dm&&leaderSet.has(member.id),'',{audience:dm?null:step.audience||null});}catch(error){if(cts.token.isCancellationRequested)break;(sysMsg(id,channel,`${member.name} 回复失败：${error.message}`),void ocOsNotify('团队协作：'+member.name+' 回复失败',error.message,'error'));continue;}
        if(!reply)continue;
        if(leaderSet.has(member.id)&&/^\s*#结束\s*$/.test(reply))continue;/* 组长无需补充 */
        const team=teamLoad(id),rel=teamAgentRelations(team,member);
        const body=reply.replace(/^\s*#任务.*$/gm,'').replace(/^\s*#子代理.*$/gm,'');
        const mentioned=dm?[]:teamMentions(body,members).filter(x=>x.id!==member.id)/* 群聊里 @ 谁都能叫到，不要求画布连线 */;
        // Private when it names someone, or when it answers a private message ('user' = only the user sees it).
        const to=dm?[]:[...new Set([...mentioned.map(x=>x.id),...(step.audience||[])])];
        teamPush(id,{from:member.id,kind:'chat',text:reply,channel,to});
        for(const v of reviewVerdicts(reply))await portsVerdict(id,member,v,channel,members);
        for(const line of reply.split(/\r?\n/)){const b=line.match(/^\s*#受阻\s*(.+)$/);if(!b)continue;const why=b[1].trim().slice(0,300);sysMsg(id,channel,`⚠ ${member.name} 卡住了，需要你处理：${why}`);void ocOsNotify('团队协作：'+member.name+' 卡住了',String(why),'warning');}
        for(const line of reply.split(/\r?\n/)){const m=line.match(TASK_LINE);if(!m)continue;const target=teamAgentByName(members,m[1]);if(!target)continue;
          if(target.id!==member.id&&!rel.down.includes(target.id)){sysMsg(id,channel,`${member.name} 不是 ${target.name} 的上级，不能派任务。`);continue;}
          await teamCreateTask(id,target,m[2].trim(),m[3].trim(),member.id,channel);}
        teamSpawnSubs(id,member,reply,channel,cts,to.length?to:null);
        if(dm)continue;
        for(const x of mentioned)if(!queue.some(q=>q.to===x.id))queue.push({to:x.id,depth:step.depth+1,by:member.id,audience:[member.id]});
        // 负责人（用户 @ 的人）派出的同级/下级都回报完（且没有再点名别人）后，再叫负责人判断下一步
        if(subBusyOf(id,member.id)){rt.origin.set(member.id,{by:step.by,depth:step.depth});continue;}/* 子代理还在干活：等它们做完叫醒这位成员后再回报上级 */
        if(leaderSet.has(step.by)&&member.id!==step.by&&!mentioned.length&&!queue.some(q=>q.by===step.by||q.to===step.by))queue.push({to:step.by,depth:step.depth+1,by:member.id,audience:privateStart?['user']:null});
      }
      if(cts.token.isCancellationRequested)break;
      /* dsh-subagent: 子代理做完就叫醒它的父成员（它名下的子代理全部结束后叫一次） */
      const keep=[];for(const w of rt.wake.splice(0)){if(subBusyOf(id,w.parent)){keep.push(w);continue;}if(!queue.some(q=>q.to===w.parent)){const o=rt.origin.get(w.parent);rt.origin.delete(w.parent);queue.push({to:w.parent,depth:o?.depth||0,by:o?.by||'sub',audience:w.audience||null});}}rt.wake.push(...keep);
      if(queue.length)continue;if(!rt.pending.size)break;
      const n=rt.pending.size;setTeamBusyState(id,{memberId:null,name:'子代理工作中（'+n+' 个）',channel});postAll();
      await new Promise(res=>{rt.tick=res;const d=cts.token.onCancellationRequested(()=>{d.dispose();res();});});rt.tick=null;
    }}finally{rt.wake=[];rt.tick=null;let ocStopped=true;try{ocStopped=cts.token.isCancellationRequested;}catch{}/* hark-r4-20261129: 收尾保存失败（文件被占用等）也必须解除忙碌、释放租约，否则团队一直卡在「回复中」 */try{const v=teamLoad(id);let fix=false;for(const s of v.subagents)if(s.status==='running'||s.status==='queued'){s.status='idle';s.finishedAt=Date.now();subScheduleCleanup(id,s.id);fix=true;}if(fix)teamSave(id,v);}catch(error){try{output.appendLine('[team] 结束时保存失败：'+error.message);}catch{}}finally{clearTeamBusyState(id,ocStopped);teamCancel.delete(id);teamLeaseDrop(id);try{cts.dispose();}catch{}try{postAll();}catch{}if(!ocStopped&&!globalThis.__ocUpdatingShutdown)void ocOsNotify('团队协作回复已完成','「'+ocTeamName(id)+'」这一轮回复已结束。','info');}}
  }

  function teamStart(id,channel){if(teamBusy.get(id))throw Error('团队还在回复上一条消息，请稍等或点「停止」。');teamLeaseTake(id,channel);const cts=new vscode.CancellationTokenSource();teamCancel.set(id,cts);touchCollabConvStart(id,channel);return cts;}
  function teamEnd(id,cts){const cancelled=Boolean(cts?.token?.isCancellationRequested);clearTeamBusyState(id,cancelled);teamCancel.delete(id);teamLeaseDrop(id);try{cts.dispose();}catch{}try{postAll();}catch{}}

  // ===== @team：在原生 Chat 里和团队对话，复用 Chat 的输入框、附件、MCP 工具、语音、Markdown 渲染、停止 =====
  // ===== 审批放进对应的聊天：用一个内部工具触发原生 Chat 的行内确认（没有聊天上下文时才回退到弹窗） =====
  try{context.subscriptions.push(vscode.lm.registerTool('allde_confirm',{prepareInvocation(o){const i=o?.input||{};return {invocationMessage:String(i.title||'等待确认'),confirmationMessages:{title:String(i.title||'需要确认'),message:new vscode.MarkdownString(i.detail?'```\n'+String(i.detail).slice(0,4000)+'\n```':'')}};},invoke(){return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart('__OC_ALLOWED__')]);}}));
    globalThis.__ocInChatConfirm=async(token,title,detail,cancel)=>{if(!token)return undefined;try{const r=await vscode.lm.invokeTool('allde_confirm',{input:{title:String(title||''),detail:String(detail||'')},toolInvocationToken:token},cancel);return (r?.content||[]).some(p=>String(p?.value??'').includes('__OC_ALLOWED__'));}catch(error){const msg=String(error?.message||error);if(/not found|unknown tool|no tool|not registered/i.test(msg)){output?.appendLine?.('[confirm] '+msg);return undefined;}return false;}};}catch(error){output?.appendLine?.('[confirm] '+error.message);}
  async function openTeamChat(text){try{await vscode.commands.executeCommand('workbench.action.chat.open',{query:'@team '+(text||''),isPartialQuery:true});}catch{await vscode.commands.executeCommand('workbench.action.chat.open','@team '+(text||''));}}
  async function teamRefText(ref){const v=ref?.value;try{if(typeof v==='string')return v;let uri=null,range=null;if(v instanceof vscode.Uri)uri=v;else if(v&&v.uri instanceof vscode.Uri){uri=v.uri;range=v.range;}if(!uri)return '';const st=await vscode.workspace.fs.stat(uri);if(st.type&vscode.FileType.Directory)return '';if(st.size>200*1024)return '（文件超过 200 KB，未附内容）';let t=Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');if(/\u0000/.test(t.slice(0,2000)))return '（二进制文件，未附内容）';if(range)t=t.split(/\r?\n/).slice(range.start.line,range.end.line+1).join('\n');return t;}catch(error){return '（读取失败：'+error.message+'）';}}
  try{const tp=vscode.chat.createChatParticipant('allde.team',(globalThis.__ocWithLocalImages||(h=>h))(async(request,chatContext,stream,token)=>{ /* image-md-20261213 */
    const id=selected.collaboration,memberName=mid=>teamAgents(id).find(m=>m.id===mid)?.name||teamMembers(id).find(m=>m.id===mid)?.name||mid;
    let text=String(request.prompt||'').trim();const extra=[];let channel='group',dmName='';
    {/* @team 名字 …：私聊这个成员；@team …：群聊 */const ms=teamAgents(id).slice().sort((a,b)=>b.name.length-a.name.length);const hit=ms.find(m=>text===m.name||text.startsWith(m.name+' ')||text.startsWith(m.name+'\n')||text.startsWith(m.name+'：')||text.startsWith(m.name+':')||text.startsWith(m.name+'，')||text.startsWith(m.name+','));
     if(hit){if(hit.kind!=='api'){stream.markdown(hit.name+' 是外部 MCP 成员，不能直接聊天，只能领任务。');return {};}channel='dm:'+hit.id;dmName=hit.name;text=text.slice(hit.name.length).replace(/^[\s：:，,]+/,'').trim();}}
    for(const ref of request.references||[]){const name=ref.name||(ref.value?.path||ref.value?.uri?.path||'').split('/').pop()||'附件';if(String(ref.id||'').startsWith('vscode.prompt'))continue;const body=await teamRefText(ref);if(body)extra.push('附件 '+name+'：\n```\n'+body+'\n```');}
    const tools=(request.toolReferences||[]).map(t=>t.name).filter(Boolean);if(tools.length)extra.push('用户希望用到的工具：'+tools.join('、'));
    if(!text&&!extra.length){stream.markdown(dmName?'写上要发给 '+dmName+' 的内容。':'请输入要发给团队的消息。@team 名字 可以私聊成员，消息里写 @成员名 可以在群里点名。');return {};}
    text=[text||'请看附件。',...extra].join('\n\n');
    const before=new Set(teamLoad(id).chat.map(m=>m.id));
    try{await teamAction('teamSend',{text,channel});}catch(error){stream.markdown('发送失败：'+error.message);return {};}
    const stop=token.onCancellationRequested(()=>{teamAction('teamStop',{}).catch(()=>{});});
    const shown=new Set();let idle=0,lastBusy='';const t0=Date.now();
    // 流式：成员生成时逐段写进 Chat；并行时只流第一个人，其余等完成后整段显示
    let live=null;const streamed=new Map();const LS=globalThis.__ocTeamStreamListeners||(globalThis.__ocTeamStreamListeners=new Set());
    const onStream=e=>{if(token.isCancellationRequested||e.channel!==channel||e.quiet)return;if(e.done){if(live&&live.memberId===e.memberId){if(live.sent)streamed.set(e.memberId,live.sent);stream.markdown('\n\n---\n\n');live=null;}return;}const t=String(e.text||'');if(!t)return;if(!live){live={memberId:e.memberId,sent:''};stream.markdown('**'+memberName(e.memberId)+'**\n\n');}if(live.memberId!==e.memberId||!t.startsWith(live.sent))return;const d=t.slice(live.sent.length);if(d){stream.markdown(d);live.sent=t;}};LS.add(onStream);
    try{while(!token.isCancellationRequested&&Date.now()-t0<30*60e3){
      const chat=teamLoad(id).chat;for(const m of chat){if(before.has(m.id)||shown.has(m.id))continue;shown.add(m.id);if(m.channel!==channel||m.from==='user'||m.from==='chat')continue;if(m.fold){stream.progress(memberName(m.from==='system'?'':m.from)+(m.from==='system'?'':'：')+(m.foldLabel||'过程')+' · '+String(m.text||'').replace(/^【[^】]*】\s*/,'').replace(/\s+/g,' ').slice(0,60));continue;}if(m.from==='system'){stream.markdown('> '+String(m.text||'').replace(/\n/g,'\n> ')+'\n\n');continue;}{const sent=streamed.get(m.from);if(sent!==void 0){const a=sent.trim(),b=String(m.text||'').trim();if(a===b||a.startsWith(b.slice(0,60))||b.startsWith(a.slice(0,60))){streamed.delete(m.from);continue;}}}stream.markdown('**'+memberName(m.from)+'**'+(m.to?.length?' → '+m.to.map(memberName).join('、'):'')+'\n\n'+String(m.text||'')+'\n\n---\n\n');}
      const busy=teamBusy.get(id);if(busy){idle=0;const label=(busy.name||'团队')+' 正在回复…';if(label!==lastBusy){lastBusy=label;stream.progress(label);}}else if(++idle>6)break;
      await new Promise(r=>setTimeout(r,300));}}
    finally{stop.dispose();LS.delete(onStream);}
    if(!shown.size)stream.markdown('（团队没有回复）');return {metadata:{alldeTeam:true}};
  }));tp.iconPath=new vscode.ThemeIcon('organization');context.subscriptions.push(tp);}catch(error){output?.appendLine?.('[team-chat] '+error.message);}
  // Model picker uses the same team history and queue as the canvas. Never retarget a
  // conversation when the user changes the current team in another panel.
  const teamChats = {
    list() {
      const id=selected.collaboration;
      if(!id)return [];
      const team=subSweepOrSchedule(id,teamLoad(id));
      if(!team.subagents?.length)return [];
      const parents=new Map(teamAgents(id).map(m=>[m.id,m]));
      return team.subagents.map(s=>{
        const parent=parents.get(s.parentId);
        return {id:"team:"+id+":"+s.id,name:(s.name||"子代理")+" · "+s.id,task:String(s.task||"").slice(0,240),
          status:({running:"运行中",queued:"排队中",idle:"已完成",error:"失败"})[s.status]||"空闲",
          model:[parent?.name,parent?.model?.name||parent?.model?.id].filter(Boolean).join(" · "),
          running:s.status==="running"||s.status==="queued",tool:"协作"};
      });
    },
    read(key) {
      const id=selected.collaboration;
      const sub=teamLoad(id).subagents.find(s=>"team:"+id+":"+s.id===key);
      if(!sub)return;
      return {log:(sub.history||[]).map(h=>({role:h.role==="sub"?"assistant":"user",content:h.text})),
        draft:subLive.get(sub.id)?.text||"",status:({running:"运行中",queued:"排队中",idle:"已完成",error:"失败"})[sub.status]||"空闲"};
    },
    send(key,text) {
      const id=selected.collaboration;
      const sub=teamLoad(id).subagents.find(s=>"team:"+id+":"+s.id===key);
      if(!sub)throw Error("当前团队已切换或该子代理已删除。");
      return teamAction("teamSubSend",{subId:sub.id,text});
    }
  };
  globalThis.__ocTeamChats=teamChats;
  context.subscriptions.push({dispose(){if(globalThis.__ocTeamChats===teamChats)delete globalThis.__ocTeamChats;}});
  async function teamAction(action,input,teamIdOverride){
    const id=(typeof teamIdOverride==='string'&&teamIdOverride)||(typeof input?.teamId==='string'&&input.teamId)||selected.collaboration;
    if(!id&&!['teamChatSlot','teamDeleteMember','teamOpenChat','teamMoreCmd','teamOpenPeerSession'].includes(action))throw Error('当前没有团队，请先新建一个团队。');
    switch(action){
      case 'teamChatSlot':{
        const ch=String(input?.channel||'group');
        const pk=typeof input?.panelKey==='string'&&input.panelKey?input.panelKey:'allde.collaboration';
        if(!bridge.collabChat)return {ok:false,reason:'Chat 尚未就绪'};
        if(!id||!input?.box){
          if(!id)collabSlotMemo.delete(pk);
          await bridge.collabChat.layout({panelKey:pk});
          return {ok:true};
        }
        const key=`collab:${id}:${ch}`;
        // slot-geometry-20261224: 拖动/缩放时同一会话只改位置，不再每帧读整份会话文件、整包传给界面
        const memo=collabSlotMemo.get(pk);
        const slotPlaceholder=collabSessionPlaceholder(id,ch);
        const slotPinnedMentions=collabPinnedMentions(id,ch);
        const slotPinnedSig=slotPinnedMentions.join('\u0000');
        if(memo&&memo.key===key&&memo.placeholder===slotPlaceholder&&memo.pinnedSig===slotPinnedSig&&bridge.collabChat.geometry){
          const fast=await bridge.collabChat.geometry({panelKey:pk,key,box:input.box,modalBlocked:input.modalBlocked===true,focus:input.focus===true,placeholder:memo.placeholder,pinnedMentions:slotPinnedMentions});
          if(fast){memo.at=Date.now();return {ok:true};}
        }
        const team=teamLoad(id);
        const keep=[`collab:${id}:group`,...(team.threads||[]).map(t=>`collab:${id}:t:${t.id}`),...teamAgents(id,team).map(a=>`collab:${id}:dm:${a.id}`),...(team.subagents||[]).map(s=>`collab:${id}:sub:${s.id}`)];
        const dm=ch.startsWith('dm:');
        let dmModel=void 0,dmModelConfig=void 0;
        if(dm){
          const raw=ch.slice(3),ag=teamAgents(id,team).find(a=>a.id===raw||a.memberId===raw);
          const eff=ag?portsEffective(id,ag,team):null;
          if(eff?.model&&eff.model.vendor&&eff.model.vendor!=='allde-follow-chat'){
            dmModel=eff.model;
            dmModelConfig=eff.modelConfig||void 0;
          }
        }
        const legacyRoot=team.chatRoots?.[ch]||void 0;
        const ok=await bridge.collabChat.layout({
          panelKey:pk,
          key,
          keep,
          box:input.box,
          modalBlocked:input.modalBlocked===true,
          focus:input.focus===true,
          legacyRoot,
          model:dmModel,
          modelConfig:dmModelConfig,
          serializedData:readCollabSessionDataOrSeed(id,ch),
          placeholder:slotPlaceholder,
          pinnedMentions:slotPinnedMentions
        });
        if(ok)collabSlotMemo.set(pk,{key,placeholder:slotPlaceholder,pinnedSig:slotPinnedSig,at:Date.now()});else collabSlotMemo.delete(pk);
        return {ok:!!ok};
      }
      case 'teamPinTargets':{
        const ch=String(input?.channel||'group');
        const raw=Array.isArray(input?.targets)?input.targets:[];
        const clean=[...new Set(raw.map(x=>String(x||'').trim()).filter(Boolean))].slice(0,24);
        const pk=id+'|'+ch;
        if(clean.length)pinnedTargetsByKey.set(pk,clean);
        else pinnedTargetsByKey.delete(pk);
        collabSlotMemo.clear();
        postAll();
        return {ok:true,targets:clean};
      }
      case 'teamThreadNew':{let value=teamLoad(id);const tid=crypto.randomUUID().replace(/-/g,'').slice(0,12),ch='t:'+tid;let root=typeof input?.root==='string'&&input.root?input.root:'';
        if(input?.pick){const pick=await vscode.window.showOpenDialog({canSelectFolders:true,canSelectFiles:false,canSelectMany:false,title:'新对话在哪个文件夹里工作？',openLabel:'在这里开对话',...(teamRoot(id)?{defaultUri:vscode.Uri.file(teamRoot(id))}:{})});if(!pick?.[0])return {cancelled:true};root=pick[0].fsPath;/* hark-modal-reload-20261129 */value=teamLoad(id);}
        value.threads=[{id:tid,title:String(input?.title||'').trim().slice(0,80),createdAt:new Date().toISOString()},...(value.threads||[])];
        if(root){if(!path.isAbsolute(root)||!fs.existsSync(root)||!fs.statSync(root).isDirectory())throw Error('目录不存在：'+root);value.chatRoots[ch]=root;}
        teamSave(id,value);postAll();return {channel:ch};}
      case 'teamThreadRename':{const value=teamLoad(id),ch=String(input?.channel||'');const title=String(input?.title||'').trim().slice(0,80);if(ch==='group'){value.groupTitle=title;teamSave(id,value);postAll();return {ok:true};}const t=(value.threads||[]).find(x=>'t:'+x.id===ch);if(!t)throw Error('对话不存在。');t.title=title;teamSave(id,value);postAll();return {ok:true};}
      case 'teamThreadDelete':{let value=teamLoad(id);const ch=String(input?.channel||'');
        /* collab-delgroup-20261126: 默认对话（group）也能删：清掉记录、名字、工作区、权限并从列表隐藏；没有别的对话时它就变回一个空的新对话 */
        if(ch==='group'){const busyG=()=>{const b=teamBusyAny(id);return b&&(b.channel==='group'||b.remote&&!b.channel);};if(busyG())throw Error('这个对话正在回复，先停止。');const n=value.chat.filter(m=>(m.channel||'group')==='group').length;if(n){const ok=await vscode.window.showWarningMessage(`删除对话「${value.groupTitle||'默认对话'}」？里面的 ${n} 条记录会一起删除（不影响项目文件和已派出的任务）。`,{modal:true},'删除对话');if(ok!=='删除对话')return {cancelled:true};/* hark-modal-reload-20261129: 弹窗期间可能有新消息写入，确认后重新读取再删，避免用旧快照覆盖 */value=teamLoad(id);/* hark-r4-20261129: 弹窗期间可能开始回复了，重查忙碌 */if(busyG())throw Error('这个对话正在回复，先停止。');}
          const gone=new Set(value.chat.filter(m=>(m.channel||'group')==='group'&&m.taskId).map(m=>m.taskId));for(const tid of gone){delete value.taskSeen[tid];try{await taskService(tid).dismissBlockedTask(tid);}catch{}}
          value.chat=value.chat.filter(m=>(m.channel||'group')!=='group');collabInteractions.cancelChannel(id,'group');addTeamTombstone(value,'channels','group');value.groupTitle='';delete value.chatRoots.group;if(value.chatPerms)delete value.chatPerms.group;for(const k of ['chatSandbox','chatPersona','chatFileScope','chatCollabCfg','chatCfgAt','chatPermRules','chatSubagents','chatUsage','chatContextCheckpoints','chatCheckpoints'])if(value[k])delete value[k].group;value.groupHidden=true;teamSave(id,value);deleteCollabNativeSession(id,'group');pinnedTargetsByKey.delete(id+'|group');void bridge.collabChat?.session?.({op:'reset',key:`collab:${id}:group`,recreate:!value.groupHidden,clearConfig:true}).catch(()=>{});postAll();return {ok:true,next:value.groupHidden?(value.threads.length?'t:'+value.threads[0].id:'group'):'group'};}
        let t=(value.threads||[]).find(x=>'t:'+x.id===ch);if(!t)throw Error('对话不存在。');const busyT=()=>{const b=teamBusyAny(id);return b&&(b.channel===ch||b.remote&&!b.channel);};if(busyT())throw Error('这个对话正在回复，先停止。');
        const n=value.chat.filter(m=>m.channel===ch).length;if(n){const ok=await vscode.window.showWarningMessage(`删除对话「${t.title||'新对话'}」？里面的 ${n} 条记录会一起删除（不影响项目文件和已派出的任务）。`,{modal:true},'删除对话');if(ok!=='删除对话')return {cancelled:true};value=teamLoad(id);t=(value.threads||[]).find(x=>'t:'+x.id===ch);if(!t)return {ok:true,next:'group'};if(busyT())throw Error('这个对话正在回复，先停止。');}
        const gone=new Set(value.chat.filter(m=>m.channel===ch&&m.taskId).map(m=>m.taskId));for(const tid of gone){delete value.taskSeen[tid];try{await taskService(tid).dismissBlockedTask(tid);}catch{}}
        value.threads=value.threads.filter(x=>x!==t);value.chat=value.chat.filter(m=>m.channel!==ch);collabInteractions.cancelChannel(id,ch);addTeamTombstone(value,'threads',t.id);delete value.chatRoots[ch];if(value.chatPerms)delete value.chatPerms[ch];for(const k of ['chatSandbox','chatPersona','chatFileScope','chatCollabCfg','chatCfgAt','chatPermRules','chatSubagents','chatUsage','chatContextCheckpoints','chatCheckpoints'])if(value[k])delete value[k][ch];teamSave(id,value);deleteCollabNativeSession(id,ch);pinnedTargetsByKey.delete(id+'|'+ch);void bridge.collabChat?.session?.({op:'dispose',key:`collab:${id}:${ch}`,clearConfig:true}).catch(()=>{});postAll();return {ok:true,next:value.groupHidden?(value.threads.length?'t:'+value.threads[0].id:'group'):'group'};}
      case 'teamOpenChat':{await openTeamChat(input?.text||'');return {ok:true};}
      case 'teamMoreCmd':{
        const cmd=String(input?.cmd||input?.op||''),ch=String(input?.channel||'group');
        const tryExec=async(...ids)=>{for(const c of ids){try{await vscode.commands.executeCommand(c);return true;}catch{}}return false;};
        if(cmd==='manageThemes'||cmd==='themes'){await tryExec('allde.manageThemes','workbench.action.selectTheme');return {ok:true};}
        if(cmd==='manageProviders'||cmd==='providers'){await tryExec('allde.manageProviders');return {ok:true};}
        if(cmd==='manageTools'||cmd==='tools'){await tryExec('allde.manageTools');return {ok:true};}
        if(cmd==='listSubagentProfiles'){let profiles=[];try{const r=await vscode.commands.executeCommand('allde.subagentProfiles.list');if(Array.isArray(r))profiles=r;}catch{}return {profiles};}
        if(cmd==='manageSubagents'||cmd==='subagents'){await tryExec('allde.manageSubagents');return {ok:true};} /* subagent-window-20261218 */
        if(cmd==='manageCommands'||cmd==='commands'){await tryExec('allde.manageCommands','allde.commands.manage');return {ok:true};}
        if(cmd==='manageSkills'||cmd==='skills'){await tryExec('allde.manageSkills','allde.skills.manage');return {ok:true};}
        if(cmd==='managePlugins'||cmd==='plugins'){await tryExec('allde.managePlugins','allde.plugins.manage');return {ok:true};}
        if(cmd==='manageSoftware'||cmd==='software'){await tryExec('allde.manageSoftware');return {ok:true};}
        if(cmd==='openMemory'||cmd==='memory'){if(!(await tryExec('allde.openMemory','allde.memory.open','allde.rules.open')))await open('rules');return {ok:true};}
        if(cmd==='openMarket'||cmd==='market'){await tryExec('allde.openMarket','allde.market.open');return {ok:true};}
        if(cmd==='manageApprovals'){await tryExec('allde.approvals.manage');return {ok:true};}
        if(cmd==='toggleAiTitle'){const on=await toggleAiTitleSetting();postAll();return {ok:true,aiTitle:on};}
        if(cmd==='compactNow'){return await teamAction('teamSend',{channel:ch,text:'/compact'});}
        return {ok:true};
      }
      case 'teamOpenPeerSession':{
        if(input?.target)await vscode.commands.executeCommand('allde.aiBus.openSession',input.target);
        return {ok:true};
      }
      case 'teamChatRoot':{/* chat-wsroot: 只改当前这个对话的工作区；root 为空 = 恢复跟随外部 */let value=teamLoad(id);const ch=String(input?.channel||'group').slice(0,120);let root=input?.root;
        /* session-cfg-20261127: 还没有消息的对话改的是团队的外部工作区（只影响之后的新对话）；root 为空 = 外部跟随 AllDe 当前打开的文件夹 */
        if(!String(ch).startsWith('sub:')&&!teamChannelStarted(value,ch)){if(input?.pick){const pick=await vscode.window.showOpenDialog({canSelectFolders:true,canSelectFiles:false,canSelectMany:false,title:'选择新对话的工作区（不影响已有对话）',...(teamDraftRoot(id,value)?{defaultUri:vscode.Uri.file(teamDraftRoot(id,value))}:{})});if(!pick?.[0])return {root:chatRoot(id,ch,value),custom:false,draft:true};root=pick[0].fsPath;/* hark-modal-reload-20261129: 选目录弹窗期间可能有新消息写入 */value=teamLoad(id);}
          if(root){root=String(root);if(!path.isAbsolute(root)||!fs.existsSync(root)||!fs.statSync(root).isDirectory())throw Error('目录不存在：'+root);try{const l=globalThis.__tcRecentRoots||(globalThis.__tcRecentRoots=[]);const i=l.findIndex(x=>x.toLowerCase()===root.toLowerCase());if(i>=0)l.splice(i,1);l.unshift(root);l.length=Math.min(l.length,12);}catch{}}
          value.draft={...(value.draft||{}),root:root?root:''};delete value.chatRoots[ch];teamSave(id,value);postAll();return {root:chatRoot(id,ch,value),custom:!!value.draft.root,draft:true};}
        if(!input?.pick&&!root&&teamChannelStarted(value,ch))return {root:chatRoot(id,ch,value),custom:true};
        if(!String(ch).startsWith('sub:'))teamFreezeChannel(id,value,ch);
        if(input?.pick){const pick=await vscode.window.showOpenDialog({canSelectFolders:true,canSelectFiles:false,canSelectMany:false,title:'选择这个对话的工作区（只影响当前对话）',...(chatRoot(id,ch,value)?{defaultUri:vscode.Uri.file(chatRoot(id,ch,value))}:{})});if(!pick?.[0])return {root:chatRoot(id,ch,value),custom:!!value.chatRoots[ch]};root=pick[0].fsPath;value=teamLoad(id);if(!String(ch).startsWith('sub:'))teamFreezeChannel(id,value,ch);}
        if(root){root=String(root);if(!path.isAbsolute(root)||!fs.existsSync(root)||!fs.statSync(root).isDirectory())throw Error('目录不存在：'+root);value.chatRoots[ch]=root;try{const l=globalThis.__tcRecentRoots||(globalThis.__tcRecentRoots=[]);const i=l.findIndex(x=>x.toLowerCase()===root.toLowerCase());if(i>=0)l.splice(i,1);l.unshift(root);l.length=Math.min(l.length,12);}catch{}}else delete value.chatRoots[ch];teamSave(id,value);postAll();return {root:chatRoot(id,ch,value),custom:!!value.chatRoots[ch]};}
      case 'teamChatPerm':{const value=teamLoad(id),ch=String(input?.channel||'group').slice(0,120);value.chatPerms=value.chatPerms||{};const m=input?.mode;
        /* session-cfg-20261127: 新对话改团队外部权限（mode 为空 = 外部跟随 Chat）；有消息的对话只改它自己（不能再改回「跟随」） */
        if(!String(ch).startsWith('sub:')&&!teamChannelStarted(value,ch)){value.draft={...(value.draft||{}),perm:CHAT_PERM_MODES.includes(m)?m:''};delete value.chatPerms[ch];teamSave(id,value);postAll();return {mode:chatPerm(id,ch,value),custom:!!value.draft.perm,draft:true};}
        if(!CHAT_PERM_MODES.includes(m)&&teamChannelStarted(value,ch))return {mode:chatPerm(id,ch,value),custom:true};
        if(!String(ch).startsWith('sub:'))teamFreezeChannel(id,value,ch);if(CHAT_PERM_MODES.includes(m))value.chatPerms[ch]=m;else delete value.chatPerms[ch];teamSave(id,value);postAll();return {mode:chatPerm(id,ch,value),custom:!!value.chatPerms[ch]};}
      case 'teamSandbox':{/* session-cfg-20261127: 「隔离沙箱」也按对话：有消息的对话只改它自己；新对话改团队外部配置（不再改 Chat 的全局开关） */const value=teamLoad(id),ch=String(input?.channel||'group').slice(0,120);
        if(String(ch).startsWith('sub:')||teamChannelStarted(value,ch)){const tgt=teamParentCh(value,ch)||ch;teamFreezeChannel(id,value,tgt);value.chatSandbox=value.chatSandbox||{};value.chatSandbox[tgt]=!chatSandbox(id,tgt,value);teamSave(id,value);postAll();return {sandbox:chatSandbox(id,ch,value)};}
        value.draft={...(value.draft||{}),sandbox:!teamDraftSandbox(value)};teamSave(id,value);postAll();return {sandbox:teamDraftSandbox(value),draft:true};}
      case 'teamChatPersona':{/* session-cfg-20261127: 对话的人设（成员没单独指定人设时用）。新对话只改本团队的新对话默认人设（不改其它团队）；有消息的对话只改它自己 */let value=teamLoad(id),ch=String(input?.channel||'group').slice(0,120);
        if(input?.manage){await vscode.commands.executeCommand('allde.persona.manage',typeof input.id==='string'?input.id:'');return {ok:true};}
        const pid=typeof input?.id==='string'?input.id:'';const st=service.read(),lib=Array.isArray(st.personaLibrary)?st.personaLibrary:[];if(pid&&!lib.some(x=>x.id===pid))throw Error('人设不存在。');
        const tgt=teamParentCh(value,ch)||ch;
        if(teamChannelStarted(value,tgt)){teamFreezeChannel(id,value,tgt);value.chatPersona=value.chatPersona||{};value.chatPersona[tgt]=pid;teamSave(id,value);postAll();return {id:pid};}
        value.draft={...(value.draft||{}),persona:pid};if(value.chatPersona&&tgt in value.chatPersona)delete value.chatPersona[tgt];teamSave(id,value);postAll();return {id:pid,draft:true};}
      case 'teamRevealRoot':{const p=String(input?.path||'');if(!p||!fs.existsSync(p))throw Error('目录不存在：'+p);await vscode.commands.executeCommand('revealFileInOS',vscode.Uri.file(p));return {ok:true};}
      case 'teamPermScope':{let value=teamLoad(id),ch=String(input?.channel||'group').slice(0,120);const next=input?.scope==='workspace'||input?.scope==='readonly'?input.scope:'device';const tgt=teamParentCh(value,ch)||ch;
        if(teamChannelStarted(value,tgt)){teamFreezeChannel(id,value,tgt);value.chatFileScope=value.chatFileScope||{};value.chatFileScope[tgt]=next;teamSave(id,value);postAll();return {scope:next};}
        value.draft={...(value.draft||{}),fileScope:next};if(value.chatFileScope&&tgt in value.chatFileScope)delete value.chatFileScope[tgt];teamSave(id,value);postAll();return {scope:next,draft:true};}
      case 'teamLayout':{const value=teamLoad(id);if(input.nodes&&typeof input.nodes==='object'){const roster=teamMembers(id),known=new Set(roster.map(m=>m.id));for(const [k,v] of Object.entries(input.nodes)){if(!teamNodeKeyOk(k))continue;if(v===null){/* 删除节点：只删这一个节点和接在它上面的线（同一成员的其他节点不动，没有主/副之分） */teamDropNode(value,k);}else if(v&&Number.isFinite(v.x)&&Number.isFinite(v.y)){const p={x:Math.round(v.x),y:Math.round(v.y)};if(value.nodes[k]){value.nodes[k]={...value.nodes[k],...p};continue;}const mid=typeof v.memberId==='string'&&v.memberId?v.memberId:teamBaseId(k);if(teamCopyKey(k)&&!known.has(mid))throw Error('成员不存在。');{/* collab-instances: 每位成员的节点数（同时独立工作的实例）不超过它的「并行上限」 */const who=roster.find(m=>m.id===mid);if(who){const info=memberParallelInfo(who),cap=info.effective,have=teamMemberNodes(value,mid).length;if(cap!=null&&have>=cap)throw Error(info.explicit!=null&&info.explicit<=cap?`${who.name} 已有 ${have}/${cap} 个节点，达到你设的并行上限。到成员设置里调高或清空「并行上限」（清空 = 不限）后再加。`:`${who.name} 已有 ${have}/${cap} 个节点：它的模型 ${info.model} 实测只接受 ${cap} 个并发请求（${info.detectedAt||''} 被拒绝过），再加节点也只会排队。`);}}value.nodes[k]={...p,memberId:mid};}}}teamSave(id,value);postAll();return {ok:true};}
      // collab-ports: 提供节点与接口线（与蓝图共享 node-graph-core.mjs 的 mutateGraphPorts）
      case 'portProvider':
      case 'portProviderFlags':
      case 'portProviderMove':
      case 'portProviderDelete':
      case 'portFeed':
      case 'portUnfeed':
      case 'portFeedMode':
      case 'portFeedVia':
      case 'portBoardClear':{
        const value=teamLoad(id);
        const ids=new Set(teamMembers(id).map(m=>m.id));
        const res=mutateGraphPorts(value,{validMemberIds:ids,nodeExists:k=>teamNodeExists(value,k)},action,input);
        teamSave(id,value);
        return res;
      }
      case 'portBoardAdd':{
        const value=teamLoad(id),bid=String(input?.id||'').trim(),raw=String(input?.text||'').trim();
        if(!bid||!value.providers?.[bid]||value.providers[bid].type!=='board')throw Error('共享看板不存在。');
        if(!raw)throw Error('请输入要记录的内容。');
        const lines=raw.split(/\r?\n/).map(s=>s.replace(/^\s*#看板\s*/,'').trim()).filter(Boolean);
        const count=boardAppend(value,bid,'user',lines);
        if(count){pushEvent(value,{kind:'board',from:'user',to:bid,text:lines.join('；')});teamSave(id,value);postAll();}
        return {ok:true,appended:count};
      }
      case 'teamCollapse':{const value=teamLoad(id),ids=[].concat(input.ids||[]).map(String).filter(Boolean),set=new Set(value.collapsed||[]);for(const k of ids)input.collapsed?set.add(k):set.delete(k);value.collapsed=[...set].slice(0,500);teamSave(id,value);return {ok:true,collapsed:value.collapsed};}
      case 'teamGroups':{const value=teamLoad(id);value.groups=teamGroupsClean(input.groups);teamSave(id,value);return {ok:true,groups:value.groups};}
      case 'teamEdge':{/* collab-nodes: 线按节点存，任意两个不同节点都能连（包括同一成员的两个节点） */const value=teamLoad(id),ids=new Set(teamMembers(id).map(m=>m.id)),fromKey=teamResolveNode(value,input.from),toKey=teamResolveNode(value,input.to);
        if(!fromKey||!toKey||!ids.has(teamNodeMember(value,fromKey))||!ids.has(teamNodeMember(value,toKey))){if(input.type==='manage'||input.type==='peer')throw Error('连线两端必须是画布上的成员节点。');teamSave(id,value);return {ok:true};}if(fromKey===toKey)throw Error('节点不能连到自己。');value.edges=value.edges.filter(e=>!teamSamePair(e,fromKey,toKey));
        if(input.type==='manage'||input.type==='peer'){if(input.type==='manage'&&teamManageReach(value.edges,toKey,fromKey))throw Error('管理关系不能形成环。');value.edges.push(teamEdgeRecord(value,fromKey,toKey,input.type));}
        teamSave(id,value);return {ok:true};}
      case 'teamEdges':{/* 一次给一个节点连多个节点（框选 / Ctrl 多选）；同一成员的节点之间也能连 */const value=teamLoad(id),ids=new Set(teamMembers(id).map(m=>m.id)),type=input.type==='peer'?'peer':'manage',fromKey=teamResolveNode(value,input.from),list=Array.isArray(input.to)?[...new Set(input.to)].slice(0,64):[];if(!fromKey||!ids.has(teamNodeMember(value,fromKey)))throw Error('起点节点不在画布上。');const added=[],skipped=[];
        for(const raw of list){const toKey=teamResolveNode(value,raw);if(!toKey||!ids.has(teamNodeMember(value,toKey))||toKey===fromKey){skipped.push({id:raw,reason:toKey===fromKey?'节点不能连到自己':'不是画布上的成员节点'});continue;}const rest=value.edges.filter(e=>!teamSamePair(e,fromKey,toKey));if(type==='manage'&&teamManageReach(rest,toKey,fromKey)){skipped.push({id:raw,reason:'管理关系不能形成环'});continue;}rest.push(teamEdgeRecord(value,fromKey,toKey,type));value.edges=rest;added.push(raw);}
        if(added.length)teamSave(id,value);return {added,skipped};}
      case 'teamDeleteMember':{const memberId=input.employeeId;await staff.store.mutate('staff-employees',data=>{const e=data.employees.find(x=>x.id===memberId);if(!e)throw Error('成员不存在。');if(e.pairedAgentId||[...staff.bindings.values()].some(b=>b.employeeId===e.id))throw Error('先解除该成员的 MCP 连接绑定。');if(data.tasks.some(t=>t.staff?.employeeId===e.id&&!['completed','cancelled'].includes(t.status)))throw Error('该成员还有未结束的团队任务。');data.employees=data.employees.filter(x=>x.id!==e.id);});
        try{teamAvatarSet(memberId,null);}catch{}
        if(id){const value=teamLoad(id);for(const k of teamMemberNodes(value,memberId))teamDropNode(value,k);delete value.settings[memberId];value.edges=value.edges.filter(e=>e.from!==memberId&&e.to!==memberId);value.feeds=value.feeds.filter(f=>teamBaseId(f.to)!==memberId&&teamBaseId(f.from)!==memberId);for(const s of value.subagents)if(s.parentId===memberId)subCancelCleanup(id,s.id);value.subagents=value.subagents.filter(s=>s.parentId!==memberId);teamSave(id,value);}return {ok:true};}
      case 'teamMemberAvatar':{/* collab-employee: 成员头像（裁剪好的小图 data URL），按成员存，所有项目共用；null = 去掉头像 */const memberId=String(input.memberId||'');if(!teamMembers(id).some(m=>m.id===memberId&&!m.temporary))throw Error('成员不存在。');const url=input.avatar==null||input.avatar===''?null:String(input.avatar);if(url!==null&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url))throw Error('头像必须是 PNG/JPEG/WebP 图片。');if(url&&url.length>200000)throw Error('头像太大，请缩小裁剪区域后再试。');teamAvatarSet(memberId,url);postAll();return {ok:true};}
      case 'teamMemberSettings':{const value=teamLoad(id);if(!teamMembers(id).some(m=>m.id===input.memberId))throw Error('成员不存在。');const prev=value.settings[input.memberId]||{};const nextSubOpts=input.subagentOptions&&typeof input.subagentOptions==='object'?normalizeCollabSubagentOptions({...input.subagentOptions,enabled:input.allowSubagents!==undefined?input.allowSubagents===true:input.subagentOptions.enabled}):(prev.subagentOptions?normalizeCollabSubagentOptions({...prev.subagentOptions,enabled:input.allowSubagents===true}):undefined);const rawMax=nextSubOpts?nextSubOpts.maxActive:Number(input.maxSubagents);const maxSubagents=Number.isSafeInteger(rawMax)&&rawMax>=0?Math.min(64,rawMax):0;value.settings[input.memberId]={...prev,...(nextSubOpts?{subagentOptions:nextSubOpts}:{}),allowSubagents:input.allowSubagents===true,maxSubagents};teamSave(id,value);return {ok:true};}
      case 'teamSubView':{const s=teamLoad(id).subagents.find(x=>x.id===String(input.subId||''));if(!s)throw Error('子代理不存在（可能已删除）。');return {sub:{...s,history:s.history||[]}};}
      case 'teamSubSend':{/* 用户点进子代理对话直接给它发话：不经父成员，结果只留在子代理对话里 */
        const rawText=String(input.text||'').trim().slice(0,60000);
        const v=teamLoad(id),s=v.subagents.find(x=>x.id===String(input.subId||''));if(!s)throw Error('子代理不存在（可能已删除）。');
        const wsRoot=chatRoot(id,'sub:'+s.id,v);
        const savedAtt=Array.isArray(input._savedAttachments)?input._savedAttachments:collabAttStore.saveIncomingAttachments(id,input.attachments,wsRoot);
        const text=rawText||(savedAtt.length?'请查看附件并继续。':'');
        if(!text)throw Error('消息为空。');
        const parent=teamAgents(id).find(m=>m.id===s.parentId);if(!parent)throw Error('它的父成员已不存在。');
        const active=s.status==='running'||s.status==='queued';
        subCancelCleanup(id,s.id);delete s.finishedAt;
        s.history=[...(s.history||[]),{role:'user',text,...(savedAtt.length?{attachments:savedAtt}:{}),at:new Date().toISOString()}];
        if(!active)s.status='queued';teamSave(id,v);postAll();
        if(!active){const subCh='sub:'+s.id;touchCollabConvStart(id,subCh);const own=teamCancel.get(id);let cts=own;if(!cts){cts=new vscode.CancellationTokenSource();subUserCts.set(id,[...(subUserCts.get(id)||[]),cts]);}const p=subLaunch(id,parent,s.id,'dm:'+parent.id,null,cts,true);p.then(()=>{const stNow=teamLoad(id).subagents.find(x=>x.id===s.id);if(stNow?.status==='error')ensureCollabConvAct(id,subCh).hadError=true;finishCollabConvTurn(id,subCh,Boolean(cts?.token?.isCancellationRequested));},()=>{ensureCollabConvAct(id,subCh).hadError=true;finishCollabConvTurn(id,subCh,Boolean(cts?.token?.isCancellationRequested));});if(!own)p.finally(()=>{subUserCts.set(id,(subUserCts.get(id)||[]).filter(c=>c!==cts));cts.dispose();postAll();});}
        return {ok:true,queued:active};}
      case 'teamSubStop':{const own=teamCancel.get(id);for(const c of subUserCts.get(id)||[])c.cancel();if(own&&input.all)own.cancel();return {ok:true};}
      case 'teamDeleteSubagent':{const busy=teamBusy.get(id);if(busy?.subId&&(input.subId===busy.subId||input.parentId&&busy.memberId===input.parentId))throw Error('这个子代理正在回复，先点「停止」。');const value=teamLoad(id),before=value.subagents.length;const gone=value.subagents.filter(s=>input.subId?s.id===input.subId:s.parentId===input.parentId);value.subagents=value.subagents.filter(s=>!gone.includes(s));if(value.subagents.length===before)throw Error('子代理不存在。');for(const s of gone)if(s?.id){subCancelCleanup(id,s.id);addTeamTombstone(value,'subagents',String(s.id));}teamSave(id,value);return {ok:true,removed:before-value.subagents.length};}
      case 'teamSend':{
        const channel=typeof input.channel==='string'&&(input.channel.startsWith('dm:')||isGroupCh(input.channel))?input.channel:'group';
        const wsRoot=chatRoot(id,channel);
        const savedAtt=Array.isArray(input._savedAttachments)?input._savedAttachments:collabAttStore.saveIncomingAttachments(id,input.attachments,wsRoot);
        let text=String(input.text||'').trim();
        if(!text&&savedAtt.length)text='请查看附件。';
        if(!text)throw Error('消息为空。');
        if(text.length>240000)throw Error('消息太长（含附件不超过 240000 字）。');

        // Built-in & custom `/` slash commands
        if(!input._pushed&&text.startsWith('/')){
          const firstTok=text.slice(1).split(/\s+/)[0].toLowerCase();
          if(firstTok==='clear'){
            return await teamAction('teamClearChat',{channel});
          }
          if(firstTok==='commands'){await teamAction('teamMoreCmd',{cmd:'manageCommands',channel});return {ok:true,slash:'commands'};}
          if(firstTok==='skills'){await teamAction('teamMoreCmd',{cmd:'manageSkills',channel});return {ok:true,slash:'skills'};}
          if(firstTok==='memory'){await teamAction('teamMoreCmd',{cmd:'openMemory',channel});return {ok:true,slash:'memory'};}
          if(firstTok==='tools'){return {ok:true,slash:'tools'};}
          if(firstTok==='compact'){
            if(teamBusyAny(id))throw Error('当前正在回复，请先停止再执行 /compact。');
            const isDutyMember=m=>m?.model?.vendor==='oc-duty'||String(m?.model?.id||'').includes('oc-duty:');
            const allM=teamAgents(id),memList=isGroupCh(channel)?allM.filter(m=>m.onBoard):allM;
            const pickM=isGroupCh(channel)?(memList.find(m=>m.enabled&&m.kind==='api'&&!isDutyMember(m))||memList.find(m=>m.enabled&&m.kind==='api')):memList.find(m=>'dm:'+m.id===channel);
            if(!pickM){sysMsg(id,channel,'当前对话没有可压缩上下文的模型成员。');return {ok:true};}
            if(isDutyMember(pickM)){sysMsg(id,channel,'当前成员使用的是值守模型（外部持久会话，自动按增量续接对话），无需也不会触发上下文压缩。');return {ok:true,slash:'compact'};}
            const cts=teamStart(id,channel);
            (async()=>{
              try{
                setTeamBusyState(id,{memberId:pickM.id,name:pickM.name+'（正在压缩上下文）',channel});postAll();
                const summary=await teamAsk(pickM,memList,teamLoad(id),channel,cts,false,'',null,{compactOnly:true});
                sysMsg(id,channel,`上下文已压缩${summary?'：'+summary.slice(0,300):''}`);
              }catch(err){if(!cts.token.isCancellationRequested)sysMsg(id,channel,'上下文压缩失败：'+err.message);}
              finally{teamEnd(id,cts);}
            })();
            return {ok:true,slash:'compact'};
          }
          if(firstTok==='goal'){
            const parsedGoal=parseCollabGoalCommand(text);
            if(!parsedGoal?.goal){sysMsg(id,channel,'用法：/goal <目标描述> [--check <验证命令>] [--max N]');return {ok:true};}
            if(teamBusyAny(id))throw Error('当前正在回复，请先停止再启动 /goal。');
            const allM=teamAgents(id),memList=isGroupCh(channel)?allM.filter(m=>m.onBoard):allM;
            const pickM=isGroupCh(channel)?memList.find(m=>m.enabled&&m.kind==='api'):memList.find(m=>'dm:'+m.id===channel);
            if(!pickM){sysMsg(id,channel,'当前对话没有可执行 /goal 的模型成员。');return {ok:true};}
            teamPush(id,{from:'user',kind:'chat',text,channel,to:[],...(savedAtt.length?{attachments:savedAtt}:{})});
            const cts=teamStart(id,channel);
            (async()=>{
              try{
                for(let iter=1;iter<=parsedGoal.maxIterations&&!cts.token.isCancellationRequested;iter++){
                  setTeamBusyState(id,{memberId:pickM.id,name:`${pickM.name}（目标循环 ${iter}/${parsedGoal.maxIterations}）`,channel});postAll();
                  const gPrompt=`【/goal 持续达成模式 · 第 ${iter}/${parsedGoal.maxIterations} 轮】\n目标：${parsedGoal.goal}\n${parsedGoal.check?`每轮结束将自动运行验证命令：\`${parsedGoal.check}\`（退出码为 0 即达成）。`:'目标完全达成并在代码/输出中验证无误后，请在回复末尾单独写一行 GOAL_DONE。'}`;
                  const reply=await teamAsk(pickM,memList,teamLoad(id),channel,cts,true,'',null,{overridePrompt:gPrompt,attachments:iter===1?savedAtt:[]});
                  if(reply)teamPush(id,{from:pickM.id,kind:'chat',text:reply,channel,to:[]});
                  if(cts.token.isCancellationRequested)break;
                  if(parsedGoal.check){
                    const chk=await runCollabGoalCheck(parsedGoal.check,wsRoot,cts.token);
                    sysMsg(id,channel,chk.ok?`✓ 目标验证通过（\`${parsedGoal.check}\` 退出码 0，共 ${iter} 轮）。`:`✗ 第 ${iter} 轮验证未通过（退出码 ${chk.code}）：\n${chk.output.slice(0,600)}`);
                    if(chk.ok)break;
                  }else if(/\bGOAL_DONE\b/.test(reply||'')){
                    sysMsg(id,channel,`✓ 目标已在第 ${iter} 轮达成。`);break;
                  }
                }
              }catch(err){if(!cts.token.isCancellationRequested)sysMsg(id,channel,'/goal 执行中断：'+err.message);}
              finally{teamEnd(id,cts);}
            })();
            return {ok:true,slash:'goal'};
          }
          const expanded=expandCustomSlashCommand(text,wsRoot);
          if(expanded)text=expanded.expanded;
        }

        const allMembers=teamAgents(id);
        const members=isGroupCh(channel)?allMembers.filter(m=>m.onBoard):allMembers,dmTarget=isGroupCh(channel)?null:members.find(m=>'dm:'+m.id===channel);
        if(!isGroupCh(channel)&&!dmTarget)throw Error('私聊对象不存在。');
        if(channel.startsWith('t:')&&!(teamLoad(id).threads||[]).some(x=>'t:'+x.id===channel))throw Error('这个对话已被删除。');
        if(teamBusyAny(id)&&!input._pushed){
          const sMode=String(input.steerMode||'steer');
          if(sMode==='stop'){
            teamCancel.get(id)?.cancel();
            const t0=Date.now();while(teamBusyAny(id)&&Date.now()-t0<5000)await new Promise(r=>setTimeout(r,80));
          }else{
            if(sMode==='steer'&&teamBusy.get(id))yieldStateOf(id).yieldRequested=true;
            teamPush(id,{from:'user',kind:'chat',text,channel,to:[],interject:true,...(savedAtt.length?{attachments:savedAtt}:{})});
            (async()=>{const t0=Date.now();while(teamBusyAny(id)&&Date.now()-t0<15*60e3)await new Promise(r=>setTimeout(r,250));try{await teamAction('teamSend',{...input,text,_pushed:true,_savedAttachments:savedAtt});}catch(error){sysMsg(id,channel,'插话处理失败：'+error.message);}})();
            return {ok:true,queued:true,steered:sMode==='steer'};
          }
        }
        const tasks=[];for(const line of text.split(/\r?\n/)){const m=line.match(TASK_LINE);if(m){const target=teamAgentByName(members,m[1]);if(!target)throw Error('找不到成员：'+m[1]);tasks.push([target,m[2].trim(),m[3].trim()]);}}
        const body=text.replace(/^\s*#任务.*$/gm,'');let targets=dmTarget?[dmTarget.id]:teamMentions(body,members).map(m=>m.id);const mentionedByUser=!dmTarget&&targets.length>0;
        if(!input._pushed)teamPush(id,{from:'user',kind:'chat',text,channel,to:dmTarget?[]:targets,...(savedAtt.length?{attachments:savedAtt}:{})});
        if(!input._pushed&&channel.startsWith('t:')){try{const v=teamLoad(id),t=(v.threads||[]).find(x=>'t:'+x.id===channel);if(t&&!t.title){const quickTitle=body.replace(/(^|\s)@\S+/g,' ').replace(/\s+/g,' ').trim().slice(0,28)||'新对话';t.title=quickTitle;teamSave(id,v);
          if(isAiTitleEnabled()){const pickM=members.find(m=>m.enabled&&m.kind==='api'&&m.model);void generateCollabAiTitle(pickM?.model,body).then(aiT=>{if(!aiT)return;const v2=teamLoad(id),t2=(v2.threads||[]).find(x=>'t:'+x.id===channel);if(t2&&(!t2.title||t2.title===quickTitle)){t2.title=aiT;teamSave(id,v2);postAll();}}).catch(()=>{});}
        }}catch{}}
        for(const [target,title,goal] of tasks)await teamCreateTask(id,target,title,goal,'user',channel);
        if(dmTarget&&!body.trim()&&!savedAtt.length)targets=[];
        let leaders=[];if(!targets.length&&!tasks.length&&!dmTarget){const team=teamLoad(id),EF=e=>teamEndKey(e,'from'),ET=e=>teamEndKey(e,'to'),managed=new Set(team.edges.filter(e=>e.type==='manage'&&EF(e)!==ET(e)).map(ET));const talk=members.filter(m=>m.enabled&&m.kind==='api'&&teamOnCanvas(team,m.id));
          /* 受阻恢复：若本会话上一条成员发言标记了 #受阻，用户直接回复时自动交回该成员继续推进 */
          const priorCh=team.chat.filter(m=>(m.channel||'group')===channel&&m.from!=='user'&&m.from!=='system').slice(-3).reverse();
          const blockedHit=priorCh.find(m=>/^\s*#受阻\b/m.test(String(m.text||''))&&talk.some(x=>x.id===m.from));
          if(blockedHit){targets=[blockedHit.from];leaders=[blockedHit.from];}
          if(!targets.length){targets=talk.filter(m=>!managed.has(m.id)&&team.edges.some(e=>e.type==='manage'&&EF(e)===m.id&&ET(e)!==m.id)).map(m=>m.id);if(targets.length)leaders=targets.slice();}
          /* 没有上下级时，画布最上方（同高取最左）的成员当组长：只叫组长，由组长按需 @ 别人 */
          if(!targets.length){const pos=Object.fromEntries(talk.map(m=>[m.id,teamMemberPos(team,m.id)]));const lead=talk.slice().sort((a,b)=>(pos[a.id]?.y??0)-(pos[b.id]?.y??0)||(pos[a.id]?.x??0)-(pos[b.id]?.x??0))[0];if(lead){leaders=[lead.id];targets=[lead.id];}}
          if(!targets.length)sysMsg(id,channel,members.length?'画布上没有可以对话的成员（外部 MCP 成员不能直接聊天）。':'画布上还没有成员。先在左侧画布双击添加成员，或切到「成员」页新建成员。');}
        if(targets.length)teamRun(id,channel,targets,!dmTarget&&mentionedByUser,!dmTarget&&mentionedByUser?targets.slice():leaders).catch(error=>sysMsg(id,channel,'对话中断：'+error.message));return {ok:true};}
      case 'teamRules':{const value=teamLoad(id);value.rules=String(input.rules||'').slice(0,4000);teamSave(id,value);postAll();return {ok:true};}
      case 'teamStop':{
        const reqCh=typeof input?.channel==='string'?input.channel:'';
        collabInteractions.cancelChannel(id,reqCh);
        if(!reqCh||!teamBusy.get(id)?.channel||teamBusy.get(id)?.channel===reqCh)teamCancel.get(id)?.cancel();
        if(!reqCh||reqCh.startsWith('sub:'))for(const c of subUserCts.get(id)||[])c.cancel();
        const cancelChs=new Set();
        if(reqCh)cancelChs.add(reqCh);
        else{
          const bCh=teamBusy.get(id)?.channel;if(bCh)cancelChs.add(bCh);
          for(const ak of collabNativeActive){if(ak.startsWith(id+'|'))cancelChs.add(ak.slice(id.length+1));}
        }
        for(const c of cancelChs){try{await bridge.collabChat?.session?.({op:'cancel',key:`collab:${id}:${c}`});}catch{}}
        return {ok:true};
      }
      case 'teamRespondInteraction':{
        const iid=String(input?.interactionId||input?.id||'');
        if(!iid)throw Error('缺少交互 ID。');
        if(input?.source==='native'||input?.sessionResource){
          const sessionResource=String(input.sessionResource||'');
          if(!sessionResource)throw Error('缺少会话标识。');
          const ok=await vscode.commands.executeCommand('allde.chat.resolveConfirmation',{
            sessionResource,
            id:iid,
            allow:input.allow!==false,
            ...(input.alwaysAllow===true||input.decision==='allow_always'||input.decision==='allow_session'?{alwaysAllow:true}:{}),
            ...(input.answers&&typeof input.answers==='object'?{answers:input.answers}:{}),
            ...(typeof input.option==='string'?{option:input.option}:{})
          });
          if(ok&&input?.channel){
            const chStr=String(input.channel);
            collabNativePendingByKey.delete(id+'|'+chStr);
            const rec=collabConvActivity.get(collabConvMapKey(id,chStr));
            if(rec&&rec.status===COLLAB_ST_NEEDS_INPUT)rec.status=COLLAB_ST_IN_PROGRESS;
            syncCollabSurfaceStatus();
          }
          postAll();
          return {ok:Boolean(ok)};
        }
        const res=collabInteractions.respond(iid,input?.payload&&typeof input.payload==='object'?input.payload:input);
        postAll();
        return res;
      }
      case 'teamClearChat':{const value=teamLoad(id),channel=typeof input.channel==='string'?input.channel:'group';collabInteractions.cancelChannel(id,channel);try{await bridge.collabChat?.session?.({op:'cancel',key:`collab:${id}:${channel}`});}catch{}const gone=new Set(value.chat.filter(m=>(m.channel||'group')===channel&&m.taskId).map(m=>m.taskId));for(const tid of gone){try{await taskService(tid).dismissBlockedTask(tid);}catch{}}value.chat=value.chat.filter(m=>(m.channel||'group')!==channel);for(const k of ['chatRoots','chatPerms','chatSandbox','chatPersona','chatFileScope','chatCollabCfg','chatCfgAt','chatPermRules','chatSubagents','chatUsage','chatContextCheckpoints','chatCheckpoints'])if(value[k])delete value[k][channel];addTeamTombstone(value,'channels',channel);for(const t of gone)delete value.taskSeen[t];teamSave(id,value);deleteCollabNativeSession(id,channel);await bridge.collabChat?.session?.({op:'reset',key:`collab:${id}:${channel}`,recreate:true,clearConfig:true}).catch(()=>{});postAll();return {ok:true};}
      case 'teamDismissBlockedTasks':{
        const value=teamLoad(id);
        const memberId=typeof input?.memberId==='string'?input.memberId.trim():'';
        const taskId=typeof input?.taskId==='string'?input.taskId.trim():'';
        const ids=new Set();
        if(taskId)ids.add(taskId);
        if(memberId){
          for(const m of value.chat||[]){
            if(m.kind==='task'&&m.taskId&&(m.assigneeNode===memberId||m.assignee===memberId))ids.add(m.taskId);
          }
        }
        let dismissed=0;
        for(const tid of ids){
          try{
            const res=await taskService(tid).dismissBlockedTask(tid);
            if(res){dismissed++;delete value.taskSeen[tid];}
          }catch{}
        }
        if(dismissed)teamSave(id,value);
        postAll();
        return {ok:true,dismissed};
      }
    }
    throw Error('不支持此操作。');
  }
  function selectedWorkspace(){
    const workspace=service.workspace(selected.collaboration);
    if(!workspace?.root)throw Error('请先选择已登记的实际项目工作区。');
    return workspace;
  }
  async function taskMergeSource(input){
    if(input.workspaceId!==selected.collaboration)throw Error('工作区已变化，请重新选择任务。');
    const owner=taskService(input.taskId),task=owner.task(owner.read(),input.taskId);
    if(task.workspaceId!==selected.collaboration)throw Error('任务不属于当前工作区。');
    const attempt=owner.collaboration.attempt(task,input.attemptId);
    if(task.activeAttemptId!==attempt.id||!['completed','review'].includes(task.status)||attempt.state!=='completed'||owner.collaboration.hasUnknown(task)||workers.active.has(task.id)||workers.queued.has(task.id))throw Error('只能合并当前已知终态的执行；有在途或未知操作时先核对，不自动重放。');
    if(!attempt.diffRef)throw Error('此执行没有保存的提交时 Git 差异。');
    const savedDiff=await owner.collaboration.readPrivate(attempt.id,attempt.diffRef);
    const diffHash=crypto.createHash('sha256').update(JSON.stringify(savedDiff)).digest('hex');
    const proof=crypto.createHash('sha256').update(JSON.stringify({taskId:task.id,revision:task.revision,attemptId:attempt.id,diffHash})).digest('hex');
    return {kind:'task',plan:attempt.workspace,worktreeHome:owner.collaboration.worktreeHome,savedDiff,artifacts:attempt.artifacts||[],proof};
  }
  async function previewLocalMerge(input){
    if(input.workspaceId!==selected.collaboration)throw Error('工作区已变化，请重新预览。');
    const workspace=selectedWorkspace(),source=await taskMergeSource(input),preview=await inspectFileMerge(service,workspace.root,source);
    if(selected.collaboration!==workspace.id)throw Error('预览期间工作区已变化。');
    const ticket=crypto.randomUUID();if(mergeTickets.size>=10)mergeTickets.delete(mergeTickets.keys().next().value);
    mergeTickets.set(ticket,{workspaceId:workspace.id,input:{...input},preview,proof:source.proof||null,expires:Date.now()+5*60*1000});
    return {...preview,ticket};
  }
  async function confirmLocalMerge(input){
    const saved=mergeTickets.get(input.ticket);mergeTickets.delete(input.ticket);
    if(!saved||saved.expires<Date.now()||saved.workspaceId!==selected.collaboration)throw Error('预览已过期或工作区已变化；请重新预览。');
    const p=saved.preview;
    const answer=await vscode.window.showWarningMessage(fileMergeConfirmText(p),{modal:true},'确认逐文件合并');
    if(answer!=='确认逐文件合并')return {confirmed:false};
    if(selected.collaboration!==saved.workspaceId)throw Error('确认期间工作区已变化；未合并。');
    const source=await taskMergeSource(saved.input);
    if((source.proof||null)!==saved.proof)throw Error('任务或执行状态已变化；未合并，请重新预览。');
    const beforeUpdate=async()=>{
      if(selected.collaboration!==saved.workspaceId)throw Error('更新前工作区已变化；未合并。');
      const checked=await taskMergeSource(saved.input);
      if((checked.proof||null)!==saved.proof)throw Error('任务或交付状态已变化；未合并。');
    };
    return {confirmed:true,...await executeFileMerge(service,selectedWorkspace().root,source,saved.preview,{lockPaths:[service.file,staff.store.file],beforeUpdate})};
  }
  /* worktree-merge-files-20261210: 逐文件把任务工作副本合并到（可有未提交改动的）工作区；清理协作任务工作副本 */
  function fileMergeConfirmText(p){return `把任务副本「${p.source.branch}」逐文件合并到工作区？\n目标：${p.target.root}\n来源：${p.source.root}\n${p.summary}\n${p.note}\n不推送、不测试、不安装、不启动模型。外部编辑器不受锁保护。`;}
  async function mergeTaskFilesCommand(arg){
    try{
      const workspace=selectedWorkspace(),candidates=[];
      for(const tasks of [service.read().tasks,staff.store.read().tasks])for(const task of tasks){
        if(task.workspaceId!==workspace.id)continue;const attempt=task.attempts?.find(item=>item.id===task.activeAttemptId);
        if(attempt?.workspace?.mode!=='worktree'||attempt.state!=='completed'||!['completed','review'].includes(task.status))continue;
        if(!attempt.workspace.root||!fs.existsSync(attempt.workspace.root))continue;
        candidates.push({label:task.title||task.id,description:task.status+' · '+attempt.workspace.branch,detail:attempt.workspace.root,taskId:task.id,attemptId:attempt.id});
      }
      let pick=arg&&typeof arg==='object'&&arg.taskId?candidates.find(item=>item.taskId===arg.taskId&&(!arg.attemptId||item.attemptId===arg.attemptId)):undefined;
      if(!pick){if(!candidates.length){void vscode.window.showInformationMessage('当前协作工作区没有已完成、可合并的任务工作副本。');return;}pick=await vscode.window.showQuickPick(candidates,{title:'逐文件合并任务副本到工作区',placeHolder:'选择任务；工作区可以有未提交改动'});if(!pick)return;}
      const preview=await previewLocalMerge({mode:'files',kind:'task',taskId:pick.taskId,attemptId:pick.attemptId,workspaceId:workspace.id});
      if(!preview.paths.length){mergeTickets.delete(preview.ticket);void vscode.window.showInformationMessage('任务副本相对基线没有新的改动。');return;}
      const result=await confirmLocalMerge({ticket:preview.ticket});
      if(!result.confirmed)return result;
      output?.appendLine?.('[collab-merge] '+pick.detail+' -> '+workspace.root+'\n'+result.summary+'\n合并前状态：'+result.beforeRef);
      const message=result.summary+'\n合并前状态保存在 '+result.beforeRef+'。';
      if(result.conflicts.length){const choice=await vscode.window.showWarningMessage(message,'打开冲突文件');if(choice)for(const rel of result.conflicts)await vscode.window.showTextDocument(vscode.Uri.file(path.join(workspace.root,rel)),{preview:false});}
      else void vscode.window.showInformationMessage(message);
      return result;
    }catch(error){void vscode.window.showErrorMessage('逐文件合并失败：'+(error?.message||error));}
  }
  async function cleanupCollaborationWorktreesCommand(){
    try{
      const groups=[[service,service.collaboration?.worktreeHome,service.read().tasks,workers],[staff.facade,staff.facade.collaboration?.worktreeHome,staff.store.read().tasks,null]];
      const items=[],repos=new Set(),same=(a,b)=>path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();let busy=0;
      try{repos.add(selectedWorkspace().root);}catch{}
      for(const [owner,home,tasks,pool] of groups){
        if(!home||!fs.existsSync(home))continue;
        for(const name of fs.readdirSync(home)){
          const dir=path.join(home,name);let st;try{st=fs.lstatSync(dir);}catch{continue;}if(!st.isDirectory())continue;
          let task,attempt;for(const t of tasks)for(const a of t.attempts||[])if(a.workspace?.mode==='worktree'&&a.workspace.root&&same(a.workspace.root,dir)){task=t;attempt=a;}
          const current=!!task&&task.activeAttemptId===attempt.id;
          if(task&&(task.status==='running'||pool?.active?.has(task.id)||pool?.queued?.has(task.id)||current&&owner.collaboration.hasUnknown(task))){busy++;continue;}
          if(attempt?.workspace?.sourceRoot)repos.add(attempt.workspace.sourceRoot);
          items.push({label:task?.title||name,description:task?(current?task.status:'旧的执行尝试'):'没有对应的任务记录',detail:dir,picked:!task||!current||['cancelled','failed'].includes(task.status),dir,sourceRoot:attempt?.workspace?.sourceRoot,branch:attempt?.workspace?.branch,hooksPath:attempt?.workspace?.hooksPath});
        }
      }
      const prune=async notes=>{for(const repo of repos){try{await pruneWorktrees(repo,service.options.gitExecutable);}catch(error){notes.push('git worktree prune 失败（'+repo+'）：'+(error.gitMessage||error.message));}}};
      if(!items.length){const notes=[];await prune(notes);void vscode.window.showInformationMessage('没有可清理的协作任务工作副本'+(busy?`（${busy} 个正在使用，已跳过）`:'')+'；已执行 git worktree prune。'+(notes.length?'\n'+notes.join('\n'):''));return {removed:0,busy};}
      const picks=await vscode.window.showQuickPick(items,{canPickMany:true,title:'清理协作任务工作副本',placeHolder:'勾选要删除的副本；默认勾选已取消、失败、旧执行或没有任务记录的副本'+(busy?`；${busy} 个正在使用的不列出`:'')});
      if(!picks?.length)return {removed:0,busy};
      const answer=await vscode.window.showWarningMessage(`删除 ${picks.length} 个协作任务工作副本？\n副本里未提交的内容会先保存为 Git 引用 refs/allde/collab-removed/…，然后移除副本并执行 git worktree prune。\n任务分支默认保留；也可以一起删除这些 allde/ 任务分支。\n删除后这些执行不能再逐文件合并或续跑。`,{modal:true},'清理','清理并删除任务分支');
      if(!answer)return {removed:0,busy};
      const notes=[];
      for(const item of picks){try{const r=await removeTaskWorktree({dir:item.dir,sourceRoot:item.sourceRoot,branch:item.branch,hooksPath:item.hooksPath,executable:service.options.gitExecutable,deleteBranch:answer==='清理并删除任务分支'});if(r.repo)repos.add(r.repo);notes.push(item.dir+(r.notes.length?'：'+r.notes.join('；'):''));}catch(error){notes.push(item.dir+' 清理失败：'+(error.gitMessage||error.message));}}
      await prune(notes);
      output?.appendLine?.('[collab-cleanup]\n'+notes.join('\n'));
      void vscode.window.showInformationMessage(`已清理 ${picks.length} 个协作任务工作副本并执行 git worktree prune；详情见输出面板。`);
      return {removed:picks.length,busy,notes};
    }catch(error){void vscode.window.showErrorMessage('清理协作任务工作副本失败：'+(error?.message||error));}
  }
  /* rules-ws-v2: 人设在各自入口切换（Chat 标题行 / Bridge 页 / 协作成员），这里提供状态读取、选择菜单和人设库页面 */
  function personaState(){const st=service.read(),lib=Array.isArray(st.personaLibrary)?st.personaLibrary:[],sel=st.personaSelection||{},tunnel=service.mcpTunnel(),out={library:lib.map(x=>({id:x.id,name:x.name})),version:st.personaSelectionVersion||0,tunnel,tunnelName:MCP_TUNNEL_NAMES[tunnel]||tunnel};const tun=sel.mcpTunnels&&typeof sel.mcpTunnels==='object'?sel.mcpTunnels:Object.fromEntries(MCP_TUNNELS.map(t=>[t,sel.mcp||'']));for(const k of ['chat','mcp','collab']){const id=k==='mcp'?tun[tunnel]:sel[k];const hit=id&&id!=='__none__'?lib.find(x=>x.id===id):null;out[k]={id:hit?.id||'',name:hit?.name||'无'};}return out;}
  async function showPersonaManager(personaId){await open('rules');const panel=panels.get('rules');try{panel?.webview.postMessage({type:'showPersona',id:personaId||''});}catch{}}
  async function pickPersona(surface){const key=['chat','mcp','collab'].includes(surface)?surface:'chat';const state=personaState(),cur=state[key].id;const MANAGE='__manage';
    const items=[{label:(cur===''?'$(check) ':'')+'无（不加人设）',description:'不注入额外人设提示词',id:''},...state.library.map(x=>({label:(cur===x.id?'$(check) ':'')+x.name,id:x.id})),{label:'',kind:vscode.QuickPickItemKind.Separator},{label:'$(edit) 管理人设…',id:MANAGE}];
    const title={chat:'Chat 对话的人设',mcp:'外部 MCP（'+state.tunnelName+' 隧道）的人设：每个隧道各存一份',collab:'协作员工的默认人设'}[key];
    const pick=await vscode.window.showQuickPick(items,{title,placeHolder:'选择人设，立即生效'});if(!pick)return personaState();
    if(pick.id===MANAGE){await showPersonaManager(cur);return personaState();}
    if(pick.id!==cur){await service.setSurfacePersona(key,pick.id,state.version,key==='mcp'?state.tunnel:undefined);postAll();}
    return personaState();}
  /* rules-ws-v4: 规则中心的工作区 = 添加过（打开过）的工作区记录 */
  async function syncRecentWorkspaces(){try{const r=await vscode.commands.executeCommand('_workbench.getRecentlyOpened');const roots=[];for(const w of r?.workspaces||[]){const u=w?.folderUri;if(u&&u.scheme==='file')roots.push(u.fsPath);}for(const f of vscode.workspace.workspaceFolders||[])if(f.uri.scheme==='file')roots.push(f.uri.fsPath);const known=new Set(Object.values(service.read().workspaces||{}).map(w=>{try{return path.resolve(w.root).toLowerCase();}catch{return '';}}));for(const root of roots){const k=path.resolve(root).toLowerCase();if(!known.has(k)&&!teamIsHome(root)&&fs.existsSync(root)){await service.registerWorkspace(root);known.add(k);}}rulesRecentRoots=new Set(roots.map(x=>path.resolve(x).toLowerCase()));post('rules');}catch(error){output?.appendLine?.('[rules] recent workspaces: '+(error?.message||error));}}
  function openStandaloneCollab(spec={}){
    const tid=typeof spec.teamId==='string'&&spec.teamId?spec.teamId:selected.collaboration;
    const ch=String(spec.channel||'group');
    const key=`${tid}::${ch}`;
    const existing=standaloneCollabPanels.get(key);
    if(existing&&existing.panel){existing.panel.reveal();postStandaloneCollab(existing);syncCollabSurfaceStatus();return {ok:true,reused:true};}
    const title=resolveCollabConvTitle(tid,ch,spec.title||'');
    const viewType='allde.collaboration.conv.'+crypto.randomBytes(6).toString('hex');
    const directory=vscode.Uri.joinPath(context.extensionUri,'media','task-workbench');
    const codicons=richCodiconDir();
    const colOpt=Number.isInteger(spec.viewColumn)?spec.viewColumn:vscode.ViewColumn.Active;
    const panel=vscode.window.createWebviewPanel(viewType,title,spec.preserveFocus?{viewColumn:colOpt,preserveFocus:true}:colOpt,{enableScripts:true,retainContextWhenHidden:true,localResourceRoots:[directory,context.globalStorageUri,...(codicons?[codicons]:[]),pdfjsDir(context),...richLocalRoots(context)]});
    panel.iconPath=new vscode.ThemeIcon('comment-discussion');
    const entry={key,viewType,panel,teamId:tid,channel:ch,title};
    standaloneCollabPanels.set(key,entry);
    collabPanelViews.set(viewType,{teamId:tid,page:'chat',channel:ch,visible:true,focused:Boolean(vscode.window?.state?.focused)});
    panel.onDidChangeViewState(e=>{
      const vis=!!e.webviewPanel.visible;
      const prev=collabPanelViews.get(viewType)||{teamId:tid,page:'chat',channel:ch};
      collabPanelViews.set(viewType,{...prev,visible:vis});
      try{e.webviewPanel.webview.postMessage({type:'panelVisibility',visible:vis});}catch{}
      if(vis&&entry.dirty)postStandaloneCollab(entry,true);
      syncCollabSurfaceStatus();
    });
    panel.onDidDispose(()=>{
      collabPanelViews.delete(viewType);
      void bridge.collabChat?.layout?.({panelKey:viewType}).catch(()=>{});
      if(standaloneCollabPanels.get(key)===entry)standaloneCollabPanels.delete(key);
      if(ch.startsWith('sub:'))subScheduleCleanup(tid,ch.slice(4),SUB_CLEANUP_DELAY_MS);
      syncCollabSurfaceStatus();
    });
    mountPagePanel(panel,'collaboration',{standalone:{teamId:tid,channel:ch,title},teamIdOverride:tid,standaloneEntry:entry,viewType});
    syncCollabSurfaceStatus();
    return {ok:true,reused:false};
  }
  async function open(page,opts={}){
    if(page==='rules')void syncRecentWorkspaces();
    const screen=screens[page];if(!screen)return;const existing=panels.get(page);if(existing){existing.reveal(opts.viewColumn,opts.preserveFocus===true);if(page==='collaboration'&&opts.initialView){try{existing.webview.postMessage({type:'restoreView',page:opts.initialView.page,channel:opts.initialView.channel});}catch{}}post(page);if(page==='collaboration')syncCollabSurfaceStatus();return;}
    const directory=vscode.Uri.joinPath(context.extensionUri,'media','task-workbench');
    const codicons=page==='collaboration'?richCodiconDir():null;
    const showCol=Number.isInteger(opts.viewColumn)?{viewColumn:opts.viewColumn,preserveFocus:opts.preserveFocus===true}:opts.preserveFocus?{viewColumn:vscode.ViewColumn.Active,preserveFocus:true}:vscode.ViewColumn.Active;
    const panel=vscode.window.createWebviewPanel(screen.viewType,screen.title,showCol,{enableScripts:true,retainContextWhenHidden:true,localResourceRoots:page==='collaboration'?[directory,context.globalStorageUri,...(codicons?[codicons]:[]),pdfjsDir(context),...richLocalRoots(context)]:[directory,context.globalStorageUri]});
    if(page==='collaboration')panel.iconPath=new vscode.ThemeIcon('organization');
    panels.set(page,panel);
    if(page==='collaboration'){
      if(opts.initialView){
        collabPanelViews.set('allde.collaboration',{teamId:opts.initialView.teamId||selected.collaboration,page:opts.initialView.page||'canvas',channel:opts.initialView.channel||'group',visible:true,focused:!opts.preserveFocus});
      }
      panel.onDidChangeViewState(e=>{
        const vis=!!e.webviewPanel.visible;
        const prev=collabPanelViews.get('allde.collaboration')||{teamId:selected.collaboration,page:'canvas',channel:'group'};
        collabPanelViews.set('allde.collaboration',{...prev,visible:vis});
        try{e.webviewPanel.webview.postMessage({type:'panelVisibility',visible:vis});}catch{}
        if(vis&&dirtyPages.has('collaboration'))post('collaboration',true);
        syncCollabSurfaceStatus();
      });
    }else{
      panel.onDidChangeViewState(e=>{
        if(e.webviewPanel.visible&&dirtyPages.has(page))post(page,true);
      });
    }
    panel.onDidDispose(()=>{
      if(page==='collaboration'){
        collabPanelViews.delete('allde.collaboration');
        void bridge.collabChat?.layout?.({panelKey:'allde.collaboration'}).catch(()=>{});
      }
      if(panels.get(page)===panel)panels.delete(page);
      if(page==='collaboration')syncCollabSurfaceStatus();
    });
    mountPagePanel(panel,page,{viewType:screen.viewType,...(opts.initialView?{initialView:opts.initialView}:{})});
    if(page==='collaboration')syncCollabSurfaceStatus();
  }
  function mountPagePanel(panel,page,opts={}){
    const screen=screens[page];
    const directory=vscode.Uri.joinPath(context.extensionUri,'media','task-workbench');
    const teamIdOverride=typeof opts.teamIdOverride==='string'&&opts.teamIdOverride?opts.teamIdOverride:null;
    const standaloneEntry=opts.standaloneEntry||null;
    const readAsset=name=>fs.readFileSync(path.join(directory.fsPath,name),'utf8');
    const safeBootJson=v=>JSON.stringify(v).replace(/[<>&\u2028\u2029]/g,ch=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026','\u2028':'\\u2028','\u2029':'\\u2029'})[ch]);
    let html=readAsset(screen.html);const nonce=crypto.randomBytes(18).toString('base64');
    const autoCss=readAsset('automation.css').replace('@import url("./controls.css");',()=>readAsset('controls.css'));
    const script=panel.webview.asWebviewUri(vscode.Uri.joinPath(directory,screen.script)),alldeSelect=panel.webview.asWebviewUri(vscode.Uri.joinPath(directory,'allde-select.js')),stPresetEditor=panel.webview.asWebviewUri(vscode.Uri.joinPath(directory,'st-preset-editor.js'));
    const rc=richCsp(panel.webview);const csp=page==='collaboration'?`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${rc.img}; ${rc.media}; style-src ${panel.webview.cspSource} 'nonce-${nonce}'; font-src ${panel.webview.cspSource}; script-src 'nonce-${nonce}' ${rc.script}; ${rc.worker}; ${rc.frame}; ${rc.connect}; object-src 'none'; base-uri 'none'">`:`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${panel.webview.cspSource} data: blob:; style-src ${panel.webview.cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'none'; object-src 'none'; base-uri 'none'">`;
    /* 样式表与首帧数据全部同步随 HTML 直出：无网络往返等待，仅锁住初始过渡动画 2 帧后自动解锁 */
    const bootPayload=page==='collaboration'
      ?{panelKey:opts.viewType||(standaloneEntry?.viewType||'allde.collaboration'),state:snapshot('collaboration',teamIdOverride,standaloneEntry?.channel),canvas:standaloneEntry?scopedCanvasSnapshot(standaloneEntry.teamId,standaloneEntry.channel,false):canvasSnapshot(false),...(opts.standalone?{standalone:opts.standalone}:{}),...(opts.initialView?{initialView:opts.initialView}:{})}
      :{state:snapshot(page)};
    const bootStyle=`<style nonce="${nonce}">html,body{background:var(--vscode-editor-background);color:var(--vscode-foreground)}html.oc-notrans *,html.oc-notrans *::before,html.oc-notrans *::after{transition:none!important;animation:none!important}</style><script nonce="${nonce}">window.__ALLDE_BOOT__=${safeBootJson(bootPayload)};</script>`;
    const inlineAutoCss=`<style nonce="${nonce}">${autoCss}</style>`+(page==='collaboration'?`<style id="oc-native-css" nonce="${nonce}">${readAsset('collaboration-native.css')}</style>`:'');
    html=html.replace('<html','<html class="oc-notrans"').replace('<link rel="stylesheet" href="automation.css">',()=>inlineAutoCss).replace('</body>',`<script nonce="${nonce}">(()=>{const clear=()=>document.documentElement.classList.remove('oc-notrans');addEventListener('DOMContentLoaded',()=>requestAnimationFrame(()=>requestAnimationFrame(clear)));setTimeout(clear,350);})();</script></body>`);
    if(page==='collaboration'){
      const unifiedCanvasScript=panel.webview.asWebviewUri(vscode.Uri.joinPath(directory,'unified-canvas.js'));
      html=html
        .replace('<link rel="stylesheet" href="unified-canvas.css">',()=>`<style id="oc-unified-canvas-css" nonce="${nonce}">${readAsset('unified-canvas.css')}</style>`)
        .replace('<link rel="stylesheet" href="rich-content.css">',()=>`<style nonce="${nonce}">${readAsset('rich-content.css')}</style>`)
        .replace('src="unified-canvas.js"',()=>`nonce="${nonce}" src="${unifiedCanvasScript}"`)
        .replace('<body class="tc-body">','<body class="tc-body oc-rd">');
      html=richInjectAssets(html,panel.webview,directory,nonce);
    }
    panel.webview.html=html.replace('<head>',()=>'<head>'+csp+bootStyle+(page==='collaboration'?richCodiconFace(panel.webview,nonce):'')).replace('src="allde-select.js"',()=>'nonce="'+nonce+'" src="'+alldeSelect+'"').replace('src="st-preset-editor.js"',()=>'nonce="'+nonce+'" src="'+stPresetEditor+'"').replace('src="'+screen.script+'"',()=>'nonce="'+nonce+'" src="'+script+'"');
    const postSelf=()=>standaloneEntry?postStandaloneCollab(standaloneEntry):post(page);
    panel.webview.onDidReceiveMessage(async message=>{
      if(message?.type==="allde.notice"){
        const text=typeof message.text==="string"?message.text.trim().slice(0,3000):"";
        if(text)void (message.error?vscode.window.showErrorMessage(text):vscode.window.showInformationMessage(text));
        return;
      }
      if(message?.type==='viewState'&&page==='collaboration'){
        const vt=opts.viewType||(standaloneEntry?.viewType||'allde.collaboration');
        const vTeam=String(teamIdOverride||message.teamId||selected.collaboration||'global');
        const vPage=String(message.page||'canvas');
        const vCh=String(message.channel||standaloneEntry?.channel||'group');
        const vVis=Boolean(message.visible&&panel.visible);
        const vFoc=Boolean(vVis&&(message.focused||vscode.window?.state?.focused));
        collabPanelViews.set(vt,{teamId:vTeam,page:vPage,channel:vCh,visible:vVis,focused:vFoc});
        if(vFoc&&vPage==='chat'&&vCh){
          const rec=collabConvActivity.get(collabConvMapKey(vTeam,vCh));
          if(rec&&(rec.status===COLLAB_ST_COMPLETED||rec.status===COLLAB_ST_FAILED)){
            const st=effectiveCollabConvState(vTeam,vCh);
            if(rec.seenReqId!==st.lastRequestId){rec.seenReqId=st.lastRequestId;schedulePostAll(20);}
          }
        }
        syncCollabSurfaceStatus();
        return;
      }
      if(!message||typeof message!=='object')return;
      try{
        if(message.type==='ready'){postSelf();if(page==='collaboration')void workers.refreshCatalog().then(()=>post('collaboration'),()=>{});return;}
        if(message.type==='canvas'&&page==='collaboration'&&typeof message.id==='string'){let value,error;try{value=await canvasAction(String(message.action||''),message.input&&typeof message.input==='object'?message.input:{},panel,standaloneEntry);}catch(e){error=String(e?.message||e);}try{panel.webview.postMessage({type:'canvasResult',id:message.id,value,error});}catch{}return;}
        if(message.type!=='action'||typeof message.action!=='string'||typeof message.id!=='string')return;
        if(!sharedActions.has(message.action)&&!pageActions[page].has(message.action))throw Error('此页面不支持该操作。');
        const input=message.input&&typeof message.input==='object'?message.input:{};let value;
        if(page==='collaboration'&&!['refresh','selectWorkspace','pickModelShared','modelConfigShared','teamOpenStandaloneChat'].includes(message.action))service.requireCollaboration();
        if(message.action==='selectWorkspace'){if(page==='collaboration'&&!teamIdOverride)teamSelect(input.workspaceId);else if(page!=='collaboration'){service.workspace(input.workspaceId);selected[page]=input.workspaceId;}}
        else if(message.action==='refresh'){if(page==='collaboration')await workers.refreshCatalog();}
        else{
          /* Workspace trust check removed - all workspaces trusted by default */
          switch(message.action){
            case 'teamOpenStandaloneChat':{value=openStandaloneCollab({teamId:teamIdOverride||input.teamId||selected.collaboration,channel:input.channel,title:input.title});break;}
            case 'teamCreate':{let name=typeof input.name==='string'?input.name.trim():'';if(!name)name=(await vscode.window.showInputBox({title:'新建团队',prompt:'团队名称',value:'新团队',validateInput:v=>String(v||'').trim()?null:'名称不能为空'}))?.trim()||'';if(!name)break;
              let root=typeof input.root==='string'?input.root:'';if(input.pick){const pick=await vscode.window.showOpenDialog({canSelectFolders:true,canSelectFiles:false,canSelectMany:false,title:`「${name}」的工作区（可以取消，之后再设）`,openLabel:'选这个文件夹'});root=pick?.[0]?.fsPath||'';}
              const home=path.join(homesDir,crypto.randomUUID().replace(/-/g,'').slice(0,12));fs.mkdirSync(home,{recursive:true});const entry=await service.registerWorkspace(home,name);
              teamsRegUpdate(r=>{r.list=r.list.filter(t=>t.id!==entry.id);r.list.push({id:entry.id,name:name.slice(0,60),root,createdAt:new Date().toISOString()});r.current=entry.id;});selected[page]=entry.id;value={teamId:entry.id};break;}
            case 'teamRename':{const tid=typeof input.teamId==='string'&&input.teamId?input.teamId:selected[page];const cur=teamsList().find(t=>t.id===tid);if(!cur)throw Error('团队不存在。');let name=typeof input.name==='string'?input.name.trim():'';if(!name)name=(await vscode.window.showInputBox({title:'团队名称',value:cur.name,validateInput:v=>String(v||'').trim()?null:'名称不能为空'}))?.trim()||'';if(!name)break;teamsRegUpdate(r=>{const t=r.list.find(x=>x.id===tid);if(t)t.name=name.slice(0,60);});break;}
            case 'teamSetRoot':{const tid=typeof input.teamId==='string'&&input.teamId?input.teamId:selected[page];const cur=teamsList().find(t=>t.id===tid);if(!cur)throw Error('团队不存在。');let root;if(typeof input.root==='string')root=input.root;else{const pick=await vscode.window.showOpenDialog({canSelectFolders:true,canSelectFiles:false,canSelectMany:false,title:`「${cur.name}」的工作区`,openLabel:'选这个文件夹',...(cur.root&&fs.existsSync(cur.root)?{defaultUri:vscode.Uri.file(cur.root)}:{})});if(!pick?.[0])break;root=pick[0].fsPath;}teamsRegUpdate(r=>{const t=r.list.find(x=>x.id===tid);if(t)t.root=root;});break;}
            case 'teamRemove':{const tid=typeof input.teamId==='string'&&input.teamId?input.teamId:selected[page];const list=teamsList();const cur=list.find(t=>t.id===tid);if(!cur)break;if(teamBusyAny(tid))throw Error('这个团队正在回复，先停止。');
              const ok=await vscode.window.showWarningMessage(`删除团队「${cur.name}」？这个团队的对话和画布会一起删掉；成员本身、工作区里的文件都不受影响。`,{modal:true},'删除团队');if(ok!=='删除团队')break;
              /* hark-r4-20261129: 安全顺序——弹窗后重查忙碌并占住运行租约（别的窗口这期间不能开跑）→ 把数据移进回收站 → 改团队清单；
                 清单写失败就把数据移回来，绝不出现「清单里还有团队、数据却没了」；最后释放租约、清掉本窗口的运行状态。 */
              if(teamBusyAny(tid))throw Error('这个团队正在回复，先停止。');
              teamLeaseTake(tid,'');let reg;
              try{
                const f=teamFile(tid);let moved=null;
                if(fs.existsSync(f)){const bin=path.join(teamDir,'deleted');fs.mkdirSync(bin,{recursive:true});moved=path.join(bin,path.basename(f,'.json')+'-'+Date.now()+'.json');withFileLockSync(f,()=>fs.renameSync(f,moved),{timeoutMs:3000});}
                try{reg=teamsRegUpdate(r=>{r.list=r.list.filter(t=>t.id!==tid);if(r.current===tid)r.current=r.list[0]?.id||'';});}
                catch(error){if(moved){try{if(!fs.existsSync(f))fs.renameSync(moved,f);}catch(e2){output.appendLine('[team] delete rollback '+e2.message);}}throw error;}
                teamCancel.delete(tid);subRt.delete(tid);teamBusy.delete(tid);
                try{fs.rmSync(f+'.lock',{recursive:true,force:true});}catch{}
                try{const ws=service.read().workspaces?.[tid];if(ws?.root&&teamIsHome(ws.root)&&fs.existsSync(ws.root)&&!fs.readdirSync(ws.root).length)fs.rmdirSync(ws.root);}catch{}
              }finally{teamLeaseDrop(tid);}
              if(selected[page]===tid)selected[page]=reg.current||'';break;}
            case 'addWorkspace':{const choice=await vscode.window.showOpenDialog({canSelectFolders:true,canSelectFiles:false,canSelectMany:false,title:'指定工作区（不会更改文件访问权限）'});if(choice?.[0]){const entry=await service.registerWorkspace(choice[0].fsPath);selected[page]=entry.id;}break;}
            case 'savePreset':value=await service.savePreset(input);break;
            case 'saveLibraryRule':{const current=input.id?service.read().ruleLibrary.find(rule=>rule.id===input.id):service.read().ruleLibrary.find(rule=>rule.name===input.name?.trim());if(current){const uses=service.libraryUsage(current.id);const answer=await vscode.window.showWarningMessage(`保存库规则会同步影响 ${uses.length} 个引用规则组。是否继续？`,{modal:true},'保存库规则');if(answer!=='保存库规则')break;}value=await service.saveLibraryRule(input);break;}
            // persona-step03: 人设库
            case 'savePersonaPreset':{if(!input?.autoSave){const current=input.id?(service.read().personaLibrary||[]).find(item=>item.id===input.id):(service.read().personaLibrary||[]).find(item=>item.name===input.name?.trim());if(current){const uses=service.personaUsage(current.id);if(uses.length){const answer=await vscode.window.showWarningMessage(`更新人设预设会同步影响正在用它的入口（${uses.map(u=>u.name).join('、')}）。是否继续？`,{modal:true},'更新人设预设');if(answer!=='更新人设预设')break;}}}value=await service.savePersonaPreset(input);break;}
            case 'deletePersonaPreset':{const answer=await vscode.window.showWarningMessage('从人设库移除？正在用它的入口会改回 AllDe 自带人设。',{modal:true},'移除人设预设');if(answer==='移除人设预设')await service.deletePersonaPreset(input.id,input.expected_version);break;}
            case 'importPersonaFile':{const picked=await vscode.window.showOpenDialog({canSelectFiles:true,canSelectFolders:false,canSelectMany:false,title:'导入文件为人设（支持 SillyTavern 预设/角色卡/Markdown/文本）',filters:{'预设与文本':['json','md','txt','png'],'所有文件':['*']}});if(!picked?.[0])break;const buf=fs.readFileSync(picked[0].fsPath);value=await service.importFileAsPersona(path.basename(picked[0].fsPath),buf,{name:input?.name});break;}
            case 'importRulesFile':{const picked=await vscode.window.showOpenDialog({canSelectFiles:true,canSelectFolders:false,canSelectMany:false,title:'导入文件为规则组（支持 SillyTavern 预设/规则 JSON/Markdown/文本）',filters:{'预设与规则':['json','md','txt','png'],'所有文件':['*']}});if(!picked?.[0])break;const buf=fs.readFileSync(picked[0].fsPath);value=await service.importFileAsRulePreset(path.basename(picked[0].fsPath),buf,{name:input?.name});break;}
            case 'updatePersonaStConfig':{value=await service.updatePersonaStConfig(input.id,input.patch,input.expected_version);break;}
            case 'getPersonaStPreset':{value=service.getPersonaStPreset(input.id);break;}
            case 'savePersonaStPreset':{if(!input?.autoSave){const current=input.id?(service.read().personaLibrary||[]).find(item=>item.id===input.id):(service.read().personaLibrary||[]).find(item=>item.name===input.name?.trim());if(current){const uses=service.personaUsage(current.id);if(uses.length){const answer=await vscode.window.showWarningMessage(`更新人设预设会同步影响正在用它的入口（${uses.map(u=>u.name).join('、')}）。是否继续？`,{modal:true},'更新人设预设');if(answer!=='更新人设预设')break;}}}value=await service.savePersonaStPreset(input);break;}
            case 'exportPersonaStPreset':{const detail=service.getPersonaStPreset(input.id);if(!detail?.rawJson)throw Error('当前人设没有可导出的 SillyTavern 预设数据。');const safeName=String(detail.name||'preset').replace(/[<>:"/\\|?*]+/g,'_').trim()||'preset';const uri=await vscode.window.showSaveDialog({defaultUri:vscode.Uri.file(path.join(os.homedir(),safeName+'.json')),filters:{'SillyTavern 预设 JSON':['json']}});if(uri){const out=structuredClone(detail.rawJson);const ov=detail.stConfig?.promptOverrides;if(ov&&typeof ov==='object'&&Array.isArray(out.prompt_order)){for(const grp of out.prompt_order){if(!Array.isArray(grp?.order))continue;for(const ent of grp.order){if(ov[ent.identifier]!==undefined)ent.enabled=Boolean(ov[ent.identifier]);}}}fs.writeFileSync(uri.fsPath,JSON.stringify(out,null,2)+'\n','utf8');value={path:uri.fsPath};}break;}
            case 'deleteLibraryRule':{const answer=await vscode.window.showWarningMessage('移除库预设？已有引用将保留当前正文并变成独立规则，不删除组内内容。',{modal:true},'移除库预设');if(answer==='移除库预设')await service.deleteLibraryRule(input.libraryId,input.expected_version);break;}

            case 'deletePreset':{const answer=await vscode.window.showWarningMessage('删除未被引用的规则组？',{modal:true},'删除');if(answer==='删除')await service.deletePreset(input.presetId,input.expected_version);break;}
            case 'selectChat':await service.selectChat(input.presetId,input.expected_version);break;
            case 'selectGlobal':await service.selectGlobal(input.presetId,input.expected_version);break;
            case 'bindWorkspace':await service.bindWorkspace(typeof input.workspaceId==='string'&&input.workspaceId?input.workspaceId:selected[page],input.mode,input.presetId,input.expected_version);break;
            // rules-ws-v2: 清空某个工作区的规则（解除叠加并删掉它专用的规则组）
            case 'clearWorkspaceRules':{const st=service.read(),wid=String(input.workspaceId||''),ws=service.workspace(wid),b=st.bindings[wid];if(b?.mode!=='preset')break;const answer=await vscode.window.showWarningMessage(`清空「${ws.name}」的工作区规则？之后这个工作区只用通用规则。`,{modal:true},'清空');if(answer!=='清空')break;const pid=b.presetId;await service.bindWorkspace(wid,'global',st.globalPresetId,b.version||0);const st2=service.read();const g=st2.presets.find(x=>x.id===pid);if(g&&pid!==st2.globalPresetId&&!Object.values(st2.bindings).some(x=>x.mode==='preset'&&x.presetId===pid))await service.deletePreset(pid,g.version);break;}
            case 'setSurfacePersona':value=await service.setSurfacePersona(input.surface,input.personaId,input.expected_version);break;
            case 'previewRules':value=service.previewEffective(selected[page],input);break;
            case 'setNativeTaskReviewRequired':value=await service.setNativeTaskReviewRequired(input.required,input.expected_version);break;
            case 'teamChatSlot':case 'teamPinTargets':case 'teamOpenPeerSession':case 'teamMoreCmd':case 'teamLayout':case 'teamEdge':case 'teamEdges':case 'teamDeleteMember':case 'teamOpenChat':case 'teamChatRoot':case 'teamChatPerm':case 'teamChatPersona':case 'teamSandbox':case 'teamRevealRoot':case 'teamPermScope':case 'teamSend':case 'teamStop':case 'teamRespondInteraction':case 'teamSubView':case 'teamSubSend':case 'teamSubStop':case 'teamClearChat':case 'teamDismissBlockedTasks':case 'teamThreadNew':case 'teamThreadRename':case 'teamThreadDelete':case 'teamMemberSettings':case 'teamMemberAvatar':case 'teamDeleteSubagent':case 'teamRules':case 'portProvider':case 'portProviderMove':case 'portProviderDelete':case 'portFeed':case 'portUnfeed':case 'portFeedMode':case 'portBoardClear':case 'portBoardAdd':case 'teamGroups':case 'teamCollapse':case 'portProviderFlags':case 'portFeedVia':value=await teamAction(message.action,input,teamIdOverride);break;
            /* model-picker-unify-20261218: 协作页的模型选择改用工作台共享模型选择器（与 Chat 输入框同一个组件） */
            case 'pickModelShared':value=(await vscode.commands.executeCommand('allde.chat.pickModel',{
              webviewAnchor:input.webviewAnchor,current:input.current&&typeof input.current==='object'?input.current:undefined,
              title:typeof input.title==='string'?input.title.slice(0,80):'',multi:input.multi===true,
              extras:Array.isArray(input.extras)?input.extras:undefined,extraSelected:typeof input.extraSelected==='string'?input.extraSelected:undefined,
              toolItems:Array.isArray(input.toolItems)?input.toolItems:undefined
            }))??null;break;
            case 'modelConfigShared':{
              const m=input.model&&typeof input.model==='object'?input.model:null;
              if(!m||typeof m.vendor!=='string'||typeof m.id!=='string'){value={visible:false,label:'',summary:'',ariaLabel:'',config:{}};break;}
              try{if(!globalThis.__ocModelSchemas?.has(m.id))await vscode.lm.selectChatModels({vendor:m.vendor}).catch(()=>[]);}catch{}
              value=(await vscode.commands.executeCommand('allde.chat.modelConfig',{
                action:input.mode==='pick'?'pick':'inspect',
                model:m,
                config:input.config&&typeof input.config==='object'&&!Array.isArray(input.config)?input.config:{},
                webviewAnchor:input.webviewAnchor
              }))??{visible:false,label:'',summary:'',ariaLabel:'',config:{}};
              break;}
            case 'saveEmployee':value=await staff.saveEmployee(input);break;
            case 'teamMemberMemory':{
              const mid=String(input?.memberId||'').trim();
              if(!mid)throw Error('缺少成员 ID。');
              if(input?.op==='clear'){value=clearMemberMemory(teamDir,{id:mid});}
              else{value=readMemberMemory(teamDir,{id:mid});}
              break;
            }
            case 'refreshCatalog':value=await workers.refreshCatalog();break;
            case 'resumeNative':value=await workers.authorize([input.taskId],true);break;
            case 'previewLocalMerge':value=await previewLocalMerge(input);break;
            case 'confirmLocalMerge':value=await confirmLocalMerge(input);break;
            case 'mergeTaskFiles':value=await mergeTaskFilesCommand(input);break;
            case 'cleanupWorktrees':value=await cleanupCollaborationWorktreesCommand();break;
            case 'openTaskDiff':{const diff=await taskService(input.taskId).collaboration.getDiff(input.taskId,input.attemptId);const document=await vscode.workspace.openTextDocument({content:diff.text+'\n\n# 未跟踪文件（正文需另读）\n'+diff.untracked.join('\n'),language:'diff'});await vscode.window.showTextDocument(document);break;}
            case 'saveRole':value=await service.saveRole(input);break;
            case 'startNative':value=await workers.authorize([input.taskId]);break;
            case 'confirmTask':await taskService(input.taskId).confirmTask(input.taskId,input.expected_revision);break;
            case 'cancelTask':await taskService(input.taskId).cancelTask(input.taskId,input.expected_revision);break;
            case 'exportRules':{const dest=await vscode.window.showSaveDialog({saveLabel:'导出规则组与工作区绑定',filters:{JSON:['json']}});if(dest){const state=service.read();await vscode.workspace.fs.writeFile(dest,Buffer.from(JSON.stringify({format:state.format,schemaVersion:state.schemaVersion,globalPresetId:state.globalPresetId,presets:state.presets,ruleLibrary:state.ruleLibrary,ruleLibraryVersion:state.ruleLibraryVersion,bindings:state.bindings,workspaces:state.workspaces},null,2),'utf8'));}break;}
            default:throw Error('不支持此操作。');
          }
        }
        safePost(panel,{type:'result',id:message.id,value});post(page);
      }catch(error){safePost(panel,{type:'result',id:message.id,error:error.message});postSelf();}
    },null,context.subscriptions);
  }
    const memoryScopeStatus=vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left,6);memoryScopeStatus.name='MCP 权限与记忆模式';memoryScopeStatus.command='allde.bridge.workspace.manage';
  function updateMemoryScopeStatus(){try{/* hark-ws-v2-20261127 */const scope=vscode.workspace.getConfiguration('allde').get('bridge.workspaceScope','device');const s=globalThis.__ocBridgeWs?.summary?.();const act=s?.list?.[0];const n=s?.list?.filter?.(w=>!w.readOnly).length||0;const note='\n\n文件夹限制只约束 Bridge 的文件工具；run_command 仍可访问整台电脑。\n.git 目录、AllDe 程序目录和只读工作区始终不允许直接修改。\n点击管理工作区与权限。';if(scope==='workspace'){memoryScopeStatus.text='$(folder) MCP: 工作区'+(act?' · '+act.name:'');memoryScopeStatus.tooltip='工作区档位：整台电脑可读，只能修改 '+n+' 个可写工作区里的文件'+(act?'（当前：'+act.path+'）':'')+'。'+note;}else if(scope==='readonly'){memoryScopeStatus.text='$(eye) MCP: 只读'+(act?' · '+act.name:'');memoryScopeStatus.tooltip='只读档位：只能查看，不能修改任何文件。'+note;}else{memoryScopeStatus.text='$(globe) MCP: 整机'+(act?' · '+act.name:'');memoryScopeStatus.tooltip='整机（临时）档位：整台电脑都能读写'+(act?'；当前工作区：'+act.path:'')+'。'+note;}}catch{memoryScopeStatus.text='$(globe) MCP';}}
  try{globalThis.__ocBridgeWsChanged=()=>updateMemoryScopeStatus();}catch{}
  updateMemoryScopeStatus();memoryScopeStatus.show();
  const toggleScopeCmd=vscode.commands.registerCommand('allde.bridge.toggleWorkspaceScope',async()=>{/* bridge-temp-20261122: toggle */if(!vscode.workspace.workspaceFolders?.length){updateMemoryScopeStatus();vscode.window.showInformationMessage('未打开工作区：MCP 固定为「临时模式」。打开项目文件夹后才能切换为「项目模式」。');return;}try{const cfg=vscode.workspace.getConfiguration('allde'),current=cfg.get('bridge.workspaceScope','device'),next=current==='workspace'?'device':'workspace';await cfg.update('bridge.workspaceScope',next,vscode.ConfigurationTarget.Global);updateMemoryScopeStatus();if(next==='device'){vscode.window.showInformationMessage('已切换为「临时 MCP 模式」：默认拥有整机设备所有权限，需求与随手记写入专属临时记忆目录，不污染项目。');}else{const ws=vscode.workspace.name;if(!ws){vscode.window.showWarningMessage('已切换为「项目 MCP 模式」：当前窗口未打开文件夹，打开项目文件夹可完整启用项目隔离与专属记忆。');}else{vscode.window.showInformationMessage(`已切换为「项目 MCP 模式」：工具权限受限于「${ws}」，使用项目根目录下的专属档案袋记忆。`);}}}catch(e){vscode.window.showErrorMessage('切换 MCP 模式失败：'+(e?.message||String(e)));}});
  const scopeConfigListener=vscode.workspace.onDidChangeConfiguration(e=>{if(e.affectsConfiguration('allde.bridge.workspaceScope')){updateMemoryScopeStatus();try{postAll();}catch{}}});
  const scopeFolderListener=vscode.workspace.onDidChangeWorkspaceFolders(()=>updateMemoryScopeStatus());
  const unsubscribe=service.onDidChange(()=>{scheduleTeamTaskSync();schedulePostAll();});
  let unsubDuty=null;try{unsubDuty=canvasConsole.dutyOnChange?.(()=>schedulePostAll())||null;}catch{}
  const prevCanvasTouchHook=globalThis.__ocOnCanvasTouch;
  globalThis.__ocOnCanvasTouch=()=>{try{prevCanvasTouchHook?.();}catch{}schedulePostAll();};
  if(!canvasConsole.__ocTouchHooked){canvasConsole.__ocTouchHooked=true;const origTouch=canvasConsole.touch.bind(canvasConsole);canvasConsole.touch=function(imm){const r=origTouch(imm);try{globalThis.__ocOnCanvasTouch?.();}catch{}return r;};}
  try{registerGithubWorkflow(context,output);}catch(error){try{output?.appendLine?.('[github] register failed: '+error.message);}catch{}}
  // ===== 全端 AI 互通总线与自控接口（globalThis.__ocCollabBusApi） =====
  const collabBusApi = {
    listTeams: () => teamsList(),
    selectedTeamId: () => selected.collaboration || teamsReg().current || '',
    teamName: (tid) => ocTeamName(tid || selected.collaboration),
    inspectTeam(tid) {
      const id = tid || selected.collaboration;
      const v = teamLoad(id);
      const curMeta = teamsList().find(t => t.id === id) || null;
      return {
        id,
        name: ocTeamName(id),
        root: curMeta?.root || '',
        mode: v.mode,
        rules: v.rules || '',
        groupTitle: v.groupTitle || '',
        threads: v.threads || [],
        members: teamAgents(id, v).map(m => ({
          id: m.id,
          memberId: m.memberId,
          name: m.name,
          kind: m.kind,
          roleId: m.roleId,
          roleName: m.roleName,
          enabled: m.enabled,
          onBoard: m.onBoard,
          model: m.model || null,
          personaId: m.personaId || '',
          goal: m.goal || '',
          backstory: m.backstory || '',
          readOnly: Boolean(m.readOnly),
          longTermMemory: Boolean(m.longTermMemory),
          allowSubagents: v.settings?.[m.memberId || m.id]?.allowSubagents === true
        })),
        canvas: {
          nodes: v.nodes || {},
          edges: v.edges || [],
          providers: v.providers || {},
          feeds: v.feeds || [],
          groups: v.groups || [],
          collapsed: v.collapsed || []
        }
      };
    },
    resolveNodeRef(tid, ref) {
      const id = tid || selected.collaboration;
      const raw = String(ref || '').trim().replace(/^@/, '');
      if (!raw) return '';
      const v = teamLoad(id);
      if (v.nodes?.[raw]) return raw;
      const agents = teamAgents(id, v);
      const exact = agents.find(m => m.id === raw || m.memberId === raw || m.name === raw);
      if (exact) {
        const nodeKey = teamMemberNodes(v, exact.memberId || exact.id)[0];
        return nodeKey || exact.memberId || exact.id;
      }
      const lower = raw.toLowerCase();
      const fuzzy = agents.find(m => String(m.name || '').toLowerCase() === lower);
      if (fuzzy) {
        const nodeKey = teamMemberNodes(v, fuzzy.memberId || fuzzy.id)[0];
        return nodeKey || fuzzy.memberId || fuzzy.id;
      }
      return raw;
    },
    async createTeam({ name, root = '', select = true } = {}) {
      const cleanName = String(name || '').trim().slice(0, 60);
      if (!cleanName) throw new Error('团队名称不能为空。');
      const home = path.join(homesDir, crypto.randomUUID().replace(/-/g, '').slice(0, 12));
      fs.mkdirSync(home, { recursive: true });
      const entry = await service.registerWorkspace(home, cleanName);
      teamsRegUpdate(r => {
        r.list = r.list.filter(t => t.id !== entry.id);
        r.list.push({ id: entry.id, name: cleanName, root: String(root || ''), createdAt: new Date().toISOString() });
        if (select) r.current = entry.id;
      });
      if (select) selected.collaboration = entry.id;
      postAll();
      return { id: entry.id, name: cleanName, root: String(root || ''), selected: Boolean(select) };
    },
    async selectTeam(tid) {
      const target = teamsList().find(t => t.id === tid || t.name === tid);
      if (!target) throw new Error(`找不到团队：${tid}`);
      teamSelect(target.id);
      postAll();
      return { id: target.id, name: target.name };
    },
    async renameTeam(tid, name) {
      const id = tid || selected.collaboration;
      const cur = teamsList().find(t => t.id === id || t.name === id);
      if (!cur) throw new Error(`找不到团队：${id}`);
      const cleanName = String(name || '').trim().slice(0, 60);
      if (!cleanName) throw new Error('团队名称不能为空。');
      teamsRegUpdate(r => {
        const t = r.list.find(x => x.id === cur.id);
        if (t) t.name = cleanName;
      });
      postAll();
      return { id: cur.id, name: cleanName };
    },
    async deleteTeam(tid) {
      const id = tid || selected.collaboration;
      const list = teamsList();
      const cur = list.find(t => t.id === id || t.name === id);
      if (!cur) throw new Error(`找不到团队：${id}`);
      if (teamBusyAny(cur.id)) throw new Error('该团队正在回复中，请先停止。');
      teamLeaseTake(cur.id, '');
      let reg;
      try {
        const f = teamFile(cur.id);
        let moved = null;
        if (fs.existsSync(f)) {
          const bin = path.join(teamDir, 'deleted');
          fs.mkdirSync(bin, { recursive: true });
          moved = path.join(bin, path.basename(f, '.json') + '-' + Date.now() + '.json');
          withFileLockSync(f, () => fs.renameSync(f, moved), { timeoutMs: 3000 });
        }
        try {
          reg = teamsRegUpdate(r => {
            r.list = r.list.filter(t => t.id !== cur.id);
            if (r.current === cur.id) r.current = r.list[0]?.id || '';
          });
        } catch (error) {
          if (moved && !fs.existsSync(f)) { try { fs.renameSync(moved, f); } catch {} }
          throw error;
        }
        teamCancel.delete(cur.id); subRt.delete(cur.id); teamBusy.delete(cur.id);
        try { fs.rmSync(f + '.lock', { recursive: true, force: true }); } catch {}
      } finally {
        teamLeaseDrop(cur.id);
      }
      if (selected.collaboration === cur.id) selected.collaboration = reg.current || '';
      postAll();
      return { deletedTeamId: cur.id, name: cur.name, currentTeamId: selected.collaboration };
    },
    async runTeamAction(tid, action, input = {}) {
      const id = tid || selected.collaboration;
      const res = await teamAction(action, input, id);
      postAll();
      return res;
    },
    async mutateTeam(tid, action, args = {}) {
      const id = tid || selected.collaboration;
      const v = teamLoad(id);
      if (action === 'set_team_mode') {
        const nextMode = String(args.mode || args.value || 'leader');
        if (!['leader', 'all', 'council', 'best'].includes(nextMode)) throw new Error('未知团队讨论模式：' + nextMode);
        v.mode = nextMode;
      } else if (action === 'set_team_rules') {
        v.rules = String(args.rules ?? args.text ?? args.value ?? '').slice(0, 4000);
      }
      teamSave(id, v);
      postAll();
      return { id, mode: v.mode, rules: v.rules };
    },
    async placeMemberOnCanvas(tid, memberId, x, y, copyKey = '') {
      const id = tid || selected.collaboration;
      const v = teamLoad(id);
      const targetKey = copyKey || memberId;
      if (copyKey || !teamOnCanvas(v, memberId)) {
        const idx = Object.keys(v.nodes || {}).length;
        v.nodes[targetKey] = {
          x: Number.isFinite(Number(x)) ? Math.round(Number(x)) : 140 + (idx % 4) * 260,
          y: Number.isFinite(Number(y)) ? Math.round(Number(y)) : 140 + Math.floor(idx / 4) * 180,
          memberId
        };
        teamSave(id, v);
        postAll();
      } else if (Number.isFinite(Number(x)) && Number.isFinite(Number(y))) {
        const existingKey = teamMemberNodes(v, memberId)[0] || memberId;
        if (v.nodes[existingKey]) {
          v.nodes[existingKey] = { ...v.nodes[existingKey], x: Math.round(Number(x)), y: Math.round(Number(y)) };
          teamSave(id, v);
          postAll();
        }
      }
      return { ok: true, nodeKey: targetKey };
    },
    listConversations() {
      const out = [];
      const curId = selected.collaboration || teamsReg().current || 'global';
      const tList = teamsList();
      const ordered = [
        ...tList.filter(t => t.id === curId),
        ...tList.filter(t => t.id !== curId && t.hasData)
      ];
      for (const t of ordered) {
        let v, agents;
        try { v = teamLoad(t.id); agents = teamAgents(t.id, v); } catch { continue; }
        const busy = teamBusyAny(t.id);
        if (!v.groupHidden || !(v.threads || []).length) {
          out.push({
            id: `collab:${t.id}:group`,
            teamId: t.id,
            channel: 'group',
            title: `${t.name} · ${v.groupTitle || '默认群聊'}`,
            busy: Boolean(busy && (busy.channel === 'group' || !busy.channel))
          });
        }
        for (const th of v.threads || []) {
          const ch = `t:${th.id}`;
          out.push({
            id: `collab:${t.id}:${ch}`,
            teamId: t.id,
            channel: ch,
            title: `${t.name} · ${th.title || '协作对话'}`,
            busy: Boolean(busy && busy.channel === ch)
          });
        }
        for (const m of agents) {
          if (!m.enabled || m.kind !== 'api') continue;
          const ch = `dm:${m.id}`;
          out.push({
            id: `collab:${t.id}:${ch}`,
            teamId: t.id,
            channel: ch,
            title: `${t.name} · 私聊 @${m.name}（${m.roleName || '成员'}）`,
            busy: Boolean(busy && busy.channel === ch)
          });
        }
      }
      return out;
    },
    readConversation(tid, channel = 'group', limit = 20) {
      const id = tid || selected.collaboration;
      const v = teamLoad(id);
      const agents = teamAgents(id, v);
      const nm = x => agents.find(a => a.id === x || a.memberId === x)?.name || x;
      const msgs = (v.chat || [])
        .filter(m => (m.channel || 'group') === (channel || 'group') && !m.fold)
        .slice(-Math.max(1, Math.min(100, Number(limit) || 20)))
        .map(m => ({
          id: m.id,
          time: m.time,
          from: speaker(m, nm, v),
          senderType: m.aiPeerIncoming ? 'ai' : (m.from === 'user' ? 'user' : (m.from === 'system' ? 'system' : 'assistant')),
          fromAi: m.aiSender || null,
          text: String(m.text || '')
        }));
      return { teamId: id, teamName: ocTeamName(id), channel: channel || 'group', busy: !!teamBusyAny(id), messages: msgs };
    },
    async openConversation({ teamId, channel = 'group' } = {}) {
      const id = teamId || selected.collaboration || teamsReg().current || 'global';
      let ch = String(channel || 'group');
      if (ch.startsWith('dm:')) {
        try {
          const rawKey = ch.slice(3).replace(/^@/, '').trim();
          const v = teamLoad(id);
          const allMembers = teamAgents(id, v);
          const hit = allMembers.find(m => m.id === rawKey || m.memberId === rawKey) || teamAgentByName(allMembers, rawKey);
          if (hit) ch = `dm:${hit.id}`;
        } catch {}
      }
      if (selected.collaboration !== id) teamSelect(id);
      await open('collaboration');
      const sendSel = () => {
        try { panels.get('collaboration')?.webview?.postMessage({ type: 'selectChannel', channel: ch }); } catch {}
      };
      sendSel();
      setTimeout(sendSel, 180)?.unref?.();
      return { ok: true, teamId: id, channel: ch };
    },
    async createConversation({ teamId, title, workspace, persona, member, openInUi } = {}) {
      const id = teamId || selected.collaboration;
      const v = teamLoad(id);
      const allMembers = teamAgents(id, v);
      let ch = '';
      let finalTitle = String(title || 'AI 协作新对话').trim().slice(0, 80);
      if (member) {
        const hit = teamAgentByName(allMembers, String(member).replace(/^@/, '')) || allMembers.find(m => m.id === member || m.memberId === member);
        if (!hit) throw new Error(`团队「${ocTeamName(id)}」中找不到成员：${member}`);
        ch = `dm:${hit.id}`;
        finalTitle = `${ocTeamName(id)} · 私聊 @${hit.name}`;
      } else {
        const thId = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
        ch = `t:${thId}`;
        v.threads = [{ id: thId, title: finalTitle, createdAt: new Date().toISOString() }, ...(v.threads || [])];
      }
      if (workspace && typeof workspace === 'string') {
        v.chatRoots = v.chatRoots || {};
        v.chatRoots[ch] = workspace;
      }
      if (persona && typeof persona === 'string') {
        v.chatPersona = v.chatPersona || {};
        v.chatPersona[ch] = persona;
      }
      teamSave(id, v);
      postAll();
      if (openInUi) {
        try {
          if (selected.collaboration !== id) teamSelect(id);
          await open('collaboration');
          panels.get('collaboration')?.webview?.postMessage({ type: 'selectChannel', channel: ch });
        } catch {}
      }
      return { id: `collab:${id}:${ch}`, teamId: id, channel: ch, title: finalTitle };
    },
    async sendFromAi({ teamId, channel = 'group', member, text, peerMeta, waitForReply = true, openInUi = false } = {}) {
      const id = teamId || selected.collaboration;
      let v = teamLoad(id);
      let allMembers = teamAgents(id, v);
      let ch = String(channel || 'group');
      let dmTarget = null;
      if (ch.startsWith('dm:')) {
        const rawKey = ch.slice(3).replace(/^@/, '');
        dmTarget = allMembers.find(m => m.id === rawKey || m.memberId === rawKey) || teamAgentByName(allMembers, rawKey);
        if (!dmTarget) throw new Error(`找不到私聊成员：${rawKey}`);
        ch = `dm:${dmTarget.id}`;
      } else if (member) {
        const hit = teamAgentByName(allMembers, String(member).replace(/^@/, '')) || allMembers.find(m => m.id === member || m.memberId === member);
        if (hit && !hit.onBoard) {
          dmTarget = hit;
          ch = `dm:${hit.id}`;
        }
      }
      const elsewhere = teamLeaseElsewhere(id);
      if (elsewhere) {
        throw new Error(`团队「${ocTeamName(id)}」正在另一个 AllDe 窗口里运行，请稍后重试。`);
      }
      if (collabNativeActive.has(id + '|' + ch)) {
        throw new Error(`目标对话当前正在回复其他消息，请稍后重试。`);
      }

      const senderBadge = `${peerMeta?.surfaceLabel || 'AI'} · ${peerMeta?.name || 'AllDe AI'}`;
      const beforeIds = new Set(v.chat.map(m => m.id));
      const membersOnBoard = allMembers.filter(m => m.onBoard);
      const mentioned = dmTarget ? [] : teamMentions(String(text || ''), membersOnBoard).map(m => m.id);
      if (!dmTarget && member && !mentioned.length) {
        const hit = teamAgentByName(membersOnBoard, String(member).replace(/^@/, ''));
        if (hit) mentioned.push(hit.id);
      }

      const targetLabel = dmTarget
        ? `${ocTeamName(id)} · @${dmTarget.name}`
        : `${ocTeamName(id)} · ${ch === 'group' ? (v.groupTitle || '群聊') : ((v.threads || []).find(t => `t:${t.id}` === ch)?.title || ch)}`;

      if (bridge.collabChat) {
        installCollabHooks();
        if (openInUi) {
          try {
            if (selected.collaboration !== id) teamSelect(id);
            await open('collaboration');
            panels.get('collaboration')?.webview?.postMessage({ type: 'selectChannel', channel: ch });
          } catch {}
        }
        let promptText = String(text || '').trim();
        if (!dmTarget && member && mentioned.length) {
          const hit = membersOnBoard.find(m => m.id === mentioned[0]);
          if (hit && !promptText.includes('@' + hit.name)) promptText = `@${hit.name} ${promptText}`;
        }
        const curMeta = teamsList().find(t => t.id === id) || null;
        const root = v.chatRoots?.[ch] || curMeta?.root || '';
        const serializedData = readCollabSessionDataOrSeed(id, ch);
        const mRef = dmTarget?.model && dmTarget.model.vendor && dmTarget.model.vendor !== 'allde-follow-chat' ? dmTarget.model : undefined;
        const sendPromise = bridge.collabChat.session({
          op: 'send',
          key: `collab:${id}:${ch}`,
          root: root || undefined,
          model: mRef,
          modelConfig: dmTarget?.modelConfig || undefined,
          prompt: promptText,
          serializedData,
          peerMeta: peerMeta || null,
          waitForReply
        });
        if (!waitForReply) {
          sendPromise.catch(err => { try { sysMsg(id, ch, '对话中断：' + (err?.message || err)); } catch {} });
          return { ok: true, targetName: targetLabel, reply: '' };
        }
        const res = await sendPromise;
        const directReply = typeof res?.reply === 'string' ? res.reply.trim() : '';
        if (directReply) {
          return { ok: true, targetName: targetLabel, reply: directReply };
        }
        const afterTeam = teamLoad(id);
        const afterAgents = teamAgents(id, afterTeam);
        const nm = x => afterAgents.find(a => a.id === x || a.memberId === x)?.name || x;
        const newMsgs = (afterTeam.chat || []).filter(m => !beforeIds.has(m.id) && (m.channel || 'group') === ch && !m.fold && !m.aiPeerIncoming && m.from !== 'user');
        const replyLines = newMsgs
          .filter(m => m.from !== 'system')
          .map(m => newMsgs.length > 1 ? `【${nm(m.from)}】\n${m.text}` : String(m.text || ''));
        const sysNotes = newMsgs.filter(m => m.from === 'system').map(m => String(m.text || ''));
        const reply = replyLines.join('\n\n---\n\n').trim() || sysNotes.join('\n').trim() || '（团队协作本轮无文本输出）';
        return { ok: true, targetName: targetLabel, reply };
      }

      if (teamBusyAny(id)) {
        throw new Error(`团队「${ocTeamName(id)}」当前正在回复其他消息，请稍后重试。`);
      }
      teamPush(id, {
        from: `ai:${senderBadge}`,
        aiName: senderBadge,
        aiPeerIncoming: true,
        aiSender: peerMeta || null,
        kind: 'chat',
        text: String(text || '').trim(),
        channel: ch,
        to: dmTarget ? [] : mentioned
      });

      if (openInUi) {
        try {
          if (selected.collaboration !== id) teamSelect(id);
          await open('collaboration');
          panels.get('collaboration')?.webview?.postMessage({ type: 'selectChannel', channel: ch });
        } catch {}
      }

      let runPromise = null;
      if (dmTarget) {
        runPromise = teamRun(id, ch, [dmTarget.id], false, []);
      } else {
        const talkOnBoard = membersOnBoard.filter(m => m.enabled && m.kind === 'api');
        if (mentioned.length) {
          runPromise = teamRun(id, ch, mentioned, false, mentioned.slice());
        } else if (talkOnBoard.length) {
          const curTeam = teamLoad(id);
          const EF = e => teamEndKey(e, 'from'), ET = e => teamEndKey(e, 'to');
          const managed = new Set(curTeam.edges.filter(e => e.type === 'manage' && EF(e) !== ET(e)).map(ET));
          let leaders = talkOnBoard.filter(m => !managed.has(m.id) && curTeam.edges.some(e => e.type === 'manage' && EF(e) === m.id && ET(e) !== m.id)).map(m => m.id);
          if (!leaders.length) {
            const pos = Object.fromEntries(talkOnBoard.map(m => [m.id, teamMemberPos(curTeam, m.id)]));
            const lead = talkOnBoard.slice().sort((a, b) => (pos[a.id]?.y ?? 0) - (pos[b.id]?.y ?? 0) || (pos[a.id]?.x ?? 0) - (pos[b.id]?.x ?? 0))[0];
            if (lead) leaders = [lead.id];
          }
          if (leaders.length) runPromise = teamRun(id, ch, leaders, false, leaders);
        } else {
          const fallbackMember = allMembers.find(m => m.enabled && m.kind === 'api' && m.model);
          if (fallbackMember) {
            await collabBusApi.placeMemberOnCanvas(id, fallbackMember.memberId || fallbackMember.id);
            allMembers = teamAgents(id, teamLoad(id));
            const placed = allMembers.find(m => m.onBoard && (m.memberId === (fallbackMember.memberId || fallbackMember.id) || m.id === fallbackMember.id));
            if (placed) runPromise = teamRun(id, ch, [placed.id], false, [placed.id]);
          } else {
            sysMsg(id, ch, '团队中暂无已配置模型的成员可回复跨 AI 消息。');
          }
        }
      }

      if (!waitForReply) {
        if (runPromise) runPromise.catch(err => sysMsg(id, ch, '对话中断：' + err.message));
        return { ok: true, targetName: targetLabel, reply: '' };
      }

      if (runPromise) {
        await runPromise;
      }

      const afterTeam = teamLoad(id);
      const afterAgents = teamAgents(id, afterTeam);
      const nm = x => afterAgents.find(a => a.id === x || a.memberId === x)?.name || x;
      const newMsgs = (afterTeam.chat || []).filter(m => !beforeIds.has(m.id) && (m.channel || 'group') === ch && !m.fold && !m.aiPeerIncoming && m.from !== 'user');
      const replyLines = newMsgs
        .filter(m => m.from !== 'system')
        .map(m => newMsgs.length > 1 ? `【${nm(m.from)}】\n${m.text}` : String(m.text || ''));
      const sysNotes = newMsgs.filter(m => m.from === 'system').map(m => String(m.text || ''));
      const reply = replyLines.join('\n\n---\n\n').trim() || sysNotes.join('\n').trim() || '（团队协作本轮无文本输出）';
      return { ok: true, targetName: targetLabel, reply };
    }
  };
  const autoWorkbenchUpdateState = {
    async prepareForUpdate() {
      for (const [k] of [...collabMirrorQ.entries()]) {
        const idx = k.indexOf('|');
        if (idx > 0) {
          try { await collabMirrorFlush(k.slice(0, idx), k.slice(idx + 1)); } catch {}
        }
      }
    },
    async ensureCollabSession(collabKey) {
      installCollabHooks();
      const m = String(collabKey || '').match(/^collab:([^:]+):(.+)$/);
      if (!m || !bridge.collabChat) return null;
      const tid = m[1], ch = m[2];
      const team = teamLoad(tid);
      const serializedData = readCollabSessionDataOrSeed(tid, ch);
      const dm = ch.startsWith('dm:');
      let dmModel = void 0, dmModelConfig = void 0;
      if (dm) {
        const raw = ch.slice(3), ag = teamAgents(tid, team).find(a => a.id === raw || a.memberId === raw);
        const eff = ag ? portsEffective(tid, ag, team) : null;
        if (eff?.model && eff.model.vendor && eff.model.vendor !== 'allde-follow-chat') {
          dmModel = eff.model;
          dmModelConfig = eff.modelConfig || void 0;
        }
      }
      const ensured = await bridge.collabChat.session({
        op: 'ensure',
        key: collabKey,
        root: chatRoot(tid, ch, team) || teamRoot(tid) || void 0,
        model: dmModel,
        modelConfig: dmModelConfig,
        serializedData
      });
      return ensured?.resource ? { resource: ensured.resource, teamId: tid, channel: ch, serializedData } : null;
    },
    capture() {
      const openPages = [];
      for (const [page, p] of panels.entries()) {
        const view = page === 'collaboration' ? (collabPanelViews.get('allde.collaboration') || null) : null;
        openPages.push({ page, viewType: screens[page]?.viewType || '', viewColumn: p?.viewColumn, active: p?.active === true, visible: p?.visible === true, ...(view ? { collabView: { teamId: view.teamId, page: view.page, channel: view.channel } } : {}) });
      }
      const standalone = [];
      for (const entry of standaloneCollabPanels.values()) {
        const view = collabPanelViews.get(entry.viewType) || null;
        standalone.push({ teamId: entry.teamId, channel: entry.channel, page: view?.page || 'chat', title: entry.title, viewColumn: entry.panel?.viewColumn, active: entry.panel?.active === true, visible: entry.panel?.visible === true });
      }
      const pinnedTargets = {};
      for (const [pk, list] of pinnedTargetsByKey.entries()) {
        if (Array.isArray(list) && list.length) pinnedTargets[pk] = [...list];
      }
      const activeWorkerTasks = [...new Set([...(workers.active?.keys?.() || []), ...(workers.queued?.keys?.() || [])])];
      return { openPages, standalone, selectedCollaboration: selected.collaboration || '', pinnedTargets, activeWorkerTasks };
    },
    async restore(saved) {
      if (!saved || typeof saved !== 'object') return;
      if (saved.pinnedTargets && typeof saved.pinnedTargets === 'object') {
        for (const [pk, list] of Object.entries(saved.pinnedTargets)) {
          if (Array.isArray(list) && list.length) pinnedTargetsByKey.set(pk, [...list]);
        }
      }
      if (typeof saved.selectedCollaboration === 'string' && saved.selectedCollaboration) {
        try { teamSelect(saved.selectedCollaboration); } catch {}
      }
      for (const item of Array.isArray(saved.openPages) ? saved.openPages : []) {
        if (item?.page && screens[item.page]) {
          try {
            if (item.page === 'collaboration' && item.collabView?.teamId) {
              try { teamSelect(item.collabView.teamId); } catch {}
            }
            await open(item.page, {
              viewColumn: item.viewColumn,
              preserveFocus: !item.active,
              ...(item.collabView ? { initialView: item.collabView } : {})
            });
          } catch {}
        }
      }
      for (const item of Array.isArray(saved.standalone) ? saved.standalone : []) {
        if (item?.teamId) {
          try { openStandaloneCollab({ teamId: item.teamId, channel: item.channel, title: item.title, viewColumn: item.viewColumn, preserveFocus: !item.active }); } catch {}
        }
      }
      const workerIds = Array.isArray(saved.activeWorkerTasks) ? saved.activeWorkerTasks.filter(x => typeof x === 'string' && x) : [];
      if (workerIds.length) {
        setTimeout(() => {
          void (async () => {
            try {
              await workers.refreshCatalog?.();
              await workers.authorize(workerIds);
              output?.appendLine?.(`[collab] auto-resumed ${workerIds.length} native worker task(s) after source update`);
            } catch (err) {
              output?.appendLine?.('[collab] auto-resume worker tasks failed: ' + (err?.message || err));
            }
          })();
        }, 2000).unref?.();
      }
    }
  };
  globalThis.__ocAutomationWorkbenchUpdateState = autoWorkbenchUpdateState;
  globalThis.__ocCollabBusApi = collabBusApi;
  context.subscriptions.push({ dispose() { if (globalThis.__ocCollabBusApi === collabBusApi) delete globalThis.__ocCollabBusApi; if (globalThis.__ocAutomationWorkbenchUpdateState === autoWorkbenchUpdateState) delete globalThis.__ocAutomationWorkbenchUpdateState; } });
  context.subscriptions.push(memoryScopeStatus,toggleScopeCmd,scopeConfigListener,scopeFolderListener,vscode.commands.registerCommand('allde.collaboration.getStatus',()=>getCollabSurfaceStatus()),vscode.window.onDidChangeWindowState(()=>syncCollabSurfaceStatus()),vscode.commands.registerCommand('allde.collaboration.mergeTaskFiles',arg=>mergeTaskFilesCommand(arg)),vscode.commands.registerCommand('allde.collaboration.cleanupWorktrees',()=>cleanupCollaborationWorktreesCommand()),vscode.commands.registerCommand('allde.rules.open',()=>open('rules')),vscode.commands.registerCommand('allde.persona.manage',id=>showPersonaManager(typeof id==='string'?id:'')),vscode.workspace.onDidChangeConfiguration(e=>{if(e.affectsConfiguration('allde.bridge.tunnelProvider'))postAll();}),vscode.commands.registerCommand('allde.persona.state',()=>personaState()),vscode.commands.registerCommand('allde.persona.pick',surface=>pickPersona(surface)),vscode.commands.registerCommand('allde.persona.select',async(surface,id)=>{/* session-cfg-20261127: 直接设外部（新对话）人设，不弹选择框 */const key=['chat','mcp','collab'].includes(surface)?surface:'chat',state=personaState(),pid=typeof id==='string'?id:'';if(pid&&!state.library.some(x=>x.id===pid))throw Error('人设不存在。');if(pid!==state[key].id){await service.setSurfacePersona(key,pid,state.version,key==='mcp'?state.tunnel:undefined);postAll();}return personaState();}),vscode.commands.registerCommand('allde.collaboration.open',()=>open('collaboration')),{dispose(){if(postAllTimer){clearTimeout(postAllTimer);postAllTimer=null;}delete globalThis.__ocMarkCollabSurfaceSeen;if(globalThis.__ocOnCanvasTouch)globalThis.__ocOnCanvasTouch=prevCanvasTouchHook;try{unsubDuty?.();}catch{}unsubscribe();workers.dispose();for(const panel of panels.values())panel.dispose();panels.clear();for(const entry of standaloneCollabPanels.values())entry.panel.dispose();standaloneCollabPanels.clear();}});
}

// 通用 GitHub 工具 allde_github：用已登录的 GitHub 账号调用 REST / GraphQL（Issue、PR、评论、审查、Actions、Release、搜索等）
function registerGithubWorkflow(context,output){
  const cp=require('node:child_process');
  const log=m=>{try{output?.appendLine?.('[github] '+m);}catch{}};
  const root=()=>{const f=(globalThis.__ocActiveFolder?.() ?? vscode.workspace.workspaceFolders?.[0]);if(!f)throw Error('请先打开一个 Git 仓库文件夹。');return f.uri.fsPath;};
  const git=(args,cwd=root())=>new Promise((res,rej)=>cp.execFile('git',args,{cwd,maxBuffer:64*1024*1024,windowsHide:true},(e,so,se)=>e?rej(Error((se||e.message).trim())):res(String(so).trim())));
  async function repo(){const url=await git(['remote','get-url','origin']).catch(()=>'');const m=url.match(/github\.com[:/]([^/]+)\/([^/]+?)(\.git)?\/?$/i);if(!m)throw Error('origin 不是 GitHub 仓库：'+(url||'没有 origin'));return {owner:m[1],name:m[2]};}
  async function token(silent){const s=await vscode.authentication.getSession('github',['repo'],silent?{silent:true}:{createIfNone:true});if(!s)throw Error('没有登录 GitHub。');return s.accessToken;}
  const SAFE=new Set(['GET','HEAD']);
  const fill=async s=>{s=String(s||'');if(s.includes('{owner}')||s.includes('{repo}')){const r=await repo();s=s.split('{owner}').join(r.owner).split('{repo}').join(r.name);}return s;};
  const isWrite=i=>i.graphql?/^\s*(?:#[^\n]*\n\s*)*mutation\b/i.test(String(i.graphql)):!SAFE.has(String(i.method||'GET').toUpperCase());
  async function ghCall(i){
    let method=String(i.method||(i.graphql?'POST':'GET')).toUpperCase();
    let p=i.graphql?'/graphql':String(i.path||'').trim();
    if(!p)throw Error('需要 path（REST 路径，如 /repos/{owner}/{repo}/issues）或 graphql。');
    if(/^https?:\/\//i.test(p)){const u=new URL(p);if(u.hostname!=='api.github.com')throw Error('只允许 https://api.github.com');p=u.pathname+u.search;}
    if(!p.startsWith('/'))p='/'+p;
    p=await fill(p);
    if(i.query&&typeof i.query==='object'){const qs=new URLSearchParams();for(const [k,v] of Object.entries(i.query))if(v!==undefined&&v!==null)qs.append(k,String(v));const s=qs.toString();if(s)p+=(p.includes('?')?'&':'?')+s;}
    if(i.graphql)method='POST';
    let body=i.graphql?{query:await fill(i.graphql),variables:i.variables&&typeof i.variables==='object'?i.variables:{}}:i.body;
    const send=body!==undefined&&body!==null&&!SAFE.has(method);
    const t=await token(false);
    const r=await fetch('https://api.github.com'+p,{method,headers:{Authorization:'Bearer '+t,Accept:String(i.accept||'application/vnd.github+json'),'X-GitHub-Api-Version':'2022-11-28','User-Agent':'AllDe',...(send?{'Content-Type':'application/json'}:{})},body:send?(typeof body==='string'?body:JSON.stringify(body)):void 0});
    let txt=await r.text();const max=Number(i.max_chars)>0?Number(i.max_chars):Infinity;/* unlimit-2: 默认不截断；只有调用方给了 max_chars 才截 */
    const link=r.headers.get('link');
    if(txt.length>max)txt=txt.slice(0,max)+'\n…（已截断，原长 '+txt.length+' 字符；用 per_page/page 或更窄的查询）';
    return 'HTTP '+r.status+' '+method+' '+p+(link?'\nlink: '+link:'')+'\n'+txt;
  }
  try{context.subscriptions.push(vscode.lm.registerTool('allde_github',{
    prepareInvocation(o){const i=o?.input||{};const m=String(i.method||(i.graphql?'POST':'GET')).toUpperCase();const what=(i.graphql?'GraphQL':m+' '+String(i.path||'')).slice(0,140);
      if(!isWrite(i))return {invocationMessage:'GitHub · '+what};
      const detail=(i.graphql?String(i.graphql)+(i.variables?'\n'+JSON.stringify(i.variables,null,2):''):(i.body===undefined?'':JSON.stringify(i.body,null,2))).slice(0,4000);
      return {invocationMessage:'GitHub · '+what,confirmationMessages:{title:'GitHub 写操作：'+what,message:new vscode.MarkdownString(detail?'```\n'+detail+'\n```':'')}};},
    async invoke(o){try{return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart(await ghCall(o?.input||{}))]);}catch(e){log('tool: '+e.message);return new vscode.LanguageModelToolResult([new vscode.LanguageModelTextPart('ERROR: '+e.message)]);}}
  }));}catch(e){log('registerTool allde_github failed: '+e.message);}
}
