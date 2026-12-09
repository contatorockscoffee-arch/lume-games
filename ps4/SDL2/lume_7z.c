// 2.5.0: extração de .7z (ver lume_7z.h). Formato 7z, LZMA/LZMA2 e BCJ x86 escritos a partir da
// especificação pública do formato (7zFormat.txt e lzma-specification.txt do LZMA SDK, domínio público).
#include "lume_7z.h"
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#ifdef _WIN32   // só para o teste no Windows (ps4/tests/test_7z.c)
#include <direct.h>
#include <wchar.h>
// No PS4 os nomes são UTF-8 direto; no Windows o fopen comum lê como ANSI, então converte para UTF-16.
__declspec(dllimport) int __stdcall MultiByteToWideChar(unsigned, unsigned long, const char*, int, wchar_t*, int);
static const wchar_t* w7(const char* s, wchar_t* b) { if (!MultiByteToWideChar(65001, 0, s, -1, b, 1024)) b[0] = 0; return b; }
static FILE* fopen7(const char* p, const char* m) { wchar_t a[1024], b[8]; w7(m, b); return _wfopen(w7(p, a), b); }
static int remove7(const char* p) { wchar_t a[1024]; return _wremove(w7(p, a)); }
static int rename7(const char* p, const char* q) { wchar_t a[1024], b[1024]; return _wrename(w7(p, a), w7(q, b)); }
static int mkdir7(const char* p) { wchar_t a[1024]; return _wmkdir(w7(p, a)); }
#define fopen fopen7
#define remove remove7
#define rename rename7
#define mkdir(p, m) mkdir7(p)
#define strcasecmp _stricmp
#define strdup _strdup
#define fseeko _fseeki64
#define off_t long long
#else
#include <strings.h>
#endif

// Vale a primeira mensagem: a mais específica (ex.: "saiu diferente do original") não é trocada pela genérica.
#define SZ_ERR(...) do { if (why && whyLen && !why[0]) snprintf(why, whyLen, __VA_ARGS__); } while (0)

// ------------------------------------------------------------------ CRC32
static uint32_t crcTab[256];
static void crcInit(void) {
    if (crcTab[1]) return;
    for (uint32_t i = 0; i < 256; i++) { uint32_t c = i; for (int k = 0; k < 8; k++) c = (c & 1) ? 0xEDB88320u ^ (c >> 1) : c >> 1; crcTab[i] = c; }
}
static uint32_t crcUpd(uint32_t crc, const uint8_t* p, size_t n) { crc = ~crc; while (n--) crc = crcTab[(crc ^ *p++) & 0xFF] ^ (crc >> 8); return ~crc; }

// ------------------------------------------------------------------ entrada (arquivo em blocos ou memória)
typedef struct {
    FILE* f; uint8_t* buf; size_t cap, n, pos;
    uint64_t left;       // bytes do stream ainda não lidos para o buffer
    uint64_t consumed;   // bytes entregues
    int eof;             // tentou ler além do fim
} In7;
static void inOpenMem(In7* r, const uint8_t* p, size_t n) { memset(r, 0, sizeof *r); r->buf = (uint8_t*)p; r->n = n; }
static int inOpenFile(In7* r, FILE* f, uint64_t off, uint64_t len, uint8_t* buf, size_t cap) {
    memset(r, 0, sizeof *r); r->f = f; r->buf = buf; r->cap = cap; r->left = len;
    return fseeko(f, (off_t)off, SEEK_SET) == 0 ? 0 : -1;
}
static int inRefill(In7* r) {
    if (!r->f || !r->left) { r->eof = 1; return 0; }
    size_t want = r->left < r->cap ? (size_t)r->left : r->cap;
    size_t got = fread(r->buf, 1, want, r->f);
    if (!got) { r->eof = 1; return 0; }
    r->left -= got; r->n = got; r->pos = 0; return 1;
}
static inline uint8_t inByte(In7* r) {
    if (r->pos == r->n && !inRefill(r)) return 0;
    r->consumed++; return r->buf[r->pos++];
}

// ------------------------------------------------------------------ saída em estágios (filtro -> arquivos)
typedef int (*SinkFn)(void* ctx, const uint8_t* p, size_t n);   // 0 = ok
typedef struct { uint8_t* buf; size_t size, pos, flushed; int full; uint64_t total; SinkFn sink; void* sctx; int err; } Win;
static void winFlush(Win* w) {
    if (w->pos > w->flushed && !w->err && w->sink(w->sctx, w->buf + w->flushed, w->pos - w->flushed) != 0) w->err = 1;
    w->flushed = w->pos;
}
static inline void winPut(Win* w, uint8_t b) {
    w->buf[w->pos++] = b; w->total++;
    if (w->pos == w->size) { winFlush(w); w->pos = 0; w->flushed = 0; w->full = 1; }
}
static inline uint8_t winGet(const Win* w, uint32_t dist) {   // dist >= 1
    return w->buf[dist <= w->pos ? w->pos - dist : w->size - dist + w->pos];
}
static inline int winHas(const Win* w, uint32_t dist) { return w->full ? dist <= w->size : dist <= w->pos; }

// ------------------------------------------------------------------ LZMA (lzma-specification.txt)
#define PROB_INIT 1024
typedef struct { uint32_t range, code; In7* in; } Rc;
static int rcInit(Rc* rc, In7* in) {
    rc->in = in; rc->range = 0xFFFFFFFFu; rc->code = 0;
    if (inByte(in) != 0) return -1;
    for (int i = 0; i < 4; i++) rc->code = (rc->code << 8) | inByte(in);
    return rc->code == rc->range ? -1 : 0;
}
static inline void rcNorm(Rc* rc) { if (rc->range < (1u << 24)) { rc->range <<= 8; rc->code = (rc->code << 8) | inByte(rc->in); } }
static inline unsigned rcBit(Rc* rc, uint16_t* p) {
    unsigned v = *p; uint32_t bound = (rc->range >> 11) * v; unsigned s;
    if (rc->code < bound) { v += ((1u << 11) - v) >> 5; rc->range = bound; s = 0; }
    else { v -= v >> 5; rc->code -= bound; rc->range -= bound; s = 1; }
    *p = (uint16_t)v; rcNorm(rc); return s;
}
static uint32_t rcDirect(Rc* rc, int n) {
    uint32_t res = 0;
    do { rc->range >>= 1; rc->code -= rc->range; uint32_t t = 0u - (rc->code >> 31); rc->code += rc->range & t; rcNorm(rc); res = (res << 1) + (t + 1); } while (--n);
    return res;
}
static unsigned btDec(Rc* rc, uint16_t* p, int bits) { unsigned m = 1; for (int i = 0; i < bits; i++) m = (m << 1) + rcBit(rc, &p[m]); return m - (1u << bits); }
static unsigned btRev(Rc* rc, uint16_t* p, int bits) { unsigned m = 1, s = 0; for (int i = 0; i < bits; i++) { unsigned b = rcBit(rc, &p[m]); m = (m << 1) + b; s |= b << i; } return s; }

