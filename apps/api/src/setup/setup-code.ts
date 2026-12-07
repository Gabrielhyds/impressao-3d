import { timingSafeEqual } from 'node:crypto';

export const SETUP_CODE_MISMATCH = 'Código de primeiro acesso incorreto';

/** O código é lido de uma tela e digitado: caixa, traço e espaços não contam. */
export function normalizeSetupCode(code: string): string {
  return code.toUpperCase().replace(/[\s-]/g, '');
}

/** Compara em tempo constante; tamanhos diferentes nunca batem. */
export function codeMatches(given: string | undefined, expected: string): boolean {
  if (given === undefined) return false;
  const a = Buffer.from(normalizeSetupCode(given));
  const b = Buffer.from(normalizeSetupCode(expected));
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}
