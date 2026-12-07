import { envSchema, loadEnv } from './env.js';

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
    expect(envSchema.safeParse({ ...base, APP_ENCRYPTION_KEY: 'z'.repeat(64) }).success).toBe(
      false,
    );
    expect(envSchema.safeParse({ ...base, APP_ENCRYPTION_KEY: 'a'.repeat(63) }).success).toBe(
      false,
    );
  });
  it('rejeita PUBLIC_URL que não seja URL', () => {
    expect(envSchema.safeParse({ ...base, PUBLIC_URL: 'meusite' }).success).toBe(false);
  });
  it('rejeita DATABASE_URL e REDIS_URL com esquema errado', () => {
    expect(envSchema.safeParse({ ...base, DATABASE_URL: 'mysql://x' }).success).toBe(false);
    expect(envSchema.safeParse({ ...base, REDIS_URL: 'http://x' }).success).toBe(false);
  });
  it('converte PORT de texto para número', () => {
    expect(envSchema.parse({ ...base, PORT: '3001' }).PORT).toBe(3001);
  });
});

describe('loadEnv', () => {
  it('lança erro legível nomeando a variável inválida', () => {
    expect(() => loadEnv({ ...base, SESSION_SECRET: 'curto' })).toThrow(
      /Configuração inválida:[\s\S]*SESSION_SECRET/,
    );
  });
  it('em produção exige SETUP_CODE; fora dela é opcional', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(
      /SETUP_CODE.*obrigatório em produção/,
    );
    expect(loadEnv({ ...base, NODE_ENV: 'production', SETUP_CODE: 'ABCDE-FGHJK' }).SETUP_CODE).toBe(
      'ABCDE-FGHJK',
    );
    expect(loadEnv(base).SETUP_CODE).toBeUndefined();
  });
  it('trata variável definida como texto vazio como ausente', () => {
    const env = loadEnv({ ...base, PORT: '', ADMIN_EMAIL: '' });
    expect(env.PORT).toBe(3000);
    expect(env.ADMIN_EMAIL).toBeUndefined();
  });
});
