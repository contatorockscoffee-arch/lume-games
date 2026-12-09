// Trocar a lista com o app aberto: a memória não cresce, cards juntados no Desktop ficam juntos e um console desconhecido é contado.
// Itens inventados. Só usa funções que já existiam, para rodar também com a versão antiga do lume_core.cpp.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <string>
#include "lume_core.h"
static long long vivo = 0;
void* lume_alloc(size_t n) { size_t* p = (size_t*)calloc(1, n + 16); *p = n; vivo += (long long)n; return p + 2; }
void lume_free(void* q) { if (!q) return; size_t* p = (size_t*)q - 2; vivo -= (long long)*p; free(p); }
static int aperta(int b) { lume_tick(200); lume_button(b, 1); lume_button(b, 0); int g = -1, a, r = -1; while ((a = lume_take_action(&g)) != 0) if (a == LUME_ACT_DOWNLOAD) r = g; return r; }
int main() {
    lume_init(1920, 1080); lume_register_system(0, "Console Teste", "CONSOLE TESTE", "TST", 0x3366ff, "Core", "tst");
    std::string j = "{\"DATA\":{";
    for (int i = 0; i < 3000; i++) { char b[300]; snprintf(b, sizeof b, "%s\"https://example.com/%d.pkg\":{\"name\":\"Jogo Teste %d\",\"title_id\":\"CUSA9%04d\",\"cover_url\":\"https://example.com/%d.png\"}", i ? "," : "", i, i, i, i); j += b; }
    j += "}}";
    long long depois[6];
    for (int v = 0; v < 6; v++) { lume_begin_catalog(); lume_add_feed(j.c_str(), (int)j.size(), LUME_FEED_GAMES); lume_end_catalog(); depois[v] = vivo; }
    printf("memoria=%s\n", depois[5] - depois[2] < 100000 ? "estavel" : "cresce");
    const char* g = "{\"DATA\":{\"https://example.com/a.pkg\":{\"name\":\"Alfa\",\"title_id\":\"CUSA90001\",\"group\":\"g1\"},\"https://example.com/b.pkg\":{\"name\":\"Beta\",\"title_id\":\"CUSA90002\",\"group\":\"g1\"},\"https://example.com/c.pkg\":{\"name\":\"Gama\",\"title_id\":\"CUSA90003\"}}}";
    lume_begin_catalog(); lume_add_feed(g, (int)strlen(g), LUME_FEED_GAMES); lume_end_catalog();
    aperta(LB_TRIANGLE);   // em Jogos, ainda sem nenhum, leva para a Loja
    int visto[3] = {0}, cards = 0; for (int i = 0; i < 4; i++) { int k = aperta(LB_TRIANGLE); if (k >= 0 && k < 3 && !visto[k]) { visto[k] = 1; cards++; } aperta(LB_RIGHT); }
    printf("cards=%d\n", cards);
}
