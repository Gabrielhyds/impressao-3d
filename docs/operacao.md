# Operação em produção

Como subir, atualizar, acompanhar e recuperar o Esteira 3D num servidor com Docker (por exemplo,
uma VPS da Hostinger). A instalação do zero está em [instalacao-vps.md](instalacao-vps.md).

Todos os comandos abaixo rodam na raiz do repositório clonado no servidor. Para abreviar o Compose,
vale criar um apelido na sessão:

```bash
alias esteira='docker compose -f infra/docker-compose.yml --env-file .env'
```

## Subir e atualizar

- **Primeira subida e toda atualização:** `infra/deploy.sh`. Ele faz `git pull --ff-only`,
  reconstrói o que mudou (`up -d --build`) e mostra o estado dos serviços. A API aplica as
  migrações pendentes do banco sozinha ao subir.
- **Estado dos serviços:** `esteira ps`. A coluna de saúde da API vem de `GET /api/v1/health`.
- **Logs:** `esteira logs -f api` (ou `web`, `caddy`, `postgres`, `redis`, `backup`).
- **Reiniciar um serviço:** `esteira restart api`.
- **Parar tudo:** `esteira down` (os dados ficam nos volumes; `down -v` apagaria tudo, inclusive o
  banco: não use sem um backup restaurável em mãos).

## Administrador inicial

Na primeira subida, com `ADMIN_EMAIL`, `ADMIN_PASSWORD` e `ADMIN_NAME` preenchidos no `.env`, a API
cria esse usuário (só se ainda não existir nenhum). Depois, apague as três linhas do `.env`.

Para criar outro administrador ou trocar uma senha pela linha de comando, dentro do container da
API:

```bash
esteira exec api node dist/cli/users.js users create-admin --email ana@exemplo.com --name Ana --password 'senha-forte-1'
esteira exec api node dist/cli/users.js users reset-password --email ana@exemplo.com --password 'outra-senha-1'
```

## Backup

O container `backup` roda todo dia às 3h (fuso `TZ` do `.env`) o script `/backup.sh`:

1. `pg_dump` do banco em `db-<data>-<hora>.dump` (formato custom, compactado);
2. `uploads-<data>-<hora>.tar.gz` com as fotos e arquivos enviados;
3. apaga cópias locais mais velhas que `BACKUP_RETENTION_DAYS` dias;
4. se `RCLONE_REMOTE` estiver definido, envia os dois arquivos novos para lá;
5. grava `status.json` com a data do último sucesso, se há cópia externa e o último erro.

Os arquivos ficam no volume `backups` (`/data/backups` dentro dos containers `api` e `backup`). A API
lê o `status.json` e o painel mostra, na página Início, o cartão **Backup**: `ok`, `atenção`
(mais de 36 h sem sucesso) ou `fora do ar` (o último backup falhou, com a mensagem). O `health` da
API não fica 503 por causa do backup; o aviso é visual.

- **Rodar um backup agora:** `esteira exec backup /backup.sh`
- **Ver os arquivos:** `esteira exec backup ls -lh /data/backups`
- **Ver o status:** `esteira exec backup cat /data/backups/status.json`

### Cópia externa no Google Drive (rclone)

A configuração do rclone fica no volume `rclone_config`, então sobrevive a atualizações.

1. No computador (não no servidor), instale o rclone e rode `rclone authorize "drive"`. Vai abrir o
   navegador para autorizar a conta do Google; ao final ele imprime um token JSON.
2. No servidor: `esteira exec backup rclone config`. Escolha `n` (novo remoto), nome `gdrive`,
   tipo `drive`, deixe `client_id` e `client_secret` em branco, escopo `drive.file` (acesso só ao que
   o rclone criar), e quando perguntar se é uma máquina sem navegador (`auto config`), responda `n` e
   cole o token do passo 1.
3. Teste: `esteira exec backup rclone lsd gdrive:`
4. No `.env`, defina `RCLONE_REMOTE=gdrive:esteira-backups` e reinicie o container:
   `esteira up -d backup`. O próximo backup já envia a cópia (ou force um com `/backup.sh`).

Outros destinos do rclone (S3, Backblaze, outro servidor por SFTP) seguem o mesmo caminho; só muda o
tipo escolhido no `rclone config`.

## Restaurar

Restaurar substitui o conteúdo do banco pelo do dump. Pare a API antes, para ninguém gravar no
meio da restauração:

```bash
esteira stop api
esteira exec backup /restore.sh /data/backups/db-20261205-030000.dump
esteira start api
```

Para os uploads, extraia o tar no volume:

```bash
esteira exec backup sh -c 'tar -xzf /data/backups/uploads-20261205-030000.tar.gz -C /data/uploads'
```

Se o arquivo só existe na cópia externa, traga-o antes:
`esteira exec backup rclone copy gdrive:esteira-backups/db-20261205-030000.dump /data/backups/`.

### Testar a restauração sem mexer no banco de verdade

Um backup só vale se restaura. Faça este teste de vez em quando (e logo depois de configurar):

```bash
esteira exec postgres createdb -U esteira esteira_teste_restauracao
esteira exec -e DATABASE_URL=postgresql://esteira:SENHA@postgres:5432/esteira_teste_restauracao backup /restore.sh /data/backups/db-20261205-030000.dump
esteira exec postgres psql -U esteira -d esteira_teste_restauracao -c '\dt'
esteira exec postgres dropdb -U esteira esteira_teste_restauracao
```

Troque `SENHA` pelo `POSTGRES_PASSWORD` do `.env` e o nome do arquivo por um dump real. O `\dt`
deve listar as tabelas (`users`, `_prisma_migrations`...).

## Problemas comuns

- **O site não abre com HTTPS:** confira se `DOMAIN` aponta para o IP do servidor (`dig +short
SEU-DOMINIO`) e se as portas 80 e 443 estão liberadas no firewall; `esteira logs caddy` mostra a
  emissão do certificado.
- **Login dá "Origem não permitida":** `PUBLIC_URL` no `.env` precisa ser exatamente
  `https://SEU-DOMINIO`.
- **A API não sobe e os logs falam em "Configuração inválida":** falta ou está errada alguma
  variável do `.env`; a mensagem diz qual.
- **O cartão Backup fica em "atenção" ou "fora do ar":** `esteira logs backup` mostra a saída do
  último `backup.sh`; o erro mais comum é `DATABASE_URL` ou `RCLONE_REMOTE` errado.
