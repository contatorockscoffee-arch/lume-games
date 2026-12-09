// 2.4.7: travas da fila de PKG contra "baixa um pedaço e volta ao começo".
//
// Três causas reais que o código anterior deixava passar:
//  1) "Baixar"/"Tentar de novo" num item que ainda estava baixando o punha de
//     volta na fila; outro worker (são três) pegava o mesmo item e os dois
//     anexavam no mesmo .part ao mesmo tempo.
//  2) Duas entradas do catálogo do mesmo jogo (fontes diferentes, mesmo nome e
//     CUSA) viram o mesmo arquivo "<nome>_<CUSA>.pkg": dois downloads ativos
//     gravavam no mesmo .part.
//  3) Um .part começado numa fonte podia ser retomado (Range) em OUTRA fonte
//     depois de uma sincronização do catálogo: arquivos diferentes misturados,
//     PKG inválido no fim e o usuário recomeçava do zero.
//
// Funções puras em C (sem SDL/PS4) para o teste rodar no PC:
// ps4/tests/test_fila_pkg.c, passo "Testes da fila" de .github/workflows/ps4.yml.
#ifndef LUME_DLGUARD_H
#define LUME_DLGUARD_H
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

// Um item ativo pode receber "Baixar"/"Tentar de novo"? Nunca enquanto um
// worker estiver com ele (baixando) ou o sistema estiver instalando.
static inline int lume_dl_requeue_allowed(int downloading, int installing) { return !downloading && !installing; }

// Outro item (não removido, j != self) já está gravando este arquivo?
// active[j] = 1 quando o item j está baixando (um worker está com ele).
static inline int lume_dl_file_in_use(const char* file, int self, const char* const* files, const int* active, int n) {
    if (!file || !file[0]) return 0;
    for (int j = 0; j < n; j++) if (j != self && active[j] && files[j] && !strcmp(files[j], file)) return 1;
    return 0;
}

// Fonte presa ao parcial: "<arquivo>.part.src" guarda a URL que começou o .part.
static inline void lume_src_path(const char* part, char* out, int n) { snprintf(out, (size_t)n, "%s.src", part); }
static inline int lume_src_read(const char* part, char* out, int n) {
    char p[460]; lume_src_path(part, p, sizeof p); out[0] = 0;
    FILE* f = fopen(p, "rb"); if (!f) return 0;
    size_t k = fread(out, 1, (size_t)n - 1, f); fclose(f); out[k] = 0;
    while (k && (out[k - 1] == '\n' || out[k - 1] == '\r' || out[k - 1] == ' ')) out[--k] = 0;
    return k > 0;
}
static inline int lume_src_write(const char* part, const char* url) {
    char p[460], tmp[470]; lume_src_path(part, p, sizeof p); snprintf(tmp, sizeof tmp, "%s.tmp", p);
    FILE* f = fopen(tmp, "wb"); if (!f) return 0;
    int ok = fputs(url, f) >= 0; ok = (fclose(f) == 0) && ok;
    if (ok) { remove(p); ok = rename(tmp, p) == 0; }
    if (!ok) remove(tmp);
    return ok;
}
// 2.6.4: renovação de link. Só http(s); magnet e .torrent nunca (o link Fast é recusado em main.cpp).
static inline int lume_renova_pode(const char* u) {
    if (!u || (strncmp(u, "http://", 7) != 0 && strncmp(u, "https://", 8) != 0)) return 0;
    size_t n = strlen(u); const char* q = strchr(u, '?'); if (q) n = (size_t)(q - u);
    if (n < 8) return 1;
    for (int i = 0; i < 8; i++) { char c = u[n - 8 + i]; if (c >= 'A' && c <= 'Z') c = (char)(c + 32); if (c != ".torrent"[i]) return 1; }
    return 0;
}
// Código HTTP que pede link novo (vencido ou recusado): 401, 403, 404, 410. Devolve o código ou 0.
static inline int lume_renova_codigo(int a, int b, const char* why) {
    const int c[2] = {a, b};
    for (int i = 0; i < 2; i++) if (c[i] == 401 || c[i] == 403 || c[i] == 404 || c[i] == 410) return c[i];
    for (const char* p = why ? strstr(why, "HTTP ") : 0; p; p = strstr(p + 5, "HTTP ")) {
        int v = atoi(p + 5); if (v == 401 || v == 403 || v == 404 || v == 410) return v;
    }
    return 0;
}
static inline void lume_src_forget(const char* part) { char p[460]; lume_src_path(part, p, sizeof p); remove(p); }

// Qual URL usar para este download. Com parcial (hasPart) e fonte gravada, a
// fonte gravada manda: o Range só é pedido ao mesmo arquivo que começou o
// .part. Sem fonte gravada (parcial de versões antigas), adota a URL da fila e
// grava. Sem parcial, a fonte da fila vale e passa a ser a fonte presa.
// Devolve 1 quando trocou a URL da fila pela fonte presa.
static inline int lume_src_choose(const char* part, int hasPart, const char* listed, char* out, int n) {
    char saved[1100] = "";
    if (hasPart && lume_src_read(part, saved, sizeof saved)) {
        snprintf(out, (size_t)n, "%s", saved);
        return strcmp(saved, listed) != 0;
    }
    snprintf(out, (size_t)n, "%s", listed);
    lume_src_write(part, listed);
    return 0;
}
#endif
