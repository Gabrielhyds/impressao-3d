# Operação sem surpresas — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Disco que não enche, comando `esteira` na VPS, código de primeiro acesso e Docker
instalado pelo próprio `install.sh`.

**Architecture:** Tudo se apoia no que já existe: o compose de produção ganha `logging`; o
`install.sh` ganha três passos (instalar Docker, instalar o comando `esteira`, imprimir o código) e
um `prune`; o serviço `init` passa a gerar `SETUP_CODE`; a API exige o código em `POST /setup` e o
painel ganha um campo. Os scripts de shell continuam provados por testes com `docker`/`curl` dublados.

**Tech Stack:** bash, Docker Compose, NestJS 12 + Zod 4, Nuxt 4 + @nuxt/ui, Vitest, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-07-operacao-sem-surpresas-design.md`

## Global Constraints

- Identificadores em inglês; tudo que o dono vê (mensagens, textos, documentos, commits) em pt-BR.
- Nenhum segredo no repositório; `.env.test` só tem valores de teste.
- Formato do código de primeiro acesso: 10 caracteres de `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, mostrado
  como `XXXXX-XXXXX`; normalização ao comparar: maiúsculas, sem `-` e sem espaços; comparação em tempo
  constante; código errado ou ausente → 401 `Código de primeiro acesso incorreto`.
- `SETUP_CODE` opcional em `development`/`test`, obrigatório em `production`.
- Um `secrets.env` antigo (sem `SETUP_CODE`) continua válido: o `init` só acrescenta a chave.
- Consultas a `/api/v1/setup` e `/api/v1/health` feitas por dentro do container da API
  (`docker compose exec -T api node -e "fetch(...)"`), nunca pela porta 80.
- `docker image prune -f --filter label=org.opencontainers.image.source=https://github.com/Gabrielhyds/impressao-3d`.
- Logs: `json-file`, `max-size: 10m`, `max-file: 3` em todos os serviços.
- Scripts testados com dublês (`apps/api/test/shell-stubs.ts`), nunca com daemon.
- Commits convencionais, com a atribuição da sessão; `pnpm exec prettier --write` nos `.md` antes.

## Review Focus

1. `esteira restaurar` com um nome que não é `db-*.dump` (o tar dos uploads, um caminho com `..`): deve
   recusar antes de parar a API, nunca passar o nome ao `restore.sh`. Teste na Tarefa 6.
2. `esteira restaurar` sem `--sim` com a entrada fechada (rodado por script): `read` falha; deve
   cancelar com 1 sem tocar no banco. Teste na Tarefa 6.
3. `esteira senha` com senha contendo espaço ou `$`: tem de chegar inteira à CLI, por `argv`, sem
   `eval`. Teste na Tarefa 6.
4. Instalação feita antes desta mudança: `secrets.env` sem `SETUP_CODE`; depois de atualizar, o
   `init` acrescenta a chave e a API sobe. Teste na Tarefa 3.
5. `docker image prune` falhando (Docker antigo sem `--filter label`): só aviso, saída 0. Teste na
   Tarefa 1.

---

### Task 1: Helper de dublês e disco que não enche

**Files:**

- Create: `apps/api/test/shell-stubs.ts`
- Modify: `apps/api/test/install-script.spec.ts` (usa o helper; dois testes novos)
- Modify: `apps/api/test/infra-contract.spec.ts` (um teste novo)
- Modify: `infra/docker-compose.yml`, `infra/install.sh`

**Interfaces:**

- Produces (`shell-stubs.ts`):

