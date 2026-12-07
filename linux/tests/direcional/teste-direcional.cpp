// Controle de PS3 ligado no cabo e ainda não tocado: os eixos vêm todos em -32768 e não podem virar "cima + esquerda".
#include <stdio.h>
#include "lume_direcional.h"
int main(void) {
    const int16_t c[][4] = {{-32768, -32768, -32768, -32768}, {0, 0, 0, 0}, {-32768, -32768, 0, 0}, {0, 32767, -32768, 0}};
    for (auto& e : c) { uint8_t s[4]; lume_direcionais(e, s); printf("%d %d %d %d;", s[0], s[1], s[2], s[3]); }
    return 0;
}
