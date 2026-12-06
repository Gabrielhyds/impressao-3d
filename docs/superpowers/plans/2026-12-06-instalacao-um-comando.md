# Instalação com um comando — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Numa VPS só com Docker, um comando (`curl … install.sh | bash -s -- https://dominio`) sobe o Esteira 3D inteiro com imagens prontas, segredos gerados sozinhos e uma tela de primeiro acesso para criar o administrador; rodar de novo atualiza.

**Architecture:** O CI publica quatro imagens no GHCR (api, web, backup, caddy com Caddyfile embutido). O compose de produção usa só `image:`; um serviço `init` (imagem da API, root) gera `secrets.env`, `postgres_password` e `database_url` num volume na primeira subida. Uma variável, `PUBLIC_URL`, comanda Caddy (endereço, HTTPS), API (origem, cookie) e a mensagem final do `install.sh`. A API ganha `GET/POST /api/v1/setup` e o painel ganha `/app/primeiro-acesso`.

**Tech Stack:** Docker Compose v2, GHCR via GitHub Actions (`docker/build-push-action`), Caddy 2, NestJS 12 + Prisma 6 (transação serializável), Nuxt 4 + @nuxt/ui 4, Vitest, bash.

**Spec:** `docs/superpowers/specs/2026-12-06-instalacao-um-comando-design.md`

## Global Constraints

- Imagens: `ghcr.io/gabrielhyds/esteira-api`, `esteira-web`, `esteira-backup`, `esteira-caddy`; tags `latest` e `sha-<7 hex do commit>`; plataforma `linux/amd64`; publicadas só em push na `main`.
- Volume `config` montado em `/run/esteira` com: `secrets.env` (modo 600, dono uid 1000), `postgres_password` (644), `database_url` (644). Nunca sobrescrever um arquivo existente.
- `secrets.env`: `SESSION_SECRET` e `APP_ENCRYPTION_KEY` com 64 caracteres hexadecimais; `DATABASE_URL=postgresql://esteira:<senha 32 hex>@postgres:5432/esteira`; `REDIS_URL=redis://redis:6379/0`.
- `PUBLIC_URL` padrão `http://localhost` em todo lugar (Caddy, API, install.sh). Cookie `Secure` só quando o esquema é `https:`.
- Rota de primeiro acesso: API `GET /api/v1/setup` → `{ "needed": boolean }`; `POST /api/v1/setup` (201) só enquanto não há usuário; painel em `/app/primeiro-acesso`.
- `install.sh`: diretório `/opt/esteira` (ou `$HOME/esteira`), fonte `https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main`, sem perguntas interativas.
- Textos para o dono em pt-BR; identificadores em inglês; conventional commits; nenhum segredo no repositório; TDD em cada tarefa; `pnpm lint`, `pnpm format:check`, `pnpm typecheck` e `pnpm test` verdes a cada commit.
- Compatibilidade: `ADMIN_*` continua criando o primeiro administrador; `.env.example` passa a servir só ao desenvolvimento.

## Review Focus

1. **`PUBLIC_URL=http://localhost` em produção** (VPS sem domínio, ou teste local): o login tem que gravar o cookie (não `Secure`) e a sessão valer na requisição seguinte. Teste na Task 2.
2. **Dois navegadores abrindo o primeiro acesso ao mesmo tempo**: um recebe 201, o outro 409, e existe um único usuário. Teste na Task 3.
3. **Subir de novo** (`docker compose up` repetido, `restart api`): os segredos não mudam, a sessão continua válida. Teste de idempotência na Task 1 e fumaça no CI na Task 7.
4. **Painel aberto antes de existir administrador**: qualquer rota do painel leva ao primeiro acesso; depois de criado, o primeiro acesso leva ao login (anônimo) ou ao Início (logado). Teste na Task 4.
5. **`install.sh` rodado de novo sem argumento**: não apaga o `.env`, não troca o `PUBLIC_URL`, só atualiza. Teste na Task 6.

---

### Task 1: Configuração gerada na primeira subida, `ENV_FILE` no entrypoint e `DATABASE_URL_FILE` no backup

**Files:**
- Create: `apps/api/src/config/init-config.ts`, `apps/api/src/config/init-config.spec.ts`, `apps/api/src/cli/init-config.ts`
- Modify: `apps/api/docker-entrypoint.sh`, `infra/backup/backup.sh:9-10`, `apps/api/test/infra-contract.spec.ts` (teste do entrypoint), `.env.example` (documentar `ENV_FILE`)

**Interfaces:**
- Produces:
  - `export const CONFIG_FILES = { secrets: 'secrets.env', postgresPassword: 'postgres_password', databaseUrl: 'database_url' } as const;`
  - `export interface EnsureConfigOptions { ownerUid?: number; random?: (bytes: number) => Buffer }` (`random` padrão `randomBytes`; `ownerUid` padrão 1000, aplicado com `chownSync` só quando `process.getuid?.() === 0`).
  - `export interface EnsureConfigResult { created: boolean; written: string[] }` (`created` true quando `secrets.env` foi gerado nesta chamada; `written` traz os nomes de arquivo gravados nesta chamada).
  - `export function ensureConfig(dir: string, options?: EnsureConfigOptions): EnsureConfigResult` em `init-config.ts`. Regras: cria `dir` se faltar; se `secrets.env` existe, não o altera; se falta, gera (reaproveitando `postgres_password` existente, se houver); arquivos derivados (`postgres_password`, `database_url`) que faltem são refeitos a partir do `secrets.env` (ler com `parseEnv` de `node:util`). Modos: 0o600 para `secrets.env`, 0o644 para os outros. Escrita atômica (arquivo temporário + `renameSync`).
  - CLI `apps/api/src/cli/init-config.ts`: `ensureConfig(process.env.CONFIG_DIR ?? '/run/esteira')`; imprime `Configuração criada em <dir>` ou `Configuração existente mantida em <dir>`; erro → mensagem e código 1. Compilado pelo `nest build` para `dist/cli/init-config.js` (Task 5 o usa no compose).
  - Entrypoint aceita `ENV_FILE` (Task 5 o define como `/run/esteira/secrets.env`).
  - `backup.sh` aceita `DATABASE_URL_FILE` quando `DATABASE_URL` está vazia (Task 5 o define como `/run/esteira/database_url`).

- [ ] **Step 1: Escrever os testes de `ensureConfig` (falhando)**

`apps/api/src/config/init-config.spec.ts`:

