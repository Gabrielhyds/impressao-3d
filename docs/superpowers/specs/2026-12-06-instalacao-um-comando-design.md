# Instalação com um comando — design

**Data:** 2026-12-06. **Estado:** aprovado pelo dono em conversa ("pode seguir, não quero ter nada
além do Docker na VPS para subir o sistema"); as escolhas de como fazer são do construtor e estão
registradas aqui.

## Intenção

Numa VPS que tenha só o Docker (e o `curl` que o Ubuntu já traz), um comando sobe o Esteira 3D
inteiro: HTTPS, banco, migrações, backup e a tela para criar o primeiro administrador. Nenhum
`.env` para preencher, nenhum Node, nenhum `git`, nenhum build na VPS. Rodar o mesmo comando de
novo atualiza o sistema.

Hoje (fase 0) a instalação exige clonar o repositório, preencher oito variáveis à mão, compilar as
imagens na própria VPS e criar o administrador por variáveis de ambiente ou linha de comando.

## Objetivos

- Na VPS: `curl -fsSL https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main/infra/install.sh | bash -s -- https://loja.com.br`
  e, ao terminar, abrir `https://loja.com.br/app` e criar a conta de administrador no navegador.
- Sem domínio (um computador qualquer com Docker): o mesmo compose sobe em `http://localhost`.
- Rodar o comando de novo atualiza para a última versão publicada, sem perder dados nem sessões.
- Nenhum segredo digitado: sessão, cifra e senha do banco são gerados na primeira subida e ficam
  num volume do Docker.

## Não objetivos

- Instalar o Docker pelo nosso script (o script só avisa como instalar, com o comando oficial).
- Imagens para ARM (Mac com chip Apple, Raspberry): só `linux/amd64`, o que a VPS usa.
- Ambiente de desenvolvimento (Node, pnpm, `pnpm dev`): continua como está, documentado à parte.
- Rotação de segredos e múltiplas réplicas.

## Anti-objetivos

- Senha padrão de banco ou de administrador: nada de `admin/admin`.
- Tela de primeiro acesso que continue aberta depois de existir um usuário.
- Perder a senha do banco por apagar um volume sem aviso: a documentação trata o volume de
  configuração como parte dos dados.

## Restrições

- Só Docker Engine + Compose v2 na VPS (`docker compose`, não `docker-compose`).
- Imagens públicas em `ghcr.io/gabrielhyds/esteira-{api,web,backup,caddy}`, tags `latest` e
  `sha-<7 hex>`, publicadas pelo GitHub Actions a cada push em `main`, plataforma `linux/amd64`.
- Uma única variável define o endereço do site: `PUBLIC_URL` (ex.: `https://loja.com.br`); sem
  ela, `http://localhost`. Ela já existe na API (origem, cookie) e passa a comandar também o Caddy.
- Tudo que o dono vê (tela, documentos, mensagens) em pt-BR; identificadores em inglês.
- Nenhum segredo no repositório; nenhum segredo em `environment:` do compose além do que já era
  público.

## Abordagens consideradas

1. **Script no host gera o `.env` e roda `docker compose up --build`.** Um comando, mas precisa
   de `git` e de compilar na VPS (lento, 4 GB de RAM), e o `.env` continua sendo um arquivo de
   segredos no host. Descartada.
2. **Serviço `init` dentro do próprio compose gera os segredos num volume; imagens prontas vêm
   do GHCR; `install.sh` só baixa o compose, grava `PUBLIC_URL` e roda `docker compose up`.**
   Um comando, só Docker na VPS, segredos fora do host, atualização por `pull`. **Escolhida.**
3. **A API gera e persiste os próprios segredos; Postgres com senha fixa interna.** Mais simples,
   mas deixa uma senha fixa no banco (ainda que só na rede do Docker) e espalha a lógica de
   configuração pela aplicação. Descartada.

## Decisões

- **Imagens prontas.** O CI publica as quatro imagens no GHCR em cada push em `main`. O Caddy vira
  imagem própria (`caddy:2` + `Caddyfile` embutido), para a VPS não precisar de nenhum arquivo além
  do compose. O compose de produção usa só `image:`; um arquivo de override (`infra/docker-compose.build.yml`)
  acrescenta `build:` para o CI e para quem quiser compilar.
- **Segredos.** Serviço `init` (imagem da API, usuário root, `node dist/cli/init-config.js`) escreve
  no volume `config` (`/run/esteira`): `secrets.env` (SESSION_SECRET, APP_ENCRYPTION_KEY,
  DATABASE_URL, REDIS_URL; modo 600, dono uid 1000), `postgres_password` (modo 644, lido pelo
  Postgres via `POSTGRES_PASSWORD_FILE`) e `database_url` (modo 644, lido pelo backup via
  `DATABASE_URL_FILE`). Idempotente: nunca troca o que já existe; refaz só um arquivo derivado que
  falte. A API lê `secrets.env` por `ENV_FILE`, que ela já suporta; o entrypoint passa o mesmo
  arquivo ao `prisma migrate deploy` com `node --env-file-if-exists`.
- **Endereço.** Caddyfile com endereço `{$PUBLIC_URL:http://localhost}`: com `https://dominio` o
  Caddy emite o certificado e redireciona HTTP para HTTPS; com `http://localhost` serve HTTP puro.
  Sem `email` nas opções globais (o Let's Encrypt não exige e deixou de mandar avisos por e-mail).
  O cookie de sessão é `Secure` quando `PUBLIC_URL` é https, e não é quando é http; `trust proxy`
  continua ligado em produção.
- **Primeiro acesso.** `GET /api/v1/setup` devolve `{ needed }`; `POST /api/v1/setup` cria o
  primeiro administrador (nome, e-mail, senha), só enquanto não existe nenhum usuário, numa
  transação serializável (dois navegadores ao mesmo tempo: um 201, outro 409), e já deixa a pessoa
  logada. No painel, `/app/primeiro-acesso` mostra o formulário; sem usuários, qualquer rota do
  painel leva para lá; com usuários, a página manda para o login. `ADMIN_*` continua funcionando
  para quem preferir variáveis.
- **`install.sh`.** Bash, sem perguntas: exige `docker compose`; usa `/opt/esteira` (ou
  `$HOME/esteira` se não puder escrever); baixa `infra/docker-compose.yml` de `main`; grava
  `PUBLIC_URL` no `.env` ao lado do compose quando recebe o argumento (sem argumento mantém o que
  há, ou `http://localhost` na primeira vez); `docker compose pull` e `up -d --remove-orphans`;
  espera a API ficar saudável e imprime o endereço para abrir. Variáveis opcionais no mesmo `.env`:
  `NUXT_PUBLIC_BUSINESS_NAME`, `TZ`, `BACKUP_RETENTION_DAYS`, `RCLONE_REMOTE`, `ESTEIRA_TAG`.
- **CI prova o caminho todo.** Além de construir as imagens, o CI sobe o compose de produção com
  elas (sem `PUBLIC_URL`, portanto `http://localhost`), e pelo Caddy confere: health 200, ícone
  do Nuxt 200, `setup` 200 `needed: true`, criação do administrador 201 com cookie, `me` 200,
  `setup` de novo 409, CLI `users reset-password` funcionando. Depois publica as imagens.
- **Documentação.** `docs/instalacao-vps.md` vira: servidor, Docker, domínio, o comando,
  primeiro acesso, cópia externa, atualizar. `docs/operacao.md` e o README seguem. `deploy.sh`
  sai (substituído por `install.sh`); `.env.example` passa a ser só para desenvolvimento e ganha
  `ENV_FILE`.

## O que fica para o construtor

Nomes de arquivos e funções fora dos citados, textos exatos das mensagens em pt-BR, layout da
tela de primeiro acesso (segue o da tela de login), ordem dos passos nos documentos.
