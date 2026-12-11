// Ver lume_iptv_conta.h.
#include "lume_iptv_conta.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <unordered_set>

// ---------------------------------------------------------------- JSON (só o necessário: objetos, listas, textos, números)
namespace {
struct Leitor {
    const char* p; const char* f; int fundo = 0;
    void espaco() { while (p < f && (*p == ' ' || *p == '\t' || *p == '\n' || *p == '\r')) p++; }
    bool ve(char c) { espaco(); if (p < f && *p == c) { p++; return true; } return false; }
    static void poeUtf8(std::string& o, unsigned c) {
        if (c < 0x80) o += (char)c;
        else if (c < 0x800) { o += (char)(0xC0 | c >> 6); o += (char)(0x80 | (c & 63)); }
        else if (c < 0x10000) { o += (char)(0xE0 | c >> 12); o += (char)(0x80 | (c >> 6 & 63)); o += (char)(0x80 | (c & 63)); }
        else { o += (char)(0xF0 | c >> 18); o += (char)(0x80 | (c >> 12 & 63)); o += (char)(0x80 | (c >> 6 & 63)); o += (char)(0x80 | (c & 63)); }
    }
    bool hex4(unsigned& v) {
        if (f - p < 4) return false; v = 0;
        for (int i = 0; i < 4; i++) { char c = *p++; v <<= 4; if (c >= '0' && c <= '9') v |= c - '0'; else if (c >= 'a' && c <= 'f') v |= c - 'a' + 10; else if (c >= 'A' && c <= 'F') v |= c - 'A' + 10; else return false; }
        return true;
    }
    bool texto(std::string& o) {
        o.clear(); if (!ve('"')) return false;
        while (p < f && *p != '"') {
            if ((unsigned char)*p < 0x20) return false;
            if (*p != '\\') { o += *p++; continue; }
            if (++p >= f) return false; char e = *p++;
            switch (e) {
                case '"': o += '"'; break; case '\\': o += '\\'; break; case '/': o += '/'; break;
                case 'b': o += '\b'; break; case 'f': o += '\f'; break; case 'n': o += '\n'; break; case 'r': o += '\r'; break; case 't': o += '\t'; break;
                case 'u': {
                    unsigned c; if (!hex4(c)) return false;
                    if (c >= 0xD800 && c < 0xDC00 && f - p >= 6 && p[0] == '\\' && p[1] == 'u') { p += 2; unsigned d; if (!hex4(d)) return false; c = d >= 0xDC00 && d < 0xE000 ? 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00) : 0xFFFD; }
                    else if (c >= 0xD800 && c < 0xE000) c = 0xFFFD;
                    poeUtf8(o, c); break;
                }
                default: return false;
            }
        }
        return ve('"');
    }
    // número ou true/false/null: devolve o texto como veio (id numérico vira "42")
    bool solto(std::string& o) {
        espaco(); const char* a = p; while (p < f && (strchr("+-.eE", *p) || (*p >= '0' && *p <= '9') || (*p >= 'a' && *p <= 'z'))) p++;
        if (p == a) return false; o.assign(a, p); return true;
    }
    bool pula() {   // qualquer valor
        if (++fundo > 40) return false; espaco(); bool ok;
        if (p >= f) ok = false;
        else if (*p == '"') { std::string s; ok = texto(s); }
        else if (*p == '{') { p++; ok = true; if (!ve('}')) for (;;) { std::string k; if (!texto(k) || !ve(':') || !pula()) { ok = false; break; } if (ve(',')) continue; ok = ve('}'); break; } }
        else if (*p == '[') { p++; ok = true; if (!ve(']')) for (;;) { if (!pula()) { ok = false; break; } if (ve(',')) continue; ok = ve(']'); break; } }
        else { std::string s; ok = solto(s); }
        fundo--; return ok;
    }
    bool valorTexto(std::string& o) { espaco(); if (p < f && *p == '"') return texto(o); if (p < f && (*p == '{' || *p == '[')) { o.clear(); return pula(); } if (!solto(o)) return false; if (o == "null") o.clear(); return true; }
};
bool limpo(const std::string& s) { for (unsigned char c : s) if (c == '\t' || c == '\n' || c == '\r' || c == 0) return false; return true; }
bool enderecoBom(const std::string& u) { return (!strncasecmp(u.c_str(), "http://", 7) || !strncasecmp(u.c_str(), "https://", 8)) && u.size() < 4096 && u.find(' ') == std::string::npos; }
}

