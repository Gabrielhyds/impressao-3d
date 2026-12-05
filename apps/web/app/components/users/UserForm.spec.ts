import type { UserDto } from '@esteira/shared';
import { mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import UserForm from './UserForm.vue';

const ana: UserDto = {
  id: '0193e5f0-0000-7000-8000-000000000001',
  name: 'Ana',
  email: 'ana@exemplo.com',
  role: 'ADMIN',
  active: true,
  createdAt: '2026-12-05T12:00:00.000Z',
};

describe('UserForm', () => {
  it('no modo create exibe senha e e-mail editáveis', async () => {
    const w = await mountSuspended(UserForm, { props: { mode: 'create' } });
    expect(w.find('input[name="password"]').exists()).toBe(true);
    expect(w.find('input[name="email"]').attributes('disabled')).toBeUndefined();
  });

  it('no modo create emite os dados validados, com perfil Operador por padrão', async () => {
    const w = await mountSuspended(UserForm, { props: { mode: 'create' } });
    await w.find('input[name="name"]').setValue('Caio');
    await w.find('input[name="email"]').setValue('  Caio@Exemplo.com ');
    await w.find('input[name="password"]').setValue('senha-forte-2');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.emitted('submit')?.[0]?.[0]).toEqual({
      name: 'Caio',
      email: 'caio@exemplo.com',
      password: 'senha-forte-2',
      role: 'OPERATOR',
    });
  });

  it('no modo create mostra o erro de senha curta e não emite', async () => {
    const w = await mountSuspended(UserForm, { props: { mode: 'create' } });
    await w.find('input[name="name"]').setValue('Caio');
    await w.find('input[name="email"]').setValue('caio@exemplo.com');
    await w.find('input[name="password"]').setValue('1234567');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.text()).toContain('A senha precisa ter entre 8 e 128 caracteres');
    expect(w.emitted('submit')).toBeUndefined();
  });

  it('no modo edit não permite mudar o e-mail e mostra o interruptor Ativo', async () => {
    const w = await mountSuspended(UserForm, { props: { mode: 'edit', user: ana } });
    expect(w.find('input[name="email"]').attributes('disabled')).toBeDefined();
    expect(w.text()).toContain('Ativo');
    expect(w.text()).toContain('Nova senha');
  });

  it('no modo edit emite só o que mudou', async () => {
    const w = await mountSuspended(UserForm, { props: { mode: 'edit', user: ana } });
    await w.find('input[name="name"]').setValue('Ana Paula');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.emitted('submit')?.[0]?.[0]).toEqual({ name: 'Ana Paula' });
  });

  it('no modo edit a nova senha entra só quando preenchida, e é validada', async () => {
    const w = await mountSuspended(UserForm, { props: { mode: 'edit', user: ana } });
    await w.find('input[name="password"]').setValue('curta');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.text()).toContain('A senha precisa ter entre 8 e 128 caracteres');
    expect(w.emitted('submit')).toBeUndefined();

    await w.find('input[name="password"]').setValue('nova-senha-123');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.emitted('submit')?.[0]?.[0]).toEqual({ password: 'nova-senha-123' });
  });
});
