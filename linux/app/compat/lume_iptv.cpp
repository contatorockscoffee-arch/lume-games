// Ver lume_iptv.h. Nada aqui grava endereço de canal ou de lista no registro (/data/lume.log): só nomes de grupo e números.
#include "lume_iptv.h"
#include "lume_iptv_conta.h"
#include "lume_cloud.h"
#include "lume_som_menu.h"
#include <orbis/AudioOut.h>
#include <orbis/UserService.h>
#include <curl/curl.h>
#include <dirent.h>
#include <errno.h>
#include <math.h>
#include <pthread.h>
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <deque>
#include <memory>
#include <mutex>
#include <thread>
#include <unordered_map>
#include <unordered_set>
#include <algorithm>
extern "C" {
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libavutil/channel_layout.h>
#include <libavutil/imgutils.h>
#include <libswresample/swresample.h>
#include <libswscale/swscale.h>
}
#include <stb/stb_image.h>

// ---------------------------------------------------------------- pastas e utilidades
static std::string pasta() { const char* d = getenv("LUME_IPTV_DIR"); return d && *d ? d : "/data/lume-tv/iptv"; }
// Itens de todas as listas juntas. Uma lista de verdade passa de 300 mil (quase tudo episódio de série): cada item
// fica em torno de 0,5 KB, então 600 mil cabem folgados nos 8 GB do Bartop.
static const size_t LIMITE_ITENS = 600000;
static void criaPastas() { std::string p = pasta(); mkdir("/data/lume-tv", 0755); mkdir(p.c_str(), 0755); mkdir((p + "/cache").c_str(), 0755); mkdir((p + "/logos").c_str(), 0755); }
static std::string hashDe(const std::string& s) {
    uint64_t h = 1469598103934665603ull; for (unsigned char c : s) { h ^= c; h *= 1099511628211ull; }
    char b[20]; snprintf(b, sizeof b, "%016llx", (unsigned long long)h); return b;
}
static double agora() { timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }
static bool lerArquivo(const std::string& c, std::string& out, size_t max) {
    FILE* f = fopen(c.c_str(), "rb"); if (!f) return false; out.clear(); char b[65536]; size_t k;
    while ((k = fread(b, 1, sizeof b, f)) > 0) { if (out.size() + k > max) { fclose(f); return false; } out.append(b, k); }
    fclose(f); return true;
}
static bool gravaArquivo(const std::string& c, const std::string& d) {
    std::string t = c + ".novo"; FILE* f = fopen(t.c_str(), "wb"); if (!f) return false;
    bool ok = fwrite(d.data(), 1, d.size(), f) == d.size(); ok = fclose(f) == 0 && ok;
    if (ok) ok = rename(t.c_str(), c.c_str()) == 0; if (!ok) unlink(t.c_str()); return ok;
}
static void linhas(const std::string& d, std::vector<std::string>& v) {
    v.clear(); size_t i = 0;
    while (i < d.size()) { size_t f = d.find('\n', i); if (f == std::string::npos) f = d.size(); std::string l = d.substr(i, f - i); while (!l.empty() && (l.back() == '\r' || l.back() == ' ')) l.pop_back(); if (!l.empty()) v.push_back(l); i = f + 1; }
}
static long idadeSeg(const std::string& c) { struct stat st; if (stat(c.c_str(), &st)) return -1; return (long)(time(nullptr) - st.st_mtime); }
static bool ehEndereco(const std::string& s) { return !strncasecmp(s.c_str(), "http://", 7) || !strncasecmp(s.c_str(), "https://", 8); }
static bool terminaM3u(const char* n) { size_t k = strlen(n); return (k > 4 && !strcasecmp(n + k - 4, ".m3u")) || (k > 5 && !strcasecmp(n + k - 5, ".m3u8")); }
// Nome curto de uma lista: o servidor (sem usuário e senha que alguns endereços levam) ou o nome do arquivo
static std::string nomeCurto(const std::string& e) {
    if (ehEndereco(e)) {
        size_t a = e.find("//") + 2, b = e.find_first_of("/?#", a); std::string h = e.substr(a, b == std::string::npos ? std::string::npos : b - a);
        size_t arroba = h.rfind('@'); if (arroba != std::string::npos) h = h.substr(arroba + 1);
        return h.empty() ? "Lista" : h;
    }
    size_t s = e.find_last_of('/'); return s == std::string::npos ? e : e.substr(s + 1);
}

struct Baixado { std::string d; size_t max; };
static size_t escreve(char* p, size_t s, size_t n, void* u) { Baixado* b = (Baixado*)u; size_t k = s * n; if (b->d.size() + k > b->max) return 0; b->d.append(p, k); return k; }
// 0 = ok; senão o código HTTP ou -1 (sem conexão, grande demais, tempo esgotado)
static long baixa(const std::string& url, std::string& out, size_t max, long segundos) {
    CURL* c = curl_easy_init(); if (!c) return -1;
    Baixado b; b.max = max;
    curl_easy_setopt(c, CURLOPT_URL, url.c_str()); curl_easy_setopt(c, CURLOPT_FOLLOWLOCATION, 1L); curl_easy_setopt(c, CURLOPT_MAXREDIRS, 6L);
    curl_easy_setopt(c, CURLOPT_WRITEFUNCTION, escreve); curl_easy_setopt(c, CURLOPT_WRITEDATA, &b); curl_easy_setopt(c, CURLOPT_NOSIGNAL, 1L);
    curl_easy_setopt(c, CURLOPT_CONNECTTIMEOUT, 15L); curl_easy_setopt(c, CURLOPT_TIMEOUT, segundos); curl_easy_setopt(c, CURLOPT_ACCEPT_ENCODING, "");
    curl_easy_setopt(c, CURLOPT_USERAGENT, "Mozilla/5.0 (X11; Linux x86_64) Lume-Bartop");
    CURLcode r = curl_easy_perform(c); long cod = 0; curl_easy_getinfo(c, CURLINFO_RESPONSE_CODE, &cod); curl_easy_cleanup(c);
    if (r != CURLE_OK) return -1; if (cod >= 400) return cod; out.swap(b.d); return 0;
}

// ---------------------------------------------------------------- listas (thread principal + uma thread que baixa)
static std::vector<std::string> enderecos;          // listas.txt
static std::vector<LumeIptvLista> listas;
static std::vector<LumeCanal> canais;
static std::vector<std::string> favs, vistos; static std::unordered_set<std::string> favSet;
static uint32_t versao = 1; static std::string motivo;
static bool iniciado = false, abaAntes = false; static double ultimaVolta = 0;

