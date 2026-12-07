// De onde vem uma ROM da Loja (link comum ou torrent) e o que fazer com os arquivos de um torrent de ROM.
// Sem SDL e sem rede, para testar sozinho (linux/tests/rom-torrent).
#pragma once
#include <dirent.h>
#include <stdio.h>
#include <string.h>
#include <strings.h>
#include <sys/stat.h>

enum { LUME_FONTE_INVALIDA, LUME_FONTE_WEB, LUME_FONTE_TORRENT };
static inline int lume_rom_fonte(const char* u) {
    if (!u) return LUME_FONTE_INVALIDA;
    if (!strncasecmp(u, "http://", 7) || !strncasecmp(u, "https://", 8)) return LUME_FONTE_WEB;
    size_t n = strlen(u);
    if (!strncasecmp(u, "magnet:?", 8) || (u[0] == '/' && n > 8 && !strcasecmp(u + n - 8, ".torrent"))) return LUME_FONTE_TORRENT;
    return LUME_FONTE_INVALIDA;
}

// O que fazer com a ROM baixada. regra = configuração "zip_rom": 0 só quando precisar, 1 sempre, 2 nunca.
enum { LUME_ROM_PRONTA, LUME_ROM_ZIP, LUME_ROM_7Z, LUME_ROM_NAO_ABRE };
static inline int lume_rom_destino(const char* arquivo, int aceita, int arcade, int regra) {
    const char* e = strrchr(arquivo, '.'); const char* b = strrchr(arquivo, '/'); if (!e || (b && e < b)) e = "";
    bool zip = !strcasecmp(e, ".zip"), sz = !strcasecmp(e, ".7z");
    if (zip && !arcade && regra != 2 && (regra == 1 || !aceita)) return LUME_ROM_ZIP;
    if (aceita) return LUME_ROM_PRONTA;
    return sz && !arcade && regra != 2 ? LUME_ROM_7Z : LUME_ROM_NAO_ABRE;
}

// Arquivo que abre o jogo: lista de discos, depois .cue/.gdi (as faixas são maiores, mas não abrem sozinhas), depois o
// maior que o console aceita e, por último, o maior .zip/.7z. Entre listas ou .cue, o primeiro em ordem alfabética.
typedef int (*LumeRomAceita)(const char* arquivo, void* user);
struct LumeRomAchado { char path[600]; int nota; long long tam; };
static inline int lume_rom_nota(const char* p, LumeRomAceita aceita, void* user) {
    const char* e = strrchr(p, '.'); const char* b = strrchr(p, '/');
    if (!e || (b && e < b)) return 0;
    if (aceita(p, user)) return !strcasecmp(e, ".m3u") ? 4 : !strcasecmp(e, ".cue") || !strcasecmp(e, ".gdi") ? 3 : 2;
    return !strcasecmp(e, ".zip") || !strcasecmp(e, ".7z") ? 1 : 0;
}
static inline void lume_rom_principal(const char* path, LumeRomAceita aceita, void* user, LumeRomAchado* a, int nivel = 0) {
    struct stat st; if (stat(path, &st) != 0) return;
    if (S_ISREG(st.st_mode)) {
        int n = lume_rom_nota(path, aceita, user); long long t = (long long)st.st_size;
        if (n && (n > a->nota || (n == a->nota && (n >= 3 ? strcmp(path, a->path) < 0 : t > a->tam)))) {
            snprintf(a->path, sizeof a->path, "%s", path); a->nota = n; a->tam = t;
        }
        return;
    }
    if (!S_ISDIR(st.st_mode) || nivel > 4) return;
    DIR* d = opendir(path); if (!d) return;
    while (struct dirent* e = readdir(d)) {
        if (e->d_name[0] == '.') continue;
        char sub[600]; if (snprintf(sub, sizeof sub, "%s/%s", path, e->d_name) >= (int)sizeof sub) continue;
        lume_rom_principal(sub, aceita, user, a, nivel + 1);
    }
    closedir(d);
}

// Leva o torrent pronto (arquivo ou pasta inteira: .cue e faixas juntos) para a pasta do console. Nome já usado ganha
// " (2)"; nada é apagado. Em "jogo" vai o arquivo que abre. Devolve nullptr se deu certo, ou o motivo.
static inline const char* lume_rom_guardar(const char* raiz, const char* pasta, LumeRomAceita aceita, void* user, char* jogo, size_t len) {
    LumeRomAchado a; memset(&a, 0, sizeof a);
    lume_rom_principal(raiz, aceita, user, &a);
    if (!a.nota) return "o torrent não tem arquivo que este emulador abra";
    const char* nome = strrchr(raiz, '/'); nome = nome ? nome + 1 : raiz;
    struct stat st; bool dir = stat(raiz, &st) == 0 && S_ISDIR(st.st_mode);
    const char* ext = dir ? nullptr : strrchr(nome, '.');
    int corpo = ext ? (int)(ext - nome) : (int)strlen(nome);
    for (int i = 1; i < 10; i++) {
        char dest[600], num[8] = ""; if (i > 1) snprintf(num, sizeof num, " (%d)", i);
        if (snprintf(dest, sizeof dest, "%s/%.*s%s%s", pasta, corpo, nome, num, ext ? ext : "") >= (int)sizeof dest
            || strlen(dest) + strlen(a.path + strlen(raiz)) >= len) return "o nome do arquivo é comprido demais";
        if (stat(dest, &st) == 0) continue;
        if (rename(raiz, dest) != 0) return "não deu para mover para a pasta do console";
        snprintf(jogo, len, "%s%s", dest, a.path + strlen(raiz));
        return nullptr;
    }
    return "já existem muitos arquivos com este nome";
}
