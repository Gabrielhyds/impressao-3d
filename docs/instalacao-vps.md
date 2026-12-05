# Instalação na VPS

Passo a passo para colocar o Esteira 3D no ar num servidor próprio com o seu domínio. Foi escrito
pensando numa VPS da Hostinger com Ubuntu LTS, mas serve para qualquer servidor Linux com Docker.
Depois de instalado, o dia a dia (atualizar, logs, backup, restauração) está em
[operacao.md](operacao.md).

## 1. Servidor

- Crie a VPS com **Ubuntu 24.04 LTS** (2 GB de RAM bastam para começar; o build das imagens é a
  parte mais pesada).
- Entre por SSH e atualize o sistema:

```bash
apt update && apt upgrade -y
```

- Se usar o firewall do Ubuntu, libere SSH, HTTP e HTTPS:

```bash
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw enable
```

## 2. Docker

Instale o Docker Engine com o plugin do Compose pelo script oficial:

```bash
curl -fsSL https://get.docker.com | sh
docker compose version
```

Se preferir, siga a [instalação pelo repositório apt](https://docs.docker.com/engine/install/ubuntu/)
da documentação do Docker; o resultado é o mesmo.

## 3. Domínio

No painel do seu registrador (ou da Hostinger), crie um registro **A** do domínio (ex.:
`meusite.com.br`) apontando para o IP da VPS. Se a VPS tiver IPv6, crie também o **AAAA**. Confira
antes de seguir, porque o Caddy só consegue emitir o certificado HTTPS quando o DNS já responde:

```bash
dig +short meusite.com.br
```

## 4. Código e `.env`

```bash
git clone https://github.com/Gabrielhyds/impressao-3d.git /opt/esteira
cd /opt/esteira
cp .env.example .env
chmod 600 .env
```

Edite o `.env` (`nano .env`) e preencha:

| Variável                                      | O que pôr                                                                                                 |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                    | `production`                                                                                              |
| `PUBLIC_URL`                                  | `https://meusite.com.br` (exatamente o endereço do site)                                                  |
| `DOMAIN`                                      | `meusite.com.br` (só o nome, sem `https://`)                                                              |
| `ACME_EMAIL`                                  | seu e-mail, para avisos sobre o certificado                                                               |
| `POSTGRES_PASSWORD`                           | `openssl rand -hex 24` (só letras e números, para não precisar codificar na URL)                          |
| `DATABASE_URL`                                | `postgresql://esteira:<POSTGRES_PASSWORD>@postgres:5432/esteira`                                          |
| `REDIS_URL`                                   | `redis://redis:6379`                                                                                      |
| `SESSION_SECRET`                              | `openssl rand -base64 48`                                                                                 |
| `APP_ENCRYPTION_KEY`                          | `openssl rand -hex 32`                                                                                    |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | o primeiro administrador (senha com 8 caracteres ou mais); apague as três linhas depois do primeiro login |
| `NUXT_PUBLIC_BUSINESS_NAME`                   | o nome do seu negócio, como aparece no painel                                                             |
| `TZ`                                          | `America/Sao_Paulo` (ou o seu fuso)                                                                       |
| `RCLONE_REMOTE`                               | deixe em branco por enquanto; a cópia externa é configurada em [operacao.md](operacao.md)                 |

Gere os segredos no próprio servidor (`openssl` já vem instalado) e nunca os coloque em
repositório, chat ou e-mail.

## 5. Primeiro deploy

```bash
infra/deploy.sh
```

O primeiro deploy constrói as imagens (alguns minutos) e sobe tudo. Ao final, `docker compose ...
ps` lista os serviços; a API aparece como `healthy` quando o banco, o Redis e as migrações estão
prontos.

Confira:

```bash
curl -s https://meusite.com.br/api/v1/health
```

Deve responder `{"status":"ok","checks":{"postgres":"up","redis":"up"},"backup":{...}}`. Abra
`https://meusite.com.br/app` e entre com o e-mail e a senha de `ADMIN_*`. Depois do primeiro login,
apague as linhas `ADMIN_*` do `.env`.

Se o HTTPS não subir, veja "Problemas comuns" em [operacao.md](operacao.md).

## 6. Cópia externa do backup

O backup diário já roda sozinho, mas fica só no servidor até você configurar a cópia externa
(Google Drive ou outro destino do rclone). Faça isso logo: está em
[operacao.md](operacao.md#cópia-externa-no-google-drive-rclone).

## 7. Atualizar

Sempre que houver uma versão nova:

```bash
cd /opt/esteira && infra/deploy.sh
```