```ts
export interface StubOptions {
  /** `docker compose version` responde. Padrão true. */
  composeOk?: boolean;
  /** Há um `docker` no PATH. false = máquina sem Docker. Padrão true. */
  withDocker?: boolean;
  /** O que `id -u` devolve. Sem valor, o `id` real. */
  uid?: number;
}
export interface Sandbox {
  dir: string; // raiz temporária (é também o HOME)
  bin: string; // dublês; primeiro no PATH
  log: string; // STUB_LOG: uma linha por chamada a docker/curl
  esteiraDir: string; // ESTEIRA_DIR
  binDir: string; // ESTEIRA_BIN_DIR (onde o install.sh grava o comando esteira)
  dockerStub: string; // dublê de docker guardado fora do bin (o instalador falso o copia)
}
export function makeSandbox(options?: StubOptions): Sandbox;
export function runScript(
  script: 'install.sh' | 'esteira',
  sb: Sandbox,
  args?: string[],
  extraEnv?: Record<string, string>,
  input?: string, // entrada padrão do script (ex.: resposta a uma pergunta); sem valor, vazia
): SpawnSyncReturns<string>;
export const readLog: (sb: Sandbox) => string;
export const readEnvFile: (sb: Sandbox) => string;
```

  `runScript` roda `bash infra/<script>` com `PATH=<bin>:/usr/bin:/bin`, `HOME=<dir>`,
  `ESTEIRA_DIR`, `ESTEIRA_BIN_DIR`, `STUB_LOG`, `STUB_BIN=<bin>`, `STUB_DOCKER_SRC=<dockerStub>`
  e `extraEnv`. Dublês (sh):

  - `docker`: anota `docker $*` no log; `case "$*"`: `"compose version"*` → sai 0/1 conforme
    `composeOk`; `"compose pull"*` → com `STUB_PULL_FAIL` escreve `Error response from daemon: denied`
    e sai 1; `"compose ps -q api"*` → `abc`; `"compose ps"*` → `NAME  STATUS`; `"inspect "*` →
    `healthy`; `"image prune"*` → com `STUB_PRUNE_FAIL` sai 1; `*"cat /run/esteira/setup_code"*` →
    `ABCDE-FGHJK`; `*"/api/v1/setup"*` → `{"needed":false,"codeRequired":true}` com
    `STUB_SETUP_DONE`, senão `{"needed":true,"codeRequired":true}` (com `STUB_API_DOWN` sai 1 sem
    imprimir nada); `*"/api/v1/health"*` → com
    `STUB_API_DOWN` sai 1, senão `{"status":"ok"}`; `*"ls -lh /data/backups"*` → duas linhas,
    `db-20261205-030000.dump` e `uploads-20261205-030000.tar.gz`; `*"/restore.sh"*` → com
    `STUB_RESTORE_FAIL` sai 1; `*"test -f /data/backups/uploads-"*` → sai 0 só com
    `STUB_HAS_UPLOADS`. Tudo o mais sai 0. Gravado em `dockerStub`; copiado para `bin/docker`
    quando `withDocker`.
  - `curl`: anota `curl $*`; `case "$*"`: `*get.docker.com*` → imprime o script
    `cp "$STUB_DOCKER_SRC" "$STUB_BIN/docker" && chmod 755 "$STUB_BIN/docker"` (nada com
    `STUB_GET_DOCKER_NOOP`) e sai 0; `*infra/install.sh*` → imprime `echo instalador-dublê` e sai 0;
    `*docker-compose.yml*` → com `STUB_DOWNLOAD_FAIL` sai 22; `*/api/v1/health*` → com
    `STUB_SITE_FAIL` sai 22. Depois, se houver `-o <arquivo>`: grava `services: {}\n` para
    `docker-compose.yml` e `#!/bin/sh\necho esteira-dublê\n` para `infra/esteira`. Sai 0.
  - `id` (só com `uid`): `-u` → imprime o uid; senão `exec /usr/bin/id "$@"`.

- [ ] **Step 1: Extrair o helper sem mudar comportamento**

Mover `makeSandbox`, `run` (→ `runScript('install.sh', ...)`), `readEnv` (→ `readEnvFile`) e
`dockerLog` (→ `readLog`) de `install-script.spec.ts` para `shell-stubs.ts`, com os dublês acima
(os casos novos ainda não são exercidos). Os 15 testes existentes passam a usar o helper.

Run: `pnpm --filter api test:unit install-script`
Expected: `Tests  15 passed (15)`

- [ ] **Step 2: Testes que falham (prune e logging)**

Em `install-script.spec.ts`:

```ts
it('depois de confirmar o site, apaga as imagens antigas só das nossas (prune com filtro)', () => {
  const sb = makeSandbox();
  expect(runScript('install.sh', sb, ['https://loja.exemplo.com']).status).toBe(0);
  const log = readLog(sb);
  expect(log).toMatch(
    /docker image prune -f --filter label=org\.opencontainers\.image\.source=https:\/\/github\.com\/Gabrielhyds\/impressao-3d/,
  );
  expect(log.indexOf('image prune')).toBeGreaterThan(log.indexOf('compose up'));
});

it('se o prune falhar, só avisa e termina com 0', () => {
  const sb = makeSandbox();
  const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], { STUB_PRUNE_FAIL: '1' });
  expect(res.status).toBe(0);
  expect(res.stderr).toContain('Aviso: não consegui apagar as imagens antigas');
  expect(res.stdout).toContain('Pronto.');
});
```

Em `infra-contract.spec.ts` (acrescentar `logging?: { driver?: string; options?: Record<string, string> }`
a `ComposeService`):

```ts
it('todos os serviços limitam os logs (json-file, 10m x 3)', () => {
  for (const [name, service] of Object.entries(compose.services)) {
    expect(service.logging, name).toEqual({
      driver: 'json-file',
      options: { 'max-size': '10m', 'max-file': '3' },
    });
  }
});
```

Run: `pnpm --filter api test:unit install-script infra-contract`
Expected: FAIL, 3 testes (`image prune` ausente no log; `Aviso` ausente; `logging` undefined).

- [ ] **Step 3: Implementar**

`infra/docker-compose.yml`: antes de `services:`, a âncora

```yaml
# Logs limitados: sem isto o json-file cresce sem fim e enche o disco da VPS em alguns meses.
x-logging: &logging
  driver: json-file
  options:
    max-size: 10m
    max-file: '3'
```

e `logging: *logging` em cada um dos sete serviços. `infra/install.sh`: função `prune_images()`
chamada depois de `check_site`:

```sh
docker image prune -f --filter "label=org.opencontainers.image.source=https://github.com/Gabrielhyds/impressao-3d" </dev/null >/dev/null ||
  echo "Aviso: não consegui apagar as imagens antigas (docker image prune). O sistema está no ar mesmo assim." >&2
```

Run: `docker compose -f infra/docker-compose.yml config -q && pnpm --filter api test:unit install-script infra-contract`
Expected: `Tests  18 passed (18)`

- [ ] **Step 4: Commit**

```bash
git add apps/api/test/shell-stubs.ts apps/api/test/install-script.spec.ts apps/api/test/infra-contract.spec.ts infra/docker-compose.yml infra/install.sh
git commit -m "feat(infra): limita os logs dos containers e apaga imagens antigas ao atualizar"
```

