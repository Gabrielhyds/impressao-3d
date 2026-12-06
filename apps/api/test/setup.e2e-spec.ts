import request from 'supertest';
import { createTestApp, login, resetDb, seedUser, type TestApp } from './test-app.js';

const dona = { name: 'Dona', email: ' Dona@Exemplo.com ', password: 'senha-forte-9' };
const ana = {
  name: 'Ana',
  email: 'ana@exemplo.com',
  password: 'senha-forte-1',
  role: 'ADMIN' as const,
};

describe('primeiro acesso', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb(t.prisma));

  it('sem usuários: GET diz que precisa; POST cria o administrador e já deixa logado', async () => {
    await t.agent.get('/api/v1/setup').expect(200, { needed: true });
    const res = await t.agent.post('/api/v1/setup').send(dona).expect(201);
    expect(res.body).toMatchObject({
      name: 'Dona',
      email: 'dona@exemplo.com',
      role: 'ADMIN',
      active: true,
    });
    expect(res.body).not.toHaveProperty('passwordHash');
    await t.agent.get('/api/v1/auth/me').expect(200);
    await t.agent.get('/api/v1/setup').expect(200, { needed: false });
  });

  it('com usuário existente: GET diz que não precisa e POST responde 409', async () => {
    await seedUser(t.prisma, ana);
    await t.agent.get('/api/v1/setup').expect(200, { needed: false });
    const res = await t.agent.post('/api/v1/setup').send(dona).expect(409);
    expect(res.body.message).toBe('O primeiro administrador já foi criado');
  });

  it('dois pedidos ao mesmo tempo: só um cria (201) e o outro recebe 409', async () => {
    const server = t.app.getHttpServer();
    const [a, b] = await Promise.all([
      request(server).post('/api/v1/setup').send(dona),
      request(server)
        .post('/api/v1/setup')
        .send({ ...dona, email: 'outra@exemplo.com' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await t.prisma.user.count()).toBe(1);
  });

  it('senha curta: 400 com a mensagem do schema', async () => {
    const res = await t.agent
      .post('/api/v1/setup')
      .send({ ...dona, password: 'curta' })
      .expect(400);
    expect(JSON.stringify(res.body)).toMatch(/8 caracteres/);
  });

  it('tem limite de tentativas como o login', async () => {
    const limited = await createTestApp({ env: { LOGIN_RATE_LIMIT: 2 } });
    try {
      await seedUser(limited.prisma, ana);
      await limited.agent.post('/api/v1/setup').send(dona).expect(409);
      await limited.agent.post('/api/v1/setup').send(dona).expect(409);
      await limited.agent.post('/api/v1/setup').send(dona).expect(429);
    } finally {
      await limited.close();
    }
  });

  it('a senha criada no primeiro acesso entra pelo login normal', async () => {
    await t.agent.post('/api/v1/setup').send(dona).expect(201);
    const fresh = request.agent(t.app.getHttpServer());
    await login(fresh, 'dona@exemplo.com', 'senha-forte-9').expect(200);
  });
});
