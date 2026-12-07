import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

// Contratos entre as peças que só rodam na VPS (Caddy, Compose, entrypoint): nenhum teste de
// aplicação as exercita, então o que estes testes fixam é o que a instalação depende.
const read = (path: string): string =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

interface ComposeService {
  logging?: { driver?: string; options?: Record<string, string> };
  image?: string;
  build?: unknown;
  user?: string;
  command?: unknown;
  env_file?: unknown;
  environment?: Record<string, string>;
  volumes?: unknown[];
  depends_on?: Record<string, { condition?: string }>;
}
interface Compose {
  name?: string;
  services: Record<string, ComposeService>;
}

describe('infra: contratos de produção', () => {
  it('o Caddy escuta no PUBLIC_URL (padrão http://localhost) e só manda /api/v1 para a API', () => {
    const caddyfile = read('infra/caddy/Caddyfile');
    expect(caddyfile).toMatch(/^\{\$PUBLIC_URL:http:\/\/localhost\} \{/m);
    expect(caddyfile).not.toMatch(/^\s*email /m);
    // Só /api/v1: /api/_nuxt_icon e outras rotas /api do Nuxt ficam com o web.
    expect(caddyfile).toMatch(/handle \/api\/v1\/\* \{\s*reverse_proxy api:3000/);
    expect(caddyfile).not.toMatch(/handle \/api\/\*/);
  });

  it('a imagem do Caddy embute o Caddyfile', () => {
    expect(read('infra/caddy/Dockerfile')).toMatch(/^COPY Caddyfile \/etc\/caddy\/Caddyfile$/m);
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

  describe('docker-compose.yml de produção', () => {
    const compose = parse(read('infra/docker-compose.yml')) as Compose;
    const build = parse(read('infra/docker-compose.build.yml')) as Compose;
    const service = (name: string): ComposeService => {
      const found = compose.services[name];
      if (!found) throw new Error(`o serviço ${name} não existe no compose`);
      return found;
    };
    const ours = Object.entries(compose.services).filter(([, s]) =>
      s.image?.startsWith('ghcr.io/gabrielhyds/esteira-'),
    );

    it('só usa imagens prontas: nenhum build, e as nossas vêm do GHCR com ESTEIRA_TAG', () => {
      for (const [name, s] of Object.entries(compose.services)) {
        expect(s.build, name).toBeUndefined();
        expect(s.image, name).toBeDefined();
      }
      expect(ours.map(([name]) => name).sort()).toEqual(['api', 'backup', 'caddy', 'init', 'web']);
      for (const [name, s] of ours) expect(s.image, name).toMatch(/:\$\{ESTEIRA_TAG:-latest\}$/);
    });

    it('todos os serviços limitam os logs (json-file, 10m x 3)', () => {
      for (const [name, service] of Object.entries(compose.services)) {
        expect(service.logging, name).toEqual({
          driver: 'json-file',
          options: { 'max-size': '10m', 'max-file': '3' },
        });
      }
    });

    it('o projeto se chama esteira em qualquer diretório (volumes esteira_*)', () => {
      expect(compose.name).toBe('esteira');
    });

    it('o override de build cobre cada imagem nossa', () => {
      for (const [name] of ours) expect(build.services[name]?.build, name).toBeDefined();
    });

    it('o init gera a configuração como root antes de api, postgres e backup', () => {
      expect(service('init').user).toBe('root');
      expect(JSON.stringify(service('init').command)).toContain('dist/cli/init-config.js');
      for (const name of ['api', 'postgres', 'backup']) {
        expect(service(name).depends_on?.init?.condition, name).toBe(
          'service_completed_successfully',
        );
      }
    });

    it('cada serviço recebe só o que usa; segredos vêm do volume, não do ambiente', () => {
      const env = (name: string): string[] => Object.keys(service(name).environment ?? {}).sort();
      // ADMIN_*: alternativa à tela de primeiro acesso, repassada do .env ao lado do compose.
      expect(env('api')).toEqual([
        'ADMIN_EMAIL',
        'ADMIN_NAME',
        'ADMIN_PASSWORD',
        'ENV_FILE',
        'NODE_ENV',
        'PORT',
        'PUBLIC_URL',
      ]);
      expect(env('web')).toEqual(['HOST', 'NODE_ENV', 'NUXT_PUBLIC_BUSINESS_NAME', 'PORT']);
      expect(env('backup')).toEqual([
        'BACKUP_RETENTION_DAYS',
        'DATABASE_URL_FILE',
        'RCLONE_REMOTE',
        'TZ',
      ]);
      expect(env('caddy')).toEqual(['PUBLIC_URL']);
      expect(env('postgres')).toEqual(['POSTGRES_DB', 'POSTGRES_PASSWORD_FILE', 'POSTGRES_USER']);
      for (const [name, s] of Object.entries(compose.services)) {
        expect(s.env_file, name).toBeUndefined();
      }
    });

    it('o Caddyfile vai embutido na imagem, não montado do host', () => {
      expect(JSON.stringify(service('caddy').volumes ?? [])).not.toContain('Caddyfile');
    });
  });
});
