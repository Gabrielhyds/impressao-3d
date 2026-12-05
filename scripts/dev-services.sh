#!/usr/bin/env bash
# Sobe Postgres 16 e Redis 7 locais, sem Docker, para desenvolvimento e testes.
# Existe para quem não tem Docker na máquina (ou não pode rodá-lo). Quem tem Docker usa:
#   docker compose -f infra/docker-compose.dev.yml up -d
#
# Uso: scripts/dev-services.sh start|stop|status
# Portas: PGPORT (padrão 5432) e REDIS_PORT (padrão 6379). Dados ficam em .local/ (ignorado pelo git).
# Cria o usuário esteira/esteira e os bancos esteira e esteira_test.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
LOCAL_DIR="$ROOT/.local"
PGDATA="$LOCAL_DIR/pg"
PGSOCK="$LOCAL_DIR/pg-run"
PGPORT="${PGPORT:-5432}"
REDIS_DIR="$LOCAL_DIR/redis"
REDIS_PORT="${REDIS_PORT:-6379}"
DB_USER=esteira
DB_PASS=esteira

find_pg_bin() {
  if command -v pg_ctl >/dev/null 2>&1; then
    dirname "$(command -v pg_ctl)"
    return
  fi
  local candidate
  candidate=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)
  if [ -n "$candidate" ]; then
    echo "$candidate"
    return
  fi
  echo "PostgreSQL não encontrado: instale o PostgreSQL 16 ou use o Docker Compose." >&2
  exit 1
}
PG_BIN=$(find_pg_bin)
command -v redis-server >/dev/null 2>&1 || {
  echo "Redis não encontrado: instale o redis-server ou use o Docker Compose." >&2
  exit 1
}

# O Postgres se recusa a rodar como root: nesse caso delega ao usuário postgres.
as_pg() {
  if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi
}
pg_running() { as_pg "$PG_BIN/pg_ctl -D $PGDATA status" >/dev/null 2>&1; }
redis_running() { redis-cli -p "$REDIS_PORT" ping 2>/dev/null | grep -q PONG; }

PSQL_ADMIN="$PG_BIN/psql -h $PGSOCK -p $PGPORT -U postgres -tA -v ON_ERROR_STOP=1"

ensure_db_objects() {
  if [ "$(as_pg "$PSQL_ADMIN -c \"SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'\"")" != 1 ]; then
    # CREATEDB: o `prisma migrate dev` cria um banco-sombra temporário.
    as_pg "$PSQL_ADMIN -c \"CREATE ROLE $DB_USER LOGIN CREATEDB PASSWORD '$DB_PASS'\"" >/dev/null
  fi
  local db
  for db in esteira esteira_test; do
    if [ "$(as_pg "$PSQL_ADMIN -c \"SELECT 1 FROM pg_database WHERE datname='$db'\"")" != 1 ]; then
      as_pg "$PSQL_ADMIN -c \"CREATE DATABASE $db OWNER $DB_USER\"" >/dev/null
    fi
  done
}

start_pg() {
  mkdir -p "$PGDATA" "$PGSOCK"
  if [ "$(id -u)" = 0 ]; then chown postgres "$PGDATA" "$PGSOCK"; fi
  if [ ! -f "$PGDATA/PG_VERSION" ]; then
    as_pg "$PG_BIN/initdb -D $PGDATA -U postgres --auth-local=trust --auth-host=scram-sha-256 -E UTF8 --locale=C.UTF-8" >/dev/null
  fi
  if ! pg_running; then
    as_pg "$PG_BIN/pg_ctl -D $PGDATA -l $PGDATA/server.log -o '-p $PGPORT -k $PGSOCK -c listen_addresses=localhost' -w start" >/dev/null
  fi
  ensure_db_objects
}

start_redis() {
  mkdir -p "$REDIS_DIR"
  if ! redis_running; then
    redis-server --port "$REDIS_PORT" --bind 127.0.0.1 --dir "$REDIS_DIR" --appendonly yes \
      --daemonize yes --pidfile "$REDIS_DIR/redis.pid" --logfile "$REDIS_DIR/redis.log"
  fi
}

status() {
  if pg_running; then echo "postgres: up ($PGPORT)"; else echo "postgres: down"; fi
  if redis_running; then echo "redis: up ($REDIS_PORT)"; else echo "redis: down"; fi
}

case "${1:-}" in
  start)
    start_pg
    start_redis
    echo "Serviços no ar. Use no .env:"
    echo "  DATABASE_URL=postgresql://$DB_USER:$DB_PASS@localhost:$PGPORT/esteira"
    echo "  REDIS_URL=redis://localhost:$REDIS_PORT"
    echo "Banco de testes (.env.test): postgresql://$DB_USER:$DB_PASS@localhost:$PGPORT/esteira_test"
    ;;
  stop)
    if pg_running; then as_pg "$PG_BIN/pg_ctl -D $PGDATA -m fast -w stop" >/dev/null; fi
    if redis_running; then redis-cli -p "$REDIS_PORT" shutdown >/dev/null 2>&1 || true; fi
    status
    ;;
  status) status ;;
  *)
    echo "Uso: $0 start|stop|status" >&2
    exit 2
    ;;
esac
