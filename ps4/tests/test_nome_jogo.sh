#!/bin/sh
# 2.6.3: o PS4 e o Bartop limpam o nome do arquivo igual ao Lume do PC (nomeDoJogo/serialDoTexto de capas-chave.js),
# senão a capa que o PC grava no pacote não é achada. Nomes inventados + 3000 combinações sorteadas.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > "$T/t.cpp" <<'C'
#include <stdio.h>
#include "lume_nome_jogo.h"
#include "lume_capas.h"
int main() { char l[1024]; while (fgets(l, sizeof l, stdin)) { int n = 0; while (l[n] && l[n] != '\n') n++; l[n] = 0;
  char o[512], s[16], k[600]; lume_nome_jogo(l, o, sizeof o); lume_serial_do_texto(l, s, sizeof s);
  if (!lume_capas_make_key("rom", "ps4", o, k, sizeof k)) k[0] = 0;   // chave da capa do jogo de PS4 sem código
  printf("%s\t%s\t%s\n", o, s, k); } }
C
g++ -O1 -std=gnu++17 -w -I "$P/SDL2" -o "$T/t" "$T/t.cpp" "$P/SDL2/lume_capas.cpp"
node - "$T/nomes" <<'JS'
const fs = require('fs'); const fixos = [
 'Jogo Teste - [US] [EN] [1.04].pkg', 'Jogo Teste [CUSA90001][v1.09].pkg', 'Jogo.Teste.CUSA90001.v1.02.Update.pkg', 'Jogo_Teste_PS4_FAKE.pkg',
 'Jogo Teste (USA, Europe).chd', 'Jogo Teste - Outro Nome - [EU] [EN] [2.20].pkg', 'IV0000-CUSA90002_00-JOGOTESTE00000.pkg', 'Jogo Teste v1,02a.pkg',
 'Jogo Teste FW 9.00 Backported.pkg', 'Jogo Teste.part1.rar', 'Jogo Teste.7z.001', 'Jogo Teste.r01', 'Jogo Teste NTSC-U.iso', 'Jogo Teste Multi5 Repack.pkg',
 'Ōkami Teste – [JP].pkg', 'Teste: Ação – Edição.pkg', '  [US] .pkg', '.pkg', '', 'Jogo (sem fim.pkg', 'SLUS-90001 Jogo Teste.bin', 'Jogo Teste a1234 v5678 12.34.pkg',
 'Jogo Teste UNLOCKED DLC.pkg', 'Jogo-Teste-PS2.iso', 'Jogo Teste +.pkg', 'Jogo Teste v1.02.3x.pkg', 'Jogo Teste fw9.00a.pkg', 'CUSA900012 Jogo.pkg', 'xCUSA90001 Jogo.pkg'];
const P = ['Jogo','Teste','Ação','v1.02','V2.0.1a','v1234','a2023','09.00','FW 9.00','fw5','update','PATCH','backported','fake','FPKG','PS4','ps5','PSX','USA',
 'eur','jpn','PAL','ntsc-j','NTSC','multi','MULTI3','repack','fixed','full','DLC','unlock','unlocked','CUSA90001','cusa-90002','SLES_90003','PPSA 90004','[EU]','(USA)',
 '{x}','[1.04]','(','-','–',':','+','_','.','  ','2','III','The'];
const SEP = [' ', ' ', ' ', '.', '_', '-', ' - ', '', ', '], EXT = ['', '.pkg', '.PKG', '.iso', '.chd', '.zip', '.7z.001', '.part2.rar', '.r00', '.bin.zip', '.txt'];
let r = 7; const rnd = n => { r = (r * 1103515245 + 12345) % 2147483648; return r % n; };
const out = [...fixos];
for (let i = 0; i < 3000; i++) { let s = ''; for (let k = 1 + rnd(7); k > 0; k--) s += P[rnd(P.length)] + SEP[rnd(SEP.length)]; out.push(s + EXT[rnd(EXT.length)]); }
fs.writeFileSync(process.argv[2], out.join('\n') + '\n');
JS
"$T/t" < "$T/nomes" > "$T/c"
node -e 'const K=require(process.argv[1]),fs=require("fs");const l=fs.readFileSync(process.argv[2],"utf8").split("\n");l.pop();
 process.stdout.write(l.map(x=>{const n=K.nomeDoJogo(x);return n+"\t"+K.serialDoTexto(x)+"\t"+K.keyFor({tipo:"jogo",plataforma:"ps4",nome:n})}).join("\n")+"\n")' "$P/../desktop/app/capas-chave.js" "$T/nomes" > "$T/js"
if ! cmp -s "$T/c" "$T/js"; then echo "FALHOU: o nome do jogo ou a chave da capa sai diferente no PC e no PS4:"; paste "$T/nomes" "$T/c" "$T/js" | awk -F'\t' '$2!=$5||$3!=$6||$4!=$7' | head -15; exit 1; fi
[ "$(sed -n 1p "$T/c")" = "$(printf 'Jogo Teste\t\trom/ps4/jogoteste')" ] || { echo "FALHOU: 'Jogo Teste - [US] [EN] [1.04].pkg' deveria virar 'Jogo Teste'"; exit 1; }
echo "ok: $(wc -l < "$T/nomes") nomes de arquivo viram o mesmo nome de jogo no PC, no PS4 e no Bartop"
