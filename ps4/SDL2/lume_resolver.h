// Renova o link "a partir do mesmo link": o link da lista é de uma PÁGINA (MediaFire, Google Drive, Pixeldrain,
// Sendspace, archive.org) e o endereço de download de verdade muda a cada visita. Aqui fica só a parte pura
// (sem rede, sem SDL): olha o link da lista, diz qual página pedir e, com o HTML/JSON já baixado, tira o link direto.
// Quem baixa a página é o main.cpp (BearSSL) e entra pela função de busca de lume_resolve_link.
// O link direto vale só para esta tentativa: nunca vai para a fila nem para o .part.src (esses guardam o link da lista).
// Site desconhecido: devolve o mesmo link. Segue as mesmas regras do validador de links do dono (motor.mjs).
#pragma once
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define LUME_RES_PAGINA_MAX (1536 * 1024)   // quanto de cada página ler (como o validador); o resto é jogado fora
#define LUME_RES_PASSOS 8                   // no máximo 8 páginas por link (BlueRoms testa até 4 endereços), nunca em laço

enum { LUME_RES_DIRETO = 0, LUME_RES_PEDIR = 1, LUME_RES_BLOQUEADO = 2, LUME_RES_SUMIU = 3 };
enum { LUME_RES_F_NENHUM = 0, LUME_RES_F_MEDIAFIRE = 1, LUME_RES_F_DRIVE = 2, LUME_RES_F_PIXEL_LISTA = 3,
       LUME_RES_F_SENDSPACE = 4, LUME_RES_F_ARCHIVE = 5, LUME_RES_F_BLUE_JOGO = 6, LUME_RES_F_BLUE_DL = 7 };
#define LUME_RES_BLUE_SITE "https://www.blueroms.ws"
// Retorno de lume_resolve_link.
enum { LUME_RES_OK = 0, LUME_RES_REDE = 1, LUME_RES_PARAR = 2 };
#define LUME_RES_CANCELADO (-100)   // a função de busca devolve isto quando o usuário cancelou ou pausou

typedef struct LumeRes {
    int acao;             // LUME_RES_DIRETO (url = link direto), _PEDIR (url = página a baixar), _BLOQUEADO ou _SUMIU (nota)
    int fase;             // quando PEDIR: qual página é (LUME_RES_F_*)
    char url[1600];
    char referer[700];    // DIRETO: Referer que o site exige (vazio = nenhum)
    char nota[200];       // BLOQUEADO/SUMIU: o que mostrar ao usuário, em português
    int tentativa;        // BlueRoms: qual endereço da página do jogo está sendo testado
} LumeRes;

// ---------------------------------------------------------------- texto
static inline char lume_res_min(char c) { return (c >= 'A' && c <= 'Z') ? (char)(c + 32) : c; }
static inline int lume_res_branco(char c) { return c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == '\f'; }
// Procura "agulha" em h[0..hn) sem diferenciar maiúsculas. Devolve a posição ou NULL.
static inline const char* lume_res_acha(const char* h, int hn, const char* agulha) {
    int an = (int)strlen(agulha);
    if (!h || an <= 0 || hn < an) return NULL;
    for (int i = 0; i + an <= hn; i++) {
        int j = 0;
        while (j < an && lume_res_min(h[i + j]) == lume_res_min(agulha[j])) j++;
        if (j == an) return h + i;
    }
    return NULL;
}
// Alguma das expressões (separadas por '|') aparece no texto?
static inline int lume_res_algum(const char* h, int hn, const char* lista) {
    char one[96]; const char* p = lista;
    while (*p) {
        int k = 0; while (p[k] && p[k] != '|' && k < (int)sizeof one - 1) { one[k] = p[k]; k++; }
        one[k] = 0;
        if (k && lume_res_acha(h, hn, one)) return 1;
        p += k; if (*p == '|') p++;
    }
    return 0;
}
static inline void lume_res_copia(char* out, int n, const char* s) { if (n > 0) snprintf(out, (size_t)n, "%s", s ? s : ""); }
static inline int lume_res_hexv(char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1; }
static inline int lume_res_utf8(unsigned long cp, char* o) {
    if (cp < 0x80) { o[0] = (char)cp; return 1; }
    if (cp < 0x800) { o[0] = (char)(0xC0 | (cp >> 6)); o[1] = (char)(0x80 | (cp & 0x3F)); return 2; }
    if (cp < 0x10000) { o[0] = (char)(0xE0 | (cp >> 12)); o[1] = (char)(0x80 | ((cp >> 6) & 0x3F)); o[2] = (char)(0x80 | (cp & 0x3F)); return 3; }
    o[0] = (char)(0xF0 | (cp >> 18)); o[1] = (char)(0x80 | ((cp >> 12) & 0x3F)); o[2] = (char)(0x80 | ((cp >> 6) & 0x3F)); o[3] = (char)(0x80 | (cp & 0x3F)); return 4;
}
// &amp; &lt; &gt; &quot; &#39; &apos; &nbsp; &#NN; &#xHH; (no próprio texto, que só encolhe).
static inline void lume_res_entidades(char* s) {
    char* w = s;
    for (const char* r = s; *r;) {
        if (*r != '&') { *w++ = *r++; continue; }
        const char* e = strchr(r, ';');
        if (!e || e - r > 10) { *w++ = *r++; continue; }
        int n = (int)(e - r - 1); const char* b = r + 1; char tmp[16]; unsigned long cp = 0; int ok = 1;
        if (n == 3 && !strncmp(b, "amp", 3)) cp = '&';
        else if (n == 2 && !strncmp(b, "lt", 2)) cp = '<';
        else if (n == 2 && !strncmp(b, "gt", 2)) cp = '>';
        else if (n == 4 && !strncmp(b, "quot", 4)) cp = '"';
        else if (n == 4 && !strncmp(b, "apos", 4)) cp = '\'';
        else if (n == 4 && !strncmp(b, "nbsp", 4)) cp = ' ';
        else if (n >= 2 && b[0] == '#' && (b[1] == 'x' || b[1] == 'X')) { for (int i = 2; i < n && ok; i++) { int v = lume_res_hexv(b[i]); if (v < 0) ok = 0; else cp = cp * 16 + (unsigned)v; } if (n < 3) ok = 0; }
        else if (n >= 2 && b[0] == '#') { for (int i = 1; i < n && ok; i++) { if (b[i] < '0' || b[i] > '9') ok = 0; else cp = cp * 10 + (unsigned)(b[i] - '0'); } }
        else ok = 0;
        if (!ok || cp == 0 || cp > 0x10FFFF) { *w++ = *r++; continue; }
        { int k = lume_res_utf8(cp, tmp); for (int i = 0; i < k; i++) *w++ = tmp[i]; }
        r = e + 1;
    }
    *w = 0;
}
// Base64 comum (com ou sem '=') para texto. Devolve o tamanho, ou -1 se não for base64.
static inline int lume_res_base64(const char* s, int sn, char* out, int outN) {
    int val = 0, bits = 0, k = 0;
    for (int i = 0; i < sn; i++) {
        char c = s[i]; int v;
        if (c >= 'A' && c <= 'Z') v = c - 'A'; else if (c >= 'a' && c <= 'z') v = c - 'a' + 26; else if (c >= '0' && c <= '9') v = c - '0' + 52;
        else if (c == '+' || c == '-') v = 62; else if (c == '/' || c == '_') v = 63;
        else if (c == '=' || lume_res_branco(c)) continue; else return -1;
        val = (val << 6) | v; bits += 6;
        if (bits >= 8) { bits -= 8; if (k + 1 >= outN) return -1; out[k++] = (char)((val >> bits) & 0xFF); }
    }
    out[k] = 0; return k;
}
// Codifica para URL (mantém letras, números e -._~; o resto vira %XX). barra = 1 mantém '/'.
static inline int lume_res_urlenc(const char* s, int sn, char* out, int outN, int barra) {
    int k = 0;
    for (int i = 0; i < sn; i++) {
        unsigned char c = (unsigned char)s[i];
        int livre = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '.' || c == '_' || c == '~' || (barra && c == '/');
        if (livre) { if (k + 2 > outN) return -1; out[k++] = (char)c; }
        else { if (k + 4 > outN) return -1; out[k++] = '%'; out[k++] = "0123456789ABCDEF"[c >> 4]; out[k++] = "0123456789ABCDEF"[c & 15]; }
    }
    out[k] = 0; return k;
}
static inline void lume_res_urldec(char* s) {
    char* w = s;
    for (const char* r = s; *r;) {
        if (r[0] == '%' && lume_res_hexv(r[1]) >= 0 && lume_res_hexv(r[2]) >= 0) { *w++ = (char)(lume_res_hexv(r[1]) * 16 + lume_res_hexv(r[2])); r += 3; }
        else *w++ = *r++;
    }
    *w = 0;
}

