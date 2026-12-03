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

WORKDIR /opt/allde-cloud
COPY . /opt/allde-cloud

ENV ALLDE_CLOUD_HOME=/data/allde-cloud \
    ALLDE_CLOUD_PROJECTS=/data/projects \
    ALLDE_CLOUD_HOST=0.0.0.0 \
    ALLDE_CLOUD_PORT=8760

VOLUME ["/data"]
EXPOSE 8760

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:${ALLDE_CLOUD_PORT}/healthz || exit 1

CMD ["node", "/opt/allde-cloud/server.cjs"]
