import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { UserDto } from '@esteira/shared';
import request from 'supertest';
import {
  createTestApp,
  login,
  resetDb,
  seedUser,
  type TestAgent,
  type TestApp,
} from './test-app.js';

describe('sessões depois de redefinir a senha', () => {
  let t: TestApp;
  let admin: TestAgent;
  let bia: TestAgent;
  let ana: UserDto;
  let biaUser: UserDto;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    await resetDb(t.prisma);
    ana = await seedUser(t.prisma, {
      name: 'Ana',
      email: 'ana@exemplo.com',
      password: 'senha-forte-1',
      role: 'ADMIN',
    });
    biaUser = await seedUser(t.prisma, {
      name: 'Bia',
      email: 'bia@exemplo.com',
      password: 'senha-forte-1',
      role: 'OPERATOR',
    });
    admin = request.agent(t.app.getHttpServer());
    await login(admin, 'ana@exemplo.com', 'senha-forte-1').expect(200);
    bia = request.agent(t.app.getHttpServer());
    await login(bia, 'bia@exemplo.com', 'senha-forte-1').expect(200);
  });

  it('redefinir a senha de alguém derruba as sessões dessa pessoa; só a senha nova entra', async () => {
    await admin.patch(`/api/v1/users/${biaUser.id}`).send({ password: 'senha-nova-2' }).expect(200);

    await bia.get('/api/v1/auth/me').expect(401);
    await login(bia, 'bia@exemplo.com', 'senha-forte-1').expect(401);
    await login(bia, 'bia@exemplo.com', 'senha-nova-2').expect(200);
    await bia.get('/api/v1/auth/me').expect(200);
  });

  it('quem troca a própria senha continua logado; os outros aparelhos dessa pessoa caem', async () => {
    const outroAparelho = request.agent(t.app.getHttpServer());
    await login(outroAparelho, 'ana@exemplo.com', 'senha-forte-1').expect(200);

    await admin.patch(`/api/v1/users/${ana.id}`).send({ password: 'senha-nova-2' }).expect(200);

    await admin.get('/api/v1/auth/me').expect(200);
    await outroAparelho.get('/api/v1/auth/me').expect(401);
  });

  it('o CLI users reset-password também derruba as sessões', async () => {
    execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        'src/cli/users.ts',
        'users',
        'reset-password',
        '--email',
        'bia@exemplo.com',
        '--password',
        'senha-nova-2',
      ],
      { cwd: resolve(import.meta.dirname, '..'), env: process.env, stdio: 'pipe' },
    );

    await bia.get('/api/v1/auth/me').expect(401);
    await login(bia, 'bia@exemplo.com', 'senha-nova-2').expect(200);
  });
});
