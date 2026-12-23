// Lume Homebrew PS4 — host: carrega assets, lê o controle (scePad), sincroniza o catálogo e as
// capas pela internet numa thread separada e apresenta o framebuffer desenhado por lume_core.cpp.
//
// Pastas no console:
//   /data/lume/                 feeds JSON em cache e marcador da primeira sincronização
//   /data/lume/covers/          capas baixadas (uma por URL, nome = hash da URL)
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <errno.h>
#include <time.h>
#include <unistd.h>
#include <sched.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <fcntl.h>
#include <sys/select.h>
#include <sys/stat.h>
#include <dirent.h>
#include <SDL2/SDL.h>
#include <sstream>

#include <orbis/libkernel.h>
#include <orbis/Sysmodule.h>
#include <orbis/Net.h>
#include <orbis/Ssl.h>
#include <orbis/Http.h>
#include <orbis/Pad.h>
#include <orbis/UserService.h>
#include <orbis/Bgft.h>
#include <orbis/AppInstUtil.h>
#include <orbis/ImeDialog.h>
#include <orbis/CommonDialog.h>
#include <orbis/SystemService.h>
#ifdef LUME_LINUX
#include "lume_linux_tela.h"   // linux/app/compat: no Linux a tela não é fixa em 1080p
#include "lume_linux_queda.h"  // queda: o log mostra onde
#include "lume_wifi.h"         // Configurações > Wi-Fi
#include "lume_controles.h"    // Configurações > Controles sem fio
#include "lume_tv_app.h"       // aba TV: Netflix, YouTube, espelhar o celular (o Lume fecha e o lume-tv assume a tela)
#include "lume_iptv.h"          // aba TV ao vivo: listas de canais, logos e o tocador (lume_iptv_tela.h desenha)
#include "lume_spotify.h"       // Spotify completo: painel à direita (OPTIONS + SHARE), Chrome sem janela
#include "lume_remoto.h"       // acesso remoto pelo Lume do computador
#endif

#include "lume_core.h"
#include "lume_png.h"
#include "lume_https.h"
#include "lume_retro.h"
#include "lume_cloud.h"
#include "lume_som_menu.h"
#include "lume_hora.h"
#include "lume_fluidez.h"
#ifdef LUME_LINUX
#include "lume_escala.h"
#endif
#include "lume_comunidade.h"
#include "lume_unzip.h"
#include "lume_7z.h"        // 2.5.0: Loja de compactados (extrai .7z no PS4)
#include "lume_compactados.h" // 2.5.0: nome do arquivo e formato (testados no PC)
#include "lume_rom_fonte.h"
#include "lume_update.h"
#include "lume_capas.h"
#include "lume_nome_jogo.h"
#include "lume_capas_rede.h"
#include "lume_velocidade.h" // 2.4.9: reconexão quando a velocidade despenca (mesma regra do desktop)
#include "lume_oficial.h"    // 2.4.9: catálogo oficial publicado pelo dono no desktop
#include "lume_dlguard.h"   // 2.4.7: travas da fila de PKG (mesmo .part, fonte presa)
#include "lume_resolver.h"  // 2.6.5: link direto tirado da página do link da lista (MediaFire, Drive, Pixeldrain, Sendspace, archive.org)
#include "bearssl.h"
#include "../torrent/include/lume_torrent_bridge.hpp"   // 2.4.1: magnet/.torrent (BEP-9, trackers HTTP/UDP, DHT)

// Usado pelos utilitários de exemplo em ../_common (compilados pelo build.bat).
std::stringstream debugLogStream;

#define FRAME_WIDTH  1920
#define FRAME_HEIGHT 1080
#define ASSETS    "/app0/assets/"
#define DATA_DIR  "/data/lume-retro"   // cache só deste app (o Lume Homebrew usa /data/lume)
#define COVER_DIR "/data/lume-retro/covers"
#define SYNC_MARK "/data/lume-retro/covers-ok"
#define COVER_CACHE_FORMAT "covers-v2"
#define LEGACY_COVER_DIR "/data/lume/covers"
#define LEGACY_SYNC_MARK "/data/lume/covers-ok-catalog-1.3"
#define VERSION   LUME_VERSION_STR
#ifdef LUME_LINUX   // Bartop: versão e canal próprios (linux/VERSAO, releases "bartop-v*")
#define UPDATE_MANIFEST_URL "https://lume-api-production-1838468f.up.railway.app/release/bartop"
#define UPDATE_CONTENT_ID "LUME-BARTOP"
#define ATUALIZA_DIR "/data/atualizacao"
#else
#define UPDATE_MANIFEST_URL "https://lume-api-production-1838468f.up.railway.app/release/latest"
#define UPDATE_CONTENT_ID "IV0000-LUME00003_00-LUMERETRO0000000"
#endif
#define CATALOGO_OFICIAL_URL "https://lume-api-production-1838468f.up.railway.app/catalog/ps4/"
#define CATALOGO_OFICIAL_MARCA DATA_DIR "/oficial-estado.json"   // {"versao":N}: o PS4 usa só o catálogo oficial

extern "C" void* lume_alloc(size_t n) { return malloc(n); }
extern "C" void  lume_free(void* p) { free(p); }

struct Feed { const char* name; const char* url; int kind; };
static const Feed FEEDS[] = {
#if defined(LUME_LINUX)
    // Bartop: só o que roda num PC. A lista de ROMs é a mesma do Lume Desktop (desktop/app/archive-roms.json no main):
    // atualizou lá, o Bartop baixa na abertura seguinte; sem internet, usa a cópia salva ou a que vem na imagem.
    {"archive-roms.json", "https://raw.githubusercontent.com/contatorockscoffee-arch/lume-games/main/desktop/app/archive-roms.json", LUME_FEED_ROMS},
#else
    {"archive-feed.json", "https://raw.githubusercontent.com/contatorockscoffee-arch/lume-games/main/catalogs/ps4/archive-feed.json", LUME_FEED_GAMES},
    {"torrent-feed.json", "https://raw.githubusercontent.com/contatorockscoffee-arch/lume-games/main/catalogs/ps4/torrent-feed.json", LUME_FEED_GAMES},
    {"ps1.json",       "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/ps1.json",       LUME_FEED_PS1},
    {"ps2.json",       "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/ps2.json",       LUME_FEED_PS2},
    {"psp.json",       "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/psp.json",       LUME_FEED_PSP},
    {"games.json",     "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/games.json",     LUME_FEED_GAMES},
    {"apps.json",      "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/apps.json",      LUME_FEED_HOMEBREW},
    {"updates.json",   "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/updates.json",   LUME_FEED_PATCH},
    {"dlc.json",       "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/dlc.json",       LUME_FEED_DLC},
    {"demos.json",     "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/demos.json",     LUME_FEED_GAMES},
    {"homebrew.json",  "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/homebrew.json",  LUME_FEED_HOMEBREW},
    {"emulators.json", "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/emulators.json", LUME_FEED_EMULATORS},
    {"themes.json",    "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/themes.json",    LUME_FEED_THEMES},
    {"archive-roms.json", "", LUME_FEED_ROMS},
    {"fast-pkgs.json", "", LUME_FEED_FAST},
#endif
};
static const int NFEEDS = sizeof(FEEDS) / sizeof(FEEDS[0]);

// ------------------------------------------------------------------ arquivos
static bool fileExists(const char* path) { FILE* f = fopen(path, "rb"); if (!f) return false; fclose(f); return true; }

static char* readFile(const char* path, int* len) {
    FILE* f = fopen(path, "rb");
    if (!f) return nullptr;
    fseek(f, 0, SEEK_END); long n = ftell(f); fseek(f, 0, SEEK_SET);
    char* buf = (char*)malloc(n + 1);
    if (!buf || fread(buf, 1, n, f) != (size_t)n) { fclose(f); free(buf); return nullptr; }
    fclose(f); buf[n] = 0; *len = (int)n; return buf;
}

// Grava num .tmp e renomeia: um arquivo pela metade nunca fica com o nome final.
static bool writeFileAtomic(const char* path, const void* data, int len) {
    char tmp[512]; snprintf(tmp, sizeof tmp, "%s.tmp", path);
    FILE* f = fopen(tmp, "wb");
    if (!f) { printf("[lume] nao consegui gravar %s\n", tmp); return false; }
    bool ok = fwrite(data, 1, len, f) == (size_t)len;
    fclose(f);
    if (!ok) { remove(tmp); return false; }
    remove(path);
    if (rename(tmp, path) != 0) { remove(tmp); return false; }
    return true;
}

// PNG/JPEG -> RGBA com stb_image (o SDL2_image do OpenOrbis não lê PNG).
static uint8_t* loadImageFile(const char* path, int* w, int* h) {
    int len = 0; char* data = readFile(path, &len);
    if (!data) return nullptr;
    uint8_t* px = lume_png_decode((const uint8_t*)data, len, w, h);
    free(data);
    if (!px) printf("[lume] imagem invalida %s: %s\n", path, lume_png_error());
    return px;
}

// ------------------------------------------------------------------ HTTP (igual ao exemplo net_http do OpenOrbis)
static int netMemId = 0, sslCtxId = 0, httpCtxId = 0;
static bool httpReady = false;

// 2026-12-23: sem callback de SSL, o sceHttp confere o certificado com as autoridades do sistema (antes aceitava
// qualquer um). O que ele não reconhece vai pela BearSSL do Lume, que confere com as autoridades de lume_cas.gen.h.

static bool httpInitOnce();
static bool httpInit() { // pode ser chamado por várias threads (capas, downloads, jogos na rede)
    static SDL_SpinLock lock = 0;
    SDL_AtomicLock(&lock); bool ok = httpInitOnce(); SDL_AtomicUnlock(&lock); return ok;
}
static bool httpInitOnce() {
    if (httpReady) return true;
    int r;
    if ((r = (int)sceSysmoduleLoadModuleInternal(ORBIS_SYSMODULE_INTERNAL_NET)) < 0) { printf("[lume] modulo NET: 0x%08X\n", r); return false; }
    if ((r = (int)sceSysmoduleLoadModuleInternal(ORBIS_SYSMODULE_INTERNAL_HTTP)) < 0) { printf("[lume] modulo HTTP: 0x%08X\n", r); return false; }
    if ((r = (int)sceSysmoduleLoadModuleInternal(ORBIS_SYSMODULE_INTERNAL_SSL)) < 0) { printf("[lume] modulo SSL: 0x%08X\n", r); return false; }
    sceNetInit();
    if ((r = sceNetPoolCreate("lumeNet", 4 * 1024, 0)) < 0) { printf("[lume] sceNetPoolCreate: 0x%08X\n", r); return false; }
    netMemId = r;
    if ((r = sceSslInit(SSL_POOLSIZE)) < 0) { printf("[lume] sceSslInit: 0x%08X\n", r); return false; }
    sslCtxId = r;
    if ((r = sceHttpInit(netMemId, sslCtxId, LIBHTTP_POOLSIZE)) < 0) { printf("[lume] sceHttpInit: 0x%08X\n", r); return false; }
    httpCtxId = r;
    httpReady = true;
    printf("[lume] HTTP pronto\n");
    return true;
}

#ifndef LUME_LINUX
static uint8_t* httpGetTls(const char* url, int* outLen, int maxLen, int* codigo);   // definida depois do cliente BearSSL
#endif
// Baixa uma URL inteira para a memória. Devolve o buffer (malloc) ou nullptr.
static uint8_t* httpGet(const char* url, int* outLen, int maxLen, int* codigo = nullptr, int* retryAfter = nullptr) {
    *outLen = 0; if (codigo) *codigo = 0; if (retryAfter) *retryAfter = 0;
    int tpl = sceHttpCreateTemplate(httpCtxId, "Mozilla/5.0 (PlayStation 4) LumeHomebrew/" VERSION, ORBIS_HTTP_VERSION_1_1, 1);
    if (tpl < 0) { printf("[lume] template: 0x%08X\n", tpl); return nullptr; }
#ifdef LUME_LINUX
    sceHttpSetAutoRedirect(tpl, 1);   // capas e pacote de capas em endereço que encaminha para outro (no PS4 já é o padrão)
#endif
    sceHttpSetConnectTimeOut(tpl, 15 * 1000 * 1000);
    sceHttpSetResolveTimeOut(tpl, 15 * 1000 * 1000);
    int conn = -1, req = -1; uint8_t* buf = nullptr; int len = 0, cap = 0; bool ok = false;
    int32_t status = 0; int32_t lenType = 0; size_t contentLen = 0; bool semEnvio = false;
    conn = sceHttpCreateConnectionWithURL(tpl, url, true);
    if (conn < 0) { printf("[lume] conexao 0x%08X %s\n", conn, url); goto done; }
    req = sceHttpCreateRequestWithURL(conn, ORBIS_METHOD_GET, url, 0);
    if (req < 0) { printf("[lume] request 0x%08X %s\n", req, url); goto done; }
    if (sceHttpSendRequest(req, nullptr, 0) < 0) { printf("[lume] falha ao enviar %s\n", url); semEnvio = true; goto done; }
    if (sceHttpGetStatusCode(req, &status) < 0 || status != 200) {
        printf("[lume] HTTP %d %s\n", (int)status, url);
        if (retryAfter) {
            char* hdr = nullptr; size_t hs = 0;
            if (sceHttpGetAllResponseHeaders(req, &hdr, &hs) >= 0 && hdr) for (size_t i = 0; i + 13 < hs; i++) if ((!i || hdr[i - 1] == '\n') && !strncasecmp(hdr + i, "retry-after:", 12)) { *retryAfter = atoi(hdr + i + 12); break; }
        }
        goto done;
    }
    if (sceHttpGetResponseContentLength(req, &lenType, &contentLen) >= 0 && lenType == ORBIS_HTTP_CONTENTLEN_EXIST && contentLen > 0 && (int)contentLen <= maxLen) cap = (int)contentLen + 1;
    if (cap <= 0) cap = 256 * 1024;
    buf = (uint8_t*)malloc(cap);
    for (;;) {
        if (len == cap) {
            if (cap >= maxLen) { printf("[lume] arquivo grande demais %s\n", url); goto done; }
            int ncap = cap * 2 > maxLen ? maxLen : cap * 2; uint8_t* nb = (uint8_t*)realloc(buf, ncap);
            if (!nb) goto done; buf = nb; cap = ncap;
        }
        int n = sceHttpReadData(req, buf + len, (uint32_t)(cap - len));
        if (n < 0) { printf("[lume] leitura 0x%08X %s\n", n, url); goto done; }
        if (n == 0) { ok = true; break; }
        len += n;
    }
done:
    if (req > 0) sceHttpDeleteRequest(req);
    if (conn > 0) sceHttpDeleteConnection(conn);
    sceHttpDeleteTemplate(tpl);
    if (codigo) *codigo = (int)status;
#ifndef LUME_LINUX
    // o SSL do PS4 é antigo (autoridades novas, certificado ECDSA): tenta pela BearSSL, que também confere
    if (semEnvio && !strncasecmp(url, "https://", 8)) { free(buf); return httpGetTls(url, outLen, maxLen, codigo); }
#else
    (void)semEnvio;
#endif
    if (!ok || len == 0) { free(buf); return nullptr; }
    *outLen = len; return buf;
}

// ------------------------------------------------------------------ downloads de PKG e instalação
// Os PKG vão para /user/data/pkg, a pasta que o Package Installer do GoldHEN lista.
// Dentro do app esse caminho pode aparecer como /data/pkg; o app testa os dois ao abrir.
#define PKG_DIR_SYSTEM "/user/data/pkg"
#define DL_HISTORY     "/data/lume-retro/downloads.txt"
#define SETTINGS_FILE  "/data/lume-retro/settings.txt"   // aba Configurações (lume_settings_dump)
static char pkgDir[64] = PKG_DIR_SYSTEM;   // caminho que este app consegue gravar
static int32_t userId = -1;

struct Dl {
    int game, state; bool onDisk, removed, changed;
    char url[640], file[320], note[300], contentId[40];   // file: PKG = só o nome; ROM = caminho completo (começa com '/')
    long long got, total; float speed; int eta;
    int task; volatile int cancel; volatile int pause;
    LumeSlowWatch sw;   // 2.4.9: vigia de velocidade do download (dura todas as tentativas)
    int via; uint32_t since; bool sawBusy;   // instalação: 0 = Bgft (task), 1 = AppInstUtil (pelo Content ID); since = início (ms)
};
static Dl dls[256]; static int nDl = 0;
#define MAX_PKG_WAITING 20
static SDL_mutex* dlMtx = nullptr;
// 2.6.8: extrair .7z/.zip usa muita memória (janela do LZMA). Só uma extração por vez, e nenhum download
// novo começa enquanto ela roda (os que já estão baixando seguem). lume_extracao.h tem a regra.
#include "lume_extracao.h"
static LumeExtracao extracao = LUME_EXTRACAO_INICIO;
struct ExtraiVez { ExtraiVez() { lume_extracao_entra(&extracao); } ~ExtraiVez() { lume_extracao_sai(&extracao); } };
static volatile int dlDirty = 0;   // histórico precisa ser salvo
static long long pkgPartBytes(const char* p) { struct stat st; return stat(p, &st) == 0 ? (long long)st.st_size : -1; }
// 2.4.3: tamanho do PARCIAL de um PKG (<caminho>.part). Antes o código passava o
// caminho final para pkgPartBytes, que olhava "jogo.pkg" (que só existe no fim):
// a fila achava que não havia parcial, mostrava 0% ao retomar e o bloqueio da
// troca para o pkg-zone nunca funcionava.
static long long partBytesOf(const char* path) { char p[420]; snprintf(p, sizeof p, "%s.part", path); return pkgPartBytes(p); }

// Definida mais abaixo, mas usada pelo worker quando um download pausado já
// tem um .part: nesse caso usamos o cliente TLS, que sabe retomar com Range.
static int downloadPkgTls(const char* url, const char* path, Dl* d, char* why, int whyLen, const char* extraHeaders = nullptr, int* statusOut = nullptr);
static bool readPkgHeader(const char* path, char* contentId, uint64_t* size);
static bool finishCompletePkgPart(const char* part, const char* path, Dl* d);

static Dl* dlFind(int game) { for (int i = 0; i < nDl; i++) if (!dls[i].removed && dls[i].game == game) return &dls[i]; return nullptr; }

// Fila de ROMs: o Dl guarda o caminho completo em "file" (/data/lume/roms/<console>/<arquivo>).
static bool isRomDl(const Dl& d) { return d.file[0] == '/'; }
static void localPath(const Dl& d, char* out, int n) { if (isRomDl(d)) snprintf(out, n, "%s", d.file); else snprintf(out, n, "%s/%s", pkgDir, d.file); }
// Uma atualização pode trocar a pasta gravável entre /user/data/pkg e
// /data/pkg. Nunca abandone um .part só porque a nova versão escolheu a outra
// pasta: use o caminho antigo quando ele já tiver dados ou o PKG final.
static void existingLocalPath(const Dl& d, char* out, int n) {
    localPath(d, out, n);
    if (isRomDl(d) || fileExists(out) || partBytesOf(out) > 0) return;
    const char* other = !strcmp(pkgDir, PKG_DIR_SYSTEM) ? "/data/pkg" : PKG_DIR_SYSTEM;
    char alt[400]; snprintf(alt, sizeof alt, "%s/%s", other, d.file);
    if (fileExists(alt) || partBytesOf(alt) > 0) snprintf(out, n, "%s", alt);
}
static void systemPath(const Dl& d, char* out, int n) { if (isRomDl(d)) snprintf(out, n, "%s", d.file); else snprintf(out, n, PKG_DIR_SYSTEM "/%s", d.file); }

static void makeFileName(int game, char* out, int n) {
    char base[96]; int k = 0;
    for (const char* p = lume_game_orig(game);   /* 2.6.3: o nome de antes, para achar o download pela metade */ *p && k < 60; p++) {
        char c = *p;
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-') base[k++] = c;
        else if (c == ' ' || c == '_' || c == '.') { if (k && base[k - 1] != '_') base[k++] = '_'; }
    }
    while (k && base[k - 1] == '_') k--; base[k] = 0;
    const char* id = lume_game_title_id(game);
    snprintf(out, n, "%s%s%s.pkg", k ? base : "homebrew", id[0] ? "_" : "", id);
}

static void choosePkgDir() {
    const char* cands[] = {PKG_DIR_SYSTEM, "/data/pkg"};
    for (int i = 0; i < 2; i++) {
        sceKernelMkdir(cands[i], 0777);
        char test[96]; snprintf(test, sizeof test, "%s/.lume-teste", cands[i]);
        FILE* f = fopen(test, "wb");
        if (f) { fclose(f); remove(test); snprintf(pkgDir, sizeof pkgDir, "%s", cands[i]); printf("[lume] PKG serao salvos em %s (sistema: %s)\n", pkgDir, PKG_DIR_SYSTEM); return; }
        printf("[lume] sem acesso de escrita a %s\n", cands[i]);
    }
}

static void saveHistory() {
    char buf[64 * 1024]; int n = 0;
    SDL_LockMutex(dlMtx);
    for (int i = 0; i < nDl && n < (int)sizeof buf - 1200; i++) {
        const Dl& d = dls[i]; if (d.removed) continue;
        const char* savedUrl = d.url[0] ? d.url : lume_game_pkg_url(d.game);
        n += snprintf(buf + n, sizeof buf - n, "%d|%d|%s|%s|%s\n", d.state, d.onDisk ? 1 : 0, savedUrl, d.file, d.note);
    }
    SDL_UnlockMutex(dlMtx);
    writeFileAtomic(DL_HISTORY, buf, n);
}

static void loadHistory() {
    int len = 0; char* t = readFile(DL_HISTORY, &len); if (!t) return;
    for (char* line = strtok(t, "\n"); line; line = strtok(nullptr, "\n")) {
        char* f[5]; int k = 0; f[k++] = line;
        for (char* p = line; *p && k < 5; p++) if (*p == '|') { *p = 0; f[k++] = p + 1; }
        if (k < 4 || nDl >= 256) continue;
        int game = lume_find_game_by_url(f[2]);
        if (game < 0) {   // saiu da lista (lista nova, outra conta): o download continua na fila
            const char* nome = strrchr(f[3], '/'); nome = nome ? nome + 1 : f[3]; int sys = -1; char con[40] = "";
            if (sscanf(f[3], "/data/lume/roms/%39[^/]", con) == 1) sys = lume_retro_sys_for(con, nome);
            game = lume_add_avulso(f[2], nome, "", sys, nome); if (game < 0) continue;
        }
        Dl& d = dls[nDl++]; memset(&d, 0, sizeof d);
        d.game = game; d.state = atoi(f[0]); d.task = -1;
        // Preserve the exact source URL used when this item entered the queue.
        // Catalogs can rotate CDN/relay URLs while a .part is still valid;
        // resuming against a different source can produce a false restart.
        snprintf(d.url, sizeof d.url, "%s", f[2]);
        snprintf(d.file, sizeof d.file, "%s", f[3]); snprintf(d.note, sizeof d.note, "%s", k > 4 ? f[4] : "");
        char p[400]; existingLocalPath(d, p, sizeof p); d.onDisk = fileExists(p);
        // PKG e ROM preservam o .part: se a rede cair, o worker retoma com Range.
        // Um .part inválido é descartado pelo próprio downloader depois de conferir o cabeçalho.
        if (d.state == LUME_DL_DOWNLOADING || d.state == LUME_DL_QUEUED) { d.state = LUME_DL_QUEUED; snprintf(d.note, sizeof d.note, "Retomando o download"); }
        else if (d.state == LUME_DL_INSTALLING) d.state = d.onDisk ? LUME_DL_DONE : LUME_DL_DELETED;
        else if (d.state == LUME_DL_DONE && !d.onDisk) d.state = LUME_DL_DELETED;
        if (d.state == LUME_DL_DONE) { char sp[400]; systemPath(d, sp, sizeof sp); snprintf(d.note, sizeof d.note, "%s", sp); }
        d.changed = true;
    }
    free(t);
    printf("[lume] historico de downloads: %d itens\n", nDl);
}

// Procura o cabeçalho Location numa resposta 3xx.
static bool redirectTarget(int req, char* out, int n) {
    char* hdr = nullptr; size_t size = 0;
    if (sceHttpGetAllResponseHeaders(req, &hdr, &size) < 0 || !hdr) return false;
    for (size_t i = 0; i + 9 < size; i++) {
        if ((i == 0 || hdr[i - 1] == '\n') && strncasecmp(hdr + i, "location:", 9) == 0) {
            const char* v = hdr + i + 9; while (*v == ' ') v++;
            int k = 0; while (v[k] && v[k] != '\r' && v[k] != '\n' && k < n - 1) { out[k] = v[k]; k++; }
            out[k] = 0; return k > 0;
        }
    }
    return false;
}

static void hostOf(const char* url, char* out, int n) {
    const char* p = strstr(url, "://"); p = p ? p + 3 : url;
    int k = 0; while (p[k] && p[k] != '/' && p[k] != '?' && k < n - 1) { out[k] = p[k]; k++; } out[k] = 0;
}
static bool hostSuffix(const char* host, const char* suffix) {
    int a = (int)strlen(host), b = (int)strlen(suffix); return b <= a && !strcasecmp(host + a - b, suffix);
}
static bool isFastPkgUrl(const char* url) {
    char host[160]; hostOf(url, host, sizeof host);
    return hostSuffix(host, ".playstation.net") || hostSuffix(host, ".playstation.com");
}
static bool fastHttpFallbackUrl(const char* httpsUrl, char* out, int n) {
    if (!httpsUrl || strncmp(httpsUrl, "https://", 8) != 0 || n < 9) return false;
    char host[160]; hostOf(httpsUrl, host, sizeof host);
    if (!hostSuffix(host, ".playstation.net") && !hostSuffix(host, ".playstation.com")) return false;
    snprintf(out, n, "http://%s", httpsUrl + 8);
    return true;
}

// Falhas transitórias não invalidam o arquivo parcial. O servidor pode estar
// reiniciando, a conexão pode ter caído ou o Archive pode ter respondido com
// limitação temporária; em todos esses casos a próxima tentativa deve usar
// Range e continuar do .part existente.
static bool transientHttpStatus(int status) {
    return status == 408 || status == 425 || status == 429 || (status >= 500 && status <= 599);
}

// Baixa url -> path (via path.part). Devolve 0 = ok, 1 = cancelado, 2 = não era PKG, 3 = erro de rede, 4 = erro ao gravar.
// Em caso de falha, "why" recebe o motivo exato (vai para a tela e para o log).
static int downloadPkg(const char* startUrl, const char* path, Dl* d, char* why, int whyLen) {
    char url[1024]; snprintf(url, sizeof url, "%s", startUrl);
    char part[300]; snprintf(part, sizeof part, "%s.part", path);
    char host[96]; why[0] = 0;
    if (finishCompletePkgPart(part, path, d)) return 0;
    long long base = pkgPartBytes(part); if (base < 0) base = 0;
    if (base > 0) {
        char oldCid[40] = ""; uint64_t oldSize = 0;
        if (readPkgHeader(part, oldCid, &oldSize) && oldSize > 0 && (uint64_t)base > oldSize) {
            snprintf(why, whyLen, "O parcial existente ficou maior que o PKG declarado; parcial preservado. Exclua-o manualmente para iniciar do zero.");
            return 2;
        }
    }
    for (int hop = 0; hop < 6; hop++) {
        hostOf(url, host, sizeof host);
        int tpl = sceHttpCreateTemplate(httpCtxId, "Mozilla/5.0 (PlayStation 4) LumeHomebrew/" VERSION, ORBIS_HTTP_VERSION_1_1, 1);
        if (tpl < 0) { snprintf(why, whyLen, "%s: erro ao preparar HTTP 0x%08X", host, tpl); return 3; }
        sceHttpSetConnectTimeOut(tpl, 20 * 1000 * 1000); sceHttpSetResolveTimeOut(tpl, 20 * 1000 * 1000);
        ((int (*)(int, int))sceHttpSetAutoRedirect)(tpl, 1); // segue redirecionamentos sozinho quando puder
        int conn = sceHttpCreateConnectionWithURL(tpl, url, true);
        int req = conn >= 0 ? sceHttpCreateRequestWithURL(conn, ORBIS_METHOD_GET, url, 0) : -1;
        int32_t status = 0; int result = 3; bool again = false; int r = 0;
        if (req >= 0 && base > 0) {
            char range[64]; snprintf(range, sizeof range, "bytes=%lld-", base);
            sceHttpAddRequestHeader(req, "Range", range, 0);
        }
        if (conn < 0) snprintf(why, whyLen, "%s: conexão recusada 0x%08X", host, conn);
        else if (req < 0) snprintf(why, whyLen, "%s: pedido inválido 0x%08X", host, req);
        else if ((r = sceHttpSendRequest(req, nullptr, 0)) < 0) snprintf(why, whyLen, "%s: sem resposta 0x%08X (DNS, TLS ou rede)", host, r);
        else if ((r = sceHttpGetStatusCode(req, &status)) < 0) snprintf(why, whyLen, "%s: resposta inválida 0x%08X", host, r);
        else {
            if (status >= 300 && status < 400) {
                char loc[1024]; if (redirectTarget(req, loc, sizeof loc)) { snprintf(url, sizeof url, "%s", loc); again = true; }
                else snprintf(why, whyLen, "%s: HTTP %d sem endereço de destino", host, (int)status);
                printf("[lume] HTTP %d -> %s\n", (int)status, again ? url : "(sem Location)");
            } else if (status == 200 || status == 206) {
                result = 0;
                int32_t lenType = 0; size_t clen = 0;
                if (sceHttpGetResponseContentLength(req, &lenType, &clen) >= 0 && lenType == ORBIS_HTTP_CONTENTLEN_EXIST) {
                    // Content-Length de uma resposta Range é apenas o trecho
                    // desta conexão. Quando o Archive troca de datanode, esse
                    // valor mudava e a interface parecia voltar ao início.
                    // Se o cabeçalho PKG já está no .part, use o tamanho real
                    // do pacote como total fixo.
                    char pcid[40] = ""; uint64_t psz = 0;
                    long long total = (status == 206 ? base + (long long)clen : (long long)clen);
                    bool pkgTotal = readPkgHeader(part, pcid, &psz) && psz > 0;
                    if (status == 206 && base > 0 && pkgTotal && clen > 0 && base + (long long)clen > (long long)psz) {
                        snprintf(why, whyLen, "%s respondeu um trecho Range incompatível; parcial preservado", host);
                        result = 3;
                    }
                    if (pkgTotal) { total = (long long)psz; lume_dl_set_size(d->game, (long long)psz); }
                    SDL_LockMutex(dlMtx); if (d->total <= 0 || total > d->total || (readPkgHeader(part, pcid, &psz) && psz > 0)) d->total = total; SDL_UnlockMutex(dlMtx);
                }
                if (result != 0) { if (req >= 0) sceHttpAbortRequest(req); }
                else {
                // Mesmo se o servidor ignorar Range (200), anexe somente o
                // trecho depois de `base`; nunca trunque o parcial existente.
                FILE* f = fopen(part, base > 0 ? "ab" : "wb");
                if (!f) { snprintf(why, whyLen, "Não consegui gravar em %s (erro %d)", pkgDir, errno); result = 4; }
                else {
                    uint8_t* buf = (uint8_t*)malloc(256 * 1024);
                    long long got = base, discard = (base > 0 && status == 200) ? base : 0, lastGot = base;
                    uint32_t lastT = SDL_GetTicks(); bool first = base == 0 || status == 200; result = buf ? 0 : 4;
                    if (!buf) snprintf(why, whyLen, "Sem memória para o buffer do download");
                    for (;;) {
                        if (result != 0) break;
                        if (d->cancel) { result = 1; break; }
                        if (d->pause) { result = 5; break; }
                        // 2.4.5: buf é ponteiro; "sizeof buf" lia só 8 bytes por chamada
                        // (download do CDN da PlayStation ficava muito lento em jogos grandes).
                        int n = sceHttpReadData(req, buf, 256 * 1024);
                        if (n < 0) { snprintf(why, whyLen, "%s: conexão caiu em %lld MB (0x%08X); parcial preservado", host, got / 1048576, n); result = 3; break; }
                        if (n == 0) break;
                        if (first) {
                            first = false;
                            if (n < 4 || memcmp(buf, "\x7F" "CNT", 4) != 0) { snprintf(why, whyLen, "%s entregou uma página, não o PKG; parcial preservado", host); result = 2; break; }
                        }
                        uint8_t* w = buf; size_t wn = (size_t)n;
                        if (discard > 0) { long long skip = discard < (long long)wn ? discard : (long long)wn; discard -= skip; w += skip; wn -= (size_t)skip; }
                        if (wn && fwrite(w, 1, wn, f) != wn) { snprintf(why, whyLen, "Erro ao gravar em %s (erro %d)", pkgDir, errno); result = 4; break; }
                        got += (long long)wn;
                        uint32_t now = SDL_GetTicks();
                        if (now - lastT >= 500) {
                            float sp = (got - lastGot) / 1048576.f / ((now - lastT) / 1000.f);
                            SDL_LockMutex(dlMtx);
                            d->got = got; d->speed = d->speed > 0 ? d->speed * .6f + sp * .4f : sp;
                            d->eta = (d->total > 0 && d->speed > .05f) ? (int)((d->total - got) / 1048576.f / d->speed) : 0;
                            d->changed = true;
                            SDL_UnlockMutex(dlMtx);
                             // Make the checkpoint durable before continuing.
                             // A forced shutdown must not lose acknowledged bytes.
                             fflush(f);
                            lastGot = got; lastT = now;
                        }
                    }
                    fclose(f);
                    free(buf);
                    if (result == 0) {
                        char cid[40] = ""; uint64_t psz = 0;
                        bool valid = readPkgHeader(part, cid, &psz);
                        if (!valid) { snprintf(why, whyLen, "%s entregou uma resposta sem cabeçalho PKG; parcial preservado", host); result = 2; }
                        else if (got > (long long)psz) { snprintf(why, whyLen, "%s: parcial maior que o PKG declarado; parcial preservado", host); result = 2; }
                        else if (got < (long long)psz) { snprintf(why, whyLen, "%s: conexão terminou em %lld de %lld MB; parcial preservado", host, got / 1048576, (long long)psz / 1048576); result = 3; }
                        else if (remove(path), rename(part, path) != 0) { snprintf(why, whyLen, "Não consegui renomear o arquivo (erro %d)", errno); result = 4; }
                    }
                    SDL_LockMutex(dlMtx); d->got = got; SDL_UnlockMutex(dlMtx);
                }
                }
            } else {
                snprintf(why, whyLen, "%s: HTTP %d%s", host, (int)status, status == 403 ? " (bloqueado pelo servidor)" : (status == 404 ? " (não encontrado)" : ""));
                // 5xx/408/425/429 são temporários: mantenha o .part para
                // a próxima tentativa.  401/403/404 continuam definitivos.
                result = transientHttpStatus((int)status) ? 3 : (status >= 400 ? 2 : 3);
            }
        }
        if (why[0]) printf("[lume] %s\n", why);
        if (req >= 0) sceHttpDeleteRequest(req);
        if (conn >= 0) sceHttpDeleteConnection(conn);
        sceHttpDeleteTemplate(tpl);
        if (!again) return result;
    }
    snprintf(why, whyLen, "%s: redirecionamentos demais", host);
    return 3;
}

