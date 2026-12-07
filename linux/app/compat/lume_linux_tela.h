// Lume no Linux: a tela. O Lume desenha em 1920x1080 (como no PS4) ou, numa tela 4:3, em 1440x1080; aqui essa
// imagem é ajustada à tela de verdade, qualquer que seja a resolução (800x600 no projetor, 1360x768 ou 1080p na TV),
// sem esticar. Em 1440 de largura a letra fica 1/3 maior no projetor e não sobra faixa preta.
//
// LUME_JANELA=LxA (ex.: 800x600) abre numa janela desse tamanho, para testar sem a tela cheia.
#pragma once
#include <SDL2/SDL.h>
#include <stdio.h>
#include <stdlib.h>

#include <string.h>
#include <unistd.h>

// Largura do desenho do Lume numa tela ww x wh (a altura é sempre 1080): 4:3 e 5:4 usam 1440.
static inline int lume_linux_largura(int ww, int wh) { return ww > 0 && wh > 0 && ww * 2 < wh * 3 ? 1440 : 1920; }

// Configurações › Formato do menu: 0 = sem deformar, 1 = estica o menu na tela toda.
// Só o menu estica: o jogo sempre mantém a proporção (a regra do jogo é a opção "Tamanho da imagem").
static int lume_linux_esticar = 0;

// SIGTERM (killall lume: S95lume stop, lume-atualizar-sistema, medição) chega pelo SDL como SDL_QUIT.
// O Lume tem que fechar: se seguir aberto, o S95lume abre um segundo Lume e os dois brigam pela tela.
static inline int lume_linux_pedido_fechar(const SDL_Event* e) { return e && e->type == SDL_QUIT; }
// Fecha o Lume: devolve a tela e termina na hora. Sem _exit, o exit() desmonta o OpenSSL enquanto a sincronização
// ("lume-sync") ainda usa a rede, e o Lume caía com "Segmentation fault" ao fechar.
static inline void lume_linux_sair(void) { SDL_Quit(); fflush(stdout); fflush(stderr); _exit(0); }
// No emulador (que só faz SDL_PumpEvents): vê o pedido sem tirar o evento da fila, para o menu fechar depois.
static inline int lume_linux_fechar_pendente(void) { return SDL_QuitRequested() ? 1 : 0; }

// Valor de "chave=N" no settings.txt do Lume (lume_settings_dump). -1 = não tem.
static inline int lume_linux_setting_txt(const char* txt, const char* chave) {
    if (!txt || !chave) return -1;
    size_t k = strlen(chave);
    for (const char* p = txt; *p; ) {
        if (strncmp(p, chave, k) == 0 && p[k] == '=' && p[k + 1] >= '0' && p[k + 1] <= '9') return atoi(p + k + 1);
        while (*p && *p != '\n') p++;
        if (*p) p++;
    }
    return -1;
}

// "1366x768" -> 1366 e 768. "Automática" (ou qualquer outro texto) -> 0: usa a resolução que o monitor pede.
static inline int lume_linux_res_txt(const char* s, int* w, int* h) {
    *w = *h = 0;
    return s && sscanf(s, "%dx%d", w, h) == 2 && *w > 0 && *h > 0;
}

// res = "LxA" escolhido em Configurações › Resolução da tela (NULL/"Automática" = a do monitor).
// Se o monitor não aceita nada parecido, volta para a do monitor.
static inline SDL_Window* lume_linux_create_window_res(int w, int h, const char* res) {
    const char* j = getenv("LUME_JANELA");
    int jw = 0, jh = 0, rw = 0, rh = 0;
    SDL_Window* win = NULL;
    if (j && sscanf(j, "%dx%d", &jw, &jh) == 2 && jw > 0 && jh > 0)
        win = SDL_CreateWindow("Lume", SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED, jw, jh, 0);
    else if (lume_linux_res_txt(res, &rw, &rh)) {
        SDL_DisplayMode quero = {0, rw, rh, 0, 0}, perto;
        if (SDL_GetClosestDisplayMode(0, &quero, &perto) && perto.w == rw && perto.h == rh) {
            win = SDL_CreateWindow("Lume", SDL_WINDOWPOS_UNDEFINED, SDL_WINDOWPOS_UNDEFINED, rw, rh, SDL_WINDOW_FULLSCREEN);
            if (win) SDL_SetWindowDisplayMode(win, &perto);
        } else printf("[linux] o monitor não aceita %dx%d: usando a resolução dele\n", rw, rh);
    }
    if (!win)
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

// Foto da tela para os testes pela rede (lume-botao foto): /tmp/lume-foto pede, /tmp/lume-tela.bmp recebe.
// Grava a imagem que o Lume desenhou (1920x1080), antes de ajustar à tela. Confere o pedido 4x por segundo.
static inline void lume_linux_foto(SDL_Surface* src) {
    static Uint32 ultima = 0;
    Uint32 t = SDL_GetTicks();
    if (t - ultima < 250) return;
    ultima = t;
    if (access("/tmp/lume-foto", F_OK) != 0) return;
    unlink("/tmp/lume-foto");
    if (SDL_SaveBMP(src, "/tmp/lume-tela.tmp") == 0) rename("/tmp/lume-tela.tmp", "/tmp/lume-tela.bmp");
}

// 1 = "lume-botao foto" pediu a foto. O Lume só desenha quando algo muda: com a tela parada o laço
// principal desenha de novo por causa do pedido (senão a foto nunca sai).
static inline int lume_linux_foto_pedida(void) { return access("/tmp/lume-foto", F_OK) == 0; }

// Copia src (1920x1080) para a tela dst já ajustada. Mesmo tamanho: cópia direta.
static inline void lume_linux_blit(SDL_Surface* src, SDL_Surface* dst) {
    lume_linux_foto(src);
    if (src->w == dst->w && src->h == dst->h) { SDL_BlitSurface(src, NULL, dst, NULL); return; }
    SDL_Rect r = lume_linux_fit(src->w, src->h, dst->w, dst->h);
    static int lastW = -1, lastH = -1;
    if (dst->w != lastW || dst->h != lastH) { SDL_FillRect(dst, NULL, 0); lastW = dst->w; lastH = dst->h; }   // faixas pretas
    // Filtro linear (texto mais legível que o "vizinho mais próximo") quando os formatos batem
    if (src->format->format != dst->format->format || SDL_SoftStretchLinear(src, NULL, dst, &r) != 0)
        SDL_BlitScaled(src, NULL, dst, &r);
}
static inline SDL_Window* lume_linux_create_window(int w, int h) { return lume_linux_create_window_res(w, h, NULL); }

// Menu do Lume: como lume_linux_blit, mas estica na tela toda quando Formato da imagem = Esticar.
static inline void lume_linux_blit_menu(SDL_Surface* src, SDL_Surface* dst) {
    lume_linux_foto(src);
    if (!lume_linux_esticar || (src->w == dst->w && src->h == dst->h)) { lume_linux_blit(src, dst); return; }
    if (src->format->format != dst->format->format || SDL_SoftStretchLinear(src, NULL, dst, NULL) != 0)
        SDL_BlitScaled(src, NULL, dst, NULL);
}

#include "lume_linux_monitor.h"   // troca de monitor com o Lume aberto
