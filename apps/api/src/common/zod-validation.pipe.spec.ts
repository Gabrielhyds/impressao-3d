import { LoginSchema } from '@esteira/shared';
import { BadRequestException } from '@nestjs/common';
import { ZodValidationPipe } from './zod-validation.pipe.js';

type ErrorBody = { message: string; issues: { path: string; message: string }[] };

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(LoginSchema);

  it('devolve o valor transformado quando a entrada é válida', () => {
    expect(pipe.transform({ email: ' ANA@Exemplo.com ', password: 'senha-forte-1' })).toEqual({
      email: 'ana@exemplo.com',
      password: 'senha-forte-1',
    });
  });

  it('lança BadRequestException com as issues quando a entrada é inválida', () => {
    let caught: unknown;
    try {
      pipe.transform({ email: 'a@b.com', password: '1' });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(BadRequestException);
    const body = (caught as BadRequestException).getResponse() as ErrorBody;
    expect(body.message).toBe('Dados inválidos');
    expect(body.issues[0]?.path).toBe('password');
    expect(body.issues[0]?.message).toBe('A senha precisa ter entre 8 e 128 caracteres');
  });

  it('rejeita corpo ausente', () => {
    expect(() => pipe.transform(undefined)).toThrow(BadRequestException);
  });
});
