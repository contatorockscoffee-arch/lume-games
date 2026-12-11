# Guia do Lume para quem vai continuar o trabalho (pessoa, ChatGPT, Claude, Codex…)

Leia primeiro as regras em [AGENTS.md](AGENTS.md). Este guia diz onde está cada coisa, como montar, testar e publicar,
o que já deu errado e o que ainda está em aberto. Situação conferida em 9/12/2026.

**Como falar com o dono do projeto:** sempre em português simples, sem termos técnicos. Ele testa nos aparelhos; quem
programa faz o resto e diz com clareza o que foi testado e o que não foi.

## 1. Os três aplicativos

| Aplicativo | Pasta | Publicada | Workflow que publica |
|---|---|---|---|
| **Desktop** (Windows, Electron) | `desktop/` | 3.1.2 | Desktop - gerar e publicar |
| **PS4** (PKG completo) | `ps4/` | 2.6.3 | PS4 - gerar e publicar |
| **Bartop** (Linux que liga direto no Lume) | `linux/` + o mesmo código do PS4 em `ps4/SDL2` | 1.2.6 | Bartop - publicar |

Para saber as versões de agora: `gh release list`. O servidor (`cloud/`) vai ao ar sozinho quando muda no `main`. Só a versão mais nova de cada app (1 por app) fica no GitHub; a limpeza apaga as anteriores.

**Atenção:** `ps4/SDL2` é usado pelo PS4 **e** pelo Bartop. O que é só do Bartop fica em `#ifdef LUME_LINUX` ou em
`linux/app/compat`. Mudou `ps4/SDL2`, confira os dois.

**Visual:** as regras de tela, cores, fontes e sons estão em [docs/visual/README.md](docs/visual/README.md), com o modelo em
`docs/visual/modelo.html`. O site fica no branch `site` (serviço `lume-site` no Railway) e vai ao ar quando muda.

**TV (Desktop 3.2.0):** aba TV com listas M3U que a pessoa cadastra (endereço ou arquivo). A lista fica só no PC (`<userData>/tv`), é lida por `desktop/app/tv-m3u.js` e atualizada sozinha uma vez por dia (`desktop/tv.js`). O vídeo toca com hls.js (HLS) e mpegts.js (TS/FLV); cada pedaço passa pelo esquema `lume-tv://`, que busca direto no endereço do canal pelo próprio PC (nunca pelo servidor). Testes: `test-tv-m3u-320.js` e `test-tv-listas-320.js`. Nunca abra a lista de verdade de ninguém: teste com lista inventada. **Listas na conta (3.2.1):** a lista pode ficar na conta Lume (`cloud/tv-listas.js`: `GET/POST /tv/listas`, `POST /tv/listas/remover`, página `/tv` para cadastrar pelo navegador). O servidor guarda só nome e endereço em `db.users[].tvListas` (máx. 20), nunca baixa a lista e não escreve o endereço em registro. O Desktop junta as da conta às do PC ao abrir a aba (`sincroniza`); o Bartop lê `GET /tv/listas` com o token do aparelho. Testes: `cloud/test-tv-listas.mjs`, `desktop/test/test-tv-conta-321.js`. **Modo TV (3.4.0):** entrar na aba TV esconde a barra de abas e o rodapé e põe a janela em tela cheia, como o modo emulação (`desktop/app/tv-modo.js`, classe `tv-mode`). Bola no início da lista ou "Sair da TV" volta para a aba de antes; L1/R1 trocam entre TV ao vivo, Filmes e Séries. A tela cheia tem dono (`telaCheiaTv` em `desktop/tv.js`): fechar um vídeo dentro do modo não tira a tela cheia. As telas da TV entram no teste de telas com uma lista inventada (`test/tela/dados.js`). Teste: `test-tv-modo-340.js`. **Controles do filme (3.4.1):** no filme e na série em tela cheia, a Cruz mostra os botões na tela (Episódio anterior/Próximo episódio só na série, 10 s, Pausar, 30 s) com o foco em Pausar; as setas nunca trocam de filme nem de episódio (lados: 10 s/30 s; cima/baixo: volume). Os botões somem em 5 s com o filme rodando e ficam se pausado; Bola com eles abertos só os esconde. Lógica em `desktop/app/tv-controles.js`; teste `test-tv-controles-341.js`. Canais ao vivo seguem trocando com as setas. **Renovar link de ROM confere o console (3.4.1):** a lista pode ter o mesmo arquivo em dois consoles (Mega Drive e Super Nintendo); `link-lista.js` só aceita o item do console do download (`consoleId`, mesmos ids da Loja em `app/consoles-loja.js`). Igual ao PS4/Bartop (`lume_feed_find_rom_url`). Teste `test-renova-console-341.js`. **L1/R1 passam reto por Emuladores (3.4.1):** sem a pergunta do modo emulação; entra-se clicando na aba ou em Entrar (`step` em `app/nav.js`). Teste `test-abas-sem-pergunta-341.js` e o grupo controle de `test/real/parte3.js`.