// ---- HTTPS próprio (BearSSL) para servidores com certificado ECDSA, que o SSL do PS4 recusa
// (ex.: pkg-zone.com, erro 0x809517D5). O mesmo cliente foi testado no PC com tools/https-test.
static int ps4Connect(void*, const char* host, int port, char* why, int whyLen) {
    struct in_addr ip; memset(&ip, 0, sizeof ip);
    if (inet_pton(AF_INET, host, &ip) != 1) {
        int rid = sceNetResolverCreate("lumeDns", netMemId, 0);
        if (rid < 0) { snprintf(why, whyLen, "%s: DNS indisponível 0x%08X", host, rid); return -1; }
        OrbisNetInAddr a; memset(&a, 0, sizeof a);
        int r = sceNetResolverStartNtoa(rid, host, &a, 0, 0, 0);
        sceNetResolverDestroy(rid);
        if (r < 0) { snprintf(why, whyLen, "%s: DNS falhou 0x%08X", host, r); return -1; }
        memcpy(&ip, &a, sizeof ip);
    }
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) { snprintf(why, whyLen, "%s: socket falhou (erro %d)", host, errno); return -1; }
    struct timeval tv; tv.tv_sec = 30; tv.tv_usec = 0;
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof tv);
    struct sockaddr_in sa; memset(&sa, 0, sizeof sa);
    sa.sin_family = AF_INET; sa.sin_port = htons((uint16_t)port); sa.sin_addr = ip;
    if (connect(fd, (struct sockaddr*)&sa, sizeof sa) != 0) { snprintf(why, whyLen, "%s: conexão recusada (erro %d)", host, errno); close(fd); return -1; }
    return fd;
}
// Igual ao ps4Connect, mas com tempo limite de conexão (jogos na rede): "user" aponta para uma struct
// cujo 1º campo é o tempo limite em ms. Sem isso, um servidor desligado prende o app por ~1 minuto.
static int ps4ConnectTO(void* user, const char* host, int port, char* why, int whyLen) {
    int toMs = user ? *(int*)user : 8000; if (toMs <= 0) toMs = 8000;
    struct in_addr ip; memset(&ip, 0, sizeof ip);
    if (inet_pton(AF_INET, host, &ip) != 1) {
        int rid = sceNetResolverCreate("lumeDns2", netMemId, 0);
        if (rid < 0) { snprintf(why, whyLen, "%s: DNS indisponível 0x%08X", host, rid); return -1; }
        OrbisNetInAddr a; memset(&a, 0, sizeof a);
        int r = sceNetResolverStartNtoa(rid, host, &a, toMs * 1000, 1, 0);
        sceNetResolverDestroy(rid);
        if (r < 0) { snprintf(why, whyLen, "%s: endereço não encontrado (DNS 0x%08X)", host, r); return -1; }
        memcpy(&ip, &a, sizeof ip);
    }
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) { snprintf(why, whyLen, "%s: socket falhou (erro %d)", host, errno); return -1; }
    struct timeval tv; tv.tv_sec = 30; tv.tv_usec = 0;
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof tv);
    struct sockaddr_in sa; memset(&sa, 0, sizeof sa);
    sa.sin_family = AF_INET; sa.sin_port = htons((uint16_t)port); sa.sin_addr = ip;
    int fl = fcntl(fd, F_GETFL, 0); fcntl(fd, F_SETFL, fl | O_NONBLOCK);
    int r = connect(fd, (struct sockaddr*)&sa, sizeof sa);
    if (r != 0 && errno != EINPROGRESS) { snprintf(why, whyLen, "%s:%d: conexão recusada (erro %d)", host, port, errno); close(fd); return -1; }
    if (r != 0) {
        fd_set w; FD_ZERO(&w); FD_SET(fd, &w);
        struct timeval t2; t2.tv_sec = toMs / 1000; t2.tv_usec = (toMs % 1000) * 1000;
        r = select(fd + 1, nullptr, &w, nullptr, &t2);
        if (r <= 0) { snprintf(why, whyLen, "%s:%d: sem resposta (servidor desligado ou porta fechada)", host, port); close(fd); return -1; }
        int err = 0; socklen_t el = sizeof err; getsockopt(fd, SOL_SOCKET, SO_ERROR, &err, &el);
        if (err) { snprintf(why, whyLen, "%s:%d: conexão recusada (erro %d)", host, port, err); close(fd); return -1; }
    }
    fcntl(fd, F_SETFL, fl);
    return fd;
}
static int ps4Read(void*, int h, unsigned char* b, size_t n) { for (;;) { ssize_t r = recv(h, b, n, 0); if (r < 0 && errno == EINTR) continue; return (int)r; } }
static int ps4Write(void*, int h, const unsigned char* b, size_t n) { for (;;) { ssize_t r = send(h, b, n, 0); if (r < 0 && errno == EINTR) continue; return (int)r; } }
static void ps4Close(void*, int h) { close(h); }
static void ps4Entropy(void*, unsigned char* out, size_t n) {
    // Mistura do contador de ciclos (com variação entre chamadas ao sistema), relógio e endereços.
    static uint64_t counter = 0;
    uint64_t s = (uint64_t)time(nullptr) ^ ((uint64_t)SDL_GetTicks() << 32) ^ (uint64_t)(uintptr_t)out ^ (++counter * 0x9E3779B97F4A7C15ull);
    for (size_t i = 0; i < n; i++) {
        uint64_t t = __builtin_ia32_rdtsc(); sched_yield(); uint64_t t2 = __builtin_ia32_rdtsc();
        s ^= t + (t2 - t) * 0xBF58476D1CE4E5B9ull; s ^= s >> 31; s *= 0x94D049BB133111EBull; s ^= s >> 29;
        out[i] = (unsigned char)(s >> 24);
    }
}
// Data de compilação do app em segundos Unix (__DATE__ = "Mmm dd aaaa"), usada se o relógio falhar.
static long long buildEpoch() {
    static const char* M = "JanFebMarAprMayJunJulAugSepOctNovDec";
    const char* d = __DATE__; int mon = 0; for (int i = 0; i < 12; i++) if (!strncmp(d, M + i * 3, 3)) mon = i + 1;
    int day = atoi(d + 4), y = atoi(d + 7);
    // dias desde 1970-01-01 (algoritmo civil -> dias)
    int yy = y - (mon <= 2), era = yy / 400, yoe = yy - era * 400, mp = (mon + 9) % 12;
    int doy = (153 * mp + 2) / 5 + day - 1, doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    return (long long)(era * 146097 + doe - 719468) * 86400;
}

// Hora atual para a BearSSL conferir a validade do certificado. O time() da libc do OpenOrbis
// não devolve a hora no PS4 (a 1.2.0 falhou com BearSSL 53 = TIME_UNKNOWN); usamos o kernel.
static void ps4Now(void*, uint32_t* days, uint32_t* secs) {
    long long t = 0;
    OrbisKernelTimeval tv; memset(&tv, 0, sizeof tv);
    if (sceKernelGettimeofday(&tv) == 0) t = (long long)tv.tv_sec;
    if (t < 1700000000) { time_t c = time(nullptr); if ((long long)c > t) t = (long long)c; }
    static bool logged = false;
    // relógio zerado ou atrasado (pilha fraca): a data nunca é anterior à montagem do app, senão nenhum certificado vale
    if (t < 1700000000 || t < buildEpoch() - 86400) { t = buildEpoch() + 86400; if (!logged) printf("[lume] relogio do aparelho atrasado; usando a data de compilacao\n"); }
    else if (!logged) printf("[lume] relogio do console: %lld\n", t);
    logged = true;
    *days = (uint32_t)(t / 86400 + 719528); *secs = (uint32_t)(t % 86400);
}

struct TlsDl {
    Dl* d; FILE* f; char part[300]; long long got, base, lastGot;
    long long expected;
    uint32_t lastT, lowSince;
    float peakSpeed;
    // Alguns relays/datanodes ignoram Range e devolvem o arquivo inteiro (200).
    // Nessa situação não podemos truncar o .part: descartamos os bytes que já
    // estão nele e anexamos somente o restante da resposta.
    long long discard;
    // BearSSL pode entregar os primeiros bytes do corpo em blocos menores que
    // quatro bytes.  O cabeçalho do PKG precisa ser acumulado antes de ser
    // validado; rejeitar o primeiro bloco curto fazia o download parecer
    // reiniciar e ainda apagava o .part.
    unsigned char prefix[4]; int prefixLen;
    bool first, resumed, notPkg, writeErr, slowAbort, rangeMismatch;
};
static long long pkgPartSize(const char* p) { struct stat st; return stat(p, &st) == 0 ? (long long)st.st_size : -1; }
static bool pkgPartLooksValid(const char* p) {
    FILE* f = fopen(p, "rb"); if (!f) return false;
    unsigned char h[4] = {}; size_t n = fread(h, 1, sizeof h, f); fclose(f);
    return n == sizeof h && memcmp(h, "\x7F" "CNT", 4) == 0;
}
// Uma queda pode acontecer depois que o último bloco foi gravado, mas antes
// de o servidor fechar a resposta. Nesse caso o .part já é um PKG completo;
// não faça outro pedido Range (que normalmente volta 416), apenas finalize o
// rename. O parcial continua sendo a fonte de verdade e nunca é apagado.
static bool finishCompletePkgPart(const char* part, const char* path, Dl* d) {
    char cid[40] = ""; uint64_t size = 0;
    if (!readPkgHeader(part, cid, &size) || size == 0) return false;
    long long have = pkgPartSize(part); if (have < 0 || (uint64_t)have < size) return false;
    if (d) { SDL_LockMutex(dlMtx); d->got = (long long)size; d->total = (long long)size; d->changed = true; SDL_UnlockMutex(dlMtx); }
    remove(path);
    return rename(part, path) == 0;
}
static int tlsHeaders(void* u, int status, long long clen) {
    TlsDl* t = (TlsDl*)u;
    // Content-Length de 206 representa apenas o restante; o total esperado
    // é sempre contado desde o início do PKG.
    t->expected = clen > 0 ? (status == 206 ? t->base + clen : clen) : 0;
    // Um servidor que ignora Range devolve 200. Em vez de apagar o parcial,
    // mantemos o arquivo e descartamos os primeiros `base` bytes da resposta.
    // Assim a retomada continua funcionando mesmo quando o relay não repassa
    // Range corretamente.
    if (t->base > 0 && status == 200) {
        t->discard = t->base;
        t->first = true; // a resposta 200 começa novamente no cabeçalho do PKG
        t->resumed = true;
    } else {
        t->discard = 0;
        t->resumed = t->base > 0 && status == 206;
    }
    if (!t->f) { t->writeErr = true; return 1; }
    // 2.4.9: cada conexão reinicia a janela do vigia. 200 a um Range não reconecta por lentidão.
    lume_sw_start(&t->d->sw, (long long)SDL_GetTicks(), !(t->base > 0 && status == 200));
    char pcid[40] = ""; uint64_t psz = 0;
    bool pkgTotal = readPkgHeader(t->part, pcid, &psz) && psz > 0;
    // Nunca anexe um 206 que não corresponda ao ponto salvo. Sem esta trava,
    // um datanode que respondesse com o arquivo desde o byte zero duplicaria
    // o .part e poderia fazê-lo parecer maior que o PKG real.
    if (status == 206 && t->base > 0 && pkgTotal && clen > 0 && t->base + clen > (long long)psz) {
        t->rangeMismatch = true;
        return 1;
    }
    SDL_LockMutex(dlMtx);
    t->d->got = t->got;
    // Em 206, Content-Length é o restante; em 200 é o tamanho total. Não
    // zere o total quando o CDN omite Content-Length numa reconexão.
    if (pkgTotal) { t->d->total = (long long)psz; lume_dl_set_size(t->d->game, (long long)psz); }
    else if (clen > 0 && (t->d->total <= 0 || (status == 206 ? t->base + clen : clen) > t->d->total))
        t->d->total = status == 206 ? t->base + clen : clen;
    SDL_UnlockMutex(dlMtx);
    return 0;
}
static int tlsConsume(TlsDl* t, const unsigned char* b, size_t n) {
    if (!n) return 0;
    if (t->discard > 0) {
        long long skip = t->discard < (long long)n ? t->discard : (long long)n;
        t->discard -= skip;
        b += (size_t)skip;
        n -= (size_t)skip;
        if (!n) return 0;
    }
    if (fwrite(b, 1, n, t->f) != n) { t->writeErr = true; return 1; }
    t->got += (long long)n;
    uint32_t now = SDL_GetTicks();
    if (now - t->lastT >= 500) {
        float sp = (t->got - t->lastGot) / 1048576.f / ((now - t->lastT) / 1000.f);
        // O watchdog antigo abortava o socket a cada 15 s e criava o loop
        // "baixa, volta ao início". Desde a 2.4.9 quem decide é o vigia de
        // lume_velocidade.h (média de 10 s, 30 s abaixo de 30% da melhor
        // marca, espera que dobra quando reconectar não ajuda), sempre
        // retomando por Range no mesmo .part.
        if (sp > t->peakSpeed) t->peakSpeed = sp;
        t->lowSince = 0;
        SDL_LockMutex(dlMtx);
        Dl* d = t->d; d->got = t->got; d->speed = d->speed > 0 ? d->speed * .6f + sp * .4f : sp;
        d->eta = (d->total > 0 && d->speed > .05f) ? (int)((d->total - t->got) / 1048576.f / d->speed) : 0;
        d->changed = true;
        SDL_UnlockMutex(dlMtx);
        // Make the resumable point durable before the connection is allowed
        // to continue. A crash or forced shutdown may otherwise leave the
        // stdio buffer ahead of the on-disk .part size.
        fflush(t->f);
        t->lastGot = t->got; t->lastT = now;
        if (lume_sw_sample(&d->sw, (long long)now, t->got - t->base)) { t->slowAbort = true; return 1; }
    }
    return 0;
}

static int tlsData(void* u, const unsigned char* b, size_t n) {
    TlsDl* t = (TlsDl*)u;
    if (t->d->cancel || t->d->pause) return 1;
    // Só valide o cabeçalho quando a resposta começa no byte zero. Em uma
    // retomada 206 o primeiro bloco começa no meio do PKG; em uma resposta 200
    // com Range ignorado, valide antes de descartar o prefixo.
    if (t->first) {
        size_t need = (size_t)(4 - t->prefixLen);
        size_t take = need < n ? need : n;
        memcpy(t->prefix + t->prefixLen, b, take);
        t->prefixLen += (int)take;
        if (t->prefixLen < 4) return 0;
        if (memcmp(t->prefix, "\x7F" "CNT", 4) != 0) { t->notPkg = true; return 1; }
        t->first = false;
        // Os quatro bytes ficaram em prefix[]. Consuma-os agora, depois o
        // restante do bloco atual; isso mantém o descarte do prefixo 200->Range
        // correto mesmo quando o TLS dividiu o cabeçalho em vários callbacks.
        if (tlsConsume(t, t->prefix, 4)) return 1;
        b += take; n -= take;
    }
    return tlsConsume(t, b, n);
}

// Mesmo contrato do downloadPkg (0 ok, 1 cancelado, 2 não é PKG/erro HTTP, 3 rede/TLS, 4 gravação).
static int downloadPkgTls(const char* url, const char* path, Dl* d, char* why, int whyLen, const char* extraHeaders, int* statusOut) {
    char part[300]; snprintf(part, sizeof part, "%s.part", path); why[0] = 0;
    if (finishCompletePkgPart(part, path, d)) { if (statusOut) *statusOut = 200; return 0; }
    long long have = pkgPartSize(part);
    if (have > 0 && !pkgPartLooksValid(part)) {
        snprintf(why, whyLen, "O parcial existente não começa com \\x7FCNT; ele foi preservado. Exclua-o manualmente para iniciar do zero.");
        if (statusOut) *statusOut = 0;
        return 2;
    }
    if (have > 0) {
        char oldCid[40] = ""; uint64_t oldSize = 0;
        if (readPkgHeader(part, oldCid, &oldSize) && oldSize > 0 && (uint64_t)have > oldSize) {
            snprintf(why, whyLen, "O parcial existente (%lld bytes) ficou maior que o PKG declarado (%llu); ele foi preservado. Exclua-o manualmente para iniciar do zero.", have, (unsigned long long)oldSize);
            if (statusOut) *statusOut = 0;
            return 2;
        }
    }
    TlsDl t; memset(&t, 0, sizeof t); t.d = d; snprintf(t.part, sizeof t.part, "%s", part);
    t.base = have > 0 ? have : 0; t.got = t.base; t.first = t.base == 0; t.lastT = SDL_GetTicks();
    t.f = fopen(part, t.base ? "ab" : "wb");
    if (!t.f) { snprintf(why, whyLen, "Não consegui gravar em %s (erro %d)", pkgDir, errno); return 4; }
    LumeNet net; memset(&net, 0, sizeof net);
    net.user = &t; net.connect = ps4Connect; net.read = ps4Read; net.write = ps4Write; net.close = ps4Close;
    net.entropy = ps4Entropy; net.now = ps4Now; net.onHeaders = tlsHeaders; net.onData = tlsData;
    char hdr[1800] = "";
    if (extraHeaders) snprintf(hdr, sizeof hdr, "%s", extraHeaders);
    if (t.base > 0) {
        size_t n = strlen(hdr);
        if (n && hdr[n - 1] != '\n' && n + 2 < sizeof hdr) { hdr[n++] = '\r'; hdr[n++] = '\n'; hdr[n] = 0; }
        snprintf(hdr + strlen(hdr), sizeof hdr - strlen(hdr), "Range: bytes=%lld-\r\n", t.base);
        printf("[lume] pkg: continuando de %lld bytes\n", t.base);
    }
    net.extraHeaders = hdr[0] ? hdr : nullptr;
    SDL_LockMutex(dlMtx); d->got = t.got; SDL_UnlockMutex(dlMtx);
    int r = lume_https_get(url, &net, why, whyLen);
    if (statusOut) *statusOut = r;
    fclose(t.f);
    int result;
    if (d->cancel) result = 1;
    else if (d->pause) result = 5;
    else if (t.slowAbort) { snprintf(why, whyLen, "Velocidade baixa por 30 s; reconectando do ponto atual"); result = 3; }
    else if (t.rangeMismatch) { snprintf(why, whyLen, "O Archive respondeu um trecho Range incompatível; parcial preservado"); result = 3; }
    else if (t.notPkg) { snprintf(why, whyLen, "O servidor respondeu, mas não com um PKG (item não existe lá?)"); result = 2; }
    else if (r >= 200 && r < 300 && t.discard > 0) { snprintf(why, whyLen, "A resposta terminou antes do ponto parcial; tentando novamente"); result = 3; }
    else if (t.writeErr) { snprintf(why, whyLen, "Erro ao gravar em %s (erro %d)", pkgDir, errno); result = 4; }
    else if (r >= 200 && r < 300 && t.got > 0) {
        // Nunca transforme uma conexão encerrada cedo em arquivo concluído.
        // Alguns servidores fecham uma resposta 200 sem sinalizar erro; nesse
        // caso o app precisa manter o .part e reconectar por Range.
        uint64_t pkgSize = 0; char cid[40] = "";
        bool headerSize = readPkgHeader(part, cid, &pkgSize) && pkgSize > 0;
        bool complete = headerSize ? t.got >= (long long)pkgSize : (t.expected > 0 && t.got >= t.expected);
        if (headerSize && t.got > (long long)pkgSize) { snprintf(why, whyLen, "O parcial ficou maior que o PKG declarado; parcial preservado"); result = 2; }
        else if (complete) result = 0;
        else { snprintf(why, whyLen, "Conexão terminou antes do fim (%lld bytes); parcial preservado", t.got); result = 3; }
    }
    else if (r >= 400) result = transientHttpStatus(r) ? 3 : 2;
    else { if (!why[0]) snprintf(why, whyLen, "Falha desconhecida (%d)", r); result = 3; }
    if (result == 0) { remove(path); if (rename(part, path) != 0) { snprintf(why, whyLen, "Não consegui renomear o arquivo (erro %d)", errno); result = 4; } }
    // Falhas de rede/TLS, HTTP transitório, pausa e cancelamento preservam o
    // parcial para a próxima tentativa. Assim, cancelar um PKG e pressionar
    // "Tentar de novo" continua pelo Range, em vez de começar do zero.
    // Nenhuma falha apaga o .part. A única remoção fica na ação explícita
    // LUME_ACT_DELETE_PKG; uma nova tentativa sempre parte de t.base.
    if (result != 0 && result != 1 && result != 3 && result != 5) {
        printf("[lume] pkg: falha, parcial preservado em %s\n", part);
        if (why[0]) { size_t n = strlen(why); if (n + 22 < (size_t)whyLen) snprintf(why + n, (size_t)whyLen - n, " (parcial preservado)"); }
    }
    SDL_LockMutex(dlMtx); d->got = t.got; SDL_UnlockMutex(dlMtx);
    if (why[0] && result != 0) printf("[lume] https: %s\n", why);
    return result;
}

// ---- instalação pelo serviço de download/instalação do sistema (Bgft), como o Remote PKG Installer.
// O sistema instala em segundo plano (com a notificação dele); o app só registra e acompanha.
static bool bgftReady = false;
static char bgftWhy[120] = "";
static bool bgftInit() {
    if (bgftReady) return true;
    // mesma ordem do Remote PKG Installer: AppInstUtil, depois Bgft
    int r = (int)sceSysmoduleLoadModuleInternal(ORBIS_SYSMODULE_INTERNAL_APP_INST_UTIL);
    printf("[lume] modulo APP_INST_UTIL = 0x%08X\n", r);
    if (r >= 0) { int a = sceAppInstUtilInitialize(); printf("[lume] sceAppInstUtilInitialize = 0x%08X\n", a); }
    r = (int)sceSysmoduleLoadModuleInternal(ORBIS_SYSMODULE_INTERNAL_BGFT);
    if (r < 0) { snprintf(bgftWhy, sizeof bgftWhy, "módulo Bgft 0x%08X", r); printf("[lume] %s\n", bgftWhy); return false; }
    static OrbisBgftInitParams p; memset(&p, 0, sizeof p);
    p.heapSize = 0x100000; p.heap = malloc(p.heapSize);
    if (!p.heap) { snprintf(bgftWhy, sizeof bgftWhy, "sem memória"); return false; }
    memset(p.heap, 0, p.heapSize);
    r = sceBgftServiceIntInit(&p);
    printf("[lume] sceBgftServiceIntInit = 0x%08X\n", r);
    if (r < 0) { snprintf(bgftWhy, sizeof bgftWhy, "sceBgftServiceIntInit 0x%08X", r); return false; }
    bgftReady = true; return true;
}

// ---- 2.2.2: instalação pelo AppInstUtil (sceAppInstUtilInstallByPackage), o caminho que as lojas
// homebrew atuais (Store, Itemzflow) usam com o GoldHEN. O Bgft "Int" (acima) nunca funcionou no console
// do usuário (desde a 1.2.1) e fica só como reserva. A função não está nos stubs do OpenOrbis: é achada
// em tempo de execução no módulo do sistema (sceKernelDlsym), como os cores do Lume.
struct AiuMeta { const char* uri; const char* exUri; const char* playgoScenarioId; const char* contentId; const char* contentName; const char* iconUrl; };
typedef int (*AiuInstallFn)(AiuMeta* meta, void* pkgInfo, void* playgoInfo);
static AiuInstallFn aiuInstallFn = nullptr; static bool aiuTried = false; static char aiuWhy[120] = "";
static SDL_mutex* aiuMtx = nullptr;
static bool aiuInit() {
    if (aiuInstallFn) return true;
    if (aiuTried) return false;
    aiuTried = true;
    int r = (int)sceSysmoduleLoadModuleInternal(ORBIS_SYSMODULE_INTERNAL_APP_INST_UTIL);
    if (r >= 0) { int a = sceAppInstUtilInitialize(); printf("[lume] AppInstUtil: modulo 0x%08X, init 0x%08X\n", r, a); }
    void* fn = nullptr;
    int h = (int)sceKernelLoadStartModule("/system/common/lib/libSceAppInstUtil.sprx", 0, nullptr, 0, nullptr, nullptr);
    if (h >= 0) sceKernelDlsym(h, "sceAppInstUtilInstallByPackage", &fn);
    if (!fn) { // o módulo já carregado pelo sysmodule: procura pela lista de módulos do app
        static OrbisKernelModule mods[256]; size_t n = 0;
        if (sceKernelGetModuleList(mods, 256, &n) == 0)
            for (size_t i = 0; i < n && i < 256 && !fn; i++) {
                OrbisKernelModuleInfo mi; memset(&mi, 0, sizeof mi); mi.size = sizeof mi;
                if (sceKernelGetModuleInfo(mods[i], &mi) == 0 && strstr(mi.name, "AppInstUtil")) sceKernelDlsym((int32_t)mods[i], "sceAppInstUtilInstallByPackage", &fn);
            }
    }
    printf("[lume] AppInstUtil: LoadStartModule 0x%08X, InstallByPackage %s\n", (unsigned)h, fn ? "achada" : "NAO achada");
    if (!fn) { snprintf(aiuWhy, sizeof aiuWhy, "função de instalação do sistema não encontrada"); return false; }
    aiuInstallFn = (AiuInstallFn)fn; aiuMtx = SDL_CreateMutex();
    return true;
}
// Pede ao PS4 para instalar o PKG em uri (caminho no console ou http://). 0 = o sistema aceitou.
static int aiuInstall(const char* uri, const char* title) {
    if (!aiuInit()) return -1;
    AiuMeta m = {uri, "", "", "", title ? title : "", ""};
    // pkgInfo (saída: Content ID + tipo) e PlayGoInfo (~10 KB): buffers zerados com folga
    void* pkgInfo = calloc(1, 0x1000); void* playgo = calloc(1, 0x10000);
    if (!pkgInfo || !playgo) { free(pkgInfo); free(playgo); return -1; }
    if (aiuMtx) SDL_LockMutex(aiuMtx);
    int r = aiuInstallFn(&m, pkgInfo, playgo);
    if (aiuMtx) SDL_UnlockMutex(aiuMtx);
    printf("[lume] AppInstUtil: instalar %s = 0x%08X\n", uri, (unsigned)r);
    free(pkgInfo); free(playgo);
    return r;
}
// Acompanha uma instalação do AppInstUtil pelo Content ID. 1 = terminou (instalado), -1 = falhou,
// 0 = em andamento (pct = 0..100).
static int aiuPoll(const char* cid, uint32_t since, bool* sawBusy, int* pct) {
    uint32_t p = 0; int r = sceAppInstUtilGetInstallProgress(cid, &p);
    bool busy = sceAppInstUtilAppIsInInstalling(cid);
    if (busy) *sawBusy = true;
    if (r >= 0 && busy) { *pct = p > 100 ? 100 : (int)p; return 0; }
    int32_t exists = 0; char tid[10]; memcpy(tid, cid + 7, 9); tid[9] = 0;
    bool there = sceAppInstUtilAppExists(tid, &exists) >= 0 && exists;
    uint32_t age = SDL_GetTicks() - since;
    if (!busy && there && (*sawBusy ? age > 2000 : age > 30000)) return 1; // saiu da fila e o app existe (reinstalação: espera mais)
    if (!busy && !there && age > 90000) return -1;   // 1,5 min sem começar nem aparecer
    if (r >= 0) *pct = p > 100 ? 100 : (int)p;
    return 0;
}

