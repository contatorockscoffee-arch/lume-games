// Acesso remoto ao Bartop (lume_remoto.h). O outro lado é desktop/bartop.js: mudou um, muda o outro.
//
// Achar:    UDP 8791, "LUME-BARTOP?" -> JSON com id, versão e porta.
// Conversa: TCP 8791. O computador manda 94 bytes: "LUMR1", modo, id (16), chave X25519 (32), nome (40).
//           O Bartop responde 86: "LUMR1", situação, id (16), chave X25519 (32), compromisso (32).
//   modo P (autorizar): computador manda Nc (32), Bartop abre Ns (32). O mesmo código de 6 números aparece nas duas telas
//           e a pessoa confirma NA TV. O compromisso (hash de Ns, enviado antes de Nc) impede alguém no meio da rede de
//           escolher números que deem o mesmo código. Confirmado, o Bartop entrega um segredo (32) que vale daí em diante.
//   modo C (conectar): o segredo entra na chave da sessão; quem não o tem não consegue mandar nem ler nada.
// Depois:   tamanho (4) + AES-128-GCM (tipo + dados + 16 de conferência), uma chave por sentido, contador como nonce.
//   Bartop:     V imagem, A som, P "estou aqui", K segredo, O aceito    computador: C botões (4) e direcionais (4)
// Números em big-endian. Só atende endereços da rede de casa.
#include "lume_remoto.h"

#include <arpa/inet.h>
#include <bearssl.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <setjmp.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/random.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#include <jpeglib.h>

#include <atomic>
#include <condition_variable>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

typedef std::vector<uint8_t> Bytes;
typedef std::lock_guard<std::mutex> Trava;

static int64_t agoraMs() { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (int64_t)t.tv_sec * 1000 + t.tv_nsec / 1000000; }
static void be32(uint8_t* p, uint32_t v) { p[0] = v >> 24; p[1] = v >> 16; p[2] = v >> 8; p[3] = v; }
static uint32_t de32(const uint8_t* p) { return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3]; }
static bool sorteia(void* p, size_t n) { return getrandom(p, n, 0) == (ssize_t)n; }
static std::string hexDe(const uint8_t* p, int n) { std::string s; char b[3]; for (int i = 0; i < n; i++) { snprintf(b, 3, "%02x", p[i]); s += b; } return s; }
static bool deHex(const char* s, uint8_t* p, int n) { for (int i = 0; i < n; i++) { unsigned v; if (sscanf(s + i * 2, "%2x", &v) != 1) return false; p[i] = (uint8_t)v; } return true; }

// ================================================================ computadores autorizados
struct Computador { uint8_t id[16], segredo[32]; char nome[41]; };
static std::mutex mLista; static std::vector<Computador> lista; static uint8_t meuId[16]; static std::string arquivo, versao;

static bool grava() {   // com mLista
    std::string tmp = arquivo + ".novo";
    int fd = open(tmp.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0600); if (fd < 0) return false;
    std::string t = "id " + hexDe(meuId, 16) + "\n";
    for (auto& c : lista) t += "pc " + hexDe(c.id, 16) + " " + hexDe(c.segredo, 32) + " " + c.nome + "\n";
    bool ok = write(fd, t.data(), t.size()) == (ssize_t)t.size() && fsync(fd) == 0;
    close(fd); return ok && rename(tmp.c_str(), arquivo.c_str()) == 0;
}
static void carrega() {
    Trava l(mLista); bool temId = false; char b[256];
    if (FILE* f = fopen(arquivo.c_str(), "r")) {
        while (fgets(b, sizeof b, f)) {
            b[strcspn(b, "\r\n")] = 0; size_t n = strlen(b); Computador c;
            if (n == 35 && !strncmp(b, "id ", 3)) temId = deHex(b + 3, meuId, 16);
            else if (n >= 101 && !strncmp(b, "pc ", 3) && deHex(b + 3, c.id, 16) && deHex(b + 36, c.segredo, 32)) { snprintf(c.nome, sizeof c.nome, "%s", b + 101); lista.push_back(c); }
        }
        fclose(f);
    }
    if (!temId && sorteia(meuId, 16)) grava();
}