// semConta: o servidor respondeu 401 na última busca (aparelho sem conta ou desvinculado)
struct Resultado { std::vector<LumeIptvLista> listas; std::vector<LumeCanal> canais; int semConta = 0; };
static std::mutex mLista; static std::unique_ptr<Resultado> pronto; static std::atomic<int> trabalhando{0}, pendente{0}, pendenteConta{0};
static long limiteIdade = 24 * 3600; static int semConta = 0;

static void arquivosSoltos(std::vector<std::string>& v) {   // .m3u na pasta e nos pendrives
    const std::string ds[] = {pasta(), "/mnt/usb0", "/mnt/usb0/lume", "/mnt/usb1", "/mnt/usb1/lume"};
    for (const std::string& d : ds) {
        DIR* p = opendir(d.c_str()); if (!p) continue;
        while (dirent* e = readdir(p)) if (e->d_name[0] != '.' && terminaM3u(e->d_name)) v.push_back(d + "/" + e->d_name);
        closedir(p);
    }
}
static void trabalhoListas(std::vector<std::string> locais, long limite, int buscaConta) {
    std::unique_ptr<Resultado> r(new Resultado);
    // listas da conta: do servidor (ao abrir a aba e uma vez por dia) ou a última cópia; a que saiu da conta perde o cache
    std::string copia = pasta() + "/conta.txt", t; std::vector<LumeContaLista> antes, conta;
    if (lerArquivo(copia, t, 1 << 20)) lume_iptv_conta_do_texto(t, antes);
    if (buscaConta) { int rc = lume_iptv_conta_buscar(lume_cloud_api, copia, conta); r->semConta = rc < 0; }
    else { conta = antes; r->semConta = -1; }   // -1: não perguntou (fica o que se sabia)
    for (const LumeContaLista& a : antes) {
        bool fica = false; for (const LumeContaLista& c : conta) if (c.url == a.url) { fica = true; break; }
        for (const std::string& e : locais) if (e == a.url) fica = true;
        if (!fica) unlink((pasta() + "/cache/" + hashDe(a.url) + ".m3u").c_str());
    }
    std::vector<LumeIptvFonte> fontes = lume_iptv_conta_juntar(locais, conta);
    std::vector<std::string> arqs; arquivosSoltos(arqs);
    for (const std::string& a : arqs) { LumeIptvFonte F; F.endereco = a; fontes.push_back(F); }
    for (size_t i = 0; i < fontes.size(); i++) {
        const std::string& e = fontes[i].endereco; LumeIptvLista L; L.endereco = e; L.nome = fontes[i].nome.empty() ? nomeCurto(e) : fontes[i].nome;
        L.contaId = fontes[i].contaId; L.arquivo = i >= fontes.size() - arqs.size();
        std::string texto; bool tem = false;
        if (ehEndereco(e)) {
            std::string cache = pasta() + "/cache/" + hashDe(e) + ".m3u"; long idade = idadeSeg(cache);
            if (idade < 0 || idade > limite) {
                std::string novo; long cod = baixa(e, novo, 96u << 20, 120);
                if (!cod && lume_m3u_parece(novo.data(), novo.size())) { gravaArquivo(cache, novo); texto.swap(novo); tem = true; }
                else {
                    L.erro = 1;
                    L.aviso = cod > 0 ? (cod == 401 || cod == 403 ? "O servidor recusou a lista (usuário ou senha?)" : cod == 404 ? "A lista não existe mais nesse endereço" : "O servidor da lista deu erro")
                                      : !cod ? "O endereço não tem uma lista de canais" : "Sem conexão com o servidor da lista";
                    printf("[iptv] lista %d: não atualizou (%ld)\n", (int)i + 1, cod);
                }
            }
            if (!tem && lerArquivo(cache, texto, 96u << 20)) { tem = true; if (L.erro) L.aviso += ". Usando a última cópia."; }
        } else {
            tem = lerArquivo(e, texto, 96u << 20) && lume_m3u_parece(texto.data(), texto.size());
            if (!tem) { L.erro = 1; L.aviso = "O arquivo não abriu ou não é uma lista de canais"; }
        }
        if (tem) {
            size_t antes = r->canais.size(); lume_m3u_ler(texto.data(), texto.size(), r->canais);
            if (r->canais.size() > LIMITE_ITENS) r->canais.resize(LIMITE_ITENS);
            L.canais = (int)(r->canais.size() - antes);
        }
        r->listas.push_back(L);
    }
    int nt[3] = {0, 0, 0}; for (const LumeCanal& c : r->canais) nt[c.tipo]++;   // só as contagens: nada de nome nem endereço no registro
    printf("[iptv] %d lista(s), %d itens: %d ao vivo, %d filmes, %d episódios\n", (int)r->listas.size(), (int)r->canais.size(), nt[0], nt[1], nt[2]);
    { std::lock_guard<std::mutex> g(mLista); trabalhando = 0; pronto = std::move(r); }   // livre antes: quem pegar o resultado já pode pedir outra volta

}
static void comecaTrabalho(long limite, int buscaConta = 0) {
    if (trabalhando.exchange(1)) { pendente = 1; if (buscaConta) pendenteConta = 1; limiteIdade = limite < limiteIdade ? limite : limiteIdade; return; }
    for (LumeIptvLista& L : listas) if (!L.arquivo) L.baixando = 1;
    versao++; std::thread(trabalhoListas, enderecos, limite, buscaConta).detach();
}
static void gravaListas() { std::string d; for (const std::string& e : enderecos) d += e + "\n"; gravaArquivo(pasta() + "/listas.txt", d); }
static void gravaFavs() { std::string d; for (const std::string& e : favs) d += e + "\n"; gravaArquivo(pasta() + "/favoritos.txt", d); }
static void gravaVistos() { std::string d; for (const std::string& e : vistos) d += e + "\n"; gravaArquivo(pasta() + "/vistos.txt", d); }

