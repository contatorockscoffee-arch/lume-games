// Teste do catálogo oficial no PS4 (lume_oficial.h): mesma regra do desktop (catalogo-oficial.js).
#include "lume_oficial.h"
#include <stdio.h>

static int falhas = 0;
#define CONFERE(c, msg) do { if (!(c)) { printf("FALHOU: %s\n", msg); falhas++; } } while (0)
#define V(s) lume_oficial_versao(s, (int)strlen(s))

int main(void) {
    CONFERE(V("{\"versao\":0,\"listas\":[\"jogos\"]}") == 0, "versão 0");
    CONFERE(V("{\"versao\": 12 }") == 12, "espaços");
    CONFERE(V("{\n  \"listas\":[],\n  \"versao\"\t:\r\n 7\n}") == 7, "quebras de linha e outra chave antes");
    CONFERE(V("{\"versao\":\"3\"}") == -1, "texto não é versão");
    CONFERE(V("{\"versao\":-2}") == -1, "negativa");
    CONFERE(V("{\"outra\":1}") == -1, "sem a chave");
    CONFERE(V("<html>erro</html>") == -1, "página de erro");
    CONFERE(V("{\"versao\":99999999999}") == -1, "número absurdo");
    CONFERE(lume_oficial_versao("{\"versao\":5}", 9) == -1, "JSON cortado no meio");
    CONFERE(lume_oficial_versao(0, 0) == -1, "nada");

    char a[40]; lume_oficial_arquivo("atualizacoes", a, sizeof a);
    CONFERE(strcmp(a, "oficial-atualizacoes.json") == 0, "nome do arquivo");
    char curto[10]; lume_oficial_arquivo("atualizacoes", curto, sizeof curto);
    CONFERE(strlen(curto) == 9, "não passa do tamanho");

    CONFERE(lume_oficial_decide(-1, 4) == 0, "sem internet: continua com o oficial guardado");
    CONFERE(lume_oficial_decide(-1, 0) == 0, "sem internet e nunca recebeu: listas de antes");
    CONFERE(lume_oficial_decide(0, 0) == 0, "nada publicado: listas de antes");
    CONFERE(lume_oficial_decide(0, 3) == 2, "servidor voltou a 0: apaga a marca");
    CONFERE(lume_oficial_decide(1, 0) == 1, "primeira publicação (ou Loja zerada): baixa e marca");
    CONFERE(lume_oficial_decide(6, 6) == 1, "mesma versão: baixa de novo (pequeno)");

    int temRoms = 0, temCompactados = 0;
    for (int i = 0; i < LUME_OFICIAL_N; i++) {
        if (strcmp(LUME_OFICIAL_LISTAS[i].nome, "roms") == 0 && LUME_OFICIAL_LISTAS[i].kind == LUME_FEED_ROMS) temRoms = 1;
        if (strcmp(LUME_OFICIAL_LISTAS[i].nome, "compactados") == 0 && LUME_OFICIAL_LISTAS[i].kind == LUME_FEED_COMP) temCompactados = 1;
    }
    CONFERE(temRoms, "ROMs vão para a fila de ROMs");
    CONFERE(temCompactados, "2.5.0: compactados vão para a Loja de compactados");
    CONFERE(LUME_OFICIAL_N == 11, "as 11 listas do servidor (cloud/catalogo.js FEEDS_PS4)");

    if (falhas) { printf("%d falha(s)\n", falhas); return 1; }
    printf("test_oficial: ok\n");
    return 0;
}
