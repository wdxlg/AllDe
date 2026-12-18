'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const { execFile } = require('node:child_process');
const exec = require('node:util').promisify(execFile);
const { runSshCommand, findTarBinary } = require('./ssh-manager.js');
const { createHash } = require('node:crypto');
const busy = new Set();
const quote = s => "'" + s.replace(/'/g, "'\\''") + "'";
const preflight = `set -eu
umask 077
test "$(uname -s)" = Linux && test "$(id -u)" != 0 || { echo '需要 Linux 非 root 账号' >&2; exit 2; }
cd "$HOME"
test -x /usr/bin/node && /usr/bin/node -e 'const [m,n]=process.versions.node.split(".").map(Number); if(m<22 || m===22 && n<14) process.exit(1)' || { echo '需要 /usr/bin/node 22.14+' >&2; exit 2; }
`;
const service = 'allde-resident.service';
const unit = '.config/systemd/user/' + service;
const host = 'allde-resident/cloud-server/resident/host.cjs';
const provision = `for cmd in tar sha256sum mktemp flock systemctl xauth Xvfb; do command -v "$cmd" >/dev/null || { echo "缺少 $cmd" >&2; exit 2; }; done
test -x /usr/bin/xvfb-run || { echo '需要 xvfb-run' >&2; exit 2; }
systemctl --user show-environment >/dev/null
`;

// Stage a verified kit beside (never over) the active release. Do not change
// the running workbench, its writable profile or the system's trust settings.
function install(base, project, digest, origin) {
  return preflight + provision + `
test ! -L .allde-resident.deploy.lock && test ! -L .allde-resident || { echo '配置目录或锁不能是符号链接' >&2; exit 3; }
exec 9>> .allde-resident.deploy.lock
flock -n 9 || { echo '另一个部署正在进行' >&2; exit 3; }
stage=$(mktemp -d "$HOME/.allde-kit.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
cat > "$stage/kit.tgz"
echo '${digest}  kit.tgz' | (cd "$stage" && sha256sum -c -)
mkdir "$stage/source"
tar --no-same-owner -xzf "$stage/kit.tgz" -C "$stage/source"
/usr/bin/node "$stage/source/cloud-server/resident/assemble-linux.cjs" ${quote(base)} "$stage/new"
test -x "$stage/new/allde" && test -s "$stage/new/cloud-server/resident/host.cjs" || exit 4
target="$HOME/allde-resident"
if test -L "$target" || { test -e "$target" && ! test -f "$target/resident-kit.json"; }; then echo '目标并非受管部署目录' >&2; exit 5; fi
if test -e "$HOME/.allde-resident/host.json"; then
  /usr/bin/node -e 'const fs=require("fs"); const c=JSON.parse(fs.readFileSync(".allde-resident/host.json")); if(fs.realpathSync(process.argv[1])!==fs.realpathSync(c.folder)) throw Error("与已绑定目录不一致"); if(process.argv[2] && c.origin!==process.argv[2]) throw Error("已绑定的 HTTPS 来源不一致，请先核对服务器配置");' ${quote(project)} ${quote(origin)}
else
  /usr/bin/node "$stage/new/cloud-server/resident/host.cjs" init ${quote(project)} 17891 ${quote(origin)}
fi
/usr/bin/node "$stage/new/cloud-server/resident/install.cjs" "$stage/new"
`;
}
async function exportKit(root, platform, dest) {
  const file = path.join(root, 'cloud-server/resident/export.cjs');
  await exec(process.execPath, [file, platform, dest], {cwd:root, windowsHide:true,
    env:{...process.env, ELECTRON_RUN_AS_NODE:'1'}, timeout:600000});
}
async function manage(v, store, id, action) {
  const root = path.resolve(v.env.appRoot, '../..');
  if (busy.has(id)) throw Error('当前节点正在处理，请稍后重试');
  busy.add(id);
  try {
    if (action === 'residentKit') {
      const platform = await v.window.showQuickPick(['windows','linux'], {title:'选择目标平台'});
      if (!platform) return '未导出';
      const [dir] = await v.window.showOpenDialog({title:'选择父目录（将新建 AllDe-' + platform + '）', canSelectFolders:true,canSelectFiles:false,canSelectMany:false}) || [];
      if (!dir) return '未导出';
      if (dir.scheme !== 'file') throw Error('请选择本地目录');
      const dest = path.join(dir.fsPath,'AllDe-'+platform);
      await exportKit(root, platform, dest);
      return '已导出：' + dest;
    }
    const p = store.getProfile(id);
    if (!p || p.transport !== 'ssh-tunnel' || !/^[a-zA-Z0-9][a-zA-Z0-9.:-]*$/.test(p.sshHost || '') ||
        !/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(p.sshUser || '') || p.sshUser === 'root') throw Error('请先保存专用普通账号的 SSH 配置，并在本机核实 SSH 主机指纹');
    const cfg = {...p, requireKnownHost:true};
    const label = cfg.sshUser + '@' + cfg.sshHost + ':' + (cfg.sshPort || 22);
    const ask = async (prompt, value) => v.window.showInputBox({title:label, prompt, value,
      validateInput:x => /^\/[^\x00-\x1f]+$/.test(x) ? undefined : '请输入服务器绝对目录'});
    let base, project, origin = '';
    if (action === 'residentDeploy') {
      base = await ask('可信的同版本 Linux 桌面基础目录（不是 VS Code Server）','/opt/allde-linux-base');
      if (!base) return '已取消';
      project = await ask('服务器上已存在的项目目录（更新时须为原目录）','');
      if (!project) return '已取消';
      const site = await v.window.showInputBox({title:label, prompt:'手机和电脑共用的 HTTPS 来源（可选）。留空：首次仅本机或 SSH 转发，更新保留原设置。',
        placeHolder:'https://ide.example.com', validateInput:value=>{
          if (!value.trim()) return;
          try {
            const url = new URL(value.trim());
            if (url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash) return;
          } catch {}
          return '请填写专用 HTTPS 站点，不含账号、路径、参数或片段';
        }});
      if (site === undefined) return '已取消';
      if (site.trim()) origin = new URL(site.trim()).origin;
    }
    const verb = action==='residentStatus' ? '检查状态' : action==='residentEnable' ? '启用常驻' : '部署或更新';
    const detail = project ? '仅上传受管程序文件并组装至 ~/allde-resident；项目：' + project + '。不会启动或停止工作台。' : action==='residentEnable' ? '为该账号注册并立即启动 systemd 用户服务。仅在已手动配置信任、模型并退出手动实例后执行。' : '通过 SSH 只读查询同一工作台的本机就绪端点。';
    const siteNote = project && origin ? ' 此站点需在服务器配置 HTTPS 反向代理：'+origin+'。不会自动开放公网端口。' : '';
    if (await v.window.showWarningMessage(verb+' · '+label, {modal:true,detail:detail+siteNote},verb)!==verb) return '已取消';
    const latest = store.getProfile(id);
    if (!latest || ['transport','sshHost','sshPort','sshUser','sshAuthType','sshKeyPath'].some(key=>latest[key]!==cfg[key])) throw Error('SSH 连接配置已变化，请重新确认节点');
    const password = await store.getSshPassword(id);
    const ssh = (cmd,stdinStream) => runSshCommand(cfg,password,cmd,{stdinStream,timeoutMs:600000});
    if (action === 'residentStatus') {
      await ssh(preflight + `/usr/bin/node ${host} status`);
      return label + ' · 原生会话入口已就绪（不代表模型已通过验证）';
    }
    if (action === 'residentEnable') {
      await ssh(preflight + provision + `test -f ${host}
mkdir -p .config/systemd/user
src=allde-resident/cloud-server/resident/${service}
if test -L ${unit}; then exit 5; elif test -e ${unit}; then cmp -s "$src" ${unit} || { echo '已有不同的服务定义，请先手工核对' >&2; exit 5; }; else (set -C; cat "$src" >${unit}); fi
systemctl --user daemon-reload
systemctl --user enable --now ${service}`);
      return '已请求启动，请稍后检查状态。若需登出后运行，请让管理员为该账号启用 linger。';
    }
    await ssh(preflight + provision + 'test -d ' + quote(project) + ' && test -f ' + quote(base+'/resources/app/package.json') + ' || { echo "请核对项目和 Linux 基础目录" >&2; exit 6; }');
    const tmp = await fs.mkdtemp(path.join(require('node:os').tmpdir(),'allde-resident-'));
    try {
      const kit = path.join(tmp,'kit'), archive = path.join(tmp,'kit.tgz');
      await exportKit(root,'linux',kit);
      await exec(findTarBinary(),['-czf','kit.tgz','-C','kit','.'],{cwd:tmp,windowsHide:true,timeout:600000});
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(archive)) hash.update(chunk);
      const input = createReadStream(archive);
      try { await ssh(install(base,project,hash.digest('hex'),origin),input); } finally { input.destroy(); }
      return '已部署到 '+label+' 的 ~/allde-resident。首次请在服务器桌面确认信任和模型，再启用常驻；访问口令仅保留在服务器。';
    } finally { await fs.rm(tmp,{recursive:true,force:true,maxRetries:3}); }
  } finally { busy.delete(id); }
}
module.exports = {manage};
