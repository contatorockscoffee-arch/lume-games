// Lume no Linux: implementação das funções do PS4 declaradas em orbis/orbis_compat.h.
//   kernel  -> POSIX (mkdir, usleep, dlopen para os cores dos emuladores)
//   rede    -> getaddrinfo; HTTP -> libcurl numa thread por pedido, lido aos pedaços como no sceHttp
//   controle-> SDL GameController (até 4) + teclado no jogador 1
//   som     -> ALSA, dispositivo "default" (que o lume-audio aponta para a P2 ou o HDMI)
//   PKG, teclado do sistema e abrir outro app -> não existem no Linux: devolvem erro e o Lume avisa.
#include "orbis/orbis_compat.h"
#include "lume_linux_modulos.h"  // emuladores: abrir, achar funções e tirar da memória
#include "lume_linux_remoto.h"   // lume-botao: controle pela rede para os testes
#include "lume_remoto.h"          // acesso remoto: controle e som do Lume do computador
#include "lume_direcional.h"      // posição dos direcionais

#include <SDL2/SDL.h>
#include <alsa/asoundlib.h>
#include <curl/curl.h>
#include <dirent.h>
#include <dlfcn.h>
#include <errno.h>
#include <netdb.h>
#include <arpa/inet.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>

#include <condition_variable>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#define ERR_NOT_SUPPORTED ((int)0x80020000)   // "não existe no Linux"
#define ERR_FAIL          ((int)0x80020001)

// ================================================================ kernel
extern "C" int sceKernelMkdir(const char* path, int mode) { return mkdir(path, (mode_t)mode) == 0 ? 0 : -errno; }
extern "C" int sceKernelUsleep(unsigned int us) { usleep(us); return 0; }
extern "C" int sceKernelGettimeofday(OrbisKernelTimeval* tv) {
    struct timeval t; if (gettimeofday(&t, nullptr) != 0) return ERR_FAIL;
    tv->tv_sec = t.tv_sec; tv->tv_usec = t.tv_usec; return 0;
}
static uint64_t monoUs() { struct timespec ts; clock_gettime(CLOCK_MONOTONIC, &ts); return (uint64_t)ts.tv_sec * 1000000u + (uint64_t)ts.tv_nsec / 1000u; }
static const uint64_t startUs = monoUs();
extern "C" uint64_t sceKernelGetProcessTime(void) { return monoUs() - startUs; }

// Cores dos emuladores (lume_linux_modulos.h)
extern "C" int sceKernelLoadStartModule(const char* path, size_t, const void*, uint32_t, void*, int* res) {
    int h = lume_mod_abrir(path); if (h < 0) return ERR_FAIL;
    if (res) *res = 0;
    return h;
}
extern "C" int sceKernelStopUnloadModule(int handle, size_t, const void*, uint32_t, void*, int* res) { if (res) *res = 0; return lume_mod_fechar(handle) == 0 ? 0 : ERR_FAIL; }
extern "C" int sceKernelDlsym(int handle, const char* symbol, void** addr) {
    void* p = addr ? lume_mod_funcao(handle, symbol) : nullptr;
    if (!p) return ERR_FAIL;
    *addr = p; return 0;
}
extern "C" int sceKernelGetModuleList(OrbisKernelModule*, size_t, size_t* count) { if (count) *count = 0; return ERR_NOT_SUPPORTED; }
extern "C" int sceKernelGetModuleInfo(OrbisKernelModule, OrbisKernelModuleInfo*) { return ERR_NOT_SUPPORTED; }

