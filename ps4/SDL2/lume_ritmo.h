// Jogos que não casam com a TV (PAL, 50 Hz) seguem o ritmo do som: fila cheia = espera. Só que um jogo em silêncio
// nunca enche a fila e rodava sem freio. O relógio agora é o teto: em silêncio, a velocidade exata do console; com
// som, 5% de folga para a fila se recompor depois de um atraso. Devolve quanto esperar (mesma unidade de freq).
#pragma once
#include <stdint.h>
static inline uint64_t lume_ritmo_espera(uint64_t* prox, uint64_t agora, uint64_t freq, double fps, int silencio) {
    uint64_t passo = (uint64_t)(freq / (silencio ? fps : fps * 1.05));
    *prox += passo;
    if (*prox + 4 * passo < agora) *prox = agora;   // atrasou mais de 4 quadros: não tenta recuperar tudo correndo
    return *prox > agora ? *prox - agora : 0;
}
