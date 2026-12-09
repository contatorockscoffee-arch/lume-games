#!/bin/sh
# Renovação de link vencido no PS4/Bartop (ver test_renovar_link.cpp). Roda no Linux, sem rede, dados inventados.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
g++ -O1 -std=gnu++17 -fno-exceptions -w -I "$P/SDL2" -o "$T/t" "$P/tests/test_renovar_link.cpp" "${1:-$P/SDL2/lume_core.cpp}"
if "$T/t" "$T"; then echo "ok: renovação de link"; else echo "FALHOU: renovação de link"; exit 1; fi
