// Jogo de 50 Hz em silêncio: a fila de som nunca enche, então só o relógio segura a velocidade. Relógio inventado em
// microssegundos; cada quadro custa 2 ms ao emulador. Um atraso grande não vira corrida. Com som quem manda é a fila:
// há programas de Amiga com 531 amostras por quadro (83 quadros/s num console "de 50"), e o relógio os deixava sem som.
#include <stdio.h>
#include "lume_ritmo.h"
static int quadros(double fps, uint64_t travada) {   // quadros em 10 s, em silêncio
    uint64_t prox = 0, t = 0; int n = 0;
    while (t < 10000000) { t += 2000; if (n == 100) t += travada; t += lume_ritmo_espera(&prox, t, 1000000, fps, 1); n++; }
    return n;
}
static int amiga(void) {   // com som: vezes que a fila secou em 10 s (44100 amostras/s, espera com a fila acima de 4000)
    uint64_t prox = 0, t = 0, antes = 0; double fila = 2000; int secou = 0;
    while (t < 10000000) {
        t += 2000; fila += 531;
        if (fila > 4000) t += (uint64_t)((fila - 4000) / 0.0441);
        t += lume_ritmo_espera(&prox, t, 1000000, 50, 0);
        fila -= (t - antes) * 0.0441; antes = t;
        if (fila < 0) { fila = 0; secou++; }
    }
    return secou;
}
int main(void) {
    int mudo = quadros(50, 0), travou = quadros(50, 2000000);
    printf("mudo=%d travou=%d amiga=%d\n", mudo >= 499 && mudo <= 501, travou >= 398 && travou <= 406, amiga());
    return 0;
}
