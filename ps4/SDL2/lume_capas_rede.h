// Bartop: o pacote de capas (release "capas") é baixado pela internet e trocado quando sai um novo. No PS4 ele vem no PKG.
// Sem SDL e sem rede, para testar sozinho (linux/tests/capas).
#pragma once
#include <stdint.h>
#include <string.h>
#include "lume_capas.h"

// Assinatura do capas.pak na resposta da API do GitHub ("digest" do arquivo). 0 = não achou.
static inline int lume_capas_digest(const char* json, char* out, int cap) {
    out[0] = 0;
    const char* a = json ? strstr(json, "capas.pak\"") : 0; if (!a) return 0;
    const char* d = strstr(a, "\"digest\""), *outro = strstr(a, "\"name\"");
    if (!d || (outro && outro < d)) return 0;
    d += 8; while (*d == ' ' || *d == ':') d++;
    if (*d++ != '"') return 0;
    int n = 0; while (d[n] && d[n] != '"' && n < cap - 1) { out[n] = d[n]; n++; }
    out[n] = 0;
    return n > 10 && d[n] == '"';
}

// Pacote inteiro? Confere o cabeçalho e se todas as capas cabem no arquivo (download cortado não passa).
static inline int lume_capas_inteiro(const uint8_t* p, long long len) {
    if (!p || len < 16) return 0;
    int n = lume_capas_header(p); if (n <= 0 || 16 + (long long)n * 16 > len) return 0;
    for (int i = 0; i < n; i++) {
        const uint8_t* e = p + 16 + (size_t)i * 16 + 8;
        uint32_t off = e[0] | e[1] << 8 | e[2] << 16 | (uint32_t)e[3] << 24, tam = e[4] | e[5] << 8 | e[6] << 16 | (uint32_t)e[7] << 24;
        if ((long long)off + tam > len) return 0;
    }
    return 1;
}

// Pacotes em ordem de preferência: no Bartop, o banco de capas do desktop do dono (capas-dono.pak, copiado do PC) vem antes
// do pacote da internet, como no desktop. Em cada um vale a chave do título, a do arquivo e a do endereço da capa. Devolve o pacote, ou -1.
typedef struct { const char* arquivo; uint8_t* tab; uint32_t n; } LumeCapasPacote;
static inline int lume_capas_escolhe(const LumeCapasPacote* p, int np, const uint64_t chaves[3], uint32_t* off, uint32_t* tam) {
    for (int i = 0; i < np; i++)
        for (int k = 0; k < 3; k++)
            if (p[i].tab && chaves[k] && lume_capas_find(p[i].tab, p[i].n, chaves[k], off, tam)) return i;
    return -1;
}

// Capa que falhou (não existe, ou a internet caiu): só tenta de novo depois de 10 minutos. Antes era a cada 4 segundos.
#define LUME_CAPA_ESPERA (10u * 60u * 1000u)
typedef struct { uint32_t url[4096], quando[4096]; } LumeCapaFalhas;
static inline void lume_capa_falhou(LumeCapaFalhas* f, uint32_t url, uint32_t agora) { f->url[url & 4095] = url; f->quando[url & 4095] = agora | 1; }
static inline int lume_capa_espera(const LumeCapaFalhas* f, uint32_t url, uint32_t agora) {
    return f->quando[url & 4095] && f->url[url & 4095] == url && agora - f->quando[url & 4095] + 1 < LUME_CAPA_ESPERA;
}
