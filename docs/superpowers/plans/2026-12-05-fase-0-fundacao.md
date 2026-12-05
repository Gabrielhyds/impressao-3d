# Fase 0 (Fundação) — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Colocar no ar, no domínio do dono, o esqueleto do Esteira 3D: monorepo com API NestJS e app Nuxt, banco e Redis, login com perfis, painel vazio, vitrine "em breve", Docker Compose com HTTPS, backup com cópia externa, CI e documentação de comunidade sob AGPL-3.0.

**Architecture:** Monorepo pnpm com `apps/api` (NestJS 12, REST em `/api/v1`, sessões em cookie guardadas no Redis, Prisma 6 sobre PostgreSQL 16), `apps/web` (Nuxt 4 + Nuxt UI 4; vitrine em `/` com SSR, painel em `/app` como SPA) e `packages/shared` (schemas Zod e tipos usados pelos dois). Caddy faz TLS e roteia `/api/*` para a API e o resto para o Nuxt. Um container `backup` faz `pg_dump` e tar das fotos todo dia com cópia externa opcional via rclone; a API lê o status desse backup para o `health`.

**Tech Stack:** Node 22, pnpm 10.28.0, TypeScript 5.9, NestJS 12, express-session + connect-redis, argon2, @nestjs/throttler, helmet, nestjs-pino, Prisma 6.19, Zod 4, Nuxt 4.7, @nuxt/ui 4, Vitest, Jest + supertest, Docker Compose, Caddy 2, GitHub Actions, gitleaks, lefthook.

**Spec:** `docs/superpowers/specs/2026-12-05-esteira-3d-design.md` (seções 4, 5, 6.6, 10, 11, 12, 13 e a linha "0. Fundação" da tabela de fases; §18 traz os padrões assumidos para as pendências do dono).

## Global Constraints

- Node `>=22` (`.nvmrc` = `22`); pnpm `10.28.0` fixado em `packageManager`; TypeScript fixado em `~5.9.3` (a linha 7 é o compilador em Go e ainda não é suportada por todo o ferramental). Prisma fixado na linha `^6.19` (`prisma` e `@prisma/client`): a linha 7 muda geração de cliente e configuração; a migração para 7 é tarefa futura, não desta fase.
- Identificadores no código em **inglês**; textos de interface, mensagens de erro para o usuário, documentação e commits em **pt-BR**. Commits no formato convencional (`feat:`, `fix:`, `docs:`, `chore:`, `test:`).
- Nenhum segredo no repositório: tudo por variável de ambiente; `.env` e `.env.*` ignorados pelo git, exceto `.env.example` e `.env.test` (que só contém valores de teste locais). Toda variável lida pela API aparece em `.env.example` com comentário.
- API REST em JSON sob o prefixo `/api/v1`. Rotas públicas são marcadas explicitamente com `@Public()`; o padrão é exigir sessão.
- Cookie de sessão `esteira.sid`: `HttpOnly`, `SameSite=Lax`, `Secure` quando `NODE_ENV=production`, 7 dias com renovação a cada requisição (`rolling`), guardado no Redis com prefixo `esteira:sess:`. Em produção a API confia no primeiro proxy (`trust proxy` = 1) porque fica atrás do Caddy.
- Senhas com argon2id. Perfis exatamente `ADMIN` e `OPERATOR`. E-mails guardados em minúsculas e sem espaços nas pontas.
- Licença AGPL-3.0 com a linha de copyright `Copyright (C) 2026 Gabrielhyds` (o dono troca pelo nome legal quando quiser). Sem cabeçalho de licença em cada arquivo.
- Vitrine sem formulários e sem endpoint público de escrita. Nesta fase ela é só uma página "em breve".
- TDD: em cada tarefa o teste vem antes do código. Testes de integração correm contra PostgreSQL e Redis reais (via `infra/docker-compose.dev.yml` ou `scripts/dev-services.sh`), nunca contra mocks de banco.

## Review Focus

Condições que o spec implica, que uma pessoa usando o sistema vai encontrar, e que ganham um teste na tarefa dona do código:

1. **E-mail digitado com maiúsculas ou espaços no login** (`" Ana@Exemplo.com "`) tem que entrar normalmente. Teste em Task 6.
2. **Cookie `Secure` atrás do Caddy**: sem `trust proxy`, o Express acha que a conexão é HTTP, não grava o cookie e o login "funciona" sem logar ninguém. Teste com `X-Forwarded-Proto: https` em modo produção em Task 6.
3. **Usuário desativado com sessão viva** precisa ser barrado na próxima requisição, não só no próximo login. Teste em Task 7.
4. **Postgres ou Redis fora do ar**: `GET /api/v1/health` responde 503 `degraded` em até 2 s por verificação, em vez de travar ou derrubar a API. Teste em Task 4 e Task 5.
5. **Configuração insegura no boot** (`SESSION_SECRET` curto, `APP_ENCRYPTION_KEY` fora do formato, `PUBLIC_URL` inválida): a API recusa subir com mensagem clara, em vez de subir insegura. Teste em Task 3.

---

## Estrutura de arquivos

```
/
├─ package.json  pnpm-workspace.yaml  tsconfig.base.json  eslint.config.mjs  .prettierrc  lefthook.yml
├─ .nvmrc  .editorconfig  .gitignore  .env.example  .env.test
├─ LICENSE  README.md  CONTRIBUTING.md  SECURITY.md  CODE_OF_CONDUCT.md
├─ .github/workflows/ci.yml   .github/ISSUE_TEMPLATE/{bug.md,feature.md}
├─ scripts/dev-services.sh           Postgres e Redis locais sem Docker
├─ packages/shared/                  @esteira/shared: schemas Zod e tipos
│  └─ src/{index.ts, auth/schemas.ts, auth/schemas.spec.ts}
├─ apps/api/                         NestJS
│  ├─ prisma/{schema.prisma, migrations/}
│  ├─ src/main.ts  src/app.module.ts
│  ├─ src/config/{env.ts, env.spec.ts}
│  ├─ src/common/{zod-validation.pipe.ts, decorators/, guards/}
│  ├─ src/health/{health.module.ts, health.controller.ts, health.service.ts, health-indicator.ts, backup-status.ts}
│  ├─ src/prisma/{prisma.module.ts, prisma.service.ts, prisma.health.ts}
│  ├─ src/redis/{redis.module.ts, redis.provider.ts, redis.health.ts}
│  ├─ src/session/session.setup.ts
│  ├─ src/auth/{auth.module.ts, auth.controller.ts, auth.service.ts, password.service.ts}
│  ├─ src/users/{users.module.ts, users.service.ts, users.controller.ts, users.bootstrap.ts}
│  ├─ src/cli/users.ts
│  ├─ test/{jest-e2e.json, global-setup.ts, test-app.ts, *.e2e-spec.ts}
│  ├─ Dockerfile  docker-entrypoint.sh
├─ apps/web/                         Nuxt 4
│  ├─ nuxt.config.ts
│  ├─ app/{app.vue, layouts/app.vue, layouts/default.vue}
│  ├─ app/pages/{index.vue, app/index.vue, app/login.vue, app/configuracoes/usuarios.vue}
│  ├─ app/middleware/auth.global.ts
│  ├─ app/composables/{useApi.ts, useAuth.ts}
│  ├─ app/utils/{auth-redirect.ts, auth-redirect.spec.ts}
│  ├─ app/components/auth/{LoginForm.vue, LoginForm.spec.ts}
│  ├─ app/components/users/{UserForm.vue, UserForm.spec.ts}
│  ├─ e2e/login.spec.ts              Playwright, só local nesta fase
│  ├─ Dockerfile
├─ infra/
│  ├─ docker-compose.yml  docker-compose.dev.yml  Caddyfile  deploy.sh
│  └─ backup/{Dockerfile, backup.sh, restore.sh, crontab}
└─ docs/{operacao.md, instalacao-vps.md, guia-shopee.md}
```

---

### Task 1: Repositório, licença, documentos de comunidade e ferramentas do monorepo

**Files:**
- Create: `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `.github/ISSUE_TEMPLATE/bug.md`, `.github/ISSUE_TEMPLATE/feature.md`
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc`, `.prettierignore`, `lefthook.yml`, `.nvmrc`, `.editorconfig`, `.gitignore`, `.env.example`
- Modify: `README.md`

