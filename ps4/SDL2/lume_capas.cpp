// Pacote de capas embutido (capas.pak) — ver lume_capas.h.
#include "lume_capas.h"

uint64_t lume_capas_hash(const char* key) {
    uint64_t h = 0xcbf29ce484222325ull;
    for (const unsigned char* p = (const unsigned char*)key; p && *p; p++) { h ^= *p; h *= 0x100000001b3ull; }
    return h;
}

// Letra ASCII (a-z) que uma letra acentuada vira ao decompor (NFD) e tirar o acento; 0 = não decompõe.
// Vale para Latin-1 e Latin Estendido-A, como o String.normalize('NFD') do desktop. Letras que não
// decompõem (ø, æ, ß, œ, đ, ł, þ, ð...) viram separador, igual ao desktop.
static char baseLetter(unsigned cp) {
    if (cp >= 0xC0 && cp <= 0xFF) {
        if (cp >= 0xC0 && cp <= 0xC5) return 'a'; if (cp == 0xC7) return 'c'; if (cp >= 0xC8 && cp <= 0xCB) return 'e';
        if (cp >= 0xCC && cp <= 0xCF) return 'i'; if (cp == 0xD1) return 'n'; if (cp >= 0xD2 && cp <= 0xD6) return 'o';
        if (cp >= 0xD9 && cp <= 0xDC) return 'u'; if (cp == 0xDD) return 'y';
        if (cp >= 0xE0 && cp <= 0xE5) return 'a'; if (cp == 0xE7) return 'c'; if (cp >= 0xE8 && cp <= 0xEB) return 'e';
        if (cp >= 0xEC && cp <= 0xEF) return 'i'; if (cp == 0xF1) return 'n'; if (cp >= 0xF2 && cp <= 0xF6) return 'o';
        if (cp >= 0xF9 && cp <= 0xFC) return 'u'; if (cp == 0xFD || cp == 0xFF) return 'y';
        return 0;
    }
    if (cp >= 0x100 && cp <= 0x17F) {
        if (cp <= 0x105) return 'a'; if (cp <= 0x10D) return 'c'; if (cp == 0x10E || cp == 0x10F) return 'd';
        if (cp >= 0x112 && cp <= 0x11B) return 'e'; if (cp >= 0x11C && cp <= 0x123) return 'g'; if (cp == 0x124 || cp == 0x125) return 'h';
        if (cp >= 0x128 && cp <= 0x130 && cp != 0x131) return 'i'; if (cp == 0x134 || cp == 0x135) return 'j'; if (cp == 0x136 || cp == 0x137) return 'k';
        if ((cp >= 0x139 && cp <= 0x13E)) return 'l'; if (cp >= 0x143 && cp <= 0x148) return 'n'; if (cp >= 0x14C && cp <= 0x151) return 'o';
        if (cp >= 0x154 && cp <= 0x159) return 'r'; if (cp >= 0x15A && cp <= 0x161) return 's'; if (cp == 0x162 || cp == 0x163 || cp == 0x164 || cp == 0x165) return 't';
        if (cp >= 0x168 && cp <= 0x173) return 'u'; if (cp == 0x174 || cp == 0x175) return 'w'; if (cp == 0x176 || cp == 0x177 || cp == 0x178) return 'y';
        if (cp >= 0x179 && cp <= 0x17E) return 'z';
    }
    return 0;
}

static int cmpWord(const char* w, int n, const char* lit) { int i = 0; for (; lit[i]; i++) if (i >= n || w[i] != lit[i]) return 0; return i == n; }

