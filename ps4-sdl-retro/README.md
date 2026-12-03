> **Antes de mexer neste projeto, leia [`../LEIA-ANTES-PS4.md`](../LEIA-ANTES-PS4.md)** — principalmente a seção 8 (Lume Retro).

> **Contrato de compatibilidade:** leia [`COMPATIBILITY-CONTRACT.md`](COMPATIBILITY-CONTRACT.md) antes de alterar catálogo, downloads, capas, navegação ou emuladores. Ele lista o comportamento que todas as versões devem preservar.

# Lume Games PS4 (2.3.1) — o antigo "Lume Retro"

> **Regra atual:** o canal online publica sempre o PKG completo. Ao receber uma versão nova, o usuário deve fechar o Lume, excluir a instalação anterior e instalar o arquivo completo pelo Package Installer do GoldHEN. Patches só são gerados mediante solicitação explícita e não são o fluxo padrão. Excluir um jogo/PKG ou trocar a versão do Lume nunca remove o `.part`; a retomada fica disponível.

> **2.4.0 — Loja nova e perfil (igual ao desktop):** a Loja tem só Jogos, Homebrew e emuladores e ROMs (sem Home), com a fileira de consoles sempre à mostra; o cabeçalho mostra o avatar da conta Lume em vez do e-mail; Configurações › Seu perfil escolhe o avatar (o mesmo do desktop). Os emuladores não mudaram. Seção 8.22 do LEIA-ANTES.

> **2.3.7 — navegação mais leve:** as capas são lidas e descomprimidas numa thread própria (o controle não trava mais ao rolar a grade ou trocar de aba), com pôster pronto em `/data/lume-retro/covers-mini`; contadores do topo e ordenação não são mais refeitos a cada quadro; o card e o painel "Selecionado" ficaram mais baratos de desenhar; downloads e sincronização de capas não redesenham a tela a cada passo. Seção 8.21 do LEIA-ANTES.

> **2.3.0 — navegação nova:** cabeçalho fixo (Loja, Games, ROMs, Downloads, Emuladores, Configurações) só com L1/R1; Loja com seções Home, Jogos e Homebrew e emuladores; barra A–Z com L2/R2; ordenação na fileira de cima; busca com teclado próprio que filtra enquanto digita. Seção 8.20.

> **2.2.2:** instalar PKG dentro do Lume pelo mesmo caminho das lojas homebrew com GoldHEN (AppInstUtil), com o Bgft como reserva. Seção 9.5.

> **2.2.1:** contador de FPS e temperatura do PS4 na tela (Configurações ou menu de pausa) e som do PS1 mais liso. Seção 8.19.

> **2.2.0 — emuladores mais rápidos:** PS1 com recompilador (Lightrec), imagem escalada em 3 threads direto na tela, todos os emuladores compilados para a CPU do PS4, modo emulador em tela cheia (carrega só o console aberto) e até 4 jogadores (multitap no PS1, SNES e Mega Drive). Detalhes em `../LEIA-ANTES-PS4.md`, seção 8.19.

> **1.9.9 — atualização online, sem FTP:** o app procura versão nova ao abrir, confere a assinatura, baixa em segundo plano (retomando se a conexão cair) e mostra "Instalar agora". Para publicar uma versão: compile e rode `node tools/release/publicar-ps4.mjs --notas "O que mudou"`. A chave privada fica em `%USERPROFILE%\.lume\ps4-update-key.pem`; faça uma cópia de segurança dela. Detalhes em `../LEIA-ANTES-PS4.md`, seção 8.18.

> **1.8.0:** é a 1.7.9 mais o convite da conta Lume ("Salve suas coisas na nuvem: entre ou crie sua conta"). O convite aparece ao abrir o app sem conta e ao tentar sincronizar sem conta. O login é feito pelo celular, com QR e código, e não se digita senha no PS4. Detalhes em `../LEIA-ANTES-PS4.md`, seção 8.17.

> **1.7.0:** duas filas de download. A fila de **PKG** vai para `/user/data/pkg`; a fila de **ROMs** vai para `/data/lume/roms/<console>`, a partir das listas de ROMs que você adiciona em Configurações → Listas de ROMs. O formato da lista e o caminho completo estão em `../LEIA-ANTES-PS4.md`, seção 8.16.

O Lume com **emuladores dentro**. Este é um ramo novo, alinhado com a base 1.3.4 do Lume Homebrew, que continua intacta em `../ps4-sdl-1.0.0`. O cache do app fica em `/data/lume-retro`, separado do Lume Homebrew.