---

### Task 2: Docker pelo `install.sh`

**Files:**

- Modify: `infra/install.sh` (`check_docker`, comentário de cabeçalho)
- Test: `apps/api/test/install-script.spec.ts`

**Interfaces:** consome `makeSandbox({ withDocker, composeOk, uid })` da Tarefa 1.

- [ ] **Step 1: Testes que falham**

Trocar o teste existente `compose version falha → 'Instale o Docker primeiro'` por:

```ts
it('Docker antigo sem compose: explica o plugin e sai com 1', () => {
  const sb = makeSandbox({ composeOk: false });
  const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
  expect(res.status).toBe(1);
  expect(res.stderr).toContain('Este Docker é antigo, sem docker compose');
  expect(res.stderr).toContain('docker-compose-plugin');
  expect(readLog(sb)).not.toContain('get.docker.com');
});

it('sem Docker e como root: instala pelo get.docker.com e segue a instalação', () => {
  const sb = makeSandbox({ withDocker: false, uid: 0 });
  const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
  expect(res.status, res.stderr).toBe(0);
  expect(res.stdout).toContain('Instalando o Docker pelo instalador oficial');
  const log = readLog(sb);
  expect(log).toMatch(/curl -fsSL https:\/\/get\.docker\.com/);
  expect(log.indexOf('compose up')).toBeGreaterThan(log.indexOf('get.docker.com'));
  expect(res.stdout).toContain('Pronto.');
});

it('sem Docker e sem root: explica e sai com 1 sem instalar nada', () => {
  const sb = makeSandbox({ withDocker: false, uid: 1000 });
  const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
  expect(res.status).toBe(1);
  expect(res.stderr).toContain('só o root pode instalá-lo');
  expect(readLog(sb)).not.toContain('get.docker.com');
});

it('instalador do Docker roda mas o compose não aparece: sai com 1', () => {
  const sb = makeSandbox({ withDocker: false, uid: 0 });
  const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], { STUB_GET_DOCKER_NOOP: '1' });
  expect(res.status).toBe(1);
  expect(res.stderr).toContain('O Docker foi instalado, mas docker compose não respondeu');
});
```

Run: `pnpm --filter api test:unit install-script`
Expected: FAIL, 4 testes (mensagens antigas; sem Docker o script falha em `check_docker`).

- [ ] **Step 2: Implementar `check_docker` em `infra/install.sh`**

```sh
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
```

Atualizar o comentário de cabeçalho (o script instala o Docker se faltar).

Run: `pnpm --filter api test:unit install-script`
Expected: `Tests  21 passed (21)`

- [ ] **Step 3: Commit**

```bash
git add infra/install.sh apps/api/test/install-script.spec.ts
git commit -m "feat(install): instala o Docker quando falta"
```

---

### Task 3: Código de primeiro acesso — init, ambiente, API, shared, e2e e CI

**Files:**

- Modify: `apps/api/src/config/init-config.ts`, `apps/api/src/config/init-config.spec.ts`
- Modify: `apps/api/src/config/env.ts`, `apps/api/src/config/env.spec.ts`
- Modify: `packages/shared/src/auth/schemas.ts`, `packages/shared/src/auth/schemas.spec.ts`
- Create: `apps/api/src/setup/setup-code.ts`, `apps/api/src/setup/setup-code.spec.ts`
- Modify: `apps/api/src/setup/setup.controller.ts`, `apps/api/test/setup.e2e-spec.ts`
- Modify: `.env.test`, `.env.example`, `.github/workflows/ci.yml`

**Interfaces:**

- Produces:
  - `init-config.ts`: `CONFIG_FILES.setupCode = 'setup_code'`;
    `export const SETUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'`;
    `export function setupCode(random: (bytes: number) => Buffer): string` (10 bytes; cada byte
    `& 31` indexa o alfabeto; formato `XXXXX-XXXXX`).
  - `env.ts`: `SETUP_CODE: z.string().min(8).optional()` no schema; `loadEnv` lança
    `Configuração inválida:\n  - SETUP_CODE: obrigatório em produção; o serviço init o gera no volume esteira_config`
    quando `NODE_ENV === 'production'` e não há `SETUP_CODE`.
  - `@esteira/shared`: `SetupSchema = CreateUserSchema.omit({ role: true }).extend({ code: z.string().trim().optional() })`;
    `interface SetupStatus { needed: boolean; codeRequired: boolean }`.
  - `setup-code.ts`: `export const SETUP_CODE_MISMATCH = 'Código de primeiro acesso incorreto'`;
    `export function normalizeSetupCode(code: string): string`;
    `export function codeMatches(given: string | undefined, expected: string): boolean` (normaliza
    os dois; tamanhos diferentes → false; `timingSafeEqual`).
  - `GET /api/v1/setup` → `{ needed, codeRequired }`; `POST /api/v1/setup` → 401 com
    `SETUP_CODE_MISMATCH` antes de criar o usuário quando `env.SETUP_CODE` existe e não bate.
- Consumes: `ENV` de `apps/api/src/config/config.module.ts` (`@Inject(ENV) env: Env`).

- [ ] **Step 1: Testes do `init` que falham**

Em `init-config.spec.ts`:

