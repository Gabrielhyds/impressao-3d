import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { loadEnv } from './env.js';
import { CONFIG_FILES, ensureConfig, setupCode } from './init-config.js';

const HEX_64 = /^[0-9a-f]{64}$/;
const SETUP_CODE = /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/;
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

  it('o código de primeiro acesso vem do random, só com letras e dígitos inconfundíveis', () => {
    const sequential = (n: number) => Buffer.from(Array.from({ length: n }, (_, i) => i));
    expect(setupCode(sequential)).toBe('ABCDE-FGHJK');
    expect(setupCode(randomBytes)).toMatch(SETUP_CODE);
  });

  it('gera SETUP_CODE no secrets.env e o arquivo setup_code (644, com quebra de linha)', () => {
    ensureConfig(dir);
    const secrets = parseEnv(read(dir, CONFIG_FILES.secrets));
    expect(secrets.SETUP_CODE).toMatch(SETUP_CODE);
    expect(read(dir, CONFIG_FILES.setupCode)).toBe(`${secrets.SETUP_CODE}\n`);
    expect(mode(dir, CONFIG_FILES.setupCode)).toBe(0o644);
  });

  it('secrets.env antigo sem SETUP_CODE ganha a chave sem mudar o resto', () => {
    ensureConfig(dir);
    writeFileSync(
      join(dir, CONFIG_FILES.secrets),
      'SESSION_SECRET=s\nAPP_ENCRYPTION_KEY=k\nDATABASE_URL=postgresql://esteira:pw@postgres:5432/esteira\nREDIS_URL=redis://redis:6379/0\n',
    );
    for (const name of [
      CONFIG_FILES.postgresPassword,
      CONFIG_FILES.databaseUrl,
      CONFIG_FILES.setupCode,
    ]) {
      unlinkSync(join(dir, name));
    }
    const result = ensureConfig(dir);
    expect(result.created).toBe(false);
    expect(result.written).toEqual([
      CONFIG_FILES.secrets,
      CONFIG_FILES.postgresPassword,
      CONFIG_FILES.databaseUrl,
      CONFIG_FILES.setupCode,
    ]);
    const secrets = parseEnv(read(dir, CONFIG_FILES.secrets));
    expect(secrets).toMatchObject({
      SESSION_SECRET: 's',
      APP_ENCRYPTION_KEY: 'k',
      DATABASE_URL: 'postgresql://esteira:pw@postgres:5432/esteira',
      REDIS_URL: 'redis://redis:6379/0',
    });
    expect(secrets.SETUP_CODE).toMatch(SETUP_CODE);
    expect(mode(dir, CONFIG_FILES.secrets)).toBe(0o600);
    expect(ensureConfig(dir).written).toEqual([]);
  });
});
