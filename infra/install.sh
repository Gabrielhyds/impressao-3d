#!/usr/bin/env bash
# Instala ou atualiza o Esteira 3D numa máquina que só tem Docker. Sem perguntas.
#
#   curl -fsSL https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main/infra/install.sh | bash -s -- https://seu-dominio.com.br
#
# O argumento é o endereço público (https://dominio, ou http://IP-da-VPS sem domínio). Sem argumento,
# mantém o PUBLIC_URL já gravado (ou http://localhost na primeira vez) e só atualiza as imagens.
# Rodar de novo é a forma de atualizar: nada é apagado.
#
# Variáveis opcionais: ESTEIRA_DIR (padrão /opt/esteira, ou $HOME/esteira se não puder escrever),
# ESTEIRA_SOURCE (de onde baixar o docker-compose.yml) e ESTEIRA_TAG (versão das imagens; vai para o .env).
set -euo pipefail

SOURCE="${ESTEIRA_SOURCE:-https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main}"
DEFAULT_URL="http://localhost"

fail() {
  echo "$*" >&2
  exit 1
}

parse_args() {
  PUBLIC_URL_ARG="${1:-}"
  if [ -n "$PUBLIC_URL_ARG" ]; then
    case "$PUBLIC_URL_ARG" in
      http://* | https://*) PUBLIC_URL_ARG="${PUBLIC_URL_ARG%/}" ;;
      *) fail "Uso: install.sh https://seu-dominio.com.br" ;;
    esac
  fi
}

check_docker() {
  # Com `curl | bash` a entrada padrão é o próprio script: nenhum comando pode lê-la.
  if ! docker compose version >/dev/null 2>&1 </dev/null; then
    fail "Instale o Docker primeiro: curl -fsSL https://get.docker.com | sh"
  fi
}

choose_dir() {
  local dir="${ESTEIRA_DIR:-/opt/esteira}"
  if ! mkdir -p "$dir" 2>/dev/null || [ ! -w "$dir" ]; then
    dir="$HOME/esteira"
    mkdir -p "$dir"
  fi
  ESTEIRA_DIR="$dir"
}

# Define ou substitui CHAVE=valor no .env, preservando as outras linhas e a ordem.
set_env_var() {
  local key="$1" value="$2" file=".env"
  touch "$file"
  if grep -q "^${key}=" "$file"; then
    awk -v k="$key" -v v="$value" 'index($0, k "=") == 1 { print k "=" v; next } { print }' \
      "$file" >"$file.tmp"
    mv "$file.tmp" "$file"
  else
    printf '%s=%s\n' "$key" "$value" >>"$file"
  fi
}

current_public_url() {
  [ -f .env ] || return 0
  sed -n 's/^PUBLIC_URL=//p' .env | tail -n 1
}

wait_for_api() {
  echo "Aguardando a API ficar saudável..."
  local id status
  for _ in $(seq 1 40); do
    id="$(docker compose ps -q api </dev/null)"
    status="$(docker inspect -f '{{.State.Health.Status}}' "$id" </dev/null 2>/dev/null || echo starting)"
    if [ "$status" = "healthy" ]; then return 0; fi
    sleep 3
  done
  echo "A API não ficou saudável em 2 minutos. Veja os logs em $ESTEIRA_DIR com: docker compose logs api" >&2
  exit 1
}

main() {
  parse_args "$@"
  check_docker
  choose_dir
  cd "$ESTEIRA_DIR"

  local first_install=false
  [ -f .env ] || first_install=true
  if [ -n "$PUBLIC_URL_ARG" ]; then
    set_env_var PUBLIC_URL "$PUBLIC_URL_ARG"
  elif [ -z "$(current_public_url)" ]; then
    set_env_var PUBLIC_URL "$DEFAULT_URL"
  fi
  if [ -n "${ESTEIRA_TAG:-}" ]; then
    set_env_var ESTEIRA_TAG "$ESTEIRA_TAG"
  fi
  local public_url
  public_url="$(current_public_url)"

  echo "Baixando a configuração do Docker Compose para $ESTEIRA_DIR..."
  curl -fsSL "$SOURCE/infra/docker-compose.yml" -o docker-compose.yml.tmp
  mv docker-compose.yml.tmp docker-compose.yml
  echo "Baixando as imagens..."
  docker compose pull </dev/null
  echo "Subindo os serviços..."
  docker compose up -d --remove-orphans </dev/null
  wait_for_api

  if [ "$first_install" = true ]; then
    echo "Pronto. Abra $public_url/app para criar o administrador."
  else
    echo "Atualizado. O sistema está em $public_url."
  fi
}

main "$@"