```ts
it('o código de primeiro acesso vem do random, só com letras e dígitos inconfundíveis', () => {
  const random = (n: number) => Buffer.from(Array.from({ length: n }, (_, i) => i));
  expect(setupCode(random)).toBe('ABCDE-FGHJK');
  expect(setupCode(randomBytes)).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
});

it('gera SETUP_CODE no secrets.env e o arquivo setup_code (644, com quebra de linha)', () => {
  // no mesmo estilo do teste 'gera secrets.env, postgres_password e database_url que a API aceita'
  const secrets = parseEnv(readFileSync(join(dir, 'secrets.env'), 'utf8'));
  expect(secrets.SETUP_CODE).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
  expect(readFileSync(join(dir, 'setup_code'), 'utf8')).toBe(`${secrets.SETUP_CODE}\n`);
  expect(statSync(join(dir, 'setup_code')).mode & 0o777).toBe(0o644);
});

it('secrets.env antigo sem SETUP_CODE ganha a chave sem mudar o resto', () => {
  writeFileSync(join(dir, 'secrets.env'), 'SESSION_SECRET=s\nAPP_ENCRYPTION_KEY=k\nDATABASE_URL=postgresql://esteira:pw@postgres:5432/esteira\nREDIS_URL=redis://redis:6379/0\n');
  const result = ensureConfig(dir);
  expect(result.created).toBe(false);
  expect(result.written).toEqual(['secrets.env', 'postgres_password', 'database_url', 'setup_code']);
  const secrets = parseEnv(readFileSync(join(dir, 'secrets.env'), 'utf8'));
  expect(secrets).toMatchObject({ SESSION_SECRET: 's', APP_ENCRYPTION_KEY: 'k', DATABASE_URL: 'postgresql://esteira:pw@postgres:5432/esteira' });
  expect(secrets.SETUP_CODE).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
  expect(ensureConfig(dir).written).toEqual([]);
});
```

Run: `pnpm --filter api test:unit init-config`
Expected: FAIL, 3 testes (`setupCode` não exportado; `SETUP_CODE` undefined).

- [ ] **Step 2: Implementar em `init-config.ts`**

`setupCode(random)`; em `ensureConfig`: ao criar, `SETUP_CODE: setupCode(random)` nos `secrets`;
quando `secrets.env` existe sem `SETUP_CODE`, acrescentar a chave e regravar com `renderEnv`
(mesmo modo 600 e dono), `written.push(CONFIG_FILES.secrets)`; derivado
`[CONFIG_FILES.setupCode, secrets.SETUP_CODE]` (modo 644). O cabeçalho de `renderEnv` ganha a
frase `SETUP_CODE é o código da tela de primeiro acesso.`

Run: `pnpm --filter api test:unit init-config`
Expected: `Tests  7 passed (7)`

- [ ] **Step 3: Teste do ambiente que falha**

Em `env.spec.ts`:

```ts
it('em produção exige SETUP_CODE; fora dela é opcional', () => {
  expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(/SETUP_CODE.*obrigatório em produção/);
  expect(loadEnv({ ...base, NODE_ENV: 'production', SETUP_CODE: 'ABCDE-FGHJK' }).SETUP_CODE).toBe('ABCDE-FGHJK');
  expect(loadEnv(base).SETUP_CODE).toBeUndefined();
});
```

Run: `pnpm --filter api test:unit env.spec`
Expected: FAIL (`loadEnv` não lança).

- [ ] **Step 4: Implementar em `env.ts`** (schema + verificação em `loadEnv`); acrescentar `SETUP_CODE=`
  ao `.env.example` com o comentário `# Código da tela de primeiro acesso. Opcional em desenvolvimento
  (sem ele a tela não pede código); no Docker o serviço init o gera.` e `SETUP_CODE=ABCDE-FGHJK` ao
  `.env.test`.

Run: `pnpm --filter api test:unit env`
Expected: todos passam (`env.spec`, `env-example`).

- [ ] **Step 5: Teste do shared que falha**

Em `packages/shared/src/auth/schemas.spec.ts`:

```ts
it('SetupSchema aceita code opcional e o apara', () => {
  const base = { name: 'Dona', email: 'dona@exemplo.com', password: 'senha-forte-9' };
  expect(SetupSchema.parse(base).code).toBeUndefined();
  expect(SetupSchema.parse({ ...base, code: '  abcde-fghjk ' }).code).toBe('abcde-fghjk');
});
```

Run: `pnpm --filter @esteira/shared test`
Expected: FAIL (`code` descartado: `undefined` em vez de `'abcde-fghjk'`).

- [ ] **Step 6: Implementar no shared** (`SetupSchema`, `SetupStatus`) e `pnpm --filter @esteira/shared build`.

Run: `pnpm --filter @esteira/shared test`
Expected: `Tests  9 passed (9)`

- [ ] **Step 7: Teste de `codeMatches` que falha** (`setup-code.spec.ts`)

```ts
describe('codeMatches', () => {
  it('ignora caixa, traço e espaços', () => {
    expect(codeMatches('abcde fghjk', 'ABCDE-FGHJK')).toBe(true);
    expect(codeMatches(' abcdefghjk ', 'ABCDE-FGHJK')).toBe(true);
  });
  it('recusa ausente, vazio, diferente e de outro tamanho', () => {
    expect(codeMatches(undefined, 'ABCDE-FGHJK')).toBe(false);
    expect(codeMatches('', 'ABCDE-FGHJK')).toBe(false);
    expect(codeMatches('ABCDE-FGHJX', 'ABCDE-FGHJK')).toBe(false);
    expect(codeMatches('ABCDE-FGHJ', 'ABCDE-FGHJK')).toBe(false);
  });
});
```

