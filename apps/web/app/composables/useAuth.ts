import type { LoginInput, UserDto } from '@esteira/shared';

export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous';

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const e = error as { statusCode?: number; status?: number; response?: { status?: number } };
  return e.statusCode ?? e.status ?? e.response?.status;
}

export function useAuth() {
  const user = useState<UserDto | null>('auth:user', () => null);
  const status = useState<AuthStatus>('auth:status', () => 'unknown');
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
      const code = statusOf(error);
      if (code === 401) throw new Error('E-mail ou senha inválidos', { cause: error });
      if (code === 429) {
        throw new Error('Muitas tentativas. Aguarde um minuto e tente de novo.', { cause: error });
      }
      if (code === 403) {
        throw new Error('Origem não permitida. Abra o painel pelo endereço configurado.', {
          cause: error,
        });
      }
      throw new Error('Não foi possível falar com o servidor. Tente de novo em instantes.', {
        cause: error,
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

  return { user, status, fetchMe, login, logout };
}