typedef struct { uint16_t choice, choice2, low[16][8], mid[16][8], high[256]; } LenDec;
static unsigned lenDec(Rc* rc, LenDec* d, unsigned posState) {
    if (!rcBit(rc, &d->choice)) return btDec(rc, d->low[posState], 3);
    if (!rcBit(rc, &d->choice2)) return 8 + btDec(rc, d->mid[posState], 3);
    return 16 + btDec(rc, d->high, 8);
}
typedef struct {
    unsigned lc, lp, pb; uint32_t dictSize;
    uint16_t* lit; size_t litN;
    uint16_t isMatch[12 << 4], isRep[12], isRepG0[12], isRepG1[12], isRepG2[12], isRep0Long[12 << 4];
    uint16_t posSlot[4][64], posDec[115], align[16];
    LenDec len, repLen;
    unsigned state; uint32_t rep0, rep1, rep2, rep3;
} Lzma;
static void fillProbs(uint16_t* p, size_t n) { for (size_t i = 0; i < n; i++) p[i] = PROB_INIT; }
static void lzmaReset(Lzma* s) {
    fillProbs(s->lit, s->litN);
    fillProbs(s->isMatch, 12 << 4); fillProbs(s->isRep, 12); fillProbs(s->isRepG0, 12); fillProbs(s->isRepG1, 12); fillProbs(s->isRepG2, 12);
    fillProbs(s->isRep0Long, 12 << 4); fillProbs(&s->posSlot[0][0], 4 * 64); fillProbs(s->posDec, 115); fillProbs(s->align, 16);
    fillProbs((uint16_t*)&s->len, sizeof(LenDec) / 2); fillProbs((uint16_t*)&s->repLen, sizeof(LenDec) / 2);
    s->state = 0; s->rep0 = s->rep1 = s->rep2 = s->rep3 = 0;
}
// lc/lp/pb a partir do byte de propriedades. 0 = ok.
static int lzmaProps(Lzma* s, unsigned d) {
    if (d >= 9 * 5 * 5) return -1;
    unsigned lc = d % 9, lp = (d / 9) % 5, pb = d / 45;
    size_t need = (size_t)0x300 << (lc + lp);
    if (need > s->litN) { free(s->lit); s->lit = (uint16_t*)malloc(need * 2); if (!s->lit) { s->litN = 0; return -2; } }
    s->litN = need; s->lc = lc; s->lp = lp; s->pb = pb; return 0;
}
// Decodifica até produzir 'limit' bytes (ou achar o marcador de fim, se allowEnd). 0 = ok, 1 = marcador, -1 = erro.
static int lzmaRun(Lzma* s, Rc* rc, Win* w, uint64_t limit, int allowEnd, volatile int* cancel) {
    uint64_t made = 0;
    const unsigned pbMask = (1u << s->pb) - 1, lpMask = (1u << s->lp) - 1;
    unsigned state = s->state; uint32_t rep0 = s->rep0, rep1 = s->rep1, rep2 = s->rep2, rep3 = s->rep3;
    int r = 0;
    while (made < limit) {
        if ((made & 0xFFFFF) == 0 && (w->err || (cancel && *cancel) || rc->in->eof)) { r = -1; break; }
        unsigned posState = (unsigned)(w->total & pbMask);
        if (!rcBit(rc, &s->isMatch[(state << 4) + posState])) {
            unsigned prev = (w->full || w->pos) ? winGet(w, 1) : 0;
            unsigned litState = ((unsigned)(w->total & lpMask) << s->lc) + (prev >> (8 - s->lc));
            uint16_t* p = &s->lit[(size_t)0x300 * litState];
            unsigned sym = 1;
            if (state >= 7) {
                unsigned mb = winHas(w, rep0 + 1) ? winGet(w, rep0 + 1) : 0;
                do {
                    unsigned mbit = (mb >> 7) & 1; mb <<= 1;
                    unsigned b = rcBit(rc, &p[((1 + mbit) << 8) + sym]);
                    sym = (sym << 1) | b;
                    if (mbit != b) break;
                } while (sym < 0x100);
            }
            while (sym < 0x100) sym = (sym << 1) | rcBit(rc, &p[sym]);
            winPut(w, (uint8_t)sym); made++;
            state = state < 4 ? 0 : (state < 10 ? state - 3 : state - 6);
            continue;
        }
        unsigned len;
        if (rcBit(rc, &s->isRep[state])) {
            if (!w->full && !w->pos) { r = -1; break; }
            if (!rcBit(rc, &s->isRepG0[state])) {
                if (!rcBit(rc, &s->isRep0Long[(state << 4) + posState])) {
                    state = state < 7 ? 9 : 11;
                    winPut(w, winGet(w, rep0 + 1)); made++;
                    continue;
                }
            } else {
                uint32_t dist;
                if (!rcBit(rc, &s->isRepG1[state])) dist = rep1;
                else { if (!rcBit(rc, &s->isRepG2[state])) dist = rep2; else { dist = rep3; rep3 = rep2; } rep2 = rep1; }
                rep1 = rep0; rep0 = dist;
            }
            len = lenDec(rc, &s->repLen, posState);
            state = state < 7 ? 8 : 11;
        } else {
            rep3 = rep2; rep2 = rep1; rep1 = rep0;
            len = lenDec(rc, &s->len, posState);
            state = state < 7 ? 7 : 10;
            unsigned ls = len < 3 ? len : 3;
            unsigned slot = btDec(rc, s->posSlot[ls], 6);
            uint32_t dist;
            if (slot < 4) dist = slot;
            else {
                int nd = (int)(slot >> 1) - 1;
                dist = (2 | (slot & 1)) << nd;
                if (slot < 14) dist += btRev(rc, s->posDec + dist - slot, nd);
                else { dist += rcDirect(rc, nd - 4) << 4; dist += btRev(rc, s->align, 4); }
            }
            rep0 = dist;
            if (rep0 == 0xFFFFFFFFu) { r = allowEnd ? 1 : -1; break; }   // marcador de fim
            if (rep0 >= s->dictSize || !winHas(w, rep0 + 1)) { r = -1; break; }
        }
        len += 2;
        if (len > limit - made) { r = -1; break; }   // passou do tamanho: arquivo corrompido
        for (unsigned i = 0; i < len; i++) winPut(w, winGet(w, rep0 + 1));
        made += len;
    }
    s->state = state; s->rep0 = rep0; s->rep1 = rep1; s->rep2 = rep2; s->rep3 = rep3;
    if (r == 0 && (w->err || rc->in->eof)) r = -1;
    return r;
}

