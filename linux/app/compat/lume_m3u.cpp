// Ver lume_m3u.h.
#include "lume_m3u.h"
#include <stdlib.h>
#include <string.h>

static std::string apara(const char* a, const char* b) {
    while (a < b && (*a == ' ' || *a == '\t')) a++;
    while (b > a && (b[-1] == ' ' || b[-1] == '\t' || b[-1] == '\r')) b--;
    return std::string(a, (size_t)(b - a));
}
static bool comeca(const char* a, const char* b, const char* p) { size_t n = strlen(p); return (size_t)(b - a) >= n && !strncasecmp(a, p, n); }

// #EXTINF:<duração> chave="valor" chave=valor ..., Nome   (a vírgula dentro de aspas não conta)
static void extinf(const char* a, const char* b, LumeCanal& c) {
    char num[32]; int k = 0; while (a < b && k < 31 && (*a == '-' || *a == '+' || *a == '.' || (*a >= '0' && *a <= '9'))) num[k++] = *a++;
    num[k] = 0; if (k) c.duracao = atof(num);
    while (a < b) {
        while (a < b && (*a == ' ' || *a == '\t')) a++;
        if (a >= b) break;
        if (*a == ',') { c.nome = apara(a + 1, b); return; }
        const char* k0 = a; while (a < b && *a != '=' && *a != ',' && *a != ' ' && *a != '\t') a++;
        std::string chave(k0, (size_t)(a - k0));
        if (a >= b || *a != '=') continue;   // palavra solta: ignora (a vírgula seguinte ainda encerra)
        a++; std::string valor;
        if (a < b && (*a == '"' || *a == '\'')) { char q = *a++; const char* v0 = a; while (a < b && *a != q) a++; valor.assign(v0, (size_t)(a - v0)); if (a < b) a++; }
        else { const char* v0 = a; while (a < b && *a != ' ' && *a != '\t' && *a != ',') a++; valor.assign(v0, (size_t)(a - v0)); }
        for (char& ch : chave) if (ch >= 'A' && ch <= 'Z') ch += 32;
        if (chave == "tvg-id") c.tvgId = valor; else if (chave == "tvg-name") c.tvgNome = valor;
        else if (chave == "tvg-logo" || chave == "logo") c.logo = valor; else if (chave == "group-title") c.grupo = valor;
    }
}

int lume_m3u_parece(const char* t, size_t n) {
    if (!t) return 0; size_t m = n < 4096 ? n : 4096;
    for (size_t i = 0; i + 7 <= m; i++) if (t[i] == '#' && (!strncasecmp(t + i, "#EXTM3U", 7) || (i + 8 <= m && !strncasecmp(t + i, "#EXTINF:", 8)))) return 1;
    return 0;
}

int lume_m3u_ler(const char* texto, size_t n, std::vector<LumeCanal>& saida) {
    if (!texto) return 0;
    const char* p = texto; const char* fim = texto + n;
    if (n >= 3 && (unsigned char)p[0] == 0xEF && (unsigned char)p[1] == 0xBB && (unsigned char)p[2] == 0xBF) p += 3;
    LumeCanal atual; bool temInfo = false; std::string grupoExt, ag, rf; int achou = 0;   // ag/rf: #EXTVLCOPT antes ou depois do #EXTINF
    while (p < fim) {
        const char* a = p; while (p < fim && *p != '\n' && *p != '\r') p++;
        const char* b = p; while (p < fim && (*p == '\n' || *p == '\r')) p++;
        while (a < b && (*a == ' ' || *a == '\t')) a++;
        if (a >= b) continue;
        if (*a == '#') {
            if (comeca(a, b, "#EXTINF:")) { atual = LumeCanal(); temInfo = true; grupoExt.clear(); extinf(a + 8, b, atual); }
            else if (comeca(a, b, "#EXTGRP:")) grupoExt = apara(a + 8, b);
            else if (comeca(a, b, "#EXTVLCOPT:")) {
                const char* o = a + 11;
                if (comeca(o, b, "http-user-agent=")) ag = apara(o + 16, b);
                else if (comeca(o, b, "http-referrer=")) rf = apara(o + 14, b);
                else if (comeca(o, b, "http-referer=")) rf = apara(o + 13, b);
            }
            continue;   // #EXTM3U e outras marcas
        }
        LumeCanal c = temInfo ? atual : LumeCanal();
        c.agente = ag; c.referer = rf;
        c.url = apara(a, b);
        if (c.grupo.empty()) c.grupo = grupoExt.empty() ? LUME_M3U_SEM_GRUPO : grupoExt;
        if (c.nome.empty()) c.nome = c.tvgNome;
        if (c.nome.empty()) {   // sem nome: o fim do endereço, sem a extensão
            std::string u = c.url; size_t q = u.find_first_of("?#"); if (q != std::string::npos) u.resize(q);
            size_t s = u.find_last_of('/'); std::string base = s == std::string::npos ? u : u.substr(s + 1);
            size_t d = base.find_last_of('.'); if (d != std::string::npos && d > 0) base.resize(d);
            c.nome = base.empty() ? c.url : base;
        }
        c.tipo = lume_m3u_tipo(c.url, c.nome);
        if (c.tipo == LUME_M3U_EPISODIO) lume_m3u_episodio(c.nome, c.serie, c.temporada, c.episodio);
        saida.push_back(std::move(c)); achou++;
        atual = LumeCanal(); temInfo = false; grupoExt.clear(); ag.clear(); rf.clear();
    }
    return achou;
}

