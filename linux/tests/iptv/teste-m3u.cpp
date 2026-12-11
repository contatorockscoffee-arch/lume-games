// Teste do leitor de listas M3U do Bartop (linux/app/compat/lume_m3u.cpp), só com listas inventadas.
//   g++ -std=gnu++17 -I linux/app/compat linux/tests/iptv/teste-m3u.cpp linux/app/compat/lume_m3u.cpp && ./a.out
#include "lume_m3u.h"
#include <stdio.h>
#include <string.h>

static int falhas = 0;
static void confere(bool ok, const char* o) { printf("%s: %s\n", ok ? "ok" : "FALHOU", o); if (!ok) falhas++; }
static bool igual(const std::string& a, const char* b) { return a == b; }

int main() {
    // 1) lista completa, com BOM e CRLF, atributos com e sem aspas, vírgula dentro das aspas
    const char* l1 =
        "\xEF\xBB\xBF#EXTM3U x-tvg-url=\"http://example.com/guia.xml\"\r\n"
        "#EXTINF:-1 tvg-id=\"teste1.br\" tvg-name=\"Canal Teste 1\" tvg-logo=\"http://example.com/logo1.png\" group-title=\"Notícias, Brasil\",Canal Teste 1 HD\r\n"
        "http://example.com/canal1.m3u8\r\n"
        "\r\n"
        "#EXTINF:0 tvg-id=teste2 group-title=Esportes,Canal Teste 2\r\n"
        "#EXTVLCOPT:http-user-agent=AgenteTeste/1.0\r\n"
        "#EXTVLCOPT:http-referrer=http://example.com/\r\n"
        "http://example.com/canal2.ts\r\n"
        "#EXTVLCOPT:http-user-agent=Antes/2.0\r\n"
        "#EXTINF:-1,Canal Teste 3\r\n"
        "#EXTGRP:Filmes\r\n"
        "http://example.com/c3/index.m3u8?token=abc\r\n"
        "#EXTINF:-1 tvg-name=\"Só tvg-name\",\r\n"
        "http://example.com/c4.ts\r\n"
        "http://example.com/pasta/canal-solto.m3u8\r\n";
    std::vector<LumeCanal> v; int n = lume_m3u_ler(l1, strlen(l1), v);
    confere(n == 5 && v.size() == 5, "cinco canais na lista com BOM e CRLF");
    if (v.size() == 5) {
        confere(igual(v[0].nome, "Canal Teste 1 HD") && igual(v[0].grupo, "Notícias, Brasil"), "nome depois da vírgula; vírgula dentro das aspas do grupo");
        confere(igual(v[0].tvgId, "teste1.br") && igual(v[0].tvgNome, "Canal Teste 1") && igual(v[0].logo, "http://example.com/logo1.png"), "tvg-id, tvg-name e tvg-logo");
        confere(v[0].duracao == -1 && v[1].duracao == 0, "duração do #EXTINF");
        confere(igual(v[0].url, "http://example.com/canal1.m3u8"), "endereço sem o \\r do fim");
        confere(igual(v[1].grupo, "Esportes") && igual(v[1].tvgId, "teste2"), "atributos sem aspas");
        confere(igual(v[1].agente, "AgenteTeste/1.0") && igual(v[1].referer, "http://example.com/"), "#EXTVLCOPT user-agent e referrer depois do #EXTINF");
        confere(igual(v[2].agente, "Antes/2.0") && igual(v[2].grupo, "Filmes"), "#EXTVLCOPT antes do #EXTINF e grupo pelo #EXTGRP");
        confere(v[0].agente.empty() && v[3].agente.empty(), "a opção vale só para o canal seguinte");
        confere(igual(v[3].nome, "Só tvg-name"), "sem nome depois da vírgula: usa o tvg-name");
        confere(igual(v[3].grupo, LUME_M3U_SEM_GRUPO), "sem grupo: Sem grupo");
        confere(igual(v[4].nome, "canal-solto") && igual(v[4].url, "http://example.com/pasta/canal-solto.m3u8"), "linha solta sem #EXTINF vira canal com o nome do arquivo");
    }

    // 2) só \n, sem #EXTM3U
    const char* l2 = "#EXTINF:-1 group-title=\"Grupo A\",Canal Teste 10\nhttp://example.com/10.ts\n#EXTINF:-1 group-title=\"Grupo B\",Canal Teste 11\nhttp://example.com/11.ts";
    std::vector<LumeCanal> v2; confere(lume_m3u_ler(l2, strlen(l2), v2) == 2 && igual(v2[1].url, "http://example.com/11.ts") && igual(v2[1].grupo, "Grupo B"), "fim de linha \\n e última linha sem quebra");

    // 3) texto que não é lista
    const char* l3 = "<html><body>Página de erro</body></html>";
    confere(!lume_m3u_parece(l3, strlen(l3)) && lume_m3u_parece(l1, strlen(l1)) && lume_m3u_parece(l2, strlen(l2)), "página de erro não passa por lista");
    std::vector<LumeCanal> v4; confere(lume_m3u_ler("", 0, v4) == 0 && lume_m3u_ler(nullptr, 0, v4) == 0, "texto vazio: nenhum canal");

    // 4) lista grande: 20 mil canais em pouco tempo e sem perder nenhum
    std::string g = "#EXTM3U\n"; char b[200];
    for (int i = 0; i < 20000; i++) { snprintf(b, sizeof b, "#EXTINF:-1 tvg-logo=\"http://example.com/l%d.png\" group-title=\"Grupo %d\",Canal Teste %d\nhttp://example.com/%d.ts\n", i, i % 40, i, i); g += b; }
    std::vector<LumeCanal> v5; confere(lume_m3u_ler(g.data(), g.size(), v5) == 20000 && igual(v5[19999].nome, "Canal Teste 19999") && igual(v5[19999].grupo, "Grupo 39"), "lista com 20 mil canais");

    printf(falhas ? "%d falha(s)\n" : "tudo certo\n", falhas);
    return falhas ? 1 : 0;
}