// ---------------------------------------------------------------- link
static inline int lume_res_http(const char* u) { return u && (!strncmp(u, "https://", 8) || !strncmp(u, "http://", 7)); }
// Host (em minúsculas) do link; devolve 0 se não for http(s).
static inline int lume_res_host(const char* u, char* host, int n) {
    if (!lume_res_http(u)) return 0;
    const char* p = u + (u[4] == 's' ? 8 : 7); int k = 0;
    while (p[k] && p[k] != '/' && p[k] != '?' && p[k] != '#' && p[k] != ':' && p[k] != '@' && k < n - 1) { host[k] = lume_res_min(p[k]); k++; }
    host[k] = 0; return k > 0;
}
static inline int lume_res_host_igual(const char* host, const char* dominio) {   // "dominio" ou "www.dominio"
    if (!strcmp(host, dominio)) return 1;
    return !strncmp(host, "www.", 4) && !strcmp(host + 4, dominio);
}
// Caminho do link (a partir da primeira '/' depois do host), sem a parte depois de ? ou #. "" se não tem.
static inline const char* lume_res_caminho(const char* u) {
    if (!lume_res_http(u)) return "";
    const char* p = u + (u[4] == 's' ? 8 : 7);
    while (*p && *p != '/' && *p != '?' && *p != '#') p++;
    return p;
}
// Copia [A-Za-z0-9_-]+ de s; devolve o tamanho (0 = nada).
static inline int lume_res_id(const char* s, char* out, int n) {
    int k = 0;
    while (s[k] && k < n - 1 && ((s[k] >= 'a' && s[k] <= 'z') || (s[k] >= 'A' && s[k] <= 'Z') || (s[k] >= '0' && s[k] <= '9') || s[k] == '_' || s[k] == '-')) { out[k] = s[k]; k++; }
    out[k] = 0; return k;
}
static inline int lume_res_caminho_tem(const char* u, const char* prefixo) { return !strncmp(lume_res_caminho(u), prefixo, strlen(prefixo)); }
// Id do arquivo do Drive: /file/d/<id> ou ?id=<id> / &id=<id>.
static inline int lume_res_drive_id(const char* u, char* id, int n) {
    const char* p = strstr(u, "/file/d/");
    if (p) return lume_res_id(p + 8, id, n);
    for (p = strchr(u, '?'); p; p = strchr(p + 1, '&')) { if (!strncmp(p + 1, "id=", 3)) return lume_res_id(p + 4, id, n); }
    return 0;
}