// ================================================================ rede e cifra
static bool manda(int fd, const void* p, size_t n) {
    const char* c = (const char*)p;
    while (n) { ssize_t k = send(fd, c, n, MSG_NOSIGNAL); if (k < 0 && errno == EINTR) continue; if (k <= 0) return false; c += k; n -= k; }
    return true;
}
static bool recebe(int fd, void* p, size_t n) {
    char* c = (char*)p;
    while (n) { ssize_t k = recv(fd, c, n, 0); if (k < 0 && errno == EINTR) continue; if (k <= 0) return false; c += k; n -= k; }
    return true;
}
static void prazo(int fd, int op, int s) { struct timeval t = {s, 0}; setsockopt(fd, SOL_SOCKET, op, &t, sizeof t); }

struct Cifra {
    br_aes_ct64_ctr_keys k; uint64_t n = 0;
    void chave(const uint8_t* c) { br_aes_ct64_ctr_init(&k, c, 16); }
    void inicia(br_gcm_context* g) { uint8_t iv[12] = {0}; be32(iv + 4, n >> 32); be32(iv + 8, (uint32_t)n); n++; br_gcm_init(g, &k.vtable, br_ghash_ctmul64); br_gcm_reset(g, iv, 12); br_gcm_flip(g); }
};
// m = 4 bytes livres + tipo + dados; sai cifrada no lugar, com a conferência no fim
static bool mandaCifrado(int fd, Cifra& c, Bytes& m) {
    size_t n = m.size() - 4; m.resize(m.size() + 16); be32(m.data(), (uint32_t)(n + 16));
    br_gcm_context g; c.inicia(&g); br_gcm_run(&g, 1, m.data() + 4, n); br_gcm_get_tag(&g, m.data() + 4 + n);
    return manda(fd, m.data(), m.size());
}
static int recebeCifrado(int fd, Cifra& c, uint8_t* b, size_t max) {
    uint8_t t[4]; if (!recebe(fd, t, 4)) return -1;
    uint32_t n = de32(t); if (n < 17 || n > max || !recebe(fd, b, n)) return -1;
    br_gcm_context g; c.inicia(&g); br_gcm_run(&g, 0, b, n - 16);
    return br_gcm_check_tag(&g, b + n - 16) ? (int)(n - 16) : -1;
}
static void resumo(uint8_t out[32], const char* nome, std::initializer_list<const uint8_t*> partes) {   // partes de 32 bytes
    br_sha256_context s; br_sha256_init(&s); br_sha256_update(&s, nome, strlen(nome));
    for (auto p : partes) br_sha256_update(&s, p, 32);
    br_sha256_out(&s, out);
}

// ================================================================ o que vai para o computador
static std::atomic<bool> ligado{false}, ativo{false}, pede{false};
static std::mutex mTela; static std::condition_variable cvTela;
struct Quadro { std::vector<uint32_t> px; int w = 0, h = 0; uint16_t r[6] = {0}; uint8_t suave = 0; };
static Quadro novo; static bool temNovo = false; static std::vector<int16_t> som; static uint32_t somHz = 48000;

void lume_remoto_quadro(const void* px, int w, int h, int pitch, int W, int H, int dx, int dy, int dw, int dh, int suave) {
    if (!ativo || !px || w <= 0 || h <= 0 || w > 4096 || h > 4096) return;
    {
        Trava l(mTela); novo.px.resize((size_t)w * h); novo.w = w; novo.h = h; novo.suave = suave != 0;
        const int r[6] = {W, H, dx, dy, dw, dh}; for (int i = 0; i < 6; i++) novo.r[i] = (uint16_t)(int16_t)r[i];
        for (int y = 0; y < h; y++) memcpy(&novo.px[(size_t)y * w], (const uint8_t*)px + (size_t)y * pitch, (size_t)w * 4);
        temNovo = true; pede = false;
    }
    cvTela.notify_one();
}
void lume_remoto_som(const int16_t* pcm, int n, uint32_t hz) {
    if (!ativo) return;
    { Trava l(mTela); somHz = hz; if (som.size() > hz / 5 * 2) som.clear(); som.insert(som.end(), pcm, pcm + n * 2); }   // atrasou 0,2 s: joga fora
    cvTela.notify_one();
}
int lume_remoto_pede_quadro(void) { return ativo && pede; }
int lume_remoto_ativo(void) { return ativo; }

