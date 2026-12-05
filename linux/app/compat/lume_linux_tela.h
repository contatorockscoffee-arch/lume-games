// Lume no Linux: a tela. O Lume desenha sempre em 1920x1080 (como no PS4); aqui essa imagem é ajustada
// à tela de verdade, qualquer que seja a resolução e o formato (800x600 4:3 no projetor, 1360x768 ou
// 1080p 16:9 na TV), sem esticar: sobra faixa preta em cima e embaixo numa tela 4:3.
//
// LUME_JANELA=LxA (ex.: 800x600) abre numa janela desse tamanho, para testar sem a tela cheia.
#pragma once
#include <SDL2/SDL.h>
#include <stdio.h>
#include <stdlib.h>

static inline SDL_Window* lume_linux_create_window(int w, int h) {
    const char* j = getenv("LUME_JANELA");
    int jw = 0, jh = 0;
    SDL_Window* win;
    if (j && sscanf(j, "%dx%d", &jw, &jh) == 2 && jw > 0 && jh > 0)
        win = SDL_CreateWindow("Lume", SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED, jw, jh, 0);
    else
        win = SDL_CreateWindow("Lume", SDL_WINDOWPOS_UNDEFINED, SDL_WINDOWPOS_UNDEFINED, w, h, SDL_WINDOW_FULLSCREEN_DESKTOP);
    SDL_ShowCursor(SDL_DISABLE);
    if (win) { int ww, wh; SDL_GetWindowSize(win, &ww, &wh); printf("[linux] tela %dx%d (o Lume desenha em %dx%d)\n", ww, wh, w, h); }
    return win;
}

// Área da imagem dentro da tela, mantendo a proporção.
static inline SDL_Rect lume_linux_fit(int sw, int sh, int dw, int dh) {
    SDL_Rect r;
    if ((long)dw * sh <= (long)dh * sw) { r.w = dw; r.h = (int)((long)dw * sh / sw); }
    else { r.h = dh; r.w = (int)((long)dh * sw / sh); }
    r.x = (dw - r.w) / 2; r.y = (dh - r.h) / 2;
    return r;
}

// Copia src (1920x1080) para a tela dst já ajustada. Mesmo tamanho: cópia direta.
static inline void lume_linux_blit(SDL_Surface* src, SDL_Surface* dst) {
    if (src->w == dst->w && src->h == dst->h) { SDL_BlitSurface(src, NULL, dst, NULL); return; }
    SDL_Rect r = lume_linux_fit(src->w, src->h, dst->w, dst->h);
    static int lastW = -1, lastH = -1;
    if (dst->w != lastW || dst->h != lastH) { SDL_FillRect(dst, NULL, 0); lastW = dst->w; lastH = dst->h; }   // faixas pretas
    // Filtro linear (texto mais legível que o "vizinho mais próximo") quando os formatos batem
    if (src->format->format != dst->format->format || SDL_SoftStretchLinear(src, NULL, dst, &r) != 0)
        SDL_BlitScaled(src, NULL, dst, &r);
}

#include "lume_linux_monitor.h"   // troca de monitor com o Lume aberto
