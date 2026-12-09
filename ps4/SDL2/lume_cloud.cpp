// Nuvem de saves do Lume Games — lado do PS4 (ver lume_cloud.h e cloud/README.md no repositório lume-games).
//
// Caminhos na nuvem (iguais aos do Lume Desktop):
//   saves/<console>/<arquivo>            <- /data/lume/saves/<console>/<arquivo>   (vai e volta entre aparelhos)
//   states/ps4/<console>/<arquivo>       <- /data/lume/states/<console>/<arquivo>  (só backup: estado depende do core)
//
// Regra de sincronização (por arquivo), com S = versão que os dois lados tinham na última sincronização:
//   só o PS4 mudou -> envia;  só a nuvem mudou -> baixa;  os dois mudaram -> vence o mais novo. Se a nuvem
//   vence, a cópia do PS4 fica ao lado como <arquivo>.ps4-<data>.bak; se o PS4 vence, a nuvem guarda a
//   versão anterior (3 últimas). Nada é apagado sem cópia.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <time.h>
#include <dirent.h>
#include <sys/stat.h>
#include <SDL2/SDL.h>
#include <orbis/libkernel.h>
#include "bearssl.h"
#include "lume_https.h"
#include "lume_cloud.h"
#include "lume_archive_cookie.h"
#include "qrcodegen.h"

#ifndef CLOUD_CFG   // os testes usam outra pasta
#define CLOUD_CFG     "/data/lume-retro/nuvem.txt"         // servidor=, token=, email=
#endif
#define CLOUD_STATE   "/data/lume-retro/nuvem-estado.tsv"  // caminho \t sha sincronizado \t tamanho \t mtime \t sha local
#define CLOUD_DEFAULT "https://lume-api-production-1838468f.up.railway.app"
#define SAVES_DIR     "/data/lume/saves"
#define STATES_DIR    "/data/lume/states"
#define MAX_FILE      (48u << 20)

static LumeNet base; static bool baseOk = false; static bool (*netInit)(void) = nullptr;
static char server[300] = CLOUD_DEFAULT, tok[1024] = "", email[200] = "";
static SDL_mutex* mtx = nullptr;

// ------------------------------------------------------------------ utilidades
static void trimCopy(char* out, int n, const char* s, const char* e) {
    while (s < e && (*s == ' ' || *s == '\t')) s++;
    while (e > s && (e[-1] == ' ' || e[-1] == '\t' || e[-1] == '\r')) e--;
    int k = 0; while (s < e && k < n - 1) out[k++] = *s++; out[k] = 0;
}
static char* readText(const char* path, size_t* lenOut, size_t max) {
    FILE* f = fopen(path, "rb"); if (!f) return nullptr;
    fseek(f, 0, SEEK_END); long n = ftell(f); fseek(f, 0, SEEK_SET);
    if (n < 0 || (size_t)n > max) { fclose(f); return nullptr; }
    char* b = (char*)malloc((size_t)n + 1); if (!b) { fclose(f); return nullptr; }
    size_t got = fread(b, 1, (size_t)n, f); fclose(f); b[got] = 0; if (lenOut) *lenOut = got; return b;
}
static bool writeFile(const char* path, const void* d, size_t n) {
    char tmp[900]; snprintf(tmp, sizeof tmp, "%s.tmp", path);
    FILE* f = fopen(tmp, "wb"); if (!f) return false;
    bool ok = fwrite(d, 1, n, f) == n; ok = fclose(f) == 0 && ok;
    if (ok) { remove(path); ok = rename(tmp, path) == 0; } else remove(tmp);
    return ok;
}
static void mkdirs(const char* path) {
    char t[600]; snprintf(t, sizeof t, "%s", path);
    for (char* p = t + 1; *p; p++) if (*p == '/') { *p = 0; sceKernelMkdir(t, 0777); *p = '/'; }
    sceKernelMkdir(t, 0777);
}
static void sha256Hex(const void* d, size_t n, char out[65]) {
    br_sha256_context c; br_sha256_init(&c); br_sha256_update(&c, d, n);
    unsigned char h[32]; br_sha256_out(&c, h);
    static const char* hx = "0123456789abcdef"; for (int i = 0; i < 32; i++) { out[i * 2] = hx[h[i] >> 4]; out[i * 2 + 1] = hx[h[i] & 15]; } out[64] = 0;
}
static void urlEnc(const char* s, char* out, int n) {
    static const char* hx = "0123456789ABCDEF"; int j = 0;
    for (; *s && j < n - 4; s++) { unsigned char c = (unsigned char)*s;
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || strchr("-_.~", c)) out[j++] = (char)c;
        else { out[j++] = '%'; out[j++] = hx[c >> 4]; out[j++] = hx[c & 15]; } }
    out[j] = 0;
}
// "chave":"valor" (JSON simples das respostas da API)
static bool jsonStr(const char* t, const char* key, char* out, int n) {
    char k[64]; snprintf(k, sizeof k, "\"%s\"", key); const char* p = t ? strstr(t, k) : nullptr; if (!p) return false;
    p = strchr(p + strlen(k), ':'); if (!p) return false; p++; while (*p == ' ') p++; if (*p != '"') return false; p++;
    int j = 0; while (*p && *p != '"' && j < n - 1) { if (*p == '\\' && p[1]) p++; out[j++] = *p++; } out[j] = 0; return true;
}
// nome de arquivo que a nuvem aceita (e que não é temporário nem cópia de conflito)
static bool nameOk(const char* s) {
    if (!s[0] || s[0] == '.' || strlen(s) > 200) return false;
    for (const unsigned char* p = (const unsigned char*)s; *p; p++) if (*p < 32 || strchr("\\/:*?\"<>|", *p)) return false;
    size_t n = strlen(s);
    if ((n > 4 && !strcasecmp(s + n - 4, ".tmp")) || (n > 4 && !strcasecmp(s + n - 4, ".bak"))) return false;
    return s[n - 1] != ' ';
}

