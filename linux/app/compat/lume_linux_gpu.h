// Lume no Linux: a placa de vídeo amplia a imagem de TODOS os emuladores. Antes o processador ampliava cada quadro
// para 1920x1080 (3 threads) e depois encolhia para a resolução da TV: uns 11 ms por quadro no Pentium G2030.
// Aqui o quadro pequeno vai para a placa e ela faz o resto, com as mesmas opções do menu de pausa:
//   suave 0 = pixels nítidos, 1 = suave, 2 = "nítida suave" (amplia por número inteiro e suaviza só a sobra);
//   Tamanho que não é múltiplo do jogo: a 0 vira 2, senão uns pixels ficam mais largos que os outros e a tela treme.
//   linhas 0 = sem, 1 = 75%, 2 = 50% (TV antiga).
// Usa o renderizador que o próprio SDL já mantém para a janela. Qualquer falha devolve 0 e o Lume volta ao processador.
#pragma once
#include <SDL2/SDL.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

typedef struct {
    SDL_Renderer* r;
    SDL_Texture *jogo, *pre, *linhas, *camada[3];   // camadas: 0 aviso, 1 contador, 2 painel do Spotify
    int jw, jh, pw, ph, lh, lch, lscan, cw[3], ch[3];
} LumeGpu;

static inline SDL_Texture* lume_gpu_tex(SDL_Renderer* r, SDL_Texture** t, int* tw, int* th, int w, int h, int uso) {
    if (*t && *tw == w && *th == h) return *t;
    if (*t) SDL_DestroyTexture(*t);
    *t = SDL_CreateTexture(r, SDL_PIXELFORMAT_ARGB8888, uso, w, h); *tw = w; *th = h;
    return *t;
}

// Limpa a tela e desenha o quadro (cw x ch, ARGB) no retângulo d. 1 = desenhou.
static inline int lume_gpu_jogo(LumeGpu* g, SDL_Renderer* r, const uint32_t* px, int cw, int ch, SDL_Rect d, int suave, int scan) {
    if (g->r != r) { memset(g, 0, sizeof *g); g->r = r; }   // renderizador novo: as texturas antigas foram embora com o outro
    if (!lume_gpu_tex(r, &g->jogo, &g->jw, &g->jh, cw, ch, SDL_TEXTUREACCESS_STREAMING)) return 0;
    if (SDL_UpdateTexture(g->jogo, NULL, px, cw * 4) != 0) return 0;
    SDL_SetTextureBlendMode(g->jogo, SDL_BLENDMODE_NONE);
    SDL_Texture* fonte = g->jogo;
    int kx = (d.w + cw - 1) / cw, ky = (d.h + ch - 1) / ch;   // para cima: a sobra é encolhida, não borrada
    if (suave == 0 && (d.w % cw || d.h % ch)) suave = 2;
    SDL_SetTextureScaleMode(g->jogo, suave == 1 || (suave == 2 && kx * ky == 1) ? SDL_ScaleModeLinear : SDL_ScaleModeNearest);
    if (suave == 2 && kx * ky > 1) {
        if (!lume_gpu_tex(r, &g->pre, &g->pw, &g->ph, cw * kx, ch * ky, SDL_TEXTUREACCESS_TARGET)) return 0;
        if (SDL_SetRenderTarget(r, g->pre) != 0) return 0;
        int ok = SDL_RenderCopy(r, g->jogo, NULL, NULL) == 0;
        if (SDL_SetRenderTarget(r, NULL) != 0 || !ok) return 0;
        SDL_SetTextureBlendMode(g->pre, SDL_BLENDMODE_NONE); SDL_SetTextureScaleMode(g->pre, SDL_ScaleModeLinear);
        fonte = g->pre;
    }
    SDL_SetRenderDrawColor(r, 0, 0, 0, 255);
    if (SDL_RenderClear(r) != 0 || SDL_RenderCopy(r, fonte, NULL, &d) != 0) return 0;
    if (scan) {
        if (!g->linhas || g->lh != d.h || g->lch != ch || g->lscan != scan) {
            int um = 1; uint32_t* l = (uint32_t*)malloc((size_t)d.h * 4); if (!l) return 0;
            for (int y = 0; y < d.h; y++) l[y] = (((long long)y * ch * 256 / d.h) & 255) >= 160 ? (scan == 1 ? 0x40000000u : 0x80000000u) : 0;
            int ok = lume_gpu_tex(r, &g->linhas, &um, &g->lh, 1, d.h, SDL_TEXTUREACCESS_STATIC) && SDL_UpdateTexture(g->linhas, NULL, l, 4) == 0;
            free(l); if (!ok) return 0;
            g->lch = ch; g->lscan = scan;
            SDL_SetTextureBlendMode(g->linhas, SDL_BLENDMODE_BLEND); SDL_SetTextureScaleMode(g->linhas, SDL_ScaleModeNearest);
        }
        if (SDL_RenderCopy(r, g->linhas, NULL, &d) != 0) return 0;
    }
    return 1;
}

// Aviso e contador: a interface do Lume só sabe desenhar por cima de algo. Desenhado sobre preto e sobre branco, a
// diferença dá a transparência de cada ponto. Resultado em preto[].
static inline void lume_gpu_transparencia(uint32_t* preto, const uint32_t* branco, int n) {
    for (int i = 0; i < n; i++) {
        uint32_t p = preto[i]; int a = 255 - ((int)((branco[i] >> 8) & 255) - (int)((p >> 8) & 255));
        if (a <= 0) { preto[i] = 0; continue; }
        if (a > 255) a = 255;
        uint32_t c = (uint32_t)a << 24;
        for (int s = 0; s <= 16; s += 8) { int v = (int)((p >> s) & 255) * 255 / a; c |= (uint32_t)(v > 255 ? 255 : v) << s; }
        preto[i] = c;
    }
}
// Camada i (0 = aviso, 1 = contador). px NULL = a mesma imagem de antes.
static inline int lume_gpu_camada(LumeGpu* g, int i, const uint32_t* px, int w, int h, SDL_Rect d) {
    if (px) {
        if (!lume_gpu_tex(g->r, &g->camada[i], &g->cw[i], &g->ch[i], w, h, SDL_TEXTUREACCESS_STATIC) || SDL_UpdateTexture(g->camada[i], NULL, px, w * 4) != 0) return 0;
        SDL_SetTextureBlendMode(g->camada[i], SDL_BLENDMODE_BLEND); SDL_SetTextureScaleMode(g->camada[i], SDL_ScaleModeLinear);
    }
    return g->camada[i] && SDL_RenderCopy(g->r, g->camada[i], NULL, &d) == 0;
}

// lume-botao foto durante o jogo: a imagem pronta na placa, do jeito que vai para a TV.
static inline void lume_gpu_foto(SDL_Renderer* r) {
    static Uint32 ultima = 0; Uint32 t = SDL_GetTicks();
    if (t - ultima < 250) return;
    ultima = t;
    if (access("/tmp/lume-foto", F_OK) != 0) return;
    unlink("/tmp/lume-foto");
    int w = 0, h = 0; SDL_GetRendererOutputSize(r, &w, &h);
    SDL_Surface* s = SDL_CreateRGBSurfaceWithFormat(0, w, h, 32, SDL_PIXELFORMAT_ARGB8888);
    if (s && SDL_RenderReadPixels(r, NULL, SDL_PIXELFORMAT_ARGB8888, s->pixels, s->pitch) == 0 && SDL_SaveBMP(s, "/tmp/lume-tela.tmp") == 0) rename("/tmp/lume-tela.tmp", "/tmp/lume-tela.bmp");
    SDL_FreeSurface(s);
}