static int lerDentro(const char* json, size_t n, std::vector<LumeContaLista>& out) {
    if (!json) return 0;
    Leitor L{json, json + n};
    if (!L.ve('{')) return 0;
    bool achou = false;
    if (!L.ve('}')) for (;;) {
        std::string k; if (!L.texto(k) || !L.ve(':')) return 0;
        if (k == "listas") {
            if (!L.ve('[')) return 0; achou = true;
            if (!L.ve(']')) for (;;) {
                if (!L.ve('{')) return 0;
                LumeContaLista c;
                if (!L.ve('}')) for (;;) {
                    std::string ck, v; if (!L.texto(ck) || !L.ve(':') || !L.valorTexto(v)) return 0;
                    if (ck == "id") c.id = v; else if (ck == "nome") c.nome = v; else if (ck == "url") c.url = v;
                    if (L.ve(',')) continue; if (!L.ve('}')) return 0; break;
                }
                // sem id ou com endereço que o Bartop não abre: fica de fora (as outras continuam)
                if (!c.id.empty() && limpo(c.id) && enderecoBom(c.url) && out.size() < 200) {
                    if (!limpo(c.nome)) for (char& ch : c.nome) if (ch == '\t' || ch == '\n' || ch == '\r') ch = ' ';
                    if (c.nome.size() > 120) c.nome.resize(120);
                    out.push_back(c);
                }
                if (L.ve(',')) continue; if (!L.ve(']')) return 0; break;
            }
        } else if (!L.pula()) return 0;
        if (L.ve(',')) continue; if (!L.ve('}')) return 0; break;
    }
    L.espaco(); if (!achou || L.p != L.f) { out.clear(); return 0; }   // sobra no fim: resposta estranha
    return 1;
}
int lume_iptv_conta_ler(const char* json, size_t n, std::vector<LumeContaLista>& out) {
    out.clear(); if (lerDentro(json, n, out)) return 1;
    out.clear(); return 0;   // cortada no meio: nada do que veio vale
}

std::string lume_iptv_conta_texto(const std::vector<LumeContaLista>& v) {
    std::string t; for (const LumeContaLista& c : v) t += c.id + "\t" + c.nome + "\t" + c.url + "\n"; return t;
}
void lume_iptv_conta_do_texto(const std::string& t, std::vector<LumeContaLista>& out) {
    out.clear(); size_t i = 0;
    while (i < t.size()) {
        size_t f = t.find('\n', i); if (f == std::string::npos) f = t.size();
        std::string l = t.substr(i, f - i); i = f + 1;
        size_t a = l.find('\t'), b = a == std::string::npos ? a : l.find('\t', a + 1); if (b == std::string::npos) continue;
        LumeContaLista c; c.id = l.substr(0, a); c.nome = l.substr(a + 1, b - a - 1); c.url = l.substr(b + 1);
        if (!c.id.empty() && enderecoBom(c.url)) out.push_back(c);
    }
}

static bool lerTudo(const std::string& c, std::string& o) {
    FILE* f = fopen(c.c_str(), "rb"); if (!f) return false; o.clear(); char b[8192]; size_t k;
    while ((k = fread(b, 1, sizeof b, f)) > 0 && o.size() < (1u << 20)) o.append(b, k);
    fclose(f); return true;
}
static void gravaTudo(const std::string& c, const std::string& d) {
    std::string t = c + ".novo"; FILE* f = fopen(t.c_str(), "wb"); if (!f) return;
    bool ok = fwrite(d.data(), 1, d.size(), f) == d.size(); ok = fclose(f) == 0 && ok;
    if (!ok || rename(t.c_str(), c.c_str())) remove(t.c_str());
}

int lume_iptv_conta_buscar(LumeIptvContaApi api, const std::string& copia, std::vector<LumeContaLista>& out) {
    char* r = nullptr; int n = 0; char why[160] = "";
    int s = api ? api("GET", "/tv/listas", nullptr, &r, &n, why, sizeof why) : -1;
    if (s == 401) { free(r); out.clear(); remove(copia.c_str()); printf("[iptv] conta: este Bartop não está vinculado\n"); return -1; }
    std::vector<LumeContaLista> v;
    if (s == 200 && r && lume_iptv_conta_ler(r, (size_t)n, v)) {
        free(r); out.swap(v); gravaTudo(copia, lume_iptv_conta_texto(out));
        printf("[iptv] conta: %d lista(s)\n", (int)out.size()); return 1;
    }
    free(r);
    std::string t; out.clear(); if (lerTudo(copia, t)) lume_iptv_conta_do_texto(t, out);
    printf("[iptv] conta: sem resposta (%d); usando a última cópia (%d lista(s))\n", s, (int)out.size());
    return 0;
}

std::vector<LumeIptvFonte> lume_iptv_conta_juntar(const std::vector<std::string>& locais, const std::vector<LumeContaLista>& conta) {
    std::vector<LumeIptvFonte> v; std::unordered_set<std::string> ends, ids;
    for (const std::string& e : locais) { LumeIptvFonte F; F.endereco = e; v.push_back(F); ends.insert(e); }
    for (const LumeContaLista& c : conta) {
        if (ends.count(c.url) || !ids.insert(c.id).second) continue;
        LumeIptvFonte F; F.endereco = c.url; F.nome = c.nome; F.contaId = c.id; v.push_back(F); ends.insert(c.url);
    }
    return v;
}
