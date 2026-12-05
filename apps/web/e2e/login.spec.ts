import { expect, test } from '@playwright/test';

// Pré-requisito: usuária ana@exemplo.com / senha-forte-1 (ADMIN) no banco em uso pela API.

// O vue-router normaliza a query e deixa as barras do `redirect` sem codificar; comparar o
// valor do parâmetro evita amarrar o teste a essa escolha.
function loginWithRedirect(redirect: string) {
  return (url: URL) =>
    url.pathname === '/app/login' && url.searchParams.get('redirect') === redirect;
}

test('entra pelo login, volta ao destino pedido e sai', async ({ page }) => {
  await page.goto('/app/configuracoes');
  await expect(page).toHaveURL(loginWithRedirect('/app/configuracoes'));

  await page.getByLabel('E-mail').fill('ana@exemplo.com');
  await page.getByLabel('Senha').fill('senha-forte-1');
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page).toHaveURL(/\/app\/configuracoes$/);
  await expect(page.getByRole('heading', { name: 'Configurações' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Início' })).toBeVisible();

  await page.getByRole('button', { name: 'Ana' }).click();
  await page.getByRole('menuitem', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/app\/login$/);

  // A sessão morreu de verdade: abrir o painel de novo manda ao login.
  await page.goto('/app');
  await expect(page).toHaveURL(loginWithRedirect('/app'));
});

test('senha errada mostra a mensagem e fica no login', async ({ page }) => {
  await page.goto('/app/login');
  await page.getByLabel('E-mail').fill('ana@exemplo.com');
  await page.getByLabel('Senha').fill('senha-errada-1');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('E-mail ou senha inválidos')).toBeVisible();
  await expect(page).toHaveURL(/\/app\/login$/);
});

test('a vitrine abre sem login', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Vitrine em breve')).toBeVisible();
});