// ------------------------------------------------------------------ conta
static void loadCfg() {
    size_t len = 0; char* t = readText(CLOUD_CFG, &len, 64 * 1024); if (!t) return;
    for (char* line = t; line && *line;) {
        char* nl = strchr(line, '\n'); char* end = nl ? nl : line + strlen(line); char* eq = (char*)memchr(line, '=', end - line);
        if (eq && line[0] != '#') {
            char k[32], v[1024]; trimCopy(k, sizeof k, line, eq); trimCopy(v, sizeof v, eq + 1, end);
            if (!strcmp(k, "servidor")) { if (v[0]) snprintf(server, sizeof server, "%s", v); }
            else if (!strcmp(k, "token")) snprintf(tok, sizeof tok, "%s", v);
            else if (!strcmp(k, "email")) snprintf(email, sizeof email, "%s", v);
        }
        line = nl ? nl + 1 : nullptr;
    }
    free(t);
    size_t n = strlen(server); while (n && server[n - 1] == '/') server[--n] = 0;
}
static void saveCfg() {
    char b[1600]; int n = snprintf(b, sizeof b, "# Conta Lume (nuvem de saves). Apague este arquivo para desconectar.\nservidor=%s\ntoken=%s\nemail=%s\n", server, tok, email);
    sceKernelMkdir("/data/lume-retro", 0777); writeFile(CLOUD_CFG, b, (size_t)n);
}
void lume_cloud_setup(const void* lumeNetBase, bool (*initFn)(void)) {
    base = *(const LumeNet*)lumeNetBase; baseOk = true; netInit = initFn;
    if (!mtx) mtx = SDL_CreateMutex();
    loadCfg();
    printf("[nuvem] %s\n", tok[0] ? "conta conectada" : "sem conta conectada");
}
int lume_cloud_linked(void) { return tok[0] != 0; }
const char* lume_cloud_email(void) { return email; }

// ------------------------------------------------------------------ HTTP
struct Mem { int timeoutMs; uint8_t* buf; size_t len, cap, max; int status; };   // timeoutMs PRIMEIRO (ver main.cpp)
static int memH(void* u, int st, long long) { ((Mem*)u)->status = st; return 0; }
static int memD(void* u, const unsigned char* b, size_t n) {
    Mem& m = *(Mem*)u; if (m.len + n + 1 > m.max) return 1;
    if (m.len + n + 1 > m.cap) { size_t nc = m.cap ? m.cap * 2 : 16384; while (nc < m.len + n + 1) nc *= 2; uint8_t* nb = (uint8_t*)realloc(m.buf, nc); if (!nb) return 1; m.buf = nb; m.cap = nc; }
    memcpy(m.buf + m.len, b, n); m.len += n; m.buf[m.len] = 0; return 0;
}
// Devolve o status HTTP (ou < 0 em erro de rede); a resposta 2xx fica em m.buf (liberar com free).
static int call(const char* method, const char* pathQ, const void* body, size_t blen, const char* ctype, const char* extra, Mem& m, char* why, int wl, bool withAuth = true) {
    memset(&m, 0, sizeof m); m.timeoutMs = 9000; m.max = MAX_FILE + 1024;
    char url[1600]; snprintf(url, sizeof url, "%s%s", server, pathQ);
    LumeNet n = base; n.user = &m; n.onHeaders = memH; n.onData = memD;
    char hdr[1600]; int k = 0; hdr[0] = 0;
    if (withAuth && tok[0]) k += snprintf(hdr + k, sizeof hdr - k, "Authorization: Bearer %s\r\n", tok);
    k += snprintf(hdr + k, sizeof hdr - k, "Accept: application/json, text/plain, */*\r\n%s", extra ? extra : "");
    n.extraHeaders = hdr;
    return lume_https_request(method, url, &n, body, blen, ctype, why, wl);
}

