# syntax=docker/dockerfile:1
# Painel e vitrine (Nuxt). Construir a partir da raiz do repositório:
#   docker build -f apps/web/Dockerfile .

FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NUXT_TELEMETRY_DISABLED=1 CI=true
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app
# Só os manifestos primeiro, para o cache de camadas reaproveitar a instalação.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
# --ignore-scripts: o "prepare" da raiz instala hooks do git (não há .git aqui) e o
# "postinstall" do Nuxt é refeito pelo próprio build.
RUN pnpm install --frozen-lockfile --filter web... --ignore-scripts
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @esteira/shared build && pnpm --filter web build

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
WORKDIR /app
# O build do Nuxt é autocontido (.output traz o servidor e as dependências dele).
COPY --from=build /app/apps/web/.output ./.output
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
