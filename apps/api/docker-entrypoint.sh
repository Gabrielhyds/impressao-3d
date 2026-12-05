#!/bin/sh
# Aplica as migrações pendentes do banco e sobe a API.
set -eu
pnpm exec prisma migrate deploy
exec node dist/main.js
