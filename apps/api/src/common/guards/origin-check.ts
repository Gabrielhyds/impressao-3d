/**
 * Defesa contra CSRF para requisições que alteram dados: a origem declarada pelo navegador
 * (`Origin`, ou `Referer` na falta dele) precisa ser a própria PUBLIC_URL.
 * Sem nenhum dos dois cabeçalhos (clientes não-navegador, como curl) a requisição passa:
 * esses clientes não carregam o cookie do usuário sem querer.
 */
export function isOriginAllowed(
  origin: string | undefined,
  referer: string | undefined,
  publicUrl: string,
): boolean {
  const declared = origin ?? referer;
  if (declared === undefined) return true;
  try {
    return new URL(declared).origin === new URL(publicUrl).origin;
  } catch {
    return false;
  }
}