// Que site é este e que passo vem primeiro? 0 = desconhecido (o link vale como está).
static inline int lume_res_site(const char* link) {
    char host[128];
    if (!lume_res_host(link, host, sizeof host)) return 0;
    const char* cam = lume_res_caminho(link);
    if (lume_res_host_igual(host, "mediafire.com")) return !strncmp(cam, "/folder", 7) ? 0 : LUME_RES_F_MEDIAFIRE;
    if (!strcmp(host, "drive.google.com") || !strcmp(host, "docs.google.com")) {
        if (!strncmp(cam, "/drive/", 7) || strstr(cam, "/folders/")) return 0;
        if (!strcmp(host, "docs.google.com") && strncmp(cam, "/uc", 3) != 0) return 0;   // documento, planilha…: não é arquivo
        char id[8]; return lume_res_drive_id(link, id, sizeof id) ? LUME_RES_F_DRIVE : 0;
    }
    if (lume_res_host_igual(host, "pixeldrain.com")) {
        if (!strncmp(cam, "/l/", 3)) return LUME_RES_F_PIXEL_LISTA;
        if (!strncmp(cam, "/u/", 3) || !strncmp(cam, "/api/file/", 10)) return LUME_RES_F_NENHUM + 100;   // 100 = Pixeldrain de um arquivo (sem página)
        return 0;
    }
    if (lume_res_host_igual(host, "sendspace.com")) return (!strncmp(cam, "/file/", 6) || !strncmp(cam, "/pro/dl/", 8)) ? LUME_RES_F_SENDSPACE : 0;
    if (!strcmp(host, "files.blueroms.ws")) return LUME_RES_F_BLUE_JOGO;   // link assinado (expires/sig) que vence
    if (lume_res_host_igual(host, "archive.org")) return !strncmp(cam, "/details/", 9) && cam[9] && cam[9] != '/' ? LUME_RES_F_ARCHIVE : 0;
    return 0;
}
// 1 quando o Lume sabe tirar o link direto deste link; 0 = site desconhecido (vale o próprio link).
static inline int lume_resolve_conhece(const char* link) { return lume_res_site(link) != 0; }

static inline void lume_res_zera(LumeRes* r) { memset(r, 0, sizeof *r); }
static inline void lume_res_direto(LumeRes* r, const char* url, const char* referer) {
    r->acao = LUME_RES_DIRETO; r->fase = 0; r->nota[0] = 0;
    lume_res_copia(r->url, (int)sizeof r->url, url); lume_res_copia(r->referer, (int)sizeof r->referer, referer);
}
static inline void lume_res_pedir(LumeRes* r, int fase, const char* url) {
    r->acao = LUME_RES_PEDIR; r->fase = fase; r->referer[0] = 0; r->nota[0] = 0;
    lume_res_copia(r->url, (int)sizeof r->url, url);
}
static inline void lume_res_para(LumeRes* r, int acao, const char* nota) {
    r->acao = acao; r->fase = 0; r->url[0] = 0; r->referer[0] = 0; lume_res_copia(r->nota, (int)sizeof r->nota, nota);
}

static inline void lume_res_blue_tenta(const char* link, LumeRes* r);   // BlueRoms, mais abaixo
// Primeiro passo: com o link da lista, diz o que pedir primeiro (PEDIR) ou já devolve o link direto (DIRETO).
static inline void lume_resolve_inicio(const char* link, LumeRes* r) {
    lume_res_zera(r);
    int site = lume_res_site(link);
    char id[200], url[1600];
    if (site == LUME_RES_F_MEDIAFIRE || site == LUME_RES_F_SENDSPACE) { lume_res_pedir(r, site, link); return; }
    if (site == LUME_RES_F_BLUE_JOGO) {
        const char* e = strstr(link, "expires=");   // ainda vale por mais de 5 minutos: usa como está, sem abrir página
        if (e && atoll(e + 8) > (long long)time(NULL) + 300) { lume_res_direto(r, link, ""); return; }
        r->tentativa = 0; lume_res_blue_tenta(link, r); return;
    }
    if (site == LUME_RES_F_DRIVE && lume_res_drive_id(link, id, sizeof id)) {
        snprintf(url, sizeof url, "https://drive.usercontent.google.com/download?id=%s&export=download&confirm=t", id);
        lume_res_pedir(r, LUME_RES_F_DRIVE, url); return;
    }
    if (site == LUME_RES_F_NENHUM + 100) {
        const char* c = lume_res_caminho(link); c += !strncmp(c, "/u/", 3) ? 3 : 10;
        if (lume_res_id(c, id, sizeof id)) { snprintf(url, sizeof url, "https://pixeldrain.com/api/file/%s", id); lume_res_direto(r, url, ""); return; }
    }
    if (site == LUME_RES_F_PIXEL_LISTA && lume_res_id(lume_res_caminho(link) + 3, id, sizeof id)) {
        snprintf(url, sizeof url, "https://pixeldrain.com/api/list/%s", id); lume_res_pedir(r, LUME_RES_F_PIXEL_LISTA, url); return;
    }
    if (site == LUME_RES_F_ARCHIVE) {
        char bruto[300], enc[400]; const char* c = lume_res_caminho(link) + 9; int k = 0;
        while (c[k] && c[k] != '/' && c[k] != '?' && c[k] != '#' && k < (int)sizeof bruto - 1) { bruto[k] = c[k]; k++; }
        bruto[k] = 0; lume_res_urldec(bruto);
        if (k && lume_res_urlenc(bruto, (int)strlen(bruto), enc, sizeof enc, 0) > 0) {
            snprintf(url, sizeof url, "https://archive.org/metadata/%s", enc); lume_res_pedir(r, LUME_RES_F_ARCHIVE, url); return;
        }
    }
    lume_res_direto(r, link, "");   // desconhecido: vale o próprio link
}

