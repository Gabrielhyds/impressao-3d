#!/usr/bin/env bash
# Restaura um dump feito pelo backup.sh no banco apontado por DATABASE_URL, substituindo o que
# existe lá. Uso: restore.sh /data/backups/db-20261205-030000.dump
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL não definida}"
dump="${1:?informe o arquivo .dump}"
if [ ! -f "$dump" ]; then
  echo "restore: arquivo não encontrado: $dump" >&2
  exit 1
fi
db_url=$(printf '%s' "$DATABASE_URL" | sed -E 's/\?schema=[A-Za-z0-9_]+$//')

pg_restore --clean --if-exists --no-owner --no-privileges --dbname "$db_url" "$dump"
echo "restore: concluído a partir de $dump"
