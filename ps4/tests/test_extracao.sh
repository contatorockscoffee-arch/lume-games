#!/bin/sh
# 2.6.8: extração de .7z/.zip no PS4 (lume_extracao.h + main.cpp). Dados inventados.
# - duas extrações nunca rodam juntas e a fila vê "ocupada" enquanto uma roda;
# - as linhas de download (PKG e ROM) não pegam item novo enquanto há extração;
# - as duas extrações (ROM e compactado de PKG) passam pela trava.
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > "$T/t.cpp" <<'EOF'
#include "lume_extracao.h"
#include <thread>
#include <atomic>
#include <chrono>
#include <cstdio>
static LumeExtracao ex;
static std::atomic<int> juntas{0}, maximo{0};
static void extrai() {
    lume_extracao_entra(&ex);
    int j = ++juntas; if (j > maximo) maximo = j;
    std::this_thread::sleep_for(std::chrono::milliseconds(30));
    --juntas;
    lume_extracao_sai(&ex);
}
int main() {
    int f = 0;
    if (lume_extracao_ocupada(&ex)) { printf("FALHA livre no começo\n"); f++; }
    lume_extracao_entra(&ex);
    if (!lume_extracao_ocupada(&ex)) { printf("FALHA não ficou ocupada\n"); f++; }
    lume_extracao_sai(&ex);
    if (lume_extracao_ocupada(&ex)) { printf("FALHA não liberou\n"); f++; }
    std::thread a(extrai), b(extrai), c(extrai); a.join(); b.join(); c.join();
    if (maximo != 1) { printf("FALHA %d extrações juntas\n", (int)maximo); f++; }
    printf(f ? "%d falhas\n" : "ok: extração uma por vez\n", f); return f != 0;
}
EOF
g++ -std=gnu++17 -pthread -I"$P/SDL2" -o "$T/t" "$T/t.cpp"
"$T/t"
M="$P/SDL2/main.cpp"
n=$(grep -c 'if (lume_extracao_ocupada(&extracao)) { SDL_UnlockMutex(dlMtx); SDL_Delay(400); continue; }' "$M")
[ "$n" = 2 ] || { echo "FALHA: as linhas de download (PKG e ROM) não esperam a extração ($n de 2)"; exit 1; }
n=$(grep -c 'ExtraiVez vez;' "$M")
[ "$n" = 2 ] || { echo "FALHA: extrações fora da trava ($n de 2)"; exit 1; }
echo "ok: download novo espera a extração"
