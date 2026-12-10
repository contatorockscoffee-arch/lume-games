// Modo TV: o que o controle vira no navegador (linux/tools/lume_tv_mapa.h), com estados inventados.
#include "lume_tv_mapa.h"
#include <stdio.h>
static int falhas = 0;
#define CONFERE(c, m) do { if (c) printf("ok: %s\n", m); else { printf("FALHOU: %s\n", m); falhas++; } } while (0)
static TvSaida passo(TvMapa* m, uint32_t bot, int lx, int ly, int ry, int r2) { TvEstado e = {bot, lx, ly, 0, ry, r2}; TvSaida s; tv_passo(m, &e, &s); return s; }
#define B(x) (1u << (x))
int main(void) {
    TvMapa m = {tv_modo("mouse"), 0, 0, 0, 0}; TvSaida s;
    s = passo(&m, 0, 0, 0, 0, 0); CONFERE(!s.sair && !s.dx && !s.dy, "parado: nada acontece");
    s = passo(&m, 0, 4000, -4000, 0, 0); CONFERE(!s.dx && !s.dy, "analógico quase no centro não mexe o ponteiro (zona morta)");
    s = passo(&m, 0, 32767, 0, 0, 0); int dev = s.dx; CONFERE(dev > 5 && !s.dy, "analógico para a direita move o ponteiro");
    s = passo(&m, 0, 32767, 0, 0, 32767); CONFERE(s.dx > dev * 2, "R2 apertado deixa o ponteiro mais rápido");
    s = passo(&m, B(TVB_A), 0, 0, 0, 0); CONFERE(s.muda[TK_CLIQUE] == 1, "X aperta o clique");
    s = passo(&m, B(TVB_A), 0, 0, 0, 0); CONFERE(s.muda[TK_CLIQUE] == 0, "segurar X não repete o clique");
    s = passo(&m, 0, 0, 0, 0, 0); CONFERE(s.muda[TK_CLIQUE] == -1, "soltar X solta o clique");
    s = passo(&m, B(TVB_B) | B(TVB_X) | B(TVB_Y), 0, 0, 0, 0); CONFERE(s.muda[TK_ESC] == 1 && s.muda[TK_ESPACO] == 1 && s.muda[TK_F] == 1, "Bola = Esc, Quadrado = espaço, Triângulo = F");
    passo(&m, 0, 0, 0, 0, 0);
    s = passo(&m, B(TVB_L1), 0, 0, 0, 0); CONFERE(s.muda[TK_VOLTAR] == 1, "L1 volta a página"); passo(&m, 0, 0, 0, 0, 0);
    int roda = 0; for (int i = 0; i < 20; i++) roda += passo(&m, 0, 0, 0, -32767, 0).roda; CONFERE(roda > 0, "analógico direito para cima rola a página");
    s = passo(&m, B(TVB_GUIDE), 0, 0, 0, 0); CONFERE(s.sair, "PS volta ao Lume");
    passo(&m, 0, 0, 0, 0, 0);
    s = passo(&m, B(TVB_BACK) | B(TVB_START), 0, 0, 0, 0); CONFERE(s.sair && s.muda[TK_ENTER] == 0, "Select + Start volta ao Lume (sem apertar Enter)");
    passo(&m, 0, 0, 0, 0, 0);
    s = passo(&m, B(TVB_START), 0, 0, 0, 0); CONFERE(!s.sair && s.muda[TK_ENTER] == 1, "só Start é Enter");

    TvMapa t = {tv_modo("tv"), 0, 0, 0, 0};
    s = passo(&t, B(TVB_A), 0, 0, 0, 0); CONFERE(s.muda[TK_ENTER] == 1 && s.muda[TK_CLIQUE] == 0, "modo TV (YouTube): X é Enter");
    passo(&t, 0, 0, 0, 0, 0);
    s = passo(&t, 0, 0, 30000, 0, 0); CONFERE(s.muda[TK_BAIXO] == 1 && !s.dy, "modo TV: analógico vira seta, sem ponteiro");
    s = passo(&t, 0, 0, 0, 0, 0); CONFERE(s.muda[TK_BAIXO] == -1, "modo TV: soltar o analógico solta a seta");
    s = passo(&t, B(TVB_B), 0, 0, 0, 0); CONFERE(s.muda[TK_ESC] == 1, "modo TV: Bola volta (Esc)");

    TvMapa z = {tv_modo("sair"), 0, 0, 0, 0};
    s = passo(&z, B(TVB_A) | B(TVB_DIR), 32767, 0, 0, 0); CONFERE(!s.dx && !s.muda[TK_CLIQUE] && !s.muda[TK_DIR], "espelhamento: o controle não mexe em nada");
    s = passo(&z, B(TVB_GUIDE), 0, 0, 0, 0); CONFERE(s.sair, "espelhamento: PS volta ao Lume");
    printf(falhas ? "%d falha(s)\n" : "controle do Modo TV: tudo certo\n", falhas);
    return falhas ? 1 : 0;
}
