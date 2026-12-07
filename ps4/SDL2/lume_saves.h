// Save normal dos jogos (bateria do cartucho, memory card do PS1: <jogo>.srm). Testado em linux/tests/saves.
#pragma once
#include <ctype.h>
#include <stdio.h>
#include <string.h>
#include <strings.h>
#include <unistd.h>
#ifdef LUME_LINUX
#include <fcntl.h>
#endif

// Jogo de vários discos em arquivos separados: "Jogo (Disc 2)" usa o memory card de "Jogo (Disc 1)", como no console.
// Se o disco já tem um save só dele (de antes desta regra), continua nele: nada some.
static inline void lume_save_caminho(const char* pasta, const char* jogo, int temDiscos, char* out, size_t n) {
    static const char* const P[] = {"disco", "disc", "disk", "cd"};
    snprintf(out, n, "%s/%s.srm", pasta, jogo);
    if (!temDiscos || access(out, F_OK) == 0) return;
    for (const char* s = jogo; *s; s++) {
        if (*s != '(' && *s != '[') continue;
        for (unsigned i = 0; i < sizeof P / sizeof P[0]; i++) {
            size_t l = strlen(P[i]); if (strncasecmp(s + 1, P[i], l)) continue;
            const char* d = s + 1 + l; while (*d == ' ') d++;
            if (*d < '2' || *d > '9' || isdigit((unsigned char)d[1])) continue;
            snprintf(out, n, "%s/%.*s1%s.srm", pasta, (int)(d - jogo), jogo, d + 1);
            return;
        }
    }
}

// Grava sem risco de perder o save antigo: escreve ao lado e troca. No Bartop também espera chegar ao disco, porque
// ele pode ser desligado na tomada logo depois de salvar.
static inline bool lume_gravar_seguro(const char* path, const void* d, size_t n) {
    char tmp[512]; if (snprintf(tmp, sizeof tmp, "%s.tmp", path) >= (int)sizeof tmp) return false;
    FILE* f = fopen(tmp, "wb"); if (!f) return false;
    bool ok = fwrite(d, 1, n, f) == n;
#ifdef LUME_LINUX
    ok = fflush(f) == 0 && fsync(fileno(f)) == 0 && ok;
#endif
    ok = fclose(f) == 0 && ok;
    if (!ok) { remove(tmp); return false; }
#ifdef LUME_LINUX
    if (rename(tmp, path) != 0) return false;   // troca de uma vez: sempre existe um save inteiro
    char* b = strrchr(tmp, '/'); if (b) *b = 0;
    int p = open(b ? tmp : ".", O_RDONLY); if (p >= 0) { fsync(p); close(p); }
    return true;
#else
    remove(path); return rename(tmp, path) == 0;
#endif
}
