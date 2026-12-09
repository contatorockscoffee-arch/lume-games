#!/bin/sh
# Lista trocada com o app aberto. O primeiro argumento troca a pasta do código, para conferir que a versão antiga falha.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); C=${1:-$P/SDL2}; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
g++ -O1 -std=gnu++17 -fno-exceptions -w -I "$C" -o "$T/t" "$P/tests/test_troca.cpp" "$C/lume_core.cpp"
"$T/t" > "$T/o"; cat "$T/o"
printf 'memoria=estavel\ncards=2\n' | cmp -s - "$T/o" || { echo "FALHOU: troca da lista"; exit 1; }
echo "ok: trocar a lista não vaza memória e mantém os cards juntados"
