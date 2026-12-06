import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// O install.sh roda numa VPS que só tem Docker. Aqui o docker e o curl são dublês que anotam o que
// o script pediu, para provar o fluxo (baixar, gravar o .env, pull, up, esperar a API) sem daemon.
const SCRIPT = fileURLToPath(new URL('../../../infra/install.sh', import.meta.url));

interface Sandbox {
  dir: string;
  bin: string;
  log: string;
  esteiraDir: string;
}

function makeSandbox({ composeOk = true } = {}): Sandbox {
  const dir = mkdtempSync(join(tmpdir(), 'esteira-install-'));
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  const log = join(dir, 'docker.log');
  writeFileSync(
    join(bin, 'docker'),
    `#!/bin/sh
echo "$*" >> "$STUB_LOG"
case "$1 $2" in
  "compose version") exit ${composeOk ? 0 : 1} ;;
  "compose ps") echo abc ;;
  "inspect "*) echo healthy ;;
esac
exit 0
`,
    { mode: 0o755 },
  );
  writeFileSync(
    join(bin, 'curl'),
    `#!/bin/sh
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ]; then out="$2"; shift; fi
  shift
done
[ -n "$out" ] && printf 'services: {}\\n' > "$out"
exit 0
`,
    { mode: 0o755 },
  );
  return { dir, bin, log, esteiraDir: join(dir, 'esteira') };
}

function run(sb: Sandbox, args: string[] = [], extraEnv: Record<string, string> = {}) {
  return spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    env: {
      PATH: `${sb.bin}:/usr/bin:/bin`,
      HOME: sb.dir,
      ESTEIRA_DIR: sb.esteiraDir,
      STUB_LOG: sb.log,
      ...extraEnv,
    },
  });
}

const readEnv = (sb: Sandbox): string => readFileSync(join(sb.esteiraDir, '.env'), 'utf8');
const dockerLog = (sb: Sandbox): string => readFileSync(sb.log, 'utf8');

describe('install.sh', () => {
  it('primeira instalação: baixa o compose, grava PUBLIC_URL e sobe tudo', () => {
    const sb = makeSandbox();
    const res = run(sb, ['https://loja.exemplo.com']);
    expect(res.status, res.stderr).toBe(0);
    expect(readFileSync(join(sb.esteiraDir, 'docker-compose.yml'), 'utf8')).toBe('services: {}\n');
    expect(readEnv(sb)).toBe('PUBLIC_URL=https://loja.exemplo.com\n');
    expect(dockerLog(sb)).toContain('compose pull');
    expect(dockerLog(sb)).toContain('compose up -d --remove-orphans');
    expect(dockerLog(sb)).toMatch(/inspect .*abc/);
    expect(res.stdout).toContain('Pronto. Abra https://loja.exemplo.com/app');
  });

  it('rodar de novo sem argumento mantém o .env e só atualiza', () => {
    const sb = makeSandbox();
    mkdirSync(sb.esteiraDir);
    const before = 'PUBLIC_URL=https://loja.exemplo.com\nTZ=America/Recife\n';
    writeFileSync(join(sb.esteiraDir, '.env'), before);
    const res = run(sb);
    expect(res.status, res.stderr).toBe(0);
    expect(readEnv(sb)).toBe(before);
    expect(dockerLog(sb)).toContain('compose up -d --remove-orphans');
    expect(res.stdout).toContain('Atualizado. O sistema está em https://loja.exemplo.com.');
  });

  it('rodar de novo com outro endereço troca só a linha PUBLIC_URL', () => {
    const sb = makeSandbox();
    mkdirSync(sb.esteiraDir);
    writeFileSync(join(sb.esteiraDir, '.env'), 'TZ=America/Recife\nPUBLIC_URL=http://localhost\n');
    const res = run(sb, ['https://loja.exemplo.com/']);
    expect(res.status, res.stderr).toBe(0);
    expect(readEnv(sb)).toBe('TZ=America/Recife\nPUBLIC_URL=https://loja.exemplo.com\n');
  });

  it('sem argumento e sem .env usa http://localhost', () => {
    const sb = makeSandbox();
    const res = run(sb);
    expect(res.status, res.stderr).toBe(0);
    expect(readEnv(sb)).toBe('PUBLIC_URL=http://localhost\n');
    expect(res.stdout).toContain('Pronto. Abra http://localhost/app');
  });

  it('ESTEIRA_TAG definida vai para o .env', () => {
    const sb = makeSandbox();
    const res = run(sb, ['https://loja.exemplo.com'], { ESTEIRA_TAG: 'sha-abc1234' });
    expect(res.status, res.stderr).toBe(0);
    expect(readEnv(sb)).toBe('PUBLIC_URL=https://loja.exemplo.com\nESTEIRA_TAG=sha-abc1234\n');
  });

  it('argumento inválido sai com 1 e mostra o uso', () => {
    const sb = makeSandbox();
    const res = run(sb, ['loja.exemplo.com']);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Uso: install.sh https://seu-dominio.com.br');
    expect(existsSync(sb.esteiraDir)).toBe(false);
  });

  it('sem docker compose sai com 1 e explica como instalar', () => {
    const sb = makeSandbox({ composeOk: false });
    const res = run(sb, ['https://loja.exemplo.com']);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain(
      'Instale o Docker primeiro: curl -fsSL https://get.docker.com | sh',
    );
    expect(existsSync(sb.esteiraDir)).toBe(false);
  });
});
