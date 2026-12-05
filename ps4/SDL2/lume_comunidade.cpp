// Comunidade do Lume: rede (thread) e cópia do estado para a interface. Ver lume_comunidade.h.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <SDL2/SDL.h>
#include "lume_core.h"
#include "lume_cloud.h"
#include "lume_comunidade.h"

#define MAX_SALAS 40
#define MAX_MSGS  150
#define MAX_REGRAS 10

struct Sala { char id[48], nome[64], tema[160]; int aqui, total; };
struct Msg  { char id[24], nick[48], texto[520], quando[24]; int minha; };
// Estado compartilhado (protegido por mtx). versao muda a cada dado novo; a interface copia quando muda.
static SDL_mutex* mtx;
static Sala salas[MAX_SALAS]; static int nSalas;
static Msg msgs[MAX_MSGS]; static int nMsgs; static char msgsDe[48];       // id da sala das mensagens
static char regras[MAX_REGRAS][300]; static int nRegras;
static int estado = 1;            // ver lume_comm_ui_begin: 0 sem conta, 1 carregando, 2 pronto, 3 regras, 4 erro
static char aviso[200];
static char toastPend[200];      // aviso curto para a interface (a thread não desenha: publish mostra)
static void avisar(const char* t) { SDL_LockMutex(mtx); snprintf(toastPend, sizeof toastPend, "%s", t); versao++; SDL_UnlockMutex(mtx); }
static volatile int versao, publicada;
static volatile int rodando;      // uma thread por vez
static volatile int pedido;       // 1 = buscar agora
// pedidos da interface para a thread
static char envSala[48], envTexto[520]; static volatile int envPendente, aceitarPendente;
static char salaAberta[48];
static uint32_t proxSalas, proxMsgs;

