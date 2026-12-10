// Listas da TV ao vivo guardadas na conta Lume (linux/app/compat/lume_iptv_conta.cpp), com o cliente de conta de verdade
// (ps4/SDL2/lume_cloud.cpp + lume_https.cpp) falando com um servidor falso aqui dentro (127.0.0.1, porta livre).
// Conta, token e listas inventados (example.com/.net/.org). Roda numa pasta vazia: nuvem.txt e conta.txt ficam nela.
// Compilar: linux/tests/iptv/teste-conta.sh
#include <arpa/inet.h>
#include <netinet/in.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <unistd.h>
#include <atomic>
#include <mutex>
#include <string>
#include <thread>
#include <vector>
#include "lume_https.h"
#include "lume_cloud.h"
#include "lume_iptv_conta.h"

// o que o app oferece ao lume_https (como no console de mentira)
extern "C" void* lume_alloc(size_t n) { return calloc(1, n); }
extern "C" void lume_free(void* p) { free(p); }

static int falhas = 0;
static void confere(bool ok, const char* o) { printf("%s: %s\n", ok ? "ok" : "FALHOU", o); if (!ok) falhas++; }

// ---------------------------------------------------------------- servidor falso
static const char* TOKEN = "token-inventado-da-conta-1";
static std::mutex mSrv; static std::string resposta = "{\"listas\":[]}"; static int statusSrv = 200; static int pedidosSrv = 0; static std::string ultimoAuth;
static int porta = 0;
static void atende(int c) {
    std::string req; char b[4096];
    while (req.find("\r\n\r\n") == std::string::npos && req.size() < 65536) { int r = (int)recv(c, b, sizeof b, 0); if (r <= 0) break; req.append(b, (size_t)r); }
    std::string auth; size_t a = req.find("\r\nAuthorization: Bearer "); if (a != std::string::npos) { a += 24; auth = req.substr(a, req.find("\r\n", a) - a); }
    std::string corpo; int st;
    {
        std::lock_guard<std::mutex> g(mSrv); pedidosSrv++; ultimoAuth = auth;
        if (req.compare(0, 15, "GET /tv/listas ") != 0) { st = 404; corpo = "{\"erro\":\"não existe\"}"; }
        else if (auth != TOKEN) { st = 401; corpo = "{\"erro\":\"aparelho não vinculado\"}"; }
        else { st = statusSrv; corpo = resposta; }
    }
    char h[256]; int n = snprintf(h, sizeof h, "HTTP/1.1 %d X\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: %zu\r\nConnection: close\r\n\r\n", st, corpo.size());
    send(c, h, (size_t)n, MSG_NOSIGNAL); send(c, corpo.data(), corpo.size(), MSG_NOSIGNAL); close(c);
}
static void servidor(int s) { for (;;) { int c = accept(s, nullptr, nullptr); if (c < 0) return; atende(c); } }
static void respondeCom(int st, const std::string& corpo) { std::lock_guard<std::mutex> g(mSrv); statusSrv = st; resposta = corpo; }

// ---------------------------------------------------------------- rede do lume_cloud (sockets comuns; "semRede" = sem internet)
static std::atomic<bool> semRede{false};
static int cConnect(void*, const char* host, int p, char* why, int n) {
    if (semRede) { snprintf(why, (size_t)n, "sem rede"); return -1; }
    int s = socket(AF_INET, SOCK_STREAM, 0); sockaddr_in a{}; a.sin_family = AF_INET; a.sin_port = htons((uint16_t)p); inet_pton(AF_INET, host, &a.sin_addr);
    timeval tv{10, 0}; setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof tv);
    if (connect(s, (sockaddr*)&a, sizeof a)) { close(s); snprintf(why, (size_t)n, "conexão recusada"); return -1; }
    return s;
}
static int cRead(void*, int s, unsigned char* b, size_t n) { return (int)recv(s, b, n, 0); }
static int cWrite(void*, int s, const unsigned char* b, size_t n) { return (int)send(s, b, n, MSG_NOSIGNAL); }
static void cClose(void*, int s) { close(s); }
static void cEntropy(void*, unsigned char* o, size_t n) { FILE* f = fopen("/dev/urandom", "rb"); if (f) { (void)!fread(o, 1, n, f); fclose(f); } }
static void cNow(void*, uint32_t* d, uint32_t* s) { time_t t = time(nullptr); *d = (uint32_t)(t / 86400 + 719528); *s = (uint32_t)(t % 86400); }
static bool httpInit() { return true; }
static LumeNet nb;
static void sessao(const char* token) {
    FILE* f = fopen("nuvem.txt", "wb"); fprintf(f, "servidor=http://127.0.0.1:%d\ntoken=%s\nemail=conta-teste@example.com\n", porta, token); fclose(f);
    lume_cloud_setup(&nb, httpInit);
}
static bool existe(const char* c) { struct stat st; return stat(c, &st) == 0; }

