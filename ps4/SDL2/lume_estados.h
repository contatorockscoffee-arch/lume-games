// 2.4.8: vários espaços de "Salvar estado" por jogo (menu do jogo > Salvar estado / Carregar estado).
//
// Espaço 1 é o arquivo de sempre (<jogo>.state), então o estado salvo antes desta versão continua lá.
// Espaços 2..LUME_STATE_SLOTS seguem o nome do RetroArch: <jogo>.state2, <jogo>.state3...
// O menu mostra a data e a hora de cada espaço (ou "Vazio") e a prévia.
//
// Funções puras em C (sem SDL/PS4) para o teste rodar no PC: ps4/tests/test_estados.c.
#ifndef LUME_ESTADOS_H
#define LUME_ESTADOS_H
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#define LUME_STATE_SLOTS 9

// base = "<pasta>/<jogo>" (sem extensão). slot 1..LUME_STATE_SLOTS; fora disso vira 1.
static inline void lume_state_path(char* out, int n, const char* base, int slot) {
    if (slot < 1 || slot > LUME_STATE_SLOTS) slot = 1;
    if (slot == 1) snprintf(out, n, "%s.state", base);
    else snprintf(out, n, "%s.state%d", base, slot);
}
// Data e hora do espaço (hora local) ou "Vazio".
static inline void lume_state_quando(char* out, int n, int existe, int dia, int mes, int ano, int hora, int min) {
    if (!existe) snprintf(out, n, "Vazio");
    else snprintf(out, n, "%02d/%02d/%04d %02d:%02d", dia, mes, ano, hora, min);
}

// Prévia do espaço: imagem pequena gravada junto com o estado, em outra pasta. O cabeçalho guarda o tamanho e a data do
// estado; se não baterem, a prévia é de outro estado e não aparece.
typedef struct { char marca[4]; int32_t w, h, zero; int64_t tam, data; } LumePrevia;      // depois: w*h pontos ARGB
#define LUME_PREVIA_W 400
static inline void lume_previa_path(char* out, int n, const char* pasta, const char* console, const char* base, int slot) {
    const char* b = strrchr(base, '/'); snprintf(out, n, "%s/%s/%s.%d", pasta, console, b ? b + 1 : base, slot);
}
static inline void lume_previa_cab(LumePrevia* h, float aspecto, int64_t tam, int64_t data) {
    memset(h, 0, sizeof *h); memcpy(h->marca, "LPV1", 4); if (!(aspecto > .4f && aspecto < 3.f)) aspecto = 4.f / 3;
    h->w = LUME_PREVIA_W; h->h = (int)(LUME_PREVIA_W / aspecto + .5f); if (h->h > LUME_PREVIA_W) { h->h = LUME_PREVIA_W; h->w = (int)(LUME_PREVIA_W * aspecto + .5f); }
    h->tam = tam; h->data = data;
}
static inline int lume_previa_vale(const uint8_t* arq, size_t n, int64_t tam, int64_t data, LumePrevia* h) {
    if (!arq || n < sizeof *h) return 0;
    memcpy(h, arq, sizeof *h);
    return !memcmp(h->marca, "LPV1", 4) && h->w > 0 && h->h > 0 && h->w <= LUME_PREVIA_W && h->h <= LUME_PREVIA_W && n == sizeof *h + (size_t)h->w * h->h * 4 && h->tam == tam && h->data == data;
}
// Média da área (encolhe) ou o ponto mais próximo (estica).
static inline void lume_previa_reduz(const uint32_t* s, int sw, int sh, uint32_t* d, int dw, int dh) {
    for (int y = 0; y < dh; y++) for (int x = 0; x < dw; x++) {
        int x0 = (int)((int64_t)x * sw / dw), x1 = (int)((int64_t)(x + 1) * sw / dw), y0 = (int)((int64_t)y * sh / dh), y1 = (int)((int64_t)(y + 1) * sh / dh); if (x1 <= x0) x1 = x0 + 1; if (y1 <= y0) y1 = y0 + 1;
        uint32_t r = 0, g = 0, b = 0, q = (uint32_t)((x1 - x0) * (y1 - y0));
        for (int j = y0; j < y1; j++) for (int i = x0; i < x1; i++) { uint32_t v = s[(size_t)j * sw + i]; r += (v >> 16) & 255; g += (v >> 8) & 255; b += v & 255; }
        d[(size_t)y * dw + x] = 0xFF000000u | ((r / q) << 16) | ((g / q) << 8) | (b / q);
    }
}
#endif