void lume_iptv_iniciar(void) {
    if (iniciado) return; iniciado = true; criaPastas(); avformat_network_init();
    std::string d; if (lerArquivo(pasta() + "/listas.txt", d, 1 << 20)) linhas(d, enderecos);
    if (lerArquivo(pasta() + "/favoritos.txt", d, 4 << 20)) { linhas(d, favs); favSet.insert(favs.begin(), favs.end()); }
    if (lerArquivo(pasta() + "/vistos.txt", d, 1 << 20)) linhas(d, vistos);
    for (const std::string& e : enderecos) { LumeIptvLista L; L.endereco = e; L.nome = nomeCurto(e); listas.push_back(L); }
    comecaTrabalho(24 * 3600, 1); ultimaVolta = agora();
}
int lume_iptv_vinculado(void) { return lume_cloud_linked() && semConta != 1; }
uint32_t lume_iptv_versao(void) { return versao; }
const std::vector<LumeIptvLista>& lume_iptv_listas(void) { return listas; }
const std::vector<LumeCanal>& lume_iptv_canais(void) { return canais; }
const char* lume_iptv_motivo(void) { return motivo.c_str(); }
int lume_iptv_baixando(void) { return trabalhando.load(); }
void lume_iptv_atualizar(void) { comecaTrabalho(0); }
int lume_iptv_adicionar(const char* endereco) {
    std::string e = endereco ? endereco : ""; while (!e.empty() && e.back() == ' ') e.pop_back(); while (!e.empty() && e[0] == ' ') e.erase(0, 1);
    struct stat st;
    if (e.empty()) { motivo = "Escreva o endereço da lista"; return 0; }
    if (!ehEndereco(e) && !(e[0] == '/' && stat(e.c_str(), &st) == 0)) { motivo = "O endereço começa com http:// ou https://"; return 0; }
    for (const std::string& x : enderecos) if (x == e) { motivo = "Essa lista já está no Bartop"; return 0; }
    for (const LumeIptvLista& L : listas) if (L.endereco == e && !L.contaId.empty()) { motivo = "Essa lista já vem da sua conta Lume"; return 0; }
    enderecos.push_back(e); gravaListas(); LumeIptvLista L; L.endereco = e; L.nome = nomeCurto(e); listas.insert(listas.begin() + std::min(listas.size(), enderecos.size() - 1), L);
    comecaTrabalho(24 * 3600); return 1;
}
int lume_iptv_remover(int i) {
    if (i >= 0 && i < (int)listas.size() && !listas[i].contaId.empty()) { motivo = "Esta lista está na sua conta Lume. Tire pelo Lume do PC."; return 0; }
    if (i < 0 || i >= (int)enderecos.size()) { motivo = "Esta lista é um arquivo: tire o arquivo da pasta ou do pendrive."; return 0; }
    unlink((pasta() + "/cache/" + hashDe(enderecos[i]) + ".m3u").c_str());
    enderecos.erase(enderecos.begin() + i); gravaListas(); if (i < (int)listas.size()) listas.erase(listas.begin() + i);
    comecaTrabalho(24 * 3600); return 1;
}
int lume_iptv_favorito(const std::string& url) { return favSet.count(url) ? 1 : 0; }
void lume_iptv_favorito_troca(const std::string& url) {
    if (favSet.erase(url)) { for (size_t i = 0; i < favs.size(); i++) if (favs[i] == url) { favs.erase(favs.begin() + i); break; } }
    else { favSet.insert(url); favs.push_back(url); }
    gravaFavs(); versao++;
}
const std::vector<std::string>& lume_iptv_vistos(void) { return vistos; }
void lume_iptv_visto(const std::string& url) {
    for (size_t i = 0; i < vistos.size(); i++) if (vistos[i] == url) { vistos.erase(vistos.begin() + i); break; }
    vistos.insert(vistos.begin(), url); if (vistos.size() > 40) vistos.resize(40); gravaVistos(); versao++;
}

// ---------------------------------------------------------------- logos (uma thread; a mais pedida por último vem primeiro)
struct Logo { std::vector<uint32_t> px; int w = 0, h = 0, estado = 0; };   // 0 pedida, 1 pronta, 2 não veio
static std::mutex mLogo; static std::condition_variable cvLogo; static std::unordered_map<std::string, Logo> logos;
static std::deque<std::string> filaLogo; static std::atomic<uint32_t> logosVer{1}; static bool threadLogo = false;
static void reduz(const unsigned char* rgba, int w, int h, Logo& L) {
    float k = (float)LUME_IPTV_LOGO / (w > h ? w : h); if (k > 1) k = 1;
    int dw = (int)(w * k + .5f), dh = (int)(h * k + .5f); if (dw < 1) dw = 1; if (dh < 1) dh = 1;
    L.px.assign((size_t)dw * dh, 0); L.w = dw; L.h = dh;
    for (int y = 0; y < dh; y++) for (int x = 0; x < dw; x++) {   // média da área de origem
        int x0 = x * w / dw, x1 = (x + 1) * w / dw, y0 = y * h / dh, y1 = (y + 1) * h / dh; if (x1 <= x0) x1 = x0 + 1; if (y1 <= y0) y1 = y0 + 1;
        unsigned s[4] = {0, 0, 0, 0}, n = 0;
        for (int yy = y0; yy < y1; yy++) for (int xx = x0; xx < x1; xx++) { const unsigned char* p = rgba + ((size_t)yy * w + xx) * 4; unsigned a = p[3]; s[0] += p[0] * a; s[1] += p[1] * a; s[2] += p[2] * a; s[3] += a; n++; }
        unsigned a = s[3] / n, r = s[3] ? s[0] / s[3] : 0, g = s[3] ? s[1] / s[3] : 0, b = s[3] ? s[2] / s[3] : 0;
        L.px[(size_t)y * dw + x] = (a << 24) | (r << 16) | (g << 8) | b;
    }
}
static void trabalhoLogos() {
    for (;;) {
        std::string url;
        { std::unique_lock<std::mutex> g(mLogo); cvLogo.wait(g, [] { return !filaLogo.empty(); }); url = filaLogo.back(); filaLogo.pop_back(); }
        std::string arq = pasta() + "/logos/" + hashDe(url), d; Logo L; L.estado = 2;
        if (!lerArquivo(arq, d, 3 << 20) || d.empty()) { d.clear(); if (ehEndereco(url) && !baixa(url, d, 3 << 20, 10)) gravaArquivo(arq, d); }
        int w, h, n; unsigned char* p = d.empty() ? nullptr : stbi_load_from_memory((const unsigned char*)d.data(), (int)d.size(), &w, &h, &n, 4);
        if (p && w > 0 && h > 0 && w <= 8192 && h <= 8192) { reduz(p, w, h, L); L.estado = 1; }
        if (p) stbi_image_free(p);
        { std::lock_guard<std::mutex> g(mLogo); logos[url] = std::move(L); } logosVer++;
    }
}
const uint32_t* lume_iptv_logo(const std::string& url, int* w, int* h) {
    if (url.empty()) return nullptr;
    std::lock_guard<std::mutex> g(mLogo);
    auto it = logos.find(url);
    if (it != logos.end()) { if (it->second.estado != 1) return nullptr; *w = it->second.w; *h = it->second.h; return it->second.px.data(); }
    if (logos.size() > 1500) { for (auto i = logos.begin(); i != logos.end();) if (i->second.estado != 0) i = logos.erase(i); else ++i; }   // a tela guarda a cópia dela
    logos[url] = Logo(); filaLogo.push_back(url); if (filaLogo.size() > 120) { logos.erase(filaLogo.front()); filaLogo.pop_front(); }
    if (!threadLogo) { threadLogo = true; std::thread(trabalhoLogos).detach(); }
    cvLogo.notify_one(); return nullptr;
}
uint32_t lume_iptv_logos_versao(void) { return logosVer.load(); }