// Temperatura em °C pelo hwmon: processador (coretemp/k10temp) e placa de vídeo (nouveau/amdgpu/radeon).
static int hwmonTemp(const char* const names[], int* temp) {
    DIR* d = opendir("/sys/class/hwmon"); if (!d) return ERR_NOT_SUPPORTED;
    int found = ERR_NOT_SUPPORTED; struct dirent* e;
    while ((e = readdir(d)) && found != 0) {
        if (e->d_name[0] == '.') continue;
        char p[300], name[64] = ""; snprintf(p, sizeof p, "/sys/class/hwmon/%s/name", e->d_name);
        FILE* f = fopen(p, "r"); if (!f) continue;
        if (!fgets(name, sizeof name, f)) name[0] = 0;
        fclose(f); name[strcspn(name, "\n")] = 0;
        bool want = false; for (int i = 0; names[i]; i++) if (!strcmp(name, names[i])) want = true;
        if (!want) continue;
        snprintf(p, sizeof p, "/sys/class/hwmon/%s/temp1_input", e->d_name);
        f = fopen(p, "r"); if (!f) continue;
        long mc = 0; if (fscanf(f, "%ld", &mc) == 1) { *temp = (int)(mc / 1000); found = 0; }
        fclose(f);
    }
    closedir(d); return found;
}
extern "C" int sceKernelGetCpuTemperature(int* temp) { static const char* const n[] = {"coretemp", "k10temp", nullptr}; return hwmonTemp(n, temp); }
extern "C" int sceKernelGetSocSensorTemperature(int, int* temp) { static const char* const n[] = {"nouveau", "amdgpu", "radeon", nullptr}; return hwmonTemp(n, temp); }

extern "C" pthread_t scePthreadSelf(void) { return pthread_self(); }
// Prioridades do PS4 (256..767) não têm equivalente sem root: o Linux decide sozinho.
extern "C" int scePthreadGetprio(pthread_t, int* prio) { if (prio) *prio = 700; return 0; }
extern "C" int scePthreadSetprio(pthread_t, int) { return 0; }

extern "C" int sceSysmoduleLoadModuleInternal(uint32_t) { return 0; }
extern "C" int sceSysmoduleLoadModule(uint16_t) { return 0; }

// ================================================================ rede
extern "C" int sceNetInit(void) { return 0; }
extern "C" int sceNetPoolCreate(const char*, int, int) { return 1; }
extern "C" int sceSslInit(size_t) { return 1; }
extern "C" int sceNetResolverCreate(const char*, int, int) { return 1; }
extern "C" int sceNetResolverDestroy(int) { return 0; }
extern "C" int sceNetResolverStartNtoa(int, const char* host, OrbisNetInAddr* addr, int, int, int) {
    struct addrinfo hints; memset(&hints, 0, sizeof hints); hints.ai_family = AF_INET; hints.ai_socktype = SOCK_STREAM;
    struct addrinfo* res = nullptr;
    if (getaddrinfo(host, nullptr, &hints, &res) != 0 || !res) return ERR_FAIL;
    addr->s_addr = ((struct sockaddr_in*)res->ai_addr)->sin_addr.s_addr;
    freeaddrinfo(res); return 0;
}

// ================================================================ HTTP (libcurl)
// Cada pedido roda curl_easy_perform numa thread própria. SendRequest espera os cabeçalhos da resposta
// final; ReadData entrega o corpo aos pedaços, como o sceHttpReadData (0 = acabou, < 0 = erro).
struct HttpTpl { std::string ua; long connectMs = 30000; bool redirect = false; };
struct HttpConn { int tpl; };
struct HttpReq {
    int conn = 0; std::string url; curl_slist* headers = nullptr;
    std::thread th; std::mutex m; std::condition_variable cv;
    std::string body; size_t bodyPos = 0;          // o que chegou e ainda não foi lido
    std::string hdrText; bool headersDone = false, finished = false, aborted = false;
    CURLcode result = CURLE_OK; long status = 0; long long contentLen = -1;
    CURL* curl = nullptr;
};
static std::mutex httpMtx;
static std::vector<HttpTpl*> tpls; static std::vector<HttpConn*> conns; static std::vector<HttpReq*> reqs;
template <class T> static int addObj(std::vector<T*>& v, T* o) { std::lock_guard<std::mutex> g(httpMtx); v.push_back(o); return (int)v.size(); }
template <class T> static T* getObj(std::vector<T*>& v, int id) { std::lock_guard<std::mutex> g(httpMtx); return (id >= 1 && (size_t)id <= v.size()) ? v[id - 1] : nullptr; }
template <class T> static void delObj(std::vector<T*>& v, int id) { std::lock_guard<std::mutex> g(httpMtx); if (id >= 1 && (size_t)id <= v.size()) { delete v[id - 1]; v[id - 1] = nullptr; } }

