import { isOriginAllowed } from './origin-check.js';

const url = 'https://loja.exemplo.com.br';

describe('isOriginAllowed', () => {
  it('aceita Origin igual à PUBLIC_URL', () => {
    expect(isOriginAllowed('https://loja.exemplo.com.br', undefined, url)).toBe(true);
  });
  it('rejeita Origin diferente', () => {
    expect(isOriginAllowed('https://mal.exemplo', undefined, url)).toBe(false);
  });
  it('rejeita Origin com outro esquema ou porta', () => {
    expect(isOriginAllowed('http://loja.exemplo.com.br', undefined, url)).toBe(false);
    expect(isOriginAllowed('https://loja.exemplo.com.br:8443', undefined, url)).toBe(false);
  });
  it('usa o Referer quando não há Origin', () => {
    expect(isOriginAllowed(undefined, 'https://loja.exemplo.com.br/app/login', url)).toBe(true);
    expect(isOriginAllowed(undefined, 'https://mal.exemplo/app/login', url)).toBe(false);
  });
  it('libera quando não há Origin nem Referer', () => {
    expect(isOriginAllowed(undefined, undefined, url)).toBe(true);
  });
  it('rejeita Origin malformada ou "null"', () => {
    expect(isOriginAllowed('nao-e-url', undefined, url)).toBe(false);
    expect(isOriginAllowed('null', undefined, url)).toBe(false);
  });
});
