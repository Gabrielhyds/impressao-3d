import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const passwords = new PasswordService();

  it('gera hash argon2id e confirma a senha certa', async () => {
    const hash = await passwords.hash('x');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await passwords.verify(hash, 'x')).toBe(true);
  });
  it('recusa senha errada', async () => {
    const hash = await passwords.hash('x');
    expect(await passwords.verify(hash, 'y')).toBe(false);
  });
  it('recusa hash malformado sem lançar', async () => {
    expect(await passwords.verify('lixo', 'x')).toBe(false);
  });
});
