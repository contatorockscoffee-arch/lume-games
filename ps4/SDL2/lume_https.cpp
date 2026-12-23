// Cliente HTTPS com BearSSL (ver lume_https.h). Não usa libc além do que a BearSSL já usa,
// para compilar igual no PS4 e no teste em WebAssembly (tools/https-test).
#include "lume_https.h"
#include "lume_core.h"   // lume_alloc / lume_free
#include "bearssl.h"
#include "lume_archive_cookie.h"   // o Cookie do Archive só vai para archive.org

// ---------------------------------------------------------------- utilidades de texto
static int hlen(const char* s) { int n = 0; while (s && s[n]) n++; return n; }
static void hcpy(char* d, int n, const char* s) { int i = 0; if (n <= 0) return; while (s && s[i] && i < n - 1) { d[i] = s[i]; i++; } d[i] = 0; }
static void happ(char* d, int n, const char* s) { int k = hlen(d); hcpy(d + k, n - k, s); }
static void happInt(char* d, int n, long long v) { char t[24]; int k = 0; bool neg = v < 0; if (neg) v = -v; do { t[k++] = (char)('0' + v % 10); v /= 10; } while (v); if (neg) t[k++] = '-'; char r[24]; for (int i = 0; i < k; i++) r[i] = t[k - 1 - i]; r[k] = 0; happ(d, n, r); }
static char lower(char c) { return (c >= 'A' && c <= 'Z') ? (char)(c + 32) : c; }
static bool startsCI(const char* s, const char* p) { while (*p) { if (lower(*s) != lower(*p)) return false; s++; p++; } return true; }
static bool endsCI(const char* s, const char* suffix) {
    int n = hlen(s), m = hlen(suffix); if (m > n) return false;
    s += n - m; while (*suffix) { if (lower(*s++) != lower(*suffix++)) return false; }
    return true;
}
static void hmemcpy(void* d, const void* s, size_t n) { unsigned char* a = (unsigned char*)d; const unsigned char* b = (const unsigned char*)s; while (n--) *a++ = *b++; }

// ---------------------------------------------------------------- verificação do certificado
// 2026-12-23: o servidor só é aceito se a cadeia chegar a uma autoridade raiz conhecida (lume_cas.gen.h), dentro da
// validade e com o nome certo. Antes qualquer certificado passava (quem estivesse na rede lia a senha e o token).
// O envelope em volta do x509_minimal da BearSSL só faz duas coisas:
// - anyName: CDN oficial da PlayStation, cujo certificado não traz o nome gs2.*. A cadeia continua obrigatória
//   (o x509_minimal recebe nome vazio; ignorar o erro de nome não serve, porque ele para antes de ver a cadeia).
// - certificado repetido em seguida (servidor mal configurado, ex.: sendspace) é pulado: a BearSSL recusaria a cadeia.
// - pin: certificado autoassinado do servidor da própria pessoa, confiado à mão pela impressão digital SHA-256.
#ifndef LUME_CA_HEADER   // os testes usam uma autoridade inventada
#define LUME_CA_HEADER "lume_cas.gen.h"
#endif
#include LUME_CA_HEADER

