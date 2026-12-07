// Direcionais analógicos (-32768..32767 do SDL) no formato do PS4 (0..255, centro 128).
// O controle de PS3 no cabo só manda a posição depois do primeiro botão apertado; até lá o sistema informa 0 em todos os
// eixos, que é "cima + esquerda" no fim do curso nos dois direcionais: o foco da Loja subia sozinho e não descia mais.
// Os quatro eixos no extremo exato ao mesmo tempo não acontecem na mão: valem como controle parado.
#pragma once
#include <stdint.h>
static inline void lume_direcionais(const int16_t e[4], uint8_t s[4]) {   // LX, LY, RX, RY
    bool parado = true;
    for (int i = 0; i < 4; i++) if (e[i] != -32768) parado = false;
    for (int i = 0; i < 4; i++) s[i] = parado ? 128 : (uint8_t)((e[i] + 32768) >> 8);
}
