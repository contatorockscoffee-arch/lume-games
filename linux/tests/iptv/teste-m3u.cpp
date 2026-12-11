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

    // 5) canal, filme e episódio (a mesma regra do Lume Desktop, desktop/app/tv-m3u.js)
    const char* l5 =
        "#EXTM3U\n"
        "#EXTINF:-1 group-title=\"Notícias\",Canal Teste 1\nhttp://example.com:8080/usuario/senha/101\n"
        "#EXTINF:-1 group-title=\"Notícias\",Canal Teste 2\nhttp://example.com/live/usuario/senha/102.ts\n"
        "#EXTINF:-1 group-title=\"Esportes\",Canal Teste 3\nhttps://example.com/canal3/index.m3u8?token=1\n"
        "#EXTINF:-1 tvg-logo=\"http://example.com/capa1.jpg\" group-title=\"Ação\",Filme Teste Um (2020)\nhttp://example.com:8080/movie/usuario/senha/201.mp4\n"
        "#EXTINF:-1 group-title=\"Drama\",Filme Teste Dois\nhttp://example.com/MOVIE/usuario/senha/202.mkv\n"
        "#EXTINF:-1 group-title=\"Drama\",Filme Teste Três\nhttp://example.com/vod/203.avi\n"
        "#EXTINF:-1 group-title=\"Avulsos\",Filme Solto\nhttp://example.com/arquivos/filme-solto.mp4?x=/series/\n"
        "#EXTINF:-1 group-title=\"Séries Teste\",Série Teste A S01 E01\nhttp://example.com:8080/series/usuario/senha/301.mp4\n"
        "#EXTINF:-1 group-title=\"Séries Teste\",Série Teste A S01E02 O Começo\nhttp://example.com:8080/series/usuario/senha/302.mkv\n"
        "#EXTINF:-1 group-title=\"Séries Teste\",Série Teste A - S2.E10\nhttp://example.com:8080/series/usuario/senha/303.mp4\n"
        "#EXTINF:-1 group-title=\"Séries Teste\",Novela Teste Capítulo 1\nhttp://example.com:8080/series/usuario/senha/304.mp4\n"
        "#EXTINF:-1 group-title=\"Avulsos\",Desenho Teste s03 e004\nhttp://example.com/arquivos/desenho.mp4\n"
        "#EXTINF:-1 group-title=\"Avulsos\",Documentário S2024E1\nhttp://example.com/arquivos/doc.mp4\n";
    std::vector<LumeCanal> v6; lume_m3u_ler(l5, strlen(l5), v6);
    confere(v6.size() == 13, "lista mista: 13 itens");
    if (v6.size() == 13) {
        confere(v6[0].tipo == LUME_M3U_AO_VIVO && v6[1].tipo == LUME_M3U_AO_VIVO && v6[2].tipo == LUME_M3U_AO_VIVO, "endereço sem extensão, /live/ e .m3u8: ao vivo");
        confere(v6[3].tipo == LUME_M3U_FILME && v6[4].tipo == LUME_M3U_FILME && v6[5].tipo == LUME_M3U_FILME, "/movie/ (maiúsculo também) e /vod/: filme");
        confere(v6[6].tipo == LUME_M3U_FILME, "arquivo .mp4 sem S01 E01: filme (o /series/ depois do ? não conta)");
        confere(v6[7].tipo == LUME_M3U_EPISODIO && igual(v6[7].serie, "Série Teste A") && v6[7].temporada == 1 && v6[7].episodio == 1, "S01 E01: série, temporada 1, episódio 1");
        confere(v6[8].tipo == LUME_M3U_EPISODIO && igual(v6[8].serie, "Série Teste A") && v6[8].temporada == 1 && v6[8].episodio == 2, "S01E02 junto e com nome depois");
        confere(igual(v6[9].serie, "Série Teste A") && v6[9].temporada == 2 && v6[9].episodio == 10, "\" - S2.E10\": o traço sai do nome da série");
        confere(v6[10].tipo == LUME_M3U_EPISODIO && igual(v6[10].serie, "Novela Teste Capítulo 1") && v6[10].temporada == 1 && v6[10].episodio == 0, "/series/ sem S01 E01: a série é o nome, temporada 1");
        confere(v6[11].tipo == LUME_M3U_EPISODIO && igual(v6[11].serie, "Desenho Teste") && v6[11].temporada == 3 && v6[11].episodio == 4, "arquivo .mp4 com s03 e004: episódio");
        confere(v6[12].tipo == LUME_M3U_FILME, "S2024E1 (ano com 4 dígitos) não é temporada");
        confere(v6[0].serie.empty() && v6[3].serie.empty(), "canal e filme não têm série");
    }
    { std::string s; int t = 0, e = 0;
      confere(lume_m3u_episodio("S01 E05", s, t, e) && igual(s, "S01 E05") && t == 1 && e == 5, "nome só com S01 E05: a série fica o nome inteiro");
      confere(!lume_m3u_episodio("Episódio 12345 S1 E12345", s, t, e) && t == 1 && e == 0, "E com 5 dígitos não conta"); }

    // 6) lista do tamanho de uma de verdade: 300 mil itens, quase todos episódios
    std::string gg = "#EXTM3U\n";
    for (int i = 0; i < 300000; i++) {
        if (i % 100 == 0) snprintf(b, sizeof b, "#EXTINF:-1 group-title=\"Canais\",Canal Teste %d\nhttp://example.com:8080/u/s/%d\n", i, i);
        else if (i % 10 == 0) snprintf(b, sizeof b, "#EXTINF:-1 group-title=\"Filmes\",Filme Teste %d\nhttp://example.com:8080/movie/u/s/%d.mp4\n", i, i);
        else snprintf(b, sizeof b, "#EXTINF:-1 group-title=\"Séries\",Série Teste %d S%02d E%02d\nhttp://example.com:8080/series/u/s/%d.mp4\n", i / 500, i % 7 + 1, i % 30 + 1, i);
        gg += b;
    }
    std::vector<LumeCanal> v7; int n7 = lume_m3u_ler(gg.data(), gg.size(), v7), nt[3] = {0, 0, 0}; for (const LumeCanal& k : v7) nt[k.tipo]++;
    confere(n7 == 300000 && nt[0] == 3000 && nt[1] == 27000 && nt[2] == 270000, "300 mil itens: 3 mil canais, 27 mil filmes, 270 mil episódios");

    printf(falhas ? "%d falha(s)\n" : "tudo certo\n", falhas);
    return falhas ? 1 : 0;
}