// ------------------------------------------------------------------ filtro BCJ x86 (decodificação)
typedef struct { SinkFn next; void* nctx; uint8_t buf[1 << 16]; size_t n; uint32_t ip, state; } Bcj;
static size_t x86Dec(uint8_t* data, size_t size, uint32_t ip, uint32_t* state) {
    static const uint8_t allowed[8] = {1, 1, 1, 0, 1, 0, 0, 0}, bitNum[8] = {0, 1, 2, 2, 3, 3, 3, 3};
    size_t pos = 0, prevPos = (size_t)0 - 1; uint32_t prevMask = *state & 7;
    if (size < 5) return 0;
    ip += 5;
    for (;;) {
        uint8_t* p = data + pos; uint8_t* lim = data + size - 4;
        for (; p < lim; p++) if ((*p & 0xFE) == 0xE8) break;
        pos = (size_t)(p - data);
        if (p >= lim) break;
        prevPos = pos - prevPos;
        if (prevPos > 3) prevMask = 0;
        else {
            prevMask = (prevMask << ((int)prevPos - 1)) & 7;
            if (prevMask) {
                uint8_t b = p[4 - bitNum[prevMask]];
                if (!allowed[prevMask] || b == 0 || b == 0xFF) { prevPos = pos; prevMask = ((prevMask << 1) & 7) | 1; pos++; continue; }
            }
        }
        prevPos = pos;
        if (p[4] == 0 || p[4] == 0xFF) {
            uint32_t src = ((uint32_t)p[4] << 24) | ((uint32_t)p[3] << 16) | ((uint32_t)p[2] << 8) | p[1], dest;
            for (;;) {
                dest = src - (ip + (uint32_t)pos);
                if (!prevMask) break;
                int idx = bitNum[prevMask] * 8;
                uint8_t b = (uint8_t)(dest >> (24 - idx));
                if (!(b == 0 || b == 0xFF)) break;
                src = dest ^ ((1u << (32 - idx)) - 1);
            }
            p[4] = (uint8_t)(~(((dest >> 24) & 1) - 1)); p[3] = (uint8_t)(dest >> 16); p[2] = (uint8_t)(dest >> 8); p[1] = (uint8_t)dest;
            pos += 5;
        } else { prevMask = ((prevMask << 1) & 7) | 1; pos++; }
    }
    prevPos = pos - prevPos;
    *state = prevPos > 3 ? 0 : ((prevMask << ((int)prevPos - 1)) & 7);
    return pos;
}
static int bcjWrite(void* c, const uint8_t* p, size_t n) {
    Bcj* b = (Bcj*)c;
    while (n) {
        size_t k = sizeof b->buf - b->n; if (k > n) k = n;
        memcpy(b->buf + b->n, p, k); b->n += k; p += k; n -= k;
        if (b->n < sizeof b->buf) break;
        size_t done = x86Dec(b->buf, b->n, b->ip, &b->state);
        if (done && b->next(b->nctx, b->buf, done)) return -1;
        b->ip += (uint32_t)done; memmove(b->buf, b->buf + done, b->n - done); b->n -= done;
    }
    return 0;
}
static int bcjFinish(Bcj* b) {   // o fim do stream: converte o que dá e o resto (até 4 bytes) vai como está
    size_t done = x86Dec(b->buf, b->n, b->ip, &b->state);
    (void)done;
    return b->n ? b->next(b->nctx, b->buf, b->n) : 0;
}

// ------------------------------------------------------------------ cabeçalho do 7z
typedef struct { const uint8_t* p; size_t n, pos; int err; } Br;
static uint8_t br8(Br* b) { if (b->pos >= b->n) { b->err = 1; return 0; } return b->p[b->pos++]; }
static uint64_t brNum(Br* b) {
    uint8_t first = br8(b), mask = 0x80; uint64_t v = 0;
    for (int i = 0; i < 8; i++) {
        if (!(first & mask)) { v += (uint64_t)(first & (mask - 1)) << (8 * i); return v; }
        v |= (uint64_t)br8(b) << (8 * i); mask >>= 1;
    }
    return v;
}
static uint32_t br32(Br* b) { uint32_t v = 0; for (int i = 0; i < 4; i++) v |= (uint32_t)br8(b) << (8 * i); return v; }
static void brSkip(Br* b, uint64_t n) { if (n > b->n - b->pos) { b->err = 1; b->pos = b->n; } else b->pos += (size_t)n; }
static void brBits(Br* b, uint8_t* out, size_t n) {   // vetor de bits (do bit mais alto)
    uint8_t m = 0, v = 0;
    for (size_t i = 0; i < n; i++) { if (!m) { v = br8(b); m = 0x80; } out[i] = (v & m) ? 1 : 0; m >>= 1; }
}
static void brDigests(Br* b, size_t n, uint8_t* def, uint32_t* crc) {
    uint8_t all = br8(b);
    if (all) memset(def, 1, n); else brBits(b, def, n);
    for (size_t i = 0; i < n; i++) if (def[i]) crc[i] = br32(b);
}

enum { K_END = 0, K_HEADER, K_ARCHPROPS, K_ADDSTREAMS, K_MAINSTREAMS, K_FILES, K_PACKINFO, K_UNPACKINFO, K_SUBSTREAMS,
       K_SIZE, K_CRC, K_FOLDER, K_CODERSUNPACK, K_NUMUNPACK, K_EMPTYSTREAM, K_EMPTYFILE, K_ANTI, K_NAME,
       K_ATTR = 0x15, K_ENCODEDHEADER = 0x17, K_DUMMY = 0x19 };

#define MAXC 4
typedef struct { uint8_t id[8]; int idSize; uint8_t props[8]; int propsSize; } Coder7;
typedef struct {
    int nCoders, nBind, nPacked; Coder7 c[MAXC]; int bindIn[MAXC], bindOut[MAXC], packedIn[MAXC];
    uint64_t unpack[MAXC]; uint8_t crcDef; uint32_t crc; int firstPack; uint64_t nSub;
} Folder7;
typedef struct {
    uint64_t packPos; size_t nPack; uint64_t* packSize; uint64_t* packOff;
    size_t nFolders; Folder7* f;
    size_t nStreams; uint64_t* subSize; uint8_t* subCrcDef; uint32_t* subCrc;   // um por arquivo com dados
} Streams7;
static void streamsFree(Streams7* s) { free(s->packSize); free(s->packOff); free(s->f); free(s->subSize); free(s->subCrcDef); free(s->subCrc); memset(s, 0, sizeof *s); }

