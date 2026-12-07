# Esteira 3D

Sistema de apoio para pequenos negócios de impressão 3D: controle de estoque de insumos com ficha de materiais e baixa automática na venda, precificador por canal de venda (Shopee, vitrine própria, feiras e outros), vitrine pública no seu domínio e integração com a Shopee Open Platform para receber pedidos e criar anúncios, um a um ou em massa.

**English:** Esteira 3D is an open-source back office for small 3D printing businesses: inventory of supplies with bills of materials and automatic stock deduction on sale, per-channel pricing (Shopee, own storefront, fairs), a public storefront on your own domain, and a Shopee Open Platform integration to receive orders and create listings individually or in bulk. The UI is in Brazilian Portuguese.

## Estado do projeto

Em construção. A **fase 0 (fundação)** está pronta: monorepo, login com sessão, painel com gestão de usuários, `health`, instalação com um comando numa VPS (instala o Docker se faltar; imagens prontas, HTTPS automático, segredos gerados sozinhos, primeiro acesso pelo navegador com um código que só quem instalou vê), o comando `esteira` para o dia a dia (status, logs, backup, restauração, atualização, senhas), backup diário com cópia externa opcional e integração contínua. Estoque, precificador, vitrine e Shopee vêm nas fases seguintes.

O desenho completo do sistema, com objetivos, modelo de dados, fórmulas do precificador, fluxos da Shopee e as fases de entrega, está em [docs/superpowers/specs/2026-12-05-esteira-3d-design.md](docs/superpowers/specs/2026-12-05-esteira-3d-design.md) (a tabela de fases fica na seção 14).

## Rodar com Docker

Numa máquina com Docker (uma VPS, ou o seu computador), um comando sobe o sistema inteiro com
imagens prontas; se nem o Docker houver, ele o instala (como `root`). Rodar de novo atualiza:

```bash
curl -fsSL https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main/infra/install.sh | bash -s -- https://seu-dominio.com.br
```

Sem o endereço, sobe em `http://localhost`. Ao final, ele mostra o código de primeiro acesso: abra
`/app` e crie o administrador com ele. Junto vem o comando `esteira` (`status`, `logs`, `backup`,
`restaurar`, `atualizar`, `senha`) para o dia a dia. O passo a passo completo (servidor, domínio,
primeiro acesso, backup) está em [docs/instalacao-vps.md](docs/instalacao-vps.md).

## Desenvolver

Você precisa de **Node.js 22.22 ou mais novo** (o arquivo `.nvmrc` diz a versão), do **pnpm 10** (`corepack enable` ativa a versão fixada em `package.json`) e de um **PostgreSQL 16** e um **Redis 7** rodando na sua máquina. Para os dois serviços há duas opções:

```bash
# Opção A: com Docker
docker compose -f infra/docker-compose.dev.yml up -d

# Opção B: sem Docker, com os binários do postgres e do redis instalados na máquina
scripts/dev-services.sh start
```

As duas criam o usuário `esteira` (senha `esteira`) e os bancos `esteira` e `esteira_test`.

Depois:

```bash
git clone https://github.com/Gabrielhyds/impressao-3d.git
cd impressao-3d
cp .env.example .env
```

Abra o `.env` e preencha `SESSION_SECRET` (`openssl rand -base64 48`) e `APP_ENCRYPTION_KEY` (`openssl rand -hex 32`). Os demais valores já apontam para os serviços locais. Então:

```bash
pnpm install
pnpm --filter api db:deploy
pnpm dev
```

A API sobe em `http://localhost:3001` e o painel em `http://localhost:3000`. Abra [http://localhost:3000/app](http://localhost:3000/app): sem nenhum usuário, o painel mostra a tela de primeiro acesso para criar o administrador (em desenvolvimento, com `SETUP_CODE` vazio no `.env`, ela não pede código). Se preferir, preencha os três `ADMIN_*` no `.env` antes de subir a API, ou crie o administrador pela linha de comando:

```bash
pnpm --filter api cli users create-admin --email ana@exemplo.com --name Ana --password 'senha-forte-1'
```

A API, o CLI e os scripts `db:migrate`/`db:deploy` leem o `.env` da raiz sozinhos (o Prisma chamado direto só lê um `.env` dentro de `apps/api/`).

Outros comandos úteis: `pnpm test` (testes de tudo; os da API usam o banco `esteira_test`), `pnpm lint`, `pnpm typecheck`, `pnpm build`, e `pnpm --filter web e2e` (teste de navegador do painel, com a API e o painel já no ar). Para compilar as imagens Docker aqui em vez de baixá-las: `docker compose -f infra/docker-compose.yml -f infra/docker-compose.build.yml build`.

## Documentação

- [Instalação na VPS](docs/instalacao-vps.md): servidor, Docker, domínio, o comando único e o primeiro acesso.
- [Operação](docs/operacao.md): o comando `esteira` (status, logs, backup, restauração, atualização, senhas), cópia externa no Google Drive e disco.
- [Guia da Shopee](docs/guia-shopee.md): o que pedir à Shopee desde já para a integração das fases 4 e 5.
- [Contribuindo](CONTRIBUTING.md) e [segurança](SECURITY.md).

## Licença

Copyright (C) 2026 Gabrielhyds

Este programa é software livre: você pode redistribuí-lo e/ou modificá-lo sob os termos da GNU Affero General Public License, versão 3, conforme publicada pela Free Software Foundation. O programa é distribuído na esperança de que seja útil, mas **sem nenhuma garantia**. O texto completo da licença está no arquivo [LICENSE](LICENSE).