struct Check { const br_x509_class* vtable; br_x509_minimal_context* inner; bool anyName; const char* pin; int certs; unsigned char* buf; size_t len, cap; unsigned char last[32]; char fp[65]; };
static void ck_start_chain(const br_x509_class** c, const char* name) {
    Check* x = (Check*)c; x->certs = 0; x->fp[0] = 0;
    x->inner->vtable->start_chain(&x->inner->vtable, (x->anyName || x->pin) ? 0 : name);
}
// cada certificado é juntado inteiro antes de ir para o x509_minimal (sem memória = não vai, e a cadeia é recusada)
static void ck_drop(Check* x) { if (x->buf) lume_free(x->buf); x->buf = 0; x->len = x->cap = 0; }
static void ck_start_cert(const br_x509_class** c, uint32_t len) {
    Check* x = (Check*)c; ck_drop(x);
    if (len && len <= 65536) { x->buf = (unsigned char*)lume_alloc(len); if (x->buf) x->cap = len; }
}
static void ck_append(const br_x509_class** c, const unsigned char* b, size_t len) {
    Check* x = (Check*)c; if (x->len + len <= x->cap) { hmemcpy(x->buf + x->len, b, len); x->len += len; }
}
static void ck_end_cert(const br_x509_class** c) {
    Check* x = (Check*)c; if (!x->buf) return;
    br_sha256_context sha; br_sha256_init(&sha); br_sha256_update(&sha, x->buf, x->len);
    unsigned char h[32]; br_sha256_out(&sha, h);
    bool repetido = x->certs > 0; for (int i = 0; i < 32; i++) if (h[i] != x->last[i]) repetido = false;
    if (!repetido) {
        for (int i = 0; i < 32; i++) x->last[i] = h[i];
        if (!x->certs++) { static const char* hx = "0123456789ABCDEF"; for (int i = 0; i < 32; i++) { x->fp[i * 2] = hx[h[i] >> 4]; x->fp[i * 2 + 1] = hx[h[i] & 15]; } x->fp[64] = 0; }
        x->inner->vtable->start_cert(&x->inner->vtable, (uint32_t)x->len);
        x->inner->vtable->append(&x->inner->vtable, x->buf, x->len);
        x->inner->vtable->end_cert(&x->inner->vtable);
    }
    ck_drop(x);
}
// pin = uma ou mais impressões (64 dígitos hexadecimais; ':' é ignorado; separadas por espaço ou vírgula)
static bool pinMatches(const char* pin, const char* fp) {
    if (!pin || !fp[0]) return false;
    while (*pin) {
        while (*pin == ' ' || *pin == ',') pin++;
        int k = 0; bool igual = true;
        for (; *pin && *pin != ' ' && *pin != ','; pin++) { if (*pin == ':') continue; if (k >= 64 || lower(*pin) != lower(fp[k])) igual = false; k++; }
        if (igual && k == 64) return true;
    }
    return false;
}
static unsigned ck_end_chain(const br_x509_class** c) {
    Check* x = (Check*)c;
    unsigned r = x->inner->vtable->end_chain(&x->inner->vtable);
    if (x->pin) return (r == 0 || r == BR_ERR_X509_NOT_TRUSTED) && pinMatches(x->pin, x->fp) ? 0 : (r ? r : BR_ERR_X509_NOT_TRUSTED);
    return r;
}
static const br_x509_pkey* ck_get_pkey(const br_x509_class* const* c, unsigned* usages) {
    const Check* x = (const Check*)c; return x->inner->vtable->get_pkey(&x->inner->vtable, usages);
}
static const br_x509_class CK_VTABLE = { sizeof(Check), ck_start_chain, ck_start_cert, ck_append, ck_end_cert, ck_end_chain, ck_get_pkey };

// Endereço da rede de casa (ou o próprio aparelho): só nesses a senha pode ir por http:// sem criptografia.
static bool hostDeCasa(const char* h) {
    int ip[4] = {0, 0, 0, 0}, parte = 0, dig = 0; bool num = true, ponto = false;
    for (const char* p = h; *p; p++) {
        if (*p >= '0' && *p <= '9') { if (parte < 4) ip[parte] = ip[parte] * 10 + (*p - '0'); if (++dig > 3) num = false; }
        else if (*p == '.') { ponto = true; parte++; dig = 0; }
        else num = false;
    }
    if (num && parte == 3)
        return ip[0] == 10 || ip[0] == 127 || (ip[0] == 192 && ip[1] == 168) || (ip[0] == 172 && ip[1] >= 16 && ip[1] <= 31)
            || (ip[0] == 169 && ip[1] == 254) || (ip[0] == 100 && ip[1] >= 64 && ip[1] <= 127);
    return !ponto || endsCI(h, ".local") || endsCI(h, ".lan") || endsCI(h, ".home.arpa");
}
// Tira as linhas "Authorization:". Devolve true se tirou alguma.
static bool semSenha(const char* hdrs, char* out, int n) {
    bool tirou = false; int j = 0; out[0] = 0;
    for (const char* p = hdrs; *p;) {
        const char* e = p; while (*e && *e != '\n') e++; if (*e) e++;
        int len = (int)(e - p);
        if (startsCI(p, "authorization:")) tirou = true;
        else if (j + len < n) { hmemcpy(out + j, p, (size_t)len); j += len; out[j] = 0; }
        p = e;
    }
    return tirou;
}

