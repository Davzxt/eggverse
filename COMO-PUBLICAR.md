# Como publicar o Eggverse

São duas partes: o **site** (Vercel) e o **servidor** (sua VPS).
O site funciona sozinho em modo offline; o servidor liga contas, loja de verdade e multiplayer.

## 1. Site na Vercel

1. Suba esta pasta para um repositório no GitHub (pode ser privado).
2. Na Vercel: **Add New → Project**, escolha o repositório.
3. Framework: **Other**. Não precisa de build. O `vercel.json` já diz que a pasta publicada é `site/`.
4. Deploy. Pronto: site, jogo no navegador e PWA funcionando.

Toda vez que publicar uma versão nova, aumente o número em `site/sw.js` (`VERSION`) para os celulares pegarem a atualização.

## 2. Servidor na VPS

Entre na VPS por SSH e rode:

```bash
git clone https://github.com/SEU_USUARIO/eggverse.git
cd eggverse
ORIGINS=https://SEU-SITE.vercel.app TUNNEL=quick bash server/install.sh
```

O script:
- instala o Node.js 22 (sem precisar de root) se não tiver,
- instala as dependências e cria `server/.env`,
- deixa o servidor rodando e reiniciando sozinho (systemd se for root, senão em segundo plano + cron @reboot),
- com `TUNNEL=quick`, abre um endereço **https** grátis da Cloudflare e mostra ele no final.

Copie o endereço https que aparecer e coloque em `site/js/config.js`:

```js
server: 'https://algum-nome.trycloudflare.com',
```

Faça commit e a Vercel publica de novo.

