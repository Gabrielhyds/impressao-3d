#!/usr/bin/env bash
# Atualiza o código e (re)sobe tudo com o Compose de produção.
# Rodar no servidor, de qualquer pasta: infra/deploy.sh (ou bash infra/deploy.sh).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "Falta o .env na raiz do repositório. Copie de .env.example e preencha." >&2
  exit 1
fi

git pull --ff-only
docker compose -f infra/docker-compose.yml --env-file .env up -d --build --remove-orphans
docker compose -f infra/docker-compose.yml --env-file .env ps