**Interfaces:**
- Produces: scripts raiz `pnpm lint`, `pnpm format:check`, `pnpm format`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm dev` (todos delegam para os pacotes com `pnpm -r`); `tsconfig.base.json` que todo pacote estende; configuração ESLint flat na raiz que cobre `apps/**` e `packages/**`.

- [ ] **Step 1: Licença**

Baixar o texto oficial para `LICENSE`. O site da GNU (`www.gnu.org`) está bloqueado no ambiente desta sessão, então usar a cópia idêntica mantida pelo projeto SPDX:

```bash
curl -fsSL https://raw.githubusercontent.com/spdx/license-list-data/main/text/AGPL-3.0-only.txt -o LICENSE
grep -n -m1 "GNU AFFERO GENERAL PUBLIC LICENSE" LICENSE
grep -c "Version 3, 19 November 2007" LICENSE
```

Expected: o título aparece na primeira ou segunda linha e a contagem da versão é `1`.

- [ ] **Step 2: README mínimo e documentos de comunidade**

`README.md`: título "Esteira 3D", um parágrafo em pt-BR dizendo o que é (sistema de estoque, precificação, vitrine e integração Shopee para pequenos negócios de impressão 3D), um parágrafo em inglês com o mesmo conteúdo, seção "Licença" com `Copyright (C) 2026 Gabrielhyds` e a frase de que o código é distribuído sob AGPL-3.0, link para `docs/superpowers/specs/2026-12-05-esteira-3d-design.md`. As instruções de instalação entram na Task 13.

`CONTRIBUTING.md`: como abrir issue e PR, commits convencionais em pt-BR, "teste antes do código", `pnpm lint && pnpm test` antes de enviar. `SECURITY.md`: pedir que vulnerabilidades sejam reportadas por e-mail ao mantenedor em vez de issue pública, com um endereço placeholder `seguranca@SEU-DOMINIO` que o dono troca. `CODE_OF_CONDUCT.md`: versão curta, em português, do Contributor Covenant 2.1 (link para o original). Dois templates de issue com campos "O que aconteceu", "O que esperava", "Como reproduzir", "Versão".

- [ ] **Step 3: Workspace e configuração base**

`package.json` raiz: `"name": "esteira-3d"`, `"private": true`, `"packageManager": "pnpm@10.28.0"`, `"engines": {"node": ">=22"}`, scripts `lint` (`eslint .`), `format` (`prettier --write .`), `format:check` (`prettier --check .`), `typecheck`, `test`, `build`, `dev` (`pnpm -r --parallel dev`), `prepare` (`lefthook install`). `pnpm-workspace.yaml` com `apps/*` e `packages/*`. `.nvmrc` com `22`. `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `target: ES2022`, `skipLibCheck`, `esModuleInterop`, `resolveJsonModule`; sem `module` (cada pacote define o seu). `.editorconfig` (2 espaços, LF, UTF-8). `.gitignore`: `node_modules`, `dist`, `.output`, `.nuxt`, `.local`, `coverage`, `.env`, `.env.*`, `!.env.example`, `!.env.test`.

Dependências de desenvolvimento na raiz: `typescript@~5.9.3`, `eslint@^10`, `typescript-eslint@^8`, `prettier@^3`, `lefthook@^2`. `eslint.config.mjs` com `typescript-eslint` recomendado e ignorando `dist`, `.output`, `.nuxt`, `node_modules`, `apps/web/**` (o Nuxt traz a própria config na Task 8). `.prettierrc`: `singleQuote: true`, `semi: true`, `printWidth: 100`, `trailingComma: 'all'`.

`.env.example` inicial só com um comentário de cabeçalho ("copie para .env e preencha"); as variáveis entram conforme as tarefas as criam.

- [ ] **Step 4: Hook de pre-commit**

`lefthook.yml`, `pre-commit` com dois comandos: `gitleaks` roda `gitleaks git --pre-commit --staged --redact` quando o binário existe e, quando não existe, imprime "gitleaks não instalado; o CI vai verificar" e sai com 0; `prettier` roda `pnpm exec prettier --check {staged_files}` sobre arquivos `*.{ts,vue,js,mjs,json,md,yml,yaml}`.

- [ ] **Step 5: Instalar e verificar**

```bash
pnpm install
pnpm lint
pnpm format:check
```

Expected: os três comandos saem com código 0 e `pnpm-lock.yaml` existe.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: licença AGPL-3.0, documentos de comunidade e workspace pnpm"
```

---

### Task 2: Pacote compartilhado com os schemas de autenticação

**Files:**
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/tsup.config.ts`, `packages/shared/vitest.config.ts`
- Create: `packages/shared/src/index.ts`, `packages/shared/src/auth/schemas.ts`
- Test: `packages/shared/src/auth/schemas.spec.ts`

**Interfaces:**
- Produces (pacote `@esteira/shared`, exportado por `src/index.ts`):
  - `Role = z.enum(['ADMIN', 'OPERATOR'])`, `type Role = z.infer<typeof Role>`
  - `LoginSchema`: `{ email: string; password: string }`, com `email` passando por `z.string().trim().toLowerCase().pipe(z.email())` e `password` `z.string().min(8).max(128)`; `type LoginInput`
  - `CreateUserSchema`: `{ name: z.string().trim().min(2).max(80); email (igual ao login); password (igual ao login); role: Role }`; `type CreateUserInput`
  - `UpdateUserSchema`: `z.object({ name?, role?, active?: z.boolean(), password? }).strict()` (sem `email`: e-mail não muda por aqui); `type UpdateUserInput`
  - `interface UserDto { id: string; name: string; email: string; role: Role; active: boolean; createdAt: string }`
  - Mensagens de erro dos schemas em pt-BR via `error` de cada campo (`'E-mail inválido'`, `'A senha precisa ter entre 8 e 128 caracteres'`, `'O nome precisa ter entre 2 e 80 caracteres'`).

- [ ] **Step 1: Pacote**

`package.json`: `"name": "@esteira/shared"`, `"type": "module"`, `main`/`module`/`types` apontando para `dist/index.cjs`, `dist/index.js`, `dist/index.d.ts`, `exports` com `import`/`require`/`types`, scripts `build` (`tsup`), `dev` (`tsup --watch`), `test` (`vitest run`), `typecheck` (`tsc --noEmit`). Dependências: `zod@^4`. Dev: `tsup@^9`, `vitest@^5`. `tsup.config.ts`: entry `src/index.ts`, `format: ['esm', 'cjs']`, `dts: true`, `clean: true`, `sourcemap: true`. `tsconfig.json` estende a base com `module: ESNext`, `moduleResolution: Bundler`.

- [ ] **Step 2: Teste que falha**

`src/auth/schemas.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CreateUserSchema, LoginSchema, UpdateUserSchema } from './schemas';

describe('LoginSchema', () => {
  it('normaliza o e-mail com trim e minúsculas', () => {
    const r = LoginSchema.parse({ email: '  Ana@Exemplo.com ', password: 'senha-forte-1' });
    expect(r.email).toBe('ana@exemplo.com');
  });
  it('rejeita senha com menos de 8 caracteres', () => {
    expect(LoginSchema.safeParse({ email: 'a@b.com', password: '1234567' }).success).toBe(false);
  });
  it('rejeita e-mail inválido com mensagem em português', () => {
    const r = LoginSchema.safeParse({ email: 'nao-e-email', password: 'senha-forte-1' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('E-mail inválido');
  });
});

describe('CreateUserSchema', () => {
  it('exige perfil ADMIN ou OPERATOR', () => {
    const base = { name: 'Ana', email: 'a@b.com', password: 'senha-forte-1' };
    expect(CreateUserSchema.safeParse({ ...base, role: 'ADMIN' }).success).toBe(true);
    expect(CreateUserSchema.safeParse({ ...base, role: 'CHEFE' }).success).toBe(false);
  });
  it('rejeita nome com um caractere', () => {
    expect(CreateUserSchema.safeParse({ name: 'A', email: 'a@b.com', password: 'senha-forte-1', role: 'OPERATOR' }).success).toBe(false);
  });
});

describe('UpdateUserSchema', () => {
  it('aceita objeto vazio', () => expect(UpdateUserSchema.safeParse({}).success).toBe(true));
  it('rejeita campo desconhecido como email', () => {
    expect(UpdateUserSchema.safeParse({ email: 'x@y.com' }).success).toBe(false);
  });
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `pnpm --filter @esteira/shared test`
Expected: FAIL, módulo `./schemas` não encontrado.

- [ ] **Step 4: Implementar `src/auth/schemas.ts` e `src/index.ts`**

Conforme o bloco Interfaces. `src/index.ts` reexporta tudo de `./auth/schemas`.

- [ ] **Step 5: Rodar, ver passar, construir**

Run: `pnpm --filter @esteira/shared test && pnpm --filter @esteira/shared build && ls packages/shared/dist`
Expected: testes PASS; `dist` contém `index.js`, `index.cjs`, `index.d.ts`.

- [ ] **Step 6: Commit**

```bash
git add packages/shared pnpm-lock.yaml
git commit -m "feat(shared): schemas de autenticação e tipos de usuário"
```

---

### Task 3: API NestJS: esqueleto, validação de ambiente, logs e health

**Files:**
- Create: `apps/api/` (scaffold do Nest CLI), `apps/api/src/config/env.ts`, `apps/api/src/config/load-env-file.ts`, `apps/api/test/setup-env.ts`, `.env.test`, `apps/api/src/health/health.module.ts`, `apps/api/src/health/health.controller.ts`, `apps/api/src/health/health.service.ts`, `apps/api/src/health/health-indicator.ts`
- Modify: `apps/api/src/main.ts`, `apps/api/src/app.module.ts`, `.env.example`
- Test: `apps/api/src/config/env.spec.ts`, `apps/api/src/health/health.service.spec.ts`, `apps/api/test/health.e2e-spec.ts`

**Interfaces:**
- Produces:
  - `envSchema` (Zod) e `type Env` em `src/config/env.ts` com: `NODE_ENV: 'development'|'test'|'production'` (padrão `development`), `PORT` (número, padrão `3000`), `PUBLIC_URL` (URL), `DATABASE_URL` (começa com `postgres`), `REDIS_URL` (começa com `redis`), `SESSION_SECRET` (mín. 32 caracteres), `APP_ENCRYPTION_KEY` (exatamente 64 caracteres hexadecimais), `LOG_LEVEL` (padrão `info`), `BACKUP_STATUS_PATH` (padrão `/data/backups/status.json`), `LOGIN_RATE_LIMIT` (número, padrão `5`), `LOGIN_RATE_TTL_MS` (número, padrão `60000`), `ADMIN_EMAIL?`, `ADMIN_PASSWORD?`, `ADMIN_NAME?`.
  - `loadEnv(source: NodeJS.ProcessEnv = process.env): Env` — lança `Error` com mensagem começando em `Configuração inválida:` seguida das variáveis e motivos, uma por linha.
  - `loadEnvFile(path = process.env.ENV_FILE ?? '.env'): void` em `src/config/load-env-file.ts`: chama `process.loadEnvFile(path)` (nativo do Node 22, sem dependência), ignora `ENOENT` (em produção as variáveis vêm do Compose e não há arquivo) e nunca sobrescreve variáveis já definidas no ambiente (comportamento nativo). É a primeira chamada de `src/main.ts` e do CLI da Task 7. O Node não carrega `.env` sozinho; sem isto `pnpm dev` falharia na validação.
  - `.env.test` (commitado; só valores de teste): `NODE_ENV=test`, `PORT=3999`, `PUBLIC_URL=http://localhost:3000`, `DATABASE_URL=postgresql://esteira:esteira@localhost:5432/esteira_test`, `REDIS_URL=redis://localhost:6379/1`, `SESSION_SECRET` fixo com 32+ caracteres, `APP_ENCRYPTION_KEY` fixo com 64 hexadecimais, `LOGIN_RATE_LIMIT=1000` (o teste de 429 usa uma instância própria com limite 5), `BACKUP_STATUS_PATH=./test/fixtures/backup-status.json`. `test/setup-env.ts` chama `loadEnvFile('.env.test')` e entra em `setupFiles` do Jest unitário e do e2e.
  - `ENV` token de injeção (`provide: ENV, useValue: loadEnv()`) exportado por `ConfigModule` global em `src/config/config.module.ts`.
  - `interface HealthIndicator { readonly name: string; check(): Promise<'up' | 'down'> }` e token `HEALTH_INDICATORS` (multi-provider) em `src/health/health-indicator.ts`.
  - `HealthService.report(): Promise<HealthReport>` com `type HealthReport = { status: 'ok' | 'degraded'; checks: Record<string, 'up' | 'down'> }`; cada `check()` recebe timeout de 2000 ms e timeout conta como `down`.
  - `GET /api/v1/health` (público): 200 com o relatório quando `ok`, 503 quando `degraded`.
  - `app.setGlobalPrefix('api/v1')`; `helmet()`; `trust proxy` = 1 em produção; logger `nestjs-pino` com `redact: ['req.headers.cookie', 'req.headers.authorization']`.

- [ ] **Step 1: Scaffold**

```bash
cd apps && pnpm dlx @nestjs/cli@12 new api --skip-git --package-manager pnpm --strict && cd ..
```

Em `apps/api/package.json`: `"name": "api"`, remover o script `start:prod` gerado se existir, garantir scripts `build`, `dev` (`nest start --watch`), `test` (`jest && jest --config test/jest-e2e.json --runInBand`), `test:unit` (`jest`), `test:e2e` (`jest --config test/jest-e2e.json --runInBand`), `typecheck` (`tsc --noEmit -p tsconfig.json`), `lint` delegado à raiz. Dependências: `@esteira/shared` (`workspace:*`), `zod@^4`, `helmet@^8`, `nestjs-pino@^5`, `pino@^10`, `pino-http@^11`. `tsconfig.json` estende `../../tsconfig.base.json`. Apagar `app.controller.ts`, `app.service.ts` e seus testes do scaffold.

- [ ] **Step 2: Teste de ambiente que falha**

`src/config/env.spec.ts`:

```ts
import { envSchema, loadEnv } from './env';

const base = {
  PUBLIC_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://esteira:esteira@localhost:5432/esteira',
  REDIS_URL: 'redis://localhost:6379',
  SESSION_SECRET: 's'.repeat(32),
  APP_ENCRYPTION_KEY: 'a'.repeat(64),
};

describe('envSchema', () => {
  it('aceita a configuração mínima e aplica os padrões', () => {
    const env = envSchema.parse(base);
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.BACKUP_STATUS_PATH).toBe('/data/backups/status.json');
    expect(env.LOGIN_RATE_LIMIT).toBe(5);
    expect(env.LOGIN_RATE_TTL_MS).toBe(60000);
  });
  it('rejeita SESSION_SECRET com menos de 32 caracteres', () => {
    expect(envSchema.safeParse({ ...base, SESSION_SECRET: 'curto' }).success).toBe(false);
  });
  it('rejeita APP_ENCRYPTION_KEY que não seja 64 hexadecimais', () => {
    expect(envSchema.safeParse({ ...base, APP_ENCRYPTION_KEY: 'z'.repeat(64) }).success).toBe(false);
    expect(envSchema.safeParse({ ...base, APP_ENCRYPTION_KEY: 'a'.repeat(63) }).success).toBe(false);
  });
  it('rejeita PUBLIC_URL que não seja URL', () => {
    expect(envSchema.safeParse({ ...base, PUBLIC_URL: 'meusite' }).success).toBe(false);
  });
  it('converte PORT de texto para número', () => {
    expect(envSchema.parse({ ...base, PORT: '3001' }).PORT).toBe(3001);
  });
});

describe('loadEnv', () => {
  it('lança erro legível nomeando a variável inválida', () => {
    expect(() => loadEnv({ ...base, SESSION_SECRET: 'curto' })).toThrow(/Configuração inválida:[\s\S]*SESSION_SECRET/);
  });
});

describe('loadEnvFile', () => {
  it('ignora arquivo inexistente', () => {
    expect(() => loadEnvFile('/nao/existe.env')).not.toThrow();
  });
  it('carrega o arquivo sem sobrescrever variáveis já definidas', () => {
    // arquivo temporário com FOO_TESTE=1 e PORT=4000; process.env.PORT = '3001' antes da chamada
    loadEnvFile(tmpFile);
    expect(process.env.FOO_TESTE).toBe('1');
    expect(process.env.PORT).toBe('3001');
  });
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `pnpm --filter api test:unit -- env`
Expected: FAIL, `./env` não encontrado.

- [ ] **Step 4: Implementar `src/config/env.ts`, `src/config/load-env-file.ts`, `src/config/config.module.ts`, `.env.test` e `test/setup-env.ts`**

Conforme Interfaces. `ADMIN_*` opcionais, sem validação além de string. Registrar `test/setup-env.ts` em `setupFiles` das duas configurações do Jest, para o e2e desta tarefa já encontrar um ambiente válido.

- [ ] **Step 5: Teste do health que falha**

`src/health/health.service.spec.ts`:

```ts
describe('HealthService', () => {
  const up = { name: 'a', check: async () => 'up' as const };
  const down = { name: 'b', check: async () => 'down' as const };
  const slow = { name: 'c', check: () => new Promise<'up'>((r) => setTimeout(() => r('up'), 5000)) };

  it('é ok quando todos os indicadores estão up', async () => {
    const report = await new HealthService([up]).report();
    expect(report).toEqual({ status: 'ok', checks: { a: 'up' } });
  });
  it('é degraded quando um indicador está down', async () => {
    const report = await new HealthService([up, down]).report();
    expect(report.status).toBe('degraded');
    expect(report.checks.b).toBe('down');
  });
  it('trata indicador que demora mais de 2 s como down', async () => {
    jest.useFakeTimers();
    const pending = new HealthService([slow]).report();
    await jest.advanceTimersByTimeAsync(2001);
    await expect(pending).resolves.toMatchObject({ status: 'degraded', checks: { c: 'down' } });
    jest.useRealTimers();
  });
});
```

`test/health.e2e-spec.ts` (bootstrap com `Test.createTestingModule({ imports: [AppModule] })`, `setGlobalPrefix('api/v1')`):

```ts
it('GET /api/v1/health responde 200 com status ok sem indicadores', async () => {
  await request(app.getHttpServer()).get('/api/v1/health').expect(200).expect({ status: 'ok', checks: {} });
});
```

Para o e2e desta tarefa, exportar de `src/main.ts` uma função `configureApp(app: INestApplication, env: Env): void` que aplica prefixo, helmet e trust proxy, chamada tanto por `bootstrap()` quanto pelos testes (a Task 5 adiciona a sessão a ela).

- [ ] **Step 6: Rodar e ver falhar, implementar, rodar e ver passar**

Run: `pnpm --filter api test`
Expected: PASS em `env.spec`, `health.service.spec` e `health.e2e-spec`.

- [ ] **Step 7: `.env.example`**

Adicionar, com um comentário por linha explicando: `NODE_ENV`, `PORT`, `PUBLIC_URL`, `DATABASE_URL`, `REDIS_URL`, `SESSION_SECRET` (como gerar: `openssl rand -base64 48`), `APP_ENCRYPTION_KEY` (`openssl rand -hex 32`), `LOG_LEVEL`, `BACKUP_STATUS_PATH`, `LOGIN_RATE_LIMIT`, `LOGIN_RATE_TTL_MS`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`.

- [ ] **Step 8: Commit**

```bash
git add apps/api .env.example .env.test pnpm-lock.yaml
git commit -m "feat(api): esqueleto NestJS com validação de ambiente, logs e health"
```

---

### Task 4: Banco de dados: Prisma 6, modelo de usuário, serviços locais e harness de testes

**Files:**
- Create: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/*_init_users/migration.sql`, `apps/api/src/prisma/prisma.module.ts`, `apps/api/src/prisma/prisma.service.ts`, `apps/api/src/prisma/prisma.health.ts`
- Create: `scripts/dev-services.sh`, `infra/docker-compose.dev.yml`, `apps/api/test/global-setup.ts`, `apps/api/test/test-app.ts`
- Modify: `apps/api/package.json`, `apps/api/test/jest-e2e.json`, `apps/api/src/app.module.ts`
- Test: `apps/api/src/prisma/prisma.health.spec.ts`, `apps/api/test/health.e2e-spec.ts`

**Interfaces:**
- Produces:
  - Modelo Prisma `User` (tabela `users`): `id String @id @default(uuid(7))`, `name String`, `email String @unique`, `passwordHash String @map("password_hash")`, `role Role @default(OPERATOR)`, `active Boolean @default(true)`, `createdAt DateTime @default(now()) @map("created_at")`, `updatedAt DateTime @updatedAt @map("updated_at")`; `enum Role { ADMIN OPERATOR }`.
  - `PrismaService extends PrismaClient` (conecta em `onModuleInit`, desconecta em `onModuleDestroy`), exportado por `PrismaModule` global.
  - `PrismaHealthIndicator implements HealthIndicator` com `name = 'postgres'`, `check()` executa `SELECT 1`.
  - `scripts/dev-services.sh start|stop|status`: Postgres 16 como usuário `postgres` em `.local/pg` (porta `5432`, cria bancos `esteira` e `esteira_test` com usuário `esteira`/senha `esteira`) e Redis em `.local/redis` (porta `6379`, `appendonly yes`); portas sobrescritas por `PGPORT` e `REDIS_PORT`.
  - `infra/docker-compose.dev.yml`: `postgres:16-alpine` (usuário/senha/banco `esteira`, mais `esteira_test` criado por script em `infra/dev/init-test-db.sql`) e `redis:7-alpine`, mesmas portas.
  - `test/global-setup.ts`: carrega `.env.test` (via `loadEnvFile`, Task 3) e roda `prisma migrate deploy` contra `DATABASE_URL`.
  - `test/test-app.ts`: `createTestApp(overrides?: { env?: Partial<Env> }): Promise<TestApp>` com `type TestApp = { app: INestApplication; prisma: PrismaService; agent: TestAgent; close(): Promise<void> }` (`agent = request.agent(app.getHttpServer())`, que guarda cookies entre chamadas) e `resetDb(prisma: PrismaService): Promise<void>` (`TRUNCATE "users" CASCADE`).

- [ ] **Step 1: Serviços locais**

Escrever `scripts/dev-services.sh` (bash, `set -euo pipefail`; `initdb` só quando `.local/pg/PG_VERSION` não existe; usa `su postgres -c` quando roda como root; imprime as duas URLs ao final de `start`) e `infra/docker-compose.dev.yml`. Documentar no topo do script que ele existe para quem não tem Docker.

Run: `scripts/dev-services.sh start && scripts/dev-services.sh status`
Expected: `postgres: up (5432)` e `redis: up (6379)`; `psql postgresql://esteira:esteira@localhost:5432/esteira_test -c 'select 1'` responde `1`.

- [ ] **Step 2: Prisma**

Adicionar `prisma@^6.19` (dev) e `@prisma/client@^6.19` em `apps/api`; `schema.prisma` conforme Interfaces, `datasource db { provider = "postgresql"; url = env("DATABASE_URL") }`. Scripts em `apps/api/package.json`: `prisma` (`prisma`), `db:migrate` (`prisma migrate dev`), `db:deploy` (`prisma migrate deploy`), `postinstall` (`prisma generate`).

```bash
cd apps/api && DATABASE_URL=postgresql://esteira:esteira@localhost:5432/esteira pnpm prisma migrate dev --name init_users && cd ../..
```

Expected: pasta `prisma/migrations/<timestamp>_init_users/migration.sql` criada com `CREATE TABLE "users"` e `CREATE TYPE "Role"`.

- [ ] **Step 3: Teste do indicador que falha**

`src/prisma/prisma.health.spec.ts`:

```ts
it('responde up quando o SELECT 1 funciona', async () => {
  const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) } as unknown as PrismaService;
  expect(await new PrismaHealthIndicator(prisma).check()).toBe('up');
});
it('responde down quando a consulta falha', async () => {
  const prisma = { $queryRaw: jest.fn().mockRejectedValue(new Error('conexão recusada')) } as unknown as PrismaService;
  expect(await new PrismaHealthIndicator(prisma).check()).toBe('down');
});
```

- [ ] **Step 4: Implementar `PrismaModule`, `PrismaService`, `PrismaHealthIndicator`; registrar o indicador em `HEALTH_INDICATORS`**

- [ ] **Step 5: Harness e2e e teste de health com banco**

Criar `test/global-setup.ts` e `test/test-app.ts`; apontar `test/jest-e2e.json` para `globalSetup` (o `setupFiles` com `test/setup-env.ts` já existe desde a Task 3). Atualizar `test/health.e2e-spec.ts` para usar `createTestApp()` e esperar `checks.postgres === 'up'` com status 200.

Run: `pnpm --filter api test`
Expected: PASS; o e2e mostra `postgres: 'up'`.

- [ ] **Step 6: Commit**

```bash
git add apps/api scripts infra/docker-compose.dev.yml infra/dev pnpm-lock.yaml
git commit -m "feat(api): Prisma 6 com modelo de usuário, serviços locais e harness e2e"
```

---

### Task 5: Redis e sessões em cookie

**Files:**
- Create: `apps/api/src/redis/redis.module.ts`, `apps/api/src/redis/redis.provider.ts`, `apps/api/src/redis/redis.health.ts`, `apps/api/src/session/session.setup.ts`, `apps/api/src/types/express-session.d.ts`
- Modify: `apps/api/src/main.ts` (`configureApp`), `apps/api/src/app.module.ts`, `apps/api/test/test-app.ts`
- Test: `apps/api/src/redis/redis.health.spec.ts`, `apps/api/test/health.e2e-spec.ts`

**Interfaces:**
- Produces:
  - Token `REDIS_CLIENT` (`RedisClientType` do pacote `redis@^6`, criado com `createClient({ url: env.REDIS_URL })`, conectado em `onModuleInit`, fechado em `onModuleDestroy`), exportado por `RedisModule` global.
  - `RedisHealthIndicator` com `name = 'redis'`, `check()` faz `PING`.
  - `configureSession(app: INestApplication, env: Env, client: RedisClientType): void` em `src/session/session.setup.ts`: `express-session@^1.19` com `connect-redis@^11` (`new RedisStore({ client, prefix: 'esteira:sess:' })`), `name: 'esteira.sid'`, `secret: env.SESSION_SECRET`, `resave: false`, `saveUninitialized: false`, `rolling: true`, `cookie: { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production', maxAge: 7 * 24 * 60 * 60 * 1000 }`.
  - `declare module 'express-session' { interface SessionData { userId?: string } }` em `src/types/express-session.d.ts`.
  - `configureApp(app, env)` passa a chamar `configureSession` com o cliente obtido via `app.get(REDIS_CLIENT)`.

- [ ] **Step 1: Teste do indicador que falha**

`src/redis/redis.health.spec.ts`: `up` quando `ping()` resolve `'PONG'`; `down` quando rejeita.

- [ ] **Step 2: Implementar `RedisModule`, provider e indicador; registrar em `HEALTH_INDICATORS`**

- [ ] **Step 3: Teste e2e que falha**

Em `test/health.e2e-spec.ts`:

```ts
it('inclui redis up', async () => {
  const res = await agent.get('/api/v1/health').expect(200);
  expect(res.body.checks).toMatchObject({ postgres: 'up', redis: 'up' });
});
it('não cria cookie de sessão em requisição anônima', async () => {
  const res = await agent.get('/api/v1/health');
  expect(res.headers['set-cookie']).toBeUndefined();
});
```

- [ ] **Step 4: Implementar `configureSession` e ligar em `configureApp`**

- [ ] **Step 5: Rodar e ver passar**

Run: `pnpm --filter api test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/api pnpm-lock.yaml
git commit -m "feat(api): cliente Redis, indicador de saúde e sessões em cookie"
```

---

### Task 6: Autenticação: login, logout, me, guards e proteção de origem

**Files:**
- Create: `apps/api/src/common/zod-validation.pipe.ts`, `apps/api/src/common/decorators/public.decorator.ts`, `apps/api/src/common/decorators/roles.decorator.ts`, `apps/api/src/common/decorators/current-user.decorator.ts`, `apps/api/src/common/guards/auth.guard.ts`, `apps/api/src/common/guards/roles.guard.ts`, `apps/api/src/common/guards/origin-check.guard.ts`, `apps/api/src/common/guards/origin-check.ts`
- Create: `apps/api/src/auth/auth.module.ts`, `apps/api/src/auth/auth.controller.ts`, `apps/api/src/auth/auth.service.ts`, `apps/api/src/auth/password.service.ts`, `apps/api/src/users/users.module.ts`, `apps/api/src/users/users.service.ts` (somente leitura nesta tarefa)
- Modify: `apps/api/src/app.module.ts`, `apps/api/src/health/health.controller.ts` (marcar `@Public()`), `apps/api/test/test-app.ts`
- Test: `apps/api/src/common/zod-validation.pipe.spec.ts`, `apps/api/src/common/guards/origin-check.spec.ts`, `apps/api/src/auth/password.service.spec.ts`, `apps/api/test/auth.e2e-spec.ts`

**Interfaces:**
- Consumes: `LoginSchema`, `UserDto`, `Role` de `@esteira/shared`; `PrismaService`; `SessionData.userId`.
- Produces:
  - `ZodValidationPipe` (`new ZodValidationPipe(schema)`): em falha lança `BadRequestException({ message: 'Dados inválidos', issues: [{ path: string; message: string }] })`.
  - `@Public()` (metadado `isPublic`), `@Roles(...roles: Role[])`, `@CurrentUser()` (retorna `req.user: UserDto`).
  - `UsersService.findActiveById(id: string): Promise<UserDto | null>`, `findByEmailWithHash(email: string): Promise<{ user: UserDto; passwordHash: string } | null>`, `toDto(user: User): UserDto` (`createdAt` em ISO 8601).
  - `PasswordService.hash(plain: string): Promise<string>` (argon2id, `memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`) e `verify(hash: string, plain: string): Promise<boolean>`.
  - `AuthService.validateCredentials(email: string, password: string): Promise<UserDto | null>`: `null` para e-mail desconhecido, senha errada ou usuário inativo; quando o e-mail não existe, ainda verifica contra um hash fixo gerado no construtor, para o tempo de resposta não revelar se o e-mail existe.
  - `isOriginAllowed(origin: string | undefined, referer: string | undefined, publicUrl: string): boolean` em `src/common/guards/origin-check.ts`: compara a origem de `Origin` (ou, na ausência, a origem de `Referer`) com `new URL(publicUrl).origin`; sem os dois cabeçalhos, retorna `true`.
  - `OriginCheckGuard` (global, registrado antes de `AuthGuard`): aplica `isOriginAllowed` a `POST`, `PUT`, `PATCH`, `DELETE`, exceto caminhos que começam com `/api/v1/webhooks/`; falha com `ForbiddenException('Origem não permitida')`.
  - `AuthGuard` (global): libera `@Public()`; senão exige `session.userId`, carrega `findActiveById`, e se não achar ou o usuário estiver inativo destrói a sessão e lança `UnauthorizedException('Sessão inválida')`; em sucesso define `req.user`.
  - `RolesGuard` (global, depois de `AuthGuard`): sem `@Roles()` libera; com, exige `req.user.role` na lista, senão `ForbiddenException('Sem permissão')`.
  - Rotas: `POST /api/v1/auth/login` (`@Public`, `@UseGuards(ThrottlerGuard)`, sem `@Throttle`: vale o padrão do módulo, corpo validado por `LoginSchema`): 200 `UserDto` após `req.session.regenerate` e `session.userId = user.id`; 401 `{ message: 'E-mail ou senha inválidos' }`. `POST /api/v1/auth/logout`: 204, destrói sessão e limpa o cookie. `GET /api/v1/auth/me`: 200 `UserDto`.
  - `test/test-app.ts` ganha `seedUser(prisma, input: { name: string; email: string; password: string; role: Role; active?: boolean }): Promise<UserDto>` (usa `PasswordService`) e `login(agent, email, password): request.Test` (retorna a requisição encadeável, para os testes chamarem `.expect(...)`).
  - `ThrottlerModule.forRootAsync({ inject: [ENV], useFactory: (env: Env) => ({ throttlers: [{ ttl: env.LOGIN_RATE_TTL_MS, limit: env.LOGIN_RATE_LIMIT }] }) })` em `AppModule`, sem guard global: o `ThrottlerGuard` só é aplicado na rota de login, então o padrão do módulo é o limite do login. Em `.env.test` o limite é 1000 para a suíte não se bloquear; o teste de 429 sobe uma instância própria com `LOGIN_RATE_LIMIT: 5`.

- [ ] **Step 1: Testes unitários que falham**

`zod-validation.pipe.spec.ts`: entrada válida retorna o valor transformado (`email` em minúsculas); entrada inválida lança `BadRequestException` cujo `getResponse()` tem `message: 'Dados inválidos'` e `issues[0].path === 'password'`.

`origin-check.spec.ts`:

```ts
const url = 'https://loja.exemplo.com.br';
it('aceita Origin igual à PUBLIC_URL', () => expect(isOriginAllowed('https://loja.exemplo.com.br', undefined, url)).toBe(true));
it('rejeita Origin diferente', () => expect(isOriginAllowed('https://mal.exemplo', undefined, url)).toBe(false));
it('usa o Referer quando não há Origin', () => expect(isOriginAllowed(undefined, 'https://loja.exemplo.com.br/app/login', url)).toBe(true));
it('libera quando não há Origin nem Referer', () => expect(isOriginAllowed(undefined, undefined, url)).toBe(true));
it('rejeita Origin malformada', () => expect(isOriginAllowed('nao-e-url', undefined, url)).toBe(false));
```

`password.service.spec.ts`: `verify(await hash('x'), 'x')` é `true`; com outra senha é `false`; o hash começa com `$argon2id$`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `pnpm --filter api test:unit`
Expected: FAIL por módulos inexistentes.

- [ ] **Step 3: Implementar pipe, `isOriginAllowed`, `PasswordService`**

- [ ] **Step 4: Rodar unitários e ver passar**

- [ ] **Step 5: Teste e2e de autenticação que falha**

`test/auth.e2e-spec.ts` (antes de cada teste: `resetDb` e `seedUser` de `ana@exemplo.com` / `senha-forte-1` / `ADMIN`):

```ts
it('login válido devolve o usuário e grava cookie HttpOnly SameSite=Lax', async () => {
  const res = await login(agent, 'ana@exemplo.com', 'senha-forte-1').expect(200);
  expect(res.body).toMatchObject({ email: 'ana@exemplo.com', role: 'ADMIN' });
  expect(res.body).not.toHaveProperty('passwordHash');
  const cookie = String(res.headers['set-cookie']);
  expect(cookie).toMatch(/esteira\.sid=/);
  expect(cookie).toMatch(/HttpOnly/);
  expect(cookie).toMatch(/SameSite=Lax/);
  await agent.get('/api/v1/auth/me').expect(200).expect((r) => expect(r.body.email).toBe('ana@exemplo.com'));
});
it('aceita e-mail com maiúsculas e espaços', async () => {
  await login(agent, '  ANA@Exemplo.com ', 'senha-forte-1').expect(200);
});
it('senha errada devolve 401 com a mensagem padrão e sem cookie', async () => {
  const res = await login(agent, 'ana@exemplo.com', 'senha-errada-1').expect(401);
  expect(res.body.message).toBe('E-mail ou senha inválidos');
  expect(res.headers['set-cookie']).toBeUndefined();
});
it('e-mail desconhecido devolve a mesma mensagem', async () => {
  const res = await login(agent, 'ninguem@exemplo.com', 'senha-forte-1').expect(401);
  expect(res.body.message).toBe('E-mail ou senha inválidos');
});
it('usuário inativo não entra', async () => {
  await seedUser(prisma, { name: 'Bia', email: 'bia@exemplo.com', password: 'senha-forte-1', role: 'OPERATOR', active: false });
  await login(agent, 'bia@exemplo.com', 'senha-forte-1').expect(401);
});
it('me sem sessão devolve 401', async () => { await agent.get('/api/v1/auth/me').expect(401); });
it('logout encerra a sessão', async () => {
  await login(agent, 'ana@exemplo.com', 'senha-forte-1').expect(200);
  await agent.post('/api/v1/auth/logout').expect(204);
  await agent.get('/api/v1/auth/me').expect(401);
});
it('corpo inválido devolve 400 com issues', async () => {
  const res = await agent.post('/api/v1/auth/login').send({ email: 'x', password: '1' }).expect(400);
  expect(res.body.message).toBe('Dados inválidos');
  expect(res.body.issues.map((i: { path: string }) => i.path)).toEqual(expect.arrayContaining(['email', 'password']));
});
it('Origin diferente da PUBLIC_URL devolve 403', async () => {
  await agent.post('/api/v1/auth/login').set('Origin', 'https://mal.exemplo').send({ email: 'ana@exemplo.com', password: 'senha-forte-1' }).expect(403);
});
it('sexta tentativa de login no mesmo minuto devolve 429', async () => {
  const limited = await createTestApp({ env: { LOGIN_RATE_LIMIT: 5 } });
  try {
    for (let i = 0; i < 5; i++) await login(limited.agent, 'ana@exemplo.com', 'senha-errada-1').expect(401);
    await login(limited.agent, 'ana@exemplo.com', 'senha-errada-1').expect(429);
  } finally { await limited.close(); }
});
it('em produção, atrás de proxy HTTPS, o cookie é Secure', async () => {
  const prod = await createTestApp({ env: { NODE_ENV: 'production' } });
  try {
    const res = await prod.agent.post('/api/v1/auth/login').set('X-Forwarded-Proto', 'https').send({ email: 'ana@exemplo.com', password: 'senha-forte-1' }).expect(200);
    expect(String(res.headers['set-cookie'])).toMatch(/Secure/);
  } finally { await prod.close(); }
});
```

- [ ] **Step 6: Implementar `UsersService` (leitura), `AuthService`, `AuthController`, guards, decorators; registrar `OriginCheckGuard`, `AuthGuard`, `RolesGuard` como `APP_GUARD` nessa ordem; marcar `HealthController` com `@Public()`; adicionar `argon2@^0.45` e `@nestjs/throttler@^6`**

`createTestApp({ env })` precisa sobrescrever o valor do token `ENV` antes de compilar o módulo (`overrideProvider(ENV).useValue({ ...loadEnv(), ...overrides.env })`).

- [ ] **Step 7: Rodar e ver passar**

Run: `pnpm --filter api test`
Expected: PASS em todos os specs, inclusive os 11 casos de `auth.e2e-spec`.

- [ ] **Step 8: Commit**

```bash
git add apps/api pnpm-lock.yaml
git commit -m "feat(api): login com sessão, guards de autenticação e perfil, proteção de origem"
```

---

### Task 7: Gestão de usuários, administrador inicial e CLI

**Files:**
- Modify: `apps/api/src/users/users.service.ts`, `apps/api/src/users/users.module.ts`
- Create: `apps/api/src/users/users.controller.ts`, `apps/api/src/users/users.bootstrap.ts`, `apps/api/src/cli/users.ts`
- Modify: `apps/api/package.json` (script `cli`), `.env.example` (comentário sobre `ADMIN_*`)
- Test: `apps/api/src/users/users.bootstrap.spec.ts`, `apps/api/test/users.e2e-spec.ts`

**Interfaces:**
- Consumes: `CreateUserSchema`, `UpdateUserSchema`, `UserDto` de `@esteira/shared`; `PasswordService`; `@Roles`, `@CurrentUser`, `ZodValidationPipe`.
- Produces:
  - `UsersService.create(input: CreateUserInput): Promise<UserDto>` (e-mail duplicado, erro Prisma `P2002`, vira `ConflictException('Já existe um usuário com este e-mail')`); `list(): Promise<UserDto[]>` ordenado por `name`; `update(id: string, input: UpdateUserInput, actor: UserDto): Promise<UserDto>` (`active: false` no próprio `actor.id` lança `BadRequestException('Você não pode desativar o próprio usuário')`; `password` presente é re-hasheada; id inexistente lança `NotFoundException('Usuário não encontrado')`); `count(): Promise<number>`.
  - `UsersController` com `@Roles('ADMIN')` na classe: `GET /api/v1/users` → 200 `UserDto[]`; `POST /api/v1/users` → 201 `UserDto`; `PATCH /api/v1/users/:id` → 200 `UserDto`.
  - `UsersBootstrap implements OnApplicationBootstrap`: se `count() === 0` e `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` estão definidos, cria o `ADMIN` e registra em log `Administrador inicial criado: <email>` (nunca a senha); se já há usuários ou falta variável, não faz nada e registra em `debug` o motivo.
  - CLI `apps/api/src/cli/users.ts` executado por `pnpm --filter api cli users <comando>` (script `"cli": "tsx src/cli/users.ts"`, `tsx@^4` em dev): `create-admin --email <e> --name <n> --password <p>` e `reset-password --email <e> --password <p>`; valida com os schemas do shared; usa `PrismaClient` e `PasswordService` diretamente, sem subir o Nest; sai com código 1 e mensagem em pt-BR em erro.

- [ ] **Step 1: Teste do bootstrap que falha**

`users.bootstrap.spec.ts` com `UsersService` mockado (`count`, `create`): cria quando `count` é 0 e as três variáveis existem, com `role: 'ADMIN'`; não chama `create` quando `count` é 1; não chama `create` quando falta `ADMIN_PASSWORD`.

- [ ] **Step 2: Teste e2e que falha**

`test/users.e2e-spec.ts` (seed de `ana` ADMIN e `bia` OPERATOR; `agent` logado como `ana`, `operator` como `bia`):

```ts
it('ADMIN cria usuário e vê a lista', async () => {
  await agent.post('/api/v1/users').send({ name: 'Caio', email: 'caio@exemplo.com', password: 'senha-forte-1', role: 'OPERATOR' }).expect(201);
  const res = await agent.get('/api/v1/users').expect(200);
  expect(res.body.map((u: UserDto) => u.email)).toEqual(['ana@exemplo.com', 'bia@exemplo.com', 'caio@exemplo.com']);
});
it('e-mail duplicado devolve 409', async () => {
  const res = await agent.post('/api/v1/users').send({ name: 'Outra', email: 'bia@exemplo.com', password: 'senha-forte-1', role: 'OPERATOR' }).expect(409);
  expect(res.body.message).toBe('Já existe um usuário com este e-mail');
});
it('OPERATOR não lista nem cria usuários', async () => {
  await operator.get('/api/v1/users').expect(403);
  await operator.post('/api/v1/users').send({ name: 'X', email: 'x@exemplo.com', password: 'senha-forte-1', role: 'ADMIN' }).expect(403);
});
it('perfil inválido devolve 400', async () => {
  await agent.post('/api/v1/users').send({ name: 'X', email: 'x@exemplo.com', password: 'senha-forte-1', role: 'CHEFE' }).expect(400);
});
it('ADMIN não desativa a si mesmo', async () => {
  const res = await agent.patch(`/api/v1/users/${ana.id}`).send({ active: false }).expect(400);
  expect(res.body.message).toBe('Você não pode desativar o próprio usuário');
});
it('usuário desativado perde a sessão na próxima requisição', async () => {
  await operator.get('/api/v1/auth/me').expect(200);
  await agent.patch(`/api/v1/users/${bia.id}`).send({ active: false }).expect(200);
  await operator.get('/api/v1/auth/me').expect(401);
});
it('nova senha definida pelo ADMIN passa a valer', async () => {
  await agent.patch(`/api/v1/users/${bia.id}`).send({ password: 'outra-senha-9' }).expect(200);
  await login(request.agent(app.getHttpServer()), 'bia@exemplo.com', 'outra-senha-9').expect(200);
});
it('id inexistente devolve 404', async () => {
  await agent.patch('/api/v1/users/00000000-0000-7000-8000-000000000000').send({ name: 'Zé' }).expect(404);
});
```

- [ ] **Step 3: Rodar e ver falhar; implementar serviço, controller, bootstrap; rodar e ver passar**

Run: `pnpm --filter api test`
Expected: PASS.

- [ ] **Step 4: CLI e verificação manual**

Implementar `src/cli/users.ts` com `node:util` `parseArgs`. Verificar contra o banco de teste:

```bash
set -a; source .env.test; set +a
pnpm --filter api cli users create-admin --email dono@exemplo.com --name Dono --password senha-forte-1
pnpm --filter api cli users reset-password --email dono@exemplo.com --password outra-senha-9
pnpm --filter api cli users create-admin --email dono@exemplo.com --name Dono --password senha-forte-1; echo "exit=$?"
```

Expected: primeira saída `Administrador criado: dono@exemplo.com`; segunda `Senha redefinida: dono@exemplo.com`; terceira `Já existe um usuário com este e-mail` e `exit=1`.

- [ ] **Step 5: Commit**

```bash
git add apps/api .env.example pnpm-lock.yaml
git commit -m "feat(api): gestão de usuários, administrador inicial e CLI"
```

---

### Task 8: App Nuxt: casca do painel, login e vitrine "em breve"

**Files:**
- Create: `apps/web/` (scaffold Nuxt 4), `apps/web/nuxt.config.ts`, `apps/web/app/app.vue`, `apps/web/app/layouts/default.vue`, `apps/web/app/layouts/app.vue`, `apps/web/app/pages/index.vue`, `apps/web/app/pages/app/index.vue`, `apps/web/app/pages/app/login.vue`, `apps/web/app/middleware/auth.global.ts`, `apps/web/app/composables/useApi.ts`, `apps/web/app/composables/useAuth.ts`, `apps/web/app/utils/auth-redirect.ts`, `apps/web/app/components/auth/LoginForm.vue`, `apps/web/vitest.config.ts`, `apps/web/e2e/login.spec.ts`, `apps/web/playwright.config.ts`
- Modify: `eslint.config.mjs` (raiz continua ignorando `apps/web`; o Nuxt gera a própria via `@nuxt/eslint`), `.env.example` (`NUXT_PUBLIC_BUSINESS_NAME`)
- Test: `apps/web/app/utils/auth-redirect.spec.ts`, `apps/web/app/components/auth/LoginForm.spec.ts`

**Interfaces:**
- Consumes: `LoginSchema`, `LoginInput`, `UserDto` de `@esteira/shared`; API `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `GET /health`.
- Produces:
  - `nuxt.config.ts`: `modules: ['@nuxt/ui', '@nuxt/eslint', '@nuxt/test-utils/module']`; `routeRules: { '/app/**': { ssr: false } }`; `nitro.devProxy: { '/api': { target: 'http://localhost:3001/api', changeOrigin: false } }`; `runtimeConfig.public.businessName` (padrão `'Esteira 3D'`, sobrescrito por `NUXT_PUBLIC_BUSINESS_NAME`); `app.head.htmlAttrs.lang = 'pt-BR'`.
  - `useApi()` → instância `$fetch.create({ baseURL: '/api/v1', credentials: 'include' })`.
  - `useAuth()` → `{ user: Ref<UserDto | null>; status: Ref<'unknown' | 'authenticated' | 'anonymous'>; fetchMe(): Promise<void>; login(input: LoginInput): Promise<void>; logout(): Promise<void> }` com estado em `useState('auth')`; `login` lança `Error('E-mail ou senha inválidos')` em 401.
  - `resolveAuthRedirect(path: string, isAuthenticated: boolean): string | null` em `app/utils/auth-redirect.ts`: `/app/**` sem autenticação → `/app/login?redirect=<path codificado>`; `/app/login` autenticado → `/app`; `/app/login` sem autenticação → `null`; fora de `/app` → `null`.
  - `safeRedirectTarget(value: string | string[] | null | undefined): string` no mesmo arquivo: devolve `value` só quando é um caminho relativo dentro do painel (começa com `/app` seguido de fim de string, `/` ou `?`, e não começa com `//`); em qualquer outro caso, inclusive URL absoluta, devolve `/app`. A página de login navega **somente** para o que `safeRedirectTarget` devolver, nunca para o valor bruto de `?redirect`, para a tela de login não virar redirecionamento aberto usável em phishing.
  - `auth.global.ts`: só age em caminhos que começam com `/app`; chama `fetchMe()` quando `status === 'unknown'`; aplica `resolveAuthRedirect`.
  - `LoginForm.vue`: `UForm` com `:schema="LoginSchema"`, campos "E-mail" e "Senha", botão "Entrar"; emite `submit` com `LoginInput` validado; prop `error?: string` exibida acima do botão.
  - Páginas: `/app/login` (usa `LoginForm`, chama `login`, redireciona para `safeRedirectTarget(route.query.redirect)`); `/app` ("Início", cards "API", "Banco de dados", "Redis", "Backup" a partir de `GET /health`, mostrando "ok"/"fora do ar"); layout `app` com barra lateral (itens "Início" e "Configurações"), nome do negócio no topo, menu do usuário com "Sair"; `/` (layout `default`): nome do negócio e "Vitrine em breve".
  - Scripts em `apps/web/package.json`: `dev` (`nuxt dev`), `build`, `typecheck` (`nuxt typecheck`), `test` (`vitest run`), `e2e` (`playwright test --trace off`), `lint` (`eslint .`).

- [ ] **Step 1: Scaffold manual**

Não usar `nuxi init`: ele baixa o template de `codeload.github.com`, bloqueado em alguns ambientes (inclusive o de desenvolvimento desta sessão), e o esqueleto do Nuxt 4 são três arquivos. Criar à mão `apps/web/package.json` (`"name": "web"`, `"private": true`, `"type": "module"`, scripts conforme Interfaces, `nuxt@^4.7` em `dependencies`), `apps/web/nuxt.config.ts` (`defineNuxtConfig` conforme Interfaces, com `compatibilityDate` na data de hoje), `apps/web/app/app.vue` (`<NuxtLayout><NuxtPage /></NuxtLayout>`), `apps/web/tsconfig.json` (`{ "extends": "./.nuxt/tsconfig.json" }`) e `apps/web/eslint.config.mjs` (`withNuxt()` de `./.nuxt/eslint.config.mjs`). Adicionar em `apps/web`: `@esteira/shared` (`workspace:*`), `@nuxt/ui@^4`, `zod@^4`; dev: `@nuxt/eslint@^1`, `@nuxt/test-utils@^4`, `vitest@^5`, `@vue/test-utils@^2`, `happy-dom@^21`, `vue-tsc`, `@playwright/test`. Configurar `nuxt.config.ts` conforme Interfaces e `vitest.config.ts` com `defineVitestConfig` do `@nuxt/test-utils/config` (ambiente `nuxt`).

- [ ] **Step 2: Teste do redirecionamento que falha**

`app/utils/auth-redirect.spec.ts`:

```ts
describe('resolveAuthRedirect', () => {
  it('manda para o login quem não está autenticado no painel, guardando o destino', () => {
    expect(resolveAuthRedirect('/app/produtos', false)).toBe('/app/login?redirect=%2Fapp%2Fprodutos');
  });
  it('deixa a vitrine passar sem autenticação', () => expect(resolveAuthRedirect('/produtos/x', false)).toBeNull());
  it('deixa a página de login para quem não está autenticado', () => expect(resolveAuthRedirect('/app/login', false)).toBeNull());
  it('manda autenticado que abre o login para o Início', () => expect(resolveAuthRedirect('/app/login', true)).toBe('/app'));
  it('deixa autenticado navegar no painel', () => expect(resolveAuthRedirect('/app/produtos', true)).toBeNull());
});

describe('safeRedirectTarget', () => {
  it('aceita caminho dentro do painel', () => expect(safeRedirectTarget('/app/produtos?pagina=2')).toBe('/app/produtos?pagina=2'));
  it('recusa URL absoluta', () => expect(safeRedirectTarget('https://atacante.exemplo')).toBe('/app'));
  it('recusa caminho começando com duas barras', () => expect(safeRedirectTarget('//atacante.exemplo')).toBe('/app'));
  it('recusa caminho fora do painel', () => expect(safeRedirectTarget('/produtos')).toBe('/app'));
  it('recusa prefixo parecido', () => expect(safeRedirectTarget('/application')).toBe('/app'));
  it('usa o Início quando não há valor', () => expect(safeRedirectTarget(undefined)).toBe('/app'));
});
```

- [ ] **Step 3: Rodar e ver falhar; implementar; rodar e ver passar**

Run: `pnpm --filter web test`

- [ ] **Step 4: Teste do formulário que falha**

`app/components/auth/LoginForm.spec.ts` com `mountSuspended`:

```ts
it('mostra erro de e-mail inválido e não emite submit', async () => {
  const w = await mountSuspended(LoginForm);
  await w.find('input[name="email"]').setValue('nao-e-email');
  await w.find('input[name="password"]').setValue('senha-forte-1');
  await w.find('form').trigger('submit.prevent');
  await flushPromises();
  expect(w.text()).toContain('E-mail inválido');
  expect(w.emitted('submit')).toBeUndefined();
});
it('emite submit com o e-mail normalizado', async () => {
  const w = await mountSuspended(LoginForm);
  await w.find('input[name="email"]').setValue('  Ana@Exemplo.com ');
  await w.find('input[name="password"]').setValue('senha-forte-1');
  await w.find('form').trigger('submit.prevent');
  await flushPromises();
  expect(w.emitted('submit')?.[0]?.[0]).toEqual({ email: 'ana@exemplo.com', password: 'senha-forte-1' });
});
it('exibe a mensagem de erro recebida por prop', async () => {
  const w = await mountSuspended(LoginForm, { props: { error: 'E-mail ou senha inválidos' } });
  expect(w.text()).toContain('E-mail ou senha inválidos');
});
```

- [ ] **Step 5: Implementar `useApi`, `useAuth`, `LoginForm`, middleware, layouts e páginas; rodar e ver passar**

Run: `pnpm --filter web test && pnpm --filter web typecheck && pnpm --filter web build`
Expected: testes PASS, typecheck sem erros, build gera `.output`.

- [ ] **Step 6: Smoke end-to-end local com Playwright**

`apps/web/e2e/login.spec.ts`: abre `/app/produtos`, espera ser levado a `/app/login?redirect=...`, preenche `ana@exemplo.com` / `senha-forte-1`, clica "Entrar", espera URL `/app/produtos` ou `/app` e o texto "Início"; clica "Sair" e espera voltar a `/app/login`. `playwright.config.ts` com `baseURL: 'http://localhost:3000'`, `webServer` desligado (os serviços sobem à mão).

```bash
scripts/dev-services.sh start
set -a; source .env.test; set +a
pnpm --filter api cli users create-admin --email ana@exemplo.com --name Ana --password senha-forte-1
PORT=3001 DATABASE_URL=$DATABASE_URL pnpm --filter api dev &   # API em 3001 contra o banco de teste
pnpm --filter web dev &                                        # Nuxt em 3000
pnpm --filter web e2e
```

Expected: `1 passed`. Encerrar os processos ao final. Em CI este smoke só entra na fase 6.

- [ ] **Step 7: Commit**

```bash
git add apps/web .env.example pnpm-lock.yaml
git commit -m "feat(web): casca do painel com login, Início e vitrine em breve"
```

---

### Task 9: Página de usuários no painel

**Files:**
- Create: `apps/web/app/pages/app/configuracoes/usuarios.vue`, `apps/web/app/components/users/UserForm.vue`
- Modify: `apps/web/app/layouts/app.vue` (item "Configurações › Usuários")
- Test: `apps/web/app/components/users/UserForm.spec.ts`

**Interfaces:**
- Consumes: `CreateUserSchema`, `UpdateUserSchema`, `UserDto`, `Role` de `@esteira/shared`; API `GET/POST /users`, `PATCH /users/:id`.
- Produces: `UserForm.vue` com prop `mode: 'create' | 'edit'`, prop `user?: UserDto`, emite `submit` com `CreateUserInput` (modo `create`) ou `UpdateUserInput` (modo `edit`, só campos alterados; `password` opcional rotulado "Nova senha"); rótulos "Nome", "E-mail", "Senha", "Perfil" (opções "Administrador" = `ADMIN`, "Operador" = `OPERATOR`), "Ativo"; e-mail não editável no modo `edit`. Página lista usuários numa `UTable` (Nome, E-mail, Perfil, Ativo) com botão "Novo usuário" e ação "Editar" por linha abrindo o formulário num `UModal`; erros da API (`409`, `400`) aparecem como toast com a `message` recebida.

- [ ] **Step 1: Teste do formulário que falha**

```ts
it('no modo create exibe senha e e-mail editáveis', async () => {
  const w = await mountSuspended(UserForm, { props: { mode: 'create' } });
  expect(w.find('input[name="password"]').exists()).toBe(true);
  expect(w.find('input[name="email"]').attributes('disabled')).toBeUndefined();
});
it('no modo edit não permite mudar o e-mail e mostra o interruptor Ativo', async () => {
  const w = await mountSuspended(UserForm, { props: { mode: 'edit', user: ana } });
  expect(w.find('input[name="email"]').attributes('disabled')).toBeDefined();
  expect(w.text()).toContain('Ativo');
});
it('no modo edit emite só o que mudou', async () => {
  const w = await mountSuspended(UserForm, { props: { mode: 'edit', user: ana } });
  await w.find('input[name="name"]').setValue('Ana Paula');
  await w.find('form').trigger('submit.prevent');
  await flushPromises();
  expect(w.emitted('submit')?.[0]?.[0]).toEqual({ name: 'Ana Paula' });
});
```

- [ ] **Step 2: Rodar e ver falhar; implementar formulário e página; rodar e ver passar**

Run: `pnpm --filter web test && pnpm --filter web typecheck`

- [ ] **Step 3: Verificação manual**

Com API e web rodando como na Task 8, entrar como `ana`, abrir "Configurações › Usuários", criar "Caio" operador, editar para inativo, tentar criar outro "caio@exemplo.com" e ver o toast "Já existe um usuário com este e-mail".

- [ ] **Step 4: Commit**

```bash
git add apps/web
git commit -m "feat(web): página de usuários com criação e edição"
```

---

### Task 10: Docker, Caddy, Compose de produção e script de deploy

**Files:**
- Create: `apps/api/Dockerfile`, `apps/api/docker-entrypoint.sh`, `apps/web/Dockerfile`, `.dockerignore`, `infra/docker-compose.yml`, `infra/Caddyfile`, `infra/deploy.sh`
- Modify: `.env.example` (`DOMAIN`, `ACME_EMAIL`, `POSTGRES_PASSWORD`, `NUXT_PUBLIC_BUSINESS_NAME`)

**Interfaces:**
- Produces:
  - `apps/api/Dockerfile`: base `node:22-bookworm-slim`, pnpm via `corepack prepare pnpm@10.28.0 --activate`, estágio `build` (instala o workspace, constrói `@esteira/shared` e `api`, roda `prisma generate`), estágio final com `pnpm install --prod --frozen-lockfile --filter api...`, `dist/`, `prisma/` e `node_modules`; usuário não-root `node`; `CMD ["./docker-entrypoint.sh"]`; `docker-entrypoint.sh` roda `pnpm exec prisma migrate deploy` e depois `exec node dist/main.js`. `prisma` precisa estar em `dependencies` (não `devDependencies`) de `apps/api` para o entrypoint funcionar.
  - `apps/web/Dockerfile`: mesmo padrão; final executa `node .output/server/index.mjs` com `PORT=3000`, `HOST=0.0.0.0`.
  - `infra/docker-compose.yml` (serviços e volumes): `caddy` (`caddy:2`, portas 80/443, `Caddyfile` montado, volumes `caddy_data`, `caddy_config`, `uploads:/data/uploads:ro`), `api` (build contexto `..`, `dockerfile apps/api/Dockerfile`, `env_file: ../.env`, volumes `uploads:/data/uploads`, `backups:/data/backups:ro`, `depends_on` postgres e redis saudáveis), `web` (build contexto `..`, `dockerfile apps/web/Dockerfile`, `env_file: ../.env`), `postgres` (`postgres:16-alpine`, `POSTGRES_USER=esteira`, `POSTGRES_PASSWORD=${POSTGRES_PASSWORD}`, `POSTGRES_DB=esteira`, volume `pgdata`, healthcheck `pg_isready -U esteira`), `redis` (`redis:7-alpine`, `--appendonly yes`, volume `redisdata`, healthcheck `redis-cli ping`), `backup` (build `./backup`, criado na Task 11; incluir já a definição com `env_file: ../.env`, volumes `backups:/data/backups`, `uploads:/data/uploads:ro` e `rclone_config:/root/.config/rclone`, para a configuração do rclone sobreviver a um `up -d --build`). Volumes declarados: `pgdata`, `redisdata`, `uploads`, `backups`, `caddy_data`, `caddy_config`, `rclone_config`. Todos os serviços com `restart: unless-stopped`. `DATABASE_URL` no `.env` de produção aponta para `postgres:5432` e `REDIS_URL` para `redis:6379`.
  - `infra/Caddyfile`:
    ```
    {$DOMAIN} {
      encode zstd gzip
      handle /api/* { reverse_proxy api:3000 }
      handle_path /uploads/* { root * /data/uploads  file_server }
      handle { reverse_proxy web:3000 }
    }
    ```
    com `email {$ACME_EMAIL}` no bloco global.
  - `infra/deploy.sh`: `git pull --ff-only && docker compose -f infra/docker-compose.yml --env-file .env up -d --build && docker compose -f infra/docker-compose.yml ps`.
  - `.dockerignore`: `node_modules`, `**/dist`, `**/.output`, `**/.nuxt`, `.local`, `.git`, `.env`, `docs`.

- [ ] **Step 1: Escrever os arquivos conforme Interfaces**

- [ ] **Step 2: Validar o Compose sem daemon**

```bash
cp .env.example /tmp/claude-0/s/616698166570/scratchpad/env.ci && sed -i 's/^#.*//' /tmp/claude-0/s/616698166570/scratchpad/env.ci
docker compose -f infra/docker-compose.yml --env-file /tmp/claude-0/s/616698166570/scratchpad/env.ci config -q && echo compose-ok
```

Expected: `compose-ok`. (Build e subida das imagens são verificados pelo CI na Task 12, porque este ambiente não tem daemon Docker.)

- [ ] **Step 3: Commit**

```bash
git add apps/api/Dockerfile apps/api/docker-entrypoint.sh apps/web/Dockerfile .dockerignore infra .env.example apps/api/package.json pnpm-lock.yaml
git commit -m "feat(infra): imagens Docker, Caddy com HTTPS, Compose de produção e deploy"
```

---

### Task 11: Backup diário com cópia externa e status no health

**Files:**
- Create: `infra/backup/Dockerfile`, `infra/backup/backup.sh`, `infra/backup/restore.sh`, `infra/backup/crontab`, `apps/api/src/health/backup-status.ts`, `apps/api/test/fixtures/backup-status.json`, `docs/operacao.md`
- Modify: `apps/api/src/health/health.service.ts`, `apps/api/src/health/health.controller.ts`, `.env.example` (`RCLONE_REMOTE`, `BACKUP_RETENTION_DAYS`)
- Test: `apps/api/src/health/backup-status.spec.ts`, `apps/api/test/health.e2e-spec.ts`

**Interfaces:**
- Produces:
  - `backup.sh` (bash, `set -euo pipefail`; variáveis `DATABASE_URL`, `BACKUP_DIR` padrão `/data/backups`, `UPLOADS_DIR` padrão `/data/uploads`, `BACKUP_RETENTION_DAYS` padrão `14`, `RCLONE_REMOTE` opcional como `remote:pasta`): gera `db-<YYYYmmdd-HHMMSS>.dump` (`pg_dump -Fc`) e, se `UPLOADS_DIR` existir, `uploads-<mesmo carimbo>.tar.gz`; apaga arquivos mais velhos que a retenção; se `RCLONE_REMOTE` definido, `rclone copy` dos dois arquivos novos; escreve `$BACKUP_DIR/status.json` com `{ "lastSuccessAt": "<ISO 8601 UTC>", "externalCopyConfigured": true|false, "files": ["db-...", "uploads-..."], "lastError": null }`; em falha, escreve `lastError` com a mensagem e mantém o `lastSuccessAt` anterior, saindo com código 1.
  - `restore.sh <arquivo.dump>`: `pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL"`.
  - `infra/backup/Dockerfile`: `alpine:3.20` com `postgresql16-client`, `rclone`, `bash`, `tzdata`; `crontab` com `0 3 * * * /backup.sh >> /proc/1/fd/1 2>&1`; `CMD ["crond", "-f", "-l", "2"]`.
  - `readBackupStatus(path: string, now: Date): Promise<BackupStatus>` em `src/health/backup-status.ts`, com `type BackupStatus = { status: 'ok' | 'stale' | 'error' | 'unknown'; lastSuccessAt: string | null; externalCopyConfigured: boolean; lastError: string | null }`: arquivo ausente ou ilegível → `unknown`; `lastError` preenchido → `error`; `lastSuccessAt` com mais de 36 h → `stale`; senão `ok`.
  - `HealthService` passa a ser construído como `new HealthService(indicators: HealthIndicator[], backupStatusPath: string)` (o caminho vem de `env.BACKUP_STATUS_PATH`); `HealthReport` ganha `backup: BackupStatus`. `backup` não altera `status` (o `health` não vira 503 por backup atrasado), mas o painel mostra o aviso. Os testes unitários da Task 3 passam a usar `toMatchObject` e um caminho inexistente (`backup.status === 'unknown'`).
  - `docs/operacao.md`: subir, atualizar (`infra/deploy.sh`), ver logs, configurar `rclone config` para Google Drive dentro do container `backup` (`docker compose -f infra/docker-compose.yml exec backup rclone config`), com a configuração persistida no volume `rclone_config` declarado na Task 10, restaurar com `restore.sh`, e testar a restauração num banco vazio.

