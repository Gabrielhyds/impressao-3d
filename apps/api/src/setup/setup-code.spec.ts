import { codeMatches } from './setup-code.js';

describe('codeMatches', () => {
  it('ignora caixa, traço e espaços', () => {
    expect(codeMatches('abcde fghjk', 'ABCDE-FGHJK')).toBe(true);
    expect(codeMatches(' abcdefghjk ', 'ABCDE-FGHJK')).toBe(true);
  });
  it('recusa ausente, vazio, diferente e de outro tamanho', () => {
    expect(codeMatches(undefined, 'ABCDE-FGHJK')).toBe(false);
    expect(codeMatches('', 'ABCDE-FGHJK')).toBe(false);
    expect(codeMatches('ABCDE-FGHJX', 'ABCDE-FGHJK')).toBe(false);
    expect(codeMatches('ABCDE-FGHJ', 'ABCDE-FGHJK')).toBe(false);
  });
});
