const fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');
const shared=['default-system-prompt.mjs','spec-mode.mjs','shadow-checkpoints.mjs','task-handoff-prompts.mjs','task-memory-fork.mjs','shared-skills-paths.mjs','bundled-leanrea.mjs','rea-integration.mjs','version-paths.mjs','concurrency-runtime.mjs','default-bootstrap.mjs','builtin-extension-uninstall.mjs','automation-store.mjs','automation-workbench.mjs','collaboration-review.mjs','collaboration-merge.mjs','worktree-merge-files.mjs','collaboration-contracts.mjs','collaboration-policy.mjs','collaboration-workspaces.mjs','collaboration-runtime.mjs','collaboration-workers.mjs','collab-agent-engine.mjs','collab-chat-parity.mjs','collaboration-staff-contracts.mjs','collaboration-staff-store.mjs','collaboration-staff.mjs','collaboration-staff-integration.mjs','external-mcp-content.mjs','desktop-control.mjs','assistant-source-registry.mjs','assistant-source-local.mjs','project-memory.mjs','workspace-activity.mjs','tool-guards.mjs','sandbox-lowil.mjs','work-store.mjs','autopilot-store.mjs','workflow-store.mjs','skill-graph.mjs','work-automation.mjs','canvas-console.mjs','member-custom.mjs','collab-ports.mjs','native-helper.mjs','gemini-schema.mjs','provider-catalog.mjs','provider-insights.mjs','provider-insights-ui.mjs','oc-command-jobs.mjs','oc-tool-slim.mjs','oc-verify.mjs','oc-approval-rules.mjs','oc-token-opt.mjs','secret-redact.mjs'];
shared.push('oc-builtin-pelican.mjs','oc-pelican-preview.mjs','allde-reply-enhance.mjs');
shared.push('allde-round-preview.mjs');
shared.push('allde-timeline-compress.mjs');
shared.push('ink-editor.mjs');
// Floatball serves classic scripts. Keep it byte-identical to the workbench source.
{
  const ink = fs.readFileSync(root + '/recovered/shared/ink-editor.mjs');
  const dst = root + '/recovered/standalone/resources/app/extensions/allde/media/floatball/ink-editor.js';
  if (!fs.existsSync(dst) || !fs.readFileSync(dst).equals(ink)) fs.writeFileSync(dst, ink);
}
shared.push('rich-media.mjs', 'node-graph-core.mjs', 'blueprint.mjs', 'step-checkpoints.mjs', 'group-chat-enhance.mjs', 'bridge-lazy-tools.mjs', 'file-claims.mjs');
shared.push('windows-notify.mjs');
shared.push('allde-quota-chip.mjs'); // hark-quota-chip-20261214：对话输入框右下角额度指示（027 工作台 chatInputPart 引用）
shared.push('allde-self-control.mjs', 'allde-ai-bus.mjs', 'allde-workbench-bridge.mjs', 'software-manager.mjs', 'team-tools.mjs', 'sillytavern-preset.mjs');
// see-now (vendored dsh-see-now core + AllDe glue): mirror recovered/shared/see-now/*.js|*.mjs into the extension bundle.
{const src=root+'/recovered/shared/see-now';if(fs.existsSync(src)){const files=fs.readdirSync(src).filter(f=>/\.(?:mjs|js)$/.test(f)).sort();for(const name of ['000-extension.js']){const base=root+'/recovered/esm/'+name,mp=base+'/modules.json';if(!fs.existsSync(mp))continue;const meta=JSON.parse(fs.readFileSync(mp));fs.mkdirSync(base+'/see-now',{recursive:true});let changed=false;for(const f of files){const data=fs.readFileSync(src+'/'+f),dst=base+'/see-now/'+f;if(!fs.existsSync(dst)||!fs.readFileSync(dst).equals(data))fs.writeFileSync(dst,data);const file='see-now/'+f;if(!meta.modules.some(x=>x.file===file)){meta.modules.push({file,modulePath:'maintained/shared/see-now/'+f});changed=true;}}if(changed)fs.writeFileSync(mp,JSON.stringify(meta,null,2));}console.log('see-now sources synchronized');}}
// multica (Multica-inspired ops layer, self-implemented): mirror recovered/shared/multica/*.mjs into the extension bundle; entries go right after the see-now/multica entries.
{const src=root+'/recovered/shared/multica';if(fs.existsSync(src)){const files=fs.readdirSync(src).filter(f=>/\.mjs$/.test(f)).sort();const base=root+'/recovered/esm/000-extension.js',mp=base+'/modules.json';if(fs.existsSync(mp)){const meta=JSON.parse(fs.readFileSync(mp));fs.mkdirSync(base+'/multica',{recursive:true});let changed=false;for(const f of files){const data=fs.readFileSync(src+'/'+f),dst=base+'/multica/'+f;if(!fs.existsSync(dst)||!fs.readFileSync(dst).equals(data))fs.writeFileSync(dst,data);const file='multica/'+f;if(!meta.modules.some(x=>x.file===file)){let at=-1;meta.modules.forEach((x,i)=>{if(/^(see-now|multica)\//.test(x.file))at=i;});meta.modules.splice(at<0?meta.modules.length:at+1,0,{file,modulePath:'maintained/shared/multica/'+f});changed=true;}}if(changed)fs.writeFileSync(mp,JSON.stringify(meta,null,2));}console.log('multica sources synchronized');}}
for(const name of fs.readdirSync(root+'/recovered/esm')){
 const base=root+'/recovered/esm/'+name,mp=base+'/modules.json';if(!fs.existsSync(mp))continue;
 const meta=JSON.parse(fs.readFileSync(mp));const used=new Set();
 for(const m of meta.modules){if(shared.includes(m.file))continue;const text=fs.readFileSync(base+'/'+m.file,'utf8');for(const file of shared)if(text.includes("'./"+file+"'")||text.includes('"./'+file+'"'))used.add(file);}
 // impl-secret: agent-*.mjs（如 002 的 agent-handoff-hook.mjs）不在 modules.json 里但会被打包，也扫描它们的共享导入。
 for(const f of fs.readdirSync(base)){if(!/^agent-[\w-]+\.mjs$/.test(f)||shared.includes(f)||meta.modules.some(x=>x.file===f))continue;const text=fs.readFileSync(base+'/'+f,'utf8');for(const file of shared)if(text.includes("'./"+file+"'")||text.includes('"./'+file+'"'))used.add(file);}
 if(used.has('default-bootstrap.mjs'))used.add('concurrency-runtime.mjs');
 if(used.has('automation-workbench.mjs')){used.add('automation-store.mjs');used.add('external-mcp-content.mjs');}
 if(used.has('automation-store.mjs')){used.add('concurrency-runtime.mjs');used.add('project-memory.mjs');}
 // Resolve maintained shared imports transitively, using either JavaScript quote style.
 const queue=[...used];for(let i=0;i<queue.length;i++){const text=fs.readFileSync(root+'/recovered/shared/'+queue[i],'utf8');for(const file of shared)if((text.includes("'./"+file+"'")||text.includes('"./'+file+'"'))&&!used.has(file)){used.add(file);queue.push(file);}}
 let changed=false;for(const file of used){const data=fs.readFileSync(root+'/recovered/shared/'+file);/* hark-no-overwrite-20261129: esm 里的共享文件被单独改过（和 recovered/shared 不同且更新）时停下，不再静默覆盖；改动要放到 recovered/shared。 */{const dst=base+'/'+file,srcFile=root+'/recovered/shared/'+file;if(fs.existsSync(dst)&&!fs.readFileSync(dst).equals(data)&&fs.statSync(dst).mtimeMs>fs.statSync(srcFile).mtimeMs+1000&&process.env.ALLDE_SYNC_SHARED_FORCE!=='1')throw new Error('recovered/esm/'+name+'/'+file+' was edited directly and is newer than recovered/shared/'+file+'; the build would overwrite it. Move the change into recovered/shared/'+file+' (or set ALLDE_SYNC_SHARED_FORCE=1 to discard it).');}if(!fs.existsSync(base+'/'+file)||!fs.readFileSync(base+'/'+file).equals(data))fs.writeFileSync(base+'/'+file,data);if(!meta.modules.some(x=>x.file===file)){meta.modules.push({file,modulePath:'maintained/shared/'+file});changed=true;}}
 if(changed)fs.writeFileSync(mp,JSON.stringify(meta,null,2));
}
console.log('Shared source variants synchronized');
