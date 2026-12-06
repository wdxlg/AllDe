// AllDe provider-insights-ui-20261130:
// 提供商管理面板（allde.providers）内置的「额度、免费配额、模型助手号池与 SVG 用量图表」前端样式与渲染脚本。
// 严格遵循 Webview Nonce CSP：不使用任何内联 style="" 或 on*="" 属性；所有进度条与统计图均采用原生 SVG 属性绘制。

const OC_INSIGHTS_CSS = `
.ins-vi{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;flex:none;vertical-align:-2px}
.ins-vi svg{width:14px;height:14px;display:block}
.ins-banner{border:1px solid var(--bd);border-radius:4px;padding:8px 12px;margin-bottom:10px;background:var(--bg2)}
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
.ins-pool{border:1px solid var(--bd);border-radius:4px;padding:7px 9px;background:var(--vscode-editor-background)}
.ins-pool-top{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px}
.ins-pool-val{font-weight:600;font-variant-numeric:tabular-nums;font-size:12px}
.ins-pool-sub{font-size:11px;color:var(--vscode-descriptionForeground);margin-top:3px;display:flex;justify-content:space-between;gap:6px}
.ins-pbar{display:block;width:100%;height:3px;margin-top:5px;border-radius:1.5px;overflow:hidden}
.ins-pbg{fill:color-mix(in srgb,var(--vscode-foreground) 11%,transparent)}
.ins-pfg{fill:var(--vscode-charts-blue,#3794ff)}
.ins-pfg.ok{fill:var(--vscode-charts-green,#3fb950)}
.ins-pfg.warn{fill:var(--vscode-editorWarning-foreground,#cca700)}
.ins-pfg.err{fill:var(--vscode-errorForeground,#f85149)}

.ins-wrap{border:1px solid var(--bd);border-radius:4px;padding:8px 12px;margin-top:12px;background:var(--bg2)}
.ins-wrap.open{padding:11px 13px}
.ins-hd{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:24px}
.ins-wrap.open .ins-hd{margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--bd)}
.ins-tabs{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-bottom:10px}
.ins-tab{font-size:11.5px;padding:2px 8px;border-radius:3px;border:1px solid var(--bd);background:transparent;color:var(--vscode-descriptionForeground);cursor:pointer}
.ins-tab:hover{background:var(--hv);color:var(--vscode-foreground)}
.ins-tab.on{background:color-mix(in srgb,var(--vscode-button-background) 14%,transparent);border-color:var(--vscode-focusBorder,var(--vscode-button-background));color:var(--vscode-foreground);font-weight:600}

.ins-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:6px;margin-bottom:10px}
.ins-kpi{border:1px solid var(--bd);border-radius:4px;padding:8px 10px;background:var(--vscode-editor-background)}
.ins-kpi-k{font-size:11px;color:var(--vscode-descriptionForeground)}
.ins-kpi-v{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;margin-top:2px}
.ins-kpi-s{font-size:11px;color:var(--vscode-descriptionForeground);margin-top:2px}

.ins-qgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px;margin-bottom:10px}
.ins-qcard{border:1px solid var(--bd);border-radius:4px;padding:8px 10px;background:var(--vscode-editor-background);cursor:pointer;transition:border-color .12s}
.ins-qcard:hover{border-color:color-mix(in srgb,var(--vscode-foreground) 26%,transparent)}
.ins-qcard.sel{border-color:var(--vscode-focusBorder)}
.ins-qtop{display:flex;align-items:center;gap:6px;justify-content:space-between}
.ins-qmain{font-size:13.5px;font-weight:600;font-variant-numeric:tabular-nums;margin-top:4px;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.ins-qfree{font-size:11px;color:var(--vscode-charts-green,#3fb950)}
.ins-qmeta{font-size:11px;color:var(--vscode-descriptionForeground);margin-top:3px;display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap}

.ins-charts{display:grid;grid-template-columns:1.35fr 1fr;gap:8px}
@media (max-width:780px){.ins-charts{grid-template-columns:1fr}}
.ins-cbox{border:1px solid var(--bd);border-radius:4px;padding:9px 11px;background:var(--vscode-editor-background)}
.ins-chd{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;font-size:12px}
.ins-ctitle{font-weight:600;color:var(--vscode-foreground)}
.ins-leg{display:flex;align-items:center;gap:9px;font-size:11px;color:var(--vscode-descriptionForeground);flex-wrap:wrap}
.ins-lg{display:inline-flex;align-items:center;gap:4px}
.ins-svg{display:block;width:100%;height:auto;overflow:visible}
.ins-gridline{stroke:color-mix(in srgb,var(--vscode-foreground) 9%,transparent);stroke-width:1}
.ins-axis{fill:var(--vscode-descriptionForeground);font-size:10px;font-variant-numeric:tabular-nums}
.ins-bar-in{fill:var(--vscode-charts-blue,#3794ff);opacity:.85}
.ins-bar-out{fill:var(--vscode-charts-purple,#b180d7);opacity:.85}
.ins-bar-cache{fill:var(--vscode-charts-green,#3fb950);opacity:.75}
.ins-bar-group:hover rect{opacity:1}
.ins-area{fill:color-mix(in srgb,var(--vscode-charts-blue,#3794ff) 14%,transparent)}
.ins-line{fill:none;stroke:var(--vscode-charts-blue,#3794ff);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.ins-pt{fill:var(--vscode-charts-blue,#3794ff)}
.ins-mbar{fill:color-mix(in srgb,var(--vscode-charts-blue,#3794ff) 72%,transparent)}
.ins-mlbl{fill:var(--vscode-foreground);font-size:11px}
.ins-mval{fill:var(--vscode-descriptionForeground);font-size:10.5px;font-variant-numeric:tabular-nums}

.mu-qstrip{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:5px;font-size:11px}
.mu-pbar-inline{width:56px;height:3px;display:inline-block;vertical-align:middle}
.ins-presets{grid-column:1 / -1;display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin:2px 0 6px;padding-bottom:8px;border-bottom:1px solid var(--bd)}
.ins-preset{font-size:11.5px;line-height:20px;padding:1px 8px;border-radius:3px;background:var(--vscode-editor-background);border:1px solid var(--bd)}
.ins-preset:hover{border-color:var(--vscode-focusBorder)}
.ins-rec-hint{grid-column:1 / -1;margin-top:4px;padding:5px 9px;border-radius:4px;border:1px solid color-mix(in srgb,var(--vscode-textLink-foreground,#3794ff) 30%,var(--bd));background:color-mix(in srgb,var(--vscode-textLink-foreground,#3794ff) 6%,transparent);font-size:11.5px;color:var(--vscode-foreground);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
`;

