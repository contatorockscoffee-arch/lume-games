// ROMs com o mesmo nome e o mesmo console viram um card só, com as opções de download nos detalhes (como na Loja de PKG e
// no desktop). Antes cada arquivo era um card, com o mesmo nome e a mesma capa. Jogos, consoles e links inventados.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "lume_core.h"
void* lume_alloc(size_t n) { return calloc(1, n); }
void lume_free(void* p) { free(p); }
static void aperta(int b) { lume_tick(200); lume_button(b, 1); lume_button(b, 0); }
// Número do arquivo (https://example.com/N.tsa) que o botão mandaria baixar ou jogar; 0 = nada.
static int pedido(int botao, int* acao = nullptr) {
    int g = -1, a, n = 0; while (lume_take_action(&g)) {}
    aperta(botao);
    while ((a = lume_take_action(&g)) != 0) if (a == LUME_ACT_DOWNLOAD || a == LUME_ACT_PLAY) { n = atoi(lume_game_pkg_url(g) + 20); if (acao) *acao = a; }
    return n;
}
// A capa inventada (toda vermelha) está na janela de detalhes? Atrás da janela a tela escurece, então só a da janela tem a cor cheia.
static const char* capa() {
    for (int i = 0; i < 10; i++) { lume_tick(100); lume_render(); }
    const uint32_t* f = lume_render(); int n = 0; for (int i = 0; i < 1920 * 1080; i++) n += (f[i] & 0xffffff) == 0xff0000; return n > 20000 ? "sim" : "nao";
}
int main(void) {
    lume_init(1920, 1080);
    lume_register_system(0, "Console Teste A", "CONSOLE TESTE A", "TSTA", 0x3366ff, "Core Teste A", "testa");
    lume_register_system(1, "Console Teste B", "CONSOLE TESTE B", "TSTB", 0xff6633, "Core Teste B", "testb");
    const char* lista = R"J({"DATA":{
        "https://example.com/1.tsa":{"name":"Alfa Teste, The (USA)","console":"testa"},
        "https://example.com/2.tsa":{"name":"The Alfa Teste (Japan) [!].zip","console":"testa"},
        "https://example.com/3.tsa":{"name":"Álfa - Teste (Europe) (Rev 1)","console":"testa"},
        "https://example.com/4.tsa":{"name":"Alfa Teste 2","console":"testa"},
        "https://example.com/5.tsa":{"name":"テスト一","console":"testa"},
        "https://example.com/6.tsa":{"name":"テスト二","console":"testa"},
        "https://example.com/7.tsa":{"name":"Beta Teste (Disc 1)","console":"testa"},
        "https://example.com/8.tsa":{"name":"Beta Teste (Disc 2)","console":"testa"},
        "https://example.com/9.tsb":{"name":"Alfa Teste","console":"testb"}}})J";
    lume_begin_catalog(); lume_add_feed(lista, (int)strlen(lista), LUME_FEED_ROMS); lume_end_catalog();
    const char renovado[] = R"J({"version":1,"items":[{"id":"CUSA00001","title":"Jogo sintético","url":"https://novo.test/pkg"}]})J";
    char url[200] = "";
    if (!lume_feed_find_url(renovado, (int)strlen(renovado), "CUSA00001", "Jogo sintético", "https://antigo.test/pkg", url, sizeof url) || strcmp(url, "https://novo.test/pkg")) {
        fprintf(stderr, "falha: renovação de URL pelo código do título\n"); return 1;
    }
    {   // 2.6.4: ROM com link vencido: a lista de ROMs nova traz o link novo; acha pelo nome do arquivo, sem pegar outra região
        const char romNova[] = R"J({"DATA":{
            "https://example.com/novo-1.tsa":{"name":"Alfa Teste, The (USA)","console":"testa"},
            "https://example.com/novo-2.tsa":{"name":"The Alfa Teste (Japan) [!].zip","console":"testa"}}})J";
        char u[200] = "";
        if (!lume_feed_find_url(romNova, (int)strlen(romNova), "", "The Alfa Teste (Japan) [!].zip", "https://example.com/2.tsa", u, sizeof u) || strcmp(u, "https://example.com/novo-2.tsa")) {
            fprintf(stderr, "falha: renovação do link da ROM pela lista de ROMs (%s)\n", u); return 1;
        }
    }
    lume_set_system_count(0, 0); lume_set_system_count(1, 0);
    aperta(LB_R1); aperta(LB_UP); aperta(LB_UP); for (int i = 0; i < 3; i++) aperta(LB_RIGHT); aperta(LB_DOWN); aperta(LB_CROSS);   // Loja, seção ROMs, primeiro console
    // anda pela grade do console A: quantos cards diferentes
    int visto[10] = {0}, cards = 0;
    for (int i = 0; i < 6; i++) {   // os cards cabem na primeira fileira
        int n = pedido(LB_TRIANGLE);
        if (n > 0 && n < 10 && !visto[n]) { visto[n] = 1; cards++; }
        aperta(LB_RIGHT);
    }
    printf("cards=%d\n", cards);
    for (int i = 0; i < 12; i++) aperta(LB_LEFT);
    // volta ao começo, acha o card do Alfa e abre os detalhes
    for (int i = 0; i < 12 && pedido(LB_TRIANGLE) > 3; i++) aperta(LB_RIGHT);
    static uint32_t vermelha[LUME_POSTER_W * LUME_POSTER_H]; for (uint32_t& p : vermelha) p = 0xffff0000;
    lume_set_cover_poster(lume_find_game_by_url("https://example.com/1.tsa"), vermelha, LUME_POSTER_W, LUME_POSTER_H);
    aperta(LB_CROSS);
    printf("capa=%s", capa()); aperta(LB_DOWN); printf(" %s\n", capa()); aperta(LB_UP);   // a segunda opção mostra a capa do card
    printf("opcoes=%d", pedido(LB_TRIANGLE));
    for (int i = 0; i < 3; i++) { aperta(LB_DOWN); printf(" %d", pedido(LB_TRIANGLE)); }
    printf("\n");
    aperta(LB_CIRCLE);
    // a segunda opção foi baixada: o card passa a ser ela, e o botão joga em vez de baixar outra
    lume_dl_set(lume_find_game_by_url("https://example.com/2.tsa"), LUME_DL_DONE, 1, 0, 0, 1, "");
    int a = 0, n = pedido(LB_TRIANGLE, &a);
    printf("baixada=%d%s\n", n, a == LUME_ACT_PLAY ? " joga" : " baixa");
    return 0;
}
