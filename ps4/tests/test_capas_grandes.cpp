// Ver test_capas_grandes.sh. As imagens inventadas são listras finas: ampliar o pôster de 120x160 borra, a capa grande não.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <stdint.h>
#include <string>
#include <vector>
#include <SDL2/SDL.h>
#include "lume_core.h"
#include "lume_capas.h"
#include "lume_nome_jogo.h"   // 2.6.3: capasKeys lê o código do nome do arquivo
#include "lume_capas_rede.h"
#define COVER_DIR "./covers"
#define ASSETS "./"
void* lume_alloc(size_t n) { return calloc(1, n ? n : 1); }
void lume_free(void* p) { free(p); }
static volatile int coverPaused = 0;
static char* readFile(const char* p, int* n) { FILE* f = fopen(p, "rb"); if (!f) return nullptr; fseek(f, 0, SEEK_END); *n = (int)ftell(f); rewind(f); char* d = (char*)malloc(*n + 1); *n = (int)fread(d, 1, *n, f); fclose(f); return d; }
// "imagem" do teste: largura, altura e os pontos
static int abertas = 0;
static uint8_t* lume_png_decode(const uint8_t* d, int n, int* w, int* h) { int c[2]; if (n < 8) return nullptr; memcpy(c, d, 8); if (c[0] > 4096 || c[1] > 4096 || n != 8 + c[0] * c[1] * 4) return nullptr; *w = c[0]; *h = c[1]; abertas++; return (uint8_t*)memcpy(malloc(n - 8), d + 8, n - 8); }
static void lume_png_free(void* p) { free(p); }
static uint64_t chave = 0; static bool propria = false; static const char* arquivo = "a.img";
static int capasKeys(int, uint64_t o[3]) { o[0] = chave; o[1] = o[2] = 0; return 1; }
static bool capaEscolhida(int) { return propria; }
#include "recorte.h"
static std::string imagem(int cor, int w, int h) {
    std::string s((size_t)w * h * 4 + 8, 0); int c[2] = {w, h}; memcpy(&s[0], c, 8);
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int l = (x * 360 / w) % 3 == 1 ? 150 : 0; char* p = &s[8 + ((size_t)y * w + x) * 4]; for (int k = 0; k < 3; k++) p[k] = (char)(k == cor ? 100 + l : 40); p[3] = (char)255; }
    return s;
}
static void grava(const char* p, const std::string& s) { FILE* f = fopen(p, "wb"); fwrite(s.data(), 1, s.size(), f); fclose(f); }
static void u32(std::string& s, uint32_t v) { for (int i = 0; i < 4; i++) s += (char)(v >> (8 * i)); }
static void pacote(const std::string& im) { std::string p = "LCP1"; u32(p, 1); u32(p, 0); u32(p, 0); u32(p, (uint32_t)chave); u32(p, (uint32_t)(chave >> 32)); u32(p, 32); u32(p, (uint32_t)im.size()); grava("misc/capas-grandes.pak", p + im); free(capasGrandes.tab); capasGrandes.tab = nullptr; capasGrandes.n = 0; loadCapasPacote(capasGrandes); }
// Uma capa de 360x480 pela mesma conta da thread. Devolve o contraste entre as listras (0 = borrado) e a cor.
static double faz(int corPoster, int* cor) {
    ArteJob j; memset(&j, 0, sizeof j); j.w = 360; j.h = 480; snprintf(j.key, sizeof j.key, "%s", arquivo); std::string g = imagem(corPoster, 360, 480); std::vector<uint32_t> px(360 * 480), po(120 * 160);
    for (int i = 0; i < 360 * 480; i++) { const uint8_t* p = (const uint8_t*)&g[8 + i * 4]; px[i] = 0xFF000000u | p[0] << 16 | p[1] << 8 | p[2]; }
    lume_art_make(px.data(), 360, 480, po.data(), 120, 160); j.poster = po.data();
#ifndef ANTIGO
    uint64_t k[3]; capasKeys(0, k); if (capaEscolhida(0)) k[0] = k[1] = 0; memcpy(j.bk, k, sizeof k);
#endif
    origAbre(j); std::vector<uint32_t> o(360 * 480); lume_art_make(origPx ? origPx : j.poster, origPx ? origW : 120, origPx ? origH : 160, o.data(), 360, 480);
    long long s[3] = {0, 0, 0}; double d = 0; for (int y = 100; y < 380; y++) for (int x = 60; x < 300; x++) { uint32_t a = o[y * 360 + x], b = o[y * 360 + x + 1]; for (int c = 0; c < 3; c++) { int sh = 16 - 8 * c; s[c] += (a >> sh) & 255; d += abs((int)((a >> sh) & 255) - (int)((b >> sh) & 255)); } }
    *cor = s[0] > s[1] && s[0] > s[2] ? 0 : s[1] > s[2] ? 1 : 2; return d / (280 * 240);
}
static int falhas = 0; static void ve(const char* t, bool ok) { printf("%s: %s\n", ok ? "ok" : "FALHOU", t); falhas += !ok; }
int main() {
    lume_init(1920, 1080); chave = lume_capas_hash("ps4/CUSA90001"); int c; double borrado = faz(0, &c);
    pacote(imagem(0, 360, 480)); double n = faz(0, &c); printf("contraste: pôster ampliado %.1f, capa grande %.1f\n", borrado, n);
    ve("a capa do pacote sai nítida na estante", c == 0 && n > 60 && borrado < n / 2);
    n = faz(1, &c); ve("outra imagem no pacote grande não troca a capa da tela", c == 1 && n < 60);
    grava("covers/a.img", imagem(2, 720, 960)); n = faz(2, &c); ve("sem a mesma imagem no pacote, vale a guardada no aparelho", c == 2 && abertas > 0);
    propria = true; abertas = 0; faz(0, &c); ve("com capa escolhida pela pessoa, a do pacote não é aberta", abertas == 1);
    propria = false; pacote(std::string(40, 'x')); n = faz(0, &c); ve("imagem estragada no pacote: fica a do pôster", c == 0 && n < 60);
    return falhas ? 1 : 0;
}
