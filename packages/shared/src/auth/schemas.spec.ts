import { describe, expect, it } from 'vitest';
import { CreateUserSchema, LoginSchema, SetupSchema, UpdateUserSchema } from './schemas';

describe('SetupSchema', () => {
  it('aceita code opcional e o apara', () => {
    const base = { name: 'Dona', email: 'dona@exemplo.com', password: 'senha-forte-9' };
    expect(SetupSchema.parse(base).code).toBeUndefined();
    expect(SetupSchema.parse({ ...base, code: '  abcde-fghjk ' }).code).toBe('abcde-fghjk');
  });
});

describe('LoginSchema', () => {
  it('normaliza o e-mail com trim e minúsculas', () => {
    const r = LoginSchema.parse({ email: '  Ana@Exemplo.com ', password: 'senha-forte-1' });
    expect(r.email).toBe('ana@exemplo.com');
  });
  it('rejeita senha com menos de 8 caracteres', () => {
    expect(LoginSchema.safeParse({ email: 'a@b.com', password: '1234567' }).success).toBe(false);
  });
  it('rejeita e-mail inválido com mensagem em português', () => {
    const r = LoginSchema.safeParse({ email: 'nao-e-email', password: 'senha-forte-1' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('E-mail inválido');
  });
});

describe('CreateUserSchema', () => {
  it('exige perfil ADMIN ou OPERATOR', () => {
    const base = { name: 'Ana', email: 'a@b.com', password: 'senha-forte-1' };
    expect(CreateUserSchema.safeParse({ ...base, role: 'ADMIN' }).success).toBe(true);
    expect(CreateUserSchema.safeParse({ ...base, role: 'CHEFE' }).success).toBe(false);
  });
  it('rejeita nome com um caractere', () => {
    expect(
      CreateUserSchema.safeParse({
        name: 'A',
        email: 'a@b.com',
        password: 'senha-forte-1',
        role: 'OPERATOR',
      }).success,
    ).toBe(false);
  });
});

describe('UpdateUserSchema', () => {
  it('aceita objeto vazio', () => expect(UpdateUserSchema.safeParse({}).success).toBe(true));
  it('rejeita campo desconhecido como email', () => {
    expect(UpdateUserSchema.safeParse({ email: 'x@y.com' }).success).toBe(false);
  });
});

describe('SetupSchema', () => {
  it('aceita nome, e-mail e senha, normaliza o e-mail e ignora role', () => {
    const parsed = SetupSchema.parse({
      name: 'Dona',
      email: ' Dona@Exemplo.com ',
      password: 'senha-forte-9',
      role: 'OPERATOR',
    });
    expect(parsed).toEqual({ name: 'Dona', email: 'dona@exemplo.com', password: 'senha-forte-9' });
  });
});
