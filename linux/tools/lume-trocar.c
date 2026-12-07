// lume-trocar RAIZ PASTA [--reiniciar]: troca o sistema de RAIZ pelo que está em PASTA (mesmo disco), de uma vez.
// Cada item da primeira camada (bin, lib, usr, app0, boot, etc...) muda de lugar com renameat2(RENAME_EXCHANGE): nada é
// copiado, leva milésimos de segundo, e o sistema que saiu fica inteiro em PASTA (rodar de novo desfaz a troca).
// PASTA.plano guarda quem já era novo: se a luz cair no meio, a próxima chamada termina de onde parou.
// É um programa só porque, no meio da troca, nenhum outro comando abriria (a /lib está mudando de lugar).
#define _GNU_SOURCE
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <sys/reboot.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <unistd.h>
#ifndef RENAME_EXCHANGE
#define RENAME_EXCHANGE (1 << 1)
#endif
#define MAXI 64
static const char* const FICA[] = {".", "..", "data", "dev", "proc", "sys", "tmp", "run", "var", "root", "media", "mnt", "lost+found", 0};
static struct { char nome[128]; unsigned long long ino; } it[MAXI];
static char a[600], b[600];
static void caminhos(const char* raiz, const char* pasta, const char* nome) {
    snprintf(a, sizeof a, "%s/%s", raiz, nome); snprintf(b, sizeof b, "%s/%s", pasta, nome);
}
static int troca(void) {
    struct stat s;
    if (lstat(a, &s) != 0) return rename(b, a);   // item que o sistema atual não tinha
    return (int)syscall(SYS_renameat2, AT_FDCWD, a, AT_FDCWD, b, RENAME_EXCHANGE);
}
int main(int argc, char** argv) {
    if (argc < 3) { fprintf(stderr, "uso: lume-trocar RAIZ PASTA [--reiniciar]\n"); return 2; }
    const char *raiz = argv[1], *pasta = argv[2]; int n = 0; char plano[600]; struct stat s;
    snprintf(plano, sizeof plano, "%s.plano", pasta);
    FILE* f = fopen(plano, "r");
    if (f) { while (n < MAXI && fscanf(f, "%llu %127s", &it[n].ino, it[n].nome) == 2) n++; fclose(f); }
    else {
        DIR* d = opendir(pasta); if (!d) { perror(pasta); return 1; }
        for (struct dirent* e; (e = readdir(d));) {
            int fica = 0; for (int i = 0; FICA[i]; i++) if (!strcmp(e->d_name, FICA[i])) fica = 1;
            if (fica) continue;
            caminhos(raiz, pasta, e->d_name);
            if (n == MAXI || strlen(e->d_name) > 127 || lstat(b, &s) != 0) { fprintf(stderr, "lume-trocar: item inesperado em %s\n", pasta); return 1; }
            strcpy(it[n].nome, e->d_name); it[n++].ino = s.st_ino;
        }
        closedir(d);
        if (!n) { fprintf(stderr, "lume-trocar: %s vazia\n", pasta); return 1; }
        char tmp[620]; snprintf(tmp, sizeof tmp, "%s.tmp", plano);
        if (!(f = fopen(tmp, "w"))) { perror(tmp); return 1; }
        for (int i = 0; i < n; i++) fprintf(f, "%llu %s\n", it[i].ino, it[i].nome);
        if (fflush(f) || fsync(fileno(f)) || fclose(f) || rename(tmp, plano)) { perror(plano); return 1; }
        sync();
    }
    for (int i = 0; i < n; i++) {
        caminhos(raiz, pasta, it[i].nome);
        if (lstat(a, &s) == 0 && s.st_ino == it[i].ino) continue;   // já trocado antes da queda de luz
        if (troca() == 0) continue;
        fprintf(stderr, "lume-trocar: %s: %s\n", it[i].nome, strerror(errno));
        // desfaz o que já trocou: ou entra tudo, ou nada
        for (int k = i - 1; k >= 0; k--) {
            caminhos(raiz, pasta, it[k].nome);
            if (lstat(b, &s) == 0) syscall(SYS_renameat2, AT_FDCWD, a, AT_FDCWD, b, RENAME_EXCHANGE); else rename(a, b);
        }
        unlink(plano); sync(); return 1;
    }
    sync();
    // o estado (trocando -> conferir, voltando -> nada) muda aqui: depois da troca nenhum script roda mais
    char de[600], para[600]; const char* barra = strrchr(pasta, '/'); int m = barra ? (int)(barra - pasta) : 0;
    snprintf(de, sizeof de, "%.*s/trocando", m, pasta); snprintf(para, sizeof para, "%.*s/conferir", m, pasta); rename(de, para);
    snprintf(de, sizeof de, "%.*s/voltando", m, pasta); snprintf(para, sizeof para, "%.*s/voltou", m, pasta); rename(de, para);
    sync(); unlink(plano); sync();   // por último: com o estado antigo e sem o plano, a próxima chamada desfaria a troca
    if (argc > 3 && !strcmp(argv[3], "--reiniciar")) { reboot(RB_AUTOBOOT); perror("reboot"); return 1; }
    return 0;
}