Run: `pnpm --filter api test:unit setup-code`
Expected: FAIL (módulo inexistente).

- [ ] **Step 8: Implementar `setup-code.ts`**

Run: `pnpm --filter api test:unit setup-code`
Expected: `Tests  2 passed (2)`

- [ ] **Step 9: Testes e2e que falham** (`setup.e2e-spec.ts`)

`dona` ganha `code: 'abcde fghjk'`; os `expect(200, { needed: ... })` passam a
`{ needed: ..., codeRequired: true }`. Novos:

```ts
it('sem o código: 401 e nenhum usuário criado', async () => {
  const { code: _omitted, ...semCodigo } = dona;
  const res = await t.agent.post('/api/v1/setup').send(semCodigo).expect(401);
  expect(res.body.message).toBe('Código de primeiro acesso incorreto');
  expect(await t.prisma.user.count()).toBe(0);
});

it('código errado: 401', async () => {
  await t.agent.post('/api/v1/setup').send({ ...dona, code: 'ABCDE-FGHJX' }).expect(401);
  expect(await t.prisma.user.count()).toBe(0);
});

it('sem SETUP_CODE no ambiente (desenvolvimento): GET diz que não exige e POST cria sem código', async () => {
  const open = await createTestApp({ env: { SETUP_CODE: undefined } });
  try {
    await open.agent.get('/api/v1/setup').expect(200, { needed: true, codeRequired: false });
    const { code: _omitted, ...semCodigo } = dona;
    await open.agent.post('/api/v1/setup').send(semCodigo).expect(201);
  } finally {
    await open.close();
  }
});
```

Se `createTestApp` não souber remover uma variável com `undefined`, ajustar `test-app.ts` para
que `undefined` apague a chave do ambiente do módulo de teste (um ajuste pequeno no `env` override).

Run: `set -a; source .env.test; set +a; pnpm --filter api test:e2e setup`
Expected: FAIL (GET sem `codeRequired`; POSTs sem código criam 201).

- [ ] **Step 10: Implementar o controller** (`@Inject(ENV)`, `codeRequired`, 401 antes de criar).

Run: `set -a; source .env.test; set +a; pnpm --filter api test:e2e setup`
Expected: `Tests  9 passed (9)`

- [ ] **Step 11: CI** (`.github/workflows/ci.yml`, passo "Fumaça pelo Caddy"): `GET setup` espera
  `{"needed":true,"codeRequired":true}`; POST sem código → `401`; `code=$(docker compose -f
  infra/docker-compose.yml exec -T api cat /run/esteira/setup_code)`; POST com `"code":"'"$code"'"` →
  `201`; depois `GET` → `{"needed":false,"codeRequired":true}`. Validar com
  `python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"`.

- [ ] **Step 12: Suíte inteira e commit**

Run: `set -a; source .env.test; set +a; pnpm lint && pnpm typecheck && pnpm test`
Expected: tudo verde.

```bash
git add -A apps/api/src/config apps/api/src/setup apps/api/test packages/shared/src .env.test .env.example .github/workflows/ci.yml
git commit -m "feat(setup): código de primeiro acesso gerado pelo init e exigido pela API"
```

---

### Task 4: Painel — campo do código

**Files:**

- Modify: `apps/web/app/components/auth/SetupForm.vue`, `apps/web/app/components/auth/SetupForm.spec.ts`
- Modify: `apps/web/app/composables/useAuth.ts`, `apps/web/app/pages/app/primeiro-acesso.vue`

**Interfaces:**

- Consumes: `SetupSchema` com `code`, `SetupStatus.codeRequired` (Tarefa 3).
- Produces: prop `codeRequired?: boolean` em `AuthSetupForm`; `useAuth()` devolve também
  `setupCodeRequired: Ref<boolean>` (preenchido por `checkSetup`); mensagem 401 em `setup()`:
  `Código de primeiro acesso incorreto. Ele aparece no final do comando de instalação e em esteira status.`

- [ ] **Step 1: Testes que falham** (`SetupForm.spec.ts`)

```ts
it('com codeRequired mostra o campo do código e o envia', async () => {
  const wrapper = await mountSuspended(SetupForm, { props: { codeRequired: true } });
  await wrapper.find('input[name="name"]').setValue('Dona');
  await wrapper.find('input[name="email"]').setValue('dona@exemplo.com');
  await wrapper.find('input[name="password"]').setValue('senha-forte-9');
  await wrapper.find('input[name="code"]').setValue('abcde-fghjk');
  await wrapper.find('form').trigger('submit');
  await flushPromises();
  expect(wrapper.emitted('submit')?.[0]?.[0]).toMatchObject({ code: 'abcde-fghjk' });
});

it('sem codeRequired não mostra o campo do código', async () => {
  const wrapper = await mountSuspended(SetupForm, { props: { codeRequired: false } });
  expect(wrapper.find('input[name="code"]').exists()).toBe(false);
});
```

(Seguir o estilo de montagem e `flushPromises` já usados no arquivo.)

Run: `pnpm --filter web exec vitest run SetupForm`
Expected: FAIL (campo inexistente).

- [ ] **Step 2: Implementar**