static int readFolder(Br* b, Folder7* f) {
    memset(f, 0, sizeof *f);
    uint64_t nc = brNum(b); if (!nc || nc > MAXC) return -1;
    f->nCoders = (int)nc; int ins = 0, outs = 0;
    for (int i = 0; i < f->nCoders; i++) {
        uint8_t fl = br8(b); int idSize = fl & 0x0F;
        if (fl & 0x80) return -1;   // métodos alternativos: formato antigo, não usado
        if (idSize > 8) return -1;
        for (int k = 0; k < idSize; k++) f->c[i].id[k] = br8(b);
        f->c[i].idSize = idSize;
        uint64_t ni = 1, no = 1;
        if (fl & 0x10) { ni = brNum(b); no = brNum(b); }
        if (ni != 1 || no != 1) return -2;   // coder com vários streams (BCJ2): não suportado
        ins++; outs++;
        if (fl & 0x20) {
            uint64_t ps = brNum(b);
            if (ps > sizeof f->c[i].props) { brSkip(b, ps); f->c[i].propsSize = -1; }
            else { for (uint64_t k = 0; k < ps; k++) f->c[i].props[k] = br8(b); f->c[i].propsSize = (int)ps; }
        }
    }
    f->nBind = outs - 1;
    for (int i = 0; i < f->nBind; i++) { f->bindIn[i] = (int)brNum(b); f->bindOut[i] = (int)brNum(b); }
    f->nPacked = ins - f->nBind;
    if (f->nPacked < 1) return -1;
    if (f->nPacked == 1) {
        for (int i = 0; i < ins; i++) { int bound = 0; for (int k = 0; k < f->nBind; k++) if (f->bindIn[k] == i) bound = 1; if (!bound) { f->packedIn[0] = i; break; } }
    } else for (int i = 0; i < f->nPacked; i++) f->packedIn[i] = (int)brNum(b);
    return b->err ? -1 : 0;
}
static uint64_t folderSize(const Folder7* f) {   // o stream de saída que não está ligado a nenhum coder
    for (int i = f->nCoders - 1; i >= 0; i--) { int bound = 0; for (int k = 0; k < f->nBind; k++) if (f->bindOut[k] == i) bound = 1; if (!bound) return f->unpack[i]; }
    return 0;
}
static int readStreams(Br* b, Streams7* s, char* why, int whyLen) {
    uint8_t id = br8(b);
    if (id == K_PACKINFO) {
        s->packPos = brNum(b); uint64_t np = brNum(b);
        if (np > (1u << 24)) { SZ_ERR("7z: cabeçalho inválido"); return -1; }
        s->nPack = (size_t)np; s->packSize = (uint64_t*)calloc(np + 1, 8); s->packOff = (uint64_t*)calloc(np + 1, 8);
        for (;;) {
            id = br8(b); if (b->err || id == K_END) break;
            if (id == K_SIZE) for (size_t i = 0; i < s->nPack; i++) s->packSize[i] = brNum(b);
            else if (id == K_CRC) { uint8_t* d = (uint8_t*)calloc(np + 1, 1); uint32_t* c = (uint32_t*)calloc(np + 1, 4); brDigests(b, s->nPack, d, c); free(d); free(c); }
            else { SZ_ERR("7z: cabeçalho inválido (pack)"); return -1; }
        }
        uint64_t off = 32 + s->packPos;
        for (size_t i = 0; i < s->nPack; i++) { s->packOff[i] = off; off += s->packSize[i]; }
        id = br8(b);
    }
    if (id == K_UNPACKINFO) {
        if (br8(b) != K_FOLDER) { SZ_ERR("7z: cabeçalho inválido (folder)"); return -1; }
        uint64_t nf = brNum(b);
        if (nf > (1u << 24) || br8(b) != 0) { SZ_ERR("7z: cabeçalho inválido (folders)"); return -1; }
        s->nFolders = (size_t)nf; s->f = (Folder7*)calloc(nf + 1, sizeof(Folder7));
        int pack = 0;
        for (size_t i = 0; i < s->nFolders; i++) {
            int r = readFolder(b, &s->f[i]);
            if (r == -2) { SZ_ERR("Este .7z usa um método que o PS4 não abre (BCJ2): extraia no PC"); return -1; }
            if (r) { SZ_ERR("7z: cabeçalho inválido (coder)"); return -1; }
            s->f[i].firstPack = pack; pack += s->f[i].nPacked; s->f[i].nSub = 1;
        }
        if (br8(b) != K_CODERSUNPACK) { SZ_ERR("7z: cabeçalho inválido (tamanhos)"); return -1; }
        for (size_t i = 0; i < s->nFolders; i++) for (int k = 0; k < s->f[i].nCoders; k++) s->f[i].unpack[k] = brNum(b);
        for (;;) {
            id = br8(b); if (b->err || id == K_END) break;
            if (id == K_CRC) {
                uint8_t* d = (uint8_t*)calloc(nf + 1, 1); uint32_t* c = (uint32_t*)calloc(nf + 1, 4);
                brDigests(b, s->nFolders, d, c);
                for (size_t i = 0; i < s->nFolders; i++) { s->f[i].crcDef = d[i]; s->f[i].crc = c[i]; }
                free(d); free(c);
            } else { SZ_ERR("7z: cabeçalho inválido (unpack)"); return -1; }
        }
        id = br8(b);
    }
    // sub-streams: um por arquivo (padrão: um por folder)
    size_t total = 0; int hadSub = 0;
    if (id == K_SUBSTREAMS) {
        hadSub = 1; id = br8(b);
        if (id == K_NUMUNPACK) { for (size_t i = 0; i < s->nFolders; i++) { s->f[i].nSub = brNum(b); if (s->f[i].nSub > (1u << 24)) { SZ_ERR("7z: cabeçalho inválido"); return -1; } } id = br8(b); }
    }
    for (size_t i = 0; i < s->nFolders; i++) total += (size_t)s->f[i].nSub;
    s->nStreams = total;
    s->subSize = (uint64_t*)calloc(total + 1, 8); s->subCrcDef = (uint8_t*)calloc(total + 1, 1); s->subCrc = (uint32_t*)calloc(total + 1, 4);
    size_t k = 0;
    for (size_t i = 0; i < s->nFolders; i++) {
        uint64_t n = s->f[i].nSub, fs = folderSize(&s->f[i]), sum = 0;
        if (!n) continue;
        for (uint64_t j = 0; j + 1 < n; j++) { uint64_t v = (id == K_SIZE) ? brNum(b) : 0; s->subSize[k++] = v; sum += v; }
        if (sum > fs) { SZ_ERR("7z: tamanhos inválidos"); return -1; }
        s->subSize[k++] = fs - sum;
    }
    if (id == K_SIZE) id = br8(b);
    // CRCs: folders com 1 sub-stream e CRC do folder já têm; os outros vêm aqui
    k = 0;
    for (size_t i = 0; i < s->nFolders; i++) {
        if (s->f[i].nSub == 1 && s->f[i].crcDef) { s->subCrcDef[k] = 1; s->subCrc[k] = s->f[i].crc; }
        k += (size_t)s->f[i].nSub;
    }
    while (!b->err && id != K_END) {
        if (id == K_CRC) {
            size_t need = 0;
            for (size_t i = 0; i < s->nFolders; i++) if (!(s->f[i].nSub == 1 && s->f[i].crcDef)) need += (size_t)s->f[i].nSub;
            uint8_t* d = (uint8_t*)calloc(need + 1, 1); uint32_t* c = (uint32_t*)calloc(need + 1, 4);
            brDigests(b, need, d, c);
            size_t q = 0; k = 0;
            for (size_t i = 0; i < s->nFolders; i++) {
                if (s->f[i].nSub == 1 && s->f[i].crcDef) { k++; continue; }
                for (uint64_t j = 0; j < s->f[i].nSub; j++, k++, q++) { s->subCrcDef[k] = d[q]; s->subCrc[k] = c[q]; }
            }
            free(d); free(c);
        } else brSkip(b, brNum(b));
        id = br8(b);
    }
    if (hadSub && br8(b) != K_END) b->err = 1;   // o fim do SubStreamsInfo e depois o fim do StreamsInfo
    if (b->err) { SZ_ERR("7z: cabeçalho cortado"); return -1; }
    return 0;
}

// ------------------------------------------------------------------ decodificar um folder
static int isId(const Coder7* c, const char* id, int n) { return c->idSize == n && !memcmp(c->id, id, (size_t)n); }
#define ID_COPY "\x00"
#define ID_LZMA "\x03\x01\x01"
#define ID_LZMA2 "\x21"
#define ID_BCJ "\x03\x03\x01\x03"
#define ID_AES "\x06\xF1\x07\x01"
#define WIN_MAX ((size_t)1536 * 1024 * 1024)

