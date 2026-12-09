// Lume Games — interface 1080p desenhada por software.
// Sem libc/STL de propósito: compila para PS4 (OpenOrbis) e para WebAssembly (pré-visualização).
#include "lume_core.h"
#include "lume_ordem_consoles.h"   // botões de console da Loja de ROMs na ordem do desktop
#include <stdio.h>
#include <stdlib.h>   // qsort (2.4.2: agrupamento por código)

typedef uint8_t u8; typedef int16_t i16; typedef uint32_t u32;

// ---------------------------------------------------------------- utilidades
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline int iclamp(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline float fclamp(float v, float a, float b) { return v < a ? a : (v > b ? b : v); }
static inline float fabs_(float v) { return v < 0 ? -v : v; }
static inline float fsqrt(float v) { return __builtin_sqrtf(v); }
static inline int slen(const char* s) { int n = 0; while (s && s[n]) n++; return n; }
static void mcpy(void* d, const void* s, size_t n) { __builtin_memcpy(d, s, n); }

struct Col { u8 r, g, b, a; };
static inline Col rgba(int r, int g, int b, int a = 255) { Col c; c.r = (u8)r; c.g = (u8)g; c.b = (u8)b; c.a = (u8)a; return c; }
static inline Col withA(Col c, int a) { c.a = (u8)((c.a * a + 127) / 255); return c; }
static inline Col lerpC(Col a, Col b, float t) {
    t = fclamp(t, 0, 1);
    return rgba((int)(a.r + (b.r - a.r) * t), (int)(a.g + (b.g - a.g) * t), (int)(a.b + (b.b - a.b) * t), (int)(a.a + (b.a - a.a) * t));
}

// Paleta
static const Col C_TEXT = {244, 246, 255, 255};
static const Col C_SOFT = {205, 210, 236, 255};
static const Col C_MUTED = {150, 158, 196, 255};
static const Col C_DIM = {104, 112, 152, 255};
static const Col C_CYAN = {38, 228, 245, 255};
static const Col C_VIOLET = {132, 92, 255, 255};
static const Col C_PINK = {240, 72, 200, 255};
static const Col C_GREEN = {80, 232, 150, 255};
static const Col C_INK = {8, 10, 28, 255};

// ---------------------------------------------------------------- framebuffer
static u32* FB = 0;
static u32* BG = 0;
// 2.3.7: fundo das abas com a barra A–Z (Loja, Games, ROMs) já com o painel "Selecionado" desenhado (brilho,
// degradê e borda). Antes o painel inteiro (344x886, com conta de distância por pixel) era refeito a cada quadro.
static u32* BG_SIDE = 0; static bool sideInBg = false;
static int SW = 1920, SH = 1080;
static int cx0, cy0, cx1, cy1;
static void clipReset() { cx0 = 0; cy0 = 0; cx1 = SW; cy1 = SH; }
static void clipSet(int x, int y, int w, int h) { cx0 = imax(0, x); cy0 = imax(0, y); cx1 = imin(SW, x + w); cy1 = imin(SH, y + h); }

static inline u32 div255(u32 x) { x += 128; return (x + (x >> 8)) >> 8; }
static inline void blendPx(u32* d, Col c, int cov) {
    u32 a = div255((u32)c.a * (u32)cov);
    if (!a) return;
    if (a >= 255) { *d = 0xFF000000u | ((u32)c.r << 16) | ((u32)c.g << 8) | c.b; return; }
    u32 v = *d, ia = 255 - a;
    u32 r = div255(c.r * a + ((v >> 16) & 255) * ia), g = div255(c.g * a + ((v >> 8) & 255) * ia), b = div255(c.b * a + (v & 255) * ia);
    *d = 0xFF000000u | (r << 16) | (g << 8) | b;
}

static void fillRect(int x, int y, int w, int h, Col c) {
    int x0 = imax(x, cx0), y0 = imax(y, cy0), x1 = imin(x + w, cx1), y1 = imin(y + h, cy1);
    for (int py = y0; py < y1; py++) { u32* row = FB + py * SW; for (int px = x0; px < x1; px++) blendPx(row + px, c, 255); }
}

// Distância com sinal até um retângulo arredondado.
static inline float sdRound(float px, float py, float cx, float cy, float hx, float hy, float r) {
    float qx = fabs_(px - cx) - (hx - r), qy = fabs_(py - cy) - (hy - r);
    float mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0;
    float in = qx > qy ? qx : qy; if (in > 0) in = 0;
    return fsqrt(mx * mx + my * my) + in - r;
}

template <typename F>
static void roundShape(int x, int y, int w, int h, int r, F colorAt) {
    if (w <= 0 || h <= 0) return;
    if (r * 2 > w) r = w / 2; if (r * 2 > h) r = h / 2;
    float cx = x + w * .5f, cy = y + h * .5f, hx = w * .5f, hy = h * .5f;
    int y0 = imax(y, cy0), y1 = imin(y + h, cy1), x0 = imax(x, cx0), x1 = imin(x + w, cx1);
    for (int py = y0; py < y1; py++) {
        u32* row = FB + py * SW;
        bool cornerRow = py < y + r || py >= y + h - r;
        for (int px = x0; px < x1; px++) {
            int cov = 255;
            if (cornerRow && (px < x + r || px >= x + w - r)) {
                float v = .5f - sdRound(px + .5f, py + .5f, cx, cy, hx, hy, (float)r);
                if (v <= 0) continue;
                if (v < 1) cov = (int)(v * 255);
            }
            blendPx(row + px, colorAt(px, py), cov);
        }
    }
}
static void fillRound(int x, int y, int w, int h, int r, Col c) { roundShape(x, y, w, h, r, [&](int, int) { return c; }); }
static void fillRoundV(int x, int y, int w, int h, int r, Col top, Col bot) {
    float inv = h > 1 ? 1.f / (h - 1) : 0;
    roundShape(x, y, w, h, r, [&](int, int py) { return lerpC(top, bot, (py - y) * inv); });
}
static void fillRoundH(int x, int y, int w, int h, int r, Col l, Col rr) {
    float inv = w > 1 ? 1.f / (w - 1) : 0;
    roundShape(x, y, w, h, r, [&](int px, int) { return lerpC(l, rr, (px - x) * inv); });
}

static void strokeRound(int x, int y, int w, int h, int r, float t, Col c, Col c2, bool grad = false) {
    if (w <= 0 || h <= 0) return;
    if (r * 2 > w) r = w / 2; if (r * 2 > h) r = h / 2;
    float cx = x + w * .5f, cy = y + h * .5f, hx = w * .5f, hy = h * .5f;
    int band = imax(r, (int)t + 1) + 1;
    int y0 = imax(y, cy0), y1 = imin(y + h, cy1), x0 = imax(x, cx0), x1 = imin(x + w, cx1);
    float inv = w > 1 ? 1.f / (w - 1) : 0;
    for (int py = y0; py < y1; py++) {
        u32* row = FB + py * SW;
        bool edgeRow = py < y + band || py >= y + h - band;
        for (int px = x0; px < x1; px++) {
            if (!edgeRow && px >= x + band && px < x + w - band) { px = x + w - band - 1; continue; }
            float d = sdRound(px + .5f, py + .5f, cx, cy, hx, hy, (float)r);
            float cov = fclamp(.5f - d, 0, 1) - fclamp(.5f - (d + t), 0, 1);
            if (cov <= 0) continue;
            blendPx(row + px, grad ? lerpC(c, c2, (px - x) * inv) : c, (int)(cov * 255));
        }
    }
}
static void strokeRound(int x, int y, int w, int h, int r, float t, Col c) { strokeRound(x, y, w, h, r, t, c, c, false); }

// Brilho suave ao redor de um retângulo arredondado.
static void glowRound(int x, int y, int w, int h, int r, int R, Col c) {
    float cx = x + w * .5f, cy = y + h * .5f, hx = w * .5f, hy = h * .5f;
    int y0 = imax(y - R, cy0), y1 = imin(y + h + R, cy1), x0 = imax(x - R, cx0), x1 = imin(x + w + R, cx1);
    for (int py = y0; py < y1; py++) {
        u32* row = FB + py * SW;
        bool mid = py >= y + r && py < y + h - r;
        for (int px = x0; px < x1; px++) {
            if (mid && px >= x + r && px < x + w - r) { px = x + w - r - 1; continue; }
            float d = sdRound(px + .5f, py + .5f, cx, cy, hx, hy, (float)r);
            if (d <= 0 || d >= R) continue;
            float f = 1 - d / R;
            blendPx(row + px, c, (int)(f * f * 255));
        }
    }
}

// Mancha elíptica suave (sombra embaixo das fotos dos consoles, brilho atrás delas).
static void softEllipse(float cx, float cy, float rx, float ry, Col c) {
    if (rx < 1 || ry < 1) return;
    int x0 = imax((int)(cx - rx), cx0), x1 = imin((int)(cx + rx) + 1, cx1), y0 = imax((int)(cy - ry), cy0), y1 = imin((int)(cy + ry) + 1, cy1);
    float irx = 1.f / rx, iry = 1.f / ry;
    for (int py = y0; py < y1; py++) for (int px = x0; px < x1; px++) {
        float dx = (px + .5f - cx) * irx, dy = (py + .5f - cy) * iry, d = dx * dx + dy * dy;
        if (d >= 1) continue; float f = 1 - d; blendPx(FB + py * SW + px, c, (int)(f * f * 255));
    }
}

static void fillCircle(float cx, float cy, float rad, Col c) {
    int x0 = imax((int)(cx - rad - 1), cx0), x1 = imin((int)(cx + rad + 2), cx1), y0 = imax((int)(cy - rad - 1), cy0), y1 = imin((int)(cy + rad + 2), cy1);
    for (int py = y0; py < y1; py++) for (int px = x0; px < x1; px++) {
        float dx = px + .5f - cx, dy = py + .5f - cy; float v = .5f - (fsqrt(dx * dx + dy * dy) - rad);
        if (v > 0) blendPx(FB + py * SW + px, c, v >= 1 ? 255 : (int)(v * 255));
    }
}
static void ring(float cx, float cy, float rad, float t, Col c) {
    int x0 = imax((int)(cx - rad - t - 1), cx0), x1 = imin((int)(cx + rad + t + 2), cx1), y0 = imax((int)(cy - rad - t - 1), cy0), y1 = imin((int)(cy + rad + t + 2), cy1);
    for (int py = y0; py < y1; py++) for (int px = x0; px < x1; px++) {
        float dx = px + .5f - cx, dy = py + .5f - cy; float v = .5f - (fabs_(fsqrt(dx * dx + dy * dy) - rad) - t * .5f);
        if (v > 0) blendPx(FB + py * SW + px, c, v >= 1 ? 255 : (int)(v * 255));
    }
}
static void line(float ax, float ay, float bx, float by, float t, Col c) {
    float pad = t + 1;
    int x0 = imax((int)((ax < bx ? ax : bx) - pad), cx0), x1 = imin((int)((ax > bx ? ax : bx) + pad + 1), cx1);
    int y0 = imax((int)((ay < by ? ay : by) - pad), cy0), y1 = imin((int)((ay > by ? ay : by) + pad + 1), cy1);
    float vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy; if (len2 < 1e-4f) len2 = 1e-4f;
    for (int py = y0; py < y1; py++) for (int px = x0; px < x1; px++) {
        float wx = px + .5f - ax, wy = py + .5f - ay; float h = fclamp((wx * vx + wy * vy) / len2, 0, 1);
        float dx = wx - vx * h, dy = wy - vy * h; float v = .5f - (fsqrt(dx * dx + dy * dy) - t * .5f);
        if (v > 0) blendPx(FB + py * SW + px, c, v >= 1 ? 255 : (int)(v * 255));
    }
}

// ---------------------------------------------------------------- imagens
struct Img { int w, h; u32* px; };
static Img imgNew(int w, int h) { Img i; i.w = w; i.h = h; i.px = (u32*)lume_alloc((size_t)w * h * 4); return i; }
static Img imgFromRGBA(const u8* p, int w, int h) {
    Img im = imgNew(w, h);
    for (int i = 0; i < w * h; i++) im.px[i] = ((u32)p[i * 4 + 3] << 24) | ((u32)p[i * 4] << 16) | ((u32)p[i * 4 + 1] << 8) | p[i * 4 + 2];
    return im;
}
// Redimensiona preenchendo (corta o excesso) com superamostragem.
static Img resampleCover(const Img& s, int dw, int dh, Img reuse = Img{0, 0, 0}) {
    Img d = (reuse.px && reuse.w == dw && reuse.h == dh) ? reuse : imgNew(dw, dh);
    float sa = (float)s.w / s.h, da = (float)dw / dh, sx0 = 0, sy0 = 0, sw = (float)s.w, sh = (float)s.h;
    if (sa > da) { sw = s.h * da; sx0 = (s.w - sw) * .5f; } else { sh = s.w / da; sy0 = (s.h - sh) * .5f; }
    int N = iclamp((int)(sw / dw) + 2, 2, 6);
    for (int y = 0; y < dh; y++) for (int x = 0; x < dw; x++) {
        u32 r = 0, g = 0, b = 0, a = 0;
        for (int j = 0; j < N; j++) {
            int sy = iclamp((int)(sy0 + (y + (j + .5f) / N) * sh / dh), 0, s.h - 1);
            for (int i = 0; i < N; i++) {
                int sx = iclamp((int)(sx0 + (x + (i + .5f) / N) * sw / dw), 0, s.w - 1);
                u32 v = s.px[sy * s.w + sx]; a += v >> 24; r += (v >> 16) & 255; g += (v >> 8) & 255; b += v & 255;
            }
        }
        u32 n = N * N; d.px[y * dw + x] = ((a / n) << 24) | ((r / n) << 16) | ((g / n) << 8) | (b / n);
    }
    return d;
}
static void drawImg(const Img& im, int x, int y, int r, int alpha = 255) {
    if (!im.px) return;
    int w = im.w, h = im.h; if (r * 2 > w) r = w / 2; if (r * 2 > h) r = h / 2;
    float cx = x + w * .5f, cy = y + h * .5f, hx = w * .5f, hy = h * .5f;
    int y0 = imax(y, cy0), y1 = imin(y + h, cy1), x0 = imax(x, cx0), x1 = imin(x + w, cx1);
    for (int py = y0; py < y1; py++) {
        u32* row = FB + py * SW; const u32* src = im.px + (py - y) * w - x;
        bool cornerRow = py < y + r || py >= y + h - r;
        for (int px = x0; px < x1; px++) {
            u32 v = src[px]; int cov = alpha;
            if (cornerRow && (px < x + r || px >= x + w - r)) {
                float f = .5f - sdRound(px + .5f, py + .5f, cx, cy, hx, hy, (float)r);
                if (f <= 0) continue; if (f < 1) cov = (int)(cov * f);
            }
            if ((v >> 24) == 255 && cov == 255) row[px] = v | 0xFF000000u;
            else blendPx(row + px, rgba((v >> 16) & 255, (v >> 8) & 255, v & 255, v >> 24), cov);
        }
    }
}

// 2.3.7: o degradê escuro da parte de baixo do card (leitura do título) vai "assado" na miniatura quando
// ela é criada. Antes ele era calculado pixel a pixel, com conta em ponto flutuante, para cada card em todo
// quadro. Mesma conta de antes: degradê por cima da imagem, cor (7, 8, 24), de 38% da altura até o fim.
static void bakeCardShade(Img& im) {
    if (!im.px || im.w <= 0 || im.h <= 1) return;
    int w = im.w, h = im.h, gy = h * 38 / 100; float inv = 1.f / (h - gy);
    for (int y = gy; y < h; y++) {
        u32 ga = (u32)(fclamp((y - gy) * inv * 1.5f, 0, 1) * 240); if (!ga) continue;
        u32* row = im.px + (size_t)y * w;
        for (int x = 0; x < w; x++) {
            u32 v = row[x], a = v >> 24, ia = div255(a * (255 - ga)), ao = ga + ia;
            if (!ao) continue;
            u32 r = (7 * ga + ((v >> 16) & 255) * ia) / ao, g = (8 * ga + ((v >> 8) & 255) * ia) / ao, b = (24 * ga + (v & 255) * ia) / ao;
            row[x] = (ao << 24) | (r << 16) | (g << 8) | b;
        }
    }
}

// ---------------------------------------------------------------- fontes (atlas pré-gerados)
struct Glyph { i16 x, y, w, h, ox, oy; int adv; };
struct Font { int px, asc, desc, lineH, aw, ah; u8* a; Glyph g[256]; u8 has[256]; int nx; int xcp[16]; Glyph xg[16]; i16* kern; bool ok; };
static Font fonts[LF_COUNT];
static const char* FONT_NAMES[LF_COUNT] = {"b13", "b15", "b17", "b20", "b22", "b26", "b30", "b46", "r13", "r15", "r17", "r20"};

static const char* P_; static const char* PE_;
static void pSkip() { while (P_ < PE_ && (*P_ == ' ' || *P_ == '\r' || *P_ == '\t')) P_++; }
static int pInt() { pSkip(); int s = 1, v = 0; if (P_ < PE_ && *P_ == '-') { s = -1; P_++; } while (P_ < PE_ && *P_ >= '0' && *P_ <= '9') v = v * 10 + (*P_++ - '0'); return v * s; }
static void pLine() { while (P_ < PE_ && *P_ != '\n') P_++; if (P_ < PE_) P_++; }

static const Glyph* glyphOf(const Font& f, int cp) {
    if (cp >= 0 && cp < 256 && f.has[cp]) return &f.g[cp];
    for (int i = 0; i < f.nx; i++) if (f.xcp[i] == cp) return &f.xg[i];
    return 0; // caractere fora da fonte: ignora em vez de mostrar '?'
}
static int utf8Next(const char*& s) {
    u8 c = (u8)*s; if (!c) return 0;
    if (c < 0x80) { s++; return c; }
    if ((c & 0xE0) == 0xC0 && s[1]) { int cp = ((c & 31) << 6) | (s[1] & 63); s += 2; return cp; }
    if ((c & 0xF0) == 0xE0 && s[1] && s[2]) { int cp = ((c & 15) << 12) | ((s[1] & 63) << 6) | (s[2] & 63); s += 3; return cp; }
    s++; while ((*s & 0xC0) == 0x80) s++; return '?';
}
static inline int kernOf(const Font& f, int a, int b) { return (f.kern && a > 32 && a < 127 && b > 32 && b < 127) ? f.kern[(a - 33) * 94 + (b - 33)] : 0; }

static int textW(int fid, const char* s, int n = -1, int track = 0) {
    const Font& f = fonts[fid]; if (!f.ok || !s) return 0;
    const char* e = n < 0 ? s + slen(s) : s + n; int pen = 0, prev = 0;
    while (s < e && *s) { int cp = utf8Next(s); const Glyph* g = glyphOf(f, cp); if (!g) continue; pen += kernOf(f, prev, cp) + g->adv + track * 64; prev = cp; }
    if (pen > 0) pen -= track * 64;
    return (pen + 63) >> 6;
}
static int drawText(int fid, int x, int y, const char* s, Col c, int n = -1, int track = 0) {
    const Font& f = fonts[fid]; if (!f.ok || !s) return x;
    const char* e = n < 0 ? s + slen(s) : s + n; int pen = x * 64, prev = 0, base = y + f.asc;
    while (s < e && *s) {
        int cp = utf8Next(s); const Glyph* g = glyphOf(f, cp); if (!g) continue;
        pen += kernOf(f, prev, cp); prev = cp;
        int gx = ((pen + 32) >> 6) + g->ox, gy = base + g->oy;
        int x0 = imax(gx, cx0), x1 = imin(gx + g->w, cx1), y0 = imax(gy, cy0), y1 = imin(gy + g->h, cy1);
        for (int py = y0; py < y1; py++) {
            const u8* src = f.a + (g->y + py - gy) * f.aw + g->x - gx; u32* row = FB + py * SW;
            for (int px = x0; px < x1; px++) { int cov = src[px]; if (cov) blendPx(row + px, c, cov); }
        }
        pen += g->adv + track * 64;
    }
    return (pen + 32) >> 6;
}
static int capH(int fid) { return (fonts[fid].px * 70 + 50) / 100; }
// y (topo da caixa de texto) para centralizar as maiúsculas num bloco.
static int textYCenter(int fid, int boxY, int boxH) { return boxY + (boxH - capH(fid)) / 2 - (fonts[fid].asc - capH(fid)); }
static void drawTextR(int fid, int right, int y, const char* s, Col c) { drawText(fid, right - textW(fid, s), y, s, c); }
static void drawTextC(int fid, int cx, int y, const char* s, Col c, int track = 0) { drawText(fid, cx - textW(fid, s, -1, track) / 2, y, s, c, -1, track); }

static char ellBuf[512];
static const char* ellipsize(int fid, const char* s, int n, int maxW) {
    if (n < 0) n = slen(s); if (n > 500) n = 500;
    if (textW(fid, s, n) <= maxW) { mcpy(ellBuf, s, n); ellBuf[n] = 0; return ellBuf; }
    int ew = textW(fid, "\xE2\x80\xA6");
    while (n > 0) {
        n--; while (n > 0 && ((u8)s[n] & 0xC0) == 0x80) n--;
        int m = n; while (m > 0 && (s[m - 1] == ' ' || s[m - 1] == ',' || s[m - 1] == '.')) m--;
        if (textW(fid, s, m) + ew <= maxW) { mcpy(ellBuf, s, m); mcpy(ellBuf + m, "\xE2\x80\xA6", 3); ellBuf[m + 3] = 0; return ellBuf; }
    }
    ellBuf[0] = 0; return ellBuf;
}
static void drawTextFit(int fid, int x, int y, const char* s, Col c, int maxW) { drawText(fid, x, y, ellipsize(fid, s, -1, maxW), c); }

// Quebra em linhas; desenha se draw=true; retorna o número de linhas.
static int wrapText(int fid, int x, int y, const char* s, Col c, int maxW, int lineH, int maxLines, bool draw) {
    int lines = 0; const char* p = s;
    while (*p && lines < maxLines) {
        while (*p == ' ') p++;
        if (!*p) break;
        const char* start = p; const char* fit = 0; const char* q = p;
        for (;;) {
            const char* we = q; while (*we && *we != ' ') we++;
            if (textW(fid, start, (int)(we - start)) <= maxW) { fit = we; if (!*we) break; q = we + 1; }
            else break;
        }
        bool last = lines == maxLines - 1;
        if (!fit || (last && *fit)) {
            if (draw) drawText(fid, x, y + lines * lineH, ellipsize(fid, start, last ? -1 : (int)((fit ? fit : start + slen(start)) - start), maxW), c);
            lines++;
            if (!fit) { const char* we = start; while (*we && *we != ' ') we++; p = we; } else p = fit;
            if (last) break; continue;
        }
        if (draw) drawText(fid, x, y + lines * lineH, start, c, (int)(fit - start));
        lines++; p = fit;
    }
    return lines;
}

// ---------------------------------------------------------------- texto formatado
struct SB { char b[256]; int n; void clear() { n = 0; b[0] = 0; } SB& s(const char* t) { while (t && *t && n < 254) b[n++] = *t++; b[n] = 0; return *this; }
    SB& i(int v) { char t[16]; int k = 0; bool neg = v < 0; if (neg) v = -v; do { t[k++] = (char)('0' + v % 10); v /= 10; } while (v); if (neg) t[k++] = '-'; while (k) { if (n < 254) b[n++] = t[--k]; else --k; } b[n] = 0; return *this; } };
static SB sb, sb2;
static void fmtSize(SB& o, int mb) { if (mb >= 1000) { int t = (mb * 10 + 512) / 1024; o.i(t / 10).s(",").i(t % 10).s(" GB"); } else o.i(mb).s(" MB"); }

// ---------------------------------------------------------------- ícones dos botões
static void iconCross(int cx, int cy, int r, Col c) { ring((float)cx, (float)cy, (float)r, 2, c); float k = r * .42f; line(cx - k, cy - k, cx + k, cy + k, 2.2f, c); line(cx - k, cy + k, cx + k, cy - k, 2.2f, c); }
static void iconCircle(int cx, int cy, int r, Col c) { ring((float)cx, (float)cy, (float)r, 2, c); ring((float)cx, (float)cy, r * .46f, 2.2f, c); }
static void iconSquare(int cx, int cy, int r, Col c) { ring((float)cx, (float)cy, (float)r, 2, c); float k = r * .4f; strokeRound((int)(cx - k), (int)(cy - k), (int)(k * 2 + 1), (int)(k * 2 + 1), 1, 2.1f, c); }
static void iconTriangle(int cx, int cy, int r, Col c) { ring((float)cx, (float)cy, (float)r, 2, c); float k = r * .5f; float ax = (float)cx, ay = cy - k, bx = cx - k * .95f, by = cy + k * .6f, ex = cx + k * .95f; line(ax, ay, bx, by, 2.1f, c); line(bx, by, ex, by, 2.1f, c); line(ex, by, ax, ay, 2.1f, c); }
static int iconShoulder(int x, int cy, const char* t, Col c) { int w = textW(LF_B13, t) + 18; strokeRound(x, cy - 13, w, 26, 7, 2, c); drawText(LF_B13, x + 9, textYCenter(LF_B13, cy - 13, 26), t, c); return w; }
static void iconOptions(int cx, int cy, Col c) { for (int i = -1; i <= 1; i++) line(cx - 10.f, cy + i * 6.f, cx + 10.f, cy + i * 6.f, 2.2f, c); }
static void iconDownload(int cx, int cy, int s, Col c) { float k = s * .5f; line((float)cx, cy - k, (float)cx, cy + k * .35f, 2, c); line(cx - k * .5f, cy - k * .1f, (float)cx, cy + k * .4f, 2, c); line(cx + k * .5f, cy - k * .1f, (float)cx, cy + k * .4f, 2, c); line(cx - k * .8f, cy + k * .85f, cx + k * .8f, cy + k * .85f, 2, c); }
static void iconClock(int cx, int cy, int s, Col c) { ring((float)cx, (float)cy, s * .5f, 1.8f, c); line((float)cx, (float)cy, (float)cx, cy - s * .3f, 1.8f, c); line((float)cx, (float)cy, cx + s * .22f, (float)cy, 1.8f, c); }
static void iconSearch(int cx, int cy, int s, Col c) { ring(cx - s * .1f, cy - s * .1f, s * .36f, 2, c); line(cx + s * .17f, cy + s * .17f, cx + s * .45f, cy + s * .45f, 2.4f, c); }
static void iconCheck(int cx, int cy, int s, Col c) { line(cx - s * .4f, (float)cy, cx - s * .1f, cy + s * .3f, 2.4f, c); line(cx - s * .1f, cy + s * .3f, cx + s * .45f, cy - s * .35f, 2.4f, c); }
static void iconSort(int cx, int cy, Col c) { line(cx - 8.f, cy - 6.f, cx + 8.f, cy - 6.f, 2, c); line(cx - 8.f, (float)cy, cx + 4.f, (float)cy, 2, c); line(cx - 8.f, cy + 6.f, (float)cx, cy + 6.f, 2, c); }

// ---------------------------------------------------------------- catálogo
// Plataformas fixas (catálogo) + uma por console da biblioteca de jogos: PL_RETRO0 + sys. Os consoles são
// registrados pelo app (lume_register_system); assim a lista de emuladores fica numa tabela só.
enum { PL_PS4, PL_PS3, PL_PS2, PL_PS1, PL_PSP, PL_HB, PL_EMU, PL_RETRO0 };
#define PL_COUNT (PL_RETRO0 + LUME_SYS_MAX)
static const char* PL_LABEL[PL_COUNT] = {"PS4", "PS3", "PS2", "PLAYSTATION", "PSP", "HOMEBREW", "EMULADOR"};
static const char* PL_NAME[PL_COUNT] = {"PS4", "PS3", "PS2", "PlayStation", "PSP", "Homebrew", "Emulador"};
static const char* PL_SHORT[PL_COUNT] = {"PS4", "PS3", "PS2", "PS1", "PSP", "HB", "EMU"}; // selo compacto dos cards
static u32 plRgb[PL_COUNT];
// console (sys) -> plataforma; nSys = quantos o app registrou
static int SYS_PL[LUME_SYS_MAX]; static int nSys = 0;
static const char* SYS_FOLDER[LUME_SYS_MAX]; static const char* SYS_CORE[LUME_SYS_MAX];
static const char* SYS_SUB[LUME_SYS_MAX];               // "Nintendo · 1990" (lume_system_info)
static Img sysArt[LUME_SYS_MAX], sysArtFit[LUME_SYS_MAX]; // foto do console (sem fundo) e a cópia no tamanho do card
static Col plColor(int p) {
    switch (p) { case PL_PS4: return C_CYAN; case PL_PS3: return rgba(96, 150, 255); case PL_PS2: return rgba(168, 128, 255);
        case PL_PS1: return rgba(255, 188, 84); case PL_PSP: return rgba(255, 132, 196); case PL_HB: return C_PINK; case PL_EMU: return C_GREEN;
        default: break; }
    if (p >= 0 && p < PL_COUNT && plRgb[p]) { u32 v = plRgb[p]; return rgba((int)(v >> 16) & 255, (int)(v >> 8) & 255, (int)v & 255); }
    return rgba(255, 210, 70);
}
// rom = jogo da biblioteca (já está no PS4); romDl = item de lista de ROMs (vai para a fila de ROMs; file = nome a gravar).
struct Game { const char *title, *genre, *players, *cover, *desc, *sourceUrl, *coverUrl, *titleId, *path, *file; char key[24]; int plat, sizeMB, sizeKB, year, sys; Img full, thumb, qs, qb; bool hasCover, rom, romDl, comp;
    unsigned long long grupo; bool capaPropria, avulso; };   // grupo: juntado pela pessoa no Desktop; avulso: está na fila, mas saiu da lista
static bool isNetGame(const Game& g) { return g.rom && g.path && g.path[0] == 'h' && g.path[1] == 't' && g.path[2] == 't' && g.path[3] == 'p'; }
static void fmtGameSize(SB& o, const Game& g) { if ((g.rom || g.romDl) && g.sizeKB > 0 && g.sizeKB < 1024) o.i(g.sizeKB < 1 ? 1 : g.sizeKB).s(" KB"); else fmtSize(o, g.sizeMB); }
static Game* games = 0; static int nGames = 0;
// 2.3.7: "gerações" — mudam quando o catálogo, as ROMs carregadas, a fila ou a contagem por console mudam.
// Contadores do topo, "já baixado" e a ordem por título são refeitos só quando uma delas muda (antes, a
// cada quadro desenhado ou a cada troca de aba/seção).
static unsigned catGen = 1, romGen = 1, queueGen = 1, sysGen = 1;

static bool streq(const char* a, const char* b) { while (*a && *b) { char x = *a++, y = *b++; if (x >= 'a' && x <= 'z') x -= 32; if (y >= 'a' && y <= 'z') y -= 32; if (x != y) return false; } return !*a && !*b; }
static bool sameTitleId(const char* a, const char* b) {
    // Archive usa CUSAxxxxx; a lista Fast costuma usar CUSAxxxxx_00.
    // Compare somente a parte de produto, ignorando o sufixo de edição.
    if (!a || !b || !*a || !*b) return false;
    while (*a && *b && *a != '_' && *b != '_') {
        char x = *a++, y = *b++; if (x >= 'a' && x <= 'z') x -= 32; if (y >= 'a' && y <= 'z') y -= 32;
        if (x != y) return false;
    }
    return (*a == 0 || *a == '_') && (*b == 0 || *b == '_');
}
// A lista Fast não traz cover_url. O catálogo Archive usa um ícone estável por
// Title ID; usar o mesmo caminho como fallback permite sincronizar as capas
// existentes sem duplicar arquivos. Se o ícone não existir, a tarefa falha
// silenciosamente e volta a ser tentada na próxima sincronização.
static void fastCoverUrl(const char* titleId, char* out, int n) {
    if (!out || n < 1) return;
    out[0] = 0;
    if (!titleId || !*titleId) return;
    char id[64]; int k = 0;
    for (const char* p = titleId; *p && *p != '_' && k < (int)sizeof(id) - 1; p++) {
        char c = *p;
        if (!((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9'))) return;
        id[k++] = c;
    }
    id[k] = 0;
    if (k < 8) return;
    snprintf(out, n, "https://dn710101.ca.archive.org/0/items/ps4-fpkg-collection-english-icons/%s.png", id);
}
static int atoi_(const char* s) { int v = 0; while (*s == ' ') s++; while (*s >= '0' && *s <= '9') v = v * 10 + (*s++ - '0'); return v; }

// ---------------------------------------------------------------- estado da interface
// Loja = catálogo para baixar; Games = jogos/apps já disponíveis; ROMs e Emuladores
// ficam separados para não misturar itens instaláveis com a biblioteca retro.
enum { TAB_HOME, TAB_CONTENT, TAB_ROMS, TAB_LIB, TAB_DOWNLOADS, TAB_SETTINGS, TAB_COMM, TAB_COUNT };   // TAB_COMM: Comunidade (só no Bartop por enquanto)
#define TAB_GAMES TAB_HOME   // o código do catálogo usa TAB_GAMES
#ifdef LUME_LINUX
// Bartop (PC com Linux): não instala PKG de PS4. A loja é a de ROMs (a mesma lista do Lume Desktop), e não há "Games".
static const char* TAB_NAME[TAB_COUNT] = {"Loja PS4", "Games", "Loja", "Emuladores", "Downloads", "Configurações", "Comunidade"};
#define LUME_TAB_INICIAL TAB_ROMS
static const bool LOJA_ROMS = true;    // esta aba mostra as ROMs para baixar (lista do dono); as já baixadas ficam em Emuladores
#else
static const char* TAB_NAME[TAB_COUNT] = {"Loja", "Games", "ROMs", "Emuladores", "Downloads", "Configurações", "Comunidade"};
#define LUME_TAB_INICIAL TAB_HOME
static const bool LOJA_ROMS = false;   // no PS4, a aba ROMs é a biblioteca já baixada
#endif
#if LUME_CLEAN_BUILD
static const int NAV_TABS[] = {TAB_HOME, TAB_LIB, TAB_SETTINGS};
static const int NAV_TAB_COUNT = sizeof(NAV_TABS) / sizeof(NAV_TABS[0]);
static int navTabAt(int p) { return NAV_TABS[(p % NAV_TAB_COUNT + NAV_TAB_COUNT) % NAV_TAB_COUNT]; }
static int navTabPos(int t) { for (int i = 0; i < NAV_TAB_COUNT; i++) if (NAV_TABS[i] == t) return i; return 0; }
static int navTabStep(int t, int delta) { return navTabAt(navTabPos(t) + delta); }
static int normalizeTab(int t) { return navTabPos(t) >= 0 && (t == TAB_HOME || t == TAB_LIB || t == TAB_SETTINGS) ? t : TAB_HOME; }
#else
// 2.3.0: ordem do cabeçalho fixo (só L1/R1 andam nele): Loja, Games, ROMs, Downloads, Emuladores, Configurações
#ifdef LUME_LINUX
static const int NAV_TABS[] = {TAB_ROMS, TAB_DOWNLOADS, TAB_LIB, TAB_COMM, TAB_SETTINGS};
#else
static const int NAV_TABS[] = {TAB_HOME, TAB_CONTENT, TAB_ROMS, TAB_DOWNLOADS, TAB_LIB, TAB_SETTINGS};
#endif
static const int NAV_TAB_COUNT = sizeof(NAV_TABS) / sizeof(NAV_TABS[0]);
static int navTabAt(int p) { return NAV_TABS[(p % NAV_TAB_COUNT + NAV_TAB_COUNT) % NAV_TAB_COUNT]; }
static int navTabPos(int t) { for (int i = 0; i < NAV_TAB_COUNT; i++) if (NAV_TABS[i] == t) return i; return 0; }
static int navTabStep(int t, int delta) { return navTabAt(navTabPos(t) + delta); }
#ifdef LUME_LINUX
static int normalizeTab(int t) { for (int i = 0; i < NAV_TAB_COUNT; i++) if (NAV_TABS[i] == t) return t; return TAB_ROMS; }
#else
static int normalizeTab(int t) { return (t >= 0 && t < TAB_COUNT) ? t : TAB_HOME; }
#endif
#endif
static inline bool isGridTab(int t) { return t == TAB_LIB || t == TAB_HOME || t == TAB_ROMS || t == TAB_CONTENT; }
// Loja, Games e ROMs: barra A–Z na lateral (L2/R2 pulam de letra) e fileira de seções/ordenação em cima.
static inline bool railTab(int t) { return t == TAB_HOME || t == TAB_ROMS || t == TAB_CONTENT; }
static char searchQ[128] = "";        // busca por nome (Loja e Games)
static char romHint[300] = "Coloque seus backups em /data/lume/roms/<console> e abra o Lume de novo.";

// Aba Emuladores: nível 0 = os consoles (um card por emulador); nível 1 = os jogos de um console.
static int libLevel = 0, libSys = 0, conSel = 0;
static int conList[LUME_SYS_MAX], nCon = 0, sysCount[LUME_SYS_MAX];
// Modo emulador: a aba Emuladores ocupa a tela toda (sem a barra de abas nem a fila da Loja).
// Biblioteca sob demanda (libLazy, ligada por lume_set_system_count): os cards mostram a contagem do app
// (sysTotal) e só os jogos do console aberto ficam no catálogo; conLoading = esperando lume_console_loaded.
static bool libLazy = false, conLoading = false;
static int sysTotal[LUME_SYS_MAX];

// Configurações editáveis (salvas pelo app com lume_settings_dump / lidas com lume_settings_load).
static const char* const CH_NOSIM[] = {"Não", "Sim"};
static const char* const CH_SMOOTH[] = {"Desligada", "Ligada", "Nítida suave"};
static const char* const CH_SCALE[] = {"Proporção original", "Pixels inteiros", "Esticar na tela"};
static const char* const CH_SCAN[] = {"Desligado", "Leve", "Forte"};
static const char* const CH_GRID[] = {"Pequeno", "Médio", "Grande"};
static const char* const CH_ZIP[] = {"Só quando precisar", "Sempre", "Nunca"};
static const char* const CH_HUD[] = {"Desligado", "FPS", "FPS e temperatura"};
#ifdef LUME_LINUX
// Bartop (2026-12): som, resolução e formato da tela. Mudar qualquer um reabre o Lume (main.cpp, lume_linux_aplicar).
static const char* const CH_SOM[] = {"P2 (placa-mãe)", "HDMI (TV)"};
static const char* const CH_RES[] = {"Automática", "1920x1080", "1600x900", "1366x768", "1360x768", "1280x1024", "1280x720", "1024x768", "800x600"};
static const char* const CH_FORMATO[] = {"Automático", "Esticar na tela toda"};
static const char* const CH_LIGA[] = {"Desligado", "Ligado"};
#endif
#ifdef LUME_LINUX
#define LUME_LINUX_OU(linux, ps4) linux
#else
#define LUME_LINUX_OU(linux, ps4) ps4
#endif
struct Setting { const char* key; const char* label; const char* help; const char* const* ch; int n; int value; };
static Setting SETTINGS[] = {
    {"grid", "Tamanho dos ícones", "Pequeno mostra mais jogos por tela; grande mostra as capas maiores.", CH_GRID, 3, 0},
    {"emu_empty", "Mostrar emuladores sem jogos", "Mostra todos os consoles na aba Emuladores, mesmo os que ainda não têm jogos.", CH_NOSIM, 2, 1},
    {"smooth", "Suavização da imagem (anti-serrilhado)", "Ligada borra de leve. Nítida suave mantém o pixel nítido e só suaviza as bordas (bom com Proporção original).", CH_SMOOTH, 3, 0},
    {"scale", "Tamanho da imagem", "Pixels inteiros: todos os pixels do mesmo tamanho, sem tremido ao rolar a tela (recomendado).", CH_SCALE, 3, 1},
    {"scanlines", "Efeito de TV antiga (scanlines)", "Linhas escuras finas, como numa TV de tubo.", CH_SCAN, 3, 0},
    {"zip_rom", "Extrair .zip das ROMs baixadas", "Só quando precisar: extrai quando o emulador não abre .zip (discos de PS1, Mega CD...). Fliperama nunca é extraído.", CH_ZIP, 3, 0},
    {"hud", "Contador na tela durante o jogo", "Mostra no canto os quadros por segundo do jogo e da TV e, se quiser, a temperatura da CPU e do chip do PS4. Também muda pelo menu de pausa.", CH_HUD, 3, 0},
#ifdef LUME_LINUX
    {"som", "Saída de som", "P2 é a saída verde da placa-mãe (caixas de som ou receiver). HDMI manda o som pela TV. O Lume reabre para trocar.", CH_SOM, 2, 0},
    {"tela_res", "Resolução da tela", "Automática acompanha o monitor. Se ele não aceitar a escolhida, volta à automática. O Lume reabre.", CH_RES, 9, 0},
    {"tela_formato", "Formato do menu na tela", "Automático usa o menu 4:3 ou 16:9 conforme a tela, sem deformar. Esticar tira as faixas que sobrarem.", CH_FORMATO, 2, 0},
    {"remoto", "Acesso remoto pelo computador", "No computador, abra Conectar Bartop e autorize aqui na TV. Desligar esquece os autorizados.", CH_LIGA, 2, 1},
#endif
};
static const int NSET = sizeof(SETTINGS) / sizeof(SETTINGS[0]);
static int setSel = 0; static bool settingsDirty = false;
// Conta Lume e nuvem: linhas de ação depois das opções (setSel = NSET + i).
#if LUME_CLEAN_BUILD
#define NCLOUD 4
static const char* const CLOUD_LABEL[NCLOUD] = {"Conta Lume / Archive", "Sincronizar saves agora", "Copiar saves para o pendrive", "Atualizações do Lume"};
static const char* const CLOUD_HELP[NCLOUD] = {
    "Cruz abre a conta Lume pelo QR code. O login do Internet Archive é feito no Desktop: Configurações > Internet Archive > Entrar, usando a mesma conta Lume; o PS4 usa essa sessão pelo relay e nunca pede a senha do Archive.",
    "Envia e baixa os saves agora. O Lume também sincroniza sozinho ao abrir e ao sair de cada jogo.",
    "Copia /data/lume/saves e /data/lume/states para lume/backup-saves no pendrive (cópia de segurança).",
    "O Lume procura versão nova sozinho ao abrir e baixa em segundo plano, conferindo a assinatura. Cruz procura agora ou instala a versão já baixada. Sem FTP."};
static char cloudVal[NCLOUD][160] = {"Não conectada", "Conecte a conta primeiro", "Cruz copia", "Procurando…"};
#else
#define NCLOUD 5
static const char* const CLOUD_LABEL[NCLOUD] = {"Conta Lume / Archive", "Sincronizar saves agora", "Copiar saves para o pendrive", "Listas de ROMs", "Atualizações do Lume"};
static const char* const CLOUD_HELP[NCLOUD] = {
    "Cruz abre a conta Lume pelo QR code. O login do Internet Archive é feito no Desktop: Configurações > Internet Archive > Entrar, usando a mesma conta Lume; o PS4 usa essa sessão pelo relay e nunca pede a senha do Archive.",
    "Envia e baixa os saves agora. O Lume também sincroniza sozinho ao abrir e ao sair de cada jogo.",
    "Copia /data/lume/saves e /data/lume/states para lume/backup-saves no pendrive (cópia de segurança).",
    "Cruz abre o teclado para colar o link de uma lista de ROMs (JSON). Ela fica em listas-roms.txt e aparece ao abrir o Lume de novo.",
    "O Lume procura versão nova sozinho ao abrir e baixa em segundo plano, conferindo a assinatura. Cruz procura agora ou instala a versão já baixada. Sem FTP."};
static char cloudVal[NCLOUD][160] = {"Não conectada", "Conecte a conta primeiro", "Cruz copia", "Cruz adiciona um link", "Procurando…"};
#endif
// 2.4.0: a coluna da direita começa com "Seu perfil" (linha 0); as linhas da nuvem vêm depois (linha r = nuvem r - 1).
#ifdef LUME_LINUX
#define NROWR (NCLOUD + 4)   // Bartop: as três últimas linhas são Controles sem fio, Wi-Fi e Reiniciar ou desligar
#else
#define NROWR (NCLOUD + 1)
#endif
static const char* const PROFILE_HELP = "Cruz escolhe o seu avatar (o mesmo do Lume no computador). Apelido, idade e bio você muda no Lume do computador.";
// Número que o app espera em LUME_ACT_CLOUD para cada linha da nuvem (ver lume_core.h). Na versão completa a
// linha "Atualizações do Lume" é a 4ª, mas o app espera 5 (4 é "não perguntar de novo" do convite da conta):
// antes da 2.4.0 a linha Atualizações caía no "não perguntar" e não procurava a versão nova.
static int cloudGameOf(int row) { return (!LUME_CLEAN_BUILD && row == 4) ? 5 : row; }
static int (*romResolver)(const char*, const char*) = 0;   // lume_set_rom_resolver (main.cpp -> lume_retro_sys_for)
static int lastFeedSkipped = 0;                            // itens da última lista de ROMs sem console reconhecido
static char contaAjuda[600] = "";   // Configurações > Conta: qual conta e como está a lista (lume_conta_ajuda)
static bool pairOn = false; static char pairCode[16] = "", pairUrl[200] = "", pairStatus[200] = "";
static u8 pairQr[177 * 177]; static int pairQrN = 0;
// Convite "entre ou crie sua conta Lume" (lume_account_prompt). acctBtn: 0 entrar/criar, 1 agora não.
static bool acctOn = false; static int acctBtn = 0;
// Janela "Atualização pronta: Instalar agora" (lume_update_prompt). updBtn: 0 instalar, 1 depois.
static bool updOn = false; static int updBtn = 0; static char updVer[32] = "", updNotes[620] = "";
#ifdef LUME_LINUX
static bool updReinicia = false; static char bartopVer[32] = "0.0.0";
static char ctlLinha[40] = "Parear";           // texto da opção Controles sem fio
static char wifiLinha[160] = "Procurando…";   // texto da opção Wi-Fi (lume_wifi_ui_linha)
static bool remOn = false; static int remBtn = 1; static char remNome[64] = "", remCod[8] = "";   // acesso remoto (lume_remote_prompt)
#endif
static int setIdx(const char* k) { for (int i = 0; i < NSET; i++) { const char *a = SETTINGS[i].key, *b = k; while (*a && *a == *b) { a++; b++; } if (!*a && !*b) return i; } return -1; }
static int settingVal(const char* k) { int i = setIdx(k); return i < 0 ? 0 : SETTINGS[i].value; }
static void rebuildCons(); static int sysOfPlat(int p); static void openConsole(int s); static void closeConsole();
static int storeHomeRow();
enum { Z_NAV, Z_FILTER, Z_GRID, Z_LIST, Z_SECTION };   // Z_SECTION (2.4.0): Jogos / Homebrew e emuladores / ROMs da Loja
static int filt[PL_COUNT + 11] = {-1}; static int NFILTER = 1; // Home + tipos de pacote + plataformas que têm itens
// Início: dois filtros de grupo, quando o catálogo tem os dois tipos de item. PKG vai para a fila de PKG
// (/user/data/pkg); ROMs vão para a fila de ROMs (/data/lume/roms/<console>).
// 2.3.0: seções da Loja (Home = tudo, Jogos, Homebrew e emuladores; ROMs só quando há lista de ROMs).
enum { FILT_PKG = -2, FILT_ROM = -3, FILT_GAMES = -4, FILT_HBEMU = -5, FILT_BASE = -6, FILT_PATCH = -7, FILT_DLC = -8, FILT_DEMO = -9, FILT_UNKNOWN = -10, FILT_THEMES = -11, FILT_COMP = -12 };
static int tab = LUME_TAB_INICIAL;
static const char* filtName(int i, bool shortN) {
    if (i <= 0) return tab == TAB_HOME ? "Home" : "Todos"; int f = filt[i];
    if (f == FILT_PKG) return "PKG";
    if (f == FILT_ROM) return "ROMs";
    if (f == FILT_GAMES) return "Jogos";
    if (f == FILT_HBEMU) return shortN ? "Homebrew e emus" : "Homebrew e emuladores";
    if (f == FILT_BASE) return shortN ? "Base" : "Jogos base";
    if (f == FILT_PATCH) return "Patches";
    if (f == FILT_DLC) return "DLC";
    if (f == FILT_DEMO) return "Demos";
    if (f == FILT_UNKNOWN) return shortN ? "Sem tipo" : "Tipo não confirmado";
    if (f == FILT_THEMES) return "Temas";
    if (f == FILT_COMP) return "Compactados";
    if (f == PL_EMU) return shortN ? "EMU" : "Emuladores";
    return shortN ? PL_SHORT[f] : PL_NAME[f];
}
static const char* filtLabel(int i) {
    int f = filt[i];
    if (f == FILT_PKG) return "JOGOS E APPS (PKG)"; if (f == FILT_ROM) return "ROMS PARA OS EMULADORES";
    if (f == FILT_GAMES) return "JOGOS"; if (f == FILT_HBEMU) return "HOMEBREW E EMULADORES";
    if (f == FILT_BASE) return "JOGOS BASE"; if (f == FILT_PATCH) return "PATCHES E ATUALIZAÇÕES";
    if (f == FILT_DLC) return "DLC";
    if (f == FILT_DEMO) return "DEMOS E TRIALS"; if (f == FILT_UNKNOWN) return "TIPO NÃO CONFIRMADO";
    if (f == FILT_THEMES) return "TEMAS";
    if (f == FILT_COMP) return "COMPACTADOS (EXTRAI NO PS4)";
    if (f == PL_EMU) return "EMULADORES";
    return PL_LABEL[f];
}
static bool filtMatch(int f, const Game& g) {
    // 2.5.0: compactado só aparece na seção Compactados (nunca misturado com os PKG)
    if (f == FILT_COMP) return g.comp;
    if (g.comp) return false;
    if (f == FILT_PKG) return !g.romDl; if (f == FILT_ROM) return g.romDl;
    // 2.4.0 (igual ao desktop 2.5.0): Jogos = jogos, DLC, patches e demos; temas vão para Homebrew e emuladores
    if (f == FILT_GAMES) return !g.romDl && g.plat != PL_HB && g.plat != PL_EMU && !streq(g.genre ? g.genre : "", "Tema");
    if (f == FILT_HBEMU) return !g.romDl && (g.plat == PL_HB || g.plat == PL_EMU || streq(g.genre ? g.genre : "", "Tema"));
    if (f == FILT_THEMES) return !g.romDl && streq(g.genre ? g.genre : "", "Tema");
    if (f == FILT_BASE || f == FILT_PATCH || f == FILT_DLC || f == FILT_DEMO || f == FILT_UNKNOWN) {
        if (g.romDl || g.plat == PL_HB || g.plat == PL_EMU) return false;
        const char* k = g.genre ? g.genre : "";
        if (f == FILT_PATCH) return streq(k, "Patch");
        if (f == FILT_DLC) return streq(k, "DLC");
        if (f == FILT_DEMO) return streq(k, "Demo");
        if (f == FILT_UNKNOWN) return streq(k, "Tipo não confirmado");
        return streq(k, "Jogo base");
    }
    return g.plat == f;
}
static Col plColor(int p);
static Col filtColor(int i) {
    int f = filt[i];
    if (f == FILT_PKG || f == FILT_GAMES || f == FILT_BASE) return C_CYAN;
    if (f == FILT_ROM) return C_GREEN;
    if (f == FILT_PATCH) return rgba(180, 140, 255);
    if (f == FILT_DLC || f == FILT_HBEMU) return C_PINK;
    if (f == FILT_DEMO) return rgba(255, 186, 70);
    if (f == FILT_THEMES) return rgba(255, 120, 190);
    if (f == FILT_COMP) return rgba(255, 190, 90);
    if (f == FILT_UNKNOWN) return C_MUTED;
    return plColor(f);
}
// Ordenação (fileira de cima). A–Z é o padrão: a barra de letras e L2/R2 usam a ordem alfabética.
#define NSORT 5
static const char* SORT_NAME[NSORT] = {"A\xE2\x80\x93Z", "Z\xE2\x80\x93" "A", "Mais novos", "Maior tamanho", "Ordem da lista"};

static int zone = Z_GRID, filterSel = 0, rowSel = 0, sortMode = 0;
// Barra A–Z: 0 = "#" (números e símbolos), 1..26 = A..Z. letterFirst = primeira posição em vis[] de cada letra.
static unsigned char visLetter[LUME_GAME_CAP]; static int letterFirst[27];
static int letterFlashMs = 0, letterFlash = 0;        // letra grande que aparece um instante ao pular com L2/R2
// Teclado de busca do próprio Lume (Quadrado). kbRow/kbCol = tecla em foco; a busca filtra enquanto digita.
static bool kbOn = false; static int kbRow = 1, kbCol = 0; static char kbBefore[128];
// ROMs (biblioteca sob demanda): o console da aba ROMs fica carregado só enquanto ela está aberta.
static int romSys = -1; static bool romLoading = false;
static int romPlat = -1;               // console que a pessoa escolheu nos botões: a ordem deles muda com a quantidade de jogos
static int lojaCount[LUME_SYS_MAX];    // Loja do Bartop: itens para baixar de cada console
static int tabSel[TAB_COUNT], tabFilter[TAB_COUNT];   // posição salva de cada aba de grade
static int vis[LUME_GAME_CAP], nVis = 0, sel = 0, scrollRow = 0;
static bool modal = false; static int modalBtn = 0;
// Duplicatas do feed Fast (CUSA/região/edição) usam um único card e
// continuam disponíveis como opções na janela de detalhes.
static int modalRep = -1, modalOpt = 0;
static char toastMsg[200]; static int toastMs = 0;
static bool dirty = true;
static Img logo = {0, 0, 0};
static Img focusImg = {0, 0, 0}, sideImg = {0, 0, 0}, modalImg = {0, 0, 0}, homeImg[8];
static int focusFor = -1, sideFor = -1, modalFor = -1, homeFor[8];
static bool held[LB_COUNT]; static int holdMs[LB_COUNT];
static int syncMode = 0, syncDone = 0, syncTotal = 0, syncFailed = 0, syncReq = 0; // capas (ver lume_sync_state)
static char syncStatus[160];
static int nowMs = 0, lastDirBtn = -1, lastDirMs = -1000; // proteção contra direção dupla
// 2.3.7: mudanças que vêm de segundo plano (contador de capas, % de download) não redesenham a tela
// inteira a cada passo: marcam bgDirty e a tela é refeita no máximo a cada 0,25 s (Downloads) ou 0,5 s.
static bool bgDirty = false; static int bgLastMs = 0;

// Fila de downloads: o estado vem do app (main.cpp) por lume_dl_set; a interface só pede ações.
struct QItem { int game; float prog; int state; float speed; int eta; bool onDisk; char note[300]; };
static QItem queue[256]; static int nQueue = 0;
static int actQ[64][2]; static int nAct = 0;                 // pedidos de ação para o app: {ação, jogo}
static int dlSel = 0, dlScroll = 0;                          // foco na aba Downloads
static bool actMenu = false; static int actSel = 0, actGame = -1, actOpts[4], nActOpts = 0; // menu de ações

// Layout: 1920x1080; no Bartop com tela 4:3 a altura é a mesma e a largura é 1440 (estreita()).
static bool estreita() { return SW < 1700; }
static int SX = 1512;                                   // painel "Selecionado": acompanha a borda direita (lume_init)
static const int M = 64, TOP_H = 96, FOOT_Y = 1016;
static const int GY = 270, GAP = 12;
static int GX = 64;                                     // 124 nas abas com a barra A–Z (ela fica em x = 64)
static const int RAIL_X = 18, RAIL_W = 42;   // 2.3.1: na beira esquerda, com folga até a grade
static int CW = 131, CH = 175, COLS = 10, ROWS = 4;   // muda com "Tamanho dos ícones" (applyGrid)
static void applyGrid() {
    int v = settingVal("grid"), cols = v == 2 ? 6 : (v == 1 ? 8 : 10); if (estreita()) cols = v == 2 ? 4 : (v == 1 ? 5 : 7);
    bool rail = railTab(tab); GX = rail ? RAIL_X + RAIL_W + 30 : 64;
    int gw = (rail ? SX - 94 - (GX - 64) : SX - 64);   // com a barra: a grade termina antes do painel "Selecionado"
    if (cols == 10 && !rail) { CW = 131; CH = 175; } else { CW = (gw - (cols - 1) * GAP) / cols; CH = CW * 4 / 3; }
    COLS = cols; ROWS = (1016 - 8 - GY + GAP) / (CH + GAP); if (ROWS < 1) ROWS = 1;
    focusFor = -1; dirty = true;
}
static const int SY = 118, SWD = 344, SHT = 886;

static void toast(const char* a, const char* b = 0) { SB t; t.clear(); t.s(a); if (b) t.s(b); mcpy(toastMsg, t.b, t.n + 1); toastMs = 2600; }

static int queueFind(int g) { for (int i = 0; i < nQueue; i++) if (queue[i].game == g) return i; return -1; }
static bool dlBusy(int s) { return s == LUME_DL_DOWNLOADING || s == LUME_DL_QUEUED || s == LUME_DL_INSTALLING; }
static int queueActive() { int n = 0; for (int i = 0; i < nQueue; i++) if (dlBusy(queue[i].state)) n++; return n; }
static void pushAction(int act, int g) { if (nAct < 64 && g >= 0) { actQ[nAct][0] = act; actQ[nAct][1] = g; nAct++; } }

static const char* dlLabel(int s) {
    switch (s) { case LUME_DL_DOWNLOADING: return "Baixando"; case LUME_DL_QUEUED: return "Na fila"; case LUME_DL_DONE: return "Baixado";
        case LUME_DL_INSTALLING: return "Instalando"; case LUME_DL_INSTALLED: return "Instalado"; case LUME_DL_FAILED: return "Falhou"; case LUME_DL_PAUSED: return "Pausado"; default: return "PKG excluído"; }
}
static Col dlColor(int s) {
    switch (s) { case LUME_DL_DOWNLOADING: return C_CYAN; case LUME_DL_QUEUED: return C_MUTED; case LUME_DL_DONE: return C_GREEN;
        case LUME_DL_INSTALLING: return rgba(168, 128, 255); case LUME_DL_INSTALLED: return C_GREEN; case LUME_DL_FAILED: return rgba(255, 96, 128); case LUME_DL_PAUSED: return rgba(255, 225, 86, 255); default: return C_DIM; }
}
// Mesmo texto, mas para um item da fila (ROM: "Pronto para jogar" / "Arquivo excluído"; "Extraindo" vem na nota).
static const char* dlLabelFor(int g, int s) {
    if (g >= 0 && g < nGames && games[g].romDl) { if (s == LUME_DL_DONE) return "Pronto para jogar"; if (s == LUME_DL_DELETED) return "Arquivo excluído"; }
    return dlLabel(s);
}

// Ação principal de um item (botão da janela de detalhes e Triângulo).
static int primaryAction(int g) {
    if (g >= 0 && g < nGames && games[g].rom) return LUME_ACT_PLAY;
    int q = queueFind(g); if (q < 0) return LUME_ACT_DOWNLOAD;
    bool romDl = g >= 0 && g < nGames && games[g].romDl;
    switch (queue[q].state) {
        case LUME_DL_DOWNLOADING: return LUME_ACT_PAUSE;
        case LUME_DL_QUEUED: return LUME_ACT_CANCEL;
        case LUME_DL_PAUSED: return LUME_ACT_RESUME;
        case LUME_DL_DONE: return romDl ? LUME_ACT_PLAY : LUME_ACT_INSTALL;  // ROM: o app acha o jogo na biblioteca
        case LUME_DL_FAILED: case LUME_DL_DELETED: return LUME_ACT_RETRY;
        case LUME_DL_INSTALLED: return (games[g].titleId && games[g].titleId[0]) ? LUME_ACT_LAUNCH : LUME_ACT_NONE;
        default: return LUME_ACT_NONE;
    }
}
static const char* actionLabel(int a, int g) {
    int q = queueFind(g);
    switch (a) {
        case LUME_ACT_PLAY: return "Jogar"; case LUME_ACT_LAUNCH: return "Abrir";
        case LUME_ACT_DOWNLOAD: return "Baixar"; case LUME_ACT_CANCEL: return "Cancelar download"; case LUME_ACT_PAUSE: return "Pausar download"; case LUME_ACT_RESUME: return "Continuar download"; case LUME_ACT_INSTALL: return "Instalar";
        case LUME_ACT_DELETE_PKG: return (g >= 0 && g < nGames && games[g].romDl) ? "Excluir o arquivo" : "Excluir PKG da pasta";
        case LUME_ACT_FORGET: return "Remover do histórico";
        case LUME_ACT_RETRY: return q >= 0 && queue[q].state == LUME_DL_DELETED ? "Baixar de novo" : "Tentar de novo";
        default: return q >= 0 && queue[q].state == LUME_DL_INSTALLING ? "Instalando\xE2\x80\xA6" : (q >= 0 && queue[q].state == LUME_DL_INSTALLED ? "Instalado" : "Voltar");
    }
}
static void requestAction(int a, int g) {
    if (a == LUME_ACT_NONE || g < 0) return;
    pushAction(a, g);
    switch (a) {
        case LUME_ACT_PLAY: modal = false; break;
        case LUME_ACT_LAUNCH: modal = false; toast("Abrindo ", games[g].title); break;
        case LUME_ACT_DOWNLOAD: case LUME_ACT_RETRY: toast(games[g].title, " entrou na fila de download"); break;
        case LUME_ACT_CANCEL: toast("Download cancelado: ", games[g].title); break;
        case LUME_ACT_PAUSE: toast("Download pausado: ", games[g].title); break;
        case LUME_ACT_RESUME: toast("Download retomado: ", games[g].title); break;
        case LUME_ACT_INSTALL: toast("Instalando ", games[g].title); break;
        case LUME_ACT_DELETE_PKG: toast(games[g].romDl ? "Arquivo excluído: " : "PKG excluído: ", games[g].title); break;
        case LUME_ACT_FORGET: toast("Removido do histórico: ", games[g].title); break;
    }
}
static void openActionMenu(int g) {
    int q = queueFind(g); if (q < 0) return;
    const QItem& it = queue[q]; nActOpts = 0;
    switch (it.state) {
        case LUME_DL_DOWNLOADING: actOpts[nActOpts++] = LUME_ACT_PAUSE; actOpts[nActOpts++] = LUME_ACT_CANCEL; break;
        case LUME_DL_QUEUED: actOpts[nActOpts++] = LUME_ACT_CANCEL; break;
        case LUME_DL_PAUSED: actOpts[nActOpts++] = LUME_ACT_RESUME; actOpts[nActOpts++] = LUME_ACT_CANCEL; break;
        case LUME_DL_DONE: actOpts[nActOpts++] = games[g].romDl ? LUME_ACT_PLAY : LUME_ACT_INSTALL; actOpts[nActOpts++] = LUME_ACT_DELETE_PKG;
            if (games[g].romDl) actOpts[nActOpts++] = LUME_ACT_FORGET; break;
        case LUME_DL_INSTALLED: if (games[g].titleId && games[g].titleId[0]) actOpts[nActOpts++] = LUME_ACT_LAUNCH; if (it.onDisk) actOpts[nActOpts++] = LUME_ACT_DELETE_PKG; actOpts[nActOpts++] = LUME_ACT_FORGET; break;
        case LUME_DL_FAILED: case LUME_DL_DELETED: actOpts[nActOpts++] = LUME_ACT_RETRY; actOpts[nActOpts++] = LUME_ACT_FORGET; break;
        default: break;
    }
    actOpts[nActOpts++] = LUME_ACT_NONE; // Voltar
    actMenu = true; actSel = 0; actGame = g;
}

// Próximo caractere do título "dobrado": maiúsculo, sem acento (UTF-8 Latin-1: À..ÿ). 0 no fim.
static int foldNext(const u8*& p) {
    for (;;) {
        int c = *p; if (!c) return 0; p++;
        if (c >= 'a' && c <= 'z') return c - 32;
        if (c < 0x80) return c;
        if (c == 0xC3 && *p >= 0x80 && *p <= 0xBF) {
            int d = *p++ | 0x40; if (d >= 0xE0) d -= 0x20;   // minúscula -> maiúscula (à..þ -> À..Þ)
            if (d >= 0xC0 && d <= 0xC5) return 'A'; if (d == 0xC7) return 'C'; if (d >= 0xC8 && d <= 0xCB) return 'E';
            if (d >= 0xCC && d <= 0xCF) return 'I'; if (d == 0xD1) return 'N'; if ((d >= 0xD2 && d <= 0xD6) || d == 0xD8) return 'O';
            if (d >= 0xD9 && d <= 0xDC) return 'U'; if (d == 0xDD) return 'Y';
            return 0x7F;
        }
        while ((*p & 0xC0) == 0x80) p++;                         // outros caracteres: depois do Z
        return 0x7F;
    }
}
// Letra da barra A–Z: a primeira letra ou número do título (pula aspas, colchetes...). 0 = "#".
static int titleLetter(const char* t) {
    const u8* p = (const u8*)(t ? t : "");
    for (;;) { int c = foldNext(p); if (!c) return 0; if (c >= 'A' && c <= 'Z') return c - 'A' + 1; if ((c >= '0' && c <= '9') || c == 0x7F) return 0; }
}
static int cmpTitle(const char* a, const char* b) {
    const u8 *p = (const u8*)(a ? a : ""), *q = (const u8*)(b ? b : "");
    for (;;) { int x = foldNext(p), y = foldNext(q); if (x != y || !x) return x - y; }
}
static int gameSize(const Game& g) { return g.rom ? g.sizeKB : g.sizeMB * 1024; }
// Busca: o texto aparece em qualquer lugar do título, sem diferenciar maiúsculas nem acentos.
static bool searchMatch(const char* title, const char* q) {
    int qq[128], nq = 0; { const u8* p = (const u8*)q; int c; while (nq < 127 && (c = foldNext(p))) qq[nq++] = c; }
    if (!nq) return true;
    int tt[512], nt = 0; { const u8* p = (const u8*)(title ? title : ""); int c; while (nt < 512 && (c = foldNext(p))) tt[nt++] = c; }
    for (int s = 0; s + nq <= nt; s++) { int k = 0; while (k < nq && tt[s + k] == qq[k]) k++; if (k == nq) return true; }
    return false;
}
// 2.3.7: posição de cada título na ordem alfabética, calculada uma vez por catálogo (e uma vez por console
// de ROMs carregado). Títulos iguais têm a mesma chave. Ordenar uma aba passa a comparar dois números em vez
// de percorrer os dois títulos letra por letra (era o que pesava em cada L1/R1 e em cada troca de seção).
// Catálogo e ROMs nunca aparecem na mesma lista, então cada grupo tem as próprias chaves.
static int titleKey[LUME_GAME_CAP], keyIdx[LUME_GAME_CAP], keyTmp[LUME_GAME_CAP];
static unsigned keyCatGen = 0, keyRomGen = 0;
static int groupRep[LUME_GAME_CAP], groupNext[LUME_GAME_CAP], groupCount[LUME_GAME_CAP];
static unsigned groupCatGen = 0;
static unsigned char gameSource[LUME_GAME_CAP]; // origem do feed, independente do servidor de download
static void keyGroup(bool rom) {
    int n = 0;
    for (int i = 0; i < nGames && i < LUME_GAME_CAP; i++) if (games[i].rom == rom) keyIdx[n++] = i;
    for (int w = 1; w < n; w *= 2) {
        for (int lo = 0; lo < n; lo += 2 * w) {
            int mid = imin(lo + w, n), hi = imin(lo + 2 * w, n), i = lo, j = mid, k = lo;
            while (i < mid && j < hi) keyTmp[k++] = cmpTitle(games[keyIdx[j]].title, games[keyIdx[i]].title) < 0 ? keyIdx[j++] : keyIdx[i++];
            while (i < mid) keyTmp[k++] = keyIdx[i++];
            while (j < hi) keyTmp[k++] = keyIdx[j++];
        }
        for (int k = 0; k < n; k++) keyIdx[k] = keyTmp[k];
    }
    int key = 0;
    for (int k = 0; k < n; k++) { if (k > 0 && cmpTitle(games[keyIdx[k - 1]].title, games[keyIdx[k]].title) != 0) key++; titleKey[keyIdx[k]] = key; }
}
static void ensureTitleKeys() {
    if (keyCatGen != catGen) { keyGroup(false); keyCatGen = catGen; }
    if (keyRomGen != romGen) { keyGroup(true); keyRomGen = romGen; }
}
// Compara duas posições de vis[] (visLetter já preenchido). A–Z e Z–A agrupam por letra da barra.
static int cmpVis(int va, int vb, int la, int lb) {
    const Game &A = games[va], &B = games[vb];
    switch (sortMode) {
        case 1: if (la != lb) return lb - la; { int r = titleKey[vb] - titleKey[va]; return r ? r : va - vb; }
        case 2: if (A.year != B.year) return B.year - A.year; break;
        case 3: { int sa = gameSize(A), sbb = gameSize(B); if (sa != sbb) return sbb - sa; } break;
        case 4: return va - vb;
        default: if (la != lb) return la - lb; break;
    }
    int r = titleKey[va] - titleKey[vb]; return r ? r : va - vb;
}
// Ordenação estável por intercalação (rápida mesmo com listas de ROMs de milhares de itens).
static int sortTmp[LUME_GAME_CAP]; static unsigned char sortTmpL[LUME_GAME_CAP];
static void sortVis(int n) {
    ensureTitleKeys();
    for (int w = 1; w < n; w *= 2) {
        for (int lo = 0; lo < n; lo += 2 * w) {
            int mid = imin(lo + w, n), hi = imin(lo + 2 * w, n), i = lo, j = mid, k = lo;
            while (i < mid && j < hi) { if (cmpVis(vis[j], vis[i], visLetter[j], visLetter[i]) < 0) { sortTmp[k] = vis[j]; sortTmpL[k++] = visLetter[j++]; } else { sortTmp[k] = vis[i]; sortTmpL[k++] = visLetter[i++]; } }
            while (i < mid) { sortTmp[k] = vis[i]; sortTmpL[k++] = visLetter[i++]; }
            while (j < hi) { sortTmp[k] = vis[j]; sortTmpL[k++] = visLetter[j++]; }
        }
        for (int k = 0; k < n; k++) { vis[k] = sortTmp[k]; visLetter[k] = sortTmpL[k]; }
    }
}
static bool containsCI(const char* s, const char* w);
static bool groupWordIgnored(const char* s) {
    return containsCI(s, " dlc") || containsCI(s, "dlc ") || containsCI(s, "demo") ||
           containsCI(s, "trial") || containsCI(s, "beta") || containsCI(s, "soundtrack") ||
           containsCI(s, "season pass") || containsCI(s, "add-on") || containsCI(s, "addon");
}
static bool regionWord(const char* s, int n) {
    // Apenas marcadores de região isolados; palavras como WORLD em um título
    // normal não são removidas e, portanto, não causam agrupamentos indevidos.
    static const char* R[] = {"US", "USA", "EU", "EUR", "EUROPE", "PAL", "JP", "JPN", "JAPAN", "ASIA", "AS", "CHN", "CHINA", "KOR", "KOREA", "UK", "AUS", "WORLD", 0};
    for (int i = 0; R[i]; i++) { int k = 0; while (R[i][k] && k < n && R[i][k] == s[k]) k++; if (k == n && !R[i][k]) return true; }
    return false;
}
static int normalizeFastGroupTitle(const char* s, char* out, int cap) {
    int n = 0; const char* p = s ? s : "";
    while (*p && n < cap - 1) {
        if (*p == '(' || *p == '[') {
            char close = *p == '(' ? ')' : ']'; const char* q = p + 1; char tok[20]; int tn = 0;
            while (*q && *q != close && tn < (int)sizeof(tok) - 1) { unsigned char c = (unsigned char)*q++; if (c >= 'a' && c <= 'z') c = (unsigned char)(c - 32); if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) tok[tn++] = (char)c; }
            tok[tn] = 0;
            if (*q == close && regionWord(tok, tn)) { p = q + 1; continue; }
        }
        const u8* u = (const u8*)p; int c = foldNext(u); if (!c) break; p = (const char*)u;
        if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) out[n++] = (char)c;
    }
    out[n] = 0; return n;
}
static bool sameFastGroupTitle(const char* a, const char* b) {
    // Ignora caixa, pontuação e marcadores de região entre parênteses/colchetes:
    // “LittleBigPlanet3 (EU)” e “LittleBigPlanet3 (US)” viram um único card.
    char na[192], nb[192]; normalizeFastGroupTitle(a, na, sizeof(na)); normalizeFastGroupTitle(b, nb, sizeof(nb));
    int i = 0; while (na[i] && nb[i] && na[i] == nb[i]) i++; return na[i] == nb[i];
}
static const char* fastRegionLabel(const Game& g) {
    const char* t = g.title ? g.title : "";
    if (containsCI(t, "(EU)") || containsCI(t, "[EU]") || containsCI(t, "EUROPE")) return "Europa";
    if (containsCI(t, "(US)") || containsCI(t, "[US]") || containsCI(t, "USA")) return "Estados Unidos";
    if (containsCI(t, "(JP)") || containsCI(t, "[JP]") || containsCI(t, "JPN")) return "Japão";
    const char* u = g.sourceUrl ? g.sourceUrl : ""; const char* p = u;
    while (*p) {
        if (p[0] == 'E' && p[1] == 'P' && p[2] >= '0' && p[2] <= '9') return "Europa";
        if (p[0] == 'U' && p[1] == 'P' && p[2] >= '0' && p[2] <= '9') return "Estados Unidos";
        if (p[0] == 'J' && p[1] == 'P' && p[2] >= '0' && p[2] <= '9') return "Japão";
        if (p[0] == 'H' && p[1] == 'P' && p[2] >= '0' && p[2] <= '9') return "Ásia";
        p++;
    }
    return "Região";
}
static bool fastGroupEligible(int i) {
    if (i < 0 || i >= nGames || games[i].rom || games[i].romDl || gameSource[i] != 2) return false;
    if (!games[i].title || !*games[i].title) return false;
    if (groupWordIgnored(games[i].title) || (games[i].genre && groupWordIgnored(games[i].genre))) return false;
    return true;
}
// ---- 2.4.2: um card por CÓDIGO do jogo, juntando todas as fontes ----
// O mesmo jogo vindo do Archive, de torrent, do Fast, do Pegasus ou da lista de patches/DLCs
// vira UM card; cada arquivo continua como uma opção no detalhe (cima/baixo escolhe).
// A identidade é o código do título, nunca o nome:
//   PS4: CUSA12345, PLAS12345, PCJS12345...  (DLC/patch trazem o mesmo código no Content ID,
//        ex. EP0001-CUSA12345_00-..., e por isso se penduram no jogo base)
//   PS2/PS1: SLUS-20946, SLUS_209.46, SCES 50000...  -> SLUS20946
// Busca o código no titleId; se faltar, no nome, no arquivo e por fim no link.
// Itens sem código ficam como antes (um card cada; o Fast mantém a regra antiga por nome).
static inline int upc(int c) { return c >= 'a' && c <= 'z' ? c - 32 : c; }
static inline bool isAl(int c) { c = upc(c); return c >= 'A' && c <= 'Z'; }
static inline bool isDg(int c) { return c >= '0' && c <= '9'; }
static bool codePrefixOk(const char* p) {
    int a = upc(p[0]), b = upc(p[1]);
    if (a == 'C' && b == 'U' && upc(p[2]) == 'S' && upc(p[3]) == 'A') return true;   // CUSA (PS4)
    if ((a == 'P' || a == 'S') && (b == 'C' || b == 'L')) return true;                // PCxx/PLxx (PS4), SCxx/SLxx (PS2/PS1)
    return false;
}
// Devolve 0 se não achar; senão uma chave numérica única do código (letras + número).
static unsigned long long titleCodeIn(const char* s) {
    if (!s) return 0;
    for (const char* p = s; *p; p++) {
        // precisa começar uma "palavra" (aceita logo depois de %28/%20 de links codificados)
        if (p != s && (isAl(p[-1]) || isDg(p[-1])) && !(p - s >= 3 && p[-3] == '%')) continue;
        if (!(isAl(p[0]) && isAl(p[1]) && isAl(p[2]) && isAl(p[3]))) continue;
        if (!codePrefixOk(p)) continue;
        const char* q = p + 4;
        if (*q == '-' || *q == '_' || *q == ' ') q++;
        int num = 0, nd = 0;
        while (nd < 5 && isDg(*q)) { num = num * 10 + (*q - '0'); q++; nd++; if (nd == 3 && *q == '.' && isDg(q[1])) q++; }
        if (nd != 5 || isDg(*q)) continue;
        unsigned long long k = 0;
        for (int i = 0; i < 4; i++) k = k * 32 + (unsigned)(upc(p[i]) - 'A' + 1);
        return (k << 20) | (unsigned)num;
    }
    return 0;
}
static unsigned long long gameCode(const Game& g) {
    unsigned long long k = titleCodeIn(g.titleId);
    if (!k) k = titleCodeIn(g.title);
    if (!k) k = titleCodeIn(g.file);
    if (!k) k = titleCodeIn(g.sourceUrl);
    return k;
}
static bool codeGroupEligible(int i) {
    if (i < 0 || i >= nGames) return false;
    const Game& g = games[i];
    if (g.rom || g.avulso || g.plat == PL_HB || g.plat == PL_EMU || g.plat >= PL_RETRO0) return false;   // backups da biblioteca e homebrew ficam como estão
    return true;
}
// Ordem das opções dentro do card: jogo base, tipo não confirmado, patch, DLC, demo.
static int optionRank(const Game& g) {
    const char* t = g.genre ? g.genre : "";
    if (streq(t, "Patch")) return 2;
    if (streq(t, "DLC")) return 3;
    if (streq(t, "Demo")) return 4;
    if (streq(t, "Jogo base") || streq(t, "Jogo")) return 0;
    return 1;
}
static bool isTorrentUrl(const char* u) { return u && ((upc(u[0]) == 'M' && upc(u[1]) == 'A' && upc(u[2]) == 'G' && upc(u[3]) == 'N' && upc(u[4]) == 'E' && upc(u[5]) == 'T' && u[6] == ':') || containsCI(u, ".torrent")); }
static const char* sourceLabel(int i) {
    if (i < 0 || i >= nGames) return "";
    if (isTorrentUrl(games[i].sourceUrl)) return "Torrent";
    switch (gameSource[i]) { case 1: return "Archive"; case 2: return "Fast"; default: return "Outra fonte"; }
}
// ---- ROMs das listas: um card por NOME + CONSOLE, como no desktop (nomeDeRom, agrupamento-codigo.js) ----
// Saem a extensão, tudo entre () ou [] (região, idioma, revisão, disco), acento, pontuação e o "The" do começo ou do fim.
static int romNameNorm(const char* t, char* out, int cap) {
    const char* e = t ? t : ""; const char* ini = e; while (*e) e++;
    const char* d = e; while (d > ini && d[-1] != '.' && e - d < 5) d--;
    if (d > ini && d[-1] == '.' && e - d >= 1 && e - d <= 4) {
        bool ext = isAl(d[0]) || (e - d == 2 && d[0] == '7' && upc(d[1]) == 'Z');
        for (const char* q = d; q < e; q++) if (!isAl(*q) && !isDg(*q)) ext = false;
        if (ext) e = d - 1;
    }
    auto the = [&](const char* q) { return e - q >= 3 && upc(q[0]) == 'T' && upc(q[1]) == 'H' && upc(q[2]) == 'E' && (q + 3 == e || !(isAl(q[3]) || isDg(q[3]) || (u8)q[3] >= 0x80)); };
    int n = 0; bool gap = false; const char* p = ini;
    while (p < e && n < cap - 5) {
        if (*p == '(' || *p == '[') { const char* q = p + 1; while (q < e && *q != ')' && *q != ']') q++; if (q < e) { p = q + 1; gap = true; continue; } }
        if (*p == ',') { const char* q = p + 1; while (q < e && *q == ' ') q++; if (the(q)) { p = q + 3; gap = true; continue; } }
        if (!n && the(p)) { const char* q = p + 3; while (q < e && *q == ' ') q++; if (q < e && q > p + 3 && *q != '(' && *q != '[') { p = q; continue; } }
        u8 c = (u8)*p;
        if (c >= 0x80 && c != 0xC2 && !(c == 0xE2 && (u8)p[1] == 0x80)) {   // letra acentuada vira a letra simples; japonês etc. fica como está
            const u8* u = (const u8*)p; int f = foldNext(u); int len = (int)((const char*)u - p);
            if (gap && n) out[n++] = ' '; gap = false;
            if (f != 0x7F) out[n++] = (char)f; else for (int k = 0; k < len && k < 4; k++) out[n++] = p[k];
            p += len; continue;
        }
        if (isAl(c) || isDg(c)) { if (gap && n) out[n++] = ' '; gap = false; out[n++] = (char)upc(c); p++; continue; }
        gap = true; p++; while (p < e && ((u8)*p & 0xC0) == 0x80) p++;
    }
    out[n] = 0; return n;
}
static unsigned long long romNameKey(const Game& g) {
    char b[300]; int n = romNameNorm(g.title, b, sizeof b); if (!n) return 0;
    unsigned long long h = 14695981039346656037ull ^ (unsigned)(g.plat + 1);
    h *= 1099511628211ull;
    for (int i = 0; i < n; i++) { h ^= (u8)b[i]; h *= 1099511628211ull; }
    return h ? h : 1;
}
// O que diferencia uma opção da outra: "USA, Disc 1". Vem das etiquetas do nome; sem etiqueta, do nome do arquivo.
static void romOptionLabel(const Game& g, char* out, int cap) {
    int n = 0;
    for (int f = 0; f < 2 && !n; f++) {
        const char* p = f ? g.file : g.title;
        for (; p && *p; p++) {
            if (*p != '(' && *p != '[') continue;
            const char* q = p + 1; while (*q && *q != ')' && *q != ']') q++;
            if (!*q) break;
            if (q - p > 1 && n + (q - p) + 2 < cap) { if (n) { out[n++] = ','; out[n++] = ' '; } for (const char* k = p + 1; k < q; k++) out[n++] = *k; }
            p = q;
        }
    }
    if (!n) { const char* s = g.file && *g.file ? g.file : "Jogo"; while (s[n] && n < cap - 1) { out[n] = s[n]; n++; } }
    while (n > 0 && n >= cap - 1 && ((u8)out[n - 1] & 0x80)) n--;   // não corta um acento no meio
    out[n] = 0;
}
static int groupUf[LUME_GAME_CAP], groupOrd[LUME_GAME_CAP];
static bool groupHasCode[LUME_GAME_CAP];
static unsigned long long groupKeyTmp[LUME_GAME_CAP];
static int ufFind(int x) { while (groupUf[x] != x) { groupUf[x] = groupUf[groupUf[x]]; x = groupUf[x]; } return x; }
static void ufJoin(int a, int b) { a = ufFind(a); b = ufFind(b); if (a != b) { if (a < b) groupUf[b] = a; else groupUf[a] = b; } }
static int cmpCodeIdx(const void* a, const void* b) {
    int x = *(const int*)a, y = *(const int*)b;
    if (groupKeyTmp[x] != groupKeyTmp[y]) return groupKeyTmp[x] < groupKeyTmp[y] ? -1 : 1;
    return x - y;
}
static int cmpOptionIdx(const void* a, const void* b) {
    int x = *(const int*)a, y = *(const int*)b;
    int rx = optionRank(games[x]), ry = optionRank(games[y]); if (rx != ry) return rx - ry;
    return x - y;   // mesma categoria: ordem do catálogo (fonte que veio primeiro)
}
static void ensureFastGroups() {
    if (groupCatGen == catGen) return;
    int n = nGames < LUME_GAME_CAP ? nGames : LUME_GAME_CAP;
    for (int i = 0; i < n; i++) { groupRep[i] = i; groupNext[i] = -1; groupCount[i] = 1; groupUf[i] = i; }
    // 1) mesmo código + mesmo console = mesmo jogo
    int m = 0;
    for (int i = 0; i < n; i++) {
        unsigned long long k = codeGroupEligible(i) ? gameCode(games[i]) : 0;
        groupKeyTmp[i] = k ? (k << 4) | (unsigned)(games[i].plat & 15) : 0;
        if (groupKeyTmp[i] && games[i].romDl) groupKeyTmp[i] ^= 1ull << 62;  // ROM só junta com ROM
        if (groupKeyTmp[i] && games[i].comp) groupKeyTmp[i] ^= 1ull << 63;   // 2.5.0: compactado nunca junta com o PKG do mesmo jogo
        groupHasCode[i] = groupKeyTmp[i] != 0;
        if (groupKeyTmp[i]) groupOrd[m++] = i;
    }
    qsort(groupOrd, m, sizeof(int), cmpCodeIdx);
    for (int k = 1; k < m; k++) if (groupKeyTmp[groupOrd[k]] == groupKeyTmp[groupOrd[k - 1]]) ufJoin(groupOrd[k], groupOrd[k - 1]);
    // 1b) ROM das listas: mesmo nome + mesmo console
    m = 0;
    for (int i = 0; i < n; i++) if (games[i].romDl && !games[i].avulso && (groupKeyTmp[i] = romNameKey(games[i])) != 0) groupOrd[m++] = i;
    qsort(groupOrd, m, sizeof(int), cmpCodeIdx);
    for (int k = 1; k < m; k++) if (groupKeyTmp[groupOrd[k]] == groupKeyTmp[groupOrd[k - 1]]) ufJoin(groupOrd[k], groupOrd[k - 1]);
    // 1c) juntados pela pessoa no Desktop (campo "group"), mesmo com nomes ou códigos diferentes
    m = 0;
    for (int i = 0; i < n; i++) if (!games[i].rom && !games[i].avulso && games[i].grupo) { groupKeyTmp[i] = games[i].grupo ^ (games[i].romDl ? 1ull << 62 : 0) ^ (games[i].comp ? 1ull << 63 : 0); groupOrd[m++] = i; }
    qsort(groupOrd, m, sizeof(int), cmpCodeIdx);
    for (int k = 1; k < m; k++) if (groupKeyTmp[groupOrd[k]] == groupKeyTmp[groupOrd[k - 1]]) ufJoin(groupOrd[k], groupOrd[k - 1]);
    // 2) regra antiga do Fast, só para quem NÃO tem código (variantes regionais pelo nome)
    for (int i = 0; i < n; i++) {
        if (!fastGroupEligible(i) || groupHasCode[i]) continue;
        for (int j = 0; j < i; j++) {
            if (!fastGroupEligible(j) || groupHasCode[j] || ufFind(j) != j) continue;
            if (sameFastGroupTitle(games[i].title, games[j].title)) { ufJoin(i, j); break; }
        }
    }
    // 3) monta as listas: representante = primeira opção na ordem (jogo base antes de patch/DLC)
    //    (ordena todos os itens pela raiz do grupo; dentro do grupo, pela ordem das opções)
    for (int i = 0; i < n; i++) { groupOrd[i] = i; groupKeyTmp[i] = (unsigned long long)ufFind(i); }
    qsort(groupOrd, n, sizeof(int), cmpCodeIdx);
    for (int a = 0; a < n;) {
        int b = a; while (b < n && groupKeyTmp[groupOrd[b]] == groupKeyTmp[groupOrd[a]]) b++;
        if (b - a > 1) {
            qsort(groupOrd + a, b - a, sizeof(int), cmpOptionIdx);
            int rep = groupOrd[a];
            for (int k = a; k < b; k++) { groupRep[groupOrd[k]] = rep; groupNext[groupOrd[k]] = k + 1 < b ? groupOrd[k + 1] : -1; }
            groupCount[rep] = b - a;
        }
        a = b;
    }
    groupCatGen = catGen;
}
// posição de g dentro do card (0 = primeira opção)
static int groupPos(int g) {
    if (g < 0 || g >= nGames) return 0;
    int p = 0; for (int x = groupRep[g]; x >= 0 && x != g; x = groupNext[x]) p++;
    return p;
}
static bool groupHas(int g, const char* type) {
    if (g < 0 || g >= nGames) return false;
    for (int x = groupRep[g]; x >= 0; x = groupNext[x]) if (games[x].genre && streq(games[x].genre, type)) return true;
    return false;
}
static bool inGroupedCard(int i) { return i >= 0 && i < nGames && groupCount[groupRep[i]] > 1; }
static int groupSize(int g) {
    ensureFastGroups();
    return g >= 0 && g < nGames ? groupCount[groupRep[g]] : 1;
}
static int modalGameIndex() {
    int r = modalRep >= 0 ? modalRep : (nVis ? vis[sel] : -1);
    if (r < 0 || r >= nGames) return r;
    r = groupRep[r]; int g = r;
    for (int i = 0; i < modalOpt && g >= 0; i++) g = groupNext[g];
    return g >= 0 ? g : r;
}
// homebrew que já está no PS4 (baixado ou instalado) aparece em Games
// (ROM baixada não entra aqui: ela aparece como jogo da biblioteca, depois que o app relê as pastas)
// 2.3.7: marcado uma vez por mudança na fila (antes, cada pergunta percorria a fila inteira, e o topo
// perguntava isso para todos os itens do catálogo a cada quadro).
static unsigned char ownedF[LUME_GAME_CAP]; static unsigned ownedQGen = 0, ownedCatGen = 0, ownedRomGen = 0;
static void ensureOwned() {
    if (ownedQGen == queueGen && ownedCatGen == catGen && ownedRomGen == romGen) return;
    for (int i = 0; i < nGames && i < LUME_GAME_CAP; i++) ownedF[i] = 0;
    for (int q = 0; q < nQueue; q++) {
        int g = queue[q].game; if (g < 0 || g >= nGames || g >= LUME_GAME_CAP || games[g].romDl) continue;
        if (queueFind(g) != q) continue;   // como antes: vale o primeiro registro do item na fila
        if (queue[q].state == LUME_DL_DONE || queue[q].state == LUME_DL_INSTALLED || queue[q].onDisk) ownedF[g] = 1;
    }
    ownedQGen = queueGen; ownedCatGen = catGen; ownedRomGen = romGen;
}
static bool ownedItem(int i) {
    if (i < 0 || i >= LUME_GAME_CAP || games[i].romDl) return false;
    ensureOwned();
    return ownedF[i] != 0;
}
static bool inTab(int i) {
    if (tab == TAB_LIB) return games[i].rom;
    // PS4: ROMs é a biblioteca já baixada; o catálogo de ROMs continua na Loja. Bartop: esta aba é a Loja.
    if (tab == TAB_ROMS) return LOJA_ROMS ? games[i].romDl && !games[i].avulso : games[i].rom;
    if (tab == TAB_CONTENT) return !games[i].rom && ownedItem(i);   // Games: só o que você já baixou (ROMs ficam em ROMs)
    return !games[i].rom && !games[i].avulso; // Início: catálogo para baixar
}
// Loja: seletor de console, separado dos chips de tipo (Todos, ROMs, PKG, Homebrew, Emuladores). Os dois
// filtros se somam. consF[0] = todos os consoles; os outros são plataformas (PS4, PS1, Super Nintendo...),
// sem repetir o nome (PS1 em PKG e PS1 em ROM são o mesmo "PlayStation").
static int consF[PL_COUNT + 1] = {-1}; static int NCONS = 1, consSel = 0; static uint64_t consMask = 0;
// ROMs nunca mostram a lista inteira: o usuário precisa escolher exatamente
// um console. Na Loja isso vale quando o tipo ROMs está selecionado; na aba
// ROMs vale sempre (mesmo quando há poucos itens locais).
static bool romConsoleFilter() {   // 2.3.0: na aba ROMs os próprios chips já são os consoles
    return tab == TAB_HOME && filterSel > 0 && filt[filterSel] == FILT_ROM;
}
static int loadedSys = -1;          // console cujos jogos estão no catálogo agora (biblioteca sob demanda)
static bool hasConsSel() { return tab != TAB_HOME && romConsoleFilter() && NCONS > 1; } // 2.4.0: a Loja usa a fileira "Console"
// A Loja nunca mistura servidores: a pessoa escolhe explicitamente Archive ou
// Fast. Entradas de outras origens não entram no catálogo padrão.
static int sourceSel = 0; // 2.4.5: sem filtro de fonte (era 1 Archive, 2 Fast)
static const char* SOURCE_NAMES[] = {"", "Archive", "Fast", ""};
static int sourceOfUrl(const char* url) {
    if (!url) return 3;
    const char* h = url;
    while (*h && !(h[0] == ':' && h[1] == '/' && h[2] == '/')) h++;
    if (!*h) return 3;
    h += 3; const char* e = h;
    while (*e && *e != '/' && *e != ':' && *e != '?' && *e != '#') e++;
    const char* domain = "archive.org"; int len = (int)(e - h);
    if (len < 11) return 3;
    const char* tail = e - 11;
    for (int i = 0; i < 11; i++) { char c = tail[i]; if (c >= 'A' && c <= 'Z') c += 'a' - 'A'; if (c != domain[i]) return 3; }
    return tail == h || tail[-1] == '.' ? 1 : 3;
}
// 2.4.0: Loja em 3 seções fixas (filt[1] Jogos, filt[2] Homebrew e emuladores, filt[3] ROMs; sem "Home").
// Embaixo delas, a fileira "Console" fica sempre à mostra: em Jogos, Todos/PS4/PS5/PS3/PS2/PS1/PSP (PS5 ainda
// sem itens: a lista definitiva vem depois, como no desktop); em ROMs, os consoles das listas, um por vez;
// em Homebrew e emuladores não há filtro de console.
enum { SEC_GAMES = 1, SEC_COMP = 2, SEC_HBEMU = 3, SEC_ROMS = 4 };   // 2.5.0: + Compactados
static int storeSec() { return tab == TAB_HOME && filterSel >= SEC_GAMES && filterSel <= SEC_ROMS ? filterSel : SEC_GAMES; }
#define NJOGO 7
static const char* JOGO_NAME[NJOGO] = {"Todos", "PS4", "PS5", "PS3", "PS2", "PS1", "PSP"};
static const int JOGO_PL[NJOGO] = {-1, PL_PS4, -2, PL_PS3, PL_PS2, PL_PS1, PL_PSP};   // -2 = PS5 (nenhum item ainda)
static int jogoSel = 0; static bool storeShort = false;   // storeShort: siglas (SNES, MD...) quando os nomes não cabem
static int storeChipCount() {
    if (tab != TAB_HOME) return 0;
    int s = storeSec(); if (s == SEC_GAMES) return NJOGO; if (s == SEC_ROMS) return NCONS > 1 ? NCONS - 1 : 0; return 0;
}
static const char* storeChipName(int i) {
    if (storeSec() == SEC_GAMES) return i >= 0 && i < NJOGO ? JOGO_NAME[i] : "";
    return i >= 0 && i + 1 < NCONS ? (storeShort && PL_SHORT[consF[i + 1]] ? PL_SHORT[consF[i + 1]] : PL_NAME[consF[i + 1]]) : "";
}
static int storeChipSel() { return storeSec() == SEC_GAMES ? jogoSel : (consSel > 0 ? consSel - 1 : 0); }
static Col storeChipColor(int i) {
    if (storeSec() == SEC_GAMES) return JOGO_PL[i] >= 0 ? plColor(JOGO_PL[i]) : (JOGO_PL[i] == -2 ? rgba(96, 150, 255) : C_CYAN);
    return i + 1 < NCONS ? plColor(consF[i + 1]) : C_MUTED;
}
// 2.4.5: sem o botão "Fonte: Archive/Fast". A Loja mostra todas as fontes juntas (Archive, Fast e
// Torrent), um card por jogo; a fonte aparece em cada opção do card ("Jogo base • Archive",
// "Patch • Torrent"…). Com o botão, o que não era da fonte escolhida (ex.: torrent) sumia da Loja.
static bool hasSourceSel() { return false; }
// A Loja agrupa variantes regionais/edições do Fast em um único card, mas
// mantém cada opção no detalhe. Este número é usado para não confundir
// "cards visíveis" com a quantidade real de arquivos disponíveis.
static int visibleFastOptionCount() {
    if (!(tab == TAB_HOME && sourceSel == 2)) return 0;
    int total = 0;
    for (int k = 0; k < nVis; k++) {
        int i = vis[k];
        if (i < 0 || i >= nGames || gameSource[i] != 2) continue;
        total += groupSize(i);
    }
    return total;
}
static int rowSource() { return tab == TAB_HOME ? storeChipCount() : NFILTER + (hasConsSel() ? 1 : 0); }
static int rowSort() { return rowSource() + (hasSourceSel() ? 1 : 0); }
static int rowSearch() { return rowSort() + 1; }                   // posição da busca
static int consIndexForPlat(int p) { for (int k = 1; k < NCONS; k++) if (consF[k] == p) return k; return -1; }
static const char* consName(int i) {
    if (romConsoleFilter() && consSel > 0 && consSel < NCONS) return PL_NAME[consF[consSel]];
    if (!consMask) return "Todos";
    int n = 0, one = 0; for (int k = 1; k < NCONS; k++) if (consMask & (1ull << (k - 1))) { n++; one = k; }
    return n == 1 ? PL_NAME[consF[one]] : "Vários consoles";
}
static bool consMatch(const Game& g) {
    if (tab == TAB_HOME && storeSec() == SEC_GAMES) return jogoSel <= 0 || jogoSel >= NJOGO || g.plat == JOGO_PL[jogoSel];
    if (!romConsoleFilter()) return true;
    if (NCONS <= 1) return true;
    if (!consMask) return false;
    int k = consIndexForPlat(g.plat); return k > 0 && (consMask & (1ull << (k - 1))) != 0;
}
static void rebuildConsoleSel() {
    if (!romConsoleFilter()) return; // a escolha fica guardada para quando voltar
    const char* cur = consSel > 0 && consSel < NCONS ? PL_NAME[consF[consSel]] : 0;
    int count[PL_COUNT] = {0};
    for (int i = 0; i < nGames; i++) if (inTab(i) && (filterSel == 0 || filtMatch(filt[filterSel], games[i]))) count[games[i].plat]++;
    NCONS = 1; consF[0] = -1;
    auto add = [&](int p) {
        if (p == PL_HB || p == PL_EMU || !count[p]) return;
        for (int k = 1; k < NCONS; k++) if (streq(PL_NAME[consF[k]], PL_NAME[p])) return;
        consF[NCONS++] = p;
    };
    const int first[] = {PL_PS4, PL_PS3, PL_PS2, PL_PS1, PL_PSP};
    for (int p : first) add(p);
    for (int s = 0; s < nSys; s++) add(SYS_PL[s]);
    for (int p = 0; p < PL_COUNT; p++) add(p);
    consSel = 0; if (cur) for (int k = 1; k < NCONS; k++) if (streq(PL_NAME[consF[k]], cur)) consSel = k;
    if (NCONS <= 1) { consMask = 0; consSel = 0; }
    else {
        uint64_t valid = NCONS >= 64 ? ~0ull : ((1ull << (NCONS - 1)) - 1ull);
        consMask &= valid;
        if (romConsoleFilter()) {
            // ROMs usam sempre um único console. Se a seleção anterior não
            // existe mais, escolhe o primeiro console disponível.
            if (consSel <= 0 || consSel >= NCONS) consSel = 1;
            consMask = 1ull << (consSel - 1);
        }
    }
}
// Um item entra na grade atual? (aba, origem, seção, console e busca)
static bool visPasses(int i, bool homeAll) {
    if (!inTab(i)) return false;
    // A origem é obrigatória para jogos/DLC/ROMs. Homebrew e emuladores
    // continuam visíveis independentemente do servidor, para não sumirem
    // da Loja quando a pessoa alterna Archive/Fast.
    if (hasSourceSel() && sourceSel && (games[i].plat == PL_PS4 || games[i].romDl) && gameSource[i] != sourceSel) return false;
    if (homeAll && games[i].romDl) return false;
    if (filterSel != 0 && !filtMatch(filt[filterSel], games[i])) return false;
    if (!consMatch(games[i])) return false;
    if (tab != TAB_LIB && searchQ[0] && !searchMatch(games[i].title, searchQ)) return false;
    return true;
}
static unsigned groupShown[LUME_GAME_CAP], visStamp = 0;
static void rebuildVisible(bool keepSel) {
    int cur = (keepSel && sel < nVis) ? vis[sel] : -1;
    ensureFastGroups();
    rebuildConsoleSel();
    nVis = 0; visStamp++;
    // Loja > Home: tudo menos os itens de listas de ROMs (eles têm a seção ROMs, com um console por vez)
    bool homeAll = tab == TAB_HOME && filterSel == 0;
    for (int i = 0; i < nGames && nVis < LUME_GAME_CAP; i++) {
        int pick = i;
        if (inGroupedCard(i)) {
            // 2.4.2: um card por jogo (código). O card usa a primeira opção do grupo
            // (jogo base antes de patch/DLC) que passa nos filtros atuais; assim
            // filtrar por "DLC" ou por uma fonte não some com o jogo.
            int rep = groupRep[i];
            if (groupShown[rep] == visStamp) continue;
            groupShown[rep] = visStamp;
            pick = -1;
            for (int x = rep; x >= 0; x = groupNext[x]) if (visPasses(x, homeAll)) { pick = x; break; }
            if (pick < 0) continue;
            // ROM: se uma das opções já foi baixada, o card é ela (Triângulo joga em vez de baixar outra)
            if (games[pick].romDl) for (int x = rep; x >= 0; x = groupNext[x]) { int q = queueFind(x); if (q >= 0 && queue[q].state == LUME_DL_DONE && visPasses(x, homeAll)) { pick = x; break; } }
        } else if (!visPasses(i, homeAll)) continue;
        visLetter[nVis] = (unsigned char)titleLetter(games[pick].title);
        vis[nVis++] = pick;
    }
    sortVis(nVis);
    for (int l = 0; l < 27; l++) letterFirst[l] = -1;
    for (int i = 0; i < nVis; i++) if (letterFirst[visLetter[i]] < 0) letterFirst[visLetter[i]] = i;
    sel = 0; if (cur >= 0) for (int i = 0; i < nVis; i++) if (vis[i] == cur || (games[cur].romDl && games[vis[i]].romDl && groupRep[vis[i]] == groupRep[cur])) sel = i;
    scrollRow = 0; int row = sel / COLS; if (row >= ROWS) scrollRow = row - ROWS + 1;
}
// L2/R2: pula para o começo da letra anterior/seguinte que tem itens (dá a volta no fim). Fora de A–Z/Z–A,
// volta para A–Z primeiro (a barra só faz sentido em ordem alfabética).
static void jumpLetter(int dir) {
    if (!nVis) return;
    if (sortMode > 1) { sortMode = 0; rebuildVisible(true); toast("Ordenado de A a Z"); }
    int cur = visLetter[sel], start = sel; while (start > 0 && visLetter[start - 1] == cur) start--;
    int to;
    if (dir > 0) { to = sel; while (to < nVis && visLetter[to] == cur) to++; if (to >= nVis) to = 0; }
    else if (start > 0) { to = start - 1; int pl = visLetter[to]; while (to > 0 && visLetter[to - 1] == pl) to--; }
    else { to = nVis - 1; int pl = visLetter[to]; while (to > 0 && visLetter[to - 1] == pl) to--; }
    sel = to; zone = Z_GRID;
    int maxRow = imax(0, (nVis + COLS - 1) / COLS - ROWS); scrollRow = imin(sel / COLS, maxRow);
    letterFlash = visLetter[sel]; letterFlashMs = 650; dirty = true;
}

// ---------------------------------------------------------------- fundo (pré-calculado)
static void buildBackground() {
    u32* save = FB; FB = BG; clipReset();
    Col top = rgba(9, 11, 30), bot = rgba(13, 9, 32);
    struct G { float x, y, r; Col c; } gl[4] = {{1450, 60, 820, rgba(110, 60, 255, 52)}, {180, 980, 760, rgba(0, 190, 255, 26)}, {1800, 1040, 640, rgba(240, 60, 200, 30)}, {700, 380, 900, rgba(60, 40, 180, 18)}};
    for (int y = 0; y < SH; y++) {
        Col base = lerpC(top, bot, (float)y / SH); u32* row = FB + y * SW;
        for (int x = 0; x < SW; x++) {
            float r = base.r, g = base.g, b = base.b;
            for (int k = 0; k < 4; k++) { float dx = x - gl[k].x, dy = y - gl[k].y; float t = 1 - (dx * dx + dy * dy) / (gl[k].r * gl[k].r); if (t > 0) { float a = t * t * gl[k].c.a / 255.f; r += (gl[k].c.r - r) * a; g += (gl[k].c.g - g) * a; b += (gl[k].c.b - b) * a; } }
            row[x] = 0xFF000000u | ((u32)r << 16) | ((u32)g << 8) | (u32)b;
        }
    }
    for (int x = 0; x < SW; x += 48) fillRect(x, TOP_H, 1, FOOT_Y - TOP_H, rgba(130, 150, 255, 7));
    for (int y = TOP_H + 48; y < FOOT_Y; y += 48) fillRect(0, y, SW, 1, rgba(130, 150, 255, 7));
    // barra superior e rodapé
    for (int y = 0; y < TOP_H; y++) fillRect(0, y, SW, 1, rgba(6, 8, 24, 150 - y));
    fillRect(0, TOP_H - 1, SW, 1, rgba(120, 140, 255, 34));
    fillRect(0, FOOT_Y, SW, SH - FOOT_Y, rgba(5, 6, 18, 205));
    fillRect(0, FOOT_Y, SW, 1, rgba(120, 140, 255, 34));
    FB = save;
}

// ---------------------------------------------------------------- componentes
static int badge(int x, int y, int plat, bool solid) {
    // solid = selo compacto dos cards (PS4, HB, EMU); senão, nome completo (Homebrew, Emulador)
    Col c = plColor(plat); const char* t = solid ? PL_SHORT[plat] : PL_NAME[plat]; int w = textW(LF_B13, t) + 12, h = 19;
    fillRound(x, y, w, h, 5, withA(c, 30));
    strokeRound(x, y, w, h, 5, 1.2f, withA(c, 200));
    drawText(LF_B13, x + 6, textYCenter(LF_B13, y, h), t, c);
    return w;
}
static int badgeW(int plat, bool solid) { return textW(LF_B13, solid ? PL_SHORT[plat] : PL_NAME[plat]) + 12; }
static void progressBar(int x, int y, int w, int h, float p) {
    fillRound(x, y, w, h, h / 2, rgba(255, 255, 255, 26));
    int fw = (int)(w * fclamp(p, 0, 1)); if (fw >= h) fillRoundH(x, y, fw, h, h / 2, C_CYAN, C_VIOLET);
}
static void coverPlaceholder(const Game& g, int x, int y, int w, int h, int r) {
    Col c = plColor(g.plat); fillRoundV(x, y, w, h, r, lerpC(c, rgba(20, 16, 50), .55f), rgba(14, 12, 36));
    const u8* fp = (const u8*)(g.title ? g.title : ""); int cp = foldNext(fp); char t[8] = {(char)(cp > 32 && cp < 127 ? cp : '#'), 0};
    drawTextC(LF_B46, x + w / 2, y + h / 3, t, withA(C_TEXT, 200));
}

static void drawCard(int gi, int x, int y, int w, int h, bool focused) {
    const Game& g = games[gi]; int r = focused ? 12 : 10;
    if (focused) { glowRound(x, y, w, h, r, 30, rgba(38, 228, 245, 120)); glowRound(x, y + 10, w, h, r, 24, rgba(0, 0, 0, 120)); }
    if (!focused && g.hasCover && (g.thumb.w != w || g.thumb.h != h)) { Game& gm = games[gi]; gm.thumb = resampleCover(gm.full, w, h, gm.thumb); bakeCardShade(gm.thumb); }
    const Img& im = focused ? focusImg : g.thumb;
    if (g.hasCover && im.px) drawImg(im, x, y, r);   // a miniatura já tem o degradê (bakeCardShade)
    else {
        coverPlaceholder(g, x, y, w, h, r);
        // degradê inferior para leitura do texto
        int gy = y + h * 38 / 100; clipSet(x, gy, w, y + h - gy);
        float inv = 1.f / (y + h - gy);
        roundShape(x, y, w, h, r, [&](int, int py) { float t = (py - gy) * inv; return rgba(7, 8, 24, (int)(fclamp(t * 1.5f, 0, 1) * 240)); });
        clipReset();
    }
    int q = queueFind(gi);
    if (q >= 0) {
        int bx = x + w - 17, by = y + 17;
        fillCircle((float)bx, (float)by, 11, rgba(6, 8, 24, 225));
        int s = queue[q].state;
        if (s == LUME_DL_INSTALLED || s == LUME_DL_DONE) iconCheck(bx, by, 12, s == LUME_DL_INSTALLED ? C_GREEN : C_CYAN);
        else if (s == LUME_DL_FAILED) { line((float)bx, by - 5.f, (float)bx, by + 1.f, 2.4f, dlColor(s)); fillCircle((float)bx, by + 5.f, 1.6f, dlColor(s)); }
        else iconDownload(bx, by, 12, dlColor(s));
    }
    int pad = focused ? 10 : 8, tw = w - pad * 2;
    // rodapé do card: [console] + tamanho (na mesma linha quando cabe), título acima
    sb.clear(); fmtGameSize(sb, g);
    int szW = textW(LF_R13, sb.b), bw = badgeW(g.plat, true);
    int badgeY = y + h - 9 - 19, textTop;
    badge(x + pad, badgeY, g.plat, true);
    if (bw + 8 + szW <= tw) { drawTextR(LF_R13, x + w - pad, textYCenter(LF_R13, badgeY, 19), sb.b, C_SOFT); textTop = badgeY - 5; }
    else { int sy = badgeY - 19; drawText(LF_R13, x + pad, sy, sb.b, C_SOFT); textTop = sy - 2; }
    int lines = wrapText(LF_B15, 0, 0, g.title, C_TEXT, tw, 18, 2, false);
    wrapText(LF_B15, x + pad, textTop - lines * 18, g.title, C_TEXT, tw, 18, 2, true);
    if (q >= 0 && queue[q].state == 0) progressBar(x + pad, y + h - 5, tw, 3, queue[q].prog);
    if (isNetGame(g)) { int tw2 = textW(LF_B13, "REDE") + 14; fillRound(x + 8, y + 8, tw2, 20, 6, rgba(8, 10, 28, 215)); strokeRound(x + 8, y + 8, tw2, 20, 6, 1.2f, withA(C_CYAN, 200)); drawText(LF_B13, x + 15, textYCenter(LF_B13, y + 8, 20), "REDE", C_CYAN); }
    int variants = groupSize(gi);
    if (variants > 1) {
        sb.clear(); sb.i(variants).s(" op");
        int vw = textW(LF_B13, sb.b) + 18, vx = x + w - vw - 8, vy = y + 8;
        fillRound(vx, vy, vw, 20, 6, rgba(8, 10, 28, 220));
        strokeRound(vx, vy, vw, 20, 6, 1.2f, withA(C_CYAN, 190));
        drawText(LF_B13, vx + 9, textYCenter(LF_B13, vy, 20), sb.b, C_CYAN);
        // 2.4.2: selos de patch/DLC embaixo do número de opções
        int ty = vy + 24;
        const char* tags[2] = {groupHas(gi, "Patch") ? "PATCH" : 0, groupHas(gi, "DLC") ? "DLC" : 0};
        for (int k = 0; k < 2; k++) {
            if (!tags[k]) continue;
            int tw3 = textW(LF_B13, tags[k]) + 14, tx = x + w - tw3 - 8;
            fillRound(tx, ty, tw3, 20, 6, rgba(8, 10, 28, 220));
            strokeRound(tx, ty, tw3, 20, 6, 1.2f, withA(C_PINK, 190));
            drawText(LF_B13, tx + 7, textYCenter(LF_B13, ty, 20), tags[k], C_PINK);
            ty += 24;
        }
    }
    if (focused) strokeRound(x - 1, y - 1, w + 2, h + 2, r + 1, 3, C_CYAN);
}

static void hint(int& x, int cy, int kind, const char* label) {
    switch (kind) {
        case 0: iconCross(x + 15, cy, 15, rgba(120, 170, 255)); x += 30; break;
        case 1: iconCircle(x + 15, cy, 15, rgba(255, 96, 128)); x += 30; break;
        case 2: iconSquare(x + 15, cy, 15, rgba(236, 120, 230)); x += 30; break;
        case 3: iconTriangle(x + 15, cy, 15, rgba(70, 224, 180)); x += 30; break;
        case 4: x += iconShoulder(x, cy, "L1", C_SOFT); break;
        case 5: x += iconShoulder(x, cy, "R1", C_SOFT); break;
        case 6: iconOptions(x + 12, cy, C_SOFT); x += 24; break;
        case 7: x += iconShoulder(x, cy, "L1", C_SOFT) + 6; x += iconShoulder(x, cy, "R1", C_SOFT); break;
        case 8: x += iconShoulder(x, cy, "L2", C_SOFT); break;
        case 9: x += iconShoulder(x, cy, "R2", C_SOFT); break;
    }
    x += 12; x = drawText(LF_R17, x, textYCenter(LF_R17, cy - 12, 24), label, C_SOFT) + 46;
}

// ---------------------------------------------------------------- telas
// Modo emulador (aba Emuladores): tela cheia, sem as abas da Loja nem o indicador de downloads. Só o logo,
// o selo do modo e para onde L1/R1 levam (eles sempre trocam de aba e, aqui, saem do modo emulador).
static void drawEmuTopBar() {
    if (logo.px) drawImg(logo, M, 22, 12); else { fillRound(M, 22, 52, 52, 12, C_VIOLET); drawTextC(LF_B30, M + 26, 30, "L", C_CYAN); }
    int x = drawText(LF_B30, M + 70, textYCenter(LF_B30, 22, 52), "LUME", C_TEXT, -1, 1) + 22;
    const char* mt = "MODO EMULADOR"; int mw = textW(LF_B15, mt, -1, 2) + 36;
    glowRound(x, 31, mw, 34, 17, 14, rgba(38, 228, 245, 60));
    fillRoundH(x, 31, mw, 34, 17, C_CYAN, rgba(90, 200, 255));
    drawText(LF_B15, x + 18, textYCenter(LF_B15, 31, 34), mt, C_INK, -1, 2);
    // à direita: L1 <aba anterior>   R1 <próxima aba>
    int cy = 48, rx = SW - M;
    const char* nextT = TAB_NAME[navTabStep(TAB_LIB, 1)]; const char* prevT = TAB_NAME[navTabStep(TAB_LIB, -1)];
    rx -= textW(LF_B17, nextT); drawText(LF_B17, rx, textYCenter(LF_B17, cy - 12, 24), nextT, C_SOFT);
    rx -= 10 + textW(LF_B13, "R1") + 18; iconShoulder(rx, cy, "R1", C_SOFT);   // mesma largura do iconShoulder
    rx -= 36 + textW(LF_B17, prevT); drawText(LF_B17, rx, textYCenter(LF_B17, cy - 12, 24), prevT, C_SOFT);
    rx -= 10 + textW(LF_B13, "L1") + 18; iconShoulder(rx, cy, "L1", C_SOFT);
}
// ---- 2.4.0: perfil da conta Lume (avatar e apelido vêm do servidor; os desenhos são os mesmos do desktop)
static const int AV_HEAD = 46, AV_ROW = 38, AV_PICK = 128;
static Img avArt[LUME_AVATAR_MAX], avHead = {0, 0, 0}, avRow = {0, 0, 0};
static int profAvatar = -1, avHeadFor = -2; static bool profLinked = false; static char profNick[48] = "";
static bool avOn = false; static int avSel = 0;   // janela "Escolha o seu avatar"
static const char* const AV_NAME[LUME_AVATAR_MAX] = {"Controle", "Fliperama", "Estrela", "Robô", "Gato", "Raposa", "Fantasminha", "Alienígena",
    "Foguete", "Planeta", "Lua", "Raio", "Coroa", "Polvo", "Panda", "Cacto"};
static void drawAvatarPicker() {
    fillRect(0, 0, SW, SH, rgba(3, 4, 14, 200));
    const int cols = 8, cell = AV_PICK, gap = 26, lab = 40;
    int pw = cols * cell + (cols - 1) * gap + 120, ph = 150 + 2 * (cell + lab) + gap + 90, px = (SW - pw) / 2, py = (SH - ph) / 2;
    glowRound(px, py, pw, ph, 26, 60, rgba(132, 92, 255, 60));
    fillRoundV(px, py, pw, ph, 26, rgba(26, 24, 66, 250), rgba(13, 13, 36, 250));
    strokeRound(px, py, pw, ph, 26, 2, rgba(132, 92, 255, 190), rgba(38, 228, 245, 190), true);
    drawText(LF_B15, px + 60, py + 44, "SEU PERFIL", C_CYAN, -1, 2);
    drawText(LF_B30, px + 60, py + 70, "Escolha o seu avatar", C_TEXT);
    for (int i = 0; i < LUME_AVATAR_MAX; i++) {
        int x = px + 60 + (i % cols) * (cell + gap), y = py + 150 + (i / cols) * (cell + lab + gap);
        bool on = i == avSel, cur = i == profAvatar;
        if (on) { glowRound(x - 6, y - 6, cell + 12, cell + 12, cell / 2 + 6, 20, rgba(38, 228, 245, 110)); }
        if (avArt[i].px) drawImg(avArt[i], x, y, cell / 2, on ? 255 : 200);
        else fillRound(x, y, cell, cell, cell / 2, rgba(255, 255, 255, 20));
        if (on) strokeRound(x - 6, y - 6, cell + 12, cell + 12, cell / 2 + 6, 3.f, C_CYAN);
        else if (cur) strokeRound(x - 4, y - 4, cell + 8, cell + 8, cell / 2 + 4, 2.f, withA(C_CYAN, 150));
        drawTextC(LF_B15, x + cell / 2, y + cell + 12, AV_NAME[i], on ? C_TEXT : C_MUTED);
    }
    int fy = py + ph - 62, fx = px + 60;
    iconCross(fx + 14, fy + 14, 14, rgba(120, 170, 255)); fx = drawText(LF_R17, fx + 36, textYCenter(LF_R17, fy, 28), "Salvar na conta", C_SOFT) + 40;
    iconCircle(fx + 14, fy + 14, 14, rgba(255, 110, 120)); drawText(LF_R17, fx + 36, textYCenter(LF_R17, fy, 28), "Voltar", C_SOFT);
}
static void drawAvatar(int x, int y, int s) {
    int a = profLinked ? profAvatar : -1;
    if (a >= 0 && a < LUME_AVATAR_MAX && avArt[a].px) {
        if (avHeadFor != a) { avHead = resampleCover(avArt[a], AV_HEAD, AV_HEAD, avHead); avRow = resampleCover(avArt[a], AV_ROW, AV_ROW, avRow); avHeadFor = a; }
        glowRound(x, y, s, s, s / 2, 12, rgba(38, 228, 245, 60));
        drawImg(s == AV_HEAD ? avHead : avRow, x, y, s / 2);
        strokeRound(x - 2, y - 2, s + 4, s + 4, s / 2 + 2, 2.f, withA(C_CYAN, 200));
        return;
    }
    // sem conta (ou sem avatar escolhido): bolinha com o desenho de uma pessoa
    fillRound(x, y, s, s, s / 2, rgba(255, 255, 255, 14)); strokeRound(x, y, s, s, s / 2, 1.6f, rgba(255, 255, 255, 70));
    float cx = x + s * .5f, cy = y + s * .5f; Col c = profLinked ? C_CYAN : C_MUTED;
    fillCircle(cx, cy - s * .12f, s * .16f, c);
    fillRound((int)(cx - s * .27f), (int)(cy + s * .1f), (int)(s * .54f), (int)(s * .22f), (int)(s * .11f), c);
}
// 2.3.7: contadores das abas e da tela de Emuladores, refeitos só quando o catálogo, as ROMs, a fila ou a
// contagem por console mudam (antes: o catálogo inteiro percorrido a cada quadro desenhado).
static int cntTab[TAB_COUNT], cntStorePkg, cntStoreRom, cntOwnedPkg, cntOwnedRom;
static unsigned cntCat = 0, cntRom = 0, cntQ = 0, cntSys = 0; static int cntLazy = -1;
static void ensureCounts() {
    if (cntCat == catGen && cntRom == romGen && cntQ == queueGen && cntSys == sysGen && cntLazy == (libLazy ? 1 : 0)) return;
    for (int i = 0; i < TAB_COUNT; i++) cntTab[i] = 0;
    cntStorePkg = cntStoreRom = cntOwnedPkg = cntOwnedRom = 0;
    int roms = 0;
    for (int k = 0; k < nGames; k++) {
        const Game& g = games[k];
        if (g.rom) { roms++; cntOwnedRom++; continue; }
        cntTab[TAB_HOME]++;
        if (g.romDl) cntStoreRom++; else cntStorePkg++;
        if (ownedItem(k)) { cntTab[TAB_CONTENT]++; cntOwnedPkg++; }
    }
    if (LOJA_ROMS) cntTab[TAB_ROMS] = cntStoreRom;
    else if (libLazy) { for (int s = 0; s < nSys; s++) if (SYS_CORE[s]) cntTab[TAB_ROMS] += sysTotal[s]; } else cntTab[TAB_ROMS] = roms;
    for (int s = 0; s < nSys; s++) if (SYS_CORE[s]) cntTab[TAB_LIB]++;
    cntCat = catGen; cntRom = romGen; cntQ = queueGen; cntSys = sysGen; cntLazy = libLazy ? 1 : 0;
}
static void drawTopBar() {
    if (tab == TAB_LIB) { drawEmuTopBar(); return; }
    ensureCounts();
    if (logo.px) drawImg(logo, M, 22, 12); else { fillRound(M, 22, 52, 52, 12, C_VIOLET); drawTextC(LF_B30, M + 26, 30, "L", C_CYAN); }
    drawText(LF_B30, M + 70, textYCenter(LF_B30, 22, 52), "LUME", C_TEXT, -1, 1);
    // A barra precisa caber numa TV 1080p com overscan. O espaço reservado à
    // direita é o indicador de atividade; manter uma margem fixa evita que
    // "Configurações" encoste ou fique por baixo dele.
    // Cabeçalho fixo: o direcional nunca sobe até aqui; só L1/R1 trocam de aba.
    int x = estreita() ? 270 : 330, navRight = SW - M - (estreita() ? 150 : 290), gap = estreita() ? 20 : 26;
    x += iconShoulder(x, 48, "L1", C_MUTED) + (estreita() ? 18 : 22);
    for (int ni = 0; ni < NAV_TAB_COUNT; ni++) {
        int i = navTabAt(ni);
        int count = i == TAB_DOWNLOADS ? queueActive() : cntTab[i];   // ensureCounts (acima)
        // sem snprintf: este arquivo não usa a libc (também compila para a prévia em WebAssembly)
        char label[64]; { SB lb; lb.clear(); lb.s(TAB_NAME[i]); if (i != TAB_SETTINGS && i != TAB_COMM) lb.s(" (").i(count).s(")"); int k = 0; while (k < lb.n && k < 63) { label[k] = lb.b[k]; k++; } label[k] = 0; }
        int w = textW(LF_B20, label); bool on = i == tab; int ty = textYCenter(LF_B20, 22, 52);
        if (x + w > navRight) w = navRight - x > 20 ? navRight - x : 20;
        if (on) fillRound(x - 16, 26, w + 32, 44, 22, rgba(255, 255, 255, 16));
        drawTextFit(LF_B20, x, ty, label, on ? C_TEXT : C_MUTED, w);
        if (on) { glowRound(x, TOP_H - 6, w, 4, 2, 10, rgba(38, 228, 245, 110)); fillRound(x, TOP_H - 6, w, 4, 2, C_CYAN); }
        x += w + gap;
    }
    if (x + 40 < navRight) iconShoulder(x - 4, 48, "R1", C_MUTED);
    int act = queueActive();
    if (syncMode == 2 && syncTotal > 0) { act = 1; sb.clear(); sb.s("Atualizando capas ").i(syncDone).s("/").i(syncTotal); }
    else { sb.clear(); if (act) sb.i(act).s(act == 1 ? " download" : " downloads"); else sb.s("Fila vazia"); }
    if (estreita()) { sb.clear(); sb.i(queueActive()); }   // 4:3: só o ícone e o número
    int w = textW(LF_B15, sb.b) + 58, bx = SW - M - AV_HEAD - 16 - w;
    fillRound(bx, 31, w, 34, 17, rgba(255, 255, 255, 14)); strokeRound(bx, 31, w, 34, 17, 1.4f, act ? withA(C_CYAN, 140) : rgba(255, 255, 255, 40));
    iconDownload(bx + 22, 48, 16, act ? C_CYAN : C_MUTED); drawText(LF_B15, bx + 40, textYCenter(LF_B15, 31, 34), sb.b, C_TEXT);
    drawAvatar(SW - M - AV_HEAD, 48 - AV_HEAD / 2, AV_HEAD);   // 2.4.0: avatar da conta Lume (sem e-mail no cabeçalho)
}

static int chipW(const char* t) { return textW(LF_B17, t) + 44; }
// ---- 2.4.0: Loja — as 3 seções (no lugar do título) e a fileira "Console" sempre à mostra
static const int SEC_Y = 144, SEC_H = 50;
static int secFocus = SEC_GAMES;
static int secCnt[5]; static unsigned secCntGen = 0;
static void ensureSecCounts() {
    if (secCntGen == catGen) return;
    secCnt[0] = secCnt[1] = secCnt[2] = secCnt[3] = secCnt[4] = 0;
    for (int i = 0; i < nGames; i++) {
        const Game& g = games[i]; if (g.rom) continue;
        if (g.romDl) secCnt[SEC_ROMS]++; else if (g.comp) secCnt[SEC_COMP]++; else if (filtMatch(FILT_HBEMU, g)) secCnt[SEC_HBEMU]++; else secCnt[SEC_GAMES]++;
    }
    secCntGen = catGen;
}
static int drawStoreSections() {
    ensureSecCounts();
    int x = M;
    for (int s = SEC_GAMES; s <= SEC_ROMS; s++) {
        const char* t = filtName(s, false); SB c; c.clear(); c.i(secCnt[s]);
        int w = textW(LF_B22, t) + textW(LF_B15, c.b) + 62;
        bool on = s == filterSel, foc = zone == Z_SECTION && secFocus == s && !modal && !kbOn;
        if (foc) glowRound(x, SEC_Y, w, SEC_H, SEC_H / 2, 18, rgba(38, 228, 245, 90));
        if (on) fillRoundH(x, SEC_Y, w, SEC_H, SEC_H / 2, C_CYAN, rgba(90, 200, 255));
        else { fillRound(x, SEC_Y, w, SEC_H, SEC_H / 2, rgba(255, 255, 255, 10)); strokeRound(x, SEC_Y, w, SEC_H, SEC_H / 2, 1.6f, rgba(255, 255, 255, 70)); }
        int ex = drawText(LF_B22, x + 24, textYCenter(LF_B22, SEC_Y, SEC_H), t, on ? C_INK : C_TEXT);
        drawText(LF_B15, ex + 12, textYCenter(LF_B15, SEC_Y, SEC_H), c.b, on ? withA(C_INK, 170) : C_MUTED);
        if (foc) strokeRound(x - 4, SEC_Y - 4, w + 8, SEC_H + 8, SEC_H / 2 + 4, 2.5f, C_CYAN);
        x += w + 16;
    }
    return x - 16;
}
static void drawStoreChips(int x, int y, int h, int limit) {
    int n = storeChipCount();
    if (!n) {
        drawText(LF_R17, x, textYCenter(LF_R17, y, h), storeSec() == SEC_COMP ? "Jogos em .zip ou .7z: o Lume baixa, extrai no PS4 e o PKG fica pronto para instalar" : storeSec() == SEC_HBEMU ? "Homebrew, emuladores e temas para o seu PS4" : "Nenhuma lista de ROMs ainda: adicione em Configura\xC3\xA7\xC3\xB5" "es > Listas de ROMs", C_MUTED);
        return;
    }
    x = drawText(LF_B13, x, textYCenter(LF_B13, y, h), "CONSOLE", C_MUTED, -1, 2) + 14;
    storeShort = false; { int tot = x; for (int i = 0; i < n; i++) tot += chipW(storeChipName(i)) + 6; storeShort = tot > limit; }
    int cur = storeChipSel(), focusIdx = (zone == Z_FILTER && rowSel < n) ? rowSel : cur, first = 0;
    for (;;) { // primeiro chip mostrado: o menor que ainda deixa o chip em foco dentro do limite
        int xx = x + (first > 0 ? 40 : 0); bool fits = true;
        for (int i = first; i <= focusIdx && i < n; i++) { xx += chipW(storeChipName(i)) - 4 + 10; if (xx > limit) { fits = false; break; } }
        if (fits || first >= focusIdx) break;
        first++;
    }
    if (first > 0) { drawText(LF_B20, x, textYCenter(LF_B20, y, h), "<", C_MUTED); x += 40; }
    for (int i = first; i < n; i++) {
        const char* t = storeChipName(i); int w = chipW(t) - 4; bool on = i == cur, foc = zone == Z_FILTER && rowSel == i && !modal && !kbOn;
        if (x + w > limit) { drawText(LF_B20, x, textYCenter(LF_B20, y, h), ">", C_MUTED); break; }
        if (foc) glowRound(x, y, w, h, h / 2, 16, rgba(38, 228, 245, 90));
        if (on) fillRoundH(x, y, w, h, h / 2, withA(C_CYAN, 70), withA(rgba(90, 200, 255), 70));
        else fillRound(x, y, w, h, h / 2, rgba(255, 255, 255, 10));
        strokeRound(x, y, w, h, h / 2, 1.6f, on ? C_CYAN : rgba(255, 255, 255, 70));
        fillCircle((float)(x + 15), (float)(y + h / 2), 4, storeChipColor(i));
        drawText(LF_B17, x + 26, textYCenter(LF_B17, y, h), t, C_TEXT);
        if (foc) strokeRound(x - 4, y - 4, w + 8, h + 8, h / 2 + 4, 2.5f, C_CYAN);
        x += w + 10;
    }
}
static void drawFilterRow() {
    int x = GX, y = 210, h = 40;
    // espaço até o botão "Ordenar": com muitos consoles, usa os nomes curtos (SNES, PS1...) e, se
    // ainda não couber, rola a fileira para manter o chip em foco visível
    int limit;
    // Loja: seletor "Console: ..." entre os chips e o "Ordenar"
    SB cs; cs.clear(); cs.s("Console: ").s(consName(consSel)); int consW = hasConsSel() ? imin(textW(LF_B15, cs.b), 260) + 70 : 0;
    const int sourceW = hasSourceSel() ? (tab == TAB_HOME ? 176 : 200) : 0, searchW = tab == TAB_HOME || estreita() ? 250 : 300;
    { int right = GX + COLS * CW + (COLS - 1) * GAP; sb.clear(); sb.s("Ordenar: ").s(SORT_NAME[sortMode]); limit = right - searchW - 14 - (textW(LF_B15, sb.b) + 60) - 20 - (consW ? consW + 14 : 0) - (sourceW ? sourceW + 14 : 0); }
    if (tab == TAB_HOME) drawStoreChips(x, y, h, limit);
    else {
    bool shortNames = false;
    { int tot = 0; for (int i = 0; i < NFILTER; i++) tot += chipW(filtName(i, false)) + 18; shortNames = GX + tot > limit; }
    // Loja de ROMs: o botão mostra quantos jogos o console tem, como no desktop ("SNES 120")
    static char chipBuf[PL_COUNT + 11][64];
    auto chipText = [&](int i) -> const char* {
        const char* n = filtName(i, shortNames);
        if (tab != TAB_ROMS || !libLazy || i <= 0 || i >= NFILTER) return n;
        int s = sysOfPlat(filt[i]); if (s < 0 || s >= nSys) return n;
        int q = LOJA_ROMS ? lojaCount[s] : sysCount[s]; if (q <= 0) return n;
        snprintf(chipBuf[i], sizeof chipBuf[i], "%s %d", n, q); return chipBuf[i];
    };
    // Emuladores e ROMs não oferecem o chip "Todos". Em ROMs o primeiro
    // chip visível é sempre um console real; a seleção começa em 1 porque
    // filt[0] continua reservado internamente como sentinela.
    const int first0 = (tab == TAB_LIB || (tab == TAB_ROMS && NFILTER > 1)) ? 1 : 0; int first = first0;
    {
        int focusIdx = (zone == Z_FILTER && rowSel < NFILTER) ? rowSel : filterSel;
        for (;;) { // primeiro chip mostrado: o menor que ainda deixa o chip em foco dentro do limite
            int xx = GX + (first > first0 ? 40 : 0); bool fits = true;
            for (int i = first; i <= focusIdx && i < NFILTER; i++) { xx += chipW(chipText(i)) + 18; if (xx > limit) { fits = false; break; } }
            if (fits || first >= focusIdx) break;
            first++;
        }
    }
    if (first > first0) { drawText(LF_B20, x, textYCenter(LF_B20, y, h), "<", C_MUTED); x += 40; }
    for (int i = first; i < NFILTER; i++) {
        const char* t = chipText(i); int w = chipW(t); bool on = i == filterSel, foc = zone == Z_FILTER && rowSel == i && !modal;
        if (x + w > limit) { drawText(LF_B20, x, textYCenter(LF_B20, y, h), ">", C_MUTED); break; }
        if (foc) glowRound(x, y, w, h, h / 2, 16, rgba(38, 228, 245, 90));
        if (on) fillRoundH(x, y, w, h, h / 2, C_CYAN, rgba(90, 200, 255));
        else { fillRound(x, y, w, h, h / 2, rgba(255, 255, 255, 10)); strokeRound(x, y, w, h, h / 2, 1.6f, rgba(255, 255, 255, 70)); }
        if (i > 0 && !on) fillCircle((float)(x + 16), (float)(y + h / 2), 4, filtColor(i));
        drawText(LF_B17, x + (i > 0 && !on ? 28 : 22), textYCenter(LF_B17, y, h), t, on ? C_INK : C_TEXT);
        if (foc) strokeRound(x - 4, y - 4, w + 8, h + 8, h / 2 + 4, 2.5f, C_CYAN);
        x += w + (i > 0 && !on ? 6 : 0) + 12;
    }
    }
    // ordenar + buscar (alinhados à direita da grade)
    int right = GX + COLS * CW + (COLS - 1) * GAP;
    int sw = searchW, sx = right - sw; bool fs = zone == Z_FILTER && rowSel == rowSearch() && !modal;
    fillRound(sx, y, sw, h, h / 2, rgba(255, 255, 255, 12)); strokeRound(sx, y, sw, h, h / 2, 1.6f, fs ? C_CYAN : rgba(255, 255, 255, 70));
    iconSearch(sx + 24, y + h / 2, 20, searchQ[0] ? C_CYAN : C_MUTED);
    if (tab == TAB_LIB) drawText(LF_R17, sx + 46, textYCenter(LF_R17, y, h), "Quadrado: atualizar", C_MUTED);
    else if (searchQ[0]) drawTextFit(LF_B17, sx + 46, textYCenter(LF_B17, y, h), searchQ, C_TEXT, sw - 60);
    else drawText(LF_R17, sx + 46, textYCenter(LF_R17, y, h), "Buscar (Quadrado)", C_MUTED);
    if (fs) strokeRound(sx - 4, y - 4, sw + 8, h + 8, h / 2 + 4, 2.5f, C_CYAN);
    sb.clear(); sb.s("Ordenar: ").s(SORT_NAME[sortMode]);
    int ow = textW(LF_B15, sb.b) + 60, ox = sx - 14 - ow; bool fo = zone == Z_FILTER && rowSel == rowSort() && !modal;
    fillRound(ox, y, ow, h, h / 2, rgba(255, 255, 255, 12)); strokeRound(ox, y, ow, h, h / 2, 1.6f, fo ? C_CYAN : rgba(255, 255, 255, 70));
    iconSort(ox + 24, y + h / 2, C_MUTED); drawText(LF_B15, ox + 42, textYCenter(LF_B15, y, h), sb.b, C_TEXT);
    if (fo) strokeRound(ox - 4, y - 4, ow + 8, h + 8, h / 2 + 4, 2.5f, C_CYAN);
    if (sourceW) {
        int fx = ox - 14 - sourceW; bool foc = zone == Z_FILTER && rowSel == rowSource() && !modal;
        fillRound(fx, y, sourceW, h, h / 2, rgba(255, 255, 255, 12));
        strokeRound(fx, y, sourceW, h, h / 2, 1.6f, foc || sourceSel ? C_CYAN : rgba(255, 255, 255, 70));
        sb.clear(); sb.s("Fonte: ").s(SOURCE_NAMES[sourceSel]);
        drawTextFit(LF_B15, fx + 18, textYCenter(LF_B15, y, h), sb.b, C_TEXT, sourceW - 46);
        drawText(LF_B15, fx + sourceW - 24, textYCenter(LF_B15, y, h), ">", C_CYAN);
        if (foc) strokeRound(fx - 4, y - 4, sourceW + 8, h + 8, h / 2 + 4, 2.5f, C_CYAN);
        ox = fx;
    }
    if (consW) { // seletor de console: Cruz (ou direcional com ele em foco + Triângulo) troca
        int cx = ox - 14 - consW; bool fc = zone == Z_FILTER && rowSel == NFILTER && !modal, on = consSel > 0;
        if (fc) glowRound(cx, y, consW, h, h / 2, 16, rgba(38, 228, 245, 90));
        if (on) fillRoundH(cx, y, consW, h, h / 2, withA(C_CYAN, 60), withA(rgba(90, 200, 255), 60)); else fillRound(cx, y, consW, h, h / 2, rgba(255, 255, 255, 12));
        strokeRound(cx, y, consW, h, h / 2, 1.6f, fc || on ? C_CYAN : rgba(255, 255, 255, 70));
        if (on && consSel > 0) fillCircle((float)(cx + 20), (float)(y + h / 2), 5, plColor(consF[consSel])); else if (on) drawText(LF_B17, cx + 16, textYCenter(LF_B17, y, h), "+", C_CYAN); else iconSort(cx + 24, y + h / 2, C_MUTED);
        drawTextFit(LF_B15, cx + 40, textYCenter(LF_B15, y, h), cs.b, C_TEXT, consW - 70);
        drawText(LF_B15, cx + consW - 24, textYCenter(LF_B15, y, h), ">", fc ? C_CYAN : C_MUTED);
        if (fc) strokeRound(cx - 4, y - 4, consW + 8, h + 8, h / 2 + 4, 2.5f, C_CYAN);
    }
}

static void ensureSideImgs() {
    if (nVis == 0) return; int g = vis[sel];
    if (games[g].hasCover) {
        if (focusFor != g) { focusImg = resampleCover(games[g].full, CW + 12, CH + 16, focusImg); bakeCardShade(focusImg); focusFor = g; }
        if (sideFor != g) { sideImg = resampleCover(games[g].full, 120, 160, sideImg); sideFor = g; }
    }
}

static void drawQueueItem(int qi, int x, int y, int w, bool big) {
    const QItem& q = queue[qi]; const Game& g = games[q.game];
    int tw = big ? 66 : 54, th = big ? 88 : 72;
    if (g.hasCover) { Game& gm = games[q.game]; Img& t = big ? gm.qb : gm.qs; if (!t.px) t = resampleCover(g.full, tw, th); drawImg(t, x, y, 8); } else coverPlaceholder(g, x, y, tw, th, 8);
    int tx = x + tw + 16, aw = w - tw - 16;
    int titleF = big ? LF_B22 : LF_B17;
    bool showPct = q.state == LUME_DL_DOWNLOADING || q.state == LUME_DL_INSTALLING;
    drawTextFit(titleF, tx, y + (big ? 2 : 0), g.title, C_TEXT, aw - (showPct ? 60 : 0));
    int sy = y + (big ? 34 : 26);
    int ex = drawText(big ? LF_R17 : LF_R15, tx, sy, dlLabelFor(q.game, q.state), dlColor(q.state));
    sb.clear(); sb.s("  \xE2\x80\xA2  "); fmtGameSize(sb, g);
    if (g.romDl) { sb.s("  \xE2\x80\xA2  fila de ROMs"); if (big) sb.s("  \xE2\x80\xA2  ").s(PL_NAME[g.plat]); } else sb.s("  \xE2\x80\xA2  fila de PKG");
    drawTextFit(big ? LF_R17 : LF_R15, ex, sy, sb.b, C_DIM, x + w - ex);
    if (showPct) { sb.clear(); sb.i((int)(q.prog * 100)).s("%"); drawTextR(big ? LF_B22 : LF_B17, x + w, y + (big ? 2 : 0), sb.b, C_TEXT); }
    int by = y + (big ? 64 : 52);
    float bar = (q.state == LUME_DL_DONE || q.state == LUME_DL_INSTALLED) ? 1.f : (q.state == LUME_DL_DELETED || q.state == LUME_DL_FAILED ? 0.f : q.prog);
    progressBar(tx, by, aw, big ? 8 : 6, bar);
    int my = by + (big ? 16 : 12);
    if (q.state == LUME_DL_DOWNLOADING && q.speed > 0) {
        iconDownload(tx + 7, my + 8, 13, C_MUTED);
        sb.clear(); int s10 = (int)(q.speed * 10 + .5f); sb.i(s10 / 10).s(",").i(s10 % 10).s(" MB/s"); drawText(LF_R13, tx + 20, my, sb.b, C_MUTED);
        if (q.eta > 0) {
            sb.clear(); if (q.eta >= 60) sb.i((q.eta + 30) / 60).s(" min restantes"); else sb.i(q.eta).s(" s restantes");
            int rw = textW(LF_R13, sb.b); drawText(LF_R13, x + w - rw, my, sb.b, C_MUTED); iconClock(x + w - rw - 13, my + 8, 13, C_MUTED);
        }
    } else if (q.note[0]) drawTextFit(LF_R13, tx, my, q.note, q.state == LUME_DL_FAILED ? dlColor(q.state) : C_MUTED, aw);
}

static void drawSidePanel() {
    glowRound(SX, SY, SWD, SHT, 22, 28, rgba(240, 72, 200, 34));
    fillRoundV(SX, SY, SWD, SHT, 22, rgba(22, 20, 56, 222), rgba(12, 12, 34, 232));
    strokeRound(SX, SY, SWD, SHT, 22, 2, rgba(240, 72, 200, 200), rgba(132, 92, 255, 200), true);
}
static void buildSideBackground() {
    if (!BG_SIDE) return;
    mcpy(BG_SIDE, BG, (size_t)SW * SH * 4);
    u32* save = FB; FB = BG_SIDE; clipReset(); drawSidePanel(); FB = save; clipReset();
}
static void drawSidebar() {
    if (!sideInBg) drawSidePanel();   // nas abas com a barra A–Z ele já veio no fundo (BG_SIDE)
    int x = SX + 22, w = SWD - 44, y = SY + 22;
    drawText(LF_B13, x, y, "SELECIONADO", C_CYAN, -1, 2);
    y += 28;
    if (nVis > 0) {
        const Game& g = games[vis[sel]];
        if (g.hasCover && sideImg.px) { glowRound(x, y, 120, 160, 10, 16, rgba(0, 0, 0, 140)); drawImg(sideImg, x, y, 10); } else coverPlaceholder(g, x, y, 120, 160, 10);
        int ix = x + 138, iw = w - 138;
        int ln = wrapText(LF_B22, ix, y - 2, g.title, C_TEXT, iw, 27, 3, true);
        int yy = y + ln * 27 + 8;
        badge(ix, yy, g.plat, false); yy += 32;
        drawTextFit(LF_R15, ix, yy, g.genre, C_SOFT, iw); yy += 22;
        sb.clear(); if (g.year > 0) sb.i(g.year).s("  \xE2\x80\xA2  "); fmtGameSize(sb, g); drawText(LF_R15, ix, yy, sb.b, C_SOFT); yy += 22;
        drawTextFit(LF_R15, ix, yy, g.players, C_MUTED, iw);
        y = imax(y + 160 + 18, yy + 32); // título longo empurra a descrição para baixo
        y += wrapText(LF_R17, x, y, g.desc, C_SOFT, w, 25, 5, true) * 25 + 16;
        int hx = x; hint(hx, y + 14, 0, "Detalhes");
        int q = queueFind(vis[sel]);
        int hx2 = hx - 10; hint(hx2, y + 14, 3, g.rom || (g.romDl && q >= 0 && queue[q].state == LUME_DL_DONE) ? "Jogar" : (q >= 0 ? dlLabelFor(queue[q].game, queue[q].state) : "Baixar"));
        y += 44;
    } else {
        drawText(LF_R17, x, y, "Nenhum jogo neste filtro.", C_MUTED); y += 40;
    }
    y = imax(y + 6, SY + 470);
    fillRect(x, y, w, 1, rgba(255, 255, 255, 22)); y += 20;
    if (tab == TAB_LIB) { // modo emulador: sem a fila da Loja (nem as miniaturas dela na memória)
        drawText(LF_B17, x, y, "DURANTE O JOGO", C_TEXT, -1, 1); y += 40;
        SB sv, st; sv.clear(); sv.s("Saves: /data/lume/saves/").s(SYS_FOLDER[libSys]); st.clear(); st.s("Estados: /data/lume/states/").s(SYS_FOLDER[libSys]);
        const char* help[6] = {"L3 + R3 (ou segurar o touchpad): menu de pausa", "Options = Start  \xE2\x80\xA2  Touchpad = Select",
                               "No menu: salvar e carregar estado, imagem, opções do emulador e sair do jogo.",
                               sv.b, st.b, "Ao sair do jogo você volta para esta lista."};
        for (int i = 0; i < 6 && y < SY + SHT - 40; i++) y += wrapText(LF_R15, x, y, help[i], i < 3 ? C_SOFT : C_MUTED, w, 22, 3, true) * 22 + 12;
        return;
    }
    drawText(LF_B17, x, y, "FILA DE DOWNLOADS", C_TEXT, -1, 1);
    int act = queueActive();
    if (act) { sb.clear(); sb.i(act); int bw = imax(28, textW(LF_B13, sb.b) + 16); fillRound(x + w - bw, y - 2, bw, 24, 12, C_PINK); drawTextC(LF_B13, x + w - bw / 2, textYCenter(LF_B13, y - 2, 24), sb.b, C_TEXT); }
    y += 40;
    int shown = 0, bottom = SY + SHT - 20;
    for (int pass = 0; pass < 2; pass++) for (int i = 0; i < nQueue; i++) {
        bool want = pass == 0 ? dlBusy(queue[i].state) : !dlBusy(queue[i].state); if (!want) continue;
        if (y + 100 > bottom) { pass = 2; break; }
        drawQueueItem(i, x, y, w, false); y += 104; shown++;
    }
    if (!nQueue) { y += wrapText(LF_R15, x, y, tab == TAB_LIB ? "Nenhum download. Na aba Loja, escolha um item e aperte Triângulo." : "Nenhum download ainda. Escolha um item e aperte Triângulo.", C_MUTED, w, 22, 3, true) * 22; }
    else if (shown < nQueue) { sb.clear(); sb.s("+").i(nQueue - shown).s(" na lista  \xE2\x80\xA2  Options para ver tudo"); drawText(LF_R13, x, imin(y, bottom - 16), sb.b, C_MUTED); }
}

// Aba Emuladores, nível 0: um card em retrato por console, com a foto do aparelho (assets/consoles).
// "Tamanho dos ícones": Pequeno 7 por linha, Médio 6, Grande 5. Duas linhas inteiras e a terceira aparecendo embaixo.
static int CON_COLS = 7, CON_W = 237, CON_H = 352, CON_GAP = 22; static const int CON_Y = 222, CON_VGAP = 26, CON_ROWS = 2;
static void conLayout() {
    int v = settingVal("grid");
    if (v == 0) { CON_COLS = 7; CON_GAP = 22; CON_H = 352; }
    else if (v == 1) { CON_COLS = 6; CON_GAP = 24; CON_H = 368; }
    else { CON_COLS = 5; CON_GAP = 26; CON_H = 376; }
    if (estreita()) CON_COLS = v == 0 ? 5 : (v == 1 ? 4 : 3);
    CON_W = (SW - 2 * M - (CON_COLS - 1) * CON_GAP) / CON_COLS;
}
// Foto do console reduzida para caber na caixa (guardada até o tamanho do card mudar).
static const Img* conArt(int s, int bw, int bh) {
    const Img& src = sysArt[s]; if (!src.px) return nullptr;
    float k = (float)bw / src.w; if ((float)bh / src.h < k) k = (float)bh / src.h; if (k > 1) k = 1;
    int w = imax(1, (int)(src.w * k + .5f)), h = imax(1, (int)(src.h * k + .5f));
    Img& f = sysArtFit[s];
    if (!(f.px && f.w == w && f.h == h)) {
        if (f.px) lume_free(f.px);
        f = (w == src.w && h == src.h) ? Img{0, 0, 0} : resampleCover(src, w, h);
        if (!f.px) return &src;
    }
    return &f;
}
static void drawConCard(int s, int x, int y, bool foc) {
    int w = CON_W, h = CON_H; bool empty = sysCount[s] == 0;
    Col pc = plColor(SYS_PL[s]), base = rgba(21, 26, 53, 250);
    if (foc) { y -= 8; glowRound(x, y, w, h, 18, 30, withA(C_CYAN, 120)); }
    // fundo: a cor do console no alto, escurecendo até a parte do texto
    Col top = lerpC(pc, base, empty ? .80f : .48f); top.a = 250;
    float inv = 1.f / (h * .78f);
    roundShape(x, y, w, h, 18, [&](int, int py) { float t = (py - y) * inv; return t >= 1 ? base : lerpC(top, base, t); });
    int ax = x + 14, ay = y + 46, aw = w - 28, ah = h - 46 - 112;
    int o0 = cx0, o1 = cy0, o2 = cx1, o3 = cy1; // recorte de fora (a grade): o card fica dentro dele
    clipSet(x, y, w, h); cx0 = imax(cx0, o0); cy0 = imax(cy0, o1); cx1 = imin(cx1, o2); cy1 = imin(cy1, o3);
    softEllipse(x + w * .5f, ay + ah * .45f, w * .52f, ah * .62f, rgba(255, 255, 255, empty ? 10 : 26)); // brilho atrás da foto
    if (const Img* im = conArt(s, aw, ah)) {
        drawTextR(LF_B46, x + w + 6, ay + ah / 2 - 6, PL_SHORT[SYS_PL[s]], withA(C_TEXT, empty ? 10 : 16)); // sigla de marca d'água
        int ix = ax + (aw - im->w) / 2, iy = ay + (ah - im->h) / 2;
        softEllipse(ix + im->w * .5f, iy + im->h - 2, im->w * .46f, 12, rgba(0, 0, 0, 150)); // sombra no "chão"
        drawImg(*im, ix, iy, 0, empty ? 150 : 255);
    } else { // sem foto (jogos/motores como Cave Story, Doom): a sigla grande no lugar
        drawTextC(LF_B46, x + w / 2, ay + ah / 2 - 30, PL_SHORT[SYS_PL[s]], withA(pc, empty ? 110 : 230));
    }
    cx0 = o0; cy0 = o1; cx1 = o2; cy1 = o3;
    strokeRound(x, y, w, h, 18, foc ? 3.f : 1.4f, foc ? C_CYAN : rgba(255, 255, 255, 22));
    // tag com a sigla
    const char* sh = PL_SHORT[SYS_PL[s]]; int tw = textW(LF_B15, sh) + 20;
    fillRound(x + 14, y + 14, tw, 28, 7, empty ? lerpC(pc, base, .35f) : pc);
    drawTextC(LF_B15, x + 14 + tw / 2, textYCenter(LF_B15, y + 14, 28), sh, rgba(17, 20, 40));
    // nome, fabricante · ano, quantidade
    int tx = x + 18, tmax = w - 36;
    drawTextFit(LF_B22, tx, y + h - 104, PL_NAME[SYS_PL[s]], empty ? C_SOFT : C_TEXT, tmax);
    if (SYS_SUB[s]) drawTextFit(LF_R15, tx, y + h - 70, SYS_SUB[s], C_MUTED, tmax);
    if (!empty) { sb.clear(); sb.i(sysCount[s]).s(sysCount[s] == 1 ? " jogo" : " jogos"); drawText(LF_B17, tx, y + h - 42, sb.b, pc); }
    else drawText(LF_B17, tx, y + h - 42, "Sem jogos", C_DIM);
}
static void drawConsoles() {
    conLayout();
    int total = 0; for (int s = 0; s < nSys; s++) total += sysCount[s];
    ensureCounts();
    int storePkg = cntStorePkg, storeRom = cntStoreRom, ownedPkg = cntOwnedPkg, ownedRom = cntOwnedRom;
    sb.clear(); sb.s("EMULADORES  \xE2\x80\xA2  ").i(nCon).s(nCon == 1 ? " CONSOLE" : " CONSOLES");
    drawText(LF_B17, M, 116, sb.b, C_CYAN, -1, 2);
    int tx = drawText(LF_B46, M, 136, "Emuladores", C_TEXT);
    sb.clear(); sb.i(total).s(total == 1 ? " jogo no total" : " jogos no total").s("  \xE2\x80\xA2  escolha um console");
    drawText(LF_R17, tx + 26, 160, sb.b, C_MUTED);
    if (tab == TAB_ROMS) { SB extra; extra.clear(); extra.i(ownedRom).s(" ROMs baixadas"); drawText(LF_R15, tx + 26, 184, extra.b, C_CYAN); }
    else if (tab == TAB_HOME) { SB extra; extra.clear(); extra.i(storePkg).s(" PKG  /  ").i(storeRom).s(" ROMs"); drawText(LF_R15, tx + 26, 184, extra.b, C_CYAN); }
    else if (tab == TAB_CONTENT) { SB extra; extra.clear(); extra.i(ownedPkg).s(" PKG  /  ").i(ownedRom).s(" ROMs"); drawText(LF_R15, tx + 26, 184, extra.b, C_CYAN); }
    if (!nCon) {
        drawTextC(LF_B26, SW / 2, 380, "Nenhum jogo na biblioteca ainda", C_TEXT);
        wrapText(LF_R17, SW / 2 - 450, 430, romHint, C_SOFT, 900, 26, 6, true);
        drawTextC(LF_R17, SW / 2, 610, "Para ver todos os consoles mesmo sem jogos, ative \"Mostrar emuladores sem jogos\" em Configurações.", C_MUTED);
        return;
    }
    int rowsVis = CON_ROWS, firstRow = imax(0, conSel / CON_COLS - (rowsVis - 1));
    // as linhas visíveis e mais uma, cortada pela barra de baixo (mostra que tem mais para rolar)
    clipSet(0, CON_Y - 50, SW, SH - 64 - (CON_Y - 50));
    for (int pass = 0; pass < 2; pass++) // o card selecionado por último (o brilho fica por cima dos vizinhos)
        for (int k = firstRow * CON_COLS; k < nCon && k < (firstRow + rowsVis + 1) * CON_COLS; k++) {
            bool foc = k == conSel && zone == Z_GRID; if (foc != (pass == 1)) continue;
            int c = k % CON_COLS, r = k / CON_COLS - firstRow;
            int x = GX + c * (CON_W + CON_GAP), y = CON_Y + r * (CON_H + CON_VGAP);
            drawConCard(conList[k], x, y, foc);
        }
    clipReset();
    int rows = (nCon + CON_COLS - 1) / CON_COLS;
    if (rows > rowsVis) { // indicador de rolagem
        int th = rowsVis * CON_H + (rowsVis - 1) * CON_VGAP, bx = SW - M + 14;
        fillRound(bx, CON_Y, 4, th, 2, rgba(255, 255, 255, 20));
        int hh = th * rowsVis / rows, hy = CON_Y + (th - hh) * firstRow / (rows - rowsVis); fillRound(bx, hy, 4, hh, 2, C_CYAN);
    }
}

static void drawGames() {
    bool lib = tab == TAB_LIB;
    if (lib && libLevel == 0) { drawConsoles(); return; }
    if (lib) { sb.clear(); sb.s("EMULADORES  \xE2\x80\xA2  ").s(PL_LABEL[SYS_PL[libSys]]); }
    else if (tab == TAB_ROMS) { sb.clear(); sb.s(LOJA_ROMS ? "LOJA  \xE2\x80\xA2  " : "ROMS  \xE2\x80\xA2  ").s(filterSel ? filtLabel(filterSel) : "ESCOLHA UM CONSOLE"); }
    else if (tab == TAB_CONTENT) { sb.clear(); sb.s("GAMES  \xE2\x80\xA2  ").s(filterSel ? filtLabel(filterSel) : "O QUE VOCÊ JÁ BAIXOU"); }
    else {
        sb.clear(); sb.s("LOJA  \xE2\x80\xA2  ").s(filtLabel(storeSec()));
        if (storeSec() == SEC_ROMS && consSel > 0 && consSel < NCONS) sb.s("  \xE2\x80\xA2  ").s(PL_LABEL[consF[consSel]]);
        else if (storeSec() == SEC_GAMES && jogoSel > 0) sb.s("  \xE2\x80\xA2  ").s(JOGO_NAME[jogoSel]);
    }
    drawText(LF_B17, M, 116, sb.b, C_CYAN, -1, 2);
    int tx;
    if (tab == TAB_HOME) tx = drawStoreSections();   // 2.4.0: as 3 seções no lugar do título grande
    else {
        const char* bigT = lib ? PL_NAME[SYS_PL[libSys]] : (tab == TAB_ROMS && !LOJA_ROMS ? "ROMs" : (tab == TAB_CONTENT ? "Games" : "Loja"));
        tx = drawText(LF_B46, M, 136, bigT, C_TEXT);
    }
    sb.clear();
    if ((lib && conLoading) || (tab == TAB_ROMS && romLoading)) sb.s("Carregando\xE2\x80\xA6");
    else {
        sb.i(nVis).s(lib || tab == TAB_ROMS ? (nVis == 1 ? " jogo" : " jogos") : (nVis == 1 ? " item" : " itens"));
        int fastOptions = visibleFastOptionCount();
        if (fastOptions > nVis) sb.s("  â¢  ").i(fastOptions).s(" opÃ§Ãµes Fast");
    }
    if (searchQ[0] && !lib) sb.s(" com \xE2\x80\x9C").s(searchQ).s("\xE2\x80\x9D");
    if (lib) sb.s("  \xE2\x80\xA2  ").s(SYS_CORE[libSys]).s("  \xE2\x80\xA2  L2 troca de console  \xE2\x80\xA2  Bola volta");
    else if (tab == TAB_HOME) sb.s("  \xE2\x80\xA2  L2/R2 pulam de letra  \xE2\x80\xA2  Quadrado busca");
    else sb.s("  \xE2\x80\xA2  L2/R2 pulam de letra  \xE2\x80\xA2  para cima: se\xC3\xA7\xC3\xB5" "es e ordena\xC3\xA7\xC3\xA3o  \xE2\x80\xA2  Quadrado busca");
    drawTextFit(LF_R17, tx + 26, tab == TAB_HOME ? textYCenter(LF_R17, SEC_Y, SEC_H) : 160, sb.b, C_MUTED, imax(80, SX - 40 - (tx + 26)));
    drawFilterRow();
    if (railTab(tab)) { // barra A–Z: letras com itens acesas; a letra do item em foco destacada
        int slotH = 26, ry = GY - 4, rh = 27 * slotH + 8, cxr = RAIL_X + RAIL_W / 2;
        bool alpha = sortMode <= 1;
        fillRound(RAIL_X, ry, RAIL_W, rh, RAIL_W / 2, rgba(255, 255, 255, 10)); strokeRound(RAIL_X, ry, RAIL_W, rh, RAIL_W / 2, 1.4f, rgba(255, 255, 255, 36));
        iconShoulder(cxr - (textW(LF_B13, "L2") + 18) / 2, ry - 22, "L2", C_MUTED);
        iconShoulder(cxr - (textW(LF_B13, "R2") + 18) / 2, ry + rh + 22, "R2", C_MUTED);
        int curL = nVis ? visLetter[sel] : -1;
        for (int l = 0; l < 27; l++) {
            char s2[2] = {(char)(l ? 'A' + l - 1 : '#'), 0}; int yy = ry + 4 + l * slotH;
            bool has = letterFirst[l] >= 0, on = has && l == curL && alpha;
            if (on) { glowRound(cxr - 15, yy - 1, 30, slotH + 2, 12, 10, rgba(38, 228, 245, 90)); fillRound(cxr - 15, yy - 1, 30, slotH + 2, 12, C_CYAN); }
            drawTextC(LF_B15, cxr, textYCenter(LF_B15, yy, slotH), s2, on ? C_INK : (has ? (alpha ? C_SOFT : C_MUTED) : withA(C_DIM, 110)));
        }
    }
    ensureSideImgs();
    int focusX = 0, focusY = 0, focusG = -1;
    for (int r = 0; r < ROWS; r++) for (int c = 0; c < COLS; c++) {
        int i = (scrollRow + r) * COLS + c; if (i >= nVis) break;
        int x = GX + c * (CW + GAP), y = GY + r * (CH + GAP);
        if (i == sel && zone == Z_GRID && !modal) { focusX = x; focusY = y; focusG = vis[i]; continue; }
        drawCard(vis[i], x, y, CW, CH, false);
        if (i == sel) strokeRound(x - 1, y - 1, CW + 2, CH + 2, 11, 2, withA(C_CYAN, 140));
    }
    if (focusG >= 0) drawCard(focusG, focusX - 6, focusY - 8, CW + 12, CH + 16, true);
    if (nVis == 0 && ((lib && conLoading) || (tab == TAB_ROMS && romLoading))) {
        sb.clear(); sb.s("Carregando os jogos de ").s(PL_NAME[lib ? SYS_PL[libSys] : (filterSel ? filt[filterSel] : PL_RETRO0)]).s("\xE2\x80\xA6");
        drawTextC(LF_B26, GX + 709 - (1920 - SW) / 2, GY + 260, sb.b, C_TEXT);
    } else if (nVis == 0 && tab == TAB_ROMS && filterSel == 0) {
        drawTextC(LF_B26, GX + 680 - (1920 - SW) / 2, GY + 220, LOJA_ROMS ? "A Loja ainda está vazia" : "Nenhuma ROM ainda", C_TEXT);
        wrapText(LF_R17, GX + (estreita() ? 20 : 230), GY + 270, LOJA_ROMS ? "Os jogos publicados no Lume Desktop aparecem aqui sozinhos. Confira se o Bartop está na internet." : romHint, C_SOFT, 900, 26, 8, true);
    } else if (nVis == 0 && lib && filterSel == 0) {
        drawTextC(LF_B26, GX + 709 - (1920 - SW) / 2, GY + 220, "Sua biblioteca está vazia", C_TEXT);
        wrapText(LF_R17, GX + (estreita() ? 20 : 259), GY + 270, romHint, C_SOFT, 900, 26, 8, true);
    } else if (nVis == 0 && searchQ[0] && !lib) {
        drawTextC(LF_B26, GX + 709 - (1920 - SW) / 2, GY + 300, "Nada encontrado com esse nome", C_TEXT);
        drawTextC(LF_R17, GX + 709 - (1920 - SW) / 2, GY + 344, "Aperte Quadrado e use Limpar para ver tudo de novo.", C_MUTED);
    } else if (nVis == 0 && tab == TAB_CONTENT && filterSel == 0) {
        drawTextC(LF_B26, GX + 680 - (1920 - SW) / 2, GY + 260, "Nada aqui ainda", C_TEXT);
        wrapText(LF_R17, GX + (estreita() ? 20 : 230), GY + 304, "O que você baixar pela Loja aparece aqui. As ROMs ficam na aba ROMs e os emuladores na aba Emuladores.", C_SOFT, 900, 26, 4, true);
    } else if (nVis == 0 && tab == TAB_HOME && storeSec() == SEC_GAMES && jogoSel > 0 && jogoSel < NJOGO) {
        sb.clear(); sb.s("Ainda n\xC3\xA3o h\xC3\xA1 itens de ").s(JOGO_NAME[jogoSel]);
        drawTextC(LF_B26, GX + 709 - (1920 - SW) / 2, GY + 300, sb.b, C_TEXT);
        drawTextC(LF_R17, GX + 709 - (1920 - SW) / 2, GY + 344, "Suba com o direcional e escolha outro console.", C_MUTED);
    } else if (nVis == 0 && tab == TAB_HOME && storeSec() == SEC_COMP) {
        drawTextC(LF_B26, GX + 709 - (1920 - SW) / 2, GY + 300, "Nenhum compactado na Loja ainda", C_TEXT);
        drawTextC(LF_R17, GX + 709 - (1920 - SW) / 2, GY + 344, "Quando houver, o Lume baixa o .zip ou .7z, extrai aqui no PS4 e o PKG fica pronto para instalar.", C_MUTED);
    } else if (nVis == 0 && tab == TAB_HOME && storeSec() == SEC_ROMS && NCONS <= 1) {
        drawTextC(LF_B26, GX + 709 - (1920 - SW) / 2, GY + 300, "Nenhuma lista de ROMs ainda", C_TEXT);
        drawTextC(LF_R17, GX + 709 - (1920 - SW) / 2, GY + 344, "Adicione uma em Configura\xC3\xA7\xC3\xB5" "es > Listas de ROMs.", C_MUTED);
    } else if (nVis == 0) { drawTextC(LF_B26, GX + 709 - (1920 - SW) / 2, GY + 300, "Nada encontrado", C_TEXT); drawTextC(LF_R17, GX + 709 - (1920 - SW) / 2, GY + 344, "Suba com o direcional e troque a se\xC3\xA7\xC3\xA3o.", C_MUTED); }
    if (letterFlashMs > 0 && railTab(tab) && !kbOn) { // letra grande ao pular com L2/R2
        char s2[2] = {(char)(letterFlash ? 'A' + letterFlash - 1 : '#'), 0};
        int bw = 150, bx = GX + (COLS * CW + (COLS - 1) * GAP - bw) / 2, by = GY + 220;
        glowRound(bx, by, bw, bw, 30, 30, rgba(0, 0, 0, 170));
        fillRound(bx, by, bw, bw, 30, rgba(20, 22, 58, 236)); strokeRound(bx, by, bw, bw, 30, 2.5f, C_CYAN);
        drawTextC(LF_B46, bx + bw / 2, textYCenter(LF_B46, by, bw), s2, C_TEXT);
    }
    int rows = (nVis + COLS - 1) / COLS;
    if (rows > ROWS) {
        int th = ROWS * CH + (ROWS - 1) * GAP, bx = GX + COLS * CW + (COLS - 1) * GAP + 13;
        fillRound(bx, GY, 4, th, 2, rgba(255, 255, 255, 20));
        int hh = th * ROWS / rows, hy = GY + (th - hh) * scrollRow / (rows - ROWS);
        fillRound(bx, hy, 4, hh, 2, C_CYAN);
    }
    drawSidebar();
}

static void drawHome() {
    drawText(LF_B17, M, 120, "BEM-VINDO", C_CYAN, -1, 2);
    drawText(LF_B46, M, 142, "Início", C_TEXT);
    const char* lab[3] = {"Jogos na biblioteca", "Homebrew no catálogo", "Downloads na fila"};
    int roms = 0; for (int i = 0; i < nGames; i++) if (games[i].rom) roms++;
    int val[3] = {roms, nGames - roms, queueActive()}; Col cc[3] = {C_CYAN, C_PINK, C_GREEN};
    for (int i = 0; i < 3; i++) {
        int x = M + i * 372, y = 236;
        fillRoundV(x, y, 352, 124, 18, rgba(24, 22, 60, 220), rgba(14, 13, 38, 230)); strokeRound(x, y, 352, 124, 18, 1.6f, rgba(255, 255, 255, 30));
        sb.clear(); sb.i(val[i]); drawText(LF_B46, x + 28, y + 18, sb.b, cc[i]); drawText(LF_R17, x + 30, y + 82, lab[i], C_SOFT);
    }
    drawText(LF_B26, M, 404, "Adicionados recentemente", C_TEXT);
    for (int i = 0; i < 8 && i < nGames; i++) {
        int g = nGames - 1 - i, x = M + i * 226, y = 456;
        if (homeFor[i] != g && games[g].hasCover) { homeImg[i] = resampleCover(games[g].full, 210, 280, homeImg[i]); homeFor[i] = g; }
        if (games[g].hasCover) drawImg(homeImg[i], x, y, 14); else coverPlaceholder(games[g], x, y, 210, 280, 14);
        drawTextFit(LF_B17, x, y + 294, games[g].title, C_TEXT, 210);
        int bw = badge(x, y + 324, games[g].plat, false); sb.clear(); fmtGameSize(sb, games[g]); drawText(LF_R15, x + bw + 10, y + 326, sb.b, C_MUTED);
    }
    drawText(LF_R17, M, 900, "Use L1 e R1 para trocar de aba. Emuladores: seus jogos por console. Homebrew: o catálogo para baixar.", C_MUTED);
}

// Ordem da aba Downloads: o que está em andamento primeiro, depois o histórico (mais recente em cima).
static int dlOrder(int* out) {
    int n = 0;
    for (int i = 0; i < nQueue; i++) if (dlBusy(queue[i].state)) out[n++] = i;
    for (int i = nQueue - 1; i >= 0; i--) if (!dlBusy(queue[i].state)) out[n++] = i;
    return n;
}
static const int DL_ROWS = 5;

static void drawDownloads() {
    drawText(LF_B17, M, 120, "TRANSFERÊNCIAS", C_CYAN, -1, 2);
    int tx = drawText(LF_B46, M, 142, "Downloads", C_TEXT);
    { int np = 0, nr = 0; for (int i = 0; i < nQueue; i++) { if (games[queue[i].game].romDl) nr++; else np++; }
      sb.clear(); sb.s("Fila de PKG: ").i(np).s(" (/user/data/pkg)  \xE2\x80\xA2  Fila de ROMs: ").i(nr).s(" (/data/lume/roms/<console>)");
      drawTextFit(LF_R17, tx + 26, 166, sb.b, C_MUTED, SW - M - tx - 26); }
    if (!nQueue) { drawText(LF_R20, M, 250, "Nada baixado ainda. Na aba Loja, escolha um item e aperte Triângulo.", C_MUTED); return; }
    int ord[256]; int n = dlOrder(ord);
    if (dlSel >= n) dlSel = n - 1; if (dlSel < 0) dlSel = 0;
    if (dlSel < dlScroll) dlScroll = dlSel; if (dlSel >= dlScroll + DL_ROWS) dlScroll = dlSel - DL_ROWS + 1;
    int y = 236, w = SW - 2 * M - 24;
    for (int k = dlScroll; k < n && k < dlScroll + DL_ROWS; k++) {
        int i = ord[k]; bool foc = zone == Z_LIST && k == dlSel && !actMenu;
        if (foc) glowRound(M, y, w, 124, 16, 24, rgba(38, 228, 245, 90));
        fillRoundV(M, y, w, 124, 16, rgba(24, 22, 60, 215), rgba(14, 13, 38, 225));
        strokeRound(M, y, w, 124, 16, foc ? 3.f : 1.4f, foc ? C_CYAN : (dlBusy(queue[i].state) ? withA(C_CYAN, 110) : rgba(255, 255, 255, 26)));
        drawQueueItem(i, M + 18, y + 18, w - 42, true); y += 136;
    }
    if (n > DL_ROWS) { // barra de rolagem
        int th = DL_ROWS * 136 - 12, bx = SW - M - 8;
        fillRound(bx, 236, 4, th, 2, rgba(255, 255, 255, 20));
        int hh = th * DL_ROWS / n, hy = 236 + (th - hh) * dlScroll / (n - DL_ROWS); fillRound(bx, hy, 4, hh, 2, C_CYAN);
    }
}

static void drawActionMenu() {
    fillRect(0, 0, SW, SH, rgba(3, 4, 14, 170));
    int g = actGame; if (g < 0 || g >= nGames) return;
    int q = queueFind(g);
    int noteLines = (q >= 0 && queue[q].note[0]) ? wrapText(LF_R15, 0, 0, queue[q].note, C_MUTED, 760 - 72, 22, 5, false) : 0;
    int mw = 760, rowH = 64, mh = 128 + noteLines * 22 + nActOpts * (rowH + 10) + 20, mx = (SW - mw) / 2, my = (SH - mh) / 2 - 20;
    glowRound(mx, my, mw, mh, 24, 50, rgba(132, 92, 255, 60));
    fillRoundV(mx, my, mw, mh, 24, rgba(26, 24, 66, 250), rgba(13, 13, 36, 250));
    strokeRound(mx, my, mw, mh, 24, 2, rgba(132, 92, 255, 190), rgba(38, 228, 245, 190), true);
    drawText(LF_B13, mx + 36, my + 30, q >= 0 ? dlLabelFor(g, queue[q].state) : "", q >= 0 ? dlColor(queue[q].state) : C_MUTED, -1, 2);
    drawTextFit(LF_B26, mx + 36, my + 52, games[g].title, C_TEXT, mw - 72);
    if (noteLines) wrapText(LF_R15, mx + 36, my + 94, queue[q].note, queue[q].state == LUME_DL_FAILED ? rgba(255, 150, 170) : C_MUTED, mw - 72, 22, 5, true);
    int y = my + 112 + noteLines * 22 + 16;
    for (int i = 0; i < nActOpts; i++) {
        bool foc = i == actSel; int a = actOpts[i];
        const char* t = a == LUME_ACT_NONE ? "Voltar" : actionLabel(a, g);
        if (foc) glowRound(mx + 30, y, mw - 60, rowH, 32, 18, rgba(38, 228, 245, 90));
        if (foc) fillRoundH(mx + 30, y, mw - 60, rowH, 32, C_CYAN, rgba(110, 170, 255));
        else { fillRound(mx + 30, y, mw - 60, rowH, 32, rgba(255, 255, 255, 12)); strokeRound(mx + 30, y, mw - 60, rowH, 32, 1.4f, rgba(255, 255, 255, 50)); }
        Col tc = foc ? C_INK : (a == LUME_ACT_DELETE_PKG || a == LUME_ACT_CANCEL ? rgba(255, 140, 160) : C_TEXT);
        drawTextC(LF_B20, mx + mw / 2, textYCenter(LF_B20, y, rowH), t, tc);
        y += rowH + 10;
    }
}

static void drawSettings() {
    drawText(LF_B17, M, 120, "PREFERÊNCIAS", C_CYAN, -1, 2);
    drawText(LF_B46, M, 142, "Configurações", C_TEXT);
    // opções editáveis (Cruz muda o valor; esquerda/direita trocam de coluna)
    int w = estreita() ? 720 : 980, y = 222;
    const int lh = LUME_LINUX_OU(52, 56), passo = LUME_LINUX_OU(58, 64);   // Bartop: 4 opções a mais
#ifdef LUME_LINUX
    drawText(LF_B13, M, y, "JOGOS, TELA E SOM", C_MUTED, -1, 2); y += 26;
#else
    drawText(LF_B13, M, y, "EMULADORES E IMAGEM DOS JOGOS", C_MUTED, -1, 2); y += 26;
#endif
    for (int i = 0; i < NSET; i++) {
        const Setting& S = SETTINGS[i]; bool foc = zone == Z_LIST && setSel == i;
        if (foc) glowRound(M, y, w, lh, 14, 18, rgba(38, 228, 245, 80));
        fillRoundV(M, y, w, lh, 14, rgba(24, 22, 60, 215), rgba(14, 13, 38, 225));
        strokeRound(M, y, w, lh, 14, foc ? 3.f : 1.4f, foc ? C_CYAN : rgba(255, 255, 255, 26));
        drawText(LF_B17, M + 22, textYCenter(LF_B17, y, lh), S.label, C_TEXT);
        const char* v = S.ch[S.value]; int vw = textW(LF_B17, v) + 70, vx = M + w - 24 - vw;
        fillRound(vx, y + (lh - 36) / 2, vw, 36, 18, foc ? withA(C_CYAN, 50) : rgba(255, 255, 255, 14));
        drawTextC(LF_B17, vx + vw / 2, textYCenter(LF_B17, y + (lh - 36) / 2, 36), v, foc ? C_TEXT : C_SOFT);
        if (foc) iconCross(vx - 22, y + lh / 2, 12, rgba(120, 170, 255));
        y += passo;
    }
    if (zone == Z_LIST) {
        const char* aj = setSel < NSET ? SETTINGS[setSel].help : setSel == NSET ? PROFILE_HELP : setSel == NSET + 1 && contaAjuda[0] ? contaAjuda : setSel - NSET - 1 < NCLOUD ? CLOUD_HELP[setSel - NSET - 1] : setSel - NSET - 1 == NCLOUD ? "Cruz procura e conecta um controle de PS4, PS5 ou outro Bluetooth. Depois, basta apertar PS para ele conectar." : setSel - NSET - 1 > NCLOUD + 1 ? "Cruz pergunta se é para reiniciar ou desligar o Bartop. Use antes de tirar da tomada, para não perder nada." : "Cruz mostra as redes Wi-Fi em volta. Escolha a sua e digite a senha: o Bartop conecta sozinho nas próximas vezes.";
        if (estreita()) wrapText(LF_R15, M + 4, y + 2, aj, C_SOFT, w, 21, 2, true); else drawTextFit(LF_R15, M + 4, y + 2, aj, C_SOFT, w);
    }
    y += estreita() ? 52 : 28;
    // informações (só leitura)
#ifdef LUME_LINUX
    // Bartop: 3 opções a mais (som, resolução, formato); só o essencial aqui para caber na tela
    if (!estreita()) { drawText(LF_B13, M, y, "PASTAS NO BARTOP", C_MUTED, -1, 2); y += 30; }
    const int nk = 2;
    const char* k[nk] = {"Seus jogos (ROMs)", "Sobre"};
    SB sobre; sobre.clear(); sobre.s("Lume Bartop ").s(bartopVer).s("  •  cores libretro");
    const char* v[nk] = {"/data/lume/roms/<console>  •  saves em /data/lume/saves", sobre.b};
#elif LUME_CLEAN_BUILD
    drawText(LF_B13, M, y, "PASTAS NO PS4", C_MUTED, -1, 2); y += 30;
    const int nk = 3;
    const char* k[nk] = {"Saves e estados", "Pasta dos PKG", "Sobre"};
    const char* v[nk] = {"/data/lume/saves  e  /data/lume/states", "/user/data/pkg (Package Installer do GoldHEN)", "Lume Games " LUME_VERSION_STR " para PS4  \xE2\x80\xA2  Homebrew e Emuladores"};
#else
    drawText(LF_B13, M, y, "PASTAS NO PS4", C_MUTED, -1, 2); y += 30;
    const int nk = 7;
    const char* k[nk] = {"Seus jogos (ROMs)", "Jogos na rede", "BIOS (opcional)", "Saves e estados", "Listas de ROMs", "Pasta dos PKG", "Sobre"};
    const char* v[nk] = {"/data/lume/roms/<console> (nomes do Batocera/RetroBat)  ou  lume/roms no pendrive", "/data/lume-retro/rede.txt (servidor: endereço local, externo, senha)", "/data/lume/bios", "/data/lume/saves  e  /data/lume/states", "/data/lume-retro/listas-roms.txt (links)  ou  /data/lume-retro/listas/*.json", "/user/data/pkg (Package Installer do GoldHEN)", "Lume Games " LUME_VERSION_STR " para PS4  \xE2\x80\xA2  cores libretro"};
#endif
    for (int i = 0; i < nk; i++) { const int kx = estreita() ? 190 : 280; drawText(LF_B15, M, y, k[i], C_SOFT); drawTextFit(LF_R15, M + kx, y, v[i], C_MUTED, w - kx); y += 28; }
    // lado direito: ajuda dos controles no jogo
    int hx = M + w + (estreita() ? 32 : 44), hy = 222, cw = SW - M - hx;
    drawText(LF_B13, hx, hy, LUME_CLEAN_BUILD ? "CONTA LUME E NUVEM" : "CONTA LUME, NUVEM E LISTAS", C_MUTED, -1, 2); hy += 26;
    for (int r = 0; r < NROWR; r++) {
        bool foc = zone == Z_LIST && setSel == NSET + r;
        if (foc) glowRound(hx, hy, cw, 56, 14, 18, rgba(38, 228, 245, 80));
        fillRoundV(hx, hy, cw, 56, 14, rgba(24, 22, 60, 215), rgba(14, 13, 38, 225));
        strokeRound(hx, hy, cw, 56, 14, foc ? 3.f : 1.4f, foc ? C_CYAN : rgba(255, 255, 255, 26));
        if (r == 0) { // 2.4.0: Seu perfil — avatar e apelido (Cruz escolhe o avatar)
            drawAvatar(hx + 14, hy + 9, AV_ROW);
            drawText(LF_B17, hx + 14 + AV_ROW + 14, textYCenter(LF_B17, hy, 56), "Seu perfil", C_TEXT);
            const char* v = !profLinked ? "Entre na conta" : (profNick[0] ? profNick : "Sem apelido");
            v = ellipsize(LF_B15, v, -1, cw - 260);
            int vw = textW(LF_B15, v) + 28, vx = hx + cw - 18 - vw;
            fillRound(vx, hy + 10, vw, 36, 18, foc ? withA(C_CYAN, 50) : rgba(255, 255, 255, 14));
            drawTextC(LF_B15, vx + vw / 2, textYCenter(LF_B15, hy + 10, 36), v, foc ? C_TEXT : C_SOFT);
            hy += 64; continue;
        }
        int i = r - 1;
        const char *rot = LUME_LINUX_OU(i > NCLOUD + 1 ? "Reiniciar ou desligar" : i > NCLOUD ? "Wi-Fi" : i == NCLOUD ? "Controles sem fio" : CLOUD_LABEL[i], CLOUD_LABEL[i]), *val = LUME_LINUX_OU(i > NCLOUD + 1 ? "Escolher" : i > NCLOUD ? wifiLinha : i == NCLOUD ? ctlLinha : cloudVal[i], cloudVal[i]);
        int lw = textW(LF_B17, rot);
        drawText(LF_B17, hx + 20, textYCenter(LF_B17, hy, 56), rot, C_TEXT);
        int maxV = cw - lw - 80; const char* v = ellipsize(LF_B15, val, -1, maxV - 32);
        int vw = textW(LF_B15, v) + 28, vx = hx + cw - 18 - vw;
        fillRound(vx, hy + 10, vw, 36, 18, foc ? withA(C_CYAN, 50) : rgba(255, 255, 255, 14));
        drawTextC(LF_B15, vx + vw / 2, textYCenter(LF_B15, hy + 10, 36), v, foc ? C_TEXT : C_SOFT);
        hy += 64;
    }
    hy += 30;
    drawText(LF_B13, hx, hy, "DURANTE O JOGO", C_MUTED, -1, 2); hy += 32;
    const char* help[7] = {"L3 + R3 (ou segurar o touchpad): menu", "Options = Start   \xE2\x80\xA2   Touchpad = Select", "No menu: salvar e carregar estado,", "trocar disco (PS1), imagem e", "opções do emulador.", "Pastas: os nomes do Batocera e do RetroBat", "(nes, snes, megadrive, psx, mame, fbneo...)"};
#ifdef LUME_LINUX
    help[2] = "No menu: salvar, carregar e trocar disco";
#endif
    const int nh = LUME_LINUX_OU(3, 7);   // Bartop: as pastas já estão na coluna da esquerda
    for (int i = 0; i < nh; i++) { if (i == 5) hy += 18; drawText(LF_R17, hx, hy, help[i], C_SOFT); hy += 30; }
}

static void drawModal() {
    fillRect(0, 0, SW, SH, rgba(3, 4, 14, 196));
    int g = modalGameIndex(); if (g < 0 || g >= nGames) return; const Game& G = games[g];
    int variants = groupSize(g);
    int mx = (SW - 1200) / 2, my = variants > 1 ? 150 : 220, mw = 1200, mh = variants > 1 ? 720 : 500;
    glowRound(mx, my, mw, mh, 26, 60, rgba(132, 92, 255, 60));
    fillRoundV(mx, my, mw, mh, 26, rgba(26, 24, 66, 250), rgba(13, 13, 36, 250));
    strokeRound(mx, my, mw, mh, 26, 2, rgba(132, 92, 255, 190), rgba(38, 228, 245, 190), true);
    // só a capa do card fica na memória: a opção sem capa carregada usa a de outra opção do mesmo jogo
    int cg = g; if (!G.hasCover && variants > 1) for (int o = groupRep[g]; o >= 0; o = groupNext[o]) if (games[o].hasCover) { cg = o; break; }
    const Game& C = games[cg];
    if (modalFor != cg && C.hasCover) { modalImg = resampleCover(C.full, 315, 420, modalImg); modalFor = cg; }
    int ix = mx + 40, iy = my + 40;
    glowRound(ix, iy, 315, 420, 16, 26, rgba(38, 228, 245, 50));
    if (C.hasCover) drawImg(modalImg, ix, iy, 16); else coverPlaceholder(G, ix, iy, 315, 420, 16);
    int x = mx + 395, w = mw - 435, y = my + 44;
    sb.clear(); sb.s(PL_NAME[G.plat]); if (G.genre && *G.genre && !streq(G.genre, PL_NAME[G.plat])) sb.s("  \xE2\x80\xA2  ").s(G.genre); if (G.year > 0) sb.s("  \xE2\x80\xA2  ").i(G.year);
    drawText(LF_B17, x, y, sb.b, plColor(G.plat), -1, 1); y += 30;
    y += wrapText(LF_B46, x, y, G.title, C_TEXT, w, 54, 2, true) * 54 + 10;
    if (variants > 1) {
        sb.clear(); sb.s("Opção ").i(modalOpt + 1).s(" de ").i(variants).s("  -  ").s(G.genre && *G.genre && !G.romDl ? G.genre : "Jogo").s("  -  ").s(sourceLabel(g));
        if (G.titleId && *G.titleId) sb.s("  -  ").s(G.titleId);
        if (G.players && *G.players) sb.s("  -  ").s(G.players);
        drawTextFit(LF_R17, x, y, sb.b, C_CYAN, w); y += 28;
    }
    // chips de informação
    int cx = x; const char* chips[3]; SB s1; s1.clear(); fmtGameSize(s1, G); chips[0] = s1.b; chips[1] = G.players; chips[2] = G.rom ? (isNetGame(G) ? "No servidor (rede)" : "Seu backup") : G.romDl ? "Fila de ROMs" : (G.plat == PL_HB ? "Homebrew autorizado" : (G.plat == PL_EMU ? "Roda no emulador" : "Cópia própria"));
    for (int i = 0; i < 3; i++) { int cw = textW(LF_B15, chips[i]) + 30; fillRound(cx, y, cw, 34, 17, rgba(255, 255, 255, 14)); strokeRound(cx, y, cw, 34, 17, 1.4f, rgba(255, 255, 255, 50)); drawText(LF_B15, cx + 15, textYCenter(LF_B15, y, 34), chips[i], C_SOFT); cx += cw + 10; }
    y += 56;
    if (variants > 1) {
        // 2.4.2: todas as opções deste jogo (fontes, patch, DLC). Cima/baixo escolhe; o botão
        // baixa só a opção marcada.
        wrapText(LF_R20, x, y, G.desc, C_SOFT, w, 31, 1, true); y += 40;
        drawText(LF_B13, x, y, "OPÇÕES PARA BAIXAR", C_MUTED, -1, 2); y += 26;
        const int ROWH = 36, MAXR = 6;
        int first = modalOpt - MAXR / 2; if (first > variants - MAXR) first = variants - MAXR; if (first < 0) first = 0;
        int idx = 0;
        for (int o = groupRep[g]; o >= 0 && idx < first + MAXR; o = groupNext[o], idx++) {
            if (idx < first) continue;
            bool on = idx == modalOpt;
            if (on) { fillRound(x - 10, y - 4, w + 10, ROWH - 4, 10, rgba(38, 228, 245, 40)); strokeRound(x - 10, y - 4, w + 10, ROWH - 4, 10, 1.5f, withA(C_CYAN, 200)); }
            const Game& O = games[o];
            // 2.4.5: "Jogo base • Archive", "Patch • Torrent", "DLC • Fast"…
            const char* tipo = (O.genre && *O.genre && !streq(O.genre, "Jogo")) ? O.genre : "Jogo base";
            char rot[90]; if (O.romDl) { romOptionLabel(O, rot, sizeof rot); tipo = rot; }
            SB r; r.clear(); r.s(on ? "\xE2\x96\xB6  " : "    ").s(tipo).s("  \xE2\x80\xA2  ").s(sourceLabel(o));
            SB z; z.clear(); fmtGameSize(z, O); if (z.b[0]) r.s("  \xE2\x80\xA2  ").s(z.b);
            const char* rg = fastRegionLabel(O); if (!O.romDl && !streq(rg, "Região")) r.s("  •  ").s(rg);
            if (O.players && *O.players) r.s("  \xE2\x80\xA2  ").s(O.players);
            int qo = queueFind(o); if (qo >= 0) r.s("  \xE2\x80\xA2  ").s(dlLabel(queue[qo].state));
            drawTextFit(LF_B15, x, textYCenter(LF_B15, y - 4, ROWH - 4), r.b, on ? C_TEXT : C_SOFT, w - 8);
            y += ROWH;
        }
        if (variants > MAXR) { sb.clear(); sb.i(first + 1).s("–").i(imin(first + MAXR, variants)).s(" de ").i(variants); drawText(LF_R13, x, y, sb.b, C_MUTED); }
    } else
    wrapText(LF_R20, x, y, G.desc, C_SOFT, w, 31, 4, true);
    int pa = primaryAction(g);
    const char* p = actionLabel(pa, g);
    int by = my + mh - 40 - 58, b1w = textW(LF_B20, p) + 84, b2w = textW(LF_B20, "Voltar") + 80;
    int q = queueFind(g);
    if (q >= 0 && (queue[q].state == LUME_DL_DOWNLOADING || queue[q].state == LUME_DL_INSTALLING)) {
        sb.clear(); sb.s(dlLabel(queue[q].state)).s("  ").i((int)(queue[q].prog * 100)).s("%");
        drawText(LF_B17, x, by - 34, sb.b, dlColor(queue[q].state)); progressBar(x + textW(LF_B17, sb.b) + 16, by - 26, 300, 8, queue[q].prog);
    }
    if (modalBtn == 0) glowRound(x, by, b1w, 58, 29, 22, rgba(38, 228, 245, 110));
    fillRoundH(x, by, b1w, 58, 29, modalBtn == 0 ? C_CYAN : rgba(60, 70, 120), modalBtn == 0 ? rgba(110, 170, 255) : rgba(50, 54, 100));
    iconTriangle(x + 32, by + 29, 13, modalBtn == 0 ? C_INK : C_SOFT);
    drawText(LF_B20, x + 56, textYCenter(LF_B20, by, 58), p, modalBtn == 0 ? C_INK : C_TEXT);
    int b2x = x + b1w + 16;
    fillRound(b2x, by, b2w, 58, 29, modalBtn == 1 ? rgba(255, 255, 255, 40) : rgba(255, 255, 255, 12));
    strokeRound(b2x, by, b2w, 58, 29, modalBtn == 1 ? 2.5f : 1.5f, modalBtn == 1 ? C_CYAN : rgba(255, 255, 255, 70));
    iconCircle(b2x + 30, by + 29, 12, rgba(255, 96, 128));
    drawText(LF_B20, b2x + 52, textYCenter(LF_B20, by, 58), "Voltar", C_TEXT);
}

// ---------------------------------------------------------------- Comunidade (salas do Lume Desktop)
// Os dados chegam prontos de lume_comunidade.cpp (rede numa thread) por lume_comm_ui_*; aqui só desenho e controle.
// commEst: 0 sem conta, 1 carregando, 2 pronto, 3 falta aceitar as regras, 4 sem permissão (banido/silenciado).
enum { COMM_SALAS = 40, COMM_MSGS = 150, COMM_REGRAS = 10 };
struct CommSala { char nome[64], tema[160]; int aqui, total; };
struct CommMsg { char nick[48], texto[520], quando[24]; int minha; };
static CommSala commSalas[COMM_SALAS]; static int nCommSalas;
static CommMsg commMsgs[COMM_MSGS]; static int nCommMsgs;
static char commRegras[COMM_REGRAS][300]; static int nCommRegras;
static int commEst = 1; static char commAviso[200];
static int commSel = 0, commAberta = -1, commRolagem = 0;   // sala com foco, sala aberta, mensagens acima do fim
static char commTexto[512], commEnviar[512];                 // escrevendo / já mandado (o app lê)
static bool kbChat = false;                                  // teclado escrevendo mensagem (não busca)
static void commDigitar(char c); static void commApagar(); static void commMandar();   // (abaixo, com a tela)
static void scpy(char* d, int n, const char* s) { int k = 0; if (s) while (s[k] && k < n - 1) { d[k] = s[k]; k++; } d[k] = 0; }
// ---------------------------------------------------------------- teclado de busca (Quadrado)
// O teclado do sistema fechava na primeira letra; este é desenhado pelo Lume e filtra a grade a cada tecla.
static const char* const KB_ROWS[4] = {"1234567890", "QWERTYUIOP", "ASDFGHJKL-", "ZXCVBNM&'."};
static const char* const KB_ROWS_CHAT[4] = {"1234567890", "QWERTYUIOP", "ASDFGHJKL.", "ZXCVBNM,?!"};   // mensagem da Comunidade
static const char* const* kbRows() { return kbChat ? KB_ROWS_CHAT : KB_ROWS; }
static const char* const KB_SPECIAL[4] = {"Espa\xC3\xA7o", "Apagar", "Limpar", "Pronto"};
static const int KB_SPAN[5] = {0, 4, 6, 8, 10};   // colunas de cada tecla da última fileira
static int kbSpecialOf(int col) { int k = 0; while (k < 3 && col >= KB_SPAN[k + 1]) k++; return k; }
static const int KB_KW = 84, KB_KH = 56, KB_G = 8, KB_PAD = 28;
static const int KB_W = 10 * KB_KW + 9 * KB_G + 2 * KB_PAD, KB_H = KB_PAD + 60 + 18 + 5 * KB_KH + 4 * KB_G + KB_PAD;
static void drawKeyboard() {
    int gw = COLS * CW + (COLS - 1) * GAP, px = GX + (gw - KB_W) / 2, py = 1004 - KB_H;
    glowRound(px, py, KB_W, KB_H, 26, 40, rgba(0, 0, 0, 190));
    fillRoundV(px, py, KB_W, KB_H, 26, rgba(26, 24, 66, 250), rgba(13, 13, 36, 250));
    strokeRound(px, py, KB_W, KB_H, 26, 2, rgba(132, 92, 255, 190), rgba(38, 228, 245, 190), true);
    int fx = px + KB_PAD, fy = py + KB_PAD, fw = KB_W - 2 * KB_PAD;
    fillRound(fx, fy, fw, 60, 30, rgba(0, 0, 0, 90)); strokeRound(fx, fy, fw, 60, 30, 2, C_CYAN);
    iconSearch(fx + 32, fy + 30, 24, C_CYAN);
    int tx = fx + 58;
    const char* kq = kbChat ? commTexto : searchQ;   // Comunidade: o texto da mensagem
    if (kq[0]) { const char* vis = kq; while (textW(LF_B22, vis) > fw - 300 && *vis) { vis++; while ((*vis & 0xC0) == 0x80) vis++; } tx = drawText(LF_B22, tx, textYCenter(LF_B22, fy, 60), vis, C_TEXT); }
    else drawText(LF_R20, tx, textYCenter(LF_R20, fy, 60), kbChat ? "Escreva a mensagem" : "Digite o nome", C_MUTED);
    if (kq[0] && ((nowMs / 500) & 1) == 0) fillRect(tx + 3, fy + 16, 3, 28, C_CYAN);
    sb.clear(); if (kbChat) sb.s("Options: enviar"); else sb.i(nVis).s(nVis == 1 ? " resultado" : " resultados");
    drawTextR(LF_B17, fx + fw - 26, textYCenter(LF_B17, fy, 60), sb.b, kq[0] ? C_CYAN : C_MUTED);
    int ky0 = fy + 60 + 18;
    for (int r = 0; r < 5; r++) {
        int ky = ky0 + r * (KB_KH + KB_G);
        int nk = r < 4 ? 10 : 4;
        for (int k = 0; k < nk; k++) {
            int c0 = r < 4 ? k : KB_SPAN[k], c1 = r < 4 ? k + 1 : KB_SPAN[k + 1];
            int kx = fx + c0 * (KB_KW + KB_G), kw = (c1 - c0) * KB_KW + (c1 - c0 - 1) * KB_G;
            bool foc = kbRow == r && (r < 4 ? kbCol == k : kbSpecialOf(kbCol) == k);
            bool done = r == 4 && k == 3;
            if (foc) { glowRound(kx, ky, kw, KB_KH, 14, 14, rgba(38, 228, 245, 110)); fillRoundH(kx, ky, kw, KB_KH, 14, C_CYAN, rgba(110, 170, 255)); }
            else { fillRound(kx, ky, kw, KB_KH, 14, done ? rgba(38, 228, 245, 46) : rgba(255, 255, 255, 16)); strokeRound(kx, ky, kw, KB_KH, 14, 1.3f, rgba(255, 255, 255, 50)); }
            Col tc = foc ? C_INK : C_TEXT;
            if (r < 4) { char s2[2] = {kbRows()[r][k], 0}; drawTextC(LF_B22, kx + kw / 2, textYCenter(LF_B22, ky, KB_KH), s2, tc); }
            else {
                const char* lab = (k == 3 && kbChat) ? "Enviar" : KB_SPECIAL[k]; int lw = textW(LF_B17, lab), ix = kx + (kw - lw) / 2;
                if (k == 0) { iconTriangle(ix - 22, ky + KB_KH / 2, 11, foc ? C_INK : rgba(70, 224, 180)); ix += 10; }
                if (k == 1) { iconSquare(ix - 22, ky + KB_KH / 2, 11, foc ? C_INK : rgba(236, 120, 230)); ix += 10; }
                if (k == 3) { iconOptions(ix - 18, ky + KB_KH / 2, tc); ix += 10; }
                drawText(LF_B17, ix, textYCenter(LF_B17, ky, KB_KH), lab, tc);
            }
        }
    }
}
static void searchLive() { rebuildVisible(false); sel = 0; scrollRow = 0; dirty = true; }
static void openKeyboard() {
    kbChat = false; kbOn = true; kbRow = 1; kbCol = 0; modal = false; actMenu = false;
    int n = 0; while (searchQ[n] && n < 127) { kbBefore[n] = searchQ[n]; n++; } kbBefore[n] = 0;
    dirty = true;
}
static void closeKeyboard() {
    kbOn = false;
    if (kbChat) { kbChat = false; dirty = true; return; }   // Comunidade: o texto fica guardado para depois
    zone = nVis ? Z_GRID : Z_FILTER; rowSel = filterSel;
    if (searchQ[0]) { SB t; t.clear(); t.i(nVis).s(nVis == 1 ? " resultado para " : " resultados para ").s(searchQ); toast(t.b); }
    dirty = true;
}
static void kbType(char c) {
    if (kbChat) { commDigitar(c); return; }
    int n = slen(searchQ); if (n >= 120) return;
    if (c == ' ' && (n == 0 || searchQ[n - 1] == ' ')) return;
    searchQ[n] = c; searchQ[n + 1] = 0; searchLive();
}
static void kbBack() {
    if (kbChat) { commApagar(); return; }
    int n = slen(searchQ); if (!n) return;
    n--; while (n > 0 && (searchQ[n] & 0xC0) == 0x80) n--;   // apaga o caractere inteiro (UTF-8)
    searchQ[n] = 0; searchLive();
}
static void kbPress(int b) {
    if (kbChat && b == LB_OPTIONS) { commMandar(); return; }
    if (b == LB_CIRCLE || b == LB_OPTIONS) { closeKeyboard(); return; }
    if (b == LB_SQUARE) { kbBack(); return; }
    if (b == LB_TRIANGLE) { kbType(' '); return; }
    if (b == LB_UP) { if (kbRow > 0) kbRow--; return; }
    if (b == LB_DOWN) { if (kbRow < 4) kbRow++; return; }
    if (b == LB_LEFT) { if (kbRow == 4) { int k = kbSpecialOf(kbCol); kbCol = KB_SPAN[k > 0 ? k - 1 : 3]; } else kbCol = (kbCol + 9) % 10; return; }
    if (b == LB_RIGHT) { if (kbRow == 4) { int k = kbSpecialOf(kbCol); kbCol = KB_SPAN[k < 3 ? k + 1 : 0]; } else kbCol = (kbCol + 1) % 10; return; }
    if (b == LB_CROSS) {
        if (kbRow < 4) { kbType(kbRows()[kbRow][kbCol]); return; }
        switch (kbSpecialOf(kbCol)) {
            case 0: kbType(' '); break;
            case 1: kbBack(); break;
            case 2: if (kbChat) { commTexto[0] = 0; dirty = true; } else { searchQ[0] = 0; searchLive(); } break;
            default: if (kbChat) commMandar(); else closeKeyboard(); break;
        }
    }
}

// ---------------------------------------------------------------- Comunidade: tela
static void commDigitar(char c) {
    int n = slen(commTexto); if (n >= 480) return;
    if (c == ' ' && (n == 0 || commTexto[n - 1] == ' ')) return;
    // letra minúscula, exceto no começo e depois de . ? ! (o teclado só tem maiúsculas)
    bool maiuscula = n == 0;
    { int k = n - 1; while (k >= 0 && commTexto[k] == ' ') k--; if (k >= 0 && (commTexto[k] == '.' || commTexto[k] == '?' || commTexto[k] == '!') && k < n - 1) maiuscula = true; }
    if (c >= 'A' && c <= 'Z' && !maiuscula) c = (char)(c + 32);
    commTexto[n] = c; commTexto[n + 1] = 0; dirty = true;
}
static void commApagar() {
    int n = slen(commTexto); if (!n) return;
    n--; while (n > 0 && (commTexto[n] & 0xC0) == 0x80) n--;
    commTexto[n] = 0; dirty = true;
}
static void commMandar() {
    kbOn = false; kbChat = false; dirty = true;
    int n = slen(commTexto); while (n > 0 && commTexto[n - 1] == ' ') commTexto[--n] = 0;
    if (!n) { toast("Mensagem vazia: nada foi enviado"); return; }
    if (commAberta < 0) { toast("Abra uma sala para mandar mensagem"); return; }
    scpy(commEnviar, sizeof commEnviar, commTexto); commTexto[0] = 0; commRolagem = 0;
    pushAction(LUME_ACT_COMM, 1); toast("Enviando\xE2\x80\xA6");
}
static void commPress(int b) {
    if (commEst == 0) { if (b == LB_CROSS) pushAction(LUME_ACT_CLOUD, 0); return; }          // entrar na Conta Lume
    if (commEst == 3) { if (b == LB_CROSS) { pushAction(LUME_ACT_COMM, 2); toast("Aceitando as regras\xE2\x80\xA6"); } return; }
    if (b == LB_SQUARE) { pushAction(LUME_ACT_COMM, 3); toast("Atualizando a Comunidade\xE2\x80\xA6"); return; }
    if (commAberta < 0) {   // lista de salas
        if (b == LB_UP && commSel > 0) commSel--;
        else if (b == LB_DOWN && commSel < nCommSalas - 1) commSel++;
        else if (b == LB_CROSS && nCommSalas) { commAberta = commSel; commRolagem = 0; nCommMsgs = 0; pushAction(LUME_ACT_COMM, 0); }
        dirty = true; return;
    }
    if (b == LB_CIRCLE) { commAberta = -1; commRolagem = 0; dirty = true; return; }
    if (b == LB_UP && commRolagem < nCommMsgs - 1) commRolagem++;
    else if (b == LB_DOWN && commRolagem > 0) commRolagem--;
    else if (b == LB_TRIANGLE || b == LB_CROSS) { kbChat = true; kbOn = true; kbRow = 1; kbCol = 0; }
    dirty = true;
}
static void commPainel(int x, int y, int w, int h) {
    fillRoundV(x, y, w, h, 22, rgba(26, 24, 66, 200), rgba(13, 13, 36, 200));
    strokeRound(x, y, w, h, 22, 1.5f, rgba(255, 255, 255, 40));
}
static void drawCommunity() {
    drawText(LF_B17, M, 120, "SALAS DO LUME", C_CYAN, -1, 2);
    drawText(LF_B46, M, 142, "Comunidade", C_TEXT);
    int top = 236, bot = FOOT_Y - 24;
    if (commEst != 2) {   // sem conta, carregando, regras ou sem permissão: um painel no meio
        int w = 1100, h = commEst == 3 ? 600 : 300, x = (SW - w) / 2, y = top + 20;
        commPainel(x, y, w, h);
        int tx = x + 56, tw = w - 112, ty = y + 50;
        const char* tit = commEst == 0 ? "Entre na sua Conta Lume" : commEst == 1 ? "Carregando a Comunidade\xE2\x80\xA6" : commEst == 3 ? "Regras da Comunidade" : "Comunidade indispon\xC3\xADvel";
        drawTextFit(LF_B22, tx, ty, tit, C_TEXT, tw); ty += 50;
        if (commEst == 3) {
            for (int i = 0; i < nCommRegras; i++) { sb.clear(); sb.s("\xE2\x80\xA2  ").s(commRegras[i]); ty += wrapText(LF_R17, tx, ty, sb.b, C_SOFT, tw, 27, 3, true) * 27 + 10; }
            drawText(LF_B17, tx, y + h - 60, "Cruz: aceito as regras", C_CYAN);
        } else if (commEst == 0) {
            wrapText(LF_R20, tx, ty, "A Comunidade usa a mesma conta do Lume Desktop e do PS4. Aperte Cruz para entrar com um c\xC3\xB3""digo na tela (sem digitar senha).", C_SOFT, tw, 31, 4, true);
        }
        if (commAviso[0] && commEst != 0) wrapText(LF_R17, tx, y + h - (commEst == 3 ? 100 : 80), commAviso, C_MUTED, tw, 26, 2, true);
        return;
    }
    // salas à esquerda
    int lw = estreita() ? 440 : 560, lx = M; commPainel(lx, top, lw, bot - top);
    if (commSel >= nCommSalas) commSel = nCommSalas ? nCommSalas - 1 : 0;
    int rowH = 86, vis = (bot - top - 24) / rowH, ini = commSel >= vis ? commSel - vis + 1 : 0;
    if (!nCommSalas) drawText(LF_R17, lx + 28, top + 30, commAviso[0] ? commAviso : "Nenhuma sala ainda.", C_MUTED);
    for (int i = ini; i < nCommSalas && i < ini + vis; i++) {
        int ry = top + 12 + (i - ini) * rowH; bool foc = commAberta < 0 && i == commSel, aberta = i == commAberta;
        if (foc) { glowRound(lx + 10, ry, lw - 20, rowH - 8, 16, 14, rgba(38, 228, 245, 90)); fillRound(lx + 10, ry, lw - 20, rowH - 8, 16, rgba(38, 228, 245, 40)); strokeRound(lx + 10, ry, lw - 20, rowH - 8, 16, 2, C_CYAN); }
        else if (aberta) fillRound(lx + 10, ry, lw - 20, rowH - 8, 16, rgba(255, 255, 255, 18));
        sb.clear(); sb.s("#").s(commSalas[i].nome);
        drawTextFit(LF_B20, lx + 30, ry + 14, sb.b, C_TEXT, lw - 170);
        sb.clear(); sb.i(commSalas[i].aqui).s(commSalas[i].aqui == 1 ? " aqui" : " aqui");
        drawTextR(LF_R15, lx + lw - 30, ry + 18, sb.b, commSalas[i].aqui ? C_CYAN : C_MUTED);
        drawTextFit(LF_R15, lx + 30, ry + 46, commSalas[i].tema[0] ? commSalas[i].tema : " ", C_MUTED, lw - 60);
    }
    // mensagens à direita (as mais novas embaixo)
    int mx = lx + lw + 24, mw = SW - M - mx; commPainel(mx, top, mw, bot - top);
    if (commAberta < 0 || commAberta >= nCommSalas) {
        wrapText(LF_R20, mx + 40, top + 40, "Escolha uma sala e aperte Cruz para ver as conversas. Para escrever, abra a sala e aperte Tri\xC3\xA2ngulo.", C_MUTED, mw - 80, 31, 3, true);
        return;
    }
    sb.clear(); sb.s("#").s(commSalas[commAberta].nome); drawTextFit(LF_B22, mx + 32, top + 22, sb.b, C_TEXT, mw - 64);
    int y = bot - 24, tw = mw - 64;
    if (!nCommMsgs) drawText(LF_R17, mx + 32, top + 80, "Nenhuma mensagem ainda. Aperte Tri\xC3\xA2ngulo e diga oi!", C_MUTED);
    if (commRolagem > nCommMsgs - 1) commRolagem = nCommMsgs ? nCommMsgs - 1 : 0;
    for (int i = nCommMsgs - 1 - commRolagem; i >= 0; i--) {
        const CommMsg& m = commMsgs[i];
        int linhas = wrapText(LF_R17, 0, 0, m.texto, C_TEXT, tw - 24, 27, 6, false); if (linhas < 1) linhas = 1;
        int h = 34 + linhas * 27 + 14;
        if (y - h < top + 70) break;
        y -= h;
        fillRound(mx + 20, y, mw - 40, h - 8, 14, m.minha ? rgba(38, 228, 245, 26) : rgba(255, 255, 255, 12));
        int nx = drawText(LF_B17, mx + 34, y + 8, m.nick[0] ? m.nick : "Jogador Lume", m.minha ? C_CYAN : C_TEXT);
        drawText(LF_R15, nx + 14, y + 10, m.quando, C_MUTED);
        wrapText(LF_R17, mx + 34, y + 36, m.texto, C_SOFT, tw - 24, 27, 6, true);
    }
}
#ifdef LUME_LINUX
// ---------------------------------------------------------------- Wi-Fi (Configurações > Wi-Fi)
// As redes vêm prontas do app (linux/app/compat/lume_wifi.cpp); aqui só a lista, o teclado da senha e o controle.
enum { WIFI_MAX = 40, WIFI_SENHA = 64 };
struct WifiRede { char id[200], nome[100]; int forca, senha, salva, ligada; };
static WifiRede wifiRedes[WIFI_MAX]; static int nWifi = 0;
static bool wifiOn = false, wifiTeclado = false, wifiOcupado = false;
static int wifiSel = 0, wifiPag = 0, wifiRow = 1, wifiCol = 0;
static char wifiAviso[200] = "", wifiSenha[WIFI_SENHA + 1] = "", wifiId[200] = "", wifiNome[100] = "";
static const char* const WIFI_TECLAS[3][4] = {
    {"1234567890", "qwertyuiop", "asdfghjkl-", "zxcvbnm_.@"},
    {"1234567890", "QWERTYUIOP", "ASDFGHJKL-", "ZXCVBNM_.@"},
    {"1234567890", "!\"#$%&'()*", "+,/:;<=>?[", "\\]^`{|}~-_"}};
static const char* wifiEspecial(int k) { return k == 0 ? (wifiPag == 1 ? "abc" : "ABC") : k == 1 ? (wifiPag == 2 ? "abc" : "#+=") : k == 2 ? "Espaço" : k == 3 ? "Apagar" : "Conectar"; }
static void wifiAbrir() { wifiOn = true; wifiTeclado = false; wifiSel = 0; nWifi = 0; wifiOcupado = true; scpy(wifiAviso, sizeof wifiAviso, "Procurando redes…"); pushAction(LUME_ACT_WIFI, 0); }
static void wifiConectar() {
    if (wifiTeclado && slen(wifiSenha) < 8) { toast("A senha do Wi-Fi tem pelo menos 8 caracteres"); return; }
    wifiTeclado = false; wifiOcupado = true;
    SB t; t.clear(); t.s("Conectando em ").s(wifiNome).s("…"); scpy(wifiAviso, sizeof wifiAviso, t.b);
    pushAction(LUME_ACT_WIFI, 1);
}
static void wifiTecla(char c) { int n = slen(wifiSenha); if (n < WIFI_SENHA - 1) { wifiSenha[n] = c; wifiSenha[n + 1] = 0; } }
static void wifiPress(int b) {
    if (wifiTeclado) {
        if (b == LB_CIRCLE) { wifiTeclado = false; wifiSenha[0] = 0; }
        else if (b == LB_OPTIONS) wifiConectar();
        else if (b == LB_SQUARE) { int n = slen(wifiSenha); if (n) wifiSenha[n - 1] = 0; }
        else if (b == LB_L1 || b == LB_TRIANGLE) wifiPag = wifiPag == 1 ? 0 : 1;
        else if (b == LB_R1) wifiPag = wifiPag == 2 ? 0 : 2;
        else if (b == LB_UP) { if (wifiRow > 0) wifiRow--; }
        else if (b == LB_DOWN) { if (wifiRow < 4) wifiRow++; }
        else if (b == LB_LEFT) wifiCol = wifiRow == 4 ? (wifiCol / 2 + 4) % 5 * 2 : (wifiCol + 9) % 10;
        else if (b == LB_RIGHT) wifiCol = wifiRow == 4 ? (wifiCol / 2 + 1) % 5 * 2 : (wifiCol + 1) % 10;
        else if (b == LB_CROSS) {
            if (wifiRow < 4) { wifiTecla(WIFI_TECLAS[wifiPag][wifiRow][wifiCol]); return; }
            switch (wifiCol / 2) {
                case 0: wifiPag = wifiPag == 1 ? 0 : 1; break;
                case 1: wifiPag = wifiPag == 2 ? 0 : 2; break;
                case 2: wifiTecla(' '); break;
                case 3: { int n = slen(wifiSenha); if (n) wifiSenha[n - 1] = 0; } break;
                default: wifiConectar();
            }
        }
        return;
    }
    if (b == LB_CIRCLE) { wifiOn = false; pushAction(LUME_ACT_WIFI, 3); return; }
    if (b == LB_UP) { if (wifiSel > 0) wifiSel--; return; }
    if (b == LB_DOWN) { if (wifiSel < nWifi - 1) wifiSel++; return; }
    if (wifiOcupado) return;   // procurando ou conectando: espera o resultado
    if (b == LB_SQUARE) { wifiOcupado = true; scpy(wifiAviso, sizeof wifiAviso, "Procurando redes…"); pushAction(LUME_ACT_WIFI, 0); return; }
    if (!nWifi) return;
    const WifiRede& r = wifiRedes[wifiSel];
    if (b != LB_CROSS && b != LB_TRIANGLE) return;
    scpy(wifiId, sizeof wifiId, r.id); scpy(wifiNome, sizeof wifiNome, r.nome); wifiSenha[0] = 0;
    if (b == LB_TRIANGLE) { if (r.salva) { wifiOcupado = true; scpy(wifiAviso, sizeof wifiAviso, "Esquecendo a rede…"); pushAction(LUME_ACT_WIFI, 2); } return; }
    if (r.ligada) { toast("Já conectado nesta rede"); return; }
    if (r.senha == 2) { toast("Esta rede pede usuário ou usa proteção antiga: não dá para usar aqui"); return; }
    if (r.senha && !r.salva) { wifiTeclado = true; wifiPag = 0; wifiRow = 1; wifiCol = 0; return; }
    wifiConectar();
}
static void iconWifi(int x, int y, int forca, Col c) {   // quatro barrinhas
    for (int i = 0; i < 4; i++) { int h = 8 + i * 6; fillRound(x + i * 9, y + 26 - h, 6, h, 2, forca > i * 25 ? c : rgba(255, 255, 255, 40)); }
}
static void drawWifi() {
    const int mw = 1120, mh = 780, mx = (SW - mw) / 2, my = (SH - mh) / 2 - 10, x = mx + 56, w = mw - 112; int y = my + 44;
    fillRect(0, 0, SW, SH, rgba(3, 4, 14, 214));
    glowRound(mx, my, mw, mh, 26, 60, rgba(38, 228, 245, 50));
    fillRoundV(mx, my, mw, mh, 26, rgba(26, 24, 66, 252), rgba(13, 13, 36, 252));
    strokeRound(mx, my, mw, mh, 26, 2, rgba(132, 92, 255, 190), rgba(38, 228, 245, 190), true);
    drawText(LF_B13, x, y, "WI-FI", C_CYAN, -1, 2); y += 26;
    if (wifiTeclado) {
        SB t; t.clear(); t.s("Senha de ").s(wifiNome); drawTextFit(LF_B30, x, y, t.b, C_TEXT, w); y += 62;
        fillRound(x, y, w, 72, 20, rgba(0, 0, 0, 90)); strokeRound(x, y, w, 72, 20, 2, C_CYAN);
        const char* v = wifiSenha; while (*v && textW(LF_B26, v) > w - 70) v++;
        int tx = x + 28;
        if (*v) tx = drawText(LF_B26, tx, textYCenter(LF_B26, y, 72), v, C_TEXT); else drawText(LF_R20, tx, textYCenter(LF_R20, y, 72), "Digite a senha (maiúsculas e minúsculas fazem diferença)", C_MUTED);
        if (*v) fillRect(tx + 4, y + 20, 3, 32, C_CYAN);
        y += 96;
        const int g = 10, kw = (w - 9 * g) / 10, kh = 72;
        for (int r = 0; r < 5; r++, y += kh + g) for (int k = 0; k < (r < 4 ? 10 : 5); k++) {
            int c = r < 4 ? k : k * 2, kx = x + c * (kw + g), tw = r < 4 ? kw : kw * 2 + g; bool foc = wifiRow == r && (r < 4 ? wifiCol == k : wifiCol / 2 == k);
            if (foc) { glowRound(kx, y, tw, kh, 14, 14, rgba(38, 228, 245, 110)); fillRoundH(kx, y, tw, kh, 14, C_CYAN, rgba(110, 170, 255)); }
            else { fillRound(kx, y, tw, kh, 14, r == 4 && k == 4 ? rgba(38, 228, 245, 46) : rgba(255, 255, 255, 16)); strokeRound(kx, y, tw, kh, 14, 1.3f, rgba(255, 255, 255, 50)); }
            char s2[2] = {r < 4 ? WIFI_TECLAS[wifiPag][r][k] : (char)0, 0};
            if (r < 4) drawTextC(LF_B26, kx + tw / 2, textYCenter(LF_B26, y, kh), s2, foc ? C_INK : C_TEXT);
            else drawTextC(LF_B20, kx + tw / 2, textYCenter(LF_B20, y, kh), wifiEspecial(k), foc ? C_INK : C_TEXT);
        }
        return;
    }
    drawText(LF_B30, x, y, "Escolha a sua rede", C_TEXT); y += 48;
    drawTextFit(LF_R20, x, y, wifiAviso, wifiOcupado ? C_CYAN : C_SOFT, w); y += 44;
    if (wifiSel >= nWifi) wifiSel = nWifi ? nWifi - 1 : 0;
    const int lh = 70, vis = 7, ini = wifiSel >= vis ? wifiSel - vis + 1 : 0;
    for (int i = ini; i < nWifi && i < ini + vis; i++, y += lh + 10) {
        const WifiRede& r = wifiRedes[i]; bool foc = i == wifiSel;
        if (foc) glowRound(x, y, w, lh, 16, 18, rgba(38, 228, 245, 80));
        fillRound(x, y, w, lh, 16, foc ? rgba(38, 228, 245, 40) : rgba(255, 255, 255, 12)); strokeRound(x, y, w, lh, 16, foc ? 3.f : 1.4f, foc ? C_CYAN : rgba(255, 255, 255, 40));
        iconWifi(x + 26, y + 22, r.forca, r.ligada ? C_GREEN : C_CYAN);
        const char* e = r.ligada ? "Conectado" : r.salva ? "Salva" : r.senha == 2 ? "Não compatível" : r.senha ? "Com senha" : "Aberta";
        drawTextR(LF_B17, x + w - 26, textYCenter(LF_B17, y, lh), e, r.ligada ? C_GREEN : C_MUTED);
        drawTextFit(LF_B22, x + 84, textYCenter(LF_B22, y, lh), r.nome, C_TEXT, w - 84 - 50 - textW(LF_B17, e));
    }
    if (nWifi > vis) { SB t; t.clear(); t.i(wifiSel + 1).s(" de ").i(nWifi); drawTextR(LF_R15, x + w, my + 52, t.b, C_MUTED); }
}
// ---------------------------------------------------------------- Controles sem fio (Configurações > Controles sem fio)
// Quem procura e pareia é o app (linux/app/compat/lume_controles.cpp). Abrir a janela já começa a procurar.
enum { CTL_MAX = 16 };
struct Controle { char id[20], nome[64]; int ligado, bateria; };
static Controle ctls[CTL_MAX]; static int nCtl = 0, ctlSel = 0;
static bool ctlOn = false, ctlOcupado = false;
static char ctlAviso[160] = "", ctlId[20] = "";
static void ctlProcurar() { ctlOcupado = true; scpy(ctlAviso, sizeof ctlAviso, "Procurando controles…"); pushAction(LUME_ACT_CONTROLES, 0); }
static void ctlAbrir() { ctlOn = true; ctlSel = 0; if (!ctlOcupado) ctlProcurar(); }   // fechou no meio da procura: ela continua
static void ctlPress(int b) {
    if (b == LB_CIRCLE) { ctlOn = false; pushAction(LUME_ACT_CONTROLES, 2); }
    else if (b == LB_UP) { if (ctlSel > 0) ctlSel--; }
    else if (b == LB_DOWN) { if (ctlSel < nCtl - 1) ctlSel++; }
    else if (ctlOcupado) return;
    else if (b == LB_CROSS) ctlProcurar();
    else if (b == LB_TRIANGLE && ctlSel < nCtl) {
        if (ctls[ctlSel].ligado) { toast("Desligue o controle antes de esquecer"); return; }   // pode ser o que está na mão da pessoa
        scpy(ctlId, sizeof ctlId, ctls[ctlSel].id); ctlOcupado = true; scpy(ctlAviso, sizeof ctlAviso, "Esquecendo o controle…"); pushAction(LUME_ACT_CONTROLES, 1);
    }
}
static void drawControles() {
    const int mw = 1120, mh = 780, mx = (SW - mw) / 2, my = (SH - mh) / 2 - 10, x = mx + 56, w = mw - 112; int y = my + 44;
    fillRect(0, 0, SW, SH, rgba(3, 4, 14, 214));
    glowRound(mx, my, mw, mh, 26, 60, rgba(38, 228, 245, 50));
    fillRoundV(mx, my, mw, mh, 26, rgba(26, 24, 66, 252), rgba(13, 13, 36, 252));
    strokeRound(mx, my, mw, mh, 26, 2, rgba(132, 92, 255, 190), rgba(38, 228, 245, 190), true);
    drawText(LF_B13, x, y, "CONTROLES SEM FIO", C_CYAN, -1, 2); y += 26;
    drawText(LF_B30, x, y, "Conectar um controle", C_TEXT); y += 52;
    static const char* const COMO[4][2] = {{"PS4", "Segure SHARE e PS juntos até a luz piscar rápido."}, {"PS5", "Segure CREATE e PS juntos até a luz piscar rápido."},
                                           {"PS3", "Ligue pelo cabo USB uma vez e aperte PS."}, {"Outros", "Segure o botão de parear do controle."}};
    for (int i = 0; i < 4; i++, y += 34) { drawText(LF_B20, x, y, COMO[i][0], C_TEXT); drawTextFit(LF_R20, x + 100, y, COMO[i][1], C_SOFT, w - 100); }
    y += 14; drawTextFit(LF_B20, x, y, ctlAviso, ctlOcupado ? C_CYAN : C_TEXT, w); y += 50;
    drawText(LF_B13, x, y, nCtl ? "JÁ PAREADOS" : "NENHUM CONTROLE PAREADO AINDA", C_MUTED, -1, 2); y += 28;
    if (ctlSel >= nCtl) ctlSel = nCtl ? nCtl - 1 : 0;
    const int lh = 64, vis = 5, ini = ctlSel >= vis ? ctlSel - vis + 1 : 0;
    for (int i = ini; i < nCtl && i < ini + vis; i++, y += lh + 8) {
        const Controle& c = ctls[i]; bool foc = i == ctlSel;
        fillRound(x, y, w, lh, 16, foc ? rgba(38, 228, 245, 40) : rgba(255, 255, 255, 12)); strokeRound(x, y, w, lh, 16, foc ? 3.f : 1.4f, foc ? C_CYAN : rgba(255, 255, 255, 40));
        SB e; e.clear(); if (!c.ligado) e.s("Aperte PS para conectar"); else { e.s("Conectado"); if (c.bateria >= 0) e.s("  •  bateria ").i(c.bateria).s("%"); }
        drawTextR(LF_B17, x + w - 26, textYCenter(LF_B17, y, lh), e.b, c.ligado ? C_GREEN : C_MUTED);
        SB n; n.clear(); n.s(c.nome).s("  ").s(slen(c.id) == 17 ? c.id + 12 : "");   // o fim do endereço separa dois controles iguais
        drawTextFit(LF_B22, x + 26, textYCenter(LF_B22, y, lh), n.b, C_TEXT, w - 76 - textW(LF_B17, e.b));
    }
}
#endif
#ifdef LUME_LINUX
// ---------------------------------------------------------------- Reiniciar ou desligar. Começa em Cancelar: Cruz sem ler não desliga.
static bool enOn = false; static int enSel = 2;
static void enPress(int b) {
    if (b == LB_UP) { if (enSel > 0) enSel--; }
    else if (b == LB_DOWN) { if (enSel < 2) enSel++; }
    else if (b == LB_CIRCLE || (b == LB_CROSS && enSel == 2)) enOn = false;
    else if (b == LB_CROSS) { enOn = false; toast(enSel ? "Desligando o Bartop…" : "Reiniciando o Bartop…"); pushAction(LUME_ACT_ENERGIA, enSel); }
}
static void drawEnergia() {
    const int mw = 860, mh = 520, mx = (SW - mw) / 2, my = (SH - mh) / 2 - 10, x = mx + 56, w = mw - 112; int y = my + 44;
    fillRect(0, 0, SW, SH, rgba(3, 4, 14, 214));
    glowRound(mx, my, mw, mh, 26, 60, rgba(38, 228, 245, 50));
    fillRoundV(mx, my, mw, mh, 26, rgba(26, 24, 66, 252), rgba(13, 13, 36, 252));
    strokeRound(mx, my, mw, mh, 26, 2, rgba(132, 92, 255, 190), rgba(38, 228, 245, 190), true);
    drawText(LF_B30, x, y, "Reiniciar ou desligar o Bartop?", C_TEXT); y += 50;
    drawTextFit(LF_R20, x, y, "Os downloads param agora e continuam quando ele ligar.", C_SOFT, w); y += 56;
    static const char* const OP[3][2] = {{"Reiniciar", "Desliga e liga sozinho"}, {"Desligar", "Para ligar, use o botão do Bartop"}, {"Cancelar", ""}};
    for (int i = 0; i < 3; i++, y += 90) {
        bool foc = i == enSel;
        if (foc) glowRound(x, y, w, 76, 16, 18, rgba(38, 228, 245, 80));
        fillRound(x, y, w, 76, 16, foc ? rgba(38, 228, 245, 40) : rgba(255, 255, 255, 12)); strokeRound(x, y, w, 76, 16, foc ? 3.f : 1.4f, foc ? C_CYAN : rgba(255, 255, 255, 40));
        drawText(LF_B22, x + 28, textYCenter(LF_B22, y, 76), OP[i][0], C_TEXT); drawTextR(LF_R17, x + w - 28, textYCenter(LF_R17, y, 76), OP[i][1], C_SOFT);
    }
}
#endif
static void drawFooter() {
    int x = M, cy = FOOT_Y + 32;
#ifdef LUME_LINUX
    if (remOn) { hint(x, cy, 0, "Confirmar"); hint(x, cy, 1, "Recusar"); }
    else if (enOn) { hint(x, cy, 0, "Confirmar"); hint(x, cy, 1, "Cancelar"); }
    else if (ctlOn) { if (!ctlOcupado) hint(x, cy, 0, "Procurar de novo"); if (!ctlOcupado && ctlSel < nCtl && !ctls[ctlSel].ligado) hint(x, cy, 3, "Esquecer"); hint(x, cy, 1, "Fechar"); }
    else if (wifiOn && wifiTeclado) { hint(x, cy, 0, "Digitar"); hint(x, cy, 2, "Apagar"); hint(x, cy, 3, "Maiúsculas"); hint(x, cy, 6, "Conectar"); hint(x, cy, 1, "Voltar"); }
    else if (wifiOn) { if (nWifi) hint(x, cy, 0, "Conectar"); hint(x, cy, 2, "Procurar de novo"); if (nWifi && wifiSel < nWifi && wifiRedes[wifiSel].salva) hint(x, cy, 3, "Esquecer"); hint(x, cy, 1, "Fechar"); }
    else
#endif
    if (pairOn) { hint(x, cy, 1, "Cancelar"); }
    else if (acctOn) { hint(x, cy, 0, "Entrar ou criar conta"); if (LUME_LINUX_OU(true, false)) hint(x, cy, 3, "Wi-Fi"); }
    else if (updOn) { hint(x, cy, 0, "Confirmar"); hint(x, cy, 1, "Depois"); }
    else if (actMenu) { hint(x, cy, 0, "Confirmar"); hint(x, cy, 1, "Fechar"); }
    else if (modal) { hint(x, cy, 0, "Confirmar"); hint(x, cy, 1, "Fechar"); if (groupSize(modalRep) > 1) x = drawText(LF_R17, x, textYCenter(LF_R17, cy - 12, 24), "Cima/baixo: opções", C_SOFT) + 34; hint(x, cy, 3, actionLabel(primaryAction(modalGameIndex()), modalGameIndex())); }
    else if (tab == TAB_COMM && kbChat) { hint(x, cy, 0, "Digitar"); hint(x, cy, 2, "Apagar"); hint(x, cy, 6, "Enviar"); hint(x, cy, 1, "Fechar"); }
    else if (tab == TAB_COMM) {
        if (commEst == 0) hint(x, cy, 0, "Entrar na Conta Lume"); else if (commEst == 3) hint(x, cy, 0, "Aceitar as regras");
        else if (commAberta < 0) { hint(x, cy, 0, "Abrir sala"); hint(x, cy, 2, "Atualizar"); }
        else { hint(x, cy, 3, "Escrever"); hint(x, cy, 1, "Salas"); hint(x, cy, 2, "Atualizar"); }
        hint(x, cy, 7, "Abas");
    }
    else if (tab == TAB_LIB && libLevel == 0) { hint(x, cy, 0, "Abrir console"); hint(x, cy, 2, "Atualizar biblioteca"); hint(x, cy, 1, "Voltar para a Loja"); hint(x, cy, 7, "Abas (sai do modo emulador)"); }
    else if (tab == TAB_LIB) { hint(x, cy, 0, zone == Z_GRID ? "Detalhes" : "Selecionar"); hint(x, cy, 3, "Jogar"); hint(x, cy, 1, "Consoles"); hint(x, cy, 8, "Trocar console"); hint(x, cy, 7, "Abas"); hint(x, cy, 9, "Ordenar"); hint(x, cy, 2, "Atualizar"); }
    else if (kbOn) { hint(x, cy, 0, "Digitar"); hint(x, cy, 2, "Apagar"); hint(x, cy, 3, "Espa\xC3\xA7o"); hint(x, cy, 1, "Fechar"); hint(x, cy, 6, "Pronto"); }
    else if (isGridTab(tab)) {
        int cur = nVis ? vis[sel] : -1;
        hint(x, cy, 0, zone == Z_GRID ? "Detalhes" : "Selecionar");
        if (zone == Z_GRID) hint(x, cy, 3, cur >= 0 ? actionLabel(primaryAction(cur), cur) : (tab == TAB_CONTENT ? "Jogar" : "Baixar"));
        hint(x, cy, 2, "Buscar"); hint(x, cy, 7, "Abas"); hint(x, cy, 8, ""); x -= 46; hint(x, cy, 9, "Letras");
    }
    else if (tab == TAB_DOWNLOADS) { if (nQueue) hint(x, cy, 0, "Op\xC3\xA7\xC3\xB5" "es do item"); hint(x, cy, 7, "Abas"); }
    else if (tab == TAB_SETTINGS) { hint(x, cy, 0, setSel < NSET ? "Mudar" : "Abrir"); if (setSel < NSET) hint(x, cy, 3, "Voltar valor"); x = drawText(LF_R17, x, textYCenter(LF_R17, cy - 12, 24), "Esquerda/direita: colunas", C_SOFT) + 46; hint(x, cy, 7, "Abas"); }
    else { hint(x, cy, 7, "Abas"); }
#ifdef LUME_LINUX
    SB rod; rod.clear(); rod.s("Lume Bartop ").s(bartopVer).s(tab == TAB_LIB ? "  •  modo emulador" : "  •  homebrew e emuladores");
    if (x < SW - M - textW(LF_R13, rod.b)) drawTextR(LF_R13, SW - M, textYCenter(LF_R13, FOOT_Y + 20, 24), rod.b, C_DIM);   // 4:3: só quando sobra lugar
#else
    drawTextR(LF_R13, SW - M, textYCenter(LF_R13, FOOT_Y + 20, 24), tab == TAB_LIB ? "Lume Games " LUME_VERSION_STR "  \xE2\x80\xA2  modo emulador" : "Lume Games " LUME_VERSION_STR "  \xE2\x80\xA2  homebrew e emuladores", C_DIM);
#endif
}

// ---------------------------------------------------------------- sincronização de capas
static Img recentImg[12]; static int nRecent = 0; // miniaturas das últimas capas recebidas

static void drawSync() {
    // tela cheia da primeira abertura (modo 1) ou de erro (modo 3)
    int cx = SW / 2;
    if (logo.px) drawImg(logo, cx - 26, 214, 12);
    drawTextC(LF_B17, cx, 290, "LUME RETRO", C_CYAN, 3);
    bool err = syncMode == 3;
    drawTextC(LF_B46, cx, 324, err ? "Não deu para baixar as capas" : "Preparando sua biblioteca", C_TEXT);
    drawTextC(LF_R20, cx, 392, err ? "Confira a conexão do PS4 com a internet e tente de novo." : "Baixando as capas dos seus jogos e do catálogo. Isso pode continuar em segundo plano.", C_SOFT);
    int bw = 900, bx = cx - bw / 2, by = 470;
    float p = syncTotal > 0 ? (float)syncDone / syncTotal : 0;
    glowRound(bx, by, bw, 14, 7, 18, rgba(38, 228, 245, err ? 0 : 50));
    progressBar(bx, by, bw, 14, err ? 0 : p);
    sb.clear();
    if (syncTotal > 0) sb.i(syncDone).s(" de ").i(syncTotal).s(syncTotal == 1 ? " capa" : " capas"); else sb.s("Lendo o catálogo\xE2\x80\xA6");
    drawText(LF_B20, bx, by + 32, sb.b, C_TEXT);
    if (syncTotal > 0) { sb.clear(); sb.i((int)(p * 100 + .5f)).s("%"); drawTextR(LF_B20, bx + bw, by + 32, sb.b, C_CYAN); }
    if (syncFailed > 0) { sb.clear(); sb.i(syncFailed).s(syncFailed == 1 ? " falhou (tenta de novo depois)" : " falharam (tenta de novo depois)"); drawTextC(LF_R15, cx, by + 38, sb.b, C_MUTED); }
    drawTextC(LF_R17, cx, by + 76, syncStatus, C_MUTED);
    // as últimas capas que chegaram
    int n = nRecent < 8 ? nRecent : 8, tw = 120, th = 160, gap = 18, tx = cx - (n * tw + (n - 1) * gap) / 2;
    for (int i = 0; i < n; i++) {
        const Img& im = recentImg[(nRecent - n + i) % 12];
        if (im.px) { glowRound(tx, 640, tw, th, 10, 14, rgba(0, 0, 0, 120)); drawImg(im, tx, 640, 10); }
        tx += tw + gap;
    }
    int x = M, cy = FOOT_Y + 32;
    if (err) { hint(x, cy, 0, "Tentar de novo"); hint(x, cy, 1, "Continuar sem capas"); }
    else hint(x, cy, 1, "Pular e continuar em segundo plano");
}

static void drawToast() {
    int w = imin(textW(LF_B17, toastMsg) + 72, SW - 40), h = 54, x = (SW - w) / 2, y = FOOT_Y - 84;
    glowRound(x, y, w, h, 27, 26, rgba(0, 0, 0, 160));
    fillRound(x, y, w, h, 27, rgba(24, 26, 64, 245)); strokeRound(x, y, w, h, 27, 2, C_CYAN);
    iconCheck(x + 30, y + h / 2, 14, C_CYAN);
    drawTextFit(LF_B17, x + 50, textYCenter(LF_B17, y, h), toastMsg, C_TEXT, w - 66);
}

// ---------------------------------------------------------------- entrada
// Troca de aba (L1/R1). Ao chegar, o foco já fica no conteúdo da aba.
static void rebuildFilters();
static void ensureVisibleSel() { scrollRow = 0; int row = sel / COLS; if (row >= ROWS) scrollRow = row - ROWS + 1; }
// ROMs (biblioteca sob demanda): carrega só o console escolhido nos chips (o app tira o anterior).
static void ensureRomConsole() {
    if (LOJA_ROMS || tab != TAB_ROMS || !libLazy || filterSel <= 0 || filterSel >= NFILTER) return;
    int s = sysOfPlat(filt[filterSel]);
    if (romLoading ? s == romSys : s == loadedSys) return;
    romSys = s; romLoading = true; pushAction(LUME_ACT_CONSOLE_OPEN, s); dirty = true;
}
static void setTab(int t) {
    if (isGridTab(tab)) { tabSel[tab] = sel; tabFilter[tab] = filterSel; }
    int old = tab;
    tab = normalizeTab(t); dirty = true; modal = false; kbOn = false; kbChat = false; letterFlashMs = 0;
    if (old != tab) searchQ[0] = 0;                         // a busca vale só para a aba em que foi feita
    if (railTab(old) != railTab(tab)) applyGrid();
    // ROMs: ao sair, os jogos do console carregado saem da memória
    if (old == TAB_ROMS && tab != TAB_ROMS && libLazy) {
        if (loadedSys >= 0 || romLoading) pushAction(LUME_ACT_CONSOLE_CLOSE, loadedSys >= 0 ? loadedSys : romSys);
        romLoading = false;
    }
    // Modo emulador: sair dele volta sempre para os cards dos consoles (o app tira os jogos do console da
    // memória e a Loja recarrega as capas); entrar avisa o app para liberar as capas da Loja.
    if (old == TAB_LIB && tab != TAB_LIB) {
        if (libLevel == 1) { tabSel[TAB_LIB] = 0; }
        libLevel = 0; conLoading = false;
        if (libLazy) pushAction(LUME_ACT_EMU_LEAVE, 0);
    }
    if (old != TAB_LIB && tab == TAB_LIB && libLazy) pushAction(LUME_ACT_EMU_ENTER, 0);
    if (tab == TAB_LIB) {
        rebuildCons(); rebuildFilters(); rebuildVisible(false);
        if (libLevel == 1) { sel = imin(tabSel[tab], imax(0, nVis - 1)); ensureVisibleSel(); zone = nVis ? Z_GRID : Z_FILTER; rowSel = filterSel; }
        else zone = Z_GRID;
    }
    else if (isGridTab(tab)) {
        filterSel = tabFilter[tab]; rebuildFilters(); rebuildVisible(false);
        sel = imin(tabSel[tab], imax(0, nVis - 1)); ensureVisibleSel();
        zone = nVis ? Z_GRID : Z_FILTER; rowSel = tab == TAB_HOME ? storeHomeRow() : filterSel;
        ensureRomConsole();
    }
    else zone = Z_LIST;   // Downloads e Configurações: o foco fica sempre na lista (nunca no cabeçalho)
}
static void ensureVisible() { int row = sel / COLS; if (row < scrollRow) scrollRow = row; if (row >= scrollRow + ROWS) scrollRow = row - ROWS + 1; }
// Troca a seção (Loja) ou o console (Games/ROMs) pelo chip em foco.
static void applyChip(int i) {
    if (i < 0 || i >= NFILTER || i == filterSel) return;
    filterSel = i; if (tab == TAB_ROMS) romPlat = filt[i];
    rebuildVisible(false); ensureRomConsole(); dirty = true;
}
// 2.4.0: Loja — posição da fileira de baixo ao chegar nela (o console escolhido, ou "Ordenar" sem consoles)
static int storeHomeRow() { return storeChipCount() ? storeChipSel() : rowSort(); }
static void applyStoreChip(int i) {
    if (storeSec() == SEC_GAMES) { if (i < 0 || i >= NJOGO || i == jogoSel) return; jogoSel = i; }
    else { if (i < 0 || i + 1 >= NCONS || i + 1 == consSel) return; consSel = i + 1; consMask = 1ull << i; }
    rebuildVisible(false); dirty = true;
}
static void press(int b) {
    dirty = true;
#ifdef LUME_LINUX
    if (remOn) {   // começa em Recusar: apertar Cruz sem ler não autoriza ninguém
        if (b == LB_LEFT || b == LB_UP) remBtn = 0; else if (b == LB_RIGHT || b == LB_DOWN) remBtn = 1;
        else if (b == LB_CROSS || b == LB_CIRCLE) { remOn = false; pushAction(LUME_ACT_CLOUD, b == LB_CROSS && remBtn == 0 ? 7 : 8); }
        return;
    }
#endif
    if (syncMode == 1) { if (b == LB_CIRCLE) syncReq = 1; return; }
    if (syncMode == 3) { if (b == LB_CROSS) syncReq = 2; else if (b == LB_CIRCLE) syncReq = 1; return; }
#ifdef LUME_LINUX
    if (wifiOn) { wifiPress(b); return; }
    if (ctlOn) { ctlPress(b); return; }
    if (enOn) { enPress(b); return; }
    if (acctOn && !pairOn && b == LB_TRIANGLE) { wifiAbrir(); return; }   // sem internet não dá para entrar na conta: o Wi-Fi abre daqui
#endif
    if (pairOn) { if (b == LB_CIRCLE) { pairOn = false; pushAction(LUME_ACT_PAIR_CANCEL, 0); } return; }
    if (acctOn) { // conta obrigatória: Cruz inicia o pareamento; não há opção de ignorar
        if (b == LB_CROSS) { acctOn = false; pushAction(LUME_ACT_CLOUD, 0); }
        return;
    }
    if (updOn) { // atualização baixada: Cruz confirma o botão em foco; Círculo deixa para depois
        if (b == LB_LEFT || b == LB_UP) updBtn = 0; else if (b == LB_RIGHT || b == LB_DOWN) updBtn = 1;
        else if (b == LB_CROSS && updBtn == 0) { updOn = false; pushAction(LUME_ACT_CLOUD, 6); }
#ifdef LUME_LINUX
        else if ((b == LB_CROSS || b == LB_CIRCLE) && updReinicia) { updOn = false; toast("Tudo bem. A versão nova entra na próxima vez que o Bartop ligar."); }
#endif
        else if (b == LB_CROSS || b == LB_CIRCLE) { updOn = false; toast("Tudo bem. Para instalar depois: Configura\xC3\xA7\xC3\xB5""es > Atualiza\xC3\xA7\xC3\xB5""es do Lume"); }
        return;
    }
    // Cabeçalho fixo: SÓ L1/R1 trocam de aba, em qualquer lugar (fecham a janela aberta, se houver)
    if (b == LB_L1 || b == LB_R1) { actMenu = false; modal = false; kbOn = false; kbChat = false; avOn = false; setTab(navTabStep(tab, b == LB_R1 ? 1 : -1)); return; }
    if (actMenu) {
        if (b == LB_CIRCLE) actMenu = false;
        else if (b == LB_UP) actSel = imax(0, actSel - 1); else if (b == LB_DOWN) actSel = imin(nActOpts - 1, actSel + 1);
        else if (b == LB_CROSS) { int a = actOpts[actSel]; actMenu = false; requestAction(a, actGame); }
        return;
    }
    if (modal) {
        if (b == LB_CIRCLE) modal = false;
        else if ((b == LB_UP || b == LB_DOWN) && groupSize(modalRep) > 1) {
            int n = groupSize(modalRep);
            modalOpt = (modalOpt + (b == LB_DOWN ? 1 : n - 1)) % n;
            modalFor = -1; dirty = true;
        }
        else if (b == LB_LEFT) modalBtn = 0; else if (b == LB_RIGHT) modalBtn = 1;
        else if (b == LB_TRIANGLE) { int mg = modalGameIndex(); requestAction(primaryAction(mg), mg); }
        else if (b == LB_CROSS) { if (modalBtn == 0) { int mg = modalGameIndex(); requestAction(primaryAction(mg), mg); } else modal = false; }
        return;
    }
    if (kbOn) { kbPress(b); return; }
    if (avOn) { // 2.4.0: escolha do avatar (8 x 2)
        if (b == LB_LEFT && avSel % 8 > 0) avSel--;
        else if (b == LB_RIGHT && avSel % 8 < 7) avSel++;
        else if (b == LB_UP && avSel >= 8) avSel -= 8;
        else if (b == LB_DOWN && avSel + 8 < LUME_AVATAR_MAX) avSel += 8;
        else if (b == LB_CROSS) { avOn = false; profAvatar = avSel; avHeadFor = -2; pushAction(LUME_ACT_PROFILE, avSel); toast("Avatar escolhido: ", AV_NAME[avSel]); }
        else if (b == LB_CIRCLE) avOn = false;
        return;
    }
    if (tab == TAB_COMM) { commPress(b); return; }   // Comunidade: controle próprio (salas, mensagens, teclado)
    if (zone == Z_NAV) zone = isGridTab(tab) ? (nVis || tab == TAB_LIB ? Z_GRID : Z_FILTER) : Z_LIST; // o foco nunca fica no cabeçalho
    // Emuladores > jogos de um console: L2 passa para o próximo console (como o filtro das outras abas)
    // (biblioteca sob demanda: o app tira os jogos do console atual e carrega os do próximo)
    if (tab == TAB_LIB && libLevel == 1 && b == LB_L2) {
        int n = NFILTER - 1;
        if (n > 1) openConsole(sysOfPlat(filt[filterSel % n + 1]));
        return;
    }
    if (b == LB_OPTIONS) return;   // Options não troca mais de aba (só L1/R1)
    if (tab == TAB_DOWNLOADS) {
        int ord[256]; int n = dlOrder(ord);
        if (b == LB_UP) { if (dlSel > 0) dlSel--; }
        else if (b == LB_DOWN) { if (dlSel < n - 1) dlSel++; }
        else if (b == LB_CROSS && n) openActionMenu(queue[ord[imin(dlSel, n - 1)]].game);
        return;
    }
    if (tab == TAB_SETTINGS) {
        bool right = setSel >= NSET; int row = right ? setSel - NSET : setSel;
        if (b == LB_UP) { if (row > 0) setSel--; }
        else if (b == LB_DOWN) { if (row < (right ? NROWR : NSET) - 1) setSel++; }
        else if (b == LB_RIGHT) { if (!right) setSel = NSET + imin(row, NROWR - 1); }
        else if (b == LB_LEFT) { if (right) setSel = imin(row, NSET - 1); }
        else if (right && row == 0) { // Seu perfil: sem conta, entra; com conta, escolhe o avatar
            if (b == LB_CROSS && !profLinked) pushAction(LUME_ACT_CLOUD, 0);
            else if (b == LB_CROSS) { avOn = true; avSel = profAvatar >= 0 && profAvatar < LUME_AVATAR_MAX ? profAvatar : 0; }
        }
#ifdef LUME_LINUX
        else if (right && row == NCLOUD + 1) { if (b == LB_CROSS) ctlAbrir(); }
        else if (right && row == NCLOUD + 2) { if (b == LB_CROSS) wifiAbrir(); }
        else if (right && row == NCLOUD + 3) { if (b == LB_CROSS) { enOn = true; enSel = 2; } }
#endif
        else if (right) { if (b == LB_CROSS) pushAction(LUME_ACT_CLOUD, cloudGameOf(row - 1)); }
        else if (b == LB_CROSS || b == LB_TRIANGLE) {
            Setting& S = SETTINGS[setSel]; S.value = (S.value + (b == LB_TRIANGLE ? S.n - 1 : 1)) % S.n; settingsDirty = true;
            if (setIdx("emu_empty") == setSel) rebuildCons();
            if (setIdx("grid") == setSel) applyGrid();
        }
        return;
    }
    if (tab == TAB_LIB && b == LB_SQUARE) { pushAction(LUME_ACT_REFRESH_LIB, 0); toast("Procurando jogos novos nas pastas…"); return; } // atualizar biblioteca
    if (tab == TAB_LIB && libLevel == 0) { // tela dos consoles (modo emulador)
        conLayout(); int c = conSel % CON_COLS;
        if (b == LB_LEFT && c > 0) conSel--;
        else if (b == LB_RIGHT && c < CON_COLS - 1 && conSel + 1 < nCon) conSel++;
        else if (b == LB_UP) { if (conSel >= CON_COLS) conSel -= CON_COLS; }
        else if (b == LB_DOWN) { if (conSel + CON_COLS < nCon) conSel += CON_COLS; else if (conSel / CON_COLS < (nCon - 1) / CON_COLS) conSel = nCon - 1; }
        else if ((b == LB_CROSS || b == LB_TRIANGLE) && nCon) {
            int s = conList[conSel];
            if (sysCount[s]) openConsole(s); else toast("Coloque os jogos em /data/lume/roms/", SYS_FOLDER[s]);
        }
        else if (b == LB_CIRCLE) setTab(TAB_HOME); // Bola nos cards: sai do modo emulador, volta para a Loja
        return;
    }
    if (!isGridTab(tab)) return;
    if (tab == TAB_LIB && b == LB_CIRCLE) { closeConsole(); return; } // volta para os consoles
    if (railTab(tab) && b == LB_SQUARE) { openKeyboard(); return; }                       // busca por nome
    if (railTab(tab) && (b == LB_L2 || b == LB_R2)) { jumpLetter(b == LB_R2 ? 1 : -1); return; } // barra A–Z
    if (b == LB_L2) return;
    if (b == LB_R2) { sortMode = (sortMode + 1) % NSORT; rebuildVisible(true); toast("Ordenado por: ", SORT_NAME[sortMode]); return; }
    if (tab == TAB_HOME && zone == Z_SECTION) {   // 2.4.0: seções da Loja; esquerda/direita já trocam
        if (b == LB_LEFT && secFocus > SEC_GAMES) applyChip(--secFocus);
        else if (b == LB_RIGHT && secFocus < SEC_ROMS) applyChip(++secFocus);
        else if (b == LB_DOWN || b == LB_CROSS) { zone = Z_FILTER; rowSel = storeHomeRow(); }
        else if (b == LB_CIRCLE && nVis) zone = Z_GRID;
        return;
    }
    if (tab == TAB_HOME && zone == Z_FILTER) {    // 2.4.0: fileira Console + Fonte, Ordenar e Buscar
        int n = storeChipCount();
        if (b == LB_UP) { zone = Z_SECTION; secFocus = storeSec(); }
        else if (b == LB_LEFT) rowSel = imax(0, rowSel - 1);
        else if (b == LB_RIGHT) rowSel = imin(rowSearch(), rowSel + 1);
        else if (b == LB_DOWN || b == LB_CIRCLE) { if (nVis) zone = Z_GRID; }
        else if ((b == LB_CROSS || b == LB_TRIANGLE) && rowSel < n) { applyStoreChip(rowSel); if (nVis) zone = Z_GRID; }
        else if ((b == LB_CROSS || b == LB_TRIANGLE) && hasSourceSel() && rowSel == rowSource()) {
            sourceSel = sourceSel == 1 ? 2 : 1;
            rebuildVisible(false); toast("Fonte: ", SOURCE_NAMES[sourceSel]);
        }
        else if (b == LB_CROSS && rowSel == rowSort()) { sortMode = (sortMode + 1) % NSORT; rebuildVisible(true); toast("Ordenado por: ", SORT_NAME[sortMode]); }
        else if (b == LB_CROSS && rowSel == rowSearch()) openKeyboard();
        return;
    }
    if (zone == Z_FILTER) {
        int minSel = (tab == TAB_LIB || (tab == TAB_ROMS && NFILTER > 1)) ? 1 : 0;
        // Na Loja, atravessar os chips até Fonte/Busca não deve trocar o tipo escolhido.
        // Cruz confirma a seção; Games mantém a navegação imediata.
        bool live = tab != TAB_HOME && tab != TAB_LIB && !(tab == TAB_ROMS && libLazy);
        if (b == LB_LEFT) { rowSel = imax(minSel, rowSel - 1); if (live) applyChip(rowSel); }
        else if (b == LB_RIGHT) { rowSel = imin(rowSearch(), rowSel + 1); if (live) applyChip(rowSel); }
        else if (b == LB_DOWN || b == LB_CIRCLE) { if (nVis) zone = Z_GRID; else if (b == LB_CIRCLE && tab == TAB_LIB) closeConsole(); }
        else if ((b == LB_CROSS || b == LB_TRIANGLE) && hasSourceSel() && rowSel == rowSource()) {
            sourceSel = sourceSel == 1 ? 2 : 1;
            rebuildVisible(false); toast("Fonte: ", SOURCE_NAMES[sourceSel]);
        }
        else if ((b == LB_CROSS || b == LB_TRIANGLE) && hasConsSel() && rowSel == NFILTER) {
            consSel = (consSel + (b == LB_CROSS ? 1 : NCONS - 1)) % NCONS;
            if (consSel == 0) consSel = b == LB_CROSS ? 1 : NCONS - 1;
            uint64_t bit = 1ull << (consSel - 1);
            if (romConsoleFilter()) consMask = bit; // exatamente um console para ROMs
            else if (!consMask) consMask = bit;
            else if (consMask & bit) consMask &= ~bit;
            else consMask |= bit;
            rebuildVisible(false); toast("Consoles: ", consName(consSel));
        }
        else if (b == LB_CROSS) {
            if (rowSel < NFILTER && tab == TAB_LIB) { int s = sysOfPlat(filt[rowSel]); if (s != libSys) openConsole(s); }
            else if (rowSel < NFILTER) { applyChip(rowSel); if (nVis) zone = Z_GRID; }
            else if (rowSel == rowSort()) { sortMode = (sortMode + 1) % NSORT; rebuildVisible(true); toast("Ordenado por: ", SORT_NAME[sortMode]); }
            else if (tab == TAB_LIB) pushAction(LUME_ACT_REFRESH_LIB, 0); else openKeyboard();
        }
    } else {
        if (b == LB_LEFT && sel % COLS > 0) sel--;
        else if (b == LB_RIGHT && sel % COLS < COLS - 1 && sel + 1 < nVis) sel++;
        else if (b == LB_UP) { if (sel >= COLS) sel -= COLS; else { zone = Z_FILTER; rowSel = tab == TAB_HOME ? storeHomeRow() : filterSel; } }
        else if (b == LB_DOWN) { if (sel + COLS < nVis) sel += COLS; else if (sel / COLS < (nVis - 1) / COLS) sel = nVis - 1; }
        else if (b == LB_CROSS) { if (nVis) { modal = true; modalBtn = 0; modalRep = vis[sel]; modalOpt = groupPos(vis[sel]); modalFor = -1; } }
        else if (b == LB_TRIANGLE) { if (nVis) { int a = primaryAction(vis[sel]); if (a == LUME_ACT_PLAY || a == LUME_ACT_LAUNCH || a == LUME_ACT_DOWNLOAD || a == LUME_ACT_RETRY || a == LUME_ACT_INSTALL || a == LUME_ACT_PAUSE || a == LUME_ACT_RESUME) requestAction(a, vis[sel]); else { int q = queueFind(vis[sel]); toast(games[vis[sel]].title, q >= 0 && dlBusy(queue[q].state) ? " já está na fila" : " já está instalado"); } } }
        else if (b == LB_CIRCLE) { zone = Z_FILTER; rowSel = tab == TAB_HOME ? storeHomeRow() : filterSel; }
        ensureVisible();
    }
}

// ---------------------------------------------------------------- catálogo: utilidades
static const int GAME_CAP = LUME_GAME_CAP;   // catálogo (PKG + listas de ROMs) + biblioteca (2.5.0: era 16384)
static const int LIB_RESERVE = 2048; // as listas param antes, para sobrar lugar para os jogos da biblioteca

static void rebuildFilters() {
    int count[PL_COUNT] = {0};
    for (int i = 0; i < nGames; i++) if (inTab(i)) count[games[i].plat]++;
    NFILTER = 1; filt[0] = -1;
    if (tab == TAB_HOME) { // Loja (2.4.0): sempre as 3 seções, sem "Home" (abre em Jogos)
        filt[SEC_GAMES] = FILT_GAMES; filt[SEC_COMP] = FILT_COMP; filt[SEC_HBEMU] = FILT_HBEMU; filt[SEC_ROMS] = FILT_ROM; NFILTER = 5;
        if (filterSel < SEC_GAMES || filterSel > SEC_ROMS) filterSel = SEC_GAMES;
    }
    else if (tab == TAB_ROMS && (libLazy || LOJA_ROMS)) { // ROMs sob demanda: os consoles vêm da contagem do app (cards)
        // mesma regra do desktop 2.9.8: do console com mais jogos para o com menos (empate: nome)
        int tot[LUME_SYS_MAX], tem[LUME_SYS_MAX], ordem[LUME_SYS_MAX]; const char* nomes[LUME_SYS_MAX];
        for (int s = 0; s < nSys; s++) { lojaCount[s] = count[SYS_PL[s]]; tot[s] = LOJA_ROMS ? lojaCount[s] : sysCount[s]; tem[s] = SYS_CORE[s] != nullptr; nomes[s] = PL_NAME[SYS_PL[s]]; }
        int k = lume_ordem_consoles(tot, nomes, tem, nSys, ordem);
        for (int i = 0; i < k; i++) filt[NFILTER++] = SYS_PL[ordem[i]];
    }
    else for (int p = 0; p < PL_COUNT; p++) if (count[p]) filt[NFILTER++] = p;
    if (tab == TAB_ROMS) {
        // A biblioteca de ROMs é sempre filtrada por um único console. O
        // sentinela filt[0] permanece apenas para o código comum; ele nunca
        // é desenhado nem escolhido quando há consoles disponíveis.
        if (NFILTER > 1) {
            if (filterSel < 1 || filterSel >= NFILTER) filterSel = 1;
            for (int i = 1; i < NFILTER; i++) if (romPlat >= 0 && filt[i] == romPlat) { if (rowSel == filterSel) rowSel = i; filterSel = i; break; }
        } else filterSel = 0;
    }
    if (filterSel >= NFILTER) filterSel = 0;
    if (tab == TAB_CONTENT) { // Games: consoles na ordem dos cards, depois homebrew/emuladores/PS4
        NFILTER = 1; for (int s = 0; s < nSys; s++) if (count[SYS_PL[s]]) filt[NFILTER++] = SYS_PL[s];
        const int extra[] = {PL_HB, PL_EMU, PL_PS4, PL_PS3, PL_PS2, PL_PSP};
        for (int p : extra) { bool dup = false; for (int i = 1; i < NFILTER; i++) if (filt[i] == p) dup = true; if (count[p] && !dup) filt[NFILTER++] = p; }
        if (filterSel >= NFILTER) filterSel = 0;
    }
    if (tab == TAB_LIB) { // Emuladores: sem "Todos"; o filtro é sempre o console aberto; mesma ordem dos cards
        // (pela quantidade de cada console, não pelos itens carregados: no modo sob demanda só um está na memória)
        NFILTER = 1; for (int s = 0; s < nSys; s++) if (sysCount[s] && SYS_CORE[s]) filt[NFILTER++] = SYS_PL[s];
        filterSel = NFILTER > 1 ? 1 : 0;
        for (int i = 1; i < NFILTER; i++) if (filt[i] == SYS_PL[libSys]) filterSel = i;
    }
}

// Lista de consoles da aba Emuladores (com jogos; e os vazios se a configuração mandar).
static void rebuildCons() {
    for (int s = 0; s < nSys; s++) sysCount[s] = libLazy ? sysTotal[s] : 0; // sob demanda: a contagem vem do app
    if (!libLazy) for (int i = 0; i < nGames; i++) if (games[i].rom && games[i].sys >= 0 && games[i].sys < nSys) sysCount[games[i].sys]++;
    bool showEmpty = settingVal("emu_empty") != 0; nCon = 0;
    for (int s = 0; s < nSys; s++) if ((sysCount[s] || showEmpty) && SYS_CORE[s]) conList[nCon++] = s; // sem core: console desligado
    if (conSel >= nCon) conSel = nCon ? nCon - 1 : 0;
    if (libLevel == 1 && !sysCount[libSys]) libLevel = 0;
}
static int sysOfPlat(int p) { for (int s = 0; s < nSys; s++) if (SYS_PL[s] == p) return s; return 0; }
// Sob demanda: pede os jogos do console ao app (LUME_ACT_CONSOLE_OPEN) e mostra "Carregando" até
// lume_console_loaded; o app tira antes os jogos do console que estava aberto.
static void openConsole(int s) {
    if (libLazy && (libLevel != 1 || s != libSys || !conLoading)) { pushAction(LUME_ACT_CONSOLE_OPEN, s); conLoading = true; }
    libSys = s; libLevel = 1; sel = 0; scrollRow = 0; rebuildFilters(); rebuildVisible(false);
    zone = nVis ? Z_GRID : Z_FILTER; rowSel = filterSel; dirty = true;
    if (libLazy && conLoading) { nVis = 0; zone = Z_FILTER; } // os itens que ainda estão no catálogo são do console anterior
}
// Volta para os cards dos consoles (sob demanda: o app tira os jogos do console da memória).
static void closeConsole() {
    if (libLazy && libLevel == 1) pushAction(LUME_ACT_CONSOLE_CLOSE, libSys);
    libLevel = 0; conLoading = false; modal = false; zone = Z_GRID;
    for (int k = 0; k < nCon; k++) if (conList[k] == libSys) conSel = k;
    nVis = 0; dirty = true;
}

// Nome estável do arquivo de capa no cache: hash FNV-1a da URL.
static void coverKey(const char* url, char out[24]) {
    u32 h = 2166136261u; for (const u8* p = (const u8*)url; p && *p; p++) { h ^= *p; h *= 16777619u; }
    const char* hx = "0123456789abcdef"; int n = 0; out[n++] = 'c'; out[n++] = '_';
    for (int s = 28; s >= 0; s -= 4) out[n++] = hx[(h >> s) & 15];
    out[n++] = '.'; out[n++] = 'i'; out[n++] = 'm'; out[n++] = 'g'; out[n] = 0;
}

static char* sdup(const char* s, int n = -1) { if (!s) s = ""; if (n < 0) n = slen(s); char* d = (char*)lume_alloc(n + 1); mcpy(d, s, n); d[n] = 0; return d; }

// Capa no formato do card. Imagens quadradas ou largas (ícones de homebrew)
// viram um pôster: fundo desfocado com as cores do ícone e o ícone inteiro por cima.
static Img makePoster(const Img& src) {
    float a = (float)src.w / src.h;
    // Centenas de capas em 300x400 estouram a memória do PS4 durante a
    // sincronização. 180x240 mantém qualidade suficiente para a grade e o
    // detalhe, reduzindo drasticamente o consumo por item.
    const int pw = LUME_POSTER_W, ph = LUME_POSTER_H;
    if (a < .9f) return resampleCover(src, pw, ph);
    Img out = imgNew(pw, ph);
    Img tiny = resampleCover(src, 9, 12);
    for (int y = 0; y < ph; y++) {
        float fy = (y + .5f) * 12 / (float)ph - .5f; int y0 = iclamp((int)fy, 0, 11), y1 = imin(y0 + 1, 11); float ty = fclamp(fy - y0, 0, 1);
        for (int x = 0; x < pw; x++) {
            float fx = (x + .5f) * 9 / (float)pw - .5f; int x0 = iclamp((int)fx, 0, 8), x1 = imin(x0 + 1, 8); float tx = fclamp(fx - x0, 0, 1);
            u32 c00 = tiny.px[y0 * 9 + x0], c01 = tiny.px[y0 * 9 + x1], c10 = tiny.px[y1 * 9 + x0], c11 = tiny.px[y1 * 9 + x1];
            float ch[3];
            for (int k = 0; k < 3; k++) { int sh = 16 - k * 8; float t0 = ((c00 >> sh) & 255) * (1 - tx) + ((c01 >> sh) & 255) * tx, t1 = ((c10 >> sh) & 255) * (1 - tx) + ((c11 >> sh) & 255) * tx; ch[k] = t0 * (1 - ty) + t1 * ty; }
            float v = .42f - .18f * y / (float)ph; // escurece para baixo
            out.px[y * pw + x] = 0xFF000000u | ((u32)(ch[0] * v + 14 * (1 - v) * .4f) << 16) | ((u32)(ch[1] * v + 12 * (1 - v) * .4f) << 8) | (u32)(ch[2] * v + 40 * (1 - v) * .4f);
        }
    }
    lume_free(tiny.px);
    int iw = 100, ih = (int)(iw / a + .5f); if (ih > 120) { ih = 120; iw = (int)(ih * a + .5f); }
    Img icon = resampleCover(src, iw, ih);
    u32* sFB = FB; int sW = SW, sH = SH; FB = out.px; SW = pw; SH = ph; clipReset();
    int ix = (pw - iw) / 2, iy = imax(16, (ph - ih) / 2 - 28);
    glowRound(ix, iy + 8, iw, ih, 18, 26, rgba(0, 0, 0, 150));
    drawImg(icon, ix, iy, 18);
    strokeRound(ix, iy, iw, ih, 18, 1.2f, rgba(255, 255, 255, 40));
    FB = sFB; SW = sW; SH = sH; clipReset();
    lume_free(icon.px);
    return out;
}

// --- leitor JSON mínimo para o feed FPKGi
struct JP { const char* p; const char* e; };
static void jws(JP& j) { while (j.p < j.e && (*j.p == ' ' || *j.p == '\n' || *j.p == '\r' || *j.p == '\t')) j.p++; }
static int jhex(char c) { return c >= '0' && c <= '9' ? c - '0' : (c >= 'a' && c <= 'f' ? c - 'a' + 10 : (c >= 'A' && c <= 'F' ? c - 'A' + 10 : 0)); }
static void putUtf8(char*& o, u32 cp) {
    if (cp < 0x80) *o++ = (char)cp;
    else if (cp < 0x800) { *o++ = (char)(0xC0 | (cp >> 6)); *o++ = (char)(0x80 | (cp & 63)); }
    else if (cp < 0x10000) { *o++ = (char)(0xE0 | (cp >> 12)); *o++ = (char)(0x80 | ((cp >> 6) & 63)); *o++ = (char)(0x80 | (cp & 63)); }
    else { *o++ = (char)(0xF0 | (cp >> 18)); *o++ = (char)(0x80 | ((cp >> 12) & 63)); *o++ = (char)(0x80 | ((cp >> 6) & 63)); *o++ = (char)(0x80 | (cp & 63)); }
}
static char* jstr(JP& j) { // espera '"'; devolve texto UTF-8 alocado
    if (j.p >= j.e || *j.p != '"') return 0;
    j.p++; const char* s = j.p; int n = 0;
    while (j.p < j.e && *j.p != '"') { if (*j.p == '\\' && j.p + 1 < j.e) j.p++; j.p++; n++; }
    char* out = (char*)lume_alloc(n * 4 + 1); char* o = out; const char* q = s;
    while (q < j.p) {
        char c = *q++;
        if (c != '\\') { *o++ = c; continue; }
        char e = q < j.p ? *q++ : 0;
        if (e == 'n' || e == 'r' || e == 't') *o++ = ' ';
        else if (e == 'u' && q + 4 <= j.p) {
            u32 cp = (jhex(q[0]) << 12) | (jhex(q[1]) << 8) | (jhex(q[2]) << 4) | jhex(q[3]); q += 4;
            if (cp >= 0xD800 && cp < 0xDC00 && q + 6 <= j.p && q[0] == '\\' && q[1] == 'u') { u32 lo = (jhex(q[2]) << 12) | (jhex(q[3]) << 8) | (jhex(q[4]) << 4) | jhex(q[5]); q += 6; cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00); }
            putUtf8(o, cp);
        } else if (e) *o++ = e;
    }
    *o = 0; if (j.p < j.e) j.p++;
    return out;
}
static void jskip(JP& j) {
    jws(j); if (j.p >= j.e) return;
    char c = *j.p;
    if (c == '"') { j.p++; while (j.p < j.e && *j.p != '"') { if (*j.p == '\\') j.p++; j.p++; } j.p++; return; }
    if (c == '{' || c == '[') {
        int depth = 0;
        while (j.p < j.e) {
            char d = *j.p;
            if (d == '"') { jskip(j); continue; }
            if (d == '{' || d == '[') depth++; else if (d == '}' || d == ']') { depth--; if (depth == 0) { j.p++; return; } }
            j.p++;
        }
        return;
    }
    while (j.p < j.e && *j.p != ',' && *j.p != '}' && *j.p != ']') j.p++;
}
static long long jnum(JP& j) { // número ou string numérica
    jws(j); bool q = j.p < j.e && *j.p == '"'; if (q) j.p++;
    long long v = 0; bool neg = false; if (j.p < j.e && *j.p == '-') { neg = true; j.p++; }
    while (j.p < j.e && *j.p >= '0' && *j.p <= '9') v = v * 10 + (*j.p++ - '0');
    while (j.p < j.e && *j.p != ',' && *j.p != '}' && *j.p != ']' && *j.p != '"') j.p++;
    if (q && j.p < j.e && *j.p == '"') j.p++;
    return neg ? -v : v;
}

// console/file: listas de ROMs ("console" no item ou no topo do arquivo; "system"/"platform" também valem).
struct FeedItem { char *url, *name, *titleId, *region, *version, *release, *minFw, *cover, *console, *file, *contentType, *grupo, *capaPropria; long long size; };
typedef void (*FeedVisitor)(FeedItem& it, void* ctx);
static void feedFree(FeedItem& it) { char* f[13] = {it.grupo, it.capaPropria, it.url, it.name, it.titleId, it.region, it.version, it.release, it.minFw, it.cover, it.console, it.file, it.contentType}; for (int i = 0; i < 13; i++) if (f[i]) lume_free(f[i]); }
struct JP;
static void parseFeedData(JP& j, FeedVisitor visit, void* ctx, const char* listConsole);
static char* sdupN(const char* s) { if (!s) return 0; int n = 0; while (s[n]) n++; char* d = (char*)lume_alloc(n + 1); mcpy(d, s, n + 1); return d; }

// Formato de catálogo rápido do Lume:
// {"version":1,"source":"fast","type":"pkg","items":[
//   {"id":"...","title":"...","version":"...","size":123,
//    "sha1":"...","url":"https://...","kind":"pkg","source":"fast"}
// ]}
// O parser lê somente os campos que alimentam o catálogo; metadados extras
// continuam ignorados para manter o formato extensível.
static void parseFastItems(const char* json, int len, FeedVisitor visit, void* ctx) {
    JP j = {json, json + len}; jws(j); if (j.p >= j.e || *j.p != '{') return; j.p++;
    for (;;) {
        jws(j); if (j.p >= j.e || *j.p == '}') return;
        char* key = jstr(j); jws(j); if (j.p < j.e && *j.p == ':') j.p++; jws(j);
        bool items = key && streq(key, "items"); if (key) lume_free(key);
        if (!items || j.p >= j.e || *j.p != '[') { jskip(j); }
        else {
            j.p++;
            for (;;) {
                jws(j); if (j.p >= j.e) return; if (*j.p == ']') { j.p++; break; }
                FeedItem it = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
                if (*j.p != '{') { jskip(j); }
                else {
                    j.p++;
                    for (;;) {
                        jws(j); if (j.p >= j.e) break; if (*j.p == '}') { j.p++; break; }
                        char* f = jstr(j); jws(j); if (j.p < j.e && *j.p == ':') j.p++; jws(j);
                        char** dst = 0;
                        if (f) {
                            if (streq(f, "id") || streq(f, "title_id")) dst = &it.titleId;
                            else if (streq(f, "title") || streq(f, "name")) dst = &it.name;
                            else if (streq(f, "version")) dst = &it.version;
                            else if (streq(f, "url")) dst = &it.url;
                            else if (streq(f, "cover") || streq(f, "cover_url")) dst = &it.cover;
                            else if (streq(f, "region")) dst = &it.region;
                            else if (streq(f, "release")) dst = &it.release;
                            else if (streq(f, "min_fw")) dst = &it.minFw;
                            else if (streq(f, "file")) dst = &it.file;
                            else if (streq(f, "contentType") || streq(f, "content_type") || streq(f, "package_type")) dst = &it.contentType;
                        }
                        if (f && streq(f, "size")) it.size = jnum(j);
                        else if (dst && j.p < j.e && *j.p == '"') { if (*dst) lume_free(*dst); *dst = jstr(j); }
                        else jskip(j);
                        if (f) lume_free(f);
                        jws(j); if (j.p < j.e && *j.p == ',') j.p++;
                    }
                    if (it.url && it.name) visit(it, ctx);
                }
                feedFree(it);
                jws(j); if (j.p < j.e && *j.p == ',') j.p++;
            }
        }
        jws(j); if (j.p < j.e && *j.p == ',') j.p++;
    }
}

static void parseFeed(const char* json, int len, FeedVisitor visit, void* ctx) {
    // Detecta o formato novo sem alterar o leitor FPKGi legado.
    JP probe = {json, json + len}; jws(probe); if (probe.p < probe.e && *probe.p == '{') {
        probe.p++; bool hasItems = false;
        for (;;) {
            jws(probe); if (probe.p >= probe.e || *probe.p == '}') break;
            char* k = jstr(probe); jws(probe); if (probe.p < probe.e && *probe.p == ':') probe.p++; jws(probe);
            if (k && streq(k, "items")) hasItems = true;
            if (k) lume_free(k);
            jskip(probe); jws(probe); if (probe.p < probe.e && *probe.p == ',') probe.p++; else break;
        }
        if (hasItems) { parseFastItems(json, len, visit, ctx); return; }
    }
    JP j; j.p = json; j.e = json + len;
    jws(j); if (j.p >= j.e || *j.p != '{') return; j.p++;
    // 1ª passada: "console" no topo do arquivo vale para os itens que não têm o seu
    char* listConsole = 0;
    { JP k = j;
      for (;;) {
          jws(k); if (k.p >= k.e || *k.p == '}') break;
          char* key = jstr(k); jws(k); if (k.p < k.e && *k.p == ':') k.p++; jws(k);
          bool isCon = key && (streq(key, "console") || streq(key, "system") || streq(key, "platform")); if (key) lume_free(key);
          if (isCon && k.p < k.e && *k.p == '"') { if (listConsole) lume_free(listConsole); listConsole = jstr(k); } else jskip(k);
          jws(k); if (k.p < k.e && *k.p == ',') k.p++; else if (k.p < k.e && *k.p != '}') break;
      } }
    parseFeedData(j, visit, ctx, listConsole);
    if (listConsole) lume_free(listConsole);
}
static void parseFeedData(JP& j, FeedVisitor visit, void* ctx, const char* listConsole) {
    for (;;) {
        jws(j); if (j.p >= j.e || *j.p == '}') return;
        char* key = jstr(j); jws(j); if (j.p < j.e && *j.p == ':') j.p++; jws(j);
        bool isData = key && streq(key, "DATA"); if (key) lume_free(key);
        if (!isData || j.p >= j.e || *j.p != '{') { jskip(j); }
        else {
            j.p++;
            for (;;) {
                jws(j); if (j.p >= j.e) return; if (*j.p == '}') { j.p++; break; }
                        FeedItem it = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
                it.url = jstr(j); jws(j); if (j.p < j.e && *j.p == ':') j.p++; jws(j);
                if (j.p < j.e && *j.p == '{') {
                    j.p++;
                    for (;;) {
                        jws(j); if (j.p >= j.e) break; if (*j.p == '}') { j.p++; break; }
                        char* f = jstr(j); jws(j); if (j.p < j.e && *j.p == ':') j.p++; jws(j);
                        char** dst = 0;
                        if (f) {
                            if (streq(f, "name")) dst = &it.name; else if (streq(f, "title_id")) dst = &it.titleId; else if (streq(f, "region")) dst = &it.region;
                            else if (streq(f, "version")) dst = &it.version; else if (streq(f, "release")) dst = &it.release; else if (streq(f, "min_fw")) dst = &it.minFw;
                            else if (streq(f, "cover_url")) dst = &it.cover;
                            else if (streq(f, "group")) dst = &it.grupo; else if (streq(f, "cover_own")) dst = &it.capaPropria;
                            else if (streq(f, "console") || streq(f, "system") || streq(f, "platform")) dst = &it.console;
                            else if (streq(f, "file")) dst = &it.file;
                            else if (streq(f, "contentType") || streq(f, "content_type") || streq(f, "package_type")) dst = &it.contentType;
                        }
                        if (f && streq(f, "size")) it.size = jnum(j);
                        else if (dst && j.p < j.e && *j.p == '"') { if (*dst) lume_free(*dst); *dst = jstr(j); }
                        else jskip(j);
                        if (f) lume_free(f);
                        jws(j); if (j.p < j.e && *j.p == ',') j.p++;
                    }
                } else jskip(j);
                if (!it.console && listConsole) it.console = sdupN(listConsole);
                if (it.url && it.name) visit(it, ctx);
                feedFree(it);
                jws(j); if (j.p < j.e && *j.p == ',') j.p++;
            }
        }
        jws(j); if (j.p < j.e && *j.p == ',') j.p++;
    }
}

static bool containsCI(const char* s, const char* w) {
    for (; s && *s; s++) { const char *a = s, *b = w; while (*a && *b) { char x = *a, y = *b; if (x >= 'A' && x <= 'Z') x += 32; if (x != y) break; a++; b++; } if (!*b) return true; }
    return false;
}
static bool typeToken(const char* t, const char* token) {
    if (!t || !token) return false;
    while (*t && *token) { char a = *t++, b = *token++; if (a >= 'A' && a <= 'Z') a += 32; if (b >= 'A' && b <= 'Z') b += 32; if (a != b) return false; }
    return !*t && !*token;
}
static const char* packageLabel(int kind, const FeedItem& it) {
    if (kind == LUME_FEED_PATCH) return "Patch";
    if (kind == LUME_FEED_DLC) return "DLC";
    if (it.contentType && (typeToken(it.contentType, "demo") || typeToken(it.contentType, "trial") || typeToken(it.contentType, "beta"))) return "Demo";
    if (it.contentType && (typeToken(it.contentType, "gp") || containsCI(it.contentType, "patch"))) return "Patch";
    if (it.contentType && (typeToken(it.contentType, "ac") || containsCI(it.contentType, "dlc"))) return "DLC";
    if (it.contentType && (typeToken(it.contentType, "unknown") || containsCI(it.contentType, "unclassified"))) return "Tipo não confirmado";
    // Fast feeds now carry content_type. This fallback is intentionally
    // conservative for older/custom feeds: an absent type is not a proof of
    // a complete game, so it must not enter the "Jogos base" filter.
    if (kind == LUME_FEED_FAST) return "Tipo não confirmado";
    return "Jogo base";
}
static bool looksLikeEmulator(const char* name) {
    static const char* KW[] = {"retroarch", "emulat", "snes9x", "psnes", "pnes", "nestopia", "pgen", "genesis plus", "final burn", "pfbn", "mame", "ppsspp", "duckstation", "pcsx", "dosbox", "scummvm", "mgba", "mednafen", "stella", 0};
    for (int i = 0; KW[i]; i++) if (containsCI(name, KW[i])) return true;
    return false;
}
static int yearOf(const char* s) { // "08-01-2025" ou "2025-01-08"
    for (const char* p = s; p && *p; p++) if (p[0] >= '1' && p[0] <= '2' && p[1] >= '0' && p[1] <= '9' && p[2] >= '0' && p[2] <= '9' && p[3] >= '0' && p[3] <= '9' && !(p[4] >= '0' && p[4] <= '9')) return (p[0] - '0') * 1000 + (p[1] - '0') * 100 + (p[2] - '0') * 10 + (p[3] - '0');
    return 0;
}

struct FeedAdd { int kind, added, skipped; };
// Textos do catálogo em blocos: trocar a lista solta tudo de uma vez. Os da lista anterior duram até a troca seguinte, porque
// uma thread de download pode estar usando um nome.
struct TextoBloco { TextoBloco* prox; int usado, cap; };
static TextoBloco *textos = 0, *textosAntes = 0;
static char* catDup(const char* s) {
    if (!s) s = "";
    int n = slen(s) + 1;
    if (!textos || textos->cap - textos->usado < n) {
        int cap = n > 262144 ? n : 262144;
        TextoBloco* b = (TextoBloco*)lume_alloc(sizeof(TextoBloco) + (size_t)cap); if (!b) return (char*)"";
        b->prox = textos; b->usado = 0; b->cap = cap; textos = b;
    }
    char* d = (char*)(textos + 1) + textos->usado; textos->usado += n; mcpy(d, s, n); return d;
}
static int pulados[LUME_PULADO_N];   // itens da lista que este aparelho não mostra, por motivo (desde lume_begin_catalog)
static void pula(FeedAdd& ctx, int motivo) { ctx.skipped++; pulados[motivo]++; }
static void extras(Game& g, const FeedItem& it) {
    g.avulso = false; g.capaPropria = it.capaPropria && it.capaPropria[0] == '1'; g.grupo = 0;
    if (!it.grupo || !*it.grupo) return;
    unsigned long long h = 14695981039346656037ull; for (const char* p = it.grupo; *p; p++) { h ^= (u8)*p; h *= 1099511628211ull; }
    g.grupo = (h >> 2) | 1;
}
// Nome do arquivo a gravar: campo "file" ou o fim da URL (sem ?query, com %XX decodificado). Só caracteres
// seguros (nada de / \ : * ? " < > |), no máximo 150 bytes. "" = não deu.
static void romFileName(const char* url, const char* file, char* out, int n) {
    int k = 0; const char* s = file && *file ? file : 0;
    if (!s) { const char* e = url; while (*e && *e != '?' && *e != '#') e++; const char* b = e; while (b > url && b[-1] != '/') b--;
              for (const char* p = b; p < e && k < n - 1; p++) {
                  char c = *p;
                  if (c == '%' && p + 2 < e) { int v = 0; bool ok = true; for (int q = 1; q <= 2; q++) { char h = p[q]; v *= 16; if (h >= '0' && h <= '9') v += h - '0'; else if (h >= 'a' && h <= 'f') v += h - 'a' + 10; else if (h >= 'A' && h <= 'F') v += h - 'A' + 10; else ok = false; } if (ok) { c = (char)v; p += 2; } }
                  else if (c == '+') c = ' ';
                  out[k++] = c;
              } }
    else { while (*s && k < n - 1) out[k++] = *s++; }
    out[k] = 0;
    for (int i = 0; out[i]; i++) { unsigned char c = (unsigned char)out[i]; if (c < 32 || c == '/' || c == '\\' || c == ':' || c == '*' || c == '?' || c == '"' || c == '<' || c == '>' || c == '|') out[i] = '_'; }
    if (k > 150) { const char* d = 0; for (int i = 0; out[i]; i++) if (out[i] == '.') d = out + i; int el = d ? (int)(out + k - d) : 0; if (el > 12) el = 0; if (el) mcpy(out + 150 - el, d, el + 1); else out[150] = 0; }
    while (out[0] == '.' || out[0] == ' ') { int i = 0; while (out[i]) { out[i] = out[i + 1]; i++; } }
}
static int sysByName(const char* c) {
    if (!c || !*c) return -1;
    for (int s = 0; s < nSys; s++) if (SYS_CORE[s] && (streq(c, SYS_FOLDER[s]) || streq(c, PL_NAME[SYS_PL[s]]) || streq(c, PL_SHORT[SYS_PL[s]]))) return s;
    return -1;
}
static void feedAddRom(FeedItem& it, FeedAdd& ctx) {
    char fn[160]; romFileName(it.url, it.file, fn, sizeof fn);
    int sys = !fn[0] ? -1 : (romResolver ? romResolver(it.console ? it.console : "", fn) : sysByName(it.console));
    if (!fn[0]) { pula(ctx, LUME_PULADO_ARQUIVO); return; }
    if (sys == -1 || sys >= nSys) { pula(ctx, LUME_PULADO_CONSOLE); return; }
    if (sys < 0 || !SYS_CORE[sys]) { pula(ctx, LUME_PULADO_EMULADOR); return; }   // conhecido, mas este aparelho não tem o emulador
    Game& g = games[nGames];
    g.title = catDup(it.name); g.plat = SYS_PL[sys]; g.sys = sys; g.rom = false; g.romDl = true; g.file = catDup(fn); g.comp = false;
    g.sizeMB = it.size > 0 ? (int)((it.size + 524288) / 1048576) : 0; g.sizeKB = it.size > 0 ? (int)((it.size + 1023) / 1024) : 0;
    g.year = yearOf(it.release); g.genre = "ROM";
    SB t; t.clear(); const char* d = 0; for (const char* p = fn; *p; p++) if (*p == '.') d = p;
    t.s("Arquivo ").s(d ? d : "sem extensão"); g.players = catDup(t.b);
    t.clear(); t.s("ROM de ").s(PL_NAME[g.plat]).s("  \xE2\x80\xA2  vai para /data/lume/roms/").s(SYS_FOLDER[sys]).s("  \xE2\x80\xA2  ").s(fn);
    if (it.region && *it.region) t.s("  \xE2\x80\xA2  ").s(it.region);
    g.desc = catDup(t.b);
    g.sourceUrl = catDup(it.url); g.titleId = ""; g.path = "";
    gameSource[nGames] = (unsigned char)sourceOfUrl(it.url);
    g.coverUrl = catDup(it.cover ? it.cover : "");
    if (it.cover && *it.cover) coverKey(it.cover, g.key); else g.key[0] = 0;
#ifdef LUME_LINUX
    // Sem capa na lista: ganha uma chave pelo console e arquivo, e a capa vem do pacote ou do libretro-thumbnails (main.cpp)
    if (!g.key[0]) { t.clear(); t.s(SYS_FOLDER[sys]).s("/").s(fn); coverKey(t.b, g.key); }
#endif
    g.cover = g.key;
    g.full.px = 0; g.thumb.px = 0; g.qs.px = 0; g.qb.px = 0; g.hasCover = false;
    extras(g, it);
    nGames++; ctx.added++;
}
static void feedAddVisitor(FeedItem& it, void* c) {
    FeedAdd& ctx = *(FeedAdd*)c; if (nGames >= GAME_CAP - LIB_RESERVE) { pula(ctx, LUME_PULADO_LIMITE); return; }
    if (ctx.kind == LUME_FEED_ROMS) { feedAddRom(it, ctx); return; }
    Game& g = games[nGames];
    g.romDl = false; g.file = ""; g.comp = ctx.kind == LUME_FEED_COMP;
    g.title = catDup(it.name);
    if (ctx.kind == LUME_FEED_PS1) g.plat = PL_PS1;
    else if (ctx.kind == LUME_FEED_PS2) g.plat = PL_PS2;
    else if (ctx.kind == LUME_FEED_PSP) g.plat = PL_PSP;
    else if (ctx.kind == LUME_FEED_GAMES || ctx.kind == LUME_FEED_PS4 || ctx.kind == LUME_FEED_FAST || ctx.kind == LUME_FEED_DLC || ctx.kind == LUME_FEED_PATCH || ctx.kind == LUME_FEED_COMP) g.plat = PL_PS4;
    else if (ctx.kind == LUME_FEED_THEMES) g.plat = PL_HB;
    else g.plat = (ctx.kind == LUME_FEED_EMULATORS || looksLikeEmulator(it.name)) ? PL_EMU : PL_HB;
    if (g.comp && it.file && *it.file) g.file = catDup(it.file);   // nome do .zip/.7z a gravar
    g.genre = ctx.kind == LUME_FEED_COMP ? "Compactado" : ctx.kind == LUME_FEED_THEMES ? "Tema" : ((ctx.kind == LUME_FEED_GAMES || ctx.kind == LUME_FEED_PS4 || ctx.kind == LUME_FEED_FAST || ctx.kind == LUME_FEED_DLC || ctx.kind == LUME_FEED_PATCH) ? packageLabel(ctx.kind, it) : (g.plat == PL_EMU ? "Emulador" : (g.plat == PL_HB ? "Homebrew" : "Jogo")));
    g.sizeMB = it.size > 0 ? (int)((it.size + 524288) / 1048576) : 0; if (it.size > 0 && g.sizeMB < 1) g.sizeMB = 1;
    g.year = yearOf(it.release);
    SB t; t.clear(); if (it.version && *it.version) t.s("Versão ").s(it.version); else t.s("Versão única");
    g.players = catDup(t.b);
    t.clear(); t.s(g.plat == PL_EMU ? "Emulador" : (g.plat == PL_HB ? "Homebrew" : PL_NAME[g.plat]));
    if (it.titleId && *it.titleId) t.s("  \xE2\x80\xA2  ").s(it.titleId);
    if (it.region && *it.region) t.s("  \xE2\x80\xA2  ").s(it.region);
    if (it.minFw && *it.minFw) t.s("  \xE2\x80\xA2  firmware ").s(it.minFw);
    g.desc = catDup(t.b);
    g.sourceUrl = catDup(it.url);
    gameSource[nGames] = ctx.kind == LUME_FEED_FAST ? 2 : (unsigned char)sourceOfUrl(it.url);
    g.titleId = catDup(it.titleId ? it.titleId : "");
    // A lista Fast/PSN normalmente não traz cover_url. Reaproveite a capa já
    // conhecida do mesmo Title ID na lista Archive/FPKGi, sem baixar outra
    // imagem nem duplicar cache. O feed Archive vem antes do fast-pkgs.
    const char* inheritedCover = it.cover;
    char fastCover[240] = "";
    if ((!inheritedCover || !*inheritedCover) && ctx.kind == LUME_FEED_FAST && it.titleId && *it.titleId) {
        for (int k = 0; k < nGames; k++) {
            if (games[k].titleId && sameTitleId(games[k].titleId, it.titleId) && games[k].coverUrl && *games[k].coverUrl) {
                inheritedCover = games[k].coverUrl; break;
            }
        }
        if (!inheritedCover || !*inheritedCover) { fastCoverUrl(it.titleId, fastCover, sizeof fastCover); if (fastCover[0]) inheritedCover = fastCover; }
    }
    g.coverUrl = catDup(inheritedCover ? inheritedCover : "");
    if (inheritedCover && *inheritedCover) coverKey(inheritedCover, g.key); else g.key[0] = 0;
    g.cover = g.key;
    g.full.px = 0; g.thumb.px = 0; g.qs.px = 0; g.qb.px = 0; g.hasCover = false; g.rom = false; g.path = ""; g.sys = -1; g.sizeKB = g.sizeMB * 1024;
    extras(g, it);
    nGames++; ctx.added++;
}

struct FeedScan { void (*cb)(const char*, const char*, void*); void* user; int n; };
static void feedScanVisitor(FeedItem& it, void* c) {
    FeedScan& ctx = *(FeedScan*)c; if (!it.cover || !*it.cover) return;
    char key[24]; coverKey(it.cover, key); ctx.cb(it.cover, key, ctx.user); ctx.n++;
}

// Renovação de links temporários: a lista pode ser baixada novamente sem
// alterar a biblioteca já exibida. O PS4 usa isso quando um CDN responde 410.
struct FeedFindUrl {
    const char* titleId;
    const char* title;
    const char* oldUrl;
    char* out;
    int cap;
};
static bool feedTextEq(const char* a, const char* b) {
    if (!a || !b) return false;
    while (*a && *b) {
        char x = *a++, y = *b++;
        if (x >= 'A' && x <= 'Z') x = (char)(x + 32);
        if (y >= 'A' && y <= 'Z') y = (char)(y + 32);
        if (x != y) return false;
    }
    return !*a && !*b;
}
static void feedFindUrlVisitor(FeedItem& it, void* c) {
    FeedFindUrl& f = *(FeedFindUrl*)c;
    if (f.out[0] || !it.url || !*it.url) return;
    bool id = f.titleId && *f.titleId && it.titleId && *it.titleId && feedTextEq(f.titleId, it.titleId);
    bool name = f.title && *f.title && it.name && *it.name && feedTextEq(f.title, it.name);
    bool old = f.oldUrl && *f.oldUrl && feedTextEq(f.oldUrl, it.url);
    if (id || (!f.titleId || !*f.titleId) && name || old) {
        int n = 0; while (it.url[n] && n < f.cap - 1) { f.out[n] = it.url[n]; n++; }
        f.out[n] = 0;
    }
}

// ---------------------------------------------------------------- API
extern "C" {

void lume_init(int w, int h) {
    SW = w; SH = h; SX = w - 408; FB = (u32*)lume_alloc((size_t)w * h * 4); BG = (u32*)lume_alloc((size_t)w * h * 4);
    BG_SIDE = (u32*)lume_alloc((size_t)w * h * 4);   // sem memória: segue desenhando o painel a cada quadro
    for (int i = 0; i < 8; i++) homeFor[i] = -1;
    buildBackground(); buildSideBackground(); applyGrid(); dirty = true;
}

const char* lume_font_name(int id) { return (id >= 0 && id < LF_COUNT) ? FONT_NAMES[id] : ""; }

int lume_add_font(int id, const uint8_t* rgba_, int w, int h, const char* meta, int metaLen) {
    if (id < 0 || id >= LF_COUNT) return 0;
    Font& f = fonts[id]; f.aw = w; f.ah = h; f.a = (u8*)lume_alloc((size_t)w * h);
    for (int i = 0; i < w * h; i++) f.a[i] = rgba_[i * 4 + 3];
    f.kern = (i16*)lume_alloc(94 * 94 * 2); for (int i = 0; i < 94 * 94; i++) f.kern[i] = 0;
    for (int i = 0; i < 256; i++) f.has[i] = 0; f.nx = 0;
    P_ = meta; PE_ = meta + metaLen;
    while (P_ < PE_) {
        pSkip(); char k = P_ < PE_ ? *P_ : 0;
        if (k == 'i') { while (P_ < PE_ && *P_ != ' ') P_++; f.px = pInt(); f.asc = pInt(); f.desc = pInt(); f.lineH = pInt(); pInt(); pInt(); }
        else if (k == 'g') { P_++; int cp = pInt(); Glyph g; g.x = (i16)pInt(); g.y = (i16)pInt(); g.w = (i16)pInt(); g.h = (i16)pInt(); g.ox = (i16)pInt(); g.oy = (i16)pInt(); g.adv = pInt();
            if (cp < 256) { f.g[cp] = g; f.has[cp] = 1; } else if (f.nx < 16) { f.xcp[f.nx] = cp; f.xg[f.nx++] = g; } }
        else if (k == 'k') { P_++; int a = pInt(), b = pInt(), v = pInt(); if (a > 32 && a < 127 && b > 32 && b < 127) f.kern[(a - 33) * 94 + (b - 33)] = (i16)v; }
        pLine();
    }
    f.ok = true; dirty = true; return 1;
}

// 2.4.0: perfil da conta Lume
void lume_set_avatar_art(int idx, const uint8_t* p, int w, int h) {
    if (idx < 0 || idx >= LUME_AVATAR_MAX || !p || w <= 0 || h <= 0) return;
    Img src = imgFromRGBA(p, w, h);
    if (w == AV_PICK && h == AV_PICK) avArt[idx] = src; else { avArt[idx] = resampleCover(src, AV_PICK, AV_PICK); lume_free(src.px); }
    if (idx == profAvatar) avHeadFor = -2;
    dirty = true;
}
void lume_profile_info(int linked, const char* nick, int avatar) {
    bool l = linked != 0; char n[48]; int k = 0; if (nick) while (nick[k] && k < 47) { n[k] = nick[k]; k++; } n[k] = 0;
    if (avatar < -1 || avatar >= LUME_AVATAR_MAX) avatar = -1;
    if (l == profLinked && avatar == profAvatar && streq(n, profNick)) return;
    profLinked = l; profAvatar = avatar; mcpy(profNick, n, k + 1); avHeadFor = -2;
    if (!l) avOn = false;
    dirty = true;
}
void lume_set_logo(const uint8_t* p, int w, int h) { Img src = imgFromRGBA(p, w, h); logo = (w == 52 && h == 52) ? src : resampleCover(src, 52, 52); dirty = true; }

int lume_load_catalog(const char* text, int len) {
    char* buf = (char*)lume_alloc(len + 1); mcpy(buf, text, len); buf[len] = 0;
    int lines = 1; for (int i = 0; i < len; i++) if (buf[i] == '\n') lines++;
    games = (Game*)lume_alloc(sizeof(Game) * (lines > GAME_CAP ? lines : GAME_CAP)); nGames = 0;
    char* p = buf;
    while (*p) {
        char* e = p; while (*e && *e != '\n') e++;
        char* next = *e ? e + 1 : e; *e = 0; if (e > p && e[-1] == '\r') e[-1] = 0;
        if (*p && *p != '#') {
            char* f[9]; int n = 0; f[n++] = p;
            for (char* q = p; *q && n < 9; q++) if (*q == '|') { *q = 0; f[n++] = q + 1; }
            if (n >= 8) {
                Game& g = games[nGames]; g.title = f[0]; g.sizeMB = atoi_(f[2]); g.genre = f[3]; g.year = atoi_(f[4]); g.players = f[5]; g.cover = f[6]; g.desc = f[7];
                g.sourceUrl = n >= 9 ? f[8] : "";
                gameSource[nGames] = (unsigned char)sourceOfUrl(g.sourceUrl);
                g.plat = PL_PS4; for (int k = 0; k < PL_COUNT; k++) if (PL_LABEL[k] && streq(f[1], PL_LABEL[k])) g.plat = k;
                g.coverUrl = ""; g.titleId = ""; g.path = ""; g.file = ""; g.rom = false; g.romDl = false; g.comp = false; g.sys = -1; g.sizeKB = g.sizeMB * 1024; g.key[0] = 0; g.full.px = 0; g.thumb.px = 0; g.qs.px = 0; g.qb.px = 0; g.hasCover = false; nGames++;
            }
        }
        p = next;
    }
    // A fila começa vazia. Itens só entram quando o usuário seleciona um jogo.
    nQueue = 0; catGen++; romGen++; queueGen++;
    rebuildFilters(); rebuildVisible(false); dirty = true;
    return nGames;
}

const char* lume_cover_file(int i) { return (i >= 0 && i < nGames) ? games[i].cover : ""; }

// O cache persistente fica no disco; a RAM mantém somente a janela visível,
// mais as imagens atualmente usadas pelos painéis. Sem esse limite, navegar
// por centenas de itens deixava todos os posters decodificados no processo e
// podia esgotar a memória do PS4.
static bool coverInVisibleWindow(int i) {
    if (i == focusFor || i == sideFor || i == modalFor) return true;
    if (!isGridTab(tab) || nVis <= 0) return false;
    if (tab == TAB_LIB && (libLevel == 0 || conLoading)) return false; // cards dos consoles: nenhuma capa de jogo
    int first = scrollRow * COLS;
    int last = imin(nVis, (scrollRow + ROWS + 2) * COLS);
    for (int p = first; p < last; p++) if (vis[p] == i) return true;
    return false;
}
// Itens da fila que aparecem agora: na aba Downloads, as linhas da tela; nas grades (menos Emuladores),
// os primeiros do painel "Fila de downloads". 2.3.7: antes a capa deles era decodificada pelo app e logo
// em seguida liberada aqui (não estavam na "janela visível"), e isso se repetia a cada 180 ms.
static int shownQueue(int* out, int cap) {
    int n = 0;
    if (tab == TAB_DOWNLOADS) {
        int ord[256]; int m = dlOrder(ord);
        for (int k = imax(0, dlScroll); k < m && k < dlScroll + DL_ROWS && n < cap; k++) out[n++] = queue[ord[k]].game;
    } else if (isGridTab(tab) && tab != TAB_LIB) {
        for (int pass = 0; pass < 2; pass++)
            for (int i = 0; i < nQueue && n < cap && n < 4; i++) if (dlBusy(queue[i].state) == (pass == 0)) out[n++] = queue[i].game;
    }
    return n;
}
static bool coverWanted(int i, const int* sq, int nsq) {
    if (coverInVisibleWindow(i)) return true;
    for (int k = 0; k < nsq; k++) if (sq[k] == i) return true;
    return false;
}
static void trimDecodedCovers() {
    int kept = 0, sq[16]; int nsq = shownQueue(sq, 16);
    for (int i = 0; i < nGames; i++) {
        Game& g = games[i]; if (!g.hasCover) continue;
        if (coverWanted(i, sq, nsq) && kept < 96) { kept++; continue; }
        if (g.full.px) { lume_free(g.full.px); g.full = Img{0, 0, 0}; }
        if (g.thumb.px) { lume_free(g.thumb.px); g.thumb = Img{0, 0, 0}; }
        if (g.qs.px) { lume_free(g.qs.px); g.qs = Img{0, 0, 0}; }
        if (g.qb.px) { lume_free(g.qb.px); g.qb = Img{0, 0, 0}; }
        g.hasCover = false;
    }
}

static void setPoster(int i, Img poster) {
    Game& g = games[i];
    if (g.full.px) lume_free(g.full.px);
    if (g.thumb.px) lume_free(g.thumb.px);
    if (g.qs.px) { lume_free(g.qs.px); g.qs.px = 0; }
    if (g.qb.px) { lume_free(g.qb.px); g.qb.px = 0; }
    g.full = poster; g.thumb = resampleCover(poster, CW, CH); bakeCardShade(g.thumb); g.hasCover = true; dirty = true;
    if (focusFor == i) focusFor = -1; if (sideFor == i) sideFor = -1; if (modalFor == i) modalFor = -1;
    for (int k = 0; k < 8; k++) if (homeFor[k] == i) homeFor[k] = -1;
    if (syncMode == 1) { Img& r = recentImg[nRecent % 12]; r = resampleCover(poster, 120, 160, r); nRecent++; }
    trimDecodedCovers();
}
void lume_set_cover(int i, const uint8_t* p, int w, int h) {
    if (i < 0 || i >= nGames || !p || w <= 0 || h <= 0) return;
    Img src = imgFromRGBA(p, w, h);
    Img poster = makePoster(src);
    lume_free(src.px);
    setPoster(i, poster);
}
// 2.3.7: pôster já pronto (120x160, guardado em covers-mini): entra sem decodificar o PNG de novo.
void lume_set_cover_poster(int i, const uint32_t* argb, int w, int h) {
    if (i < 0 || i >= nGames || !argb || w != LUME_POSTER_W || h != LUME_POSTER_H) return;
    Img p = imgNew(w, h); mcpy(p.px, argb, (size_t)w * h * 4);
    setPoster(i, p);
}
int lume_cover_poster(int i, const uint32_t** argb, int* w, int* h) {
    if (i < 0 || i >= nGames || !games[i].hasCover || !games[i].full.px) return 0;
    if (games[i].full.w != LUME_POSTER_W || games[i].full.h != LUME_POSTER_H) return 0;
    *argb = games[i].full.px; *w = games[i].full.w; *h = games[i].full.h; return 1;
}
int lume_cover_wanted(int i) {
    if (i < 0 || i >= nGames) return 0;
    int sq[16]; int nsq = shownQueue(sq, 16);
    return coverWanted(i, sq, nsq) ? 1 : 0;
}
int lume_queue_cover_indices(int* out, int cap) {
    if (!out || cap <= 0) return 0;
    int sq[16]; int nsq = shownQueue(sq, 16), n = 0;
    for (int k = 0; k < nsq && n < cap; k++) { int g = sq[k]; if (g >= 0 && g < nGames && games[g].key[0] && !games[g].hasCover) out[n++] = g; }
    return n;
}

void lume_prepare_for_game(void) {
    // O core do emulador precisa de um bloco grande de RAM contígua. As capas
    // continuam no cache em disco, mas suas cópias decodificadas deixam de
    // ocupar memória enquanto o jogo está aberto.
    lume_release_covers();
    // fotos dos consoles no tamanho do card: refeitas da original quando os cards aparecem de novo
    for (int s = 0; s < LUME_SYS_MAX; s++) if (sysArtFit[s].px) { lume_free(sysArtFit[s].px); sysArtFit[s] = Img{0, 0, 0}; }
}

// Modo emulador: ao entrar, as capas da Loja saem da memória; ao sair do jogo ou voltar para a Loja, a
// janela visível volta do cache em disco (lume_cover_prefetch_indices).
void lume_release_covers(void) {
    for (int i = 0; i < nGames; i++) {
        Game& g = games[i];
        if (g.full.px) { lume_free(g.full.px); g.full = Img{0, 0, 0}; }
        if (g.thumb.px) { lume_free(g.thumb.px); g.thumb = Img{0, 0, 0}; }
        if (g.qs.px) { lume_free(g.qs.px); g.qs = Img{0, 0, 0}; }
        if (g.qb.px) { lume_free(g.qb.px); g.qb = Img{0, 0, 0}; }
        g.hasCover = false;
    }
    if (focusImg.px) { lume_free(focusImg.px); focusImg = Img{0, 0, 0}; }
    if (sideImg.px) { lume_free(sideImg.px); sideImg = Img{0, 0, 0}; }
    if (modalImg.px) { lume_free(modalImg.px); modalImg = Img{0, 0, 0}; }
    for (int i = 0; i < 8; i++) if (homeImg[i].px) { lume_free(homeImg[i].px); homeImg[i] = Img{0, 0, 0}; }
    for (int i = 0; i < 12; i++) if (recentImg[i].px) { lume_free(recentImg[i].px); recentImg[i] = Img{0, 0, 0}; }
    focusFor = sideFor = modalFor = -1;
    for (int i = 0; i < 8; i++) homeFor[i] = -1;
    dirty = true;
}

int lume_game_count(void) { return nGames; }
const char* lume_cover_url(int i) { return (i >= 0 && i < nGames && games[i].coverUrl) ? games[i].coverUrl : ""; }
const char* lume_cover_key(int i) { return (i >= 0 && i < nGames) ? games[i].key : ""; }
int lume_game_has_cover(int i) { return i >= 0 && i < nGames && games[i].hasCover ? 1 : 0; }
int lume_cover_prefetch_indices(int* out, int cap) {
    if (!out || cap <= 0 || !isGridTab(tab) || nVis <= 0) return 0;
    if (tab == TAB_LIB && (libLevel == 0 || conLoading)) return 0; // cards dos consoles: nenhuma capa de jogo
    int first = scrollRow * COLS;
    int last = imin(nVis, (scrollRow + ROWS + 2) * COLS);
    int n = 0;
    for (int p = first; p < last && n < cap; p++) {
        int g = vis[p];
        if (g >= 0 && g < nGames && games[g].key[0] && !games[g].hasCover) out[n++] = g;
    }
    return n;
}
void lume_key_for_url(const char* url, char out[24]) { coverKey(url, out); }

void lume_begin_catalog(void) {
    if (!games) games = (Game*)lume_alloc(sizeof(Game) * GAME_CAP);
    if (nGames) { lume_remove_roms(); lume_release_covers(); nVis = 0; }   // troca da lista com o app aberto
    for (TextoBloco* b = textosAntes; b;) { TextoBloco* p = b->prox; lume_free(b); b = p; }
    textosAntes = textos; textos = 0;
    for (int i = 0; i < LUME_PULADO_N; i++) pulados[i] = 0;
    nGames = 0; nQueue = 0; nAct = 0; actMenu = false; filterSel = 0; sel = 0; scrollRow = 0;
    catGen++; romGen++; queueGen++;
    focusFor = sideFor = modalFor = -1; for (int k = 0; k < 8; k++) homeFor[k] = -1;
}

int lume_add_feed(const char* json, int len, int kind) {
    if (!games) lume_begin_catalog();
    FeedAdd ctx; ctx.kind = kind; ctx.added = 0; ctx.skipped = 0;
    parseFeed(json, len, feedAddVisitor, &ctx);
    lastFeedSkipped = ctx.skipped;
    catGen++;
    return ctx.added;
}

int lume_end_catalog(void) {
    rebuildCons(); rebuildFilters(); rebuildVisible(false);
    if (tab == TAB_LIB && libLevel == 0) zone = Z_GRID; else { zone = nVis ? Z_GRID : Z_FILTER; rowSel = filterSel; }
    dirty = true; return nGames;
}

int lume_feed_scan(const char* json, int len, void (*cb)(const char*, const char*, void*), void* user) {
    FeedScan ctx; ctx.cb = cb; ctx.user = user; ctx.n = 0;
    parseFeed(json, len, feedScanVisitor, &ctx);
    return ctx.n;
}

int lume_feed_find_url(const char* json, int len, const char* titleId, const char* title,
                       const char* oldUrl, char* out, int outLen) {
    if (!out || outLen <= 0) return 0;
    out[0] = 0;
    FeedFindUrl ctx; ctx.titleId = titleId; ctx.title = title; ctx.oldUrl = oldUrl; ctx.out = out; ctx.cap = outLen;
    parseFeed(json, len, feedFindUrlVisitor, &ctx);
    return out[0] ? 1 : 0;
}

void lume_sync_state(int mode, int done, int total, int failed, const char* status) {
    if (mode != syncMode) dirty = true;
    else if (done != syncDone || total != syncTotal || failed != syncFailed) bgDirty = true;
    if (mode == 1 && syncMode != 1) nRecent = 0;
    syncMode = mode; syncDone = done; syncTotal = total; syncFailed = failed;
    int n = 0; if (status) while (status[n] && n < 158) { syncStatus[n] = status[n]; n++; }
    syncStatus[n] = 0;
}

int lume_sync_request(void) { int r = syncReq; syncReq = 0; return r; }

void lume_toast(const char* text) { toast(text); dirty = true; }

void lume_button(int b, int down) {
    if (b < 0 || b >= LB_COUNT) return;
    bool dir = b >= LB_UP && b <= LB_RIGHT;
    if (down && !held[b]) {
        // Proteção: se chegar outra direção no mesmo instante (dois caminhos de entrada
        // reportando o mesmo toque), só a primeira conta. Evita o pulo na diagonal.
        if (dir && lastDirBtn != b && nowMs - lastDirMs < 60) return;
        if (dir) { lastDirBtn = b; lastDirMs = nowMs; }
        press(b); holdMs[b] = 380;
    }
    if (!down && dir && lastDirBtn == b) lastDirBtn = -1;
    held[b] = down != 0;
}

int lume_tick(int dt) {
    if (dt > 250) dt = 250;
    nowMs += dt;
    for (int b = LB_UP; b <= LB_RIGHT; b++) if (held[b]) { holdMs[b] -= dt; while (holdMs[b] <= 0) { press(b); holdMs[b] += 85; } }
    if (railTab(tab) && !kbOn && !modal && !actMenu) for (int b = LB_L2; b <= LB_R2; b++) if (held[b]) { holdMs[b] -= dt; while (holdMs[b] <= 0) { press(b); holdMs[b] += 160; } }
    if (letterFlashMs > 0) { letterFlashMs -= dt; if (letterFlashMs <= 0) dirty = true; }
    if (kbOn) { static int blink = 0; blink += dt; if (blink >= 500) { blink = 0; dirty = true; } }
    if (toastMs > 0) { toastMs -= dt; if (toastMs <= 0) dirty = true; }
    if (bgDirty && !dirty && nowMs - bgLastMs >= (tab == TAB_DOWNLOADS ? 250 : 500)) dirty = true;
    return dirty ? 1 : 0;
}

int lume_take_action(int* game) {
    if (!nAct) return LUME_ACT_NONE;
    int a = actQ[0][0]; if (game) *game = actQ[0][1];
    for (int i = 1; i < nAct; i++) { actQ[i - 1][0] = actQ[i][0]; actQ[i - 1][1] = actQ[i][1]; }
    nAct--; return a;
}

void lume_dl_set(int g, int state, float progress, float speedMBs, int etaSec, int onDisk, const char* note) {
    if (g < 0 || g >= nGames) return;
    int q = queueFind(g);
    bool fresh = false;
    if (q < 0) { if (nQueue >= 256) return; q = nQueue++; queue[q].game = g; queue[q].note[0] = 0; fresh = true; }
    QItem& it = queue[q];
    int oldPct = (int)(it.prog * 100), oldState = it.state; bool oldDisk = it.onDisk;
    it.state = state; it.prog = fclamp(progress, 0, 1); it.speed = speedMBs; it.eta = etaSec; it.onDisk = onDisk != 0;
    int n = 0; if (note) while (note[n] && n < 298) { it.note[n] = note[n]; n++; } it.note[n] = 0;
    if (fresh || oldState != state || oldDisk != it.onDisk) queueGen++;
    // 2.3.7: mudança de estado redesenha na hora; progresso/velocidade só a cada 0,25–0,5 s (bgDirty)
    if (fresh || oldState != state) dirty = true;
    else if (oldPct != (int)(it.prog * 100) || tab == TAB_DOWNLOADS) bgDirty = true;
    // ROM baixada que divide o card com outras opções: o card passa a ser ela (sem mexer na posição da grade)
    if (oldState != state && state == LUME_DL_DONE && games[g].romDl && groupCatGen == catGen)
        for (int k = 0; k < nVis; k++) if (vis[k] < nGames && games[vis[k]].romDl && groupRep[vis[k]] == groupRep[g]) vis[k] = g;
    if (oldState != state && tab == TAB_CONTENT) { rebuildFilters(); rebuildVisible(true); } // baixou/instalou: entra em Games
}

void lume_dl_set_size(int g, long long bytes) {
    if (g < 0 || g >= nGames || bytes <= 0) return;
    int mb = (int)((bytes + 524288) / 1048576);
    if (mb < 1) mb = 1;
    if (games[g].sizeMB == mb && games[g].sizeKB == (int)((bytes + 1023) / 1024)) return;
    games[g].sizeMB = mb;
    games[g].sizeKB = (int)((bytes + 1023) / 1024);
    int q = queueFind(g);
    if (q >= 0) queueGen++;
    dirty = true;
}

void lume_dl_remove(int g) {
    int q = queueFind(g); if (q < 0) return;
    for (int k = q; k < nQueue - 1; k++) queue[k] = queue[k + 1];
    nQueue--; queueGen++; dirty = true;
    if (dlSel >= nQueue) dlSel = nQueue ? nQueue - 1 : 0;
}

int lume_find_game_by_url(const char* url) {
    if (!url) return -1;
    for (int i = 0; i < nGames; i++) { const char *a = games[i].sourceUrl, *b = url; if (!a) continue; while (*a && *a == *b) { a++; b++; } if (!*a && !*b) return i; }
    return -1;
}
const char* lume_game_title(int i) { return (i >= 0 && i < nGames) ? games[i].title : ""; }
const char* lume_game_title_id(int i) { return (i >= 0 && i < nGames && games[i].titleId) ? games[i].titleId : ""; }
const char* lume_game_pkg_url(int i) { return (i >= 0 && i < nGames && games[i].sourceUrl) ? games[i].sourceUrl : ""; }

// ---------------------------------------------------------------- biblioteca de jogos (ROMs)
int lume_add_rom(int sys, const char* title, const char* path, int sizeKB, const char* coverUrl,
                 const char* genre, const char* developer, int year, const char* players, const char* desc) {
    if (!games) lume_begin_catalog();
    if (nGames >= GAME_CAP || sys < 0 || sys >= nSys) return -1;
    Game& g = games[nGames];
    g.rom = true; g.romDl = false; g.comp = false; g.file = ""; g.sys = sys; g.plat = SYS_PL[sys];
    g.title = sdup(title); g.path = sdup(path);
    g.sizeKB = sizeKB; g.sizeMB = (sizeKB + 512) / 1024; g.year = year;
    SB t; t.clear();
    if (genre && *genre) t.s(genre); else t.s(PL_NAME[g.plat]);
    if (developer && *developer) t.s("  \xE2\x80\xA2  ").s(developer);
    g.genre = sdup(t.b);
    g.players = sdup(players && *players ? players : "Seu backup");
    if (desc && *desc) g.desc = sdup(desc);
    else { t.clear(); t.s("Jogo de ").s(PL_NAME[g.plat]).s(" da sua biblioteca. Aperte Triângulo para jogar."); g.desc = sdup(t.b); }
    g.sourceUrl = ""; g.titleId = "";
    g.coverUrl = sdup(coverUrl ? coverUrl : "");
    if (coverUrl && *coverUrl) coverKey(coverUrl, g.key); else g.key[0] = 0;
    g.cover = g.key;
    g.full.px = 0; g.thumb.px = 0; g.qs.px = 0; g.qb.px = 0; g.hasCover = false;
    romGen++;
    // sem isto, os detalhes deste jogo abriam os do primeiro item do catálogo (os grupos só são refeitos com o catálogo)
    groupRep[nGames] = nGames; groupNext[nGames] = -1; groupCount[nGames] = 1;
    g.grupo = 0; g.capaPropria = g.avulso = false;
    return nGames++;
}
// Item da fila de downloads que não está na lista atual (lista nova, outra conta): continua na fila, sem aparecer na Loja.
int lume_add_avulso(const char* url, const char* title, const char* titleId, int sys, const char* file) {
    if (!games) lume_begin_catalog();
    if (nGames >= GAME_CAP - LIB_RESERVE + 256 || nGames >= GAME_CAP || (nGames && games[nGames - 1].rom)) return -1;
    Game& g = games[nGames]; bool r = sys >= 0 && sys < nSys;
    g.title = catDup(title && *title ? title : "Download"); g.genre = r ? "ROM" : "Tipo não confirmado"; g.players = ""; g.desc = "Este item saiu da lista. O que você baixou continua guardado.";
    g.sourceUrl = catDup(url); g.titleId = catDup(titleId); g.path = ""; g.file = catDup(file); g.coverUrl = ""; g.key[0] = 0; g.cover = g.key;
    g.plat = r ? SYS_PL[sys] : PL_PS4; g.sys = r ? sys : -1; g.sizeMB = g.sizeKB = g.year = 0;
    g.full.px = 0; g.thumb.px = 0; g.qs.px = 0; g.qb.px = 0; g.hasCover = g.rom = g.comp = false; g.romDl = r;
    g.grupo = 0; g.capaPropria = false; g.avulso = true; gameSource[nGames] = 0;
    groupRep[nGames] = nGames; groupNext[nGames] = -1; groupCount[nGames] = 1; catGen++;
    return nGames++;
}
// Atualizar biblioteca: os jogos (ROMs) ficam sempre no fim da lista, depois do catálogo de homebrew;
// remove só eles (o catálogo e a fila de downloads não mudam de índice) e o app adiciona de novo.
void lume_remove_roms(void) {
    loadedSys = -1;
    while (nGames > 0 && games[nGames - 1].rom) {
        Game& g = games[nGames - 1];
        if (g.full.px) lume_free(g.full.px); if (g.thumb.px) lume_free(g.thumb.px);
        if (g.qs.px) lume_free(g.qs.px); if (g.qb.px) lume_free(g.qb.px);
        lume_free((void*)g.title); lume_free((void*)g.path); lume_free((void*)g.genre);
        lume_free((void*)g.players); lume_free((void*)g.desc); lume_free((void*)g.coverUrl);
        nGames--; romGen++;
    }
    focusFor = sideFor = modalFor = -1; for (int k = 0; k < 8; k++) homeFor[k] = -1;
    modal = false; actMenu = false;
    rebuildVisible(LOJA_ROMS && tab == TAB_ROMS); dirty = true; // a grade não pode apontar para jogos que saíram
}
void lume_library_updated(void) {
    rebuildCons(); rebuildFilters(); rebuildVisible(LOJA_ROMS && tab == TAB_ROMS);   // Loja: quem está escolhendo não sai do lugar
    if (tab == TAB_LIB) { if (libLevel == 0) zone = Z_GRID; else { zone = nVis ? Z_GRID : Z_FILTER; rowSel = filterSel; } }
    else if (isGridTab(tab) && zone == Z_GRID && !nVis) { zone = Z_FILTER; rowSel = filterSel; }
    dirty = true;
}
void lume_set_system_count(int sys, int count) {
    if (sys < 0 || sys >= LUME_SYS_MAX) return;
    bool first = !libLazy; libLazy = true; int c = count < 0 ? 0 : count;
    if (!first && sysTotal[sys] == c) return;
    sysTotal[sys] = c; sysGen++; rebuildCons();
    // ROMs na tela: o console marcado (o primeiro, ao abrir o Lume) tem que pedir os jogos dele ao app
    if (!LOJA_ROMS && tab == TAB_ROMS && !romLoading) { rebuildFilters(); rebuildVisible(true); ensureRomConsole(); }
    dirty = true;
}
void lume_console_loaded(int sys) {
    loadedSys = sys;
    if (LOJA_ROMS && tab == TAB_ROMS) { rebuildCons(); dirty = true; return; }   // jogo aberto pela Loja: a grade não muda
    if (tab == TAB_ROMS) {
        if (sys == romSys) romLoading = false;
        rebuildCons(); rebuildFilters(); rebuildVisible(false); sel = 0; scrollRow = 0;
        if (!kbOn) { zone = nVis ? Z_GRID : Z_FILTER; rowSel = filterSel; }
        // as contagens que chegaram durante a carga podem ter mudado o primeiro botão: pede o console marcado
        ensureRomConsole();
        dirty = true; return;
    }
    if (sys == libSys) conLoading = false;
    rebuildCons();
    if (tab != TAB_LIB || libLevel != 1 || sys != libSys) { dirty = true; return; } // a pessoa já saiu (ou trocou de console)
    rebuildFilters(); rebuildVisible(false); sel = 0; scrollRow = 0;
    zone = nVis ? Z_GRID : Z_FILTER; rowSel = filterSel; dirty = true;
}
int lume_emu_state(int* sys) {
    if (tab != TAB_LIB) return 0;
    if (sys) *sys = libSys;
    return libLevel == 1 ? 2 : 1;
}
int lume_game_is_rom(int i) { return (i >= 0 && i < nGames && games[i].rom) ? 1 : 0; }
int lume_game_sys(int i) { return (i >= 0 && i < nGames && (games[i].rom || games[i].romDl)) ? games[i].sys : -1; }
int lume_game_is_romdl(int i) { return (i >= 0 && i < nGames && games[i].romDl) ? 1 : 0; }
const char* lume_game_file(int i) { return (i >= 0 && i < nGames && games[i].file) ? games[i].file : ""; }
int lume_game_is_comp(int i) { return (i >= 0 && i < nGames && games[i].comp) ? 1 : 0; }
void lume_set_rom_resolver(int (*fn)(const char*, const char*)) { romResolver = fn; }
int lume_feed_skipped(void) { return lastFeedSkipped; }
int lume_feed_pulados(int motivo) { return motivo >= 0 && motivo < LUME_PULADO_N ? pulados[motivo] : 0; }
const char* lume_game_capa_console(int i) { int p = i >= 0 && i < nGames ? games[i].plat : -1; return p == PL_PS1 ? "ps1" : p == PL_PS2 ? "ps2" : p == PL_PSP ? "psp" : ""; }
int lume_cover_own(int i) { return i >= 0 && i < nGames && games[i].capaPropria ? 1 : 0; }
// Nenhuma janela, menu ou teclado aberto: trocar a lista agora não atrapalha.
int lume_pode_recarregar(void) {
#ifdef LUME_LINUX
    if (wifiOn || ctlOn || enOn || remOn) return 0;
#endif
    return !(kbOn || modal || actMenu || acctOn || updOn || pairOn || avOn);
}
int lume_selecionado(void) { return isGridTab(tab) && zone == Z_GRID && sel >= 0 && sel < nVis ? vis[sel] : -1; }
// Depois de trocar a lista: volta ao mesmo jogo, se ele continua nela.
void lume_selecionar(int g) {
    if (g < 0 || g >= nGames || !isGridTab(tab)) return;
    ensureFastGroups();
    for (int k = 0; k < nVis; k++) if (groupRep[vis[k]] == groupRep[g]) { sel = k; zone = Z_GRID; ensureVisible(); dirty = true; return; }
}
const char* lume_game_path(int i) { return (i >= 0 && i < nGames && games[i].path) ? games[i].path : ""; }
static void copyTxt(char* d, int n, const char* s) { int k = 0; if (s) while (s[k] && k < n - 1) { d[k] = s[k]; k++; } d[k] = 0; }
static bool sameTxt(const char* a, const char* b) { if (!b) b = ""; while (*a && *a == *b) { a++; b++; } return *a == *b; }
void lume_conta_ajuda(const char* text) { if (sameTxt(contaAjuda, text)) return; copyTxt(contaAjuda, sizeof contaAjuda, text); if (tab == TAB_SETTINGS) dirty = true; }
void lume_cloud_info(const char* account, const char* sync) {
    if (sameTxt(cloudVal[0], account) && sameTxt(cloudVal[1], sync)) return;
    copyTxt(cloudVal[0], 160, account); copyTxt(cloudVal[1], 160, sync); if (tab == TAB_SETTINGS) dirty = true;
}
#if LUME_CLEAN_BUILD
void lume_lists_info(const char*) { }
#else
void lume_lists_info(const char* text) { if (sameTxt(cloudVal[3], text)) return; copyTxt(cloudVal[3], 160, text); if (tab == TAB_SETTINGS) dirty = true; }
#endif
void lume_pair_show(const char* code, const char* url, const uint8_t* qr, int qrSize, const char* status) {
    if (pairOn && sameTxt(pairCode, code) && sameTxt(pairStatus, status) && pairQrN == qrSize && sameTxt(pairUrl, url)) return;
    pairOn = true; copyTxt(pairCode, sizeof pairCode, code); copyTxt(pairUrl, sizeof pairUrl, url); copyTxt(pairStatus, sizeof pairStatus, status);
    pairQrN = (qr && qrSize > 0 && qrSize <= 177) ? qrSize : 0; if (pairQrN) mcpy(pairQr, qr, (size_t)pairQrN * pairQrN);
    dirty = true;
}
void lume_pair_hide(void) { if (pairOn) { pairOn = false; dirty = true; } }
void lume_account_prompt(int show) { bool s = show != 0; if (s == acctOn) return; acctOn = s; acctBtn = 0; actMenu = false; modal = false; dirty = true; }
int lume_account_prompt_open(void) { return acctOn ? 1 : 0; }
#if LUME_CLEAN_BUILD
void lume_update_info(const char* text) { if (sameTxt(cloudVal[3], text)) return; copyTxt(cloudVal[3], 160, text); if (tab == TAB_SETTINGS) dirty = true; }
#else
void lume_update_info(const char* text) { if (sameTxt(cloudVal[4], text)) return; copyTxt(cloudVal[4], 160, text); if (tab == TAB_SETTINGS) dirty = true; }
#endif
void lume_update_prompt(const char* version, const char* notes) {
    copyTxt(updVer, sizeof updVer, version); copyTxt(updNotes, sizeof updNotes, notes);
    updOn = true; updBtn = 0; actMenu = false; modal = false; dirty = true;
#ifdef LUME_LINUX
    updReinicia = false;
#endif
}
#ifdef LUME_LINUX
void lume_remote_prompt(const char* nome, const char* codigo) {
    if (!nome) { if (remOn) { remOn = false; dirty = true; } return; }
    if (remOn && sameTxt(remCod, codigo)) return;
    copyTxt(remNome, sizeof remNome, nome); copyTxt(remCod, sizeof remCod, codigo); remOn = true; remBtn = 1; dirty = true;
}
void lume_bartop_version(const char* v) { copyTxt(bartopVer, sizeof bartopVer, v); dirty = true; }
void lume_update_restart_prompt(const char* version) { lume_update_prompt(version, ""); updReinicia = true; }
#endif
int lume_update_prompt_open(void) { return updOn ? 1 : 0; }
const char* lume_sys_name(int s) { return (s >= 0 && s < nSys) ? PL_NAME[SYS_PL[s]] : ""; }
const char* lume_sys_folder(int s) { return (s >= 0 && s < nSys && SYS_FOLDER[s]) ? SYS_FOLDER[s] : ""; }
void lume_register_system(int sys, const char* name, const char* label, const char* shortName, uint32_t rgb,
                          const char* coreName, const char* folder) {
    if (sys < 0 || sys >= LUME_SYS_MAX) return;
    int p = PL_RETRO0 + sys;
    PL_NAME[p] = sdup(name); PL_LABEL[p] = sdup(label); PL_SHORT[p] = sdup(shortName); plRgb[p] = rgb ? rgb : 0xFFD246;
    SYS_PL[sys] = p; SYS_CORE[sys] = coreName ? sdup(coreName) : nullptr; SYS_FOLDER[sys] = sdup(folder);
    if (sys >= nSys) { for (int k = nSys; k < sys; k++) { SYS_PL[k] = PL_RETRO0 + k; if (!PL_NAME[PL_RETRO0 + k]) { PL_NAME[PL_RETRO0 + k] = PL_LABEL[PL_RETRO0 + k] = PL_SHORT[PL_RETRO0 + k] = "?"; SYS_CORE[k] = nullptr; SYS_FOLDER[k] = "?"; } } nSys = sys + 1; }
    rebuildCons(); dirty = true;
}
void lume_system_info(int sys, const char* sub) {
    if (sys < 0 || sys >= LUME_SYS_MAX) return;
    SYS_SUB[sys] = (sub && *sub) ? sdup(sub) : nullptr; dirty = true;
}
void lume_set_system_art(int sys, const uint8_t* rgba, int w, int h) {
    if (sys < 0 || sys >= LUME_SYS_MAX || !rgba || w <= 0 || h <= 0) return;
    if (sysArt[sys].px) lume_free(sysArt[sys].px);
    if (sysArtFit[sys].px) lume_free(sysArtFit[sys].px);
    sysArt[sys] = imgFromRGBA(rgba, w, h); sysArtFit[sys] = Img{0, 0, 0}; dirty = true;
}
void lume_set_rom_hint(const char* text) { int n = 0; if (text) while (text[n] && n < 298) { romHint[n] = text[n]; n++; } romHint[n] = 0; dirty = true; }

// ---------------------------------------------------------------- telas durante o jogo
uint32_t* lume_framebuffer(void) { return FB; }
void lume_invalidate(void) { dirty = true; }

// ---------------------------------------------------------------- busca por nome (LUME_ACT_SEARCH)
void lume_set_search(const char* text) {
    int n = 0; if (text) while (text[n] && n < (int)sizeof searchQ - 1) { searchQ[n] = text[n]; n++; } searchQ[n] = 0;
    while (n > 0 && searchQ[n - 1] == ' ') searchQ[--n] = 0;
    rebuildFilters(); rebuildVisible(false); rowSel = filterSel;
    if (isGridTab(tab)) zone = nVis ? Z_GRID : Z_FILTER;
    if (searchQ[0]) { SB t; t.clear(); t.i(nVis).s(nVis == 1 ? " resultado para " : " resultados para ").s(searchQ); toast(t.b); }
    dirty = true;
}
const char* lume_search_text(void) { return searchQ; }

// ---------------------------------------------------------------- configurações
int lume_setting(const char* key) { return settingVal(key); }
int lume_setting_count(const char* key) { int i = setIdx(key); return i < 0 ? 0 : SETTINGS[i].n; }
const char* lume_setting_label(const char* key) { int i = setIdx(key); return i < 0 ? "" : SETTINGS[i].label; }
const char* lume_setting_choice(const char* key, int v) { int i = setIdx(key); return (i < 0 || v < 0 || v >= SETTINGS[i].n) ? "" : SETTINGS[i].ch[v]; }
void lume_setting_set(const char* key, int v) {
    int i = setIdx(key); if (i < 0 || v < 0 || v >= SETTINGS[i].n || SETTINGS[i].value == v) return;
    SETTINGS[i].value = v; settingsDirty = true; dirty = true;
    if (i == setIdx("emu_empty")) rebuildCons();
    if (i == setIdx("grid")) applyGrid();
}
int lume_settings_dirty(void) { int d = settingsDirty ? 1 : 0; settingsDirty = false; return d; }
int lume_settings_dump(char* out, int cap) { // "chave=valor\n"
    SB t; int n = 0;
    for (int i = 0; i < NSET; i++) {
        t.clear(); t.s(SETTINGS[i].key).s("=").i(SETTINGS[i].value).s("\n");
        if (n + t.n >= cap) break; mcpy(out + n, t.b, t.n); n += t.n;
    }
    if (n < cap) out[n] = 0;
    return n;
}
void lume_settings_load(const char* text, int len) {
    const char* p = text; const char* e = text + len;
    while (p < e) {
        const char* ls = p; while (p < e && *p != '\n') p++;
        const char* eq = ls; while (eq < p && *eq != '=') eq++;
        if (eq < p) {
            char k[40]; int kn = 0; for (const char* q = ls; q < eq && kn < 39; q++) k[kn++] = *q; k[kn] = 0;
            int v = 0; for (const char* q = eq + 1; q < p && *q >= '0' && *q <= '9'; q++) v = v * 10 + (*q - '0');
            int i = setIdx(k); if (i >= 0 && v < SETTINGS[i].n) SETTINGS[i].value = v;
        }
        if (p < e) p++;
    }
    rebuildCons(); applyGrid(); dirty = true;
}

void lume_draw_loading(const char* title, const char* sub) {
    clipReset(); mcpy(FB, BG, (size_t)SW * SH * 4);
    int cx = SW / 2;
    if (logo.px) drawImg(logo, cx - 26, 380, 12);
    drawTextC(LF_B17, cx, 456, "CARREGANDO", C_CYAN, 3);
    drawTextC(LF_B46, cx, 490, ellipsize(LF_B46, title ? title : "", -1, SW - 420), C_TEXT);
    if (sub && *sub) drawTextC(LF_R20, cx, 566, sub, C_SOFT);
}

void lume_draw_game_menu(const char* title, const char* const* items, int n, int selIdx, const char* foot) {
    clipReset();
    fillRect(0, 0, SW, SH, rgba(3, 4, 14, 175));
    int mw = 900, rowH = 64, mh = 150 + n * (rowH + 10) + (foot && *foot ? 40 : 0), mx = (SW - mw) / 2, my = (SH - mh) / 2;
    glowRound(mx, my, mw, mh, 24, 50, rgba(132, 92, 255, 60));
    fillRoundV(mx, my, mw, mh, 24, rgba(26, 24, 66, 250), rgba(13, 13, 36, 250));
    strokeRound(mx, my, mw, mh, 24, 2, rgba(132, 92, 255, 190), rgba(38, 228, 245, 190), true);
    drawText(LF_B13, mx + 36, my + 30, "JOGO PAUSADO", C_CYAN, -1, 2);
    drawTextFit(LF_B26, mx + 36, my + 54, title ? title : "", C_TEXT, mw - 72);
    int y = my + 112;
    for (int i = 0; i < n; i++) {
        bool foc = i == selIdx;
        if (foc) { glowRound(mx + 30, y, mw - 60, rowH, 32, 18, rgba(38, 228, 245, 90)); fillRoundH(mx + 30, y, mw - 60, rowH, 32, C_CYAN, rgba(110, 170, 255)); }
        else { fillRound(mx + 30, y, mw - 60, rowH, 32, rgba(255, 255, 255, 12)); strokeRound(mx + 30, y, mw - 60, rowH, 32, 1.4f, rgba(255, 255, 255, 50)); }
        drawTextC(LF_B20, mx + mw / 2, textYCenter(LF_B20, y, rowH), ellipsize(LF_B20, items[i], -1, mw - 110), foc ? C_INK : C_TEXT);
        y += rowH + 10;
    }
    if (foot && *foot) drawTextC(LF_R15, mx + mw / 2, y + 8, foot, C_MUTED);
}

// Contador no canto de cima à esquerda (FPS e temperatura). Ocupa no máximo 760x130 a partir de (24, 20).
void lume_draw_hud(const char* line1, const char* line2) {
    if (!line1 || !*line1) return;
    clipReset();
    int w1 = textW(LF_B17, line1), w2 = (line2 && *line2) ? textW(LF_R15, line2) : 0;
    int w = (w1 > w2 ? w1 : w2) + 44; if (w > 740) w = 740;
    int h = w2 ? 84 : 52, x = 36, y = 32;
    fillRound(x, y, w, h, 16, rgba(8, 10, 28, 200)); strokeRound(x, y, w, h, 16, 1.5f, rgba(38, 228, 245, 150));
    drawText(LF_B17, x + 22, y + (w2 ? 12 : textYCenter(LF_B17, y, h) - y), line1, C_TEXT);
    if (w2) drawText(LF_R15, x + 22, y + 48, line2, C_MUTED);
}

void lume_draw_osd(const char* text) {
    if (!text || !*text) return;
    clipReset();
    int w = textW(LF_B17, text) + 72, h = 50, x = SW - w - 48, y = 40;
    fillRound(x, y, w, h, 25, rgba(14, 16, 44, 230)); strokeRound(x, y, w, h, 25, 2, C_CYAN);
    iconCheck(x + 28, y + h / 2, 14, C_CYAN);
    drawText(LF_B17, x + 48, textYCenter(LF_B17, y, h), text, C_TEXT);
}

// Tela "conectar à conta Lume": QR code + endereço + código (o PS4 não precisa digitar senha).
static void drawPair() {
    fillRect(0, 0, SW, SH, rgba(3, 4, 14, 214));
    int mw = 1320, mh = 680, mx = (SW - mw) / 2, my = 190;
    glowRound(mx, my, mw, mh, 26, 60, rgba(38, 228, 245, 50));
    fillRoundV(mx, my, mw, mh, 26, rgba(26, 24, 66, 252), rgba(13, 13, 36, 252));
    strokeRound(mx, my, mw, mh, 26, 2, rgba(132, 92, 255, 190), rgba(38, 228, 245, 190), true);
    drawText(LF_B13, mx + 56, my + 52, "CONTA LUME  \xE2\x80\xA2  ENTRAR OU CRIAR CONTA", C_CYAN, -1, 2);
    drawText(LF_B30, mx + 56, my + 78, "Entre na sua conta Lume pelo celular", C_TEXT);
    int qx = mx + 56, qy = my + 150, qs = 440;
    fillRound(qx, qy, qs, qs, 18, rgba(255, 255, 255));
    if (pairQrN > 0) {
        int ms = qs / (pairQrN + 6), off = (qs - ms * pairQrN) / 2;
        for (int y = 0; y < pairQrN; y++) for (int x = 0; x < pairQrN; x++) if (pairQr[y * pairQrN + x]) fillRect(qx + off + x * ms, qy + off + y * ms, ms, ms, rgba(10, 10, 24));
    } else drawTextC(LF_B20, qx + qs / 2, qy + qs / 2 - 12, "Gerando o código\xE2\x80\xA6", rgba(40, 40, 70));
    int tx = qx + qs + 56, tw = mx + mw - 56 - tx, y = qy + 4;
    drawText(LF_B20, tx, y, "1.  Aponte a câmera do celular para o QR code", C_TEXT); y += 36;
    drawText(LF_R17, tx + 34, y, "ou abra no navegador do celular ou do PC:", C_SOFT); y += 30;
    drawTextFit(LF_B17, tx + 34, y, pairUrl[0] ? pairUrl : "\xE2\x80\xA6", C_CYAN, tw - 34); y += 50;
    drawText(LF_B20, tx, y, "2.  Entre com e-mail e senha", C_TEXT); y += 32;
    drawText(LF_R17, tx + 34, y, "Não tem conta? Toque em \"Criar conta agora\" (é grátis).", C_SOFT); y += 44;
    drawText(LF_B20, tx, y, "3.  Confirme este código:", C_TEXT); y += 44;
    { char shown[24]; int k = 0; for (int i = 0; pairCode[i] && k < 20; i++) { if (i == 3) shown[k++] = ' '; shown[k++] = pairCode[i]; } shown[k] = 0;
      int bw = imax(320, textW(LF_B46, k ? shown : "\xE2\x80\xA6") + 80);
      fillRound(tx + 34, y, bw, 86, 20, rgba(255, 255, 255, 16)); strokeRound(tx + 34, y, bw, 86, 20, 2, withA(C_CYAN, 140));
      drawTextC(LF_B46, tx + 34 + bw / 2, textYCenter(LF_B46, y, 86), k ? shown : "\xE2\x80\xA6", C_TEXT); }
    y += 120;
    wrapText(LF_R17, tx, y, pairStatus, C_MUTED, tw, 26, 3, true);
    int hx = mx + mw - 220; hint(hx, my + mh - 54, 1, "Cancelar");
}

// Conta obrigatória: aparece ao abrir sem conta e ao pedir um download sem estar conectado.
static void drawAccount() {
    fillRect(0, 0, SW, SH, rgba(3, 4, 14, 214));
    int mw = 1120, mh = 560, mx = (SW - mw) / 2, my = (SH - mh) / 2 - 10;
    glowRound(mx, my, mw, mh, 26, 60, rgba(38, 228, 245, 50));
    fillRoundV(mx, my, mw, mh, 26, rgba(26, 24, 66, 252), rgba(13, 13, 36, 252));
    strokeRound(mx, my, mw, mh, 26, 2, rgba(132, 92, 255, 190), rgba(38, 228, 245, 190), true);
    int x = mx + 64, w = mw - 128, y = my + 56;
    drawText(LF_B13, x, y, "CONTA LUME  \xE2\x80\xA2  GR\xC3\x81TIS", C_CYAN, -1, 2); y += 30;
    drawText(LF_B46, x, y, "Conecte sua conta para baixar", C_TEXT); y += 70;
    y += wrapText(LF_R20, x, y, "Fa\xC3\xA7""a login ou crie sua conta Lume. \xC3\x89 r\xC3\xA1pido: voc\xC3\xAA usa o celular, sem digitar senha no PS4. Depois, se precisar, configure o Internet Archive pelo mesmo link.", C_SOFT, w, 31, 3, true) * 31 + 26;
    const char* pts[3] = {"Downloads e sessão autorizada do Archive",
                          "Saves e estados dos seus jogos guardados na nuvem",
                          "Trocou de PS4 ou formatou? Nada se perde"};
    for (int i = 0; i < 3; i++) {
        fillRound(x, y + 2, 34, 34, 17, withA(C_CYAN, 40)); iconCheck(x + 17, y + 19, 16, C_CYAN);
        drawText(LF_B20, x + 52, textYCenter(LF_B20, y + 2, 34), pts[i], C_TEXT); y += 50;
    }
    const char* l1 = "Entrar ou criar conta";
    int by = my + mh - 56 - 62, b1w = textW(LF_B20, l1) + 90;
    if (acctBtn == 0) glowRound(x, by, b1w, 62, 31, 22, rgba(38, 228, 245, 110));
    fillRoundH(x, by, b1w, 62, 31, acctBtn == 0 ? C_CYAN : rgba(60, 70, 120), acctBtn == 0 ? rgba(110, 170, 255) : rgba(50, 54, 100));
    iconCross(x + 34, by + 31, 13, acctBtn == 0 ? C_INK : C_SOFT);
    drawText(LF_B20, x + 60, textYCenter(LF_B20, by, 62), l1, acctBtn == 0 ? C_INK : C_TEXT);
    #ifdef LUME_LINUX
    { int hx = x + b1w + 40; hint(hx, by + 31, 3, "Sem internet? Conectar no Wi-Fi"); }
#endif
    drawTextFit(LF_R15, x, by + 82, "Depois, \xC3\xA9 s\xC3\xB3 ir em Configura\xC3\xA7\xC3\xB5""es > Conta Lume. O Lume nunca pede sua senha na tela do PS4.", C_MUTED, w);
}

// Janela no meio da tela e os dois botões dela (atualização, acesso remoto)
static void drawJanela(int mw, int mh, int* mx, int* my) {
    fillRect(0, 0, SW, SH, rgba(3, 4, 14, 214));
    *mx = (SW - mw) / 2; *my = (SH - mh) / 2 - 10;
    glowRound(*mx, *my, mw, mh, 26, 60, rgba(38, 228, 245, 50));
    fillRoundV(*mx, *my, mw, mh, 26, rgba(26, 24, 66, 252), rgba(13, 13, 36, 252));
    strokeRound(*mx, *my, mw, mh, 26, 2, rgba(132, 92, 255, 190), rgba(38, 228, 245, 190), true);
}
static void drawDoisBotoes(int x, int by, const char* l1, const char* l2, int foco) {
    int b1w = textW(LF_B20, l1) + 90, b2w = textW(LF_B20, l2) + 90, b2x = x + b1w + 18;
    if (foco == 0) glowRound(x, by, b1w, 62, 31, 22, rgba(38, 228, 245, 110));
    fillRoundH(x, by, b1w, 62, 31, foco == 0 ? C_CYAN : rgba(60, 70, 120), foco == 0 ? rgba(110, 170, 255) : rgba(50, 54, 100));
    iconCross(x + 34, by + 31, 13, foco == 0 ? C_INK : C_SOFT);
    drawText(LF_B20, x + 60, textYCenter(LF_B20, by, 62), l1, foco == 0 ? C_INK : C_TEXT);
    fillRound(b2x, by, b2w, 62, 31, foco == 1 ? rgba(255, 255, 255, 40) : rgba(255, 255, 255, 12));
    strokeRound(b2x, by, b2w, 62, 31, foco == 1 ? 2.5f : 1.5f, foco == 1 ? C_CYAN : rgba(255, 255, 255, 70));
    iconCircle(b2x + 32, by + 31, 12, rgba(255, 96, 128));
    drawText(LF_B20, b2x + 56, textYCenter(LF_B20, by, 62), l2, C_TEXT);
}
#ifdef LUME_LINUX
static void drawRemote() {
    int mw = 1120, mh = 560, mx, my; drawJanela(mw, mh, &mx, &my);
    int x = mx + 64, w = mw - 128, y = my + 56, by = my + mh - 56 - 62;
    drawText(LF_B13, x, y, "ACESSO REMOTO", C_CYAN, -1, 2); y += 30;
    drawTextFit(LF_B46, x, y, "Autorizar este computador?", C_TEXT, w); y += 70;
    SB t; t.clear(); t.s(remNome); t.s(" quer ver e controlar este Bartop. Só autorize se for você e se o código for igual ao da tela do computador:");
    y += wrapText(LF_R20, x, y, t.b, C_SOFT, w, 31, 3, true) * 31 + 24;
    t.clear(); for (int i = 0; remCod[i]; i++) { char c[2] = {remCod[i], 0}; if (i == 3) t.s("  "); t.s(c); }
    drawText(LF_B46, x, y, t.b, C_CYAN, -1, 8);
    drawDoisBotoes(x, by, "Autorizar", "Recusar", remBtn);
    drawTextFit(LF_R15, x, by + 82, "Depois de autorizado, ele conecta sozinho. Para esquecer: Configurações > Acesso remoto.", C_MUTED, w);
}
#endif
// Atualização online: a versão nova já foi baixada e conferida; a pessoa confirma a instalação.
static void drawUpdate() {
    const char *l1 = "Instalar agora", *l2 = "Depois", *fim = " pronta para instalar", *pe = LUME_LINUX_OU("Seus jogos, saves e configurações ficam. Depois de instalar, o Lume pede para reiniciar.",
        "PKG completo baixado. Feche o Lume, exclua a instalação atual e instale o arquivo em /user/data/pkg pelo Package Installer do GoldHEN.");
#ifdef LUME_LINUX
    if (updReinicia) { l1 = "Reiniciar agora"; fim = " instalada"; pe = "Se escolher Depois, ela entra na próxima vez que o Bartop ligar."; }
#endif
    int mw = 1120, mh = 560, mx, my; drawJanela(mw, mh, &mx, &my);
    int x = mx + 64, w = mw - 128, y = my + 56;
    drawText(LF_B13, x, y, LUME_LINUX_OU("ATUALIZAÇÃO DO BARTOP", "ATUALIZA\xC3\x87\xC3\x83O DO LUME GAMES"), C_CYAN, -1, 2); y += 30;
    SB t; t.clear(); t.s("Vers\xC3\xA3o "); t.s(updVer); t.s(fim);
    drawTextFit(LF_B46, x, y, t.b, C_TEXT, w); y += 70;
    t.clear(); t.s("Voc\xC3\xAA est\xC3\xA1 na "); t.s(LUME_LINUX_OU(bartopVer, LUME_VERSION_STR)); t.s(". A nova j\xC3\xA1 foi baixada e conferida (assinatura do Lume e SHA-256).");
#ifdef LUME_LINUX
    if (updReinicia) { t.clear(); t.s("Reinicie o Bartop para usar a versão nova. Ele liga duas vezes seguidas e abre o Lume sozinho."); }
#endif
    y += wrapText(LF_R20, x, y, t.b, C_SOFT, w, 31, 2, true) * 31 + 18;
    if (updNotes[0]) {
        drawText(LF_B13, x, y, "O QUE MUDOU", C_MUTED, -1, 2); y += 26;
        y += wrapText(LF_R17, x, y, updNotes, C_TEXT, w, 27, 4, true) * 27 + 10;
    }
    int by = my + mh - 56 - 62; drawDoisBotoes(x, by, l1, l2, updBtn);
    drawTextFit(LF_R15, x, by + 82, pe, C_MUTED, w);
}

// ---- Comunidade: dados vindos do app (lume_comunidade.cpp)
void lume_comm_ui_begin(int estado, const char* aviso) { commEst = estado; scpy(commAviso, sizeof commAviso, aviso); nCommSalas = 0; nCommMsgs = 0; nCommRegras = 0; }
void lume_comm_ui_rule(const char* t) { if (nCommRegras < COMM_REGRAS) scpy(commRegras[nCommRegras++], 300, t); }
void lume_comm_ui_room(const char* nome, const char* tema, int aqui, int total) {
    if (nCommSalas >= COMM_SALAS) return; CommSala& s = commSalas[nCommSalas++];
    scpy(s.nome, sizeof s.nome, nome); scpy(s.tema, sizeof s.tema, tema); s.aqui = aqui; s.total = total;
}
void lume_comm_ui_msg(const char* nick, const char* texto, const char* quando, int minha) {
    if (nCommMsgs >= COMM_MSGS) return; CommMsg& m = commMsgs[nCommMsgs++];
    scpy(m.nick, sizeof m.nick, nick); scpy(m.texto, sizeof m.texto, texto); scpy(m.quando, sizeof m.quando, quando); m.minha = minha;
}
void lume_comm_ui_end(void) { if (commAberta >= nCommSalas) commAberta = -1; if (tab == TAB_COMM) dirty = true; }
int lume_comm_ui_visible(void) { return tab == TAB_COMM; }
int lume_comm_ui_room_open(void) { return commAberta; }
const char* lume_comm_ui_text(void) { return commEnviar; }

#ifdef LUME_LINUX
int lume_screen_width(void) { return SW; }
// Wi-Fi: dados vindos de lume_wifi.cpp
void lume_wifi_ui_linha(const char* t) { if (!sameTxt(wifiLinha, t)) { copyTxt(wifiLinha, sizeof wifiLinha, t); if (tab == TAB_SETTINGS) dirty = true; } }
void lume_wifi_ui_comeco(void) { nWifi = 0; }
void lume_wifi_ui_rede(const char* id, const char* nome, int forca, int senha, int salva, int ligada) {
    if (nWifi >= WIFI_MAX) return; WifiRede& r = wifiRedes[nWifi++];
    copyTxt(r.id, sizeof r.id, id); copyTxt(r.nome, sizeof r.nome, nome); r.forca = forca; r.senha = senha; r.salva = salva; r.ligada = ligada;
}
void lume_wifi_ui_pronto(const char* aviso) { wifiOcupado = false; copyTxt(wifiAviso, sizeof wifiAviso, aviso); if (wifiOn) dirty = true; }
const char* lume_wifi_ui_id(void) { return wifiId; }
const char* lume_wifi_ui_nome(void) { return wifiNome; }
const char* lume_wifi_ui_senha(void) { return wifiSenha; }
int lume_wifi_ui_aberta(void) { return wifiOn; }
// Controles sem fio: dados vindos de lume_controles.cpp. Só redesenha se a lista mudou (ela chega a cada 3 s com a janela aberta).
static Controle ctlNovos[CTL_MAX]; static int nCtlNovos = 0;
void lume_controles_ui_comeco(void) { nCtlNovos = 0; }
void lume_controles_ui_um(const char* id, const char* nome, int ligado, int bateria) {
    if (nCtlNovos >= CTL_MAX) return; Controle& c = ctlNovos[nCtlNovos++];
    copyTxt(c.id, sizeof c.id, id); copyTxt(c.nome, sizeof c.nome, nome); c.ligado = ligado; c.bateria = bateria;
}
void lume_controles_ui_fim(int temPlaca) {
    bool mudou = nCtl != nCtlNovos; int lig = 0;
    for (int i = 0; i < nCtlNovos; i++) {
        const Controle &a = ctls[i], &b = ctlNovos[i]; lig += b.ligado != 0;
        if (!mudou && (!sameTxt(a.id, b.id) || !sameTxt(a.nome, b.nome) || a.ligado != b.ligado || a.bateria != b.bateria)) mudou = true;
    }
    if (mudou) { for (int i = 0; i < nCtlNovos; i++) ctls[i] = ctlNovos[i]; nCtl = nCtlNovos; }
    SB t; t.clear(); if (!temPlaca) t.s("Sem Bluetooth"); else if (lig) t.i(lig).s(lig > 1 ? " conectados" : " conectado"); else t.s("Parear");
    if (!sameTxt(ctlLinha, t.b)) { copyTxt(ctlLinha, sizeof ctlLinha, t.b); mudou = true; }
    if (mudou && (ctlOn || tab == TAB_SETTINGS)) dirty = true;
}
void lume_controles_ui_pronto(const char* aviso) { ctlOcupado = false; copyTxt(ctlAviso, sizeof ctlAviso, aviso); if (ctlOn) dirty = true; }
const char* lume_controles_ui_id(void) { return ctlId; }
int lume_controles_ui_aberta(void) { return ctlOn; }
#endif
uint32_t* lume_render(void) {
    clipReset();
    sideInBg = BG_SIDE && railTab(tab) && syncMode != 1 && syncMode != 3;
    mcpy(FB, sideInBg ? BG_SIDE : BG, (size_t)SW * SH * 4);
    if (syncMode == 1 || syncMode == 3) { drawSync(); if (toastMs > 0) drawToast(); dirty = false; bgDirty = false; bgLastMs = nowMs; return FB; }
    drawTopBar();
    if (isGridTab(tab)) drawGames(); else if (tab == TAB_HOME) drawHome(); else if (tab == TAB_DOWNLOADS) drawDownloads(); else if (tab == TAB_COMM) drawCommunity(); else drawSettings();
    if (kbOn && (railTab(tab) || tab == TAB_COMM)) drawKeyboard();
    drawFooter();
    if (modal && nVis) drawModal();
    if (actMenu) drawActionMenu();
    if (updOn && !acctOn && !pairOn) drawUpdate();
    if (avOn) drawAvatarPicker();
    if (acctOn && !pairOn) drawAccount();
    if (pairOn) drawPair();
#ifdef LUME_LINUX
    if (wifiOn) { drawWifi(); drawFooter(); }
    if (ctlOn) { drawControles(); drawFooter(); }
    if (enOn) { drawEnergia(); drawFooter(); }
    if (remOn) drawRemote();
#endif
    if (toastMs > 0) drawToast();
    dirty = false; bgDirty = false; bgLastMs = nowMs;
    return FB;
}

} // extern "C"
