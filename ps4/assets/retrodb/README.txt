Lume Retro - base de dados offline de jogos
============================================

Gerado por tools/retro/gen-gamedb.mjs
(node tools/retro/gen-gamedb.mjs [--refresh] [--only=sistema1,sistema2,...] [--out=pasta]).
Nao edite a mao: rode o script de novo para atualizar.

Arquivos: um por sistema (nes, snes, gb, gbc, gba, megadrive, mastersystem, gamegear,
ps1, atari2600, arcade, sg1000, segacd, pcengine, pcenginecd, supergrafx, ngp, ngpc,
wonderswan, wonderswancolor, virtualboy, atarilynx, atari7800, atari5200, atari800,
colecovision, msx, msx2, vectrex, intellivision, o2em, pokemini, gameandwatch,
zxspectrum, zx81, amstradcpc, thomson, neocd, fbneo), extensao .tsv, UTF-8, quebra de linha LF, sem cabecalho,
ordenados pela chave (ordem de bytes UTF-8). Uma linha por jogo, 8 colunas separadas
por TAB:

  chave  titulo  genero  desenvolvedor  ano  jogadores  boxart  resumo

- chave / titulo: consoles = nome do jogo no padrao do RetroArch (nome No-Intro/Redump
  com os caracteres & * / : ` < > ? \ | trocados por _), igual ao nome do arquivo de
  capa. Arcade/fbneo = nome curto do romset (nome do .zip); titulo = nome completo.
  Sistemas de disco (ps1, segacd, pcenginecd, neocd) usam os nomes Redump.
  Micros (atari800, zx81, amstradcpc, thomson) tambem trazem nomes TOSEC; zxspectrum
  usa os nomes do World of Spectrum (os mesmos das capas).
- genero: traduzido para portugues (ex.: Platform -> Plataforma); generos sem traducao
  ficam como no original.
- desenvolvedor: developer (ou publisher se nao houver); no arcade/fbneo, o fabricante.
  Nos nomes TOSEC sem metadados, ano e editora saem do proprio nome "(1985)(Editora)".
- ano: 4 digitos ou vazio. jogadores: numero inteiro ou vazio.
- boxart: 1 se existe Named_Boxarts/<titulo>.png no libretro-thumbnails, senao 0.
- resumo: so no arcade e no fbneo (primeiro paragrafo do history.dat, em ingles, ate
  ~280 caracteres); vazio nos consoles.
- Nomes sem metadados herdam os dados de outro nome do mesmo sistema com o mesmo titulo
  base (texto antes do primeiro "(" ou "[").

Fontes e licencas
-----------------
- libretro-thumbnails (https://github.com/libretro-thumbnails): apenas a lista de nomes
  das capas (Named_Boxarts). Os repositorios nao declaram licenca; as imagens pertencem
  aos respectivos detentores de direitos.
- libretro-database (https://github.com/libretro/libretro-database), pasta metadat/
  (no-intro, redump, genre, developer, publisher, releaseyear, maxusers e
  "Sony - PlayStation.dat"; no segundo lote tambem headered, homebrew,
  lost-level-archive, tosec e fbneo-split/"FBNeo - Arcade Games.dat") e pasta dat/
  ("Handheld Electronic Game", "Sinclair - ZX Spectrum" [World of Spectrum],
  "Sinclair - ZX 81", "Amstrad - CPC" [clean-cpc-db]): Creative Commons
  Attribution-ShareAlike 4.0 (CC BY-SA 4.0). Estes dados derivados seguem a mesma licenca.
  Nomes usados no libretro-database / libretro-thumbnails no segundo lote:
    sg1000       Sega - SG-1000                      / Sega_-_SG-1000
    segacd       Sega - Mega-CD - Sega CD (redump)   / Sega_-_Mega-CD_-_Sega_CD
    pcengine     NEC - PC Engine - TurboGrafx 16     / NEC_-_PC_Engine_-_TurboGrafx_16
    pcenginecd   NEC - PC Engine CD - TurboGrafx-CD  / NEC_-_PC_Engine_CD_-_TurboGrafx-CD
    supergrafx   NEC - PC Engine SuperGrafx          / NEC_-_PC_Engine_SuperGrafx
    ngp          SNK - Neo Geo Pocket                / SNK_-_Neo_Geo_Pocket
    ngpc         SNK - Neo Geo Pocket Color          / SNK_-_Neo_Geo_Pocket_Color
    wonderswan   Bandai - WonderSwan                 / Bandai_-_WonderSwan
    wonderswancolor Bandai - WonderSwan Color        / Bandai_-_WonderSwan_Color
    virtualboy   Nintendo - Virtual Boy              / Nintendo_-_Virtual_Boy
    atarilynx    Atari - Lynx                        / Atari_-_Lynx
    atari7800    Atari - 7800                        / Atari_-_7800
    atari5200    Atari - 5200                        / Atari_-_5200
    atari800     Atari - 8-bit Family                / Atari_-_8-bit_Family
    colecovision Coleco - ColecoVision               / Coleco_-_ColecoVision
    msx          Microsoft - MSX                     / Microsoft_-_MSX
    msx2         Microsoft - MSX2 (+ "Microsoft - MSX 2") / Microsoft_-_MSX2
    vectrex      GCE - Vectrex                       / GCE_-_Vectrex
    intellivision Mattel - Intellivision             / Mattel_-_Intellivision
    o2em         Magnavox - Odyssey2 (+ "Magnavox - Odyssey 2") / Magnavox_-_Odyssey2
    pokemini     Nintendo - Pokemon Mini             / Nintendo_-_Pokemon_Mini
    gameandwatch Handheld Electronic Game (dat/)     / Handheld_Electronic_Game
    zxspectrum   Sinclair - ZX Spectrum +3 + dat/Sinclair - ZX Spectrum / Sinclair_-_ZX_Spectrum
    zx81         Sinclair - ZX 81 (dat/)             / Sinclair_-_ZX_81
    amstradcpc   Amstrad - CPC (dat/ + tosec)        / Amstrad_-_CPC
    thomson      Thomson - MOTO (tosec)              / Thomson_-_MOTO
    neocd        SNK - Neo Geo CD (redump)           / SNK_-_Neo_Geo_CD
    fbneo        FBNeo - Arcade Games (fbneo-split)  / FBNeo_-_Arcade_Games
  segacd e neocd so tem nomes (o libretro-database nao tem genero/ano para eles);
  pcenginecd quase nao tem metadados.
- MAME 2003-Plus (vendor/cores/mame2003-plus-libretro/metadata): mame2003-plus.xml sob a
  licenca nao comercial classica do MAME 0.78; catver.ini do progetto-SNAPS
  (http://www.progettosnaps.net/catver/); history.dat (c) 2000-2006 History.dat /
  arcade-history.com, distribuicao com fins comerciais proibida sem autorizacao.
  Tambem usados no fbneo.tsv (genero, jogadores e resumo) quando o nome curto do romset
  coincide com o do MAME 2003-Plus (ou com outro romset do mesmo titulo base).