struct ErroJpeg { jpeg_error_mgr m; jmp_buf volta; };
static void erroJpeg(j_common_ptr c) { longjmp(((ErroJpeg*)c->err)->volta, 1); }
// Junta o JPEG no fim de saida. Quadro de jogo (pequeno) vai sem perder cor: cada ponto dele é ampliado.
static bool jpeg(const Quadro& q, int qualidade, Bytes& saida) {
    jpeg_compress_struct c; ErroJpeg e; unsigned long n = 0; unsigned char* p = nullptr;
    c.err = jpeg_std_error(&e.m); e.m.error_exit = erroJpeg;
    if (setjmp(e.volta)) { jpeg_destroy_compress(&c); free(p); return false; }
    jpeg_create_compress(&c); jpeg_mem_dest(&c, &p, &n);
    c.image_width = q.w; c.image_height = q.h; c.input_components = 4; c.in_color_space = JCS_EXT_BGRX;
    jpeg_set_defaults(&c); jpeg_set_quality(&c, qualidade, TRUE);
    if (q.w <= 800) c.comp_info[0].h_samp_factor = c.comp_info[0].v_samp_factor = 1;
    jpeg_start_compress(&c, TRUE);
    while (c.next_scanline < c.image_height) { JSAMPROW l = (JSAMPROW)&q.px[(size_t)c.next_scanline * q.w]; jpeg_write_scanlines(&c, &l, 1); }
    jpeg_finish_compress(&c); jpeg_destroy_compress(&c);
    saida.insert(saida.end(), p, p + n); free(p);
    return true;
}
// Uma thread por conexão: manda sempre o quadro mais novo (os que não deram tempo se perdem) e o som inteiro.
static void transmite(int fd, Cifra* c, std::atomic<bool>* fim) {
    Quadro q; std::vector<int16_t> s; Bytes m; int64_t livre = 0, ultimo = agoraMs(); int perda = 0;
    while (!*fim) {
        bool imagem = false; uint32_t hz;
        {
            std::unique_lock<std::mutex> l(mTela); int64_t t = agoraMs();
            cvTela.wait_for(l, std::chrono::milliseconds(temNovo && livre > t ? livre - t : 200), [&] { return *fim || !som.empty() || (temNovo && agoraMs() >= livre); });
            if (temNovo && agoraMs() >= livre) { std::swap(q, novo); temNovo = false; imagem = true; }
            s.clear(); s.swap(som); hz = somHz;
        }
        bool ok = true; int64_t t0 = agoraMs();
        if (!s.empty()) { m.assign(9, 0); m[4] = 'A'; be32(&m[5], hz); m.insert(m.end(), (uint8_t*)s.data(), (uint8_t*)(s.data() + s.size())); ok = mandaCifrado(fd, *c, m); ultimo = t0; }
        if (ok && imagem) {
            m.assign(18, 0); m[4] = 'V'; for (int i = 0; i < 6; i++) { m[5 + i * 2] = q.r[i] >> 8; m[6 + i * 2] = (uint8_t)q.r[i]; } m[17] = q.suave;
            bool grande = (size_t)q.w * q.h > 700000;
            if (jpeg(q, (grande ? 82 : 90) - perda, m)) {
                int64_t t1 = agoraMs(); ok = mandaCifrado(fd, *c, m); int64_t envio = agoraMs() - t1;
                if (envio > 40 && perda < 40) perda += 5; else if (envio < 10 && perda) perda--;   // rede lenta: imagem mais leve
            }
            livre = t0 + (grande ? 33 : 14); ultimo = t0;   // menu: até 30 por segundo (o processador tem 2 núcleos)
        }
        if (ok && t0 - ultimo > 1000) { m.assign(5, 0); m[4] = 'P'; ok = mandaCifrado(fd, *c, m); ultimo = t0; }
        if (!ok) { shutdown(fd, SHUT_RDWR); return; }
    }
}