const OC_INSIGHTS_JS = `
let INS_TAB="auto",INS_RANGE="14d",INS_COLLAPSED=true,INS_LOADING=false,INS_ARENA_POOLS=false;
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

function ocQuotaSummaryParts(p){
  const ins=p&&p.insight||{};
  const rec=ins.recognition||{};
  const q=ins.quota;
  const u=ins.usage||{};
  const chips=[];
  let ratio=null,primaryText="",freeText="";
  if(rec.badge){
    chips.push('<span class="ins-pill '+(rec.isArena?"arena":rec.isOfficial?"ok":"")+'">'+esc(rec.badge)+'</span>');
  }
  if(q&&q.mode==="arena"){
    if(q.scopedPool){
      const sp=q.scopedPool;
      primaryText=sp.label+" 剩余 "+sp.remain+" / "+sp.total+" "+sp.unit;
      ratio=sp.ratio;
      if(sp.isFreePool)freeText=sp.badge||"号池配额";
    }else if(q.callerBudget){
      const cb=q.callerBudget;
      const lim=cb.dailyLimit||cb.weeklyLimit||cb.monthlyLimit;
      const used=cb.dailyLimit?cb.dailyUsed:cb.weeklyLimit?cb.weeklyUsed:cb.monthlyUsed;
      primaryText=lim>0?("预算剩余 "+ocFmtNum(Math.max(0,lim-used))+" / "+ocFmtNum(lim)+" tok"):("调用方「"+cb.name+"」无上限");
      if(lim>0)ratio=Math.max(0,Math.min(1,(lim-used)/lim));
    }else{
      const freePools=(q.pools||[]).filter(x=>x.remain>0);
      primaryText=q.online?("网关在线 :"+q.port+(q.version?" · "+q.version:"")):"助手离线";
      if(freePools.length)freeText=freePools.slice(0,2).map(x=>x.label+" "+x.remain).join(" · ");
    }
    if(q.today&&q.today.requests>0){
      chips.push('<span class="ins-pill">网关今日 '+q.today.requests+' 次 · '+ocFmtNum(q.today.tokens)+' tok</span>');
    }
  }else if(q&&q.ok){
    if(q.unlimited){
      primaryText="无限额度";
      if(q.used>0)freeText="已用 "+ocFmtMoney(q.used,q.symbol);
    }else if(q.remaining!==null&&q.remaining!==undefined){
      primaryText="剩余 "+ocFmtMoney(q.remaining,q.symbol);
      if(q.total>0)ratio=Math.max(0,Math.min(1,q.remaining/q.total));
      else if((q.freeRemaining||0)+(q.paidRemaining||0)>0)ratio=q.remaining>0?1:0;
    }
    if(Number(q.freeRemaining)>0){
      freeText="含赠送/免费额度 "+ocFmtMoney(q.freeRemaining,q.symbol);
    }else if(q.isFreeTier){
      freeText="Free Tier 免费层";
    }
  }else if(q&&q.error&&rec.quotaMode!=="headers-ledger"&&rec.quotaMode!=="local"){
    chips.push('<span class="ins-pill warn" title="'+esc(q.error)+'">余额未就绪：'+esc(q.error)+'</span>');
  }

  if(primaryText){
    chips.push('<span class="ins-pill '+(ratio!==null&&ratio<=0.1?"err":ratio!==null&&ratio<=0.25?"warn":"ok")+'">'+esc(primaryText)+'</span>');
  }
  if(freeText){
    chips.push('<span class="ins-pill free">'+esc(freeText)+'</span>');
  }
  if(ratio!==null){
    chips.push(ocSvgProgress(ratio,"mu-pbar-inline"));
  }
  if(u.rateLimits){
    const rl=u.rateLimits;
    if(rl.reqRemaining!==undefined&&rl.reqLimit){
      chips.push('<span class="ins-pill">剩余请求 '+rl.reqRemaining+'/'+rl.reqLimit+'</span>');
    }else if(rl.tokRemaining!==undefined&&rl.tokLimit){
      chips.push('<span class="ins-pill">剩余 Token '+ocFmtNum(rl.tokRemaining)+'/'+ocFmtNum(rl.tokLimit)+'</span>');
    }
  }
  if(u.todayRequests>0||u.totalRequests>0){
    chips.push('<span class="ins-pill">本地今日 '+u.todayRequests+' 次 · '+ocFmtNum(u.todayTokens)+' tok</span>');
  }else if(rec.freeQuotaNote&&!primaryText&&!freeText){
    chips.push('<span class="muted">'+esc(rec.freeQuotaNote)+'</span>');
  }
  return chips.join("");
}

function ocRenderArenaBanner(){
  const el=$("arenaBanner");
  if(!el)return;
  const ov=state.arenaOverview;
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
  const gw=ov.gateway||{};
  el.innerHTML='<div class="ins-bhd">'
    +'<span class="ins-dot'+(ov.online?"":" off")+'"></span>'
    +'<span class="ins-btitle">'+INS_IC.cube+'<span>'+esc(ov.brand||"Arena 模型助手")+'</span></span>'
    +'<span class="ins-pill '+(ov.online?"ok":"warn")+'">'+(ov.online?("运行中 · 127.0.0.1:"+ov.port+(ov.version?" · "+ov.version:"")):"未运行（已识别本地数据目录）")+'</span>'
    +(ov.today&&ov.today.requests?'<span class="ins-pill arena">今日 '+ov.today.requests+' 次 · '+ocFmtNum(ov.today.tokens)+' tok'+(ov.today.costUsd>0?' · $'+ov.today.costUsd.toFixed(3):'')+'</span>':'')
    +(gw.totalRequests?'<span class="ins-pill">近14天 '+ocFmtNum(gw.totalRequests)+' 次 · '+ocFmtNum(gw.totalTokens)+' tok'+(gw.avgTtfbMs?' · 首字 '+gw.avgTtfbMs+'ms':'')+'</span>':'')
    +'<span class="grow"></span>'
    +(pools.length?'<button class="ghost sm" data-arena-pools="1">'+(INS_ARENA_POOLS?"收起号池":"号池 ("+pools.length+")")+'</button>':'')
    +'<button class="ghost sm" data-arena-chart="1">网关图表</button>'
    +'<button class="sm primary" data-arena-sync="1">'+(hasArenaProv?"同步助手":"一键接入")+'</button>'
    +'</div>'+poolHtml;
}

function ocSvgDailyChart(daily,titleSuffix){
  const rows=Array.isArray(daily)&&daily.length?daily:[];
  const W=540,H=168,padL=42,padR=10,padT=14,padB=26;
  const plotW=W-padL-padR,plotH=H-padT-padB;
  const maxTok=Math.max(100,...rows.map(r=>(r.inputTokens||0)+(r.outputTokens||0)+(r.cachedTokens||0),...rows.map(r=>r.totalTokens||0)));
  const stepX=rows.length?plotW/rows.length:plotW;
  const barW=Math.max(8,Math.min(24,Math.floor(stepX*0.62)));
  let grids="",bars="",labels="";
  for(let g=0;g<=3;g++){
    const y=Math.round(padT+plotH*(1-g/3));
    const v=g===0?"0":ocFmtNum(maxTok*(g/3));
    grids+='<line x1="'+padL+'" y1="'+y+'" x2="'+(W-padR)+'" y2="'+y+'" class="ins-gridline"/>'
      +'<text x="'+(padL-6)+'" y="'+(y+3)+'" text-anchor="end" class="ins-axis">'+esc(v)+'</text>';
  }
  rows.forEach((r,i)=>{
    const cx=Math.round(padL+i*stepX+stepX/2);
    const x=Math.round(cx-barW/2);
    const inT=r.inputTokens||0,outT=r.outputTokens||0,caT=r.cachedTokens||0;
    const sum=Math.max(r.totalTokens||0,inT+outT+caT);
    const hTotal=sum>0?Math.max(2,Math.round((sum/maxTok)*plotH)):0;
    const hCache=sum>0?Math.round((caT/sum)*hTotal):0;
    const hOut=sum>0?Math.round((outT/sum)*hTotal):0;
    const hIn=Math.max(0,hTotal-hCache-hOut);
    let yCur=padT+plotH;
    let rects='<rect x="'+x+'" y="'+padT+'" width="'+barW+'" height="'+plotH+'" fill="transparent"/>';
    if(hIn>0){yCur-=hIn;rects+='<rect x="'+x+'" y="'+yCur+'" width="'+barW+'" height="'+hIn+'" rx="2" class="ins-bar-in"/>';}
    if(hOut>0){yCur-=hOut;rects+='<rect x="'+x+'" y="'+yCur+'" width="'+barW+'" height="'+hOut+'" rx="2" class="ins-bar-out"/>';}
    if(hCache>0){yCur-=hCache;rects+='<rect x="'+x+'" y="'+yCur+'" width="'+barW+'" height="'+hCache+'" rx="2" class="ins-bar-cache"/>';}
    const tip=r.date+"\\n总 Token: "+ocFmtNum(sum)+"（输入 "+ocFmtNum(inT)+" / 输出 "+ocFmtNum(outT)+(caT?" / 缓存 "+ocFmtNum(caT):"")+"）\\n请求: "+(r.requests||0)+" 次"+(r.errors?"（失败 "+r.errors+"）":"")+(r.costUsd?"\\n预估费用: $"+Number(r.costUsd).toFixed(4):"");
    bars+='<g class="ins-bar-group"><title>'+esc(tip)+'</title>'+rects+'</g>';
    if(i%2===0||i===rows.length-1){
      labels+='<text x="'+cx+'" y="'+(H-7)+'" text-anchor="middle" class="ins-axis">'+esc(String(r.date||"").slice(5))+'</text>';
    }
  });
  return '<div class="ins-cbox"><div class="ins-chd"><span class="ins-ctitle">近 14 天 Token 消耗趋势'+(titleSuffix?' · '+esc(titleSuffix):'')+'</span>'
    +'<div class="ins-leg"><span class="ins-lg"><svg width="8" height="8"><rect width="8" height="8" rx="2" class="ins-bar-in"/></svg>输入</span>'
    +'<span class="ins-lg"><svg width="8" height="8"><rect width="8" height="8" rx="2" class="ins-bar-out"/></svg>输出</span>'
    +'<span class="ins-lg"><svg width="8" height="8"><rect width="8" height="8" rx="2" class="ins-bar-cache"/></svg>缓存命中</span></div></div>'
    +'<svg class="ins-svg" viewBox="0 0 '+W+' '+H+'">'+grids+bars+labels+'</svg></div>';
}

function ocSvgHourlyAndModels(hourly,topModels){
  const hrs=Array.isArray(hourly)&&hourly.length?hourly:[];
  const mods=Array.isArray(topModels)?topModels.slice(0,5):[];
  if(INS_RANGE==="24h"||!mods.length){
    const W=420,H=168,padL=34,padR=10,padT=14,padB=26;
    const plotW=W-padL-padR,plotH=H-padT-padB;
    const maxReq=Math.max(4,...hrs.map(h=>h.requests||0));
    let grids="",pts=[],dots="",labels="";
    for(let g=0;g<=2;g++){
      const y=Math.round(padT+plotH*(1-g/2));
      grids+='<line x1="'+padL+'" y1="'+y+'" x2="'+(W-padR)+'" y2="'+y+'" class="ins-gridline"/>'
        +'<text x="'+(padL-5)+'" y="'+(y+3)+'" text-anchor="end" class="ins-axis">'+Math.round(maxReq*(g/2))+'</text>';
    }
    hrs.forEach((h,i)=>{
      const x=Math.round(padL+(hrs.length>1?(i/(hrs.length-1))*plotW:plotW/2));
      const y=Math.round(padT+plotH*(1-(h.requests||0)/maxReq));
      pts.push(x+","+y);
      if((h.requests||0)>0){
        dots+='<circle cx="'+x+'" cy="'+y+'" r="3" class="ins-pt"><title>'+esc(h.hour+" · "+h.requests+" 次 · "+ocFmtNum(h.tokens||0)+" tok")+'</title></circle>';
      }
      if(i%4===0||i===hrs.length-1){
        labels+='<text x="'+x+'" y="'+(H-7)+'" text-anchor="middle" class="ins-axis">'+esc(String(h.hour||"").slice(0,2))+'时</text>';
      }
    });
    const area=pts.length?('<polygon points="'+padL+','+(padT+plotH)+' '+pts.join(" ")+' '+(W-padR)+','+(padT+plotH)+'" class="ins-area"/><polyline points="'+pts.join(" ")+'" class="ins-line"/>'):"";
    return '<div class="ins-cbox"><div class="ins-chd"><span class="ins-ctitle">近 24 小时调用频次（次/小时）</span><button class="ghost sm" data-toggle-right="models">'+(mods.length?"切换模型排行":"24h 实时")+'</button></div>'
      +'<svg class="ins-svg" viewBox="0 0 '+W+' '+H+'">'+grids+area+dots+labels+'</svg></div>';
  }

  const W=420,H=168;
  const maxM=Math.max(1,...mods.map(m=>m.tokens||m.requests||1));
  let rowsSvg="";
  mods.forEach((m,idx)=>{
    const y=12+idx*30;
    const val=m.tokens||0;
    const bw=Math.max(4,Math.round(((val||m.requests||1)/maxM)*185));
    const shortName=String(m.model||"").length>24?String(m.model).slice(0,23)+"…":String(m.model||"");
    const rightTxt=ocFmtNum(val)+" tok · "+(m.requests||0)+"次";
    rowsSvg+='<g><title>'+esc(m.model+" · 请求 "+(m.requests||0)+" 次 · Token "+ocFmtNum(val)+(m.avgTtfbMs?" · 首字 "+m.avgTtfbMs+"ms":"")+(m.costUsd?" · $"+m.costUsd:""))+'</title>'
      +'<text x="4" y="'+(y+11)+'" class="ins-mlbl">'+esc(shortName)+'</text>'
      +'<rect x="148" y="'+(y+1)+'" width="185" height="12" rx="4" class="ins-pbg"/>'
      +'<rect x="148" y="'+(y+1)+'" width="'+bw+'" height="12" rx="4" class="ins-mbar"/>'
      +'<text x="416" y="'+(y+11)+'" text-anchor="end" class="ins-mval">'+esc(rightTxt)+'</text></g>';
  });
  return '<div class="ins-cbox"><div class="ins-chd"><span class="ins-ctitle">热门模型 Token 消耗排行</span><button class="ghost sm" data-toggle-right="24h">切换 24h 曲线</button></div>'
    +'<svg class="ins-svg" viewBox="0 0 '+W+' '+H+'">'+rowsSvg+'</svg></div>';
}

function ocAggregateProvidersUsage(provs){
  const byDate=new Map(),byHour=new Map(),byMod=new Map();
  let totalReq=0,totalErr=0,totalTok=0,inTok=0,outTok=0,caTok=0,todayReq=0,todayTok=0;
  for(const p of provs){
    const u=p&&p.insight&&p.insight.usage;
    if(!u)continue;
    totalReq+=u.totalRequests||0;totalErr+=u.totalErrors||0;totalTok+=u.totalTokens||0;
    inTok+=u.inputTokens||0;outTok+=u.outputTokens||0;caTok+=u.cachedTokens||0;
    todayReq+=u.todayRequests||0;todayTok+=u.todayTokens||0;
    for(const d of u.daily||[]){
      const cur=byDate.get(d.date)||{date:d.date,requests:0,errors:0,inputTokens:0,outputTokens:0,cachedTokens:0,totalTokens:0};
      cur.requests+=d.requests||0;cur.errors+=d.errors||0;cur.inputTokens+=d.inputTokens||0;cur.outputTokens+=d.outputTokens||0;cur.cachedTokens+=d.cachedTokens||0;cur.totalTokens+=d.totalTokens||0;
      byDate.set(d.date,cur);
    }
    for(const h of u.hourly||[]){
      const cur=byHour.get(h.hour)||{hour:h.hour,requests:0,tokens:0};
      cur.requests+=h.requests||0;cur.tokens+=h.tokens||0;
      byHour.set(h.hour,cur);
    }
    for(const m of u.topModels||[]){
      const cur=byMod.get(m.model)||{model:m.model,requests:0,tokens:0};
      cur.requests+=m.requests||0;cur.tokens+=m.tokens||0;
      byMod.set(m.model,cur);
    }
  }
  return {
    totalRequests:totalReq,totalErrors:totalErr,totalTokens:totalTok,inputTokens:inTok,outputTokens:outTok,cachedTokens:caTok,todayRequests:todayReq,todayTokens:todayTok,
    daily:[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)),
    hourly:[...byHour.values()],
    topModels:[...byMod.values()].sort((a,b)=>b.tokens-a.tokens).slice(0,8)
  };
}

function ocRenderInsightsPanel(){
  ocRenderArenaBanner();
  const wrap=$("insightsWrap");
  if(!wrap)return;
  const provs=state.providers||[];
  const ov=state.arenaOverview;
  if(!provs.length&&(!ov||!ov.installed)){
    wrap.classList.add("hidden");
    return;
  }
  wrap.classList.remove("hidden");

  const agg=ocAggregateProvidersUsage(provs);
  let activeTab=INS_TAB;
  if(activeTab==="auto"){
    activeTab=(agg.totalRequests===0&&ov&&ov.gateway&&ov.gateway.totalRequests>0)?"arena":"all";
  }
  if(activeTab!=="all"&&activeTab!=="arena"&&!provs.some(p=>p.id===activeTab))activeTab="all";

  let viewUsage=agg,viewTitle="AllDe 本地汇总";
  if(activeTab==="arena"&&ov&&ov.gateway){
    const g=ov.gateway;
    viewUsage={
      totalRequests:g.totalRequests||0,totalErrors:g.totalErrors||0,totalTokens:g.totalTokens||0,
      inputTokens:g.inputTokens||0,outputTokens:g.outputTokens||0,cachedTokens:g.cachedTokens||0,
      todayRequests:ov.today?.requests||0,todayTokens:ov.today?.tokens||0,
      avgTtfbMs:g.avgTtfbMs||0,totalCostUsd:g.totalCostUsd||0,
      daily:g.daily||[],hourly:g.hourly||[],topModels:g.topModels||[]
    };
    viewTitle="Arena 模型助手网关";
  }else if(activeTab!=="all"){
    const target=provs.find(p=>p.id===activeTab);
    if(target){
      const sg=target.insight?.quota?.scopedGateway;
      const u=target.insight?.usage||{};
      if((u.totalRequests||0)===0&&sg&&sg.requests>0){
        viewUsage={totalRequests:sg.requests,totalErrors:sg.errors,totalTokens:sg.tokens,inputTokens:0,outputTokens:0,cachedTokens:0,todayRequests:sg.daily?.[sg.daily.length-1]?.requests||0,todayTokens:sg.daily?.[sg.daily.length-1]?.totalTokens||0,totalCostUsd:sg.costUsd,daily:sg.daily,hourly:u.hourly||[],topModels:u.topModels||[]};
        viewTitle=target.name+"（模型助手网关）";
      }else{
        viewUsage=u;
        viewTitle=target.name;
      }
    }
  }

  const tabs=['<button class="ins-tab'+(activeTab==="all"?" on":"")+'" data-itab="all">全部提供商</button>'];
  if(ov&&ov.installed){
    tabs.push('<button class="ins-tab'+(activeTab==="arena"?" on":"")+'" data-itab="arena">Arena 模型助手网关</button>');
  }
  for(const p of provs.slice(0,10)){
    tabs.push('<button class="ins-tab'+(activeTab===p.id?" on":"")+'" data-itab="'+esc(p.id)+'">'+esc(p.name)+'</button>');
  }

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
      mainVal=q.unlimited?"无限额度":("余额 "+ocFmtMoney(q.remaining,q.symbol));
      if(Number(q.freeRemaining)>0)freeSub="赠送/免费 "+ocFmtMoney(q.freeRemaining,q.symbol);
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

  wrap.classList.toggle("open",!INS_COLLAPSED);
  const cacheRate=viewUsage.totalTokens>0?Math.round(((viewUsage.cachedTokens||0)/Math.max(1,(viewUsage.inputTokens||0)+(viewUsage.cachedTokens||0)))*100):0;
  const kpis='<div class="ins-kpis">'
    +'<div class="ins-kpi"><div class="ins-kpi-k">今日调用 / Token</div><div class="ins-kpi-v">'+ocFmtNum(viewUsage.todayRequests||0)+' 次</div><div class="ins-kpi-s">'+ocFmtNum(viewUsage.todayTokens||0)+' tokens</div></div>'
    +'<div class="ins-kpi"><div class="ins-kpi-k">近 14 天累计 Token</div><div class="ins-kpi-v">'+ocFmtNum(viewUsage.totalTokens||0)+'</div><div class="ins-kpi-s">输入 '+ocFmtNum(viewUsage.inputTokens||0)+' · 输出 '+ocFmtNum(viewUsage.outputTokens||0)+'</div></div>'
    +'<div class="ins-kpi"><div class="ins-kpi-k">缓存命中 Token</div><div class="ins-kpi-v">'+ocFmtNum(viewUsage.cachedTokens||0)+'</div><div class="ins-kpi-s">输入缓存占比 '+cacheRate+'%</div></div>'
    +'<div class="ins-kpi"><div class="ins-kpi-k">'+(viewUsage.totalCostUsd>0?"预估消耗 / 响应质量":"请求成功率 / 延迟")+'</div><div class="ins-kpi-v">'+(viewUsage.totalCostUsd>0?("$"+Number(viewUsage.totalCostUsd).toFixed(3)):(viewUsage.totalRequests>0?(Math.round(((viewUsage.totalRequests-(viewUsage.totalErrors||0))/viewUsage.totalRequests)*100)+"%"):"—"))+'</div><div class="ins-kpi-s">'+(viewUsage.avgTtfbMs?("平均首字 "+viewUsage.avgTtfbMs+" ms"):viewUsage.avgLatencyMs?("平均耗时 "+viewUsage.avgLatencyMs+" ms"):("累计请求 "+ocFmtNum(viewUsage.totalRequests||0)+" 次"))+'</div></div>'
    +'</div>';

  const briefTxt='今日 '+ocFmtNum(viewUsage.todayRequests||0)+' 次 · '+ocFmtNum(viewUsage.todayTokens||0)+' tok · 累计 '+ocFmtNum(viewUsage.totalTokens||0)+' tok';
  wrap.innerHTML='<div class="ins-hd">'+INS_IC.chart+'<span class="name">配额与用量统计</span><span class="muted">'+esc(briefTxt)+'</span><span class="grow"></span>'
    +'<button class="sm" data-qprobe="1" title="刷新官方余额并探测兼容中转站额度">'+INS_IC.refresh+'<span>'+(INS_LOADING?"查询中…":"刷新额度")+'</span></button>'
    +'<button class="ghost sm" data-ins-fold="1">'+(INS_COLLAPSED?"展开详情":"收起")+'</button></div>'
    +(INS_COLLAPSED?"":((qCards?'<div class="ins-qgrid">'+qCards+'</div>':'')+'<div class="ins-tabs">'+tabs.join("")+'</div>'+kpis+'<div class="ins-charts">'+ocSvgDailyChart(viewUsage.daily,viewTitle)+ocSvgHourlyAndModels(viewUsage.hourly,viewUsage.topModels)+'</div>'));
}

function ocDecorateProviderRows(){
  const L=$("list");
  if(!L)return;
  for(const row of L.querySelectorAll(".mu-row[data-edit]")){
    const pid=row.dataset.edit;
    const p=(state.providers||[]).find(x=>x.id===pid);
    if(!p)continue;
    const main=row.querySelector(".mu-main");
    if(main&&!main.querySelector(".mu-qstrip")){
      const stripHtml=ocQuotaSummaryParts(p);
      if(stripHtml){
        const div=document.createElement("div");
        div.className="mu-qstrip";
        div.innerHTML=stripHtml;
        main.appendChild(div);
      }
    }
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
  const bar=document.createElement("div");
  bar.id="fPresets";
  bar.className="ins-presets";
  titleEl.insertAdjacentElement("afterend",bar);

  const hint=document.createElement("div");
  hint.id="fRecHint";
  hint.className="ins-rec-hint hidden";
  const mhd=form.querySelector(".mhd");
  if(mhd)mhd.insertAdjacentElement("beforebegin",hint);else form.appendChild(hint);

  bar.addEventListener("click",e=>{
    const b=e.target.closest("[data-preset]");
    if(!b)return;
    const pr=(state.quickPresets||[]).find(x=>x.id===b.dataset.preset);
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
  bar.innerHTML='<span class="muted">快捷填入：</span>'+presets.map(p=>'<button type="button" class="ins-preset sm" data-preset="'+esc(p.id)+'" title="'+esc(p.hint||p.baseUrl)+'">'+esc(p.name)+'</button>').join("");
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
  el.innerHTML='<span class="ins-pill arena">已识别：'+esc(badge)+'</span><span class="muted">'+esc(note)+'</span>';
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
      vs.postMessage({type:"arenaQuickConnect"});
    }else if(e.target.closest("[data-arena-pools]")){
      INS_ARENA_POOLS=!INS_ARENA_POOLS;
      ocRenderArenaBanner();
    }else if(e.target.closest("[data-arena-chart]")){
      INS_COLLAPSED=false;
      INS_TAB="arena";
      if(typeof window.ocSetViewTab==="function")window.ocSetViewTab("insights");
      ocRenderInsightsPanel();
      $("insightsWrap")?.scrollIntoView({behavior:"smooth",block:"nearest"});
    }
  });

  $("insightsWrap")?.addEventListener("click",e=>{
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
      INS_COLLAPSED=false;
      INS_TAB=qPick.dataset.qpick;
      ocRenderInsightsPanel();
      return;
    }
    const tab=e.target.closest("[data-itab]");
    if(tab){
      INS_TAB=tab.dataset.itab;
      ocRenderInsightsPanel();
      return;
    }
    const tr=e.target.closest("[data-toggle-right]");
    if(tr){
      INS_RANGE=tr.dataset.toggleRight==="24h"?"24h":"14d";
      ocRenderInsightsPanel();
      return;
    }
    if(e.target.closest("[data-qprobe]")){
      INS_LOADING=true;
      ocRenderInsightsPanel();
      vs.postMessage({type:"queryAllQuotas",force:true,probeRelay:true});
      return;
    }
    if(e.target.closest("[data-ins-fold]")){
      INS_COLLAPSED=!INS_COLLAPSED;
      ocRenderInsightsPanel();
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
