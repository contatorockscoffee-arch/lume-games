// 2.4.9: catálogo oficial do Lume no PS4. O dono edita e publica no desktop (Administração do catálogo);
// o servidor entrega o mesmo catálogo no formato que o PS4 já lê, uma lista por tipo:
//   <API>/catalog/ps4/estado.json  -> {"versao":N,...}
//   <API>/catalog/ps4/<lista>.json -> {"versao":N,"DATA":{"<link>":{"name":...,"size":...,"title_id":...}}}
// Versão 0 = nada publicado: o PS4 continua com as listas de antes. Versão > 0 (mesmo com listas vazias,
// "Loja zerada") = o PS4 usa só o catálogo oficial (mais as listas de ROMs que a pessoa adicionou).
// Teste: ps4/tests/test_oficial.c.
#ifndef LUME_OFICIAL_H
#define LUME_OFICIAL_H
#include <string.h>
#include "lume_core.h"

typedef struct { const char* nome; int kind; } LumeOficialLista;
static const LumeOficialLista LUME_OFICIAL_LISTAS[] = {
#if defined(LUME_LINUX)
    // Bartop: do catálogo que o dono publica no desktop, só as ROMs rodam num PC (PKG de PS4 e compactados não).
    {"roms", LUME_FEED_ROMS},
#else
    {"jogos", LUME_FEED_GAMES}, {"dlc", LUME_FEED_DLC}, {"atualizacoes", LUME_FEED_PATCH},
    {"ps2", LUME_FEED_PS2}, {"ps1", LUME_FEED_PS1}, {"psp", LUME_FEED_PSP},
    {"homebrew", LUME_FEED_HOMEBREW}, {"emuladores", LUME_FEED_EMULATORS}, {"temas", LUME_FEED_THEMES},
    {"roms", LUME_FEED_ROMS},
    {"compactados", LUME_FEED_COMP},   // 2.5.0: Loja de compactados (extrai no PS4)
#endif
};
#define LUME_OFICIAL_N ((int)(sizeof(LUME_OFICIAL_LISTAS) / sizeof(LUME_OFICIAL_LISTAS[0])))

// "versao": N de um JSON (estado.json ou o arquivo de marca gravado pelo app). -1 = não deu para ler.
static int lume_oficial_versao(const char* json, int len) {
    if (!json || len <= 0) return -1;
    const char* chave = "\"versao\"";
    int k = (int)strlen(chave);
    for (int i = 0; i + k <= len; i++) {
        if (memcmp(json + i, chave, (size_t)k) != 0) continue;
        int p = i + k;
        while (p < len && (json[p] == ' ' || json[p] == '\t' || json[p] == '\r' || json[p] == '\n')) p++;
        if (p >= len || json[p] != ':') return -1;
        p++;
        while (p < len && (json[p] == ' ' || json[p] == '\t' || json[p] == '\r' || json[p] == '\n')) p++;
        if (p >= len || json[p] < '0' || json[p] > '9') return -1;
        long v = 0;
        while (p < len && json[p] >= '0' && json[p] <= '9') { v = v * 10 + (json[p] - '0'); if (v > 1000000000L) return -1; p++; }
        return (int)v;
    }
    return -1;
}

// Nome do arquivo guardado de uma lista oficial: "oficial-jogos.json".
static void lume_oficial_arquivo(const char* nome, char* out, int n) {
    const char* pre = "oficial-";
    int i = 0;
    for (const char* s = pre; *s && i < n - 1; s++) out[i++] = *s;
    for (const char* s = nome; *s && i < n - 1; s++) out[i++] = *s;
    for (const char* s = ".json"; *s && i < n - 1; s++) out[i++] = *s;
    out[i] = 0;
}

// O que fazer depois de consultar o servidor. versaoServidor: -1 = sem resposta. versaoGuardada: a da marca (0 se não houver).
// 0 = nada (mantém como está), 1 = baixar as listas oficiais e gravar a marca, 2 = apagar a marca (voltar às listas de antes).
static int lume_oficial_decide(int versaoServidor, int versaoGuardada) {
    if (versaoServidor < 0) return 0;
    if (versaoServidor == 0) return versaoGuardada > 0 ? 2 : 0;
    return 1;   // sempre baixa: as listas são pequenas e o conteúdo pode mudar sem a versão (capa enviada depois)
}

// Bartop (sempre ligado): o dono publicou uma versão diferente da que está na tela e ela já foi baixada. O Lume
// reabre sozinho (3 s) para mostrá-la, mas só com o controle parado há 1 minuto e nada em andamento.
#define LUME_OFICIAL_PARADO_MS 60000u
static int lume_oficial_reabrir(int naTela, int baixada, unsigned paradoMs, int ocupado) {
    return baixada > 0 && baixada != naTela && paradoMs >= LUME_OFICIAL_PARADO_MS && !ocupado;
}
#endif
