FROM node:22-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    ca-certificates \
    curl \
    tar \
    gzip \
    python3 \
    build-essential \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/opencode-cloud
COPY . /opt/opencode-cloud

ENV OPENCODE_CLOUD_HOME=/data/opencode-cloud \
    OPENCODE_CLOUD_PROJECTS=/data/projects \
    OPENCODE_CLOUD_HOST=0.0.0.0 \
    OPENCODE_CLOUD_PORT=8760

VOLUME ["/data"]
EXPOSE 8760

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:${OPENCODE_CLOUD_PORT}/healthz || exit 1

CMD ["node", "/opt/opencode-cloud/server.cjs"]