// Decodifica o folder fi e entrega a saída (já filtrada) para sink. 0 = ok.
static int decodeFolder(FILE* fp, const uint8_t* mem, size_t memLen, const Streams7* s, size_t fi, SinkFn sink, void* sctx,
                        volatile int* cancel, char* why, int whyLen) {
    const Folder7* f = &s->f[fi];
    if (f->nPacked != 1) { SZ_ERR("Este .7z usa um método que o PS4 não abre: extraia no PC"); return -1; }
    // cadeia: do coder que recebe o stream compactado até o que dá a saída final
    int chain[MAXC], nChain = 0, cur = f->packedIn[0];
    for (;;) {
        if (nChain >= MAXC) { SZ_ERR("7z: cadeia de métodos inválida"); return -1; }
        chain[nChain++] = cur;
        int next = -1; for (int k = 0; k < f->nBind; k++) if (f->bindOut[k] == cur) next = f->bindIn[k];
        if (next < 0) break;
        cur = next;
    }
    for (int i = 0; i < nChain; i++) {
        const Coder7* c = &f->c[chain[i]];
        if (isId(c, ID_AES, 4)) { SZ_ERR("Este .7z tem senha: o PS4 não abre"); return -1; }
        if (i == 0 ? !(isId(c, ID_COPY, 1) || isId(c, ID_LZMA, 3) || isId(c, ID_LZMA2, 1)) : !isId(c, ID_BCJ, 4)) {
            SZ_ERR("Este .7z usa um método que o PS4 não abre (só LZMA, LZMA2 e BCJ): extraia no PC"); return -1;
        }
    }
    // saída: filtros em ordem inversa (o último da cadeia escreve no sink)
    Bcj* bcj[MAXC] = {0}; SinkFn out = sink; void* octx = sctx;
    for (int i = nChain - 1; i >= 1; i--) { bcj[i] = (Bcj*)calloc(1, sizeof(Bcj)); if (!bcj[i]) { SZ_ERR("Sem memória"); return -1; } bcj[i]->next = out; bcj[i]->nctx = octx; out = bcjWrite; octx = bcj[i]; }
    const Coder7* c0 = &f->c[chain[0]];
    uint64_t outSize = f->unpack[chain[0]];
    In7 in; uint8_t* ibuf = NULL; uint8_t* tmp = NULL; int r = -1;
    if (fp) {
        ibuf = (uint8_t*)malloc(1 << 20);
        if (!ibuf || inOpenFile(&in, fp, s->packOff[f->firstPack], s->packSize[f->firstPack], ibuf, 1 << 20)) { SZ_ERR("Não deu para ler o .7z"); goto fim; }
    } else {
        uint64_t off = s->packOff[f->firstPack] - 32, len = s->packSize[f->firstPack];
        if (off > memLen || len > memLen - off) { SZ_ERR("7z: dados fora do arquivo"); goto fim; }
        inOpenMem(&in, mem + off, (size_t)len);
    }
    if (isId(c0, ID_COPY, 1)) {
        // 2.6.8: na memória comum, não na pilha. 64 KB na pilha estouravam a linha das ROMs no PS4 (fechava ao extrair .7z)
        const size_t TMPN = 1 << 16; tmp = (uint8_t*)malloc(TMPN); uint64_t left = outSize;
        if (!tmp) { SZ_ERR("Sem memória"); goto fim; }
        while (left) {
            if (cancel && *cancel) { SZ_ERR("Cancelado"); goto fim; }
            size_t n = left < TMPN ? (size_t)left : TMPN;
            for (size_t i = 0; i < n; i++) tmp[i] = inByte(&in);
            if (in.eof) { SZ_ERR("O .7z está incompleto"); goto fim; }
            if (out(octx, tmp, n)) { SZ_ERR("Erro ao gravar (falta espaço?)"); goto fim; }
            left -= n;
        }
        r = 0;
    } else {
        Lzma lz; memset(&lz, 0, sizeof lz);
        uint32_t dict; int lzma2 = isId(c0, ID_LZMA2, 1);
        if (lzma2) {
            if (c0->propsSize < 1 || c0->props[0] > 40) { SZ_ERR("7z: propriedades do LZMA2 inválidas"); goto fim; }
            unsigned p = c0->props[0];
            dict = p == 40 ? 0xFFFFFFFFu : (uint32_t)((2u | (p & 1)) << (p / 2 + 11));
        } else {
            if (c0->propsSize < 5) { SZ_ERR("7z: propriedades do LZMA inválidas"); goto fim; }
            dict = (uint32_t)c0->props[1] | ((uint32_t)c0->props[2] << 8) | ((uint32_t)c0->props[3] << 16) | ((uint32_t)c0->props[4] << 24);
            int pr = lzmaProps(&lz, c0->props[0]);
            if (pr) { SZ_ERR(pr == -2 ? "Sem memória para o LZMA" : "7z: propriedades do LZMA inválidas"); goto fim; }
        }
        if (dict < 4096) dict = 4096;
        lz.dictSize = dict;
        size_t wsize = dict; if ((uint64_t)wsize > outSize && outSize >= 4096) wsize = (size_t)outSize; if (outSize < 4096) wsize = 4096;
        if (wsize > WIN_MAX) { SZ_ERR("O .7z usa dicionário grande demais para o PS4 (%u MB): extraia no PC", (unsigned)(dict >> 20)); free(lz.lit); goto fim; }
        Win w; memset(&w, 0, sizeof w); w.size = wsize; w.sink = out; w.sctx = octx;
        w.buf = (uint8_t*)malloc(wsize);
        if (!w.buf) { SZ_ERR("Sem memória para extrair (dicionário de %u MB)", (unsigned)(wsize >> 20)); free(lz.lit); goto fim; }
        Rc rc;
        if (!lzma2) {
            lzmaReset(&lz);
            if (rcInit(&rc, &in)) SZ_ERR("O .7z está corrompido");
            else {
                int k = lzmaRun(&lz, &rc, &w, outSize, 1, cancel);
                if (k < 0 || w.total != outSize) SZ_ERR(cancel && *cancel ? "Cancelado" : w.err ? "Erro ao gravar (falta espaço?)" : "O .7z está corrompido ou incompleto");
                else r = 0;
            }
        } else {
            int needProps = 1, needDictReset = 1; r = -2;
            while (r == -2) {
                if (cancel && *cancel) { SZ_ERR("Cancelado"); r = -1; break; }
                unsigned ctl = inByte(&in);
                if (in.eof) { SZ_ERR("O .7z está incompleto"); r = -1; break; }
                if (ctl == 0) { if (w.total == outSize) r = 0; else { SZ_ERR("O .7z está corrompido"); r = -1; } break; }
                if (ctl == 1 || ctl == 2) {   // bloco sem compressão
                    if (ctl == 1) { w.pos = w.flushed = 0; w.full = 0; needDictReset = 0; }   // (o que já saiu já foi gravado)
                    else if (needDictReset) { SZ_ERR("O .7z está corrompido"); r = -1; break; }
                    unsigned n = ((unsigned)inByte(&in) << 8 | inByte(&in)) + 1;
                    for (unsigned i = 0; i < n; i++) winPut(&w, inByte(&in));
                    if (in.eof || w.err) { SZ_ERR(w.err ? "Erro ao gravar (falta espaço?)" : "O .7z está incompleto"); r = -1; break; }
                    continue;
                }
                if (ctl < 0x80) { SZ_ERR("O .7z está corrompido (LZMA2)"); r = -1; break; }
                uint64_t usize = ((uint64_t)(ctl & 0x1F) << 16) + ((unsigned)inByte(&in) << 8); usize += inByte(&in); usize += 1;
                unsigned psize = ((unsigned)inByte(&in) << 8); psize += inByte(&in); psize += 1;
                unsigned mode = (ctl >> 5) & 3;
                if (mode == 3) { w.pos = w.flushed = 0; w.full = 0; needDictReset = 0; }
                else if (needDictReset) { SZ_ERR("O .7z está corrompido"); r = -1; break; }
                if (mode >= 2) {
                    int pr = lzmaProps(&lz, inByte(&in));
                    if (pr || lz.lc + lz.lp > 4) { SZ_ERR(pr == -2 ? "Sem memória para o LZMA" : "O .7z está corrompido (LZMA2)"); r = -1; break; }
                    needProps = 0;
                } else if (needProps) { SZ_ERR("O .7z está corrompido"); r = -1; break; }
                if (mode >= 1) lzmaReset(&lz);
                uint64_t start = in.consumed;
                if (rcInit(&rc, &in)) { SZ_ERR("O .7z está corrompido"); r = -1; break; }
                if (lzmaRun(&lz, &rc, &w, usize, 0, cancel) != 0) { SZ_ERR(cancel && *cancel ? "Cancelado" : w.err ? "Erro ao gravar (falta espaço?)" : "O .7z está corrompido ou incompleto"); r = -1; break; }
                uint64_t used = in.consumed - start;
                if (used > psize) { SZ_ERR("O .7z está corrompido"); r = -1; break; }
                while (used < psize) { inByte(&in); used++; }
            }
        }
        if (r == 0) { winFlush(&w); if (w.err) { SZ_ERR("Erro ao gravar (falta espaço?)"); r = -1; } }
        free(w.buf); free(lz.lit);
    }
    if (r == 0) for (int i = 1; i < nChain; i++) if (bcjFinish(bcj[i])) { SZ_ERR("Erro ao gravar (falta espaço?)"); r = -1; break; }
fim:
    for (int i = 0; i < MAXC; i++) free(bcj[i]);
    free(ibuf); free(tmp);
    return r;
}

