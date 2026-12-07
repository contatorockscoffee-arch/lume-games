// Frameskip: jogo em silêncio não é jogo atrasado (um N64 mudo a 60 quadros/s aparecia a 15 na TV).
#include <stdio.h>
#include "lume_pulo.h"
static int mostrados(int temSom, unsigned fila, int mandaSom) {   // quantos de 60 quadros vão para a TV
    int seguidos = 0, semSom = 0, n = 0;
    for (int i = 0; i < 60; i++) {
        if (lume_pular_quadro(temSom, fila, semSom, seguidos)) seguidos++; else { seguidos = 0; n++; }
        if (mandaSom) semSom = 0; else semSom++;
    }
    return n;
}
int main(void) {
    printf("liso=%d atrasado=%d mudo=%d semplaca=%d\n", mostrados(1, 2400, 1), mostrados(1, 100, 1), mostrados(1, 0, 0) >= 50, mostrados(0, 0, 0));
    return 0;
}
