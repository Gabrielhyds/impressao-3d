import { mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import SetupForm from './SetupForm.vue';

describe('SetupForm', () => {
  it('mostra nome, e-mail e senha e emite os dados validados', async () => {
    const w = await mountSuspended(SetupForm);
    await w.find('input[name="name"]').setValue('Dona');
    await w.find('input[name="email"]').setValue(' Dona@Exemplo.com ');
    await w.find('input[name="password"]').setValue('senha-forte-9');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.emitted('submit')?.[0]?.[0]).toEqual({
      name: 'Dona',
      email: 'dona@exemplo.com',
      password: 'senha-forte-9',
    });
  });

  it('senha curta não emite e mostra erro', async () => {
    const w = await mountSuspended(SetupForm);
    await w.find('input[name="name"]').setValue('Dona');
    await w.find('input[name="email"]').setValue('dona@exemplo.com');
    await w.find('input[name="password"]').setValue('curta');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.text()).toContain('A senha precisa ter entre 8 e 128 caracteres');
    expect(w.emitted('submit')).toBeUndefined();
  });

  it('com codeRequired mostra o campo do código e o envia', async () => {
    const w = await mountSuspended(SetupForm, { props: { codeRequired: true } });
    await w.find('input[name="name"]').setValue('Dona');
    await w.find('input[name="email"]').setValue('dona@exemplo.com');
    await w.find('input[name="password"]').setValue('senha-forte-9');
    await w.find('input[name="code"]').setValue('abcde-fghjk');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.text()).toContain('Código de primeiro acesso');
    expect(w.emitted('submit')?.[0]?.[0]).toMatchObject({ code: 'abcde-fghjk' });
  });

  it('sem codeRequired não mostra o campo do código', async () => {
    const w = await mountSuspended(SetupForm, { props: { codeRequired: false } });
    expect(w.find('input[name="code"]').exists()).toBe(false);
  });

  it('mostra a mensagem de erro recebida', async () => {
    const w = await mountSuspended(SetupForm, {
      props: { error: 'O primeiro administrador já foi criado. Entre com a sua conta.' },
    });
    expect(w.text()).toContain('O primeiro administrador já foi criado');
  });
});
