// AllDe provider-insights-ui-20261130:
// 提供商管理面板（allde.providers）内置的「额度、免费配额、模型助手号池与 SVG 用量图表」前端样式与渲染脚本。
// 严格遵循 Webview Nonce CSP：不使用任何内联 style="" 或 on*="" 属性；所有进度条与统计图均采用原生 SVG 属性绘制。

const OC_INSIGHTS_CSS = `
.ins-vi{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;flex:none;vertical-align:-2px}
.ins-vi svg{width:14px;height:14px;display:block}
.ins-banner{border:1px solid var(--ad-surface-stroke,color-mix(in srgb,var(--vscode-foreground) 5.5%,transparent));border-radius:var(--ad-radius-l,12px);padding:10px 14px;margin-bottom:12px;background:var(--bg2);transition:border-color var(--ad-ease,140ms cubic-bezier(.2,0,0,1))}
.ins-banner:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.15))}
.ins-bhd{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:24px}
.ins-dot{width:7px;height:7px;border-radius:50%;background:var(--vscode-testing-iconPassed,#2ea043);display:inline-block;flex-shrink:0}
.ins-dot.off{background:var(--vscode-descriptionForeground);opacity:.55}
.ins-btitle{font-weight:600;font-size:12.5px;display:inline-flex;align-items:center;gap:6px}
.ins-pill{font-size:11px;line-height:17px;padding:0 6px;border-radius:3px;border:1px solid color-mix(in srgb,var(--vscode-foreground) 10%,transparent);background:color-mix(in srgb,var(--vscode-foreground) 5%,transparent);color:var(--vscode-descriptionForeground);white-space:nowrap}
.ins-pill.ok{border-color:color-mix(in srgb,var(--vscode-testing-iconPassed,#2ea043) 32%,transparent);background:color-mix(in srgb,var(--vscode-testing-iconPassed,#2ea043) 10%,transparent);color:var(--vscode-testing-iconPassed,#2ea043)}
.ins-pill.free{border-color:color-mix(in srgb,var(--vscode-charts-green,#3fb950) 32%,transparent);background:color-mix(in srgb,var(--vscode-charts-green,#3fb950) 10%,transparent);color:var(--vscode-charts-green,#3fb950)}
.ins-pill.warn{border-color:color-mix(in srgb,var(--vscode-editorWarning-foreground,#cca700) 35%,transparent);background:color-mix(in srgb,var(--vscode-editorWarning-foreground,#cca700) 10%,transparent);color:var(--vscode-editorWarning-foreground,#cca700)}
.ins-pill.err{border-color:color-mix(in srgb,var(--vscode-errorForeground,#f85149) 35%,transparent);background:color-mix(in srgb,var(--vscode-errorForeground,#f85149) 10%,transparent);color:var(--vscode-errorForeground,#f85149)}
.ins-pill.arena{border-color:color-mix(in srgb,var(--vscode-textLink-foreground,#3794ff) 32%,transparent);background:color-mix(in srgb,var(--vscode-textLink-foreground,#3794ff) 10%,transparent);color:var(--vscode-textLink-foreground,#3794ff)}
.ins-pools{display:grid;grid-template-columns:repeat(auto-fill,minmax(184px,1fr));gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid var(--bd)}
.ins-pool{border:1px solid var(--bd);border-radius:var(--ad-radius-m,8px);padding:7px 9px;background:var(--vscode-editor-background)}
.ins-pool-top{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px}
.ins-pool-val{font-weight:600;font-variant-numeric:tabular-nums;font-size:12px}
.ins-pool-sub{font-size:11px;color:var(--vscode-descriptionForeground);margin-top:3px;display:flex;justify-content:space-between;gap:6px}
.ins-pbar{display:block;width:100%;height:3px;margin-top:5px;border-radius:1.5px;overflow:hidden}
.ins-pbg{fill:color-mix(in srgb,var(--vscode-foreground) 11%,transparent)}
.ins-pfg{fill:var(--vscode-charts-blue,#3794ff)}
.ins-pfg.ok{fill:var(--vscode-charts-green,#3fb950)}
.ins-pfg.warn{fill:var(--vscode-editorWarning-foreground,#cca700)}
.ins-pfg.err{fill:var(--vscode-errorForeground,#f85149)}

.ins-qgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px;margin-bottom:10px}
.ins-qcard{border:1px solid var(--bd);border-radius:var(--ad-radius-m,8px);padding:8px 10px;background:var(--vscode-editor-background);cursor:pointer;transition:border-color var(--ad-ease,140ms cubic-bezier(.2,0,0,1))}
.ins-qcard:hover{border-color:color-mix(in srgb,var(--vscode-foreground) 26%,transparent)}
.ins-qcard.sel{border-color:var(--vscode-focusBorder)}
.ins-qtop{display:flex;align-items:center;gap:6px;justify-content:space-between}
.ins-qmain{font-size:13.5px;font-weight:600;font-variant-numeric:tabular-nums;margin-top:4px;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.ins-qfree{font-size:11px;color:var(--vscode-charts-green,#3fb950)}
.ins-qmeta{font-size:11px;color:var(--vscode-descriptionForeground);margin-top:3px;display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap}

.mu-qstrip{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:5px;font-size:11px}
.mu-pbar-inline{width:56px;height:3px;display:inline-block;vertical-align:middle}

/* Use AllDe workbench design tokens in the model configuration webview (allde-ui-unify-20261220). */
:root{
 --mp-line:var(--ad-line-subtle,color-mix(in srgb,var(--vscode-foreground) 7%,transparent));
 --mp-card:var(--ad-bg-1,color-mix(in srgb,var(--vscode-foreground) 3.8%,var(--vscode-editor-background)));
 --mp-muted:var(--vscode-descriptionForeground,var(--vscode-foreground));
 --mp-accent:var(--ad-accent,var(--vscode-textLink-foreground,var(--vscode-focusBorder,#48a0c7)));
 --mp-blue:var(--vscode-charts-blue,#3794ff);
 --mp-red:var(--vscode-charts-red,var(--vscode-errorForeground,#f14c4c));
 --mp-track:var(--ad-bg-hover,color-mix(in srgb,var(--vscode-foreground) 6.5%,transparent));
 --mp-focus:var(--ad-line-hover,rgba(255,255,255,.18))
}
body .vs-topbar{border-bottom:1px solid var(--mp-line);margin-bottom:14px;padding:0 0 10px;gap:8px}
body .vs-tabs,.mp-seg{display:inline-flex;align-items:center;flex-wrap:wrap;background:none;gap:2px;padding:0;border:0}
body .vs-tabs .vs-tab,#insightsWrap .mp-seg button{
 border:none!important;box-shadow:none!important;background:none!important;color:var(--mp-muted)!important;
 padding:0 10px!important;min-width:0;height:30px!important;font-size:12.5px;border-radius:var(--ad-radius-s,6px)!important;white-space:nowrap
}
body .vs-tabs .vs-tab{position:relative;height:30px!important;gap:6px}
body .vs-tabs .vs-tab svg{width:14px;height:14px;flex:none}
body .vs-tabs .vs-tab:hover,#insightsWrap .mp-seg button:hover{background:var(--mp-track)!important;color:var(--vscode-foreground)!important}
body .vs-tabs .vs-tab.on{color:var(--vscode-foreground)!important;font-weight:600}
body .vs-tabs .vs-tab.on:after{content:"";position:absolute;bottom:-11px;height:2px;border-radius:999px;inset-inline:6px;background:var(--vscode-panelTitle-activeBorder,var(--mp-accent))}
body .vs-tabs .vs-cnt{background:none;color:inherit;opacity:.8;padding:0}
#insightsWrap .mp-seg [aria-pressed=true]{background:var(--ad-bg-selected,var(--mp-track))!important;color:var(--vscode-foreground)!important;box-shadow:inset 0 0 0 1px var(--ad-line-hover,rgba(255,255,255,.18))!important}
body :is(.vs-tabs,.mp-seg) button:focus-visible{outline:1px solid var(--mp-focus)!important;outline-offset:-1px}
@media(max-width:680px){
 body .vs-tabs .vs-tab svg{display:none}
 body .vs-tabs .vs-tab{padding:0 6px!important;gap:3px}
 body .vs-tabs .vs-tab.on:after{bottom:0}
}
body :is(#form,#insightsWrap) :is(select,allde-select,input):not([type=checkbox]):not([type=radio]){border-radius:var(--ad-radius-s,6px);height:32px}
body :is(#form,#insightsWrap) :is(select,allde-select){cursor:pointer}
body[data-page=providers]:has(#form:not(.hidden)) :is(.vs-search,.vs-acts),body[data-page=insights] #arenaBanner:not(:has(#insInstance)){display:none!important}
body[data-page=providers]:has(#form:not(.hidden)){padding-bottom:8px}
body #form{padding:18px 20px 16px!important;gap:12px 18px;background:var(--mp-card)!important;border-radius:var(--ad-radius-l,12px)!important;border-color:var(--ad-surface-stroke,color-mix(in srgb,var(--vscode-foreground) 5.5%,transparent))!important;transition:border-color var(--ad-ease,140ms cubic-bezier(.2,0,0,1))}
body #form:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.15))!important}
body #form>.f-hd{justify-content:flex-start;flex-wrap:wrap;border:0;padding:0;margin:0 0 3px}
#form>.f-hd #formTitle{white-space:nowrap;font-size:15px}
#form .ins-rec-hint{font-size:11px;color:var(--mp-accent)}
#form #fPresets{margin-left:auto;width:auto!important;max-width:47%;font-size:12px}
body #form>.mhd{border-top:1px solid var(--mp-line);padding-top:12px;margin:4px 0 0!important;flex-wrap:wrap}
.mhd .catalog-bar{flex:0 1 380px;min-width:0}
#form .catalog-bar :is(select,allde-select){width:110px!important}
body #form #fFetch{border-radius:var(--ad-radius-s,6px)!important;height:32px}
body #form #fModelList{margin:0!important;border-radius:var(--ad-radius-m,8px);border-color:var(--mp-line);max-height:clamp(174px,calc(100vh - 385px),560px);overflow:auto}
body #fModelList>.mrow{border-top-color:var(--mp-line)!important;padding:4px 8px!important}
body #fModelList .mrow .msum{display:none}
#fModelList .mp-kind{color:var(--mp-muted);font-size:11.5px;min-width:40px;text-align:left;padding:0 5px 0 2px;border-right:1px solid var(--mp-line)}
body #form>.f-foot{background:var(--mp-card);margin:0!important;padding:10px 0 12px;z-index:3;border:0}
#form>.f-foot button{min-width:72px;border-radius:var(--ad-radius-s,6px);height:30px}
#form>.f-foot #fSave{background:var(--vscode-button-background)!important;color:var(--vscode-button-foreground)!important}
#form>.f-foot #fSave:hover{background:var(--vscode-button-hoverBackground,var(--vscode-button-background))!important}
#insightsWrap{font-variant-numeric:tabular-nums;display:grid;gap:12px;grid-template-columns:minmax(0,1fr);padding-bottom:14px}
#insightsWrap [hidden],#insightsWrap.hidden{display:none!important}
.mp-title,.ins-hd,.mp-line{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.mp-title,.mp-line{justify-content:space-between}
.mp-title strong{font-size:16px;font-weight:600}
.ins-hd :is(select,allde-select){min-width:0;max-width:min(235px,100%);width:auto}
.ins-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));border:1px solid var(--ad-surface-stroke,color-mix(in srgb,var(--vscode-foreground) 5.5%,transparent));border-radius:var(--ad-radius-m,8px);overflow:hidden;gap:1px;background:var(--mp-line);transition:border-color var(--ad-ease,140ms cubic-bezier(.2,0,0,1))}
.ins-kpis:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.15))}
.ins-kpis:has(>:last-child:nth-child(4)){grid-template-columns:repeat(4,minmax(0,1fr))}
.ins-kpi{background:var(--mp-card);display:grid;gap:5px;padding:12px 14px;font-size:12px;color:var(--mp-muted)}
.ins-kpi b{font-size:21px;color:var(--vscode-foreground);font-weight:600;letter-spacing:-.6px}
#insightsWrap small,.ins-note,.mp-meta{font-size:11.5px;color:var(--mp-muted);line-height:1.6}
.ins-note{margin:-4px 0 1px}
.ins-charts{display:grid;grid-template-columns:1.4fr 1fr;gap:12px}
.mp-panel,#insightsWrap .ins-qcard{min-width:0;background:var(--mp-card);border-radius:var(--ad-radius-l,12px);padding:13px 16px;border:1px solid var(--ad-surface-stroke,color-mix(in srgb,var(--vscode-foreground) 5.5%,transparent));transition:border-color var(--ad-ease,140ms cubic-bezier(.2,0,0,1))}
.mp-panel:hover,#insightsWrap .ins-qcard:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.15))}
.mp-panel>.mp-line{min-height:30px}
.mp-panel .mp-meta{margin:3px 0 2px}
#insightsWrap .mp-panel .mp-seg button{height:23px!important;font-size:11.5px;padding:0 8px!important}
.mp-dot{display:inline-block;background:var(--mp-red);width:7px;height:7px;border-radius:50%;margin:0 2px}
.mp-bars{display:block;overflow:visible;width:100%;height:126px}
.mp-ring button svg{width:9px;height:9px}
.mp-ring>svg{height:auto}
.mp-share{width:54px;height:4px}
#insSearch{background:var(--ad-bg-input,var(--vscode-input-background));color:var(--vscode-input-foreground);border:1px solid var(--ad-line-rest,transparent);padding:0 10px}
#insSearch:hover,#insSearch:focus{outline:none;border-color:var(--mp-focus)}
.mp-bars text,.mp-ring .mp-caption{fill:var(--mp-muted);font-size:11px;font-weight:400}
.mp-bars g:hover{opacity:.7}
.mp-ring{display:flex;align-items:center;gap:4%;min-height:150px;justify-content:center}
.mp-ring>svg{width:33%;max-width:136px;flex:none}
.mp-ring text{fill:var(--vscode-foreground);font-size:23px;font-weight:600}
.mp-ring>div{flex:1;min-width:0}
#insightsWrap .mp-ring button,#insightsWrap .ins-matrix button{color:inherit;background:none;border:0;box-shadow:none;min-width:0;padding:0;height:auto;font-size:inherit;opacity:1}
#insightsWrap .mp-ring button{display:grid;align-items:center;grid-template-columns:auto 1fr auto 46px;gap:8px;width:100%;padding:5px;text-align:left;font-size:12px}
#insightsWrap .mp-ring button:disabled{cursor:default}
#insightsWrap .mp-ring button:hover:enabled{background:var(--mp-track)}
.mp-ring button span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mp-ring button small{text-align:right}
.mp-list-head{margin-top:4px}
#insSearch{width:158px;max-width:100%;margin-left:auto}
.ins-matrix{max-height:430px;overflow:auto;border:1px solid var(--mp-line);border-radius:var(--ad-radius-m,8px)}
.ins-matrix table{width:100%;border-collapse:separate;border-spacing:0;font-size:12px}
.ins-matrix :is(td,th){text-align:right;white-space:nowrap;padding:10px 14px;max-width:315px;overflow:hidden;text-overflow:ellipsis}
.ins-matrix th{position:sticky;z-index:1;top:0;background:var(--mp-card);color:var(--mp-muted);font-weight:500}
.ins-matrix :is(td,th):first-child{text-align:left}
.ins-matrix td{border-top:1px solid var(--mp-line)}
.ins-matrix tr:hover{background:var(--mp-track)}
#insightsWrap .ins-matrix button:hover,#insightsWrap .ins-matrix .mp-link{color:var(--mp-accent)}
.ins-matrix [data-expand]{max-width:100%;display:block;overflow:hidden;text-overflow:ellipsis;text-align:left;white-space:nowrap}
.ins-matrix i{font:16px/12px sans-serif;display:inline-block;color:var(--mp-muted);margin-right:9px}
.ins-matrix [aria-expanded=true] i{transform:rotate(90deg)}
.ins-matrix .quiet{color:var(--mp-muted)}
.mp-bad{color:var(--mp-red)}
.mp-share{margin-right:12px;vertical-align:middle}
.mp-detail-row td{background:var(--mp-card);white-space:normal;max-width:none}
.mp-details{display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:12px;color:var(--mp-muted);padding:6px 0}
.mp-details b{display:block;margin-top:4px;color:var(--vscode-foreground)}
.mp-none{text-align:center;padding:25px;color:var(--mp-muted)}
@media(max-width:1020px){
 .ins-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}
 .ins-charts{grid-template-columns:1.2fr 1fr}
 #insightsWrap .mp-seg button{padding:0 7px!important}
}
@media(max-width:850px){
 .ins-charts{grid-template-columns:1fr}
 .ins-matrix :is(td,th){padding:9px 8px}
 .mp-share{display:none}
}
@media(max-width:680px){
 body #form{padding:12px 10px 0!important;gap:8px}
 #form .catalog-bar{order:3;flex-basis:100%}
 #form .ins-rec-hint{display:none}
 .ins-kpis,.ins-kpis:has(>:last-child:nth-child(4)){grid-template-columns:repeat(2,minmax(0,1fr))}
 .ins-kpi{padding:10px}
 .mp-panel{padding:10px}
 .mp-ring button small{display:none}
 #insightsWrap .mp-ring button{grid-template-columns:auto 1fr auto}
 .ins-hd :is(select,allde-select){max-width:100%;flex:1 1 140px}
}
`;

