// 2.6.3: nome do jogo a partir do nome do arquivo (o mesmo nomeDoJogo/serialDoTexto do desktop, desktop/app/capas-chave.js).
// Só funções static: entra em quem precisar (lume_core.cpp, main.cpp) sem mudar o que cada montagem compila.
#pragma once
#include <string.h>
typedef unsigned char u8c;
// "A Hat in Time - [US] [EN] [1.04].pkg" -> "A Hat in Time". Mudou lá, mude aqui (test_nome_jogo.sh compara os dois).
static inline bool nj_al(char c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'); }
static inline bool nj_dg(char c) { return c >= '0' && c <= '9'; }
static inline bool nj_sp(char c) { return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' || c == '\v'; }
static inline char nj_lo(char c) { return (c >= 'A' && c <= 'Z') ? (char)(c + 32) : c; }
static inline int nj_lit(const char* s, const char* lit) { int i = 0; for (; lit[i]; i++) if (nj_lo(s[i]) != lit[i]) return 0; return i; }
static const char* NJ_SERIAIS[] = {"cusa","ppsa","pcas","pcsa","pcsb","pcse","pcsf","pcsg","pcsh","slus","scus","sles","sces","slps","slpm","scps",
    "scaj","slka","scka","blus","bles","bljm","bcus","bces","bcas","npub","npeb","npjb","ulus","ules","uljm","ucus","uces","npjh", 0};
// código no começo de s (o anterior já foi conferido): devolve o tamanho e grava PREFIXO+5 dígitos em id (se id)
static inline int nj_serial(const char* s, char* id) {
    for (int k = 0; NJ_SERIAIS[k]; k++) {
        if (!nj_lit(s, NJ_SERIAIS[k])) continue;
        for (int sep = 1; sep >= 0; sep--) {
            int p = 4; if (sep) { if (s[p] == '-' || s[p] == '_' || s[p] == ' ' || s[p] == '.') p++; else continue; }
            int d = 0; while (d < 5 && nj_dg(s[p + d])) d++;
            if (d < 5 || nj_dg(s[p + 5])) continue;
            if (id) { for (int i = 0; i < 4; i++) id[i] = (char)(nj_lo(s[i]) - 32); for (int i = 0; i < 5; i++) id[4 + i] = s[p + i]; id[9] = 0; }
            return p + 5;
        }
    }
    return 0;
}
static inline int lume_serial_do_texto(const char* t, char* out, int cap) {
    if (!out || cap < 10) return 0;
    out[0] = 0; if (!t) return 0;
    for (int i = 0; t[i]; i++) if ((i == 0 || !nj_al(t[i - 1])) && nj_serial(t + i, out)) return 9;
    return 0;
}
// palavra do arquivo (versão, região, formato) no começo de s; o seguinte não pode ser letra/número. 0 = não é.
static inline int nj_sobra(const char* s) {
    auto fim = [&](int n) { return n > 0 && !nj_al(s[n]) ? n : 0; };
    char c = nj_lo(s[0]);
    if (c == 'v') {                                                         // v1.02 / v 1,02a / v1234
        int p = 1; if (nj_sp(s[p])) p++;
        int d = 0; while (nj_dg(s[p + d])) d++;
        if (d) {
            int q = p + d, ends[64], ng = 0;
            while (ng < 64 && (s[q] == '.' || s[q] == ',') && nj_dg(s[q + 1])) { q++; while (nj_dg(s[q])) q++; ends[ng++] = q; }
            for (int g = ng; g >= 1; g--) {
                int e = ends[g - 1];
                if (g == ng && nj_lo(s[e]) >= 'a' && nj_lo(s[e]) <= 'z' && fim(e + 1)) return e + 1;
                if (fim(e)) return e;
            }
        }
    }
    if ((c == 'v' || c == 'a') && nj_dg(s[1]) && nj_dg(s[2]) && nj_dg(s[3]) && nj_dg(s[4]) && fim(5)) return 5;
    if (nj_dg(s[0]) && nj_dg(s[1]) && s[2] == '.' && nj_dg(s[3]) && nj_dg(s[4]) && fim(5)) return 5;
    if (c == 'f' && nj_lo(s[1]) == 'w') {                                   // fw 9.00
        int p = 2; if (nj_sp(s[p])) p++;
        int d = 0; while (nj_dg(s[p + d])) d++;
        if (d) { int q = p + d; if (s[q] == '.' && nj_dg(s[q + 1])) { int r = q + 1; while (nj_dg(s[r])) r++; if (fim(r)) return r; } if (fim(q)) return q; }
    }
    static const char* PAL[] = {"update","patch","backported","backport","fake","fpkg","pkg","psx","usa","eur","jpn","pal","ntsc-u","ntsc-j","ntsc",
        "repack","fixed","full","dlc","unlocked","unlock", 0};
    for (int k = 0; PAL[k]; k++) { int n = nj_lit(s, PAL[k]); if (fim(n)) return n; }
    if (c == 'p' && nj_lo(s[1]) == 's' && s[2] >= '1' && s[2] <= '5' && fim(3)) return 3;
    if (int n = nj_lit(s, "multi")) { while (nj_dg(s[n])) n++; if (fim(n)) return n; }
    return 0;
}
static const char* NJ_EXT[] = {"pkg","iso","bin","cue","chd","cso","pbp","ecm","img","mdf","mds","nrg","ccd","zip","7z","rar","tar","gz","nes","fds","unf",
    "sfc","smc","fig","swc","z64","n64","v64","gb","gbc","gba","nds","3ds","cia","cci","cxi","sms","gg","md","gen","smd","32x","pce","sgx","a26","a52","a78",
    "lnx","ws","wsc","ngp","ngc","gdi","cdi","wbfs","wad","rvz","gcm","gcz","ciso","wia","xci","nsp","wud","wux","rpx","xiso","elf","self", 0};
// tamanho da terminação de arquivo no fim de s[0..n) (.pkg, .part1.rar, .7z.001, .r01), 0 se não tem
static inline int nj_fim(const char* s, int n) {
    int d = n; while (d > 0 && s[d - 1] != '.') d--;
    if (d == 0) return 0;
    const char* e = s + d; int el = n - d;
    if (el == 3 && nj_lo(e[0]) == 'r' && nj_dg(e[1]) && nj_dg(e[2])) return el + 1;                       // .r01
    if (el == 3 && nj_dg(e[0]) && nj_dg(e[1]) && nj_dg(e[2])) {                                              // .zip.001
        int d2 = d - 1; while (d2 > 0 && s[d2 - 1] != '.') d2--;
        if (d2 > 0) { int l2 = d - 1 - d2; const char* x = s + d2;
            if ((l2 == 3 && nj_lit(x, "zip") == 3) || (l2 == 2 && nj_lit(x, "7z") == 2) || (l2 == 3 && nj_lit(x, "rar") == 3)) return n - d2 + 1; }
    }
    if (el == 3 && nj_lit(e, "rar") == 3) {                                                                  // .part1.rar
        int d2 = d - 1; while (d2 > 0 && s[d2 - 1] != '.') d2--;
        if (d2 > 0 && nj_lit(s + d2, "part") == 4 && d - 1 > d2 + 4) { bool ok = true; for (int i = d2 + 4; i < d - 1; i++) ok = ok && nj_dg(s[i]); if (ok) return n - d2 + 1; }
    }
    for (int k = 0; NJ_EXT[k]; k++) { int l = (int)strlen(NJ_EXT[k]); if (l == el && nj_lit(e, NJ_EXT[k]) == l) return el + 1; }
    return 0;
}
static inline int lume_nome_jogo(const char* raw, char* out, int cap) {
    if (!out || cap <= 0) return 0; out[0] = 0; if (!raw) return 0;
    while (nj_sp(*raw)) raw++;
    int on = (int)strlen(raw); while (on > 0 && nj_sp(raw[on - 1])) on--;
    char a[512], b[512]; int n = on < 511 ? on : 511; memcpy(a, raw, n); a[n] = 0;
    for (int i = 0; i < 3; i++) { int f = nj_fim(a, n); if (!f) break; n -= f; a[n] = 0; }
    bool semEspaco = true; for (int i = 0; i < n; i++) if (nj_sp(a[i])) semEspaco = false;
    int m = 0;                                                               // (...) [...] {...} somem, com o espaço antes
    for (int i = 0; i < n; i++) {
        if (a[i] == '(' || a[i] == '[' || a[i] == '{') {
            int j = i + 1; while (j < n && a[j] != ')' && a[j] != ']' && a[j] != '}') j++;
            if (j < n) { while (m > 0 && nj_sp(b[m - 1])) m--; b[m++] = ' '; i = j; continue; }
        }
        b[m++] = a[i];
    }
    b[m] = 0; n = 0;                                                         // códigos (CUSA12345) somem
    for (int i = 0; i < m; i++) { int k = (i == 0 || !nj_al(b[i - 1])) ? nj_serial(b + i, nullptr) : 0; if (k) { a[n++] = ' '; i += k - 1; } else a[n++] = b[i]; }
    a[n] = 0;
    auto sobras = [](const char* s, int sn, char* d) {
        int dn = 0; for (int i = 0; i < sn; i++) { int k = (i == 0 || !nj_al(s[i - 1])) ? nj_sobra(s + i) : 0; if (k) { d[dn++] = ' '; i += k - 1; } else d[dn++] = s[i]; }
        d[dn] = 0; return dn;
    };
    m = sobras(a, n, b);
    n = 0;
    for (int i = 0; i < m; i++) {
        if (semEspaco && (b[i] == '.' || b[i] == '_' || b[i] == '-')) { while (i + 1 < m && (b[i + 1] == '.' || b[i + 1] == '_' || b[i + 1] == '-')) i++; a[n++] = ' '; }
        else a[n++] = b[i] == '_' ? ' ' : b[i];
    }
    a[n] = 0;
    m = sobras(a, n, b);
    n = 0; for (int i = 0; i < m; i++) { if (nj_sp(b[i]) && i + 1 < m && nj_sp(b[i + 1])) { int j = i; while (j < m && nj_sp(b[j])) j++; a[n++] = ' '; i = j - 1; } else a[n++] = b[i]; }
    a[n] = 0;
    auto travE = [](const char* s) { return nj_sp(*s) || *s == '-' || *s == ':' || *s == ',' || *s == '.' || *s == '+' ? 1 : ((u8c)s[0] == 0xE2 && (u8c)s[1] == 0x80 && (u8c)s[2] == 0x93) ? 3 : 0; };
    int ini = 0; for (int k; ini < n && (k = travE(a + ini)); ) ini += k;
    int fim = n;
    for (;;) {
        if (fim > ini && (nj_sp(a[fim - 1]) || a[fim - 1] == '-' || a[fim - 1] == ':' || a[fim - 1] == ',' || a[fim - 1] == '+')) { fim--; continue; }
        if (fim - 3 >= ini && (u8c)a[fim - 3] == 0xE2 && (u8c)a[fim - 2] == 0x80 && (u8c)a[fim - 1] == 0x93) { fim -= 3; continue; }
        break;
    }
    while (fim > ini && nj_sp(a[fim - 1])) fim--;
    const char* src = fim > ini ? a + ini : raw; int len = fim > ini ? fim - ini : on;
    if (len > cap - 1) { len = cap - 1; while (len > 0 && ((u8c)src[len] & 0xC0) == 0x80) len--; }   // não corta um acento no meio
    memcpy(out, src, len); out[len] = 0; return len;
}
