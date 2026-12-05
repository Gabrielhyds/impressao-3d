import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { loadEnvFile } from '../src/config/load-env-file.js';

// Roda uma vez antes de toda a suíte e2e: aplica as migrações no banco de testes.
export default function setup(): void {
  loadEnvFile(resolve(import.meta.dirname, '../../../.env.test'));
  const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
  try {
    execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      cwd: resolve(import.meta.dirname, '..'),
      stdio: ['ignore', 'pipe', 'inherit'],
      env: process.env,
    });
  } catch (error) {
    throw new Error(
      `Não consegui migrar o banco de testes (${process.env.DATABASE_URL}). ` +
        'O Postgres está no ar? Rode scripts/dev-services.sh start.',
      { cause: error },
    );
  }
}
