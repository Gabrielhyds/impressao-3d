import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';

// Parâmetros recomendados pela OWASP para argon2id (19 MiB de memória, 2 iterações, 1 thread).
const OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordService {
  hash(plain: string): Promise<string> {
    return argon2.hash(plain, OPTIONS);
  }

  /** `false` para senha errada e também para hash ilegível: nunca lança. */
  async verify(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }
}
