// Motor de desenho do Lume (PS4 e Bartop), pelo processador.
//
// Como funciona: a tela NÃO desenha direto. Cada quadro grava uma lista de comandos (retângulo, imagem, texto...).
// A tela é dividida em ladrilhos de 64x54; cada ladrilho soma os comandos que passam por ele, e só é refeito quando a
// soma muda. Assim as telas continuam simples ("desenhe tudo") e o custo é só o que mudou. Os ladrilhos não dependem
// uns dos outros: se o app der ajudantes (lume_set_parallel), eles são divididos entre as threads.
//
// Regras: nada é criado durante a pintura (as máscaras ficam prontas na gravação); imagem trocada ganha número novo
// (Img.id); só instruções SSE2, que todo processador x86-64 tem (PS4 e Pentium G2030 sem AVX).
#pragma once
#include "lume_core.h"
#include "lume_tema.h"
#include <emmintrin.h>

typedef uint8_t u8; typedef int16_t i16; typedef uint16_t u16; typedef uint32_t u32; typedef uint64_t u64;

// ---------------------------------------------------------------- utilidades
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline int iabs(int a) { return a < 0 ? -a : a; }
static inline int iclamp(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline float fclamp(float v, float a, float b) { return v < a ? a : (v > b ? b : v); }
static inline float fabs_(float v) { return v < 0 ? -v : v; }
static inline float fsqrt(float v) { return __builtin_sqrtf(v); }
static inline int fround(float v) { return (int)(v < 0 ? v - .5f : v + .5f); }
static inline int slen(const char* s) { int n = 0; while (s && s[n]) n++; return n; }
static void mcpy(void* d, const void* s, size_t n) { __builtin_memcpy(d, s, n); }
static void mzero(void* d, size_t n) { __builtin_memset(d, 0, n); }

static inline Col withA(Col c, int a) { c.a = (u8)((c.a * iclamp(a, 0, 255) + 127) / 255); return c; }
static inline Col lerpC(Col a, Col b, float t) {
    t = fclamp(t, 0, 1);
    Col c = {(u8)(a.r + (b.r - a.r) * t + .5f), (u8)(a.g + (b.g - a.g) * t + .5f), (u8)(a.b + (b.b - a.b) * t + .5f), (u8)(a.a + (b.a - a.a) * t + .5f)};
    return c;
}
static inline u32 div255(u32 x) { x += 128; return (x + (x >> 8)) >> 8; }
static inline u32 argb(Col c) { return ((u32)c.a << 24) | ((u32)c.r << 16) | ((u32)c.g << 8) | c.b; }
static inline u32 premul(Col c, int cob = 255) { u32 a = div255((u32)c.a * (u32)cob); return (a << 24) | (div255(c.r * a) << 16) | (div255(c.g * a) << 8) | div255(c.b * a); }

// ---------------------------------------------------------------- imagens (0xAARRGGBB, cor já multiplicada pelo alfa)
struct Img { int w, h; u32* px; u32 id; bool opaca; };
static u32 imgSerie = 0; static u32 serieNova() { return __atomic_add_fetch(&imgSerie, 1, __ATOMIC_RELAXED); }   // a abertura desenha enquanto outra thread carrega
static size_t imgBytes = 0;      // imgBytes: memória das imagens agora (teste e limite)
static Img imgNew(int w, int h) {
    Img i; i.w = w; i.h = h; i.id = serieNova(); i.opaca = false; i.px = (u32*)lume_alloc((size_t)w * h * 4);
    if (i.px) imgBytes += (size_t)w * h * 4; else i.w = i.h = 0;
    return i;
}
static void imgFree(Img& i) { if (i.px) { imgBytes -= (size_t)i.w * i.h * 4; lume_free(i.px); } i = Img{0, 0, 0, 0, false}; }
static void imgOpaca(Img& im) { im.opaca = false; if (!im.px) return; for (int i = 0, n = im.w * im.h; i < n; i++) if ((im.px[i] >> 24) != 255) return; im.opaca = true; }
static Img imgFromRGBA(const u8* p, int w, int h) {
    Img im = imgNew(w, h); if (!im.px) return im;
    for (int i = 0; i < w * h; i++) { Col c = {p[i * 4], p[i * 4 + 1], p[i * 4 + 2], p[i * 4 + 3]}; im.px[i] = premul(c); }
    imgOpaca(im); return im;
}
static Img imgFromARGB(const u32* p, int w, int h) {
    Img im = imgNew(w, h); if (!im.px) return im;
    for (int i = 0; i < w * h; i++) { Col c = {(u8)(p[i] >> 16), (u8)(p[i] >> 8), (u8)p[i], (u8)(p[i] >> 24)}; im.px[i] = premul(c); }
    imgOpaca(im); return im;
}
// Muda o tamanho pela média da área (reduzir) ou por interpolação (ampliar), em duas passadas. cobre = preenche e corta a sobra.
struct Peso { int i0, n; float w[2]; };
// Conta pura, sem estado: a thread de capas do app também usa (lume_art_make).
static void reamostra(const u32* spx, int s_w, int s_h, u32* dpx, int dw, int dh, bool cobre) {
    struct { int w, h; const u32* px; } s = {s_w, s_h, spx}; struct { u32* px; } d = {dpx};
    float sx0 = 0, sy0 = 0, sw = (float)s.w, sh = (float)s.h;
    if (cobre) { float sa = sw / sh, da = (float)dw / dh; if (sa > da) { sw = s.h * da; sx0 = (s.w - sw) * .5f; } else { sh = s.w / da; sy0 = (s.h - sh) * .5f; } }
    float* tmp = (float*)lume_alloc((size_t)dw * s.h * 4 * sizeof(float));
    if (!tmp) { mzero(d.px, (size_t)dw * dh * 4); return; }
    float ex = sw / dw, ey = sh / dh, rx = ex > 1 ? ex : 1, ry = ey > 1 ? ey : 1;      // raio do filtro (triângulo)
    int ya = imax(0, (int)(sy0 - ry) - 1), yb = imin(s.h, (int)(sy0 + sh + ry) + 2);
    for (int x = 0; x < dw; x++) {
        float c = sx0 + (x + .5f) * ex - .5f; int a = (int)(c - rx) - 1, b = (int)(c + rx) + 1; float soma = 0, ps[64]; int n = 0, i0 = a;
        if (b - a >= 64) b = a + 63;
        for (int i = a; i <= b; i++) { float p = 1 - fabs_(i - c) / rx; if (p < 0) p = 0; ps[n++] = p; soma += p; }
        for (int y = ya; y < yb; y++) {
            float r = 0, g = 0, bl = 0, al = 0; const u32* l = s.px + (size_t)y * s.w;
            for (int k = 0; k < n; k++) { if (ps[k] <= 0) continue; u32 v = l[iclamp(i0 + k, 0, s.w - 1)]; r += ((v >> 16) & 255) * ps[k]; g += ((v >> 8) & 255) * ps[k]; bl += (v & 255) * ps[k]; al += (v >> 24) * ps[k]; }
            float* t = tmp + ((size_t)y * dw + x) * 4; t[0] = r / soma; t[1] = g / soma; t[2] = bl / soma; t[3] = al / soma;
        }
    }
    for (int y = 0; y < dh; y++) {
        float c = sy0 + (y + .5f) * ey - .5f; int a = (int)(c - ry) - 1, b = (int)(c + ry) + 1, n = 0; float soma = 0, ps[64];
        if (b - a >= 64) b = a + 63;
        for (int i = a; i <= b; i++) { float p = 1 - fabs_(i - c) / ry; if (p < 0) p = 0; ps[n++] = p; soma += p; }
        for (int x = 0; x < dw; x++) {
            float v[4] = {0, 0, 0, 0};
            for (int k = 0; k < n; k++) { if (ps[k] <= 0) continue; const float* t = tmp + ((size_t)iclamp(a + k, ya, yb - 1) * dw + x) * 4; for (int q = 0; q < 4; q++) v[q] += t[q] * ps[k]; }
            u32 o[4]; for (int q = 0; q < 4; q++) o[q] = (u32)fclamp(v[q] / soma + .5f, 0, 255);
            d.px[(size_t)y * dw + x] = (o[3] << 24) | (imin(o[0], o[3]) << 16) | (imin(o[1], o[3]) << 8) | imin(o[2], o[3]);
        }
    }
    lume_free(tmp);
}
static Img resample(const Img& s, int dw, int dh, bool cobre = true) {
    Img d = imgNew(dw, dh); if (!d.px) return d; if (!s.px) { mzero(d.px, (size_t)dw * dh * 4); return d; }
    reamostra(s.px, s.w, s.h, d.px, dw, dh, cobre); d.opaca = s.opaca; if (!s.opaca) imgOpaca(d); return d;
}

// ---------------------------------------------------------------- tela e comandos
static u32* FB = 0; static int SW = 1920, SH = 1080;
enum { OP_FUNDO, OP_RECT, OP_REDONDO, OP_BORDA, OP_LUZ, OP_IMG, OP_IMGE, OP_REFLEXO, OP_TEXTO, OP_MASCARA, OP_TRACO, OP_VEU, OP_FOTO, OP_REFLEXO_BORDA };
struct Cmd {
    const void* p; const void* p2; u64 h;
    float f[5];
    u32 cor, id; int a0, a1;              // a0/a1: o que cada comando precisa (raio, espessura, letra...)
    i16 x, y, w, h_, c0x, c0y, c1x, c1y;  // retângulo do comando e recorte
    u8 op, sombra; bool opaco;
};
enum { MAXCMD = 6000, MAXTXT = 1 << 17, LAD_W = 64, LAD_H = 54, MAXLAD = 40 * 24 };
static Cmd* cmds = 0; static int nCmd = 0; static char* txt = 0; static int nTxt = 0;
static u64 ladAntes[MAXLAD], ladAgora[MAXLAD]; static int ladC = 30, ladL = 20; static bool tudoSujo = true;
static int cx0, cy0, cx1, cy1;
static int gAlfa = 255, gDx = 0, gDy = 0;   // grupo: transparência e deslocamento do que for gravado (entrada de tela e painéis)
static void clipReset() { cx0 = 0; cy0 = 0; cx1 = SW; cy1 = SH; }
struct Corte { int a, b, c, d; };
// Recorte dentro do recorte atual; devolve o anterior para clipVolta.
static Corte clipSet(int x, int y, int w, int h) {
    Corte o = {cx0, cy0, cx1, cy1}; x += gDx; y += gDy;
    cx0 = imax(cx0, x); cy0 = imax(cy0, y); cx1 = imin(cx1, x + w); cy1 = imin(cy1, y + h); return o;
}
static void clipVolta(Corte o) { cx0 = o.a; cy0 = o.b; cx1 = o.c; cy1 = o.d; }

#ifdef LUME_TESTE
// O que os testes medem: cada texto e controle com o retângulo, a camada (janela por cima = camada nova) e o recorte.
struct Marca { int tipo, camada, x, y, w, h, c0x, c0y, c1x, c1y, fonte; char t[160]; };   // tipo 0 texto, 1 botão, 2 linha ou cartão
static Marca marcas[4000]; static int nMarca = 0, camadaT = 0;
static int faltou[64], nFaltou = 0;
static void marca(int tipo, int x, int y, int w, int h, const char* s, int n, int fonte) {
    if (nMarca >= 4000 || gAlfa < 8) return;
    Marca& m = marcas[nMarca++]; m.tipo = tipo; m.camada = camadaT; m.x = x + gDx; m.y = y + gDy; m.w = w; m.h = h; m.fonte = fonte;
    m.c0x = cx0; m.c0y = cy0; m.c1x = cx1; m.c1y = cy1;
    int k = 0; while (s && k < n && k < 159) { m.t[k] = s[k]; k++; } m.t[k] = 0;
}
static void marcaControle(int x, int y, int w, int h, const char* t) { marca(1, x, y, w, h, t, slen(t), -1); }
static void marcaLinha(int x, int y, int w, int h, const char* t) { marca(2, x, y, w, h, t, slen(t), -1); }
#define CAMADA_NOVA() (camadaT++)
#else
static inline void marcaControle(int, int, int, int, const char*) {}
static inline void marcaLinha(int, int, int, int, const char*) {}
#define CAMADA_NOVA() ((void)0)
#endif

static inline u64 mistura(u64 h, u64 v) { h ^= v; h *= 0x9E3779B97F4A7C15ull; return h ^ (h >> 29); }
static Cmd* novo(int op, int x, int y, int w, int h) {
    x += gDx; y += gDy;
    if (nCmd >= MAXCMD || gAlfa <= 0 || w <= 0 || h <= 0 || x >= cx1 || y >= cy1 || x + w <= cx0 || y + h <= cy0 || cx0 >= cx1 || cy0 >= cy1) return 0;
    Cmd& c = cmds[nCmd]; mzero(&c, sizeof c);
    c.op = (u8)op; c.x = (i16)x; c.y = (i16)y; c.w = (i16)w; c.h_ = (i16)h; c.c0x = (i16)imax(x, cx0); c.c0y = (i16)imax(y, cy0); c.c1x = (i16)imin(x + w, cx1); c.c1y = (i16)imin(y + h, cy1);
    return &c;
}
static void fecha(Cmd* c, u64 extra = 0) {
    u64 h = mistura(0x51ED27, c->op | ((u64)c->sombra << 8) | ((u64)c->cor << 16)); h = mistura(h, ((u64)(u16)c->x << 48) | ((u64)(u16)c->y << 32) | ((u64)(u16)c->w << 16) | (u16)c->h_);
    h = mistura(h, ((u64)(u16)c->c0x << 48) | ((u64)(u16)c->c0y << 32) | ((u64)(u16)c->c1x << 16) | (u16)c->c1y);
    h = mistura(h, ((u64)c->id << 32) | (u32)c->a0); h = mistura(h, (u64)(u32)c->a1 ^ (extra << 1));
    u32 f[6] = {0}; mcpy(f, c->f, 20); h = mistura(h, ((u64)f[0] << 32) | f[1]); h = mistura(h, ((u64)f[2] << 32) | f[3]); h = mistura(h, f[4]);
    c->h = h; nCmd++;
}

// ---------------------------------------------------------------- pintura: peças pequenas (linha a linha)
static inline __m128i mul255(__m128i a, __m128i b) { __m128i t = _mm_add_epi16(_mm_mullo_epi16(a, b), _mm_set1_epi16(128)); return _mm_srli_epi16(_mm_add_epi16(t, _mm_srli_epi16(t, 8)), 8); }
static inline u32 sobre(u32 d, u32 s) {     // s pré-multiplicado por cima de d
    u32 ia = 255 - (s >> 24); if (!ia) return s; if (ia == 255) return d;
    return s + ((div255(((d >> 24) & 255) * ia) << 24) | (div255(((d >> 16) & 255) * ia) << 16) | (div255(((d >> 8) & 255) * ia) << 8) | div255((d & 255) * ia));
}
static void linhaCor(u32* d, int n, u32 s) {
    u32 a = s >> 24; if (!a || n <= 0) return; int i = 0;
    if (a == 255) { __m128i v = _mm_set1_epi32((int)s); for (; i + 4 <= n; i += 4) _mm_storeu_si128((__m128i*)(d + i), v); for (; i < n; i++) d[i] = s; return; }
    __m128i z = _mm_setzero_si128(), vs = _mm_set1_epi32((int)s), ia = _mm_set1_epi16((short)(255 - a));
    for (; i + 4 <= n; i += 4) { __m128i v = _mm_loadu_si128((const __m128i*)(d + i)); v = _mm_packus_epi16(mul255(_mm_unpacklo_epi8(v, z), ia), mul255(_mm_unpackhi_epi8(v, z), ia)); _mm_storeu_si128((__m128i*)(d + i), _mm_adds_epu8(v, vs)); }
    for (; i < n; i++) d[i] = sobre(d[i], s);
}
// Cor com cobertura por ponto (letras, cantos, símbolos).
static inline __m128i corCob(__m128i d, __m128i cor, __m128i cob) {     // 2 pontos em 16 bits: cor pré-multiplicada e cobertura repetida nos 4 canais
    __m128i s = mul255(cor, cob), a = _mm_shufflehi_epi16(_mm_shufflelo_epi16(s, 0xFF), 0xFF);
    return _mm_add_epi16(s, mul255(d, _mm_sub_epi16(_mm_set1_epi16(255), a)));
}
static void linhaMascara(u32* d, const u8* m, int n, u32 s) {
    if (!(s >> 24)) return; int i = 0; __m128i z = _mm_setzero_si128(), cor = _mm_unpacklo_epi8(_mm_set1_epi32((int)s), z);
    for (; i + 4 <= n; i += 4) {
        u32 q; mcpy(&q, m + i, 4); if (!q) continue;
        if (q == 0xFFFFFFFFu && (s >> 24) == 255) { _mm_storeu_si128((__m128i*)(d + i), _mm_set1_epi32((int)s)); continue; }
        __m128i c = _mm_cvtsi32_si128((int)q); c = _mm_unpacklo_epi8(c, c); c = _mm_unpacklo_epi16(c, c);
        __m128i v = _mm_loadu_si128((const __m128i*)(d + i));
        _mm_storeu_si128((__m128i*)(d + i), _mm_packus_epi16(corCob(_mm_unpacklo_epi8(v, z), cor, _mm_unpacklo_epi8(c, z)), corCob(_mm_unpackhi_epi8(v, z), cor, _mm_unpackhi_epi8(c, z))));
    }
    for (; i < n; i++) if (m[i]) { u32 k = m[i]; d[i] = sobre(d[i], (div255((s >> 24) * k) << 24) | (div255(((s >> 16) & 255) * k) << 16) | (div255(((s >> 8) & 255) * k) << 8) | div255((s & 255) * k)); }
}
// Imagem 1:1 com transparência geral (alfa) e sombra (mistura com a cor "sombraCapa").
static void linhaImg(u32* d, const u32* s, int n, int alfa, int sombra, u32 corS, bool opaca) {
    if (opaca && alfa == 255 && !sombra) { mcpy(d, s, (size_t)n * 4); return; }
    int i = 0; __m128i z = _mm_setzero_si128(), va = _mm_set1_epi16((short)alfa), vis = _mm_set1_epi16((short)(255 - sombra));
    __m128i cs = mul255(_mm_unpacklo_epi8(_mm_set1_epi32((int)corS), z), _mm_set1_epi16((short)sombra)), c255 = _mm_set1_epi16(255);
    if (opaca && alfa == 255) {       // capa cheia na sombra: não precisa ler o que está embaixo
        __m128i a255 = _mm_set1_epi32((int)0xFF000000u);
        for (; i + 4 <= n; i += 4) { __m128i v = _mm_loadu_si128((const __m128i*)(s + i)); _mm_storeu_si128((__m128i*)(d + i), _mm_or_si128(a255, _mm_packus_epi16(_mm_add_epi16(mul255(_mm_unpacklo_epi8(v, z), vis), cs), _mm_add_epi16(mul255(_mm_unpackhi_epi8(v, z), vis), cs)))); }
    }
    for (; i < n; i += 2) {
        __m128i v = i + 2 <= n ? _mm_loadl_epi64((const __m128i*)(s + i)) : _mm_cvtsi32_si128((int)s[i]), w = i + 2 <= n ? _mm_loadl_epi64((const __m128i*)(d + i)) : _mm_cvtsi32_si128((int)d[i]);
        v = _mm_unpacklo_epi8(v, z);
        if (sombra) { __m128i a = _mm_shufflehi_epi16(_mm_shufflelo_epi16(v, 0xFF), 0xFF); v = _mm_add_epi16(mul255(v, vis), mul255(cs, a)); }
        if (alfa != 255) v = mul255(v, va);
        __m128i a = _mm_shufflehi_epi16(_mm_shufflelo_epi16(v, 0xFF), 0xFF);
        w = _mm_packus_epi16(_mm_add_epi16(v, mul255(_mm_unpacklo_epi8(w, z), _mm_sub_epi16(c255, a))), z);
        if (i + 2 <= n) _mm_storel_epi64((__m128i*)(d + i), w); else d[i] = (u32)_mm_cvtsi128_si32(w);
    }
}

// ---------------------------------------------------------------- máscaras prontas (cantos, bordas, luz)
// Canto de cima à esquerda, n x n, 8 bits. tipo 0 = cheio; 1 = só a borda (espessura esp); 2 = luz que some em "esp" pontos.
struct Canto { int tipo, r, esp, n; u8* m; u8* perfil; };
enum { MAXCANTO = 96 }; static Canto cantos[MAXCANTO]; static int nCanto = 0;
static const Canto* canto(int tipo, int r, int esp) {
    for (int i = 0; i < nCanto; i++) if (cantos[i].tipo == tipo && cantos[i].r == r && cantos[i].esp == esp) return &cantos[i];
    if (nCanto >= MAXCANTO) return 0;      // não acontece: as telas usam um conjunto fixo de raios (o teste confere)
    Canto c; c.tipo = tipo; c.r = r; c.esp = esp; c.n = tipo == 2 ? r + esp : imax(r, 1); c.m = (u8*)lume_alloc((size_t)c.n * c.n + c.n); if (!c.m) return 0;
    c.perfil = c.m + (size_t)c.n * c.n; float o = (float)c.n, R = tipo == 2 ? (float)esp : 0;
    auto luz = [&](float d) { float f = 1 - d / R; if (f <= 0) return 0.f; if (f > 1) f = 1; return f * f * (3 - 2 * f) * f; };   // cai rápido e some macio
    for (int y = 0; y < c.n; y++) for (int x = 0; x < c.n; x++) {
        float dx = o - x - .5f, dy = o - y - .5f, d = fsqrt(dx * dx + dy * dy) - r, v;
        if (tipo == 2) v = d < -1 ? 0 : luz(d < 0 ? 0 : d);      // oca: a luz fica só em volta
        else { v = fclamp(.5f - d, 0, 1); if (tipo == 1) v -= fclamp(.5f - (d + esp), 0, 1); if (r == 0) v = 1; }
        c.m[y * c.n + x] = (u8)(fclamp(v, 0, 1) * 255 + .5f);
    }
    for (int x = 0; x < c.n; x++) c.perfil[x] = tipo == 2 ? (u8)(luz(imax(0, esp - x) - .5f < 0 ? 0 : esp - x - .5f) * 255 + .5f) : (u8)(tipo == 0 || x < esp ? 255 : 0);
    cantos[nCanto] = c; return &cantos[nCanto++];
}

// ---------------------------------------------------------------- letras (atlas prontos da Hind)
struct Glyph { i16 x, y, w, h, ox, oy; int adv; };
struct Font { int px, asc, desc, lineH, aw, ah, cap64; u8* a; u8* claro; Glyph g[256]; u8 has[256]; int nx; int xcp[160]; Glyph xg[160]; bool ok; };
static Font fonts[LF_COUNT];
static const Glyph* glyphOf(const Font& f, int cp) {
    if (cp >= 0 && cp < 256) return f.has[cp] ? &f.g[cp] : 0;
    for (int i = 0; i < f.nx; i++) if (f.xcp[i] == cp) return &f.xg[i];
    return 0;
}
static int utf8Next(const char*& s) {
    u8 c = (u8)*s; if (!c) return 0;
    if (c < 0x80) { s++; return c; }
    int n = (c & 0xE0) == 0xC0 ? 1 : (c & 0xF0) == 0xE0 ? 2 : (c & 0xF8) == 0xF0 ? 3 : 0, cp = n == 1 ? c & 31 : n == 2 ? c & 15 : c & 7; s++;
    if (!n) return 0xFFFD;
    while (n--) { if (((u8)*s & 0xC0) != 0x80) return 0xFFFD; cp = (cp << 6) | (*s++ & 63); }
    return cp;
}
// Não ocupam lugar: junções de emoji, acento solto, marcas de direção.
static inline bool invisivel(int cp) { return cp < 32 || cp == 0xAD || (cp >= 0x300 && cp <= 0x36F) || (cp >= 0x200B && cp <= 0x200F) || cp == 0x2060 || cp == 0xFEFF || (cp >= 0xFE00 && cp <= 0xFE0F) || (cp >= 0x1F3FB && cp <= 0x1F3FF); }
static inline int semGlifo(const Font& f) { return f.px * 38; }   // largura (1/64) do quadradinho de quem não está na letra
static int textW(int fid, const char* s, int n = -1) {
    const Font& f = fonts[fid]; if (!f.ok || !s) return 0;
    const char* e = n < 0 ? s + slen(s) : s + n; int pen = 0;
    while (s < e && *s) { int cp = utf8Next(s); if (invisivel(cp)) continue; const Glyph* g = glyphOf(f, cp); pen += g ? g->adv : semGlifo(f); }
    return (pen + 63) >> 6;
}
static inline bool clarinha(Col c) { return c.r * 3 + c.g * 6 + c.b > 1280; }   // letra clara em fundo escuro precisa de mais peso
// y = topo da caixa; a linha de base fica em y + asc. Devolve onde a próxima letra começaria.
static int drawText(int fid, int x, int y, const char* s, Col c, int n = -1) {
    const Font& f = fonts[fid]; if (!f.ok || !s) return x;
    if (n < 0) n = slen(s); int w = textW(fid, s, n); if (!n || !w) return x;
#ifdef LUME_TESTE
    { const char* q = s; while (q < s + n && *q) { int cp = utf8Next(q); if (!invisivel(cp) && !glyphOf(f, cp)) { bool tem = false; for (int i = 0; i < nFaltou; i++) tem |= faltou[i] == cp; if (!tem && nFaltou < 64) faltou[nFaltou++] = cp; } }
      int cap = (f.cap64 + 32) >> 6; marca(0, x, y + f.asc - cap, w, cap, s, n, fid); }
#endif
    int fol = f.px / 4 + 2; Cmd* k = novo(OP_TEXTO, x - fol, y - fol, w + 2 * fol, f.asc + f.desc + 2 * fol); if (!k || nTxt + n + 1 > MAXTXT) return x + w;
    char* d = txt + nTxt; mcpy(d, s, n); d[n] = 0; nTxt += n + 1;
    u64 h = 1469598103934665603ull; for (int i = 0; i < n; i++) { h ^= (u8)s[i]; h *= 1099511628211ull; }
    k->p = d; k->a0 = fid; k->a1 = n; k->f[0] = (float)(x + gDx); k->f[1] = (float)(y + gDy); k->cor = premul(withA(c, gAlfa)); k->id = clarinha(c); fecha(k, h);
    return x + w;
}
static int capH(int fid) { return (fonts[fid].cap64 + 32) >> 6; }
// y (topo da caixa) para o centro da MAIÚSCULA ficar no centro do bloco (docs/visual: "Tudo no centro").
static int textYCenter(int fid, int boxY, int boxH) { return boxY + (boxH - capH(fid) + 1) / 2 - (fonts[fid].asc - capH(fid)); }
static void drawTextR(int fid, int right, int y, const char* s, Col c) { drawText(fid, right - textW(fid, s), y, s, c); }
// Centro pela tinta (primeira e última letra), não pelo avanço: "L" e "J" têm sobras diferentes de cada lado.
static int tintaDesl(int fid, const char* s) {
    const Font& f = fonts[fid]; const char* e = s + slen(s); int pri = -1, ult = -1; const char* q = s;
    while (q < e) { int cp = utf8Next(q); if (invisivel(cp) || cp == ' ' || cp == 0xA0) continue; if (pri < 0) pri = cp; ult = cp; }
    const Glyph *a = pri < 0 ? 0 : glyphOf(f, pri), *b = ult < 0 ? 0 : glyphOf(f, ult); if (!a || !b) return 0;
    int esq = a->ox, dir = ((b->adv + 32) >> 6) - (b->ox + b->w); return (esq - dir) / 2;
}
static void drawTextC(int fid, int cx, int y, const char* s, Col c) { drawText(fid, cx - textW(fid, s) / 2 - tintaDesl(fid, s), y, s, c); }

// Texto comprido termina em "…". A conta é guardada: medir letra por letra em todo quadro custaria mais que desenhar.
struct Curto { u64 h; i16 n; }; static Curto curtos[1024]; static char ellBuf[640];
static const char* ellipsize(int fid, const char* s, int n, int maxW) {
    if (n < 0) n = slen(s); if (n > 600) { n = 600; while (n > 0 && ((u8)s[n] & 0xC0) == 0x80) n--; }
    u64 h = mistura(1469598103934665603ull, ((u64)fid << 32) | (u32)maxW); for (int i = 0; i < n; i++) { h ^= (u8)s[i]; h *= 1099511628211ull; } h |= 1;
    Curto& q = curtos[(h >> 20) & 1023]; int m;
    if (q.h == h) m = q.n;
    else {
        m = -1;      // -1 = cabe inteiro
        if (textW(fid, s, n) > maxW) {
            const Font& f = fonts[fid]; int lim = (maxW - textW(fid, "\xE2\x80\xA6")) * 64, pen = 0; const char *p = s, *bom = s;
            while (p < s + n && *p) { int cp = utf8Next(p); if (!invisivel(cp)) { const Glyph* g = glyphOf(f, cp); pen += g ? g->adv : semGlifo(f); } if (pen > lim) break; bom = p; }
            m = (int)(bom - s); while (m > 0 && (s[m - 1] == ' ' || s[m - 1] == ',' || s[m - 1] == '.')) m--;
        }
        q.h = h; q.n = (i16)m;
    }
    if (m < 0) { mcpy(ellBuf, s, n); ellBuf[n] = 0; return ellBuf; }
    mcpy(ellBuf, s, m); mcpy(ellBuf + m, "\xE2\x80\xA6", 4); return ellBuf;
}
static int drawTextFit(int fid, int x, int y, const char* s, Col c, int maxW) { return maxW <= 0 ? x : drawText(fid, x, y, ellipsize(fid, s, -1, maxW), c); }
static void drawTextFitC(int fid, int cx, int y, const char* s, Col c, int maxW) { if (maxW > 0) drawTextC(fid, cx, y, ellipsize(fid, s, -1, maxW), c); }
static void drawTextFitR(int fid, int dir, int y, const char* s, Col c, int maxW) { if (maxW > 0) drawTextR(fid, dir, y, ellipsize(fid, s, -1, maxW), c); }

// Quebra em linhas (palavra maior que a linha é partida no meio, ex.: endereço); alinha 0 esquerda, 1 centro em x.
static int wrapText(int fid, int x, int y, const char* s, Col c, int maxW, int lineH, int maxLines, bool draw, int alinha = 0) {
    int lines = 0; const char* p = s ? s : "";
    while (lines < maxLines) {
        while (*p == ' ') p++;
        if (!*p) break;
        const char *ini = p, *fit = 0, *q = p;
        for (;;) {
            const char* we = q; while (*we && *we != ' ' && *we != '\n') we++;
            if (textW(fid, ini, (int)(we - ini)) > maxW) break;
            fit = we; if (*we != ' ') break; q = we + 1;
        }
        if (!fit) { const char* k = ini; fit = ini; while (*k && *k != ' ') { utf8Next(k); if (textW(fid, ini, (int)(k - ini)) > maxW) break; fit = k; } if (fit == ini) utf8Next(fit); }
        const char* resto = fit; while (*resto == ' ' || *resto == '\n') resto++;
        bool corta = lines == maxLines - 1 && *resto;
        if (draw) {
            const char* t = corta ? ellipsize(fid, ini, -1, maxW) : 0; int n = corta ? slen(t) : (int)(fit - ini); if (!corta) t = ini;
            if (corta && textW(fid, ini) <= maxW) { mcpy(ellBuf, ini, (int)(fit - ini)); mcpy(ellBuf + (fit - ini), "\xE2\x80\xA6", 4); t = ellBuf; n = slen(t); }
            drawText(fid, alinha ? x - textW(fid, t, n) / 2 : x, y + lines * lineH, t, c, n);
        }
        lines++; p = fit; if (*p == '\n') p++;
    }
    return lines;
}

// ---------------------------------------------------------------- gravação dos comandos
static void fillRect(int x, int y, int w, int h, Col c) { if (Cmd* k = novo(OP_RECT, x, y, w, h)) { k->cor = premul(withA(c, gAlfa)); k->opaco = (k->cor >> 24) == 255; fecha(k); } }
static void fillRound(int x, int y, int w, int h, int r, Col c) {
    if (r * 2 > w) r = w / 2; if (r * 2 > h) r = h / 2; if (r <= 0) { fillRect(x, y, w, h, c); return; }
    Cmd* k = novo(OP_REDONDO, x, y, w, h); if (!k) return; k->p = canto(0, r, 0); if (!k->p) return; k->a0 = r; k->cor = premul(withA(c, gAlfa)); fecha(k);
}
static void strokeRound(int x, int y, int w, int h, int r, int esp, Col c) {
    if (r * 2 > w) r = w / 2; if (r * 2 > h) r = h / 2; if (r < esp) r = esp;
    Cmd* k = novo(OP_BORDA, x, y, w, h); if (!k) return; k->p = canto(1, r, esp); if (!k->p) return; k->a0 = r; k->a1 = esp; k->cor = premul(withA(c, gAlfa)); fecha(k);
}
// Luz em volta de um bloco (o miolo fica de fora: quem chama desenha por cima).
static void glowRound(int x, int y, int w, int h, int r, int R, Col c) {
    if (r * 2 > w) r = w / 2; if (r * 2 > h) r = h / 2; c = withA(c, gAlfa); if (!c.a) return;
    Cmd* k = novo(OP_LUZ, x - R, y - R, w + 2 * R, h + 2 * R); if (!k) return; k->p = canto(2, r, R); if (!k->p) return; k->a0 = r; k->a1 = R; k->cor = premul(c); fecha(k);
}
static void drawImg(const Img& im, int x, int y, int r, int alfa = 255, int sombra = 0) {
    if (!im.px) return; if (r * 2 > im.w) r = im.w / 2; if (r * 2 > im.h) r = im.h / 2;
    Cmd* k = novo(OP_IMG, x, y, im.w, im.h); if (!k) return; k->p = im.px; k->id = im.id; k->a0 = r; k->a1 = im.opaca; k->p2 = r > 0 ? canto(0, r, 0) : 0; k->cor = argb(T->sombraCapa);
    k->f[0] = (float)div255(alfa * gAlfa); k->sombra = (u8)sombra; fecha(k);
}
// Imagem em outro tamanho (interpolada). Só para o que está em movimento: parado, use a cópia pronta.
static void drawImgEsc(const Img& im, int x, int y, int w, int h, int r, int alfa = 255, int sombra = 0) {
    if (!im.px) return; if (im.w == w && im.h == h) { drawImg(im, x, y, r, alfa, sombra); return; }
    Cmd* k = novo(OP_IMGE, x, y, w, h); if (!k) return; k->p = im.px; k->id = im.id; k->a0 = r; k->a1 = (im.w << 16) | im.h; k->p2 = r > 0 ? canto(0, r, 0) : 0; k->cor = argb(T->sombraCapa);
    k->f[0] = (float)div255(alfa * gAlfa); k->f[1] = im.opaca; k->sombra = (u8)sombra; fecha(k);
}
// Reflexo no chão: as últimas linhas da capa de cabeça para baixo, sumindo.
static void drawReflexo(const Img& im, int x, int y, int w, int hCapa, int alt, int alfa, int sombra) {
    if (!im.px) return; Cmd* k = novo(OP_REFLEXO, x, y, w, alt); if (!k) return; k->p = im.px; k->id = im.id; k->a1 = (im.w << 16) | im.h; k->cor = argb(T->sombraCapa);
    k->f[0] = (float)div255(alfa * gAlfa); k->f[1] = (float)hCapa; k->sombra = (u8)sombra; fecha(k);
}
// Desenho de uma cor só (símbolos dos botões, ícones): máscara de 8 bits.
struct Masc { int w, h; u8* m; u32 id; };
static void drawMasc(const Masc& m, int x, int y, Col c) { if (!m.m) return; Cmd* k = novo(OP_MASCARA, x, y, m.w, m.h); if (!k) return; k->p = m.m; k->id = m.id; k->cor = premul(withA(c, gAlfa)); fecha(k); }
// Véu: escurece de uma cor transparente até outra, na horizontal.
static void drawVeu(int x, int y, int w, int h, Col a, Col b) { Cmd* k = novo(OP_VEU, x, y, w, h); if (!k) return; k->cor = argb(withA(a, gAlfa)); k->id = argb(withA(b, gAlfa)); fecha(k); }
// Fotografia da tela inteira (o jogo pausado atrás do menu). id muda quando o conteúdo muda.
static void drawFoto(const u32* px, u32 id) { Cmd* k = novo(OP_FOTO, 0, 0, SW, SH); if (!k) return; k->p = px; k->id = id; k->opaco = true; fecha(k); }
// Reflexo branco que corre na borda do foco: fase 0 a 1.
static void drawReflexoBorda(int x, int y, int w, int h, int r, int esp, float fase, int alfa) {
    Cmd* k = novo(OP_REFLEXO_BORDA, x, y, w, h); if (!k) return; k->p = canto(1, r, esp); if (!k->p) return; k->a0 = r; k->a1 = esp; k->f[0] = fase; k->cor = premul(withA(C_BRANCO, div255(alfa * gAlfa))); fecha(k);
}

// Traços com pontas redondas (ícones): pintados uma vez numa máscara.
static void tracoNaMasc(Masc& m, float ax, float ay, float bx, float by, float esp) {
    float vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy; if (l2 < 1e-4f) l2 = 1e-4f;
    for (int y = 0; y < m.h; y++) for (int x = 0; x < m.w; x++) {
        float wx = x + .5f - ax, wy = y + .5f - ay, t = fclamp((wx * vx + wy * vy) / l2, 0, 1), dx = wx - vx * t, dy = wy - vy * t, v = .5f - (fsqrt(dx * dx + dy * dy) - esp * .5f);
        int c = (int)(fclamp(v, 0, 1) * 255 + .5f); u8& d = m.m[y * m.w + x]; if (c > d) d = (u8)c;
    }
}
static void anelNaMasc(Masc& m, float cx, float cy, float rad, float esp) {
    for (int y = 0; y < m.h; y++) for (int x = 0; x < m.w; x++) {
        float dx = x + .5f - cx, dy = y + .5f - cy, v = .5f - (fabs_(fsqrt(dx * dx + dy * dy) - rad) - esp * .5f);
        int c = (int)(fclamp(v, 0, 1) * 255 + .5f); u8& d = m.m[y * m.w + x]; if (c > d) d = (u8)c;
    }
}
static Masc mascNova(int w, int h) { Masc m = {w, h, (u8*)lume_alloc((size_t)w * h), serieNova()}; if (m.m) mzero(m.m, (size_t)w * h); return m; }

// ---------------------------------------------------------------- fundo: carvão + a luz do jogo escolhido
static u8* luzMapa = 0;                 // força da luz em cada ponto (elipse do modelo)
static u32* FUNDO = 0; static u64 fundoDe = 0;   // pronto para a cor atual; em troca de cor, pinta direto
static void fundoPreparar() {
    luzMapa = (u8*)lume_alloc((size_t)SW * SH); FUNDO = (u32*)lume_alloc((size_t)SW * SH * 4); if (!luzMapa) return;
    float cx = SW * .5f, cy = SH * .55f, rx = SW * .7f, ry = SH * .8f;
    for (int y = 0; y < SH; y++) for (int x = 0; x < SW; x++) { float dx = (x + .5f - cx) / rx, dy = (y + .5f - cy) / ry, t = 1 - fsqrt(dx * dx + dy * dy); luzMapa[(size_t)y * SW + x] = (u8)(fclamp(t, 0, 1) * 255 + .5f); }
}
static const u8 BAYER[8][8] = {{0, 32, 8, 40, 2, 34, 10, 42}, {48, 16, 56, 24, 50, 18, 58, 26}, {12, 44, 4, 36, 14, 46, 6, 38}, {60, 28, 52, 20, 62, 30, 54, 22},
    {3, 35, 11, 43, 1, 33, 9, 41}, {51, 19, 59, 27, 49, 17, 57, 25}, {15, 47, 7, 39, 13, 45, 5, 37}, {63, 31, 55, 23, 61, 29, 53, 21}};
// base e alvo em 8.8: cor = base + (alvo - base) * luz. O pontilhado (Bayer) evita faixas nas cores escuras.
struct FundoCor { u16 b[3], t[3]; };
static void linhaFundo(u32* d, const u8* m, int x, int y, int n, const FundoCor& f) {
    i16 bay[8]; for (int i = 0; i < 8; i++) bay[i] = (i16)(BAYER[y & 7][(x + i) & 7] * 4);
    __m128i z = _mm_setzero_si128(), vb = _mm_loadu_si128((const __m128i*)bay), k[3], b[3]; int i = 0; int dif[3];
    for (int c = 0; c < 3; c++) { dif[c] = (int)f.t[c] - (int)f.b[c]; k[c] = _mm_set1_epi16((short)dif[c]); b[c] = _mm_set1_epi16((short)f.b[c]); }
    for (; i + 8 <= n; i += 8) {
        __m128i l = _mm_slli_epi16(_mm_unpacklo_epi8(_mm_loadl_epi64((const __m128i*)(m + i)), z), 7), o[3];   // 0..32640
        for (int c = 0; c < 3; c++) o[c] = _mm_srli_epi16(_mm_adds_epu16(_mm_add_epi16(b[c], _mm_slli_epi16(_mm_mulhi_epi16(l, k[c]), 1)), vb), 8);
        __m128i gb = _mm_or_si128(_mm_slli_epi16(o[1], 8), o[2]), ar = _mm_or_si128(o[0], _mm_set1_epi16((short)0xFF00));
        _mm_storeu_si128((__m128i*)(d + i), _mm_unpacklo_epi16(gb, ar)); _mm_storeu_si128((__m128i*)(d + i + 4), _mm_unpackhi_epi16(gb, ar));
    }
    for (; i < n; i++) { u32 v = 0xFF; int l = m[i] << 7; for (int c = 0; c < 3; c++) v = (v << 8) | (u32)(imin(65535, f.b[c] + ((l * dif[c]) >> 16) * 2 + bay[i & 7]) >> 8); d[i] = v; }
}
static FundoCor fundoCor; static bool fundoPronto = false;
// tom = cor da luz em 8.8 por canal (já com a força do tema). parado = guarda o fundo inteiro pronto para só copiar.
static void drawFundo(const float tom[3], bool parado) {
    Col b = T->carvao; float bb[3] = {(float)b.r, (float)b.g, (float)b.b}, fl = T->fundoLuz / 255.f; FundoCor f;
    for (int c = 0; c < 3; c++) { f.b[c] = (u16)(bb[c] * 256); f.t[c] = (u16)fclamp((bb[c] + (tom[c] - bb[c]) * fl) * 256, 0, 65000); if (f.t[c] > f.b[c] + 32000) f.t[c] = f.b[c] + 32000; if (f.t[c] + 32000 < f.b[c]) f.t[c] = f.b[c] - 32000; }
    u64 h = 7; for (int c = 0; c < 3; c++) h = mistura(h, ((u64)f.b[c] << 16) | f.t[c]);
    if (!luzMapa) { fillRect(0, 0, SW, SH, b); return; }
    if (parado && FUNDO && fundoDe != h) { for (int y = 0; y < SH; y++) linhaFundo(FUNDO + (size_t)y * SW, luzMapa + (size_t)y * SW, 0, y, SW, f); fundoDe = h; }
    Cmd* k = novo(OP_FUNDO, 0, 0, SW, SH); if (!k) return; fundoCor = f; fundoPronto = FUNDO && fundoDe == h; k->opaco = true; fecha(k, h);
}

// ---------------------------------------------------------------- pintura de um pedaço da tela
// Preenche a linha de um bloco redondo: canto esquerdo, meio, canto direito.
static inline void linhaRedonda(u32* row, int ry, const Cmd& c, const Canto* k, int x0, int x1, int py, u32 cor) {
    int r = k->n, ly = py - c.y, h = c.h_, w = c.w; const u8* m = 0; int cy = ly < r ? ly : (ly >= h - r ? h - 1 - ly : -1); (void)ry;
    if (cy < 0) { linhaCor(row + x0, x1 - x0, cor); return; }
    m = k->m + cy * r; int e0 = c.x + r, e1 = c.x + w - r;
    if (x0 < e0) { int b = imin(x1, e0); linhaMascara(row + x0, m + (x0 - c.x), b - x0, cor); }
    if (imax(x0, e0) < imin(x1, e1)) linhaCor(row + imax(x0, e0), imin(x1, e1) - imax(x0, e0), cor);
    if (x1 > e1) { u8 inv[256]; for (int i = 0; i < r; i++) inv[i] = m[r - 1 - i]; int a = imax(x0, e1); linhaMascara(row + a, inv + (a - e1), x1 - a, cor); }
}
// Amplia/reduz uma linha por interpolação bilinear (fx em 16.16): primeiro mistura as duas linhas da imagem, depois anda na horizontal.
static inline __m128i bilin1(const u32* l, int fx, int sw) {
    int x = fx >> 16, f = (fx >> 8) & 255; if (x < 0) { x = 0; f = 0; } if (x >= sw - 1) { x = sw - 2; f = 256; }
    __m128i v = _mm_loadl_epi64((const __m128i*)(l + x)); v = _mm_unpacklo_epi8(_mm_unpacklo_epi8(v, _mm_srli_si128(v, 4)), _mm_setzero_si128());
    return _mm_srli_epi32(_mm_add_epi32(_mm_madd_epi16(v, _mm_set1_epi32((f << 16) | (256 - f))), _mm_set1_epi32(128)), 8);
}
static void linhaBilinear(u32* d, const u32* l0, const u32* l1, int n, int fx, int dfx, int fy, int sw) {
    u32 aux[2048]; const u32* l = l0; int a = imax(0, (fx >> 16) - 1), b = imin(sw, (int)((fx + (long long)dfx * n) >> 16) + 3);
    if (fy && b - a <= 2048) {
        __m128i z = _mm_setzero_si128(), v1 = _mm_set1_epi16((short)fy), v0 = _mm_set1_epi16((short)(256 - fy)), m = _mm_set1_epi16(128); int x = a;
        auto mist = [&](__m128i p, __m128i q) { return _mm_srli_epi16(_mm_add_epi16(_mm_add_epi16(_mm_mullo_epi16(p, v0), _mm_mullo_epi16(q, v1)), m), 8); };
        for (; x + 4 <= b; x += 4) { __m128i p = _mm_loadu_si128((const __m128i*)(l0 + x)), q = _mm_loadu_si128((const __m128i*)(l1 + x)); _mm_storeu_si128((__m128i*)(aux + x - a), _mm_packus_epi16(mist(_mm_unpacklo_epi8(p, z), _mm_unpacklo_epi8(q, z)), mist(_mm_unpackhi_epi8(p, z), _mm_unpackhi_epi8(q, z)))); }
        for (; x < b; x++) aux[x - a] = (u32)_mm_cvtsi128_si32(_mm_packus_epi16(mist(_mm_unpacklo_epi8(_mm_cvtsi32_si128((int)l0[x]), z), _mm_unpacklo_epi8(_mm_cvtsi32_si128((int)l1[x]), z)), z));
        l = aux; fx -= a << 16; sw -= a;
    }
    int i = 0;
    for (; i + 4 <= n; i += 4, fx += 4 * dfx) _mm_storeu_si128((__m128i*)(d + i), _mm_packus_epi16(_mm_packs_epi32(bilin1(l, fx, sw), bilin1(l, fx + dfx, sw)), _mm_packs_epi32(bilin1(l, fx + 2 * dfx, sw), bilin1(l, fx + 3 * dfx, sw))));
    for (; i < n; i++, fx += dfx) { __m128i v = bilin1(l, fx, sw); d[i] = (u32)_mm_cvtsi128_si32(_mm_packus_epi16(_mm_packs_epi32(v, v), v)); }
}
static void aplicaCanto(u32* linha, const Cmd& c, const Canto* k, int x0, int x1, int ly, int h, u32* row) {
    // nos cantos, a linha já pronta entra com a cobertura da máscara
    int r = k->n, cy = ly < r ? ly : h - 1 - ly; const u8* m = k->m + cy * r; int e0 = c.x + r, e1 = c.x + c.w - r;
    for (int x = x0; x < x1; x++) {
        if (x >= e0 && x < e1) x = e1; if (x >= x1) break;
        int q = x < e0 ? m[x - c.x] : m[r - 1 - (x - e1)]; if (q == 255) continue;
        u32 s = linha[x - x0], o = row[x]; u32 v = 0xFF; for (int b = 16; b >= 0; b -= 8) v = (v << 8) | div255(((s >> b) & 255) * q + ((o >> b) & 255) * (255 - q)); linha[x - x0] = v;
    }
}
static void pintaCmd(const Cmd& c, int X0, int Y0, int X1, int Y1) {
    int x0 = imax(X0, c.c0x), x1 = imin(X1, c.c1x), y0 = imax(Y0, c.c0y), y1 = imin(Y1, c.c1y), n = x1 - x0; if (n <= 0 || y0 >= y1) return;
    switch (c.op) {
    case OP_FUNDO: for (int y = y0; y < y1; y++) { u32* d = FB + (size_t)y * SW + x0; if (fundoPronto) mcpy(d, FUNDO + (size_t)y * SW + x0, (size_t)n * 4); else linhaFundo(d, luzMapa + (size_t)y * SW + x0, x0, y, n, fundoCor); } break;
    case OP_FOTO: for (int y = y0; y < y1; y++) mcpy(FB + (size_t)y * SW + x0, (const u32*)c.p + (size_t)y * SW + x0, (size_t)n * 4); break;
    case OP_RECT: for (int y = y0; y < y1; y++) linhaCor(FB + (size_t)y * SW + x0, n, c.cor); break;
    case OP_REDONDO: for (int y = y0; y < y1; y++) linhaRedonda(FB + (size_t)y * SW, 0, c, (const Canto*)c.p, x0, x1, y, c.cor); break;
    case OP_BORDA: case OP_REFLEXO_BORDA: {
        const Canto* k = (const Canto*)c.p; int r = k->n, esp = c.a1; u8 lin[2048];
        for (int y = y0; y < y1; y++) {
            int ly = y - c.y, cy = ly < r ? ly : (ly >= c.h_ - r ? c.h_ - 1 - ly : -1); u32* row = FB + (size_t)y * SW;
            bool cheia = cy >= 0 && cy < esp; int e0 = c.x + r, e1 = c.x + c.w - r;
            if (c.op == OP_BORDA) {
                if (cy < 0) { int a = imin(x1, c.x + esp), b = imax(x0, c.x + c.w - esp); if (x0 < a) linhaCor(row + x0, a - x0, c.cor); if (b < x1) linhaCor(row + b, x1 - b, c.cor); continue; }
                const u8* m = k->m + cy * r;
                if (x0 < e0) linhaMascara(row + x0, m + (x0 - c.x), imin(x1, e0) - x0, c.cor);
                if (cheia && imax(x0, e0) < imin(x1, e1)) linhaCor(row + imax(x0, e0), imin(x1, e1) - imax(x0, e0), c.cor);
                if (x1 > e1) { u8 inv[256]; for (int i = 0; i < r; i++) inv[i] = m[r - 1 - i]; int a = imax(x0, e1); linhaMascara(row + a, inv + (a - e1), x1 - a, c.cor); }
            } else {
                // faixa inclinada que atravessa a borda da esquerda para a direita
                float centro = (c.f[0] * 1.8f - .4f) * c.w + (c.h_ * .5f - ly) * .35f, meia = c.w * .16f; bool algo = false;
                for (int x = x0; x < x1; x++) {
                    int lx = x - c.x, b = 0;
                    if (cy < 0) b = (lx < esp || lx >= c.w - esp) ? 255 : 0; else if (lx < r) b = k->m[cy * r + lx]; else if (lx >= c.w - r) b = k->m[cy * r + (c.w - 1 - lx)]; else b = cheia ? 255 : 0;
                    float t = b ? 1 - fabs_(lx - centro) / meia : 0; lin[x - x0] = t > 0 ? (u8)(b * t) : 0; algo |= t > 0;
                }
                if (algo) linhaMascara(row + x0, lin, n, c.cor);
            }
        } break; }
    case OP_LUZ: {
        const Canto* k = (const Canto*)c.p; int q = k->n, R = c.a1, r = c.a0; u8 inv[512];
        for (int y = y0; y < y1; y++) {
            int ly = y - c.y, cy = ly < q ? ly : (ly >= c.h_ - q ? c.h_ - 1 - ly : -1); u32* row = FB + (size_t)y * SW; const u8* m = cy >= 0 ? k->m + cy * q : k->perfil; (void)r;
            int e0 = imin(c.x + (cy >= 0 ? q : R), c.x + c.w / 2), e1 = imax(c.x + c.w - (cy >= 0 ? q : R), c.x + c.w / 2);
            if (x0 < e0) linhaMascara(row + x0, m + (x0 - c.x), imin(x1, e0) - x0, c.cor);
            if (cy >= 0 && cy < R && imax(x0, e0) < imin(x1, e1)) { u32 v = k->perfil[cy]; if (v) { u32 s = (div255((c.cor >> 24) * v) << 24) | (div255(((c.cor >> 16) & 255) * v) << 16) | (div255(((c.cor >> 8) & 255) * v) << 8) | div255((c.cor & 255) * v); linhaCor(row + imax(x0, e0), imin(x1, e1) - imax(x0, e0), s); } }
            if (x1 > e1) { int w = c.x + c.w - e1; for (int i = 0; i < w; i++) inv[i] = m[w - 1 - i]; int a = imax(x0, e1); linhaMascara(row + a, inv + (a - e1), x1 - a, c.cor); }
        } break; }
    case OP_IMG: {
        const u32* src = (const u32*)c.p; const Canto* k = (const Canto*)c.p2; int alfa = (int)c.f[0]; u32 lin[2048];
        for (int y = y0; y < y1; y++) {
            int ly = y - c.y; const u32* s = src + (size_t)ly * c.w + (x0 - c.x); u32* row = FB + (size_t)y * SW;
            if (!k || (ly >= k->n && ly < c.h_ - k->n)) { linhaImg(row + x0, s, n, alfa, c.sombra, c.cor, c.a1); continue; }
            mcpy(lin, row + x0, (size_t)n * 4); linhaImg(lin, s, n, alfa, c.sombra, c.cor, c.a1); aplicaCanto(lin, c, k, x0, x1, ly, c.h_, row); mcpy(row + x0, lin, (size_t)n * 4);
        } break; }
    case OP_IMGE: case OP_REFLEXO: {
        int sw = c.a1 >> 16, sh = c.a1 & 0xFFFF; const u32* src = (const u32*)c.p; const Canto* k = (const Canto*)c.p2; u32 lin[2048], aux[2048]; if (sw < 2 || sh < 2) break;
        int dfx = (int)(((long long)sw << 16) / c.w), fx0 = dfx / 2 - 32768 + (int)((long long)(x0 - c.x) * dfx); bool refl = c.op == OP_REFLEXO; int hh = refl ? (int)c.f[1] : c.h_, dfy = (int)(((long long)sh << 16) / imax(1, hh));
        for (int y = y0; y < y1; y++) {
            int ly = y - c.y, alfa = (int)c.f[0], yy = refl ? hh - 1 - ly : ly; if (refl) { alfa = alfa * (c.h_ - ly) / c.h_; if (yy < 0) break; }
            int fy = dfy / 2 - 32768 + yy * dfy, sy = fy >> 16, f = (fy >> 8) & 255; if (sy < 0) { sy = 0; f = 0; } if (sy >= sh - 1) { sy = sh - 2; f = 256; }
            linhaBilinear(lin, src + (size_t)sy * sw, src + (size_t)(sy + 1) * sw, n, fx0, dfx, f, sw); u32* row = FB + (size_t)y * SW;
            bool op = refl ? false : c.f[1] != 0;
            if (refl || !k || (ly >= k->n && ly < c.h_ - k->n)) { linhaImg(row + x0, lin, n, alfa, c.sombra, c.cor, op); continue; }
            mcpy(aux, row + x0, (size_t)n * 4); linhaImg(aux, lin, n, alfa, c.sombra, c.cor, op); aplicaCanto(aux, c, k, x0, x1, ly, c.h_, row); mcpy(row + x0, aux, (size_t)n * 4);
        } break; }
    case OP_TEXTO: {
        const Font& f = fonts[c.a0]; const char *s = (const char*)c.p, *e = s + c.a1; int pen = (int)c.f[0] * 64, base = (int)c.f[1] + f.asc; const u8* at = c.id && f.claro ? f.claro : f.a;
        while (s < e) {
            int cp = utf8Next(s); if (invisivel(cp)) continue; const Glyph* g = glyphOf(f, cp);
            if (!g) { // fora da letra: um quadradinho, para a falta aparecer
                int cap = (f.cap64 + 32) >> 6, l = semGlifo(f) / 64, qx = ((pen + 32) >> 6) + 1, qw = l - 3, t = imax(1, f.px / 16);
                for (int y = imax(y0, base - cap); y < imin(y1, base); y++) { bool bo = y < base - cap + t || y >= base - t; u32* row = FB + (size_t)y * SW; for (int x = imax(x0, qx); x < imin(x1, qx + qw); x++) if (bo || x < qx + t || x >= qx + qw - t) row[x] = sobre(row[x], c.cor); }
                pen += semGlifo(f); continue;
            }
            int gx = ((pen + 32) >> 6) + g->ox, gy = base + g->oy, a = imax(gx, x0), b = imin(gx + g->w, x1); pen += g->adv; if (gx >= x1) break; if (a >= b) continue;
            for (int y = imax(gy, y0), yf = imin(gy + g->h, y1); y < yf; y++) linhaMascara(FB + (size_t)y * SW + a, at + (size_t)(g->y + y - gy) * f.aw + g->x + (a - gx), b - a, c.cor);
        } break; }
    case OP_MASCARA: for (int y = y0; y < y1; y++) linhaMascara(FB + (size_t)y * SW + x0, (const u8*)c.p + (size_t)(y - c.y) * c.w + (x0 - c.x), n, c.cor); break;
    case OP_VEU: {
        Col a = {(u8)(c.cor >> 16), (u8)(c.cor >> 8), (u8)c.cor, (u8)(c.cor >> 24)}, b = {(u8)(c.id >> 16), (u8)(c.id >> 8), (u8)c.id, (u8)(c.id >> 24)}; u32 lin[2048];
        for (int x = x0; x < x1; x++) lin[x - x0] = premul(lerpC(a, b, (float)(x - c.x) / c.w));
        for (int y = y0; y < y1; y++) linhaImg(FB + (size_t)y * SW + x0, lin, n, 255, 0, 0, false);
        break; }
    }
}

// ---------------------------------------------------------------- quadro
struct Faixa { i16 x0, y0, x1, y1; int n; };
static Faixa faixas[MAXLAD]; static int nFaixa = 0;
static int (*paraleloFn)(void (*)(int, void*), int, void*) = 0;    // lume_set_parallel
static void pintaFaixa(int i, void*) {
    const Faixa& f = faixas[i]; int ini = 0;
    for (int k = nCmd - 1; k > 0; k--) { const Cmd& c = cmds[k]; if (c.opaco && c.c0x <= f.x0 && c.c0y <= f.y0 && c.c1x >= f.x1 && c.c1y >= f.y1) { ini = k; break; } }   // o que está embaixo de algo cheio não é pintado
    if (!ini && nCmd && cmds[0].op == OP_FUNDO) {     // o fundo também não é pintado embaixo do miolo das capas
        int x = f.x0; ini = 1;
        while (x < f.x1) {
            int a = f.x1, b = f.x1;
            for (int k = 1; k < nCmd; k++) {
                const Cmd& c = cmds[k]; if (c.op != OP_IMG && c.op != OP_IMGE) continue; bool cheia = c.op == OP_IMG ? c.a1 : c.f[1] != 0; int r = c.p2 ? ((const Canto*)c.p2)->n : 0;
                if (!cheia || (int)c.f[0] != 255 || c.c1x <= x || imax(c.c0y, c.y + r) > f.y0 || imin(c.c1y, c.y + c.h_ - r) < f.y1) continue;
                if (imax(c.c0x, x) < a) { a = imax(c.c0x, x); b = imin(c.c1x, f.x1); }
            }
            if (a > x) pintaCmd(cmds[0], x, f.y0, a, f.y1);
            x = b;
        }
    }
    for (int k = ini; k < nCmd; k++) { const Cmd& c = cmds[k]; if (c.c0x < f.x1 && c.c1x > f.x0 && c.c0y < f.y1 && c.c1y > f.y0) pintaCmd(c, f.x0, f.y0, f.x1, f.y1); }
}
static int sujoX0, sujoY0, sujoX1, sujoY1, sujoPx;       // área refeita no último quadro
static void quadroInicio() {
    nCmd = 0; nTxt = 0; gAlfa = 255; gDx = gDy = 0; clipReset();
#ifdef LUME_TESTE
    nMarca = 0; camadaT = 0;
#endif
}
static void quadroFim() {
    int nl = ladC * ladL; for (int i = 0; i < nl; i++) ladAgora[i] = 99;
    for (int k = 0; k < nCmd; k++) {
        const Cmd& c = cmds[k]; int a = c.c0x / LAD_W, b = (c.c1x - 1) / LAD_W, l0 = c.c0y / LAD_H, l1 = (c.c1y - 1) / LAD_H;
        for (int l = l0; l <= l1; l++) for (int q = a; q <= b; q++) { u64& h = ladAgora[l * ladC + q]; h = mistura(h, c.h); }
    }
    nFaixa = 0; sujoX0 = SW; sujoY0 = SH; sujoX1 = sujoY1 = sujoPx = 0;
    for (int l = 0; l < ladL; l++) for (int q = 0; q < ladC;) {
        int i = l * ladC + q; if (!tudoSujo && ladAgora[i] == ladAntes[i]) { q++; continue; }
        int ini = q; while (q < ladC && (tudoSujo || ladAgora[l * ladC + q] != ladAntes[l * ladC + q]) && q - ini < 10) q++;
        Faixa& f = faixas[nFaixa++]; f.x0 = (i16)(ini * LAD_W); f.y0 = (i16)(l * LAD_H); f.x1 = (i16)imin(SW, q * LAD_W); f.y1 = (i16)imin(SH, (l + 1) * LAD_H);
        sujoX0 = imin(sujoX0, f.x0); sujoY0 = imin(sujoY0, f.y0); sujoX1 = imax(sujoX1, f.x1); sujoY1 = imax(sujoY1, f.y1); sujoPx += (f.x1 - f.x0) * (f.y1 - f.y0);
    }
    if (nFaixa > 3 && paraleloFn && paraleloFn(pintaFaixa, nFaixa, 0)) {} else for (int i = 0; i < nFaixa; i++) pintaFaixa(i, 0);
    for (int i = 0; i < nl; i++) ladAntes[i] = ladAgora[i];
    tudoSujo = false;
}
// Desenha por cima do que já está na tela (quadro do jogo), sem ladrilhos. Depois disso a tela inteira precisa ser refeita.
static void quadroSobre() { for (int k = 0; k < nCmd; k++) pintaCmd(cmds[k], 0, 0, SW, SH); tudoSujo = true; }
static bool desenhoIniciar(int w, int h) {
    SW = w; SH = h; ladC = (w + LAD_W - 1) / LAD_W; ladL = (h + LAD_H - 1) / LAD_H; tudoSujo = true;
    FB = (u32*)lume_alloc((size_t)w * h * 4); cmds = (Cmd*)lume_alloc(sizeof(Cmd) * MAXCMD); txt = (char*)lume_alloc(MAXTXT); clipReset(); fundoPreparar();
    if (FB) mzero(FB, (size_t)w * h * 4);
    return FB && cmds && txt;
}

// ---------------------------------------------------------------- movimento (sempre pelo tempo, nunca por quadros)
// Curva "rápida no começo, macia no fim" do modelo: cubic-bezier(.2,.8,.2,1).
static float curva(float t) {
    if (t <= 0) return 0; if (t >= 1) return 1; float a = 0, b = 1, s = t;
    for (int i = 0; i < 14; i++) { float x = 3 * (1 - s) * (1 - s) * s * .2f + 3 * (1 - s) * s * s * .2f + s * s * s; if (x < t) a = s; else b = s; s = (a + b) * .5f; }
    return 3 * (1 - s) * (1 - s) * s * .8f + 3 * (1 - s) * s * s + s * s * s;
}
// Vai de onde está até o alvo em "dur" ms; trocar o alvo no meio recomeça de onde está.
struct Anim { float v, de, para; int t, dur; };
static void animVai(Anim& a, float para, int dur) { if (a.para == para && (a.t < a.dur || a.v == para)) return; a.de = a.v; a.para = para; a.t = 0; a.dur = dur; if (dur <= 0) { a.v = para; a.t = a.dur = 0; } }
static void animPoe(Anim& a, float v) { a.v = a.de = a.para = v; a.t = a.dur = 0; }
static bool animAnda(Anim& a, int dt) { if (a.t >= a.dur) { a.v = a.para; return false; } a.t += dt; a.v = a.t >= a.dur ? a.para : a.de + (a.para - a.de) * curva((float)a.t / a.dur); return true; }
// Mola sem balanço (rigidez 190, amortecimento crítico), a mesma conta do modelo.
struct Mola { float p, v; };
static bool molaAnda(Mola& m, float alvo, int dtMs, float k = 190.f, float perto = .0008f) {
    if (m.p == alvo && m.v == 0) return false;
    float dt = fclamp(dtMs / 1000.f, 0, .05f), c = 2 * fsqrt(k), h = dt / 4; for (int n = 0; n < 4; n++) { m.v += (-k * (m.p - alvo) - c * m.v) * h; m.p += m.v * h; }
    if (fabs_(m.p - alvo) < perto && fabs_(m.v) < perto * 12) { m.p = alvo; m.v = 0; }
    return true;
}