**Lista e capas:** como a lista da conta chega a cada aparelho, as contas ligadas e a ordem das capas estão em [docs/catalogo.md](docs/catalogo.md).

## 2. O caminho de uma mudança

1. Crie uma branch a partir do `main`. Nunca trabalhe direto no `main`.
2. Faça a correção **com um teste que falha no código antigo e passa no novo**, usando dados inventados.
3. Coloque o teste no workflow (no Bartop: `linux/tests/test-linux-config.sh`).
4. Leia o `git diff` inteiro e abra o PR. Os testes rodam sozinhos.
5. Teste no aparelho (parte 4), junte no `main` e publique **só com o OK do dono**.

## 3. Montar

Tudo é montado no GitHub (Actions). Não instale ferramentas no PC do dono para isso.

| O quê | Workflow | Tempo medido |
|---|---|---|
| PS4 | PS4 - gerar e publicar | 3 a 4 min (usa o kit `kit-ps4-1`) |
| Desktop | Desktop - gerar e publicar | 4 a 5 min (usa o kit `kit-desktop-1`) |
| Só o programa do Bartop | Linux - compilar o Lume | cerca de 4 min |
| Sistema completo do Bartop | Linux - gerar imagem de diagnóstico | do zero: 92 min; reaproveitando: 48 min |

### Bartop: só o que mudou é refeito

- **Emuladores** (`linux/cores/pecas.sh`): cada um fica guardado pronto, com uma etiqueta calculada da receita dele
  (versão, opções, remendos), do compilador e das bibliotecas. Se a etiqueta bate, ele é reaproveitado.
- **Resto do sistema:** `ccache`, que reaproveita cada arquivo já compilado.
- O resumo da execução diz o que foi reaproveitado, e o log mostra os minutos de cada peça.
- As peças do `main` servem para todos os PRs; as de um PR servem só para ele. O GitHub apaga o que fica uma semana sem
  uso ou passa de 10 GB. Se sumirem, a montagem só demora mais.
- **Na dúvida, monte do zero:** Run workflow com **do_zero** marcado. Para comparar duas montagens, use a lista
  `lume-arquivos` (Artifacts). Na comparação de 7/12/2026, 1.699 de 1.708 arquivos eram idênticos; nos outros 9 só
  mudavam a data da montagem e o nome da pasta.
- Um envio novo no mesmo PR **cancela** a montagem em andamento. Mudança só em `.md` ou em `linux/tests` não monta nada.

### Mudar um emulador do Bartop

1. Mude a linha dele em `linux/cores/cores.tsv` (versão, opções) ou ponha um `.patch` em `linux/cores/remendos/<nome>/`.
2. Rode `sh linux/cores/gerar-pacotes.sh`, que atualiza a receita em `linux/buildroot/external/package/`.
   PS1, SNES, N64 e PS2 têm a receita escrita à mão: edite direto nessa pasta.
3. Abra o PR. Só esse emulador é compilado de novo.

## 4. Testar no Bartop

- Acesso por SSH, só na rede de casa e só com a chave privada, que **não está** no repositório (ver `linux/README.md`).
- **Antes de reiniciar ou instalar, veja se há jogo aberto.** Os emuladores rodam dentro do Lume:
  `grep sce_module/lume_ /proc/$(pidof lume)/maps` mostra o que está aberto.
