// Cada jogo tem que começar com o emulador limpo: abre o mesmo core duas vezes, com e sem tirar da memória.
#include "lume_linux_modulos.h"
static int abre(const char* so, int* h) { *h = lume_mod_abrir(so); int (*f)(void); *(void**)&f = lume_mod_funcao(*h, "inventado_retro_api_version"); return f ? f() : -1; }
int main(int, char** v) {
    int h1, h2, h3;
    int a = abre(v[1], &h1), b = abre(v[1], &h2);          // sem tirar: o segundo herda
    int f1 = lume_mod_fechar(h1), f2 = lume_mod_fechar(h2);
    int c = abre(v[1], &h3);                               // saiu da memória: começa do zero
    printf("%d %d | %d %d | %d | %d %d\n", a, b, f1, f2, c, lume_mod_fechar(h1), lume_mod_funcao(h1, "retro_api_version") != nullptr);
}