// ---------------------------------------------------------------- HTML
// Valor do atributo "nome" dentro de uma tag (t[0..tn)). Aceita aspas duplas ou simples; o nome tem de vir depois de espaço.
static inline int lume_res_attr(const char* t, int tn, const char* nome, char* out, int outN) {
    int nn = (int)strlen(nome);
    for (int i = 1; i + nn < tn; i++) {
        if (!lume_res_branco(t[i - 1]) && t[i - 1] != '"' && t[i - 1] != '\'') continue;
        int j = 0; while (j < nn && lume_res_min(t[i + j]) == lume_res_min(nome[j])) j++;
        if (j != nn) continue;
        int p = i + nn; while (p < tn && lume_res_branco(t[p])) p++;
        if (p >= tn || t[p] != '=') continue;
        p++; while (p < tn && lume_res_branco(t[p])) p++;
        if (p >= tn) return 0;
        char q = t[p]; int k = 0;
        if (q == '"' || q == '\'') { p++; while (p < tn && t[p] != q && k < outN - 1) out[k++] = t[p++]; }
        else { while (p < tn && !lume_res_branco(t[p]) && t[p] != '>' && k < outN - 1) out[k++] = t[p++]; }
        out[k] = 0; lume_res_entidades(out); return 1;
    }
    return 0;
}
// Próxima tag "<nome ...>" a partir de h[de..hn). Devolve o início e põe o tamanho em *tn; NULL se acabou.
static inline const char* lume_res_tag(const char* h, int hn, int de, const char* nome, int* tn) {
    int nn = (int)strlen(nome);
    for (int i = de; i + nn + 1 < hn; i++) {
        if (h[i] != '<') continue;
        int j = 0; while (j < nn && lume_res_min(h[i + 1 + j]) == lume_res_min(nome[j])) j++;
        if (j != nn) continue;
        char c = h[i + 1 + nn]; if (!lume_res_branco(c) && c != '>' && c != '/') continue;
        int f = i; char q = 0;
        while (f < hn && (q || h[f] != '>')) { if (q) { if (h[f] == q) q = 0; } else if (h[f] == '"' || h[f] == '\'') q = h[f]; f++; }
        *tn = (f < hn ? f + 1 : hn) - i; return h + i;
    }
    return NULL;
}
// Primeira tag <nome> cujo atributo "atr" vale "valor". Devolve a tag (e o tamanho em *tn) ou NULL.
static inline const char* lume_res_tag_com(const char* h, int hn, const char* nome, const char* atr, const char* valor, int* tn) {
    int de = 0; char v[256]; int n;
    for (const char* t = lume_res_tag(h, hn, de, nome, &n); t; t = lume_res_tag(h, hn, de, nome, &n)) {
        if (lume_res_attr(t, n, atr, v, sizeof v) && !strcmp(v, valor)) { *tn = n; return t; }
        de = (int)(t - h) + n;
    }
    return NULL;
}

static const char LUME_RES_ROBO[] = "are you a human|just a moment|checking your browser|attention required|verify you are human|challenge-platform|g-recaptcha|h-captcha|cf-turnstile";

// MediaFire: data-scrambled-url (base64) ou href do botão downloadButton.
static inline void lume_res_mediafire(const char* h, int hn, LumeRes* r) {
    int tn = 0; const char* t = lume_res_tag_com(h, hn, "a", "id", "downloadButton", &tn);
    char direto[1600] = "", sc[1700];
    if (t) {
        if (lume_res_attr(t, tn, "data-scrambled-url", sc, sizeof sc)) { if (lume_res_base64(sc, (int)strlen(sc), direto, sizeof direto) < 0) direto[0] = 0; }
        if (!lume_res_http(direto)) { direto[0] = 0; if (lume_res_attr(t, tn, "href", direto, sizeof direto) && !lume_res_http(direto)) direto[0] = 0; }
    }
    if (direto[0]) { lume_res_direto(r, direto, ""); return; }
    if (lume_res_algum(h, hn, LUME_RES_ROBO)) lume_res_para(r, LUME_RES_BLOQUEADO, "O MediaFire pediu verificação de robô (captcha). Abra o link no navegador do PC e baixe por lá, ou use outro link.");
    else if (lume_res_algum(h, hn, "File Removed|Invalid or Deleted File|no longer available|has been removed")) lume_res_para(r, LUME_RES_SUMIU, "O MediaFire diz que este arquivo foi removido.");
    else lume_res_para(r, LUME_RES_BLOQUEADO, "A página do MediaFire abriu, mas não achei o botão de download nela.");
}

// Google Drive: o aviso de vírus traz um formulário (download-form) com os campos para seguir.
static inline void lume_res_drive(const char* h, int hn, LumeRes* r) {
    int fn = 0; const char* f = lume_res_tag_com(h, hn, "form", "id", "download-form", &fn);
    if (f) {
        char url[1600], acao[700];
        if (!lume_res_attr(f, fn, "action", acao, sizeof acao)) acao[0] = 0;
        char host[128]; int hostOk = lume_res_host(acao, host, sizeof host);
        if (hostOk) { int hl = (int)strlen(host); hostOk = !strcmp(host, "google.com") || (hl > 11 && !strcmp(host + hl - 11, ".google.com")) || (hl > 18 && !strcmp(host + hl - 18, ".googleusercontent.com")); }
        snprintf(url, sizeof url, "%s", hostOk ? acao : "https://drive.usercontent.google.com/download");
        int k = (int)strlen(url), tem = strchr(url, '?') != NULL, ok = 1;
        int de = (int)(f - h) + fn; const char* fim = lume_res_acha(h + de, hn - de, "</form"); int ate = fim ? (int)(fim - h) : hn;
        char nomes[40][64]; int nn = 0;
        int n; const char* t = lume_res_tag(h, ate, de, "input", &n);
        while (t) {
            char tipo[32], nome[64], valor[700], enc[900];
            if (lume_res_attr(t, n, "type", tipo, sizeof tipo) && !strcmp(tipo, "hidden") && lume_res_attr(t, n, "name", nome, sizeof nome)) {
                if (!lume_res_attr(t, n, "value", valor, sizeof valor)) valor[0] = 0;
                int dup = 0; for (int i = 0; i < nn; i++) if (!strcmp(nomes[i], nome)) dup = 1;
                if (!dup && nn < 40) {
                    snprintf(nomes[nn++], 64, "%s", nome);
                    char ne[200];
                    if (lume_res_urlenc(nome, (int)strlen(nome), ne, sizeof ne, 0) < 0 || lume_res_urlenc(valor, (int)strlen(valor), enc, sizeof enc, 0) < 0) ok = 0;
                    else { int w = snprintf(url + k, sizeof url - (size_t)k, "%c%s=%s", tem ? '&' : '?', ne, enc); if (w < 0 || k + w >= (int)sizeof url) ok = 0; else { k += w; tem = 1; } }
                }
            }
            de = (int)(t - h) + n; t = lume_res_tag(h, ate, de, "input", &n);
        }
        if (ok) { lume_res_direto(r, url, ""); return; }
        lume_res_para(r, LUME_RES_BLOQUEADO, "O Google pediu uma confirmação grande demais para este arquivo. Abra o link no navegador do PC.");
        return;
    }
    if (lume_res_algum(h, hn, "Too many users have viewed or downloaded|quota|excedeu|muitos usu")) lume_res_para(r, LUME_RES_BLOQUEADO, "O Google travou este arquivo por excesso de downloads (cota). Costuma voltar em até 24 horas.");
    else if (lume_res_algum(h, hn, "not found|n\xC3\xA3o foi poss\xC3\xADvel encontrar|does not exist")) lume_res_para(r, LUME_RES_SUMIU, "O Google diz que este arquivo não existe mais.");
    else if (lume_res_algum(h, hn, "accounts.google.com")) lume_res_para(r, LUME_RES_BLOQUEADO, "O dono não deixou este arquivo público: o Google pede login.");
    else lume_res_para(r, LUME_RES_BLOQUEADO, "O Google devolveu uma página em vez do arquivo (pode pedir login ou verificação). Abra o link no navegador do PC.");
}

