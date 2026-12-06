// Jogo de 50 Hz em silêncio: a fila de som nunca enche, então só o relógio segura a velocidade. Relógio inventado em
// microssegundos; cada quadro custa 2 ms ao emulador. Com som há 5% de folga, e um atraso grande não vira corrida.
#include <stdio.h>
#include "lume_ritmo.h"
static int quadros(double fps, int silencio, uint64_t travada) {   // quadros em 10 s
    uint64_t prox = 0, t = 0; int n = 0;
    while (t < 10000000) { t += 2000; if (n == 100) t += travada; t += lume_ritmo_espera(&prox, t, 1000000, fps, silencio); n++; }
    return n;
}
int main(void) {
    int mudo = quadros(50, 1, 0), som = quadros(50, 0, 0), travou = quadros(50, 1, 2000000);
    printf("mudo=%d som=%d travou=%d\n", mudo >= 499 && mudo <= 501, som >= 523 && som <= 527, travou >= 398 && travou <= 406);
    return 0;
}