- **Instalar um sistema completo:** copie o `lume-sistema.tar.xz` para `/data`, rode
  `lume-atualizacao preparar ARQUIVO VERSAO` e reinicie. Jogos, saves, Wi-Fi, controles pareados e configurações ficam.
  Se o Lume novo não abrir, o anterior volta sozinho.
- **Ferramentas:** `lume-botao cruz|bola|cima|baixo|esquerda|direita|l1|r1` aperta um botão, `lume-botao foto` grava a
  tela em `/tmp/lume-tela.bmp`, `lume-wifi estado`, `lume-parear-controle lista`. O log é `/data/lume.log`.
- O log e a tela da Loja podem mostrar a lista do dono. Filtre endereços do log e não fotografe a Loja (regra 6).

## 5. Publicar

- **PS4 e Desktop:** rode o workflow no `main` com a versão nova, as notas e **publicar** marcado. **Um de cada vez:** os
  dois gravam a versão no `main`.
- **Bartop:** suba `linux/VERSAO`, monte, instale **essa** imagem no aparelho e teste. Depois rode **Bartop - publicar** com o
  número da execução da imagem. Ele não compila: assina o arquivo testado.
- **Bartop sem o aparelho por perto:** além dos testes, a imagem foi ligada numa máquina virtual (sistema e disco sobem; o
  Lume não desenha ali porque a máquina virtual não tem a placa de vídeo do Bartop, igual na 1.1.1), e a troca 1.1.1 → 1.2.0
  foi simulada com o `lume-atualizacao` da 1.1.1 numa pasta separada.
- Depois, confira se a soma (sha256) do arquivo publicado é a do manifesto `lume-…-update.json`.

## 6. Problemas já resolvidos (não refazer)

| Sintoma no Bartop | Causa | Onde está a correção |
|---|---|---|
| O segundo controle sem fio conecta, não responde e cai em 40 s | A placa RTL8822BE responde sobre a conexão 1 quando o sistema pergunta da 2 | `linux/buildroot/patches/linux/` |
| Nenhum controle comanda o menu | Só o controle 1 comanda, e o lugar dele ficava vazio quando ele saía | `linux/app/compat/lume_linux_principal.h` |
| O controle pareia e cai logo | Faltava o `uhid` no kernel | `linux/buildroot/linux.fragment` |
| O Bluetooth não acha controles | Ele voltou a achar quando a interface do Wi-Fi foi ligada; a ligação entre os dois não foi provada | `S41lume-bluetooth` |
| O Wi-Fi não lista redes | O `wpa_supplicant` estava sem EAP | `prepare-defconfig.sh` |
| Imagem cortada no projetor com adaptador HDMI→VGA | Ele confundia o sinal de 800x600 com outro | Resolvido na parede com 1024x768 em Configurações. A correção automática (`lume_modo.cpp`) não foi confirmada |
| Jogo de SNES a 50 quadros por segundo | Não é defeito: é jogo europeu (PAL). O emulador usa 1,4 ms dos 20 ms de cada quadro | — |
| Desktop 3.1.4: download da Loja/ROM falha com "HTTP 410. O arquivo não está mais nesse link." (o próprio link da lista venceu) | Só havia renovação quando o link redirecionava | `desktop/link-lista.js`: consulta de novo as listas (oficial, fontes padrão, ROMs, fontes do item) por código, nome exato ou URL antiga e troca só a URL, retomando do .part. `desktop/link-resolver.js`: MediaFire, Drive, Pixeldrain, Sendspace e archive.org/details viram link direto a cada tentativa; a fila guarda o link da lista. Testes `test-link-lista-314.js` e `test-link-resolver-314.js` |

## 7. Em aberto

1. **A placa de Bluetooth do Bartop travou uma vez** (7/12/2026), minutos depois de um reinício comum: parou de responder a
   tudo (`Opcode 0x2005 failed: -32`) e só voltou depois de tirar da tomada. Causa desconhecida. Não se repetiu: depois
   ela passou por um reinício, 38 minutos parada e 1h41 ligada. **Não recarregue o driver do Wi-Fi (`rtw88`) com a placa
   travada:** isso congelou o Bartop.
