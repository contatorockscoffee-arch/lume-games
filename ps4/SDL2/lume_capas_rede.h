// Capas no PS4 e no Bartop: de qual pacote sai a capa, qual arquivo guardado serve para o jogo e quando tentar de novo a que falhou.
// Sem SDL e sem rede, para testar sozinho (linux/tests/capas).
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "lume_capas.h"

// Pacotes em ordem de preferência: no Bartop, o banco de capas do desktop do dono (capas-dono.pak, copiado do PC) vem antes
// do pacote que vem no app. Em cada um vale a chave do título, a do arquivo e a do endereço da capa. Devolve o pacote, ou -1.
typedef struct { const char* arquivo; uint8_t* tab; uint32_t n; } LumeCapasPacote;
static inline int lume_capas_escolhe(const LumeCapasPacote* p, int np, const uint64_t chaves[3], uint32_t* off, uint32_t* tam) {
    for (int i = 0; i < np; i++)
        for (int k = 0; k < 3; k++)
            if (p[i].tab && chaves[k] && lume_capas_find(p[i].tab, p[i].n, chaves[k], off, tam)) return i;
    return -1;
}

// Registro em disco que só cresce: cada anotação vai para o fim do arquivo e a última de cada id vale. T começa com "uint64_t id".
template <class T> struct LumeRegistro {
    char arq[300]; T* v; int n, cap; int* idx; int nIdx;
    int acha(uint64_t id) const { if (!idx) return -1; for (uint32_t m = (uint32_t)nIdx - 1, p = (uint32_t)(id ^ id >> 32) & m;; p = (p + 1) & m) { if (!idx[p]) return -1; if (v[idx[p] - 1].id == id) return idx[p] - 1; } }
    bool poe(const T& r) {
        int i = acha(r.id); if (i >= 0) { v[i] = r; return true; }
        if (n == cap) { int c = cap ? cap * 2 : 256; T* nv = (T*)realloc(v, sizeof(T) * (size_t)c); if (!nv) return false; v = nv; cap = c; }
        if ((n + 1) * 2 > nIdx) {
            int c = nIdx ? nIdx * 2 : 1024; int* ni = (int*)calloc((size_t)c, sizeof(int)); if (!ni) return false;
            free(idx); idx = ni; nIdx = c; for (int k = 0; k < n; k++) liga(k);
        }
        v[n++] = r; liga(n - 1); return true;
    }
    void liga(int k) { uint32_t m = (uint32_t)nIdx - 1, p = (uint32_t)(v[k].id ^ v[k].id >> 32) & m; while (idx[p]) p = (p + 1) & m; idx[p] = k + 1; }
    void abre(const char* arquivo) {
        memset(this, 0, sizeof *this); snprintf(arq, sizeof arq, "%s", arquivo);
        FILE* f = fopen(arq, "rb"); if (!f) return;
        int lidos = 0; T r; size_t k; while ((k = fread(&r, 1, sizeof r, f)) == sizeof r) { poe(r); lidos++; }
        fclose(f);
        if (k || lidos > n * 2 + 64) {   // anotação cortada no fim, ou muita repetição: regrava enxuto
            char t[320]; snprintf(t, sizeof t, "%s.tmp", arq); f = fopen(t, "wb"); if (!f) return;
            bool ok = fwrite(v, sizeof(T), (size_t)n, f) == (size_t)n; ok = fclose(f) == 0 && ok;
            if (!ok) { remove(t); return; }
            if (rename(t, arq) != 0) { remove(arq); rename(t, arq); }
        }
    }
    void anota(const T& r, bool guardar) { if (poe(r) && guardar) { FILE* f = fopen(arq, "ab"); if (f) { fwrite(&r, sizeof r, 1, f); fclose(f); } } }
};

// A capa que falhou espera cada vez mais, e a espera continua valendo depois de fechar o app. id = resumo do endereço.
struct LumeCapaFalha { uint64_t id; int64_t ate; int32_t vezes, codigo; };
#define LUME_CAPA_INVALIDA 415   // respondeu, mas não é imagem que o aparelho abre
static inline int64_t lume_capa_prazo(int codigo, int vezes, int retryAfter) {
    const int64_t dia = 86400; int64_t s;
    if (codigo == 404 || codigo == 410 || codigo == LUME_CAPA_INVALIDA) { s = 7 * dia; for (int i = 1; i < vezes && s < 56 * dia; i++) s *= 2; return s; }
    s = 600; for (int i = 1; i < vezes && s < 7 * dia; i++) s *= 4;
    if (retryAfter > s) s = retryAfter;
    return s > 7 * dia ? 7 * dia : s;
}
typedef LumeRegistro<LumeCapaFalha> LumeCapaFalhas;
// redeBoa: outro endereço respondeu há pouco. Sem isso a falha é da internet da casa: espera 10 minutos e não conta.
static inline void lume_capa_falhou(LumeCapaFalhas* f, uint64_t url, int codigo, int retryAfter, int64_t agora, bool redeBoa) {
    int i = f->acha(url); LumeCapaFalha r = {url, 0, i >= 0 ? f->v[i].vezes : 0, codigo};
    bool conta = codigo > 0 || redeBoa; if (conta) r.vezes++;
    r.ate = agora + lume_capa_prazo(codigo, conta ? r.vezes : 1, retryAfter);
    f->anota(r, conta);
}
static inline bool lume_capa_espera(const LumeCapaFalhas* f, uint64_t url, int64_t agora) { int i = f->acha(url); return i >= 0 && f->v[i].ate > agora && f->v[i].ate - agora <= 60 * 86400; }   // relógio do aparelho errado não prende a capa
static inline void lume_capa_chegou(LumeCapaFalhas* f, uint64_t url) { int i = f->acha(url); if (i >= 0 && f->v[i].ate) { LumeCapaFalha r = {url, 0, 0, 200}; f->anota(r, true); } }

// Capa guardada pelo jogo: o mesmo jogo em outra lista, com outro endereço de capa, usa o arquivo que já está no aparelho.
struct LumeCapaJogo { uint64_t id; char arquivo[24]; };
typedef LumeRegistro<LumeCapaJogo> LumeCapaJogos;
static inline const char* lume_capa_do_jogo(const LumeCapaJogos* j, const uint64_t chaves[2]) { for (int k = 0; k < 2; k++) { int i = chaves[k] ? j->acha(chaves[k]) : -1; if (i >= 0) return j->v[i].arquivo; } return ""; }