```ts
import { mkdtempSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { loadEnv } from './env.js';
import { CONFIG_FILES, ensureConfig } from './init-config.js';

const HEX_64 = /^[0-9a-f]{64}$/;
const read = (dir: string, name: string): string => readFileSync(join(dir, name), 'utf8');
const mode = (dir: string, name: string): number => statSync(join(dir, name)).mode & 0o777;

describe('ensureConfig', () => {
  let dir: string;
  beforeEach(() => {
    dir = join(mkdtempSync(join(tmpdir(), 'esteira-config-')), 'run');
  });

  it('gera secrets.env, postgres_password e database_url que a API aceita', () => {
    const result = ensureConfig(dir);
    expect(result.created).toBe(true);
    expect(result.written.sort()).toEqual(Object.values(CONFIG_FILES).sort());

    const secrets = parseEnv(read(dir, CONFIG_FILES.secrets));
    expect(secrets.SESSION_SECRET).toMatch(HEX_64);
    expect(secrets.APP_ENCRYPTION_KEY).toMatch(HEX_64);
    expect(secrets.REDIS_URL).toBe('redis://redis:6379/0');
    const password = read(dir, CONFIG_FILES.postgresPassword).trim();
    expect(password).toMatch(/^[0-9a-f]{32}$/);
    expect(secrets.DATABASE_URL).toBe(`postgresql://esteira:${password}@postgres:5432/esteira`);
    expect(read(dir, CONFIG_FILES.databaseUrl).trim()).toBe(secrets.DATABASE_URL);
    expect(() => loadEnv({ ...secrets, PUBLIC_URL: 'http://localhost' })).not.toThrow();

    expect(mode(dir, CONFIG_FILES.secrets)).toBe(0o600);
    expect(mode(dir, CONFIG_FILES.postgresPassword)).toBe(0o644);
    expect(mode(dir, CONFIG_FILES.databaseUrl)).toBe(0o644);
  });

  it('na segunda chamada não muda nada', () => {
    ensureConfig(dir);
    const before = Object.values(CONFIG_FILES).map((name) => read(dir, name));
    const result = ensureConfig(dir);
    expect(result).toEqual({ created: false, written: [] });
    expect(Object.values(CONFIG_FILES).map((name) => read(dir, name))).toEqual(before);
  });

  it('refaz um arquivo derivado que falte, a partir do secrets.env', () => {
    ensureConfig(dir);
    const secrets = parseEnv(read(dir, CONFIG_FILES.secrets));
    unlinkSync(join(dir, CONFIG_FILES.databaseUrl));
    const result = ensureConfig(dir);
    expect(result).toEqual({ created: false, written: [CONFIG_FILES.databaseUrl] });
    expect(read(dir, CONFIG_FILES.databaseUrl).trim()).toBe(secrets.DATABASE_URL);
  });

  it('se só o secrets.env sumiu, reaproveita a senha do banco que já existe', () => {
    ensureConfig(dir);
    const password = read(dir, CONFIG_FILES.postgresPassword).trim();
    unlinkSync(join(dir, CONFIG_FILES.secrets));
    const result = ensureConfig(dir);
    expect(result.created).toBe(true);
    expect(parseEnv(read(dir, CONFIG_FILES.secrets)).DATABASE_URL).toContain(`:${password}@`);
    expect(read(dir, CONFIG_FILES.postgresPassword).trim()).toBe(password);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `pnpm --filter api test:unit init-config`
Expected: FAIL (módulo `./init-config.js` não existe).

- [ ] **Step 3: Implementar `ensureConfig` em `apps/api/src/config/init-config.ts` e o CLI em `apps/api/src/cli/init-config.ts`**

Geração: `random(32).toString('hex')` para `SESSION_SECRET` e `APP_ENCRYPTION_KEY`; `random(16).toString('hex')` para a senha do banco. `secrets.env` em linhas `CHAVE=valor`, terminadas em `\n`, com um comentário inicial em pt-BR dizendo que o arquivo é gerado e não deve ser editado nem apagado.

- [ ] **Step 4: Rodar e ver passar**

Run: `pnpm --filter api test:unit init-config`
Expected: PASS (4 testes).

- [ ] **Step 5: Teste de contrato do entrypoint (falhando) e novo entrypoint**

Em `apps/api/test/infra-contract.spec.ts`, no teste do entrypoint, substituir a asserção `toMatch(/node node_modules\/prisma\/build\/index\.js migrate deploy/)` (a linha nova tem `${ENV_FILE:+…}` entre `node` e o caminho) por:

```ts
    expect(commands).toMatch(/node \$\{ENV_FILE:\+--env-file-if-exists="\$ENV_FILE"\} node_modules\/prisma\/build\/index\.js migrate deploy/);
```

Run: `pnpm --filter api test:unit infra-contract` → Expected: FAIL nesse teste.

Novo `apps/api/docker-entrypoint.sh`:

```sh
#!/bin/sh
# Aplica as migrações pendentes do banco e sobe a API.
# ENV_FILE (opcional) é o secrets.env gerado pelo serviço init: a API o lê sozinha, o Prisma não.
# Sem pnpm aqui: como usuário node, o corepack tentaria baixar o pnpm da rede a cada container novo.
set -eu
node ${ENV_FILE:+--env-file-if-exists="$ENV_FILE"} node_modules/prisma/build/index.js migrate deploy
exec node dist/main.js
```

Run: `pnpm --filter api test:unit infra-contract` → Expected: PASS.

- [ ] **Step 6: `backup.sh` lê `DATABASE_URL_FILE`**

Substituir `: "${DATABASE_URL:?DATABASE_URL não definida}"` por:

```bash
# No compose a URL vem do arquivo gerado pelo serviço init (DATABASE_URL_FILE), não do ambiente.
if [ -z "${DATABASE_URL:-}" ] && [ -n "${DATABASE_URL_FILE:-}" ]; then
  DATABASE_URL=$(cat "$DATABASE_URL_FILE")
fi
: "${DATABASE_URL:?defina DATABASE_URL ou DATABASE_URL_FILE}"
```

Atualizar o cabeçalho de variáveis do script. Verificação manual (como na Task 11 da fase 0): com o Postgres local no ar, `printf '%s' postgresql://esteira:esteira@localhost:5432/esteira_test > $SCR/database_url` e rodar `DATABASE_URL_FILE=$SCR/database_url BACKUP_DIR=$SCR/bk UPLOADS_DIR=$SCR/nada bash infra/backup/backup.sh`.
Expected: `status.json` em `$SCR/bk` com `lastSuccessAt` preenchido e um `db-*.dump`.

- [ ] **Step 7: Documentar `ENV_FILE` no `.env.example`** (uma linha comentada: "ENV_FILE: caminho de um arquivo .env alternativo; no Docker é o secrets.env gerado pelo init. Em desenvolvimento, deixe sem.") e rodar `pnpm --filter api test:unit env-example` → PASS.

- [ ] **Step 8: Suíte, lint, formatação e commit**

Run: `pnpm lint && pnpm typecheck && pnpm format:check && (set -a; source .env.test; set +a; pnpm --filter api test)`
Expected: tudo verde.

```bash
git add apps/api/src/config/init-config.ts apps/api/src/config/init-config.spec.ts apps/api/src/cli/init-config.ts apps/api/docker-entrypoint.sh infra/backup/backup.sh apps/api/test/infra-contract.spec.ts .env.example
git commit -m "feat(api): configuração gerada na primeira subida, ENV_FILE no entrypoint e DATABASE_URL_FILE no backup"
```

---

### Task 2: Cookie `Secure` segue o esquema do `PUBLIC_URL`

**Files:**
- Modify: `apps/api/src/session/session.setup.ts:27-28`, `apps/api/test/auth.e2e-spec.ts:167-178`

**Interfaces:**
- Consumes: `Env.PUBLIC_URL` (sempre URL válida, validada por `envSchema`).
- Produces: cookie `Secure` ⇔ `new URL(env.PUBLIC_URL).protocol === 'https:'`.

- [ ] **Step 1: Ajustar o teste existente e escrever o novo (falhando)**

No teste "em produção, atrás de proxy HTTPS, o cookie é Secure", trocar `createTestApp({ env: { NODE_ENV: 'production' } })` por `createTestApp({ env: { NODE_ENV: 'production', PUBLIC_URL: 'https://painel.exemplo.com' } })`. Logo abaixo, novo teste:

```ts
  it('em produção com PUBLIC_URL http (sem domínio), o cookie não é Secure e o login vale', async () => {
    const local = await createTestApp({
      env: { NODE_ENV: 'production', PUBLIC_URL: 'http://localhost' },
    });
    try {
      const res = await local.agent
        .post('/api/v1/auth/login')
        .set('X-Forwarded-Proto', 'http')
        .send({ email: 'ana@exemplo.com', password: 'senha-forte-1' })
        .expect(200);
      const cookie = String(res.headers['set-cookie']);
      expect(cookie).toMatch(/esteira\.sid=/);
      expect(cookie).not.toMatch(/Secure/);
      await local.agent.get('/api/v1/auth/me').expect(200);
    } finally {
      await local.close();
    }
  });
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `set -a; source .env.test; set +a; pnpm --filter api test:e2e auth`
Expected: o novo teste FALHA (sem cookie: `secure: true` faz o express-session não gravar em http).

- [ ] **Step 3: Implementar**

Em `session.setup.ts`: `secure: new URL(env.PUBLIC_URL).protocol === 'https:'`, com comentário: o endereço público decide; em https o navegador exige Secure, em http (sem domínio) Secure faria o navegador descartar o cookie.

- [ ] **Step 4: Rodar e ver passar**

Run: `set -a; source .env.test; set +a; pnpm --filter api test:e2e auth`
Expected: PASS, inclusive o teste https ajustado.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/session/session.setup.ts apps/api/test/auth.e2e-spec.ts
git commit -m "fix(api): cookie de sessão Secure só quando PUBLIC_URL é https"
```

---

### Task 3: API de primeiro acesso (`/api/v1/setup`)

**Files:**
- Modify: `packages/shared/src/auth/schemas.ts`, `packages/shared/src/auth/schemas.spec.ts`, `packages/shared/src/index.ts` (se as exportações forem nominais)
- Modify: `apps/api/src/users/users.service.ts`, `apps/api/src/app.module.ts`
- Create: `apps/api/src/setup/setup.controller.ts`, `apps/api/src/setup/setup.module.ts`
- Test: `apps/api/test/setup.e2e-spec.ts`

**Interfaces:**
- Consumes: `CreateUserSchema` (shared), `UsersService.count()`, `toDto`, `PasswordService.hash`, `regenerateSession`/`saveSession` (`session.helpers.ts`), `findSessionUser` (fase 0), `ThrottlerGuard`, `@Public()`.
- Produces:
  - shared: `export const SetupSchema = CreateUserSchema.omit({ role: true });` `export type SetupInput = z.infer<typeof SetupSchema>;` `export interface SetupStatus { needed: boolean }`.
  - `UsersService.createFirstAdmin(input: SetupInput): Promise<UserDto>`: dentro de `prisma.$transaction(async (tx) => …, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })`, conta usuários; se > 0 lança `ConflictException('O primeiro administrador já foi criado')`; cria com `role: 'ADMIN'`. Erro Prisma `P2034` (conflito de serialização): repete a transação uma vez — a repetição vê count > 0 e devolve 409 (ou cria, se a outra também falhou); falhando de novo, 409. Erro `P2002` (e-mail já existe, logo há usuário) → a mesma `ConflictException`.
  - `SetupController` (`@Controller('setup')`, classe `@Public()`): `@Get() status(): Promise<SetupStatus>` → `{ needed: (await users.count()) === 0 }`; `@Post() @HttpCode(201) @UseGuards(ThrottlerGuard) create(@Body(new ZodValidationPipe(SetupSchema)) body, @Req() req): Promise<UserDto>` → `createFirstAdmin`, `regenerateSession`, `req.session.userId`, `req.session.sessionVersion` (via `findSessionUser`), `saveSession`, devolve o DTO.
  - `SetupModule` importa `UsersModule`; `AppModule` importa `SetupModule`.

- [ ] **Step 1: Teste do shared (falhando)**

```ts
describe('SetupSchema', () => {
  it('aceita nome, e-mail e senha, normaliza o e-mail e ignora role', () => {
    const parsed = SetupSchema.parse({ name: 'Dona', email: ' Dona@Exemplo.com ', password: 'senha-forte-9', role: 'OPERATOR' });
    expect(parsed).toEqual({ name: 'Dona', email: 'dona@exemplo.com', password: 'senha-forte-9' });
  });
});
```

Run: `pnpm --filter @esteira/shared test` → Expected: FAIL (`SetupSchema` não exportado). Implementar; rodar de novo → PASS. `pnpm --filter @esteira/shared build` para a API e o web enxergarem o dist.

- [ ] **Step 2: Testes e2e (falhando)**

`apps/api/test/setup.e2e-spec.ts`:

```ts
import request from 'supertest';
import { createTestApp, login, resetDb, seedUser, type TestApp } from './test-app.js';

const dona = { name: 'Dona', email: ' Dona@Exemplo.com ', password: 'senha-forte-9' };

describe('primeiro acesso', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb(t.prisma));

  it('sem usuários: GET diz que precisa; POST cria o administrador e já deixa logado', async () => {
    await t.agent.get('/api/v1/setup').expect(200, { needed: true });
    const res = await t.agent.post('/api/v1/setup').send(dona).expect(201);
    expect(res.body).toMatchObject({ name: 'Dona', email: 'dona@exemplo.com', role: 'ADMIN', active: true });
    expect(res.body).not.toHaveProperty('passwordHash');
    await t.agent.get('/api/v1/auth/me').expect(200);
    await t.agent.get('/api/v1/setup').expect(200, { needed: false });
  });

  it('com usuário existente: GET diz que não precisa e POST responde 409', async () => {
    await seedUser(t.prisma, { name: 'Ana', email: 'ana@exemplo.com', password: 'senha-forte-1', role: 'ADMIN' });
    await t.agent.get('/api/v1/setup').expect(200, { needed: false });
    const res = await t.agent.post('/api/v1/setup').send(dona).expect(409);
    expect(res.body.message).toBe('O primeiro administrador já foi criado');
  });

  it('dois pedidos ao mesmo tempo: só um cria (201) e o outro recebe 409', async () => {
    const server = t.app.getHttpServer();
    const [a, b] = await Promise.all([
      request(server).post('/api/v1/setup').send(dona),
      request(server).post('/api/v1/setup').send({ ...dona, email: 'outra@exemplo.com' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await t.prisma.user.count()).toBe(1);
  });

  it('senha curta: 400 com a mensagem do schema', async () => {
    const res = await t.agent.post('/api/v1/setup').send({ ...dona, password: 'curta' }).expect(400);
    expect(JSON.stringify(res.body)).toMatch(/8 caracteres/);
  });

  it('tem limite de tentativas como o login', async () => {
    const limited = await createTestApp({ env: { LOGIN_RATE_LIMIT: 2 } });
    try {
      await seedUser(limited.prisma, { name: 'Ana', email: 'ana@exemplo.com', password: 'senha-forte-1', role: 'ADMIN' });
      await limited.agent.post('/api/v1/setup').send(dona).expect(409);
      await limited.agent.post('/api/v1/setup').send(dona).expect(409);
      await limited.agent.post('/api/v1/setup').send(dona).expect(429);
    } finally {
      await limited.close();
    }
  });

  it('a senha criada no primeiro acesso entra pelo login normal', async () => {
    await t.agent.post('/api/v1/setup').send(dona).expect(201);
    const fresh = request.agent(t.app.getHttpServer());
    await login(fresh, 'dona@exemplo.com', 'senha-forte-9').expect(200);
  });
});
```

Run: `set -a; source .env.test; set +a; pnpm --filter api test:e2e setup`
Expected: FAIL com 404 em `/api/v1/setup`.

- [ ] **Step 3: Implementar** `createFirstAdmin`, `SetupController`, `SetupModule`, registro no `AppModule`.

- [ ] **Step 4: Rodar e ver passar**

Run: `set -a; source .env.test; set +a; pnpm --filter api test:e2e setup`
Expected: PASS (6 testes). Se o teste concorrente oscilar, o motivo é a transação não estar serializável: corrigir o isolamento, não o teste.

- [ ] **Step 5: Suíte da API e commit**

Run: `pnpm lint && pnpm typecheck && (set -a; source .env.test; set +a; pnpm --filter api test)` → verde.

```bash
git add packages/shared/src apps/api/src/users/users.service.ts apps/api/src/setup apps/api/src/app.module.ts apps/api/test/setup.e2e-spec.ts
git commit -m "feat(api): primeiro acesso cria o administrador inicial pelo navegador"
```

---

### Task 4: Tela de primeiro acesso no painel

**Files:**
- Modify: `apps/web/app/utils/auth-redirect.ts`, `apps/web/app/utils/auth-redirect.spec.ts`, `apps/web/app/composables/useAuth.ts`, `apps/web/app/middleware/auth.global.ts`
- Create: `apps/web/app/components/auth/SetupForm.vue`, `apps/web/app/components/auth/SetupForm.spec.ts`, `apps/web/app/pages/app/primeiro-acesso.vue`

**Interfaces:**
- Consumes: `SetupSchema`, `SetupInput`, `SetupStatus`, `UserDto` (shared); `GET/POST /setup` (Task 3); `useApi()`.
- Produces:
  - `export const SETUP_PATH = '/app/primeiro-acesso';` e `resolveAuthRedirect(path: string, isAuthenticated: boolean, setupNeeded = false): string | null`. Regras novas: anônimo + `setupNeeded` → `SETUP_PATH` para qualquer caminho do painel que não seja o próprio; anônimo sem setup em `SETUP_PATH` → `/app/login`; autenticado em `SETUP_PATH` → `/app`. Fora do painel continua `null`.
  - `useAuth()` passa a expor `setupNeeded: Ref<boolean | null>` (`useState('auth:setupNeeded')`), `checkSetup(): Promise<boolean>` (GET `/setup`, guarda o resultado; em erro de rede devolve `false` sem guardar, para a próxima navegação tentar de novo) e `setup(input: SetupInput): Promise<void>` (POST `/setup`; sucesso → `user`, `status = 'authenticated'`, `setupNeeded = false`; 409 → `Error('O primeiro administrador já foi criado. Entre com a sua conta.')`; 429 → mesma mensagem do login; outros → mensagem genérica do login; sempre com `cause`).
  - Componente `AuthSetupForm` (`components/auth/SetupForm.vue`): props `error?: string`, `loading?: boolean`; emite `submit: [input: SetupInput]`; campos Nome (`autocomplete="name"`), E-mail (`autocomplete="username"`), Senha (`autocomplete="new-password"`); botão "Criar conta e entrar".
  - Página `/app/primeiro-acesso` (layout `default`, título "Primeiro acesso"): cartão como o do login, texto "Crie a conta de administrador. Esta tela só aparece enquanto o sistema não tem nenhum usuário."; no sucesso `navigateTo('/app')`; em 409 mostra a mensagem e um link "Ir para o login".

- [ ] **Step 1: Testes do redirecionamento (falhando)**

Acrescentar em `auth-redirect.spec.ts`:

```ts
describe('resolveAuthRedirect com primeiro acesso pendente', () => {
  it('anônimo sem nenhum usuário vai para o primeiro acesso, de qualquer rota do painel', () => {
    expect(resolveAuthRedirect('/app', false, true)).toBe('/app/primeiro-acesso');
    expect(resolveAuthRedirect('/app/login', false, true)).toBe('/app/primeiro-acesso');
    expect(resolveAuthRedirect('/app/configuracoes', false, true)).toBe('/app/primeiro-acesso');
  });
  it('a própria tela de primeiro acesso passa', () => {
    expect(resolveAuthRedirect('/app/primeiro-acesso', false, true)).toBeNull();
  });
  it('com usuários, a tela de primeiro acesso manda para o login', () => {
    expect(resolveAuthRedirect('/app/primeiro-acesso', false, false)).toBe('/app/login');
  });
  it('logado, a tela de primeiro acesso manda para o Início', () => {
    expect(resolveAuthRedirect('/app/primeiro-acesso', true, false)).toBe('/app');
  });
  it('fora do painel nunca interfere', () => {
    expect(resolveAuthRedirect('/', false, true)).toBeNull();
  });
});
```

Run: `pnpm --filter web test auth-redirect` → Expected: FAIL. Implementar → PASS.

- [ ] **Step 2: Testes do formulário (falhando)**

`SetupForm.spec.ts`, no estilo de `LoginForm.spec.ts`:

```ts
it('mostra nome, e-mail e senha e emite os dados validados', async () => { /* preencher ' Dona@Exemplo.com ' → emitted submit [0][0] = { name: 'Dona', email: 'dona@exemplo.com', password: 'senha-forte-9' } */ });
it('senha curta não emite e mostra erro', async () => { /* 'curta' → emitted submit undefined; texto com "8 caracteres" */ });
it('mostra a mensagem de erro recebida', async () => { /* prop error → texto visível */ });
```

Run: `pnpm --filter web test SetupForm` → FAIL (componente inexistente). Implementar → PASS.

- [ ] **Step 3: `useAuth`, middleware e página**

Middleware: depois de `fetchMe`, `const setupNeeded = auth.status.value === 'anonymous' ? await auth.checkSetup() : false;` e passar a `resolveAuthRedirect`.

- [ ] **Step 4: Verificação manual com banco vazio (não commitada)**

Com Postgres/Redis locais no ar e `.env.test` carregado: zerar a tabela `users` do banco `esteira_test`; subir a API (`PORT=3001`) e o painel (`PORT=3000`); Playwright: abrir `http://localhost:3000/app` → URL termina em `/app/primeiro-acesso`; preencher e enviar → URL `/app`, título "Início"; abrir `/app/primeiro-acesso` → volta para `/app`; sair → abrir `/app/primeiro-acesso` → vai para `/app/login`.
Expected: os quatro passos como descritos; derrubar os servidores ao final.

- [ ] **Step 5: Suíte do web e commit**

Run: `pnpm lint && pnpm typecheck && pnpm --filter web test` → verde.

```bash
git add apps/web/app
git commit -m "feat(web): tela de primeiro acesso para criar o administrador"
```

---

### Task 5: Imagens prontas: Caddy como imagem, compose só com `image:`, serviço `init` e segredos por arquivo

**Files:**
- Create: `infra/caddy/Dockerfile`, `infra/docker-compose.build.yml`
- Move: `infra/Caddyfile` → `infra/caddy/Caddyfile` (e editar)
- Modify: `infra/docker-compose.yml` (reescrever), `apps/api/test/infra-contract.spec.ts`, `.env.example` (cabeçalho "só para desenvolvimento"; remover `DOMAIN`, `ACME_EMAIL` e `POSTGRES_PASSWORD`, que só o compose antigo lia)
- Delete: `infra/deploy.sh`

**Interfaces:**
- Consumes: `dist/cli/init-config.js`, `ENV_FILE`, `DATABASE_URL_FILE` (Task 1); `PUBLIC_URL` (Task 2).
- Produces: compose de produção autocontido (só `image:`), lido pelo `install.sh` (Task 6) e pelo CI (Task 7); override de build para CI/desenvolvedores.

- [ ] **Step 1: Testes de contrato (falhando)**

Substituir os testes de Caddyfile e compose em `infra-contract.spec.ts` por:

```ts
  it('o Caddy escuta no PUBLIC_URL (padrão http://localhost) e só manda /api/v1 para a API', () => {
    const caddyfile = read('infra/caddy/Caddyfile');
    expect(caddyfile).toMatch(/^\{\$PUBLIC_URL:http:\/\/localhost\} \{/m);
    expect(caddyfile).not.toMatch(/^\s*email /m);
    expect(caddyfile).toMatch(/handle \/api\/v1\/\* \{\s*reverse_proxy api:3000/);
    expect(caddyfile).not.toMatch(/handle \/api\/\*/);
  });

  describe('docker-compose.yml de produção', () => {
    const compose = parse(read('infra/docker-compose.yml')) as { services: Record<string, ComposeService> };
    const build = parse(read('infra/docker-compose.build.yml')) as { services: Record<string, { build?: unknown }> };
    const ours = Object.entries(compose.services).filter(([, s]) => s.image?.startsWith('ghcr.io/gabrielhyds/esteira-'));

    it('só usa imagens prontas: nenhum build, e as nossas vêm do GHCR com ESTEIRA_TAG', () => {
      for (const [name, service] of Object.entries(compose.services)) {
        expect(service.build, name).toBeUndefined();
        expect(service.image, name).toBeDefined();
      }
      expect(ours.map(([name]) => name).sort()).toEqual(['api', 'backup', 'caddy', 'init', 'web']);
      for (const [name, service] of ours) expect(service.image, name).toMatch(/:\$\{ESTEIRA_TAG:-latest\}$/);
    });

    it('o override de build cobre cada imagem nossa', () => {
      for (const [name] of ours) expect(build.services[name]?.build, name).toBeDefined();
    });

    it('o init gera a configuração como root antes de api, postgres e backup', () => {
      expect(compose.services.init.user).toBe('root');
      expect(JSON.stringify(compose.services.init.command)).toContain('dist/cli/init-config.js');
      for (const name of ['api', 'postgres', 'backup']) {
        expect(compose.services[name].depends_on?.init?.condition, name).toBe('service_completed_successfully');
      }
    });

    it('cada serviço recebe só o que usa; segredos vêm do volume, não do ambiente', () => {
      const env = (name: string) => Object.keys(compose.services[name].environment ?? {}).sort();
      expect(env('api')).toEqual(['ENV_FILE', 'NODE_ENV', 'PORT', 'PUBLIC_URL']);
      expect(env('web')).toEqual(['HOST', 'NODE_ENV', 'NUXT_PUBLIC_BUSINESS_NAME', 'PORT']);
      expect(env('backup')).toEqual(['BACKUP_RETENTION_DAYS', 'DATABASE_URL_FILE', 'RCLONE_REMOTE', 'TZ']);
      expect(env('caddy')).toEqual(['PUBLIC_URL']);
      expect(env('postgres')).toEqual(['POSTGRES_DB', 'POSTGRES_PASSWORD_FILE', 'POSTGRES_USER']);
      for (const name of Object.keys(compose.services)) expect(compose.services[name].env_file, name).toBeUndefined();
    });

    it('o Caddyfile vai embutido na imagem, não montado do host', () => {
      expect(JSON.stringify(compose.services.caddy.volumes ?? [])).not.toContain('Caddyfile');
    });
  });
```

Ajustar `ComposeService` para `{ image?: string; build?: unknown; user?: string; command?: unknown; env_file?: unknown; environment?: Record<string, string>; volumes?: unknown[]; depends_on?: Record<string, { condition?: string }> }`.

Run: `pnpm --filter api test:unit infra-contract` → Expected: FAIL (arquivos e campos ainda não existem).

- [ ] **Step 2: `infra/caddy/Caddyfile` e `infra/caddy/Dockerfile`**

Caddyfile: sem bloco global; endereço `{$PUBLIC_URL:http://localhost}`; conteúdo igual ao atual (encode, header, `handle /api/v1/*`, `handle_path /uploads/*`, `handle` → web). Comentário no topo explicando que com `https://dominio` o Caddy emite o certificado e redireciona HTTP para HTTPS, e com `http://localhost` serve HTTP puro.

Dockerfile: `FROM caddy:2` + `COPY Caddyfile /etc/caddy/Caddyfile`.

- [ ] **Step 3: `infra/docker-compose.yml`**

```yaml
# Produção: tudo com imagens prontas do GHCR. Ao lado deste arquivo, um .env com PUBLIC_URL
# (ex.: PUBLIC_URL=https://loja.com.br) define domínio, HTTPS e cookie; sem ele, http://localhost.
# Opcionais no mesmo .env: ESTEIRA_TAG, NUXT_PUBLIC_BUSINESS_NAME, TZ, BACKUP_RETENTION_DAYS, RCLONE_REMOTE.
# infra/install.sh baixa este arquivo, grava o .env e roda `docker compose up -d`.
services:
  # Primeira subida: gera segredos (sessão, cifra, senha do banco) no volume config. Nunca os troca.
  init:
    image: ghcr.io/gabrielhyds/esteira-api:${ESTEIRA_TAG:-latest}
    user: root
    command: ['node', 'dist/cli/init-config.js']
    restart: 'no'
    volumes:
      - config:/run/esteira

  caddy:
    image: ghcr.io/gabrielhyds/esteira-caddy:${ESTEIRA_TAG:-latest}
    restart: unless-stopped
    ports: ['80:80', '443:443', '443:443/udp']
    environment:
      PUBLIC_URL: ${PUBLIC_URL:-http://localhost}
    volumes: [caddy_data:/data, caddy_config:/config, 'uploads:/srv/uploads:ro']
    depends_on: [api, web]

  api:
    image: ghcr.io/gabrielhyds/esteira-api:${ESTEIRA_TAG:-latest}
    restart: unless-stopped
    environment:
      NODE_ENV: production
      PORT: '3000'
      PUBLIC_URL: ${PUBLIC_URL:-http://localhost}
      ENV_FILE: /run/esteira/secrets.env
    volumes: ['config:/run/esteira:ro', uploads:/data/uploads, 'backups:/data/backups:ro']
    depends_on:
      init: { condition: service_completed_successfully }
      postgres: { condition: service_healthy }
      redis: { condition: service_healthy }
    healthcheck: (igual ao atual)

  web: (igual ao atual, com image: ghcr.io/gabrielhyds/esteira-web:${ESTEIRA_TAG:-latest})

  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: esteira
      POSTGRES_PASSWORD_FILE: /run/esteira/postgres_password
      POSTGRES_DB: esteira
    volumes: [pgdata:/var/lib/postgresql/data, 'config:/run/esteira:ro']
    depends_on:
      init: { condition: service_completed_successfully }
    healthcheck: (igual)

  redis: (igual)

  backup:
    image: ghcr.io/gabrielhyds/esteira-backup:${ESTEIRA_TAG:-latest}
    environment:
      TZ: ${TZ:-America/Sao_Paulo}
      DATABASE_URL_FILE: /run/esteira/database_url
      BACKUP_RETENTION_DAYS: ${BACKUP_RETENTION_DAYS:-14}
      RCLONE_REMOTE: ${RCLONE_REMOTE:-}
    volumes: [backups:/data/backups, 'uploads:/data/uploads:ro', rclone_config:/root/.config/rclone, 'config:/run/esteira:ro']
    depends_on:
      init: { condition: service_completed_successfully }
      postgres: { condition: service_healthy }

volumes: { config: {}, pgdata: {}, redisdata: {}, uploads: {}, backups: {}, caddy_data: {}, caddy_config: {}, rclone_config: {} }
```

(Escrever em YAML convencional, com comentários em pt-BR; o esboço acima só fixa os valores.)

`infra/docker-compose.build.yml`: `services.init.build` e `services.api.build` = `{ context: .., dockerfile: apps/api/Dockerfile }`; `web` = `{ context: .., dockerfile: apps/web/Dockerfile }`; `backup.build: ./backup`; `caddy.build: ./caddy`.

- [ ] **Step 4: Rodar os testes e validar o compose**

Run: `pnpm --filter api test:unit infra-contract` → PASS.
Run: `docker compose -f infra/docker-compose.yml config -q && PUBLIC_URL=https://exemplo.com.br docker compose -f infra/docker-compose.yml config -q && docker compose -f infra/docker-compose.yml -f infra/docker-compose.build.yml config -q`
Expected: os três sem erro.

- [ ] **Step 5: Remover `infra/deploy.sh`, limpar o `.env.example`, conferir referências e commit**

Editar `.env.example` como descrito em Files e rodar `pnpm --filter api test:unit env-example` → PASS.

Run: `git rm infra/deploy.sh && grep -rn "deploy.sh\|infra/Caddyfile" --include=*.md --include=*.yml --include=*.ts . | grep -v node_modules`
Expected: só referências em documentos (a Task 8 as atualiza) ou nenhuma.

```bash
git add infra apps/api/test/infra-contract.spec.ts .env.example
git commit -m "feat(infra): compose com imagens prontas, serviço init e Caddy com configuração embutida"
```

---

### Task 6: `install.sh`

**Files:**
- Create: `infra/install.sh`
- Test: `apps/api/test/install-script.spec.ts`

**Interfaces:**
- Consumes: `infra/docker-compose.yml` publicado em `main` (Task 5).
- Produces: `infra/install.sh` com a interface:
  - `install.sh [PUBLIC_URL]`; variáveis `ESTEIRA_DIR` (padrão `/opt/esteira`; se não der para criar/escrever, `$HOME/esteira`), `ESTEIRA_SOURCE` (padrão `https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main`), `ESTEIRA_TAG` (se definida, gravada no `.env`).
  - Sem `docker compose` → mensagem `Instale o Docker primeiro: curl -fsSL https://get.docker.com | sh` e código 1.
  - Argumento que não começa com `http://` ou `https://` → `Uso: install.sh https://seu-dominio.com.br` e código 1.
  - Baixa `$ESTEIRA_SOURCE/infra/docker-compose.yml` para `$ESTEIRA_DIR/docker-compose.yml` (sobrescreve).
  - `.env` ao lado: com argumento, define/substitui a linha `PUBLIC_URL=`; sem argumento e sem linha, acrescenta `PUBLIC_URL=http://localhost`; as outras linhas ficam como estão.
  - `docker compose pull`, `docker compose up -d --remove-orphans`, espera `docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q api)"` devolver `healthy` (até 120 s, de 3 em 3 s); ao final imprime `Pronto. Abra <PUBLIC_URL>/app para criar o administrador.` na primeira instalação ou `Atualizado. O sistema está em <PUBLIC_URL>.` quando o `.env` já existia.

- [ ] **Step 1: Teste (falhando)**

`apps/api/test/install-script.spec.ts`: cria um diretório temporário com um `bin/` contendo stubs executáveis `docker` (registra `"$@"` em `$STUB_LOG`; `compose version` → sai 0; `compose ps -q api` → imprime `abc`; `inspect` → imprime `healthy`; o resto sai 0) e `curl` (escreve `services: {}` no arquivo passado em `-o`), e roda `bash infra/install.sh` via `spawnSync` com `PATH=bin:/usr/bin:/bin`, `ESTEIRA_DIR=<tmp>/esteira`, `HOME=<tmp>`.

```ts
it('primeira instalação: baixa o compose, grava PUBLIC_URL e sobe tudo', ...);
// .env === 'PUBLIC_URL=https://loja.exemplo.com\n'; log contém 'compose pull' e 'compose up -d --remove-orphans'; stdout contém 'https://loja.exemplo.com/app'
it('rodar de novo sem argumento mantém o .env e só atualiza', ...);
// .env pré-existente 'PUBLIC_URL=https://loja.exemplo.com\nTZ=America/Recife\n' fica igual; stdout contém 'Atualizado'
it('sem argumento e sem .env usa http://localhost', ...);
it('argumento inválido sai com 1 e mostra o uso', ...);
it('sem docker compose sai com 1 e explica como instalar', ...); // stub docker cujo `compose version` sai 1 (o docker real da máquina fica fora do PATH de qualquer modo)
```

Run: `pnpm --filter api test:unit install-script` → Expected: FAIL (script não existe).

- [ ] **Step 2: Escrever `infra/install.sh`** (`#!/usr/bin/env bash`, `set -euo pipefail`, funções pequenas, mensagens em pt-BR, sem `sleep` fora da espera do health; os comandos `docker` recebem `</dev/null`, porque com `curl | bash` a entrada padrão é o próprio script).

- [ ] **Step 3: Rodar e ver passar**

Run: `pnpm --filter api test:unit install-script` → PASS (5 testes). `bash -n infra/install.sh` → sem erro.

- [ ] **Step 4: Commit**

```bash
git add infra/install.sh apps/api/test/install-script.spec.ts
git commit -m "feat(infra): install.sh sobe ou atualiza o sistema com um comando"
```

---

### Task 7: CI constrói pelas imagens, sobe o compose como na VPS e publica no GHCR

**Files:**
- Modify: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: `infra/docker-compose.yml`, `infra/docker-compose.build.yml`, imagem do Caddy (Task 5), `/api/v1/setup` (Task 3), CLI `users` (fase 0).
- Produces: imagens publicadas em `ghcr.io/gabrielhyds/esteira-{api,web,backup,caddy}:latest` e `:sha-<7>` a cada push em `main`.

- [ ] **Step 1: Job `docker` reescrito**

```yaml
  docker:
    name: Imagens, Compose e fumaça como na VPS
    runs-on: ubuntu-latest
    env:
      ESTEIRA_TAG: ci
    steps:
      - uses: actions/checkout@v4
      - name: Construir as quatro imagens
        run: docker compose -f infra/docker-compose.yml -f infra/docker-compose.build.yml build
      - name: Caddyfile (com e sem domínio)
        run: |
          docker run --rm ghcr.io/gabrielhyds/esteira-caddy:ci caddy validate --config /etc/caddy/Caddyfile
          docker run --rm -e PUBLIC_URL=https://exemplo.com.br ghcr.io/gabrielhyds/esteira-caddy:ci caddy validate --config /etc/caddy/Caddyfile
      - name: Compose de produção (sem .env e com domínio)
        run: |
          docker compose -f infra/docker-compose.yml config -q
          PUBLIC_URL=https://exemplo.com.br docker compose -f infra/docker-compose.yml config -q
      - name: Subir tudo como na VPS (sem PUBLIC_URL: http://localhost)
        run: docker compose -f infra/docker-compose.yml up -d
      - name: Fumaça pelo Caddy
        run: |
          curl -fsS --retry 40 --retry-delay 3 --retry-all-errors http://localhost/api/v1/health
          curl -fsS -o /dev/null 'http://localhost/api/_nuxt_icon/lucide.json?icons=house'
          test "$(curl -fsS http://localhost/api/v1/setup)" = '{"needed":true}'
          code=$(curl -sS -o /dev/null -w '%{http_code}' -c "$RUNNER_TEMP/jar" -H 'Content-Type: application/json' -H 'Origin: http://localhost' \
            -d '{"name":"Dona","email":"dona@exemplo.com","password":"senha-forte-9"}' http://localhost/api/v1/setup)
          test "$code" = 201
          curl -fsS -b "$RUNNER_TEMP/jar" http://localhost/api/v1/auth/me | grep -q '"email":"dona@exemplo.com"'
          test "$(curl -fsS http://localhost/api/v1/setup)" = '{"needed":false}'
          docker compose -f infra/docker-compose.yml exec -T api node dist/cli/users.js users reset-password --email dona@exemplo.com --password senha-forte-8
          docker compose -f infra/docker-compose.yml restart api
          curl -fsS --retry 40 --retry-delay 3 --retry-all-errors http://localhost/api/v1/health
          code=$(curl -sS -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -H 'Origin: http://localhost' \
            -d '{"email":"dona@exemplo.com","password":"senha-forte-8"}' http://localhost/api/v1/auth/login)
          test "$code" = 200
      - name: Logs (só em falha)
        if: failure()
        run: docker compose -f infra/docker-compose.yml logs
      - name: Derrubar
        if: always()
        run: docker compose -f infra/docker-compose.yml down -v
```

(A sessão de `dona` cai no `reset-password` por desenho; o login com a senha nova após o `restart api` prova que os segredos sobreviveram ao reinício: sem o mesmo `secrets.env`, a API não conectaria ao banco.)

- [ ] **Step 2: Job `publicar`**

```yaml
  publicar:
    name: Publicar imagens no GHCR
    needs: [qualidade, docker]
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v4
      - id: meta
        run: echo "sha=sha-${GITHUB_SHA::7}" >> "$GITHUB_OUTPUT"
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with: { registry: ghcr.io, username: '${{ github.actor }}', password: '${{ secrets.GITHUB_TOKEN }}' }
      - uses: docker/build-push-action@v6   # uma vez por imagem: api, web, backup, caddy
        with:
          context: .                        # infra/backup e infra/caddy nas suas
          file: apps/api/Dockerfile
          platforms: linux/amd64
          push: true
          tags: ghcr.io/gabrielhyds/esteira-api:latest,ghcr.io/gabrielhyds/esteira-api:${{ steps.meta.outputs.sha }}
          cache-from: type=gha,scope=api
          cache-to: type=gha,mode=max,scope=api
```

- [ ] **Step 3: Validar o YAML e enviar**

Run: `node -e "require('yaml').parse(require('fs').readFileSync('.github/workflows/ci.yml','utf8')); console.log('yaml ok')"` (de `apps/api`, onde o `yaml` está instalado) e `pnpm format:check`.
Commit e push:

```bash
git add .github/workflows/ci.yml
git commit -m "ci: fumaça do compose como na VPS e publicação das imagens no GHCR"
git push -u origin <branch>
```

Expected: CI verde na branch, inclusive o job `docker` com a fumaça (o `publicar` só roda na `main`).

---

### Task 8: Documentação

**Files:**
- Modify: `README.md`, `docs/instalacao-vps.md`, `docs/operacao.md`, `CONTRIBUTING.md` (se citar `deploy.sh`)

**Interfaces:**
- Consumes: tudo acima.

- [ ] **Step 1: `docs/instalacao-vps.md`** com as seções: 1. Servidor (Ubuntu 24.04, `ufw` 22/80/443), 2. Docker (`curl -fsSL https://get.docker.com | sh`), 3. Domínio (registro A para o IP), 4. Instalar (o comando único com o domínio; sem domínio, passar `http://IP-da-VPS` no lugar; o que ele faz; onde fica: `/opt/esteira` com `docker-compose.yml` e `.env`), 5. Primeiro acesso (abrir `https://dominio/app`, criar a conta), 6. Cópia externa do backup (`docker compose exec backup rclone config`, `RCLONE_REMOTE` no `.env`, `docker compose up -d`), 7. Atualizar (rodar o mesmo comando de novo, ou `docker compose pull && docker compose up -d` em `/opt/esteira`), 8. Problemas comuns (porta 80/443 ocupada; domínio ainda não aponta; ver logs com `docker compose logs api`). Avisar que o volume `esteira_config` guarda a senha do banco e os segredos: faz parte dos dados; apagá-lo sem apagar `pgdata` deixa a API sem acesso ao banco.
- [ ] **Step 2: `docs/operacao.md`**: "Subir e atualizar" (em `/opt/esteira`, sem `-f`), "Administrador inicial" (tela de primeiro acesso; `ADMIN_*` no `.env` como alternativa; CLI `docker compose exec api node dist/cli/users.js users …` para recuperação), "Onde ficam os segredos" (volume `config`), restante igual com os comandos sem `-f infra/...`.
- [ ] **Step 3: `README.md`**: "Rodar com Docker" (um parágrafo + o comando; sem domínio sobe em `http://localhost`) antes de "Desenvolver" (o conteúdo atual de "Rodar localmente"). Links atualizados.
- [ ] **Step 4: Verificar**

Run: `grep -rn "deploy.sh\|infra/Caddyfile\|ACME_EMAIL\|DOMAIN=" README.md docs CONTRIBUTING.md .env.example` → Expected: nenhuma ocorrência.
Run: `pnpm --filter api test:unit docs-cli env-example && pnpm format:check` → PASS.

- [ ] **Step 5: Commit e push**

```bash
git add README.md docs CONTRIBUTING.md
git commit -m "docs: instalação com um comando numa VPS só com Docker"
git push
```

Expected: CI verde.

---

## Autoavaliação do plano

- **Cobertura do spec:** imagens prontas e Caddy embutido (T5, T7), segredos gerados (T1, T5), `PUBLIC_URL` único (T2, T5, T6), primeiro acesso (T3, T4), `install.sh` (T6), CI prova o caminho (T7), documentação e remoção do `deploy.sh` (T5, T8), `ADMIN_*` mantido (T3 não o remove).
- **Tipos entre tarefas:** `CONFIG_FILES`/`ensureConfig` (T1) usados pelo compose (T5) via `dist/cli/init-config.js`; `SetupSchema`/`SetupInput`/`SetupStatus` (T3) usados em T4; `SETUP_PATH` (T4); `ESTEIRA_TAG` (T5) usado em T6 e T7.
- **Review Focus:** item 1 → T2; item 2 → T3; item 3 → T1 (idempotência) e T7 (`restart api` + login); item 4 → T4; item 5 → T6.
- **Fora do alcance local:** não há daemon Docker no ambiente de implementação; a fumaça do compose roda no CI (T7). A publicação no GHCR só acontece após o merge na `main`; conferir depois se o pacote ficou público (sem login, `docker pull` precisa funcionar) e, se não, tornar público uma vez nas configurações do pacote no GitHub.
