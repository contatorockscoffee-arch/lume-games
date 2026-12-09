// Contas da fluidez (lume_fluidez.h) no PC. g++ -std=gnu++17 -pthread ps4/tests/test_fluidez.cpp -I ps4/SDL2 -o t && ./t
#include "lume_fluidez.h"
#include "lume_escala.h"
#include <stdio.h>
#include <thread>
#include <vector>
static int falhas = 0;
#define CONFERE(c, m) do { if (!(c)) { printf("FALHOU: %s\n", m); falhas++; } } while (0)
static LumeGrupo g; static int vezes[600]; static bool fim = false;
static void tarefa(int i, void* d) { __atomic_add_fetch(&vezes[i + *(int*)d], 1, __ATOMIC_RELAXED); }
int main() {
    LumeTempos t; lume_tempos_zera(&t); for (int i = 0; i < 99; i++) lume_tempos_poe(&t, 2.f); lume_tempos_poe(&t, 80.f);
    CONFERE(lume_tempos_corte(&t, .5f) == 2.f && t.pior == 80.f && lume_tempos_corte(&t, .99f) == 80.f, "mediana, p99 e pior");
    LumeEconomia e = {0, 0, 0}; for (int i = 0; i < 600; i++) lume_economia(&e, 6.f); CONFERE(e.nivel == 0, "dentro do limite não economiza");
    int m = 0; for (int i = 0; i < 60; i++) m += lume_economia(&e, 15.f); CONFERE(e.nivel == 1 && m == 1, "um segundo acima do limite sobe um nível");
    for (int i = 0; i < 6000; i++) lume_economia(&e, 15.f); CONFERE(e.nivel == 3, "para no nível 3");
    e = LumeEconomia{0, 0, 0}; for (int i = 0; i < 59; i++) lume_economia(&e, 1.f); lume_economia(&e, 400.f); CONFERE(e.nivel == 0, "um tranco sozinho não economiza");
    // grupo: cada tarefa uma vez só, com ajudantes acordando a qualquer hora e rodadas seguidas
    std::vector<std::thread> a; for (int k = 0; k < 3; k++) a.emplace_back([] { while (!__atomic_load_n(&fim, __ATOMIC_ACQUIRE)) while (lume_grupo_passo(&g)) {} });
    bool certo = true;
    for (int r = 0; r < 20000; r++) { static int base; base = r & 1 ? 300 : 0; int n = 1 + r % 300; memset(vezes, 0, sizeof vezes); lume_grupo_abre(&g, tarefa, n, &base); while (lume_grupo_passo(&g)) {} while (!lume_grupo_pronto(&g, n)) std::this_thread::yield(); for (int i = 0; i < 600; i++) certo &= vezes[i] == (i >= base && i < base + n); }
    __atomic_store_n(&fim, true, __ATOMIC_RELEASE); for (auto& x : a) x.join(); CONFERE(certo, "cada tarefa roda uma vez");
    // telas alternadas: a que ficou para trás recebe tudo o que mudou desde a última vez dela
    LumeTelas s; memset(&s, 0, sizeof s); int A, B; LumeArea r = lume_telas_copia(&s, &A, 1920, 1080); CONFERE(r.x1 == 1920 && r.y1 == 1080, "tela nova: inteira");
    lume_telas_mudou(&s, 10, 10, 20, 20); r = lume_telas_copia(&s, &B, 1920, 1080); CONFERE(r.x1 == 1920, "segunda tela: inteira");
    lume_telas_mudou(&s, 100, 5, 120, 15); r = lume_telas_copia(&s, &A, 1920, 1080); CONFERE(r.x0 == 10 && r.y0 == 5 && r.x1 == 120 && r.y1 == 20, "a outra junta as duas mudanças");
    r = lume_telas_copia(&s, &B, 1920, 1080); CONFERE(r.x0 == 100 && r.x1 == 120, "esta só a última"); r = lume_telas_copia(&s, &B, 1920, 1080); CONFERE(r.x1 <= r.x0, "nada novo: nada a copiar");
    // escala do Bartop: refazer só os pedaços que mudaram dá a mesma imagem que refazer tudo; uma cor só continua igual até a borda
    const int T[5][4] = {{1920, 1360, 768, 1360}, {1440, 800, 600, 800}, {1920, 800, 450, 800}, {1440, 1280, 960, 1280}, {1920, 2560, 1440, 2560}}; unsigned sorte = 7; auto dado = [&](int n) { sorte = sorte * 1103515245u + 12345u; return (int)((sorte >> 8) % (unsigned)n); };
    for (auto& c : T) {
        static LumeEscala E; const int W = c[0], H = 1080, dw = c[1], dh = c[2], X = 8, Y = 5, P = dw + 16; CONFERE(lume_escala_monta(&E, W, H, X, Y, dw, dh), "escala montada");
        std::vector<uint32_t> s1((size_t)W * H, 0xff336699u), p((size_t)P * (dh + 10), 0x01020304u), tudo; lume_escala_faz(&E, s1.data(), W, p.data(), P, 0, dw, 0, dh); bool cor = true, fora = true;
        for (int y = 0; y < dh + 10; y++) for (int x = 0; x < P; x++) { uint32_t v = p[(size_t)y * P + x]; if (x >= X && x < X + dw && y >= Y && y < Y + dh) cor &= v == 0xff336699u; else fora &= v == 0x01020304u; }
        CONFERE(cor, "uma cor só continua igual"); CONFERE(fora, "nada fora da área");
        for (int k = 0; k < 12; k++) {
            int x0 = dado(W - 2), y0 = dado(H - 2), x1 = x0 + 1 + dado(W - x0 - 1), y1 = y0 + 1 + dado(H - y0 - 1), a, b, u, v; if (k == 0) { x0 = y0 = 0; x1 = y1 = 1; } if (k == 1) { x0 = W - 1; x1 = W; y0 = H - 1; y1 = H; }
            for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) s1[(size_t)y * W + x] = 0xff000000u | (uint32_t)dado(1 << 24);
            lume_escala_trecho(x0, x1, W, dw, &a, &b); lume_escala_trecho(y0, y1, H, dh, &u, &v); lume_escala_faz(&E, s1.data(), W, p.data(), P, a, b, u, v);
        }
        tudo = p; lume_escala_faz(&E, s1.data(), W, tudo.data(), P, 0, dw, 0, dh); CONFERE(tudo == p, "pedaços iguais à imagem inteira");
    }
    if (falhas) return 1; printf("test_fluidez: ok\n"); return 0;
}