- **ID próprio:** `LUME00003` / `IV0000-LUME00003_00-LUMERETRO0000000`. Instala ao lado dos outros Lume.
- **Aba Emuladores:** os **seus backups**, rodando nos cores libretro. São 44 consoles: Nintendo (NES a GBA, Virtual Boy, Pokémon Mini, Game & Watch), Sega (Master System a Mega CD, SG-1000), PlayStation, NEC (PC Engine, CD, SuperGrafx), SNK (Neo Geo Pocket, Neo Geo CD), WonderSwan, Atari (2600, 5200, 7800, 8-bit, Lynx), ColecoVision, Intellivision, Odyssey², Vectrex, MSX, ZX Spectrum, ZX81, Amstrad CPC, Thomson, fliperama (MAME 2003-Plus e FinalBurn Neo), além de Cave Story (já vem junto), Mr.Boom, Doom, Quake e Lutro.
- **Aba Homebrew:** o catálogo de homebrew e emuladores para baixar e instalar, como na 1.3.x.
- **Capas e informações:** vêm do libretro-thumbnails e do libretro-database, como no RetroArch. A base offline fica em `assets/retrodb`.

## Onde colocar os jogos

Coloque os jogos por FTP (GoldHEN, porta 2121) em `/data/lume/roms/<pasta>`, ou num pendrive em `lume/roms/<pasta>`:

Os nomes de pasta do **Batocera e do RetroBat** também valem, e maiúsculas não importam. Alguns exemplos:

| Pasta (e outros nomes aceitos) | Console |
|---|---|
| `nes` (famicom, fds) / `snes` (sfc, snesh) | Nintendo / Super Nintendo |
| `gb` `gbc` `gba` `virtualboy` `pokemini` `gameandwatch` | portáteis Nintendo |
| `megadrive` (genesis) / `mastersystem` / `gamegear` / `segacd` (megacd) / `sg1000` | Sega |
| `ps1` (psx) | PlayStation: .cue (+ .bin) .chd .pbp .m3u .iso |
| `arcade` (mame, cps1, cps2, neogeo) / `fbneo` (cps3) / `neocd` | fliperama e Neo Geo CD |
| `pcengine` (tg16) / `pcenginecd` / `supergrafx` | NEC |
| `ngp` `ngpc` `wonderswan` `wonderswancolor` `atarilynx` | outros portáteis |
| `atari2600` `atari5200` `atari7800` `atari800` | Atari |
| `colecovision` `intellivision` `o2em` (odyssey2) `vectrex` | outros consoles |
| `msx` `msx2` `zxspectrum` `zx81` `amstradcpc` `thomson` | micros |
| `cavestory` `prboom` (doom) `tyrquake` (quake) `lutro` | jogos de PC |

A lista completa, com extensões, fica na tabela `SYSTEMS` de `SDL2/lume_retro.cpp`.

Os nomes no padrão No-Intro/Redump (ex.: `Super Mario World (USA).sfc`) acham a capa certa. As BIOS ficam em `/data/lume/bios`; quais cada console pede está em `../LEIA-ANTES-PS4.md`, seção 8.13.

## Durante o jogo

- Options = Start, touchpad = Select.
- **L3 + R3** (ou **segurar o touchpad**) abre o menu: Continuar, Salvar estado, Carregar estado, Trocar disco (PS1), Reiniciar e Sair.
- O save do cartucho é gravado sozinho em `/data/lume/saves`.

## Compilar

1. Os cores (`OO_PS4_TOOLCHAIN` definido): `node tools/retro/build-core.mjs <core>`, para cada um em `tools/retro/cores/`. Só é preciso quando o código de um core muda.
2. O app, a partir de `SDL2` (com `OO_PS4_TOOLCHAIN` e o LLVM no PATH): `.\build.bat x64\Release lume ..`
3. A prévia da interface no PC: `preview\build-preview.ps1` (as imagens saem em `preview\out`).

## Licenças dos cores

Cada core mantém a licença da sua pasta em `vendor/cores`:

- FCEUmm, Gambatte, PCSX ReARMed e Stella: GPL-2.0.
- mGBA: MPL-2.0.
- Snes9x, Genesis Plus GX e MAME 2003-Plus: **uso não comercial**.

O Lume Retro é distribuído grátis, com o código junto.
# Regra de manutenção das fontes

Sempre que o Cloud recriar ou editar o PKG, conferir e restaurar as fontes
padrão antes do build final. O catálogo não pode voltar apenas com dados de
teste. As fontes de PKG ficam declaradas em `SDL2/main.cpp` (`FEEDS[]`) e as
listas embutidas ficam em `assets/misc/`.

Para downloads de jogos, manter o fluxo em três tentativas: (1) URL original
com o cliente HTTP do PS4; (2) a mesma URL com BearSSL/TLS alternativo, para
redirecionamentos do Archive.org e hosts ECDSA; (3) fallback pkg-zone quando
houver `title_id`. Esse fluxo deve ser preservado ao fazer qualquer merge ou
regenerar o PKG.

As duas fontes Archive convertidas para ROMs são geradas por
`tools/retro/generate-archive-rom-list.mjs` e gravadas em
`assets/misc/archive-roms.json`. Execute o gerador antes do build para não
perder as entradas.
