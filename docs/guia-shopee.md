# Guia da Shopee: o que fazer desde já

A integração com a Shopee (receber pedidos, baixar estoque, criar anúncios) chega nas **fases 4 e
5** do projeto. O que atrasa não é o código: é a aprovação da conta de desenvolvedor, que a Shopee
analisa manualmente e pode levar semanas. Por isso o cadastro é a tarefa do dono na fase 0.

As exigências e as telas da Shopee mudam com frequência; o que está abaixo é o caminho conhecido
em 2026. Confira sempre na página oficial e anote o que mudou.

## Checklist

- [ ] **1. Criar o login na Shopee Open Platform.** Acesse <https://open.shopee.com> e entre com a
      conta que administra a loja (a mesma do Seller Centre).
- [ ] **2. Pedir a conta de desenvolvedor do tipo vendedor (_seller_).** A Shopee costuma pedir, no
      Brasil: CNPJ ativo, Inscrição Estadual, razão social igual à do cadastro da loja e uma loja em
      atividade (com venda recente, normalmente nos últimos 30 dias). Tenha esses documentos à mão e
      acompanhe o e-mail: eles podem pedir complementos.
- [ ] **3. Depois de aprovada, criar um app (API v2).** Dê um nome simples (ex.: `Esteira 3D`) e
      marque as permissões de **pedidos, produtos, logística e loja**. Se aparecer a pergunta sobre
      o tipo de app, é um app para a própria loja, não um serviço para terceiros.
- [ ] **4. Anotar as credenciais de _sandbox_ (ambiente de teste).** O app tem um `partner_id` e um
      `partner_key` de sandbox e outros de produção. Os de sandbox servem para desenvolver sem tocar
      na loja de verdade; crie também uma **loja de teste** no sandbox, como a plataforma indica.
- [ ] **5. Registrar os endereços que o sistema vai usar.** Quando a Shopee pedir as URLs de
      _redirect_ (autorização) e de _webhook_ (notificações), use:
  - redirecionamento: `https://SEU-DOMINIO/api/v1/shopee/callback`
  - webhook: `https://SEU-DOMINIO/api/v1/webhooks/shopee`

  Troque `SEU-DOMINIO` pelo domínio do sistema. Esses caminhos ainda não respondem; passam a
  responder na fase 4, mas já podem ficar cadastrados.

- [ ] **6. Guardar as credenciais fora do repositório.** `partner_id` e `partner_key` (sandbox e
      produção) vão num gerenciador de senhas. Nunca em issue, commit, chat ou e-mail. Na fase 4
      eles entram no `.env` do servidor, em variáveis que serão documentadas no `.env.example`.
- [ ] **7. Quando a produção for liberada, repetir o passo 4 para as credenciais de produção** e
      verificar se o app foi aprovado para a loja real (há uma etapa separada de revisão).

## Enquanto a aprovação não vem

- O sistema funciona sem a API: a partir da fase 2, os pedidos da Shopee entram por planilha
  (export de "Meus Pedidos" do Seller Centre) e a baixa de estoque acontece do mesmo jeito.
- Para a fase 2, será preciso um export de pedidos e um de produtos do Seller Centre, anonimizados
  (sem nome, endereço nem telefone de cliente), para o formato das planilhas ser descoberto a partir
  de arquivos reais.
- Confira as taxas atuais da Shopee na Central do Vendedor: o precificador nasce com as faixas
  conhecidas, mas elas são editáveis e precisam bater com o que a sua loja paga.
