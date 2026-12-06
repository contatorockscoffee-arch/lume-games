// Memory card de jogo com vários discos e gravação que aguenta desligar na tomada (lume_saves.h). Jogos inventados.
#include <stdio.h>
#include <string>
#include <unistd.h>
static std::string ordem;
static int fsyncT(int f) { ordem += "disco "; return fsync(f); }
static int renameT(const char* a, const char* b) { ordem += "troca "; return rename(a, b); }
#define fsync fsyncT
#define rename renameT
#include "lume_saves.h"
static void caso(const char* jogo, int discos) { char p[300]; lume_save_caminho(".", jogo, discos, p, sizeof p); printf("%s\n", p); }
int main() {
    caso("Jogo Teste (Disc 1)", 1); caso("Jogo Teste (Disc 2)", 1); caso("Jogo Teste (USA) (Disc 3) (Rev 1)", 1);
    caso("Jogo Teste [CD2]", 1); caso("Jogo Teste (Disco 2 de 4)", 1); caso("Jogo Teste (Disc 12)", 1);
    caso("Jogo Teste 2", 1); caso("Cartucho (Disc 2)", 0);
    bool ok = lume_gravar_seguro("./Antigo (Disc 2).srm", "velho", 5);   // antes do printf: a ordem dos argumentos varia
    printf("%d %s\n", ok, ordem.c_str());
    caso("Antigo (Disc 2)", 1);   // já tinha save próprio: continua nele
    lume_gravar_seguro("./Antigo (Disc 2).srm", "novo", 4);
    char b[8] = ""; FILE* f = fopen("Antigo (Disc 2).srm", "rb"); size_t n = fread(b, 1, 7, f); fclose(f);
    printf("%d %s sobra=%d semPasta=%d\n", (int)n, b, access("Antigo (Disc 2).srm.tmp", F_OK) == 0, lume_gravar_seguro("./nao-existe/x.srm", "x", 1));
}
