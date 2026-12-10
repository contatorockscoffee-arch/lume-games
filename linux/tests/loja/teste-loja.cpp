// Loja do Bartop: mostra as ROMs publicadas pelo dono, mesmo de um console sem nenhum jogo baixado. Antes mostrava só os
// baixados. Terminar um download não troca o console nem o jogo escolhido, e os detalhes são os do jogo marcado.
// Consoles, jogos e links inventados.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "lume_core.h"
void* lume_alloc(size_t n) { return calloc(1, n); }
void lume_free(void* p) { free(p); }
static void aperta(int b) { lume_tick(200); lume_button(b, 1); lume_button(b, 0); }   // 0,2 s entre os toques
// Jogo da ação principal (Baixar ou Jogar) de quem está marcado. O pedido fica sem resposta: nada baixa.
static void mostra(const char* caso, int botao) {
    int g = -1, a; while (lume_take_action(&g)) {}
    aperta(botao);
    const char* t = "nada"; while ((a = lume_take_action(&g)) != 0) if (a == LUME_ACT_DOWNLOAD || a == LUME_ACT_PLAY) t = lume_game_title(g);
    printf("%s=%s\n", caso, t);
}
int main(void) {
    lume_init(1920, 1080);
    lume_register_system(0, "Console Teste A", "CONSOLE TESTE A", "TSTA", 0x3366ff, "Core Teste A", "testa");
    lume_register_system(1, "Console Teste B", "CONSOLE TESTE B", "TSTB", 0xff6633, "Core Teste B", "testb");
    const char* lista = R"({"DATA":{"https://example.com/a1.tsa":{"name":"Teste A1","console":"testa"},"https://example.com/a2.tsa":{"name":"Teste A2","console":"testa"},
        "https://example.com/b1.tsb":{"name":"Teste B1","console":"testb"},"https://example.com/b2.tsb":{"name":"Teste B2","console":"testb"},"https://example.com/b3.tsb":{"name":"Teste B3","console":"testb"}}})";
    lume_begin_catalog(); lume_add_feed(lista, (int)strlen(lista), LUME_FEED_ROMS); lume_end_catalog();
    lume_set_system_count(0, 0); lume_set_system_count(1, 0);   // nada baixado
    aperta(LB_R1);   // de Jogos para a Loja
    mostra("abre", LB_TRIANGLE);
    aperta(LB_UP); aperta(LB_RIGHT); aperta(LB_CROSS); aperta(LB_RIGHT);   // segundo botão de console, segundo jogo
    mostra("outro console", LB_TRIANGLE);
    // um download terminou: o app conta de novo e relê o console
    lume_set_system_count(0, 9); lume_remove_roms();
    int g = lume_add_rom(0, "Baixado A", "/x/a.tsa", 1, "", "", "", 0, "", "");
    lume_console_loaded(0); lume_library_updated();
    mostra("depois do download", LB_TRIANGLE);
    // Emuladores: abre o console e, nas opções do jogo baixado (Triângulo), os detalhes
    aperta(LB_R1); aperta(LB_R1); aperta(LB_CROSS); lume_console_loaded(0);   // Loja -> TV ao vivo -> Emuladores
    aperta(LB_TRIANGLE); aperta(LB_DOWN); aperta(LB_CROSS); mostra("detalhes", LB_CROSS);
    return g < 0;
}
