#!/usr/bin/env bash
# Instala ou atualiza o Esteira 3D numa máquina com Docker (ou sem: instala o Docker se faltar). Sem perguntas.
#
#   curl -fsSL https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main/infra/install.sh | bash -s -- https://seu-dominio.com.br
#
# O argumento é o endereço público: https://dominio, ou http://IP-da-VPS sem domínio. Só isso: sem
# /caminho, porta ou ?consulta, porque o Caddy serve o site exatamente nesse endereço. Sem argumento,
# mantém o PUBLIC_URL já gravado (ou http://localhost na primeira vez) e só atualiza as imagens.
# Rodar de novo é a forma de atualizar: nada é apagado. No final, enquanto ninguém criou o
# administrador, mostra o código de primeiro acesso que a tela do painel pede.
#
# A instalação da fase 0 (clone do repositório em /opt/esteira) não é atualizada por este script:
# ele reconhece o clone e aponta para "Vindo da instalação anterior" em docs/instalacao-vps.md.
#
# Também instala o comando `esteira` (status, logs, backup, restaurar, atualizar, senha).
#
# Variáveis opcionais: ESTEIRA_DIR (padrão /opt/esteira, ou $HOME/esteira se não puder escrever),
# ESTEIRA_BIN_DIR (onde fica o comando esteira; padrão /usr/local/bin), ESTEIRA_SOURCE (de onde
# baixar o docker-compose.yml e o esteira) e ESTEIRA_TAG (versão das imagens; vai para o .env).
set -euo pipefail

SOURCE="${ESTEIRA_SOURCE:-https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main}"
DEFAULT_URL="http://localhost"

fail() {
  echo "$*" >&2
  exit 1
}

usage() {
  fail "Uso: install.sh https://seu-dominio.com.br
Só https://dominio ou http://IP, sem /caminho, porta ou ?consulta: o Caddy serve o site exatamente nesse endereço."
}

parse_args() {
  PUBLIC_URL_ARG="${1:-}"
  if [ -n "$PUBLIC_URL_ARG" ]; then
    PUBLIC_URL_ARG="${PUBLIC_URL_ARG%/}"
    # Esquema + nome (domínio ou IPv4) e nada mais; é isso que vira endereço do site no Caddy.
    if ! printf '%s' "$PUBLIC_URL_ARG" | grep -Eq '^https?://[A-Za-z0-9.-]+$'; then
      usage
    fi
  fi
}

# Com `curl | bash` a entrada padrão é o próprio script: nenhum comando pode lê-la (daí os </dev/null).
# Sem Docker nenhum, o instalador oficial é rodado aqui mesmo; só não há o que fazer com um Docker
# antigo (sem `docker compose`) nem sem ser root.
check_docker() {
  if docker compose version >/dev/null 2>&1 </dev/null; then return 0; fi
  if command -v docker >/dev/null 2>&1; then
    fail "Este Docker é antigo, sem docker compose. Instale o plugin (apt-get install docker-compose-plugin) ou o Docker oficial (curl -fsSL https://get.docker.com | sh) e rode o comando de novo."
  fi
  if [ "$(id -u)" -ne 0 ]; then
    fail "O Docker não está instalado e só o root pode instalá-lo. Entre como root ou use sudo e rode o comando de novo."
  fi
  echo "Instalando o Docker pelo instalador oficial (get.docker.com)..."
  curl -fsSL https://get.docker.com | sh ||
    fail "Não consegui instalar o Docker. Veja a saída acima e tente à mão: curl -fsSL https://get.docker.com | sh"
  hash -r
  docker compose version >/dev/null 2>&1 </dev/null ||
    fail "O Docker foi instalado, mas docker compose não respondeu. Veja a saída acima."
}

# Sem ESTEIRA_DIR, /opt/esteira, ou ~/esteira para quem não pode escrever em /opt. Dado de fora
# (pelo `esteira atualizar`, ou à mão), é uma ordem: cair em outro diretório criaria uma segunda
# instalação, e o `up -d` no mesmo projeto do compose reconfiguraria a de verdade com localhost.
choose_dir() {
  if [ -n "${ESTEIRA_DIR:-}" ]; then
    mkdir -p "$ESTEIRA_DIR" 2>/dev/null && [ -w "$ESTEIRA_DIR" ] ||
      fail "Sem permissão para escrever em $ESTEIRA_DIR. Entre como root ou use sudo (sudo esteira atualizar) e rode de novo."
    return 0
  fi
  local dir=/opt/esteira
  if ! mkdir -p "$dir" 2>/dev/null || [ ! -w "$dir" ]; then
    dir="$HOME/esteira"
    mkdir -p "$dir"
  fi
  ESTEIRA_DIR="$dir"
}

# A fase 0 instalava por clone do repositório, com outro compose (infra/docker-compose.yml) e um .env
# cheio de segredos. Não dá para atualizar por cima sem perder o banco: a migração é manual e documentada.
check_old_install() {
  if [ -d "$ESTEIRA_DIR/.git" ] && [ -f "$ESTEIRA_DIR/infra/docker-compose.yml" ]; then
    fail "Em $ESTEIRA_DIR há a instalação antiga (clone do repositório). Nada foi alterado.
Siga 'Vindo da instalação anterior' em docs/instalacao-vps.md para migrar os dados e então rode este comando de novo."
  fi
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
  fail "A API não ficou saudável em 2 minutos. Veja os logs em $ESTEIRA_DIR com: docker compose logs api"
}

