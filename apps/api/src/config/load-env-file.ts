import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const WORKSPACE_MARKER = 'pnpm-workspace.yaml';

/**
 * Procura um `.env` a partir de `startDir`, subindo diretório a diretório até a raiz do
 * workspace (a pasta com `pnpm-workspace.yaml`) ou a raiz do sistema de arquivos.
 * `pnpm dev` roda cada app com a própria pasta como diretório atual, mas o `.env` fica na raiz.
 */
export function findEnvFile(startDir: string = process.cwd()): string | undefined {
  let dir = resolve(startDir);
  for (;;) {
    const candidate = join(dir, '.env');
    if (existsSync(candidate)) return candidate;
    if (existsSync(join(dir, WORKSPACE_MARKER))) return undefined;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * Carrega variáveis de um arquivo .env com `process.loadEnvFile` (nativo do Node 22).
 * Variáveis já definidas no ambiente nunca são sobrescritas. Arquivo inexistente é ignorado:
 * em produção as variáveis vêm do Docker Compose e não há arquivo nenhum.
 */
export function loadEnvFile(
  path: string | undefined = process.env.ENV_FILE ?? findEnvFile(),
): void {
  if (!path) return;
  try {
    process.loadEnvFile(path);
  } catch (error) {
    if (isErrno(error) && error.code === 'ENOENT') return;
    throw error;
  }
}

function isErrno(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === 'object' && error !== null && 'code' in error;
}
