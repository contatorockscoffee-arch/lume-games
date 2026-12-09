# Site do Lume Games

Site estático (HTML, CSS e JS puros, sem build). Basta abrir o `index.html`.

## Onde trocar a chave Pix

Só num lugar: **`js/config.js`**, no campo `chave`.

```js
pix: {
  chave: 'COLOQUE-SUA-CHAVE-PIX-AQUI',   // ← troque aqui
  nome: 'LUME GAMES',                    // vai dentro do QR (até 25 letras, sem acento)
  cidade: 'BRASIL',                      // vai dentro do QR (até 15 letras)
  descricao: 'Apoio ao Lume Games',
  valores: [5, 10, 20, 50]               // botões de valor sugerido
}
```

- E-mail, CPF/CNPJ ou chave aleatória: escreva do jeito que o banco mostra.
- Celular: use `+55`, o DDD e o número (`+5511999998888`).
- Enquanto a chave for a de exemplo, o site mostra "Chave Pix ainda não configurada" no lugar do QR.
- O QR code e o "Pix copia e cola" são gerados no próprio navegador, no padrão BR Code do Banco Central (Pix estático). Nenhum dado sai do site.
- Depois de trocar a chave, faça um teste: escaneie o QR com o app do seu banco e confira se aparece o seu nome antes de publicar.

## Downloads (automáticos)

Os botões sempre apontam para a versão mais nova publicada em `contatorockscoffee-arch/lume-games`:

| App | Release | Arquivo |
|---|---|---|
| Windows | `desktop-v<versão>` | `Lume-Homebrew-<versão>-Instalador-x64.exe` (o Portable nunca aparece) |
| PS4 | `ps4-v<versão>` | `Lume-Games-PS4-<versão>.pkg` (o PKG completo, nunca o `-atualizacao`) |

Como funciona (`js/releases.js`):
1. Uma chamada à API do GitHub lista as releases. O site compara as versões como números (2.3.29 vem depois de 2.3.9) e usa a mais nova que tem o arquivo certo. Mostra versão, tamanho e data.
2. Se o GitHub falhar, o PS4 usa o servidor do Lume (`/release/latest` no Railway), o mesmo que o app do PS4 consulta.
3. Se nada responder, o botão abre a página de releases do GitHub.
4. O resultado fica guardado no navegador por 15 minutos, porque a API do GitHub permite 60 consultas por hora por IP.

Para publicar uma versão nova, não precisa mexer no site. Use os scripts de sempre (`publicar-ps4.mjs` e `publicar-desktop.mjs`).

## Ver no PC

```
node server.mjs
```
Depois abra http://localhost:8080. Não precisa de `npm install`, porque o servidor não usa nenhuma dependência. Abrir o `index.html` direto com dois cliques também funciona.

## Publicar no Railway

O site roda como um serviço próprio no projeto Railway "Lume Games", separado do `lume-api`:

- `server.mjs` é um servidor Node sem dependências. Ele usa a porta do `PORT`, faz gzip e cache, envia cabeçalhos de segurança e responde `/health` para o Railway conferir se está no ar. Só os arquivos do site são servidos: README, `server.mjs` e configurações dão 404.
- `railway.json` define o build (Railpack), o comando `node server.mjs` e o healthcheck em `/health`.
- O código vem da branch `site` do repositório `contatorockscoffee-arch/lume-games`. Como o `lume-api` acompanha só a `main`, atualizar o site não reinicia o servidor dos saves.

Para atualizar o site depois: mude os arquivos aqui, faça commit na branch `site` e dê push. O Railway publica sozinho.

Domínio próprio: depois de comprar, adicione o domínio em Settings → Networking do serviço do site e crie no seu provedor de DNS os registros que o Railway mostrar.

Outras opções, caso um dia mude de ideia: Cloudflare Pages e GitHub Pages também servem a pasta como está, ignorando `server.mjs`.

## Arquivos

- `index.html`: a página.
- `css/site.css`: o visual, igual ao dos apps (preto e laranja, letra Hind). As cores dos temas escuro e claro ficam só no começo do arquivo.
- `js/tema.js`: abre no tema escuro e guarda a escolha de quem troca para o claro.
- `js/config.js`: a **configuração** (chave Pix e repositório).
- `js/pix.js`: gera o BR Code (CRC16 conferido com o exemplo oficial do Banco Central).
- `js/releases.js`: encontra os downloads.
- `js/site.js`: QR code, botões de copiar, abas e estante da prévia, símbolos do fundo e preenchimento dos downloads.
- `server.mjs`, `package.json`, `railway.json`: o servidor e a configuração do Railway.
- `vendor/qrcode.js`: biblioteca de QR code (MIT, Kazuhiko Arase). A licença está em `vendor/LICENCA-qrcode.txt`.
- `assets/consoles/`: fotos de consoles do Wikimedia Commons, todas de domínio público, CC0 ou CC BY-SA. Os créditos estão no rodapé do site.
- `assets/img/`: o ícone do Lume em SVG e em PNG de 192 e 512 px.
- `assets/telas/`: a tela Jogos do PS4 nos dois temas, com jogos inventados.
- `assets/fontes/`: a letra Hind, só com os caracteres do português, e a licença dela (`OFL.txt`).

Ao mudar CSS ou JS, aumente o número do `?v=` no `index.html`. Sem isso, quem já visitou o site pode ver a página nova com o estilo antigo por até uma hora.

As prévias de tela usam só itens inventados (Aurora Player, Pixel Forge etc.).
