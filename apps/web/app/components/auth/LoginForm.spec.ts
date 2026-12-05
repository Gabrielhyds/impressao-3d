import { mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import LoginForm from './LoginForm.vue';

describe('LoginForm', () => {
  it('mostra erro de e-mail inválido e não emite submit', async () => {
    const w = await mountSuspended(LoginForm);
    await w.find('input[name="email"]').setValue('nao-e-email');
    await w.find('input[name="password"]').setValue('senha-forte-1');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.text()).toContain('E-mail inválido');
    expect(w.emitted('submit')).toBeUndefined();
  });

  it('mostra erro de senha curta', async () => {
    const w = await mountSuspended(LoginForm);
    await w.find('input[name="email"]').setValue('ana@exemplo.com');
    await w.find('input[name="password"]').setValue('1234567');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.text()).toContain('A senha precisa ter entre 8 e 128 caracteres');
    expect(w.emitted('submit')).toBeUndefined();
  });

  it('emite submit com o e-mail normalizado', async () => {
    const w = await mountSuspended(LoginForm);
    await w.find('input[name="email"]').setValue('  Ana@Exemplo.com ');
    await w.find('input[name="password"]').setValue('senha-forte-1');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.emitted('submit')?.[0]?.[0]).toEqual({
      email: 'ana@exemplo.com',
      password: 'senha-forte-1',
    });
  });

  it('exibe a mensagem de erro recebida por prop', async () => {
    const w = await mountSuspended(LoginForm, { props: { error: 'E-mail ou senha inválidos' } });
    expect(w.text()).toContain('E-mail ou senha inválidos');
  });
});
