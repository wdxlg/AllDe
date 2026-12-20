'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { cloudJson } = require('./tunnel-client.js');

// Use the packaged source identity, not upstream VS Code's product.commit.
function desktopRelease(appRoot) {
  try {
    const receipt = JSON.parse(fs.readFileSync(path.resolve(appRoot,'../../ALLDE-RELEASE.json'),'utf8'));
    const id = String(receipt.packageId || receipt.sourceCommit || '');
    if (receipt.protocol==='allde-dir-v1' && /^[a-f0-9]{7,64}$/i.test(id)) {
      return { id, builtAt: Date.parse(receipt.updatedAt) || 0 };
    }
    return {id:'',builtAt:0};
  } catch {
    try {
      const id=fs.readFileSync(path.resolve(appRoot,'../../cloud-server/desktop-build.txt'),'utf8').trim();
      if (/^[a-f0-9]{7,64}$/i.test(id)) return {id,builtAt:0};
    } catch { /* Unpackaged development host */ }
    return {id:'',builtAt:0};
  }
}

function createReleases({vscode, context, store, deployCloudServerOverSsh, log}) {
  const {id:build,builtAt} = desktopRelease(vscode.env.appRoot);
  const grants = context.globalState;
  const grantKey = profile => 'allde.follow.v1.' + crypto.createHash('sha256').update(JSON.stringify([
    profile.id,profile.sshHost,profile.sshPort,profile.sshUser,profile.sshAuthType,profile.sshKeyPath,
    profile.remoteDir,profile.remoteDataDir,profile.remotePort,profile.transport
  ])).digest('hex');
  const enabled = profile => profile.transport === 'ssh-tunnel' && !!profile.sshHost && grants.get(grantKey(profile))===true;
  let updating = false;
  async function toggle(profile) {
    const key=grantKey(profile);
    if (enabled(profile)) { await grants.update(key,undefined); return '已关闭版本跟随'; }
    if (!build || !builtAt || profile.transport!=='ssh-tunnel' || !profile.sshHost) throw Error('请选择有正式打包回执的桌面版和 SSH 隧道节点');
    const answer=await vscode.window.showWarningMessage('允许此电脑维护该 SSH 节点的服务版本？',{
      modal:true,detail:`${profile.sshUser}@${profile.sshHost} · ${profile.remoteDir}\n每次切入前，对版本不同的空闲节点上传本机程序并重启服务，保留数据目录。旧版服务器需先手动部署一次。请仅在一台电脑开启。`
    },'允许跟随');
    if (answer!=='允许跟随') return;
    if (!vscode.workspace.isTrusted || grantKey(store.getProfile(profile.id) || {})!==key) throw Error('工作区或目标节点已变化，请重新授权');
    await grants.update(key,true);
    return '已开启，将在下次切入时检查';
  }
  async function beforeSwitch(profile,conn,health,progress) {
    if (!enabled(profile) || !build || health.desktopBuild===build) return;
    if (!vscode.workspace.isTrusted) throw Error('未受信任的工作区不允许自动更新');
    if (health.continuityVersion!==1 || !/^[a-f0-9]{7,64}$/i.test(String(health.desktopBuild || ''))) {
      void vscode.window.showWarningMessage('服务器尚未启用版本标记，请先在服务器页手动部署一次');
      return;
    }
    if (!builtAt || !Number.isSafeInteger(health.desktopBuiltAt) || health.desktopBuiltAt<=0 || health.desktopBuiltAt>=builtAt) {
      void vscode.window.showWarningMessage('服务器构建较新或无法比较版本，已跳过自动替换'); return;
    }
    if (updating) throw Error('该窗口正在升级服务器，请等待完成');
    if (health.activeTunnels!==0 || health.activeTurns!==0) {
      void vscode.window.showInformationMessage('节点使用中，已暂缓更新'); return;
    }
    const isSafeRemotePath = (p) => {
      const s = String(p || '').replace(/\\/g, '/');
      if (!s || s.includes('..') || /[\x00-\x1f"'`$;&|<>]/.test(s)) return false;
      return /^\/(?:[A-Za-z0-9._ -]+\/)*[A-Za-z0-9._ -]+$/.test(s) || /^[A-Za-z]:\/(?:[A-Za-z0-9._ -]+\/)*[A-Za-z0-9._ -]+$/.test(s);
    };
    const dir = profile.remoteDir || '/opt/allde-cloud';
    if (!isSafeRemotePath(dir) || !/^[a-zA-Z0-9._-]+$/.test(profile.sshUser || 'root') || !/^[a-zA-Z0-9[\]][a-zA-Z0-9.:[\]-]*$/.test(profile.sshHost)) throw Error('该 SSH 配置需要手动部署');
    if (profile.remoteDataDir && !isSafeRemotePath(profile.remoteDataDir)) throw Error('该数据目录需要手动部署');
    updating=true;
    try {
      const password=await store.getSshPassword(conn.profileId);
      const checkTarget=()=>{
        if (!vscode.workspace.isTrusted || !enabled(profile) || profile.id!==conn.profileId ||
            grantKey(profile)!==grantKey(conn.profile || {}) || grantKey(profile)!==grantKey(store.getProfile(conn.profileId) || {}) ||
            desktopRelease(vscode.env.appRoot).id!==build) throw Error('授权、节点或桌面环境已改变，自动升级已停止');
      };
      checkTarget();
      const beforeUpload=async()=>{
        const latest=await cloudJson(conn.serverUrl,'/__oc_cloud/health',{token:conn.token,timeoutMs:10000});
        checkTarget();
        if (!latest?.ok || latest.desktopBuild!==health.desktopBuild || latest.activeTunnels!==0 || latest.activeTurns!==0) throw Error('节点状态变化，本次不替换服务');
      };
      const result=await deployCloudServerOverSsh({appRoot:vscode.env.appRoot,cfg:profile,password,beforeUpload,onProgress:message=>progress.report({message})});
      let ok=false;
      for (let i=0;i<20;i++) {
        try {
          const fresh=await cloudJson(conn.serverUrl,'/__oc_cloud/health',{token:result.token,timeoutMs:2500});
          if (fresh.ok && fresh.desktopBuild===build && fresh.vscodeServer?.enabled) { ok=true; break; }
        } catch { /* restarting */ }
        await new Promise(resolve=>setTimeout(resolve,1000));
      }
      if (!ok) throw Error('新版服务未通过健康检查，已停止切换。旧程序保留在部署目录 .allde-previous.*');
      checkTarget();
      conn.token=result.token;
      await store.setToken(conn.profileId, result.token);
      log('[cloud] updated desktop build '+build);
    } finally { updating=false; }
  }
  return {build,enabled,toggle,beforeSwitch};
}
module.exports={desktopRelease,createReleases};