// ---- servidor HTTP interno (127.0.0.1) que entrega os PKG da pasta para o Bgft, como o
// Remote PKG Installer faz a partir do PC. Suporta GET/HEAD com Range.
static int srvPort = 0;
static bool safeName(const char* s) { if (!*s) return false; for (; *s; s++) { char c = *s; if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-' || c == '.')) return false; } return true; }
static bool sendAll(int fd, const void* b, size_t n) { const char* p = (const char*)b; while (n) { ssize_t r = send(fd, p, n, 0); if (r <= 0) { if (r < 0 && errno == EINTR) continue; return false; } p += r; n -= (size_t)r; } return true; }
static int srvClient(void* arg) {
    int fd = (int)(intptr_t)arg;
    char req[8192]; int n = 0;
    while (n < (int)sizeof req - 1) { ssize_t r = recv(fd, req + n, sizeof req - 1 - n, 0); if (r <= 0) break; n += (int)r; req[n] = 0; if (strstr(req, "\r\n\r\n")) break; }
    req[n] = 0;
    bool head = !strncmp(req, "HEAD ", 5);
    const char* p = strchr(req, ' '); char name[200] = "";
    if (p && p[1] == '/') { p += 2; int k = 0; while (*p && *p != ' ' && *p != '?' && k < 199) name[k++] = *p++; name[k] = 0; }
    char path[300]; snprintf(path, sizeof path, "%s/%s", pkgDir, name);
    FILE* f = safeName(name) ? fopen(path, "rb") : nullptr;
    if (!f) { const char* nf = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"; sendAll(fd, nf, strlen(nf)); close(fd); return 0; }
    fseeko(f, 0, SEEK_END); long long size = (long long)ftello(f);
    long long a = 0, b = size - 1; bool range = false;
    const char* rg = nullptr; // busca "Range: bytes=" sem diferenciar maiúsculas (não há strcasestr na libc do OpenOrbis)
    for (const char* q = req; *q; q++) if (*q == '\n' && !strncasecmp(q + 1, "range: bytes=", 13)) { rg = q; break; }
    if (rg) { rg += 14; a = atoll(rg); const char* dash = strchr(rg, '-'); if (dash && dash[1] >= '0' && dash[1] <= '9') b = atoll(dash + 1); if (b >= size) b = size - 1; range = a <= b; }
    char hdr[400];
    if (range) snprintf(hdr, sizeof hdr, "HTTP/1.1 206 Partial Content\r\nContent-Type: application/octet-stream\r\nAccept-Ranges: bytes\r\nContent-Range: bytes %lld-%lld/%lld\r\nContent-Length: %lld\r\nConnection: close\r\n\r\n", a, b, size, b - a + 1);
    else snprintf(hdr, sizeof hdr, "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nAccept-Ranges: bytes\r\nContent-Length: %lld\r\nConnection: close\r\n\r\n", size);
    bool ok = sendAll(fd, hdr, strlen(hdr));
    if (ok && !head) {
        static const size_t BUF = 256 * 1024; char* buf = (char*)malloc(BUF);
        fseeko(f, a, SEEK_SET); long long left = b - a + 1;
        while (buf && left > 0) { size_t want = left > (long long)BUF ? BUF : (size_t)left; size_t got = fread(buf, 1, want, f); if (!got || !sendAll(fd, buf, got)) break; left -= (long long)got; }
        free(buf);
    }
    fclose(f); close(fd);
    return 0;
}
static int srvMain(void* arg) {
    int ls = (int)(intptr_t)arg;
    for (;;) { int c = accept(ls, nullptr, nullptr); if (c < 0) { SDL_Delay(50); continue; } SDL_Thread* t = SDL_CreateThread(srvClient, "lume-srv", (void*)(intptr_t)c); if (t) SDL_DetachThread(t); else close(c); }
    return 0;
}
static bool ensureServer() {
    if (srvPort) return true;
    int ls = socket(AF_INET, SOCK_STREAM, 0); if (ls < 0) return false;
    int one = 1; setsockopt(ls, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
    for (int port = 12850; port < 12870; port++) {
        struct sockaddr_in sa; memset(&sa, 0, sizeof sa); sa.sin_family = AF_INET; sa.sin_port = htons((uint16_t)port); sa.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        if (bind(ls, (struct sockaddr*)&sa, sizeof sa) == 0 && listen(ls, 16) == 0) {
            SDL_Thread* t = SDL_CreateThread(srvMain, "lume-srv-main", (void*)(intptr_t)ls);
            if (!t) break;
            SDL_DetachThread(t); srvPort = port; printf("[lume] servidor local de PKG na porta %d\n", port); return true;
        }
    }
    close(ls); return false;
}

static bool readPkgHeader(const char* path, char* contentId, uint64_t* size) {
    FILE* f = fopen(path, "rb"); if (!f) return false;
    uint8_t h[0x440]; bool ok = fread(h, 1, sizeof h, f) == sizeof h; fclose(f);
    if (!ok || memcmp(h, "\x7F" "CNT", 4) != 0) return false;
    memcpy(contentId, h + 0x40, 36); contentId[36] = 0;
    uint64_t s = 0; for (int i = 0; i < 8; i++) s = (s << 8) | h[0x430 + i];
    *size = s; return true;
}

// Tipo de conteúdo do PKG (cabeçalho 0x74, big-endian): 0x1A aplicativo, 0x1E atualização (patch).
static uint32_t pkgContentType(const char* path) {
    FILE* f = fopen(path, "rb"); if (!f) return 0;
    uint8_t h[0x78]; bool ok = fread(h, 1, sizeof h, f) == sizeof h; fclose(f);
    return ok ? ((uint32_t)h[0x74] << 24 | (uint32_t)h[0x75] << 16 | (uint32_t)h[0x76] << 8 | h[0x77]) : 0;
}
static bool alreadyInstalledCode(int r) { return (uint32_t)r == 0x80990088u || (uint32_t)r == 0x80990015u; }

// Registra a instalação no sistema. Tenta 1) o caminho do arquivo e 2) o servidor HTTP interno.
// Roda fora do mutex (chamadas ao sistema podem demorar); devolve o resultado em out*.
static void registerInstall(Dl& d, int* outState, int* outTask, char* note, int noteLen) {
    char lp[256], sp[256]; existingLocalPath(d, lp, sizeof lp); systemPath(d, sp, sizeof sp);
    uint64_t size = 0; char cid[40];
    *outTask = -1;
    if (!readPkgHeader(lp, cid, &size)) { *outState = LUME_DL_FAILED; snprintf(note, noteLen, "O arquivo não é um PKG válido (baixe de novo)"); return; }
    d.via = 0; d.sawBusy = false;
    { // 2.2.2: AppInstUtil (o mesmo caminho das lojas homebrew com GoldHEN)
        char url0[300] = ""; if (ensureServer()) snprintf(url0, sizeof url0, "http://127.0.0.1:%d/%s", srvPort, d.file);
        const char* aTries[2] = {sp, url0[0] ? url0 : nullptr}; int aCodes[2] = {0, 0};
        for (int i = 0; i < 2 && aTries[i]; i++) {
            int r = aiuInstall(aTries[i], lume_game_title(d.game)); aCodes[i] = r;
            if (r == 0) {
                d.via = 1; d.since = SDL_GetTicks(); d.total = (long long)size; d.got = 0; *outState = LUME_DL_INSTALLING;
                snprintf(note, noteLen, i == 0 ? "O PS4 está instalando (veja as notificações); pode continuar usando o app" : "O PS4 está instalando; mantenha o Lume aberto até terminar");
                return;
            }
            if (alreadyInstalledCode(r)) { *outState = LUME_DL_INSTALLED; snprintf(note, noteLen, "Já estava instalado (0x%08X)", (unsigned)r); return; }
        }
        printf("[lume] AppInstUtil recusou (0x%08X / 0x%08X%s%s); tentando o Bgft\n", (unsigned)aCodes[0], (unsigned)aCodes[1], aiuWhy[0] ? ", " : "", aiuWhy);
    }
    if (!bgftInit()) { *outState = LUME_DL_DONE; snprintf(note, noteLen, "Instalação pelo app indisponível (%s). Use o Package Installer do GoldHEN.", bgftWhy); return; }
    char url[300]; int codes[2] = {0, 0}; const char* tries[2] = {sp, nullptr};
    if (ensureServer()) { snprintf(url, sizeof url, "http://127.0.0.1:%d/%s", srvPort, d.file); tries[1] = url; }
    for (int i = 0; i < 2 && tries[i]; i++) {
        OrbisBgftDownloadParamEx p; memset(&p, 0, sizeof p);
        p.params.userId = userId; p.params.entitlementType = 5;
        p.params.id = cid; p.params.contentUrl = tries[i]; p.params.contentExUrl = "";
        p.params.contentName = lume_game_title(d.game); p.params.iconPath = ""; p.params.skuId = "";
        p.params.option = ORBIS_BGFT_TASK_OPT_DISABLE_CDN_QUERY_PARAM; p.params.playgoScenarioId = "0"; p.params.releaseDate = "";
        p.params.packageType = "PS4GD"; p.params.packageSubType = ""; p.params.packageSize = (uint32_t)size;
        p.slot = 0;
        OrbisBgftTaskId task = -1;
        int r = sceBgftServiceIntDownloadRegisterTaskByStorageEx(&p, &task);
        printf("[lume] instalar via %s (%s): registro 0x%08X tarefa %d\n", tries[i], cid, r, (int)task);
        codes[i] = r;
        if (alreadyInstalledCode(r)) { *outState = LUME_DL_INSTALLED; snprintf(note, noteLen, "Já estava instalado (0x%08X)", r); return; }
        if (r < 0) continue;
        int s = sceBgftServiceDownloadStartTask(task);
        printf("[lume] iniciar tarefa %d = 0x%08X\n", (int)task, s);
        if (s < 0) { codes[i] = s; continue; }
        *outTask = task; *outState = LUME_DL_INSTALLING;
        snprintf(note, noteLen, i == 0 ? "O PS4 está instalando; você pode continuar usando o app" : "O PS4 está instalando; mantenha o Lume aberto até a barra chegar ao fim");
        return;
    }
    *outState = LUME_DL_DONE;
    snprintf(note, noteLen, "O PS4 recusou a instalação (arquivo 0x%08X, servidor local 0x%08X). O PKG está em /user/data/pkg para o Package Installer do GoldHEN.", codes[0], codes[1]);
}

static void pollInstall(Dl& d) {
    if (d.via == 1) {
        int pct = 0, st = aiuPoll(d.contentId, d.since, &d.sawBusy, &pct);
        if (st == 1) { d.state = LUME_DL_INSTALLED; snprintf(d.note, sizeof d.note, "Instalado. Você pode excluir o PKG da pasta."); d.task = -1; d.via = 0; }
        else if (st < 0) { d.state = LUME_DL_DONE; snprintf(d.note, sizeof d.note, "A instalação não começou. Veja as notificações do PS4 ou use o Package Installer."); d.task = -1; d.via = 0; }
        else if (d.total > 0) d.got = d.total * pct / 100;
        return;
    }
    OrbisBgftTaskProgress pr; memset(&pr, 0, sizeof pr);
    int r = sceBgftServiceDownloadGetProgress(d.task, &pr);
    if (r < 0) {
        // a tarefa sumiu da lista: o sistema terminou (ou cancelou). Confere se o app existe.
        int32_t exists = 0; char tid[10]; memcpy(tid, d.contentId + 7, 9); tid[9] = 0;
        if (sceAppInstUtilAppExists(tid, &exists) >= 0 && exists) { d.state = LUME_DL_INSTALLED; snprintf(d.note, sizeof d.note, "Instalado. Você pode excluir o PKG da pasta."); }
        else { d.state = LUME_DL_DONE; snprintf(d.note, sizeof d.note, "A instalação parou (0x%08X). Tente de novo ou use o Package Installer.", r); }
        d.task = -1; return;
    }
    if (pr.errorResult != 0) { d.state = LUME_DL_DONE; snprintf(d.note, sizeof d.note, "A instalação falhou (0x%08X)", (unsigned)pr.errorResult); d.task = -1; return; }
    if (pr.length > 0) {
        d.got = pr.transferred; d.total = pr.length;
        if (pr.transferred >= pr.length) { d.state = LUME_DL_INSTALLED; snprintf(d.note, sizeof d.note, "Instalado. Você pode excluir o PKG da pasta."); d.task = -1; }
    }
}

// Thread só de instalação: instala enquanto os downloads continuam na outra.
static int instWorker(void*) {
    for (;;) {
        Dl* next = nullptr;
        SDL_LockMutex(dlMtx);
        for (int i = 0; i < nDl; i++) {
            Dl& d = dls[i]; if (d.removed || d.state != LUME_DL_INSTALLING) continue;
            if (d.task == -1 && !next) { next = &d; d.task = -2; } // -2 = registrando
            else if (d.task >= 0 || (d.via == 1 && d.task != -2)) { int s = d.state; long long g = d.got; pollInstall(d); if (d.state != s || d.got != g) { d.changed = true; if (d.state != s) dlDirty = 1; } }
        }
        SDL_UnlockMutex(dlMtx);
        if (next) {
            int st = LUME_DL_DONE, task = -1; char note[300];
            registerInstall(*next, &st, &task, note, sizeof note);
            SDL_LockMutex(dlMtx);
            char lp[256]; existingLocalPath(*next, lp, sizeof lp); uint64_t sz; readPkgHeader(lp, next->contentId, &sz);
            next->state = st; next->task = next->via == 1 ? 0 : task; snprintf(next->note, sizeof next->note, "%s", note);
            next->changed = true; dlDirty = 1;
            SDL_UnlockMutex(dlMtx);
            continue;
        }
        SDL_Delay(500);
    }
    return 0;
}

// Erros de rede/TLS e alguns HTTP transitórios podem desaparecer na próxima
// tentativa. Permissão, arquivo inexistente e HTML não devem prender a fila.
static bool transientDownloadReason(const char* why) {
    if (!why) return false;
    const char* codes[] = {"HTTP 408", "HTTP 425", "HTTP 429", "HTTP 500", "HTTP 501", "HTTP 502", "HTTP 503", "HTTP 504", "HTTP 505", "HTTP 506", "HTTP 507", "HTTP 508", "HTTP 509", "HTTP 510", "HTTP 511", "sem resposta", "conexão caiu", "conexão recusada", "DNS falhou", "TLS"};
    for (const char* code : codes) if (strstr(why, code)) return true;
    return false;
}

// ------------------------------------------------------------------ torrent (2.4.1)
// Itens cujo link é um magnet (ou um caminho local para .torrent) são baixados pelo backend
// BitTorrent nativo (torrent/). O backend roda um torrent por vez; os outros ficam aguardando.
// Os dados vão para <pkgDir>/lume-torrent (mesma partição: o .pkg final é só renomeado para
// a pasta de PKGs) e o item segue o caminho normal de instalação.
static SDL_mutex* torrentMtx = nullptr;

// Declarada aqui porque a renovação de links fica junto do worker de downloads,
// enquanto a implementação do cliente BearSSL aparece mais abaixo no arquivo.
static char* fetchText(const char* url, int* outLen, char* why, int whyLen);
static char* fetchPage(const char* url, int max, int* outLen, int* status, int* notText, char* why, int whyLen);
static int romListUrls(char urls[][600], int max);   // 2.6.4: renovar link de ROM consulta as listas de ROMs

// 2.5.0: Loja de compactados. O .zip/.7z é baixado em <pasta de PKG>/lume-compactados/<arquivo>; depois de
// extrair, o PKG de dentro vai para a pasta de PKG e "file" passa a ser o nome dele (daí em diante é um PKG comum).
#define COMP_DIR LUME_COMP_DIR
static bool isCompDl(const Dl& d) { return lume_comp_eh(d.file) != 0; }
static void compFileName(int game, char* out, int n) { lume_comp_nome(lume_game_file(game), lume_game_pkg_url(game), out, n); }
static bool isTorrentSource(const char* u) {
    if (!u || !u[0]) return false;
    if (!strncasecmp(u, "magnet:?", 8)) return true;
    size_t n = strlen(u);
    return u[0] == '/' && n > 8 && !strcasecmp(u + n - 8, ".torrent");
}

// Renova a URL do catálogo no próprio cliente PS4/Bartop. O catálogo pode
// mudar o endereço assinado sem mudar o título; a busca é feita por title_id
// e, como fallback, pelo nome. O JSON é apenas consultado, nunca incorporado
// novamente à biblioteca durante um download.
static bool refreshCatalogUrl(const Dl* d, const char* oldUrl, char* out, int outLen) {
    if (!d || !oldUrl || !*oldUrl || !out || outLen <= 0 || isTorrentSource(oldUrl)) return false;
    out[0] = 0;
    const char* titleId = lume_game_title_id(d->game);
    const char* title = lume_game_title(d->game);
    static const char* const feeds[] = {
        CATALOGO_OFICIAL_URL "jogos.json",
        CATALOGO_OFICIAL_URL "dlc.json",
        CATALOGO_OFICIAL_URL "atualizacoes.json",
        CATALOGO_OFICIAL_URL "compactados.json",
        "https://raw.githubusercontent.com/contatorockscoffee-arch/lume-games/main/catalogs/ps4/archive-feed.json",
        "https://raw.githubusercontent.com/contatorockscoffee-arch/lume-games/main/catalogs/ps4/torrent-feed.json",
        "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/games.json",
        "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/updates.json",
        "https://raw.githubusercontent.com/Dinos17/FPKGi-Catalog-Hub/main/ps4/dlc.json"
    };
    // 2.6.4: item de lista de ROMs: o link novo vem da própria lista (a do Lume e as que o usuário colou).
    // Antes só as listas de PKG eram consultadas e a ROM com link vencido (HTTP 410) nunca era renovada.
    // Fila de ROMs e de PKG rodam ao mesmo tempo: a lista de endereços é de cada chamada, nunca static.
    char (*romUrls)[600] = (char (*)[600])malloc(65 * 600); int nRom = 0;
    if (romUrls && lume_game_is_romdl(d->game)) {
        snprintf(romUrls[nRom++], 600, "%s", "https://raw.githubusercontent.com/contatorockscoffee-arch/lume-games/main/desktop/app/archive-roms.json");
        nRom += romListUrls(romUrls + nRom, 64);
    }
    const int nFeeds = (int)(sizeof feeds / sizeof feeds[0]);
    for (int i = 0; i < nRom + nFeeds; i++) {
        const char* feed = i < nRom ? romUrls[i] : feeds[i - nRom];
        int len = 0; char why[120] = "";
        char* json = fetchText(feed, &len, why, sizeof why);
        if (!json) continue;
        int found = i < nRom ? lume_feed_find_rom_url(json, len, title, lume_game_sys(d->game), oldUrl, out, outLen)
                             : lume_feed_find_url(json, len, titleId, title, oldUrl, out, outLen);
        free(json);
        if (found && strcmp(out, oldUrl) != 0) {
            const char* h = strstr(feed, "://"); printf("[lume] renovar link: achado na lista %.60s\n", h ? h + 3 : feed);
            free(romUrls); return true;
        }
        out[0] = 0;
    }
    free(romUrls);
    return false;
}

// antes: 0 = antes de começar ou de retomar; senão, o código HTTP que a URL antiga deu (401/403/404/410).
static bool refreshExpiringUrl(Dl* d, const char* path, const char* listed, char* out, int outLen, int antes = 0) {
    if (!d || !path || !listed || !*listed || !out || outLen <= 0 || !lume_renova_pode(listed)) return false;
    // Magnets/.torrent são identificadores estáveis; Fast usa CDN próprio e
    // não deve ser trocado por um item de outro feed.
    if (isTorrentSource(listed) || isFastPkgUrl(listed)) return false;
    if (!httpInit()) return false;
    if (!refreshCatalogUrl(d, listed, out, outLen)) {
        if (antes) printf("[lume] renovar link: item nao achado nas listas (HTTP %d antes)\n", antes);
        return false;
    }
    char partFile[420]; snprintf(partFile, sizeof partFile, "%s.part", path);
    printf("[lume] renovar link: url nova de %s (%s; parcial %s)\n", strstr(out, "://") ? strstr(out, "://") + 3 : out,
           antes ? (antes == 410 ? "HTTP 410" : antes == 404 ? "HTTP 404" : antes == 403 ? "HTTP 403" : "HTTP 401") : "antes de baixar",
           partBytesOf(path) > 0 ? "retomado" : "novo");
    lume_src_write(partFile, out); // permite retomar o parcial com Range
    SDL_LockMutex(dlMtx);
    snprintf(d->url, sizeof d->url, "%s", out);
    snprintf(d->note, sizeof d->note, "Link renovado; iniciando o download…");
    d->changed = true;
    SDL_UnlockMutex(dlMtx);
    return true;
}

// 2.6.5: "a partir do mesmo link". O link da lista (fila e .part.src) é o da PÁGINA; a cada tentativa, inclusive ao
// retomar, a página é aberta de novo e o link direto novo sai dela (lume_resolver.h). O direto vale só para a tentativa:
// nunca é gravado na fila nem no .part.src, para a retomada resolver outra vez. Site desconhecido: direct fica vazio
// (baixa pelo próprio link da lista). Devolve LUME_RES_OK, LUME_RES_REDE (tente de novo) ou LUME_RES_PARAR (why explica).
static int resFetch(void* u, const char* url, char** body, int* len, int* notText, char* why, int whyLen) {
    Dl* d = (Dl*)u;
    if (d->cancel || d->pause) return LUME_RES_CANCELADO;
    SDL_LockMutex(dlMtx); snprintf(d->note, sizeof d->note, "Abrindo a página do link para pegar o endereço novo\xE2\x80\xA6"); d->changed = true; SDL_UnlockMutex(dlMtx);
    int st = 0;
    *body = fetchPage(url, LUME_RES_PAGINA_MAX, len, &st, notText, why, whyLen);
    return st;
}
static int resolveLink(Dl* d, const char* listed, char* direct, int directLen, char* hdr, int hdrLen, char* why, int whyLen) {
    direct[0] = 0; hdr[0] = 0;
    if (!listed || !lume_resolve_conhece(listed)) return LUME_RES_OK;   // site desconhecido: nada a fazer, nenhuma página aberta
    LumeRes* r = (LumeRes*)malloc(sizeof(LumeRes));
    if (!r) return LUME_RES_OK;   // sem memória: tenta pelo próprio link da lista
    int rc = lume_resolve_link(listed, resFetch, d, r, why, whyLen);
    if (rc == LUME_RES_OK) {
        if (strcmp(r->url, listed) != 0) {
            snprintf(direct, directLen, "%s", r->url);
            char host[96]; hostOf(r->url, host, sizeof host); printf("[lume] resolver: link direto novo em %s\n", host);
        }
        if (r->referer[0] && !strpbrk(r->referer, "\r\n")) snprintf(hdr, hdrLen, "Referer: %s\r\n", r->referer);
    } else if (rc == LUME_RES_PARAR) printf("[lume] resolver: parou (%s)\n", why);
    free(r);
    return rc;
}

// Procura o maior .pkg dentro de `path` (arquivo ou pasta, até 4 níveis).
static void findLargestPkg(const char* path, int depth, char* best, int bestLen, long long* bestSize) {
    struct stat st; if (stat(path, &st) != 0) return;
    if (S_ISREG(st.st_mode)) {
        size_t n = strlen(path);
        if (n > 4 && !strcasecmp(path + n - 4, ".pkg") && (long long)st.st_size > *bestSize) {
            *bestSize = (long long)st.st_size; snprintf(best, bestLen, "%s", path);
        }
        return;
    }
    if (!S_ISDIR(st.st_mode) || depth > 4) return;
    DIR* dir = opendir(path); if (!dir) return;
    while (struct dirent* e = readdir(dir)) {
        if (e->d_name[0] == '.') continue;
        char sub[600]; snprintf(sub, sizeof sub, "%s/%s", path, e->d_name);
        findLargestPkg(sub, depth + 1, best, bestLen, bestSize);
    }
    closedir(dir);
}

// 2.5.0: maior .7z/.zip dentro de `path` (torrent da Loja de compactados sem .pkg solto).
static void findLargestArchive(const char* path, int depth, char* best, int bestLen, long long* bestSize) {
    struct stat st; if (stat(path, &st) != 0) return;
    if (S_ISREG(st.st_mode)) {
        size_t n = strlen(path);
        bool arch = (n > 3 && !strcasecmp(path + n - 3, ".7z")) || (n > 4 && !strcasecmp(path + n - 4, ".zip"));
        if (arch && (long long)st.st_size > *bestSize) { *bestSize = (long long)st.st_size; snprintf(best, bestLen, "%s", path); }
        return;
    }
    if (!S_ISDIR(st.st_mode) || depth > 4) return;
    DIR* dir = opendir(path); if (!dir) return;
    while (struct dirent* e = readdir(dir)) {
        if (e->d_name[0] == '.') continue;
        char sub[600]; snprintf(sub, sizeof sub, "%s/%s", path, e->d_name);
        findLargestArchive(sub, depth + 1, best, bestLen, bestSize);
    }
    closedir(dir);
}

// 2.4.2: infohash e nome do torrent de cada item da fila (índice em dls[]), para que
// "Cancelar" num torrent pausado apague os parciais certos mesmo se outro torrent
// tiver rodado depois.
static char torrentHash[256][41];
static char torrentName[256][256];
static void removeTree(const char* dir);

// Cancelar um torrent que não está rodando (pausado/na fila): apaga dados e estado.
static void cancelTorrentFiles(const Dl* d) {
    int i = (int)(d - dls); if (i < 0 || i >= 256 || !torrentHash[i][0]) return;
    if (SDL_TryLockMutex(torrentMtx) != 0) {
        // Outro torrent está rodando: o backend está ocupado com ele. Apaga direto do disco.
    } else {
        LumeTorrentStatus st; memset(&st, 0, sizeof st); lume_torrent_get_status(&st);
        bool mine = !strcmp(st.info_hash, torrentHash[i]);
        if (mine) lume_torrent_cancel(1);
        SDL_UnlockMutex(torrentMtx);
        if (mine) { torrentHash[i][0] = 0; torrentName[i][0] = 0; return; }
    }
    char saveDir[128]; snprintf(saveDir, sizeof saveDir, "%s/lume-torrent", pkgDir);
    char p[600];
    if (torrentName[i][0] && !strchr(torrentName[i], '/') && strcmp(torrentName[i], ".") && strcmp(torrentName[i], "..")) {
        snprintf(p, sizeof p, "%s/%s", saveDir, torrentName[i]); removeTree(p);
    }
    snprintf(p, sizeof p, "%s/.lume-torrent/%s.resume", saveDir, torrentHash[i]); remove(p);
    snprintf(p, sizeof p, "%s/.lume-torrent/%s.torrent", saveDir, torrentHash[i]); remove(p);
    torrentHash[i][0] = 0; torrentName[i][0] = 0;
}

// 2.4.2: "Cancelar" apaga o parcial (.part) do item. Falhas, quedas e pausas continuam
// preservando o .part; só o cancelamento explícito (ou apagar na pasta) remove.
static void removeCancelledPart(const Dl* d) {
    char p[420], part[440];
    if (isRomDl(*d)) { snprintf(part, sizeof part, "%s.part", d->file); remove(part); return; }
    if (!d->file[0]) return;
    // 2.4.7: outro item ativo do mesmo arquivo continua dono do .part.
    for (int j = 0; j < nDl; j++) {
        const Dl& o = dls[j];
        if (&o != d && !o.removed && !strcmp(o.file, d->file) && (o.state == LUME_DL_DOWNLOADING || o.state == LUME_DL_QUEUED || o.state == LUME_DL_PAUSED)) return;
    }
    snprintf(p, sizeof p, "%s/%s.part", pkgDir, d->file); remove(p); lume_src_forget(p);
    const char* other = !strcmp(pkgDir, PKG_DIR_SYSTEM) ? "/data/pkg" : PKG_DIR_SYSTEM;
    snprintf(p, sizeof p, "%s/%s.part", other, d->file); remove(p); lume_src_forget(p);
    printf("[lume] cancelado: parcial de %s apagado\n", d->file);
}

static void torrentNote(Dl* d, const LumeTorrentStatus& st) {
    switch (st.state) {
    case LUME_TORRENT_RESOLVING:
        snprintf(d->note, sizeof d->note, "Torrent: procurando metadados (%d peers encontrados)\xE2\x80\xA6", st.peers_known); break;
    case LUME_TORRENT_CHECKING:
        snprintf(d->note, sizeof d->note, "Torrent: verificando partes já baixadas\xE2\x80\xA6"); break;
    case LUME_TORRENT_DOWNLOADING:
        snprintf(d->note, sizeof d->note, "Torrent: %d peers conectados de %d \xC2\xB7 %d seeders", st.peers, st.peers_known, st.seeders); break;
    default:
        snprintf(d->note, sizeof d->note, "Torrent: %s", st.note); break;
    }
}

// Retorno igual ao dos outros downloads: 0 ok, 1 cancelado, 2 falha definitiva, 5 pausado.
// 2.5.0: archOut (Loja de compactados): sem .pkg solto no torrent, devolve o maior .7z/.zip em archOut e a
// pasta do torrent em rootOut (para apagar depois de extrair).
static int downloadTorrent(const char* src, Dl* d, char* why, int whyLen, char* archOut = nullptr, int archLen = 0, char* rootOut = nullptr, int rootLen = 0) {
    char saveDir[128]; snprintf(saveDir, sizeof saveDir, "%s/lume-torrent", pkgDir);
    mkdir(saveDir, 0777);

    while (SDL_TryLockMutex(torrentMtx) != 0) {
        if (d->cancel) return 1;
        if (d->pause) return 5;
        SDL_LockMutex(dlMtx); snprintf(d->note, sizeof d->note, "Aguardando o torrent anterior terminar\xE2\x80\xA6"); d->changed = true; SDL_UnlockMutex(dlMtx);
        SDL_Delay(1000);
    }

    int result = 2;
    LumeTorrentStatus st; memset(&st, 0, sizeof st);
    if (lume_torrent_start(src, saveDir) != 0) {
        lume_torrent_get_status(&st);
        snprintf(why, whyLen, "Torrent não iniciou: %s", st.note[0] ? st.note : "outro torrent ativo");
        SDL_UnlockMutex(torrentMtx);
        return 2;
    }

    long long lastBytes = 0;
    for (;;) {
        SDL_Delay(500);
        if (d->cancel) { lume_torrent_cancel(1); { int di = (int)(d - dls); if (di >= 0 && di < 256) { torrentHash[di][0] = 0; torrentName[di][0] = 0; } } result = 1; break; }
        if (d->pause)  { lume_torrent_pause(); result = 5; break; }
        lume_torrent_get_status(&st);

        SDL_LockMutex(dlMtx);
        if (st.bytes_total > 0) { if (d->total != st.bytes_total) lume_dl_set_size(d->game, st.bytes_total); d->total = st.bytes_total; }
        d->got = st.bytes_done;
        float sp = (float)(st.speed_bps / 1048576.0);
        d->speed = d->speed > 0 ? d->speed * .6f + sp * .4f : sp;
        d->eta = (d->total > 0 && d->speed > .05f) ? (int)((d->total - d->got) / 1048576.f / d->speed) : 0;
        torrentNote(d, st);
        { int di = (int)(d - dls); if (di >= 0 && di < 256) {
            if (st.info_hash[0]) snprintf(torrentHash[di], sizeof torrentHash[di], "%s", st.info_hash);
            if (st.name[0]) snprintf(torrentName[di], sizeof torrentName[di], "%s", st.name); } }
        d->changed = true;
        if (st.bytes_done != lastBytes) { lastBytes = st.bytes_done; dlDirty = 1; }
        SDL_UnlockMutex(dlMtx);

        if (st.state == LUME_TORRENT_DONE)   { result = 0; break; }
        if (st.state == LUME_TORRENT_FAILED) { snprintf(why, whyLen, "Torrent: %s", st.note); result = 2; break; }
        if (st.state == LUME_TORRENT_PAUSED) { result = 5; break; }
    }
    if (result == 0 || result == 2) lume_torrent_pause();   // libera as threads do backend
    SDL_UnlockMutex(torrentMtx);
    if (result != 0) return result;
    if (rootOut && !archOut) { snprintf(rootOut, rootLen, "%s/%s", saveDir, st.name); return 0; }   // ROM: quem chamou guarda os arquivos

    // Concluído: localizar o PKG, validar o cabeçalho e movê-lo para a pasta de PKGs.
    char root[600]; snprintf(root, sizeof root, "%s/%s", saveDir, st.name);
    char pkg[600] = ""; long long pkgSize = 0;
    findLargestPkg(root, 0, pkg, sizeof pkg, &pkgSize);
    if (!pkg[0] && archOut) {
        long long asz = 0; archOut[0] = 0; findLargestArchive(root, 0, archOut, archLen, &asz);
        if (archOut[0]) { if (rootOut) snprintf(rootOut, rootLen, "%s", root); return 0; }
        snprintf(why, whyLen, "Torrent concluído, mas sem .pkg, .zip ou .7z (salvo em %s)", root); return 2;
    }
    if (!pkg[0]) { snprintf(why, whyLen, "Torrent concluído, mas sem arquivo .pkg (salvo em %s)", root); return 2; }

    char cid[40] = ""; uint64_t hdrSize = 0;
    if (!readPkgHeader(pkg, cid, &hdrSize)) { snprintf(why, whyLen, "O .pkg do torrent não é um PKG válido (%s)", pkg); return 2; }

    const char* base = strrchr(pkg, '/'); base = base ? base + 1 : pkg;
    char dest[400]; snprintf(dest, sizeof dest, "%s/%s", pkgDir, base);
    if (strcmp(pkg, dest) != 0) {
        if (fileExists(dest)) unlink(dest);
        if (rename(pkg, dest) != 0) { snprintf(why, whyLen, "Não consegui mover o PKG para %s (erro %d)", pkgDir, errno); return 2; }
    }
    SDL_LockMutex(dlMtx);
    snprintf(d->file, sizeof d->file, "%s", base);
    if (cid[0]) snprintf(d->contentId, sizeof d->contentId, "%s", cid);
    d->got = d->total = pkgSize; d->changed = true; dlDirty = 1;
    SDL_UnlockMutex(dlMtx);
    return 0;
}

static int downloadComp(Dl* d, char* why, int whyLen);   // 2.5.0, mais abaixo (usa downloadRom)
static int dlWorker(void*) {
    for (;;) {
        Dl* next = nullptr;
        SDL_LockMutex(dlMtx); // instalações ficam com instWorker e ROMs com romWorker; aqui só downloads de PKG
        // 2.4.7: dois itens com o mesmo arquivo (mesmo jogo por fontes diferentes)
        // nunca baixam juntos; o segundo espera o primeiro sair de "baixando".
        static const char* busyFiles[256]; static int busy[256];
        for (int i = 0; i < nDl; i++) { busyFiles[i] = dls[i].file; busy[i] = !dls[i].removed && dls[i].state == LUME_DL_DOWNLOADING; }
        if (lume_extracao_ocupada(&extracao)) { SDL_UnlockMutex(dlMtx); SDL_Delay(400); continue; }   // 2.6.8: espera a extração
        for (int i = 0; i < nDl && !next; i++) if (!dls[i].removed && dls[i].state == LUME_DL_QUEUED && !isRomDl(dls[i]) && !lume_dl_file_in_use(dls[i].file, i, busyFiles, busy, nDl)) next = &dls[i];
        if (next) {
            next->state = LUME_DL_DOWNLOADING;
            // Preserva a indicação do .part ao reabrir após uma atualização.
            // O cliente TLS usa esse mesmo arquivo para enviar Range e retomar.
            char resumePath[256]; existingLocalPath(*next, resumePath, sizeof resumePath);
            long long partial = partBytesOf(resumePath);
            next->got = partial > 0 ? partial : 0; next->total = 0;
            // 2.4.3: com parcial, o total vem do cabeçalho do próprio .part, para a
            // barra continuar na porcentagem certa enquanto o servidor responde
            // (antes ficava em 0% até a resposta, e parecia ter voltado ao começo).
            if (partial > 0) {
                char partPath[300], pcid[40] = ""; uint64_t psz = 0;
                snprintf(partPath, sizeof partPath, "%s.part", resumePath);
                if (readPkgHeader(partPath, pcid, &psz) && psz > 0) next->total = (long long)psz;
            }
            next->speed = 0; next->eta = 0; next->cancel = 0; next->pause = 0; memset(&next->sw, 0, sizeof next->sw);
            snprintf(next->note, sizeof next->note, partial > 0 ? "Retomando parcial" : "Conectando...");
            next->changed = true; dlDirty = 1;
        }
        SDL_UnlockMutex(dlMtx);
        if (!next) { SDL_Delay(400); continue; }

        int result = 3; char path[256]; existingLocalPath(*next, path, sizeof path);
        char why1[240] = "", why2[140] = "";
        const char* torrentSrc = next->url[0] ? next->url : lume_game_pkg_url(next->game);
        char refreshed[1600] = "";
        if (refreshExpiringUrl(next, path, torrentSrc, refreshed, sizeof refreshed)) torrentSrc = next->url;
        if (isCompDl(*next)) {
            // 2.5.0: Loja de compactados: baixa o .zip/.7z, extrai aqui e o PKG de dentro fica pronto para instalar.
            result = downloadComp(next, why1, sizeof why1);
        } else if (isTorrentSource(torrentSrc)) {
            // 2.4.1: magnet/.torrent → backend BitTorrent (sem relay, sem pkg-zone, sem Range HTTP).
            result = httpInit() ? downloadTorrent(torrentSrc, next, why1, sizeof why1) : 2;
            if (result == 2 && !why1[0]) snprintf(why1, sizeof why1, "A rede não iniciou (veja o log)");
        } else if (httpInit()) {
            // Retentativa contínua por PKG. Depois da primeira queda, o .part
            // é preservado e cada tentativa usa Range para continuar. O usuário
            // ainda pode cancelar ou pausar; uma falha de permissão/arquivo
            // inexistente encerra normalmente e libera a fila.
            unsigned long attempt = 0;
            // Keep one source for the whole task. A retry must not switch an
            // existing .part between the Archive relay and the original URL.
            bool forceDirect = false;
            bool renovou = false;   // 2.6.4: uma única renovação por erro de link (antes de começar já renovou)
            bool resolveu = false;  // 2.6.5: uma releitura da página por erro de link (volta a valer depois de baixar mais de 1 MB)
            long long progressAt = 0;
            for (;;) {
                if (next->cancel || next->pause) break;
                if (attempt > 0) {
                    SDL_LockMutex(dlMtx);
                    unsigned long retryNo = attempt + 1;
                    snprintf(next->note, sizeof next->note, "Tentando de novo (%lu; parcial preservado)\xE2\x80\xA6", retryNo);
                    next->changed = true;
                    SDL_UnlockMutex(dlMtx);
                    bool speedRetry = strstr(why1, "Velocidade baixa") || strstr(why2, "Velocidade baixa");
                    Uint32 delayMs = speedRetry ? 250u : ((attempt < 8) ? (Uint32)(2000u * attempt) : 15000u);
                    SDL_Delay(delayMs);
                }
                why1[0] = why2[0] = 0;
                const long long gotBefore = next->got;
                const char* queued = next->url[0] ? next->url : lume_game_pkg_url(next->game);
                // 2.4.7: o .part fica preso à fonte que o começou. Retomar (Range) em
                // outra fonte misturava arquivos diferentes e o PKG nunca fechava.
                char partFile[300]; snprintf(partFile, sizeof partFile, "%s.part", path);
                char pinned[1100];
                bool pinChanged = lume_src_choose(partFile, partBytesOf(path) > 0, queued, pinned, sizeof pinned) != 0;
                if (pinChanged) puts("[lume] pkg: retomando na fonte que comecou o parcial");
                const char* listed = pinned;
                // 2.6.5: link direto novo a cada tentativa (também ao retomar), tirado da página do link da lista.
                // 'listed' (a lista) continua sendo o que vale na fila e no .part.src; 'src' é só desta tentativa.
                if (next->got > progressAt + (1 << 20)) { progressAt = next->got; resolveu = false; }
                char directUrl[1600] = "", directHdr[760] = "";
                if (!isFastPkgUrl(listed)) {
                    int rs = resolveLink(next, listed, directUrl, sizeof directUrl, directHdr, sizeof directHdr, why1, sizeof why1);
                    if (rs == LUME_RES_PARAR) { if (!next->cancel && !next->pause) result = 2; break; }   // captcha/removido/login: nota clara, sem insistir
                    if (rs == LUME_RES_REDE) { result = 3; attempt++; continue; }
                }
                const char* src = directUrl[0] ? directUrl : listed;
            char relayUrl[1600] = "", relayHeaders[1400] = "";
            bool relay = !forceDirect && lume_cloud_archive_proxy(src, relayUrl, sizeof relayUrl, relayHeaders, sizeof relayHeaders) != 0;
            int relayStatus = 0, directStatus = 0;
            // Sessões do Archive passam pelo relay HTTPS autenticado; fontes
            // públicas continuam usando o caminho SCE HTTP original.
            const bool hasPart = partBytesOf(path) > 0;
            // Todos os downloads usam o cliente TLS por conexão. Além de aceitar
            // os hosts do Archive, isso evita o buffer HTTP compartilhado quando
            // três PKGs rodam em paralelo e mantém o mesmo caminho de retomada.
            // Os links Fast são o CDN oficial da PlayStation. O cliente SCE
            // conhece a cadeia/ciphers desse CDN; usar BearSSL aqui causava
            // handshake 10/hostname 56 e deixava a fila em retentativa. O
            // downloader nativo agora também preserva .part e usa Range.
            bool fast = !relay && isFastPkgUrl(listed);
            result = fast ? downloadPkg(listed, path, next, why1, sizeof why1)
                          : downloadPkgTls(relay ? relayUrl : src, path, next, why1, sizeof why1,
                                           relay ? relayHeaders : (directHdr[0] ? directHdr : nullptr), relay ? &relayStatus : &directStatus);
            // URL assinada expirada: consulta novamente o catálogo no próprio
            // PS4 e repete pelo endereço novo, preservando o parcial.
            // 2.6.4: 401/403/404/410 -> consulta as listas uma vez; a URL nova vale também para o .part.src.
            // 2.6.5: link de página (MediaFire etc.): primeiro abre a página de novo (o topo do laço resolve), depois as listas.
            if (int cod = !fast ? lume_renova_codigo(relayStatus, directStatus, why1) : 0) {
                if (directUrl[0] && !resolveu) { resolveu = true; printf("[lume] resolver: HTTP %d, abrindo a pagina de novo\n", cod); result = 3; continue; }
                if (!renovou) {
                    char renewed[1600] = ""; renovou = true;
                    if (refreshExpiringUrl(next, path, listed, renewed, sizeof renewed, cod)) {
                        result = 3;
                        continue;
                    }
                }
            }
            // Alguns aliases do CDN oficial da PlayStation publicam um
            // certificado cujo nome não coincide com o host gs2.*. O cliente
            // nativo tenta HTTPS primeiro; se a conexão cair antes de terminar,
            // tente o mesmo objeto em HTTP, preservando o .part e o Range.
            // O conteúdo ainda é aceito somente depois da validação do cabeçalho
            // PKG e a assinatura do pacote é verificada pelo Package Installer.
            if (fast && result == 3 && !next->cancel && !next->pause) {
                char httpUrl[1100] = "";
                if (fastHttpFallbackUrl(listed, httpUrl, sizeof httpUrl)) {
                    SDL_LockMutex(dlMtx); snprintf(next->note, sizeof next->note, "Fast HTTPS falhou; tentando HTTP com retomada…"); next->changed = true; SDL_UnlockMutex(dlMtx);
                    char whyHttp[140] = "";
                    result = downloadPkg(httpUrl, path, next, whyHttp, sizeof whyHttp);
                    if (whyHttp[0]) snprintf(why1, sizeof why1, "%s", whyHttp);
                }
            }
            // 409 = sessão do Archive não sincronizada; 503 = relay sem chave.
            // Nesses casos o item ainda pode ser público: tenta o link original
            // sem enviar o token/cookies para o Archive.
            if (relay && (relayStatus == 409 || relayStatus == 503)) {
                SDL_LockMutex(dlMtx); snprintf(next->note, sizeof next->note, "Relay sem sessão; tentando link direto…"); next->changed = true; SDL_UnlockMutex(dlMtx);
                relay = false;
                forceDirect = true;
                result = downloadPkgTls(src, path, next, why1, sizeof why1, directHdr[0] ? directHdr : nullptr, &directStatus);
            }
            const char* id = lume_game_title_id(next->game);
            // 3) fallback para o pkg-zone quando há Title ID. Quando a fonte
            // original passou pelo relay autenticado, não trocar de servidor:
            // o .part pertence ao arquivo do Archive e deve ser retomado pelo
            // mesmo relay, sem ser sobrescrito por um Range incompatível.
            // Só troque de origem se ainda não existe parcial. Com bytes
            // salvos, trocar Archive/pkg-zone misturaria arquivos e poderia
            // parecer um reinício; mantemos a mesma fonte e retomamos por Range.
            if ((result == 2 || result == 3) && id[0] && !next->cancel && !relay && !isFastPkgUrl(listed) && partBytesOf(path) <= 0) {
                char alt[160]; snprintf(alt, sizeof alt, "https://pkg-zone.com/download/ps4/%s/latest", id);
                printf("[lume] tentando o pkg-zone: %s\n", alt);
                lume_src_write(partFile, alt);   // 2.4.7: o parcial que surgir agora é do pkg-zone
                SDL_LockMutex(dlMtx); snprintf(next->note, sizeof next->note, "Tentando outro servidor (pkg-zone)\xE2\x80\xA6"); next->changed = true; SDL_UnlockMutex(dlMtx);
                result = downloadPkgTls(alt, path, next, why2, sizeof why2); // BearSSL: o pkg-zone exige ECDSA
            }
            if (result == 0 || result == 1 || result == 5 || next->cancel || next->pause) break;
            // Falhas de rede/TLS e HTTP transitório continuam indefinidamente;
            // 401/403/404 e resposta HTML seguem para o próximo item.
            const char* reason = why2[0] ? why2 : why1;
            if (result != 3 && !transientDownloadReason(reason)) break;
                // 2.4.3: o relay (Railway) corta cada conexão em 15 min. Se esta
                // tentativa avançou, a queda não é falha de verdade: volta para a
                // primeira espera (2 s) em vez de crescer até 15 s.
                attempt = (next->got > gotBefore + (1 << 20)) ? 1 : attempt + 1;
            }
        } else snprintf(why1, sizeof why1, "A rede não iniciou (veja o log)");
        if (result == 0) { char done[300]; snprintf(done, sizeof done, "%s.part", path); lume_src_forget(done); }
        // 2.4.2: cancelado pelo usuário → apaga o .part (o arquivo já foi fechado).
        if (result == 1 || next->cancel) removeCancelledPart(next);
        SDL_LockMutex(dlMtx);
        if (result == 1 || next->cancel) { next->removed = true; }
        else if (result == 5 || next->pause) { next->state = LUME_DL_PAUSED; next->speed = 0; snprintf(next->note, sizeof next->note, "Pausado. O arquivo parcial foi mantido."); }
        else if (result == 0) { next->state = LUME_DL_DONE; next->onDisk = true; char sp[256]; systemPath(*next, sp, sizeof sp); snprintf(next->note, sizeof next->note, "%s", sp); }
        else {
            next->state = LUME_DL_FAILED;
            if (why2[0]) snprintf(next->note, sizeof next->note, "1) %s  2) %s", why1, why2);
            else snprintf(next->note, sizeof next->note, "%s", why1[0] ? why1 : "Falha desconhecida");
        }
        printf("[lume] download %s: resultado %d\n", next->file, result);
        next->changed = true; dlDirty = 1;
        SDL_UnlockMutex(dlMtx);
    }
    return 0;
}

// ------------------------------------------------------------------ atualizacao do proprio Lume
// Atualização online (1.9.9): ao abrir, o app pergunta ao servidor do Lume (/release/latest) qual é a
// versão mais nova publicada (tools/release/publicar-ps4.mjs cria a release no GitHub). Se for maior que
// esta, ele confere a ASSINATURA do manifesto (lume_update.cpp, chave pública em lume_update_key.h),
// baixa o PKG em segundo plano para /user/data/pkg (com .part e Range, retomando se cair), confere
// Content ID, tamanho e SHA-256 e só então mostra "Instalar agora". A instalação nunca começa sozinha:
// a pessoa confirma, e o PS4 instala pelo serviço do sistema (Bgft), como o Remote PKG Installer.
struct UpdateState {
    volatile int checking, downloading, ready, failed, notified, done, installing, installed, prompted, current;
    char version[32], url[700], note[220], path[300], notes[620];
    long long size;
    int isPatch; // 1 quando o PKG é atualização; 0 quando é pacote completo
    int task; uint32_t lastPoll; int installPct;
};
static UpdateState updateState;
static Dl updateDl;                  // progresso do download da atualização (lido pela tela)
static SDL_Thread* updateThread = nullptr;
static volatile int updateManual = 0;

static bool updateJsonString(const char* json, const char* key, char* out, int outLen) {
    if (!json || !key || !out || outLen < 2) return false;
    char needle[80]; snprintf(needle, sizeof needle, "\"%s\"", key);
    const char* p = strstr(json, needle); if (!p) return false;
    p = strchr(p + strlen(needle), ':'); if (!p) return false; p++;
    while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') p++;
    if (*p != '"') return false; p++;
    int n = 0;
    while (*p && *p != '"' && n < outLen - 1) {
        if (*p == '\\' && p[1]) { p++; if (*p == 'n' || *p == 'r' || *p == 't') { out[n++] = ' '; p++; continue; } }
        out[n++] = *p++;
    }
    out[n] = 0;
    return *p == '"';
}

static long long updateJsonNumber(const char* json, const char* key) {
    if (!json || !key) return 0;
    char needle[80]; snprintf(needle, sizeof needle, "\"%s\"", key);
    const char* p = strstr(json, needle); if (!p) return 0;
    p = strchr(p + strlen(needle), ':'); if (!p) return 0; p++;
    while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') p++;
    return atoll(p);
}

static int updateVersionPart(const char*& p) {
    while (*p && (*p < '0' || *p > '9')) p++;
    int v = 0;
    while (*p >= '0' && *p <= '9') { if (v < 9999) v = v * 10 + (*p++ - '0'); else p++; }
    return v;
}

static int updateVersionCompare(const char* a, const char* b) {
    const char *pa = a ? a : "", *pb = b ? b : "";
    for (int i = 0; i < 4; i++) { int va = updateVersionPart(pa), vb = updateVersionPart(pb); if (va != vb) return va > vb ? 1 : -1; }
    return 0;
}

static bool sha256File(const char* path, char out[65], long long* sizeOut) {
    FILE* f = fopen(path, "rb"); if (!f) return false;
    br_sha256_context ctx; br_sha256_init(&ctx); static char buf[256 * 1024]; long long total = 0;
    for (;;) { size_t n = fread(buf, 1, sizeof buf, f); if (!n) break; br_sha256_update(&ctx, buf, n); total += (long long)n; }
    bool ok = !ferror(f); fclose(f); if (!ok) return false;
    unsigned char hash[32]; br_sha256_out(&ctx, hash); static const char* hex = "0123456789abcdef";
    for (int i = 0; i < 32; i++) { out[i * 2] = hex[hash[i] >> 4]; out[i * 2 + 1] = hex[hash[i] & 15]; }
    out[64] = 0; if (sizeOut) *sizeOut = total; return true;
}

static void updateSetNote(const char* note) {
    SDL_LockMutex(dlMtx);
    snprintf(updateState.note, sizeof updateState.note, "%s", note ? note : "");
    SDL_UnlockMutex(dlMtx);
}

#ifdef LUME_LINUX
static char bartopVersao[32] = "0.0.0";
static int downloadRom(const char* url, const char* path, Dl* d, char* why, int whyLen, const char* extraHeaders, int* statusOut);
// Primeira linha de um arquivo pequeno (versões em /etc/lume-versao e /data/atualizacao); só números e pontos.
static bool leVersao(const char* arq, char* out, int n) {
    int len = 0; char* t = readFile(arq, &len); int k = 0;
    while (t && k < len && k < n - 1 && ((t[k] >= '0' && t[k] <= '9') || t[k] == '.')) { out[k] = t[k]; k++; }
    out[k] = 0; free(t); return k > 0;
}
#endif
static const char* updateVersaoAtual() {
#ifdef LUME_LINUX
    return bartopVersao;
#else
    return VERSION;
#endif
}
// O arquivo baixado é mesmo do Lume? (o SHA-256 assinado é conferido à parte)
static bool updateArquivoOk(const char* path) {
#ifdef LUME_LINUX
    return fileExists(path);
#else
    char cid[40] = ""; uint64_t size = 0;
    return readPkgHeader(path, cid, &size) && !strcmp(cid, UPDATE_CONTENT_ID);
#endif
}
static int updateBaixar(const char* url, const char* path, Dl* d, char* why, int whyLen) {
#ifdef LUME_LINUX
    return downloadRom(url, path, d, why, whyLen, nullptr, nullptr);
#else
    return downloadPkgTls(url, path, d, why, whyLen);
#endif
}

static void updateRun() {
    if (!updateManual) SDL_Delay(2500); // deixa a primeira tela e a rede aparecerem antes da consulta
    updateState.checking = 1; updateSetNote("Procurando atualização…");
    if (!httpInit()) { updateState.failed = 1; updateState.checking = 0; updateSetNote("Não foi possível consultar o canal de atualizações"); return; }
    int len = 0; uint8_t* raw = nullptr; const char* canal = UPDATE_MANIFEST_URL;
#ifdef LUME_LINUX
    if (getenv("LUME_CANAL")) canal = getenv("LUME_CANAL");   // testes; a assinatura continua obrigatória
#endif
    for (int tries = 0; tries < 3 && !raw; tries++) { if (tries) SDL_Delay(3000); raw = httpGet(canal, &len, 64 * 1024); if (!raw) len = 0; }
    if (!raw || len <= 0) { free(raw); updateState.checking = 0; updateState.failed = 1; updateSetNote("Servidor de atualizações indisponível agora"); return; }
    char version[32] = "", url[700] = "", cid[64] = "", sha[65] = "", sig[160] = "", notes[620] = "";
    bool hasVersion = updateJsonString((const char*)raw, "version", version, sizeof version);
    bool hasUrl = updateJsonString((const char*)raw, "url", url, sizeof url) || updateJsonString((const char*)raw, "pkg_url", url, sizeof url);
    updateJsonString((const char*)raw, "content_id", cid, sizeof cid);
    updateJsonString((const char*)raw, "sha256", sha, sizeof sha);
    updateJsonString((const char*)raw, "sig", sig, sizeof sig);
    updateJsonString((const char*)raw, "notes", notes, sizeof notes);
    long long expectedSize = updateJsonNumber((const char*)raw, "size");
    free(raw); updateState.checking = 0;
    if (!hasVersion || !hasUrl || !url[0] || updateVersionCompare(version, updateVersaoAtual()) <= 0) { updateState.current = 1; updateSetNote("Você já está na versão mais recente"); return; }
    if (strncmp(url, "https://", 8) != 0) { updateState.failed = 1; updateSetNote("A atualização não usa HTTPS"); return; }
    if (strcmp(cid, UPDATE_CONTENT_ID) != 0) { updateState.failed = 1; updateSetNote("O PKG publicado não pertence ao Lume"); return; }
    // Só aceita o que foi publicado com a chave do Lume (o PC de quem publica). Um servidor ou rede
    // adulterados não conseguem trocar o pacote: versão, tamanho, SHA-256 e link estão assinados.
    if (!lume_update_verify(version, cid, expectedSize, sha, url, sig)) { updateState.failed = 1; updateSetNote("A atualização publicada não tem a assinatura do Lume; foi ignorada"); return; }

    SDL_LockMutex(dlMtx);
    snprintf(updateState.version, sizeof updateState.version, "%s", version);
    snprintf(updateState.url, sizeof updateState.url, "%s", url);
    snprintf(updateState.notes, sizeof updateState.notes, "%s", notes);
    SDL_UnlockMutex(dlMtx);
    // O PKG fica na pasta que o Package Installer do GoldHEN lista (plano B se a instalação pelo app
    // falhar). O download vai para .part e só ganha o nome final depois do cabeçalho conferido.
#ifdef LUME_LINUX
    char v[32];
    if (leVersao(ATUALIZA_DIR "/pronto", v, sizeof v) && !strcmp(v, version)) { updateState.ready = updateState.prompted = updateState.installed = 1; updateSetNote("Instalada: reinicie o Bartop"); return; }
    if (leVersao(ATUALIZA_DIR "/voltou", v, sizeof v) && !strcmp(v, version) && !updateManual) updateState.prompted = 1;   // já falhou aqui: só se a pessoa pedir
    for (const char* p = version; *p; p++) if ((*p < '0' || *p > '9') && *p != '.') { updateState.failed = 1; updateSetNote("Versão publicada inválida"); return; }
    mkdir(ATUALIZA_DIR, 0755);
    snprintf(updateState.path, sizeof updateState.path, ATUALIZA_DIR "/lume-bartop-%s.tar.xz", version);
#else
    snprintf(updateState.path, sizeof updateState.path, "%s/Lume-Games-PS4-update-%s.pkg", pkgDir, version);
#endif
    for (int attempt = 0; ; attempt++) {
        if (fileExists(updateState.path)) {
            char got[65] = ""; long long gotSize = 0;
            updateSetNote("Conferindo a atualização…");
            bool valid = sha256File(updateState.path, got, &gotSize) && updateArquivoOk(updateState.path) && gotSize == expectedSize && !strcasecmp(got, sha);
            if (valid) { updateState.size = gotSize; updateState.isPatch = pkgContentType(updateState.path) == 0x1E; updateState.ready = 1; updateSetNote("Atualização baixada e conferida"); return; }
            remove(updateState.path);
            if (attempt >= 2) { updateState.failed = 1; updateSetNote("A atualização baixada não passou na conferência (SHA-256)"); return; }
        }
        memset(&updateDl, 0, sizeof updateDl); updateDl.game = -1; updateDl.state = LUME_DL_DOWNLOADING;
        snprintf(updateDl.file, sizeof updateDl.file, "Lume-Games-PS4-update-%s.pkg", version); snprintf(updateDl.url, sizeof updateDl.url, "%s", url);
        updateDl.total = expectedSize;
        char why[220] = ""; updateState.downloading = 1; updateSetNote("Baixando a atualização…");
        int result = updateBaixar(url, updateState.path, &updateDl, why, sizeof why);
        // queda de rede (3): o .part fica e a próxima tentativa continua de onde parou (Range)
        for (int k = 0; result == 3 && k < 20; k++) { SDL_Delay(2000u * (uint32_t)(k < 7 ? k + 1 : 7)); why[0] = 0; result = updateBaixar(url, updateState.path, &updateDl, why, sizeof why); }
        updateState.downloading = 0;
        if (result != 0) { updateState.failed = 1; updateSetNote(why[0] ? why : "Falha ao baixar a atualização"); return; }
        updateState.isPatch = pkgContentType(updateState.path) == 0x1E;
    }
}
static int updateMain(void*) { updateRun(); updateState.done = 1; return 0; }

// manual = a pessoa pediu em Configurações (sem a espera inicial). false se já há uma consulta rodando.
static bool startUpdateThread(bool manual = false) {
    if (updateThread) {
        if (!updateState.done) return false;
        SDL_WaitThread(updateThread, nullptr); updateThread = nullptr;
    }
    memset(&updateState, 0, sizeof updateState); updateState.task = -1;
    updateManual = manual ? 1 : 0;
    updateThread = SDL_CreateThread(updateMain, "lume-update", nullptr);
    if (!updateThread) { updateState.failed = 1; updateState.done = 1; }
    return updateThread != nullptr;
}

#ifdef LUME_LINUX
// Bartop: abre o sistema novo numa pasta separada (nada em uso muda) e pede para reiniciar. Quem troca o sistema é o
// lume-atualizacao, no começo do boot; se o Lume novo não ficar aberto, ele volta sozinho para o anterior.
static void presentRaw();
static volatile int instalaFim = 0;   // 1 deu certo, -1 falhou
static int instalaMain(void*) {
    char cmd[420]; snprintf(cmd, sizeof cmd, "/usr/bin/lume-atualizacao preparar '%s' %s >> /data/lume-atualizacao.log 2>&1", updateState.path, updateState.version);
    instalaFim = system(cmd) == 0 ? 1 : -1; return 0;
}
static void updateInstall() {
    if (updateState.installed) {   // "Reiniciar agora"
        printf("[lume] atualizacao: reiniciando para instalar\n");
        lume_draw_loading("Reiniciando o Bartop", "A versão nova entra agora. Não desligue."); presentRaw();
        if (system("(sleep 1; reboot) > /dev/null 2>&1 &") != 0) printf("[lume] reboot falhou\n");
        lume_linux_sair();
    }
    if (!updateState.ready) { lume_toast("A atualização ainda não foi baixada"); return; }
    if (updateState.installing) { lume_toast("A atualização já está sendo instalada"); return; }
    instalaFim = 0; updateState.installing = 1; updateSetNote("Instalando a atualização…");
    SDL_Thread* t = SDL_CreateThread(instalaMain, "lume-instala", nullptr);
    if (!t) { updateState.installing = 0; lume_toast("Não consegui começar a instalação"); return; }
    SDL_DetachThread(t);
    lume_toast("Instalando. Pode continuar usando o Lume; ele avisa quando terminar.");
}
static void updatePollInstall() {
    if (updateState.installing && instalaFim) {
        updateState.installing = 0;
        if (instalaFim > 0) { updateState.installed = 1; updateSetNote("Instalada: reinicie o Bartop"); lume_update_restart_prompt(updateState.version); }
        else { updateState.ready = 0; updateState.failed = 1; updateState.notified = 1; updateSetNote("Não consegui instalar a atualização"); lume_toast("Não consegui instalar a atualização. O Bartop continua como estava."); }
    }
    // o Lume ficou 20 s de pé depois de uma atualização: ela vale, e o sistema anterior sai do disco
    static bool visto = false; static uint32_t consulta = 0; uint32_t agora = SDL_GetTicks();
    if (!visto && agora > 20000) {
        visto = true; char v[32], m[200];
        if (leVersao(ATUALIZA_DIR "/conferir", v, sizeof v)) {
            if (system("/usr/bin/lume-atualizacao confirmar >> /data/lume-atualizacao.log 2>&1 &") != 0) printf("[lume] confirmar a atualizacao falhou\n");
            snprintf(m, sizeof m, "Bartop atualizado para a versão %s", v); lume_toast(m); printf("[lume] atualizacao %s confirmada\n", v);
        } else if (leVersao(ATUALIZA_DIR "/voltou", v, sizeof v) && !fileExists(ATUALIZA_DIR "/voltou.visto")) {
            writeFileAtomic(ATUALIZA_DIR "/voltou.visto", v, (int)strlen(v));
            snprintf(m, sizeof m, "A versão %s não abriu direito. O Bartop voltou para a anterior.", v); lume_toast(m);
        }
    }
    // fica ligado por dias: procura de novo a cada 6 horas
    if (agora - consulta > 6u * 3600u * 1000u) { consulta = agora; if (updateState.done && !updateState.ready && !updateState.installing) startUpdateThread(); }
}
#else
static bool updateViaAiu = false, updateSawBusy = false; static uint32_t updateSince = 0;
// Instala o PKG da atualização já baixado e conferido (a pessoa confirmou em "Instalar agora").
static void updateInstall() {
    if (!updateState.ready) { lume_toast("A atualização ainda não foi baixada"); return; }
    if (updateState.installing) { lume_toast("A atualização já está sendo instalada"); return; }
    char cid[40] = ""; uint64_t size = 0;
    if (!readPkgHeader(updateState.path, cid, &size) || strcmp(cid, UPDATE_CONTENT_ID) != 0) { updateState.ready = 0; updateState.failed = 1; updateSetNote("O arquivo da atualização sumiu ou está danificado"); lume_toast("O arquivo da atualização sumiu. Abra Configurações > Atualizações para baixar de novo."); return; }
    const char* name = strrchr(updateState.path, '/'); name = name ? name + 1 : updateState.path;
    char manual[300]; snprintf(manual, sizeof manual, "Instale pelo Package Installer do GoldHEN: " PKG_DIR_SYSTEM "/%s", name);
    char sp[300], url[300]; snprintf(sp, sizeof sp, PKG_DIR_SYSTEM "/%s", name);
    // 2.3.1: a atualização online é um PKG de atualização (patch, 0x1E): o PS4 instala por cima do app,
    // sem precisar apagar o Lume. Um PKG completo (0x1A) só instala se o app não existir.
    uint32_t ctype = pkgContentType(updateState.path); bool isPatch = ctype == 0x1E;
    printf("[lume] atualizacao: tipo do PKG 0x%02X (%s)\n", (unsigned)ctype, isPatch ? "patch" : "aplicativo completo");
    { // 2.2.2: AppInstUtil primeiro (arquivo, depois servidor local)
        char title0[64]; snprintf(title0, sizeof title0, "Lume %s", updateState.version);
        char url0[300] = ""; if (ensureServer()) snprintf(url0, sizeof url0, "http://127.0.0.1:%d/%s", srvPort, name);
        const char* aTries[2] = {sp, url0[0] ? url0 : nullptr};
        for (int i = 0; i < 2 && aTries[i]; i++) if (aiuInstall(aTries[i], title0) == 0 || (printf("[lume] atualizacao: AppInstUtil recusou %s\n", aTries[i]), false)) {
            updateViaAiu = true; updateSawBusy = false; updateSince = SDL_GetTicks();
            updateState.installing = 1; updateState.installPct = 0; updateState.lastPoll = SDL_GetTicks();
            updateSetNote("O PS4 está instalando a atualização (veja as notificações)");
            lume_toast("Instalando a atualização. Quando terminar, feche o Lume e abra de novo.");
            return;
        }
    }
    if (!bgftInit()) { char m[420]; snprintf(m, sizeof m, "Instalação pelo app indisponível (%s). %s", bgftWhy, manual); lume_toast(m); return; }
    const char* tries[2] = {sp, nullptr}; int codes[2] = {0, 0};
    if (ensureServer()) { snprintf(url, sizeof url, "http://127.0.0.1:%d/%s", srvPort, name); tries[1] = url; }
    char title[64]; snprintf(title, sizeof title, "Lume %s", updateState.version);
    for (int i = 0; i < 2 && tries[i]; i++) {
        OrbisBgftDownloadParamEx p; memset(&p, 0, sizeof p);
        p.params.userId = userId; p.params.entitlementType = 5;
        p.params.id = cid; p.params.contentUrl = tries[i]; p.params.contentExUrl = "";
        p.params.contentName = title; p.params.iconPath = ""; p.params.skuId = "";
        p.params.option = ORBIS_BGFT_TASK_OPT_DISABLE_CDN_QUERY_PARAM; p.params.playgoScenarioId = "0"; p.params.releaseDate = "";
        p.params.packageType = isPatch ? "PS4GP" : "PS4GD"; p.params.packageSubType = ""; p.params.packageSize = (uint32_t)size;
        p.slot = 0;
        OrbisBgftTaskId task = -1;
        int r = sceBgftServiceIntDownloadRegisterTaskByStorageEx(&p, &task);
        printf("[lume] atualizacao: instalar via %s = 0x%08X tarefa %d\n", tries[i], r, (int)task);
        codes[i] = r; if (r < 0) continue;
        int s = sceBgftServiceDownloadStartTask(task);
        if (s < 0) { codes[i] = s; continue; }
        updateState.task = task; updateState.installing = 1; updateState.installPct = 0; updateState.lastPoll = SDL_GetTicks();
        updateSetNote(i == 0 ? "O PS4 está instalando a atualização" : "O PS4 está instalando; mantenha o Lume aberto até terminar");
        lume_toast("Instalando a atualização. Quando terminar, feche o Lume e abra de novo.");
        return;
    }
    char m[480]; snprintf(m, sizeof m, "O PS4 recusou a instalação (0x%08X / 0x%08X). %s", (unsigned)codes[0], (unsigned)codes[1], manual);
    updateSetNote(m); lume_toast(m);
}

// Acompanha a instalação (chamado no laço principal).
static void updatePollInstall() {
    if (!updateState.installing || SDL_GetTicks() - updateState.lastPoll < 700) return;
    updateState.lastPoll = SDL_GetTicks();
    if (updateViaAiu) {
        int pct = 0, st = aiuPoll(UPDATE_CONTENT_ID, updateSince, &updateSawBusy, &pct);
        if (st == 1) { updateState.installing = 0; updateState.installed = 1; updateViaAiu = false; updateSetNote("Atualização instalada"); lume_toast("Atualização instalada. Feche o Lume e abra de novo para usar a versão nova."); }
        else if (st < 0) { updateState.installing = 0; updateViaAiu = false; updateSetNote("A instalação não começou. Use o Package Installer do GoldHEN com o arquivo em " PKG_DIR_SYSTEM "."); }
        else updateState.installPct = pct;
        return;
    }
    OrbisBgftTaskProgress pr; memset(&pr, 0, sizeof pr);
    int r = sceBgftServiceDownloadGetProgress(updateState.task, &pr);
    if (r < 0 || (pr.length > 0 && pr.transferred >= pr.length)) {   // a tarefa terminou (some da lista ao concluir)
        updateState.installing = 0; updateState.installed = 1; updateState.task = -1;
        updateSetNote("Atualização instalada"); lume_toast("Atualização instalada. Feche o Lume e abra de novo para usar a versão nova.");
        return;
    }
    if (pr.errorResult != 0) {
        updateState.installing = 0; updateState.task = -1;
        char m[300]; snprintf(m, sizeof m, "A instalação falhou (0x%08X). Use o Package Installer do GoldHEN com o arquivo em " PKG_DIR_SYSTEM ".", (unsigned)pr.errorResult);
        updateSetNote(m); lume_toast(m); return;
    }
    if (pr.length > 0) updateState.installPct = (int)(pr.transferred * 100 / pr.length);
}

#endif

// Texto da linha "Atualizações do Lume" em Configurações.
static void updateRowText(char* out, int n) {
    UpdateState& u = updateState;
#ifdef LUME_LINUX
    if (u.installed) { snprintf(out, n, "%s instalada: reiniciar", u.version); return; }
    if (u.installing) { snprintf(out, n, "Instalando %s…", u.version); return; }
#endif
    if (u.installed) snprintf(out, n, "Instalada: feche e abra o Lume");
    else if (u.installing) snprintf(out, n, "Instalando %s: %d%%", u.version, u.installPct);
    else if (u.ready) snprintf(out, n, "%s pronta: instalar", u.version);
    else if (u.downloading) {
        long long got, total; SDL_LockMutex(dlMtx); got = updateDl.got; total = updateDl.total; SDL_UnlockMutex(dlMtx);
        if (total > 0) snprintf(out, n, "Baixando %s: %d%%", u.version, (int)(got * 100 / total)); else snprintf(out, n, "Baixando %s…", u.version);
    }
    else if (u.checking || (!u.done && !u.failed && !u.current)) snprintf(out, n, "Procurando…");
    else if (u.failed) snprintf(out, n, "Não deu certo: tentar de novo");
    else if (u.current) snprintf(out, n, "Em dia (%s)", updateVersaoAtual());
    else snprintf(out, n, "Procurar agora");
}

// ------------------------------------------------------------------ fila de ROMs (listas de ROMs)
// Separada da fila de PKG: thread própria (romWorker) e destino /data/lume/roms/<console>/<arquivo>.
// Download pela BearSSL (aceita qualquer servidor HTTPS, RSA ou ECDSA, e HTTP), em <arquivo>.part, que
// continua de onde parou (Range) se a conexão cair ou o app fechar. Depois, .zip é extraído quando o
// emulador do console não abre .zip (configuração "zip_rom"), e a biblioteca é relida.
#define ROMS_ROOT      "/data/lume/roms"
#define ROM_LISTS_TXT  DATA_DIR "/listas-roms.txt"   // um link de lista (JSON) por linha
#define ROM_LISTS_DIR  DATA_DIR "/listas"            // listas .json copiadas por FTP
static volatile int romLibDirty = 0;   // uma ROM ficou pronta: a thread principal relê a biblioteca
static char romReadyMsg[300] = "";

static void romDest(int game, char* out, int n) {
    snprintf(out, n, ROMS_ROOT "/%s/%s", lume_retro_sys_folder(lume_game_sys(game)), lume_game_file(game));
}
static long long fileSize(const char* p) { struct stat st; return stat(p, &st) == 0 ? (long long)st.st_size : -1; }
static void mkdirsTo(const char* dir) { // cria as pastas do caminho
    char t[400]; snprintf(t, sizeof t, "%s", dir);
    for (char* p = t + 1; *p; p++) if (*p == '/') { *p = 0; sceKernelMkdir(t, 0777); *p = '/'; }
    sceKernelMkdir(t, 0777);
}
static void removeTree(const char* dir) {
    DIR* d = opendir(dir); if (!d) { remove(dir); return; }
    struct dirent* e;
    while ((e = readdir(d)) != nullptr) {
        if (!strcmp(e->d_name, ".") || !strcmp(e->d_name, "..")) continue;
        char p[600]; snprintf(p, sizeof p, "%s/%s", dir, e->d_name);
        struct stat st; if (stat(p, &st) == 0 && S_ISDIR(st.st_mode)) removeTree(p); else remove(p);
    }
    closedir(d); rmdir(dir);
}
// Exclusão explícita remove somente arquivos concluídos. Parciais são dados de
// retomada e sobrevivem a excluir o item ou trocar a versão do aplicativo.
static void removeTreeKeepParts(const char* dir) {
    DIR* d = opendir(dir); if (!d) { if (!strstr(dir, ".part")) remove(dir); return; }
    struct dirent* e;
    while ((e = readdir(d)) != nullptr) {
        if (!strcmp(e->d_name, ".") || !strcmp(e->d_name, "..")) continue;
        char p[600]; snprintf(p, sizeof p, "%s/%s", dir, e->d_name);
        struct stat st; if (stat(p, &st) != 0) continue;
        if (S_ISDIR(st.st_mode)) removeTreeKeepParts(p);
        else if (!strstr(e->d_name, ".part")) remove(p);
    }
    closedir(d);
    rmdir(dir); // só remove se ficou vazio; um .part mantém a pasta
}

// As versões anteriores do Lume guardavam as mesmas capas em /data/lume/covers.
// O app retro passou a usar /data/lume-retro/covers para separar seus dados, mas
// os arquivos são compatíveis: copiar os que ainda não existem evita baixar
// novamente centenas de capas depois de uma atualização do PKG.
static int migrateLegacyCovers() {
    DIR* d = opendir(LEGACY_COVER_DIR); if (!d) return 0;
    int copied = 0; struct dirent* e;
    while ((e = readdir(d)) != nullptr) {
        if (!e->d_name[0] || !strncmp(e->d_name, ".", 1)) continue;
        char from[512], to[512];
        snprintf(from, sizeof from, "%s/%s", LEGACY_COVER_DIR, e->d_name);
        struct stat st; if (stat(from, &st) != 0 || !S_ISREG(st.st_mode)) continue;
        snprintf(to, sizeof to, "%s/%s", COVER_DIR, e->d_name);
        if (fileExists(to)) continue;
        int len = 0; char* data = readFile(from, &len);
        if (data && len > 8 && writeFileAtomic(to, data, len)) copied++;
        free(data);
    }
    closedir(d);
    // Se o cache antigo já estava completo, não force a tela de primeira
    // sincronização; itens novos ainda serão adicionados em segundo plano.
    if (copied > 0 && !fileExists(SYNC_MARK) && fileExists(LEGACY_SYNC_MARK)) {
        const char mark[] = COVER_CACHE_FORMAT "\n";
        writeFileAtomic(SYNC_MARK, mark, (int)sizeof(mark) - 1);
    }
    return copied;
}

struct RomCtx { Dl* d; FILE* f; const char* part; long long base, got, lastGot, discard, expected; uint32_t lastT, lowSince; float peakSpeed; bool first, html, writeErr, slowAbort; };
static int romHeaders(void* u, int status, long long clen) {
    RomCtx* c = (RomCtx*)u;
    // 200 com Range ignorado: preserve o .part e descarte o prefixo da
    // resposta completa antes de anexar o restante.
    c->discard = status == 200 && c->base > 0 ? c->base : 0;
    c->expected = clen > 0 ? (status == 206 ? c->base + clen : clen) : 0;
    SDL_LockMutex(dlMtx); c->d->total = clen > 0 ? (status == 206 ? c->base + clen : clen) : 0; c->d->got = c->base; SDL_UnlockMutex(dlMtx);
    lume_sw_start(&c->d->sw, (long long)SDL_GetTicks(), !(c->base > 0 && status == 200));
    return 0;
}
static int romData(void* u, const unsigned char* b, size_t n) {
    RomCtx* c = (RomCtx*)u;
    if (c->d->cancel || c->d->pause) return 1;
    if (c->first) {
        c->first = false;
        if (c->base == 0) { // uma página (HTML) no lugar do arquivo: link vencido, login, aviso de vírus...
            size_t i = 0; while (i < n && i < 64 && (b[i] == ' ' || b[i] == '\r' || b[i] == '\n' || b[i] == '\t')) i++;
            if (i < n && b[i] == '<') { c->html = true; return 1; }
        }
    }
    if (c->discard > 0) {
        long long skip = c->discard < (long long)n ? c->discard : (long long)n;
        c->discard -= skip; b += (size_t)skip; n -= (size_t)skip;
        if (!n) return 0;
    }
    if (fwrite(b, 1, n, c->f) != n) { c->writeErr = true; return 1; }
    c->got += (long long)n;
    uint32_t now = SDL_GetTicks();
    if (now - c->lastT >= 500) {
        float sp = (c->got - c->lastGot) / 1048576.f / ((now - c->lastT) / 1000.f);
        if (sp > c->peakSpeed) c->peakSpeed = sp;
        // Para ROMs vale a mesma regra dos PKGs: não interromper uma conexão
        // viva por queda de velocidade. Só uma falha real de rede aciona a
        // retomada por Range; o .part nunca é descartado.
        c->lowSince = 0;
        SDL_LockMutex(dlMtx);
        Dl* d = c->d; d->got = c->base + c->got; d->speed = d->speed > 0 ? d->speed * .6f + sp * .4f : sp;
        d->eta = (d->total > 0 && d->speed > .05f) ? (int)((d->total - d->got) / 1048576.f / d->speed) : 0;
        d->changed = true;
        SDL_UnlockMutex(dlMtx);
        c->lastGot = c->got; c->lastT = now;
        if (lume_sw_sample(&d->sw, (long long)now, c->got)) { c->slowAbort = true; return 1; }
    }
    return 0;
}
// 0 ok, 1 cancelado, 2 erro definitivo (HTTP 4xx, página no lugar do arquivo), 3 rede (dá para continuar),
// 4 gravação, 5 pausa/Range incompatível (o .part continua preservado).
static int downloadRom(const char* url, const char* path, Dl* d, char* why, int whyLen, const char* extraHeaders = nullptr, int* statusOut = nullptr) {
    char part[420]; snprintf(part, sizeof part, "%s.part", path); why[0] = 0;
    RomCtx c; memset(&c, 0, sizeof c); c.d = d; c.part = part; c.first = true; c.lastT = SDL_GetTicks();
    long long have = fileSize(part); c.base = have > 0 ? have : 0;
    c.f = fopen(part, c.base ? "ab" : "wb");
    if (!c.f) { snprintf(why, whyLen, "Não consegui gravar em %s (erro %d)", path, errno); return 4; }
    char range[64] = ""; if (c.base) snprintf(range, sizeof range, "Range: bytes=%lld-\r\n", c.base);
    if (c.base) printf("[lume] rom: continuando de %lld bytes\n", c.base);
    LumeNet net; memset(&net, 0, sizeof net);
    net.user = &c; net.connect = ps4Connect; net.read = ps4Read; net.write = ps4Write; net.close = ps4Close;
    net.entropy = ps4Entropy; net.now = ps4Now; net.onHeaders = romHeaders; net.onData = romData;
    char hdr[1800] = "";
    if (extraHeaders) snprintf(hdr, sizeof hdr, "%s%s", extraHeaders, range);
    else snprintf(hdr, sizeof hdr, "%s", range);
    net.extraHeaders = hdr[0] ? hdr : nullptr;
    SDL_LockMutex(dlMtx); d->got = c.base; SDL_UnlockMutex(dlMtx);
    int r = lume_https_get(url, &net, why, whyLen);
    if (statusOut) *statusOut = r;
    if (c.f) fclose(c.f);
    long long total = c.base + c.got;
    char host[96]; hostOf(url, host, sizeof host);
    int result;
    if (d->cancel) { result = 1; }
    else if (d->pause) { result = 5; }
    else if (c.slowAbort) { snprintf(why, whyLen, "Velocidade baixa por 30 s; reconectando do ponto atual"); result = 3; }
    else if (c.html) { snprintf(why, whyLen, "%s entregou uma página, não o arquivo (link vencido ou pede login?); parcial preservado", host); result = 2; }
    else if (c.writeErr) { snprintf(why, whyLen, "Erro ao gravar em %s (erro %d; falta espaço?)", path, errno); result = 4; }
    else if (r == 416 && c.base > 0) { snprintf(why, whyLen, "%s recusou a retomada (HTTP 416); parcial preservado", host); result = 2; }
    else if (r >= 200 && r < 300 && total > 0) {
        if (d->total > 0 && total < d->total) { snprintf(why, whyLen, "%s: conexão caiu em %lld de %lld MB", host, total / 1048576, d->total / 1048576); result = 3; }
        else if (c.discard > 0) { snprintf(why, whyLen, "%s: resposta terminou antes do ponto parcial; parcial preservado", host); result = 3; }
        else if (c.expected > 0 && total >= c.expected) { remove(path); result = rename(part, path) == 0 ? 0 : 4; if (result) snprintf(why, whyLen, "Não consegui renomear o arquivo (erro %d)", errno); }
        else { snprintf(why, whyLen, "%s: conexão terminou antes do fim; parcial preservado", host); result = 3; }
    }
    else if (r >= 400) {
        snprintf(why, whyLen, "%s: HTTP %d%s; parcial preservado", host, r, r == 403 ? " (bloqueado pelo servidor)" : (r == 404 ? " (não encontrado)" : ""));
        result = transientHttpStatus(r) ? 3 : 2;
    }
    else { if (!why[0]) snprintf(why, whyLen, "%s: falha na conexão (%d)", host, r); result = 3; }
    SDL_LockMutex(dlMtx); d->got = total; SDL_UnlockMutex(dlMtx);
    if (result != 0 && result != 1 && result != 5) printf("[lume] rom: %s\n", why);
    return result;
}

static int romAcceptsCb(const char* name, void* u) { return lume_retro_sys_accepts(*(int*)u, name); }
static bool extIs(const char* p, const char* e) { const char* d = strrchr(p, '.'); return d && !strcasecmp(d + 1, e); }
// Depois de baixar: extrai o .zip quando precisa (ou sempre / nunca, pela configuração). Atualiza d->file
// com o arquivo principal (o que a biblioteca mostra) e escreve o resultado em note.
// false = baixou, mas o emulador não vai abrir (note diz por quê).
struct RomExtrai { Dl* d; int sys; };
static int romAceita7z(const char* name, void* u) { return lume_retro_sys_accepts(((RomExtrai*)u)->sys, name); }
static void romProgresso7z(long long done, long long total, const char*, void* u) {
    Dl* d = ((RomExtrai*)u)->d;
    SDL_LockMutex(dlMtx); snprintf(d->note, sizeof d->note, "Extraindo o .7z (%d%%)", total > 0 ? (int)(done * 100 / total) : 0); d->changed = true; SDL_UnlockMutex(dlMtx);
}
static bool romFinish(Dl* d, int sys, char* note, int noteLen) {
    char path[400]; snprintf(path, sizeof path, "%s", d->file);
    int policy = lume_setting("zip_rom"); // 0 só quando precisar, 1 sempre, 2 nunca
    int destino = lume_rom_destino(path, lume_retro_sys_accepts(sys, path), lume_retro_sys_is_arcade(sys), policy);
    if (destino == LUME_ROM_ZIP || destino == LUME_ROM_7Z) {
        const char* tipo = destino == LUME_ROM_7Z ? ".7z" : ".zip";
        SDL_LockMutex(dlMtx); d->speed = 0; snprintf(d->note, sizeof d->note, "Extraindo o %s\xE2\x80\xA6", tipo); d->changed = true; SDL_UnlockMutex(dlMtx);
        char dir[400]; snprintf(dir, sizeof dir, "%s", path); dir[strlen(dir) - strlen(tipo)] = 0; // pasta com o nome do .zip/.7z
        char mainF[700] = "", why[300] = "";
        int n; ExtraiVez vez;   // 2.6.8: uma extração por vez
        if (destino == LUME_ROM_7Z) {
            RomExtrai u = {d, sys}; LumeExtrair op; memset(&op, 0, sizeof op);
            op.accepts = romAceita7z; op.progress = romProgresso7z; op.user = &u; op.cancel = &d->cancel;
            n = lume_7z_all(path, dir, &op, mainF, sizeof mainF, why, sizeof why);
        } else n = lume_unzip_all(path, dir, romAcceptsCb, &sys, mainF, sizeof mainF, why, sizeof why, &d->cancel);
        if (n > 0) {
            remove(path);
            SDL_LockMutex(dlMtx); snprintf(d->file, sizeof d->file, "%s", mainF[0] ? mainF : dir); SDL_UnlockMutex(dlMtx);
            if (mainF[0]) snprintf(note, noteLen, "Pronto: %s", mainF);
            else snprintf(note, noteLen, "Extraído em %s, mas nenhum arquivo que este emulador abre", dir);
            printf("[lume] rom: %d arquivos extraidos em %s\n", n, dir);
            return mainF[0] != 0;
        } else {
            // Falha na extração não pode destruir um parcial existente dentro
            // da pasta de destino; preserve qualquer .part para retomada.
            removeTreeKeepParts(dir);
            snprintf(note, noteLen, "Baixado, mas não extraiu: %s. O %s ficou em %s", why, tipo, path);
        }
        return false;
    }
    if (destino == LUME_ROM_NAO_ABRE) {
        const char* e = strrchr(path, '.'); if (!e || strchr(e, '/')) e = "sem extensão";
        snprintf(note, noteLen, "Baixado, mas este emulador não abre arquivo %s. Ficou em %s", e, path); return false;
    }
    snprintf(note, noteLen, "Pronto: %s", path);
    return true;
}

// ROM com link de torrent: baixa e leva os arquivos para a pasta do console (d->file passa a ser o que abre o jogo).
static int downloadRomTorrent(const char* src, const char* dir, int sys, Dl* d, char* why, int whyLen) {
    char root[600] = "", jogo[sizeof d->file] = "";
    int r = downloadTorrent(src, d, why, whyLen, nullptr, 0, root, sizeof root);
    if (r != 0) return r;
    if (const char* e = lume_rom_guardar(root, dir, romAcceptsCb, &sys, jogo, sizeof jogo)) { snprintf(why, whyLen, "Torrent baixado, mas %s (ficou em %s)", e, root); return 2; }
    SDL_LockMutex(dlMtx); snprintf(d->file, sizeof d->file, "%s", jogo); d->changed = true; SDL_UnlockMutex(dlMtx);
    return 0;
}

// Duas threads: uma para links comuns e outra para torrents (um torrent sem ninguém enviando não segura os outros).
static const char* romUrl(const Dl& d) { return d.url[0] ? d.url : lume_game_pkg_url(d.game); }
static int romWorker(void* soTorrent) {
    for (;;) {
        Dl* next = nullptr;
        SDL_LockMutex(dlMtx);
        if (lume_extracao_ocupada(&extracao)) { SDL_UnlockMutex(dlMtx); SDL_Delay(400); continue; }   // 2.6.8: espera a extração
        for (int i = 0; i < nDl && !next; i++) if (!dls[i].removed && dls[i].state == LUME_DL_QUEUED && isRomDl(dls[i]) && (lume_rom_fonte(romUrl(dls[i])) == LUME_FONTE_TORRENT) == (soTorrent != nullptr)) next = &dls[i];
        if (next) { next->state = LUME_DL_DOWNLOADING; next->got = next->total = 0; next->speed = 0; next->eta = 0; next->cancel = 0; next->pause = 0; memset(&next->sw, 0, sizeof next->sw); snprintf(next->note, sizeof next->note, "Conectando\xE2\x80\xA6"); next->changed = true; dlDirty = 1; }
        SDL_UnlockMutex(dlMtx);
        if (!next) { SDL_Delay(400); continue; }

        SDL_LockMutex(dlMtx); int sys = lume_game_sys(next->game); SDL_UnlockMutex(dlMtx);
        char path[400]; snprintf(path, sizeof path, "%s", next->file);
        char dir[400]; snprintf(dir, sizeof dir, "%s", path); { char* s = strrchr(dir, '/'); if (s) *s = 0; } mkdirsTo(dir);
        char part[420]; snprintf(part, sizeof part, "%s.part", path);
        int result = 3; char why[300] = "";
        if (fileExists(path) && fileSize(part) < 0) { result = 0; printf("[lume] rom ja estava no PS4: %s\n", path); }
        else if (lume_rom_fonte(romUrl(*next)) == LUME_FONTE_INVALIDA) { snprintf(why, sizeof why, "O Lume não sabe baixar o link deste item"); result = 2; }
        else if (!httpInit()) snprintf(why, sizeof why, "A rede não iniciou (veja o log)");
        else if (soTorrent) {
            if (fileSize(part) == 0) remove(part);   // sobra de quando o torrent era tratado como link comum
            result = downloadRomTorrent(romUrl(*next), dir, sys, next, why, sizeof why);
        } else {
            const char* listed = romUrl(*next);
            char refreshed[1600] = "";
            if (refreshExpiringUrl(next, path, listed, refreshed, sizeof refreshed)) listed = next->url;
            // Retentativa contínua; cada queda preserva o .part e continua por
            // Range. Cancelar/pausar continua disponível na tela.
            unsigned long attempt = 0; bool renovou = false, resolveu = false, semRelay = false; long long progressAt = 0;
            for (;;) {
                if (next->cancel || next->pause) break;
                if (attempt) { SDL_LockMutex(dlMtx); snprintf(next->note, sizeof next->note, "Tentando de novo (%lu; parcial preservado)\xE2\x80\xA6", attempt + 1); next->changed = true; SDL_UnlockMutex(dlMtx); SDL_Delay(attempt < 8 ? (Uint32)(2000u * attempt) : 15000u); }
                // 2.6.5: link direto novo a cada tentativa (também ao retomar), tirado da página do link da lista.
                // 'listed' continua sendo o link da lista; 'src' vale só para esta tentativa.
                if (next->got > progressAt + (1 << 20)) { progressAt = next->got; resolveu = false; }
                char directUrl[1600] = "", directHdr[760] = "";
                { int rs = resolveLink(next, listed, directUrl, sizeof directUrl, directHdr, sizeof directHdr, why, sizeof why);
                  if (rs == LUME_RES_PARAR) { if (!next->cancel && !next->pause) result = 2; break; }   // captcha/removido/login: nota clara, sem insistir
                  if (rs == LUME_RES_REDE) { result = 3; attempt++; continue; } }
                const char* src = directUrl[0] ? directUrl : listed;
                char relayUrl[1600] = "", relayHeaders[1400] = "";
                bool relay = !semRelay && lume_cloud_archive_proxy(src, relayUrl, sizeof relayUrl, relayHeaders, sizeof relayHeaders) != 0;
                int relayStatus = 0, directStatus = 0;
                result = downloadRom(relay ? relayUrl : src, path, next, why, sizeof why, relay ? relayHeaders : (directHdr[0] ? directHdr : nullptr), relay ? &relayStatus : &directStatus);
                if (int cod = lume_renova_codigo(relayStatus, directStatus, why)) {
                    if (directUrl[0] && !resolveu) { resolveu = true; printf("[lume] resolver: HTTP %d, abrindo a pagina de novo\n", cod); result = 3; continue; }
                    if (!renovou) {
                        char renewed[1600] = ""; renovou = true;
                        if (refreshExpiringUrl(next, path, listed, renewed, sizeof renewed, cod)) {
                            listed = next->url; semRelay = true; result = 3; continue;
                        }
                    }
                }
                if (relay && (relayStatus == 409 || relayStatus == 503)) {
                    SDL_LockMutex(dlMtx); snprintf(next->note, sizeof next->note, "Relay sem sessão; tentando link direto…"); next->changed = true; SDL_UnlockMutex(dlMtx);
                    semRelay = true;
                    result = downloadRom(src, path, next, why, sizeof why, directHdr[0] ? directHdr : nullptr, &directStatus);
                }
                if (result == 5) {
                    if (next->pause || next->cancel) break;
                    snprintf(why, sizeof why, "A retomada foi recusada; o parcial foi preservado para nova tentativa");
                    result = 2;
                    break;
                }
                if (result != 3 || next->cancel || next->pause) break;
                // 2.4.9: reconexão por lentidão não é falha: volta na hora, sem esperar.
                if (strstr(why, "Velocidade baixa")) attempt = 0; else attempt++;
            }
        }
        char note[300] = "";
        if (result == 0 && !next->cancel && !romFinish(next, sys, note, sizeof note)) { result = 2; snprintf(why, sizeof why, "%s", note); }
        if (result == 1 || next->cancel) remove(part);   // 2.4.2: cancelar apaga o parcial
        SDL_LockMutex(dlMtx);
        if (result == 1 || next->cancel) next->removed = true;
        else if (result == 5 || next->pause) { next->state = LUME_DL_PAUSED; next->speed = 0; snprintf(next->note, sizeof next->note, "Pausado. O arquivo parcial foi mantido."); }
        else if (result == 0) {
            next->state = LUME_DL_DONE; next->onDisk = true; next->speed = 0;
            snprintf(next->note, sizeof next->note, "%s", note);
            snprintf(romReadyMsg, sizeof romReadyMsg, "%s está pronto para jogar em %s", lume_game_title(next->game), lume_sys_name(sys));   // a lista pode ter mudado durante o download
            romLibDirty = 1;
        } else {
            next->state = LUME_DL_FAILED;
            snprintf(next->note, sizeof next->note, "%s%s", why[0] ? why : "Falha desconhecida", result == 3 ? " (Tentar de novo continua de onde parou)" : "");
        }
        printf("[lume] rom %s: resultado %d\n", path, result);
        next->changed = true; dlDirty = 1;
        SDL_UnlockMutex(dlMtx);
    }
    return 0;
}

// ------------------------------------------------------------------ 2.5.0: Loja de compactados
static void compProgress(long long done, long long total, const char* name, void* u) {
    Dl* d = (Dl*)u;
    SDL_LockMutex(dlMtx);
    d->got = done; d->total = total; d->speed = 0; d->eta = 0;
    snprintf(d->note, sizeof d->note, "Extraindo no PS4 (%d%%)%s%s", total > 0 ? (int)(done * 100 / total) : 0, name && *name ? ": " : "", name ? name : "");
    d->changed = true;
    SDL_UnlockMutex(dlMtx);
}
// Retorno igual ao dos outros downloads: 0 ok (d->file = PKG extraído), 1 cancelado, 2 falha, 3 rede, 5 pausado.
static int downloadComp(Dl* d, char* why, int whyLen) {
    char dir[160]; snprintf(dir, sizeof dir, "%s/" COMP_DIR, pkgDir); mkdir(dir, 0777);
    char path[400]; snprintf(path, sizeof path, "%s/%s", pkgDir, d->file);
    char part[420]; snprintf(part, sizeof part, "%s.part", path);
    const char* src = d->url[0] ? d->url : lume_game_pkg_url(d->game);
    char refreshed[1600] = "";
    if (refreshExpiringUrl(d, path, src, refreshed, sizeof refreshed)) src = d->url;
    char arch[600]; snprintf(arch, sizeof arch, "%s", path);
    char torrentRoot[600] = "";
    int result = 3;
    if (fileExists(path) && fileSize(part) < 0) { result = 0; printf("[lume] compactado ja baixado: %s\n", path); }   // extração anterior falhou: não baixa de novo
    else if (!httpInit()) { snprintf(why, whyLen, "A rede não iniciou (veja o log)"); return 2; }
    else if (isTorrentSource(src)) {
        arch[0] = 0;
        result = downloadTorrent(src, d, why, whyLen, arch, sizeof arch, torrentRoot, sizeof torrentRoot);
        if (result == 0 && !arch[0]) return 0;   // o torrent já tinha o .pkg solto: downloadTorrent moveu e acertou d->file
    } else {
        unsigned long attempt = 0; bool renovou = false, resolveu = false, semRelay = false; long long progressAt = 0;
        for (;;) {   // mesma retentativa da fila de ROMs: cada queda preserva o .part e continua por Range
            if (d->cancel || d->pause) break;
            if (attempt) { SDL_LockMutex(dlMtx); snprintf(d->note, sizeof d->note, "Tentando de novo (%lu; parcial preservado)\xE2\x80\xA6", attempt + 1); d->changed = true; SDL_UnlockMutex(dlMtx); SDL_Delay(attempt < 8 ? (Uint32)(2000u * attempt) : 15000u); }
            // 2.6.5: link direto novo a cada tentativa (também ao retomar), tirado da página do link da lista ('src').
            if (d->got > progressAt + (1 << 20)) { progressAt = d->got; resolveu = false; }
            char directUrl[1600] = "", directHdr[760] = "";
            { int rs = resolveLink(d, src, directUrl, sizeof directUrl, directHdr, sizeof directHdr, why, whyLen);
              if (rs == LUME_RES_PARAR) { if (!d->cancel && !d->pause) result = 2; break; }   // captcha/removido/login: nota clara, sem insistir
              if (rs == LUME_RES_REDE) { result = 3; attempt++; continue; } }
            const char* fonte = directUrl[0] ? directUrl : src;
            char relayUrl[1600] = "", relayHeaders[1400] = "";
            bool relay = !semRelay && lume_cloud_archive_proxy(fonte, relayUrl, sizeof relayUrl, relayHeaders, sizeof relayHeaders) != 0;
            int relayStatus = 0, directStatus = 0;
            result = downloadRom(relay ? relayUrl : fonte, path, d, why, whyLen, relay ? relayHeaders : (directHdr[0] ? directHdr : nullptr), relay ? &relayStatus : &directStatus);
            if (int cod = lume_renova_codigo(relayStatus, directStatus, why)) {
                if (directUrl[0] && !resolveu) { resolveu = true; printf("[lume] resolver: HTTP %d, abrindo a pagina de novo\n", cod); result = 3; continue; }
                if (!renovou) {
                    char renewed[1600] = ""; renovou = true;
                    if (refreshExpiringUrl(d, path, src, renewed, sizeof renewed, cod)) {
                        src = d->url; semRelay = true; result = 3; continue;
                    }
                }
            }
            if (relay && (relayStatus == 409 || relayStatus == 503)) {
                SDL_LockMutex(dlMtx); snprintf(d->note, sizeof d->note, "Relay sem sessão; tentando link direto\xE2\x80\xA6"); d->changed = true; SDL_UnlockMutex(dlMtx);
                semRelay = true;
                result = downloadRom(fonte, path, d, why, whyLen, directHdr[0] ? directHdr : nullptr, &directStatus);
            }
            if (result == 5) {
                if (d->pause || d->cancel) break;
                snprintf(why, whyLen, "A retomada foi recusada; o parcial foi preservado para nova tentativa");
                result = 2; break;
            }
            if (result != 3 || d->cancel || d->pause) break;
            if (strstr(why, "Velocidade baixa")) attempt = 0; else attempt++;
        }
    }
    if (d->cancel) return 1;
    if (d->pause) return 5;
    if (result != 0) return result;

    // ---- extrair
    unsigned char mg[6] = {0};
    { FILE* f = fopen(arch, "rb"); if (f) { if (fread(mg, 1, 6, f) != 6) mg[0] = 0; fclose(f); } }
    int fmt = lume_comp_formato(mg, 6); bool is7z = fmt == 1, isZip = fmt == 2;
    if (!is7z && !isZip) {
        if (!torrentRoot[0]) remove(arch);   // página de erro/arquivo estranho: baixar de novo no Tentar de novo
        snprintf(why, whyLen, "O arquivo baixado não é .zip nem .7z (o PS4 só extrai esses; .rar extraia no PC)");
        return 2;
    }
    char out[620]; snprintf(out, sizeof out, "%s.extraindo", arch);
    removeTree(out);   // sobra de uma extração interrompida
    SDL_LockMutex(dlMtx); d->speed = 0; d->eta = 0; snprintf(d->note, sizeof d->note, "Extraindo no PS4\xE2\x80\xA6"); d->changed = true; SDL_UnlockMutex(dlMtx);
    char mainF[700] = "", ewhy[300] = "";
    int n;
    { ExtraiVez vez;   // 2.6.8: uma extração por vez
    if (is7z) {
        LumeExtrair op; memset(&op, 0, sizeof op);
        op.progress = compProgress; op.user = d; op.cancel = &d->cancel;
        n = lume_7z_all(arch, out, &op, mainF, sizeof mainF, ewhy, sizeof ewhy);
    } else n = lume_unzip_all(arch, out, nullptr, nullptr, mainF, sizeof mainF, ewhy, sizeof ewhy, &d->cancel);
    }
    if (d->cancel) {   // cancelar apaga tudo: extração e o compactado
        removeTree(out); if (torrentRoot[0]) removeTree(torrentRoot); else remove(arch);
        return 1;
    }
    if (n < 0) { removeTree(out); snprintf(why, whyLen, "Baixou, mas não extraiu: %s", ewhy[0] ? ewhy : "erro desconhecido"); return 2; }
    char pkg[600] = ""; long long pkgSize = 0;
    findLargestPkg(out, 0, pkg, sizeof pkg, &pkgSize);
    if (!pkg[0]) { removeTree(out); snprintf(why, whyLen, "O compactado não tem .pkg dentro (o PS4 só instala PKG). Ficou em %s", arch); return 2; }
    char cid[40] = ""; uint64_t hdrSize = 0;
    if (!readPkgHeader(pkg, cid, &hdrSize)) { removeTree(out); snprintf(why, whyLen, "O .pkg de dentro do compactado não é um PKG válido"); return 2; }
    const char* base = strrchr(pkg, '/'); base = base ? base + 1 : pkg;
    char dest[400]; snprintf(dest, sizeof dest, "%s/%s", pkgDir, base);
    if (fileExists(dest)) unlink(dest);
    if (rename(pkg, dest) != 0) { removeTree(out); snprintf(why, whyLen, "Não consegui mover o PKG para %s (erro %d)", pkgDir, errno); return 2; }
    printf("[lume] compactado: %d arquivos extraidos, PKG %s\n", n, dest);
    removeTree(out);
    if (torrentRoot[0]) removeTree(torrentRoot); else remove(arch);   // libera o espaço: o PKG já está fora
    SDL_LockMutex(dlMtx);
    snprintf(d->file, sizeof d->file, "%s", base);
    if (cid[0]) snprintf(d->contentId, sizeof d->contentId, "%s", cid);
    d->got = d->total = pkgSize; d->changed = true; dlDirty = 1;
    d->pause = 0;   // Pausar durante a extração não vale: o item agora é um PKG pronto
    SDL_UnlockMutex(dlMtx);
    return 0;
}

// Jogo da biblioteca que corresponde a uma ROM baixada (-1 = ainda não está na biblioteca).
static int libGameForRomDl(int game) {
    char p[400] = "";
    SDL_LockMutex(dlMtx); Dl* d = dlFind(game); if (d) localPath(*d, p, sizeof p); SDL_UnlockMutex(dlMtx);
    if (!p[0]) return -1;
    for (int i = 0, n = lume_game_count(); i < n; i++) if (lume_game_is_rom(i) && !strcmp(lume_game_path(i), p)) return i;
    return -1;
}

// ---- listas de ROMs: links em listas-roms.txt (baixados em segundo plano para lista-<hash>.json) e
// arquivos .json em /data/lume-retro/listas (por FTP)
static int romListUrls(char urls[][600], int max) {
    int len = 0, n = 0; char* t = readFile(ROM_LISTS_TXT, &len); if (!t) return 0;
    // sem strtok: esta função roda na thread de sincronização e na principal
    char* p = t;
    while (*p && n < max) {
        char* end = p; while (*end && *end != '\n' && *end != '\r') end++;
        char* next = *end ? end + 1 : end; *end = 0;
        char* s = p; while (*s == ' ' || *s == '\t') s++;
        char* e = s + strlen(s); while (e > s && (e[-1] == ' ' || e[-1] == '\t')) *--e = 0;
        if (!strncmp(s, "http://", 7) || !strncmp(s, "https://", 8)) snprintf(urls[n++], 600, "%s", s);
        p = next;
    }
    free(t); return n;
}
static void romListCache(const char* url, char* out, int n) {
    uint32_t h = 2166136261u; for (const unsigned char* p = (const unsigned char*)url; *p; p++) { h ^= *p; h *= 16777619u; }
    snprintf(out, n, DATA_DIR "/lista-%08x.json", (unsigned)h);
}
struct MemBuf { char* b; int n, cap, max; bool tooBig; };
static int memData(void* u, const unsigned char* b, size_t n) {
    MemBuf* m = (MemBuf*)u;
    if (m->n + (int)n > m->max) { m->tooBig = true; return 1; }
    if (m->n + (int)n + 1 > m->cap) { int nc = m->cap ? m->cap : 65536; while (nc < m->n + (int)n + 1) nc *= 2; char* nb = (char*)realloc(m->b, nc); if (!nb) { m->tooBig = true; return 1; } m->b = nb; m->cap = nc; }
    memcpy(m->b + m->n, b, n); m->n += (int)n; m->b[m->n] = 0; return 0;
}
// Baixa uma lista pela BearSSL (qualquer servidor). Devolve o texto (malloc) ou nullptr.
static char* fetchText(const char* url, int* outLen, char* why, int whyLen) {
    MemBuf m; memset(&m, 0, sizeof m); m.max = 32 * 1024 * 1024;
    LumeNet net; memset(&net, 0, sizeof net);
    net.user = &m; net.connect = ps4Connect; net.read = ps4Read; net.write = ps4Write; net.close = ps4Close;
    net.entropy = ps4Entropy; net.now = ps4Now; net.onData = memData;
    why[0] = 0;
    int r = lume_https_get(url, &net, why, whyLen);
    if (r < 200 || r >= 300 || m.tooBig || !m.n) { if (!why[0]) snprintf(why, whyLen, m.tooBig ? "lista grande demais" : "HTTP %d", r); free(m.b); return nullptr; }
    *outLen = m.n; return m.b;
}
#ifndef LUME_LINUX
// Reserva do httpGet: mesma coisa pela BearSSL (certificado conferido).
static uint8_t* httpGetTls(const char* url, int* outLen, int maxLen, int* codigo) {
    MemBuf m; memset(&m, 0, sizeof m); m.max = maxLen;
    LumeNet net; memset(&net, 0, sizeof net);
    net.user = &m; net.connect = ps4Connect; net.read = ps4Read; net.write = ps4Write; net.close = ps4Close;
    net.entropy = ps4Entropy; net.now = ps4Now; net.onData = memData;
    char why[200] = ""; *outLen = 0;
    int r = lume_https_get(url, &net, why, sizeof why);
    if (codigo && r > 0) *codigo = r;
    if (r != 200 || m.tooBig || !m.n) { if (why[0]) printf("[lume] %s\n", why); free(m.b); return nullptr; }
    *outLen = m.n; return (uint8_t*)m.b;
}
#endif
// 2.6.5: baixa UMA página (HTML/JSON) para o resolvedor de links, com pouca memória: lê no máximo `max` bytes e para
// (o resto é jogado fora); se a resposta não começa como texto (<, { ou [), é o próprio arquivo: para na hora e avisa
// por *notText. Devolve o texto (malloc, liberar) só com resposta 2xx; *status = código HTTP (0 = falha de rede).
struct PageBuf { char* b; int n, cap, max, status; bool sniffed, notText; };
static int pageHeaders(void* u, int status, long long) { ((PageBuf*)u)->status = status; return 0; }
static int pageData(void* u, const unsigned char* b, size_t n) {
    PageBuf* m = (PageBuf*)u;
    if (!m->sniffed) {
        size_t i = 0;
        if (n >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF) i = 3;
        while (i < n && (b[i] == ' ' || b[i] == '\t' || b[i] == '\r' || b[i] == '\n')) i++;
        if (i >= n) return 0;   // só espaços até agora: espera o próximo pedaço
        m->sniffed = true;
        if (b[i] != '<' && b[i] != '{' && b[i] != '[') { m->notText = true; return 1; }
    }
    size_t room = (size_t)(m->max - m->n), take = n < room ? n : room;
    if (take > 0) {
        if (m->n + (int)take + 1 > m->cap) {
            int nc = m->cap ? m->cap : 32768; while (nc < m->n + (int)take + 1) nc *= 2;
            char* nb = (char*)realloc(m->b, nc); if (!nb) return 1;
            m->b = nb; m->cap = nc;
        }
        memcpy(m->b + m->n, b, take); m->n += (int)take; m->b[m->n] = 0;
    }
    return take < n ? 1 : 0;   // chegou ao limite: para de baixar
}
static char* fetchPage(const char* url, int max, int* outLen, int* status, int* notText, char* why, int whyLen) {
    PageBuf m; memset(&m, 0, sizeof m); m.max = max;
    LumeNet net; memset(&net, 0, sizeof net);
    net.user = &m; net.connect = ps4Connect; net.read = ps4Read; net.write = ps4Write; net.close = ps4Close;
    net.entropy = ps4Entropy; net.now = ps4Now; net.onHeaders = pageHeaders; net.onData = pageData;
    why[0] = 0; *outLen = 0; *notText = 0;
    int r = lume_https_get(url, &net, why, whyLen);
    int st = r == LUME_HTTPS_ABORTED ? m.status : (r > 0 ? r : 0);
    *status = st;
    if (m.notText) { *notText = 1; free(m.b); return nullptr; }
    if (st < 200 || st >= 300 || m.n <= 0) {
        if (!why[0]) { if (st) snprintf(why, whyLen, "HTTP %d", st); else snprintf(why, whyLen, "sem resposta"); }
        free(m.b); return nullptr;
    }
    *outLen = m.n; return m.b;
}
// Lê as listas já baixadas e as da pasta (chamar entre lume_begin_catalog e lume_end_catalog).
static int loadRomLists(int* outRoms) {
    char path[700]; int lists = 0, roms = 0;
    static char urls[64][600]; int nu = romListUrls(urls, 64);
    for (int i = 0; i < nu; i++) {
        romListCache(urls[i], path, sizeof path);
        int len = 0; char* json = readFile(path, &len);
        if (!json) { printf("[lume] lista de ROMs ainda nao baixada: %s\n", urls[i]); continue; }
        int n = lume_add_feed(json, len, LUME_FEED_ROMS); free(json);
        printf("[lume] lista de ROMs %s: %d itens, %d ignorados\n", urls[i], n, lume_feed_skipped());
        lists++; roms += n;
    }
    const char* dirs[3] = {ROM_LISTS_DIR, "/mnt/usb0/lume/listas", "/mnt/usb1/lume/listas"};
    for (int k = 0; k < 3; k++) {
        DIR* d = opendir(dirs[k]); if (!d) continue; struct dirent* e;
        while ((e = readdir(d)) != nullptr) {
            const char* x = strrchr(e->d_name, '.'); if (!x || strcasecmp(x, ".json") != 0) continue;
            snprintf(path, sizeof path, "%s/%s", dirs[k], e->d_name);
            int len = 0; char* json = readFile(path, &len); if (!json) continue;
            int n = lume_add_feed(json, len, LUME_FEED_ROMS); free(json);
            printf("[lume] lista de ROMs %s: %d itens, %d ignorados\n", path, n, lume_feed_skipped());
            lists++; roms += n;
        }
        closedir(d);
    }
    *outRoms = roms; return lists;
}

// Ações pedidas pela interface (main thread).
static void handleAction(int act, int game) {
    SDL_LockMutex(dlMtx);
    Dl* d = dlFind(game);
    char lp[400];
    bool rom = lume_game_is_romdl(game) != 0;
    bool comp = !rom && lume_game_is_comp(game) != 0;   // 2.5.0: Loja de compactados
    switch (act) {
        case LUME_ACT_DOWNLOAD: case LUME_ACT_RETRY:
            // 2.4.7: item que um worker ainda está baixando (ou o sistema instalando)
            // não volta para a fila: dois workers gravariam o mesmo .part.
            if (d && !lume_dl_requeue_allowed(d->state == LUME_DL_DOWNLOADING, d->state == LUME_DL_INSTALLING)) {
                SDL_UnlockMutex(dlMtx); lume_toast("Este download já está em andamento"); return;
            }
            if (!d && !rom) {
                char nf[320]; if (comp) compFileName(game, nf, sizeof nf); else makeFileName(game, nf, sizeof nf);
                for (int qi = 0; qi < nDl; qi++) {
                    const Dl& qd = dls[qi];
                    if (!qd.removed && !strcmp(qd.file, nf) && (qd.state == LUME_DL_QUEUED || qd.state == LUME_DL_DOWNLOADING || qd.state == LUME_DL_PAUSED)) {
                        SDL_UnlockMutex(dlMtx); lume_toast("Este jogo já está na fila por outra fonte"); return;
                    }
                }
                int waiting = 0;
                for (int qi = 0; qi < nDl; qi++) {
                    const Dl& qd = dls[qi];
                    if (!qd.removed && !isRomDl(qd) && qd.state == LUME_DL_QUEUED) waiting++;
                }
                if (waiting >= MAX_PKG_WAITING) {
                    SDL_UnlockMutex(dlMtx);
                    lume_toast("A fila de PKG já tem 20 itens aguardando");
                    return;
                }
            }
            if (!d) { if (nDl >= 256) break; d = &dls[nDl++]; memset(d, 0, sizeof *d); d->game = game; d->task = -1; snprintf(d->url, sizeof d->url, "%s", lume_game_pkg_url(game)); if (!rom) makeFileName(game, d->file, sizeof d->file); }
            if (comp) compFileName(game, d->file, sizeof d->file); // de novo no Tentar de novo (depois de extrair, file é o PKG)
            else if (!d->url[0]) snprintf(d->url, sizeof d->url, "%s", lume_game_pkg_url(game));
            if (rom) romDest(game, d->file, sizeof d->file); // de novo no Tentar de novo (a extração pode ter mudado o caminho)
            d->state = LUME_DL_QUEUED; d->onDisk = false; d->cancel = 0; d->pause = 0; snprintf(d->note, sizeof d->note, rom ? "Aguardando na fila de ROMs" : "Aguardando na fila"); d->changed = true; break;
        case LUME_ACT_RESUME:
            if (!d || d->state != LUME_DL_PAUSED) break;
            d->pause = 0; d->cancel = 0; d->state = LUME_DL_QUEUED; snprintf(d->note, sizeof d->note, rom ? "Retomando a fila de ROMs" : "Retomando a fila"); d->changed = true; break;
        case LUME_ACT_PAUSE:
            if (!d || d->state != LUME_DL_DOWNLOADING) break;
            d->pause = 1; snprintf(d->note, sizeof d->note, "Pausando…"); d->changed = true; break;
        case LUME_ACT_CANCEL:
            if (!d) break;
            // 2.4.2: cancelar remove o item da fila E apaga o parcial (.part, ou os
            // arquivos do torrent). Se estiver baixando, o worker apaga depois de
            // fechar o arquivo; parado (na fila/pausado), apaga aqui.
            if (d->state == LUME_DL_DOWNLOADING) d->cancel = 1;
            else { removeCancelledPart(d); cancelTorrentFiles(d); d->removed = true; }
            d->changed = true; break;
        case LUME_ACT_INSTALL:
            if (d && !rom && (d->state == LUME_DL_DONE)) { d->state = LUME_DL_INSTALLING; d->task = -1; d->got = 0; d->total = 0; snprintf(d->note, sizeof d->note, "Preparando a instalação\xE2\x80\xA6"); d->changed = true; }
            break;
        case LUME_ACT_DELETE_PKG:
            if (!d) break;
            localPath(*d, lp, sizeof lp);
            if (rom) {
                // ROM extraída numa subpasta (/data/lume/roms/<console>/<jogo>/...): apaga a subpasta inteira
                char parent[400]; snprintf(parent, sizeof parent, "%s", lp); char* s = strrchr(parent, '/'); if (s) *s = 0;
                char consoleDir[400]; snprintf(consoleDir, sizeof consoleDir, ROMS_ROOT "/%s", lume_retro_sys_folder(lume_game_sys(game)));
                size_t cl = strlen(consoleDir);
                if (!strncmp(parent, consoleDir, cl) && parent[cl] == '/' && !strchr(parent + cl + 1, '/')) removeTreeKeepParts(parent); else remove(lp);
                d->onDisk = false; d->state = LUME_DL_DELETED; snprintf(d->note, sizeof d->note, "Arquivo concluído excluído; parcial preservado");
                romLibDirty = 1; romReadyMsg[0] = 0;
                d->changed = true; break;
            }
            remove(lp); // Nunca remova lp.part: ele permite retomar em outra versão do app.
            d->onDisk = false;
            if (d->state == LUME_DL_INSTALLED) snprintf(d->note, sizeof d->note, "PKG concluído excluído; parcial preservado");
            else { d->state = LUME_DL_DELETED; snprintf(d->note, sizeof d->note, "PKG concluído excluído; parcial preservado"); }
            d->changed = true; break;
        case LUME_ACT_FORGET:
            if (d) { d->removed = true; d->changed = true; } break;
    }
    dlDirty = 1;
    SDL_UnlockMutex(dlMtx);
}

// Copia o estado dos downloads para a interface.
static void syncDownloadsToUi() {
    SDL_LockMutex(dlMtx);
    for (int i = 0; i < nDl; i++) {
        Dl& d = dls[i]; if (!d.changed) continue;
        d.changed = false;
        if (d.removed) { lume_dl_remove(d.game); continue; }
        float prog = d.total > 0 ? (float)((double)d.got / (double)d.total) : 0.f;
        lume_dl_set(d.game, d.state, prog, d.speed, d.eta, d.onDisk ? 1 : 0, d.note);
    }
    // Itens removidos ficam marcados (sem mover a lista: a thread de download pode estar usando um deles).
    SDL_UnlockMutex(dlMtx);
}

// ------------------------------------------------------------------ sincronização (thread)
// game = -1: capa de item novo (para a próxima abertura) ou de um item que saiu da tela (modo emulador).
// taken: a thread já pegou esta tarefa.
// jogo: chave do jogo no pacote (0 = capa escolhida, que é só deste item).
struct Job { char url[512]; char path[256]; char key[24]; uint64_t jogo; int game; bool taken; };
static Job* jobs = nullptr; static int nJobs = 0, capJobs = 0;
static SDL_mutex* mtx = nullptr;
static int readyQ[8192]; static int nReady = 0;
static volatile int wDone = 0, wFailed = 0, wTotal = 0, wFinished = 0, wNetFail = 0;
static volatile int coverPaused = 0;
// coversOnly: a thread reiniciada só para capas da tela não baixa de novo as listas do catálogo.
static volatile int coversOnly = 0;
static char wStatus[160] = "";
static SDL_Thread* worker = nullptr;
// Lista do servidor (lume_lista_app.h). Pronta: há outra no disco, e o laço principal troca. Pedida: 1 = conferir quando der, 2 = já.
static volatile int listaPronta = 0, listaPedida = 0;
static bool listaBuscar(bool abrindo); static bool listaUsaFeeds();

static void setStatus(const char* s) { SDL_LockMutex(mtx); snprintf(wStatus, sizeof wStatus, "%s", s); SDL_UnlockMutex(mtx); }

// 2.3.7: índice das tarefas por URL (tabela de espalhamento). Antes cada capa nova comparava a URL com
// todas as tarefas já criadas; com milhares de itens no catálogo isso consumia o processador ao abrir.
static int* jobHash = nullptr; static int capHash = 0;   // índice + 1 da tarefa (0 = vazio); capHash é potência de 2
static uint32_t urlHash(const char* s) { uint32_t h = 2166136261u; for (; *s; s++) { h ^= (uint8_t)*s; h *= 16777619u; } return h; }
static void jobHashPut(int idx) {
    uint32_t m = (uint32_t)capHash - 1, p = urlHash(jobs[idx].url) & m;
    while (jobHash[p]) p = (p + 1) & m;
    jobHash[p] = idx + 1;
}
static int jobFind(const char* url) {
    if (!jobHash) return -1;
    uint32_t m = (uint32_t)capHash - 1, p = urlHash(url) & m;
    for (; jobHash[p]; p = (p + 1) & m) if (strcmp(jobs[jobHash[p] - 1].url, url) == 0) return jobHash[p] - 1;
    return -1;
}
static void jobHashClear() { free(jobHash); jobHash = nullptr; capHash = 0; }
// Uma anotação só para as capas que falharam, e outra de qual arquivo é de qual jogo (lume_capas_rede.h). Protegidas por mtx.
static LumeCapaFalhas capaFalhas; static LumeCapaJogos capaJogos;
static bool capaEspera(const char* url) { SDL_LockMutex(mtx); bool e = lume_capa_espera(&capaFalhas, lume_capas_hash(url), (int64_t)time(nullptr)); SDL_UnlockMutex(mtx); return e; }
static int64_t redeRespondeu = 0;   // último momento em que algum site de capas respondeu
static void capaFalhou(const char* url, int codigo, int retryAfter) {
    int64_t agora = (int64_t)time(nullptr); SDL_LockMutex(mtx); if (codigo > 0) redeRespondeu = agora;
    lume_capa_falhou(&capaFalhas, lume_capas_hash(url), codigo, retryAfter, agora, agora - redeRespondeu < 60); SDL_UnlockMutex(mtx);
}
static void addJob(const char* url, const char* key, int game, uint64_t jogo) {
    if (!url || !*url || !key || !*key || capaEspera(url)) return;
    int found = jobFind(url);
    if (found >= 0) { if (game >= 0) jobs[found].game = game; return; } // mesmo arquivo: atualiza o jogo (biblioteca atualizada)
    if (nJobs == capJobs) { int c = capJobs ? capJobs * 2 : 256; Job* nj = (Job*)realloc(jobs, sizeof(Job) * (size_t)c); if (!nj) return; jobs = nj; capJobs = c; }   // sem memória: a capa fica para depois
    Job& j = jobs[nJobs++];
    snprintf(j.url, sizeof j.url, "%s", url);
    snprintf(j.path, sizeof j.path, COVER_DIR "/%s", key);
    snprintf(j.key, sizeof j.key, "%s", key);
    j.game = game; j.jogo = jogo; j.taken = false;
    if (nJobs * 2 > capHash) { // cresce e refaz o índice
        int c = capHash ? capHash : 512; while (c < nJobs * 4) c *= 2;
        int* nh = (int*)calloc((size_t)c, sizeof(int));
        if (nh) { free(jobHash); jobHash = nh; capHash = c; for (int i = 0; i < nJobs; i++) jobHashPut(i); return; }
        jobHashClear(); return;   // sem memória para o índice: segue sem ele (no pior caso, uma capa repetida)
    }
    if (jobHash) jobHashPut(nJobs - 1);
}
// Itens que saíram do catálogo (jogos de um console fechado) ou da tela (Loja, ao entrar no modo emulador):
// as tarefas deles continuam (o arquivo vai para o cache em disco), mas a capa não é decodificada.
static void forgetCoverJobs(int fromGame) {
    SDL_LockMutex(mtx);
    for (int i = 0; i < nJobs; i++) if (jobs[i].game >= fromGame) jobs[i].game = -1;
    int k = 0; for (int i = 0; i < nReady; i++) if (readyQ[i] < fromGame) readyQ[k++] = readyQ[i];
    nReady = k;
    SDL_UnlockMutex(mtx);
}

// ------------------------------------------------------------------ capas: decodificação em segundo plano (2.3.7)
// Antes a capa era lida do disco e descomprimida (PNG/JPG) na mesma linha que lê o controle: cada fileira
// nova da grade, cada troca de aba e cada volta do modo emulador travavam a navegação. Agora a thread
// "lume-capas" lê e descomprime; o laço principal só entrega as imagens prontas (poucas por volta).
// Na primeira vez que uma capa aparece, o pôster já reduzido (120x160, o mesmo que o card usa) é gravado em
// covers-mini; das outras vezes ele volta do disco direto, sem descomprimir o PNG de novo. As capas originais
// em covers/ continuam como estavam.
#define COVER_MINI_DIR "/data/lume-retro/covers-mini"
#define MINI_MAGIC 0x314D504Cu   // "LPM1"
#define DEC_CAP LUME_GAME_CAP    // mesmo limite do catálogo (GAME_CAP)
#define DEC_QCAP 192
#define DEC_RCAP 12
#define MINI_QCAP 24
// bk: chaves do capas.pak (0 = nenhuma); outra: arquivo já guardado do mesmo jogo; propria: capa escolhida pela pessoa
struct DecReq { int game; char key[24], outra[24]; bool propria; uint64_t bk[3]; };
struct DecRes { int game; char key[24]; uint8_t* rgba; bool stb; uint32_t* poster; int w, h; bool missing, estragada, propria, provisoria, deOutra; };   // provisoria: a do pacote, enquanto a escolhida não chega
struct MiniSave { char key[24]; uint32_t* px; int w, h; };
static SDL_mutex* decMtx = nullptr; static SDL_cond* decCond = nullptr;
static DecReq decQ[DEC_QCAP]; static int nDecQ = 0;          // pedidos (a mais recente sai primeiro)
static DecRes decRes[DEC_RCAP]; static int nDecRes = 0;      // prontas para o laço principal
static MiniSave miniQ[MINI_QCAP]; static int nMiniQ = 0;     // pôsteres a gravar em covers-mini
static int decGen = 0;                                       // muda ao esvaziar: o que estava em curso é descartado
static unsigned char decPending[DEC_CAP];                    // só o laço principal mexe
static uint32_t decMissAt[DEC_CAP];                          // capa sem arquivo: não pergunta de novo por 4 s
static int coverJobsAdded = 0;                               // capas que viraram tarefa de download

static void freeDecRes(DecRes& r) {
    if (r.rgba) { if (r.stb) lume_png_free(r.rgba); else free(r.rgba); }
    free(r.poster); r.rgba = nullptr; r.poster = nullptr;
}
static void miniPath(const char* key, char* out, int n) { snprintf(out, n, COVER_MINI_DIR "/%s.p1", key); }
static uint32_t* readMini(const char* key, int* w, int* h) {
    char p[256]; miniPath(key, p, sizeof p);
    FILE* f = fopen(p, "rb"); if (!f) return nullptr;
    uint32_t hd[3]; uint32_t* px = nullptr;
    if (fread(hd, 4, 3, f) == 3 && hd[0] == MINI_MAGIC && hd[1] == LUME_POSTER_W && hd[2] == LUME_POSTER_H) {
        size_t n = (size_t)hd[1] * hd[2]; px = (uint32_t*)malloc(n * 4);
        if (px && fread(px, 4, n, f) != n) { free(px); px = nullptr; }
        if (px) { *w = (int)hd[1]; *h = (int)hd[2]; }
    }
    fclose(f);
    if (!px) remove(p);   // incompleto ou de outro formato: refaz da capa original
    return px;
}
static void writeMini(const MiniSave& m) {
    char p[256]; miniPath(m.key, p, sizeof p);
    size_t n = (size_t)m.w * m.h, len = 12 + n * 4;
    uint8_t* buf = (uint8_t*)malloc(len); if (!buf) return;
    uint32_t hd[3] = {MINI_MAGIC, (uint32_t)m.w, (uint32_t)m.h};
    memcpy(buf, hd, 12); memcpy(buf + 12, m.px, n * 4);
    writeFileAtomic(p, buf, (int)len);
    free(buf);
}
// Reduz por média de área (uma capa original costuma ter 500x700 ou mais; o pôster tem 120x160).
static uint8_t* shrinkRGBA(const uint8_t* s, int w, int h, int dw, int dh) {
    uint8_t* d = (uint8_t*)malloc((size_t)dw * dh * 4); if (!d) return nullptr;
    for (int y = 0; y < dh; y++) {
        int y0 = (int)((long long)y * h / dh), y1 = (int)((long long)(y + 1) * h / dh); if (y1 <= y0) y1 = y0 + 1;
        for (int x = 0; x < dw; x++) {
            int x0 = (int)((long long)x * w / dw), x1 = (int)((long long)(x + 1) * w / dw); if (x1 <= x0) x1 = x0 + 1;
            uint32_t a0 = 0, a1 = 0, a2 = 0, a3 = 0, n = 0;
            for (int yy = y0; yy < y1; yy++) {
                const uint8_t* p = s + ((size_t)yy * w + x0) * 4;
                for (int xx = x0; xx < x1; xx++, p += 4) { a0 += p[0]; a1 += p[1]; a2 += p[2]; a3 += p[3]; n++; }
            }
            uint8_t* o = d + ((size_t)y * dw + x) * 4; o[0] = (uint8_t)(a0 / n); o[1] = (uint8_t)(a1 / n); o[2] = (uint8_t)(a2 / n); o[3] = (uint8_t)(a3 / n);
        }
    }
    return d;
}
// ---- 2.4.1: pacote de capas embutido (assets/misc/capas.pak, gerado pelo modo dono do Lume desktop).
// Formato LCP1 em lume_capas.h. As capas do pacote já vêm em 120x160, então entram como pôster, sem reduzir.
#define CAPAS_PAK    ASSETS "misc/capas.pak"
#ifdef LUME_LINUX
#define CAPAS_DONO   DATA_DIR "/capas-dono.pak"   // copiado do PC do dono
#define CAPAS_ANTIGO DATA_DIR "/capas.pak"        // baixado por versões anteriores: vale para o que o pacote do app não tiver
#endif
static LumeCapasPacote capasPacs[] = {
#ifdef LUME_LINUX
    {CAPAS_DONO, nullptr, 0},
#endif
    {CAPAS_PAK, nullptr, 0},
#ifdef LUME_LINUX
    {CAPAS_ANTIGO, nullptr, 0},
#endif
};
static const int CAPAS_N = (int)(sizeof capasPacs / sizeof *capasPacs);
static LumeCapasPacote capasGrandes = {ASSETS "misc/capas-grandes.pak", nullptr, 0};   // as mesmas capas, maiores: só para a estante (lume_app_tela.h)
static void loadCapasPacote(LumeCapasPacote& p) {
    FILE* f = fopen(p.arquivo, "rb"); if (!f) return;
    uint8_t head[16]; int n = fread(head, 1, 16, f) == 16 ? lume_capas_header(head) : -1;
    if (n > 0) {
        p.tab = (uint8_t*)malloc((size_t)n * 16);
        if (p.tab && fread(p.tab, 16, (size_t)n, f) == (size_t)n) p.n = (uint32_t)n; else { free(p.tab); p.tab = nullptr; }
    }
    fclose(f);
    printf("[lume] pacote de capas %s: %s\n", p.arquivo, p.tab ? "aberto" : "invalido");
}
static void loadCapasIndex() {
    capaFalhas.abre(DATA_DIR "/capas-falhas.bin"); capaJogos.abre(DATA_DIR "/capas-jogos.bin");
    for (int i = 0; i < CAPAS_N; i++) loadCapasPacote(capasPacs[i]);
    loadCapasPacote(capasGrandes);
}
// Chaves do item: até duas pelo título e pelo nome do arquivo; a terceira é o endereço da capa no catálogo. Roda no laço principal.
static int capasKeys(int g, uint64_t out[3]) {
    out[0] = out[1] = 0; out[2] = lume_capas_hash_url(lume_cover_url(g));
    char key[256]; int n = 0;
    if (lume_game_is_rom(g) || lume_game_is_romdl(g)) {
        const char* con = lume_sys_folder(lume_game_sys(g)); if (!con || !*con) return 0;
        if (lume_capas_make_key("rom", con, lume_game_title(g), key, sizeof key)) out[n++] = lume_capas_hash(key);
        const char* file = lume_game_is_romdl(g) ? lume_game_file(g) : lume_game_path(g);
        if (file && *file) {
            const char* base = file; for (const char* p = file; *p; p++) if (*p == '/' || *p == '\\') base = p + 1;
            char nm[200]; snprintf(nm, sizeof nm, "%s", base); char* dot = strrchr(nm, '.'); if (dot) *dot = 0;
            if (lume_capas_make_key("rom", con, nm, key, sizeof key)) { uint64_t h = lume_capas_hash(key); if (h != out[0]) out[n++] = h; }
        }
    } else {
        const char* tid = lume_game_title_id(g);
        const char* con = lume_game_capa_console(g);
        char id[12]; int k = 0; for (const char* p = tid; *p && k < 9; p++) if ((*p >= '0' && *p <= '9') || (*p >= 'A' && *p <= 'Z') || (*p >= 'a' && *p <= 'z')) id[k++] = *p;   // CUSA90001_00, SLUS-900.01
        id[k] = 0;
        if (!k) k = lume_serial_do_texto(lume_game_orig(g), id, sizeof id);   // 2.6.3: sem o campo, vale o código escrito no nome do arquivo
        if (k && lume_capas_make_key(*con && strncasecmp(id, "CUSA", 4) ? "serial" : "ps4", "", id, key, sizeof key)) out[n++] = lume_capas_hash(key);
        else if (!k && *con && lume_capas_make_key("rom", con, lume_game_title(g), key, sizeof key)) out[n++] = lume_capas_hash(key);
        // 2.6.3: jogo de PS4 sem código nenhum: rom/ps4/<nome do jogo>, a chave que o desktop grava no pacote (capas-chave.js keyFor)
        else if (!k && lume_game_is_ps4(g) && lume_capas_make_key("rom", "ps4", lume_game_title(g), key, sizeof key)) out[n++] = lume_capas_hash(key);
    }
    return n;
}
// Capa escolhida pela pessoa (na conta, ou pelo dono na Administração): vale ela, e não a do jogo no pacote.
static bool capaEscolhida(int g) { return lume_cover_own(g) || strstr(lume_cover_url(g), "/catalog/capa/"); }
// Já há capa para este item sem usar a internet? Ordem: escolhida, pacote, guardada no aparelho.
static bool capaTem(int g) {
    uint64_t k[3]; uint32_t o, s; capasKeys(g, k); char path[256]; const char* key = lume_cover_key(g); bool propria = capaEscolhida(g);
    if (propria) k[0] = k[1] = 0;
    if (lume_capas_escolhe(capasPacs, CAPAS_N, k, &o, &s) >= 0) return true;
    snprintf(path, sizeof path, COVER_DIR "/%s", key); if (key[0] && fileExists(path)) return true;
    if (propria) return false;
    char outra[24]; SDL_LockMutex(mtx); snprintf(outra, sizeof outra, "%s", lume_capa_do_jogo(&capaJogos, k)); SDL_UnlockMutex(mtx);
    snprintf(path, sizeof path, COVER_DIR "/%s", outra); return outra[0] && fileExists(path);
}
static bool capasRead(const DecReq& r, DecRes& res) {
    uint32_t off = 0, size = 0;
    int p = lume_capas_escolhe(capasPacs, CAPAS_N, r.bk, &off, &size); if (p < 0) return false;
    if (size < 16 || size > (4u << 20)) return false;
    FILE* f = fopen(capasPacs[p].arquivo, "rb"); if (!f) return false;
    uint8_t* blob = (uint8_t*)malloc(size); bool ok = blob && fseek(f, (long)off, SEEK_SET) == 0 && fread(blob, 1, size, f) == size;
    fclose(f);
    int w = 0, h = 0; uint8_t* px = ok ? lume_png_decode(blob, (int)size, &w, &h) : nullptr; free(blob);
    if (!px || w <= 0 || h <= 0) { if (px) lume_png_free(px); return false; }
    if (w == LUME_POSTER_W && h == LUME_POSTER_H) {   // direto como pôster (0xAARRGGBB)
        uint32_t* po = (uint32_t*)malloc((size_t)w * h * 4);
        if (po) {
            for (int i = 0; i < w * h; i++) po[i] = ((uint32_t)px[i * 4 + 3] << 24) | ((uint32_t)px[i * 4] << 16) | ((uint32_t)px[i * 4 + 1] << 8) | px[i * 4 + 2];
            lume_png_free(px); res.poster = po; res.w = w; res.h = h; return true;
        }
    }
    res.rgba = px; res.w = w; res.h = h; res.stb = true; return true;   // outro tamanho: segue o caminho das capas grandes
}
// Capa guardada em covers/ (ou o pôster já reduzido). 1 = leu, 0 = não existe, -1 = arquivo estragado (apagado).
static int leGuardada(const char* key, DecRes& res) {
    if (!key[0]) return 0;
    res.poster = readMini(key, &res.w, &res.h);
    if (res.poster) return 1;
    char path[256]; snprintf(path, sizeof path, COVER_DIR "/%s", key);
    int len = 0; char* data = readFile(path, &len);
    if (!data) return 0;
    int w = 0, h = 0; uint8_t* px = lume_png_decode((const uint8_t*)data, len, &w, &h);
    free(data);
    if (!px || w <= 0 || h <= 0) { // arquivo estragado: apaga para baixar de novo (como antes)
        printf("[lume] imagem invalida %s: %s\n", path, lume_png_error());
        if (px) lume_png_free(px);
        remove(path); return -1;
    }
    // o pôster precisa de no máximo o dobro de 120x160 para ficar nítido
    float s = 240.f / w; if (320.f / h > s) s = 320.f / h;
    res.stb = true;
    if (s < 1.f) {
        int dw = (int)(w * s + .5f), dh = (int)(h * s + .5f); if (dw < 1) dw = 1; if (dh < 1) dh = 1;
        uint8_t* small = shrinkRGBA(px, w, h, dw, dh);
        if (small) { lume_png_free(px); px = small; w = dw; h = dh; res.stb = false; }
    }
    res.rgba = px; res.w = w; res.h = h; return 1;
}
static void decodeOne(const DecReq& r, DecRes& res) {
    memset(&res, 0, sizeof res); res.game = r.game; memcpy(res.key, r.key, sizeof res.key); res.propria = r.propria;
    DecReq so = r; if (r.propria) so.bk[0] = so.bk[1] = 0;   // a escolhida vence a do jogo no pacote
    if (capasRead(so, res)) return;   // o pacote vence o download, e também a miniatura guardada antes de ele chegar
    int l = leGuardada(r.key, res); if (l > 0) return;
    res.estragada = l < 0;
    if (!r.propria && r.outra[0] && strcmp(r.outra, r.key) && leGuardada(r.outra, res) > 0) { res.deOutra = true; return; }
    if (r.propria && capasRead(r, res)) { res.provisoria = true; return; }
    res.missing = true;
}
static int decWorker(void*) {
    for (;;) {
        SDL_LockMutex(decMtx);
        bool canDec = nDecQ > 0 && nDecRes < DEC_RCAP;
        if (coverPaused || (!canDec && nMiniQ == 0)) { SDL_CondWaitTimeout(decCond, decMtx, 250); SDL_UnlockMutex(decMtx); continue; }
        if (canDec) {
            DecReq r = decQ[--nDecQ]; int gen = decGen;
            SDL_UnlockMutex(decMtx);
            DecRes res; decodeOne(r, res);
            SDL_LockMutex(decMtx);
            if (gen == decGen && !coverPaused && nDecRes < DEC_RCAP) decRes[nDecRes++] = res;
            else freeDecRes(res);   // esvaziada no meio (jogo abrindo, capas liberadas)
            SDL_UnlockMutex(decMtx);
            continue;
        }
        MiniSave m = miniQ[--nMiniQ];
        SDL_UnlockMutex(decMtx);
        writeMini(m); free(m.px);
    }
    return 0;
}
static int decSync = 0;   // reserva, se a thread não abrir: decodifica no laço principal, uma por volta (como antes)
static void startCoverDecoder() {
    decMtx = SDL_CreateMutex(); decCond = SDL_CreateCond();
    if (!decMtx || !decCond || !SDL_CreateThread(decWorker, "lume-capas", nullptr)) {
        printf("[lume] thread das capas: %s (decodificando no laço principal)\n", SDL_GetError());
        if (!decMtx) decMtx = SDL_CreateMutex();
        decSync = 1;
    }
}
// Esvazia pedidos e resultados (dropSaves: também os pôsteres a gravar, para liberar RAM antes de um jogo).
static void decFlush(bool dropSaves) {
    if (!decMtx) return;
    SDL_LockMutex(decMtx);
    decGen++; nDecQ = 0;
    for (int i = 0; i < nDecRes; i++) freeDecRes(decRes[i]);
    nDecRes = 0;
    if (dropSaves) { for (int i = 0; i < nMiniQ; i++) free(miniQ[i].px); nMiniQ = 0; }
    SDL_UnlockMutex(decMtx);
    memset(decPending, 0, sizeof decPending);
}
// Jogos de um console que saíram do catálogo: tira os pedidos deles (os índices serão reaproveitados).
static void decForgetFrom(int fromGame) {
    if (!decMtx) return;
    SDL_LockMutex(decMtx);
    int k = 0; for (int i = 0; i < nDecQ; i++) if (decQ[i].game < fromGame) decQ[k++] = decQ[i];
    nDecQ = k;
    SDL_UnlockMutex(decMtx);
    for (int i = fromGame < 0 ? 0 : fromGame; i < DEC_CAP; i++) { decPending[i] = 0; decMissAt[i] = 0; }
}
static void requestCover(int game, bool trocar = false) {   // trocar: a escolhida acabou de chegar e pode haver uma provisória na tela
    if (!decMtx || game < 0 || game >= DEC_CAP || game >= lume_game_count() || decPending[game] || (!trocar && lume_game_has_cover(game))) return;
    const char* key = lume_cover_key(game); if (!key || !key[0]) return;
    if (decMissAt[game] && SDL_GetTicks() - decMissAt[game] < 4000) return;
    uint64_t bk[3]; capasKeys(game, bk); bool propria = capaEscolhida(game);
    char outra[24]; SDL_LockMutex(mtx); snprintf(outra, sizeof outra, "%s", lume_capa_do_jogo(&capaJogos, bk)); SDL_UnlockMutex(mtx);
    SDL_LockMutex(decMtx);
    if (nDecQ == DEC_QCAP) { decPending[decQ[0].game] = 0; memmove(decQ, decQ + 1, sizeof(DecReq) * (DEC_QCAP - 1)); nDecQ--; }
    DecReq& r = decQ[nDecQ++]; r.game = game; snprintf(r.key, sizeof r.key, "%s", key); memcpy(r.bk, bk, sizeof bk); memcpy(r.outra, outra, sizeof outra); r.propria = propria;
    SDL_CondSignal(decCond);
    SDL_UnlockMutex(decMtx);
    decPending[game] = 1;
}
static void queueMini(const char* key, const uint32_t* px, int w, int h) {
    if (!decMtx) return;
    uint32_t* copy = (uint32_t*)malloc((size_t)w * h * 4); if (!copy) return;
    memcpy(copy, px, (size_t)w * h * 4);
    SDL_LockMutex(decMtx);
    if (nMiniQ < MINI_QCAP) { MiniSave& m = miniQ[nMiniQ++]; snprintf(m.key, sizeof m.key, "%s", key); m.px = copy; m.w = w; m.h = h; copy = nullptr; SDL_CondSignal(decCond); }
    SDL_UnlockMutex(decMtx);
    free(copy);   // fila cheia: grava na próxima vez que a capa aparecer
}
// Entrega até maxApply capas prontas (cada uma custa ~1–3 ms aqui; o resto fica para a próxima volta).
static void pumpCovers(int maxApply) {
    if (!decMtx) return;
    if (decSync) { // reserva (sem a thread): uma capa por volta
        SDL_LockMutex(decMtx); bool has = nDecQ > 0 && nDecRes < DEC_RCAP; DecReq r; if (has) r = decQ[--nDecQ]; SDL_UnlockMutex(decMtx);
        if (has) { DecRes res; decodeOne(r, res); SDL_LockMutex(decMtx); decRes[nDecRes++] = res; SDL_UnlockMutex(decMtx); }
    }
    DecRes got[DEC_RCAP]; int n = 0;
    SDL_LockMutex(decMtx);
    while (n < maxApply && n < nDecRes) { got[n] = decRes[n]; n++; }
    if (n) { memmove(decRes, decRes + n, sizeof(DecRes) * (nDecRes - n)); nDecRes -= n; SDL_CondSignal(decCond); }
    SDL_UnlockMutex(decMtx);
    for (int i = 0; i < n; i++) {
        DecRes& r = got[i]; int g = r.game;
        if (g >= 0 && g < DEC_CAP) decPending[g] = 0;
        if (g < 0 || g >= lume_game_count() || strcmp(lume_cover_key(g), r.key) != 0) { freeDecRes(r); continue; } // o item mudou
        if (r.missing || r.provisoria) {
            if (g < DEC_CAP) decMissAt[g] = SDL_GetTicks() | 1;
            const char* url = lume_cover_url(g);
            bool estragada = r.estragada;   // baixou inteira e não abre: antes baixava de novo toda vez que aparecia
            if (estragada && url && url[0] && !capaEspera(url)) { capaFalhou(url, LUME_CAPA_INVALIDA, 0); estragada = false; }
            bool espera = url && url[0] && capaEspera(url);
#ifdef LUME_LINUX
            // Loja: sem capa na lista, ou a da lista não abriu, procura pelo nome
            char achada[700];
            if ((!url || !url[0] || espera) && lume_game_is_romdl(g)) { lume_retro_capa(lume_game_sys(g), lume_game_file(g), lume_game_title(g), achada, sizeof achada); url = achada; if (estragada && url[0]) capaFalhou(url, LUME_CAPA_INVALIDA, 0); espera = url[0] && capaEspera(url); }
#endif
            if (url && url[0] && !espera) { uint64_t k[3]; capasKeys(g, k); SDL_LockMutex(mtx); int before = nJobs; addJob(url, r.key, g, r.propria ? 0 : k[0]); if (nJobs > before) coverJobsAdded++; SDL_UnlockMutex(mtx); }
            if (r.missing) continue;
        }
        if ((lume_game_has_cover(g) && (!r.propria || r.provisoria)) || !lume_cover_wanted(g)) { freeDecRes(r); continue; } // saiu da tela enquanto lia
        if (r.poster) lume_set_cover_poster(g, r.poster, r.w, r.h);
        else {
            lume_set_cover(g, r.rgba, r.w, r.h);
            const uint32_t* px = nullptr; int w = 0, h = 0;
            if (!r.provisoria && !r.deOutra && lume_cover_poster(g, &px, &w, &h)) queueMini(r.key, px, w, h);
        }
        freeDecRes(r);
    }
}

// Só agenda a janela que o usuário consegue ver agora (mais duas fileiras); a de cima primeiro.
// A fila de downloads de capas permanece deduplicada por URL.
static int queueVisibleCoverJobs() {
    int ids[96]; int n = lume_cover_prefetch_indices(ids, 96);
    for (int k = n - 1; k >= 0; k--) requestCover(ids[k]);   // o último pedido é o primeiro a sair
    return 0;
}
// Abertura do app: a primeira janela decide se a tela "Preparando sua biblioteca" aparece (capas faltando
// na primeira vez), então aqui o arquivo é conferido na hora; as que existem vão para a thread das capas.
static void queueInitialCoverJobs() {
    int ids[96]; int n = lume_cover_prefetch_indices(ids, 96);
    for (int k = n - 1; k >= 0; k--) {
        int i = ids[k]; const char* url = lume_cover_url(i); const char* key = lume_cover_key(i);
        if (!url || !*url || !key || !*key) continue;
        if (capaTem(i)) requestCover(i);
        else { uint64_t k[3]; capasKeys(i, k); SDL_LockMutex(mtx); addJob(url, key, i, capaEscolhida(i) ? 0 : k[0]); SDL_UnlockMutex(mtx); }
    }
}

// Confere o catálogo inteiro sem decodificar as imagens na RAM. O download
// fica na thread de sincronização e só a janela visível é decodificada; assim
// o Fast recebe a mesma verificação inicial do Archive sem estourar memória.
static void queueAllMissingCoverJobs() {
    int count = lume_game_count();
    for (int i = 0; i < count; i++) {
        const char* url = lume_cover_url(i); const char* key = lume_cover_key(i);
        if (!url || !*url || !key || !*key) continue;
        if (capaTem(i)) continue;   // no pacote ou já guardada: não baixa
        uint64_t k[3]; capasKeys(i, k); SDL_LockMutex(mtx); addJob(url, key, -1, capaEscolhida(i) ? 0 : k[0]); SDL_UnlockMutex(mtx);
    }
}

// Capas dos itens da fila que estão na tela (aba Downloads ou o painel da fila nas grades).
// 2.3.7: só os que aparecem; antes eram todos os itens da fila, decodificados a cada 180 ms.
static int queueDownloadCoverJobs() {
    int ids[16]; int n = lume_queue_cover_indices(ids, 16);
    for (int k = n - 1; k >= 0; k--) requestCover(ids[k]);
    return 0;
}

static bool looksLikeImage(const uint8_t* d, int n) {
    if (n < 8) return false;
    if (d[0] == 0x89 && d[1] == 'P' && d[2] == 'N' && d[3] == 'G') return true;
    if (d[0] == 0xFF && d[1] == 0xD8) return true;
    return false;
}

// Capa do servidor do Lume: pelo mesmo caminho da conta. A da conta (/conta/capa/) só sai com a sessão, e a sessão só vai para ele.
static uint8_t* capaBaixar(const char* url, int* len, int* codigo, int* retryAfter) {
    const char *c = strstr(url, "/conta/capa/"), *caminho = c ? c : strstr(url, "/catalog/capa/");
    if (!caminho) return httpGet(url, len, 12 * 1024 * 1024, codigo, retryAfter);
    MemBuf m; memset(&m, 0, sizeof m); m.max = 12 * 1024 * 1024; *len = 0; *retryAfter = 0; bool daConta = c != nullptr;
    int s = lume_cloud_baixar(caminho, daConta, nullptr, memData, &m, nullptr, 0);
    *codigo = s < 0 || (daConta && (s == 401 || s == 403)) ? 0 : s;   // sessão recusada não é defeito da capa
    if (s != 200 || m.tooBig || !m.n) { free(m.b); return nullptr; }
    *len = m.n; return (uint8_t*)m.b;
}
static int workerMain(void*) {
    setStatus("Conectando à internet\xE2\x80\xA6");
    if (!httpInit()) { wNetFail = 1; setStatus("Sem conexão com a internet"); wFinished = 1; return 0; }

    // 1) listas atualizadas do catálogo padrão
    // (thread reiniciada só para as capas da tela: as listas já foram atualizadas nesta abertura)
    if (!coversOnly) setStatus("Atualizando o catálogo padrão\xE2\x80\xA6");
    int feedsOk = coversOnly ? 1 : 0;
    // A lista da conta (ou a geral) primeiro: se é diferente da que está na tela, entra nesta mesma abertura (listaTrocar).
    bool antigas = false;
    if (!coversOnly) { if (listaBuscar(true)) feedsOk = 1; antigas = listaUsaFeeds(); }
    for (int f = 0; f < NFEEDS && antigas; f++) {
        while (coverPaused) SDL_Delay(100);   // jogo aberto: a rede e o processador ficam para o emulador
        if (!FEEDS[f].url || !FEEDS[f].url[0]) continue; // fonte embutida no pacote
        int len = 0; uint8_t* json = httpGet(FEEDS[f].url, &len, 8 * 1024 * 1024);
        if (!json || json[0] != '{') { free(json); continue; }
        feedsOk++;
        char path[256]; snprintf(path, sizeof path, DATA_DIR "/%s", FEEDS[f].name);
        int oldLen = 0; char* old = readFile(path, &oldLen);
        if ((!old || oldLen != len || memcmp(old, json, len) != 0) && writeFileAtomic(path, json, len)) listaPronta = 1;
        free(old);
        free(json);
    }
    if (!feedsOk) printf("[lume] nenhum feed atualizado; usando a copia salva\n");
    // 1b) listas de ROMs (links de listas-roms.txt): cópia nova para a próxima abertura
    {
        static char urls[64][600]; int nu = coversOnly ? 0 : romListUrls(urls, 64);
        for (int i = 0; i < nu; i++) {
            char st[120]; snprintf(st, sizeof st, "Atualizando as listas de ROMs (%d de %d)\xE2\x80\xA6", i + 1, nu); setStatus(st);
            char why[200]; int len = 0; char* json = fetchText(urls[i], &len, why, sizeof why);
            if (!json || json[0] != '{') { printf("[lume] lista de ROMs %s: %s\n", urls[i], json ? "nao e JSON" : why); free(json); continue; }
            char cache[700]; romListCache(urls[i], cache, sizeof cache);
            int oldLen = 0; char* old = readFile(cache, &oldLen);
            if ((!old || oldLen != len || memcmp(old, json, len) != 0) && writeFileAtomic(cache, json, len)) listaPronta = 1;
            free(old);
            free(json);
        }
    }

    // 2) capas que faltam
    setStatus("Baixando capas\xE2\x80\xA6");
    for (;;) {
        while (coverPaused) SDL_Delay(100);
        // primeiro as capas que estão na tela (game >= 0)
        SDL_LockMutex(mtx); int i = -1;
        for (int k = 0; k < nJobs && i < 0; k++) if (!jobs[k].taken && jobs[k].game >= 0) i = k;
        for (int k = 0; k < nJobs && i < 0; k++) if (!jobs[k].taken) i = k;
        Job j; if (i >= 0) { jobs[i].taken = true; j = jobs[i]; }
        SDL_UnlockMutex(mtx);
        if (i < 0) break;
        if (fileExists(j.path)) { SDL_LockMutex(mtx); wDone++; SDL_UnlockMutex(mtx); continue; } // já baixada (nova tentativa)
        int len = 0, codigo = 0, retryAfter = 0; uint8_t* img = capaBaixar(j.url, &len, &codigo, &retryAfter);
        // libretro-thumbnails: algumas capas são atalhos (symlink) e o GitHub devolve só o nome do
        // arquivo de verdade ("Outro Nome (USA).png" ou "../Named_Boxarts/x.png"): segue o atalho
        if (img && !looksLikeImage(img, len) && len > 4 && len < 400 && strstr(j.url, "libretro-thumbnails")) {
            char target[400]; memcpy(target, img, len); target[len] = 0;
            while (len && (target[len - 1] == '\n' || target[len - 1] == '\r')) target[--len] = 0;
            char url2[1100]; snprintf(url2, sizeof url2, "%s", j.url);
            char* slash = strrchr(url2, '/'); if (slash) slash[1] = 0;
            const char* t = target;
            while (strncmp(t, "../", 3) == 0) { t += 3; if (slash) { *slash = 0; slash = strrchr(url2, '/'); if (slash) slash[1] = 0; } }
            size_t k = strlen(url2);
            for (; *t && k < sizeof url2 - 4; t++) { unsigned char c = (unsigned char)*t;
                if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || strchr("-_.~/", c)) url2[k++] = (char)c;
                else { static const char* hx = "0123456789ABCDEF"; url2[k++] = '%'; url2[k++] = hx[c >> 4]; url2[k++] = hx[c & 15]; } }
            url2[k] = 0;
            free(img); img = httpGet(url2, &len, 12 * 1024 * 1024, &codigo, &retryAfter);
        }
        bool imagem = img && looksLikeImage(img, len), ok = imagem && writeFileAtomic(j.path, img, len);
        if (!imagem) capaFalhou(j.url, img ? LUME_CAPA_INVALIDA : codigo == 200 ? 0 : codigo, retryAfter);
        free(img);
        SDL_LockMutex(mtx);
        if (ok) {
            redeRespondeu = (int64_t)time(nullptr); lume_capa_chegou(&capaFalhas, lume_capas_hash(j.url));
            if (j.jogo) { LumeCapaJogo a; memset(&a, 0, sizeof a); a.id = j.jogo; snprintf(a.arquivo, sizeof a.arquivo, "%s", j.key); capaJogos.anota(a, true); }
        }
        // jobs[i].game (não a cópia): o item pode ter saído do catálogo enquanto baixava (forgetCoverJobs)
        if (ok) { wDone++; if (i < nJobs && !strcmp(jobs[i].url, j.url) && jobs[i].game >= 0 && nReady < 8192) readyQ[nReady++] = jobs[i].game; }
        else { wDone++; wFailed++; }
        if (!ok && feedsOk == 0 && wFailed >= 3 && wFailed == wDone) wNetFail = 1;
        SDL_UnlockMutex(mtx);
    }
    setStatus(wFailed ? "Algumas capas não baixaram; tento de novo na próxima abertura" : "Pronto");
    printf("[lume] sincronizacao: %d de %d capas, %d falhas\n", wDone - wFailed, wTotal, wFailed);
    // As capas continuam no cache em disco. A lista de tarefas temporária não
    // precisa permanecer alocada depois da sincronização terminar.
    SDL_LockMutex(mtx);
    free(jobs); jobs = nullptr; nJobs = 0; capJobs = 0; jobHashClear();
    SDL_UnlockMutex(mtx);
    wFinished = 1;
    return 0;
}

static void startCoverThreadOnly() {
    wDone = wFailed = wFinished = wNetFail = 0;
    SDL_LockMutex(mtx); wTotal = nJobs; SDL_UnlockMutex(mtx);
    coversOnly = 1;
    worker = SDL_CreateThread(workerMain, "lume-covers", nullptr);
}

static void startWorker() {
    wDone = wFailed = wFinished = wNetFail = 0; nReady = 0;
    coversOnly = 0;
    wTotal = nJobs;
    worker = SDL_CreateThread(workerMain, "lume-sync", nullptr);
    if (!worker) { printf("[lume] SDL_CreateThread: %s\n", SDL_GetError()); wNetFail = 1; wFinished = 1; }
}

// ------------------------------------------------------------------ controle (scePad, com SDL como reserva)
static const int DIRS[4] = {LB_UP, LB_DOWN, LB_LEFT, LB_RIGHT};
static int padHandle = -1, curDir = -1;
static uint32_t prevButtons = 0;
static SDL_Joystick* sdlPad = nullptr; static bool sdlHasHat = false;

static uint32_t ultimoToque = 0;   // último botão apertado ou solto
static void setDirection(int dir) {
    if (dir == curDir) return;
    ultimoToque = SDL_GetTicks();
    if (curDir >= 0) lume_button(DIRS[curDir], 0);
    if (dir >= 0) lume_button(DIRS[dir], 1);
    curDir = dir;
}

static bool padInit() {
    int r = scePadInit();
    if (r != 0) { printf("[lume] scePadInit: 0x%08X\n", r); return false; }
    OrbisUserServiceInitializeParams p; memset(&p, 0, sizeof p); p.priority = ORBIS_KERNEL_PRIO_FIFO_LOWEST;
    sceUserServiceInitialize(&p);
    int32_t user = -1; sceUserServiceGetInitialUser(&user);
    userId = user;
    padHandle = scePadOpen(user, 0, 0, NULL);
    printf("[lume] scePadOpen(user %d) = %d\n", (int)user, padHandle);
    return padHandle >= 0;
}

#ifdef LUME_LINUX
// Spotify completo (linux/app/compat/lume_spotify.h): OPTIONS + SHARE abre e esconde o painel à direita também no menu.
// Aberto, o controle vira ponteiro e teclado do Spotify e nada vai para a interface do Lume.
static LumeSpotCtl spotMenu; static bool spotMenuIni = false, spotMenuSujo = false; static uint32_t spotMenuVer = 0;
static void spotMenuDesenha();   // mais abaixo (usa a tela, que vem depois)
static bool spotMenuPasso(uint32_t b, const OrbisPadData& d) {
    if (!spotMenuIni) { lume_spot_ctl_init(&spotMenu); spotMenuIni = true; }
    LumeSpotSaida s;
    int a = lume_spot_botoes(&spotMenu, 0, b, (int)d.leftStick.x - 128, (int)d.leftStick.y - 128, (int)d.rightStick.x - 128, (int)d.rightStick.y - 128, SDL_GetTicks(), &s);
    if (a == SPOT_ABRIU) {   // nada fica apertado na interface por baixo
        setDirection(-1); for (int k = 0; k < LB_COUNT; k++) lume_button(k, 0);
        lume_spotify_painel(1); spotMenuSujo = true; printf("[spotify] painel aberto no menu\n");
    } else if (a == SPOT_FECHOU) { lume_spotify_painel(0); lume_invalidate(); printf("[spotify] painel escondido no menu; a música continua\n"); }
    else if (a != SPOT_NADA || s.mexeu || s.rolar) { lume_spotify_saida(&s, &spotMenu); spotMenuSujo = true; if (a == SPOT_AMPLIAR) lume_invalidate(); }   // voltou ao painel: o menu redesenha o que estava coberto
    return lume_spot_consome(&spotMenu, 0);
}
#endif
static void padPoll() {
    OrbisPadData d;
    if (scePadReadState(padHandle, &d) != 0) return;
    uint32_t b = d.buttons;
#ifdef LUME_LINUX
    if (spotMenuPasso(b, d)) { prevButtons = b; return; }
#endif
    static const struct { uint32_t mask; int lb; } MAP[] = {
        {ORBIS_PAD_BUTTON_CROSS, LB_CROSS}, {ORBIS_PAD_BUTTON_CIRCLE, LB_CIRCLE}, {ORBIS_PAD_BUTTON_SQUARE, LB_SQUARE},
        {ORBIS_PAD_BUTTON_TRIANGLE, LB_TRIANGLE}, {ORBIS_PAD_BUTTON_L1, LB_L1}, {ORBIS_PAD_BUTTON_R1, LB_R1}, {ORBIS_PAD_BUTTON_OPTIONS, LB_OPTIONS},
        {ORBIS_PAD_BUTTON_L2, LB_L2}, {ORBIS_PAD_BUTTON_R2, LB_R2}};
    for (unsigned i = 0; i < sizeof(MAP) / sizeof(MAP[0]); i++)
        if ((b ^ prevButtons) & MAP[i].mask) ultimoToque = SDL_GetTicks(), lume_button(MAP[i].lb, (b & MAP[i].mask) ? 1 : 0);
    prevButtons = b;
    // Uma direção por vez: o direcional manda; o analógico só vale com o direcional solto.
    int dir = -1;
    if (b & ORBIS_PAD_BUTTON_UP) dir = 0; else if (b & ORBIS_PAD_BUTTON_DOWN) dir = 1;
    else if (b & ORBIS_PAD_BUTTON_LEFT) dir = 2; else if (b & ORBIS_PAD_BUTTON_RIGHT) dir = 3;
    else {
        int sx = (int)d.leftStick.x - 128, sy = (int)d.leftStick.y - 128;
        int ax = sx < 0 ? -sx : sx, ay = sy < 0 ? -sy : sy, thr = curDir >= 0 ? 48 : 88;
        if (ax > thr || ay > thr) dir = ay >= ax ? (sy < 0 ? 0 : 1) : (sx < 0 ? 2 : 3);
    }
    setDirection(dir);
}

static int sdlMapButton(int b) {
    switch (b) {
        case 0: return LB_CROSS; case 1: return LB_CIRCLE; case 2: return LB_SQUARE; case 3: return LB_TRIANGLE;
        case 4: return LB_L1;    case 5: return LB_R1;     case 6: return LB_L2; case 7: return LB_R2; case 9: return LB_OPTIONS;
    }
    return -1;
}

static void sdlPadEvent(const SDL_Event& e) {
    if (e.type == SDL_JOYBUTTONDOWN || e.type == SDL_JOYBUTTONUP) {
        int b = sdlMapButton(e.jbutton.button);
        if (b >= 0) ultimoToque = SDL_GetTicks(), lume_button(b, e.type == SDL_JOYBUTTONDOWN);
        else if (!sdlHasHat && e.jbutton.button >= 11 && e.jbutton.button <= 14) {
            // sem hat: usa os botões 11..14 como direcional, um por vez
            int dir = e.jbutton.button - 11;
            if (e.type == SDL_JOYBUTTONDOWN) setDirection(dir); else if (curDir == dir) setDirection(-1);
        }
    } else if (e.type == SDL_JOYHATMOTION) {
        Uint8 v = e.jhat.value; int dir = -1;
        if (v & SDL_HAT_UP) dir = 0; else if (v & SDL_HAT_DOWN) dir = 1; else if (v & SDL_HAT_LEFT) dir = 2; else if (v & SDL_HAT_RIGHT) dir = 3;
        setDirection(dir);
    }
}

// ------------------------------------------------------------------ tela
static SDL_Window* window = nullptr;
static SDL_Surface* frame = nullptr;
// Mostra o framebuffer como está (usado pelos emuladores, que desenham direto nele).
static void presentRaw();
static void marco(const char* etapa);   // abertura.txt (perto do main)
#include "lume_apagar.h"      // 2.6.4: o que "Apagar do disco" pode apagar
#include "lume_app_tela.h"   // quadro, medição, capas grandes, abertura, sons, favoritos e relógio
#ifdef LUME_LINUX
static void spotMenuDesenha() {   // (present) depois do menu e antes de ir para a tela: a foto do lume-botao também mostra o painel
    uint32_t v = 0; const uint32_t* img = lume_spotify_imagem(spotMenu.grande, &v); spotMenuVer = v;
    LumeSpotEstado e; lume_spotify_estado(&e);
    lume_draw_spotify(img, e.aviso, (int)spotMenu.px, (int)spotMenu.py, spotMenu.grande, spotMenu.teclado, spotMenu.kbPag, spotMenu.kbLin, spotMenu.kbCol);
    lume_telas_mudou(&telasSis, 0, 0, lume_screen_width(), FRAME_HEIGHT);   // o painel e o que ele cobriu
}
#endif
static void entrega() {
#ifdef LUME_LINUX
    SDL_Surface* ws = SDL_GetWindowSurface(window); SDL_UpdateWindowSurface(window);
    if (ws && ws->format->BytesPerPixel == 4 && ws->format->Rmask == 0x00FF0000) lume_remoto_quadro(ws->pixels, ws->w, ws->h, ws->pitch, ws->w, ws->h, 0, 0, ws->w, ws->h, 1);
    else lume_remoto_quadro(frame->pixels, frame->w, frame->h, frame->pitch, frame->w, frame->h, 0, 0, frame->w, frame->h, 1);
#else
    SDL_UpdateWindowSurface(window);
#endif
}
static void presentRaw() {
    SDL_Surface* ws = SDL_GetWindowSurface(window); telasSis.n = 0;      // a tela inteira: o próximo quadro da interface também copia tudo
#ifdef LUME_LINUX
    // tela de qualquer tamanho (linux/app); o menu pode esticar (Formato do menu), o jogo nunca
    if (ws) { if (coverPaused) lume_linux_blit(frame, ws); else lume_linux_blit_menu(frame, ws); }
#else
    if (ws) SDL_BlitSurface(frame, nullptr, ws, nullptr);
#endif
    entrega();
}
#ifdef LUME_LINUX
// Configurações do Bartop: som (P2/HDMI), resolução e formato do menu. O que está em uso na tela e no som
// (lido do settings.txt na abertura); -1 = nunca escolhido (= padrão 0).
static int linuxAplicado[3] = {-1, -1, -1};
static int spotifyAplicado = -1;   // Spotify (Ajustes > Modo TV): o que está valendo agora
// Chamado depois de gravar o settings.txt. Som: roda o lume-audio (se a saída não existe, volta a escolha).
// Qualquer mudança reabre o Lume (o S95lume abre de novo em 3 s) para o som e a tela valerem.
static void lume_linux_aplicar() {
    lume_remoto_ligar(lume_setting("remoto"));
    int som = lume_setting("som"), res = lume_setting("tela_res"), fmt = lume_setting("tela_formato");
    int somAntes = linuxAplicado[0] < 0 ? 0 : linuxAplicado[0], resAntes = linuxAplicado[1] < 0 ? 0 : linuxAplicado[1], fmtAntes = linuxAplicado[2] < 0 ? 0 : linuxAplicado[2];
    bool reabrir = res != resAntes || fmt != fmtAntes;
    // Spotify: sobe ou fecha o Chrome sem janela (lume_spotify.cpp). O som passa a misturar (ou não) com o do jogo
    // (o lume-audio lê spotify= do settings.txt, já gravado), então o Lume reabre; o Chrome continua tocando na reabertura.
    int spot = lume_setting("spotify");
    if (spot != (spotifyAplicado < 0 ? 0 : spotifyAplicado)) {
        lume_spotify_ligar(spot);
        if (system("/usr/bin/lume-audio aplicar >> /data/lume.log 2>&1") != 0) printf("[spotify] lume-audio aplicar falhou\n");
        spotifyAplicado = spot; reabrir = true;
    }
    if (som != somAntes) {
        char cmd[80]; snprintf(cmd, sizeof cmd, "/usr/bin/lume-audio %s >> /data/lume.log 2>&1", som ? "hdmi" : "p2");
        if (system(cmd) != 0) {
            lume_setting_set("som", somAntes);   // grava de novo a escolha antiga no próximo quadro
            lume_toast(som ? "Não achei som HDMI neste Bartop (a placa de vídeo precisa estar ligada na TV)" : "Não achei a saída P2 da placa-mãe");
        } else reabrir = true;
    }
    if (!reabrir) return;
    lume_draw_loading("Aplicando a configuração", "O Lume reabre em instantes");
    presentRaw(); SDL_Delay(400);
    lume_linux_sair();
}
#endif

// Configurações > Conta Lume e nuvem de saves (row: 0 conta, 1 sincronizar, 2 copiar para o pendrive).
#define ACCT_SKIP "/data/lume-retro/conta-nao-perguntar.txt"   // existe = não mostrar o convite ao abrir
static bool pairing = false;
// 2.4.0: perfil da conta. Ordem igual à de lume_core.cpp (AV_NAME) e do Lume desktop (app/avatars.js).
static const char* const LUME_AVATAR_IDS[LUME_AVATAR_MAX] = {"controle", "arcade", "estrela", "robo", "gato", "raposa", "fantasma", "alien",
    "foguete", "planeta", "lua", "raio", "coroa", "polvo", "panda", "cacto"};
static char profPending[40] = "";      // avatar escolhido no PS4, ainda não enviado ("lume-gato")
static uint32_t profNextAt = 0;         // próxima leitura do perfil (logo ao abrir, depois a cada 10 min)
static void cloudAction(int row) {
    static uint32_t unlinkAsk = 0;
    if (row == 4) {
        FILE* f = fopen(ACCT_SKIP, "wb"); if (f) { fputs("1\n", f); fclose(f); }
        lume_toast("Tudo bem. Para entrar depois: Ajustes, Conta Lume");
        return;
    }
    if (row == 0) {
        if (!lume_cloud_linked()) { if (lume_cloud_pair_start()) { pairing = true; lume_pair_show("", "", nullptr, 0, "Pedindo um código\xE2\x80\xA6"); } return; }
        if (SDL_GetTicks() - unlinkAsk < 4000) { lume_cloud_unlink(); unlinkAsk = 0; lume_account_prompt(1); lume_toast("Conta Lume desconectada. Entre novamente para baixar."); }
        else { unlinkAsk = SDL_GetTicks(); lume_toast("Aperte Cruz de novo para desconectar a Conta Lume"); }   // 2.4.0: sem e-mail na tela
    } else if (row == 1) {
        if (!lume_cloud_linked()) lume_account_prompt(1);   // convite: entrar ou criar conta
        else if (lume_cloud_sync_start(0)) lume_toast("Sincronizando os saves\xE2\x80\xA6");
        else lume_toast("A sincronização já está em andamento");
    } else if (row == 2) {
        lume_toast("Copiando os saves para o pendrive\xE2\x80\xA6"); present();
        char m[300]; lume_cloud_export_usb(m, sizeof m); lume_toast(m);
    }
}

// Roda um jogo da biblioteca. Ao voltar, solta todos os botões na interface para nenhum aperto
// feito durante o jogo "vazar" para o menu.
static void playGame(int game) {
    printf("[lume] jogar: %s\n", lume_game_title(game));
    coverPaused = 1;
    { const uint32_t* p = nullptr; int w = 0, h = 0; bool tem = lume_cover_poster(game, &p, &w, &h); lume_retro_set_cover(tem ? p : nullptr, w, h); }   // capa no menu do jogo
    arteEsvazia();
    decFlush(true);   // nenhuma capa decodificada esperando na RAM durante o jogo
    lume_prepare_for_game();
    SDL_Delay(150);
    // a nuvem pode estar trazendo o save deste jogo: espera terminar (no máximo 15 s)
    for (uint32_t t0 = SDL_GetTicks(); lume_cloud_busy() && SDL_GetTicks() - t0 < 15000;) {
        lume_draw_loading(lume_game_title(game), "Sincronizando os saves com a nuvem\xE2\x80\xA6"); presentRaw(); SDL_Delay(50);
    }
    const char* err = lume_retro_play(game);
    coverPaused = 0; listaPedida = 1;   // voltou ao menu: confere a lista
    // a interface continua na grade do console; as capas da janela visível voltam do cache em disco pelo
    // queueVisibleCoverJobs do laço principal (só as deste console: os outros não estão carregados)
    lume_cloud_sync_start(1); // leva o save novo para a nuvem
    for (int b = 0; b < LB_COUNT; b++) lume_button(b, 0);
    curDir = -1;
    prevButtons = lume_retro_last_buttons();
    if (err) lume_toast(err);
    lume_invalidate();
}


// ------------------------------------------------------------------ biblioteca sob demanda
// Na abertura conta os jogos de cada console. Os jogos (itens, base assets/retrodb/<pasta>.tsv e capas da janela visível) entram
// quando a interface pede: todos (LUME_SYS_MAX, aba Jogos) ou só os de um console. Ficam sempre no fim do catálogo, então os
// índices da Loja e da fila de downloads não mudam.
static int emuSys = -1;   // console com os jogos no catálogo agora (-1 = nenhum, LUME_SYS_MAX = todos)
static int libFirstRom() { int k = lume_game_count(); while (k > 0 && lume_game_is_rom(k - 1)) k--; return k; }
static int libCounts[LUME_SYS_MAX];
static int recountLibrary() {
    int total = lume_retro_count_library(libCounts); int* counts = libCounts;
    for (int s = 0; s < LUME_SYS_MAX; s++) lume_set_system_count(s, counts[s]);
    return total;
}
static void unloadConsoleRoms() {
    int first = libFirstRom();
    if (first < lume_game_count()) { forgetCoverJobs(first); decForgetFrom(first); lume_remove_roms(); }
    emuSys = -1;
}
static int loadConsoleRoms(int sys, bool showLoading) {
    unloadConsoleRoms(); bool todos = sys == LUME_SYS_MAX;
    if (showLoading) { lume_draw_loading(todos ? "Seus jogos" : lume_sys_name(sys), todos ? "Lendo os jogos de todos os consoles\xE2\x80\xA6" : "Lendo os jogos deste console\xE2\x80\xA6"); presentRaw(); }
    uint32_t t0 = SDL_GetTicks(); int n = 0;
    for (int s = todos ? 0 : sys; s < (todos ? LUME_SYS_MAX : sys + 1); s++) { if (todos && libCounts[s] <= 0) continue; int q = lume_retro_scan_system(s); libCounts[s] = q; lume_set_system_count(s, q); n += q; }
    emuSys = sys;
    lume_console_loaded(sys);   // a lista aparece; as capas entram pela janela visível (queueVisibleCoverJobs)
    printf("[lume] biblioteca: %s, %u ms\n", todos ? "todos os consoles" : lume_sys_name(sys), (unsigned)(SDL_GetTicks() - t0));
    return n;
}

#include "lume_lista_app.h"

// ------------------------------------------------------------------ teclado do PS4 (link de lista) e abrir apps
// O teclado do sistema (sceImeDialog) trabalha com texto UTF-16 (2 bytes por caractere): aqui o wchar_t
// do compilador tem 4 bytes, então os buffers são uint16_t.
static int utf8ToUtf16(const char* s, uint16_t* out, int max) {
    int n = 0; const unsigned char* p = (const unsigned char*)s;
    while (p && *p && n < max - 1) {
        uint32_t c = *p++;
        if (c >= 0xC0 && c < 0xE0 && *p) c = ((c & 0x1F) << 6) | (*p++ & 0x3F);
        else if (c >= 0xE0 && c < 0xF0 && p[0] && p[1]) { c = ((c & 0x0F) << 12) | ((p[0] & 0x3F) << 6) | (p[1] & 0x3F); p += 2; }
        else if (c >= 0xF0) { c = '?'; while (*p && (*p & 0xC0) == 0x80) p++; }
        out[n++] = (uint16_t)c;
    }
    out[n] = 0; return n;
}
static void utf16ToUtf8(const uint16_t* s, char* out, int max) {
    int n = 0;
    for (; *s && n < max - 4; s++) {
        uint32_t c = *s;
        if (c < 0x80) out[n++] = (char)c;
        else if (c < 0x800) { out[n++] = (char)(0xC0 | (c >> 6)); out[n++] = (char)(0x80 | (c & 0x3F)); }
        else { out[n++] = (char)(0xE0 | (c >> 12)); out[n++] = (char)(0x80 | ((c >> 6) & 0x3F)); out[n++] = (char)(0x80 | (c & 0x3F)); }
    }
    out[n] = 0;
}
static void releaseUiButtons() { // depois de um diálogo do sistema: nenhum aperto "vaza" para a interface
    for (int b = 0; b < LB_COUNT; b++) lume_button(b, 0);
    curDir = -1;
    OrbisPadData d; if (padHandle >= 0 && scePadReadState(padHandle, &d) == 0) prevButtons = d.buttons;
}
// Espera o teclado do sistema terminar. Antes o laço saía em qualquer estado diferente de "rodando" e o
// sceImeDialogTerm fechava o teclado logo depois da primeira letra. Agora só sai quando o PS4 diz que
// terminou (2) ou quando o diálogo sumiu de vez (0 por meio segundo); o texto só vale se o resultado for OK.
static bool waitImeDialog() {
    int lastSt = -100, noneFrames = 0;
    for (int guard = 0; guard < 60 * 60 * 10; guard++) {
        int st = (int)sceImeDialogGetStatus();
        if (st != lastSt) { printf("[lume] teclado: estado %d\n", st); lastSt = st; }
        if (st == 2) break;
        if (st == 0) { if (++noneFrames > 30) break; } else noneFrames = 0;
        lume_invalidate(); present(); SDL_Delay(16);
    }
    OrbisDialogResult res; memset(&res, 0, sizeof res); res.endstatus = ORBIS_DIALOG_CANCEL;
    int gr = sceImeDialogGetResult(&res);
    printf("[lume] teclado: resultado 0x%08X fim %d\n", (unsigned)gr, (int)res.endstatus);
    return gr == 0 && res.endstatus == ORBIS_DIALOG_OK;
}
// Configurações > Listas de ROMs: o teclado do PS4 pede o link de uma lista (JSON). O link vai para
// listas-roms.txt e a lista é baixada na hora (aparece na próxima abertura, junto com o catálogo).
static void openListKeyboard() {
    static bool ready = false;
    if (!ready) { sceSysmoduleLoadModuleInternal(ORBIS_SYSMODULE_INTERNAL_COMMON_DIALOG); sceSysmoduleLoadModule(ORBIS_SYSMODULE_IME_DIALOG); sceCommonDialogInitialize(); ready = true; }
    static uint16_t buf[1030]; buf[0] = 0;
    static uint16_t title[48], hint[48]; utf8ToUtf16("Link da lista de ROMs (JSON)", title, 48); utf8ToUtf16("https://...", hint, 48);
    OrbisImeDialogSetting p; memset(&p, 0, sizeof p);
    p.userId = (uint32_t)userId; p.type = ORBIS_TYPE_TYPE_URL; p.enterLabel = ORBIS_BUTTON_LABEL_GO;
    p.maxTextLength = 1000; p.inputTextBuffer = (wchar_t*)buf;
    p.posx = 960; p.posy = 540; p.horizontalAlignment = ORBIS_H_CENTER; p.verticalAlignment = ORBIS_V_CENTER;
    p.title = (const wchar_t*)title; p.placeholder = (const wchar_t*)hint;
    releaseUiButtons();
    SDL_Delay(120);
    int r = sceImeDialogInit(&p, nullptr);
    if (r < 0) { printf("[lume] teclado: sceImeDialogInit 0x%08X\n", (unsigned)r); lume_toast("Não deu para abrir o teclado do PS4"); return; }
    char url[1100] = ""; if (waitImeDialog()) utf16ToUtf8(buf, url, sizeof url);
    sceImeDialogTerm();
    releaseUiButtons();
    char* u = url; while (*u == ' ') u++; char* e = u + strlen(u); while (e > u && (e[-1] == ' ' || e[-1] == '\r' || e[-1] == '\n')) *--e = 0;
    if (!*u) return;
    if (strncmp(u, "http://", 7) && strncmp(u, "https://", 8)) { lume_toast("O link precisa começar com http:// ou https://"); return; }
    static char urls[64][600]; int nu = romListUrls(urls, 64);
    for (int i = 0; i < nu; i++) if (!strcmp(urls[i], u)) { lume_toast("Essa lista já está salva"); return; }
    FILE* f = fopen(ROM_LISTS_TXT, "ab"); if (!f) { lume_toast("Não consegui gravar /data/lume-retro/listas-roms.txt"); return; }
    fprintf(f, "%s\n", u); fclose(f);
    lume_draw_loading("Lista de ROMs", "Baixando a lista\xE2\x80\xA6"); presentRaw();
    char why[200] = "", msg[300]; int len = 0; char* json = httpInit() ? fetchText(u, &len, why, sizeof why) : nullptr;
    if (json && json[0] == '{') {
        char cache[700]; romListCache(u, cache, sizeof cache); writeFileAtomic(cache, json, len);
        snprintf(msg, sizeof msg, "Lista salva. Ela entra na Loja em instantes."); listaPronta = 1;
    } else snprintf(msg, sizeof msg, "Link salvo, mas a lista não baixou agora (%s). O Lume tenta de novo ao abrir.", json ? "não é um JSON" : (why[0] ? why : "sem rede"));
    free(json);
    lume_toast(msg); lume_invalidate();
}
static void launchApp(int game) {
    const char* id = lume_game_title_id(game);
    if (!id || !id[0]) { lume_toast("Este item não tem um app para abrir"); return; }
    LncAppParam p; memset(&p, 0, sizeof p);
    p.size = sizeof p; p.user_id = (uint32_t)userId; p.app_opt = 0; p.crash_report = 0; p.LaunchAppCheck_flag = LaunchApp_None;
    int r = sceLncUtilLaunchApp(id, nullptr, &p);
    printf("[lume] abrir %s: 0x%08X\n", id, (unsigned)r);
    if (r < 0) { char m[120]; snprintf(m, sizeof m, "Não deu para abrir %s (0x%08X)", id, (unsigned)r); lume_toast(m); }
}

// 2.6.1: cada etapa da abertura vai para abertura.txt (só tempos e nomes de etapa). Se o app travar antes de desenhar,
// o arquivo diz onde parou (lido pelo FTP). Recomeça a cada abertura.
static void marco(const char* etapa) {
    static bool zerou = false; FILE* f = fopen(DATA_DIR "/abertura.txt", zerou ? "ab" : "wb"); zerou = true;
    if (f) { fprintf(f, "%u ms %s\n", (unsigned)SDL_GetTicks(), etapa); fclose(f); }
}

int main(int, char**) {
    setvbuf(stdout, NULL, _IONBF, 0);
    printf("[lume] Lume " VERSION " iniciando (%u ms desde que o PS4 abriu o app)\n", (unsigned)(sceKernelGetProcessTime() / 1000));
    marco("iniciando " VERSION);
    if (SDL_Init(SDL_INIT_VIDEO) != 0) { printf("[lume] SDL_Init: %s\n", SDL_GetError()); for (;;) SDL_Delay(1000); }
#ifdef LUME_LINUX
    // Configurações do Bartop guardadas (resolução e formato do menu) valem já na abertura
    { int len = 0; char* st = readFile(SETTINGS_FILE, &len);
      int r = lume_linux_setting_txt(st, "tela_res"); lume_linux_esticar = lume_linux_setting_txt(st, "tela_formato") == 1;
      linuxAplicado[0] = lume_linux_setting_txt(st, "som"); linuxAplicado[1] = r; linuxAplicado[2] = lume_linux_esticar;
      spotifyAplicado = lume_linux_setting_txt(st, "spotify"); free(st);
      lume_spotify_ligar(spotifyAplicado == 1);   // ligado: o Chrome sem janela já está tocando, ou sobe agora
      window = lume_linux_create_window_res(FRAME_WIDTH, FRAME_HEIGHT, r > 0 ? lume_setting_choice("tela_res", r) : NULL); }
    lume_queda_instalar();
#else
    window = SDL_CreateWindow("Lume", SDL_WINDOWPOS_UNDEFINED, SDL_WINDOWPOS_UNDEFINED, FRAME_WIDTH, FRAME_HEIGHT, 0);
#endif
    if (!window) { printf("[lume] SDL_CreateWindow: %s\n", SDL_GetError()); for (;;) SDL_Delay(1000); }
    mtx = SDL_CreateMutex();
    marco("janela aberta");

    int larg = FRAME_WIDTH;
#ifdef LUME_LINUX
    { int ww = 0, wh = 0; SDL_GetWindowSize(window, &ww, &wh); larg = lume_linux_largura(ww, wh); if (larg != FRAME_WIDTH) printf("[linux] tela 4:3: menu em %dx%d\n", larg, FRAME_HEIGHT); }
#endif
    lume_init(larg, FRAME_HEIGHT);
    frame = SDL_CreateRGBSurfaceFrom(lume_render(), larg, FRAME_HEIGHT, 32, larg * 4, 0x00FF0000, 0x0000FF00, 0x000000FF, 0);
    SDL_SetSurfaceBlendMode(frame, SDL_BLENDMODE_NONE);

    char path[512];
#ifdef LUME_LINUX
    const char* FONTS = "fonts";
#else
    const char* FONTS = "fonts-ps4";   // 2.6.4: letras 20% menores (gerar-visual.py)
#endif
    for (int id = 0; id < LF_COUNT; id++) {
        int w = 0, h = 0, len = 0;
        snprintf(path, sizeof path, ASSETS "%s/%s.png", FONTS, lume_font_name(id));
        uint8_t* atlas = loadImageFile(path, &w, &h);
        snprintf(path, sizeof path, ASSETS "%s/%s.fnt", FONTS, lume_font_name(id));
        char* meta = readFile(path, &len);
        if (atlas && meta) lume_add_font(id, atlas, w, h, meta, len); else printf("[lume] fonte ausente: %s\n", lume_font_name(id));
        lume_png_free(atlas); free(meta);
    }
    { int w = 0, h = 0; uint8_t* p = loadImageFile(ASSETS "images/nome-lume.png", &w, &h); if (p) { lume_set_wordmark(p, w, h); lume_png_free(p); } }
    // 2.4.0: avatares do perfil (os mesmos desenhos do Lume desktop, em assets/images/avatar-*.png)
    for (int i = 0; i < LUME_AVATAR_MAX; i++) { char f[160]; snprintf(f, sizeof f, ASSETS "images/avatar-%s.png", LUME_AVATAR_IDS[i]); int w = 0, h = 0; uint8_t* p = loadImageFile(f, &w, &h); if (p) { lume_set_avatar_art(i, p, w, h); lume_png_free(p); } }

    marco("fontes e imagens");
    // Controle, ajustes e sons antes da abertura: ela já sai no tema escolhido, com som, e pode ser pulada.
    if (!padInit()) {
        printf("[lume] usando o controle pelo SDL\n");
        if (userId < 0) sceUserServiceGetInitialUser(&userId);
        SDL_InitSubSystem(SDL_INIT_JOYSTICK);
        if (SDL_NumJoysticks() > 0) { sdlPad = SDL_JoystickOpen(0); sdlHasHat = sdlPad && SDL_JoystickNumHats(sdlPad) > 0; }
    }
    { int len = 0; char* st = readFile(SETTINGS_FILE, &len); if (st) { lume_settings_load(st, len); free(st); } }
    marco("controle e ajustes");
    somAjusta(); lume_som_iniciar("/app0/assets/audio"); marco("som do menu"); grupoInicia(); marco("ajudantes da tela");
    printf("[lume] %u ms: abertura na tela\n", (unsigned)SDL_GetTicks());
    bool firstRun = false; LumeNet nb; memset(&nb, 0, sizeof nb);
    abertura([&]() {      // roda em outra thread, com a abertura na tela: aqui nada desenha

    // Pastas de dados (o pacote em /app0 é só leitura)
    sceKernelMkdir(DATA_DIR, 0777);
    sceKernelMkdir(COVER_DIR, 0777);
    int migratedCovers = migrateLegacyCovers();
    if (migratedCovers > 0) printf("[lume] %d capas migradas do cache antigo\n", migratedCovers);
    // Não apague capas por causa de uma mudança de versão/formato. Os .img
    // continuam compatíveis e preservar o cache é essencial em atualizações.
    // Capas inválidas são removidas individualmente pela thread das capas (decodeOne).
    sceKernelMkdir(COVER_MINI_DIR, 0777);   // 2.3.7: pôsteres 120x160 já reduzidos (abrem sem decodificar o PNG)
    {
        int ml = 0; char* mv = readFile(SYNC_MARK, &ml);
        if (mv && (ml <= 0 || strncmp(mv, COVER_CACHE_FORMAT, strlen(COVER_CACHE_FORMAT)) != 0))
            printf("[lume] marcador antigo de capas preservado; reutilizando arquivos existentes\n");
        free(mv);
    }

    // Catálogo: cópia baixada da última vez, ou a que vem no pacote
    // O resolver dos consoles precisa existir antes de ler o archive-roms.json.
    // Sem isso, todas as ROMs embutidas eram descartadas como "console desconhecido".
    lume_retro_register();
    lume_set_rom_resolver(lume_retro_sys_for);
    // A conta vem antes da lista: é ela que diz qual lista mostrar. Mesmo cliente HTTPS dos downloads, com tempo limite.
    nb.connect = ps4ConnectTO; nb.read = ps4Read; nb.write = ps4Write; nb.close = ps4Close; nb.entropy = ps4Entropy; nb.now = ps4Now;
    lume_cloud_setup(&nb, httpInit);
    listaIniciar();
    lume_begin_catalog();
    listaCarregar();
    if (listaFonte.m.rodada) lume_lista_limpar(listaFonte.pasta, listaFonte.m.rodada, listaFonte.m.rodada);   // rodadas que sobraram
    printf("[lume] %u ms: catalogo lido\n", (unsigned)SDL_GetTicks()); marco("lista lida");
    // seus backups em /data/lume/roms/<console> (e pendrive): só a contagem por console. Os jogos de cada
    // console entram quando ele é aberto no modo emulador (loadConsoleRoms).
    int roms = recountLibrary();
    printf("[lume] %u ms: biblioteca: %d jogos (contagem; carregados por console)\n", (unsigned)SDL_GetTicks(), roms);
    int count = lume_end_catalog();

    // Capas já salvas: entram aos poucos depois que a tela aparece (decodificar todas de uma vez é o
    // que mais atrasava a abertura); as que faltam viram tarefas de download.
    loadCapasIndex();   // 2.4.1: pacote de capas embutido (assets/misc/capas.pak), se vier no app
    int cached = 0;
    for (int i = 0; i < count; i++) {
        const char* key = lume_cover_key(i); if (!key[0]) continue;
        if (capaTem(i)) cached++;
    }
    // Não agenda o catálogo inteiro: a primeira janela é suficiente para a
    // tela inicial; as demais entram quando o usuário rolar a grade.
    startCoverDecoder();
    queueInitialCoverJobs();
    queueAllMissingCoverJobs();
    // Tela cheia de "Preparando sua biblioteca" só na primeira abertura de verdade (não a cada versão).
    int markLen = 0; char* mark = readFile(SYNC_MARK, &markLen);
    firstRun = !mark;
    free(mark);
    printf("[lume] catalogo %d itens, %d capas em cache, %d para baixar, primeira vez: %d\n", count, cached, nJobs, firstRun ? 1 : 0);
    favoritosLe();
    // os jogos que a aba Jogos já pediu: com a abertura na tela, a pessoa não espera depois
    for (int g, a; (a = lume_take_action(&g)) != LUME_ACT_NONE;) if (a == LUME_ACT_CONSOLE_OPEN) loadConsoleRoms(g, false);
    });
    arteInicia();

    int mode = (firstRun && nJobs > 0) ? 1 : 2;
    lume_sync_state(mode, 0, nJobs, 0, "Lendo o catálogo\xE2\x80\xA6");
    present();
    printf("[lume] %u ms: interface na tela\n", (unsigned)SDL_GetTicks());
    startWorker();

    lume_retro_setup(padHandle, userId, presentRaw);
    lume_retro_set_window(window);
    { // jogos na rede (/data/lume-retro/rede.txt)
        lume_retro_set_net(&nb, httpInit);
        if (lume_retro_net_start()) printf("[lume] jogos na rede: buscando a lista no servidor\n");
        // nuvem de saves (conta Lume): sincroniza ao abrir, em segundo plano
        lume_cloud_sync_start(1);
    }

    // Downloads: pasta do Package Installer, histórico salvo e a thread que baixa/instala
    dlMtx = SDL_CreateMutex();
    torrentMtx = SDL_CreateMutex();
    choosePkgDir();
    loadHistory();
    syncDownloadsToUi();
    // Três slots de PKG: cada worker reserva um item da fila sob dlMtx.
    // A fila pode acumular até MAX_PKG_WAITING itens aguardando; ao terminar
    // um worker, o próximo item sobe automaticamente.
    if (!SDL_CreateThread(dlWorker, "lume-dl-1", nullptr)) printf("[lume] thread de download 1: %s\n", SDL_GetError());
    if (!SDL_CreateThread(dlWorker, "lume-dl-2", nullptr)) printf("[lume] thread de download 2: %s\n", SDL_GetError());
    if (!SDL_CreateThread(dlWorker, "lume-dl-3", nullptr)) printf("[lume] thread de download 3: %s\n", SDL_GetError());
    if (!SDL_CreateThread(instWorker, "lume-inst", nullptr)) printf("[lume] thread de instalacao: %s\n", SDL_GetError());
    // 2.6.8: pilha de 1 MB (a padrão do PS4 é pequena e a extração de .7z/.zip roda aqui)
    if (!SDL_CreateThreadWithStackSize(romWorker, "lume-rom", 1 << 20, nullptr)) printf("[lume] thread da fila de ROMs: %s\n", SDL_GetError());
    if (!SDL_CreateThreadWithStackSize(romWorker, "lume-rom-bt", 1 << 20, (void*)1)) printf("[lume] thread dos torrents de ROM: %s\n", SDL_GetError());
    // Verifica o canal oficial em segundo plano; o PKG só fica disponível para
    // confirmação manual depois de passar por Content ID, tamanho e SHA-256.
#ifdef LUME_LINUX
    leVersao("/etc/lume-versao", bartopVersao, sizeof bartopVersao); if (!bartopVersao[0]) snprintf(bartopVersao, sizeof bartopVersao, "0.0.0");
    lume_bartop_version(bartopVersao); printf("[lume] Bartop %s\n", bartopVersao);
#endif
    startUpdateThread();
#ifdef LUME_LINUX
    lume_wifi_iniciar(); lume_controles_iniciar();
    lume_remoto_iniciar("/data/lume-retro/remoto.txt", bartopVersao, LUME_REMOTO_PORTA); lume_remoto_ligar(lume_setting("remoto"));
#endif
    if (!SDL_CreateThread(listaVigia, "lume-lista", nullptr)) printf("[lume] thread da lista: %s\n", SDL_GetError());
    uint32_t lastSave = SDL_GetTicks();

    uint32_t last = SDL_GetTicks();
    bool workerReported = false;
    // Atualizar biblioteca (Quadrado em Emuladores, ROM baixada, lista do servidor): conta de novo as pastas
    // (cards) e, se um console está aberto, relê só os jogos dele. As capas vêm pela janela visível.
    auto refreshLibrary = [&](bool announce) -> int {
        int total = recountLibrary();
        int shown = emuSys >= 0 ? loadConsoleRoms(emuSys, false) : total;
        lume_library_updated();
        char msg[160];
        if (emuSys >= 0 && emuSys < LUME_SYS_MAX) snprintf(msg, sizeof msg, "%s: %d %s", lume_sys_name(emuSys), shown, shown == 1 ? "jogo" : "jogos");
        else snprintf(msg, sizeof msg, "Biblioteca atualizada: %d %s", total, total == 1 ? "jogo" : "jogos");
        if (announce) lume_toast(msg);
        printf("[lume] biblioteca atualizada: %d jogos no total\n", total);
        return total;
    };
    for (;;) {
        SDL_Event e;
        while (SDL_PollEvent(&e)) {
#ifdef LUME_LINUX
            // killall lume (SIGTERM, ex.: S95lume stop): fecha de verdade, senão o S95lume abre um segundo Lume
            if (lume_linux_pedido_fechar(&e)) { printf("[lume] pedido para fechar (SIGTERM)\n"); lume_linux_sair(); }
#endif
            if (e.type == SDL_JOYDEVICEADDED && padHandle < 0 && !sdlPad) { sdlPad = SDL_JoystickOpen(0); sdlHasHat = sdlPad && SDL_JoystickNumHats(sdlPad) > 0; }
            if (padHandle < 0) sdlPadEvent(e);
        }
        if (padHandle >= 0) padPoll();

        // capas que acabaram de chegar
        int ready[64]; int nr = 0; char status[160];
        SDL_LockMutex(mtx);
        while (nReady > 0 && nr < 64) ready[nr++] = readyQ[--nReady];
        int done = wDone, total = wTotal, failed = wFailed, finished = wFinished, netFail = wNetFail;
        snprintf(status, sizeof status, "%s", wStatus);
        SDL_UnlockMutex(mtx);
        // 2.3.7: a capa que acabou de baixar vai para a thread das capas; aqui só entram as já decodificadas
        for (int i = 0; i < nr; i++) { if (ready[i] >= 0 && ready[i] < DEC_CAP) decMissAt[ready[i]] = 0; if (lume_cover_wanted(ready[i])) requestCover(ready[i], capaEscolhida(ready[i])); }
        pumpCovers(3);
        int req = lume_sync_request();
        if (mode == 1 && req == 1) mode = 2;                       // pular: segue em segundo plano
        if (mode == 3 && req == 2) { if (worker) SDL_WaitThread(worker, nullptr); worker = nullptr; mode = 1; workerReported = false; startWorker(); continue; }
        else if (mode == 3 && req == 1) mode = 0;                  // continuar sem capas (tenta de novo na próxima)

        if (finished && !workerReported && (mode == 1 || mode == 2)) {
            workerReported = true;
            bool gotSomething = (done - failed) > 0 || nJobs == 0;
            if (mode == 1 && netFail && !gotSomething) mode = 3;
            else {
                if (!netFail) { FILE* m = fopen(SYNC_MARK, "wb"); if (m) { fputs(COVER_CACHE_FORMAT "\n", m); fclose(m); } }
                mode = 0;
            }
        }
        lume_sync_state(mode, done, total, failed, status);

#ifdef LUME_LINUX
        // Comunidade: busca salas e mensagens só com a aba na tela; dado novo vai para a interface
        if (lume_comm_tick(lume_comm_ui_visible(), lume_comm_ui_room_open(), SDL_GetTicks())) lume_comm_publish();
        lume_wifi_passo(); lume_controles_passo(); lume_tv_passo(); lume_iptv_passo(lume_iptv_aba());
        // monitor trocado: fora do jogo e sem a nuvem gravando, fecha; o S95lume abre de novo na resolução nova
        if (lume_linux_monitor_mudou(SDL_GetTicks()) && !coverPaused && !lume_cloud_busy()) lume_linux_sair();
        {   // acesso remoto: janela "Autorizar" e avisos de quem entrou e saiu
            char t[120], cod[8]; int tem = lume_remoto_pedido(t, sizeof t, cod); lume_remote_prompt(tem ? t : nullptr, tem ? cod : "");
            if (lume_remoto_aviso(t, sizeof t)) lume_toast(t);
        }
#endif
        // pedidos da interface (baixar, cancelar, instalar, excluir PKG...) e estado dos downloads
        int game = -1, act;
        bool played = false;
        while ((act = lume_take_action(&game)) != LUME_ACT_NONE) {
            if (act == LUME_ACT_COMM) {   // Comunidade (Bartop): a rede roda em lume_comunidade.cpp
                if (game == 1) lume_comm_send(lume_comm_ui_room_open(), lume_comm_ui_text());
                else if (game == 2) lume_comm_accept_rules();
                lume_comm_refresh();
                continue;
            }
            if (act == LUME_ACT_PLAY && !lume_game_is_rom(game) && lume_game_is_romdl(game)) { // ROM baixada pela fila
                int g2 = libGameForRomDl(game);
                // biblioteca sob demanda: o console da ROM pode não estar carregado; carrega só ele
                if (g2 < 0 && lume_game_sys(game) >= 0) { loadConsoleRoms(lume_game_sys(game), true); g2 = libGameForRomDl(game); }
                if (g2 >= 0) { playGame(g2); played = true; }
                else lume_toast("O jogo ainda não apareceu na biblioteca. Veja o arquivo em Downloads.");
            }
            else if (act == LUME_ACT_PLAY) { if (lume_game_is_rom(game)) { playGame(game); played = true; } }
            else if (act == LUME_ACT_CONSOLE_OPEN) { loadConsoleRoms(game, true); played = true; }   // a interface precisa dos jogos de um console, ou de todos
            else if (act == LUME_ACT_REFRESH_LIB) {
                refreshLibrary(true);
                lume_retro_net_start();   // e relê o servidor em segundo plano
            }
            else if (act == LUME_ACT_LAUNCH) launchApp(game);
            else if (act == LUME_ACT_APAGAR_ROM) {   // só dentro de ROMS_ROOT: a pasta da ROM extraída, ou o arquivo e os irmãos de mesmo nome
                char alvo[400], nome[200]; snprintf(nome, sizeof nome, "%s", lume_game_title(game)); int tipo = lume_game_is_rom(game) ? lume_rom_alvo_apagar(ROMS_ROOT, lume_game_path(game), alvo, sizeof alvo) : LUME_APAGAR_NAO;
                if (tipo == LUME_APAGAR_ESCONDER && !lume_retro_esconde_embutido(alvo)) tipo = LUME_APAGAR_NAO;   // Cave Story: sai da biblioteca
                if (tipo == LUME_APAGAR_PASTA) removeTree(alvo);
                else if (tipo == LUME_APAGAR_ARQUIVO) {
                    char dir[400]; snprintf(dir, sizeof dir, "%s", alvo); char* s = strrchr(dir, '/'); const char* base = s + 1; *s = 0; char so[200]; snprintf(so, sizeof so, "%s", base);
                    if (DIR* d = opendir(dir)) { struct dirent* e; char p[700]; while ((e = readdir(d)) != nullptr) if (e->d_name[0] != '.' && lume_rom_mesmo_nome(so, e->d_name)) { snprintf(p, sizeof p, "%s/%s", dir, e->d_name); remove(p); } closedir(d); }
                    remove(alvo);
                }
                printf("[lume] apagar do disco: %s\n", tipo ? "ok" : "recusado (fora da pasta de ROMs)");
                if (tipo == LUME_APAGAR_ESCONDER) { refreshLibrary(false); char t[300]; snprintf(t, sizeof t, "%s vem junto com o Lume: saiu da biblioteca.", nome); lume_toast(t); }
                else if (tipo) { refreshLibrary(false); char t[300]; snprintf(t, sizeof t, "Apagado do disco: %s", nome); lume_toast(t); } else lume_toast("Este arquivo fica fora da pasta de ROMs e não foi apagado.");
                played = true;
            }
            else if (act == LUME_ACT_EMU_MODO) {   // entrar: solta a Loja e o catálogo; sair: carrega a lista de novo
                lume_draw_loading(game ? "Entrando no modo emulador" : "Saindo do modo emulador", game ? "Tirando a Loja da memória\xE2\x80\xA6" : "Carregando a Loja\xE2\x80\xA6"); presentRaw();
                listaTrocar(game != 0); listaPronta = 0; played = true;
                printf("[lume] modo emulador %s\n", game ? "ligado" : "desligado");
            }
            else if (act == LUME_ACT_CLOUD && game == 3) { openListKeyboard(); played = true; } // Listas de ROMs
            else if ((act == LUME_ACT_DOWNLOAD || act == LUME_ACT_RETRY) && !lume_cloud_linked()) {
                // A conta Lume é obrigatória para que o usuário saiba como autorizar
                // o relay do Archive antes de iniciar uma fila de downloads.
                lume_account_prompt(1);
                lume_toast("Conecte ou crie sua conta Lume para baixar");
            }
            else if (act == LUME_ACT_CLOUD && game == 6) updateInstall();   // "Instalar agora" na janela da atualização
#ifdef LUME_LINUX
            else if (act == LUME_ACT_CLOUD && (game == 7 || game == 8)) lume_remoto_responder(game == 7);
            else if (act == LUME_ACT_WIFI) lume_wifi_acao(game);
            else if (act == LUME_ACT_CONTROLES) lume_controles_acao(game);
            else if (act == LUME_ACT_TV) {   // o Lume fecha; o S95lume chama o lume-tv e abre o Lume de novo quando ele terminar
                const char* t = lume_tv_acao(game);
                if (t) { lume_draw_loading(t, "Para voltar ao Lume, aperte PS no controle (ou Select + Start juntos)"); presentRaw(); SDL_Delay(600); lume_linux_sair(); }
            }
            else if (act == LUME_ACT_ENERGIA) {   // o init fecha o Lume (S95lume stop) e grava o disco
                printf("[lume] pedido para %s\n", game == 1 ? "desligar" : "reiniciar");
                if (system(game == 1 ? "(sleep 1; poweroff) > /dev/null 2>&1 &" : "(sleep 1; reboot) > /dev/null 2>&1 &") != 0) lume_toast("Não deu certo. Tente de novo.");
            }
            else if (act == LUME_ACT_CLOUD && game == 5 && updateState.installed) lume_update_restart_prompt(updateState.version);
#endif
            else if (act == LUME_ACT_CLOUD && game == 5) { // Configurações > Atualizações do Lume
                if (updateState.installed) lume_toast("A versão nova já foi instalada. Feche o Lume e abra de novo.");
                else if (updateState.ready && !updateState.installing) lume_update_prompt(updateState.version, updateState.notes);
                else if (updateState.installing || updateState.downloading || updateState.checking || !updateState.done) { char m[260]; SDL_LockMutex(dlMtx); snprintf(m, sizeof m, "%s", updateState.note[0] ? updateState.note : "Procurando atualização…"); SDL_UnlockMutex(dlMtx); lume_toast(m); }
                else { if (updateState.failed && updateState.note[0]) printf("[lume] atualizacao anterior: %s\n", updateState.note); startUpdateThread(true); lume_toast("Procurando atualização…"); }
            }
            else if (act == LUME_ACT_PROFILE && game >= 0 && game < LUME_AVATAR_MAX) { snprintf(profPending, sizeof profPending, "lume-%s", LUME_AVATAR_IDS[game]); profNextAt = 0; }
            else if (act == LUME_ACT_CLOUD) cloudAction(game);
            else if (act == LUME_ACT_PAIR_CANCEL) { lume_cloud_pair_cancel(); pairing = false; }
            else handleAction(act, game);
        }
        if (played) last = ultimoToque = SDL_GetTicks();
        {   // lista nova (da conta ou a geral): entra na tela sem reabrir, quando a pessoa não está no meio de algo
            static uint32_t proxima = 0; uint32_t agora = SDL_GetTicks();
            if (agora >= proxima) { proxima = agora + 1000; char conta[96]; lume_cloud_conta(conta, sizeof conta); if (strcmp(conta, listaConta) && !listaPronta) { listaPronta = 1; listaPedida = 2; } }   // entrou, saiu ou trocou de conta
            bool livre = !pairing && mode != 3 && lume_pode_recarregar();
            if (lume_lista_trocar_agora(listaPronta, livre, mode == 1 ? 60000u : agora - ultimoToque, agora)) {
                if (mode != 1) { lume_draw_loading("Lista nova recebida", "Atualizando a Loja\xE2\x80\xA6"); presentRaw(); }
                listaTrocar(); last = SDL_GetTicks();
                char m[120]; snprintf(m, sizeof m, "Lista nova recebida  \xE2\x80\xA2  %d %s", listaItens, listaItens == 1 ? "item" : "itens"); lume_toast(m);
            }
        }
        // Rolagem/filtro pode revelar capas que ainda não estavam na janela
        // inicial. Agenda essas capas e reinicia apenas a thread de sincronização
        // (sem reconstruir o catálogo nem bloquear a interface).
        {
            static uint32_t lastPrefetch = 0;
            // 2.3.7: pedir capas ficou barato (a leitura é na thread das capas), então pede com mais frequência
            if (SDL_GetTicks() - lastPrefetch > 100) {
                lastPrefetch = SDL_GetTicks();
                queueVisibleCoverJobs();
                queueDownloadCoverJobs();
                int added = coverJobsAdded; coverJobsAdded = 0;   // capas sem arquivo que viraram tarefa (pumpCovers)
                if (added > 0 && wFinished) {
                    if (worker) SDL_WaitThread(worker, nullptr);
                    worker = nullptr; workerReported = false; mode = 2; startCoverThreadOnly();
                }
            }
        }
        // nuvem: tela do código, fim de sincronização e o texto em Configurações
        if (pairing) {
            static char code[16], url[200], st[200]; static uint8_t qr[177 * 177]; int qn = 0;
            int ps = lume_cloud_pair_state(code, sizeof code, url, sizeof url, qr, &qn, st, sizeof st);
            if (ps == 2) { pairing = false; lume_pair_hide(); lume_toast("Conta Lume conectada"); lume_cloud_sync_start(0); profNextAt = 0; }
            else if (ps < 0) { pairing = false; lume_pair_hide(); lume_account_prompt(1); lume_toast(st[0] ? st : "Não foi possível iniciar o login. Tente novamente."); }
            else lume_pair_show(code, url, qr, qn, st);
        }
        { char m[260]; if (lume_cloud_poll(m, sizeof m) && m[0]) lume_toast(m); }
        { static uint32_t lastInfo = 0; if (SDL_GetTicks() - lastInfo > 1000) { lastInfo = SDL_GetTicks(); char sst[160]; lume_cloud_status(sst, sizeof sst);
            // 2.4.0: perfil (apelido e avatar) da conta; o e-mail não aparece mais na tela
            bool linked = lume_cloud_linked() != 0;
            if (linked && !lume_cloud_profile_busy() && (profPending[0] || SDL_GetTicks() >= profNextAt)) {
                if (lume_cloud_profile_refresh(profPending[0] ? profPending : nullptr)) { profPending[0] = 0; profNextAt = SDL_GetTicks() + 10 * 60 * 1000; }
            }
            char nick[64], av[40]; lume_cloud_profile_get(nick, sizeof nick, av, sizeof av);
            int avi = -1; for (int i = 0; i < LUME_AVATAR_MAX; i++) { char id[48]; snprintf(id, sizeof id, "lume-%s", LUME_AVATAR_IDS[i]); if (!strcmp(av, id)) avi = i; }
            if (!profPending[0] && !lume_cloud_profile_busy()) lume_profile_info(linked, nick, avi);
            char lc[160], ll[600]; listaTexto(lc, sizeof lc, ll, sizeof ll);
            lume_conta_ajuda(linked ? ll : ""); lume_cloud_info(linked ? lc : "Entrar ou criar conta", sst); } }
        // Convite da conta Lume: uma vez por abertura, com a interface já na tela, se não houver conta
        // (e a pessoa não tiver escolhido "não perguntar de novo").
        { static bool asked = false; static uint32_t readyAt = 0;
          if (!asked && mode != 1 && mode != 3 && !pairing) {
              if (!readyAt) readyAt = SDL_GetTicks();
              else if (SDL_GetTicks() - readyAt > 2500) { asked = true; if (!lume_cloud_linked()) lume_account_prompt(1); }
          } }
        { char nm[200]; if (lume_retro_net_poll(nm, sizeof nm)) {
            refreshLibrary(false);
            char msg[260]; int nn = lume_retro_net_count();
            if (nn) snprintf(msg, sizeof msg, "Servidor: %d jogos na rede", nn); else snprintf(msg, sizeof msg, "Servidor: %s", nm[0] ? nm : "nenhum jogo encontrado");
            lume_toast(msg);
        } }
        // fila de ROMs: um jogo ficou pronto (ou foi excluído): relê as pastas, depois que a pessoa para de apertar (segura a tela)
        if (romLibDirty && SDL_GetTicks() - ultimoToque > 700) {
            romLibDirty = 0; char m[300]; SDL_LockMutex(dlMtx); snprintf(m, sizeof m, "%s", romReadyMsg); romReadyMsg[0] = 0; SDL_UnlockMutex(dlMtx);
            refreshLibrary(false);
            if (m[0]) lume_toast(m);
        }
        syncDownloadsToUi();
        // Atualização online: a janela "Instalar agora" aparece uma vez, quando o PKG já está baixado e
        // conferido e não há outra janela aberta (login da conta). Depois fica em Configurações.
        if (updateState.ready && !updateState.prompted && !updateState.installing && !pairing && !lume_account_prompt_open()) {
            updateState.prompted = 1; updateState.notified = 1;
            lume_update_prompt(updateState.version, updateState.notes);
        } else if (updateState.failed && !updateState.notified && updateManual) {
            updateState.notified = 1;   // só avisa a falha quando a pessoa pediu; ao abrir, falha é silenciosa
            char m[260]; SDL_LockMutex(dlMtx); snprintf(m, sizeof m, "%s", updateState.note); SDL_UnlockMutex(dlMtx);
            lume_toast(m[0] ? m : "Não foi possível procurar a atualização agora");
        } else if (updateState.current && !updateState.notified && updateManual) {
            updateState.notified = 1; lume_toast("Você já está na versão mais recente do Lume");
        }
        updatePollInstall();
        { char row[120]; updateRowText(row, sizeof row); lume_update_info(row); }
        if (dlDirty && SDL_GetTicks() - lastSave > 1000) { dlDirty = 0; saveHistory(); lastSave = SDL_GetTicks(); }
        if (lume_settings_dirty()) { char st[1024]; int n = lume_settings_dump(st, sizeof st); writeFileAtomic(SETTINGS_FILE, st, n);
#ifdef LUME_LINUX
            lume_linux_aplicar();
#endif
            somAjusta();
         }

        interfacePassa();
        uint32_t now = SDL_GetTicks();
        int dt = (int)(now - last); last = now;
#ifdef LUME_LINUX
        bool quadro = lume_tick(dt) || lume_linux_foto_pedida() || lume_remoto_pede_quadro();   // foto pela rede ou computador que conectou, com a tela parada
        if (spotMenu.aberto) {   // painel do Spotify por cima do menu: redesenha quando a página, o ponteiro ou o teclado mudam
            uint32_t v = 0; lume_spotify_imagem(spotMenu.grande, &v);
            if (spotMenuSujo || v != spotMenuVer) { quadro = true; spotMenuSujo = false; spotMenuVer = v; }
        }
        depoisDoMenu = spotMenu.aberto ? spotMenuDesenha : nullptr;
        if (quadro) present(); else SDL_Delay(8);
#else
        if (lume_tick(dt)) present();
        else SDL_Delay(8);
#endif
    }
    return 0;
}