int main() {
    // ---- leitura da resposta (sem rede)
    std::vector<LumeContaLista> v;
    const char* j1 = "{\"listas\":[{\"id\":\"a1\",\"nome\":\"Sala \\\"principal\\\" \\u00e1 \\ud83d\\udcfa\",\"url\":\"https://example.com/sala.m3u\",\"criada\":\"2026-12-10T10:00:00Z\",\"extra\":{\"x\":[1,2,{\"y\":null}]}},"
                     "{\"id\":7,\"nome\":null,\"url\":\"http://example.net/quarto.m3u8\",\"criada\":1765360000},"
                     "{\"id\":\"sem-endereco\",\"nome\":\"x\",\"url\":\"ftp://example.org/x.m3u\"},{\"nome\":\"sem id\",\"url\":\"https://example.org/y.m3u\"}],\"total\":4}";
    confere(lume_iptv_conta_ler(j1, strlen(j1), v) == 1 && v.size() == 2, "resposta do servidor: duas listas boas, as sem id ou sem http(s) ficam de fora");
    confere(v.size() == 2 && v[0].nome == "Sala \"principal\" \xc3\xa1 \xf0\x9f\x93\xba" && v[0].id == "a1", "nome com aspas, acento e emoji (\\u e par substituto)");
    confere(v.size() == 2 && v[1].id == "7" && v[1].nome.empty() && v[1].url == "http://example.net/quarto.m3u8", "id em número e nome null");
    const char* ruins[] = {"", "<html>erro</html>", "{}", "{\"listas\":{}}", "{\"listas\":[{\"id\":\"a\",\"url\":\"https://example.com/a.m3u\"}", "{\"listas\":[]} lixo"};
    bool todasRuins = true; for (const char* r : ruins) { v.push_back(LumeContaLista()); if (lume_iptv_conta_ler(r, strlen(r), v) != 0 || !v.empty()) todasRuins = false; }
    confere(todasRuins, "resposta que não é a esperada não vira lista (página de erro, sem \"listas\", cortada)");
    const char* vazia = "{\"listas\":[]}"; confere(lume_iptv_conta_ler(vazia, strlen(vazia), v) == 1 && v.empty(), "conta sem listas: lista vazia (e vale)");
    // cópia guardada
    std::vector<LumeContaLista> c0 = {{"a1", "Sala", "https://example.com/sala.m3u"}, {"b2", "Quarto", "http://example.net/quarto.m3u8"}}, c1;
    lume_iptv_conta_do_texto(lume_iptv_conta_texto(c0), c1);
    confere(c1.size() == 2 && c1[1].id == "b2" && c1[1].nome == "Quarto" && c1[1].url == c0[1].url, "cópia guardada volta igual");
    // junção com as locais
    std::vector<std::string> locais = {"https://example.com/local.m3u", "http://example.net/quarto.m3u8"};
    std::vector<LumeContaLista> conta = {{"a1", "Sala", "https://example.com/sala.m3u"}, {"b2", "Quarto", "http://example.net/quarto.m3u8"}, {"a1", "Repetida", "https://example.org/rep.m3u"}};
    std::vector<LumeIptvFonte> fs = lume_iptv_conta_juntar(locais, conta);
    confere(fs.size() == 3 && fs[0].contaId.empty() && fs[1].contaId.empty() && fs[2].contaId == "a1" && fs[2].nome == "Sala", "locais primeiro; a da conta com o mesmo endereço de uma local e o id repetido não duplicam");

    // ---- servidor falso e o cliente de conta de verdade
    int s = socket(AF_INET, SOCK_STREAM, 0); int um = 1; setsockopt(s, SOL_SOCKET, SO_REUSEADDR, &um, sizeof um);
    sockaddr_in a{}; a.sin_family = AF_INET; a.sin_addr.s_addr = htonl(INADDR_LOOPBACK); a.sin_port = 0;
    if (bind(s, (sockaddr*)&a, sizeof a) || listen(s, 8)) { printf("FALHOU: servidor falso não abriu\n"); return 1; }
    socklen_t al = sizeof a; getsockname(s, (sockaddr*)&a, &al); porta = ntohs(a.sin_port); std::thread(servidor, s).detach();
    memset(&nb, 0, sizeof nb); nb.connect = cConnect; nb.read = cRead; nb.write = cWrite; nb.close = cClose; nb.entropy = cEntropy; nb.now = cNow;
    const std::string copia = "conta.txt"; std::vector<LumeContaLista> out;

    sessao(TOKEN); confere(lume_cloud_linked() == 1, "conta inventada vinculada");
    respondeCom(200, "{\"listas\":[{\"id\":\"l1\",\"nome\":\"Lista do PC\",\"url\":\"https://example.com/pc.m3u\",\"criada\":\"2026-12-10\"},{\"id\":\"l2\",\"nome\":\"Esportes\",\"url\":\"https://example.org/esportes.m3u8\",\"criada\":\"2026-12-10\"}]}");
    int r = lume_iptv_conta_buscar(lume_cloud_api, copia, out);
    confere(r == 1 && out.size() == 2 && out[0].nome == "Lista do PC" && existe("conta.txt"), "listas da conta chegam pelo /tv/listas e a cópia é gravada");
    { std::lock_guard<std::mutex> g(mSrv); confere(ultimoAuth == TOKEN, "o pedido leva o token do aparelho (Authorization: Bearer)"); }

    semRede = true; r = lume_iptv_conta_buscar(lume_cloud_api, copia, out); semRede = false;
    confere(r == 0 && out.size() == 2 && out[1].id == "l2", "sem internet: a última cópia");
    respondeCom(500, "{\"erro\":\"falhou\"}"); r = lume_iptv_conta_buscar(lume_cloud_api, copia, out);
    confere(r == 0 && out.size() == 2, "servidor com erro: a última cópia");
    respondeCom(200, "<html>manutenção</html>"); r = lume_iptv_conta_buscar(lume_cloud_api, copia, out);
    confere(r == 0 && out.size() == 2, "resposta estranha: a última cópia");

    respondeCom(200, "{\"listas\":[{\"id\":\"l2\",\"nome\":\"Esportes\",\"url\":\"https://example.org/esportes.m3u8\",\"criada\":\"2026-12-10\"}]}");
    r = lume_iptv_conta_buscar(lume_cloud_api, copia, out);
    confere(r == 1 && out.size() == 1 && out[0].id == "l2", "lista tirada da conta some do Bartop");
    fs = lume_iptv_conta_juntar({"https://example.net/so-local.m3u"}, out);
    confere(fs.size() == 2 && fs[0].endereco == "https://example.net/so-local.m3u" && fs[0].contaId.empty(), "lista local (sem conta) continua");

    sessao("token-de-outro-aparelho"); r = lume_iptv_conta_buscar(lume_cloud_api, copia, out);
    confere(r == -1 && out.empty() && !existe("conta.txt"), "401 (desvinculado): as listas da conta saem e a cópia é apagada");
    semRede = true; r = lume_iptv_conta_buscar(lume_cloud_api, copia, out); semRede = false;
    confere(r == 0 && out.empty(), "depois do 401, sem internet: nenhuma lista da conta volta");
    { std::lock_guard<std::mutex> g(mSrv); confere(pedidosSrv >= 5, "o servidor falso recebeu os pedidos"); }

    printf(falhas ? "%d FALHA(S)\n" : "tudo certo\n", falhas);
    return falhas ? 1 : 0;
}
