// Controle pela rede, para testar o Bartop sem ninguém na frente da TV (usado pelo /usr/bin/lume-botao):
//   botões: enquanto o arquivo /tmp/lume-botao existir, os botões escritos nele ficam apertados no controle 1
//           (ex.: "cruz", "baixo direita", "options");
//   vários jogadores: /tmp/lume-botao-2 a /tmp/lume-botao-8. Enquanto o arquivo existir, há um controle simulado
//           naquele lugar (vazio = nada apertado);
//   foto:   criar /tmp/lume-foto faz o Lume gravar a imagem da tela em /tmp/lume-tela.bmp (e apagar o pedido).
// Só /tmp (memória): nada disso fica gravado no disco.
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

#ifndef ORBIS_PAD_BUTTON_CROSS
#include "orbis/orbis_compat.h"
#endif

// "cruz baixo" -> máscara dos botões. Palavra desconhecida é ignorada.
static inline uint32_t lume_linux_botoes_txt(const char* t) {
    static const struct { const char* nome; uint32_t m; } B[] = {
        {"cruz", ORBIS_PAD_BUTTON_CROSS}, {"bola", ORBIS_PAD_BUTTON_CIRCLE}, {"quadrado", ORBIS_PAD_BUTTON_SQUARE},
        {"triangulo", ORBIS_PAD_BUTTON_TRIANGLE}, {"l1", ORBIS_PAD_BUTTON_L1}, {"r1", ORBIS_PAD_BUTTON_R1},
        {"l2", ORBIS_PAD_BUTTON_L2}, {"r2", ORBIS_PAD_BUTTON_R2}, {"l3", ORBIS_PAD_BUTTON_L3}, {"r3", ORBIS_PAD_BUTTON_R3},
        {"options", ORBIS_PAD_BUTTON_OPTIONS}, {"touchpad", ORBIS_PAD_BUTTON_TOUCH_PAD},
        {"cima", ORBIS_PAD_BUTTON_UP}, {"baixo", ORBIS_PAD_BUTTON_DOWN}, {"esquerda", ORBIS_PAD_BUTTON_LEFT}, {"direita", ORBIS_PAD_BUTTON_RIGHT}};
    uint32_t m = 0;
    if (!t) return 0;
    while (*t) {
        while (*t == ' ' || *t == '\n' || *t == '\t' || *t == ',') t++;
        const char* p = t; while (*t && *t != ' ' && *t != '\n' && *t != '\t' && *t != ',') t++;
        size_t n = (size_t)(t - p);
        for (unsigned i = 0; n && i < sizeof B / sizeof B[0]; i++) if (strlen(B[i].nome) == n && !memcmp(B[i].nome, p, n)) m |= B[i].m;
    }
    return m;
}

#ifndef LUME_BOTAO_ARQ
#define LUME_BOTAO_ARQ "/tmp/lume-botao"
#endif
static inline const char* lume_linux_botao_arq(int jogador, char* b, size_t n) {
    if (jogador <= 1) snprintf(b, n, "%s", LUME_BOTAO_ARQ); else snprintf(b, n, "%s-%d", LUME_BOTAO_ARQ, jogador);
    return b;
}
static inline int lume_linux_controle_simulado(int jogador) { char a[64]; return jogador > 1 && access(lume_linux_botao_arq(jogador, a, sizeof a), F_OK) == 0; }
static inline uint32_t lume_linux_botoes_remotos(int jogador) {
    char a[64]; FILE* f = fopen(lume_linux_botao_arq(jogador, a, sizeof a), "r");
    if (!f) return 0;
    char t[128]; size_t n = fread(t, 1, sizeof t - 1, f); fclose(f); t[n] = 0;
    return lume_linux_botoes_txt(t);
}
