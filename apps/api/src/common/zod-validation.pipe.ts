import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

export interface ValidationIssue {
  /** Caminho do campo, ex.: `email` ou `itens.0.quantidade`. Vazio para o corpo inteiro. */
  path: string;
  message: string;
}

/**
 * Valida (e transforma) a entrada com um schema Zod do pacote compartilhado.
 * Em falha responde 400 com `{ message: 'Dados inválidos', issues }`, que o painel mostra campo a campo.
 */
@Injectable()
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    const issues: ValidationIssue[] = result.error.issues.map((issue) => ({
      path: issue.path.map(String).join('.'),
      message: issue.message,
    }));
    throw new BadRequestException({ statusCode: 400, message: 'Dados inválidos', issues });
  }
}
