#!/bin/sh
# Aplica as migrações pendentes do banco e sobe a API.
# Sem pnpm aqui: como usuário node, o corepack tentaria baixar o pnpm da rede a cada container novo.
set -eu
node node_modules/prisma/build/index.js migrate deploy
exec node dist/main.js
