// Jogos que não casam com a TV (PAL, 50 Hz) seguem o ritmo do som: fila cheia = espera. Só que um jogo em silêncio
// nunca enche a fila e rodava sem freio: aí o relógio segura na velocidade do console. Com som o relógio não entra,
// porque o número de quadros por segundo pode mudar sem aviso (Amiga) e só o som diz a velocidade certa.
// Devolve quanto esperar (mesma unidade de freq).
#pragma once
#include <stdint.h>
static inline uint64_t lume_ritmo_espera(uint64_t* prox, uint64_t agora, uint64_t freq, double fps, int silencio) {
    if (!silencio) { *prox = agora; return 0; }
    uint64_t passo = (uint64_t)(freq / fps);
    *prox += passo;
    if (*prox + 4 * passo < agora) *prox = agora;   // atrasou mais de 4 quadros: não tenta recuperar tudo correndo
    return *prox > agora ? *prox - agora : 0;
}