#define HTTP_MAX_BUFFER (4u << 20)   // 4 MB à frente da leitura: segura o download (Range continua valendo)

static size_t onHeader(char* data, size_t size, size_t n, void* user) {
    HttpReq* r = (HttpReq*)user; size_t len = size * n;
    std::unique_lock<std::mutex> l(r->m);
    if (len >= 5 && !strncmp(data, "HTTP/", 5)) { r->hdrText.clear(); r->contentLen = -1; }   // começa uma resposta (redirecionamentos têm várias)
    r->hdrText.append(data, len);
    if (len >= 15 && !strncasecmp(data, "content-length:", 15)) r->contentLen = atoll(data + 15);
    if (len <= 2 && (data[0] == '\r' || data[0] == '\n')) {   // fim dos cabeçalhos desta resposta
        long st = 0; curl_easy_getinfo(r->curl, CURLINFO_RESPONSE_CODE, &st);
        HttpTpl* t = nullptr; HttpConn* c = getObj(conns, r->conn); if (c) t = getObj(tpls, c->tpl);
        bool willFollow = t && t->redirect && st >= 300 && st < 400 && strcasestr(r->hdrText.c_str(), "\nlocation:");
        if (!willFollow && st >= 200) { r->status = st; r->headersDone = true; r->cv.notify_all(); }
    }
    return len;
}
static size_t onBody(char* data, size_t size, size_t n, void* user) {
    HttpReq* r = (HttpReq*)user; size_t len = size * n;
    std::unique_lock<std::mutex> l(r->m);
    r->cv.wait(l, [&] { return r->aborted || r->body.size() - r->bodyPos < HTTP_MAX_BUFFER; });
    if (r->aborted) return 0;                                   // curl para com CURLE_WRITE_ERROR
    if (r->bodyPos > (1u << 20)) { r->body.erase(0, r->bodyPos); r->bodyPos = 0; }
    r->body.append(data, len); r->cv.notify_all();
    return len;
}
static int onProgress(void* user, curl_off_t, curl_off_t, curl_off_t, curl_off_t) {
    HttpReq* r = (HttpReq*)user; std::lock_guard<std::mutex> l(r->m); return r->aborted ? 1 : 0;
}