- [ ] **Step 1: Teste de `readBackupStatus` que falha**

```ts
const now = new Date('2026-12-05T12:00:00Z');
it('unknown quando o arquivo não existe', async () => expect((await readBackupStatus('/nao/existe.json', now)).status).toBe('unknown'));
it('ok quando o último sucesso tem menos de 36 h', async () => { /* arquivo temporário com lastSuccessAt 2026-12-05T03:00:00Z */ });
it('stale quando o último sucesso tem mais de 36 h', async () => { /* lastSuccessAt 2026-12-03T03:00:00Z */ });
it('error quando lastError está preenchido', async () => { /* lastError: 'pg_dump: falhou' */ });
it('propaga externalCopyConfigured', async () => { /* true no arquivo → true no resultado */ });
```

- [ ] **Step 2: Rodar e ver falhar; implementar; estender `HealthService.report()` e o e2e (`body.backup.status` igual a `'ok'` com a fixture `test/fixtures/backup-status.json` datada no futuro distante, por exemplo `2099-01-01T00:00:00Z`); rodar e ver passar**

Run: `pnpm --filter api test`

- [ ] **Step 3: Scripts de backup e verificação real contra o Postgres local**

```bash
set -a; source .env.test; set +a
export BACKUP_DIR=/tmp/claude-0/s/616698166570/scratchpad/backups UPLOADS_DIR=/tmp/claude-0/s/616698166570/scratchpad/uploads
mkdir -p "$UPLOADS_DIR" && echo foto > "$UPLOADS_DIR/foto.txt"
bash infra/backup/backup.sh && ls "$BACKUP_DIR" && cat "$BACKUP_DIR/status.json"
createdb -h localhost -U esteira esteira_restore_test 2>/dev/null || true
DATABASE_URL=postgresql://esteira:esteira@localhost:5432/esteira_restore_test bash infra/backup/restore.sh "$BACKUP_DIR"/db-*.dump
psql postgresql://esteira:esteira@localhost:5432/esteira_restore_test -c '\dt'
```