// 2026-12-09: sem relay. O Lume pede ao servidor só o Cookie da sessão do Archive (poucos bytes, guardado
// por 10 min) e baixa direto do archive.org. Nenhum byte do download passa pelo Railway.
static char arqCookie[1200]; static Uint32 arqCookieT = 0; static int arqCookieTem = 0;
static int archiveCookie(char* out, int n) {
    if (!mtx) return 0;
    SDL_LockMutex(mtx);
    bool fresco = arqCookieT && SDL_GetTicks() - arqCookieT < 10 * 60 * 1000;
    if (!fresco) {
        SDL_UnlockMutex(mtx);
        Mem m; char why[200] = ""; char h[1200] = ""; int ok = 0;
        int st = (netInit && !netInit()) ? -1 : call("GET", "/archive/cookie", nullptr, 0, nullptr, nullptr, m, why, sizeof why);
        if (st == 200 && m.buf) ok = lume_archive_cookie_hdr((const char*)m.buf, h, sizeof h);
        else printf("[nuvem] cookie do Archive: HTTP %d %s\n", st, why);
        free(m.buf);
        SDL_LockMutex(mtx); snprintf(arqCookie, sizeof arqCookie, "%s", h); arqCookieTem = ok; arqCookieT = SDL_GetTicks(); if (!arqCookieT) arqCookieT = 1;
    }
    int r = arqCookieTem; if (r) snprintf(out, n, "%s", arqCookie);
    SDL_UnlockMutex(mtx); return r;
}
int lume_cloud_archive_proxy(const char* original, char* url, int urlN, char* headers, int headersN) {
    if (!original || !url || urlN <= 0 || !tok[0]) return 0;
    const char* p = strstr(original, "://"); if (!p || strncasecmp(original, "https://", 8)) return 0;
    p += 3; char host[256]; int k = 0; while (p[k] && p[k] != '/' && p[k] != '?' && k < (int)sizeof(host) - 1) { host[k] = p[k]; k++; } host[k] = 0;
    for (int i = 0; host[i]; i++) if (host[i] >= 'A' && host[i] <= 'Z') host[i] = (char)(host[i] + 32);
    size_t hn = strlen(host); if (strcmp(host, "archive.org") && (hn < 12 || strcasecmp(host + hn - 12, ".archive.org"))) return 0;
    // direto do archive.org com o Cookie da sessão (lume_https só o manda para *.archive.org)
    char c[1200]; if (!headers || headersN <= 0 || !archiveCookie(c, sizeof c)) return 0;
    snprintf(url, urlN, "%s", original); snprintf(headers, headersN, "%s", c);
    return 1;
}

// ------------------------------------------------------------------ sincronização
struct Entry { char path[300]; char synced[65]; long long lsize; long long lmtime; char lsha[65]; char rsha[65]; long long rmtime; bool local, remote; };
struct EList { Entry* v; int n, cap; };
static Entry* findOrAdd(EList& L, const char* p) {
    for (int i = 0; i < L.n; i++) if (!strcmp(L.v[i].path, p)) return &L.v[i];
    if (L.n == L.cap) { L.cap = L.cap ? L.cap * 2 : 128; L.v = (Entry*)realloc(L.v, sizeof(Entry) * L.cap); }
    Entry& e = L.v[L.n++]; memset(&e, 0, sizeof e); snprintf(e.path, sizeof e.path, "%s", p); return &e;
}
// caminho na nuvem -> arquivo no PS4 ("" se não for deste PS4)
static bool localPathOf(const char* p, char* out, int n) {
    char a[300]; snprintf(a, sizeof a, "%s", p);
    char* s1 = strchr(a, '/'); if (!s1) return false; *s1++ = 0;
    if (!strcmp(a, "saves")) {
        char* s2 = strchr(s1, '/'); if (!s2) return false; *s2++ = 0;
        if (!nameOk(s1) || !nameOk(s2) || strchr(s2, '/')) return false;
        snprintf(out, n, SAVES_DIR "/%s/%s", s1, s2); return true;
    }
    if (!strcmp(a, "states")) {
        char* s2 = strchr(s1, '/'); if (!s2) return false; *s2++ = 0;
        if (strcmp(s1, "ps4")) return false; // estados de outro aparelho não abrem aqui
        char* s3 = strchr(s2, '/'); if (!s3) return false; *s3++ = 0;
        if (!nameOk(s2) || !nameOk(s3) || strchr(s3, '/')) return false;
        snprintf(out, n, STATES_DIR "/%s/%s", s2, s3); return true;
    }
    return false;
}
static void scanLocal(EList& L, const char* dir, const char* prefix) {
    DIR* d1 = opendir(dir); if (!d1) return; struct dirent* c;
    while ((c = readdir(d1)) != nullptr) {
        if (!nameOk(c->d_name)) continue;
        char cdir[400]; snprintf(cdir, sizeof cdir, "%s/%s", dir, c->d_name);
        DIR* d2 = opendir(cdir); if (!d2) continue; struct dirent* f;
        while ((f = readdir(d2)) != nullptr) {
            if (!nameOk(f->d_name)) continue;
            char full[700]; snprintf(full, sizeof full, "%s/%s", cdir, f->d_name);
            struct stat st; if (stat(full, &st) != 0 || !S_ISREG(st.st_mode) || st.st_size <= 0 || (unsigned long long)st.st_size > MAX_FILE) continue;
            char p[300]; snprintf(p, sizeof p, "%s/%s/%s", prefix, c->d_name, f->d_name);
            Entry* e = findOrAdd(L, p);
            // só recalcula o sha se o arquivo mudou desde a última vez
            if (!(e->lsha[0] && e->lsize == st.st_size && e->lmtime == (long long)st.st_mtime)) {
                size_t len = 0; char* data = readText(full, &len, MAX_FILE); if (!data) continue;
                sha256Hex(data, len, e->lsha); free(data);
            }
            e->lsize = st.st_size; e->lmtime = st.st_mtime; e->local = true;
        }
        closedir(d2);
    }
    closedir(d1);
}
static void loadState(EList& L) {
    size_t len = 0; char* t = readText(CLOUD_STATE, &len, 16u << 20); if (!t) return;
    for (char* line = strtok(t, "\n"); line; line = strtok(nullptr, "\n")) {
        char* f[5]; int n = 0; f[n++] = line; for (char* q = line; *q && n < 5; q++) if (*q == '\t') { *q = 0; f[n++] = q + 1; }
        if (n < 5) continue;
        Entry* e = findOrAdd(L, f[0]); snprintf(e->synced, sizeof e->synced, "%s", f[1]);
        e->lsize = atoll(f[2]); e->lmtime = atoll(f[3]); snprintf(e->lsha, sizeof e->lsha, "%s", f[4]);
    }
    free(t);
}
static void saveState(EList& L) {
    size_t cap = (size_t)L.n * 460 + 16; char* b = (char*)malloc(cap); size_t k = 0;
    for (int i = 0; i < L.n; i++) { const Entry& e = L.v[i]; if (!e.synced[0]) continue;
        k += (size_t)snprintf(b + k, cap - k, "%s\t%s\t%lld\t%lld\t%s\n", e.path, e.synced, e.local ? e.lsize : 0, e.local ? e.lmtime : 0, e.local ? e.lsha : ""); }
    writeFile(CLOUD_STATE, b, k); free(b);
}