`SetupForm.vue`: prop `codeRequired`, `state.code = ''`, campo `v-if="codeRequired"`:
`UFormField label="Código de primeiro acesso" name="code" description="Aparece no final do comando de instalação e em esteira status"`
com `UInput v-model="state.code" name="code" autocomplete="one-time-code" class="w-full"`.
`useAuth.ts`: `setupCodeRequired = useState<boolean>('auth:setupCodeRequired', () => false)`;
`checkSetup` guarda `codeRequired`; `setup()` acrescenta `401` às mensagens próprias.
`primeiro-acesso.vue`: `:code-required="auth.setupCodeRequired.value"`; o texto da página passa a
`Crie a conta de administrador com o código mostrado no final da instalação. Esta tela só aparece enquanto o sistema não tem nenhum usuário.`

Run: `pnpm --filter web exec vitest run && pnpm --filter web typecheck`
Expected: `Tests  37 passed (37)`; typecheck limpo.

- [ ] **Step 3: Commit**

```bash
git add apps/web/app
git commit -m "feat(web): campo do código de primeiro acesso"
```

---

### Task 5: `install.sh` imprime o código

**Files:**

- Modify: `infra/install.sh`
- Test: `apps/api/test/install-script.spec.ts`

**Interfaces:**

- Produces (em `install.sh`): `api_get <rota>` — `docker compose exec -T api node -e "fetch('http://localhost:3000/api/v1/<rota>').then(async (r) => { process.stdout.write(await r.text()); process.exit(r.ok ? 0 : 1); }).catch(() => process.exit(1))" </dev/null`;
  `setup_hint <public_url>` — imprime `Abra <url>/app e use o código de primeiro acesso: <código>`
  quando `api_get setup` contém `"needed":true` (código de `docker compose exec -T api cat /run/esteira/setup_code`);
  nada quando `"needed":false`; `Para ver o código de primeiro acesso: esteira status` quando a
  consulta falha.

- [ ] **Step 1: Testes que falham**

```ts
it('primeira instalação imprime o código de primeiro acesso lido do container', () => {
  const sb = makeSandbox();
  const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
  expect(res.status, res.stderr).toBe(0);
  expect(res.stdout).toContain('Pronto. Abra https://loja.exemplo.com/app e use o código de primeiro acesso: ABCDE-FGHJK');
  expect(readLog(sb)).toMatch(/docker compose exec -T api node -e .*\/api\/v1\/setup/);
});

it('atualização com o primeiro acesso já feito não mostra código', () => {
  const sb = makeSandbox();
  runScript('install.sh', sb, ['https://loja.exemplo.com']);
  const res = runScript('install.sh', sb, [], { STUB_SETUP_DONE: '1' });
  expect(res.stdout).toContain('Atualizado.');
  expect(res.stdout).not.toContain('código');
});

it('atualização com o primeiro acesso pendente lembra o código', () => {
  const sb = makeSandbox();
  runScript('install.sh', sb, ['https://loja.exemplo.com']);
  const res = runScript('install.sh', sb);
  expect(res.stdout).toContain('Atualizado.');
  expect(res.stdout).toContain('código de primeiro acesso: ABCDE-FGHJK');
});

it('se a consulta ao primeiro acesso falhar, aponta para esteira status', () => {
  const sb = makeSandbox();
  const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], { STUB_API_DOWN: '1' });
  expect(res.status).toBe(0);
  expect(res.stdout).toContain('Para ver o código de primeiro acesso: esteira status');
});
```

Nota: `STUB_API_DOWN` só afeta as consultas por dentro do container; o `wait_for_api` usa
`docker inspect`, que continua `healthy`, e o `check_site` usa o dublê de `curl`.

Run: `pnpm --filter api test:unit install-script`
Expected: FAIL, 4 testes.

- [ ] **Step 2: Implementar** (`api_get`, `setup_hint`; mensagens finais: primeira instalação
  `Pronto. ` + dica; atualização `Atualizado. O sistema está em <url>.` + dica quando pendente).

Run: `pnpm --filter api test:unit install-script`
Expected: `Tests  25 passed (25)`

- [ ] **Step 3: Commit**

```bash
git add infra/install.sh apps/api/test/install-script.spec.ts
git commit -m "feat(install): mostra o código de primeiro acesso"
```

---

### Task 6: Comando `esteira`

**Files:**

- Create: `infra/esteira` (bash, modo 755), `apps/api/test/esteira-cli.spec.ts`
- Modify: `infra/install.sh` (baixa e instala o comando), `apps/api/test/install-script.spec.ts`

**Interfaces:**

- Produces (`infra/esteira`): subcomandos `status`, `logs [serviço]`, `backup`,
  `restaurar [arquivo] [--sim]`, `atualizar`, `senha <e-mail> [senha]`, `ajuda`. Uso (sem argumentos
  ou `ajuda`: saída 0; desconhecido: uso em stderr e saída 2):