extern "C" int sceHttpInit(int, int, size_t) { static bool once = false; if (!once) { curl_global_init(CURL_GLOBAL_DEFAULT); once = true; } return 1; }
extern "C" int sceHttpCreateTemplate(int, const char* ua, int, int) { HttpTpl* t = new HttpTpl; t->ua = ua ? ua : ""; return addObj(tpls, t); }
extern "C" int sceHttpsSetSslCallback(int, OrbisHttpsCallback, void*) { return 0; }   // o Linux confere o certificado (ca-certificates)
extern "C" int sceHttpSetConnectTimeOut(int id, uint32_t usec) { HttpTpl* t = getObj(tpls, id); if (t) t->connectMs = usec / 1000; return 0; }
extern "C" int sceHttpSetResolveTimeOut(int, uint32_t) { return 0; }
extern "C" int sceHttpSetAutoRedirect(int id, int enable) { HttpTpl* t = getObj(tpls, id); if (t) t->redirect = enable != 0; return 0; }
extern "C" int sceHttpCreateConnectionWithURL(int tpl, const char*, bool) { if (!getObj(tpls, tpl)) return ERR_FAIL; HttpConn* c = new HttpConn; c->tpl = tpl; return addObj(conns, c); }
extern "C" int sceHttpCreateRequestWithURL(int conn, int, const char* url, uint64_t) {
    if (!getObj(conns, conn) || !url) return ERR_FAIL;
    HttpReq* r = new HttpReq; r->conn = conn; r->url = url; return addObj(reqs, r);
}
extern "C" int sceHttpAddRequestHeader(int req, const char* name, const char* value, uint32_t) {
    HttpReq* r = getObj(reqs, req); if (!r) return ERR_FAIL;
    std::string h = std::string(name) + ": " + value; r->headers = curl_slist_append(r->headers, h.c_str()); return 0;
}
extern "C" int sceHttpSendRequest(int req, const void*, size_t) {
    HttpReq* r = getObj(reqs, req); if (!r || r->curl) return ERR_FAIL;
    HttpConn* c = getObj(conns, r->conn); HttpTpl* t = c ? getObj(tpls, c->tpl) : nullptr; if (!t) return ERR_FAIL;
    CURL* cu = curl_easy_init(); if (!cu) return ERR_FAIL;
    r->curl = cu;
    curl_easy_setopt(cu, CURLOPT_URL, r->url.c_str());
    curl_easy_setopt(cu, CURLOPT_USERAGENT, t->ua.c_str());
    curl_easy_setopt(cu, CURLOPT_HTTPHEADER, r->headers);
    curl_easy_setopt(cu, CURLOPT_FOLLOWLOCATION, t->redirect ? 1L : 0L);
    curl_easy_setopt(cu, CURLOPT_MAXREDIRS, 10L);
    curl_easy_setopt(cu, CURLOPT_CONNECTTIMEOUT_MS, t->connectMs);
    curl_easy_setopt(cu, CURLOPT_LOW_SPEED_LIMIT, 1L);        // 60 s sem receber nada = conexão caída
    curl_easy_setopt(cu, CURLOPT_LOW_SPEED_TIME, 60L);
    curl_easy_setopt(cu, CURLOPT_NOSIGNAL, 1L);
    curl_easy_setopt(cu, CURLOPT_HEADERFUNCTION, onHeader); curl_easy_setopt(cu, CURLOPT_HEADERDATA, r);
    curl_easy_setopt(cu, CURLOPT_WRITEFUNCTION, onBody);    curl_easy_setopt(cu, CURLOPT_WRITEDATA, r);
    curl_easy_setopt(cu, CURLOPT_XFERINFOFUNCTION, onProgress); curl_easy_setopt(cu, CURLOPT_XFERINFODATA, r);
    curl_easy_setopt(cu, CURLOPT_NOPROGRESS, 0L);
    r->th = std::thread([r] {
        CURLcode rc = curl_easy_perform(r->curl);
        std::lock_guard<std::mutex> l(r->m);
        r->result = rc; r->finished = true;
        if (!r->headersDone && rc == CURLE_OK) { curl_easy_getinfo(r->curl, CURLINFO_RESPONSE_CODE, &r->status); r->headersDone = r->status > 0; }
        r->cv.notify_all();
    });
    std::unique_lock<std::mutex> l(r->m);
    r->cv.wait(l, [&] { return r->headersDone || r->finished; });
    if (!r->headersDone) { printf("[linux] http %s: %s\n", r->url.c_str(), curl_easy_strerror(r->result)); return ERR_FAIL; }
    return 0;
}
extern "C" int sceHttpGetStatusCode(int req, int32_t* status) {
    HttpReq* r = getObj(reqs, req); if (!r) return ERR_FAIL;
    std::lock_guard<std::mutex> l(r->m); if (!r->headersDone) return ERR_FAIL;
    *status = (int32_t)r->status; return 0;
}
extern "C" int sceHttpGetResponseContentLength(int req, int32_t* type, size_t* length) {
    HttpReq* r = getObj(reqs, req); if (!r) return ERR_FAIL;
    std::lock_guard<std::mutex> l(r->m);
    if (r->contentLen < 0) { *type = 1; *length = 0; } else { *type = ORBIS_HTTP_CONTENTLEN_EXIST; *length = (size_t)r->contentLen; }
    return 0;
}
extern "C" int sceHttpGetAllResponseHeaders(int req, char** header, size_t* size) {
    HttpReq* r = getObj(reqs, req); if (!r) return ERR_FAIL;
    std::lock_guard<std::mutex> l(r->m);
    *header = (char*)r->hdrText.c_str(); *size = r->hdrText.size(); return 0;   // vale até o pedido ser apagado
}
extern "C" int sceHttpReadData(int req, void* data, uint32_t size) {
    HttpReq* r = getObj(reqs, req); if (!r) return ERR_FAIL;
    std::unique_lock<std::mutex> l(r->m);
    r->cv.wait(l, [&] { return r->aborted || r->finished || r->body.size() > r->bodyPos; });
    size_t avail = r->body.size() - r->bodyPos;
    if (avail) {
        size_t n = avail < size ? avail : size;
        memcpy(data, r->body.data() + r->bodyPos, n); r->bodyPos += n; r->cv.notify_all();
        return (int)n;
    }
    if (r->aborted) return ERR_FAIL;
    return r->result == CURLE_OK ? 0 : ERR_FAIL;
}
extern "C" int sceHttpAbortRequest(int req) {
    HttpReq* r = getObj(reqs, req); if (!r) return ERR_FAIL;
    std::lock_guard<std::mutex> l(r->m); r->aborted = true; r->cv.notify_all(); return 0;
}
extern "C" int sceHttpDeleteRequest(int req) {
    HttpReq* r = getObj(reqs, req); if (!r) return ERR_FAIL;
    { std::lock_guard<std::mutex> l(r->m); r->aborted = true; r->cv.notify_all(); }
    if (r->th.joinable()) r->th.join();
    if (r->curl) curl_easy_cleanup(r->curl);
    curl_slist_free_all(r->headers);
    delObj(reqs, req); return 0;
}
extern "C" int sceHttpDeleteConnection(int conn) { delObj(conns, conn); return 0; }
extern "C" int sceHttpDeleteTemplate(int tpl) { delObj(tpls, tpl); return 0; }

