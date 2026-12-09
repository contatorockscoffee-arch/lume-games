// 2026-12-09: downloads do Internet Archive vão direto do archive.org (antes passavam pelo relay do
// servidor e cada byte virava saída paga no Railway). O aparelho manda o cabeçalho Cookie da sessão do
// Archive só para archive.org e *.archive.org: num redirecionamento para outro site o Cookie sai.
// Sem dependências, para testar no Linux (ps4/tests/test_archive_direto.sh).
#pragma once
#include <string.h>
#include <strings.h>

// 1 = archive.org ou um subdomínio dele (ia800000.us.archive.org).
static inline int lume_archive_host(const char* host) {
    if (!host) return 0;
    size_t n = strlen(host);
    if (n == 11 && !strcasecmp(host, "archive.org")) return 1;
    return n > 12 && !strcasecmp(host + n - 12, ".archive.org");
}
// Host de uma URL http(s) (sem porta). 0 se a URL não for http(s).
static inline int lume_archive_url_host(const char* url, char* host, int n) {
    if (!url || n <= 0) return 0;
    const char* p = strstr(url, "://"); if (!p || (strncasecmp(url, "https://", 8) && strncasecmp(url, "http://", 7))) return 0;
    p += 3; int k = 0; while (p[k] && p[k] != '/' && p[k] != '?' && p[k] != '#' && p[k] != ':' && k < n - 1) { host[k] = p[k]; k++; } host[k] = 0;
    return k > 0;
}
// Copia os cabeçalhos ("Nome: valor\r\n"...) sem as linhas Cookie:. Devolve 1 se tirou alguma.
static inline int lume_tira_cookie(const char* hdrs, char* out, int n) {
    int j = 0, tirou = 0; if (n <= 0) return 0; out[0] = 0; if (!hdrs) return 0;
    for (const char* p = hdrs; *p;) {
        const char* e = strchr(p, '\n'); size_t len = e ? (size_t)(e - p + 1) : strlen(p);
        if (!strncasecmp(p, "cookie:", 7)) tirou = 1;
        else if (j + (int)len < n) { memcpy(out + j, p, len); j += (int)len; out[j] = 0; }
        p += len;
    }
    return tirou;
}
// Lê "cookie":"..." da resposta de /archive/cookie e monta "Cookie: ...\r\n". 0 se não veio cookie
// ou se ele tem quebra de linha (não deixa injetar outro cabeçalho).
static inline int lume_archive_cookie_hdr(const char* json, char* out, int n) {
    if (n <= 0) return 0;
    out[0] = 0;
    if (!json) return 0;
    const char* p = strstr(json, "\"cookie\""); if (!p) return 0;
    p = strchr(p + 8, ':'); if (!p) return 0; p++; while (*p == ' ') p++; if (*p != '"') return 0; p++;
    const char* pre = "Cookie: "; int j = (int)strlen(pre); if (j + 4 > n) return 0; memcpy(out, pre, (size_t)j);
    while (*p && *p != '"') {
        char c = *p; if (c == '\\' && p[1]) { p++; c = *p; }
        if (c == '\r' || c == '\n' || (unsigned char)c < 32) { out[0] = 0; return 0; }
        if (j >= n - 3) { out[0] = 0; return 0; }
        out[j++] = c; p++;
    }
    if (*p != '"' || j == (int)strlen(pre)) { out[0] = 0; return 0; }
    out[j++] = '\r'; out[j++] = '\n'; out[j] = 0; return 1;
}
