// Teste da fila de PKG (2.4.7) no PC, com dados inventados.
// Compilar: clang ps4/tests/test_fila_pkg.c -I ps4/SDL2 -o test_fila_pkg && ./test_fila_pkg <pasta-temporaria>
#include "lume_dlguard.h"
#include <stdlib.h>

static int falhas = 0;
#define CONFERE(c, msg) do { if (!(c)) { printf("FALHOU: %s\n", msg); falhas++; } } while (0)

int main(int argc, char** argv) {
    const char* dir = argc > 1 ? argv[1] : ".";

    // 1) item baixando ou instalando não volta para a fila
    CONFERE(!lume_dl_requeue_allowed(1, 0), "Baixar num item que está baixando não pode recolocá-lo na fila");
    CONFERE(!lume_dl_requeue_allowed(0, 1), "Baixar num item instalando não pode recolocá-lo na fila");
    CONFERE(lume_dl_requeue_allowed(0, 0), "item falho/pausado pode voltar para a fila");

    // 2) duas entradas do mesmo jogo (mesmo arquivo) não baixam juntas
    const char* files[3] = {"Jogo_Teste_CUSA90001.pkg", "Outro_CUSA90002.pkg", "Jogo_Teste_CUSA90001.pkg"};
    int active[3] = {1, 1, 0};
    CONFERE(lume_dl_file_in_use(files[2], 2, files, active, 3), "segundo item do mesmo arquivo tem que esperar o primeiro");
    CONFERE(!lume_dl_file_in_use(files[0], 0, files, active, 3), "o próprio item não conta como conflito");
    active[0] = 0;
    CONFERE(!lume_dl_file_in_use(files[2], 2, files, active, 3), "quando o primeiro para, o segundo pode começar");

    // 3) o parcial fica preso à fonte que o começou
    char part[400], url[1100];
    snprintf(part, sizeof part, "%s/Jogo_Teste_CUSA90001.pkg.part", dir);
    lume_src_forget(part);
    const char* a = "https://example.com/fonte-a/Jogo%20Teste%20CUSA90001.pkg";
    const char* b = "https://example.org/fonte-b/jogo-teste.pkg";
    CONFERE(lume_src_choose(part, 0, a, url, sizeof url) == 0 && !strcmp(url, a), "sem parcial usa a fonte da fila");
    CONFERE(lume_src_choose(part, 1, b, url, sizeof url) == 1 && !strcmp(url, a), "com parcial, retoma na fonte que começou (não mistura arquivos)");
    lume_src_forget(part);
    CONFERE(lume_src_choose(part, 1, b, url, sizeof url) == 0 && !strcmp(url, b), "parcial antigo sem fonte gravada adota a da fila");
    CONFERE(lume_src_read(part, url, sizeof url) && !strcmp(url, b), "e grava a fonte para as próximas tentativas");
    lume_src_forget(part);

    if (falhas) { printf("test_fila_pkg: %d falha(s)\n", falhas); return 1; }
    printf("test_fila_pkg: ok\n");
    return 0;
}
