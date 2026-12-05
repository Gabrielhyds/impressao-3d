import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { envSchema } from '../src/config/env.js';

// O .env.example é a documentação das variáveis: não pode ficar atrás do envSchema.
describe('.env.example', () => {
  const example = readFileSync(resolve(import.meta.dirname, '../../../.env.example'), 'utf8');
  const documented = new Set(
    example
      .split('\n')
      .map((line) => /^([A-Z0-9_]+)=/.exec(line)?.[1])
      .filter((key): key is string => key !== undefined),
  );

  it('documenta todas as variáveis que a API lê', () => {
    const missing = Object.keys(envSchema.shape).filter((key) => !documented.has(key));
    expect(missing, `faltam no .env.example: ${missing.join(', ')}`).toEqual([]);
  });

  it('não repete chaves', () => {
    const keys = example.match(/^[A-Z0-9_]+(?==)/gm) ?? [];
    expect(keys.length).toBe(documented.size);
  });
});
