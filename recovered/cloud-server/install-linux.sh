#!/usr/bin/env bash
set -euo pipefail

# AllDe Cloud Server — Linux 一键安装并配置 systemd 常驻服务
INSTALL_DIR="${ALLDE_CLOUD_INSTALL_DIR:-/opt/allde-cloud}"
DATA_DIR="${ALLDE_CLOUD_HOME:-/var/lib/allde-cloud}"
PROJECTS_DIR="${ALLDE_CLOUD_PROJECTS:-$DATA_DIR/projects}"
PORT="${ALLDE_CLOUD_PORT:-8760}"
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未找到 node，请先安装 Node.js 20 或更高版本。" >&2
  exit 1
fi

NODE_MAJOR="$(node -p "Number(process.versions.node.split('.')[0])")"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "[错误] 需要 Node.js 20+，当前为 $(node -v)。" >&2
  exit 1
fi

echo "[1/3] 同步 AllDe Cloud Server 到 $INSTALL_DIR ..."
mkdir -p "$INSTALL_DIR" "$DATA_DIR" "$PROJECTS_DIR"
cp -a "$SRC_DIR/." "$INSTALL_DIR/"

if command -v systemctl >/dev/null 2>&1 && [ "$(id -u)" -eq 0 ]; then
  echo "[2/3] 写入 systemd 服务 /etc/systemd/system/allde-cloud.service ..."
  cat >/etc/systemd/system/allde-cloud.service <<EOF
[Unit]
Description=AllDe Cloud Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$INSTALL_DIR
Environment=ALLDE_CLOUD_HOME=$DATA_DIR
Environment=ALLDE_CLOUD_PROJECTS=$PROJECTS_DIR
Environment=ALLDE_CLOUD_HOST=0.0.0.0
Environment=ALLDE_CLOUD_PORT=$PORT
ExecStart=$(command -v node) $INSTALL_DIR/server.cjs
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now allde-cloud.service
  sleep 2
  TOKEN="$(ALLDE_CLOUD_HOME="$DATA_DIR" node "$INSTALL_DIR/server.cjs" --print-token)"
  echo "[3/3] 安装完成！"
  echo "  服务状态: systemctl status allde-cloud"
  echo "  访问地址: http://<你的服务器IP或域名>:$PORT"
  echo "  连接令牌: $TOKEN"
else
  echo "[2/3] 当前不是 root 或无 systemd，直接以后台方式启动..."
  nohup env ALLDE_CLOUD_HOME="$DATA_DIR" ALLDE_CLOUD_PROJECTS="$PROJECTS_DIR" ALLDE_CLOUD_PORT="$PORT" \
    node "$INSTALL_DIR/server.cjs" >"$DATA_DIR/stdout.log" 2>&1 &
  sleep 2
  TOKEN="$(ALLDE_CLOUD_HOME="$DATA_DIR" node "$INSTALL_DIR/server.cjs" --print-token)"
  echo "[3/3] 已启动！"
  echo "  日志文件: $DATA_DIR/stdout.log"
  echo "  访问地址: http://<你的服务器IP或域名>:$PORT"
  echo "  连接令牌: $TOKEN"
fi
