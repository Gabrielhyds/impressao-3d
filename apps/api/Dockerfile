# syntax=docker/dockerfile:1
# API (NestJS + Prisma). Construir a partir da raiz do repositório:
#   docker build -f apps/api/Dockerfile .
# Imagem Debian (glibc): o argon2 traz binários pré-compilados só para glibc.

FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app
# Só os manifestos primeiro, para o cache de camadas reaproveitar a instalação.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
# --ignore-scripts: o "prepare" da raiz instala hooks do git (não há .git aqui); o argon2 já vem
# pré-compilado e o cliente do Prisma é gerado explicitamente logo abaixo.
RUN pnpm install --frozen-lockfile --filter api... --ignore-scripts
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @esteira/shared build \
  && pnpm --filter api exec prisma generate \
  && pnpm --filter api build

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=3000 PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true CHECKPOINT_DISABLE=1
# openssl: os motores do Prisma precisam da libssl. /data recebe os volumes de uploads e backups.
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate \
  && apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /data/uploads /data/backups && chown -R node:node /data
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --prod --frozen-lockfile --filter api... --ignore-scripts
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY apps/api/prisma apps/api/prisma
COPY apps/api/docker-entrypoint.sh apps/api/
# Gera o cliente do Prisma e baixa os motores (consulta e migração) ainda no build, para o
# container subir sem depender da rede.
RUN cd apps/api && pnpm exec prisma generate
WORKDIR /app/apps/api
USER node
EXPOSE 3000
# Aplica as migrações pendentes e sobe a API.
CMD ["./docker-entrypoint.sh"]
