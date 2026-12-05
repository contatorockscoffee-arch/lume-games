// Jogo que não abriu porque falta a BIOS: o emulador avisa no log (em inglês) e o Lume tem que dizer isso
// em português, com a pasta, em vez de só "não conseguiu abrir este arquivo". Linhas de log inventadas.
#include <stdio.h>
#include "lume_falta_bios.h"
int main(void) {
    const char* linhas[] = {
        "OS-7 BIOS missing. Accepted names: teste.rom; size 8192. Searched /data/lume/bios.\n",
        "Could not find BIOS file 'teste_bios.bin'\n",
        "bios not found, using HLE\n",
        "Loading BIOS from /data/lume/bios/teste.bin\n",      // só carregou: não falta nada
        "Game ROM is missing a header\n",                     // falta outra coisa, não a BIOS
        NULL};
    for (int i = 0; linhas[i]; i++) printf("%d", lume_log_falta_bios(linhas[i]));
    char m[256];
    lume_msg_falha(m, sizeof m, "Core Teste", 1); printf("\n%s\n", m);
    lume_msg_falha(m, sizeof m, "Core Teste", 0); printf("%s\n", m);
    return 0;
}
