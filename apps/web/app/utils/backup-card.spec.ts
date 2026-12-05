import type { BackupStatus } from '@esteira/shared';
import { describe, expect, it } from 'vitest';
import { backupCard, formatDateTime } from './backup-card';

const ok: BackupStatus = {
  status: 'ok',
  lastSuccessAt: '2026-12-05T03:00:00Z',
  externalCopyConfigured: true,
  lastError: null,
};

describe('backupCard', () => {
  it('sem informação quando a API não traz backup ou ele é unknown', () => {
    expect(backupCard(undefined)).toEqual({
      state: 'unknown',
      detail: 'Nenhum backup registrado ainda.',
    });
    expect(backupCard({ ...ok, status: 'unknown', lastSuccessAt: null }).state).toBe('unknown');
  });

  it('ok mostra a data do último backup', () => {
    const card = backupCard(ok);
    expect(card.state).toBe('ok');
    expect(card.detail).toBe(`Último: ${formatDateTime('2026-12-05T03:00:00Z')}`);
  });

  it('ok sem cópia externa avisa', () => {
    expect(backupCard({ ...ok, externalCopyConfigured: false }).detail).toContain(
      'sem cópia externa',
    );
  });

  it('stale vira atenção, com a data do último sucesso', () => {
    const card = backupCard({ ...ok, status: 'stale' });
    expect(card.state).toBe('warn');
    expect(card.detail).toBe(`Atrasado. Último: ${formatDateTime('2026-12-05T03:00:00Z')}`);
  });

  it('error vira falha, com a mensagem do backup', () => {
    const card = backupCard({ ...ok, status: 'error', lastError: 'pg_dump falhou (linha 60)' });
    expect(card.state).toBe('down');
    expect(card.detail).toBe('Falhou: pg_dump falhou (linha 60)');
  });
});
