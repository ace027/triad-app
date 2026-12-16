FROM node:22-bookworm-slim AS build
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY apps apps
COPY packages packages
RUN pnpm --filter @agenthub/web build

FROM node:22-bookworm-slim
ARG CLAUDE_CODE_VERSION=2.1.348
ARG CODEX_VERSION=0.178.0
RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates curl \
 && mkdir -p -m 755 /etc/apt/keyrings \
 && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o /etc/apt/keyrings/githubcli-archive-keyring.gpg \
 && chmod go+r /etc/apt/keyrings/githubcli-archive-keyring.gpg \
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" > /etc/apt/sources.list.d/github-cli.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends gh \
 && rm -rf /var/lib/apt/lists/*
RUN npm i -g @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} @openai/codex@${CODEX_VERSION} \
 && corepack enable
# Any host UID must be able to write here (compose runs as HOST_UID:HOST_GID).
# World-writable and safe.directory '*' are acceptable only because this is a
# single-user container with an arbitrary host UID (see README Security notes).
RUN mkdir -p /home/agenthub /data && chmod 0777 /home/agenthub /data \
 && git config --system safe.directory '*' \
 && git config --system credential.https://github.com.helper '!gh auth git-credential'
WORKDIR /app
COPY --from=build /app /app
WORKDIR /app/apps/server
ENV WEB_DIST=/app/apps/web/dist DATA_DIR=/data HOME=/home/agenthub PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD curl -fsS localhost:3000/api/health || exit 1
CMD ["node", "--import", "tsx", "src/index.ts"]
