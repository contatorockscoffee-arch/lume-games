// A placa de vídeo amplia a imagem de todos os emuladores. Quadro inventado de 2x2 (vermelho, verde / azul, branco) numa
// janela de 64x40, com o renderizador que o SDL cria para a própria janela (como no Bartop). Confere as cores, as faixas
// pretas, os filtros, as linhas de TV antiga e o aviso transparente por cima.
#include "lume_linux_gpu.h"
#include "lume_imagem.h"
static SDL_Renderer* r;
static unsigned px(int x, int y) { uint32_t p = 0; SDL_Rect q = {x, y, 1, 1}; SDL_RenderReadPixels(r, &q, SDL_PIXELFORMAT_ARGB8888, &p, 4); return p & 0xFFFFFF; }
static int perto(unsigned a, unsigned b) { for (int s = 0; s <= 16; s += 8) if (abs((int)(a >> s & 255) - (int)(b >> s & 255)) > 3) return 0; return 1; }
static void ret(int W, int H, int ch, float a, int e) { int x, y, w, h; lume_imagem_rect(W, H, ch, a, e, &x, &y, &w, &h); printf("%d,%d,%dx%d\n", x, y, w, h); }
int main(void) {
    ret(1360, 768, 240, 4 / 3.0f, 0); ret(1360, 768, 240, 4 / 3.0f, 1); ret(1360, 768, 240, 4 / 3.0f, 2); ret(800, 600, 160, 1.5f, 0);
    ret(1360, 768, 480, 4 / 3.0f, 1); ret(1920, 1080, 480, 4 / 3.0f, 1);   // 480 linhas (N64, PS1): em 768 não pode ficar pequena no meio da TV
    ret(800, 600, 224, 4 / 3.0f, 1);   // projetor 800x600: 224 x 2 = 448 linhas deixavam borda larga em volta
    SDL_SetHint(SDL_HINT_FRAMEBUFFER_ACCELERATION, "opengles2");   // X11 de teste: mesmo caminho da tela do Bartop
    if (SDL_Init(SDL_INIT_VIDEO) != 0) { printf("SDL: %s\n", SDL_GetError()); return 1; }
    SDL_Window* win = SDL_CreateWindow("t", 0, 0, 64, 40, 0);
    if (!win || !SDL_GetWindowSurface(win) || !(r = SDL_GetRenderer(win))) { printf("sem renderizador: %s\n", SDL_GetError()); return 1; }
    uint32_t q[4] = {0xFFFF0000, 0xFF00FF00, 0xFF0000FF, 0xFFFFFFFF};
    LumeGpu g; memset(&g, 0, sizeof g);
    SDL_Rect d; lume_imagem_rect(64, 40, 2, 1.0f, 0, &d.x, &d.y, &d.w, &d.h);   // 40x40 no meio
    int ok = lume_gpu_jogo(&g, r, q, 2, 2, d, 0, 0);
    printf("nitida=%d cores=%d faixas=%d\n", ok, perto(px(30, 18), 0xFF0000) && perto(px(33, 18), 0x00FF00) && perto(px(14, 38), 0x0000FF) && perto(px(50, 38), 0xFFFFFF), !px(5, 20) && !px(60, 20));
    ok = lume_gpu_jogo(&g, r, q, 2, 2, d, 1, 0);
    unsigned m = px(32, 2); printf("suave=%d mistura=%d\n", ok, (m >> 16 & 255) > 60 && (m >> 8 & 255) > 60);
    SDL_Rect e = {2, 0, 50, 40};   // 25x20 por ponto: sem borrão no meio do ponto
    ok = lume_gpu_jogo(&g, r, q, 2, 2, e, 2, 0);
    printf("nitida_suave=%d cores=%d\n", ok, perto(px(14, 10), 0xFF0000) && perto(px(40, 10), 0x00FF00) && perto(px(14, 30), 0x0000FF));
    SDL_Rect f = {2, 0, 51, 40};   // 25,5 por ponto: sem suavização também não pode ter pontos de larguras diferentes
    ok = lume_gpu_jogo(&g, r, q, 2, 2, f, 0, 0); m = px(27, 10);
    printf("quebrada=%d cores=%d emenda=%d\n", ok, perto(px(25, 10), 0xFF0000) && perto(px(30, 10), 0x00FF00), (m >> 16 & 255) > 60 && (m >> 8 & 255) > 60);
    ok = lume_gpu_jogo(&g, r, q, 2, 2, d, 0, 2);
    printf("linhas=%d clara=%d escura=%d\n", ok, perto(px(20, 2), 0xFF0000), perto(px(20, 18), 0x7F0000));
    // aviso: caixa preta a 50% com um ponto amarelo cheio e um ponto sem nada
    uint32_t preto[3] = {0xFF000000, 0xFFFFFF00, 0xFF000000}, branco[3] = {0xFF7F7F7F, 0xFFFFFF00, 0xFFFFFFFF};
    lume_gpu_transparencia(preto, branco, 3);
    uint32_t faixa[3 * 4]; for (int i = 0; i < 12; i++) faixa[i] = preto[i / 4];
    lume_gpu_jogo(&g, r, q, 2, 2, d, 0, 0);
    SDL_Rect a = {14, 4, 12, 4};
    ok = lume_gpu_camada(&g, 0, faixa, 12, 1, a);
    printf("aviso=%d meio=%d cheio=%d nada=%d\n", ok, perto(px(15, 5), 0x7F0000), perto(px(20, 5), 0xFFFF00), perto(px(24, 5), 0xFF0000));
    // a tela do menu continua funcionando pelo mesmo renderizador
    printf("menu=%d\n", SDL_UpdateWindowSurface(win) == 0);
    SDL_Quit(); return 0;
}