// Sendspace: href do botão download_button; o site exige o Referer da página.
static inline void lume_res_sendspace(const char* link, const char* h, int hn, LumeRes* r) {
    if (lume_res_algum(h, hn, "file you requested is not available|has been deleted|no longer available")) { lume_res_para(r, LUME_RES_SUMIU, "O Sendspace diz que este arquivo não existe mais."); return; }
    if (lume_res_algum(h, hn, LUME_RES_ROBO)) { lume_res_para(r, LUME_RES_BLOQUEADO, "O Sendspace pediu verificação de robô (captcha). Abra o link no navegador do PC e baixe por lá, ou use outro link."); return; }
    int tn = 0; const char* t = lume_res_tag_com(h, hn, "a", "id", "download_button", &tn);
    char direto[1600] = "";
    if (t && lume_res_attr(t, tn, "href", direto, sizeof direto) && lume_res_http(direto)) { lume_res_direto(r, direto, link); return; }
    lume_res_para(r, LUME_RES_BLOQUEADO, "A página do Sendspace abriu, mas não achei o botão de download nela.");
}

// ---------------------------------------------------------------- JSON (leitor tolerante: o texto pode estar cortado no fim)
static inline const char* lume_res_json_pula_branco(const char* p, const char* e) { while (p < e && lume_res_branco(*p)) p++; return p; }
// p aponta para a aspa de abertura. Decodifica para out e devolve o ponto depois da aspa final (NULL se cortou).
static inline const char* lume_res_json_texto(const char* p, const char* e, char* out, int outN) {
    int k = 0; p++;
    while (p < e && *p != '"') {
        unsigned long cp; char c = *p++;
        if (c != '\\') { if (k < outN - 1) out[k++] = c; continue; }
        if (p >= e) return NULL;
        c = *p++;
        if (c == 'n') cp = '\n'; else if (c == 't') cp = '\t'; else if (c == 'r') cp = '\r'; else if (c == 'b') cp = '\b'; else if (c == 'f') cp = '\f';
        else if (c == 'u') {
            cp = 0; if (e - p < 4) return NULL;
            for (int i = 0; i < 4; i++) { int v = lume_res_hexv(p[i]); cp = cp * 16 + (unsigned long)(v < 0 ? 0 : v); }
            p += 4;
            if (cp >= 0xD800 && cp < 0xDC00 && e - p >= 6 && p[0] == '\\' && p[1] == 'u') {
                unsigned long lo = 0; for (int i = 0; i < 4; i++) { int v = lume_res_hexv(p[2 + i]); lo = lo * 16 + (unsigned long)(v < 0 ? 0 : v); }
                if (lo >= 0xDC00 && lo < 0xE000) { cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00); p += 6; }
            }
        } else cp = (unsigned char)c;   // \" \\ \/
        char tmp[4]; int m = lume_res_utf8(cp, tmp);
        if (k + m < outN) { for (int i = 0; i < m; i++) out[k++] = tmp[i]; }
    }
    if (p >= e) return NULL;
    out[k] = 0; return p + 1;
}
// p no começo de um valor: devolve o ponto depois dele (NULL se cortou). Objetos e listas são pulados por inteiro.
static inline const char* lume_res_json_pula(const char* p, const char* e) {
    p = lume_res_json_pula_branco(p, e); if (p >= e) return NULL;
    if (*p == '"') { char d[2]; const char* q = lume_res_json_texto(p, e, d, 2); return q; }
    if (*p == '{' || *p == '[') {
        int prof = 0;
        while (p < e) {
            if (*p == '"') { char d[2]; p = lume_res_json_texto(p, e, d, 2); if (!p) return NULL; continue; }
            if (*p == '{' || *p == '[') prof++; else if (*p == '}' || *p == ']') { prof--; if (prof == 0) return p + 1; }
            p++;
        }
        return NULL;
    }
    while (p < e && *p != ',' && *p != '}' && *p != ']') p++;
    return p;
}
// Dentro de um objeto { ... } começado em p: acha as chaves name, source e size. Devolve o ponto depois do '}' (NULL se cortou).
static inline const char* lume_res_json_arquivo(const char* p, const char* e, char* nome, int nomeN, char* fonte, int fonteN, long long* tam) {
    nome[0] = fonte[0] = 0; *tam = 0;
    p = lume_res_json_pula_branco(p, e); if (p >= e || *p != '{') return NULL;
    p++;
    for (;;) {
        p = lume_res_json_pula_branco(p, e);
        while (p < e && *p == ',') p = lume_res_json_pula_branco(p + 1, e);
        if (p >= e) return NULL;
        if (*p == '}') return p + 1;
        if (*p != '"') return NULL;
        char chave[40]; p = lume_res_json_texto(p, e, chave, sizeof chave); if (!p) return NULL;
        p = lume_res_json_pula_branco(p, e); if (p >= e || *p != ':') return NULL;
        p = lume_res_json_pula_branco(p + 1, e); if (p >= e) return NULL;
        if (!strcmp(chave, "name") && *p == '"') { p = lume_res_json_texto(p, e, nome, nomeN); if (!p) return NULL; }
        else if (!strcmp(chave, "source") && *p == '"') { p = lume_res_json_texto(p, e, fonte, fonteN); if (!p) return NULL; }
        else if (!strcmp(chave, "size")) {
            char num[40] = ""; const char* q;
            if (*p == '"') { q = lume_res_json_texto(p, e, num, sizeof num); if (!q) return NULL; }
            else { q = lume_res_json_pula(p, e); if (!q) return NULL; int k = 0; for (const char* c = p; c < q && k < (int)sizeof num - 1; c++) num[k++] = *c; num[k] = 0; }
            *tam = atoll(num); p = q;
        } else { p = lume_res_json_pula(p, e); if (!p) return NULL; }
    }
}
// Acha a lista "files": [ ... ] e devolve o ponto depois do '['. NULL se não tem.
static inline const char* lume_res_json_lista_files(const char* h, int hn) {
    const char* e = h + hn;
    for (const char* p = h; p && p < e;) {
        p = strstr(p, "\"files\"");
        if (!p || p >= e) return NULL;
        const char* q = lume_res_json_pula_branco(p + 7, e);
        if (q < e && *q == ':') { q = lume_res_json_pula_branco(q + 1, e); if (q < e && *q == '[') return q + 1; }
        p += 7;
    }
    return NULL;
}

