// O Bartop é desligado no botão com um jogo de PS1 aberto. Na volta o PS1 tem que continuar no modo rápido
// (recompilador): a proteção do PS4 o deixava no modo lento para sempre. Usa o trecho de verdade do lume_retro.cpp.
#include <stdio.h>
#include <stdint.h>
#include <string.h>
#include <sys/mman.h>
#define LUME_VERSION_STR "0.0.0-teste"
#include "jit-trecho.h"
int main() {
    FILE* f = fopen(JIT_SESSION, "wb"); if (!f) return 1;   // desligado no meio do jogo
    fputs("1\n", f); fclose(f);
    printf("rapido=%d\n", jitAvailable());
    return 0;
}
