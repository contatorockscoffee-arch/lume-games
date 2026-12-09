// Ajusta a interface ao tamanho da tela do Bartop (TV 1360x768, projetor 800x600...) só na parte que mudou.
// Cada ponto depende só da posição dele: refazer um pedaço dá a mesma imagem que refazer tudo (ps4/tests/test_fluidez.cpp).
#pragma once
#include <stdint.h>
#include <emmintrin.h>

struct LumeEscala { int sw, sh, dx, dy, dw, dh; int x[4096]; uint16_t fx[4096]; };      // a imagem sw x sh ocupa dw x dh a partir de dx, dy
static inline void lume_escala_ponto(int i, int s, int d, int* p, int* f) {      // ponto da origem (inteiro e fração de 256) no meio do ponto i do destino
    int64_t v = ((int64_t)(2 * i + 1) * s * 128) / d - 128; if (v < 0) v = 0; if (v > (int64_t)(s - 1) * 256) v = (int64_t)(s - 1) * 256;
    *p = (int)(v >> 8); *f = (int)(v & 255); if (*p > s - 2) { *p = s - 2; *f = 256; }
}
static inline bool lume_escala_monta(LumeEscala* e, int sw, int sh, int dx, int dy, int dw, int dh) {
    if (dw < 1 || dw > 4096 || dh < 1 || sw < 2 || sh < 2) return false;
    if (e->sw == sw && e->sh == sh && e->dx == dx && e->dy == dy && e->dw == dw && e->dh == dh) return true;
    e->sw = sw; e->sh = sh; e->dx = dx; e->dy = dy; e->dw = dw; e->dh = dh; for (int i = 0; i < dw; i++) { int f; lume_escala_ponto(i, sw, dw, &e->x[i], &f); e->fx[i] = (uint16_t)f; }
    return true;
}
// De a até b (na origem) para o trecho do destino que usa esses pontos.
static inline void lume_escala_trecho(int a, int b, int s, int d, int* r0, int* r1) {
    int64_t p = (int64_t)(a - 1) * d / s - 2, q = (int64_t)(b + 1) * d / s + 3; *r0 = p < 0 ? 0 : (int)p; *r1 = q > d ? d : (int)q;
}
// Colunas x0..x1 e linhas y0..y1 do destino (contadas dentro da imagem). Passos em pontos de 32 bits.
static inline void lume_escala_faz(const LumeEscala* e, const uint32_t* src, int sp, uint32_t* dst, int dp, int x0, int x1, int y0, int y1) {
    const __m128i z = _mm_setzero_si128();
    for (int y = y0; y < y1; y++) {
        int sy, fy; lume_escala_ponto(y, e->sh, e->dh, &sy, &fy); const uint32_t* a = src + (size_t)sy * sp; const uint32_t* b = a + sp; uint32_t* o = dst + (size_t)(e->dy + y) * dp + e->dx;
        const __m128i va = _mm_set1_epi16((short)(256 - fy)), vb = _mm_set1_epi16((short)fy);
        for (int x = x0; x < x1; x++) {
            int i = e->x[x], f = e->fx[x]; __m128i p = _mm_unpacklo_epi8(_mm_loadl_epi64((const __m128i*)(a + i)), z), q = _mm_unpacklo_epi8(_mm_loadl_epi64((const __m128i*)(b + i)), z);
            p = _mm_srli_epi16(_mm_add_epi16(_mm_mullo_epi16(p, va), _mm_mullo_epi16(q, vb)), 8);
            __m128i h = _mm_unpacklo_epi64(_mm_set1_epi16((short)(256 - f)), _mm_set1_epi16((short)f)); p = _mm_mullo_epi16(p, h);
            p = _mm_srli_epi16(_mm_add_epi16(p, _mm_srli_si128(p, 8)), 8); o[x] = (uint32_t)_mm_cvtsi128_si32(_mm_packus_epi16(p, z));
        }
    }
}