// ================================================================ o que vem do computador
static std::atomic<uint64_t> controle{0x0000000080808080ull};   // botões << 32 | 4 direcionais
static const uint64_t PARADO = 0x80808080ull;
uint32_t lume_remoto_controle(uint8_t d[4]) { uint64_t c = controle; be32(d, (uint32_t)c); return (uint32_t)(c >> 32); }

static std::mutex mAviso; static std::string aviso;
int lume_remoto_aviso(char* t, int n) { Trava l(mAviso); if (aviso.empty()) return 0; snprintf(t, n, "%s", aviso.c_str()); aviso.clear(); return 1; }
static void avisa(const std::string& t) { printf("[remoto] %s\n", t.c_str()); Trava l(mAviso); aviso = t; }

// Pedido de autorização na TV: um por vez. resposta: 0 esperando, 1 sim, -1 não
static std::mutex mPed; static bool pedAberto = false; static int pedResposta = 0; static int64_t pedBloqueio = 0; static std::string pedNome, pedCodigo;
int lume_remoto_pedido(char* nome, int n, char codigo[8]) {
    Trava l(mPed); if (!pedAberto || pedResposta) return 0;
    snprintf(nome, n, "%s", pedNome.c_str()); snprintf(codigo, 8, "%s", pedCodigo.c_str()); return 1;
}
void lume_remoto_responder(int sim) { Trava l(mPed); if (pedAberto && !pedResposta) pedResposta = sim ? 1 : -1; }

static std::mutex mUma, mFd; static int fdAtual = -1;   // um computador por vez
static void derruba() { Trava l(mFd); if (fdAtual >= 0) shutdown(fdAtual, SHUT_RDWR); }

static void sessao(int fd, Cifra& de, Cifra& para, const Computador& pc) {
    uint8_t b[256];
    if (recebeCifrado(fd, de, b, sizeof b) < 1) return;   // só quem tem o segredo passa daqui (e derruba o anterior)
    derruba();
    Trava uma(mUma);
    { Trava l(mFd); fdAtual = fd; }
    Bytes m = {0, 0, 0, 0, 'O'}; std::atomic<bool> fim{false};
    if (ligado && mandaCifrado(fd, para, m)) {
        avisa(std::string(pc.nome) + " conectado ao Bartop");
        { Trava l(mTela); temNovo = false; som.clear(); } pede = true; ativo = true;
        std::thread t(transmite, fd, &para, &fim);
        for (;;) {   // 3 s sem notícia do computador = caiu
            int n = recebeCifrado(fd, de, b, sizeof b); if (n < 1) break;
            if (b[0] == 'C' && n == 9) controle = (uint64_t)de32(b + 1) << 32 | de32(b + 5);
        }
        controle = PARADO; ativo = false; fim = true; shutdown(fd, SHUT_RDWR); cvTela.notify_all(); t.join();
        avisa(std::string(pc.nome) + " desconectado");
    }
    Trava l(mFd); fdAtual = -1;
}

