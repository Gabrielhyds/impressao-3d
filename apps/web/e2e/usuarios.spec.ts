import { expect, test } from '@playwright/test';

// Pré-requisito: a mesma usuária do login.spec.ts. O e-mail criado é único por execução,
// então o teste pode rodar várias vezes contra o mesmo banco.

test('admin cria um operador, inativa e não consegue repetir o e-mail', async ({ page }) => {
  const email = `caio-${Date.now()}@exemplo.com`;
  // O toast aparece duas vezes no DOM (o visível, um <li>, e a cópia só para leitores de tela), e
  // com o modal aberto fica fora da árvore de acessibilidade; por isso o seletor é por elemento.
  const toast = (text: string) => page.locator('li', { hasText: text });

  await page.goto('/app/login');
  await page.getByLabel('E-mail').fill('ana@exemplo.com');
  await page.getByLabel('Senha').fill('senha-forte-1');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/app$/);

  await page.getByRole('link', { name: 'Usuários' }).click();
  await expect(page.getByRole('heading', { name: 'Usuários' })).toBeVisible();
  await expect(page.getByRole('row', { name: /ana@exemplo\.com/ })).toBeVisible();

  // Criar
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Novo usuário' }).click();
  await dialog.getByLabel('Nome').fill('Caio');
  await dialog.getByLabel('E-mail').fill(email);
  await dialog.getByLabel('Senha').fill('senha-forte-2');
  await dialog.getByRole('button', { name: 'Salvar' }).click();
  await expect(toast('Usuário criado')).toBeVisible();
  const row = page.getByRole('row', { name: new RegExp(email) });
  await expect(row).toContainText('Operador');
  await expect(row).toContainText('Sim');

  // Editar: inativar
  await row.getByRole('button', { name: 'Editar' }).click();
  await dialog.getByRole('switch', { name: 'Ativo' }).click();
  await dialog.getByRole('button', { name: 'Salvar' }).click();
  await expect(toast('Usuário atualizado')).toBeVisible();
  await expect(row).toContainText('Não');

  // E-mail repetido: a API responde 409 e a mensagem aparece num toast
  await page.getByRole('button', { name: 'Novo usuário' }).click();
  await dialog.getByLabel('Nome').fill('Caio de novo');
  await dialog.getByLabel('E-mail').fill(email);
  await dialog.getByLabel('Senha').fill('senha-forte-2');
  await dialog.getByRole('button', { name: 'Salvar' }).click();
  await expect(toast('Já existe um usuário com este e-mail')).toBeVisible();
});