**Por que https?** O site na Vercel é https, e navegadores bloqueiam conexão de jogo sem criptografia (ws://) a partir de um site https.

- O endereço `trycloudflare.com` muda quando o túnel reinicia. Para um endereço fixo e grátis: use um domínio seu no Cloudflare com um *named tunnel*, ou aponte um domínio para o IP da VPS e use o Caddy (`caddy reverse-proxy --from jogo.seudominio.com --to :8080`), que faz o https sozinho.
- Para testar se está no ar: `curl http://127.0.0.1:8787/api/status` na VPS.
- Logs: `server/data/server.log`. Banco de dados: `server/data/eggverse.db` (faça backup dessa pasta).
- `SERVE_SITE=1` no `.env` faz a VPS servir o site também, se um dia quiser sair da Vercel.


## 3. Atualizar a VPS e criar a sua conta de dono

Quando sair uma versão nova, na VPS:

```bash
cd ~/eggverse && cp -r server/data ~/eggverse-backup-$(date +%s) && curl -fL https://codeload.github.com/Davzxt/eggverse/tar.gz/refs/heads/main -o ~/egg-novo.tar.gz && tar -xzf ~/egg-novo.tar.gz --strip-components=1 -C ~/eggverse && bash server/install.sh
```

Esse comando faz uma cópia dos dados, baixa a versão nova por cima e reinicia o servidor. As contas (`server/data`) e o `.env` ficam.

Para criar a conta oficial **Eggverse** com o papel de dono (owner), rode na própria VPS:

```bash
cd ~/eggverse/server && node src/admin.js create-owner Eggverse
```

Ele pede a senha ali mesmo (não aparece na tela e não passa por nenhum chat). Esse comando só funciona dentro da VPS: ele usa a chave secreta `server/data/admin.key`, que o servidor cria sozinho. Outros comandos:

- `node src/admin.js promote NOME mod` (ou `admin`) dá cargo de moderador;
- `node src/admin.js demote NOME` tira o cargo;
- `node src/admin.js reset-password NOME` troca a senha de alguém;
- `node src/admin.js unban NOME` desbane.

Com a conta de dono logada no site, aparece o link **Moderation** (`/mod.html`): fila de denúncias com o trecho do chat, avisos, mutes, kicks, bans, histórico e cargos.

## 3b. Servidor sempre no ar (vigia) e endereço que se atualiza sozinho

O `install.sh` instala um vigia (`server/watchdog.sh`). A cada minuto ele confere se o servidor responde e se o endereço https do túnel abre; se algo caiu, ele reinicia sozinho. Para ver como está:

```bash
bash ~/eggverse/server/watchdog.sh --status
```

O endereço `trycloudflare.com` muda quando o túnel reinicia. Para o site receber o endereço novo sem você editar nada, dê ao servidor uma chave do GitHub que só mexe neste repositório:

1. GitHub → Settings → Developer settings → Fine-grained tokens → **Generate new token**.
2. Repository access: **Only select repositories** → `eggverse`. Permissions → **Contents: Read and write**. Mais nada.
3. Na VPS (cole a chave só lá, nunca em chat):

```bash
cd ~/eggverse/server && read -rsp "Token: " T && echo "GITHUB_TOKEN=$T" >> .env && chmod 600 .env && unset T
```

Pronto: quando o túnel mudar, o vigia troca o `server:` em `site/js/config.js` direto na main e a Vercel publica em cerca de 1 minuto.

Para um endereço que **nunca** muda, é preciso um domínio (uns R$ 15 a 60 por ano) com um túnel nomeado da Cloudflare. Se quiser isso um dia, é só pedir.

## 3c. Endereço fixo do instabox (sem túnel)

O instabox dá um endereço https fixo para a porta 8787 (o do site é `https://8787-agrjgku7yv6a247ixi56qj3tg4.instabox.tech`). Com ele o túnel não é mais preciso. Na VPS:

```bash
cd ~/eggverse/server && sed -i '/^TUNNEL=/d' .env && pkill -f "cloudflared tunnel"; bash watchdog.sh --status
```

O vigia continua reiniciando o servidor se ele cair. Teste abrindo `https://8787-agrjgku7yv6a247ixi56qj3tg4.instabox.tech/health` no navegador: tem que aparecer `ok`.

## 3d. Executor e assets

- O **Eggverse Executor** (botão ⚡ dentro de qualquer jogo) aparece para admins, para o dono e para quem o dono liberar em **Admin Panel → Executor**. Cada execução fica registrada com o código.
- Ele roda Lua para o servidor inteiro (o servidor confere a permissão, registra e manda para todos os jogadores rodarem juntos) e entende o jeito Roblox de escrever (`game`, `workspace`, `Instance.new`, `Vector3`, `Humanoid`, `leaderstats`, `task.wait`, `+=`...).
- Na aba **Assets** você envia seus módulos `.lua`, sons (mp3, ogg, wav), imagens (png, jpg, gif, webp) e os scripts de um `.rbxm` seu. Cada um ganha um id `ast_...` para usar com `require("ast_...")`, `sound.play("ast_...")` e `ui.image("ast_...")`. Os arquivos ficam em `server/data/assets` (entra no backup da pasta `data`).

## 4. App no celular (PWA)

Não precisa de loja. No Android, o Chrome oferece **Instalar app** (o site também mostra um botão). No iPhone, Safari → Compartilhar → **Adicionar à Tela de Início**. O app abre em tela cheia, tem barra de abas embaixo e funciona offline nos mundos single-player.

## Testes rápidos

- `cd server && npm test` testa contas, loja, recompensas, chat com filtro e multiplayer.
- `site/play.html?renderer=canvas` força o modo sem WebGL.
- `site/play.html?touch=1` força os controles de toque no computador.

## Assets do Roblox em jogos convertidos

No Studio, **Convert .rbxl** transforma um lugar do Roblox em `.nest`. Sons, decals, texturas, meshes e animações são só ids dentro do arquivo. Em **Assets → Game Assets**, o servidor baixa cada um pela API oficial de Asset Delivery do Roblox, com a sua chave de API. Eles ficam fora da biblioteca de assets.

- Crie a chave no Creator Dashboard do Roblox, em **Open Cloud → API Keys**, na sua conta (não em um grupo), só com a permissão `legacy-asset:manage`.
- Cole a chave no Studio. Ela não é salva, a não ser que você (conta com cargo de dono) marque **Keep this key on my server**.
- Com a chave guardada, os arquivos **ficam no Roblox**: a VPS guarda só o id de cada um e um cache de tamanho fixo (200 MB; mude com `EGG_CACHE_MB` no `.env`). A Vercel e o navegador de cada jogador guardam o resto, então a VPS manda cada arquivo poucas vezes. Se o arquivo mudar no Roblox depois de aprovado, ele deixa de aparecer até você trazer de novo.
- Nunca use o cookie `.ROBLOSECURITY`: ele dá acesso total à conta. Nunca coloque a chave no repositório.
- O servidor precisa alcançar `apis.roblox.com` e o endereço de arquivos que o Roblox responder (em geral `*.rbxcdn.com`).
- Imagens e sons só aparecem para outros jogadores depois de aprovados em **Moderation → Files to review**.

## Jogos convertidos rodando no servidor

Cada sala de um jogo convertido roda em um processo próprio na VPS, sem acesso a arquivos, segredos ou outros programas. Em um teste com 20 jogadores e 150 peças soltas, uma sala usou 25% de um núcleo e 131 MB.

- O limite de salas ao mesmo tempo é o dobro dos núcleos da VPS. Mude com `EGG_ROOMS` no `.env` (`0` desliga).
- Sem vaga ou com pouca memória livre, o navegador de um jogador roda a sala, e o jogo continua funcionando.
