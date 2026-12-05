/** Cliente HTTP da API, no mesmo domínio do painel, levando o cookie de sessão. */
export function useApi() {
  return $fetch.create({ baseURL: '/api/v1', credentials: 'include' });
}