// ---------------------------------------------------------------- tocador
// Cada canal aberto é uma sessão com três threads: uma lê a transmissão e separa os pedaços em duas filas; uma
// decodifica o som e manda para a placa; uma decodifica o vídeo e entrega os quadros. Trocar de canal só avisa a
// sessão velha para parar e não espera por ela: abrir um endereço pode demorar e a tela não pode travar.
// Som e vídeo andam separados para o som nunca esperar o vídeo: num canal pesado (1080i, filme) o Pentium do Bartop
// demora para decodificar e desenhar alguns quadros, e com tudo numa thread só o som secava (estalos, "pipocar").
// O relógio é o do som (o pedaço que está saindo na placa); sem som, o do sistema. O som guarda uma folga antes de
// começar (rede e máquina lenta) e o vídeo pula quadros quando fica para trás.
enum { TAXA = 48000, BLOCO = 2048 };   // fila da placa: 4 blocos (~170 ms)
static const double FOLGA_SOM = 0.8;   // segundos de som prontos antes de tocar (e de novo se secar)
struct Fila {   // pedaços (AVPacket) esperando a thread do som ou a do vídeo
    std::mutex m; std::condition_variable cv; std::deque<AVPacket*> q; AVRational tb = {1, 90000}; bool limpar = false;
    void poe(AVPacket* p) { std::lock_guard<std::mutex> g(m); q.push_back(p); cv.notify_all(); }
    AVPacket* tira(std::atomic<int>& parar, bool& acabou, const std::atomic<int>& lido, int espera_ms, bool* limpou = nullptr) {
        std::unique_lock<std::mutex> u(m);
        if (limpar && limpou) { limpar = false; *limpou = true; }
        if (q.empty() && espera_ms > 0) cv.wait_for(u, std::chrono::milliseconds(espera_ms), [&] { return !q.empty() || parar || lido; });
        if (q.empty()) { acabou = lido.load() != 0; return nullptr; }
        AVPacket* p = q.front(); q.pop_front(); cv.notify_all(); return p;
    }
    double segundos() {   // quanto tempo de transmissão está na fila (pelo horário dos pedaços; sem horário, ~50 por segundo)
        std::lock_guard<std::mutex> g(m); if (q.size() < 2) return q.size() / 50.0;
        int64_t a = q.front()->pts != AV_NOPTS_VALUE ? q.front()->pts : q.front()->dts, b = q.back()->pts != AV_NOPTS_VALUE ? q.back()->pts : q.back()->dts;
        if (a == AV_NOPTS_VALUE || b == AV_NOPTS_VALUE || b < a) return q.size() / 50.0;
        return (b - a) * av_q2d(tb);
    }
    size_t tamanho() { std::lock_guard<std::mutex> g(m); return q.size(); }
    void esvazia() { std::lock_guard<std::mutex> g(m); for (AVPacket* p : q) av_packet_free(&p); q.clear(); cv.notify_all(); }
    void recomeca() { std::lock_guard<std::mutex> g(m); for (AVPacket* p : q) av_packet_free(&p); q.clear(); limpar = true; cv.notify_all(); }   // e quem decodifica esquece o que tinha
};
struct Sessao {
    uint32_t id; LumeCanal c; std::atomic<int> parar{0};
    std::atomic<int> comSom{0};     // a saída de som abriu e o relógio é o do som (sem ela o som é jogado fora e o vídeo segue o sistema)
    std::atomic<int> lido{0};       // a leitura acabou (fim ou erro): as filas só esvaziam
    std::atomic<int> somFim{0}, videoFim{0}, mostrou{0};
    Fila fSom, fVideo;
    std::atomic<int> pausado{0};
    std::mutex mRel; double base = 0; bool temBase = false, parado = false; double paradoEm = 0;   // relógio: agora - base = pts (pausado, para no paradoEm)
    double inicioFilme = 0, duracao = 0, alvoPulo = -1;                                           // segundos (pts); alvoPulo: pulo pedido e ainda não feito
    double ref() { return parado ? paradoEm : agora(); }
    double relogio() { std::lock_guard<std::mutex> g(mRel); return temBase ? ref() - base : -1; }
    void acerta(double pts, double folga) { std::lock_guard<std::mutex> g(mRel); base = ref() - pts + folga; temBase = true; }
    void pausa(bool p) {
        std::lock_guard<std::mutex> g(mRel); pausado = p ? 1 : 0;
        if (p && !parado) { parado = true; paradoEm = agora(); } else if (!p && parado) { parado = false; base += agora() - paradoEm; }
    }
    void zera() { std::lock_guard<std::mutex> g(mRel); temBase = false; }
    void acertaSeLonge(double pts) {   // pelo som: só mexe se o relógio desviou (sem tremer o vídeo a cada bloco)
        std::lock_guard<std::mutex> g(mRel); double b = ref() - pts;
        if (!temBase || fabs(b - base) > 0.03) { base = b; temBase = true; }
    }
    ~Sessao() { fSom.esvazia(); fVideo.esvazia(); }
};
static std::mutex mTv; static uint32_t sessaoAtual = 0; static int estado = LUME_IPTV_PARADO; static std::string aviso;
static std::vector<uint32_t> saida; static int saidaW = 0, saidaH = 0; static uint32_t saidaVer = 0;
static std::atomic<int> pedeW{640}, pedeH{360}, somAbertos{0};
static bool somDoMenuPausado = false; static std::weak_ptr<Sessao> sessaoViva;   // a sessão que está valendo (a thread dela é a dona)