Expected: `ls` mostra `db-<carimbo>.dump`, `uploads-<carimbo>.tar.gz` e `status.json`; `status.json` tem `"lastError": null` e `"externalCopyConfigured": false`; `\dt` lista `users`.

- [ ] **Step 4: `docs/operacao.md` e `.env.example`**

- [ ] **Step 5: Commit**

```bash
git add infra/backup apps/api docs/operacao.md .env.example
git commit -m "feat(infra): backup diário com cópia externa opcional e status no health"
```

---

### Task 12: Integração contínua

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Produces: workflow `CI` em `push` para qualquer branch e `pull_request`, com três jobs:
  - `qualidade`: `ubuntu-latest`, serviços `postgres:16-alpine` (usuário/senha `esteira`, banco `esteira_test`, porta 5432) e `redis:7-alpine` (6379); passos: checkout, `pnpm/action-setup` lendo `packageManager`, `actions/setup-node` com `node-version-file: .nvmrc` e cache pnpm, `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (variáveis de `.env.test` exportadas via `env:`), `pnpm build`.
  - `docker`: `docker build -f apps/api/Dockerfile .`, `docker build -f apps/web/Dockerfile .`, `docker build infra/backup`, e `docker compose -f infra/docker-compose.yml --env-file <env gerado a partir de .env.example sem comentários> config -q`. Sem push de imagem (fica para a fase 6).
  - `gitleaks`: `gitleaks/gitleaks-action@v2` com `fetch-depth: 0`.

- [ ] **Step 1: Escrever o workflow**

- [ ] **Step 2: Enviar e observar**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: lint, testes com Postgres e Redis, build das imagens e gitleaks"
git push -u origin claude/affectionate-clarke-1dxrlg
gh api repos/Gabrielhyds/impressao-3d/actions/runs?per_page=1 --jq '.workflow_runs[0] | {status, conclusion, html_url}'
```

