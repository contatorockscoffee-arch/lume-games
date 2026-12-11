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

// Tipo de cada item (o mesmo critério do Lume Desktop, desktop/app/tv-m3u.js): pelo caminho do endereço
//   /series/ -> episódio; /movie/, /movies/, /vod/ -> filme; /live/ -> ao vivo;
//   senão, arquivo de vídeo (.mp4 .mkv .avi .m4v .mov .webm .wmv) -> episódio se o nome tem S01 E02, senão filme;
//   o resto (endereço sem extensão, .ts, .m3u8) -> ao vivo.
enum { LUME_M3U_AO_VIVO = 0, LUME_M3U_FILME = 1, LUME_M3U_EPISODIO = 2 };

struct LumeCanal {
    std::string nome, grupo, logo, url, tvgId, tvgNome, agente, referer;
    std::string serie;              // episódio: nome da série (sem o S01 E02); vazio nos outros
    double duracao = -1;
    int tipo = LUME_M3U_AO_VIVO, temporada = 0, episodio = 0;   // episódio sem S01 E02: temporada 1, episódio 0 (vale a ordem da lista)
};

// Lê o texto inteiro (n bytes) e acrescenta os canais em `saida`. Devolve quantos achou (0 = não parece uma lista).
int lume_m3u_ler(const char* texto, size_t n, std::vector<LumeCanal>& saida);
// 1 = o começo tem #EXTM3U ou #EXTINF (página de erro, HTML ou arquivo qualquer não passa)
int lume_m3u_parece(const char* texto, size_t n);
int lume_m3u_tipo(const std::string& url, const std::string& nome);
// "Nome da Série S01 E02 ..." -> serie "Nome da Série", 1, 2 (1 = achou o S..E..; 0 = serie fica o nome inteiro, 1, 0)
int lume_m3u_episodio(const std::string& nome, std::string& serie, int& temporada, int& episodio);
// Grupo de quem não diz o grupo
static const char* const LUME_M3U_SEM_GRUPO = "Sem grupo";