static void poeEstado(Sessao* s, int e, const char* a) {
    std::lock_guard<std::mutex> g(mTv); if (s->id != sessaoAtual) return; estado = e; aviso = a ? a : "";
}
static const char* explica(int err) {
    if (err == AVERROR_HTTP_FORBIDDEN || err == AVERROR_HTTP_UNAUTHORIZED) return "O canal recusou a conexão. A lista pode ter vencido ou o canal pede outro acesso.";
    if (err == AVERROR_HTTP_NOT_FOUND) return "Este canal não existe mais nesse endereço.";
    if (err == AVERROR_HTTP_SERVER_ERROR || err == AVERROR_HTTP_OTHER_4XX || err == AVERROR_HTTP_BAD_REQUEST) return "O servidor do canal deu erro. Tente de novo mais tarde.";
    if (err == AVERROR(ETIMEDOUT) || err == AVERROR(EAGAIN)) return "O canal demorou demais para responder.";
    if (err == AVERROR(ECONNREFUSED) || err == AVERROR(EHOSTUNREACH) || err == AVERROR(ENETUNREACH) || err == AVERROR(EIO)) return "Sem conexão com o canal. Confira a internet do Bartop.";
    if (err == AVERROR_INVALIDDATA || err == AVERROR_STREAM_NOT_FOUND || err == AVERROR_DEMUXER_NOT_FOUND) return "O canal mandou algo que não é vídeo.";
    if (err == AVERROR_DECODER_NOT_FOUND) return "Este canal usa um formato de vídeo que o Bartop não toca.";
    return "Não deu para abrir este canal agora.";
}
static int interrompe(void* p) { return ((Sessao*)p)->parar.load(); }

// O som tem prioridade sobre o resto do Lume: decodificar som é leve, e a placa não pode esperar o vídeo nem a tela.
static void prioridadeDoSom() {
    sched_param sp; sp.sched_priority = 10;
    if (pthread_setschedparam(pthread_self(), SCHED_FIFO, &sp) != 0) setpriority(PRIO_PROCESS, (id_t)syscall(SYS_gettid), -10);
}

static std::atomic<int> volumeTv{100};   // 0 a 100: só o som da TV
static void threadSom(std::shared_ptr<Sessao> s, AVCodecContext* ac, SwrContext* swr, bool semVideo) {
    prioridadeDoSom();
    int porta = -1; double tentou = 0; int16_t bloco[BLOCO * 2];
    std::deque<int16_t> pcm; double pcmPts = 0; bool temPts = false, tocando = false, avisou = false;
    AVFrame* fr = av_frame_alloc(); std::vector<int16_t> b;
    const double LAT = 4.0 * BLOCO / TAXA;   // fila da placa
    while (!s->parar) {
        if (porta < 0 && agora() - tentou > 0.5) {   // a saída pode estar com um jogo: tenta de novo de vez em quando
            tentou = agora(); porta = sceAudioOutOpen(ORBIS_USER_SERVICE_USER_ID_SYSTEM, ORBIS_AUDIO_OUT_PORT_TYPE_MAIN, 0, BLOCO, TAXA, ORBIS_AUDIO_OUT_PARAM_FORMAT_S16_STEREO);
            if (porta >= 0) { somAbertos++; s->comSom = 1; }
        }
        // decodifica até ter ~1,5 s de som pronto
        bool acabou = false;
        while (!s->parar && pcm.size() / 2 < (size_t)(TAXA * 3 / 2)) {
            bool limpou = false; AVPacket* p = s->fSom.tira(s->parar, acabou, s->lido, pcm.size() / 2 < BLOCO ? 20 : 0, &limpou);
            if (limpou) { avcodec_flush_buffers(ac); pcm.clear(); temPts = false; tocando = false; }   // pulou: começa de novo do novo ponto
            if (!p) break;
            if (avcodec_send_packet(ac, p) < 0) { av_packet_free(&p); continue; }
            av_packet_free(&p);
            while (avcodec_receive_frame(ac, fr) == 0) {
                double pts = fr->best_effort_timestamp == AV_NOPTS_VALUE ? -1 : fr->best_effort_timestamp * av_q2d(s->fSom.tb);
                int max = swr_get_out_samples(swr, fr->nb_samples); if (max <= 0) continue;
                b.resize((size_t)max * 2); uint8_t* o = (uint8_t*)b.data();
                int n = swr_convert(swr, &o, max, (const uint8_t**)fr->extended_data, fr->nb_samples); if (n <= 0) continue;
                double fimFila = pcmPts + (double)(pcm.size() / 2) / TAXA;
                if (pts >= 0 && (!temPts || fabs(pts - fimFila) > 1.0)) { pcmPts = pts - (double)(pcm.size() / 2) / TAXA; temPts = true; }   // começo ou salto do horário
                pcm.insert(pcm.end(), b.begin(), b.begin() + n * 2);
            }
        }
        if (porta < 0) {   // sem saída de som: joga fora o que passou da hora e deixa o vídeo seguir o relógio do sistema
            s->comSom = 0; size_t q = pcm.size() / 2;
            if (q > (size_t)TAXA) { size_t j = q - TAXA; pcm.erase(pcm.begin(), pcm.begin() + j * 2); pcmPts += (double)j / TAXA; }
            if (acabou && pcm.empty()) break;
            usleep(20000); continue;
        }
        if (!tocando) {
            if (pcm.size() / 2 >= (size_t)(FOLGA_SOM * TAXA) || (acabou && !pcm.empty())) {
                tocando = true;
                if (!avisou) { avisou = true; printf("[iptv] som com %.1f s de folga\n", (double)(pcm.size() / 2) / TAXA); }
            } else if (acabou && pcm.empty()) break;
        }
        bool toca = tocando && !s->pausado && pcm.size() / 2 >= BLOCO;
        if (toca) {
            int v = volumeTv;
            if (v >= 100) for (int i = 0; i < BLOCO * 2; i++) bloco[i] = pcm[i];
            else for (int i = 0; i < BLOCO * 2; i++) bloco[i] = (int16_t)(pcm[i] * v / 100);
            pcm.erase(pcm.begin(), pcm.begin() + BLOCO * 2); pcmPts += (double)BLOCO / TAXA;
            if (semVideo && !s->mostrou) { s->mostrou = 1; poeEstado(s.get(), LUME_IPTV_TOCANDO, "Só som"); }
        } else {
            if (tocando && !s->pausado && !(acabou && pcm.size() / 2 < BLOCO)) { tocando = false; printf("[iptv] o som secou: esperando folga de novo\n"); }
            if (acabou && !s->pausado && pcm.size() / 2 < BLOCO) { pcm.clear(); break; }
            memset(bloco, 0, sizeof bloco);
        }
        if (sceAudioOutOutput(porta, bloco) < 0) { usleep(20000); continue; }
        if (toca) s->acertaSeLonge(pcmPts - LAT);   // o que está saindo na placa agora
    }
    if (porta >= 0) {
        if (!s->parar) { memset(bloco, 0, sizeof bloco); for (int i = 0; i < 4; i++) sceAudioOutOutput(porta, bloco); }   // deixa a fila da placa terminar
        sceAudioOutClose(porta); somAbertos--;
    }
    s->comSom = 0; s->somFim = 1; av_frame_free(&fr);
}

