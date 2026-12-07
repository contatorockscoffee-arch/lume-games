// Lume no Linux: vigia de troca de monitor (sem SDL, para o teste compilar sozinho). Incluído por lume_linux_tela.h.
#pragma once
#include <stdio.h>
#include <stdlib.h>

// Troca de monitor com o Lume aberto: a tela cheia do KMS fica presa ao monitor e à resolução de quando o
// Lume abriu. Este vigia lê /sys/class/drm (saídas ligadas e o modo preferido de cada uma) a cada 2 s; se
// mudou, o Lume fecha fora do jogo e o S95lume abre de novo em 3 s, já na resolução do monitor novo.
// LUME_DRM_DIR troca a pasta (teste). Devolve 1 quando mudou desde a primeira leitura.
#include <dirent.h>
#include <string.h>
static inline void lume_linux_monitor_assinatura(char* out, size_t n) {
    const char* base = getenv("LUME_DRM_DIR"); if (!base) base = "/sys/class/drm";
    out[0] = 0;
    DIR* d = opendir(base); if (!d) return;
    // as entradas vêm em qualquer ordem: junta numa lista e ordena (sem depender de onde o kernel começa)
    char nomes[32][64]; int k = 0;
    for (struct dirent* e; (e = readdir(d)) && k < 32;)
        if (!strncmp(e->d_name, "card", 4) && strchr(e->d_name, '-')) { snprintf(nomes[k], 64, "%s", e->d_name); k++; }
    closedir(d);
    qsort(nomes, k, 64, (int (*)(const void*, const void*))strcmp);
    for (int i = 0; i < k; i++) {
        char p[256], st[32] = "", modo[32] = "";
        snprintf(p, sizeof p, "%s/%s/status", base, nomes[i]);
        FILE* f = fopen(p, "r"); if (f) { if (!fgets(st, sizeof st, f)) st[0] = 0; fclose(f); }
        if (strncmp(st, "connected", 9)) continue;          // só as saídas com monitor
        snprintf(p, sizeof p, "%s/%s/modes", base, nomes[i]);
        f = fopen(p, "r"); if (f) { if (!fgets(modo, sizeof modo, f)) modo[0] = 0; fclose(f); }
        modo[strcspn(modo, "\r\n")] = 0;
        size_t l = strlen(out); snprintf(out + l, n - l, "%s=%s;", nomes[i], modo);
    }
}
static inline int lume_linux_monitor_mudou(unsigned agoraMs) {
    static char base[1024]; static int lido = 0; static unsigned proxima = 0;
    if (lido && agoraMs < proxima) return 0;
    proxima = agoraMs + 2000;
    char atual[1024]; lume_linux_monitor_assinatura(atual, sizeof atual);
    if (!lido) { snprintf(base, sizeof base, "%s", atual); lido = 1; printf("[linux] monitores: %s\n", base); return 0; }
    if (!atual[0] || !strcmp(atual, base)) return 0;   // nenhum monitor (cabo sendo trocado): espera o novo
    printf("[linux] monitor mudou: %s -> %s\n", base, atual);
    return 1;
}
