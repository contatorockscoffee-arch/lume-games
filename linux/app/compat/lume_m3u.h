// Bartop: leitor de listas de canais (M3U / M3U8 do IPTV). Só texto, sem rede: o teste (linux/tests/iptv) usa direto.
//
//   #EXTM3U
//   #EXTINF:-1 tvg-id="x" tvg-name="Canal" tvg-logo="http://.../logo.png" group-title="Notícias",Canal Teste 1
//   #EXTVLCOPT:http-user-agent=Algum/1.0        (opcional, vale para o próximo endereço)
//   #EXTVLCOPT:http-referrer=http://exemplo/    (opcional)
//   #EXTGRP:Notícias                             (opcional, grupo quando não há group-title)
//   http://example.com/canal1.m3u8
//
// Aceita BOM no começo, fim de linha CRLF, atributos sem aspas e linhas soltas sem #EXTINF.
#pragma once
#include <string>
#include <vector>

struct LumeCanal {
    std::string nome, grupo, logo, url, tvgId, tvgNome, agente, referer;
    double duracao = -1;
};

// Lê o texto inteiro (n bytes) e acrescenta os canais em `saida`. Devolve quantos achou (0 = não parece uma lista).
int lume_m3u_ler(const char* texto, size_t n, std::vector<LumeCanal>& saida);
// 1 = o começo tem #EXTM3U ou #EXTINF (página de erro, HTML ou arquivo qualquer não passa)
int lume_m3u_parece(const char* texto, size_t n);
// Grupo de quem não diz o grupo
static const char* const LUME_M3U_SEM_GRUPO = "Sem grupo";