static volatile int syncRunning = 0, syncDone = 0; static int syncQuiet = 1;
static char syncMsg[260] = ""; static uint32_t lastSyncAt = 0; static int lastUp = 0, lastDown = 0; static bool lastOk = false;
static int syncThread(void*) {
    int up = 0, down = 0, failed = 0; char why[200] = ""; char msg[260] = "";
    bool lost = false;
    if (netInit && !netInit()) snprintf(msg, sizeof msg, "Nuvem: a rede não iniciou");
    else {
        EList L = {nullptr, 0, 0}; loadState(L);
        scanLocal(L, SAVES_DIR, "saves"); scanLocal(L, STATES_DIR, "states/ps4");
        Mem m; int st = call("GET", "/saves?format=tsv", nullptr, 0, nullptr, nullptr, m, why, sizeof why);
        if (st == 401) { lost = true; snprintf(msg, sizeof msg, "A conta Lume foi desconectada deste aparelho. Conecte de novo em Ajustes."); free(m.buf); }
        else if (st != 200) { snprintf(msg, sizeof msg, "Nuvem: sem conexão (%s)", why[0] ? why : "servidor fora do ar"); free(m.buf); }
        else {
            for (char* line = m.buf ? strtok((char*)m.buf, "\n") : nullptr; line; line = strtok(nullptr, "\n")) {
                char* f[4]; int n = 0; f[n++] = line; for (char* q = line; *q && n < 4; q++) if (*q == '\t') { *q = 0; f[n++] = q + 1; }
                if (n < 4) continue;
                char lp[700]; if (!localPathOf(f[0], lp, sizeof lp)) continue; // estados de outros aparelhos
                Entry* e = findOrAdd(L, f[0]); e->remote = true; e->rmtime = atoll(f[2]); snprintf(e->rsha, sizeof e->rsha, "%s", f[3]);
            }
            free(m.buf);
            for (int i = 0; i < L.n; i++) {
                Entry& e = L.v[i]; char lp[700]; if (!localPathOf(e.path, lp, sizeof lp)) continue;
                if (!e.local && !e.remote) { e.synced[0] = 0; continue; }
                if (e.local && e.remote && !strcmp(e.lsha, e.rsha)) { snprintf(e.synced, sizeof e.synced, "%s", e.lsha); continue; }
                bool localChanged = e.local && strcmp(e.lsha, e.synced), remoteChanged = e.remote && strcmp(e.rsha, e.synced);
                int dir = 0; // 1 envia, 2 baixa
                if (e.local && !e.remote) dir = 1;
                else if (!e.local && e.remote) dir = 2;
                else if (localChanged && !remoteChanged) dir = 1;
                else if (!localChanged && remoteChanged) dir = 2;
                else dir = e.lmtime >= e.rmtime ? 1 : 2; // os dois mudaram: vence o mais novo
                bool conflict = e.local && e.remote && localChanged && remoteChanged;
                char enc[700], q[900]; urlEnc(e.path, enc, sizeof enc);
                if (dir == 1) {
                    size_t len = 0; char* data = readText(lp, &len, MAX_FILE); if (!data) { failed++; continue; }
                    char extra[120]; snprintf(extra, sizeof extra, "X-Lume-Base: %s\r\n", e.remote ? (e.synced[0] ? e.synced : e.rsha) : "none");
                    snprintf(q, sizeof q, "/saves/file?p=%s&mtime=%lld%s", enc, e.lmtime, conflict ? "&force=1" : "");
                    Mem r; int s = call("PUT", q, data, len, "application/octet-stream", extra, r, why, sizeof why); free(data); free(r.buf);
                    if (s == 200) { snprintf(e.synced, sizeof e.synced, "%s", e.lsha); up++; }
                    else { failed++; printf("[nuvem] enviar %s: %d %s\n", e.path, s, why); if (s == 401) { lost = true; break; } }
                } else {
                    snprintf(q, sizeof q, "/saves/file?p=%s", enc);
                    Mem r; int s = call("GET", q, nullptr, 0, nullptr, nullptr, r, why, sizeof why);
                    if (s == 200 && r.buf) {
                        char got[65]; sha256Hex(r.buf, r.len, got);
                        if (strcmp(got, e.rsha)) { failed++; free(r.buf); continue; } // veio corrompido: tenta da próxima vez
                        char d[700]; snprintf(d, sizeof d, "%s", lp); char* sl = strrchr(d, '/'); if (sl) { *sl = 0; mkdirs(d); }
                        if (e.local) { // guarda a versão do PS4 antes de trocar
                            char bak[760]; snprintf(bak, sizeof bak, "%s.ps4-%lld.bak", lp, (long long)time(nullptr)); rename(lp, bak);
                        }
                        if (writeFile(lp, r.buf, r.len)) {
                            struct stat sst; if (stat(lp, &sst) == 0) { e.lsize = sst.st_size; e.lmtime = sst.st_mtime; }
                            snprintf(e.lsha, sizeof e.lsha, "%s", got); snprintf(e.synced, sizeof e.synced, "%s", got); e.local = true; down++;
                        } else failed++;
                    } else { failed++; printf("[nuvem] baixar %s: %d %s\n", e.path, s, why); if (s == 401) { lost = true; free(r.buf); break; } }
                    free(r.buf);
                }
            }
            saveState(L);
            if (lost) snprintf(msg, sizeof msg, "A conta Lume foi desconectada deste aparelho. Conecte de novo em Ajustes.");
            else if (up || down || failed) {
                int k = snprintf(msg, sizeof msg, "Nuvem:");
                if (up) k += snprintf(msg + k, sizeof msg - k, " %d save%s enviado%s", up, up == 1 ? "" : "s", up == 1 ? "" : "s");
                if (down) k += snprintf(msg + k, sizeof msg - k, "%s %d baixado%s", up ? "," : "", down, down == 1 ? "" : "s");
                if (failed) snprintf(msg + k, sizeof msg - k, "%s %d com erro", (up || down) ? "," : "", failed);
            } else if (!syncQuiet) snprintf(msg, sizeof msg, "Nuvem: tudo em dia");
            lastOk = !failed;
        }
        free(L.v);
    }
    printf("[nuvem] sincronização: %d enviados, %d baixados, %d com erro %s\n", up, down, failed, msg);
    SDL_LockMutex(mtx);
    if (lost) { tok[0] = 0; email[0] = 0; saveCfg(); }
    snprintf(syncMsg, sizeof syncMsg, "%s", msg); lastSyncAt = SDL_GetTicks(); lastUp = up; lastDown = down;
    SDL_UnlockMutex(mtx);
    syncDone = 1; syncRunning = 0;
    return 0;
}
int lume_cloud_sync_start(int quiet) {
    if (!baseOk || !tok[0] || syncRunning) return 0;
    syncQuiet = quiet; syncRunning = 1; syncDone = 0;
    SDL_Thread* t = SDL_CreateThread(syncThread, "lume-nuvem", nullptr);
    if (!t) { syncRunning = 0; return 0; }
    SDL_DetachThread(t); return 1;
}
int lume_cloud_busy(void) { return syncRunning; }
int lume_cloud_poll(char* msg, int n) {
    if (!syncDone) return 0;
    syncDone = 0; SDL_LockMutex(mtx); snprintf(msg, n, "%s", syncMsg); SDL_UnlockMutex(mtx); return 1;
}
void lume_cloud_status(char* out, int n) {
    if (!tok[0]) { snprintf(out, n, "Conecte a conta primeiro"); return; }
    if (syncRunning) { snprintf(out, n, "Sincronizando\xE2\x80\xA6"); return; }
    if (!lastSyncAt) { snprintf(out, n, "Ainda não sincronizou"); return; }
    unsigned min = (SDL_GetTicks() - lastSyncAt) / 60000;
    if (!lastOk) snprintf(out, n, "Última tentativa com erro");
    else if (min < 1) snprintf(out, n, "Em dia (agora há pouco)");
    else snprintf(out, n, "Em dia (há %u min)", min);
}