// ================================================================ controle
#include "lume_linux_principal.h"
// Usuário 1 = primeiro controle + teclado; usuários 2..8 = demais controles (como os usuários logados do PS4).
#define NCTL ORBIS_USER_SERVICE_MAX_LOGIN_USERS
static SDL_GameController* ctl[NCTL];
static uint32_t lastScan = 0;
static SDL_threadID padThread = 0;   // thread principal (a que abriu os controles)
static void scanControllers() {
    uint32_t now = SDL_GetTicks();
    if (lastScan && now - lastScan < 1000) return;
    lastScan = now;
    for (int s = 0; s < NCTL; s++) if (ctl[s] && !SDL_GameControllerGetAttached(ctl[s])) { SDL_GameControllerClose(ctl[s]); ctl[s] = nullptr; printf("[linux] controle %d saiu\n", s + 1); }
    if (int de = lume_linux_principal((void**)ctl, NCTL)) printf("[linux] controle %d agora é o 1\n", de + 1);
    for (int i = 0; i < SDL_NumJoysticks(); i++) {
        if (!SDL_IsGameController(i)) continue;
        SDL_JoystickID id = SDL_JoystickGetDeviceInstanceID(i); bool open = false;
        for (int s = 0; s < NCTL; s++) if (ctl[s] && SDL_JoystickInstanceID(SDL_GameControllerGetJoystick(ctl[s])) == id) open = true;
        if (open) continue;
        for (int s = 0; s < NCTL; s++) if (!ctl[s]) { ctl[s] = SDL_GameControllerOpen(i); if (ctl[s]) printf("[linux] controle %d: %s\n", s + 1, SDL_GameControllerName(ctl[s])); break; }
    }
}
extern "C" int scePadInit(void) {
    if (SDL_InitSubSystem(SDL_INIT_GAMECONTROLLER) != 0) { printf("[linux] SDL controles: %s\n", SDL_GetError()); return ERR_FAIL; }
    padThread = SDL_ThreadID();
    scanControllers(); return 0;
}
extern "C" int scePadOpen(int userId, int, int, const void*) { return (userId >= 1 && userId <= NCTL) ? userId : ERR_FAIL; }
extern "C" int scePadReadState(int handle, OrbisPadData* d) {
    if (handle < 1 || handle > NCTL) return ERR_FAIL;
    // O SDL só atualiza controle e teclado quando alguém recolhe os eventos, e só a thread principal pode. O menu de pausa
    // lê o controle sem passar pelo laço da interface: sem isto ele abria e não obedecia mais a nenhum botão.
    if (SDL_ThreadID() == padThread) SDL_PumpEvents();
    scanControllers();
    memset(d, 0, sizeof *d);
    d->leftStick.x = d->leftStick.y = d->rightStick.x = d->rightStick.y = 128;
    SDL_GameController* c = ctl[handle - 1];
    if (c) {
        static const struct { SDL_GameControllerButton b; uint32_t m; } MAP[] = {
            {SDL_CONTROLLER_BUTTON_A, ORBIS_PAD_BUTTON_CROSS}, {SDL_CONTROLLER_BUTTON_B, ORBIS_PAD_BUTTON_CIRCLE},
            {SDL_CONTROLLER_BUTTON_X, ORBIS_PAD_BUTTON_SQUARE}, {SDL_CONTROLLER_BUTTON_Y, ORBIS_PAD_BUTTON_TRIANGLE},
            {SDL_CONTROLLER_BUTTON_LEFTSHOULDER, ORBIS_PAD_BUTTON_L1}, {SDL_CONTROLLER_BUTTON_RIGHTSHOULDER, ORBIS_PAD_BUTTON_R1},
            {SDL_CONTROLLER_BUTTON_LEFTSTICK, ORBIS_PAD_BUTTON_L3}, {SDL_CONTROLLER_BUTTON_RIGHTSTICK, ORBIS_PAD_BUTTON_R3},
            {SDL_CONTROLLER_BUTTON_START, ORBIS_PAD_BUTTON_OPTIONS}, {SDL_CONTROLLER_BUTTON_BACK, ORBIS_PAD_BUTTON_TOUCH_PAD},
            {SDL_CONTROLLER_BUTTON_DPAD_UP, ORBIS_PAD_BUTTON_UP}, {SDL_CONTROLLER_BUTTON_DPAD_DOWN, ORBIS_PAD_BUTTON_DOWN},
            {SDL_CONTROLLER_BUTTON_DPAD_LEFT, ORBIS_PAD_BUTTON_LEFT}, {SDL_CONTROLLER_BUTTON_DPAD_RIGHT, ORBIS_PAD_BUTTON_RIGHT}};
        for (unsigned i = 0; i < sizeof MAP / sizeof MAP[0]; i++) if (SDL_GameControllerGetButton(c, MAP[i].b)) d->buttons |= MAP[i].m;
        const int16_t eixos[4] = {SDL_GameControllerGetAxis(c, SDL_CONTROLLER_AXIS_LEFTX), SDL_GameControllerGetAxis(c, SDL_CONTROLLER_AXIS_LEFTY),
                                  SDL_GameControllerGetAxis(c, SDL_CONTROLLER_AXIS_RIGHTX), SDL_GameControllerGetAxis(c, SDL_CONTROLLER_AXIS_RIGHTY)};
        uint8_t pos[4]; lume_direcionais(eixos, pos);
        d->leftStick.x = pos[0]; d->leftStick.y = pos[1]; d->rightStick.x = pos[2]; d->rightStick.y = pos[3];
        d->analogButtons.l2 = (uint8_t)(SDL_GameControllerGetAxis(c, SDL_CONTROLLER_AXIS_TRIGGERLEFT) >> 7);
        d->analogButtons.r2 = (uint8_t)(SDL_GameControllerGetAxis(c, SDL_CONTROLLER_AXIS_TRIGGERRIGHT) >> 7);
        if (d->analogButtons.l2 > 64) d->buttons |= ORBIS_PAD_BUTTON_L2;
        if (d->analogButtons.r2 > 64) d->buttons |= ORBIS_PAD_BUTTON_R2;
        d->connected = true;
    }
    if (handle == 1) {   // teclado: setas, Enter/Z = Cruz, Esc/X = Bola, A = Quadrado, S = Triângulo, Q/W = L1/R1, 1/2 = L2/R2, Tab = Options, F1 = touchpad
        const Uint8* k = SDL_GetKeyboardState(nullptr);
        static const struct { SDL_Scancode s; uint32_t m; } KEYS[] = {
            {SDL_SCANCODE_UP, ORBIS_PAD_BUTTON_UP}, {SDL_SCANCODE_DOWN, ORBIS_PAD_BUTTON_DOWN}, {SDL_SCANCODE_LEFT, ORBIS_PAD_BUTTON_LEFT}, {SDL_SCANCODE_RIGHT, ORBIS_PAD_BUTTON_RIGHT},
            {SDL_SCANCODE_RETURN, ORBIS_PAD_BUTTON_CROSS}, {SDL_SCANCODE_Z, ORBIS_PAD_BUTTON_CROSS}, {SDL_SCANCODE_ESCAPE, ORBIS_PAD_BUTTON_CIRCLE}, {SDL_SCANCODE_X, ORBIS_PAD_BUTTON_CIRCLE},
            {SDL_SCANCODE_A, ORBIS_PAD_BUTTON_SQUARE}, {SDL_SCANCODE_S, ORBIS_PAD_BUTTON_TRIANGLE}, {SDL_SCANCODE_Q, ORBIS_PAD_BUTTON_L1}, {SDL_SCANCODE_W, ORBIS_PAD_BUTTON_R1},
            {SDL_SCANCODE_1, ORBIS_PAD_BUTTON_L2}, {SDL_SCANCODE_2, ORBIS_PAD_BUTTON_R2}, {SDL_SCANCODE_TAB, ORBIS_PAD_BUTTON_OPTIONS}, {SDL_SCANCODE_F1, ORBIS_PAD_BUTTON_TOUCH_PAD}};
        if (k) for (unsigned i = 0; i < sizeof KEYS / sizeof KEYS[0]; i++) if (k[KEYS[i].s]) d->buttons |= KEYS[i].m;
        d->buttons |= lume_linux_botoes_remotos(1);   // lume-botao (testes pela rede)
        if (lume_remoto_ativo()) {   // quem está no computador joga junto, no controle 1
            uint8_t r[4]; d->buttons |= lume_remoto_controle(r);
            if (r[0] != 128 || r[1] != 128) { d->leftStick.x = r[0]; d->leftStick.y = r[1]; }
            if (r[2] != 128 || r[3] != 128) { d->rightStick.x = r[2]; d->rightStick.y = r[3]; }
        }
        if (d->buttons & ORBIS_PAD_BUTTON_L2) d->analogButtons.l2 = 255;
        if (d->buttons & ORBIS_PAD_BUTTON_R2) d->analogButtons.r2 = 255;
        d->connected = true;
    } else if (lume_linux_controle_simulado(handle)) {   // lume-botao jogadores N
        d->buttons |= lume_linux_botoes_remotos(handle); d->connected = true;
    }
    return 0;
}
extern "C" int sceUserServiceInitialize(OrbisUserServiceInitializeParams*) { return 0; }
extern "C" int sceUserServiceGetInitialUser(int32_t* user) { *user = 1; return 0; }
extern "C" int sceUserServiceGetLoginUserIdList(OrbisUserServiceLoginUserIdList* list) {
    scanControllers();
    for (int i = 0; i < ORBIS_USER_SERVICE_MAX_LOGIN_USERS; i++) list->userId[i] = (i == 0 || ctl[i] || lume_linux_controle_simulado(i + 1)) ? i + 1 : ORBIS_USER_SERVICE_USER_ID_INVALID;
    return 0;
}

