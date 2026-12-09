#!/bin/sh
# Capa da estante: sai nítida do capas-grandes.pak, fora da linha do controle; outra imagem não entra no lugar da que está na tela e a escolhida
# pela pessoa vence. Usa as funções do próprio app. O primeiro argumento troca a pasta do código, para conferir que a versão antiga falha.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); C=${1:-$P/SDL2}; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
{
    sed -n '/^static uint8_t\* shrinkRGBA(/,/^}/p; /^static void loadCapasPacote(/,/^}/p; /^static LumeCapasPacote capasGrandes/p' "$C/main.cpp"
    grep -q '^static LumeCapasPacote capasGrandes' "$C/main.cpp" || echo 'static LumeCapasPacote capasGrandes = {"misc/capas-grandes.pak", nullptr, 0};'
    sed -n '/^struct ArteJob /p; /^static uint32_t. origPx/,/^static int arteMain(/p' "$C/lume_app_tela.h" | sed '$d'
    grep -q 'struct ArteJob .*bk' "$C/lume_app_tela.h" || echo '#define ANTIGO'
} > "$T/recorte.h"
g++ -O1 -g -fsanitize=address,undefined -std=gnu++17 -w -I "$T" -I "$P/tests/falso" -I "$C" -o "$T/t" "$P/tests/test_capas_grandes.cpp" "$C/lume_core.cpp" "$C/lume_capas.cpp" -lpthread
cd "$T"; mkdir misc covers; ASAN_OPTIONS=detect_leaks=0 ./t
