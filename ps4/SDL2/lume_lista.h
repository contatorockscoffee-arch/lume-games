// A lista de jogos que vem do servidor: a da conta (/conta/ps4/, com a sessão) ou a geral (/catalog/ps4/). Regras em docs/catalogo.md.
// Cada lista tem a sua pasta, com um número de rodada na frente dos arquivos: uma rodada nova baixa ao lado da que está em uso,
// é conferida, e só então a marca passa a apontar para ela. Queda de rede, de luz ou disco cheio: continua a rodada anterior inteira.
// Uma pasta por conta: trocar de conta não mistura nem apaga nada, e voltar mostra a lista guardada.
// Sem SDL e sem rede própria (a função "pegar" vem de fora), para testar sozinho: ps4/tests/console_conta.cpp.
#pragma once
#include <dirent.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
#include "lume_oficial.h"

typedef int (*LumeRecebe)(void* u, const unsigned char* b, size_t n);   // != 0 interrompe
// GET de um caminho do servidor. Devolve o status HTTP (corpo entregue só em 2xx) ou < 0 sem rede. etag: "" = sem.
typedef int (*LumePegar)(void* u, const char* caminho, int comConta, const char* etag, LumeRecebe recebe, void* ru);

typedef struct { int versao, rodada, itens; char marca[96], conta[96], de[200]; uint64_t soma; } LumeListaMarca;
enum { LUME_LISTA_IGUAL = 0, LUME_LISTA_NOVA = 1, LUME_LISTA_SEM_REDE = -1, LUME_LISTA_RECUSADA = -2, LUME_LISTA_NAO_TEM = -3 };

static inline uint64_t lume_lista_soma(uint64_t h, const void* d, size_t n) { const unsigned char* p = (const unsigned char*)d; while (n--) { h ^= *p++; h *= 1099511628211ull; } return h; }
static inline void lume_lista_pasta(const char* raiz, const char* conta, char* out, int n) {
    if (conta && *conta) snprintf(out, (size_t)n, "%s/c-%016llx", raiz, (unsigned long long)lume_lista_soma(14695981039346656037ull, conta, strlen(conta)));
    else snprintf(out, (size_t)n, "%s/geral", raiz);
}
static inline void lume_lista_caminho(const char* pasta, int rodada, const char* nome, char* out, int n) { snprintf(out, (size_t)n, "%s/%d-%s.json", pasta, rodada, nome); }
// "chave":"texto" ou "chave":número no começo do JSON (antes de DATA).
static inline int lume_lista_texto(const char* j, const char* chave, char* out, int n) {
    char k[40]; snprintf(k, sizeof k, "\"%s\":\"", chave); const char* p = strstr(j, k); out[0] = 0; if (!p) return 0;
    int i = 0; for (p += strlen(k); *p && *p != '"' && i < n - 1; p++) { if (*p == '\\' && p[1]) p++; out[i++] = *p; }
    out[i] = 0; return i > 0 && *p == '"';
}
static inline int lume_lista_numero(const char* j, const char* chave) { char k[40]; snprintf(k, sizeof k, "\"%s\":", chave); const char* p = strstr(j, k); return p ? atoi(p + strlen(k)) : 0; }

