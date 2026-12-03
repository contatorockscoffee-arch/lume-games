// 2.4.8: vários espaços de "Salvar estado" por jogo (menu do jogo > Salvar estado / Carregar estado).
//
// Espaço 1 é o arquivo de sempre (<jogo>.state), então o estado salvo antes desta versão continua lá.
// Espaços 2..LUME_STATE_SLOTS seguem o nome do RetroArch: <jogo>.state2, <jogo>.state3...
// O menu mostra a data e a hora de cada espaço (ou "vazio").
//
// Funções puras em C (sem SDL/PS4) para o teste rodar no PC: ps4/tests/test_estados.c.
#ifndef LUME_ESTADOS_H
#define LUME_ESTADOS_H
#include <stdio.h>

#define LUME_STATE_SLOTS 9

// base = "<pasta>/<jogo>" (sem extensão). slot 1..LUME_STATE_SLOTS; fora disso vira 1.
static inline void lume_state_path(char* out, int n, const char* base, int slot) {
    if (slot < 1 || slot > LUME_STATE_SLOTS) slot = 1;
    if (slot == 1) snprintf(out, n, "%s.state", base);
    else snprintf(out, n, "%s.state%d", base, slot);
}
// Linha do menu. existe = 0 -> "vazio". Data/hora já em hora local.
static inline void lume_state_label(char* out, int n, int slot, int existe, int dia, int mes, int ano, int hora, int min) {
    if (!existe) snprintf(out, n, "Espaço %d:  vazio", slot);
    else snprintf(out, n, "Espaço %d:  %02d/%02d/%04d  %02d:%02d", slot, dia, mes, ano, hora, min);
}
#endif