// ================================================================ som (ALSA)
// O asound.conf do lume-audio usa a placa direto (hw:, sem misturador): só um abre por vez, o jogo ou os sons do menu
// (lume_som_menu.h). Quem chega com a saída em uso recebe erro, como no próprio ALSA, e nunca divide o mesmo pcm.
static snd_pcm_t* pcm = nullptr; static uint32_t pcmFrames = 256, pcmHz = 48000; static bool pcmEmUso = false;
static int pcmLiberar(int r) { __atomic_clear(&pcmEmUso, __ATOMIC_RELEASE); return r; }
extern "C" int sceAudioOutInit(void) { return 0; }
extern "C" int sceAudioOutOpen(int, int, int, uint32_t len, uint32_t freq, uint32_t) {
    if (__atomic_test_and_set(&pcmEmUso, __ATOMIC_ACQUIRE)) return ERR_FAIL;
    int r = snd_pcm_open(&pcm, "default", SND_PCM_STREAM_PLAYBACK, 0);
    if (r < 0) { printf("[linux] som: %s\n", snd_strerror(r)); pcm = nullptr; return pcmLiberar(ERR_FAIL); }
    // ~4 blocos de fila no hardware (21 ms a 48 kHz): o ritmo continua vindo do sceAudioOutOutput, que bloqueia
    r = snd_pcm_set_params(pcm, SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 2, freq, 1, (unsigned)((uint64_t)len * 4 * 1000000 / freq));
    if (r < 0) { printf("[linux] som: %s\n", snd_strerror(r)); snd_pcm_close(pcm); pcm = nullptr; return pcmLiberar(ERR_FAIL); }
    pcmFrames = len; pcmHz = freq; return 1;
}
extern "C" int sceAudioOutOutput(int handle, const void* buf) {
    if (handle != 1 || !pcm || !buf) return ERR_FAIL;
    const int16_t* p = (const int16_t*)buf; snd_pcm_uframes_t left = pcmFrames;
    lume_remoto_som(p, (int)pcmFrames, pcmHz);
    while (left) {
        snd_pcm_sframes_t n = snd_pcm_writei(pcm, p, left);
        if (n < 0) { if (snd_pcm_recover(pcm, (int)n, 1) < 0) return ERR_FAIL; continue; }   // fila secou: recomeça
        p += n * 2; left -= (snd_pcm_uframes_t)n;
    }
    return 0;
}
extern "C" int sceAudioOutClose(int handle) {
    if (handle != 1 || !pcm) return ERR_FAIL;
    snd_pcm_close(pcm); pcm = nullptr; return pcmLiberar(0);
}