// ------------------------------------------------------------------ arquivos
typedef struct { char* name; uint8_t dir, hasStream; uint64_t size; uint8_t crcDef; uint32_t crc; } File7;
typedef struct { Streams7 st; File7* files; size_t nFiles; } Arch7;
static void archFree(Arch7* a) { for (size_t i = 0; i < a->nFiles; i++) free(a->files[i].name); free(a->files); streamsFree(&a->st); memset(a, 0, sizeof *a); }

static char* utf16ToUtf8(const uint8_t* p, size_t units) {
    char* out = (char*)malloc(units * 3 + 1); size_t k = 0;
    if (!out) return NULL;
    for (size_t i = 0; i < units; i++) {
        uint32_t c = p[2 * i] | (p[2 * i + 1] << 8);
        if (c >= 0xD800 && c < 0xDC00 && i + 1 < units) { uint32_t d = p[2 * i + 2] | (p[2 * i + 3] << 8); if (d >= 0xDC00 && d < 0xE000) { c = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00); i++; } }
        if (c < 0x80) out[k++] = (char)c;
        else if (c < 0x800) { out[k++] = (char)(0xC0 | (c >> 6)); out[k++] = (char)(0x80 | (c & 0x3F)); }
        else if (c < 0x10000) { out[k++] = (char)(0xE0 | (c >> 12)); out[k++] = (char)(0x80 | ((c >> 6) & 0x3F)); out[k++] = (char)(0x80 | (c & 0x3F)); }
        else { out[k++] = (char)(0xF0 | (c >> 18)); out[k++] = (char)(0x80 | ((c >> 12) & 0x3F)); out[k++] = (char)(0x80 | ((c >> 6) & 0x3F)); out[k++] = (char)(0x80 | (c & 0x3F)); }
    }
    out[k] = 0; return out;
}
static int readFiles(Br* b, Arch7* a, char* why, int whyLen) {
    uint64_t nf = brNum(b);
    if (nf > (1u << 22)) { SZ_ERR("7z: arquivos demais"); return -1; }
    a->nFiles = (size_t)nf; a->files = (File7*)calloc(nf + 1, sizeof(File7));
    uint8_t* empty = (uint8_t*)calloc(nf + 1, 1); uint8_t* emptyFile = (uint8_t*)calloc(nf + 1, 1);
    size_t nEmpty = 0;
    for (;;) {
        uint64_t type = brNum(b);
        if (b->err || type == K_END) break;
        uint64_t size = brNum(b);
        if (size > b->n - b->pos) { b->err = 1; break; }
        Br sub = { b->p + b->pos, (size_t)size, 0, 0 };
        if (type == K_EMPTYSTREAM) { brBits(&sub, empty, a->nFiles); nEmpty = 0; for (size_t i = 0; i < a->nFiles; i++) nEmpty += empty[i]; }
        else if (type == K_EMPTYFILE) brBits(&sub, emptyFile, nEmpty);
        else if (type == K_NAME) {
            if (br8(&sub) != 0) { SZ_ERR("7z: nomes fora do cabeçalho (não suportado)"); free(empty); free(emptyFile); return -1; }
            for (size_t i = 0; i < a->nFiles; i++) {
                size_t st = sub.pos, u = 0;
                while (sub.pos + 1 < sub.n && (sub.p[sub.pos] | sub.p[sub.pos + 1])) { sub.pos += 2; u++; }
                a->files[i].name = utf16ToUtf8(sub.p + st, u);
                sub.pos += 2;
            }
        } else if (type == K_ATTR) {
            uint8_t* def = (uint8_t*)calloc(a->nFiles + 1, 1);
            uint8_t all = br8(&sub); if (all) memset(def, 1, a->nFiles); else brBits(&sub, def, a->nFiles);
            if (br8(&sub) == 0) for (size_t i = 0; i < a->nFiles; i++) if (def[i]) { uint32_t at = br32(&sub); if (at & 0x10) a->files[i].dir = 1; }
            free(def);
        }
        b->pos += (size_t)size;
    }
    size_t ei = 0, si = 0;
    for (size_t i = 0; i < a->nFiles; i++) {
        File7* f = &a->files[i];
        if (!f->name) f->name = strdup("arquivo");
        if (empty[i]) { if (!emptyFile[ei]) f->dir = 1; ei++; f->hasStream = 0; f->size = 0; }
        else {
            f->dir = 0; f->hasStream = 1;
            if (si >= a->st.nStreams) { SZ_ERR("7z: lista de arquivos não bate com os dados"); free(empty); free(emptyFile); return -1; }
            f->size = a->st.subSize[si]; f->crcDef = a->st.subCrcDef[si]; f->crc = a->st.subCrc[si]; si++;
        }
    }
    free(empty); free(emptyFile);
    if (b->err) { SZ_ERR("7z: cabeçalho cortado"); return -1; }
    return 0;
}