// ------------------------------------------------------------------ JSON (o que a API devolve)
int lume_comm_json_str(const char* p, char* out, int n) {
    int j = 0; if (!p || *p != '"') { if (n) out[0] = 0; return 0; }
    const char* s = p + 1;
    auto put = [&](unsigned c) {   // UTF-8
        char b[4]; int k = 0;
        if (c < 0x80) b[k++] = (char)c;
        else if (c < 0x800) { b[k++] = (char)(0xC0 | (c >> 6)); b[k++] = (char)(0x80 | (c & 63)); }
        else if (c < 0x10000) { b[k++] = (char)(0xE0 | (c >> 12)); b[k++] = (char)(0x80 | ((c >> 6) & 63)); b[k++] = (char)(0x80 | (c & 63)); }
        else { b[k++] = (char)(0xF0 | (c >> 18)); b[k++] = (char)(0x80 | ((c >> 12) & 63)); b[k++] = (char)(0x80 | ((c >> 6) & 63)); b[k++] = (char)(0x80 | (c & 63)); }
        if (j + k < n) { memcpy(out + j, b, k); j += k; }
    };
    auto hex4 = [](const char* h, unsigned* v) { unsigned r = 0; for (int i = 0; i < 4; i++) { char c = h[i]; r <<= 4;
        if (c >= '0' && c <= '9') r |= c - '0'; else if (c >= 'a' && c <= 'f') r |= c - 'a' + 10; else if (c >= 'A' && c <= 'F') r |= c - 'A' + 10; else return false; }
        *v = r; return true; };
    while (*s && *s != '"') {
        if (*s != '\\') { if (j + 1 < n) out[j++] = *s; s++; continue; }
        s++; char e = *s ? *s++ : 0;
        switch (e) {
            case 'n': put('\n'); break; case 't': put(' '); break; case 'r': break; case 'b': case 'f': break;
            case 'u': { unsigned v; if (!hex4(s, &v)) break; s += 4;
                if (v >= 0xD800 && v < 0xDC00 && s[0] == '\\' && s[1] == 'u') { unsigned lo; if (hex4(s + 2, &lo) && lo >= 0xDC00 && lo < 0xE000) { v = 0x10000 + ((v - 0xD800) << 10) + (lo - 0xDC00); s += 6; } }
                put(v); break; }
            default: if (e) put((unsigned char)e); break;
        }
    }
    if (n) out[j < n ? j : n - 1] = 0;
    return (int)(s - p) + (*s == '"' ? 1 : 0);
}
// "chave": dentro de [ini, fim): texto, número ou true/false. Só o primeiro nível do objeto interessa aqui
// (o autor vem como objeto aninhado: procuramos "nickname" depois de "author").
static const char* achar(const char* ini, const char* fim, const char* chave) {
    char k[48]; snprintf(k, sizeof k, "\"%s\"", chave); size_t kl = strlen(k);
    for (const char* p = ini; p && p + kl < fim; p++) {
        p = (const char*)memchr(p, '"', fim - p); if (!p || p + kl >= fim) return nullptr;
        if (!memcmp(p, k, kl)) { const char* q = p + kl; while (q < fim && (*q == ' ' || *q == ':')) q++; return q; }
        // pula a string inteira (pode ter aspas escapadas)
        const char* q = p + 1; while (q < fim && *q != '"') { if (*q == '\\') q++; q++; } p = q;
    }
    return nullptr;
}
static void campoStr(const char* ini, const char* fim, const char* chave, char* out, int n) {
    const char* v = achar(ini, fim, chave); out[0] = 0; if (v && *v == '"') lume_comm_json_str(v, out, n);
}
static int campoNum(const char* ini, const char* fim, const char* chave) { const char* v = achar(ini, fim, chave); return v ? atoi(v) : 0; }
static int campoBool(const char* ini, const char* fim, const char* chave) { const char* v = achar(ini, fim, chave); return v && !strncmp(v, "true", 4); }
// Percorre os objetos {...} de "chave":[ ... ] chamando cb(ini, fim). Devolve quantos.
template <class F> static int cadaObjeto(const char* json, const char* chave, F cb) {
    const char* fimJ = json + strlen(json); const char* a = achar(json, fimJ, chave); if (!a || *a != '[') return 0;
    int n = 0; const char* p = a + 1;
    while (*p) {
        while (*p == ' ' || *p == ',' || *p == '\n') p++;
        if (*p == '"') { while (*++p && *p != '"') if (*p == '\\' && p[1]) p++; if (*p) p++; continue; }   // lista de textos
        if (*p != '{') break;
        int prof = 0; const char* ini = p;
        for (; *p; p++) {
            if (*p == '"') { while (*++p && *p != '"') if (*p == '\\' && p[1]) p++; continue; }
            if (*p == '{' || *p == '[') prof++;
            else if ((*p == '}' || *p == ']') && --prof == 0) { p++; break; }
        }
        cb(ini, p); n++;
    }
    return n;
}
// "2026-12-04T22:41:05.123Z" -> "04/12 19:41" (horário de Brasília, UTC-3, sem horário de verão)
static void quando(const char* iso, char* out, int n) {
    int Y, Mo, D, h, mi; out[0] = 0;
    if (sscanf(iso, "%d-%d-%dT%d:%d", &Y, &Mo, &D, &h, &mi) != 5) return;
    h -= 3; if (h < 0) { h += 24; if (--D < 1) { static const int dm[] = {31, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31}; if (--Mo < 1) Mo = 12; D = dm[Mo] + (Mo == 2 && Y % 4 == 0); } }
    snprintf(out, n, "%02d/%02d %02d:%02d", D, Mo, h, mi);
}