// ------------------------------------------------------------------ conectar por código
static volatile int pairSt = 0, pairCancel = 0, pairRunning = 0;
static char pairCode[16], pairUrl[200], pairLink[300], pairPoll[80], pairMsg[200];
static uint8_t pairQr[177 * 177]; static int pairQrN = 0;
static int pairThread(void*) {
    char why[200] = "";
    if (netInit && !netInit()) { snprintf(pairMsg, sizeof pairMsg, "A rede não iniciou"); pairSt = -1; pairRunning = 0; return 0; }
#ifdef LUME_LINUX
    const char* req = "{\"name\":\"Bartop\"}";
#else
    const char* req = "{\"name\":\"PS4\"}";
#endif
    Mem m; int s = call("POST", "/device/start", req, strlen(req), "application/json", nullptr, m, why, sizeof why, false);
    if (s != 200 || !m.buf || !jsonStr((char*)m.buf, "code", pairCode, sizeof pairCode) || !jsonStr((char*)m.buf, "pollId", pairPoll, sizeof pairPoll)) {
        snprintf(pairMsg, sizeof pairMsg, "Não deu para falar com a nuvem (%s)", why[0] ? why : "tente de novo"); free(m.buf); pairSt = -1; pairRunning = 0; return 0;
    }
    jsonStr((char*)m.buf, "url", pairUrl, sizeof pairUrl); jsonStr((char*)m.buf, "link", pairLink, sizeof pairLink);
    free(m.buf);
    // QR code com o link (já com o código): a câmera do celular abre a página certa
    static uint8_t qrc[qrcodegen_BUFFER_LEN_MAX], tmp[qrcodegen_BUFFER_LEN_MAX];
    pairQrN = 0;
    if (qrcodegen_encodeText(pairLink[0] ? pairLink : pairUrl, tmp, qrc, qrcodegen_Ecc_MEDIUM, qrcodegen_VERSION_MIN, qrcodegen_VERSION_MAX, qrcodegen_Mask_AUTO, true)) {
        int n = qrcodegen_getSize(qrc); if (n <= 177) { for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) pairQr[y * n + x] = qrcodegen_getModule(qrc, x, y) ? 1 : 0; pairQrN = n; }
    }
    snprintf(pairMsg, sizeof pairMsg, "Aguardando você confirmar no celular ou no computador\xE2\x80\xA6");
    pairSt = 1;
    uint32_t t0 = SDL_GetTicks();
    while (!pairCancel && SDL_GetTicks() - t0 < 600000) {
        for (int i = 0; i < 30 && !pairCancel; i++) SDL_Delay(100); // ~3 s entre consultas
        if (pairCancel) break;
        char q[160]; snprintf(q, sizeof q, "/device/poll?id=%s", pairPoll);
        Mem r; int st = call("GET", q, nullptr, 0, nullptr, nullptr, r, why, sizeof why, false);
        if (st == 200 && r.buf) {
            char t[1024] = "", em[200] = "";
            if (jsonStr((char*)r.buf, "token", t, sizeof t) && t[0]) {
                jsonStr((char*)r.buf, "email", em, sizeof em);
                SDL_LockMutex(mtx); snprintf(tok, sizeof tok, "%s", t); snprintf(email, sizeof email, "%s", em); saveCfg(); SDL_UnlockMutex(mtx);
                snprintf(pairMsg, sizeof pairMsg, "Conectado: %s", em);
                free(r.buf); pairSt = 2; pairRunning = 0; return 0;
            }
        }
        free(r.buf);
        if (st == 410) break;
    }
    if (!pairCancel) { snprintf(pairMsg, sizeof pairMsg, "O código expirou. Tente de novo."); pairSt = -1; }
    pairRunning = 0;
    return 0;
}
int lume_cloud_pair_start(void) {
    if (!baseOk || pairRunning) return 0;
    pairSt = 0; pairCancel = 0; pairRunning = 1; pairCode[0] = pairUrl[0] = pairLink[0] = 0; pairQrN = 0;
    snprintf(pairMsg, sizeof pairMsg, "Pedindo um código\xE2\x80\xA6");
    SDL_Thread* t = SDL_CreateThread(pairThread, "lume-parear", nullptr);
    if (!t) { pairRunning = 0; return 0; }
    SDL_DetachThread(t); return 1;
}
int lume_cloud_pair_state(char* code, int cn, char* url, int un, uint8_t* qr, int* qrSize, char* status, int sn) {
    int s = pairSt;
    if (code) snprintf(code, cn, "%s", pairCode);
    if (url) snprintf(url, un, "%s", pairUrl);
    if (qr && qrSize) { *qrSize = pairQrN; if (pairQrN) memcpy(qr, pairQr, (size_t)pairQrN * pairQrN); }
    if (status) snprintf(status, sn, "%s", pairMsg);
    return s;
}
void lume_cloud_pair_cancel(void) { pairCancel = 1; }
void lume_cloud_unlink(void) {
    if (tok[0] && baseOk && (!netInit || netInit())) { char why[200]; Mem m; const char* b = "{}"; call("POST", "/devices/revoke", b, 2, "application/json", nullptr, m, why, sizeof why); free(m.buf); }
    SDL_LockMutex(mtx); tok[0] = 0; email[0] = 0; saveCfg(); SDL_UnlockMutex(mtx);
    remove(CLOUD_STATE); lastSyncAt = 0;
}

