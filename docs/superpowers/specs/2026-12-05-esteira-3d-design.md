# Esteira 3D — Documento de design

| | |
|---|---|
| Data | 2026-12-05 |
| Status | Rascunho para aprovação, revisão 2 (incorpora a revisão do construtor independente e os apontamentos do Codex no PR #1) |
| Repositório | github.com/Gabrielhyds/impressao-3d (público) |
| Stack definida pelo dono | Docker, TypeScript, NestJS, Nuxt, PostgreSQL, Redis |

"Esteira" é o nome provisório do sistema (vem de "esteira do negócio", como o dono descreveu). O nome do negócio em si é configurável e aparece na vitrine; o nome do software pode mudar sem afetar o desenho.

---

## 1. Intenção e porquê

Uma pequena empresa de impressão 3D vende produtos montados a partir de peças impressas e insumos comprados: chaveiros com argola, kits de imãs com etiqueta adesiva, etc. Hoje a dor principal é **controle de insumos**: argolas, imãs, folhas de etiqueta acabam sem aviso, e ninguém sabe quanto de cada coisa cada venda consome. A segunda dor é **precificar** corretamente em marketplaces com taxas diferentes e mutáveis. A terceira é **anunciar na Shopee**, hoje feito à mão, item a item, numa interface considerada pior do que poderia ser.

O sistema existe para que **cada venda dê baixa sozinha nos insumos**, para que **o preço saia certo em qualquer canal** e para que **anunciar na Shopee seja mais simples do que na própria Shopee**. Além disso, uma **vitrine pública** no domínio próprio serve para mandar o link do catálogo a clientes em potencial.

O código será público, sob licença, para a comunidade de pequenos fabricantes 3D no Brasil.

## 2. Objetivos, não-objetivos e anti-objetivos

### Objetivos (o que o sistema faz)

1. Cadastrar insumos com unidade, estoque, custo médio e estoque mínimo; registrar entradas (compras), ajustes e perdas; alertar quando faltar.
2. Cadastrar produtos (com variações, por exemplo cor) e sua **ficha de materiais**: o que e quanto cada unidade consome, incluindo filamento em gramas.
3. Dar **baixa automática** nos insumos quando uma venda é confirmada, venha ela da Shopee, de planilha importada ou de registro manual.
4. Calcular o **custo unitário** de cada produto e o **preço sugerido por canal**, com regras de taxa configuráveis (faixas de preço, percentual mais valor fixo, imposto, frete, margem).
5. Publicar uma **vitrine pública** no domínio do dono, com produtos escolhidos, fotos, preço e botão de WhatsApp.
6. Integrar com a **Shopee Open Platform**: conectar a loja, vincular anúncios já existentes aos produtos, receber pedidos e dar baixa, sincronizar estoque, e criar anúncios individualmente e em massa a partir dos produtos cadastrados.
7. Funcionar inteiro **sem a Shopee** enquanto a aprovação do app não vem, com plano B por planilhas.
8. Rodar numa **VPS única** (Hostinger) com Docker Compose, HTTPS automático e backup diário.
9. Ser **instalável por outra pessoa** a partir do repositório público, com documentação em português.

### Não-objetivos (fora de escopo, ao menos agora)

- Emissão de nota fiscal, financeiro, contas a pagar/receber.
- Carrinho, pagamento ou checkout na vitrine. A vitrine é catálogo; a venda fecha no WhatsApp ou na Shopee.
- Integração via API com outros marketplaces (Mercado Livre, Elo7, Amazon). Eles entram só como **canais no precificador** e como origem de **vendas manuais**.
- Multi-loja / multi-empresa / SaaS. É um sistema para um negócio por instalação (vários usuários do mesmo negócio, sim).
- Controle de impressoras, fila de impressão, fatiamento, OctoPrint/Klipper.
- Estoque de **peças impressas prontas** e registro de **levas de produção**. Decisão do dono: começar com baixa de insumos na venda. O modelo de dados deixa a porta aberta (ver §6.7), mas não se constrói agora.
- Aplicativo nativo. O painel é web responsivo.

### Anti-objetivos (o que tornaria o projeto um fracasso mesmo funcionando)

- Um fluxo de anúncio **mais burocrático** que o da própria Shopee.
- Um sistema **inútil sem a aprovação da Shopee**.
- Um repositório público que **vaze credenciais** ou dados de clientes.
- Dependência de serviço pago de terceiros para funcionar (além da VPS e do domínio).
- Estoque que "mente": movimentos sem rastro, saldos que não batem com os movimentos.

## 3. Restrições

- **Repositório público desde o primeiro dia.** Nenhum segredo, token ou dado de cliente entra no git. Tudo via variáveis de ambiente e volumes.
- **Stack fixada:** Docker, TypeScript, NestJS (API), Nuxt (web), PostgreSQL, Redis. O resto é escolha do construtor dentro dessas linhas.
- **Uma VPS**, mantida por uma pessoa. Simplicidade operacional vale mais que elegância arquitetural.
- **Shopee Open Platform** no tipo "vendedor" exige CNPJ ativo, Inscrição Estadual, razão social e uma venda concluída nos últimos 30 dias; a aprovação do app é da Shopee e o prazo não é nosso. A URL de callback e a de webhook precisam de HTTPS válido.
- **Contexto brasileiro:** interface em pt-BR, moeda BRL, taxas da Shopee BR como padrão inicial, mas tudo editável.
- **Taxas da Shopee mudaram em 2026** para faixas de preço (percentual mais valor fixo por item, sem teto). O precificador precisa modelar faixas, não um percentual único.

## 4. Abordagens consideradas

A stack veio do dono; o que restou decidir foi a **forma** do sistema.

| | A. Uma API + um app Nuxt | B. Uma API + dois apps Nuxt | C. Vitrine estática regenerada | D. Só Nuxt (sem Nest) |
|---|---|---|---|---|
| Descrição | NestJS em `apps/api`; um Nuxt em `apps/web` que serve a vitrine em `/` (SSR com cache) e o painel em `/app` (modo SPA por regra de rota) | NestJS + Nuxt do painel + Nuxt da vitrine, três containers | Painel Nuxt; vitrine gerada como HTML estático a cada mudança de catálogo | Tudo em rotas de servidor do Nuxt |
| Prós | Um deploy, um domínio, tipos e componentes compartilhados, menos peças para uma pessoa manter | Separação total; vitrine levíssima; cada app evolui sozinho | Vitrine quase gratuita de servir | Menos código |
| Contras | Um build para duas coisas; bug no painel pode derrubar o deploy da vitrine | Mais um container, configuração duplicada, mais manutenção | Pipeline de publicação, atraso entre mudar e aparecer, mais peças | Contraria a stack pedida; filas, webhooks e workers ficam desajeitados |
| Decisão | **Escolhida** | Reserva: o monorepo permite separar depois se a vitrine crescer | Descartada | Descartada |

**Por que A:** o dono pediu simplicidade operacional e é o único mantenedor. O Nuxt resolve o maior contra de A com *route rules*: o painel roda como SPA (sem SSR) e a vitrine como SSR com cache curto, dentro do mesmo app. Se um dia a vitrine precisar de deploy independente, ela vira um segundo app no mesmo monorepo sem reescrever nada.

**Worker de filas:** a API e o processador de filas (BullMQ sobre Redis) são o **mesmo código e a mesma imagem**, com um papel escolhido por variável de ambiente (`APP_ROLE=all|api|worker`). O compose padrão roda `all` num container só; se a VPS sofrer, separa-se em dois sem mudar código.

## 5. Visão geral

```
                      Internet
                         │
                 ┌───────▼────────┐  HTTPS automático (Let's Encrypt)
                 │     Caddy      │  seu-dominio.com.br
                 └──┬─────────┬───┘
     /api/*  ───────┘         └─────── /* (vitrine) e /app/* (painel)
          │                                  │
  ┌───────▼────────┐                 ┌───────▼────────┐
  │  apps/api      │  REST /api/v1   │  apps/web      │
  │  NestJS        │◄────────────────│  Nuxt          │
  │  + BullMQ      │                 │  SSR vitrine   │
  │  + webhooks    │                 │  SPA painel    │
  └──┬─────────┬───┘                 └────────────────┘
     │         │
┌────▼────┐ ┌──▼─────┐      ┌──────────────────┐
│Postgres │ │ Redis  │      │ Shopee Open      │
│ (dados) │ │(filas, │      │ Platform         │◄── jobs da fila (anúncios, estoque, tokens)
│         │ │sessões)│      │                  │──► webhook de pedidos → /api/v1/webhooks/shopee
└─────────┘ └────────┘      └──────────────────┘

packages/shared: tipos, schemas Zod, precificador e cálculo de ficha/estoque
                 (usados pela API e pelo painel, para o preço reagir ao vivo na tela)
```

Estrutura do repositório:

```
/
├─ apps/
│  ├─ api/            NestJS: módulos de domínio, REST, filas, webhooks, worker
│  └─ web/            Nuxt: vitrine (/), painel (/app), login (/app/login)
├─ packages/
│  └─ shared/         tipos, schemas Zod, precificador, cálculo de quantidade possível
├─ infra/
│  ├─ docker-compose.yml        produção na VPS
│  ├─ docker-compose.dev.yml    desenvolvimento local com hot reload
│  ├─ Caddyfile
│  └─ backup/                   script de pg_dump diário e restauração
├─ docs/                        instalação, operação, guia Shopee, specs e planos
├─ LICENSE  README.md  CONTRIBUTING.md  SECURITY.md  .env.example
```

## 6. Modelo de domínio

Convenções: identificadores no código em **inglês**, textos de interface em **pt-BR**. Valores monetários **finais** (preços, totais de venda, lucro, custo unitário de produto apresentado) em **centavos inteiros** (BIGINT). **Taxas unitárias** (custo médio por unidade de insumo, centavos por grama, tarifa por kWh, custo por hora) em `NUMERIC(18,6)` de centavos: um rolo de 1 kg a R$ 89,90 custa 8,99 centavos por grama, e arredondar isso antes de multiplicar pela ficha distorce o custo. Todo cálculo corre em decimal e arredonda **só no resultado** gravado como preço ou mostrado ao usuário. Quantidades em `NUMERIC(14,4)`; percentuais em `NUMERIC(7,4)` (0.2000 = 20%). Toda tabela tem `created_at`, `updated_at`; registros de negócio importantes têm `created_by`.

### 6.1 Insumos e estoque

**Material (insumo)**
- `name`, `code` (opcional, para busca rápida), `type` ∈ {FILAMENT, PART, PACKAGING, OTHER}, `unit` ∈ {UN, G, KG, FOLHA, M, ML, ROLO}, `track_stock` (false para cola, fita, coisas que não vale a pena controlar), `stock_qty` (cache do saldo), `min_qty`, `avg_cost` (centavos por unidade, com casas decimais), `supplier` (texto), `notes`, `active`.
- Filamento: `type=FILAMENT`, `unit=G`, com `color` e `kind` (PLA, PETG…). Um rolo de 1 kg comprado por R$ 89,90 vira uma entrada de 1000 g a 8,99 centavos/g. O painel oferece esse atalho ("comprei X rolos de Y g por R$ Z").

**StockMovement (movimentação)** — a fonte da verdade do estoque. Imutável.
- `material_id`, `type` ∈ {PURCHASE, SALE, SALE_REVERSAL, ADJUSTMENT, LOSS, IMPORT_OPENING}, `qty` (com sinal: entradas positivas, saídas negativas), `unit_cost` (centavos com casas decimais; nas entradas é o custo pago, nas saídas é o custo médio no momento), `reference_type` + `reference_id` (venda, compra, ajuste), `reason` (texto livre em ajustes/perdas), `created_by`.
- `material.stock_qty` é sempre igual à soma dos movimentos; recalculável por comando de manutenção.
- **Custo médio móvel:** a cada PURCHASE, `avg_cost = (stock_qty × avg_cost + qty × unit_cost) / (stock_qty + qty)`. Ajustes e saídas não alteram o custo médio. Se o saldo estiver negativo na hora da compra, o custo médio passa a ser o custo da compra.
- **Saldo negativo é permitido** e destacado em vermelho. Um pedido da Shopee aconteceu, goste o estoque ou não; o sistema registra e avisa, em vez de recusar.

**Purchase (compra)** — cabeçalho opcional para agrupar entradas: `supplier`, `date`, `invoice_ref`, `notes`, itens `(material_id, qty, unit_cost)`. Confirmar a compra gera um PURCHASE por item.

### 6.2 Produtos, variações e ficha de materiais

**Product (produto)**
- `name`, `slug`, `short_description`, `description` (markdown simples), `category_id` (categoria interna, livre), `tags[]`, `status` ∈ {DRAFT, ACTIVE, ARCHIVED}, `photos[]` (ordenadas, com alt), `weight_g`, `width_cm`, `height_cm`, `length_cm` (do pacote), `print_time_min`, `labor_min`, `packaging_cost` (centavos, opcional; senão usa o padrão global), `failure_rate_pct` (opcional; senão o padrão global), `days_to_ship` (prazo de postagem; impressão sob demanda costuma precisar de mais que 2 dias), `show_on_storefront`, `storefront_price_mode` ∈ {CHANNEL, MANUAL}, `storefront_manual_price`.

**Variant (variação)**
- Todo produto tem pelo menos uma variação; quando só há uma, o painel a esconde. `name` ("Vermelho", "Azul/P"), `sku` (obrigatório e único; é a **chave de ligação** com anúncios e planilhas), `attributes` (JSON `{cor: "Vermelho", tamanho: "P"}`), `is_default`, `price_override` (opcional), `stock_mode` ∈ {DERIVED, MANUAL}, `manual_stock`, `active`. O modo de estoque fica **na variação**, não no produto, porque a Shopee controla estoque por modelo (variação) e uma cor pode ser manual enquanto outra é derivada da ficha.

**BomLine (linha da ficha de materiais)**
- `product_id` **ou** `variant_id` (exatamente um), `material_id`, `qty_per_unit`, `waste_pct` (opcional, perda esperada de corte/sobra). Linhas do produto valem para todas as variações; linhas da variação se somam a elas. É assim que "Kit 3 imãs" tem imãs e etiqueta no produto e o **filamento da cor** em cada variação.
- **Quantidade efetiva** de uma linha: `qty_eff_i = qty_per_unit_i × (1 + waste_pct_i)`. É esse número, e só ele, que o custo (§6.4), a quantidade possível (§6.3) e a baixa na venda (§6.5) usam, para filamento e para componentes igualmente. Nenhum dos três cálculos pode divergir dos outros.
- Exemplo do dono: *Kit 3 imãs — Vermelho* = 3 × Imã 20 mm (produto) + 2 × Folha de etiqueta A4 (produto) + 18 g × Filamento PLA Vermelho (variação).

### 6.3 Quantidade possível (estoque derivado)

Como não há estoque de produto pronto, o "estoque" de um produto é **quantas unidades dá para montar com os insumos de agora**:

```
possivel(variacao) = min, sobre cada linha i da ficha efetiva com track_stock = true,
                     de floor( stock_qty_i / qty_eff_i )
```

Se não houver nenhuma linha rastreada, a quantidade possível é "ilimitada" e o sistema usa o `manual_stock` da variação. Esse número alimenta o painel ("dá para montar 14 kits vermelhos") e a **sincronização de estoque com a Shopee** (§8.5), onde vira `max(0, min(possível − margem_segurança, teto))`, com teto configurável (padrão 100) e margem de segurança (padrão 0). O `max(0, …)` existe porque um insumo com saldo negativo (§6.1) produz quantidade possível negativa, e a Shopee não aceita estoque negativo: o anúncio vai a zero, não a erro. `stock_mode=MANUAL` na variação ignora a ficha e usa `manual_stock`.

### 6.4 Custos e precificador

Vive em `packages/shared/pricing` como **funções puras e testadas**, usadas pela API (para salvar) e pelo painel (para reagir ao vivo enquanto o usuário digita).

**Configurações globais de custo (CostSettings)**: `energy_tariff` (centavos por kWh), `printer_power_kw` (padrão 0,12), `machine_cost_per_hour` (centavos; depreciação + manutenção), `labor_cost_per_hour` (centavos), `default_failure_rate_pct` (padrão 5%), `default_packaging_cost` (centavos).

**Custo unitário de uma variação:**

```
C_filamento   = Σ (qty_eff_i × avg_cost_i)    linhas de filamento (qty_eff em gramas, já com desperdício)
C_componentes = Σ (qty_eff_i × avg_cost_i)    demais linhas
C_energia     = (print_time_min / 60) × printer_power_kw × energy_tariff
C_maquina     = (print_time_min / 60) × machine_cost_per_hour
C_mao_de_obra = (labor_min / 60) × labor_cost_per_hour
C_embalagem   = packaging_cost do produto, ou o padrão

C = (C_filamento + C_energia + C_maquina) / (1 − falha)   ← só o que se perde quando a impressão falha
  + C_componentes + C_mao_de_obra + C_embalagem
```

O painel mostra esse detalhamento por linha para o usuário entender de onde vem o custo.

**Canal de venda (SalesChannel)**: `name`, `kind` ∈ {SHOPEE, MERCADO_LIVRE, STOREFRONT, FAIR, OTHER}, `active`, e as regras:
- `fee_tiers[]`: faixas `{min_price, max_price, pct, fixed}` em centavos e percentual. A Shopee BR de 2026 é, por exemplo, "até R$ 79,99: 20% + R$ 4,50; de R$ 80 a R$ 99,99: 14% + R$ 16" (valores de terceiros, usados só como **padrão inicial**; ver §15 sobre atualizações). Um canal simples tem uma faixa só (0 a ∞).
- `payment_pct` (taxa de pagamento, por exemplo Pix/cartão na venda direta), `extra_pct` (programas como frete grátis), `tax_pct` (imposto sobre faturamento, por exemplo alíquota do Simples), `shipping_cost` (centavos absorvidos pelo vendedor por unidade; zero se o comprador paga), `target_margin_pct` (lucro desejado como fração do **preço de venda**), `target_profit_fixed` (centavos, alternativa ou complemento), `rounding` ∈ {CENT, TENTH, NINETY} (centavo, dezena de centavo, terminar em ,90).
- Todas as taxas são por **unidade vendida**. Taxas por pedido são modeladas por unidade; o documento assume isso conscientemente.

**Preço sugerido (direto):** para cada faixa `b`:

```
P_b = (C + shipping_cost + fixed_b + target_profit_fixed)
      / (1 − pct_b − payment_pct − extra_pct − tax_pct − target_margin_pct)
```

- Denominador ≤ 0 ⇒ erro "as taxas e a margem somam 100% ou mais".
- Candidatos válidos são os `P_b` que caem dentro da própria faixa `[min_b, max_b]`. Se houver mais de um, usa-se o **menor**. Se não houver nenhum, usa-se o limite de faixa mais próximo de algum candidato e o resultado é marcado `hit_tier_boundary = true`, com a margem efetiva recalculada e exibida (a faixa de taxa pode tornar impossível atingir exatamente a margem pedida; o usuário precisa ver isso).
- Depois aplica-se `rounding` **para cima** e recalcula-se a margem efetiva com o preço arredondado.

**Preço praticado (inverso):** dado um preço `P`, encontra-se a faixa por `P`, calcula-se `taxas = pct_b × P + fixed_b + (payment_pct + extra_pct) × P`, `imposto = tax_pct × P`, `lucro = P − C − shipping_cost − taxas − imposto`, `margem = lucro / P`, `markup = lucro / C`. Também o **preço de equilíbrio** (lucro zero) por canal.

**ChannelPrice (preço por produto × canal):** `variant_id`, `channel_id`, `price` (o praticado, editável), `suggested_price`, `cost_snapshot`, `margin_pct_snapshot`, `computed_at`. Quando o custo da variação muda (compra com outro preço, ficha editada), o painel marca o preço como **desatualizado** e oferece recalcular; nada muda sozinho no que está publicado.

### 6.5 Vendas e baixa automática

**Sale (venda)**
- `channel_id`, `source` ∈ {MANUAL, SHOPEE, SPREADSHEET}, `external_ref` (na Shopee, o `order_sn`; único por canal), `external_status` (texto bruto do canal), `status` ∈ {PENDING, CONFIRMED, CANCELLED}, `customer_label` (nome/apelido, opcional, sem dados sensíveis além do necessário), `sold_at`, `notes`, `fees_snapshot` (centavos, quando conhecido), itens `(variant_id, qty, unit_price)`. Itens sem variação conhecida (anúncio não vinculado) ficam com `variant_id = null` e `unmapped_label`, e a venda fica **PENDING de mapeamento**, visível num alerta.
- **Confirmar** uma venda gera, para cada item, para cada linha da ficha efetiva, um movimento SALE de `−(qty_per_unit × (1 + waste) × qty)`, com `reference = sale`. Idempotente: uma venda confirmada não gera baixa duas vezes.
- **Cancelar** uma venda confirmada gera movimentos SALE_REVERSAL que espelham a baixa, **desde que o pedido nunca tenha sido enviado**. Cancelamento depois do envio é devolução: a venda fica CANCELLED sem estorno automático e entra num alerta ("devolução: o material voltou?") para o usuário registrar um ajuste se fizer sentido. A mesma regra vale para vendas manuais e para a Shopee (§8.4).
- **Venda manual:** tela rápida (canal, itens por busca, quantidade, preço pré-preenchido do ChannelPrice). Serve para feira, WhatsApp, Mercado Livre e qualquer canal sem integração.
- **Importação por planilha** (plano B da Shopee, §8.1): o usuário sobe o arquivo exportado de "Meus Pedidos" da Shopee; o sistema casa cada linha com uma variação, cria vendas com `source=SPREADSHEET` e `external_ref=order_sn`, ignora pedidos já importados, e lista o que não casou para mapeamento manual.
- **Memória de mapeamento (`ExternalItemMap`)**: por canal, guarda a ligação entre um identificador externo e a variação interna. O identificador é o id do item/modelo quando existe (API) ou o par "nome do produto + nome da variação" quando só há planilha. A ordem de casamento é: SKU do vendedor igual a `variant.sku` → `ExternalItemMap` → sugestão por semelhança de nome (o usuário confirma) → manual. Toda confirmação manual alimenta a memória, de modo que **o mapeamento se faz uma vez**, mesmo em lojas cujos anúncios não têm SKU preenchido. A mesma tabela serve ao vínculo de anúncios pela API (§8.3).

### 6.6 Usuários

`User`: `name`, `email`, `password_hash` (argon2), `role` ∈ {ADMIN, OPERATOR}, `active`. OPERATOR registra vendas, compras e ajustes e vê tudo; ADMIN também edita produtos, preços, canais, configurações e a conexão Shopee. O primeiro ADMIN é criado por comando (`pnpm --filter api cli create-admin`) ou por variáveis de ambiente no primeiro boot.

### 6.7 Porta aberta para o futuro (não construir agora)

Para um dia controlar peças impressas prontas e levas de produção, bastará: um tipo de movimento PRODUCTION nos insumos, uma tabela de estoque de variação pronta, e uma regra de baixa na venda que prefira peça pronta a insumo. Nada no desenho atual impede isso; nada nele deve antecipar isso além de manter o `StockMovement` genérico (`reference_type` livre).

## 7. Vitrine pública

- Rotas: `/` (destaques e categorias), `/produtos` (lista com filtro por categoria e busca), `/produtos/[slug]` (fotos, descrição, variações, preço ou "consultar", botão de WhatsApp com mensagem pronta: "Olá! Tenho interesse em *Kit 3 imãs — Vermelho* (link)"), `/c/[slug]` (**coleção**: um conjunto curado de produtos com link próprio, para mandar a um cliente específico, por exemplo uma escola).
- Preço exibido: o `ChannelPrice` do canal STOREFRONT, ou o manual, ou oculto ("sob consulta"), conforme `storefront_price_mode`.
- Aparência configurável no painel: nome do negócio, logo, cor primária, WhatsApp, Instagram, texto "sobre", rodapé. Sem editor visual; é um formulário.
- SSR com cache curto (60 s) e invalidação ao salvar produto; metadados Open Graph por produto; `sitemap.xml`; imagens redimensionadas (sharp) em tamanhos fixos.
- **Zero formulários** na vitrine. Sem contato por e-mail, sem comentários. Nenhum endpoint público de escrita, logo nada para spam atacar.
- Responsiva; a maioria dos clientes abre pelo celular, vindo do WhatsApp.

Esboço da página de produto (celular):

```
┌──────────────────────────────┐
│ [logo]  Nome do Negócio      │
├──────────────────────────────┤
│  ┌────────────────────────┐  │
│  │        foto 1/4        │  │
│  └────────────────────────┘  │
│  Kit 3 imãs de geladeira     │
│  R$ 34,90                    │
│  Cor: (Vermelho) Azul  Preto │
│  Imãs impressos em PLA, com  │
│  etiqueta personalizada...   │
│  ┌────────────────────────┐  │
│  │  💬 Pedir pelo WhatsApp │  │
│  └────────────────────────┘  │
│  Entrega: postagem em 3 dias │
└──────────────────────────────┘
```

## 8. Integração Shopee

### 8.1 Pré-requisitos e plano B

- O dono precisa criar a conta de desenvolvedor na Shopee Open Platform (tipo **vendedor**: CNPJ, Inscrição Estadual, razão social, uma venda nos últimos 30 dias), criar um app API v2 e aguardar aprovação. **Isso deve ser iniciado já**, em paralelo ao desenvolvimento, porque é o caminho crítico mais longo. Entra como **ação do dono na fase 0**: criar o login na Open Platform, pedir a conta de desenvolvedor tipo vendedor, criar o app API v2 e obter as credenciais de **sandbox** (`partner_id`/`partner_key` de teste e loja de teste). Se a liberação para produção exigir a integração já funcionando no sandbox, a fase 4 passa à frente da fase 3 (vitrine) para o relógio da revisão começar antes; a ordem dessas duas fases é decidida quando a resposta da Shopee chegar.
- Até a aprovação, e para sempre como alternativa, o sistema oferece: **importação de pedidos por planilha** (§6.5) e **exportação de anúncios em planilha** (§8.6, com as colunas do nosso modelo prontas para colar na planilha de upload em massa da Shopee).
- Ambiente de testes: a Shopee oferece um sandbox com loja de teste; além dele, o repositório inclui um **simulador local da Shopee** (`apps/api/test/shopee-mock`), um servidor mínimo que responde aos endpoints usados e dispara webhooks, para que qualquer contribuidor desenvolva e teste sem conta na Shopee.

### 8.2 Cliente, conexão e tokens

- `ShopeeClient` (módulo Nest): assinatura HMAC-SHA256 de `partner_id + path + timestamp [+ access_token + shop_id]` com a `partner_key`; URL base configurável (produção `https://partner.shopeemobile.com`, sandbox `https://partner.test-stable.shopeemobile.com`); tratamento uniforme de erros; retry com backoff para limite de requisições.
- Fluxo de conexão: o ADMIN clica "Conectar loja" → redireciona para `/api/v2/shop/auth_partner` → a Shopee volta para `/api/v1/shopee/callback?code&shop_id` → `auth/token/get` → salva `ShopeeConnection` (`shop_id`, `access_token`, `refresh_token`, `expires_at`, `region`), **tokens cifrados em repouso** (AES-256-GCM com `APP_ENCRYPTION_KEY` do ambiente).
- Access token expira em cerca de 4 h e o refresh em cerca de 30 dias; um job recorrente renova com folga e alerta no painel se a renovação falhar (loja precisa reautorizar).
- `partner_id` e `partner_key` vêm **só** do ambiente. O painel nunca os exibe.
- Endpoints usados (API v2; nomes a confirmar na documentação oficial durante a implementação): `shop/get_shop_info`, `product/get_category`, `product/get_attribute_tree`, `product/get_brand_list`, `product/category_recommend`, `product/get_item_limit`, `logistics/get_channel_list`, `media_space/upload_image`, `product/add_item`, `product/init_tier_variation`, `product/update_tier_variation`, `product/add_model`, `product/update_price`, `product/update_stock`, `product/get_item_list`, `product/get_item_base_info`, `product/get_model_list`, `product/unlist_item`, `order/get_order_list`, `order/get_order_detail`.

### 8.3 Vincular anúncios já existentes

O dono já vende na Shopee, então a primeira coisa útil após conectar é **importar os anúncios atuais** e ligá-los aos produtos:
- Job "Importar anúncios" lê `get_item_list` + `get_item_base_info` + `get_model_list` e cria `Listing`/`ListingVariant` com `origin=IMPORTED`.
- Tela de vínculo: lista cada anúncio/variação importado com sugestão automática por **SKU igual** e por nome parecido; o usuário confirma, escolhe outro produto ou cria o produto a partir do anúncio (pré-preenchendo nome, fotos, descrição e preço; a ficha de materiais fica para ele preencher).
- Só anúncios vinculados geram baixa automática. Pedidos com itens não vinculados viram vendas PENDING com alerta (§6.5).

**Listing (anúncio)**: `channel_id` (o canal Shopee), `product_id`, `external_item_id`, `status` ∈ {DRAFT, PUBLISHING, ACTIVE, UNLISTED, ERROR}, `origin` ∈ {IMPORTED, CREATED}, `payload` (último JSON enviado/recebido: título, descrição, categoria, atributos, logística, imagens), `sync_stock` (bool; **nasce desligado** em anúncios importados e ligado nos criados pelo sistema; só pode ser ligado quando toda variação do anúncio tem ficha com ao menos uma linha rastreada ou `stock_mode=MANUAL`, para nunca zerar o estoque na Shopee por causa de uma ficha ainda incompleta), `last_synced_at`, `last_error`. **ListingVariant**: `listing_id`, `variant_id`, `external_model_id`, `external_sku`, `last_price_pushed`, `last_stock_pushed`.

### 8.4 Pedidos → vendas → baixa

- Endpoint público `POST /api/v1/webhooks/shopee`: valida a assinatura do cabeçalho `Authorization` (HMAC-SHA256 de `url|corpo` com a `partner_key`), responde 200 imediatamente e enfileira o evento bruto (`ShopeeWebhookEvent`, guardado para auditoria e reprocessamento).
- O job lê `order/get_order_detail`, faz **upsert** de `Sale` por `external_ref=order_sn`, mapeia itens por `external_model_id`/`external_item_id` → `variant`, e aplica a transição:
  - status da Shopee ∈ `decrement_statuses` (padrão: `READY_TO_SHIP`, `PROCESSED`, `SHIPPED`, `COMPLETED`) e venda ainda não confirmada ⇒ **CONFIRMED + baixa**;
  - status `CANCELLED` e venda confirmada ⇒ **CANCELLED + estorno**, se o pedido nunca passou por `SHIPPED`/`COMPLETED`; se já tinha sido enviado, **CANCELLED sem estorno** e alerta de devolução (§6.5);
  - `UNPAID` ⇒ fica PENDING (Pix e boleto podem nunca ser pagos);
  - qualquer outro ⇒ só atualiza `external_status`.
- **Reconciliação**: a cada 15 min um job chama `order/get_order_list` por `update_time` desde a última sincronização e aplica a mesma lógica, para cobrir webhooks perdidos. A idempotência é por `order_sn` + estado da venda; reprocessar nunca dá baixa dupla.
- A "data da venda" é a de criação do pedido na Shopee; a da baixa é a do movimento.

### 8.5 Sincronização de estoque e preço

- Sempre que a **quantidade possível** de uma variação muda (venda, compra, ajuste, ficha editada), um job com *debounce* de alguns segundos recalcula e chama `update_stock` para cada `ListingVariant` ativo com `sync_stock=true`, enviando `max(0, min(possível − margem_segurança, teto))` (§6.3). Jobs iguais na fila são colapsados por variação.
- Preço **nunca** é enviado sozinho. Na tela do precificador há o botão "Atualizar preço na Shopee" por anúncio ou em lote, que chama `update_price` com o preço praticado do canal.

### 8.6 Criação de anúncios: individual, com modelos, em massa

O que torna isto "mais simples que a Shopee" são três coisas: tudo já vem **pré-preenchido do produto**, o que se repete fica num **modelo de anúncio**, e a criação em massa é **uma tabela de revisão** em vez de N formulários.

**ListingTemplate (modelo de anúncio)**: `name` ("Chaveiros", "Imãs"), `category_id` da Shopee, `attributes` (respostas aos atributos obrigatórios da categoria), `brand` (ou "Sem marca"), `logistics` (canais habilitados), `days_to_ship` padrão, `condition=NEW`, `title_template` ("{nome} — {cor} | Impressão 3D"), `description_template` (com `{descricao}`, `{nome}`, `{cor}`, blocos fixos de garantia/prazo).

**Individual (assistente de 3 passos):**
1. Produto e variações a incluir (as variações viram *tier variation* "Cor"; até 2 níveis de atributos, como a Shopee permite).
2. Modelo (ou categoria avulsa, com "sugerir categoria" via `category_recommend`) + revisão dos atributos obrigatórios da categoria, carregados do cache de `get_attribute_tree`.
3. Revisão: título (contador de caracteres contra `get_item_limit`), descrição, fotos (reordenar, até 9, redimensionadas para o padrão da Shopee), preço por variação (do ChannelPrice do canal Shopee, editável), estoque por variação (quantidade possível, editável), peso/dimensões, prazo de postagem, logística. Botão "Publicar" cria um `Listing` DRAFT→PUBLISHING e enfileira o job.

**Em massa:** seleciona N produtos na lista → escolhe o modelo (pode ser por categoria interna: "tudo que é chaveiro usa o modelo Chaveiros") → tabela com uma linha por produto mostrando título gerado, categoria, preço, estoque, fotos (contagem) e um semáforo de validação (falta foto, título longo, atributo obrigatório vazio, sem preço no canal) → correções inline → "Publicar N anúncios". Um job por anúncio, concorrência baixa, progresso na tela (consulta a cada 2 s), erros por linha com "corrigir e tentar de novo". Nada é publicado enquanto o semáforo da linha estiver vermelho.

**Job de publicação:** sobe imagens (`media_space/upload_image`, com cache por hash para não reenviar a mesma foto), `add_item` com a primeira variação como base ou com `init_tier_variation` quando há variações, grava `external_item_id`/`external_model_id`, define `item_sku`/`model_sku` = `variant.sku`, e marca ACTIVE ou ERROR com a mensagem traduzida.

**Exportação em planilha (plano B):** a mesma tabela de revisão pode ser baixada como `.xlsx` com as colunas do nosso modelo, para o usuário colar na planilha de upload em massa da própria Shopee enquanto o app não está aprovado.

### 8.7 Resiliência

- Toda chamada à Shopee passa pela fila BullMQ com concorrência 2, retry exponencial (até 5 tentativas) e **DLQ** visível no painel ("Falhas de sincronização") com botão de reprocessar.
- Eventos de webhook são persistidos antes de processar; reprocessar é sempre possível.
- Idempotência: `order_sn` nas vendas, `external_item_id` nos anúncios, hash nas imagens, colapso de jobs de estoque por variação.
- Caches locais de categorias, atributos, marcas e canais logísticos, renovados a cada 7 dias ou sob demanda.

## 9. Painel: telas principais

Menu: **Início** · Insumos · Compras · Produtos · Precificador · Vendas · Vitrine · Shopee · Configurações.

- **Início:** insumos abaixo do mínimo (com "quanto comprar" para voltar ao mínimo), vendas pendentes de mapeamento, pedidos Shopee a enviar, falhas de sincronização, alertas de devolução, vendas dos últimos 7 dias. Os mesmos alertas podem sair por **Telegram** (bot gratuito, opcional, fase 6) como resumo diário e aviso imediato de insumo abaixo do mínimo, porque um aviso que só aparece quando se abre o painel repete o problema atual de "acabou sem avisar".
- **Insumos:** lista com saldo, mínimo, custo médio, "dias de cobertura" (saldo ÷ consumo médio diário dos últimos 30 dias); ações rápidas: entrada, ajuste, perda; histórico de movimentos por insumo.
- **Produtos:** lista com quantidade possível por variação, preço por canal, situação na vitrine e na Shopee; edição com abas *Dados*, *Fotos*, *Variações*, *Ficha de materiais*, *Canais*.
- **Precificador:** produto/variação à esquerda com o detalhamento do custo; à direita uma linha por canal:

```
┌────────────────────────────────────────────────────────────────────────┐
│ Kit 3 imãs — Vermelho              Custo unitário: R$ 9,42  [detalhes] │
├──────────────┬──────────┬────────────┬─────────────┬────────┬──────────┤
│ Canal        │ Sugerido │ Equilíbrio │ Praticado   │ Margem │ Lucro    │
├──────────────┼──────────┼────────────┼─────────────┼────────┼──────────┤
│ Shopee       │ R$ 34,90 │ R$ 17,40   │ [R$ 32,90]  │ 24,1%  │ R$ 7,93  │
│ Vitrine      │ R$ 24,90 │ R$ 9,80    │ [R$ 24,90]  │ 40,0%  │ R$ 9,96  │
│ Feira        │ R$ 22,90 │ R$ 9,42    │ [R$ 20,00]  │ 52,9%  │ R$10,58  │
└──────────────┴──────────┴────────────┴─────────────┴────────┴──────────┘
  ⚠ Shopee: a margem pedida (30%) cai numa faixa de taxa diferente; preço ajustado ao limite da faixa.
```

- **Vendas:** lista com origem, canal, status, itens; botão "Nova venda"; "Importar planilha da Shopee"; detalhes mostram os movimentos gerados.
- **Vitrine:** quais produtos aparecem, destaques, coleções, aparência, prévia.
- **Shopee:** conexão (status do token), importar/vincular anúncios, anúncios (lista com status, erro, sincronizar estoque sim/não), modelos de anúncio, publicar em massa, falhas de sincronização.
- **Configurações:** negócio, custos, canais e taxas, usuários, backups (status do último), preferências de estoque (teto e margem para Shopee, status que dão baixa).

Interface em pt-BR, responsiva (celular funciona para registrar venda e entrada; cadastro completo é melhor no computador).

## 10. Autenticação e segurança

- Sessões em cookie `HttpOnly; Secure; SameSite=Lax`, guardadas no Redis; verificação de `Origin` nas requisições mutáveis; limite de tentativas no login.
- Senhas com argon2id. Sem recuperação por e-mail no MVP (não há servidor de e-mail); um ADMIN redefine a senha de outro usuário, e um comando de CLI redefine a do ADMIN.
- Segredos só por ambiente: `DATABASE_URL`, `REDIS_URL`, `SESSION_SECRET`, `APP_ENCRYPTION_KEY`, `SHOPEE_PARTNER_ID`, `SHOPEE_PARTNER_KEY`, `SHOPEE_BASE_URL`, `PUBLIC_URL`. `.env.example` documenta todos; `.env` está no `.gitignore` e um *pre-commit* (gitleaks) bloqueia vazamento acidental.
- Tokens da Shopee cifrados em repouso; webhook com assinatura verificada e rejeição de `timestamp` velho.
- Uploads validados por tipo real (magic bytes) e reprocessados por sharp (o que também remove metadados).
- Cabeçalhos de segurança (helmet), CORS restrito ao `PUBLIC_URL`, rate limit nas rotas públicas.
- Dados de clientes: o sistema guarda **o mínimo** do pedido (nome ou apelido e o `order_sn`); endereço e telefone ficam na Shopee. Isso reduz a exposição numa VPS pequena e simplifica LGPD.

## 11. Infra e deploy na VPS

- Ubuntu LTS com Docker Engine + Compose plugin; DNS A/AAAA do domínio apontando para a VPS.
- `infra/docker-compose.yml`: `caddy` (TLS automático, proxy `/api/*` → `api:3000`, resto → `web:3000`, `/uploads/*` servido direto do volume), `api` (`APP_ROLE=all`), `web`, `postgres:16` (volume `pgdata`), `redis:7` (AOF, volume), `backup` (cron às 03:00: `pg_dump` mais um tar de `/data/uploads`, retenção de 14 dias em `/data/backups`, e **cópia externa via rclone** para um destino definido por variáveis de ambiente: Google Drive, Backblaze B2, S3 compatível ou SFTP para o computador do dono; script de restauração documentado). Um backup só no disco da VPS não protege contra perda do disco, por isso a cópia externa é configurada na fase 0, antes de haver dados reais; sem destino configurado o sistema avisa no painel. Todos com `restart: unless-stopped` e healthchecks; `api` roda as migrações do Prisma na inicialização.
- Volumes: `pgdata`, `redisdata`, `uploads`, `backups`, `caddy_data`.
- Atualização: `git pull && docker compose -f infra/docker-compose.yml up -d --build` via `infra/deploy.sh`. CI publica imagens no GHCR como opção para quem não quiser buildar na VPS (fase posterior).
- `infra/docker-compose.dev.yml`: Postgres, Redis e o simulador da Shopee; API e web rodam no host com hot reload.
- Observabilidade mínima: logs JSON (pino) para `docker compose logs`, `GET /api/v1/health` com estado de Postgres, Redis, fila e token Shopee. Sem stack de monitoramento no MVP.
- Dimensionamento: cabe numa VPS de 2 vCPU / 4 GB. Memória esperada: Postgres ~200 MB, Redis ~50 MB, API ~250 MB, Nuxt ~200 MB, Caddy ~30 MB.

## 12. Qualidade

- **TDD** para o domínio: precificador (faixas, limites de faixa, arredondamento, denominador inválido), quantidade possível, custo médio móvel, baixa e estorno idempotentes, mapeamento de status da Shopee.
- Testes de integração da API contra Postgres real (compose de teste), cobrindo movimentações, vendas, webhooks assinados e a fila com o simulador da Shopee.
- Testes de componentes do precificador no Nuxt (reação ao vivo) e um *smoke* Playwright da vitrine e do fluxo "nova venda → baixa".
- CI (GitHub Actions) em cada PR: lint, typecheck, testes, build das imagens. Conventional commits; CHANGELOG gerado.
- Dados de exemplo (`pnpm seed:demo`): meia dúzia de insumos, três produtos com ficha, canais com as taxas atuais, para o contribuidor ver o sistema vivo em cinco minutos.

## 13. Licença, comunidade e repositório público

- O copyright é do autor automaticamente; o que o repositório precisa é de um arquivo `LICENSE`. **Recomendação: AGPL-3.0.** Qualquer pessoa pode usar, estudar e modificar, inclusive comercialmente, mas quem redistribuir ou **oferecer como serviço** precisa manter o aviso de copyright e publicar as modificações sob a mesma licença. Isso mantém o nome do autor e impede que alguém feche o código. A alternativa MIT permite uso irrestrito, inclusive fechado. A escolha é do dono; o doc assume AGPL-3.0 até ele dizer o contrário.
- Cabeçalho de copyright curto em `LICENSE` e `README.md` ("Copyright (C) 2026 Gabriel ..."), sem cabeçalho em cada arquivo (ruído).
- `README.md` em pt-BR com um parágrafo em inglês; `CONTRIBUTING.md`; `SECURITY.md` (como reportar vulnerabilidade); templates de issue; `CODE_OF_CONDUCT.md` curto.
- A **tabela de taxas padrão** (Shopee BR e outras) vive em `packages/shared/pricing/defaults/*.json` com data de vigência, para a comunidade atualizar por PR; a instalação de cada um guarda sua própria cópia editável no banco e o painel avisa quando o padrão do repositório é mais novo que o configurado.

## 14. Fases de entrega

Cada fase termina com algo usável e com deploy na VPS. A ordem prioriza a dor do estoque e deixa a Shopee para quando a aprovação tiver chance de ter chegado.

| Fase | Entrega | Valor para o dono |
|---|---|---|
| 0. Fundação | Monorepo, Docker dev e prod, Caddy, CI, licença, README, login, layout do painel, `health`, backup com cópia externa. Ação do dono: cadastro na Shopee Open Platform e credenciais de sandbox | Sistema no ar no domínio, mesmo que vazio; relógio da Shopee correndo |
| 1. Estoque | Insumos, movimentações, compras, produtos, variações, ficha de materiais, quantidade possível, alertas de mínimo, contagem inicial, importação de insumos e produtos por planilha (CSV modelo) | Para de "sofrer com estoque": sabe o que tem e o que falta |
| 2. Preço e vendas | Configurações de custo, canais com faixas, precificador, preço por canal, venda manual com baixa, importação de pedidos da Shopee por planilha com memória de mapeamento, pré-criação de produtos a partir do export de anúncios do Seller Centre (se o catálogo for grande), Início com alertas | Preço certo em todo canal; baixa automática já funciona, mesmo sem API |
| 3. Vitrine | Páginas públicas, coleções, aparência, SEO básico, imagens otimizadas | Link para mandar a clientes |
| 4. Shopee: pedidos | Cliente, conexão, importar/vincular anúncios, webhook + reconciliação, baixa automática, sincronização de estoque, simulador local, falhas de sincronização | O que vende na Shopee baixa sozinho; estoque no anúncio deixa de mentir |
| 5. Shopee: anúncios | Caches de categoria/atributo/logística, modelos, assistente individual, publicação em massa com tabela de revisão, atualizar preço, exportar planilha | Anunciar vira minutos em vez de tarde inteira |
| 6. Polimento | Restauração de backup testada, GHCR, docs de instalação para terceiros, seed demo, dias de cobertura, notificações por Telegram, acessibilidade | Pronto para a comunidade instalar |

As fases 4 e 5 dependem da aprovação da Shopee para o teste real, mas não para o desenvolvimento (simulador + sandbox).

## 15. Decisões técnicas menores (do autor do design, podem ser revistas pelo construtor com justificativa)

- **pnpm workspaces** sem Turborepo no início. Node LTS atual.
- **Prisma** como ORM e migrações; **Zod** para schemas compartilhados (validação na API via pipe e nos formulários do Nuxt).
- **BullMQ** sobre Redis para filas; **pino** para logs; **sharp** para imagens; **argon2** para senhas.
- **Nuxt UI + Tailwind** no painel e na vitrine (tema da vitrine só com cor primária e logo).
- REST JSON em `/api/v1` com OpenAPI gerado (Swagger) para a comunidade; sem GraphQL, sem WebSocket (progresso por polling).
- Valores finais em centavos inteiros e taxas unitárias com seis casas decimais de centavo; cálculo com `decimal.js`; percentuais como fração decimal.
- Modo de estoque e estoque manual por variação; `sync_stock` nasce desligado em anúncios importados; estorno automático só em cancelamento antes do envio.
- Alertas por Telegram (opcional) em vez de e-mail ou WhatsApp: não exige servidor de e-mail nem API paga.
- Datas em UTC no banco; fuso de exibição `America/Sao_Paulo` configurável.
- Fotos em volume local (`/data/uploads`); interface de armazenamento abstraída para permitir S3 compatível depois.
- Taxas padrão iniciais da Shopee BR (vigência 2026-10-01, fontes de terceiros, **a confirmar na Central do Vendedor**): até R$ 79,99 → 20% + R$ 4,50; R$ 80,00–99,99 → 14% + R$ 16,00; R$ 100,00–199,99 → 14% + R$ 20,00; acima de R$ 200,00 → 14% + R$ 26,00; `extra_pct` 0 (programa de frete grátis já embutido nessas faixas; se não estiver, o usuário ajusta). Imposto padrão 0% até o usuário informar sua alíquota.

## 16. O que fica para o construtor

- Esquema Prisma detalhado, índices e constraints (unicidade de `sku`, de `order_sn` por canal, de `external_item_id`).
- Organização dos módulos Nest e das páginas Nuxt; componentes de formulário; estados de carregamento e erro.
- Formato exato das planilhas de importação/exportação, descoberto a partir de um export real de "Meus Pedidos" (o dono fornece um arquivo anonimizado).
- Nomes finais dos endpoints da Shopee e limites de tamanho, confirmados na documentação oficial e no `get_item_limit`.
- Textos da interface, mensagens de erro traduzidas da Shopee, conteúdo da documentação.
- Estratégia de migração de dados iniciais (o dono tem estoque hoje; haverá uma tela de "contagem inicial" que gera movimentos IMPORT_OPENING).

## 17. Riscos e mitigações

| Risco | Mitigação |
|---|---|
| Shopee demora ou nega a aprovação do app | Fases 0–3 não dependem dela; plano B por planilhas; simulador local para desenvolver |
| API ou taxas da Shopee mudam | Cliente fino e isolado; taxas em JSON versionado e editáveis no painel |
| Estoque "mente" por erro humano | Movimentos imutáveis com autor e motivo; ajuste e contagem fáceis; saldo negativo visível |
| VPS única cai ou perde disco | Backups diários (banco e fotos) com cópia externa via rclone desde a fase 0; restauração documentada e testada na fase 6 |
| Vazamento de segredo no repo público | Só ambiente; `.env` ignorado; gitleaks no pre-commit e no CI |
| Escopo cresce (NF-e, financeiro, outros marketplaces) | Não-objetivos explícitos; cada pedido novo passa por um design curto |

## 18. Pendências do dono (o doc assume o padrão indicado até ele responder)

| Pergunta | Por que importa | Padrão assumido |
|---|---|---|
| Licença: AGPL-3.0 ou MIT? | Define o arquivo `LICENSE` e o que terceiros podem fazer com o código | AGPL-3.0 |
| A loja na Shopee tem Inscrição Estadual e razão social, e a conta de desenvolvedor já foi pedida? | Decide se as fases 4 e 5 são escopo firme e quando começam | Elegível; cadastro feito na fase 0 |
| Os anúncios atuais têm "SKU do vendedor" preenchido por variação? Pode fornecer um export anonimizado de "Meus Pedidos" (e de produtos) do Seller Centre? | Define o esforço de vínculo inicial e o formato real das planilhas | SKU vazio na maioria; memória de mapeamento resolve; exports fornecidos antes da fase 2 |
| Tamanho hoje: quantos insumos, produtos/variações, anúncios e pedidos por mês? | Decide se a importação por planilha de produtos entra na fase 1/2 ou fica para depois | Dezenas de produtos, não centenas; cadastro manual viável |
| Destino da cópia externa do backup? | Credenciais e script do rclone | Google Drive do dono via rclone |
| Aviso de estoque baixo só no painel ou também no Telegram? | Inclui ou não o notificador na fase 6 | Telegram opcional na fase 6 |

## 19. Glossário

- **Insumo / material:** o que se compra e se consome: filamento, imã, argola, folha de etiqueta, embalagem.
- **Ficha de materiais:** lista do que uma unidade de produto consome (também chamada de BOM ou composição).
- **Quantidade possível:** quantas unidades dá para montar com os insumos atuais.
- **Canal:** onde se vende: Shopee, vitrine, feira, Mercado Livre…
- **Anúncio (listing):** a representação de um produto dentro de um canal, com id externo.
- **Modelo de anúncio:** conjunto reutilizável de categoria, atributos, logística e textos-base.
- **Baixa:** saída de estoque gerada por uma venda.
- **Estorno:** movimento que desfaz uma baixa, por cancelamento.