static void entrega(Sessao* s, const uint32_t* px, int w, int h) {
    std::lock_guard<std::mutex> g(mTv); if (s->id != sessaoAtual) return;
    saida.assign(px, px + (size_t)w * h); saidaW = w; saidaH = h; saidaVer++;
}

static void threadVideo(std::shared_ptr<Sessao> s, AVCodecContext* vc, bool temSom, double inicio) {
    SwsContext* sws = nullptr; AVFrame* fr = av_frame_alloc();
    std::vector<uint32_t> tela; int tw = 0, th = 0, rx = 0, ry = 0, rw = 0, rh = 0, fw = -1, fh = -1, ffmt = -1; AVRational fsar = {0, 1};
    double ultimoQuadro = 0, esperaRelogio = -1; bool atrasado = false, drenou = false, mostraJa = false; int pulados = 0; double avisoPulo = agora();
    while (!s->parar) {
        bool acabou = false, limpou = false; AVPacket* p = s->fVideo.tira(s->parar, acabou, s->lido, 50, &limpou);
        if (limpou) { avcodec_flush_buffers(vc); esperaRelogio = -1; mostraJa = true; atrasado = false; }   // pulou ou ficou muito para trás
        if (!p && !(acabou && !drenou)) { if (acabou) break; continue; }
        if (!p) { drenou = true; avcodec_send_packet(vc, nullptr); }   // fim: os quadros que o decodificador ainda segura
        // atrasado: deixa de decodificar os quadros que nenhum outro usa e o filtro de blocos (o que mais pesa no H.264)
        vc->skip_frame = atrasado ? AVDISCARD_NONREF : AVDISCARD_DEFAULT; vc->skip_loop_filter = atrasado ? AVDISCARD_ALL : AVDISCARD_DEFAULT;
        if (p) { int r = avcodec_send_packet(vc, p); av_packet_free(&p); if (r < 0) continue; }
        while (!s->parar && avcodec_receive_frame(vc, fr) == 0) {
            double pts = fr->best_effort_timestamp == AV_NOPTS_VALUE ? -1 : fr->best_effort_timestamp * av_q2d(s->fVideo.tb);
            double rel = s->relogio();
            if (pts >= 0) {
                if (rel < 0 && s->mostrou && temSom && !mostraJa) {   // o som ainda junta folga: espera o relógio dele (até 3 s; depois segue o sistema)
                    if (esperaRelogio < 0) esperaRelogio = agora();
                    while (!s->parar && (rel = s->relogio()) < 0 && agora() - esperaRelogio < 3 && !s->somFim && (s->comSom || agora() - esperaRelogio < 0.5)) usleep(5000);
                }
                if (rel < 0 && s->mostrou && !mostraJa) { s->acerta(pts, 0.3); rel = s->relogio(); }
                bool doSom = temSom && s->comSom;
                if (rel >= 0 && !doSom && (pts - rel > 3 || pts - rel < -3)) { s->acerta(pts, 0.3); rel = s->relogio(); }   // salto do horário sem som
                if (rel >= 0 && pts - rel <= 3) {   // espera a hora dele (salto adiante com som: mostra já, o som alcança)
                    while (!s->parar && (rel = s->relogio()) >= 0 && pts - rel > 0.002 && pts - rel <= 3) usleep((useconds_t)((pts - rel > 0.02 ? 0.02 : pts - rel) * 1e6));
                }
                double atraso = rel >= 0 ? rel - pts : 0;
                atrasado = atraso > 0.1;
                if (atraso > 0.06 && s->mostrou && agora() - ultimoQuadro < 0.5 && atraso < 3) {   // passou da hora: pula (sem ficar meio segundo sem quadro)
                    pulados++;
                    if (agora() - avisoPulo > 10) { printf("[iptv] vídeo pesado: %d quadros pulados em %.0f s\n", pulados, agora() - avisoPulo); pulados = 0; avisoPulo = agora(); }
                    continue;
                }
            }
            int W = pedeW, H = pedeH; if (W < 16 || H < 16 || W > 1920 || H > 1080) continue;
            if (W != tw || H != th || fr->width != fw || fr->height != fh || fr->format != ffmt || av_cmp_q(fr->sample_aspect_ratio, fsar)) {
                tw = W; th = H; fw = fr->width; fh = fr->height; ffmt = fr->format; fsar = fr->sample_aspect_ratio;
                double sar = fsar.num > 0 && fsar.den > 0 ? av_q2d(fsar) : 1, asp = fw * sar / fh;
                rw = tw; rh = (int)(tw / asp + .5); if (rh > th) { rh = th; rw = (int)(th * asp + .5); }
                rw &= ~1; rh &= ~1; if (rw < 2) rw = 2; if (rh < 2) rh = 2; rx = (tw - rw) / 2; ry = (th - rh) / 2;
                tela.assign((size_t)tw * th, 0xFF000000u);
                sws = sws_getCachedContext(sws, fw, fh, (AVPixelFormat)ffmt, rw, rh, AV_PIX_FMT_BGRA, SWS_FAST_BILINEAR, nullptr, nullptr, nullptr);
            }
            if (!sws) continue;
            uint8_t* dst[4] = {(uint8_t*)(tela.data() + (size_t)ry * tw + rx), nullptr, nullptr, nullptr}; int ls[4] = {tw * 4, 0, 0, 0};
            sws_scale(sws, fr->data, fr->linesize, 0, fh, dst, ls);
            for (int y = ry; y < ry + rh; y++) { uint32_t* q = tela.data() + (size_t)y * tw + rx; for (int x = 0; x < rw; x++) q[x] |= 0xFF000000u; }
            entrega(s.get(), tela.data(), tw, th); ultimoQuadro = agora(); mostraJa = false;
            if (!s->mostrou) { s->mostrou = 1; poeEstado(s.get(), LUME_IPTV_TOCANDO, ""); printf("[iptv] primeiro quadro em %.1f s\n", agora() - inicio); }
        }
    }
    s->videoFim = 1; sws_freeContext(sws); av_frame_free(&fr);
}

