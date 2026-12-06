// Só o painel (/app/**) exige sessão. A vitrine passa sem consultar a API.
export default defineNuxtRouteMiddleware(async (to) => {
  if (!to.path.startsWith('/app')) return;
  const auth = useAuth();
  if (auth.status.value === 'unknown') await auth.fetchMe();
  const authenticated = auth.status.value === 'authenticated';
  // Sem nenhum usuário no sistema, o painel inteiro leva à tela de primeiro acesso.
  const setupNeeded = authenticated ? false : await auth.checkSetup();
  const target = resolveAuthRedirect(to.fullPath, authenticated, setupNeeded);
  if (target) return navigateTo(target);
});