static void autoriza(int fd, Cifra& para, const uint8_t* id, const char* nome, const char* codigo) {
    { Trava l(mPed); pedNome = nome; pedCodigo = codigo; pedResposta = 0; pedAberto = true; }
    printf("[remoto] pedido de autorizacao na tela\n");
    int r = 0; char x; int64_t limite = agoraMs() + 90000;
    while (!r && ligado && agoraMs() < limite) {
        usleep(100000); { Trava l(mPed); r = pedResposta; }
        ssize_t k = recv(fd, &x, 1, MSG_PEEK | MSG_DONTWAIT); if (k == 0 || (k < 0 && errno != EAGAIN && errno != EWOULDBLOCK)) { r = 0; break; }   // o computador desistiu
    }
    { Trava l(mPed); pedAberto = false; if (r < 0) pedBloqueio = agoraMs() + 30000; }   // recusou: 30 s sem novo pedido
    if (r <= 0 || !ligado) return;
    Computador c; memcpy(c.id, id, 16); snprintf(c.nome, sizeof c.nome, "%s", nome); if (!sorteia(c.segredo, 32)) return;
    {
        Trava l(mLista);
        for (size_t i = 0; i < lista.size();) if (!memcmp(lista[i].id, id, 16)) lista.erase(lista.begin() + i); else i++;
        if (lista.size() >= 16) lista.erase(lista.begin());
        lista.push_back(c); if (!grava()) { lista.pop_back(); avisa("Não consegui guardar a autorização do computador"); return; }
    }
    Bytes m = {0, 0, 0, 0, 'K'}; m.insert(m.end(), c.segredo, c.segredo + 32); mandaCifrado(fd, para, m);
    avisa(std::string(c.nome) + " autorizado");
}

static void conversa(int fd) {
    uint8_t h[94], o[86] = {0}, sk[32], z[32] = {0}, nc[32] = {0}, ns[32] = {0};
    if (!recebe(fd, h, 94) || memcmp(h, "LUMR1", 5) || (h[5] != 'P' && h[5] != 'C')) return;
    const bool par = h[5] == 'P'; const uint8_t *id = h + 6, *kc = h + 22, *ks = o + 22;
    char nome[41]; memcpy(nome, h + 54, 40); nome[40] = 0; for (char* p = nome; *p; p++) if ((uint8_t)*p < 32 || *p == 127) *p = ' ';
    if (!nome[0]) strcpy(nome, "Computador");
    memcpy(o, "LUMR1", 5); o[5] = 'S'; { Trava l(mLista); memcpy(o + 6, meuId, 16); }
    Computador pc; memset(&pc, 0, sizeof pc);   // segredo zerado = autorizando
    if (!par) { Trava l(mLista); o[5] = 'N'; for (auto& c : lista) if (!memcmp(c.id, id, 16)) { pc = c; o[5] = 'S'; } }   // N: não autorizado
    else { Trava l(mPed); if (pedAberto || agoraMs() < pedBloqueio) o[5] = 'E'; }                                         // E: espere
    const br_ec_impl* ec = &br_ec_c25519_m31;
    if (!sorteia(sk, 32) || !sorteia(ns, 32) || ec->mulgen(o + 22, sk, 32, BR_EC_curve25519) != 32) return;
    if (par) resumo(o + 54, "lume-remoto compromisso", {ns, ks, kc}); else memset(ns, 0, 32);
    if (!manda(fd, o, 86) || o[5] != 'S') return;
    if (par && (!recebe(fd, nc, 32) || !manda(fd, ns, 32))) return;
    uint8_t ponto[32]; memcpy(ponto, kc, 32);
    if (!ec->mul(ponto, 32, sk, 32, BR_EC_curve25519) || !memcmp(ponto, z, 32)) return;
    uint8_t base[64], k[2][32]; memcpy(base, ponto, 32); memcpy(base + 32, pc.segredo, 32);
    br_hmac_key_context hk; br_hmac_key_init(&hk, &br_sha256_vtable, base, 64);
    for (int i = 0; i < 2; i++) {
        br_hmac_context c; br_hmac_init(&c, &hk, 0); const char* r = i ? "lume-remoto bartop" : "lume-remoto computador";
        br_hmac_update(&c, r, strlen(r)); br_hmac_update(&c, h + 5, 49); br_hmac_update(&c, o + 6, 48); br_hmac_update(&c, nc, 32); br_hmac_update(&c, ns, 32);
        br_hmac_out(&c, k[i]);
    }
    Cifra de, para; de.chave(k[0]); para.chave(k[1]);
    if (!par) { sessao(fd, de, para, pc); return; }
    uint8_t c[32]; char codigo[8]; resumo(c, "lume-remoto codigo", {kc, ks, nc, ns}); snprintf(codigo, sizeof codigo, "%06u", de32(c) % 1000000u);
    { Trava l(mPed); if (pedAberto) return; pedAberto = true; pedResposta = 1; }   // reserva a vez (resposta 1: ainda não aparece na TV)
    autoriza(fd, para, id, nome, codigo);
}