static void threadTocar(std::shared_ptr<Sessao> s) {
    AVFormatContext* fc = avformat_alloc_context(); AVCodecContext* vc = nullptr; AVCodecContext* ac = nullptr; SwrContext* swr = nullptr;
    AVPacket* pkt = av_packet_alloc(); std::thread som, video; int vi = -1, ai = -1, err = 0; double inicio = agora(); bool esperaChave = false;
    AVDictionary* op = nullptr;
    fc->interrupt_callback.callback = interrompe; fc->interrupt_callback.opaque = s.get();
    av_dict_set(&op, "user_agent", s->c.agente.empty() ? "Mozilla/5.0 (X11; Linux x86_64) Lume-Bartop" : s->c.agente.c_str(), 0);
    if (!s->c.referer.empty()) av_dict_set(&op, "referer", s->c.referer.c_str(), 0);
    av_dict_set(&op, "rw_timeout", "15000000", 0); av_dict_set(&op, "timeout", "15000000", 0);
    av_dict_set(&op, "reconnect", "1", 0); av_dict_set(&op, "reconnect_streamed", "1", 0); av_dict_set(&op, "reconnect_delay_max", "4", 0);
    av_dict_set(&op, "probesize", "2000000", 0); av_dict_set(&op, "analyzeduration", "3000000", 0);
    err = avformat_open_input(&fc, s->c.url.c_str(), nullptr, &op); av_dict_free(&op);
    if (err < 0) { fc = nullptr; goto fim; }
    if ((err = avformat_find_stream_info(fc, nullptr)) < 0) goto fim;
    vi = av_find_best_stream(fc, AVMEDIA_TYPE_VIDEO, -1, -1, nullptr, 0);
    ai = av_find_best_stream(fc, AVMEDIA_TYPE_AUDIO, -1, vi, nullptr, 0);
    if (vi < 0 && ai < 0) { err = AVERROR_STREAM_NOT_FOUND; goto fim; }
    for (int k = 0; k < 2; k++) {
        int idx = k ? ai : vi; if (idx < 0) continue;
        const AVCodec* cod = avcodec_find_decoder(fc->streams[idx]->codecpar->codec_id);
        AVCodecContext* cc = cod ? avcodec_alloc_context3(cod) : nullptr;
        if (!cc || avcodec_parameters_to_context(cc, fc->streams[idx]->codecpar) < 0) { avcodec_free_context(&cc); if (k) { ai = -1; continue; } err = AVERROR_DECODER_NOT_FOUND; goto fim; }
        if (!k) { cc->thread_count = 2; cc->thread_type = FF_THREAD_FRAME | FF_THREAD_SLICE; cc->flags2 |= AV_CODEC_FLAG2_FAST; }
        if (avcodec_open2(cc, cod, nullptr) < 0) { avcodec_free_context(&cc); if (k) { ai = -1; continue; } err = AVERROR_DECODER_NOT_FOUND; goto fim; }
        if (k) ac = cc; else vc = cc;
    }
    if (ac) {
        AVChannelLayout est = AV_CHANNEL_LAYOUT_STEREO;
        if (swr_alloc_set_opts2(&swr, &est, AV_SAMPLE_FMT_S16, TAXA, &ac->ch_layout, ac->sample_fmt, ac->sample_rate, 0, nullptr) < 0 || swr_init(swr) < 0) { swr_free(&swr); avcodec_free_context(&ac); ai = -1; }
    }
    printf("[iptv] canal aberto: vídeo %s %dx%d%s, som %s %d canais %d Hz\n", vc ? avcodec_get_name(vc->codec_id) : "-", vc ? vc->width : 0, vc ? vc->height : 0,
           vc && fc->streams[vi]->codecpar->field_order > AV_FIELD_PROGRESSIVE ? " entrelaçado" : "", ac ? avcodec_get_name(ac->codec_id) : "-", ac ? ac->ch_layout.nb_channels : 0, ac ? ac->sample_rate : 0);
    { std::lock_guard<std::mutex> g(s->mRel); s->inicioFilme = fc->start_time != AV_NOPTS_VALUE ? fc->start_time / (double)AV_TIME_BASE : 0; s->duracao = fc->duration > 0 ? fc->duration / (double)AV_TIME_BASE : 0; }
    if (vc) s->fVideo.tb = fc->streams[vi]->time_base;
    if (ac) { s->fSom.tb = fc->streams[ai]->time_base; som = std::thread(threadSom, s, ac, swr, vc == nullptr); }
    if (vc) video = std::thread(threadVideo, s, vc, ac != nullptr, inicio);
    while (!s->parar) {
        if (!s->mostrou && agora() - inicio > 25) { err = AVERROR(ETIMEDOUT); break; }
        double alvo; { std::lock_guard<std::mutex> g(s->mRel); alvo = s->alvoPulo; s->alvoPulo = -1; }
        if (alvo >= 0) {   // pulo (filme e episódio): o quadro inteiro antes do ponto pedido
            int64_t ts = (int64_t)(alvo * AV_TIME_BASE);
            if (avformat_seek_file(fc, -1, INT64_MIN, ts, ts, 0) >= 0 || avformat_seek_file(fc, -1, INT64_MIN, ts, INT64_MAX, 0) >= 0) {
                s->fSom.recomeca(); s->fVideo.recomeca(); s->zera(); esperaChave = false;
                int t = (int)(alvo - s->inicioFilme); printf("[iptv] pulou para %d:%02d:%02d\n", t / 3600, t / 60 % 60, t % 60);
            } else printf("[iptv] este vídeo não deixa pular\n");
        }
        // as duas filas com folga: espera (filme e episódio chegam mais rápido que o tempo real; o ao vivo, não)
        bool somCheio = !ac || s->somFim || s->fSom.segundos() > 3, videoCheio = !vc || s->videoFim || s->fVideo.segundos() > 3;
        if (somCheio && videoCheio) { usleep(10000); continue; }
        if (ac && s->fSom.tamanho() > 2000) { usleep(10000); continue; }
        int r = av_read_frame(fc, pkt);
        if (r == AVERROR(EAGAIN)) { usleep(10000); continue; }
        if (r < 0) { err = r == AVERROR_EOF ? 1 : r; break; }
        if (pkt->stream_index == ai && ac) { s->fSom.poe(av_packet_clone(pkt)); }
        else if (pkt->stream_index == vi && vc) {
            // vídeo muito para trás (máquina sem fôlego): joga a fila fora e recomeça no próximo quadro inteiro; o som não para
            if (s->fVideo.tamanho() > 400) { s->fVideo.recomeca(); esperaChave = true; printf("[iptv] vídeo muito atrasado: recomeça no próximo quadro inteiro\n"); }
            if (esperaChave && !(pkt->flags & AV_PKT_FLAG_KEY)) { av_packet_unref(pkt); continue; }
            esperaChave = false; s->fVideo.poe(av_packet_clone(pkt));
        }
        av_packet_unref(pkt);
    }
    s->lido = 1; s->fSom.cv.notify_all(); s->fVideo.cv.notify_all();
    if (err == 1) {   // fim da transmissão: deixa as filas tocarem até o fim
        while (!s->parar && ((som.joinable() && !s->somFim) || (video.joinable() && !s->videoFim))) usleep(20000);
    }
fim:
    if (!s->parar) {
        if (err == 1) poeEstado(s.get(), s->mostrou ? LUME_IPTV_FIM : LUME_IPTV_ERRO, s->mostrou ? "A transmissão terminou." : "O canal não mandou nada.");   // filme e episódio: FIM (a tela passa ao próximo)
        else if (err < 0) { char e[AV_ERROR_MAX_STRING_SIZE]; av_strerror(err, e, sizeof e); printf("[iptv] canal não abriu ou caiu: %s\n", e); poeEstado(s.get(), LUME_IPTV_ERRO, s->mostrou ? "A transmissão caiu. Aperte X para tentar de novo." : explica(err)); }
    }
    s->parar = 1; s->lido = 1; s->fSom.cv.notify_all(); s->fVideo.cv.notify_all();
    if (som.joinable()) som.join();
    if (video.joinable()) video.join();
    swr_free(&swr); avcodec_free_context(&vc); avcodec_free_context(&ac); av_packet_free(&pkt);
    if (fc) avformat_close_input(&fc);
}