// ---------------------------------------------------------------- URL
struct Url { bool tls; char host[256]; int port; char path[3072]; };
static bool parseUrl(const char* u, Url& o) {
    if (startsCI(u, "https://")) { o.tls = true; o.port = 443; u += 8; }
    else if (startsCI(u, "http://")) { o.tls = false; o.port = 80; u += 7; }
    else return false;
    int k = 0; while (*u && *u != '/' && *u != '?' && *u != ':' && k < 255) o.host[k++] = *u++; o.host[k] = 0;
    if (!k) return false;
    if (*u == ':') { u++; int p = 0; while (*u >= '0' && *u <= '9') p = p * 10 + (*u++ - '0'); if (p > 0) o.port = p; }
    if (*u == '/') hcpy(o.path, sizeof o.path, u);
    else { o.path[0] = '/'; hcpy(o.path + 1, (int)sizeof o.path - 1, u); }
    return true;
}

// ---------------------------------------------------------------- conexão (TLS ou texto puro)
struct Conn {
    LumeNet* net; int h; bool tls;
    br_ssl_client_context* sc; br_x509_minimal_context* xc; Check ck; unsigned char* iobuf; br_sslio_context io;
};
static int lowRead(void* ctx, unsigned char* b, size_t len) { Conn* c = (Conn*)ctx; int r = c->net->read(c->net->user, c->h, b, len); return r <= 0 ? -1 : r; }
static int lowWrite(void* ctx, const unsigned char* b, size_t len) { Conn* c = (Conn*)ctx; int r = c->net->write(c->net->user, c->h, b, len); return r <= 0 ? -1 : r; }

static void connFree(Conn& c) {
    if (c.sc) ck_drop(&c.ck);
    if (c.h >= 0) { c.net->close(c.net->user, c.h); c.h = -1; }
    if (c.sc) { lume_free(c.sc); c.sc = 0; }
    if (c.xc) { lume_free(c.xc); c.xc = 0; }
    if (c.iobuf) { lume_free(c.iobuf); c.iobuf = 0; }
}

static void tlsWhy(Conn& c, const char* host, char* why, int whyLen) {
    int e = br_ssl_engine_last_error(&c.sc->eng);
    hcpy(why, whyLen, host); happ(why, whyLen, ": TLS falhou (BearSSL ");
    happInt(why, whyLen, e); happ(why, whyLen, e >= 32 && e < 64 ? ", certificado)" : (e == BR_ERR_IO ? ", conexão caiu)" : ")"));
    // certificado recusado: diz o motivo (e a impressão, para quem quiser confiar no próprio servidor)
    if (e == BR_ERR_X509_EXPIRED || e == BR_ERR_X509_TIME_UNKNOWN) happ(why, whyLen, " fora da validade: confira data e hora do aparelho");
    else if (e == BR_ERR_X509_BAD_SERVER_NAME) happ(why, whyLen, " de outro endereço");
    else if (e == BR_ERR_X509_NOT_TRUSTED && c.ck.fp[0]) { happ(why, whyLen, " não reconhecido "); happ(why, whyLen, c.ck.fp); }
}