```
Uso: esteira <comando>

  status                  serviços, saúde da API e primeiro acesso pendente
  logs [serviço]          acompanha os logs (api, web, caddy, postgres, redis, backup)
  backup                  faz um backup agora e lista os arquivos
  restaurar [arquivo]     restaura o banco e os uploads de um backup; sem arquivo, lista os dumps
  atualizar               atualiza o sistema para a última versão publicada
  senha <e-mail> [senha]  troca a senha de um usuário (sem a senha, pergunta sem mostrar)
  ajuda                   mostra esta lista
```

  Localiza a instalação: primeiro de `$ESTEIRA_DIR`, `/opt/esteira`, `$HOME/esteira` com
  `docker-compose.yml`; senão `O Esteira 3D não está instalado nesta máquina. Instale com: curl -fsSL
  <SOURCE>/infra/install.sh | bash -s -- https://seu-dominio.com.br` e saída 1. Faz `cd` nele e roda
  `docker compose` sem `-f`. `SOURCE="${ESTEIRA_SOURCE:-https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main}"`.
  `status`: `docker compose ps -a`; `api_get health` (mesma função da Tarefa 5, copiada) ou
  `A API não respondeu`; Caddy pela porta 80 com `Host` (`curl -fsS -o /dev/null -H "Host: <host>"
  http://127.0.0.1/api/v1/health` → `Caddy: respondendo na porta 80` / `Caddy: não respondeu na
  porta 80`); se `api_get setup` tem `"needed":true`: `Primeiro acesso pendente: abra <url>/app com
  o código <código>`.
  `restaurar`: nome = `basename` do argumento; se não casa com `^db-[0-9]{8}-[0-9]{6}\.dump$` →
  `Informe um dump do backup, por exemplo db-20261205-030000.dump` e saída 1; sem `--sim`, `read -r -p
  "Isso substitui o banco atual pelo dump <nome> e repõe os uploads do mesmo backup por cima dos
  atuais. Continuar? [s/N] "`; resposta diferente de `s`/`S` (ou `read` falhando) → `Cancelado.` e
  saída 1. Depois: `stop api` → `exec -T backup /restore.sh /data/backups/<nome>` → `up -d api` →
  se `exec -T backup test -f /data/backups/uploads-<carimbo>.tar.gz` → `exec -T api tar -xzf
  /data/backups/uploads-<carimbo>.tar.gz -C /data/uploads`. Falha no `restore.sh`: ainda assim
  `up -d api`, depois `A restauração falhou (veja acima). A API foi religada.` e saída 1.
  `senha`: sem senha, `read -rs -p "Nova senha: "` e `read -rs -p "Repita: "`; diferentes →
  `As senhas não batem.` saída 1. Chama `exec -T api node dist/cli/users.js users reset-password
  --email "$email" --password "$password"`.
  `atualizar`: `export ESTEIRA_DIR="$dir"`; `curl -fsSL "$SOURCE/infra/install.sh" | bash`.
- Produces (`install.sh`): `install_cli()` depois de baixar o compose: baixa `$SOURCE/infra/esteira`
  para `${ESTEIRA_BIN_DIR:-/usr/local/bin}/esteira` via `.tmp` + `chmod 755` + `mv`; se o diretório
  não puder ser criado/escrito, grava em `$ESTEIRA_DIR/esteira` e, no final, imprime `O comando
  esteira ficou em <caminho> (sem permissão em <bin dir>).` Mensagem final ganha a linha
  `Para operar: esteira status | logs | backup | restaurar | atualizar | senha`.
- Consumes: dublês da Tarefa 1 (`runScript('esteira', ...)`).

- [ ] **Step 1: Testes do comando que falham** (`esteira-cli.spec.ts`)

Preparação comum: `makeSandbox()`, `mkdirSync(sb.esteiraDir)`, gravar `docker-compose.yml`
(`services: {}`) e `.env` (`PUBLIC_URL=https://loja.exemplo.com\n`) nele.

```ts
it('sem instalação: explica e sai com 1', ...)           // ESTEIRA_DIR sem compose → stderr 'não está instalado', status 1
it('sem argumentos ou ajuda: mostra o uso e sai com 0', ...) // stdout contém 'esteira <comando>' e 'restaurar'
it('comando desconhecido: uso em stderr e saída 2', ...)
it('status: lista os serviços, consulta saúde e primeiro acesso por dentro do container e o Caddy pela porta 80', ...)
  // log: 'docker compose ps -a'; /exec -T api node -e .*\/api\/v1\/health/; /curl .*Host: loja\.exemplo\.com.*127\.0\.0\.1/;
  // stdout: 'Caddy: respondendo na porta 80' e 'Primeiro acesso pendente: abra https://loja.exemplo.com/app com o código ABCDE-FGHJK'
it('status com primeiro acesso feito não fala em código', ...)   // STUB_SETUP_DONE
it('status com a API fora do ar diz isso em vez de travar', ...) // STUB_API_DOWN → stdout 'A API não respondeu', status 0
it('logs api: segue os logs do serviço; logs sem serviço: todos', ...) // 'docker compose logs -f --tail=200 api' e linha sem serviço
it('backup: roda o backup.sh e lista os arquivos', ...)  // ordem: '/backup.sh' antes de 'ls -lh /data/backups'
it('restaurar sem arquivo: lista os dumps e não mexe em nada', ...) // stdout contém 'db-20261205-030000.dump'; log sem 'stop api'
it('restaurar com nome que não é db-*.dump: recusa antes de parar a API', ...) // 'uploads-20261205-030000.tar.gz' e '../x.dump' → status 1, log sem 'stop api'
it('restaurar sem --sim e sem resposta: cancela com 1', ...)  // input: '' → stdout 'Cancelado', log sem 'restore.sh'
it('restaurar --sim: para a API, restaura o banco, religa a API e repõe os uploads do mesmo carimbo', ...)
  // STUB_HAS_UPLOADS → ordem no log: 'compose stop api' < '/restore.sh /data/backups/db-20261205-030000.dump' < 'compose up -d api' < 'exec -T api tar -xzf /data/backups/uploads-20261205-030000.tar.gz -C /data/uploads'
it('restaurar --sim sem tar de uploads: só o banco', ...)     // log sem 'tar -xzf'
it('restaurar com falha no restore: religa a API e sai com 1', ...) // STUB_RESTORE_FAIL → 'up -d api' presente, stderr 'A restauração falhou', status 1
it('senha com e-mail e senha: chama a CLI da API com a senha inteira', ...) // senha 'com espaço $x' → log contém "--password com espaço $x"
it('senha sem e-mail: uso e saída 2', ...)
it('atualizar: baixa e roda o install.sh com o diretório da instalação', ...) // log 'curl -fsSL .../infra/install.sh'; stdout 'instalador-dublê'
```