// ------------------------------------------------------------------ perfil (2.4.0)
// GET /profile traz apelido e avatar ("lume-gato"...); PUT /profile {"avatar": "..."} troca só o avatar (o
// servidor mantém os outros campos). Tudo numa thread curta: a interface nunca espera a rede.
static volatile int profRunning = 0, profFresh = 0;
static char profNick[64] = "", profAv[40] = "", profPut[40] = "";
static int profThread(void*) {
    char why[200] = "";
    if (netInit && !netInit()) { profRunning = 0; return 0; }
    if (profPut[0]) {
        char b[96]; snprintf(b, sizeof b, "{\"avatar\":\"%s\"}", profPut);
        Mem m; int s = call("PUT", "/profile", b, strlen(b), "application/json", nullptr, m, why, sizeof why);
        printf("[nuvem] perfil: avatar %s -> HTTP %d %s\n", profPut, s, why);
        free(m.buf); profPut[0] = 0;
    }
    Mem m; int s = call("GET", "/profile", nullptr, 0, nullptr, nullptr, m, why, sizeof why);
    if (s == 200 && m.buf) {
        char n[64] = "", a[40] = "";
        jsonStr((char*)m.buf, "nickname", n, sizeof n); jsonStr((char*)m.buf, "avatar", a, sizeof a);
        SDL_LockMutex(mtx); snprintf(profNick, sizeof profNick, "%s", n); snprintf(profAv, sizeof profAv, "%s", a); SDL_UnlockMutex(mtx);
        profFresh = 1;
    } else printf("[nuvem] perfil: HTTP %d %s\n", s, why);
    free(m.buf);
    profRunning = 0;
    return 0;
}
int lume_cloud_profile_refresh(const char* setAvatar) {
    if (!baseOk || !tok[0] || profRunning) return 0;
    snprintf(profPut, sizeof profPut, "%s", setAvatar ? setAvatar : "");
    profRunning = 1;
    SDL_Thread* t = SDL_CreateThread(profThread, "lume-perfil", nullptr);
    if (!t) { profRunning = 0; return 0; }
    SDL_DetachThread(t); return 1;
}
int lume_cloud_profile_get(char* nick, int nn, char* avatar, int an) {
    if (!tok[0]) { if (nick && nn) nick[0] = 0; if (avatar && an) avatar[0] = 0; return 0; }
    SDL_LockMutex(mtx);
    if (nick) snprintf(nick, nn, "%s", profNick); if (avatar) snprintf(avatar, an, "%s", profAv);
    SDL_UnlockMutex(mtx);
    int f = profFresh; profFresh = 0; return f;
}
int lume_cloud_profile_busy(void) { return profRunning; }