static bool connOpen(Conn& c, const Url& u, LumeNet* net, const char* pin, char* why, int whyLen) {
    c.net = net; c.h = -1; c.tls = u.tls; c.sc = 0; c.xc = 0; c.iobuf = 0;
    c.h = net->connect(net->user, u.host, u.port, why, whyLen);
    if (c.h < 0) return false;
    if (!u.tls) return true;
    c.sc = (br_ssl_client_context*)lume_alloc(sizeof(br_ssl_client_context));
    c.xc = (br_x509_minimal_context*)lume_alloc(sizeof(br_x509_minimal_context));
    c.iobuf = (unsigned char*)lume_alloc(BR_SSL_BUFSIZE_BIDI);
    if (!c.sc || !c.xc || !c.iobuf) { hcpy(why, whyLen, "Sem memória para o TLS"); connFree(c); return false; }
    br_ssl_client_init_full(c.sc, c.xc, LUME_CAS, LUME_CAS_N);
    uint32_t days = 0, secs = 0; net->now(net->user, &days, &secs);
    if (days) br_x509_minimal_set_time(c.xc, days, secs);
    c.ck.vtable = &CK_VTABLE; c.ck.inner = c.xc; c.ck.certs = 0; c.ck.buf = 0; c.ck.len = c.ck.cap = 0; c.ck.fp[0] = 0; c.ck.pin = pin;
    c.ck.anyName = endsCI(u.host, ".playstation.net") || endsCI(u.host, ".playstation.com");
    br_ssl_engine_set_x509(&c.sc->eng, &c.ck.vtable);
    br_ssl_engine_set_buffer(&c.sc->eng, c.iobuf, BR_SSL_BUFSIZE_BIDI, 1);
    unsigned char seed[48]; net->entropy(net->user, seed, sizeof seed);
    br_ssl_engine_inject_entropy(&c.sc->eng, seed, sizeof seed);
    if (!br_ssl_client_reset(c.sc, u.host, 0)) { tlsWhy(c, u.host, why, whyLen); connFree(c); return false; }
    br_sslio_init(&c.io, &c.sc->eng, lowRead, &c, lowWrite, &c);
    return true;
}

static int connRead(Conn& c, unsigned char* b, size_t len) {
    if (!c.tls) return c.net->read(c.net->user, c.h, b, len);
    int r = br_sslio_read(&c.io, b, len);
    if (r < 0) { int e = br_ssl_engine_last_error(&c.sc->eng); return e == BR_ERR_OK ? 0 : -1; } // fechamento limpo = fim
    return r;
}
static bool connWriteAll(Conn& c, const unsigned char* b, size_t len) {
    if (!c.tls) { while (len) { int r = c.net->write(c.net->user, c.h, b, len); if (r <= 0) return false; b += r; len -= (size_t)r; } return true; }
    return br_sslio_write_all(&c.io, b, len) == 0 && br_sslio_flush(&c.io) == 0;
}

// ---------------------------------------------------------------- HTTP
static long long parseDec(const char* s) { while (*s == ' ' || *s == '\t') s++; long long v = 0; while (*s >= '0' && *s <= '9') v = v * 10 + (*s++ - '0'); return v; }
static long long parseHex(const char* s, bool* ok) {
    long long v = 0; int n = 0;
    for (;; s++, n++) { char c = lower(*s); int d = (c >= '0' && c <= '9') ? c - '0' : ((c >= 'a' && c <= 'f') ? c - 'a' + 10 : -1); if (d < 0) break; v = v * 16 + d; }
    *ok = n > 0; return v;
}

// Leitor com buffer para o corpo (cabeçalhos já consumidos).
struct Body { Conn* c; unsigned char buf[16384]; int pos, end; bool eof; };
static int bodyFill(Body& b) { if (b.eof) return 0; int r = connRead(*b.c, b.buf, sizeof b.buf); if (r <= 0) { b.eof = true; return r; } b.pos = 0; b.end = r; return r; }
static int bodyByte(Body& b) { if (b.pos >= b.end && bodyFill(b) <= 0) return -1; return b.buf[b.pos++]; }
static bool bodyLine(Body& b, char* out, int n) { int k = 0; for (;;) { int ch = bodyByte(b); if (ch < 0) return false; if (ch == '\n') break; if (ch != '\r' && k < n - 1) out[k++] = (char)ch; } out[k] = 0; return true; }

