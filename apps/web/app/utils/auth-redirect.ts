const PANEL_PREFIX = '/app';
const LOGIN_PATH = '/app/login';
export const SETUP_PATH = '/app/primeiro-acesso';

/** `/app`, `/app/...` ou `/app?...`; nunca `/application`. */
function isPanelPath(path: string): boolean {
  return (
    path === PANEL_PREFIX ||
    path.startsWith(`${PANEL_PREFIX}/`) ||
    path.startsWith(`${PANEL_PREFIX}?`)
  );
}

function isLoginPath(path: string): boolean {
  return path === LOGIN_PATH || path.startsWith(`${LOGIN_PATH}?`);
}

function isSetupPath(path: string): boolean {
  return path === SETUP_PATH || path.startsWith(`${SETUP_PATH}?`);
}

/**
 * Para onde mandar quem abre `path`: `null` deixa seguir. Fora do painel nunca interfere.
 * Enquanto o sistema não tem nenhum usuário (`setupNeeded`), o painel inteiro leva ao primeiro
 * acesso; depois, essa tela leva ao login. Sem autenticação, o destino original vai em
 * `?redirect=` para voltar depois do login.
 */
export function resolveAuthRedirect(
  path: string,
  isAuthenticated: boolean,
  setupNeeded = false,
): string | null {
  if (!isPanelPath(path)) return null;
  if (isAuthenticated) return isLoginPath(path) || isSetupPath(path) ? PANEL_PREFIX : null;
  if (setupNeeded) return isSetupPath(path) ? null : SETUP_PATH;
  if (isSetupPath(path)) return LOGIN_PATH;
  if (isLoginPath(path)) return null;
  return `${LOGIN_PATH}?redirect=${encodeURIComponent(path)}`;
}

/**
 * Único destino que a tela de login aceita seguir após entrar. Só caminhos dentro do painel:
 * uma URL absoluta ou `//outro-site` em `?redirect=` transformaria o login em redirecionamento
 * aberto, útil para phishing. Qualquer coisa fora do padrão vira o Início.
 */
export function safeRedirectTarget(value: string | (string | null)[] | null | undefined): string {
  if (typeof value !== 'string' || value.startsWith('//')) return PANEL_PREFIX;
  return isPanelPath(value) ? value : PANEL_PREFIX;
}
