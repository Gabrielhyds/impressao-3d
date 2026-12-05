import type { BackupStatus } from '@esteira/shared';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';

/** Depois disso sem um backup bem-sucedido, o status passa a `stale`. */
export const BACKUP_STALE_AFTER_MS = 36 * 60 * 60 * 1000;

/** Formato do status.json escrito por infra/backup/backup.sh. */
const BackupStatusFileSchema = z.object({
  lastSuccessAt: z.string().nullable().optional(),
  externalCopyConfigured: z.boolean().optional(),
  files: z.array(z.string()).optional(),
  lastError: z.string().nullable().optional(),
});

const UNKNOWN: BackupStatus = {
  status: 'unknown',
  lastSuccessAt: null,
  externalCopyConfigured: false,
  lastError: null,
};

/** Lê o status.json do backup. Arquivo ausente, ilegível ou fora do formato vale como `unknown`. */
export async function readBackupStatus(path: string, now: Date): Promise<BackupStatus> {
  let parsed: ReturnType<typeof BackupStatusFileSchema.safeParse>;
  try {
    parsed = BackupStatusFileSchema.safeParse(JSON.parse(await readFile(path, 'utf8')));
  } catch {
    return { ...UNKNOWN };
  }
  if (!parsed.success) return { ...UNKNOWN };

  const file = parsed.data;
  const lastSuccessAt = file.lastSuccessAt ?? null;
  const externalCopyConfigured = file.externalCopyConfigured ?? false;
  const lastError = file.lastError || null;
  const lastSuccessMs = lastSuccessAt === null ? Number.NaN : Date.parse(lastSuccessAt);

  let status: BackupStatus['status'];
  if (lastError) status = 'error';
  else if (Number.isNaN(lastSuccessMs)) status = 'unknown';
  else status = now.getTime() - lastSuccessMs > BACKUP_STALE_AFTER_MS ? 'stale' : 'ok';

  return { status, lastSuccessAt, externalCopyConfigured, lastError };
}