// ================================================================ porta aberta
static bool daCasa(uint32_t ip) { ip = ntohl(ip); return ip >> 24 == 10 || ip >> 24 == 127 || ip >> 20 == 0xAC1 || ip >> 16 == 0xC0A8 || ip >> 16 == 0xA9FE; }
static void porteiro(int porta) {
    static std::atomic<int> abertas{0}; int tcp = -1, udp = -1;
    for (;;) {
        if (!ligado || tcp < 0 || udp < 0) {
            if (tcp >= 0) close(tcp); if (udp >= 0) close(udp); tcp = udp = -1;
            if (!ligado) { usleep(300000); continue; }
            struct sockaddr_in a; memset(&a, 0, sizeof a); a.sin_family = AF_INET; a.sin_port = htons(porta); int um = 1;
            tcp = socket(AF_INET, SOCK_STREAM | SOCK_CLOEXEC, 0); udp = socket(AF_INET, SOCK_DGRAM | SOCK_CLOEXEC, 0);
            setsockopt(tcp, SOL_SOCKET, SO_REUSEADDR, &um, sizeof um);
            if (bind(tcp, (struct sockaddr*)&a, sizeof a) || listen(tcp, 4) || bind(udp, (struct sockaddr*)&a, sizeof a)) {
                printf("[remoto] porta %d: %s\n", porta, strerror(errno)); close(tcp); close(udp); tcp = udp = -1; sleep(5); continue;
            }
            printf("[remoto] esperando computadores na porta %d\n", porta);
        }
        struct pollfd p[2] = {{tcp, POLLIN, 0}, {udp, POLLIN, 0}};
        if (poll(p, 2, 300) <= 0) continue;
        struct sockaddr_in de; socklen_t n = sizeof de;
        if (p[1].revents) {
            char b[64]; ssize_t k = recvfrom(udp, b, sizeof b, MSG_DONTWAIT, (struct sockaddr*)&de, &n);
            if (k == 12 && !memcmp(b, "LUME-BARTOP?", 12) && daCasa(de.sin_addr.s_addr)) {
                std::string id; { Trava l(mLista); id = hexDe(meuId, 16); }
                char r[256]; int t = snprintf(r, sizeof r, "{\"lume\":\"bartop\",\"id\":\"%s\",\"versao\":\"%s\",\"porta\":%d}", id.c_str(), versao.c_str(), porta);
                sendto(udp, r, t, 0, (struct sockaddr*)&de, n);
            }
        }
        if (p[0].revents) {
            n = sizeof de; int fd = accept4(tcp, (struct sockaddr*)&de, &n, SOCK_CLOEXEC); if (fd < 0) continue;
            if (!daCasa(de.sin_addr.s_addr) || abertas >= 6) { close(fd); continue; }
            int um = 1, fila = 256 * 1024; setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &um, sizeof um); setsockopt(fd, SOL_SOCKET, SO_SNDBUF, &fila, sizeof fila);
            prazo(fd, SO_RCVTIMEO, 3); prazo(fd, SO_SNDTIMEO, 3);
            abertas++; std::thread([fd] { conversa(fd); close(fd); abertas--; }).detach();
        }
    }
}
void lume_remoto_iniciar(const char* arq, const char* v, int porta) { arquivo = arq; versao = v; carrega(); std::thread(porteiro, porta).detach(); }
void lume_remoto_ligar(int on) {
    if (ligado == (on != 0) && on) return;
    ligado = on != 0; if (on) return;
    derruba(); Trava l(mLista); if (!lista.empty()) { lista.clear(); grava(); }
}
