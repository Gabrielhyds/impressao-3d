#!/usr/bin/env bash
# Backup diário: dump do PostgreSQL (pg_dump -Fc) e tar.gz dos uploads, retenção local e cópia
# externa opcional via rclone. Escreve $BACKUP_DIR/status.json, que a API lê e mostra no health.
#
# Variáveis: DATABASE_URL ou DATABASE_URL_FILE (uma das duas; no compose é o arquivo gerado
# pelo serviço init), BACKUP_DIR (padrão /data/backups),
# UPLOADS_DIR (padrão /data/uploads), BACKUP_RETENTION_DAYS (padrão 14) e
# RCLONE_REMOTE (opcional, ex.: gdrive:esteira-backups).
set -euo pipefail

# No compose a URL vem do arquivo gerado pelo serviço init (DATABASE_URL_FILE), não do ambiente.
if [ -z "${DATABASE_URL:-}" ] && [ -n "${DATABASE_URL_FILE:-}" ]; then
  DATABASE_URL=$(cat "$DATABASE_URL_FILE")
fi
: "${DATABASE_URL:?defina DATABASE_URL ou DATABASE_URL_FILE}"
BACKUP_DIR="${BACKUP_DIR:-/data/backups}"
UPLOADS_DIR="${UPLOADS_DIR:-/data/uploads}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
RCLONE_REMOTE="${RCLONE_REMOTE:-}"
STATUS_FILE="$BACKUP_DIR/status.json"

# O "?schema=public" que o Prisma aceita não é parâmetro válido para o pg_dump.
db_url=$(printf '%s' "$DATABASE_URL" | sed -E 's/\?schema=[A-Za-z0-9_]+$//')

mkdir -p "$BACKUP_DIR"

external=false
if [ -n "$RCLONE_REMOTE" ]; then external=true; fi

# Último sucesso registrado: em caso de falha ele é mantido no status.
previous_success=""
if [ -f "$STATUS_FILE" ]; then
  previous_success=$(jq -r '.lastSuccessAt // empty' "$STATUS_FILE" 2>/dev/null || true)
fi

# write_status <lastSuccessAt ou ""> <lastError ou ""> [arquivos...]
write_status() {
  local last="$1" err="$2"
  shift 2
  local tmp="$STATUS_FILE.tmp"
  printf '%s\n' "$@" | jq -R . | jq -s \
    --arg last "$last" --arg err "$err" --argjson ext "$external" \
    '{ lastSuccessAt: (if $last == "" then null else $last end),
       externalCopyConfigured: $ext,
       files: map(select(. != "")),
       lastError: (if $err == "" then null else $err end) }' > "$tmp"
  mv "$tmp" "$STATUS_FILE"
}

step="início"
partial=""
on_error() {
  local msg="$step falhou (linha $1)"
  echo "backup: ERRO: $msg" >&2
  # Arquivo pela metade não fica para trás; se nem isso der certo, o status ainda é gravado.
  if [ -n "$partial" ]; then rm -f -- "$partial" || true; fi
  write_status "$previous_success" "$msg" || true
  exit 1
}
trap 'on_error $LINENO' ERR

stamp=$(date -u +%Y%m%d-%H%M%S)
files=()

step="pg_dump"
db_file="db-$stamp.dump"
partial="$BACKUP_DIR/$db_file.part"
pg_dump --format=custom --no-owner --file "$partial" "$db_url"
mv "$partial" "$BACKUP_DIR/$db_file"
files+=("$db_file")
echo "backup: banco salvo em $db_file"

if [ -d "$UPLOADS_DIR" ]; then
  step="tar dos uploads"
  up_file="uploads-$stamp.tar.gz"
  partial="$BACKUP_DIR/$up_file.part"
  tar -czf "$partial" -C "$UPLOADS_DIR" .
  mv "$partial" "$BACKUP_DIR/$up_file"
  files+=("$up_file")
  echo "backup: uploads salvos em $up_file"
fi

step="retenção"
partial=""
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'uploads-*.tar.gz' \) \
  -mtime +"$BACKUP_RETENTION_DAYS" -print -delete | sed 's/^/backup: apagado por retenção: /'
# Restos de uma execução interrompida no meio (queda do container) com mais de 2 h.
find "$BACKUP_DIR" -maxdepth 1 -type f -name '*.part' -mmin +120 -delete

if $external; then
  step="rclone copy"
  for f in "${files[@]}"; do
    rclone copy "$BACKUP_DIR/$f" "$RCLONE_REMOTE" --no-traverse
  done
  echo "backup: cópia externa enviada para $RCLONE_REMOTE"
fi

step="status"
write_status "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "" "${files[@]}"
echo "backup: concluído"
