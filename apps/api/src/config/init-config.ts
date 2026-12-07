import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  chownSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

/**
 * Configuração gerada na primeira subida do Docker, num volume compartilhado entre os serviços.
 * O serviço `init` chama ensureConfig; a API lê secrets.env (ENV_FILE), o Postgres lê
 * postgres_password (POSTGRES_PASSWORD_FILE) e o backup lê database_url (DATABASE_URL_FILE).
 * Regra de ouro: nunca trocar o que já existe — a senha do banco já pode estar gravada no pgdata.
 */
export const CONFIG_FILES = {
  secrets: 'secrets.env',
  postgresPassword: 'postgres_password',
  databaseUrl: 'database_url',
  setupCode: 'setup_code',
} as const;

export interface EnsureConfigOptions {
  /** Dono do secrets.env: o usuário `node` da imagem da API. Só se aplica quando rodamos como root. */
  ownerUid?: number;
  random?: (bytes: number) => Buffer;
}

export interface EnsureConfigResult {
  /** true quando o secrets.env foi gerado nesta chamada. */
  created: boolean;
  /** Nomes dos arquivos gravados nesta chamada. */
  written: string[];
}

const DB_USER = 'esteira';
const DB_NAME = 'esteira';
const DB_HOST = 'postgres:5432';
const REDIS_URL = 'redis://redis:6379/0';

/** Alfabeto do código de primeiro acesso: 32 símbolos, sem 0/O e 1/I, para ler e digitar sem erro. */
export const SETUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Código de primeiro acesso: 10 símbolos do alfabeto (50 bits), mostrados como XXXXX-XXXXX. */
export function setupCode(random: (bytes: number) => Buffer): string {
  const symbols = Array.from(random(10), (byte) => SETUP_CODE_ALPHABET[byte & 31]).join('');
  return `${symbols.slice(0, 5)}-${symbols.slice(5)}`;
}

function databaseUrl(password: string): string {
  return `postgresql://${DB_USER}:${password}@${DB_HOST}/${DB_NAME}`;
}

function passwordFromUrl(url: string): string {
  return decodeURIComponent(new URL(url).password);
}

function renderEnv(values: Record<string, string>): string {
  const header = [
    '# Gerado pelo Esteira 3D na primeira subida. Não edite nem apague: aqui estão a chave da',
    '# sessão, a chave de cifra e a senha do banco. Sem este arquivo a API não acessa o banco.',
    '# SETUP_CODE é o código da tela de primeiro acesso (esteira status o mostra enquanto pendente).',
  ];
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  return [...header, ...lines, ''].join('\n');
}

// Escrita atômica: quem ler o diretório vê o arquivo inteiro ou nada. O modo é aplicado depois
// para não depender do umask de quem roda.
function writeAtomic(path: string, content: string, mode: number, ownerUid?: number): void {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, content, { mode });
  chmodSync(tmp, mode);
  if (ownerUid !== undefined && process.getuid?.() === 0) chownSync(tmp, ownerUid, ownerUid);
  renameSync(tmp, path);
}

export function ensureConfig(dir: string, options: EnsureConfigOptions = {}): EnsureConfigResult {
  const { ownerUid = 1000, random = randomBytes } = options;
  const path = (name: string): string => join(dir, name);
  const hex = (bytes: number): string => random(bytes).toString('hex');
  const written: string[] = [];
  mkdirSync(dir, { recursive: true });

  let created = false;
  let secrets: NodeJS.Dict<string>;
  if (existsSync(path(CONFIG_FILES.secrets))) {
    secrets = parseEnv(readFileSync(path(CONFIG_FILES.secrets), 'utf8'));
  } else {
    // A senha do banco é a que já existe (o Postgres pode ter sido iniciado com ela) ou uma nova.
    const password = existsSync(path(CONFIG_FILES.postgresPassword))
      ? readFileSync(path(CONFIG_FILES.postgresPassword), 'utf8').trim()
      : hex(16);
    secrets = {
      SESSION_SECRET: hex(32),
      APP_ENCRYPTION_KEY: hex(32),
      DATABASE_URL: databaseUrl(password),
      REDIS_URL,
      SETUP_CODE: setupCode(random),
    };
    writeAtomic(
      path(CONFIG_FILES.secrets),
      renderEnv(secrets as Record<string, string>),
      0o600,
      ownerUid,
    );
    written.push(CONFIG_FILES.secrets);
    created = true;
  }

  const dbUrl = secrets.DATABASE_URL;
  if (!dbUrl) throw new Error(`${CONFIG_FILES.secrets} em ${dir} não tem DATABASE_URL`);

  // Instalações anteriores a esta chave: acrescentar sem tocar no que já existe.
  if (!created && !secrets.SETUP_CODE) {
    secrets.SETUP_CODE = setupCode(random);
    writeAtomic(
      path(CONFIG_FILES.secrets),
      renderEnv(secrets as Record<string, string>),
      0o600,
      ownerUid,
    );
    written.push(CONFIG_FILES.secrets);
  }

  // Arquivos derivados do secrets.env: refeitos só quando faltam.
  const derived: Array<[name: string, value: string]> = [
    [CONFIG_FILES.postgresPassword, passwordFromUrl(dbUrl)],
    [CONFIG_FILES.databaseUrl, dbUrl],
    [CONFIG_FILES.setupCode, secrets.SETUP_CODE as string],
  ];
  for (const [name, value] of derived) {
    if (existsSync(path(name))) continue;
    writeAtomic(path(name), `${value}\n`, 0o644);
    written.push(name);
  }

  return { created, written };
}