// ------------------------------------------------------------------ thread
static void setAviso(int st, const char* a) { SDL_LockMutex(mtx); if (st >= 0) estado = st; snprintf(aviso, sizeof aviso, "%s", a ? a : ""); versao++; SDL_UnlockMutex(mtx); }
static void erroDe(int s, const char* resp, const char* why) {
    char e[200] = "";
    if (resp) { const char* v = strstr(resp, "\"error\""); if (v) { v = strchr(v + 7, '"'); if (v) lume_comm_json_str(v, e, sizeof e); } }
    if (s == 428) { setAviso(3, e[0] ? e : "Aceite as regras da Comunidade para participar."); return; }
    if (s == 401) { setAviso(0, "Conecte sua Conta Lume em Configurações para entrar na Comunidade."); return; }
    if (e[0]) { setAviso(s == 403 ? 4 : -1, e); return; }
    if (s == 403) { setAviso(4, "Sua conta não pode participar da Comunidade agora (silenciada ou banida)."); return; }
    if (s == 429) { avisar("Muitas mensagens seguidas. Espere um pouco."); return; }
    char t[200]; if (s < 0) snprintf(t, sizeof t, "Sem conexão com a Comunidade (%s)", why && why[0] ? why : "rede"); else snprintf(t, sizeof t, "A Comunidade respondeu %d", s);
    setAviso(-1, t);
}
static void buscarRegras() {
    char* r = nullptr; int len = 0; char why[160] = "";
    int s = lume_cloud_api("GET", "/community/rules", nullptr, &r, &len, why, sizeof why);
    if (s == 200 && r) {
        SDL_LockMutex(mtx); nRegras = 0;
        const char* a = achar(r, r + len, "rules");
        if (a && *a == '[') for (const char* p = a + 1; *p && *p != ']' && nRegras < MAX_REGRAS;) {
            if (*p == '"') { p += lume_comm_json_str(p, regras[nRegras], sizeof regras[0]); nRegras++; } else p++;
        }
        int aceitas = campoBool(r, r + len, "accepted");
        if (!aceitas) estado = 3;
        versao++; SDL_UnlockMutex(mtx);
    }
    free(r);
}
static void buscarSalas() {
    char* r = nullptr; int len = 0; char why[160] = "";
    int s = lume_cloud_api("GET", "/rooms", nullptr, &r, &len, why, sizeof why);
    if (s != 200 || !r) { erroDe(s, r, why); free(r); return; }
    SDL_LockMutex(mtx); nSalas = 0;
    cadaObjeto(r, "rooms", [&](const char* a, const char* b) {
        if (nSalas >= MAX_SALAS) return; Sala& x = salas[nSalas++];
        campoStr(a, b, "id", x.id, sizeof x.id); campoStr(a, b, "name", x.nome, sizeof x.nome); campoStr(a, b, "topic", x.tema, sizeof x.tema);
        x.aqui = campoNum(a, b, "here"); x.total = campoNum(a, b, "count");
    });
    if (estado != 3) estado = 2;
    aviso[0] = 0; versao++; SDL_UnlockMutex(mtx);
    free(r);
}
static void buscarMsgs(const char* id) {
    char path[120]; snprintf(path, sizeof path, "/rooms/messages?r=%s", id);
    char* r = nullptr; int len = 0; char why[160] = "";
    int s = lume_cloud_api("GET", path, nullptr, &r, &len, why, sizeof why);
    if (s != 200 || !r) { erroDe(s, r, why); free(r); return; }
    SDL_LockMutex(mtx); nMsgs = 0; snprintf(msgsDe, sizeof msgsDe, "%s", id);
    cadaObjeto(r, "messages", [&](const char* a, const char* b) {
        if (nMsgs >= MAX_MSGS) return; Msg& m = msgs[nMsgs++];
        campoStr(a, b, "id", m.id, sizeof m.id); campoStr(a, b, "text", m.texto, sizeof m.texto);
        char iso[40]; campoStr(a, b, "at", iso, sizeof iso); quando(iso, m.quando, sizeof m.quando);
        m.minha = campoBool(a, b, "mine");
        const char* au = achar(a, b, "author"); if (au) campoStr(au, b, "nickname", m.nick, sizeof m.nick); else m.nick[0] = 0;
    });
    versao++; SDL_UnlockMutex(mtx);
    free(r);
}
static void jsonEsc(const char* s, char* out, int n) {   // texto -> "string" JSON
    int j = 0; if (j < n - 1) out[j++] = '"';
    for (; *s && j < n - 8; s++) {
        unsigned char c = (unsigned char)*s;
        if (c == '"' || c == '\\') { out[j++] = '\\'; out[j++] = (char)c; }
        else if (c == '\n') { out[j++] = '\\'; out[j++] = 'n'; }
        else if (c >= 32) out[j++] = (char)c;
    }
    out[j++] = '"'; out[j] = 0;
}
static int thread(void*) {
    if (!lume_cloud_linked()) { setAviso(0, "Conecte sua Conta Lume em Configurações para entrar na Comunidade."); rodando = 0; return 0; }
    if (aceitarPendente) {
        char* r = nullptr; int len = 0; char why[160] = "";
        int s = lume_cloud_api("POST", "/community/rules", "{}", &r, &len, why, sizeof why); free(r);
        aceitarPendente = 0;
        if (s == 200) { SDL_LockMutex(mtx); estado = 2; versao++; SDL_UnlockMutex(mtx); avisar("Regras aceitas. Bem-vindo à Comunidade!"); }
        else erroDe(s, nullptr, why);
    }
    if (envPendente) {
        char b[1400], t[1100], sala[60]; jsonEsc(envTexto, t, sizeof t); jsonEsc(envSala, sala, sizeof sala);
        snprintf(b, sizeof b, "{\"room\":%s,\"text\":%s}", sala, t);
        char* r = nullptr; int len = 0; char why[160] = "";
        int s = lume_cloud_api("POST", "/rooms/send", b, &r, &len, why, sizeof why);
        envPendente = 0;
        if (s == 200) { avisar("Mensagem enviada"); SDL_LockMutex(mtx); proxMsgs = 0; SDL_UnlockMutex(mtx); }
        else { char e[200] = ""; const char* v = r ? strstr(r, "\"error\"") : nullptr; if (v && (v = strchr(v + 7, '"'))) lume_comm_json_str(v, e, sizeof e);
               if (s == 428) erroDe(s, r, why); else avisar(e[0] ? e : "Não deu para mandar a mensagem"); }
        free(r);
    }
    int st; SDL_LockMutex(mtx); st = estado; SDL_UnlockMutex(mtx);
    if (st == 1 || st == 0 || nRegras == 0) buscarRegras();
    buscarSalas();
    char id[48]; SDL_LockMutex(mtx); snprintf(id, sizeof id, "%s", salaAberta); SDL_UnlockMutex(mtx);
    if (id[0]) buscarMsgs(id);
    rodando = 0;
    return 0;
}

