// Bartop: do catálogo oficial (publicado pelo dono no desktop) só a lista de ROMs é baixada.
// Compilado duas vezes: com -DLUME_LINUX (Bartop) e sem (PS4), para conferir que o PS4 não mudou.
#include "lume_oficial.h"
#include <stdio.h>
int main(void) {
    for (int i = 0; i < LUME_OFICIAL_N; i++) printf("%s%s", i ? "," : "", LUME_OFICIAL_LISTAS[i].nome);
    printf("\n");
    return 0;
}
