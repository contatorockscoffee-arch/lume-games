#!/bin/sh
# Sons do menu: compila e roda o teste-som.cpp com ASan+UBSan e com TSan. Uso: teste-som.sh PASTA_TEMPORARIA
set -e
R=$(cd "$(dirname "$0")/../../.." && pwd); T=$1; mkdir -p "$T"
# o áudio do jogo, do arquivo de verdade (o "volatile" que manda a thread parar vira atômico só para o TSan não reclamar dele)
sed -n '/^\/\/ -* áudio (anel/,/^\/\/ -* controle$/p' "$R/ps4/SDL2/lume_retro.cpp" | sed 's/static volatile int audioRun/static std::atomic<int> audioRun/' > "$T/audio-trecho.h"
SEM_SORTEIO=; setarch -R true 2>/dev/null && SEM_SORTEIO="setarch -R"   # o TSan falha em alguns kernels com endereços sorteados
for s in address,undefined thread; do
    c++ -O1 -g -fsanitize=$s -fno-sanitize-recover=undefined -std=gnu++17 -fno-exceptions -w -I "$R/linux/tests/som" -I "$R/linux/app/compat" -I "$R/ps4/SDL2" -I "$T" \
        -o "$T/teste" "$R/linux/tests/som/teste-som.cpp" "$R/ps4/SDL2/lume_som_menu.cpp" -lpthread -lm
    echo "== $s"; $SEM_SORTEIO "$T/teste" "$R/ps4/assets/audio" "$T"
done
