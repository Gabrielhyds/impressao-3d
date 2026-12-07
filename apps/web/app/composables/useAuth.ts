import type { LoginInput, SetupInput, SetupStatus, UserDto } from '@esteira/shared';

export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous';

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const e = error as { statusCode?: number; status?: number; response?: { status?: number } };
  return e.statusCode ?? e.status ?? e.response?.status;
}

const COMMON_MESSAGES: Record<number, string> = {
  429: 'Muitas tentativas. Aguarde um minuto e tente de novo.',
  403: 'Origem não permitida. Abra o painel pelo endereço configurado.',
};

/** Traduz a falha de uma chamada à API numa mensagem para a pessoa; `own` cobre os códigos da rota. */
function toUserError(error: unknown, own: Record<number, string>): Error {
  const code = statusOf(error);
  const message =
    (code === undefined ? undefined : (own[code] ?? COMMON_MESSAGES[code])) ??
    'Não foi possível falar com o servidor. Tente de novo em instantes.';
  return new Error(message, { cause: error });
}

export function useAuth() {
  const user = useState<UserDto | null>('auth:user', () => null);
  const status = useState<AuthStatus>('auth:status', () => 'unknown');
  /** `null` enquanto não perguntamos à API se ainda falta criar o primeiro administrador. */
  const setupNeeded = useState<boolean | null>('auth:setupNeeded', () => null);
  /** Se a API exige o código de primeiro acesso (vem junto com `checkSetup`). */
  const setupCodeRequired = useState<boolean>('auth:setupCodeRequired', () => false);
  const api = useApi();

  async function fetchMe(): Promise<void> {
    try {
      user.value = await api<UserDto>('/auth/me');
      status.value = 'authenticated';
    } catch {
      // Sem sessão (401) ou API fora do ar: para o painel dá no mesmo, vai para o login.
      user.value = null;
      status.value = 'anonymous';
    }
  }

  async function login(input: LoginInput): Promise<void> {
    try {
      user.value = await api<UserDto>('/auth/login', { method: 'POST', body: input });
      status.value = 'authenticated';
    } catch (error) {
      throw toUserError(error, { 401: 'E-mail ou senha inválidos' });
    }
  }

  /**
   * Se ainda falta criar o primeiro administrador. A resposta fica guardada; em falha de rede
   * não fica, e o painel segue para o login (a próxima navegação pergunta de novo).
   */
  async function checkSetup(): Promise<boolean> {
    if (setupNeeded.value !== null) return setupNeeded.value;
    try {
      const { needed, codeRequired } = await api<SetupStatus>('/setup');
      setupNeeded.value = needed;
      setupCodeRequired.value = codeRequired;
      return needed;
    } catch {
      return false;
    }
  }

  /**
   * Cria o administrador inicial e já entra. Em 401 o código de primeiro acesso não bateu; em 409
   * alguém criou antes: resta entrar pelo login.
   */
  async function setup(input: SetupInput): Promise<void> {
    try {
      user.value = await api<UserDto>('/setup', { method: 'POST', body: input });
      status.value = 'authenticated';
      setupNeeded.value = false;
    } catch (error) {
      if (statusOf(error) === 409) setupNeeded.value = false;
      throw toUserError(error, {
        401: 'Código de primeiro acesso incorreto. Ele aparece no final do comando de instalação e em esteira status.',
        409: 'O primeiro administrador já foi criado. Entre com a sua conta.',
      });
    }
  }

  async function logout(): Promise<void> {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      user.value = null;
      status.value = 'anonymous';
    }
  }

  return {
    user,
    status,
    setupNeeded,
    setupCodeRequired,
    fetchMe,
    login,
    checkSetup,
    setup,
    logout,
  };
}
