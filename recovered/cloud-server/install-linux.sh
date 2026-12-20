#!/usr/bin/env bash
set -euo pipefail

# AllDe Cloud Server — Linux 一键安装并配置 systemd 常驻服务
INSTALL_DIR="${ALLDE_CLOUD_INSTALL_DIR:-/opt/allde-cloud}"
DATA_DIR="${ALLDE_CLOUD_HOME:-/var/lib/allde-cloud}"
PROJECTS_DIR="${ALLDE_CLOUD_PROJECTS:-$DATA_DIR/projects}"
PORT="${ALLDE_CLOUD_PORT:-8760}"
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"

NODE_BIN="$(command -v node 2>/dev/null || true)"
NODE_MAJOR=0
if [ -n "$NODE_BIN" ]; then
  NODE_MAJOR="$("$NODE_BIN" -p "Number(process.versions.node.split('.')[0])" 2>/dev/null || echo 0)"
fi

mkdir -p "$INSTALL_DIR" "$DATA_DIR" "$PROJECTS_DIR"

if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "[0/3] 未检测到 Node.js 20+，正在自动下载便携版 Node.js v22.14.0 ..."
  ARCH_RAW="$(uname -m)"
  case "$ARCH_RAW" in
    aarch64|arm64) ARCH_SLUG="arm64" ;;
    *) ARCH_SLUG="x64" ;;
  esac
  NODE_HOME="$INSTALL_DIR/node-runtime"
  mkdir -p "$NODE_HOME"
  if [ -f /etc/alpine-release ]; then
    URLS="https://unofficial-builds.nodejs.org/download/release/v22.14.0/node-v22.14.0-linux-${ARCH_SLUG}-musl.tar.gz"
  else
    URLS="https://nodejs.org/dist/v22.14.0/node-v22.14.0-linux-${ARCH_SLUG}.tar.gz https://npmmirror.com/mirrors/node/v22.14.0/node-v22.14.0-linux-${ARCH_SLUG}.tar.gz"
  fi
  OK=0
  for U in $URLS; do
    if command -v curl >/dev/null 2>&1; then
      if curl -fsSL --connect-timeout 15 --max-time 210 "$U" | tar -xz --strip-components=1 -C "$NODE_HOME"; then OK=1; break; fi
    elif command -v wget >/dev/null 2>&1; then
      if wget -T 30 -qO- "$U" | tar -xz --strip-components=1 -C "$NODE_HOME"; then OK=1; break; fi
    fi
  done
  if [ "$OK" -ne 1 ] || [ ! -x "$NODE_HOME/bin/node" ]; then
    echo "[错误] 自动下载 Node.js 22 失败，请手动安装 Node.js 20+ 后重试。" >&2
    exit 1
  fi
  NODE_BIN="$NODE_HOME/bin/node"
fi

echo "[1/3] 同步 AllDe Cloud Server 到 $INSTALL_DIR ..."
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
ExecStart=$NODE_BIN $INSTALL_DIR/server.cjs
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now allde-cloud.service
  sleep 2
  TOKEN="$(ALLDE_CLOUD_HOME="$DATA_DIR" "$NODE_BIN" "$INSTALL_DIR/server.cjs" --print-token)"
  echo "[3/3] 安装完成！"
  echo "  服务状态: systemctl status allde-cloud"
  echo "  访问地址: http://<你的服务器IP或域名>:$PORT"
  echo "  连接令牌: $TOKEN"
else
  echo "[2/3] 当前不是 root 或无 systemd，直接以后台方式启动..."
  nohup env ALLDE_CLOUD_HOME="$DATA_DIR" ALLDE_CLOUD_PROJECTS="$PROJECTS_DIR" ALLDE_CLOUD_PORT="$PORT" \
    "$NODE_BIN" "$INSTALL_DIR/server.cjs" >"$DATA_DIR/stdout.log" 2>&1 &
  sleep 2
  TOKEN="$(ALLDE_CLOUD_HOME="$DATA_DIR" "$NODE_BIN" "$INSTALL_DIR/server.cjs" --print-token)"
  echo "[3/3] 已启动！"
  echo "  日志文件: $DATA_DIR/stdout.log"
  echo "  访问地址: http://<你的服务器IP或域名>:$PORT"
  echo "  连接令牌: $TOKEN"
fi
