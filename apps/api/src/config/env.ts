import { z } from 'zod';

const HEX_64 = /^[0-9a-fA-F]{64}$/;

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  PUBLIC_URL: z.url({ error: 'precisa ser uma URL completa, ex.: https://meusite.com.br' }),
  DATABASE_URL: z
    .string()
    .startsWith('postgres', { error: 'precisa começar com postgres:// ou postgresql://' }),
  REDIS_URL: z.string().startsWith('redis', { error: 'precisa começar com redis:// ou rediss://' }),
  SESSION_SECRET: z.string().min(32, {
    error: 'precisa ter pelo menos 32 caracteres (gere com: openssl rand -base64 48)',
  }),
  APP_ENCRYPTION_KEY: z.string().regex(HEX_64, {
    error: 'precisa ter exatamente 64 caracteres hexadecimais (gere com: openssl rand -hex 32)',
  }),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  BACKUP_STATUS_PATH: z.string().min(1).default('/data/backups/status.json'),
  LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(5),
  LOGIN_RATE_TTL_MS: z.coerce.number().int().positive().default(60_000),
  ADMIN_EMAIL: z.string().optional(),
  ADMIN_PASSWORD: z.string().optional(),
  ADMIN_NAME: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Valida o ambiente e devolve a configuração tipada. Variáveis definidas como texto vazio
 * contam como ausentes (um `PORT=` solto no .env cai no padrão em vez de virar erro).
 * Falha cedo, com todas as variáveis inválidas listadas de uma vez.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const present = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value !== ''),
  );
  const result = envSchema.safeParse(present);
  if (result.success) return result.data;
  const lines = result.error.issues.map(
    (issue) => `  - ${issue.path.join('.') || '(raiz)'}: ${issue.message}`,
  );
  throw new Error(`Configuração inválida:\n${lines.join('\n')}`);
}
