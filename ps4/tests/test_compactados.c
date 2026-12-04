// Teste da Loja de compactados do PS4 (2.5.0): seção própria, nome do arquivo e formato. Dados inventados.
// clang ps4/tests/test_compactados.c -I ps4/SDL2
#include <stdio.h>
#include <string.h>
#include "lume_compactados.h"
#include "lume_core.h"
#include "lume_oficial.h"

static int falhas = 0;
#define CONFERE(c, msg) do { if (!(c)) { printf("FALHOU: %s\n", msg); falhas++; } else printf("ok  %s\n", msg); } while (0)

int main(void) {
    char o[400];
    lume_comp_nome("Jogo Teste CUSA99999.7z", "magnet:?xt=urn:btih:0000000000000000000000000000000000000000", o, sizeof o);
    CONFERE(!strcmp(o, "lume-compactados/Jogo Teste CUSA99999.7z"), "usa o nome da lista dentro de lume-compactados/");
    lume_comp_nome("", "https://example.com/pasta/Jogo%20Teste.zip?token=1#x", o, sizeof o);
    CONFERE(!strcmp(o, "lume-compactados/Jogo_20Teste.zip"), "sem nome: fim do link, sem ?query nem #");
    lume_comp_nome("../../system/x.7z", "", o, sizeof o);
    CONFERE(!strcmp(o, "lume-compactados/.._.._system_x.7z") && !strstr(o + 17, "/"), "nunca sobe de pasta nem cria subpasta");
    lume_comp_nome("..", "", o, sizeof o);
    CONFERE(!strcmp(o, "lume-compactados/compactado"), "nome '..' vira 'compactado'");
    lume_comp_nome(NULL, "https://example.com/", o, sizeof o);
    CONFERE(!strcmp(o, "lume-compactados/compactado"), "link sem nome vira 'compactado'");
    lume_comp_nome("a:b*c?d\"e<f>g|h\\i.7z", "", o, sizeof o);
    CONFERE(!strcmp(o, "lume-compactados/a_b_c_d_e_f_g_h_i.7z"), "tira caracteres que o sistema não aceita");

    CONFERE(lume_comp_eh("lume-compactados/Jogo Teste.7z"), "item que ainda é compactado");
    CONFERE(!lume_comp_eh("Jogo_Teste_CUSA99999.pkg"), "depois de extrair vira PKG comum");
    CONFERE(!lume_comp_eh("lume-compactadosX.pkg"), "prefixo parecido não conta");
    CONFERE(!lume_comp_eh("/data/lume/roms/snes/x.zip"), "ROM não é compactado");

    const unsigned char z7[6] = {'7', 'z', 0xBC, 0xAF, 0x27, 0x1C}, zip[6] = {'P', 'K', 3, 4, 20, 0};
    const unsigned char rar[6] = {'R', 'a', 'r', '!', 0x1A, 7}, html[6] = {'<', '!', 'D', 'O', 'C', 'T'};
    CONFERE(lume_comp_formato(z7, 6) == 1, ".7z pelos bytes");
    CONFERE(lume_comp_formato(zip, 6) == 2, ".zip pelos bytes");
    CONFERE(lume_comp_formato(rar, 6) == 0, ".rar não (o PS4 não abre)");
    CONFERE(lume_comp_formato(html, 6) == 0, "página de erro não");
    CONFERE(lume_comp_formato(z7, 3) == 0, "arquivo curto não");

    CONFERE(LUME_FEED_COMP != LUME_FEED_ROMS && LUME_FEED_COMP != LUME_FEED_GAMES, "lista própria para compactados");
    int achou = 0;
    for (int i = 0; i < LUME_OFICIAL_N; i++) if (!strcmp(LUME_OFICIAL_LISTAS[i].nome, "compactados")) achou = LUME_OFICIAL_LISTAS[i].kind == LUME_FEED_COMP;
    CONFERE(achou, "lista oficial 'compactados' entra como LUME_FEED_COMP");
    CONFERE(LUME_GAME_CAP >= 100000, "a Loja aceita mais de 100 mil itens (antes travava em 16384)");

    if (falhas) { printf("%d falha(s)\n", falhas); return 1; }
    printf("test_compactados: ok\n");
    return 0;
}