// Pixeldrain (lista): o primeiro arquivo da lista.
static inline void lume_res_pixel_lista(const char* h, int hn, LumeRes* r) {
    const char* e = h + hn; const char* p = lume_res_json_lista_files(h, hn);
    if (p) {
        p = lume_res_json_pula_branco(p, e);
        const char* fim = p ? lume_res_json_pula(p, e) : NULL; if (!fim) fim = e;
        for (const char* q = p; q && q < fim;) {
            q = strstr(q, "\"id\""); if (!q || q >= fim) break;
            const char* v = lume_res_json_pula_branco(q + 4, e);
            if (v < e && *v == ':') {
                v = lume_res_json_pula_branco(v + 1, e);
                char id[120]; if (v < e && *v == '"' && lume_res_json_texto(v, e, id, sizeof id)) {
                    char bom[120]; if (lume_res_id(id, bom, sizeof bom) && !id[(int)strlen(bom)]) {
                        char url[300]; snprintf(url, sizeof url, "https://pixeldrain.com/api/file/%s", bom); lume_res_direto(r, url, ""); return;
                    }
                }
            }
            q += 4;
        }
    }
    lume_res_para(r, LUME_RES_SUMIU, "O Pixeldrain diz que esta lista não existe mais.");
}

static inline int lume_res_nome_lixo(const char* n) {   // arquivos que o archive.org cria sozinho
    int k = (int)strlen(n);
    if (lume_res_acha(n, k, "__ia_thumb")) return 1;
    static const char* const fim[] = {"_meta.xml", "_meta.sqlite", "_files.xml", "_files.sqlite", "_reviews.xml", "_reviews.sqlite"};
    for (int i = 0; i < 6; i++) { int m = (int)strlen(fim[i]); if (k >= m && !strcmp(n + k - m, fim[i])) return 1; }
    return 0;
}
// archive.org (metadata): o maior arquivo source=original. O primeiro de maior tamanho vence os empates.
static inline void lume_res_archive(const char* link, const char* h, int hn, LumeRes* r) {
    if (!lume_res_acha(h, hn, "\"metadata\"")) { lume_res_para(r, LUME_RES_SUMIU, "O archive.org diz que este item não existe."); return; }
    if (lume_res_acha(h, hn, "\"is_dark\"")) {
        const char* d = strstr(h, "\"is_dark\""); const char* v = d ? d + 9 : NULL;
        while (v && *v && (lume_res_branco(*v) || *v == ':')) v++;
        if (v && (!strncmp(v, "true", 4) || !strncmp(v, "\"true\"", 6))) { lume_res_para(r, LUME_RES_SUMIU, "O archive.org retirou este item do ar."); return; }
    }
    const char* e = h + hn; const char* p = lume_res_json_lista_files(h, hn);
    char melhor[500] = "", nome[500], fonte[40]; long long maior = -1, tam;
    while (p) {
        p = lume_res_json_pula_branco(p, e);
        while (p < e && *p == ',') p = lume_res_json_pula_branco(p + 1, e);
        if (p >= e || *p != '{') break;
        const char* q = lume_res_json_arquivo(p, e, nome, sizeof nome, fonte, sizeof fonte, &tam);
        if (!q) break;   // cortou no meio de um arquivo: vale o que já foi lido
        p = q;
        if (strcmp(fonte, "original") != 0 || !nome[0] || lume_res_nome_lixo(nome)) continue;
        if (tam > maior) { maior = tam; snprintf(melhor, sizeof melhor, "%s", nome); }
    }
    if (!melhor[0]) { lume_res_para(r, LUME_RES_SUMIU, "O item do archive.org existe, mas não tem arquivos."); return; }
    char id[300], bruto[300]; const char* c = lume_res_caminho(link) + 9; int k = 0;
    while (c[k] && c[k] != '/' && c[k] != '?' && c[k] != '#' && k < (int)sizeof bruto - 1) { bruto[k] = c[k]; k++; }
    bruto[k] = 0; lume_res_urldec(bruto);
    char arq[1100];
    if (lume_res_urlenc(bruto, (int)strlen(bruto), id, sizeof id, 0) < 0 || lume_res_urlenc(melhor, (int)strlen(melhor), arq, sizeof arq, 1) < 0) { lume_res_para(r, LUME_RES_BLOQUEADO, "O nome do arquivo no archive.org é grande demais."); return; }
    char url[1600]; snprintf(url, sizeof url, "https://archive.org/download/%s/%s", id, arq);
    lume_res_direto(r, url, "");
}

