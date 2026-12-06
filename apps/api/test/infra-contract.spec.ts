import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

// Contratos entre as peças que só rodam na VPS (Caddy, Compose, entrypoint): nenhum teste de
// aplicação as exercita, então o que estes testes fixam é o que o deploy depende.
const read = (path: string): string =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

interface ComposeService {
  env_file?: unknown;
  environment?: Record<string, string>;
}

describe('infra: contratos de produção', () => {
  it('o Caddy só encaminha /api/v1 para a API (/api/_nuxt_icon é do próprio Nuxt)', () => {
    const caddyfile = read('infra/Caddyfile');
    expect(caddyfile).toMatch(/handle \/api\/v1\/\* \{\s*reverse_proxy api:3000/);
    expect(caddyfile).not.toMatch(/handle \/api\/\*/);
  });

  it('o entrypoint da API não depende de pnpm nem de corepack em tempo de execução', () => {
    const commands = read('apps/api/docker-entrypoint.sh')
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('#'))
      .join('\n');
    expect(commands).not.toMatch(/\b(pnpm|corepack)\b/);
    expect(commands).toMatch(
      /node \$\{ENV_FILE:\+--env-file-if-exists="\$ENV_FILE"\} node_modules\/prisma\/build\/index\.js migrate deploy/,
    );
  });

  describe('docker-compose.yml', () => {
    const compose = parse(read('infra/docker-compose.yml')) as {
      services: { web: ComposeService; backup: ComposeService };
    };

    it('o web recebe só as variáveis que usa, nunca o .env inteiro', () => {
      expect(compose.services.web.env_file).toBeUndefined();
      expect(Object.keys(compose.services.web.environment ?? {}).sort()).toEqual([
        'HOST',
        'NODE_ENV',
        'NUXT_PUBLIC_BUSINESS_NAME',
        'PORT',
      ]);
    });

    it('o backup recebe só as variáveis que usa, nunca o .env inteiro', () => {
      expect(compose.services.backup.env_file).toBeUndefined();
      expect(Object.keys(compose.services.backup.environment ?? {}).sort()).toEqual([
        'BACKUP_RETENTION_DAYS',
        'DATABASE_URL',
        'RCLONE_REMOTE',
        'TZ',
      ]);
    });
  });
});
