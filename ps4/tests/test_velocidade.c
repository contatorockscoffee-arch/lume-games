// Teste da reconexão por lentidão (2.4.9), mesmos cenários de desktop/test/test-velocidade-296.js.
#include "lume_velocidade.h"
#include <stdio.h>

static int falhas = 0;
#define CONFERE(c, msg) do { if (!(c)) { printf("FALHOU: %s\n", msg); falhas++; } } while (0)
#define MB (1024.0 * 1024.0)

typedef double (*Perfil)(int s, int con);
static int simula(Perfil p, int duracao, int pode, int* rec, int maxRec, LumeSlowWatch* out) {
    LumeSlowWatch w; memset(&w, 0, sizeof w);
    int n = 0, con = 0, ini = 0; long long bytes = 0;
    lume_sw_start(&w, 0, pode);
    for (int t = 1; t <= duracao; t++) {
        bytes += (long long)(p(t - ini, con) * MB);
        if (lume_sw_sample(&w, (long long)t * 1000, bytes)) { if (n < maxRec) rec[n] = t; n++; con++; bytes = 0; ini = t; lume_sw_start(&w, (long long)t * 1000, pode); }
    }
    if (out) *out = w;
    return n;
}
static double queda(int s, int con) { (void)con; return s < 300 ? 15 : 0.9; }
static double oscila(int s, int con) { (void)con; return s % 20 < 10 ? 16 : 8; }
static double curta(int s, int con) { (void)con; return s > 60 && s % 120 < 20 ? 0.5 : 12; }
static double naoAjuda(int s, int con) { return con == 0 && s < 300 ? 15 : 0.8; }
static double lento(int s, int con) { (void)s; (void)con; return 0.8; }
static double cedo(int s, int con) { (void)con; return s < 25 ? 20 : 0.5; }
// Archive: pico de 120 MB/s; cada conexão nova volta a 20 MB/s por 2 min e cai para 0,3 MB/s
static double pico(int s, int con) { return con == 0 ? (s < 60 ? 120 : 0.3) : (s < 120 ? 20 : 0.3); }

int main(void) {
    int r[64]; LumeSlowWatch w;
    int n = simula(queda, 900, 1, r, 64, 0);
    CONFERE(n >= 1 && r[0] >= 330 && r[0] <= 345, "reconecta ~30 s depois de cair de 15 para 0,9 MB/s");
    CONFERE(simula(oscila, 3600, 1, r, 64, 0) == 0, "oscilação normal não reconecta");
    CONFERE(simula(curta, 3600, 1, r, 64, 0) == 0, "queda curta não reconecta");
    n = simula(naoAjuda, 3 * 3600, 1, r, 64, &w);
    CONFERE(n >= 2 && n <= 15, "reconectar sem melhora: no máximo 15 vezes em 3 h");
    for (int i = 2; i < n && i < 64; i++) CONFERE(r[i] - r[i - 1] >= r[i - 1] - r[i - 2] - 1, "intervalo entre reconexões não diminui");
    if (n >= 4 && n <= 64) CONFERE(r[n - 1] - r[n - 2] >= 900, "sem melhora, no máximo uma reconexão a cada 15 min");
    CONFERE(w.cooldown == LSW_MAX_COOLDOWN_MS, "espera chega ao teto de 15 min");
    CONFERE(simula(lento, 3600, 1, r, 64, 0) == 0, "sempre abaixo de 1 MB/s não reconecta");
    CONFERE(simula(queda, 1800, 0, r, 64, 0) == 0, "resposta 200 a um Range não reconecta por lentidão");
    n = simula(cedo, 7200, 1, r, 64, 0);
    for (int i = 1; i < n && i < 64; i++) CONFERE(r[i] - r[i - 1] >= 50, "mínimo de 50 s entre reconexões");
    {   // reconectar que ajuda (0,3 → 20 MB/s) não faz a espera subir: pouco tempo lento
        int rr[512]; LumeSlowWatch q; int m = simula(pico, 7200, 1, rr, 512, &q), lentos = 0, c = 0, ini = 0, k = 0;
        for (int t = 1; t <= 7200; t++) { if (k < m && k < 512 && rr[k] == t) { c++; ini = t; k++; } if (pico(t - ini, c) < 1) lentos++; }
        CONFERE(lentos < 7200 * 3 / 10, "Archive com pico: no máximo 30% do tempo abaixo de 1 MB/s");
        CONFERE(q.cooldown <= 2 * 60000, "Archive com pico: a espera não sobe quando reconectar ajuda");
    }
    LumeSlowWatch z; memset(&z, 0, sizeof z);
    CONFERE(lume_sw_sample(&z, 1000, 1 << 30) == 0, "vigia zerado (sem start) nunca reconecta");
    if (falhas) { printf("test_velocidade: %d falha(s)\n", falhas); return 1; }
    printf("test_velocidade: ok\n");
    return 0;
}
