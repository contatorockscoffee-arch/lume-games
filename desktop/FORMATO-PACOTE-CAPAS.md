# Pacote de capas do Lume — formato v1

Um só banco de capas do dono serve o Lume desktop e o Lume PS4. Este arquivo é o contrato entre os dois.
Código de referência: `app/capas-chave.js` (chaves, normalização, FNV-1a 64), `owner-covers.js` (exportador), `capas-pacote.js` (leitura no desktop).

## 1. Chave de uma capa (string, UTF-8)

| Tipo | Chave | Observação |
|---|---|---|
| ROM | `rom/<console>/<nome normalizado>` | `<console>` = id do `retro-consoles.js`: `nes snes n64 gb gbc gba nds virtualboy megadrive mastersystem gamegear sg1000 segacd sega32x saturn ps1 psp pcengine ... ps2 ps3 gamecube wii wiiu 3ds dreamcast xbox switch arcade` |
| PS4 / PKG | `ps4/<TITLE_ID>` | maiúsculas, só A-Z0-9. Ex.: `ps4/CUSA04893` |
| PS1/PS2 com serial | `serial/<SERIAL>` | maiúsculas, só A-Z0-9 (`SLUS-00001` → `SLUS00001`) |
| homebrew / emulador | `hb/<slug>` | minúsculas, `a-z0-9` e `-`; sem acento; `-` no começo/fim removidos |
| capa do catálogo | `url/<hash>` | FNV-1a 64 (16 hex) do endereço da capa; a enviada ao servidor vale de `/catalog/capa/` em diante. Serve quando o nome não acha nada |

### Nome normalizado (ROM)
Parte do nome do arquivo **sem a extensão**. Passos, nesta ordem:
1. Remover todo grupo `(...)` e `[...]` (com o espaço antes).
2. Remover acentos (decompor em NFD e apagar as marcas U+0300–U+036F).
3. Minúsculas.
4. Trocar `&` por ` and `.
5. Separar em palavras com tudo que não for `a-z0-9`.
6. A palavra `the` (em qualquer posição) **some**.
6b. Palavra **inteira** romana vira número: `ii→2 iii→3 iv→4 v→5 vi→6 vii→7 viii→8 ix→9 x→10` (o `i` sozinho NÃO muda).
7. Juntar as palavras sem separador.

(Igual ao `loose()` de `tools/buscar-capas.mjs` e ao `lume_capas_norm` do PS4.)

Vetores:

| Nome | Normalizado |
|---|---|
| `Super Mario Bros. 3 (USA) (Rev 1)` | `supermariobros3` |
| `Pokémon - Edição Vermelha (Brazil)` | `pokemonedicaovermelha` |
| `Final Fantasy VII (USA) (Disc 1)` | `finalfantasy7` |
| `Legend of Zelda, The - A Link to the Past (USA)` | `legendofzeldaalinktopast` |
| `The Legend of Zelda (USA)` | `legendofzelda` |
| `Sonic & Knuckles [!]` | `sonicandknuckles` |
| `Mega Man X` | `megaman10` |

### Hash FNV-1a de 64 bits
Sobre os bytes UTF-8 da chave: `h = 0xcbf29ce484222325`; para cada byte `h ^= b; h *= 0x100000001b3` (mod 2^64). Vetores oficiais: `""→cbf29ce484222325`, `"a"→af63dc4c8601ec8c`, `"foobar"→85944171f73967e8`. Das chaves:

| Chave | keyHash (hex) |
|---|---|
| `rom/nes/supermariobros3` | `be4e74486f0490a7` |
| `ps4/CUSA04893` | `1dd66ad8d9546ccb` |
| `serial/SLUS00001` | `0218036d7af031f0` |
| `hb/pkg-installer` | `ba0be2be0b53c96f` |

## 2. Desktop: pasta `capas/` (em `extraResources`)

```
capas/indice.json
capas/img/<id>.jpg        JPEG baseline 240x320, qualidade ~82
capas/CREDITOS.txt        origens (libretro-thumbnails, Wikipédia/Wikimedia, manuais)
```
`indice.json`:
```json
{"v":1,
 "capas":{"<chave>":"<id>"},
 "ids":{"<id>":{"w":240,"h":320,"origem":"libretro|wikipedia|playstation-store|manual","fonte":"<url ou nome do arquivo>"}},
 "gerados":["<chave>"]}
```
- Várias chaves podem apontar para o mesmo `<id>` (o `<id>` é o início do SHA-1 do conteúdo, 16 hex).
- Itens **gerados** não têm imagem: ficam só em `"gerados"` (campo opcional; leitores antigos podem ignorar) e o app desenha a capa.
- `capas/descricoes.json` (opcional, desktop): `{"v":1,"itens":{"<console>:<nome tolerante>":{"descricao","fonte","url","idioma"}}}`: descrições curtas em português que o dono juntou; o painel mostra "Fonte: ...".
- O app usa o pacote primeiro. Com pacote (ao menos uma capa) e sem o modo dono, **não há busca automática nem botão de buscar capa**.

## 3. PS4: arquivo único `capas.pak`

Little-endian. Saída padrão: `...\lume-games\ps4-sdl-retro\assets\misc\capas.pak`.

```
offset 0   : "LCP1"            (4 bytes)
offset 4   : u32 contagem
offset 8   : u32 reservado = 0
offset 12  : u32 reservado = 0
offset 16  : contagem x entrada de 16 bytes, ORDENADAS por keyHash (u64 crescente):
               u64 keyHash   (FNV-1a 64 da chave)
               u32 offset    (desde o início do arquivo)
               u32 tamanho
depois     : blobs JPEG baseline 120x160, qualidade ~85 (~7 KB cada)
```
- Chaves iguais (mesma imagem) **compartilham o mesmo offset**.
- Itens gerados não entram no `.pak` (o PS4 desenha a capa quando a chave não existe).
- Busca: busca binária por `keyHash`. Colisão de hash entre chaves diferentes é checada no exportador (avisa e mantém a primeira).

### `capas-grandes.pak` (estante do PS4 e do Bartop)
Mesmo formato e mesmas chaves do `capas.pak`, com JPEG de até 360x480: o tamanho da própria imagem se ela for menor, nunca ampliada. Sem a cópia grande, vai a de 240x320.
- O `capas.pak` continua em 120x160: os Bartops já instalados baixam esse arquivo da release.
- O app usa as grandes só na estante, numa thread à parte, e só se forem a mesma imagem do `capas.pak`.
- Ao juntar, a mesma imagem (mesmo `<id>`) pode ser trocada por uma maior; outra imagem não entra. Limite de 600 MB: o que passar fica só com a de 120x160.
- Enquanto a release não tem esse arquivo, `.github/scripts/baixar-capas.sh` o monta com as de 240x320 do desktop.

## 4. Exportar

Com o Lume instalado/dev, no modo dono (arquivo `owner.json` no `userData`, ex.: `%APPDATA%\Lume Homebrew\owner.json`; nunca vai no instalador): tela **Capas → Gerar pacote**, ou pela linha de comando:
```
electron . --exportar-capas --alvo desktop   (escreve ./capas  -> extraResources)
electron . --exportar-capas --alvo ps4       (escreve capas.pak no caminho padrão acima)
opções: --saida <pasta ou arquivo>   --biblioteca <pasta "Lume Games Data">
```
O banco do dono fica em `<Lume Games Data>\owner\capas\` (`banco.json`, `orig/`, `img/`).