static int requestOnce(const Url& u, LumeNet* net, char* why, int whyLen, char* redirect, int redirLen,
                       const char* method = "GET", const unsigned char* sendBody = nullptr, size_t sendLen = 0, const char* ctype = nullptr, const char* pin = nullptr) {
    Conn c; if (!connOpen(c, u, net, pin, why, whyLen)) return c.tls && c.sc ? LUME_HTTPS_ERR_TLS : LUME_HTTPS_ERR_NET;
    char req[4096]; req[0] = 0;
    happ(req, sizeof req, method); happ(req, sizeof req, " "); happ(req, sizeof req, u.path); happ(req, sizeof req, " HTTP/1.1\r\nHost: "); happ(req, sizeof req, u.host);
    happ(req, sizeof req, "\r\nUser-Agent: Mozilla/5.0 (PlayStation 4) LumeHomebrew\r\n");
    // cabeçalhos extras (ex.: Authorization, Accept: application/json); o Accept padrão só entra se não houver outro
    bool hasAccept = false;
    if (net->extraHeaders) { for (const char* p = net->extraHeaders; *p; p++) if ((p == net->extraHeaders || p[-1] == '\n') && (p[0] == 'A' || p[0] == 'a') && (p[1] == 'c' || p[1] == 'C') && p[2] == 'c' && p[3] == 'e' && p[4] == 'p' && p[5] == 't' && p[6] == ':') hasAccept = true; }
    if (!hasAccept) happ(req, sizeof req, "Accept: */*\r\n");
    happ(req, sizeof req, "Accept-Encoding: identity\r\nConnection: close\r\n");
    if (net->extraHeaders) happ(req, sizeof req, net->extraHeaders);
    if (method[0] != 'G') { // POST/PUT: corpo com tamanho conhecido
        if (ctype) { happ(req, sizeof req, "Content-Type: "); happ(req, sizeof req, ctype); happ(req, sizeof req, "\r\n"); }
        happ(req, sizeof req, "Content-Length: "); happInt(req, sizeof req, (long long)sendLen); happ(req, sizeof req, "\r\n");
    }
    happ(req, sizeof req, "\r\n");
    bool sent = connWriteAll(c, (const unsigned char*)req, (size_t)hlen(req));
    if (sent && sendLen) sent = connWriteAll(c, sendBody, sendLen);
    if (!sent) {
        if (c.tls) tlsWhy(c, u.host, why, whyLen); else { hcpy(why, whyLen, u.host); happ(why, whyLen, ": falha ao enviar o pedido"); }
        int r = c.tls ? LUME_HTTPS_ERR_TLS : LUME_HTTPS_ERR_NET; connFree(c); return r;
    }
    // cabeçalhos
    Body* b = (Body*)lume_alloc(sizeof(Body)); if (!b) { connFree(c); return LUME_HTTPS_ERR_NET; }
    b->c = &c; b->pos = b->end = 0; b->eof = false;
    char line[4096]; int status = -1; long long clen = -1; bool chunked = false; redirect[0] = 0;
    if (!bodyLine(*b, line, sizeof line)) {
        if (c.tls) tlsWhy(c, u.host, why, whyLen); else { hcpy(why, whyLen, u.host); happ(why, whyLen, ": sem resposta"); }
        int r = c.tls ? LUME_HTTPS_ERR_TLS : LUME_HTTPS_ERR_NET; lume_free(b); connFree(c); return r;
    }
    if (startsCI(line, "HTTP/")) { const char* p = line; while (*p && *p != ' ') p++; status = (int)parseDec(p); }
    if (status < 100) { hcpy(why, whyLen, u.host); happ(why, whyLen, ": resposta HTTP inválida"); lume_free(b); connFree(c); return LUME_HTTPS_ERR_PROTO; }
    for (;;) {
        if (!bodyLine(*b, line, sizeof line)) { hcpy(why, whyLen, u.host); happ(why, whyLen, ": cabeçalhos incompletos"); lume_free(b); connFree(c); return LUME_HTTPS_ERR_PROTO; }
        if (!line[0]) break;
        if (startsCI(line, "content-length:")) clen = parseDec(line + 15);
        else if (startsCI(line, "transfer-encoding:")) { const char* p = line + 18; while (*p == ' ') p++; chunked = startsCI(p, "chunked"); }
        else if (startsCI(line, "location:")) { const char* p = line + 9; while (*p == ' ') p++; hcpy(redirect, redirLen, p); }
    }
    if (status >= 300 && status < 400 && redirect[0]) { lume_free(b); connFree(c); return status; }
    redirect[0] = 0;
    if (status < 200 || status >= 300) { lume_free(b); connFree(c); return status; }
    if (net->onHeaders && net->onHeaders(net->user, status, chunked ? -1 : clen)) { lume_free(b); connFree(c); return LUME_HTTPS_ABORTED; }
    // corpo
    int result = status;
    if (chunked) {
        for (;;) {
            bool ok = false; if (!bodyLine(*b, line, sizeof line)) { result = LUME_HTTPS_ERR_NET; break; }
            long long n = parseHex(line, &ok); if (!ok) { result = LUME_HTTPS_ERR_PROTO; break; }
            if (n == 0) break;
            while (n > 0) {
                if (b->pos >= b->end && bodyFill(*b) <= 0) { result = LUME_HTTPS_ERR_NET; break; }
                int take = b->end - b->pos; if (take > n) take = (int)n;
                if (net->onData(net->user, b->buf + b->pos, (size_t)take)) { result = LUME_HTTPS_ABORTED; break; }
                b->pos += take; n -= take;
            }
            if (result != status) break;
            bodyLine(*b, line, sizeof line); // CRLF depois do bloco
        }
    } else {
        long long got = 0;
        for (;;) {
            if (clen >= 0 && got >= clen) break;
            if (b->pos >= b->end) { int r = bodyFill(*b); if (r == 0 && clen < 0) break; if (r <= 0) { result = LUME_HTTPS_ERR_NET; break; } }
            int take = b->end - b->pos; if (clen >= 0 && take > clen - got) take = (int)(clen - got);
            if (net->onData(net->user, b->buf + b->pos, (size_t)take)) { result = LUME_HTTPS_ABORTED; break; }
            b->pos += take; got += take;
        }
    }
    if (result == LUME_HTTPS_ERR_NET) {
        if (c.tls && br_ssl_engine_last_error(&c.sc->eng) != BR_ERR_OK) tlsWhy(c, u.host, why, whyLen);
        else { hcpy(why, whyLen, u.host); happ(why, whyLen, ": a conexão caiu no meio do download"); }
    } else if (result == LUME_HTTPS_ERR_PROTO) { hcpy(why, whyLen, u.host); happ(why, whyLen, ": resposta em partes inválida"); }
    if (c.tls && result >= 0) br_sslio_close(&c.io);
    lume_free(b); connFree(c);
    return result;
}