// ---------------------------------------------------------------- BlueRoms
// O link do arquivo (files.blueroms.ws/<console>/<pasta>/<arquivo>?expires=..&sig=..) vence. O link novo vem do botão
// "Download Now": página do jogo (/game/<console>/<endereço>) -> página /download/<código> -> link assinado novo para o
// MESMO caminho. O endereço da página vem do nome da pasta; como o site tem exceções, até 4 endereços são testados, e
// o link novo só vale se o caminho do arquivo for exatamente o mesmo (nunca baixa outro jogo).
static inline int lume_res_blue_partes(const char* link, char* sys, int sn, char* pasta, int pn) {
    char host[128]; if (!lume_res_host(link, host, sizeof host) || strcmp(host, "files.blueroms.ws")) return 0;
    const char* c = lume_res_caminho(link); if (*c != '/') return 0; c++;
    int k = 0; while (c[k] && c[k] != '/' && c[k] != '?' && k < sn - 1) { sys[k] = c[k]; k++; } sys[k] = 0; if (!k || c[k] != '/') return 0;
    c += k + 1; k = 0; while (c[k] && c[k] != '/' && c[k] != '?' && k < pn - 1) { pasta[k] = c[k]; k++; } pasta[k] = 0; if (!k || c[k] != '/') return 0;
    lume_res_urldec(pasta); return 1;
}
// minúsculas; cada sequência de caracteres que não é letra/número vira um "_"; sem "_" nas pontas.
static inline void lume_res_blue_junta(const char* s, char* out, int n) {
    int k = 0, sep = 0;
    for (; *s && k < n - 1; s++) {
        char c = lume_res_min(*s);
        if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) { if (sep && k && k < n - 2) out[k++] = '_'; sep = 0; out[k++] = c; }
        else sep = 1;
    }
    out[k] = 0;
}
// Endereço número "qual" da página do jogo: 0 nome sem região, 1 o mesmo com "__", 2 nome + região, 3 tudo. 0 = acabou.
static inline int lume_res_blue_slug(const char* pasta, int qual, char* out, int n) {
    char nome[300], reg[160], base[300], r2[160]; int a = 0, r = 0, dentro = 0;
    for (const char* p = pasta; *p; p++) {
        if (*p == '(' || *p == '[') { dentro++; if (r < (int)sizeof reg - 2) reg[r++] = ' '; continue; }
        if (*p == ')' || *p == ']') { if (dentro) dentro--; continue; }
        if (dentro) { if (r < (int)sizeof reg - 2) reg[r++] = *p; } else if (a < (int)sizeof nome - 1) nome[a++] = *p;
    }
    nome[a] = 0; reg[r] = 0; lume_res_blue_junta(nome, base, sizeof base); lume_res_blue_junta(reg, r2, sizeof r2);
    if (!base[0]) return 0;
    if (qual == 0) snprintf(out, (size_t)n, "%s", base);
    else if (qual == 1) snprintf(out, (size_t)n, "%s__", base);
    else if (qual == 2 && r2[0]) snprintf(out, (size_t)n, "%s_%s", base, r2);
    else if (qual == 3 && r2[0]) lume_res_blue_junta(pasta, out, n);
    else return 0;
    return 1;
}
// Pede a página do jogo no endereço número r->tentativa; acabaram os endereços: o jogo não foi achado.
static inline void lume_res_blue_tenta(const char* link, LumeRes* r) {
    char sys[32], pasta[300], slug[300], url[700];
    while (r->tentativa < 4) {
        if (lume_res_blue_partes(link, sys, sizeof sys, pasta, sizeof pasta) && lume_res_blue_slug(pasta, r->tentativa, slug, sizeof slug)) {
            snprintf(url, sizeof url, LUME_RES_BLUE_SITE "/game/%s/%s", sys, slug);
            int t = r->tentativa; lume_res_pedir(r, LUME_RES_F_BLUE_JOGO, url); r->tentativa = t; return;
        }
        r->tentativa++;
    }
    lume_res_para(r, LUME_RES_SUMIU, "Não achei este jogo no BlueRoms para pegar um link novo (o nome mudou ou ele saiu do site).");
}
// Página do jogo: o botão "Download Now" leva a /download/<código>.
static inline void lume_res_blue_jogo(const char* link, const char* h, int hn, LumeRes* r) {
    const char* p = lume_res_acha(h, hn, "href=\"/download/");
    if (!p) {
        if (lume_res_algum(h, hn, LUME_RES_ROBO)) { lume_res_para(r, LUME_RES_BLOQUEADO, "O BlueRoms pediu verificação de robô. Abra o jogo no navegador do PC."); return; }
        r->tentativa++; lume_res_blue_tenta(link, r); return;   // página de outro jogo ou sem botão: próximo endereço
    }
    p += 6; char cam[600]; int k = 0;
    while (p + k < h + hn && p[k] != '"' && k < (int)sizeof cam - 1) { cam[k] = p[k]; k++; }
    cam[k] = 0; lume_res_entidades(cam);
    char url[700]; snprintf(url, sizeof url, LUME_RES_BLUE_SITE "%s", cam);
    int t = r->tentativa; lume_res_pedir(r, LUME_RES_F_BLUE_DL, url); r->tentativa = t;
}
// Página /download/: o link assinado novo do MESMO caminho do link vencido.
static inline void lume_res_blue_dl(const char* link, const char* pedido, const char* h, int hn, LumeRes* r) {
    char velho[1600]; lume_res_copia(velho, (int)sizeof velho, lume_res_caminho(link));
    char* q = strchr(velho, '?'); if (q) *q = 0; lume_res_urldec(velho);
    const char* fim = h + hn;
    for (const char* p = h; (p = lume_res_acha(p, (int)(fim - p), "https://files.blueroms.ws/")) != NULL; p++) {
        char u[1600]; int k = 0;
        while (p + k < fim && p[k] != '"' && p[k] != '\'' && p[k] != '<' && !lume_res_branco(p[k]) && k < (int)sizeof u - 1) { u[k] = p[k]; k++; }
        u[k] = 0; lume_res_entidades(u);
        char cam[1600]; lume_res_copia(cam, (int)sizeof cam, lume_res_caminho(u)); char* x = strchr(cam, '?'); if (x) *x = 0; lume_res_urldec(cam);
        if (!strcmp(cam, velho)) { lume_res_direto(r, u, pedido); return; }
    }
    if (lume_res_algum(h, hn, LUME_RES_ROBO)) { lume_res_para(r, LUME_RES_BLOQUEADO, "O BlueRoms pediu verificação de robô. Abra o jogo no navegador do PC."); return; }
    r->tentativa++; lume_res_blue_tenta(link, r);   // a página era de outra versão do jogo: próximo endereço
}