static inline int lume_lista_ler_marca(const char* arq, LumeListaMarca* m) {
    memset(m, 0, sizeof *m); char b[1024]; FILE* f = fopen(arq, "rb"); if (!f) return 0;
    size_t n = fread(b, 1, sizeof b - 1, f); fclose(f); b[n] = 0;
    if (n < 10 || strncmp(b + n - 9, "\"fim\":1}\n", 9)) return 0;
    char s[24]; m->versao = lume_oficial_versao(b, (int)n); m->rodada = lume_lista_numero(b, "rodada"); m->itens = lume_lista_numero(b, "itens");
    lume_lista_texto(b, "marca", m->marca, sizeof m->marca); lume_lista_texto(b, "conta", m->conta, sizeof m->conta); lume_lista_texto(b, "de", m->de, sizeof m->de);
    lume_lista_texto(b, "soma", s, sizeof s); m->soma = strtoull(s, nullptr, 16);
    return m->versao >= 0 && m->marca[0] && m->rodada > 0;
}
// Arquivo de uma rodada inteiro e da marca certa? Olha só o começo e o fim.
static inline int lume_lista_confere(const char* arq, const LumeListaMarca* m) {
    FILE* f = fopen(arq, "rb"); if (!f) return 0;
    char a[1400], z[160]; size_t n = fread(a, 1, sizeof a - 1, f); a[n] = 0; char* d = strstr(a, "\"DATA\""); if (d) *d = 0;
    int ok = d && a[0] == '{' && lume_oficial_versao(a, (int)(d - a)) == m->versao;
    fseek(f, 0, SEEK_END); long t = ftell(f); long p = t > 150 ? t - 150 : 0; fseek(f, p, SEEK_SET); n = fread(z, 1, sizeof z - 1, f); z[n] = 0; fclose(f);
    if (!ok || !n) return 0;
    if (!m->conta[0]) return z[n - 1] == '}';
    char c[96], g[96], fim[120]; snprintf(fim, sizeof fim, "\"fim\":\"%s\"}", m->marca); size_t k = strlen(fim);
    return lume_lista_texto(a, "conta", c, sizeof c) && !strcmp(c, m->conta) && lume_lista_texto(a, "marca", g, sizeof g) && !strcmp(g, m->marca) && n >= k && !strcmp(z + n - k, fim);
}
// A lista guardada que dá para usar. conta "" = geral. 0 = nenhuma (nunca baixou, ou a sessão foi recusada).
static inline int lume_lista_guardada(const char* pasta, const char* conta, LumeListaMarca* m) {
    char p[400]; struct stat st; memset(m, 0, sizeof *m);
    snprintf(p, sizeof p, "%s/recusada", pasta); if (conta && *conta && stat(p, &st) == 0) return 0;
    static const char* const NOMES[] = {"marca.json", "marca.json.tmp", "marca-antes.json"};   // luz cortada no meio da troca: uma das três serve
    for (int i = 0; i < 3; i++) {
        snprintf(p, sizeof p, "%s/%s", pasta, NOMES[i]);
        if (!lume_lista_ler_marca(p, m) || strcmp(m->conta, conta ? conta : "")) continue;
        int ok = 1; for (int k = 0; ok && m->versao > 0 && k < LUME_OFICIAL_N; k++) { char a[400]; lume_lista_caminho(pasta, m->rodada, LUME_OFICIAL_LISTAS[k].nome, a, sizeof a); ok = lume_lista_confere(a, m); }
        if (ok) return 1;
    }
    memset(m, 0, sizeof *m); return 0;
}
static inline int lume_lista_fechar(FILE* f, int ok) { ok = fflush(f) == 0 && fsync(fileno(f)) == 0 && ok; return fclose(f) == 0 && ok; }
static inline int lume_lista_renomear(const char* de, const char* para) { if (rename(de, para) == 0) return 1; remove(para); return rename(de, para) == 0; }   // o PS4 pode não trocar por cima
static inline int lume_lista_gravar_marca(const char* pasta, const LumeListaMarca* m) {
    char p[400], t[420], a[400]; snprintf(p, sizeof p, "%s/marca.json", pasta); snprintf(t, sizeof t, "%s.tmp", p); snprintf(a, sizeof a, "%s/marca-antes.json", pasta);
    LumeListaMarca v;
    if (lume_lista_ler_marca(p, &v) && v.rodada != m->rodada) {   // cópia da marca em uso
        char b[1024]; FILE* f = fopen(p, "rb"); size_t n = f ? fread(b, 1, sizeof b, f) : 0; if (f) fclose(f);
        f = n ? fopen(a, "wb") : nullptr; if (f) lume_lista_fechar(f, fwrite(b, 1, n, f) == n);
    }
    FILE* f = fopen(t, "wb"); if (!f) return 0;
    int ok = fprintf(f, "{\"versao\":%d,\"rodada\":%d,\"itens\":%d,\"marca\":\"%s\",\"conta\":\"%s\",\"de\":\"%s\",\"soma\":\"%016llx\",\"fim\":1}\n", m->versao, m->rodada, m->itens, m->marca, m->conta, m->de, (unsigned long long)m->soma) > 0;
    if (!lume_lista_fechar(f, ok)) { remove(t); return 0; }
    return lume_lista_renomear(t, p);
}
// Apaga arquivos de rodadas fora de [de, ate] (só os desta pasta, com nome de rodada).
static inline void lume_lista_limpar(const char* pasta, int de, int ate) {
    DIR* d = opendir(pasta); if (!d) return; struct dirent* e;
    while ((e = readdir(d))) {
        int r = 0; char nome[40]; if (sscanf(e->d_name, "%d-%30[a-z0-9].json", &r, nome) != 2 || (r >= de && r <= ate)) continue;
        char p[700]; snprintf(p, sizeof p, "%s/%s", pasta, e->d_name); remove(p);
    }
    closedir(d);
}

