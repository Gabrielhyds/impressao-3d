import { PrismaHealthIndicator } from './prisma.health.js';
import type { PrismaService } from './prisma.service.js';

describe('PrismaHealthIndicator', () => {
  it('chama-se postgres', () => {
    expect(new PrismaHealthIndicator({} as PrismaService).name).toBe('postgres');
  });
  it('responde up quando o SELECT 1 funciona', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as PrismaService;
    expect(await new PrismaHealthIndicator(prisma).check()).toBe('up');
  });
  it('responde down quando a consulta falha', async () => {
    const prisma = {
      $queryRaw: vi.fn().mockRejectedValue(new Error('conexão recusada')),
    } as unknown as PrismaService;
    expect(await new PrismaHealthIndicator(prisma).check()).toBe('down');
  });
});