extern "C" int lume_https_get(const char* url, LumeNet* net, char* why, int whyLen) {
    Url* u = (Url*)lume_alloc(sizeof(Url)); char* next = (char*)lume_alloc(3072); char* redir = (char*)lume_alloc(3072);
    if (!u || !next || !redir) { hcpy(why, whyLen, "Sem memória"); return LUME_HTTPS_ERR_NET; }
    hcpy(next, 3072, url); why[0] = 0;
    int result = LUME_HTTPS_ERR_REDIRECT;
    // 2026-12-09: o Cookie da sessão do Archive só vai para archive.org (lume_archive_cookie.h), e só com TLS.
    // 2026-12-23: a senha/token (Authorization) só vai para o endereço pedido (um redirecionamento para outro site não a
    // leva) e, sem TLS, só dentro da rede de casa. O pin também só vale para o endereço pedido.
    const char* hdrOrig = net->extraHeaders; char* semCookie = nullptr; char* semAuth = nullptr;
    char origem[256] = ""; int origemPorta = 0; bool origemTls = false, reteve = false;
    for (int hop = 0; hop < 8; hop++) {
        if (!parseUrl(next, *u)) { hcpy(why, whyLen, "Endereço inválido: "); happ(why, whyLen, next); result = LUME_HTTPS_ERR_PROTO; break; }
        if (hop == 0) { hcpy(origem, sizeof origem, u->host); origemPorta = u->port; origemTls = u->tls; }
        // mesma origem: mesmo host e (mesma porta e esquema, ou a passagem de http para https)
        bool mesma = startsCI(u->host, origem) && hlen(u->host) == hlen(origem)
                  && ((u->tls == origemTls && u->port == origemPorta) || (u->tls && !origemTls && u->port == 443 && origemPorta == 80));
        bool podeAuth = mesma && (u->tls || hostDeCasa(u->host));
        net->extraHeaders = hdrOrig;
        if (hdrOrig && (!u->tls || !lume_archive_host(u->host))) {
            if (!semCookie) semCookie = (char*)lume_alloc(4096);
            if (semCookie) { lume_tira_cookie(hdrOrig, semCookie, 4096); net->extraHeaders = semCookie; }
            else { hcpy(why, whyLen, "Sem memória"); result = LUME_HTTPS_ERR_NET; break; }
        }
        if (net->extraHeaders && !podeAuth) {
            if (!semAuth) semAuth = (char*)lume_alloc(4096);
            if (!semAuth) { hcpy(why, whyLen, "Sem memória"); result = LUME_HTTPS_ERR_NET; break; }
            if (semSenha(net->extraHeaders, semAuth, 4096)) { net->extraHeaders = semAuth; if (mesma) reteve = true; }
        }
        result = requestOnce(*u, net, why, whyLen, redir, 3072, "GET", nullptr, 0, nullptr, mesma ? net->pin : nullptr);
        if (result >= 300 && result < 400 && redir[0]) {
            if (startsCI(redir, "http://") || startsCI(redir, "https://")) hcpy(next, 3072, redir);
            else if (redir[0] == '/' && redir[1] == '/') {
                // Location: //host/path é uma URL protocol-relative, não um
                // caminho dentro do host atual.
                next[0] = 0; happ(next, 3072, u->tls ? "https:" : "http:"); happ(next, 3072, redir);
            } else {
                next[0] = 0; happ(next, 3072, u->tls ? "https://" : "http://"); happ(next, 3072, u->host); if (u->port != (u->tls ? 443 : 80)) { happ(next, 3072, ":"); happInt(next, 3072, u->port); } if (redir[0] != '/') happ(next, 3072, "/"); happ(next, 3072, redir);
            }
            result = LUME_HTTPS_ERR_REDIRECT;
            continue;
        }
        if (result >= 400) { hcpy(why, whyLen, u->host); happ(why, whyLen, ": HTTP "); happInt(why, whyLen, result); }
        if (reteve && (result == 401 || result == 403)) happ(why, whyLen, " (senha não enviada: use https://)");
        break;
    }
    if (result == LUME_HTTPS_ERR_REDIRECT && !why[0]) hcpy(why, whyLen, "Redirecionamentos demais");
    net->extraHeaders = hdrOrig; if (semCookie) lume_free(semCookie); if (semAuth) lume_free(semAuth);
    lume_free(u); lume_free(next); lume_free(redir);
    return result;
}

