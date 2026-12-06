// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { resolveAuthRedirect, safeRedirectTarget } from './auth-redirect';

describe('resolveAuthRedirect', () => {
  it('manda para o login quem não está autenticado no painel, guardando o destino', () => {
    expect(resolveAuthRedirect('/app/produtos', false)).toBe(
      '/app/login?redirect=%2Fapp%2Fprodutos',
    );
  });
  it('deixa a vitrine passar sem autenticação', () => {
    expect(resolveAuthRedirect('/produtos/x', false)).toBeNull();
  });
  it('deixa a página de login para quem não está autenticado', () => {
    expect(resolveAuthRedirect('/app/login', false)).toBeNull();
  });
  it('manda autenticado que abre o login para o Início', () => {
    expect(resolveAuthRedirect('/app/login', true)).toBe('/app');
  });
  it('deixa autenticado navegar no painel', () => {
    expect(resolveAuthRedirect('/app/produtos', true)).toBeNull();
  });
  it('não confunde /application com o painel', () => {
    expect(resolveAuthRedirect('/application', false)).toBeNull();
  });
});

describe('safeRedirectTarget', () => {
  it('aceita caminho dentro do painel', () => {
    expect(safeRedirectTarget('/app/produtos?pagina=2')).toBe('/app/produtos?pagina=2');
    expect(safeRedirectTarget('/app')).toBe('/app');
  });
  it('recusa URL absoluta', () => {
    expect(safeRedirectTarget('https://atacante.exemplo')).toBe('/app');
  });
  it('recusa caminho começando com duas barras', () => {
    expect(safeRedirectTarget('//atacante.exemplo')).toBe('/app');
    expect(safeRedirectTarget('/app//atacante.exemplo')).toBe('/app//atacante.exemplo');
  });
  it('recusa caminho fora do painel', () => {
    expect(safeRedirectTarget('/produtos')).toBe('/app');
  });
  it('recusa prefixo parecido', () => {
    expect(safeRedirectTarget('/application')).toBe('/app');
  });
  it('usa o Início quando não há valor ou vem uma lista', () => {
    expect(safeRedirectTarget(undefined)).toBe('/app');
    expect(safeRedirectTarget(null)).toBe('/app');
    expect(safeRedirectTarget(['/app/a', '/app/b'])).toBe('/app');
  });
});

describe('resolveAuthRedirect com primeiro acesso pendente', () => {
  it('anônimo sem nenhum usuário vai para o primeiro acesso, de qualquer rota do painel', () => {
    expect(resolveAuthRedirect('/app', false, true)).toBe('/app/primeiro-acesso');
    expect(resolveAuthRedirect('/app/login', false, true)).toBe('/app/primeiro-acesso');
    expect(resolveAuthRedirect('/app/configuracoes', false, true)).toBe('/app/primeiro-acesso');
  });
  it('a própria tela de primeiro acesso passa', () => {
    expect(resolveAuthRedirect('/app/primeiro-acesso', false, true)).toBeNull();
  });
  it('com usuários, a tela de primeiro acesso manda para o login', () => {
    expect(resolveAuthRedirect('/app/primeiro-acesso', false, false)).toBe('/app/login');
  });
  it('logado, a tela de primeiro acesso manda para o Início', () => {
    expect(resolveAuthRedirect('/app/primeiro-acesso', true, false)).toBe('/app');
  });
  it('fora do painel nunca interfere', () => {
    expect(resolveAuthRedirect('/', false, true)).toBeNull();
  });
});
