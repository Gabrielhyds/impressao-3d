import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readBackupStatus } from './backup-status.js';

describe('readBackupStatus', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'backup-status-'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  async function statusFile(content: unknown): Promise<string> {
    const path = join(dir, 'status.json');
    await writeFile(path, typeof content === 'string' ? content : JSON.stringify(content));
    return path;
  }

  it('unknown quando o arquivo não existe', async () => {
    const result = await readBackupStatus('/nao/existe.json', now);
    expect(result).toEqual({
      status: 'unknown',
      lastSuccessAt: null,
      externalCopyConfigured: false,
      lastError: null,
    });
  });

  it('unknown quando o arquivo não é JSON válido', async () => {
    const path = await statusFile('{ isto não é json');
    expect((await readBackupStatus(path, now)).status).toBe('unknown');
  });

  it('ok quando o último sucesso tem menos de 36 h', async () => {
    const path = await statusFile({
      lastSuccessAt: '2026-12-05T03:00:00Z',
      externalCopyConfigured: false,
      files: ['db-20261205-030000.dump'],
      lastError: null,
    });
    const result = await readBackupStatus(path, now);
    expect(result.status).toBe('ok');
    expect(result.lastSuccessAt).toBe('2026-12-05T03:00:00Z');
  });

  it('stale quando o último sucesso tem mais de 36 h', async () => {
    const path = await statusFile({
      lastSuccessAt: '2026-12-03T03:00:00Z',
      externalCopyConfigured: false,
      files: [],
      lastError: null,
    });
    expect((await readBackupStatus(path, now)).status).toBe('stale');
  });

  it('error quando lastError está preenchido, mantendo o último sucesso', async () => {
    const path = await statusFile({
      lastSuccessAt: '2026-12-05T03:00:00Z',
      externalCopyConfigured: false,
      files: [],
      lastError: 'pg_dump: falhou',
    });
    const result = await readBackupStatus(path, now);
    expect(result.status).toBe('error');
    expect(result.lastError).toBe('pg_dump: falhou');
    expect(result.lastSuccessAt).toBe('2026-12-05T03:00:00Z');
  });

  it('unknown quando nunca houve sucesso nem erro', async () => {
    const path = await statusFile({
      lastSuccessAt: null,
      externalCopyConfigured: true,
      files: [],
      lastError: null,
    });
    expect((await readBackupStatus(path, now)).status).toBe('unknown');
  });

  it('propaga externalCopyConfigured', async () => {
    const path = await statusFile({
      lastSuccessAt: '2026-12-05T03:00:00Z',
      externalCopyConfigured: true,
      files: [],
      lastError: null,
    });
    expect((await readBackupStatus(path, now)).externalCopyConfigured).toBe(true);
  });
});