extern "C" int lume_https_request(const char* method, const char* url, LumeNet* net, const void* body, size_t bodyLen,
                                  const char* contentType, char* why, int whyLen) {
    if (!method || (method[0] == 'G' && method[1] == 'E')) return lume_https_get(url, net, why, whyLen);
    Url* u = (Url*)lume_alloc(sizeof(Url)); char* redir = (char*)lume_alloc(3072);
    if (!u || !redir) { hcpy(why, whyLen, "Sem memória"); return LUME_HTTPS_ERR_NET; }
    why[0] = 0; int result;
    if (!parseUrl(url, *u)) { hcpy(why, whyLen, "Endereço inválido: "); happ(why, whyLen, url); result = LUME_HTTPS_ERR_PROTO; }
    else if (!u->tls && !hostDeCasa(u->host) && (bodyLen || net->extraHeaders)) {
        // corpo ou cabeçalhos com senha/token nunca saem em claro pela internet
        hcpy(why, whyLen, u->host); happ(why, whyLen, ": não envio dados da conta sem https://"); result = LUME_HTTPS_ERR_TLS;
    } else {
        result = requestOnce(*u, net, why, whyLen, redir, 3072, method, (const unsigned char*)body, bodyLen, contentType, net->pin);
        if (result >= 300 && !why[0]) { hcpy(why, whyLen, u->host); happ(why, whyLen, ": HTTP "); happInt(why, whyLen, result); }
    }
    lume_free(u); lume_free(redir);
    return result;
}