typedef struct { uint8_t* p; size_t n, cap; } MemOut;
static int memWrite(void* c, const uint8_t* p, size_t n) {
    MemOut* m = (MemOut*)c;
    if (m->n + n > m->cap) return -1;
    memcpy(m->p + m->n, p, n); m->n += n; return 0;
}

static int openArch(FILE* fp, Arch7* a, char* why, int whyLen) {
    memset(a, 0, sizeof *a); crcInit();
    uint8_t sh[32];
    if (fread(sh, 1, 32, fp) != 32 || memcmp(sh, "7z\xBC\xAF\x27\x1C", 6) != 0) { SZ_ERR("Não é um arquivo .7z"); return -1; }
    if (crcUpd(0, sh + 12, 20) != (uint32_t)(sh[8] | sh[9] << 8 | sh[10] << 16 | (uint32_t)sh[11] << 24)) { SZ_ERR("O .7z está corrompido (início)"); return -1; }
    uint64_t off = 0, len = 0; for (int i = 7; i >= 0; i--) { off = off << 8 | sh[12 + i]; len = len << 8 | sh[20 + i]; }
    uint32_t hcrc = sh[28] | sh[29] << 8 | sh[30] << 16 | (uint32_t)sh[31] << 24;
    if (!len) { SZ_ERR("O .7z está vazio"); return -1; }
    if (len > (256u << 20)) { SZ_ERR("7z: cabeçalho grande demais"); return -1; }
    uint8_t* h = (uint8_t*)malloc((size_t)len);
    if (!h || fseeko(fp, (off_t)(32 + off), SEEK_SET) || fread(h, 1, (size_t)len, fp) != len) { free(h); SZ_ERR("O .7z está incompleto (baixou até o fim?)"); return -1; }
    if (crcUpd(0, h, (size_t)len) != hcrc) { free(h); SZ_ERR("O .7z está corrompido (cabeçalho)"); return -1; }
    size_t hlen = (size_t)len;
    for (int volta = 0; volta < 4; volta++) {
        Br b = { h, hlen, 0, 0 };
        uint8_t id = br8(&b);
        if (id == K_ENCODEDHEADER) {   // cabeçalho compactado (o padrão do 7-Zip): decodifica na memória
            Streams7 es; memset(&es, 0, sizeof es);
            if (readStreams(&b, &es, why, whyLen) || !es.nFolders) { if (!es.nFolders) SZ_ERR("7z: cabeçalho inválido"); streamsFree(&es); free(h); return -1; }
            uint64_t un = folderSize(&es.f[0]);
            if (un > (256u << 20)) { streamsFree(&es); free(h); SZ_ERR("7z: cabeçalho grande demais"); return -1; }
            MemOut mo = { (uint8_t*)malloc((size_t)un + 1), 0, (size_t)un };
            int r = mo.p ? decodeFolder(fp, NULL, 0, &es, 0, memWrite, &mo, NULL, why, whyLen) : -1;
            if (r == 0 && (mo.n != un || (es.f[0].crcDef && crcUpd(0, mo.p, mo.n) != es.f[0].crc))) { SZ_ERR("O .7z está corrompido (cabeçalho)"); r = -1; }
            streamsFree(&es); free(h);
            if (r) { free(mo.p); return -1; }
            h = mo.p; hlen = mo.n;
            continue;
        }
        if (id != K_HEADER) { free(h); SZ_ERR("7z: cabeçalho inválido"); return -1; }
        id = br8(&b);
        if (id == K_ARCHPROPS) { for (;;) { uint64_t t = brNum(&b); if (b.err || !t) break; brSkip(&b, brNum(&b)); } id = br8(&b); }
        if (id == K_ADDSTREAMS) { free(h); SZ_ERR("7z: formato não suportado"); return -1; }
        if (id == K_MAINSTREAMS) { if (readStreams(&b, &a->st, why, whyLen)) { free(h); return -1; } id = br8(&b); }
        if (id == K_FILES) { if (readFiles(&b, a, why, whyLen)) { free(h); return -1; } id = br8(&b); }
        free(h);
        if (b.err) { SZ_ERR("7z: cabeçalho cortado"); return -1; }
        return 0;
    }
    free(h); SZ_ERR("7z: cabeçalho inválido"); return -1;
}

// ------------------------------------------------------------------ gravação dos arquivos
static void mkdirs7(const char* path) {
    char t[900]; snprintf(t, sizeof t, "%s", path);
    for (char* p = t + 1; *p; p++) if (*p == '/') { *p = 0; mkdir(t, 0777); *p = '/'; }
    mkdir(t, 0777);
}
static int safeRel(const char* in, char* out, int n) {   // "" ou com ".." = recusa
    int k = 0;
    for (const char* p = in; *p && k < n - 1; p++) out[k++] = *p == '\\' ? '/' : *p;
    out[k] = 0;
    while (out[0] == '/') memmove(out, out + 1, strlen(out));
    if (!out[0]) return 0;
    for (char* seg = out; *seg;) {
        char* e = strchr(seg, '/'); int len = e ? (int)(e - seg) : (int)strlen(seg);
        if ((len == 2 && seg[0] == '.' && seg[1] == '.') || (len >= 2 && seg[len - 1] == ':')) return 0;
        if (!e) break; seg = e + 1;
    }
    for (int i = 0; out[i]; i++) { unsigned char c = (unsigned char)out[i]; if (c < 32 || c == ':' || c == '*' || c == '?' || c == '"' || c == '<' || c == '>' || c == '|') out[i] = '_'; }
    return 1;
}
static const char* ext7(const char* n) { const char* d = strrchr(n, '.'); const char* s = strrchr(n, '/'); return (d && (!s || d > s)) ? d + 1 : ""; }
static int rank7(const char* n) {
    const char* e = ext7(n);
    if (!strcasecmp(e, "m3u")) return 0; if (!strcasecmp(e, "cue")) return 1;
    if (!strcasecmp(e, "ccd") || !strcasecmp(e, "toc")) return 2; return 3;
}

