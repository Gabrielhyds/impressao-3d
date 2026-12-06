# Instalação na VPS

Passo a passo para colocar o Esteira 3D no ar num servidor próprio, com o seu domínio. Foi escrito
pensando numa VPS da Hostinger com Ubuntu LTS, mas serve para qualquer servidor Linux. O servidor só
precisa ter o Docker: o sistema inteiro sobe com **um comando**, com imagens prontas; nada é
compilado na VPS e nenhum segredo é digitado. Depois de instalado, o dia a dia (atualizar, logs,
backup, restauração) está em [operacao.md](operacao.md).

## 1. Servidor

- Crie a VPS com **Ubuntu 24.04 LTS** (1 GB de RAM basta; 2 GB dão folga).
- Entre por SSH e atualize o sistema:

```bash
apt update && apt upgrade -y
```

- Se usar o firewall do Ubuntu, libere SSH, HTTP e HTTPS:

```bash
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw enable
```

## 2. Docker

Instale o Docker Engine (já vem com o plugin do Compose) pelo script oficial:

```bash
curl -fsSL https://get.docker.com | sh
docker compose version
```

Se preferir, siga a [instalação pelo repositório apt](https://docs.docker.com/engine/install/ubuntu/)
da documentação do Docker; o resultado é o mesmo. É a única coisa a instalar no servidor.

## 3. Domínio

No painel do seu registrador (ou da Hostinger), crie um registro **A** do domínio (ex.:
`meusite.com.br`) apontando para o IP da VPS. Se a VPS tiver IPv6, crie também o **AAAA**. Confira:

```bash
dig +short meusite.com.br
```

O certificado HTTPS é emitido sozinho (Let's Encrypt) assim que o DNS responde. Se você instalar
antes de o DNS propagar, não tem problema: o Caddy continua tentando e emite quando der.

## 4. Instalar

Um comando. Troque `https://meusite.com.br` pelo seu endereço, exatamente como ele vai aparecer no
navegador:

```bash
curl -fsSL https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main/infra/install.sh | bash -s -- https://meusite.com.br
```

Sem domínio (só o IP da VPS), passe `http://IP-DA-VPS`: funciona, mas sem HTTPS. Quando tiver o
domínio, rode o comando de novo com ele.

O endereço é só o esquema e o nome: `https://meusite.com.br` ou `http://IP-DA-VPS`. Nada de
`/loja`, de porta (`:8443`) nem de `?`: o Caddy serve o site exatamente nesse endereço, e o script
recusa qualquer outra forma antes de mexer em algo.

O que o comando faz:

1. confere que o Docker está instalado (se não estiver, diz como instalar e para);
2. cria `/opt/esteira` (ou `~/esteira`, se não puder escrever em `/opt`) e baixa para lá o
   `docker-compose.yml` publicado neste repositório;
3. grava o endereço num `.env` ao lado (`PUBLIC_URL=https://meusite.com.br`). É o único ajuste
   obrigatório; ele define o domínio, o HTTPS e o cookie de sessão;
4. baixa as imagens prontas (`ghcr.io/gabrielhyds/esteira-api`, `-web`, `-backup`, `-caddy`) e sobe
   tudo: Caddy (HTTPS automático), API, painel, PostgreSQL, Redis e backup diário;
5. na primeira subida, o serviço `init` gera os segredos (chave da sessão, chave de cifra e senha do
   banco) num volume do Docker, com permissões restritas. Ninguém precisa criá-los nem vê-los;
6. espera a API ficar saudável, confere pela porta 80 que o Caddy responde para esse endereço e
   imprime o endereço para abrir.

Leva alguns minutos, quase todos baixando as imagens. Ao final aparece:

```
Pronto. Abra https://meusite.com.br/app para criar o administrador.
```

Para conferir por fora:

```bash
curl -s https://meusite.com.br/api/v1/health
```

Deve responder `{"status":"ok","checks":{"postgres":"up","redis":"up"},"backup":{...}}`.

## 5. Primeiro acesso

Abra `https://meusite.com.br/app`. Como ainda não existe nenhum usuário, o painel mostra a tela de
**Primeiro acesso**: nome, e-mail e senha (8 caracteres ou mais) da conta de administrador. Ao
enviar, a conta é criada e você já entra no painel.

Essa tela só existe enquanto não há nenhum usuário; depois disso, quem a abrir vai para o login.
Por isso, faça o primeiro acesso logo depois de instalar: enquanto não houver usuário, quem chegar
primeiro ao endereço cria o administrador.

Alternativa por variáveis, se preferir não usar a tela: no `.env` de `/opt/esteira`, acrescente
`ADMIN_EMAIL`, `ADMIN_PASSWORD` e `ADMIN_NAME`, rode `docker compose up -d` lá dentro e, depois do
primeiro login, apague as três linhas. Também dá para criar o administrador pela linha de comando;
veja "Administrador inicial" em [operacao.md](operacao.md).

## 6. Cópia externa do backup

O backup diário já roda sozinho, mas fica só no servidor até você configurar a cópia externa
(Google Drive ou outro destino do rclone). Faça isso logo: está em
[operacao.md](operacao.md#cópia-externa-no-google-drive-rclone).

## 7. Atualizar

Sempre que houver uma versão nova, rode o mesmo comando da instalação, sem o endereço:

```bash
curl -fsSL https://raw.githubusercontent.com/Gabrielhyds/impressao-3d/main/infra/install.sh | bash
```

Ele baixa o `docker-compose.yml` mais recente, puxa as imagens novas e reinicia só o que mudou. O
`.env`, os dados e os segredos ficam como estão; as migrações do banco rodam sozinhas quando a API
sobe. O mesmo pode ser feito à mão, em `/opt/esteira`:

```bash
docker compose pull && docker compose up -d
```

Para prender o sistema numa versão específica, ponha `ESTEIRA_TAG=sha-<7 caracteres do commit>` no
`.env` (cada commit na `main` publica uma tag assim, além de `latest`) e rode `docker compose up -d`.

## 8. Onde ficam as coisas

- `/opt/esteira/docker-compose.yml` e `/opt/esteira/.env`: a instalação inteira. O `.env` tem só
  `PUBLIC_URL` e, se você quiser, as opcionais `NUXT_PUBLIC_BUSINESS_NAME` (nome do negócio no
  painel), `TZ` (fuso do backup; padrão `America/Sao_Paulo`), `BACKUP_RETENTION_DAYS` (padrão 14),
  `RCLONE_REMOTE`, `ESTEIRA_TAG` e `ADMIN_*`. Depois de mudar algo, `docker compose up -d`.
- Volumes do Docker, com os dados: `esteira_pgdata` (banco), `esteira_uploads` (fotos e arquivos),
  `esteira_backups` (cópias locais), `esteira_caddy_data` (certificados), `esteira_rclone_config`
  (acesso à cópia externa) e `esteira_config` (os segredos gerados). **O volume `esteira_config` faz
  parte dos dados**: a senha do banco mora nele. Apagá-lo sem apagar `esteira_pgdata` deixa a API
  sem acesso ao banco. `docker compose down -v` apaga todos os volumes; não use sem um backup
  restaurável em mãos.

## 9. Problemas comuns

- **`Instale o Docker primeiro`:** o passo 2 não foi feito (ou o Docker instalado é antigo, sem
  `docker compose`). Rode o script de instalação do Docker e repita.
- **A porta 80 ou 443 está ocupada:** algumas imagens de VPS vêm com Apache ou Nginx ligados.
  `ss -ltnp | grep -E ':80 |:443 '` mostra quem é; desligue com, por exemplo,
  `systemctl disable --now apache2`, e rode o comando de instalação de novo.
- **O site não abre com HTTPS:** confira se o domínio aponta para o IP do servidor
  (`dig +short meusite.com.br`) e se as portas 80 e 443 estão liberadas no firewall;
  `docker compose logs caddy` (em `/opt/esteira`) mostra a emissão do certificado.
- **`A API não ficou saudável em 2 minutos`:** `docker compose logs api` mostra o motivo. Na
  primeira subida numa VPS lenta pode ser só o tempo de criar o banco: rode `docker compose ps` um
  minuto depois e veja se a API já está `healthy`.
- **Login dá "Origem não permitida":** o endereço no navegador é diferente do `PUBLIC_URL` do
  `.env`. Rode o comando de instalação de novo com o endereço certo.
- **`Não consegui baixar as imagens` com `denied` ou `unauthorized`:** o GitHub cria os pacotes do
  GHCR como privados na primeira publicação, e a VPS baixa sem login. Quem mantém o repositório
  precisa torná-los públicos uma vez (veja "Publicar as imagens" no [CONTRIBUTING](../CONTRIBUTING.md));
  depois, rode o comando de instalação de novo.
- **`Em /opt/esteira há a instalação antiga`:** o diretório tem o clone do repositório da fase 0.
  Siga a seção 10.

## 10. Vindo da instalação anterior (clone do repositório)

A fase 0 instalava clonando o repositório em `/opt/esteira`, com `infra/docker-compose.yml`, um
`.env` cheio de segredos e volumes chamados `infra_*`. O comando novo não atualiza por cima: o
banco antigo tem a senha do `.env` antigo, e o novo gera a sua própria. A migração leva os dados por
backup e restauração; os usuários continuam os mesmos (todo mundo entra de novo, porque as sessões
não vão junto). Enquanto isso o site fica fora do ar; uns dez minutos.

1. Na instalação antiga, faça um backup agora e anote o nome do dump:

   ```bash
   cd /opt/esteira
   docker compose -f infra/docker-compose.yml --env-file .env exec backup /backup.sh
   docker compose -f infra/docker-compose.yml --env-file .env exec backup ls -lh /data/backups
   ```

2. Pare a instalação antiga (os volumes ficam) e tire o clone do caminho:

   ```bash
   docker compose -f infra/docker-compose.yml --env-file .env down
   cd / && mv /opt/esteira /opt/esteira-antigo
   ```

3. Rode o comando da seção 4 com o seu endereço e espere o `Pronto`. Não precisa criar o
   administrador: a conta antiga vem com o banco.

4. Copie os backups e os uploads dos volumes antigos para os novos:

   ```bash
   docker run --rm -v infra_backups:/de:ro -v esteira_backups:/para alpine sh -c 'cp -a /de/. /para/'
   docker run --rm -v infra_uploads:/de:ro -v esteira_uploads:/para alpine sh -c 'cp -a /de/. /para/'
   ```

5. Restaure o banco a partir do dump anotado e reinicie a API (ela aplica as migrações que a versão
   nova possa ter):

   ```bash
   cd /opt/esteira
   docker compose exec backup /restore.sh /data/backups/db-AAAAMMDD-HHMMSS.dump
   docker compose restart api
   ```

6. Leve para o novo `/opt/esteira/.env` as opcionais que você usava no `.env` antigo
   (`NUXT_PUBLIC_BUSINESS_NAME`, `TZ`, `BACKUP_RETENTION_DAYS`, `RCLONE_REMOTE`) e, se tinha cópia
   externa, copie também o acesso do rclone; depois `docker compose up -d`:

   ```bash
   docker run --rm -v infra_rclone_config:/de:ro -v esteira_rclone_config:/para alpine sh -c 'cp -a /de/. /para/'
   ```

   Os outros segredos do `.env` antigo não são necessários: a senha do banco agora é a gerada, e a
   fase 0 ainda não cifrava nada com a chave de cifra.

7. Abra o site e entre com a sua conta de antes. Quando tudo estiver certo, apague o que sobrou:

   ```bash
   docker volume rm infra_pgdata infra_redisdata infra_uploads infra_backups infra_caddy_data infra_caddy_config infra_rclone_config
   rm -rf /opt/esteira-antigo
   ```
