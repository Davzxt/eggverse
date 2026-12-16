# Como publicar o Eggverse

São três partes: o **site** (Vercel), o **servidor** (sua VPS) e o **client desktop** (GitHub Releases).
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
- Para testar se está no ar: `curl http://127.0.0.1:8080/health` na VPS.
- Logs: `server/data/server.log`. Banco de dados: `server/data/eggverse.db` (faça backup dessa pasta).
- `SERVE_SITE=1` no `.env` faz a VPS servir o site também, se um dia quiser sair da Vercel.

## 3. Client desktop (Windows, macOS, Linux)

1. No GitHub, aba **Actions → Desktop client → Run workflow** (ou crie uma tag `v0.2.0`).
2. Em uns 15 minutos aparecem os instaladores em **Releases** (.msi/.exe, .dmg, .AppImage/.deb).
3. Coloque o link em `site/js/config.js`:

```js
releases: 'https://github.com/SEU_USUARIO/eggverse/releases/latest',
```

A página **Download** do site passa a mostrar os botões de download.

> No macOS, como o app não é assinado pela Apple, na primeira vez é preciso clicar com o botão direito no app → **Abrir**.

## 4. App no celular (PWA)

Não precisa de loja. No Android, o Chrome oferece **Instalar app** (o site também mostra um botão). No iPhone, Safari → Compartilhar → **Adicionar à Tela de Início**. O app abre em tela cheia, tem barra de abas embaixo e funciona offline nos mundos single-player.

## Testes rápidos

- `cd server && npm test` testa contas, loja, recompensas, chat com filtro e multiplayer.
- `site/play.html?renderer=canvas` força o modo sem WebGL.
- `site/play.html?touch=1` força os controles de toque no computador.