int lume_capas_norm(const char* title, char* out, int cap) {
    if (!out || cap <= 0) return 0;
    out[0] = 0; if (!title) return 0;
    int k = 0; char word[96]; int wn = 0;
    const unsigned char* p = (const unsigned char*)title;
    auto flush = [&]() {
        if (!wn) return;
        const char* w = word; int n = wn; wn = 0;
        if (cmpWord(w, n, "the")) return;
        const char* rep = 0;
        if (cmpWord(w, n, "ii")) rep = "2"; else if (cmpWord(w, n, "iii")) rep = "3"; else if (cmpWord(w, n, "iv")) rep = "4";
        else if (cmpWord(w, n, "v")) rep = "5"; else if (cmpWord(w, n, "vi")) rep = "6"; else if (cmpWord(w, n, "vii")) rep = "7";
        else if (cmpWord(w, n, "viii")) rep = "8"; else if (cmpWord(w, n, "ix")) rep = "9"; else if (cmpWord(w, n, "x")) rep = "10";
        if (rep) { for (; *rep && k < cap - 1; rep++) out[k++] = *rep; }
        else for (int i = 0; i < n && k < cap - 1; i++) out[k++] = w[i];
    };
    while (*p) {
        unsigned cp = *p++;
        if (cp >= 0xC0 && (*p & 0xC0) == 0x80) {                          // UTF-8
            int extra = cp >= 0xF0 ? 3 : (cp >= 0xE0 ? 2 : 1); cp &= extra == 3 ? 0x07 : (extra == 2 ? 0x0F : 0x1F);
            for (int i = 0; i < extra && (*p & 0xC0) == 0x80; i++) cp = (cp << 6) | (*p++ & 0x3F);
        }
        // 2.6.3: igual ao normName do desktop: "(" ou "[" some até o primeiro ")" ou "]"; sem fechamento, é só um separador
        if (cp == '(' || cp == '[') { flush(); const unsigned char* q = p; while (*q && *q != ')' && *q != ']') q++; if (*q) p = q + 1; continue; }
        char c = 0;
        if (cp < 128) { if (cp >= 'A' && cp <= 'Z') c = (char)(cp + 32); else if ((cp >= 'a' && cp <= 'z') || (cp >= '0' && cp <= '9')) c = (char)cp; }
        else c = baseLetter(cp);
        if (c) { if (wn < (int)sizeof word) word[wn++] = c; continue; }
        if (cp == '&') { flush(); word[0] = 'a'; word[1] = 'n'; word[2] = 'd'; wn = 3; flush(); continue; }
        flush();
    }
    flush();
    out[k] = 0; return k;
}

uint64_t lume_capas_hash_url(const char* url) {
    if (!url || url[0] != 'h' || url[1] != 't' || url[2] != 't' || url[3] != 'p') return 0;
    static const char MARCA[] = "/catalog/capa/";
    for (const char* p = url; *p; p++) { int i = 0; while (MARCA[i] && p[i] == MARCA[i]) i++; if (!MARCA[i]) { url = p; break; } }
    uint64_t h = lume_capas_hash(url); char key[21] = "url/";
    for (int i = 0; i < 16; i++) key[4 + i] = "0123456789abcdef"[(h >> (60 - 4 * i)) & 15];
    key[20] = 0; return lume_capas_hash(key);
}

int lume_capas_make_key(const char* kind, const char* console, const char* name, char* out, int cap) {
    if (!out || cap <= 0) return 0;
    int k = 0; auto put = [&](const char* s) { for (; s && *s && k < cap - 1; s++) out[k++] = *s; };
    out[0] = 0; put(kind); put("/");
    bool upper = false; for (const char* s = kind; s && *s; s++) {}
    if (kind && kind[0] == 'r' && kind[1] == 'o') { put(console); put("/"); out[k] = 0; char nb[160]; lume_capas_norm(name, nb, sizeof nb); if (!nb[0]) { out[0] = 0; return 0; } put(nb); }
    else if (kind && (kind[0] == 'p' || kind[0] == 's' || kind[0] == 'h')) {
        upper = kind[0] != 'h';
        for (const char* s = name; s && *s && k < cap - 1; s++) { char c = *s; if (upper && c >= 'a' && c <= 'z') c = (char)(c - 32); out[k++] = c; }
        if (!name || !*name) { out[0] = 0; return 0; }
    }
    out[k] = 0; return k;
}

static uint64_t rd64(const uint8_t* p) { uint64_t v = 0; for (int i = 7; i >= 0; i--) v = (v << 8) | p[i]; return v; }
static uint32_t rd32(const uint8_t* p) { return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24); }

int lume_capas_find(const uint8_t* entries, uint32_t count, uint64_t keyHash, uint32_t* offset, uint32_t* size) {
    uint32_t lo = 0, hi = count;
    while (lo < hi) {
        uint32_t mid = lo + (hi - lo) / 2; const uint8_t* e = entries + (size_t)mid * 16; uint64_t h = rd64(e);
        if (h == keyHash) { if (offset) *offset = rd32(e + 8); if (size) *size = rd32(e + 12); return 1; }
        if (h < keyHash) lo = mid + 1; else hi = mid;
    }
    return 0;
}

int lume_capas_header(const uint8_t* h) {
    if (!h || h[0] != 'L' || h[1] != 'C' || h[2] != 'P' || h[3] != '1') return -1;
    uint32_t n = rd32(h + 4); return n > 200000 ? -1 : (int)n;
}
