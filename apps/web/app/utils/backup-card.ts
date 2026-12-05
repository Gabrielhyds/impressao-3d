import type { BackupStatus } from '@esteira/shared';

/** Estados dos cartões da página Início: cor e rótulo vêm daqui. */
export type CardState = 'ok' | 'warn' | 'down' | 'unknown';

/** Data e hora curtas em pt-BR, no fuso do navegador. */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** O cartão Backup: estado e uma linha de detalhe para a pessoa saber o que fazer. */
export function backupCard(backup: BackupStatus | undefined): { state: CardState; detail: string } {
  if (!backup || backup.status === 'unknown') {
    return { state: 'unknown', detail: 'Nenhum backup registrado ainda.' };
  }
  const last = backup.lastSuccessAt ? formatDateTime(backup.lastSuccessAt) : 'nunca';
  if (backup.status === 'error') {
    return { state: 'down', detail: `Falhou: ${backup.lastError ?? 'erro desconhecido'}` };
  }
  if (backup.status === 'stale') return { state: 'warn', detail: `Atrasado. Último: ${last}` };
  const external = backup.externalCopyConfigured ? '' : ' (sem cópia externa)';
  return { state: 'ok', detail: `Último: ${last}${external}` };
}