// ================================================================ só existe no PS4
extern "C" int sceBgftServiceIntInit(OrbisBgftInitParams*) { return ERR_NOT_SUPPORTED; }
extern "C" int sceBgftServiceIntDownloadRegisterTaskByStorageEx(OrbisBgftDownloadParamEx*, OrbisBgftTaskId* t) { if (t) *t = -1; return ERR_NOT_SUPPORTED; }
extern "C" int sceBgftServiceDownloadStartTask(OrbisBgftTaskId) { return ERR_NOT_SUPPORTED; }
extern "C" int sceBgftServiceDownloadGetProgress(OrbisBgftTaskId, OrbisBgftTaskProgress*) { return ERR_NOT_SUPPORTED; }
extern "C" int sceAppInstUtilInitialize(void) { return ERR_NOT_SUPPORTED; }
extern "C" int sceAppInstUtilGetInstallProgress(const char*, uint32_t* p) { if (p) *p = 0; return ERR_NOT_SUPPORTED; }
extern "C" int sceAppInstUtilAppIsInInstalling(const char*) { return 0; }
extern "C" int sceAppInstUtilAppExists(const char*, int32_t* e) { if (e) *e = 0; return ERR_NOT_SUPPORTED; }
extern "C" int sceLncUtilLaunchApp(const char*, const char* const*, LncAppParam*) { return ERR_NOT_SUPPORTED; }
extern "C" int sceCommonDialogInitialize(void) { return 0; }
extern "C" int sceImeDialogInit(const OrbisImeDialogSetting*, void*) { return ERR_NOT_SUPPORTED; }
extern "C" int sceImeDialogGetStatus(void) { return 0; }
extern "C" int sceImeDialogGetResult(OrbisDialogResult* r) { if (r) r->endstatus = ORBIS_DIALOG_CANCEL; return ERR_NOT_SUPPORTED; }
extern "C" int sceImeDialogTerm(void) { return 0; }
