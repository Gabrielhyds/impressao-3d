// Só o painel (/app/**) exige sessão. A vitrine passa sem consultar a API.
export default defineNuxtRouteMiddleware(async (to) => {
  if (!to.path.startsWith('/app')) return;
  const auth = useAuth();
  if (auth.status.value === 'unknown') await auth.fetchMe();
  const target = resolveAuthRedirect(to.fullPath, auth.status.value === 'authenticated');
  if (target) return navigateTo(target);
});
