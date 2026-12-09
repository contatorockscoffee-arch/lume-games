#!/bin/sh
# Console escrito por extenso, com o fabricante, com hífen ou acento: o item entra na Loja. Antes sumia sem aviso. Usa a tabela e a
# função de verdade (lume_retro.cpp); o primeiro argumento troca o arquivo, para conferir que a versão antiga falha.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; R=${1:-$P/SDL2/lume_retro.cpp}
{
    printf '#include <stdio.h>\n#include <stdint.h>\n#include <string.h>\n#include <strings.h>\n#include "lume_core.h"\n#include "lume_nomes_consoles.h"\n'
    grep -oE '\bK_[A-Z0-9]+' "$R" | sort -u | awk 'BEGIN{printf "enum {"} {printf "%s,", $0} END{print "K_FIM};"}'
    sed -n '/^enum { SF_CUE = 1/,/^\/\/ Texto de baixo do card/p' "$R"
    sed -n '/^static const char\* extOf(/p; /^static bool extIn(/,/^}/p' "$R"
    echo 'static void registerSystems() { for (int s = 0; s < NSYS; s++) sysOn[s] = strcmp(SYSTEMS[s].folder, "saturn") != 0; }   // este aparelho não tem o do Saturn'
    sed -n '/^int lume_retro_sys_for(/,/^}/p' "$R"
    echo 'int main(int n, char** a) { for (int i = 1; i < n; i++) { int s = lume_retro_sys_for(a[i], "jogo.zip"); printf("%s ", s >= 0 ? SYSTEMS[s].folder : s == -2 ? "desligado" : "?"); } }'
} > "$T/t.cpp"
g++ -O1 -std=gnu++17 -w -I "$P/SDL2" -o "$T/t" "$T/t.cpp"
O=$("$T/t" snes "Super Nintendo" "Super Nintendo Entertainment System" "Sega Genesis" "mega-drive" "Sony PlayStation" "PlayStation 1" "Nintendo Entertainment System" "Nintendo Game Boy Advance" "Master System" "Pokemon Mini" "Odyssey 2" "Nintendo 64" "Atari 2600" "Neo-Geo CD" "Sega Saturn" "Console Inventado" "PS5" "Nintendo Wii")
E="snes snes snes megadrive megadrive ps1 ps1 nes gba mastersystem pokemini o2em n64 atari2600 neocd desligado ? ? ? "
[ "$O" = "$E" ] || { echo "FALHOU: console não reconhecido"; echo "  veio: $O"; echo "  era:  $E"; exit 1; }
echo "ok: console por extenso é reconhecido, e o desconhecido continua desconhecido"