const OC_INSIGHTS_JS = `
let INS_DAYS=14,INS_DIM="mode",INS_INSTANCE=-1;
let INS_TAB="auto",INS_LOADING=false,INS_ARENA_POOLS=false;
const INS_IC={
  refresh:'<span class="ins-vi" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 8a5.5 5.5 0 1 1-1.5-3.8"/><path d="M13.5 2.4v2.4h-2.4"/></svg></span>',
  chart:'<span class="ins-vi" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><path d="M2 13.5h12M4.5 13.5v-5M8 13.5v-9M11.5 13.5v-7"/></svg></span>',
  cube:'<span class="ins-vi" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><polygon points="8 1.8 13.8 5 13.8 11 8 14.2 2.2 11 2.2 5"/><path d="M2.2 5L8 8.2 13.8 5M8 8.2v6"/></svg></span>'
};

function ocFmtNum(n){
  const v=Number(n)||0;
  if(v>=1e9)return (v/1e9).toFixed(2).replace(/\\.00$/,"")+"B";
  if(v>=1e6)return (v/1e6).toFixed(2).replace(/\\.00$/,"")+"M";
  if(v>=1e3)return (v/1e3).toFixed(1).replace(/\\.0$/,"")+"K";
  return String(Math.round(v));
}
function ocFmtMoney(v,sym){
  if(v===null||v===undefined||!Number.isFinite(Number(v)))return "—";
  const n=Number(v),s=sym||"¥";
  const dec=Math.abs(n)>0&&Math.abs(n)<0.1?4:2;
  return s+n.toFixed(dec);
}
function ocToneByRatio(r){
  if(r===null||r===undefined||!Number.isFinite(r))return "";
  if(r<=0.1)return "err";
  if(r<=0.25)return "warn";
  return "ok";
}
function ocSvgProgress(ratio,cls){
  const pct=Math.max(0,Math.min(100,Math.round((Number(ratio)||0)*100)));
  const tone=ocToneByRatio(ratio);
  return '<svg class="'+(cls||"ins-pbar")+'" viewBox="0 0 100 6" preserveAspectRatio="none"><rect x="0" y="0" width="100" height="6" rx="3" class="ins-pbg"/><rect x="0" y="0" width="'+pct+'" height="6" rx="3" class="ins-pfg '+(tone||"")+'"/></svg>';
}

function ocCurrentAssistant(){
  return state.arenaOverview?.assistants?.[INS_INSTANCE]||state.arenaOverview;
}
function ocRenderArenaBanner(){
  const el=$("arenaBanner");
  if(!el)return;
  const ov=ocCurrentAssistant();
  if(!ov||!ov.installed){
    el.classList.add("hidden");
    el.innerHTML="";
    return;
  }
  el.classList.remove("hidden");
  const hasArenaProv=(state.providers||[]).some(p=>p.insight&&p.insight.recognition&&p.insight.recognition.isArena);
  const pools=Array.isArray(ov.pools)?ov.pools:[];
  const poolHtml=pools.length&&INS_ARENA_POOLS?'<div class="ins-pools">'+pools.map(pl=>{
    const pctTxt=pl.ratio!==null&&pl.ratio!==undefined?Math.round(pl.ratio*100)+"%":"";
    return '<div class="ins-pool"><div class="ins-pool-top"><span class="name">'+esc(pl.label)+'</span><span class="ins-pool-val">'+esc(pl.remain+" / "+pl.total+" "+pl.unit)+'</span></div>'
      +(pl.ratio!==null?ocSvgProgress(pl.ratio,"ins-pbar"):"")
      +'<div class="ins-pool-sub"><span>'+esc(pl.badge||"")+'</span><span>'+esc(pctTxt)+'</span></div></div>';
  }).join("")+'</div>':"";
  el.innerHTML='<div class="ins-bhd">'
    +'<span class="ins-dot'+(ov.online?"":" off")+'"></span>'
    +'<span class="ins-btitle">'+INS_IC.cube+'<span>'+esc(ov.brand||"Arena 模型助手")+'</span></span>'
    +'<span class="ins-pill '+(ov.online?"ok":"warn")+'">'+(ov.online?("运行中 · 127.0.0.1:"+ov.port+(ov.version?" · "+ov.version:"")):"未运行（已识别本地数据目录）")+'</span>'
    +(state.arenaOverview?.assistants?.length>1?'<allde-select id="insInstance" aria-label="切换助手">'+state.arenaOverview.assistants.map((a,i)=>'<option value="'+i+'"'+(a.port===ov.port&&a.brand===ov.brand?' selected':'')+'>'+esc(a.brand)+' · '+esc(a.port)+'</option>').join("")+'</allde-select>':"")
    +'<span class="grow"></span>'
    +(pools.length?'<button class="ghost sm" data-arena-pools="1">'+(INS_ARENA_POOLS?"收起号池":"号池 ("+pools.length+")")+'</button>':'')
    +(OC_VTAB==="insights"?"":'<button class="ghost sm" data-arena-chart="1">用量统计</button>')
    +'<button class="sm primary" data-arena-sync="1">'+(hasArenaProv?"同步助手":"一键接入")+'</button>'
    +'</div>'+poolHtml;
}

function ocAggregateProvidersUsage(provs){
  const byDate=new Map(),byHour=new Map(),byMod=new Map();
  let totalReq=0,totalErr=0,totalTok=0,inTok=0,outTok=0,caTok=0,writeTok=0,todayReq=0,todayTok=0;
  const seen=new Set();
  for(const p of provs){
    const u=p&&p.insight&&p.insight.usage;
    if(!u)continue;
    const id=u.ledgerId||p.baseUrl||p.id;
    if(seen.has(id))continue;
    seen.add(id);
    totalReq+=u.totalRequests||0;totalErr+=u.totalErrors||0;totalTok+=u.totalTokens||0;
    inTok+=u.inputTokens||0;outTok+=u.outputTokens||0;caTok+=u.cachedTokens||0;
    writeTok+=u.cacheWriteTokens||0;
    todayReq+=u.todayRequests||0;todayTok+=u.todayTokens||0;
    for(const d of u.monthDaily||u.daily||[]){
      const cur=byDate.get(d.date)||{date:d.date,requests:0,errors:0,inputTokens:0,outputTokens:0,cachedTokens:0,totalTokens:0};
      cur.requests+=d.requests||0;cur.errors+=d.errors||0;cur.inputTokens+=d.inputTokens||0;cur.outputTokens+=d.outputTokens||0;cur.cachedTokens+=d.cachedTokens||0;cur.totalTokens+=d.totalTokens||0;
      cur.cacheWriteTokens=(cur.cacheWriteTokens||0)+(d.cacheWriteTokens||0);
      byDate.set(d.date,cur);
    }
    for(const h of u.hourly||[]){
      const cur=byHour.get(h.hour)||{hour:h.hour,requests:0,tokens:0};
      cur.requests+=h.requests||0;cur.tokens+=h.tokens||0;cur.errors=(cur.errors||0)+(h.errors||0);
      byHour.set(h.hour,cur);
    }
    for(const m of u.topModels||[]){
      const cur=byMod.get(m.model)||{model:m.model,requests:0,tokens:0,errors:0,inputTokens:0,outputTokens:0,cachedTokens:0};
      for(const k of ["errors","inputTokens","outputTokens","cachedTokens","cacheWriteTokens"])cur[k]=(cur[k]||0)+(m[k]||0);
      cur.requests+=m.requests||0;cur.tokens+=m.tokens||0;
      byMod.set(m.model,cur);
    }
  }
  return {
    totalRequests:totalReq,totalErrors:totalErr,totalTokens:totalTok,inputTokens:inTok,outputTokens:outTok,cachedTokens:caTok,cacheWriteTokens:writeTok,todayRequests:todayReq,todayTokens:todayTok,
    daily:[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)),
    hourly:[...byHour.values()],
    topModels:[...byMod.values()].sort((a,b)=>b.tokens-a.tokens)
  };
}

const insDims={mode:"运行模式",model:"实际模型",requested:"请求模型",kind:"模型类型",group:"路由组",protocol:"协议",scope:"授权分类",status:"状态码",outcome:"结果",transport:"传输"};
const insColors=["var(--mp-blue)","var(--vscode-charts-green,#89d185)","var(--vscode-charts-purple,#b180d7)","var(--vscode-charts-orange,#d18616)","var(--vscode-charts-yellow,#cca700)"];
let insMode="",insChart="requests",insOrder="requests",insQuery="",insView="overview",insFail=false,insAsc=false;
function insMs(n){return n==null?"—":n>=1000?(n/1000).toFixed(2)+" s":n+" ms";}
function insRate(r){return r.requests?(100-100*(r.errors||0)/r.requests).toFixed(1)+"%":"—";}
function insCost(r){return r.priced?"$"+r.cost.toFixed(4)+(r.priced<r.requests?" *":""):"—";}
function insN(n){return n==null?"—":Number(n).toLocaleString("zh-CN");}
function insMetric(r,key){
  if(key==="tokens")return r.requests&&r.requests===r.missingUsage?null:r.tokens??(r.input+r.output);
  if(key==="rate")return r.requests?1-r.errors/r.requests:null;
  if(key==="cost"&&!r.priced)return null;
  return r[key];
}
function insSelect(id,label,values,current){
  return '<allde-select id="'+id+'" aria-label="'+label+'">'+values.map(([value,title])=>'<option value="'+esc(value)+'"'+(current===value?" selected":"")+'>'+esc(title)+'</option>').join("")+'</allde-select>';
}
function insSeg(attr,values,value){
  return '<div class="mp-seg">'+values.map(([id,name])=>'<button type="button" data-'+attr+'="'+esc(id)+'" aria-pressed="'+(id===value)+'">'+esc(name)+'</button>').join("")+'</div>';
}
function insTrend(series,metric,full){
  const opts=[["requests","请求"],["tokens","Token"],["errors","失败"],...(full?[["p95","首字"],["cost","费用"]]:[])];
  const vals=series.map(d=>insMetric(d,metric)),peak=vals.some(n=>n!=null)?Math.max(0,...vals.map(n=>n||0)):null;
  const fmt=n=>n==null?"—":metric==="p95"?insMs(n):metric==="cost"?"$"+n.toFixed(4):ocFmtNum(n);
  let ticks="";
  const bars=series.map((r,i)=>{
    const x=100*(i+.5)/series.length,v=vals[i];
    const h=peak&&v?Math.max(2,v/peak*94):0;
    const fail=metric==="requests"&&v?h*r.errors/v:0;
    const width=Math.min(8,63/series.length);
    const tip=[r.label,insN(r.requests)+" 次请求",insN(r.errors)+" 次失败",(insMetric(r,"tokens")==null?"未上报用量":insN(insMetric(r,"tokens"))+" Token"),full?"首字 P95 "+insMs(r.p95)+" · "+insCost(r):""].filter(Boolean).join("  ·  ");
    const label=r.label.length===10?r.label.slice(5):r.label;
    if(i===0||i===series.length-1||(i%Math.ceil(series.length/6)===0&&i<series.length-2))ticks+='<text x="'+x+'%" y="119" text-anchor="'+(!i?"start":i===series.length-1?"end":"middle")+'">'+esc(label)+'</text>';
    const rect=(height,y,fill)=>'<rect x="'+(x-width/2)+'%" y="'+y+'" width="'+width+'%" height="'+height+'" rx="2" fill="'+fill+'"/>';
    return '<g data-ad-tip="'+esc(tip)+'" aria-label="'+esc(tip)+'">'+rect(99,1,"transparent")+rect(h,100-h,metric==="errors"?"var(--mp-red)":"var(--mp-blue)")+(fail?rect(fail,100-h,"var(--mp-red)"):"")+'</g>';
  }).join("");
  return '<section class="mp-panel"><div class="mp-line"><strong>用量趋势</strong>'+insSeg("metric",opts,metric)+'</div><div class="mp-meta">峰值 '+esc(fmt(peak))+(metric==="requests"?'　<i class="mp-dot"></i> 失败请求':"")+'</div><svg class="mp-bars" width="100%" height="126" role="img" aria-label="用量趋势">'+[6,53,100].map(y=>'<line x1="0" x2="100%" y1="'+y+'" y2="'+y+'" stroke="var(--mp-line)"/>').join("")+bars+ticks+'</svg></section>';
}
function insRing(rows,mode){
  const sorted=rows.filter(r=>r.requests).sort((a,b)=>b.requests-a.requests);
  const sum=sorted.reduce((n,r)=>n+r.requests,0);
  const shown=sorted.slice(0,4);
  if(sorted.length>4)shown.push({label:"其他 "+(sorted.length-4)+" 项",requests:sorted.slice(4).reduce((n,r)=>n+r.requests,0)});
  let arc="",offset=0;
  const legend=shown.map((r,j)=>{
    const pct=r.requests*100/sum,color=insColors[j];
    const arcTip=r.label+" · "+insN(r.requests)+" 次";
    arc+='<circle cx="60" cy="60" r="49" pathLength="100" fill="none" stroke="'+color+'" stroke-width="13" stroke-dasharray="'+Math.max(.04,pct-Math.min(pct*.12,.55))+' 100" stroke-dashoffset="'+(-offset)+'" transform="rotate(-90 60 60)" data-ad-tip="'+esc(arcTip)+'" aria-label="'+esc(arcTip)+'"/>';
    offset+=pct;
    return '<button '+(mode&&r.key?'data-scope="'+esc(r.key)+'"':'disabled')+' title="'+esc(r.label)+'"><svg width="9" height="9"><circle cx="4.5" cy="4.5" r="4" fill="'+color+'"/></svg><span>'+esc(r.label)+'</span><b>'+insN(r.requests)+'</b><small>'+(pct<.1?"&lt;0.1":pct.toFixed(1))+'%</small></button>';
  }).join("");
  return '<section class="mp-panel"><div class="mp-line"><strong>'+(mode?"模式分布":"模型分布")+'</strong><small>按请求量</small></div><div class="mp-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="49" fill="none" stroke="var(--mp-line)" stroke-width="13"/>'+arc+'<text x="60" y="59" text-anchor="middle">'+sorted.length+'</text><text x="60" y="75" text-anchor="middle" class="mp-caption">'+(mode?"活跃模式":"活跃模型")+'</text></svg><div>'+ (legend||"暂无调用")+'</div></div></section>';
}
function insDetails(r,full){
  const fields=[["输入",insN(r.input)],["输出",insN(r.output)],["缓存读",insN(r.read)],["缓存写",insN(r.write)]];
  if(full)fields.push(["首字中位数",insMs(r.p50)],["总耗时 P95",insMs(r.elapsed)],["重试",insN(r.retries)],["流式",insN(r.stream)],["零用量",insN(r.missingUsage)],["已计价",insN(r.priced)+" / "+insN(r.requests)]);
  return '<div class="mp-details">'+fields.map(([k,v])=>'<span>'+k+'<b>'+esc(v)+'</b></span>').join("")+'</div>';
}
function insTable(rows,full,summary){
  const heads=[["label",full?insDims[INS_DIM]:"本地模型 · 累计"],["requests","请求量"],["tokens","Token"],["rate","成功率"],["errors","失败"],...(full?[["p95","首字 P95"],["cost","费用"]]:[])];
  if(!heads.some(([k])=>k===insOrder))insOrder="requests";
  const data=rows.slice().sort((a,b)=>{
    const x=insMetric(a,insOrder),y=insMetric(b,insOrder);
    if(x==null||y==null)return (x==null)-(y==null);
    return (insAsc?1:-1)*(typeof x==="string"?x.localeCompare(y,"zh-CN"):x-y);
  });
  const thead=heads.map(([key,title])=>'<th><button data-sort="'+key+'">'+title+(insOrder===key?(insAsc?" ↑":" ↓"):"")+'</button></th>').join("");
  const trs=data.map((r,j)=>{
    const count=insMetric(r,"tokens"),w=summary.requests?100*r.requests/summary.requests:0;
    const meter='<svg class="mp-share" width="54" height="4"><rect width="100%" height="4" rx="2" fill="var(--mp-line)"/><rect width="'+(r.requests?Math.max(w,2):0)+'%" height="4" rx="2" fill="var(--mp-blue)"/></svg>';
    const extra=full&&INS_DIM==="mode"&&r.requests&&!insMode?'<button class="mp-link" data-scope="'+esc(r.key)+'">仅查看此模式 ›</button>':"";
    return '<tr class="mp-record'+(!r.requests?' quiet':'')+'" data-match="'+esc(r.label.toLowerCase())+'"><td><button data-expand="'+j+'" aria-expanded="false" title="'+esc(r.label)+'"><i>›</i>'+esc(r.label)+'</button></td><td>'+meter+insN(r.requests)+'</td><td title="'+(count==null?'未上报用量':insN(count))+'">'+(r.requests&&r.missingUsage!==r.requests?ocFmtNum(count):"—")+'</td><td>'+insRate(r)+'</td><td class="'+(r.errors?"mp-bad":"")+'">'+insN(r.errors)+'</td>'+(full?'<td>'+insMs(r.p95)+'</td><td>'+insCost(r)+'</td>':"")+'</tr><tr hidden class="mp-detail-row"><td colspan="'+heads.length+'">'+insDetails(r,full)+extra+'</td></tr>';
  }).join("");
  return '<div class="ins-matrix"><table><thead><tr>'+thead+'</tr></thead><tbody>'+trs+'</tbody></table><div class="mp-none" '+(rows.length?"hidden":"")+'>暂无匹配记录</div></div>';
}
function insRecent(items,modeLabels){
  const data=items.filter(it=>!insFail||it.fail);
  return '<div class="mp-line"><strong>最近请求</strong>'+insSeg("logfilter",[["any","近期"],["failed","仅失败"]],insFail?"failed":"any")+'</div><div class="ins-matrix"><table><thead><tr>'+["时间","模式","实际模型","状态","Token","首字","总耗时"].map(t=>'<th>'+t+'</th>').join("")+'</tr></thead><tbody>'+data.map(it=>'<tr><td>'+esc(it.time.slice(5))+'</td><td>'+esc(modeLabels.get(it.mode)||it.mode)+'</td><td title="'+esc("请求模型 "+it.request+" · "+it.attempts+" 次尝试")+'">'+esc(it.model)+'</td><td class="'+(it.fail?"mp-bad":"")+'">'+(it.status||"—")+(it.fail?" 失败":"")+'</td><td>'+(it.tokens?ocFmtNum(it.tokens):"—")+'</td><td>'+insMs(it.first)+'</td><td>'+insMs(it.ms)+'</td></tr>').join("")+'</tbody></table>'+(!data.length?'<div class="mp-none">暂无匹配的近期请求</div>':"")+'</div>';
}
function insFilter(){
  let matches=0;
  const wrap=$("insightsWrap");
  for(const row of wrap.querySelectorAll(".mp-record")){
    row.hidden=!row.dataset.match.includes(insQuery.toLowerCase().trim());
    if(!row.hidden)matches++;
    row.nextElementSibling.hidden=row.hidden||row.querySelector("button").getAttribute("aria-expanded")!=="true";
  }
  const empty=wrap.querySelector(".mp-none");
  if(empty)empty.hidden=matches>0;
}
function ocRenderInsightsPanel(){
  const wrap=$("insightsWrap");
  if(!wrap||OC_VTAB!=="insights")return;
  const provs=state.providers||[],ov=ocCurrentAssistant();
  wrap.classList.remove("hidden");
  const sources=[["all","AllDe 本地汇总"],...(ov?.installed?[["arena",(ov.brand||"Arena")+" · 网关"]]:[]),...provs.map(p=>[p.id,p.name+" · 本地"])];
  const activeTab=sources.some(([id])=>id===INS_TAB)?INS_TAB:ov?.installed?"arena":"all";
  const target=provs.find(p=>p.id===activeTab);
  const gateway=activeTab==="arena"?ov?.gateway:null;
  const base=gateway?.reports?.[INS_DAYS];
  if(insMode&&!Object.hasOwn(base?.byMode||{},insMode)){insMode="";INS_DIM="mode";insQuery="";}
  const report=insMode?base.byMode[insMode]:base;
  const modes=(base?.mode||[]).filter(r=>r.requests);
  const u=target?.insight?.usage||ocAggregateProvidersUsage(provs);
  const daily=(u.monthDaily||u.daily||[]).slice(-INS_DAYS);
  const labels=new Map(modes.map(r=>[r.key,r.label]));
  const selectMode=base?insSelect("insMode","运行模式",[["","所有模式"],...labels],insMode):"";
  const header='<div class="ins-hd">'+insSelect("insSource","数据来源",sources,activeTab)+selectMode
    +insSeg("days",[[1,"今天"],[7,"7 天"],[14,"14 天"],[30,"30 天"]],INS_DAYS)
    +'<span class="grow"></span><button class="sm" data-qprobe="1" title="刷新用量和额度">'+INS_IC.refresh+(INS_LOADING?"刷新中…":"刷新")+'</button></div>';
  const series=report?.series||(INS_DAYS===1?(u.hourly||[]).filter(h=>parseInt(h.hour,10)<=new Date().getHours()).map(h=>({...h,label:h.hour})):daily.map(d=>({...d,label:d.date,tokens:d.totalTokens})));
  const sum=k=>daily.reduce((n,d)=>n+(d[k]||0),0);
  const r=report?.summary||{requests:sum("requests"),errors:sum("errors"),tokens:sum("totalTokens"),input:sum("inputTokens"),output:sum("outputTokens"),read:sum("cachedTokens"),write:sum("cacheWriteTokens")};
  const kpi=(k,v,sub,tip)=>'<div class="ins-kpi" title="'+esc(tip||sub)+'"><span>'+k+'</span><b>'+esc(v)+'</b><small>'+esc(sub)+'</small></div>';
  const kpis='<div class="ins-kpis">'+kpi("请求量",insN(r.requests),"今日 "+insN(report?(INS_DAYS===1?r.requests:series.at(-1)?.requests):daily.at(-1)?.requests??u.todayRequests??0)+" 次")
    +kpi("成功率",insRate(r),"失败 "+r.errors+" 次"+(report?" · 重试 "+r.retries+" 次":""))
    +kpi("总 Token",r.requests&&r.missingUsage===r.requests?"—":ocFmtNum(insMetric(r,"tokens")),"输入 "+ocFmtNum(r.input)+" · 输出 "+ocFmtNum(r.output),insN(insMetric(r,"tokens"))+" Token")
    +kpi("缓存读取",ocFmtNum(r.read),"写入 "+ocFmtNum(r.write))
    +(report?kpi("首字 P95",insMs(r.p95),"中位数 "+insMs(r.p50))+kpi("已知费用",insCost(r),"已计价 "+r.priced+" / "+r.requests):"")+'</div>';
  const rows=report?report[INS_DIM]:(u.topModels||[]).map(m=>({...m,label:m.model,input:m.inputTokens||0,output:m.outputTokens||0,read:m.cachedTokens||0,write:m.cacheWriteTokens||0}));
  if(!report&&["p95","cost"].includes(insChart))insChart="requests";
  if(!report&&insView==="recent")insView="overview";
  const tabs=insSeg("view",[["overview","用量分析"],...(report?[["recent","请求记录"]]:[]),["quota","额度与号池"]],insView);
  const dims=report?insSeg("dim",Object.entries(insDims),INS_DIM):"";
  const notes=report?("网关 · "+(insMode?labels.get(insMode):"所有客户端")+"　流式 "+r.stream+" 次　"+r.missingUsage+" 次零用量或未上报　总耗时 P95 "+insMs(r.elapsed)+(r.priced&&r.priced<r.requests?"　* 仅部分请求有价格":"")+(gateway.skipped?"　跳过 "+gateway.skipped+" 条异常记录或文件":"")):"本地用量按接口地址去重。模型分布和明细采用账本保留的累计记录。";
  const qCards=provs.map(p=>{
    const ins=p.insight||{},rec=ins.recognition||{},q=ins.quota,u=ins.usage||{};
    let mainVal="本地统计",freeSub="",metaL=rec.badge||"自定义 API",metaR="",ratio=null;
    if(q&&q.mode==="arena"){
      if(q.scopedPool){
        mainVal="剩余 "+q.scopedPool.remain+" / "+q.scopedPool.total+" "+q.scopedPool.unit;
        ratio=q.scopedPool.ratio;
        freeSub=q.scopedPool.badge||"";
      }else if(q.callerBudget){
        const cb=q.callerBudget,lim=cb.dailyLimit||cb.weeklyLimit||cb.monthlyLimit,used=cb.dailyLimit?cb.dailyUsed:cb.weeklyLimit?cb.weeklyUsed:cb.monthlyUsed;
        mainVal=lim>0?("剩余 "+ocFmtNum(Math.max(0,lim-used))+" tok"):"调用方无上限";
        freeSub=cb.name+" · "+cb.scopeLabel;
        if(lim>0)ratio=Math.max(0,Math.min(1,(lim-used)/lim));
      }else{
        const fp=(q.pools||[]).filter(x=>x.remain>0);
        mainVal=q.online?"网关在线 :"+q.port:"网关离线";
        freeSub=fp.length?fp.slice(0,2).map(x=>x.label+" "+x.remain).join(" · "):"多号池聚合";
      }
      metaR="今日 "+(q.today?.requests||0)+" 次";
    }else if(q&&q.ok){
      const keyUnlOnly=q.keyUnlimited&&(q.remaining===null||q.remaining===void 0);
      mainVal=q.unlimited?"无限额度":keyUnlOnly?"密钥不限额":("余额 "+ocFmtMoney(q.remaining,q.symbol));
      if(Number(q.freeRemaining)>0)freeSub="赠送/免费 "+ocFmtMoney(q.freeRemaining,q.symbol);
      else if(keyUnlOnly)freeSub=(q.used!=null&&Number.isFinite(Number(q.used))?"已用 "+ocFmtMoney(q.used,q.symbol)+" · ":"")+"以站点账户余额为准";
      else if(q.isFreeTier)freeSub="Free Tier 免费层";
      else if(Number(q.paidRemaining)>0)metaR="充值 "+ocFmtMoney(q.paidRemaining,q.symbol);
      if(q.total>0&&q.remaining!==null)ratio=Math.max(0,Math.min(1,q.remaining/q.total));
      if(q.usageDaily!==null&&q.usageDaily!==undefined)metaR="今日 $"+Number(q.usageDaily).toFixed(3);
    }else if(u.rateLimits&&(u.rateLimits.reqRemaining!==undefined||u.rateLimits.tokRemaining!==undefined)){
      const rl=u.rateLimits;
      mainVal=rl.reqRemaining!==undefined?("余量 "+rl.reqRemaining+"/"+(rl.reqLimit||"?")+" 次"):("余量 "+ocFmtNum(rl.tokRemaining)+" tok");
      if(rl.reqLimit>0&&rl.reqRemaining!==undefined)ratio=rl.reqRemaining/rl.reqLimit;
      metaR="响应头实时配额";
    }else{
      mainVal=u.totalRequests>0?("已调用 "+ocFmtNum(u.totalRequests)+" 次"):(rec.isLocal?"本地免计费":"待首次调用/查余");
      if(rec.freeQuotaNote)freeSub="支持免费额度/体验层";
      metaR=u.totalTokens>0?(ocFmtNum(u.totalTokens)+" tok"):"";
    }
    return '<div class="ins-qcard'+(activeTab===p.id?" sel":"")+'" data-qpick="'+esc(p.id)+'" title="点击切换该提供商的用量趋势图">'
      +'<div class="ins-qtop"><span class="name">'+esc(p.name)+'</span><button class="mu-ib" data-qone="'+esc(p.id)+'" title="刷新该提供商余额/配额">'+INS_IC.refresh+'</button></div>'
      +'<div class="ins-qmain"><span>'+esc(mainVal)+'</span>'+(freeSub?'<span class="ins-qfree">'+esc(freeSub)+'</span>':'')+'</div>'
      +(ratio!==null?ocSvgProgress(ratio,"ins-pbar"):"")
      +'<div class="ins-qmeta"><span>'+esc(metaL)+'</span><span>'+esc(metaR)+'</span></div></div>';
  }).join("");

  const overview=insView==="overview",quota=insView==="quota";
  const bar='<div class="mp-title"><strong>统计</strong>'+tabs+'</div>';
  const poolCards=(ov?.pools||[]).map(p=>'<div class="ins-qcard"><div class="ins-qtop">'+esc(p.label)+'</div><div class="ins-qmain">'+esc(p.remain+" / "+p.total+" "+p.unit)+'</div>'+ocSvgProgress(p.ratio,"ins-pbar")+'<div class="mp-meta">'+esc(p.badge||"")+'</div></div>').join("");
  const focus=wrap.contains(document.activeElement)?document.activeElement?.id:"";
  const oldScroll=wrap.querySelector(".ins-matrix")?.scrollTop||0;
  wrap.classList.add("open");
  wrap.innerHTML=bar+(quota?'<div class="mp-line"><strong>提供商额度</strong><button data-qprobe="1">'+(INS_LOADING?"刷新中…":"刷新额度")+'</button></div><div class="ins-qgrid">'+(qCards||"暂无提供商")+'</div>'+(poolCards?'<strong>助手号池</strong><div class="ins-qgrid">'+poolCards+'</div>':"")
    :header+kpis+'<div class="ins-note">'+esc(notes)+'</div>'+(overview?
      '<div class="ins-charts">'+insTrend(series,insChart,!!report)+insRing(report?(insMode?report.model:report.mode):rows,!!report&&!insMode)+'</div>'
      +'<div class="mp-line mp-list-head">'+dims+'<input type="search" id="insSearch" aria-label="筛选明细" placeholder="筛选明细" value="'+esc(insQuery)+'"></div>'
      +insTable(rows,!!report,report?r:{requests:rows.reduce((n,m)=>n+m.requests,0)})
      :'<div class="ins-note">所选周期最近 100 条中符合条件的请求，按时间倒序显示。</div>'+insRecent((base?.recent||[]).filter(it=>!insMode||it.mode===insMode),labels)));
  if(overview)insFilter();
  if(focus)$(focus)?.focus({preventScroll:true});
  if(oldScroll&&wrap.querySelector(".ins-matrix"))wrap.querySelector(".ins-matrix").scrollTop=oldScroll;
}

function ocDecorateProviderRows(){
  const L=$("list");
  if(!L)return;
  for(const row of L.querySelectorAll(".mu-row[data-edit]")){
    const pid=row.dataset.edit;
    const p=(state.providers||[]).find(x=>x.id===pid);
    if(!p)continue;
    const acts=row.querySelector(".mu-acts2");
    if(acts&&!acts.querySelector("[data-qrefresh]")){
      const btn=document.createElement("button");
      btn.className="mu-ib";
      btn.dataset.qrefresh=pid;
      btn.title="刷新余额 / 剩余额度";
      btn.innerHTML='<svg viewBox="0 0 16 16"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.8h-2.8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      acts.insertBefore(btn,acts.firstChild);
    }
  }
}

function ocInitFormPresets(){
  const form=$("form");
  if(!form||$("fPresets"))return;
  const titleEl=$("formTitle");
  const bar=document.createElement("allde-select");
  bar.id="fPresets";
  bar.setAttribute("aria-label","快捷填入");
  bar.className="ins-presets";
  titleEl.insertAdjacentElement("afterend",bar);

  const hint=document.createElement("div");
  hint.id="fRecHint";
  hint.className="ins-rec-hint hidden";
  titleEl.insertAdjacentElement("afterend",hint);

  bar.addEventListener("change",()=>{
    const pr=(state.quickPresets||[]).find(x=>x.id===bar.value);
    bar.value="";
    if(!pr)return;
    let url=pr.baseUrl;
    if(pr.id==="arena-companion"&&state.arenaOverview&&state.arenaOverview.baseUrl)url=state.arenaOverview.baseUrl;
    if(!$("fName").value.trim()||!editing)$("fName").value=pr.name;
    $("fUrl").value=url;
    $("fProto").value=pr.protocol||"openai-chat-completions";
    ocUpdateFormHint();
    $("fKey").focus();
  });

  const onInput=()=>ocUpdateFormHint();
  $("fUrl").addEventListener("input",onInput);
  $("fKey").addEventListener("input",onInput);
}

function ocRenderFormPresets(){
  ocInitFormPresets();
  const bar=$("fPresets");
  if(!bar)return;
  const presets=state.quickPresets||[];
  bar.hidden=!presets.length;
  bar.innerHTML='<option value="">快捷填入…</option>'+presets.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join("");
  ocUpdateFormHint();
}

function ocUpdateFormHint(){
  const el=$("fRecHint");
  if(!el)return;
  const u=($("fUrl")?.value||"").trim();
  const k=($("fKey")?.value||"").trim();
  if(!u&&!k){el.classList.add("hidden");return;}
  let badge="",note="",proto="";
  const lowK=k.toLowerCase();
  if(lowK.startsWith("sk-arena-")||/:18426(?:\\b|\\\/|$)/.test(u)){
    badge="Arena 模型助手";
    note="支持自动读取全部模型能力、价格、思考档位与本地账号池剩余额度/免费积分";
    proto="openai-chat-completions";
  }else{
    const hit=(state.quickPresets||[]).find(p=>{try{return new URL(p.baseUrl).hostname===new URL(u).hostname;}catch{return false;}});
    if(hit){badge=hit.name;note=hit.hint||"";proto=hit.protocol||"";}
  }
  if(!badge){el.classList.add("hidden");return;}
  if(!editing&&proto&&$("fProto")&&$("fProto").value!==proto&&!$("fProto").dataset.userTouched){
    $("fProto").value=proto;
  }
  el.classList.remove("hidden");
  el.textContent=badge+" · 已识别";
  el.title=note;
}

(function ocBootInsights(){
  const origRender=typeof render==="function"?render:null;
  if(origRender){
    render=function(){
      origRender();
      try{ocDecorateProviderRows();}catch(_){}
      try{ocRenderArenaBanner();}catch(_){}
      try{ocRenderInsightsPanel();}catch(_){}
      try{ocRenderFormPresets();}catch(_){}
    };
  }
  const origOpenForm=typeof openForm==="function"?openForm:null;
  if(origOpenForm){
    openForm=function(p){
      if($("fProto"))delete $("fProto").dataset.userTouched;
      origOpenForm(p);
      ocRenderFormPresets();
    };
  }
  $("fProto")?.addEventListener("change",()=>{if($("fProto"))$("fProto").dataset.userTouched="1";});

  $("list")?.addEventListener("click",e=>{
    const qb=e.target.closest&&e.target.closest("[data-qrefresh]");
    if(!qb)return;
    e.stopImmediatePropagation();
    e.preventDefault();
    INS_LOADING=true;
    ocRenderInsightsPanel();
    vs.postMessage({type:"queryQuota",id:qb.dataset.qrefresh,force:true,probeRelay:true});
  },true);

  $("arenaBanner")?.addEventListener("click",e=>{
    if(e.target.closest("[data-arena-sync]")){
      const ov=ocCurrentAssistant();
      vs.postMessage({type:"arenaQuickConnect",brand:ov?.brand||"",port:ov?.port||0});
    }else if(e.target.closest("[data-arena-pools]")){
      INS_ARENA_POOLS=!INS_ARENA_POOLS;
      ocRenderArenaBanner();
    }else if(e.target.closest("[data-arena-chart]")){
      INS_TAB="arena";insView="overview";insMode="";insQuery="";
      if(typeof window.ocSetViewTab==="function")window.ocSetViewTab("insights");
      ocRenderInsightsPanel();
      $("insightsWrap")?.scrollIntoView({behavior:"smooth",block:"nearest"});
    }
  });

  $("arenaBanner")?.addEventListener("change",e=>{
    if(e.target.id==="insInstance"){INS_INSTANCE=Number(e.target.value);INS_TAB="arena";ocRenderArenaBanner();ocRenderInsightsPanel();}
  });
  $("insightsWrap")?.addEventListener("input",e=>{
    if(e.target.id==="insSearch"){insQuery=e.target.value;insFilter();}
  });
  $("insightsWrap")?.addEventListener("change",e=>{
    if(e.target.id==="insSearch")return;
    if(e.target.id==="insMode"){insMode=e.target.value;INS_DIM=insMode?"model":"mode";insQuery="";}
    if(e.target.id==="insSource"){insMode="";insQuery="";INS_DIM="mode";INS_TAB=e.target.value;}
    ocRenderInsightsPanel();
  });
  $("insightsWrap")?.addEventListener("click",e=>{
    const b=e.target.closest("button");
    if(b){
      const d=b.dataset;
      if(d.expand!=null){
        const tr=b.closest("tr").nextElementSibling;
        tr.hidden=!tr.hidden;b.setAttribute("aria-expanded",String(!tr.hidden));return;
      }
      if(d.sort){insAsc=insOrder===d.sort?!insAsc:d.sort==="label";insOrder=d.sort;}
      else if(d.days)INS_DAYS=Number(d.days);
      else if(d.dim){INS_DIM=d.dim;insQuery="";}
      else if(d.metric)insChart=d.metric;
      else if(d.view)insView=d.view;
      else if(d.logfilter)insFail=d.logfilter==="failed";
      else if(d.scope){insMode=d.scope;INS_DIM="model";insQuery="";window.scrollTo(0,0);}
      if(d.sort||d.days||d.dim||d.metric||d.view||d.logfilter||d.scope){
        const table=$("insightsWrap").querySelector(".ins-matrix");if(table)table.scrollTop=0;
        ocRenderInsightsPanel();return;
      }
    }
    const qOne=e.target.closest("[data-qone]");
    if(qOne){
      e.stopPropagation();
      INS_LOADING=true;
      ocRenderInsightsPanel();
      vs.postMessage({type:"queryQuota",id:qOne.dataset.qone,force:true,probeRelay:true});
      return;
    }
    const qPick=e.target.closest("[data-qpick]");
    if(qPick){
      insView="overview";insQuery="";INS_TAB=qPick.dataset.qpick;
      ocRenderInsightsPanel();
      return;
    }
    if(e.target.closest("[data-qprobe]")&&!INS_LOADING){
      INS_LOADING=true;
      ocRenderInsightsPanel();
      vs.postMessage({type:"queryAllQuotas",force:true,probeRelay:true});
      return;
    }
  });

  window.addEventListener("message",({data:d})=>{
    if(d&&d.type==="state"){
      INS_LOADING=false;
      ocRenderInsightsPanel();
    }
  });
})();
`;

export { OC_INSIGHTS_CSS, OC_INSIGHTS_JS };