# A API responder dentro da rede do Docker não prova que o site abre: o Caddy precisa estar de pé na
# porta 80 e reconhecer o endereço. Com https, a resposta é o redirecionamento para https (sem erro).
check_site() {
  local host="${1#*://}"
  if ! curl -fsS -o /dev/null --retry 10 --retry-delay 3 --retry-all-errors \
    -H "Host: $host" http://127.0.0.1/api/v1/health </dev/null; then
    fail "A API subiu, mas o site não respondeu na porta 80 para $host. Veja os logs em $ESTEIRA_DIR com: docker compose logs caddy"
  fi
}

# As imagens que um `pull` de latest deixa sem tag ficariam para sempre; só as nossas (pelo rótulo
# que o CI põe), para não mexer em outros projetos da mesma máquina. Falhar aqui não é grave.
prune_images() {
  docker image prune -f --filter "label=org.opencontainers.image.source=https://github.com/Gabrielhyds/impressao-3d" </dev/null >/dev/null ||
    echo "Aviso: não consegui apagar as imagens antigas (docker image prune). O sistema está no ar mesmo assim." >&2
}

# O comando `esteira` vai para um diretório do PATH; sem permissão lá, fica ao lado do compose e o
# final avisa. Baixa num .tmp e troca com mv: `esteira atualizar` roda este script, e o bash lê o
# arquivo do comando enquanto o executa; sobrescrevê-lo no lugar o quebraria no meio.
install_cli() {
  local bin_dir="${ESTEIRA_BIN_DIR:-/usr/local/bin}"
  if mkdir -p "$bin_dir" 2>/dev/null && [ -w "$bin_dir" ]; then
    CLI_PATH="$bin_dir/esteira"
    CLI_NOTE=""
  else
    CLI_PATH="$ESTEIRA_DIR/esteira"
    CLI_NOTE="O comando esteira ficou em $CLI_PATH (sem permissão em $bin_dir)."
  fi
  curl -fsSL "$SOURCE/infra/esteira" -o "$CLI_PATH.tmp" </dev/null ||
    fail "Não consegui baixar o comando esteira de $SOURCE. Confira a internet da máquina e tente de novo."
  chmod 755 "$CLI_PATH.tmp"
  mv "$CLI_PATH.tmp" "$CLI_PATH"
}

# A porta 3000 não é exposta e, com https, o Caddy na 80 só redireciona: a consulta à API é feita
# por dentro do container, com o Node da própria imagem. Imprime o corpo; falha se a resposta falhar.
api_get() {
  docker compose exec -T api node -e "fetch('http://localhost:3000/api/v1/$1').then(async (r) => { process.stdout.write(await r.text()); process.exit(r.ok ? 0 : 1); }).catch(() => process.exit(1))" </dev/null
}

# Enquanto ninguém criou o administrador, o código de primeiro acesso é o que falta para entrar; ele
# fica no volume de configuração e só quem está na máquina o vê. Depois do primeiro acesso, nada.
setup_hint() {
  local url="$1" status code
  if ! status="$(api_get setup 2>/dev/null)"; then
    echo "Para ver o código de primeiro acesso: esteira status"
    return 0
  fi
  case "$status" in
  *'"needed":true'*)
    if code="$(docker compose exec -T api cat /run/esteira/setup_code </dev/null 2>/dev/null)" && [ -n "$code" ]; then
      echo "Abra $url/app e use o código de primeiro acesso: $code"
    else
      echo "Para ver o código de primeiro acesso: esteira status"
    fi
    ;;
  esac
}

main() {
  parse_args "$@"
  check_docker
  choose_dir
  check_old_install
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
  curl -fsSL "$SOURCE/infra/docker-compose.yml" -o docker-compose.yml.tmp </dev/null ||
    fail "Não consegui baixar o docker-compose.yml de $SOURCE. Confira a internet da máquina e tente de novo."
  mv docker-compose.yml.tmp docker-compose.yml
  install_cli
  echo "Baixando as imagens..."
  docker compose pull </dev/null ||
    fail "Não consegui baixar as imagens do ghcr.io. Se o erro acima diz 'denied' ou 'unauthorized', as imagens ainda não estão públicas: veja 'Problemas comuns' em docs/instalacao-vps.md."
  echo "Subindo os serviços..."
  docker compose up -d --remove-orphans </dev/null ||
    fail "Não consegui subir os serviços. Veja o erro acima; se for porta 80 ou 443 ocupada, desligue o outro servidor web desta máquina."
  wait_for_api
  check_site "$public_url"
  prune_images

  local hint
  hint="$(setup_hint "$public_url")"
  if [ "$first_install" = true ]; then
    case "$hint" in
    Abra*) echo "Pronto. $hint" ;;
    # Sem .env mas com o banco de uma instalação anterior: o administrador já existe.
    "") echo "Pronto. O sistema está em $public_url." ;;
    *)
      echo "Pronto. Abra $public_url/app para criar o administrador."
      echo "$hint"
      ;;
    esac
  else
    echo "Atualizado. O sistema está em $public_url."
    [ -z "$hint" ] || echo "$hint"
  fi
  # Com o comando no PATH, basta `esteira`; fora dele, o caminho inteiro.
  local cli="esteira"
  [ -z "$CLI_NOTE" ] || cli="$CLI_PATH"
  echo "Para operar: $cli status | logs | backup | restaurar | atualizar | senha"
  [ -z "$CLI_NOTE" ] || echo "$CLI_NOTE"
}

main "$@"