Expected: os três jobs concluem com `success`. Se algum falhar, corrigir a causa raiz e repetir; nunca desligar um teste para ficar verde.

---

### Task 13: Documentação de instalação, guia da Shopee e consistência do `.env.example`

**Files:**
- Modify: `README.md`, `CONTRIBUTING.md`
- Create: `docs/instalacao-vps.md`, `docs/guia-shopee.md`
- Test: `apps/api/test/env-example.spec.ts`

**Interfaces:**
- Produces:
  - `README.md` com: o que é (já existe), estado atual ("fase 0: fundação; roadmap no design"), "Rodar localmente" (duas opções de serviços: `docker compose -f infra/docker-compose.dev.yml up -d` ou `scripts/dev-services.sh start`; depois `cp .env.example .env`, preencher, `pnpm install`, `pnpm --filter api db:deploy`, `pnpm dev` (a API e o CLI carregam o `.env` sozinhos, Task 3; o Prisma CLI também lê `.env`), abrir `http://localhost:3000/app`, criar o primeiro administrador por `ADMIN_*` ou pelo CLI), link para `docs/instalacao-vps.md`, `docs/operacao.md`, `docs/guia-shopee.md`, `CONTRIBUTING.md`, licença.
  - `docs/instalacao-vps.md`: Ubuntu LTS na Hostinger, instalar Docker Engine + Compose plugin, apontar DNS A/AAAA do domínio, clonar o repositório, criar `.env` a partir do exemplo (como gerar `SESSION_SECRET` e `APP_ENCRYPTION_KEY`, `DOMAIN`, `ACME_EMAIL`, `POSTGRES_PASSWORD`, `ADMIN_*`), `infra/deploy.sh`, verificar `https://<dominio>/api/v1/health`, configurar rclone para a cópia externa (remete a `docs/operacao.md`).
  - `docs/guia-shopee.md`: checklist para o dono fazer já: criar login na Shopee Open Platform (open.shopee.com), pedir conta de desenvolvedor tipo vendedor (CNPJ ativo, Inscrição Estadual, razão social, uma venda nos últimos 30 dias), criar app API v2, anotar `partner_id`/`partner_key` de **sandbox** e loja de teste, registrar as URLs que o sistema vai usar quando a fase 4 chegar (`https://<dominio>/api/v1/shopee/callback` e `https://<dominio>/api/v1/webhooks/shopee`), e guardar as credenciais fora do repositório. Deixar claro que o código da integração só chega nas fases 4 e 5.
  - `test/env-example.spec.ts`: lê `.env.example`, extrai as chaves (`^[A-Z0-9_]+=`) e verifica que todas as chaves de `envSchema` (`Object.keys(envSchema.shape)`) estão presentes, para a documentação não ficar atrás do código.