// Segundo passo: com a página pedida (pedido) e o texto dela (corpo, tamanho len), tira o link direto ou o próximo pedido.
// corpo == NULL quer dizer que a resposta não era texto: o endereço pedido já é o próprio arquivo.
// Atenção: "pedido" não pode ser o mesmo vetor que r->url (o resultado é gravado em r).
static inline void lume_resolve_proximo(const char* link, int fase, const char* pedido, const char* corpo, int len, LumeRes* r) {
    if (!corpo) {
        if (fase == LUME_RES_F_MEDIAFIRE || fase == LUME_RES_F_DRIVE || fase == LUME_RES_F_SENDSPACE) { lume_res_direto(r, pedido, fase == LUME_RES_F_SENDSPACE ? link : ""); return; }
        lume_res_para(r, LUME_RES_BLOQUEADO, "O site respondeu algo que o Lume não entende.");
        return;
    }
    if (fase == LUME_RES_F_MEDIAFIRE) lume_res_mediafire(corpo, len, r);
    else if (fase == LUME_RES_F_DRIVE) lume_res_drive(corpo, len, r);
    else if (fase == LUME_RES_F_SENDSPACE) lume_res_sendspace(link, corpo, len, r);
    else if (fase == LUME_RES_F_PIXEL_LISTA) lume_res_pixel_lista(corpo, len, r);
    else if (fase == LUME_RES_F_ARCHIVE) lume_res_archive(link, corpo, len, r);
    else if (fase == LUME_RES_F_BLUE_JOGO) lume_res_blue_jogo(link, corpo, len, r);
    else if (fase == LUME_RES_F_BLUE_DL) lume_res_blue_dl(link, pedido, corpo, len, r);
    else lume_res_direto(r, link, "");
}
// A página respondeu com erro HTTP: 404/410 = sumiu; 401/403 = pede verificação/login. Devolve 1 se r já tem a resposta final,
// 0 se é um erro passageiro (429, 5xx…) e vale tentar de novo.
static inline int lume_resolve_http(int status, LumeRes* r) {
    if (status == 404 || status == 410) { lume_res_para(r, LUME_RES_SUMIU, "O site diz que este arquivo não existe mais (a página não foi encontrada)."); return 1; }
    if (status == 401 || status == 403) { lume_res_para(r, LUME_RES_BLOQUEADO, "O site recusou abrir a página do link (pode estar pedindo verificação, captcha ou login). Abra o link no navegador do PC."); return 1; }
    return 0;
}

// Busca uma página: devolve o status HTTP (200..) ou 0 se a rede falhou (explique em why) ou LUME_RES_CANCELADO.
// Em 2xx: *corpo = texto (malloc, liberado por lume_resolve_link) ou NULL com *naoTexto = 1 se a resposta não era texto.
typedef int (*LumeResBusca)(void* user, const char* url, char** corpo, int* len, int* naoTexto, char* why, int whyN);

// Faz tudo: do link da lista ao link direto, pedindo as páginas que faltarem pela função de busca.
// LUME_RES_OK: r->url é o link a baixar (igual ao da lista se o site é desconhecido) e r->referer o Referer, se houver.
// LUME_RES_REDE: não deu para abrir a página agora; vale tentar de novo.
// LUME_RES_PARAR: não adianta insistir (captcha, link removido, login…); why e r->nota explicam em português.
static inline int lume_resolve_link(const char* link, LumeResBusca busca, void* user, LumeRes* r, char* why, int whyN) {
    if (why && whyN > 0) why[0] = 0;
    lume_resolve_inicio(link, r);
    for (int passo = 0; r->acao == LUME_RES_PEDIR && passo < LUME_RES_PASSOS; passo++) {
        char pedido[1600]; lume_res_copia(pedido, (int)sizeof pedido, r->url);
        int fase = r->fase, len = 0, naoTexto = 0; char* corpo = NULL; char erro[160] = "";
        int st = busca(user, pedido, &corpo, &len, &naoTexto, erro, (int)sizeof erro);
        if (st == LUME_RES_CANCELADO) { free(corpo); lume_res_para(r, LUME_RES_BLOQUEADO, ""); if (why && whyN > 0) why[0] = 0; return LUME_RES_PARAR; }
        if (st >= 200 && st < 300 && (naoTexto || (corpo && len > 0))) lume_resolve_proximo(link, fase, pedido, naoTexto ? NULL : corpo, len, r);
        else if (st == 404 && fase == LUME_RES_F_BLUE_JOGO) { r->tentativa++; lume_res_blue_tenta(link, r); }   // próximo endereço
        else if (st >= 400 && lume_resolve_http(st, r)) { /* r já tem a resposta final */ }
        else {
            free(corpo);
            if (why && whyN > 0) snprintf(why, (size_t)whyN, "Não consegui abrir a página do link (%s)", erro[0] ? erro : st > 0 ? "resposta vazia ou erro do servidor" : "sem resposta");
            return LUME_RES_REDE;
        }
        free(corpo);
    }
    if (r->acao == LUME_RES_PEDIR) { lume_res_para(r, LUME_RES_BLOQUEADO, "O link passou por páginas demais sem chegar ao arquivo."); }
    if (r->acao == LUME_RES_DIRETO) return LUME_RES_OK;
    if (why && whyN > 0) snprintf(why, (size_t)whyN, "%s", r->nota);
    return LUME_RES_PARAR;
}