// ------------------------------------------------------------------ cópia para o pendrive
static int copyTree(const char* src, const char* dst, int depth) {
    DIR* d = opendir(src); if (!d) return 0; mkdirs(dst); int n = 0; struct dirent* e;
    while ((e = readdir(d)) != nullptr) {
        if (e->d_name[0] == '.') continue;
        char s[700], t[700]; snprintf(s, sizeof s, "%s/%s", src, e->d_name); snprintf(t, sizeof t, "%s/%s", dst, e->d_name);
        struct stat st; if (stat(s, &st) != 0) continue;
        if (S_ISDIR(st.st_mode)) { if (depth < 3) n += copyTree(s, t, depth + 1); continue; }
        size_t len = 0; char* data = readText(s, &len, 256u << 20); if (!data) continue;
        if (writeFile(t, data, len)) n++; free(data);
    }
    closedir(d); return n;
}
int lume_cloud_export_usb(char* msg, int n) {
    const char* usb = nullptr; struct stat st;
    static const char* USB[] = {"/mnt/usb0", "/mnt/usb1", "/mnt/usb2", "/mnt/usb3"};
    for (const char* u : USB) if (stat(u, &st) == 0 && S_ISDIR(st.st_mode)) { DIR* d = opendir(u); if (d) { closedir(d); usb = u; break; } }
    if (!usb) { snprintf(msg, n, "Nenhum pendrive encontrado. Ligue um pendrive (exFAT ou FAT32)."); return 0; }
    time_t now = time(nullptr); struct tm tmv; localtime_r(&now, &tmv);
    char dst[300]; snprintf(dst, sizeof dst, "%s/lume/backup-saves/%04d-%02d-%02d_%02d%02d", usb, tmv.tm_year + 1900, tmv.tm_mon + 1, tmv.tm_mday, tmv.tm_hour, tmv.tm_min);
    char a[340], b[340]; snprintf(a, sizeof a, "%s/saves", dst); snprintf(b, sizeof b, "%s/states", dst);
    int c = copyTree(SAVES_DIR, a, 0) + copyTree(STATES_DIR, b, 0);
    if (!c) { snprintf(msg, n, "Nenhum save para copiar ainda"); return 0; }
    snprintf(msg, n, "%d arquivo%s copiado%s para %s", c, c == 1 ? "" : "s", c == 1 ? "" : "s", dst + 5);
    printf("[nuvem] backup no pendrive: %d arquivos em %s\n", c, dst);
    return c;
}

