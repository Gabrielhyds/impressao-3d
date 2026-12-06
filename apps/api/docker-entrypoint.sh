#!/bin/sh
# Aplica as migrações pendentes do banco e sobe a API.
# ENV_FILE (opcional) é o secrets.env gerado pelo serviço init: a API o lê sozinha, o Prisma não.
# Sem pnpm aqui: como usuário node, o corepack tentaria baixar o pnpm da rede a cada container novo.
set -eu
node ${ENV_FILE:+--env-file-if-exists="$ENV_FILE"} node_modules/prisma/build/index.js migrate deploy
exec node dist/main.js
