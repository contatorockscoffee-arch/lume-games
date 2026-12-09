#!/bin/sh
# 2.6.4: "Apagar do disco" só apaga dentro da pasta de ROMs (lume_apagar.h). Caminhos inventados.
# 2.6.8: jogo que vem com o Lume (builtin:) sai da biblioteca em vez de dar "fora da pasta de ROMs".
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cat > "$T/t.cpp" <<'C'
#include <stdio.h>
#include "lume_apagar.h"
static int f = 0;
static void v(const char* p, int quer, const char* alvoQuer) {
    char a[400]; int r = lume_rom_alvo_apagar("/data/lume/roms", p, a, sizeof a);
    if (r != quer || (alvoQuer && strcmp(a, alvoQuer))) { printf("FALHA %s -> %d %s\n", p, r, a); f++; }
}
int main() {
    v("/data/lume/roms/snes/Jogo Teste.sfc", LUME_APAGAR_ARQUIVO, "/data/lume/roms/snes/Jogo Teste.sfc");
    v("/data/lume/roms/arcade/Jogo Teste/rom.zip", LUME_APAGAR_PASTA, "/data/lume/roms/arcade/Jogo Teste");
    v("/data/lume/roms/ps1/Jogo Teste/sub/disco.cue", LUME_APAGAR_PASTA, "/data/lume/roms/ps1/Jogo Teste");
    v("/data/lume/roms/snes", LUME_APAGAR_NAO, 0);
    v("/data/lume/roms", LUME_APAGAR_NAO, 0);
    v("/data/lume/roms/", LUME_APAGAR_NAO, 0);
    v("/data/lume/roms/../saves/x.srm", LUME_APAGAR_NAO, 0);
    v("/data/lume/roms/snes/../../saves/x.srm", LUME_APAGAR_NAO, 0);
    v("/data/lume/roms/snes/./x.sfc", LUME_APAGAR_NAO, 0);
    v("/data/lume/roms//x.sfc", LUME_APAGAR_NAO, 0);
    v("/data/lume/romsX/snes/x.sfc", LUME_APAGAR_NAO, 0);
    v("/data/lume/saves/snes/x.srm", LUME_APAGAR_NAO, 0);
    v("/user/app/x.pkg", LUME_APAGAR_NAO, 0);
    // 2.6.8: jogo que vem com o Lume (Cave Story): sai da biblioteca, nada é apagado do disco
    v("builtin:cavestory", LUME_APAGAR_ESCONDER, "cavestory");
    v("builtin:mrboom", LUME_APAGAR_ESCONDER, "mrboom");
    v("builtin:", LUME_APAGAR_NAO, 0);
    v("builtin:../saves", LUME_APAGAR_NAO, 0);
    v("builtin:Cave/x", LUME_APAGAR_NAO, 0);
    if (!lume_lista_tem("mrboom\r\ncavestory\n", "cavestory") || lume_lista_tem("cavestory2\n", "cavestory") || lume_lista_tem("", "cavestory")) { printf("FALHA lista de escondidos\n"); f++; }
    if (!lume_rom_mesmo_nome("Jogo (Disco 1).cue", "Jogo (Disco 1).bin") || lume_rom_mesmo_nome("Jogo (Disco 1).cue", "Jogo (Disco 2).bin") || lume_rom_mesmo_nome("Jogo.cue", "Jogo Teste.bin")) { printf("FALHA mesmo nome\n"); f++; }
    printf(f ? "%d falhas\n" : "ok: apagar só dentro da pasta de ROMs\n", f); return f != 0;
}
C
g++ -std=gnu++17 -O1 -fsanitize=address,undefined -I"$P/SDL2" -o "$T/t" "$T/t.cpp" && "$T/t"
