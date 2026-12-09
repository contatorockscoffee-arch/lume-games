#!/bin/sh
# Renovar o link a partir do mesmo link (ver test_resolver.cpp). Roda no Linux, sem rede, dados inventados.
# $1 (opcional): outro lume_resolver.h para comparar (ex.: a versão que não resolve nada).
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
I="-I $P/SDL2"
if [ -n "$1" ]; then mkdir "$T/h"; cp "$1" "$T/h/lume_resolver.h"; I="-I $T/h $I"; fi
g++ -O1 -std=gnu++17 -fno-exceptions -Wall -Wno-unused-function $I -o "$T/t" "$P/tests/test_resolver.cpp"
if "$T/t" "$T"; then echo "ok: resolver"; else echo "FALHOU: resolver"; exit 1; fi