static bool digito(char c) { return c >= '0' && c <= '9'; }
static bool separa(char c) { return c == ' ' || c == '\t' || c == '.' || c == '_' || c == '-'; }

int lume_m3u_tipo(const std::string& url, const std::string& nome) {
    // só o caminho: sem esquema://servidor, sem ?consulta nem #, em minúsculas
    size_t ini = url.find("://"); ini = ini == std::string::npos ? 0 : url.find('/', ini + 3);
    if (ini == std::string::npos) return LUME_M3U_AO_VIVO;
    size_t fim = url.find_first_of("?#", ini); std::string p = url.substr(ini, fim == std::string::npos ? std::string::npos : fim - ini);
    for (char& ch : p) if (ch >= 'A' && ch <= 'Z') ch += 32;
    if (p.find("/series/") != std::string::npos) return LUME_M3U_EPISODIO;
    if (p.find("/movie/") != std::string::npos || p.find("/movies/") != std::string::npos || p.find("/vod/") != std::string::npos) return LUME_M3U_FILME;
    if (p.find("/live/") != std::string::npos) return LUME_M3U_AO_VIVO;
    static const char* const EXT[] = {".mp4", ".mkv", ".avi", ".m4v", ".mov", ".webm", ".wmv"};
    for (const char* e : EXT) {
        size_t n = strlen(e);
        if (p.size() >= n && !p.compare(p.size() - n, n, e)) { std::string s; int t, k; return lume_m3u_episodio(nome, s, t, k) ? LUME_M3U_EPISODIO : LUME_M3U_FILME; }
    }
    return LUME_M3U_AO_VIVO;
}

// Igual à expressão do Desktop: /^(.*?)[\s._-]*S(\d{1,3})\s*[._-]?\s*E(\d{1,4})(?!\d)/i
int lume_m3u_episodio(const std::string& nome, std::string& serie, int& temporada, int& episodio) {
    const char* s = nome.c_str(); size_t n = nome.size();
    for (size_t i = 0; i < n; i++) {
        if (s[i] != 'S' && s[i] != 's') continue;
        size_t j = i + 1, d = j; while (j < n && digito(s[j])) j++;
        if (j == d || j - d > 3) continue;
        int t = atoi(std::string(s + d, j - d).c_str());
        while (j < n && (s[j] == ' ' || s[j] == '\t')) j++;
        if (j < n && (s[j] == '.' || s[j] == '_' || s[j] == '-')) j++;
        while (j < n && (s[j] == ' ' || s[j] == '\t')) j++;
        if (j >= n || (s[j] != 'E' && s[j] != 'e')) continue;
        size_t e0 = ++j; while (j < n && digito(s[j])) j++;
        if (j == e0 || j - e0 > 4) continue;
        size_t f = i; while (f > 0 && separa(s[f - 1])) f--;
        while (f > 0 && (s[f - 1] == ' ' || s[f - 1] == '-' || s[f - 1] == '|' || s[f - 1] == ':')) f--;
        serie.assign(s, f); if (serie.empty()) serie = nome;
        temporada = t; episodio = atoi(std::string(s + e0, j - e0).c_str()); return 1;
    }
    serie = nome; temporada = 1; episodio = 0; return 0;
}
