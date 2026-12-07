#!/bin/sh
# PS4 e Bartop: jogo dentro de pastas (ps1/Jogo/Jogo/Jogo.cue) aparece na biblioteca. Usa o scanDir de verdade do lume_retro.cpp.
# Arquivos inventados. Uso: test_pastas_roms.sh [outro lume_retro.cpp]
set -e
P=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
sed -n '/^enum { PASTAS_MAX/p;/^static int scanDir(/,/^}/p' "${1:-$P/SDL2/lume_retro.cpp}" > "$T/trecho.h"
grep -q '^static int scanDir(' "$T/trecho.h" || { echo "FALHOU: não achei o scanDir"; exit 1; }
cat > "$T/t.cpp" <<'C'
#include <dirent.h>
#include <stdio.h>
#include <string.h>
#include <strings.h>
#include <sys/stat.h>
enum { SF_CUE = 1, SF_ARCADE = 2, K_TYRQUAKE = 99 };
struct { int flags, core; const char* exts; } SYSTEMS[] = {{SF_CUE, 0, "cue|chd|bin"}};
static const char* extOf(const char* n) { const char* d = strrchr(n, '.'); return d ? d + 1 : ""; }
static bool extIn(const char* e, const char*) { return !strcasecmp(e, "cue") || !strcasecmp(e, "chd") || !strcasecmp(e, "bin"); }
static bool isArcadeBios(const char*) { return false; }
static void rememberLocal(int, const char*) {}
static const char* raiz;
static int addRom(int, const char* path, const char*) { puts(path + strlen(raiz) + 1); return 0; }
#include "trecho.h"
int main(int, char** a) { raiz = a[1]; int n = scanDir(0, raiz, 0, true); printf("total=%d contagem=%d\n", n, scanDir(0, raiz, 0, false)); }
C
g++ -std=gnu++17 -w -I "$T" -o "$T/t" "$T/t.cpp"
R="$T/ps1"; mkdir -p "$R/Jogo/Jogo" "$R/a/b/c/d/e"
: > "$R/Solto.cue"; : > "$R/Jogo/Jogo/Jogo.cue"; : > "$R/Jogo/Jogo/Jogo.bin"; : > "$R/a/b/c/d/e/Fundo.chd"
"$T/t" "$R" | LC_ALL=C sort > "$T/saida"; cat "$T/saida"
printf 'Jogo/Jogo/Jogo.cue\nSolto.cue\na/b/c/d/e/Fundo.chd\ntotal=3 contagem=3\n' | cmp -s - "$T/saida" || { echo "FALHOU: jogo dentro de pastas não aparece"; exit 1; }
# com a regra antiga (só uma pasta) o teste tem que acusar a falta
sed -i 's/PASTAS_MAX = 12/PASTAS_MAX = 1/' "$T/trecho.h"; g++ -std=gnu++17 -w -I "$T" -o "$T/antigo" "$T/t.cpp"
"$T/antigo" "$R" | grep -q "Jogo/Jogo/Jogo.cue" && { echo "FALHOU: o teste não percebe a regra antiga"; exit 1; }
# atalho que aponta para a própria pasta: a busca termina
ln -s . "$R/Jogo/volta"; timeout 20 "$T/t" "$R" > /dev/null || { echo "FALHOU: a busca não terminou com um atalho em círculo"; exit 1; }
echo "ok: jogo em qualquer nível de pasta aparece"
