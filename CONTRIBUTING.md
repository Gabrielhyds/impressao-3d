# Contribuindo com o Esteira 3D

Obrigado pelo interesse. Este projeto é mantido por uma pessoa e usado em produção num negócio real, então contribuições pequenas e bem testadas são as mais fáceis de aceitar.

## Antes de começar

- Abra uma **issue** descrevendo o problema ou a ideia antes de um pull request grande. Para correções pequenas, pode abrir o PR direto.
- Leia o [documento de design](docs/superpowers/specs/2026-12-05-esteira-3d-design.md): ele diz o que está dentro e fora do escopo.

## Ambiente

Siga o "Desenvolver" do [README](README.md): Node.js 22.22+, pnpm 10 e um PostgreSQL e um Redis locais (Docker ou `scripts/dev-services.sh`). Os testes da API usam o banco `esteira_test` com os valores de `.env.test`. O `pnpm install` instala os hooks de pre-commit (Prettier e, se o binário existir, gitleaks).

## Como contribuir

1. Faça um fork e crie uma branch a partir de `main`.
2. **Escreva o teste antes do código.** Toda regra de negócio e todo endpoint têm teste; um PR sem testes para o que mudou não é aceito.
3. Rode `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test` antes de enviar. O CI (GitHub Actions) roda isso, constrói as imagens Docker e procura segredos no histórico.
4. Use commits convencionais em português: `feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`. Exemplo: `feat(api): baixa de estoque na confirmação da venda`.
5. Abra o pull request explicando **o que** muda e **por quê**. Prints ajudam quando há interface.

## Convenções

- Identificadores no código em inglês; textos de interface, mensagens de erro, documentação e commits em português do Brasil.
- Nunca commite segredos. Variáveis de ambiente ficam em `.env` (ignorado pelo git) e são documentadas em `.env.example`.
- Dinheiro em centavos inteiros nos valores finais; taxas unitárias com casas decimais. Veja o documento de design, seção 6.

## Publicar as imagens

Cada push em `main` com o CI verde publica as imagens que o `infra/install.sh` baixa na VPS
(`ghcr.io/gabrielhyds/esteira-api`, `-web`, `-backup` e `-caddy`, tags `latest` e `sha-<commit>`).
O GitHub cria cada pacote como **privado** na primeira publicação, e a VPS baixa sem login. Quem
mantém o repositório faz isto uma vez, depois do primeiro push em `main`: em
`https://github.com/Gabrielhyds?tab=packages`, abra cada um dos quatro pacotes, _Package settings_,
_Change visibility_, _Public_. Confira sem login, em qualquer máquina com Docker:

```bash
docker logout ghcr.io
docker pull ghcr.io/gabrielhyds/esteira-api:latest
```

## Reportando vulnerabilidades

Veja [SECURITY.md](SECURITY.md). Não abra issue pública para falhas de segurança.