void lume_iptv_tocar(const LumeCanal& c) {
    lume_iptv_parar();
    if (!somDoMenuPausado) { lume_som_pausar(); somDoMenuPausado = true; }   // a saída de som fica com a TV
    std::shared_ptr<Sessao> s(new Sessao); s->c = c;
    { std::lock_guard<std::mutex> g(mTv); s->id = ++sessaoAtual; estado = LUME_IPTV_ABRINDO; aviso = ""; saidaW = saidaH = 0; saidaVer++; }
    sessaoViva = s; std::thread(threadTocar, s).detach();
}
void lume_iptv_parar(void) {
    if (std::shared_ptr<Sessao> v = sessaoViva.lock()) v->parar = 1;
    sessaoViva.reset();
    std::lock_guard<std::mutex> g(mTv); sessaoAtual++; estado = LUME_IPTV_PARADO; aviso = "";
}
void lume_iptv_saida(int w, int h) { pedeW = w; pedeH = h; }
int lume_iptv_quadro(uint32_t* px, int w, int h, uint32_t* ver) {
    std::lock_guard<std::mutex> g(mTv);
    if (!saidaW || saidaVer == *ver || saidaW != w || saidaH != h) return 0;
    memcpy(px, saida.data(), (size_t)w * h * 4); *ver = saidaVer; return 1;
}
void lume_iptv_pausa(int p) { if (std::shared_ptr<Sessao> s = sessaoViva.lock()) s->pausa(p != 0); }
int lume_iptv_pausado(void) { std::shared_ptr<Sessao> s = sessaoViva.lock(); return s && s->pausado ? 1 : 0; }
void lume_iptv_pular(double d) {
    std::shared_ptr<Sessao> s = sessaoViva.lock(); if (!s) return;
    s->pausa(false);   // pular volta a tocar
    std::lock_guard<std::mutex> g(s->mRel);
    double de = s->alvoPulo >= 0 ? s->alvoPulo : s->temBase ? s->ref() - s->base : -1; if (de < 0) return;   // apertos seguidos somam
    double alvo = de + d, fim = s->duracao > 0 ? s->inicioFilme + s->duracao - 3 : 1e18;
    if (alvo > fim) alvo = fim; if (alvo < s->inicioFilme) alvo = s->inicioFilme;
    s->alvoPulo = alvo;
}
int lume_iptv_tempo(double* pos, double* dur) {
    std::shared_ptr<Sessao> s = sessaoViva.lock(); if (!s) return 0;
    std::lock_guard<std::mutex> g(s->mRel);
    double t = s->alvoPulo >= 0 ? s->alvoPulo : s->temBase ? s->ref() - s->base : -1; if (t < 0) return 0;
    *pos = t - s->inicioFilme; if (*pos < 0) *pos = 0; *dur = s->duracao; return 1;
}
void lume_iptv_volume(int v) { volumeTv = v < 0 ? 0 : v > 100 ? 100 : v; }
int lume_iptv_volume_atual(void) { return volumeTv; }
int lume_iptv_estado(char* a, int n) { std::lock_guard<std::mutex> g(mTv); if (a && n > 0) snprintf(a, (size_t)n, "%s", aviso.c_str()); return estado; }

void lume_iptv_passo(int abaVisivel) {
    if (!iniciado) lume_iptv_iniciar();
    std::unique_ptr<Resultado> r; { std::lock_guard<std::mutex> g(mLista); r = std::move(pronto); }
    if (r) {
        listas.swap(r->listas); canais.swap(r->canais); if (r->semConta >= 0) semConta = r->semConta; versao++;
        if (pendente.exchange(0)) comecaTrabalho(limiteIdade, pendenteConta.exchange(0)); limiteIdade = 24 * 3600;
    }
    if (abaVisivel && !abaAntes) comecaTrabalho(6 * 3600, 1);   // ao abrir a aba: as listas da conta e o que tiver mais de 6 horas
    abaAntes = abaVisivel;
    if (agora() - ultimaVolta > 24 * 3600) { ultimaVolta = agora(); comecaTrabalho(24 * 3600, 1); }
    // som do menu de volta só fora da aba (trocar de canal não espera o menu soltar a saída de novo) e com a saída livre
    if (somDoMenuPausado && !abaVisivel && !sessaoViva.lock() && !somAbertos) { lume_som_retomar(); somDoMenuPausado = false; }
}