(A entrada padrão dos scripts nos testes é vazia por padrão, então o `read` do `restaurar` falha
como numa execução por script; o parâmetro `input` de `runScript` serve para responder `s`.)

Run: `pnpm --filter api test:unit esteira-cli`
Expected: FAIL (script inexistente).

- [ ] **Step 2: Escrever `infra/esteira`** e `chmod 755`.

Run: `bash -n infra/esteira && pnpm --filter api test:unit esteira-cli`
Expected: todos os testes do arquivo passam.

- [ ] **Step 3: Testes do `install.sh` que falham**

```ts
it('instala o comando esteira em ESTEIRA_BIN_DIR, executável, e diz como operar', () => {
  const sb = makeSandbox();
  const res = runScript('install.sh', sb, ['https://loja.exemplo.com']);
  const cli = join(sb.binDir, 'esteira');
  expect(readFileSync(cli, 'utf8')).toContain('esteira-dublê');
  expect(statSync(cli).mode & 0o111).not.toBe(0);
  expect(res.stdout).toContain('esteira status');
});

it('sem poder escrever no diretório de comandos, deixa o esteira ao lado do compose e avisa', () => {
  const sb = makeSandbox();
  const res = runScript('install.sh', sb, ['https://loja.exemplo.com'], { ESTEIRA_BIN_DIR: '/dev/null/bin' });
  expect(res.status, res.stderr).toBe(0);
  expect(existsSync(join(sb.esteiraDir, 'esteira'))).toBe(true);
  expect(res.stdout).toContain(`O comando esteira ficou em ${join(sb.esteiraDir, 'esteira')}`);
});
```

Run: `pnpm --filter api test:unit install-script`
Expected: FAIL, 2 testes.

- [ ] **Step 4: Implementar `install_cli` em `install.sh`** (e a linha "Para operar").

Run: `pnpm --filter api test:unit install-script esteira-cli`
Expected: todos passam.

- [ ] **Step 5: Commit**

```bash
git add infra/esteira infra/install.sh apps/api/test/esteira-cli.spec.ts apps/api/test/install-script.spec.ts apps/api/test/shell-stubs.ts
git commit -m "feat(infra): comando esteira na VPS"
```

---

### Task 7: Documentação

**Files:**

- Modify: `docs/instalacao-vps.md`, `docs/operacao.md`, `README.md`
- Test: `apps/api/test/docs-cli.spec.ts` (já existe; continua valendo)

- [ ] **Step 1: `docs/instalacao-vps.md`**

Seção 2 vira "Docker (opcional)": o comando instala o Docker se faltar; a instalação manual fica
como alternativa. Seção 4: o endereço continua igual; a lista "O que o comando faz" ganha: instala
o Docker se faltar; instala o comando `esteira`; apaga imagens antigas; imprime o código de primeiro
acesso. Saída final de exemplo:

```
Pronto. Abra https://meusite.com.br/app e use o código de primeiro acesso: ABCDE-FGHJK
Para operar: esteira status | logs | backup | restaurar | atualizar | senha
```

Seção 5: o código (onde aparece, `esteira status` o mostra enquanto pendente, `ADMIN_*` continua
sem código). Seção 7: `esteira atualizar` como forma principal. Seção 8: `/usr/local/bin/esteira`.
Seção 9: `Código de primeiro acesso incorreto` → `esteira status`.

- [ ] **Step 2: `docs/operacao.md`** reescrito em torno de `esteira`: Subir e atualizar (`esteira
  atualizar`, `esteira status`, `esteira logs`), Administrador inicial (código; `esteira senha`;
  `create-admin` continua pelo `docker compose exec api node dist/cli/users.js ...`), Onde ficam os
  segredos (`setup_code` entra na lista), Backup (`esteira backup`), rclone (como está), Restaurar
  (`esteira restaurar`, o que faz com os uploads), teste de restauração (como está), Disco (logs
  limitados, prune), Problemas comuns. Uma nota "Por baixo" com os equivalentes em `docker compose`.

- [ ] **Step 3: `README.md`** "Rodar com Docker": cita o código e o comando `esteira`.

- [ ] **Step 4: Verificar e commitar**

Run: `pnpm exec prettier --write docs README.md && pnpm format:check && pnpm --filter api test:unit docs-cli`
Expected: tudo verde.

```bash
git add docs/instalacao-vps.md docs/operacao.md README.md
git commit -m "docs: operação com o comando esteira, código de primeiro acesso e Docker pelo script"
```

---

### Verificação final (antes da revisão)

Run: `set -a; source .env.test; set +a; pnpm lint && pnpm format:check && pnpm typecheck && pnpm test && docker compose -f infra/docker-compose.yml config -q && bash -n infra/install.sh && bash -n infra/esteira`
Expected: tudo verde.