// ------------------------------------------------------------------ API
int lume_comm_tick(int visivel, int sala, uint32_t agora) {
    if (!mtx) mtx = SDL_CreateMutex();
    if (visivel) {
        static int ligadaAntes = -1; int ligada = lume_cloud_linked();   // acabou de entrar na conta: busca já
        if (ligada != ligadaAntes) { ligadaAntes = ligada; pedido = 1; }
        // sala escolhida na interface -> id
        SDL_LockMutex(mtx);
        const char* novo = (sala >= 0 && sala < nSalas) ? salas[sala].id : "";
        bool mudou = strcmp(novo, salaAberta) != 0;
        if (mudou) { snprintf(salaAberta, sizeof salaAberta, "%s", novo); if (strcmp(msgsDe, salaAberta)) { nMsgs = 0; versao++; } }
        SDL_UnlockMutex(mtx);
        bool vez = pedido || mudou || envPendente || aceitarPendente || (int)(agora - proxSalas) >= 0 || (salaAberta[0] && (int)(agora - proxMsgs) >= 0);
        if (vez && !rodando) {
            pedido = 0; proxSalas = agora + 30000; proxMsgs = agora + 4000;   // mensagens a cada 4 s, salas a cada 30 s
            rodando = 1;
            SDL_Thread* t = SDL_CreateThread(thread, "lume-comunidade", nullptr);
            if (t) SDL_DetachThread(t); else rodando = 0;
        }
    }
    return versao != publicada;
}
void lume_comm_publish(void) {
    if (!mtx) return;
    SDL_LockMutex(mtx);
    publicada = versao;
    lume_comm_ui_begin(estado, aviso);
    for (int i = 0; i < nRegras; i++) lume_comm_ui_rule(regras[i]);
    for (int i = 0; i < nSalas; i++) lume_comm_ui_room(salas[i].nome, salas[i].tema, salas[i].aqui, salas[i].total);
    if (!strcmp(msgsDe, salaAberta)) for (int i = 0; i < nMsgs; i++) lume_comm_ui_msg(msgs[i].nick, msgs[i].texto, msgs[i].quando, msgs[i].minha);
    lume_comm_ui_end();
    if (toastPend[0]) { lume_toast(toastPend); toastPend[0] = 0; }
    SDL_UnlockMutex(mtx);
}
void lume_comm_send(int sala, const char* texto) {
    if (!mtx || envPendente || !texto || !texto[0]) return;
    SDL_LockMutex(mtx);
    if (sala >= 0 && sala < nSalas) { snprintf(envSala, sizeof envSala, "%s", salas[sala].id); snprintf(envTexto, sizeof envTexto, "%s", texto); envPendente = 1; }
    SDL_UnlockMutex(mtx);
}
void lume_comm_accept_rules(void) { aceitarPendente = 1; }
void lume_comm_refresh(void) { pedido = 1; }