typedef struct { char b[65536]; size_t n; } LumeListaMem;
static inline int lume_lista_mem(void* u, const unsigned char* b, size_t n) { LumeListaMem* m = (LumeListaMem*)u; if (m->n + n >= sizeof m->b) return 1; memcpy(m->b + m->n, b, n); m->n += n; m->b[m->n] = 0; return 0; }
typedef struct { FILE* f; uint64_t soma; long long n; const volatile int* parar; } LumeListaArq;
static inline int lume_lista_arq(void* u, const unsigned char* b, size_t n) {
    LumeListaArq* a = (LumeListaArq*)u; if (a->parar && *a->parar) return 1;
    a->soma = lume_lista_soma(a->soma, b, n); a->n += (long long)n;
    return a->n > 512ll * 1024 * 1024 || fwrite(b, 1, n, a->f) != n;
}
// Pergunta ao servidor e, se a lista mudou, baixa todas de uma vez. conta: id da conta deste aparelho ("" = lista geral).
// abrindo: 1 = ao abrir o app (a geral é baixada mesmo com a versão igual, porque uma capa pode ter mudado). parar: 1 = jogo aberto.
static inline int lume_lista_buscar(const char* pasta, const char* conta, int abrindo, LumePegar pegar, void* u, const volatile int* parar) {
    const int daConta = conta && *conta; const char* pre = daConta ? "/conta/ps4/" : "/catalog/ps4/";
    char p[400], rec[400]; mkdir(pasta, 0777); snprintf(rec, sizeof rec, "%s/recusada", pasta);
    LumeListaMarca atual; int tem = lume_lista_guardada(pasta, conta, &atual); struct stat st; int recusada = daConta && stat(rec, &st) == 0;
    LumeListaMem* mem = (LumeListaMem*)malloc(sizeof *mem); if (!mem) return LUME_LISTA_SEM_REDE;
    int volta = LUME_LISTA_SEM_REDE;
    for (int tentativa = 0; tentativa < 3 && volta == LUME_LISTA_SEM_REDE; tentativa++) {   // a lista mudou no meio: começa de novo
        char etag[120] = ""; if (daConta && tem) snprintf(etag, sizeof etag, "\"ce-%s\"", atual.marca);
        mem->n = 0; mem->b[0] = 0; snprintf(p, sizeof p, "%sestado.json", pre);
        int s = pegar(u, p, daConta, etag, lume_lista_mem, mem);
        if (s == 304 && tem) { volta = LUME_LISTA_IGUAL; break; }
        if (s == 401) { volta = LUME_LISTA_RECUSADA; break; }
        if (s == 404) { volta = LUME_LISTA_NAO_TEM; break; }   // servidor antigo, sem lista por conta
        LumeListaMarca m; memset(&m, 0, sizeof m); m.versao = s == 200 ? lume_oficial_versao(mem->b, (int)mem->n) : -1;
        if (m.versao < 0) break;
        if (daConta) {
            if (!lume_lista_texto(mem->b, "marca", m.marca, sizeof m.marca) || !lume_lista_texto(mem->b, "conta", m.conta, sizeof m.conta) || strcmp(m.conta, conta) || strpbrk(m.marca, "\"\\/")) break;
            lume_lista_texto(mem->b, "de", m.de, sizeof m.de);
        } else snprintf(m.marca, sizeof m.marca, "g%d", m.versao);
        if (recusada) { remove(rec); recusada = 0; tem = lume_lista_guardada(pasta, conta, &atual); if (tem && !strcmp(atual.marca, m.marca)) { volta = LUME_LISTA_NOVA; break; } }   // a conta voltou a valer
        if (tem && !strcmp(atual.marca, m.marca) && (daConta || !abrindo || !m.versao)) { volta = LUME_LISTA_IGUAL; break; }
        // rodada nova, sempre maior que qualquer uma no disco
        LumeListaMarca x; int r = atual.rodada; static const char* const N[] = {"marca.json", "marca.json.tmp", "marca-antes.json"};
        for (int i = 0; i < 3; i++) { snprintf(p, sizeof p, "%s/%s", pasta, N[i]); if (lume_lista_ler_marca(p, &x) && x.rodada > r) r = x.rodada; }
        m.rodada = r + 1; m.soma = 14695981039346656037ull;
        int ok = 1, mudou = 0;
        for (int i = 0; ok && m.versao > 0 && i < LUME_OFICIAL_N; i++) {
            char a[400], c[200]; lume_lista_caminho(pasta, m.rodada, LUME_OFICIAL_LISTAS[i].nome, a, sizeof a); snprintf(c, sizeof c, "%s%s.json", pre, LUME_OFICIAL_LISTAS[i].nome);
            LumeListaArq arq = {fopen(a, "wb"), m.soma, 0, parar}; if (!arq.f) { ok = 0; break; }
            s = pegar(u, c, daConta, "", lume_lista_arq, &arq);
            ok = lume_lista_fechar(arq.f, s == 200) && lume_lista_confere(a, &m); m.soma = arq.soma;
            if (!ok && s == 200) mudou = 1;
            if (ok) { FILE* f = fopen(a, "rb"); char b[1400]; size_t n = f ? fread(b, 1, sizeof b - 1, f) : 0; if (f) fclose(f); b[n] = 0; char* d = strstr(b, "\"DATA\""); if (d) *d = 0; m.itens += lume_lista_numero(b, "itens"); }
        }
        if (ok && !daConta && tem && atual.versao == m.versao && atual.soma == m.soma) { lume_lista_limpar(pasta, 0, atual.rodada); volta = LUME_LISTA_IGUAL; break; }
        if (ok && lume_lista_gravar_marca(pasta, &m)) { lume_lista_limpar(pasta, r, m.rodada); volta = (tem || m.versao > 0) ? LUME_LISTA_NOVA : LUME_LISTA_IGUAL; break; }   // a anterior fica até a próxima: a tela pode estar lendo
        lume_lista_limpar(pasta, 0, r);   // o que baixou pela metade sai; a rodada em uso fica
        if (!mudou) break;
    }
    free(mem); return volta;
}
// Trocar a lista na tela agora? Logo ao abrir basta soltar o controle; depois, espera a pessoa parar um pouco.
static inline int lume_lista_trocar_agora(int pronta, int livre, unsigned paradoMs, unsigned abertoMs) { return pronta && livre && paradoMs >= (abertoMs < 60000 ? 1500u : 10000u); }
// Sessão recusada (aparelho retirado da conta): a lista continua no disco, mas não aparece até a conta valer de novo.
static inline void lume_lista_recusar(const char* pasta) { char p[400]; mkdir(pasta, 0777); snprintf(p, sizeof p, "%s/recusada", pasta); FILE* f = fopen(p, "wb"); if (f) fclose(f); }