2. **Conexão Wi-Fi de verdade no Bartop:** a lista de redes funciona; conectar com senha e usar sem o cabo não foi testado.
3. **Visual novo (PS4 2.6.0, Bartop 1.2.0, Desktop 3.x):** publicado em 9/12/2026. O PS4 2.6.2 e o Bartop 1.2.1 já abriram nos aparelhos do dono.
   Conferir: abrir, fluidez, som, menu do jogo, capas, a lista chegando pela conta e instalar por cima com saves e conta.
   No Desktop ficaram sem teste: torrent de ponta a ponta, conexão com PS4 e Bartop de verdade e os emuladores 3D.
4. **PS4 2.6.4 (em teste):** modo emulador (a aba Emuladores pergunta se entra; dentro dele a Loja sai da memória por
   `listaTrocar(true)` e L1/R1 ou Bola perguntam se sai), letras 20% menores só no PS4 (`ps4/assets/fonts-ps4`, geradas por
   `gerar-visual.py`; o Bartop segue com `ps4/assets/fonts`) e a aba Jogos mais leve (sem os símbolos do fundo nas grades,
   cor do fundo em 200 ms). Falta conferir no PS4 de verdade. Os downloads continuam durante o modo emulador.
5. **Reiniciar e Desligar pelo menu do Bartop:** a janela abre e cancela; escolher as opções não foi testado.
6. **Ideia:** opção para rodar jogos europeus a 60 quadros (ficam mais lisos, porém até 20% mais rápidos).
7. **Montagem do Bartop:** dos 48 minutos, a maior parte agora é preparar as ferramentas de compilação. O próximo ganho
   seria guardá-las prontas.
8. **Link direto novo a cada tentativa (PS4 e Bartop, em teste):** para links de página do MediaFire, Google Drive, Pixeldrain, Sendspace e archive.org/details, o app abre a página de novo antes de cada tentativa (também ao retomar e depois de 401/403/404/410) e baixa pelo link direto que sair dela (`ps4/SDL2/lume_resolver.h`, teste `ps4/tests/test_resolver.sh`). A fila e o `.part.src` guardam só o link da LISTA. Captcha, arquivo removido ou login: nota em português e o item para de tentar. Site desconhecido: baixa pelo próprio link. Falta conferir com links de verdade nos aparelhos (o teste usa páginas inventadas).
9. **Modo TV do Bartop (1.2.6):** Spotify completo (o site oficial num Chrome sem janela, `linux/app/compat/lume_spotify.cpp` + `lume_web.cpp`), com login e busca no próprio Bartop. OPTIONS + SHARE (Start + Select) abrem e escondem o painel à direita em qualquer tela; dentro do jogo o jogo fica em espera; R3 amplia. O spotifyd não sobe mais. Aba TV com streaming no Chrome e espelhamento de iPhone e Android. Detalhes: `linux/README.md`, seção Modo TV.
10. **Torrent de coleção (Desktop 3.5.0, em teste):** na Administração, Planilha > "Torrent de coleção". Cole o magnet de um torrent
   com muitos jogos (qualquer sistema: arcade, SNES, Mega Drive…). O app lê só a lista de arquivos, sem baixar nada, e cada jogo vira um card de ROM.
   O console vem da pasta de cada arquivo; quando a pasta não diz, vale o console informado. O link de cada card é o magnet com `so=<índice>`
   (BEP 53), e o motor (`desktop/torrent-engine.js`) baixa só aquele arquivo. Sem `so=`, os torrents comuns baixam inteiros, como antes.
   Jogos repetidos de outras fontes caem no mesmo card (mesmo nome e console). **PS4 e Bartop ainda não recebem esses cards** (`cloud/catalogo.js`
   os deixa de fora): o motor deles baixaria o torrent inteiro. Falta ensinar `ps4/torrent` a baixar um arquivo só. Arcade (MAME) que precisa de
   BIOS ou de jogo pai ainda não puxa esses arquivos junto. Teste: `desktop/test/test-torrent-colecao-350.js` e `cloud/test-colecao.mjs`.
