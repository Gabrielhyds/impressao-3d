import request from 'supertest';
import { createTestApp, login, resetDb, seedUser, type TestApp } from './test-app.js';

// O código é o SETUP_CODE do .env.test (ABCDE-FGHJK), digitado de um jeito que prova a normalização.
// Sem o código de primeiro acesso; `dona` o traz em caixa baixa e com espaço, como alguém digita.
const semCodigo = { name: 'Dona', email: ' Dona@Exemplo.com ', password: 'senha-forte-9' };
const dona = { ...semCodigo, code: 'abcde fghjk' };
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
    await t.agent.get('/api/v1/setup').expect(200, { needed: true, codeRequired: true });
    const res = await t.agent.post('/api/v1/setup').send(dona).expect(201);
    expect(res.body).toMatchObject({
      name: 'Dona',
      email: 'dona@exemplo.com',
      role: 'ADMIN',
      active: true,
    });
    expect(res.body).not.toHaveProperty('passwordHash');
    await t.agent.get('/api/v1/auth/me').expect(200);
    await t.agent.get('/api/v1/setup').expect(200, { needed: false, codeRequired: true });
  });

  it('com usuário existente: GET diz que não precisa e POST responde 409', async () => {
    await seedUser(t.prisma, ana);
    await t.agent.get('/api/v1/setup').expect(200, { needed: false, codeRequired: true });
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

  it('sem o código: 401 e nenhum usuário criado', async () => {
    const res = await t.agent.post('/api/v1/setup').send(semCodigo).expect(401);
    expect(res.body.message).toBe('Código de primeiro acesso incorreto');
    expect(await t.prisma.user.count()).toBe(0);
  });

  it('código errado: 401 e nenhum usuário criado', async () => {
    await t.agent
      .post('/api/v1/setup')
      .send({ ...dona, code: 'ABCDE-FGHJX' })
      .expect(401);
    expect(await t.prisma.user.count()).toBe(0);
  });

  it('sem SETUP_CODE no ambiente (desenvolvimento): não exige código', async () => {
    const open = await createTestApp({ env: { SETUP_CODE: undefined } });
    try {
      await open.agent.get('/api/v1/setup').expect(200, { needed: true, codeRequired: false });
      await open.agent.post('/api/v1/setup').send(semCodigo).expect(201);
    } finally {
      await open.close();
    }
  });

  it('a senha criada no primeiro acesso entra pelo login normal', async () => {
    await t.agent.post('/api/v1/setup').send(dona).expect(201);
    const fresh = request.agent(t.app.getHttpServer());
    await login(fresh, 'dona@exemplo.com', 'senha-forte-9').expect(200);
  });
});
