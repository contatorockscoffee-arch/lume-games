// Teste do extrator de .7z do PS4 (lume_7z.c). O workflow cria os .7z com o 7-Zip de verdade (vários métodos)
// e confere byte a byte o que saiu com os arquivos originais (dados inventados).
// Uso: test_7z ok <arquivo.7z> <pasta destino>          -> tem que extrair (código 0)
//      test_7z falha <arquivo.7z> <pasta> <trecho>      -> tem que recusar com mensagem que contém <trecho>
//      test_7z cancela <arquivo.7z> <pasta>             -> cancelar no meio para e não deixa arquivo pela metade
#include "../SDL2/lume_7z.c"
#include <stdio.h>
#include <string.h>

static int progressoChamado = 0;
static long long ultimoFeito = -1, ultimoTotal = -1;
static void progresso(long long feito, long long total, const char* nome, void* u) { (void)nome; (void)u; progressoChamado++; ultimoFeito = feito; ultimoTotal = total; }
static volatile int cancelar = 0;
static void progressoCancela(long long feito, long long total, const char* nome, void* u) { (void)nome; (void)u; (void)total; if (feito > 0) cancelar = 1; }

int main(int argc, char** argv) {
    if (argc < 4) { printf("uso: test_7z ok|falha|cancela arquivo.7z destino [trecho]\n"); return 2; }
    char why[300], principal[900];
    if (!strcmp(argv[1], "ok")) {
        long long total = 0; char w2[300];
        int nl = lume_7z_list(argv[2], &total, w2, sizeof w2);
        LumeExtrair o; memset(&o, 0, sizeof o); o.progress = progresso;
        int n = lume_7z_all(argv[2], argv[3], &o, principal, sizeof principal, why, sizeof why);
        printf("%s: %d arquivos (lista: %d, %lld bytes), principal=%s %s\n", argv[2], n, nl, total, principal, why);
        if (n <= 0) { printf("FALHOU: não extraiu (%s)\n", why); return 1; }
        if (nl <= 0) { printf("FALHOU: lista (%s)\n", w2); return 1; }
        if (!progressoChamado || ultimoFeito != ultimoTotal || ultimoTotal != total) { printf("FALHOU: progresso final %lld de %lld (total %lld)\n", ultimoFeito, ultimoTotal, total); return 1; }
        if (!principal[0]) { printf("FALHOU: sem arquivo principal\n"); return 1; }
        return 0;
    }
    if (!strcmp(argv[1], "falha")) {
        if (argc < 5) return 2;
        int n = lume_7z_all(argv[2], argv[3], NULL, principal, sizeof principal, why, sizeof why);
        printf("%s: %d (%s)\n", argv[2], n, why);
        if (n != -1) { printf("FALHOU: devia recusar\n"); return 1; }
        if (!strstr(why, argv[4])) { printf("FALHOU: mensagem sem \"%s\"\n", argv[4]); return 1; }
        return 0;
    }
    if (!strcmp(argv[1], "cancela")) {
        LumeExtrair o; memset(&o, 0, sizeof o); o.progress = progressoCancela; o.cancel = &cancelar;
        int n = lume_7z_all(argv[2], argv[3], &o, principal, sizeof principal, why, sizeof why);
        printf("%s: %d (%s)\n", argv[2], n, why);
        if (n != -1 || !strstr(why, "Cancelado")) { printf("FALHOU: não cancelou\n"); return 1; }
        return 0;
    }
    return 2;
}