- [ ] **Step 1: Teste do `.env.example` que falha (se faltar alguma chave) e correção**

Run: `pnpm --filter api test:unit -- env-example`
Expected: PASS depois de completar o `.env.example`.

- [ ] **Step 2: Escrever os documentos**

- [ ] **Step 3: Verificação de ponta a ponta do "Rodar localmente"**

Seguir o README do zero num diretório limpo (`git clone` local do próprio repositório em `/tmp/claude-0/s/616698166570/scratchpad/clone-check`), executar os comandos exatamente como escritos, até fazer login no painel. Corrigir o README onde algo não bateu.

- [ ] **Step 4: Commit e push**

```bash
git add README.md CONTRIBUTING.md docs apps/api/test/env-example.spec.ts .env.example
git commit -m "docs: instalação local e na VPS, guia da Shopee e teste do .env.example"
git push
```

Expected: CI verde na branch.

---

## Autoavaliação do plano (feita ao escrever)

- **Cobertura do spec para a fase 0:** monorepo (T1–T2), API com health (T3–T5), login e perfis (T6–T7), layout do painel e vitrine "em breve" (T8–T9), Docker/Caddy/Compose (T10), backup com cópia externa (T11), CI com gitleaks (T12), licença, README e documentos de comunidade (T1, T13), ação do dono na Shopee (T13). Fora desta fase, por decisão do spec: filas BullMQ e `APP_ROLE` (entram na fase 4, primeira que precisa de fila), armazenamento de fotos (fase 1/3), publicação de imagens no GHCR e Playwright no CI (fase 6).
- **Tipos entre tarefas:** `Env`/`ENV` (T3) usados em T5, T6, T7; `HealthIndicator`/`HEALTH_INDICATORS` (T3) em T4, T5; `UserDto`/schemas (T2) em T6, T7, T8, T9; `createTestApp`/`seedUser`/`login` (T4, T6) em T6, T7; `BackupStatus` (T11) no `HealthReport` (T3, estendido em T11).
- **Review Focus:** item 1 → T6 "aceita e-mail com maiúsculas e espaços"; item 2 → T6 "em produção, atrás de proxy HTTPS, o cookie é Secure"; item 3 → T7 "usuário desativado perde a sessão na próxima requisição"; item 4 → T3 teste de timeout + T4/T5 indicadores `down`; item 5 → T3 testes de `envSchema`/`loadEnv`.
- **Proporção:** o plano é maior que a parte do spec que cobre porque a fase 0 é quase toda configuração e contrato de interface, que é exatamente o que um implementador não pode adivinhar; os corpos de função ficaram de fora.