typedef struct {
    Arch7* a; const char* dest; const LumeExtrair* opt;
    size_t* idx; size_t nIdx, cur;          // arquivos deste folder (índices em a->files)
    FILE* f; uint64_t left; uint32_t crc; char out[900], part[920], rel[700];
    long long done, total; long long lastProg;
    char* mainOut; int mainLen; int best; uint64_t bestSize; int count;
    char* why; int whyLen; int fail;
} Split;
static int splitOpen(Split* s) {
    while (s->cur < s->nIdx) {
        File7* fl = &s->a->files[s->idx[s->cur]];
        if (!safeRel(fl->name, s->rel, sizeof s->rel)) snprintf(s->rel, sizeof s->rel, "arquivo-%u", (unsigned)s->idx[s->cur]);
        snprintf(s->out, sizeof s->out, "%s/%s", s->dest, s->rel);
        char* sl = strrchr(s->out, '/'); if (sl) { *sl = 0; mkdirs7(s->out); *sl = '/'; }
        snprintf(s->part, sizeof s->part, "%s.part", s->out);
        s->f = fopen(s->part, "wb");
        if (!s->f) { snprintf(s->why, s->whyLen, "Não consegui criar %s", s->rel); s->fail = 1; return -1; }
        s->left = fl->size; s->crc = 0;
        if (s->left) return 0;
        // arquivo vazio dentro do folder: fecha já
        fclose(s->f); s->f = NULL; remove(s->out); rename(s->part, s->out); s->count++; s->cur++;
    }
    return 0;
}
static int splitClose(Split* s) {
    File7* fl = &s->a->files[s->idx[s->cur]];
    int ok = fclose(s->f) == 0; s->f = NULL;
    if (!ok) { remove(s->part); snprintf(s->why, s->whyLen, "Erro ao gravar %s (falta espaço?)", s->rel); s->fail = 1; return -1; }
    if (fl->crcDef && s->crc != fl->crc) { remove(s->part); snprintf(s->why, s->whyLen, "%s saiu diferente do original (o .7z está corrompido)", s->rel); s->fail = 1; return -1; }
    remove(s->out);
    if (rename(s->part, s->out) != 0) { remove(s->part); snprintf(s->why, s->whyLen, "Não consegui renomear %s", s->rel); s->fail = 1; return -1; }
    s->count++;
    if (s->mainOut && (!s->opt || !s->opt->accepts || s->opt->accepts(s->rel, s->opt->user))) {
        int r = rank7(s->rel);
        if (r < s->best || (r == s->best && fl->size > s->bestSize)) { s->best = r; s->bestSize = fl->size; snprintf(s->mainOut, s->mainLen, "%s", s->out); }
    }
    s->cur++;
    return 0;
}
static int splitWrite(void* c, const uint8_t* p, size_t n) {
    Split* s = (Split*)c;
    if (s->opt && s->opt->cancel && *s->opt->cancel) { snprintf(s->why, s->whyLen, "Cancelado"); s->fail = 1; return -1; }
    while (n) {
        if (!s->f) {
            if (s->cur >= s->nIdx) { snprintf(s->why, s->whyLen, "O .7z está corrompido (dados a mais)"); s->fail = 1; return -1; }
            if (splitOpen(s)) return -1;
            if (!s->f) return -1;
        }
        size_t k = s->left < n ? (size_t)s->left : n;
        if (fwrite(p, 1, k, s->f) != k) { fclose(s->f); s->f = NULL; remove(s->part); snprintf(s->why, s->whyLen, "Erro ao gravar %s (falta espaço?)", s->rel); s->fail = 1; return -1; }
        s->crc = crcUpd(s->crc, p, k); s->left -= k; p += k; n -= k; s->done += (long long)k;
        if (!s->left && splitClose(s)) return -1;
        if (s->opt && s->opt->progress && s->done - s->lastProg >= (4 << 20)) { s->lastProg = s->done; s->opt->progress(s->done, s->total, s->rel, s->opt->user); }
    }
    return 0;
}

int lume_7z_list(const char* path, long long* totalOut, char* why, int whyLen) {
    if (why && whyLen) why[0] = 0;
    FILE* fp = fopen(path, "rb");
    if (!fp) { SZ_ERR("Não deu para abrir o .7z"); return -1; }
    Arch7 a; int r = openArch(fp, &a, why, whyLen);
    fclose(fp);
    if (r) { archFree(&a); return -1; }
    long long t = 0; for (size_t i = 0; i < a.nFiles; i++) t += (long long)a.files[i].size;
    if (totalOut) *totalOut = t;
    int n = (int)a.nFiles; archFree(&a); return n;
}

int lume_7z_all(const char* path, const char* destDir, const LumeExtrair* opt, char* mainOut, int mainLen, char* why, int whyLen) {
    if (mainOut && mainLen) mainOut[0] = 0; if (why && whyLen) why[0] = 0;
    FILE* fp = fopen(path, "rb");
    if (!fp) { SZ_ERR("Não deu para abrir o .7z"); return -1; }
    Arch7 a; if (openArch(fp, &a, why, whyLen)) { fclose(fp); archFree(&a); return -1; }
    mkdirs7(destDir);
    Split sp; memset(&sp, 0, sizeof sp);
    sp.a = &a; sp.dest = destDir; sp.opt = opt; sp.mainOut = mainOut; sp.mainLen = mainLen; sp.best = 99; sp.why = why; sp.whyLen = whyLen;
    for (size_t i = 0; i < a.nFiles; i++) sp.total += (long long)a.files[i].size;
    // pastas e arquivos vazios
    for (size_t i = 0; i < a.nFiles; i++) {
        File7* f = &a.files[i]; if (f->hasStream) continue;
        char rel[700], out[900]; if (!safeRel(f->name, rel, sizeof rel)) continue;
        snprintf(out, sizeof out, "%s/%s", destDir, rel);
        if (f->dir) mkdirs7(out);
        else { char* sl = strrchr(out, '/'); if (sl) { *sl = 0; mkdirs7(out); *sl = '/'; } FILE* e = fopen(out, "wb"); if (e) { fclose(e); sp.count++; } }
    }
    // arquivos com dados, folder por folder (num .7z "sólido" vários arquivos saem do mesmo folder)
    size_t* idx = (size_t*)malloc((a.nFiles + 1) * sizeof(size_t)); size_t fileAt = 0; int r = 0;
    if (!idx) { SZ_ERR("Sem memória"); r = -1; }
    for (size_t fi = 0; r == 0 && fi < a.st.nFolders; fi++) {
        size_t n = 0;
        for (uint64_t k = 0; k < a.st.f[fi].nSub; k++) {
            while (fileAt < a.nFiles && !a.files[fileAt].hasStream) fileAt++;
            if (fileAt >= a.nFiles) break;
            idx[n++] = fileAt++;
        }
        if (!n) continue;
        sp.idx = idx; sp.nIdx = n; sp.cur = 0; sp.f = NULL;
        if (decodeFolder(fp, NULL, 0, &a.st, fi, splitWrite, &sp, opt ? opt->cancel : NULL, why, whyLen) != 0 || sp.fail) {
            if (sp.f) { fclose(sp.f); sp.f = NULL; remove(sp.part); }
            if (opt && opt->cancel && *opt->cancel) SZ_ERR("Cancelado");
            r = -1; break;
        }
        if (sp.cur < sp.nIdx) {   // sobraram arquivos (só os vazios no fim do folder)
            if (splitOpen(&sp) || sp.cur < sp.nIdx) { if (sp.f) { fclose(sp.f); sp.f = NULL; remove(sp.part); } SZ_ERR("O .7z está incompleto"); r = -1; }
        }
    }
    free(idx); fclose(fp);
    if (r == 0 && opt && opt->progress) opt->progress(sp.done, sp.total, "", opt->user);
    int count = sp.count; archFree(&a);
    if (r) return -1;
    if (!count && why && !why[0]) SZ_ERR("O .7z está vazio");
    return count > 0 ? count : -1;
}