// ------------------------------------------------------------------ lista da conta e capas (lume_lista.h)
int lume_cloud_conta(char* out, int n) {   // o id da conta vem dentro da sessão: funciona sem internet
    out[0] = 0; if (!mtx) return 0;
    char t[1024]; SDL_LockMutex(mtx); snprintf(t, sizeof t, "%s", tok); SDL_UnlockMutex(mtx);
    char j[800]; int k = 0; unsigned v = 0; int bits = 0;
    for (const char* p = t; *p && *p != '.' && k < (int)sizeof j - 1; p++) {
        int c = *p >= 'A' && *p <= 'Z' ? *p - 'A' : *p >= 'a' && *p <= 'z' ? *p - 'a' + 26 : *p >= '0' && *p <= '9' ? *p - '0' + 52 : *p == '-' || *p == '+' ? 62 : *p == '_' || *p == '/' ? 63 : -1;
        if (c < 0) break;
        v = v << 6 | (unsigned)c; bits += 6; if (bits >= 8) { bits -= 8; j[k++] = (char)(v >> bits & 255); }
    }
    j[k] = 0; return jsonStr(j, "sub", out, n) && out[0];
}
struct Fluxo { int timeoutMs; int (*recebe)(void*, const unsigned char*, size_t); void* u; };   // timeoutMs PRIMEIRO (ver main.cpp)
static int fluxoD(void* u, const unsigned char* b, size_t n) { Fluxo& f = *(Fluxo*)u; return f.recebe(f.u, b, n); }
int lume_cloud_baixar(const char* caminho, int comConta, const char* etag, int (*recebe)(void*, const unsigned char*, size_t), void* ru, char* why, int wl) {
    char w[200]; if (!why) { why = w; wl = sizeof w; } why[0] = 0;
    if (!baseOk || (netInit && !netInit())) return -1;
    char url[1600], hdr[1400]; int k = 0; hdr[0] = 0;
    if (caminho[0] != '/') return -1;   // só o servidor da conta: a sessão nunca vai para outro endereço
    snprintf(url, sizeof url, "%s%s", server, caminho);
    if (comConta) {
        SDL_LockMutex(mtx); bool tem = tok[0] != 0; if (tem) k += snprintf(hdr, sizeof hdr, "Authorization: Bearer %s\r\n", tok); SDL_UnlockMutex(mtx);
        if (!tem) return 401;
    }
    if (etag && *etag) snprintf(hdr + k, sizeof hdr - k, "If-None-Match: %s\r\n", etag);
    Fluxo f = {9000, recebe, ru}; LumeNet n = base; n.user = &f; n.onHeaders = nullptr; n.onData = fluxoD; n.extraHeaders = hdr;
    return lume_https_request("GET", url, &n, nullptr, 0, nullptr, why, wl);   // corpo cortado no meio volta < 0
}

// ------------------------------------------------------------------ pedido genérico (Comunidade)
// Chamar de uma thread (bloqueia). json != nullptr manda o corpo como application/json. *resp (texto, terminado
// em 0) fica com o corpo da resposta 2xx (o lume_https não entrega corpo de erro); liberar com free.
int lume_cloud_api(const char* method, const char* pathQ, const char* json, char** resp, int* respLen, char* why, int wl) {
    if (resp) *resp = nullptr; if (respLen) *respLen = 0;
    if (!baseOk || !tok[0]) { if (why && wl) snprintf(why, wl, "sem conta"); return 401; }
    if (netInit && !netInit()) { if (why && wl) snprintf(why, wl, "sem rede"); return -1; }
    Mem m; int s = call(method, pathQ, json, json ? strlen(json) : 0, json ? "application/json" : nullptr, nullptr, m, why, wl);
    if (resp) *resp = (char*)m.buf; else free(m.buf);
    if (respLen) *respLen = (int)m.len;
    return s;
}
