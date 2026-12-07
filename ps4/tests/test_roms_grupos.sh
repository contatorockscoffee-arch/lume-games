#!/bin/sh
# Loja > ROMs: mesmo nome e mesmo console viram um card com opções de download. Roda no Linux (ubuntu do GitHub).
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
g++ -O1 -std=gnu++17 -fno-exceptions -w -I "$P/SDL2" -o "$T/t" "$P/tests/test_roms_grupos.cpp" "${1:-$P/SDL2/lume_core.cpp}"
"$T/t" > "$T/saida"; cat "$T/saida"
printf 'cards=5\ncapa=sim sim\nopcoes=1 2 3 1\nbaixada=2 joga\n' | cmp -s - "$T/saida" || { echo "FALHOU: ROMs iguais não viraram um card"; exit 1; }
echo "ok: ROMs iguais viram um card com opções"
